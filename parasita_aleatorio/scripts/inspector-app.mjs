/**
 * ParasitaAleatório — Inspetor Universal (ApplicationV2 — Foundry VTT v14)
 *
 * Acoplado em TODAS as fichas do sistema (ActiveEffect, Item, Poder, Magia, Ameaça/NPC, JournalEntry):
 * 1. Construtor de Active Effects com catálogo oficial de chaves T20 e sugestões automáticas da descrição.
 * 2. Itens Superiores (Melhorias até 4) e Encantos (até 3) com cálculo de preço/CD e aplicação de efeitos.
 * 3. Buscador de Hyperlinks `@UUID[...]{Nome}` em todos os compêndios (`tormenta20.*` + `t20-extras.*`).
 * 4. Verificador & Corretor de Caminho de Imagem (`.png/.jpg/.webp` / pré-padronização) + Validador Geral.
 */

import { MODULE_ID, normalizarNome } from "./catalog-loader.mjs";
import {
  calcularCustoSuperioresEncantos,
  carregarCatalogoEfeitos,
  decodificarCaminhoSeguro,
  formatarHyperlinkUUID,
  gerarCandidatosImagem,
  pontuarEFiltrarImagens,
  sugerirChangesDeTexto,
  validarDocumentoT20,
} from "./effect-validator.mjs";
import { sincronizarTokenDoAtor } from "./token-sync.mjs";
import { filtrarOpcoesPorTipo } from "./treasure-roller.mjs";
import {
  aplicarIconeParasitaNaJanela,
  vincularAutocompleteSelects,
} from "./ui-helpers.mjs";

export const TIPOS_EFEITO_T20 = [
  { id: "passivo", label: "Efeito Passivo", hint: "Aplica continuamente no Ator (transfer: true)" },
  { id: "temporario", label: "Efeito Temporário", hint: "Bônus/penalidade temporária no Ator (duração/cena)" },
  { id: "uso", label: "Efeito de Uso (onuse)", hint: "Modifica ataque, dano, crítico, CD ou custo ao usar" },
  { id: "uso_temporario", label: "Efeito de Uso Temporário", hint: "Ativado no uso e permanece pela cena/duração" },
];

export const SUGESTOES_VALORES_POR_CHAVE = {
  execucao: { modo: 5, valores: ["livre", "padrão", "movimento", "completa", "reação"] },
  alvo: { modo: 5, valores: ["1 criatura", "criaturas escolhidas", "você", "1 objeto", "1 criatura ou objeto"] },
  area: { modo: 5, valores: ["círculo de 3m de raio", "esfera de 6m de raio", "esfera de 9m de raio", "cone de 9m", "linha de 9m"] },
  duracao: { modo: 5, valores: ["instantânea", "1 rodada", "cena", "sustentada", "1 dia", "permanente"] },
  alcance: { modo: 5, valores: ["pessoal", "toque", "curto", "médio", "longo", "ilimitado"] },
  tamanho: { modo: 5, valores: ["min", "peq", "med", "gra", "eno", "col"] },
  "system.tracos.tamanho": { modo: 5, valores: ["min", "peq", "med", "gra", "eno", "col"] },
  "system.attributes.defesa.pda": { modo: 5, valores: ["0", "-2", "-5"] },
  "system.pericias.acro.pda": { modo: 5, valores: ["0"] },
  "system.pericias.atle.pda": { modo: 5, valores: ["0"] },
  "system.pericias.furt.pda": { modo: 5, valores: ["0"] },
  "system.pericias.ladi.pda": { modo: 5, valores: ["0"] },
  "system.pericias.pilo.pda": { modo: 5, valores: ["0"] },
  cd: { modo: 2, valores: ["@sab", "@int", "@car", "2"] },
  "system.attributes.cd": { modo: 2, valores: ["1", "2", "@sab", "@int", "@car"] },
};

export const GRUPOS_ITENS_ESPECIFICOS = [
  { id: "espadas", label: "Todas as Espadas", tipos: ["arma"], termos: ["espada", "montante", "florete", "cimitarra", "katana", "alfange", "sabre", "gladio"] },
  { id: "martelos", label: "Todos os Martelos & Marretas", tipos: ["arma"], termos: ["martelo", "marreta"] },
  { id: "machados", label: "Todos os Machados", tipos: ["arma"], termos: ["machado", "machadinha"] },
  { id: "lancas", label: "Todas as Lanças & Hastes", tipos: ["arma"], termos: ["lanca", "pique", "alabarda", "tridente", "azagaia", "gadanho"] },
  { id: "arcos_bestas", label: "Todos os Arcos & Bestas", tipos: ["arma"], termos: ["arco", "besta"] },
  { id: "armas_fogo", label: "Todas as Armas de Fogo", tipos: ["arma"], termos: ["pistola", "mosquete", "bacamarte", "arcabuz", "canhao"] },
  { id: "armas_anas", label: "Armas Tradicionais Anãs", tipos: ["arma"], termos: ["machado", "machadinha", "martelo", "marreta", "picareta"] },
  { id: "adagas", label: "Todas as Adagas & Facas", tipos: ["arma"], termos: ["adaga", "faca", "punhal", "kukri", "estilete"] },
  { id: "escudos", label: "Todos os Escudos", tipos: ["equipamento"], termos: ["escudo"] },
  { id: "esotericos", label: "Todos os Esotéricos", tipos: ["equipamento"], termos: ["cajado", "cetro", "varinha", "orbe", "tomo", "medalhao", "luva de ferro", "bolsa de po", "costela de lich", "dedo de ente"] },
];

/**
 * Resolve os nomes únicos de itens que pertencem a um grupo (ex.: "espadas", "martelos")
 * ou que contenham um termo livre de busca, a partir do índice de compêndios + Mundo.
 */
