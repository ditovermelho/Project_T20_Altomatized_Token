/**
 * ParasitaAleatório — Ponto de Entrada do Módulo (`t20-extras`)
 *
 * - Registra a configuração `t20-extras.parasitaAtivo` em Game Settings (ativar/desativar sem tocar nos compêndios).
 * - Acopla o botão "ParasitaAleatório" no cabeçalho das fichas de Personagem (Foundry v14 ApplicationV2 e fallback v12/v13).
 * - Expõe `game.modules.get("t20-extras").api.abrirParasita(actor)` para uso pela Macro em `packs/macros-extras`.
 */

import {
  MODULE_ID,
  SETTING_COMPENDIOS_LISTA,
  SETTING_COMPENDIOS_MODO,
  SETTING_INCLUIR_MUNDO,
  invalidarCacheIndices,
} from "./catalog-loader.mjs";
import { ParasitaInspectorApp } from "./inspector-app.mjs";
import {
  REGRAS_OPCIONAIS_PADRAO,
  RegrasOpcionaisMenuApp,
  SETTING_REGRAS_OPCIONAIS,
  lerRegrasOpcionais,
} from "./regras-opcionais.mjs";
import { ParasitaSceneAssistantApp } from "./scene-assistant.mjs";
import { ParasitaTreasureApp } from "./treasure-app.mjs";
import {
  SETTING_SYNC_TOKENS,
  registrarHooksSincronizacaoTokens,
  sincronizarTokenDoAtor,
} from "./token-sync.mjs";
import { ParasitaWizardApp } from "./wizard-app.mjs";

const SETTING_ATIVO = "parasitaAtivo";

function estaAtivo() {
  try {
    return Boolean(game.settings.get(MODULE_ID, SETTING_ATIVO));
  } catch {
    return true;
  }
}

export function abrirParasita(actorOpcional = null) {
  if (!estaAtivo()) {
    ui.notifications.warn("ParasitaAleatório está desativado em Configurações do Jogo (Game Settings).");
    return null;
  }

  let actor = actorOpcional;
  if (!actor) {
    const controlado = canvas?.tokens?.controlled?.[0]?.actor;
    if (controlado?.type === "character") {
      actor = controlado;
    } else if (game.user.character?.type === "character") {
      actor = game.user.character;
    } else {
      actor = game.actors.find((a) => a.type === "character" && a.isOwner) || null;
    }
  }

  if (!actor || actor.type !== "character") {
    ui.notifications.warn("Selecione um personagem de jogador (type: character) para abrir o ParasitaAleatório.");
    return null;
  }

  if (!actor.isOwner && !game.user.isGM) {
    ui.notifications.warn(`Você não tem permissão de dono na ficha de ${actor.name}.`);
    return null;
  }

  const app = new ParasitaWizardApp(actor);
  app.render(true);
  return app;
}

export function abrirInspetorParasita(doc, opcoes = {}) {
  if (!estaAtivo()) {
    ui.notifications.warn("ParasitaAleatório está desativado em Configurações do Jogo (Game Settings).");
    return null;
  }
  if (!doc) return null;
  const ehItemEquipavel = doc.documentName === "Item" && ["arma", "equipamento"].includes(doc.type);
  if (!game.user.isGM && !(ehItemEquipavel && doc.isOwner)) {
    ui.notifications.warn("Este recurso do ParasitaAleatório é restrito ao Mestre (ou ao dono da arma/equipamento para Superiores & Encantos).");
    return null;
  }
  const app = new ParasitaInspectorApp(doc, opcoes);
  app.render(true);
  return app;
}

export function abrirAssistenteCena(scene) {
  if (!estaAtivo()) {
    ui.notifications.warn("ParasitaAleatório está desativado em Configurações do Jogo (Game Settings).");
    return null;
  }
  if (!game.user.isGM) {
    ui.notifications.warn("O Assistente de Mapas/Cenas é restrito ao Mestre.");
    return null;
  }
  if (!scene) return null;
  const app = new ParasitaSceneAssistantApp(scene);
  app.render(true);
  return app;
}

