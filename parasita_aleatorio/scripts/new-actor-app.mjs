/**
 * ParasitaAleatório — Assistente de Criação de Nova Ficha T20
 * (Foundry VTT v14 ApplicationV2)
 *
 * Suporta todos os 5 tipos oficiais de Actor do sistema Tormenta20:
 *  - character : Personagem de Jogador (com dono OWNER + visibilidade OBSERVER entre players)
 *  - simple    : Personagem do Mestre
 *  - npc       : Ameaça
 *  - bases     : Base
 *  - hazard    : Perigo Complexo
 */

import { MODULE_ID } from "./text-utils.mjs";
import {
  carregarCatalogoNomes,
  listarOpcoesRacasNomes,
  rolarNomePersonagem,
} from "./name-generator.mjs";
import { aplicarIconeParasitaNaJanela } from "./ui-helpers.mjs";
import { abrirImportadorFichasDeNimb } from "./fichas-nimb-tools.mjs";

export const SHEET_CLASS_PARASITA = `${MODULE_ID}.ParasitaActorSheet`;
export const SHEET_CLASS_CHARACTER_DEFAULT = SHEET_CLASS_PARASITA;
export const SHEET_CLASS_CHARACTER_TABBED = "tormenta20.ActorSheetT20CharacterTabbed";

export const TIPOS_ATOR_T20 = Object.freeze([
  { id: "character", label: "Personagem de Jogador", nomePadrao: "Novo Personagem", actorLink: true, disposition: 1 },
  { id: "simple", label: "Personagem do Mestre", nomePadrao: "Novo Personagem do Mestre", actorLink: true, disposition: 0 },
  { id: "npc", label: "Ameaça", nomePadrao: "Nova Ameaça", actorLink: false, disposition: -1 },
  { id: "bases", label: "Base", nomePadrao: "Nova Base", actorLink: true, disposition: 1 },
  { id: "hazard", label: "Perigo Complexo", nomePadrao: "Novo Perigo Complexo", actorLink: false, disposition: -1 },
]);

const ALIAS_TIPO_ATOR = Object.freeze({
  player: "character",
  npc_gm: "simple",
  ameaca: "npc",
  base: "bases",
  perigo: "hazard",
});

export function normalizarTipoAtorT20(categoria = "character") {
  const chave = String(categoria || "character").trim().toLowerCase();
  const resolvido = ALIAS_TIPO_ATOR[chave] || chave;
  return TIPOS_ATOR_T20.some((t) => t.id === resolvido) ? resolvido : "character";
}

/**
 * Monta o payload oficial de criação de Actor para Foundry VTT v14 (`Actor.create`).
 * Função pura para cobertura de testes unitários.
 */
export function montarDadosNovoAtor({
  nome = "",
  categoria = "character", // "character" | "simple" | "npc" | "bases" | "hazard" (aceita aliases legados)
  donoUserId = "",
  outrosPlayersVeem = true,
  folderId = "",
} = {}) {
  const type = normalizarTipoAtorT20(categoria);
  const spec = TIPOS_ATOR_T20.find((t) => t.id === type) || TIPOS_ATOR_T20[0];
  const nomeLimpo = String(nome || "").trim() || spec.nomePadrao;
  const isPlayer = type === "character";
  const podeCompartilharVisao = isPlayer || type === "bases";

  const ownership = {
    default: podeCompartilharVisao ? (outrosPlayersVeem ? 2 : 0) : 0, // 2 = OBSERVER, 0 = NONE
  };
  if (isPlayer && donoUserId) {
    ownership[donoUserId] = 3; // 3 = OWNER
  }

  const payload = {
    name: nomeLimpo,
    type,
    folder: folderId || null,
    ownership,
    prototypeToken: {
      name: nomeLimpo,
      actorLink: spec.actorLink,
      disposition: spec.disposition,
    },
  };

  if (isPlayer) {
    payload.flags = {
      core: {
        sheetClass: SHEET_CLASS_CHARACTER_DEFAULT,
      },
    };
  }

  return payload;
}

const BaseAppV2 =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.api?.ApplicationV2
    ? foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2)
    : class {};

export class ParasitaNewActorApp extends BaseAppV2 {
  static DEFAULT_OPTIONS = {
    id: "parasita-new-actor",
    classes: ["parasita-aleatorio", "parasita-new-actor"],
    tag: "form",
    window: {
      title: "ParasitaAleatório — Nova Ficha T20",
      icon: "fa-solid fa-file-circle-plus",
      resizable: true,
    },
    position: {
      width: 520,
      height: 500,
    },
    actions: {
      rolarNome: ParasitaNewActorApp._onRolarNome,
      criarFicha: ParasitaNewActorApp._onCriarFicha,
      importarNimb: ParasitaNewActorApp._onImportarNimb,
    },
  };

