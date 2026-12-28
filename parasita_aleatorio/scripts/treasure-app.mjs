/**
 * ParasitaAleatório — Interface Interativa de Rolagem & Configuração de Tesouros (Foundry VTT v14 ApplicationV2)
 */

import { MODULE_ID } from "./catalog-loader.mjs";
import {
  criarBauTesouroNaCena,
  dividirMoedasEntreGrupo,
  obterAtoresDaTokenBar,
  renderizarCardTesouroCombateHtml,
} from "./integrations.mjs";
import {
  aplicarIconeParasitaNaJanela,
  vincularAutocompleteSelects,
} from "./ui-helpers.mjs";
import {
  CATEGORIAS_ITEM_CONFIG,
  NDS_OFICIAIS,
  TIPOS_TESOURO,
  aplicarTesouroEmAtor,
  atualizarNomeExibicaoItem,
  buscarItemNosCompendios,
  calcularPocaoPorRegra,
  carregarCatalogoTesouros,
  carregarPoolsNoFoundry,
  criarItemConfigManual,
  detectarConfigTesouroDoAtor,
  filtrarOpcoesPorTipo,
  formatarCardChatTesouro,
  listarTabelasTesouroNativas,
  montarObjetoItemConfigurado,
  normalizarTexto,
  rolarEncantos,
  rolarMelhorias,
  rolarTesouroPorND,
} from "./treasure-roller.mjs";

const BaseAppV2 =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.api?.ApplicationV2
    ? foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2)
    : class {};

export class ParasitaTreasureApp extends BaseAppV2 {
  static DEFAULT_OPTIONS = {
    id: "parasita-treasure-roller",
    classes: ["parasita-aleatorio", "parasita-treasure"],
    tag: "form",
    window: {
      title: "ParasitaAleatório — Tesouros & Configurador de Itens (T20)",
      icon: "fa-solid fa-coins",
      resizable: true,
    },
    position: {
      width: 780,
      height: 680,
    },
    actions: {
      rolarTesouro: ParasitaTreasureApp._onRolarTesouro,
      adicionarItemManual: ParasitaTreasureApp._onAdicionarItemManual,
      removerItem: ParasitaTreasureApp._onRemoverItem,
      rerolarBase: ParasitaTreasureApp._onRerolarBase,
      adicionarMelhoria: ParasitaTreasureApp._onAdicionarMelhoria,
      removerMelhoria: ParasitaTreasureApp._onRemoverMelhoria,
      rerolarMelhoria: ParasitaTreasureApp._onRerolarMelhoria,
      adicionarEncanto: ParasitaTreasureApp._onAdicionarEncanto,
      removerEncanto: ParasitaTreasureApp._onRemoverEncanto,
      rerolarEncanto: ParasitaTreasureApp._onRerolarEncanto,
      enviarItemChat: ParasitaTreasureApp._onEnviarItemChat,
      entregarItemAtor: ParasitaTreasureApp._onEntregarItemAtor,
      enviarChat: ParasitaTreasureApp._onEnviarChat,
      enviarSussurro: ParasitaTreasureApp._onEnviarSussurro,
      dividirMoedasGrupo: ParasitaTreasureApp._onDividirMoedasGrupo,
      entregarAtor: ParasitaTreasureApp._onEntregarAtor,
      rolarTabelaNativa: ParasitaTreasureApp._onRolarTabelaNativa,
    },
  };

  static PARTS = {
    form: {
      template: `modules/${MODULE_ID}/parasita_aleatorio/templates/treasure-roller.hbs`,
      scrollable: [".parasita-scroll"],
    },
  };

