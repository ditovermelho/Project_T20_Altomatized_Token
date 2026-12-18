import json
import re
import unicodedata
from pathlib import Path
from typing import Any

import fitz

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
DATA_PDF_DIR = PROJECT_ROOT / "Data_Extract" / "data"
DATA_OUT_DIR = PROJECT_ROOT / "parasita_aleatorio" / "data"
OUT_JSON = DATA_OUT_DIR / "prerequisitos_poderes.json"

PDF_BASICO = DATA_PDF_DIR / "T20-Basico29092026-v1.3.pdf"
PDF_HEROIS = DATA_PDF_DIR / "T20-Herois-de-Arton-v1-1.pdf"
PDF_DEUSES = DATA_PDF_DIR / "T20-Deuses-de-Arton-v1-1.pdf"

PALAVRAS_MIN = {"da", "de", "do", "das", "dos", "e", "em", "na", "no", "a", "o", "ao", "à", "às", "aos", "com", "para", "por", "sem", "ou"}

PERICIAS_OFICIAIS = [
    "Acrobacia", "Adestramento", "Atletismo", "Atuação", "Cavalgar",
    "Conhecimento", "Cura", "Diplomacia", "Enganação", "Fortitude",
    "Furtividade", "Guerra", "Iniciativa", "Intimidação", "Intuição",
    "Investigação", "Jogatina", "Ladinagem", "Luta", "Misticismo",
    "Nobreza", "Ofício", "Percepção", "Pilotagem", "Pontaria",
    "Reflexos", "Religião", "Sobrevivência", "Vontade",
]

PROF_MAP = [
    (r"armas?\s+marciais?", "marciais"),
    (r"armas?\s+de\s+fogo", "fogo"),
    (r"armas?\s+ex[óo]ticas?", "exoticas"),
    (r"armas?\s+simples", "simples"),
    (r"armaduras?\s+pesadas?", "pesadas"),
    (r"armaduras?\s+leves?", "leves"),
    (r"escudos?", "escudos"),
]

# Prefixos de restrições não-poder que não devem ir para o array `poderes`
NON_POWER_PATTERNS = [
    r"^(?:for|des|con|int|sab|car)\s+\d+$",
    r"^\d+[º°o]?\s+n[íi]vel\b",
    r"^n[íi]vel\s+\d+\b",
    r"^treinad[oa]\s+em\b",
    r"^profici[êe]ncia\b",
    r"^(?:capacidade\s+de\s+|poder\s+)?lan[çc]ar\s+magias?\b",
    r"^(?:habilidade\s+de\s+classe\s+)?magias$",
    r"^acesso\s+ao?\s+\d+[º°o]?\s+c[íi]rculo",
    r"^\d+[º°o]?\s+c[íi]rculo\s+de\s+magias?",
    r"^outro\s+poder\s+d[ae]\s+tormenta",
    r"^\d+\s+(?:outros?\s+)?poderes?\s+d[ae]\s+tormenta",
    r"^dois\s+(?:outros?\s+)?poderes?\s+d[ae]\s+tormenta",
    r"^tr[êe]s\s+(?:outros?\s+)?poderes?\s+d[ae]\s+tormenta",
    r"^quatro\s+(?:outros?\s+)?poderes?\s+d[ae]\s+tormenta",
    r"^devot[oa]\s+de\b",
    r"^n[ãa]o\s+(?:ser|ter|usar|possuir|estar)\b",
    r"^ser\s+(?:devot[oa]|um|uma|de\s+tamanho|constructo|construto|morto-vivo|elfo|an[ãa]o|goblin|humano|qareen|minotauro|dahllan|lefou|kliren|medusa|osteon|sereia|trit[ãa]o|s[íi]lfide|suraggel|trog|hynne|golem)",
    r"^tamanho\s+",
    r"^melhor\s+amigo\b",
    r"^construto\s+ou\s+morto-vivo$",
    r"^possuir\s+",
    r"^ter\s+",
    r"^usar\s+",
    r"^druida\s+de\b",
    r"^(?:um|uma|dois|duas|tr[êe]s|quatro|outro|outra|qualquer)\s+poder(?:es)?\s+de\b",
    r"^arma\s+natural\b",
    r"^treinad[oa]\s+na\s+per[íi]cia\b",
    r"^sensibilidade\s+[àa]\s+luz\b",
    r"^necromancia\s+como\b",
]


