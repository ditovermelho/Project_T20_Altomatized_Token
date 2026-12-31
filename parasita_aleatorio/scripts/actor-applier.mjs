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
import * as combatAutomations from "./t20-combat-automations.mjs";

export const FLAG_HISTORICO = "parasitaHistorico";
export const FLAG_ALMA_LIVRE = "almaLivreClasse";
export const FLAG_FAIXA_ETARIA = "faixaEtaria";
export const FLAG_ESCOLAS_MAGIA = "escolasMagia";
export const FLAG_LINHAGEM = "linhagemFeiticeiro";
export const FLAG_ORIGEM_ESCOLHA = "origemEscolha";

/**
 * Grava em um objeto de item de tipo `"poder"` a flag `flags["t20-extras"].origemEscolha`
 * indicando a fonte (`"raca"`, `"origem"`, `"complicacao"`, `"idade"`, `"regra_opcional"`,
 * `"divindade"`, `"classe_nv1"`, `"nivel"`) e o nível.
 */
export function marcarOrigemEscolhaPoder(itemObj, fonte, nivel = 1) {
  if (!itemObj || itemObj.type !== "poder") return itemObj;
  itemObj.flags = itemObj.flags || {};
  itemObj.flags[MODULE_ID] = {
    ...(itemObj.flags[MODULE_ID] || {}),
    [FLAG_ORIGEM_ESCOLHA]: {
      fonte: String(fonte || "outro"),
      nivel: Math.max(1, Number(nivel) || 1),
    },
  };
  return itemObj;
}

export const LABEL_TAMANHO_T20 = {
  min: "Minúsculo",
  peq: "Pequeno",
  med: "Médio",
  gra: "Grande",
  eno: "Enorme",
  col: "Colossal",
};

/**
 * Os 10 Familiares básicos de Arcanista (Tormenta20 Básico p. 38),
 * usados pelo Talento do Bando "Ex-Familiar" (Kobolds / Vampiro via Resquícios da Outra Vida).
 */
export const FAMILIARES_ARCANISTA = [
  {
    id: "coruja",
    nome: "Coruja",
    resumo: "Alcance de suas magias aumenta em um passo (curto → médio, médio → longo).",
    descricao:
      "A coruja aumenta a precisão de suas magias; o alcance de suas magias aumenta em um passo (de curto para médio, de médio para longo).",
    changes: [],
  },
  {
    id: "corvo",
    nome: "Corvo",
    resumo: "Pague 1 PM em Misticismo ou Vontade para rolar dois dados e usar o melhor.",
    descricao:
      "Quando faz um teste de Misticismo ou Vontade, você pode pagar 1 PM para rolar dois dados e usar o melhor resultado.",
    changes: [],
  },
  {
    id: "falcao",
    nome: "Falcão",
    resumo: "Você não pode ser surpreendido e nunca fica desprevenido.",
    descricao: "Você não pode ser surpreendido e nunca fica desprevenido.",
    changes: [],
  },
  {
    id: "gato",
    nome: "Gato",
    resumo: "Visão no escuro e +2 em Furtividade.",
    descricao: "Você recebe visão no escuro e +2 em Furtividade.",
    changes: [
      { key: "system.pericias.furt.bonus", type: "add", value: "2", phase: "initial", priority: 20 },
    ],
  },
  {
    id: "lagarto",
    nome: "Lagarto",
    resumo: "+2 em Reflexos.",
    descricao: "A sua familiaridade com o terreno torna você mais ágil; você recebe +2 em Reflexos.",
    changes: [
      { key: "system.pericias.refl.bonus", type: "add", value: "2", phase: "initial", priority: 20 },
    ],
  },
  {
    id: "morcego",
    nome: "Morcego",
    resumo: "Percepção às cegas em alcance curto.",
    descricao: "Você adquire percepção às cegas em alcance curto.",
    changes: [],
  },
  {
    id: "rato",
    nome: "Rato",
    resumo: "+2 em Fortitude.",
    descricao: "Você recebe +2 em Fortitude.",
    changes: [
      { key: "system.pericias.fort.bonus", type: "add", value: "2", phase: "initial", priority: 20 },
    ],
  },
  {
    id: "sapo",
    nome: "Sapo",
    resumo: "Soma seu atributo-chave de magias ao seu total de PV.",
    descricao: "Você soma seu atributo-chave ao seu total de pontos de vida.",
    changes: [],
  },
  {
    id: "serpente",
    nome: "Serpente",
    resumo: "+2 na CD para resistir às suas magias.",
    descricao: "Você recebe +2 na CD para resistir às suas magias.",
    changes: [
      { key: "system.attributes.cd", type: "add", value: "2", phase: "initial", priority: 20 },
    ],
  },
  {
    id: "tatu",
    nome: "Tatu",
    resumo: "+2 na Defesa.",
    descricao: "Você recebe +2 na Defesa.",
    changes: [
      { key: "system.attributes.defesa.bonus", type: "add", value: "2", phase: "initial", priority: 20 },
    ],
  },
];

const MAPA_TIPO_CRIATURA_NORMALIZADO = {
  hum: "hum",
  humanoide: "hum",
  mor: "mor",
  mortovivo: "mor",
  "morto vivo": "mor",
  "morto-vivo": "mor",
  con: "con",
  construto: "con",
  esp: "esp",
  espirito: "esp",
  mon: "mon",
  monstro: "mon",
  ani: "ani",
  animal: "ani",
};

const MAPA_RACA_PARA_TIPO_CRIATURA = {
  vampiro: "mor",
  osteon: "mor",
  soterrado: "mor",
  golem: "con",
  "golem (expandido)": "con",
  "golem desperto": "con",
  mashin: "con",
  silfide: "esp",
  aggelus: "esp",
  sulfure: "esp",
  suraggel: "esp",
  duende: "esp",
  eiradaan: "esp",
  satiro: "esp",
  kobolds: "mon",
  kobold: "mon",
  medusa: "mon",
  trog: "mon",
  "trog anao": "mon",
  centauro: "mon",
  ogro: "mon",
  harpia: "mon",
  naga: "mon",
  pteros: "mon",
  velocis: "mon",
  ceratops: "mon",
  kaijin: "mon",
};

const MAPA_TAMANHO_NORMALIZADO = {
  min: "min",
  minusculo: "min",
  peq: "peq",
  pequeno: "peq",
  med: "med",
  medio: "med",
  gra: "gra",
  grande: "gra",
  eno: "eno",
  enorme: "eno",
  col: "col",
  colossal: "col",
};

const MAPA_RACA_PARA_TAMANHO = {
  silfide: "min",
  goblin: "peq",
  hynne: "peq",
  "trog anao": "peq",
  nezumi: "peq",
  centauro: "gra",
  ogro: "gra",
  galokk: "gra",
  "meio-gigante": "gra",
  "meio gigante": "gra",
  ceratops: "gra",
};

