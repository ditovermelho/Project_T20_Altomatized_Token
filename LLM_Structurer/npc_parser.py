"""
Parser determinístico em CPU de statblocks de Ameaças (NPCs) T20 para Foundry VTT v14.

Inclui reset total do template (evitando vazamentos de Aucharai/abissal) e injeção automática
de habilidades de Tipo/Subtipo de criatura (Construto, Morto-Vivo, Lefeu, Gênio, etc.).

Módulo extraído de `LLM_Structurer/structurer.py`.
"""

from __future__ import annotations

import functools
import json
import re
import unicodedata
from typing import Any

try:
    from asset_resolver import slugify
    from config import ROOT_DIR
except ImportError:
    from LLM_Structurer.asset_resolver import slugify
    from LLM_Structurer.config import ROOT_DIR


@functools.lru_cache(maxsize=1)
def _carregar_tipos_criaturas() -> dict[str, Any]:
    caminho = ROOT_DIR / "parasita_aleatorio" / "data" / "tipos_criaturas_t20.json"
    if not caminho.exists():
        return {}
    try:
        return json.loads(caminho.read_text(encoding="utf-8")).get("tipos_e_subtipos", {})
    except Exception:
        return {}


MAPA_TIPOS_DANO_T20: dict[str, str] = {
    "acido": "acido",
    "corte": "corte",
    "eletricidade": "eletricidade",
    "essencia": "essencia",
    "fogo": "fogo",
    "frio": "frio",
    "impacto": "impacto",
    "luz": "luz",
    "psiquico": "psiquico",
    "perfuracao": "perfuracao",
    "trevas": "trevas",
}

TAMANHO_TOKEN_T20: dict[str, int] = {
    "min": 1,
    "peq": 1,
    "med": 1,
    "gra": 2,
    "eno": 3,
    "col": 4,
}

_ATR_VAL = r"(?:[+\-\u2013\u2014\u2212]?\d+|[\-\u2013\u2014\u2212])"
_HAB_STARTERS = (
    r"O|A|Os|As|Um|Uma|Quando|Sempre|Enquanto|Se|Cada|Todas?|No|Na|Com|Para|Você|"
    r"Criaturas|Aliados|Inimigos|Ao|Como|Mordida|Garra|Pancada|Testes|Dano|"
    r"Contra|Qualquer|Quaisquer|Até|Caso|Durante|Após|Em|Por|Além|Seu|Sua|Seus|Suas|Este|Esta|Peçonha|Veneno|[+\-]\d+d\d+"
)


def sanitizar_descricao_visual_npc(nome: str, tipo_vis: str, desc_vis_sug: str) -> str:
    """
    Limpa `descricao_visual` para fila de imagens de NPCs: deshifeniza, descarta legendas
    repetidas (ex.: 'Coruja Coruja engenhoca engenhoca') e fragmentos de habilidades de outras
    criaturas, caindo para um fallback visual limpo e truncado em limite de palavra.
    """
    fallback = f"Retrato de fantasia medieval de {nome}, {tipo_vis}, pintura digital detalhada"
    sug = re.sub(r"([A-Za-zÀ-ÿ])-\s+([a-zà-ÿ])", r"\1\2", str(desc_vis_sug or "").strip())
    sug = re.sub(r"\s+", " ", sug).strip()
    if len(sug) < 25:
        return fallback[:220]
    # Rejeita legendas duplicadas (1 palavra ou frase multi-palavra espelhada)
    if re.search(
        r"\b([A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç]{3,})\s+\1\b|"
        r"\b([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç'’\-]{2,}(?:\s+[A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'’\-]{2,}){1,3})\s+\2\b",
        sug,
        re.IGNORECASE,
    ):
        return fallback[:220]
    # Rejeita fragmentos de habilidades/regras (ex.: "Empatia Selvagem O grifo-rei pode usar Adestramento...")
    if re.match(
        r"^[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç'’\-]+(?:\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç'’\-]+){1,3}\s+(?:O|A|Os|As|Quando|Sempre|Se|Enquanto|Cada)\b",
        sug,
    ) or re.search(
        r"\b(?:pode\s+usar|adestramento|teste\s+de|cd\s+\d+|pontos?\s+de\s+vida|pontos?\s+de\s+mana|rodada|a[çc][ãa]o\s+(?:padr[ãa]o|movimento|livre|completa|rea[çc][ãa]o))\b",
        sug,
        re.IGNORECASE,
    ):
        return fallback[:220]
    desc_final = f"Retrato de fantasia medieval de {nome} ({tipo_vis}): {sug}"
    if len(desc_final) > 220:
        desc_final = desc_final[:220].rsplit(" ", 1)[0].rstrip(" ,;:-")
    return desc_final


