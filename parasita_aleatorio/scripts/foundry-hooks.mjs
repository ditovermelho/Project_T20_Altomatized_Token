/**
 * ParasitaAleatório — Integrações Nativas Foundry VTT v14 ("Parasitismo" de Hooks)
 *
 * 1. `preCreateActor`: garante disposition padrão coerente (character=1 Amigável, simple=0 Neutro, npc/hazard=-1 Hostil).
 * 2. `renderTokenHUD`: atalhos contextuais 1-clique direto no HUD do token (Montar, Transformar, Sangrando, Hostilidade GM).
 * 3. `combatTurn` / `combatRound`: lembrete automático de início de turno para Sangrando, Confuso, Em Chamas e Perigos Complexos.
 * 4. `renderGamePause`: exibe a data atual do Calendário de Arton no banner de pausa.
 * 5. `renderChatMessageHTML`: ativa os botões rápidos de turno (Sangrando, Confuso, Em Chamas).
 */

import { MODULE_ID, escapeHtml, normalizarNome } from "./text-utils.mjs";
import { detectarRecursosDoPersonagem } from "./parasita-dock.mjs";
import { executarMacroConfuso, executarMacroSangrando, ParasitaUtilitiesApp } from "./t20-utilities.mjs";
import { alternarMontariaSelecionados } from "./token-mount.mjs";
import { obterTransformacaoAtiva } from "./token-transform.mjs";
import { formatarDataArton, lerEstadoCalendario } from "./arton-calendar.mjs";

/**
 * Retorna a disposition padrão recomendada para cada tipo de ator T20.
 * Função pura para testes unitários.
 */
export function dispositionPadraoPorTipoAtor(tipo) {
  if (tipo === "character") return 1; // Amigável
  if (tipo === "simple" || tipo === "bases") return 0; // Neutro
  if (tipo === "npc" || tipo === "hazard") return -1; // Hostil
  return 0;
}

/**
 * Detecta alertas de início de turno (Sangrando, Confuso, Em Chamas, Perigo Complexo) para um combatente.
 * Função pura para testes unitários.
 */
export function detectarAlertasInicioTurno(actor) {
  if (!actor) return [];
  const alertas = [];
  const statuses = new Set(Array.from(actor.statuses || []).map(normalizarNome));
  const efeitos = [
    ...Array.from(actor.effects?.values ? actor.effects.values() : actor.effects || []),
    ...Array.from(actor.appliedEffects || []),
  ];
  for (const ef of efeitos) {
    if (ef?.disabled) continue;
    const n = normalizarNome(ef.name);
    if (n.includes("sangrando")) statuses.add("sangrando");
    if (n.includes("confus")) statuses.add("confuso");
    if (n.includes("em chamas") || n.includes("chamas")) statuses.add("em_chamas");
    for (const st of Array.from(ef.statuses || [])) statuses.add(normalizarNome(st));
  }

  if (statuses.has("sangrando")) {
    alertas.push({
      id: "sangrando",
      titulo: "Sangrando (CD 15)",
      texto: "Teste de Constituição CD 15 no início do turno; falha perde 1d6 PV.",
      acaoLabel: "Rolar Sangrando",
      icone: "fa-solid fa-droplet",
    });
  }
  if (statuses.has("confuso")) {
    alertas.push({
      id: "confuso",
      titulo: "Confuso (1d6)",
      texto: "Role 1d6 no início do turno para determinar a ação aleatória.",
      acaoLabel: "Rolar Confuso",
      icone: "fa-solid fa-hurricane",
    });
  }
  if (statuses.has("em_chamas") || statuses.has("emchamas")) {
    alertas.push({
      id: "em_chamas",
      titulo: "Em Chamas (1d6 Fogo)",
      texto: "Sofre 1d6 de dano de fogo no início do turno (ação padrão para apagar).",
      acaoLabel: "Rolar 1d6 Fogo",
      icone: "fa-solid fa-fire",
    });
  }
  if (actor.type === "hazard") {
    alertas.push({
      id: "hazard",
      titulo: "Perigo Complexo — Ação de Rodada",
      texto: "Execute as ações e efeitos do Perigo Complexo nesta rodada.",
      acaoLabel: "Abrir Ficha do Perigo",
      icone: "fa-solid fa-triangle-exclamation",
    });
  }
  return alertas;
}

