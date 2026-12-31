/**
 * ParasitaAleatório — Configurador & Raio-X da Ficha (ApplicationV2 — Foundry VTT v14)
 *
 * Exibe um diagnóstico completo da ficha (Atributos Base vs Racial Fixo/Escolhido,
 * Identidade & Recursos, Perícias com origem do treinamento, Histórico do Parasita)
 * e permite editar qualquer campo aplicando apenas o diff real no ator.
 */

import {
  MAPA_PERICIAS_PT_PARA_SIGLA,
  MAPA_SIGLA_PARA_NOME,
  MODULE_ID,
  buscarDocumentoPorNome,
  buscarRacaEspecial,
  carregarCatalogos,
  carregarIndicesCompendios,
  filtrarPoderesElegiveisSubida,
  normalizarNome,
  resolverOpcoesGrupoRaca,
} from "./catalog-loader.mjs";
import {
  FAMILIARES_ARCANISTA,
  FLAG_ALMA_LIVRE,
  FLAG_FAIXA_ETARIA,
  FLAG_HISTORICO,
  FLAG_LINHAGEM,
  FLAG_ORIGEM_ESCOLHA,
  LABEL_TAMANHO_T20,
  criarItemExFamiliar,
  marcarOrigemEscolhaPoder,
  normalizarCodigoTamanho,
  normalizarCodigoTipoCriatura,
} from "./actor-applier.mjs";
import { avaliarPrerequisitoPoder } from "./prereq-engine.mjs";
import {
  ATRIBUTOS_CHAVES,
  itemPermitidoPorRegrasOpcionais,
  lerRegrasOpcionais,
} from "./regras-opcionais.mjs";
import {
  aplicarIconeParasitaNaJanela,
  escapeHtml,
  obterElementoRaizApp,
  vincularAutocompleteSelects,
} from "./ui-helpers.mjs";

const BaseAppV2 =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.api?.ApplicationV2
    ? foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2)
    : class {};

export const FLAG_EDICAO_LOG_LIBERADA = "edicaoLogLiberada";

export const TIPOS_CRIATURA_OPCOES = [
  { key: "hum", label: "Humanoide" },
  { key: "mor", label: "Morto-vivo" },
  { key: "con", label: "Construto" },
  { key: "mon", label: "Monstro" },
  { key: "esp", label: "Espírito" },
  { key: "ani", label: "Animal" },
];

export const TAMANHOS_OPCOES = [
  { key: "min", label: LABEL_TAMANHO_T20.min },
  { key: "peq", label: LABEL_TAMANHO_T20.peq },
  { key: "med", label: LABEL_TAMANHO_T20.med },
  { key: "gra", label: LABEL_TAMANHO_T20.gra },
  { key: "eno", label: LABEL_TAMANHO_T20.eno },
  { key: "col", label: LABEL_TAMANHO_T20.col },
];

const LABELS_METODO_ROLAGEM = {
  "4d6_desc_menor": "4d6 descarta menor",
  "4d6": "4d6 descarta menor",
  "3d6": "3d6 direto",
  rolagem: "Rolagem",
};

const LABELS_FONTE_PODER = {
  raca: "Raça",
  origem: "Origem",
  divindade: "Divindade",
  classe_nv1: "Classe",
  nivel: "Subida de Nível",
};

const RACAS_ATRIBUTOS_LIVRES = new Set([
  "humano",
  "meio-elfo",
  "meio elfo",
  "lefou",
  "osteon",
  "soterrado",
  "mashin",
  "duende",
  "moreau",
]);

function _lerFlag(actor, chave) {
  if (!actor) return null;
  if (typeof actor.getFlag === "function") {
    const val = actor.getFlag(MODULE_ID, chave);
    if (val !== undefined && val !== null) return val;
  }
  return actor?.flags?.[MODULE_ID]?.[chave] ?? null;
}

function _listarItens(actor) {
  const itens = actor?.items;
  if (!itens) return [];
  if (Array.isArray(itens)) return itens;
  if (Array.isArray(itens.contents)) return itens.contents;
  if (typeof itens.values === "function") return Array.from(itens.values());
  return Array.from(itens);
}

function _lerCaminho(obj, caminho) {
  if (!obj || !caminho) return undefined;
  return String(caminho)
    .split(".")
    .reduce((acc, parte) => (acc != null ? acc[parte] : undefined), obj);
}

function _extrairChavesEscolhidas(valor) {
  if (Array.isArray(valor)) return valor.filter(Boolean).map((k) => String(k).toLowerCase());
  if (valor && typeof valor === "object") {
    return Object.entries(valor)
      .filter(([, delta]) => Number(delta || 0) !== 0)
      .map(([k]) => String(k).toLowerCase());
  }
  return [];
}

function _resolverOrigemPericia(sigla, treinado, hist) {
  if (!treinado) return "Não treinada";
  if (!hist || typeof hist !== "object") return "Manual";

  const porOrigem = hist.periciasPorOrigem || {};
  const emClasse = new Set([...(porOrigem.classe || []), ...(hist.periciasClasse || [])]);
  const emOrigem = new Set([...(porOrigem.origem || []), ...(hist.periciasOrigem || [])]);
  const emRaca = new Set([
    ...(porOrigem.raca || []),
    ...(hist.racaPericiasLivres || []),
    ...(hist.mashinPericias || []),
  ]);
  const emInt = new Set([...(porOrigem.inteligencia || []), ...(hist.periciasInteligencia || [])]);

  if (emClasse.has(sigla)) return "Classe";
  if (emOrigem.has(sigla)) return "Origem";
  if (emRaca.has(sigla)) return "Raça";
  if (emInt.has(sigla)) return "Inteligência";
  if (Array.isArray(hist.periciasMarcadas) && hist.periciasMarcadas.includes(sigla)) {
    return "Parasita";
  }
  return "Manual";
}

/**
 * Gera o relatório completo de Raio-X e configuração da ficha do ator.
 * Função pura (sem efeitos colaterais ou dependência de DOM/Foundry).
 */
