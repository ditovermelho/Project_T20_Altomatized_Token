import argparse
import functools
import json
import os
import re
import sys
import time
import unicodedata
from pathlib import Path
from typing import Any
from urllib.parse import quote

_PROJECT_ROOT_FOR_QA = str(Path(__file__).resolve().parent.parent)
if _PROJECT_ROOT_FOR_QA not in sys.path:
    sys.path.insert(0, _PROJECT_ROOT_FOR_QA)
from qa_assets.upgrades_t20 import auto_aplicar_upgrades_item
from qa_assets.validar_foundry import auto_configurar_efeitos_documento

from config import (
    DEFAULT_CASE,
    DEFAULT_FOUNDRY_TYPE,
    DEFAULT_ICONS_PATH,
    DEFAULT_MODEL,
    DEFAULT_PACK,
    IMAGE_QUEUE_DIR,
    MANIFEST_PATH,
    OLLAMA_BASE_URL,
    OUTPUT_FOUNDRY_DIR,
    REGRAS_DIR,
    ROOT_DIR,
    TEMPLATES_PACKS_DIR,
)
from item_handlers import (
    carregar_packs_do_modulo,
    carregar_regras_caso,
    indexar_templates,
    montar_documento_foundry,
    normalizar_nome_registro,
)
from ollama_client import OllamaClient


def slugify(texto: str) -> str:
    norm = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", "_", norm.lower()).strip("_")
    return slug or "item_sem_nome"


@functools.lru_cache(maxsize=1)
def _carregar_tipos_criaturas() -> dict[str, Any]:
    caminho = ROOT_DIR / "parasita_aleatorio" / "data" / "tipos_criaturas_t20.json"
    if not caminho.exists():
        return {}
    try:
        return json.loads(caminho.read_text(encoding="utf-8")).get("tipos_e_subtipos", {})
    except Exception:
        return {}


def _chave_token(texto: str) -> str:
    """Chave normalizada sem apóstrofos, hífens ou caracteres CP850 para casar tokens oficiais."""
    limpo = (
        str(texto or "")
        .replace("╞", "a")
        .replace("╡", "a")
        .replace("’", "")
        .replace("'", "")
        .replace("-", " ")
    )
    norm = unicodedata.normalize("NFKD", limpo).encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", " ", norm).strip()


def indexar_tokens_existentes(pasta_tokens: Path | None) -> dict[str, str]:
    """
    Indexa tokens já existentes em Data/modules/t20-extras/img/Tokens e
    Extraidas dos Livros/<Livro> por chave normalizada (sem prefixo 'Token G - ' ou numérico).
    """
    indice: dict[str, str] = {}
    if not pasta_tokens or not pasta_tokens.exists():
        return indice
    exts = {".webp", ".png", ".jpg", ".jpeg"}

    # 1. Tokens oficiais (prioridade máxima)
    for arq in sorted(pasta_tokens.rglob("*")):
        if arq.is_file() and arq.suffix.lower() in exts:
            rel = arq.relative_to(pasta_tokens).as_posix()
            rel_enc = "/".join(quote(seg, safe="") for seg in rel.split("/"))
            url = f"modules/t20-extras/img/Tokens/{rel_enc}"
            stem_fix = arq.stem.replace("╞", "a").replace("╡", "a")
            indice.setdefault(_chave_token(stem_fix), url)
            limpo = re.sub(r"^(?:token\s*[a-z]?\s*-\s*|\d+\s*-\s*)", "", stem_fix, flags=re.IGNORECASE).strip()
            if limpo:
                indice.setdefault(_chave_token(limpo), url)

    # 2. Ilustrações já extraídas em Extraidas dos Livros/ (se irmã de Tokens/)
    pasta_extraidas = pasta_tokens.parent / "Extraidas dos Livros"
    if pasta_extraidas.exists():
        for arq in sorted(pasta_extraidas.rglob("*.webp")):
            if arq.is_file():
                rel = arq.relative_to(pasta_extraidas).as_posix()
                rel_enc = "/".join(quote(seg, safe="") for seg in rel.split("/"))
                url = f"modules/t20-extras/img/Extraidas%20dos%20Livros/{rel_enc}"
                indice.setdefault(_chave_token(arq.stem.replace("_", " ")), url)

    return indice


def resolver_token_existente(nome: str, tokens_existentes: dict[str, str]) -> str | None:
    """
    Resolve token oficial por:
      1) correspondência exata (ignorando apóstrofos ’/', hífens e acentos);
      2) variação de consoante dobrada (ex.: Pakk -> Pak);
      3) prefixo de palavras mais longo de família (ex.: 'Gnoll Xamã de Marah' -> 'Gnoll Xamã',
         'Goblin de Ferro Mark II' -> 'Goblin de Ferro', 'Bugbear Sentinela' -> 'Bugbear').
    """
    if not tokens_existentes:
        return None
    chave = _chave_token(nome)
    if not chave:
        return None
    if chave in tokens_existentes:
        return tokens_existentes[chave]

    # 2. Variação de consoante dobrada no final/meio (ex.: pakk -> pak)
    chave_sem_duplas = re.sub(r"([a-z])\1+", r"\1", chave)
    for k, url in tokens_existentes.items():
        if len(k) >= 3 and re.sub(r"([a-z])\1+", r"\1", k) == chave_sem_duplas:
            return url

    # 3. Prefixo mais longo por fronteira de palavra (ex.: "gnoll xama de marah" -> "gnoll xama")
    palavras = chave.split()
    for tam in range(len(palavras) - 1, 0, -1):
        pref = " ".join(palavras[:tam])
        if len(pref) >= 5 and pref in tokens_existentes:
            return tokens_existentes[pref]

    return None


