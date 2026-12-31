/**
 * ParasitaAleatório — Sincronização Dinâmica Ficha ↔ Token (Foundry VTT v14 / Tormenta20)
 *
 * Sincroniza automaticamente para Personagens (character) e Ameaças/NPCs (npc):
 * - Nome da ficha -> prototypeToken.name e tokens vinculados na cena;
 * - Sentidos (Visão no Escuro, Visão na Penumbra, Percepção às Cegas) -> sight e detectionModes;
 * - Tamanho (Minúsculo..Colossal) -> width / height do token;
 * - Movimento padrão (Foundry v14) -> movementAction = "walk" (terrestre) ou "fly" se só voar.
 */

import { MODULE_ID, normalizarNome } from "./catalog-loader.mjs";
import { obterTransformacaoAtiva } from "./token-transform.mjs";
import { resolverValorDeslocamentoT20 } from "./parasita-sheet-helpers.mjs";
import { calcularNivelEfetivoBriga, sincronizarAtaqueDesarmadoBriga } from "./t20-combat-automations.mjs";

const IMG_PLACEHOLDER = "icons/svg/mystery-man.svg";

export const SETTING_SYNC_TOKENS = "sincronizarTokens";

const TAMANHO_PARA_GRID = {
  min: 0.5,
  minusculo: 0.5,
  peq: 1,
  pequeno: 1,
  med: 1,
  medio: 1,
  gra: 2,
  grande: 2,
  eno: 3,
  enorme: 3,
  col: 4,
  colossal: 4,
};

const _emSincronizacao = new Set();

export function estaSyncTokensAtivo() {
  try {
    return Boolean(game.settings.get(MODULE_ID, SETTING_SYNC_TOKENS));
  } catch {
    return true;
  }
}

/**
 * Calcula o patch de sincronização para `prototypeToken` a partir do estado atual da ficha.
 * Função pura e testável em Node.js.
 */
export function calcularDadosTokenSincronizado(actor) {
  if (!actor) return {};

  const updates = {};
  const proto = actor.prototypeToken || {};

  // 1. Nome da ficha -> nome do token
  if (actor.name && proto.name !== actor.name) {
    updates["prototypeToken.name"] = actor.name;
  }

  // 1b. Imagem da ficha -> prototypeToken.texture.src (respeita arte customizada quando ficha ainda tem placeholder)
  const imgAtor = String(actor.img || "").trim();
  const imgProto = String(proto.texture?.src || proto.img || "").trim();
  if (imgAtor && imgAtor !== imgProto) {
    const atorEhPlaceholder = imgAtor === IMG_PLACEHOLDER;
    const protoTemArte = Boolean(imgProto) && imgProto !== IMG_PLACEHOLDER;
    if (!atorEhPlaceholder || !protoTemArte) {
      updates["prototypeToken.texture.src"] = imgAtor;
    }
  }

  // 2. Movimento padrão (Foundry v14): garante deslocamento terrestre ("walk") para o token se mover
  const mov = actor.system?.attributes?.movement || {};
  const walk = resolverValorDeslocamentoT20(mov.walk, 9);
  const fly = resolverValorDeslocamentoT20(mov.fly, 0);
  const acaoDesejada = walk > 0 || fly <= 0 ? "walk" : "fly";
  if (proto.movementAction !== acaoDesejada) {
    updates["prototypeToken.movementAction"] = acaoDesejada;
  }

  // 3. Tamanho -> width/height do token
  const tamRaw = normalizarNome(actor.system?.tracos?.tamanho || "");
  const dim = TAMANHO_PARA_GRID[tamRaw];
  if (dim) {
    if (Number(proto.width || 1) !== dim) updates["prototypeToken.width"] = dim;
    if (Number(proto.height || 1) !== dim) updates["prototypeToken.height"] = dim;
  }

  // 4. Sentidos (traços da ficha + nomes de poderes/habilidades de sentidos)
  const sentidosSet = new Set();
  const tracosSent = actor.system?.tracos?.sentidos?.value;
  if (Array.isArray(tracosSent)) {
    for (const s of tracosSent) sentidosSet.add(normalizarNome(s));
  } else if (typeof tracosSent === "string" && tracosSent) {
    sentidosSet.add(normalizarNome(tracosSent));
  }
  const customSent = normalizarNome(actor.system?.tracos?.sentidos?.custom || "");
  if (customSent) sentidosSet.add(customSent);

  for (const it of actor.items || []) {
    const n = normalizarNome(it.name || "");
    if (n.includes("visao no escuro")) sentidosSet.add("escuro");
    if (n.includes("visao na penumbra")) sentidosSet.add("penumbra");
    if (n.includes("percepcao as cegas")) sentidosSet.add("cegas");
  }

  const temEscuro = Array.from(sentidosSet).some((s) => s.includes("escuro"));
  const temPenumbra = Array.from(sentidosSet).some((s) => s.includes("penumbra"));
  const temCegas = Array.from(sentidosSet).some((s) => s.includes("cegas"));

  if (actor.type === "character" && !proto.sight?.enabled) {
    updates["prototypeToken.sight.enabled"] = true;
  }

  if (temEscuro) {
    updates["prototypeToken.sight.enabled"] = true;
    updates["prototypeToken.sight.visionMode"] = "darkvision";
    const alcanceAtual = Number(proto.sight?.range || 0);
    if (alcanceAtual < 18) updates["prototypeToken.sight.range"] = 18;
  } else if (temPenumbra) {
    updates["prototypeToken.sight.enabled"] = true;
    if (!proto.sight?.visionMode) updates["prototypeToken.sight.visionMode"] = "basic";
    const alcanceAtual = Number(proto.sight?.range || 0);
    if (alcanceAtual < 9) updates["prototypeToken.sight.range"] = 9;
  }

  if (temCegas) {
    const modosAtuais = Array.isArray(proto.detectionModes)
      ? proto.detectionModes.map((m) => ({ ...m }))
      : [];
    const jaTemCegas = modosAtuais.some((m) => m.id === "feelTremor" || m.id === "seeAll");
    if (!jaTemCegas) {
      modosAtuais.push({ id: "feelTremor", enabled: true, range: 9 });
      updates["prototypeToken.detectionModes"] = modosAtuais;
    }
  }

  return updates;
}

