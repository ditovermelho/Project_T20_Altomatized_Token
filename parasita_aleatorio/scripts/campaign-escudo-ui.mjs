/**
 * ParasitaAleatório — Helpers UI do Escudo do Mestre (`campaign-escudo-ui.mjs`)
 * Extraído de `campaign-tools.mjs` para manter o arquivo principal abaixo do limite de linhas.
 *
 * Responsabilidades:
 *  - Normalização e retrocompatibilidade das 6 abas do Escudo do Mestre.
 *  - Configuração do Menu dos Jogadores (`menuPlayersConfig`) com sincronização no Dock.
 *  - Catálogo pesquisável de Condições T20 (enviar no chat / aplicar no token).
 *  - Atalhos diretos 1-clique do Mestre (Loja Especial, Baú & Troca, Descanso, Calendário,
 *    Observar Assistente, Rolador de Tesouros e Hostilidades da Cena).
 */

import { MODULE_ID } from "./text-utils.mjs";
import { obterElementoRaizApp } from "./ui-helpers.mjs";
import { lerMenuPlayersConfig, salvarMenuPlayersConfig } from "./parasita-dock.mjs";
import { CONDICOES_T20, enviarCondicaoNoChat } from "./t20-utilities.mjs";
import { lerGruposJogadores } from "./party-groups.mjs";

export const ABAS_ESCUDO_MESTRE = [
  "ferramentas",
  "regras",
  "deuses",
  "distincoes",
  "ameaca",
  "crafting",
];

const ALIAS_ABAS_ESCUDO = {
  ferramentas: "ferramentas",
  escudo: "ferramentas",
  campanha: "ferramentas",
  regras: "regras",
  core: "regras",
  deuses: "deuses",
  referencia: "deuses",
  distincoes: "distincoes",
  ameaca: "ameaca",
  crafting: "crafting",
};

/**
 * Normaliza qualquer nome de aba (incluindo aliases legados) para uma das 6 abas canônicas
 * do Escudo do Mestre. Padrão: `"ferramentas"`.
 */
export function normalizarAbaEscudo(aba) {
  const chave = String(aba || "").trim().toLowerCase();
  return ALIAS_ABAS_ESCUDO[chave] || "ferramentas";
}

export const MENU_PLAYERS_OPCOES_META = [
  {
    key: "descanso",
    label: "Descanso (Personagem / Grupo)",
    icon: "fa-solid fa-campground",
    hint: "Permite abrir o assistente de descanso e itens de descanso no Dock.",
  },
  {
    key: "montar",
    label: "Montar / Desmontar Token",
    icon: "fa-solid fa-horse",
    hint: "Atalho rápido de montaria e regras de Cavalgar T20.",
  },
  {
    key: "calendario",
    label: "Calendário de Arton",
    icon: "fa-solid fa-calendar-days",
    hint: "Consulta de datas, Dias de Nimb e feriados artonianos.",
  },
  {
    key: "condicoes",
    label: "Condições T20 (Chat / Token)",
    icon: "fa-solid fa-bolt",
    hint: "Consulta rápida das 33 condições oficiais de Tormenta20.",
  },
  {
    key: "regrasRapidas",
    label: "Regras Rápidas T20",
    icon: "fa-solid fa-book-open",
    hint: "Abre diretamente a aba Regras T20 do Escudo do Mestre.",
  },
];

export function prepararContextoMenuPlayers() {
  const cfg = lerMenuPlayersConfig();
  return {
    menuPlayersConfig: cfg,
    menuPlayersOpcoes: MENU_PLAYERS_OPCOES_META.map((item) => ({
      ...item,
      checked: Boolean(cfg[item.key]),
    })),
  };
}

export async function onSalvarMenuPlayersConfig() {
  if (!globalThis.game?.user?.isGM) return;
  const root = obterElementoRaizApp(this.element);
  const novoConfig = {};
  for (const item of MENU_PLAYERS_OPCOES_META) {
    const el = root?.querySelector?.(`input[name="menuPlayer_${item.key}"]`);
    novoConfig[item.key] = Boolean(el?.checked);
  }
  await salvarMenuPlayersConfig(novoConfig);
  globalThis.game?.modules?.get?.(MODULE_ID)?.api?.atualizarDock?.();
  globalThis.ui?.notifications?.info?.("Configuração do Menu dos Jogadores salva e Dock atualizado!");
  this.render();
}

export function prepararContextoCondicoesEscudo(estado) {
  const termo = String(estado?.filtroCondicoes || "").trim().toLowerCase();
  const condicoesEscudo = CONDICOES_T20.filter((c) => {
    if (!termo) return true;
    return `${c.nome} ${c.tipoLabel} ${c.resumo}`.toLowerCase().includes(termo);
  });
  return {
    condicoesEscudo,
    totalCondicoesEscudo: CONDICOES_T20.length,
  };
}

export async function onEnviarCondicaoEscudo(_ev, target) {
  const nome = target?.dataset?.nome || target?.dataset?.id || "";
  if (!nome) return;
  await enviarCondicaoNoChat(nome);
}

export async function onAplicarCondicaoTokenEscudo(_ev, target) {
  const condId = target?.dataset?.id || "";
  if (!condId) return;
  const tokens = globalThis.canvas?.tokens?.controlled || [];
  if (!tokens.length) {
    globalThis.ui?.notifications?.warn?.("Selecione ao menos um token no mapa para aplicar/remover a condição.");
    return;
  }
  for (const t of tokens) {
    if (t.actor?.toggleStatusEffect) {
      await t.actor.toggleStatusEffect(condId);
    }
  }
}

export function onAbrirAtalhoFerramenta(_ev, target) {
  const atalho = String(target?.dataset?.atalho || "").trim();
  const api = globalThis.game?.modules?.get?.(MODULE_ID)?.api;
  if (!atalho || !api) return;

  switch (atalho) {
    case "lojaEspecial": {
      const sel = globalThis.canvas?.tokens?.controlled?.[0]?.actor;
      const mercador =
        (sel?.flags?.[MODULE_ID]?.itemPileT20?.modo === "mercador" ? sel : null) ||
        globalThis.game?.actors?.find?.((a) => a.flags?.[MODULE_ID]?.itemPileT20?.modo === "mercador") ||
        globalThis.game?.actors?.find?.((a) => a.flags?.[MODULE_ID]?.itemPile?.modo === "mercador") ||
        sel ||
        null;
      api.abrirItemPileT20?.(mercador, globalThis.game?.user?.character || null);
      break;
    }
    case "bauTroca": {
      const grupos = lerGruposJogadores();
      const grupoComBau = grupos.find((g) => g.bauAtivo && g.bauActorId);
      const bauAtor =
        (grupoComBau?.bauActorId ? globalThis.game?.actors?.get?.(grupoComBau.bauActorId) : null) ||
        globalThis.game?.actors?.find?.((a) => a.type === "simple") ||
        null;
      api.abrirItemPileT20?.(bauAtor, globalThis.game?.user?.character || null);
      break;
    }
    case "descanso":
      api.abrirUtilitarios?.("descanso");
      break;
    case "calendario":
      api.abrirCalendarioArton?.();
      break;
    case "observarAssistente":
      api.abrirObservadorAssistente?.();
      break;
    case "tesouro":
      api.abrirRoladorTesouros?.();
      break;
    case "hostilidades":
      api.abrirUtilitarios?.("hostilidades");
      break;
    default:
      break;
  }
}