def norm_key(texto: str) -> str:
    txt = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode("ascii")
    txt = re.sub(r"\s+", " ", txt).strip().lower()
    return txt


def limpar_texto(texto: str) -> str:
    txt = texto.replace("\ufeff", "").replace("\u00ad", "").replace("\t", " ")
    # Corrige quebras de palavra com hífen
    txt = re.sub(r"([A-Za-zÀ-ÿ])-\s+([a-zà-ÿ])", r"\1\2", txt)
    txt = re.sub(r"\s+", " ", txt)
    return txt.strip()


def limpar_nome_poder(nome: str) -> str:
    txt = limpar_texto(nome).rstrip(".:;")
    txt = re.sub(r"^[•\-\*]\s*", "", txt).strip()
    palavras = txt.split()
    out: list[str] = []
    for i, p in enumerate(palavras):
        # Mantém siglas conhecidas
        if p in {"PM", "PV", "CD", "RD", "CA", "XP", "II", "III", "IV"}:
            out.append(p)
            continue
        # Trata palavras hifenizadas (ex.: Contra-Ataque, Mortos-Vivos)
        if "-" in p:
            sub = p.split("-")
            sub_out = []
            for j, sp in enumerate(sub):
                low = sp.lower()
                if (i > 0 or j > 0) and low in PALAVRAS_MIN:
                    sub_out.append(low)
                else:
                    sub_out.append(low[:1].upper() + low[1:])
            out.append("-".join(sub_out))
            continue
        low = p.lower()
        # Se a palavra anterior terminou com ':', capitaliza
        apos_dois_pontos = i > 0 and out[-1].endswith(":")
        if i > 0 and not apos_dois_pontos and low in PALAVRAS_MIN:
            out.append(low)
        elif p.startswith("(") and len(p) > 1:
            out.append("(" + low[1:2].upper() + low[2:])
        else:
            out.append(low[:1].upper() + low[1:])
    return " ".join(out)


def _ordenar_linhas_pagina(page: fitz.Page, col_split: float = 280.0) -> list[dict[str, Any]]:
    """Extrai linhas de texto da página ordenadas por (coluna, y, x), filtrando cabeçalho/rodapé."""
    d = page.get_text("dict")
    linhas: list[dict[str, Any]] = []
    for b in d["blocks"]:
        if b.get("type") != 0:
            continue
        for l in b["lines"]:
            spans = [s for s in l["spans"] if s["text"].strip()]
            if not spans:
                continue
            x0 = l["bbox"][0]
            y0 = l["bbox"][1]
            # Ignora rodapé/numeração de página e margem superior extrema
            if y0 > 728 or y0 < 38:
                continue
            col = 0 if x0 < col_split else 1
            linhas.append({
                "col": col,
                "x0": x0,
                "y0": y0,
                "x1": l["bbox"][2],
                "y1": l["bbox"][3],
                "spans": spans,
                "text": "".join(s["text"] for s in spans),
            })
    linhas.sort(key=lambda r: (r["col"], round(r["y0"], 1), round(r["x0"], 1)))
    return linhas


def _is_tormenta_font(span: dict[str, Any]) -> bool:
    return "Tormenta" in span.get("font", "")


def _is_italic(span: dict[str, Any]) -> bool:
    font = span.get("font", "")
    return "Italic" in font or "Oblique" in font or bool(span.get("flags", 0) & 2)


def _is_bold(span: dict[str, Any]) -> bool:
    font = span.get("font", "")
    return "Bold" in font or bool(span.get("flags", 0) & 16)


def _is_table_or_box_font(span: dict[str, Any]) -> bool:
    font = span.get("font", "")
    return "SourceSans" in font or "Myriad" in font


