/**
 * ParasitaAleatório — Gerenciador de Erratas Oficiais T20 (Foundry VTT v14)
 *
 * - Carrega `data/erratas_t20.json` (extraído de `Errata de Tormenta20.pdf`).
 * - Verifica automaticamente se um item do sistema base (`tormenta20`) ou `t20-extras`
 *   já possui a errata oficial aplicada.
 * - Itens do sistema base com errata pendente recebem botão `!` na barra superior da ficha.
 * - Itens do `t20-extras` com errata pendente são importados na fila `QA — Efeitos Corrigidos`
 *   para auto-configuração e devolução segura ao compêndio.
 */

import { MODULE_ID, escapeHtml, normalizarNome } from "./text-utils.mjs";
import { abrirDialogoParasita } from "./ui-helpers.mjs";

let _cacheErratas = null;
let _indiceErratas = null;

function _stripHtml(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function construirIndiceErratas(listaErratas = []) {
  const mapa = new Map();
  for (const er of listaErratas || []) {
    if (!er?.nome) continue;
    const chave = normalizarNome(er.nome);
    if (!chave || chave.startsWith("tabela ")) continue;
    if (!mapa.has(chave)) mapa.set(chave, []);
    mapa.get(chave).push(er);
  }
  return mapa;
}

export async function carregarErratasT20() {
  if (_cacheErratas) return _cacheErratas;
  try {
    const url = `modules/${MODULE_ID}/parasita_aleatorio/data/erratas_t20.json`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    _cacheErratas = await res.json();
    _indiceErratas = construirIndiceErratas(_cacheErratas.erratas || []);
    return _cacheErratas;
  } catch {
    return { fonte: "Erratas T20", total: 0, porLivro: {}, erratas: [] };
  }
}

export function obterIndiceErratasSincrono() {
  return _indiceErratas;
}

/**
 * Verifica se um documento (Item/Actor) possui erratas pendentes ou já aplicadas.
 * Função pura para cobertura de testes unitários.
 */
export function verificarErrataNoDocumento(doc, indiceOuLista) {
  const nome = String(doc?.name || "").trim();
  if (!nome || !indiceOuLista) return { pendentes: [], aplicadas: [], temPendente: false };

  const indice = indiceOuLista instanceof Map ? indiceOuLista : construirIndiceErratas(indiceOuLista);
  const nomeNorm = normalizarNome(nome);
  const nomeSemPar = normalizarNome(nome.replace(/\s*\([^)]*\)\s*$/, ""));
  const candidatas = indice.get(nomeNorm) || (nomeSemPar !== nomeNorm ? indice.get(nomeSemPar) : null) || [];
  if (!candidatas.length) return { pendentes: [], aplicadas: [], temPendente: false };

  const descPlano = normalizarNome(_stripHtml(doc?.system?.description?.value || ""));
  const idsMarcados = new Set(doc?.flags?.[MODULE_ID]?.erratasAplicadas || []);

  const pendentes = [];
  const aplicadas = [];

  for (const er of candidatas) {
    if (idsMarcados.has(er.id)) {
      aplicadas.push(er);
      continue;
    }

    let jaAplicada = false;
    const subst = Array.isArray(er.substituicoes) ? er.substituicoes : [];
    const ins = Array.isArray(er.insercoes) ? er.insercoes : [];
    const rem = Array.isArray(er.remocoes) ? er.remocoes : [];

    if (subst.length) {
      const todasAplicadas = subst.every((s) => {
        const paraNorm = normalizarNome(s.para);
        const deNorm = normalizarNome(s.de);
        return paraNorm && descPlano.includes(paraNorm) && (!deNorm || !descPlano.includes(deNorm) || paraNorm.includes(deNorm));
      });
      jaAplicada = todasAplicadas;
    } else if (ins.length) {
      jaAplicada = ins.every((x) => {
        const xn = normalizarNome(x);
        return xn && descPlano.includes(xn);
      });
    } else if (rem.length) {
      jaAplicada = rem.every((x) => {
        const xn = normalizarNome(x);
        return xn && !descPlano.includes(xn);
      });
    }

    if (jaAplicada) aplicadas.push(er);
    else pendentes.push(er);
  }

  return { pendentes, aplicadas, temPendente: pendentes.length > 0 };
}

/**
 * Monta o payload de atualização de um Item aplicando as erratas pendentes (substituição determinística
 * ou nota oficial de errata + registro em flags).
 * Função pura para testes unitários.
 */