def _parse_int_t20(txt: str) -> int:
    limpo = str(txt or "").replace(".", "").replace("–", "-").replace("—", "-").replace("+", "").strip()
    m = re.search(r"-?\d+", limpo)
    return int(m.group(0)) if m else 0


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
        atrs.setdefault(sigla, {})["value"] = 0

    for p_obj in pers.values():
        if isinstance(p_obj, dict):
            p_obj["outros"] = 0
            p_obj["treinado"] = False
            if "bonus" in p_obj and isinstance(p_obj["bonus"], list):
                p_obj["bonus"] = []

    # 2. PREENCHIMENTO DETERMINÍSTICO A PARTIR DO STATBLOCK
    m_nd = re.search(r"\bND\s+([0-9/]+|S\+?)(?=\s|$)", texto_limpo[:400]) or re.search(r"(?m)^ND\s+([0-9/]+|S\+?)\b", texto_limpo)
    if m_nd:
        det["nd"] = m_nd.group(1).strip()
        attrs["nd"] = m_nd.group(1).strip()

    m_pv = re.search(r"Pontos\s+de\s+Vida\s+([\d.]+)", texto_limpo)
    if m_pv:
        pv = _parse_int_t20(m_pv.group(1))
        attrs["pv"]["value"] = pv
        attrs["pv"]["max"] = pv

    m_pm = re.search(r"Pontos\s+de\s+Mana\s+([\d.]+)", texto_limpo)
    if m_pm:
        pm = _parse_int_t20(m_pm.group(1))
        attrs["pm"]["value"] = pm
        attrs["pm"]["max"] = pm

    m_def = re.search(r"Defesa\s+(\d+)", texto_limpo)
    if m_def:
        attrs["defesa"]["base"] = int(m_def.group(1))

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

    # Redução de dano geral
    m_rd = re.search(r"redu[çc][ãa]o\s+de\s+dano\s+(\d+)\b(?!/)", texto_limpo, re.IGNORECASE)
    if m_rd and isinstance(tracos.get("resistencias", {}).get("dano"), dict):
        tracos["resistencias"]["dano"]["base"] = int(m_rd.group(1))

    # Salvaguardas e Iniciativa/Percepção
    for rotulo, chave in [("Iniciativa", "inic"), ("Percepção", "perc"), ("Fort", "fort"), ("Ref", "refl"), ("Von", "vont")]:
        m_p = re.search(rf"\b{rotulo}\s+([+-–—]?\d+)", texto_limpo)
        if m_p:
            pers.setdefault(chave, {})["outros"] = _parse_int_t20(m_p.group(1))

    # Atributos (aceita '—' / '–' como 0)
    m_atr = re.search(
        r"For\s+([+-–—\d]+),\s*Des\s+([+-–—\d]+),\s*Con\s+([+-–—\d]+),\s*Int\s+([+-–—\d]+),\s*Sab\s+([+-–—\d]+),\s*Car\s+([+-–—\d]+)",
        texto_limpo,
    )
    if m_atr:
        for idx_a, sigla in enumerate(["for", "des", "con", "int", "sab", "car"], start=1):
            atrs.setdefault(sigla, {})["value"] = _parse_int_t20(m_atr.group(idx_a))

    # Perícias extras da linha "Perícias ..."
    mapa_per = {
        "acrobacia": "acro", "adestramento": "ades", "atletismo": "atle", "atuacao": "atua",
        "cavalgar": "cava", "conhecimento": "conh", "cura": "cura", "diplomacia": "dipl",
        "enganacao": "enga", "furtividade": "furt", "guerra": "guer", "intimidacao": "inti",
        "intuicao": "intu", "investigacao": "inve", "jogatina": "joga", "ladinagem": "ladi",
        "luta": "luta", "misticismo": "mist", "nobreza": "nobr", "pilotagem": "pilo",
        "pontaria": "pont", "religiao": "reli", "sobrevivencia": "sobr",
    }
    m_pers = re.search(r"Per[íi]cias\s+([^\n]+)", texto_limpo)
    if m_pers:
        p_norm = unicodedata.normalize("NFKD", m_pers.group(1)).encode("ascii", "ignore").decode("ascii").lower()
        for nm_p, cod_p in mapa_per.items():
            mp = re.search(rf"\b{nm_p}\s+([+-]?\d+)", p_norm)
            if mp and cod_p in pers:
                pers[cod_p]["outros"] = _parse_int_t20(mp.group(1))
                pers[cod_p]["treinado"] = True

    # Tipo, Subtipo (raca) e Tamanho
    m_tam = re.search(
        r"(?m)^(Animal|Construto|Esp[íi]rito|Humanoide|Monstro|Morto-?vivo)(?:\s*\(([^)\n]+)\))?\s+(Min[úu]scul[oa]|Pequen[oa]|M[ée]di[oa]|Grande|Enorme|Colossal)",
        texto_limpo,
    )
    if m_tam:
        tipo_raw = unicodedata.normalize("NFKD", m_tam.group(1)).encode("ascii", "ignore").decode("ascii").lower()
        mapa_tipo = {"animal": "ani", "construto": "con", "espirito": "esp", "humanoide": "hum", "monstro": "mon", "morto-vivo": "mor", "mortovivo": "mor"}
        det["tipo"] = mapa_tipo.get(tipo_raw, "mon")
        det["raca"] = (m_tam.group(2) or "").strip()
        mapa_tam = {
            "minusculo": "min", "minuscula": "min", "pequeno": "peq", "pequena": "peq",
            "medio": "med", "media": "med", "grande": "gra", "enorme": "eno", "colossal": "col",
        }
        tam_norm = unicodedata.normalize("NFKD", m_tam.group(3)).encode("ascii", "ignore").decode("ascii").lower()
        tracos["tamanho"] = mapa_tam.get(tam_norm, "med")

    # Equipamento e Tesouro (para antes de "Parceiro" para não vazar texto de parceiro no Tesouro)
    m_eq = re.search(r"Equipamento\s+([^\n.]+(?:\.[^.\n]+)?)", texto_limpo)
    if m_eq:
        det["equipamento"] = m_eq.group(1).split("Tesouro")[0].strip(" .")

    m_tes = re.search(r"Tesouro\s+([^\n]+)", texto_limpo)
    if m_tes:
        tes_val = re.split(r"\bParceiro\b", m_tes.group(1))[0].strip()
        det["tesouro"] = tes_val or "Nenhum."

    # Desfaz quebras de linha artificiais do PDF no meio de frases/parênteses antes de parsear ataques/habilidades
    texto_unwrapped = re.sub(r"([,(a-zà-ÿ0-9])\n+(?=[a-zà-ÿ0-9(])", r"\1 ", texto_limpo)
    texto_unwrapped = re.sub(r"\s{2,}", " ", texto_unwrapped)

    # Limpa quebras indevidas de <p> na biografia
    bio_val = str(det.get("biography", {}).get("value", "") or "")
    if bio_val:
        bio_limpa = re.sub(r"([a-zà-ÿ,])\s*</p>\s*<p>\s*([a-zà-ÿ])", r"\1 \2", bio_val)
        det.setdefault("biography", {})["value"] = bio_limpa

    items = doc_foundry["items"]
    nomes_exist: set[str] = set()
    fim_ataques_pos = 0

    # Extrai ataques (Corpo a Corpo / À Distância) em itens `arma` separados + resumo em detalhes
    for rotulo_atk, campo_det in (("Corpo a Corpo", "ataquescac"), ("À Distância", "ataquesad")):
        m_atk = re.search(rf"{rotulo_atk}\s+((?:[^.\n]+?\([^)]+\)[^.\n]*))(?:\.|\n|$)", texto_unwrapped)
        if not m_atk:
            continue
        fim_ataques_pos = max(fim_ataques_pos, m_atk.end())
        linha_atk = m_atk.group(1).strip()
        det[campo_det] = linha_atk + "."
        partes_atk = re.split(r"(?<=\))\s*(?:,|(?:\s+e\s+))\s*(?=[A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç])", linha_atk)
        for parte in partes_atk:
            parte = parte.strip(" .;")
            m_p = re.match(r"^(?P<nome>[^+–—-]+?)\s+(?P<bonus>[+-]\d+)\s*\((?P<dano>[^)]+)\)", parte)
            if not m_p:
                continue
            nome_arma = re.sub(r"\s+", " ", m_p.group("nome")).strip().capitalize()
            if not nome_arma or slugify(nome_arma) in nomes_exist:
                continue
            nomes_exist.add(slugify(nome_arma))
            items.append(
                {
                    "name": nome_arma,
                    "type": "arma",
                    "img": "icons/svg/sword.svg",
                    "system": {
                        "description": {"value": f"<p>{rotulo_atk}: {parte}.</p>", "chat": "", "unidentified": ""},
                        "ataque": _parse_int_t20(m_p.group("bonus")),
                        "dano": m_p.group("dano").split(",")[0].strip(),
                        "tipo": "natural",
                    },
                    "effects": [],
                }
            )

    # Extrai habilidades/poderes (inclusive inline logo após "Corpo a Corpo ...)." até "For ...")
    if fim_ataques_pos > 0:
        pos_ini_hab = fim_ataques_pos
    else:
        m_desl_end = re.search(r"Deslocamento\s+[^\n]+", texto_unwrapped)
        pos_ini_hab = m_desl_end.end() if m_desl_end else 0
    m_for = re.search(r"\bFor\s+[+-–—\d]+,\s*Des\s+", texto_unwrapped)
    pos_fim_hab = m_for.start() if m_for else len(texto_unwrapped)
    if pos_ini_hab < pos_fim_hab:
        bloco_habs = texto_unwrapped[pos_ini_hab:pos_fim_hab].strip()
        bloco_habs = re.sub(r"\.\s+e\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])", ".\n", bloco_habs)
        # Quebra habilidades inline que começam após ponto final com "Título (Execução)" ou "Título O/A/Quando/Sempre..."
        bloco_habs = re.sub(
            r"(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'’\- ]{1,36}(?:\s*\((?:Padrão|Movimento|Livre|Completa|Reação)[^)]*\)|\s+(?:O|A|Os|As|Um|Uma|Quando|Sempre|Enquanto|Se|Cada|Todas?|No|Na|Com|Para|Você|Criaturas|Aliados|Inimigos|Ao|Como|Mordida|Garra|Pancada|Testes|Dano)\b))",
            "\n",
            bloco_habs,
        )
        for parag in re.split(r"\n+", bloco_habs):
            parag = parag.strip()
            if len(parag) < 10 or parag.startswith(("Pontos de", "Defesa ", "Iniciativa ", "Corpo a Corpo", "À Distância", "ND ", "Deslocamento")):
                continue
            m_h = re.match(
                r"^(?P<hname>[A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'’\- ]{1,38}?)(?:\s*\((?P<exec>Padrão|Movimento|Livre|Completa|Reação)[^)]*\))?\s+(?P<desc>(?:O|A|Os|As|Um|Uma|Quando|Sempre|Enquanto|Se|Cada|Todas?|No|Na|Com|Para|Você|Criaturas|Aliados|Inimigos|Ao|Como|Mordida|Garra|Pancada|Testes|Dano)\b.+)$",
                parag,
            )
            if not m_h:
                continue
            hname = m_h.group("hname").strip(" .:-")
            # Remove legendas de arte duplicadas coladas antes do nome do poder (ex.: "Corgann Corgann Jato Pressurizado" -> "Jato Pressurizado")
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
    tipo_raw = str(detalhes.get("tipo", "") or "")
    raca_raw = str(detalhes.get("raca", "") or "")
    busca_norm = slugify(f"{tipo_raw} {raca_raw} {texto_limpo[:600]}")

    chaves_detectadas: list[str] = []
    mapa_padroes = {
        "construto": ["construto"],
        "morto-vivo": ["morto_vivo", "morto_vivos", "mortos_vivos"],
        "lefeu": ["lefeu"],
        "genio": ["genio", "genios"],
        "dragao": ["dragao", "dragoes"],
        "elemental": ["elemental", "elementais"],
        "incorporeo": ["incorporeo", "incorporea"],
        "bando": ["bando"],
        "enxame": ["enxame"],
    }
    for chave, termos in mapa_padroes.items():
        if any(re.search(rf"(^|_){t}(_|$)", busca_norm) for t in termos):
            chaves_detectadas.append(chave)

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


