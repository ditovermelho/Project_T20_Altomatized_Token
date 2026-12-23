/**
 * ParasitaAleatório — Drop Rápido no Mapa (Pastas de Tokens em Lote & Efeitos Diretos)
 *
 * Permite ao Mestre:
 * 1. Arrastar uma Pasta de Atores (direto no canvas OU na zona de drop do Assistente de Cena)
 *    e posicionar todos os tokens da pasta no mapa em formação (Grade, Linha, Círculo, Empilhado).
 * 2. Posicionar Efeitos de Mapa / Regiões Táticas / Perigos / Armadilhas / Luzes clicando
 *    diretamente no quadrado desejado do mapa (mesmo fluxo fluido do Baú de Tesouro).
 */

import { MODULE_ID } from "./text-utils.mjs";
import { PRESETS_SCENE_REGIONS_T20, montarPayloadSceneRegionT20 } from "./scene-regions.mjs";

export const PRESETS_EFEITOS_MAPA_DROP = Object.freeze([
  ...PRESETS_SCENE_REGIONS_T20.map((r) => ({
    id: r.id,
    nome: r.nome,
    tipo: "region",
    icone:
      r.id === "area_tormenta"
        ? "fa-solid fa-skull-crossbones"
        : r.id === "terreno_dificil"
          ? "fa-solid fa-mountain"
          : r.id === "perigo_fogo"
            ? "fa-solid fa-fire"
            : "fa-solid fa-eye-slash",
    color: r.color,
    descricao: r.descricao,
    condicao: r.condicao,
  })),
  {
    id: "nevoa_local",
    nome: "Névoa Espessa (Área)",
    tipo: "region",
    icone: "fa-solid fa-smog",
    color: "#64748b",
    descricao: "Nuvem densa de névoa/fumaça: criaturas a até 1,5m têm camuflagem leve e a partir de 3m têm camuflagem total.",
    condicao: null,
  },
  {
    id: "armadilha_oculta",
    nome: "Armadilha T20 (Oculta)",
    tipo: "region",
    icone: "fa-solid fa-burst",
    color: "#d97706",
    descricao: "Armadilha oculta (Caçador / Armadilheiro Mestre): alerta o Mestre no chat quando um token entra na área.",
    condicao: null,
    ocultoParaJogadores: true,
  },
  {
    id: "luz_tocha",
    nome: "Tocha / Luz Mágica",
    tipo: "light",
    icone: "fa-solid fa-fire-flame-curved",
    color: "#f59e0b",
    descricao: "Posiciona uma fonte de iluminação dinâmica (9m clara / 18m penumbra) no ponto clicado.",
    bright: 9,
    dim: 18,
    luminosity: 0.5,
  },
  {
    id: "escuridao_fonte",
    nome: "Esfera de Escuridão",
    tipo: "light",
    icone: "fa-solid fa-moon",
    color: "#312e81",
    descricao: "Posiciona uma fonte de escuridão mágica (raio 6m, luminosidade negativa) no ponto clicado.",
    bright: 6,
    dim: 9,
    luminosity: -1,
  },
]);

/**
 * Calcula coordenadas (x, y) alinhadas ao grid para posicionar N tokens a partir de um ponto origem.
 * Função pura para testes unitários.
 */
export function calcularPosicoesFormacao(
  qtd,
  origem = { x: 0, y: 0 },
  gridSize = 100,
  formacao = "grade",
  espacamento = 1
) {
  const n = Math.max(0, Number(qtd || 0));
  if (n === 0) return [];
  const gs = Math.max(20, Number(gridSize || 100));
  const step = Math.max(1, Number(espacamento || 1)) * gs;
  const ox = Math.round(Number(origem?.x || 0));
  const oy = Math.round(Number(origem?.y || 0));

  if (formacao === "empilhado") {
    return Array.from({ length: n }, () => ({ x: ox, y: oy }));
  }

  if (formacao === "linha") {
    return Array.from({ length: n }, (_, i) => ({
      x: ox + i * step,
      y: oy,
    }));
  }

  if (formacao === "circulo") {
    if (n === 1) return [{ x: ox, y: oy }];
    const raio = Math.max(step, Math.round((n * step) / (2 * Math.PI)));
    return Array.from({ length: n }, (_, i) => {
      const ang = (2 * Math.PI * i) / n;
      const rx = Math.round((ox + Math.cos(ang) * raio) / gs) * gs;
      const ry = Math.round((oy + Math.sin(ang) * raio) / gs) * gs;
      return { x: rx, y: ry };
    });
  }

  // Padrão: "grade"
  const cols = Math.ceil(Math.sqrt(n));
  return Array.from({ length: n }, (_, i) => ({
    x: ox + (i % cols) * step,
    y: oy + Math.floor(i / cols) * step,
  }));
}

