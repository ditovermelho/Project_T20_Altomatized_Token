/**
 * ParasitaAleatório — Transformação de Token / Forma Selvagem T20
 * (Foundry VTT v14)
 *
 * Permite trocar temporariamente aparência, tamanho, escala, opacidade, tonalidade,
 * visão/luz e bônus mecânicos (ActiveEffect temporário) de um personagem
 * (Forma Selvagem, Forma de Dragão, Metamorfose, Transformação de Guerra, etc.),
 * com Perfis prontos T20, Personalização completa e Perfis salvos na ficha.
 */

import { MODULE_ID, normalizarNome } from "./text-utils.mjs";

export const FLAG_TRANSFORMACAO = "transformacaoAtiva";
export const FLAG_FORMAS_SALVAS = "formasTransformacao";
export const FLAG_EFEITO_TRANSFORMACAO = "efeitoTransformacao";

/**
 * Mapa oficial de poderes, magias e itens (tormenta20 base + t20-extras) que disparam
 * o gatilho do sistema de Transformação de Token (ou Reversão, no caso de Lágrima pétrea).
 */
export const GATILHOS_TRANSFORMACAO_T20 = Object.freeze([
  // Poderes de Forma (Base + t20-extras)
  { padrao: "forma selvagem", preset: "feroz", tipo: "transformar", fonte: "tormenta20.poderes" },
  { padrao: "forma de macaco", preset: "sorrateira", tipo: "transformar", fonte: "tormenta20.poderes" },
  { padrao: "forma de lobo", preset: "agil", tipo: "transformar", fonte: "t20-extras.poderes-extras" },
  { padrao: "forma de morcego", preset: "sorrateira", tipo: "transformar", fonte: "t20-extras.poderes-extras" },
  { padrao: "forma de cardume", preset: "veloz", tipo: "transformar", fonte: "t20-extras.poderes-extras" },
  { padrao: "forma elemental", preset: "resistente", tipo: "transformar", fonte: "t20-extras.poderes-extras" },
  { padrao: "corpo elemental", preset: "resistente", tipo: "transformar", fonte: "t20-extras.poderes-extras" },
  { padrao: "metamorfose animal", preset: "feroz", tipo: "transformar", fonte: "t20-extras.poderes-extras" },
  { padrao: "metamorfose instantanea", preset: "feroz", tipo: "transformar", fonte: "t20-extras.poderes-extras" },
  // Magias de Transformação
  { padrao: "metamorfose", preset: "polimorfar", tipo: "transformar", fonte: "tormenta20.magias" },
  { padrao: "polimorfar", preset: "polimorfar", tipo: "transformar", fonte: "Homebrew / T20" },
  { padrao: "forma de dragao", preset: "forma_dragao", tipo: "transformar", fonte: "Homebrew / T20" },
  { padrao: "forma eterea", preset: "eterea", tipo: "transformar", fonte: "tormenta20.magias" },
  { padrao: "transformacao de guerra", preset: "transformacao_guerra", tipo: "transformar", fonte: "tormenta20.magias" },
  { padrao: "alterar tamanho", preset: "polimorfar", tipo: "transformar", fonte: "tormenta20.magias" },
  { padrao: "disfarce ilusorio", preset: "polimorfar", tipo: "transformar", fonte: "tormenta20.magias" },
  { padrao: "manto de sombras", preset: "eterea", tipo: "transformar", fonte: "tormenta20.magias" },
  // Itens de Transformação / Reversão
  { padrao: "lagrima petrea", preset: null, tipo: "reverter", fonte: "t20-extras.equipamentos-extras" },
]);

/**
 * Identifica se o nome de uma habilidade, magia ou item deve disparar o gatilho de transformação/reversão.
 */
export function detectarGatilhoTransformacao(nomeItem = "") {
  const norm = normalizarNome(nomeItem);
  if (!norm) return null;
  for (const g of GATILHOS_TRANSFORMACAO_T20) {
    if (norm === g.padrao || norm.startsWith(`${g.padrao} `) || norm.includes(g.padrao)) {
      return g;
    }
  }
  return null;
}

