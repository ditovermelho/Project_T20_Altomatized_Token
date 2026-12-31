/**
 * ParasitaAleatório — Carregador de Catálogo JSON + Busca Unificada nos Compêndios
 * Lê `data/classes_progressao.json`, `data/origens.json`, `data/divindades.json` e `data/racas_especiais.json`
 * e resolve documentos reais em `tormenta20.*` e `t20-extras.*` sem modificar compêndios.
 */

import { avaliarPrerequisitoPoder } from "./prereq-engine.mjs";
import { itemPermitidoPorRegrasOpcionais } from "./regras-opcionais.mjs";
import {
  MAPA_PERICIAS_PT_PARA_SIGLA,
  MAPA_SIGLA_PARA_NOME,
  MODULE_ID,
  OFICIOS_SIGLAS,
  normalizarEscolaMagia,
  normalizarNome,
} from "./text-utils.mjs";

export {
  MAPA_PERICIAS_PT_PARA_SIGLA,
  MAPA_SIGLA_PARA_NOME,
  MODULE_ID,
  OFICIOS_SIGLAS,
  normalizarEscolaMagia,
  normalizarNome,
};

export const SETTING_COMPENDIOS_MODO = "fontesCompendiosModo";
export const SETTING_COMPENDIOS_LISTA = "fontesCompendiosLista";
export const SETTING_INCLUIR_MUNDO = "incluirItensMundo";

export const PACKS_POR_CATEGORIA = {
  racas: ["tormenta20.racas", `${MODULE_ID}.raca-extras`],
  classes: ["tormenta20.classes", `${MODULE_ID}.classe-extras`],
  poderes: ["tormenta20.poderes", `${MODULE_ID}.poderes-extras`],
  // Apenas equipamentos mundanos (itens mágicos e artefatos ficam fora de equipamentos iniciais/origem)
  equipamentos: [
    "tormenta20.equipamentos",
    `${MODULE_ID}.equipamentos-extras`,
  ],
  itensMagicos: ["tormenta20.equipamentos-magicos", `${MODULE_ID}.itens-magicos-extras`],
  pocoes: ["tormenta20.pocoes"],
  magias: ["tormenta20.magias", `${MODULE_ID}.magias-extras`],
};

const TIPOS_ITEM_POR_CATEGORIA = {
  racas: new Set(["race"]),
  classes: new Set(["classe"]),
  poderes: new Set(["poder"]),
  equipamentos: new Set(["arma", "equipamento", "consumivel", "tesouro"]),
  itensMagicos: new Set(["arma", "equipamento", "consumivel", "tesouro"]),
  pocoes: new Set(["consumivel"]),
  magias: new Set(["magia"]),
};

