/**
 * ParasitaAleatório — Presets de Scene Regions Nativas (Foundry VTT v14)
 *
 * Cria regiões táticas na cena ativa com 1 clique para regras de ambiente de Tormenta 20:
 * - Área de Tormenta (chuva rubra, alerta de teste de Vontade/corrupção)
 * - Terreno Difícil (deslocamento reduzido à metade)
 * - Perigo Ambiental: Fogo / Fumaça (1d6 de dano de fogo por rodada)
 * - Escuridão Mágica (condição Cego / Camuflagem Total)
 */

import { MODULE_ID } from "./text-utils.mjs";

export const PRESETS_SCENE_REGIONS_T20 = Object.freeze([
  {
    id: "area_tormenta",
    nome: "Área de Tormenta (T20)",
    color: "#b91c1c",
    descricao: "Chuva rubra e realidade distorcida: criaturas não-lefeu sofrem penalidades mentais e devem resistir à corrupção (T20 p. 315).",
    condicao: "abalado",
  },
  {
    id: "terreno_dificil",
    nome: "Terreno Difícil (T20)",
    color: "#a16207",
    descricao: "Cada quadrado custa o dobro de deslocamento; impede investidas e passos de ajuste (T20 p. 239).",
    condicao: null,
  },
  {
    id: "perigo_fogo",
    nome: "Perigo: Incêndio / Chamas (T20)",
    color: "#ea580c",
    descricao: "Entrar ou iniciar o turno nas chamas causa 1d6 de dano de fogo e risco de ficar Em Chamas (Reflexos CD 15).",
    condicao: "em_chamas",
  },
  {
    id: "escuridao_magica",
    nome: "Escuridão Mágica (T20)",
    color: "#312e81",
    descricao: "Trevas sobrenaturais: criaturas sem visão mágica ficam Cegas / alvos têm Camuflagem Total (50%).",
    condicao: "cego",
  },
]);

/**
 * Monta o payload oficial de `RegionDocument` (Foundry VTT v14) centralizado na cena.
 */
export function montarPayloadSceneRegionT20(presetId, scene = null) {
  const preset = PRESETS_SCENE_REGIONS_T20.find((p) => p.id === presetId) || PRESETS_SCENE_REGIONS_T20[0];
  const grid = Number(scene?.grid?.size || 100);
  const cx = Math.round((Number(scene?.width || 2000) / 2) - grid * 2);
  const cy = Math.round((Number(scene?.height || 2000) / 2) - grid * 2);

  return {
    name: preset.nome,
    color: preset.color,
    shapes: [
      {
        type: "rectangle",
        x: Math.max(0, cx),
        y: Math.max(0, cy),
        width: grid * 4,
        height: grid * 4,
      },
    ],
    behaviors: [
      {
        name: `Alerta T20 — ${preset.nome}`,
        type: "executeScript",
        system: {
          events: ["tokenEnter"],
          source: `await ChatMessage.create({ content: '<div class="parasita-chat-card"><strong>${preset.nome}</strong><br>' + event.data.token.name + ' entrou na região: ${preset.descricao}</div>' });`,
        },
      },
    ],
    flags: {
      [MODULE_ID]: {
        regionPresetId: preset.id,
        condicaoSugerida: preset.condicao,
      },
    },
  };
}

export async function criarSceneRegionT20NaCena(presetId, scene = null) {
  const cena = scene || canvas?.scene;
  if (!cena) {
    ui.notifications?.warn("Nenhuma cena ativa para criar a Scene Region.");
    return null;
  }
  const payload = montarPayloadSceneRegionT20(presetId, cena);
  try {
    const criadas = await cena.createEmbeddedDocuments("Region", [payload]);
    ui.notifications?.info(`Scene Region "${payload.name}" criada na cena "${cena.name}"! Redimensione-a na camada de Regiões.`);
    return criadas?.[0] || null;
  } catch (err) {
    console.error("ParasitaAleatório: falha ao criar Scene Region:", err);
    ui.notifications?.error(`Não foi possível criar a Scene Region: ${err.message}`);
    return null;
  }
}