export function montarAtualizacaoErrata(doc, pendentes = []) {
  if (!doc || !Array.isArray(pendentes) || !pendentes.length) return null;
  let html = String(doc.system?.description?.value || "");
  const idsAplicados = new Set(doc.flags?.[MODULE_ID]?.erratasAplicadas || []);
  const notasPendentes = [];

  for (const er of pendentes) {
    let mudouTexto = false;
    for (const s of er.substituicoes || []) {
      if (s.de && s.para && html.includes(s.de)) {
        html = html.replace(s.de, () => s.para);
        mudouTexto = true;
      }
    }
    if (!mudouTexto) {
      const marcador = `Errata Oficial (${er.livro}, p. ${er.pagina})`;
      if (!html.includes(marcador)) {
        notasPendentes.push(
          `<blockquote><p><strong>Errata Oficial (${escapeHtml(er.livro)}, p. ${escapeHtml(er.pagina)}):</strong> ${escapeHtml(er.texto)}</p></blockquote>`
        );
      }
    }
    idsAplicados.add(er.id);
  }

  if (notasPendentes.length) {
    html = `${html}\n${notasPendentes.join("\n")}`.trim();
  }

  return {
    "system.description.value": html,
    [`flags.${MODULE_ID}.erratasAplicadas`]: Array.from(idsAplicados),
  };
}

/**
 * Aplica as erratas pendentes diretamente no documento (World Item ou Embedded Item).
 */
export async function aplicarErratasNoDocumento(doc, pendentesOpcional = null) {
  if (!doc) return false;
  const dados = await carregarErratasT20();
  const pendentes = pendentesOpcional || verificarErrataNoDocumento(doc, _indiceErratas || dados.erratas).pendentes;
  const upd = montarAtualizacaoErrata(doc, pendentes);
  if (!upd) return false;
  await doc.update(upd);
  return true;
}

/**
 * Abre janela com detalhes das erratas pendentes para um item (acionado pelo botão `!` na barra superior).
 */
export async function abrirDialogoErrataItem(doc) {
  const dados = await carregarErratasT20();
  const { pendentes } = verificarErrataNoDocumento(doc, _indiceErratas || dados.erratas);
  if (!pendentes.length) {
    globalThis.ui?.notifications?.info?.(`"${doc.name}" já está em conformidade com as erratas oficiais T20.`);
    return;
  }

  const blocos = pendentes
    .map(
      (er) => `
      <div class="parasita-chat-card" style="margin-bottom:8px;">
        <h4><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(er.nome)} — ${escapeHtml(er.livro)} (p. ${escapeHtml(er.pagina)})</h4>
        ${er.versao ? `<small style="opacity:0.75;">${escapeHtml(er.versao)}</small>` : ""}
        <p style="margin:4px 0 0;">${escapeHtml(er.texto)}</p>
      </div>`
    )
    .join("");

  const podeEditar = Boolean((globalThis.game?.user?.isGM || doc.isOwner) && !doc.pack);
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;

  if (DialogV2) {
    const buttons = [
      { action: "fechar", label: "Fechar", icon: "fa-solid fa-xmark", default: !podeEditar },
    ];
    if (podeEditar) {
      buttons.unshift({
        action: "aplicar",
        label: "Aplicar Errata nesta Ficha",
        icon: "fa-solid fa-check",
        default: true,
        callback: async () => {
          await aplicarErratasNoDocumento(doc, pendentes);
          globalThis.ui?.notifications?.info?.(`Errata oficial aplicada em "${doc.name}"!`);
          doc.sheet?.render?.();
        },
      });
    }
    await abrirDialogoParasita({
      tipo: "wait",
      classes: ["parasita-errata-dialog"],
      title: `Errata Oficial T20 — ${doc.name}`,
      width: 620,
      height: 540,
      window: { icon: "fa-solid fa-exclamation" },
      content: `${blocos}${
        !podeEditar
          ? `<p style="font-size:0.85em; opacity:0.8;"><em>Item de compêndio somente-leitura (sistema base). Ao importar para uma ficha, clique em "Aplicar Errata".</em></p>`
          : ""
      }`,
      buttons,
      rejectClose: false,
    });
  } else {
    await globalThis.ChatMessage?.create?.({
      whisper: [globalThis.game?.user?.id].filter(Boolean),
      content: blocos,
    });
  }
}

/**
 * Audita compêndios do Sistema Base (`tormenta20.*`) e do módulo (`t20-extras.*`)
 * contra `erratas_t20.json`, retornando pendências separadas por origem.
 */
export async function auditarErratasPacks() {
  const dados = await carregarErratasT20();
  const indice = _indiceErratas || construirIndiceErratas(dados.erratas || []);
  const basePendentes = [];
  const extrasPendentes = [];

  for (const pack of globalThis.game?.packs || []) {
    if (pack.documentName !== "Item") continue;
    const ehBase = pack.collection.startsWith("tormenta20.");
    const ehExtras = pack.collection.startsWith(`${MODULE_ID}.`);
    if (!ehBase && !ehExtras) continue;

    const index = await pack.getIndex({ fields: ["name", "type"] });
    const candidatos = index.filter((entry) => {
      const n = normalizarNome(entry.name);
      const nSem = normalizarNome(String(entry.name || "").replace(/\s*\([^)]*\)\s*$/, ""));
      return indice.has(n) || indice.has(nSem);
    });

    for (const entry of candidatos) {
      const doc = await pack.getDocument(entry._id);
      if (!doc) continue;
      const ver = verificarErrataNoDocumento(doc, indice);
      if (!ver.temPendente) continue;
      const itemInfo = {
        pack: pack.collection,
        packLabel: pack.metadata?.label || pack.collection,
        id: doc.id,
        name: doc.name,
        type: doc.type,
        pendentes: ver.pendentes,
      };
      if (ehBase) basePendentes.push(itemInfo);
      else extrasPendentes.push(itemInfo);
    }
  }

  return {
    fonte: dados.fonte,
    totalCatalogo: dados.total,
    basePendentes,
    extrasPendentes,
  };
}