  constructor(actorOrigem = null, options = {}) {
    super(options);
    this.actorOrigem = actorOrigem;
    const cfg = actorOrigem
      ? detectarConfigTesouroDoAtor(actorOrigem)
      : { nd: "1", tipoTesouro: "padrao", textoOriginal: "Padrão" };
    this._catalogo = null;
    this._pools = null;
    this.estado = {
      nd: cfg.nd,
      tipoTesouro: cfg.tipoTesouro,
      textoOriginal: options.tituloOrigem || cfg.textoOriginal,
      quantidade: 1,
      usarPoolCompleto: true,
      atorDestinoId: actorOrigem?.id || "",
      tabelaNativaId: "",
      ultimoResultado: options.resultadoInicial || null,
    };
  }

  async _garantirDados() {
    if (!this._catalogo) this._catalogo = await carregarCatalogoTesouros();
    if (!this._pools) this._pools = await carregarPoolsNoFoundry(this._catalogo);
  }

  _classificarAtoresDestino() {
    const usuariosOnline = new Set(
      (game.users?.contents || []).filter((u) => u.active && !u.isGM).map((u) => u.id)
    );
    const ativos = [];
    const outrosChars = [];
    const npcs = [];

    for (const a of game.actors?.contents || []) {
      const entry = {
        id: a.id,
        nome: a.name,
        type: a.type,
        selected: a.id === this.estado.atorDestinoId,
      };
      if (a.type === "character") {
        const temDonoOnline = [...usuariosOnline].some((uid) => a.testUserPermission(game.users.get(uid), "OWNER"));
        if (temDonoOnline) ativos.push(entry);
        else outrosChars.push(entry);
      } else if (["npc", "simple"].includes(a.type)) {
        npcs.push(entry);
      }
    }
    const sortPt = (x, y) => x.nome.localeCompare(y.nome, "pt-BR");
    return {
      jogadoresAtivos: ativos.sort(sortPt),
      outrosPersonagens: outrosChars.sort(sortPt),
      npcsEBaus: npcs.sort(sortPt),
    };
  }

  async _prepareContext() {
    await this._garantirDados();
    const tabelasNativas = await listarTabelasTesouroNativas();
    const gruposAtores = this._classificarAtoresDestino();

    const itensView = (this.estado.ultimoResultado?.itens || []).map((it, idx) => {
      atualizarNomeExibicaoItem(it);
      const sub = it.subcategoria || "arma";
      const opcoesBaseRaw =
        sub === "pocao_fabricada"
          ? this._pools.magias || []
          : this._pools[sub] || this._pools.diverso || [];
      const jaTemNomeBase = opcoesBaseRaw.some((o) => normalizarTexto(o.nome) === normalizarTexto(it.nomeBase));
      const opcoesBase =
        !jaTemNomeBase && it.nomeBase
          ? [{ nome: it.nomeBase, origem: it.exclusivo ? "Drop Exclusivo" : "Específico" }, ...opcoesBaseRaw]
          : opcoesBaseRaw;
      const opcoesMelhorias = filtrarOpcoesPorTipo(this._pools.melhorias || [], sub);
      const opcoesEncantos = filtrarOpcoesPorTipo(this._pools.encantos || [], sub);
      const permiteMods = ["arma", "armadura", "esoterico", "acessorio"].includes(sub);
      const pocaoCalc = sub === "pocao_fabricada" ? calcularPocaoPorRegra(it.pocaoPm || 1, it.pocaoFormato || "Poção") : null;

      return {
        ...it,
        idx,
        abertoPorPadrao: (this.estado.ultimoResultado?.itens?.length || 0) <= 1,
        sub,
        permiteMods,
        ehPocaoFabricada: sub === "pocao_fabricada",
        pocaoCalc,
        formatosPocao: ["Poção", "Óleo", "Granada"].map((f) => ({
          value: f,
          selected: (it.pocaoFormato || "Poção") === f,
        })),
        categorias: CATEGORIAS_ITEM_CONFIG.map((c) => ({ ...c, selected: c.id === sub })),
        opcoesBase: opcoesBase.map((o) => ({
          nome: o.nome,
          label: o.origem ? `${o.nome} [${o.origem}]` : o.nome,
          selected: normalizarTexto(o.nome) === normalizarTexto(it.nomeBase),
        })),
        slotsMelhorias: (it.melhorias || []).map((m, mIdx) => ({
          mIdx,
          valor: m,
          opcoes: opcoesMelhorias.map((o) => ({
            nome: o.nome,
            selected: normalizarTexto(o.nome) === normalizarTexto(m),
          })),
        })),
        slotsEncantos: (it.encantos || []).map((e, eIdx) => ({
          eIdx,
          valor: e,
          opcoes: opcoesEncantos.map((o) => ({
            nome: o.nome,
            selected: normalizarTexto(o.nome) === normalizarTexto(e),
          })),
        })),
        podeAddMelhoria: permiteMods && (it.melhorias?.length || 0) < 4,
        podeAddEncanto: permiteMods && (it.encantos?.length || 0) < 3,
      };
    });

    return {
      estado: this.estado,
      origemNome: this.actorOrigem?.name || "",
      textoOriginal: this.estado.textoOriginal,
      nds: NDS_OFICIAIS.map((v) => ({ value: v, label: `ND ${v}`, selected: v === this.estado.nd })),
      tipos: TIPOS_TESOURO.map((t) => ({ ...t, selected: t.id === this.estado.tipoTesouro })),
      quantidade: this.estado.quantidade,
      usarPoolCompleto: this.estado.usarPoolCompleto,
      ...gruposAtores,
      tabelasNativas: tabelasNativas.map((t) => ({ ...t, selected: t.id === this.estado.tabelaNativaId })),
      temTabelasNativas: tabelasNativas.length > 0,
      resultado: this.estado.ultimoResultado,
      itensView,
    };
  }

