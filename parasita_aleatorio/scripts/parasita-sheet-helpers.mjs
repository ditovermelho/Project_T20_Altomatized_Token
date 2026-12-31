/**
 * ParasitaAleatório — Helpers Puros da Ficha Parasita (`parasita-sheet-helpers.mjs`)
 *
 * Funções puras e 100% testáveis (sem dependência do runtime Foundry) para:
 *  - Regras oficiais de perícias T20 (`*` Somente Treinada, `+` Penalidade de Armadura, prioridade Tática)
 *  - Classificação e alternância de equipamentos (`equipado` + `equipado2.slot`)
 *  - Cálculo de Carga (espaços), Sobrecarga (`-5`) e Penalidade de Armadura total (PDA)
 *  - Filtro contextual de perícias por cena (Combate vs Exploração / Todas / Treinadas)
 *  - Seções táticas da aba Combate (Empunhados, Magias, Catalisadores, Consumíveis com/sem Saque Rápido, Poderes Ativáveis)
 *  - Extração de Proficiências, Idiomas, Tamanho e Deslocamentos Extras
 */

const _norm = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const _cap = (s) => {
  const limpo = String(s || "").replace(/[_-]+/g, " ").trim();
  if (!limpo) return "";
  return limpo.charAt(0).toUpperCase() + limpo.slice(1);
};

function _toArray(val) {
  if (!val) return [];
  if (val instanceof Set) return Array.from(val);
  if (Array.isArray(val)) return val;
  if (typeof val === "string") return [val];
  return [];
}

const OFICIOS_CONHECIDOS = new Set([
  "ofic",
  "alfa",
  "alqu",
  "arme",
  "arte",
  "cozi",
  "enge",
  "escr",
  "escl",
  "mine",
  "pint",
]);

/**
 * Mapa oficial das regras de perícias de Tormenta20:
 *  - `st`: Somente Treinada (`*`)
 *  - `pda`: Penalidade de Armadura (`+`)
 *  - `tatico`: Prioridade na aba/filtro de Combate
 */
export const PERICIAS_REGRAS_T20 = Object.freeze({
  acro: Object.freeze({ st: false, pda: true, tatico: true }),
  ades: Object.freeze({ st: true, pda: false, tatico: false }),
  atle: Object.freeze({ st: false, pda: false, tatico: true }),
  atua: Object.freeze({ st: false, pda: false, tatico: false }),
  cava: Object.freeze({ st: false, pda: false, tatico: true }),
  conh: Object.freeze({ st: true, pda: false, tatico: false }),
  cura: Object.freeze({ st: false, pda: false, tatico: true }),
  dipl: Object.freeze({ st: false, pda: false, tatico: false }),
  enga: Object.freeze({ st: false, pda: false, tatico: true }),
  fort: Object.freeze({ st: false, pda: false, tatico: true }),
  furt: Object.freeze({ st: false, pda: true, tatico: true }),
  guer: Object.freeze({ st: true, pda: false, tatico: true }),
  inic: Object.freeze({ st: false, pda: false, tatico: true }),
  inti: Object.freeze({ st: false, pda: false, tatico: true }),
  intu: Object.freeze({ st: false, pda: false, tatico: false }),
  inve: Object.freeze({ st: false, pda: false, tatico: false }),
  joga: Object.freeze({ st: true, pda: false, tatico: false }),
  ladi: Object.freeze({ st: true, pda: true, tatico: false }),
  luta: Object.freeze({ st: false, pda: false, tatico: true }),
  mist: Object.freeze({ st: true, pda: false, tatico: true }),
  nobr: Object.freeze({ st: true, pda: false, tatico: false }),
  ofic: Object.freeze({ st: true, pda: false, tatico: false }),
  perc: Object.freeze({ st: false, pda: false, tatico: true }),
  pilo: Object.freeze({ st: true, pda: false, tatico: false }),
  pont: Object.freeze({ st: false, pda: false, tatico: true }),
  refl: Object.freeze({ st: false, pda: false, tatico: true }),
  reli: Object.freeze({ st: true, pda: false, tatico: false }),
  sobr: Object.freeze({ st: false, pda: false, tatico: false }),
  vont: Object.freeze({ st: false, pda: false, tatico: true }),
});

/**
 * Retorna `{ st, pda, tatico }` para qualquer perícia (incluindo ofícios customizados `ofic*`).
 *
 * @param {string} sigla
 * @returns {{ st: boolean, pda: boolean, tatico: boolean }}
 */
