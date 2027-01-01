/**
 * ParasitaAleatório — Barra Flutuante Retrátil em 2 Grupos (estilo Monk's TokenBar)
 *
 * - Alça esquerda arrastável (ícone oficial do Parasita)
 * - Grupo Jogador (◀ / ▶ retrátil independente): Assistente T20+, Condições, Descanso,
 *   Sangrando & Confuso, Calendário de Arton e Montar/Desmontar Token.
 * - Grupo Mestre (◀ / ▶ retrátil independente, apenas GM): Rolador de Tesouros,
 *   Tesouro do Combate, Iniciativa / Iniciar Combate, Assistente de Cena, Regras Opcionais e Nova Ficha.
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { PARASITA_ICON_SM } from "./ui-helpers.mjs";
import { detectarGatilhoTransformacao } from "./token-transform.mjs";

export const SETTING_EXIBIR_DOCK = "exibirDockParasita";
export const SETTING_DOCK_ESTADO = "parasitaDockEstado";
export const SETTING_MENU_PLAYERS_CONFIG = "menuPlayersConfig";

export const MENU_PLAYERS_CONFIG_PADRAO = {
  descanso: true,
  montar: true,
  calendario: true,
  condicoes: false,
  regrasRapidas: false,
};

export function lerMenuPlayersConfig(overrideOpcional = null) {
  if (overrideOpcional && typeof overrideOpcional === "object") {
    return { ...MENU_PLAYERS_CONFIG_PADRAO, ...overrideOpcional };
  }
  try {
    const salvo = globalThis.game?.settings?.get?.(MODULE_ID, SETTING_MENU_PLAYERS_CONFIG);
    if (salvo && typeof salvo === "object") {
      return { ...MENU_PLAYERS_CONFIG_PADRAO, ...salvo };
    }
  } catch {
    // Fallback para defaults quando settings ainda não foram registradas
  }
  return { ...MENU_PLAYERS_CONFIG_PADRAO };
}

export async function salvarMenuPlayersConfig(novoConfig = {}) {
  if (!globalThis.game?.user?.isGM) return false;
  const normalizado = {
    descanso: Boolean(novoConfig.descanso),
    montar: Boolean(novoConfig.montar),
    calendario: Boolean(novoConfig.calendario),
    condicoes: Boolean(novoConfig.condicoes),
    regrasRapidas: Boolean(novoConfig.regrasRapidas),
  };
  if (typeof globalThis.game?.settings?.set === "function") {
    await globalThis.game.settings.set(MODULE_ID, SETTING_MENU_PLAYERS_CONFIG, normalizado);
  }
  return normalizado;
}

export const ESTADO_DOCK_PADRAO = {
  left: 110,
  top: 76,
  recolhidoPlayer: false,
  recolhidoGM: false,
  recolhidoTokensAliados: false,
  recolhidoTokensAmeacas: false,
};

/**
 * Coleta e separa os tokens ativos da cena em 2 grupos:
 *  - `aliados`: PJs (`character`) + NPCs não hostis (`disposition >= 0`), visíveis para GM e Players.
 *  - `ameacas`: Ameaças hostis (`disposition < 0` ou `hazard`) — todas para o GM; para Players, apenas
 *    as ameaças visíveis que estejam em combate ativo (`combat`).
 * Função pura para cobertura de testes unitários.
 */
