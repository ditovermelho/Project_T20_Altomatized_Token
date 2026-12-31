/**
 * ParasitaAleatório — Grupos de Jogadores & Controle de Loja da Campanha (`party-groups.mjs`)
 *
 * Gerencia:
 *  - Grupos de PJs da campanha (`gruposJogadores`), vinculando membros (`character`),
 *    Baú do Grupo (`simple`) e Base / Domínio (`bases`).
 *  - Estado global da Loja da campanha (`lojaAtivaCampanha`), controlado exclusivamente pelo GM.
 *  - Resolução pura de recursos disponíveis para um personagem jogador (`obterRecursosGrupoParaJogador`).
 */

import { MODULE_ID } from "./text-utils.mjs";

export const SETTING_GRUPOS_JOGADORES = "gruposJogadores";
export const SETTING_LOJA_ATIVA = "lojaAtivaCampanha";

function _gerarIdGrupo(existentes = []) {
  const ids = new Set(existentes.map((g) => String(g?.id || "")));
  let candidato = `grp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  let tentativa = 1;
  while (ids.has(candidato)) {
    candidato = `grp_${Date.now().toString(36)}_${tentativa++}`;
  }
  return candidato;
}

function _normalizarGrupo(bruto, idx = 0) {
  if (!bruto || typeof bruto !== "object") return null;
  const id = String(bruto.id || "").trim() || `grp_${idx + 1}`;
  const nome = String(bruto.nome || "").trim() || `Grupo ${idx + 1}`;
  const membrosRaw = Array.isArray(bruto.membrosIds) ? bruto.membrosIds : [];
  const membrosIds = Array.from(
    new Set(membrosRaw.map((m) => String(m?.id ?? m ?? "").trim()).filter(Boolean))
  );
  const bauAtivo = Boolean(bruto.bauAtivo);
  const bauActorId = String(bruto.bauActorId || "").trim();
  const baseAtiva = Boolean(bruto.baseAtiva);
  const baseActorId = String(bruto.baseActorId || "").trim();

  return {
    id,
    nome,
    membrosIds,
    bauAtivo,
    bauActorId,
    baseAtiva,
    baseActorId,
  };
}

/**
 * Lê e normaliza a lista de Grupos de Jogadores da campanha.
 * Aceita um array/JSON explícito em `salvoOpcional` para uso puro/testável.
 *
 * @param {any} [salvoOpcional=null]
 * @returns {Array<{ id: string, nome: string, membrosIds: string[], bauAtivo: boolean, bauActorId: string, baseAtiva: boolean, baseActorId: string }>}
 */
export function lerGruposJogadores(salvoOpcional = null) {
  let raw = salvoOpcional;
  if (raw === null || raw === undefined) {
    try {
      raw = globalThis.game?.settings?.get?.(MODULE_ID, SETTING_GRUPOS_JOGADORES);
    } catch {
      raw = [];
    }
  }
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = [];
    }
  }
  if (!Array.isArray(raw)) return [];
  return raw.map((item, idx) => _normalizarGrupo(item, idx)).filter(Boolean);
}

/**
 * Persiste os Grupos de Jogadores nas configurações do mundo (somente GM).
 *
 * @param {Array<Record<string, any>>} grupos
 * @returns {Promise<Array<Record<string, any>> | false>}
 */
export async function salvarGruposJogadores(grupos) {
  if (!globalThis.game?.user?.isGM) return false;
  const normalizados = lerGruposJogadores(Array.isArray(grupos) ? grupos : []);
  if (typeof globalThis.game?.settings?.set === "function") {
    await globalThis.game.settings.set(MODULE_ID, SETTING_GRUPOS_JOGADORES, normalizados);
  }
  return normalizados;
}

/**
 * Cria um novo Grupo de Jogadores retornando uma nova lista (função pura).
 *
 * @param {Array<Record<string, any>>} grupos
 * @param {{ id?: string, nome?: string, membrosIds?: string[], bauAtivo?: boolean, bauActorId?: string, baseAtiva?: boolean, baseActorId?: string }} [dados]
 */
export function criarGrupoJogadores(
  grupos,
  {
    id = "",
    nome = "",
    membrosIds = [],
    bauAtivo = false,
    bauActorId = "",
    baseAtiva = false,
    baseActorId = "",
  } = {}
) {
  const base = lerGruposJogadores(Array.isArray(grupos) ? grupos : []);
  const idLimpo = String(id || "").trim();
  const idFinal = idLimpo && !base.some((g) => g.id === idLimpo) ? idLimpo : _gerarIdGrupo(base);
  const novo = _normalizarGrupo(
    {
      id: idFinal,
      nome: String(nome || "").trim() || `Grupo ${base.length + 1}`,
      membrosIds,
      bauAtivo,
      bauActorId,
      baseAtiva,
      baseActorId,
    },
    base.length
  );
  return [...base, novo];
}

/**
 * Atualiza um Grupo de Jogadores pelo `id` retornando uma nova lista (função pura).
 *
 * @param {Array<Record<string, any>>} grupos
 * @param {string} id
 * @param {Record<string, any>} [patch]
 */
export function atualizarGrupoJogadores(grupos, id, patch = {}) {
  const alvoId = String(id || "").trim();
  const base = lerGruposJogadores(Array.isArray(grupos) ? grupos : []);
  if (!alvoId) return base;
  return base.map((g, idx) => {
    if (g.id !== alvoId) return g;
    return _normalizarGrupo({ ...g, ...patch, id: g.id }, idx);
  });
}

/**
 * Remove um Grupo de Jogadores pelo `id` retornando uma nova lista (função pura).
 *
 * @param {Array<Record<string, any>>} grupos
 * @param {string} id
 */
export function removerGrupoJogadores(grupos, id) {
  const alvoId = String(id || "").trim();
  const base = lerGruposJogadores(Array.isArray(grupos) ? grupos : []);
  if (!alvoId) return base;
  return base.filter((g) => g.id !== alvoId);
}

/**
 * Retorna o primeiro Grupo de Jogadores que contém `actorId` em `membrosIds` (ou `null`).
 *
 * @param {string | { id?: string } | null | undefined} actorId
 * @param {Array<Record<string, any>> | null} [gruposOpcional=null]
 */
export function obterGrupoDoPersonagem(actorId, gruposOpcional = null) {
  const id = String(actorId?.id ?? actorId ?? "").trim();
  if (!id) return null;
  const lista = lerGruposJogadores(gruposOpcional);
  return lista.find((g) => g.membrosIds.includes(id)) || null;
}

/**
 * Retorna se a Loja da campanha está ativa (`boolean`, padrão `false`).
 *
 * @param {boolean | null} [overrideOpcional=null]
 * @returns {boolean}
 */
export function obterEstadoLojaAtiva(overrideOpcional = null) {
  if (typeof overrideOpcional === "boolean") return overrideOpcional;
  try {
    return Boolean(globalThis.game?.settings?.get?.(MODULE_ID, SETTING_LOJA_ATIVA));
  } catch {
    return false;
  }
}

/**
 * Define o estado global da Loja da campanha (somente GM).
 *
 * @param {boolean} ativa
 * @returns {Promise<boolean>}
 */
export async function definirEstadoLojaAtiva(ativa) {
  if (!globalThis.game?.user?.isGM) return false;
  const valor = Boolean(ativa);
  if (typeof globalThis.game?.settings?.set === "function") {
    await globalThis.game.settings.set(MODULE_ID, SETTING_LOJA_ATIVA, valor);
  }
  return valor;
}

/**
 * Consolida os recursos de Grupo e Loja disponíveis para um Personagem Jogador.
 *
 * @param {Record<string, any> | string | null | undefined} actor
 * @param {{ grupos?: Array<Record<string, any>> | null, lojaAtiva?: boolean | null }} [opcoes]
 * @returns {{ lojaAtiva: boolean, temBauGrupo: boolean, bauActorId: string, temBaseGrupo: boolean, baseActorId: string, grupo: Record<string, any> | null }}
 */
export function obterRecursosGrupoParaJogador(actor, { grupos = null, lojaAtiva = null } = {}) {
  const actorId = typeof actor === "string" ? actor : String(actor?.id || "").trim();
  const grupo = obterGrupoDoPersonagem(actorId, grupos);
  const loja = obterEstadoLojaAtiva(lojaAtiva);
  const bauActorId = grupo?.bauAtivo ? String(grupo.bauActorId || "").trim() : "";
  const baseActorId = grupo?.baseAtiva ? String(grupo.baseActorId || "").trim() : "";
  const temBauGrupo = Boolean(grupo?.bauAtivo && bauActorId);
  const temBaseGrupo = Boolean(grupo?.baseAtiva && baseActorId);

  return {
    lojaAtiva: loja,
    temBauGrupo,
    bauActorId,
    temBaseGrupo,
    baseActorId,
    grupo,
  };
}
