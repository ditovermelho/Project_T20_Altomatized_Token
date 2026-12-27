/**
 * ParasitaAleatório — Template de Ficha Dedicado para Personagens T20 (`parasita-actor-sheet.mjs`)
 *
 * Inspirado na arquitetura visual do `t20-hayd-ui`, construído 100% em ApplicationV2 (Foundry v14)
 * sobre as variáveis `--t20-skin-*` (compatível com todas as 28 Skins T20 + Moldura de Carta de Baralho SVG):
 *  - Topo Hayd: Retrato + Nível, Nome + Ações, Chips (Raça/Classes/Origem/Divindade),
 *    Barras PV/PM com ajuste rápido (-1/+1), Escudo de Defesa e 6 Botões de Atributo roláveis.
 *  - Lateral esquerda recolhível: Lista de Perícias em coluna única com nomes completos oficiais (clique rola).
 *  - Corpo direito por abas (Combate, Inventário, Poderes, Magias, Efeitos & Auditoria):
 *    clicar no ÍCONE do item/arma/poder/magia executa a rolagem/lançamento nativo do Tormenta 20!
 */

import { MODULE_ID } from "./text-utils.mjs";
import { aplicarIconeParasitaNaJanela } from "./ui-helpers.mjs";
import { abrirSeletorSkinT20, aplicarSkinEmElemento, gerarUrlCantoInferiorMolduraSvg, gerarUrlCantoMolduraSvg, gerarUrlCrestMolduraSvg, gerarUrlMolduraCartaSkin, obterMolduraDoAtor, obterSkinDoAtor } from "./t20-skins.mjs";
import { abrirFichaSimplificadaT20, gerarLogAuditoriaFichaT20 } from "./ficha-auditoria.mjs";
import { sincronizarVisaoTokenT20 } from "./t20-vision.mjs";

const _BaseSheet =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.sheets?.ActorSheetV2
    ? globalThis.foundry.applications.api.HandlebarsApplicationMixin(
        globalThis.foundry.applications.sheets.ActorSheetV2
      )
    : class {
        constructor(options = {}) {
          this.document = options.document || null;
        }
      };

const ROTULOS_ATRIBUTOS = [
  { key: "for", label: "FOR", nome: "Força" },
  { key: "des", label: "DES", nome: "Destreza" },
  { key: "con", label: "CON", nome: "Constituição" },
  { key: "int", label: "INT", nome: "Inteligência" },
  { key: "sab", label: "SAB", nome: "Sabedoria" },
  { key: "car", label: "CAR", nome: "Carisma" },
];

export const NOMES_PERICIAS_T20 = {
  acro: "Acrobacia",
  ades: "Adestramento",
  atle: "Atletismo",
  atua: "Atuação",
  cava: "Cavalgar",
  conh: "Conhecimento",
  cura: "Cura",
  dipl: "Diplomacia",
  enga: "Enganação",
  fort: "Fortitude",
  furt: "Furtividade",
  guer: "Guerra",
  inic: "Iniciativa",
  inti: "Intimidação",
  intu: "Intuição",
  inve: "Investigação",
  joga: "Jogatina",
  ladi: "Ladinagem",
  luta: "Luta",
  mist: "Misticismo",
  nobr: "Nobreza",
  ofic: "Ofício",
  perc: "Percepção",
  pilo: "Pilotagem",
  pont: "Pontaria",
  refl: "Reflexos",
  reli: "Religião",
  sobr: "Sobrevivência",
  vont: "Vontade",
  alfa: "Ofício (Alfaiate)",
  alqu: "Ofício (Alquimia)",
  arme: "Ofício (Armeiro)",
  arte: "Ofício (Artesanato)",
  cozi: "Ofício (Culinária)",
  enge: "Ofício (Engenhoqueiro)",
  escr: "Ofício (Escriba)",
  escl: "Ofício (Escultor)",
  mine: "Ofício (Minerador)",
  pint: "Ofício (Pintor)",
};

function _resolverNomePericia(sigla, p) {
  if (p?.label && typeof p.label === "string") {
    const loc = globalThis.game?.i18n?.localize?.(p.label);
    if (loc && loc !== p.label && !loc.startsWith("T20.")) return loc;
    if (!p.label.startsWith("T20.")) return p.label;
  }
  const k = String(sigla || "").toLowerCase();
  if (NOMES_PERICIAS_T20[k]) return NOMES_PERICIAS_T20[k];
  const cfgLabel = globalThis.CONFIG?.T20?.pericias?.[k]?.label;
  if (cfgLabel) {
    const loc = globalThis.game?.i18n?.localize?.(cfgLabel);
    if (loc && !loc.startsWith("T20.")) return loc;
  }
  return k.charAt(0).toUpperCase() + k.slice(1);
}