export function coletarTokensAtivosDock({
  tokens = [],
  combat = null,
  ehGM = false,
  monksTokenBarAtivo = false,
  onlineUserIds = null,
  monksTokenIds = null,
} = {}) {
  const combatTokenIds = new Set();
  if (combat?.combatants) {
    const listaC = Array.from(combat.combatants.values ? combat.combatants.values() : combat.combatants);
    for (const c of listaC) {
      if (!ehGM && c?.hidden) continue;
      const tid = c?.tokenId || c?.token?.id;
      if (tid) combatTokenIds.add(tid);
    }
  }

  const usuariosOnline =
    onlineUserIds instanceof Set
      ? onlineUserIds
      : new Set(
          Array.from(globalThis.game?.users || [])
            .filter((u) => u.active && !u.isGM)
            .map((u) => u.id)
        );

  // Tokens efetivamente exibidos na barra do Monk's TokenBar (evita sumir com ativos ou duplicar inativos)
  const idsNoMonks = monksTokenIds instanceof Set ? monksTokenIds : new Set();
  if (monksTokenBarAtivo && !(monksTokenIds instanceof Set)) {
    const listaMonks =
      globalThis.game?.MonksTokenBar?.tokenbar?.tokens ||
      globalThis.ui?.tokenbar?.tokens ||
      [];
    for (const entry of Array.isArray(listaMonks) ? listaMonks : []) {
      const tid = entry?.id || entry?.token?.id || entry?.tokenId;
      if (tid) idsNoMonks.add(tid);
    }
  }

  const aliados = [];
  const ameacas = [];

  for (const tok of tokens || []) {
    const doc = tok?.document || tok;
    const actor = tok?.actor || doc?.actor;
    if (!actor) continue;

    const hidden = Boolean(doc?.hidden);
    if (!ehGM && hidden) continue;

    const id = tok?.id || doc?.id || doc?._id;
    const rawDisp = doc?.disposition ?? actor?.prototypeToken?.disposition;
    const nomeNorm = _normDock(doc?.name || actor.name);
    const ehConvocacaoOuCapanga =
      actor.type === "simple" ||
      /capanga|convoc|familiar|elemental|parceiro|montaria|bau de tesouro/.test(nomeNorm);

    // Respeita SEMPRE hostilidade explícita (-1); só aplica padrão amigável/neutro se rawDisp não estiver definido
    const disposition =
      rawDisp === undefined || rawDisp === null
        ? actor.type === "character"
          ? 1
          : ehConvocacaoOuCapanga
            ? 0
            : actor.type === "npc" || actor.type === "hazard"
              ? -1
              : 0
        : Number(rawDisp);

    // Se Monk's TokenBar já exibe este token, não duplica no Dock do Parasita
    if (monksTokenBarAtivo) {
      if (id && idsNoMonks.has(id)) continue;
      if (idsNoMonks.size === 0 && actor.type === "character" && disposition === 1 && usuariosOnline.size > 0) {
        const ownership = actor.ownership || {};
        const donoOnline = Array.from(usuariosOnline).some((uid) => Number(ownership[uid] || 0) >= 3);
        if (donoOnline) continue;
      }
    }

    const pvVal = Number(actor.system?.attributes?.pv?.value ?? 0);
    const pvMax = Math.max(1, Number(actor.system?.attributes?.pv?.max ?? 1));
    const pvPct = Math.max(0, Math.min(100, Math.round((pvVal / pvMax) * 100)));
    const pmVal = Number(actor.system?.attributes?.pm?.value ?? 0);
    const pmMax = Number(actor.system?.attributes?.pm?.max ?? 0);
    const pmPct = pmMax > 0 ? Math.max(0, Math.min(100, Math.round((pmVal / pmMax) * 100))) : 0;
    const emCombate = Boolean(id && combatTokenIds.has(id));
    const derrotado = Boolean(pvVal <= 0 && actor.system?.attributes?.pv?.max > 0);
    const podeVerNumeros = Boolean(ehGM || actor.isOwner);

    const entrada = {
      id,
      actorId: actor.id,
      name: doc?.name || actor.name || "Token",
      img: doc?.texture?.src || actor.img || "icons/svg/mystery-man.svg",
      type: actor.type,
      disposition,
      hidden,
      emCombate,
      derrotado,
      pvVal,
      pvMax,
      pvPct,
      pmVal,
      pmMax,
      pmPct,
      podeVerNumeros,
      tooltip: podeVerNumeros
        ? `${doc?.name || actor.name} — PV ${pvVal}/${pvMax}${pmMax ? ` · PM ${pmVal}/${pmMax}` : ""}`
        : `${doc?.name || actor.name}`,
    };

    const ehAmeacaHostil =
      actor.type === "hazard" ||
      disposition < 0;

    if (ehAmeacaHostil) {
      if (ehGM || emCombate) {
        ameacas.push(entrada);
      }
    } else if (actor.type === "character" || disposition >= 0) {
      aliados.push(entrada);
    }
  }

  aliados.sort((a, b) => {
    const prioA = a.type === "character" ? 0 : 1;
    const prioB = b.type === "character" ? 0 : 1;
    return prioA - prioB || a.name.localeCompare(b.name, "pt-BR");
  });
  ameacas.sort((a, b) => Number(b.emCombate) - Number(a.emCombate) || a.name.localeCompare(b.name, "pt-BR"));

  return { aliados, ameacas };
}

