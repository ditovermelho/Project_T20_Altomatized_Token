/**
 * ParasitaAleatório — Integração Nativa com Dice So Nice (`dice-so-nice-t20.mjs`)
 *
 * Permite aos jogadores configurar seus dados 3D pelo ParasitaAleatório e
 * sincronizar automaticamente a paleta, material e textura dos dados 3D com a
 * Skin da Ficha do personagem (todas as 70+ skins do catálogo e Skin Customizada).
 *
 * Zero dependências rígidas: degrada graciosamente quando `dice-so-nice` não está ativo.
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { abrirDialogoParasita, obterElementoRaizApp } from "./ui-helpers.mjs";
import {
  FLAG_SKIN_CUSTOM,
  FLAG_SKIN_FICHA,
  calcularLuminanciaHex,
  obterSkinDoAtor,
  obterSkinGlobal,
  obterSkinPorId,
} from "./t20-skins.mjs";

export const SETTING_SYNC_DADOS_SKIN = "syncDados3DComSkin";

export const MATERIAIS_DADOS_3D = {
  plastic: "Plástico",
  metal: "Metal",
  glass: "Vidro",
  wood: "Madeira",
  chrome: "Cromado",
};

export const TEXTURAS_DADOS_3D = {
  none: "Nenhuma (Lisa)",
  marble: "Mármore",
  astral: "Astral / Estelar",
  fire: "Fogo / Tormenta",
  ice: "Gelo / Cristal",
  bronze04: "Bronze / Metálica",
  paper: "Pergaminho / Papel",
  wood: "Madeira",
  stainedglass: "Vitral",
  dragon: "Escamas de Dragão",
};

const COLORSET_ID = "parasita-skin-t20";

/**
 * Verifica se o módulo Dice So Nice (`dice-so-nice`) está ativo no mundo atual.
 */
export function diceSoNiceEstaAtivo(gameObj = globalThis.game) {
  return Boolean(gameObj?.modules?.get?.("dice-so-nice")?.active);
}

