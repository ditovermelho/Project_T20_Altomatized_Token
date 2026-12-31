/**
 * ParasitaAleatório — Fila QA Autofix & Ciclo da Pasta QA (`effect-qa-queue.mjs`)
 *
 * Responsável por:
 *  - Carregar e aplicar `data/fila_qa_efeitos_autofix.json` (idempotente para Itens e NPCs)
 *  - Importar pendentes da fila QA para a pasta `QA — Efeitos Corrigidos` (Passo 1)
 *  - Indexar e aplicar patches da fila QA em documentos da pasta QA no Mundo (Passo 2)
 *  - Limpar duplicatas da pasta QA (`limparDuplicatasPastaQA`)
 *  - Devolver Itens e Atores (NPCs) da pasta QA de volta aos compêndios preservando `_id` e `folder` (Passo 3)
 */

import { MODULE_ID } from "./text-utils.mjs";
import { _normNome } from "./effect-recipes.mjs";

/**
 * Carrega a fila QA de efeitos & ativações autofix (`data/fila_qa_efeitos_autofix.json`).
 * Degrada silenciosamente para `{ patches: [] }` se o arquivo estiver ausente ou indisponível.
 *
 * @returns {Promise<{ versao?: string, resumo?: Record<string, any>, patches: Array<Record<string, any>> }>}
 */
export async function carregarFilaQaEfeitosAutofix() {
  const urls = [
    `modules/${MODULE_ID}/parasita_aleatorio/data/fila_qa_efeitos_autofix.json`,
    new URL("../data/fila_qa_efeitos_autofix.json", import.meta.url).href,
  ];
  for (const url of urls) {
    try {
      const resp = await fetch(url);
      if (resp.ok) {
        const json = await resp.json();
        if (json && Array.isArray(json.patches)) return json;
      }
    } catch {
      // tenta fallback
    }
  }
  return { patches: [] };
}

function _coletarNomesEfeitosNorm(alvo) {
  const lista = Array.from(
    alvo?.effects?.values?.() || alvo?.effects?.contents || (Array.isArray(alvo?.effects) ? alvo.effects : [])
  );
  const set = new Set();
  for (const ef of lista) {
    const n = _normNome(ef?.name);
    if (n) set.add(n);
  }
  return set;
}

function _ativacaoDiferente(atual = {}, nova = {}) {
  if (!nova || typeof nova !== "object") return false;
  const a = atual || {};
  return (
    String(a.execucao || "") !== String(nova.execucao || "") ||
    Number(a.custo || 0) !== Number(nova.custo || 0) ||
    String(a.condicao || "") !== String(nova.condicao || "") ||
    String(a.qtd || "") !== String(nova.qtd || "") ||
    String(a.special || "") !== String(nova.special || "")
  );
}

function _localizarItemEmbutido(doc, patch) {
  const itensDoc = Array.from(
    doc?.items?.values?.() || doc?.items?.contents || (Array.isArray(doc?.items) ? doc.items : [])
  );
  return (
    (patch.itemId && doc?.items?.get?.(patch.itemId)) ||
    itensDoc.find((i) => i.id === patch.itemId || i._id === patch.itemId) ||
    itensDoc.find((i) => _normNome(i.name) === _normNome(patch.itemName)) ||
    null
  );
}

/**
 * Verifica se um patch da fila QA ainda possui efeito ou ativação PM pendente no documento.
 *
 * @param {Record<string, any>} doc
 * @param {Record<string, any>} patch
 * @returns {boolean}
 */
export function patchPendenteNoDoc(doc, patch) {
  if (!doc || !patch) return false;
  const ehEmbutido = Boolean(patch.itemId || patch.itemName);
  const alvo = ehEmbutido ? _localizarItemEmbutido(doc, patch) : doc;
  if (!alvo) return false;
  if (ehEmbutido && patch.ativacao && _ativacaoDiferente(alvo.system?.ativacao, patch.ativacao)) {
    return true;
  }
  const efeitosPatch = Array.isArray(patch.effects) ? patch.effects : [];
  if (efeitosPatch.length) {
    const existentesNorm = _coletarNomesEfeitosNorm(alvo);
    for (const ef of efeitosPatch) {
      const n = _normNome(ef?.name);
      if (n && !existentesNorm.has(n)) return true;
    }
  }
  return false;
}

