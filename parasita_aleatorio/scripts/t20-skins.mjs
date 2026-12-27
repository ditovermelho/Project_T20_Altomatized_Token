/**
 * ParasitaAleatório — Sistema de Skins para Fichas e Chat (`t20-skins.mjs`)
 *
 * Catálogo completo de Skins T20 (28 opções oficiais):
 *  - Padrão do Sistema + 3 Temas Clássicos (Rubi da Tormenta com FundoDeTela-Tormenta-Desktop, Obsidiana & Ouro, Pergaminho de Arton).
 *  - 4 Fichas Estilizadas (Combatente, Conjurador Arcano, Conjurador Divino, Especialista) — estética bico-de-pena fiel aos PDFs oficiais.
 *  - 20 Deuses Maiores do Panteão de Arton — cada um com paleta auditada e Símbolo Sagrado oficial no fundo.
 *
 * 100% compatível com Foundry VTT v14 (`renderActorSheetV2`, `renderActorSheet`, `renderChatMessageHTML`).
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";

export const SETTING_SKIN_GLOBAL_T20 = "skinGlobalT20";
export const FLAG_SKIN_FICHA = "skinFicha";
export const FLAG_SKIN_CUSTOM = "skinCustom";
export const FLAG_MOLDURA_ESTILO = "molduraEstilo";
export const FLAG_ESTILO_CARTA = "estiloCarta";

const BASE_MOLDURAS = `/modules/${MODULE_ID}/parasita_aleatorio/assets/molduras`;
const BASE_ESTILOS = `/modules/${MODULE_ID}/img/estilos`;

/**
 * 4 Padrões Estéticos de Geração de Cartas de Personagens / Classes (Landing Page & Ficha):
 *  - `baralho_t20`: Baralho Oficial T20 (arco rubi facetado + medalhão circular + faixa escura)
 *  - `art_nouveau_foil`: Art Nouveau Dourada (Identity V — arco dourado, fundo losangular, fita flutuante)
 *  - `taro_xilogravura`: Tarô Vintage Xilogravura (The Sun — borda preta gravada, numeral romano, auréola solar)
 *  - `vitral_ocultista`: Vitral Ocultista / Grimório (The Fool / Temperance — obsidiana, arco bronze, halo astrolábio)
 */
export const CATALOGO_ESTILOS_CARTA_T20 = {
  baralho_t20: { id: "baralho_t20", nome: "Baralho Oficial T20 (Arco & Medalhão)", numeral: "T20" },
  art_nouveau_foil: { id: "art_nouveau_foil", nome: "Art Nouveau Dourada (Colecionador)", numeral: "✦" },
  taro_xilogravura: { id: "taro_xilogravura", nome: "Tarô Vintage Xilogravura (Arcano Maior)", numeral: "XIX" },
  vitral_ocultista: { id: "vitral_ocultista", nome: "Vitral Ocultista / Grimório (Místico)", numeral: "XIV" },
};

export function obterEstiloCartaDoAtor(actor) {
  const id = String(actor?.flags?.[MODULE_ID]?.[FLAG_ESTILO_CARTA] || "baralho_t20").trim();
  return CATALOGO_ESTILOS_CARTA_T20[id] || CATALOGO_ESTILOS_CARTA_T20.baralho_t20;
}

/**
 * 11 estilos de Moldura de Carta / Ficha (100% adaptáveis às cores da Skin):
 *  - 5 Vetoriais SVG 9-slice (zero distorção em qualquer proporção de ficha/carta):
 *    Baralho Clássico T20, Tarô Astral, Gótico Catedral, Rúnico Arcano, Heráldico Imperial.
 *  - 6 Máscaras Ornamentais WebP (processadas de assets/img/para processar/).
 */
export const CATALOGO_MOLDURAS_T20 = {
  baralho_t20: { id: "baralho_t20", nome: "Baralho Oficial T20 (Facetada Esculpida SVG)", tipo: "svg_corners", maskUrl: "", cornerUrl: "" },
  taro_astral: { id: "taro_astral", nome: "Tarô Astral (Astrolábio, Luas & Estrelas)", tipo: "svg_corners", maskUrl: "", cornerUrl: "" },
  gotico_catedral: { id: "gotico_catedral", nome: "Gótico Catedral (Rosáceas & Arcos Ogivais)", tipo: "svg_corners", maskUrl: "", cornerUrl: "" },
  runico_arcano: { id: "runico_arcano", nome: "Rúnico Arcano (Círculos & Runas Mágicas)", tipo: "svg_corners", maskUrl: "", cornerUrl: "" },
  heraldico_imperial: { id: "heraldico_imperial", nome: "Heráldico Imperial (Brasão & Cantoneiras)", tipo: "svg", maskUrl: "", cornerUrl: "" },
  floral_art_nouveau: { id: "floral_art_nouveau", nome: "Floral Botânico (Lírios & Ramos Art Nouveau)", tipo: "svg_corners", maskUrl: "", cornerUrl: "" },
  corvo_galhos: { id: "corvo_galhos", nome: "Corvos & Vinhas (Ravenswatch SVG)", tipo: "svg_corners", maskUrl: "", cornerUrl: "" },
  hollow_knight: { id: "hollow_knight", nome: "Hollow Knight — Hallownest (SVG)", tipo: "svg_corners", maskUrl: "", cornerUrl: "" },
  arabesco_simetrico: { id: "arabesco_simetrico", nome: "Arabesco Real (Volutas Simétricas SVG)", tipo: "svg_corners", maskUrl: "", cornerUrl: "" },
  coroa_vitoriana: { id: "coroa_vitoriana", nome: "Coroa Vitoriana (Coroa & Arabescos SVG)", tipo: "svg_corners", maskUrl: "", cornerUrl: "" },
  barroca_real: { id: "barroca_real", nome: "Barroca Real (Cantos Ornamentais)", tipo: "mask", maskUrl: `${BASE_MOLDURAS}/moldura_barroca_real.webp`, cornerUrl: `${BASE_MOLDURAS}/canto_barroca_real.webp` },
  filigrana_diagonal: { id: "filigrana_diagonal", nome: "Filigrana Floral (Cantos Ornamentais)", tipo: "mask", maskUrl: `${BASE_MOLDURAS}/moldura_filigrana_diagonal.webp`, cornerUrl: `${BASE_MOLDURAS}/canto_filigrana_diagonal.webp` },
  art_nouveau: { id: "art_nouveau", nome: "Art Nouveau Mucha (Cantos Ornamentais)", tipo: "mask", maskUrl: `${BASE_MOLDURAS}/moldura_art_nouveau.webp`, cornerUrl: `${BASE_MOLDURAS}/canto_art_nouveau.webp` },
};

const ALIAS_MOLDURAS_LEGADAS = {
  vinhas_corvo: "corvo_galhos",
  pergaminho_pena: "baralho_t20",
};

export function obterMolduraDoAtor(actor) {
  const raw = String(actor?.flags?.[MODULE_ID]?.[FLAG_MOLDURA_ESTILO] || "baralho_t20").trim();
  const id = ALIAS_MOLDURAS_LEGADAS[raw] || raw;
  return CATALOGO_MOLDURAS_T20[id] || CATALOGO_MOLDURAS_T20.baralho_t20;
}

/**
 * 15 paletas harmônicas baseadas na Teoria das Cores (2 e 3 cores) para Skin Customizada com Retrato do Jogador.
 */
export const PALETAS_TEORIA_CORES_T20 = {
  comp_cobalto_ambar: { id: "comp_cobalto_ambar", grupo: "Complementares (2 cores)", nome: "Cobalto & Âmbar", tone: "dark", bg: "#0e1628", accent: "#f0a432", border: "#3462a8" },
  comp_carmesim_esmeralda: { id: "comp_carmesim_esmeralda", grupo: "Complementares (2 cores)", nome: "Carmesim & Esmeralda", tone: "dark", bg: "#1a0c10", accent: "#39c47f", border: "#a8293b" },
  comp_indigo_ouro: { id: "comp_indigo_ouro", grupo: "Complementares (2 cores)", nome: "Índigo & Ouro Solar", tone: "dark", bg: "#121029", accent: "#e8b941", border: "#4d4699" },
  comp_purpura_jade: { id: "comp_purpura_jade", grupo: "Complementares (2 cores)", nome: "Púrpura & Jade", tone: "dark", bg: "#1a0f24", accent: "#45d49c", border: "#7e3fa8" },

  analoga_brasa_rubi_ouro: { id: "analoga_brasa_rubi_ouro", grupo: "Análogas (3 cores)", nome: "Brasa, Rubi & Ouro", tone: "dark", bg: "#1c0b0b", accent: "#f29d35", border: "#b32d32" },
  analoga_abismo_safira_ciano: { id: "analoga_abismo_safira_ciano", grupo: "Análogas (3 cores)", nome: "Abismo, Safira & Ciano", tone: "dark", bg: "#091524", accent: "#3fd6e8", border: "#265c96" },
  analoga_floresta_musgo_lima: { id: "analoga_floresta_musgo_lima", grupo: "Análogas (3 cores)", nome: "Floresta, Musgo & Lima", tone: "dark", bg: "#0d1a11", accent: "#88d44c", border: "#357845" },
  analoga_ametista_violeta_rosa: { id: "analoga_ametista_violeta_rosa", grupo: "Análogas (3 cores)", nome: "Ametista, Violeta & Rosa", tone: "dark", bg: "#170e21", accent: "#ed5c9c", border: "#6d42a6" },

  triade_heroica: { id: "triade_heroica", grupo: "Tríades (3 cores)", nome: "Rubi, Ouro & Safira (Heróico)", tone: "dark", bg: "#141224", accent: "#ebb434", border: "#b83344" },
  triade_arcana: { id: "triade_arcana", grupo: "Tríades (3 cores)", nome: "Esmeralda, Púrpura & Laranja (Arcano)", tone: "dark", bg: "#121a18", accent: "#f08432", border: "#7d45a8" },
  triade_mistica: { id: "triade_mistica", grupo: "Tríades (3 cores)", nome: "Ciano, Magenta & Ouro (Místico)", tone: "dark", bg: "#101624", accent: "#e854a6", border: "#32a8b8" },

  dividida_vinho_turquesa_ambar: { id: "dividida_vinho_turquesa_ambar", grupo: "Complementar Dividida (3 cores)", nome: "Vinho, Turquesa & Âmbar", tone: "dark", bg: "#1c0d14", accent: "#39c9c4", border: "#c78632" },
  dividida_noite_prata_carmesim: { id: "dividida_noite_prata_carmesim", grupo: "Complementar Dividida (3 cores)", nome: "Noite, Prata & Carmesim", tone: "dark", bg: "#10131c", accent: "#e04152", border: "#7486a3" },

  clara_pergaminho_sepia_bordo: { id: "clara_pergaminho_sepia_bordo", grupo: "Claras & Pergaminho (2–3 cores)", nome: "Pergaminho, Sépia & Bordô", tone: "light", bg: "#f5eedc", accent: "#8c1d18", border: "#9c7e4e" },
  clara_marfim_safira_ouro: { id: "clara_marfim_safira_ouro", grupo: "Claras & Pergaminho (2–3 cores)", nome: "Marfim, Safira & Ouro", tone: "light", bg: "#f2f4f8", accent: "#1f4e8c", border: "#b88a32" },

  blood_moon: { id: "blood_moon", grupo: "Temáticas Celestiais & Florais (2–3 cores)", nome: "Blood Moon", tone: "dark", bg: "#14070a", accent: "#e63244", border: "#8f2436" },
  purple_moon: { id: "purple_moon", grupo: "Temáticas Celestiais & Florais (2–3 cores)", nome: "Purple Moon", tone: "dark", bg: "#120b21", accent: "#b36bff", border: "#5d3c94" },
  frost_moon: { id: "frost_moon", grupo: "Temáticas Celestiais & Florais (2–3 cores)", nome: "Frost Moon", tone: "dark", bg: "#0a1524", accent: "#7ae6ff", border: "#3d789e" },
  dark_sun: { id: "dark_sun", grupo: "Temáticas Celestiais & Florais (2–3 cores)", nome: "Dark Sun", tone: "dark", bg: "#170d08", accent: "#f59b23", border: "#8f3418" },
  purple_galaxy: { id: "purple_galaxy", grupo: "Temáticas Celestiais & Florais (2–3 cores)", nome: "Purple Galaxy", tone: "dark", bg: "#0c081a", accent: "#d95cff", border: "#4c52a8" },
  sakura: { id: "sakura", grupo: "Temáticas Celestiais & Florais (2–3 cores)", nome: "Sakura", tone: "light", bg: "#fbf2f5", accent: "#cf4272", border: "#9e6c7c" },
  jardim_lavender: { id: "jardim_lavender", grupo: "Temáticas Celestiais & Florais (2–3 cores)", nome: "Jardim de Lavender", tone: "light", bg: "#f4f0fa", accent: "#6b46b8", border: "#6d8f72" },
};

const BASE_SIMBOLOS = "/modules/t20-extras/img/Simbolos%20deuses";
const BASE_VINHETAS = "/modules/t20-extras/img/Extraidas%20dos%20Livros/Fichas%20Estilizadas";

function _simboloUrl(arquivo) {
  return `url('${BASE_SIMBOLOS}/${encodeURIComponent(arquivo)}')`;
}

function _wallpaperSkin({ id, nome, arquivo, descricao, tone = "dark", fit = "cover", bg, surface, accent, border, text, muted, chatBg }) {
  const isLight = tone === "light";
  return {
    id,
    grupo: "papeis_parede",
    kind: "wallpaper",
    tone,
    nome,
    descricao,
    vars: {
      "--t20-skin-bg": bg,
      "--t20-skin-surface": surface || (isLight ? "rgba(250, 247, 240, 0.86)" : "rgba(18, 16, 26, 0.82)"),
      "--t20-skin-accent": accent,
      "--t20-skin-border": border,
      "--t20-skin-text": text || (isLight ? "#1c1816" : "#f4f2f7"),
      "--t20-skin-muted": muted || (isLight ? "#5a5049" : "#b8b4c9"),
      "--t20-skin-chat-bg": chatBg || bg,
      "--t20-skin-header-bg": bg,
      "--t20-skin-header-text": text || (isLight ? "#1c1816" : "#f4f2f7"),
      "--t20-skin-bg-image": `url('${BASE_ESTILOS}/${encodeURIComponent(arquivo)}')`,
      "--t20-skin-bg-size": fit,
    },
  };
}

