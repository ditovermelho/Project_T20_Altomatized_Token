/**
 * ParasitaAleatório — Agrupador Expansível de Condições no Token (Foundry VTT v14)
 *
 * Quando um token possui 2 ou mais condições/efeitos visíveis, substitui a grade poluída
 * de ícones sobre o token por UM único badge clicável (`✦ N`).
 * Ao clicar no badge, abre um popover flutuante listando todas as condições ativas com
 * ícone, nome, envio de regra no Chat, remoção rápida e opção de expandir/recolher no token.
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { enviarCondicaoNoChat } from "./t20-utilities.mjs";

export const SETTING_AGRUPAR_CONDICOES = "agruparCondicoesToken";
export const LIMIAR_AGRUPAMENTO_CONDICOES = 2;

const _tokensExpandidos = new Set();
let _popoverAtual = null;
let _fecharListener = null;

function _estaHabilitado() {
  try {
    return Boolean(globalThis.game?.settings?.get?.(MODULE_ID, SETTING_AGRUPAR_CONDICOES));
  } catch {
    return true;
  }
}

/**
 * Coleta todas as condições/efeitos ativos exibíveis de um token/ator.
 * Função pura e testável em Node.js.
 */
export function coletarCondicoesAtivasDoToken(token) {
  const actor = token?.actor;
  if (!actor) return [];

  const efeitos = Array.from(actor.appliedEffects || actor.effects?.values?.() || actor.effects || []);
  const lista = [];
  const vistos = new Set();

  for (const ef of efeitos) {
    if (!ef || ef.disabled) continue;
    const statuses = Array.from(ef.statuses || []);
    const ehVisivel = Boolean(statuses.length || ef.isTemporary || ef.duration?.rounds || ef.duration?.seconds);
    if (!ehVisivel) continue;
    const chave = ef.id || `${ef.name}:${statuses.join(",")}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);

    const rodadas = ef.duration?.remaining ?? ef.duration?.rounds ?? null;
    lista.push({
      id: ef.id || "",
      name: String(ef.name || statuses[0] || "Condição"),
      img: ef.img || ef.icon || "icons/svg/aura.svg",
      statusIds: statuses,
      durationLabel: rodadas ? `${rodadas} rod.` : "",
    });
  }
  return lista;
}

export function fecharPopoverCondicoes() {
  if (_popoverAtual) {
    _popoverAtual.remove();
    _popoverAtual = null;
  }
  if (_fecharListener && typeof document !== "undefined") {
    document.removeEventListener("pointerdown", _fecharListener, true);
    document.removeEventListener("keydown", _fecharListener, true);
    _fecharListener = null;
  }
}

export function abrirPopoverCondicoesToken(token, event = null) {
  if (typeof document === "undefined" || !token) return;
  fecharPopoverCondicoes();

  const condicoes = coletarCondicoesAtivasDoToken(token);
  const podeEditar = Boolean(globalThis.game?.user?.isGM || token.actor?.isOwner);
  const expandido = _tokensExpandidos.has(token.id);

  const pop = document.createElement("div");
  pop.className = "parasita-token-cluster-popover";
  pop.innerHTML = `
    <div class="parasita-cluster-header">
      <strong>${escapeHtml(token.name)} (${condicoes.length})</strong>
      <button type="button" data-cluster-act="fechar" title="Fechar">×</button>
    </div>
    <div class="parasita-cluster-list">
      ${
        condicoes.length
          ? condicoes
              .map(
                (c) => `
              <div class="parasita-cluster-row">
                <img src="${escapeHtml(c.img)}" width="22" height="22" alt="" />
                <span class="parasita-cluster-name">
                  ${escapeHtml(c.name)}
                  ${c.durationLabel ? `<small>(${escapeHtml(c.durationLabel)})</small>` : ""}
                </span>
                <button type="button" data-cluster-act="chat" data-nome="${escapeHtml(c.name)}" title="Enviar regra no Chat">
                  <i class="fa-solid fa-comment"></i>
                </button>
                ${
                  podeEditar && c.id
                    ? `<button type="button" data-cluster-act="remover" data-id="${escapeHtml(c.id)}" title="Remover condição"><i class="fa-solid fa-trash"></i></button>`
                    : ""
                }
              </div>`
              )
              .join("")
          : `<p class="parasita-muted" style="margin:4px 0;">Nenhuma condição ativa.</p>`
      }
    </div>
    <div class="parasita-cluster-footer">
      <button type="button" data-cluster-act="toggleExpandir">
        <i class="fa-solid ${expandido ? "fa-compress" : "fa-expand"}"></i>
        ${expandido ? "Agrupar novamente no Token" : "Expandir ícones no Token"}
      </button>
    </div>
  `;

  // Posiciona próximo ao clique ou centro da tela
  const x = Math.min(window.innerWidth - 290, Math.max(12, (event?.clientX ?? window.innerWidth / 2) + 12));
  const y = Math.min(window.innerHeight - 260, Math.max(12, (event?.clientY ?? window.innerHeight / 2) - 10));
  pop.style.left = `${x}px`;
  pop.style.top = `${y}px`;

  pop.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("button[data-cluster-act]");
    if (!btn) return;
    ev.stopPropagation();
    const act = btn.dataset.clusterAct;
    if (act === "fechar") {
      fecharPopoverCondicoes();
    } else if (act === "chat") {
      await enviarCondicaoNoChat(btn.dataset.nome);
    } else if (act === "remover" && btn.dataset.id && token.actor) {
      await token.actor.deleteEmbeddedDocuments("ActiveEffect", [btn.dataset.id]);
      abrirPopoverCondicoesToken(token, event);
    } else if (act === "toggleExpandir") {
      if (_tokensExpandidos.has(token.id)) _tokensExpandidos.delete(token.id);
      else _tokensExpandidos.add(token.id);
      fecharPopoverCondicoes();
      aplicarAgrupamentoNoToken(token);
    }
  });

  document.body.appendChild(pop);
  _popoverAtual = pop;

  _fecharListener = (ev) => {
    if (ev.type === "keydown" && ev.key !== "Escape") return;
    if (ev.type === "pointerdown" && pop.contains(ev.target)) return;
    fecharPopoverCondicoes();
  };
  setTimeout(() => {
    if (_fecharListener) {
      document.addEventListener("pointerdown", _fecharListener, true);
      document.addEventListener("keydown", _fecharListener, true);
    }
  }, 0);
}

/**
 * Aplica (ou remove) o badge único expansível no container `token.effects` (PIXI.js).
 */
export function aplicarAgrupamentoNoToken(token, { forcar = false } = {}) {
  const container = token?.effects;
  if (!container || !Array.isArray(container.children)) return;

  const iconesNativos = container.children.filter(
    (ch) => ch && ch !== container.bg && !ch._isParasitaClusterBadge && ch.isSprite !== false && (ch.texture || ch instanceof (globalThis.PIXI?.Sprite || Object))
  );

  const ativo = _estaHabilitado();
  const expandido = _tokensExpandidos.has(token.id);
  const qtd = Math.max(iconesNativos.length, coletarCondicoesAtivasDoToken(token).length);
  const wTok = Math.round(token.w || 70);
  const estadoChave = `${ativo ? 1 : 0}|${expandido ? 1 : 0}|${iconesNativos.length}|${qtd}|${wTok}`;

  // Cache anti-thrashing GPU (evita recriar PIXI.Text a 60fps durante animações de refreshToken)
  if (!forcar && container._parasitaClusterState === estadoChave) {
    if (ativo && !expandido && iconesNativos.length >= LIMIAR_AGRUPAMENTO_CONDICOES && container._parasitaClusterBadge) {
      for (const ch of iconesNativos) ch.visible = false;
      if (container.bg) container.bg.visible = false;
    }
    return;
  }
  container._parasitaClusterState = estadoChave;

  // Remove badge anterior do Parasita se existir
  if (container._parasitaClusterBadge) {
    try {
      container.removeChild(container._parasitaClusterBadge);
      container._parasitaClusterBadge.destroy?.({ children: true });
    } catch {
      // Ignora caso já tenha sido destruído pelo PIXI
    }
    container._parasitaClusterBadge = null;
  }

  // Restaura visibilidade nativa se desativado, expandido ou com menos de 2 efeitos
  if (!ativo || expandido || iconesNativos.length < LIMIAR_AGRUPAMENTO_CONDICOES) {
    for (const ch of iconesNativos) ch.visible = true;
    if (container.bg) container.bg.visible = true;
    return;
  }

  // Oculta grade poluída de ícones individuais
  for (const ch of iconesNativos) ch.visible = false;
  if (container.bg) container.bg.visible = false;

  const PIXI = globalThis.PIXI;
  if (!PIXI?.Container || !PIXI?.Graphics || !PIXI?.Text) return;

  const badge = new PIXI.Container();
  badge._isParasitaClusterBadge = true;
  badge.eventMode = "static";
  badge.cursor = "pointer";

  const w = Math.max(30, Math.round((token.w || 70) * 0.42));
  const h = Math.max(20, Math.round(w * 0.62));
  const bg = new PIXI.Graphics();
  bg.beginFill(0x1b141a, 0.92);
  bg.lineStyle(2, 0xe86f3a, 1);
  bg.drawRoundedRect(2, 2, w, h, 6);
  bg.endFill();
  badge.addChild(bg);

  const label = new PIXI.Text(`✦ ${qtd}`, {
    fontFamily: "Signika, sans-serif",
    fontSize: Math.max(11, Math.round(h * 0.62)),
    fontWeight: "bold",
    fill: "#ffffff",
  });
  label.anchor?.set?.(0.5, 0.5);
  label.position?.set?.(2 + w / 2, 2 + h / 2);
  badge.addChild(label);

  badge.on?.("pointertap", (ev) => {
    ev?.stopPropagation?.();
    const nativeEv = ev?.data?.originalEvent || ev?.originalEvent || null;
    abrirPopoverCondicoesToken(token, nativeEv);
  });

  container.addChild(badge);
  container._parasitaClusterBadge = badge;
}

export function reaplicarAgrupamentoEmTodosTokens() {
  const tokens = globalThis.canvas?.tokens?.placeables || [];
  for (const tok of tokens) {
    aplicarAgrupamentoNoToken(tok);
  }
}

export function registrarHooksAgrupamentoCondicoes() {
  if (typeof globalThis.Hooks === "undefined") return;

  globalThis.Hooks.on("refreshToken", (token) => aplicarAgrupamentoNoToken(token));
  globalThis.Hooks.on("drawToken", (token) => aplicarAgrupamentoNoToken(token));
  globalThis.Hooks.on("canvasTearDown", () => fecharPopoverCondicoes());

  const aoMudarEfeito = (effect) => {
    const actor = effect?.parent;
    if (!actor || actor.documentName !== "Actor") return;
    const ativos = actor.getActiveTokens?.() || [];
    setTimeout(() => {
      for (const tok of ativos) aplicarAgrupamentoNoToken(tok);
    }, 30);
  };
  globalThis.Hooks.on("createActiveEffect", aoMudarEfeito);
  globalThis.Hooks.on("updateActiveEffect", aoMudarEfeito);
  globalThis.Hooks.on("deleteActiveEffect", aoMudarEfeito);
}
