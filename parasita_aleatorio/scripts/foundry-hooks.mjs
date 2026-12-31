/**
 * ParasitaAleatório — Integrações Nativas Foundry VTT v14 ("Parasitismo" de Hooks)
 *
 * 1. `preCreateActor`: garante disposition padrão coerente (character=1 Amigável, simple=0 Neutro, npc/hazard=-1 Hostil).
 * 2. `renderTokenHUD`: atalhos contextuais 1-clique direto no HUD do token (Montar, Transformar, Sangrando, Hostilidade GM).
 * 3. `combatTurn` / `combatRound`: lembrete automático de início de turno para Sangrando, Confuso, Em Chamas e Perigos Complexos.
 * 4. `renderGamePause`: exibe a data atual do Calendário de Arton no banner de pausa.
 * 5. `renderChatMessageHTML`: ativa botões rápidos de turno (Sangrando, Confuso, Em Chamas) e barra 1-clique de Dano/Metade/RD/Cura.
 * 6. `createMeasuredTemplate`: auto-seleção de alvos (targets) para tokens dentro da área de `circle`, `cone`, `ray` e `rect`.
 */

import { MODULE_ID, escapeHtml, normalizarNome, normalizarTexto } from "./text-utils.mjs";
import { detectarRecursosDoPersonagem } from "./parasita-dock.mjs";
import { executarMacroConfuso, executarMacroSangrando, ParasitaUtilitiesApp } from "./t20-utilities.mjs";
import { alternarMontariaSelecionados } from "./token-mount.mjs";
import { obterTransformacaoAtiva } from "./token-transform.mjs";
import { formatarDataArton, lerEstadoCalendario } from "./arton-calendar.mjs";
import { aplicarDanoComResistenciaT20 } from "./t20-combat-automations.mjs";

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

function _centroDoToken(token, gridSize) {
  if (token?.center && Number.isFinite(token.center.x) && Number.isFinite(token.center.y)) {
    return { x: Number(token.center.x), y: Number(token.center.y) };
  }
  if (Number.isFinite(token?.x) && Number.isFinite(token?.y) && Number.isFinite(token?.w) && Number.isFinite(token?.h)) {
    return { x: Number(token.x) + Number(token.w) / 2, y: Number(token.y) + Number(token.h) / 2 };
  }
  const doc = token?.document || token || {};
  const w = Number(doc.width ?? 1) * gridSize;
  const h = Number(doc.height ?? 1) * gridSize;
  return { x: Number(doc.x ?? 0) + w / 2, y: Number(doc.y ?? 0) + h / 2 };
}

/**
 * Filtra os tokens cujo centro está contido na área de um MeasuredTemplate (`circle`, `cone`, `ray`, `rect`).
 * Função pura para testes unitários.
 */
export function filtrarTokensNoTemplate(template, tokens = [], gridSize = 100, gridDistance = 1.5) {
  if (!template || !Array.isArray(tokens) || !tokens.length) return [];
  const gs = Math.max(1, Number(gridSize || 100));
  const gd = Math.max(0.01, Number(gridDistance || 1.5));
  const pxPerUnit = gs / gd;

  const tipo = String(template.t || "").toLowerCase();
  const tx = Number(template.x ?? 0);
  const ty = Number(template.y ?? 0);
  const distPx = Math.max(0, Number(template.distance ?? 0) * pxPerUnit);
  const dirDeg = Number(template.direction ?? 0);
  const dirRad = (dirDeg * Math.PI) / 180;
  const EPS = 1e-6;

  return tokens.filter((tok) => {
    if (!tok) return false;
    const { x: cx, y: cy } = _centroDoToken(tok, gs);
    const dx = cx - tx;
    const dy = cy - ty;

    if (tipo === "circle") {
      return Math.hypot(dx, dy) <= distPx + EPS;
    }

    if (tipo === "cone") {
      const dist = Math.hypot(dx, dy);
      if (dist > distPx + EPS) return false;
      if (dist <= EPS) return true;
      const coneAngle = Math.max(0, Number(template.angle ?? 53.13));
      const angDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      const diff = ((angDeg - dirDeg + 540) % 360) - 180;
      return Math.abs(diff) <= coneAngle / 2 + EPS;
    }

    if (tipo === "ray") {
      const ux = Math.cos(dirRad);
      const uy = Math.sin(dirRad);
      const proj = dx * ux + dy * uy;
      const perp = Math.abs(-dx * uy + dy * ux);
      const halfW = (Math.max(0, Number(template.width || gd)) * pxPerUnit) / 2;
      return proj >= -EPS && proj <= distPx + EPS && perp <= halfW + EPS;
    }

    if (tipo === "rect") {
      const rx = Math.cos(dirRad) * distPx;
      const ry = Math.sin(dirRad) * distPx;
      const minX = Math.min(tx, tx + rx);
      const maxX = Math.max(tx, tx + rx);
      const minY = Math.min(ty, ty + ry);
      const maxY = Math.max(ty, ty + ry);
      return cx >= minX - EPS && cx <= maxX + EPS && cy >= minY - EPS && cy <= maxY + EPS;
    }

    return false;
  });
}