/**
 * Aplica de forma idempotente um conjunto de patches da fila QA em um documento do Mundo (Item ou Actor NPC).
 *
 * @param {Record<string, any>} doc
 * @param {Array<Record<string, any>>} [patches=[]]
 * @returns {Promise<{ efeitosCriados: number, ativacoesAtualizadas: number, pulados: number }>}
 */
export async function aplicarPatchesFilaEmDoc(doc, patches = []) {
  const resumo = { efeitosCriados: 0, ativacoesAtualizadas: 0, pulados: 0 };
  if (!doc || !Array.isArray(patches) || !patches.length) return resumo;

  for (const patch of patches) {
    const ehEmbutido = Boolean(patch.itemId || patch.itemName);
    const alvo = ehEmbutido ? _localizarItemEmbutido(doc, patch) : doc;
    if (!alvo) continue;

    if (ehEmbutido && patch.ativacao && _ativacaoDiferente(alvo.system?.ativacao, patch.ativacao)) {
      if (typeof alvo.update === "function") {
        await alvo.update({ "system.ativacao": patch.ativacao });
      }
      resumo.ativacoesAtualizadas += 1;
    }

    const efeitosPatch = Array.isArray(patch.effects) ? patch.effects : [];
    if (efeitosPatch.length) {
      const existentesNorm = _coletarNomesEfeitosNorm(alvo);
      const novos = [];
      for (const ef of efeitosPatch) {
        const n = _normNome(ef?.name);
        if (n && existentesNorm.has(n)) {
          resumo.pulados += 1;
          continue;
        }
        if (n) existentesNorm.add(n);
        novos.push(structuredClone(ef));
      }
      if (novos.length) {
        if (typeof alvo.createEmbeddedDocuments === "function") {
          await alvo.createEmbeddedDocuments("ActiveEffect", novos);
        }
        resumo.efeitosCriados += novos.length;
      }
    }
  }
  return resumo;
}

/**
 * Cria um resolvedor rápido de patches da fila QA para documentos presentes na pasta QA do Mundo.
 *
 * @param {{ patches?: Array<Record<string, any>> } | null} filaAutofix
 * @returns {(doc: Record<string, any>) => Array<Record<string, any>>}
 */
export function criarResolvedorPatchesFilaQa(filaAutofix) {
  const patchesFila = Array.isArray(filaAutofix?.patches) ? filaAutofix.patches : [];
  const patchesPorDocId = new Map();
  const patchesPorNome = new Map();
  for (const p of patchesFila) {
    if (p?.pack && p?.docId) {
      const k = `${p.pack}::${p.docId}`;
      if (!patchesPorDocId.has(k)) patchesPorDocId.set(k, []);
      patchesPorDocId.get(k).push(p);
    }
    if (p?.docName) {
      const kn = _normNome(p.docName);
      if (!patchesPorNome.has(kn)) patchesPorNome.set(kn, []);
      patchesPorNome.get(kn).push(p);
    }
  }

  return (doc) => {
    const origem = doc?.flags?.[MODULE_ID]?.qaOrigem;
    if (origem?.pack && origem?.docId) {
      const porId = patchesPorDocId.get(`${origem.pack}::${origem.docId}`);
      if (porId?.length) return porId;
    }
    return patchesPorNome.get(_normNome(doc?.name)) || [];
  };
}

/**
 * Importa para a pasta `QA — Efeitos Corrigidos` (Item e Actor) os documentos pendentes de `fila_qa_efeitos_autofix.json`
 * sem alterar nenhum compêndio.
 */