function _gerarEmblemaClasseSvg(id, accent, border) {
  const shapes = {
    classe_arcanista: `<circle cx="60" cy="60" r="44" fill="none" stroke="${accent}" stroke-width="3"/><polygon points="60,12 100,84 20,84" fill="none" stroke="${border}" stroke-width="3"/><polygon points="60,108 100,36 20,36" fill="none" stroke="${accent}" stroke-width="2.5"/><circle cx="60" cy="60" r="10" fill="${accent}"/>`,
    classe_arcanista_bruxo: `<circle cx="60" cy="44" r="24" fill="none" stroke="${accent}" stroke-width="3.5"/><path d="M44,44 C50,32 70,32 76,44 C70,56 50,56 44,44 Z" fill="none" stroke="${border}" stroke-width="2.5"/><circle cx="60" cy="44" r="6" fill="${accent}"/><path d="M56,68 L64,68 L68,108 L52,108 Z" fill="${border}"/><path d="M32,26 C44,10 76,10 88,26" fill="none" stroke="${accent}" stroke-width="2.5" stroke-dasharray="5 4"/>`,
    classe_arcanista_feiticeiro: `<path d="M60,12 C78,34 94,48 88,76 C84,96 72,106 60,108 C48,106 36,96 32,76 C26,48 42,34 60,12 Z" fill="none" stroke="${accent}" stroke-width="4"/><path d="M60,34 C70,50 76,62 70,80 C66,90 54,90 50,80 C44,62 50,50 60,34 Z" fill="${border}" fill-opacity="0.65" stroke="${accent}" stroke-width="2"/><polygon points="60,46 66,64 60,76 54,64" fill="${accent}"/>`,
    classe_arcanista_mago: `<path d="M20,32 C34,26 48,28 60,36 C72,28 86,26 100,32 L100,92 C86,86 72,88 60,96 C48,88 34,86 20,92 Z" fill="none" stroke="${accent}" stroke-width="3.8"/><line x1="60" y1="36" x2="60" y2="96" stroke="${border}" stroke-width="3"/><path d="M30,48 L50,48 M30,60 L50,60 M30,72 L46,72 M70,48 L90,48 M70,60 L90,60 M74,72 L90,72" stroke="${border}" stroke-width="2.2"/><polygon points="60,10 64,20 74,22 64,24 60,32 56,24 46,22 56,20" fill="${accent}"/>`,
    classe_barbaro: `<path d="M56,14 L64,14 L64,106 L56,106 Z" fill="${border}"/><path d="M60,26 C88,16 106,26 104,56 C90,62 76,58 60,48 C44,58 30,62 16,56 C14,26 32,16 60,26 Z" fill="none" stroke="${accent}" stroke-width="4.5"/><path d="M26,34 L48,40 M94,34 L72,40" stroke="${border}" stroke-width="3"/>`,
    classe_bardo: `<path d="M40,98 C24,78 24,48 44,36 L56,14 L64,14 L76,36 C96,48 96,78 80,98 Z" fill="none" stroke="${accent}" stroke-width="4"/><circle cx="60" cy="64" r="10" fill="none" stroke="${border}" stroke-width="3"/><line x1="56" y1="20" x2="56" y2="94" stroke="${border}" stroke-width="1.8"/><line x1="64" y1="20" x2="64" y2="94" stroke="${border}" stroke-width="1.8"/>`,
    classe_bucaneiro: `<circle cx="60" cy="60" r="36" fill="none" stroke="${border}" stroke-width="3"/><polygon points="60,10 68,52 110,60 68,68 60,110 52,68 10,60 52,52" fill="none" stroke="${accent}" stroke-width="3.2"/><path d="M36,84 C52,64 68,50 92,30" stroke="${accent}" stroke-width="4.5" stroke-linecap="round"/><circle cx="60" cy="60" r="7" fill="${border}"/>`,
    classe_cacador: `<path d="M34,16 C82,30 82,90 34,104" fill="none" stroke="${border}" stroke-width="5"/><line x1="34" y1="16" x2="34" y2="104" stroke="${accent}" stroke-width="2"/><line x1="18" y1="60" x2="102" y2="60" stroke="${accent}" stroke-width="4"/><polygon points="108,60 90,50 94,60 90,70" fill="${accent}"/><path d="M24,52 L16,60 L24,68" fill="none" stroke="${border}" stroke-width="2.5"/>`,
    classe_cavaleiro: `<path d="M24,18 L96,18 L92,68 C88,92 72,104 60,110 C48,104 32,92 28,68 Z" fill="none" stroke="${accent}" stroke-width="4"/><path d="M60,22 L60,104 M30,54 L90,54" stroke="${border}" stroke-width="3.5"/><path d="M44,34 L60,24 L76,34" fill="none" stroke="${accent}" stroke-width="3"/>`,
    classe_clerigo: `<circle cx="60" cy="60" r="28" fill="none" stroke="${border}" stroke-width="3"/><path d="M54,12 L66,12 L66,48 L102,48 L102,60 L66,60 L66,108 L54,108 L54,60 L18,60 L18,48 L54,48 Z" fill="none" stroke="${accent}" stroke-width="3.5"/>`,
    classe_druida: `<path d="M60,108 L60,26 M60,26 C92,34 98,66 60,92 C22,66 28,34 60,26 Z" fill="none" stroke="${accent}" stroke-width="3.8"/><path d="M32,14 C34,26 42,32 52,32 M88,14 C86,26 78,32 68,32" fill="none" stroke="${border}" stroke-width="3.5" stroke-linecap="round"/>`,
    classe_frade: `<rect x="24" y="24" width="72" height="72" rx="6" fill="none" stroke="${border}" stroke-width="4"/><line x1="60" y1="24" x2="60" y2="96" stroke="${border}" stroke-width="3"/><path d="M40,48 L80,48 M60,34 L60,78" stroke="${accent}" stroke-width="4"/>`,
    classe_guerreiro: `<path d="M24,96 L96,24 M96,96 L24,24" stroke="${accent}" stroke-width="5.5" stroke-linecap="round"/><path d="M34,74 L46,86 M86,74 L74,86" stroke="${border}" stroke-width="4"/><path d="M42,36 L78,36 L74,68 C72,80 66,88 60,92 C54,88 48,80 46,68 Z" fill="none" stroke="${border}" stroke-width="3.2"/>`,
    classe_inventor: `<circle cx="60" cy="60" r="34" fill="none" stroke="${accent}" stroke-width="8" stroke-dasharray="12 8"/><circle cx="60" cy="60" r="18" fill="none" stroke="${border}" stroke-width="3.5"/><path d="M54,42 L66,42 L66,54 L76,72 L44,72 L54,54 Z" fill="${accent}" fill-opacity="0.7"/>`,
    classe_ladino: `<path d="M24,96 L78,24 L60,52 Z M96,96 L42,24 L60,52 Z" fill="none" stroke="${accent}" stroke-width="3.5" stroke-linejoin="round"/><path d="M36,78 Q60,56 84,78 Q60,96 36,78 Z" fill="none" stroke="${border}" stroke-width="3"/><circle cx="60" cy="78" r="5" fill="${accent}"/>`,
    classe_lutador: `<circle cx="60" cy="60" r="42" fill="none" stroke="${accent}" stroke-width="3.5" stroke-dasharray="18 6"/><path d="M34,68 C34,44 46,36 60,36 C74,36 86,44 86,68 C86,84 74,90 60,90 C46,90 34,84 34,68 Z" fill="none" stroke="${border}" stroke-width="4"/><path d="M44,56 L76,56 M48,70 L72,70" stroke="${accent}" stroke-width="3.5"/>`,
    classe_nobre: `<path d="M20,84 L16,36 L44,56 L60,22 L76,56 L104,36 L100,84 Z" fill="none" stroke="${accent}" stroke-width="4" stroke-linejoin="round"/><rect x="20" y="84" width="80" height="12" rx="3" fill="${border}"/><circle cx="60" cy="18" r="4" fill="${accent}"/>`,
    classe_paladino: `<path d="M60,12 L60,104 M36,78 L84,78" stroke="${accent}" stroke-width="5"/><path d="M60,36 C32,20 14,34 18,62 C32,54 46,56 60,64 C74,56 88,54 102,62 C106,34 88,20 60,36 Z" fill="none" stroke="${border}" stroke-width="3.5"/>`,
    classe_treinador: `<ellipse cx="60" cy="74" rx="22" ry="18" fill="none" stroke="${accent}" stroke-width="4"/><circle cx="34" cy="48" r="9" fill="none" stroke="${border}" stroke-width="3.5"/><circle cx="52" cy="36" r="9" fill="none" stroke="${border}" stroke-width="3.5"/><circle cx="70" cy="36" r="9" fill="none" stroke="${border}" stroke-width="3.5"/><circle cx="86" cy="48" r="9" fill="none" stroke="${border}" stroke-width="3.5"/>`,
  };
  const body = shapes[id] || `<polygon points="60,12 104,60 60,108 16,60" fill="none" stroke="${accent}" stroke-width="4"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">${body}</svg>`;
  return `url('data:image/svg+xml,${encodeURIComponent(svg)}')`;
}

function _classeSkin({ id, nome, subtitulo, tone = "dark", bg, surface, accent, border, text, muted }) {
  const isLight = tone === "light";
  return {
    id,
    grupo: "classes",
    kind: "classe",
    tone,
    nome: `Carta de Classe: ${nome}`,
    descricao: `${subtitulo} — paleta temática de carta T20 para ${nome}.`,
    vars: {
      "--t20-skin-bg": bg,
      "--t20-skin-surface": surface || (isLight ? "rgba(252, 248, 238, 0.9)" : "rgba(22, 18, 30, 0.86)"),
      "--t20-skin-accent": accent,
      "--t20-skin-border": border,
      "--t20-skin-text": text || (isLight ? "#221912" : "#f5f1eb"),
      "--t20-skin-muted": muted || (isLight ? "#5e4c3b" : "#c4b9ae"),
      "--t20-skin-chat-bg": bg,
      "--t20-skin-header-bg": bg,
      "--t20-skin-header-text": text || (isLight ? "#221912" : "#f5f1eb"),
      "--t20-skin-watermark": _gerarEmblemaClasseSvg(id, accent, border),
    },
  };
}

function _deusSkin({ id, nome, titulo, simbolo, tone = "dark", bg, surface, accent, border, text, muted, chatBg }) {
  return {
    id,
    grupo: "deuses",
    kind: "deus",
    tone,
    nome,
    descricao: `${titulo} — paleta temática com Símbolo Sagrado de ${nome} no fundo.`,
    simbolo,
    vars: {
      "--t20-skin-bg": bg,
      "--t20-skin-surface": surface,
      "--t20-skin-accent": accent,
      "--t20-skin-border": border,
      "--t20-skin-text": text,
      "--t20-skin-muted": muted,
      "--t20-skin-chat-bg": chatBg || bg,
      "--t20-skin-header-bg": surface,
      "--t20-skin-header-text": text,
      "--t20-skin-watermark": _simboloUrl(simbolo),
      "--t20-skin-watermark-opacity": tone === "light" ? "0.22" : "0.24",
      "--t20-skin-watermark-blend": tone === "light" ? "multiply" : "normal",
    },
  };
}