export const TAMANHOS_TRANSFORMACAO = Object.freeze([
  { id: "min", label: "Minúsculo (1×1 · escala 0.6)", width: 1, height: 1, scale: 0.6 },
  { id: "peq", label: "Pequeno (1×1 · escala 0.8)", width: 1, height: 1, scale: 0.8 },
  { id: "med", label: "Médio (1×1)", width: 1, height: 1, scale: 1 },
  { id: "gra", label: "Grande (2×2)", width: 2, height: 2, scale: 1 },
  { id: "eno", label: "Enorme (3×3)", width: 3, height: 3, scale: 1 },
  { id: "col", label: "Colossal (4×4)", width: 4, height: 4, scale: 1 },
]);

export const PRESETS_FORMA_SELVAGEM = Object.freeze([
  {
    id: "agil",
    nome: "Forma Ágil",
    categoria: "Druida — Forma Selvagem",
    tamanho: "med",
    scale: 1,
    alpha: 1,
    usarTint: false,
    tint: "#ffffff",
    visaoEscuro: 0,
    luzRaio: 0,
    bonus: { for: 0, des: 2, con: 0, defesa: 0, deslocamento: 3, rd: 0 },
    resumo: "Médio (1×1) — +2 Des, +3m deslocamento (mobilidade e ataques ágeis)",
  },
  {
    id: "feroz",
    nome: "Forma Feroz",
    categoria: "Druida — Forma Selvagem",
    tamanho: "med",
    scale: 1,
    alpha: 1,
    usarTint: false,
    tint: "#ffffff",
    visaoEscuro: 0,
    luzRaio: 0,
    bonus: { for: 2, des: 0, con: 0, defesa: 2, deslocamento: 0, rd: 0 },
    resumo: "Médio (1×1) ou Grande Aprimorada — +2 For, +2 Defesa, ataques naturais",
  },
  {
    id: "resistente",
    nome: "Forma Resistente",
    categoria: "Druida — Forma Selvagem",
    tamanho: "med",
    scale: 1,
    alpha: 1,
    usarTint: false,
    tint: "#ffffff",
    visaoEscuro: 0,
    luzRaio: 0,
    bonus: { for: 0, des: 0, con: 0, defesa: 5, deslocamento: 0, rd: 5 },
    resumo: "Médio (1×1) ou Grande Aprimorada — +5 Defesa e RD 5",
  },
  {
    id: "sorrateira",
    nome: "Forma Sorrateira",
    categoria: "Druida — Forma Selvagem",
    tamanho: "peq",
    scale: 0.8,
    alpha: 0.9,
    usarTint: false,
    tint: "#ffffff",
    visaoEscuro: 9,
    luzRaio: 0,
    bonus: { for: 0, des: 2, con: 0, defesa: 0, deslocamento: 0, rd: 0 },
    resumo: "Pequeno (escala 0.8) — +2 Des e Furtividade ampliada",
  },
  {
    id: "veloz",
    nome: "Forma Veloz",
    categoria: "Druida — Forma Selvagem",
    tamanho: "med",
    scale: 1,
    alpha: 1,
    usarTint: false,
    tint: "#ffffff",
    visaoEscuro: 0,
    luzRaio: 0,
    bonus: { for: 0, des: 2, con: 0, defesa: 0, deslocamento: 6, rd: 0 },
    resumo: "Médio (1×1) — +2 Des, +6m deslocamento / voo / natação",
  },
  {
    id: "forma_dragao",
    nome: "Forma de Dragão",
    categoria: "Magia / Dracônica",
    tamanho: "gra",
    scale: 1,
    alpha: 1,
    usarTint: false,
    tint: "#dc2626",
    visaoEscuro: 18,
    luzRaio: 6,
    bonus: { for: 4, des: 0, con: 4, defesa: 6, deslocamento: 3, rd: 10 },
    resumo: "Grande (2×2) — +4 For/Con, +6 Defesa, RD 10, Visão no Escuro 18m",
  },
  {
    id: "transformacao_guerra",
    nome: "Transformação de Guerra",
    categoria: "Magia Arcana",
    tamanho: "med",
    scale: 1.1,
    alpha: 1,
    usarTint: true,
    tint: "#f59e0b",
    visaoEscuro: 0,
    luzRaio: 6,
    bonus: { for: 0, des: 0, con: 0, defesa: 6, deslocamento: 0, rd: 0 },
    resumo: "Médio (aura dourada) — +6 Defesa e bônus marciais de combate",
  },
  {
    id: "eterea",
    nome: "Forma Etérea / Sombria",
    categoria: "Magia / Sombras",
    tamanho: "med",
    scale: 1,
    alpha: 0.55,
    usarTint: true,
    tint: "#7c3aed",
    visaoEscuro: 18,
    luzRaio: 0,
    bonus: { for: 0, des: 0, con: 0, defesa: 0, deslocamento: 0, rd: 0 },
    resumo: "Translúcido (opacidade 55%, violeta) — Visão no Escuro 18m",
  },
  {
    id: "vaca",
    nome: "Vaca",
    categoria: "Animais / Polimorfar",
    img: `modules/${MODULE_ID}/img/Icones/vaca.webp`,
    tamanho: "gra",
    scale: 1,
    alpha: 1,
    usarTint: false,
    tint: "#ffffff",
    visaoEscuro: 0,
    luzRaio: 0,
    bonus: { for: 2, des: -1, con: 2, defesa: 0, deslocamento: 0, rd: 0 },
    resumo: "Grande (2×2) — Animal de porte grande (Polimorfar / Forma Selvagem)",
  },
  {
    id: "macaco",
    nome: "Macaco",
    categoria: "Animais / Polimorfar",
    img: `modules/${MODULE_ID}/img/Icones/macaco.webp`,
    tamanho: "peq",
    scale: 0.8,
    alpha: 1,
    usarTint: false,
    tint: "#ffffff",
    visaoEscuro: 0,
    luzRaio: 0,
    bonus: { for: 0, des: 2, con: 0, defesa: 0, deslocamento: 3, rd: 0 },
    resumo: "Pequeno (escala 0.8) — Ágil e escalador (Forma de Macaco / Polimorfar)",
  },
  {
    id: "cachorro",
    nome: "Cachorro",
    categoria: "Animais / Polimorfar",
    img: `modules/${MODULE_ID}/img/Icones/cachorro.webp`,
    tamanho: "peq",
    scale: 0.85,
    alpha: 1,
    usarTint: false,
    tint: "#ffffff",
    visaoEscuro: 9,
    luzRaio: 0,
    bonus: { for: 0, des: 1, con: 0, defesa: 0, deslocamento: 3, rd: 0 },
    resumo: "Pequeno (escala 0.85) — Faro aguçado e mobilidade",
  },
  {
    id: "lama",
    nome: "Lhama (Lama)",
    categoria: "Animais / Polimorfar",
    img: `modules/${MODULE_ID}/img/Icones/lama.webp`,
    tamanho: "med",
    scale: 1,
    alpha: 1,
    usarTint: false,
    tint: "#ffffff",
    visaoEscuro: 0,
    luzRaio: 0,
    bonus: { for: 1, des: 0, con: 1, defesa: 0, deslocamento: 3, rd: 0 },
    resumo: "Médio (1×1) — Animal de carga e resistência",
  },
  {
    id: "coelho",
    nome: "Coelho",
    categoria: "Animais / Polimorfar",
    img: `modules/${MODULE_ID}/img/Icones/coelho.webp`,
    tamanho: "min",
    scale: 0.6,
    alpha: 1,
    usarTint: false,
    tint: "#ffffff",
    visaoEscuro: 9,
    luzRaio: 0,
    bonus: { for: -2, des: 2, con: 0, defesa: 2, deslocamento: 3, rd: 0 },
    resumo: "Minúsculo (escala 0.6) — Furtivo e veloz (Forma Sorrateira / Polimorfar)",
  },
  {
    id: "ovelha",
    nome: "Ovelha",
    categoria: "Animais / Polimorfar",
    img: `modules/${MODULE_ID}/img/Icones/ovelha.webp`,
    tamanho: "peq",
    scale: 0.85,
    alpha: 1,
    usarTint: false,
    tint: "#ffffff",
    visaoEscuro: 0,
    luzRaio: 0,
    bonus: { for: 0, des: 0, con: 1, defesa: 0, deslocamento: 0, rd: 0 },
    resumo: "Pequeno (escala 0.85) — Animal pacífico (Polimorfar / Disfarce)",
  },
  {
    id: "polimorfar",
    nome: "Polimorfar / Personalizado",
    categoria: "Personalizado",
    tamanho: "med",
    scale: 1,
    alpha: 1,
    usarTint: false,
    tint: "#ffffff",
    visaoEscuro: 0,
    luzRaio: 0,
    bonus: { for: 0, des: 0, con: 0, defesa: 0, deslocamento: 0, rd: 0 },
    resumo: "Configuração totalmente livre de aparência, sentidos e bônus",
  },
]);

