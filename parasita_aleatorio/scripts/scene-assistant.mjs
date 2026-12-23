/**
 * ParasitaAleatório — Assistente de Cenas / Mapas T20 (ApplicationV2 — Foundry VTT v14)
 *
 * - Lê as dimensões reais em pixels da imagem de fundo da Cena (`scene.background.src`).
 * - Calcula automaticamente `grid.size` proporcional para o padrão Tormenta20 (`1,5m` por quadrado)
 *   perante o tamanho dos tokens (Médio = 1×1, Grande = 2×2, Enorme = 3×3).
 * - Aplica presets de Iluminação & Ambiente (Dia, Entardecer, Noite, Masmorra, Interior).
 * - Integra Gambit's FXMaster com organização idêntica ao Particle Effects Management
 *   (Clima / Ambiente / Animais + Filtros), status ativo/inativo em tempo real e presets T20.
 */

import { aplicarIconeParasitaNaJanela, preservarEstadoAcordeoes } from "./ui-helpers.mjs";
import { PRESETS_SCENE_REGIONS_T20, criarSceneRegionT20NaCena } from "./scene-regions.mjs";
import { obterAtoresDaTokenBar, obterIntegracoesAtivas } from "./integrations.mjs";
import {
  PRESETS_EFEITOS_MAPA_DROP,
  listarPastasDeAtores,
  posicionarEfeitoDeMapaNoClique,
  posicionarTokensDaPastaNoMapa,
} from "./quick-drop.mjs";

export const PRESETS_FXMASTER_T20 = [
  {
    id: "chuva",
    label: "Chuva Forte",
    icone: "fa-solid fa-cloud-showers-heavy",
    descricao: "Temporal intenso em Arton com nuvens carregadas e relâmpagos periódicos.",
    ambiente: { darknessLevel: 0.35, globalLight: true },
    particles: [
      { type: "rain", options: { density: 1.4, speed: 1.2, alpha: 0.85 } },
      { type: "clouds", options: { density: 0.6, alpha: 0.5, tint: { value: "#475569", apply: true } } },
    ],
    filters: [
      { type: "lightning", options: { frequency: 180, brightness: 0.7, aboveDarkness: true } },
    ],
  },
  {
    id: "neve",
    label: "Neve / Uivantes",
    icone: "fa-solid fa-snowflake",
    descricao: "Nevasca das Montanhas Uivantes com névoa gélida e luz azulada.",
    ambiente: { darknessLevel: 0.15, globalLight: true },
    particles: [
      { type: "snowstorm", options: { density: 1.3, speed: 1.1, alpha: 0.9 } },
      { type: "fog", options: { density: 0.5, alpha: 0.55, tint: { value: "#dbeafe", apply: true } } },
    ],
    filters: [
      { type: "color", options: { color: { value: "#cce4ff", apply: true }, brightness: 1.05, saturation: 0.85 } },
    ],
  },
  {
    id: "nevoa",
    label: "Névoa Espessa",
    icone: "fa-solid fa-smog",
    descricao: "Bruma densa de pântanos e ermos, reduzindo visibilidade sem apagar o mapa.",
    ambiente: { darknessLevel: 0.35, globalLight: true },
    particles: [
      { type: "fog", options: { density: 1.2, alpha: 0.75, tint: { value: "#cbd5e1", apply: true } } },
    ],
    filters: [
      { type: "fog", options: { color: { value: "#94a3b8", apply: true }, density: 0.55, speed: 0.45 } },
    ],
  },
  {
    id: "brasas",
    label: "Incêndio / Brasas",
    icone: "fa-solid fa-fire",
    descricao: "Fagulhas incandescentes, fumaça quente e brilho alaranjado das chamas (mapa visível).",
    ambiente: { darknessLevel: 0.25, globalLight: true },
    particles: [
      { type: "embers", options: { density: 1.8, scale: 1.35, speed: 1.2, alpha: 1.0, tint: { value: "#ff5a1f", apply: true } } },
      { type: "fog", options: { density: 0.55, alpha: 0.42, tint: { value: "#5c2010", apply: true } } },
    ],
    filters: [
      { type: "bloom", options: { blur: 2, bloomScale: 0.65, threshold: 0.45 } },
      { type: "color", options: { color: { value: "#ff9a52", apply: true }, brightness: 1.06, contrast: 1.08, saturation: 1.2 } },
    ],
  },
  {
    id: "tormenta",
    label: "Área de Tormenta",
    icone: "fa-solid fa-skull-crossbones",
    descricao: "Céu carmesim, chuva rubra incessante, nuvens tempestuosas escarlates, esporos e relâmpagos rubros (T20).",
    ambiente: { darknessLevel: 0.42, globalLight: true },
    particles: [
      { type: "rain", options: { density: 1.6, speed: 1.3, alpha: 0.9, tint: { value: "#c81d25", apply: true } } },
      { type: "clouds", options: { density: 1.0, alpha: 0.6, tint: { value: "#5c0a16", apply: true } } },
      { type: "embers", options: { density: 0.85, scale: 1.1, speed: 0.9, alpha: 0.85, tint: { value: "#ff1e42", apply: true } } },
    ],
    filters: [
      { type: "color", options: { color: { value: "#c92a3e", apply: true }, saturation: 1.25, contrast: 1.12, brightness: 0.94 } },
      { type: "fog", options: { color: { value: "#6e0d1c", apply: true }, density: 0.45, speed: 0.6 } },
      { type: "lightning", options: { color: { value: "#ff2a4b", apply: true }, frequency: 220, brightness: 0.8, aboveDarkness: true } },
    ],
  },
  {
    id: "subaquatico",
    label: "Sob as Ondas",
    icone: "fa-solid fa-water",
    descricao: "Reino de Oceano: bolhas subindo, distorção aquática e tonalidade cerúlea.",
    ambiente: { darknessLevel: 0.3, globalLight: true },
    particles: [
      { type: "bubbles", options: { density: 1.2, scale: 1.0, alpha: 0.85, tint: { value: "#7dd3fc", apply: true } } },
    ],
    filters: [
      { type: "underwater", options: {} },
      { type: "color", options: { color: { value: "#38bdf8", apply: true }, brightness: 0.96, saturation: 1.1 } },
    ],
  },
];