def carregar_jsonl(caminho: Path) -> list[dict[str, Any]]:
    registros: list[dict[str, Any]] = []
    with caminho.open("r", encoding="utf-8") as f:
        for linha in f:
            linha = linha.strip()
            if linha:
                registros.append(json.loads(linha))
    return registros


def construir_system_prompt(
    regras_caso: str,
    packs_nomes: list[str],
    tipo_padrao: str,
    pack_padrao: str,
    chaves_cli: list[str],
) -> str:
    packs_str = ", ".join(packs_nomes) if packs_nomes else pack_padrao
    chaves_bloco = ""
    if chaves_cli:
        chaves_str = ", ".join(chaves_cli)
        chaves_bloco = (
            f"\nChaves solicitadas via comando (--chaves): [{chaves_str}]. "
            f"Inclua os valores correspondentes no JSON quando aplicável ao registro."
        )

    return f"""Você é um estruturador semântico de dados de Tormenta 20 para o Foundry VTT.
Receberá um registro em JSON com nome, categoria, pagina, source_sugerido e texto_limpo.
A formatação HTML da descrição é feita em Python; NÃO retorne descricao_html.
Responda EXCLUSIVAMENTE com um objeto JSON válido contendo estas chaves:
{{
  "tipo_foundry": "Tipo do documento no Foundry (padrão: {tipo_padrao})",
  "pack_sugerido": "Um dos packs do módulo [{packs_str}] (padrão: {pack_padrao})",
  "resumo_mecanico": "Resumo objetivo em português (1-2 frases) de bônus, penalidades, custos em PM, CDs ou condições.",
  "efeitos_sugeridos": [
    {{"chave": "caminho ou regra", "valor": "valor ou descrição", "modo": "add|override|manual"}}
  ],
  "descricao_visual": "Descrição visual objetiva EM PORTUGUÊS (8 a 20 palavras) do objeto/entidade isolada, sem texto e sem cenário."
}}
{chaves_bloco}

{regras_caso}
"""