export function obterTransformacaoAtiva(tokenDoc) {
  if (!tokenDoc) return null;
  if (typeof tokenDoc.getFlag === "function") {
    return tokenDoc.getFlag(MODULE_ID, FLAG_TRANSFORMACAO) || null;
  }
  return tokenDoc.flags?.[MODULE_ID]?.[FLAG_TRANSFORMACAO] || null;
}

export function obterFormasSalvas(actor) {
  if (!actor) return [];
  const raw =
    typeof actor.getFlag === "function"
      ? actor.getFlag(MODULE_ID, FLAG_FORMAS_SALVAS)
      : actor.flags?.[MODULE_ID]?.[FLAG_FORMAS_SALVAS];
  return Array.isArray(raw) ? raw : [];
}

export function resolverDimensoesTamanho(tamanhoId = "med") {
  return TAMANHOS_TRANSFORMACAO.find((t) => t.id === tamanhoId) || TAMANHOS_TRANSFORMACAO[2];
}

/**
 * Monta o ActiveEffect v14 temporário correspondente aos bônus personalizados do perfil de transformação.
 * Retorna `null` se todos os bônus forem 0.
 */
export function montarEfeitoTransformacao(nomeForma, bonus = {}, img = "icons/svg/pawprint.svg") {
  const b = bonus || {};
  const changes = [];
  const add = (key, val) => {
    const n = Number(val || 0);
    if (Number.isFinite(n) && n !== 0) {
      changes.push({ key, value: String(n), type: "add" });
    }
  };
  add("system.atributos.for.value", b.for);
  add("system.atributos.des.value", b.des);
  add("system.atributos.con.value", b.con);
  add("system.attributes.defesa.bonus", b.defesa);
  add("system.attributes.movement.walk", b.deslocamento);
  add("system.tracos.resistencias.dano.value", b.rd);

  if (!changes.length) return null;

  return {
    name: `Transformação: ${String(nomeForma || "Forma Selvagem").trim()}`,
    img: img || "icons/svg/pawprint.svg",
    type: "base",
    disabled: false,
    duration: { rounds: null, seconds: null, turns: null },
    system: { changes },
    flags: {
      tormenta20: { onuse: false, durationScene: true },
      [MODULE_ID]: { [FLAG_EFEITO_TRANSFORMACAO]: true },
    },
  };
}