export function obterRegraPericiaT20(sigla) {
  const k = String(sigla || "").toLowerCase().trim();
  if (PERICIAS_REGRAS_T20[k]) return PERICIAS_REGRAS_T20[k];
  if (OFICIOS_CONHECIDOS.has(k) || k.startsWith("ofic")) {
    return { st: true, pda: false, tatico: false };
  }
  return { st: false, pda: false, tatico: false };
}

/**
 * Verifica se um item está equipado/empunhado no sistema Tormenta20 (v1.6+ usa `equipado` e/ou `equipado2.slot`).
 *
 * @param {Record<string, any> | null | undefined} item
 * @returns {boolean}
 */
export function isItemEquipado(item) {
  return Boolean(item?.system?.equipado || Number(item?.system?.equipado2?.slot || 0) > 0);
}

const TERMOS_ARMA_NATURAL = [
  "desarmado",
  "soco",
  "garra",
  "mordida",
  "chifre",
  "cauda",
  "picada",
  "pancada",
  "tentaculo",
  "natural",
];

/**
 * Detecta se um item é uma Arma Natural ou Ataque Desarmado em Tormenta20.
 *
 * @param {Record<string, any> | null | undefined} item
 * @returns {boolean}
 */
export function isArmaNaturalOuDesarmado(item) {
  if (!item || _norm(item.type) !== "arma") return false;
  const sys = item.system || {};
  if (
    _norm(sys.proficiencia) === "natural" ||
    _norm(sys.proposito) === "natural" ||
    _norm(sys.tipoUso) === "natural" ||
    _norm(sys.armamento) === "natural" ||
    Boolean(sys.natural)
  ) {
    return true;
  }
  const nomeNorm = _norm(item.name);
  return TERMOS_ARMA_NATURAL.some((t) => nomeNorm.includes(t));
}

/**
 * Classifica um item para a aba Combate e Inventário da Ficha Parasita.
 *
 * @param {Record<string, any> | null | undefined} item
 * @returns {{
 *   categoria: "arma" | "armadura" | "escudo" | "esoterico" | "vestuario" | "catalisador" | "consumivel" | "geral",
 *   equipavel: boolean,
 *   ehEmpunhavel: boolean,
 *   natural: boolean,
 * }}
 */
export function classificarItemCombateEInventario(item) {
  const type = _norm(item?.type);
  const tipo = _norm(item?.system?.tipo);
  const subtipo = _norm(item?.system?.subtipo);
  const nome = _norm(item?.name);
  const eq2Type = _norm(item?.system?.equipado2?.type);
  const natural = isArmaNaturalOuDesarmado(item);

  /** @type {"arma" | "armadura" | "escudo" | "esoterico" | "vestuario" | "catalisador" | "consumivel" | "geral"} */
  let categoria = "geral";

  if (type === "arma") {
    categoria = "arma";
  } else if (type === "consumivel") {
    if (subtipo === "catalisador" || tipo === "catalisador" || nome.includes("catalisador")) {
      categoria = "catalisador";
    } else {
      categoria = "consumivel";
    }
  } else if (type === "equipamento") {
    if (tipo === "escudo" || subtipo === "escudo") {
      categoria = "escudo";
    } else if (tipo === "armadura" || tipo === "leve" || tipo === "pesada" || subtipo === "armadura") {
      categoria = "armadura";
    } else if (tipo === "esoterico" || subtipo === "esoterico") {
      categoria = "esoterico";
    } else if (
      tipo === "vestuario" ||
      tipo === "acessorio" ||
      tipo === "traje" ||
      subtipo === "vestuario" ||
      eq2Type === "body"
    ) {
      categoria = "vestuario";
    } else if (eq2Type === "hand") {
      categoria = "esoterico";
    } else {
      categoria = "geral";
    }
  }

  const ehVestivel = ["armadura", "vestuario"].includes(categoria);
  const ehEmpunhavel = !natural && ["arma", "escudo", "esoterico", "consumivel", "catalisador"].includes(categoria);
  const equipavel = Boolean(ehEmpunhavel || ehVestivel);
  return { categoria, equipavel, ehEmpunhavel, ehVestivel, natural };
}

/**
 * Monta o patch para `item.update(...)` alternando `system.equipado` e `system.equipado2.slot`
 * respeitando `equipado2.type` (`"hand"` → slots 1..2; `"body"` → slots 1..4).
 *
 * @param {Record<string, any>} item
 * @param {Record<string, any> | null} [actor=null]
 * @returns {{ "system.equipado": boolean, "system.equipado2.slot": number }}
 */
