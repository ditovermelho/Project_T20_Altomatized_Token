/**
 * ParasitaAleatório — Assistente de Cenas / Mapas T20 (ApplicationV2 — Foundry VTT v14)
 *
 * - Lê as dimensões reais em pixels da imagem de fundo da Cena (`scene.background.src`).
 * - Calcula automaticamente `grid.size` proporcional para o padrão Tormenta20 (`1,5m` por quadrado)
 *   perante o tamanho dos tokens (Médio = 1×1, Grande = 2×2, Enorme = 3×3).
 * - Aplica presets de Iluminação & Ambiente (Dia, Entardecer, Noite, Masmorra, Interior).
 */

import { aplicarIconeParasitaNaJanela } from "./ui-helpers.mjs";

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
      width: 640,
      height: 580,
    },
    actions: {
      detectarImagem: ParasitaSceneAssistantApp._onDetectarImagem,
      presetGridPx: ParasitaSceneAssistantApp._onPresetGridPx,
      aplicarCena: ParasitaSceneAssistantApp._onAplicarCena,
    },
  };

  static PARTS = {
    body: {
      template: "modules/t20-extras/parasita_aleatorio/templates/scene-assistant.hbs",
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
    };
  }

  async _prepareContext(_options) {
    const calc = calcularGridCenaT20(this.estado.imgWidth, this.estado.imgHeight, {
      colunas: this.estado.modoCalculo === "colunas" ? this.estado.colunas : null,
      gridSizeFixo: this.estado.modoCalculo === "px" ? this.estado.gridSizeFixo : null,
    });
    const ambSel = PRESETS_AMBIENTE_CENA.find((p) => p.id === this.estado.presetAmbiente) || PRESETS_AMBIENTE_CENA[0];

    return {
      scene: this.scene,
      bgSrc: this.scene.background?.src || "(Nenhuma imagem de fundo selecionada)",
      estado: this.estado,
      calc,
      ambientes: PRESETS_AMBIENTE_CENA.map((a) => ({
        ...a,
        selected: a.id === this.estado.presetAmbiente,
      })),
      ambSel,
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);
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
}