/**
 * Monta o contexto puro da Ficha Parasita (testável sem Foundry).
 */
export function prepararContextoFichaParasita(actor, abaAtual = "combate", lateralAberta = true) {
  if (!actor) {
    return {
      nome: "Personagem",
      atributos: [],
      pericias: [],
      armas: [],
      poderes: [],
      magias: [],
      equipamentos: [],
      efeitos: [],
      auditoria: { passos: [] },
      molduraCarta: true,
      lateralAberta: true,
    };
  }
  const sys = actor.system || {};
  const atrs = sys.atributos || {};
  const attrs = sys.attributes || {};
  const det = sys.detalhes || {};
  const pers = sys.pericias || {};
  const din = sys.dinheiro || {};
  const itens = actor.items?.contents || (Array.isArray(actor.items) ? actor.items : []);
  const efeitos = actor.effects?.contents || (Array.isArray(actor.effects) ? actor.effects : []);

  const atributos = ROTULOS_ATRIBUTOS.map(({ key, label, nome }) => {
    const val = Number(atrs[key]?.value ?? 0);
    return {
      key,
      label,
      nome,
      value: val,
      sinal: val >= 0 ? "+" : "",
      negativo: val < 0,
    };
  });

  const classes =
    itens
      .filter((i) => i.type === "classe")
      .map((c) => `${c.name} ${c.system?.niveis ?? 1}`)
      .join(" / ") || "Sem classe";

  const pericias = Object.entries(pers)
    .map(([sigla, p]) => {
      const val = Number(p?.value ?? p?.outros ?? 0);
      return {
        key: sigla,
        sigla: sigla.toUpperCase(),
        nome: _resolverNomePericia(sigla, p),
        atributo: String(p?.atributo || "").toUpperCase(),
        treinado: Boolean(p?.treinado),
        valor: val,
        sinal: val >= 0 ? "+" : "",
        negativo: val < 0,
      };
    })
    .sort((a, b) => Number(b.treinado) - Number(a.treinado) || a.nome.localeCompare(b.nome, "pt-BR"));

  const mapItem = (i) => ({
    id: i.id || i._id || "",
    name: i.name,
    img: i.img || "icons/svg/item-bag.svg",
    type: i.type,
    qtd: Number(i.system?.qtd ?? 1),
    dano: i.system?.dano || i.system?.rolls?.find?.((r) => r.type === "dano")?.parts?.[0]?.[0] || "",
    critico: i.system?.criticoM ? `${i.system.criticoM}/${i.system.criticoX || 2}x` : "",
    circulo: i.system?.circulo ?? "",
    custoPm: i.system?.ativacao?.custo ?? "",
    tipo: i.system?.tipo || "",
  });

  const skinAtual = obterSkinDoAtor(actor);
  const molduraAtual = obterMolduraDoAtor(actor);
  const auditoria = gerarLogAuditoriaFichaT20(actor);
  const molduraFlag = actor.flags?.[MODULE_ID]?.molduraCarta;
  const molduraCarta = molduraFlag === undefined ? true : Boolean(molduraFlag);
  const cornerSvgUrl = molduraAtual.tipo === "svg_corners" ? gerarUrlCantoMolduraSvg(skinAtual, molduraAtual.id) : "";
  const cornerBottomSvgUrl = molduraAtual.tipo === "svg_corners" ? gerarUrlCantoInferiorMolduraSvg(skinAtual, molduraAtual.id) : "";
  const crestSvgUrl = gerarUrlCrestMolduraSvg(skinAtual, molduraAtual.id);
  const molduraVars = [
    `--t20-card-frame-url:${gerarUrlMolduraCartaSkin(skinAtual, molduraAtual.id)}`,
    ...(molduraAtual.cornerUrl ? [`--t20-corner-mask-url:url('${molduraAtual.cornerUrl}')`] : []),
    ...(molduraAtual.maskUrl ? [`--t20-card-mask-url:url('${molduraAtual.maskUrl}')`] : []),
    ...(cornerSvgUrl ? [`--t20-corner-svg-url:${cornerSvgUrl}`] : []),
    ...(cornerBottomSvgUrl ? [`--t20-corner-bottom-svg-url:${cornerBottomSvgUrl}`] : []),
    ...(crestSvgUrl ? [`--t20-crest-svg-url:${crestSvgUrl}`] : []),
  ].join(";");

  const armas = itens.filter((i) => i.type === "arma").map(mapItem);
  const poderes = itens.filter((i) => i.type === "poder").map(mapItem);
  const magias = itens.filter((i) => i.type === "magia").map(mapItem);
  const equipamentos = itens.filter((i) => ["equipamento", "consumivel", "tesouro"].includes(i.type)).map(mapItem);

  return {
    id: actor.id || "",
    nome: actor.name || "Personagem",
    img: actor.img || "icons/svg/mystery-man.svg",
    raca: det.raca || "—",
    origem: det.origem || "—",
    divindade: det.divindade || "Não devoto",
    classes,
    nivel: Number(attrs.nivel?.value ?? 1),
    pvAtual: Number(attrs.pv?.value ?? 0),
    pvMax: Number(attrs.pv?.max ?? 0),
    pvPct: Math.max(0, Math.min(100, Math.round((Number(attrs.pv?.value ?? 0) / Math.max(1, Number(attrs.pv?.max ?? 1))) * 100))),
    pmAtual: Number(attrs.pm?.value ?? 0),
    pmMax: Number(attrs.pm?.max ?? 0),
    pmPct: Math.max(0, Math.min(100, Math.round((Number(attrs.pm?.value ?? 0) / Math.max(1, Number(attrs.pm?.max ?? 1))) * 100))),
    defesa: Number(attrs.defesa?.value ?? attrs.defesa?.base ?? 10),
    deslocamento: Number(attrs.movement?.walk?.base ?? 9),
    tamanho: sys.tracos?.tamanho || "med",
    dinheiro: { to: Number(din.to || 0), ts: Number(din.ts ?? din.tp ?? 0), tc: Number(din.tc || 0) },
    atributos,
    pericias,
    armas,
    poderes,
    magias,
    equipamentos,
    efeitos: efeitos.map((e) => ({ id: e.id || "", name: e.name, disabled: Boolean(e.disabled) })),
    skinAtual,
    molduraAtual,
    molduraStyle: molduraVars,
    molduraCarta,
    lateralAberta,
    auditoria,
    abaAtual,
    ehCombate: abaAtual === "combate",
    ehPoderes: abaAtual === "poderes",
    ehMagias: abaAtual === "magias",
    ehInventario: abaAtual === "inventario",
    ehAuditoria: abaAtual === "auditoria",
  };
}

