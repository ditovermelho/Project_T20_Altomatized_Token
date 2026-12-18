/**
 * ParasitaAleatório — Aplicador Idempotente na Ficha do Personagem (Tormenta20 v1.6.7 / Foundry v14)
 *
 * - Nunca duplica habilidades, poderes ou itens obrigatórios já existentes na ficha.
 * - Respeita integralmente as regras de Multiclasse do T20:
 *   - Nova classe em personagem que já tem classe -> `system.inicial = false` (PV de nível subsequente,
 *     soma PM normal, NÃO concede perícias nem proficiências da nova classe).
 * - Publica card de resumo no chat para acompanhamento do Mestre.
 */

import {
  MAPA_PERICIAS_PT_PARA_SIGLA,
  MAPA_SIGLA_PARA_NOME,
  MODULE_ID,
  buscarClasseNoCatalogo,
  buscarDocumentoPorNome,
  buscarRacaEspecial,
  carregarCatalogos,
  carregarIndicesCompendios,
  normalizarNome,
  parsearPericiasInatasClasse,
  resolverPoderesAutomaticosRaca,
} from "./catalog-loader.mjs";
import { ATRIBUTOS_CHAVES, FAIXAS_ETARIAS } from "./regras-opcionais.mjs";

export const FLAG_HISTORICO = "parasitaHistorico";
export const FLAG_ALMA_LIVRE = "almaLivreClasse";
export const FLAG_FAIXA_ETARIA = "faixaEtaria";
export const FLAG_ESCOLAS_MAGIA = "escolasMagia";
export const FLAG_LINHAGEM = "linhagemFeiticeiro";

const LINHAGENS_FEITICEIRO_BASE = new Set([
  "linhagem draconica",
  "linhagem feerica",
  "linhagem rubra",
  "linhagem abencoada",
]);

const MAPA_LINHAGEM_NORM_PARA_NOME = {
  "linhagem draconica": "Linhagem Dracônica",
  "linhagem feerica": "Linhagem Feérica",
  "linhagem rubra": "Linhagem Rubra",
  "linhagem abencoada": "Linhagem Abençoada",
};

/**
 * Verifica se o nome corresponde a uma das 4 Linhagens base do Feiticeiro.
 * @param {string} nomePoder
 * @returns {boolean}
 */
export function ehLinhagemFeiticeiroBase(nomePoder) {
  return LINHAGENS_FEITICEIRO_BASE.has(normalizarNome(nomePoder));
}

/**
 * Descobre o nome oficial da Linhagem do Feiticeiro do personagem, consultando primeiro
 * a flag `linhagemFeiticeiro` e, como fallback, os itens da ficha e itens pendentes de criação.
 *
 * @param {any} actor - Ator do Foundry (ou mock compatível).
 * @param {Array<{ name?: string }>} [itensExtras] - Itens ainda na fila de criação.
 * @returns {string} Nome base da linhagem (ex.: `"Linhagem Dracônica"`) ou `""`.
 */
export function descobrirLinhagemPersonagem(actor, itensExtras = []) {
  const flagLinhagem =
    typeof actor?.getFlag === "function" ? actor.getFlag(MODULE_ID, FLAG_LINHAGEM) : "";
  if (flagLinhagem && typeof flagLinhagem === "string") {
    return flagLinhagem.trim();
  }

  const todosItens = [...Array.from(actor?.items || []), ...(itensExtras || [])];
  for (const it of todosItens) {
    const norm = normalizarNome(it?.name);
    if (LINHAGENS_FEITICEIRO_BASE.has(norm)) {
      return MAPA_LINHAGEM_NORM_PARA_NOME[norm] || String(it.name || "").trim();
    }
  }

  // Fallback caso o personagem tenha apenas "Linhagem <Tipo> Básica/Aprimorada/Superior" na ficha
  for (const it of todosItens) {
    const norm = normalizarNome(it?.name)
      .replace(/\s+(basica|aprimorada|superior)$/i, "")
      .trim();
    if (LINHAGENS_FEITICEIRO_BASE.has(norm)) {
      return MAPA_LINHAGEM_NORM_PARA_NOME[norm];
    }
  }

  return "";
}

/**
 * Resolve o nome do poder de herança automática associado a uma linhagem ou poder de herança.
 * - Uma das 4 linhagens base -> `"{linhagem} Básica"`
 * - `"Herança Aprimorada"` -> `"{linhagemBase} Aprimorada"`
 * - `"Herança Superior"` -> `"{linhagemBase} Superior"`
 *
 * @param {string} nomePoderAdicionado - Nome do poder adicionado na criação ou subida.
 * @param {string} [linhagemBase] - Linhagem do personagem (necessária para Herança Aprimorada/Superior).
 * @returns {string} Nome do poder automático a buscar, ou `""` se não aplicável.
 */
export function resolverNomeHerancaAutomatica(nomePoderAdicionado, linhagemBase = "") {
  const norm = normalizarNome(nomePoderAdicionado);
  if (LINHAGENS_FEITICEIRO_BASE.has(norm)) {
    const nomeBase = String(nomePoderAdicionado || "").trim() || MAPA_LINHAGEM_NORM_PARA_NOME[norm];
    return `${nomeBase} Básica`;
  }
  const baseLimpa = String(linhagemBase || "").trim();
  if (!baseLimpa) return "";
  if (norm === "heranca aprimorada") {
    return `${baseLimpa} Aprimorada`;
  }
  if (norm === "heranca superior") {
    return `${baseLimpa} Superior`;
  }
  return "";
}

const TIPOS_EMPILHAVEIS = new Set(["equipamento", "consumivel", "arma", "tesouro"]);

function _criarHistoricoVazio() {
  return {
    itensCriadosIds: [],
    itensEmpilhados: {},
    niveisIncrementados: {},
    periciasMarcadas: [],
    camposDetalhes: {},
    atributosAnteriores: null,
    dinheiroAdicionado: 0,
    profArmasAdicionadas: [],
    profArmadurasAdicionadas: [],
    flagsDefinidas: [],
  };
}

function _lerHistorico(actor) {
  const existente = typeof actor.getFlag === "function" ? actor.getFlag(MODULE_ID, FLAG_HISTORICO) : null;
  const base = _criarHistoricoVazio();
  if (!existente || typeof existente !== "object") return base;
  return {
    ...base,
    ...existente,
    itensCriadosIds: [...(existente.itensCriadosIds || [])],
    itensEmpilhados: { ...(existente.itensEmpilhados || {}) },
    niveisIncrementados: { ...(existente.niveisIncrementados || {}) },
    periciasMarcadas: [...(existente.periciasMarcadas || [])],
    camposDetalhes: { ...(existente.camposDetalhes || {}) },
    atributosAnteriores: existente.atributosAnteriores ? { ...existente.atributosAnteriores } : null,
    profArmasAdicionadas: [...(existente.profArmasAdicionadas || [])],
    profArmadurasAdicionadas: [...(existente.profArmadurasAdicionadas || [])],
    flagsDefinidas: [...(existente.flagsDefinidas || [])],
  };
}

