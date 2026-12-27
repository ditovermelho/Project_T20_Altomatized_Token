/**
 * Auditor permanente de imagens do módulo `t20-extras` (somente-leitura).
 *
 * Cruza todos os compêndios (`packs/*`) contra `img/` (`Tokens/`, `Icones/`,
 * `Extraidas dos Livros/`, `Simbolos deuses/`) e reporta:
 *  - imagens em uso vs não utilizadas (órfãs) por pasta;
 *  - referências quebradas (apontam para arquivo inexistente no disco);
 *  - tokens/imagens repetidos em múltiplos atores de `ameacas-extras`.
 *
 * Uso:
 *   node .\qa_assets\auditar_imagens_modulo.mjs
 *   node .\qa_assets\auditar_imagens_modulo.mjs --json .\relatorio_imagens.json
 */

import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const require = createRequire(path.join(PROJECT_ROOT, "package.json"));
const { ClassicLevel } = require("classic-level");

export function resolverPastaModuloT20(cliModulo = null) {
  const candidatos = [
    cliModulo,
    process.env.T20_EXTRAS_DIR,
    process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "FoundryVTT", "Data", "modules", "t20-extras")
      : null,
    path.join(os.homedir(), ".local", "share", "FoundryVTT", "Data", "modules", "t20-extras"),
  ].filter(Boolean);
  for (const c of candidatos) {
    if (existsSync(c)) return path.resolve(c);
  }
  return null;
}

async function walkImages(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const ent of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...(await walkImages(full)));
    else if (/\.(webp|png|jpg|jpeg|svg|gif)$/i.test(ent.name)) out.push(full);
  }
  return out;
}

export function normalizarRefImagemModulo(raw) {
  if (!raw || typeof raw !== "string") return null;
  const m = raw.match(/modules\/t20-extras\/img\/(.+)$/i);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]).replace(/\\/g, "/");
  } catch {
    return m[1].replace(/\\/g, "/");
  }
}