def gerar_com_retry(
    cliente: OllamaClient,
    system_prompt: str,
    user_prompt: str,
    keep_alive: Any,
    tentativas: int = 3,
    espera_seg: float = 2.0,
) -> dict[str, Any]:
    ultimo_erro: Exception | None = None
    for tentativa in range(1, tentativas + 1):
        try:
            resultado = cliente.gerar_json(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                keep_alive=keep_alive,
            )
            if isinstance(resultado, dict):
                return resultado
            raise ValueError("Formato inesperado retornado pelo cliente Ollama.")
        except Exception as exc:
            ultimo_erro = exc
            if tentativa < tentativas:
                print(f"  [Aviso] Tentativa {tentativa}/{tentativas} falhou ({exc}). Tentando novamente...")
                time.sleep(espera_seg)
    raise ultimo_erro  # type: ignore[misc]


def consolidar_journals_multipagina(
    itens_foundry: list[dict[str, Any]],
    titulo_journal: str,
    pack_padrao: str,
    pasta_mundo: str = "",
) -> list[dict[str, Any]]:
    """
    Consolida múltiplos JournalEntry de uma mesma seção em:
      1. 1 JournalEntry multi-página de Regras/Texto limpo (sem tabelas embutidas fora de lugar)
      2. 1 JournalEntry separado `<Título> — Tabelas` contendo TODAS as tabelas extraídas,
         saneadas e deduplicadas (sem perda e sem ruído).
    """
    if not itens_foundry:
        return itens_foundry
    if not all(str(d.get("type", "")).lower() == "journalentry" for d in itens_foundry):
        return itens_foundry
    if len(itens_foundry) == 1:
        tabs_unico = ((itens_foundry[0].get("flags") or {}).get("t20-automatized") or {}).get("tabelas") or []
        if not tabs_unico:
            return itens_foundry

    if pack_padrao == "regras-efeitos-extras" and pasta_mundo and not pasta_mundo.lower().startswith("regras"):
        pasta_mundo = f"Regras / {pasta_mundo}"

    paginas_regras: list[dict[str, Any]] = []
    paginas_tabelas: list[dict[str, Any]] = []
    tabelas_todas: list[Any] = []
    html_tabelas_vistos: set[str] = set()

    for doc in itens_foundry:
        nome_doc = str(doc.get("name", "")).strip()
        pages = doc.get("pages") or []
        conteudo = str(pages[0].get("text", {}).get("content", "")).strip() if pages else ""
        flags_t20 = (doc.get("flags") or {}).get("t20-automatized") or {}
        tabs_doc = flags_t20.get("tabelas") if isinstance(flags_t20.get("tabelas"), list) else []

        eh_tabela_avulsa = bool(re.match(r"^Tabela\s+\d", nome_doc, re.IGNORECASE))
        tem_html_tabela = "<table" in conteudo.lower()
        if eh_tabela_avulsa and (tem_html_tabela or tabs_doc):
            if tabs_doc and len(tabs_doc) > 1:
                # Múltiplas tabelas agrupadas sob um único bloco: separa uma página por tabela
                for idx_t, tab in enumerate(tabs_doc, start=1):
                    if not isinstance(tab, dict):
                        continue
                    html_tab = str(tab.get("html", "")).strip()
                    if not html_tab:
                        continue
                    assinatura = re.sub(r"\s+", " ", html_tab)
                    if assinatura in html_tabelas_vistos:
                        continue
                    html_tabelas_vistos.add(assinatura)
                    tabelas_todas.append(tab)
                    cab_preview = ", ".join(str(c).strip() for c in (tab.get("cabecalhos") or [])[:3] if str(c).strip())
                    titulo_t = f"{nome_doc} — Tabela {idx_t}" if idx_t < len(tabs_doc) else nome_doc
                    if cab_preview and len(titulo_t) < 60:
                        titulo_t = f"{titulo_t} [{cab_preview[:40]}]"
                    paginas_tabelas.append(
                        {
                            "name": titulo_t,
                            "type": "text",
                            "title": {"show": True, "level": 1},
                            "text": {"format": 1, "content": html_tab},
                        }
                    )
            else:
                if tem_html_tabela:
                    assinatura = re.sub(r"\s+", " ", conteudo)
                    if assinatura not in html_tabelas_vistos:
                        html_tabelas_vistos.add(assinatura)
                        paginas_tabelas.append(
                            {
                                "name": nome_doc,
                                "type": "text",
                                "title": {"show": True, "level": 1},
                                "text": {"format": 1, "content": conteudo},
                            }
                        )
                for tab in tabs_doc:
                    if isinstance(tab, dict):
                        h_t = re.sub(r"\s+", " ", str(tab.get("html", "")).strip())
                        if h_t:
                            html_tabelas_vistos.add(h_t)
                        tabelas_todas.append(tab)
            continue

        # Coleta todas as tabelas estruturadas anexadas a esta página para o Journal de Tabelas
        for idx_t, tab in enumerate(tabs_doc, start=1):
            if not isinstance(tab, dict):
                continue
            html_tab = str(tab.get("html", "")).strip()
            if not html_tab:
                continue
            assinatura = re.sub(r"\s+", " ", html_tab)
            if assinatura in html_tabelas_vistos:
                continue
            html_tabelas_vistos.add(assinatura)
            tabelas_todas.append(tab)
            titulo_explicito = str(tab.get("titulo", "") or "").strip()
            pag_num = tab.get("pagina")
            cab_preview = ", ".join(str(c).strip() for c in (tab.get("cabecalhos") or [])[:3] if str(c).strip())
            sufixo_pag = f" (p. {pag_num})" if pag_num else ""
            if titulo_explicito:
                titulo_tab = titulo_explicito
            else:
                titulo_tab = f"{nome_doc} — Tabela {idx_t}{sufixo_pag}" if nome_doc else f"Tabela {len(paginas_tabelas) + 1}{sufixo_pag}"
                if cab_preview and len(titulo_tab) < 60:
                    titulo_tab = f"{titulo_tab} [{cab_preview[:40]}]"
            paginas_tabelas.append(
                {
                    "name": titulo_tab,
                    "type": "text",
                    "title": {"show": True, "level": 1},
                    "text": {"format": 1, "content": html_tab},
                }
            )

        # Filtra ruído de pull-quote duplicado ou página sem corpo de texto
        texto_plano = re.sub(r"<[^>]+>", "", conteudo).strip()
        if not texto_plano:
            continue
        if len(texto_plano) < 35 and len(nome_doc) > 45 and nome_doc[:20].lower() in nome_doc[20:].lower():
            continue

        paginas_regras.append(
            {
                "name": nome_doc or titulo_journal,
                "type": "text",
                "title": {"show": True, "level": 1},
                "text": {"format": 1, "content": conteudo},
            }
        )

    doc_regras: dict[str, Any] = {
        "name": titulo_journal,
        "type": "JournalEntry",
        "system": {},
        "effects": [],
        "flags": {
            "t20-automatized": {
                "resumo_mecanico": "",
                "efeitos_sugeridos": [],
                "tabelas": [],
                "icone_sugerido": "",
                "pack_sugerido": pack_padrao,
                **({"pasta_mundo": pasta_mundo} if pasta_mundo else {}),
            }
        },
        "folder": None,
        "pages": paginas_regras,
    }

    saida: list[dict[str, Any]] = [doc_regras]
    if paginas_tabelas:
        doc_tabelas: dict[str, Any] = {
            "name": f"{titulo_journal} — Tabelas",
            "type": "JournalEntry",
            "system": {},
            "effects": [],
            "flags": {
                "t20-automatized": {
                    "resumo_mecanico": f"Tabelas extraídas de {titulo_journal} ({len(paginas_tabelas)} tabela(s)).",
                    "efeitos_sugeridos": [],
                    "tabelas": tabelas_todas,
                    "icone_sugerido": "",
                    "pack_sugerido": pack_padrao,
                    **({"pasta_mundo": pasta_mundo} if pasta_mundo else {}),
                }
            },
            "folder": None,
            "pages": paginas_tabelas,
        }
        saida.append(doc_tabelas)

    return saida


