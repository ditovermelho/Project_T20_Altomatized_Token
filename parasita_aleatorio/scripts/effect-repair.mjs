/**
 * ParasitaAleatório — Auditoria, Auto-Configuração e Reparo em Lote de ActiveEffects (`t20-extras`)
 *
 * Fluxo completo em 3 passos seguros (100% via API oficial do Foundry VTT v14):
 *  1. `importarECorrigirEfeitosPacks()` — varre os packs de Itens de `t20-extras`, importa itens com
 *     erros reais para `QA — Efeitos Corrigidos` (gravando `flags.t20-extras.qaOrigem`) e saneia linhas quebradas.
 *  2. `autoConfigurarPastaQA()` — aplica receitas determinísticas oficiais de T20 (Distinções `@distincoes.<slug>`,
 *     Deslocamento `@attributes.movement.walk`, RollData `@con`/`@nivel`, Magias/Equipamentos/Parceiros e Traços).
 *  3. `reaplicarPastaQANosCompendios()` — destranca temporariamente cada compêndio de origem, atualiza o item
 *     no mesmo `_id` e na mesma pasta (preservando todos os `@UUID`!), retranca o compêndio e opcionalmente limpa a pasta QA.
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { validarActiveEffect } from "./effect-validator.mjs";
import { aplicarErratasNoDocumento } from "./errata-manager.mjs";

const CORRECOES_CHAVE_TYPO = {
  car: "system.atributos.car.racial",
  "system.attributes.pv.bonus": "system.attributes.pv.bonus.total",
  "system.attributes.pm.bonus": "system.attributes.pm.bonus.total",
  "system. attributes.movement.walk": "system.attributes.movement.walk.base",
  "percepção": "system.pericias.perc.bonus",
  percepcao: "system.pericias.perc.bonus",
};

const VALORES_CONHECIDOS_POR_ITEM = {
  "ossos de adamante": {
    "system.tracos.resistencias.impacto.bonus": "5",
  },
};

import {
  AUTO_CONFIG_EFEITOS_T20,
  CONFIG_ESCOLHA_AO_ADICIONAR,
  _efOnUse,
  _efPassivo,
  _efTemporario,
  _normNome,
  obterConfigEscolhaAoAdicionar,
  obterReceitaAutoConfig,
} from "./effect-recipes.mjs";
import {
  SUBPODERES_DISTINCAO_T20,
  montarEfeitosDeEscolha,
  obterConfigSubpoderesDistincao,
  registrarHooksEscolhasItens,
} from "./item-choices-hooks.mjs";
import {
  detectarUpgradesAusentesT20,
  importarUpgradesFaltantesParaFilaQA,
} from "./upgrades-audit.mjs";

export {
  AUTO_CONFIG_EFEITOS_T20,
  CONFIG_ESCOLHA_AO_ADICIONAR,
  SUBPODERES_DISTINCAO_T20,
  detectarUpgradesAusentesT20,
  importarUpgradesFaltantesParaFilaQA,
  montarEfeitosDeEscolha,
  obterConfigEscolhaAoAdicionar,
  obterConfigSubpoderesDistincao,
  obterReceitaAutoConfig,
  registrarHooksEscolhasItens,
};

/**
 * Saneia o array de `changes` de um ActiveEffect, removendo linhas quebradas
 * (key vazia, value vazio sem valor conhecido, chaves corrompidas como "rd e")
 * e corrigindo typos conhecidos.
 */
export function sanearChangesEfeito(effect, nomeItem = "") {
  const sysCh = Array.isArray(effect?.system?.changes) && effect.system.changes.length
    ? effect.system.changes
    : Array.isArray(effect?.changes)
      ? effect.changes
      : [];

  const mapaValores = VALORES_CONHECIDOS_POR_ITEM[String(nomeItem || "").trim().toLowerCase()] || {};
  const novosChanges = [];
  const alteracoes = [];

  for (const ch of sysCh) {
    let key = String(ch?.key || "").trim();
    let val = String(ch?.value ?? "").trim();

    if (!key) {
      alteracoes.push("Removida linha com Attribute Key vazia");
      continue;
    }

    if (key.toLowerCase() === "rd e") {
      alteracoes.push("Removida chave corrompida 'rd e'");
      continue;
    }

    if (CORRECOES_CHAVE_TYPO[key.toLowerCase()]) {
      const corrigida = CORRECOES_CHAVE_TYPO[key.toLowerCase()];
      alteracoes.push(`Chave '${key}' corrigida para '${corrigida}'`);
      key = corrigida;
    }

    if (!val && mapaValores[key]) {
      val = mapaValores[key];
      alteracoes.push(`Preenchido valor oficial '${val}' para '${key}'`);
    }

    if (!val) {
      alteracoes.push(`Removida linha com valor vazio para '${key}'`);
      continue;
    }

    novosChanges.push({
      key,
      value: val,
      type: ch.type || (Number(ch.mode) === 5 ? "override" : Number(ch.mode) === 0 ? "custom" : "add"),
      phase: ch.phase || "initial",
      priority: ch.priority ?? 20,
    });
  }

  return {
    alterado: alteracoes.length > 0,
    changes: novosChanges,
    alteracoes,
  };
}