function coletarReferencias(obj, set) {
  if (!obj || typeof obj !== "object") return;
  if (Array.isArray(obj)) {
    for (const x of obj) coletarReferencias(x, set);
    return;
  }
  for (const v of Object.values(obj)) {
    if (typeof v === "string") {
      const ref = normalizarRefImagemModulo(v);
      if (ref) set.add(ref);
      if (v.includes("modules/t20-extras/img/")) {
        for (const mm of v.matchAll(/modules\/t20-extras\/img\/([^"'<>\\]+?\.(?:webp|png|jpg|jpeg|svg|gif))/gi)) {
          const r = normalizarRefImagemModulo("modules/t20-extras/img/" + mm[1]);
          if (r) set.add(r);
        }
      }
    } else if (v && typeof v === "object") {
      coletarReferencias(v, set);
    }
  }
}

function parseArgs(argv) {
  const args = { modulo: null, jsonOut: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--modulo" && argv[i + 1]) args.modulo = argv[++i];
    else if (argv[i] === "--json" && argv[i + 1]) args.jsonOut = argv[++i];
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const modRoot = resolverPastaModuloT20(args.modulo);
  if (!modRoot) {
    console.error("[ERRO] Pasta do módulo t20-extras não encontrada. Use --modulo <caminho> ou T20_EXTRAS_DIR.");
    process.exit(1);
  }

  const packsDir = path.join(modRoot, "packs");
  const imgDir = path.join(modRoot, "img");
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "t20_audit_imgs_"));

  try {
    const usedRefs = new Set();
    const actorImgUsage = new Map();
    const packStats = {};

    for (const ent of await fs.readdir(packsDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const src = path.join(packsDir, ent.name);
      const dst = path.join(tmpRoot, ent.name);
      await fs.cp(src, dst, { recursive: true, filter: (p) => path.basename(p) !== "LOCK" });
      const db = new ClassicLevel(dst, { valueEncoding: "json" });
      let count = 0;
      try {
        for await (const [k, v] of db.iterator()) {
          if (!v || typeof v !== "object") continue;
          if (/^!(items|actors|journal|effects|tables)!/.test(k)) {
            count++;
            coletarReferencias(v, usedRefs);
            if (ent.name === "ameacas-extras" && k.startsWith("!actors!") && v.name) {
              const ref = normalizarRefImagemModulo(v.img);
              if (ref) {
                if (!actorImgUsage.has(ref)) actorImgUsage.set(ref, []);
                actorImgUsage.get(ref).push(v.name);
              }
            }
          }
        }
      } finally {
        await db.close();
        await fs.rm(dst, { recursive: true, force: true });
      }
      packStats[ent.name] = count;
    }

    // Também contabiliza imagens usadas pelo código do módulo (ex.: perfis de transformação, skins, landing page)
    // e lotes pendentes de importação em foundrymodule/*.json
    const extraDirs = [
      path.join(PROJECT_ROOT, "parasita_aleatorio", "scripts"),
      path.join(PROJECT_ROOT, "parasita_aleatorio", "data"),
      path.join(PROJECT_ROOT, "foundrymodule"),
    ];
    for (const dir of extraDirs) {
      if (!existsSync(dir)) continue;
      for (const ent of await fs.readdir(dir, { withFileTypes: true })) {
        if (!ent.isFile() || !/\.(mjs|js|json)$/i.test(ent.name)) continue;
        const txt = await fs.readFile(path.join(dir, ent.name), "utf8");
        for (const mm of txt.matchAll(/modules\/(?:t20-extras|\$\{MODULE_ID\})\/img\/([^"'`<>)\s\\]+)/gi)) {
          const r = normalizarRefImagemModulo("modules/t20-extras/img/" + mm[1]);
          if (r) usedRefs.add(r);
        }
      }
    }

    const diskFiles = await walkImages(imgDir);
    const usedLower = new Set([...usedRefs].map((x) => x.toLowerCase()));
    const byFolder = {};
    const unusedList = [];

    for (const f of diskFiles) {
      const rel = path.relative(imgDir, f).replace(/\\/g, "/");
      const top = rel.split("/")[0];
      if (!byFolder[top]) byFolder[top] = { total: 0, used: 0, unused: 0 };
      byFolder[top].total++;
      if (usedLower.has(rel.toLowerCase())) byFolder[top].used++;
      else {
        byFolder[top].unused++;
        unusedList.push(rel);
      }
    }

    const diskLower = new Set(diskFiles.map((f) => path.relative(imgDir, f).replace(/\\/g, "/").toLowerCase()));
    const brokenRefs = [...usedRefs].filter((r) => !diskLower.has(r.toLowerCase())).sort();
    const repeatedActorImgs = [...actorImgUsage.entries()]
      .filter(([, names]) => names.length >= 2)
      .sort((a, b) => b[1].length - a[1].length);

    const report = {
      packStats,
      totalDiskImages: diskFiles.length,
      totalUsedRefs: usedRefs.size,
      totalUnusedDisk: unusedList.length,
      brokenRefs,
      byFolder,
      repeatedActorImgs: repeatedActorImgs.slice(0, 40),
    };

    if (args.jsonOut) {
      await fs.writeFile(args.jsonOut, JSON.stringify({ ...report, unusedList }, null, 2), "utf8");
    }

    console.log("=== AUDITORIA DE IMAGENS DO MÓDULO t20-extras ===");
    console.log(`Disco: ${diskFiles.length} | Usadas: ${usedRefs.size} | Não usadas: ${unusedList.length} | Quebradas: ${brokenRefs.length}`);
    console.log("Por pasta:");
    for (const [k, v] of Object.entries(byFolder)) {
      console.log(`  - ${k}: ${v.used}/${v.total} usadas (${v.unused} órfãs)`);
    }
    if (brokenRefs.length) {
      console.log("Referências quebradas:");
      for (const b of brokenRefs.slice(0, 20)) console.log(`  [QUEBRADA] ${b}`);
    }
    if (repeatedActorImgs.length) {
      console.log(`Tokens/imagens repetidos em ameacas-extras (>=2 atores): ${repeatedActorImgs.length}`);
      for (const [img, names] of repeatedActorImgs.slice(0, 10)) {
        console.log(`  [${names.length}x] ${img} -> ${names.join(", ")}`);
      }
    }
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error("[ERRO]", err.message || err);
    process.exit(1);
  });
}