def _parse_int_t20(txt: str) -> int:
    limpo = (
        str(txt or "")
        .replace(".", "")
        .replace("–", "-")
        .replace("—", "-")
        .replace("−", "-")
        .replace("+", "")
        .strip()
    )
    m = re.search(r"-?\d+", limpo)
    return int(m.group(0)) if m else 0


def _limpar_texto_statblock(texto: str) -> str:
    """Remove legendas duplicadas de arte (1 ou multi-palavra) e deshifeniza quebras de linha do PDF."""
    limpo = re.sub(
        r"\b([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-zà-ÿ]+)\s+\1\s+(de|da|do|das|dos)\s+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-zà-ÿ]+)\s+\2\s+\3\b",
        "",
        texto,
    )
    # Sombra tipográfica palavra-a-palavra: "Pileus Pileus colosso colosso", "Piratas Piratas condenados condenados"
    limpo = re.sub(
        r"\b([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç'’\-]{2,})\s+\1\s+([A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'’\-]{3,})\s+\2\b",
        "",
        limpo,
        flags=re.IGNORECASE,
    )
    # Sombra tipográfica frase-a-frase: "Falsa vidente Falsa vidente", "Couatl das trevas Couatl das trevas"
    limpo = re.sub(
        r"\b([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç'’\-]{2,}(?:\s+[A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'’\-]{2,}){1,3})\s+\1\b",
        "",
        limpo,
        flags=re.IGNORECASE,
    )
    limpo = re.sub(
        r"(?m)^\s*([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'’\- ]{2,40}?)\s+\1\s*$",
        "",
        limpo,
    )
    limpo = re.sub(r"([A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç])-\s+([a-záéíóúâêôãõç])", r"\1\2", limpo)
    return limpo


def _extrair_rd_cabecalho(texto_limpo: str, tracos: dict[str, Any]) -> None:
    """Extrai RD geral e RD por tipo de dano exclusivamente do cabeçalho (Defesa ... Pontos de Vida)."""
    m_cab = re.search(r"Defesa\s+\d+.*?(?=Pontos\s+de\s+Vida\b)", texto_limpo, re.IGNORECASE | re.DOTALL)
    if not m_cab:
        return
    cab = re.sub(r"[•·]+", " ", m_cab.group(0))
    cab = re.sub(r"\s+", " ", cab).strip()
    res_map = tracos.get("resistencias")
    if not isinstance(res_map, dict):
        return

    m_rd = re.search(r"redu[çc][ãa]o\s+de\s+dano\s+(\d+)\b(?!/)", cab, re.IGNORECASE)
    if m_rd and isinstance(res_map.get("dano"), dict):
        res_map["dano"]["base"] = int(m_rd.group(1))

    for m_elem in re.finditer(
        r"redu[çc][ãa]o\s+de\s+(?:dano\s+de\s+)?([a-zà-ÿ,\s]+?)\s+(\d+)\b",
        cab,
        re.IGNORECASE,
    ):
        tipos_raw = unicodedata.normalize("NFKD", m_elem.group(1)).encode("ascii", "ignore").decode("ascii").lower()
        valor = int(m_elem.group(2))
        for tok in re.split(r"\s*(?:,|\be\b)\s*", tipos_raw):
            chave = MAPA_TIPOS_DANO_T20.get(tok.strip())
            if chave and isinstance(res_map.get(chave), dict):
                res_map[chave]["base"] = valor


