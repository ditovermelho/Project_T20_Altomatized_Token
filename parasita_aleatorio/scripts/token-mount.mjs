/**
 * ParasitaAleatório — Montar / Seguir Token Leve (absorvido de `Rideable`)
 *
 * Vincula um token passageiro a um token montaria/veículo via flag `flags.t20-extras.montadoEm`.
 * Ao mover a montaria, todos os tokens montados nela acompanham automaticamente (posição + elevação),
 * com guarda de `userId` para zero race condition multi-cliente.
 */

import { MODULE_ID, escapeHtml, normalizarNome } from "./text-utils.mjs";

export const FLAG_MONTADO_EM = "montadoEm";
export const FLAG_MONTARIA_PERFIS = "montariaPerfis";
export const FLAG_MONTADO_PERFIL = "montadoPerfil";
const _movendoMontaria = new Set();

const PODERES_PASSIVOS_MONTARIA_IGNORAR = new Set([
  "adestrar montaria",
  "combate montado",
  "resistencia montada",
  "dois como um",
  "ginete",
  "carga de cavalaria",
  "investida destruidora",
  "derrubar montado",
]);

const REGEX_NOMES_MONTARIAS_T20 =
  /\b(cavalo|ponei|trobo|grifo|hipogrifo|alce|abelha[\s-]grifo|corcel|lobo[\s-]das[\s-]cavernas|cao de montaria|gorlogg|mamute|rinoceronte|chacal|coruja[\s-]gigante|pegaso|unicornio|dragao|baleote|urso de guerra|elefante|tigre de dentes[\s-]de[\s-]sabre|manticora|wyvern|pesadelo|javali|camelo|mula|burro|aranha gigante|besouro gigante|escorpiao gigante|montaria sagrada)\b/i;

function _estimarTamanhoMontaria(nomeNorm) {
  if (/\b(mamute|dragao|baleote|elefante)\b/.test(nomeNorm)) return "eno";
  if (/\b(ponei|cao de montaria|chacal|javali)\b/.test(nomeNorm)) return "med";
  return "gra";
}

function _estimarDeslocamentoMontaria(nomeNorm) {
  if (/\b(grifo|hipogrifo|pegaso|dragao|coruja[\s-]gigante|abelha[\s-]grifo|wyvern|manticora|cavalo|corcel|unicornio)\b/.test(nomeNorm)) {
    return 15;
  }
  if (/\b(ponei|mula|burro|trobo|rinoceronte|mamute)\b/.test(nomeNorm)) return 9;
  return 12;
}

/**
 * Varre automaticamente os itens, poderes e parceiros da ficha de um personagem em busca
 * de montarias pertencentes a ele (ex.: Cavalo de Guerra, Abelha-Grifo, Grifo, Montaria Sagrada,
 * ou qualquer item/parceiro cuja descrição/subtipo mencione "montaria").
 * Função pura para cobertura de testes unitários.
 *
 * @param {any} actor
 * @returns {Array<{ id: string, nome: string, img: string, tamanho: string, deslocamento: number, origem: "ficha", itemId: string }>}
 */