function _registrarCampoDetalhe(actor, hist, campo, novoValor, updates) {
  if (!(campo in hist.camposDetalhes)) {
    hist.camposDetalhes[campo] = actor.system?.detalhes?.[campo] ?? "";
  }
  updates[`system.detalhes.${campo}`] = novoValor;
}

function _registrarPericiaMarcada(actor, hist, sigla, updates) {
  if (!MAPA_SIGLA_PARA_NOME[sigla]) return;
  const jaTreinada = Boolean(actor.system?.pericias?.[sigla]?.treinado);
  if (!jaTreinada && !hist.periciasMarcadas.includes(sigla)) {
    hist.periciasMarcadas.push(sigla);
  }
  updates[`system.pericias.${sigla}.treinado`] = true;
}

function _jaPossuiItem(actor, nomeItem, tipoOpcional = null) {
  const alvo = normalizarNome(nomeItem);
  return actor.items.some((it) => {
    if (tipoOpcional && it.type !== tipoOpcional) return false;
    return normalizarNome(it.name) === alvo;
  });
}

function _buscarItemExistente(actor, nomeItem, tipoItem) {
  const alvo = normalizarNome(nomeItem);
  return actor.items.find((it) => it.type === tipoItem && normalizarNome(it.name) === alvo) || null;
}

/**
 * Adiciona um item à fila de criação OU soma +1 na quantidade (`system.qtd`)
 * caso seja item físico de inventário já presente na ficha ou na própria fila.
 * Poderes/classes/raças/magias continuam estritamente idempotentes (sem duplicar).
 */
function _registrarItemSeguro(actor, itemObj, itensParaCriar, incrementosQtd) {
  const tipo = itemObj.type;
  const norm = normalizarNome(itemObj.name);

  if (TIPOS_EMPILHAVEIS.has(tipo)) {
    const existenteFicha = _buscarItemExistente(actor, itemObj.name, tipo);
    if (existenteFicha) {
      const atual = incrementosQtd.get(existenteFicha.id) ?? Number(existenteFicha.system?.qtd || 1);
      incrementosQtd.set(existenteFicha.id, atual + Number(itemObj.system?.qtd || 1));
      return "empilhado";
    }
    const naFila = itensParaCriar.find((it) => it.type === tipo && normalizarNome(it.name) === norm);
    if (naFila) {
      naFila.system = naFila.system || {};
      naFila.system.qtd = Number(naFila.system.qtd || 1) + Number(itemObj.system?.qtd || 1);
      return "empilhado";
    }
    itensParaCriar.push(itemObj);
    return "criado";
  }

  // Não empilháveis (poder, race, classe, magia): nunca duplicar
  if (_jaPossuiItem(actor, itemObj.name, tipo)) return "ignorado";
  if (itensParaCriar.some((it) => it.type === tipo && normalizarNome(it.name) === norm)) return "ignorado";
  itensParaCriar.push(itemObj);
  return "criado";
}

function _ehPlaceholderPoderClasse(nomeHab) {
  const n = normalizarNome(nomeHab);
  return n.startsWith("poder de ");
}

async function _coletarHabilidadesObrigatoriasNivel(actor, classeCatalogo, nivel) {
  const adicionados = [];
  const naoEncontrados = [];
  if (!classeCatalogo) return { adicionados, naoEncontrados };

  const listaNivel = classeCatalogo.habilidades_por_nivel?.[String(nivel)] || [];
  for (const habNome of listaNivel) {
    if (!habNome || _ehPlaceholderPoderClasse(habNome)) continue;
    if (_jaPossuiItem(actor, habNome)) continue;

    const doc = await buscarDocumentoPorNome(habNome, ["poderes"]);
    if (doc) {
      if (!_jaPossuiItem(actor, doc.name)) {
        adicionados.push(doc.toObject());
      }
    } else {
      naoEncontrados.push(habNome);
    }
  }
  return { adicionados, naoEncontrados };
}

function _mesclarProficiencias(actor, profsClasse, updates, hist = null) {
  if (!profsClasse) return;
  const atuaisArmas = new Set(actor.system?.tracos?.profArmas?.value || []);
  const atuaisArmad = new Set(actor.system?.tracos?.profArmaduras?.value || []);

  for (const a of profsClasse.armas || []) {
    if (!atuaisArmas.has(a) && hist && !hist.profArmasAdicionadas.includes(a)) {
      hist.profArmasAdicionadas.push(a);
    }
    atuaisArmas.add(a);
  }
  for (const ar of profsClasse.armaduras || []) {
    if (!atuaisArmad.has(ar) && hist && !hist.profArmadurasAdicionadas.includes(ar)) {
      hist.profArmadurasAdicionadas.push(ar);
    }
    atuaisArmad.add(ar);
  }

  updates["system.tracos.profArmas.value"] = Array.from(atuaisArmas);
  updates["system.tracos.profArmaduras.value"] = Array.from(atuaisArmad);
}

async function _enviarLogChat(actor, titulo, linhasResumo) {
  const itensHtml = linhasResumo.map((l) => `<li>${l}</li>`).join("");
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `
      <div class="parasita-chat-card">
        <h3 style="margin:0 0 6px 0;">ParasitaAleatório — ${titulo}</h3>
        <p style="margin:0 0 6px 0;"><strong>Personagem:</strong> ${actor.name}</p>
        <ul style="margin:0; padding-left:18px;">${itensHtml}</ul>
      </div>
    `,
  });
}

/**
 * Aplica a Criação de Nível 1 (Modo Guiado ou Modo Livre) de forma idempotente.
 */
