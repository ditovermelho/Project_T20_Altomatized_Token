import re
import unicodedata
import pymupdf

REGEX_ENTRADA_PONTO = re.compile(
    r"(?:^|\n\n)([A-ZÁÉÍÓÚÂÊÔÃÕÇ][^\n.]{1,70}?)\.(?=\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇa-záéíóúâêôãõç0-9\"“\(])"
)

REGEX_TITULO_LINHA = re.compile(
    r"(?:^|\n\n)([A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9][^\n]{1,85})(?=\n\n|$)"
)


def sanitizar_categoria_arquivo(categoria: str) -> str:
    limpa = unicodedata.normalize("NFKD", categoria.strip())
    limpa = "".join(ch for ch in limpa if not unicodedata.combining(ch))
    limpa = limpa.lower()
    limpa = re.sub(r"[^a-z0-9_-]+", "_", limpa)
    limpa = re.sub(r"_+", "_", limpa).strip("_-")
    return limpa


def eh_linha_de_tabela(linha: str) -> bool:
    l = linha.strip()
    if not l:
        return False
    if re.match(r"^tabela\s+\d+[\w.-]*", l, re.IGNORECASE):
        return True
    if re.fullmatch(r"(?:acess[oó]rio\s+categoria\s+pre[cç]o\s*)+", l, re.IGNORECASE):
        return True
    if re.search(r"\bt\$\s*[\d.,]+", l, re.IGNORECASE):
        return True
    return False


MAPA_SOBRESCRITO = str.maketrans("0123456789oaOA", "⁰¹²³⁴⁵⁶⁷⁸⁹ºªºª")


def converter_sobrescritos_linha(spans: list[dict]) -> str:
    """
    Reconstrói o texto de uma linha PyMuPDF preservando sobrescritos reais
    (flags & 1 ou fonte muito reduzida <= 5.5pt em relação ao corpo da linha)
    como caracteres Unicode (¹ ² ³ º ª), evitando corrupções como '1d82' ou 'Floresta1'.
    """
    if not spans:
        return ""
    tamanhos = [float(s.get("size", 0.0)) for s in spans if str(s.get("text", "")).strip()]
    tam_max = max(tamanhos) if tamanhos else 0.0
    partes: list[str] = []
    for sp in spans:
        txt = str(sp.get("text", ""))
        if not txt:
            continue
        fl = int(sp.get("flags", 0))
        sz = float(sp.get("size", 0.0))
        stripped = txt.strip()
        eh_sup_flag = bool(fl & 1)
        eh_sup_tam = bool(stripped) and sz > 0 and sz <= 5.5 and (tam_max - sz >= 1.5)
        if (eh_sup_flag or eh_sup_tam) and re.fullmatch(r"[0-9oaOA,\-\u2013/\s]+", stripped):
            partes.append(txt.translate(MAPA_SOBRESCRITO))
        else:
            partes.append(txt)
    return "".join(partes).strip()


def normalizar_bloco_bruto(texto: str, manter_tabelas: bool = False) -> str:
    # Usa NFC (e NÃO NFKC) para preservar ¹, ², ³, º, ª, ° sem degradar para 1, 2, 3, o, a
    texto = unicodedata.normalize("NFC", texto)
    texto = texto.replace("\r\n", "\n").replace("\r", "\n")

    if not manter_tabelas:
        linhas = [ln for ln in texto.split("\n") if not eh_linha_de_tabela(ln)]
        texto = "\n".join(linhas)

    # Junta letra capitular isolada no início do bloco (ex.: "C\n\nom esta regra" -> "Com esta regra")
    texto = re.sub(r"(?m)^([A-ZÁÉÍÓÚÂÊÔÃÕÇ])\n+\s*([a-záéíóúâêôãõç])", r"\1\2", texto)

    # Junta hifenização em quebras de linha preservando ênclises (-lo, -la, -se...) e prefixos compostos (pré-, pós-...)
    texto = re.sub(
        r"(\w+)-\s*-?\s*\n+\s*(lo|la|los|las|no|na|nos|nas|se|me|te|lhe|lhes|nos|vos)\b",
        r"\1-\2",
        texto,
        flags=re.IGNORECASE,
    )
    texto = re.sub(
        r"\b(pr[eé]|p[oó]s|pr[oó]|sub|anti|auto|semi|ex|vice|rec[eé]m|al[eé]m|aqu[eé]m)-\s*\n+\s*(\w+)",
        r"\1-\2",
        texto,
        flags=re.IGNORECASE,
    )
    texto = re.sub(r"(\w+)-\s*-?\s*\n+\s*(\w+)", r"\1\2", texto)
    texto = re.sub(r"(\w+)-\s+-\s*(\w+)", r"\1-\2", texto)
    texto = re.sub(r"(?<!\n)\n(?!\n)", " ", texto)

    linhas_par = [p.strip() for p in re.split(r"\n\n+", texto) if p.strip()]
    resultado: list[str] = []
    for par in linhas_par:
        if resultado and not re.search(r"[.!?:\"\”\)]$", resultado[-1]):
            palavras_ant = resultado[-1].split()
            eh_titulo_curto = len(palavras_ant) <= 6 and resultado[-1][0].isupper()
            if not eh_titulo_curto:
                resultado[-1] = f"{resultado[-1]} {par}"
                continue
        resultado.append(par)

    texto_limpo = "\n\n".join(resultado)
    texto_limpo = re.sub(r"[ \t]+", " ", texto_limpo)
    return texto_limpo.strip()


def eh_ruido_bloco(rect: pymupdf.Rect, page_height: float, texto: str, manter_tabelas: bool = False) -> bool:
    limpo = texto.strip()
    if not limpo:
        return True
    if rect.y0 < page_height * 0.06 or rect.y1 > page_height * 0.94:
        return True
    if re.fullmatch(r"\d{1,4}", limpo):
        return True
    if not manter_tabelas and eh_linha_de_tabela(limpo):
        return True
    return False


def eh_titulo_secao_valido(candidato: str) -> bool:
    limpo = candidato.strip()
    if not limpo or len(limpo) > 85:
        return False
    if limpo.endswith(".") and len(limpo.split()) > 6:
        return False
    if re.search(r"[.!?]{2,}", limpo):
        return False
    if re.fullmatch(r"[\d\s.,+\-–—/]+", limpo):
        return False
    if len(limpo.split()) > 9:
        return False
    return True