/**
 * Monta o payload de atualização do TokenDocument para aplicar uma transformação,
 * preservando sempre o estado original real (mesmo ao alternar entre duas formas transformadas).
 */
export function montarPayloadTransformacao(
  tokenDoc,
  {
    nomeForma = "Forma Selvagem",
    img = "",
    tamanho = "med",
    width = null,
    height = null,
    scale = null,
    alpha = 1,
    usarTint = false,
    tint = "#ffffff",
    espelharX = false,
    visaoEscuro = 0,
    luzRaio = 0,
    alterarNome = false,
  } = {}
) {
  const atual = obterTransformacaoAtiva(tokenDoc);
  const original = atual?.original || {
    name: tokenDoc.name || "",
    img: tokenDoc.texture?.src || tokenDoc.img || "",
    width: Number(tokenDoc.width || 1),
    height: Number(tokenDoc.height || 1),
    scaleX: Number(tokenDoc.texture?.scaleX ?? 1),
    scaleY: Number(tokenDoc.texture?.scaleY ?? 1),
    alpha: Number(tokenDoc.alpha ?? 1),
    tint: tokenDoc.texture?.tint ?? null,
    sightRange: Number(tokenDoc.sight?.range ?? 0),
    sightVisionMode: tokenDoc.sight?.visionMode || "basic",
    lightDim: Number(tokenDoc.light?.dim ?? 0),
    lightBright: Number(tokenDoc.light?.bright ?? 0),
  };

  const dim = resolverDimensoesTamanho(tamanho);
  const w = Number(width) > 0 ? Number(width) : dim.width;
  const h = Number(height) > 0 ? Number(height) : dim.height;
  const scAbs = Math.max(0.25, Math.min(4, Number(scale) > 0 ? Number(scale) : dim.scale));
  const scX = espelharX ? -scAbs : scAbs;
  const alphaFinal = Math.max(0.15, Math.min(1, Number.isFinite(Number(alpha)) ? Number(alpha) : 1));
  const imgFinal = String(img || "").trim() || original.img;

  const update = {
    "texture.src": imgFinal,
    "texture.scaleX": scX,
    "texture.scaleY": scAbs,
    "texture.tint": usarTint && tint ? String(tint) : null,
    alpha: alphaFinal,
    width: w,
    height: h,
    [`flags.${MODULE_ID}.${FLAG_TRANSFORMACAO}`]: {
      ativa: true,
      nomeForma: String(nomeForma || "Forma Selvagem").trim(),
      img: imgFinal,
      tamanho,
      scale: scAbs,
      alpha: alphaFinal,
      usarTint: Boolean(usarTint),
      tint: String(tint || "#ffffff"),
      espelharX: Boolean(espelharX),
      visaoEscuro: Number(visaoEscuro || 0),
      luzRaio: Number(luzRaio || 0),
      original,
    },
  };

  const vEsc = Number(visaoEscuro || 0);
  if (vEsc > 0) {
    update["sight.enabled"] = true;
    update["sight.range"] = Math.max(vEsc, Number(original.sightRange || 0));
    update["sight.visionMode"] = "darkvision";
  }

  const lRaio = Number(luzRaio || 0);
  if (lRaio > 0) {
    update["light.bright"] = Math.round(lRaio * 0.5);
    update["light.dim"] = lRaio;
  }

  if (alterarNome && nomeForma) {
    update.name = `${original.name} (${nomeForma})`;
  }

  return update;
}

