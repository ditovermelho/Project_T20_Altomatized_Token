/**
 * ParasitaAleatório — Auras no Mapa, Dano Contínuo (DoT) & Controle de Metagame T20
 *
 * Inspirado no benchmark do `t20-hayd-gmtools`, implementado de forma isolada e
 * 100% compatível com Foundry VTT v14 + `tormenta20` v1.6.7.
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";

export const FLAG_AURAS_TOKEN = "aurasT20";
export const FLAG_DOT_ATOR = "danoContinuoT20";

export const CATALOGO_AURAS_T20 = {
  presenca_aterradora: {
    id: "presenca_aterradora",
    nome: "Presença Aterradora",
    raioMetros: 9,
    alvo: "inimigos",
    resistencia: "vont",
    efeito: "Abalado (ou Apavorado se falhar por 5+).",
  },
  aura_medo: {
    id: "aura_medo",
    nome: "Aura de Medo",
    raioMetros: 9,
    alvo: "inimigos",
    resistencia: "vont",
    efeito: "Abalado enquanto permanecer na aura.",
  },
  aura_chamas: {
    id: "aura_chamas",
    nome: "Aura de Chamas",
    raioMetros: 3,
    alvo: "inimigos",
    dano: "2d6",
    tipoDano: "fogo",
    resistencia: "refl",
    efeito: "Sofre 2d6 de dano de fogo no início do turno (Ref reduz à metade).",
  },
  aura_divina: {
    id: "aura_divina",
    nome: "Aura Divina / Sagrada",
    raioMetros: 9,
    alvo: "aliados",
    efeito: "Aliados no alcance recebem +2 em testes de resistência.",
  },
};

export const CATALOGO_DANO_CONTINUO_T20 = {
  em_chamas: {
    id: "em_chamas",
    nome: "Em Chamas",
    formula: "1d6",
    tipoDano: "fogo",
    testeEncerrar: "Ação padrão (apagar fogo) ou Reflexos CD 15",
  },
  sangrando: {
    id: "sangrando",
    nome: "Sangrando",
    formula: "1d6",
    tipoDano: "perda",
    testeEncerrar: "Constituição CD 15 (no início do turno)",
  },
  acido: {
    id: "acido",
    nome: "Ácido Contínuo",
    formula: "2d4",
    tipoDano: "acido",
    testeEncerrar: "Ação padrão para limpar o ácido",
  },
  veneno_leve: {
    id: "veneno_leve",
    nome: "Envenenado (Leve)",
    formula: "1d12",
    tipoDano: "veneno",
    testeEncerrar: "Fortitude CD 15 ou término da duração",
  },
  veneno_grave: {
    id: "veneno_grave",
    nome: "Envenenado (Grave)",
    formula: "2d12",
    tipoDano: "veneno",
    testeEncerrar: "Fortitude CD 20 ou término da duração",
  },
};

/**
 * Controle de Metagame: converte PV atual/máximo de ameaças em rótulo qualitativo sem expor números.
 */
export function formatarEstadoSaudeMetagame(pvAtual, pvMax) {
  const atual = Number(pvAtual ?? 0);
  const max = Math.max(1, Number(pvMax ?? 1));
  if (atual <= 0) return { estado: "caido", label: "Caído / Inconsciente", cor: "#7f1d1d" };
  const pct = atual / max;
  if (pct >= 1) return { estado: "ileso", label: "Ileso", cor: "#15803d" };
  if (pct >= 0.75) return { estado: "arranhado", label: "Arranhado", cor: "#4d7c0f" };
  if (pct >= 0.5) return { estado: "ferido", label: "Ferido", cor: "#ca8a04" };
  if (pct >= 0.25) return { estado: "muito_ferido", label: "Muito Ferido", cor: "#ea580c" };
  return { estado: "beira_morte", label: "À Beira da Morte", cor: "#b91c1c" };
}

/**
 * Calcula quais tokens estão dentro do raio (em metros) de um token de origem.
 * Considera distância euclidiana convertida por `gridSizePx` e `gridDistMetros` (padrão T20: 1,5m por quadrado).
 */
export function calcularTokensNaAura(
  origem,
  tokens = [],
  { raioMetros = 9, alvo = "todos", gridSizePx = 100, gridDistMetros = 1.5 } = {}
) {
  if (!origem) return [];
  const ox = Number(origem.x ?? 0);
  const oy = Number(origem.y ?? 0);
  const dispOrigem = Number(origem.disposition ?? 0);
  const afetados = [];

  for (const tok of Array.isArray(tokens) ? tokens : []) {
    if (!tok || tok.id === origem.id) continue;
    const tx = Number(tok.x ?? 0);
    const ty = Number(tok.y ?? 0);
    const distPx = Math.hypot(tx - ox, ty - oy);
    const distMetros = (distPx / Math.max(1, gridSizePx)) * Math.max(0.5, gridDistMetros);
    if (distMetros > raioMetros + 0.01) continue;

    const dispTok = Number(tok.disposition ?? 0);
    if (alvo === "inimigos" && dispTok === dispOrigem) continue;
    if (alvo === "aliados" && dispTok !== dispOrigem) continue;

    afetados.push({
      id: tok.id,
      name: tok.name || "Token",
      distanciaMetros: Math.round(distMetros * 10) / 10,
    });
  }
  return afetados;
}

