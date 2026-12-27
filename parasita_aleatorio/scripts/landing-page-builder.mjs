/**
 * ParasitaAleatório — Assistente & Gerador de Landing Page + Carrossel de Cartas + Construtor de Cômodos na Base
 *
 * Perfis suportados:
 *  1. `home_poster_mapa`: Home/Menu com fundo Pôster Mapa de Arton (`colecao-arton-mapas/30a-Poster-mapa.webp`)
 *     + Carrossel de Cartas dos Jogadores (combinando com a Skin da ficha de cada jogador) + Tiles MATT com Macros reais.
 *  2. `home_tormenta_desktop`: Home/Menu widescreen com fundo `FundoDeTela-Tormenta-Desktop.webp`
 *     + Carrossel de Cartas + Tiles MATT funcionais.
 *  3. `base_interativa`: Perfil Base/Domínio vinculado ao mapa ativo (ex.: cena `turuga`) e à ficha de Base (`type: "bases"`),
 *     permitindo construir cômodos diretamente no mapa (Tile com planta baixa + 4 Paredes com Porta + Luz Ambiente opcional)
 *     com clique interativo no canvas ou alocação automática em grade, além de demolição em 1 clique e relay via Socket GM.
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { aplicarIconeParasitaNaJanela } from "./ui-helpers.mjs";
import { abrirAssistenteBaseDominio } from "./base-dominio-app.mjs";
import { emitirAcaoParasitaSocket, registrarHandlerSocket } from "./parasita-socket.mjs";
import { gerarUrlCantoInferiorMolduraSvg, gerarUrlCantoMolduraSvg, gerarUrlCrestMolduraSvg, gerarUrlMolduraCartaSkin, obterEstiloCartaDoAtor, obterMolduraDoAtor, obterSkinDoAtor } from "./t20-skins.mjs";

export const PERFIS_LANDING_PAGE_T20 = {
  home_poster_mapa: {
    id: "home_poster_mapa",
    nome: "Home / Menu — Pôster Mapa de Arton",
    categoria: "home",
    descricao: "Landing Page clássica com o Pôster Mapa de Arton, carrossel de cartas dos jogadores e botões MATT.",
    background: `modules/${MODULE_ID}/img/colecao-arton-mapas/30a-Poster-mapa.webp`,
    backgroundAlternativo: `modules/${MODULE_ID}/img/colecao-arton-mapas/30b-Poster-mapa-limpo.webp`,
    width: 3000,
    height: 2100,
    grid: 100,
  },
  home_tormenta_desktop: {
    id: "home_tormenta_desktop",
    nome: "Home / Menu — Fundo Tormenta Desktop",
    categoria: "home",
    descricao: "Landing Page widescreen (16:9) com FundoDeTela-Tormenta-Desktop, carrossel estilo baralho e menu rápido.",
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
  { id: "campanha", label: "Campanha & Regras", icone: "fas fa-book-open", macro: "ParasitaAleatorio.campanha();" },
  { id: "skin", label: "Skin da Ficha", icone: "fas fa-palette", macro: "ParasitaAleatorio.skin(game.user.character || canvas.tokens.controlled[0]?.actor);" },
];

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
  { id: "mesa_guerra", nome: "Mesa Tática / Mapa", tamanhoGrid: 2, img: `/modules/${MODULE_ID}/parasita_aleatorio/assets/landing/mobilia_mesa_guerra.svg` },
  { id: "cama", nome: "Cama / Beliche", tamanhoGrid: 1, img: `/modules/${MODULE_ID}/parasita_aleatorio/assets/landing/mobilia_cama.svg` },
  { id: "bau", nome: "Baú do Grupo", tamanhoGrid: 1, img: `/modules/${MODULE_ID}/parasita_aleatorio/assets/landing/mobilia_bau.svg` },
  { id: "estante", nome: "Estante de Tomos", tamanhoGrid: 1, img: `/modules/${MODULE_ID}/parasita_aleatorio/assets/landing/mobilia_estante.svg` },
  { id: "forja_bigorna", nome: "Bigorna & Forja", tamanhoGrid: 2, img: `/modules/${MODULE_ID}/parasita_aleatorio/assets/landing/mobilia_forja_bigorna.svg` },
  { id: "altar", nome: "Altar Sagrado", tamanhoGrid: 1, img: `/modules/${MODULE_ID}/parasita_aleatorio/assets/landing/mobilia_altar.svg` },
  { id: "bancada_alquimia", nome: "Bancada Alquímica", tamanhoGrid: 2, img: `/modules/${MODULE_ID}/parasita_aleatorio/assets/landing/mobilia_bancada_alquimia.svg` },
  { id: "fogueira", nome: "Lareira / Braseiro", tamanhoGrid: 1, img: `/modules/${MODULE_ID}/parasita_aleatorio/assets/landing/mobilia_fogueira.svg` },
];

const _BOTAO_SVG_VALIDOS = new Set(["ficha", "calendario", "loja", "bau", "campanha", "skin", "base_sheet"]);
const _COMODO_SVG_VALIDOS = new Set(CATALOGO_COMODOS_MAPA_T20.map((c) => c.id));

/** Retorna o caminho físico `.svg` no módulo (100% compatível com FilePathField do Foundry v14). */
export function gerarImagemBotaoTileSVG(label = "Botão", botaoId = "") {
  const id = String(botaoId || "").trim().toLowerCase();
  const key = _BOTAO_SVG_VALIDOS.has(id) ? id : "ficha";
  return `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/btn_${key}.svg`;
}

