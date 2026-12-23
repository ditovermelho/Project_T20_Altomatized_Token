/**
 * ParasitaAleatório — Injeção Dinâmica de Aprimoramentos Extras de Magias (Foundry VTT v14 / tormenta20 v1.6.7)
 *
 * Elimina a necessidade de duplicar magias no compêndio (como "Conjurar Mortos-vivos: Novos Aprimoramentos").
 * Quando uma magia é inserida na ficha do personagem (ou quando o personagem altera divindade/classe/poderes),
 * o Parasita avalia automaticamente quais aprimoramentos extras são válidos para aquela ficha e os injeta
 * diretamente na aba Efeitos da magia (onuse + self, sem duplicatas), removendo os que deixarem de ser válidos.
 */

import { MODULE_ID, normalizarNome } from "./text-utils.mjs";

function _obterItensAtor(actor) {
  if (!actor?.items) return [];
  return Array.isArray(actor.items) ? actor.items : Array.from(actor.items.values ? actor.items.values() : actor.items);
}

function _obterEfeitosItem(item) {
  if (!item?.effects) return [];
  return Array.isArray(item.effects) ? item.effects : Array.from(item.effects.values ? item.effects.values() : item.effects);
}

export function atorEhDevotoDe(actor, deusNome) {
  const div = normalizarNome(actor?.system?.detalhes?.divindade || "");
  const alvo = normalizarNome(deusNome);
  return Boolean(div && alvo && div.includes(alvo));
}

export function atorPossuiClasseOuPoder(actor, termos = []) {
  const itens = _obterItensAtor(actor);
  const alvos = termos.map(normalizarNome).filter(Boolean);
  if (!alvos.length) return false;
  for (const it of itens) {
    const n = normalizarNome(it?.name || "");
    const sub = normalizarNome(it?.system?.subtipo || "");
    for (const a of alvos) {
      if (n === a || n.includes(a) || sub === a || sub.includes(a)) return true;
    }
  }
  return false;
}

export function atorEhConjuradorArcano(actor, spell = null) {
  if (normalizarNome(spell?.system?.tipo || "") === "arc") return true;
  if (atorPossuiClasseOuPoder(actor, ["arcanista", "bardo", "necromante", "mago", "feiticeiro", "bruxo"])) {
    return true;
  }
  // Também verifica se o ator possui magias arcanas
  return _obterItensAtor(actor).some((i) => i?.type === "magia" && normalizarNome(i?.system?.tipo || "") === "arc");
}

function _magiaEhDeArea(spell) {
  const area = String(spell?.system?.area || "").trim();
  return area.length > 0 && area !== "-" && area !== "—";
}

function _magiaTemResistenciaFortitude(spell) {
  const res = normalizarNome(spell?.system?.resistencia?.pericia || spell?.system?.resistencia?.txt || "");
  return res.includes("fort");
}

function _magiaCausaDanoDeFogoComResistencia(spell) {
  const res = normalizarNome(spell?.system?.resistencia?.pericia || spell?.system?.resistencia?.txt || "");
  if (!res) return false;
  const rolls = Array.isArray(spell?.system?.rolls) ? spell.system.rolls : [];
  const temFogoRoll = rolls.some((r) =>
    (r?.parts || []).some((p) => normalizarNome(Array.isArray(p) ? p[1] : "").includes("fogo"))
  );
  if (temFogoRoll) return true;
  const desc = normalizarNome(spell?.system?.description?.value || "");
  return desc.includes("dano de fogo");
}

/**
 * Catálogo oficial de aprimoramentos extras injetáveis por ficha de personagem.
 */