export function montarPatchToggleEquipado(item, actor = null) {
  if (isItemEquipado(item)) {
    return {
      "system.equipado": false,
      "system.equipado2.slot": 0,
    };
  }

  const info = classificarItemCombateEInventario(item);
  const tipoSlot =
    _norm(item?.system?.equipado2?.type) ||
    (info.ehEmpunhavel ? "hand" : info.categoria === "armadura" || info.categoria === "vestuario" ? "body" : "hand");

  const itensAtor = actor?.items?.contents || (Array.isArray(actor?.items) ? actor.items : []);
  const slotsUsados = new Set();
  const itemId = item?.id || item?._id || null;
  for (const outro of itensAtor) {
    if (!outro) continue;
    const outroId = outro.id || outro._id || null;
    if (outro === item || (itemId && outroId && outroId === itemId)) continue;
    if (!isItemEquipado(outro)) continue;
    const outroInfo = classificarItemCombateEInventario(outro);
    const outroTipo =
      _norm(outro?.system?.equipado2?.type) ||
      (outroInfo.ehEmpunhavel ? "hand" : outroInfo.categoria === "armadura" || outroInfo.categoria === "vestuario" ? "body" : "hand");
    if (outroTipo === tipoSlot) {
      const s = Number(outro?.system?.equipado2?.slot || 1);
      if (s > 0) slotsUsados.add(s);
    }
  }

  const candidatos = tipoSlot === "body" ? [1, 2, 3, 4] : [1, 2];
  const slotAdequado = candidatos.find((s) => !slotsUsados.has(s)) ?? 1;

  return {
    "system.equipado": true,
    "system.equipado2.slot": slotAdequado,
  };
}

/**
 * Calcula Carga (espaços), Sobrecarga (`-5` de penalidade de armadura em T20),
 * PDA total e contadores de itens vestidos/empunhados.
 *
 * @param {Record<string, any> | null | undefined} actor
 * @param {Array<Record<string, any>>} [itens=[]]
 * @returns {{
 *   carga: { value: number, limit: number, max: number, pct: number, encumbered: boolean },
 *   pdaTotal: number,
 *   sobrecarregado: boolean,
 *   vestidosCount: number,
 *   empunhadosCount: number,
 * }}
 */
export function calcularCargaEPDA(actor, itens = []) {
  const lista = Array.isArray(itens) ? itens : [];
  let vestidosCount = 0;
  let empunhadosCount = 0;
  let espacosCalculados = 0;
  let pdaArmaduras = 0;

  for (const it of lista) {
    if (!it) continue;
    const qtd = Math.max(0, Number(it.system?.qtd ?? 1));
    const esp = Number(it.system?.espacos ?? 0);
    if (Number.isFinite(esp) && esp > 0 && qtd > 0) {
      espacosCalculados += esp * qtd;
    }

    if (isItemEquipado(it)) {
      const { categoria, ehEmpunhavel } = classificarItemCombateEInventario(it);
      if (ehEmpunhavel) empunhadosCount += 1;
      else if (categoria === "armadura" || categoria === "vestuario") vestidosCount += 1;

      const pen = Number(it.system?.armadura?.penalidade ?? 0);
      if (Number.isFinite(pen) && pen !== 0) {
        pdaArmaduras -= Math.abs(pen);
      }
    }
  }

  const cargaSys = actor?.system?.attributes?.carga;
  const forVal = Number(actor?.system?.atributos?.for?.value ?? 0);
  const limitFallback = Math.max(1, 10 + Math.max(0, forVal * 2));
  const limit = Number(cargaSys?.limit ?? 0) > 0 ? Number(cargaSys.limit) : limitFallback;
  const max = Number(cargaSys?.max ?? 0) > 0 ? Number(cargaSys.max) : limit * 2;
  const value =
    cargaSys && Number.isFinite(Number(cargaSys.value))
      ? Number(cargaSys.value)
      : Number(espacosCalculados.toFixed(1));
  const encumbered = Boolean(cargaSys?.encumbered ?? value > limit);
  const pct = Math.max(0, Math.min(100, Math.round((value / Math.max(1, limit)) * 100)));
  const pdaTotal = pdaArmaduras + (encumbered ? -5 : 0);

  return {
    carga: { value, limit, max, pct, encumbered },
    pdaTotal,
    sobrecarregado: encumbered,
    vestidosCount,
    empunhadosCount,
  };
}