export function normalizarCodigoTamanho(valor) {
  const norm = normalizarNome(valor);
  return MAPA_TAMANHO_NORMALIZADO[norm] || "";
}

export function normalizarCodigoTipoCriatura(valor) {
  const norm = normalizarNome(valor);
  return MAPA_TIPO_CRIATURA_NORMALIZADO[norm] || "";
}

/**
 * Resolve o código de tipo de criatura (`hum`, `mor`, `con`, `esp`, `mon`, `ani`)
 * para `actor.system.detalhes.tipo`, lendo primeiro `docRaca.system.tipo` e usando fallback canônico T20.
 */
export function resolverTipoCriaturaRaca(docRaca, nomeRaca = "") {
  const doDoc = normalizarCodigoTipoCriatura(docRaca?.system?.tipo || "");
  if (doDoc) return doDoc;
  const norm = normalizarNome(nomeRaca || docRaca?.name || "");
  if (!norm) return "hum";
  if (MAPA_RACA_PARA_TIPO_CRIATURA[norm]) return MAPA_RACA_PARA_TIPO_CRIATURA[norm];
  for (const [chave, tipo] of Object.entries(MAPA_RACA_PARA_TIPO_CRIATURA)) {
    if (norm.startsWith(`${chave} `)) return tipo;
  }
  return "hum";
}

/**
 * Resolve a categoria de tamanho (`min`, `peq`, `med`, `gra`, `eno`, `col`) da raça,
 * considerando `Resquícios da Outra Vida` (Vampiro), campos de `docRaca` e mapa canônico T20.
 */
export function resolverTamanhoRaca(docRaca, nomeRaca = "", selecao = {}) {
  const normRaca = normalizarNome(nomeRaca || docRaca?.name || "");
  if (
    normRaca === "vampiro" &&
    selecao?.vampiroResquiciosOrigem === "outra_raca" &&
    selecao?.vampiroRacaAnteriorNome
  ) {
    const tamAnt = resolverTamanhoRaca(selecao._docRacaAnterior || null, selecao.vampiroRacaAnteriorNome, {});
    if (tamAnt && tamAnt !== "med") return tamAnt;
  }

  const doDoc = normalizarCodigoTamanho(
    docRaca?.system?.tamanho || docRaca?.system?.tracos?.tamanho || ""
  );
  if (doDoc) return doDoc;

  if (MAPA_RACA_PARA_TAMANHO[normRaca]) return MAPA_RACA_PARA_TAMANHO[normRaca];
  for (const [chave, tam] of Object.entries(MAPA_RACA_PARA_TAMANHO)) {
    if (normRaca.startsWith(`${chave} `)) return tam;
  }
  return "med";
}

const RACAS_ATRIBUTOS_LIVRES_CANONICAS = Object.freeze({
  humano: Object.freeze({
    qtd: 3,
    bonus: 1,
    excluidos: Object.freeze([]),
    nota: "+1 em 3 atributos diferentes à sua escolha.",
  }),
  lefou: Object.freeze({
    qtd: 3,
    bonus: 1,
    excluidos: Object.freeze(["car"]),
    nota: "+1 em 3 atributos diferentes (exceto Carisma), Carisma -1.",
  }),
  osteon: Object.freeze({
    qtd: 3,
    bonus: 1,
    excluidos: Object.freeze(["con"]),
    nota: "+1 em 3 atributos diferentes (exceto Constituição), Constituição -1.",
  }),
  soterrado: Object.freeze({
    qtd: 3,
    bonus: 1,
    excluidos: Object.freeze(["con"]),
    nota: "+1 em 3 atributos diferentes (exceto Constituição), Constituição -1.",
  }),
  "meio-elfo": Object.freeze({
    qtd: 2,
    bonus: 1,
    excluidos: Object.freeze(["int"]),
    nota: "Inteligência +1 (fixo) e +1 em 2 outros atributos diferentes (exceto Inteligência).",
  }),
  "meio elfo": Object.freeze({
    qtd: 2,
    bonus: 1,
    excluidos: Object.freeze(["int"]),
    nota: "Inteligência +1 (fixo) e +1 em 2 outros atributos diferentes (exceto Inteligência).",
  }),
  kallyanach: Object.freeze({
    qtd: 2,
    bonus: 1,
    excluidos: Object.freeze([]),
    nota: "+1 em 2 atributos diferentes à sua escolha.",
  }),
  vampiro: Object.freeze({
    qtd: 2,
    bonus: 1,
    excluidos: Object.freeze([]),
    nota: "+1 em 2 atributos diferentes à sua escolha.",
  }),
});

const RACAS_SELETOR_ATRIBUTO_PROPRIO = new Set([
  "golem",
  "golem (expandido)",
  "golem desperto",
  "mashin",
  "duende",
]);

/**
 * Detecta se a raça possui atributos livres à escolha do jogador (ex.: Humano, Lefou, Osteon,
 * Meio-Elfo, Kallyanach, Vampiro ou qualquer raça cujo `docRaca.system.atributosDinamicos`
 * ou `docRaca.system.atributos` declare escolhas dinâmicas/`any`/`livres`).
 * Não duplica raças com seletores próprios (Golem/Mashin e Duende).
 *
 * @param {string} racaNome
 * @param {Record<string, any> | null} [docRaca=null]
 * @returns {{ qtd: number, bonus: number, excluidos: string[], nota: string } | null}
 */