const _normDock = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const PADROES_CONVOCACAO = [
  "conjurar monstro",
  "conjurar mortos-vivos",
  "conjurar elemental",
  "servo morto-vivo",
  "familiar",
  "melhor amigo",
  "companheiro animal",
  "parceiro",
  "capanga",
  "tomo dos companheiros",
  "convocar",
  "aliado animal",
  "montaria sagrada",
];

/**
 * Detecta dinamicamente quais ferramentas contextuais o personagem do jogador possui acesso.
 * Função pura para testes unitários.
 */
export function detectarRecursosDoPersonagem(actor) {
  if (!actor) {
    return {
      estaSangrandoOuConfuso: false,
      sangrandoOuConfuso: false,
      temGolpePessoal: false,
      temTransformacao: false,
      temConvocacao: false,
      convocacoes: [],
      convocacoesItens: [],
    };
  }

  const statuses = new Set(Array.from(actor.statuses || []).map(_normDock));
  const todosEfeitos = [
    ...Array.from(actor.effects?.values ? actor.effects.values() : actor.effects || []),
    ...Array.from(actor.appliedEffects || []),
  ];
  for (const ef of todosEfeitos) {
    if (ef?.disabled) continue;
    const n = _normDock(ef.name);
    if (n.includes("sangrando")) statuses.add("sangrando");
    if (n.includes("confus")) statuses.add("confuso");
    for (const st of Array.from(ef.statuses || [])) statuses.add(_normDock(st));
  }
  const estaSangrandoOuConfuso = statuses.has("sangrando") || statuses.has("confuso");

  const itens = Array.from(actor.items?.values ? actor.items.values() : actor.items || []);
  let temGolpePessoal = false;
  let temTransformacao = false;
  const convocacoes = [];

  for (const it of itens) {
    const n = _normDock(it?.name);
    if (!n) continue;
    if (n === "golpe pessoal" || n.startsWith("golpe pessoal")) {
      temGolpePessoal = true;
    }
    if (detectarGatilhoTransformacao(it?.name)?.tipo === "transformar") {
      temTransformacao = true;
    }
    if (PADROES_CONVOCACAO.some((p) => n.includes(p)) || _normDock(it?.system?.subtipo).includes("parceiro")) {
      convocacoes.push({ id: it.id, name: it.name, type: it.type, img: it.img || "icons/svg/pawprint.svg" });
    }
  }

  return {
    estaSangrandoOuConfuso,
    sangrandoOuConfuso: estaSangrandoOuConfuso,
    temGolpePessoal,
    temTransformacao,
    temConvocacao: convocacoes.length > 0,
    convocacoes,
    convocacoesItens: convocacoes,
  };
}

/**
 * Retorna os botões do Dock separados nos grupos `player` e `gm`.
 * - Menu Players: `wizard` fixo + itens configuráveis pelo GM (`menuPlayersConfig`) + condicionais automáticos.
 * - Menu GM: 6 botões principais enxutos sem duplicação de telas (`landingPage` exclusiva de GM).
 * Função pura para cobertura de testes unitários.
 */
