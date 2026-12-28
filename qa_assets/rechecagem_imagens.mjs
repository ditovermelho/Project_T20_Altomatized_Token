#!/usr/bin/env node
/**
 * Auditor Permanente — Rechecagem Completa de Imagens (Compêndios + Mundo Foundry)
 *
 * Compara todas as referências `modules/<modulo>/img/...` nos LevelDBs dos compêndios
 * e de um mundo Foundry contra os arquivos reais em disco, separando:
 *   - Referências válidas
 *   - Referências .png/.jpg cujo .webp correspondente já existe (aguardando migração)
 *   - Referências REALMENTE quebradas (com dono/pack)
 *
 * Uso:
 *   node qa_assets/rechecagem_imagens.mjs
 *   node qa_assets/rechecagem_imagens.mjs --world teste --modulo t20-extras
 */
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dir = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.resolve(__dir, "..", "package.json"));
const { ClassicLevel } = require("classic-level");

function parseArgs(argv) {
  const args = { foundryData: "", world: "teste", modulo: "t20-extras" };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--foundry-data" && argv[i + 1]) args.foundryData = argv[++i];
    else if (argv[i] === "--world" && argv[i + 1]) args.world = argv[++i];
    else if (argv[i] === "--modulo" && argv[i + 1]) args.modulo = argv[++i];
  }
  if (!args.foundryData) {
    const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    args.foundryData = path.join(localApp, "FoundryVTT", "Data");
  }
  return args;
}

async function walk(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const ent of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...(await walk(full)));
    else out.push(full);
  }
  return out;
}

function normRef(raw, modulo) {
  if (!raw || typeof raw !== "string") return null;
  const rx = new RegExp(`modules/${modulo}/img/(.+)$`, "i");
  const m = raw.match(rx);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]).replace(/\\/g, "/");
  } catch {
    return m[1].replace(/\\/g, "/");
  }
}

function extractRefs(obj, outSet, modulo) {
  if (!obj || typeof obj !== "object") return;
  if (Array.isArray(obj)) {
    for (const x of obj) extractRefs(x, outSet, modulo);
    return;
  }
  const prefix = `modules/${modulo}/img/`;
  const rxAll = new RegExp(`modules/${modulo}/img/([^"'<>)\\s\\\\]+)`, "gi");
  for (const v of Object.values(obj)) {
    if (typeof v === "string") {
      const r = normRef(v, modulo);
      if (r) outSet.add(r);
      if (v.includes(prefix)) {
        for (const mm of v.matchAll(rxAll)) {
          const r2 = normRef(prefix + mm[1], modulo);
          if (r2) outSet.add(r2);
        }
      }
    } else if (v && typeof v === "object") {
      extractRefs(v, outSet, modulo);
    }
  }
}

async function scanLevelDir(srcDir, label, tmpRoot, refOwners, modulo) {
  if (!existsSync(srcDir)) return 0;
  const dst = path.join(tmpRoot, label.replace(/[^a-z0-9_-]/gi, "_"));
  await fs.cp(srcDir, dst, { recursive: true, filter: (p) => path.basename(p) !== "LOCK" });
  const db = new ClassicLevel(dst, { valueEncoding: "json" });
  let count = 0;
  try {
    for await (const [k, v] of db.iterator()) {
      if (!v || typeof v !== "object") continue;
      if (!/^!(items|actors|journal|scenes|effects|tables)!/.test(k)) continue;
      count++;
      const s = new Set();
      extractRefs(v, s, modulo);
      for (const r of s) {
        if (!refOwners.has(r)) refOwners.set(r, []);
        refOwners.get(r).push(`${label} :: ${v.name || k}`);
      }
    }
  } finally {
    await db.close();
    await fs.rm(dst, { recursive: true, force: true });
  }
  return count;
}

const args = parseArgs(process.argv.slice(2));
const modDir = path.join(args.foundryData, "modules", args.modulo);
const imgDir = path.join(modDir, "img");
const worldDataDir = path.join(args.foundryData, "worlds", args.world, "data");

if (!existsSync(imgDir)) {
  console.error(`[ERRO] Pasta de imagens não encontrada: ${imgDir}`);
  process.exit(1);
}

const diskFiles = await walk(imgDir);
const diskLower = new Set(diskFiles.map((f) => path.relative(imgDir, f).replace(/\\/g, "/").toLowerCase()));
const diskStemsWebp = new Set(
  diskFiles
    .filter((f) => f.toLowerCase().endsWith(".webp"))
    .map((f) => path.relative(imgDir, f).replace(/\\/g, "/").replace(/\.webp$/i, "").toLowerCase())
);

const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "t20_recheck_"));
const packOwners = new Map();
const worldOwners = new Map();

try {
  const packsDir = path.join(modDir, "packs");
  if (existsSync(packsDir)) {
    for (const ent of await fs.readdir(packsDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      await scanLevelDir(path.join(packsDir, ent.name), `pack:${ent.name}`, tmpRoot, packOwners, args.modulo);
    }
  }
  if (existsSync(worldDataDir)) {
    for (const col of ["actors", "items", "scenes", "journal"]) {
      await scanLevelDir(path.join(worldDataDir, col), `world:${col}`, tmpRoot, worldOwners, args.modulo);
    }
  }
} finally {
  await fs.rm(tmpRoot, { recursive: true, force: true });
}

function classificarQuebradas(ownersMap, titulo) {
  const aguardandoMacro = [];
  const realmenteQuebradas = [];
  for (const [ref, docs] of ownersMap.entries()) {
    const low = ref.toLowerCase();
    if (diskLower.has(low)) continue;
    const stem = low.replace(/\.(png|jpg|jpeg)$/i, "");
    if (/\.(png|jpg|jpeg)$/i.test(low) && diskStemsWebp.has(stem)) {
      aguardandoMacro.push({ ref, docsCount: docs.length });
    } else {
      realmenteQuebradas.push({ ref, docs: docs.slice(0, 5), totalDocs: docs.length });
    }
  }
  console.log(`\n=== ${titulo} ===`);
  console.log(`Referências únicas encontradas: ${ownersMap.size}`);
  console.log(`Aguardando migração WebP (.png/.jpg -> .webp já existe): ${aguardandoMacro.length}`);
  console.log(`REALMENTE QUEBRADAS: ${realmenteQuebradas.length}`);
  for (const q of realmenteQuebradas) {
    console.log(`  [QUEBRADA] ${q.ref} -> ${q.docs.join(" | ")}${q.totalDocs > 5 ? ` (+${q.totalDocs - 5})` : ""}`);
  }
  return realmenteQuebradas.length;
}

const q1 = classificarQuebradas(packOwners, `COMPÊNDIOS (${args.modulo}/packs)`);
const q2 = classificarQuebradas(worldOwners, `MUNDO (${args.world})`);
process.exit(q1 + q2 > 0 ? 2 : 0);