export async function aplicarCriacaoNivel1(actor, selecao) {
  // Se a ficha já possui alterações anteriores do Parasita, limpa antes de aplicar a nova criação Nv 1
  const histAnterior = typeof actor.getFlag === "function" ? actor.getFlag(MODULE_ID, FLAG_HISTORICO) : null;
  if (histAnterior) {
    await limparAlteracoesParasita(actor, { silencioso: true });
  }

  // Se ainda existir raça ou classe pré-existente na ficha e estamos aplicando nova raça/classe no Nv 1,
  // remove a raça/classe antiga e zera bônus raciais antigos para evitar soma indevida com Active Effects
  const removerAntigosIds = [];
  if (selecao.racaUuid) {
    for (const it of actor.items.filter((i) => i.type === "race")) {
      removerAntigosIds.push(it.id);
    }
  }
  if (selecao.classeUuid) {
    for (const it of actor.items.filter((i) => i.type === "classe")) {
      removerAntigosIds.push(it.id);
    }
  }
  if (removerAntigosIds.length) {
    await actor.deleteEmbeddedDocuments("Item", removerAntigosIds);
  }

  const [catalogos, indices] = await Promise.all([
    carregarCatalogos(),
    carregarIndicesCompendios(),
  ]);
  const hist = _lerHistorico(actor);
  const updates = {};
  const itensParaCriar = [];
  const incrementosQtd = new Map();
  const resumoLinhas = [];
  const pendentesBusca = [];
  let racaEsp = null;

  // 0. Atributos Base (+ modificadores de Idades Variadas, se ativa)
  const faixaEtaria = selecao.faixaEtariaId
    ? FAIXAS_ETARIAS.find((f) => f.id === selecao.faixaEtariaId) || null
    : null;
  const temModsIdade = Boolean(faixaEtaria && Object.keys(faixaEtaria.mods || {}).length);

  if (selecao.aplicarAtributos || temModsIdade) {
    if (!hist.atributosAnteriores) {
      hist.atributosAnteriores = {};
      for (const { key } of ATRIBUTOS_CHAVES) {
        hist.atributosAnteriores[key] = Number(actor.system?.atributos?.[key]?.base ?? 0);
      }
    }
    const resumoAtr = [];
    for (const { key, sigla } of ATRIBUTOS_CHAVES) {
      const baseAtual = selecao.aplicarAtributos
        ? Number(selecao.atributos?.[key] ?? 0)
        : Number(actor.system?.atributos?.[key]?.base ?? 0);
      const modIdade = Number(faixaEtaria?.mods?.[key] ?? 0);
      const valorFinal = baseAtual + modIdade;
      updates[`system.atributos.${key}.base`] = valorFinal;
      resumoAtr.push(`${sigla} ${valorFinal >= 0 ? `+${valorFinal}` : valorFinal}`);
    }
    resumoLinhas.push(`<strong>Atributos Base:</strong> ${resumoAtr.join(" · ")}`);
  }

  if (faixaEtaria && faixaEtaria.id !== "jovem") {
    updates[`flags.${MODULE_ID}.${FLAG_FAIXA_ETARIA}`] = faixaEtaria.nome;
    if (!hist.flagsDefinidas.includes(FLAG_FAIXA_ETARIA)) {
      hist.flagsDefinidas.push(FLAG_FAIXA_ETARIA);
    }
    resumoLinhas.push(`<strong>Faixa Etária:</strong> ${faixaEtaria.nome} (${faixaEtaria.resumo})`);
  }

  // 1. Raça + Raças Especiais (Chassi/Fonte/Tamanho, Mashin, Bênçãos, Talentos, Duende) + Magias Raciais
  if (selecao.racaUuid) {
    const docRaca = await fromUuid(selecao.racaUuid);
    if (docRaca) {
      // Zera modificadores raciais remanescentes de raça anterior para não mascarar Active Effects de Chassi/Raça
      for (const { key } of ATRIBUTOS_CHAVES) {
        updates[`system.atributos.${key}.racial`] = 0;
      }
      _registrarCampoDetalhe(actor, hist, "raca", docRaca.name, updates);
      _registrarItemSeguro(actor, docRaca.toObject(), itensParaCriar, incrementosQtd);
      resumoLinhas.push(`<strong>Raça:</strong> ${docRaca.name}`);

      racaEsp = buscarRacaEspecial(catalogos, docRaca.name);
      if (racaEsp) {
        // Poderes automáticos da raça especial (ex.: Vampiro -> Perda da Humanidade; Duende -> Limitações)
        const autoPoderes = resolverPoderesAutomaticosRaca(racaEsp, indices.poderes || []);
        for (const pEntry of autoPoderes) {
          const docAuto = await fromUuid(pEntry.uuid);
          if (docAuto) {
            _registrarItemSeguro(actor, docAuto.toObject(), itensParaCriar, incrementosQtd);
          }
        }

        // Sub-escolhas da raça especial (somente se não for Golem Base com grupos_somente_extras)
        const ehBaseSemExtras =
          Boolean(racaEsp.grupos_somente_extras) && !String(selecao.racaUuid).includes(MODULE_ID);
        if (!ehBaseSemExtras) {
          const uuidsSub = [];
          for (const val of Object.values(selecao.racaEspecialEscolhas || {})) {
            if (Array.isArray(val)) uuidsSub.push(...val);
            else if (val) uuidsSub.push(val);
          }
          const nomesSub = [];
          for (const u of uuidsSub) {
            if (!u) continue;
            const docSub = await fromUuid(u);
            if (docSub) {
              _registrarItemSeguro(actor, docSub.toObject(), itensParaCriar, incrementosQtd);
              nomesSub.push(docSub.name);
            }
          }
          if (nomesSub.length) {
            resumoLinhas.push(`<strong>Opções Raciais (${docRaca.name}):</strong> ${nomesSub.join(", ")}`);
          }

          // Regras especiais do Chassi Mashin (+1 em 2 atributos, 2 perícias ou 1 perícia + 1 Maravilha Mecânica)
          if (Array.isArray(selecao.mashinAtributos) && selecao.mashinAtributos.length) {
            for (const atrKey of selecao.mashinAtributos.slice(0, 2)) {
              updates[`system.atributos.${atrKey}.racial`] =
                Number(updates[`system.atributos.${atrKey}.racial`] || 0) + 1;
            }
            resumoLinhas.push(
              `<strong>Chassi Mashin (Atributos):</strong> +1 em ${selecao.mashinAtributos.slice(0, 2).map((k) => k.toUpperCase()).join(", ")}`
            );
          }
          for (const sigla of selecao.mashinPericias || []) {
            _registrarPericiaMarcada(actor, hist, sigla, updates);
          }
          if (selecao.mashinTrocarPorMaravilha && selecao.mashinMaravilhaUuid) {
            const docMar = await fromUuid(selecao.mashinMaravilhaUuid);
            if (docMar) {
              _registrarItemSeguro(actor, docMar.toObject(), itensParaCriar, incrementosQtd);
              resumoLinhas.push(`<strong>Chassi Mashin (Maravilha Mecânica):</strong> ${docMar.name}`);
            }
          }
        }

        // Magias raciais concedidas (ex.: Qareen -> Tatuagem Mística; Sereia/Tritão -> Canção dos Mares)
        const magiasNomes = [];
        for (const mUuid of selecao.magiasRaciaisUuids || []) {
          if (!mUuid) continue;
          const docMag = await fromUuid(mUuid);
          if (docMag) {
            _registrarItemSeguro(actor, docMag.toObject(), itensParaCriar, incrementosQtd);
            magiasNomes.push(docMag.name);
          }
        }
        if (magiasNomes.length) {
          resumoLinhas.push(`<strong>Magias Raciais:</strong> ${magiasNomes.join(", ")}`);
        }
      }

      // Escolhas raciais genéricas (ex.: Humano Versátil, Meio-Elfo Ambição Herdada, Lefou, Osteon, Kliren)
      if (Array.isArray(selecao.racaPericiasLivres) && selecao.racaPericiasLivres.length) {
        for (const sigla of selecao.racaPericiasLivres) {
          _registrarPericiaMarcada(actor, hist, sigla, updates);
        }
        resumoLinhas.push(
          `<strong>Perícias Raciais:</strong> ${selecao.racaPericiasLivres.map((s) => MAPA_SIGLA_PARA_NOME[s] || s).join(", ")}`
        );
      }
      if (selecao.racaPoderLivreUuid) {
        const docPodRaca = await fromUuid(selecao.racaPoderLivreUuid);
        if (docPodRaca) {
          _registrarItemSeguro(actor, docPodRaca.toObject(), itensParaCriar, incrementosQtd);
          resumoLinhas.push(`<strong>Poder Racial à Escolha:</strong> ${docPodRaca.name}`);
        }
      }
    }
  }

  // 2. Origem (OU Propósito de Criação para Golem) + Benefícios + Duplo Feérico + Poder/Arma + Itens
  if (racaEsp?.remove_origem) {
    _registrarCampoDetalhe(actor, hist, "origem", "Propósito de Criação", updates);
    if (selecao.poderPropositoCriacaoUuid) {
      const docProp = await fromUuid(selecao.poderPropositoCriacaoUuid);
      if (docProp) {
        _registrarItemSeguro(actor, docProp.toObject(), itensParaCriar, incrementosQtd);
        resumoLinhas.push(`<strong>Propósito de Criação (Poder Geral):</strong> ${docProp.name}`);
      }
    }
  } else if (selecao.origemNome) {
    const origemCat = catalogos.origens.find(
      (o) => normalizarNome(o.nome) === normalizarNome(selecao.origemNome)
    );
    const nomeOrigemFinal = origemCat ? origemCat.nome : selecao.origemNome;
    _registrarCampoDetalhe(actor, hist, "origem", nomeOrigemFinal, updates);
    resumoLinhas.push(`<strong>Origem:</strong> ${nomeOrigemFinal}`);

    if (origemCat) {
      for (const perNome of selecao.periciasOrigem || []) {
        const sigla = MAPA_PERICIAS_PT_PARA_SIGLA[normalizarNome(perNome)] || perNome;
        _registrarPericiaMarcada(actor, hist, sigla, updates);
      }

      const poderesOrigem =
        origemCat.escolhas_beneficio === 1
          ? [origemCat.poder_unico || origemCat.nome]
          : selecao.poderesOrigem || [];

      for (const podNome of poderesOrigem) {
        if (!podNome || /a sua escolha/i.test(podNome)) continue;
        const docPod = await buscarDocumentoPorNome(podNome, ["poderes"]);
        if (docPod) {
          _registrarItemSeguro(actor, docPod.toObject(), itensParaCriar, incrementosQtd);
        } else {
          pendentesBusca.push(`Poder de origem: ${podNome}`);
        }
      }

      // Duplo Feérico: concede 1 habilidade obrigatória de 1º nível de outra classe
      if (normalizarNome(origemCat.nome) === "duplo feerico" && selecao.duploFeericoHabilidadeNome) {
        const docHabDf = await buscarDocumentoPorNome(selecao.duploFeericoHabilidadeNome, ["poderes"]);
        if (docHabDf) {
          _registrarItemSeguro(actor, docHabDf.toObject(), itensParaCriar, incrementosQtd);
          resumoLinhas.push(
            `<strong>Duplo Feérico (${selecao.duploFeericoClasseNome || "Outra Classe"}):</strong> ${docHabDf.name}`
          );
        } else {
          pendentesBusca.push(`Duplo Feérico (Nv1): ${selecao.duploFeericoHabilidadeNome}`);
        }
      }

      // Poder livre escolhido na origem (ex.: Gladiador -> "um poder de combate a sua escolha")
      if (selecao.poderEscolhaOrigemUuid) {
        const docPodLivre = await fromUuid(selecao.poderEscolhaOrigemUuid);
        if (docPodLivre) {
          _registrarItemSeguro(actor, docPodLivre.toObject(), itensParaCriar, incrementosQtd);
        }
      }

      // Arma escolhida na origem (ex.: Gladiador -> "Uma arma marcial ou exótica")
      if (selecao.armaOrigemUuid) {
        const docArmaOr = await fromUuid(selecao.armaOrigemUuid);
        if (docArmaOr) {
          _registrarItemSeguro(actor, docArmaOr.toObject(), itensParaCriar, incrementosQtd);
        }
      }

      if (selecao.adicionarItensOrigem) {
        for (const itemNome of origemCat.itens || []) {
          if (!itemNome || /arma\s+(simples|marcial|ex[óo]tica)/i.test(itemNome)) continue;
          const docItem = await buscarDocumentoPorNome(itemNome, ["equipamentos"]);
          if (docItem) {
            _registrarItemSeguro(actor, docItem.toObject(), itensParaCriar, incrementosQtd);
          } else {
            pendentesBusca.push(`Item origem: ${itemNome}`);
          }
        }
      }
    }
  }

  // 2B. Regras Opcionais de Personagem (Complicação + Poder Geral Extra, Objetivo Heroico, Papel no Grupo)
  if (selecao.complicacaoUuid) {
    const docComp = await fromUuid(selecao.complicacaoUuid);
    if (docComp) {
      _registrarItemSeguro(actor, docComp.toObject(), itensParaCriar, incrementosQtd);
      resumoLinhas.push(`<strong>Complicação:</strong> ${docComp.name}`);
    }
  }
  if (selecao.poderExtraComplicacaoUuid) {
    const docPodComp = await fromUuid(selecao.poderExtraComplicacaoUuid);
    if (docPodComp) {
      _registrarItemSeguro(actor, docPodComp.toObject(), itensParaCriar, incrementosQtd);
      resumoLinhas.push(`<strong>Poder Geral Extra (Complicação):</strong> ${docPodComp.name}`);
    }
  }
  if (selecao.objetivoHeroicoUuid) {
    const docObj = await fromUuid(selecao.objetivoHeroicoUuid);
    if (docObj) {
      _registrarItemSeguro(actor, docObj.toObject(), itensParaCriar, incrementosQtd);
      resumoLinhas.push(`<strong>Objetivo Heroico:</strong> ${docObj.name}`);
    }
  }
  if (selecao.papelGrupoUuid) {
    const docPap = await fromUuid(selecao.papelGrupoUuid);
    if (docPap) {
      _registrarItemSeguro(actor, docPap.toObject(), itensParaCriar, incrementosQtd);
      resumoLinhas.push(`<strong>Papel no Grupo:</strong> ${docPap.name}`);
    }
  }

  // 3. Classe Inicial + Perícias Obrigatórias/OU/Opcionais + Proficiências + Habilidades Nível 1
  if (selecao.classeUuid) {
    const docClasse = await fromUuid(selecao.classeUuid);
    if (docClasse) {
      const classeObj = docClasse.toObject();
      const jaTemClasse = actor.items.some((i) => i.type === "classe");
      classeObj.system = classeObj.system || {};
      classeObj.system.niveis = 1;
      classeObj.system.inicial = !jaTemClasse;

      _registrarItemSeguro(actor, classeObj, itensParaCriar, incrementosQtd);

      const perInfo = parsearPericiasInatasClasse(
        docClasse.system?.pericias?.inatas,
        docClasse.system?.pericias?.numero
      );
      const todasSiglas = new Set([
        ...(selecao.marcarPericiasObrigatorias ? perInfo.obrigatorias : []),
        ...Object.values(selecao.escolhasOu || {}),
        ...(selecao.periciasOpcionais || []),
        ...(selecao.periciasInteligencia || []),
      ]);
      for (const sigla of todasSiglas) {
        _registrarPericiaMarcada(actor, hist, sigla, updates);
      }

      const classeCat = buscarClasseNoCatalogo(catalogos, docClasse.name);
      if (classeCat && !jaTemClasse) {
        _mesclarProficiencias(actor, classeCat.proficiencias, updates, hist);
      }
      const { adicionados, naoEncontrados } = await _coletarHabilidadesObrigatoriasNivel(actor, classeCat, 1);
      for (const habObj of adicionados) {
        _registrarItemSeguro(actor, habObj, itensParaCriar, incrementosQtd);
      }
      pendentesBusca.push(...naoEncontrados.map((n) => `Habilidade Nv1: ${n}`));

      resumoLinhas.push(
        `<strong>Classe (Nv 1):</strong> ${docClasse.name}` +
          (todasSiglas.size
            ? ` | Perícias: ${Array.from(todasSiglas)
                .map((s) => MAPA_SIGLA_PARA_NOME[s] || s)
                .join(", ")}`
            : "")
      );

      // Escolhas obrigatórias de classe (ex.: Caminho do Arcanista + Linhagem do Feiticeiro)
      const escolhasClasseNomes = [];
      for (const u of Object.values(selecao.escolhasClasseCriacao || {})) {
        if (!u) continue;
        const docEsc = await fromUuid(u);
        if (docEsc) {
          _registrarItemSeguro(actor, docEsc.toObject(), itensParaCriar, incrementosQtd);
          escolhasClasseNomes.push(docEsc.name);

          // Linhagem do Feiticeiro: grava flag e adiciona automaticamente "{Linhagem} Básica"
          if (ehLinhagemFeiticeiroBase(docEsc.name)) {
            updates[`flags.${MODULE_ID}.${FLAG_LINHAGEM}`] = docEsc.name;
            if (!hist.flagsDefinidas.includes(FLAG_LINHAGEM)) {
              hist.flagsDefinidas.push(FLAG_LINHAGEM);
            }
            const nomeBasica = resolverNomeHerancaAutomatica(docEsc.name);
            if (nomeBasica) {
              const docBasica = await buscarDocumentoPorNome(nomeBasica, ["poderes"]);
              if (docBasica) {
                _registrarItemSeguro(actor, docBasica.toObject(), itensParaCriar, incrementosQtd);
                escolhasClasseNomes.push(docBasica.name);
              } else {
                pendentesBusca.push(`Herança Básica: ${nomeBasica}`);
              }
            }
          }
        }
      }
      if (escolhasClasseNomes.length) {
        resumoLinhas.push(`<strong>Escolhas da Classe:</strong> ${escolhasClasseNomes.join(", ")}`);
      }

      // Escolas de magia escolhidas (ex.: Bardo / Druida)
      if (Array.isArray(selecao.escolasMagia) && selecao.escolasMagia.length) {
        updates[`flags.${MODULE_ID}.${FLAG_ESCOLAS_MAGIA}`] = [...selecao.escolasMagia];
        if (!hist.flagsDefinidas.includes(FLAG_ESCOLAS_MAGIA)) {
          hist.flagsDefinidas.push(FLAG_ESCOLAS_MAGIA);
        }
        resumoLinhas.push(`<strong>Escolas de Magia:</strong> ${selecao.escolasMagia.join(", ")}`);
      }

      // Magias iniciais de classe conjuradora
      const magiasClasseNomes = [];
      for (const mUuid of selecao.magiasClasseCriacaoUuids || []) {
        if (!mUuid) continue;
        const docMag = await fromUuid(mUuid);
        if (docMag) {
          _registrarItemSeguro(actor, docMag.toObject(), itensParaCriar, incrementosQtd);
          magiasClasseNomes.push(docMag.name);
        }
      }
      if (magiasClasseNomes.length) {
        resumoLinhas.push(`<strong>Magias de Classe (Nv 1):</strong> ${magiasClasseNomes.join(", ")}`);
      }
    }
  }

  // 4. Divindade + Poderes Concedidos
  if (selecao.divindade !== undefined && selecao.divindade !== "") {
    _registrarCampoDetalhe(actor, hist, "divindade", selecao.divindade, updates);
    resumoLinhas.push(`<strong>Divindade:</strong> ${selecao.divindade}`);
    for (const podDiv of selecao.poderesDivindade || []) {
      if (!podDiv) continue;
      const docPod = await buscarDocumentoPorNome(podDiv, ["poderes"]);
      if (docPod) {
        _registrarItemSeguro(actor, docPod.toObject(), itensParaCriar, incrementosQtd);
      } else {
        pendentesBusca.push(`Poder concedido: ${podDiv}`);
      }
    }
  }

  // 5. Equipamento Inicial de 1º Nível (kit básico + armas + armadura/escudo + T$ 4d6)
  if (selecao.incluirEquipamentoInicial) {
    for (const nomeBasico of ["Mochila", "Saco de dormir", "Traje de viajante"]) {
      const docBas = await buscarDocumentoPorNome(nomeBasico, ["equipamentos"]);
      if (docBas) {
        _registrarItemSeguro(actor, docBas.toObject(), itensParaCriar, incrementosQtd);
      } else {
        pendentesBusca.push(`Equipamento inicial: ${nomeBasico}`);
      }
    }

    for (const armaUuid of [selecao.armaSimplesInicialUuid, selecao.armaMarcialInicialUuid]) {
      if (!armaUuid) continue;
      const docArma = await fromUuid(armaUuid);
      if (docArma) {
        _registrarItemSeguro(actor, docArma.toObject(), itensParaCriar, incrementosQtd);
      }
    }

    if (selecao.armaduraInicialNome) {
      const docArm = await buscarDocumentoPorNome(selecao.armaduraInicialNome, ["equipamentos"]);
      if (docArm) {
        _registrarItemSeguro(actor, docArm.toObject(), itensParaCriar, incrementosQtd);
      } else {
        pendentesBusca.push(`Armadura inicial: ${selecao.armaduraInicialNome}`);
      }
    }

    if (selecao.incluirEscudoInicial) {
      const docEsc = await buscarDocumentoPorNome("Escudo leve", ["equipamentos"]);
      if (docEsc) {
        _registrarItemSeguro(actor, docEsc.toObject(), itensParaCriar, incrementosQtd);
      } else {
        pendentesBusca.push("Escudo leve");
      }
    }

    if (selecao.rolarDinheiroInicial) {
      const roll = await new Roll("4d6").evaluate();
      const atualTp = Number(actor.system?.dinheiro?.tp || 0);
      updates["system.dinheiro.tp"] = atualTp + roll.total;
      hist.dinheiroAdicionado = Number(hist.dinheiroAdicionado || 0) + roll.total;
      resumoLinhas.push(`<strong>Dinheiro Inicial (4d6):</strong> +T$ ${roll.total} (total T$ ${atualTp + roll.total})`);
    }
  }

  if (incrementosQtd.size) {
    const updatesExistentes = [];
    for (const [id, novaQtd] of incrementosQtd.entries()) {
      const itemAntes = actor.items.get(id);
      const qtdAntes = Number(itemAntes?.system?.qtd || 1);
      const delta = Math.max(0, novaQtd - qtdAntes);
      if (delta > 0) {
        hist.itensEmpilhados[id] = Number(hist.itensEmpilhados[id] || 0) + delta;
      }
      updatesExistentes.push({ _id: id, "system.qtd": novaQtd });
    }
    await actor.updateEmbeddedDocuments("Item", updatesExistentes);
    resumoLinhas.push(`<strong>Quantidade incrementada (+1) em ${updatesExistentes.length} item(ns) já existentes na ficha.</strong>`);
  }
  if (itensParaCriar.length) {
    const criados = await actor.createEmbeddedDocuments("Item", itensParaCriar);
    for (const c of criados || []) {
      if (c?.id && !hist.itensCriadosIds.includes(c.id)) {
        hist.itensCriadosIds.push(c.id);
      }
    }
    resumoLinhas.push(
      `<strong>Itens/Poderes adicionados (${itensParaCriar.length}):</strong> ` +
        itensParaCriar.map((i) => (Number(i.system?.qtd || 1) > 1 ? `${i.name} (x${i.system.qtd})` : i.name)).join(", ")
    );
  }

  updates[`flags.${MODULE_ID}.${FLAG_HISTORICO}`] = hist;
  if (Object.keys(updates).length) {
    await actor.update(updates);
  }
  if (pendentesBusca.length) {
    resumoLinhas.push(`<em>Não encontrados automaticamente nos compêndios (adicionar manualmente):</em> ${pendentesBusca.join("; ")}`);
  }

  await _enviarLogChat(actor, "Criação de Personagem (Nível 1)", resumoLinhas);
  ui.notifications.info(
    `ParasitaAleatório: Criação aplicada em ${actor.name} (${itensParaCriar.length} novo(s), ${incrementosQtd.size} empilhado(s)).`
  );
  actor.sheet?.render(true);
}