export function obterGruposDock({ ehGM = false, recursos = null, menuPlayersConfig = null } = {}) {
  const rec = recursos || {};
  const cfg = lerMenuPlayersConfig(menuPlayersConfig);

  const player = [
    { id: "wizard", label: "Ficha / Assistente T20+", icon: "fa-solid fa-user-plus", destaque: true },
  ];

  if (cfg.descanso) {
    player.push({ id: "descanso", label: "Descanso (Personagem / Grupo + Itens de Descanso)", icon: "fa-solid fa-campground" });
  }
  if (cfg.calendario) {
    player.push({ id: "calendario", label: "Calendário de Arton (Dias, Nimb & Feriados)", icon: "fa-solid fa-calendar-days" });
  }
  if (cfg.montar) {
    player.push({ id: "montar", label: "Montar / Desmontar Token (+ Regras de Cavalgar T20)", icon: "fa-solid fa-horse" });
  }
  if (cfg.condicoes) {
    player.push({ id: "condicoes", label: "Condições T20 (Chat / Token)", icon: "fa-solid fa-bolt" });
  }
  if (cfg.regrasRapidas) {
    player.push({ id: "regrasRapidas", label: "Regras Rápidas T20", icon: "fa-solid fa-book-open" });
  }

  // Condicionais automáticos de condição/poder do personagem
  if (rec.estaSangrandoOuConfuso || rec.sangrandoOuConfuso) {
    player.push({ id: "turnos", label: "Sangrando & Confuso (Dono do Token)", icon: "fa-solid fa-droplet" });
  }
  if (rec.temTransformacao) {
    player.push({ id: "transformacao", label: "Forma Selvagem / Transformação de Token", icon: "fa-solid fa-paw" });
  }
  if (rec.temGolpePessoal) {
    player.push({ id: "golpePessoal", label: "Construtor de Golpe Pessoal (T20)", icon: "fa-solid fa-burst" });
  }
  if (rec.temConvocacao) {
    player.push({ id: "convocacoes", label: "Minhas Convocações, Parceiros & Familiares", icon: "fa-solid fa-hat-wizard" });
  }

  // Condicionais de campanha/grupo
  if (!ehGM && rec.lojaAtiva === true) {
    player.push({ id: "loja", label: "Loja T20", icon: "fa-solid fa-store" });
  }
  if (!ehGM && (rec.temBauGrupo === true || rec.temTrocaDisponivel === true)) {
    player.push({ id: "bauGrupo", label: "Baú & Troca do Grupo", icon: "fa-solid fa-box-open" });
  }
  if (rec.temBaseGrupo === true) {
    player.push({ id: "baseDominio", label: "Base & Domínio do Grupo", icon: "fa-solid fa-chess-rook" });
  }

  const gm = ehGM
    ? [
        { id: "landingPage", label: "Landing Page (Home & Carrossel)", icon: "fa-solid fa-compass" },
        { id: "novaFicha", label: "Criar Nova Ficha T20", icon: "fa-solid fa-file-circle-plus" },
        { id: "iniciativa", label: "Iniciativa & Combate", icon: "fa-solid fa-swords" },
        { id: "encontros", label: "Encontros Aleatórios", icon: "fa-solid fa-dice-d20" },
        { id: "cena", label: "Cenas Config (Assistente de Mapa)", icon: "fa-solid fa-map" },
        { id: "campanha", label: "Escudo do Mestre", icon: "fa-solid fa-shield-halved" },
      ]
    : [];

  return { player, gm };
}

/**
 * Mantido por retrocompatibilidade: retorna lista achatada de todos os botões visíveis.
 */
export function obterBotoesDock({ ehGM = false, recursos = null, menuPlayersConfig = null } = {}) {
  const { player, gm } = obterGruposDock({ ehGM, recursos, menuPlayersConfig });
  return [...player, ...gm];
}

export function clampingPosicaoDock(left, top, larguraTela = 1280, alturaTela = 720) {
  const maxX = Math.max(20, Number(larguraTela || 1280) - 80);
  const maxY = Math.max(20, Number(alturaTela || 720) - 80);
  return {
    left: Math.max(8, Math.min(maxX, Math.round(Number(left) || ESTADO_DOCK_PADRAO.left))),
    top: Math.max(8, Math.min(maxY, Math.round(Number(top) || ESTADO_DOCK_PADRAO.top))),
  };
}