export function detectarAtributosLivresRaca(racaNome, docRaca = null) {
  const norm = normalizarNome(racaNome || docRaca?.name || "");
  if (norm && RACAS_SELETOR_ATRIBUTO_PROPRIO.has(norm)) {
    return null;
  }

  const canon = norm ? RACAS_ATRIBUTOS_LIVRES_CANONICAS[norm] || null : null;
  const atrDoc = docRaca?.system?.atributos || null;
  const todasChaves = ATRIBUTOS_CHAVES.map((a) => a.key);
  const setTodasChaves = new Set(todasChaves);

  // 1. Inspeção oficial do tormenta20 v1.6.7: `docRaca.system.atributosDinamicos`
  const din = docRaca?.system?.atributosDinamicos || null;
  const rawDinVal = din?.value;
  const permitidosDin = (
    rawDinVal instanceof Set ? Array.from(rawDinVal) : Array.isArray(rawDinVal) ? rawDinVal : []
  )
    .map((k) => String(k || "").toLowerCase().trim())
    .filter((k) => setTodasChaves.has(k));

  if (permitidosDin.length > 0) {
    const descDin = String(din?.description || "").trim();
    const matchQtdDesc = descDin.match(/\b(\d+)\s+atributo/i);
    const qtdExplicita = Number(din?.qtd ?? din?.count ?? atrDoc?.any ?? atrDoc?.livres ?? atrDoc?.escolha ?? 0);
    const qtd =
      Number.isFinite(qtdExplicita) && qtdExplicita > 0
        ? Math.trunc(qtdExplicita)
        : canon?.qtd || (matchQtdDesc ? Number(matchQtdDesc[1]) : Math.min(3, permitidosDin.length));
    const bonus = Number(din?.bonus ?? atrDoc?.bonus ?? canon?.bonus ?? 1) || 1;
    const setPermitidos = new Set(permitidosDin);
    const excluidos = todasChaves.filter((k) => !setPermitidos.has(k));
    const nota =
      descDin ||
      canon?.nota ||
      `+${bonus} em ${qtd} atributo(s) diferente(s) à sua escolha` +
        (excluidos.length ? ` (exceto ${excluidos.map((k) => k.toUpperCase()).join(", ")})` : "") +
        ".";
    return {
      qtd,
      bonus,
      excluidos,
      nota,
    };
  }

  // 2. Fallback para documentos que declaram `system.atributos.any` / `livres` / `escolha`
  const qtdDoc = Number(atrDoc?.any ?? atrDoc?.livres ?? atrDoc?.escolha ?? 0);

  if (Number.isFinite(qtdDoc) && qtdDoc > 0) {
    const bonusDoc = Number(atrDoc?.bonus ?? canon?.bonus ?? 1) || 1;
    let excluidos = canon ? [...canon.excluidos] : [];
    if (!canon && atrDoc && typeof atrDoc === "object") {
      excluidos = todasChaves.filter((k) => Number(atrDoc[k] ?? 0) < 0);
    }
    const nota =
      canon?.nota ||
      `+${bonusDoc} em ${Math.trunc(qtdDoc)} atributo(s) diferente(s) à sua escolha` +
        (excluidos.length ? ` (exceto ${excluidos.map((k) => k.toUpperCase()).join(", ")})` : "") +
        ".";
    return {
      qtd: Math.trunc(qtdDoc),
      bonus: bonusDoc,
      excluidos,
      nota,
    };
  }

  if (canon) {
    return {
      qtd: canon.qtd,
      bonus: canon.bonus,
      excluidos: [...canon.excluidos],
      nota: canon.nota,
    };
  }

  return null;
}

/**
 * Prepara um clone puro do item de raça (`docRaca.toObject()`) para criação via Parasita:
 *  - Preenche `system.atributos` com os bônus escolhidos pelo jogador;
 *  - Zera `system.atributosDinamicos = { value: [], description: "" }` (desativando o gatilho
 *    `this.system.atributosDinamicos.value.size > 0` de `_onCreateOwnedRace` do tormenta20 v1.6.7);
 *  - Remove chaves auxiliares (`any`/`livres`) e grants de atributo duplicados.
 *
 * @param {Record<string, any>} racaObj
 * @param {string[] | Record<string, number>} [atributosEscolhidos=[]]
 * @param {{ bonus?: number }} [opcoes]
 * @returns {Record<string, any>}
 */
export function prepararCloneRacaParaParasita(racaObj, atributosEscolhidos = [], { bonus = 1 } = {}) {
  if (!racaObj || typeof racaObj !== "object") return racaObj;
  const clone = JSON.parse(JSON.stringify(racaObj));
  const chavesValidas = new Set(ATRIBUTOS_CHAVES.map((a) => a.key));
  const bonusNum = Number(bonus) || 1;

  clone.system = clone.system || {};
  clone.system.atributos = { ...(clone.system.atributos || {}) };

  if (Array.isArray(atributosEscolhidos)) {
    for (const atrKey of atributosEscolhidos) {
      const k = String(atrKey || "").toLowerCase().trim();
      if (chavesValidas.has(k)) {
        clone.system.atributos[k] = Number(clone.system.atributos[k] ?? 0) + bonusNum;
      }
    }
  } else if (atributosEscolhidos && typeof atributosEscolhidos === "object") {
    for (const [atrKey, delta] of Object.entries(atributosEscolhidos)) {
      const k = String(atrKey || "").toLowerCase().trim();
      if (chavesValidas.has(k)) {
        clone.system.atributos[k] = Number(clone.system.atributos[k] ?? 0) + Number(delta || 0);
      }
    }
  }

  delete clone.system.atributos.any;
  delete clone.system.atributos.livres;
  clone.system.atributosDinamicos = { value: [], description: "" };

  if (Array.isArray(clone.system.grants)) {
    clone.system.grants = clone.system.grants.filter(
      (g) => !["attribute", "atributos", "ability"].includes(normalizarNome(g?.type || ""))
    );
  }

  return clone;
}

/**
 * Executa `fn()` suprimindo EXCLUSIVAMENTE o diálogo nativo "Atributos Dinâmicos" aberto pelo
 * `_onCreateOwnedRace` do `tormenta20` v1.6.7 (inclusive quando `tormenta20.openRaces === true`).
 * Qualquer outro `DialogV2.wait` passa normalmente, e o método original é sempre restaurado no `finally`.
 *
 * @template T
 * @param {() => Promise<T> | T} fn
 * @returns {Promise<T>}
 */
export async function executarSemDialogoAtributosDinamicos(fn) {
  const dialogApi = globalThis.foundry?.applications?.api?.DialogV2;
  const waitOriginal = typeof dialogApi?.wait === "function" ? dialogApi.wait : null;
  if (!waitOriginal) {
    return await fn();
  }

  dialogApi.wait = function parasitaGuardAtributosDinamicos(opts, ...rest) {
    const titulo = normalizarNome(opts?.window?.title || opts?.title || "");
    if (titulo === "atributos dinamicos") {
      return Promise.resolve(null);
    }
    return waitOriginal.call(this, opts, ...rest);
  };

  try {
    return await fn();
  } finally {
    dialogApi.wait = waitOriginal;
  }
}

/**
 * Calcula os modificadores raciais finais (`system.atributos.<k>.racial`) sem apagar bônus
 * legítimos de `docRaca.system.atributos` nem dobrar valores já aplicados via hook do sistema.
 */