let _qaEmExecucao = false;

/**
 * Passo 1: Varre todos os packs de Itens do módulo `t20-extras`, importa itens com erros reais
 * de ActiveEffect para `pastaDestino` no Mundo (gravando `flags.t20-extras.qaOrigem`) e saneia seus efeitos.
 */
export async function importarECorrigirEfeitosPacks({
  pastaDestino = "QA — Efeitos Corrigidos",
  apenasAuditar = false,
} = {}) {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Apenas o Mestre pode auditar e corrigir compêndios.");
    return { totalEncontrados: 0, corrigidos: [] };
  }
  if (_qaEmExecucao) {
    ui.notifications?.warn("Manutenção QA já está em execução — aguarde concluir.");
    return { totalEncontrados: 0, corrigidos: [] };
  }
  _qaEmExecucao = true;
  try {
  const resp = await fetch(`modules/${MODULE_ID}/parasita_aleatorio/data/chaves_efeitos_t20.json`);
  const chavesJson = resp.ok ? await resp.json() : { chaves: [] };
  const chavesValidas = new Set((chavesJson.chaves || []).map((c) => c.key));

  const packsAlvo = game.packs.filter(
    (p) => p.metadata?.packageName === MODULE_ID && p.documentName === "Item"
  );

  let pasta = null;
  if (!apenasAuditar) {
    pasta =
      game.folders.find((f) => f.type === "Item" && f.name === pastaDestino) ||
      (await Folder.create({ name: pastaDestino, type: "Item", color: "#8a2c2c" }));
  }

  const corrigidos = [];
  const chavesCriadas = new Set();
  for (const pack of packsAlvo) {
    const docs = await pack.getDocuments();
    for (const doc of docs) {
      const efs = Array.from(doc.effects?.values ? doc.effects.values() : doc.effects || []);
      const ehBaseSemEfeito =
        ["comodo", "mobilia"].includes(doc.type) &&
        Boolean(doc.system?.residentes) &&
        efs.length === 0;
      const ehBaseMelhoravel =
        ["comodo", "mobilia"].includes(doc.type) &&
        efs.every((ef) => {
          const ch = ef?.system?.changes?.length ? ef.system.changes : ef?.changes || [];
          return ch.length === 0;
        }) &&
        (() => {
          const ded = deduzirEfeitoBaseComodoMobilia(doc);
          return Array.isArray(ded) && ded.some((ef) => (ef?.system?.changes?.length || 0) > 0);
        })();
      const temChaveCorrigivel = efs.some((ef) => {
        const ch = ef?.system?.changes?.length ? ef.system.changes : ef?.changes || [];
        return ch.some((c) => {
          const k = String(c?.key || "").trim().toLowerCase();
          return (
            Boolean(CORRECOES_CHAVE_TYPO[k]) ||
            k === "system.pericias.ofic.bonus" ||
            k === "ofício (ferreiro)" ||
            k === "oficio (ferreiro)"
          );
        });
      });
      if (!efs.length && !ehBaseSemEfeito) continue;

      const temErro =
        ehBaseSemEfeito ||
        ehBaseMelhoravel ||
        temChaveCorrigivel ||
        efs.some((ef) =>
          validarActiveEffect(ef, chavesValidas, doc.type).some((p) => p.nivel === "erro")
        );
      if (!temErro) continue;

      if (apenasAuditar) {
        corrigidos.push({ pack: pack.collection, name: doc.name, id: doc.id, status: "erro_detectado" });
        continue;
      }

      const chaveUnica = `${pack.collection}::${doc.id}`;
      if (chavesCriadas.has(chaveUnica)) continue;
      chavesCriadas.add(chaveUnica);

      const qaOrigem = {
        pack: pack.collection,
        docId: doc.id,
        folderId: doc.folder?.id || doc.folder || null,
        name: doc.name,
      };

      let itemMundo = game.items.find(
        (i) =>
          i.folder?.id === pasta?.id &&
          (i.flags?.[MODULE_ID]?.qaOrigem?.docId === doc.id || i.name === doc.name)
      );
      if (!itemMundo) {
        const obj = doc.toObject();
        delete obj._id;
        obj.folder = pasta?.id || null;
        obj.flags = { ...(obj.flags || {}), [MODULE_ID]: { ...(obj.flags?.[MODULE_ID] || {}), qaOrigem } };
        itemMundo = await Item.create(obj);
      } else if (!itemMundo.flags?.[MODULE_ID]?.qaOrigem) {
        await itemMundo.setFlag(MODULE_ID, "qaOrigem", qaOrigem);
      }

      const updates = [];
      const resumoItem = [];
      for (const ef of Array.from(itemMundo.effects?.values() || [])) {
        const res = sanearChangesEfeito(ef, itemMundo.name);
        if (res.alterado) {
          updates.push({
            _id: ef.id,
            "system.changes": res.changes,
          });
          resumoItem.push(`${ef.name}: ${res.alteracoes.join("; ")}`);
        }
      }

      if (updates.length) {
        await itemMundo.updateEmbeddedDocuments("ActiveEffect", updates);
      }

      corrigidos.push({
        pack: pack.collection,
        name: itemMundo.name,
        id: itemMundo.id,
        efeitosCorrigidos: updates.length,
        detalhes: resumoItem,
      });
    }
  }

  if (!apenasAuditar && corrigidos.length) {
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><h4>QA — Efeitos Corrigidos (${corrigidos.length} itens)</h4><p>Importados para a pasta <strong>${pastaDestino}</strong> com efeitos quebrados saneados.</p></div>`,
    });
    ui.notifications?.info(`${corrigidos.length} item(ns) com efeitos quebrados importados e saneados em "${pastaDestino}".`);
  }

  return { totalEncontrados: corrigidos.length, corrigidos };
  } finally {
    _qaEmExecucao = false;
  }
}

/**
 * Remove itens duplicados dentro da pasta `QA — Efeitos Corrigidos` (mantendo a melhor cópia por nome+tipo).
 */
export async function limparDuplicatasPastaQA({
  pastaDestino = "QA — Efeitos Corrigidos",
} = {}) {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Apenas o Mestre pode limpar duplicatas da pasta QA.");
    return { removidos: 0 };
  }
  const pasta = game.folders.find((f) => f.type === "Item" && f.name === pastaDestino);
  if (!pasta) {
    ui.notifications?.info(`Pasta "${pastaDestino}" não encontrada.`);
    return { removidos: 0 };
  }
  const itens = game.items.filter((i) => i.folder?.id === pasta.id);
  const grupos = new Map();
  for (const it of itens) {
    const chave = `${it.type}::${String(it.name || "").trim().toLowerCase()}`;
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(it);
  }
  const idsRemover = [];
  for (const lista of grupos.values()) {
    if (lista.length <= 1) continue;
    // Mantém o que tiver mais efeitos ou qaOrigem válido
    lista.sort((a, b) => {
      const scoreA = (a.effects?.size || 0) * 10 + (a.flags?.[MODULE_ID]?.qaOrigem?.docId ? 5 : 0);
      const scoreB = (b.effects?.size || 0) * 10 + (b.flags?.[MODULE_ID]?.qaOrigem?.docId ? 5 : 0);
      return scoreB - scoreA;
    });
    for (let i = 1; i < lista.length; i++) {
      idsRemover.push(lista[i].id);
    }
  }
  if (idsRemover.length) {
    await Item.deleteDocuments(idsRemover);
    ui.notifications?.info(`${idsRemover.length} item(ns) duplicado(s) removido(s) de "${pastaDestino}".`);
  } else {
    ui.notifications?.info(`Nenhuma duplicata encontrada em "${pastaDestino}".`);
  }
  return { removidos: idsRemover.length };
}

/**
 * Passo 2: Aplica receitas determinísticas oficiais de T20 (`AUTO_CONFIG_EFEITOS_T20`)
 * nos itens da pasta `QA — Efeitos Corrigidos`, substituindo efeitos quebrados/vazios por efeitos
 * Foundry v14 completos (incluindo `@distincoes.<slug>`, `@attributes.movement.walk`, `@con`, etc.).
 */
const MAPA_PERICIAS_BASE = {
  acrobacia: "acro", adestramento: "ades", atletismo: "atle", atuacao: "atua",
  cavalgar: "cava", conhecimento: "conh", cura: "cura", diplomacia: "dipl",
  enganacao: "enga", fortitude: "fort", furtividade: "furt", guerra: "guer",
  iniciativa: "inic", intimidacao: "inti", intuicao: "intu", investigacao: "inve",
  jogatina: "joga", ladinagem: "ladi", luta: "luta", misticismo: "mist",
  nobreza: "nobr", percepcao: "perc", pilotagem: "pilo",
  pontaria: "pont", reflexos: "refl", religiao: "reli", sobrevivencia: "sobr",
  vontade: "vont",
};

const RECEITAS_EXATAS_BASE_MOBILIA = {
  despensa: (item) => [
    {
      name: `Base — ${item.name} (+2 Espaços de Carga)`,
      type: "base",
      img: item.img || "icons/environment/settlement/city-hall.webp",
      transfer: false,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.attributes.carga.bonus", value: "2", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true } },
    },
  ],
  "bau reforcado": (item) => [
    {
      name: `Base — ${item.name} (+1 Espaço Adicional na Despensa)`,
      type: "base",
      img: item.img || "icons/containers/chest/chest-reinforced-steel-oak.webp",
      transfer: false,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.attributes.carga.bonus", value: "1", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true } },
    },
  ],
  "colchao de penas exoticas": (item) => [
    {
      name: `Base — ${item.name} (+3 PV Extras)`,
      type: "base",
      img: item.img || "icons/environment/settlement/city-hall.webp",
      transfer: false,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.attributes.pv.bonus.total", value: "3", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true } },
    },
  ],
  lareira: (item) => [
    {
      name: `Base — ${item.name} (RD Fogo 2)`,
      type: "base",
      img: item.img || "icons/magic/fire/flame-burning-hearth-stone.webp",
      transfer: false,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.tracos.resistencias.fogo.bonus", value: "2", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true } },
    },
    {
      ..._efOnUse(`Base — ${item.name} (+1 CD em Efeitos de Fogo)`, {
        description: "Fornece +1 na CD de efeitos de fogo.",
        types: ["spell", "ability"],
        changes: [{ key: "cd", value: "1", type: "add" }],
      }),
      transfer: false,
    },
  ],
  retratos: (item) => [
    {
      ..._efOnUse(`Base — ${item.name} (+5 Ajudar Residentes)`, {
        description: "Os residentes recebem +5 em testes de perícia para ajudar outros residentes.",
        types: ["skill"],
        changes: [{ key: "roll", value: "5", type: "add" }],
      }),
      transfer: false,
    },
  ],
  "patio de treinamento": (item) => [
    {
      ..._efOnUse(`Base — ${item.name} (+1 Ataque c/ Arma Escolhida)`, {
        description: "Os residentes recebem +1 nos testes de ataque com uma arma a sua escolha.",
        types: ["attack"],
        changes: [{ key: "ataque", value: "1", type: "add" }],
      }),
      transfer: false,
    },
  ],
  forjaria: (item) => [
    {
      ..._efOnUse(`Base — ${item.name} (+1 Dano c/ Arma Escolhida)`, {
        description: "Os residentes recebem +1 nas rolagens de dano com uma arma empunhada a sua escolha.",
        types: ["attack"],
        changes: [{ key: "dano", value: "1", type: "add" }],
      }),
      transfer: false,
    },
  ],
  estufa: (item) => [
    {
      ..._efOnUse(`Base — ${item.name} (+1 CD Preparados e Poções)`, {
        description: "Fornece +1 na CD de todos os seus preparados e poções.",
        types: ["ability", "consumable"],
        changes: [{ key: "cd", value: "1", type: "add" }],
      }),
      transfer: false,
    },
  ],
  "oficina de trabalho": (item) => [
    {
      ..._efOnUse(`Base — ${item.name} (+1 Ofício Escolhido)`, {
        description: "Cada residente recebe +1 em um Ofício a sua escolha.",
        types: ["skill"],
        changes: [{ key: "roll", value: "1", type: "add" }],
      }),
      transfer: false,
    },
  ],
  "oficina (dominio)": (item) => [
    {
      ..._efOnUse(`Domínio — ${item.name} (+2 Ofício)`, {
        description: "Fornece +2 em testes de Ofício (qualquer).",
        types: ["skill"],
        changes: [{ key: "roll", value: "2", type: "add" }],
      }),
      transfer: false,
    },
  ],
  // Segurança aplicada diretamente na ficha de Base (`system.seguranca.bonus`, transfer: true)
  guarita: (item) => [
    {
      name: `Base — ${item.name} (+4 Segurança)`,
      type: "base",
      img: item.img || "icons/environment/settlement/watchtower-lit.webp",
      transfer: true,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.seguranca.bonus", value: "4", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true, aplicaNaBase: true } },
    },
  ],
  "casa da guarda": (item) => [
    {
      name: `Base — ${item.name} (+4 Segurança)`,
      type: "base",
      img: item.img || "icons/environment/settlement/watchtower-lit.webp",
      transfer: true,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.seguranca.bonus", value: "4", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true, aplicaNaBase: true } },
    },
  ],
  "quarto do capitao": (item) => [
    {
      name: `Base — ${item.name} (+2 Segurança)`,
      type: "base",
      img: item.img || "icons/environment/settlement/watchtower-lit.webp",
      transfer: true,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.seguranca.bonus", value: "2", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true, aplicaNaBase: true } },
    },
  ],
  "domo protetor": (item) => [
    {
      name: `Base — ${item.name} (+2 Segurança)`,
      type: "base",
      img: item.img || "icons/magic/defensive/barrier-shield-dome-deflect-blue.webp",
      transfer: true,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.seguranca.bonus", value: "2", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true, aplicaNaBase: true } },
    },
  ],
  "sistema de seguranca": (item) => [
    {
      name: `Base — ${item.name} (+4 Segurança)`,
      type: "base",
      img: item.img || "icons/environment/traps/trap-jaw-steel.webp",
      transfer: true,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.seguranca.bonus", value: "4", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true, aplicaNaBase: true } },
    },
  ],
  "gargula animada": (item) => [
    {
      name: `Base — ${item.name} (+2 Segurança)`,
      type: "base",
      img: item.img || "icons/creatures/magical/construct-stone-earth-gray.webp",
      transfer: true,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.seguranca.bonus", value: "2", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true, aplicaNaBase: true } },
    },
  ],
};

/**
 * Deduz um ActiveEffect Foundry v14 para itens `comodo` ou `mobilia` de Bases/Domínios
 * que possuem `system.residentes = true` (ou são cômodos de segurança da própria Base).
 */
export function deduzirEfeitoBaseComodoMobilia(item) {
  if (!item || !["comodo", "mobilia"].includes(item.type)) return null;
  const chaveNome = _normNome(item.name);
  if (typeof RECEITAS_EXATAS_BASE_MOBILIA[chaveNome] === "function") {
    return RECEITAS_EXATAS_BASE_MOBILIA[chaveNome](item);
  }
  if (!item.system?.residentes) return null;
  const desc = String(item.system?.description?.value || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (!desc) return null;

  const normDesc = desc.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const changes = [];
  const addCh = (key, val) => changes.push({ key, value: String(val), type: "add", phase: "initial", priority: 20 });

  const mDef = desc.match(/\+(\d+)\s+na\s+Defesa/i);
  if (mDef) addCh("system.attributes.defesa.bonus", mDef[1]);

  const mPv = desc.match(/\+(\d+)\s+(?:PV|pontos?\s+de\s+vida)/i);
  if (mPv) addCh("system.attributes.pv.bonus.total", mPv[1]);

  const mPm = desc.match(/\+(\d+)\s+(?:PM|pontos?\s+de\s+mana)/i);
  if (mPm) addCh("system.attributes.pm.bonus.total", mPm[1]);

  for (const [nomePer, sigla] of Object.entries(MAPA_PERICIAS_BASE)) {
    const rx = new RegExp(`\\+(\\d+)\\s+(?:em\\s+(?:testes\\s+de\\s+)?)?${nomePer}\\b`, "i");
    const mp = normDesc.match(rx);
    if (mp) addCh(`system.pericias.${sigla}.bonus`, mp[1]);
  }

  return [
    {
      name: `${/\(dom[ií]nio\)/i.test(item.name) ? "Domínio" : "Base"} — ${item.name}`,
      type: "base",
      img: item.img || "icons/environment/settlement/city-hall.webp",
      system: {
        changes,
        onuse: changes.length === 0,
        abilityUse: {
          description: changes.length === 0 ? desc.slice(0, 180) : "",
          automatic: false,
          aumenta: false,
          custo: null,
          names: [],
          types: ["self"],
        },
      },
      description: `<p>${desc}</p>`,
      transfer: false,
      flags: { [MODULE_ID]: { efeitoBaseAuto: true } },
    },
  ];
}

export async function autoConfigurarPastaQA({
  pastaDestino = "QA — Efeitos Corrigidos",
} = {}) {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Apenas o Mestre pode auto-configurar itens de QA.");
    return { configurados: [], manuais: [] };
  }
  if (_qaEmExecucao) {
    ui.notifications?.warn("Manutenção QA já está em execução — aguarde concluir.");
    return { configurados: [], manuais: [] };
  }
  _qaEmExecucao = true;
  try {

  const pasta = game.folders.find((f) => f.type === "Item" && f.name === pastaDestino);
  if (!pasta) {
    ui.notifications?.warn(`Pasta "${pastaDestino}" não encontrada. Execute o Passo 1 primeiro.`);
    return { configurados: [], manuais: [] };
  }

  const itensPasta = game.items.filter((i) => i.folder?.id === pasta.id);
  const configurados = [];
  const manuais = [];

  for (const item of itensPasta) {
    const receita = obterReceitaAutoConfig(item.name) || deduzirEfeitoBaseComodoMobilia(item);
    const cfgEscolha = obterConfigEscolhaAoAdicionar(item.name);
    const aplicouErrata = await aplicarErratasNoDocumento(item).catch(() => false);
    const diagUp = detectarUpgradesAusentesT20(item);
    let aplicouUpgrades = false;
    if (diagUp.patchUpgrades) {
      await item.update({ "system.upgrades": diagUp.patchUpgrades });
      aplicouUpgrades = true;
    }

    if (!receita && !cfgEscolha && !aplicouErrata && !aplicouUpgrades) {
      manuais.push(item.name);
      continue;
    }

    if (receita || cfgEscolha) {
      const idsAntigos = Array.from(item.effects?.values() || []).map((e) => e.id);
      if (idsAntigos.length) {
        await item.deleteEmbeddedDocuments("ActiveEffect", idsAntigos);
      }

      if (receita) {
        const aplicaNaBase = receita.some((ef) => ef?.flags?.[MODULE_ID]?.aplicaNaBase);
        if (aplicaNaBase && item.system?.residentes !== false) {
          await item.update({ "system.residentes": false });
        }
        const novos = receita.map((ef) => ({
          ...ef,
          img: item.img || "icons/svg/aura.svg",
        }));
        await item.createEmbeddedDocuments("ActiveEffect", novos);
      }
      if (cfgEscolha) {
        await item.setFlag(MODULE_ID, "escolhaAoAdicionar", cfgEscolha);
      }
    }
    const tags = [];
    if (receita) tags.push("efeitos");
    if (cfgEscolha) tags.push("escolha ao adicionar");
    if (aplicouErrata) tags.push("errata oficial");
    if (aplicouUpgrades) tags.push(`upgrades (${diagUp.faltando.join(", ")})`);
    configurados.push(`${item.name} (${tags.join(" + ")})`);
  }

  await ChatMessage.create({
    content: `<div class="parasita-chat-card"><h4>Auto-Configuração QA Concluída</h4><p><strong>${configurados.length}</strong> item(ns) auto-configurados com fórmulas oficiais T20 v14:</p><p style="font-size:0.85em;">${configurados.join(", ") || "Nenhum"}</p><p><strong>${manuais.length}</strong> item(ns) mantidos apenas saneados (exigem escolha do jogador ou ajuste narrativo).</p></div>`,
  });
  ui.notifications?.info(`Auto-configuração concluída: ${configurados.length} configurados, ${manuais.length} para revisão manual.`);

  return { configurados, manuais };
  } finally {
    _qaEmExecucao = false;
  }
}

/**
 * Passo 3: Devolve todos os itens da pasta `QA — Efeitos Corrigidos` de volta aos seus compêndios
 * originais de `t20-extras`, substituindo os originais no mesmo `_id` e na mesma pasta (preservando `@UUID`).
 */
export async function reaplicarPastaQANosCompendios({
  pastaDestino = "QA — Efeitos Corrigidos",
  removerDaRaiz = true,
} = {}) {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Apenas o Mestre pode gravar de volta nos compêndios.");
    return { substituidos: [], naoEncontrados: [] };
  }

  const pasta = game.folders.find((f) => f.type === "Item" && f.name === pastaDestino);
  if (!pasta) {
    ui.notifications?.warn(`Pasta "${pastaDestino}" não encontrada.`);
    return { substituidos: [], naoEncontrados: [] };
  }

  const itensPasta = game.items.filter((i) => i.folder?.id === pasta.id);
  if (!itensPasta.length) {
    ui.notifications?.info(`Nenhum item na pasta "${pastaDestino}".`);
    return { substituidos: [], naoEncontrados: [] };
  }

  // Indexa todos os packs de Item do módulo `t20-extras` por nome para fallback se `qaOrigem` não existir
  const packsModulo = game.packs.filter(
    (p) => p.metadata?.packageName === MODULE_ID && p.documentName === "Item"
  );
  const mapaFallback = new Map();
  for (const pack of packsModulo) {
    const idx = await pack.getIndex({ fields: ["folder"] });
    for (const entry of idx) {
      if (!mapaFallback.has(entry.name)) {
        mapaFallback.set(entry.name, {
          pack: pack.collection,
          docId: entry._id,
          folderId: entry.folder || null,
        });
      }
    }
  }

  // Agrupa itens por compêndio de destino para destrancar/retrancar cada pack uma única vez
  const porPack = new Map();
  const naoEncontrados = [];

  for (const item of itensPasta) {
    const origem = item.flags?.[MODULE_ID]?.qaOrigem || mapaFallback.get(item.name);
    const docId = origem?.docId || origem?.originalId;
    if (!origem?.pack || !docId) {
      naoEncontrados.push(item.name);
      continue;
    }
    if (!porPack.has(origem.pack)) porPack.set(origem.pack, []);
    porPack.get(origem.pack).push({ item, origem: { ...origem, docId } });
  }

  const substituidos = [];

  for (const [packCollection, lista] of porPack.entries()) {
    const pack = game.packs.get(packCollection);
    if (!pack) {
      for (const { item } of lista) naoEncontrados.push(item.name);
      continue;
    }

    const estavaTrancado = Boolean(pack.locked);
    try {
      if (estavaTrancado) {
        await pack.configure({ locked: false });
      }

      for (const { item, origem } of lista) {
        const dados = item.toObject();
        dados._id = origem.docId;
        dados.folder = origem.folderId || null;
        if (dados.flags?.[MODULE_ID]?.qaOrigem) {
          delete dados.flags[MODULE_ID].qaOrigem;
        }

        const docExistente = await pack.getDocument(origem.docId);
        const backupExistente = docExistente ? docExistente.toObject() : null;
        if (docExistente) {
          // Substitui mantendo exatamente o mesmo _id e folder (preserva @UUID!)
          await docExistente.delete();
        }
        try {
          await Item.create(dados, { pack: pack.collection, keepId: true });
        } catch (errCreate) {
          if (backupExistente) {
            await Item.create(backupExistente, { pack: pack.collection, keepId: true }).catch(() => {});
          }
          throw errCreate;
        }

        if (removerDaRaiz) {
          await item.delete();
        }
        substituidos.push({ name: item.name, pack: pack.collection, id: origem.docId });
      }
    } finally {
      if (estavaTrancado) {
        await pack.configure({ locked: true });
      }
    }
  }

  // Se a pasta ficou vazia e removerDaRaiz=true, remove a pasta vazia também
  if (removerDaRaiz && !game.items.some((i) => i.folder?.id === pasta.id)) {
    await pasta.delete();
  }

  await ChatMessage.create({
    content: `<div class="parasita-chat-card"><h4>Devolução aos Compêndios Concluída</h4><p><strong>${substituidos.length}</strong> item(ns) substituídos nos seus compêndios originais (mesmo ID e pasta, <code>@UUID</code> preservados).</p>${naoEncontrados.length ? `<p><strong>Não localizados (${naoEncontrados.length}):</strong> ${naoEncontrados.join(", ")}</p>` : ""}</div>`,
  });
  ui.notifications?.info(`${substituidos.length} item(ns) devolvidos aos compêndios originais!`);

  return { substituidos, naoEncontrados };
}