export const APRIMORAMENTOS_EXTRAS_MAGIAS_T20 = Object.freeze([
  // === Conjurar Mortos-Vivos (Ameaças de Arton) ===
  {
    id: "cmv_furia_tauron",
    magiaAlvo: "conjurar mortos-vivos",
    nome: "+3 PM: em vez de esqueletos, conjura fúrias de Tauron. Requer 3º círculo.",
    descricao:
      "<p><strong>Fúria de Tauron (Ameaças de Arton):</strong> como esqueletos, mas tamanho Pequeno, deslocamento de voo 12m, incorpóreo, Des 5, Defesa 18 e causam 1d6 trevas + 1d6 fogo. Criaturas vivas atingidas ficam desprevenidas por 1 rodada e em chamas (Fort CD da magia evita). <strong>Requer 3º círculo.</strong></p>",
    custo: 3,
    changes: [],
    validoPara: () => true,
  },
  {
    id: "cmv_soterrado",
    magiaAlvo: "conjurar mortos-vivos",
    nome: "+2 PM (Apenas Arcanos): em vez de esqueletos, conjura soterrados. Requer 3º círculo.",
    descricao:
      "<p><strong>Soterrado (Ameaças de Arton — Apenas Arcanos):</strong> como esqueletos, mas causam dano de frio e criaturas atingidas devem passar em Fortitude ou ficam enredadas por 1 rodada. <strong>Requer 3º círculo.</strong></p>",
    custo: 2,
    changes: [],
    validoPara: (actor, spell) => atorEhConjuradorArcano(actor, spell),
  },
  {
    id: "cmv_guerreiro_perpetuo",
    magiaAlvo: "conjurar mortos-vivos",
    nome: "+3 PM (Apenas Devotos de Arsenal): em vez de esqueletos, conjura guerreiros perpétuos. Requer 3º círculo.",
    descricao:
      "<p><strong>Guerreiro Perpétuo (Ameaças de Arton — Apenas Devotos de Arsenal):</strong> como esqueletos, mas For 5, Des 4, Defesa 33, incorpóreo e causam 3d6 de impacto duas vezes por ação. <strong>Requer 3º círculo.</strong></p>",
    custo: 3,
    changes: [],
    validoPara: (actor) => atorEhDevotoDe(actor, "Arsenal"),
  },
  {
    id: "cmv_zumbi_peconha",
    magiaAlvo: "conjurar mortos-vivos",
    nome: "+3 PM (Apenas Devotos de Sszzaas): em vez de esqueletos, conjura zumbis peçonha. Requer 3º círculo.",
    descricao:
      "<p><strong>Zumbi Peçonha (Ameaças de Arton — Apenas Devotos de Sszzaas):</strong> como esqueletos, mas For 3, Des 1, Defesa 25 e causam 1d8+1 trevas + perda de 2d6 PV por veneno; criaturas atingidas ficam atordoadas por 1 rodada (1x/cena) e depois fracas (Fort reduz para fracas por 1 rodada). <strong>Requer 3º círculo.</strong></p>",
    custo: 3,
    changes: [],
    validoPara: (actor) => atorEhDevotoDe(actor, "Sszzaas"),
  },

  // === Resistência à Tormenta (Bruxo da Tormenta) -> Resistência a Energia ===
  {
    id: "res_tormenta_extra",
    magiaAlvo: "resistencia a energia",
    nome: "+2 PM (Resistência à Tormenta): fornece resistência a dano da Tormenta/lefeu (+5 RD).",
    descricao:
      "<p>Concedido pelo poder <em>Resistência à Tormenta</em> (Bruxo da Tormenta): aplica a proteção da magia contra efeitos da Tormenta e ataques de criaturas lefeu.</p>",
    custo: 2,
    changes: [],
    validoPara: (actor) => atorPossuiClasseOuPoder(actor, ["resistencia a tormenta"]),
  },

  // === Poderes genéricos que adicionam aprimoramentos a categorias de magias ===
  {
    id: "poder_flecha_explosiva",
    magiaAlvo: "*",
    nome: "+2 PM (Flecha Explosiva): faz um ataque à distância com arco arcano como parte da execução.",
    descricao:
      "<p>Concedido por <em>Flecha Explosiva</em> (Arqueiro de Lenórienn): válido para magias de área.</p>",
    custo: 2,
    changes: [],
    validoPara: (actor, spell) =>
      atorPossuiClasseOuPoder(actor, ["flecha explosiva"]) && _magiaEhDeArea(spell),
  },
  {
    id: "poder_magia_venenosa",
    magiaAlvo: "*",
    nome: "+1 PM (Magia Venenosa): criaturas que falharem em Fortitude perdem 1d12 PV por veneno.",
    descricao:
      "<p>Concedido por <em>Magia Venenosa</em> (Sszzaas): válido para magias com teste de resistência de Fortitude.</p>",
    custo: 1,
    changes: [],
    validoPara: (actor, spell) =>
      atorPossuiClasseOuPoder(actor, ["magia venenosa"]) && _magiaTemResistenciaFortitude(spell),
  },
  {
    id: "poder_proeminencia_solar",
    magiaAlvo: "*",
    nome: "+1 PM (Proeminência Solar): criaturas que falharem na resistência ficam ofuscadas (ou cegas).",
    descricao:
      "<p>Concedido por <em>Proeminência Solar</em> (Azgher): válido para magias que causam dano de fogo com teste de resistência.</p>",
    custo: 1,
    changes: [],
    validoPara: (actor, spell) =>
      atorPossuiClasseOuPoder(actor, ["proeminencia solar"]) && _magiaCausaDanoDeFogoComResistencia(spell),
  },
]);

