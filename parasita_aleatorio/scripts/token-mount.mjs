/**
 * ParasitaAleatório — Montar / Seguir Token Leve (absorvido de `Rideable`)
 *
 * Vincula um token passageiro a um token montaria/veículo via flag `flags.t20-extras.montadoEm`.
 * Ao mover a montaria, todos os tokens montados nela acompanham automaticamente (posição + elevação),
 * com guarda de `userId` para zero race condition multi-cliente.
 */

import { MODULE_ID } from "./text-utils.mjs";

export const FLAG_MONTADO_EM = "montadoEm";
const _movendoMontaria = new Set();

export const REGRAS_MONTARIA_T20 = [
  { acao: "Montar / Desmontar", cd: "Movimento (ou Livre com Cavalgar CD 20)" },
  { acao: "Guiar com os Joelhos", cd: "Cavalgar CD 15 (ação livre para manter as mãos livres)" },
  { acao: "Galopar", cd: "Cavalgar CD 15 (+1,5m/5 pontos acima no deslocamento da montaria)" },
  { acao: "Permanecer na Sela", cd: "Cavalgar CD 15 ao sofrer dano ou manobra derrubar" },
  { acao: "Proteger-se na Montaria", cd: "Cavalgar CD 15 (+5 na Defesa como reação)" },
];

export function obterIdMontaria(tokenDoc) {
  if (!tokenDoc) return null;
  if (typeof tokenDoc.getFlag === "function") {
    return tokenDoc.getFlag(MODULE_ID, FLAG_MONTADO_EM) || null;
  }
  return tokenDoc.flags?.[MODULE_ID]?.[FLAG_MONTADO_EM] || null;
}

export async function montarToken(riderTokenDoc, mountTokenDoc, { centralizar = true } = {}) {
  if (!riderTokenDoc || !mountTokenDoc) return false;
  if (riderTokenDoc.id === mountTokenDoc.id) return false;

  const gridSize = Number(
    riderTokenDoc.parent?.grid?.size ?? globalThis.canvas?.scene?.grid?.size ?? 100
  );
  const mountW = Number(mountTokenDoc.width || 1) * gridSize;
  const mountH = Number(mountTokenDoc.height || 1) * gridSize;
  const riderW = Number(riderTokenDoc.width || 1) * gridSize;
  const riderH = Number(riderTokenDoc.height || 1) * gridSize;

  const dx = centralizar
    ? Math.round((mountW - riderW) / 2)
    : Number(riderTokenDoc.x || 0) - Number(mountTokenDoc.x || 0);
  const dy = centralizar
    ? Math.round((mountH - riderH) / 2)
    : Number(riderTokenDoc.y || 0) - Number(mountTokenDoc.y || 0);
  const dz = centralizar
    ? 0
    : Number(riderTokenDoc.elevation || 0) - Number(mountTokenDoc.elevation || 0);

  const sortAnterior = Number(riderTokenDoc.sort ?? 0);
  const sortAcima = Math.max(sortAnterior, Number(mountTokenDoc.sort ?? 0) + 10);

  const dados = {
    mountId: mountTokenDoc.id,
    dx,
    dy,
    dz,
    sortAnterior,
  };

  if (typeof riderTokenDoc.update === "function") {
    const patch = {
      [`flags.${MODULE_ID}.${FLAG_MONTADO_EM}`]: dados,
      sort: sortAcima,
    };
    if (centralizar) {
      patch.x = Number(mountTokenDoc.x || 0) + dx;
      patch.y = Number(mountTokenDoc.y || 0) + dy;
      patch.elevation = Number(mountTokenDoc.elevation || 0) + dz;
    }
    await riderTokenDoc.update(patch);
  } else if (typeof riderTokenDoc.setFlag === "function") {
    await riderTokenDoc.setFlag(MODULE_ID, FLAG_MONTADO_EM, dados);
  }

  globalThis.ui?.notifications?.info(`${riderTokenDoc.name} montou em ${mountTokenDoc.name}.`);
  if (globalThis.ChatMessage?.create) {
    const linhas = REGRAS_MONTARIA_T20.map((r) => `<li><strong>${r.acao}:</strong> ${r.cd}</li>`).join("");
    await globalThis.ChatMessage.create({
      content: `<div class="parasita-chat-card"><h4><i class="fa-solid fa-horse"></i> ${riderTokenDoc.name} montou em ${mountTokenDoc.name}</h4><ul style="margin:0.3rem 0 0; padding-left:1.1rem; font-size:0.86em;">${linhas}</ul></div>`,
    });
  }
  return true;
}