/**
 * Aguarda um clique do Mestre no canvas (mesmo fluxo do Baú de Tesouro).
 * Botão esquerdo confirma; botão direito ou ESC cancela (retorna null).
 */
export function aguardarCliqueNoMapa(scene, mensagem = "Clique no mapa para posicionar (ESC ou botão direito cancela).") {
  return new Promise((resolve) => {
    const view = globalThis.canvas?.app?.view;
    const stage = globalThis.canvas?.stage;
    if (!scene || !view || !stage) return resolve(null);

    const gridSize = scene.grid?.size || 100;
    const prevCursor = view.style.cursor;
    view.style.cursor = "crosshair";
    globalThis.ui?.notifications?.info?.(mensagem);

    const limpar = () => {
      view.style.cursor = prevCursor || "";
      view.removeEventListener("pointerdown", onClick, true);
      window.removeEventListener("keydown", onKey, true);
    };

    const onClick = (ev) => {
      if (ev.button === 2) {
        ev.preventDefault();
        ev.stopPropagation();
        limpar();
        globalThis.ui?.notifications?.info?.("Posicionamento cancelado.");
        return resolve(null);
      }
      if (ev.button !== 0) return;
      ev.preventDefault();
      ev.stopPropagation();
      const rect = view.getBoundingClientRect();
      const local = stage.toLocal({ x: ev.clientX - rect.left, y: ev.clientY - rect.top });
      const snapped = globalThis.canvas?.grid?.getTopLeftPoint?.(local) || {
        x: Math.floor(local.x / gridSize) * gridSize,
        y: Math.floor(local.y / gridSize) * gridSize,
      };
      limpar();
      resolve({ x: Math.round(snapped.x), y: Math.round(snapped.y) });
    };

    const onKey = (ev) => {
      if (ev.key === "Escape") {
        limpar();
        globalThis.ui?.notifications?.info?.("Posicionamento cancelado.");
        resolve(null);
      }
    };

    view.addEventListener("pointerdown", onClick, true);
    window.addEventListener("keydown", onKey, true);
  });
}

/**
 * Lista todas as pastas de Atores do Mundo com a contagem de atores (diretos e com subpastas).
 */