/**
 * Monta o ActiveEffect v14 de aprimoramento (onuse + self) para ser embutido na magia.
 */
export function montarActiveEffectAprimoramento(regra) {
  return {
    name: regra.nome,
    type: "base",
    img: "icons/svg/upgrade.svg",
    disabled: true,
    transfer: false,
    description: regra.descricao || "",
    duration: { value: null, units: "seconds", expiry: null, expired: false },
    system: {
      changes: regra.changes || [],
      identifier: "",
      targets: [],
      status: null,
      onuse: true,
      abilityUse: {
        description: regra.nome,
        automatic: false,
        aumenta: false,
        custo: Number(regra.custo || 0),
        names: [],
        types: ["self"],
      },
      aura: { isAura: false, range: 0 },
      upgrade: { type: null, itemType: [] },
    },
    flags: {
      tormenta20: {
        onuse: true,
        durationScene: false,
        self: true,
        attack: false,
        skill: false,
        ability: false,
        power: false,
        equipment: false,
        spell: false,
        consumable: false,
        items: "",
        aumenta: false,
        custo: String(regra.custo || 0),
      },
      [MODULE_ID]: {
        aprimoramentoExtraId: regra.id,
      },
    },
  };
}

/**
 * Avalia quais aprimoramentos extras são válidos para (actor, spell).
 * Função pura para testes unitários.
 */
export function avaliarAprimoramentosExtrasParaMagia(actor, spell) {
  if (!actor || !spell || spell.type !== "magia") return [];
  const nomeMagia = normalizarNome(spell.name || "");
  if (!nomeMagia) return [];

  const validos = [];
  for (const regra of APRIMORAMENTOS_EXTRAS_MAGIAS_T20) {
    const alvo = normalizarNome(regra.magiaAlvo || "");
    const bateMagia = alvo === "*" || nomeMagia === alvo || nomeMagia.startsWith(`${alvo}:`) || nomeMagia.includes(alvo);
    if (!bateMagia) continue;
    if (regra.validoPara(actor, spell)) {
      validos.push(regra);
    }
  }
  return validos;
}

/**
 * Sincroniza os aprimoramentos extras gerenciados pelo Parasita em uma magia específica de um ator:
 * - Adiciona os aprimoramentos válidos que ainda não estão presentes.
 * - Remove aprimoramentos gerenciados pelo Parasita que deixaram de ser válidos para a ficha.
 */