def salvar_saidas(
    out_foundry: Path,
    out_fila_img: Path | None,
    itens_foundry: list[dict[str, Any]],
    fila_imagens: list[dict[str, Any]],
) -> None:
    out_foundry.parent.mkdir(parents=True, exist_ok=True)
    out_foundry.write_text(json.dumps(itens_foundry, ensure_ascii=False, indent=2), encoding="utf-8")
    if out_fila_img is not None and fila_imagens:
        out_fila_img.parent.mkdir(parents=True, exist_ok=True)
        out_fila_img.write_text(json.dumps(fila_imagens, ensure_ascii=False, indent=2), encoding="utf-8")


def _chave_ordenacao_fatia(caminho: Path, stem_limpo: str) -> tuple[int, int, str]:
    """Ordena arquivos fatiados pelo índice inicial numérico (ex.: _0_31 antes de _32_63)."""
    match = re.search(rf"_{re.escape(stem_limpo)}_(\d+)_(\d+)\.json$", caminho.name)
    if match:
        return (0, int(match.group(1)), caminho.name)
    return (1, 10**9, caminho.name)


def consolidar_arquivos_fatiados_ordenado(
    foundry_dir: Path,
    fila_dir: Path,
    stem_limpo: str,
    ordem_nomes: list[str] | None = None,
) -> None:
    """Mescla fatias respeitando a ordem numérica das fatias e, se disponível, a ordem do .jsonl."""
    foundry_consolidado = foundry_dir / f"foundry_{stem_limpo}.json"
    fila_consolidada = fila_dir / f"fila_imagens_{stem_limpo}.json"

    mapa_foundry: dict[str, dict[str, Any]] = {}
    mapa_fila: dict[str, dict[str, Any]] = {}

    arqs_foundry = sorted(
        foundry_dir.glob(f"foundry_{stem_limpo}_*.json"),
        key=lambda p: _chave_ordenacao_fatia(p, stem_limpo),
    )
    for arq in arqs_foundry:
        try:
            dados = json.loads(arq.read_text(encoding="utf-8"))
            if isinstance(dados, list):
                for item in dados:
                    if isinstance(item, dict) and item.get("name"):
                        mapa_foundry[str(item["name"])] = item
        except Exception:
            continue

    arqs_fila = sorted(
        fila_dir.glob(f"fila_imagens_{stem_limpo}_*.json"),
        key=lambda p: _chave_ordenacao_fatia(p, stem_limpo),
    )
    for arq in arqs_fila:
        try:
            dados = json.loads(arq.read_text(encoding="utf-8"))
            if isinstance(dados, list):
                for item in dados:
                    if isinstance(item, dict) and item.get("nome"):
                        mapa_fila[str(item["nome"])] = item
        except Exception:
            continue

    if ordem_nomes:
        posicao = {nome: idx for idx, nome in enumerate(ordem_nomes)}
        lista_foundry = sorted(
            mapa_foundry.values(),
            key=lambda it: posicao.get(str(it.get("name", "")), 10**9),
        )
        lista_fila = sorted(
            mapa_fila.values(),
            key=lambda it: posicao.get(str(it.get("nome", "")), 10**9),
        )
    else:
        lista_foundry = list(mapa_foundry.values())
        lista_fila = list(mapa_fila.values())

    if lista_foundry:
        foundry_consolidado.write_text(
            json.dumps(lista_foundry, ensure_ascii=False, indent=2), encoding="utf-8"
        )
    if lista_fila:
        fila_consolidada.write_text(
            json.dumps(lista_fila, ensure_ascii=False, indent=2), encoding="utf-8"
        )


