/**
 * Inspetor permanente (somente-leitura) da raiz de um Mundo do Foundry VTT (ex.: `teste`).
 *
 * Verifica atores/itens importados na raiz antes da exportação para compêndios:
 *  - atores fantasmas (nome <= 2 chars, `"e"`, `"ND ..."`);
 *  - vazamentos de template (`abissal` fora de criaturas abissais);
 *  - tesouros truncados (parêntese aberto sem fechamento);
 *  - repetição indevida de tokens oficiais (`Tokens/`);
 *  - comparação opcional contra `foundrymodule/foundry_*.json` (`--comparar-foundry`).
 *
 * Uso:
 *   node .\qa_assets\auditar_mundo.mjs --mundo teste
 *   node .\qa_assets\auditar_mundo.mjs --mundo teste --comparar-foundry
 */

import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const require = createRequire(path.join(PROJECT_ROOT, "package.json"));
const { ClassicLevel } = require("classic-level");

export function resolverPastaMundoFoundry(nomeMundo = "teste", cliWorldsDir = null) {
  const bases = [
    cliWorldsDir,
    process.env.FOUNDRY_WORLDS_DIR,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "FoundryVTT", "Data", "worlds") : null,
    path.join(os.homedir(), ".local", "share", "FoundryVTT", "Data", "worlds"),
  ].filter(Boolean);
  for (const base of bases) {
    const cand = path.join(base, nomeMundo, "data");
    if (fs.existsSync(cand)) return cand;
  }
  return null;
}