/**
 * Filtra a lista de perícias conforme o modo selecionado e se o personagem está em combate.
 *
 * @param {Array<Record<string, any>>} pericias
 * @param {{ filtro?: "auto" | "todas" | "treinadas", emCombate?: boolean }} [opcoes]
 * @returns {{ visiveis: Array<Record<string, any>>, outras: Array<Record<string, any>> }}
 */
export function filtrarPericiasPorCena(pericias = [], { filtro = "auto", emCombate = false } = {}) {
  const lista = Array.isArray(pericias) ? pericias : [];
  if (filtro === "treinadas") {
    return {
      visiveis: lista.filter((p) => Boolean(p?.treinado)),
      outras: [],
    };
  }
  if (filtro === "auto" && emCombate) {
    return {
      visiveis: lista.filter((p) => Boolean(p?.tatico)),
      outras: lista.filter((p) => !p?.tatico),
    };
  }
  return {
    visiveis: [...lista],
    outras: [],
  };
}

/**
 * Agrupa magias por Círculo (1º a 5º), retornando apenas círculos não vazios ordenados.
 *
 * @param {Array<Record<string, any>>} [magias=[]]
 * @returns {Array<{ circulo: number, titulo: string, itens: Array<Record<string, any>> }>}
 */
export function agruparMagiasPorCirculo(magias = []) {
  const lista = Array.isArray(magias) ? magias : [];
  const grupos = new Map();
  for (const m of lista) {
    if (!m) continue;
    const raw = Number(m.circulo ?? m.system?.circulo ?? 1);
    const circulo = Number.isFinite(raw) && raw >= 1 && raw <= 5 ? Math.trunc(raw) : 1;
    if (!grupos.has(circulo)) grupos.set(circulo, []);
    grupos.get(circulo).push(m);
  }
  return Array.from(grupos.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([circulo, itens]) => ({
      circulo,
      titulo: `${circulo}º Círculo`,
      itens: itens.sort((a, b) => String(a?.name || "").localeCompare(String(b?.name || ""), "pt-BR")),
    }));
}

/**
 * Agrupa poderes e habilidades por origem/fonte e nível em que foram escolhidos:
 *  1. `raca`: Raça
 *  2. `origem`: Origem
 *  3. `complicacao`: Complicações
 *  4. `idade`: Idade Variada
 *  5. `regra_opcional`: Regras Opcionais (Objetivo Heroico / Papel no Grupo)
 *  6. `divindade`: Divindade
 *  7. `classe_nv1`: Classe — Nível 1
 *  8. `nivel_X` (X >= 2, ordenado numericamente): Nível 2, Nível 3, ... (cada item recebe `nivelBadge: "Nv X"`)
 *  9. `outros`: Outros Poderes & Habilidades
 *
 * Retorna apenas grupos não vazios no formato `[{ id, titulo, icone, itens }]`.
 *
 * @param {Array<Record<string, any>>} [poderes=[]]
 * @param {Record<string, any> | null} [actor=null]
 * @returns {Array<{ id: string, titulo: string, icone: string, itens: Array<Record<string, any>> }>}
 */
