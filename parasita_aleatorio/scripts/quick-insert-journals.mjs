/**
 * ParasitaAleatório — Integração com Quick Insert - Search Widget (Busca em Páginas e Seções de Journals)
 * (Foundry VTT v14 + Quick Insert v3.8+)
 *
 * O Quick Insert não indexa por padrão páginas embutidas (`JournalEntryPage`) de Compêndios
 * nem subtítulos internos (`<h2>`/`<h3>`) de Diários. Este módulo escuta o hook oficial
 * `QuickInsert:IndexCompleted` e injeta todas as páginas e seções de Diários (Mundo + Compêndios)
 * diretamente no `QuickInsert.searchLib`, permitindo abrir ou inserir `@UUID[...]` via `Ctrl+Espaço`.
 */

import { MODULE_ID } from "./text-utils.mjs";

export const SETTING_QI_JOURNALS = "quickInsertJournals";

/**
 * Extrai subtítulos <h2> e <h3> limpos de um conteúdo HTML de página de Diário.
 * Função pura para testes unitários.
 */
export function extrairSubtitulosHtml(html = "") {
  const texto = String(html || "");
  if (!texto) return [];
  const resultados = [];
  const vistos = new Set();
  const rx = /<h[23][^>]*>([\s\S]*?)<\/h[23]>/gi;
  let m;
  while ((m = rx.exec(texto)) !== null) {
    const limpo = m[1]
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, " ")
      .trim();
    if (limpo.length < 3 || limpo.length > 90) continue;
    const chave = limpo.toLowerCase();
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    resultados.push(limpo);
  }
  return resultados;
}

/**
 * Cria um SearchItem compatível com a interface interna do Quick Insert v3.8+ (`BaseSearchItem`).
 * Função pura para testes unitários.
 */