export async function importarPendentesFilaQaParaPasta({
  filaCustom = null,
  apenasAuditar = false,
  garantirPasta,
  chavesCriadas,
  corrigidos,
}) {
  let itensImportados = 0;
  let atoresImportados = 0;

  const filaAutofix = filaCustom || (await carregarFilaQaEfeitosAutofix());
  const patchesFila = Array.isArray(filaAutofix?.patches) ? filaAutofix.patches : [];
  if (!patchesFila.length) return { itensImportados, atoresImportados };

  const gruposFila = new Map();
  for (const p of patchesFila) {
    if (!p?.pack) continue;
    const gKey = `${p.pack}::${p.docId || _normNome(p.docName)}`;
    if (!gruposFila.has(gKey)) {
      gruposFila.set(gKey, { packId: p.pack, docId: p.docId, docName: p.docName, docType: p.docType, patches: [] });
    }
    gruposFila.get(gKey).patches.push(p);
  }

  const indicesPackCache = new Map();
  for (const grupo of gruposFila.values()) {
    const pack = game.packs?.get?.(grupo.packId);
    if (!pack) continue;

    if (!indicesPackCache.has(grupo.packId)) {
      const idx = typeof pack.getIndex === "function" ? await pack.getIndex() : [];
      const porNome = new Map();
      for (const e of idx || []) {
        const n = _normNome(e?.name);
        if (n && !porNome.has(n)) porNome.set(n, e._id || e.id);
      }
      indicesPackCache.set(grupo.packId, porNome);
    }

    let doc =
      grupo.docId && typeof pack.getDocument === "function"
        ? await pack.getDocument(grupo.docId).catch(() => null)
        : null;
    if (!doc && grupo.docName) {
      const fbId = indicesPackCache.get(grupo.packId)?.get(_normNome(grupo.docName));
      if (fbId && typeof pack.getDocument === "function") {
        doc = await pack.getDocument(fbId).catch(() => null);
      }
    }
    if (!doc) continue;

    if (!grupo.patches.some((p) => patchPendenteNoDoc(doc, p))) continue;

    const chaveUnica = `${pack.collection}::${doc.id}`;
    if (chavesCriadas.has(chaveUnica)) continue;
    chavesCriadas.add(chaveUnica);

    const ehActor =
      pack.documentName === "Actor" ||
      doc.documentName === "Actor" ||
      grupo.docType === "npc";
    const tipoDoc = ehActor ? "Actor" : "Item";

    if (apenasAuditar) {
      corrigidos.push({ pack: pack.collection, name: doc.name, id: doc.id, docType: tipoDoc, status: "fila_autofix_pendente" });
      continue;
    }

    const pasta = await garantirPasta(tipoDoc);
    const qaOrigem = {
      pack: pack.collection,
      docId: doc.id,
      folderId: doc.folder?.id || doc.folder || null,
      name: doc.name,
      docType: tipoDoc,
      qaFilaAutofix: true,
    };

    const colecaoMundo = ehActor ? (game.actors || []) : (game.items || []);
    let docMundo = colecaoMundo.find(
      (d) =>
        (d.folder?.id || d.folder) === pasta?.id &&
        (d.flags?.[MODULE_ID]?.qaOrigem?.docId === doc.id || _normNome(d.name) === _normNome(doc.name))
    );

    if (!docMundo) {
      const obj = doc.toObject();
      delete obj._id;
      obj.folder = pasta?.id || null;
      obj.flags = { ...(obj.flags || {}), [MODULE_ID]: { ...(obj.flags?.[MODULE_ID] || {}), qaOrigem } };
      docMundo = ehActor ? await Actor.create(obj) : await Item.create(obj);
      if (ehActor) atoresImportados += 1;
      else itensImportados += 1;
    } else if (!docMundo.flags?.[MODULE_ID]?.qaOrigem) {
      await docMundo.setFlag?.(MODULE_ID, "qaOrigem", qaOrigem);
    }

    corrigidos.push({
      pack: pack.collection,
      name: docMundo.name,
      id: docMundo.id,
      docType: tipoDoc,
      efeitosCorrigidos: 0,
      detalhes: ["Pendente na fila QA (executar Passo 2)"],
    });
  }

  return { itensImportados, atoresImportados };
}

/**
 * Remove itens e atores duplicados dentro da pasta `QA — Efeitos Corrigidos` (mantendo a melhor cópia por nome+tipo).
 */