/**
 * Importa itens do `t20-extras` com errata pendente para a pasta `QA — Efeitos Corrigidos`,
 * marcando `flags.t20-extras.qaOrigem` para que o Passo 2 (Auto-Configurar) aplique as erratas
 * e o Passo 3 devolva os itens corrigidos aos seus compêndios originais.
 */
export async function importarErratasExtrasParaFilaQA(nomePastaQA = "QA — Efeitos Corrigidos") {
  if (!globalThis.game?.user?.isGM) {
    globalThis.ui?.notifications?.warn?.("Apenas o Mestre (GM) pode executar a fila de erratas QA.");
    return null;
  }

  globalThis.ui?.notifications?.info?.("ParasitaAleatório: auditando Erratas Oficiais T20 nos compêndios...");
  const audit = await auditarErratasPacks();

  let pasta = globalThis.game.folders.find((f) => f.type === "Item" && f.name === nomePastaQA);
  if (!pasta && audit.extrasPendentes.length > 0) {
    pasta = await globalThis.Folder.create({ name: nomePastaQA, type: "Item", color: "#b53f24" });
  }

  let importados = 0;
  for (const info of audit.extrasPendentes) {
    const pack = globalThis.game.packs.get(info.pack);
    if (!pack) continue;
    const doc = await pack.getDocument(info.id);
    if (!doc) continue;

    // Evita duplicar se já estiver na pasta QA
    const jaNaPasta = globalThis.game.items.find((i) => {
      const orig = i.flags?.[MODULE_ID]?.qaOrigem;
      return i.folder?.id === pasta?.id && (orig?.docId === doc.id || orig?.originalId === doc.id);
    });
    if (jaNaPasta) {
      await jaNaPasta.update({
        [`flags.${MODULE_ID}.qaOrigem.erratasIds`]: info.pendentes.map((e) => e.id),
      });
      continue;
    }

    const obj = doc.toObject();
    delete obj._id;
    obj.folder = pasta.id;
    obj.flags = obj.flags || {};
    obj.flags[MODULE_ID] = {
      ...(obj.flags[MODULE_ID] || {}),
      qaOrigem: {
        pack: info.pack,
        docId: doc.id,
        originalId: doc.id,
        folderId: doc.folder?.id || null,
        folderName: doc.folder?.name || "",
        erratasIds: info.pendentes.map((e) => e.id),
      },
    };
    await globalThis.Item.create(obj);
    importados++;
  }

  const resumoBase = audit.basePendentes.slice(0, 15).map((x) => `<li><strong>${escapeHtml(x.name)}</strong> (${escapeHtml(x.packLabel)})</li>`).join("");
  const resumoExtras = audit.extrasPendentes.slice(0, 15).map((x) => `<li><strong>${escapeHtml(x.name)}</strong> (${escapeHtml(x.packLabel)})</li>`).join("");

  await globalThis.ChatMessage?.create?.({
    whisper: [globalThis.game.user.id],
    content: `
      <div class="parasita-chat-card">
        <h3><i class="fa-solid fa-book-bookmark"></i> Auditoria de Erratas Oficiais T20</h3>
        <p><strong>Fonte:</strong> ${escapeHtml(audit.fonte)} (${audit.totalCatalogo} erratas)</p>
        <p><strong>Sistema Base (<code>tormenta20</code>):</strong> ${audit.basePendentes.length} item(ns) com errata pendente — exibem ícone <strong><code>!</code></strong> na barra superior da ficha.</p>
        ${resumoBase ? `<ul>${resumoBase}</ul>` : ""}
        <p><strong>Módulo <code>t20-extras</code>:</strong> ${audit.extrasPendentes.length} item(ns) com errata pendente (${importados} adicionado(s) à fila <strong>${escapeHtml(nomePastaQA)}</strong>).</p>
        ${resumoExtras ? `<ul>${resumoExtras}</ul>` : ""}
        <p><em>Execute o Passo 2 (Auto-Configurar) para aplicar efeitos e erratas nos itens da fila QA e depois o Passo 3 para devolver aos compêndios.</em></p>
      </div>
    `,
  });

  globalThis.ui?.notifications?.info?.(
    `Erratas T20: ${audit.basePendentes.length} pendente(s) no Sistema Base (ícone ! ativo) · ${importados} item(ns) do t20-extras adicionados à fila QA.`
  );
  return { ...audit, importados };
}