def _parsear_chaves(chaves_raw: str | None) -> list[str]:
    if not chaves_raw:
        return []
    return [c.strip() for c in chaves_raw.split(",") if c.strip()]


def carregar_alvos_manifesto(secao_id: str, manifest_path: Path = MANIFEST_PATH) -> tuple[str, list[dict[str, Any]]]:
    """Carrega a lista de alvos de estruturação para uma seção do pipeline_manifest.json."""
    if not manifest_path.exists():
        raise FileNotFoundError(f"Manifesto não encontrado em: {manifest_path}")
    dados = json.loads(manifest_path.read_text(encoding="utf-8"))
    pasta_icones = str(dados.get("pasta_icones_foundry", DEFAULT_ICONS_PATH)).rstrip("/")
    for sec in dados.get("secoes", []):
        if str(sec.get("id", "")).strip() == secao_id.strip():
            alvos = sec.get("estruturacao", [])
            if not isinstance(alvos, list) or not alvos:
                raise ValueError(f"Seção '{secao_id}' não possui alvos em 'estruturacao'.")
            return pasta_icones, alvos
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


def resolver_pasta_por_subsecao(
    pasta_base: str,
    pagina: int | None,
    subsecoes: list[dict[str, Any]] | None = None,
) -> str:
    """Resolve `pasta_mundo` hierárquica (ex.: 'Ameaças de Arton / Duyshidakk') pela página da criatura."""
    if not subsecoes or pagina is None:
        return pasta_base
    try:
        pag_int = int(pagina)
    except (TypeError, ValueError):
        return pasta_base
    raiz = pasta_base.split("/")[0].strip() if pasta_base else ""
    for sub in subsecoes:
        ini = int(sub.get("inicio", -1))
        fim = int(sub.get("fim", -1))
        nome_sub = str(sub.get("nome", "")).strip()
        if nome_sub and ini <= pag_int <= fim:
            return f"{raiz} / {nome_sub}" if raiz else nome_sub
    return pasta_base


