/**
 * ParasitaAleatório — Automações de Equipamento & Combate T20
 *
 * Inspirado no benchmark do `t20-hayd-itens` e `t20-hayd-gmtools`:
 *  1. Atacar com Escudo (Leve 1d4, Pesado 1d6, Espinhoso +1 passo).
 *  2. Consumo automático de Munições (Flechas, Virotes, Balas, Pedras).
 *  3. Aplicação de Venenos em Armas (10 venenos oficiais T20).
 *  4. Itens Não Identificados (oculta nome real e propriedades mágicas até identificação).
 *  5. Conversor de Magia em Engenhoca (T20 p. 70 — CD 15 + PM, T$ 100 × círculo, Ofício Engenhoqueiro).
 */

import { MODULE_ID } from "./text-utils.mjs";

export const FLAG_NAO_IDENTIFICADO = "naoIdentificadoT20";
export const FLAG_VENENO_ARMA = "venenoAplicadoT20";

export const CATALOGO_VENENOS_T20 = {
  peconha_comum: { id: "peconha_comum", nome: "Peçonha Comum", cd: 15, efeito: "Perde 1d12 PV (Fort reduz à metade)." },
  beladona: { id: "beladona", nome: "Beladona", cd: 18, efeito: "Paralisado por 1 rodada (Fort evita)." },
  bruma_sonolenta: { id: "bruma_sonolenta", nome: "Bruma Sonolenta", cd: 17, efeito: "Inconsciente ou enjoado por 1 rodada." },
  cicuta: { id: "cicuta", nome: "Cicuta", cd: 16, efeito: "Perde 1d12 PV por rodada durante 3 rodadas (Fort reduz para 1 rodada)." },
  essencia_sombra: { id: "essencia_sombra", nome: "Essência de Sombra", cd: 18, efeito: "Debilitado (Fort reduz para fraco)." },
  nevoa_toxica: { id: "nevoa_toxica", nome: "Névoa Tóxica", cd: 16, efeito: "Perde 1d12 PV por rodada em área (Fort reduz)." },
  peconha_concentrada: { id: "peconha_concentrada", nome: "Peçonha Concentrada", cd: 18, efeito: "Perde 1d12 PV por rodada durante 3 rodadas (Fort reduz para 1 rodada)." },
  peconha_potente: { id: "peconha_potente", nome: "Peçonha Potente", cd: 20, efeito: "Perde 2d12 PV por rodada durante 3 rodadas (Fort reduz para 1 rodada)." },
  po_de_lich: { id: "po_de_lich", nome: "Pó de Lich", cd: 22, efeito: "Perde 4d12 PV por rodada durante 5 rodadas (Fort reduz para 1 rodada)." },
  riso_de_nimb: { id: "riso_de_nimb", nome: "Riso de Nimb", cd: 18, efeito: "Confuso por 1 cena (Fort reduz para 1 rodada)." },
};

