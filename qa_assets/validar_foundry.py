import argparse
import json
import re
import sys
import unicodedata
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

try:
    from upgrades_t20 import auto_aplicar_upgrades_item, verificar_upgrades_ausentes
except ImportError:
    from qa_assets.upgrades_t20 import auto_aplicar_upgrades_item, verificar_upgrades_ausentes

PROJECT_ROOT = Path(__file__).resolve().parent.parent
FOUNDRY_DIR = PROJECT_ROOT / "foundrymodule"
IMAGE_QUEUE_DIR = PROJECT_ROOT / "image_queue"
TEMPLATES_DIR = PROJECT_ROOT / "templates_e_regras"
RESUMO_TEMPLATES_PATH = TEMPLATES_DIR / "resumo_templates.json"
MODULE_JSON_PATH = TEMPLATES_DIR / "module.json"
MANIFEST_PATH = PROJECT_ROOT / "pipeline_manifest.json"
IMG_PREFIX_MODULO = "modules/t20-extras/img/Icones/"

TIPOS_ATOR = {"npc", "simple", "character", "vehicle"}
TIPOS_SEM_EFFECTS_HERDADOS = {"equipamento", "consumivel", "arma", "poder"}
MODOS_EFEITO_VALIDOS = {"add", "override", "manual"}
VOID_HTML_TAGS = {"br", "hr", "img", "input", "meta", "link", "col", "source", "wbr"}

# Enums oficiais do sistema tormenta20 v1.6.7 (Foundry VTT v14)
SCHEMA_CHOICES_T20: dict[str, set[str]] = {
    "consumivel": {"", "ammo", "scroll", "alchemy", "potion", "material", "food"},
    "equipamento": {"leve", "pesada", "escudo", "bonus", "natural", "acessorio", "traje", "ferramenta", "esoterico"},
    "arma": {"", "simples", "marcial", "exotica", "fogo", "natural", "improvisada"},
    "magia": {"arc", "div", "uni", "eng", "sim"},
    "poder": {"ability", "classe", "concedido", "geral", "origem", "racial", "distincao", "complicacao"},
}
ESCOLAS_MAGIA_T20 = {"abj", "adv", "con", "enc", "evo", "ilu", "nec", "tra"}

ALIAS_TIPO_T20: dict[str, dict[str, str]] = {
    "consumivel": {
        "alimento": "food",
        "alimentacao": "food",
        "comida": "food",
        "alquimico": "alchemy",
        "alquimia": "alchemy",
        "preparado": "alchemy",
        "catalisador": "alchemy",
        "pocao": "potion",
        "pergaminho": "scroll",
        "municao": "ammo",
        "outro": "",
        "servico": "",
    },
    "equipamento": {
        "vestuario": "traje",
        "roupa": "traje",
        "aventura": "acessorio",
        "outro": "acessorio",
        "armadura": "leve",
    },
}

PACK_PADRAO_POR_TIPO = {
    "equipamento": "equipamentos-extras",
    "consumivel": "equipamentos-extras",
    "arma": "equipamentos-extras",
    "comodo": "equipamentos-extras",
    "mobilia": "equipamentos-extras",
    "tesouro": "equipamentos-extras",
    "magia": "magias-extras",
    "poder": "poderes-extras",
    "classe": "classe-extras",
    "race": "raca-extras",
    "npc": "ameacas-extras",
    "simple": "convocacoes-extras",
    "journalentry": "regras-efeitos-extras",
}

# Ícones genéricos já existentes em modules/t20-extras/img/Icones/ (NÃO devem gerar fila de imagem nova)
ICONES_GENERICOS_MODULO = {
    "melhoria": "Melhoria.webp",
    "encanto": "Encanto.webp",
    "maldicao": "amaldicoado.webp",
    "poder_geral": "poder%20geral.webp",
    "poder_destino": "poder%20geral.webp",
    "poder_combate": "poder%20de%20combate.webp",
    "poder_magia": "poder%20magico.webp",
    "poder_tormenta": "poder%20da%20tormenta.webp",
    "poder_raca": "poder%20de%20ra%C3%A7a.webp",
    "poder_grupo": "poder%20de%20grupo.webp",
    "equipamento_generico": "equipamentos.webp",
}
ICONES_GENERICOS_SET = {v.lower() for v in ICONES_GENERICOS_MODULO.values()} | {
    "melhoria.webp", "encanto.webp", "amaldicoado.webp", "equipamentos.webp",
    "poder geral.webp", "poder de combate.webp", "poder magico.webp",
    "poder da tormenta.webp", "poder de raça.webp", "poder de grupo.webp",
}