export const CATALOGO_SKINS_T20 = {
  padrao: {
    id: "padrao",
    grupo: "classicos",
    kind: "padrao",
    tone: "light",
    nome: "Padrão do Sistema",
    descricao: "Restaura a aparência padrão limpa do Tormenta 20 (sem overrides de skin).",
    vars: {},
  },
  rubi_tormenta: {
    id: "rubi_tormenta",
    grupo: "classicos",
    kind: "wallpaper",
    tone: "dark",
    nome: "Rubi da Tormenta",
    descricao: "Carmesim sombrio com o wallpaper oficial FundoDeTela-Tormenta-Desktop no fundo.",
    vars: {
      "--t20-skin-bg": "#16090c",
      "--t20-skin-surface": "rgba(34, 13, 19, 0.88)",
      "--t20-skin-accent": "#e84152",
      "--t20-skin-border": "#8c2230",
      "--t20-skin-text": "#f7ecee",
      "--t20-skin-muted": "#cfa8ae",
      "--t20-skin-chat-bg": "#1d0b10",
      "--t20-skin-header-bg": "#240c12",
      "--t20-skin-header-text": "#f7ecee",
      "--t20-skin-bg-image": "url('/modules/t20-extras/img/FundoDeTela-Tormenta-Desktop.webp')",
    },
  },
  obsidiana_dourada: {
    id: "obsidiana_dourada",
    grupo: "classicos",
    kind: "tema",
    tone: "dark",
    nome: "Obsidiana & Ouro",
    descricao: "Tema noturno elegante em obsidiana com detalhes dourados (estilo Arton clássico).",
    vars: {
      "--t20-skin-bg": "#121318",
      "--t20-skin-surface": "#1c1e26",
      "--t20-skin-accent": "#d4a64a",
      "--t20-skin-border": "#6b5526",
      "--t20-skin-text": "#f1eee6",
      "--t20-skin-muted": "#b4ad9c",
      "--t20-skin-chat-bg": "#171920",
      "--t20-skin-header-bg": "#191b22",
      "--t20-skin-header-text": "#f1eee6",
    },
  },
  pergaminho_arton: {
    id: "pergaminho_arton",
    grupo: "classicos",
    kind: "pergaminho",
    tone: "light",
    nome: "Pergaminho de Arton",
    descricao: "Pergaminho antigo em sépia com fundo ilustrado de pergaminho, pena e tinteiro.",
    vars: {
      "--t20-skin-bg": "#f4ecd8",
      "--t20-skin-surface": "rgba(251, 246, 233, 0.88)",
      "--t20-skin-accent": "#8c1d18",
      "--t20-skin-border": "#9e8356",
      "--t20-skin-text": "#231810",
      "--t20-skin-muted": "#594735",
      "--t20-skin-chat-bg": "#f7f0de",
      "--t20-skin-header-bg": "#ebe0c7",
      "--t20-skin-header-text": "#231810",
      "--t20-skin-watermark": `url('${BASE_MOLDURAS}/moldura_pergaminho_pena.webp')`,
    },
  },
  carta_t20: {
    id: "carta_t20",
    grupo: "classicos",
    kind: "carta_t20",
    tone: "light",
    nome: "Carta Oficial T20 (Baralho de Personagens)",
    descricao: "Fidelidade total aos Baralhos Oficiais T20: pergaminho claro, faixa vinho escura no nome e bordas rubi-sangue.",
    vars: {
      "--t20-skin-bg": "#ece3d2",
      "--t20-skin-surface": "#f7f1e3",
      "--t20-skin-accent": "#9e141b",
      "--t20-skin-border": "#6e0e14",
      "--t20-skin-text": "#1f1414",
      "--t20-skin-muted": "#5c3f41",
      "--t20-skin-chat-bg": "#f5efe5",
      "--t20-skin-header-bg": "#24060a",
      "--t20-skin-header-text": "#faf4ed",
    },
  },
  // Papéis de Parede & Jogos (img/estilos/)
  ravenswatch: _wallpaperSkin({ id: "ravenswatch", nome: "Ravenswatch (Corvo Crepuscular)", arquivo: "Ravenswatch.webp", descricao: "Estética Ravenswatch: violeta crepuscular, âmbar alquímico e névoa ciano.", fit: "contain", bg: "#14101f", accent: "#e87a38", border: "#7b5cc4" }),
  cavaleiro_vazio: _wallpaperSkin({ id: "cavaleiro_vazio", nome: "Cavaleiro Vazio (Hollow Knight)", arquivo: "Cavaleiro Vazio.webp", descricao: "Estética Hollow Knight / Hallownest: abismo negro, marfim pálido e aura etérea.", fit: "contain", bg: "#080b12", accent: "#ede7d9", border: "#4d89b3" }),
  corvo_viajante: _wallpaperSkin({ id: "corvo_viajante", nome: "Corvo Viajante (Nanquim)", arquivo: "Corvo Viajante.webp", descricao: "Papel nanquim claro com corvo viajante e talismãs.", tone: "light", fit: "contain", bg: "#f2efe9", accent: "#1e1b18", border: "#78716a" }),
  constelacao_dados: _wallpaperSkin({ id: "constelacao_dados", nome: "Constelação dos Dados", arquivo: "Constelacao dos Dados.webp", descricao: "Órbita cósmica de dados poliedros em chama dourada.", fit: "contain", bg: "#090d14", accent: "#f5a623", border: "#3d7899" }),
  navio_sangrento: _wallpaperSkin({ id: "navio_sangrento", nome: "Navio Sangrento", arquivo: "Navio Sangrento.webp", descricao: "Galeão pirata de velas carmesim em mar tempestuoso.", bg: "#10141a", accent: "#e63946", border: "#6b7c8a" }),
  katana_sakura: _wallpaperSkin({ id: "katana_sakura", nome: "Katana Sakura", arquivo: "Katana Sakura.webp", descricao: "Lâmina oriental envolta em pétalas de cerejeira neon.", fit: "contain", bg: "#0d0914", accent: "#ff4d79", border: "#47a8bd" }),
  cranios_rosas_violetas: _wallpaperSkin({ id: "cranios_rosas_violetas", nome: "Crânios e Rosas Violetas", arquivo: "Cranios e Rosas Violetas.webp", descricao: "Gótico floral sombrio com rosas púrpura e ossos antigos.", bg: "#110e17", accent: "#a870f0", border: "#8f8474" }),
  galeao_corais: _wallpaperSkin({ id: "galeao_corais", nome: "Galeão dos Corais", arquivo: "Galeao dos Corais.webp", descricao: "Navio fantástico submerso em recifes dourados e turquesa.", bg: "#0a1c2e", accent: "#f4c24f", border: "#30a8c4" }),
  flor_no_frasco: _wallpaperSkin({ id: "flor_no_frasco", nome: "Flor no Frasco", arquivo: "Flor no Frasco.webp", descricao: "Ramo de cerejeira rubi preservado em frasco alquímico.", fit: "contain", bg: "#18141f", accent: "#e8485f", border: "#8f3d4d" }),
  koi_yin_yang: _wallpaperSkin({ id: "koi_yin_yang", nome: "Koi Yin Yang", arquivo: "Koi Yin Yang.webp", descricao: "Carpas branca e negra sobre sol carmesim em pedra grafite.", fit: "contain", bg: "#141416", accent: "#d92626", border: "#b8b8be" }),
  arvore_violeta_nuvens: _wallpaperSkin({ id: "arvore_violeta_nuvens", nome: "Árvore Violeta nas Nuvens", arquivo: "Arvore Violeta nas Nuvens.webp", descricao: "Gravura bico-de-pena de árvore púrpura acima das nuvens.", bg: "#15121d", accent: "#a675e8", border: "#8f8a9c" }),
  olhos_rosas_tormenta: _wallpaperSkin({ id: "olhos_rosas_tormenta", nome: "Olhos e Rosas da Tormenta", arquivo: "Olhos e Rosas da Tormenta.webp", descricao: "Padrão rubro aberrante de olhos e rosas da Tormenta.", bg: "#140407", accent: "#e62236", border: "#7a121e" }),
  catedral_rosas: _wallpaperSkin({ id: "catedral_rosas", nome: "Catedral das Rosas", arquivo: "Catedral das Rosas.webp", descricao: "Alameda de rosas rubras levando a uma catedral gótica.", bg: "#1c0b12", accent: "#f04a68", border: "#b5697b" }),
  eclipse_cerejeira: _wallpaperSkin({ id: "eclipse_cerejeira", nome: "Eclipse da Cerejeira", arquivo: "Eclipse da Cerejeira.webp", descricao: "Cerejeira rubra e branca diante de um eclipse prateado.", fit: "contain", bg: "#0c0d12", accent: "#e63950", border: "#b8bdc7" }),
  // 19 Cartas de Classes, Caminhos do Arcanista & Variantes Oficiais T20
  classe_arcanista: _classeSkin({ id: "classe_arcanista", nome: "Arcanista (Geral)", subtitulo: "Caminho Arcano & Poder Místico", bg: "#101226", accent: "#5cd4ff", border: "#6e4ec4" }),
  classe_arcanista_bruxo: _classeSkin({ id: "classe_arcanista_bruxo", nome: "Arcanista — Bruxo", subtitulo: "Foco Arcano & Pacto Místico", bg: "#11171c", accent: "#4ee0a8", border: "#7d4bc4" }),
  classe_arcanista_feiticeiro: _classeSkin({ id: "classe_arcanista_feiticeiro", nome: "Arcanista — Feiticeiro", subtitulo: "Linhagem Dracônica, Feérica ou Rubra", bg: "#1d0c16", accent: "#ff6640", border: "#c9386b" }),
  classe_arcanista_mago: _classeSkin({ id: "classe_arcanista_mago", nome: "Arcanista — Mago", subtitulo: "Grimório & Alta Magia Estudada", bg: "#0d1329", accent: "#f0c850", border: "#3d6fc4" }),
  classe_barbaro: _classeSkin({ id: "classe_barbaro", nome: "Bárbaro", subtitulo: "Fúria Primitiva & Instinto", bg: "#1c0d0b", accent: "#f05a28", border: "#9e3a20" }),
  classe_bardo: _classeSkin({ id: "classe_bardo", nome: "Bardo", subtitulo: "Inspiração, Arte & Encanto", bg: "#1a0f22", accent: "#f26bb5", border: "#d4a64a" }),
  classe_bucaneiro: _classeSkin({ id: "classe_bucaneiro", nome: "Bucaneiro", subtitulo: "Audácia, Pólvora & Mares", bg: "#0d1a26", accent: "#f2b830", border: "#2f7da3" }),
  classe_cacador: _classeSkin({ id: "classe_cacador", nome: "Caçador", subtitulo: "Marca da Presa & Ermos", bg: "#101c13", accent: "#78c94b", border: "#7a5e34" }),
  classe_cavaleiro: _classeSkin({ id: "classe_cavaleiro", nome: "Cavaleiro", subtitulo: "Honra, Baluarte & Duelo", bg: "#141824", accent: "#e6c35c", border: "#6a7b9e" }),
  classe_clerigo: _classeSkin({ id: "classe_clerigo", nome: "Clérigo", subtitulo: "Fé, Milagres & Panteão", tone: "light", bg: "#f7f1e1", accent: "#b87a14", border: "#9e7c3e" }),
  classe_druida: _classeSkin({ id: "classe_druida", nome: "Druida", subtitulo: "Forma Selvagem & Natureza", bg: "#0c1c14", accent: "#45d483", border: "#3d8556" }),
  classe_frade: _classeSkin({ id: "classe_frade", nome: "Frade (Variante)", subtitulo: "Erudição Sacra & Votos", tone: "light", bg: "#f4eee0", accent: "#7d2c28", border: "#8c7450" }),
  classe_guerreiro: _classeSkin({ id: "classe_guerreiro", nome: "Guerreiro", subtitulo: "Ataque Especial & Maestria Marcial", bg: "#1a1112", accent: "#e03a3e", border: "#8f857d" }),
  classe_inventor: _classeSkin({ id: "classe_inventor", nome: "Inventor", subtitulo: "Engenhocas, Alquimia & Pólvora", bg: "#1c150e", accent: "#f59e2d", border: "#a86b32" }),
  classe_ladino: _classeSkin({ id: "classe_ladino", nome: "Ladino", subtitulo: "Ataque Furtivo & Sombras", bg: "#111218", accent: "#9d7cf0", border: "#4d5266" }),
  classe_lutador: _classeSkin({ id: "classe_lutador", nome: "Lutador", subtitulo: "Golpe Relâmpago & Disciplina", bg: "#1c120d", accent: "#f27824", border: "#b8452a" }),
  classe_nobre: _classeSkin({ id: "classe_nobre", nome: "Nobre", subtitulo: "Riqueza, Espólio & Comando", bg: "#190e21", accent: "#f0c243", border: "#8f3668" }),
  classe_paladino: _classeSkin({ id: "classe_paladino", nome: "Paladino", subtitulo: "Golpe Divino & Aura Sagrada", tone: "light", bg: "#f7f3e8", accent: "#c78b18", border: "#34649c" }),
  classe_treinador: _classeSkin({ id: "classe_treinador", nome: "Treinador (Variante)", subtitulo: "Melhor Amigo & Companheiro", bg: "#141c12", accent: "#d99d3b", border: "#4d8a50" }),
  seda_e_vazio: {
    id: "seda_e_vazio",
    grupo: "papeis_parede",
    kind: "wallpaper",
    tone: "dark",
    nome: "Seda e Vazio",
    descricao: "Arte de img/estilos/Seda e Vazio.webp com seda escarlate, ouro radiante e azul-vazio.",
    vars: {
      "--t20-skin-bg": "#111522",
      "--t20-skin-surface": "rgba(20, 24, 38, 0.84)",
      "--t20-skin-accent": "#e85446",
      "--t20-skin-border": "#d9a043",
      "--t20-skin-text": "#f3f1ed",
      "--t20-skin-muted": "#b2bcd1",
      "--t20-skin-chat-bg": "#151a2b",
      "--t20-skin-header-bg": "#181d30",
      "--t20-skin-header-text": "#f3f1ed",
      "--t20-skin-bg-image": "url('/modules/t20-extras/img/estilos/Seda%20e%20Vazio.webp')",
    },
  },
  caminho_verde_kojao: {
    id: "caminho_verde_kojao",
    grupo: "papeis_parede",
    kind: "wallpaper",
    tone: "dark",
    nome: "Repouso do Cavaleiro",
    descricao: "Arte de img/estilos/Repouso do Cavaleiro.webp com folhagem esmeralda-turquesa, vaga-lumes e ferro musgoso.",
    vars: {
      "--t20-skin-bg": "#0b191c",
      "--t20-skin-surface": "rgba(14, 33, 38, 0.84)",
      "--t20-skin-accent": "#5ce0b8",
      "--t20-skin-border": "#88a86b",
      "--t20-skin-text": "#edf7f4",
      "--t20-skin-muted": "#a6ccc4",
      "--t20-skin-chat-bg": "#0f2226",
      "--t20-skin-header-bg": "#11262b",
      "--t20-skin-header-text": "#edf7f4",
      "--t20-skin-bg-image": "url('/modules/t20-extras/img/estilos/Repouso%20do%20Cavaleiro.webp')",
    },
  },
  galaxy_beast: {
    id: "galaxy_beast",
    grupo: "papeis_parede",
    kind: "wallpaper",
    tone: "dark",
    nome: "Galaxy Beast",
    descricao: "Arte de img/estilos/Galaxy Beast.webp com nebulosa violeta-estelar, aço rúnico e cosmos profundo.",
    vars: {
      "--t20-skin-bg": "#11131d",
      "--t20-skin-surface": "rgba(21, 24, 38, 0.85)",
      "--t20-skin-accent": "#b57cff",
      "--t20-skin-border": "#6d7899",
      "--t20-skin-text": "#eef1fa",
      "--t20-skin-muted": "#adb6cc",
      "--t20-skin-chat-bg": "#161926",
      "--t20-skin-header-bg": "#191c2b",
      "--t20-skin-header-text": "#eef1fa",
      "--t20-skin-bg-image": "url('/modules/t20-extras/img/estilos/Galaxy%20Beast.webp')",
    },
  },
  custom_player: {
    id: "custom_player",
    grupo: "classicos",
    kind: "custom",
    tone: "dark",
    nome: "Customizada (Retrato do Jogador + Teoria das Cores)",
    descricao: "Usa o retrato do personagem como fundo com combinações harmônicas de 2 a 3 cores.",
    vars: {
      "--t20-skin-bg": "#0e1628",
      "--t20-skin-surface": "rgba(18, 28, 48, 0.86)",
      "--t20-skin-accent": "#f0a432",
      "--t20-skin-border": "#3462a8",
      "--t20-skin-text": "#f2f4f8",
      "--t20-skin-muted": "#aebad1",
      "--t20-skin-chat-bg": "#121c33",
      "--t20-skin-header-bg": "#152038",
      "--t20-skin-header-text": "#f2f4f8",
    },
  },

  // === 4 FICHAS ESTILIZADAS (Estética Bico-de-Pena / Xilogravura Oficial T20) ===
  arquetipo_combatente: {
    id: "arquetipo_combatente",
    grupo: "estilizadas",
    kind: "estilizada",
    tone: "light",
    nome: "Ficha Estilizada: Combatente",
    descricao: "Bico-de-pena oficial de Combatente (Guerreiro, Bárbaro, Cavaleiro, Lutador, Paladino) em pergaminho com tinta nanquim e carmesim.",
    vars: {
      "--t20-skin-bg": "#faf6ec",
      "--t20-skin-surface": "rgba(255, 253, 247, 0.88)",
      "--t20-skin-accent": "#8b1e1e",
      "--t20-skin-border": "#26201c",
      "--t20-skin-text": "#171412",
      "--t20-skin-muted": "#4d433b",
      "--t20-skin-chat-bg": "#f8f3e6",
      "--t20-skin-header-bg": "#efe7d6",
      "--t20-skin-header-text": "#171412",
      "--t20-skin-watermark": `url('${BASE_VINHETAS}/vinheta_combatente.webp')`,
      "--t20-skin-watermark-opacity": "0.24",
      "--t20-skin-watermark-blend": "multiply",
    },
  },
  arquetipo_arcano: {
    id: "arquetipo_arcano",
    grupo: "estilizadas",
    kind: "estilizada",
    tone: "light",
    nome: "Ficha Estilizada: Conjurador Arcano",
    descricao: "Bico-de-pena oficial de Conjurador Arcano (Arcanista, Bardo, Inventor) com cajado, grimório e tinta índigo-nanquim.",
    vars: {
      "--t20-skin-bg": "#f7f5f0",
      "--t20-skin-surface": "rgba(255, 254, 250, 0.88)",
      "--t20-skin-accent": "#233d73",
      "--t20-skin-border": "#222633",
      "--t20-skin-text": "#16181f",
      "--t20-skin-muted": "#464d5e",
      "--t20-skin-chat-bg": "#f4f1ea",
      "--t20-skin-header-bg": "#e7e4dc",
      "--t20-skin-header-text": "#16181f",
      "--t20-skin-watermark": `url('${BASE_VINHETAS}/vinheta_arcano.webp')`,
      "--t20-skin-watermark-opacity": "0.24",
      "--t20-skin-watermark-blend": "multiply",
    },
  },
  arquetipo_divino: {
    id: "arquetipo_divino",
    grupo: "estilizadas",
    kind: "estilizada",
    tone: "light",
    nome: "Ficha Estilizada: Conjurador Divino",
    descricao: "Bico-de-pena oficial de Conjurador Divino (Clérigo, Druida, Frade, Paladino) com incensário sagrado e tinta bronze-nanquim.",
    vars: {
      "--t20-skin-bg": "#faf6ea",
      "--t20-skin-surface": "rgba(255, 253, 246, 0.88)",
      "--t20-skin-accent": "#8a5b14",
      "--t20-skin-border": "#2e2518",
      "--t20-skin-text": "#1a1610",
      "--t20-skin-muted": "#524634",
      "--t20-skin-chat-bg": "#f7f2e3",
      "--t20-skin-header-bg": "#eee6d1",
      "--t20-skin-header-text": "#1a1610",
      "--t20-skin-watermark": `url('${BASE_VINHETAS}/vinheta_divino.webp')`,
      "--t20-skin-watermark-opacity": "0.24",
      "--t20-skin-watermark-blend": "multiply",
    },
  },
  arquetipo_especialista: {
    id: "arquetipo_especialista",
    grupo: "estilizadas",
    kind: "estilizada",
    tone: "light",
    nome: "Ficha Estilizada: Especialista",
    descricao: "Bico-de-pena oficial de Especialista (Ladino, Bucaneiro, Caçador, Nobre) com esqueleto aventureiro, adaga e tinta nanquim-floresta.",
    vars: {
      "--t20-skin-bg": "#f8f5ec",
      "--t20-skin-surface": "rgba(255, 253, 247, 0.88)",
      "--t20-skin-accent": "#2d4c2f",
      "--t20-skin-border": "#22241e",
      "--t20-skin-text": "#171814",
      "--t20-skin-muted": "#484a3f",
      "--t20-skin-chat-bg": "#f4f0e4",
      "--t20-skin-header-bg": "#e9e5d7",
      "--t20-skin-header-text": "#171814",
      "--t20-skin-watermark": `url('${BASE_VINHETAS}/vinheta_especialista.webp')`,
      "--t20-skin-watermark-opacity": "0.25",
      "--t20-skin-watermark-blend": "multiply",
    },
  },

  // === 20 DEUSES MAIORES DO PANTEÃO DE ARTON (Auditados com Avatares, A Arte do Panteão e Símbolos WebP) ===
  deus_aharadak: _deusSkin({
    id: "deus_aharadak",
    nome: "Aharadak",
    titulo: "Deus da Tormenta",
    simbolo: "Simbolo - Aharadak.webp",
    tone: "dark",
    bg: "#160609",
    surface: "rgba(36, 10, 15, 0.89)",
    accent: "#eb3d2e",
    border: "#8c1d24",
    text: "#faebeb",
    muted: "#d19fa3",
    chatBg: "#1d090d",
  }),
  deus_allihanna: _deusSkin({
    id: "deus_allihanna",
    nome: "Allihanna",
    titulo: "Deusa da Natureza",
    simbolo: "Simbolo - Allihanna.webp",
    tone: "dark",
    bg: "#0c1b16",
    surface: "rgba(18, 41, 33, 0.89)",
    accent: "#49c997",
    border: "#2f7356",
    text: "#ebf8f2",
    muted: "#9cc9b5",
    chatBg: "#10231c",
  }),
  deus_arsenal: _deusSkin({
    id: "deus_arsenal",
    nome: "Arsenal",
    titulo: "Deus da Guerra",
    simbolo: "Simbolo - Arsenal.webp",
    tone: "dark",
    bg: "#121022",
    surface: "rgba(27, 24, 51, 0.89)",
    accent: "#62b6ff",
    border: "#564b91",
    text: "#eef1fa",
    muted: "#a9aed1",
    chatBg: "#17142b",
  }),
  deus_azgher: _deusSkin({
    id: "deus_azgher",
    nome: "Azgher",
    titulo: "Deus do Sol",
    simbolo: "Simbolo - Azgher.webp",
    tone: "light",
    bg: "#fcf5e3",
    surface: "rgba(255, 251, 240, 0.89)",
    accent: "#c47408",
    border: "#b83c18",
    text: "#291a0a",
    muted: "#6e4e26",
    chatBg: "#f9eed4",
  }),
  deus_hyninn: _deusSkin({
    id: "deus_hyninn",
    nome: "Hyninn",
    titulo: "Deus da Trapaça",
    simbolo: "Simbolo - Hynnin.webp",
    tone: "dark",
    bg: "#1a0e18",
    surface: "rgba(41, 21, 38, 0.89)",
    accent: "#ef5b3c",
    border: "#733668",
    text: "#faeff4",
    muted: "#cca8be",
    chatBg: "#22121f",
  }),
  deus_kallyadranoch: _deusSkin({
    id: "deus_kallyadranoch",
    nome: "Kallyadranoch",
    titulo: "Deus dos Dragões",
    simbolo: "Simbolo - Kallyadranoch.webp",
    tone: "dark",
    bg: "#190c11",
    surface: "rgba(41, 19, 27, 0.89)",
    accent: "#e39b36",
    border: "#8c2b3b",
    text: "#f8f0ec",
    muted: "#ccaab2",
    chatBg: "#211017",
  }),
  deus_khalmyr: _deusSkin({
    id: "deus_khalmyr",
    nome: "Khalmyr",
    titulo: "Deus da Justiça",
    simbolo: "Simbolo - Khalmir.webp",
    tone: "light",
    bg: "#edf2f8",
    surface: "rgba(249, 252, 255, 0.89)",
    accent: "#1e508c",
    border: "#5879a3",
    text: "#142030",
    muted: "#485d78",
    chatBg: "#e5edf6",
  }),
  deus_lena: _deusSkin({
    id: "deus_lena",
    nome: "Lena",
    titulo: "Deusa da Vida",
    simbolo: "Simbolo - Lena.webp",
    tone: "light",
    bg: "#faf4f7",
    surface: "rgba(255, 251, 253, 0.89)",
    accent: "#2d8c5a",
    border: "#c46894",
    text: "#241920",
    muted: "#694e5e",
    chatBg: "#f5ebf0",
  }),
  deus_lin_wu: _deusSkin({
    id: "deus_lin_wu",
    nome: "Lin-Wu",
    titulo: "Deus da Honra",
    simbolo: "Simbolo - Lin-Wu.webp",
    tone: "dark",
    bg: "#101914",
    surface: "rgba(23, 38, 29, 0.89)",
    accent: "#dba837",
    border: "#3f7a4f",
    text: "#f2f5ec",
    muted: "#a8bca9",
    chatBg: "#15211a",
  }),
  deus_marah: _deusSkin({
    id: "deus_marah",
    nome: "Marah",
    titulo: "Deusa da Paz",
    simbolo: "Simbolo - Marah.webp",
    tone: "light",
    bg: "#fbf4f8",
    surface: "rgba(255, 251, 253, 0.89)",
    accent: "#c23458",
    border: "#b38aa8",
    text: "#291822",
    muted: "#6b4b5f",
    chatBg: "#f6ebf2",
  }),
  deus_megalokk: _deusSkin({
    id: "deus_megalokk",
    nome: "Megalokk",
    titulo: "Deus dos Monstros",
    simbolo: "Simbolo - Megalokk.webp",
    tone: "dark",
    bg: "#16140f",
    surface: "rgba(36, 31, 23, 0.89)",
    accent: "#d99d3b",
    border: "#823338",
    text: "#f5efe6",
    muted: "#c2b39d",
    chatBg: "#1e1a14",
  }),
  deus_nimb: _deusSkin({
    id: "deus_nimb",
    nome: "Nimb",
    titulo: "Deus do Caos",
    simbolo: "Simbolo - Nimb.webp",
    tone: "dark",
    bg: "#111a16",
    surface: "rgba(24, 38, 33, 0.89)",
    accent: "#29cc74",
    border: "#7e3d94",
    text: "#f4f7f5",
    muted: "#adc7bc",
    chatBg: "#17231e",
  }),
  deus_oceano: _deusSkin({
    id: "deus_oceano",
    nome: "Oceano",
    titulo: "Deus dos Mares",
    simbolo: "Simbolo - Oceano.webp",
    tone: "dark",
    bg: "#091726",
    surface: "rgba(14, 35, 56, 0.89)",
    accent: "#36d1dc",
    border: "#256b8f",
    text: "#e9f7fc",
    muted: "#95c2d9",
    chatBg: "#0d2033",
  }),
  deus_sszzaas: _deusSkin({
    id: "deus_sszzaas",
    nome: "Sszzaas",
    titulo: "Deus da Traição",
    simbolo: "Simbolo - Ssszaas.webp",
    tone: "dark",
    bg: "#0d140e",
    surface: "rgba(20, 33, 22, 0.89)",
    accent: "#42cc50",
    border: "#782626",
    text: "#edf5ee",
    muted: "#9eb8a1",
    chatBg: "#121c14",
  }),
  deus_tanna_toh: _deusSkin({
    id: "deus_tanna_toh",
    nome: "Tanna-Toh",
    titulo: "Deusa do Conhecimento",
    simbolo: "Simbolo - Tanna-Toh.webp",
    tone: "light",
    bg: "#f6f0df",
    surface: "rgba(253, 250, 241, 0.89)",
    accent: "#1f6a82",
    border: "#9e7b47",
    text: "#1e1d18",
    muted: "#595443",
    chatBg: "#efe8d4",
  }),
  deus_tenebra: _deusSkin({
    id: "deus_tenebra",
    nome: "Tenebra",
    titulo: "Deusa da Noite",
    simbolo: "Simbolo - Tenebra.webp",
    tone: "dark",
    bg: "#0c0d1f",
    surface: "rgba(20, 22, 48, 0.89)",
    accent: "#9e9ff2",
    border: "#444787",
    text: "#eef0fc",
    muted: "#a5a8cf",
    chatBg: "#12132b",
  }),
  deus_thwor: _deusSkin({
    id: "deus_thwor",
    nome: "Thwor",
    titulo: "Deus dos Duyshidakk",
    simbolo: "Simbolo - Thwor.webp",
    tone: "dark",
    bg: "#1a0f0c",
    surface: "rgba(41, 22, 17, 0.89)",
    accent: "#eb622a",
    border: "#8c3422",
    text: "#f8eee8",
    muted: "#cca899",
    chatBg: "#241410",
  }),
  deus_thyatis: _deusSkin({
    id: "deus_thyatis",
    nome: "Thyatis",
    titulo: "Deus da Ressurreição",
    simbolo: "Simbolo - Thyatis.webp",
    tone: "dark",
    bg: "#1c0f08",
    surface: "rgba(46, 23, 12, 0.89)",
    accent: "#ff9e24",
    border: "#ba4314",
    text: "#faf1e6",
    muted: "#d4af92",
    chatBg: "#26140b",
  }),
  deus_valkaria: _deusSkin({
    id: "deus_valkaria",
    nome: "Valkaria",
    titulo: "Deusa da Ambição",
    simbolo: "Simbolo - Valkaria.webp",
    tone: "dark",
    bg: "#161121",
    surface: "rgba(35, 26, 51, 0.89)",
    accent: "#e64c7d",
    border: "#76659e",
    text: "#f7eef4",
    muted: "#bdaec9",
    chatBg: "#1d172b",
  }),
  deus_wynna: _deusSkin({
    id: "deus_wynna",
    nome: "Wynna",
    titulo: "Deusa da Magia",
    simbolo: "Simbolo - Wynna.webp",
    tone: "dark",
    bg: "#140f24",
    surface: "rgba(31, 22, 56, 0.89)",
    accent: "#4ce0e8",
    border: "#8c46b5",
    text: "#f2effc",
    muted: "#b5a6d4",
    chatBg: "#1a1430",
  }),
};