export async function limparDuplicatasPastaQA({
  pastaDestino = "QA — Efeitos Corrigidos",
} = {}) {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Apenas o Mestre pode limpar duplicatas da pasta QA.");
    return { removidos: 0 };
  }
  const pastaItem = game.folders.find((f) => f.type === "Item" && f.name === pastaDestino);
  const pastaActor = game.folders.find((f) => f.type === "Actor" && f.name === pastaDestino);
  if (!pastaItem && !pastaActor) {
    ui.notifications?.info(`Pasta "${pastaDestino}" não encontrada.`);
    return { removidos: 0 };
  }

  const dedupColecao = async (colecao, pasta, ClsDoc) => {
    if (!pasta || !colecao) return 0;
    const docs = colecao.filter((d) => (d.folder?.id || d.folder) === pasta.id);
    const grupos = new Map();
    for (const d of docs) {
      const chave = `${d.type}::${String(d.name || "").trim().toLowerCase()}`;
      if (!grupos.has(chave)) grupos.set(chave, []);
      grupos.get(chave).push(d);
    }
    const idsRemover = [];
    for (const lista of grupos.values()) {
      if (lista.length <= 1) continue;
      lista.sort((a, b) => {
        const scoreA = (a.effects?.size || 0) * 10 + (a.flags?.[MODULE_ID]?.qaOrigem?.docId ? 5 : 0);
        const scoreB = (b.effects?.size || 0) * 10 + (b.flags?.[MODULE_ID]?.qaOrigem?.docId ? 5 : 0);
        return scoreB - scoreA;
      });
      for (let i = 1; i < lista.length; i++) idsRemover.push(lista[i].id);
    }
    if (idsRemover.length) await ClsDoc.deleteDocuments(idsRemover);
    return idsRemover.length;
  };

  const remItens = await dedupColecao(game.items, pastaItem, Item);
  const remAtores = await dedupColecao(game.actors, pastaActor, Actor);
  const total = remItens + remAtores;
  if (total > 0) {
    ui.notifications?.info(`${total} documento(s) duplicado(s) removido(s) de "${pastaDestino}" (${remItens} item(ns), ${remAtores} ator(es)).`);
  } else {
    ui.notifications?.info(`Nenhuma duplicata encontrada em "${pastaDestino}".`);
  }
  return { removidos: total, remItens, remAtores };
}

/**
 * Passo 3: Devolve todos os Itens e Atores (NPCs) da pasta `QA — Efeitos Corrigidos` de volta aos seus
 * compêndios originais de `t20-extras`, substituindo os originais no mesmo `_id` e na mesma pasta (preservando `@UUID`).
 */
