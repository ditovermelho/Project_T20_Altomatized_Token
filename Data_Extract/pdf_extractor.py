import argparse
import json
import re
import unicodedata
from pathlib import Path

import fitz  # PyMuPDF

BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent
DEFAULT_PDF = BASE_DIR / "data" / "T20-Herois-de-Arton-v1-1.pdf"
DEFAULT_OUT_DIR = PROJECT_ROOT / "database"

REGEX_ENTRADA_TITULO = re.compile(
    r"(?:^|\n\n)([A-ZÁÉÍÓÚÂÊÔÃÕÇ][^\n.]{1,80}?)\.(?=\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇa-záéíóúâêôãõç0-9\"“\(])"
)


def sanitizar_categoria_arquivo(categoria: str) -> str:
    limpa = unicodedata.normalize("NFKD", categoria.strip())
    limpa = "".join(ch for ch in limpa if not unicodedata.combining(ch))
    limpa = limpa.lower()
    limpa = re.sub(r"[^a-z0-9_-]+", "_", limpa)
    limpa = re.sub(r"_+", "_", limpa).strip("_-")
    return limpa


def resolver_arquivo_saida(out_arg: Path | None, categoria: str) -> Path:
    if out_arg is not None:
        return out_arg
    slug = sanitizar_categoria_arquivo(categoria)
    nome_arquivo = f"extraido_{slug}.jsonl" if slug else "extraido.jsonl"
    return DEFAULT_OUT_DIR / nome_arquivo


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


def normalizar_texto(texto: str) -> str:
    texto = unicodedata.normalize("NFKC", texto)
    texto = texto.replace("\r\n", "\n").replace("\r", "\n")

    linhas = [ln for ln in texto.split("\n") if not eh_linha_de_tabela(ln)]
    texto = "\n".join(linhas)

    # Junta palavras separadas por hífen na quebra de linha
    texto = re.sub(r"(\w+)-\s*\n+\s*(\w+)", r"\1\2", texto)

    # Quebra simples dentro de parágrafo vira espaço
    texto = re.sub(r"(?<!\n)\n(?!\n)", " ", texto)

    # Une \n\n que cortaram uma frase no meio
    texto = re.sub(r"([^-–—.!?:\n])\n\n+([^\s])", r"\1 \2", texto)
    texto = re.sub(r"\n\n+([a-zà-öø-ÿ])", r" \1", texto)

    texto = re.sub(r"[ \t]+", " ", texto)
    texto = re.sub(r"\n{3,}", "\n\n", texto)
    return texto.strip()


def eh_ruido_bloco(rect: fitz.Rect, page_height: float, texto: str) -> bool:
    limpo = texto.strip()
    if not limpo:
        return True
    if rect.y0 < page_height * 0.06 or rect.y1 > page_height * 0.94:
        return True
    if re.fullmatch(r"\d{1,4}", limpo):
        return True
    if eh_linha_de_tabela(limpo):
        return True
    return False


def extrair_paginas(
    pdf_path: Path,
    pag_inicio: int,
    pag_fim: int,
    offset: int = 0,
) -> list[dict]:
    ini_pdf = pag_inicio + offset
    fim_pdf = pag_fim + offset

    doc = fitz.open(pdf_path)
    total = len(doc)
    paginas = []

    for num_pag_pdf in range(ini_pdf, fim_pdf + 1):
        idx = num_pag_pdf - 1
        if idx < 0 or idx >= total:
            continue

        page = doc[idx]
        altura = page.rect.height
        largura = page.rect.width

        blocos_validos = []
        for x0, y0, x1, y1, txt, _block_no, block_type in page.get_text("blocks"):
            if block_type != 0:
                continue
            if eh_ruido_bloco(fitz.Rect(x0, y0, x1, y1), altura, txt):
                continue
            coluna = 0 if (x0 + x1) / 2 < largura * 0.52 else 1
            blocos_validos.append((coluna, y0, x0, normalizar_texto(txt)))

        blocos_validos.sort(key=lambda item: (item[0], item[1], item[2]))
        texto_pag = "\n\n".join(item[3] for item in blocos_validos if item[3])

        pag_ref = num_pag_pdf - offset
        paginas.append(
            {
                "pagina": pag_ref,
                "pagina_pdf": num_pag_pdf,
                "texto": texto_pag,
            }
        )

    doc.close()
    return paginas