  _onRender(context, options) {
    super._onRender(context, options);
    aplicarIconeParasitaNaJanela(this);
    const root = this.element;
    if (!root) return;
    vincularAutocompleteSelects(root, normalizarTexto);
    root.querySelectorAll("[data-item-field]").forEach((el) => {
      el.addEventListener("change", () => {
        this._lerFormulario();
        this.render();
      });
    });
  }

  _lerFormulario() {
    const el = this.element;
    if (!el) return;
    const val = (name) => el.querySelector(`[name="${name}"]`)?.value;
    const chk = (name) => Boolean(el.querySelector(`[name="${name}"]`)?.checked);
    this.estado.nd = val("nd") || this.estado.nd;
    this.estado.tipoTesouro = val("tipoTesouro") || this.estado.tipoTesouro;
    this.estado.quantidade = Math.max(1, Math.min(20, Number(val("quantidade")) || 1));
    this.estado.usarPoolCompleto = chk("usarPoolCompleto");
    this.estado.atorDestinoId = val("atorDestinoId") ?? "";
    this.estado.tabelaNativaId = val("tabelaNativaId") || "";

    const itens = this.estado.ultimoResultado?.itens || [];
    itens.forEach((it, idx) => {
      const subEl = el.querySelector(`[name="item_${idx}_sub"]`);
      const baseEl = el.querySelector(`[name="item_${idx}_base"]`);
      const pmEl = el.querySelector(`[name="item_${idx}_pm"]`);
      const fmtEl = el.querySelector(`[name="item_${idx}_fmt"]`);

      if (subEl && subEl.value !== it.subcategoria) {
        it.subcategoria = subEl.value;
        it.nomeBase = "";
      }
      if (baseEl) it.nomeBase = baseEl.value;
      if (pmEl) it.pocaoPm = Math.max(1, Number(pmEl.value) || 1);
      if (fmtEl) it.pocaoFormato = fmtEl.value || "Poção";

      it.melhorias = (it.melhorias || []).map((m, mIdx) => {
        const mEl = el.querySelector(`[name="item_${idx}_mel_${mIdx}"]`);
        return mEl ? mEl.value : m;
      });
      it.encantos = (it.encantos || []).map((e, eIdx) => {
        const eEl = el.querySelector(`[name="item_${idx}_enc_${eIdx}"]`);
        return eEl ? eEl.value : e;
      });
      atualizarNomeExibicaoItem(it);
    });
  }

