/**
 * ParasitaAleatório — Auditoria e Auto-Aplicação de Materiais, Melhorias e Encantos T20
 * Módulo extraído de `effect-repair.mjs`.
 */

import { MODULE_ID } from "./text-utils.mjs";

// =============================================================================
// AUDITORIA & AUTO-APLICAÇÃO DE UPGRADES (MATERIAIS / MELHORIAS / ENCANTOS T20)
// =============================================================================

const _MATERIAIS_T20_JS = {
  "aco-rubi": "rubySteel", "aco rubi": "rubySteel", "adamante": "adamant",
  "gelo eterno": "everlastingIce", "madeira tollon": "darkWood", "madeira de tollon": "darkWood",
  "materia vermelha": "redMatter", "mitral": "mithril", "couro de dragao": "dragonLeather",
  "metal arco-iris": "rainbowMetal", "metal arco iris": "rainbowMetal", "prata": "silver",
  "casco de monstro": "monsterHull", "couraca de kaiju": "kaijuPlating",
  "couro de bulette": "buletteLeather", "cristal de sol": "sunCrystal",
  "ferro coral": "ironCoral", "pena de kraken": "krakenFeather",
  "quitina quelicerossauro": "razzaChitin", "quitina razza": "razzaChitin",
};

const _MELHORIAS_ARMA_JS = {
  certeira: "accurate", certeiro: "accurate", pungente: "pungent", cruel: "cruel",
  atroz: "atrocious", equilibrada: "balanced", equilibrado: "balanced",
  harmonizada: "harmonized", harmonizado: "harmonized", "injecao alquimica": "injection",
  macica: "massive", macico: "massive", "mira telescopica": "scope",
  precisa: "precise", preciso: "precise", penetrante: "penetrating",
  "banhado a ouro": "golden", "banhada a ouro": "golden",
  "cravejado de gemas": "gems", "cravejada de gemas": "gems",
  discreto: "discreet", discreta: "discreet", macabro: "macabre", macabra: "macabre",
};

const _MELHORIAS_EQUIP_JS = {
  ajustada: "adjusted", ajustado: "adjusted", "sob medida": "undermeasure",
  delicada: "delicate", delicado: "delicate", espinhosa: "thorny", espinhoso: "thorny",
  polida: "polished", polido: "polished", reforcada: "reinforced", reforcado: "reinforced",
  selada: "sealed", selado: "sealed", energetico: "energetic", energetica: "energetic",
  harmonizado: "harmonized", harmonizada: "harmonized", poderoso: "powerful", poderosa: "powerful",
  potencializador: "enhancer", canalizador: "channeler", vigilante: "vigilant",
  aprimorado: "enhanced", aprimorada: "enhanced",
  "banhado a ouro": "golden", "banhada a ouro": "golden",
  "cravejado de gemas": "gems", "cravejada de gemas": "gems",
  discreto: "discreet", discreta: "discreet", macabro: "macabre", macabra: "macabre",
};

const _ENCANTOS_ARMA_JS = {
  ameacadora: "menacing", ameacador: "menacing", anticriatura: "bane", arremesso: "throwing",
  assassina: "assassin", assassino: "assassin", cacadora: "hunting", cacador: "hunting",
  congelante: "frost", conjuradora: "spellstoring", conjurador: "spellstoring",
  corrosiva: "corrosive", corrosivo: "corrosive", dancarina: "dancing", dancarino: "dancing",
  defensora: "defending", defensor: "defending", destruidora: "destroying", destruidor: "destroying",
  dilacerante: "rending", drenante: "draining", eletrica: "shock", eletrico: "shock",
  energetica: "energetic", energetico: "energetic", excruciante: "excruciating",
  flamejante: "flaming", formidavel: "formidable", lancinante: "lancinating",
  magnifica: "magnificent", magnifico: "magnificent", piedosa: "merciful", piedoso: "merciful",
  profana: "unholy", profano: "unholy", sagrada: "holy", sagrado: "holy",
  sanguinaria: "wounding", sanguinario: "wounding", trovoada: "thundering",
  trovejante: "thundering", veloz: "speed", venenosa: "venomous", venenoso: "venomous",
};