export function detectarMontariasDoPersonagem(actor) {
  if (!actor) return [];
  const itens = actor.items?.contents || (Array.isArray(actor.items) ? actor.items : []);
  const resultado = [];
  const vistos = new Set();

  for (const item of itens) {
    if (!item?.name) continue;
    const nomeNorm = normalizarNome(item.name);
    if (!nomeNorm || vistos.has(nomeNorm)) continue;
    if (PODERES_PASSIVOS_MONTARIA_IGNORAR.has(nomeNorm)) continue;

    const subtipoNorm = normalizarNome(item.system?.subtipo || item.system?.tipo || "");
    const descNorm = normalizarNome(String(item.system?.description?.value || "").replace(/<[^>]+>/g, " "));

    const bateNome = REGEX_NOMES_MONTARIAS_T20.test(nomeNorm) || /\bmontaria\b/.test(nomeNorm);
    const bateSubOuDesc =
      item.type !== "poder" &&
      (/\bmontaria\b/.test(subtipoNorm) || /\bmontaria\b/.test(descNorm));

    if (!bateNome && !bateSubOuDesc) continue;

    vistos.add(nomeNorm);
    resultado.push({
      id: `ficha_${item.id || item._id || nomeNorm.replace(/\s+/g, "_")}`,
      nome: String(item.name).trim(),
      img: item.img || "icons/svg/horse.svg",
      tamanho: _estimarTamanhoMontaria(nomeNorm),
      deslocamento: _estimarDeslocamentoMontaria(nomeNorm),
      origem: "ficha",
      itemId: item.id || item._id || "",
    });
  }

  return resultado;
}

/**
 * Retorna todos os perfis de montaria de um personagem, mesclando os perfis customizados
 * salvos em `actor.flags["t20-extras"].montariaPerfis` com as montarias detectadas
 * automaticamente na ficha do personagem, sem duplicar pelo nome normalizado.
 *
 * @param {any} actor
 * @returns {Array<Record<string, any>>}
 */
export function obterPerfisMontaria(actor) {
  if (!actor) return [];
  const salvosRaw =
    typeof actor.getFlag === "function"
      ? actor.getFlag(MODULE_ID, FLAG_MONTARIA_PERFIS)
      : actor.flags?.[MODULE_ID]?.[FLAG_MONTARIA_PERFIS];
  const salvos = Array.isArray(salvosRaw) ? salvosRaw : [];

  const mesclados = [];
  const vistos = new Set();

  for (const p of salvos) {
    if (!p?.nome) continue;
    const n = normalizarNome(p.nome);
    if (!n || vistos.has(n)) continue;
    vistos.add(n);
    mesclados.push({
      id: p.id || `mont_${n.replace(/\s+/g, "_")}`,
      nome: String(p.nome).trim(),
      img: p.img || "icons/svg/horse.svg",
      tamanho: p.tamanho || _estimarTamanhoMontaria(n),
      deslocamento: Number(p.deslocamento || _estimarDeslocamentoMontaria(n)),
      origem: "perfil",
      actorId: p.actorId || "",
    });
  }

  for (const det of detectarMontariasDoPersonagem(actor)) {
    const n = normalizarNome(det.nome);
    if (!n || vistos.has(n)) continue;
    vistos.add(n);
    mesclados.push(det);
  }

  return mesclados;
}