export function agruparPoderesPorOrigemENivel(poderes = [], actor = null) {
  const lista = Array.isArray(poderes) ? poderes : [];
  const hist =
    actor?.flags?.["t20-extras"]?.parasitaHistorico ||
    (typeof actor?.getFlag === "function" ? actor.getFlag("t20-extras", "parasitaHistorico") : null) ||
    null;

  const origemIds = new Set();
  const origemNomes = new Set();
  if (Array.isArray(hist?.origemPoderes)) {
    for (const entry of hist.origemPoderes) {
      if (!entry) continue;
      if (typeof entry === "string") {
        origemIds.add(entry);
        origemNomes.add(_norm(entry));
      } else if (typeof entry === "object") {
        if (entry.id || entry._id) origemIds.add(String(entry.id || entry._id));
        if (entry.name || entry.nome) origemNomes.add(_norm(entry.name || entry.nome));
      }
    }
  }

  const nivelPorId = new Map();
  const nivelPorNome = new Map();
  const _registrarSubida = (nv, ref) => {
    const nivel = Number(nv);
    if (!Number.isFinite(nivel) || nivel < 2 || !ref) return;
    if (typeof ref === "string") {
      nivelPorId.set(ref, Math.trunc(nivel));
      nivelPorNome.set(_norm(ref), Math.trunc(nivel));
    } else if (typeof ref === "object") {
      if (ref.id || ref._id) nivelPorId.set(String(ref.id || ref._id), Math.trunc(nivel));
      if (ref.name || ref.nome) nivelPorNome.set(_norm(ref.name || ref.nome), Math.trunc(nivel));
    }
  };

  if (Array.isArray(hist?.subidas)) {
    for (const s of hist.subidas) {
      if (!s || typeof s !== "object") continue;
      const nv = Number(s.nivel ?? s.level ?? 0);
      if (!Number.isFinite(nv) || nv < 2) continue;
      for (const arr of [s.poderesIds, s.itensIds, s.itemIds, s.poderes]) {
        if (Array.isArray(arr)) {
          for (const ref of arr) _registrarSubida(nv, ref);
        }
      }
      if (s.poderId) _registrarSubida(nv, s.poderId);
      if (s.poderNome) _registrarSubida(nv, s.poderNome);
      if (s.id) _registrarSubida(nv, s.id);
      if (s.name || s.nome) _registrarSubida(nv, s.name || s.nome);
    }
  } else if (hist?.subidas && typeof hist.subidas === "object") {
    for (const [k, v] of Object.entries(hist.subidas)) {
      const kNum = Number(k);
      if (Number.isFinite(kNum) && kNum >= 2 && Array.isArray(v)) {
        for (const ref of v) _registrarSubida(kNum, ref);
      } else if (Number.isFinite(Number(v)) && Number(v) >= 2) {
        _registrarSubida(Number(v), k);
      }
    }
  }

  const fixos = {
    raca: { id: "raca", titulo: "Raça", icone: "fas fa-dna", itens: [] },
    origem: { id: "origem", titulo: "Origem", icone: "fas fa-compass", itens: [] },
    complicacao: { id: "complicacao", titulo: "Complicações", icone: "fas fa-triangle-exclamation", itens: [] },
    idade: { id: "idade", titulo: "Idade Variada", icone: "fas fa-hourglass-half", itens: [] },
    regra_opcional: { id: "regra_opcional", titulo: "Regras Opcionais", icone: "fas fa-sliders", itens: [] },
    divindade: { id: "divindade", titulo: "Divindade", icone: "fas fa-sun", itens: [] },
    classe_nv1: { id: "classe_nv1", titulo: "Classe — Nível 1", icone: "fas fa-shield-halved", itens: [] },
    outros: { id: "outros", titulo: "Outros Poderes & Habilidades", icone: "fas fa-bolt", itens: [] },
  };
  const porNivel = new Map();

  for (const p of lista) {
    if (!p) continue;
    const id = String(p.id || p._id || "");
    const nomeNorm = _norm(p.name);
    const origemEscolha =
      p.origemEscolha ||
      p.flags?.["t20-extras"]?.origemEscolha ||
      p.system?.origemEscolha ||
      null;
    const fonte = _norm(origemEscolha?.fonte);
    const tipoPoder = _norm(p.tipoPoder ?? p.tipo ?? p.system?.tipo ?? "");
    const subtipoPoder = _norm(p.subtipoPoder ?? p.subtipo ?? p.system?.subtipo ?? "");
    const nivelRaw = Number(origemEscolha?.nivel ?? 0);
    const nivelInferido = (id && nivelPorId.get(id)) || (nomeNorm && nivelPorNome.get(nomeNorm)) || 0;
    const nivelEscolha = Number.isFinite(nivelRaw) && nivelRaw > 0 ? Math.trunc(nivelRaw) : nivelInferido;
    const ehDaOrigemHist = Boolean((id && origemIds.has(id)) || (nomeNorm && origemNomes.has(nomeNorm)));

    if (fonte === "raca") {
      fixos.raca.itens.push({ ...p });
    } else if (fonte === "origem") {
      fixos.origem.itens.push({ ...p });
    } else if (fonte === "complicacao") {
      fixos.complicacao.itens.push({ ...p });
    } else if (fonte === "idade") {
      fixos.idade.itens.push({ ...p });
    } else if (fonte === "regra_opcional") {
      fixos.regra_opcional.itens.push({ ...p });
    } else if (fonte === "divindade") {
      fixos.divindade.itens.push({ ...p });
    } else if (fonte === "classe_nv1") {
      fixos.classe_nv1.itens.push({ ...p });
    } else if (nivelEscolha >= 2) {
      if (!porNivel.has(nivelEscolha)) {
        porNivel.set(nivelEscolha, {
          id: `nivel_${nivelEscolha}`,
          titulo: `Nível ${nivelEscolha}`,
          icone: "fas fa-arrow-up",
          itens: [],
        });
      }
      porNivel.get(nivelEscolha).itens.push({ ...p, nivelBadge: `Nv ${nivelEscolha}` });
    } else if (tipoPoder === "complicacao" || subtipoPoder.includes("complicac")) {
      fixos.complicacao.itens.push({ ...p });
    } else if (tipoPoder === "raca" || tipoPoder === "racial") {
      fixos.raca.itens.push({ ...p });
    } else if (tipoPoder === "origem" || ehDaOrigemHist) {
      fixos.origem.itens.push({ ...p });
    } else if (tipoPoder === "concedido") {
      fixos.divindade.itens.push({ ...p });
    } else if ((nivelEscolha === 1 && tipoPoder === "classe") || tipoPoder === "classe") {
      fixos.classe_nv1.itens.push({ ...p });
    } else {
      fixos.outros.itens.push({ ...p });
    }
  }

  const ordenar = (itens) =>
    itens.sort((a, b) => String(a?.name || "").localeCompare(String(b?.name || ""), "pt-BR"));

  const gruposNivel = Array.from(porNivel.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, g]) => ({ ...g, itens: ordenar(g.itens) }));

  return [
    fixos.raca,
    fixos.origem,
    fixos.complicacao,
    fixos.idade,
    fixos.regra_opcional,
    fixos.divindade,
    fixos.classe_nv1,
    ...gruposNivel,
    fixos.outros,
  ]
    .filter((g) => g.itens.length > 0)
    .map((g) => ({ ...g, itens: ordenar(g.itens) }));
}