export async function desmontarToken(riderTokenDoc) {
  if (!riderTokenDoc) return false;
  const vinculo = obterIdMontaria(riderTokenDoc);
  if (typeof riderTokenDoc.update === "function") {
    const patch = {
      [`flags.${MODULE_ID}.-=${FLAG_MONTADO_EM}`]: null,
    };
    if (vinculo && Number.isFinite(Number(vinculo.sortAnterior))) {
      patch.sort = Number(vinculo.sortAnterior);
    }
    await riderTokenDoc.update(patch);
  } else if (typeof riderTokenDoc.unsetFlag === "function") {
    await riderTokenDoc.unsetFlag(MODULE_ID, FLAG_MONTADO_EM);
  }
  globalThis.ui?.notifications?.info(`${riderTokenDoc.name} desmontou.`);
  return true;
}

export async function alternarMontariaSelecionados() {
  const selecionados = globalThis.canvas?.tokens?.controlled || [];
  if (!selecionados.length) {
    globalThis.ui?.notifications?.warn(
      "Selecione 2 tokens (passageiro e montaria) para montar, ou clique novamente com o token montado selecionado para desmontar."
    );
    return false;
  }

  // Se qualquer token selecionado já estiver montado, clicar novamente DESMONTA
  const jaMontados = selecionados.filter((t) => obterIdMontaria(t.document));
  if (jaMontados.length > 0) {
    for (const t of jaMontados) {
      await desmontarToken(t.document);
    }
    return true;
  }

  // Se selecionou apenas 1 token que é montaria com passageiros em cima, desmonta os passageiros
  if (selecionados.length === 1) {
    const mountId = selecionados[0].document?.id;
    const passageiros = Array.from(globalThis.canvas?.scene?.tokens || []).filter(
      (tok) => obterIdMontaria(tok)?.mountId === mountId
    );
    if (passageiros.length > 0) {
      for (const p of passageiros) {
        await desmontarToken(p);
      }
      return true;
    }
  }

  if (selecionados.length === 2) {
    const a = selecionados[0].document;
    const b = selecionados[1].document;
    const areaA = Number(a.width || 1) * Number(a.height || 1);
    const areaB = Number(b.width || 1) * Number(b.height || 1);
    // Garante automaticamente que o token menor monte em cima do maior
    const [rider, mount] = areaA > areaB ? [b, a] : [a, b];
    return await montarToken(rider, mount, { centralizar: true });
  }

  globalThis.ui?.notifications?.warn(
    "Selecione 2 tokens (passageiro e montaria) para montar, ou clique novamente para desmontar."
  );
  return false;
}

export function calcularAtualizacoesPassageiros(mountTokenDoc, changes, tokensDaCena) {
  const temMovimento = "x" in changes || "y" in changes || "elevation" in changes || "sort" in changes;
  if (!temMovimento) return [];

  const novoX = "x" in changes ? Number(changes.x) : Number(mountTokenDoc.x || 0);
  const novoY = "y" in changes ? Number(changes.y) : Number(mountTokenDoc.y || 0);
  const novoZ = "elevation" in changes ? Number(changes.elevation) : Number(mountTokenDoc.elevation || 0);
  const sortMontaria = "sort" in changes ? Number(changes.sort) : Number(mountTokenDoc.sort ?? 0);

  const updates = [];
  for (const tok of tokensDaCena || []) {
    if (!tok || tok.id === mountTokenDoc.id) continue;
    const vinculo = obterIdMontaria(tok);
    if (!vinculo || vinculo.mountId !== mountTokenDoc.id) continue;
    updates.push({
      _id: tok.id,
      x: novoX + Number(vinculo.dx || 0),
      y: novoY + Number(vinculo.dy || 0),
      elevation: novoZ + Number(vinculo.dz || 0),
      sort: Math.max(Number(tok.sort ?? 0), sortMontaria + 10),
    });
  }
  return updates;
}

export function registrarHooksMontaria() {
  Hooks.on("updateToken", async (tokenDoc, changes, _options, userId) => {
    if (userId && game.user?.id && userId !== game.user.id) return;
    if (_movendoMontaria.has(tokenDoc.id)) return;
    const scene = tokenDoc.parent;
    if (!scene?.tokens) return;

    const updates = calcularAtualizacoesPassageiros(tokenDoc, changes, Array.from(scene.tokens));
    if (!updates.length) return;

    _movendoMontaria.add(tokenDoc.id);
    try {
      await scene.updateEmbeddedDocuments("Token", updates);
    } catch (err) {
      console.warn("ParasitaAleatório [Montaria]: falha ao mover passageiros:", err);
    } finally {
      _movendoMontaria.delete(tokenDoc.id);
    }
  });
}