export function abrirRoladorTesouros(actorOpcional = null) {
  if (!estaAtivo()) {
    ui.notifications.warn("ParasitaAleatório está desativado em Configurações do Jogo (Game Settings).");
    return null;
  }
  if (!game.user.isGM) {
    ui.notifications.warn("A Rolagem de Tesouros do ParasitaAleatório é restrita ao Mestre.");
    return null;
  }
  const actor = actorOpcional || canvas?.tokens?.controlled?.[0]?.actor || null;
  const app = new ParasitaTreasureApp(actor);
  app.render(true);
  return app;
}

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, SETTING_ATIVO, {
    name: "Ativar ParasitaAleatório",
    hint: "Exibe o botão do Assistente de Criação/Evolução T20+ no cabeçalho das fichas de personagem e habilita a Macro em macros-extras.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register(MODULE_ID, SETTING_REGRAS_OPCIONAIS, {
    name: "Regras Opcionais da Campanha (Dados)",
    scope: "world",
    config: false,
    type: Object,
    default: REGRAS_OPCIONAIS_PADRAO,
  });

  game.settings.registerMenu(MODULE_ID, "regrasOpcionaisMenu", {
    name: "Regras Opcionais da Campanha (Heróis de Arton)",
    label: "Configurar Regras Opcionais",
    hint: "Ative ou desative regras opcionais (Atributos Variados, Raças/Devoções Abertas, Complicações, Idades Variadas, Objetivos, Papéis, Combate Avançado e Estilos de Jogo).",
    icon: "fa-solid fa-sliders",
    type: RegrasOpcionaisMenuApp,
    restricted: true,
  });

  game.settings.register(MODULE_ID, SETTING_SYNC_TOKENS, {
    name: "Sincronização Dinâmica Ficha ↔ Token",
    hint: "Sincroniza automaticamente Nome, Visão (Escuro/Penumbra/Percepção às Cegas), Tamanho e Movimento Terrestre padrão (Foundry v14) entre a ficha e o Token.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register(MODULE_ID, SETTING_COMPENDIOS_MODO, {
    name: "Compêndios Reconhecidos pelo Parasita",
    hint: "Escolha se o ParasitaAleatório lê apenas os compêndios padrão (Base + t20-extras), TODOS os compêndios ativos ou apenas os IDs especificados abaixo.",
    scope: "world",
    config: true,
    type: String,
    choices: {
      padrao: "Padrão (tormenta20 + t20-extras)",
      todos: "Todos os compêndios ativos do Mundo",
      especificos: "Apenas compêndios especificados na lista abaixo",
    },
    default: "padrao",
    onChange: () => invalidarCacheIndices(),
  });

  game.settings.register(MODULE_ID, SETTING_COMPENDIOS_LISTA, {
    name: "Lista de Compêndios Específicos (IDs)",
    hint: "Usado quando o modo acima estiver em 'Apenas compêndios especificados'. Separe os IDs por vírgula ou quebra de linha (ex.: tormenta20.equipamentos, t20-extras.equipamentos-extras, meu-mod.itens).",
    scope: "world",
    config: true,
    type: String,
    default: "",
    onChange: () => invalidarCacheIndices(),
  });

  game.settings.register(MODULE_ID, SETTING_INCLUIR_MUNDO, {
    name: "Reconhecer Todos os Itens do Mundo",
    hint: "Quando ativado, o ParasitaAleatório também reconhece raças, classes, poderes, magias, armas, armaduras, equipamentos, poções e itens mágicos criados diretamente na aba Itens do Mundo.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => invalidarCacheIndices(),
  });

  registrarHooksSincronizacaoTokens();

  // Invalida cache de índices quando itens soltos do Mundo são criados/editados/removidos
  const _aoMudarItemMundo = (item) => {
    if (item && !item.parent) invalidarCacheIndices();
  };
  Hooks.on("createItem", _aoMudarItemMundo);
  Hooks.on("updateItem", _aoMudarItemMundo);
  Hooks.on("deleteItem", _aoMudarItemMundo);

  const mod = game.modules.get(MODULE_ID);
  if (mod) {
    mod.api = {
      ...(mod.api || {}),
      abrirParasita,
      abrirInspetorParasita,
      abrirAssistenteCena,
      abrirRoladorTesouros,
      sincronizarTokenDoAtor,
      lerRegrasOpcionais,
    };
  }

  globalThis.ParasitaAleatorio = {
    abrir: abrirParasita,
    inspetor: abrirInspetorParasita,
    cena: abrirAssistenteCena,
    tesouro: abrirRoladorTesouros,
    sincronizarToken: sincronizarTokenDoAtor,
  };
});

