"""
Auto-configuração de ActiveEffects Foundry v14 (`type: "base"`, `system.changes[]`),
detecção de ativações com gasto de PM e ícones genéricos do módulo `t20-extras`.

Módulo extraído de `qa_assets/validar_foundry.py`.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any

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

    if not changes and norm:
        for m in re.finditer(r"([+-]\d+)\s+(?:na|em)\s+defesa\b", norm):
            add_ch("system.attributes.defesa.bonus", m.group(1))
        for m in re.finditer(r"\+(\d+)\s+(?:pv|pontos?\s+de\s+vida)\b(?!\s+tempor)", norm):
            ctx_pv = norm[max(0, m.start() - 32):m.start()]
            if re.search(r"(?:d\d+\s*$|\bcur[ae]\w*|\brecuper\w*|\bperde\w*|\bcausa\w*)", ctx_pv):
                continue
            add_ch("system.attributes.pv.bonus.total", m.group(1))
        for m in re.finditer(r"(?<!gastar\s)(?<!pagar\s)(?<!custa\s)(?<!custo\s)\+(\d+)\s+(?:pm|pontos?\s+de\s+mana)\b(?!\s+tempor)(?!\s*:)", norm):
            ctx = norm[max(0, m.start() - 28):m.start()]
            if any(w in ctx for w in ("gast", "pag", "custo", "custa", "por ", "adicional")):
                continue
            val_pm = int(m.group(1))
            if val_pm > 0:
                add_ch("system.attributes.pm.bonus.total", str(val_pm))
        for m in re.finditer(r"\+(\d+)\s+na\s+cd\b", norm):
            ctx_cd = norm[max(0, m.start() - 40):m.start()]
            if any(w in ctx_cd for w in ("gnoll", "aliados", "criaturas na area", "nessa area")):
                continue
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
