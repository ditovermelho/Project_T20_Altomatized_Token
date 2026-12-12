import re
import unicodedata
import fitz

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


def normalizar_bloco_bruto(texto: str, manter_tabelas: bool = False) -> str:
    texto = unicodedata.normalize("NFKC", texto)
    texto = texto.replace("\r\n", "\n").replace("\r", "\n")

    if not manter_tabelas:
        linhas = [ln for ln in texto.split("\n") if not eh_linha_de_tabela(ln)]
        texto = "\n".join(linhas)

    # Junta letra capitular isolada no início do bloco (ex.: "C\n\nom esta regra" -> "Com esta regra")
    texto = re.sub(r"(?m)^([A-ZÁÉÍÓÚÂÊÔÃÕÇ])\n+\s*([a-záéíóúâêôãõç])", r"\1\2", texto)

    # Junta hifenização em quebras de linha (incluindo hífen duplicado como "afastá- -lo")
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


def eh_ruido_bloco(rect: fitz.Rect, page_height: float, texto: str, manter_tabelas: bool = False) -> bool:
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