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
 * Para jogadores (!ehGM), exibe apenas ferramentas às quais o personagem tem acesso real.
 * Função pura para cobertura de testes unitários.
 */
export function obterGruposDock({ ehGM = false, recursos = null } = {}) {
  const rec = recursos || {
    estaSangrandoOuConfuso: ehGM,
    temGolpePessoal: ehGM,
    temTransformacao: ehGM,
    temConvocacao: ehGM,
  };

  const player = [
    { id: "wizard", label: "Assistente T20+ (Ficha do Player em Cena)", icon: "fa-solid fa-user-plus", destaque: true },
    { id: "landingPage", label: "Landing Page (Home, Carrossel de Cartas & Base Interativa)", icon: "fa-solid fa-compass" },
    { id: "descanso", label: "Descanso (Personagem / Grupo + Itens de Descanso)", icon: "fa-solid fa-campground" },
    { id: "calendario", label: "Calendário de Arton (Dias, Nimb & Feriados)", icon: "fa-solid fa-calendar-days" },
    { id: "montar", label: "Montar / Desmontar Token (+ Regras de Cavalgar T20)", icon: "fa-solid fa-horse" },
  ];

  if (ehGM || rec.estaSangrandoOuConfuso || rec.sangrandoOuConfuso) {
    player.push({ id: "turnos", label: "Sangrando & Confuso (Dono do Token)", icon: "fa-solid fa-droplet" });
  }
  if (ehGM || rec.temTransformacao) {
    player.push({ id: "transformacao", label: "Forma Selvagem / Transformação de Token", icon: "fa-solid fa-paw" });
  }
  if (ehGM || rec.temGolpePessoal) {
    player.push({ id: "golpePessoal", label: "Construtor de Golpe Pessoal (T20)", icon: "fa-solid fa-burst" });
  }
  if (ehGM || rec.temConvocacao) {
    player.push({ id: "convocacoes", label: "Minhas Convocações, Parceiros & Familiares", icon: "fa-solid fa-hat-wizard" });
  }

  const gm = ehGM
    ? [
        { id: "novaFicha", label: "Nova Ficha T20 (Jogador, Mestre, Ameaça, Base, Perigo)", icon: "fa-solid fa-file-circle-plus" },
        { id: "condicoes", label: "Condições T20 (Chat / Token)", icon: "fa-solid fa-bolt" },
        { id: "hostilidades", label: "Controle de Hostilidades da Cena (Amigável / Neutro / Hostil)", icon: "fa-solid fa-scale-unbalanced" },
        { id: "iniciativa", label: "Iniciar Combate & Iniciativa Única", icon: "fa-solid fa-shield-halved" },
        { id: "encontros", label: "Encontros Aleatórios, NPCs, Aliados & Familiares", icon: "fa-solid fa-dragon" },
        { id: "tesouro", label: "Rolador de Tesouros T20", icon: "fa-solid fa-coins" },
        { id: "lojaOuPilha", label: "Loja / Mercador / Baú Interativo T20", icon: "fa-solid fa-store" },
        { id: "importarNimb", label: "Importar Ficha do Fichas de Nimb (.json)", icon: "fa-solid fa-file-import" },
        { id: "cena", label: "Assistente de Mapa / Cena T20", icon: "fa-solid fa-map" },
        { id: "campanha", label: "Regras & Ferramentas T20 (Ameaças, Masmorra, Culinária, Escudo, Deuses)", icon: "fa-solid fa-book-open" },
      ]
    : [];

  return { player, gm };
}

/**
 * Mantido por retrocompatibilidade: retorna lista achatada de todos os botões visíveis.
 */
