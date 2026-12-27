/**
 * ParasitaAleatório — Visão & Sentidos Tormenta 20 (Foundry VTT v14 Native)
 *
 * Substitui o `vision-t20` de forma 100% estável no Foundry VTT v14:
 *  - ZERO monkey-patching de `VisibilityGroup` ou `VisionSource`.
 *  - Usa apenas propriedades oficiais `token.sight` e `token.detectionModes` do Foundry v14.
 *  - Lê automaticamente `system.attributes.sentidos` (escuro, penumbra, cegas, faro, custom)
 *    e efeitos/itens/magias ativas (Visão Mística, Ver o Invisível, Visão da Verdade,
 *    Visão nas Trevas, Percepção às Cegas, Faro).
 */

import { MODULE_ID } from "./text-utils.mjs";

export const SETTING_VISAO_AUTOMATICA_T20 = "visaoAutomaticaT20";

function _norm(txt) {
  return String(txt || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Extrai todos os sentidos mecânicos T20 ativos em um Ator (ficha + efeitos ativos + poderes/magias).
 */
export function extrairSentidosT20(actor) {
  const sentidos = {
    visaoEscuro: false,
    alcanceEscuro: 0,
    visaoPenumbra: false,
    visaoTrevas: false,
    percepcaoCegas: false,
    alcanceCegas: 0,
    faro: false,
    alcanceFaro: 0,
    verInvisivel: false,
    visaoVerdade: false,
    detectarMagia: false,
  };
  if (!actor) return sentidos;

  const rawSentidos = actor.system?.attributes?.sentidos?.value;
  const lista = Array.isArray(rawSentidos) ? rawSentidos : [];
  const custom = String(actor.system?.attributes?.sentidos?.custom || "");

  // Coleta nomes de ActiveEffects ativos e poderes/habilidades relevantes
  const efeitosAtivos = (actor.effects?.contents || (Array.isArray(actor.effects) ? actor.effects : []))
    .filter((ef) => !ef?.disabled)
    .map((ef) => _norm(ef?.name || ""));
  const itensAtor = (actor.items?.contents || (Array.isArray(actor.items) ? actor.items : []))
    .map((it) => _norm(it?.name || ""));

  const textoTudo = _norm([lista.join(" "), custom, ...efeitosAtivos, ...itensAtor].join(" | "));

  const temTermo = (rx) => rx.test(textoTudo);
  const temEfeito = (rx) => efeitosAtivos.some((e) => rx.test(e)) || rx.test(_norm(custom));

  // Visão no Escuro (alcance padrão T20: 18m / 12q, ou alcance explícito se houver)
  if (lista.includes("escuro") || temTermo(/\bvisao\s+no\s+escuro\b|\bdarkvision\b/)) {
    sentidos.visaoEscuro = true;
    const m = _norm(custom).match(/escuro\s*(\d+)\s*m/);
    sentidos.alcanceEscuro = m ? Math.max(9, Number(m[1])) : 18;
  }

  // Visão na Penumbra (T20: ignora camuflagem leve por penumbra)
  if (lista.includes("penumbra") || temTermo(/\bvisao\s+na\s+penumbra\b/)) {
    sentidos.visaoPenumbra = true;
  }

  // Visão nas Trevas / Visão Abissal (enxerga inclusive em escuridão mágica)
  if (temTermo(/\bvisao\s+nas\s+trevas\b|\bvisao\s+abissal\b|\bdevils?\s*sight\b/)) {
    sentidos.visaoTrevas = true;
    sentidos.visaoEscuro = true;
    sentidos.alcanceEscuro = Math.max(sentidos.alcanceEscuro, 18);
  }

  // Percepção às Cegas (alcance padrão T20: 9m / curto, ou 18m se médio)
  if (lista.includes("cegas") || temTermo(/\bpercepcao\s+as\s+cegas\b|\bblindsight\b/)) {
    sentidos.percepcaoCegas = true;
    const m = _norm(custom).match(/cegas\s*(\d+)\s*m/);
    sentidos.alcanceCegas = m ? Math.max(9, Number(m[1])) : 9;
  }

  // Faro (T20: alcance curto = 9m)
  if (lista.includes("faro") || temTermo(/\bfaro\b/)) {
    sentidos.faro = true;
    sentidos.alcanceFaro = 9;
  }

  // Efeitos temporários ou traços permanentes de detecção mágica / invisibilidade / verdade
  if (temEfeito(/\bver\s+(?:o\s+)?invisivel\b|\bsee\s+invisibility\b/)) {
    sentidos.verInvisivel = true;
  }
  if (temEfeito(/\bvisao\s+(?:da\s+)?verdade\b|\btruesight\b/)) {
    sentidos.visaoVerdade = true;
    sentidos.verInvisivel = true;
    sentidos.visaoEscuro = true;
    sentidos.alcanceEscuro = Math.max(sentidos.alcanceEscuro, 36);
  }
  if (temEfeito(/\bvisao\s+mistica\b|\bdetectar\s+magia\b|\bdetect\s+magic\b/)) {
    sentidos.detectarMagia = true;
  }

  return sentidos;
}

/**
 * Calcula o patch nativo Foundry VTT v14 (`sight` + `detectionModes`) para um Token T20.
 */
export function calcularConfigVisaoTokenT20(actor) {
  const s = extrairSentidosT20(actor);

  let visionMode = "basic";
  let range = 0;
  let saturation = 0;
  let brightness = 0;

  if (s.visaoVerdade) {
    visionMode = "basic";
    range = Math.max(36, s.alcanceEscuro);
    brightness = 0.25;
  } else if (s.visaoTrevas) {
    visionMode = "darkvision";
    range = Math.max(18, s.alcanceEscuro);
    saturation = -0.35;
    brightness = 0.2;
  } else if (s.visaoEscuro) {
    visionMode = "darkvision";
    range = Math.max(18, s.alcanceEscuro);
    saturation = -1;
    brightness = 0;
  } else if (s.visaoPenumbra) {
    visionMode = "basic";
    range = 9;
    brightness = 0.1;
  }

  const detectionModes = [];
  const addMode = (id, modeRange) => {
    const existente = detectionModes.find((m) => m.id === id);
    if (existente) {
      existente.range = Math.max(existente.range, modeRange);
      existente.enabled = true;
    } else {
      detectionModes.push({ id, enabled: true, range: modeRange });
    }
  };

  if (range > 0) addMode("basicSight", range);
  if (s.percepcaoCegas) addMode("senseAll", s.alcanceCegas || 9);
  if (s.faro) addMode("feelTremor", s.alcanceFaro || 9);
  if (s.verInvisivel || s.visaoVerdade) addMode("seeInvisibility", s.visaoVerdade ? 36 : 18);
  if (s.detectarMagia) addMode("senseInvisibility", 9);

  return {
    sentidos: s,
    sight: {
      enabled: true,
      range,
      visionMode,
      saturation,
      brightness,
    },
    detectionModes,
  };
}

/**
 * Aplica a configuração de visão T20 no TokenDocument (ou nos tokens ativos + prototypeToken do Ator).
 */
export async function sincronizarVisaoTokenT20(alvo) {
  if (!alvo) return null;
  const isToken = alvo.documentName === "Token" || Boolean(alvo.actor && alvo.update);
  const actor = isToken ? alvo.actor : alvo;
  if (!actor) return null;

  const cfg = calcularConfigVisaoTokenT20(actor);
  const patch = {
    sight: cfg.sight,
    detectionModes: cfg.detectionModes,
  };

  if (isToken && typeof alvo.update === "function") {
    await alvo.update(patch);
    return cfg;
  }

  if (typeof actor.update === "function") {
    await actor.update({ prototypeToken: patch });
  }
  const tokensAtivos = typeof actor.getActiveTokens === "function" ? actor.getActiveTokens(false, true) : [];
  for (const tok of tokensAtivos) {
    if (typeof tok?.update === "function") {
      await tok.update(patch);
    }
  }
  return cfg;
}

let _hooksVisaoRegistrados = false;
export function registrarHooksVisaoT20(estaAtivoFn = () => true) {
  if (_hooksVisaoRegistrados || typeof globalThis.Hooks?.on !== "function") return;
  _hooksVisaoRegistrados = true;

  const visaoHabilitada = () => {
    if (!estaAtivoFn()) return false;
    try {
      return Boolean(globalThis.game?.settings?.get(MODULE_ID, SETTING_VISAO_AUTOMATICA_T20));
    } catch {
      return true;
    }
  };

  globalThis.Hooks.on("createToken", async (tokenDoc) => {
    if (!visaoHabilitada() || !globalThis.game?.user?.isGM) return;
    if (!tokenDoc?.actor) return;
    await sincronizarVisaoTokenT20(tokenDoc).catch(() => {});
  });

  globalThis.Hooks.on("updateActor", async (actor, changed) => {
    if (!visaoHabilitada() || !globalThis.game?.user?.isGM) return;
    if (!changed?.system?.attributes?.sentidos) return;
    await sincronizarVisaoTokenT20(actor).catch(() => {});
  });

  const _aoMudarEfeito = async (ef) => {
    if (!visaoHabilitada() || !globalThis.game?.user?.isGM) return;
    const actor = ef?.parent?.documentName === "Actor" ? ef.parent : ef?.parent?.parent;
    if (actor?.documentName !== "Actor") return;
    const nm = _norm(ef?.name || "");
    if (/visao|invisiv|cegas|faro|magia|trevas|escuro/.test(nm)) {
      await sincronizarVisaoTokenT20(actor).catch(() => {});
    }
  };
  globalThis.Hooks.on("createActiveEffect", _aoMudarEfeito);
  globalThis.Hooks.on("deleteActiveEffect", _aoMudarEfeito);
  globalThis.Hooks.on("updateActiveEffect", _aoMudarEfeito);
}