export function resolverAtributosRaciais(docRaca, selecao = {}, actor = null) {
  const resultado = { for: 0, des: 0, con: 0, int: 0, sab: 0, car: 0 };
  const atrDoc = docRaca?.system?.atributos || {};
  let docTemMod = false;

  for (const { key } of ATRIBUTOS_CHAVES) {
    const val = Number(atrDoc?.[key] ?? 0);
    if (Number.isFinite(val) && val !== 0) {
      resultado[key] = val;
      docTemMod = true;
    }
  }

  // Se o item de raça não declarou atributos fixos, preserva eventual racial já aplicado via hook/AE
  if (!docTemMod && actor?.system?.atributos) {
    for (const { key } of ATRIBUTOS_CHAVES) {
      const valAtor = Number(actor.system.atributos?.[key]?.racial ?? 0);
      if (Number.isFinite(valAtor) && valAtor !== 0) {
        resultado[key] = valAtor;
      }
    }
  }

  // Escolhas livres de atributos raciais (ex.: Raças Abertas, +1 em 3 atributos)
  const escolhidos = selecao?.racaAtributosEscolhidos;
  if (Array.isArray(escolhidos)) {
    for (const atrKey of escolhidos) {
      if (atrKey in resultado) resultado[atrKey] += 1;
    }
  } else if (escolhidos && typeof escolhidos === "object") {
    for (const [atrKey, delta] of Object.entries(escolhidos)) {
      if (atrKey in resultado) resultado[atrKey] += Number(delta || 0);
    }
  }

  // Chassi Mashin (+1 em 2 atributos à escolha)
  if (Array.isArray(selecao?.mashinAtributos) && selecao.mashinAtributos.length) {
    for (const atrKey of selecao.mashinAtributos.slice(0, 2)) {
      if (atrKey in resultado) resultado[atrKey] += 1;
    }
  }

  // Duende — Dons (+1 em 2 atributos à escolha)
  const duendeDons = selecao?.duendeDons || selecao?.duendeDonsAtributos;
  if (Array.isArray(duendeDons) && duendeDons.length) {
    for (const atrKey of duendeDons.slice(0, 2)) {
      if (atrKey in resultado) resultado[atrKey] += 1;
    }
  }

  return resultado;
}

/**
 * Filtra itens não-empilháveis que já existem em `actor.items` (por nome normalizado)
 * ou que estão duplicados dentro da própria fila `itensParaCriar`.
 */
export function filtrarDuplicatasItensParaCriar(actor, itensParaCriar = []) {
  const existentesNaoEmpilhaveis = new Set();
  for (const it of Array.from(actor?.items || [])) {
    if (!TIPOS_EMPILHAVEIS.has(it?.type)) {
      const n = normalizarNome(it?.name);
      if (n) existentesNaoEmpilhaveis.add(n);
    }
  }

  const vistosNaFila = new Set();
  const filtrados = [];
  for (const itemObj of itensParaCriar) {
    if (!itemObj) continue;
    if (TIPOS_EMPILHAVEIS.has(itemObj.type)) {
      filtrados.push(itemObj);
      continue;
    }
    const norm = normalizarNome(itemObj.name);
    if (!norm) continue;
    if (existentesNaoEmpilhaveis.has(norm) || vistosNaFila.has(norm)) {
      continue;
    }
    vistosNaFila.add(norm);
    filtrados.push(itemObj);
  }
  return filtrados;
}

/**
 * Constrói o item embutido de poder (com ActiveEffect v14 quando aplicável) para o
 * Talento do Bando "Ex-Familiar" (10 familiares básicos de Arcanista — T20 Básico p. 38).
 */