/**
 * Monta o payload de restauração para devolver o token ao estado original exato.
 */
export function montarPayloadReversao(tokenDoc) {
  const atual = obterTransformacaoAtiva(tokenDoc);
  if (!atual?.original) return null;
  const orig = atual.original;
  const payload = {
    name: orig.name,
    "texture.src": orig.img,
    "texture.scaleX": Number(orig.scaleX ?? 1),
    "texture.scaleY": Number(orig.scaleY ?? 1),
    "texture.tint": orig.tint ?? null,
    alpha: Number(orig.alpha ?? 1),
    width: Number(orig.width || 1),
    height: Number(orig.height || 1),
    [`flags.${MODULE_ID}.-=${FLAG_TRANSFORMACAO}`]: null,
  };
  if (orig.sightRange !== undefined) {
    payload["sight.range"] = Number(orig.sightRange || 0);
    payload["sight.visionMode"] = orig.sightVisionMode || "basic";
  }
  if (orig.lightDim !== undefined) {
    payload["light.dim"] = Number(orig.lightDim || 0);
    payload["light.bright"] = Number(orig.lightBright || 0);
  }
  return payload;
}

async function _removerEfeitosTransformacaoDoAtor(actor) {
  if (!actor?.effects) return;
  const ids = Array.from(actor.effects.values ? actor.effects.values() : actor.effects)
    .filter((ef) => ef?.flags?.[MODULE_ID]?.[FLAG_EFEITO_TRANSFORMACAO])
    .map((ef) => ef.id)
    .filter(Boolean);
  if (ids.length && typeof actor.deleteEmbeddedDocuments === "function") {
    await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  }
}

export async function aplicarTransformacaoToken(tokenDoc, config = {}) {
  if (!tokenDoc) {
    globalThis.ui?.notifications?.warn?.("Selecione um token no mapa para transformar.");
    return false;
  }
  const update = montarPayloadTransformacao(tokenDoc, config);
  await tokenDoc.update(update);

  const actor = tokenDoc.actor;
  if (actor) {
    await _removerEfeitosTransformacaoDoAtor(actor);
    if (config.aplicarBonus !== false && config.bonus) {
      const ef = montarEfeitoTransformacao(config.nomeForma, config.bonus, config.img);
      if (ef && typeof actor.createEmbeddedDocuments === "function") {
        await actor.createEmbeddedDocuments("ActiveEffect", [ef]);
      }
    }
  }

  globalThis.ui?.notifications?.info?.(
    `${tokenDoc.name} assumiu o perfil "${config.nomeForma || "Transformada"}".`
  );
  return true;
}