function _norm(txt) {
  return String(txt || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Gera os dados de um ataque corpo a corpo usando um Escudo T20 (Leve 1d4, Pesado 1d6, Espinhoso +1 passo).
 */
export function montarAtaqueComEscudoT20(escudoItem) {
  if (!escudoItem) return null;
  const nomeNorm = _norm(escudoItem.name);
  const descNorm = _norm(escudoItem.system?.description?.value || "");
  const ehPesado = nomeNorm.includes("pesado") || descNorm.includes("escudo pesado");
  const upgrades = escudoItem.system?.upgrades || {};
  const temEspinhos =
    nomeNorm.includes("espinhoso") ||
    Object.values(upgrades).some((v) => String(v || "").toLowerCase() === "thorny");

  let dano = ehPesado ? "1d6" : "1d4";
  if (temEspinhos) {
    dano = ehPesado ? "1d8" : "1d6";
  }

  return {
    name: `Ataque com ${escudoItem.name}`,
    type: "arma",
    img: escudoItem.img || "icons/svg/shield.svg",
    system: {
      description: {
        value: `<p>Ataque improvisado/marcial realizado com <strong>${escudoItem.name}</strong>${temEspinhos ? " (Espinhoso: +1 passo de dano)" : ""}.</p>`,
      },
      tipo: "marcial",
      dano,
      tipoDano: temEspinhos ? "perfuracao" : "impacto",
      criticoM: 20,
      criticoX: 2,
      empunhadura: ehPesado ? "leve" : "leve",
    },
  };
}

/**
 * Consome munição compatível no inventário de um Ator (ex.: Flechas, Virotes, Balas).
 */
export async function consumirMunicaoT20(actor, termoMunicao = "flecha", quantidade = 1) {
  if (!actor) return { ok: false, motivo: "Ator inválido." };
  const qtd = Math.max(1, Math.floor(Number(quantidade || 1)));
  const alvoNorm = _norm(termoMunicao);
  const lista = actor.items?.contents || (Array.isArray(actor.items) ? actor.items : []);
  const mun = lista.find((it) => {
    const t = String(it.type || "").toLowerCase();
    const st = String(it.system?.tipo || "").toLowerCase();
    return (t === "consumivel" && (st === "ammo" || _norm(it.name).includes(alvoNorm))) && Number(it.system?.qtd ?? 0) >= qtd;
  });
  if (!mun) {
    return { ok: false, motivo: `Munição '${termoMunicao}' insuficiente no inventário.` };
  }
  const novaQtd = Math.max(0, Number(mun.system?.qtd ?? 0) - qtd);
  if (typeof mun.update === "function") {
    await mun.update({ "system.qtd": novaQtd });
  } else if (typeof actor.updateEmbeddedDocuments === "function") {
    await actor.updateEmbeddedDocuments("Item", [{ _id: mun.id || mun._id, "system.qtd": novaQtd }]);
  }
  return { ok: true, itemNome: mun.name, consumido: qtd, restante: novaQtd };
}

/**
 * Aplica um veneno oficial T20 em uma Arma (registra em flag até o próximo acerto).
 */
export async function aplicarVenenoNaArmaT20(armaItem, venenoId) {
  if (!armaItem) return { ok: false, motivo: "Arma inválida." };
  const veneno = CATALOGO_VENENOS_T20[venenoId];
  if (!veneno) return { ok: false, motivo: `Veneno desconhecido: ${venenoId}` };
  const payload = { ...veneno, cargas: 1, aplicadoEm: Date.now() };
  if (typeof armaItem.setFlag === "function") {
    await armaItem.setFlag(MODULE_ID, FLAG_VENENO_ARMA, payload);
  }
  return { ok: true, arma: armaItem.name, veneno: payload };
}

/**
 * Alterna o estado de Item Não Identificado (oculta nome real e descrição mágica em flag até identificação).
 */
export async function alternarIdentificacaoItemT20(item, identificado = false, nomeOculto = "Item Mágico Não Identificado") {
  if (!item) return { ok: false, motivo: "Item inválido." };
  const flagAtual = item.flags?.[MODULE_ID]?.[FLAG_NAO_IDENTIFICADO];

  if (!identificado) {
    if (flagAtual?.oculto) return { ok: true, oculto: true, name: item.name };
    const backup = {
      oculto: true,
      nomeOriginal: item.name,
      descricaoOriginal: item.system?.description?.value || "",
    };
    const patch = {
      name: nomeOculto,
      "system.description.value": "<p><em>Propriedades mágicas ainda não identificadas (exige teste de Misticismo).</em></p>",
      [`flags.${MODULE_ID}.${FLAG_NAO_IDENTIFICADO}`]: backup,
    };
    if (typeof item.update === "function") await item.update(patch);
    return { ok: true, oculto: true, patch };
  }

  if (!flagAtual?.oculto) return { ok: true, oculto: false, name: item.name };
  const patch = {
    name: flagAtual.nomeOriginal || item.name,
    "system.description.value": flagAtual.descricaoOriginal || item.system?.description?.value || "",
    [`flags.${MODULE_ID}.${FLAG_NAO_IDENTIFICADO}`]: { oculto: false },
  };
  if (typeof item.update === "function") await item.update(patch);
  return { ok: true, oculto: false, patch };
}

/**
 * Converte uma Magia T20 em um item Engenhoca (T20 p. 70):
 *  - CD de ativação = 15 + custo em PM (aumenta +5 a cada ativação no mesmo dia)
 *  - Preço de fabricação = T$ 100 × círculo da magia
 *  - Ocupa 1 espaço, tipo `eng` / `equipamento`, ativada com Ofício (Engenhoqueiro) sem gastar PM.
 */
export function converterMagiaEmEngenhocaT20(magiaDoc) {
  if (!magiaDoc) return null;
  const circulo = Math.max(1, Math.min(5, Number(magiaDoc.system?.circulo ?? 1)));
  const custoPmPadrao = [1, 3, 6, 10, 15][circulo - 1] ?? 1;
  const custoPm = Math.max(1, Number(magiaDoc.system?.ativacao?.custo || custoPmPadrao));
  const cdBase = 15 + custoPm;
  const precoFabricacao = 100 * circulo;
  const descOrig = magiaDoc.system?.description?.value || "";

  return {
    name: `Engenhoca: ${magiaDoc.name}`,
    type: "magia",
    img: magiaDoc.img || "icons/svg/gears.svg",
    system: {
      ...(magiaDoc.system ? JSON.parse(JSON.stringify(magiaDoc.system)) : {}),
      tipo: "eng",
      circulo,
      ativacao: {
        ...(magiaDoc.system?.ativacao || {}),
        custo: 0,
      },
      description: {
        value: `<p><strong>Engenhoca (Círculo ${circulo})</strong> — Ativação via <em>Ofício (Engenhoqueiro)</em> <strong>CD ${cdBase}</strong> (+5 por ativação adicional no mesmo dia). Custo de fabricação: <strong>T$ ${precoFabricacao}</strong> (1 espaço, não gasta PM).</p>${descOrig}`,
        chat: "",
        unidentified: "",
      },
    },
    flags: {
      [MODULE_ID]: {
        engenhoca: true,
        circulo,
        cdBase,
        precoFabricacao,
      },
    },
  };
}

/**
 * Calculadora de Dano Esperado (DPR) para Tormenta 20:
 * considera dados base (`XdY`), bônus fixo, margem de ameaça (ex.: 19 → 10% crit),
 * multiplicador de crítico (`x2`/`x3`/`x4`), dados extras não multiplicados (ex.: +1d6 flamejante)
 * e chance de acerto (ataque vs Defesa do alvo).
 */
export function calcularDanoEsperadoT20({
  formulaBase = "1d8",
  bonusFixo = 0,
  margemAmeaca = 20,
  multiplicadorCritico = 2,
  dadosExtras = "",
  bonusAtaque = 10,
  defesaAlvo = 18,
} = {}) {
  const mediaFormula = (f) => {
    let total = 0;
    for (const m of String(f || "").matchAll(/([+-]?\s*\d*)\s*d\s*(\d+)/gi)) {
      const qtd = Number(m[1].replace(/\s+/g, "") || 1);
      const faces = Number(m[2] || 0);
      if (faces > 0) total += qtd * ((faces + 1) / 2);
    }
    return total;
  };

  const mediaBase = mediaFormula(formulaBase);
  const mediaExtra = mediaFormula(dadosExtras);
  const fixo = Number(bonusFixo || 0);
  const mult = Math.max(2, Number(multiplicadorCritico || 2));
  const margem = Math.max(2, Math.min(20, Number(margemAmeaca || 20)));

  const danoNormal = mediaBase + fixo + mediaExtra;
  const danoCritico = mediaBase * mult + fixo + mediaExtra; // T20: apenas dados base multiplicam; bônus/extras somam 1x

  // No T20, 1 natural sempre erra e 20 natural sempre acerta (e ameaça crítico)
  const rolagemNecessaria = Math.max(2, Math.min(20, Number(defesaAlvo || 10) - Number(bonusAtaque || 0)));
  const facesAcerto = Math.max(1, 21 - rolagemNecessaria); // 20..rolagemNecessaria
  const facesCrit = Math.min(facesAcerto, 21 - margem);
  const facesNorm = Math.max(0, facesAcerto - facesCrit);

  const chanceAcertoPct = Math.round((facesAcerto / 20) * 100);
  const dpr = Math.round(((facesNorm * danoNormal + facesCrit * danoCritico) / 20) * 100) / 100;

  return {
    danoNormal: Math.round(danoNormal * 10) / 10,
    danoCritico: Math.round(danoCritico * 10) / 10,
    chanceAcertoPct,
    dpr,
  };
}

/**
 * Calcula dano final considerando RD, Vulnerabilidade (+50% no T20) e Imunidade.
 */
export function aplicarDanoComResistenciaT20(danoBruto, { rd = 0, vulneravel = false, imune = false } = {}) {
  const bruto = Math.max(0, Math.floor(Number(danoBruto || 0)));
  if (imune) return { danoFinal: 0, absorvido: bruto, detalhe: "Imune (0 de dano)." };
  const comVuln = vulneravel ? Math.floor(bruto * 1.5) : bruto;
  const red = Math.max(0, Math.floor(Number(rd || 0)));
  const danoFinal = Math.max(0, comVuln - red);
  return {
    danoFinal,
    absorvido: Math.max(0, comVuln - danoFinal),
    detalhe: `${bruto}${vulneravel ? ` ×1,5 (${comVuln})` : ""}${red ? ` − RD ${red}` : ""} = ${danoFinal}`,
  };
}

export const ESTADO_DPR_PADRAO = Object.freeze({
  dprFormulaBase: "1d8",
  dprBonusFixo: 4,
  dprMargemAmeaca: 19,
  dprMultCrit: 2,
  dprDadosExtras: "",
  dprBonusAtaque: 10,
  dprDefesaAlvo: 18,
  dprRd: 0,
  dprVulneravel: false,
  dprImune: false,
});

export function prepararContextoDpr(estado = {}) {
  const dprCalc = calcularDanoEsperadoT20({
    formulaBase: estado.dprFormulaBase,
    bonusFixo: estado.dprBonusFixo,
    margemAmeaca: estado.dprMargemAmeaca,
    multiplicadorCritico: estado.dprMultCrit,
    dadosExtras: estado.dprDadosExtras,
    bonusAtaque: estado.dprBonusAtaque,
    defesaAlvo: estado.dprDefesaAlvo,
  });
  const optsRes = { rd: estado.dprRd, vulneravel: estado.dprVulneravel, imune: estado.dprImune };
  const dprResNormal = aplicarDanoComResistenciaT20(dprCalc.danoNormal, optsRes);
  const dprResCritico = aplicarDanoComResistenciaT20(dprCalc.danoCritico, optsRes);
  const dprResumoChat =
    `Fórmula ${estado.dprFormulaBase}${estado.dprBonusFixo ? ` + ${estado.dprBonusFixo}` : ""}` +
    `${estado.dprDadosExtras ? ` + ${estado.dprDadosExtras}` : ""} (${estado.dprMargemAmeaca}/×${estado.dprMultCrit}) · ` +
    `Ataque +${estado.dprBonusAtaque} vs Def ${estado.dprDefesaAlvo} → Acerto ${dprCalc.chanceAcertoPct}% | ` +
    `Normal ${dprCalc.danoNormal} (pós-RD: ${dprResNormal.danoFinal}) | ` +
    `Crítico ${dprCalc.danoCritico} (pós-RD: ${dprResCritico.danoFinal}) | DPR ${dprCalc.dpr}`;
  return { dprCalc, dprResNormal, dprResCritico, dprResumoChat };
}

export function vincularInputsDpr(bindFn) {
  const campos = [
    ["dprFormulaBase", (v) => v], ["dprBonusFixo", (v) => Number(v || 0)],
    ["dprMargemAmeaca", (v) => Number(v || 20)], ["dprMultCrit", (v) => Number(v || 2)],
    ["dprDadosExtras", (v) => v], ["dprBonusAtaque", (v) => Number(v || 0)],
    ["dprDefesaAlvo", (v) => Number(v || 10)], ["dprRd", (v) => Number(v || 0)],
    ["dprVulneravel", (v) => Boolean(v)], ["dprImune", (v) => Boolean(v)],
  ];
  for (const [k, parse] of campos) bindFn(`[name="${k}"]`, k, parse);
}