const TIPOS_DANO_T20 = [
  "acido",
  "corte",
  "eletricidade",
  "essencia",
  "fogo",
  "frio",
  "impacto",
  "luz",
  "perfuracao",
  "psiquico",
  "trevas",
  "veneno",
];

function _detectarTipoDanoTexto(texto) {
  const norm = normalizarTexto(texto);
  if (!norm) return "";
  for (const tipo of TIPOS_DANO_T20) {
    if (norm.includes(tipo)) return tipo;
  }
  return "";
}

/**
 * Detecta se uma ChatMessage contém uma rolagem de dano do sistema `tormenta20` e extrai `{ total, tipoDano }`.
 * Retorna `null` para cards comuns (diálogo, perícia, ataque sem dano, lembretes de turno).
 * Função pura para testes unitários.
 */
export function extrairDanoDeMensagemChat(message, html = null) {
  if (!message && !html) return null;

  // 1. Rolls estruturados (Foundry v14 / tormenta20)
  const rolls = Array.isArray(message?.rolls) ? message.rolls : [];
  let totalRolls = 0;
  let tipoRolls = "";
  for (const r of rolls) {
    const tipoOpt = normalizarNome(r?.options?.type || r?.options?.t20Type || "");
    const flavorRoll = String(r?.options?.flavor || r?.options?.title || "");
    const ehDano =
      tipoOpt === "damage" ||
      tipoOpt === "dano" ||
      /\bdano\b|\bdamage\b/i.test(flavorRoll);
    if (ehDano) {
      const val = Math.floor(Number(r?.total ?? 0));
      if (val > 0) {
        totalRolls += val;
        if (!tipoRolls) {
          tipoRolls = normalizarNome(r?.options?.damageType || r?.options?.tipoDano || "") || _detectarTipoDanoTexto(flavorRoll);
        }
      }
    }
  }
  if (totalRolls > 0) {
    return { total: totalRolls, tipoDano: tipoRolls };
  }

  // 2. Flag explícita de dano no tormenta20
  const flagDano = Number(message?.flags?.tormenta20?.dano ?? message?.flags?.tormenta20?.damageTotal ?? 0);
  if (Number.isFinite(flagDano) && flagDano > 0) {
    const tipoFlag = normalizarNome(message?.flags?.tormenta20?.tipoDano || message?.flags?.tormenta20?.damageType || "");
    return { total: Math.floor(flagDano), tipoDano: tipoFlag };
  }

  // 3. Inspeção de DOM (HTMLElement) quando fornecido
  if (html && typeof html.querySelector === "function") {
    const elAttr = html.querySelector("[data-damage-total], [data-dano]");
    if (elAttr) {
      const v = Math.floor(Number(elAttr.getAttribute("data-damage-total") || elAttr.getAttribute("data-dano") || 0));
      if (v > 0) {
        const tipoAttr = normalizarNome(elAttr.getAttribute("data-damage-type") || elAttr.getAttribute("data-tipo-dano") || "");
        return { total: v, tipoDano: tipoAttr || _detectarTipoDanoTexto(elAttr.textContent || "") };
      }
    }
    const blocoDano = html.querySelector(".roll--dano, .damage-roll, .dice-roll.dano");
    if (blocoDano) {
      const totalEl = blocoDano.querySelector(".dice-total");
      const v = Math.floor(Number(String(totalEl?.textContent || "").replace(/[^\d.-]/g, "")));
      if (v > 0) {
        return { total: v, tipoDano: _detectarTipoDanoTexto(blocoDano.textContent || "") };
      }
    }
    const rollsDom = html.querySelectorAll?.(".dice-roll") || [];
    for (const rEl of rollsDom) {
      const flavorEl = rEl.querySelector?.(".dice-flavor, .flavor-text") || rEl.previousElementSibling;
      const flavorTxt = String(flavorEl?.textContent || "");
      if (/\bdano\b|\bdamage\b/i.test(flavorTxt)) {
        const totalEl = rEl.querySelector?.(".dice-total");
        const v = Math.floor(Number(String(totalEl?.textContent || "").replace(/[^\d.-]/g, "")));
        if (v > 0) {
          return { total: v, tipoDano: _detectarTipoDanoTexto(flavorTxt) };
        }
      }
    }
  }

  // 4. Inspeção de string HTML (html string ou message.content)
  const rawHtml = typeof html === "string" ? html : String(message?.content || "");
  if (rawHtml) {
    const mAttr = rawHtml.match(/data-(?:damage-total|dano)=["'](\d+)["']/i);
    if (mAttr) {
      const v = Math.floor(Number(mAttr[1]));
      if (v > 0) {
        const mTipo = rawHtml.match(/data-(?:damage-type|tipo-dano)=["']([^"']+)["']/i);
        return { total: v, tipoDano: normalizarNome(mTipo?.[1] || "") || _detectarTipoDanoTexto(rawHtml) };
      }
    }
    const mBloco = rawHtml.match(/class=["'][^"']*(?:roll--dano|damage-roll|dice-roll\s+dano)[^"']*["'][\s\S]*?class=["'][^"']*dice-total[^"']*["'][^>]*>\s*(\d+)/i);
    if (mBloco) {
      const v = Math.floor(Number(mBloco[1]));
      if (v > 0) return { total: v, tipoDano: _detectarTipoDanoTexto(rawHtml) };
    }
    const mFlavor = rawHtml.match(/class=["'][^"']*(?:dice-flavor|flavor-text)[^"']*["'][^>]*>([^<]*\b(?:dano|damage)\b[^<]*)<[\s\S]*?class=["'][^"']*dice-total[^"']*["'][^>]*>\s*(\d+)/i);
    if (mFlavor) {
      const v = Math.floor(Number(mFlavor[2]));
      if (v > 0) return { total: v, tipoDano: _detectarTipoDanoTexto(mFlavor[1]) };
    }
  }

  // 5. Fallback: flavor da mensagem mencionando dano + primeiro roll positivo
  const msgFlavor = String(message?.flavor || "");
  if (/\bdano\b|\bdamage\b/i.test(msgFlavor) && rolls.length > 0) {
    const v = Math.floor(Number(rolls[0]?.total ?? 0));
    if (v > 0) {
      return { total: v, tipoDano: _detectarTipoDanoTexto(msgFlavor) };
    }
  }

  return null;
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

  // 4. Botões rápidos de início de turno e barra de Dano/Metade/RD/Cura no Chat
  Hooks.on("renderChatMessageHTML", (message, html) => {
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

    // Barra discreta de aplicação rápida de Dano / Metade / Com RD / Curar
    const danoInfo = extrairDanoDeMensagemChat(message, html);
    if (danoInfo && danoInfo.total > 0 && !html.querySelector(".parasita-damage-bar")) {
      const container = html.querySelector(".message-content") || html;
      const bar = document.createElement("div");
      bar.className = "parasita-damage-bar";
      bar.style.cssText =
        "display:flex; flex-wrap:wrap; gap:4px; margin-top:6px; padding-top:4px; border-top:1px solid rgba(128,128,128,0.25); font-size:0.78rem;";
      const botoes = [
        { mode: "full", label: "Aplicar Dano", icon: "fa-solid fa-burst", title: `Aplicar ${danoInfo.total} de dano` },
        { mode: "half", label: "Metade", icon: "fa-solid fa-divide", title: `Aplicar ${Math.floor(danoInfo.total / 2)} de dano (metade)` },
        { mode: "rd", label: "Com RD", icon: "fa-solid fa-shield-halved", title: "Aplicar dano considerando RD/Resistências do alvo" },
        { mode: "heal", label: "Curar", icon: "fa-solid fa-heart-pulse", title: `Curar ${danoInfo.total} PV` },
      ];
      for (const b of botoes) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.parasitaDmgMode = b.mode;
        btn.title = b.title;
        btn.style.cssText = "flex:1 1 auto; padding:2px 6px; font-size:0.75rem; line-height:1.3;";
        btn.innerHTML = `<i class="${b.icon}"></i> ${b.label}`;
        btn.addEventListener("click", async (ev) => {
          ev.preventDefault();
          const targets = Array.from(game.user?.targets || []);
          const alvos = targets.length ? targets : canvas?.tokens?.controlled || [];
          if (!alvos.length) {
            ui.notifications?.warn("Selecione ou marque como alvo ao menos um token.");
            return;
          }
          for (const tok of alvos) {
            const actor = tok?.actor;
            if (!actor || (!actor.isOwner && !game.user?.isGM)) continue;
            const pv = Number(actor.system?.attributes?.pv?.value ?? 0);
            const pvMax = Number(actor.system?.attributes?.pv?.max ?? pv);
            const pvTemp = Math.max(0, Number(actor.system?.attributes?.pv?.temp ?? 0));
            if (b.mode === "heal") {
              const novoPv = pvMax > 0 ? Math.min(pvMax, pv + danoInfo.total) : pv + danoInfo.total;
              await actor.update({ "system.attributes.pv.value": novoPv });
              continue;
            }
            const bruto = b.mode === "half" ? Math.floor(danoInfo.total / 2) : danoInfo.total;
            let optsRes = { rd: 0, vulneravel: false, imune: false };
            if (b.mode === "rd") {
              const resObj = actor.system?.tracos?.resistencias || {};
              const resTipo = danoInfo.tipoDano ? resObj[danoInfo.tipoDano] : null;
              const rdGeral = Number(resObj.dano?.value ?? 0);
              const rdTipo = Number(resTipo?.value ?? 0);
              optsRes = {
                rd: Math.max(rdGeral, rdTipo),
                vulneravel: Boolean(resTipo?.vulnerabilidade),
                imune: Boolean(resTipo?.imunidade),
              };
            }
            const { danoFinal } = aplicarDanoComResistenciaT20(bruto, optsRes);
            const absorvido = Math.min(pvTemp, danoFinal);
            const restante = danoFinal - absorvido;
            await actor.update({
              "system.attributes.pv.temp": pvTemp - absorvido,
              "system.attributes.pv.value": pv - restante,
            });
          }
        });
        bar.appendChild(btn);
      }
      container.appendChild(bar);
    }
  });

  // 5. Auto-seleção de alvos (targets) ao posicionar MeasuredTemplate (apenas para o autor)
  Hooks.on("createMeasuredTemplate", (templateDoc, _options, userId) => {
    if (!estaAtivoFn()) return;
    if (game.user?.id && userId && userId !== game.user.id) return;
    const placeables = canvas?.tokens?.placeables || [];
    if (!placeables.length) return;
    const gridSize = Number(canvas?.grid?.size || canvas?.scene?.grid?.size || 100);
    const gridDistance = Number(canvas?.grid?.distance || canvas?.scene?.grid?.distance || 1.5);
    const atingidos = filtrarTokensNoTemplate(templateDoc, placeables, gridSize, gridDistance);
    if (!atingidos.length) return;
    const ids = atingidos.map((t) => t.id).filter(Boolean);
    if (typeof game.user?.updateTokenTargets === "function") {
      game.user.updateTokenTargets(ids);
      game.user.broadcastActivity?.({ targets: ids });
    } else {
      atingidos.forEach((t, idx) => t.setTarget?.(true, { releaseOthers: idx === 0 }));
    }
  });

  // 6. Calendário de Arton no Banner de Pausa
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
