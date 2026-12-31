/**
 * ParasitaAleatório — Importador de Fichas do Fichas de Nimb (`fichas-nimb-tools.mjs`)
 *
 * Focado exclusivamente na importação de `.json` exportado de `fichasdenimb.com.br`.
 * As funções genéricas de Auditoria e Ficha Simplificada/PDF vivem em `ficha-auditoria.mjs`
 * (reexportadas aqui apenas por retrocompatibilidade).
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { abrirDialogoParasita } from "./ui-helpers.mjs";
import {
  abrirFichaSimplificadaT20,
  gerarLogAuditoriaFichaT20,
  gerarStatblockSimplificadoHTML,
} from "./ficha-auditoria.mjs";

export { abrirFichaSimplificadaT20, gerarLogAuditoriaFichaT20, gerarStatblockSimplificadoHTML };

const MAPA_ATRIBUTOS_NIMB = {
  Força: "for",
  Forca: "for",
  for: "for",
  Destreza: "des",
  des: "des",
  Constituição: "con",
  Constituicao: "con",
  con: "con",
  Inteligência: "int",
  Inteligencia: "int",
  int: "int",
  Sabedoria: "sab",
  sab: "sab",
  Carisma: "car",
  car: "car",
};

/**
 * Converte um JSON exportado do Fichas de Nimb (`fichasdenimb.com.br`) em objeto de Actor `tormenta20` v1.6.7.
 */
export function importarFichaNimbParaDadosAtor(jsonBruto) {
  const src = typeof jsonBruto === "string" ? JSON.parse(jsonBruto) : jsonBruto;
  if (!src || typeof src !== "object") {
    throw new Error("JSON do Fichas de Nimb inválido ou vazio.");
  }

  if (src.system?.atributos && src.name) {
    const copia = JSON.parse(JSON.stringify(src));
    copia.type = copia.type || "character";
    copia.flags = {
      ...(copia.flags || {}),
      ...(copia.type === "character"
        ? {
            core: {
              ...(copia.flags?.core || {}),
              sheetClass: `${MODULE_ID}.ParasitaActorSheet`,
            },
          }
        : {}),
      [MODULE_ID]: {
        ...(copia.flags?.[MODULE_ID] || {}),
        importadoDe: "fichas-de-nimb",
        importadoEm: new Date().toISOString(),
      },
    };
    return copia;
  }

  const nome = String(src.nome || src.name || "Personagem Importado").trim();
  const nivel = Math.max(1, Number(src.nivel ?? src.level ?? 1));
  const atributos = { for: { value: 0 }, des: { value: 0 }, con: { value: 0 }, int: { value: 0 }, sab: { value: 0 }, car: { value: 0 } };

  const rawAtrs = src.atributos || src.attributes || {};
  for (const [k, v] of Object.entries(rawAtrs)) {
    const sigla = MAPA_ATRIBUTOS_NIMB[k] || MAPA_ATRIBUTOS_NIMB[String(k).toLowerCase()];
    if (!sigla) continue;
    const val = typeof v === "object" ? Number(v?.mod ?? v?.value?.total ?? v?.value ?? 0) : Number(v ?? 0);
    atributos[sigla] = { value: Number.isFinite(val) ? val : 0 };
  }

  const pvMax = Number(src.pv ?? src.maxPv ?? 12);
  const pmMax = Number(src.pm ?? src.maxPm ?? 3);
  const itens = [];

  if (src.classe?.name || typeof src.classe === "string") {
    itens.push({
      name: typeof src.classe === "string" ? src.classe : src.classe.name,
      type: "classe",
      system: { niveis: nivel },
    });
  }

  for (const p of Array.isArray(src.powers || src.poderes) ? (src.powers || src.poderes) : []) {
    const pNome = typeof p === "string" ? p : (p?.name || p?.nome);
    if (!pNome) continue;
    itens.push({
      name: pNome,
      type: "poder",
      system: {
        tipo: "geral",
        description: { value: `<p>${escapeHtml(p?.text || p?.descricao || "")}</p>` },
      },
    });
  }

  for (const m of Array.isArray(src.spells || src.magias) ? (src.spells || src.magias) : []) {
    const mNome = typeof m === "string" ? m : (m?.nome || m?.name);
    if (!mNome) continue;
    itens.push({
      name: mNome,
      type: "magia",
      system: {
        circulo: Number(m?.spellCircle ?? m?.circulo ?? 1),
        description: { value: `<p>${escapeHtml(m?.description || m?.descricao || "")}</p>` },
      },
    });
  }

  return {
    name: nome,
    type: "character",
    img: src.imageUrl || src.img || "icons/svg/mystery-man.svg",
    system: {
      atributos,
      attributes: {
        nivel: { value: nivel },
        pv: { value: pvMax, max: pvMax, min: 0, temp: 0 },
        pm: { value: pmMax, max: pmMax, min: 0, temp: 0 },
        defesa: { base: Number(src.defesa ?? 10) },
      },
      detalhes: {
        raca: typeof src.raca === "string" ? src.raca : (src.raca?.name || ""),
        origem: typeof src.origin === "string" ? src.origin : (src.origin?.name || ""),
        divindade: typeof src.devoto === "string" ? src.devoto : (src.devoto?.divindade?.name || ""),
      },
    },
    items: itens,
    flags: {
      core: {
        sheetClass: `${MODULE_ID}.ParasitaActorSheet`,
      },
      [MODULE_ID]: {
        importadoDe: "fichas-de-nimb",
        importadoEm: new Date().toISOString(),
      },
    },
  };
}

/** Abre um diálogo padronizado para colar/carregar um JSON do Fichas de Nimb e criar o Ator direto no Foundry. */
export async function abrirImportadorFichasDeNimb() {
  if (!globalThis.foundry?.applications?.api?.DialogV2?.prompt) return null;
  return abrirDialogoParasita({
    tipo: "prompt",
    classes: ["parasita-nimb-dialog"],
    title: "Importar Ficha do Fichas de Nimb (.json)",
    width: 600,
    content: `<p>Cole abaixo o conteúdo do arquivo <code>.json</code> exportado de <strong>fichasdenimb.com.br</strong>:</p><textarea name="jsonNimb" rows="10" style="width:100%;font-family:monospace;"></textarea>`,
    rejectClose: false,
    ok: {
      label: "Criar Ficha no Foundry",
      callback: async (_ev, button) => {
        const raw = button.form?.querySelector?.('[name="jsonNimb"]')?.value || "";
        const dados = importarFichaNimbParaDadosAtor(raw);
        const actor = await globalThis.Actor?.create?.(dados);
        if (actor) {
          globalThis.ui?.notifications?.info?.(`Ficha '${actor.name}' importada do Fichas de Nimb!`);
          actor.sheet?.render?.(true);
        }
      },
    },
  });
}