function norm(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

const REGEX_CRIATURA_ABISSAL_LEGITIMA =
  /\b(abissal|abissais|demonio|demonios|demoniaco|demoniaca|diabo|diabos|diabolico|diabolica|diabrete|infernal|infernais|inferno|sucubo|incubo|aucharai|bhargaal|carvarel|rhayrivel|jhumariel|margharon|carniceiro acorrentado|cao do inferno|submundo|abismo)\b/;

/**
 * Detecta vazamento real do template `Aucharai` / `abissal` em um ator do Foundry.
 *
 * Regras:
 * - `prototypeToken.name === "aucharai"` em ator cujo nome não é `Aucharai` é sempre vazamento.
 * - `raca` contendo `"abissal"` ou `system.tracos.idiomas` contendo `"abissal"` é legítimo em
 *   criaturas do tipo Espírito (`esp`) ou em criaturas com contexto demoníaco/abissal/infernal
 *   (nome, pasta ou descrição/biografia do statblock); fora disso (inclusive Lefeu/Tormenta,
 *   que em T20 não falam Abissal), dispara vazamento.
 *
 * @param {Record<string, any>} actor - Documento de ator do Foundry.
 * @param {string} [folderPath=""] - Caminho de pasta do ator no mundo.
 * @returns {{ name: string, folder: string, tipo: string, raca: string, motivos: string[] } | null}
 */
export function detectarVazamentoAbissal(actor, folderPath = "") {
  if (!actor || typeof actor !== "object") return null;

  const nome = String(actor.name || "");
  const nomeNorm = norm(nome);
  const tipo = norm(actor.system?.detalhes?.tipo || "");
  const raca = String(actor.system?.detalhes?.raca || "");
  const racaNorm = norm(raca);
  const protoNameNorm = norm(actor.prototypeToken?.name || "");

  const idiomasRaw = actor.system?.tracos?.idiomas;
  const idiomasLista = Array.isArray(idiomasRaw?.value) ? idiomasRaw.value : [];
  const idiomasCustom = String(idiomasRaw?.custom || "");
  const idiomaAbissal =
    idiomasLista.some((id) => norm(id).includes("abissal")) || norm(idiomasCustom).includes("abissal");
  const racaAbissal = racaNorm.includes("abissal");

  /** @type {string[]} */
  const motivos = [];

  if (protoNameNorm === "aucharai" && nomeNorm !== "aucharai") {
    motivos.push("prototypeToken.name='aucharai'");
  }

  if (racaAbissal || idiomaAbissal) {
    const ehEspirito = tipo === "esp" || tipo.startsWith("espirito");
    const bioHtml = String(
      actor.system?.detalhes?.biografia?.value || actor.system?.detalhes?.descricao?.value || ""
    ).replace(/<[^>]+>/g, " ");
    const contextoNorm = norm(`${nome} ${folderPath} ${bioHtml}`);
    const ehCriaturaAbissalLegitima = ehEspirito || REGEX_CRIATURA_ABISSAL_LEGITIMA.test(contextoNorm);

    if (!ehCriaturaAbissalLegitima) {
      if (racaAbissal) motivos.push(`raca='${raca}' (tipo='${tipo || "?"}')`);
      if (idiomaAbissal) motivos.push(`idiomas contém 'abissal' (tipo='${tipo || "?"}')`);
    }
  }

  if (!motivos.length) return null;
  return { name: nome, folder: folderPath, tipo, raca, motivos };
}

async function lerColecaoReadOnly(srcDir, prefix, tmpBase) {
  if (!fs.existsSync(srcDir)) return [];
  const dst = path.join(tmpBase, `${path.basename(srcDir)}_${Math.random().toString(36).slice(2, 7)}`);
  await fsp.cp(srcDir, dst, { recursive: true, filter: (s) => path.basename(s) !== "LOCK" });
  const db = new ClassicLevel(dst, { valueEncoding: "json", createIfMissing: false });
  const docs = [];
  try {
    for await (const [k, v] of db.iterator()) {
      if (!prefix || k.startsWith(prefix)) docs.push({ _key: k, ...v });
    }
  } finally {
    await db.close();
  }
  return docs;
}

function parseArgs(argv) {
  const args = { mundo: "teste", worldsDir: null, compararFoundry: false, jsonOut: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--mundo" && argv[i + 1]) args.mundo = argv[++i];
    else if (argv[i] === "--worlds-dir" && argv[i + 1]) args.worldsDir = argv[++i];
    else if (argv[i] === "--comparar-foundry") args.compararFoundry = true;
    else if (argv[i] === "--json" && argv[i + 1]) args.jsonOut = argv[++i];
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const worldDataDir = resolverPastaMundoFoundry(args.mundo, args.worldsDir);
  if (!worldDataDir) {
    console.error(`[ERRO] Mundo '${args.mundo}' não encontrado. Use --worlds-dir ou FOUNDRY_WORLDS_DIR.`);
    process.exit(1);
  }

  const tmpBase = await fsp.mkdtemp(path.join(os.tmpdir(), "t20_audit_world_"));
  try {
    const actors = await lerColecaoReadOnly(path.join(worldDataDir, "actors"), "!actors!", tmpBase);
    const items = await lerColecaoReadOnly(path.join(worldDataDir, "items"), "!items!", tmpBase);
    const folders = await lerColecaoReadOnly(path.join(worldDataDir, "folders"), "!folders!", tmpBase);

    const folderMap = new Map(folders.map((f) => [f._id, f]));
    const getFolderPath = (fid) => {
      const parts = [];
      let cur = fid;
      const seen = new Set();
      while (cur && folderMap.has(cur) && !seen.has(cur)) {
        seen.add(cur);
        const f = folderMap.get(cur);
        parts.unshift(f.name);
        cur = f.folder;
      }
      return parts.join(" / ");
    };

    const novosFoundry = new Map();
    if (args.compararFoundry) {
      const fdir = path.join(PROJECT_ROOT, "foundrymodule");
      if (fs.existsSync(fdir)) {
        for (const fn of fs.readdirSync(fdir)) {
          if (!fn.startsWith("foundry_") || !fn.endsWith(".json")) continue;
          try {
            const arr = JSON.parse(fs.readFileSync(path.join(fdir, fn), "utf8"));
            if (Array.isArray(arr)) {
              for (const d of arr) {
                if (d?.name) novosFoundry.set(norm(d.name), { arquivo: fn, doc: d });
              }
            }
          } catch {
            // ignora JSON inválido
          }
        }
      }
    }

    const imgCount = new Map();
    const fantasmas = [];
    const abissalLeaks = [];
    const tesourosTruncados = [];
    const diffs = [];

    for (const a of actors) {
      const fpath = getFolderPath(a.folder);
      const img = a.img || "";
      imgCount.set(img, (imgCount.get(img) || 0) + 1);
      const tesouro = a.system?.detalhes?.tesouro || "";
      const raca = a.system?.detalhes?.raca || "";
      const n = norm(a.name);

      if (String(a.name || "").trim().length <= 2 || n === "e" || /^nd\s/i.test(String(a.name || ""))) {
        fantasmas.push({ name: a.name, folder: fpath });
      }
      const vazamentoAbissal = detectarVazamentoAbissal(a, fpath);
      if (vazamentoAbissal) {
        abissalLeaks.push(vazamentoAbissal);
      }
      if (tesouro.includes("(") && !tesouro.includes(")")) {
        tesourosTruncados.push({ name: a.name, folder: fpath, tesouro });
      }
      if (args.compararFoundry && novosFoundry.has(n)) {
        const { arquivo, doc } = novosFoundry.get(n);
        const mudancas = [];
        if (img !== (doc.img || "")) mudancas.push(`img diferente (${path.basename(decodeURIComponent(img))} -> ${path.basename(decodeURIComponent(doc.img || ""))})`);
        if (tesouro !== (doc.system?.detalhes?.tesouro || "")) mudancas.push("tesouro diferente");
        if (mudancas.length) diffs.push({ arquivo, name: a.name, folder: fpath, mudancas });
      }
    }

    const tokensRepetidos = [];
    for (const [img, cnt] of imgCount.entries()) {
      if (cnt > 1 && img.includes("Tokens/")) {
        const who = actors.filter((a) => a.img === img).map((a) => a.name);
        tokensRepetidos.push({ img: path.basename(decodeURIComponent(img)), count: cnt, actors: who });
      }
    }

    const report = {
      mundo: args.mundo,
      totalActors: actors.length,
      totalItems: items.length,
      fantasmas,
      abissalLeaks,
      tesourosTruncados,
      tokensRepetidos,
      diffsCount: diffs.length,
      diffsSample: diffs.slice(0, 25),
    };

    if (args.jsonOut) {
      await fsp.writeFile(args.jsonOut, JSON.stringify(report, null, 2), "utf8");
    }

    console.log(`=== AUDITORIA DA RAIZ DO MUNDO '${args.mundo}' ===`);
    console.log(`Atores: ${actors.length} | Itens: ${items.length}`);
    console.log(`Fantasmas: ${fantasmas.length} | Vazamentos 'abissal': ${abissalLeaks.length} | Tesouros truncados: ${tesourosTruncados.length} | Tokens oficiais repetidos: ${tokensRepetidos.length}`);
    if (args.compararFoundry) {
      console.log(`Divergências contra foundrymodule/: ${diffs.length}`);
    }
    for (const f of fantasmas) console.log(`  [FANTASMA] '${f.name}' em '${f.folder}'`);
    for (const l of abissalLeaks.slice(0, 10)) console.log(`  [VAZAMENTO ABISSAL] ${l.name} (${l.motivos.join("; ")})`);
    for (const t of tesourosTruncados.slice(0, 10)) console.log(`  [TESOURO TRUNCADO] ${t.name}: ${t.tesouro}`);
    for (const r of tokensRepetidos.slice(0, 10)) console.log(`  [TOKEN REPETIDO ${r.count}x] ${r.img} -> ${r.actors.join(", ")}`);
  } finally {
    await fsp.rm(tmpBase, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("[ERRO]", err.message || err);
    process.exit(1);
  });
}