export function listarPastasDeAtores() {
  const folders = globalThis.game?.folders;
  if (!folders) return [];
  const lista = [];
  for (const f of folders) {
    if (f.type !== "Actor") continue;
    const diretos = (f.contents || []).length;
    const total = coletarAtoresDaPasta(f.id, { incluirSubpastas: true }).length;
    lista.push({
      id: f.id,
      name: f.name,
      color: f.color || "",
      diretos,
      total,
    });
  }
  return lista.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/**
 * Coleta todos os Atores de uma pasta (opcionalmente incluindo subpastas recursivamente).
 */
export function coletarAtoresDaPasta(folderId, { incluirSubpastas = true } = {}) {
  const folder = globalThis.game?.folders?.get?.(folderId);
  if (!folder || folder.type !== "Actor") return [];

  const atores = [];
  const visitadas = new Set();

  const coletar = (f) => {
    if (!f || visitadas.has(f.id)) return;
    visitadas.add(f.id);
    const conteudos = Array.isArray(f.contents) ? f.contents : [];
    for (const a of conteudos) {
      if (a) atores.push(a);
    }
    if (incluirSubpastas) {
      const subs = globalThis.game?.folders?.filter?.((sf) => sf.type === "Actor" && sf.folder?.id === f.id) || [];
      for (const sf of subs) coletar(sf);
    }
  };

  coletar(folder);
  return atores.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pt-BR"));
}

/**
 * Cria todos os tokens de uma Pasta de Atores na cena ativa.
 */
export async function posicionarTokensDaPastaNoMapa(
  folderId,
  {
    scene = null,
    formacao = "grade",
    espacamento = 1,
    incluirSubpastas = true,
    ocultarTokens = false,
    origem = null,
    escolherPosicaoNoMapa = true,
  } = {}
) {
  const cena = scene || globalThis.canvas?.scene;
  if (!cena) {
    globalThis.ui?.notifications?.warn?.("Nenhuma cena ativa para posicionar os tokens.");
    return [];
  }

  const folder = globalThis.game?.folders?.get?.(folderId);
  const atores = coletarAtoresDaPasta(folderId, { incluirSubpastas });
  if (!atores.length) {
    globalThis.ui?.notifications?.warn?.(`A pasta "${folder?.name || folderId}" não possui atores.`);
    return [];
  }

  let ponto = origem;
  if (!ponto && escolherPosicaoNoMapa) {
    ponto = await aguardarCliqueNoMapa(
      cena,
      `Clique no mapa para posicionar ${atores.length} token(s) da pasta "${folder?.name}" (ESC ou botão direito cancela).`
    );
    if (!ponto) return [];
  }
  if (!ponto) {
    ponto = {
      x: Math.round((cena.width || 2000) / 2),
      y: Math.round((cena.height || 1500) / 2),
    };
  }

  const gridSize = Number(cena.grid?.size || 100);
  const posicoes = calcularPosicoesFormacao(atores.length, ponto, gridSize, formacao, espacamento);

  const payloads = [];
  for (let i = 0; i < atores.length; i++) {
    const actor = atores[i];
    const pos = posicoes[i];
    let td;
    if (typeof actor.getTokenDocument === "function") {
      const doc = await actor.getTokenDocument({ x: pos.x, y: pos.y, hidden: Boolean(ocultarTokens) });
      td = doc?.toObject ? doc.toObject() : doc;
    } else {
      td = {
        name: actor.name,
        actorId: actor.id,
        x: pos.x,
        y: pos.y,
        hidden: Boolean(ocultarTokens),
      };
    }
    payloads.push(td);
  }

  const criados = await cena.createEmbeddedDocuments("Token", payloads);
  globalThis.ui?.notifications?.info?.(
    `ParasitaAleatório: ${criados.length} token(s) da pasta "${folder?.name || ""}" posicionado(s) no mapa (${formacao})!`
  );
  return criados;
}

/**
 * Monta payload de Region ou AmbientLight posicionado exatamente no ponto (x, y) clicado.
 * Função pura para testes unitários.
 */
export function montarPayloadEfeitoNoPonto(presetId, ponto, scene = null, tamanhoQuadrados = 4) {
  const preset = PRESETS_EFEITOS_MAPA_DROP.find((p) => p.id === presetId) || PRESETS_EFEITOS_MAPA_DROP[0];
  const grid = Math.max(20, Number(scene?.grid?.size || 100));
  const ladoQ = Math.max(1, Number(tamanhoQuadrados || 4));
  const px = Math.round(Number(ponto?.x || 0));
  const py = Math.round(Number(ponto?.y || 0));

  if (preset.tipo === "light") {
    return {
      documentName: "AmbientLight",
      payload: {
        x: px + Math.round(grid / 2),
        y: py + Math.round(grid / 2),
        config: {
          bright: preset.bright ?? 9,
          dim: preset.dim ?? 18,
          luminosity: preset.luminosity ?? 0.5,
          color: preset.color || "#f59e0b",
          alpha: 0.35,
          animation: preset.luminosity < 0 ? { type: "pulse", speed: 3, intensity: 3 } : { type: "torch", speed: 4, intensity: 4 },
        },
        flags: {
          [MODULE_ID]: { efeitoMapaPresetId: preset.id },
        },
      },
      preset,
    };
  }

  // Region (Scene Region v14)
  const ehPresetCore = PRESETS_SCENE_REGIONS_T20.some((p) => p.id === preset.id);
  const base = ehPresetCore
    ? montarPayloadSceneRegionT20(preset.id, scene)
    : {
        name: preset.nome,
        color: preset.color || "#d97706",
        shapes: [],
        behaviors: [
          {
            name: `Alerta T20 — ${preset.nome}`,
            type: "executeScript",
            system: {
              events: ["tokenEnter"],
              source: preset.ocultoParaJogadores
                ? `await ChatMessage.create({ whisper: ChatMessage.getWhisperRecipients("GM"), content: '<div class="parasita-chat-card"><strong>⚠️ ${preset.nome}</strong><br>' + event.data.token.name + ' ativou/entrou na área: ${preset.descricao}</div>' });`
                : `await ChatMessage.create({ content: '<div class="parasita-chat-card"><strong>${preset.nome}</strong><br>' + event.data.token.name + ' entrou na região: ${preset.descricao}</div>' });`,
            },
          },
        ],
        flags: {
          [MODULE_ID]: {
            regionPresetId: preset.id,
            condicaoSugerida: preset.condicao || null,
          },
        },
      };

  const ladoPx = ladoQ * grid;
  const rx = Math.max(0, px - Math.floor(ladoQ / 2) * grid);
  const ry = Math.max(0, py - Math.floor(ladoQ / 2) * grid);
  base.shapes = [
    {
      type: "rectangle",
      x: rx,
      y: ry,
      width: ladoPx,
      height: ladoPx,
    },
  ];
  if (preset.ocultoParaJogadores) {
    base.visibility = 0; // Visível apenas ao Mestre
  }

  return {
    documentName: "Region",
    payload: base,
    preset,
  };
}

/**
 * Permite ao Mestre clicar no mapa para posicionar diretamente um Efeito de Mapa / Região / Luz.
 */
export async function posicionarEfeitoDeMapaNoClique(
  presetId,
  { scene = null, tamanhoQuadrados = 4, origem = null, escolherPosicaoNoMapa = true } = {}
) {
  const cena = scene || globalThis.canvas?.scene;
  if (!cena) {
    globalThis.ui?.notifications?.warn?.("Nenhuma cena ativa para posicionar o efeito.");
    return null;
  }

  const preset = PRESETS_EFEITOS_MAPA_DROP.find((p) => p.id === presetId) || PRESETS_EFEITOS_MAPA_DROP[0];
  let ponto = origem;
  if (!ponto && escolherPosicaoNoMapa) {
    ponto = await aguardarCliqueNoMapa(
      cena,
      `Clique no mapa onde deseja posicionar "${preset.nome}" (ESC ou botão direito cancela).`
    );
    if (!ponto) return null;
  }
  if (!ponto) {
    ponto = {
      x: Math.round((cena.width || 2000) / 2),
      y: Math.round((cena.height || 1500) / 2),
    };
  }

  const { documentName, payload } = montarPayloadEfeitoNoPonto(presetId, ponto, cena, tamanhoQuadrados);
  try {
    const criados = await cena.createEmbeddedDocuments(documentName, [payload]);
    globalThis.ui?.notifications?.info?.(
      `ParasitaAleatório: "${preset.nome}" posicionado no mapa em "${cena.name}"!`
    );
    return criados?.[0] || null;
  } catch (err) {
    console.error("ParasitaAleatório: erro ao posicionar efeito de mapa:", err);
    globalThis.ui?.notifications?.error?.(`Falha ao posicionar "${preset.nome}": ${err.message}`);
    return null;
  }
}

/**
 * Hook nativo do Foundry: permite arrastar uma Pasta de Atores diretamente da barra lateral
 * para cima do mapa (canvas) e soltar todos os tokens em grade no ponto exato do drop!
 */
export function registrarHookDropPastaNoMapa(estaAtivoFn) {
  if (typeof globalThis.Hooks === "undefined") return;
  Hooks.on("dropCanvasData", (canvasRef, data) => {
    if (estaAtivoFn && !estaAtivoFn()) return;
    if (!globalThis.game?.user?.isGM) return;
    if (!data || data.type !== "Folder") return;

    let folder = null;
    if (data.uuid && typeof globalThis.fromUuidSync === "function") {
      folder = globalThis.fromUuidSync(data.uuid);
    }
    if (!folder && data.id) {
      folder = globalThis.game?.folders?.get?.(data.id);
    }
    if (!folder || folder.type !== "Actor") return;

    const cena = canvasRef?.scene || globalThis.canvas?.scene;
    if (!cena) return;

    const gridSize = Number(cena.grid?.size || 100);
    const snapped = canvasRef?.grid?.getTopLeftPoint?.({ x: data.x, y: data.y }) || {
      x: Math.floor((data.x || 0) / gridSize) * gridSize,
      y: Math.floor((data.y || 0) / gridSize) * gridSize,
    };

    posicionarTokensDaPastaNoMapa(folder.id, {
      scene: cena,
      formacao: "grade",
      espacamento: 1,
      incluirSubpastas: true,
      ocultarTokens: false,
      origem: { x: Math.round(snapped.x), y: Math.round(snapped.y) },
      escolherPosicaoNoMapa: false,
    });

    // Impede o Foundry de exibir aviso de drop não suportado para Pasta
    return false;
  });
}