function _criarBotaoHud(titulo, icone, onClick, ativo = false) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `control-icon parasita-hud-btn${ativo ? " active" : ""}`;
  btn.title = titulo;
  btn.setAttribute("aria-label", titulo);
  btn.innerHTML = `<i class="${icone}"></i>`;
  btn.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    onClick(ev);
  });
  return btn;
}

export function registrarHooksNativosFoundry(estaAtivoFn) {
  // 1. Disposition padrão coerente na criação de novos Atores
  Hooks.on("preCreateActor", (actor, data) => {
    if (!estaAtivoFn()) return;
    const dispInformada = data?.prototypeToken?.disposition;
    if (dispInformada === undefined || dispInformada === null) {
      const padrao = dispositionPadraoPorTipoAtor(actor.type || data?.type);
      actor.updateSource?.({ "prototypeToken.disposition": padrao });
    }
  });

  // 2. Token HUD contextual (Foundry v14)
  Hooks.on("renderTokenHUD", (hud, html) => {
    if (!estaAtivoFn()) return;
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root) return;
    const token = hud?.object;
    const actor = token?.actor;
    if (!token || !actor) return;

    const ehGM = Boolean(game.user?.isGM);
    if (!ehGM && !actor.isOwner) return;

    const colEsq = root.querySelector(".col.left");
    const colDir = root.querySelector(".col.right");
    if (!colEsq || !colDir) return;

    // Evita duplicação caso renderTokenHUD re-renderize sobre o mesmo DOM
    root.querySelectorAll(".parasita-hud-btn").forEach((el) => el.remove());

    const rec = detectarRecursosDoPersonagem(actor);
    const transfAtiva = obterTransformacaoAtiva(token.document);
    const alertas = detectarAlertasInicioTurno(actor);
    const temSangrando = alertas.some((a) => a.id === "sangrando");
    const temConfuso = alertas.some((a) => a.id === "confuso");

    // Montar / Desmontar
    colEsq.appendChild(
      _criarBotaoHud("Parasita: Montar / Desmontar (Cavalgar T20)", "fa-solid fa-horse", () => {
        alternarMontariaSelecionados();
      })
    );

    // Transformação (se tiver poder/magia ou estiver transformado)
    if (ehGM || rec.temTransformacao || transfAtiva) {
      colEsq.appendChild(
        _criarBotaoHud(
          transfAtiva ? `Parasita: Transformado (${transfAtiva.nomeForma})` : "Parasita: Forma Selvagem / Transformação",
          "fa-solid fa-paw",
          () => {
            token.control?.({ releaseOthers: true });
            new ParasitaUtilitiesApp({ abaInicial: "transformacao" }).render(true);
          },
          Boolean(transfAtiva)
        )
      );
    }

    // Sangrando e/ou Confuso (separados corretamente)
    if (temSangrando) {
      colDir.appendChild(
        _criarBotaoHud(
          "Parasita: Rolar Sangrando (Teste de Morte)",
          "fa-solid fa-droplet",
          () => executarMacroSangrando(token, { aplicarPerdaPV: true }),
          true
        )
      );
    }
    if (temConfuso) {
      colDir.appendChild(
        _criarBotaoHud(
          "Parasita: Rolar Ação de Confuso (1d6)",
          "fa-solid fa-hurricane",
          () => executarMacroConfuso(token),
          true
        )
      );
    }

    // GM: Ciclo rápido de hostilidade (Amigável -> Neutro -> Hostil)
    if (ehGM) {
      const dispAtual = Number(token.document?.disposition ?? 0);
      const proximoDisp = dispAtual === 1 ? 0 : dispAtual === 0 ? -1 : 1;
      const labelAtual = dispAtual === 1 ? "Amigável" : dispAtual === 0 ? "Neutro" : dispAtual === -1 ? "Hostil" : "Secreto";
      const labelProx = proximoDisp === 1 ? "Amigável" : proximoDisp === 0 ? "Neutro" : "Hostil";
      colDir.appendChild(
        _criarBotaoHud(
          `Parasita: Hostilidade (${labelAtual} → ${labelProx})`,
          "fa-solid fa-scale-unbalanced",
          async () => {
            await token.document.update({ disposition: proximoDisp });
            game.modules.get(MODULE_ID)?.api?.atualizarDock?.();
          },
          dispAtual === -1
        )
      );
    }
  });

  // 3. Lembrete automático de início de turno (apenas activeGM dispara para não duplicar com múltiplos GMs)
  const _notificarTurno = async (combat) => {
    if (!estaAtivoFn() || !game.users?.activeGM?.isSelf) return;
    const combatant = combat?.combatant;
    const actor = combatant?.actor;
    if (!actor) return;
    const alertas = detectarAlertasInicioTurno(actor);
    if (!alertas.length) return;

    const linhas = alertas
      .map(
        (a) => `
          <div class="parasita-turn-alert-row">
            <span><strong><i class="${a.icone}"></i> ${escapeHtml(a.titulo)}:</strong> ${escapeHtml(a.texto)}</span>
            <button type="button" data-parasita-turn-action="${a.id}" data-token-id="${escapeHtml(combatant.tokenId || "")}" data-actor-id="${escapeHtml(actor.id || "")}" style="white-space:nowrap;">
              ${escapeHtml(a.acaoLabel)}
            </button>
          </div>`
      )
      .join("");

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor, token: combatant.token }),
      content: `
        <div class="parasita-chat-card">
          <h3><i class="fa-solid fa-hourglass-start"></i> Início de Turno — ${escapeHtml(combatant.name || actor.name)}</h3>
          ${linhas}
        </div>
      `,
    });
  };
  Hooks.on("combatTurn", _notificarTurno);
  Hooks.on("combatRound", _notificarTurno);

  // 4. Botões rápidos de início de turno no Chat
  Hooks.on("renderChatMessageHTML", (_message, html) => {
    if (!estaAtivoFn() || !(html instanceof HTMLElement)) return;
    html.querySelectorAll("[data-parasita-turn-action]").forEach((btn) => {
      if (btn.dataset.parasitaTurnBound) return;
      btn.dataset.parasitaTurnBound = "1";
      btn.addEventListener("click", async (ev) => {
        ev.preventDefault();
        const acao = btn.dataset.parasitaTurnAction;
        const tok = (canvas?.tokens?.placeables || []).find((t) => t.id === btn.dataset.tokenId) || null;
        const actor = tok?.actor || game.actors?.get?.(btn.dataset.actorId) || null;
        if (acao === "sangrando") {
          await executarMacroSangrando(tok || (actor ? { name: actor.name, actor } : null), { aplicarPerdaPV: true });
        } else if (acao === "confuso") {
          await executarMacroConfuso(tok || (actor ? { name: actor.name, actor } : null));
        } else if (acao === "em_chamas" && actor) {
          const r = await new Roll("1d6").evaluate();
          const pv = Number(actor.system?.attributes?.pv?.value ?? 0);
          const pvTemp = Math.max(0, Number(actor.system?.attributes?.pv?.temp ?? 0));
          const absorvido = Math.min(pvTemp, r.total);
          const danoRestante = r.total - absorvido;
          if (actor.isOwner || game.user?.isGM) {
            await actor.update({
              "system.attributes.pv.temp": pvTemp - absorvido,
              "system.attributes.pv.value": pv - danoRestante,
            });
          }
          await ChatMessage.create({
            speaker: ChatMessage.getSpeaker({ actor, token: tok?.document }),
            rolls: [r],
            content: `<div class="parasita-chat-card"><strong><i class="fa-solid fa-fire"></i> Em Chamas — ${escapeHtml(actor.name)}:</strong> sofre <strong>${r.total}</strong> de dano de fogo!</div>`,
          });
        } else if (acao === "hazard" && actor) {
          actor.sheet?.render?.(true);
        }
      });
    });
  });

  // 5. Calendário de Arton no Banner de Pausa
  Hooks.on("renderGamePause", (_app, html) => {
    if (!estaAtivoFn()) return;
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root) return;
    try {
      const estadoCal = lerEstadoCalendario();
      const fmt = formatarDataArton(estadoCal);
      const textoData = typeof fmt === "string" ? fmt : fmt?.textoCompleto || "";
      if (!textoData) return;
      const alvoContainer = root.querySelector("figcaption") || root;
      let sub = root.querySelector(".parasita-pause-date");
      if (!sub) {
        sub = document.createElement("div");
        sub.className = "parasita-pause-date";
        sub.style.cssText =
          "display:block; width:100%; text-align:center; font-size:0.82rem; opacity:0.9; margin-top:4px; text-shadow:0 1px 4px #000; letter-spacing:0.03em;";
        alvoContainer.appendChild(sub);
      }
      sub.textContent = `📅 ${textoData}${fmt?.feriado ? ` · ${fmt.feriado}` : ""}`;
    } catch {
      // ignore
    }
  });
}
