from pathlib import Path

OLLAMA_BASE_URL = "http://localhost:11434"
DEFAULT_MODEL = "qwen2.5:3b"

# Travas de memória para 4 GB de VRAM
OLLAMA_OPTIONS = {
    "num_ctx": 4096,
    "temperature": 0.15,
    "top_p": 0.9,
}

# Diretórios padrão
ROOT_DIR = Path(__file__).resolve().parent.parent
DATABASE_DIR = ROOT_DIR / "database"
OUTPUT_FOUNDRY_DIR = ROOT_DIR / "foundrymodule"
IMAGE_QUEUE_DIR = ROOT_DIR / "image_queue"
TEMPLATES_DIR = ROOT_DIR / "templates_e_regras"
TEMPLATES_PACKS_DIR = TEMPLATES_DIR / "templates"
REGRAS_DIR = TEMPLATES_DIR / "regras"
RESUMO_TEMPLATES_PATH = TEMPLATES_DIR / "resumo_templates.json"
MODULE_JSON_PATH = ROOT_DIR / "module.json"

# Regras raiz e fallback padrão (JournalEntry)
REGRA_BASE_PATH = REGRAS_DIR / "_base.md"
REGRA_PADRAO_PATH = REGRAS_DIR / "_padrao.md"
DEFAULT_CASE = "JournalEntry"
DEFAULT_FOUNDRY_TYPE = "JournalEntry"
DEFAULT_PACK = "regras-efeitos-extras"
DEFAULT_ICONS_PATH = "modules/t20-extras/img/Icones"

# Custo base por círculo de magia (quando não houver custo explícito diferente)
CUSTO_POR_CIRCULO = {
    1: 1,
    2: 3,
    3: 6,
    4: 10,
    5: 15,
}