function _lerEstadoDock() {
  try {
    const salvo = globalThis.game?.settings?.get?.(MODULE_ID, SETTING_DOCK_ESTADO);
    return { ...ESTADO_DOCK_PADRAO, ...(salvo || {}) };
  } catch {
    return { ...ESTADO_DOCK_PADRAO };
  }
}

async function _salvarEstadoDock(parcial) {
  const atual = _lerEstadoDock();
  const proximo = { ...atual, ...parcial };
  try {
    await globalThis.game?.settings?.set?.(MODULE_ID, SETTING_DOCK_ESTADO, proximo);
  } catch {
    // Ignora caso settings não estejam prontas
  }
  return proximo;
}

function _dockDeveExibir() {
  try {
    const ativo = Boolean(globalThis.game?.settings?.get?.(MODULE_ID, "parasitaAtivo"));
    const exibir = Boolean(globalThis.game?.settings?.get?.(MODULE_ID, SETTING_EXIBIR_DOCK));
    return ativo && exibir;
  } catch {
    return true;
  }
}

export function removerDockParasita() {
  if (typeof document === "undefined") return;
  document.getElementById("parasita-floating-dock")?.remove();
}

function _renderToggleHtml(chaveGrupo, titulo, iconeGrupo, recolhido) {
  const acao = `${recolhido ? "Expandir" : "Recolher"} ${titulo}`;
  return `
    <button type="button" class="parasita-dock-group-toggle${recolhido ? "" : " is-open"}" data-dock-toggle="${chaveGrupo}" aria-expanded="${recolhido ? "false" : "true"}" aria-label="${escapeHtml(acao)}" title="${escapeHtml(acao)}">
      <i class="${escapeHtml(iconeGrupo)}"></i>
      <i class="fa-solid ${recolhido ? "fa-caret-right" : "fa-caret-left"} parasita-dock-caret"></i>
    </button>
  `;
}

function _renderGrupoHtml(chaveGrupo, botoes, recolhido) {
  return `
    <div class="parasita-dock-group${recolhido ? " collapsed" : ""}" data-dock-group="${chaveGrupo}">
      <div class="parasita-dock-grid">
        ${botoes
          .map(
            (b) => `
            <button type="button" class="parasita-dock-btn${b.destaque ? " active" : ""}" data-dock-action="${escapeHtml(b.id)}" aria-label="${escapeHtml(b.label)}" title="${escapeHtml(b.label)}">
              <i class="${escapeHtml(b.icon)}"></i>
            </button>`
          )
          .join("")}
      </div>
    </div>
  `;
}

function _renderTokensStripHtml(chaveGrupo, tokens, recolhido, ehAmeaca = false) {
  return `
    <div class="parasita-dock-group parasita-dock-tokens-group${recolhido ? " collapsed" : ""}" data-dock-group="${chaveGrupo}">
      <div class="parasita-dock-tokens-list">
        ${tokens
          .map((t) => {
            const dispClass =
              t.type === "character"
                ? "disp-pc"
                : t.disposition > 0
                  ? "disp-friendly"
                  : t.disposition < 0
                    ? "disp-hostile"
                    : "disp-neutral";
            const corBarra = t.pvPct > 50 ? "#4caf50" : t.pvPct > 25 ? "#f59e0b" : "#ef4444";
            return `
              <button type="button"
                class="parasita-dock-token-chip ${dispClass}${t.hidden ? " is-hidden" : ""}${t.emCombate ? " in-combat" : ""}${t.derrotado ? " is-defeated" : ""}"
                data-dock-token-id="${escapeHtml(t.id)}"
                title="${escapeHtml(t.tooltip)}&#10;Clique: focar/selecionar · Duplo clique: ficha · Botão direito: alvo">
                <img src="${escapeHtml(t.img)}" alt="${escapeHtml(t.name)}" draggable="false" />
                ${t.podeVerNumeros ? `<span class="parasita-dock-token-bar"><span style="width:${t.pvPct}%; background:${corBarra};"></span></span>` : ""}
                ${t.podeVerNumeros && t.pmMax > 0 ? `<span class="parasita-dock-pm-bar"><span class="parasita-dock-pm-fill" style="width:${t.pmPct}%;"></span></span>` : ""}
                ${ehAmeaca && t.emCombate ? `<span class="parasita-dock-token-badge" title="Em combate"><i class="fa-solid fa-swords"></i></span>` : ""}
              </button>`;
          })
          .join("")}
      </div>
    </div>
  `;
}