function _adicionarControleV2(controls, action, label, onClick, icon = "fa-solid fa-wand-magic-sparkles") {
  if (controls.some((c) => c.action === action || c.label === label)) return;
  controls.push({
    action,
    icon,
    label,
    onClick,
  });
}

function _adicionarBotaoV1(buttons, cssClass, label, onclick, icon = "fas fa-wand-magic-sparkles") {
  if (buttons.some((b) => b.class === cssClass || b.label === label)) return;
  buttons.unshift({
    label,
    class: cssClass,
    icon,
    onclick,
  });
}

// Foundry VTT v13 / v14 (ApplicationV2) — Fichas de Ator (Personagem -> Wizard; Ameaça/NPC -> Inspetor GM + Tesouro)
Hooks.on("getHeaderControlsActorSheetV2", (sheet, controls) => {
  if (!estaAtivo()) return;
  const actor = sheet?.document;
  if (!actor) return;
  if (actor.type === "character") {
    if (!actor.isOwner && !game.user.isGM) return;
    _adicionarControleV2(controls, "parasita-wizard", "ParasitaAleatório", () => abrirParasita(actor));
  } else if (game.user.isGM) {
    _adicionarControleV2(controls, "parasita-validar-ator", "Parasita (Validar)", () => abrirInspetorParasita(actor), "fa-solid fa-shield-halved");
    if (["npc", "simple"].includes(actor.type)) {
      _adicionarControleV2(controls, "parasita-tesouro-ator", "Parasita (Tesouro)", () => abrirRoladorTesouros(actor), "fa-solid fa-coins");
    }
  }
});

// Fallback V1 para Fichas de Ator (Personagem e Ameaças/NPCs) — cada botão precisa de `class` única no V1!
Hooks.on("getActorSheetHeaderButtons", (sheet, buttons) => {
  if (!estaAtivo()) return;
  const actor = sheet?.actor || sheet?.document;
  if (!actor) return;
  if (actor.type === "character") {
    if (!actor.isOwner && !game.user.isGM) return;
    _adicionarBotaoV1(buttons, "parasita-btn-wizard", "ParasitaAleatório", () => abrirParasita(actor));
  } else if (game.user.isGM) {
    _adicionarBotaoV1(buttons, "parasita-btn-validar-ator", "Parasita (Validar)", () => abrirInspetorParasita(actor), "fas fa-shield-halved");
    if (["npc", "simple"].includes(actor.type)) {
      _adicionarBotaoV1(buttons, "parasita-btn-tesouro-ator", "Tesouro", () => abrirRoladorTesouros(actor), "fas fa-coins");
    }
  }
});

// Itens / Poderes / Magias / Armas / Equipamentos / Consumíveis (V2 e V1)
// GM: acesso completo | Player dono de arma/equipamento: acesso à aba Superiores & Encantos
Hooks.on("getHeaderControlsItemSheetV2", (sheet, controls) => {
  if (!estaAtivo()) return;
  const doc = sheet?.document;
  if (!doc) return;
  if (game.user.isGM) {
    _adicionarControleV2(controls, "parasita-validar-item", "Parasita (Efeitos/Validar)", () => abrirInspetorParasita(doc), "fa-solid fa-bolt");
  } else if (["arma", "equipamento"].includes(doc.type) && doc.isOwner) {
    _adicionarControleV2(
      controls,
      "parasita-superiores-item",
      "Superiores & Encantos",
      () => abrirInspetorParasita(doc, { abaInicial: "superiores" }),
      "fa-solid fa-hammer"
    );
  }
});