const _ENCANTOS_EQUIP_JS = {
  abascanto: "abascanth", abascanta: "abascanth", abencoado: "blessed", abencoada: "blessed",
  acrobatico: "acrobatic", acrobatica: "acrobatic", alado: "winged", alada: "winged",
  animado: "animated", animada: "animated", assustador: "frightful", assustadora: "frightful",
  caustica: "caustic", caustico: "caustic", defensor: "defending", defensora: "defending",
  escorregadio: "slick", escorregadia: "slick", esmagador: "bashing", esmagadora: "bashing",
  fantasmagorico: "ghostly", fantasmagorica: "ghostly", gelido: "frost", gelida: "frost",
  guardiao: "guardian", guardia: "guardian", hipnotico: "hypnotic", hipnotica: "hypnotic",
  ilusorio: "illusory", ilusoria: "illusory", incandescente: "incandescent",
  invulneravel: "invulnerable", opaco: "opaque", opaca: "opaque",
  protetor: "protector", protetora: "protector", refletor: "reflecting", refletora: "reflecting",
  relampejante: "lightning", reluzente: "blinding", sombrio: "shadow", sombria: "shadow",
  zeloso: "zealous", zelosa: "zealous",
};

const _TERMOS_AMBIGUOS_UP = new Set([
  "discreto", "discreta", "equilibrada", "equilibrado", "delicada", "delicado",
  "polida", "polido", "ajustada", "ajustado", "reforcada", "reforcado",
  "alado", "alada", "macabro", "macabra", "poderoso", "poderosa",
  "precisa", "preciso", "assustador", "assustadora",
]);