export function parsearListaCompendios(texto) {
  return String(texto || "")
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function obterConfiguracaoFontes() {
  const padrao = {
    modo: "padrao",
    listaEspecificos: [],
    incluirItensMundo: false,
  };
  if (typeof game === "undefined" || !game.settings) return padrao;
  try {
    const modo = String(game.settings.get(MODULE_ID, SETTING_COMPENDIOS_MODO) || "padrao");
    const listaTexto = String(game.settings.get(MODULE_ID, SETTING_COMPENDIOS_LISTA) || "");
    const incluirItensMundo = Boolean(game.settings.get(MODULE_ID, SETTING_INCLUIR_MUNDO));
    return {
      modo: ["padrao", "todos", "especificos"].includes(modo) ? modo : "padrao",
      listaEspecificos: parsearListaCompendios(listaTexto),
      incluirItensMundo,
    };
  } catch {
    return padrao;
  }
}

/**
 * Resolve os IDs de compêndios a consultar para uma categoria (ou documento),
 * respeitando a configuração `fontesCompendiosModo`:
 * - "padrao": apenas Base (`tormenta20.*`) + `t20-extras.*`
 * - "todos": todos os compêndios ativos do documento `documentName`
 * - "especificos": compêndios padrão + lista informada (ou apenas os da lista, se incluir algum daquele tipo)
 */
export function resolverPacksPermitidos({
  categoria = null,
  documentName = "Item",
  packsPadrao = null,
  packsDisponiveis = null,
  configFontes = null,
} = {}) {
  const cfg = configFontes || obterConfiguracaoFontes();
  const baseIds = packsPadrao || (categoria ? PACKS_POR_CATEGORIA[categoria] || [] : []);
  const todosDoTipo = Array.isArray(packsDisponiveis)
    ? packsDisponiveis
    : typeof game !== "undefined" && game.packs
      ? [...game.packs]
          .filter((p) => p.documentName === documentName)
          .map((p) => p.collection)
      : [...baseIds];

  if (cfg.modo === "todos") {
    return [...new Set([...baseIds, ...todosDoTipo])];
  }
  if (cfg.modo === "especificos") {
    const permitidos = new Set(cfg.listaEspecificos);
    if (permitidos.size === 0) return [...baseIds];
    const filtrados = todosDoTipo.filter((id) => permitidos.has(id));
    if (filtrados.length === 0 && typeof console !== "undefined") {
      console.warn(
        `ParasitaAleatório: nenhum compêndio em fontesCompendiosLista (${cfg.listaEspecificos.join(", ")}) corresponde a ${documentName}. Usando padrão.`
      );
    }
    return filtrados.length ? filtrados : [...baseIds];
  }
  return [...baseIds];
}

export function invalidarCacheIndices() {
  _cacheIndices = null;
}

/**
 * Extrai perícias obrigatórias, grupos de escolha obrigatória ("X ou Y" ou "Ofício" genérico obrigatório),
 * opcionais (excluindo as que já são obrigatórias) e quantidade de escolhas.
 */
export function parsearPericiasInatasClasse(textoInatas, numeroFallback = 0) {
  const bruto = String(textoInatas || "");
  if (!bruto) {
    return { obrigatorias: [], gruposOu: [], opcionais: [], qtdEscolhas: Number(numeroFallback) || 0 };
  }

  const mMais = bruto.match(/,?\s*mais\s+(\d+)\s+a\s+sua\s+escolha\s+entre\s+(.+)$/i);
  const trechoObr = mMais ? bruto.slice(0, mMais.index) : bruto;
  const trechoOpc = mMais ? mMais[2] : "";
  const qtdEscolhas = mMais ? Number(mMais[1]) : Number(numeroFallback) || 0;

  const extrairSiglasTrecho = (trecho, expandirOficioGenerico = false) => {
    const norm = normalizarNome(trecho);
    const encontradas = [];

    // 1. Ofícios específicos primeiro (ex.: "Ofício Alquimista")
    let encontrouOficioEspecifico = false;
    for (const [nomePt, sigla] of Object.entries(MAPA_PERICIAS_PT_PARA_SIGLA)) {
      if (nomePt.startsWith("oficio ")) {
        if (new RegExp(`\\b${nomePt}\\b`, "i").test(norm) && !encontradas.includes(sigla)) {
          encontradas.push(sigla);
          encontrouOficioEspecifico = true;
        }
      }
    }

    // 2. Perícias padrão
    for (const [nomePt, sigla] of Object.entries(MAPA_PERICIAS_PT_PARA_SIGLA)) {
      if (nomePt.startsWith("oficio ")) continue;
      if (new RegExp(`\\b${nomePt}\\b`, "i").test(norm) && !encontradas.includes(sigla)) {
        encontradas.push(sigla);
      }
    }

    // 3. "Ofício" genérico -> expande para os 6 ofícios do sistema quando solicitado
    if (expandirOficioGenerico && !encontrouOficioEspecifico && /\boficio\b/i.test(norm)) {
      for (const sigOf of OFICIOS_SIGLAS) {
        if (!encontradas.includes(sigOf)) encontradas.push(sigOf);
      }
    }
    return encontradas;
  };

  const obrigatorias = [];
  const gruposOu = [];
  const clausulas = trechoObr
    .split(/(?:,\s*|\s+e\s+)/i)
    .map((c) => c.trim())
    .filter(Boolean);

  for (const cl of clausulas) {
    if (/\s+ou\s+/i.test(cl)) {
      const opcoes = cl
        .split(/\s+ou\s+/i)
        .flatMap((parte) => extrairSiglasTrecho(parte, false));
      const unicas = Array.from(new Set(opcoes));
      if (unicas.length >= 2) {
        gruposOu.push({ label: "Escolha obrigatória (selecione 1)", opcoes: unicas });
      } else if (unicas.length === 1 && !obrigatorias.includes(unicas[0])) {
        obrigatorias.push(unicas[0]);
      }
    } else {
      const especificas = extrairSiglasTrecho(cl, false);
      if (especificas.length) {
        for (const s of especificas) {
          if (!obrigatorias.includes(s)) obrigatorias.push(s);
        }
      } else if (/\boficio\b/i.test(normalizarNome(cl))) {
        // Ex.: Inventor: "Ofício (Int) e Vontade (Sab)" -> 1 Ofício obrigatório à escolha!
        gruposOu.push({ label: "Ofício obrigatório da classe (selecione 1)", opcoes: [...OFICIOS_SIGLAS] });
      }
    }
  }

  // Remove das opcionais qualquer perícia/ofício que já seja obrigatório fixo
  const setObr = new Set(obrigatorias);
  const opcionais = extrairSiglasTrecho(trechoOpc, true).filter((s) => !setObr.has(s));

  return { obrigatorias, gruposOu, opcionais, qtdEscolhas };
}

let _cacheCatalogo = null;
let _cacheIndices = null;

function _baseDataUrl() {
  return new URL("../data/", import.meta.url).href;
}

export async function carregarCatalogos(forcar = false) {
  if (_cacheCatalogo && !forcar) return _cacheCatalogo;

  const base = _baseDataUrl();
  const [classesRes, origensRes, divindadesRes, racasEspRes, classesEspRes, prereqRes] = await Promise.all([
    fetch(`${base}classes_progressao.json`).then((r) => r.json()),
    fetch(`${base}origens.json`).then((r) => r.json()),
    fetch(`${base}divindades.json`).then((r) => r.json()),
    fetch(`${base}racas_especiais.json`).then((r) => r.json()).catch(() => ({ racas: [] })),
    fetch(`${base}classes_especiais.json`).then((r) => r.json()).catch(() => ({ classes: [], escolas_magia: [] })),
    fetch(`${base}prerequisitos_poderes.json`).then((r) => r.json()).catch(() => ({ poderes: {} })),
  ]);

  const maiores = (divindadesRes.divindades || []).map((d) => ({ ...d, categoria: "maior" }));
  const menores = (divindadesRes.deuses_menores || []).map((d) => ({ ...d, categoria: "menor" }));
  const antigos = (divindadesRes.deuses_antigos_mortos || []).map((d) => ({ ...d, categoria: "antigo_morto" }));

  _cacheCatalogo = {
    classes: classesRes.classes || [],
    origens: origensRes.origens || [],
    divindades: maiores,
    deusesMenores: menores,
    deusesAntigos: antigos,
    racasEspeciais: racasEspRes.racas || [],
    classesEspeciais: classesEspRes.classes || [],
    escolasMagia: classesEspRes.escolas_magia || [],
    prerequisitos: prereqRes.poderes || {},
  };
  return _cacheCatalogo;
}

function _resolverCaminhoPasta(pack, folderId) {
  if (!folderId || !pack?.folders) return { folderName: "", folderPath: [] };
  const nomes = [];
  let atual = pack.folders.get(folderId);
  let guarda = 0;
  while (atual && guarda < 10) {
    nomes.unshift(String(atual.name || ""));
    atual = atual.folder ? (typeof atual.folder === "string" ? pack.folders.get(atual.folder) : atual.folder) : null;
    guarda += 1;
  }
  return {
    folderName: nomes[nomes.length - 1] || "",
    folderPath: nomes.map((n) => normalizarNome(n)),
  };
}

function _extrairNomeDistincao(rawName, rawSubtipo, folderName) {
  const folderNorm = normalizarNome(folderName);
  const subNorm = normalizarNome(rawSubtipo);
  const pastasGenericas = new Set(["", "distincoes", "distincao", "marcas", "marca da distincao", "poderes"]);
  if (folderName && !pastasGenericas.has(folderNorm)) {
    return folderName.trim();
  }
  if (rawSubtipo && !pastasGenericas.has(subNorm)) {
    return String(rawSubtipo).trim();
  }
  return String(rawName || "")
    .replace(/[🔖📜]/g, "")
    .replace(/^marca\s+da\s+distin[cç][aã]o\s*[:-]?\s*/i, "")
    .replace(/^marca\s*[:-]\s*/i, "")
    .trim();
}

function _ehItemMagicoOuArtefato(entry, folderPath) {
  const tp = normalizarNome(entry.system?.tipo || "");
  const sub = normalizarNome(entry.system?.subtipo || "");
  const caminho = (folderPath || []).join("/");
  return (
    tp.includes("magico") ||
    tp.includes("artefato") ||
    sub.includes("magico") ||
    sub.includes("artefato") ||
    caminho.includes("magico") ||
    caminho.includes("artefato")
  );
}

export async function carregarIndicesCompendios(forcar = false) {
  if (_cacheIndices && !forcar) return _cacheIndices;

  const cfgFontes = obterConfiguracaoFontes();
  const resultado = {};
  for (const [categoria, packIdsPadrao] of Object.entries(PACKS_POR_CATEGORIA)) {
    const packIds = resolverPacksPermitidos({
      categoria,
      documentName: "Item",
      packsPadrao: packIdsPadrao,
      configFontes: cfgFontes,
    });
    const tiposAceitos = TIPOS_ITEM_POR_CATEGORIA[categoria] || null;
    const lista = [];
    const uuidsVistos = new Set();

    for (const packId of packIds) {
      const pack = game.packs.get(packId);
      if (!pack || pack.documentName !== "Item") continue;
      const idx = await pack.getIndex({
        fields: [
          "type",
          "img",
          "folder",
          "system.tipo",
          "system.subtipo",
          "system.proficiencia",
          "system.tipoUso",
          "system.circulo",
          "system.escola",
          "system.preco",
          "system.espacos",
        ],
      });
      const origem = packId.startsWith(MODULE_ID)
        ? "t20-extras"
        : packId.startsWith("tormenta20.")
          ? "Base"
          : pack.metadata?.packageName || packId;

      for (const entry of idx) {
        if (tiposAceitos && !tiposAceitos.has(entry.type)) continue;
        if (uuidsVistos.has(entry.uuid)) continue;
        const rawName = String(entry.name || "");
        const { folderName, folderPath } = _resolverCaminhoPasta(pack, entry.folder);

        // Garante que itens mágicos e artefatos nunca entrem na lista de equipamentos mundanos
        if (categoria === "equipamentos" && _ehItemMagicoOuArtefato(entry, folderPath)) {
          continue;
        }
        if (categoria === "itensMagicos" && !packId.includes("magico") && !_ehItemMagicoOuArtefato(entry, folderPath)) {
          continue;
        }

        const rawSubtipo = String(entry.system?.subtipo || "");
        const tipoPoder = normalizarNome(entry.system?.tipo || "");
        const subtipoPoder = normalizarNome(rawSubtipo);
        const ehMarcaDistincao = rawName.includes("🔖");
        const ehPrincipalDistincao = rawName.includes("📜");
        const nomeDistincao = ehMarcaDistincao
          ? _extrairNomeDistincao(rawName, rawSubtipo, folderName)
          : "";

        uuidsVistos.add(entry.uuid);
        lista.push({
          uuid: entry.uuid,
          name: rawName,
          norm: normalizarNome(rawName),
          type: entry.type,
          img: entry.img || "",
          folder: entry.folder || null,
          folderName,
          folderPath,
          tipoPoder,
          subtipoPoder,
          subtipo: subtipoPoder || tipoPoder,
          proficiencia: normalizarNome(entry.system?.proficiencia || entry.system?.tipoUso || ""),
          circulo: Number(entry.system?.circulo || 0),
          escola: String(entry.system?.escola || ""),
          preco: Number(entry.system?.preco || 0),
          espacos: Number(entry.system?.espacos || 0),
          ehMarcaDistincao,
          ehPrincipalDistincao,
          nomeDistincao,
          packId,
          origem,
        });
      }
    }

    // Itens do Mundo (se habilitado nas configurações do módulo)
    if (cfgFontes.incluirItensMundo && game.items) {
      for (const item of game.items) {
        if (tiposAceitos && !tiposAceitos.has(item.type)) continue;
        if (uuidsVistos.has(item.uuid)) continue;
        const folderName = item.folder?.name || "";
        const folderPath = folderName ? [normalizarNome(folderName)] : [];
        if (categoria === "equipamentos" && _ehItemMagicoOuArtefato(item, folderPath)) continue;
        if (categoria === "itensMagicos" && !_ehItemMagicoOuArtefato(item, folderPath)) continue;

        const rawName = String(item.name || "");
        const rawSubtipo = String(item.system?.subtipo || "");
        const tipoPoder = normalizarNome(item.system?.tipo || "");
        const subtipoPoder = normalizarNome(rawSubtipo);
        const ehMarcaDistincao = rawName.includes("🔖");
        const ehPrincipalDistincao = rawName.includes("📜");
        const nomeDistincao = ehMarcaDistincao
          ? _extrairNomeDistincao(rawName, rawSubtipo, folderName)
          : "";

        uuidsVistos.add(item.uuid);
        lista.push({
          uuid: item.uuid,
          name: rawName,
          norm: normalizarNome(rawName),
          type: item.type,
          img: item.img || "",
          folder: item.folder?.id || null,
          folderName,
          folderPath,
          tipoPoder,
          subtipoPoder,
          subtipo: subtipoPoder || tipoPoder,
          proficiencia: normalizarNome(item.system?.proficiencia || item.system?.tipoUso || ""),
          circulo: Number(item.system?.circulo || 0),
          escola: String(item.system?.escola || ""),
          preco: Number(item.system?.preco || 0),
          espacos: Number(item.system?.espacos || 0),
          ehMarcaDistincao,
          ehPrincipalDistincao,
          nomeDistincao,
          packId: "world",
          origem: "Mundo",
        });
      }
    }

    lista.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    resultado[categoria] = lista;
  }

  _cacheIndices = resultado;
  return _cacheIndices;
}

export function buscarRacaEspecial(catalogos, nomeRaca) {
  const alvo = normalizarNome(nomeRaca);
  if (!alvo) return null;
  for (const r of catalogos?.racasEspeciais || []) {
    for (const n of r.nomes || []) {
      const nn = normalizarNome(n);
      if (nn === alvo || alvo.startsWith(`${nn} `)) return r;
    }
  }
  return null;
}

/**
 * Filtra poderes elegíveis para escolhas raciais genéricas:
 * - "geral": poderes gerais (combate, destino, magia, tormenta, geral)
 * - "tormenta": poderes da Tormenta
 * - "geral_ou_origem": poderes gerais + poderes únicos de origem (ex.: Meio-Elfo -> Ambição Herdada)
 */
export function filtrarPoderesPorTipoEscolha(poderesIdx, catalogos, tipoPoder = "geral") {
  const apenasPoderes = (poderesIdx || []).filter(
    (p) => p.type === "poder" && !p.ehMarcaDistincao && !p.ehPrincipalDistincao
  );

  if (tipoPoder === "tormenta") {
    return apenasPoderes
      .filter((p) => p.tipoPoder === "tormenta" || p.subtipoPoder.includes("tormenta"))
      .map((p) => ({ ...p, categoriaFiltro: "tormenta", etiquetaExtra: "Tormenta" }));
  }

  // Mapa poder_unico normalizado -> nome oficial da Origem (para busca e exibição)
  const mapaPoderParaOrigem = new Map();
  if (tipoPoder === "geral_ou_origem") {
    for (const o of catalogos?.origens || []) {
      if (o.poder_unico) {
        mapaPoderParaOrigem.set(normalizarNome(o.poder_unico), o.nome);
      }
    }
  }

  const resultado = [];
  for (const p of apenasPoderes) {
    const ehGeral = ["geral", "combate", "destino", "magia", "tormenta"].includes(p.tipoPoder);
    const origemMatch = mapaPoderParaOrigem.get(p.norm) || "";
    const ehOrigem = tipoPoder === "geral_ou_origem" && (p.tipoPoder === "origem" || Boolean(origemMatch));

    if (!ehGeral && !ehOrigem) continue;

    let categoriaFiltro = p.tipoPoder || "geral";
    let etiquetaExtra = p.subtipo || p.tipoPoder || "geral";
    if (ehOrigem) {
      categoriaFiltro = "origem";
      etiquetaExtra = origemMatch ? `Origem: ${origemMatch}` : "Origem";
    } else if (["combate", "destino", "magia", "tormenta"].includes(p.subtipoPoder)) {
      categoriaFiltro = p.subtipoPoder;
    }

    resultado.push({
      ...p,
      origemMatch,
      categoriaFiltro,
      etiquetaExtra,
    });
  }
  return resultado;
}

/**
 * Fallback dinâmico: detecta escolhas raciais diretamente do texto de Concessões/Descrição
 * para raças novas ou customizadas ainda não listadas em `racas_especiais.json`.
 */
export function detectarEscolhasRaciaisDinamicas(textoBruto) {
  const norm = normalizarNome(String(textoBruto || "").replace(/<[^>]+>/g, " "));
  if (!norm) return null;

  if (norm.includes("poder geral ou poder unico de origem")) {
    return {
      habilidade: "Escolha Racial (Detectada)",
      nota: "Você recebe 1 Poder Geral ou 1 Poder Único de Origem à sua escolha.",
      pericias_qtd: 0,
      poderes_qtd: 1,
      permite_trocar_por_poder: false,
      tipo_poder: "geral_ou_origem",
    };
  }
  if (norm.includes("duas pericias") && norm.includes("poder geral")) {
    return {
      habilidade: "Escolha Racial (Detectada)",
      nota: "Escolha 2 perícias treinadas (pode trocar 1 por 1 Poder Geral à escolha).",
      pericias_qtd: 2,
      poderes_qtd: 0,
      permite_trocar_por_poder: true,
      tipo_poder: "geral",
    };
  }
  if (norm.includes("duas pericias") && norm.includes("poder da tormenta")) {
    return {
      habilidade: "Escolha Racial (Detectada)",
      nota: "Escolha 2 perícias (pode trocar 1 por 1 Poder da Tormenta à escolha).",
      pericias_qtd: 2,
      poderes_qtd: 0,
      permite_trocar_por_poder: true,
      tipo_poder: "tormenta",
    };
  }
  if (norm.includes("um poder geral a sua escolha") || norm.includes("recebe um poder geral")) {
    return {
      habilidade: "Escolha Racial (Detectada)",
      nota: "Você recebe 1 Poder Geral à sua escolha.",
      pericias_qtd: 0,
      poderes_qtd: 1,
      permite_trocar_por_poder: false,
      tipo_poder: "geral",
    };
  }
  if (norm.includes("uma pericia a sua escolha")) {
    return {
      habilidade: "Escolha Racial (Detectada)",
      nota: "Você se torna treinado em 1 perícia à sua escolha.",
      pericias_qtd: 1,
      poderes_qtd: 0,
      permite_trocar_por_poder: false,
      tipo_poder: "geral",
    };
  }
  return null;
}

function _matchPasta(entry, pastaPai, pasta) {
  const path = entry.folderPath || [];
  const pNorm = normalizarNome(pasta);
  const paiNorm = normalizarNome(pastaPai);
  if (pNorm && paiNorm) {
    return path.includes(paiNorm) && path.includes(pNorm);
  }
  if (pNorm) {
    return path.includes(pNorm) || normalizarNome(entry.folderName) === pNorm;
  }
  if (paiNorm) {
    return path.includes(paiNorm);
  }
  return false;
}

export function resolverOpcoesGrupoRaca(grupo, poderesIdx) {
  if (!grupo || !Array.isArray(poderesIdx)) return [];
  const excluidos = new Set();
  if (Array.isArray(grupo.excluir)) {
    for (const nome of grupo.excluir) {
      const norm = normalizarNome(nome);
      if (norm) excluidos.add(norm);
    }
  }
  for (const cabecalho of [grupo.poder_lista, grupo.pasta]) {
    const norm = normalizarNome(cabecalho || "");
    if (norm) excluidos.add(norm);
  }
  const apenasPoderes = poderesIdx.filter((p) => {
    if (p.type !== "poder") return false;
    const pNorm = p.norm || normalizarNome(p.name);
    return !excluidos.has(pNorm);
  });

  // 1. Tentativa por pasta (ex.: Golem / Chassi, Duende / Natureza, Vampiro / Bênçãos Vampíricas)
  if (grupo.pasta) {
    const porPasta = apenasPoderes.filter((p) => _matchPasta(p, grupo.pasta_pai, grupo.pasta));
    if (porPasta.length) return porPasta;
  }

  // 2. Tentativa por lista explícita (opcoes_fallback), priorizando itens na pasta_pai ou subtipo da raça
  if (Array.isArray(grupo.opcoes_fallback) && grupo.opcoes_fallback.length) {
    const alvos = new Set(grupo.opcoes_fallback.map((n) => normalizarNome(n)).filter((n) => n && !excluidos.has(n)));
    const paiNorm = normalizarNome(grupo.pasta_pai || "");
    const encontrados = [];
    const vistos = new Set();
    for (const alvoNorm of alvos) {
      const candidatos = apenasPoderes.filter((p) => (p.norm || normalizarNome(p.name)) === alvoNorm);
      if (!candidatos.length) continue;
      const preferido =
        candidatos.find((p) => (p.folderPath || []).includes(paiNorm) || (p.subtipoPoder || "").includes(paiNorm)) ||
        candidatos[0];
      if (!vistos.has(preferido.uuid)) {
        vistos.add(preferido.uuid);
        encontrados.push(preferido);
      }
    }
    if (encontrados.length) return encontrados;
  }

  // 3. Tentativa por prefixo no nome (ex.: "Chassi")
  if (grupo.prefixo_nome) {
    const pref = normalizarNome(grupo.prefixo_nome);
    const porPref = apenasPoderes.filter((p) => (p.norm || normalizarNome(p.name)).startsWith(`${pref} `));
    if (porPref.length) return porPref;
  }

  return [];
}

export function resolverPoderesAutomaticosRaca(racaEsp, poderesIdx) {
  if (!racaEsp || !Array.isArray(poderesIdx)) return [];
  const apenasPoderes = poderesIdx.filter((p) => p.type === "poder");
  const resultado = [];
  const vistos = new Set();

  const pastaAuto = racaEsp.poderes_automaticos_pasta;
  if (pastaAuto?.pasta) {
    for (const p of apenasPoderes) {
      if (_matchPasta(p, pastaAuto.pasta_pai, pastaAuto.pasta) && !vistos.has(p.uuid)) {
        vistos.add(p.uuid);
        resultado.push(p);
      }
    }
  }

  if (!resultado.length && Array.isArray(racaEsp.poderes_automaticos)) {
    for (const nome of racaEsp.poderes_automaticos) {
      const alvo = normalizarNome(nome);
      const match = apenasPoderes.find((p) => p.norm === alvo);
      if (match && !vistos.has(match.uuid)) {
        vistos.add(match.uuid);
        resultado.push(match);
      }
    }
  }

  return resultado;
}

export function resolverMagiasConcedidasRaca(racaEsp, magiasIdx) {
  const cfg = racaEsp?.magias_concedidas;
  if (!cfg || !Array.isArray(magiasIdx)) return [];
  const apenasMagias = magiasIdx.filter((m) => m.type === "magia");

  if (cfg.tipo_lista === "lista" && Array.isArray(cfg.lista)) {
    const alvos = new Set(cfg.lista.map((n) => normalizarNome(n)));
    return apenasMagias.filter((m) => alvos.has(m.norm));
  }

  if (cfg.circulo) {
    return apenasMagias.filter((m) => Number(m.circulo || 0) === Number(cfg.circulo));
  }

  return apenasMagias;
}

export function buscarClasseEspecial(catalogos, nomeClasse) {
  const alvo = normalizarNome(nomeClasse);
  if (!alvo) return null;
  for (const c of catalogos?.classesEspeciais || []) {
    for (const n of c.nomes || []) {
      if (normalizarNome(n) === alvo) return c;
    }
  }
  return null;
}

export function calcularMagiasGanhasNoIntervalo(regraMagia, nivelDe, nivelAte) {
  if (!regraMagia) return { qtdNovasMagias: 0, circuloMax: 0 };
  let qtd = 0;
  for (let nv = Number(nivelDe); nv <= Number(nivelAte); nv++) {
    if (nv === 1) {
      qtd += Number(regraMagia.magias_nv1 || 0);
    } else if (regraMagia.magias_por_nivel === "todos") {
      qtd += 1;
    } else if (regraMagia.magias_por_nivel === "pares" && nv % 2 === 0) {
      qtd += 1;
    }
  }
  let circuloMax = 1;
  for (const [nvStr, circ] of Object.entries(regraMagia.circulos || {})) {
    if (Number(nivelAte) >= Number(nvStr)) {
      circuloMax = Math.max(circuloMax, Number(circ));
    }
  }
  return { qtdNovasMagias: qtd, circuloMax };
}

export function filtrarMagiasParaClasse(magiasIdx, regraMagia, circuloMax, escolasSelecionadas = []) {
  if (!regraMagia || !Array.isArray(magiasIdx)) return [];
  const tipoClasse = normalizarNome(regraMagia.tipo || "ambas");
  const escolasSet = new Set((escolasSelecionadas || []).map((e) => normalizarEscolaMagia(e)).filter(Boolean));
  const proibidas = new Set((regraMagia.escolas_proibidas || []).map((e) => normalizarEscolaMagia(e)).filter(Boolean));
  const divinasPermitidas = new Set((regraMagia.escolas_divinas_permitidas || []).map((e) => normalizarEscolaMagia(e)).filter(Boolean));

  const bateEscola = (escCanonica, conjunto) => Boolean(escCanonica) && conjunto.has(escCanonica);

  return magiasIdx.filter((m) => {
    if (m.type !== "magia") return false;
    const circ = Number(m.circulo || 1);
    if (circ > Number(circuloMax || 1)) return false;

    const escCanonica = normalizarEscolaMagia(m.escola || "");
    if (proibidas.size && bateEscola(escCanonica, proibidas)) {
      return false;
    }

    const tpMagia = m.tipoPoder || "";
    if (tipoClasse === "arcana") {
      const ehArcana = !tpMagia || ["arc", "arcana", "uni", "universal"].includes(tpMagia);
      const ehDivinaPermitida =
        divinasPermitidas.size > 0 &&
        ["div", "divina"].includes(tpMagia) &&
        bateEscola(escCanonica, divinasPermitidas);
      if (!ehArcana && !ehDivinaPermitida) return false;
    } else if (tipoClasse === "divina") {
      if (tpMagia && !["div", "divina", "uni", "universal"].includes(tpMagia)) return false;
    }

    if (Number(regraMagia.escolas_limite || 0) > 0 && escolasSet.size > 0) {
      if (escCanonica && !bateEscola(escCanonica, escolasSet)) return false;
    }
    return true;
  });
}

export function resolverEscolhasClasseNoIntervalo(classeEsp, nivelDe, nivelAte, poderesIdx, selecoesAtuais = {}) {
  if (!classeEsp?.escolhas_por_nivel || !Array.isArray(poderesIdx)) return [];
  const apenasPoderes = poderesIdx.filter((p) => p.type === "poder");
  const resultado = [];

  for (let nv = Number(nivelDe); nv <= Number(nivelAte); nv++) {
    const listaNv = classeEsp.escolhas_por_nivel[String(nv)] || [];
    for (const esc of listaNv) {
      const alvos = new Set((esc.opcoes || []).map((o) => normalizarNome(o)));
      const opcoes = [];
      const vistos = new Set();
      for (const p of apenasPoderes) {
        if (alvos.has(p.norm) && !vistos.has(p.uuid)) {
          vistos.add(p.uuid);
          opcoes.push(p);
        }
      }
      const selUuid = selecoesAtuais[esc.id] || "";
      const selObj = opcoes.find((o) => o.uuid === selUuid) || null;

      // Sub-escolha condicional (ex.: Caminho do Arcanista: Feiticeiro -> Linhagem Sobrenatural)
      let subEscolha = null;
      if (selObj && esc.sub_escolha_por_opcao) {
        for (const [chave, subCfg] of Object.entries(esc.sub_escolha_por_opcao)) {
          if (selObj.norm.includes(normalizarNome(chave))) {
            let subOpcoes = [];
            if (Array.isArray(subCfg.opcoes_exatas) && subCfg.opcoes_exatas.length) {
              const exatasSet = new Set(subCfg.opcoes_exatas.map((x) => normalizarNome(x)));
              const vistosSubNorm = new Set();
              for (const p of apenasPoderes) {
                if (exatasSet.has(p.norm) && !vistosSubNorm.has(p.norm)) {
                  vistosSubNorm.add(p.norm);
                  subOpcoes.push(p);
                }
              }
            } else {
              const pref = normalizarNome(subCfg.prefixo_nome || "");
              subOpcoes = pref
                ? apenasPoderes.filter((p) => p.norm.startsWith(`${pref} `))
                : [];
              if (!subOpcoes.length && Array.isArray(subCfg.opcoes_fallback)) {
                const fbSet = new Set(subCfg.opcoes_fallback.map((x) => normalizarNome(x)));
                subOpcoes = apenasPoderes.filter((p) => fbSet.has(p.norm));
              }
            }
            subEscolha = {
              ...subCfg,
              selecionado: selecoesAtuais[subCfg.id] || "",
              opcoes: subOpcoes.map((o) => ({
                ...o,
                selected: o.uuid === (selecoesAtuais[subCfg.id] || ""),
              })),
            };
            break;
          }
        }
      }

      resultado.push({
        ...esc,
        nivel: nv,
        selecionado: selUuid,
        opcoes: opcoes.map((o) => ({
          ...o,
          selected: o.uuid === selUuid,
        })),
        subEscolha,
      });
    }
  }
  return resultado;
}

/**
 * Filtra poderes elegíveis para escolha na Subida de Nível de um personagem específico.
 * Exclui: concedidos, habilidades de raça, habilidades exclusivas de origem, habilidades obrigatórias de nível,
 * poderes de outras classes, poderes raciais de outras raças e distinções que o personagem não possui.
 * Desbloqueia:
 * - Poderes da classe escolhida em Alma Livre (se o personagem possuir ou selecionar Alma Livre);
 * - Poderes raciais desbloqueáveis na subida (ex.: Maravilha Mecânica para Golem Mashin,
 *   Bênção de Kallyadranoch, Talentos do Bando, Bênçãos Vampíricas, Presentes de Magia e de Caos).
 */
export function filtrarPoderesElegiveisSubida(
  poderesIdx,
  actor,
  catalogos,
  distincaoSelecionada = null,
  opcoesExtras = {}
) {
  const classesPersonagem = new Set();
  for (const it of actor.items.filter((i) => i.type === "classe")) {
    const n = normalizarNome(it.name);
    classesPersonagem.add(n);
    const cat = buscarClasseNoCatalogo(catalogos, it.name);
    if (cat?.variante_de) classesPersonagem.add(normalizarNome(cat.variante_de));
  }

  // Alma Livre: libera poderes de uma classe adicional escolhida pelo personagem
  const almaLivreClasse =
    opcoesExtras.almaLivreClasse ||
    (typeof actor.getFlag === "function" ? actor.getFlag(MODULE_ID, "almaLivreClasse") : "") ||
    "";
  if (almaLivreClasse) {
    const alNorm = normalizarNome(almaLivreClasse);
    classesPersonagem.add(alNorm);
    const catAl = buscarClasseNoCatalogo(catalogos, almaLivreClasse);
    if (catAl?.variante_de) classesPersonagem.add(normalizarNome(catAl.variante_de));
  }

  const racaPersonagem = normalizarNome(actor.system?.detalhes?.raca || "");

  // Poderes desbloqueados por Raça Especial (ex.: Maravilha Mecânica, Bênção de Kallyadranoch, Presentes, etc.)
  const uuidsDesbloqueadosRaca = new Set();
  const racaEsp = buscarRacaEspecial(catalogos, racaPersonagem);
  if (racaEsp) {
    const itensNormActor = new Set(actor.items.map((i) => normalizarNome(i.name)));
    for (const grupo of racaEsp.grupos_escolha || []) {
      if (grupo.desbloqueia_subida) {
        for (const op of resolverOpcoesGrupoRaca(grupo, poderesIdx)) {
          uuidsDesbloqueadosRaca.add(op.uuid);
        }
      }
      if (grupo.desbloqueia_por_opcao) {
        for (const [opcaoChave, regraDesb] of Object.entries(grupo.desbloqueia_por_opcao)) {
          if (itensNormActor.has(normalizarNome(opcaoChave))) {
            for (const p of poderesIdx) {
              if (p.type === "poder" && _matchPasta(p, regraDesb.pasta_pai, regraDesb.pasta)) {
                uuidsDesbloqueadosRaca.add(p.uuid);
              }
            }
          }
        }
      }
    }
  }

  // Distinções que o personagem já possui (por Marca 🔖 na ficha) ou selecionou agora
  const distincoesAtivas = new Set();
  for (const it of actor.items) {
    if (String(it.name || "").includes("🔖")) {
      distincoesAtivas.add(normalizarNome(it.name));
      if (it.system?.subtipo) distincoesAtivas.add(normalizarNome(it.system.subtipo));
    }
  }
  if (distincaoSelecionada) {
    distincoesAtivas.add(normalizarNome(distincaoSelecionada.name));
    if (distincaoSelecionada.nomeDistincao) {
      distincoesAtivas.add(normalizarNome(distincaoSelecionada.nomeDistincao));
    }
    if (distincaoSelecionada.subtipoPoder) distincoesAtivas.add(distincaoSelecionada.subtipoPoder);
    if (distincaoSelecionada.folderName) distincoesAtivas.add(normalizarNome(distincaoSelecionada.folderName));
  }

  // Conjuntos de nomes conhecidos para exclusão rigorosa
  const nomesOrigens = new Set();
  for (const o of catalogos.origens || []) {
    nomesOrigens.add(normalizarNome(o.nome));
    if (o.poder_unico) nomesOrigens.add(normalizarNome(o.poder_unico));
  }

  const nomesConcedidos = new Set();
  const todasDivindades = [
    ...(catalogos.divindades || []),
    ...(catalogos.deusesMenores || []),
    ...(catalogos.deusesAntigos || []),
  ];
  for (const d of todasDivindades) {
    for (const p of d.poderes_concedidos || []) nomesConcedidos.add(normalizarNome(p));
  }

  // Poderes Concedidos são Poderes Gerais: liberados na Subida de Nível para devotos daquela divindade
  const divindadeActorNorm = normalizarNome(actor.system?.detalhes?.divindade || "");
  const concedidosDaDivindadeActor = new Set();
  if (divindadeActorNorm) {
    const divObj = todasDivindades.find((d) => normalizarNome(d.nome) === divindadeActorNorm);
    for (const p of divObj?.poderes_concedidos || []) {
      concedidosDaDivindadeActor.add(normalizarNome(p));
    }
  }

  const nomesHabilidadesNivel = new Set();
  for (const c of catalogos.classes || []) {
    for (const lista of Object.values(c.habilidades_por_nivel || {})) {
      for (const h of lista) {
        const hn = normalizarNome(h);
        if (hn && !hn.startsWith("poder de ")) nomesHabilidadesNivel.add(hn);
      }
    }
  }

  const todasClassesNomes = new Set((catalogos.classes || []).map((c) => normalizarNome(c.nome)));

  const elegiveis = poderesIdx.filter((p) => {
    if (p.type !== "poder") return false;
    // Nunca listar Marcas 🔖 como poder escolhível (são concedidas pela Distinção)
    if (p.ehMarcaDistincao) return false;
    // Itens/poderes de regras extras só aparecem quando a respectiva regra opcional está ativa
    if (!itemPermitidoPorRegrasOpcionais(p, opcoesExtras?.regrasOpcionais)) return false;

    // Poder explicitamente desbloqueado pela Raça Especial do personagem (ex.: Maravilha Mecânica, Bênçãos, Presentes)
    if (uuidsDesbloqueadosRaca.has(p.uuid)) return true;

    const tp = p.tipoPoder;
    const sub = p.subtipoPoder;
    const fNorm = normalizarNome(p.folderName || "");

    // 1. Poderes Concedidos: permitidos APENAS se pertencerem à divindade da qual o personagem é devoto
    if (tp === "concedido" || nomesConcedidos.has(p.norm)) {
      return concedidosDaDivindadeActor.has(p.norm);
    }

    // 1b. Excluir raça e origem
    if (tp === "raca" || tp === "racial" || tp === "origem") return false;
    if (nomesOrigens.has(p.norm)) return false;

    // 2. Excluir habilidades obrigatórias de nível (não são poderes escolhíveis)
    if (tp === "habilidade" || nomesHabilidadesNivel.has(p.norm)) return false;

    // 3. Poderes de Distinção: só se o personagem possuir/selecionar a distinção
    const ehDistincao = tp === "distincao" || sub.includes("distincao") || p.ehPrincipalDistincao;
    if (ehDistincao) {
      if (!distincoesAtivas.size) return false;
      for (const dist of distincoesAtivas) {
        if (
          dist &&
          ((sub && (sub.includes(dist) || dist.includes(sub))) ||
            p.norm.includes(dist) ||
            (fNorm && (fNorm.includes(dist) || dist.includes(fNorm))))
        ) {
          return true;
        }
      }
      return false;
    }

    // 4. Poderes de Classe: somente das classes que o personagem possui (ou Alma Livre)
    if (tp === "classe") {
      if (!classesPersonagem.size) return false;
      if (!sub) return false;
      for (const cNorm of classesPersonagem) {
        if (sub.includes(cNorm) || cNorm.includes(sub)) return true;
      }
      return false;
    }

    // Se o subtipo cita explicitamente uma classe que o personagem não possui, excluir
    if (sub && todasClassesNomes.has(sub) && !classesPersonagem.has(sub)) {
      return false;
    }

    // 5. Poderes Gerais com restrição de raça no subtipo (ex.: "Raça: Elfo"): só se for da raça do personagem
    if (sub.includes("raca") && racaPersonagem && !sub.includes(racaPersonagem)) {
      return false;
    }

    // Aceita Poderes Gerais (combate, destino, magia, tormenta, geral)
    return true;
  });

  if (opcoesExtras?.ctxPersonagem) {
    const avaliados = elegiveis.map((p) => {
      const { elegivel, faltando, textoRegra } = avaliarPrerequisitoPoder(
        p,
        opcoesExtras.ctxPersonagem,
        catalogos
      );
      return {
        ...p,
        prereqElegivel: elegivel,
        prereqFaltando: faltando.join(", "),
        prereqTexto: textoRegra,
      };
    });
    if (!opcoesExtras.mostrarBloqueados) {
      return avaliados.filter((p) => p.prereqElegivel);
    }
    return avaliados;
  }

  return elegiveis;
}

export async function buscarDocumentoPorNome(nomeAlvo, categorias = ["poderes", "equipamentos"]) {
  const indices = await carregarIndicesCompendios();
  const alvoNorm = normalizarNome(nomeAlvo);
  if (!alvoNorm) return null;

  for (const cat of categorias) {
    const lista = indices[cat] || [];
    const exato = lista.find((e) => e.norm === alvoNorm);
    if (exato) return await fromUuid(exato.uuid);
  }

  for (const cat of categorias) {
    const lista = indices[cat] || [];
    const parcial = lista.find((e) => e.norm.startsWith(alvoNorm) || alvoNorm.startsWith(e.norm));
    if (parcial) return await fromUuid(parcial.uuid);
  }

  return null;
}

export function buscarClasseNoCatalogo(catalogos, nomeClasse) {
  const alvo = normalizarNome(nomeClasse);
  return catalogos.classes.find((c) => normalizarNome(c.nome) === alvo) || null;
}