export function resolverGrupoItensEspecificos(grupoIdOuTermo, indiceItens = []) {
  const lista = Array.isArray(indiceItens) ? indiceItens : [];
  const grupo = GRUPOS_ITENS_ESPECIFICOS.find((g) => g.id === grupoIdOuTermo);
  const nomes = [];
  const vistos = new Set();

  for (const entry of lista) {
    const nome = String(entry.name || entry.nome || "").trim();
    if (!nome) continue;
    const norm = normalizarNome(nome);
    if (!norm || vistos.has(norm)) continue;

    if (grupo) {
      if (grupo.tipos?.length && entry.type && !grupo.tipos.includes(entry.type)) continue;
      if (grupo.termos.some((t) => norm.includes(t))) {
        vistos.add(norm);
        nomes.push(nome);
      }
    } else {
      const termoNorm = normalizarNome(grupoIdOuTermo);
      if (termoNorm && norm.includes(termoNorm)) {
        vistos.add(norm);
        nomes.push(nome);
      }
    }
  }
  return nomes.sort((a, b) => a.localeCompare(b, "pt-BR"));
}

export const ABILITY_USE_TYPES_T20 = [
  { id: "self", label: "Próprio Item" },
  { id: "ability", label: "Atributo" },
  { id: "attack", label: "Ataque" },
  { id: "consumable", label: "Consumível" },
  { id: "equipment", label: "Equipamento" },
  { id: "power", label: "Poder" },
  { id: "skill", label: "Perícia" },
  { id: "spell", label: "Magia" },
];

export const PERICIAS_PDA = [
  { key: "system.attributes.defesa.pda", label: "Todas (PDA Geral)", mode: 5, value: "0" },
  { key: "system.attributes.movement.walk", label: "Deslocamento (+3m armadura pesada)", mode: 2, value: "3" },
  { key: "system.pericias.acro.pda", label: "Acrobacia", mode: 5, value: "0" },
  { key: "system.pericias.atle.pda", label: "Atletismo", mode: 5, value: "0" },
  { key: "system.pericias.furt.pda", label: "Furtividade", mode: 5, value: "0" },
  { key: "system.pericias.ladi.pda", label: "Ladinagem", mode: 5, value: "0" },
  { key: "system.pericias.enge.pda", label: "Ofício (Engenhoqueiro)", mode: 5, value: "0" },
  { key: "system.pericias.pilo.pda", label: "Pilotagem", mode: 5, value: "0" },
];

export function obterSugestoesValoresChave(chave) {
  return SUGESTOES_VALORES_POR_CHAVE[String(chave || "")] || null;
}

export function filtrarChavesPorTipoEfeito(chaves, tipoEfeito = "passivo") {
  const lista = Array.isArray(chaves) ? chaves : [];
  if (tipoEfeito === "uso") {
    return lista.filter((c) => {
      const g = normalizarNome(c.grupo || "");
      const k = String(c.key || "");
      return g.includes("item") || g.includes("melhoria") || !k.startsWith("system.") || k.includes("modificadores.ataque") || k.includes("modificadores.dano") || k === "system.attributes.cd";
    });
  }
  if (tipoEfeito === "passivo" || tipoEfeito === "temporario") {
    return lista.filter((c) => {
      const g = normalizarNome(c.grupo || "");
      const k = String(c.key || "");
      return !g.includes("item") && !g.includes("melhoria") && k.startsWith("system.");
    });
  }
  // uso_temporario: combina chaves de uso + bônus temporários de ator
  return lista;
}

const BaseAppV2 =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.api?.ApplicationV2
    ? foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2)
    : class {};

const MODOS_CHANGE = [
  { value: 2, label: "Add (+)" },
  { value: 5, label: "Override (=)" },
  { value: 4, label: "Upgrade (Máx)" },
  { value: 3, label: "Downgrade (Mín)" },
  { value: 1, label: "Multiply (×)" },
];

let _cacheTodosCompendios = null;

async function _carregarIndiceGlobalCompendios(forcar = false) {
  if (_cacheTodosCompendios && !forcar) return _cacheTodosCompendios;
  const lista = [];
  for (const pack of game.packs) {
    const id = pack.collection;
    if (!id.startsWith("tormenta20.") && !id.startsWith(`${MODULE_ID}.`)) continue;
    try {
      const idx = await pack.getIndex({ fields: ["type", "img"] });
      const origem = id.startsWith(MODULE_ID) ? "t20-extras" : "Base";
      const docType = pack.documentName || "Item";
      for (const e of idx) {
        lista.push({
          uuid: e.uuid,
          name: String(e.name || ""),
          norm: normalizarNome(e.name || ""),
          type: e.type || docType,
          docType,
          packLabel: pack.metadata?.label || id,
          origem,
        });
      }
    } catch {
      // Ignora packs indisponíveis
    }
  }
  lista.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  _cacheTodosCompendios = lista;
  return _cacheTodosCompendios;
}

async function _verificarUrlImagemExiste(url) {
  if (!url) return false;
  try {
    const resp = await fetch(url, { method: "HEAD" });
    return resp.ok;
  } catch {
    return false;
  }
}

let _cacheArquivosImagemModulo = null;

async function _listarTodasImagensModulo(forcar = false) {
  if (_cacheArquivosImagemModulo && !forcar) return _cacheArquivosImagemModulo;
  const fp = globalThis.foundry?.applications?.apps?.FilePicker?.implementation || globalThis.FilePicker;
  if (!fp?.browse) return [];

  const arquivos = [];
  const visitadas = new Set();
  const fila = [{ dir: `modules/${MODULE_ID}/img`, depth: 0 }];

  while (fila.length) {
    const { dir, depth } = fila.shift();
    if (!dir || visitadas.has(dir) || depth > 3) continue;
    visitadas.add(dir);
    try {
      const res = await fp.browse("data", dir);
      for (const arq of res.files || []) {
        if (/\.(webp|png|jpe?g|svg)$/i.test(arq)) {
          arquivos.push(arq);
        }
      }
      for (const sub of res.dirs || []) {
        if (!visitadas.has(sub)) {
          fila.push({ dir: sub, depth: depth + 1 });
        }
      }
    } catch {
      // Pasta opcional inexistente
    }
  }

  _cacheArquivosImagemModulo = arquivos;
  return arquivos;
}