function _normUp(txt) {
  return String(txt || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function _escRx(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Detecta upgrades oficiais (material especial, melhorias e encantos) declarados na
 * descrição de uma `arma` ou `equipamento` (armadura/escudo/esotérico) que ainda não
 * estejam preenchidos em `system.upgrades`.
 */
export function detectarUpgradesAusentesT20(doc) {
  const tipoLow = String(doc?.type || "").trim().toLowerCase();
  if (tipoLow !== "arma" && tipoLow !== "equipamento") {
    return { faltando: [], patchUpgrades: null };
  }
  const sys = doc?.system || {};
  const subtipo = String(sys.tipo || "").trim().toLowerCase();
  if (tipoLow === "equipamento" && !["leve", "pesada", "escudo", "esoterico"].includes(subtipo)) {
    return { faltando: [], patchUpgrades: null };
  }

  const norm = _normUp(sys?.description?.value || "");
  if (!norm) return { faltando: [], patchUpgrades: null };

  const sentencas = norm.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  if (!sentencas.length) return { faltando: [], patchUpgrades: null };
  const comProp = sentencas.filter((s) => s.includes("propriedades:"));
  const relevantes = comProp.length
    ? comProp
    : [
        sentencas[0],
        ...sentencas.slice(1).filter((s) =>
          /(?:propriedades\s*:|(?:esta|este|essa|esse|ela|ele)\s+(?:e\s+um[a]?\s+|arma|armadura|escudo)|conta\s+como|funciona\s+como|possui\s+(?:a|as)\s+(?:melhoria|encanto)|feita?\s+de|forjad[ao]\s+(?:em|de)|feito\s+de|material\s+especial)/.test(s)
        ),
      ];
  const bloco = relevantes.join(" . ");

  // 1. Material especial
  let matDetectado = null;
  for (const [termo, matId] of Object.entries(_MATERIAIS_T20_JS)) {
    if (termo === "prata" && tipoLow !== "arma") continue;
    const rx = new RegExp(`(?:de|em|material\\s+especial(?:\\s+de)?)\\s+${_escRx(termo)}\\b`);
    if (rx.test(bloco)) {
      if (termo === "prata" && /(?:pecas?|moedas?|t\$|tp)\s+de\s+prata/.test(bloco)) continue;
      if (new RegExp(`esferas\\s+de\\s+${_escRx(termo)}\\b`).test(bloco)) continue;
      matDetectado = matId;
      break;
    }
  }

  const packCol = String(doc?.pack || doc?.flags?.["t20-automatized"]?.pack_sugerido || "").toLowerCase();
  const precoNum = Number(sys.preco || 0);
  const ehForte =
    bloco.includes("propriedades:") ||
    bloco.includes("melhoria") ||
    bloco.includes("superior") ||
    bloco.includes("encanto") ||
    norm.includes("artefato") ||
    packCol.includes("itens-magicos") ||
    precoNum >= 18000;
  const ehMagico =
    bloco.includes("propriedades:") ||
    bloco.includes("encanto") ||
    bloco.includes("encantad") ||
    norm.includes("artefato") ||
    norm.includes("item magico") ||
    norm.includes("arma magica") ||
    norm.includes("armadura magica") ||
    norm.includes("escudo magico") ||
    packCol.includes("itens-magicos") ||
    precoNum >= 18000;
  const mapaMel = tipoLow === "arma" ? _MELHORIAS_ARMA_JS : _MELHORIAS_EQUIP_JS;
  const mapaEnc = tipoLow === "arma" ? _ENCANTOS_ARMA_JS : _ENCANTOS_EQUIP_JS;

  const mels = [];
  for (const [termo, id] of Object.entries(mapaMel)) {
    if (mels.includes(id)) continue;
    if (_TERMOS_AMBIGUOS_UP.has(termo) && !ehForte) continue;
    if (new RegExp(`(?<![a-z0-9-])${_escRx(termo)}(?![a-z0-9-])`).test(bloco)) {
      mels.push(id);
      if (mels.length >= 4) break;
    }
  }

  const encs = [];
  if (ehMagico) {
    for (const [termo, id] of Object.entries(mapaEnc)) {
      if (encs.includes(id)) continue;
      if (_TERMOS_AMBIGUOS_UP.has(termo) && !ehForte) continue;
      if (termo === "arremesso") {
        const semCat = bloco.replace(/(?:armas?|ataques?|testes?)\s+de\s+arremesso/g, "");
        if (!/(?<![a-z0-9-])arremesso(?![a-z0-9-])/.test(semCat)) continue;
      }
      if (new RegExp(`(?<![a-z0-9-])${_escRx(termo)}(?![a-z0-9-])`).test(bloco)) {
        encs.push(id);
        if (encs.length >= 3) break;
      }
    }
  }

  if (!matDetectado && !mels.length && !encs.length) {
    return { faltando: [], patchUpgrades: null };
  }

  const upAtual = sys.upgrades && typeof sys.upgrades === "object" ? sys.upgrades : {};
  const itemType =
    Array.isArray(upAtual.itemType) && upAtual.itemType.length
      ? [...upAtual.itemType]
      : [tipoLow === "arma" ? "weapon" : subtipo === "escudo" ? "shield" : subtipo === "esoterico" ? "esoteric" : "armor"];
  const novoUp = {
    itemType,
    improvement: Array.isArray(upAtual.improvement) ? [...upAtual.improvement] : [],
    material: Array.isArray(upAtual.material) ? [...upAtual.material] : [],
    enchantment: Array.isArray(upAtual.enchantment) ? [...upAtual.enchantment] : [],
    curse: Array.isArray(upAtual.curse) ? [...upAtual.curse] : [],
    innovation: Array.isArray(upAtual.innovation) ? [...upAtual.innovation] : [],
    melhoria1: String(upAtual.melhoria1 || ""),
    melhoria2: String(upAtual.melhoria2 || ""),
    melhoria3: String(upAtual.melhoria3 || ""),
    melhoria4: String(upAtual.melhoria4 || ""),
    materialEspecial1: String(upAtual.materialEspecial1 || ""),
    encanto1: String(upAtual.encanto1 || ""),
    encanto2: String(upAtual.encanto2 || ""),
    encanto3: String(upAtual.encanto3 || ""),
    enableAutoUpgrades: true,
  };

  const faltando = [];
  if (matDetectado && !novoUp.materialEspecial1 && !novoUp.material.length) {
    novoUp.materialEspecial1 = matDetectado;
    faltando.push(`material:${matDetectado}`);
  }

  if (!novoUp.improvement.length) {
    const existMel = new Set([novoUp.melhoria1, novoUp.melhoria2, novoUp.melhoria3, novoUp.melhoria4].filter(Boolean));
    for (const m of mels) {
      if (existMel.has(m)) continue;
      for (const slot of ["melhoria1", "melhoria2", "melhoria3", "melhoria4"]) {
        if (!novoUp[slot]) {
          novoUp[slot] = m;
          existMel.add(m);
          faltando.push(`melhoria:${m}`);
          break;
        }
      }
    }
  }

  if (!novoUp.enchantment.length) {
    const existEnc = new Set([novoUp.encanto1, novoUp.encanto2, novoUp.encanto3].filter(Boolean));
    for (const e of encs) {
      if (existEnc.has(e)) continue;
      for (const slot of ["encanto1", "encanto2", "encanto3"]) {
        if (!novoUp[slot]) {
          novoUp[slot] = e;
          existEnc.add(e);
          faltando.push(`encanto:${e}`);
          break;
        }
      }
    }
  }

  return { faltando, patchUpgrades: faltando.length ? novoUp : null };
}

/**
 * Passo 1c (Manutenção QA): Audita `itens-magicos-extras` e `equipamentos-extras`
 * buscando armas/armaduras/escudos/esotéricos com material especial, melhorias ou encantos
 * citados na descrição mas ausentes em `system.upgrades`, importa-os para a pasta
 * `QA — Efeitos Corrigidos` já com `system.upgrades` preenchido e prontos para o Passo 3.
 */
export async function importarUpgradesFaltantesParaFilaQA(pastaDestino = "QA — Efeitos Corrigidos") {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Apenas o Mestre pode executar a auditoria de upgrades QA.");
    return { importados: [], ignorados: 0 };
  }
  if (_qaEmExecucao) {
    ui.notifications?.warn("Uma operação de manutenção QA já está em andamento. Aguarde concluir.");
    return { importados: [], ignorados: 0 };
  }
  _qaEmExecucao = true;
  try {
    let pasta = game.folders.find((f) => f.type === "Item" && f.name === pastaDestino);
    if (!pasta) {
      pasta = await Folder.create({ name: pastaDestino, type: "Item", sorting: "a" });
    }

    const existentesIds = new Set(
      game.items
        .filter((i) => i.folder?.id === pasta.id)
        .map((i) => i.flags?.[MODULE_ID]?.qaOrigem?.docId || i.name.toLowerCase())
    );

    const packsAlvo = [
      game.packs.get(`${MODULE_ID}.itens-magicos-extras`),
      game.packs.get(`${MODULE_ID}.equipamentos-extras`),
    ].filter(Boolean);

    const importados = [];
    let ignorados = 0;

    for (const pack of packsAlvo) {
      const docs = await pack.getDocuments();
      for (const doc of docs) {
        if (doc.type !== "arma" && doc.type !== "equipamento") continue;
        const diag = detectarUpgradesAusentesT20(doc);
        const semEfeitos = !doc.effects || doc.effects.size === 0;
        const receitaFaltante = semEfeitos ? obterReceitaAutoConfig(doc.name) : null;
        if (!diag.patchUpgrades && !receitaFaltante) continue;

        if (existentesIds.has(doc.id) || existentesIds.has(doc.name.toLowerCase())) {
          ignorados += 1;
          continue;
        }

        const dados = doc.toObject();
        delete dados._id;
        dados.folder = pasta.id;
        dados.system = dados.system || {};
        if (diag.patchUpgrades) {
          dados.system.upgrades = diag.patchUpgrades;
        }
        if (receitaFaltante) {
          dados.effects = receitaFaltante.map((ef) => ({
            ...ef,
            img: doc.img || "icons/svg/aura.svg",
          }));
        }
        dados.flags = dados.flags || {};
        dados.flags[MODULE_ID] = {
          ...(dados.flags[MODULE_ID] || {}),
          qaOrigem: {
            pack: pack.collection,
            docId: doc.id,
            folderId: doc.folder?.id || doc.folder || null,
          },
        };

        await Item.create(dados);
        existentesIds.add(doc.id);
        const resumoMotivo = [
          ...(diag.faltando || []),
          ...(receitaFaltante ? ["efeito PM"] : []),
        ].join(", ");
        importados.push(`${doc.name} (${resumoMotivo})`);
      }
    }

    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><h4>Auditoria de Upgrades (Materiais / Melhorias / Encantos)</h4><p><strong>${importados.length}</strong> item(ns) importados para <strong>${pastaDestino}</strong> já com <code>system.upgrades</code> preenchido${ignorados ? ` (${ignorados} já estavam na fila)` : ""}:</p><p style="font-size:0.85em;">${importados.join("<br>") || "Nenhum item com upgrade faltante encontrado."}</p><p class="parasita-hint">Revise os itens na pasta e clique em <strong>3. Devolver ao Compêndio (Substituir)</strong>.</p></div>`,
    });
    ui.notifications?.info(
      importados.length
        ? `${importados.length} item(ns) com upgrades faltantes importados e configurados em "${pastaDestino}"!`
        : "Nenhum item com upgrades faltantes encontrado nos compêndios."
    );
    return { importados, ignorados };
  } finally {
    _qaEmExecucao = false;
  }
}