export function criarItemExFamiliar(familiarIdOuNome) {
  const alvo = normalizarNome(familiarIdOuNome);
  const fam = FAMILIARES_ARCANISTA.find(
    (f) => f.id === alvo || normalizarNome(f.nome) === alvo
  );
  if (!fam) return null;

  const effects =
    Array.isArray(fam.changes) && fam.changes.length
      ? [
          {
            name: `Ex-Familiar (${fam.nome})`,
            type: "base",
            img: "icons/creatures/mammals/cat-hissing-shadow.webp",
            disabled: false,
            transfer: true,
            system: {
              changes: fam.changes.map((c) => ({ ...c })),
            },
            flags: {
              [MODULE_ID]: { exFamiliarId: fam.id },
            },
          },
        ]
      : [];

  return {
    name: `Ex-Familiar: ${fam.nome}`,
    type: "poder",
    img: "icons/creatures/mammals/cat-hissing-shadow.webp",
    system: {
      tipo: "raca",
      subtipo: "Talentos do Bando",
      description: {
        value: `<p><strong>Ex-Familiar (${fam.nome})</strong> — ${fam.descricao}</p>`,
      },
    },
    effects,
    flags: {
      [MODULE_ID]: { exFamiliarId: fam.id },
    },
  };
}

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
    periciasPorOrigem: {
      classe: [],
      origem: [],
      raca: [],
      inteligencia: [],
    },
    atributosRaciaisEscolhidos: [],
    mashinAtributos: [],
    duendeDons: [],
    subidas: [],
    camposDetalhes: {},
    tamanhoAnterior: null,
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
  const porOrigemExistente = existente.periciasPorOrigem || {};
  return {
    ...base,
    ...existente,
    itensCriadosIds: [...(existente.itensCriadosIds || [])],
    itensEmpilhados: { ...(existente.itensEmpilhados || {}) },
    niveisIncrementados: { ...(existente.niveisIncrementados || {}) },
    periciasMarcadas: [...(existente.periciasMarcadas || [])],
    periciasPorOrigem: {
      classe: [...(porOrigemExistente.classe || [])],
      origem: [...(porOrigemExistente.origem || [])],
      raca: [...(porOrigemExistente.raca || [])],
      inteligencia: [...(porOrigemExistente.inteligencia || [])],
    },
    atributosRaciaisEscolhidos: [...(existente.atributosRaciaisEscolhidos || [])],
    mashinAtributos: [...(existente.mashinAtributos || [])],
    duendeDons: [...(existente.duendeDons || [])],
    subidas: Array.isArray(existente.subidas) ? existente.subidas.map((s) => ({ ...s })) : [],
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

function _registrarPericiaMarcada(actor, hist, sigla, updates, origem = null) {
  if (!MAPA_SIGLA_PARA_NOME[sigla]) return;
  const jaTreinada = Boolean(actor.system?.pericias?.[sigla]?.treinado);
  if (!jaTreinada && !hist.periciasMarcadas.includes(sigla)) {
    hist.periciasMarcadas.push(sigla);
  }
  if (origem && hist.periciasPorOrigem && Array.isArray(hist.periciasPorOrigem[origem])) {
    if (!hist.periciasPorOrigem[origem].includes(sigla)) {
      hist.periciasPorOrigem[origem].push(sigla);
    }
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
/**
 * Verifica se a lista de proficiências de armaduras permite receber o Escudo Leve no equipamento inicial (T20 p. 139).
 * Função pura exportada para testes unitários.
 */
export function podeReceberEscudoInicial(profArmaduras = []) {
  const lista = Array.isArray(profArmaduras) ? profArmaduras : Array.from(profArmaduras || []);
  return lista.some((p) => {
    const n = normalizarNome(p);
    return n === "escudos" || n === "escudo";
  });
}

/**
 * Aplica modificações de material especial da Origem em um objeto de Item (ex.: Lenhador de Tollon -> Madeira Tollon).
 * Função pura exportada para testes unitários.
 */
export function aplicarMaterialOrigemNoItem(itemObj, materialEspecial) {
  if (!itemObj || !materialEspecial) return itemObj;
  const copia = JSON.parse(JSON.stringify(itemObj));
  if (materialEspecial === "madeira_tollon") {
    copia.system = copia.system || {};
    copia.system.upgrades = { ...(copia.system.upgrades || {}), material: "madeira_tollon" };
    copia.flags = copia.flags || {};
    copia.flags[MODULE_ID] = { ...(copia.flags[MODULE_ID] || {}), materialOrigem: "Madeira Tollon" };
    if (!/madeira\s+tollon/i.test(String(copia.name || ""))) {
      copia.name = `${copia.name} (Madeira Tollon)`;
    }
  }
  return copia;
}

export async function aplicarCriacaoNivel1(actor, selecao) {
  // Se a ficha já possui alterações anteriores do Parasita, limpa antes de aplicar a nova criação Nv 1
  const histAnterior = typeof actor.getFlag === "function" ? actor.getFlag(MODULE_ID, FLAG_HISTORICO) : null;
  if (histAnterior) {
    await limparAlteracoesParasita(actor, { silencioso: true });
  }

  // Se ainda existir raça ou classe pré-existente na ficha e estamos aplicando nova raça/classe no Nv 1,
  // remove a raça/classe antiga ANTES de aplicar a nova (e zera bônus raciais da raça antiga)
  const removerAntigosIds = [];
  let removeuRacaAntiga = false;
  if (selecao.racaUuid) {
    for (const it of actor.items.filter((i) => i.type === "race")) {
      removerAntigosIds.push(it.id);
      removeuRacaAntiga = true;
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
  if (removeuRacaAntiga) {
    const limparRacialAntigo = {};
    for (const { key } of ATRIBUTOS_CHAVES) {
      limparRacialAntigo[`system.atributos.${key}.racial`] = 0;
    }
    await actor.update(limparRacialAntigo);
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

    const poderesIdadeUuids = [
      ...(selecao.poderExtraIdadeUuid ? [selecao.poderExtraIdadeUuid] : []),
      ...(Array.isArray(selecao.poderesExtraIdadeUuids) ? selecao.poderesExtraIdadeUuids : []),
    ];
    for (const pIdadeUuid of poderesIdadeUuids) {
      if (!pIdadeUuid) continue;
      const docPodIdade = await fromUuid(pIdadeUuid);
      if (docPodIdade) {
        _registrarItemSeguro(
          actor,
          marcarOrigemEscolhaPoder(docPodIdade.toObject(), "idade", 1),
          itensParaCriar,
          incrementosQtd
        );
        resumoLinhas.push(`<strong>Poder Extra (${faixaEtaria.nome}):</strong> ${docPodIdade.name}`);
      }
    }
  }

  // 1. Raça + Raças Especiais (Chassi/Fonte/Tamanho, Mashin, Bênçãos, Talentos, Duende, Vampiro) + Magias Raciais
  if (selecao.racaUuid) {
    const docRaca = await fromUuid(selecao.racaUuid);
    if (docRaca) {
      const escolhidosLivre = Array.isArray(selecao?.racaAtributosEscolhidos)
        ? selecao.racaAtributosEscolhidos
        : selecao?.racaAtributosEscolhidos && typeof selecao.racaAtributosEscolhidos === "object"
          ? Object.entries(selecao.racaAtributosEscolhidos)
              .filter(([, v]) => Number(v || 0) !== 0)
              .map(([k]) => k)
          : [];
      const mashinAtr = Array.isArray(selecao?.mashinAtributos) ? selecao.mashinAtributos.slice(0, 2) : [];
      const duendeAtrRaw = selecao?.duendeDons || selecao?.duendeDonsAtributos;
      const duendeAtr = Array.isArray(duendeAtrRaw) ? duendeAtrRaw.slice(0, 2) : [];

      // Resolve atributos raciais antes de criar o item (evita dobrar caso o clone preencha system.atributos)
      const atrRaciais = resolverAtributosRaciais(docRaca, selecao, actor);

      // Cria o item de raça PRIMEIRO (isolado do lote itensParaCriar) para que hooks onCreate
      // do sistema tormenta20 rodem antes de verificarmos poderes já existentes na ficha.
      // Preenche os atributos escolhidos no clone, zera `atributosDinamicos` e suprime o popup
      // nativo "Atributos Dinâmicos" (inclusive quando `tormenta20.openRaces === true`).
      if (!_jaPossuiItem(actor, docRaca.name, "race")) {
        const cfgLivres = detectarAtributosLivresRaca(docRaca.name, docRaca);
        const bonusEscolha = Number(cfgLivres?.bonus ?? 1) || 1;
        const temEscolhaAtributo = escolhidosLivre.length > 0;
        const racaObj = temEscolhaAtributo
          ? prepararCloneRacaParaParasita(docRaca.toObject(), escolhidosLivre, { bonus: bonusEscolha })
          : docRaca.toObject();
        const racaCriada = await executarSemDialogoAtributosDinamicos(() =>
          actor.createEmbeddedDocuments("Item", [racaObj])
        );
        for (const c of racaCriada || []) {
          if (c?.id && !hist.itensCriadosIds.includes(c.id)) {
            hist.itensCriadosIds.push(c.id);
          }
        }
      }

      const resumoAtrRaciais = [];
      for (const { key, sigla } of ATRIBUTOS_CHAVES) {
        const val = Number(atrRaciais[key] ?? 0);
        updates[`system.atributos.${key}.racial`] = val;
        if (val !== 0) {
          resumoAtrRaciais.push(`${sigla} ${val > 0 ? `+${val}` : val}`);
        }
      }

      // Registra no histórico quais atributos raciais foram escolhidos pelo jogador
      hist.atributosRaciaisEscolhidos = Array.from(new Set([...escolhidosLivre, ...mashinAtr, ...duendeAtr]));
      if (mashinAtr.length) hist.mashinAtributos = [...mashinAtr];
      if (duendeAtr.length) hist.duendeDons = [...duendeAtr];

      _registrarCampoDetalhe(actor, hist, "raca", docRaca.name, updates);
      const tipoCriatura = resolverTipoCriaturaRaca(docRaca, docRaca.name);
      _registrarCampoDetalhe(actor, hist, "tipo", tipoCriatura, updates);

      // Para Vampiro com Resquícios da Outra Vida, resolve o documento da raça anterior (se houver)
      let docRacaAnterior = null;
      if (
        normalizarNome(docRaca.name) === "vampiro" &&
        selecao.vampiroResquiciosOrigem === "outra_raca" &&
        selecao.vampiroRacaAnteriorUuid
      ) {
        docRacaAnterior = await fromUuid(selecao.vampiroRacaAnteriorUuid).catch(() => null);
      }

      const tamanhoRaca = resolverTamanhoRaca(docRaca, docRaca.name, {
        ...selecao,
        vampiroRacaAnteriorNome: selecao.vampiroRacaAnteriorNome || docRacaAnterior?.name || "",
        _docRacaAnterior: docRacaAnterior,
      });
      const tamanhoExplicitamenteDiferente =
        tamanhoRaca !== "med" ||
        Boolean(docRaca.system?.tamanho || docRaca.system?.tracos?.tamanho);
      if (tamanhoExplicitamenteDiferente) {
        if (hist.tamanhoAnterior === null) {
          hist.tamanhoAnterior = actor.system?.tracos?.tamanho ?? "med";
        }
        updates["system.tracos.tamanho"] = tamanhoRaca;
      }

      resumoLinhas.push(
        `<strong>Raça:</strong> ${docRaca.name}` +
          (resumoAtrRaciais.length ? ` (${resumoAtrRaciais.join(", ")})` : "") +
          (tamanhoRaca !== "med" ? ` · Tamanho: ${LABEL_TAMANHO_T20[tamanhoRaca] || tamanhoRaca}` : "")
      );

      racaEsp = buscarRacaEspecial(catalogos, docRaca.name);
      if (racaEsp) {
        // Poderes automáticos da raça especial (pula automaticamente o que o hook onCreate já criou!)
        const autoPoderes = resolverPoderesAutomaticosRaca(racaEsp, indices.poderes || []);
        for (const pEntry of autoPoderes) {
          if (_jaPossuiItem(actor, pEntry.name)) continue;
          const docAuto = await fromUuid(pEntry.uuid);
          if (docAuto) {
            _registrarItemSeguro(
              actor,
              marcarOrigemEscolhaPoder(docAuto.toObject(), "raca", 1),
              itensParaCriar,
              incrementosQtd
            );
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
              const status = _registrarItemSeguro(
                actor,
                marcarOrigemEscolhaPoder(docSub.toObject(), "raca", 1),
                itensParaCriar,
                incrementosQtd
              );
              if (status === "criado") nomesSub.push(docSub.name);
            }
          }
          if (nomesSub.length) {
            resumoLinhas.push(`<strong>Opções Raciais (${docRaca.name}):</strong> ${nomesSub.join(", ")}`);
          }

          // Regras especiais do Chassi Mashin (atributos já somados via resolverAtributosRaciais)
          if (Array.isArray(selecao.mashinAtributos) && selecao.mashinAtributos.length) {
            resumoLinhas.push(
              `<strong>Chassi Mashin (Atributos):</strong> +1 em ${selecao.mashinAtributos.slice(0, 2).map((k) => k.toUpperCase()).join(", ")}`
            );
          }
          for (const sigla of selecao.mashinPericias || []) {
            _registrarPericiaMarcada(actor, hist, sigla, updates, "raca");
          }
          if (selecao.mashinTrocarPorMaravilha && selecao.mashinMaravilhaUuid) {
            const docMar = await fromUuid(selecao.mashinMaravilhaUuid);
            if (docMar) {
              _registrarItemSeguro(
                actor,
                marcarOrigemEscolhaPoder(docMar.toObject(), "raca", 1),
                itensParaCriar,
                incrementosQtd
              );
              resumoLinhas.push(`<strong>Chassi Mashin (Maravilha Mecânica):</strong> ${docMar.name}`);
            }
          }
        }

        // Vampiro — Resquícios da Outra Vida (Outra Raça: 1 habilidade racial + tamanho ≠ Médio)
        if (
          racaEsp.resquicios_outra_vida &&
          selecao.vampiroResquiciosOrigem === "outra_raca"
        ) {
          const nomeRacaAnt = selecao.vampiroRacaAnteriorNome || docRacaAnterior?.name || "";
          let nomeHabAnt = "";
          if (
            selecao.vampiroHabilidadeAnteriorUuid &&
            !String(selecao.vampiroHabilidadeAnteriorUuid).startsWith("virtual:")
          ) {
            const docHabAnt = await fromUuid(selecao.vampiroHabilidadeAnteriorUuid).catch(() => null);
            if (docHabAnt) {
              _registrarItemSeguro(
                actor,
                marcarOrigemEscolhaPoder(docHabAnt.toObject(), "raca", 1),
                itensParaCriar,
                incrementosQtd
              );
              nomeHabAnt = docHabAnt.name;
            }
          } else if (selecao.vampiroHabilidadeAnteriorUuid === "virtual:talentos_bando") {
            nomeHabAnt = "Talentos do Bando";
          }
          if (nomeRacaAnt || nomeHabAnt) {
            resumoLinhas.push(
              `<strong>Resquícios da Outra Vida:</strong> ${nomeRacaAnt || "Outra Raça"}` +
                (nomeHabAnt ? ` · Habilidade: ${nomeHabAnt}` : "") +
                (tamanhoRaca !== "med" ? ` · Tamanho: ${LABEL_TAMANHO_T20[tamanhoRaca] || tamanhoRaca}` : "")
            );
          }
        }

        // Cadeia Talentos do Bando -> Diferentão (1 Poder de Classe) e Ex-Familiar (1 Familiar de Arcanista)
        if (selecao.talentosBandoDiferentaoPoderUuid) {
          const docDif = await fromUuid(selecao.talentosBandoDiferentaoPoderUuid).catch(() => null);
          if (docDif) {
            _registrarItemSeguro(
              actor,
              marcarOrigemEscolhaPoder(docDif.toObject(), "raca", 1),
              itensParaCriar,
              incrementosQtd
            );
            resumoLinhas.push(`<strong>Talentos do Bando — Diferentão (Poder de Classe):</strong> ${docDif.name}`);
          }
        }
        if (selecao.talentosBandoExFamiliarId) {
          const itemFam = criarItemExFamiliar(selecao.talentosBandoExFamiliarId);
          if (itemFam) {
            _registrarItemSeguro(
              actor,
              marcarOrigemEscolhaPoder(itemFam, "raca", 1),
              itensParaCriar,
              incrementosQtd
            );
            const famMeta = FAMILIARES_ARCANISTA.find(
              (f) => f.id === normalizarNome(selecao.talentosBandoExFamiliarId) ||
                normalizarNome(f.nome) === normalizarNome(selecao.talentosBandoExFamiliarId)
            );
            resumoLinhas.push(
              `<strong>Talentos do Bando — Ex-Familiar:</strong> ${famMeta?.nome || itemFam.name}` +
                (famMeta?.resumo ? ` (${famMeta.resumo})` : "")
            );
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
          _registrarPericiaMarcada(actor, hist, sigla, updates, "raca");
        }
        resumoLinhas.push(
          `<strong>Perícias Raciais:</strong> ${selecao.racaPericiasLivres.map((s) => MAPA_SIGLA_PARA_NOME[s] || s).join(", ")}`
        );
      }
      if (selecao.racaPoderLivreUuid) {
        const docPodRaca = await fromUuid(selecao.racaPoderLivreUuid);
        if (docPodRaca) {
          _registrarItemSeguro(
            actor,
            marcarOrigemEscolhaPoder(docPodRaca.toObject(), "raca", 1),
            itensParaCriar,
            incrementosQtd
          );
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
        _registrarItemSeguro(
          actor,
          marcarOrigemEscolhaPoder(docProp.toObject(), "origem", 1),
          itensParaCriar,
          incrementosQtd
        );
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
        _registrarPericiaMarcada(actor, hist, sigla, updates, "origem");
      }

      const poderesOrigem =
        origemCat.escolhas_beneficio === 1
          ? [origemCat.poder_unico || origemCat.nome]
          : selecao.poderesOrigem || [];

      for (const podNome of poderesOrigem) {
        if (!podNome || /a sua escolha/i.test(podNome)) continue;
        const docPod = await buscarDocumentoPorNome(podNome, ["poderes"]);
        if (docPod) {
          _registrarItemSeguro(
            actor,
            marcarOrigemEscolhaPoder(docPod.toObject(), "origem", 1),
            itensParaCriar,
            incrementosQtd
          );
        } else {
          pendentesBusca.push(`Poder de origem: ${podNome}`);
        }
      }

      // Duplo Feérico: concede 1 habilidade obrigatória de 1º nível de outra classe
      if (normalizarNome(origemCat.nome) === "duplo feerico" && selecao.duploFeericoHabilidadeNome) {
        const docHabDf = await buscarDocumentoPorNome(selecao.duploFeericoHabilidadeNome, ["poderes"]);
        if (docHabDf) {
          _registrarItemSeguro(
            actor,
            marcarOrigemEscolhaPoder(docHabDf.toObject(), "origem", 1),
            itensParaCriar,
            incrementosQtd
          );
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
          _registrarItemSeguro(
            actor,
            marcarOrigemEscolhaPoder(docPodLivre.toObject(), "origem", 1),
            itensParaCriar,
            incrementosQtd
          );
        }
      }

      // Arma / Item escolhido na origem (ex.: Gladiador, Lenhador de Tollon, Carcereiro, Bori Enredado, etc.)
      const uuidItemOrigem = selecao.armaOrigemUuid || selecao.itemOrigemUuid;
      if (uuidItemOrigem) {
        const docItemOr = await fromUuid(uuidItemOrigem);
        if (docItemOr) {
          const ehMadeiraTollon =
            selecao.itemOrigemMaterial === "madeira_tollon" ||
            /madeira\s+tollon/i.test(String(origemCat.itens_texto || "")) ||
            normalizarNome(origemCat.nome) === "lenhador de tollon";
          const objItemOr = ehMadeiraTollon
            ? aplicarMaterialOrigemNoItem(docItemOr.toObject(), "madeira_tollon")
            : docItemOr.toObject();
          _registrarItemSeguro(actor, objItemOr, itensParaCriar, incrementosQtd);
        }
      }

      if (selecao.adicionarItensOrigem) {
        for (const itemNome of origemCat.itens || []) {
          if (
            !itemNome ||
            /arma\s+(simples|marcial|ex[óo]tica|de\s+fogo|de\s+corte)/i.test(itemNome) ||
            /madeira\s+tollon|a sua escolha|at[eé]\s*t\$/i.test(itemNome)
          ) {
            continue;
          }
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
      _registrarItemSeguro(
        actor,
        marcarOrigemEscolhaPoder(docComp.toObject(), "complicacao", 1),
        itensParaCriar,
        incrementosQtd
      );
      resumoLinhas.push(`<strong>Complicação:</strong> ${docComp.name}`);
    }
  }
  if (selecao.poderExtraComplicacaoUuid) {
    const docPodComp = await fromUuid(selecao.poderExtraComplicacaoUuid);
    if (docPodComp) {
      _registrarItemSeguro(
        actor,
        marcarOrigemEscolhaPoder(docPodComp.toObject(), "complicacao", 1),
        itensParaCriar,
        incrementosQtd
      );
      resumoLinhas.push(`<strong>Poder Geral Extra (Complicação):</strong> ${docPodComp.name}`);
    }
  }
  if (selecao.objetivoHeroicoUuid) {
    const docObj = await fromUuid(selecao.objetivoHeroicoUuid);
    if (docObj) {
      _registrarItemSeguro(
        actor,
        marcarOrigemEscolhaPoder(docObj.toObject(), "regra_opcional", 1),
        itensParaCriar,
        incrementosQtd
      );
      resumoLinhas.push(`<strong>Objetivo Heroico:</strong> ${docObj.name}`);
    }
  }
  if (selecao.papelGrupoUuid) {
    const docPap = await fromUuid(selecao.papelGrupoUuid);
    if (docPap) {
      _registrarItemSeguro(
        actor,
        marcarOrigemEscolhaPoder(docPap.toObject(), "regra_opcional", 1),
        itensParaCriar,
        incrementosQtd
      );
      resumoLinhas.push(`<strong>Papel no Grupo:</strong> ${docPap.name}`);
    }
  }

  // 3. Classe Inicial + Perícias Obrigatórias/OU/Opcionais + Proficiências + Habilidades Nível 1
  let classeProfArmaduras = [];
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
      const siglasClasse = new Set([
        ...(selecao.marcarPericiasObrigatorias ? perInfo.obrigatorias : []),
        ...Object.values(selecao.escolhasOu || {}),
        ...(selecao.periciasOpcionais || []),
      ]);
      const siglasInt = new Set(selecao.periciasInteligencia || []);
      for (const sigla of siglasClasse) {
        _registrarPericiaMarcada(actor, hist, sigla, updates, "classe");
      }
      for (const sigla of siglasInt) {
        _registrarPericiaMarcada(actor, hist, sigla, updates, "inteligencia");
      }
      const todasSiglas = new Set([...siglasClasse, ...siglasInt]);

      const classeCat = buscarClasseNoCatalogo(catalogos, docClasse.name);
      if (classeCat) {
        classeProfArmaduras = classeCat.proficiencias?.armaduras || [];
      }
      if (classeCat && !jaTemClasse) {
        _mesclarProficiencias(actor, classeCat.proficiencias, updates, hist);
      }
      const { adicionados, naoEncontrados } = await _coletarHabilidadesObrigatoriasNivel(actor, classeCat, 1);
      for (const habObj of adicionados) {
        _registrarItemSeguro(
          actor,
          marcarOrigemEscolhaPoder(habObj, "classe_nv1", 1),
          itensParaCriar,
          incrementosQtd
        );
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
          _registrarItemSeguro(
            actor,
            marcarOrigemEscolhaPoder(docEsc.toObject(), "classe_nv1", 1),
            itensParaCriar,
            incrementosQtd
          );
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
                _registrarItemSeguro(
                  actor,
                  marcarOrigemEscolhaPoder(docBasica.toObject(), "classe_nv1", 1),
                  itensParaCriar,
                  incrementosQtd
                );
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
        _registrarItemSeguro(
          actor,
          marcarOrigemEscolhaPoder(docPod.toObject(), "divindade", 1),
          itensParaCriar,
          incrementosQtd
        );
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

    const profArmadEfetivas =
      updates["system.tracos.profArmaduras.value"] ||
      (classeProfArmaduras.length ? classeProfArmaduras : actor.system?.tracos?.profArmaduras?.value || []);
    if (selecao.incluirEscudoInicial && podeReceberEscudoInicial(profArmadEfetivas)) {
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
  const itensFinaisCriar = filtrarDuplicatasItensParaCriar(actor, itensParaCriar);
  if (itensFinaisCriar.length) {
    const criados = await actor.createEmbeddedDocuments("Item", itensFinaisCriar);
    for (const c of criados || []) {
      if (c?.id && !hist.itensCriadosIds.includes(c.id)) {
        hist.itensCriadosIds.push(c.id);
      }
    }
    resumoLinhas.push(
      `<strong>Itens/Poderes adicionados (${itensFinaisCriar.length}):</strong> ` +
        itensFinaisCriar.map((i) => (Number(i.system?.qtd || 1) > 1 ? `${i.name} (x${i.system.qtd})` : i.name)).join(", ")
    );
  }

  updates[`flags.${MODULE_ID}.${FLAG_HISTORICO}`] = hist;
  if (Object.keys(updates).length) {
    await actor.update(updates);
  }
  if (typeof combatAutomations.sincronizarAtaqueDesarmadoBriga === "function") {
    await combatAutomations.sincronizarAtaqueDesarmadoBriga(actor);
  }
  if (pendentesBusca.length) {
    resumoLinhas.push(`<em>Não encontrados automaticamente nos compêndios (adicionar manualmente):</em> ${pendentesBusca.join("; ")}`);
  }

  await _enviarLogChat(actor, "Criação de Personagem (Nível 1)", resumoLinhas);
  ui.notifications.info(
    `ParasitaAleatório: Criação aplicada em ${actor.name} (${itensFinaisCriar.length} novo(s), ${incrementosQtd.size} empilhado(s)).`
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
  const nivelTotalAntes = Array.from(actor.items || [])
    .filter((i) => i.type === "classe")
    .reduce((acc, c) => acc + Number(c.system?.niveis || 0), 0);
  let qtdSubidaEfetiva = 1;

  if (opcoes.modo === "evoluir") {
    const itemClasse = actor.items.get(opcoes.classeItemId);
    if (!itemClasse || itemClasse.type !== "classe") {
      ui.notifications.warn("Selecione uma classe existente na ficha para evoluir.");
      return;
    }
    const nivelAtual = Number(itemClasse.system?.niveis || 1);
    const qtdSubir = Math.max(1, Math.min(20 - nivelAtual, Number(opcoes.niveisASubir || 1)));
    qtdSubidaEfetiva = qtdSubir;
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
    qtdSubidaEfetiva = qtdSubir;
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

  const nivelAlvo = Math.max(2, nivelTotalAntes > 0 ? nivelTotalAntes + qtdSubidaEfetiva : nivelFinalIntervalo);

  // Habilidades obrigatórias de TODOS os níveis do intervalo (ex.: Nv 2, 3 e 4)
  const classeCat = buscarClasseNoCatalogo(catalogos, nomeClasseAlvo);
  for (let nv = nivelInicialIntervalo; nv <= nivelFinalIntervalo; nv++) {
    const passo = nv - nivelInicialIntervalo + 1;
    const nivelHab = Math.max(2, nivelTotalAntes > 0 ? nivelTotalAntes + passo : nv);
    const { adicionados, naoEncontrados } = await _coletarHabilidadesObrigatoriasNivel(actor, classeCat, nv);
    for (const habObj of adicionados) {
      _registrarItemSeguro(
        actor,
        marcarOrigemEscolhaPoder(habObj, "nivel", nivelHab),
        itensParaCriar,
        incrementosQtd
      );
    }
    pendentesBusca.push(...naoEncontrados.map((n) => `Habilidade Nv${nv}: ${n}`));
  }

  // Marca da Distinção (🔖) opcional
  if (opcoes.distincaoUuid) {
    const docMarca = await fromUuid(opcoes.distincaoUuid);
    if (docMarca) {
      _registrarItemSeguro(
        actor,
        marcarOrigemEscolhaPoder(docMarca.toObject(), "nivel", nivelAlvo),
        itensParaCriar,
        incrementosQtd
      );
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
      _registrarItemSeguro(
        actor,
        marcarOrigemEscolhaPoder(docEsc.toObject(), "nivel", nivelAlvo),
        itensParaCriar,
        incrementosQtd
      );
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
            _registrarItemSeguro(
              actor,
              marcarOrigemEscolhaPoder(docBasica.toObject(), "nivel", nivelAlvo),
              itensParaCriar,
              incrementosQtd
            );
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
      _registrarItemSeguro(
        actor,
        marcarOrigemEscolhaPoder(docPod.toObject(), "nivel", nivelAlvo),
        itensParaCriar,
        incrementosQtd
      );
      nomesPoderesAdd.push(docPod.name);

      // Herança Aprimorada / Superior -> adiciona automaticamente "{Linhagem} Aprimorada/Superior"
      const podNorm = normalizarNome(docPod.name);
      if (podNorm === "heranca aprimorada" || podNorm === "heranca superior") {
        const linhagemBase = descobrirLinhagemPersonagem(actor, itensParaCriar);
        const nomeHeranca = resolverNomeHerancaAutomatica(docPod.name, linhagemBase);
        if (nomeHeranca) {
          const docHer = await buscarDocumentoPorNome(nomeHeranca, ["poderes"]);
          if (docHer) {
            _registrarItemSeguro(
              actor,
              marcarOrigemEscolhaPoder(docHer.toObject(), "nivel", nivelAlvo),
              itensParaCriar,
              incrementosQtd
            );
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

  hist.subidas.push({
    classe: nomeClasseAlvo,
    modo: opcoes.modo === "evoluir" ? "evoluir" : "multiclasse",
    nivelDe: opcoes.modo === "evoluir" ? nivelInicialIntervalo - 1 : 0,
    nivelPara: nivelFinalIntervalo,
    nivelPersonagem: nivelAlvo,
    poderes: [...nomesPoderesAdd, ...escolhasSubNomes],
    magias: [...magiasSubNomes],
  });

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
  if (typeof combatAutomations.sincronizarAtaqueDesarmadoBriga === "function") {
    await combatAutomations.sincronizarAtaqueDesarmadoBriga(actor);
  }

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

  // 4. Reverter campos da ficha (detalhes, tamanho, atributos, perícias, proficiências, dinheiro, flags)
  const updates = {};
  for (const [campo, valorAnterior] of Object.entries(hist.camposDetalhes || {})) {
    updates[`system.detalhes.${campo}`] = valorAnterior ?? "";
  }
  if (hist.tamanhoAnterior !== null && hist.tamanhoAnterior !== undefined) {
    updates["system.tracos.tamanho"] = hist.tamanhoAnterior;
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
    "system.detalhes.tipo": "hum",
    "system.detalhes.origem": "",
    "system.detalhes.divindade": "",
    "system.tracos.tamanho": "med",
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