  static async _onRolarTesouro() {
    this._lerFormulario();
    await this._garantirDados();
    this.estado.ultimoResultado = rolarTesouroPorND({
      nd: this.estado.nd,
      tipoTesouro: this.estado.tipoTesouro,
      quantidade: this.estado.quantidade,
      catalogo: this._catalogo,
      usarPoolCompleto: this.estado.usarPoolCompleto,
      pools: this._pools,
      actorOrigem: this.actorOrigem,
    });
    this.render();
  }

  static async _onAdicionarItemManual() {
    this._lerFormulario();
    await this._garantirDados();
    if (!this.estado.ultimoResultado) {
      this.estado.ultimoResultado = {
        nd: this.estado.nd,
        tipoTesouro: this.estado.tipoTesouro,
        quantidade: this.estado.quantidade,
        moedas: { tc: 0, tp: 0, to: 0 },
        riquezas: [],
        itens: [],
        log: ["Item adicionado manualmente."],
      };
    }
    const novo = criarItemConfigManual("arma");
    const primeiro = this._pools.arma?.[0]?.nome || "Espada longa";
    novo.nomeBase = primeiro;
    atualizarNomeExibicaoItem(novo);
    this.estado.ultimoResultado.itens.push(novo);
    this.render();
  }

  static _onRemoverItem(event, target) {
    this._lerFormulario();
    const idx = Number(target.dataset.idx);
    if (Number.isInteger(idx) && this.estado.ultimoResultado?.itens) {
      this.estado.ultimoResultado.itens.splice(idx, 1);
      this.render();
    }
  }

  static async _onRerolarBase(event, target) {
    this._lerFormulario();
    await this._garantirDados();
    const idx = Number(target.dataset.idx);
    const it = this.estado.ultimoResultado?.itens?.[idx];
    if (!it) return;
    const sub = it.subcategoria || "arma";
    const pool = sub === "pocao_fabricada" ? this._pools.magias : this._pools[sub] || this._pools.diverso;
    if (pool?.length) {
      const pick = pool[Math.floor(Math.random() * pool.length)];
      it.nomeBase = pick.nome;
      if (sub === "pocao_fabricada" && pick.circulo) {
        const custoCirculo = { 1: 1, 2: 3, 3: 6, 4: 10, 5: 15 };
        it.pocaoPm = custoCirculo[pick.circulo] || 1;
      }
      atualizarNomeExibicaoItem(it);
      this.render();
    }
  }

  static async _onAdicionarMelhoria(event, target) {
    this._lerFormulario();
    await this._garantirDados();
    const idx = Number(target.dataset.idx);
    const it = this.estado.ultimoResultado?.itens?.[idx];
    if (!it || (it.melhorias?.length || 0) >= 4) return;
    const [nova] = rolarMelhorias(this._catalogo, it.subcategoria || "arma", 1, Math.random, this._pools.melhorias);
    it.melhorias = [...(it.melhorias || []), nova || "Certeira"];
    atualizarNomeExibicaoItem(it);
    this.render();
  }

  static _onRemoverMelhoria(event, target) {
    this._lerFormulario();
    const idx = Number(target.dataset.idx);
    const mIdx = Number(target.dataset.midx);
    const it = this.estado.ultimoResultado?.itens?.[idx];
    if (!it) return;
    it.melhorias.splice(mIdx, 1);
    atualizarNomeExibicaoItem(it);
    this.render();
  }

  static async _onRerolarMelhoria(event, target) {
    this._lerFormulario();
    await this._garantirDados();
    const idx = Number(target.dataset.idx);
    const mIdx = Number(target.dataset.midx);
    const it = this.estado.ultimoResultado?.itens?.[idx];
    if (!it) return;
    const [nova] = rolarMelhorias(this._catalogo, it.subcategoria || "arma", 1, Math.random, this._pools.melhorias);
    if (nova) it.melhorias[mIdx] = nova;
    atualizarNomeExibicaoItem(it);
    this.render();
  }

