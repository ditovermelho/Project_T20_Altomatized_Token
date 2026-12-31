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
import { abrirDialogoParasita, obterElementoRaizApp } from "./ui-helpers.mjs";
import {
  SETTING_SKIN_GLOBAL_T20,
  FLAG_SKIN_FICHA,
  FLAG_SKIN_CUSTOM,
  FLAG_MOLDURA_ESTILO,
  CATALOGO_MOLDURAS_T20,
  ALIAS_MOLDURAS_LEGADAS,
  PALETAS_TEORIA_CORES_T20,
  CATALOGO_SKINS_T20,
  ALIAS_SKINS_LEGADAS,
  TODAS_VARS_SKIN,
  obterMolduraDoAtor,
} from "./skins-catalog.mjs";

export {
  SETTING_SKIN_GLOBAL_T20,
  FLAG_SKIN_FICHA,
  FLAG_SKIN_CUSTOM,
  FLAG_MOLDURA_ESTILO,
  CATALOGO_MOLDURAS_T20,
  PALETAS_TEORIA_CORES_T20,
  CATALOGO_SKINS_T20,
  obterMolduraDoAtor,
};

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

function _hexParaRgb(hex) {
  const clean = String(hex || "#141824").replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return { r: 20, g: 24, b: 36 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function _rgbParaHex(r, g, b) {
  const toHex = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function _canalLinear(c255) {
  const s = Math.max(0, Math.min(255, c255)) / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/**
 * Calcula a luminância relativa WCAG 2.1 (0.0 = preto, 1.0 = branco) de uma cor hexadecimal.
 */
export function calcularLuminanciaHex(hex) {
  const { r, g, b } = _hexParaRgb(hex);
  return 0.2126 * _canalLinear(r) + 0.7152 * _canalLinear(g) + 0.0722 * _canalLinear(b);
}

/**
 * Garante que a cor de fundo (`bg`) seja compatível com o tom escolhido (`light` ou `dark`),
 * preservando a nuance da cor original mas assegurando contraste WCAG AA com o texto.
 */
export function garantirFundoCompativelComTom(hex, tone = "dark") {
  const ehClaro = tone === "light";
  const base = _hexParaRgb(hex || (ehClaro ? "#f5efe2" : "#141824"));
  const normalizado = _rgbParaHex(base.r, base.g, base.b);
  const lum = calcularLuminanciaHex(normalizado);

  if (ehClaro) {
    if (lum >= 0.45) return normalizado;
    const papel = { r: 247, g: 243, b: 234 }; // #f7f3ea
    let peso = 0.86;
    let res = normalizado;
    while (peso <= 1) {
      res = _rgbParaHex(
        base.r * (1 - peso) + papel.r * peso,
        base.g * (1 - peso) + papel.g * peso,
        base.b * (1 - peso) + papel.b * peso
      );
      if (calcularLuminanciaHex(res) >= 0.78 || peso >= 0.99) break;
      peso = Math.min(1, peso + 0.04);
    }
    return res;
  }

  if (lum <= 0.55) return normalizado;
  const escuro = { r: 20, g: 24, b: 36 }; // #141824
  let peso = 0.84;
  let res = normalizado;
  while (peso <= 1) {
    res = _rgbParaHex(
      base.r * (1 - peso) + escuro.r * peso,
      base.g * (1 - peso) + escuro.g * peso,
      base.b * (1 - peso) + escuro.b * peso
    );
    if (calcularLuminanciaHex(res) <= 0.08 || peso >= 0.99) break;
    peso = Math.min(1, peso + 0.04);
  }
  return res;
}

function _hexParaRgba(hex, alpha = 0.86) {
  const { r, g, b } = _hexParaRgb(hex);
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
  const bg = garantirFundoCompativelComTom(salvo.bg || paleta.bg, tone);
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
    if (!urlSegura.startsWith("/") && !/^(?:https?:|data:|blob:)/i.test(urlSegura)) {
      urlSegura = `/${urlSegura}`;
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
  el.setAttribute?.("data-t20-moldura", moldura.id);
  el.setAttribute?.("data-t20-moldura-tipo", moldura.tipo || "overlay");
  if (moldura.overlayUrl) {
    el.style.setProperty?.("--t20-sheet-overlay-url", `url('${moldura.overlayUrl}')`);
  }
  const innerShell = el.querySelector?.(".p-hayd-shell");
  if (innerShell) {
    innerShell.setAttribute?.("data-t20-moldura", moldura.id);
    innerShell.setAttribute?.("data-t20-moldura-tipo", moldura.tipo || "overlay");
    if (moldura.overlayUrl) {
      innerShell.style?.setProperty?.("--t20-sheet-overlay-url", `url('${moldura.overlayUrl}')`);
    }
  }
  return skin;
}

/** Define a skin individual de um Ator (`"herdar"` remove o override individual). */
export async function definirSkinDoAtor(actor, skinId = "herdar", customCfg = null, molduraEstilo = null) {
  if (!actor || typeof actor.setFlag !== "function") return null;
  const val = skinId === "herdar" ? "herdar" : obterSkinPorId(skinId).id;
  if (val === "custom_player" && customCfg) {
    await actor.setFlag(MODULE_ID, FLAG_SKIN_CUSTOM, customCfg);
  }
  if (molduraEstilo && CATALOGO_MOLDURAS_T20[molduraEstilo]) {
    await actor.setFlag(MODULE_ID, FLAG_MOLDURA_ESTILO, molduraEstilo);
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

/** Abre um diálogo padronizado organizado por categorias para escolher a Skin Global ou Individual de um Ator. */
export async function abrirSeletorSkinT20(actorOpcional = null) {
  if (!globalThis.foundry?.applications?.api?.DialogV2?.prompt) return null;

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
  const molduraOpcoesHtml = Object.values(CATALOGO_MOLDURAS_T20)
    .map((m) => `<option value="${m.id}" ${molduraAtual === m.id ? "selected" : ""}>${escapeHtml(m.nome)}</option>`)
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

  const listaMolduras = Object.values(CATALOGO_MOLDURAS_T20);
  const molduraCardsHtml = listaMolduras
    .map(
      (m) =>
        `<button type="button" class="p-moldura-card ${molduraAtual === m.id ? "is-selected" : ""}" data-moldura-pick="${m.id}" data-moldura-nome="${escapeHtml(m.nome.toLowerCase())}" title="${escapeHtml(m.nome)}">` +
        `<span class="p-moldura-thumb" style="background-image:url('${m.overlayUrl}');"></span>` +
        `<span class="p-skin-card-name">${escapeHtml(m.nome)}</span>` +
        `</button>`
    )
    .join("");
  const customHtml = actorOpcional
    ? `<div style="margin-top:6px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;">
          <span style="font-size:0.84rem;font-weight:700;">Moldura da Ficha (${listaMolduras.length}): <span data-moldura-atual-lbl style="font-weight:500;opacity:0.9;">${escapeHtml(CATALOGO_MOLDURAS_T20[molduraAtual]?.nome || molduraAtual)}</span></span>
          <label style="display:inline-flex;align-items:center;gap:4px;font-size:0.8rem;font-weight:500;cursor:pointer;white-space:nowrap;">
            <input type="checkbox" name="molduraAtiva" ${molduraAtivaAtual ? "checked" : ""} /> Exibir Moldura
          </label>
        </div>
        <input type="hidden" name="molduraEstilo" value="${escapeHtml(molduraAtual)}" />
        <input type="text" data-moldura-busca placeholder="Buscar entre ${listaMolduras.length} molduras..." style="width:100%;height:28px;padding:0 8px;margin-bottom:6px;" />
        <div class="p-moldura-grid">${molduraCardsHtml}</div>
      </div>
      <details class="parasita-accordion" ${atual === "custom_player" ? "open" : ""} style="margin-top:8px;padding:8px;border:1px solid rgba(180,150,90,0.45);border-radius:6px;">
        <summary style="cursor:pointer;font-weight:700;margin-bottom:6px;"><span class="parasita-accordion-title">Personalizar Skin Customizada (Retrato / Imagem + Teoria das Cores)</span></summary>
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
      <button type="button" data-abrir-dados-3d title="Configurar Dados 3D (Dice So Nice)" style="width:auto;height:30px;padding:0 10px;white-space:nowrap;cursor:pointer;"><i class="fas fa-dice-d20"></i> Configurar Dados 3D</button>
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

  return abrirDialogoParasita({
    tipo: "prompt",
    classes: ["parasita-skins-dialog"],
    title: titulo,
    width: 780,
    height: 680,
    content: `<div class="p-skin-dialog-body" style="display:flex;flex-direction:column;align-items:stretch;gap:8px;width:100%;margin-bottom:8px;">${seletorVisualHtml}${customHtml}</div>`,
    rejectClose: false,
    render: (_ev, dialog) => {
      const root = obterElementoRaizApp(dialog?.element) || obterElementoRaizApp(_ev?.target?.element);
      if (!root?.querySelector) return;
      const selSkin = root.querySelector('[name="skinId"]');
      const lblAtual = root.querySelector('[data-skin-atual-lbl]');
      const inBusca = root.querySelector('[data-skin-busca]');
      const tabs = Array.from(root.querySelectorAll('[data-skin-tab]'));
      const cards = Array.from(root.querySelectorAll('[data-skin-pick]'));
      const selMoldura = root.querySelector('[name="molduraEstilo"]');
      const lblMolduraAtual = root.querySelector('[data-moldura-atual-lbl]');
      const inBuscaMoldura = root.querySelector('[data-moldura-busca]');
      const molduraCards = Array.from(root.querySelectorAll('[data-moldura-pick]'));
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
      const btnDados3D = root.querySelector('[data-abrir-dados-3d]');
      const det = root.querySelector("details");

      btnDados3D?.addEventListener("click", () => {
        import("./dice-so-nice-t20.mjs")
          .then((mod) => mod.abrirConfiguradorDados3D(actorOpcional))
          .catch(() => {});
      });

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

      inBuscaMoldura?.addEventListener("input", () => {
        const q = String(inBuscaMoldura.value || "").trim().toLowerCase();
        for (const mc of molduraCards) {
          mc.style.display = !q || (mc.dataset.molduraNome || "").includes(q) ? "" : "none";
        }
      });
      for (const mc of molduraCards) {
        mc.addEventListener("click", () => {
          const mId = mc.dataset.molduraPick || "baralho_t20";
          if (selMoldura) selMoldura.value = mId;
          for (const x of molduraCards) x.classList.toggle("is-selected", x === mc);
          if (lblMolduraAtual) lblMolduraAtual.textContent = mc.querySelector(".p-skin-card-name")?.textContent || mId;
        });
      }

      const selecionarCustomPlayer = () => {
        if (selSkin) selSkin.value = "custom_player";
        const cardCustom = cards.find((c) => c.dataset.skinPick === "custom_player");
        for (const x of cards) x.classList.toggle("is-selected", x === cardCustom);
        if (lblAtual) {
          const nomeCustom = cardCustom?.querySelector?.(".p-skin-card-name")?.textContent || "Customizada";
          lblAtual.innerHTML = `Atual: <strong>${escapeHtml(nomeCustom)}</strong>`;
        }
      };

      selPal?.addEventListener("change", () => {
        const pal = PALETAS_TEORIA_CORES_T20[selPal.value];
        if (!pal) return;
        if (inBg) inBg.value = pal.bg;
        if (inAcc) inAcc.value = pal.accent;
        if (inBdr) inBdr.value = pal.border;
        if (selTone) selTone.value = pal.tone || "dark";
        selecionarCustomPlayer();
      });

      selTone?.addEventListener("change", () => {
        const novoTom = selTone.value === "light" ? "light" : "dark";
        if (inBg) {
          const bgAjustado = garantirFundoCompativelComTom(inBg.value, novoTom);
          if (bgAjustado !== inBg.value) inBg.value = bgAjustado;
        }
        selecionarCustomPlayer();
      });

      for (const ctrl of [inBg, inAcc, inBdr, selTone]) {
        ctrl?.addEventListener("input", selecionarCustomPlayer);
        ctrl?.addEventListener("change", selecionarCustomPlayer);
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
          await definirSkinDoAtor(actorOpcional, skinId, customCfg, molduraEstilo);
          const skinEfetiva = obterSkinDoAtor(actorOpcional);
          const el = obterElementoRaizApp(actorOpcional.sheet?.element);
          if (el) aplicarSkinEmElemento(el, skinEfetiva, actorOpcional);
          actorOpcional.sheet?.render?.(true);
          globalThis.ui?.notifications?.info?.(`Skin e moldura aplicadas em ${actorOpcional.name}: ${skinEfetiva.nome}`);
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
    const el = obterElementoRaizApp(app?.element);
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
    const el = obterElementoRaizApp(html) || obterElementoRaizApp(app?.element);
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