export function obterBotoesDock({ ehGM = false, recursos = null } = {}) {
  const { player, gm } = obterGruposDock({ ehGM, recursos });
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
  const recursos = detectarRecursosDoPersonagem(atorJogadorAtivo);
  const { player, gm } = obterGruposDock({ ehGM, recursos });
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
  const mostrarLinha2 = ehGM || temAmeacas;

  const todosRecolhidos =
    recPlayer &&
    !temAliados &&
    (!ehGM || recGM) &&
    !temAmeacas;

  const dock = document.createElement("aside");
  dock.id = "parasita-floating-dock";
  dock.className = `parasita-dock${todosRecolhidos ? " all-collapsed" : ""}`;
  dock.style.left = `${pos.left}px`;
  dock.style.top = `${pos.top}px`;

  dock.innerHTML = `
    <div class="parasita-dock-sidebar">
      <div class="parasita-dock-handle" title="Arraste para mover o menu do ParasitaAleatório">
        <img src="${escapeHtml(PARASITA_ICON_SM)}" alt="ParasitaAleatório" width="22" height="22" class="parasita-dock-logo" draggable="false" />
      </div>
      ${_renderToggleHtml("player", "Opções de Jogador", "fa-solid fa-user", recPlayer)}
      ${ehGM ? _renderToggleHtml("gm", "Opções do Mestre", "fa-solid fa-crown", recGM) : ""}
    </div>
    <div class="parasita-dock-panels">
      <div class="parasita-dock-row" data-dock-row="player">
        ${_renderGrupoHtml("player", player, recPlayer)}
        ${
          temAliados
            ? `<div class="parasita-dock-subtoggle">${_renderToggleHtml("tokensAliados", "PJs & NPCs Não Hostis", "fa-solid fa-users", recAliados)}</div>
               ${_renderTokensStripHtml("tokensAliados", aliados, recAliados, false)}`
            : ""
        }
      </div>
      ${
        mostrarLinha2
          ? `<div class="parasita-dock-row" data-dock-row="gm">
               ${ehGM ? _renderGrupoHtml("gm", gm, recGM) : ""}
               ${
                 temAmeacas
                   ? `<div class="parasita-dock-subtoggle">${_renderToggleHtml("tokensAmeacas", ehGM ? "Ameaças da Cena" : "Ameaças em Combate", "fa-solid fa-skull", recAmeacas)}</div>
                      ${_renderTokensStripHtml("tokensAmeacas", ameacas, recAmeacas, true)}`
                   : ""
               }
             </div>`
          : ""
      }
    </div>
  `;

  const mapaCampos = {
    player: { campo: "recolhidoPlayer", titulo: "Opções de Jogador" },
    gm: { campo: "recolhidoGM", titulo: "Opções do Mestre" },
    tokensAliados: { campo: "recolhidoTokensAliados", titulo: "PJs & NPCs Não Hostis" },
    tokensAmeacas: { campo: "recolhidoTokensAmeacas", titulo: ehGM ? "Ameaças da Cena" : "Ameaças em Combate" },
  };

  // Recolher / Expandir cada um dos 4 grupos independentemente
  dock.querySelectorAll("[data-dock-toggle]").forEach((btnToggle) => {
    btnToggle.addEventListener("click", async (ev) => {
      ev.stopPropagation();
      const grpKey = btnToggle.dataset.dockToggle;
      const grpEl = dock.querySelector(`[data-dock-group="${grpKey}"]`);
      if (!grpEl) return;
      const recolhido = !grpEl.classList.contains("collapsed");
      grpEl.classList.toggle("collapsed", recolhido);
      btnToggle.classList.toggle("is-open", !recolhido);
      const meta = mapaCampos[grpKey] || { campo: "recolhidoPlayer", titulo: "Grupo" };
      btnToggle.title = recolhido ? `Expandir ${meta.titulo}` : `Recolher ${meta.titulo}`;
      const caret = btnToggle.querySelector(".parasita-dock-caret");
      if (caret) {
        caret.className = `fa-solid ${recolhido ? "fa-caret-right" : "fa-caret-left"} parasita-dock-caret`;
      }
      const grupos = [...dock.querySelectorAll("[data-dock-group]")];
      dock.classList.toggle("all-collapsed", grupos.every((g) => g.classList.contains("collapsed")));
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