/**
 * Monta ou atualiza a barra flutuante retrátil (2 linhas empilhadas:
 * Linha 1: Opções de Jogador + Tokens PJs/NPCs não hostis;
 * Linha 2: Opções do Mestre (GM) + Tokens de Ameaças (GM: todas; Player: em combate)).
 */
export function renderizarDockParasita(acoes = {}) {
  if (typeof document === "undefined") return null;
  removerDockParasita();
  if (!_dockDeveExibir()) return null;

  const ehGM = Boolean(globalThis.game?.user?.isGM);
  const atorJogadorAtivo = ehGM
    ? globalThis.canvas?.tokens?.controlled?.[0]?.actor || globalThis.game?.user?.character || null
    : globalThis.canvas?.tokens?.controlled?.[0]?.actor?.type === "character"
      ? globalThis.canvas.tokens.controlled[0].actor
      : globalThis.game?.user?.character ||
        Array.from(globalThis.game?.actors || []).find((a) => a.type === "character" && a.isOwner) ||
        null;
  const recursosPersonagem = detectarRecursosDoPersonagem(atorJogadorAtivo);
  const recursosGrupo =
    typeof acoes?._obterRecursosGrupo === "function"
      ? acoes._obterRecursosGrupo(atorJogadorAtivo) || {}
      : {};
  const recursos = { ...recursosPersonagem, ...recursosGrupo };
  const menuPlayersConfig = lerMenuPlayersConfig();
  const { player, gm } = obterGruposDock({ ehGM, recursos, menuPlayersConfig });
  const tokensCena = globalThis.canvas?.tokens?.placeables || [];
  const monksTokenBarAtivo = Boolean(globalThis.game?.modules?.get?.("monks-tokenbar")?.active);
  const { aliados, ameacas } = coletarTokensAtivosDock({
    tokens: tokensCena,
    combat: globalThis.game?.combat || null,
    ehGM,
    monksTokenBarAtivo,
  });

  const estado = _lerEstadoDock();
  const pos = clampingPosicaoDock(estado.left, estado.top, window.innerWidth, window.innerHeight);
  const recPlayer = Boolean(estado.recolhidoPlayer);
  const recGM = Boolean(estado.recolhidoGM);
  const recAliados = Boolean(estado.recolhidoTokensAliados);
  const recAmeacas = Boolean(estado.recolhidoTokensAmeacas);

  const temAliados = aliados.length > 0;
  const temAmeacas = ameacas.length > 0;

  const dock = document.createElement("aside");
  dock.id = "parasita-floating-dock";
  dock.className = "parasita-dock";
  dock.style.left = `${pos.left}px`;
  dock.style.top = `${pos.top}px`;

  // Ordem canônica: player -> tokensAliados -> tokensAmeacas -> gm
  // sincronizarLayoutDock() distribui abertos em .parasita-dock-open-area e fechados em .parasita-dock-collapsed-bar:
  //  - dock-mode-collapsed: 0 abertos (grade 2x2 [player|aliados] / [gm|ameacas])
  //  - dock-mode-single-menu: só player ou só mestre aberto (grade clássica 2 colunas + fechados na barra)
  //  - dock-mode-partial: 2–3 abertos (menu em 2 fileiras de 5 ícones + NPCs/Ameaças abaixo + fechados na barra)
  //  - dock-mode-all4: todos os 4 abertos (4 fileiras horizontais empilhadas: player -> npc -> ameaça -> mestre)
  dock.innerHTML = `
    <div class="parasita-dock-rail">
      <div class="parasita-dock-handle" title="Arraste para mover o menu do ParasitaAleatório">
        <img src="${escapeHtml(PARASITA_ICON_SM)}" alt="ParasitaAleatório" width="22" height="22" class="parasita-dock-logo" draggable="false" />
      </div>
      <div class="parasita-dock-collapsed-bar"></div>
    </div>
    <div class="parasita-dock-open-area">
      <div class="parasita-dock-unit" data-dock-unit="player" data-dock-order="1">
        ${_renderToggleHtml("player", "Opções de Jogador", "fa-solid fa-user", recPlayer)}
        ${_renderGrupoHtml("player", player, recPlayer)}
      </div>
      ${
        temAliados
          ? `<div class="parasita-dock-unit" data-dock-unit="tokensAliados" data-dock-order="2">
               ${_renderToggleHtml("tokensAliados", "PJs & NPCs Não Hostis", "fa-solid fa-users", recAliados)}
               ${_renderTokensStripHtml("tokensAliados", aliados, recAliados, false)}
             </div>`
          : ""
      }
      ${
        temAmeacas
          ? `<div class="parasita-dock-unit" data-dock-unit="tokensAmeacas" data-dock-order="3">
               ${_renderToggleHtml("tokensAmeacas", ehGM ? "Ameaças da Cena" : "Ameaças em Combate", "fa-solid fa-skull", recAmeacas)}
               ${_renderTokensStripHtml("tokensAmeacas", ameacas, recAmeacas, true)}
             </div>`
          : ""
      }
      ${
        ehGM
          ? `<div class="parasita-dock-unit" data-dock-unit="gm" data-dock-order="4">
               ${_renderToggleHtml("gm", "Opções do Mestre", "fa-solid fa-crown", recGM)}
               ${_renderGrupoHtml("gm", gm, recGM)}
             </div>`
          : ""
      }
    </div>
  `;

  const collapsedBar = dock.querySelector(".parasita-dock-collapsed-bar");
  const openArea = dock.querySelector(".parasita-dock-open-area");
  const allUnits = [...dock.querySelectorAll(".parasita-dock-unit")].sort(
    (a, b) => Number(a.dataset.dockOrder) - Number(b.dataset.dockOrder)
  );

  const sincronizarLayoutDock = () => {
    const abertos = [];
    const fechados = [];
    for (const unit of allUnits) {
      const grp = unit.querySelector("[data-dock-group]");
      if (grp && !grp.classList.contains("collapsed")) abertos.push(unit);
      else fechados.push(unit);
    }

    for (const unit of fechados) collapsedBar.appendChild(unit);
    for (const unit of abertos) openArea.appendChild(unit);

    const isAllCollapsed = abertos.length === 0;
    const isAllFourOpen = allUnits.length >= 4 && abertos.length === allUnits.length;
    const isSingleMenu =
      abertos.length === 1 &&
      (abertos[0].dataset.dockUnit === "player" || abertos[0].dataset.dockUnit === "gm");
    const isPartial = !isAllCollapsed && !isAllFourOpen && !isSingleMenu;

    dock.classList.toggle("all-collapsed", isAllCollapsed);
    dock.classList.toggle("dock-mode-collapsed", isAllCollapsed);
    dock.classList.toggle("dock-mode-single-menu", isSingleMenu);
    dock.classList.toggle("dock-mode-partial", isPartial);
    dock.classList.toggle("dock-mode-all4", isAllFourOpen);
    dock.classList.toggle("all-four-open", isAllFourOpen);
  };
  sincronizarLayoutDock();

  const mapaCampos = {
    player: { campo: "recolhidoPlayer", titulo: "Opções de Jogador" },
    gm: { campo: "recolhidoGM", titulo: "Opções do Mestre" },
    tokensAliados: { campo: "recolhidoTokensAliados", titulo: "PJs & NPCs Não Hostis" },
    tokensAmeacas: { campo: "recolhidoTokensAmeacas", titulo: ehGM ? "Ameaças da Cena" : "Ameaças em Combate" },
  };

  // Recolher / Expandir cada um dos 4 grupos independentemente com ajuste dinâmico
  dock.querySelectorAll("[data-dock-toggle]").forEach((btnToggle) => {
    btnToggle.addEventListener("click", async (ev) => {
      ev.stopPropagation();
      const grpKey = btnToggle.dataset.dockToggle;
      const grpEl = dock.querySelector(`[data-dock-group="${grpKey}"]`);
      if (!grpEl) return;
      const recolhido = !grpEl.classList.contains("collapsed");
      grpEl.classList.toggle("collapsed", recolhido);
      btnToggle.classList.toggle("is-open", !recolhido);
      btnToggle.setAttribute("aria-expanded", recolhido ? "false" : "true");
      const meta = mapaCampos[grpKey] || { campo: "recolhidoPlayer", titulo: "Grupo" };
      btnToggle.title = recolhido ? `Expandir ${meta.titulo}` : `Recolher ${meta.titulo}`;
      const caret = btnToggle.querySelector(".parasita-dock-caret");
      if (caret) {
        caret.className = `fa-solid ${recolhido ? "fa-caret-right" : "fa-caret-left"} parasita-dock-caret`;
      }
      sincronizarLayoutDock();
      await _salvarEstadoDock({ [meta.campo]: recolhido });
    });
  });

  // Interações nos chips de Token (clique: focar/selecionar; duplo clique: ficha; botão direito: alvo)
  dock.querySelectorAll("[data-dock-token-id]").forEach((chip) => {
    const tokenId = chip.dataset.dockTokenId;
    const obterToken = () => globalThis.canvas?.tokens?.get?.(tokenId) || null;

    chip.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const tok = obterToken();
      if (!tok) return;
      if (tok.isOwner || ehGM) tok.control?.({ releaseOthers: !ev.shiftKey });
      globalThis.canvas?.animatePan?.({ x: tok.center?.x ?? tok.x, y: tok.center?.y ?? tok.y, duration: 250 });
    });

    chip.addEventListener("dblclick", (ev) => {
      ev.stopPropagation();
      const tok = obterToken();
      if (tok?.actor && (tok.actor.isOwner || ehGM)) {
        tok.actor.sheet?.render?.(true);
      }
    });

    chip.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const tok = obterToken();
      if (tok?.setTarget) {
        tok.setTarget(!tok.isTargeted, { releaseOthers: !ev.shiftKey });
      }
    });
  });

  // Arrastar pela alça esquerda
  const handle = dock.querySelector(".parasita-dock-handle");
  handle?.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    const startX = ev.clientX;
    const startY = ev.clientY;
    const origLeft = parseFloat(dock.style.left) || pos.left;
    const origTop = parseFloat(dock.style.top) || pos.top;
    dock.classList.add("dragging");

    const onMove = (mv) => {
      const novo = clampingPosicaoDock(
        origLeft + (mv.clientX - startX),
        origTop + (mv.clientY - startY),
        window.innerWidth,
        window.innerHeight
      );
      dock.style.left = `${novo.left}px`;
      dock.style.top = `${novo.top}px`;
    };

    const onUp = async () => {
      dock.classList.remove("dragging");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      await _salvarEstadoDock({
        left: parseFloat(dock.style.left) || origLeft,
        top: parseFloat(dock.style.top) || origTop,
      });
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  });

  // Disparar ações dos botões
  dock.addEventListener("click", (ev) => {
    const btn = ev.target.closest("button[data-dock-action]");
    if (!btn) return;
    const act = btn.dataset.dockAction;
    const fn = acoes[act];
    if (typeof fn === "function") fn();
  });

  document.body.appendChild(dock);
  return dock;
}