  static async _onAdicionarEncanto(event, target) {
    this._lerFormulario();
    await this._garantirDados();
    const idx = Number(target.dataset.idx);
    const it = this.estado.ultimoResultado?.itens?.[idx];
    if (!it || (it.encantos?.length || 0) >= 3) return;
    const { encantos } = rolarEncantos([], [], 1, Math.random, this._pools.encantos, it.subcategoria || "arma");
    it.encantos = [...(it.encantos || []), encantos[0] || "Formidável"];
    atualizarNomeExibicaoItem(it);
    this.render();
  }

  static _onRemoverEncanto(event, target) {
    this._lerFormulario();
    const idx = Number(target.dataset.idx);
    const eIdx = Number(target.dataset.eidx);
    const it = this.estado.ultimoResultado?.itens?.[idx];
    if (!it) return;
    it.encantos.splice(eIdx, 1);
    atualizarNomeExibicaoItem(it);
    this.render();
  }

  static async _onRerolarEncanto(event, target) {
    this._lerFormulario();
    await this._garantirDados();
    const idx = Number(target.dataset.idx);
    const eIdx = Number(target.dataset.eidx);
    const it = this.estado.ultimoResultado?.itens?.[idx];
    if (!it) return;
    const { encantos } = rolarEncantos([], [], 1, Math.random, this._pools.encantos, it.subcategoria || "arma");
    if (encantos[0]) it.encantos[eIdx] = encantos[0];
    atualizarNomeExibicaoItem(it);
    this.render();
  }