function _classificarSubtipoConsumivel(item, categoria) {
  if (categoria === "catalisador") return "catalisador";
  const tipo = _norm(item?.system?.tipo ?? item?.tipo);
  const subtipo = _norm(item?.system?.subtipo ?? item?.subtipo);
  const nome = _norm(item?.name);
  if (tipo === "pergaminho" || subtipo === "pergaminho" || nome.includes("pergaminho")) return "pergaminho";
  if (tipo === "pocao" || subtipo === "pocao" || nome.includes("pocao") || nome.includes("elixir") || nome.includes("oleo")) {
    return "pocao";
  }
  return "alquimico";
}

function _calcularAcaoRegraConsumivel(subtipoConsumivel, { equipado = false, temSaqueRapido = false, temBandoleiraPocoes = false } = {}) {
  if (subtipoConsumivel === "catalisador") {
    if (equipado) return "Empunhado · Livre (junto à magia)";
    if (temSaqueRapido || temBandoleiraPocoes) return "Saque Livre + Livre (junto à magia)";
    return "Mov. sacar + Livre (junto à magia)";
  }
  if (subtipoConsumivel === "pergaminho") {
    if (equipado) return "Empunhado · Exec. magia (Misticismo CD 20+PM)";
    if (temSaqueRapido) return "Saque Livre + Exec. magia (CD 20+PM)";
    return "Mov. sacar + Exec. magia (CD 20+PM)";
  }
  // pocao / alquimico
  if (equipado) return "Empunhado · Padrão usar";
  if (temSaqueRapido || temBandoleiraPocoes) return "Saque Livre + Padrão usar";
  return "Mov. sacar + Padrão usar";
}

/**
 * Extrai e organiza as seções táticas da aba Combate da Ficha Parasita (guiada por favoritos ★ e itens empunhados):
 *  - `ataquesCombate` (alias `empunhados`): SEMPRE inclui Armas Naturais / Ataque Desarmado + Armas/Escudos/Esotéricos empunhados.
 *  - `magiasCombate`, `poderesCombate`: APENAS itens favoritados em `favoritosIds`.
 *  - `consumiveisCombate`: consumíveis/catalisadores favoritados (★) OU empunhados na mão (`equipado: true`),
 *    com `subtipoConsumivel` e `acaoRegra` seguindo T20 JdA (Saque Rápido / Bandoleira de Poções).
 *  - `catalisadores`: catalisadores favoritados/empunhados (ou todos com `qtd > 0` quando há magias no Combate).
 *
 * @param {Array<Record<string, any>>} [itens=[]]
 * @param {Array<Record<string, any>>} [poderes=[]]
 * @param {Array<Record<string, any>>} [magias=[]]
 * @param {{ temSaqueRapido?: boolean, temBandoleiraPocoes?: boolean, favoritosIds?: string[] }} [opcoes]
 * @returns {{
 *   ataquesCombate: Array<Record<string, any>>,
 *   empunhados: Array<Record<string, any>>,
 *   magiasCombate: Array<Record<string, any>>,
 *   catalisadores: Array<Record<string, any>>,
 *   consumiveisCombate: Array<Record<string, any>>,
 *   poderesCombate: Array<Record<string, any>>,
 * }}
 */