export class ParasitaActorSheet extends _BaseSheet {
  static DEFAULT_OPTIONS = {
    classes: ["parasita-aleatorio", "parasita-actor-sheet", "sheet", "actor"],
    window: {
      title: "Ficha ParasitaAleatório (T20)",
      icon: "fas fa-scroll",
      resizable: true,
    },
    position: { width: 840, height: 700 },
    actions: {
      trocarAba: ParasitaActorSheet._onTrocarAba,
      alternarLateral: ParasitaActorSheet._onAlternarLateral,
      alternarMolduraCarta: ParasitaActorSheet._onAlternarMolduraCarta,
      ajustarRecurso: ParasitaActorSheet._onAjustarRecurso,
      abrirWizard: ParasitaActorSheet._onAbrirWizard,
      abrirSkin: ParasitaActorSheet._onAbrirSkin,
      abrirSimplificada: ParasitaActorSheet._onAbrirSimplificada,
      sincronizarVisao: ParasitaActorSheet._onSincronizarVisao,
      abrirItem: ParasitaActorSheet._onAbrirItem,
      rolarAtributo: ParasitaActorSheet._onRolarAtributo,
      rolarPericia: ParasitaActorSheet._onRolarPericia,
      rolarItem: ParasitaActorSheet._onRolarItem,
    },
  };

  static PARTS = {
    body: {
      template: `modules/${MODULE_ID}/parasita_aleatorio/templates/parasita-actor-sheet.hbs`,
    },
  };

  constructor(options = {}) {
    super(options);
    this._abaAtual = "combate";
    this._lateralAberta = true;
  }