  static async _onEnviarItemChat(event, target) {
    this._lerFormulario();
    const idx = Number(target.dataset.idx);
    const it = this.estado.ultimoResultado?.itens?.[idx];
    if (!it) return;
    const doc = await buscarItemNosCompendios(it.nomeBase);
    const uuidsPorNome = doc?.uuid ? { [normalizarTexto(it.nomeBase)]: doc.uuid } : {};
    const content = formatarCardChatTesouro(
      { nd: this.estado.nd, tipoTesouro: "item configurado", moedas: { tc: 0, tp: 0, to: 0 }, riquezas: [], itens: [it] },
      { nomeOrigem: this.actorOrigem?.name || "", uuidsPorNome }
    );
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.actorOrigem || undefined }),
      content,
    });
    ui.notifications.info(`"${it.nomeExibicao}" enviado no Chat!`);
  }

  static async _onEntregarItemAtor(event, target) {
    this._lerFormulario();
    await this._garantirDados();
    const idx = Number(target.dataset.idx);
    const it = this.estado.ultimoResultado?.itens?.[idx];
    if (!it) return;
    if (!this.estado.atorDestinoId) {
      await this.minimize?.();
      const resultadoUnico = {
        nd: this.estado.nd,
        tipoTesouro: "item",
        moedas: { tc: 0, tp: 0, to: 0 },
        riquezas: [],
        itens: [it],
      };
      const bau = await criarBauTesouroNaCena(resultadoUnico, {
        nomeBau: `Baú — ${it.nomeExibicao || it.nomeBase || "Item"}`,
        catalogo: this._catalogo,
        escolherPosicaoNoMapa: true,
      });
      await this.maximize?.();
      if (bau) {
        const estadoCard = {
          status: "rolado",
          ameacas: [{ nome: this.actorOrigem?.name || "Tesouro", nd: this.estado.nd }],
          resultado: resultadoUnico,
          divisao: null,
          bau,
        };
        await ChatMessage.create({
          content: renderizarCardTesouroCombateHtml(estadoCard),
          flags: { [MODULE_ID]: { tesouroCombate: estadoCard } },
        });
      }
      return;
    }
    const destino = game.actors.get(this.estado.atorDestinoId);
    if (!destino) {
      ui.notifications.warn("Personagem de destino não encontrado.");
      return;
    }
    const obj = await montarObjetoItemConfigurado(it, this._catalogo);
    await destino.createEmbeddedDocuments("Item", [obj]);
    ui.notifications.info(`"${obj.name}" (com ${obj.effects?.length || 0} efeito(s)) entregue a ${destino.name}!`);
  }

  async _enviarParaChat(sussurro = false) {
    if (!this.estado.ultimoResultado) return;
    this._lerFormulario();
    const uuidsPorNome = {};
    for (const it of this.estado.ultimoResultado.itens || []) {
      const doc = await buscarItemNosCompendios(it.nomeBase);
      if (doc?.uuid) uuidsPorNome[normalizarTexto(it.nomeBase)] = doc.uuid;
    }
    const content = formatarCardChatTesouro(this.estado.ultimoResultado, {
      nomeOrigem: this.actorOrigem?.name || "",
      uuidsPorNome,
    });
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.actorOrigem || undefined }),
      content,
      whisper: sussurro ? ChatMessage.getWhisperRecipients("GM").map((u) => u.id) : [],
    });
    ui.notifications.info(sussurro ? "Tesouro enviado em sussurro para o Mestre." : "Tesouro enviado no Chat!");
  }

  static async _onEnviarChat() {
    await this._enviarParaChat(false);
  }

  static async _onEnviarSussurro() {
    await this._enviarParaChat(true);
  }

  static async _onDividirMoedasGrupo() {
    if (!this.estado.ultimoResultado?.moedas) return;
    await dividirMoedasEntreGrupo(obterAtoresDaTokenBar(), this.estado.ultimoResultado.moedas);
  }

  static async _onEntregarAtor() {
    if (!this.estado.ultimoResultado) return;
    this._lerFormulario();
    await this._garantirDados();
    if (!this.estado.atorDestinoId) {
      await this.minimize?.();
      const nomeBau = this.actorOrigem?.name
        ? `Baú de Tesouro — ${this.actorOrigem.name}`
        : `Baú de Tesouro (ND ${this.estado.nd})`;
      const bau = await criarBauTesouroNaCena(this.estado.ultimoResultado, {
        nomeBau,
        catalogo: this._catalogo,
        escolherPosicaoNoMapa: true,
      });
      await this.maximize?.();
      if (bau) {
        const estadoCard = {
          status: "rolado",
          ameacas: this.estado.ultimoResultado.ameacas || [{ nome: this.actorOrigem?.name || "Tesouro", nd: this.estado.nd }],
          resultado: this.estado.ultimoResultado,
          divisao: null,
          bau,
        };
        await ChatMessage.create({
          content: renderizarCardTesouroCombateHtml(estadoCard),
          flags: { [MODULE_ID]: { tesouroCombate: estadoCard } },
        });
      }
      return;
    }
    const destino = game.actors.get(this.estado.atorDestinoId);
    if (!destino) {
      ui.notifications.warn("Personagem de destino não encontrado.");
      return;
    }
    const resumo = await aplicarTesouroEmAtor(destino, this.estado.ultimoResultado, this._catalogo);
    ui.notifications.info(
      `Tesouro completo entregue a ${destino.name}: ${resumo.itensAdicionados} item(ns) configurado(s) + moedas adicionadas.`
    );
  }

  static async _onRolarTabelaNativa() {
    this._lerFormulario();
    if (!this.estado.tabelaNativaId || !this.estado.tabelaNativaId.includes("::")) {
      ui.notifications.warn("Selecione uma tabela nativa.");
      return;
    }
    const [packId, tableId] = this.estado.tabelaNativaId.split("::");
    const pack = game.packs.get(packId);
    if (!pack) return;
    const table = await pack.getDocument(tableId);
    if (table) await table.draw();
  }
}
