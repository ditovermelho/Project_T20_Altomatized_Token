/**
 * ParasitaAleatório — Sincronização Multiplayer via Socket (`module.t20-extras`)
 *
 * Permite que jogadores disparem ações que exigem permissão de GM na cena/documento
 * (como atualizar textura de baú no mapa, sincronizar efeitos de Base ou reverter
 * transformação em token não-próprio), executando com segurança exclusivamente no
 * GM ativo (`game.users.activeGM?.isSelf`).
 */

import { MODULE_ID } from "./text-utils.mjs";

export const SOCKET_CHANNEL = `module.${MODULE_ID}`;

const _handlers = new Map();

export function registrarHandlerSocket(acao, fn) {
  if (!acao || typeof fn !== "function") return;
  _handlers.set(acao, fn);
}

function _resolverGMAtivo() {
  const users = globalThis.game?.users;
  if (!users) return null;
  if (users.activeGM) return users.activeGM;
  if (typeof users.find === "function") {
    return users.find((u) => u?.isGM && u?.active) || null;
  }
  const lista = users.contents || (Array.isArray(users) ? users : []);
  return lista.find((u) => u?.isGM && u?.active) || null;
}

/**
 * Envia uma ação para o GM ativo (ou executa localmente se o usuário atual já for o GM).
 */
export async function emitirAcaoParasitaSocket(acao, payload = {}) {
  const fn = _handlers.get(acao);
  if (globalThis.game?.user?.isGM) {
    if (fn) return await fn(payload, { userId: globalThis.game.user.id });
    return false;
  }
  const mod = globalThis.game?.modules?.get?.(MODULE_ID);
  if (mod && mod.socket === false) {
    globalThis.ui?.notifications?.warn?.(
      "O canal multiplayer (socket) do módulo t20-extras está desabilitado. Reinicie o mundo/servidor do Foundry VTT para ativá-lo."
    );
    return false;
  }
  const activeGM = _resolverGMAtivo();
  if (!activeGM) {
    globalThis.ui?.notifications?.warn?.("Nenhum Mestre ativo conectado para processar esta ação.");
    return false;
  }
  globalThis.game?.socket?.emit?.(SOCKET_CHANNEL, {
    acao,
    payload,
    userId: globalThis.game?.user?.id || "",
  });
  return true;
}

export function inicializarSocketParasita() {
  if (!globalThis.game?.socket) return;
  globalThis.game.socket.on(SOCKET_CHANNEL, async (msg) => {
    const activeGM = _resolverGMAtivo();
    const souGMAtivo = Boolean(
      activeGM?.isSelf ||
        (globalThis.game?.user?.isGM && activeGM?.id && activeGM.id === globalThis.game.user.id)
    );
    if (!souGMAtivo) return;
    if (!msg || typeof msg.acao !== "string") return;
    const fn = _handlers.get(msg.acao);
    if (!fn) return;
    try {
      await fn(msg.payload || {}, { userId: msg.userId || "" });
    } catch (err) {
      console.error(`ParasitaAleatório [Socket:${msg.acao}]:`, err);
    }
  });
}