export function montarRelatorioConfigFicha(actor) {
  const sys = actor?.system || {};
  const detalhes = sys.detalhes || {};
  const tracos = sys.tracos || {};
  const attributes = sys.attributes || {};
  const itens = _listarItens(actor);
  const raceItem = itens.find((i) => i?.type === "race") || null;

  const hist = _lerFlag(actor, FLAG_HISTORICO);
  const rolados = _lerFlag(actor, "atributosRolados");
  const temRolados = Boolean(
    rolados && (Array.isArray(rolados.valores) && rolados.valores.length > 0 || rolados.metodoId)
  );
  const nomeRaca = String(detalhes.raca || raceItem?.name || "").trim();
  const normRaca = normalizarNome(nomeRaca);

  // Conjuntos de atributos raciais escolhidos registrados no histórico
  const setMashin = new Set(_extrairChavesEscolhidas(hist?.mashinAtributos));
  const setDuende = new Set(_extrairChavesEscolhidas(hist?.duendeDons || hist?.duendeDonsAtributos));
  const setEscolhidosGeral = new Set([
    ..._extrairChavesEscolhidas(hist?.atributosRaciaisEscolhidos),
    ..._extrairChavesEscolhidas(hist?.racaAtributosEscolhidos),
    ...setMashin,
    ...setDuende,
  ]);
  const atrRaceDoc = raceItem?.system?.atributos || null;

  // 1. Atributos (6)
  const atributos = ATRIBUTOS_CHAVES.map(({ key, sigla, nome }) => {
    const raw = sys.atributos?.[key] || {};
    const base = Number(raw.base ?? 0);
    const racial = Number(raw.racial ?? 0);
    const totalCalculado = Number.isFinite(Number(raw.value))
      ? Number(raw.value)
      : base + racial + Number(raw.bonus ?? raw.outros ?? 0);
    const outros = Number.isFinite(Number(raw.bonus))
      ? Number(raw.bonus)
      : Number.isFinite(Number(raw.outros))
        ? Number(raw.outros)
        : totalCalculado - base - racial;

    let origemBase = "Pontos / Manual";
    if (temRolados) {
      const rotuloMetodo = LABELS_METODO_ROLAGEM[rolados.metodoId] || rolados.metodoId || "Rolagem";
      origemBase = `Rolado (${rotuloMetodo})`;
    } else if (hist?.atributosAnteriores) {
      origemBase = "Pontos (Parasita)";
    }

    let racialTipo = "nenhum";
    let origemRacial = "Sem bônus racial";
    if (racial !== 0) {
      const valorFixoDoc = Number(atrRaceDoc?.[key] ?? 0);
      const temFixoDoc = Number.isFinite(valorFixoDoc) && valorFixoDoc !== 0;
      const foiEscolhido = setEscolhidosGeral.has(key);

      if (foiEscolhido && temFixoDoc) {
        racialTipo = "escolhido";
        origemRacial = `Fixo da Raça (${valorFixoDoc > 0 ? `+${valorFixoDoc}` : valorFixoDoc}) + Escolhido pelo Player`;
      } else if (foiEscolhido) {
        racialTipo = "escolhido";
        const detalhe = setMashin.has(key)
          ? "Chassi Mashin"
          : setDuende.has(key)
            ? "Dons de Duende"
            : nomeRaca;
        origemRacial = detalhe ? `Escolhido pelo Player (${detalhe})` : "Escolhido pelo Player";
      } else if (temFixoDoc) {
        racialTipo = "fixo";
        origemRacial = nomeRaca ? `Fixo da Raça (${nomeRaca})` : "Fixo da Raça";
      } else if (atrRaceDoc || RACAS_ATRIBUTOS_LIVRES.has(normRaca)) {
        racialTipo = "escolhido";
        origemRacial = nomeRaca ? `Escolhido pelo Player (${nomeRaca})` : "Escolhido pelo Player";
      } else {
        racialTipo = "fixo";
        origemRacial = nomeRaca ? `Fixo da Raça (${nomeRaca})` : "Fixo da Raça";
      }
    }

    return {
      key,
      label: sigla,
      nome,
      base,
      racial,
      outros,
      total: totalCalculado,
      origemBase,
      origemRacial,
      racialTipo,
    };
  });

  // 2. Identidade & Recursos
  const tipoCriaturaKey = normalizarCodigoTipoCriatura(detalhes.tipo) || "hum";
  const tiposCriaturaOpcoes = TIPOS_CRIATURA_OPCOES.map((op) => ({
    ...op,
    selected: op.key === tipoCriaturaKey,
  }));

  const tamanhoKey = normalizarCodigoTamanho(tracos.tamanho) || "med";
  const tamanhosOpcoes = TAMANHOS_OPCOES.map((op) => ({
    ...op,
    selected: op.key === tamanhoKey,
  }));

  const pv = attributes.pv || {};
  const pm = attributes.pm || {};
  const defesa = attributes.defesa || {};
  const defesaAtributo = String(defesa.atributo || "des").toLowerCase();
  const defesaAtributoOpcoes = ATRIBUTOS_CHAVES.map(({ key, sigla }) => ({
    key,
    label: sigla,
    selected: key === defesaAtributo,
  }));

  const dinheiroRaw = sys.dinheiro || {};
  const dinheiro = {
    to: Number(dinheiroRaw.to ?? 0),
    tp: Number(dinheiroRaw.tp ?? dinheiroRaw.ts ?? 0),
    tc: Number(dinheiroRaw.tc ?? 0),
  };

  // 3. Perícias
  const periciasRaw = sys.pericias || {};
  const pericias = Object.entries(periciasRaw)
    .filter(([, dados]) => dados && typeof dados === "object")
    .map(([sigla, dados]) => {
      const treinado = Boolean(dados.treinado);
      const atributo = String(dados.atributo || "int").toLowerCase();
      const outros = Number(dados.outros ?? 0);
      const total = Number(dados.value ?? dados.total ?? 0);
      const nome = String(dados.label || MAPA_SIGLA_PARA_NOME[sigla] || sigla.toUpperCase());
      const origemTreino = _resolverOrigemPericia(sigla, treinado, hist);
      return {
        sigla,
        nome,
        atributo,
        atributoOpcoes: ATRIBUTOS_CHAVES.map(({ key, sigla: atrSigla }) => ({
          key,
          label: atrSigla,
          selected: key === atributo,
        })),
        treinado,
        outros,
        total,
        origemTreino,
        ehOficioCustom: sigla.startsWith("ofic") && sigla !== "ofic",
      };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  // 4. Histórico / Log da Ficha
  const classesAtor = itens.filter((i) => i?.type === "classe");
  const subidasLog = Array.isArray(hist?.subidas) && hist.subidas.length
    ? hist.subidas.map((s) => ({
        classe: s.classe || "Classe",
        modo: s.modo || "evoluir",
        nivelDe: Number(s.nivelDe ?? 0),
        nivelPara: Number(s.nivelPara ?? 1),
        nivelPersonagem: Number(s.nivelPersonagem ?? s.nivelPara ?? 2),
        poderes: Array.isArray(s.poderes) ? s.poderes : [],
        magias: Array.isArray(s.magias) ? s.magias : [],
      }))
    : Object.entries(hist?.niveisIncrementados || {}).map(([classeId, delta]) => {
        const cl = classesAtor.find((c) => c.id === classeId);
        const nivelAtual = Number(cl?.system?.niveis || delta || 1);
        return {
          classe: cl?.name || classeId,
          modo: "evoluir",
          nivelDe: Math.max(1, nivelAtual - Number(delta || 0)),
          nivelPara: nivelAtual,
          nivelPersonagem: nivelAtual,
          poderes: [],
          magias: [],
        };
      });

  const poderesRastreados = itens
    .filter((i) => i?.type === "poder")
    .map((p) => {
      const origem =
        (typeof p.getFlag === "function" ? p.getFlag(MODULE_ID, FLAG_ORIGEM_ESCOLHA) : null) ??
        p?.flags?.[MODULE_ID]?.[FLAG_ORIGEM_ESCOLHA] ??
        null;
      if (!origem) return null;
      return {
        nome: p.name,
        fonte: origem.fonte,
        fonteLabel: LABELS_FONTE_PODER[origem.fonte] || origem.fonte,
        nivel: Number(origem.nivel || 1),
      };
    })
    .filter(Boolean);

  const historicoResumo = {
    possuiHistorico: Boolean(hist || poderesRastreados.length),
    criacao: {
      raca: nomeRaca || "—",
      origem: String(detalhes.origem || "—"),
      divindade: String(detalhes.divindade || "—"),
      itensCriadosQtd: Array.isArray(hist?.itensCriadosIds) ? hist.itensCriadosIds.length : 0,
      periciasMarcadasQtd: Array.isArray(hist?.periciasMarcadas) ? hist.periciasMarcadas.length : 0,
      dinheiroAdicionado: Number(hist?.dinheiroAdicionado || 0),
      faixaEtaria: _lerFlag(actor, FLAG_FAIXA_ETARIA) || "",
      linhagem: _lerFlag(actor, FLAG_LINHAGEM) || "",
      almaLivre: _lerFlag(actor, FLAG_ALMA_LIVRE) || "",
    },
    subidas: subidasLog,
    poderesRastreados,
  };

  return {
    nome: String(actor?.name || ""),
    raca: nomeRaca,
    tipoCriaturaKey,
    tiposCriaturaOpcoes,
    tamanhoKey,
    tamanhosOpcoes,
    pvAtual: Number(pv.value ?? 0),
    pvMax: Number(pv.max ?? 0),
    pvTemp: Number(pv.temp ?? 0),
    pmAtual: Number(pm.value ?? 0),
    pmMax: Number(pm.max ?? 0),
    pmTemp: Number(pm.temp ?? 0),
    defesaAtributo,
    defesaAtributoOpcoes,
    defesaOutros: Number(defesa.outros ?? 0),
    dinheiro,
    atributos,
    pericias,
    historicoResumo,
  };
}

/**
 * Coleta apenas os campos `[data-cfg-field]` realmente alterados em relação ao `actor`,
 * preservando tipos (`number` vs `boolean` em `treinado`, etc.).
 */
export function coletarDiffConfigApp(root, actor) {
  const patch = {};
  if (!root || typeof root.querySelectorAll !== "function") return patch;

  const elementos = root.querySelectorAll("[data-cfg-field]");
  for (const el of elementos) {
    if (!el || el.disabled) continue;
    const campo = el.dataset?.cfgField || el.getAttribute?.("data-cfg-field");
    if (!campo) continue;

    const valorAtual = _lerCaminho(actor, campo);
    const tipoInput = String(el.type || "").toLowerCase();

    let novoValor;
    if (tipoInput === "checkbox") {
      if (typeof valorAtual === "number") {
        novoValor = el.checked ? 1 : 0;
      } else {
        novoValor = Boolean(el.checked);
      }
      const atualNormalizado = typeof valorAtual === "number" ? (valorAtual ? 1 : 0) : Boolean(valorAtual);
      if (novoValor === atualNormalizado) continue;
    } else if (tipoInput === "number") {
      const bruto = String(el.value ?? "").trim();
      const num = bruto === "" ? 0 : Number(bruto);
      if (!Number.isFinite(num)) continue;
      novoValor = num;
      const atualNum = Number(valorAtual ?? 0);
      if (Number.isFinite(atualNum) && novoValor === atualNum) continue;
    } else {
      novoValor = String(el.value ?? "");
      const atualStr = valorAtual == null ? "" : String(valorAtual);
      if (novoValor === atualStr) continue;
    }

    patch[campo] = novoValor;
  }

  return patch;
}

const CLASSES_DOIS_PODERES_CONCEDIDOS = new Set([
  "clerigo",
  "frade",
  "paladino",
  "santo",
  "druida",
  "ermitao",
]);

function _detectarCategoriaPoderLivre(texto) {
  const norm = normalizarNome(texto);
  if (norm.includes("combate")) return "combate";
  if (norm.includes("destino")) return "destino";
  if (norm.includes("magia")) return "magia";
  if (norm.includes("tormenta")) return "tormenta";
  return "geral";
}

function _poderPertenceCategoria(entry, categoria) {
  if (!entry) return false;
  const tipo = normalizarNome(entry.tipoPoder || entry.system?.tipo || "");
  const sub = normalizarNome(entry.subtipoPoder || entry.subtipo || entry.system?.subtipo || "");
  const catNorm = normalizarNome(entry.categoria || "");
  const combinados = `${tipo} ${sub} ${catNorm}`.trim();

  if (categoria === "geral") {
    return (
      combinados.includes("combate") ||
      combinados.includes("destino") ||
      combinados.includes("magia") ||
      combinados.includes("tormenta") ||
      tipo === "geral"
    );
  }
  return combinados.includes(categoria);
}

/**
 * Verifica se o usuário pode editar o log/configurações avançadas da ficha.
 * - GM sempre pode editar (`ehGM === true`).
 * - Jogador só pode editar quando o GM liberou explicitamente via flag `edicaoLogLiberada`.
 */
export function usuarioPodeEditarLogFicha(actor, ehGM = false) {
  if (ehGM === true) return true;
  return Boolean(_lerFlag(actor, FLAG_EDICAO_LOG_LIBERADA));
}

function _construirContextoPrereqDoAtor(actor, excluirItemId = null) {
  const sys = actor?.system || {};
  const itens = _listarItens(actor);
  const atributos = {};
  for (const { key } of ATRIBUTOS_CHAVES) {
    const raw = sys.atributos?.[key] || {};
    atributos[key] = Number.isFinite(Number(raw.value))
      ? Number(raw.value)
      : Number(raw.base ?? 0) + Number(raw.racial ?? 0);
  }

  const periciasTreinadas = new Set();
  for (const [sigla, p] of Object.entries(sys.pericias || {})) {
    if (p && Boolean(p.treinado)) periciasTreinadas.add(sigla);
  }

  const poderesNomes = new Set();
  const classes = [];
  let circuloMaxMagia = 0;
  let possuiMagias = false;
  for (const it of itens) {
    if (!it) continue;
    if (it.type === "poder") {
      if (!excluirItemId || it.id !== excluirItemId) {
        poderesNomes.add(normalizarNome(it.name));
      }
    }
    if (it.type === "classe") classes.push(it);
    if (it.type === "magia") {
      possuiMagias = true;
      circuloMaxMagia = Math.max(circuloMaxMagia, Number(it.system?.circulo || 1));
    }
  }

  const nivelTotal = Math.max(
    1,
    classes.reduce((acc, c) => acc + Number(c.system?.niveis || 1), 0) ||
      Number(sys.attributes?.nivel?.value || 1)
  );

  const proficiencias = new Set([
    ...(sys.tracos?.profArmas?.value || []).map(normalizarNome),
    ...(sys.tracos?.profArmaduras?.value || []).map(normalizarNome),
  ]);

  return {
    atributos,
    periciasTreinadas,
    poderesNomes,
    nivelTotal,
    proficiencias,
    possuiMagias,
    circuloMaxMagia,
  };
}

/**
 * Formata o aviso claro exibido em notificação e no Chat quando o jogador
 * completa uma pendência de Nível 1 pelo Configurador da Ficha.
 */
export function formatarAvisoPendenciaSelecionada({ actorNome = "Personagem", campo = "", escolhaNome = "" } = {}) {
  const nomeAtor = String(actorNome || "Personagem").trim();
  const nomeEscolha = String(escolhaNome || "").trim();
  const nomeCampo = String(campo || "").trim();
  return `${nomeAtor} selecionou ${nomeEscolha} no campo ${nomeCampo}.`;
}

/**
 * Detecta pendências de Nível 1 na ficha (Origem incompleta e Poderes Concedidos de Divindade)
 * considerando os atributos, perícias e poderes atuais do personagem.
 * Função pura (sem efeitos colaterais).
 */
export function detectarPendenciasNivel1Ficha(actor, catalogos = null, poderesIdx = []) {
  if (!actor || !catalogos) return [];
  const pendencias = [];
  const sys = actor.system || {};
  const detalhes = sys.detalhes || {};
  const itens = _listarItens(actor);
  const hist = _lerFlag(actor, FLAG_HISTORICO);
  const ctxPrereq = _construirContextoPrereqDoAtor(actor);
  const poderesLista = Array.isArray(poderesIdx) ? poderesIdx : [];

  const mapaPoderesPorNorm = new Map();
  for (const p of poderesLista) {
    const n = p?.norm || normalizarNome(p?.name || "");
    if (n && !mapaPoderesPorNorm.has(n)) mapaPoderesPorNorm.set(n, p);
  }

  // 1. Pendência de Origem
  const nomeOrigem = String(detalhes.origem || "").trim();
  if (nomeOrigem && Array.isArray(catalogos.origens)) {
    const origemCat = catalogos.origens.find(
      (o) => normalizarNome(o?.nome) === normalizarNome(nomeOrigem)
    );
    if (origemCat) {
      const limiteBeneficios = Number(origemCat.escolhas_beneficio || 2);
      const periciasCat = (origemCat.pericias || [])
        .map((nome) => ({
          nome: String(nome),
          sigla: MAPA_PERICIAS_PT_PARA_SIGLA[normalizarNome(nome)] || "",
        }))
        .filter((p) => p.sigla);

      const poderesCatBrutos =
        limiteBeneficios === 1
          ? [origemCat.poder_unico || origemCat.nome]
          : Array.isArray(origemCat.poderes)
            ? origemCat.poderes
            : [];

      const poderLivreTexto = poderesCatBrutos.find((p) => /a sua escolha/i.test(String(p || ""))) || "";
      const poderesFixosCat = poderesCatBrutos.filter((p) => p && !/a sua escolha/i.test(String(p)));

      // Perícias obtidas pela origem
      const porOrigem = hist?.periciasPorOrigem || {};
      const siglasOrigemHist = new Set([
        ...(porOrigem.origem || []),
        ...(hist?.origemPericias || []).map((p) => MAPA_PERICIAS_PT_PARA_SIGLA[normalizarNome(p)] || p),
      ]);
      const siglasOutrasFontes = new Set([
        ...(porOrigem.classe || []),
        ...(porOrigem.raca || []),
        ...(porOrigem.inteligencia || []),
      ]);

      const periciasOrigemObtidas = new Set();
      for (const s of siglasOrigemHist) {
        if (s) periciasOrigemObtidas.add(s);
      }
      if (periciasOrigemObtidas.size === 0) {
        for (const pCat of periciasCat) {
          if (ctxPrereq.periciasTreinadas.has(pCat.sigla) && !siglasOutrasFontes.has(pCat.sigla)) {
            periciasOrigemObtidas.add(pCat.sigla);
          }
        }
      }

      // Poderes obtidos pela origem
      const poderesFixosNormSet = new Set(poderesFixosCat.map(normalizarNome));
      const poderesOrigemObtidos = new Set();
      for (const pNome of hist?.origemPoderes || []) {
        const n = normalizarNome(pNome);
        if (n) poderesOrigemObtidos.add(n);
      }
      for (const it of itens) {
        if (it?.type !== "poder") continue;
        const n = normalizarNome(it.name);
        const origFlag =
          (typeof it.getFlag === "function" ? it.getFlag(MODULE_ID, FLAG_ORIGEM_ESCOLHA) : null) ??
          it?.flags?.[MODULE_ID]?.[FLAG_ORIGEM_ESCOLHA];
        if (origFlag?.fonte === "origem" || poderesFixosNormSet.has(n)) {
          poderesOrigemObtidos.add(n);
        }
      }

      const beneficiosObtidos = periciasOrigemObtidas.size + poderesOrigemObtidos.size;
      const faltando = Math.max(0, limiteBeneficios - beneficiosObtidos);

      if (faltando > 0) {
        if (poderLivreTexto) {
          const categoria = _detectarCategoriaPoderLivre(poderLivreTexto);
          const opcoes = poderesLista
            .filter((p) => {
              if (!p || !p.name) return false;
              const n = p.norm || normalizarNome(p.name);
              if (ctxPrereq.poderesNomes.has(n)) return false;
              if (!_poderPertenceCategoria(p, categoria)) return false;
              const aval = avaliarPrerequisitoPoder(p, ctxPrereq, catalogos);
              return aval.elegivel;
            })
            .map((p) => ({
              uuid: p.uuid || "",
              name: p.name,
              valor: p.uuid ? `uuid:${p.uuid}` : `poder:${p.name}`,
              label: p.name,
            }))
            .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

          pendencias.push({
            id: "origem_poder_livre",
            fonte: "origem",
            campo: `Origem (${origemCat.nome}) — Poder`,
            categoria,
            tipo: "poder",
            faltando,
            descricao: `Falta(m) ${faltando} benefício(s) de ${origemCat.nome} (${poderLivreTexto}).`,
            opcoes,
          });
        }

        const opcoesPericias = periciasCat
          .filter((p) => !ctxPrereq.periciasTreinadas.has(p.sigla))
          .map((p) => ({
            sigla: p.sigla,
            nome: p.nome,
            name: p.nome,
            valor: `pericia:${p.sigla}`,
            label: `Perícia: ${p.nome}`,
          }));

        const opcoesPoderes = poderesFixosCat
          .filter((nomePod) => !ctxPrereq.poderesNomes.has(normalizarNome(nomePod)))
          .map((nomePod) => {
            const idxEntry = mapaPoderesPorNorm.get(normalizarNome(nomePod));
            return {
              uuid: idxEntry?.uuid || "",
              name: nomePod,
              valor: idxEntry?.uuid ? `uuid:${idxEntry.uuid}` : `poder:${nomePod}`,
              label: `Poder: ${nomePod}`,
            };
          });

        if (opcoesPericias.length > 0 || opcoesPoderes.length > 0) {
          pendencias.push({
            id: "origem_beneficio",
            fonte: "origem",
            campo: `Origem (${origemCat.nome}) — Benefício`,
            tipo: "origem_beneficio",
            faltando,
            descricao: `Falta(m) ${faltando} benefício(s) fixo(s) de ${origemCat.nome}.`,
            opcoesPericias,
            opcoesPoderes,
            opcoes: [...opcoesPericias, ...opcoesPoderes],
          });
        }
      }
    }
  }

  // 2. Pendência de Divindade
  const nomeDiv = String(detalhes.divindade || "").trim();
  if (nomeDiv) {
    const todasDivs = [
      ...(catalogos.divindades || []),
      ...(catalogos.deusesMenores || []),
      ...(catalogos.deusesAntigos || []),
    ];
    const divCat = todasDivs.find((d) => normalizarNome(d?.nome) === normalizarNome(nomeDiv));
    if (divCat && Array.isArray(divCat.poderes_concedidos) && divCat.poderes_concedidos.length > 0) {
      const classesNomes = itens
        .filter((i) => i?.type === "classe")
        .map((c) => normalizarNome(c.name));
      const ehDeusMenor = divCat.categoria === "menor";
      const limiteDiv =
        !ehDeusMenor && classesNomes.some((c) => CLASSES_DOIS_PODERES_CONCEDIDOS.has(c)) ? 2 : 1;

      const poderesDivNorm = new Set(divCat.poderes_concedidos.map(normalizarNome));
      let possuidosDiv = 0;
      for (const it of itens) {
        if (it?.type !== "poder") continue;
        const n = normalizarNome(it.name);
        const origFlag =
          (typeof it.getFlag === "function" ? it.getFlag(MODULE_ID, FLAG_ORIGEM_ESCOLHA) : null) ??
          it?.flags?.[MODULE_ID]?.[FLAG_ORIGEM_ESCOLHA];
        if (poderesDivNorm.has(n) || origFlag?.fonte === "divindade") {
          possuidosDiv += 1;
        }
      }

      if (possuidosDiv < limiteDiv) {
        const opcoesDiv = divCat.poderes_concedidos
          .filter((nomePod) => !ctxPrereq.poderesNomes.has(normalizarNome(nomePod)))
          .map((nomePod) => {
            const idxEntry = mapaPoderesPorNorm.get(normalizarNome(nomePod));
            return {
              uuid: idxEntry?.uuid || "",
              name: nomePod,
              valor: idxEntry?.uuid ? `uuid:${idxEntry.uuid}` : `poder:${nomePod}`,
              label: nomePod,
            };
          });

        if (opcoesDiv.length > 0) {
          pendencias.push({
            id: "divindade_poder",
            fonte: "divindade",
            campo: `Divindade (${divCat.nome}) — Poder Concedido`,
            tipo: "poder",
            faltando: limiteDiv - possuidosDiv,
            descricao: `Falta(m) ${limiteDiv - possuidosDiv} poder(es) concedido(s) de ${divCat.nome}.`,
            opcoes: opcoesDiv,
          });
        }
      }
    }
  }

  return pendencias;
}

function _coletarNomesHabilidadesObrigatoriasClasse(catalogos) {
  const set = new Set();
  for (const c of catalogos?.classes || []) {
    for (const lista of Object.values(c?.habilidades_por_nivel || {})) {
      for (const h of lista || []) {
        const hn = normalizarNome(h);
        if (hn && !hn.startsWith("poder de ")) set.add(hn);
      }
    }
  }
  return set;
}

function _coletarDistincoesPossuidas(itens = []) {
  const set = new Set();
  for (const it of itens) {
    if (it?.type !== "poder") continue;
    const raw = String(it.name || "");
    if (!raw.includes("🔖")) continue;
    const sub = normalizarNome(it.system?.subtipo || "");
    if (sub && !["distincoes", "distincao", "marcas", "marca da distincao"].includes(sub)) {
      set.add(sub);
    }
    const limpo = normalizarNome(
      raw.replace(/[🔖📜]/g, "").replace(/^marca\s+d[aeo]\s+/i, "")
    );
    if (limpo) set.add(limpo);
  }
  return set;
}

function _ehComplicacaoOuDistincaoProibida(entry, distincoesPossuidas = new Set()) {
  if (!entry) return true;
  if (entry.ehMarcaDistincao || entry.ehPrincipalDistincao) return true;

  const tipo = normalizarNome(entry.tipoPoder || entry.system?.tipo || "");
  const sub = normalizarNome(entry.subtipoPoder || entry.subtipo || entry.system?.subtipo || "");
  const pasta = normalizarNome(entry.folderName || "");
  const caminhoPastas = Array.isArray(entry.folderPath)
    ? entry.folderPath.map(normalizarNome).join(" ")
    : "";
  const tudo = `${tipo} ${sub} ${pasta} ${caminhoPastas}`;

  if (tudo.includes("complicac")) return true;

  if (tudo.includes("distinc")) {
    const nomeDist = normalizarNome(entry.nomeDistincao || sub || pasta);
    if (!nomeDist || !distincoesPossuidas.has(nomeDist)) return true;
  }
  return false;
}

/**
 * Lista habilidades de Raças Especiais (e suas cascatas: Talentos do Bando, Diferentão,
 * Ex-Familiar, Chassi Mashin → Maravilha Mecânica) presentes na ficha que podem ser trocadas
 * por outra opção válida do mesmo grupo, respeitando `excluir` e pré-requisitos.
 * Função pura (sem efeitos colaterais).
 */
export function listarTrocasRacaEspecialFicha(actor, catalogos = null, poderesIdx = []) {
  if (!actor || !catalogos) return [];
  const listaPoderesIdx = Array.isArray(poderesIdx) ? poderesIdx : [];
  const itens = _listarItens(actor);
  const raceItem = itens.find((i) => i?.type === "race") || null;
  const nomeRaca = String(actor.system?.detalhes?.raca || raceItem?.name || "").trim();
  const regrasOpc = lerRegrasOpcionais();
  const nomesHabilidadesObrigatorias = _coletarNomesHabilidadesObrigatoriasClasse(catalogos);
  const distincoesPossuidas = _coletarDistincoesPossuidas(itens);

  const poderesAtor = itens.filter((i) => i?.type === "poder");
  const setPoderesAtorNorm = new Set(poderesAtor.map((p) => normalizarNome(p.name)));
  const classesAtorNorm = new Set(
    itens.filter((i) => i?.type === "classe").map((c) => normalizarNome(c.name)).filter(Boolean)
  );
  const grupos = [];
  const grupoIdsVistos = new Set();

  const adicionarGrupo = (g) => {
    if (!g) return;
    const gid = String(g.id || normalizarNome(g.label || "grupo"));
    if (grupoIdsVistos.has(gid)) return;
    grupoIdsVistos.add(gid);
    grupos.push({ ...g, id: gid });
  };

  // 1. Grupos da própria raça especial
  const racaEsp = nomeRaca ? buscarRacaEspecial(catalogos, nomeRaca) : null;
  if (racaEsp && Array.isArray(racaEsp.grupos_escolha)) {
    for (const g of racaEsp.grupos_escolha) {
      adicionarGrupo(g);
      if (g?.regra_mashin?.maravilha_mecanica) {
        adicionarGrupo({
          id: `${g.id || "mashin"}_maravilha`,
          ...g.regra_mashin.maravilha_mecanica,
        });
      }
    }
  }

  // 2. Cascata Talentos do Bando (mesmo se a raça principal for Vampiro via Resquícios da Outra Vida!)
  const racaKobolds = buscarRacaEspecial(catalogos, "Kobolds");
  const grupoTalentosBando = racaKobolds?.grupos_escolha?.find((g) => g.id === "talentos_bando");
  if (grupoTalentosBando) {
    const temTalentosBando = setPoderesAtorNorm.has("talentos do bando");
    const temAlgumTalento = (grupoTalentosBando.opcoes_fallback || []).some((n) =>
      setPoderesAtorNorm.has(normalizarNome(n))
    );
    if (temTalentosBando || temAlgumTalento) {
      adicionarGrupo(grupoTalentosBando);
    }
  }

  // 3. Cascata Chassi Mashin → Maravilha Mecânica
  if (setPoderesAtorNorm.has("chassi mashin") || setPoderesAtorNorm.has("mashin")) {
    const racaGolem = buscarRacaEspecial(catalogos, "Golem");
    const grpChassi = racaGolem?.grupos_escolha?.find((g) => g?.regra_mashin?.maravilha_mecanica);
    if (grpChassi?.regra_mashin?.maravilha_mecanica) {
      adicionarGrupo({
        id: "golem_chassi_maravilha",
        ...grpChassi.regra_mashin.maravilha_mecanica,
      });
    }
  }

  const trocas = [];
  const itensJaListados = new Set();
  const idsUsadosEmGrupos = new Set();

  for (const grupo of grupos) {
    const opcoesGrupo = resolverOpcoesGrupoRaca(grupo, listaPoderesIdx);
    if (!opcoesGrupo.length) continue;

    const setOpcoesGrupoNorm = new Set(opcoesGrupo.map((op) => op.norm || normalizarNome(op.name)));
    const grupoId = String(grupo.id || normalizarNome(grupo.label || "grupo"));
    const grupoLabel = String(grupo.label || grupo.id || "Habilidade Racial")
      .replace(/\s*\(escolha\s+\d+\)/i, "")
      .trim();

    for (const item of poderesAtor) {
      const normItem = normalizarNome(item.name);
      if (!setOpcoesGrupoNorm.has(normItem)) continue;
      const chaveUnica = `${grupoId}:${item.id || normItem}`;
      if (itensJaListados.has(chaveUnica)) continue;

      const opcoesSubstitutas = opcoesGrupo
        .filter((op) => {
          const opNorm = op.norm || normalizarNome(op.name);
          if (opNorm === normItem || setPoderesAtorNorm.has(opNorm)) return false;
          if (_ehComplicacaoOuDistincaoProibida(op, distincoesPossuidas)) return false;
          if (!itemPermitidoPorRegrasOpcionais(op, regrasOpc)) return false;
          return true;
        })
        .map((op) => ({
          uuid: op.uuid || "",
          nome: op.name,
        }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

      if (opcoesSubstitutas.length === 0) continue;
      itensJaListados.add(chaveUnica);
      if (item.id) idsUsadosEmGrupos.add(item.id);
      trocas.push({
        grupoId,
        grupoLabel,
        itemAtualId: item.id,
        itemAtualNome: item.name,
        opcoesSubstitutas,
      });
    }
  }

  // 4. Cascata Ex-Familiar (trocar entre os outros 9 familiares básicos de Arcanista)
  for (const item of poderesAtor) {
    const famIdFlag =
      (typeof item.getFlag === "function" ? item.getFlag(MODULE_ID, "exFamiliarId") : null) ??
      item?.flags?.[MODULE_ID]?.exFamiliarId ??
      null;
    const ehExFamiliarNome = /^ex-?familiar\s*:/i.test(String(item.name || ""));
    if (!famIdFlag && !ehExFamiliarNome) continue;

    const normAtual = normalizarNome(
      famIdFlag || String(item.name || "").replace(/^ex-?familiar\s*:\s*/i, "")
    );
    const opcoesSubstitutas = FAMILIARES_ARCANISTA.filter(
      (f) => f.id !== normAtual && normalizarNome(f.nome) !== normAtual
    ).map((f) => ({
      uuid: `ex_familiar:${f.id}`,
      nome: `Ex-Familiar: ${f.nome}`,
    }));

    if (opcoesSubstitutas.length > 0) {
      if (item.id) idsUsadosEmGrupos.add(item.id);
      trocas.push({
        grupoId: "ex_familiar",
        grupoLabel: "Talentos do Bando — Ex-Familiar",
        itemAtualId: item.id,
        itemAtualNome: item.name,
        opcoesSubstitutas,
      });
    }
  }

  // 5. Cascata Diferentão (poder de classe de outra classe ou poder de classe marcado como fonte "raca")
  if (setPoderesAtorNorm.has("diferentao") && listaPoderesIdx.length > 0) {
    const mapaIdxPorNorm = new Map();
    for (const p of listaPoderesIdx) {
      const n = p?.norm || normalizarNome(p?.name || "");
      if (n && !mapaIdxPorNorm.has(n)) mapaIdxPorNorm.set(n, p);
    }

    for (const item of poderesAtor) {
      if (item.id && idsUsadosEmGrupos.has(item.id)) continue;
      const normItem = normalizarNome(item.name);
      if (normItem === "diferentao" || normItem === "talentos do bando") continue;

      const origFlag =
        (typeof item.getFlag === "function" ? item.getFlag(MODULE_ID, FLAG_ORIGEM_ESCOLHA) : null) ??
        item?.flags?.[MODULE_ID]?.[FLAG_ORIGEM_ESCOLHA];
      const idxRef = mapaIdxPorNorm.get(normItem);
      const tipoItem = normalizarNome(item.system?.tipo || idxRef?.tipoPoder || "");
      const subItem = normalizarNome(item.system?.subtipo || idxRef?.subtipoPoder || idxRef?.subtipo || "");

      const ehPoderClasse = tipoItem === "classe";
      const ehDeOutraClasse =
        ehPoderClasse && Boolean(subItem) && classesAtorNorm.size > 0 && !classesAtorNorm.has(subItem);
      const ehClasseViaRaca = origFlag?.fonte === "raca" && ehPoderClasse;

      if (!ehClasseViaRaca && !ehDeOutraClasse) continue;

      const ctxSemAtual = _construirContextoPrereqDoAtor(actor, item.id);
      const opcoesSubstitutas = [];
      const vistos = new Set();
      for (const p of listaPoderesIdx) {
        if (!p || !p.name) continue;
        if (_ehComplicacaoOuDistincaoProibida(p, distincoesPossuidas)) continue;
        if (!itemPermitidoPorRegrasOpcionais(p, regrasOpc)) continue;
        const pTipo = normalizarNome(p.tipoPoder || p.system?.tipo || "");
        if (pTipo !== "classe") continue;
        const opNorm = p.norm || normalizarNome(p.name);
        if (!opNorm || vistos.has(opNorm) || setPoderesAtorNorm.has(opNorm)) continue;
        if (nomesHabilidadesObrigatorias.has(opNorm)) continue;
        if (!avaliarPrerequisitoPoder(p, ctxSemAtual, catalogos).elegivel) continue;
        vistos.add(opNorm);
        opcoesSubstitutas.push({
          uuid: p.uuid || "",
          nome: p.name,
        });
      }
      opcoesSubstitutas.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

      if (opcoesSubstitutas.length > 0) {
        if (item.id) idsUsadosEmGrupos.add(item.id);
        trocas.push({
          grupoId: "diferentao_poder_classe",
          grupoLabel: "Diferentão — Poder de Classe",
          itemAtualId: item.id,
          itemAtualNome: item.name,
          opcoesSubstitutas,
        });
      }
    }
  }

  return trocas;
}

function _poderPertenceClasses(entry, classesAtorNorm) {
  if (!entry || !classesAtorNorm || classesAtorNorm.size === 0) return false;
  if (entry.ehMarcaDistincao || entry.ehPrincipalDistincao) return false;
  const sub = normalizarNome(entry.subtipoPoder || entry.subtipo || entry.system?.subtipo || "");
  const tipo = normalizarNome(entry.tipoPoder || entry.system?.tipo || "");
  const pastas = Array.isArray(entry.folderPath) ? entry.folderPath.map(normalizarNome) : [];

  for (const cl of classesAtorNorm) {
    if (!cl) continue;
    if (sub === cl || sub.includes(cl)) return true;
    if (tipo === "classe" && pastas.some((p) => p === cl || p.includes(cl))) return true;
  }
  return false;
}

/**
 * Agrupa todas as escolhas trocáveis da ficha em seções contraíveis (Raça Especial,
 * Origem, Divindade, Poderes de Classe & Nível), aplicando trava estrita de regras T20:
 * nunca inclui poderes já possuídos ou cujos pré-requisitos não sejam cumpridos.
 * Função pura (sem efeitos colaterais).
 */
export function listarSecoesEdicaoLogFicha(actor, catalogos = null, poderesIdx = []) {
  if (!actor || !catalogos || !Array.isArray(poderesIdx) || poderesIdx.length === 0) return [];
  const sys = actor.system || {};
  const detalhes = sys.detalhes || {};
  const itens = _listarItens(actor);
  const poderesAtor = itens.filter((i) => i?.type === "poder");
  const poderesPossuidosNorm = new Set(poderesAtor.map((p) => normalizarNome(p.name)));
  const idsClassificados = new Set();
  const regrasOpc = lerRegrasOpcionais();
  const nomesHabilidadesObrigatorias = _coletarNomesHabilidadesObrigatoriasClasse(catalogos);
  const distincoesPossuidas = _coletarDistincoesPossuidas(itens);

  const mapaPoderesPorNorm = new Map();
  for (const p of poderesIdx) {
    const n = p?.norm || normalizarNome(p?.name || "");
    if (n && !mapaPoderesPorNorm.has(n)) mapaPoderesPorNorm.set(n, p);
  }

  const secoes = [];

  // 1. Raça Especial
  const trocasRaca = listarTrocasRacaEspecialFicha(actor, catalogos, poderesIdx);
  if (trocasRaca.length > 0) {
    const entradasRaca = trocasRaca.map((t) => {
      if (t.itemAtualId) idsClassificados.add(t.itemAtualId);
      return {
        itemAtualId: t.itemAtualId,
        itemAtualNome: t.itemAtualNome,
        fonte: "raca",
        nivel: 1,
        badge: t.grupoLabel || "Raça",
        opcoesValidas: t.opcoesSubstitutas.map((o) => ({
          uuid: o.uuid,
          nome: o.nome,
          subtitulo: t.grupoLabel || "Raça Especial",
        })),
      };
    });
    secoes.push({
      id: "raca_especial",
      titulo: "Raça Especial",
      icone: "fa-solid fa-dna",
      entradas: entradasRaca,
    });
  }

  // 2. Origem
  const nomeOrigem = String(detalhes.origem || "").trim();
  const origemCat =
    nomeOrigem && Array.isArray(catalogos.origens)
      ? catalogos.origens.find((o) => normalizarNome(o?.nome) === normalizarNome(nomeOrigem))
      : null;
  if (origemCat) {
    const poderesCatBrutos =
      Number(origemCat.escolhas_beneficio || 2) === 1
        ? [origemCat.poder_unico || origemCat.nome]
        : Array.isArray(origemCat.poderes)
          ? origemCat.poderes
          : [];
    const poderLivreTexto = poderesCatBrutos.find((p) => /a sua escolha/i.test(String(p || ""))) || "";
    const temPoderLivre = Boolean(poderLivreTexto);
    const categoriaLivre = temPoderLivre ? _detectarCategoriaPoderLivre(poderLivreTexto) : "";
    const poderesFixosNorm = new Set(
      poderesCatBrutos.filter((p) => p && !/a sua escolha/i.test(String(p))).map(normalizarNome)
    );

    const itensOrigemAtor = poderesAtor.filter((item) => {
      if (idsClassificados.has(item.id)) return false;
      const normItem = normalizarNome(item.name);
      const origFlag =
        (typeof item.getFlag === "function" ? item.getFlag(MODULE_ID, FLAG_ORIGEM_ESCOLHA) : null) ??
        item?.flags?.[MODULE_ID]?.[FLAG_ORIGEM_ESCOLHA];
      return origFlag?.fonte === "origem" || poderesFixosNorm.has(normItem);
    });

    const entradasOrigem = [];
    for (const item of itensOrigemAtor) {
      idsClassificados.add(item.id);
      const outroItemOrigemUsaSlotLivre = itensOrigemAtor.some(
        (outro) => outro.id !== item.id && !poderesFixosNorm.has(normalizarNome(outro.name))
      );
      const podeUsarPoolLivre = temPoderLivre && !outroItemOrigemUsaSlotLivre;

      const ctxSemAtual = _construirContextoPrereqDoAtor(actor, item.id);
      const opcoesValidas = [];
      const vistos = new Set();

      for (const p of poderesIdx) {
        if (!p || !p.name) continue;
        if (_ehComplicacaoOuDistincaoProibida(p, distincoesPossuidas)) continue;
        if (!itemPermitidoPorRegrasOpcionais(p, regrasOpc)) continue;
        const n = p.norm || normalizarNome(p.name);
        if (!n || vistos.has(n) || poderesPossuidosNorm.has(n)) continue;
        if (nomesHabilidadesObrigatorias.has(n)) continue;
        const permitidoFixo = poderesFixosNorm.has(n);
        const permitidoLivre = podeUsarPoolLivre && _poderPertenceCategoria(p, categoriaLivre);
        if (!permitidoFixo && !permitidoLivre) continue;
        if (!avaliarPrerequisitoPoder(p, ctxSemAtual, catalogos).elegivel) continue;

        vistos.add(n);
        opcoesValidas.push({
          uuid: p.uuid || "",
          nome: p.name,
          subtitulo: permitidoFixo ? `Origem (${origemCat.nome})` : `Geral (${categoriaLivre})`,
        });
      }

      opcoesValidas.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      if (opcoesValidas.length > 0) {
        entradasOrigem.push({
          itemAtualId: item.id,
          itemAtualNome: item.name,
          fonte: "origem",
          nivel: 1,
          badge: `Origem · ${origemCat.nome}`,
          opcoesValidas,
        });
      }
    }

    if (entradasOrigem.length > 0) {
      secoes.push({
        id: "origem",
        titulo: `Origem (${origemCat.nome})`,
        icone: "fa-solid fa-scroll",
        entradas: entradasOrigem,
      });
    }
  }

  // 3. Divindade
  const nomeDiv = String(detalhes.divindade || "").trim();
  const todasDivs = [
    ...(catalogos.divindades || []),
    ...(catalogos.deusesMenores || []),
    ...(catalogos.deusesAntigos || []),
  ];
  const divCat = nomeDiv
    ? todasDivs.find((d) => normalizarNome(d?.nome) === normalizarNome(nomeDiv))
    : null;
  if (divCat && Array.isArray(divCat.poderes_concedidos) && divCat.poderes_concedidos.length > 0) {
    const poderesDivNorm = new Set(divCat.poderes_concedidos.map(normalizarNome));
    const entradasDiv = [];

    for (const item of poderesAtor) {
      if (idsClassificados.has(item.id)) continue;
      const normItem = normalizarNome(item.name);
      const origFlag =
        (typeof item.getFlag === "function" ? item.getFlag(MODULE_ID, FLAG_ORIGEM_ESCOLHA) : null) ??
        item?.flags?.[MODULE_ID]?.[FLAG_ORIGEM_ESCOLHA];
      if (origFlag?.fonte !== "divindade" && !poderesDivNorm.has(normItem)) continue;

      const ctxSemAtual = _construirContextoPrereqDoAtor(actor, item.id);
      const opcoesValidas = divCat.poderes_concedidos
        .map((nomePod) => {
          const n = normalizarNome(nomePod);
          if (!n || poderesPossuidosNorm.has(n)) return null;
          const idxEntry = mapaPoderesPorNorm.get(n) || { name: nomePod, norm: n, uuid: "" };
          if (_ehComplicacaoOuDistincaoProibida(idxEntry, distincoesPossuidas)) return null;
          if (!itemPermitidoPorRegrasOpcionais(idxEntry, regrasOpc)) return null;
          if (!avaliarPrerequisitoPoder(idxEntry, ctxSemAtual, catalogos).elegivel) return null;
          return {
            uuid: idxEntry.uuid || "",
            nome: idxEntry.name || nomePod,
            subtitulo: `Concedido (${divCat.nome})`,
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

      if (opcoesValidas.length > 0) {
        idsClassificados.add(item.id);
        entradasDiv.push({
          itemAtualId: item.id,
          itemAtualNome: item.name,
          fonte: "divindade",
          nivel: 1,
          badge: `Divindade · ${divCat.nome}`,
          opcoesValidas,
        });
      }
    }

    if (entradasDiv.length > 0) {
      secoes.push({
        id: "divindade",
        titulo: `Divindade (${divCat.nome})`,
        icone: "fa-solid fa-sun",
        entradas: entradasDiv,
      });
    }
  }

  // 4. Poderes de Classe & Nível (Nv 2+) — Fonte Única de Verdade (filtrarPoderesElegiveisSubida + regras + prereq)
  const classesAtorNorm = new Set(
    itens.filter((i) => i?.type === "classe").map((c) => normalizarNome(c.name)).filter(Boolean)
  );
  const almaLivre = _lerFlag(actor, FLAG_ALMA_LIVRE);
  if (almaLivre) classesAtorNorm.add(normalizarNome(almaLivre));

  const entradasNivel = [];
  for (const item of poderesAtor) {
    if (idsClassificados.has(item.id)) continue;
    const normItem = normalizarNome(item.name);
    // Habilidades obrigatórias de classe (ex.: Briga, Golpe Relâmpago, Ataque Especial, Fúria, Magias) NUNCA são trocáveis!
    if (nomesHabilidadesObrigatorias.has(normItem)) continue;

    const origFlag =
      (typeof item.getFlag === "function" ? item.getFlag(MODULE_ID, FLAG_ORIGEM_ESCOLHA) : null) ??
      item?.flags?.[MODULE_ID]?.[FLAG_ORIGEM_ESCOLHA];

    const fonteItem = origFlag?.fonte || "";
    const ehPoderClasseOuNivel =
      fonteItem === "nivel" ||
      (!fonteItem &&
        (_poderPertenceCategoria(item, "geral") || _poderPertenceClasses(item, classesAtorNorm)));
    if (!ehPoderClasseOuNivel) continue;

    const ctxSemAtual = _construirContextoPrereqDoAtor(actor, item.id);
    const itensSemAtual = itens.filter((i) => i?.id !== item.id);
    const atorVirtualSemAtual = {
      ...actor,
      items: itensSemAtual,
      getFlag: (mod, key) => _lerFlag(actor, key),
    };

    const catalogosSeguros = {
      classes: [],
      origens: [],
      divindades: [],
      deusesMenores: [],
      deusesAntigos: [],
      racasEspeciais: [],
      ...catalogos,
    };

    const candidatosSubida = filtrarPoderesElegiveisSubida(
      poderesIdx,
      atorVirtualSemAtual,
      catalogosSeguros,
      null,
      { regrasOpcionais: regrasOpc }
    );

    const opcoesValidas = [];
    const vistos = new Set();

    for (const p of candidatosSubida) {
      if (!p || !p.name) continue;
      const n = p.norm || normalizarNome(p.name);
      if (!n || vistos.has(n) || poderesPossuidosNorm.has(n)) continue;
      if (nomesHabilidadesObrigatorias.has(n)) continue;
      if (_ehComplicacaoOuDistincaoProibida(p, distincoesPossuidas)) continue;
      if (!itemPermitidoPorRegrasOpcionais(p, regrasOpc)) continue;
      if (!avaliarPrerequisitoPoder(p, ctxSemAtual, catalogos).elegivel) continue;

      const daClasse = _poderPertenceClasses(p, classesAtorNorm);
      vistos.add(n);
      opcoesValidas.push({
        uuid: p.uuid || "",
        nome: p.name,
        subtitulo: daClasse ? "Poder de Classe" : `Geral (${p.subtipoPoder || p.tipoPoder || "geral"})`,
      });
    }

    opcoesValidas.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    if (opcoesValidas.length > 0) {
      const nivelItem = Math.max(2, Number(origFlag?.nivel || 2));
      const fonteFinal = fonteItem || "nivel";
      idsClassificados.add(item.id);
      entradasNivel.push({
        itemAtualId: item.id,
        itemAtualNome: item.name,
        fonte: fonteFinal,
        nivel: nivelItem,
        badge: `Nv ${nivelItem}`,
        opcoesValidas,
      });
    }
  }

  if (entradasNivel.length > 0) {
    secoes.push({
      id: "classe_nivel",
      titulo: "Poderes de Classe & Nível (Nv 2+)",
      icone: "fa-solid fa-arrow-up-right-dots",
      entradas: entradasNivel,
    });
  }

  return secoes;
}

export class ParasitaConfigFichaApp extends BaseAppV2 {
  static DEFAULT_OPTIONS = {
    id: "parasita-sheet-config",
    classes: ["parasita-aleatorio", "parasita-sheet-config"],
    tag: "form",
    window: {
      title: "ParasitaAleatório — Configurar Ficha",
      icon: "fa-solid fa-sliders",
      resizable: true,
    },
    position: {
      width: 760,
      height: 680,
    },
    form: {
      submitOnChange: false,
      closeOnSubmit: false,
    },
    actions: {
      salvarConfigFicha: ParasitaConfigFichaApp._onSalvarConfigFicha,
      adicionarOficioConfig: ParasitaConfigFichaApp._onAdicionarOficioConfig,
      aplicarPendenciaConfig: ParasitaConfigFichaApp._onAplicarPendenciaConfig,
      trocarHabilidadeRacaConfig: ParasitaConfigFichaApp._onTrocarHabilidadeRacaConfig,
      alternarLiberacaoEdicaoLog: ParasitaConfigFichaApp._onAlternarLiberacaoEdicaoLog,
      trocarItemLogConfig: ParasitaConfigFichaApp._onTrocarItemLogConfig,
    },
  };

  static PARTS = {
    main: {
      template: "modules/t20-extras/parasita_aleatorio/templates/sheet-config.hbs",
      scrollable: [".parasita-scroll"],
    },
  };

  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
    this._pendenciasNivel1 = [];
    this._trocasRacaEspecial = [];
    this._secoesEdicaoLog = [];
  }

  async _prepareContext() {
    const relatorio = montarRelatorioConfigFicha(this.actor);
    const ehGM = Boolean(globalThis.game?.user?.isGM);
    const edicaoLogLiberada = Boolean(_lerFlag(this.actor, FLAG_EDICAO_LOG_LIBERADA));
    const podeEditarLog = usuarioPodeEditarLogFicha(this.actor, ehGM);
    const podeEditar = Boolean((this.actor?.isOwner || ehGM) && podeEditarLog);

    let catalogos = null;
    let poderesIdx = [];
    try {
      catalogos = await carregarCatalogos();
    } catch {
      catalogos = null;
    }
    try {
      const indices = await carregarIndicesCompendios();
      poderesIdx = indices?.poderes || [];
    } catch {
      poderesIdx = [];
    }

    const pendenciasNivel1 = detectarPendenciasNivel1Ficha(this.actor, catalogos, poderesIdx);
    const trocasRacaEspecial = listarTrocasRacaEspecialFicha(this.actor, catalogos, poderesIdx);
    const secoesEdicaoLog = listarSecoesEdicaoLogFicha(this.actor, catalogos, poderesIdx);
    this._pendenciasNivel1 = pendenciasNivel1;
    this._trocasRacaEspecial = trocasRacaEspecial;
    this._secoesEdicaoLog = secoesEdicaoLog;

    return {
      ...relatorio,
      ehGM,
      edicaoLogLiberada,
      podeEditarLog,
      podeEditar,
      pendenciasNivel1,
      trocasRacaEspecial,
      secoesEdicaoLog,
    };
  }

  _onRender(_context, _options) {
    aplicarIconeParasitaNaJanela(this);
    const root = obterElementoRaizApp(this.element);
    vincularAutocompleteSelects(root);

    if (root && typeof root.querySelectorAll === "function") {
      root.querySelectorAll("input.p-log-search").forEach((input) => {
        if (input.dataset?.parasitaLogSearchBound === "1") return;
        if (input.dataset) input.dataset.parasitaLogSearchBound = "1";
        input.addEventListener?.("input", () => {
          const termo = normalizarNome(input.value || "");
          const picker = input.closest?.(".p-log-picker");
          const botoes = picker?.querySelectorAll?.(".p-log-option-btn") || [];
          botoes.forEach((btn) => {
            const texto = normalizarNome(btn.textContent || btn.dataset?.novoNome || "");
            btn.hidden = Boolean(termo) && !texto.includes(termo);
          });
        });
      });
    }
  }

  static async _onAlternarLiberacaoEdicaoLog() {
    const ehGM = Boolean(globalThis.game?.user?.isGM);
    if (!ehGM) {
      globalThis.ui?.notifications?.warn?.("Apenas o Mestre pode liberar ou bloquear a edição do log.");
      return;
    }
    const atual = Boolean(_lerFlag(this.actor, FLAG_EDICAO_LOG_LIBERADA));
    const novoEstado = !atual;

    if (typeof this.actor?.setFlag === "function") {
      await this.actor.setFlag(MODULE_ID, FLAG_EDICAO_LOG_LIBERADA, novoEstado);
    } else if (typeof this.actor?.update === "function") {
      await this.actor.update(
        { [`flags.${MODULE_ID}.${FLAG_EDICAO_LOG_LIBERADA}`]: novoEstado },
        { diff: true }
      );
    }

    const actorNome = String(this.actor?.name || "Personagem").trim();
    const aviso = novoEstado
      ? `O Mestre liberou a edição de log da ficha de ${actorNome}.`
      : `O Mestre bloqueou a edição de log da ficha de ${actorNome}.`;
    globalThis.ui?.notifications?.info?.(aviso);
    if (typeof globalThis.ChatMessage?.create === "function") {
      await globalThis.ChatMessage.create({
        speaker:
          typeof globalThis.ChatMessage.getSpeaker === "function"
            ? globalThis.ChatMessage.getSpeaker({ actor: this.actor })
            : { alias: actorNome },
        content: `<div class="parasita-chat-card"><p style="margin:0;"><strong>ParasitaAleatório:</strong> ${escapeHtml(aviso)}</p></div>`,
      });
    }
    this.render?.(true);
  }

  static async _onTrocarItemLogConfig(_ev, target) {
    const ehGM = Boolean(globalThis.game?.user?.isGM);
    if (!this.actor?.isOwner && !ehGM) {
      globalThis.ui?.notifications?.warn?.("Sem permissão para editar esta ficha.");
      return;
    }
    if (!usuarioPodeEditarLogFicha(this.actor, ehGM)) {
      globalThis.ui?.notifications?.warn?.("Edição de log bloqueada pelo Mestre.");
      return;
    }

    const itemAtualId = String(target?.dataset?.itemAtualId || "").trim();
    const novoUuid = String(target?.dataset?.novoUuid || "").trim();
    let novoNome = String(target?.dataset?.novoNome || "").trim();
    const secaoLabel = String(target?.dataset?.secaoLabel || "Log da Ficha").trim();
    const fonte = String(target?.dataset?.fonte || "nivel").trim();
    const nivel = Math.max(1, Number(target?.dataset?.nivel || 1));

    if (!itemAtualId || (!novoUuid && !novoNome)) return;

    // Anti-bypass: confirma que a opção clicada está na lista de opções válidas para esta entrada
    let entradaValida = null;
    for (const sec of this._secoesEdicaoLog || []) {
      const encontrada = (sec.entradas || []).find((e) => e.itemAtualId === itemAtualId);
      if (encontrada) {
        entradaValida = encontrada;
        break;
      }
    }
    if (entradaValida) {
      const normNovo = normalizarNome(novoNome);
      const permitida = (entradaValida.opcoesValidas || []).some(
        (op) => (novoUuid && op.uuid === novoUuid) || (normNovo && normalizarNome(op.nome) === normNovo)
      );
      if (!permitida) {
        globalThis.ui?.notifications?.warn?.(
          "Opção não permitida pelas regras T20 para esta escolha."
        );
        return;
      }
    }

    const itemAtualNome =
      entradaValida?.itemAtualNome ||
      target?.dataset?.itemAtualNome ||
      this.actor.items?.get?.(itemAtualId)?.name ||
      "Escolha anterior";

    let objNovo = null;
    if (novoUuid.startsWith("ex_familiar:")) {
      const famId = novoUuid.slice("ex_familiar:".length);
      objNovo = criarItemExFamiliar(famId);
      if (objNovo) marcarOrigemEscolhaPoder(objNovo, fonte, nivel);
    } else {
      let docNovo = null;
      if (novoUuid && typeof globalThis.fromUuid === "function") {
        docNovo = await globalThis.fromUuid(novoUuid).catch(() => null);
      }
      if (!docNovo && novoNome) {
        docNovo = await buscarDocumentoPorNome(novoNome, ["poderes"]).catch(() => null);
      }
      if (docNovo) {
        objNovo = marcarOrigemEscolhaPoder(
          typeof docNovo.toObject === "function" ? docNovo.toObject() : JSON.parse(JSON.stringify(docNovo)),
          fonte,
          nivel
        );
      }
    }
    if (!objNovo) {
      globalThis.ui?.notifications?.warn?.(`Opção "${novoNome || novoUuid}" não encontrada nos compêndios.`);
      return;
    }
    novoNome = objNovo.name || novoNome;

    await this.actor.deleteEmbeddedDocuments("Item", [itemAtualId]);
    const criados = await this.actor.createEmbeddedDocuments("Item", [objNovo]);

    const histAtual = _lerFlag(this.actor, FLAG_HISTORICO);
    if (histAtual && typeof histAtual === "object" && typeof this.actor.update === "function") {
      const ids = Array.isArray(histAtual.itensCriadosIds)
        ? histAtual.itensCriadosIds.filter((id) => id !== itemAtualId)
        : [];
      for (const c of criados || []) {
        if (c?.id && !ids.includes(c.id)) ids.push(c.id);
      }
      await this.actor.update(
        { [`flags.${MODULE_ID}.${FLAG_HISTORICO}`]: { ...histAtual, itensCriadosIds: ids } },
        { diff: true }
      );
    }

    const actorNome = String(this.actor.name || "Personagem").trim();
    const aviso = `${actorNome} trocou ${itemAtualNome} por ${novoNome} em ${secaoLabel}.`;
    globalThis.ui?.notifications?.info?.(aviso);
    if (typeof globalThis.ChatMessage?.create === "function") {
      await globalThis.ChatMessage.create({
        speaker:
          typeof globalThis.ChatMessage.getSpeaker === "function"
            ? globalThis.ChatMessage.getSpeaker({ actor: this.actor })
            : { alias: actorNome },
        content: `<div class="parasita-chat-card"><p style="margin:0;"><strong>ParasitaAleatório:</strong> ${escapeHtml(aviso)}</p></div>`,
      });
    }

    if (this.actor?.sheet?.rendered) {
      this.actor.sheet.render(true);
    }
    this.render?.(true);
  }

  static async _onAplicarPendenciaConfig(_ev, target) {
    const ehGM = Boolean(globalThis.game?.user?.isGM);
    if (!this.actor?.isOwner && !ehGM) {
      globalThis.ui?.notifications?.warn?.("Sem permissão para editar esta ficha.");
      return;
    }
    if (!usuarioPodeEditarLogFicha(this.actor, ehGM)) {
      globalThis.ui?.notifications?.warn?.("Edição de log bloqueada pelo Mestre.");
      return;
    }
    const cardEl = target?.closest?.(".p-cfg-pending-card") || null;
    const pendenciaId = target?.dataset?.pendenciaId || cardEl?.dataset?.pendenciaId;
    if (!pendenciaId) return;

    const root = obterElementoRaizApp(this.element);
    const selectEl =
      cardEl?.querySelector?.("select") ||
      root?.querySelector?.(`select[data-pendencia-select="${pendenciaId}"]`) ||
      root?.querySelector?.(`select[name="pendencia_${pendenciaId}"]`);

    const optSel =
      selectEl?.selectedOptions?.[0] ||
      (selectEl?.options && Number(selectEl?.selectedIndex) >= 0
        ? selectEl.options[selectEl.selectedIndex]
        : null) ||
      selectEl?.options?.[0] ||
      null;

    let valor = String(
      selectEl?.value ||
        optSel?.value ||
        optSel?.getAttribute?.("value") ||
        ""
    ).trim();

    let escolhaNome = String(
      optSel?.dataset?.escolhaNome ||
        optSel?.getAttribute?.("data-escolha-nome") ||
        optSel?.textContent?.replace(/^(Perícia|Poder):\s*/i, "") ||
        ""
    ).trim();

    // Fallback robusto: se o option estiver selecionado visualmente mas sem value explícito,
    // deriva o valor a partir do texto/nome da opção selecionada.
    if (!valor && escolhaNome) {
      const textoBruto = String(optSel?.textContent || "").trim();
      if (/^Per[ií]cia:\s*/i.test(textoBruto)) {
        const siglaFb = MAPA_PERICIAS_PT_PARA_SIGLA[normalizarNome(escolhaNome)];
        if (siglaFb) valor = `pericia:${siglaFb}`;
      } else {
        valor = `poder:${escolhaNome}`;
      }
    }

    if (!valor) {
      globalThis.ui?.notifications?.warn?.("Selecione uma opção antes de aplicar.");
      return;
    }

    const pendencia = (this._pendenciasNivel1 || []).find((p) => p.id === pendenciaId);
    const campo = pendencia?.campo || target?.dataset?.pendenciaCampo || pendenciaId;
    const fonte = pendencia?.fonte || (pendenciaId.startsWith("divindade") ? "divindade" : "origem");
    if (!escolhaNome) escolhaNome = valor;

    const histAtual = _lerFlag(this.actor, FLAG_HISTORICO);
    const histNovo = {
      itensCriadosIds: [],
      itensEmpilhados: {},
      niveisIncrementados: {},
      periciasMarcadas: [],
      periciasPorOrigem: { classe: [], origem: [], raca: [], inteligencia: [] },
      origemPericias: [],
      origemPoderes: [],
      ...(histAtual && typeof histAtual === "object" ? histAtual : {}),
    };
    histNovo.itensCriadosIds = [...(histNovo.itensCriadosIds || [])];
    histNovo.periciasMarcadas = [...(histNovo.periciasMarcadas || [])];
    histNovo.periciasPorOrigem = {
      classe: [...(histNovo.periciasPorOrigem?.classe || [])],
      origem: [...(histNovo.periciasPorOrigem?.origem || [])],
      raca: [...(histNovo.periciasPorOrigem?.raca || [])],
      inteligencia: [...(histNovo.periciasPorOrigem?.inteligencia || [])],
    };
    histNovo.origemPericias = [...(histNovo.origemPericias || [])];
    histNovo.origemPoderes = [...(histNovo.origemPoderes || [])];

    const updates = {};
    if (valor.startsWith("pericia:")) {
      const sigla = valor.slice("pericia:".length);
      const atualRaw = this.actor.system?.pericias?.[sigla]?.treinado;
      updates[`system.pericias.${sigla}.treinado`] = typeof atualRaw === "number" ? 1 : true;
      if (!histNovo.periciasMarcadas.includes(sigla)) histNovo.periciasMarcadas.push(sigla);
      if (!histNovo.periciasPorOrigem.origem.includes(sigla)) histNovo.periciasPorOrigem.origem.push(sigla);
      if (!histNovo.origemPericias.includes(sigla)) histNovo.origemPericias.push(sigla);
      escolhaNome = MAPA_SIGLA_PARA_NOME[sigla] || escolhaNome;
    } else {
      let docPoder = null;
      if (valor.startsWith("uuid:")) {
        const uuid = valor.slice("uuid:".length);
        docPoder = typeof globalThis.fromUuid === "function" ? await globalThis.fromUuid(uuid).catch(() => null) : null;
      } else if (valor.startsWith("poder:")) {
        const nomeBusca = valor.slice("poder:".length);
        docPoder = await buscarDocumentoPorNome(nomeBusca, ["poderes"]).catch(() => null);
      } else if (typeof globalThis.fromUuid === "function") {
        docPoder = await globalThis.fromUuid(valor).catch(() => null);
      }

      if (!docPoder) {
        globalThis.ui?.notifications?.warn?.(`Poder "${escolhaNome}" não encontrado nos compêndios ativos.`);
        return;
      }

      const objPoder = marcarOrigemEscolhaPoder(
        typeof docPoder.toObject === "function" ? docPoder.toObject() : JSON.parse(JSON.stringify(docPoder)),
        fonte,
        1
      );
      escolhaNome = objPoder.name || escolhaNome;

      const criados = await this.actor.createEmbeddedDocuments("Item", [objPoder]);
      for (const c of criados || []) {
        if (c?.id && !histNovo.itensCriadosIds.includes(c.id)) {
          histNovo.itensCriadosIds.push(c.id);
        }
      }
      if (fonte === "origem" && !histNovo.origemPoderes.includes(escolhaNome)) {
        histNovo.origemPoderes.push(escolhaNome);
      }
    }

    updates[`flags.${MODULE_ID}.${FLAG_HISTORICO}`] = histNovo;
    await this.actor.update(updates, { diff: true });

    const aviso = formatarAvisoPendenciaSelecionada({
      actorNome: this.actor.name || "Personagem",
      campo,
      escolhaNome,
    });

    globalThis.ui?.notifications?.info?.(aviso);
    if (typeof globalThis.ChatMessage?.create === "function") {
      await globalThis.ChatMessage.create({
        speaker:
          typeof globalThis.ChatMessage.getSpeaker === "function"
            ? globalThis.ChatMessage.getSpeaker({ actor: this.actor })
            : { alias: this.actor.name || "Personagem" },
        content: `<div class="parasita-chat-card"><p style="margin:0;"><strong>ParasitaAleatório:</strong> ${escapeHtml(aviso)}</p></div>`,
      });
    }

    if (this.actor?.sheet?.rendered) {
      this.actor.sheet.render(true);
    }
    this.render?.(true);
  }

  static async _onTrocarHabilidadeRacaConfig(_ev, target) {
    const ehGM = Boolean(globalThis.game?.user?.isGM);
    if (!this.actor?.isOwner && !ehGM) {
      globalThis.ui?.notifications?.warn?.("Sem permissão para editar esta ficha.");
      return;
    }
    if (!usuarioPodeEditarLogFicha(this.actor, ehGM)) {
      globalThis.ui?.notifications?.warn?.("Edição de log bloqueada pelo Mestre.");
      return;
    }
    const cardEl = target?.closest?.(".p-cfg-troca-card") || null;
    const itemAtualId = target?.dataset?.itemAtualId || cardEl?.dataset?.itemAtualId;
    if (!itemAtualId) return;

    const root = obterElementoRaizApp(this.element);
    const selectEl =
      cardEl?.querySelector?.("select") ||
      root?.querySelector?.(`select[data-troca-item-id="${itemAtualId}"]`);

    const optSel =
      selectEl?.selectedOptions?.[0] ||
      (selectEl?.options && Number(selectEl?.selectedIndex) >= 0
        ? selectEl.options[selectEl.selectedIndex]
        : null) ||
      selectEl?.options?.[0] ||
      null;

    const novoUuid = String(
      selectEl?.value || optSel?.value || optSel?.getAttribute?.("value") || ""
    ).trim();
    let novoNome = String(optSel?.textContent || "").trim();

    if (!novoUuid && !novoNome) {
      globalThis.ui?.notifications?.warn?.("Selecione uma habilidade substituta antes de trocar.");
      return;
    }

    const trocaMeta = (this._trocasRacaEspecial || []).find((t) => t.itemAtualId === itemAtualId);
    const itemAtualNome =
      trocaMeta?.itemAtualNome ||
      target?.dataset?.itemAtualNome ||
      this.actor.items?.get?.(itemAtualId)?.name ||
      "Habilidade anterior";
    const grupoLabel =
      trocaMeta?.grupoLabel ||
      target?.dataset?.grupoLabel ||
      "Raça Especial";

    let docNovo = null;
    if (novoUuid && typeof globalThis.fromUuid === "function") {
      docNovo = await globalThis.fromUuid(novoUuid).catch(() => null);
    }
    if (!docNovo && novoNome) {
      docNovo = await buscarDocumentoPorNome(novoNome, ["poderes"]).catch(() => null);
    }
    if (!docNovo) {
      globalThis.ui?.notifications?.warn?.(`Habilidade "${novoNome || novoUuid}" não encontrada nos compêndios.`);
      return;
    }

    const objNovo = marcarOrigemEscolhaPoder(
      typeof docNovo.toObject === "function" ? docNovo.toObject() : JSON.parse(JSON.stringify(docNovo)),
      "raca",
      1
    );
    novoNome = objNovo.name || novoNome;

    await this.actor.deleteEmbeddedDocuments("Item", [itemAtualId]);
    const criados = await this.actor.createEmbeddedDocuments("Item", [objNovo]);

    const histAtual = _lerFlag(this.actor, FLAG_HISTORICO);
    if (histAtual && typeof histAtual === "object" && typeof this.actor.update === "function") {
      const ids = Array.isArray(histAtual.itensCriadosIds)
        ? histAtual.itensCriadosIds.filter((id) => id !== itemAtualId)
        : [];
      for (const c of criados || []) {
        if (c?.id && !ids.includes(c.id)) ids.push(c.id);
      }
      await this.actor.update(
        { [`flags.${MODULE_ID}.${FLAG_HISTORICO}`]: { ...histAtual, itensCriadosIds: ids } },
        { diff: true }
      );
    }

    const actorNome = String(this.actor.name || "Personagem").trim();
    const aviso = `${actorNome} trocou ${itemAtualNome} por ${novoNome} em ${grupoLabel}.`;
    globalThis.ui?.notifications?.info?.(aviso);
    if (typeof globalThis.ChatMessage?.create === "function") {
      await globalThis.ChatMessage.create({
        speaker:
          typeof globalThis.ChatMessage.getSpeaker === "function"
            ? globalThis.ChatMessage.getSpeaker({ actor: this.actor })
            : { alias: actorNome },
        content: `<div class="parasita-chat-card"><p style="margin:0;"><strong>ParasitaAleatório:</strong> ${escapeHtml(aviso)}</p></div>`,
      });
    }

    if (this.actor?.sheet?.rendered) {
      this.actor.sheet.render(true);
    }
    this.render?.(true);
  }

  static async _onSalvarConfigFicha() {
    const ehGM = Boolean(globalThis.game?.user?.isGM);
    if (!this.actor?.isOwner && !ehGM) {
      globalThis.ui?.notifications?.warn?.("Sem permissão para editar esta ficha.");
      return;
    }
    if (!usuarioPodeEditarLogFicha(this.actor, ehGM)) {
      globalThis.ui?.notifications?.warn?.("Edição de log bloqueada pelo Mestre.");
      return;
    }
    if (!this.actor?.update) return;

    const root = obterElementoRaizApp(this.element);
    const patch = coletarDiffConfigApp(root, this.actor);
    const qtdCampos = Object.keys(patch).length;
    if (qtdCampos === 0) {
      globalThis.ui?.notifications?.info?.("ParasitaAleatório: nenhuma alteração pendente na ficha.");
      return;
    }

    try {
      await this.actor.update(patch, { diff: true });
      globalThis.ui?.notifications?.info?.(
        `ParasitaAleatório: ${qtdCampos} campo(s) atualizado(s) em ${this.actor.name || "personagem"}.`
      );
      if (this.actor?.sheet?.rendered) {
        this.actor.sheet.render(true);
      }
      this.render?.(true);
    } catch (err) {
      globalThis.ui?.notifications?.error?.(
        `ParasitaAleatório: falha ao salvar configurações (${err?.message || err}).`
      );
    }
  }

  static async _onAdicionarOficioConfig() {
    const ehGM = Boolean(globalThis.game?.user?.isGM);
    if (!this.actor?.isOwner && !ehGM) {
      globalThis.ui?.notifications?.warn?.("Sem permissão para adicionar Ofício nesta ficha.");
      return;
    }
    if (!usuarioPodeEditarLogFicha(this.actor, ehGM)) {
      globalThis.ui?.notifications?.warn?.("Edição de log bloqueada pelo Mestre.");
      return;
    }
    if (!this.actor?.update) return;

    const pers = this.actor.system?.pericias || {};
    let idx = 1;
    while (pers[`ofic${idx}`]) idx += 1;
    const chave = `ofic${idx}`;

    const root = obterElementoRaizApp(this.element);
    const inputEl = root?.querySelector?.('input[name="novoOficioConfigNome"]');
    const nomeInformado = String(inputEl?.value || "").trim();
    const rotulo = nomeInformado
      ? /^of[ií]cio\b/i.test(nomeInformado)
        ? nomeInformado
        : `Ofício (${nomeInformado})`
      : `Ofício (Novo ${idx})`;

    await this.actor.update({
      [`system.pericias.${chave}`]: {
        label: rotulo,
        atributo: "int",
        treinado: true,
        outros: 0,
        custom: true,
      },
    });
    if (inputEl) inputEl.value = "";
    globalThis.ui?.notifications?.info?.(`ParasitaAleatório: ${rotulo} adicionado.`);
    if (this.actor?.sheet?.rendered) {
      this.actor.sheet.render(true);
    }
    this.render?.(true);
  }
}

export function abrirConfiguradorFichaParasita(actor) {
  if (!actor) {
    globalThis.ui?.notifications?.warn?.("Selecione um personagem para abrir o Configurador da Ficha.");
    return null;
  }
  const app = new ParasitaConfigFichaApp(actor);
  app.render(true);
  return app;
}