def _extrair_prerequisito_de_spans(spans: list[dict[str, Any]]) -> str:
    """Encontra 'Pré-requisito:' ou 'Pré-requisitos:' nos spans acumulados e retorna o texto limpo."""
    # Reconstrói texto preservando separações entre spans/linhas
    partes: list[str] = []
    for s in spans:
        t = s["text"]
        if not t:
            continue
        partes.append(t)
    texto_bruto = "".join(partes)
    # Remove hifenização de quebra de linha antes de buscar
    texto_limpo = re.sub(r"([A-Za-zÀ-ÿ])-\s*\n\s*([a-zà-ÿ])", r"\1\2", texto_bruto)
    texto_limpo = texto_limpo.replace("\n", " ")
    texto_limpo = re.sub(r"\s+", " ", texto_limpo).strip()

    m = re.search(r"Pr[ée]-requisitos?\s*:\s*(.+)", texto_limpo, flags=re.IGNORECASE)
    if not m:
        return ""

    prereq = m.group(1).strip()
    # Corta se houver nota extra após o ponto final do pré-requisito (ex.: " e " sobrando, ou texto de caixa)
    # Normalmente o pré-requisito termina no primeiro ponto final que não esteja dentro de abreviação (p. ex., "p. 44")
    # Remove ponto final trailing
    m_sent = re.match(r"^(.*?(?:\([^)]*\))?[^.]*)\.(?:\s|$)", prereq)
    if m_sent:
        prereq = m_sent.group(1).strip()
    prereq = prereq.rstrip(".").strip()
    # Remove possível ruído de marcador 'e' (ícone de ação/especial em PDF)
    prereq = re.sub(r"\s+e$", "", prereq).strip()
    return limpar_texto(prereq)


def extrair_secao_titulos_tormenta(
    pdf_path: Path,
    p_start: int,
    p_end: int,
    fonte_label: str,
) -> list[dict[str, Any]]:
    """Extrai poderes cujos títulos usam fonte Tormenta20-Regular ~16pt."""
    doc = fitz.open(pdf_path)
    poderes: list[dict[str, Any]] = []

    atual_nome: str = ""
    atual_spans: list[dict[str, Any]] = []
    ultimo_era_titulo = False
    ultimo_col = -1
    ultimo_y = -999.0
    grupo_atual = ""
    ultimo_big_buf = ""

    def fechar_atual():
        nonlocal atual_nome, atual_spans
        if atual_nome:
            nome_clean = limpar_nome_poder(atual_nome)
            if nome_clean and len(nome_clean) >= 2:
                prereq = _extrair_prerequisito_de_spans(atual_spans)
                poderes.append({
                    "nome": nome_clean,
                    "prereq_texto": prereq,
                    "fonte": fonte_label,
                    "grupo": grupo_atual,
                })
        atual_nome = ""
        atual_spans = []

    for pno in range(p_start, p_end + 1):
        page = doc[pno - 1]
        linhas = _ordenar_linhas_pagina(page)
        for ln in linhas:
            spans = ln["spans"]
            # Ignora tabelas/caixas SourceSans
            if all(_is_table_or_box_font(s) for s in spans):
                continue

            # Verifica se é título de poder (Tormenta20-Regular ~16pt)
            tormenta_16 = [s for s in spans if _is_tormenta_font(s) and 14.5 <= s["size"] <= 17.8]
            tormenta_big = [s for s in spans if _is_tormenta_font(s) and s["size"] >= 19.5]
            tormenta_small = [s for s in spans if _is_tormenta_font(s) and s["size"] < 14.5]

            if tormenta_big:
                fechar_atual()
                ultimo_era_titulo = False
                big_txt = " ".join(s["text"].strip() for s in tormenta_big if s["text"].strip())
                ultimo_big_buf = f"{ultimo_big_buf} {big_txt}".strip()
                bn = norm_key(ultimo_big_buf)
                if "poderes de magia" in bn:
                    grupo_atual = "magia"
                elif any(g in bn for g in ("poderes de combate", "poderes de destino", "poderes concedidos", "poderes da tormenta")):
                    grupo_atual = ""
                continue
            else:
                ultimo_big_buf = ""

            if tormenta_16:
                tit_txt = " ".join(s["text"].strip() for s in tormenta_16 if s["text"].strip())
                # Continuação de título de 2 linhas na mesma coluna
                if ultimo_era_titulo and ln["col"] == ultimo_col and abs(ln["y0"] - ultimo_y) < 22:
                    atual_nome = f"{atual_nome} {tit_txt}"
                else:
                    fechar_atual()
                    atual_nome = tit_txt
                    atual_spans = []
                ultimo_era_titulo = True
                ultimo_col = ln["col"]
                ultimo_y = ln["y0"]
                continue

            # Ignora nome de divindade em Tormenta20 11pt (em Poderes Concedidos)
            if tormenta_small and len(tormenta_small) == len(spans):
                continue

            ultimo_era_titulo = False
            if atual_nome:
                for s in spans:
                    if not _is_table_or_box_font(s) and not _is_tormenta_font(s):
                        atual_spans.append({"text": s["text"]})
                atual_spans.append({"text": "\n"})

    fechar_atual()
    doc.close()
    return poderes