export async function reaplicarPastaQANosCompendios({
  pastaDestino = "QA — Efeitos Corrigidos",
  removerDaRaiz = true,
} = {}) {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Apenas o Mestre pode gravar de volta nos compêndios.");
    return { substituidos: [], naoEncontrados: [] };
  }

  const pastaItem = game.folders.find((f) => f.type === "Item" && f.name === pastaDestino);
  const pastaActor = game.folders.find((f) => f.type === "Actor" && f.name === pastaDestino);
  if (!pastaItem && !pastaActor) {
    ui.notifications?.warn(`Pasta "${pastaDestino}" não encontrada.`);
    return { substituidos: [], naoEncontrados: [] };
  }

  const itensPasta = pastaItem
    ? (game.items || []).filter((i) => (i.folder?.id || i.folder) === pastaItem.id)
    : [];
  const atoresPasta = pastaActor
    ? (game.actors || []).filter((a) => (a.folder?.id || a.folder) === pastaActor.id)
    : [];

  if (!itensPasta.length && !atoresPasta.length) {
    ui.notifications?.info(`Nenhum item ou ator na pasta "${pastaDestino}".`);
    return { substituidos: [], naoEncontrados: [] };
  }

  const todosPacks = Array.from(game.packs?.values?.() || game.packs || []);
  const packsModulo = todosPacks.filter(
    (p) => p.metadata?.packageName === MODULE_ID && ["Item", "Actor"].includes(p.documentName)
  );
  const mapaFallbackItem = new Map();
  const mapaFallbackActor = new Map();
  for (const pack of packsModulo) {
    const idx = await pack.getIndex({ fields: ["folder"] });
    const alvoMapa = pack.documentName === "Actor" ? mapaFallbackActor : mapaFallbackItem;
    for (const entry of idx) {
      if (!alvoMapa.has(entry.name)) {
        alvoMapa.set(entry.name, {
          pack: pack.collection,
          docId: entry._id,
          folderId: entry.folder || null,
          docType: pack.documentName,
        });
      }
    }
  }

  const porPack = new Map();
  const naoEncontrados = [];

  const enfileirar = (listaDocs, docType, mapaFb) => {
    for (const doc of listaDocs) {
      const origem = doc.flags?.[MODULE_ID]?.qaOrigem || mapaFb.get(doc.name);
      const docId = origem?.docId || origem?.originalId;
      if (!origem?.pack || !docId) {
        naoEncontrados.push(doc.name);
        continue;
      }
      if (!porPack.has(origem.pack)) porPack.set(origem.pack, []);
      porPack.get(origem.pack).push({ doc, docType: origem.docType || docType, origem: { ...origem, docId } });
    }
  };

  enfileirar(itensPasta, "Item", mapaFallbackItem);
  enfileirar(atoresPasta, "Actor", mapaFallbackActor);

  const substituidos = [];

  for (const [packCollection, lista] of porPack.entries()) {
    const pack = game.packs.get(packCollection);
    if (!pack) {
      for (const { doc } of lista) naoEncontrados.push(doc.name);
      continue;
    }

    const estavaTrancado = Boolean(pack.locked);
    try {
      if (estavaTrancado) {
        await pack.configure({ locked: false });
      }

      for (const { doc, docType, origem } of lista) {
        const ClsDoc = docType === "Actor" || pack.documentName === "Actor" ? Actor : Item;
        const dados = doc.toObject();
        dados._id = origem.docId;
        dados.folder = origem.folderId || null;
        if (dados.flags?.[MODULE_ID]?.qaOrigem) {
          delete dados.flags[MODULE_ID].qaOrigem;
        }

        const docExistente = await pack.getDocument(origem.docId);
        const backupExistente = docExistente ? docExistente.toObject() : null;
        if (docExistente) {
          await docExistente.delete();
        }
        try {
          await ClsDoc.create(dados, { pack: pack.collection, keepId: true });
        } catch (errCreate) {
          if (backupExistente) {
            await ClsDoc.create(backupExistente, { pack: pack.collection, keepId: true }).catch(() => {});
          }
          throw errCreate;
        }

        if (removerDaRaiz) {
          await doc.delete();
        }
        substituidos.push({ name: doc.name, pack: pack.collection, id: origem.docId, docType });
      }
    } finally {
      if (estavaTrancado) {
        await pack.configure({ locked: true });
      }
    }
  }

  if (removerDaRaiz && pastaItem && !(game.items || []).some((i) => (i.folder?.id || i.folder) === pastaItem.id)) {
    await pastaItem.delete();
  }
  if (removerDaRaiz && pastaActor && !(game.actors || []).some((a) => (a.folder?.id || a.folder) === pastaActor.id)) {
    await pastaActor.delete();
  }

  await ChatMessage.create({
    content: `<div class="parasita-chat-card"><h4>Passo 3 — Devolução aos Compêndios Concluída</h4><p><strong>${substituidos.length}</strong> documento(s) substituídos nos seus compêndios originais (mesmo ID e pasta, <code>@UUID</code> preservados).</p>${naoEncontrados.length ? `<p><strong>Não localizados (${naoEncontrados.length}):</strong> ${naoEncontrados.join(", ")}</p>` : ""}</div>`,
  });
  ui.notifications?.info(`${substituidos.length} documento(s) devolvidos aos compêndios originais!`);

  return { substituidos, naoEncontrados };
}

/**
 * Aplica de forma segura e 100% idempotente a fila QA `fila_qa_efeitos_autofix.json`
 * diretamente nos compêndios do módulo (`t20-extras.*`), desbloqueando e restaurando
 * `pack.locked` em `try/finally`.
 *
 * @param {Object} [opcoes]
 * @param {boolean} [opcoes.apenasSimular=false] - Se `true`, executa em modo Dry-Run sem alterar compêndios.
 * @param {{ patches?: Array<Record<string, any>> } | null} [opcoes.filaCustom=null] - Fila opcional para testes unitários.
 * @returns {Promise<{
 *   simulado: boolean,
 *   packsProcessados: number,
 *   docsAtualizados: number,
 *   efeitosCriados: number,
 *   ativacoesAtualizadas: number,
 *   puladosJaExistentes: number,
 *   naoEncontrados: string[],
 *   erros: string[],
 * }>}
 */