const CHAVES_EFEITO_TOKEN_RE = /(?:^|\.)(?:tracos\.tamanho|attributes\.movement|attributes\.sentidos|tracos\.sentidos)(?:\.|$)/i;
const CHAVE_EFEITO_TAMANHO_RE = /(?:^|\.)tracos\.tamanho(?:\.|$)/i;

function _obterChangesEfeito(effect) {
  if (!effect) return [];
  if (Array.isArray(effect.system?.changes) && effect.system.changes.length) {
    return effect.system.changes;
  }
  return Array.isArray(effect.changes) ? effect.changes : [];
}

/**
 * Verifica se um ActiveEffect altera tamanho, movimento ou sentidos do ator.
 */
export function efeitoAlteraTamanhoOuMovimento(effect) {
  return _obterChangesEfeito(effect).some((c) => CHAVES_EFEITO_TOKEN_RE.test(String(c?.key || "")));
}

function _efeitoAlteraTamanho(effect) {
  return _obterChangesEfeito(effect).some((c) => CHAVE_EFEITO_TAMANHO_RE.test(String(c?.key || "")));
}

/**
 * Aplica a sincronização no Prototype Token do ator e nos tokens vinculados ativos na cena atual.
 */
export async function sincronizarTokenDoAtor(actor, { notificar = false, silencioso = false } = {}) {
  const deveNotificar = Boolean(notificar && !silencioso);
  if (!actor || !["character", "npc"].includes(actor.type)) return false;
  if (_emSincronizacao.has(actor.id)) return false;

  const updates = calcularDadosTokenSincronizado(actor);
  if (!Object.keys(updates).length) {
    if (deveNotificar) ui.notifications.info(`ParasitaAleatório: token de ${actor.name} já está sincronizado.`);
    return false;
  }

  _emSincronizacao.add(actor.id);
  try {
    await actor.update(updates);

    // Atualiza também tokens ativos vinculados na cena atual (sem sobrescrever imagem/tamanho de tokens transformados)
    const tokensAtivos = typeof actor.getActiveTokens === "function" ? actor.getActiveTokens(true, true) : [];
    for (const tokDoc of tokensAtivos) {
      const transformado = Boolean(obterTransformacaoAtiva(tokDoc));
      const tokUp = {};
      if ("prototypeToken.name" in updates && !transformado) tokUp.name = updates["prototypeToken.name"];
      if ("prototypeToken.texture.src" in updates && !transformado) {
        tokUp["texture.src"] = updates["prototypeToken.texture.src"];
      }
      if ("prototypeToken.movementAction" in updates) tokUp.movementAction = updates["prototypeToken.movementAction"];
      if ("prototypeToken.width" in updates && !transformado) tokUp.width = updates["prototypeToken.width"];
      if ("prototypeToken.height" in updates && !transformado) tokUp.height = updates["prototypeToken.height"];
      if ("prototypeToken.sight.enabled" in updates) tokUp["sight.enabled"] = updates["prototypeToken.sight.enabled"];
      if ("prototypeToken.sight.visionMode" in updates) tokUp["sight.visionMode"] = updates["prototypeToken.sight.visionMode"];
      if ("prototypeToken.sight.range" in updates) tokUp["sight.range"] = updates["prototypeToken.sight.range"];
      if ("prototypeToken.detectionModes" in updates) tokUp.detectionModes = updates["prototypeToken.detectionModes"];
      if (Object.keys(tokUp).length) {
        try {
          await tokDoc.update(tokUp);
        } catch (err) {
          console.warn("ParasitaAleatório: falha ao sincronizar token ativo:", err);
        }
      }
    }

    if (deveNotificar) {
      ui.notifications.info(`ParasitaAleatório: token de ${actor.name} sincronizado (nome, imagem, visão, tamanho e movimento).`);
    }
    return true;
  } finally {
    _emSincronizacao.delete(actor.id);
  }
}