export function extrairSecoesCombate(
  itens = [],
  poderes = [],
  magias = [],
  { temSaqueRapido = false, temBandoleiraPocoes = false, favoritosIds = [] } = {}
) {
  const listaItens = Array.isArray(itens) ? itens : [];
  const listaPoderes = Array.isArray(poderes) ? poderes : [];
  const listaMagias = Array.isArray(magias) ? magias : [];
  const favSet = new Set(Array.isArray(favoritosIds) ? favoritosIds : []);

  const ataquesCombate = [];
  const catalisadoresFav = [];
  const todosCatalisadores = [];
  const consumiveisCombate = [];

  for (const it of listaItens) {
    if (!it) continue;
    const id = it.id || it._id || "";
    const { categoria, natural } = classificarItemCombateEInventario(it);
    const qtd = Number(it.qtd ?? it.system?.qtd ?? 1);
    const equipado = Boolean(it.equipado ?? isItemEquipado(it));
    const ehAtaqueOuFoco = ["arma", "escudo", "esoterico"].includes(categoria);

    if (natural) {
      ataquesCombate.push({ ...it, natural: true, catLabel: "Arma Natural" });
    } else if (ehAtaqueOuFoco && equipado) {
      ataquesCombate.push({ ...it, natural: false });
    }

    if ((categoria === "catalisador" || categoria === "consumivel") && qtd > 0) {
      const subtipoConsumivel = _classificarSubtipoConsumivel(it, categoria);
      const acaoRegra = _calcularAcaoRegraConsumivel(subtipoConsumivel, {
        equipado,
        temSaqueRapido,
        temBandoleiraPocoes,
      });
      const enriquecido = { ...it, subtipoConsumivel, acaoRegra };
      const favoritado = Boolean(id && favSet.has(id));

      if (categoria === "catalisador") {
        todosCatalisadores.push(enriquecido);
        if (favoritado || equipado) {
          catalisadoresFav.push(enriquecido);
          consumiveisCombate.push(enriquecido);
        }
      } else if (favoritado || equipado) {
        consumiveisCombate.push(enriquecido);
      }
    }
  }

  const magiasCombate = listaMagias
    .filter((m) => m && favSet.has(m.id || m._id || ""))
    .sort(
      (a, b) =>
        Number(a?.circulo ?? a?.system?.circulo ?? 1) - Number(b?.circulo ?? b?.system?.circulo ?? 1) ||
        String(a?.name || "").localeCompare(String(b?.name || ""), "pt-BR")
    );

  const poderesCombate = listaPoderes.filter((p) => p && favSet.has(p.id || p._id || ""));
  const catalisadores = catalisadoresFav.length ? catalisadoresFav : magiasCombate.length ? todosCatalisadores : [];

  return {
    ataquesCombate,
    empunhados: ataquesCombate,
    magiasCombate,
    catalisadores,
    consumiveisCombate,
    poderesCombate,
  };
}

const NOMES_PROF_ARMAS = Object.freeze({
  sim: "Armas Simples",
  simples: "Armas Simples",
  mar: "Armas Marciais",
  marciais: "Armas Marciais",
  exo: "Armas Exóticas",
  exoticas: "Armas Exóticas",
  fogo: "Armas de Fogo",
});

const NOMES_PROF_ARMADURAS = Object.freeze({
  leve: "Armaduras Leves",
  leves: "Armaduras Leves",
  pesada: "Armaduras Pesadas",
  pesadas: "Armaduras Pesadas",
  escudo: "Escudos",
  escudos: "Escudos",
});

const NOMES_IDIOMAS = Object.freeze({
  comum: "Comum",
  anao: "Anão",
  elfico: "Élfico",
  goblin: "Goblin",
  hynne: "Hynne",
  silvestre: "Silvestre",
  taurico: "Táurico",
  abissal: "Abissal",
  auran: "Auran",
  aquan: "Aquan",
  celestial: "Celestial",
  draconico: "Dracônico",
  gigante: "Gigante",
  gnoll: "Gnoll",
  ignan: "Ignan",
  terran: "Terran",
  valkariano: "Valkariano",
});