export async function sincronizarAprimoramentosNaMagia(actor, spell) {
  if (!actor || !spell || spell.type !== "magia") return { adicionados: 0, removidos: 0 };
  const validos = avaliarAprimoramentosExtrasParaMagia(actor, spell);
  const validosIds = new Set(validos.map((r) => r.id));

  const efeitosAtuais = _obterEfeitosItem(spell);
  const jaPresentesIds = new Set();
  const idsRemover = [];

  for (const ef of efeitosAtuais) {
    const managedId = ef?.flags?.[MODULE_ID]?.aprimoramentoExtraId || ef?.getFlag?.(MODULE_ID, "aprimoramentoExtraId");
    if (!managedId) continue;
    if (!validosIds.has(managedId)) {
      if (ef.id || ef._id) idsRemover.push(ef.id || ef._id);
    } else {
      jaPresentesIds.add(managedId);
    }
  }

  const efeitosCriar = validos
    .filter((r) => !jaPresentesIds.has(r.id))
    .map((r) => montarActiveEffectAprimoramento(r));

  if (idsRemover.length && typeof spell.deleteEmbeddedDocuments === "function") {
    await spell.deleteEmbeddedDocuments("ActiveEffect", idsRemover);
  }
  if (efeitosCriar.length && typeof spell.createEmbeddedDocuments === "function") {
    await spell.createEmbeddedDocuments("ActiveEffect", efeitosCriar);
  }

  return { adicionados: efeitosCriar.length, removidos: idsRemover.length };
}

/**
 * Sincroniza todas as magias de um ator (útil ao mudar divindade, classe ou adicionar/remover poderes).
 */
export async function sincronizarAprimoramentosMagiasDoAtor(actor) {
  if (!actor) return { adicionados: 0, removidos: 0 };
  const magias = _obterItensAtor(actor).filter((i) => i?.type === "magia");
  let adicionados = 0;
  let removidos = 0;
  for (const m of magias) {
    const r = await sincronizarAprimoramentosNaMagia(actor, m);
    adicionados += r.adicionados;
    removidos += r.removidos;
  }
  return { adicionados, removidos };
}

/**
 * Registra os hooks no Foundry VTT v14 para injeção automática de aprimoramentos válidos.
 */
export function registrarHooksAprimoramentosMagias(estaAtivoFn) {
  if (typeof globalThis.Hooks === "undefined") return;

  Hooks.on("createItem", async (item, _opts, userId) => {
    if (estaAtivoFn && !estaAtivoFn()) return;
    if (globalThis.game?.user?.id && userId && userId !== globalThis.game.user.id) return;
    const actor = item?.parent;
    if (!actor || actor.documentName !== "Actor") return;

    if (item.type === "magia") {
      const res = await sincronizarAprimoramentosNaMagia(actor, item);
      if (res.adicionados > 0) {
        globalThis.ui?.notifications?.info?.(
          `ParasitaAleatório: ${res.adicionados} aprimoramento(s) extra(s) válido(s) injetado(s) em "${item.name}" para ${actor.name}!`
        );
      }
    } else if (item.type === "poder" || item.type === "classe") {
      await sincronizarAprimoramentosMagiasDoAtor(actor);
    }
  });

  Hooks.on("deleteItem", async (item, _opts, userId) => {
    if (estaAtivoFn && !estaAtivoFn()) return;
    if (globalThis.game?.user?.id && userId && userId !== globalThis.game.user.id) return;
    const actor = item?.parent;
    if (!actor || actor.documentName !== "Actor") return;
    if (item.type === "poder" || item.type === "classe") {
      await sincronizarAprimoramentosMagiasDoAtor(actor);
    }
  });

  Hooks.on("updateActor", async (actor, changes, _opts, userId) => {
    if (estaAtivoFn && !estaAtivoFn()) return;
    if (globalThis.game?.user?.id && userId && userId !== globalThis.game.user.id) return;
    if (changes?.system?.detalhes?.divindade !== undefined) {
      await sincronizarAprimoramentosMagiasDoAtor(actor);
    }
  });
}