Hooks.on("getItemSheetHeaderButtons", (sheet, buttons) => {
  if (!estaAtivo()) return;
  const doc = sheet?.item || sheet?.document;
  if (!doc) return;
  if (game.user.isGM) {
    _adicionarBotaoV1(buttons, "parasita-btn-validar-item", "Parasita", () => abrirInspetorParasita(doc), "fas fa-bolt");
  } else if (["arma", "equipamento"].includes(doc.type) && doc.isOwner) {
    _adicionarBotaoV1(
      buttons,
      "parasita-btn-superiores-item",
      "Superiores",
      () => abrirInspetorParasita(doc, { abaInicial: "superiores" }),
      "fas fa-hammer"
    );
  }
});

// ActiveEffectConfig, Cenas (SceneConfig) & Diários (Foundry v14 ApplicationV2 + V1 fallback)
Hooks.on("getHeaderControlsActiveEffectConfig", (sheet, controls) => {
  if (!estaAtivo() || !game.user.isGM) return;
  const doc = sheet?.document;
  if (!doc) return;
  _adicionarControleV2(controls, "parasita-efeito", "Parasita (Efeitos)", () => abrirInspetorParasita(doc), "fa-solid fa-bolt");
});

Hooks.on("getHeaderControlsSceneConfig", (sheet, controls) => {
  if (!estaAtivo() || !game.user.isGM) return;
  const doc = sheet?.document;
  if (!doc) return;
  _adicionarControleV2(controls, "parasita-cena", "Parasita (Mapa/Grid T20)", () => abrirAssistenteCena(doc), "fa-solid fa-map");
});

Hooks.on("getHeaderControlsJournalEntrySheet", (sheet, controls) => {
  if (!estaAtivo() || !game.user.isGM) return;
  const doc = sheet?.document;
  if (!doc) return;
  _adicionarControleV2(controls, "parasita-journal", "Parasita (Links/Validar)", () => abrirInspetorParasita(doc), "fa-solid fa-link");
});

Hooks.on("getJournalSheetHeaderButtons", (sheet, buttons) => {
  if (!estaAtivo() || !game.user.isGM) return;
  const doc = sheet?.document || sheet?.object;
  if (!doc) return;
  _adicionarBotaoV1(buttons, "parasita-btn-journal", "Parasita", () => abrirInspetorParasita(doc), "fas fa-link");
});

// Rede de segurança genérica ApplicationV2 (cobre subclasses customizadas do sistema tormenta20)
Hooks.on("getHeaderControlsApplicationV2", (app, controls) => {
  if (!estaAtivo()) return;
  const doc = app?.document;
  if (!doc) return;
  if (game.user.isGM) {
    if (doc.documentName === "Scene") {
      _adicionarControleV2(controls, "parasita-cena", "Parasita (Mapa/Grid T20)", () => abrirAssistenteCena(doc), "fa-solid fa-map");
    } else if (doc.documentName === "ActiveEffect") {
      _adicionarControleV2(controls, "parasita-efeito", "Parasita (Efeitos)", () => abrirInspetorParasita(doc), "fa-solid fa-bolt");
    } else if (doc.documentName === "Item") {
      _adicionarControleV2(controls, "parasita-validar-item", "Parasita (Efeitos/Validar)", () => abrirInspetorParasita(doc), "fa-solid fa-bolt");
    } else if (doc.documentName === "JournalEntry") {
      _adicionarControleV2(controls, "parasita-journal", "Parasita (Links/Validar)", () => abrirInspetorParasita(doc), "fa-solid fa-link");
    }
  } else if (doc.documentName === "Item" && ["arma", "equipamento"].includes(doc.type) && doc.isOwner) {
    _adicionarControleV2(
      controls,
      "parasita-superiores-item",
      "Superiores & Encantos",
      () => abrirInspetorParasita(doc, { abaInicial: "superiores" }),
      "fa-solid fa-hammer"
    );
  }
});