def fatiar_entradas(
    paginas: list[dict],
    categoria: str,
    livro: str,
    primeiro: str | None = None,
    ultimo: str | None = None,
) -> list[dict]:
    marcadores = []
    partes = []
    cursor = 0

    for p in paginas:
        marcadores.append((cursor, p["pagina"]))
        if p["texto"]:
            partes.append(p["texto"])
            cursor += len(p["texto"]) + 2

    corpo = "\n\n".join(partes)
    matches = list(REGEX_ENTRADA_TITULO.finditer(corpo))

    if not matches:
        return [
            {
                "nome": f"Pagina_{p['pagina']}",
                "categoria": categoria,
                "pagina": p["pagina"],
                "source_sugerido": f"{livro}, p{p['pagina']}",
                "texto_limpo": p["texto"],
            }
            for p in paginas
        ]

    idx_inicio = 0
    if primeiro:
        alvo_ini = primeiro.strip().lower()
        for i, m in enumerate(matches):
            if m.group(1).strip().lower() == alvo_ini:
                idx_inicio = i
                break

    idx_fim = len(matches) - 1
    corte_exato_ultimo = None
    if ultimo:
        alvo_fim = ultimo.strip().lower()
        for i in range(idx_inicio, len(matches)):
            if matches[i].group(1).strip().lower() == alvo_fim:
                idx_fim = i
                if i + 1 < len(matches):
                    corte_exato_ultimo = matches[i + 1].start()
                break

    selecionados = matches[idx_inicio : idx_fim + 1]
    registros = []

    for pos_local, m in enumerate(selecionados):
        nome = m.group(1).strip()
        inicio_corpo = m.end()

        if pos_local + 1 < len(selecionados):
            fim_corpo = selecionados[pos_local + 1].start()
        elif corte_exato_ultimo is not None:
            fim_corpo = corte_exato_ultimo
        else:
            fim_corpo = len(corpo)

        texto_item = corpo[inicio_corpo:fim_corpo].strip()
        texto_item = re.sub(
            r"(?:\s*acess[oó]rio\s+categoria\s+pre[cç]o)+.*$",
            "",
            texto_item,
            flags=re.IGNORECASE,
        ).strip()
        texto_item = re.sub(r"\s+", " ", texto_item).strip()

        pag_ref = marcadores[0][1] if marcadores else 0
        for pos_mar, num_pag in marcadores:
            if pos_mar <= m.start():
                pag_ref = num_pag
            else:
                break

        registros.append(
            {
                "nome": nome,
                "categoria": categoria,
                "pagina": pag_ref,
                "source_sugerido": f"{livro}, p{pag_ref}",
                "texto_limpo": texto_item,
            }
        )

    return registros


def main() -> None:
    parser = argparse.ArgumentParser(description="Extrator genérico de PDFs para .jsonl")
    parser.add_argument("--pdf", type=Path, default=DEFAULT_PDF)
    parser.add_argument("--out", type=Path, default=None, help="Caminho explícito opcional do .jsonl")
    parser.add_argument("--inicio", type=int, required=True)
    parser.add_argument("--fim", type=int, required=True)
    parser.add_argument("--offset", type=int, default=0, help="Incremento aplicado às páginas de leitura do PDF")
    parser.add_argument("--categoria", type=str, default="", help="Categoria da extração")
    parser.add_argument("--livro", type=str, default="Herois de Arton")
    parser.add_argument("--primeiro", type=str, default=None, help="Primeiro título a extrair")
    parser.add_argument("--ultimo", type=str, default=None, help="Último título a extrair")
    args = parser.parse_args()

    if not args.pdf.exists():
        print(f"PDF não encontrado em: {args.pdf}")
        return

    out_path = resolver_arquivo_saida(args.out, args.categoria)
    paginas = extrair_paginas(args.pdf, args.inicio, args.fim, args.offset)
    registros = fatiar_entradas(
        paginas,
        categoria=args.categoria,
        livro=args.livro,
        primeiro=args.primeiro,
        ultimo=args.ultimo,
    )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8") as f:
        for reg in registros:
            f.write(json.dumps(reg, ensure_ascii=False) + "\n")

    ini_pdf = args.inicio + args.offset
    fim_pdf = args.fim + args.offset
    print(f"Páginas processadas: {len(paginas)} (leitor {args.inicio} a {args.fim} | pdf {ini_pdf} a {fim_pdf})")
    print(f"Registros gravados: {len(registros)}")
    print(f"Arquivo gerado: {out_path}")


if __name__ == "__main__":
    main()