async function _buscarImagensNaPastaModulo(termoBusca, caminhoAtual = "", { testarDiretos = true } = {}) {
  const encontrados = [];
  const vistos = new Set();

  // 1. Testa candidatos diretos (extensões trocadas + slug padrão)
  if (testarDiretos && caminhoAtual) {
    const candidatos = gerarCandidatosImagem(caminhoAtual, termoBusca);
    for (const cand of candidatos) {
      if (await _verificarUrlImagemExiste(cand)) {
        if (!vistos.has(cand)) {
          vistos.add(cand);
          encontrados.push({
            caminho: cand,
            caminhoLegivel: decodificarCaminhoSeguro(cand),
            motivo: "Caminho / Extensão correspondente",
          });
        }
      }
    }
  }

  // 2. Busca recursiva em modules/t20-extras/img (com decodeURIComponent + pontuação de similaridade)
  const todosArquivos = await _listarTodasImagensModulo();
  const parecidos = pontuarEFiltrarImagens(todosArquivos, termoBusca, { limite: 40 });
  for (const hit of parecidos) {
    if (!vistos.has(hit.caminho)) {
      vistos.add(hit.caminho);
      encontrados.push(hit);
    }
  }

  return encontrados;
}

export class ParasitaInspectorApp extends BaseAppV2 {
  static DEFAULT_OPTIONS = {
    id: "parasita-aleatorio-inspector",
    classes: ["parasita-aleatorio", "parasita-inspector"],
    tag: "form",
    window: {
      title: "ParasitaAleatório — Efeitos, Superiores, Links & Validação",
      icon: "fa-solid fa-wand-magic-sparkles",
      resizable: true,
    },
    position: {
      width: 780,
      height: 700,
    },
    actions: {
      trocarAba: ParasitaInspectorApp._onTrocarAba,
      adicionarChangeManual: ParasitaInspectorApp._onAdicionarChangeManual,
      aplicarSugestaoValor: ParasitaInspectorApp._onAplicarSugestaoValor,
      aplicarIgnorarPda: ParasitaInspectorApp._onAplicarIgnorarPda,
      adicionarItemEspecifico: ParasitaInspectorApp._onAdicionarItemEspecifico,
      adicionarGrupoEspecifico: ParasitaInspectorApp._onAdicionarGrupoEspecifico,
      limparItensEspecificos: ParasitaInspectorApp._onLimparItensEspecificos,
      adicionarSugestao: ParasitaInspectorApp._onAdicionarSugestao,
      aplicarTodasSugestoes: ParasitaInspectorApp._onAplicarTodasSugestoes,
      removerChange: ParasitaInspectorApp._onRemoverChange,
      salvarEfeito: ParasitaInspectorApp._onSalvarEfeito,
      aplicarSuperioresEncantos: ParasitaInspectorApp._onAplicarSuperioresEncantos,
      copiarLink: ParasitaInspectorApp._onCopiarLink,
      inserirLink: ParasitaInspectorApp._onInserirLink,
      verificarImagem: ParasitaInspectorApp._onVerificarImagem,
      pesquisarImagens: ParasitaInspectorApp._onPesquisarImagens,
      aplicarImagem: ParasitaInspectorApp._onAplicarImagem,
      sincronizarTokenAgora: ParasitaInspectorApp._onSincronizarTokenAgora,
    },
  };

  static PARTS = {
    body: {
      template: "modules/t20-extras/parasita_aleatorio/templates/inspector.hbs",
      scrollable: [".parasita-scroll"],
    },
  };

  constructor(doc, options = {}) {
    super(options);
    this.doc = doc;
    const ehEffect = doc.documentName === "ActiveEffect";
    const ehJournal = doc.documentName === "JournalEntry";
    const ehGM = Boolean(game.user?.isGM);
    const abaPadrao = !ehGM ? "superiores" : options.abaInicial || (ehJournal ? "links" : "efeitos");

    this.estado = {
      abaAtiva: abaPadrao,
      // Aba 1: Efeitos
      efeitoNome: ehEffect ? doc.name : `Efeito: ${doc.name}`,
      efeitoDescricao: ehEffect
        ? String(doc.description || doc.system?.abilityUse?.description || "").replace(/<[^>]+>/g, "").trim()
        : "",
      efeitoCustoPM: ehEffect && doc.system?.abilityUse?.custo != null ? String(doc.system.abilityUse.custo) : "",
      efeitoAumenta: ehEffect ? Boolean(doc.system?.abilityUse?.aumenta) : false,
      efeitoAutomatic: ehEffect ? Boolean(doc.system?.abilityUse?.automatic) : false,
      efeitoAbilityTypes: ehEffect
        ? Array.from(doc.system?.abilityUse?.types || ["self"])
        : ["self"],
      efeitoItensEspecificos: ehEffect
        ? Array.from(doc.system?.abilityUse?.names || []).join(", ")
        : "",
      buscaItemEspecifico: "",
      grupoItemEspecificoSel: "espadas",
      tipoEfeito: ehEffect
        ? ((doc.system?.onuse ?? doc.flags?.tormenta20?.onuse)
            ? (doc.flags?.tormenta20?.durationScene ? "uso_temporario" : "uso")
            : (doc.transfer ? "passivo" : "temporario"))
        : (["consumivel", "magia"].includes(doc.type) ? "temporario" : "passivo"),
      efeitoTransfer: ehEffect ? Boolean(doc.transfer) : !["consumivel", "magia"].includes(doc.type),
      efeitoDisabled: ehEffect ? Boolean(doc.disabled) : false,
      efeitoDuracaoRodadas: ehEffect ? Number(doc.duration?.rounds || 1) : 1,
      pdaAlvosSel: [],
      novaChave: "system.attributes.defesa.bonus",
      novoModo: 2,
      novoValor: "1",
      changesFila: ehEffect
        ? foundry.utils.deepClone(doc.system?.changes || doc.changes || [])
        : [],
      // Aba 2: Superiores & Encantos
      melhoriasSel: [],
      encantosSel: [],
      // Aba 3: Links
      filtroTipoLink: "",
      // Aba 4: Imagem
      statusImagem: "nao_verificada",
      candidatosImagem: [],
      termoBuscaImg: doc.name || "",
      caminhoManualImg: doc.img || "",
      atualizarTokenTambem: doc.documentName === "Actor",
    };
  }

