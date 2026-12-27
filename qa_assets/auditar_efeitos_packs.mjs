/**
 * Auditor permanente (somente-leitura) de ActiveEffects nos compêndios `t20-extras/packs/*`.
 *
 * Valida todos os ActiveEffects reais já importados contra:
 *  - `parasita_aleatorio/scripts/effect-validator.mjs` (`validarActiveEffect`);
 *  - `parasita_aleatorio/data/chaves_efeitos_t20.json`;
 *  - requisitos Foundry VTT v14 (`type: "base"`, `system.changes[]`).
 *
 * Uso:
 *   node .\qa_assets\auditar_efeitos_packs.mjs
 *   node .\qa_assets\auditar_efeitos_packs.mjs --json .\relatorio_efeitos.json
 */

import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");
const require = createRequire(path.join(PROJECT_ROOT, "package.json"));
const { ClassicLevel } = require("classic-level");

const { resolverPastaModuloT20 } = await import(pathToFileURL(path.join(__dirname, "auditar_imagens_modulo.mjs")).href);
const { validarActiveEffect } = await import(
  pathToFileURL(path.join(PROJECT_ROOT, "parasita_aleatorio", "scripts", "effect-validator.mjs")).href
);

const PACKS_IGNORAR = new Set(["macros-extras", "regras-efeitos-extras", "songs-extras", "pack-1"]);

async function lerPackEfeitos(srcDir, tmpBase, label) {
  const dst = path.join(tmpBase, label);
  await fsp.cp(srcDir, dst, { recursive: true, filter: (p) => path.basename(p) !== "LOCK" });
  const db = new ClassicLevel(dst, { valueEncoding: "json" });
  const folders = {};
  const docs = {};
  const effectsByParent = {};
  try {
    for await (const [k, v] of db.iterator()) {
      if (k.startsWith("!folders!")) {
        folders[v._id] = v.name;
      } else if (!k.includes(".")) {
        docs[v._id] = v;
      } else if (k.includes(".effects!")) {
        const parts = k.split("!");
        const parentId = parts[2].split(".")[0];
        (effectsByParent[parentId] = effectsByParent[parentId] || []).push(v);
      }
    }
  } finally {
    await db.close();
    await fsp.rm(dst, { recursive: true, force: true });
  }
  return { folders, docs, effectsByParent };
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

  const chavesPath = path.join(PROJECT_ROOT, "parasita_aleatorio", "data", "chaves_efeitos_t20.json");
  const chavesData = JSON.parse(fs.readFileSync(chavesPath, "utf8"));
  const chavesValidas = new Set((chavesData.chaves || []).map((c) => c.key));

  const packsDir = path.join(modRoot, "packs");
  const tmpBase = await fsp.mkdtemp(path.join(os.tmpdir(), "t20_audit_effects_"));
  const resumoPacks = {};
  const itensComProblemas = [];

  try {
    const packNames = fs
      .readdirSync(packsDir)
      .filter((f) => fs.statSync(path.join(packsDir, f)).isDirectory() && !PACKS_IGNORAR.has(f));

    for (const packName of packNames) {
      const { folders, docs, effectsByParent } = await lerPackEfeitos(
        path.join(packsDir, packName),
        tmpBase,
        `pack_${packName}`
      );
      let totalDocs = 0;
      let totalEffects = 0;
      let docsComErro = 0;
      let docsComAviso = 0;

      for (const [id, doc] of Object.entries(docs)) {
        totalDocs++;
        const efs = effectsByParent[id] || [];
        const listaEfs = doc.type === "base" && doc.changes !== undefined ? [doc] : efs;
        if (!listaEfs.length) continue;

        const problemasDoc = [];
        for (const ef of listaEfs) {
          totalEffects++;
          const probs = validarActiveEffect(ef, chavesValidas, doc.type || "");
          if (ef.type && ef.type !== "base") {
            probs.push({
              nivel: "erro",
              origem: ef.name || "(Sem nome)",
              mensagem: `Tipo de ActiveEffect legado '${ef.type}' (Foundry v14 exige 'base').`,
            });
          }
          const sysCh = Array.isArray(ef.system?.changes) ? ef.system.changes : [];
          const legCh = Array.isArray(ef.changes) ? ef.changes : [];
          if (legCh.length > 0 && sysCh.length === 0) {
            probs.push({
              nivel: "aviso",
              origem: ef.name || "(Sem nome)",
              mensagem: `Efeito ainda usa 'changes' legado (${legCh.length} change(s)) sem 'system.changes' v14.`,
            });
          }
          for (const p of probs) {
            problemasDoc.push({ ...p, effectId: ef._id, effectName: ef.name || "(Sem nome)" });
          }
        }

        const erros = problemasDoc.filter((p) => p.nivel === "erro");
        const avisos = problemasDoc.filter((p) => p.nivel === "aviso");
        if (erros.length) docsComErro++;
        else if (avisos.length) docsComAviso++;

        if (erros.length || avisos.length) {
          itensComProblemas.push({
            pack: `t20-extras.${packName}`,
            id,
            name: doc.name,
            type: doc.type,
            folder: folders[doc.folder] || "(raiz)",
            erros: erros.length,
            avisos: avisos.length,
            problemas: problemasDoc,
          });
        }
      }

      resumoPacks[packName] = { totalDocs, totalEffects, docsComErro, docsComAviso };
    }

    if (args.jsonOut) {
      await fsp.writeFile(args.jsonOut, JSON.stringify({ resumoPacks, itensComProblemas }, null, 2), "utf8");
    }

    console.log("=== AUDITORIA DE ACTIVE EFFECTS NOS COMPÊNDIOS t20-extras ===");
    for (const [p, s] of Object.entries(resumoPacks)) {
      console.log(`  - ${p}: docs=${s.totalDocs} | effects=${s.totalEffects} | comErro=${s.docsComErro} | comAviso=${s.docsComAviso}`);
    }
    const comErro = itensComProblemas.filter((i) => i.erros > 0);
    const soAviso = itensComProblemas.filter((i) => i.erros === 0 && i.avisos > 0);
    console.log(`Total com ERRO: ${comErro.length} | Apenas AVISO: ${soAviso.length}`);
    for (const it of comErro.slice(0, 15)) {
      const msgs = it.problemas.filter((p) => p.nivel === "erro").map((p) => `${p.effectName}: ${p.mensagem}`).join(" | ");
      console.log(`  [ERRO] [${it.pack}] ${it.name}: ${msgs}`);
    }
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
