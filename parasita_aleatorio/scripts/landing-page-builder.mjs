/**
 * ParasitaAleatório — Assistente & Gerador de Landing Page + Carrossel de Cartas + Construtor de Cômodos na Base
 *
 * Perfis suportados:
 *  1. `home_tormenta_desktop`: Home/Menu widescreen com fundo `FundoDeTela-Tormenta-Desktop.webp`
 *     + Carrossel de Cartas dos Jogadores + Tiles MATT funcionais.
 *  2. `base_interativa`: Perfil Base/Domínio vinculado ao mapa ativo e à ficha de Base (`type: "bases"`),
 *     permitindo construir cômodos diretamente no mapa (Tile com planta baixa + 4 Paredes com Porta + Luz Ambiente opcional)
 *     com clique interativo no canvas ou alocação automática em grade, além de demolição em 1 clique e relay via Socket GM.
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { aplicarIconeParasitaNaJanela } from "./ui-helpers.mjs";
import { abrirAssistenteBaseDominio } from "./base-dominio-app.mjs";
import { emitirAcaoParasitaSocket, registrarHandlerSocket } from "./parasita-socket.mjs";
import { obterMolduraDoAtor, obterSkinDoAtor } from "./t20-skins.mjs";

export const MODELOS_CARTAS_LANDING_T20 = [
  { id: "baralho_t20", nome: "Baralho Oficial T20 (Pergaminho & Rubi)", center: "card_template_t20_side.svg", side: "card_template_t20_side.svg", corRomano: "#6b231d" },
  { id: "custom", nome: "Imagem de Carta Customizada (FilePicker)", center: "", side: "", corRomano: "#f5e7c4" },
];

export const MOLDURAS_OVERLAY_CARTA_T20 = [
  { id: "nenhuma", nome: "Nenhuma (sem moldura extra)", path: "" },
  { id: "herdar_ficha", nome: "Herdar da Ficha do Personagem", path: "" },
  { id: "baralho_t20", nome: "Baralho Oficial T20 (Facetada Ouro & Rubi)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_ouro.svg` },
  { id: "prata_liquida", nome: "Palácio de Prata Líquida (Mercúrio Espelhado)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_prata_liquida.svg` },
  { id: "lorde_misterios", nome: "Lorde dos Mistérios — O Louco (Tarô Ocultista)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_lorde_misterios.svg` },
  { id: "gotico_catedral", nome: "Gótico Catedral (Rosáceas & Prata)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_gotico.svg` },
  { id: "runico_arcano", nome: "Rúnico Arcano (Círculos & Runas)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_runico.svg` },
  { id: "heraldico_imperial", nome: "Heráldico Imperial (Brasão & Cantoneiras)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_heraldico.svg` },
  { id: "hollow_knight", nome: "Hollow Knight — Hallownest", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_hollow.svg` },
  { id: "hollow_2", nome: "Hollow Knight II — Filigrana de Hallownest", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_hollow_2.svg` },
  { id: "rubi_real", nome: "Rubi Real (Ouro & Carmesim)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_rubi_real.svg` },
  { id: "vitral_ametista", nome: "Vitral Ametista & Rubi", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_vitral_ametista.svg` },
  { id: "arabesco_simetrico", nome: "Arabesco Real (Volutas Simétricas)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_arabesco.svg` },
  { id: "barroca_real", nome: "Barroca Real (Volutas Douradas)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_barroca.svg` },
  { id: "filigrana_diagonal", nome: "Filigrana Floral (Diagonal)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_filigrana.svg` },
  { id: "art_nouveau", nome: "Art Nouveau Mucha (Arcos Dourados)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_art_nouveau.svg` },
  { id: "rosas_douradas", nome: "Rosas Douradas Art Nouveau (Arco & Placa)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_rosas_douradas.svg` },
  { id: "rosas_espinhos", nome: "Rosas & Espinhos (Carmesim & Prata Gótica)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_rosas_espinhos.svg` },
  { id: "corvos_vinhas", nome: "Corvos & Vinhas (Espinhos & Corvos)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_corvos_vinhas.svg` },
  { id: "corvos_vinhas_2", nome: "Corvos & Vinhas II (Moldura Gótica Barroca)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_corvos_vinhas_2.svg` },
  { id: "mariposa_lunar", nome: "Mariposa Lunar & Fases da Lua (Lavanda)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_mariposa_lunar.svg` },
  { id: "outono_sonhos", nome: "Outono dos Sonhos (Folhas Douradas & Serpentes)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_outono_sonhos.svg` },
  { id: "abissal_tentaculos", nome: "Abissal & Astrolábio (Tentáculos Dourados)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_abissal_tentaculos.svg` },
  { id: "asas_celestiais", nome: "Asas Celestiais & Safira (Arco Dourado)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_asas_celestiais.svg` },
  { id: "taro_sol", nome: "Tarô O Sol (Lírios & Estrelas)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_taro_sol.svg` },
  { id: "taro_estrela", nome: "Tarô A Estrela (Prata & Iridescente)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_taro_estrela.svg` },
  { id: "taro_enforcado", nome: "Tarô O Enforcado (Obsidiana & Rubi)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_taro_enforcado.svg` },
  { id: "taro_louco_celestial", nome: "Tarô O Louco — Correntes Douradas & Estrelas", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_taro_louco_celestial.svg` },
  { id: "taro_imperatriz", nome: "Tarô A Imperatriz (Peônias, Lavanda & Lírios)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_taro_imperatriz.svg` },
  { id: "taro_morte", nome: "Tarô A Morte (Bronze Art Déco & Eclipse)", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_taro_morte.svg` },
  { id: "pergaminho_rosas_vintage", nome: "Pergaminho Barroco & Rosas Vintage", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_pergaminho_rosas_vintage.svg` },
  { id: "coroa_rosas_turquesa", nome: "Coroa Turquesa & Jardim de Rosas", path: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/moldura/frame_overlay_coroa_rosas_turquesa.svg` },
];

export const FORMATOS_CARTA_TCG_T20 = [
  { id: "padrao", nome: "Padrão (Janela de Arte + Fundo do Modelo)" },
  { id: "full_art", nome: "Full Art (Arte Cheia + Moldura SVG Transparente)" },
  { id: "extended", nome: "Arte Estendida / Borderless (Sem Moldura)" },
];

const _ALIAS_OVERLAY_LEGADO = {
  da_ficha: "herdar_ficha",
  ouro_baralho: "baralho_t20",
  gotico_prata: "gotico_catedral",
  ravenswatch: "corvos_vinhas",
  corvo_galhos: "corvos_vinhas",
  coroa_corvos: "corvos_vinhas_2",
  coroa_vitoriana: "coroa_rosas_turquesa",
  coroa_espinhos: "rosas_espinhos",
  rosas_filigrana_branca: "pergaminho_rosas_vintage",
  taro_astral: "taro_louco_celestial",
  floral_art_nouveau: "art_nouveau",
};

export function resolverMolduraOverlayLanding(molduraId = "nenhuma", actor = null) {
  let id = _ALIAS_OVERLAY_LEGADO[molduraId] || molduraId;
  if (id === "herdar_ficha" || id === "da_ficha") {
    const molduraAtor = obterMolduraDoAtor(actor);
    id = molduraAtor?.id || "baralho_t20";
  }
  const m = MOLDURAS_OVERLAY_CARTA_T20.find((x) => x.id === id);
  return m?.path || "";
}

export function resolverConfigCartaAtor(pj, configGlobal = {}, configPorAtor = {}) {
  const aid = pj?.id || pj?._id || "";
  const flagAtor = pj?.flags?.[MODULE_ID]?.landingCardConfig || {};
  const override = (aid && configPorAtor?.[aid]) || {};
  const cartaEstilo = override.cartaEstilo ?? flagAtor.cartaEstilo ?? configGlobal.cartaEstilo ?? "baralho_t20";
  const cartaImgCustom = override.cartaImgCustom ?? flagAtor.cartaImgCustom ?? configGlobal.cartaImgCustom ?? "";
  const formatoRaw = override.formatoCarta ?? flagAtor.formatoCarta ?? configGlobal.formatoCarta;
  const formatoCarta = formatoRaw || (cartaEstilo === "custom" ? "full_art" : "padrao");
  const molduraOverlay = override.molduraOverlay ?? flagAtor.molduraOverlay ?? configGlobal.molduraOverlay ?? (formatoCarta === "full_art" ? "herdar_ficha" : "nenhuma");
  return {
    formatoCarta,
    cartaEstilo,
    cartaImgCustom,
    molduraOverlay,
    ocultarToken: Boolean(override.ocultarToken ?? flagAtor.ocultarToken ?? configGlobal.ocultarToken ?? (formatoCarta !== "padrao")),
    ajusteRetrato: override.ajusteRetrato ?? flagAtor.ajusteRetrato ?? configGlobal.ajusteRetrato ?? "medalhao",
  };
}

const _CAMPOS_MOLDURA_SYNC = ["molduraEstilo", "molduraCarta", "skinFicha"];

/**
 * Verifica de forma pura se uma atualização de ator (`changes` do hook `updateActor`)
 * deve disparar a sincronização dinâmica da moldura da carta daquele personagem no Carrossel
 * da Landing Page (quando o Carrossel estiver em modo `"herdar_ficha"`).
 *
 * @param {Record<string, any> | null} configLanding
 * @param {string} actorId
 * @param {Record<string, any> | null} changes
 * @returns {boolean}
 */
export function deveSincronizarMolduraCarrossel(configLanding, actorId, changes) {
  if (!configLanding || typeof configLanding !== "object" || !actorId || !changes || typeof changes !== "object") {
    return false;
  }
  if (
    configLanding.filtrarPjsAtivo &&
    Array.isArray(configLanding.pjsSelecionadosIds) &&
    configLanding.pjsSelecionadosIds.length > 0 &&
    !configLanding.pjsSelecionadosIds.includes(actorId)
  ) {
    return false;
  }
  const override = configLanding.configCartasPorAtor?.[actorId]?.molduraOverlay;
  const modoRaw = override ?? configLanding.molduraOverlayCarta ?? configLanding.molduraOverlay ?? "";
  const modo = _ALIAS_OVERLAY_LEGADO[modoRaw] || modoRaw;
  if (modo !== "herdar_ficha") return false;

  const flagsMod = changes?.flags?.[MODULE_ID] || {};
  return _CAMPOS_MOLDURA_SYNC.some((campo) => {
    if (Object.prototype.hasOwnProperty.call(flagsMod, campo)) return true;
    if (Object.prototype.hasOwnProperty.call(flagsMod, `-=${campo}`)) return true;
    if (Object.prototype.hasOwnProperty.call(changes, `flags.${MODULE_ID}.${campo}`)) return true;
    if (Object.prototype.hasOwnProperty.call(changes, `flags.${MODULE_ID}.-=${campo}`)) return true;
    return false;
  });
}