  _obterDescricaoAlvo() {
    if (this.doc.documentName === "ActiveEffect") {
      return this.doc.parent?.system?.description?.value || this.doc.description || "";
    }
    if (this.doc.documentName === "Actor") {
      return this.doc.system?.detalhes?.biography?.value || "";
    }
    return this.doc.system?.description?.value || "";
  }

  async _prepareContext(_options) {
    const precisaIndiceComp =
      this.estado.abaAtiva === "links" ||
      (this.estado.abaAtiva === "efeitos" && ["uso", "uso_temporario"].includes(this.estado.tipoEfeito));
    const [catalogo, indiceLinks] = await Promise.all([
      carregarCatalogoEfeitos(),
      precisaIndiceComp ? _carregarIndiceGlobalCompendios() : Promise.resolve([]),
    ]);

    const chavesTodas = catalogo.chaves || [];
    const chaves = filtrarChavesPorTipoEfeito(chavesTodas, this.estado.tipoEfeito);
    const chavesValidasSet = new Set(chavesTodas.map((c) => c.key));
    if (chaves.length && !chaves.some((c) => c.key === this.estado.novaChave)) {
      this.estado.novaChave = chaves[0].key;
    }

    const flagsAuto =
      this.doc.documentName === "ActiveEffect"
        ? this.doc.parent?.flags?.["t20-automatized"]
        : this.doc.flags?.["t20-automatized"];
    const sugestoes = sugerirChangesDeTexto(this._obterDescricaoAlvo(), flagsAuto);

    const problemas = validarDocumentoT20(this.doc, chavesValidasSet);
    const qtdErros = problemas.filter((p) => p.nivel === "erro").length;
    const qtdAvisos = problemas.filter((p) => p.nivel === "aviso").length;

    const custosSup = calcularCustoSuperioresEncantos(
      this.estado.melhoriasSel.length,
      this.estado.encantosSel.length,
      catalogo
    );

    const linksFiltrados = this.estado.filtroTipoLink
      ? indiceLinks.filter((l) => l.type === this.estado.filtroTipoLink || l.docType === this.estado.filtroTipoLink)
      : indiceLinks;

    return {
      doc: this.doc,
      docName: this.doc.documentName,
      ehGM: Boolean(game.user?.isGM),
      ehCompendio: Boolean(this.doc.pack),
      ehActiveEffect: this.doc.documentName === "ActiveEffect",
      ehItemEquipavel: this.doc.documentName === "Item" && ["arma", "equipamento"].includes(this.doc.type),
      ehActor: this.doc.documentName === "Actor",
      estado: this.estado,
      chaves,
      sugestoesValorAtual: obterSugestoesValoresChave(this.estado.novaChave)?.valores || [],
      periciasPdaLista: PERICIAS_PDA.map((p) => ({
        ...p,
        checked: this.estado.pdaAlvosSel.includes(p.key),
      })),
      tiposEfeito: TIPOS_EFEITO_T20.map((t) => ({ ...t, checked: t.id === this.estado.tipoEfeito })),
      ehEfeitoUso: ["uso", "uso_temporario"].includes(this.estado.tipoEfeito),
      ehEfeitoTemporario: ["temporario", "uso_temporario"].includes(this.estado.tipoEfeito),
      abilityUseTypesLista: ABILITY_USE_TYPES_T20.map((t) => ({
        ...t,
        checked: (this.estado.efeitoAbilityTypes || []).includes(t.id),
      })),
      gruposItensEspecificos: GRUPOS_ITENS_ESPECIFICOS.map((g) => ({
        ...g,
        selected: g.id === this.estado.grupoItemEspecificoSel,
      })),
      itensEspecificosOpcoes: indiceLinks
        .filter((l) => ["arma", "equipamento", "consumivel", "poder", "magia"].includes(l.type))
        .slice(0, 600),
      modosChange: MODOS_CHANGE,
      sugestoes,
      changesFila: this.estado.changesFila.map((c, idx) => {
        const typeToLabel = {
          add: "Add (+)",
          override: "Override (=)",
          upgrade: "Upgrade (Máx)",
          downgrade: "Downgrade (Mín)",
          multiply: "Multiply (×)",
          custom: "Custom",
        };
        const modoLabel =
          (c.type && typeToLabel[String(c.type).toLowerCase()]) ||
          MODOS_CHANGE.find((m) => m.value === Number(c.mode))?.label ||
          c.type ||
          c.mode ||
          "Add (+)";
        return { ...c, idx, modoLabel };
      }),
      melhoriasLista: filtrarOpcoesPorTipo(
        catalogo.regras_superiores?.melhorias || [],
        this.doc.type === "arma"
          ? "arma"
          : normalizarNome(this.doc.system?.tipo || "").includes("esoteric")
            ? "esoterico"
            : this.doc.type === "equipamento"
              ? "armadura"
              : "todos"
      ).map((m) => {
        const checked = this.estado.melhoriasSel.includes(m.id);
        return { ...m, checked, disabled: !checked && this.estado.melhoriasSel.length >= 4 };
      }),
      encantosLista: filtrarOpcoesPorTipo(
        catalogo.regras_encantos?.encantos || [],
        this.doc.type === "arma"
          ? "arma"
          : normalizarNome(this.doc.system?.tipo || "").includes("esoteric")
            ? "esoterico"
            : this.doc.type === "equipamento"
              ? "armadura"
              : "todos"
      ).map((e) => {
        const checked = this.estado.encantosSel.includes(e.id);
        return { ...e, checked, disabled: !checked && this.estado.encantosSel.length >= 3 };
      }),
      custosSup,
      linksLista: linksFiltrados.slice(0, 250),
      totalLinks: linksFiltrados.length,
      problemas,
      qtdErros,
      qtdAvisos,
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);
    const root = this.element;
    if (!root) return;
    vincularAutocompleteSelects(root, normalizarNome);

    // Checkboxes exclusivos dos 4 tipos de Active Effect (re-renderiza filtrando chaves dinamicamente)
    root.querySelectorAll('input[name="tipoEfeito"]').forEach((chk) => {
      chk.addEventListener("change", () => {
        this.estado.tipoEfeito = chk.value;
        this.estado.efeitoTransfer = chk.value === "passivo";
        this.render();
      });
    });

    // Enter no campo de pesquisa de imagem dispara a busca imediatamente
    const buscaImgEl = root.querySelector('input[name="termoBuscaImg"]');
    if (buscaImgEl) {
      buscaImgEl.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          this.estado.termoBuscaImg = buscaImgEl.value;
          ParasitaInspectorApp._onPesquisarImagens.call(this);
        }
      });
    }

    // Pesquisa instantânea (chaves, melhorias/encantos, hyperlinks)
    root.querySelectorAll("input.parasita-search").forEach((searchEl) => {
      searchEl.addEventListener("input", () => {
        const termo = normalizarNome(searchEl.value);
        const alvo = root.querySelector(searchEl.dataset.filterTarget);
        if (!alvo) return;
        if (alvo.tagName === "SELECT") {
          for (const opt of alvo.options) {
            if (!opt.value) {
              opt.hidden = false;
              continue;
            }
            opt.hidden = Boolean(termo) && !normalizarNome(opt.textContent).includes(termo);
          }
        } else {
          alvo.querySelectorAll("[data-filter-item]").forEach((el) => {
            el.style.display = !termo || normalizarNome(el.textContent).includes(termo) ? "" : "none";
          });
        }
      });
    });

    // Mantém campos de texto/número sincronizados a cada tecla (evita perder valor ao clicar direto em Salvar/+Change)
    root.querySelectorAll('input[type="text"], input[type="number"], textarea').forEach((el) => {
      if (el.classList.contains("parasita-search") || !el.name) return;
      el.addEventListener("input", () => {
        this.estado[el.name] = el.value;
      });
    });

    root.querySelectorAll('input:not(.parasita-search):not([name="tipoEfeito"]), select, textarea').forEach((el) => {
      el.addEventListener("change", (ev) => {
        const t = ev.currentTarget;
        const name = t.name;
        if (!name) return;
        if (t.type === "checkbox") {
          if (name === "melhoriasSel") {
            this.estado.melhoriasSel = Array.from(root.querySelectorAll('input[name="melhoriasSel"]:checked')).map(
              (i) => i.value
            );
            this.render();
          } else if (name === "encantosSel") {
            this.estado.encantosSel = Array.from(root.querySelectorAll('input[name="encantosSel"]:checked')).map(
              (i) => i.value
            );
            this.render();
          } else if (name === "pdaAlvosSel") {
            this.estado.pdaAlvosSel = Array.from(root.querySelectorAll('input[name="pdaAlvosSel"]:checked')).map(
              (i) => i.value
            );
          } else if (name === "efeitoAbilityTypes") {
            this.estado.efeitoAbilityTypes = Array.from(
              root.querySelectorAll('input[name="efeitoAbilityTypes"]:checked')
            ).map((i) => i.value);
          } else {
            this.estado[name] = t.checked;
          }
        } else {
          this.estado[name] = name === "novoModo" ? Number(t.value) : t.value;
          if (name === "novaChave") {
            const sug = obterSugestoesValoresChave(t.value);
            if (sug?.modo) this.estado.novoModo = sug.modo;
            this.render();
          } else if (name === "filtroTipoLink") {
            this.render();
          }
        }
      });
    });
  }

  static _onTrocarAba(_event, target) {
    this.estado.abaAtiva = target.dataset.aba || "efeitos";
    this.render();
  }

  _sincronizarFormularioEfeito() {
    const root = this.element;
    if (!root) return;
    const val = (name) => root.querySelector(`[name="${name}"]`)?.value;
    const chk = (name) => root.querySelector(`[name="${name}"]`)?.checked;

    const nome = val("efeitoNome");
    if (nome !== undefined) this.estado.efeitoNome = nome;
    const desc = val("efeitoDescricao");
    if (desc !== undefined) this.estado.efeitoDescricao = desc;
    const custo = val("efeitoCustoPM");
    if (custo !== undefined) this.estado.efeitoCustoPM = custo;
    const dur = val("efeitoDuracaoRodadas");
    if (dur !== undefined) this.estado.efeitoDuracaoRodadas = dur;
    const esp = val("efeitoItensEspecificos");
    if (esp !== undefined) this.estado.efeitoItensEspecificos = esp;
    const tr = chk("efeitoTransfer");
    if (tr !== undefined) this.estado.efeitoTransfer = Boolean(tr);
    const dis = chk("efeitoDisabled");
    if (dis !== undefined) this.estado.efeitoDisabled = Boolean(dis);
    const aum = chk("efeitoAumenta");
    if (aum !== undefined) this.estado.efeitoAumenta = Boolean(aum);
    const aut = chk("efeitoAutomatic");
    if (aut !== undefined) this.estado.efeitoAutomatic = Boolean(aut);

    const tiposMarcados = root.querySelectorAll('input[name="efeitoAbilityTypes"]');
    if (tiposMarcados.length) {
      this.estado.efeitoAbilityTypes = Array.from(tiposMarcados)
        .filter((i) => i.checked)
        .map((i) => i.value);
    }
  }

  static _onAdicionarChangeManual() {
    this._sincronizarFormularioEfeito();
    if (!this.estado.novaChave || !String(this.estado.novoValor).trim()) {
      ui.notifications.warn("Informe a chave e o valor antes de adicionar.");
      return;
    }
    this.estado.changesFila.push({
      key: this.estado.novaChave,
      mode: Number(this.estado.novoModo || 2),
      value: String(this.estado.novoValor).trim(),
      priority: 20,
    });
    this.render();
  }

  static _onAplicarSugestaoValor(_event, target) {
    const val = target.dataset.valor ?? "";
    const sug = obterSugestoesValoresChave(this.estado.novaChave);
    this.estado.novoValor = val;
    if (sug?.modo) this.estado.novoModo = sug.modo;
    this.render();
  }

  static _onAplicarIgnorarPda() {
    const root = this.element;
    const alvos = root
      ? Array.from(root.querySelectorAll('input[name="pdaAlvosSel"]:checked')).map((i) => i.value)
      : this.estado.pdaAlvosSel;
    if (!alvos.length) {
      ui.notifications.warn("Marque 'Todas (PDA Geral)' ou uma ou mais perícias para ignorar Penalidade de Armadura.");
      return;
    }
    for (const key of alvos) {
      const spec = PERICIAS_PDA.find((p) => p.key === key) || { key, mode: 5, value: "0" };
      if (!this.estado.changesFila.some((c) => c.key === spec.key)) {
        this.estado.changesFila.push({ key: spec.key, mode: spec.mode, value: spec.value, priority: 20 });
      }
    }
    this.estado.pdaAlvosSel = [];
    this.render();
  }

  _anexarNomesEspecificos(novosNomes) {
    this._sincronizarFormularioEfeito();
    const atuais = String(this.estado.efeitoItensEspecificos || "")
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const vistos = new Set(atuais.map((n) => normalizarNome(n)));
    let adicionados = 0;
    for (const nome of novosNomes || []) {
      const limpo = String(nome || "").trim();
      const norm = normalizarNome(limpo);
      if (limpo && norm && !vistos.has(norm)) {
        vistos.add(norm);
        atuais.push(limpo);
        adicionados += 1;
      }
    }
    this.estado.efeitoItensEspecificos = atuais.join(", ");
    return adicionados;
  }

  static _onAdicionarItemEspecifico() {
    this._sincronizarFormularioEfeito();
    const sel = this.element?.querySelector('select[name="itemEspecificoSelect"]');
    const nome = sel?.value || "";
    if (!nome) {
      ui.notifications.warn("Pesquise e selecione um item para adicionar.");
      return;
    }
    this._anexarNomesEspecificos([nome]);
    this.render();
  }

  static async _onAdicionarGrupoEspecifico(_event, target) {
    this._sincronizarFormularioEfeito();
    const modo = target.dataset.modo || "grupo";
    const indice = await _carregarIndiceGlobalCompendios();
    const apenasItens = indice.filter((l) => ["arma", "equipamento", "consumivel", "poder", "magia"].includes(l.type));

    let nomes = [];
    let label = "";
    if (modo === "termo") {
      const buscaEl = this.element?.querySelector('input[data-filter-target=\'select[name="itemEspecificoSelect"]\']');
      const termo = String(buscaEl?.value || "").trim();
      if (!termo) {
        ui.notifications.warn("Digite um termo na busca (ex.: Espada, Martelo, Anel) para adicionar todos os correspondentes.");
        return;
      }
      nomes = resolverGrupoItensEspecificos(termo, apenasItens);
      label = `"${termo}"`;
    } else {
      const grpId = this.element?.querySelector('select[name="grupoItemEspecificoSel"]')?.value || this.estado.grupoItemEspecificoSel;
      nomes = resolverGrupoItensEspecificos(grpId, apenasItens);
      label = GRUPOS_ITENS_ESPECIFICOS.find((g) => g.id === grpId)?.label || grpId;
    }

    if (!nomes.length) {
      ui.notifications.warn(`Nenhum item encontrado para ${label}.`);
      return;
    }
    const qtd = this._anexarNomesEspecificos(nomes);
    ui.notifications.info(`Adicionados ${qtd} item(ns) de ${label} em Itens Específicos.`);
    this.render();
  }

  static _onLimparItensEspecificos() {
    this.estado.efeitoItensEspecificos = "";
    this.render();
  }

  static _onAdicionarSugestao(_event, target) {
    const key = target.dataset.key;
    const mode = Number(target.dataset.mode || 2);
    const value = target.dataset.value;
    if (!key) return;
    this.estado.changesFila.push({ key, mode, value, priority: 20 });
    this.render();
  }

  static async _onAplicarTodasSugestoes() {
    const flagsAuto =
      this.doc.documentName === "ActiveEffect"
        ? this.doc.parent?.flags?.["t20-automatized"]
        : this.doc.flags?.["t20-automatized"];
    const sugs = sugerirChangesDeTexto(this._obterDescricaoAlvo(), flagsAuto);
    for (const s of sugs) {
      if (!this.estado.changesFila.some((c) => c.key === s.key && String(c.value) === String(s.value))) {
        this.estado.changesFila.push({ key: s.key, mode: s.mode, value: s.value, priority: 20 });
      }
    }
    this.render();
  }

  static _onRemoverChange(_event, target) {
    const idx = Number(target.dataset.idx);
    if (!Number.isNaN(idx)) {
      this.estado.changesFila.splice(idx, 1);
      this.render();
    }
  }

  static async _onSalvarEfeito() {
    this._sincronizarFormularioEfeito();
    if (this.doc.pack) {
      ui.notifications.warn("Este documento está em um compêndio (somente leitura). Clique em Import primeiro.");
      return;
    }

    const tipoEf = this.estado.tipoEfeito || "passivo";
    const ehOnUse = tipoEf === "uso" || tipoEf === "uso_temporario";
    const ehTemp = tipoEf === "temporario" || tipoEf === "uso_temporario";
    const transfer = Boolean(this.estado.efeitoTransfer);
    const custoRaw = String(this.estado.efeitoCustoPM ?? "").trim();
    const custoPM = custoRaw === "" ? null : Math.max(0, Number(custoRaw) || 0);
    const descTexto = String(this.estado.efeitoDescricao || "").trim();
    const descHtml = descTexto ? (descTexto.includes("<") ? descTexto : `<p>${descTexto}</p>`) : "";

    const flagsT20 = {
      tormenta20: {
        onuse: ehOnUse,
        durationScene: ehTemp,
      },
    };
    const duration = ehTemp ? { rounds: Math.max(1, Number(this.estado.efeitoDuracaoRodadas) || 1) } : {};

    const modeToType = { 1: "multiply", 2: "add", 3: "downgrade", 4: "upgrade", 5: "override", 0: "custom" };
    const changesV14 = (this.estado.changesFila || []).map((c) => ({
      key: c.key,
      value: String(c.value ?? ""),
      type: c.type || modeToType[Number(c.mode)] || "add",
      phase: c.phase || "initial",
      priority: c.priority ?? null,
    }));

    const nomesEspecificos = String(this.estado.efeitoItensEspecificos || "")
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const typesUso = ehOnUse
      ? (Array.isArray(this.estado.efeitoAbilityTypes) && this.estado.efeitoAbilityTypes.length
          ? this.estado.efeitoAbilityTypes
          : nomesEspecificos.length
            ? []
            : ["self"])
      : [];

    const systemPayload = {
      onuse: ehOnUse,
      abilityUse: {
        description: descTexto,
        automatic: ehOnUse ? Boolean(this.estado.efeitoAutomatic) : false,
        aumenta: ehOnUse ? Boolean(this.estado.efeitoAumenta) : false,
        custo: custoPM,
        names: ehOnUse ? nomesEspecificos : [],
        types: typesUso,
      },
      changes: changesV14,
    };

    if (this.doc.documentName === "ActiveEffect") {
      await this.doc.update({
        name: this.estado.efeitoNome || this.doc.name,
        description: descHtml,
        transfer,
        disabled: this.estado.efeitoDisabled,
        duration,
        flags: flagsT20,
        system: systemPayload,
      });
      ui.notifications.info(`ParasitaAleatório: Active Effect '${this.estado.efeitoNome}' atualizado (${tipoEf}).`);
    } else if (["Item", "Actor"].includes(this.doc.documentName)) {
      await this.doc.createEmbeddedDocuments("ActiveEffect", [
        {
          name: this.estado.efeitoNome || `Efeito: ${this.doc.name}`,
          type: "base",
          img: this.doc.img || "icons/svg/aura.svg",
          description: descHtml,
          transfer,
          disabled: this.estado.efeitoDisabled,
          duration,
          flags: flagsT20,
          system: systemPayload,
        },
      ]);
      ui.notifications.info(`ParasitaAleatório: Active Effect (${tipoEf}) criado em '${this.doc.name}'.`);
    }
    this.render();
  }

  static async _onAplicarSuperioresEncantos() {
    if (this.doc.pack) {
      ui.notifications.warn("Importe o item para o Mundo antes de aplicar Melhorias/Encantos.");
      return;
    }
    const catalogo = await carregarCatalogoEfeitos();
    const melhorias = (catalogo.regras_superiores?.melhorias || []).filter((m) =>
      this.estado.melhoriasSel.includes(m.id)
    );
    const encantos = (catalogo.regras_encantos?.encantos || []).filter((e) =>
      this.estado.encantosSel.includes(e.id)
    );
    if (!melhorias.length && !encantos.length) {
      ui.notifications.warn("Selecione pelo menos 1 Melhoria ou Encanto.");
      return;
    }

    const custos = calcularCustoSuperioresEncantos(melhorias.length, encantos.length, catalogo);
    const precoAtual = Number(this.doc.system?.preco || 0);
    const novoPreco = precoAtual + custos.custoTotalAdicional;

    const linhasHtml = [];
    if (melhorias.length) {
      linhasHtml.push(`<p><strong>Melhorias (${melhorias.length}):</strong> ${melhorias.map((m) => `${m.nome} (${m.efeito})`).join("; ")}</p>`);
    }
    if (encantos.length) {
      linhasHtml.push(`<p><strong>Encantos (${encantos.length}):</strong> ${encantos.map((e) => `${e.nome} (${e.efeito})`).join("; ")}</p>`);
    }
    const descAtual = String(this.doc.system?.description?.value || "");
    await this.doc.update({
      "system.preco": novoPreco,
      "system.description.value": `${descAtual}\n${linhasHtml.join("\n")}`,
    });

    // Busca os Active Effects reais nos compêndios (tormenta20.* + t20-extras.melhorias-encantos-extras)
    const efeitosParaCriar = [];
    const changesFallback = [];
    const packsBusca = [
      `${MODULE_ID}.melhorias-encantos-extras`,
      "tormenta20.efeitos",
      "tormenta20.equipamentos-magicos",
      "tormenta20.equipamentos",
      "tormenta20.poderes",
    ];

    const indiceMelhorias = [];
    for (const pid of packsBusca) {
      const pack = game.packs?.get(pid);
      if (!pack) continue;
      try {
        const idx = await pack.getIndex({ fields: ["type"] });
        for (const e of idx) {
          indiceMelhorias.push({ uuid: e.uuid, norm: normalizarNome(e.name) });
        }
      } catch {
        // Ignora pack indisponível
      }
    }

    for (const modItem of [...melhorias, ...encantos]) {
      const nomeLimpo = modItem.nome.replace(/^Material Especial:\s*/i, "").replace(/\s*\([^)]*\)/g, "").trim();
      const alvoNorm = normalizarNome(nomeLimpo);
      const match = indiceMelhorias.find((e) => e.norm === alvoNorm || e.norm.startsWith(alvoNorm));
      let importouEfeitoReal = false;

      if (match) {
        try {
          const docComp = await fromUuid(match.uuid);
          if (docComp?.documentName === "ActiveEffect") {
            const efObj = docComp.toObject();
            delete efObj._id;
            efObj.transfer = true;
            efObj.disabled = false;
            efeitosParaCriar.push(efObj);
            importouEfeitoReal = true;
          } else if (docComp?.effects?.size) {
            for (const ef of docComp.effects) {
              const efObj = ef.toObject();
              delete efObj._id;
              efObj.name = efObj.name || nomeLimpo;
              efObj.transfer = efObj.flags?.tormenta20?.onuse ? false : true;
              efObj.disabled = false;
              efeitosParaCriar.push(efObj);
            }
            importouEfeitoReal = true;
          }
        } catch {
          // Fallback abaixo
        }
      }

      if (!importouEfeitoReal && Array.isArray(modItem.changes) && modItem.changes.length) {
        changesFallback.push(...modItem.changes);
      }
    }

    if (changesFallback.length) {
      const modeToType = { 1: "multiply", 2: "add", 3: "downgrade", 4: "upgrade", 5: "override", 0: "custom" };
      efeitosParaCriar.push({
        name: `Superiores/Encantos (${this.doc.name})`,
        type: "base",
        img: this.doc.img || "icons/svg/upgrade.svg",
        transfer: true,
        disabled: false,
        system: {
          changes: changesFallback.map((c) => ({
            key: c.key,
            value: String(c.value ?? ""),
            type: c.type || modeToType[Number(c.mode)] || "add",
            phase: "initial",
            priority: 20,
          })),
        },
      });
    }

    if (efeitosParaCriar.length) {
      await this.doc.createEmbeddedDocuments("ActiveEffect", efeitosParaCriar);
    }

    this.estado.melhoriasSel = [];
    this.estado.encantosSel = [];
    ui.notifications.info(
      `ParasitaAleatório: aplicados ${melhorias.length} melhoria(s), ${encantos.length} encanto(s) (+T$ ${custos.custoTotalAdicional}) e ${efeitosParaCriar.length} Active Effect(s).`
    );
    this.render();
  }

  static async _onSincronizarTokenAgora() {
    if (this.doc.documentName !== "Actor") return;
    await sincronizarTokenDoAtor(this.doc, { notificar: true });
    this.render();
  }

  static async _onCopiarLink(_event, target) {
    const link = formatarHyperlinkUUID(target.dataset.uuid, target.dataset.nome);
    try {
      if (game.clipboard?.copyPlainText) {
        await game.clipboard.copyPlainText(link);
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
      }
      ui.notifications.info(`Link copiado: ${link}`);
    } catch {
      ui.notifications.warn(`Não foi possível copiar automaticamente. Copie manualmente: ${link}`);
    }
  }

  static async _onInserirLink(_event, target) {
    if (this.doc.pack) {
      ui.notifications.warn("Documento em compêndio (somente leitura). Use 'Copiar @UUID' ou importe primeiro.");
      return;
    }
    const link = formatarHyperlinkUUID(target.dataset.uuid, target.dataset.nome);
    if (this.doc.documentName === "Item") {
      const atual = String(this.doc.system?.description?.value || "");
      await this.doc.update({ "system.description.value": `${atual}<p>${link}</p>` });
    } else if (this.doc.documentName === "ActiveEffect") {
      const atual = String(this.doc.description || "");
      await this.doc.update({ description: `${atual}<p>${link}</p>` });
    } else if (this.doc.documentName === "Actor") {
      const atual = String(this.doc.system?.detalhes?.biography?.value || "");
      await this.doc.update({ "system.detalhes.biography.value": `${atual}<p>${link}</p>` });
    } else if (this.doc.documentName === "JournalEntry") {
      const pag = this.doc.pages?.contents?.[0];
      if (pag) {
        const atual = String(pag.text?.content || "");
        await pag.update({ "text.content": `${atual}<p>${link}</p>` });
      }
    }
    ui.notifications.info(`Hyperlink inserido na descrição: ${link}`);
  }

  static async _onVerificarImagem() {
    const imgAtual = String(this.doc.img || "");
    const existe = imgAtual ? await _verificarUrlImagemExiste(imgAtual) : false;
    this.estado.statusImagem = !imgAtual || imgAtual.includes("icons/svg/")
      ? "generica"
      : existe
        ? "ok"
        : "quebrada";
    const termo = this.estado.termoBuscaImg || this.doc.name || "";
    this.estado.candidatosImagem = await _buscarImagensNaPastaModulo(termo, imgAtual, { testarDiretos: true });
    this.render();
  }

  static async _onPesquisarImagens() {
    const inputEl = this.element?.querySelector('input[name="termoBuscaImg"]');
    if (inputEl) this.estado.termoBuscaImg = inputEl.value;
    const termo = String(this.estado.termoBuscaImg || "").trim();
    if (!termo) {
      ui.notifications.warn("Digite um termo para pesquisar imagens (ex.: Anel, Proteção, Espada).");
      return;
    }
    this.estado.candidatosImagem = await _buscarImagensNaPastaModulo(termo, "", { testarDiretos: false });
    if (!this.estado.candidatosImagem.length) {
      ui.notifications.info(`Nenhuma imagem parecida com "${termo}" encontrada em modules/${MODULE_ID}/img/.`);
    }
    this.render();
  }

  static async _onAplicarImagem(_event, target) {
    if (this.doc.pack) {
      ui.notifications.warn("Importe o documento para o Mundo antes de alterar a imagem.");
      return;
    }
    const novoCaminho = target.dataset.caminho || this.estado.caminhoManualImg;
    if (!novoCaminho) return;

    const updates = { img: novoCaminho };
    if (this.doc.documentName === "Actor" && this.estado.atualizarTokenTambem) {
      updates["prototypeToken.texture.src"] = novoCaminho;
    }
    await this.doc.update(updates);
    this.estado.caminhoManualImg = novoCaminho;
    this.estado.statusImagem = (await _verificarUrlImagemExiste(novoCaminho)) ? "ok" : "quebrada";
    ui.notifications.info(`Imagem atualizada para: ${novoCaminho}`);
    this.render();
  }
}