/**
 * Aplica Subida de Nível (1 ou mais níveis em classe existente OU multiclasse seguindo regras T20),
 * incluindo Marca da Distinção (🔖) opcional, Alma Livre e poderes escolhidos elegíveis.
 */
export async function aplicarSubidaDeNivel(actor, opcoes) {
  const catalogos = await carregarCatalogos();
  const hist = _lerHistorico(actor);
  const updates = {};
  const itensParaCriar = [];
  const incrementosQtd = new Map();
  const resumoLinhas = [];
  const pendentesBusca = [];

  let nomeClasseAlvo = "";
  let nivelInicialIntervalo = 1;
  let nivelFinalIntervalo = 1;

  if (opcoes.modo === "evoluir") {
    const itemClasse = actor.items.get(opcoes.classeItemId);
    if (!itemClasse || itemClasse.type !== "classe") {
      ui.notifications.warn("Selecione uma classe existente na ficha para evoluir.");
      return;
    }
    const nivelAtual = Number(itemClasse.system?.niveis || 1);
    const qtdSubir = Math.max(1, Math.min(20 - nivelAtual, Number(opcoes.niveisASubir || 1)));
    nomeClasseAlvo = itemClasse.name;
    nivelInicialIntervalo = nivelAtual + 1;
    nivelFinalIntervalo = nivelAtual + qtdSubir;

    await itemClasse.update({ "system.niveis": nivelFinalIntervalo });
    hist.niveisIncrementados[itemClasse.id] = Number(hist.niveisIncrementados[itemClasse.id] || 0) + qtdSubir;
    resumoLinhas.push(
      `<strong>Evolução:</strong> ${nomeClasseAlvo} (Nível ${nivelAtual} → ${nivelFinalIntervalo}, +${qtdSubir} nível(is))`
    );
  } else {
    // Multiclasse (Regras T20: inicial = false -> PV subsequente, soma PM, SEM novas perícias ou proficiências)
    const docNovaClasse = await fromUuid(opcoes.novaClasseUuid);
    if (!docNovaClasse) {
      ui.notifications.warn("Selecione uma nova classe válida para multiclasse.");
      return;
    }
    if (_jaPossuiItem(actor, docNovaClasse.name, "classe")) {
      ui.notifications.warn(`${actor.name} já possui a classe ${docNovaClasse.name}. Use 'Evoluir classe atual'.`);
      return;
    }
    const qtdSubir = Math.max(1, Math.min(20, Number(opcoes.niveisASubir || 1)));
    const objClasse = docNovaClasse.toObject();
    objClasse.system = objClasse.system || {};
    objClasse.system.niveis = qtdSubir;
    objClasse.system.inicial = false;
    _registrarItemSeguro(actor, objClasse, itensParaCriar, incrementosQtd);

    nomeClasseAlvo = docNovaClasse.name;
    nivelInicialIntervalo = 1;
    nivelFinalIntervalo = qtdSubir;
    resumoLinhas.push(
      `<strong>Multiclasse (Regra T20):</strong> ${nomeClasseAlvo} Nível ${qtdSubir} (<code>inicial=false</code>: PV subsequente, PM somado, sem novas perícias/proficiências)`
    );
  }

  // Habilidades obrigatórias de TODOS os níveis do intervalo (ex.: Nv 2, 3 e 4)
  const classeCat = buscarClasseNoCatalogo(catalogos, nomeClasseAlvo);
  for (let nv = nivelInicialIntervalo; nv <= nivelFinalIntervalo; nv++) {
    const { adicionados, naoEncontrados } = await _coletarHabilidadesObrigatoriasNivel(actor, classeCat, nv);
    for (const habObj of adicionados) {
      _registrarItemSeguro(actor, habObj, itensParaCriar, incrementosQtd);
    }
    pendentesBusca.push(...naoEncontrados.map((n) => `Habilidade Nv${nv}: ${n}`));
  }

  // Marca da Distinção (🔖) opcional
  if (opcoes.distincaoUuid) {
    const docMarca = await fromUuid(opcoes.distincaoUuid);
    if (docMarca) {
      _registrarItemSeguro(actor, docMarca.toObject(), itensParaCriar, incrementosQtd);
      resumoLinhas.push(`<strong>Distinção (Marca):</strong> ${docMarca.name}`);
    }
  }

  // Alma Livre: grava classe escolhida em flag do ator para liberar seus poderes
  if (opcoes.almaLivreClasse) {
    updates[`flags.${MODULE_ID}.${FLAG_ALMA_LIVRE}`] = opcoes.almaLivreClasse;
    if (!hist.flagsDefinidas.includes(FLAG_ALMA_LIVRE)) {
      hist.flagsDefinidas.push(FLAG_ALMA_LIVRE);
    }
    resumoLinhas.push(`<strong>Alma Livre (Classe liberada):</strong> ${opcoes.almaLivreClasse}`);
  }

  // Escolhas obrigatórias de classe ganhas no intervalo (ex.: Caminho do Cavaleiro no Nv 5 ou Multiclasse Feiticeiro)
  const escolhasSubNomes = [];
  for (const u of Object.values(opcoes.escolhasClasseSubida || {})) {
    if (!u) continue;
    const docEsc = await fromUuid(u);
    if (docEsc) {
      _registrarItemSeguro(actor, docEsc.toObject(), itensParaCriar, incrementosQtd);
      escolhasSubNomes.push(docEsc.name);

      if (ehLinhagemFeiticeiroBase(docEsc.name)) {
        updates[`flags.${MODULE_ID}.${FLAG_LINHAGEM}`] = docEsc.name;
        if (!hist.flagsDefinidas.includes(FLAG_LINHAGEM)) {
          hist.flagsDefinidas.push(FLAG_LINHAGEM);
        }
        const nomeBasica = resolverNomeHerancaAutomatica(docEsc.name);
        if (nomeBasica) {
          const docBasica = await buscarDocumentoPorNome(nomeBasica, ["poderes"]);
          if (docBasica) {
            _registrarItemSeguro(actor, docBasica.toObject(), itensParaCriar, incrementosQtd);
            escolhasSubNomes.push(docBasica.name);
          } else {
            pendentesBusca.push(`Herança Básica: ${nomeBasica}`);
          }
        }
      }
    }
  }
  if (escolhasSubNomes.length) {
    resumoLinhas.push(`<strong>Escolhas de Classe:</strong> ${escolhasSubNomes.join(", ")}`);
  }

  // Magias aprendidas na subida de nível (classes conjuradoras)
  const magiasSubNomes = [];
  for (const mUuid of opcoes.magiasSubidaUuids || []) {
    if (!mUuid) continue;
    const docMag = await fromUuid(mUuid);
    if (docMag) {
      _registrarItemSeguro(actor, docMag.toObject(), itensParaCriar, incrementosQtd);
      magiasSubNomes.push(docMag.name);
    }
  }
  if (magiasSubNomes.length) {
    resumoLinhas.push(`<strong>Novas Magias:</strong> ${magiasSubNomes.join(", ")}`);
  }

  // Poder(es) escolhido(s) do(s) nível(is)
  const uuidsPoderes = Array.isArray(opcoes.poderesEscolhidosUuids)
    ? opcoes.poderesEscolhidosUuids
    : opcoes.poderEscolhidoUuid
      ? [opcoes.poderEscolhidoUuid]
      : [];

  const nomesPoderesAdd = [];
  for (const pUuid of uuidsPoderes) {
    if (!pUuid) continue;
    const docPod = await fromUuid(pUuid);
    if (docPod) {
      _registrarItemSeguro(actor, docPod.toObject(), itensParaCriar, incrementosQtd);
      nomesPoderesAdd.push(docPod.name);

      // Herança Aprimorada / Superior -> adiciona automaticamente "{Linhagem} Aprimorada/Superior"
      const podNorm = normalizarNome(docPod.name);
      if (podNorm === "heranca aprimorada" || podNorm === "heranca superior") {
        const linhagemBase = descobrirLinhagemPersonagem(actor, itensParaCriar);
        const nomeHeranca = resolverNomeHerancaAutomatica(docPod.name, linhagemBase);
        if (nomeHeranca) {
          const docHer = await buscarDocumentoPorNome(nomeHeranca, ["poderes"]);
          if (docHer) {
            _registrarItemSeguro(actor, docHer.toObject(), itensParaCriar, incrementosQtd);
            nomesPoderesAdd.push(docHer.name);
          } else {
            pendentesBusca.push(`Herança automática: ${nomeHeranca}`);
          }
        }
      }
    }
  }
  if (nomesPoderesAdd.length) {
    resumoLinhas.push(`<strong>Poder(es) escolhido(s):</strong> ${nomesPoderesAdd.join(", ")}`);
  }

  if (itensParaCriar.length) {
    const criados = await actor.createEmbeddedDocuments("Item", itensParaCriar);
    for (const c of criados || []) {
      if (c?.id && !hist.itensCriadosIds.includes(c.id)) {
        hist.itensCriadosIds.push(c.id);
      }
    }
    resumoLinhas.push(`<strong>Adicionados (${itensParaCriar.length}):</strong> ${itensParaCriar.map((i) => i.name).join(", ")}`);
  }

  updates[`flags.${MODULE_ID}.${FLAG_HISTORICO}`] = hist;
  await actor.update(updates);

  if (pendentesBusca.length) {
    resumoLinhas.push(`<em>Não encontrados nos compêndios:</em> ${pendentesBusca.join("; ")}`);
  }

  await _enviarLogChat(actor, `Subida de Nível (${nomeClasseAlvo} → Nv ${nivelFinalIntervalo})`, resumoLinhas);
  ui.notifications.info(`ParasitaAleatório: ${actor.name} evoluiu ${nomeClasseAlvo} para nível ${nivelFinalIntervalo}.`);
  actor.sheet?.render(true);
}