def processar_lote(
    arquivo_entrada: Path,
    model: str = DEFAULT_MODEL,
    base_url: str = OLLAMA_BASE_URL,
    pasta_icones_foundry: str = DEFAULT_ICONS_PATH,
    pasta_templates: Path = TEMPLATES_PACKS_DIR,
    pasta_regras: Path = REGRAS_DIR,
    caso: str = DEFAULT_CASE,
    tipo_padrao: str = DEFAULT_FOUNDRY_TYPE,
    pack_padrao: str = DEFAULT_PACK,
    subtipo_caso: str = "",
    chaves: str | None = None,
    inicio: int = 0,
    limite: int | None = None,
    pasta_mundo: str = "",
    out_foundry_override: Path | None = None,
    out_fila_override: Path | None = None,
    pasta_tokens: Path | None = None,
    subsecoes: list[dict[str, Any]] | None = None,
) -> tuple[Path, Path | None]:
    registros_todos = carregar_jsonl(arquivo_entrada)
    if not registros_todos:
        raise ValueError(f"Nenhum registro encontrado em {arquivo_entrada}")

    fim = inicio + limite if limite is not None else None
    registros = registros_todos[inicio:fim]
    if not registros:
        raise ValueError(f"Nenhum registro no intervalo inicio={inicio}, limite={limite}")

    OUTPUT_FOUNDRY_DIR.mkdir(parents=True, exist_ok=True)
    IMAGE_QUEUE_DIR.mkdir(parents=True, exist_ok=True)

    chaves_cli = _parsear_chaves(chaves)
    packs_nomes = [str(p["name"]) for p in carregar_packs_do_modulo()]
    packs_validos = set(packs_nomes)
    indice_templates = indexar_templates(pasta_templates)
    regras_caso = carregar_regras_caso(caso=caso, regras_dir=pasta_regras)
    system_prompt = construir_system_prompt(
        regras_caso=regras_caso,
        packs_nomes=packs_nomes,
        tipo_padrao=tipo_padrao,
        pack_padrao=pack_padrao,
        chaves_cli=chaves_cli,
    )

    stem_limpo = arquivo_entrada.stem.replace("extraido_", "")
    fatiado = inicio > 0 or limite is not None
    sufixo_fatia = f"_{inicio}_{inicio + len(registros) - 1}" if fatiado else ""
    if out_foundry_override is not None and not fatiado:
        out_foundry = out_foundry_override
    else:
        out_foundry = OUTPUT_FOUNDRY_DIR / f"foundry_{stem_limpo}{sufixo_fatia}.json"

    if out_fila_override is not None and not fatiado:
        out_fila_img: Path | None = out_fila_override
    else:
        out_fila_img = IMAGE_QUEUE_DIR / f"fila_imagens_{stem_limpo}{sufixo_fatia}.json"

    usar_ollama = tipo_padrao.strip().lower() not in {"journalentry", "npc"}
    cliente = OllamaClient(base_url=base_url, model=model) if usar_ollama else None
    tokens_existentes = indexar_tokens_existentes(
        pasta_tokens or (Path(os.environ["T20_TOKENS_DIR"]) if os.environ.get("T20_TOKENS_DIR") else None)
    )
    itens_foundry: list[dict[str, Any]] = []
    fila_imagens: list[dict[str, Any]] = []

    total = len(registros)
    try:
        for idx, reg in enumerate(registros, start=1):
            indice_global = inicio + idx
            nome = normalizar_nome_registro(reg["nome"])
            categoria = reg.get("categoria", stem_limpo)
            slug_item = slugify(nome)
            nome_arquivo_webp = f"{slug_item}.webp"
            caminho_icone_foundry = f"{pasta_icones_foundry}/{nome_arquivo_webp}"

            if usar_ollama and cliente is not None:
                print(f"[{indice_global}/{len(registros_todos)}] Processando: {nome}...")
                user_prompt = json.dumps(
                    {
                        "nome": nome,
                        "categoria": categoria,
                        "pagina": reg.get("pagina"),
                        "source_sugerido": reg.get("source_sugerido"),
                        "texto_limpo": reg.get("texto_limpo", ""),
                    },
                    ensure_ascii=False,
                )

                keep_alive = 0 if idx == total else "2m"
                resposta_ia = gerar_com_retry(
                    cliente=cliente,
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    keep_alive=keep_alive,
                )
            else:
                print(f"[{indice_global}/{len(registros_todos)}] Processando (CPU / {tipo_padrao}): {nome}...")
                resposta_ia = {
                    "tipo_foundry": tipo_padrao,
                    "pack_sugerido": pack_padrao,
                    "resumo_mecanico": "",
                    "efeitos_sugeridos": [],
                    "descricao_visual": slug_item.replace("_", " "),
                }

            pasta_doc = resolver_pasta_por_subsecao(pasta_mundo, reg.get("pagina"), subsecoes)
            doc_foundry = montar_documento_foundry(
                entrada=reg,
                ia=resposta_ia,
                icone_relativo=caminho_icone_foundry,
                indice_templates=indice_templates,
                tipo_padrao=tipo_padrao,
                pack_padrao=pack_padrao,
                subtipo_caso=subtipo_caso,
                chaves_cli=chaves_cli,
                packs_validos=packs_validos,
                pasta_mundo=pasta_doc,
            )

            preencher_statblock_npc_cpu(doc_foundry, str(reg.get("texto_limpo", "")))
            injetar_habilidades_tipo_criatura(doc_foundry, str(reg.get("texto_limpo", "")))
            auto_aplicar_upgrades_item(doc_foundry)
            auto_configurar_efeitos_documento(doc_foundry)

            tipo_doc_lower = str(doc_foundry.get("type", "")).lower()
            eh_avatar_deus = "avatar_de_" in slug_item or "avatar" in slugify(str(categoria))
            token_existente = resolver_token_existente(nome, tokens_existentes) if tipo_doc_lower in ("npc", "hazard") else None

            if token_existente:
                doc_foundry["img"] = token_existente
                if isinstance(doc_foundry.get("prototypeToken"), dict):
                    doc_foundry["prototypeToken"].setdefault("texture", {})["src"] = token_existente
            elif eh_avatar_deus and tipo_doc_lower == "npc":
                doc_foundry.setdefault("flags", {}).setdefault("t20-extras", {})["origemImagem"] = "extrair_pdf_deuses"

            itens_foundry.append(doc_foundry)
            if tipo_doc_lower != "journalentry" and not token_existente and not (eh_avatar_deus and tipo_doc_lower == "npc"):
                descricao_visual = str(
                    resposta_ia.get("descricao_visual", slug_item.replace("_", " "))
                ).strip()
                fila_imagens.append(
                    {
                        "nome": nome,
                        "descricao_visual": descricao_visual,
                        "arquivo_saida": nome_arquivo_webp,
                    }
                )
            if usar_ollama:
                salvar_saidas(out_foundry, out_fila_img, itens_foundry, fila_imagens)
    finally:
        if cliente is not None:
            cliente.descarregar_vram()

    if not fatiado and tipo_padrao.strip().lower() == "journalentry" and len(itens_foundry) >= 1:
        titulo_journal = (
            pasta_mundo.split("/")[-1].strip()
            if pasta_mundo and "/" in pasta_mundo
            else (
                str(registros[0].get("categoria", "")).strip()
                or stem_limpo.replace("_", " ").title()
            )
        )
        itens_foundry = consolidar_journals_multipagina(
            itens_foundry=itens_foundry,
            titulo_journal=titulo_journal,
            pack_padrao=pack_padrao,
            pasta_mundo=pasta_mundo,
        )

    salvar_saidas(out_foundry, out_fila_img, itens_foundry, fila_imagens)
    if fatiado:
        ordem_nomes = [normalizar_nome_registro(r.get("nome", "")) for r in registros_todos]
        consolidar_arquivos_fatiados_ordenado(
            foundry_dir=OUTPUT_FOUNDRY_DIR,
            fila_dir=IMAGE_QUEUE_DIR,
            stem_limpo=stem_limpo,
            ordem_nomes=ordem_nomes,
        )

    return out_foundry, (out_fila_img if fila_imagens else None)