  async _prepareContext() {
    return prepararContextoFichaParasita(this.document, this._abaAtual, this._lateralAberta);
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);
    const el = this.element?.[0] || this.element;
    if (el && this.document) {
      aplicarSkinEmElemento(el, obterSkinDoAtor(this.document), this.document);
      const molduraFlag = this.document.flags?.[MODULE_ID]?.molduraCarta;
      const ativa = molduraFlag === undefined ? true : Boolean(molduraFlag);
      el.classList?.toggle?.("p-com-moldura-carta", ativa);
    }
  }

  static _onTrocarAba(_ev, target) {
    const aba = target?.dataset?.aba;
    if (aba) {
      this._abaAtual = aba;
      this.render();
    }
  }

  static _onAlternarLateral() {
    this._lateralAberta = !this._lateralAberta;
    this.render();
  }

  static async _onAlternarMolduraCarta() {
    if (!this.document?.setFlag) return;
    const atual = this.document.flags?.[MODULE_ID]?.molduraCarta;
    const novo = atual === undefined ? false : !atual;
    await this.document.setFlag(MODULE_ID, "molduraCarta", novo);
    this.render();
  }

  static async _onAjustarRecurso(_ev, target) {
    const recurso = target?.dataset?.recurso;
    const delta = Number(target?.dataset?.delta || 0);
    if (!recurso || !delta || !this.document?.update) return;
    const cur = Number(this.document.system?.attributes?.[recurso]?.value ?? 0);
    const max = Number(this.document.system?.attributes?.[recurso]?.max ?? 999);
    const next = Math.max(0, Math.min(max || 999, cur + delta));
    await this.document.update({ [`system.attributes.${recurso}.value`]: next });
  }

  static _onAbrirWizard() {
    globalThis.ParasitaAleatorio?.abrir?.(this.document);
  }

  static async _onAbrirSkin() {
    await abrirSeletorSkinT20(this.document);
    this.render();
  }

  static _onAbrirSimplificada() {
    abrirFichaSimplificadaT20(this.document);
  }

  static async _onSincronizarVisao() {
    await sincronizarVisaoTokenT20(this.document);
    globalThis.ui?.notifications?.info?.(`Visão T20 sincronizada para ${this.document?.name}!`);
  }

  static _onAbrirItem(_ev, target) {
    const item = this.document?.items?.get?.(target?.dataset?.itemId);
    if (item) item.sheet?.render?.(true);
  }

  static async _onRolarItem(ev, target) {
    const item = this.document?.items?.get?.(target?.dataset?.itemId);
    if (!item) return;
    if (typeof item.roll === "function") {
      return await item.roll({
        configureDialog: !ev?.shiftKey,
        createMessage: true,
        event: ev,
      });
    }
    if (typeof globalThis.game?.tormenta20?.rollItemMacro === "function") {
      return await globalThis.game.tormenta20.rollItemMacro(item.name);
    }
  }

  static async _onRolarAtributo(ev, target) {
    const atr = target?.dataset?.atributo;
    if (atr && typeof this.document?.rollAtributo === "function") {
      return await this.document.rollAtributo(atr, { message: true, event: ev });
    }
  }

  static async _onRolarPericia(ev, target) {
    const sigla = target?.dataset?.pericia;
    if (sigla && typeof this.document?.rollPericia === "function") {
      return await this.document.rollPericia(sigla, { message: true, event: ev });
    }
  }
}

/**
 * Registra a Ficha ParasitaAleatório como opção oficial de template de ficha de Personagem no Foundry v14.
 */
export function registrarFichaParasitaT20() {
  const cfg = globalThis.foundry?.applications?.apps?.DocumentSheetConfig;
  const ActorCls = globalThis.Actor;
  if (!ActorCls) return false;
  try {
    if (cfg?.registerSheet) {
      cfg.registerSheet(ActorCls, MODULE_ID, ParasitaActorSheet, {
        types: ["character"],
        makeDefault: false,
        label: "Ficha ParasitaAleatório (Estilo Hayd + Skins T20)",
      });
      return true;
    }
    if (globalThis.Actors?.registerSheet) {
      globalThis.Actors.registerSheet(MODULE_ID, ParasitaActorSheet, {
        types: ["character"],
        makeDefault: false,
        label: "Ficha ParasitaAleatório (Estilo Hayd + Skins T20)",
      });
      return true;
    }
  } catch {
    // Ignora se já registrado
  }
  return false;
}
