import argparse
import json
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent
DEFAULT_PDF = BASE_DIR / "data" / "T20-Herois-de-Arton-v1-1.pdf"
DEFAULT_OUT_DIR = PROJECT_ROOT / "database"

if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from slicing import extrair_paginas, fatiar_entradas
from text_cleaning import sanitizar_categoria_arquivo


def resolver_arquivo_saida(out_arg: Path | None, categoria: str) -> Path:
    if out_arg is not None:
        return out_arg
    slug = sanitizar_categoria_arquivo(categoria)
    nome_arquivo = f"extraido_{slug}.jsonl" if slug else "extraido.jsonl"
    return DEFAULT_OUT_DIR / nome_arquivo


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
    parser.add_argument(
        "--titulos",
        type=str,
        nargs="*",
        default=[],
        help="Lista opcional de títulos específicos a extrair",
    )
    parser.add_argument(
        "--manter-tabelas",
        action="store_true",
        help="Mantém linhas e extrai tabelas estruturadas em dicionário e HTML",
    )
    parser.add_argument(
        "--modo-titulos",
        action="store_true",
        help="Trata títulos/subtítulos como entradas, agrupando o texto até o próximo título",
    )
    args = parser.parse_args()

    if not args.pdf.exists():
        print(f"PDF não encontrado em: {args.pdf}")
        return

    out_path = resolver_arquivo_saida(args.out, args.categoria)
    paginas, destaques, tabelas_geral = extrair_paginas(
        pdf_path=str(args.pdf),
        pag_inicio=args.inicio,
        pag_fim=args.fim,
        offset=args.offset,
        manter_tabelas=args.manter_tabelas,
        categoria=args.categoria,
        livro=args.livro,
    )
    registros = fatiar_entradas(
        paginas=paginas,
        destaques=destaques,
        categoria=args.categoria,
        livro=args.livro,
        primeiro=args.primeiro,
        ultimo=args.ultimo,
        modo_titulos=args.modo_titulos,
        titulos=args.titulos,
        tabelas_geral=tabelas_geral,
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