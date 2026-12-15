/**
 * Macro Foundry VTT (v12 / v13 / v14) — Importador T20 para Pastas do Mundo
 *
 * Regras de operação:
 * - Usa `foundry.applications.api.DialogV2` (compatível nativamente com Foundry v14, v13 e v12).
 * - Lê um ou mais arquivos `foundrymodule/foundry_*.json` selecionados localmente.
 * - Cria os documentos diretamente no MUNDO (Item, JournalEntry, Actor), organizados
 *   em pastas hierárquicas por categoria (`flags.t20-automatized.pasta_mundo`).
 * - NÃO faz inserções em compêndios (preserva revisão humana antes de exportar).
 * - Mantém `flags.t20-automatized` (incluindo `efeitos_sugeridos`) intacto para revisão.
 */

(async () => {
  const TIPOS_ATOR = new Set(["npc", "simple", "character", "vehicle"]);

  function resolverClasseDocumento(tipoFoundry) {
    const t = String(tipoFoundry || "").trim().toLowerCase();
    if (t === "journalentry") {
      return { docType: "JournalEntry", cls: JournalEntry, collection: game.journal };
    }
    if (TIPOS_ATOR.has(t)) {
      return { docType: "Actor", cls: Actor, collection: game.actors };
    }
    return { docType: "Item", cls: Item, collection: game.items };
  }

  function resolverCaminhoPasta(doc, nomeArquivoFallback) {
    const flagsMod = doc?.flags?.["t20-automatized"] || {};
    const pastaFlag = String(flagsMod.pasta_mundo || "").trim();
    if (pastaFlag) return pastaFlag;

    const packSug = String(flagsMod.pack_sugerido || "").trim();
    if (packSug) return packSug;

    return nomeArquivoFallback.replace(/^foundry_/i, "").replace(/\.json$/i, "") || "T20 Importados";
  }

  /**
   * Garante a cadeia de pastas no Mundo (ex.: "Poderes / Tipos de Objetivos")
   * para o tipo de documento informado ("Item", "JournalEntry" ou "Actor").
   */
  async function obterOuCriarPastaHierarquica(caminhoPasta, docType, cachePastas) {
    const partes = caminhoPasta
      .split("/")
      .map((p) => p.trim())
      .filter(Boolean);

    if (!partes.length) return null;

    let parentId = null;
    let chaveAcumulada = docType;

    for (const nomePasta of partes) {
      chaveAcumulada += `::${nomePasta.toLowerCase()}`;
      if (cachePastas.has(chaveAcumulada)) {
        parentId = cachePastas.get(chaveAcumulada);
        continue;
      }

      const existente = game.folders.find(
        (f) =>
          f.type === docType &&
          f.name.trim().toLowerCase() === nomePasta.toLowerCase() &&
          (f.folder?.id ?? null) === parentId
      );

      if (existente) {
        parentId = existente.id;
      } else {
        const criada = await Folder.create({
          name: nomePasta,
          type: docType,
          folder: parentId,
          sorting: "a",
        });
        parentId = criada.id;
      }
      cachePastas.set(chaveAcumulada, parentId);
    }

    return parentId;
  }

  function prepararDocumentoParaCriacao(docBruto, docType, folderId) {
    const copia = foundry.utils.deepClone(docBruto);
    delete copia._id;
    delete copia._stats;
    copia.folder = folderId;

    // Em JournalEntry do Foundry v12/v13, o documento raiz não usa campo `type`
    if (docType === "JournalEntry") {
      delete copia.type;
    }
    return copia;
  }

  async function importarArquivos(arquivos, ignorarExistentes, pastaRaizOpcional) {
    const cachePastas = new Map();
    const resumo = {
      criados: 0,
      ignorados: 0,
      erros: 0,
      comEfeitosSugeridos: 0,
      pastasUsadas: new Set(),
    };

    for (const arquivo of arquivos) {
      let listaDocs;
      try {
        const texto = await arquivo.text();
        listaDocs = JSON.parse(texto);
        if (!Array.isArray(listaDocs)) {
          throw new Error("O JSON precisa ser uma lista de documentos.");
        }
      } catch (err) {
        resumo.erros += 1;
        console.error(`[T20 Importador] Erro ao ler ${arquivo.name}:`, err);
        ui.notifications.error(`Erro ao ler ${arquivo.name}: ${err.message}`);
        continue;
      }

      // Agrupa por (docType, caminhoPasta) para criar em lote com createDocuments
      const lotes = new Map();

      for (const docBruto of listaDocs) {
        const nome = String(docBruto?.name || "").trim();
        if (!nome) {
          resumo.erros += 1;
          continue;
        }

        const { docType, cls, collection } = resolverClasseDocumento(docBruto.type);
        let caminhoPasta = resolverCaminhoPasta(docBruto, arquivo.name);
        if (pastaRaizOpcional) {
          caminhoPasta = `${pastaRaizOpcional} / ${caminhoPasta}`;
        }

        const folderId = await obterOuCriarPastaHierarquica(caminhoPasta, docType, cachePastas);
        resumo.pastasUsadas.add(`${docType}: ${caminhoPasta}`);

        if (ignorarExistentes) {
          const jaExiste = collection.some(
            (d) =>
              d.name.trim().toLowerCase() === nome.toLowerCase() &&
              (d.folder?.id ?? null) === folderId
          );
          if (jaExiste) {
            resumo.ignorados += 1;
            continue;
          }
        }

        const efeitosSug = docBruto?.flags?.["t20-automatized"]?.efeitos_sugeridos;
        if (Array.isArray(efeitosSug) && efeitosSug.length > 0) {
          resumo.comEfeitosSugeridos += 1;
        }

        const docPronto = prepararDocumentoParaCriacao(docBruto, docType, folderId);
        const chaveLote = `${docType}::${folderId ?? "root"}`;
        if (!lotes.has(chaveLote)) {
          lotes.set(chaveLote, { cls, docs: [] });
        }
        lotes.get(chaveLote).docs.push(docPronto);
      }

      for (const { cls, docs } of lotes.values()) {
        if (!docs.length) continue;
        try {
          const criados = await cls.createDocuments(docs);
          resumo.criados += criados.length;
        } catch (err) {
          resumo.erros += docs.length;
          console.error(`[T20 Importador] Falha ao criar lote de ${cls.documentName}:`, err);
        }
      }
    }

    const msg =
      `Importação T20 concluída no Mundo (sem compêndios): ` +
      `${resumo.criados} criado(s), ${resumo.ignorados} ignorado(s), ${resumo.erros} erro(s). ` +
      `Itens com efeitos_sugeridos para revisão: ${resumo.comEfeitosSugeridos}.`;

    console.log("[T20 Importador] Resumo:", {
      ...resumo,
      pastasUsadas: Array.from(resumo.pastasUsadas),
    });

    if (resumo.erros > 0) {
      ui.notifications.warn(msg);
    } else {
      ui.notifications.info(msg);
    }
  }

  const conteudoDialog = `
    <form class="t20-import-form">
      <p style="margin-bottom: 8px;">
        Selecione um ou mais arquivos <code>foundry_*.json</code> (da pasta <code>foundrymodule/</code>).
        Os documentos serão criados <strong>no Mundo em pastas por categoria</strong> (nenhum compêndio será alterado).
      </p>
      <div class="form-group">
        <label for="t20-files"><strong>Arquivos JSON:</strong></label>
        <input id="t20-files" name="files" type="file" accept=".json,application/json" multiple />
      </div>
      <div class="form-group">
        <label for="t20-root-folder"><strong>Pasta raiz opcional:</strong></label>
        <input id="t20-root-folder" name="rootFolder" type="text" placeholder="Ex.: Heróis de Arton (vazio = usar pasta_mundo direto)" />
      </div>
      <div class="form-group">
        <label style="display:flex; align-items:center; gap:6px;">
          <input id="t20-skip-existing" name="skipExisting" type="checkbox" checked />
          Ignorar documentos que já existam com o mesmo nome na mesma pasta
        </label>
      </div>
    </form>
  `;

  const DialogV2 = foundry?.applications?.api?.DialogV2;

  async function executarCallbackFormulario(rootEl) {
    const inputFiles = rootEl?.querySelector("#t20-files");
    const inputRoot = rootEl?.querySelector("#t20-root-folder");
    const inputSkip = rootEl?.querySelector("#t20-skip-existing");

    const arquivos = Array.from(inputFiles?.files || []);
    if (!arquivos.length) {
      ui.notifications.warn("Nenhum arquivo JSON selecionado.");
      return;
    }

    const pastaRaiz = String(inputRoot?.value || "").trim();
    const ignorarExistentes = Boolean(inputSkip?.checked);
    await importarArquivos(arquivos, ignorarExistentes, pastaRaiz);
  }

  if (DialogV2) {
    await DialogV2.wait({
      window: { title: "Importar T20 JSONs para Pastas do Mundo (v14)" },
      content: conteudoDialog,
      rejectClose: false,
      buttons: [
        {
          action: "importar",
          icon: "fa-solid fa-file-import",
          label: "Importar no Mundo",
          default: true,
          callback: async (_event, button, dialog) => {
            const rootEl = dialog?.element || button?.form;
            await executarCallbackFormulario(rootEl);
          },
        },
        {
          action: "cancelar",
          icon: "fa-solid fa-times",
          label: "Cancelar",
        },
      ],
    });
  } else {
    new Dialog({
      title: "Importar T20 JSONs para Pastas do Mundo",
      content: conteudoDialog,
      buttons: {
        importar: {
          icon: '<i class="fas fa-file-import"></i>',
          label: "Importar no Mundo",
          callback: async (html) => {
            const rootEl = html instanceof HTMLElement ? html : html[0];
            await executarCallbackFormulario(rootEl);
          },
        },
        cancelar: {
          icon: '<i class="fas fa-times"></i>',
          label: "Cancelar",
        },
      },
      default: "importar",
    }).render(true);
  }
})();