def main() -> None:
    parser = argparse.ArgumentParser(description="Estruturação T20 para Foundry VTT via Ollama.")
    parser.add_argument("--entrada", type=Path, default=None, help="Caminho para o arquivo .jsonl de entrada")
    parser.add_argument("--secao", type=str, default=None, help="ID de seção em pipeline_manifest.json (alternativa a --entrada)")
    parser.add_argument("--manifesto", type=Path, default=MANIFEST_PATH, help="Caminho para pipeline_manifest.json")
    parser.add_argument("--caso", type=str, default=DEFAULT_CASE, help="Caso/pasta de regras (padrão: JournalEntry)")
    parser.add_argument(
        "--tipo-padrao",
        type=str,
        default=DEFAULT_FOUNDRY_TYPE,
        help="Tipo padrão no Foundry VTT (padrão: JournalEntry; use 'auto' para delegar à IA)",
    )
    parser.add_argument(
        "--pack",
        type=str,
        default=DEFAULT_PACK,
        help="Pack padrão do módulo (padrão: regras-efeitos-extras; use 'auto' para delegar à IA)",
    )
    parser.add_argument("--subtipo", type=str, default="", help="Subtipo do template (ex.: acessorio, alchemy, geral)")
    parser.add_argument("--pasta-mundo", type=str, default="", help="Pasta de categoria no Mundo do Foundry (gravada em flags)")
    parser.add_argument("--chaves", type=str, default=None, help="Chaves separadas por vírgula a aplicar no documento")
    parser.add_argument("--pasta-icones", type=str, default=DEFAULT_ICONS_PATH, help="Caminho base dos ícones no módulo")
    parser.add_argument("--pasta-tokens", type=Path, default=None, help="Diretório local de img/Tokens existentes para pular geração de imagens já presentes")
    parser.add_argument("--pasta-templates", type=Path, default=TEMPLATES_PACKS_DIR, help="Diretório dos templates")
    parser.add_argument("--pasta-regras", type=Path, default=REGRAS_DIR, help="Diretório das regras .md")
    parser.add_argument("--inicio", type=int, default=0, help="Índice inicial (0-based)")
    parser.add_argument("--limite", type=int, default=None, help="Quantidade máxima de registros")
    parser.add_argument("--model", type=str, default=DEFAULT_MODEL, help="Modelo Ollama")
    parser.add_argument("--url", type=str, default=OLLAMA_BASE_URL, help="Endpoint do Ollama")
    args = parser.parse_args()

    if not args.secao and args.entrada is None:
        parser.error("Informe --entrada <arquivo.jsonl> ou --secao <id_no_manifesto>.")

    if args.secao:
        pasta_icones_man, alvos = carregar_alvos_manifesto(args.secao, args.manifesto)
        usou_ollama = False
        for alvo in alvos:
            entrada_path = ROOT_DIR / alvo["entrada"]
            out_foundry_path = ROOT_DIR / alvo["saida_foundry"] if alvo.get("saida_foundry") else None
            out_fila_path = ROOT_DIR / alvo["fila_imagens"] if alvo.get("fila_imagens") else None
            tipo_alvo = str(alvo.get("tipo_padrao", DEFAULT_FOUNDRY_TYPE))
            if tipo_alvo.strip().lower() != "journalentry":
                usou_ollama = True
            print(f"\n=== Manifesto [{args.secao}] -> {entrada_path.name} ({tipo_alvo}) ===")
            out_foundry, out_fila = processar_lote(
                arquivo_entrada=entrada_path,
                model=args.model,
                base_url=args.url,
                pasta_icones_foundry=pasta_icones_man,
                pasta_templates=args.pasta_templates,
                pasta_regras=args.pasta_regras,
                caso=str(alvo.get("caso", DEFAULT_CASE)),
                tipo_padrao=tipo_alvo,
                pack_padrao=str(alvo.get("pack", DEFAULT_PACK)),
                subtipo_caso=str(alvo.get("subtipo", "")),
                chaves=args.chaves,
                inicio=args.inicio,
                limite=args.limite,
                pasta_mundo=str(alvo.get("pasta_mundo", "")),
                out_foundry_override=out_foundry_path,
                out_fila_override=out_fila_path,
                pasta_tokens=args.pasta_tokens,
                subsecoes=alvo.get("subsecoes"),
            )
            print(f"Foundry JSON: {out_foundry}")
            print(f"Fila de Imagens: {out_fila if out_fila else 'Nenhuma (JournalEntry)'}")
        if args.inicio == 0 and args.limite is None:
            _atualizar_status_manifesto(args.manifesto, args.secao, "estruturacao", "concluido")
        if usou_ollama:
            print("\nConcluído! VRAM liberada (keep_alive=0).")
        else:
            print("\nConcluído em CPU (JournalEntry — Ollama não acionado).")
        return

    out_foundry, out_fila = processar_lote(
        arquivo_entrada=args.entrada,
        model=args.model,
        base_url=args.url,
        pasta_icones_foundry=args.pasta_icones.rstrip("/"),
        pasta_templates=args.pasta_templates,
        pasta_regras=args.pasta_regras,
        caso=args.caso,
        tipo_padrao=args.tipo_padrao,
        pack_padrao=args.pack,
        subtipo_caso=args.subtipo,
        chaves=args.chaves,
        inicio=args.inicio,
        limite=args.limite,
        pasta_mundo=args.pasta_mundo,
        pasta_tokens=args.pasta_tokens,
    )
    if args.tipo_padrao.strip().lower() != "journalentry":
        print("\nConcluído! VRAM liberada (keep_alive=0).")
    else:
        print("\nConcluído em CPU (JournalEntry — Ollama não acionado).")
    print(f"Foundry JSON: {out_foundry}")
    print(f"Fila de Imagens: {out_fila if out_fila else 'Nenhuma (JournalEntry)'}")


if __name__ == "__main__":
    main()