  static PARTS = {
    body: {
      template: `modules/${MODULE_ID}/parasita_aleatorio/templates/new-actor.hbs`,
      scrollable: [".parasita-scroll"],
    },
  };

  constructor(options = {}) {
    super(options);
    this._onAbrirWizard = options.abrirWizard || null;
    this._catalogoNomes = null;
    const primeiroJogador = (globalThis.game?.users?.contents || []).find((u) => !u.isGM);
    this.estado = {
      nome: "",
      categoria: "character",
      donoUserId: primeiroJogador?.id || "",
      outrosPlayersVeem: true,
      folderId: "",
      racaNome: "humano",
      abrirWizardAposCriar: true,
      abrirFichaAposCriar: true,
    };
  }

  async _prepareContext() {
    if (!this._catalogoNomes) {
      this._catalogoNomes = await carregarCatalogoNomes().catch(() => null);
    }
    const jogadores = (globalThis.game?.users?.contents || [])
      .filter((u) => !u.isGM)
      .map((u) => ({ id: u.id, name: u.name, selected: u.id === this.estado.donoUserId }));

    const pastas = (globalThis.game?.folders?.contents || [])
      .filter((f) => f.type === "Actor")
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pt-BR"))
      .map((f) => ({
        id: f.id,
        name: f.folder?.name ? `${f.folder.name} / ${f.name}` : f.name,
        selected: f.id === this.estado.folderId,
      }));

    const tipoAtual = normalizarTipoAtorT20(this.estado.categoria);
    const tiposAtor = TIPOS_ATOR_T20.map((t) => ({
      ...t,
      selected: t.id === tipoAtual,
    }));

    return {
      estado: { ...this.estado, categoria: tipoAtual },
      tiposAtor,
      ehPlayer: tipoAtual === "character",
      ehBase: tipoAtual === "bases",
      jogadores,
      pastas,
      opcoesRacasNomes: listarOpcoesRacasNomes(this._catalogoNomes).map((o) => ({
        ...o,
        selected: o.id === this.estado.racaNome,
      })),
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);
    const root = this.element;
    if (!root) return;

    root.querySelectorAll("input, select").forEach((el) => {
      if (!el.name) return;
      const evTipo = el.type === "text" ? "input" : "change";
      el.addEventListener(evTipo, () => {
        this.estado[el.name] = el.type === "checkbox" ? el.checked : el.value;
        if (el.name === "categoria") this.render();
      });
    });
  }

  static async _onRolarNome() {
    const cat = this._catalogoNomes || (await carregarCatalogoNomes());
    this._catalogoNomes = cat;
    const res = rolarNomePersonagem(cat, { racaId: this.estado.racaNome, fonte: "mesclado" });
    this.estado.nome = res.nome;
    this.render();
  }

  static async _onCriarFicha() {
    if (!globalThis.game?.user?.isGM) {
      ui.notifications.warn("Apenas o Mestre pode criar novas fichas por este assistente.");
      return;
    }
    const tipoAtual = normalizarTipoAtorT20(this.estado.categoria);
    const dados = montarDadosNovoAtor({
      nome: this.estado.nome,
      categoria: tipoAtual,
      donoUserId: this.estado.donoUserId,
      outrosPlayersVeem: this.estado.outrosPlayersVeem,
      folderId: this.estado.folderId,
    });
    const ator = await globalThis.Actor.create(dados);
    if (!ator) return;

    // Se for ficha de jogador e o jogador não tiver personagem principal, vincula opcionalmente
    if (tipoAtual === "character" && this.estado.donoUserId) {
      const user = globalThis.game?.users?.get?.(this.estado.donoUserId);
      if (user && !user.character) {
        await user.update({ character: ator.id });
      }
    }

    ui.notifications.info(`Ficha "${ator.name}" criada com sucesso!`);
    if (this.estado.abrirFichaAposCriar && ator.sheet) {
      ator.sheet.render(true);
    }
    if (tipoAtual === "character" && this.estado.abrirWizardAposCriar && typeof this._onAbrirWizard === "function") {
      this._onAbrirWizard(ator);
    }
    this.close();
  }

  static _onImportarNimb() {
    abrirImportadorFichasDeNimb();
  }
}