def extrair_secao_bullets_classe(
    pdf_path: Path,
    p_start: int,
    p_end: int,
    fonte_label: str,
) -> list[dict[str, Any]]:
    """Extrai poderes de classe no formato '• Nome do Poder.' após 'Poder de <Classe>.'."""
    doc = fitz.open(pdf_path)
    poderes: list[dict[str, Any]] = []

    em_poderes = False
    atual_nome = ""
    atual_spans: list[dict[str, Any]] = []

    def fechar_atual():
        nonlocal atual_nome, atual_spans
        if atual_nome:
            nome_clean = limpar_nome_poder(atual_nome)
            # Ignora bullets internos que não são poderes (ex.: Básica, Aprimorada, Superior, Bruxo, Mago, Feiticeiro)
            if nome_clean and norm_key(nome_clean) not in {
                "basica", "aprimorada", "superior", "bruxo", "feiticeiro", "mago",
                "bastiao", "montaria", "egide sagrada", "montaria sagrada",
            }:
                prereq = _extrair_prerequisito_de_spans(atual_spans)
                poderes.append({
                    "nome": nome_clean,
                    "prereq_texto": prereq,
                    "fonte": fonte_label,
                })
        atual_nome = ""
        atual_spans = []

    for pno in range(p_start, p_end + 1):
        page = doc[pno - 1]
        linhas = _ordenar_linhas_pagina(page)
        for ln in linhas:
            spans = ln["spans"]
            if all(_is_table_or_box_font(s) for s in spans):
                continue

            s0 = spans[0]
            txt_full = limpar_texto(ln["text"])

            # Cabeçalho gigante de nova classe ou seção grande encerra a lista de poderes anterior
            if any(_is_tormenta_font(s) and s["size"] >= 20.0 for s in spans):
                # Exceção: "Truques" do Treinador (p. 23) tem poderes com bullet
                if norm_key(txt_full) in {"truques", "poderes de classe"}:
                    fechar_atual()
                    em_poderes = True
                else:
                    fechar_atual()
                    em_poderes = False
                continue

            # Início da seção de poderes de classe: "Poder de <Classe>." em Bold
            if _is_bold(s0) and re.match(r"^Poder\s+de\s+[A-ZÀ-Ý]", txt_full):
                fechar_atual()
                em_poderes = True
                continue

            # Habilidade de classe subsequente em Bold (ex.: "Alta Arcana.", "Fúria Titânica.") encerra poderes
            if em_poderes and _is_bold(s0) and not txt_full.startswith("•"):
                # Alguns poderes têm negrito no meio? Não no início da linha com nome + ponto
                if re.match(r"^[A-ZÀ-Ý][^•]{2,45}\.", txt_full):
                    fechar_atual()
                    em_poderes = False
                    continue

            if not em_poderes:
                continue

            # Verifica início de novo poder com bullet '•' em itálico
            if txt_full.startswith("•") and _is_italic(s0):
                fechar_atual()
                # Captura nome do poder nos spans itálicos iniciais até o primeiro ponto final
                nome_parts: list[str] = []
                resto_spans: list[dict[str, Any]] = []
                em_nome = True
                for s in spans:
                    if _is_table_or_box_font(s):
                        continue
                    t = s["text"]
                    if em_nome and _is_italic(s):
                        if "." in t:
                            antes, depois = t.split(".", 1)
                            nome_parts.append(antes)
                            em_nome = False
                            if depois.strip():
                                resto_spans.append({"text": depois})
                        else:
                            nome_parts.append(t)
                    else:
                        em_nome = False
                        resto_spans.append({"text": t})
                atual_nome = "".join(nome_parts)
                atual_spans = resto_spans + [{"text": "\n"}]
                continue

            if atual_nome:
                for s in spans:
                    if not _is_table_or_box_font(s) and not _is_tormenta_font(s):
                        atual_spans.append({"text": s["text"]})
                atual_spans.append({"text": "\n"})

    fechar_atual()
    doc.close()
    return poderes


def _dividir_clausulas(texto: str) -> list[str]:
    """Divide texto de pré-requisito por ',' e ';' respeitando parênteses."""
    partes: list[str] = []
    buf: list[str] = []
    nivel = 0
    for ch in texto:
        if ch == "(":
            nivel += 1
        elif ch == ")" and nivel > 0:
            nivel -= 1
        if ch in (",", ";") and nivel == 0:
            item = "".join(buf).strip()
            if item:
                partes.append(item)
            buf = []
        else:
            buf.append(ch)
    ult = "".join(buf).strip()
    if ult:
        partes.append(ult)
    return partes