const GRUPOS_FXMASTER_META = [
  { id: "weather", label: "Clima (Weather)", icone: "fa-solid fa-cloud-sun-rain" },
  { id: "ambient", label: "Ambiente (Ambient)", icone: "fa-solid fa-sparkles" },
  { id: "animals", label: "Animais (Animals)", icone: "fa-solid fa-crow" },
];

function _localizarFx(txt, fallback) {
  if (!txt) return fallback;
  try {
    return globalThis.game?.i18n?.localize?.(txt) || txt;
  } catch {
    return txt;
  }
}

export function listarOpcoesFxMaster(scene = null) {
  const ativo = Boolean(globalThis.game?.modules?.get?.("fxmaster")?.active);
  const cfg = globalThis.CONFIG?.fxmaster || {};
  const efeitosCena = scene?.getFlag?.("fxmaster", "effects") || {};
  const filtrosCena = scene?.getFlag?.("fxmaster", "filters") || {};

  const tiposParticulasAtivos = new Set(
    Object.values(efeitosCena)
      .filter((e) => e && typeof e === "object" && e.type)
      .map((e) => String(e.type))
  );
  const tiposFiltrosAtivos = new Set(
    Object.values(filtrosCena)
      .filter((f) => f && typeof f === "object" && f.type)
      .map((f) => String(f.type))
  );

  const particulas = Object.entries(cfg.particleEffects || {}).map(([id, def]) => {
    const icon = typeof def?.icon === "string" ? def.icon : "";
    return {
      id,
      label: _localizarFx(def?.label, id),
      group: def?.group || "ambient",
      icon,
      iconEhImg: icon.includes("/") || icon.endsWith(".svg") || icon.endsWith(".webp") || icon.endsWith(".png"),
      ativo: tiposParticulasAtivos.has(id),
    };
  });

  const gruposParticulas = GRUPOS_FXMASTER_META.map((g) => {
    const itens = particulas
      .filter((p) => p.group === g.id)
      .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
    return {
      ...g,
      itens,
      ativosQtd: itens.filter((i) => i.ativo).length,
    };
  }).filter((g) => g.itens.length > 0);

  const outros = particulas.filter((p) => !GRUPOS_FXMASTER_META.some((g) => g.id === p.group));
  if (outros.length) {
    gruposParticulas.push({
      id: "other",
      label: "Outros",
      icone: "fa-solid fa-wand-magic-sparkles",
      itens: outros,
      ativosQtd: outros.filter((i) => i.ativo).length,
    });
  }

  const filtros = Object.entries(cfg.filterEffects || {})
    .map(([id, def]) => {
      const icon = typeof def?.icon === "string" ? def.icon : "fa-solid fa-sliders";
      return {
        id,
        label: _localizarFx(def?.label, id),
        icon,
        iconEhImg: icon.includes("/") || icon.endsWith(".svg") || icon.endsWith(".webp") || icon.endsWith(".png"),
        ativo: tiposFiltrosAtivos.has(id),
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));

  const presetsComStatus = PRESETS_FXMASTER_T20.map((pr) => {
    const chavePrefix = `parasita_${pr.id}_`;
    const ativoPreset =
      Object.keys(efeitosCena).some((k) => k.startsWith(chavePrefix)) ||
      Object.keys(filtrosCena).some((k) => k.startsWith(chavePrefix));
    return { ...pr, ativo: ativoPreset };
  });

  return {
    ativo,
    particulas,
    gruposParticulas,
    filtros,
    presetsComStatus,
    totalAtivos: tiposParticulasAtivos.size + tiposFiltrosAtivos.size,
  };
}

export const PRESETS_AMBIENTE_CENA = [
  {
    id: "dia",
    label: "Dia / Externo",
    darknessLevel: 0,
    globalLight: true,
    tokenVision: true,
    fogExploration: true,
    resumo: "Luz global ligada, escuridão 0, visão de token e névoa ativas.",
  },
  {
    id: "entardecer",
    label: "Entardecer / Penumbra",
    darknessLevel: 0.45,
    globalLight: true,
    tokenVision: true,
    fogExploration: true,
    resumo: "Escuridão 0.45, luz global suave, visão de token ativa.",
  },
  {
    id: "noite",
    label: "Noite / Céu Aberto",
    darknessLevel: 0.85,
    globalLight: false,
    tokenVision: true,
    fogExploration: true,
    resumo: "Escuridão 0.85, sem luz global (valoriza Visão no Escuro e tochas).",
  },
  {
    id: "masmorra",
    label: "Masmorra / Subterrâneo",
    darknessLevel: 1.0,
    globalLight: false,
    tokenVision: true,
    fogExploration: true,
    resumo: "Escuridão total (1.0), sem luz global, visão de token e névoa de exploração ativas.",
  },
  {
    id: "interior",
    label: "Taverna / Interior Iluminado",
    darknessLevel: 0.2,
    globalLight: true,
    tokenVision: true,
    fogExploration: true,
    resumo: "Escuridão 0.2 com luz global para ambientes internos iluminados.",
  },
];

/**
 * Calcula dimensões, tamanho de grid em px, quantidade de quadrados e escala em metros (1,5m/quadrado T20).
 */
export function calcularGridCenaT20(imgWidth, imgHeight, opcoes = {}) {
  const w = Math.max(100, Math.round(Number(imgWidth || 2000)));
  const h = Math.max(100, Math.round(Number(imgHeight || 1500)));

  let gridSize = 100;
  if (opcoes.gridSizeFixo && Number(opcoes.gridSizeFixo) >= 50) {
    gridSize = Math.round(Number(opcoes.gridSizeFixo));
  } else if (opcoes.colunas && Number(opcoes.colunas) >= 5) {
    gridSize = Math.max(50, Math.round(w / Number(opcoes.colunas)));
  }

  const colunas = Math.max(1, Math.round((w / gridSize) * 10) / 10);
  const linhas = Math.max(1, Math.round((h / gridSize) * 10) / 10);
  const metrosLargura = Math.round(colunas * 1.5 * 10) / 10;
  const metrosAltura = Math.round(linhas * 1.5 * 10) / 10;

  return {
    width: w,
    height: h,
    gridSize,
    colunas,
    linhas,
    metrosLargura,
    metrosAltura,
  };
}

function _lerDimensoesImagem(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function _limparTodosEfeitosFxMaster(scene) {
  if (!scene) return;
  try {
    if (scene.getFlag?.("fxmaster", "effects")) {
      await scene.unsetFlag("fxmaster", "effects");
    }
  } catch {
    // ignore
  }
  try {
    if (scene.getFlag?.("fxmaster", "filters")) {
      await scene.unsetFlag("fxmaster", "filters");
    }
  } catch {
    // ignore
  }
  try {
    if (globalThis.FXMASTER?.filters?.removeAll && globalThis.canvas?.scene?.id === scene.id) {
      await globalThis.FXMASTER.filters.removeAll();
    }
  } catch {
    // ignore
  }
  try {
    await scene.update({ weather: "" });
  } catch {
    // ignore
  }
}

const BaseAppV2 =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.api?.ApplicationV2
    ? foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2)
    : class {};

export class ParasitaSceneAssistantApp extends BaseAppV2 {
  static DEFAULT_OPTIONS = {
    id: "parasita-aleatorio-scene-assistant",
    classes: ["parasita-aleatorio", "parasita-scene-assistant"],
    tag: "form",
    window: {
      title: "ParasitaAleatório — Assistente de Mapa / Cena T20",
      icon: "fa-solid fa-map",
      resizable: true,
    },
    position: {
      width: 720,
      height: 640,
    },
    actions: {
      detectarImagem: ParasitaSceneAssistantApp._onDetectarImagem,
      presetGridPx: ParasitaSceneAssistantApp._onPresetGridPx,
      aplicarCena: ParasitaSceneAssistantApp._onAplicarCena,
      alternarFxParticula: ParasitaSceneAssistantApp._onAlternarFxParticula,
      alternarFxFiltro: ParasitaSceneAssistantApp._onAlternarFxFiltro,
      aplicarPresetFxT20: ParasitaSceneAssistantApp._onAplicarPresetFxT20,
      pararFxCena: ParasitaSceneAssistantApp._onPararFxCena,
      criarSceneRegionT20: ParasitaSceneAssistantApp._onCriarSceneRegionT20,
      posicionarPastaMapa: ParasitaSceneAssistantApp._onPosicionarPastaMapa,
      posicionarEfeitoMapa: ParasitaSceneAssistantApp._onPosicionarEfeitoMapa,
    },
  };

  static PARTS = {
    body: {
      template: "modules/t20-extras/parasita_aleatorio/templates/scene-assistant.hbs",
      scrollable: [".parasita-scroll"],
    },
  };

  constructor(scene, options = {}) {
    super(options);
    this.scene = scene;
    const w = Number(scene.width || 2000);
    const h = Number(scene.height || 1500);
    const gs = Number(scene.grid?.size || 100);
    this.estado = {
      imgWidth: w,
      imgHeight: h,
      modoCalculo: "colunas",
      colunas: Math.max(5, Math.round(w / gs)),
      gridSizeFixo: gs,
      padding: Number(scene.padding ?? 0.05),
      presetAmbiente: "dia",
      aplicarAmbiente: true,
      statusDeteccao: "",
      pastaDropId: "",
      formacaoDrop: "grade",
      incluirSubpastasDrop: true,
      ocultarTokensDrop: false,
      tamanhoEfeitoDrop: 4,
    };
  }

  async _prepareContext(_options) {
    const calc = calcularGridCenaT20(this.estado.imgWidth, this.estado.imgHeight, {
      colunas: this.estado.modoCalculo === "colunas" ? this.estado.colunas : null,
      gridSizeFixo: this.estado.modoCalculo === "px" ? this.estado.gridSizeFixo : null,
    });
    const ambSel = PRESETS_AMBIENTE_CENA.find((p) => p.id === this.estado.presetAmbiente) || PRESETS_AMBIENTE_CENA[0];
    const fxInfo = listarOpcoesFxMaster(this.scene);
    const integracoes = obterIntegracoesAtivas();
    const qtdAtoresTokenBar = obterAtoresDaTokenBar().length;
    const pastasAtores = listarPastasDeAtores().map((p) => ({
      ...p,
      selected: p.id === this.estado.pastaDropId,
    }));

    return {
      scene: this.scene,
      bgSrc: this.scene.background?.src || "(Nenhuma imagem de fundo selecionada)",
      estado: this.estado,
      calc,
      pastasAtores,
      presetsEfeitosMapa: PRESETS_EFEITOS_MAPA_DROP,
      ambientes: PRESETS_AMBIENTE_CENA.map((a) => ({
        ...a,
        selected: a.id === this.estado.presetAmbiente,
      })),
      ambSel,
      fxMasterAtivo: fxInfo.ativo,
      fxGruposParticulas: fxInfo.gruposParticulas,
      fxFiltros: fxInfo.filtros,
      presetsSceneRegions: PRESETS_SCENE_REGIONS_T20,
      fxTotalAtivos: fxInfo.totalAtivos,
      presetsFxT20: fxInfo.presetsComStatus,
      integracoes,
      qtdAtoresTokenBar,
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);
    preservarEstadoAcordeoes(this);
    const root = this.element;
    if (!root) return;

    root.querySelectorAll("input, select").forEach((el) => {
      el.addEventListener("change", (ev) => {
        const t = ev.currentTarget;
        const name = t.name;
        if (!name) return;
        if (t.type === "checkbox") {
          this.estado[name] = t.checked;
        } else if (t.type === "number") {
          this.estado[name] = Number(t.value || 0);
        } else {
          this.estado[name] = t.value;
        }
        this.render();
      });
    });

    const dropzone = root.querySelector(".parasita-dropzone");
    if (dropzone) {
      dropzone.addEventListener("dragover", (ev) => {
        ev.preventDefault();
        dropzone.classList.add("is-dragover");
      });
      dropzone.addEventListener("dragleave", () => {
        dropzone.classList.remove("is-dragover");
      });
      dropzone.addEventListener("drop", async (ev) => {
        ev.preventDefault();
        dropzone.classList.remove("is-dragover");
        let data = null;
        try {
          if (globalThis.TextEditor?.getDragEventData) {
            data = TextEditor.getDragEventData(ev);
          } else {
            data = JSON.parse(ev.dataTransfer?.getData("text/plain") || "{}");
          }
        } catch {
          data = null;
        }
        let folder = null;
        if (data?.type === "Folder") {
          if (data.uuid && typeof globalThis.fromUuidSync === "function") {
            folder = globalThis.fromUuidSync(data.uuid);
          }
          if (!folder && data.id) {
            folder = globalThis.game?.folders?.get?.(data.id);
          }
        }
        if (!folder || folder.type !== "Actor") {
          ui.notifications?.warn?.("Arraste uma Pasta de Atores da barra lateral para posicionar os tokens em lote.");
          return;
        }
        this.estado.pastaDropId = folder.id;
        this.render();
        await this.minimize?.();
        await posicionarTokensDaPastaNoMapa(folder.id, {
          scene: this.scene,
          formacao: this.estado.formacaoDrop,
          incluirSubpastas: this.estado.incluirSubpastasDrop,
          ocultarTokens: this.estado.ocultarTokensDrop,
          escolherPosicaoNoMapa: true,
        });
      });
    }
  }

  static async _onDetectarImagem() {
    const src = this.scene.background?.src;
    if (!src) {
      ui.notifications.warn("Selecione primeiro uma imagem de fundo na configuração da Cena.");
      return;
    }
    const dims = await _lerDimensoesImagem(src);
    if (!dims) {
      this.estado.statusDeteccao = "Não foi possível ler as dimensões da imagem de fundo.";
    } else {
      this.estado.imgWidth = dims.width;
      this.estado.imgHeight = dims.height;
      this.estado.statusDeteccao = `Dimensões reais detectadas: ${dims.width} × ${dims.height} px.`;
    }
    this.render();
  }

  static _onPresetGridPx(_event, target) {
    const px = Number(target.dataset.px || 100);
    this.estado.modoCalculo = "px";
    this.estado.gridSizeFixo = px;
    this.estado.colunas = Math.max(5, Math.round(this.estado.imgWidth / px));
    this.render();
  }

  static async _onAplicarCena() {
    const calc = calcularGridCenaT20(this.estado.imgWidth, this.estado.imgHeight, {
      colunas: this.estado.modoCalculo === "colunas" ? this.estado.colunas : null,
      gridSizeFixo: this.estado.modoCalculo === "px" ? this.estado.gridSizeFixo : null,
    });

    const updates = {
      width: calc.width,
      height: calc.height,
      padding: Math.max(0, Math.min(0.5, Number(this.estado.padding ?? 0.05))),
      "grid.type": 1,
      "grid.size": calc.gridSize,
      "grid.distance": 1.5,
      "grid.units": "m",
    };

    if (this.estado.aplicarAmbiente) {
      const amb = PRESETS_AMBIENTE_CENA.find((p) => p.id === this.estado.presetAmbiente);
      if (amb) {
        updates.tokenVision = amb.tokenVision;
        updates["fog.exploration"] = amb.fogExploration;
        updates["environment.darknessLevel"] = amb.darknessLevel;
        updates["environment.globalLight.enabled"] = amb.globalLight;
      }
    }

    await this.scene.update(updates);
    ui.notifications.info(
      `ParasitaAleatório: Cena '${this.scene.name}' configurada (${calc.colunas}×${calc.linhas} quadrados · ${calc.gridSize}px · 1,5m/quadrado).`
    );
    this.close();
  }

  static async _onAlternarFxParticula(_event, target) {
    const tipo = target.dataset.fxId;
    if (!tipo) return;
    const atuais = { ...(this.scene.getFlag("fxmaster", "effects") || {}) };
    const chavesExistentes = Object.entries(atuais)
      .filter(([, v]) => v && v.type === tipo)
      .map(([k]) => k);

    if (chavesExistentes.length) {
      for (const k of chavesExistentes) delete atuais[k];
      if (Object.keys(atuais).length === 0) {
        await this.scene.unsetFlag("fxmaster", "effects");
      } else {
        await this.scene.unsetFlag("fxmaster", "effects");
        await this.scene.setFlag("fxmaster", "effects", atuais);
      }
    } else {
      const def = globalThis.CONFIG?.fxmaster?.particleEffects?.[tipo];
      const opts = def?.default ? { ...def.default } : {};
      atuais[`core_${tipo}`] = { type: tipo, options: opts };
      await this.scene.setFlag("fxmaster", "effects", atuais);
    }
    this.render();
  }

  static async _onAlternarFxFiltro(_event, target) {
    const tipo = target.dataset.fxId;
    if (!tipo) return;
    const atuais = { ...(this.scene.getFlag("fxmaster", "filters") || {}) };
    const chavesExistentes = Object.entries(atuais)
      .filter(([, v]) => v && v.type === tipo)
      .map(([k]) => k);

    if (chavesExistentes.length) {
      for (const k of chavesExistentes) delete atuais[k];
      if (Object.keys(atuais).length === 0) {
        await this.scene.unsetFlag("fxmaster", "filters");
      } else {
        await this.scene.unsetFlag("fxmaster", "filters");
        await this.scene.setFlag("fxmaster", "filters", atuais);
      }
    } else {
      const def = globalThis.CONFIG?.fxmaster?.filterEffects?.[tipo];
      const opts = def?.default ? { ...def.default } : {};
      atuais[`core_${tipo}`] = { type: tipo, options: opts };
      await this.scene.setFlag("fxmaster", "filters", atuais);
    }
    this.render();
  }

  static async _onAplicarPresetFxT20(_event, target) {
    const preset = PRESETS_FXMASTER_T20.find((p) => p.id === target.dataset.preset);
    if (!preset) return;

    const chavePrefix = `parasita_${preset.id}_`;
    const efAtuais = this.scene.getFlag("fxmaster", "effects") || {};
    const flAtuais = this.scene.getFlag("fxmaster", "filters") || {};
    const jaAtivo =
      Object.keys(efAtuais).some((k) => k.startsWith(chavePrefix)) ||
      Object.keys(flAtuais).some((k) => k.startsWith(chavePrefix));

    // Toggle: se o preset já estava ativo, limpa todos os efeitos
    await _limparTodosEfeitosFxMaster(this.scene);
    if (jaAtivo) {
      ui.notifications?.info?.(`Preset FXMaster "${preset.label}" desativado em "${this.scene.name}".`);
      this.render();
      return;
    }

    if (preset.ambiente) {
      await this.scene.update({
        "environment.darknessLevel": preset.ambiente.darknessLevel,
        "environment.globalLight.enabled": preset.ambiente.globalLight,
      });
    }

    const novosEfeitos = {};
    for (const p of preset.particles || []) {
      const def = globalThis.CONFIG?.fxmaster?.particleEffects?.[p.type];
      if (!def) continue;
      novosEfeitos[`${chavePrefix}${p.type}`] = {
        type: p.type,
        options: { ...(def.default || {}), ...(p.options || {}) },
      };
    }
    if (Object.keys(novosEfeitos).length) {
      await this.scene.setFlag("fxmaster", "effects", novosEfeitos);
    }

    const novosFiltros = {};
    for (const f of preset.filters || []) {
      const def = globalThis.CONFIG?.fxmaster?.filterEffects?.[f.type];
      if (!def) continue;
      novosFiltros[`${chavePrefix}${f.type}`] = {
        type: f.type,
        options: { ...(def.default || {}), ...(f.options || {}) },
      };
    }
    if (Object.keys(novosFiltros).length) {
      await this.scene.setFlag("fxmaster", "filters", novosFiltros);
    }

    ui.notifications?.info?.(`Preset FXMaster T20 "${preset.label}" aplicado em "${this.scene.name}"!`);
    this.render();
  }

  static async _onPararFxCena() {
    await _limparTodosEfeitosFxMaster(this.scene);
    await this.scene.update({
      "environment.darknessLevel": 0,
      "environment.globalLight.enabled": true,
    });
    ui.notifications?.info?.(`Todos os efeitos FXMaster e presets foram removidos de "${this.scene.name}".`);
    this.render();
  }

  static async _onCriarSceneRegionT20(_event, target) {
    const presetId = target?.dataset?.preset || "area_tormenta";
    await criarSceneRegionT20NaCena(presetId, this.scene);
  }

  static async _onPosicionarPastaMapa() {
    const folderId = this.estado.pastaDropId;
    if (!folderId) {
      ui.notifications?.warn?.("Selecione ou arraste uma Pasta de Atores primeiro.");
      return;
    }
    await this.minimize?.();
    await posicionarTokensDaPastaNoMapa(folderId, {
      scene: this.scene,
      formacao: this.estado.formacaoDrop,
      incluirSubpastas: this.estado.incluirSubpastasDrop,
      ocultarTokens: this.estado.ocultarTokensDrop,
      escolherPosicaoNoMapa: true,
    });
  }

  static async _onPosicionarEfeitoMapa(_event, target) {
    const presetId = target?.dataset?.preset || "area_tormenta";
    await this.minimize?.();
    await posicionarEfeitoDeMapaNoClique(presetId, {
      scene: this.scene,
      tamanhoQuadrados: Number(this.estado.tamanhoEfeitoDrop || 4),
      escolherPosicaoNoMapa: true,
    });
  }
}