def detectar_icone_generico(doc: dict[str, Any]) -> str | None:
    """Retorna o nome do ícone genérico já existente no módulo quando o item não precisa de ícone exclusivo."""
    tipo_low = str(doc.get("type", "")).strip().lower()
    nome_low = unicodedata.normalize("NFKD", str(doc.get("name", ""))).encode("ascii", "ignore").decode("ascii").lower()
    pasta_low = unicodedata.normalize("NFKD", str(doc.get("pasta_mundo") or doc.get("flags", {}).get("t20-automatized", {}).get("pasta_mundo") or "")).encode("ascii", "ignore").decode("ascii").lower()
    subtipo = unicodedata.normalize("NFKD", str(doc.get("system", {}).get("subtipo") or doc.get("system", {}).get("tipo") or "")).encode("ascii", "ignore").decode("ascii").lower()

    if "melhoria" in nome_low or "melhoria" in pasta_low:
        return ICONES_GENERICOS_MODULO["melhoria"]
    if "encanto" in nome_low or "encanto" in pasta_low:
        return ICONES_GENERICOS_MODULO["encanto"]
    if "maldicao" in nome_low or "maldicoes" in nome_low or "maldicao" in pasta_low:
        return ICONES_GENERICOS_MODULO["maldicao"]
    if tipo_low == "poder":
        if "combate" in subtipo or "poderes de combate" in pasta_low:
            return ICONES_GENERICOS_MODULO["poder_combate"]
        if "magia" in subtipo or "poderes de magia" in pasta_low:
            return ICONES_GENERICOS_MODULO["poder_magia"]
        if "tormenta" in subtipo or "poderes da tormenta" in pasta_low:
            return ICONES_GENERICOS_MODULO["poder_tormenta"]
        if "raca" in subtipo or "racial" in subtipo or "poderes de raca" in pasta_low:
            return ICONES_GENERICOS_MODULO["poder_raca"]
        if "grupo" in subtipo or "grupo" in pasta_low:
            return ICONES_GENERICOS_MODULO["poder_grupo"]
        if "destino" in subtipo or "geral" in subtipo or "destino" in pasta_low:
            return ICONES_GENERICOS_MODULO["poder_geral"]
    return None


MAPA_PERICIAS_AUTO = {
    "acrobacia": "acro", "adestramento": "ades", "atletismo": "atle", "atuacao": "atua",
    "cavalgar": "cava", "conhecimento": "conh", "cura": "cura", "diplomacia": "dipl",
    "enganacao": "enga", "fortitude": "fort", "furtividade": "furt", "guerra": "guer",
    "iniciativa": "inic", "intimidacao": "inti", "intuicao": "intu", "investigacao": "inve",
    "jogatina": "joga", "ladinagem": "ladi", "luta": "luta", "misticismo": "mist",
    "nobreza": "nobr", "percepcao": "perc", "pilotagem": "pilo", "pontaria": "pont",
    "reflexos": "refl", "religiao": "reli", "sobrevivencia": "sobr", "vontade": "vont",
}
MAPA_ATRIBUTOS_AUTO = {
    "forca": "for", "destreza": "des", "constituicao": "con",
    "inteligencia": "int", "sabedoria": "sab", "carisma": "car",
}


_RX_ATIVACAO_PM = re.compile(
    r"(?:gastar|pagar|gastando)\s+"
    r"(?:(?:uma\s+)?a[çc][ãa]o\s+(?P<exec>padr[ãa]o|movimento|completa|livre|rea[çc][ãa]o)\s+e\s+)?"
    r"(?P<custo>\d+)\s*pm\s+(?:para\s+)?(?P<texto>[^.]{8,160})",
    re.IGNORECASE,
)

_MAPA_EXEC_PM = {
    "padrao": "padrao",
    "movimento": "movimento",
    "completa": "completa",
    "livre": "livre",
    "reacao": "reacao",
}


def detectar_ativacao_pm_na_descricao(doc: dict[str, Any]) -> dict[str, Any] | None:
    """
    Detecta ativações com gasto de PM na descrição de `arma` ou `equipamento`
    (ex.: 'gastar 1 PM para explodir dados ímpares', 'gastar uma ação completa e 5 PM para...').
    """
    tipo_low = str(doc.get("type", "")).strip().lower()
    if tipo_low not in {"arma", "equipamento"}:
        return None
    system = doc.get("system") if isinstance(doc.get("system"), dict) else {}
    desc_html = str(system.get("description", {}).get("value", ""))
    desc = re.sub(r"<[^>]+>", " ", desc_html)
    desc = re.sub(r"\s+", " ", desc).strip()
    if not desc:
        return None
    norm = unicodedata.normalize("NFD", desc).encode("ascii", "ignore").decode("ascii").lower()
    m = _RX_ATIVACAO_PM.search(norm)
    if not m:
        return None
    custo = int(m.group("custo"))
    if custo <= 0 or custo > 20:
        return None
    exec_raw = (m.group("exec") or "").strip()
    exec_norm = _MAPA_EXEC_PM.get(exec_raw, "")
    # Captura a sentença original com acentuação preservada para a descrição do ActiveEffect
    trecho_orig = desc
    for sent in re.split(r"(?<=[.!?])\s+", desc):
        s_norm = unicodedata.normalize("NFD", sent).encode("ascii", "ignore").decode("ascii").lower()
        if _RX_ATIVACAO_PM.search(s_norm):
            trecho_orig = sent.strip()
            break
    return {"custo": custo, "execucao": exec_norm, "descricao": trecho_orig[:260]}