export async function aplicarFilaQaEfeitosAutofix({ apenasSimular = false, filaCustom = null } = {}) {
  const relatorio = {
    simulado: Boolean(apenasSimular),
    packsProcessados: 0,
    docsAtualizados: 0,
    efeitosCriados: 0,
    ativacoesAtualizadas: 0,
    puladosJaExistentes: 0,
    naoEncontrados: [],
    erros: [],
  };

  if (!apenasSimular && !globalThis.game?.user?.isGM) {
    globalThis.ui?.notifications?.warn?.("Apenas o Mestre pode aplicar a fila QA de efeitos nos compêndios.");
    return relatorio;
  }

  const fila = filaCustom || (await carregarFilaQaEfeitosAutofix());
  const patches = Array.isArray(fila?.patches) ? fila.patches : [];
  if (!patches.length) return relatorio;

  const porPack = new Map();
  for (const p of patches) {
    if (!p?.pack) continue;
    if (!porPack.has(p.pack)) porPack.set(p.pack, []);
    porPack.get(p.pack).push(p);
  }

  const docsAtualizadosSet = new Set();

  for (const [packId, listaPatches] of porPack.entries()) {
    const pack = globalThis.game?.packs?.get?.(packId);
    if (!pack) {
      for (const p of listaPatches) {
        relatorio.naoEncontrados.push(`${packId}:${p.docName || p.docId}`);
      }
      continue;
    }

    relatorio.packsProcessados += 1;
    const estavaTrancado = Boolean(pack.locked);

    if (!apenasSimular && estavaTrancado && typeof pack.configure === "function") {
      await pack.configure({ locked: false });
    }

    try {
      const index = typeof pack.getIndex === "function" ? await pack.getIndex() : [];
      const idxPorNome = new Map();
      for (const entry of index || []) {
        const n = _normNome(entry?.name);
        if (n && !idxPorNome.has(n)) idxPorNome.set(n, entry._id || entry.id);
      }
      const docsCache = new Map();

      const buscarDoc = async (patch) => {
        const cacheKey = `${patch.docId || ""}::${_normNome(patch.docName)}`;
        if (docsCache.has(cacheKey)) return docsCache.get(cacheKey);
        let doc = null;
        if (patch.docId && typeof pack.getDocument === "function") {
          doc = await pack.getDocument(patch.docId).catch(() => null);
        }
        if (!doc && patch.docName) {
          const fallbackId = idxPorNome.get(_normNome(patch.docName));
          if (fallbackId && typeof pack.getDocument === "function") {
            doc = await pack.getDocument(fallbackId).catch(() => null);
          }
        }
        docsCache.set(cacheKey, doc);
        return doc;
      };

      for (const patch of listaPatches) {
        try {
          const doc = await buscarDoc(patch);
          if (!doc) {
            relatorio.naoEncontrados.push(`${packId}:${patch.docName || patch.docId}`);
            continue;
          }

          let docModificado = false;
          const ehItemEmbutido = Boolean(patch.itemId || patch.itemName);
          const alvo = ehItemEmbutido ? _localizarItemEmbutido(doc, patch) : doc;

          if (!alvo) {
            relatorio.naoEncontrados.push(`${packId}:${doc.name} -> ${patch.itemName || patch.itemId}`);
            continue;
          }

          if (ehItemEmbutido && patch.ativacao && _ativacaoDiferente(alvo.system?.ativacao, patch.ativacao)) {
            if (!apenasSimular && typeof alvo.update === "function") {
              await alvo.update({ "system.ativacao": patch.ativacao });
            }
            relatorio.ativacoesAtualizadas += 1;
            docModificado = true;
          }

          const efeitosPatch = Array.isArray(patch.effects) ? patch.effects : [];
          if (efeitosPatch.length) {
            const existentesNorm = _coletarNomesEfeitosNorm(alvo);
            const novos = [];
            for (const ef of efeitosPatch) {
              const n = _normNome(ef?.name);
              if (n && existentesNorm.has(n)) {
                relatorio.puladosJaExistentes += 1;
                continue;
              }
              if (n) existentesNorm.add(n);
              novos.push(structuredClone(ef));
            }
            if (novos.length) {
              if (!apenasSimular && typeof alvo.createEmbeddedDocuments === "function") {
                await alvo.createEmbeddedDocuments("ActiveEffect", novos);
              }
              relatorio.efeitosCriados += novos.length;
              docModificado = true;
            }
          }

          if (docModificado) {
            docsAtualizadosSet.add(`${packId}::${doc.id || doc._id || doc.name}`);
          }
        } catch (err) {
          relatorio.erros.push(`${packId}:${patch.docName || patch.docId} — ${err?.message || err}`);
        }
      }
    } finally {
      if (!apenasSimular && estavaTrancado && typeof pack.configure === "function") {
        await pack.configure({ locked: true });
      }
    }
  }

  relatorio.docsAtualizados = docsAtualizadosSet.size;
  return relatorio;
}