export function criarQuickInsertJournalItem({
  id,
  uuid,
  nomePagina,
  nomeJournal,
  subtitulo = "",
  packCollection = "",
  packLabel = "Diário do Mundo",
}) {
  const tituloExibicao = subtitulo
    ? `${subtitulo} — ${nomePagina} @ ${nomeJournal}`
    : `${nomePagina} @ ${nomeJournal}`;
  const labelLink = subtitulo || nomePagina;
  const tagline = packLabel || "Diário do Mundo";
  const itemUuid = subtitulo ? `${uuid}#${subtitulo.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : uuid;

  return {
    id: subtitulo ? `${id}:${subtitulo}` : id,
    uuid: itemUuid,
    realUuid: uuid,
    name: tituloExibicao,
    documentType: "JournalEntry",
    subType: "text",
    img: null,
    package: packCollection || undefined,
    packageName: packCollection ? tagline : undefined,
    tagline,
    get dragData() {
      return {
        type: "JournalEntryPage",
        uuid,
      };
    },
    get icon() {
      return '<i class="fa-solid fa-book-open entity-icon"></i>';
    },
    get journalLink() {
      return `@UUID[${uuid}]{${labelLink}}`;
    },
    get script() {
      return `fromUuid("${uuid}")`;
    },
    get tooltip() {
      return `Página de Diário (Parasita) · ${tagline}`;
    },
    async get() {
      return await globalThis.fromUuid?.(uuid);
    },
    async show() {
      const doc = await globalThis.fromUuid?.(uuid);
      if (!doc) return;
      if (doc.parent?.sheet) {
        doc.parent.sheet.render(true, { pageId: doc.id });
      } else {
        doc.sheet?.render?.(true);
      }
    },
  };
}

function _qiJournalsAtivo() {
  try {
    return Boolean(globalThis.game?.settings?.get?.(MODULE_ID, SETTING_QI_JOURNALS));
  } catch {
    return true;
  }
}

function _coletarItensDeJournal(journal, { packCollection = "", packLabel = "Diário do Mundo" } = {}) {
  const itens = [];
  const pages = Array.from(journal?.pages?.contents || journal?.pages || []);
  for (const pg of pages) {
    if (!pg?.id || !pg?.name) continue;
    const uuid =
      pg.uuid ||
      (packCollection
        ? `Compendium.${packCollection}.JournalEntry.${journal.id}.JournalEntryPage.${pg.id}`
        : `JournalEntry.${journal.id}.JournalEntryPage.${pg.id}`);
    itens.push(
      criarQuickInsertJournalItem({
        id: pg.id,
        uuid,
        nomePagina: pg.name,
        nomeJournal: journal.name || "Diário",
        packCollection,
        packLabel,
      })
    );
    const html = pg.text?.content || "";
    const subtitulos = extrairSubtitulosHtml(html);
    for (const sub of subtitulos) {
      if (sub.toLowerCase() === String(pg.name || "").trim().toLowerCase()) continue;
      itens.push(
        criarQuickInsertJournalItem({
          id: pg.id,
          uuid,
          nomePagina: pg.name,
          nomeJournal: journal.name || "Diário",
          subtitulo: sub,
          packCollection,
          packLabel,
        })
      );
    }
  }
  return itens;
}

/**
 * Injeta todas as páginas e seções (`<h2>`/`<h3>`) de Diários (Mundo + Compêndios) no Quick Insert.
 */
export async function indexarJournalsNoQuickInsert(quickInsertInstance = globalThis.QuickInsert) {
  if (!_qiJournalsAtivo()) return 0;
  const searchLib = quickInsertInstance?.searchLib;
  if (!searchLib || typeof searchLib.addItem !== "function") return 0;

  let adicionados = 0;
  const adicionarComSeguranca = (item) => {
    try {
      if (typeof searchLib.removeItem === "function") {
        searchLib.removeItem(item.uuid);
      }
      searchLib.addItem(item);
      adicionados++;
    } catch {
      // Ignora itens incompatíveis com filtros customizados
    }
  };

  // 1. Diários do Mundo
  for (const j of globalThis.game?.journal?.contents || []) {
    if (j.visible === false) continue;
    for (const item of _coletarItensDeJournal(j, { packLabel: "Diário do Mundo" })) {
      adicionarComSeguranca(item);
    }
  }

  // 2. Compêndios de JournalEntry (ex.: t20-extras.regras-efeitos-extras, tormenta20.*)
  for (const pack of globalThis.game?.packs || []) {
    if (pack.documentName !== "JournalEntry") continue;
    if (pack.visible === false) continue;
    try {
      const docs = await pack.getDocuments();
      const packLabel = pack.metadata?.label || pack.title || pack.collection;
      for (const j of docs) {
        for (const item of _coletarItensDeJournal(j, {
          packCollection: pack.collection,
          packLabel,
        })) {
          adicionarComSeguranca(item);
        }
      }
    } catch (err) {
      console.warn(`ParasitaAleatório [QuickInsert]: falha ao indexar compêndio ${pack.collection}:`, err);
    }
  }

  if (adicionados > 0) {
    console.log(`ParasitaAleatório | Quick Insert enriquecido com ${adicionados} páginas/seções de Diários.`);
  }
  return adicionados;
}

export function registrarIntegracaoQuickInsert() {
  Hooks.on("QuickInsert:IndexCompleted", (qi) => {
    indexarJournalsNoQuickInsert(qi);
  });

  // Fallback caso o Quick Insert já tenha concluído a indexação antes do hook
  Hooks.once("ready", () => {
    if (globalThis.QuickInsert?.hasIndex) {
      indexarJournalsNoQuickInsert(globalThis.QuickInsert);
    }
  });

  // Sincronização em tempo real para páginas de Diários do Mundo
  const _sincronizarPagina = (page) => {
    if (!_qiJournalsAtivo() || !globalThis.QuickInsert?.searchLib || !page?.parent) return;
    if (page.parent.visible === false) return;
    const itens = _coletarItensDeJournal(
      { id: page.parent.id, name: page.parent.name, pages: [page] },
      { packLabel: "Diário do Mundo" }
    );
    for (const it of itens) {
      try {
        globalThis.QuickInsert.searchLib.replaceItem?.(it);
      } catch {
        // Ignora
      }
    }
  };

  Hooks.on("createJournalEntryPage", _sincronizarPagina);
  Hooks.on("updateJournalEntryPage", _sincronizarPagina);
  Hooks.on("deleteJournalEntryPage", (page) => {
    if (!globalThis.QuickInsert?.searchLib || !page?.uuid) return;
    try {
      globalThis.QuickInsert.searchLib.removeItem?.(page.uuid);
    } catch {
      // Ignora
    }
  });
}