function _normalizarHex(cor, fallback = "#141824") {
  const raw = String(cor || "").trim();
  const match3 = /^#?([0-9a-f]{3})$/i.exec(raw);
  if (match3) {
    const [r, g, b] = match3[1].split("");
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  const match6 = /^#?([0-9a-f]{6})$/i.exec(raw);
  if (match6) {
    return `#${match6[1]}`.toLowerCase();
  }
  return fallback;
}

function _calcularContrasteWCAG(hexA, hexB) {
  const l1 = calcularLuminanciaHex(hexA);
  const l2 = calcularLuminanciaHex(hexB);
  const claro = Math.max(l1, l2);
  const escuro = Math.min(l1, l2);
  return (claro + 0.05) / (escuro + 0.05);
}

function _garantirContrasteForeground(backgroundHex, candidatoPrincipal, candidatoSecundario) {
  const bg = _normalizarHex(backgroundHex, "#141824");
  const c1 = _normalizarHex(candidatoPrincipal, "");
  if (c1 && _calcularContrasteWCAG(bg, c1) >= 4.5) return c1;

  const c2 = _normalizarHex(candidatoSecundario, "");
  if (c2 && _calcularContrasteWCAG(bg, c2) >= 4.5) return c2;

  const lumBg = calcularLuminanciaHex(bg);
  return lumBg < 0.35 ? "#f7f3e8" : "#1a1410";
}

function _escolherOutline(foregroundHex, backgroundHex) {
  const lumFg = calcularLuminanciaHex(foregroundHex);
  const lumBg = calcularLuminanciaHex(backgroundHex);
  if (lumFg >= 0.5) {
    return lumBg <= 0.15 ? backgroundHex : "#0e0e14";
  }
  return lumBg >= 0.7 ? backgroundHex : "#f5f0e6";
}

function _detectarMaterialETexturaPorSkin(skin) {
  const id = String(skin?.id || "").toLowerCase();
  const nome = String(skin?.nome || "").toLowerCase();
  const kind = String(skin?.kind || "").toLowerCase();
  const tone = String(skin?.tone || "dark").toLowerCase();
  const chave = `${id} ${nome}`;

  // Dragão (Kallyadranoch)
  if (chave.includes("kally") || chave.includes("drag")) {
    return { material: "metal", texture: "dragon" };
  }

  // Prata líquida / espelhado
  if (chave.includes("prata_liquida") || chave.includes("prata líquida") || chave.includes("chrome")) {
    return { material: "chrome", texture: "ice" };
  }

  // Metal + Bronze: Obsidiana & Ouro, Arsenal, Khalmyr, Lin-Wu, Lorde dos Mistérios, marciais
  if (
    chave.includes("obsidiana") ||
    chave.includes("arsenal") ||
    chave.includes("khalmyr") ||
    chave.includes("lin_wu") ||
    chave.includes("lin-wu") ||
    chave.includes("lorde_dos_misterios") ||
    chave.includes("guerreiro") ||
    chave.includes("cavaleiro") ||
    chave.includes("paladino") ||
    chave.includes("inventor")
  ) {
    return { material: "metal", texture: "bronze04" };
  }

  // Vidro + Fogo: Rubi da Tormenta, Aharadak, Thyatis, Thwor, Brasa, Blood Moon
  if (
    chave.includes("rubi") ||
    chave.includes("tormenta") ||
    chave.includes("aharadak") ||
    chave.includes("thyatis") ||
    chave.includes("thwor") ||
    chave.includes("blood_moon") ||
    chave.includes("dark_sun")
  ) {
    return { material: "glass", texture: "fire" };
  }

  // Madeira + Papel: Pergaminho de Arton, Carta T20, Fichas Estilizadas
  if (
    kind === "pergaminho" ||
    kind === "estilizada" ||
    chave.includes("pergaminho") ||
    chave.includes("carta_t20") ||
    chave.includes("carta t20")
  ) {
    return { material: "wood", texture: "paper" };
  }

  // Vidro + Gelo: Beluhga, Oceano, Frost Moon, tons frios
  if (
    chave.includes("beluhga") ||
    chave.includes("oceano") ||
    chave.includes("frost") ||
    chave.includes("gelo") ||
    chave.includes("abismo")
  ) {
    return { material: "glass", texture: "ice" };
  }

  // Metal + Astral: Wynna, Tanna-Toh, Nimb, Tenebra, Arcanista, Galáxia/Lunar
  if (
    chave.includes("wynna") ||
    chave.includes("tanna") ||
    chave.includes("nimb") ||
    chave.includes("tenebra") ||
    chave.includes("arcanista") ||
    chave.includes("galaxy") ||
    chave.includes("astral") ||
    chave.includes("purple_moon")
  ) {
    return { material: "metal", texture: "astral" };
  }

  // Madeira + Madeira: Allihanna, Megalokk, Druida, Caçador, Bárbaro
  if (
    chave.includes("allihanna") ||
    chave.includes("megalokk") ||
    chave.includes("druida") ||
    chave.includes("cacador") ||
    chave.includes("barbaro") ||
    chave.includes("floresta")
  ) {
    return { material: "wood", texture: "wood" };
  }

  // Vidro + Vitral: Lena, Marah, Valkaria, Bardo, Vitral
  if (
    chave.includes("lena") ||
    chave.includes("marah") ||
    chave.includes("valkaria") ||
    chave.includes("bardo") ||
    chave.includes("vitral")
  ) {
    return { material: "glass", texture: "stainedglass" };
  }

  // Fallback elegante por tom (light / dark)
  if (tone === "light") {
    return { material: "plastic", texture: "marble" };
  }
  return { material: "metal", texture: "marble" };
}

/**
 * Monta um objeto de aparência completo compatível com o Dice So Nice a partir
 * de qualquer Skin do catálogo (70+ skins ou Skin Customizada).
 *
 * Função pura (sem efeitos colaterais) para fácil validação em testes unitários.
 */
export function montarAparenciaDadosPorSkin(skin, opcoes = {}) {
  const skinObj =
    typeof skin === "string"
      ? obterSkinPorId(skin)
      : skin && typeof skin === "object"
        ? skin
        : obterSkinPorId("padrao");

  const vars = skinObj?.vars || {};
  const tone = skinObj?.tone === "light" ? "light" : "dark";
  const ehPadrao = !vars["--t20-skin-bg"] && skinObj?.id === "padrao";

  const bgPadrao = ehPadrao || tone === "light" ? "#f4ecd8" : "#141824";
  const accPadrao = ehPadrao || tone === "light" ? "#8c1d18" : "#d4a64a";
  const bdrPadrao = ehPadrao || tone === "light" ? "#9e8356" : "#6b5526";
  const txtPadrao = ehPadrao || tone === "light" ? "#231810" : "#f3f4f8";

  const background = _normalizarHex(opcoes.background || vars["--t20-skin-bg"], bgPadrao);
  const accentHex = _normalizarHex(vars["--t20-skin-accent"], accPadrao);
  const textHex = _normalizarHex(vars["--t20-skin-text"], txtPadrao);
  const borderHex = _normalizarHex(vars["--t20-skin-border"], bdrPadrao);

  const foreground = opcoes.foreground
    ? _normalizarHex(opcoes.foreground, txtPadrao)
    : _garantirContrasteForeground(background, accentHex, textHex);

  const outline = opcoes.outline
    ? _normalizarHex(opcoes.outline, _escolherOutline(foreground, background))
    : _escolherOutline(foreground, background);

  const edge = _normalizarHex(opcoes.edge || borderHex, borderHex);

  const temaAuto = _detectarMaterialETexturaPorSkin(skinObj);
  const material =
    opcoes.material && Object.hasOwn(MATERIAIS_DADOS_3D, opcoes.material)
      ? opcoes.material
      : temaAuto.material;
  const texture =
    opcoes.texture && Object.hasOwn(TEXTURAS_DADOS_3D, opcoes.texture)
      ? opcoes.texture
      : temaAuto.texture;

  const font = String(opcoes.font || "auto");
  const system = String(opcoes.system || "standard");
  const colorset = String(opcoes.colorset || "custom");

  return {
    colorset,
    foreground,
    background,
    outline,
    edge,
    texture,
    material,
    font,
    system,
    labelColor: foreground,
    diceColor: background,
    outlineColor: outline,
    edgeColor: edge,
  };
}

function _resolverAtorAlvo(actorOpcional = null) {
  if (actorOpcional) return actorOpcional;
  const char = globalThis.game?.user?.character;
  if (char) return char;
  const controlled = globalThis.canvas?.tokens?.controlled?.[0]?.actor;
  if (controlled?.type === "character") return controlled;
  return null;
}

function _registrarColorsetNoDice3d(dice3d, aparencia, skin) {
  if (!dice3d || typeof dice3d.addColorset !== "function") return false;
  try {
    dice3d.addColorset(
      {
        name: COLORSET_ID,
        description: `Parasita T20 — ${skin?.nome || "Skin da Ficha"}`,
        category: "Tormenta 20 (ParasitaAleatório)",
        foreground: aparencia.foreground,
        background: aparencia.background,
        outline: aparencia.outline,
        edge: aparencia.edge,
        texture: aparencia.texture,
        material: aparencia.material,
        font: aparencia.font,
      },
      "default"
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Aplica a aparência de dados 3D derivada da Skin da Ficha na configuração
 * do usuário no Dice So Nice (`flags["dice-so-nice"].appearance.global`),
 * preservando quaisquer outras chaves existentes em `appearance`.
 */
export async function aplicarDados3DPorSkin(actorOpcional = null, opcoes = {}) {
  if (!diceSoNiceEstaAtivo()) {
    return { ok: false, motivo: "Módulo Dice So Nice não está ativo." };
  }

  const actor = _resolverAtorAlvo(actorOpcional);
  const skin = opcoes.skin || (actor ? obterSkinDoAtor(actor) : obterSkinGlobal());
  const aparencia = montarAparenciaDadosPorSkin(skin, opcoes);

  _registrarColorsetNoDice3d(globalThis.game?.dice3d, aparencia, skin);

  const user = globalThis.game?.user;
  if (!user || typeof user.setFlag !== "function") {
    return { ok: false, motivo: "Usuário do Foundry indisponível para salvar aparência dos dados 3D." };
  }

  const appearanceAtual =
    (typeof user.getFlag === "function" ? user.getFlag("dice-so-nice", "appearance") : null) ||
    user.flags?.["dice-so-nice"]?.appearance ||
    {};

  const novoAppearance = {
    ...appearanceAtual,
    global: {
      ...(appearanceAtual.global || {}),
      ...aparencia,
    },
  };

  await user.setFlag("dice-so-nice", "appearance", novoAppearance);

  return { ok: true, aparencia, skin, appearance: novoAppearance };
}

function _lerSyncDadosSetting() {
  try {
    return Boolean(globalThis.game?.settings?.get?.(MODULE_ID, SETTING_SYNC_DADOS_SKIN));
  } catch {
    return false;
  }
}

/**
 * Abre o configurador de Dados 3D (Dice So Nice) usando `abrirDialogoParasita`.
 */
export async function abrirConfiguradorDados3D(actorOpcional = null) {
  if (!diceSoNiceEstaAtivo()) {
    return abrirDialogoParasita({
      tipo: "wait",
      classes: ["parasita-dados3d-dialog"],
      title: "Dados 3D — Dice So Nice",
      width: 480,
      content: `
        <div style="display:flex;flex-direction:column;gap:10px;">
          <p><i class="fa-solid fa-dice-d20"></i> O módulo <strong>Dice So Nice!</strong> (<code>dice-so-nice</code>) não está ativo neste mundo.</p>
          <p class="parasita-muted">Para configurar seus dados 3D e sincronizá-los automaticamente com a Skin da Ficha do personagem, ative o módulo <strong>Dice So Nice!</strong> em <em>Configurações do Jogo → Gerenciar Módulos</em>.</p>
        </div>
      `,
      buttons: [
        {
          action: "ok",
          label: "Entendi",
          icon: "fa-solid fa-check",
          default: true,
        },
      ],
    });
  }

  const actor = _resolverAtorAlvo(actorOpcional);
  const skin = actor ? obterSkinDoAtor(actor) : obterSkinGlobal();
  const aparenciaSkin = montarAparenciaDadosPorSkin(skin);

  const user = globalThis.game?.user;
  const globalSalvo =
    (typeof user?.getFlag === "function" ? user.getFlag("dice-so-nice", "appearance")?.global : null) ||
    user?.flags?.["dice-so-nice"]?.appearance?.global ||
    {};

  const inicial = {
    background: _normalizarHex(globalSalvo.background || globalSalvo.diceColor, aparenciaSkin.background),
    foreground: _normalizarHex(globalSalvo.foreground || globalSalvo.labelColor, aparenciaSkin.foreground),
    outline: _normalizarHex(globalSalvo.outline || globalSalvo.outlineColor, aparenciaSkin.outline),
    edge: _normalizarHex(globalSalvo.edge || globalSalvo.edgeColor, aparenciaSkin.edge),
    material: Object.hasOwn(MATERIAIS_DADOS_3D, globalSalvo.material) ? globalSalvo.material : aparenciaSkin.material,
    texture: Object.hasOwn(TEXTURAS_DADOS_3D, globalSalvo.texture) ? globalSalvo.texture : aparenciaSkin.texture,
  };

  const syncAtivo = _lerSyncDadosSetting();

  const opcoesMaterial = Object.entries(MATERIAIS_DADOS_3D)
    .map(([id, label]) => `<option value="${escapeHtml(id)}" ${inicial.material === id ? "selected" : ""}>${escapeHtml(label)}</option>`)
    .join("");
  const opcoesTextura = Object.entries(TEXTURAS_DADOS_3D)
    .map(([id, label]) => `<option value="${escapeHtml(id)}" ${inicial.texture === id ? "selected" : ""}>${escapeHtml(label)}</option>`)
    .join("");

  const titulo = actor ? `Dados 3D (Dice So Nice) — ${actor.name}` : "Dados 3D (Dice So Nice)";

  const content = `
    <div class="parasita-dados3d-body" style="display:flex;flex-direction:column;gap:12px;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px;border:1px solid rgba(180,150,90,0.45);border-radius:8px;background:rgba(0,0,0,0.18);">
        <div style="display:flex;align-items:center;gap:12px;">
          <div data-d3d-preview-die style="width:54px;height:54px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:1.35rem;font-weight:800;background:${escapeHtml(inicial.background)};color:${escapeHtml(inicial.foreground)};border:3px solid ${escapeHtml(inicial.edge)};text-shadow:0 0 3px ${escapeHtml(inicial.outline)}, 0 0 2px ${escapeHtml(inicial.outline)};box-shadow:0 2px 8px rgba(0,0,0,0.35);">20</div>
          <div>
            <div style="font-weight:700;font-size:0.92rem;">Skin atual: ${escapeHtml(skin?.nome || "Padrão")}</div>
            <div style="display:flex;align-items:center;gap:6px;margin-top:4px;font-size:0.78rem;opacity:0.9;">
              <span>Paleta da Skin:</span>
              <span title="Cor do Dado (${escapeHtml(aparenciaSkin.background)})" style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${escapeHtml(aparenciaSkin.background)};border:1px solid rgba(255,255,255,0.45);"></span>
              <span title="Cor dos Números (${escapeHtml(aparenciaSkin.foreground)})" style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${escapeHtml(aparenciaSkin.foreground)};border:1px solid rgba(255,255,255,0.45);"></span>
              <span title="Borda (${escapeHtml(aparenciaSkin.edge)})" style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${escapeHtml(aparenciaSkin.edge)};border:1px solid rgba(255,255,255,0.45);"></span>
              <span>(${escapeHtml(MATERIAIS_DADOS_3D[aparenciaSkin.material] || aparenciaSkin.material)} · ${escapeHtml(TEXTURAS_DADOS_3D[aparenciaSkin.texture] || aparenciaSkin.texture)})</span>
            </div>
          </div>
        </div>
        <button type="button" data-d3d-puxar-skin style="width:auto;padding:0 10px;height:32px;white-space:nowrap;cursor:pointer;">
          <i class="fa-solid fa-palette"></i> Puxar Cores da Skin da Ficha
        </button>
      </div>

      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:600;">
        <input type="checkbox" name="syncDados3DComSkin" ${syncAtivo ? "checked" : ""} />
        Sincronizar automaticamente com a Skin da Ficha
      </label>

      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;">
        <label style="font-size:0.8rem;">Cor do Dado
          <input type="color" name="background" value="${escapeHtml(inicial.background)}" style="width:100%;height:32px;margin-top:3px;" />
        </label>
        <label style="font-size:0.8rem;">Cor dos Números
          <input type="color" name="foreground" value="${escapeHtml(inicial.foreground)}" style="width:100%;height:32px;margin-top:3px;" />
        </label>
        <label style="font-size:0.8rem;">Contorno
          <input type="color" name="outline" value="${escapeHtml(inicial.outline)}" style="width:100%;height:32px;margin-top:3px;" />
        </label>
        <label style="font-size:0.8rem;">Borda
          <input type="color" name="edge" value="${escapeHtml(inicial.edge)}" style="width:100%;height:32px;margin-top:3px;" />
        </label>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <label style="font-size:0.82rem;font-weight:600;">Material
          <select name="material" style="width:100%;height:32px;margin-top:3px;">${opcoesMaterial}</select>
        </label>
        <label style="font-size:0.82rem;font-weight:600;">Textura
          <select name="texture" style="width:100%;height:32px;margin-top:3px;">${opcoesTextura}</select>
        </label>
      </div>

      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button type="button" data-d3d-testar-roll style="width:auto;padding:0 12px;height:32px;cursor:pointer;">
          <i class="fa-solid fa-dice-d20"></i> Rolar d20 de Teste 3D
        </button>
      </div>
    </div>
  `;

  return abrirDialogoParasita({
    tipo: "prompt",
    classes: ["parasita-dados3d-dialog"],
    title: titulo,
    width: 600,
    content,
    rejectClose: false,
    render: (_ev, dialog) => {
      const root = obterElementoRaizApp(dialog?.element) || obterElementoRaizApp(_ev?.target?.element);
      if (!root?.querySelector) return;

      const inBg = root.querySelector('[name="background"]');
      const inFg = root.querySelector('[name="foreground"]');
      const inOut = root.querySelector('[name="outline"]');
      const inEdge = root.querySelector('[name="edge"]');
      const selMat = root.querySelector('[name="material"]');
      const selTex = root.querySelector('[name="texture"]');
      const preview = root.querySelector('[data-d3d-preview-die]');
      const btnPuxar = root.querySelector('[data-d3d-puxar-skin]');
      const btnTestar = root.querySelector('[data-d3d-testar-roll]');

      const atualizarPreview = () => {
        if (!preview) return;
        const bg = inBg?.value || aparenciaSkin.background;
        const fg = inFg?.value || aparenciaSkin.foreground;
        const out = inOut?.value || aparenciaSkin.outline;
        const ed = inEdge?.value || aparenciaSkin.edge;
        preview.style.background = bg;
        preview.style.color = fg;
        preview.style.borderColor = ed;
        preview.style.textShadow = `0 0 3px ${out}, 0 0 2px ${out}`;
      };

      for (const el of [inBg, inFg, inOut, inEdge]) {
        el?.addEventListener("input", atualizarPreview);
        el?.addEventListener("change", atualizarPreview);
      }

      btnPuxar?.addEventListener("click", () => {
        if (inBg) inBg.value = aparenciaSkin.background;
        if (inFg) inFg.value = aparenciaSkin.foreground;
        if (inOut) inOut.value = aparenciaSkin.outline;
        if (inEdge) inEdge.value = aparenciaSkin.edge;
        if (selMat) selMat.value = aparenciaSkin.material;
        if (selTex) selTex.value = aparenciaSkin.texture;
        atualizarPreview();
      });

      btnTestar?.addEventListener("click", async () => {
        const opcoesTeste = {
          skin,
          background: inBg?.value || aparenciaSkin.background,
          foreground: inFg?.value || aparenciaSkin.foreground,
          outline: inOut?.value || aparenciaSkin.outline,
          edge: inEdge?.value || aparenciaSkin.edge,
          material: selMat?.value || aparenciaSkin.material,
          texture: selTex?.value || aparenciaSkin.texture,
        };
        await aplicarDados3DPorSkin(actor, opcoesTeste);
        try {
          const RollCls = globalThis.Roll;
          if (typeof RollCls === "function") {
            const roll = new RollCls("1d20");
            if (typeof roll.evaluate === "function") await roll.evaluate();
            await globalThis.game?.dice3d?.showForRoll?.(roll, globalThis.game.user, false);
          }
        } catch (err) {
          globalThis.ui?.notifications?.warn?.(`Não foi possível rolar o d20 de teste: ${err?.message || err}`);
        }
      });
    },
    ok: {
      label: "Aplicar Dados 3D",
      icon: "fa-solid fa-dice-d20",
      callback: async (_ev, button) => {
        const f = button?.form;
        const sync = Boolean(f?.querySelector?.('[name="syncDados3DComSkin"]')?.checked);
        try {
          await globalThis.game?.settings?.set?.(MODULE_ID, SETTING_SYNC_DADOS_SKIN, sync);
        } catch {
          // Ignora se setting não estiver registrada em ambiente de teste
        }
        const opcoesForm = {
          skin,
          background: f?.querySelector?.('[name="background"]')?.value || aparenciaSkin.background,
          foreground: f?.querySelector?.('[name="foreground"]')?.value || aparenciaSkin.foreground,
          outline: f?.querySelector?.('[name="outline"]')?.value || aparenciaSkin.outline,
          edge: f?.querySelector?.('[name="edge"]')?.value || aparenciaSkin.edge,
          material: f?.querySelector?.('[name="material"]')?.value || aparenciaSkin.material,
          texture: f?.querySelector?.('[name="texture"]')?.value || aparenciaSkin.texture,
        };
        const res = await aplicarDados3DPorSkin(actor, opcoesForm);
        if (res.ok) {
          globalThis.ui?.notifications?.info?.("Aparência dos Dados 3D atualizada no Dice So Nice!");
        }
        return res;
      },
    },
  });
}

let _hooksDiceSoNiceRegistrados = false;

/**
 * Registra os hooks de integração com o Dice So Nice:
 * - `diceSoNiceReady`: registra o colorset `"parasita-skin-t20"` quando o Dice So Nice inicializa.
 * - `updateActor`: quando `syncDados3DComSkin` está ativo, sincroniza automaticamente os dados 3D
 *   ao alterar a skin da ficha (`skinFicha` ou `skinCustom`) do personagem do jogador.
 */
export function registrarIntegracaoDiceSoNice(estaAtivoFn = () => true) {
  if (_hooksDiceSoNiceRegistrados || typeof globalThis.Hooks?.on !== "function") return;
  _hooksDiceSoNiceRegistrados = true;

  globalThis.Hooks.once?.("diceSoNiceReady", (dice3d) => {
    if (!estaAtivoFn()) return;
    const actor = globalThis.game?.user?.character || null;
    const skin = actor ? obterSkinDoAtor(actor) : obterSkinGlobal();
    const aparencia = montarAparenciaDadosPorSkin(skin);
    _registrarColorsetNoDice3d(dice3d || globalThis.game?.dice3d, aparencia, skin);
    if (_lerSyncDadosSetting()) {
      aplicarDados3DPorSkin(actor).catch(() => {});
    }
  });

  globalThis.Hooks.on("updateActor", (actor, diff) => {
    if (!estaAtivoFn() || !diceSoNiceEstaAtivo()) return;
    if (!_lerSyncDadosSetting()) return;
    const flagsMod = diff?.flags?.[MODULE_ID];
    if (!flagsMod || !(FLAG_SKIN_FICHA in flagsMod || FLAG_SKIN_CUSTOM in flagsMod)) return;

    const userCharId = globalThis.game?.user?.character?.id;
    const ehPersonagemDoUsuario = userCharId
      ? actor?.id === userCharId
      : Boolean(actor?.type === "character" && actor?.isOwner);
    if (!ehPersonagemDoUsuario) return;

    aplicarDados3DPorSkin(actor).catch(() => {});
  });
}