def parsear_prerequisito(texto: str) -> dict[str, Any]:
    """Converte o texto limpo de pré-requisito em campos estruturados."""
    atributos: dict[str, int] = {}
    nivel_min = 0
    pericias: list[str] = []
    proficiencias: list[str] = []
    circulo_magia = 0
    requer_magias = False
    poderes_req: list[str] = []

    if not texto:
        return {
            "atributos": atributos,
            "nivel_min": nivel_min,
            "pericias": pericias,
            "proficiencias": proficiencias,
            "circulo_magia": circulo_magia,
            "requer_magias": requer_magias,
            "poderes": poderes_req,
        }

    # 1. Atributos (For 1, Des 2, Con 1, Int 1, Sab 1, Car 1)
    for m in re.finditer(r"\b(For|Des|Con|Int|Sab|Car)\s+(\d+)\b", texto):
        chave = m.group(1).lower()
        val = int(m.group(2))
        atributos[chave] = max(atributos.get(chave, 0), val)

    # 2. Nível mínimo
    for m in re.finditer(r"\b(\d+)[º°o]?\s+n[íi]vel\b", texto, flags=re.IGNORECASE):
        nivel_min = max(nivel_min, int(m.group(1)))
    for m in re.finditer(r"\bn[íi]vel\s+(\d+)\b", texto, flags=re.IGNORECASE):
        nivel_min = max(nivel_min, int(m.group(1)))

    # 3. Círculo de magia e requer_magias
    m_circ = re.search(
        r"(?:lan[çc]ar\s+magias?(?:\s+(?:arcanas?|divinas?))?\s+de\s+|acesso\s+ao?\s+)(\d+)[º°o]?\s+c[íi]rculo",
        texto,
        flags=re.IGNORECASE,
    )
    if not m_circ:
        m_circ = re.search(r"\b(\d+)[º°o]?\s+c[íi]rculo\s+de\s+magias?\b", texto, flags=re.IGNORECASE)
    if m_circ:
        circulo_magia = int(m_circ.group(1))
        requer_magias = True

    if re.search(
        r"(?:habilidade\s+de\s+classe\s+Magias|lan[çc]ar\s+magias?\b)",
        texto,
        flags=re.IGNORECASE,
    ):
        requer_magias = True

    # 4. Proficiências
    if re.search(r"profici[êe]ncia", texto, flags=re.IGNORECASE):
        for padrao, chave in PROF_MAP:
            if re.search(padrao, texto, flags=re.IGNORECASE) and chave not in proficiencias:
                proficiencias.append(chave)

    # 5. Perícias (apenas dentro de cláusulas "treinado em ...")
    clausulas = _dividir_clausulas(texto)
    for cl in clausulas:
        cl_norm = norm_key(cl)
        if re.search(r"\btreinad[oa]\s+em\b", cl_norm):
            # Verifica Ofício (especialidade) primeiro
            for m_of in re.finditer(r"of[íi]cio\s*\(([^)]+)\)", cl, flags=re.IGNORECASE):
                val = f"oficio ({norm_key(m_of.group(1))})"
                if val not in pericias:
                    pericias.append(val)
            for per in PERICIAS_OFICIAIS:
                p_norm = norm_key(per)
                if p_norm == "oficio" and any(x.startswith("oficio (") for x in pericias):
                    continue
                if re.search(rf"\b{re.escape(p_norm)}\b", cl_norm):
                    if p_norm not in pericias:
                        pericias.append(p_norm)
            continue

        # 6. Poderes / habilidades pré-requisito
        # Ignora cláusulas que são puramente atributos, nível, proficiência, magia, ou restrição especial
        eh_nao_poder = False
        for pat in NON_POWER_PATTERNS:
            if re.search(pat, cl_norm, flags=re.IGNORECASE):
                eh_nao_poder = True
                break
        if eh_nao_poder:
            continue

        # Remove prefixo "habilidade de classe " ou "poder " se houver
        cl_limpa = re.sub(
            r"^(?:habilidade\s+de\s+classe|habilidade|poder(?:\s+de\s+classe)?|magia)\s+",
            "",
            cl.strip(),
            flags=re.IGNORECASE,
        ).strip()
        # Remove sufixo descritivo ("com a arma escolhida", "com a escola escolhida")
        cl_limpa = re.sub(
            r"\s+com\s+a\s+(?:arma|escola|per[íi]cia)\s+escolhida$",
            "",
            cl_limpa,
            flags=re.IGNORECASE,
        ).strip()
        # Se a cláusula tiver " X ou Y " onde X é atributo, ignora
        if re.match(r"^(?:for|des|con|int|sab|car)\s+\d+", cl_limpa, flags=re.IGNORECASE):
            continue
        if cl_limpa and len(cl_limpa) >= 3 and cl_limpa not in poderes_req:
            poderes_req.append(cl_limpa)

    return {
        "atributos": atributos,
        "nivel_min": nivel_min,
        "pericias": pericias,
        "proficiencias": proficiencias,
        "circulo_magia": circulo_magia,
        "requer_magias": requer_magias,
        "poderes": poderes_req,
    }


