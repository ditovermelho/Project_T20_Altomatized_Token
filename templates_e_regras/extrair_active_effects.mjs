import fs from "node:fs/promises";
import path from "node:path";
import { ClassicLevel } from "classic-level";

// comando de ativação: node .\templates_e_regras\extrair_active_effects.mjs

const PACK_DIR = path.resolve(
  "C:\\Users\\DitoVermelho\\AppData\\Local\\FoundryVTT\\Data\\modules\\t20-extras\\packs\\melhorias-encantos-extras"
);
const OUT_DIR = path.resolve("templates_e_regras\\templates\\melhorias-encantos-extras");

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