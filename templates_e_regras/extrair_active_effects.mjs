import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ClassicLevel } from "classic-level";

// comando de ativação: node .\templates_e_regras\extrair_active_effects.mjs [caminho_opcional_do_pack]

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_FOUNDRY_DATA = process.env.LOCALAPPDATA
  ? path.join(process.env.LOCALAPPDATA, "FoundryVTT", "Data")
  : path.join(os.homedir(), ".local", "share", "FoundryVTT", "Data");

const PACK_DIR = path.resolve(
  process.argv[2] ||
    process.env.FOUNDRY_PACK_DIR ||
    path.join(DEFAULT_FOUNDRY_DATA, "modules", "t20-extras", "packs", "melhorias-encantos-extras")
);
const OUT_DIR = path.resolve(__dirname, "templates", "melhorias-encantos-extras");

function slugify(text) {
  return (
    String(text || "efeito")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "efeito"
  );
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const db = new ClassicLevel(PACK_DIR, { valueEncoding: "json" });
  await db.open();

  let count = 0;
  try {
    for await (const [key, value] of db.iterator()) {
      if (!value || typeof value !== "object") continue;

      const id = value._id || String(key).replace(/^!/, "");
      const nome = value.name || id;
      const fileName = `fvtt-ActiveEffect-${slugify(nome)}-${id}.json`;
      const outPath = path.join(OUT_DIR, fileName);

      await fs.writeFile(outPath, JSON.stringify(value, null, 2), "utf8");
      count++;
    }
  } finally {
    await db.close();
  }

  console.log(`ActiveEffects extraídos: ${count}`);
  console.log(`Salvos em: ${OUT_DIR}`);
}

main().catch((err) => {
  console.error("Erro ao ler o compêndio:", err);
  process.exit(1);
});