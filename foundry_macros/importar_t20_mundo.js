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
  const TIPOS_ATOR = new Set(["npc", "simple", "character", "vehicle", "hazard", "bases"]);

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

  const ALIAS_TIPO_IMPORT = {
    consumivel: { alimento: "food", alimentacao: "food", alquimico: "alchemy", pocao: "potion", pergaminho: "scroll", municao: "ammo", outro: "" },
    equipamento: { vestuario: "traje", roupa: "traje", aventura: "acessorio", outro: "acessorio" },
  };

  const MATERIAIS_IMPORT = {
    "aco-rubi": "rubySteel", "aco rubi": "rubySteel", "adamante": "adamant",
    "gelo eterno": "everlastingIce", "madeira tollon": "darkWood", "madeira de tollon": "darkWood",
    "materia vermelha": "redMatter", "mitral": "mithril", "couro de dragao": "dragonLeather",
    "metal arco-iris": "rainbowMetal", "casco de monstro": "monsterHull",
    "couraca de kaiju": "kaijuPlating", "couro de bulette": "buletteLeather",
    "cristal de sol": "sunCrystal", "ferro coral": "ironCoral", "pena de kraken": "krakenFeather",
    "quitina quelicerossauro": "razzaChitin", "quitina razza": "razzaChitin",
  };

  function autoAplicarMaterialNoImport(doc, tLow) {
    if (tLow !== "arma" && tLow !== "equipamento") return false;
    const sys = doc.system || {};
    const desc = String(sys?.description?.value || "")
      .replace(/<[^>]+>/g, " ")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    if (!desc) return false;
    const primeiraFrase = desc.split(/[.!?]\s+/)[0] || desc;
    const up = sys.upgrades && typeof sys.upgrades === "object" ? sys.upgrades : null;
    if (up && (up.materialEspecial1 || (Array.isArray(up.material) && up.material.length > 0))) return false;
    for (const [termo, matId] of Object.entries(MATERIAIS_IMPORT)) {
      const rx = new RegExp(`(?:de|em|material\\s+especial(?:\\s+de)?)\\s+${termo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
      if (rx.test(primeiraFrase) || rx.test(desc)) {
        sys.upgrades = up || {
          itemType: [tLow === "arma" ? "weapon" : (sys.tipo === "escudo" ? "shield" : "armor")],
          improvement: [], material: [], enchantment: [], curse: [], innovation: [],
          melhoria1: "", melhoria2: "", melhoria3: "", melhoria4: "",
          materialEspecial1: "", encanto1: "", encanto2: "", encanto3: "", enableAutoUpgrades: true,
        };
        sys.upgrades.materialEspecial1 = matId;
        sys.upgrades.enableAutoUpgrades = true;
        return true;
      }
    }
    return false;
  }

  function autoConfigurarDocumentoNoImport(doc, docType) {
    if (docType !== "Item" || !doc || typeof doc !== "object") return { efeitosGerados: 0, schemaCorrigido: false };
    let schemaCorrigido = false;
    const tLow = String(doc.type || "").toLowerCase();
    const sys = doc.system || {};

    // 1. Saneia system.tipo e equipamento.equipado para evitar erro de validação tormenta20 v1.6.7
    if (ALIAS_TIPO_IMPORT[tLow] && sys.tipo && ALIAS_TIPO_IMPORT[tLow][String(sys.tipo).toLowerCase()] !== undefined) {
      sys.tipo = ALIAS_TIPO_IMPORT[tLow][String(sys.tipo).toLowerCase()];
      schemaCorrigido = true;
    }
    if (tLow === "equipamento" && typeof sys.equipado !== "boolean" && sys.equipado !== undefined) {
      sys.equipado = Boolean(sys.equipado);
      schemaCorrigido = true;
    }
    if (autoAplicarMaterialNoImport(doc, tLow)) {
      schemaCorrigido = true;
    }

    // 2. Corrige chaves legadas em efeitos já existentes
    for (const ef of doc.effects || []) {
      const chs = ef?.system?.changes || ef?.changes || [];
      for (const ch of chs) {
        if (ch.key === "system.attributes.pv.bonus") { ch.key = "system.attributes.pv.bonus.total"; schemaCorrigido = true; }
        if (ch.key === "system.attributes.pm.bonus") { ch.key = "system.attributes.pm.bonus.total"; schemaCorrigido = true; }
      }
    }

    // 3. Auto-configura ActiveEffect v14 quando o item não tem efeitos mas possui efeitos_sugeridos ou texto mecânico
    if (["poder", "equipamento", "arma", "consumivel", "comodo", "mobilia"].includes(tLow) && (!Array.isArray(doc.effects) || doc.effects.length === 0)) {
      const apiParasita = game.modules.get("t20-extras")?.api;
      const descHtml = sys?.description?.value || "";
      const flagsAuto = doc.flags?.["t20-automatized"] || null;
      let sugestoes = [];
      if (typeof apiParasita?.sugerirChangesDeTexto === "function") {
        sugestoes = apiParasita.sugerirChangesDeTexto(descHtml, flagsAuto) || [];
      } else if (Array.isArray(flagsAuto?.efeitos_sugeridos)) {
        sugestoes = flagsAuto.efeitos_sugeridos
          .filter((e) => e?.chave && e?.valor)
          .map((e) => ({ key: e.chave, value: String(e.valor), mode: e.modo === "override" ? 5 : 2 }));
      }
      const changesValidos = sugestoes
        .filter((s) => String(s.key || "").startsWith("system.") && String(s.value ?? "").trim())
        .map((s) => ({
          key: s.key === "system.attributes.pv.bonus" ? "system.attributes.pv.bonus.total" : s.key === "system.attributes.pm.bonus" ? "system.attributes.pm.bonus.total" : s.key,
          value: String(s.value).trim(),
          type: Number(s.mode) === 5 ? "override" : "add",
          phase: "initial",
          priority: 20,
        }));
      if (changesValidos.length > 0) {
        doc.effects = [{
          name: `Efeito: ${doc.name}`,
          type: "base",
          img: doc.img || "icons/svg/aura.svg",
          transfer: !["consumivel", "comodo", "mobilia"].includes(tLow),
          disabled: false,
          duration: {},
          flags: { tormenta20: { onuse: false, durationScene: false } },
          system: {
            onuse: false,
            abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
            changes: changesValidos,
          },
        }];
        return { efeitosGerados: 1, schemaCorrigido };
      }
    }
    return { efeitosGerados: 0, schemaCorrigido };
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

  async function importarArquivos(
    arquivos,
    ignorarExistentes,
    pastaRaizOpcional,
    autoConfigurarEfeitos = true,
    checarPosImport = true
  ) {
    const cachePastas = new Map();
    const resumo = {
      criados: 0,
      ignorados: 0,
      erros: 0,
      comEfeitosSugeridos: 0,
      efeitosAutoConfigurados: 0,
      schemasCorrigidos: 0,
      itensComEfeitos: 0,
      avisosChecagem: [],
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
        if (autoConfigurarEfeitos) {
          const ac = autoConfigurarDocumentoNoImport(docPronto, docType);
          resumo.efeitosAutoConfigurados += ac.efeitosGerados;
          if (ac.schemaCorrigido) resumo.schemasCorrigidos += 1;
        }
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
          if (checarPosImport && cls.documentName === "Item") {
            for (const it of criados) {
              if (!String(it.img || "").startsWith("modules/t20-extras/")) {
                resumo.avisosChecagem.push(`${it.name}: img fora do módulo (${it.img})`);
              }
              if ((it.effects?.size || 0) > 0) resumo.itensComEfeitos += 1;
            }
          }
        } catch (err) {
          resumo.erros += docs.length;
          console.error(`[T20 Importador] Falha ao criar lote de ${cls.documentName}:`, err);
        }
      }
    }

    const msg =
      `Importação T20 concluída no Mundo: ${resumo.criados} criado(s), ${resumo.ignorados} ignorado(s), ${resumo.erros} erro(s). ` +
      `Auto-configurados: ${resumo.efeitosAutoConfigurados} efeito(s), ${resumo.schemasCorrigidos} schema(s).`;

    if (checarPosImport) {
      const listaAvisos = resumo.avisosChecagem.length
        ? `<p><strong>Avisos (${resumo.avisosChecagem.length}):</strong> ${resumo.avisosChecagem.slice(0, 8).join("; ")}${resumo.avisosChecagem.length > 8 ? "..." : ""}</p>`
        : `<p><strong>Checagem QA:</strong> 0 problemas detectados!</p>`;
      await ChatMessage.create({
        content: `<div class="parasita-chat-card"><h4>Importação &amp; Checagem T20 Concluída</h4><p><strong>Criados:</strong> ${resumo.criados} · <strong>Ignorados:</strong> ${resumo.ignorados} · <strong>Erros:</strong> ${resumo.erros}</p><p><strong>Efeitos Auto-Configurados:</strong> ${resumo.efeitosAutoConfigurados} · <strong>Total c/ Efeitos:</strong> ${resumo.itensComEfeitos}</p>${listaAvisos}</div>`,
      });
    }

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
      <div class="form-group">
        <label style="display:flex; align-items:center; gap:6px;">
          <input id="t20-auto-config" name="autoConfig" type="checkbox" checked />
          Auto-configurar ActiveEffects v14 ausentes e sanear schema T20 ao importar
        </label>
      </div>
      <div class="form-group">
        <label style="display:flex; align-items:center; gap:6px;">
          <input id="t20-post-check" name="postCheck" type="checkbox" checked />
          Checar documentos importados e enviar relatório QA no Chat
        </label>
      </div>
    </form>
  `;

  const DialogV2 = foundry?.applications?.api?.DialogV2;

  async function executarCallbackFormulario(rootEl) {
    const inputFiles = rootEl?.querySelector("#t20-files");
    const inputRoot = rootEl?.querySelector("#t20-root-folder");
    const inputSkip = rootEl?.querySelector("#t20-skip-existing");
    const inputAuto = rootEl?.querySelector("#t20-auto-config");
    const inputCheck = rootEl?.querySelector("#t20-post-check");

    const arquivos = Array.from(inputFiles?.files || []);
    if (!arquivos.length) {
      ui.notifications.warn("Nenhum arquivo JSON selecionado.");
      return;
    }

    const pastaRaiz = String(inputRoot?.value || "").trim();
    const ignorarExistentes = Boolean(inputSkip?.checked);
    const autoConfigurarEfeitos = Boolean(inputAuto?.checked);
    const checarPosImport = Boolean(inputCheck?.checked);
    await importarArquivos(arquivos, ignorarExistentes, pastaRaiz, autoConfigurarEfeitos, checarPosImport);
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