export const TAMANHOS_T20 = Object.freeze([
  { key: "min", label: "Minúsculo" },
  { key: "peq", label: "Pequeno" },
  { key: "med", label: "Médio" },
  { key: "gra", label: "Grande" },
  { key: "eno", label: "Enorme" },
  { key: "col", label: "Colossal" },
]);

const DESLOCAMENTOS_EXTRAS_MAP = Object.freeze([
  { key: "swim", label: "Natação" },
  { key: "climb", label: "Escalada" },
  { key: "fly", label: "Voo" },
  { key: "burrow", label: "Escavação" },
]);

function _extrairListaTraduzida(bloco, mapa) {
  const set = new Set();
  for (const raw of _toArray(bloco?.value)) {
    const k = _norm(raw);
    if (!k) continue;
    set.add(mapa[k] || _cap(raw));
  }
  for (const custom of String(bloco?.custom || "").split(/[,;]/)) {
    const limpo = custom.trim();
    if (limpo) set.add(limpo);
  }
  return Array.from(set);
}

/**
 * Resolve o valor efetivo de um deslocamento T20 (`walk`, `fly`, `swim`, `climb`, `burrow`),
 * priorizando `.value` (valor derivado já pós-ActiveEffects no tormenta20 v1.6.7)
 * e fazendo fallback para `base + bonus` ou número direto.
 *
 * @param {number | string | { value?: number, base?: number, bonus?: number | number[] } | null | undefined} entry
 * @param {number} [fallback=0]
 * @returns {number}
 */
export function resolverValorDeslocamentoT20(entry, fallback = 0) {
  const fb = Number.isFinite(Number(fallback)) ? Number(fallback) : 0;
  if (entry === null || entry === undefined || entry === "") return Math.max(0, fb);
  if (typeof entry === "number") return Number.isFinite(entry) ? Math.max(0, entry) : Math.max(0, fb);
  if (typeof entry === "string") {
    const n = Number(entry);
    return Number.isFinite(n) ? Math.max(0, n) : Math.max(0, fb);
  }
  if (typeof entry === "object") {
    if (entry.value !== undefined && entry.value !== null && entry.value !== "") {
      const val = Number(entry.value);
      if (Number.isFinite(val)) return Math.max(0, val);
    }
    const baseRaw =
      entry.base !== undefined && entry.base !== null && entry.base !== "" ? Number(entry.base) : fb;
    const base = Number.isFinite(baseRaw) ? baseRaw : fb;
    let bonus = 0;
    if (Array.isArray(entry.bonus)) {
      for (const b of entry.bonus) {
        const nb = Number(b);
        if (Number.isFinite(nb)) bonus += nb;
      }
    } else if (entry.bonus !== undefined && entry.bonus !== null && entry.bonus !== "") {
      const nb = Number(entry.bonus);
      if (Number.isFinite(nb)) bonus = nb;
    }
    return Math.max(0, base + bonus);
  }
  return Math.max(0, fb);
}

/**
 * Extrai proficiências, idiomas, rótulo de tamanho e deslocamentos extras da ficha T20.
 *
 * @param {Record<string, any> | null | undefined} sys `actor.system`
 * @returns {{
 *   profArmasLista: string[],
 *   profArmadurasLista: string[],
 *   idiomasLista: string[],
 *   tamanhoLabel: string,
 *   deslocamentosExtras: Array<{ key: string, label: string, valor: number }>,
 * }}
 */
export function extrairProficienciasEIdiomas(sys = {}) {
  const tracos = sys?.tracos || {};
  const profArmasLista = _extrairListaTraduzida(tracos.profArmas, NOMES_PROF_ARMAS);
  const profArmadurasLista = _extrairListaTraduzida(tracos.profArmaduras, NOMES_PROF_ARMADURAS);
  const idiomasLista = _extrairListaTraduzida(tracos.idiomas, NOMES_IDIOMAS);

  const tamKey = String(tracos.tamanho || "med").toLowerCase();
  const tamanhoLabel = TAMANHOS_T20.find((t) => t.key === tamKey)?.label || _cap(tamKey || "med");

  const mov = sys?.attributes?.movement || {};
  const deslocamentosExtras = [];
  for (const { key, label } of DESLOCAMENTOS_EXTRAS_MAP) {
    const valor = resolverValorDeslocamentoT20(mov?.[key], 0);
    if (Number.isFinite(valor) && valor > 0) {
      deslocamentosExtras.push({ key, label, valor });
    }
  }

  return {
    profArmasLista,
    profArmadurasLista,
    idiomasLista,
    tamanhoLabel,
    deslocamentosExtras,
  };
}
