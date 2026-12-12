import argparse
import json
import sys
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent
DEFAULT_PDF = BASE_DIR / "data" / "T20-Herois-de-Arton-v1-1.pdf"
DEFAULT_BRUTO_DIR = PROJECT_ROOT / "database" / "bruto"

if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from slicing import extrair_paginas
from text_cleaning import sanitizar_categoria_arquivo


def resolver_arquivo_saida_bruto(out_arg: Path | None, categoria: str, pag_inicio: int, pag_fim: int) -> Path:
    if out_arg is not None:
        return out_arg
    slug = sanitizar_categoria_arquivo(categoria)
    if slug:
        nome_arquivo = f"bruto_{slug}.jsonl"
    else:
        nome_arquivo = f"bruto_p{pag_inicio}_a_p{pag_fim}.jsonl"
    return DEFAULT_BRUTO_DIR / nome_arquivo


def montar_registros_brutos(
    paginas: list[dict[str, Any]],
    destaques: list[dict[str, Any]],
    tabelas_geral: list[dict[str, Any]],
    categoria: str,
    livro: str,
) -> list[dict[str, Any]]:
    """Organiza os dados extraídos por página, preservando texto corrido, destaques e tabelas."""
    destaques_por_pag: dict[int, list[dict[str, Any]]] = {}
    for dest in destaques:
        pag = int(dest.get("pagina", 0))
        dest_limpo = {k: v for k, v in dest.items() if k != "_tipo"}
        destaques_por_pag.setdefault(pag, []).append(dest_limpo)

    tabelas_por_pag: dict[int, list[dict[str, Any]]] = {}
    for tab in tabelas_geral:
        pag = int(tab.get("pagina", 0))
        tab_limpa = {k: v for k, v in tab.items() if k != "pagina"}
        tabelas_por_pag.setdefault(pag, []).append(tab_limpa)

    registros_brutos: list[dict[str, Any]] = []
    for pag_info in paginas:
        pag_ref = int(pag_info["pagina"])
        pag_pdf = int(pag_info["pagina_pdf"])
        texto_limpo = str(pag_info.get("texto", "")).strip()

        registro: dict[str, Any] = {
            "tipo_registro": "pagina",
            "categoria": categoria,
            "pagina": pag_ref,
            "pagina_pdf": pag_pdf,
            "source_sugerido": f"{livro}, p{pag_ref}",
            "texto_limpo": texto_limpo,
            "destaques": destaques_por_pag.get(pag_ref, []),
            "tabelas": tabelas_por_pag.get(pag_ref, []),
        }
        registros_brutos.append(registro)

    return registros_brutos


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Etapa 1 (CPU): Extração bruta de páginas, quadros de destaque e tabelas para database/bruto/"
    )
    parser.add_argument("--pdf", type=Path, default=DEFAULT_PDF, help="Caminho para o arquivo PDF de origem")
    parser.add_argument("--out", type=Path, default=None, help="Caminho explícito opcional do .jsonl bruto")
    parser.add_argument("--inicio", type=int, required=True, help="Página inicial conforme numeração do leitor")
    parser.add_argument("--fim", type=int, required=True, help="Página final conforme numeração do leitor")
    parser.add_argument("--offset", type=int, default=0, help="Incremento aplicado às páginas de leitura do PDF")
    parser.add_argument("--categoria", type=str, default="", help="Categoria da seção extraída")
    parser.add_argument("--livro", type=str, default="Herois de Arton", help="Nome do livro para source_sugerido")
    parser.add_argument(
        "--ignorar-tabelas",
        action="store_true",
        help="Desativa a extração estruturada de tabelas (por padrão, tabelas são extraídas sem poluir o texto corrido)",
    )
    args = parser.parse_args()

    if not args.pdf.exists():
        print(f"PDF não encontrado em: {args.pdf}")
        return

    manter_tabelas = not args.ignorar_tabelas
    out_path = resolver_arquivo_saida_bruto(args.out, args.categoria, args.inicio, args.fim)

    paginas, destaques, tabelas_geral = extrair_paginas(
        pdf_path=str(args.pdf),
        pag_inicio=args.inicio,
        pag_fim=args.fim,
        offset=args.offset,
        manter_tabelas=manter_tabelas,
        categoria=args.categoria,
        livro=args.livro,
    )

    registros_brutos = montar_registros_brutos(
        paginas=paginas,
        destaques=destaques,
        tabelas_geral=tabelas_geral,
        categoria=args.categoria,
        livro=args.livro,
    )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8") as f:
        for reg in registros_brutos:
            f.write(json.dumps(reg, ensure_ascii=False) + "\n")

    ini_pdf = args.inicio + args.offset
    fim_pdf = args.fim + args.offset
    print(f"Páginas processadas: {len(paginas)} (leitor {args.inicio} a {args.fim} | pdf {ini_pdf} a {fim_pdf})")
    print(f"Quadros de destaque isolados: {len(destaques)}")
    print(f"Tabelas estruturadas extraídas: {len(tabelas_geral)}")
    print(f"Arquivo bruto gerado: {out_path}")


if __name__ == "__main__":
    main()