const ALIAS_SKINS_LEGADAS = {
  esmeralda_allihanna: "deus_allihanna",
  safira_tanna_toh: "deus_tanna_toh",
};

const TODAS_VARS_SKIN = [
  "--t20-skin-bg",
  "--t20-skin-surface",
  "--t20-skin-accent",
  "--t20-skin-border",
  "--t20-skin-text",
  "--t20-skin-muted",
  "--t20-skin-chat-bg",
  "--t20-skin-header-bg",
  "--t20-skin-header-text",
  "--t20-skin-watermark",
  "--t20-skin-watermark-opacity",
  "--t20-skin-watermark-blend",
  "--t20-skin-bg-image",
  "--t20-skin-bg-size",
  "--t20-card-frame-url",
  "--t20-card-mask-url",
  "--t20-corner-mask-url",
  "--t20-corner-svg-url",
  "--t20-corner-bottom-svg-url",
  "--t20-crest-svg-url",
];

/**
 * Gera dinamicamente uma moldura SVG 9-slice (zero distorção) combinando com as cores da Skin do jogador.
 * Suporta os 5 estilos vetoriais: baralho_t20, taro_astral, gotico_catedral, runico_arcano, heraldico_imperial.
 */
export function gerarUrlMolduraCartaSkin(skin, estiloId = "baralho_t20") {
  const id = ALIAS_MOLDURAS_LEGADAS[estiloId] || estiloId;
  const s = typeof skin === "string" ? obterSkinPorId(skin) : (skin || CATALOGO_SKINS_T20.padrao);
  const accent = s?.vars?.["--t20-skin-accent"] || "#8c1d18";
  const border = s?.vars?.["--t20-skin-border"] || "#a89068";
  const dark = s?.tone === "light" ? "#261b12" : "#0b0810";

  // REGRA 9-SLICE (slice=32, border-image-repeat: stretch):
  // Trilhos centrais são retas limpas; ornamentos ricos ficam nos 4 cantos (.p-frame-corner) + topo central (.p-frame-crest).
  let corpo = "";
  if (id === "heraldico_imperial") {
    corpo =
      `<rect x="4" y="4" width="112" height="112" rx="4" fill="none" stroke="${dark}" stroke-width="5.8"/>` +
      `<rect x="4" y="4" width="112" height="112" rx="4" fill="none" stroke="${border}" stroke-width="3.4"/>` +
      `<rect x="12" y="12" width="96" height="96" rx="2" fill="none" stroke="${accent}" stroke-width="2"/>` +
      `<g fill="${accent}" stroke="${dark}" stroke-width="1.2">` +
      `<path d="M2,2 L30,2 L30,10 L10,10 L10,30 L2,30 Z"/>` +
      `<path d="M118,2 L90,2 L90,10 L110,10 L110,30 L118,30 Z"/>` +
      `<path d="M2,118 L30,118 L30,110 L10,110 L10,90 L2,90 Z"/>` +
      `<path d="M118,118 L90,118 L90,110 L110,110 L110,90 L118,90 Z"/>` +
      `<circle cx="17" cy="17" r="3"/><circle cx="103" cy="17" r="3"/><circle cx="17" cy="103" r="3"/><circle cx="103" cy="103" r="3"/>` +
      `</g>`;
  } else if (["taro_astral", "gotico_catedral", "runico_arcano", "floral_art_nouveau", "corvo_galhos", "hollow_knight", "arabesco_simetrico", "coroa_vitoriana"].includes(id)) {
    const rx = id === "floral_art_nouveau" ? 14 : id === "taro_astral" ? 10 : 4;
    corpo =
      `<rect x="5" y="5" width="110" height="110" rx="${rx}" fill="none" stroke="${dark}" stroke-width="5.4"/>` +
      `<rect x="5" y="5" width="110" height="110" rx="${rx}" fill="none" stroke="${border}" stroke-width="2.9"/>` +
      `<rect x="12" y="12" width="96" height="96" rx="${Math.max(2, rx - 4)}" fill="none" stroke="${accent}" stroke-width="1.7" opacity="0.92"/>`;
  } else {
    // Baralho Oficial T20 (fiel ao Baralho de Personagens/Magias/Aventuras):
    // Moldura espessa facetada em alto-relevo (sombra profunda + face principal + aresta especular clara)
    corpo =
      `<rect x="2" y="2" width="116" height="116" fill="none" stroke="${dark}" stroke-width="11"/>` +
      `<rect x="5" y="5" width="110" height="110" fill="none" stroke="${accent}" stroke-width="6.5"/>` +
      `<rect x="5" y="5" width="110" height="110" fill="none" stroke="${border}" stroke-width="2.4" opacity="0.88"/>` +
      `<rect x="10.5" y="10.5" width="99" height="99" fill="none" stroke="${dark}" stroke-width="2.2"/>` +
      `<rect x="13" y="13" width="94" height="94" fill="none" stroke="${border}" stroke-width="1.3" opacity="0.72"/>`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120" preserveAspectRatio="none">${corpo}</svg>`;
  return `url('data:image/svg+xml,${encodeURIComponent(svg)}')`;
}

/**
 * Gera ornamentos de canto SVG de alta definição (160×160 / 180×150, multi-tom com contorno escuro)
 * para todos os estilos `svg_corners`:
 *  - `corvo_galhos`: Corvos de asas abertas + vinhas entrelaçadas + folhas (Ravenswatch unificado)
 *  - `taro_astral`: Astrolábio celestial, lua crescente detalhada, raios solares e constelação
 *  - `gotico_catedral`: Rosácea vitral, quadrifólio e arcos ogivais pontiagudos de catedral
 *  - `runico_arcano`: Círculo mágico concêntrico + runas geométricas gravadas + triângulos arcanos
 *  - `floral_art_nouveau`: Lírios e pétalas botânicas desabrochando com caules curvos Art Nouveau
 *  - `arabesco_simetrico`: Volutas simétricas reais em filigrana dupla com folha de acanto
 *  - `coroa_vitoriana`: Volutas vitorianas com pedra lapidada nos cantos
 */
export function gerarUrlCantoMolduraSvg(skin, estiloId = "corvo_galhos") {
  const id = ALIAS_MOLDURAS_LEGADAS[estiloId] || estiloId;
  const s = typeof skin === "string" ? obterSkinPorId(skin) : (skin || CATALOGO_SKINS_T20.padrao);
  const accent = s?.vars?.["--t20-skin-accent"] || "#8c1d18";
  const border = s?.vars?.["--t20-skin-border"] || "#a89068";
  const dark = s?.tone === "light" ? "#261b12" : "#0b0810";
  const fillLeaf = s?.tone === "light" ? border : accent;

  let svg = "";
  if (id === "baralho_t20") {
    // Baralho Oficial T20: arco escavado facetado em cristal/rubi com pontas afiadas e chanfros 3D (fiel ao Baralho de Personagens)
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">` +
      `<g stroke="${dark}" stroke-width="2.2" stroke-linejoin="round">` +
      // Base angular externa esculpida em arco côncavo no canto
      `<path d="M0,0 L146,0 L122,22 L76,22 C44,24 24,44 22,76 L22,122 L0,146 Z" fill="${accent}"/>` +
      // Facetas sombreadas (profundidade 3D)
      `<path d="M0,0 L74,0 L42,24 L24,42 L0,74 Z" fill="${dark}" fill-opacity="0.42"/>` +
      `<path d="M74,0 L146,0 L122,22 L76,22 Z" fill="${dark}" fill-opacity="0.22"/>` +
      `<path d="M0,74 L22,76 L22,122 L0,146 Z" fill="${dark}" fill-opacity="0.28"/>` +
      // Faceta especular brilhante na aresta do arco
      `<path d="M14,14 L64,14 L40,26 L26,40 L14,64 Z" fill="${border}" fill-opacity="0.58"/>` +
      // Ponta triangular afiada avançando para dentro (assinatura visual do Baralho de Personagens T20)
      `<polygon points="10,10 56,16 38,38 16,56" fill="${accent}"/>` +
      `<polygon points="10,10 56,16 32,32" fill="${border}" fill-opacity="0.55"/>` +
      `<polygon points="24,24 44,24 38,38 24,44" fill="${dark}"/>` +
      `<polygon points="27,27 39,27 36,36 27,39" fill="${accent}"/>` +
      // Lascas angulares nas pontas das bordas
      `<polygon points="94,16 116,12 104,26" fill="${border}" fill-opacity="0.65"/>` +
      `<polygon points="16,94 12,116 26,104" fill="${border}" fill-opacity="0.65"/>` +
      `</g>` +
      `</svg>`;
  } else if (id === "taro_astral") {
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">` +
      // Arcos de astrolábio no canto
      `<g fill="none" stroke="${dark}" stroke-width="4.4"><path d="M8,118 A110,110 0 0,1 118,8"/><path d="M8,76 A68,68 0 0,1 76,8"/></g>` +
      `<g fill="none" stroke="${border}" stroke-width="2"><path d="M8,118 A110,110 0 0,1 118,8"/><path d="M8,76 A68,68 0 0,1 76,8" stroke-dasharray="6 4"/></g>` +
      // Raios solares emanando do canto
      `<g stroke="${accent}" stroke-width="1.8" stroke-linecap="round">` +
      `<path d="M34,34 L62,62 M40,26 L78,42 M26,40 L42,78 M46,16 L96,24 M16,46 L24,96"/>` +
      `</g>` +
      // Lua crescente grande + estrelas de 8 pontas
      `<g fill="${accent}" stroke="${dark}" stroke-width="1.8">` +
      `<path d="M36,12 A24,24 0 1,0 12,36 A18,18 0 1,1 36,12 Z"/>` +
      `<path d="M86,18 L90,26 L98,30 L90,34 L86,42 L82,34 L74,30 L82,26 Z"/>` +
      `<path d="M30,74 L34,82 L42,86 L34,90 L30,98 L26,90 L18,86 L26,82 Z"/>` +
      `<circle cx="58" cy="58" r="5" fill="${border}"/><circle cx="118" cy="18" r="3.5"/><circle cx="18" cy="118" r="3.5"/>` +
      `</g>` +
      `</svg>`;
  } else if (id === "gotico_catedral") {
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">` +
      // Arco ogival pontiagudo + traceria de pedra gótica
      `<g fill="none" stroke-linejoin="round">` +
      `<path d="M6,144 L6,6 L144,6" stroke="${dark}" stroke-width="7"/>` +
      `<path d="M6,144 L6,6 L144,6" stroke="${border}" stroke-width="3.2"/>` +
      `<path d="M14,132 Q18,54 54,54 Q54,18 132,14" stroke="${dark}" stroke-width="5.5"/>` +
      `<path d="M14,132 Q18,54 54,54 Q54,18 132,14" stroke="${accent}" stroke-width="2.4"/>` +
      `</g>` +
      // Rosácea gótica (vitral com 8 pétalas no canto)
      `<g stroke="${dark}" stroke-width="1.8">` +
      `<circle cx="34" cy="34" r="24" fill="${dark}" fill-opacity="0.72"/>` +
      `<circle cx="34" cy="34" r="20" fill="none" stroke="${border}" stroke-width="2.2"/>` +
      `<g fill="${accent}">` +
      `<ellipse cx="34" cy="22" rx="4.5" ry="9"/><ellipse cx="34" cy="46" rx="4.5" ry="9"/>` +
      `<ellipse cx="22" cy="34" rx="9" ry="4.5"/><ellipse cx="46" cy="34" rx="9" ry="4.5"/>` +
      `<circle cx="34" cy="34" r="6" fill="${border}"/>` +
      `</g>` +
      // Pontas ogivais de lanceta ao longo das bordas
      `<path d="M74,8 L84,26 L94,8 Z M8,74 L26,84 L8,94 Z" fill="${accent}"/>` +
      `<path d="M108,8 L115,20 L122,8 Z M8,108 L20,115 L8,122 Z" fill="${border}"/>` +
      `</g>` +
      `</svg>`;
  } else if (id === "runico_arcano") {
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">` +
      // Círculo mágico arcano com anéis concêntricos e triângulo inscrito
      `<g fill="none" stroke="${dark}" stroke-width="4.4">` +
      `<circle cx="42" cy="42" r="34"/><circle cx="42" cy="42" r="24"/>` +
      `<polygon points="42,10 70,58 14,58"/><polygon points="42,74 70,26 14,26"/>` +
      `</g>` +
      `<g fill="none" stroke="${accent}" stroke-width="2">` +
      `<circle cx="42" cy="42" r="34"/><circle cx="42" cy="42" r="24" stroke="${border}" stroke-dasharray="5 3"/>` +
      `<polygon points="42,10 70,58 14,58"/><polygon points="42,74 70,26 14,26" stroke="${border}"/>` +
      `</g>` +
      // Runas gravadas (Fehu, Ansuz, Algiz, Othala) ao longo das barras
      `<g fill="none" stroke="${dark}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round">` +
      `<path d="M90,10 L90,32 M90,14 L102,10 M90,22 L100,18"/>` +
      `<path d="M116,10 L116,32 M116,18 L108,10 M116,18 L124,10"/>` +
      `<path d="M10,90 L32,90 M14,90 L10,102 M22,90 L18,100"/>` +
      `<path d="M10,116 L32,116 M18,116 L10,108 M18,116 L10,124"/>` +
      `</g>` +
      `<g fill="none" stroke="${accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
      `<path d="M90,10 L90,32 M90,14 L102,10 M90,22 L100,18"/>` +
      `<path d="M116,10 L116,32 M116,18 L108,10 M116,18 L124,10"/>` +
      `<path d="M10,90 L32,90 M14,90 L10,102 M22,90 L18,100"/>` +
      `<path d="M10,116 L32,116 M18,116 L10,108 M18,116 L10,124"/>` +
      `</g>` +
      `<circle cx="42" cy="42" r="6" fill="${accent}" stroke="${dark}" stroke-width="1.6"/>` +
      `</svg>`;
  } else if (id === "floral_art_nouveau") {
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">` +
      // Caules botânicos curvos "whiplash" Art Nouveau
      `<g fill="none" stroke-linecap="round">` +
      `<path d="M18,144 C10,96 14,50 42,26 C64,8 104,10 144,18" stroke="${dark}" stroke-width="6"/>` +
      `<path d="M18,144 C10,96 14,50 42,26 C64,8 104,10 144,18" stroke="${border}" stroke-width="3"/>` +
      `<path d="M28,116 C32,74 48,44 116,28" stroke="${dark}" stroke-width="4"/>` +
      `<path d="M28,116 C32,74 48,44 116,28" stroke="${accent}" stroke-width="2"/>` +
      `</g>` +
      // Folhas alongadas botânicas
      `<g fill="${fillLeaf}" stroke="${dark}" stroke-width="1.6">` +
      `<path d="M62,16 C78,4 98,8 92,22 C78,24 68,22 62,16 Z"/>` +
      `<path d="M104,16 C120,6 138,14 128,26 C116,26 108,22 104,16 Z"/>` +
      `<path d="M16,62 C4,78 8,98 22,92 C24,78 22,68 16,62 Z"/>` +
      `<path d="M16,104 C6,120 14,138 26,128 C26,116 22,108 16,104 Z"/>` +
      `</g>` +
      // Flor de lírio / rosa estilizada desabrochando no canto
      `<g fill="${accent}" stroke="${dark}" stroke-width="1.8" stroke-linejoin="round">` +
      `<path d="M34,34 C16,24 10,8 26,12 C34,14 38,24 34,34 Z"/>` +
      `<path d="M34,34 C24,16 8,10 12,26 C14,34 24,38 34,34 Z"/>` +
      `<path d="M34,34 C50,22 64,26 56,40 C48,46 38,42 34,34 Z"/>` +
      `<path d="M34,34 C22,50 26,64 40,56 C46,48 42,38 34,34 Z"/>` +
      `<circle cx="34" cy="34" r="7" fill="${border}"/>` +
      `<circle cx="34" cy="34" r="3" fill="${dark}" stroke="none"/>` +
      `</g>` +
      `</svg>`;
  } else if (id === "arabesco_simetrico") {
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">` +
      // Volutas reais em S simétricas com contorno duplo
      `<g fill="none" stroke-linecap="round" stroke-linejoin="round">` +
      `<path d="M10,142 C8,96 22,68 48,48 C68,22 96,8 142,10" stroke="${dark}" stroke-width="6.5"/>` +
      `<path d="M10,142 C8,96 22,68 48,48 C68,22 96,8 142,10" stroke="${border}" stroke-width="3.4"/>` +
      `<path d="M12,110 C32,108 42,92 32,80 C22,70 12,82 22,90" stroke="${dark}" stroke-width="4.4"/>` +
      `<path d="M12,110 C32,108 42,92 32,80 C22,70 12,82 22,90" stroke="${accent}" stroke-width="2.2"/>` +
      `<path d="M110,12 C108,32 92,42 80,32 C70,22 82,12 90,22" stroke="${dark}" stroke-width="4.4"/>` +
      `<path d="M110,12 C108,32 92,42 80,32 C70,22 82,12 90,22" stroke="${accent}" stroke-width="2.2"/>` +
      `<path d="M18,58 C42,58 58,42 58,18" stroke="${dark}" stroke-width="4.6"/>` +
      `<path d="M18,58 C42,58 58,42 58,18" stroke="${accent}" stroke-width="2.2"/>` +
      `</g>` +
      // Folha de acanto + medalhão arabesco no vértice
      `<g fill="${accent}" stroke="${dark}" stroke-width="1.6">` +
      `<path d="M8,8 L40,8 C32,22 22,32 8,40 Z"/>` +
      `<polygon points="48,48 56,40 64,48 56,56" fill="${border}"/>` +
      `<circle cx="20" cy="20" r="5" fill="${border}"/>` +
      `</g>` +
      `</svg>`;
  } else if (id === "coroa_vitoriana") {
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">` +
      `<g fill="none" stroke-linecap="round" stroke-linejoin="round">` +
      `<path d="M10,126 C10,72 18,32 46,16 C64,8 96,10 132,10" stroke="${dark}" stroke-width="6.5"/>` +
      `<path d="M10,126 C10,72 18,32 46,16 C64,8 96,10 132,10" stroke="${border}" stroke-width="3.4"/>` +
      `<path d="M22,94 C24,52 38,28 92,22" stroke="${dark}" stroke-width="4.4"/>` +
      `<path d="M22,94 C24,52 38,28 92,22" stroke="${accent}" stroke-width="2.2"/>` +
      `<path d="M44,18 C52,32 42,46 30,42 C22,39 24,28 32,28" stroke="${accent}" stroke-width="2.6"/>` +
      `<path d="M18,52 C32,48 44,58 38,70 C33,78 24,74 26,66" stroke="${accent}" stroke-width="2.4"/>` +
      `</g>` +
      `<g fill="${accent}" stroke="${dark}" stroke-width="1.4">` +
      `<path d="M12,12 L34,12 L24,24 L12,34 Z"/>` +
      `<circle cx="24" cy="24" r="5" fill="${border}"/>` +
      `<circle cx="56" cy="24" r="3.5"/><circle cx="24" cy="56" r="3.5"/>` +
      `</g>` +
      `</svg>`;
  } else if (id === "corvo_galhos") {
    // Unificada Ravenswatch: Corvo de asas abertas + bico grasnando + olho brilhante + vinhas retorcidas e folhas!
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 150" width="180" height="150">` +
      // Vinhas retorcidas e folhas saindo do canto
      `<g fill="none" stroke-linecap="round" stroke-linejoin="round">` +
      `<path d="M6,138 C8,96 6,58 14,24 C22,12 52,8 96,10 C128,12 152,6 174,14" stroke="${dark}" stroke-width="6.5"/>` +
      `<path d="M6,138 C8,96 6,58 14,24 C22,12 52,8 96,10 C128,12 152,6 174,14" stroke="${border}" stroke-width="3.2"/>` +
      `<path d="M16,118 C22,92 14,72 30,58 M14,132 C28,120 40,126 50,112" stroke="${dark}" stroke-width="4.2"/>` +
      `<path d="M16,118 C22,92 14,72 30,58 M14,132 C28,120 40,126 50,112" stroke="${accent}" stroke-width="1.9"/>` +
      `</g>` +
      `<g fill="${fillLeaf}" stroke="${dark}" stroke-width="1.2">` +
      `<path d="M14,92 C4,98 6,110 16,106 C19,100 18,95 14,92 Z"/>` +
      `<path d="M34,118 C44,112 54,118 48,126 C40,126 36,122 34,118 Z"/>` +
      `</g>` +
      // Corvo de asas abertas pousado nas vinhas do canto superior
      `<g stroke="${dark}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">` +
      `<path d="M74,48 C84,26 98,12 114,10 C128,9 148,11 170,13 L144,24 L158,29 L132,35 L146,42 L120,46 L130,53 L102,55 Z" fill="${dark}"/>` +
      `<path d="M84,42 C96,24 112,16 140,16 M88,46 C102,32 118,26 142,27 M92,50 C106,40 120,38 134,40" fill="none" stroke="${border}" stroke-width="1.6" opacity="0.85"/>` +
      `<path d="M10,36 L34,26 C42,22 52,23 58,28 C64,33 68,40 74,44 L106,56 C100,66 88,75 74,77 L116,96 L92,94 L108,104 L68,84 C54,84 42,76 38,64 C36,56 38,48 44,44 L36,42 L22,58 L28,42 Z" fill="${dark}"/>` +
      `<path d="M44,30 C50,32 54,36 58,42 M46,56 C52,66 60,72 72,74 M78,82 L100,92" fill="none" stroke="${border}" stroke-width="1.4" opacity="0.8"/>` +
      `<path d="M56,82 L50,94 M56,82 L56,95 M64,83 L62,95 M64,83 L69,94" fill="none" stroke="${dark}" stroke-width="2.6"/>` +
      `<circle cx="40" cy="31" r="3.4" fill="${accent}" stroke="none"/>` +
      `<circle cx="40" cy="31" r="1.4" fill="#ffffff" stroke="none"/>` +
      `</g>` +
      // Lua crescente e estrelas místicas inspiradas em Ravenswatch.webp
      `<g fill="${accent}" stroke="${dark}" stroke-width="1">` +
      `<path d="M98,74 A11,11 0 1,0 98,94 A8,8 0 1,1 98,74 Z"/>` +
      `<circle cx="84" cy="84" r="2.2"/><circle cx="114" cy="68" r="1.8"/>` +
      `</g>` +
      `</svg>`;
  } else if (id === "hollow_knight") {
    // Hollow Knight — Hallownest: chifres pálidos do Cavaleiro, espirais de Soul e teias delicadas nos cantos
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">` +
      `<g fill="none" stroke-linecap="round" stroke-linejoin="round">` +
      // Teias sutis de Hallownest no canto
      `<path d="M6,136 C6,70 16,24 44,12 C72,6 112,8 144,8" stroke="${dark}" stroke-width="6"/>` +
      `<path d="M6,136 C6,70 16,24 44,12 C72,6 112,8 144,8" stroke="${border}" stroke-width="2.6"/>` +
      `<path d="M10,96 Q44,88 54,54 Q88,44 96,10" stroke="${accent}" stroke-width="1.6" opacity="0.72"/>` +
      // Espiral de Soul (energia pálida)
      `<path d="M24,62 C40,56 46,72 34,80 C24,86 16,74 24,68" stroke="${dark}" stroke-width="4.2"/>` +
      `<path d="M24,62 C40,56 46,72 34,80 C24,86 16,74 24,68" stroke="${accent}" stroke-width="2"/>` +
      `<path d="M62,24 C56,40 72,46 80,34 C86,24 74,16 68,24" stroke="${dark}" stroke-width="4.2"/>` +
      `<path d="M62,24 C56,40 72,46 80,34 C86,24 74,16 68,24" stroke="${accent}" stroke-width="2"/>` +
      `</g>` +
      // Máscara pálida estilizada com chifres bifurcados no vértice
      `<g fill="${accent}" stroke="${dark}" stroke-width="2.2" stroke-linejoin="round">` +
      `<path d="M16,8 C10,16 10,28 16,36 C16,46 24,54 34,54 C44,54 52,46 52,36 C58,28 58,16 52,8 C46,16 42,20 34,20 C26,20 22,16 16,8 Z"/>` +
      `<ellipse cx="26" cy="36" rx="4.5" ry="6.5" fill="${dark}" stroke="none"/>` +
      `<ellipse cx="42" cy="36" rx="4.5" ry="6.5" fill="${dark}" stroke="none"/>` +
      `</g>` +
      `</svg>`;
  }
  return svg ? `url('data:image/svg+xml,${encodeURIComponent(svg)}')` : "";
}

/**
 * Gera cantos inferiores limpos (apenas galhos/vinhas, SEM corvos de cabeça para baixo!).
 */
export function gerarUrlCantoInferiorMolduraSvg(skin, estiloId = "corvo_galhos") {
  const id = ALIAS_MOLDURAS_LEGADAS[estiloId] || estiloId;
  if (id !== "corvo_galhos") return "";
  const s = typeof skin === "string" ? obterSkinPorId(skin) : (skin || CATALOGO_SKINS_T20.padrao);
  const accent = s?.vars?.["--t20-skin-accent"] || "#8c1d18";
  const border = s?.vars?.["--t20-skin-border"] || "#a89068";
  const dark = s?.tone === "light" ? "#261b12" : "#0e0b12";
  const fillLeaf = s?.tone === "light" ? border : accent;

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">` +
    `<g fill="none" stroke="${dark}" stroke-width="2.4" stroke-linejoin="round">` +
    `<path d="M4,46 L4,4 L46,4 L36,14 L14,14 L14,36 Z" fill="${border}" fill-opacity="0.28"/>` +
    `<path d="M8,32 L8,8 L32,8" stroke="${accent}" stroke-width="1.5"/>` +
    `</g>` +
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="M16,20 C36,8 60,6 92,12 C114,16 132,10 148,18" stroke="${dark}" stroke-width="6"/>` +
    `<path d="M16,20 C36,8 60,6 92,12 C114,16 132,10 148,18" stroke="${border}" stroke-width="2.8"/>` +
    `<path d="M20,16 C8,38 6,62 12,92 C16,114 10,132 18,148" stroke="${dark}" stroke-width="6"/>` +
    `<path d="M20,16 C8,38 6,62 12,92 C16,114 10,132 18,148" stroke="${border}" stroke-width="2.8"/>` +
    `<path d="M26,26 C44,24 62,14 88,22 M26,26 C24,44 14,62 22,88" stroke="${accent}" stroke-width="2.2"/>` +
    `</g>` +
    `<g fill="${fillLeaf}" stroke="${dark}" stroke-width="1.2">` +
    `<path d="M52,14 C58,5 68,6 66,14 C60,17 55,17 52,14 Z"/>` +
    `<path d="M104,13 C112,4 122,6 118,15 C112,17 107,16 104,13 Z"/>` +
    `<path d="M14,52 C5,58 6,68 14,66 C17,60 17,55 14,52 Z"/>` +
    `<path d="M16,104 C6,110 8,122 17,118 C19,112 18,107 16,104 Z"/>` +
    `</g>` +
    `</svg>`;
  return `url('data:image/svg+xml,${encodeURIComponent(svg)}')`;
}

/**
 * Gera um emblema central único no topo da moldura (NUNCA repetido pelo 9-slice!):
 *  - `coroa_vitoriana`: Coroa Real Vitoriana
 *  - `corvo_galhos`: Crânio de Corvo com galhos espinhosos
 *  - `heraldico_imperial`: Brasão Imperial
 *  - `taro_astral`: Fases da Lua & Sol Radiante
 *  - `gotico_catedral`: Pináculo & Rosácea Gótica
 *  - `runico_arcano`: Selo Rúnico Arcano
 *  - `floral_art_nouveau`: Buquê Botânico Art Nouveau
 *  - `arabesco_simetrico`: Medalhão Arabesco Simétrico
 */
export function gerarUrlCrestMolduraSvg(skin, estiloId = "") {
  const id = ALIAS_MOLDURAS_LEGADAS[estiloId] || estiloId;
  const s = typeof skin === "string" ? obterSkinPorId(skin) : (skin || CATALOGO_SKINS_T20.padrao);
  const accent = s?.vars?.["--t20-skin-accent"] || "#8c1d18";
  const border = s?.vars?.["--t20-skin-border"] || "#a89068";
  const dark = s?.tone === "light" ? "#261b12" : "#0b0810";

  let svg = "";
  if (id === "baralho_t20") {
    // Medalhão facetado de rubi/cristal T20 no topo central (assinatura dos baralhos oficiais)
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 52" width="180" height="52">` +
      `<g stroke="${dark}" stroke-width="2" stroke-linejoin="round">` +
      `<polygon points="20,22 64,14 74,26 64,34 20,26" fill="${accent}"/>` +
      `<polygon points="160,22 116,14 106,26 116,34 160,26" fill="${accent}"/>` +
      `<polygon points="90,4 114,24 90,48 66,24" fill="${accent}"/>` +
      `<polygon points="90,4 114,24 90,24" fill="${border}" fill-opacity="0.55"/>` +
      `<polygon points="90,24 114,24 90,48" fill="${dark}" fill-opacity="0.35"/>` +
      `<polygon points="90,12 102,24 90,36 78,24" fill="${dark}"/>` +
      `<polygon points="90,16 98,24 90,32 82,24" fill="${border}"/>` +
      `</g></svg>`;
  } else if (id === "coroa_vitoriana") {
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 56" width="180" height="56">` +
      `<g fill="none" stroke="${dark}" stroke-width="3.6" stroke-linecap="round"><path d="M12,42 C34,42 46,32 58,36"/><path d="M168,42 C146,42 134,32 122,36"/></g>` +
      `<g fill="none" stroke="${border}" stroke-width="1.8" stroke-linecap="round"><path d="M12,42 C34,42 46,32 58,36"/><path d="M168,42 C146,42 134,32 122,36"/></g>` +
      `<g fill="${accent}" stroke="${dark}" stroke-width="2" stroke-linejoin="round">` +
      `<path d="M56,42 L50,18 L68,28 L78,12 L90,26 L102,12 L112,28 L130,18 L124,42 Z"/>` +
      `<rect x="54" y="40" width="72" height="9" rx="3" fill="${border}"/>` +
      `<circle cx="90" cy="7" r="4"/><circle cx="50" cy="15" r="3"/><circle cx="130" cy="15" r="3"/><circle cx="78" cy="10" r="3"/><circle cx="102" cy="10" r="3"/>` +
      `<circle cx="90" cy="44.5" r="2.6" fill="${accent}"/><circle cx="72" cy="44.5" r="2" fill="${dark}"/><circle cx="108" cy="44.5" r="2" fill="${dark}"/>` +
      `</g></svg>`;
  } else if (id === "corvo_galhos") {
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 56" width="200" height="56">` +
      `<g fill="none" stroke="${dark}" stroke-width="5" stroke-linecap="round">` +
      `<path d="M84,26 C64,22 44,32 16,18 M60,26 C48,14 38,16 28,8 M44,24 L36,36"/>` +
      `<path d="M116,26 C136,22 156,32 184,18 M140,26 C152,14 162,16 172,8 M156,24 L164,36"/>` +
      `</g>` +
      `<g fill="none" stroke="${border}" stroke-width="2.2" stroke-linecap="round">` +
      `<path d="M84,26 C64,22 44,32 16,18 M60,26 C48,14 38,16 28,8 M44,24 L36,36"/>` +
      `<path d="M116,26 C136,22 156,32 184,18 M140,26 C152,14 162,16 172,8 M156,24 L164,36"/>` +
      `</g>` +
      `<g fill="${accent}" stroke="${dark}" stroke-width="2" stroke-linejoin="round">` +
      `<path d="M86,18 C86,9 93,5 100,5 C107,5 114,9 114,18 C114,25 108,29 105,34 L100,50 L95,34 C92,29 86,25 86,18 Z"/>` +
      `<ellipse cx="94" cy="19" rx="3.2" ry="4" fill="${dark}"/><ellipse cx="106" cy="19" rx="3.2" ry="4" fill="${dark}"/>` +
      // Lua crescente mística sobre a testa do crânio (referência Ravenswatch)
      `<path d="M100,8 A5,5 0 1,0 100,15 A3.5,3.5 0 1,1 100,8 Z" fill="${border}" stroke="none"/>` +
      `</g></svg>`;
  } else if (id === "hollow_knight") {
    // Selo Real de Hallownest (chifres simétricos + coroa bifurcada + gema de Soul)
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 56" width="200" height="56">` +
      `<g fill="none" stroke="${dark}" stroke-width="4.5" stroke-linecap="round">` +
      `<path d="M26,34 C46,16 66,18 82,28"/><path d="M174,34 C154,16 134,18 118,28"/>` +
      `</g>` +
      `<g fill="none" stroke="${border}" stroke-width="2" stroke-linecap="round">` +
      `<path d="M26,34 C46,16 66,18 82,28"/><path d="M174,34 C154,16 134,18 118,28"/>` +
      `</g>` +
      `<g fill="${accent}" stroke="${dark}" stroke-width="2" stroke-linejoin="round">` +
      `<path d="M76,8 C72,22 78,34 90,38 L100,52 L110,38 C122,34 128,22 124,8 C118,20 112,24 100,24 C88,24 82,20 76,8 Z"/>` +
      `<ellipse cx="100" cy="30" rx="5" ry="8" fill="${dark}"/>` +
      `<ellipse cx="100" cy="30" rx="2.5" ry="4.5" fill="${border}" stroke="none"/>` +
      `</g></svg>`;
  } else if (id === "heraldico_imperial") {
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 52" width="160" height="52">` +
      `<g fill="${accent}" stroke="${dark}" stroke-width="2" stroke-linejoin="round">` +
      `<path d="M62,6 L98,6 L96,28 C94,38 86,44 80,48 C74,44 66,38 64,28 Z"/>` +
      `<path d="M80,10 L80,43 M66,22 L94,22" stroke="${border}" stroke-width="2.4"/>` +
      `<polygon points="44,18 60,12 60,24"/><polygon points="116,18 100,12 100,24"/>` +
      `</g></svg>`;
  } else if (id === "taro_astral") {
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 52" width="180" height="52">` +
      `<g fill="${accent}" stroke="${dark}" stroke-width="1.8">` +
      `<circle cx="90" cy="26" r="14"/>` +
      `<path d="M90,4 L93,12 L90,10 L87,12 Z M90,48 L93,40 L90,42 L87,40 Z M68,26 L76,23 L74,26 L76,29 Z M112,26 L104,23 L106,26 L104,29 Z"/>` +
      `<path d="M52,16 A11,11 0 1,0 52,36 A8,8 0 1,1 52,16 Z" fill="${border}"/>` +
      `<path d="M128,16 A11,11 0 1,1 128,36 A8,8 0 1,0 128,16 Z" fill="${border}"/>` +
      `<circle cx="28" cy="26" r="4"/><circle cx="152" cy="26" r="4"/>` +
      `</g></svg>`;
  } else if (id === "gotico_catedral") {
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 54" width="180" height="54">` +
      `<g fill="${accent}" stroke="${dark}" stroke-width="2" stroke-linejoin="round">` +
      `<path d="M90,4 L108,28 L98,48 L82,48 L72,28 Z"/>` +
      `<circle cx="90" cy="28" r="11" fill="${dark}"/><circle cx="90" cy="28" r="6" fill="${border}"/>` +
      `<path d="M52,44 L64,18 L72,44 Z M128,44 L116,18 L108,44 Z" fill="${border}"/>` +
      `</g></svg>`;
  } else if (id === "runico_arcano") {
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 52" width="180" height="52">` +
      `<g fill="none" stroke="${dark}" stroke-width="4"><polygon points="90,4 114,26 90,48 66,26"/><circle cx="90" cy="26" r="14"/></g>` +
      `<g fill="none" stroke="${accent}" stroke-width="2"><polygon points="90,4 114,26 90,48 66,26"/><circle cx="90" cy="26" r="14" stroke="${border}"/>` +
      `<path d="M90,12 L90,40 M82,20 L98,32 M98,20 L82,32 M36,26 L64,26 M116,26 L144,26"/></g>` +
      `</svg>`;
  } else if (id === "floral_art_nouveau") {
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 52" width="180" height="52">` +
      `<g fill="none" stroke="${dark}" stroke-width="4" stroke-linecap="round"><path d="M22,36 C46,18 68,26 90,26 C112,26 134,18 158,36"/></g>` +
      `<g fill="none" stroke="${border}" stroke-width="2" stroke-linecap="round"><path d="M22,36 C46,18 68,26 90,26 C112,26 134,18 158,36"/></g>` +
      `<g fill="${accent}" stroke="${dark}" stroke-width="1.6">` +
      `<path d="M90,6 C98,18 98,30 90,40 C82,30 82,18 90,6 Z"/>` +
      `<path d="M90,28 C74,16 64,20 72,32 C80,36 86,34 90,28 Z"/>` +
      `<path d="M90,28 C106,16 116,20 108,32 C100,36 94,34 90,28 Z"/>` +
      `<circle cx="90" cy="26" r="4.5" fill="${border}"/>` +
      `</g></svg>`;
  } else if (id === "arabesco_simetrico") {
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 52" width="180" height="52">` +
      `<g fill="none" stroke="${dark}" stroke-width="4.4" stroke-linecap="round">` +
      `<path d="M24,34 C42,14 64,14 78,28 C84,34 74,42 66,34"/>` +
      `<path d="M156,34 C138,14 116,14 102,28 C96,34 106,42 114,34"/>` +
      `</g>` +
      `<g fill="none" stroke="${border}" stroke-width="2.2" stroke-linecap="round">` +
      `<path d="M24,34 C42,14 64,14 78,28 C84,34 74,42 66,34"/>` +
      `<path d="M156,34 C138,14 116,14 102,28 C96,34 106,42 114,34"/>` +
      `</g>` +
      `<polygon points="90,8 104,26 90,44 76,26" fill="${accent}" stroke="${dark}" stroke-width="2"/>` +
      `<circle cx="90" cy="26" r="5" fill="${border}" stroke="${dark}" stroke-width="1.2"/>` +
      `</svg>`;
  }
  return svg ? `url('data:image/svg+xml,${encodeURIComponent(svg)}')` : "";
}

