/**
 * ParasitaAleatório — Módulo Folha de Utilitários de Texto & Constantes T20
 * Zero dependências internas — elimina o ciclo ESM `catalog-loader.mjs` ↔ `prereq-engine.mjs`.
 */

export const MODULE_ID = "t20-extras";

export const MAPA_PERICIAS_PT_PARA_SIGLA = {
  acrobacia: "acro",
  adestramento: "ades",
  atletismo: "atle",
  atuacao: "atua",
  cavalgar: "cava",
  conhecimento: "conh",
  cura: "cura",
  diplomacia: "dipl",
  enganacao: "enga",
  fortitude: "fort",
  furtividade: "furt",
  guerra: "guer",
  iniciativa: "inic",
  intimidacao: "inti",
  intuicao: "intu",
  investigacao: "inve",
  jogatina: "joga",
  ladinagem: "ladi",
  luta: "luta",
  misticismo: "mist",
  nobreza: "nobr",
  percepcao: "perc",
  pilotagem: "pilo",
  pontaria: "pont",
  reflexos: "refl",
  religiao: "reli",
  sobrevivencia: "sobr",
  vontade: "vont",
  // Ofícios específicos do sistema tormenta20
  "oficio alfaiate": "alfa",
  "oficio alquimista": "alqu",
  "oficio alquimia": "alqu",
  "oficio armeiro": "arme",
  "oficio artesao": "arte",
  "oficio cozinheiro": "cozi",
  "oficio engenhoqueiro": "enge",
};

export const OFICIOS_SIGLAS = ["alfa", "alqu", "arme", "arte", "cozi", "enge"];

export const MAPA_SIGLA_PARA_NOME = {
  acro: "Acrobacia",
  ades: "Adestramento",
  atle: "Atletismo",
  atua: "Atuação",
  cava: "Cavalgar",
  conh: "Conhecimento",
  cura: "Cura",
  dipl: "Diplomacia",
  enga: "Enganação",
  fort: "Fortitude",
  furt: "Furtividade",
  guer: "Guerra",
  inic: "Iniciativa",
  inti: "Intimidação",
  intu: "Intuição",
  inve: "Investigação",
  joga: "Jogatina",
  ladi: "Ladinagem",
  luta: "Luta",
  mist: "Misticismo",
  nobr: "Nobreza",
  perc: "Percepção",
  pilo: "Pilotagem",
  pont: "Pontaria",
  refl: "Reflexos",
  reli: "Religião",
  sobr: "Sobrevivência",
  vont: "Vontade",
  alfa: "Ofício (Alfaiate)",
  alqu: "Ofício (Alquimista)",
  arme: "Ofício (Armeiro)",
  arte: "Ofício (Artesão)",
  cozi: "Ofício (Cozinheiro)",
  enge: "Ofício (Engenhoqueiro)",
};

export function normalizarNome(texto) {
  return String(texto || "")
    .replace(/[🔖📜]/g, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\([^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase()
    .trim();
}

export function normalizarTexto(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function normalizarEscolaMagia(valor) {
  const n = normalizarNome(valor);
  if (!n) return "";
  if (n.startsWith("abj")) return "abj";
  if (n.startsWith("adv") || n.startsWith("adiv")) return "adv";
  if (n.startsWith("con")) return "con";
  if (n.startsWith("enc")) return "enc";
  if (n.startsWith("evo")) return "evo";
  if (n.startsWith("ilu")) return "ilu";
  if (n.startsWith("nec")) return "nec";
  if (n.startsWith("tra")) return "tra";
  return n.slice(0, 3);
}

export function escapeHtml(texto) {
  return String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