export function converterParaRomano(num) {
  let n = Math.max(1, Math.floor(Number(num || 1)));
  const pares = [
    [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"],
    [100, "C"], [90, "XC"], [50, "L"], [40, "XL"],
    [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
  ];
  let out = "";
  for (const [v, s] of pares) {
    while (n >= v) {
      out += s;
      n -= v;
    }
  }
  return out;
}

export function resolverTemplateCartaLanding(cartaEstilo = "baralho_t20", { destaque = true, cartaImgCustom = "" } = {}) {
  if (cartaEstilo === "custom" && cartaImgCustom) {
    return String(cartaImgCustom).replace(/^\//, "");
  }
  const modelo = MODELOS_CARTAS_LANDING_T20.find((m) => m.id === cartaEstilo) || MODELOS_CARTAS_LANDING_T20[0];
  const arquivo = destaque ? (modelo.center || "card_template_t20_side.svg") : (modelo.side || "card_template_t20_side.svg");
  return `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/${arquivo}`;
}

export const PERFIS_LANDING_PAGE_T20 = {
  home_tormenta_desktop: {
    id: "home_tormenta_desktop",
    nome: "Home / Menu — Fundo Tormenta Desktop",
    categoria: "home",
    descricao: "Landing Page widescreen (16:9) com FundoDeTela-Tormenta-Desktop, carrossel de cartas no mapa e menu rápido.",
    background: `modules/${MODULE_ID}/img/FundoDeTela-Tormenta-Desktop.webp`,
    width: 1920,
    height: 1080,
    grid: 100,
  },
  base_interativa: {
    id: "base_interativa",
    nome: "Base / Domínio Interativo (Construir no Mapa)",
    categoria: "base",
    descricao: "Construa cômodos e mobílias diretamente no mapa ativo (Tile de planta + Paredes com Porta + Luz) vinculados à Base.",
    background: "",
    usarCenaAtiva: true,
    width: 2000,
    height: 3158,
    grid: 50,
  },
};

export const BOTOES_MENU_LANDING_T20 = [
  { id: "ficha", label: "Minha Ficha", icone: "fas fa-id-card", macro: "const a = game.user.character || canvas.tokens.controlled[0]?.actor || game.actors.find(x => x.type === 'character'); a?.sheet?.render(true);" },
  { id: "wizard", label: "Evoluir", icone: "fas fa-wand-magic-sparkles", macro: "ParasitaAleatorio.abrir(game.user.character || canvas.tokens.controlled[0]?.actor);" },
  { id: "calendario", label: "Calendário", icone: "fas fa-calendar-days", macro: "ParasitaAleatorio.calendario();" },
  { id: "loja", label: "Mercador / Loja", icone: "fas fa-store", macro: "const m = game.actors.find(a => a.flags?.['t20-extras']?.itemPileT20?.modo === 'mercador') || canvas.tokens.controlled[0]?.actor; ParasitaAleatorio.lojaOuPilha(m, game.user.character);" },
  { id: "bau", label: "Baú do Grupo", icone: "fas fa-box-open", macro: "const b = game.actors.find(a => a.flags?.['t20-extras']?.itemPileT20?.modo === 'pilha') || canvas.tokens.controlled[0]?.actor; ParasitaAleatorio.lojaOuPilha(b, game.user.character);" },
  { id: "campanha", label: "Campanha & Regras", icone: "fas fa-book-open", somenteGM: true, macro: "ParasitaAleatorio.campanha();" },
  { id: "skin", label: "Skin da Ficha", icone: "fas fa-palette", macro: "ParasitaAleatorio.skin(game.user.character || canvas.tokens.controlled[0]?.actor);" },
];

/**
 * Filtra os botões do menu rápido da Landing Page conforme permissão (GM vs Player).
 * Função pura para testes unitários.
 *
 * @param {Array<Record<string, any>>} [botoes=BOTOES_MENU_LANDING_T20]
 * @param {{ ehGM?: boolean }} [opcoes]
 * @returns {Array<Record<string, any>>}
 */
export function filtrarBotoesMenuLanding(botoes = BOTOES_MENU_LANDING_T20, { ehGM = false } = {}) {
  const lista = Array.isArray(botoes) ? botoes : [];
  if (ehGM) return [...lista];
  return lista.filter((b) => !b?.somenteGM);
}

export const CATALOGO_COMODOS_MAPA_T20 = [
  { id: "alojamento", nome: "Alojamento / Quartos", largura: 4, altura: 3, corPiso: "#3d2f24", corBorda: "#c99b42", luz: "#ffbe6b", custo: "500 T$" },
  { id: "biblioteca", nome: "Biblioteca / Arquivo", largura: 4, altura: 3, corPiso: "#263344", corBorda: "#66a3d9", luz: "#ffd78a", custo: "1.000 T$" },
  { id: "capela", nome: "Capela / Santuário", largura: 4, altura: 4, corPiso: "#3a3122", corBorda: "#e0b84c", luz: "#fff0b3", custo: "1.000 T$" },
  { id: "cozinha", nome: "Cozinha & Despensa", largura: 3, altura: 3, corPiso: "#402b22", corBorda: "#d97b3e", luz: "#ff9b42", custo: "500 T$" },
  { id: "enfermaria", nome: "Enfermaria", largura: 3, altura: 3, corPiso: "#23382e", corBorda: "#5cc48e", luz: "#d9ffe8", custo: "1.000 T$" },
  { id: "estabulo", nome: "Estábulo / Pátio", largura: 5, altura: 3, corPiso: "#3b3324", corBorda: "#a6854d", luz: "#ffbe6b", custo: "500 T$" },
  { id: "forja", nome: "Forja / Ferraria", largura: 4, altura: 3, corPiso: "#331c1a", corBorda: "#e05832", luz: "#ff6e26", custo: "1.500 T$" },
  { id: "laboratorio", nome: "Laboratório Alquímico", largura: 3, altura: 3, corPiso: "#22243d", corBorda: "#8f6ee8", luz: "#7ce6ff", custo: "1.500 T$" },
  { id: "oficina", nome: "Oficina de Engenhocas", largura: 4, altura: 3, corPiso: "#2e2c26", corBorda: "#c79a46", luz: "#ffd078", custo: "1.000 T$" },
  { id: "sala_guerra", nome: "Sala de Guerra / Estratégia", largura: 4, altura: 4, corPiso: "#2b1d22", corBorda: "#cf4656", luz: "#ffcf8c", custo: "1.500 T$" },
  { id: "taverna", nome: "Taverna / Salão Comum", largura: 5, altura: 4, corPiso: "#3d2a1e", corBorda: "#d99c3b", luz: "#ffb347", custo: "1.000 T$" },
  { id: "torre_vigia", nome: "Torre de Vigia", largura: 3, altura: 3, corPiso: "#2c3138", corBorda: "#91a3b8", luz: "#ffd78a", custo: "2.000 T$" },
  { id: "tesouro", nome: "Câmara do Tesouro", largura: 3, altura: 3, corPiso: "#292218", corBorda: "#f0c243", luz: "#ffe27a", custo: "2.500 T$" },
  { id: "jardim", nome: "Jardim / Estufa Herbária", largura: 4, altura: 4, corPiso: "#1c3322", corBorda: "#52b86a", luz: "#d6ffba", custo: "800 T$" },
];

export const CATALOGO_MOBILIAS_MAPA_T20 = [
  { id: "mesa_guerra", nome: "Mesa Tática / Mapa", tamanhoGrid: 2, img: `/modules/${MODULE_ID}/parasita_aleatorio/assets/landing/base/mobilia_mesa_guerra.svg` },
  { id: "cama", nome: "Cama / Beliche", tamanhoGrid: 1, img: `/modules/${MODULE_ID}/parasita_aleatorio/assets/landing/base/mobilia_cama.svg` },
  { id: "bau", nome: "Baú do Grupo", tamanhoGrid: 1, img: `/modules/${MODULE_ID}/parasita_aleatorio/assets/landing/base/mobilia_bau.svg` },
  { id: "estante", nome: "Estante de Tomos", tamanhoGrid: 1, img: `/modules/${MODULE_ID}/parasita_aleatorio/assets/landing/base/mobilia_estante.svg` },
  { id: "forja_bigorna", nome: "Bigorna & Forja", tamanhoGrid: 2, img: `/modules/${MODULE_ID}/parasita_aleatorio/assets/landing/base/mobilia_forja_bigorna.svg` },
  { id: "altar", nome: "Altar Sagrado", tamanhoGrid: 1, img: `/modules/${MODULE_ID}/parasita_aleatorio/assets/landing/base/mobilia_altar.svg` },
  { id: "bancada_alquimia", nome: "Bancada Alquímica", tamanhoGrid: 2, img: `/modules/${MODULE_ID}/parasita_aleatorio/assets/landing/base/mobilia_bancada_alquimia.svg` },
  { id: "fogueira", nome: "Lareira / Braseiro", tamanhoGrid: 1, img: `/modules/${MODULE_ID}/parasita_aleatorio/assets/landing/base/mobilia_fogueira.svg` },
];

const _BOTAO_SVG_VALIDOS = new Set([
  "ficha",
  "wizard",
  "calendario",
  "loja",
  "bau",
  "campanha",
  "skin",
  "base_sheet",
  "carousel_prev",
  "carousel_next",
]);
const _COMODO_SVG_VALIDOS = new Set(CATALOGO_COMODOS_MAPA_T20.map((c) => c.id));

/** Retorna o caminho físico `.svg` no módulo (100% compatível com FilePathField do Foundry v14). */
export function gerarImagemBotaoTileSVG(label = "Botão", botaoId = "") {
  const id = String(botaoId || "").trim().toLowerCase();
  const key = _BOTAO_SVG_VALIDOS.has(id) ? id : "ficha";
  return `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/btn/btn_${key}.svg`;
}

/** Retorna o caminho físico `.svg` da planta do cômodo no módulo (compatível com Foundry v14). */
export function gerarPlantaComodoSVG(comodo) {
  const id = String(comodo?.id || "").trim().toLowerCase();
  const key = _COMODO_SVG_VALIDOS.has(id) ? id : "alojamento";
  return `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/base/comodo_${key}.svg`;
}

function _montarEstiloCartaSkin(actor) {
  const skin = obterSkinDoAtor(actor);
  const moldura = obterMolduraDoAtor(actor);
  const vars = {
    "--t20-skin-bg": skin.vars?.["--t20-skin-bg"] || "#f3ede0",
    "--t20-skin-surface": skin.vars?.["--t20-skin-surface"] || "#fbf7ee",
    "--t20-skin-accent": skin.vars?.["--t20-skin-accent"] || "#8c1d18",
    "--t20-skin-border": skin.vars?.["--t20-skin-border"] || "#a89068",
    "--t20-skin-text": skin.vars?.["--t20-skin-text"] || "#221913",
    "--t20-skin-muted": skin.vars?.["--t20-skin-muted"] || "#5c4b3c",
    ...(moldura.overlayUrl ? { "--t20-sheet-overlay-url": `url('${moldura.overlayUrl}')` } : {}),
  };
  return {
    skinId: skin.id,
    skinNome: skin.nome,
    molduraId: moldura.id,
    molduraTipo: moldura.tipo || "overlay",
    skinStyle: Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";"),
  };
}

/**
 * Monta os dados de Carta (estilo Baralho T20 combinando com a Skin da ficha de cada jogador).
 */
export function montarCartasJogadores(actors = []) {
  const lista = Array.isArray(actors) ? actors : (actors?.contents || []);
  return lista
    .filter((a) => a && a.type === "character")
    .map((a) => {
      const pv = a.system?.attributes?.pv || {};
      const pm = a.system?.attributes?.pm || {};
      const nivel = Number(a.system?.attributes?.nivel?.value ?? 1);
      const raca = a.system?.detalhes?.raca || "Aventureiro";
      const classes = (a.items?.contents || (Array.isArray(a.items) ? a.items : []))
        .filter((i) => i.type === "classe")
        .map((c) => `${c.name} ${c.system?.niveis ?? ""}`.trim())
        .join(" / ") || "Sem classe";
      const pvPct = Math.max(0, Math.min(100, Math.round((Number(pv.value ?? 0) / Math.max(1, Number(pv.max ?? 1))) * 100)));
      const pmPct = Math.max(0, Math.min(100, Math.round((Number(pm.value ?? 0) / Math.max(1, Number(pm.max ?? 1))) * 100)));
      const estilo = _montarEstiloCartaSkin(a);
      return {
        id: a.id || a._id || "",
        name: a.name || "Personagem",
        img: a.img || "icons/svg/mystery-man.svg",
        nivel,
        raca,
        classes,
        pvAtual: Number(pv.value ?? 0),
        pvMax: Number(pv.max ?? 0),
        pvPct,
        pmAtual: Number(pm.value ?? 0),
        pmMax: Number(pm.max ?? 0),
        pmPct,
        ...estilo,
      };
    });
}

/**
 * Cria ou reutiliza Macros reais no Foundry para que os Tiles MATT executem de verdade ao clicar.
 */
async function _garantirMacrosLandingPage(botoes) {
  const mapa = {};
  if (!globalThis.Macro?.create || !globalThis.game?.user?.isGM) return mapa;
  for (const btn of botoes) {
    const existente = (globalThis.game?.macros?.contents || []).find(
      (m) => m.flags?.[MODULE_ID]?.landingMacroId === btn.id
    );
    if (existente) {
      mapa[btn.id] = existente.uuid || existente.id;
      continue;
    }
    try {
      const criada = await globalThis.Macro.create({
        name: `Parasita LP — ${btn.label}`,
        type: "script",
        command: btn.macro,
        img: `modules/${MODULE_ID}/parasita_aleatorio/assets/parasita_icon_sm.webp`,
        ownership: { default: 2 },
        flags: { [MODULE_ID]: { landingMacroId: btn.id } },
      });
      if (criada) mapa[btn.id] = criada.uuid || criada.id;
    } catch {
      // ignora em modo teste
    }
  }
  return mapa;
}

/**
 * Calcula a caixa visível da arte da cena (respeitando padding do Foundry VTT).
 */
export function obterAreaVisivelCena(scene, fallbackW = 1920, fallbackH = 1080) {
  const dims = scene?.dimensions;
  if (dims && Number(dims.sceneWidth) > 0 && Number(dims.sceneHeight) > 0) {
    return {
      offsetX: Number(dims.sceneX || 0),
      offsetY: Number(dims.sceneY || 0),
      width: Number(dims.sceneWidth),
      height: Number(dims.sceneHeight),
    };
  }
  const width = Number(scene?.width || fallbackW);
  const height = Number(scene?.height || fallbackH);
  const pad = Number(scene?.padding || 0);
  const grid = Number(scene?.grid?.size || 100);
  const offsetX = pad > 0 ? Math.ceil((width * pad) / grid) * grid : 0;
  const offsetY = pad > 0 ? Math.ceil((height * pad) / grid) * grid : 0;
  return { offsetX, offsetY, width, height };
}

/**
 * Gera especificações de Tiles pré-configurados para Monk's Active Tile Triggers (MATT)
 * e clique nativo no canvas, centralizados na área visível da cena (respeitando padding).
 */
export function gerarSpecTilesMATT(
  perfilId = "home_tormenta_desktop",
  { width = null, height = null, offsetX = 0, offsetY = 0, macroIds = {} } = {}
) {
  const perfil = PERFIS_LANDING_PAGE_T20[perfilId] || PERFIS_LANDING_PAGE_T20.home_tormenta_desktop;
  const w = Number(width || perfil.width || 1920);
  const h = Number(height || perfil.height || 1080);
  const ox = Number(offsetX || 0);
  const oy = Number(offsetY || 0);

  const botoes = perfil.categoria === "base"
    ? [
        { id: "base_sheet", label: "Ficha da Base", macro: "ParasitaAleatorio.landingPage('base_interativa');" },
        ...BOTOES_MENU_LANDING_T20.slice(0, 4),
      ]
    : BOTOES_MENU_LANDING_T20;

  // Centralizado na arte respeitando margem segura (20% horizontal total: 10% esquerda + 10% direita, e >= 20px do rodapé)
  const margemLateral = Math.max(20, Math.round(w * 0.10));
  const areaUtilW = Math.max(320, w - margemLateral * 2);
  const gap = Math.max(14, Math.round(Math.min(24, areaUtilW * 0.014)));
  const tileW = Math.round((areaUtilW - gap * (botoes.length - 1)) / botoes.length);
  const tileH = Math.round(Math.min(h * 0.075, Math.max(40, tileW * 0.34)));
  const totalW = botoes.length * tileW + (botoes.length - 1) * gap;
  const startX = Math.round(ox + (w - totalW) / 2);
  const posY = Math.round(oy + h - tileH - Math.max(20, Math.round(h * 0.045)));

  return botoes.map((btn, idx) => ({
    texture: { src: gerarImagemBotaoTileSVG(btn.label, btn.id), anchorX: 0, anchorY: 0 },
    x: startX + idx * (tileW + gap),
    y: posY,
    width: tileW,
    height: tileH,
    sort: 30,
    alpha: 0.98,
    flags: {
      [MODULE_ID]: {
        landingPageTile: true,
        perfilId: perfil.id,
        botaoId: btn.id,
        label: btn.label,
      },
      "monks-active-tiles": {
        active: true,
        restriction: "all",
        controlled: "all",
        trigger: "click",
        allowpaused: true,
        usealpha: false,
        pointer: true,
        actions: [
          {
            id: `parasita_${btn.id}`,
            action: "runmacro",
            data: {
              macroid: macroIds[btn.id] || "",
              args: "",
              runasgm: "player",
              script: btn.macro,
            },
          },
        ],
      },
    },
  }));
}

/**
 * Monta os dados de criação de uma nova Cena de Landing Page no Foundry VTT v14
 * usando `levels` + `initialLevel` nativos do v14 para evitar travamento em 99%.
 */
export function montarSpecCenaLandingPage(perfilId = "home_tormenta_desktop", { backgroundCustom = "" } = {}) {
  const perfil = PERFIS_LANDING_PAGE_T20[perfilId] || PERFIS_LANDING_PAGE_T20.home_tormenta_desktop;
  const bg = String(backgroundCustom || perfil.background || "").replace(/^\//, "");
  const levelId = "defaultLevel0000";
  return {
    name: `Landing Page — ${perfil.nome}`,
    width: perfil.width,
    height: perfil.height,
    grid: { type: 1, size: perfil.grid || 100, alpha: 0 },
    padding: 0,
    tokenVision: false,
    fog: { exploration: false },
    initialLevel: levelId,
    levels: [
      {
        _id: levelId,
        name: perfil.nome,
        background: { src: bg },
      },
    ],
    flags: {
      [MODULE_ID]: {
        landingPage: true,
        perfilId: perfil.id,
        carouselOffset: 0,
      },
    },
  };
}

/**
 * Monta a especificação completa de construção de um Cômodo no Mapa (Tile + 4 Paredes com Porta + Luz Ambiente).
 * Suporta rotação de 0° (porta Sul), 90° (porta Oeste), 180° (porta Norte) e 270° (porta Leste),
 * invertendo largura e altura automaticamente em 90°/270°.
 */
export function montarSpecComodoNoMapa(scene, comodo, { x = null, y = null, comParedes = true, comLuz = true, rotacao = 0, buildId = null } = {}) {
  const grid = Number(scene?.grid?.size || 50);
  const rot = ((Math.round(Number(rotacao || 0) / 90) * 90) % 360 + 360) % 360;
  const baseL = Math.max(2, Number(comodo?.largura || 3));
  const baseA = Math.max(2, Number(comodo?.altura || 3));
  const largQ = rot === 90 || rot === 270 ? baseA : baseL;
  const altQ = rot === 90 || rot === 270 ? baseL : baseA;
  const w = largQ * grid;
  const h = altQ * grid;

  const rawX = x ?? Math.round(((scene?.width || 2000) - w) / 2);
  const rawY = y ?? Math.round(((scene?.height || 2000) - h) / 2);
  const ox = Math.round(rawX / grid) * grid;
  const oy = Math.round(rawY / grid) * grid;
  const id = buildId || `comodo_${comodo?.id || "sala"}_${Date.now()}`;

  const flagBase = {
    [MODULE_ID]: {
      comodoConstruido: true,
      comodoBuildId: id,
      comodoId: comodo?.id || "custom",
      comodoNome: comodo?.nome || "Cômodo",
      rotacao: rot,
    },
  };

  const tile = {
    texture: { src: String(comodo?.img || gerarPlantaComodoSVG(comodo)).replace(/^\//, ""), anchorX: 0, anchorY: 0 },
    x: ox,
    y: oy,
    width: w,
    height: h,
    alpha: comodo?.img ? 1 : 0.94,
    flags: flagBase,
  };

  // Paredes perimetrais com porta posicionada conforme a rotação (0=Sul, 90=Oeste, 180=Norte, 270=Leste)
  const buildWalls = () => {
    const seg = (x1, y1, x2, y2, isDoor = false) => ({
      c: [x1, y1, x2, y2],
      move: 20,
      sense: 20,
      door: isDoor ? 1 : 0,
      ...(isDoor ? { ds: 0 } : {}),
      flags: flagBase,
    });
    const px = ox + Math.floor(largQ / 2) * grid;
    const py = oy + Math.floor(altQ / 2) * grid;
    const arr = [];
    // Norte (topo)
    if (rot === 180) {
      if (px > ox) arr.push(seg(ox, oy, px, oy));
      arr.push(seg(px, oy, px + grid, oy, true));
      if (px + grid < ox + w) arr.push(seg(px + grid, oy, ox + w, oy));
    } else arr.push(seg(ox, oy, ox + w, oy));
    // Leste (direita)
    if (rot === 270) {
      if (py > oy) arr.push(seg(ox + w, oy, ox + w, py));
      arr.push(seg(ox + w, py, ox + w, py + grid, true));
      if (py + grid < oy + h) arr.push(seg(ox + w, py + grid, ox + w, oy + h));
    } else arr.push(seg(ox + w, oy, ox + w, oy + h));
    // Sul (baixo)
    if (rot === 0) {
      if (px > ox) arr.push(seg(ox, oy + h, px, oy + h));
      arr.push(seg(px, oy + h, px + grid, oy + h, true));
      if (px + grid < ox + w) arr.push(seg(px + grid, oy + h, ox + w, oy + h));
    } else arr.push(seg(ox + w, oy + h, ox, oy + h));
    // Oeste (esquerda)
    if (rot === 90) {
      if (py > oy) arr.push(seg(ox, oy, ox, py));
      arr.push(seg(ox, py, ox, py + grid, true));
      if (py + grid < oy + h) arr.push(seg(ox, py + grid, ox, oy + h));
    } else arr.push(seg(ox, oy + h, ox, oy));
    return arr;
  };
  const walls = comParedes ? buildWalls() : [];

  const light = comLuz
    ? {
        x: ox + Math.round(w / 2),
        y: oy + Math.round(h / 2),
        config: {
          dim: Math.max(4, Math.max(largQ, altQ) * 1.5),
          bright: Math.max(2, Math.min(largQ, altQ) * 0.9),
          color: comodo?.luz || "#ffbe6b",
          alpha: 0.35,
          animation: { type: "torch", speed: 3, intensity: 3 },
        },
        flags: flagBase,
      }
    : null;

  return { buildId: id, tile, walls, light };
}

/**
 * Constrói um Cômodo (Tile + Paredes com Porta + Luz) na cena da Base (com relay via Socket GM).
 */
export async function construirComodoNaCenaBase(scene, comodo, opcoes = {}) {
  if (!scene || !comodo) return null;
  const spec = montarSpecComodoNoMapa(scene, comodo, opcoes);

  if (globalThis.game?.user?.isGM && typeof scene.createEmbeddedDocuments === "function") {
    try {
      await scene.createEmbeddedDocuments("Tile", [spec.tile]);
      if (spec.walls.length) await scene.createEmbeddedDocuments("Wall", spec.walls);
      if (spec.light) await scene.createEmbeddedDocuments("AmbientLight", [spec.light]);
      return spec;
    } catch (err) {
      // Rollback seguro: impede paredes/luzes órfãs se qualquer etapa falhar
      await demolirComodoNaCenaBase(scene, spec.buildId).catch(() => {});
      throw err;
    }
  }
  await emitirAcaoParasitaSocket("construirComodoBase", { sceneId: scene.id, spec });
  return spec;
}

/**
 * Remove (demole) um Cômodo construído (Tile + Paredes + Luz vinculados pelo `comodoBuildId`).
 */
export async function demolirComodoNaCenaBase(scene, comodoBuildId) {
  if (!scene || !comodoBuildId) return false;
  if (globalThis.game?.user?.isGM && typeof scene.deleteEmbeddedDocuments === "function") {
    const byId = (col) =>
      (col?.contents || col || [])
        .filter((d) => d.flags?.[MODULE_ID]?.comodoBuildId === comodoBuildId)
        .map((d) => d.id);
    const tIds = byId(scene.tiles);
    const wIds = byId(scene.walls);
    const lIds = byId(scene.lights);
    if (tIds.length) await scene.deleteEmbeddedDocuments("Tile", tIds);
    if (wIds.length) await scene.deleteEmbeddedDocuments("Wall", wIds);
    if (lIds.length) await scene.deleteEmbeddedDocuments("AmbientLight", lIds);
    return true;
  }
  await emitirAcaoParasitaSocket("demolirComodoBase", { sceneId: scene.id, comodoBuildId });
  return true;
}

/**
 * Posiciona uma Mobília ou Cômodo da ficha de Base como Tile no mapa da Base (compatibilidade + socket GM).
 */
export async function posicionarMobiliaNaCenaBase(scene, itemObj, { x = null, y = null, tamanhoGrid = 2 } = {}) {
  if (!scene || !itemObj) return null;
  const grid = Number(scene.grid?.size || 100);
  const px = Number(x ?? Math.round((scene.width || 2000) / 2));
  const py = Number(y ?? Math.round((scene.height || 2000) / 2));
  const dim = Math.max(grid, grid * Math.max(1, Number(tamanhoGrid || 2)));

  const tileData = {
    texture: { src: String(itemObj.img || "icons/svg/house.svg").replace(/^\//, ""), anchorX: 0, anchorY: 0 },
    x: px,
    y: py,
    width: dim,
    height: dim,
    flags: {
      [MODULE_ID]: {
        mobiliaBase: true,
        mobiliaBuildId: `mob_${itemObj.id || "item"}_${Date.now()}`,
        itemName: itemObj.name,
        itemType: itemObj.type || "mobilia",
      },
    },
  };

  if (globalThis.game?.user?.isGM && typeof scene.createEmbeddedDocuments === "function") {
    return await scene.createEmbeddedDocuments("Tile", [tileData]);
  }
  await emitirAcaoParasitaSocket("posicionarMobiliaBase", { sceneId: scene.id, tileData });
  return [tileData];
}

/**
 * Retorna as coordenadas exatas da janela de arte interna (em proporção do viewBox 320×460)
 * para cada modelo de carta SVG, garantindo que `preencher` (100%) e `medalhao` (1:1)
 * respeitem rigorosamente as bordas/arcos/corvos de cada template, tanto no Mapa quanto no Preview.
 */
export function obterCaixaArteModeloCarta(cartaEstilo = "baralho_t20", ajusteRetrato = "medalhao") {
  const modoPreencher = ajusteRetrato === "preencher";
  const box = modoPreencher
    ? { x: 28, y: 46, w: 264, h: 270, radius: "14px", maskShape: "roundedRect" }
    : { x: 34, y: 52, w: 252, h: 252, radius: "12px", maskShape: "roundedRect" };
  const rx = box.x / 320;
  const ry = box.y / 460;
  const rw = box.w / 320;
  const rh = box.h / 460;
  const fit = modoPreencher ? "cover" : "contain";
  const pct = (n) => `${(n * 100).toFixed(2)}%`;
  const maskShape = box.maskShape || "roundedRect";
  return {
    rx,
    ry,
    rw,
    rh,
    fit,
    radius: box.radius,
    maskShape,
    cssStyle: `position:absolute;left:${pct(rx)};top:${pct(ry)};width:${pct(rw)};height:${pct(rh)};object-fit:${fit};border-radius:${box.radius};pointer-events:none;`,
  };
}

/**
 * Gera Tiles clicáveis de Carrossel de Cartas dos Jogadores diretamente no MAPA da Landing Page:
 * suporta estilo de carta unificado (`baralho_t20`, `rubi_dourado` ou `custom`) e modo de retrato
 * (`medalhao` 1:1 centralizado ou `preencher` 100% da janela de arte da carta).
 */
function _calcularGeometriaCarrossel({
  qtdTotal,
  width = 1920,
  height = 1080,
  offsetX = 0,
  offsetY = 0,
  exibirBotoesRodape = false,
}) {
  const maxVisiveis = Math.min(5, qtdTotal);
  const w = Number(width || 1920);
  const h = Number(height || 1080);
  const ox = Number(offsetX || 0);
  const oy = Number(offsetY || 0);

  // Margem de 7% em ambos os lados (86% de largura útil central) para cards grandes (~80% do olho central)
  const margemLateral = Math.round(w * 0.07);
  const faixaUtilW = Math.max(320, w - margemLateral * 2);
  const mostrarSetas = qtdTotal > 1;

  const centroIdx = Math.floor(maxVisiveis / 2);
  const escalas = Array.from({ length: maxVisiveis }, (_, slot) => {
    const dist = Math.abs(slot - centroIdx);
    if (maxVisiveis === 5) return dist === 0 ? 1.14 : dist === 1 ? 0.96 : 0.85;
    if (maxVisiveis === 3) return dist === 0 ? 1.14 : 0.94;
    return 1;
  });
  const somaEscalas = escalas.reduce((a, b) => a + b, 0);
  const fatorGap = 0.055;
  const fatorSeta = mostrarSetas ? 0.18 : 0;
  const qtdGaps = (maxVisiveis - 1) + (mostrarSetas ? 2 : 0);
  const cardWPorLargura = faixaUtilW / (somaEscalas + qtdGaps * fatorGap + 2 * fatorSeta);
  const cardWPorAltura = (h * 0.56) * 0.70;
  const cardW = Math.max(72, Math.floor(Math.min(cardWPorLargura, cardWPorAltura)));
  const cardH = Math.round(cardW / 0.70);
  const gap = Math.max(10, Math.round(cardW * fatorGap));
  const arrowW = mostrarSetas ? Math.max(32, Math.round(cardW * fatorSeta)) : 0;
  const arrowH = Math.round(arrowW * 1.65);

  const slotDims = escalas.map((escala, slot) => ({
    destaque: maxVisiveis >= 3 && Math.abs(slot - centroIdx) === 0,
    cw: Math.round(cardW * escala),
    ch: Math.round(cardH * escala),
  }));
  const maxCardH = Math.max(...slotDims.map((d) => d.ch));
  const cardsTotalW = slotDims.reduce((acc, d) => acc + d.cw, 0) + gap * (maxVisiveis - 1);
  const blocoTotalW = cardsTotalW + (mostrarSetas ? 2 * (arrowW + gap) : 0);
  const startBlocoX = Math.round(ox + (w - blocoTotalW) / 2);
  const startCardsX = startBlocoX + (mostrarSetas ? arrowW + gap : 0);
  const faixaUtilH = exibirBotoesRodape ? h * 0.86 : h;
  const baseCenterY = Math.round(oy + Math.max(16, (faixaUtilH - maxCardH) / 2));

  return {
    maxVisiveis,
    mostrarSetas,
    gap,
    arrowW,
    arrowH,
    slotDims,
    maxCardH,
    cardsTotalW,
    startBlocoX,
    startCardsX,
    baseCenterY,
  };
}

export function gerarSpecTilesCartasNoMapa(
  actors = [],
  {
    width = 1920,
    height = 1080,
    offsetX = 0,
    offsetY = 0,
    indiceInicial = 0,
    formatoCarta = "",
    cartaEstilo = "baralho_t20",
    cartaImgCustom = "",
    molduraOverlay = "nenhuma",
    ocultarToken = false,
    ajusteRetrato = "medalhao",
    configPorAtor = {},
    actorIdsFiltro = null,
    exibirBotoesRodape = false,
  } = {}
) {
  const configGlobal = { formatoCarta: formatoCarta || undefined, cartaEstilo, cartaImgCustom, molduraOverlay, ocultarToken, ajusteRetrato };
  const filtroSet = Array.isArray(actorIdsFiltro) && actorIdsFiltro.length ? new Set(actorIdsFiltro) : null;
  const pjs = (Array.isArray(actors) ? actors : (actors?.contents || []))
    .filter((a) => a && a.type === "character" && a.img && !String(a.img).startsWith("data:"))
    .filter((a) => !filtroSet || filtroSet.has(a.id || a._id));
  if (!pjs.length) return [];

  const {
    maxVisiveis,
    mostrarSetas,
    gap,
    arrowW,
    arrowH,
    slotDims,
    maxCardH,
    cardsTotalW,
    startBlocoX,
    startCardsX,
    baseCenterY,
  } = _calcularGeometriaCarrossel({
    qtdTotal: pjs.length,
    width,
    height,
    offsetX,
    offsetY,
    exibirBotoesRodape,
  });

  const tiles = [];

  if (mostrarSetas) {
    tiles.push({
      texture: { src: gerarImagemBotaoTileSVG("Anterior", "carousel_prev"), anchorX: 0, anchorY: 0 },
      x: startBlocoX,
      y: Math.round(baseCenterY + (maxCardH - arrowH) / 2),
      width: arrowW,
      height: arrowH,
      sort: 25,
      alpha: 0.95,
      flags: {
        [MODULE_ID]: {
          landingPageTile: true,
          botaoId: "carousel_prev",
          label: "Carta Anterior",
        },
      },
    });
  }

  let cursorX = startCardsX;
  for (let slot = 0; slot < maxVisiveis; slot++) {
    const idx = ((indiceInicial + slot) % pjs.length + pjs.length) % pjs.length;
    const pj = pjs[idx];
    const { destaque, cw, ch } = slotDims[slot];
    const cx = cursorX;
    const cy = Math.round(baseCenterY + (maxCardH - ch) / 2);
    cursorX += cw + gap;

    const cfg = resolverConfigCartaAtor(pj, configGlobal, configPorAtor);
    const arteAtor = String(cfg.cartaImgCustom || pj.img || "").replace(/^\//, "");
    const ehFullOuExt = cfg.formatoCarta === "full_art" || cfg.formatoCarta === "extended";
    // 1) Camada de fundo: Full Art / Extended usa a arte do personagem em 100%; Padrão usa o template do modelo
    const templateSrc = ehFullOuExt
      ? arteAtor
      : resolverTemplateCartaLanding(cfg.cartaEstilo, { destaque, cartaImgCustom: cfg.cartaImgCustom });
    tiles.push({
      texture: { src: templateSrc, anchorX: 0, anchorY: 0 },
      x: cx,
      y: cy,
      width: cw,
      height: ch,
      sort: destaque ? 12 : 10,
      alpha: destaque ? 0.98 : 0.92,
      flags: {
        [MODULE_ID]: {
          landingPageTile: true,
          landingPageCardFrameSlot: slot,
          landingPageCardActorId: pj.id,
          label: pj.name,
        },
      },
    });

    // 2) Camada frontal: Retrato/Token (omitido quando ocultarToken=true ou Full Art/Extended)
    if (!cfg.ocultarToken && !ehFullOuExt) {
      const caixa = obterCaixaArteModeloCarta(cfg.cartaEstilo, cfg.ajusteRetrato);
      const modoPreencher = cfg.ajusteRetrato === "preencher";
      const pw = Math.round(cw * caixa.rw);
      const ph = modoPreencher ? Math.round(ch * caixa.rh) : pw;
      const px = Math.round(cx + cw * caixa.rx);
      const py = modoPreencher
        ? Math.round(cy + ch * caixa.ry)
        : Math.round(cy + ch * (caixa.ry + caixa.rh / 2) - ph / 2);
      tiles.push({
        texture: { src: arteAtor, anchorX: 0, anchorY: 0, fit: caixa.fit },
        x: px,
        y: py,
        width: pw,
        height: ph,
        sort: destaque ? 22 : 20,
        alpha: 1,
        flags: {
          [MODULE_ID]: {
            landingPageTile: true,
            landingPageCardSlot: slot,
            landingPageCardActorId: pj.id,
            landingPageMaskShape: caixa.maskShape || (caixa.radius === "50%" ? "circle" : "roundedRect"),
            label: pj.name,
          },
        },
      });
    }

    // 3) Camada opcional: Moldura SVG transparente (omitida apenas no modo Extended/Borderless)
    const overlaySrc = cfg.formatoCarta === "extended" ? "" : resolverMolduraOverlayLanding(cfg.molduraOverlay, pj);
    if (overlaySrc) {
      tiles.push({
        texture: { src: overlaySrc, anchorX: 0, anchorY: 0 },
        x: cx,
        y: cy,
        width: cw,
        height: ch,
        sort: destaque ? 24 : 23,
        alpha: 1,
        flags: {
          [MODULE_ID]: {
            landingPageTile: true,
            landingPageCardOverlaySlot: slot,
            landingPageCardActorId: pj.id,
            label: pj.name,
          },
        },
      });
    }
  }

  if (mostrarSetas) {
    tiles.push({
      texture: { src: gerarImagemBotaoTileSVG("Próxima", "carousel_next"), anchorX: 0, anchorY: 0 },
      x: startCardsX + cardsTotalW + gap,
      y: Math.round(baseCenterY + (maxCardH - arrowH) / 2),
      width: arrowW,
      height: arrowH,
      sort: 25,
      alpha: 0.95,
      flags: {
        [MODULE_ID]: {
          landingPageTile: true,
          botaoId: "carousel_next",
          label: "Próxima Carta",
        },
      },
    });
  }

  return tiles;
}

function _resumoBannerAtor(pj) {
  const nome = String(pj?.name || "Personagem").slice(0, 22);
  const classes = (pj?.items?.contents || (Array.isArray(pj?.items) ? pj.items : []))
    .filter((i) => i.type === "classe")
    .map((c) => c.name)
    .join(" / ") || "Sem classe";
  return `${nome}\n${classes.slice(0, 22)}`;
}

/**
 * Gera Drawings de texto nativos do Foundry (nome + nível/classe no banner e numeral romano real I, II, III...
 * correspondente à posição da carta no baralho) alinhados 1:1 com cada carta gerada por gerarSpecTilesCartasNoMapa.
 */
export function gerarSpecRotulosCartasNoMapa(
  actors = [],
  {
    width = 1920,
    height = 1080,
    offsetX = 0,
    offsetY = 0,
    indiceInicial = 0,
    cartaEstilo = "baralho_t20",
    configPorAtor = {},
    actorIdsFiltro = null,
    exibirBotoesRodape = false,
  } = {}
) {
  const filtroSet = Array.isArray(actorIdsFiltro) && actorIdsFiltro.length ? new Set(actorIdsFiltro) : null;
  const pjs = (Array.isArray(actors) ? actors : (actors?.contents || []))
    .filter((a) => a && a.type === "character" && a.img && !String(a.img).startsWith("data:"))
    .filter((a) => !filtroSet || filtroSet.has(a.id || a._id));
  if (!pjs.length) return [];

  const {
    maxVisiveis,
    gap,
    slotDims,
    maxCardH,
    startCardsX,
    baseCenterY,
  } = _calcularGeometriaCarrossel({
    qtdTotal: pjs.length,
    width,
    height,
    offsetX,
    offsetY,
    exibirBotoesRodape,
  });

  const modelo = MODELOS_CARTAS_LANDING_T20.find((m) => m.id === cartaEstilo) || MODELOS_CARTAS_LANDING_T20[0];
  const corRomano = modelo.corRomano || "#f5e7c4";

  const drawings = [];
  let cursorX = startCardsX;
  for (let slot = 0; slot < maxVisiveis; slot++) {
    const idx = ((indiceInicial + slot) % pjs.length + pjs.length) % pjs.length;
    const pj = pjs[idx];
    const { cw, ch } = slotDims[slot];
    const cx = cursorX;
    const cy = Math.round(baseCenterY + (maxCardH - ch) / 2);
    cursorX += cw + gap;

    // Rótulo no banner: Nome + Nível/Classe
    const bw = Math.round(cw * 0.80);
    const bh = Math.round(ch * 0.13);
    drawings.push({
      x: Math.round(cx + (cw - bw) / 2),
      y: Math.round(cy + ch * 0.722),
      shape: { type: "r", width: bw, height: bh },
      fillType: 0,
      fillAlpha: 0,
      strokeWidth: 0,
      strokeAlpha: 0,
      text: _resumoBannerAtor(pj),
      fontFamily: "Georgia",
      fontSize: Math.max(12, Math.round(cw * 0.068)),
      textColor: "#f7e7c0",
      textAlpha: 1,
      locked: true,
      flags: {
        [MODULE_ID]: {
          landingPageLabel: true,
          landingPageCardLabelSlot: slot,
          landingPageCardActorId: pj.id,
        },
      },
    });

    // Rodapé da carta: Numeral romano real correspondente à posição no baralho (I, II, III, IV, V...)
    const cfgAtor = resolverConfigCartaAtor(pj, { cartaEstilo }, configPorAtor);
    const modeloAtor = MODELOS_CARTAS_LANDING_T20.find((m) => m.id === cfgAtor.cartaEstilo) || modelo;
    const corRomanoAtor = modeloAtor.corRomano || corRomano;
    const rw = Math.round(cw * 0.50);
    const rh = Math.round(ch * 0.08);
    drawings.push({
      x: Math.round(cx + (cw - rw) / 2),
      y: Math.round(cy + ch * 0.895),
      shape: { type: "r", width: rw, height: rh },
      fillType: 0,
      fillAlpha: 0,
      strokeWidth: 0,
      strokeAlpha: 0,
      text: converterParaRomano(idx + 1),
      fontFamily: "Georgia",
      fontSize: Math.max(11, Math.round(cw * 0.065)),
      textColor: corRomanoAtor,
      textAlpha: 0.95,
      locked: true,
      flags: {
        [MODULE_ID]: {
          landingPageLabel: true,
          landingPageCardRomanSlot: slot,
          landingPageCardActorId: pj.id,
        },
      },
    });
  }
  return drawings;
}

const _carrosselEmRotacao = new Set();

/**
 * Calcula de forma pura e atômica todas as operações de sincronização (updates, criações e remoções
 * de Tiles de fundo/retrato/moldura e Drawings de nome/romano) para rotacionar o carrossel da
 * Landing Page por `delta` posições, preservando o acoplamento total de cada personagem
 * (`actorId`, `nome`, `imagem`, `moldura`, `estilo`, `maskShape`, `numeroRomano`) ao trocar de slot.
 *
 * @param {any} scene - Cena ativa da Landing Page.
 * @param {Array<any>} actors - Lista de atores do mundo.
 * @param {number} [delta=1] - Deslocamento circular (`+1` avança, `-1` volta).
 * @param {Record<string, any> | null} [configSalva=null] - Configuração da Landing Page (opcional para testes).
 * @returns {{
 *   novoOffset: number,
 *   tileUpdates: Array<Record<string, any>>,
 *   tilesParaCriar: Array<Record<string, any>>,
 *   tilesParaDeletar: string[],
 *   drawingUpdates: Array<Record<string, any>>,
 *   drawingsParaCriar: Array<Record<string, any>>,
 *   drawingsParaDeletar: string[],
 * } | null}
 */
export function calcularRotacaoCarrosselNoMapa(scene, actors = [], delta = 1, configSalva = null) {
  if (!scene) return null;
  const filtroIds = scene.flags?.[MODULE_ID]?.carouselActorIds;
  const filtroSet = Array.isArray(filtroIds) && filtroIds.length ? new Set(filtroIds) : null;
  const pjs = (Array.isArray(actors) ? actors : (actors?.contents || []))
    .filter((a) => a && a.type === "character" && a.img && !String(a.img).startsWith("data:"))
    .filter((a) => !filtroSet || filtroSet.has(a.id || a._id));
  if (!pjs.length) return null;

  const tilesExistentes = scene.tiles?.contents || (Array.isArray(scene.tiles) ? scene.tiles : []);
  const drawingsExistentes = scene.drawings?.contents || (Array.isArray(scene.drawings) ? scene.drawings : []);

  const existentesFrame = new Map();
  const existentesCard = new Map();
  const existentesOverlay = new Map();
  for (const t of tilesExistentes) {
    const fl = t?.flags?.[MODULE_ID];
    if (!fl) continue;
    if (Number.isInteger(fl.landingPageCardFrameSlot)) existentesFrame.set(fl.landingPageCardFrameSlot, t);
    if (Number.isInteger(fl.landingPageCardSlot)) existentesCard.set(fl.landingPageCardSlot, t);
    if (Number.isInteger(fl.landingPageCardOverlaySlot)) existentesOverlay.set(fl.landingPageCardOverlaySlot, t);
  }
  if (!existentesFrame.size && !existentesCard.size && !existentesOverlay.size) return null;

  const existentesLabel = new Map();
  const existentesRoman = new Map();
  for (const d of drawingsExistentes) {
    const fl = d?.flags?.[MODULE_ID];
    if (!fl) continue;
    if (Number.isInteger(fl.landingPageCardLabelSlot)) existentesLabel.set(fl.landingPageCardLabelSlot, d);
    if (Number.isInteger(fl.landingPageCardRomanSlot)) existentesRoman.set(fl.landingPageCardRomanSlot, d);
  }

  const atual = Number(scene.flags?.[MODULE_ID]?.carouselOffset || 0);
  const novoOffset = ((atual + Number(delta || 1)) % pjs.length + pjs.length) % pjs.length;
  const area = obterAreaVisivelCena(scene, scene.width || 1920, scene.height || 1080);
  const cfg = configSalva || lerConfigLandingPage();

  const specsTiles = gerarSpecTilesCartasNoMapa(pjs, {
    ...area,
    indiceInicial: novoOffset,
    formatoCarta: cfg.formatoCartaGlobal,
    cartaEstilo: cfg.cartaEstiloMapa,
    cartaImgCustom: cfg.cartaImgCustom,
    molduraOverlay: cfg.molduraOverlayCarta,
    ocultarToken: cfg.ocultarTokenCarta,
    ajusteRetrato: cfg.ajusteRetratoCarta,
    configPorAtor: cfg.configCartasPorAtor || {},
    exibirBotoesRodape: Boolean(cfg.exibirBotoesRodape),
  });

  const specsDrawings = gerarSpecRotulosCartasNoMapa(pjs, {
    ...area,
    indiceInicial: novoOffset,
    cartaEstilo: cfg.cartaEstiloMapa,
    configPorAtor: cfg.configCartasPorAtor || {},
    exibirBotoesRodape: Boolean(cfg.exibirBotoesRodape),
  });

  const novosFrame = new Map();
  const novosCard = new Map();
  const novosOverlay = new Map();
  for (const spec of specsTiles) {
    const fl = spec?.flags?.[MODULE_ID];
    if (!fl) continue;
    if (Number.isInteger(fl.landingPageCardFrameSlot)) novosFrame.set(fl.landingPageCardFrameSlot, spec);
    else if (Number.isInteger(fl.landingPageCardSlot)) novosCard.set(fl.landingPageCardSlot, spec);
    else if (Number.isInteger(fl.landingPageCardOverlaySlot)) novosOverlay.set(fl.landingPageCardOverlaySlot, spec);
  }

  const novosLabel = new Map();
  const novosRoman = new Map();
  for (const spec of specsDrawings) {
    const fl = spec?.flags?.[MODULE_ID];
    if (!fl) continue;
    if (Number.isInteger(fl.landingPageCardLabelSlot)) novosLabel.set(fl.landingPageCardLabelSlot, spec);
    else if (Number.isInteger(fl.landingPageCardRomanSlot)) novosRoman.set(fl.landingPageCardRomanSlot, spec);
  }

  const tileUpdates = [];
  const tilesParaCriar = [];
  const tilesParaDeletar = [];

  const sincronizarCamadaTile = (mapaExistentes, mapaNovos) => {
    const todosSlots = new Set([...mapaExistentes.keys(), ...mapaNovos.keys()]);
    for (const slot of Array.from(todosSlots).sort((a, b) => a - b)) {
      const antigo = mapaExistentes.get(slot);
      const novo = mapaNovos.get(slot);
      if (novo && antigo) {
        const flNovo = novo.flags?.[MODULE_ID] || {};
        const upd = {
          _id: antigo.id || antigo._id,
          "texture.src": novo.texture?.src || "",
          x: novo.x,
          y: novo.y,
          width: novo.width,
          height: novo.height,
          sort: novo.sort,
          alpha: novo.alpha,
          [`flags.${MODULE_ID}.landingPageCardActorId`]: flNovo.landingPageCardActorId || "",
          [`flags.${MODULE_ID}.label`]: flNovo.label || "",
        };
        if (novo.texture?.fit !== undefined) {
          upd["texture.fit"] = novo.texture.fit;
        }
        if (flNovo.landingPageMaskShape) {
          upd[`flags.${MODULE_ID}.landingPageMaskShape`] = flNovo.landingPageMaskShape;
        } else if (antigo.flags?.[MODULE_ID]?.landingPageMaskShape) {
          upd[`flags.${MODULE_ID}.-=landingPageMaskShape`] = null;
        }
        tileUpdates.push(upd);
      } else if (novo && !antigo) {
        tilesParaCriar.push(novo);
      } else if (!novo && antigo) {
        const aid = antigo.id || antigo._id;
        if (aid) tilesParaDeletar.push(aid);
      }
    }
  };

  sincronizarCamadaTile(existentesFrame, novosFrame);
  sincronizarCamadaTile(existentesCard, novosCard);
  sincronizarCamadaTile(existentesOverlay, novosOverlay);

  const drawingUpdates = [];
  const drawingsParaCriar = [];
  const drawingsParaDeletar = [];

  const sincronizarCamadaDrawing = (mapaExistentes, mapaNovos) => {
    const todosSlots = new Set([...mapaExistentes.keys(), ...mapaNovos.keys()]);
    for (const slot of Array.from(todosSlots).sort((a, b) => a - b)) {
      const antigo = mapaExistentes.get(slot);
      const novo = mapaNovos.get(slot);
      if (novo && antigo) {
        const flNovo = novo.flags?.[MODULE_ID] || {};
        drawingUpdates.push({
          _id: antigo.id || antigo._id,
          text: novo.text,
          textColor: novo.textColor,
          [`flags.${MODULE_ID}.landingPageCardActorId`]: flNovo.landingPageCardActorId || "",
        });
      } else if (novo && !antigo) {
        drawingsParaCriar.push(novo);
      } else if (!novo && antigo) {
        const did = antigo.id || antigo._id;
        if (did) drawingsParaDeletar.push(did);
      }
    }
  };

  sincronizarCamadaDrawing(existentesLabel, novosLabel);
  sincronizarCamadaDrawing(existentesRoman, novosRoman);

  return {
    novoOffset,
    tileUpdates,
    tilesParaCriar,
    tilesParaDeletar,
    drawingUpdates,
    drawingsParaCriar,
    drawingsParaDeletar,
  };
}

export async function _girarCarrosselNoMapa(scene, delta = 1) {
  if (!scene) return;
  if (!globalThis.game?.user?.isGM) {
    await emitirAcaoParasitaSocket("girarCarrosselMapa", { sceneId: scene.id, delta });
    return;
  }

  const lockKey = scene.id || "_ativa";
  if (_carrosselEmRotacao.has(lockKey)) return;
  _carrosselEmRotacao.add(lockKey);

  try {
    const plano = calcularRotacaoCarrosselNoMapa(scene, globalThis.game?.actors?.contents || [], delta);
    if (!plano) return;

    await scene.setFlag?.(MODULE_ID, "carouselOffset", plano.novoOffset).catch(() => {});
    if (plano.tilesParaDeletar.length) {
      await scene.deleteEmbeddedDocuments("Tile", plano.tilesParaDeletar);
    }
    if (plano.tileUpdates.length) {
      await scene.updateEmbeddedDocuments("Tile", plano.tileUpdates);
    }
    if (plano.tilesParaCriar.length) {
      await scene.createEmbeddedDocuments("Tile", plano.tilesParaCriar);
    }
    if (plano.drawingsParaDeletar.length) {
      await scene.deleteEmbeddedDocuments("Drawing", plano.drawingsParaDeletar).catch(() => {});
    }
    if (plano.drawingUpdates.length) {
      await scene.updateEmbeddedDocuments("Drawing", plano.drawingUpdates).catch(() => {});
    }
    if (plano.drawingsParaCriar.length) {
      await scene.createEmbeddedDocuments("Drawing", plano.drawingsParaCriar).catch(() => {});
    }
    _reaplicarMascarasTilesLandingCena();
  } finally {
    _carrosselEmRotacao.delete(lockKey);
  }
}

async function _limparTilesLandingDaCena(scene) {
  if (!scene || !globalThis.game?.user?.isGM) return 0;
  // Remove tanto tiles com flag landingPageTile quanto eventuais cartas/botões fantasmas órfãos
  const antigos = (scene.tiles?.contents || [])
    .filter((t) => {
      if (t.flags?.[MODULE_ID]?.landingPageTile) return true;
      const src = String(t.texture?.src || "");
      return /assets\/landing\/(?:(?:moldura|base|btn)\/)?(?:card_template_|frame_overlay_|btn_)/i.test(src);
    })
    .map((t) => t.id);
  if (antigos.length) {
    await scene.deleteEmbeddedDocuments("Tile", antigos);
  }
  const rotulosAntigos = (scene.drawings?.contents || [])
    .filter((d) => d.flags?.[MODULE_ID]?.landingPageLabel)
    .map((d) => d.id);
  if (rotulosAntigos.length) {
    await scene.deleteEmbeddedDocuments("Drawing", rotulosAntigos).catch(() => {});
  }
  return antigos.length;
}

function _executarAcaoBotaoMapa(botaoId) {
  const api = globalThis.ParasitaAleatorio;
  if (!api) return;
  const atorAlvo =
    globalThis.game?.user?.character ||
    globalThis.canvas?.tokens?.controlled?.[0]?.actor ||
    (globalThis.game?.actors?.contents || []).find((a) => a.type === "character") ||
    null;

  if (botaoId === "ficha") {
    if (atorAlvo) atorAlvo.sheet?.render?.(true);
    else globalThis.ui?.notifications?.warn?.("Nenhum personagem de jogador encontrado.");
  } else if (botaoId === "base_sheet") {
    api.landingPage?.("base_interativa");
  } else if (botaoId === "wizard") {
    api.abrir?.(atorAlvo);
  } else if (botaoId === "calendario") {
    api.calendario?.();
  } else if (botaoId === "campanha") {
    if (!globalThis.game?.user?.isGM) {
      globalThis.ui?.notifications?.warn?.("Campanha & Regras é exclusivo do Mestre.");
      return;
    }
    api.campanha?.();
  } else if (botaoId === "skin") {
    api.skin?.(atorAlvo);
  } else if (botaoId === "loja") {
    const merc = (globalThis.game?.actors?.contents || []).find((a) => a.flags?.[MODULE_ID]?.itemPileT20?.modo === "mercador");
    api.lojaOuPilha?.(merc || globalThis.canvas?.tokens?.controlled?.[0]?.actor || atorAlvo, atorAlvo);
  } else if (botaoId === "bau") {
    const bau = (globalThis.game?.actors?.contents || []).find((a) => a.flags?.[MODULE_ID]?.itemPileT20?.modo === "pilha");
    api.lojaOuPilha?.(bau || globalThis.canvas?.tokens?.controlled?.[0]?.actor || atorAlvo, atorAlvo);
  }
}

let _canvasLandingRegistrado = false;
let _boardLandingDown = null;

function _obterCoordenadaCanvasDeEvento(ev) {
  const canvasObj = globalThis.canvas;
  if (!canvasObj) return null;
  if (typeof canvasObj.canvasCoordinatesFromClient === "function" && Number.isFinite(ev?.clientX) && Number.isFinite(ev?.clientY)) {
    return canvasObj.canvasCoordinatesFromClient({ x: ev.clientX, y: ev.clientY });
  }
  const stage = canvasObj.stage;
  if (stage?.toLocal && Number.isFinite(ev?.clientX) && Number.isFinite(ev?.clientY)) {
    const view = canvasObj.app?.canvas || canvasObj.app?.view || document.getElementById("board");
    const rect = view?.getBoundingClientRect?.();
    if (rect) {
      return stage.toLocal({ x: ev.clientX - rect.left, y: ev.clientY - rect.top });
    }
  }
  return ev?.data?.getLocalPosition?.(stage) || ev?.getLocalPosition?.(stage) || null;
}

/**
 * Resolve qual Tile clicável da Landing Page está sob a coordenada `(x, y)` do canvas
 * (priorizando maior `sort`, ou seja, a camada superior). Ignora tiles `hidden: true`
 * quando `ehGM === false`. Função pura para testes unitários.
 */
export function resolverTileLandingNaCoordenada(tiles = [], x = 0, y = 0, { ehGM = true } = {}) {
  const candidatos = (tiles || [])
    .filter((t) => {
      if (!t?.flags?.[MODULE_ID]?.landingPageTile) return false;
      if (!ehGM && t.hidden) return false;
      const tx = Number(t.x || 0);
      const ty = Number(t.y || 0);
      const tw = Number(t.width || 0);
      const th = Number(t.height || 0);
      return x >= tx && x <= tx + tw && y >= ty && y <= ty + th;
    })
    .sort((a, b) => Number(b.sort || 0) - Number(a.sort || 0));
  return candidatos[0] || null;
}

function _vincularListenersBoardLanding() {
  if (typeof document === "undefined") return;
  const board = globalThis.canvas?.app?.canvas || globalThis.canvas?.app?.view || document.getElementById("board");
  if (!board || board.dataset?.parasitaLandingBound === "1") return;
  board.dataset.parasitaLandingBound = "1";

  board.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return;
    _boardLandingDown = { x: ev.clientX, y: ev.clientY, t: Date.now() };
  });

  board.addEventListener("pointerup", (ev) => {
    if (ev.button !== 0 || !_boardLandingDown) return;
    const dx = Math.abs(ev.clientX - _boardLandingDown.x);
    const dy = Math.abs(ev.clientY - _boardLandingDown.y);
    const dt = Date.now() - _boardLandingDown.t;
    _boardLandingDown = null;
    // Ignora arrasto de câmera (pan) ou clique longo
    if (dx > 8 || dy > 8 || dt > 600) return;
    _onPointerUpLandingMap(ev);
  });
}

/**
 * Aplica máscara vetorial PixiJS v8 (círculo 1:1 para Medalhão ou retângulo arredondado para Preencher 100%)
 * diretamente na malha do Tile da carta no canvas do Foundry v14, garantindo que qualquer imagem (mesmo JPEG quadrado)
 * respeite rigorosamente o contorno interno do modelo de carta.
 */
export function limparMascaraTileLanding(tile) {
  if (!tile?._parasitaMask) return;
  try {
    const alvo = tile.mesh || tile;
    if (alvo?.mask === tile._parasitaMask) alvo.mask = null;
    tile._parasitaMask.parent?.removeChild?.(tile._parasitaMask);
    tile._parasitaMask.destroy?.();
  } catch {
    // Ignora erro ao limpar máscara anterior
  }
  tile._parasitaMask = null;
}

export function aplicarMascaraTileLanding(tile) {
  const shape = tile?.document?.flags?.[MODULE_ID]?.landingPageMaskShape;
  if (!shape) {
    limparMascaraTileLanding(tile);
    return false;
  }
  const alvo = tile.mesh || tile;
  const PIXI = globalThis.PIXI;
  if (!alvo || !PIXI?.Graphics) return false;

  const x = Number(tile.document?.x || 0);
  const y = Number(tile.document?.y || 0);
  const w = Number(tile.document?.width || 0);
  const h = Number(tile.document?.height || 0);
  if (w <= 0 || h <= 0) return false;

  limparMascaraTileLanding(tile);

  // Anexa a máscara no container pai (canvas.primary) em coordenadas 1:1 da cena!
  // Evita que tile.mesh.scale (width / texture.width) encolha a máscara para o canto superior esquerdo.
  const containerPai = alvo.parent || globalThis.canvas?.primary || tile;
  const usarCoordMundo = Boolean(alvo.parent || globalThis.canvas?.primary);
  const g = new PIXI.Graphics();
  if (usarCoordMundo) {
    if (g.position?.set) g.position.set(x, y);
    else {
      g.x = x;
      g.y = y;
    }
  }
  const r = Math.min(w, h) / 2;
  const rr = Math.max(6, Math.round(Math.min(w, h) * 0.05));

  if (typeof g.circle === "function" && typeof g.fill === "function") {
    // PixiJS v8 (Foundry v13 / v14)
    if (shape === "circle") {
      g.circle(w / 2, h / 2, r).fill(0xffffff);
    } else if (shape === "arch") {
      const arcoR = w / 2;
      g.moveTo(0, h).lineTo(0, arcoR).arc(arcoR, arcoR, arcoR, Math.PI, 0).lineTo(w, h).closePath().fill(0xffffff);
    } else {
      g.roundRect(0, 0, w, h, rr).fill(0xffffff);
    }
  } else if (typeof g.beginFill === "function") {
    // Fallback PixiJS v7 (Foundry v12)
    g.beginFill(0xffffff);
    if (shape === "circle") g.drawCircle(w / 2, h / 2, r);
    else g.drawRoundedRect(0, 0, w, h, rr);
    g.endFill();
  } else {
    return false;
  }

  containerPai.addChild?.(g);
  alvo.mask = g;
  tile._parasitaMask = g;
  return true;
}

function _reaplicarMascarasTilesLandingCena() {
  for (const tile of globalThis.canvas?.tiles?.placeables || []) {
    if (tile?.document?.flags?.[MODULE_ID]?.landingPageMaskShape) {
      aplicarMascaraTileLanding(tile);
    }
  }
}

function _registrarCliquesTilesLandingNoCanvas() {
  if (_canvasLandingRegistrado) return;
  _canvasLandingRegistrado = true;
  // Vincula imediatamente caso o canvas já esteja pronto quando Hooks.once("ready") executar!
  _vincularListenersBoardLanding();
  _reaplicarMascarasTilesLandingCena();
  if (typeof globalThis.Hooks?.on === "function") {
    globalThis.Hooks.on("canvasReady", () => {
      _vincularListenersBoardLanding();
      _reaplicarMascarasTilesLandingCena();
    });
    globalThis.Hooks.on("drawTile", (tile) => aplicarMascaraTileLanding(tile));
    globalThis.Hooks.on("refreshTile", (tile) => aplicarMascaraTileLanding(tile));
    globalThis.Hooks.on("destroyTile", (tile) => limparMascaraTileLanding(tile));
  }
}

/**
 * Processa o clique em uma coordenada `(x, y)` do mapa de Landing Page tanto para GM quanto para Players.
 * Exportada para testes unitários de interação Player → Socket → GM.
 */
export async function processarCliqueTileLanding(scene, tiles, pos, { ehGM = Boolean(globalThis.game?.user?.isGM) } = {}) {
  if (!scene || !pos) return null;
  const alvo = resolverTileLandingNaCoordenada(tiles, pos.x, pos.y, { ehGM });
  if (!alvo) return null;
  const flag = alvo.flags[MODULE_ID];
  if (flag.landingPageCardActorId) {
    const actor = globalThis.game?.actors?.get?.(flag.landingPageCardActorId);
    if (actor) actor.sheet?.render?.(true);
    return { acao: "abrirFicha", actorId: flag.landingPageCardActorId };
  }
  if (flag.botaoId === "carousel_prev") {
    await _girarCarrosselNoMapa(scene, -1);
    return { acao: "carousel_prev", delta: -1 };
  }
  if (flag.botaoId === "carousel_next") {
    await _girarCarrosselNoMapa(scene, 1);
    return { acao: "carousel_next", delta: 1 };
  }
  if (flag.botaoId) {
    _executarAcaoBotaoMapa(flag.botaoId);
    return { acao: flag.botaoId };
  }
  return null;
}

function _onPointerUpLandingMap(ev) {
  const scene = globalThis.canvas?.scene;
  if (!scene) return;
  const tiles = (scene.tiles?.contents || []).filter((t) => t.flags?.[MODULE_ID]?.landingPageTile);
  if (!tiles.length) return;
  const ehGM = Boolean(globalThis.game?.user?.isGM);
  // Permite que o GM edite/mova tiles livremente quando estiver na ferramenta de Tiles
  const ctrlAtivo = globalThis.ui?.controls?.control?.name || globalThis.ui?.controls?.activeControl || "";
  if (ehGM && ctrlAtivo === "tiles") return;

  const pos = _obterCoordenadaCanvasDeEvento(ev);
  if (!pos) return;
  processarCliqueTileLanding(scene, tiles, pos, { ehGM });
}

export async function sincronizarMolduraCartaAtorNaCena(scene, actor, configSalva = null) {
  if (!scene || !actor?.id || !globalThis.game?.user?.isGM) return false;
  const tiles = scene.tiles?.contents || (Array.isArray(scene.tiles) ? scene.tiles : []);
  const frameTile = tiles.find(
    (t) =>
      t?.flags?.[MODULE_ID]?.landingPageCardActorId === actor.id &&
      Number.isInteger(t?.flags?.[MODULE_ID]?.landingPageCardFrameSlot)
  );
  const overlayTile = tiles.find(
    (t) =>
      t?.flags?.[MODULE_ID]?.landingPageCardActorId === actor.id &&
      Number.isInteger(t?.flags?.[MODULE_ID]?.landingPageCardOverlaySlot)
  );
  if (!frameTile && !overlayTile) return false;

  const cfg = configSalva || lerConfigLandingPage();
  const cfgAtor = resolverConfigCartaAtor(
    actor,
    {
      formatoCarta: cfg.formatoCartaGlobal,
      cartaEstilo: cfg.cartaEstiloMapa,
      cartaImgCustom: cfg.cartaImgCustom,
      molduraOverlay: cfg.molduraOverlayCarta,
      ocultarToken: cfg.ocultarTokenCarta,
      ajusteRetrato: cfg.ajusteRetratoCarta,
    },
    cfg.configCartasPorAtor || {}
  );
  const novoSrc = cfgAtor.formatoCarta === "extended" ? "" : resolverMolduraOverlayLanding(cfgAtor.molduraOverlay, actor);

  if (overlayTile) {
    if (!novoSrc) {
      await scene.deleteEmbeddedDocuments?.("Tile", [overlayTile.id || overlayTile._id]);
      return true;
    }
    if (overlayTile.texture?.src !== novoSrc) {
      await scene.updateEmbeddedDocuments?.("Tile", [
        { _id: overlayTile.id || overlayTile._id, "texture.src": novoSrc },
      ]);
      return true;
    }
    return false;
  }

  if (frameTile && novoSrc) {
    const slot = frameTile.flags[MODULE_ID].landingPageCardFrameSlot;
    await scene.createEmbeddedDocuments?.("Tile", [
      {
        texture: { src: novoSrc, anchorX: 0, anchorY: 0 },
        x: frameTile.x,
        y: frameTile.y,
        width: frameTile.width,
        height: frameTile.height,
        sort: Number(frameTile.sort || 10) >= 12 ? 24 : 23,
        alpha: 1,
        flags: {
          [MODULE_ID]: {
            landingPageTile: true,
            landingPageCardOverlaySlot: slot,
            landingPageCardActorId: actor.id,
            label: actor.name,
          },
        },
      },
    ]);
    return true;
  }
  return false;
}

async function _sincronizarMolduraAtorNasCenasLanding(actor, sceneIdPreferida = null) {
  if (!actor?.id || !globalThis.game?.user?.isGM) return false;
  const cenasAlvo = new Map();
  const pref = sceneIdPreferida ? globalThis.game?.scenes?.get?.(sceneIdPreferida) : null;
  if (pref) cenasAlvo.set(pref.id || "_pref", pref);
  const ativa = globalThis.canvas?.scene;
  if (ativa) cenasAlvo.set(ativa.id || "_ativa", ativa);
  for (const sc of globalThis.game?.scenes?.contents || []) {
    if (sc?.flags?.[MODULE_ID]?.landingPage) cenasAlvo.set(sc.id, sc);
  }
  let mudou = false;
  for (const sc of cenasAlvo.values()) {
    if (await sincronizarMolduraCartaAtorNaCena(sc, actor)) mudou = true;
  }
  return mudou;
}

let _syncMolduraCarrosselRegistrado = false;

export function registrarSyncMolduraCarrossel() {
  if (_syncMolduraCarrosselRegistrado) return;
  _syncMolduraCarrosselRegistrado = true;
  if (typeof globalThis.Hooks?.on !== "function") return;
  globalThis.Hooks.on("updateActor", (actor, changes, _opts, userId) => {
    if (!actor || actor.type !== "character") return;
    if (globalThis.game?.user?.id && userId && userId !== globalThis.game.user.id) return;
    const cfg = lerConfigLandingPage();
    if (!deveSincronizarMolduraCarrossel(cfg, actor.id, changes)) return;
    if (globalThis.game?.user?.isGM) {
      _sincronizarMolduraAtorNasCenasLanding(actor).catch(() => {});
    } else {
      emitirAcaoParasitaSocket("syncMolduraCarrossel", {
        actorId: actor.id,
        sceneId: globalThis.canvas?.scene?.id || null,
      }).catch(() => {});
    }
  });
}

export function registrarSocketLandingPage() {
  _registrarCliquesTilesLandingNoCanvas();
  registrarHandlerSocket("syncMolduraCarrossel", async ({ actorId, sceneId }) => {
    if (!globalThis.game?.user?.isGM || !actorId) return;
    const actor = globalThis.game.actors?.get?.(actorId);
    if (!actor) return;
    await _sincronizarMolduraAtorNasCenasLanding(actor, sceneId);
  });
  registrarHandlerSocket("girarCarrosselMapa", async ({ sceneId, delta }) => {
    if (!globalThis.game?.user?.isGM) return;
    const scene = globalThis.game.scenes?.get(sceneId) || globalThis.canvas?.scene;
    if (scene) await _girarCarrosselNoMapa(scene, Number(delta || 1));
  });
  registrarHandlerSocket("posicionarMobiliaBase", async ({ sceneId, tileData }, { userId } = {}) => {
    if (!globalThis.game?.user?.isGM || !tileData) return;
    const remetente = userId ? globalThis.game?.users?.get?.(userId) : null;
    if (remetente && !remetente.isGM) return;
    const scene = globalThis.game.scenes?.get(sceneId) || globalThis.canvas?.scene;
    if (scene) await scene.createEmbeddedDocuments("Tile", [tileData]);
  });
  registrarHandlerSocket("construirComodoBase", async ({ sceneId, spec }, { userId } = {}) => {
    if (!globalThis.game?.user?.isGM || !spec) return;
    const remetente = userId ? globalThis.game?.users?.get?.(userId) : null;
    if (remetente && !remetente.isGM) return;
    const scene = globalThis.game.scenes?.get(sceneId) || globalThis.canvas?.scene;
    if (!scene) return;
    if (spec.tile) await scene.createEmbeddedDocuments("Tile", [spec.tile]);
    if (spec.walls?.length) await scene.createEmbeddedDocuments("Wall", spec.walls);
    if (spec.light) await scene.createEmbeddedDocuments("AmbientLight", [spec.light]);
  });
  registrarHandlerSocket("demolirComodoBase", async ({ sceneId, comodoBuildId }, { userId } = {}) => {
    if (!globalThis.game?.user?.isGM || !comodoBuildId) return;
    const remetente = userId ? globalThis.game?.users?.get?.(userId) : null;
    if (remetente && !remetente.isGM) return;
    const scene = globalThis.game.scenes?.get(sceneId) || globalThis.canvas?.scene;
    if (scene) await demolirComodoNaCenaBase(scene, comodoBuildId);
  });
}

const _BaseApp =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.api?.ApplicationV2
    ? globalThis.foundry.applications.api.HandlebarsApplicationMixin(
        globalThis.foundry.applications.api.ApplicationV2
      )
    : class {};

export class ParasitaLandingPageApp extends _BaseApp {
  static DEFAULT_OPTIONS = {
    id: "parasita-landing-page",
    classes: ["parasita-aleatorio", "parasita-landing-page"],
    tag: "section",
    window: {
      title: "ParasitaAleatório — Landing Page, Carrossel & Base Interativa",
      icon: "fas fa-compass",
      resizable: true,
    },
    position: { width: 880, height: 660 },
    actions: {
      trocarPerfil: ParasitaLandingPageApp._onTrocarPerfil,
      carrosselPrev: ParasitaLandingPageApp._onCarrosselPrev,
      carrosselNext: ParasitaLandingPageApp._onCarrosselNext,
      abrirCartaAtor: ParasitaLandingPageApp._onAbrirCartaAtor,
      acaoMenuHome: ParasitaLandingPageApp._onAcaoMenuHome,
      criarCenaLanding: ParasitaLandingPageApp._onCriarCenaLanding,
      injetarTilesMATT: ParasitaLandingPageApp._onInjetarTilesMATT,
      limparTilesLanding: ParasitaLandingPageApp._onLimparTilesLanding,
      escolherBgHome: ParasitaLandingPageApp._onEscolherBgHome,
      escolherCartaImgCustom: ParasitaLandingPageApp._onEscolherCartaImgCustom,
      limparOverrideCarta: ParasitaLandingPageApp._onLimparOverrideCarta,
      marcarTodosPjs: ParasitaLandingPageApp._onMarcarTodosPjs,
      desmarcarTodosPjs: ParasitaLandingPageApp._onDesmarcarTodosPjs,
      abrirFichaBase: ParasitaLandingPageApp._onAbrirFichaBase,
      editarFichaBase: ParasitaLandingPageApp._onEditarFichaBase,
      escolherImagemComodo: ParasitaLandingPageApp._onEscolherImagemComodo,
      abrirFaNexus: ParasitaLandingPageApp._onAbrirFaNexus,
      escolherAssetExternoBase: ParasitaLandingPageApp._onEscolherAssetExternoBase,
      posicionarAssetExternoClique: ParasitaLandingPageApp._onPosicionarAssetExternoClique,
      posicionarMobilia: ParasitaLandingPageApp._onPosicionarMobilia,
      posicionarMobiliaCatalogo: ParasitaLandingPageApp._onPosicionarMobiliaCatalogo,
      posicionarMobiliaClique: ParasitaLandingPageApp._onPosicionarMobiliaClique,
      removerMobilia: ParasitaLandingPageApp._onRemoverMobilia,
      construirComodoCentro: ParasitaLandingPageApp._onConstruirComodoCentro,
      construirComodoClique: ParasitaLandingPageApp._onConstruirComodoClique,
      demolirComodo: ParasitaLandingPageApp._onDemolirComodo,
    },
  };

  static PARTS = {
    body: {
      template: `modules/${MODULE_ID}/parasita_aleatorio/templates/landing-page-t20.hbs`,
      scrollable: [".parasita-scroll"],
    },
  };

  constructor(perfilInicial = null, options = {}) {
    super(options);
    const salvo = lerConfigLandingPage();
    const pidResolvido = perfilInicial && PERFIS_LANDING_PAGE_T20[perfilInicial]
      ? perfilInicial
      : (PERFIS_LANDING_PAGE_T20[salvo.perfilAtual] ? salvo.perfilAtual : "home_tormenta_desktop");
    this.perfilAtual = pidResolvido;
    this.indiceCarrossel = 0;
    this.bgHomeCustom = salvo.bgHomeCustom || "";
    this.editorAlvoCarta = salvo.editorAlvoCarta || "todas";
    this.formatoCartaGlobal = salvo.formatoCartaGlobal || "padrao";
    this.cartaEstiloMapa = salvo.cartaEstiloMapa || "baralho_t20";
    this.cartaImgCustom = salvo.cartaImgCustom || "";
    this.molduraOverlayCarta = salvo.molduraOverlayCarta || "nenhuma";
    this.ocultarTokenCarta = Boolean(salvo.ocultarTokenCarta);
    this.ajusteRetratoCarta = salvo.ajusteRetratoCarta || "medalhao";
    this.configCartasPorAtor = { ...(salvo.configCartasPorAtor || {}) };
    this.filtrarPjsAtivo = Boolean(salvo.filtrarPjsAtivo);
    this.pjsSelecionadosIds = Array.isArray(salvo.pjsSelecionadosIds) ? [...salvo.pjsSelecionadosIds] : [];
    this.exibirBotoesRodape = salvo.exibirBotoesRodape !== false;
    this.comodoImgCustom = salvo.comodoImgCustom || "";
    this.comodoLarguraCustom = Number(salvo.comodoLarguraCustom || 0);
    this.comodoAlturaCustom = Number(salvo.comodoAlturaCustom || 0);
    this.comodoRotacao = Number(salvo.comodoRotacao || 0);
    this.assetExternoImg = salvo.assetExternoImg || "";
    this.assetExternoNome = salvo.assetExternoNome || "Mobília / Porta Custom";
    this.assetExternoLargQ = Number(salvo.assetExternoLargQ || 1);
    this.assetExternoAltQ = Number(salvo.assetExternoAltQ || 1);
    this._acordeoesEstado = new Map([
      ["lp-config", false],
      ["lp-pjs", false],
      ["lp-preview", true],
      ["lp-menu-home", true],
      ["lp-base-menu", true],
      ["lp-base-comodos", true],
      ["lp-base-construidos", true],
      ["lp-base-mobilias", true],
    ]);
  }

  async _persistirConfig() {
    await salvarConfigLandingPage({
      perfilAtual: this.perfilAtual,
      bgHomeCustom: this.bgHomeCustom,
      editorAlvoCarta: this.editorAlvoCarta,
      formatoCartaGlobal: this.formatoCartaGlobal,
      cartaEstiloMapa: this.cartaEstiloMapa,
      cartaImgCustom: this.cartaImgCustom,
      molduraOverlayCarta: this.molduraOverlayCarta,
      ocultarTokenCarta: this.ocultarTokenCarta,
      ajusteRetratoCarta: this.ajusteRetratoCarta,
      configCartasPorAtor: this.configCartasPorAtor,
      filtrarPjsAtivo: this.filtrarPjsAtivo,
      pjsSelecionadosIds: this.pjsSelecionadosIds,
      exibirBotoesRodape: this.exibirBotoesRodape,
      comodoImgCustom: this.comodoImgCustom,
      comodoLarguraCustom: this.comodoLarguraCustom,
      comodoAlturaCustom: this.comodoAlturaCustom,
      comodoRotacao: this.comodoRotacao,
      assetExternoImg: this.assetExternoImg,
      assetExternoNome: this.assetExternoNome,
      assetExternoLargQ: this.assetExternoLargQ,
      assetExternoAltQ: this.assetExternoAltQ,
    });
    this._agendarSyncMapaHome();
  }

  _agendarSyncMapaHome() {
    if (!globalThis.game?.user?.isGM) return;
    if (this.perfilAtual === "base_interativa") return;
    const scene = globalThis.canvas?.scene;
    const temTilesLanding = Boolean((scene?.tiles?.contents || []).some((t) => t.flags?.[MODULE_ID]?.landingPageTile));
    if (!scene || !temTilesLanding) return;
    clearTimeout(this._syncMapaTimer);
    this._syncMapaTimer = setTimeout(() => {
      ParasitaLandingPageApp._onInjetarTilesMATT.call(this, null, null, { silencioso: true });
    }, 260);
  }

  _salvarEstadoAcordeoesAntesRender() {
    this.element?.querySelectorAll("details[data-accordion-key]").forEach((det) => {
      this._acordeoesEstado.set(det.dataset.accordionKey, det.open);
    });
  }

  _obterConfigGlobalCarta() {
    return {
      formatoCarta: this.formatoCartaGlobal,
      cartaEstilo: this.cartaEstiloMapa,
      cartaImgCustom: this.cartaImgCustom,
      molduraOverlay: this.molduraOverlayCarta,
      ocultarToken: this.ocultarTokenCarta,
      ajusteRetrato: this.ajusteRetratoCarta,
    };
  }

  _obterConfigAtivaEditor() {
    const globalCfg = this._obterConfigGlobalCarta();
    if (this.editorAlvoCarta === "todas") return globalCfg;
    const actor = globalThis.game?.actors?.get?.(this.editorAlvoCarta) || { id: this.editorAlvoCarta };
    return resolverConfigCartaAtor(actor, globalCfg, this.configCartasPorAtor);
  }

  async _atualizarCampoConfigCarta(campo, valor) {
    if (this.editorAlvoCarta === "todas") {
      if (campo === "formatoCarta") this.formatoCartaGlobal = valor;
      else if (campo === "cartaEstilo") this.cartaEstiloMapa = valor;
      else if (campo === "cartaImgCustom") this.cartaImgCustom = valor;
      else if (campo === "molduraOverlay") this.molduraOverlayCarta = valor;
      else if (campo === "ocultarToken") this.ocultarTokenCarta = Boolean(valor);
      else if (campo === "ajusteRetrato") this.ajusteRetratoCarta = valor;
    } else {
      const aid = this.editorAlvoCarta;
      const atual = { ...(this.configCartasPorAtor[aid] || {}), [campo]: valor };
      this.configCartasPorAtor[aid] = atual;
      const actor = globalThis.game?.actors?.get?.(aid);
      if (actor?.setFlag && globalThis.game?.user?.isGM) {
        await actor.setFlag(MODULE_ID, "landingCardConfig", atual).catch(() => {});
      }
    }
  }

  async _prepareContext() {
    this._salvarEstadoAcordeoesAntesRender();
    const perfil = PERFIS_LANDING_PAGE_T20[this.perfilAtual] || PERFIS_LANDING_PAGE_T20.home_tormenta_desktop;
    const perfis = Object.values(PERFIS_LANDING_PAGE_T20).map((p) => ({
      ...p,
      ativo: p.id === this.perfilAtual,
    }));
    const todasCartas = montarCartasJogadores(globalThis.game?.actors || []);
    const filtroSet = this.filtrarPjsAtivo ? new Set(this.pjsSelecionadosIds) : null;
    const cartas = filtroSet ? todasCartas.filter((c) => filtroSet.has(c.id)) : todasCartas;
    const idx = cartas.length ? ((this.indiceCarrossel % cartas.length) + cartas.length) % cartas.length : 0;
    const cartaDestaque = cartas[idx] || null;
    const globalCfg = this._obterConfigGlobalCarta();
    const cfgEditor = this._obterConfigAtivaEditor();
    const qtdPreview = Math.min(3, cartas.length);
    const cartasPreview = Array.from({ length: qtdPreview }, (_, slot) => {
      const realIdx = (idx + slot) % cartas.length;
      const c = cartas[realIdx];
      const actorObj = globalThis.game?.actors?.get?.(c.id) || { id: c.id };
      const cfg = resolverConfigCartaAtor(actorObj, globalCfg, this.configCartasPorAtor);
      const modeloCard = MODELOS_CARTAS_LANDING_T20.find((m) => m.id === cfg.cartaEstilo) || MODELOS_CARTAS_LANDING_T20[0];
      const destaque = qtdPreview === 1 || (qtdPreview === 3 && slot === 1);
      const arteAtor = String(cfg.cartaImgCustom || c.img || "").replace(/^\//, "");
      const ehFullOuExt = cfg.formatoCarta === "full_art" || cfg.formatoCarta === "extended";
      const caixaArte = obterCaixaArteModeloCarta(cfg.cartaEstilo, cfg.ajusteRetrato);
      return {
        ...c,
        img: arteAtor,
        destaque,
        numeralRomano: converterParaRomano(realIdx + 1),
        corRomano: modeloCard.corRomano || "#f5e7c4",
        ocultarToken: cfg.ocultarToken || ehFullOuExt,
        ehRetratoPreencher: cfg.ajusteRetrato === "preencher",
        arteBoxStyle: caixaArte.cssStyle,
        molduraOverlaySrc: cfg.formatoCarta === "extended" ? "" : resolverMolduraOverlayLanding(cfg.molduraOverlay, actorObj),
        templateSrc: ehFullOuExt
          ? arteAtor
          : resolverTemplateCartaLanding(cfg.cartaEstilo, {
              destaque,
              cartaImgCustom: cfg.cartaImgCustom,
            }),
      };
    });
    const opcoesAlvoEditor = [
      { id: "todas", nome: "Todas as Cartas (Global)", selected: this.editorAlvoCarta === "todas" },
      ...cartas.map((c) => ({
        id: c.id,
        nome: `Somente: ${c.name}`,
        selected: this.editorAlvoCarta === c.id,
      })),
    ];
    const pjsOpcoes = todasCartas.map((c) => ({
      id: c.id,
      name: c.name,
      checked: !filtroSet || filtroSet.has(c.id),
    }));

    const cenaAtiva = globalThis.canvas?.scene || null;
    const baseActor = (globalThis.game?.actors?.contents || []).find((a) => a.type === "bases") || null;
    const mobiliasBase = (baseActor?.items?.contents || [])
      .filter((i) => ["mobilia", "comodo", "equipamento"].includes(i.type))
      .map((i) => ({ id: i.id, name: i.name, type: i.type, img: i.img }));

    const comodosConstruidos = (cenaAtiva?.tiles?.contents || [])
      .filter((t) => t.flags?.[MODULE_ID]?.comodoConstruido)
      .map((t) => ({
        buildId: t.flags[MODULE_ID].comodoBuildId,
        nome: t.flags[MODULE_ID].comodoNome || "Cômodo",
        x: Math.round(t.x),
        y: Math.round(t.y),
      }));

    const mobiliasPosicionadas = (cenaAtiva?.tiles?.contents || [])
      .filter((t) => t.flags?.[MODULE_ID]?.mobiliaBase)
      .map((t) => ({
        tileId: t.id,
        nome: t.flags[MODULE_ID].itemName || "Mobília",
        x: Math.round(t.x),
        y: Math.round(t.y),
      }));

    const bgEfetivoHome = this.bgHomeCustom || perfil.background;
    const previewTemplateSrc = resolverTemplateCartaLanding(cfgEditor.cartaEstilo, {
      destaque: true,
      cartaImgCustom: cfgEditor.cartaImgCustom,
    });
    const modelosCartas = MODELOS_CARTAS_LANDING_T20.map((m) => ({
      ...m,
      selected: m.id === cfgEditor.cartaEstilo,
    }));
    const molduraSelecionada = _ALIAS_OVERLAY_LEGADO[cfgEditor.molduraOverlay] || cfgEditor.molduraOverlay;
    const moldurasOverlayOpcoes = MOLDURAS_OVERLAY_CARTA_T20.map((m) => ({
      ...m,
      selected: m.id === molduraSelecionada,
    }));
    const formatosCartaOpcoes = FORMATOS_CARTA_TCG_T20.map((f) => ({
      ...f,
      selected: f.id === cfgEditor.formatoCarta,
    }));

    return {
      perfil,
      perfis,
      ehHome: perfil.categoria === "home",
      ehBase: perfil.categoria === "base",
      backgroundPreview: perfil.usarCenaAtiva ? (cenaAtiva?.background?.src || "") : bgEfetivoHome,
      bgHomeCustom: this.bgHomeCustom || "",
      editorAlvoCarta: this.editorAlvoCarta,
      editandoCartaUnica: this.editorAlvoCarta !== "todas",
      opcoesAlvoEditor,
      formatosCartaOpcoes,
      ehFormatoPadrao: cfgEditor.formatoCarta === "padrao",
      cartaEstiloMapa: cfgEditor.cartaEstilo,
      modelosCartas,
      moldurasOverlayOpcoes,
      ocultarTokenCarta: cfgEditor.ocultarToken,
      cartaImgCustom: cfgEditor.cartaImgCustom || "",
      previewTemplateSrc,
      ajusteRetratoCarta: cfgEditor.ajusteRetrato,
      ehRetratoPreencher: cfgEditor.ajusteRetrato === "preencher",
      pjsOpcoes,
      totalPjsMundo: todasCartas.length,
      cartas,
      cartasPreview,
      cartaDestaque,
      acordeoes: Object.fromEntries(this._acordeoesEstado.entries()),
      indiceAtual: cartas.length ? idx + 1 : 0,
      totalCartas: cartas.length,
      botoesMenu: filtrarBotoesMenuLanding(BOTOES_MENU_LANDING_T20, { ehGM: Boolean(globalThis.game?.user?.isGM) }),
      exibirBotoesRodape: this.exibirBotoesRodape,
      ehGM: Boolean(globalThis.game?.user?.isGM),
      cenaAtivaNome: cenaAtiva?.name || "Nenhuma cena ativa",
      baseNome: baseActor?.name || "Base do Grupo (Catálogo T20 pronto para construir)",
      baseId: baseActor?.id || "",
      comodoImgCustom: this.comodoImgCustom || "",
      comodoLarguraCustom: this.comodoLarguraCustom || "",
      comodoAlturaCustom: this.comodoAlturaCustom || "",
      comodoRotacao: this.comodoRotacao || 0,
      mobiliasBase,
      catalogoMobilias: CATALOGO_MOBILIAS_MAPA_T20,
      mobiliasPosicionadas,
      catalogoComodos: CATALOGO_COMODOS_MAPA_T20,
      comodosConstruidos,
      integracoesAssets: detectarModulosAssetsBase(),
      assetExternoImg: this.assetExternoImg || "",
      assetExternoNome: this.assetExternoNome || "Mobília / Porta Custom",
      assetExternoLargQ: this.assetExternoLargQ || 1,
      assetExternoAltQ: this.assetExternoAltQ || 1,
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);

    // Restaura estado aberto/fechado de todos os acordeões (evita contrair ao marcar/desmarcar PJs)
    this.element?.querySelectorAll("details[data-accordion-key]").forEach((det) => {
      const k = det.dataset.accordionKey;
      if (this._acordeoesEstado.has(k)) det.open = Boolean(this._acordeoesEstado.get(k));
      det.addEventListener("toggle", () => {
        this._acordeoesEstado.set(k, det.open);
      });
    });

    this.element?.querySelector('[name="editorAlvoCarta"]')?.addEventListener("change", (ev) => {
      this.editorAlvoCarta = ev.target.value || "todas";
      this._persistirConfig();
      this.render();
    });
    this.element?.querySelector('[name="formatoCartaGlobal"]')?.addEventListener("change", async (ev) => {
      const fmt = ev.target.value || "padrao";
      await this._atualizarCampoConfigCarta("formatoCarta", fmt);
      if (fmt === "full_art" && this._obterConfigAtivaEditor().molduraOverlay === "nenhuma") {
        await this._atualizarCampoConfigCarta("molduraOverlay", "herdar_ficha");
      }
      await this._persistirConfig();
      this.render();
    });
    this.element?.querySelector('[name="bgHomeCustom"]')?.addEventListener("change", (ev) => {
      this.bgHomeCustom = String(ev.target.value || "").trim().replace(/^\//, "");
      this._persistirConfig();
      this.render();
    });
    this.element?.querySelector('[name="cartaEstiloMapa"]')?.addEventListener("change", async (ev) => {
      await this._atualizarCampoConfigCarta("cartaEstilo", ev.target.value || "baralho_t20");
      await this._persistirConfig();
      this.render();
    });
    this.element?.querySelector('[name="cartaImgCustom"]')?.addEventListener("change", async (ev) => {
      await this._atualizarCampoConfigCarta("cartaImgCustom", String(ev.target.value || "").trim().replace(/^\//, ""));
      await this._persistirConfig();
      this.render();
    });
    this.element?.querySelector('[name="molduraOverlayCarta"]')?.addEventListener("change", async (ev) => {
      await this._atualizarCampoConfigCarta("molduraOverlay", ev.target.value || "nenhuma");
      await this._persistirConfig();
      this.render();
    });
    this.element?.querySelector('[name="ocultarTokenCarta"]')?.addEventListener("change", async (ev) => {
      await this._atualizarCampoConfigCarta("ocultarToken", Boolean(ev.target.checked));
      await this._persistirConfig();
      this.render();
    });
    this.element?.querySelector('[name="exibirBotoesRodape"]')?.addEventListener("change", async (ev) => {
      this.exibirBotoesRodape = Boolean(ev.target.checked);
      await this._persistirConfig();
      this.render();
    });
    this.element?.querySelector('[name="ajusteRetratoCarta"]')?.addEventListener("change", async (ev) => {
      await this._atualizarCampoConfigCarta("ajusteRetrato", ev.target.value || "medalhao");
      await this._persistirConfig();
      this.render();
    });
    this.element?.querySelector('[name="comodoRotacao"]')?.addEventListener("change", (ev) => {
      this.comodoRotacao = Number(ev.target.value || 0);
      this._persistirConfig();
    });
    this.element?.querySelectorAll('input[name="pjCarrosselSel"]').forEach((chk) => {
      chk.addEventListener("change", () => {
        const marcados = [...this.element.querySelectorAll('input[name="pjCarrosselSel"]:checked')].map((c) => c.value);
        const total = this.element.querySelectorAll('input[name="pjCarrosselSel"]').length;
        this.filtrarPjsAtivo = marcados.length !== total;
        this.pjsSelecionadosIds = marcados;
        this.indiceCarrossel = 0;
        this._persistirConfig();
        this.render();
      });
    });
  }

  static _onMarcarTodosPjs() {
    this._salvarEstadoAcordeoesAntesRender();
    this._acordeoesEstado.set("lp-config", true);
    this._acordeoesEstado.set("lp-pjs", true);
    this.filtrarPjsAtivo = false;
    this.pjsSelecionadosIds = [];
    this.indiceCarrossel = 0;
    this._persistirConfig();
    this.render();
  }

  static _onDesmarcarTodosPjs() {
    this._salvarEstadoAcordeoesAntesRender();
    this._acordeoesEstado.set("lp-config", true);
    this._acordeoesEstado.set("lp-pjs", true);
    this.filtrarPjsAtivo = true;
    this.pjsSelecionadosIds = [];
    this.indiceCarrossel = 0;
    this._persistirConfig();
    this.render();
  }

  static _onEscolherBgHome() {
    const FP = globalThis.foundry?.applications?.apps?.FilePicker?.implementation || globalThis.FilePicker;
    if (!FP) return;
    const fp = new FP({
      type: "image",
      current: this.bgHomeCustom || `modules/${MODULE_ID}/img/`,
      callback: (p) => {
        this.bgHomeCustom = String(p || "").replace(/^\//, "");
        this._persistirConfig();
        this.render();
      },
    });
    fp.browse?.() ?? fp.render?.(true);
  }

  static _onEscolherCartaImgCustom() {
    const FP = globalThis.foundry?.applications?.apps?.FilePicker?.implementation || globalThis.FilePicker;
    if (!FP) return;
    const atual = this._obterConfigAtivaEditor().cartaImgCustom;
    const fp = new FP({
      type: "image",
      current: atual || `modules/${MODULE_ID}/img/`,
      callback: async (p) => {
        await this._atualizarCampoConfigCarta("cartaImgCustom", String(p || "").replace(/^\//, ""));
        await this._persistirConfig();
        this.render();
      },
    });
    fp.browse?.() ?? fp.render?.(true);
  }

  static async _onLimparOverrideCarta() {
    if (this.editorAlvoCarta === "todas") return;
    const aid = this.editorAlvoCarta;
    delete this.configCartasPorAtor[aid];
    const actor = globalThis.game?.actors?.get?.(aid);
    if (actor?.unsetFlag && globalThis.game?.user?.isGM) {
      await actor.unsetFlag(MODULE_ID, "landingCardConfig").catch(() => {});
    }
    await this._persistirConfig();
    this.render();
  }

  static _onTrocarPerfil(_ev, target) {
    const pid = target?.dataset?.perfil;
    if (pid && PERFIS_LANDING_PAGE_T20[pid]) {
      this.perfilAtual = pid;
      this._persistirConfig();
      this.render();
    }
  }

  static _onCarrosselPrev() {
    this.indiceCarrossel--;
    this.render();
  }

  static _onCarrosselNext() {
    this.indiceCarrossel++;
    this.render();
  }

  static _onAbrirCartaAtor(_ev, target) {
    const actor = globalThis.game?.actors?.get?.(target?.dataset?.actorId);
    if (actor) actor.sheet?.render?.(true);
  }

  static _onAcaoMenuHome(_ev, target) {
    const id = target?.dataset?.botaoId;
    const api = globalThis.ParasitaAleatorio;
    if (!api) return;

    const cartas = montarCartasJogadores(globalThis.game?.actors || []);
    const idx = cartas.length ? ((this.indiceCarrossel % cartas.length) + cartas.length) % cartas.length : 0;
    const atorCarta = cartas[idx] ? globalThis.game?.actors?.get?.(cartas[idx].id) : null;
    const atorAlvo =
      globalThis.game?.user?.character ||
      atorCarta ||
      globalThis.canvas?.tokens?.controlled?.[0]?.actor ||
      (globalThis.game?.actors?.contents || []).find((a) => a.type === "character") ||
      null;

    if (id === "ficha") {
      if (atorAlvo) atorAlvo.sheet?.render?.(true);
      else globalThis.ui?.notifications?.warn?.("Nenhum personagem de jogador encontrado para abrir a ficha.");
    } else if (id === "wizard") {
      api.abrir?.(atorAlvo);
    } else if (id === "calendario") {
      api.calendario?.();
    } else if (id === "campanha") {
      api.campanha?.();
    } else if (id === "skin") {
      api.skin?.(atorAlvo);
    } else if (id === "loja") {
      const merc = (globalThis.game?.actors?.contents || []).find((a) => a.flags?.[MODULE_ID]?.itemPileT20?.modo === "mercador");
      api.lojaOuPilha?.(merc || globalThis.canvas?.tokens?.controlled?.[0]?.actor || atorAlvo, atorAlvo);
    } else if (id === "bau") {
      const bau = (globalThis.game?.actors?.contents || []).find((a) => a.flags?.[MODULE_ID]?.itemPileT20?.modo === "pilha");
      api.lojaOuPilha?.(bau || globalThis.canvas?.tokens?.controlled?.[0]?.actor || atorAlvo, atorAlvo);
    }
  }

  static async _onCriarCenaLanding() {
    if (!globalThis.game?.user?.isGM) return;
    const spec = montarSpecCenaLandingPage(this.perfilAtual, { backgroundCustom: this.bgHomeCustom });
    const scene = await globalThis.Scene?.create?.(spec);
    if (scene) {
      const area = obterAreaVisivelCena(scene, spec.width, spec.height);
      const tilesMenu = this.exibirBotoesRodape ? gerarSpecTilesMATT(this.perfilAtual, area) : [];
      const filtroPjs = this.filtrarPjsAtivo ? this.pjsSelecionadosIds : null;
      const tilesCartas =
        this.perfilAtual !== "base_interativa"
          ? gerarSpecTilesCartasNoMapa(globalThis.game?.actors || [], {
              ...area,
              formatoCarta: this.formatoCartaGlobal,
              cartaEstilo: this.cartaEstiloMapa,
              cartaImgCustom: this.cartaImgCustom,
              molduraOverlay: this.molduraOverlayCarta,
              ocultarToken: this.ocultarTokenCarta,
              ajusteRetrato: this.ajusteRetratoCarta,
              configPorAtor: this.configCartasPorAtor,
              actorIdsFiltro: filtroPjs,
              exibirBotoesRodape: Boolean(this.exibirBotoesRodape),
            })
          : [];
      const rotulosCartas =
        this.perfilAtual !== "base_interativa"
          ? gerarSpecRotulosCartasNoMapa(globalThis.game?.actors || [], {
              ...area,
              formatoCarta: this.formatoCartaGlobal,
              cartaEstilo: this.cartaEstiloMapa,
              configPorAtor: this.configCartasPorAtor,
              actorIdsFiltro: filtroPjs,
              exibirBotoesRodape: Boolean(this.exibirBotoesRodape),
            })
          : [];
      const todos = [...tilesCartas, ...tilesMenu];
      if (filtroPjs) await scene.setFlag?.(MODULE_ID, "carouselActorIds", filtroPjs).catch(() => {});
      if (todos.length) await scene.createEmbeddedDocuments("Tile", todos);
      if (rotulosCartas.length) await scene.createEmbeddedDocuments("Drawing", rotulosCartas).catch(() => {});
      globalThis.ui?.notifications?.info?.(
        `Mapa Landing Page '${scene.name}' criado com carrossel (${tilesCartas.length} tiles) e ${tilesMenu.length} botões clicáveis!`
      );
      await scene.view?.();
    }
  }

  static async _onInjetarTilesMATT(_ev = null, _target = null, { silencioso = false } = {}) {
    if (!globalThis.game?.user?.isGM) return;
    const scene = globalThis.canvas?.scene;
    if (!scene) {
      globalThis.ui?.notifications?.warn?.("Abra uma cena ativa primeiro.");
      return;
    }
    if (this.bgHomeCustom && this.perfilAtual !== "base_interativa") {
      const firstLevel = scene.levels?.contents?.[0];
      if (firstLevel?.update) await firstLevel.update({ "background.src": this.bgHomeCustom }).catch(() => {});
    }
    const removidos = await _limparTilesLandingDaCena(scene);
    const area = obterAreaVisivelCena(scene, scene.width, scene.height);
    const tilesMenu = this.exibirBotoesRodape ? gerarSpecTilesMATT(this.perfilAtual, area) : [];
    const filtroPjs = this.filtrarPjsAtivo ? this.pjsSelecionadosIds : null;
    const tilesCartas =
      this.perfilAtual !== "base_interativa"
        ? gerarSpecTilesCartasNoMapa(globalThis.game?.actors || [], {
            ...area,
            formatoCarta: this.formatoCartaGlobal,
            cartaEstilo: this.cartaEstiloMapa,
            cartaImgCustom: this.cartaImgCustom,
            molduraOverlay: this.molduraOverlayCarta,
            ocultarToken: this.ocultarTokenCarta,
            ajusteRetrato: this.ajusteRetratoCarta,
            configPorAtor: this.configCartasPorAtor,
            actorIdsFiltro: filtroPjs,
            exibirBotoesRodape: Boolean(this.exibirBotoesRodape),
          })
        : [];
    const rotulosCartas =
      this.perfilAtual !== "base_interativa"
        ? gerarSpecRotulosCartasNoMapa(globalThis.game?.actors || [], {
            ...area,
            formatoCarta: this.formatoCartaGlobal,
            cartaEstilo: this.cartaEstiloMapa,
            configPorAtor: this.configCartasPorAtor,
            actorIdsFiltro: filtroPjs,
            exibirBotoesRodape: Boolean(this.exibirBotoesRodape),
          })
        : [];
    const todos = [...tilesCartas, ...tilesMenu];
    await scene.setFlag?.(MODULE_ID, "carouselOffset", 0).catch(() => {});
    await scene.setFlag?.(MODULE_ID, "carouselActorIds", filtroPjs || []).catch(() => {});
    await scene.createEmbeddedDocuments("Tile", todos);
    if (rotulosCartas.length) await scene.createEmbeddedDocuments("Drawing", rotulosCartas).catch(() => {});
    globalThis.ui?.notifications?.info?.(
      `Landing Page aplicada em '${scene.name}': ${tilesCartas.length} tiles de carrossel + ${tilesMenu.length} botões (${removidos} antigo(s) limpo(s))!`
    );
  }

  static async _onLimparTilesLanding() {
    if (!globalThis.game?.user?.isGM) return;
    const scene = globalThis.canvas?.scene;
    if (!scene) return;
    const removidos = await _limparTilesLandingDaCena(scene);
    globalThis.ui?.notifications?.info?.(`${removidos} tile(s) de Landing Page removidos de '${scene.name}'.`);
  }

  static async _garantirAtorBase() {
    let base = (globalThis.game?.actors?.contents || []).find((a) => a.type === "bases") || null;
    if (!base && globalThis.game?.user?.isGM && globalThis.Actor?.create) {
      base = await globalThis.Actor.create({
        name: "Base do Grupo",
        type: "bases",
        img: `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/base/comodo_sala_guerra.svg`,
      });
      globalThis.ui?.notifications?.info?.("Ficha de Base 'Base do Grupo' criada automaticamente!");
    }
    return base;
  }

  static async _onAbrirFichaBase(_ev, target) {
    const base =
      globalThis.game?.actors?.get?.(target?.dataset?.baseId) ||
      (await ParasitaLandingPageApp._garantirAtorBase());
    if (base) abrirAssistenteBaseDominio(base);
    else globalThis.ui?.notifications?.warn?.("Nenhuma ficha de Base encontrada (peça ao Mestre para criar uma).");
  }

  static async _onEditarFichaBase(_ev, target) {
    const ehGM = Boolean(globalThis.game?.user?.isGM);
    const baseExistente =
      globalThis.game?.actors?.get?.(target?.dataset?.baseId) ||
      (globalThis.game?.actors?.contents || []).find((a) => a.type === "bases") ||
      null;
    if (!ehGM) {
      if (baseExistente) {
        baseExistente.sheet?.render?.(true);
      } else {
        globalThis.ui?.notifications?.warn?.("Apenas o Mestre pode criar a ficha da Base do Grupo.");
      }
      return;
    }
    const base = baseExistente || (await ParasitaLandingPageApp._garantirAtorBase());
    if (base) {
      base.sheet?.render?.(true);
      this.render();
    } else {
      globalThis.ui?.notifications?.warn?.("Nenhuma ficha de Base encontrada para editar.");
    }
  }

  static _onEscolherImagemComodo() {
    const FP = globalThis.foundry?.applications?.apps?.FilePicker?.implementation || globalThis.FilePicker;
    if (!FP) return;
    const fp = new FP({
      type: "image",
      current: this.comodoImgCustom || `modules/${MODULE_ID}/img/`,
      callback: (path) => {
        this.comodoImgCustom = String(path || "").replace(/^\//, "");
        this.render();
      },
    });
    fp.browse?.() ?? fp.render?.(true);
  }

  /**
   * Inicia pré-visualização interativa no canvas (retângulo fantasma seguindo o mouse e travado na grade).
   * Tecla 'R' (ou Shift + Scroll) rotaciona 90° ao vivo; clique esquerdo confirma; botão direito ou Esc cancela.
   */
  static _iniciarPreviewCanvas(scene, { largQ = 3, altQ = 3, rotacaoInicial = 0, corBorda = "#d4a64a", comPorta = true, onConfirm, onCancel } = {}) {
    const stage = globalThis.canvas?.stage;
    const grid = Number(scene?.grid?.size || 50);
    const PIXI_NS = globalThis.PIXI;
    let rotAtual = ((Math.round(Number(rotacaoInicial || 0) / 90) * 90) % 360 + 360) % 360;
    let ultimoMouse = null;

    const dimsAtuais = () => {
      const lq = rotAtual === 90 || rotAtual === 270 ? Math.max(1, altQ) : Math.max(1, largQ);
      const aq = rotAtual === 90 || rotAtual === 270 ? Math.max(1, largQ) : Math.max(1, altQ);
      return { lq, aq, w: lq * grid, h: aq * grid };
    };

    let ghost = null;
    const redesenharGhost = () => {
      if (!ghost) return;
      const { lq, aq, w, h } = dimsAtuais();
      const hex = Number.parseInt(String(corBorda || "#d4a64a").replace("#", ""), 16) || 0xd4a64a;
      ghost.clear();
      ghost.lineStyle(3, hex, 0.95);
      ghost.beginFill(hex, 0.22);
      ghost.drawRect(0, 0, w, h);
      ghost.endFill();
      ghost.lineStyle(1, 0xffffff, 0.25);
      for (let gx = grid; gx < w; gx += grid) {
        ghost.moveTo(gx, 0);
        ghost.lineTo(gx, h);
      }
      for (let gy = grid; gy < h; gy += grid) {
        ghost.moveTo(0, gy);
        ghost.lineTo(w, gy);
      }
      if (comPorta && lq >= 2 && aq >= 2) {
        ghost.lineStyle(5, 0xffe082, 1);
        const px = Math.floor(lq / 2) * grid;
        const py = Math.floor(aq / 2) * grid;
        if (rotAtual === 0) { ghost.moveTo(px, h); ghost.lineTo(px + grid, h); }
        else if (rotAtual === 90) { ghost.moveTo(0, py); ghost.lineTo(0, py + grid); }
        else if (rotAtual === 180) { ghost.moveTo(px, 0); ghost.lineTo(px + grid, 0); }
        else if (rotAtual === 270) { ghost.moveTo(w, py); ghost.lineTo(w, py + grid); }
      }
      if (ultimoMouse) {
        ghost.x = Math.round((ultimoMouse.x - w / 2) / grid) * grid;
        ghost.y = Math.round((ultimoMouse.y - h / 2) / grid) * grid;
      }
    };

    if (PIXI_NS?.Graphics && stage?.addChild) {
      ghost = new PIXI_NS.Graphics();
      ghost.eventMode = "none";
      ghost.zIndex = 9999;
      redesenharGhost();
      stage.addChild(ghost);
    }

    const posSnapped = (ev) => {
      const { w, h } = dimsAtuais();
      const pos = ev?.data?.getLocalPosition?.(stage) || ev?.getLocalPosition?.(stage) || ultimoMouse;
      if (!pos) return { x: Math.round((scene.width || 2000) / 2), y: Math.round((scene.height || 2000) / 2), rotacao: rotAtual };
      ultimoMouse = pos;
      return {
        x: Math.round((pos.x - w / 2) / grid) * grid,
        y: Math.round((pos.y - h / 2) / grid) * grid,
        rotacao: rotAtual,
      };
    };

    const cleanup = () => {
      stage?.off?.("pointermove", onMove);
      stage?.off?.("pointerdown", onDown);
      globalThis.window?.removeEventListener?.("keydown", onKey);
      globalThis.window?.removeEventListener?.("wheel", onWheel);
      if (ghost) {
        ghost.parent?.removeChild?.(ghost);
        ghost.destroy?.();
        ghost = null;
      }
    };

    const onMove = (ev) => {
      if (!ghost) return;
      const p = posSnapped(ev);
      ghost.x = p.x;
      ghost.y = p.y;
    };

    const onKey = (ev) => {
      if (ev.key === "Escape") {
        cleanup();
        onCancel?.();
      } else if (ev.key === "r" || ev.key === "R") {
        ev.preventDefault?.();
        rotAtual = (rotAtual + 90) % 360;
        redesenharGhost();
      }
    };

    const onWheel = (ev) => {
      if (!ev.shiftKey) return;
      ev.preventDefault?.();
      rotAtual = (rotAtual + (ev.deltaY > 0 ? 90 : 270)) % 360;
      redesenharGhost();
    };

    const onDown = async (ev) => {
      if (ev?.button === 2) {
        cleanup();
        onCancel?.();
        return;
      }
      const p = posSnapped(ev);
      cleanup();
      await onConfirm?.(p);
    };

    stage?.on?.("pointermove", onMove);
    stage?.on?.("pointerdown", onDown);
    globalThis.window?.addEventListener?.("keydown", onKey);
    globalThis.window?.addEventListener?.("wheel", onWheel, { passive: false });
  }

  static async _onPosicionarMobilia(_ev, target) {
    if (!globalThis.game?.user?.isGM) {
      globalThis.ui?.notifications?.warn?.("Apenas o Mestre pode posicionar mobílias no mapa da Base.");
      return;
    }
    const scene = globalThis.canvas?.scene;
    const base = (globalThis.game?.actors?.contents || []).find((a) => a.type === "bases");
    const item = base?.items?.get?.(target?.dataset?.itemId);
    if (!scene || !item) return;
    await posicionarMobiliaNaCenaBase(scene, item);
    globalThis.ui?.notifications?.info?.(`'${item.name}' posicionado no mapa da Base (${scene.name})!`);
    this.render();
  }

  static async _onPosicionarMobiliaCatalogo(_ev, target) {
    if (!globalThis.game?.user?.isGM) {
      globalThis.ui?.notifications?.warn?.("Apenas o Mestre pode posicionar mobílias no mapa da Base.");
      return;
    }
    const scene = globalThis.canvas?.scene;
    if (!scene) {
      globalThis.ui?.notifications?.warn?.("Ative uma cena de mapa primeiro.");
      return;
    }
    const mob = CATALOGO_MOBILIAS_MAPA_T20.find((m) => m.id === target?.dataset?.mobiliaId);
    if (!mob) return;
    const grid = Number(scene.grid?.size || 50);
    const existentes = (scene.tiles?.contents || []).filter((t) => t.flags?.[MODULE_ID]?.mobiliaBase).length;
    await posicionarMobiliaNaCenaBase(scene, { id: mob.id, name: mob.nome, type: "mobilia", img: mob.img }, {
      x: Math.round((scene.width || 2000) / 2) + existentes * grid,
      y: Math.round((scene.height || 2000) / 2),
      tamanhoGrid: mob.tamanhoGrid,
    });
    globalThis.ui?.notifications?.info?.(`Mobília '${mob.nome}' posicionada na cena '${scene.name}'!`);
    this.render();
  }

  static async _onPosicionarMobiliaClique(_ev, target) {
    if (!globalThis.game?.user?.isGM) {
      globalThis.ui?.notifications?.warn?.("Apenas o Mestre pode posicionar mobílias no mapa da Base.");
      return;
    }
    const scene = globalThis.canvas?.scene;
    const stage = globalThis.canvas?.stage;
    if (!scene || !stage) {
      globalThis.ui?.notifications?.warn?.("Abra um mapa ativo no canvas primeiro.");
      return;
    }
    const mob = CATALOGO_MOBILIAS_MAPA_T20.find((m) => m.id === target?.dataset?.mobiliaId);
    if (!mob) return;
    globalThis.ui?.notifications?.info?.(`Mova o mouse para ver o tamanho (${mob.tamanhoGrid}×${mob.tamanhoGrid}q) e clique para posicionar '${mob.nome}' (Esc cancela).`);
    this.minimize?.();
    ParasitaLandingPageApp._iniciarPreviewCanvas(scene, {
      largQ: mob.tamanhoGrid,
      altQ: mob.tamanhoGrid,
      corBorda: "#52b86a",
      comPorta: false,
      onConfirm: async (p) => {
        await posicionarMobiliaNaCenaBase(scene, { id: mob.id, name: mob.nome, type: "mobilia", img: mob.img }, {
          x: p.x,
          y: p.y,
          tamanhoGrid: mob.tamanhoGrid,
        });
        globalThis.ui?.notifications?.info?.(`Mobília '${mob.nome}' posicionada no local escolhido!`);
        this.maximize?.();
        this.render();
      },
      onCancel: () => {
        this.maximize?.();
      },
    });
  }

  static async _onRemoverMobilia(_ev, target) {
    if (!globalThis.game?.user?.isGM) {
      globalThis.ui?.notifications?.warn?.("Apenas o Mestre pode remover mobílias do mapa da Base.");
      return;
    }
    const scene = globalThis.canvas?.scene;
    const tileId = target?.dataset?.tileId;
    if (!scene || !tileId) return;
    await scene.deleteEmbeddedDocuments("Tile", [tileId]);
    globalThis.ui?.notifications?.info?.("Mobília removida do mapa.");
    this.render();
  }

  static _lerOpcoesComodo(el, fallbackImg = "", fallbackRot = 0) {
    const comParedes = el?.querySelector?.('[name="comParedes"]')?.checked ?? true;
    const comLuz = el?.querySelector?.('[name="comLuz"]')?.checked ?? true;
    const imgInput = String(el?.querySelector?.('[name="comodoImgCustom"]')?.value ?? fallbackImg ?? "").trim();
    const largCustom = Number(el?.querySelector?.('[name="comodoLarguraCustom"]')?.value || 0);
    const altCustom = Number(el?.querySelector?.('[name="comodoAlturaCustom"]')?.value || 0);
    const rotacao = Number(el?.querySelector?.('[name="comodoRotacao"]')?.value ?? fallbackRot ?? 0);
    return { comParedes, comLuz, imgCustom: imgInput, largCustom, altCustom, rotacao };
  }

  static _montarComodoComCustom(comodoBase, { imgCustom, largCustom, altCustom }) {
    return {
      ...comodoBase,
      largura: largCustom >= 2 ? largCustom : comodoBase.largura,
      altura: altCustom >= 2 ? altCustom : comodoBase.altura,
      ...(imgCustom ? { img: imgCustom } : {}),
    };
  }

  static async _onConstruirComodoCentro(_ev, target) {
    if (!globalThis.game?.user?.isGM) {
      globalThis.ui?.notifications?.warn?.("Apenas o Mestre pode construir cômodos no mapa da Base.");
      return;
    }
    const scene = globalThis.canvas?.scene;
    if (!scene) {
      globalThis.ui?.notifications?.warn?.("Ative uma cena de mapa primeiro.");
      return;
    }
    const cid = target?.dataset?.comodoId;
    const comodoBase = CATALOGO_COMODOS_MAPA_T20.find((c) => c.id === cid);
    if (!comodoBase) return;
    const opts = ParasitaLandingPageApp._lerOpcoesComodo(this.element, this.comodoImgCustom, this.comodoRotacao);
    this.comodoImgCustom = opts.imgCustom;
    this.comodoLarguraCustom = opts.largCustom;
    this.comodoAlturaCustom = opts.altCustom;
    this.comodoRotacao = opts.rotacao;
    const comodo = ParasitaLandingPageApp._montarComodoComCustom(comodoBase, opts);
    const existentes = (scene.tiles?.contents || []).filter((t) => t.flags?.[MODULE_ID]?.comodoConstruido).length;
    const grid = Number(scene.grid?.size || 50);
    const offset = existentes * grid;
    await construirComodoNaCenaBase(scene, comodo, {
      x: Math.round((scene.width || 2000) / 2) - Math.round((comodo.largura * grid) / 2) + offset,
      y: Math.round((scene.height || 2000) / 2) - Math.round((comodo.altura * grid) / 2) + offset,
      comParedes: opts.comParedes,
      comLuz: opts.comLuz,
      rotacao: opts.rotacao,
    });
    globalThis.ui?.notifications?.info?.(`Cômodo '${comodo.nome}' (${comodo.largura}×${comodo.altura}q, ${opts.rotacao}°) construído!`);
    this.render();
  }

  static async _onConstruirComodoClique(_ev, target) {
    if (!globalThis.game?.user?.isGM) {
      globalThis.ui?.notifications?.warn?.("Apenas o Mestre pode construir cômodos no mapa da Base.");
      return;
    }
    const scene = globalThis.canvas?.scene;
    const stage = globalThis.canvas?.stage;
    if (!scene || !stage) {
      globalThis.ui?.notifications?.warn?.("Abra um mapa ativo no canvas primeiro.");
      return;
    }
    const cid = target?.dataset?.comodoId;
    const comodoBase = CATALOGO_COMODOS_MAPA_T20.find((c) => c.id === cid);
    if (!comodoBase) return;
    const opts = ParasitaLandingPageApp._lerOpcoesComodo(this.element, this.comodoImgCustom, this.comodoRotacao);
    this.comodoImgCustom = opts.imgCustom;
    this.comodoLarguraCustom = opts.largCustom;
    this.comodoAlturaCustom = opts.altCustom;
    this.comodoRotacao = opts.rotacao;
    const comodo = ParasitaLandingPageApp._montarComodoComCustom(comodoBase, opts);

    globalThis.ui?.notifications?.info?.(
      `Mova o mouse para pré-visualizar '${comodo.nome}' (${comodo.largura}×${comodo.altura}q). Tecla R ou Shift+Scroll rotaciona 90° · Clique constrói · Esc cancela.`
    );
    this.minimize?.();

    ParasitaLandingPageApp._iniciarPreviewCanvas(scene, {
      largQ: comodo.largura,
      altQ: comodo.altura,
      rotacaoInicial: opts.rotacao,
      corBorda: comodo.corBorda,
      comPorta: opts.comParedes,
      onConfirm: async (p) => {
        await construirComodoNaCenaBase(scene, comodo, {
          x: p.x,
          y: p.y,
          comParedes: opts.comParedes,
          comLuz: opts.comLuz,
          rotacao: p.rotacao,
        });
        globalThis.ui?.notifications?.info?.(`Cômodo '${comodo.nome}' (${p.rotacao}°) construído!`);
        this.maximize?.();
        this.render();
      },
      onCancel: () => {
        this.maximize?.();
      },
    });
  }

  static async _onDemolirComodo(_ev, target) {
    if (!globalThis.game?.user?.isGM) {
      globalThis.ui?.notifications?.warn?.("Apenas o Mestre pode demolir cômodos no mapa da Base.");
      return;
    }
    const scene = globalThis.canvas?.scene;
    const buildId = target?.dataset?.buildId;
    if (!scene || !buildId) return;
    await demolirComodoNaCenaBase(scene, buildId);
    globalThis.ui?.notifications?.info?.("Cômodo demolido (Tile, Paredes e Luz removidos).");
    this.render();
  }

  static _onAbrirFaNexus() {
    if (!globalThis.game?.user?.isGM) {
      globalThis.ui?.notifications?.warn?.("Apenas o Mestre pode gerenciar assets externos da Base.");
      return;
    }
    const mod = globalThis.game?.modules?.get?.("fa-nexus");
    if (!mod?.active) {
      globalThis.ui?.notifications?.warn?.(
        "Módulo 'FA Nexus' (Forgotten Adventures) não está ativo. Instale em Add-on Modules → 'FA Nexus' (Verified v14)."
      );
      return;
    }
    const api = mod.api || globalThis.faNexus || globalThis.FANexus;
    if (typeof api?.open === "function") {
      api.open();
      return;
    }
    if (typeof api?.toggle === "function") {
      api.toggle();
      return;
    }
    // Fallback: aciona botão nativo do FA Nexus na barra lateral de controles se existir
    const btn = document.querySelector('[data-tool*="fa-nexus"], [data-control*="fa-nexus"], .fa-nexus-button');
    if (btn) {
      btn.click();
      return;
    }
    globalThis.ui?.notifications?.info?.(
      "FA Nexus está ativo! Abra o navegador do FA Nexus na barra de ferramentas de Tiles à esquerda para arrastar móveis, pisos e portas."
    );
  }

  static _onEscolherAssetExternoBase() {
    const FP = globalThis.foundry?.applications?.apps?.FilePicker?.implementation || globalThis.FilePicker;
    if (!FP) return;
    const pastaInicial =
      this.assetExternoImg ||
      (globalThis.game?.modules?.get?.("fa-nexus")?.active ? "modules/fa-nexus/" : "");
    new FP({
      type: "image",
      current: pastaInicial,
      callback: (caminho) => {
        if (!caminho) return;
        this.assetExternoImg = caminho;
        const baseName = decodeURIComponent(String(caminho).split("/").pop() || "").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
        if (baseName) this.assetExternoNome = baseName;
        this.render();
      },
    }).browse();
  }

  static async _onPosicionarAssetExternoClique() {
    if (!globalThis.game?.user?.isGM) {
      globalThis.ui?.notifications?.warn?.("Apenas o Mestre pode posicionar objetos no mapa da Base.");
      return;
    }
    const scene = globalThis.canvas?.scene;
    if (!scene) {
      globalThis.ui?.notifications?.warn?.("Abra um mapa ativo no canvas primeiro.");
      return;
    }
    const el = this.element;
    const img = String(el?.querySelector?.('[name="assetExternoImg"]')?.value || this.assetExternoImg || "").trim();
    if (!img) {
      globalThis.ui?.notifications?.warn?.("Selecione primeiro uma imagem (FA Nexus, 2-Minute Tabletop ou pasta local).");
      return;
    }
    const nome = String(el?.querySelector?.('[name="assetExternoNome"]')?.value || this.assetExternoNome || "Objeto").trim();
    const largQ = Math.max(1, Math.min(12, Number(el?.querySelector?.('[name="assetExternoLargQ"]')?.value || this.assetExternoLargQ || 1)));
    const altQ = Math.max(1, Math.min(12, Number(el?.querySelector?.('[name="assetExternoAltQ"]')?.value || this.assetExternoAltQ || 1)));
    this.assetExternoImg = img;
    this.assetExternoNome = nome;
    this.assetExternoLargQ = largQ;
    this.assetExternoAltQ = altQ;

    globalThis.ui?.notifications?.info?.(`Posicione '${nome}' (${largQ}×${altQ}q). Tecla R rotaciona 90° · Clique coloca · Esc cancela.`);
    this.minimize?.();
    ParasitaLandingPageApp._iniciarPreviewCanvas(scene, {
      largQ,
      altQ,
      rotacaoInicial: 0,
      corBorda: "#d9a441",
      comPorta: false,
      onConfirm: async (p) => {
        const grid = Number(scene.grid?.size || 50);
        const rot = ((Number(p.rotacao) || 0) % 360 + 360) % 360;
        const swap = rot === 90 || rot === 270;
        await scene.createEmbeddedDocuments("Tile", [
          {
            texture: { src: img, anchorX: 0, anchorY: 0 },
            x: p.x,
            y: p.y,
            width: Math.round((swap ? altQ : largQ) * grid),
            height: Math.round((swap ? largQ : altQ) * grid),
            rotation: rot,
            elevation: 0,
            sort: 20,
            flags: {
              [MODULE_ID]: {
                landingTile: true,
                mobiliaBase: true,
                mobiliaNome: nome,
                assetExterno: true,
              },
            },
          },
        ]);
        globalThis.ui?.notifications?.info?.(`Objeto '${nome}' posicionado no mapa!`);
        this.maximize?.();
        this.render();
      },
      onCancel: () => {
        this.maximize?.();
      },
    });
  }
}

/**
 * Detecta módulos externos de móveis, tiles e mapas ativos no Foundry VTT
 * (Forgotten Adventures FA Nexus / FA Battlemaps, Baileywiki, Moulinette).
 * Função pura para cobertura de testes unitários.
 */
export function detectarModulosAssetsBase(modulesMap = null) {
  const mods = modulesMap || globalThis.game?.modules;
  const ativo = (id) => Boolean(mods?.get?.(id)?.active);
  const faNexus = ativo("fa-nexus");
  const faBattlemaps = ativo("fa-battlemaps") || ativo("FA_Battlemaps");
  const baileywiki = ativo("baileywiki-maps") || ativo("baileywiki-maps-premium");
  const moulinette = ativo("moulinette-tiles") || ativo("moulinette");
  return {
    faNexus,
    faBattlemaps,
    baileywiki,
    moulinette,
    algumAtivo: faNexus || faBattlemaps || baileywiki || moulinette,
  };
}

export const SETTING_LANDING_PAGE_CONFIG = "landingPageConfig";

export const CONFIG_LANDING_PAGE_PADRAO = Object.freeze({
  perfilAtual: "home_tormenta_desktop",
  bgHomeCustom: "",
  editorAlvoCarta: "todas",
  formatoCartaGlobal: "padrao",
  cartaEstiloMapa: "baralho_t20",
  cartaImgCustom: "",
  molduraOverlayCarta: "nenhuma",
  ocultarTokenCarta: false,
  ajusteRetratoCarta: "medalhao",
  configCartasPorAtor: {},
  filtrarPjsAtivo: false,
  pjsSelecionadosIds: [],
  exibirBotoesRodape: true,
  comodoImgCustom: "",
  comodoLarguraCustom: 0,
  comodoAlturaCustom: 0,
  comodoRotacao: 0,
  assetExternoImg: "",
  assetExternoNome: "Mobília / Porta Custom",
  assetExternoLargQ: 1,
  assetExternoAltQ: 1,
});

export function lerConfigLandingPage(salvoOpcional = null) {
  let salvo = salvoOpcional;
  if (!salvo) {
    try {
      salvo = globalThis.game?.settings?.get?.(MODULE_ID, SETTING_LANDING_PAGE_CONFIG) || null;
    } catch {
      salvo = null;
    }
  }
  return {
    ...CONFIG_LANDING_PAGE_PADRAO,
    ...(salvo && typeof salvo === "object" ? salvo : {}),
  };
}

export async function salvarConfigLandingPage(parcial = {}) {
  const atual = lerConfigLandingPage();
  const proximo = { ...atual, ...(parcial || {}) };
  try {
    if (globalThis.game?.user?.isGM && globalThis.game?.settings?.set) {
      await globalThis.game.settings.set(MODULE_ID, SETTING_LANDING_PAGE_CONFIG, proximo);
    }
  } catch {
    // Ignora caso settings ainda não estejam registradas (ex.: testes)
  }
  return proximo;
}

export function abrirLandingPageT20(perfilInicial = null) {
  const app = new ParasitaLandingPageApp(perfilInicial);
  app.render({ force: true });
  return app;
}