def preencher_statblock_npc_cpu(doc_foundry: dict[str, Any], texto_limpo: str) -> None:
    """
    Zera TODOS os dados residuais do template NPC (ex.: Aucharai/abissal) e preenche
    a ficha T20 diretamente em CPU a partir do statblock limpo.
    """
    if str(doc_foundry.get("type", "")).lower() != "npc" or not texto_limpo:
        return
    sys_obj = doc_foundry.setdefault("system", {})
    attrs = sys_obj.setdefault("attributes", {})
    det = sys_obj.setdefault("detalhes", {})
    atrs = sys_obj.setdefault("atributos", {})
    pers = sys_obj.setdefault("pericias", {})
    tracos = sys_obj.setdefault("tracos", {})

    # 1. RESET TOTAL de campos específicos herdados do template (evita vazamento de Aucharai/abissal)
    doc_foundry["items"] = []
    doc_foundry["effects"] = []
    det["raca"] = ""
    det["tipo"] = "mon"
    det["divindade"] = ""
    det["equipamento"] = ""
    det["resistencias"] = ""
    det["tesouro"] = "Nenhum."
    det["role"] = "solo"
    det["origem"] = ""
    det["movimento"] = ""
    det["ataquescac"] = ""
    det["ataquesad"] = ""

    attrs["nd"] = ""
    det["nd"] = ""
    attrs["cd"] = 10
    attrs.setdefault("pv", {}).update({"value": 1, "min": 0, "max": 1, "temp": 0})
    attrs.setdefault("pm", {}).update({"value": 0, "min": 0, "max": 0, "temp": 0})
    attrs.setdefault("defesa", {}).update({"base": 10, "value": 10, "outros": 0, "pda": 0, "bonus": []})
    attrs["sentidos"] = {"value": [], "custom": ""}
    mov = attrs.setdefault("movement", {})
    for mv_k in ("walk", "fly", "swim", "climb", "burrow"):
        mov.setdefault(mv_k, {})["base"] = 0
        mov[mv_k]["bonus"] = []

    tracos["ic"] = {"value": [], "custom": ""}
    for res_obj in (tracos.get("resistencias") or {}).values():
        if isinstance(res_obj, dict):
            res_obj["value"] = 0
            res_obj["base"] = 0
            res_obj["imunidade"] = False
            res_obj["vulnerabilidade"] = False
            res_obj["bonus"] = []

    for sigla in ("for", "des", "con", "int", "sab", "car"):
        atr_obj = atrs.setdefault(sigla, {})
        atr_obj["value"] = 0
        atr_obj["base"] = 0
        atr_obj["racial"] = 0
        atr_obj["bonus"] = 0

    for p_obj in pers.values():
        if isinstance(p_obj, dict):
            p_obj["outros"] = 0
            p_obj["treinado"] = False
            if "bonus" in p_obj and isinstance(p_obj["bonus"], list):
                p_obj["bonus"] = []

    # 2. PREENCHIMENTO DETERMINÍSTICO A PARTIR DO STATBLOCK
    m_nd = re.search(r"\bND\s+([0-9/]+|S\+?)(?=[*\s]|$)", texto_limpo[:400], re.IGNORECASE) or re.search(
        r"(?m)^ND\s+([0-9/]+|S\+?)(?=[*\s]|$)", texto_limpo, re.IGNORECASE
    )
    if m_nd:
        nd_val = m_nd.group(1).strip().upper()
        det["nd"] = nd_val
        attrs["nd"] = nd_val

    m_pv = re.search(r"Pontos\s+de\s+Vida\s+([\d.]+)", texto_limpo, re.IGNORECASE)
    if m_pv:
        pv = _parse_int_t20(m_pv.group(1))
        attrs["pv"]["value"] = pv
        attrs["pv"]["max"] = pv

    m_pm = re.search(
        r"Pontos\s+de\s+Mana\s+(?:(\d+)\s*d\s*(\d+)(?:\s*([+\-\u2013\u2014\u2212])\s*(\d+))?|([\d.]+))",
        texto_limpo,
        re.IGNORECASE,
    )
    if m_pm:
        if m_pm.group(1) and m_pm.group(2):
            qtd_d, faces_d = int(m_pm.group(1)), int(m_pm.group(2))
            pm = int(qtd_d * (faces_d + 1) / 2)
            if m_pm.group(3) and m_pm.group(4):
                sinal = -1 if m_pm.group(3) in ("-", "–", "—", "−") else 1
                pm = max(0, pm + sinal * int(m_pm.group(4)))
        else:
            pm = _parse_int_t20(m_pm.group(5))
        attrs["pm"]["value"] = pm
        attrs["pm"]["max"] = pm

    m_def = re.search(r"Defesa\s+(\d+)", texto_limpo)
    defesa_pdf = int(m_def.group(1)) if m_def else None

    m_cd = re.search(r"\bCD\s+(\d+)\b", texto_limpo)
    if m_cd:
        attrs["cd"] = int(m_cd.group(1))

    # Deslocamento
    m_desl = re.search(r"Deslocamento\s+([^\n]+)", texto_limpo)
    if m_desl:
        dl = m_desl.group(1).strip()
        det["movimento"] = dl
        m_walk = re.search(r"(?:^|,\s*)(\d+)m\b", dl)
        if m_walk:
            mov["walk"]["base"] = int(m_walk.group(1))
        for pad, mk in [(r"voo\s+(\d+)m", "fly"), (r"nata[çc][ãa]o\s+(\d+)m", "swim"), (r"escalada\s+(\d+)m", "climb"), (r"escava[çc][ãa]o\s+(\d+)m", "burrow")]:
            mm = re.search(pad, dl, re.IGNORECASE)
            if mm:
                mov[mk]["base"] = int(mm.group(1))

    # Sentidos
    linha_ini = re.search(r"Iniciativa[^\n]+", texto_limpo)
    if linha_ini:
        li_low = linha_ini.group(0).lower()
        sent = []
        if "visão no escuro" in li_low or "visao no escuro" in li_low:
            sent.append("escuro")
        if "visão na penumbra" in li_low or "visao na penumbra" in li_low:
            sent.append("penumbra")
        if "faro" in li_low:
            sent.append("faro")
        if "percepção às cegas" in li_low or "percepcao as cegas" in li_low:
            sent.append("cegas")
        attrs["sentidos"]["value"] = sent

    # Redução de dano geral e por tipo (restrita ao cabeçalho Defesa ... Pontos de Vida)
    _extrair_rd_cabecalho(texto_limpo, tracos)

    # Salvaguardas e Iniciativa/Percepção
    for rotulo, chave in [("Iniciativa", "inic"), ("Percepção", "perc"), ("Fort", "fort"), ("Ref", "refl"), ("Von", "vont")]:
        m_p = re.search(rf"\b{rotulo}\s+([+\-\u2013\u2014\u2212]?\d+)", texto_limpo)
        if m_p:
            pers.setdefault(chave, {})["outros"] = _parse_int_t20(m_p.group(1))

    # Atributos (suporta sinal menos Unicode U+2212 '−' e traço isolado como 0)
    m_atr = re.search(
        rf"For\s+({_ATR_VAL}),\s*Des\s+({_ATR_VAL}),\s*Con\s+({_ATR_VAL}),\s*Int\s+({_ATR_VAL}),\s*Sab\s+({_ATR_VAL}),\s*Car\s+({_ATR_VAL})",
        texto_limpo,
    )
    if m_atr:
        for idx_a, sigla in enumerate(["for", "des", "con", "int", "sab", "car"], start=1):
            val_atr = _parse_int_t20(m_atr.group(idx_a))
            atr_obj = atrs.setdefault(sigla, {})
            atr_obj["value"] = val_atr
            atr_obj["base"] = val_atr
            atr_obj["racial"] = 0
            atr_obj["bonus"] = 0

    # Defesa no tormenta20 v1.6.7 soma defesa.base + des.value
    if defesa_pdf is not None:
        des_val = atrs.get("des", {}).get("value", 0)
        attrs["defesa"]["base"] = defesa_pdf - des_val
        attrs["defesa"]["value"] = defesa_pdf

    # Tipo, Subtipo (raca) e Tamanho — aceita (subtipo) antes OU depois do tamanho (ex.: "Espírito Médio (salamandra)")
    m_tam = re.search(
        r"(?m)^(Animal|Construto|Esp[íi]rito|Humanoide|Monstro|Morto-?vivo)(?:\s*\(([^)\n]+)\))?\s+(Min[úu]scul[oa]|Pequen[oa]|M[ée]di[oa]|Grande|Enorme|Colossal)(?:\s*\(([^)\n]+)\))?",
        texto_limpo,
    )
    if m_tam:
        tipo_raw = unicodedata.normalize("NFKD", m_tam.group(1)).encode("ascii", "ignore").decode("ascii").lower()
        mapa_tipo = {"animal": "ani", "construto": "con", "espirito": "esp", "humanoide": "hum", "monstro": "mon", "morto-vivo": "mor", "mortovivo": "mor"}
        det["tipo"] = mapa_tipo.get(tipo_raw, "mon")
        det["raca"] = (m_tam.group(2) or m_tam.group(4) or "").strip()
        mapa_tam = {
            "minusculo": "min", "minuscula": "min", "pequeno": "peq", "pequena": "peq",
            "medio": "med", "media": "med", "grande": "gra", "enorme": "eno", "colossal": "col",
        }
        tam_norm = unicodedata.normalize("NFKD", m_tam.group(3)).encode("ascii", "ignore").decode("ascii").lower()
        tracos["tamanho"] = mapa_tam.get(tam_norm, "med")

    # Sincroniza prototypeToken (nome e dimensões conforme tamanho) para evitar vazamento do template Aucharai
    if isinstance(doc_foundry.get("prototypeToken"), dict):
        pt = doc_foundry["prototypeToken"]
        if doc_foundry.get("name"):
            pt["name"] = doc_foundry["name"]
        dim_tok = TAMANHO_TOKEN_T20.get(str(tracos.get("tamanho", "med")), 1)
        pt["width"] = dim_tok
        pt["height"] = dim_tok

    # Deshifeniza, remove legendas repetidas e desfaz quebras de linha artificiais do PDF
    texto_sanitizado = _limpar_texto_statblock(texto_limpo)
    texto_unwrapped = re.sub(r"([,(a-zà-ÿ0-9;])\n+(?=[A-Za-zÀ-ÿ0-9(T])", r"\1 ", texto_sanitizado)
    texto_unwrapped = re.sub(r"\s{2,}", " ", texto_unwrapped)

    # Perícias extras da linha "Perícias ..." (multilinha sobre texto_unwrapped, até Equipamento/Tesouro)
    mapa_per = {
        "acrobacia": "acro", "adestramento": "ades", "atletismo": "atle", "atuacao": "atua",
        "cavalgar": "cava", "conhecimento": "conh", "cura": "cura", "diplomacia": "dipl",
        "enganacao": "enga", "furtividade": "furt", "guerra": "guer", "intimidacao": "inti",
        "intuicao": "intu", "investigacao": "inve", "jogatina": "joga", "ladinagem": "ladi",
        "luta": "luta", "misticismo": "mist", "nobreza": "nobr", "pilotagem": "pilo",
        "pontaria": "pont", "religiao": "reli", "sobrevivencia": "sobr",
    }
    m_pers = re.search(r"\bPer[íi]cias\s+([^\n]+?)(?=\s*(?:Equipamento|Tesouro)\b|\n|$)", texto_unwrapped)
    if m_pers:
        p_norm = unicodedata.normalize("NFKD", m_pers.group(1)).encode("ascii", "ignore").decode("ascii").lower()
        for nm_p, cod_p in mapa_per.items():
            mp = re.search(rf"\b{nm_p}\s+([+\-\u2013\u2014\u2212]?\d+)", p_norm)
            if mp and cod_p in pers:
                pers[cod_p]["outros"] = _parse_int_t20(mp.group(1))
                pers[cod_p]["treinado"] = True

    # Equipamento e Tesouro completo (usa texto_unwrapped e deshifeniza nomes próprios como Allihan-na -> Allihanna)
    m_eq = re.search(r"Equipamento\s+([^\n]+?)(?=\s*Tesouro\b|\n|$)", texto_unwrapped)
    if m_eq:
        eq_limpo = re.sub(r"([A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç])-\s+([a-záéíóúâêôãõç])", r"\1\2", m_eq.group(1))
        eq_limpo = re.sub(r"\bAllihan-na\b", "Allihanna", eq_limpo)
        det["equipamento"] = eq_limpo.strip(" .")

    m_tes = re.search(r"\bTesouro\s+([^\n]+)", texto_unwrapped)
    if m_tes:
        tes_val = re.split(r"\b(?:Parceiro|Familiar|Montaria)\b", m_tes.group(1))[0].strip()
        det["tesouro"] = tes_val or "Nenhum."

    # Limpa quebras indevidas de <p> e hífens partidos na biografia
    bio_val = str(det.get("biography", {}).get("value", "") or "")
    if bio_val:
        bio_limpa = re.sub(r"([a-zà-ÿ,])\s*</p>\s*<p>\s*([a-zà-ÿ])", r"\1 \2", bio_val)
        bio_limpa = re.sub(r"([A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç])-\s+([a-záéíóúâêôãõç])", r"\1\2", bio_limpa)
        det.setdefault("biography", {})["value"] = bio_limpa

    items = doc_foundry["items"]
    nomes_exist: set[str] = set()
    fim_ataques_pos = 0

    # Sub-bullets de ataques por forma (ex.: Lobisomens: "Corpo a Corpo Conforme sua forma... • Humanoide. Machado... • Híbrida. ... • Lobo. ...")
    m_formas = re.search(
        r"Corpo a Corpo\s+Conforme\s+sua\s+forma[^•]*?((?:•\s*[A-ZÁÉÍÓÚÂÊÔÃÕÇ][^•]+?\([^)]+\)[^•]*?\.\s*)+)",
        texto_unwrapped,
        re.IGNORECASE,
    )
    if m_formas:
        fim_ataques_pos = max(fim_ataques_pos, m_formas.end())
        bloco_formas = m_formas.group(1).strip()
        det["ataquescac"] = f"Conforme sua forma: {bloco_formas}"
        for m_bul in re.finditer(
            r"•\s*(?P<forma>[A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'’\- ]{1,24}?)\.\s*(?P<linha>[^•]+?)\.(?=\s|$)",
            bloco_formas,
        ):
            forma = m_bul.group("forma").strip()
            linha_f = m_bul.group("linha").strip()
            partes_f = re.split(r"(?<=\))\s*(?:,|(?:\s+(?:e|ou)\s+))\s*(?=[A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç])", linha_f)
            for parte in partes_f:
                parte = parte.strip(" .;")
                m_pf = re.match(r"^(?P<nome>[^+–—−-]+?)\s+(?P<bonus>[+\-–—−]\d+)\s*\((?P<dano>[^)]+)\)", parte)
                if not m_pf:
                    continue
                nome_base = re.sub(r"\s+", " ", m_pf.group("nome")).strip().capitalize()
                nome_arma = f"{nome_base} ({forma})"
                if not nome_base or slugify(nome_arma) in nomes_exist:
                    continue
                nomes_exist.add(slugify(nome_arma))
                items.append(
                    {
                        "name": nome_arma,
                        "type": "arma",
                        "img": "icons/svg/sword.svg",
                        "system": {
                            "description": {"value": f"<p>Corpo a Corpo ({forma}): {parte}.</p>", "chat": "", "unidentified": ""},
                            "ataque": _parse_int_t20(m_pf.group("bonus")),
                            "dano": m_pf.group("dano").split(",")[0].strip(),
                            "tipo": "natural",
                        },
                        "effects": [],
                    }
                )

    # Extrai ataques (Corpo a Corpo / À Distância) em itens `arma` separados + resumo em detalhes
    for rotulo_atk, campo_det in (("Corpo a Corpo", "ataquescac"), ("À Distância", "ataquesad")):
        if rotulo_atk == "Corpo a Corpo" and m_formas:
            continue
        m_atk = re.search(rf"{rotulo_atk}\s+((?:[^.\n]+?\([^)]+\)[^.\n]*))(?:\.|\n|$)", texto_unwrapped)
        if not m_atk:
            continue
        fim_ataques_pos = max(fim_ataques_pos, m_atk.end())
        linha_atk = m_atk.group(1).strip()
        det[campo_det] = linha_atk + "."
        partes_atk = re.split(r"(?<=\))\s*(?:,|(?:\s+e\s+))\s*(?=[A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç])", linha_atk)
        for parte in partes_atk:
            parte = parte.strip(" .;")
            m_p = re.match(r"^(?P<nome>[^+–—−-]+?)\s+(?P<bonus>[+\-–—−]\d+)\s*\((?P<dano>[^)]+)\)", parte)
            acerto_auto = False
            if not m_p:
                m_auto = re.match(
                    r"^(?P<nome>[^(\n]+?)\s*\((?P<dano>[^)]*acerto\s+autom[áa]tico[^)]*)\)",
                    parte,
                    re.IGNORECASE,
                )
                if not m_auto:
                    continue
                m_p = m_auto
                acerto_auto = True
            nome_arma = re.sub(r"\s+", " ", m_p.group("nome")).strip().capitalize()
            if not nome_arma or slugify(nome_arma) in nomes_exist:
                continue
            nomes_exist.add(slugify(nome_arma))
            dano_principal = m_p.group("dano").split(",")[0].strip()
            desc_arma = (
                f"<p>{rotulo_atk}: {parte}. <em>Acerto automático (não requer teste de ataque).</em></p>"
                if acerto_auto
                else f"<p>{rotulo_atk}: {parte}.</p>"
            )
            items.append(
                {
                    "name": nome_arma,
                    "type": "arma",
                    "img": "icons/svg/sword.svg",
                    "system": {
                        "description": {"value": desc_arma, "chat": "", "unidentified": ""},
                        "ataque": 0 if acerto_auto else _parse_int_t20(m_p.group("bonus")),
                        "dano": dano_principal,
                        "tipo": "natural",
                    },
                    "effects": [],
                }
            )

    # Extrai habilidades/poderes (inclusive inline logo após "Corpo a Corpo ...)." ou "Deslocamento ..." até "For ...")
    if fim_ataques_pos > 0:
        pos_ini_hab = fim_ataques_pos
    else:
        m_desl_end = re.search(
            r"Deslocamento\s+[^\n]+?(?=\s+(?:Pontos\s+de\s+Mana\b|[A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'’\- ]{1,36}?\s*\((?:Padrão|Movimento|Livre|Completa|Reação))|\n|$)",
            texto_unwrapped,
        )
        pos_ini_hab = m_desl_end.end() if m_desl_end else 0
    m_for = re.search(rf"\bFor\s+{_ATR_VAL},\s*Des\s+", texto_unwrapped)
    pos_fim_hab = m_for.start() if m_for else len(texto_unwrapped)
    if pos_ini_hab < pos_fim_hab:
        bloco_habs = texto_unwrapped[pos_ini_hab:pos_fim_hab].strip()
        bloco_habs = re.sub(r"\.\s+e\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])", ".\n", bloco_habs)
        bloco_habs = re.sub(
            rf"(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'’\- ]{{1,36}}(?:\s*\((?:Padrão|Movimento|Livre|Completa|Reação)[^)]*\)|\s+(?:{_HAB_STARTERS})(?:\b|(?=\s|\.|,))))",
            "\n",
            bloco_habs,
        )
        for parag in re.split(r"\n+", bloco_habs):
            parag = parag.strip()
            if len(parag) < 10 or parag.startswith(("Pontos de", "Defesa ", "Iniciativa ", "Corpo a Corpo", "À Distância", "ND ", "Deslocamento")):
                continue
            m_h = re.match(
                rf"^(?P<hname>[A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'’\- ]{{1,38}}?)(?:\s*\((?P<exec>Padrão|Movimento|Livre|Completa|Reação)[^)]*\))?\s+(?P<desc>(?:{_HAB_STARTERS})(?:\b|(?=\s|\.|,)).*)$",
                parag,
            )
            if not m_h:
                continue
            hname = m_h.group("hname").strip(" .:-")
            hname = re.sub(r"^(?:([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç'’\-]+)\s+)\1+\s*", "", hname).strip(" .:-")
            if not hname or slugify(hname) in nomes_exist:
                continue
            nomes_exist.add(slugify(hname))
            exec_txt = (m_h.group("exec") or "passivo").lower()
            items.append(
                {
                    "name": hname,
                    "type": "poder",
                    "img": "icons/svg/aura.svg",
                    "system": {
                        "description": {"value": f"<p>{parag}</p>", "chat": "", "unidentified": ""},
                        "tipo": "ability",
                        "ativacao": {"execucao": exec_txt, "custo": 0},
                    },
                    "effects": [],
                }
            )