/** Registra ou atualiza uma aura mecânica em um TokenDocument. */
export async function registrarAuraNoToken(tokenDoc, auraIdOuCfg, cd = 15) {
  if (!tokenDoc || typeof tokenDoc.setFlag !== "function") return null;
  const base = typeof auraIdOuCfg === "string" ? CATALOGO_AURAS_T20[auraIdOuCfg] : auraIdOuCfg;
  if (!base) return null;
  const atual = Array.isArray(tokenDoc.flags?.[MODULE_ID]?.[FLAG_AURAS_TOKEN])
    ? [...tokenDoc.flags[MODULE_ID][FLAG_AURAS_TOKEN]]
    : [];
  const novo = { ...base, cd: Number(cd || 15) };
  const idx = atual.findIndex((a) => a.id === novo.id);
  if (idx >= 0) atual[idx] = novo;
  else atual.push(novo);
  await tokenDoc.setFlag(MODULE_ID, FLAG_AURAS_TOKEN, atual);
  return novo;
}

/** Registra dano contínuo (DoT) ativo em um Ator para disparo automático na virada do turno. */
export async function registrarDanoContinuo(actor, tipoIdOuCfg, { rodadas = 3, cd = 15 } = {}) {
  if (!actor || typeof actor.setFlag !== "function") return null;
  const base = typeof tipoIdOuCfg === "string" ? CATALOGO_DANO_CONTINUO_T20[tipoIdOuCfg] : tipoIdOuCfg;
  if (!base) return null;
  const atual = Array.isArray(actor.flags?.[MODULE_ID]?.[FLAG_DOT_ATOR])
    ? [...actor.flags[MODULE_ID][FLAG_DOT_ATOR]]
    : [];
  const entrada = { ...base, rodadasRestantes: Math.max(1, Number(rodadas || 1)), cd: Number(cd || 15) };
  const idx = atual.findIndex((d) => d.id === entrada.id);
  if (idx >= 0) atual[idx] = entrada;
  else atual.push(entrada);
  await actor.setFlag(MODULE_ID, FLAG_DOT_ATOR, atual);
  return entrada;
}

/**
 * Processa o tick de Dano Contínuo no início do turno de um Ator (decrementa rodadas e prepara card).
 */
export async function processarDanoContinuoTurno(actor) {
  if (!actor) return [];
  const lista = Array.isArray(actor.flags?.[MODULE_ID]?.[FLAG_DOT_ATOR])
    ? actor.flags[MODULE_ID][FLAG_DOT_ATOR]
    : [];
  if (!lista.length) return [];

  const disparados = [];
  const restantes = [];
  for (const dot of lista) {
    disparados.push({
      id: dot.id,
      nome: dot.nome,
      formula: dot.formula,
      tipoDano: dot.tipoDano,
      testeEncerrar: dot.testeEncerrar,
      rodadasRestantes: Math.max(0, Number(dot.rodadasRestantes || 1) - 1),
    });
    if (Number(dot.rodadasRestantes || 1) > 1) {
      restantes.push({ ...dot, rodadasRestantes: Number(dot.rodadasRestantes) - 1 });
    }
  }

  if (typeof actor.setFlag === "function") {
    await actor.setFlag(MODULE_ID, FLAG_DOT_ATOR, restantes);
  }
  return disparados;
}

let _hooksAurasRegistrados = false;
export function registrarHooksAurasEDanoContinuo(estaAtivoFn = () => true) {
  if (_hooksAurasRegistrados || typeof globalThis.Hooks?.on !== "function") return;
  _hooksAurasRegistrados = true;

  globalThis.Hooks.on("updateCombat", async (combat, changed) => {
    if (!estaAtivoFn() || !globalThis.game?.user?.isGM) return;
    if (changed.turn === undefined && changed.round === undefined) return;
    const combatant = combat?.combatant;
    const actor = combatant?.actor;
    if (!actor) return;

    // 1. Disparo de Dano Contínuo (DoT)
    const dots = await processarDanoContinuoTurno(actor);
    if (dots.length && globalThis.ChatMessage?.create) {
      const linhas = dots
        .map((d) => `<li><strong>${escapeHtml(d.nome)}</strong>: [[/r ${escapeHtml(d.formula)}]] (${escapeHtml(d.tipoDano)}) — <small>${escapeHtml(d.testeEncerrar)}</small></li>`)
        .join("");
      await globalThis.ChatMessage.create({
        content: `<div class="parasita-chat-card"><strong>Dano Contínuo — ${escapeHtml(actor.name)}</strong><ul>${linhas}</ul></div>`,
      });
    }

    // 2. Checagem de Auras de outros tokens na cena atingindo o combatente atual
    const tokDoc = combatant?.token;
    const sceneTokens = globalThis.canvas?.scene?.tokens?.contents || [];
    if (tokDoc && sceneTokens.length) {
      const gridSize = globalThis.canvas?.scene?.grid?.size || 100;
      const gridDist = globalThis.canvas?.scene?.grid?.distance || 1.5;
      const avisosAura = [];
      for (const outro of sceneTokens) {
        const auras = outro.flags?.[MODULE_ID]?.[FLAG_AURAS_TOKEN];
        if (!Array.isArray(auras) || !auras.length || outro.id === tokDoc.id) continue;
        for (const aura of auras) {
          const atingidos = calcularTokensNaAura(outro, [tokDoc], {
            raioMetros: aura.raioMetros || 9,
            alvo: aura.alvo || "inimigos",
            gridSizePx: gridSize,
            gridDistMetros: gridDist,
          });
          if (atingidos.length) {
            avisosAura.push(`<li><strong>${escapeHtml(aura.nome)}</strong> (de ${escapeHtml(outro.name)}, CD ${aura.cd || 15}): ${escapeHtml(aura.efeito || "")}</li>`);
          }
        }
      }
      if (avisosAura.length && globalThis.ChatMessage?.create) {
        await globalThis.ChatMessage.create({
          content: `<div class="parasita-chat-card"><strong>Auras Ativas sobre ${escapeHtml(actor.name)}</strong><ul>${avisosAura.join("")}</ul></div>`,
        });
      }
    }
  });
}