/** Salva ou atualiza um perfil de montaria em `actor.flags["t20-extras"].montariaPerfis`. */
export async function salvarPerfilMontaria(actor, perfil) {
  if (!actor || !perfil?.nome) return null;
  const existentesRaw =
    typeof actor.getFlag === "function"
      ? actor.getFlag(MODULE_ID, FLAG_MONTARIA_PERFIS)
      : actor.flags?.[MODULE_ID]?.[FLAG_MONTARIA_PERFIS];
  const lista = Array.isArray(existentesRaw) ? existentesRaw.map((x) => ({ ...x })) : [];

  const nomeLimpo = String(perfil.nome).trim();
  const nomeNorm = normalizarNome(nomeLimpo);
  const novo = {
    id: perfil.id && !String(perfil.id).startsWith("ficha_") ? perfil.id : `mont_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    nome: nomeLimpo,
    img: String(perfil.img || "icons/svg/horse.svg").trim(),
    tamanho: perfil.tamanho || _estimarTamanhoMontaria(nomeNorm),
    deslocamento: Math.max(3, Number(perfil.deslocamento || _estimarDeslocamentoMontaria(nomeNorm))),
    origem: "perfil",
    actorId: perfil.actorId || "",
  };

  const idx = lista.findIndex((p) => p.id === novo.id || normalizarNome(p.nome) === nomeNorm);
  if (idx >= 0) lista[idx] = { ...lista[idx], ...novo, id: lista[idx].id };
  else lista.push(novo);

  if (typeof actor.setFlag === "function") {
    await actor.setFlag(MODULE_ID, FLAG_MONTARIA_PERFIS, lista);
  } else {
    actor.flags = actor.flags || {};
    actor.flags[MODULE_ID] = actor.flags[MODULE_ID] || {};
    actor.flags[MODULE_ID][FLAG_MONTARIA_PERFIS] = lista;
  }
  return novo;
}

/** Remove um perfil de montaria salvo da ficha do personagem. */
export async function removerPerfilMontaria(actor, perfilId) {
  if (!actor || !perfilId) return false;
  const existentesRaw =
    typeof actor.getFlag === "function"
      ? actor.getFlag(MODULE_ID, FLAG_MONTARIA_PERFIS)
      : actor.flags?.[MODULE_ID]?.[FLAG_MONTARIA_PERFIS];
  const lista = Array.isArray(existentesRaw) ? existentesRaw : [];
  const filtrada = lista.filter((p) => p.id !== perfilId);
  if (typeof actor.setFlag === "function") {
    await actor.setFlag(MODULE_ID, FLAG_MONTARIA_PERFIS, filtrada);
  } else if (actor.flags?.[MODULE_ID]) {
    actor.flags[MODULE_ID][FLAG_MONTARIA_PERFIS] = filtrada;
  }
  return filtrada.length !== lista.length;
}

/**
 * Monta um personagem em 1 clique usando um perfil de montaria (detectado na ficha ou salvo):
 * - Se existir um token aliado/montaria compatível na cena, vincula automaticamente via `montarToken`.
 * - Caso contrário, aplica estado montado na ficha (`flags.t20-extras.montadoPerfil` + ActiveEffect temporário de deslocamento).
 */
export async function montarComPerfil(actor, perfil) {
  if (!actor || !perfil?.nome) return false;
  const placeables = globalThis.canvas?.tokens?.placeables || [];
  const riderToken =
    (globalThis.canvas?.tokens?.controlled || []).find((t) => t.actor?.id === actor.id) ||
    placeables.find((t) => t.actor?.id === actor.id) ||
    null;

  const perfilNorm = normalizarNome(perfil.nome);
  const mountToken = riderToken
    ? placeables.find((t) => {
        if (t.id === riderToken.id) return false;
        if (perfil.actorId && t.actor?.id === perfil.actorId) return true;
        const tNorm = normalizarNome(t.name || t.actor?.name || "");
        return tNorm === perfilNorm || tNorm.includes(perfilNorm) || perfilNorm.includes(tNorm);
      }) || null
    : null;

  if (riderToken && mountToken) {
    await montarToken(riderToken.document, mountToken.document, { centralizar: true });
    await actor.setFlag?.(MODULE_ID, FLAG_MONTADO_PERFIL, {
      ...perfil,
      ativo: true,
      mountTokenId: mountToken.id,
    });
    return true;
  }

  // Sem token de montaria no mapa: aplica estado montado + ActiveEffect temporário na ficha
  await actor.setFlag?.(MODULE_ID, FLAG_MONTADO_PERFIL, {
    ...perfil,
    ativo: true,
    mountTokenId: "",
  });

  const efeitosAntigos = (actor.effects?.contents || [])
    .filter((ef) => ef.flags?.[MODULE_ID]?.efeitoMontariaAtivo)
    .map((ef) => ef.id);
  if (efeitosAntigos.length && typeof actor.deleteEmbeddedDocuments === "function") {
    await actor.deleteEmbeddedDocuments("ActiveEffect", efeitosAntigos);
  }

  const desloc = Number(perfil.deslocamento || 12);
  if (typeof actor.createEmbeddedDocuments === "function") {
    await actor.createEmbeddedDocuments("ActiveEffect", [
      {
        name: `Montado: ${perfil.nome}`,
        type: "base",
        img: perfil.img || "icons/svg/horse.svg",
        disabled: false,
        transfer: false,
        description: `<p>Montado em <strong>${escapeHtml(perfil.nome)}</strong> (Deslocamento ${desloc}m).</p>`,
        system: {
          changes: [
            {
              key: "system.attributes.movement.walk.base",
              value: String(desloc),
              type: "upgrade",
              phase: "initial",
              priority: 20,
            },
          ],
        },
        flags: { [MODULE_ID]: { efeitoMontariaAtivo: true, montariaNome: perfil.nome } },
      },
    ]);
  }

  globalThis.ui?.notifications?.info?.(`${actor.name} montou em ${perfil.nome} (Deslocamento ${desloc}m).`);
  if (globalThis.ChatMessage?.create) {
    const linhas = REGRAS_MONTARIA_T20.map((r) => `<li><strong>${r.acao}:</strong> ${r.cd}</li>`).join("");
    await globalThis.ChatMessage.create({
      content: `<div class="parasita-chat-card"><h4><i class="fa-solid fa-horse"></i> ${escapeHtml(actor.name)} montou em ${escapeHtml(perfil.nome)} (${desloc}m)</h4><ul style="margin:0.3rem 0 0; padding-left:1.1rem; font-size:0.86em;">${linhas}</ul></div>`,
    });
  }
  return true;
}

/** Desmonta um personagem em 1 clique (remove vínculo de token, flag de perfil e ActiveEffect de montaria). */
export async function desmontarAtor(actor) {
  if (!actor) return false;
  const placeables = globalThis.canvas?.tokens?.placeables || [];
  for (const t of placeables) {
    if (t.actor?.id === actor.id && obterIdMontaria(t.document)) {
      await desmontarToken(t.document);
    }
  }
  await actor.unsetFlag?.(MODULE_ID, FLAG_MONTADO_PERFIL).catch?.(() => {});
  const efeitosMont = (actor.effects?.contents || [])
    .filter((ef) => ef.flags?.[MODULE_ID]?.efeitoMontariaAtivo)
    .map((ef) => ef.id);
  if (efeitosMont.length && typeof actor.deleteEmbeddedDocuments === "function") {
    await actor.deleteEmbeddedDocuments("ActiveEffect", efeitosMont);
  }
  globalThis.ui?.notifications?.info?.(`${actor.name} desmontou.`);
  return true;
}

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

  // Se qualquer token selecionado já estiver montado, clicar novamente DESMONTA
  const jaMontados = selecionados.filter((t) => obterIdMontaria(t.document));
  if (jaMontados.length > 0) {
    for (const t of jaMontados) {
      await desmontarToken(t.document);
      await t.actor?.unsetFlag?.(MODULE_ID, FLAG_MONTADO_PERFIL).catch?.(() => {});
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

  // Retrocompatibilidade: se 2 tokens selecionados, monta o menor no maior imediatamente
  if (selecionados.length === 2) {
    const a = selecionados[0].document;
    const b = selecionados[1].document;
    const areaA = Number(a.width || 1) * Number(a.height || 1);
    const areaB = Number(b.width || 1) * Number(b.height || 1);
    const [rider, mount] = areaA > areaB ? [b, a] : [a, b];
    return await montarToken(rider, mount, { centralizar: true });
  }

  // Sem 2 tokens selecionados: abre direto o Menu & Perfis de Montaria (aba 'montaria' dos Utilitários)
  if (typeof globalThis.ParasitaAleatorio?.utilitarios === "function") {
    globalThis.ParasitaAleatorio.utilitarios("montaria");
    return true;
  }

  globalThis.ui?.notifications?.warn(
    "Selecione 2 tokens (passageiro e montaria) para montar, ou abra Utilitários → Montaria."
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
