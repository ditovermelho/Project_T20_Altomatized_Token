"""
Detector e aplicador determinístico de Materiais Especiais, Melhorias e Encantos
oficiais do sistema tormenta20 v1.6.7 (Foundry VTT v14).

Objetivo: zerar a ocorrência de armas, armaduras, escudos e equipamentos cujas
descrições declaram melhorias, materiais especiais ou encantos sem que eles
estejam preenchidos em `system.upgrades` (e/ou `effects`).
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any

# Materiais Especiais oficiais -> ID tormenta20 v1.6.7 (`system.upgrades.materialEspecial1`)
MATERIAIS_T20: dict[str, str] = {
    "aco-rubi": "rubySteel",
    "aco rubi": "rubySteel",
    "adamante": "adamant",
    "gelo eterno": "everlastingIce",
    "madeira tollon": "darkWood",
    "madeira de tollon": "darkWood",
    "materia vermelha": "redMatter",
    "mitral": "mithril",
    "couro de dragao": "dragonLeather",
    "metal arco-iris": "rainbowMetal",
    "metal arco iris": "rainbowMetal",
    "prata": "silver",
    "casco de monstro": "monsterHull",
    "couraca de kaiju": "kaijuPlating",
    "couro de bulette": "buletteLeather",
    "cristal de sol": "sunCrystal",
    "ferro coral": "ironCoral",
    "pena de kraken": "krakenFeather",
    "quitina quelicerossauro": "razzaChitin",
    "quitina razza": "razzaChitin",
}

# Melhorias de Armas -> ID tormenta20 v1.6.7 (`system.upgrades.melhoria1..4`)
MELHORIAS_ARMA_T20: dict[str, str] = {
    "certeira": "accurate",
    "certeiro": "accurate",
    "pungente": "pungent",
    "cruel": "cruel",
    "atroz": "atrocious",
    "equilibrada": "balanced",
    "equilibrado": "balanced",
    "harmonizada": "harmonized",
    "harmonizado": "harmonized",
    "injecao alquimica": "injection",
    "macica": "massive",
    "macico": "massive",
    "mira telescopica": "scope",
    "precisa": "precise",
    "preciso": "precise",
    "penetrante": "penetrating",
    "banhado a ouro": "golden",
    "banhada a ouro": "golden",
    "cravejado de gemas": "gems",
    "cravejada de gemas": "gems",
    "discreto": "discreet",
    "discreta": "discreet",
    "macabro": "macabre",
    "macabra": "macabre",
}

# Melhorias de Armaduras / Escudos / Esotéricos / Ferramentas
MELHORIAS_EQUIP_T20: dict[str, str] = {
    "ajustada": "adjusted",
    "ajustado": "adjusted",
    "sob medida": "undermeasure",
    "delicada": "delicate",
    "delicado": "delicate",
    "espinhosa": "thorny",
    "espinhoso": "thorny",
    "polida": "polished",
    "polido": "polished",
    "reforcada": "reinforced",
    "reforcado": "reinforced",
    "selada": "sealed",
    "selado": "sealed",
    "energetico": "energetic",
    "energetica": "energetic",
    "harmonizado": "harmonized",
    "harmonizada": "harmonized",
    "poderoso": "powerful",
    "poderosa": "powerful",
    "potencializador": "enhancer",
    "canalizador": "channeler",
    "vigilante": "vigilant",
    "aprimorado": "enhanced",
    "aprimorada": "enhanced",
    "banhado a ouro": "golden",
    "banhada a ouro": "golden",
    "cravejado de gemas": "gems",
    "cravejada de gemas": "gems",
    "discreto": "discreet",
    "discreta": "discreet",
    "macabro": "macabre",
    "macabra": "macabre",
}

# Encantos de Armas -> ID tormenta20 v1.6.7 (`system.upgrades.encanto1..3`)
ENCANTOS_ARMA_T20: dict[str, str] = {
    "ameacadora": "menacing",
    "ameacador": "menacing",
    "anticriatura": "bane",
    "arremesso": "throwing",
    "assassina": "assassin",
    "assassino": "assassin",
    "cacadora": "hunting",
    "cacador": "hunting",
    "congelante": "frost",
    "conjuradora": "spellstoring",
    "conjurador": "spellstoring",
    "corrosiva": "corrosive",
    "corrosivo": "corrosive",
    "dancarina": "dancing",
    "dancarino": "dancing",
    "defensora": "defending",
    "defensor": "defending",
    "destruidora": "destroying",
    "destruidor": "destroying",
    "dilacerante": "rending",
    "drenante": "draining",
    "eletrica": "shock",
    "eletrico": "shock",
    "energetica": "energetic",
    "energetico": "energetic",
    "excruciante": "excruciating",
    "flamejante": "flaming",
    "formidavel": "formidable",
    "lancinante": "lancinating",
    "magnifica": "magnificent",
    "magnifico": "magnificent",
    "piedosa": "merciful",
    "piedoso": "merciful",
    "profana": "unholy",
    "profano": "unholy",
    "sagrada": "holy",
    "sagrado": "holy",
    "sanguinaria": "wounding",
    "sanguinario": "wounding",
    "trovoada": "thundering",
    "trovejante": "thundering",
    "veloz": "speed",
    "venenosa": "venomous",
    "venenoso": "venomous",
}

# Encantos de Armaduras e Escudos
ENCANTOS_EQUIP_T20: dict[str, str] = {
    "abascanto": "abascanth",
    "abascanta": "abascanth",
    "abencoado": "blessed",
    "abencoada": "blessed",
    "acrobatico": "acrobatic",
    "acrobatica": "acrobatic",
    "alado": "winged",
    "alada": "winged",
    "animado": "animated",
    "animada": "animated",
    "assustador": "frightful",
    "assustadora": "frightful",
    "caustica": "caustic",
    "caustico": "caustic",
    "defensor": "defending",
    "defensora": "defending",
    "escorregadio": "slick",
    "escorregadia": "slick",
    "esmagador": "bashing",
    "esmagadora": "bashing",
    "fantasmagorico": "ghostly",
    "fantasmagorica": "ghostly",
    "gelido": "frost",
    "gelida": "frost",
    "guardiao": "guardian",
    "guardia": "guardian",
    "hipnotico": "hypnotic",
    "hipnotica": "hypnotic",
    "ilusorio": "illusory",
    "ilusoria": "illusory",
    "incandescente": "incandescent",
    "invulneravel": "invulnerable",
    "opaco": "opaque",
    "opaca": "opaque",
    "protetor": "protector",
    "protetora": "protector",
    "refletor": "reflecting",
    "refletora": "reflecting",
    "relampejante": "lightning",
    "reluzente": "blinding",
    "sombrio": "shadow",
    "sombria": "shadow",
    "zeloso": "zealous",
    "zelosa": "zealous",
}

_VERBOS_DECLARACAO = (
    r"propriedades\s*:|(?:esta|este|essa|esse|ela|ele)\s+(?:e\s+um[a]?\s+|arma|armadura|escudo)"
    r"|(?:conta\s+como|funciona\s+como|possui\s+(?:a|as)\s+(?:melhoria|encanto)|"
    r"recebe\s+(?:a|as)\s+(?:melhoria|encanto)|feita?\s+de|forjad[ao]\s+(?:em|de)|feito\s+de|"
    r"material\s+especial)"
)

_SUBTIPOS_EQUIP_UPGRADE = {"leve", "pesada", "escudo", "esoterico"}


def _normalizar(texto: str) -> str:
    limpo = re.sub(r"<[^>]+>", " ", texto or "")
    limpo = re.sub(r"\s+", " ", limpo).strip()
    return unicodedata.normalize("NFD", limpo).encode("ascii", "ignore").decode("ascii").lower()


def _extrair_trechos_mecanicos(norm: str) -> list[str]:
    """
    Retorna apenas sentenças da descrição onde o T20 declara propriedades base do item
    (sentença após 'Propriedades:', primeira frase ou frases com verbos de definição mecânica),
    evitando falsos positivos em texto narrativo/lore.
    """
    sentencas = [s.strip() for s in re.split(r"(?<=[.!?])\s+", norm) if s.strip()]
    if not sentencas:
        return []
    com_prop = [s for s in sentencas if "propriedades:" in s]
    if com_prop:
        return com_prop
    relevantes: list[str] = [sentencas[0]]
    for s in sentencas[1:]:
        if re.search(_VERBOS_DECLARACAO, s):
            relevantes.append(s)
    return relevantes


def detectar_upgrades_na_descricao(doc: dict[str, Any]) -> dict[str, Any]:
    """
    Detecta material especial, melhorias e encantos oficialmente declarados na descrição
    de documentos `arma` ou `equipamento` (armaduras, escudos e esotéricos).

    Retorna:
        {"material": str | None, "melhorias": list[str], "encantos": list[str]}
    """
    tipo_low = str(doc.get("type", "")).strip().lower()
    if tipo_low not in {"arma", "equipamento"}:
        return {"material": None, "melhorias": [], "encantos": []}

    system = doc.get("system") if isinstance(doc.get("system"), dict) else {}
    subtipo_low = str(system.get("tipo", "") or "").strip().lower()
    if tipo_low == "equipamento" and subtipo_low not in _SUBTIPOS_EQUIP_UPGRADE:
        return {"material": None, "melhorias": [], "encantos": []}

    desc_html = str(system.get("description", {}).get("value", ""))
    norm = _normalizar(desc_html)
    if not norm:
        return {"material": None, "melhorias": [], "encantos": []}

    trechos = _extrair_trechos_mecanicos(norm)
    bloco_mec = " . ".join(trechos)

    # 1. Material Especial (exige preposição/contexto "de <material>" / "em <material>" / "material especial <material>")
    material_encontrado: str | None = None
    for termo, mat_id in MATERIAIS_T20.items():
        if termo == "prata" and tipo_low != "arma":
            continue
        padrao = rf"(?:de|em|material\s+especial(?:\s+de)?)\s+{re.escape(termo)}\b"
        if re.search(padrao, bloco_mec):
            if termo == "prata" and re.search(r"(?:pecas?|moedas?|t\$|tp)\s+de\s+prata", bloco_mec):
                continue
            if re.search(rf"esferas\s+de\s+{re.escape(termo)}\b", bloco_mec):
                continue
            material_encontrado = mat_id
            break

    # 2. Melhorias e Encantos conforme o tipo de item
    mapa_mel = MELHORIAS_ARMA_T20 if tipo_low == "arma" else MELHORIAS_EQUIP_T20
    mapa_enc = ENCANTOS_ARMA_T20 if tipo_low == "arma" else ENCANTOS_EQUIP_T20

    # Termos genéricos que só contam em contexto explícito de melhoria/propriedade mágica
    termos_ambiguos = {
        "discreto", "discreta", "equilibrada", "equilibrado", "delicada", "delicado",
        "polida", "polido", "ajustada", "ajustado", "reforcada", "reforcado",
        "alado", "alada", "macabro", "macabra", "poderoso", "poderosa",
        "precisa", "preciso", "assustador", "assustadora",
    }
    pack_sug = str(doc.get("flags", {}).get("t20-automatized", {}).get("pack_sugerido", "") or doc.get("pack", "")).lower()
    preco_num = float(system.get("preco") or 0) if isinstance(system.get("preco"), (int, float)) else 0.0
    eh_contexto_forte = (
        "propriedades:" in bloco_mec
        or "melhoria" in bloco_mec
        or "superior" in bloco_mec
        or "encanto" in bloco_mec
        or "artefato" in norm
        or "itens-magicos" in pack_sug
        or preco_num >= 18000
    )
    eh_contexto_magico = (
        "propriedades:" in bloco_mec
        or "encanto" in bloco_mec
        or "encantad" in bloco_mec
        or "artefato" in norm
        or "item magico" in norm
        or "arma magica" in norm
        or "armadura magica" in norm
        or "escudo magico" in norm
        or "itens-magicos" in pack_sug
        or preco_num >= 18000
    )

    melhorias: list[str] = []
    for termo, mel_id in mapa_mel.items():
        if mel_id in melhorias:
            continue
        if termo in termos_ambiguos and not eh_contexto_forte:
            continue
        if re.search(rf"(?<![a-z0-9-]){re.escape(termo)}(?![a-z0-9-])", bloco_mec):
            melhorias.append(mel_id)
            if len(melhorias) >= 4:
                break

    encantos: list[str] = []
    if eh_contexto_magico:
        for termo, enc_id in mapa_enc.items():
            if enc_id in encantos:
                continue
            if termo in termos_ambiguos and not eh_contexto_forte:
                continue
            if termo == "arremesso":
                # Ignora "arma de arremesso", "ataque de arremesso", "armas de arremesso" (categoria mundana)
                bloco_sem_cat = re.sub(r"(?:armas?|ataques?|testes?)\s+de\s+arremesso", "", bloco_mec)
                if not re.search(r"(?<![a-z0-9-])arremesso(?![a-z0-9-])", bloco_sem_cat):
                    continue
            if re.search(rf"(?<![a-z0-9-]){re.escape(termo)}(?![a-z0-9-])", bloco_mec):
                encantos.append(enc_id)
                if len(encantos) >= 3:
                    break

    return {
        "material": material_encontrado,
        "melhorias": melhorias,
        "encantos": encantos,
    }


def _garantir_bloco_upgrades(doc: dict[str, Any]) -> dict[str, Any]:
    system = doc.setdefault("system", {})
    up = system.get("upgrades")
    if not isinstance(up, dict):
        tipo_low = str(doc.get("type", "")).strip().lower()
        subtipo = str(system.get("tipo", "")).strip().lower()
        if tipo_low == "arma":
            item_type = ["weapon"]
        elif subtipo == "escudo":
            item_type = ["shield"]
        elif subtipo in {"leve", "pesada"}:
            item_type = ["armor"]
        elif subtipo == "esoterico":
            item_type = ["esoteric"]
        else:
            item_type = ["general"]
        up = {
            "itemType": item_type,
            "improvement": [],
            "material": [],
            "enchantment": [],
            "curse": [],
            "innovation": [],
            "melhoria1": "",
            "melhoria2": "",
            "melhoria3": "",
            "melhoria4": "",
            "materialEspecial1": "",
            "encanto1": "",
            "encanto2": "",
            "encanto3": "",
            "enableAutoUpgrades": True,
        }
        system["upgrades"] = up
    return up


def auto_aplicar_upgrades_item(doc: dict[str, Any]) -> list[str]:
    """
    Preenche automaticamente `system.upgrades` (`materialEspecial1`, `melhoria1..4`,
    `encanto1..3`, `enableAutoUpgrades: True`) quando a descrição declara upgrades
    oficiais T20 que ainda não estavam aplicados.

    Retorna a lista de upgrades recém-aplicados (vazia se nada precisou mudar).
    """
    detectados = detectar_upgrades_na_descricao(doc)
    if not detectados["material"] and not detectados["melhorias"] and not detectados["encantos"]:
        return []

    up = _garantir_bloco_upgrades(doc)
    aplicados: list[str] = []

    # Material especial
    mat = detectados["material"]
    if mat and not str(up.get("materialEspecial1", "")).strip():
        up["materialEspecial1"] = mat
        aplicados.append(f"material:{mat}")

    # Melhorias (até 4 slots)
    existentes_mel = {
        str(up.get(f"melhoria{i}", "")).strip()
        for i in range(1, 5)
        if str(up.get(f"melhoria{i}", "")).strip()
    }
    for mel in detectados["melhorias"]:
        if mel in existentes_mel:
            continue
        for i in range(1, 5):
            slot = f"melhoria{i}"
            if not str(up.get(slot, "")).strip():
                up[slot] = mel
                existentes_mel.add(mel)
                aplicados.append(f"melhoria:{mel}")
                break

    # Encantos (até 3 slots)
    existentes_enc = {
        str(up.get(f"encanto{i}", "")).strip()
        for i in range(1, 4)
        if str(up.get(f"encanto{i}", "")).strip()
    }
    for enc in detectados["encantos"]:
        if enc in existentes_enc:
            continue
        for i in range(1, 4):
            slot = f"encanto{i}"
            if not str(up.get(slot, "")).strip():
                up[slot] = enc
                existentes_enc.add(enc)
                aplicados.append(f"encanto:{enc}")
                break

    if aplicados:
        up["enableAutoUpgrades"] = True
    return aplicados


def verificar_upgrades_ausentes(doc: dict[str, Any]) -> list[str]:
    """
    Auditoria QA: retorna uma lista de avisos caso a descrição de uma `arma` ou
    `equipamento` declare material especial, melhoria ou encanto que NÃO esteja
    aplicado em `system.upgrades`.
    """
    detectados = detectar_upgrades_na_descricao(doc)
    if not detectados["material"] and not detectados["melhorias"] and not detectados["encantos"]:
        return []

    up = doc.get("system", {}).get("upgrades") if isinstance(doc.get("system"), dict) else {}
    if not isinstance(up, dict):
        up = {}

    faltando: list[str] = []
    mat = detectados["material"]
    if mat and not str(up.get("materialEspecial1", "")).strip() and not up.get("material"):
        faltando.append(f"materialEspecial1='{mat}'")

    mel_exist = {str(up.get(f"melhoria{i}", "")).strip() for i in range(1, 5)}
    if not up.get("improvement"):
        for mel in detectados["melhorias"]:
            if mel not in mel_exist:
                faltando.append(f"melhoria='{mel}'")

    enc_exist = {str(up.get(f"encanto{i}", "")).strip() for i in range(1, 4)}
    if not up.get("enchantment"):
        for enc in detectados["encantos"]:
            if enc not in enc_exist:
                faltando.append(f"encanto='{enc}'")

    return faltando