def main() -> None:
    todos: list[dict[str, Any]] = []

    print("Extraindo Básico (Classes pp. 38-90)...")
    todos.extend(extrair_secao_bullets_classe(PDF_BASICO, 38, 90, "basico_classe"))

    print("Extraindo Básico (Poderes Gerais pp. 130-143)...")
    todos.extend(extrair_secao_titulos_tormenta(PDF_BASICO, 130, 143, "basico_geral"))

    print("Extraindo Heróis de Arton (Treinador pp. 18-23)...")
    todos.extend(extrair_secao_bullets_classe(PDF_HEROIS, 18, 23, "herois_treinador"))

    print("Extraindo Heróis de Arton (Novos Poderes de Classe pp. 56-79)...")
    todos.extend(extrair_secao_titulos_tormenta(PDF_HEROIS, 56, 79, "herois_classe"))

    print("Extraindo Heróis de Arton (Novos Poderes Gerais pp. 80-97)...")
    todos.extend(extrair_secao_titulos_tormenta(PDF_HEROIS, 80, 97, "herois_geral"))

    print("Extraindo Deuses de Arton (Frade pp. 40-43)...")
    todos.extend(extrair_secao_bullets_classe(PDF_DEUSES, 40, 43, "deuses_frade"))

    print("Extraindo Deuses de Arton (Novos Poderes Concedidos pp. 44-49)...")
    todos.extend(extrair_secao_titulos_tormenta(PDF_DEUSES, 44, 49, "deuses_concedido"))

    # Consolida por chave normalizada (sem sobrescrever entrada com pré-requisito por uma vazia)
    mapa: dict[str, dict[str, Any]] = {}
    for item in todos:
        chave = norm_key(item["nome"])
        if not chave:
            continue
        prereq_txt = item["prereq_texto"]
        eh_grupo_magia = item.get("grupo") == "magia"
        if eh_grupo_magia and not prereq_txt:
            prereq_txt = "lançar magias"
        parsed = parsear_prerequisito(prereq_txt)
        if eh_grupo_magia:
            parsed["requer_magias"] = True
        entry = {
            "nome": item["nome"],
            "texto": prereq_txt,
            "atributos": parsed["atributos"],
            "nivel_min": parsed["nivel_min"],
            "pericias": parsed["pericias"],
            "proficiencias": parsed["proficiencias"],
            "circulo_magia": parsed["circulo_magia"],
            "requer_magias": parsed["requer_magias"],
            "poderes": parsed["poderes"],
        }
        if chave not in mapa:
            mapa[chave] = entry
        else:
            # Se o existente não tinha pré-requisito e o novo tem, atualiza
            if not mapa[chave]["texto"] and entry["texto"]:
                mapa[chave] = entry

    # Ordena alfabeticamente por chave
    mapa_ordenado = dict(sorted(mapa.items(), key=lambda kv: kv[0]))

    saida = {
        "versao": "1.0",
        "total": len(mapa_ordenado),
        "poderes": mapa_ordenado,
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(saida, ensure_ascii=False, indent=2), encoding="utf-8")

    com_prereq = sum(1 for v in mapa_ordenado.values() if v["texto"])
    print(f"\nConcluído! Total de poderes únicos: {len(mapa_ordenado)} (com pré-requisito: {com_prereq})")
    print(f"Salvo em: {OUT_JSON}")


if __name__ == "__main__":
    main()