/** Retorna o caminho físico `.svg` da planta do cômodo no módulo (compatível com Foundry v14). */
export function gerarPlantaComodoSVG(comodo) {
  const id = String(comodo?.id || "").trim().toLowerCase();
  const key = _COMODO_SVG_VALIDOS.has(id) ? id : "alojamento";
  return `modules/${MODULE_ID}/parasita_aleatorio/assets/landing/comodo_${key}.svg`;
}

function _montarEstiloCartaSkin(actor) {
  const skin = obterSkinDoAtor(actor);
  const moldura = obterMolduraDoAtor(actor);
  const estiloCarta = obterEstiloCartaDoAtor(actor);
  const frameUrl = gerarUrlMolduraCartaSkin(skin, moldura.id);
  const vars = {
    "--t20-skin-bg": skin.vars?.["--t20-skin-bg"] || "#f3ede0",
    "--t20-skin-surface": skin.vars?.["--t20-skin-surface"] || "#fbf7ee",
    "--t20-skin-accent": skin.vars?.["--t20-skin-accent"] || "#8c1d18",
    "--t20-skin-border": skin.vars?.["--t20-skin-border"] || "#a89068",
    "--t20-skin-text": skin.vars?.["--t20-skin-text"] || "#221913",
    "--t20-skin-muted": skin.vars?.["--t20-skin-muted"] || "#5c4b3c",
    "--t20-card-frame-url": frameUrl,
    ...(moldura.tipo === "mask" && moldura.maskUrl ? { "--t20-card-mask-url": `url('${moldura.maskUrl}')` } : {}),
    ...(moldura.tipo === "mask" && moldura.cornerUrl ? { "--t20-corner-mask-url": `url('${moldura.cornerUrl}')` } : {}),
    ...(moldura.tipo === "svg_corners" ? { "--t20-corner-svg-url": gerarUrlCantoMolduraSvg(skin, moldura.id) } : {}),
    ...(moldura.tipo === "svg_corners" && gerarUrlCantoInferiorMolduraSvg(skin, moldura.id) ? { "--t20-corner-bottom-svg-url": gerarUrlCantoInferiorMolduraSvg(skin, moldura.id) } : {}),
    ...(gerarUrlCrestMolduraSvg(skin, moldura.id) ? { "--t20-crest-svg-url": gerarUrlCrestMolduraSvg(skin, moldura.id) } : {}),
  };
  return {
    skinId: skin.id,
    skinNome: skin.nome,
    molduraId: moldura.id,
    molduraTipo: moldura.tipo || "svg",
    estiloCartaId: estiloCarta.id,
    estiloCartaNumeral: estiloCarta.numeral,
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
 * Gera especificações de Tiles pré-configurados para Monk's Active Tile Triggers (MATT)
 * com visual de botão rotulado e vínculo a Macros reais.
 */
export function gerarSpecTilesMATT(perfilId = "home_poster_mapa", { width = null, height = null, macroIds = {} } = {}) {
  const perfil = PERFIS_LANDING_PAGE_T20[perfilId] || PERFIS_LANDING_PAGE_T20.home_poster_mapa;
  const w = Number(width || perfil.width || 1920);
  const h = Number(height || perfil.height || 1080);

  const botoes = perfil.categoria === "base"
    ? [
        { id: "base_sheet", label: "Ficha da Base", macro: "ParasitaAleatorio.landingPage('base_interativa');" },
        ...BOTOES_MENU_LANDING_T20.slice(0, 4),
      ]
    : BOTOES_MENU_LANDING_T20;

  // Respeita margens mortas do Foundry v14 (barra lateral direita e hotbar inferior)
  const tileW = Math.round(Math.min(200, (w * 0.72) / botoes.length));
  const tileH = Math.round(Math.min(72, h * 0.075));
  const gap = Math.round(tileW * 0.09);
  const totalW = botoes.length * tileW + (botoes.length - 1) * gap;
  const startX = Math.round((w - totalW) / 2);
  const posY = Math.round(h - tileH - Math.max(96, h * 0.1));

  return botoes.map((btn, idx) => ({
    texture: { src: gerarImagemBotaoTileSVG(btn.label, btn.id) },
    x: startX + idx * (tileW + gap),
    y: posY,
    width: tileW,
    height: tileH,
    alpha: 0.95,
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
 * Monta os dados de criação de uma nova Cena de Landing Page no Foundry VTT v14.
 */
export function montarSpecCenaLandingPage(perfilId = "home_poster_mapa", { usarMapaLimpo = false } = {}) {
  const perfil = PERFIS_LANDING_PAGE_T20[perfilId] || PERFIS_LANDING_PAGE_T20.home_poster_mapa;
  const bg = String((usarMapaLimpo && perfil.backgroundAlternativo ? perfil.backgroundAlternativo : perfil.background) || "").replace(/^\//, "");
  return {
    name: `Landing Page — ${perfil.nome}`,
    background: { src: bg },
    width: perfil.width,
    height: perfil.height,
    grid: { type: 1, size: perfil.grid || 100, alpha: 0 },
    padding: 0,
    tokenVision: false,
    fog: { exploration: false },
    flags: {
      [MODULE_ID]: {
        landingPage: true,
        perfilId: perfil.id,
      },
    },
  };
}

/**
 * Monta a especificação completa de construção de um Cômodo no Mapa (Tile + 4 Paredes com Porta + Luz Ambiente).
 */
export function montarSpecComodoNoMapa(scene, comodo, { x = null, y = null, comParedes = true, comLuz = true, buildId = null } = {}) {
  const grid = Number(scene?.grid?.size || 50);
  const largQ = Math.max(2, Number(comodo?.largura || 3));
  const altQ = Math.max(2, Number(comodo?.altura || 3));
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
    },
  };

  const tile = {
    texture: { src: comodo?.img || gerarPlantaComodoSVG(comodo) },
    x: ox,
    y: oy,
    width: w,
    height: h,
    alpha: 0.94,
    flags: flagBase,
  };

  // Paredes perimetrais com porta frontal centralizada na parede inferior
  const portaInicio = ox + Math.floor(largQ / 2) * grid;
  const portaFim = portaInicio + grid;
  const walls = comParedes
    ? [
        { c: [ox, oy, ox + w, oy], move: 20, sense: 20, door: 0, flags: flagBase },
        { c: [ox + w, oy, ox + w, oy + h], move: 20, sense: 20, door: 0, flags: flagBase },
        { c: [ox, oy + h, ox, oy], move: 20, sense: 20, door: 0, flags: flagBase },
        // Parede inferior dividida para encaixar a porta (door: 1)
        ...(portaInicio > ox ? [{ c: [ox, oy + h, portaInicio, oy + h], move: 20, sense: 20, door: 0, flags: flagBase }] : []),
        { c: [portaInicio, oy + h, portaFim, oy + h], move: 20, sense: 20, door: 1, ds: 0, flags: flagBase },
        ...(portaFim < ox + w ? [{ c: [portaFim, oy + h, ox + w, oy + h], move: 20, sense: 20, door: 0, flags: flagBase }] : []),
      ]
    : [];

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
    texture: { src: String(itemObj.img || "icons/svg/house.svg").replace(/^\//, "") },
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
 * Gera Tiles clicáveis de Cartas dos Jogadores diretamente no MAPA da Landing Page (até 6 PJs em destaque).
 */
export function gerarSpecTilesCartasNoMapa(actors = [], { width = 1920, height = 1080 } = {}) {
  const pjs = (Array.isArray(actors) ? actors : (actors?.contents || []))
    .filter((a) => a && a.type === "character" && a.img && !String(a.img).startsWith("data:"))
    .slice(0, 6);
  if (!pjs.length) return [];
  const cardW = Math.round(Math.min(180, (width * 0.72) / pjs.length));
  const cardH = Math.round(cardW * 1.25);
  const gap = Math.round(cardW * 0.14);
  const totalW = pjs.length * cardW + (pjs.length - 1) * gap;
  const startX = Math.round((width - totalW) / 2);
  const posY = Math.round(height * 0.36);

  return pjs.map((pj, idx) => ({
    texture: { src: String(pj.img).replace(/^\//, "") },
    x: startX + idx * (cardW + gap),
    y: posY,
    width: cardW,
    height: cardH,
    alpha: 0.96,
    flags: {
      [MODULE_ID]: {
        landingPageTile: true,
        landingPageCardActorId: pj.id,
        label: pj.name,
      },
    },
  }));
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
function _registrarCliquesTilesLandingNoCanvas() {
  if (_canvasLandingRegistrado || typeof globalThis.Hooks?.on !== "function") return;
  _canvasLandingRegistrado = true;
  globalThis.Hooks.on("canvasReady", (canvasObj) => {
    const stage = canvasObj?.stage || globalThis.canvas?.stage;
    if (!stage?.on) return;
    stage.off?.("pointerdown", _onPointerDownLandingMap);
    stage.on("pointerdown", _onPointerDownLandingMap);
  });
}

function _onPointerDownLandingMap(ev) {
  const scene = globalThis.canvas?.scene;
  const stage = globalThis.canvas?.stage;
  if (!scene || !stage) return;
  const tiles = (scene.tiles?.contents || []).filter((t) => t.flags?.[MODULE_ID]?.landingPageTile);
  if (!tiles.length) return;
  // Só dispara em clique esquerdo quando o usuário não está na ferramenta de edição de Tiles (ou se for jogador)
  if (ev?.button !== undefined && ev.button !== 0) return;
  if (globalThis.game?.user?.isGM && globalThis.ui?.controls?.activeControl === "tiles") return;
  const pos = ev?.data?.getLocalPosition?.(stage) || ev?.getLocalPosition?.(stage);
  if (!pos) return;
  const alvo = tiles.find((t) => pos.x >= t.x && pos.x <= t.x + t.width && pos.y >= t.y && pos.y <= t.y + t.height);
  if (!alvo) return;
  const flag = alvo.flags[MODULE_ID];
  if (flag.landingPageCardActorId) {
    const actor = globalThis.game?.actors?.get?.(flag.landingPageCardActorId);
    if (actor) actor.sheet?.render?.(true);
    return;
  }
  if (flag.botaoId) {
    _executarAcaoBotaoMapa(flag.botaoId);
  }
}

export function registrarSocketLandingPage() {
  _registrarCliquesTilesLandingNoCanvas();
  registrarHandlerSocket("posicionarMobiliaBase", async ({ sceneId, tileData }) => {
    if (!globalThis.game?.user?.isGM || !tileData) return;
    const scene = globalThis.game.scenes?.get(sceneId) || globalThis.canvas?.scene;
    if (scene) await scene.createEmbeddedDocuments("Tile", [tileData]);
  });
  registrarHandlerSocket("construirComodoBase", async ({ sceneId, spec }) => {
    if (!globalThis.game?.user?.isGM || !spec) return;
    const scene = globalThis.game.scenes?.get(sceneId) || globalThis.canvas?.scene;
    if (!scene) return;
    if (spec.tile) await scene.createEmbeddedDocuments("Tile", [spec.tile]);
    if (spec.walls?.length) await scene.createEmbeddedDocuments("Wall", spec.walls);
    if (spec.light) await scene.createEmbeddedDocuments("AmbientLight", [spec.light]);
  });
  registrarHandlerSocket("demolirComodoBase", async ({ sceneId, comodoBuildId }) => {
    if (!globalThis.game?.user?.isGM || !comodoBuildId) return;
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
      abrirFichaBase: ParasitaLandingPageApp._onAbrirFichaBase,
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
    },
  };

  constructor(perfilInicial = "home_poster_mapa", options = {}) {
    super(options);
    this.perfilAtual = PERFIS_LANDING_PAGE_T20[perfilInicial] ? perfilInicial : "home_poster_mapa";
    this.indiceCarrossel = 0;
  }

  async _prepareContext() {
    const perfil = PERFIS_LANDING_PAGE_T20[this.perfilAtual] || PERFIS_LANDING_PAGE_T20.home_poster_mapa;
    const perfis = Object.values(PERFIS_LANDING_PAGE_T20).map((p) => ({
      ...p,
      ativo: p.id === this.perfilAtual,
    }));
    const cartas = montarCartasJogadores(globalThis.game?.actors || []);
    const idx = cartas.length ? ((this.indiceCarrossel % cartas.length) + cartas.length) % cartas.length : 0;
    const cartaDestaque = cartas[idx] || null;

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

    return {
      perfil,
      perfis,
      ehHome: perfil.categoria === "home",
      ehBase: perfil.categoria === "base",
      backgroundPreview: perfil.usarCenaAtiva ? (cenaAtiva?.background?.src || "") : perfil.background,
      cartas,
      cartaDestaque,
      indiceAtual: idx + 1,
      totalCartas: cartas.length,
      botoesMenu: BOTOES_MENU_LANDING_T20,
      ehGM: Boolean(globalThis.game?.user?.isGM),
      cenaAtivaNome: cenaAtiva?.name || "Nenhuma cena ativa",
      baseNome: baseActor?.name || "Base do Grupo (Catálogo T20 pronto para construir)",
      baseId: baseActor?.id || "",
      mobiliasBase,
      catalogoMobilias: CATALOGO_MOBILIAS_MAPA_T20,
      mobiliasPosicionadas,
      catalogoComodos: CATALOGO_COMODOS_MAPA_T20,
      comodosConstruidos,
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);
  }

  static _onTrocarPerfil(_ev, target) {
    const pid = target?.dataset?.perfil;
    if (pid && PERFIS_LANDING_PAGE_T20[pid]) {
      this.perfilAtual = pid;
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
    const spec = montarSpecCenaLandingPage(this.perfilAtual);
    const scene = await globalThis.Scene?.create?.(spec);
    if (scene) {
      // Compatibilidade Foundry v14 Levels: garante que o nível inicial receba o background da Landing Page
      const firstLevel = scene.levels?.contents?.[0];
      if (firstLevel && spec.background?.src && !firstLevel.background?.src) {
        await firstLevel.update?.({ "background.src": spec.background.src }).catch(() => {});
      }
      const tilesMenu = gerarSpecTilesMATT(this.perfilAtual, { width: scene.width, height: scene.height });
      const tilesCartas =
        this.perfilAtual !== "base_interativa"
          ? gerarSpecTilesCartasNoMapa(globalThis.game?.actors || [], { width: scene.width, height: scene.height })
          : [];
      const todos = [...tilesCartas, ...tilesMenu];
      await scene.createEmbeddedDocuments("Tile", todos);
      globalThis.ui?.notifications?.info?.(
        `Mapa Landing Page '${scene.name}' criado com ${tilesCartas.length} carta(s) e ${tilesMenu.length} botões clicáveis (sem criar macros)!`
      );
      await scene.view?.();
    }
  }

  static async _onInjetarTilesMATT() {
    if (!globalThis.game?.user?.isGM) return;
    const scene = globalThis.canvas?.scene;
    if (!scene) {
      globalThis.ui?.notifications?.warn?.("Abra uma cena ativa primeiro.");
      return;
    }
    const tiles = gerarSpecTilesMATT(this.perfilAtual, { width: scene.width, height: scene.height });
    await scene.createEmbeddedDocuments("Tile", tiles);
    globalThis.ui?.notifications?.info?.(`${tiles.length} botões clicáveis inseridos no mapa '${scene.name}' (sem criar macros)!`);
  }

  static _onAbrirFichaBase(_ev, target) {
    const base = globalThis.game?.actors?.get?.(target?.dataset?.baseId);
    if (base) abrirAssistenteBaseDominio(base);
  }

  static async _onPosicionarMobilia(_ev, target) {
    const scene = globalThis.canvas?.scene;
    const base = (globalThis.game?.actors?.contents || []).find((a) => a.type === "bases");
    const item = base?.items?.get?.(target?.dataset?.itemId);
    if (!scene || !item) return;
    await posicionarMobiliaNaCenaBase(scene, item);
    globalThis.ui?.notifications?.info?.(`'${item.name}' posicionado no mapa da Base (${scene.name})!`);
    this.render();
  }

  static async _onPosicionarMobiliaCatalogo(_ev, target) {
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
    const scene = globalThis.canvas?.scene;
    const stage = globalThis.canvas?.stage;
    if (!scene || !stage) {
      globalThis.ui?.notifications?.warn?.("Abra um mapa ativo no canvas primeiro.");
      return;
    }
    const mob = CATALOGO_MOBILIAS_MAPA_T20.find((m) => m.id === target?.dataset?.mobiliaId);
    if (!mob) return;
    globalThis.ui?.notifications?.info?.(`Clique no ponto do mapa onde deseja posicionar '${mob.nome}'...`);
    this.minimize?.();
    const handler = async (ev) => {
      stage.off?.("pointerdown", handler);
      const pos = ev?.data?.getLocalPosition?.(stage) || ev?.getLocalPosition?.(stage) || null;
      const grid = Number(scene.grid?.size || 50);
      const dim = grid * mob.tamanhoGrid;
      await posicionarMobiliaNaCenaBase(scene, { id: mob.id, name: mob.nome, type: "mobilia", img: mob.img }, {
        x: pos ? pos.x - dim / 2 : null,
        y: pos ? pos.y - dim / 2 : null,
        tamanhoGrid: mob.tamanhoGrid,
      });
      globalThis.ui?.notifications?.info?.(`Mobília '${mob.nome}' posicionada no local escolhido!`);
      this.maximize?.();
      this.render();
    };
    stage.once?.("pointerdown", handler) ?? stage.on?.("pointerdown", handler);
  }

  static async _onRemoverMobilia(_ev, target) {
    const scene = globalThis.canvas?.scene;
    const tileId = target?.dataset?.tileId;
    if (!scene || !tileId || !globalThis.game?.user?.isGM) return;
    await scene.deleteEmbeddedDocuments("Tile", [tileId]);
    globalThis.ui?.notifications?.info?.("Mobília removida do mapa.");
    this.render();
  }

  static _lerOpcoesComodo(el) {
    const comParedes = el?.querySelector?.('[name="comParedes"]')?.checked ?? true;
    const comLuz = el?.querySelector?.('[name="comLuz"]')?.checked ?? true;
    return { comParedes, comLuz };
  }

  static async _onConstruirComodoCentro(_ev, target) {
    const scene = globalThis.canvas?.scene;
    if (!scene) {
      globalThis.ui?.notifications?.warn?.("Ative uma cena de mapa primeiro.");
      return;
    }
    const cid = target?.dataset?.comodoId;
    const comodo = CATALOGO_COMODOS_MAPA_T20.find((c) => c.id === cid);
    if (!comodo) return;
    const { comParedes, comLuz } = ParasitaLandingPageApp._lerOpcoesComodo(this.element);
    const existentes = (scene.tiles?.contents || []).filter((t) => t.flags?.[MODULE_ID]?.comodoConstruido).length;
    const grid = Number(scene.grid?.size || 50);
    const offset = existentes * grid;
    await construirComodoNaCenaBase(scene, comodo, {
      x: Math.round((scene.width || 2000) / 2) - Math.round((comodo.largura * grid) / 2) + offset,
      y: Math.round((scene.height || 2000) / 2) - Math.round((comodo.altura * grid) / 2) + offset,
      comParedes,
      comLuz,
    });
    globalThis.ui?.notifications?.info?.(`Cômodo '${comodo.nome}' construído na cena '${scene.name}'!`);
    this.render();
  }

  static async _onConstruirComodoClique(_ev, target) {
    const scene = globalThis.canvas?.scene;
    const stage = globalThis.canvas?.stage;
    if (!scene || !stage) {
      globalThis.ui?.notifications?.warn?.("Abra um mapa ativo no canvas primeiro.");
      return;
    }
    const cid = target?.dataset?.comodoId;
    const comodo = CATALOGO_COMODOS_MAPA_T20.find((c) => c.id === cid);
    if (!comodo) return;
    const { comParedes, comLuz } = ParasitaLandingPageApp._lerOpcoesComodo(this.element);

    globalThis.ui?.notifications?.info?.(`Clique no ponto do mapa onde deseja construir '${comodo.nome}'...`);
    this.minimize?.();

    const handler = async (ev) => {
      stage.off?.("pointerdown", handler);
      const pos = ev?.data?.getLocalPosition?.(stage) || ev?.getLocalPosition?.(stage) || null;
      const grid = Number(scene.grid?.size || 50);
      const x = pos ? pos.x - (comodo.largura * grid) / 2 : null;
      const y = pos ? pos.y - (comodo.altura * grid) / 2 : null;
      await construirComodoNaCenaBase(scene, comodo, { x, y, comParedes, comLuz });
      globalThis.ui?.notifications?.info?.(`Cômodo '${comodo.nome}' construído no local escolhido!`);
      this.maximize?.();
      this.render();
    };
    stage.once?.("pointerdown", handler) ?? stage.on?.("pointerdown", handler);
  }

  static async _onDemolirComodo(_ev, target) {
    const scene = globalThis.canvas?.scene;
    const buildId = target?.dataset?.buildId;
    if (!scene || !buildId) return;
    await demolirComodoNaCenaBase(scene, buildId);
    globalThis.ui?.notifications?.info?.("Cômodo demolido (Tile, Paredes e Luz removidos).");
    this.render();
  }
}

export function abrirLandingPageT20(perfilInicial = "home_poster_mapa") {
  const app = new ParasitaLandingPageApp(perfilInicial);
  app.render({ force: true });
  return app;
}