export async function reverterTransformacaoToken(tokenDoc) {
  if (!tokenDoc) {
    globalThis.ui?.notifications?.warn?.("Selecione um token transformado para reverter.");
    return false;
  }
  const update = montarPayloadReversao(tokenDoc);
  if (!update) {
    globalThis.ui?.notifications?.info?.(`${tokenDoc.name} já está em sua forma original.`);
    return false;
  }
  await tokenDoc.update(update);
  if (tokenDoc.actor) {
    await _removerEfeitosTransformacaoDoAtor(tokenDoc.actor);
  }
  globalThis.ui?.notifications?.info?.(`${update.name || tokenDoc.name} retornou à forma original.`);
  return true;
}

export async function salvarFormaFavoritaNoAtor(actor, forma) {
  if (!actor || !forma?.nomeForma) return [];
  const atuais = obterFormasSalvas(actor).filter((f) => f.id !== forma.id && f.nomeForma !== forma.nomeForma);
  const nova = {
    id: forma.id || `forma_${Date.now().toString(36)}`,
    nomeForma: String(forma.nomeForma).trim(),
    categoria: String(forma.categoria || "Personalizado").trim(),
    img: String(forma.img || "").trim(),
    tamanho: forma.tamanho || "med",
    scale: Number(forma.scale || 1),
    alpha: Number(forma.alpha ?? 1),
    usarTint: Boolean(forma.usarTint),
    tint: String(forma.tint || "#ffffff"),
    espelharX: Boolean(forma.espelharX),
    visaoEscuro: Number(forma.visaoEscuro || 0),
    luzRaio: Number(forma.luzRaio || 0),
    alterarNome: Boolean(forma.alterarNome),
    aplicarBonus: forma.aplicarBonus !== false,
    bonus: {
      for: Number(forma.bonus?.for || 0),
      des: Number(forma.bonus?.des || 0),
      con: Number(forma.bonus?.con || 0),
      defesa: Number(forma.bonus?.defesa || 0),
      deslocamento: Number(forma.bonus?.deslocamento || 0),
      rd: Number(forma.bonus?.rd || 0),
    },
  };
  const proximas = [...atuais, nova];
  if (typeof actor.setFlag === "function") {
    await actor.setFlag(MODULE_ID, FLAG_FORMAS_SALVAS, proximas);
  } else {
    await actor.update({ [`flags.${MODULE_ID}.${FLAG_FORMAS_SALVAS}`]: proximas });
  }
  return proximas;
}

export async function removerFormaFavoritaDoAtor(actor, formaId) {
  if (!actor || !formaId) return [];
  const proximas = obterFormasSalvas(actor).filter((f) => f.id !== formaId);
  if (typeof actor.setFlag === "function") {
    await actor.setFlag(MODULE_ID, FLAG_FORMAS_SALVAS, proximas);
  } else {
    await actor.update({ [`flags.${MODULE_ID}.${FLAG_FORMAS_SALVAS}`]: proximas });
  }
  return proximas;
}

/**
 * Registra o gatilho automático: ao rolar qualquer poder/magia/item de transformação
 * (Forma Selvagem, Metamorfose, Forma de Dragão, Forma de Lobo/Morcego/Cardume/Macaco, etc.),
 * abre a aba Transformação (ou reverte se for Lágrima pétrea) para o jogador/mestre que acionou.
 */
export function registrarGatilhosTransformacao({ abrirTransformacao } = {}) {
  Hooks.on("createChatMessage", (message) => {
    const autorId = message?.author?.id || message?.user?.id;
    if (autorId && globalThis.game?.user?.id && autorId !== globalThis.game.user.id) return;

    const itemNome =
      message?.flags?.tormenta20?.itemName ||
      message?.flags?.tormenta20?.roll?.itemName ||
      message?.flavor ||
      "";
    const gatilho = detectarGatilhoTransformacao(itemNome);
    if (!gatilho) return;

    const tokenId = message?.speaker?.token;
    const tokDoc = tokenId ? globalThis.canvas?.scene?.tokens?.get?.(tokenId) : null;

    if (gatilho.tipo === "reverter" && tokDoc && obterTransformacaoAtiva(tokDoc)) {
      reverterTransformacaoToken(tokDoc);
      return;
    }

    if (gatilho.tipo === "transformar" && typeof abrirTransformacao === "function") {
      if (tokDoc?.object?.control) {
        tokDoc.object.control({ releaseOthers: true });
      }
      abrirTransformacao();
    }
  });
}