/**
 * Remove com segurança APENAS os itens, perícias, proficiências, campos e Tibares
 * aplicados pelo ParasitaAleatório na ficha do personagem (Clear).
 */
export async function limparAlteracoesParasita(actor, opcoes = {}) {
  const silencioso = Boolean(opcoes.silencioso);
  const hist = typeof actor.getFlag === "function" ? actor.getFlag(MODULE_ID, FLAG_HISTORICO) : null;
  if (!hist) {
    if (!silencioso) {
      ui.notifications.warn("ParasitaAleatório: nenhuma alteração registrada para limpar nesta ficha.");
    }
    return false;
  }

  const resumo = [];

  // 1. Remover itens criados pelo Parasita que ainda existam na ficha
  const idsExistentes = (hist.itensCriadosIds || []).filter((id) => actor.items.has(id));
  if (idsExistentes.length) {
    await actor.deleteEmbeddedDocuments("Item", idsExistentes);
    resumo.push(`<strong>Itens/Poderes removidos:</strong> ${idsExistentes.length}`);
  }

  // 2. Reverter empilhamentos (+qtd) em itens pré-existentes
  const reverterQtd = [];
  for (const [id, delta] of Object.entries(hist.itensEmpilhados || {})) {
    const it = actor.items.get(id);
    if (!it) continue;
    const novaQtd = Math.max(1, Number(it.system?.qtd || 1) - Number(delta || 0));
    reverterQtd.push({ _id: id, "system.qtd": novaQtd });
  }
  if (reverterQtd.length) {
    await actor.updateEmbeddedDocuments("Item", reverterQtd);
    resumo.push(`<strong>Quantidades revertidas:</strong> ${reverterQtd.length} item(ns)`);
  }

  // 3. Reverter níveis incrementados em classes pré-existentes
  const reverterNiveis = [];
  for (const [id, delta] of Object.entries(hist.niveisIncrementados || {})) {
    const it = actor.items.get(id);
    if (!it) continue;
    const novoNivel = Math.max(1, Number(it.system?.niveis || 1) - Number(delta || 0));
    reverterNiveis.push({ _id: id, "system.niveis": novoNivel });
  }
  if (reverterNiveis.length) {
    await actor.updateEmbeddedDocuments("Item", reverterNiveis);
    resumo.push(`<strong>Níveis revertidos:</strong> ${reverterNiveis.length} classe(s)`);
  }

  // 4. Reverter campos da ficha (detalhes, atributos, perícias, proficiências, dinheiro, flags)
  const updates = {};
  for (const [campo, valorAnterior] of Object.entries(hist.camposDetalhes || {})) {
    updates[`system.detalhes.${campo}`] = valorAnterior ?? "";
  }

  if (hist.atributosAnteriores && typeof hist.atributosAnteriores === "object") {
    for (const [key, valAnt] of Object.entries(hist.atributosAnteriores)) {
      updates[`system.atributos.${key}.base`] = Number(valAnt ?? 0);
    }
    resumo.push("<strong>Atributos base restaurados</strong>");
  }

  for (const sigla of hist.periciasMarcadas || []) {
    updates[`system.pericias.${sigla}.treinado`] = false;
  }
  if ((hist.periciasMarcadas || []).length) {
    resumo.push(`<strong>Perícias desmarcadas:</strong> ${hist.periciasMarcadas.length}`);
  }

  if (Number(hist.dinheiroAdicionado || 0) > 0) {
    const atualTp = Number(actor.system?.dinheiro?.tp || 0);
    updates["system.dinheiro.tp"] = Math.max(0, atualTp - Number(hist.dinheiroAdicionado));
    resumo.push(`<strong>Dinheiro inicial removido:</strong> -T$ ${hist.dinheiroAdicionado}`);
  }

  if ((hist.profArmasAdicionadas || []).length) {
    const remover = new Set(hist.profArmasAdicionadas);
    const atuais = (actor.system?.tracos?.profArmas?.value || []).filter((p) => !remover.has(p));
    updates["system.tracos.profArmas.value"] = atuais;
  }
  if ((hist.profArmadurasAdicionadas || []).length) {
    const remover = new Set(hist.profArmadurasAdicionadas);
    const atuais = (actor.system?.tracos?.profArmaduras?.value || []).filter((p) => !remover.has(p));
    updates["system.tracos.profArmaduras.value"] = atuais;
  }

  for (const flagKey of hist.flagsDefinidas || []) {
    updates[`flags.${MODULE_ID}.-=${flagKey}`] = null;
  }
  updates[`flags.${MODULE_ID}.-=${FLAG_HISTORICO}`] = null;

  await actor.update(updates);

  if (!silencioso) {
    await _enviarLogChat(actor, "Limpeza da Ficha (Clear)", resumo.length ? resumo : ["Campos restaurados."]);
    ui.notifications.info(`ParasitaAleatório: alterações limpas da ficha de ${actor.name}.`);
    actor.sheet?.render(true);
  }
  return true;
}

