/**
 * ParasitaAleatório — Ponto de Entrada do Módulo (`t20-extras`)
 *
 * - Registra a configuração `t20-extras.parasitaAtivo` em Game Settings (ativar/desativar sem tocar nos compêndios).
 * - Acopla o botão "ParasitaAleatório" no cabeçalho das fichas de Personagem (Foundry v14 ApplicationV2 e fallback v12/v13).
 * - Expõe `game.modules.get("t20-extras").api.abrirParasita(actor)` para uso pela Macro em `packs/macros-extras`.
 */

import { MODULE_ID } from "./catalog-loader.mjs";
import {
  REGRAS_OPCIONAIS_PADRAO,
  RegrasOpcionaisMenuApp,
  SETTING_REGRAS_OPCIONAIS,
  lerRegrasOpcionais,
} from "./regras-opcionais.mjs";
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
    const controlado = canvas.tokens?.controlled?.[0]?.actor;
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

  const mod = game.modules.get(MODULE_ID);
  if (mod) {
    mod.api = {
      ...(mod.api || {}),
      abrirParasita,
      lerRegrasOpcionais,
    };
  }

  globalThis.ParasitaAleatorio = { abrir: abrirParasita };
});

// Foundry VTT v13 / v14 (ApplicationV2)
Hooks.on("getHeaderControlsActorSheetV2", (sheet, controls) => {
  if (!estaAtivo()) return;
  const actor = sheet?.document;
  if (!actor || actor.type !== "character") return;
  if (!actor.isOwner && !game.user.isGM) return;

  controls.push({
    icon: "fa-solid fa-wand-magic-sparkles",
    label: "ParasitaAleatório",
    onClick: () => abrirParasita(actor),
  });
});

// Fallback para fichas V1 (v12 / compatibilidade)
Hooks.on("getActorSheetHeaderButtons", (sheet, buttons) => {
  if (!estaAtivo()) return;
  const actor = sheet?.actor || sheet?.document;
  if (!actor || actor.type !== "character") return;
  if (!actor.isOwner && !game.user.isGM) return;

  buttons.unshift({
    label: "ParasitaAleatório",
    class: "parasita-aleatorio-btn",
    icon: "fas fa-wand-magic-sparkles",
    onclick: () => abrirParasita(actor),
  });
});