def auto_configurar_efeitos_documento(doc: dict[str, Any]) -> bool:
    """
    Auto-gera um ActiveEffect Foundry v14 (`type: "base"`, `system.changes[]`) para Itens
    que ainda estão sem `effects`, a partir de `flags.t20-automatized.efeitos_sugeridos`
    e de padrões determinísticos oficiais T20 na descrição HTML.
    """
    tipo_low = str(doc.get("type", "")).strip().lower()
    if tipo_low not in {"poder", "equipamento", "arma", "consumivel", "comodo", "mobilia"}:
        return False
    if isinstance(doc.get("effects"), list) and len(doc["effects"]) > 0:
        return False

    system = doc.get("system") if isinstance(doc.get("system"), dict) else {}
    desc_html = str(system.get("description", {}).get("value", ""))
    desc = re.sub(r"<[^>]+>", " ", desc_html)
    desc = re.sub(r"\s+", " ", desc).strip()
    norm = unicodedata.normalize("NFD", desc).encode("ascii", "ignore").decode("ascii").lower()

    changes: list[dict[str, Any]] = []
    vistos: set[tuple[str, str]] = set()

    def add_ch(key: str, val: str, ctype: str = "add") -> None:
        v = str(val).replace("+", "").strip()
        if not key or not v or (key, v) in vistos:
            return
        vistos.add((key, v))
        changes.append({"key": key, "value": v, "type": ctype, "phase": "initial", "priority": 20})

    # 1. Flags `efeitos_sugeridos` do pipeline
    efs_sug = doc.get("flags", {}).get("t20-automatized", {}).get("efeitos_sugeridos") or []
    for ef in efs_sug:
        if not isinstance(ef, dict):
            continue
        k = str(ef.get("chave") or "").strip()
        v = str(ef.get("valor") or "").strip()
        if k == "system.attributes.pv.bonus":
            k = "system.attributes.pv.bonus.total"
        elif k == "system.attributes.pm.bonus":
            k = "system.attributes.pm.bonus.total"
        if k.startswith("system.") and v:
            add_ch(k, v, "override" if ef.get("modo") == "override" else "add")

    # 2. Padrões determinísticos oficiais T20 na descrição (apenas quando não houver efeitos_sugeridos)
    if not changes and norm:
        for m in re.finditer(r"([+-]\d+)\s+(?:na|em)\s+defesa\b", norm):
            add_ch("system.attributes.defesa.bonus", m.group(1))
        for m in re.finditer(r"\+(\d+)\s+(?:pv|pontos?\s+de\s+vida)\b(?!\s+tempor)", norm):
            add_ch("system.attributes.pv.bonus.total", m.group(1))
        for m in re.finditer(r"(?<!gastar\s)(?<!pagar\s)(?<!custa\s)(?<!custo\s)\+(\d+)\s+(?:pm|pontos?\s+de\s+mana)\b(?!\s+tempor)(?!\s*:)", norm):
            # Evita falsos positivos de custo de aprimoramento/ativação ("pode gastar +2 PM", "por +1 PM")
            ctx = norm[max(0, m.start() - 28):m.start()]
            if any(w in ctx for w in ("gast", "pag", "custo", "custa", "por ", "adicional")):
                continue
            val_pm = int(m.group(1))
            if val_pm > 0:
                add_ch("system.attributes.pm.bonus.total", str(val_pm))
        for m in re.finditer(r"\+(\d+)\s+na\s+cd\b", norm):
            add_ch("system.attributes.cd", m.group(1))
        for m in re.finditer(r"\+(\d+)m\s+(?:de\s+|no\s+)?deslocamento\b", norm):
            add_ch("system.attributes.movement.walk", m.group(1))
        for m in re.finditer(r"reducao\s+de\s+dano\s+(\d+)\b(?!/)", norm):
            add_ch("system.tracos.resistencias.dano.bonus", m.group(1))
        for nome_atr, sigla in MAPA_ATRIBUTOS_AUTO.items():
            for m in re.finditer(rf"([+-]\d+)\s+(?:em|de)\s+{nome_atr}\b", norm):
                add_ch(f"system.atributos.{sigla}.bonus", m.group(1))
        for nome_per, sigla in MAPA_PERICIAS_AUTO.items():
            for m in re.finditer(rf"([+-]\d+)\s+(?:em\s+(?:testes\s+de\s+)?)?{nome_per}\b", norm):
                add_ch(f"system.pericias.{sigla}.bonus", m.group(1))

    if not changes:
        ativ_pm = detectar_ativacao_pm_na_descricao(doc)
        if not ativ_pm:
            return False
        ch_pm: list[dict[str, Any]] = []
        if ativ_pm["execucao"]:
            ch_pm.append({"key": "execucao", "value": ativ_pm["execucao"], "type": "override", "phase": "initial", "priority": 20})
        sufixo_exec = f", {ativ_pm['execucao'].capitalize()}" if ativ_pm["execucao"] else ""
        doc["effects"] = [
            {
                "name": f"{doc.get('name', 'Item')} ({ativ_pm['custo']} PM{sufixo_exec})",
                "type": "base",
                "img": doc.get("img") or "icons/svg/aura.svg",
                "transfer": False,
                "disabled": False,
                "duration": {},
                "flags": {"tormenta20": {"onuse": True, "self": True, "custo": str(ativ_pm["custo"]), "aumenta": False}},
                "system": {
                    "onuse": True,
                    "abilityUse": {
                        "description": ativ_pm["descricao"],
                        "automatic": False,
                        "aumenta": False,
                        "custo": ativ_pm["custo"],
                        "names": [],
                        "types": ["self"],
                    },
                    "changes": ch_pm,
                },
            }
        ]
        return True

    doc["effects"] = [
        {
            "name": f"Efeito: {doc.get('name', 'Item')}",
            "type": "base",
            "img": doc.get("img") or "icons/svg/aura.svg",
            "transfer": tipo_low not in {"consumivel", "comodo", "mobilia"},
            "disabled": False,
            "duration": {},
            "flags": {"tormenta20": {"onuse": False, "durationScene": False}},
            "system": {
                "onuse": False,
                "abilityUse": {"description": "", "automatic": False, "aumenta": False, "custo": None, "names": [], "types": []},
                "changes": changes,
            },
        }
    ]
    return True