/**
 * Zera completamente a ficha do personagem (Reset Nível 0): remove TODOS os itens embutidos
 * (inclusive itens anteriores ao Parasita), zera atributos base/racial, desmarca perícias,
 * limpa detalhes, proficiências, dinheiro e flags do Parasita.
 */
export async function zerarFichaCompleta(actor) {
  const todosIds = Array.from(actor.items.keys ? actor.items.keys() : actor.items.map((i) => i.id));
  if (todosIds.length) {
    await actor.deleteEmbeddedDocuments("Item", todosIds);
  }

  const updates = {
    "system.detalhes.raca": "",
    "system.detalhes.origem": "",
    "system.detalhes.divindade": "",
    "system.dinheiro.tp": 0,
    "system.tracos.profArmas.value": [],
    "system.tracos.profArmaduras.value": [],
    [`flags.${MODULE_ID}.-=${FLAG_HISTORICO}`]: null,
    [`flags.${MODULE_ID}.-=${FLAG_ALMA_LIVRE}`]: null,
    [`flags.${MODULE_ID}.-=${FLAG_FAIXA_ETARIA}`]: null,
    [`flags.${MODULE_ID}.-=${FLAG_ESCOLAS_MAGIA}`]: null,
    [`flags.${MODULE_ID}.-=${FLAG_LINHAGEM}`]: null,
  };

  for (const { key } of ATRIBUTOS_CHAVES) {
    updates[`system.atributos.${key}.base`] = 0;
    updates[`system.atributos.${key}.racial`] = 0;
  }

  for (const sigla of Object.keys(MAPA_SIGLA_PARA_NOME)) {
    if (actor.system?.pericias?.[sigla]) {
      updates[`system.pericias.${sigla}.treinado`] = false;
    }
  }

  await actor.update(updates);
  await _enviarLogChat(actor, "Reset Completo da Ficha (Nível 0)", [
    `<strong>Todos os itens removidos:</strong> ${todosIds.length}`,
    "Atributos, perícias, proficiências, detalhes e Tibares zerados.",
  ]);
  ui.notifications.info(`ParasitaAleatório: ficha de ${actor.name} zerada completamente (${todosIds.length} itens removidos).`);
  actor.sheet?.render(true);
  return true;
}