export function listarSkinsDisponiveis() {
  return Object.values(CATALOGO_SKINS_T20);
}

export function obterSkinPorId(skinId) {
  const raw = String(skinId || "padrao").trim().toLowerCase();
  const id = ALIAS_SKINS_LEGADAS[raw] || raw;
  return CATALOGO_SKINS_T20[id] || CATALOGO_SKINS_T20.padrao;
}

export function obterSkinGlobal() {
  try {
    return obterSkinPorId(globalThis.game?.settings?.get(MODULE_ID, SETTING_SKIN_GLOBAL_T20));
  } catch {
    return CATALOGO_SKINS_T20.padrao;
  }
}

function _hexParaRgba(hex, alpha = 0.86) {
  const clean = String(hex || "#141824").replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return `rgba(20, 24, 36, ${alpha})`;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Monta uma skin customizada combinando uma paleta da Teoria das Cores (2–3 cores)
 * com o retrato do personagem (`actor.img`) ou URL customizada no fundo.
 */
export function montarSkinCustomizada(actor = null, cfgOpcional = null) {
  const salvo = cfgOpcional || actor?.flags?.[MODULE_ID]?.[FLAG_SKIN_CUSTOM] || {};
  const paleta = PALETAS_TEORIA_CORES_T20[salvo.paletaId] || PALETAS_TEORIA_CORES_T20.comp_cobalto_ambar;
  const tone = salvo.tone || paleta.tone || "dark";
  const bg = salvo.bg || paleta.bg;
  const accent = salvo.accent || paleta.accent;
  const border = salvo.border || paleta.border;
  const usarRetrato = salvo.usarRetrato !== false;
  const bgCustomUrl = String(salvo.bgCustomUrl || "").trim();
  const imgUrl = bgCustomUrl || (usarRetrato && actor?.img ? actor.img : "");
  const isLight = tone === "light";

  const vars = {
    "--t20-skin-bg": bg,
    "--t20-skin-surface": _hexParaRgba(bg, isLight ? 0.88 : 0.84),
    "--t20-skin-accent": accent,
    "--t20-skin-border": border,
    "--t20-skin-text": isLight ? "#1f1914" : "#f3f4f8",
    "--t20-skin-muted": isLight ? "#594c3f" : "#b4bdd1",
    "--t20-skin-chat-bg": bg,
    "--t20-skin-header-bg": bg,
    "--t20-skin-header-text": isLight ? "#1f1914" : "#f3f4f8",
  };
  if (imgUrl) {
    let urlSegura = imgUrl;
    try {
      urlSegura = encodeURI(decodeURI(imgUrl));
    } catch {
      urlSegura = imgUrl;
    }
    vars["--t20-skin-bg-image"] = `url('${urlSegura}')`;
  }

  return {
    id: "custom_player",
    grupo: "classicos",
    kind: imgUrl ? "custom" : "tema",
    tone,
    nome: `Customizada (${paleta.nome})`,
    descricao: `Teoria das Cores (${paleta.grupo}) com ${usarRetrato ? "retrato do personagem" : "fundo personalizado"}.`,
    paletaId: paleta.id,
    vars,
  };
}

/**
 * Resolve a skin efetiva de um Ator (prioriza skin individual do ator; fallback na skin global do cliente).
 */
export function obterSkinDoAtor(actor) {
  const idAtor = actor?.flags?.[MODULE_ID]?.[FLAG_SKIN_FICHA];
  if (idAtor === "custom_player") {
    return montarSkinCustomizada(actor);
  }
  if (idAtor && idAtor !== "herdar") {
    const resolvida = obterSkinPorId(idAtor);
    if (resolvida) return resolvida;
  }
  return obterSkinGlobal();
}

/**
 * Aplica ou remove completamente a skin CSS em um HTMLElement (ficha ou cartão de chat).
 */
export function aplicarSkinEmElemento(el, skinId, actorOpcional = null) {
  if (!el || !el.style) return null;
  const skin =
    skinId && typeof skinId === "object"
      ? skinId
      : String(skinId || "").toLowerCase() === "custom_player"
      ? montarSkinCustomizada(actorOpcional)
      : obterSkinPorId(skinId);
  // Sempre limpa todas as variáveis anteriores antes de aplicar a nova (evita vazamento de watermark/bg-image)
  for (const k of TODAS_VARS_SKIN) {
    el.style.removeProperty?.(k);
  }
  const moldura = obterMolduraDoAtor(actorOpcional);
  if (skin.id === "padrao") {
    el.removeAttribute?.("data-t20-skin");
    el.removeAttribute?.("data-t20-skin-kind");
    el.removeAttribute?.("data-t20-skin-tone");
  } else {
    el.setAttribute?.("data-t20-skin", skin.id);
    el.setAttribute?.("data-t20-skin-kind", skin.kind || "tema");
    el.setAttribute?.("data-t20-skin-tone", skin.tone || "dark");
    for (const [k, v] of Object.entries(skin.vars)) {
      el.style.setProperty?.(k, v);
    }
  }
  el.style.setProperty?.("--t20-card-frame-url", gerarUrlMolduraCartaSkin(skin, moldura.id));
  el.setAttribute?.("data-t20-moldura", moldura.id);
  el.setAttribute?.("data-t20-moldura-tipo", moldura.tipo || "svg");
  if (moldura.tipo === "mask" && moldura.maskUrl) {
    el.style.setProperty?.("--t20-card-mask-url", `url('${moldura.maskUrl}')`);
    if (moldura.cornerUrl) {
      el.style.setProperty?.("--t20-corner-mask-url", `url('${moldura.cornerUrl}')`);
    }
  } else if (moldura.tipo === "svg_corners") {
    const cornerSvg = gerarUrlCantoMolduraSvg(skin, moldura.id);
    if (cornerSvg) el.style.setProperty?.("--t20-corner-svg-url", cornerSvg);
    const bottomSvg = gerarUrlCantoInferiorMolduraSvg(skin, moldura.id);
    if (bottomSvg) el.style.setProperty?.("--t20-corner-bottom-svg-url", bottomSvg);
  }
  const crestSvg = gerarUrlCrestMolduraSvg(skin, moldura.id);
  if (crestSvg) el.style.setProperty?.("--t20-crest-svg-url", crestSvg);
  return skin;
}

/** Define a skin individual de um Ator (`"herdar"` remove o override individual). */
export async function definirSkinDoAtor(actor, skinId = "herdar", customCfg = null, molduraEstilo = null, estiloCarta = null) {
  if (!actor || typeof actor.setFlag !== "function") return null;
  const val = skinId === "herdar" ? "herdar" : obterSkinPorId(skinId).id;
  if (val === "custom_player" && customCfg) {
    await actor.setFlag(MODULE_ID, FLAG_SKIN_CUSTOM, customCfg);
  }
  if (molduraEstilo && CATALOGO_MOLDURAS_T20[molduraEstilo]) {
    await actor.setFlag(MODULE_ID, FLAG_MOLDURA_ESTILO, molduraEstilo);
  }
  if (estiloCarta && CATALOGO_ESTILOS_CARTA_T20[estiloCarta]) {
    await actor.setFlag(MODULE_ID, FLAG_ESTILO_CARTA, estiloCarta);
  }
  await actor.setFlag(MODULE_ID, FLAG_SKIN_FICHA, val);
  return val;
}

function _renderGrupoOpcoes(rotulo, skins, atual) {
  const opts = skins
    .map((s) => {
      const label = s.grupo === "deuses" ? `${s.nome} — ${s.descricao.split(" — ")[0]}` : s.nome;
      return `<option value="${s.id}" ${atual === s.id ? "selected" : ""}>${escapeHtml(label)}</option>`;
    })
    .join("");
  return `<optgroup label="${escapeHtml(rotulo)}">${opts}</optgroup>`;
}

/** Abre um DialogV2 organizado por categorias para escolher a Skin Global ou Individual de um Ator. */
export async function abrirSeletorSkinT20(actorOpcional = null) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (!DialogV2?.prompt) return null;

  const atualRaw = actorOpcional
    ? (actorOpcional.flags?.[MODULE_ID]?.[FLAG_SKIN_FICHA] || "herdar")
    : obterSkinGlobal().id;
  const atual = atualRaw === "herdar" ? "herdar" : obterSkinPorId(atualRaw).id;

  const todas = listarSkinsDisponiveis();
  const classicos = todas.filter((s) => s.grupo === "classicos");
  const papeis = todas.filter((s) => s.grupo === "papeis_parede");
  const classes = todas.filter((s) => s.grupo === "classes");
  const estilizadas = todas.filter((s) => s.grupo === "estilizadas");
  const deuses = todas.filter((s) => s.grupo === "deuses");

  const opcoesHtml = [
    ...(actorOpcional
      ? [`<option value="herdar" ${atual === "herdar" ? "selected" : ""}>Herdar Skin Global (${escapeHtml(obterSkinGlobal().nome)})</option>`]
      : []),
    _renderGrupoOpcoes("Padrão, Carta T20 & Temas Clássicos", classicos, atual),
    _renderGrupoOpcoes("Papéis de Parede & Jogos (Ravenswatch, Hollow Knight, Estilos)", papeis, atual),
    _renderGrupoOpcoes("Cartas de Classes & Variantes T20 (16 classes)", classes, atual),
    _renderGrupoOpcoes("Fichas Estilizadas (Bico-de-Pena Oficial)", estilizadas, atual),
    _renderGrupoOpcoes("Panteão de Arton — 20 Deuses Maiores (com Símbolo Sagrado)", deuses, atual),
  ].join("");

  const titulo = actorOpcional
    ? `Skin da Ficha: ${actorOpcional.name}`
    : "Skin Global T20 (Fichas & Chat)";

  const customSalvo = actorOpcional?.flags?.[MODULE_ID]?.[FLAG_SKIN_CUSTOM] || {};
  const molduraAtual = obterMolduraDoAtor(actorOpcional).id;
  const molduraAtivaAtual = actorOpcional?.flags?.[MODULE_ID]?.molduraCarta !== false;
  const estiloCartaAtual = obterEstiloCartaDoAtor(actorOpcional).id;
  const molduraOpcoesHtml = Object.values(CATALOGO_MOLDURAS_T20)
    .map((m) => `<option value="${m.id}" ${molduraAtual === m.id ? "selected" : ""}>${escapeHtml(m.nome)}</option>`)
    .join("");
  const estiloCartaOpcoesHtml = Object.values(CATALOGO_ESTILOS_CARTA_T20)
    .map((e) => `<option value="${e.id}" ${estiloCartaAtual === e.id ? "selected" : ""}>${escapeHtml(e.nome)}</option>`)
    .join("");
  const palAtual = PALETAS_TEORIA_CORES_T20[customSalvo.paletaId] || PALETAS_TEORIA_CORES_T20.comp_cobalto_ambar;
  const palGrupos = {};
  for (const p of Object.values(PALETAS_TEORIA_CORES_T20)) {
    if (!palGrupos[p.grupo]) palGrupos[p.grupo] = [];
    palGrupos[p.grupo].push(p);
  }
  const palOpcoesHtml = Object.entries(palGrupos)
    .map(
      ([grp, list]) =>
        `<optgroup label="${escapeHtml(grp)}">${list
          .map(
            (p) =>
              `<option value="${p.id}" data-bg="${p.bg}" data-accent="${p.accent}" data-border="${p.border}" data-tone="${p.tone}" ${
                palAtual.id === p.id ? "selected" : ""
              }>${escapeHtml(p.nome)}</option>`
          )
          .join("")}</optgroup>`
    )
    .join("");

  const customHtml = actorOpcional
    ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px;align-items:end;">
        <div>
          <label style="display:flex;align-items:center;justify-content:space-between;font-size:0.82rem;font-weight:600;">
            <span>Moldura da Ficha / Carta:</span>
            <span style="display:inline-flex;align-items:center;gap:4px;font-weight:500;cursor:pointer;">
              <input type="checkbox" name="molduraAtiva" ${molduraAtivaAtual ? "checked" : ""} /> Exibir Moldura
            </span>
          </label>
          <select name="molduraEstilo" style="width:100%;height:32px;margin-top:4px;">${molduraOpcoesHtml}</select>
        </div>
        <div>
          <label style="font-size:0.82rem;font-weight:600;">Padrão Estético da Carta (Carrossel):</label>
          <select name="estiloCarta" style="width:100%;height:32px;margin-top:4px;">${estiloCartaOpcoesHtml}</select>
        </div>
      </div>
      <details ${atual === "custom_player" ? "open" : ""} style="margin-top:8px;padding:8px;border:1px solid rgba(180,150,90,0.45);border-radius:6px;">
        <summary style="cursor:pointer;font-weight:700;margin-bottom:6px;">Personalizar Skin Customizada (Retrato / Imagem + Teoria das Cores)</summary>
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:6px;">
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" name="usarRetrato" ${customSalvo.usarRetrato !== false ? "checked" : ""} />
            Usar retrato do personagem como imagem de fundo
          </label>
          <div>
            <label style="font-size:0.82rem;font-weight:600;">Harmonia pela Teoria das Cores (15 combinações de 2–3 cores):</label>
            <select name="paletaId" style="width:100%;height:32px;margin-top:4px;">
              ${palOpcoesHtml}
            </select>
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
            <label style="font-size:0.78rem;">Cor 1 (Fundo)<input type="color" name="customBg" value="${escapeHtml(customSalvo.bg || palAtual.bg)}" style="width:100%;height:28px;margin-top:2px;"/></label>
            <label style="font-size:0.78rem;">Cor 2 (Destaque)<input type="color" name="customAccent" value="${escapeHtml(customSalvo.accent || palAtual.accent)}" style="width:100%;height:28px;margin-top:2px;"/></label>
            <label style="font-size:0.78rem;">Cor 3 (Borda)<input type="color" name="customBorder" value="${escapeHtml(customSalvo.border || palAtual.border)}" style="width:100%;height:28px;margin-top:2px;"/></label>
          </div>
          <div style="display:grid;grid-template-columns:100px 1fr;gap:8px;align-items:end;">
            <label style="font-size:0.78rem;">Tom
              <select name="customTone" style="width:100%;height:30px;margin-top:2px;">
                <option value="dark" ${(customSalvo.tone || palAtual.tone) === "dark" ? "selected" : ""}>Escuro</option>
                <option value="light" ${(customSalvo.tone || palAtual.tone) === "light" ? "selected" : ""}>Claro</option>
              </select>
            </label>
            <label style="font-size:0.78rem;">Imagem de fundo (Foundry ou Upload salvo no Mundo)
              <div style="display:flex;gap:4px;margin-top:2px;">
                <input type="text" name="bgCustomUrl" value="${escapeHtml(customSalvo.bgCustomUrl || "")}" placeholder="modules/t20-extras/img/..." style="flex:1;height:30px;"/>
                <button type="button" data-skin-picker title="Selecionar imagem no diretório do Foundry" style="width:auto;padding:0 8px;height:30px;"><i class="fas fa-folder-open"></i></button>
                <button type="button" data-skin-upload-btn title="Enviar imagem local (salva na pasta do Mundo)" style="width:auto;padding:0 8px;height:30px;"><i class="fas fa-upload"></i></button>
                <input type="file" accept="image/*" data-skin-upload-input style="display:none;"/>
              </div>
            </label>
          </div>
        </div>
      </details>`
    : "";

  const skinCardsHtml = [
    ...(actorOpcional
      ? [`<button type="button" class="p-skin-card ${atual === "herdar" ? "is-selected" : ""}" data-skin-pick="herdar" data-skin-grupo="classicos" data-skin-nome="herdar skin global"><span class="p-skin-swatch" style="background:linear-gradient(135deg,#333,#777);"></span><span class="p-skin-card-name">Herdar Global</span></button>`]
      : []),
    ...todas.map((s) => {
      const bg = s.vars?.["--t20-skin-bg"] || "#f3ede0";
      const acc = s.vars?.["--t20-skin-accent"] || "#8c1d18";
      const bdr = s.vars?.["--t20-skin-border"] || "#a89068";
      const bgImg = s.vars?.["--t20-skin-bg-image"] || s.vars?.["--t20-skin-watermark"] || "";
      const swatchStyle = bgImg
        ? `background-color:${bg};background-image:${bgImg};background-size:cover;background-position:center;border-color:${bdr};`
        : `background:linear-gradient(135deg,${bg} 55%,${acc} 100%);border-color:${bdr};`;
      return `<button type="button" class="p-skin-card ${atual === s.id ? "is-selected" : ""}" data-skin-pick="${s.id}" data-skin-grupo="${s.grupo}" data-skin-nome="${escapeHtml(s.nome.toLowerCase())}" title="${escapeHtml(s.descricao || s.nome)}"><span class="p-skin-swatch" style="${swatchStyle}"><span class="p-skin-dots"><i style="background:${bg}"></i><i style="background:${acc}"></i><i style="background:${bdr}"></i></span></span><span class="p-skin-card-name">${escapeHtml(s.nome)}</span></button>`;
    }),
  ].join("");

  const seletorVisualHtml = `
    <input type="hidden" name="skinId" value="${escapeHtml(atual)}" />
    <div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;">
      <input type="text" data-skin-busca placeholder="Buscar entre ${todas.length} skins..." style="flex:1;height:30px;padding:0 8px;" />
      <span data-skin-atual-lbl style="font-size:0.78rem;opacity:0.85;white-space:nowrap;">Atual: <strong>${escapeHtml(atual === "herdar" ? "Herdar Global" : obterSkinPorId(atual).nome)}</strong></span>
    </div>
    <div class="p-skin-tabs">
      <button type="button" class="is-active" data-skin-tab="todas">Todas (${todas.length})</button>
      <button type="button" data-skin-tab="classicos">Clássicos (${classicos.length})</button>
      <button type="button" data-skin-tab="papeis_parede">Papéis de Parede (${papeis.length})</button>
      <button type="button" data-skin-tab="classes">Classes (${classes.length})</button>
      <button type="button" data-skin-tab="estilizadas">Estilizadas (${estilizadas.length})</button>
      <button type="button" data-skin-tab="deuses">Deuses (${deuses.length})</button>
    </div>
    <div class="p-skin-grid">${skinCardsHtml}</div>
  `;

  return DialogV2.prompt({
    window: { title: titulo },
    position: { width: 760 },
    content: `<div class="p-skin-dialog-body" style="display:flex;flex-direction:column;align-items:stretch;gap:8px;width:100%;margin-bottom:8px;">${seletorVisualHtml}${customHtml}</div>`,
    rejectClose: false,
    render: (_ev, dialog) => {
      const root = dialog?.element?.[0] || dialog?.element || _ev?.target?.element;
      if (!root?.querySelector) return;
      const selSkin = root.querySelector('[name="skinId"]');
      const lblAtual = root.querySelector('[data-skin-atual-lbl]');
      const inBusca = root.querySelector('[data-skin-busca]');
      const tabs = Array.from(root.querySelectorAll('[data-skin-tab]'));
      const cards = Array.from(root.querySelectorAll('[data-skin-pick]'));
      const selPal = root.querySelector('[name="paletaId"]');
      const inBg = root.querySelector('[name="customBg"]');
      const inAcc = root.querySelector('[name="customAccent"]');
      const inBdr = root.querySelector('[name="customBorder"]');
      const selTone = root.querySelector('[name="customTone"]');
      const inUrl = root.querySelector('[name="bgCustomUrl"]');
      const chkRetrato = root.querySelector('[name="usarRetrato"]');
      const btnPicker = root.querySelector('[data-skin-picker]');
      const btnUpload = root.querySelector('[data-skin-upload-btn]');
      const inUpload = root.querySelector('[data-skin-upload-input]');
      const det = root.querySelector("details");

      let tabAtiva = "todas";
      const filtrarCards = () => {
        const q = String(inBusca?.value || "").trim().toLowerCase();
        for (const c of cards) {
          const matchTab = tabAtiva === "todas" || c.dataset.skinGrupo === tabAtiva;
          const matchQ = !q || (c.dataset.skinNome || "").includes(q);
          c.style.display = matchTab && matchQ ? "" : "none";
        }
      };
      for (const t of tabs) {
        t.addEventListener("click", () => {
          tabAtiva = t.dataset.skinTab || "todas";
          for (const x of tabs) x.classList.toggle("is-active", x === t);
          filtrarCards();
        });
      }
      inBusca?.addEventListener("input", filtrarCards);
      for (const c of cards) {
        c.addEventListener("click", () => {
          const id = c.dataset.skinPick || "padrao";
          if (selSkin) selSkin.value = id;
          for (const x of cards) x.classList.toggle("is-selected", x === c);
          if (lblAtual) lblAtual.innerHTML = `Atual: <strong>${escapeHtml(c.querySelector(".p-skin-card-name")?.textContent || id)}</strong>`;
          if (det && id === "custom_player") det.open = true;
        });
      }

      selPal?.addEventListener("change", () => {
        const pal = PALETAS_TEORIA_CORES_T20[selPal.value];
        if (!pal) return;
        if (inBg) inBg.value = pal.bg;
        if (inAcc) inAcc.value = pal.accent;
        if (inBdr) inBdr.value = pal.border;
        if (selTone) selTone.value = pal.tone || "dark";
        if (selSkin) selSkin.value = "custom_player";
      });

      for (const ctrl of [inBg, inAcc, inBdr, selTone]) {
        ctrl?.addEventListener("input", () => {
          if (selSkin) selSkin.value = "custom_player";
        });
      }

      const FP = globalThis.foundry?.applications?.apps?.FilePicker?.implementation || globalThis.FilePicker;
      btnPicker?.addEventListener("click", () => {
        if (!FP) return;
        const fp = new FP({
          type: "image",
          current: inUrl?.value || `worlds/${globalThis.game?.world?.id || ""}`,
          callback: (pathEscolhido) => {
            if (inUrl) inUrl.value = pathEscolhido;
            if (chkRetrato) chkRetrato.checked = false;
            if (selSkin) selSkin.value = "custom_player";
          },
        });
        fp.render(true);
      });

      btnUpload?.addEventListener("click", () => inUpload?.click());
      inUpload?.addEventListener("change", async () => {
        const file = inUpload.files?.[0];
        if (!file || !FP) return;
        const worldId = globalThis.game?.world?.id || "world";
        const targetDir = `worlds/${worldId}/parasita-skins`;
        try {
          await FP.createDirectory?.("data", targetDir).catch(() => {});
          const res = await FP.upload("data", targetDir, file, {}, { notify: false });
          if (res?.path) {
            if (inUrl) inUrl.value = res.path;
            if (chkRetrato) chkRetrato.checked = false;
            if (selSkin) selSkin.value = "custom_player";
            globalThis.ui?.notifications?.info?.(`Imagem salva no mundo: ${res.path}`);
          }
        } catch (err) {
          globalThis.ui?.notifications?.error?.(`Falha ao enviar imagem local: ${err?.message || err}`);
        }
      });
    },
    ok: {
      label: "Aplicar Skin",
      callback: async (_ev, button) => {
        const f = button.form;
        const skinId = f?.querySelector?.('[name="skinId"]')?.value || "padrao";
        if (actorOpcional) {
          const molduraEstilo = f?.querySelector?.('[name="molduraEstilo"]')?.value || molduraAtual;
          const molduraAtiva = Boolean(f?.querySelector?.('[name="molduraAtiva"]')?.checked);
          const estiloCarta = f?.querySelector?.('[name="estiloCarta"]')?.value || estiloCartaAtual;
          const customCfg =
            skinId === "custom_player"
              ? {
                  paletaId: f?.querySelector?.('[name="paletaId"]')?.value || palAtual.id,
                  bg: f?.querySelector?.('[name="customBg"]')?.value || palAtual.bg,
                  accent: f?.querySelector?.('[name="customAccent"]')?.value || palAtual.accent,
                  border: f?.querySelector?.('[name="customBorder"]')?.value || palAtual.border,
                  tone: f?.querySelector?.('[name="customTone"]')?.value || palAtual.tone,
                  usarRetrato: Boolean(f?.querySelector?.('[name="usarRetrato"]')?.checked),
                  bgCustomUrl: String(f?.querySelector?.('[name="bgCustomUrl"]')?.value || "").trim(),
                }
              : null;
          await actorOpcional.setFlag?.(MODULE_ID, "molduraCarta", molduraAtiva);
          await definirSkinDoAtor(actorOpcional, skinId, customCfg, molduraEstilo, estiloCarta);
          const skinEfetiva = obterSkinDoAtor(actorOpcional);
          const el = actorOpcional.sheet?.element?.[0] || actorOpcional.sheet?.element;
          if (el) aplicarSkinEmElemento(el, skinEfetiva, actorOpcional);
          actorOpcional.sheet?.render?.();
          globalThis.ui?.notifications?.info?.(`Skin aplicada em ${actorOpcional.name}: ${skinEfetiva.nome}`);
        } else if (globalThis.game?.settings?.set) {
          await globalThis.game.settings.set(MODULE_ID, SETTING_SKIN_GLOBAL_T20, skinId);
          _reaplicarSkinEmJanelasAbertas();
          globalThis.ui?.notifications?.info?.(`Skin global aplicada: ${obterSkinPorId(skinId).nome}`);
        }
      },
    },
  });
}

function _reaplicarSkinEmJanelasAbertas() {
  const globalSkin = obterSkinGlobal();
  if (typeof globalThis.document === "undefined") return;
  for (const el of globalThis.document.querySelectorAll(".chat-message")) {
    aplicarSkinEmElemento(el, globalSkin);
  }
  const janelas = [
    ...Object.values(globalThis.ui?.windows || {}),
    ...(globalThis.foundry?.applications?.instances?.values?.() || []),
  ];
  for (const app of janelas) {
    const actor = app?.document?.documentName === "Actor" ? app.document : app?.actor;
    const el = app?.element?.[0] || app?.element;
    if (el && actor) aplicarSkinEmElemento(el, obterSkinDoAtor(actor), actor);
  }
}

function _garantirBotaoSkinNoCabecalho(el, actor) {
  if (!el || !actor || typeof globalThis.document === "undefined") return;
  if (!actor.isOwner && !globalThis.game?.user?.isGM) return;
  if (el.classList?.contains?.("parasita-actor-sheet")) return; // Já tem botão dedicado na barra interna
  const header = el.querySelector?.(".window-header");
  if (!header) return;
  if (header.querySelector?.(".parasita-btn-skin-ator, [data-action='parasita-skin-ator']")) return;

  const btn = globalThis.document.createElement("a");
  btn.className = "header-button control parasita-btn-skin-ator";
  btn.title = "Escolher Skin da Ficha T20";
  btn.innerHTML = `<i class="fas fa-palette"></i> Skin`;
  btn.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    abrirSeletorSkinT20(actor);
  });

  const closeBtn = header.querySelector?.(".close, [data-action='close']");
  if (closeBtn && closeBtn.parentElement === header) {
    header.insertBefore(btn, closeBtn);
  } else {
    header.appendChild(btn);
  }
}

let _hooksSkinRegistrados = false;
export function registrarHooksSkinsT20(estaAtivoFn = () => true) {
  if (_hooksSkinRegistrados || typeof globalThis.Hooks?.on !== "function") return;
  _hooksSkinRegistrados = true;

  const _aoRenderizarFicha = (app, html) => {
    if (!estaAtivoFn()) return;
    const el = html instanceof HTMLElement ? html : html?.[0] || app?.element?.[0] || app?.element;
    const actor = app?.document?.documentName === "Actor" ? app.document : app?.actor;
    if (!el || !actor) return;
    aplicarSkinEmElemento(el, obterSkinDoAtor(actor), actor);
    _garantirBotaoSkinNoCabecalho(el, actor);
  };

  globalThis.Hooks.on("renderActorSheetV2", _aoRenderizarFicha);
  globalThis.Hooks.on("renderActorSheet", _aoRenderizarFicha);

  // Foundry VTT v13/v14 nativo para cartões de chat
  globalThis.Hooks.on("renderChatMessageHTML", (message, html) => {
    if (!estaAtivoFn()) return;
    const el = html instanceof HTMLElement ? html : html?.[0];
    if (!el) return;
    const speakerActor = message?.speaker?.actor ? globalThis.game?.actors?.get?.(message.speaker.actor) : null;
    const skin = speakerActor ? obterSkinDoAtor(speakerActor) : obterSkinGlobal();
    aplicarSkinEmElemento(el, skin.id);
  });
}

export function aoMudarSkinGlobal() {
  _reaplicarSkinEmJanelasAbertas();
}