export function registrarHooksSincronizacaoTokens() {
  const ehUsuarioAutorizado = (actor, userId) => {
    if (userId && game.user?.id && userId !== game.user.id) return false;
    return Boolean(actor?.isOwner || game.user?.isGM);
  };

  Hooks.on("updateActor", (actor, changes, _options, userId) => {
    if (!estaSyncTokensAtivo()) return;
    if (!ehUsuarioAutorizado(actor, userId)) return;
    if (_emSincronizacao.has(actor.id)) return;
    // Só dispara se mudou nome, imagem, sentidos, tamanho ou movimento (ignora updates exclusivos de prototypeToken)
    const relevante =
      "name" in changes ||
      "img" in changes ||
      Boolean(changes.system?.tracos?.sentidos) ||
      Boolean(changes.system?.tracos?.tamanho) ||
      Boolean(changes.system?.attributes?.movement);
    if (!relevante) return;
    sincronizarTokenDoAtor(actor);
  });

  const _aoMudarItemSentido = (item, _options, userId) => {
    if (!estaSyncTokensAtivo()) return;
    const actor = item?.parent;
    if (!actor || actor.documentName !== "Actor") return;
    if (!ehUsuarioAutorizado(actor, userId)) return;
    const n = normalizarNome(item.name || "");
    if (n.includes("visao") || n.includes("percepcao as cegas")) {
      sincronizarTokenDoAtor(actor);
    }
  };

  Hooks.on("createItem", _aoMudarItemSentido);
  Hooks.on("deleteItem", _aoMudarItemSentido);

  const _aoMudarEfeitoAtor = (effect, _arg2, _arg3, _arg4) => {
    const userId = typeof _arg3 === "string" ? _arg3 : typeof _arg4 === "string" ? _arg4 : null;
    if (!effect || !efeitoAlteraTamanhoOuMovimento(effect)) return;
    const parent = effect.parent;
    const actor =
      parent?.documentName === "Actor"
        ? parent
        : parent?.documentName === "Item" && parent?.parent?.documentName === "Actor"
          ? parent.parent
          : null;
    if (!actor || !ehUsuarioAutorizado(actor, userId)) return;

    if (estaSyncTokensAtivo()) {
      sincronizarTokenDoAtor(actor, { silencioso: true });
    }
    if (_efeitoAlteraTamanho(effect) && calcularNivelEfetivoBriga(actor) > 0) {
      sincronizarAtaqueDesarmadoBriga(actor).catch(() => {});
    }
  };

  Hooks.on("createActiveEffect", _aoMudarEfeitoAtor);
  Hooks.on("updateActiveEffect", _aoMudarEfeitoAtor);
  Hooks.on("deleteActiveEffect", _aoMudarEfeitoAtor);

  Hooks.on("preCreateToken", (tokenDoc) => {
    if (!estaSyncTokensAtivo()) return;
    const actor = tokenDoc?.actor;
    if (!actor) return;
    const patch = {};
    if (!tokenDoc.movementAction) {
      const mov = actor.system?.attributes?.movement || {};
      const walk = resolverValorDeslocamentoT20(mov.walk, 9);
      const fly = resolverValorDeslocamentoT20(mov.fly, 0);
      patch.movementAction = walk > 0 || fly <= 0 ? "walk" : "fly";
    }
    if (actor.name && tokenDoc.name !== actor.name) {
      patch.name = actor.name;
    }
    if (actor.img && actor.img !== IMG_PLACEHOLDER && (!tokenDoc.texture?.src || tokenDoc.texture.src === IMG_PLACEHOLDER)) {
      patch["texture.src"] = actor.img;
    }
    if (Object.keys(patch).length) {
      tokenDoc.updateSource(patch);
    }
  });
}