def slugify_icone(texto: str) -> str:
    norm = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", "_", norm.lower()).strip("_")
    return slug or "icone_sem_nome"


class _HTMLBalanceChecker(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.pilha: list[str] = []
        self.erros: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t not in VOID_HTML_TAGS:
            self.pilha.append(t)

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in VOID_HTML_TAGS:
            return
        if not self.pilha:
            self.erros.append(f"Tag de fechamento inesperada </{t}>")
            return
        if self.pilha[-1] == t:
            self.pilha.pop()
        elif t in self.pilha:
            while self.pilha and self.pilha[-1] != t:
                aberta = self.pilha.pop()
                self.erros.append(f"Tag <{aberta}> não fechada antes de </{t}>")
            if self.pilha:
                self.pilha.pop()
        else:
            self.erros.append(f"Tag </{t}> sem abertura correspondente")


def verificar_html(conteudo: str) -> list[str]:
    checker = _HTMLBalanceChecker()
    try:
        checker.feed(conteudo)
        checker.close()
    except Exception as exc:
        return [f"Erro ao parsear HTML: {exc}"]
    erros = list(checker.erros)
    for aberta in reversed(checker.pilha):
        erros.append(f"Tag <{aberta}> aberta sem fechamento")
    return erros


def carregar_tipos_validos(resumo_path: Path = RESUMO_TEMPLATES_PATH) -> set[str]:
    tipos = {"JournalEntry"}
    if resumo_path.exists():
        dados = json.loads(resumo_path.read_text(encoding="utf-8"))
        for k in dados.get("tipos_de_item", {}).keys():
            tipos.add(str(k))
    return tipos


def carregar_packs_validos(module_path: Path = MODULE_JSON_PATH) -> set[str]:
    if not module_path.exists():
        return set()
    dados = json.loads(module_path.read_text(encoding="utf-8"))
    return {str(p["name"]) for p in dados.get("packs", []) if isinstance(p, dict) and p.get("name")}


def validar_documento(
    doc: Any,
    idx: int,
    tipos_validos_lower: set[str],
    packs_validos: set[str],
    pasta_icones_local: Path | None = None,
) -> tuple[list[str], list[str]]:
    erros: list[str] = []
    avisos: list[str] = []

    if not isinstance(doc, dict):
        return [f"Registro #{idx}: não é um objeto JSON."], []

    nome = str(doc.get("name", "")).strip()
    ref = f"[{idx}: {nome or 'SEM_NOME'}]"
    if not nome:
        erros.append(f"{ref} Campo 'name' ausente ou vazio.")

    tipo = str(doc.get("type", "")).strip()
    if not tipo:
        erros.append(f"{ref} Campo 'type' ausente ou vazio.")
    elif tipo.lower() not in tipos_validos_lower:
        erros.append(f"{ref} Tipo inválido '{tipo}' (fora de resumo_templates.json / JournalEntry).")

    if "_id" in doc or "_stats" in doc:
        avisos.append(f"{ref} Contém '_id' ou '_stats' residual de template.")

    flags_mod = doc.get("flags", {}).get("t20-automatized")
    if not isinstance(flags_mod, dict):
        erros.append(f"{ref} Bloco 'flags.t20-automatized' ausente.")
        flags_mod = {}
    else:
        pack_sug = str(flags_mod.get("pack_sugerido", "")).strip()
        if not pack_sug:
            erros.append(f"{ref} 'flags.t20-automatized.pack_sugerido' vazio.")
        elif packs_validos and pack_sug not in packs_validos:
            erros.append(f"{ref} Pack inválido '{pack_sug}' (não existe em module.json).")

        if not str(flags_mod.get("pasta_mundo", "")).strip():
            avisos.append(f"{ref} 'flags.t20-automatized.pasta_mundo' ausente (macro usará fallback).")

    tipo_low = tipo.lower()
    if tipo_low == "journalentry":
        pages = doc.get("pages")
        if not isinstance(pages, list) or not pages or not isinstance(pages[0], dict):
            erros.append(f"{ref} JournalEntry sem 'pages[0]' válido.")
        else:
            conteudos_paginas: list[str] = []
            for p_idx, pg in enumerate(pages):
                if not isinstance(pg, dict):
                    erros.append(f"{ref} JournalEntry com 'pages[{p_idx}]' inválido.")
                    continue
                conteudo_pg = str(pg.get("text", {}).get("content", "")).strip()
                if not conteudo_pg:
                    erros.append(f"{ref} JournalEntry com 'pages[{p_idx}].text.content' vazio ('{pg.get('name', '')}').")
                else:
                    conteudos_paginas.append(conteudo_pg)
                    for err_html in verificar_html(conteudo_pg):
                        avisos.append(f"{ref} HTML (pág {p_idx + 1}): {err_html}")
            conteudo_total = "\n".join(conteudos_paginas)
            tabs_flag = flags_mod.get("tabelas", [])
            if isinstance(tabs_flag, list) and tabs_flag and "<table" not in conteudo_total.lower():
                erros.append(f"{ref} Possui {len(tabs_flag)} tabela(s) nas flags, mas nenhum <table> no HTML.")

        if flags_mod.get("efeitos_sugeridos"):
            avisos.append(f"{ref} JournalEntry deveria ter 'efeitos_sugeridos' vazio.")
    else:
        img = str(doc.get("img", "")).strip()
        if not img:
            erros.append(f"{ref} Campo 'img' ausente ou vazio.")
        else:
            if not img.startswith(IMG_PREFIX_MODULO) and not img.startswith("modules/t20-extras/"):
                erros.append(f"{ref} Campo 'img' não aponta para o módulo t20-extras ('{img}').")
            img_low = img.lower()
            eh_token_oficial = "/img/tokens/" in img_low and img_low.endswith((".png", ".webp"))
            eh_simbolo_oficial = ("/img/simbolos%20deuses/" in img_low or "/img/simbolos deuses/" in img_low) and img_low.endswith((".jpg", ".jpeg", ".webp"))
            if not img_low.endswith(".webp") and not eh_token_oficial and not eh_simbolo_oficial:
                avisos.append(f"{ref} Campo 'img' não termina em .webp ('{img}').")
            nome_arq_img = Path(img).name
            if re.search(r"\s", nome_arq_img):
                erros.append(f"{ref} Nome do arquivo em 'img' contém espaços ('{nome_arq_img}').")
            if pasta_icones_local is not None:
                if not (pasta_icones_local / nome_arq_img).exists():
                    avisos.append(f"{ref} Ícone não encontrado em disco: {pasta_icones_local / nome_arq_img}")

        system = doc.get("system") if isinstance(doc.get("system"), dict) else {}

        # Validação estrita dos enums oficiais do sistema tormenta20 v1.6.7
        if tipo_low in SCHEMA_CHOICES_T20:
            sub_tipo = system.get("tipo", "")
            if sub_tipo is not None and str(sub_tipo) not in SCHEMA_CHOICES_T20[tipo_low]:
                erros.append(
                    f"{ref} system.tipo='{sub_tipo}' inválido para '{tipo_low}' "
                    f"(válidos: {sorted(SCHEMA_CHOICES_T20[tipo_low])})."
                )
        if tipo_low == "equipamento" and "equipado" in system and not isinstance(system.get("equipado"), bool):
            erros.append(f"{ref} equipamento.system.equipado deve ser booleano (true/false), recebeu {system.get('equipado')!r}.")
        if tipo_low == "magia":
            esc = str(system.get("escola", "")).strip()
            if esc and esc not in ESCOLAS_MAGIA_T20:
                erros.append(f"{ref} magia.system.escola='{esc}' inválida (válidas: {sorted(ESCOLAS_MAGIA_T20)}).")
        if tipo_low in {"base", "activeeffect"}:
            desc_val = str(doc.get("description", "")).strip()
            desc_chat = ""
        elif tipo_low == "hazard":
            desc_val = str(
                system.get("detalhes", {}).get("effects", "")
                or system.get("detalhes", {}).get("biography", {}).get("value", "")
            ).strip()
            desc_chat = ""
        elif tipo_low in TIPOS_ATOR:
            desc_val = str(system.get("detalhes", {}).get("biography", {}).get("value", "")).strip()
            desc_chat = ""
        else:
            desc_obj = system.get("description") if isinstance(system.get("description"), dict) else {}
            desc_val = str(desc_obj.get("value", "")).strip()
            desc_chat = str(desc_obj.get("chat", "")).strip()

        if not desc_val:
            erros.append(f"{ref} Descrição HTML principal vazia.")
        else:
            for err_html in verificar_html(desc_val):
                avisos.append(f"{ref} HTML: {err_html}")

        if desc_chat.startswith("{") or desc_chat.startswith("["):
            erros.append(f"{ref} 'system.description.chat' parece conter JSON bruto.")

        if tipo_low in {"arma", "equipamento"}:
            faltando_up = verificar_upgrades_ausentes(doc)
            if faltando_up:
                avisos.append(
                    f"{ref} Descrição cita upgrade(s) não aplicado(s) em system.upgrades: "
                    f"{', '.join(faltando_up)} (use --auto-corrigir)."
                )
            if not (isinstance(doc.get("effects"), list) and len(doc["effects"]) > 0):
                ativ_pm = detectar_ativacao_pm_na_descricao(doc)
                if ativ_pm:
                    avisos.append(
                        f"{ref} Descrição cita ativação com gasto de {ativ_pm['custo']} PM mas 'effects' está vazio (use --auto-corrigir)."
                    )

        effects = doc.get("effects")
        if isinstance(effects, list):
            for ef in effects:
                if not isinstance(ef, dict):
                    continue
                chs = ef.get("system", {}).get("changes") or ef.get("changes") or []
                for ch in chs:
                    k = str(ch.get("key") or "").strip()
                    if k in {"system.attributes.pv.bonus", "system.attributes.pm.bonus", "system.pericias.ofic.bonus"}:
                        erros.append(f"{ref} ActiveEffect '{ef.get('name')}' usa chave inválida '{k}' no tormenta20 v1.6.7.")

        efeitos_sug = flags_mod.get("efeitos_sugeridos", [])
        if not isinstance(efeitos_sug, list):
            erros.append(f"{ref} 'efeitos_sugeridos' deve ser uma lista.")
        else:
            for ef in efeitos_sug:
                if not isinstance(ef, dict):
                    erros.append(f"{ref} Item inválido em 'efeitos_sugeridos' (não é objeto).")
                    continue
                modo = str(ef.get("modo", "")).strip().lower()
                if modo not in MODOS_EFEITO_VALIDOS:
                    erros.append(f"{ref} Modo inválido em 'efeitos_sugeridos': '{modo}'.")

    return erros, avisos


def validar_arquivo(
    caminho: Path,
    tipos_validos_lower: set[str],
    packs_validos: set[str],
    pasta_icones_local: Path | None = None,
) -> dict[str, Any]:
    if not caminho.exists():
        return {"arquivo": str(caminho), "total": 0, "erros": [f"Arquivo não encontrado: {caminho}"], "avisos": []}

    try:
        dados = json.loads(caminho.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        return {"arquivo": str(caminho), "total": 0, "erros": [f"JSON inválido: {exc}"], "avisos": []}

    if not isinstance(dados, list) or not dados:
        return {"arquivo": str(caminho), "total": 0, "erros": ["Arquivo deve conter uma lista JSON não vazia."], "avisos": []}

    erros_arq: list[str] = []
    avisos_arq: list[str] = []
    for idx, doc in enumerate(dados, start=1):
        e, a = validar_documento(doc, idx, tipos_validos_lower, packs_validos, pasta_icones_local)
        erros_arq.extend(e)
        avisos_arq.extend(a)

    return {
        "arquivo": str(caminho),
        "total": len(dados),
        "erros": erros_arq,
        "avisos": avisos_arq,
    }


def resolver_arquivos_secao(secao_id: str, manifest_path: Path = MANIFEST_PATH) -> list[Path]:
    dados = json.loads(manifest_path.read_text(encoding="utf-8"))
    for sec in dados.get("secoes", []):
        if str(sec.get("id", "")).strip() == secao_id.strip():
            return [
                PROJECT_ROOT / alvo["saida_foundry"]
                for alvo in sec.get("estruturacao", [])
                if alvo.get("saida_foundry")
            ]
    raise ValueError(f"Seção '{secao_id}' não encontrada em {manifest_path}.")


def _atualizar_status_manifesto(manifest_path: Path, secao_id: str, etapa: str, valor: str) -> None:
    if not manifest_path.exists():
        return
    dados = json.loads(manifest_path.read_text(encoding="utf-8"))
    for sec in dados.get("secoes", []):
        if str(sec.get("id", "")).strip() == secao_id.strip():
            sec.setdefault("status", {})[etapa] = valor
            manifest_path.write_text(json.dumps(dados, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(f"Manifesto atualizado: [{secao_id}] status.{etapa} = '{valor}'")
            return


def auto_corrigir_arquivo(
    caminho: Path,
    gerar_fila: bool = False,
    pasta_icones_local: Path | None = None,
) -> dict[str, Any]:
    """
    Auto-configura e corrige um JSON Foundry v14:
      - Normaliza `system.tipo` conforme os enums oficiais do tormenta20 v1.6.7
      - Corrige `equipamento.system.equipado` para booleano
      - Garante `img` em `modules/t20-extras/img/Icones/<slug>.webp`
      - Preenche `flags.t20-automatized` (`pack_sugerido`, `pasta_mundo`, `efeitos_sugeridos`)
      - Corrige chaves de ActiveEffect legadas (`pv.bonus` -> `pv.bonus.total`, etc.)
      - Opcionalmente gera `image_queue/fila_imagens_<stem>.json` com prompts para ícones faltantes
    """
    dados = json.loads(caminho.read_text(encoding="utf-8"))
    if not isinstance(dados, list):
        return {"arquivo": str(caminho), "corrigidos": 0, "fila_gerada": None, "itens_fila": 0}

    corrigidos = 0
    fila_itens: list[dict[str, Any]] = []
    stem = caminho.stem.replace("foundry_", "")

    for doc in dados:
        if not isinstance(doc, dict):
            continue
        tipo_low = str(doc.get("type", "")).strip().lower()
        nome = str(doc.get("name", "")).strip()
        if tipo_low == "journalentry":
            continue

        system = doc.setdefault("system", {})
        # 1. Corrige system.tipo
        if tipo_low in SCHEMA_CHOICES_T20:
            atual = str(system.get("tipo", "") or "").strip()
            if atual not in SCHEMA_CHOICES_T20[tipo_low]:
                novo = ALIAS_TIPO_T20.get(tipo_low, {}).get(atual.lower(), "")
                if novo not in SCHEMA_CHOICES_T20[tipo_low]:
                    novo = sorted(SCHEMA_CHOICES_T20[tipo_low])[0]
                system["tipo"] = novo
                corrigidos += 1

        # 2. Corrige equipamento.equipado -> bool
        if tipo_low == "equipamento" and "equipado" in system and not isinstance(system["equipado"], bool):
            system["equipado"] = bool(system["equipado"])
            corrigidos += 1

        # 3. Normaliza img para modules/t20-extras/img/Icones/ (preserva Tokens/, Extraidas dos Livros/ e Simbolos deuses/)
        img_atual = str(doc.get("img", "")).strip()
        img_low_atual = img_atual.lower()
        eh_caminho_oficial_modulo = img_atual.startswith("modules/t20-extras/img/") and any(
            seg in img_low_atual for seg in ("/img/tokens/", "/img/extraidas%20dos%20livros/", "/img/simbolos%20deuses/")
        )
        icone_gen = None if eh_caminho_oficial_modulo else detectar_icone_generico(doc)
        if eh_caminho_oficial_modulo:
            arq_icone = Path(img_atual).name
        elif icone_gen:
            alvo_img = f"{IMG_PREFIX_MODULO}{icone_gen}"
            if doc.get("img") != alvo_img:
                doc["img"] = alvo_img
                corrigidos += 1
            arq_icone = icone_gen
        else:
            slug = slugify_icone(nome)
            arq_icone = f"{slug}.webp"
            if not img_atual.startswith(IMG_PREFIX_MODULO) or not img_atual.lower().endswith(".webp") or re.search(r"\s", Path(img_atual).name):
                doc["img"] = f"{IMG_PREFIX_MODULO}{arq_icone}"
                corrigidos += 1
            else:
                arq_icone = Path(img_atual).name

        # 4. Garante flags.t20-automatized para macro de importação
        flags = doc.setdefault("flags", {})
        t20a = flags.setdefault("t20-automatized", {})
        if not t20a.get("pack_sugerido"):
            pasta_ref = str(doc.get("pasta_mundo") or t20a.get("pasta_mundo") or "").lower()
            if "litúrgico" in pasta_ref or "liturgico" in pasta_ref or "mágico" in pasta_ref or "magico" in pasta_ref:
                t20a["pack_sugerido"] = "itens-magicos-extras"
            else:
                t20a["pack_sugerido"] = PACK_PADRAO_POR_TIPO.get(tipo_low, "equipamentos-extras")
            corrigidos += 1
        if not t20a.get("pasta_mundo"):
            t20a["pasta_mundo"] = str(doc.get("pasta_mundo") or f"Importados / {stem}")
            corrigidos += 1
        if "efeitos_sugeridos" not in t20a:
            t20a["efeitos_sugeridos"] = []

        # 5. Corrige chaves legadas em ActiveEffects e auto-configura efeitos ausentes
        for ef in doc.get("effects", []) or []:
            if not isinstance(ef, dict):
                continue
            for ch in ef.get("system", {}).get("changes", []) or []:
                if ch.get("key") == "system.attributes.pv.bonus":
                    ch["key"] = "system.attributes.pv.bonus.total"
                    corrigidos += 1
                elif ch.get("key") == "system.attributes.pm.bonus":
                    ch["key"] = "system.attributes.pm.bonus.total"
                    corrigidos += 1
        if auto_configurar_efeitos_documento(doc):
            corrigidos += 1
        if tipo_low in {"arma", "equipamento"}:
            ups_aplicados = auto_aplicar_upgrades_item(doc)
            if ups_aplicados:
                corrigidos += len(ups_aplicados)

        # 6. Monta entrada enxuta na fila de imagens (pula ícones genéricos já existentes no módulo)
        eh_generico = arq_icone.lower() in ICONES_GENERICOS_SET
        existe_em_disco = eh_generico or (pasta_icones_local is not None and (pasta_icones_local / arq_icone).exists())
        if gerar_fila and not existe_em_disco:
            desc_limpa = re.sub(r"<[^>]+>", " ", str(system.get("description", {}).get("value", "")))
            desc_limpa = re.sub(r"^Divindade:\s*[^.]+\.\s*", "", desc_limpa).strip()
            primeira_frase = desc_limpa.split(".")[0].strip() if desc_limpa else nome
            desc_visual = f"{nome}: {primeira_frase[:100]}".strip()
            fila_itens.append({
                "nome": nome,
                "descricao_visual": desc_visual,
                "arquivo_saida": arq_icone,
            })

    caminho.write_text(json.dumps(dados, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    fila_path = None
    if gerar_fila and fila_itens:
        IMAGE_QUEUE_DIR.mkdir(parents=True, exist_ok=True)
        fila_path = IMAGE_QUEUE_DIR / f"fila_imagens_{stem}.json"
        fila_path.write_text(json.dumps(fila_itens, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    return {
        "arquivo": str(caminho),
        "corrigidos": corrigidos,
        "fila_gerada": str(fila_path) if fila_path else None,
        "itens_fila": len(fila_itens),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Valida e auto-configura arquivos JSON do Foundry VTT (foundrymodule/*.json).")
    parser.add_argument("--arquivo", type=Path, default=None, help="Caminho de um arquivo foundry_*.json específico")
    parser.add_argument("--secao", type=str, default=None, help="ID de seção em pipeline_manifest.json")
    parser.add_argument("--todos", action="store_true", help="Valida todos os arquivos foundry_*.json em foundrymodule/")
    parser.add_argument("--auto-corrigir", action="store_true", help="Auto-corrige schema tormenta20 v1.6.7, paths de img e flags antes de validar")
    parser.add_argument("--gerar-fila", action="store_true", help="Gera image_queue/fila_imagens_<nome>.json para ícones ausentes (usar com --auto-corrigir)")
    parser.add_argument(
        "--pasta-icones-local",
        type=Path,
        default=None,
        help="Opcional: pasta local com .webp finais para verificar se cada campo 'img' existe no disco",
    )
    args = parser.parse_args()

    alvos: list[Path] = []
    if args.arquivo is not None:
        alvos = [args.arquivo]
    elif args.secao:
        alvos = resolver_arquivos_secao(args.secao)
    elif args.todos:
        alvos = sorted(FOUNDRY_DIR.glob("foundry_*.json"))
    else:
        parser.error("Informe --arquivo <path>, --secao <id> ou --todos.")

    tipos_validos_lower = {t.lower() for t in carregar_tipos_validos()}
    packs_validos = carregar_packs_validos()

    total_docs = 0
    total_erros = 0
    total_avisos = 0

    for arq in alvos:
        if args.auto_corrigir:
            fix = auto_corrigir_arquivo(arq, gerar_fila=args.gerar_fila, pasta_icones_local=args.pasta_icones_local)
            extra = f" | fila={Path(fix['fila_gerada']).name} ({fix['itens_fila']} ícones)" if fix["fila_gerada"] else ""
            print(f"[AUTO-FIX] {arq.name} | ajustes={fix['corrigidos']}{extra}")
        res = validar_arquivo(arq, tipos_validos_lower, packs_validos, args.pasta_icones_local)
        total_docs += res["total"]
        total_erros += len(res["erros"])
        total_avisos += len(res["avisos"])
        status = "OK" if not res["erros"] else "FALHOU"
        print(f"[{status}] {Path(res['arquivo']).name} | docs={res['total']} | erros={len(res['erros'])} | avisos={len(res['avisos'])}")
        for err in res["erros"]:
            print(f"  [ERRO]  {err}")
        for av in res["avisos"]:
            print(f"  [AVISO] {av}")

    print(f"\nResumo QA: arquivos={len(alvos)} | docs={total_docs} | erros={total_erros} | avisos={total_avisos}")
    if args.secao:
        _atualizar_status_manifesto(
            MANIFEST_PATH,
            args.secao,
            "validacao",
            "concluido" if total_erros == 0 else "erro",
        )
    sys.exit(1 if total_erros > 0 else 0)


if __name__ == "__main__":
    main()
