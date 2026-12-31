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
import {
  aplicarFilaQaEfeitosAutofix,
  aplicarPatchesFilaEmDoc,
  carregarFilaQaEfeitosAutofix,
  criarResolvedorPatchesFilaQa,
  importarPendentesFilaQaParaPasta,
  limparDuplicatasPastaQA,
  reaplicarPastaQANosCompendios,
} from "./effect-qa-queue.mjs";

export {
  AUTO_CONFIG_EFEITOS_T20,
  CONFIG_ESCOLHA_AO_ADICIONAR,
  SUBPODERES_DISTINCAO_T20,
  aplicarFilaQaEfeitosAutofix,
  carregarFilaQaEfeitosAutofix,
  detectarUpgradesAusentesT20,
  importarUpgradesFaltantesParaFilaQA,
  limparDuplicatasPastaQA,
  montarEfeitosDeEscolha,
  obterConfigEscolhaAoAdicionar,
  reaplicarPastaQANosCompendios,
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
  filaCustom = null,
} = {}) {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Apenas o Mestre pode auditar e corrigir compêndios.");
    return { totalEncontrados: 0, corrigidos: [], itensImportados: 0, atoresImportados: 0 };
  }
  if (_qaEmExecucao) {
    ui.notifications?.warn("Manutenção QA já está em execução — aguarde concluir.");
    return { totalEncontrados: 0, corrigidos: [], itensImportados: 0, atoresImportados: 0 };
  }
  _qaEmExecucao = true;
  try {
  const resp = await fetch(`modules/${MODULE_ID}/parasita_aleatorio/data/chaves_efeitos_t20.json`).catch(() => null);
  const chavesJson = resp?.ok ? await resp.json() : { chaves: [] };
  const chavesValidas = new Set((chavesJson.chaves || []).map((c) => c.key));

  const packsAlvo = Array.from(game.packs?.values?.() || game.packs || []).filter(
    (p) => p.metadata?.packageName === MODULE_ID && p.documentName === "Item"
  );

  let pastaItem = null;
  let pastaActor = null;
  const garantirPasta = async (tipoDoc) => {
    if (apenasAuditar) return null;
    if (tipoDoc === "Actor") {
      if (!pastaActor) {
        pastaActor =
          game.folders.find((f) => f.type === "Actor" && f.name === pastaDestino) ||
          (await Folder.create({ name: pastaDestino, type: "Actor", color: "#8a2c2c" }));
      }
      return pastaActor;
    }
    if (!pastaItem) {
      pastaItem =
        game.folders.find((f) => f.type === "Item" && f.name === pastaDestino) ||
        (await Folder.create({ name: pastaDestino, type: "Item", color: "#8a2c2c" }));
    }
    return pastaItem;
  };

  const corrigidos = [];
  const chavesCriadas = new Set();
  let itensImportados = 0;
  let atoresImportados = 0;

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
        corrigidos.push({ pack: pack.collection, name: doc.name, id: doc.id, docType: "Item", status: "erro_detectado" });
        continue;
      }

      const chaveUnica = `${pack.collection}::${doc.id}`;
      if (chavesCriadas.has(chaveUnica)) continue;
      chavesCriadas.add(chaveUnica);

      const pasta = await garantirPasta("Item");
      const qaOrigem = {
        pack: pack.collection,
        docId: doc.id,
        folderId: doc.folder?.id || doc.folder || null,
        name: doc.name,
        docType: "Item",
      };

      let itemMundo = game.items.find(
        (i) =>
          (i.folder?.id || i.folder) === pasta?.id &&
          (i.flags?.[MODULE_ID]?.qaOrigem?.docId === doc.id || i.name === doc.name)
      );
      if (!itemMundo) {
        const obj = doc.toObject();
        delete obj._id;
        obj.folder = pasta?.id || null;
        obj.flags = { ...(obj.flags || {}), [MODULE_ID]: { ...(obj.flags?.[MODULE_ID] || {}), qaOrigem } };
        itemMundo = await Item.create(obj);
        itensImportados += 1;
      } else if (!itemMundo.flags?.[MODULE_ID]?.qaOrigem) {
        await itemMundo.setFlag(MODULE_ID, "qaOrigem", qaOrigem);
      }

      const updates = [];
      const resumoItem = [];
      for (const ef of Array.from(itemMundo.effects?.values?.() || itemMundo.effects?.contents || [])) {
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
        docType: "Item",
        efeitosCorrigidos: updates.length,
        detalhes: resumoItem,
      });
    }
  }

  // Também importa para QA — Efeitos Corrigidos (Item e Actor) os documentos pendentes de fila_qa_efeitos_autofix.json
  const resFilaImport = await importarPendentesFilaQaParaPasta({
    filaCustom,
    apenasAuditar,
    garantirPasta,
    chavesCriadas,
    corrigidos,
  });
  itensImportados += resFilaImport.itensImportados;
  atoresImportados += resFilaImport.atoresImportados;

  if (!apenasAuditar && corrigidos.length) {
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><h4>Passo 1 — QA — Efeitos Corrigidos (${corrigidos.length} doc(s))</h4><p>Importados para a pasta <strong>${pastaDestino}</strong>: <strong>${itensImportados}</strong> Item(ns) e <strong>${atoresImportados}</strong> Ator(es)/NPC(s). Execute agora o <strong>Passo 2 (Auto-Configurar)</strong>.</p></div>`,
    });
    ui.notifications?.info(`Passo 1 QA concluído: ${itensImportados} item(ns) e ${atoresImportados} ator(es)/NPC(s) importados em "${pastaDestino}".`);
  }

  return { totalEncontrados: corrigidos.length, corrigidos, itensImportados, atoresImportados };
  } finally {
    _qaEmExecucao = false;
  }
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
  filaCustom = null,
} = {}) {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Apenas o Mestre pode auto-configurar itens de QA.");
    return { configurados: [], manuais: [], npcsConfigurados: [] };
  }
  if (_qaEmExecucao) {
    ui.notifications?.warn("Manutenção QA já está em execução — aguarde concluir.");
    return { configurados: [], manuais: [], npcsConfigurados: [] };
  }
  _qaEmExecucao = true;
  try {

  const pastaItem = game.folders.find((f) => f.type === "Item" && f.name === pastaDestino);
  const pastaActor = game.folders.find((f) => f.type === "Actor" && f.name === pastaDestino);
  if (!pastaItem && !pastaActor) {
    ui.notifications?.warn(`Pasta "${pastaDestino}" não encontrada. Execute o Passo 1 primeiro.`);
    return { configurados: [], manuais: [], npcsConfigurados: [] };
  }

  const filaAutofix = filaCustom || (await carregarFilaQaEfeitosAutofix());
  const obterPatchesDoDoc = criarResolvedorPatchesFilaQa(filaAutofix);

  const itensPasta = pastaItem
    ? (game.items || []).filter((i) => (i.folder?.id || i.folder) === pastaItem.id)
    : [];
  const atoresPasta = pastaActor
    ? (game.actors || []).filter((a) => (a.folder?.id || a.folder) === pastaActor.id)
    : [];

  const configurados = [];
  const npcsConfigurados = [];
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

    if (receita || cfgEscolha) {
      const idsAntigos = Array.from(item.effects?.values?.() || item.effects?.contents || []).map((e) => e.id);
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

    // Aplica também patches idempotentes da fila_qa_efeitos_autofix.json no Item da pasta QA (sem tocar no compêndio)
    const resFila = await aplicarPatchesFilaEmDoc(item, obterPatchesDoDoc(item));

    if (!receita && !cfgEscolha && !aplicouErrata && !aplicouUpgrades && !resFila.efeitosCriados) {
      manuais.push(item.name);
      continue;
    }

    const tags = [];
    if (receita) tags.push("efeitos");
    if (resFila.efeitosCriados) tags.push(`+${resFila.efeitosCriados} efeito(s) autofix`);
    if (cfgEscolha) tags.push("escolha ao adicionar");
    if (aplicouErrata) tags.push("errata oficial");
    if (aplicouUpgrades) tags.push(`upgrades (${diagUp.faltando.join(", ")})`);
    configurados.push(`${item.name} (${tags.join(" + ")})`);
  }

  for (const actor of atoresPasta) {
    const resFila = await aplicarPatchesFilaEmDoc(actor, obterPatchesDoDoc(actor));
    if (resFila.efeitosCriados > 0 || resFila.ativacoesAtualizadas > 0) {
      const tags = [];
      if (resFila.efeitosCriados) tags.push(`+${resFila.efeitosCriados} efeito(s)`);
      if (resFila.ativacoesAtualizadas) tags.push(`+${resFila.ativacoesAtualizadas} ativação(ões) PM`);
      npcsConfigurados.push(`${actor.name} (${tags.join(" + ")})`);
    } else {
      manuais.push(actor.name);
    }
  }

  await ChatMessage.create({
    content: `<div class="parasita-chat-card"><h4>Passo 2 — Auto-Configuração QA Concluída</h4><p><strong>${configurados.length}</strong> item(ns) e <strong>${npcsConfigurados.length}</strong> ator(es)/NPC(s) configurados na pasta <strong>${pastaDestino}</strong> (sem alterar compêndios).</p><p style="font-size:0.85em;">${[...configurados, ...npcsConfigurados].slice(0, 30).join(", ") || "Nenhum"}</p><p><strong>${manuais.length}</strong> doc(s) mantidos para revisão manual. Revise na pasta QA e clique em <strong>3. Devolver ao Compêndio (Substituir)</strong>.</p></div>`,
  });
  ui.notifications?.info(`Passo 2 QA concluído: ${configurados.length} item(ns) e ${npcsConfigurados.length} NPC(s) configurados. Revise e clique em 3. Devolver ao Compêndio.`);

  return { configurados, npcsConfigurados, manuais };
  } finally {
    _qaEmExecucao = false;
  }
}