def injetar_habilidades_tipo_criatura(doc_foundry: dict[str, Any], texto_limpo: str) -> None:
    """Garante que toda ameaça (npc) tenha em sua ficha todas as habilidades de seu Tipo/Subtipo (ex.: Lefeu, Construto, Morto-Vivo, Gênio, Bando, Enxame)."""
    if str(doc_foundry.get("type", "")).lower() != "npc":
        return
    catalogo = _carregar_tipos_criaturas()
    if not catalogo:
        return

    detalhes = doc_foundry.get("system", {}).get("detalhes", {}) if isinstance(doc_foundry.get("system"), dict) else {}
    tipo_raw = str(detalhes.get("tipo", "") or "").strip().lower()
    raca_raw = str(detalhes.get("raca", "") or "").strip()

    # Restringe a busca ao cabeçalho antes de 'Iniciativa' (evita falsos positivos no corpo de habilidades)
    m_ini = re.search(r"\bIniciativa\b", texto_limpo or "")
    cabecalho_tipo = (texto_limpo[: m_ini.start()] if m_ini else (texto_limpo or "")[:200]).strip()
    m_pv = re.search(r"\bPontos\s+de\s+Vida\b", texto_limpo or "")
    cabecalho_defesa = (texto_limpo[: m_pv.start()] if m_pv else cabecalho_tipo).strip()

    cab_tipo_norm = slugify(cabecalho_tipo)
    subtipo_norm = slugify(f"{raca_raw} {cabecalho_tipo}")
    defesa_norm = slugify(f"{raca_raw} {cabecalho_defesa}")

    chaves_detectadas: list[str] = []
    if tipo_raw == "con" or re.search(r"(^|_)construto(_|$)", cab_tipo_norm):
        chaves_detectadas.append("construto")
    if tipo_raw == "mor" or re.search(r"(^|_)morto_vivos?(_|$)", cab_tipo_norm):
        chaves_detectadas.append("morto-vivo")

    mapa_subtipos = {
        "lefeu": ["lefeu"],
        "genio": ["genio", "genios"],
        "dragao": ["dragao", "dragoes"],
        "elemental": ["elemental", "elementais"],
        "bando": ["bando"],
        "enxame": ["enxame"],
    }
    for chave, termos in mapa_subtipos.items():
        if any(re.search(rf"(^|_){t}(_|$)", subtipo_norm) for t in termos):
            chaves_detectadas.append(chave)
    if re.search(r"(^|_)incorpore[oa](_|$)", defesa_norm):
        chaves_detectadas.append("incorporeo")

    if not chaves_detectadas:
        return

    items = doc_foundry.setdefault("items", [])
    nomes_existentes = {slugify(str(it.get("name", ""))) for it in items if isinstance(it, dict)}
    tracos = doc_foundry.setdefault("system", {}).setdefault("tracos", {})
    ic_val = tracos.setdefault("ic", {}).setdefault("value", [])

    for chave in chaves_detectadas:
        info = catalogo.get(chave, {})
        for hab in info.get("habilidades", []):
            nome_hab = str(hab.get("nome", "")).strip()
            if not nome_hab or slugify(nome_hab) in nomes_existentes:
                continue
            items.append(
                {
                    "name": nome_hab,
                    "type": "poder",
                    "img": "icons/svg/aura.svg",
                    "system": {
                        "description": {"value": str(hab.get("descricao", "")), "chat": "", "unidentified": ""},
                        "tipo": "ability",
                        "subtipo": info.get("label", chave.title()),
                        "ativacao": {"execucao": str(hab.get("execucao", "passivo")), "custo": 0},
                    },
                    "effects": [],
                }
            )
            nomes_existentes.add(slugify(nome_hab))
        for im in info.get("imunidades_condicao", []):
            if isinstance(ic_val, list) and im not in ic_val:
                ic_val.append(im)
