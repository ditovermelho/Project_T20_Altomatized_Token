import argparse
import json
import sys
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent
DEFAULT_PDF = BASE_DIR / "data" / "T20-Herois-de-Arton-v1-1.pdf"
DEFAULT_BRUTO_DIR = PROJECT_ROOT / "database" / "bruto"
DEFAULT_MANIFEST_PATH = PROJECT_ROOT / "pipeline_manifest.json"

if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from slicing import extrair_paginas
from table_parser import auditar_qualidade_extracao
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


def _carregar_secao_manifesto(secao_id: str, manifest_path: Path = DEFAULT_MANIFEST_PATH) -> tuple[dict[str, Any], dict[str, Any]]:
    if not manifest_path.exists():
        raise FileNotFoundError(f"Manifesto não encontrado em: {manifest_path}")
    dados = json.loads(manifest_path.read_text(encoding="utf-8"))
    for sec in dados.get("secoes", []):
        if str(sec.get("id", "")).strip() == secao_id.strip():
            return dados, sec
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


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Etapa 1 (CPU): Extração bruta de páginas, quadros de destaque e tabelas para database/bruto/"
    )
    parser.add_argument("--secao", type=str, default=None, help="ID de seção em pipeline_manifest.json (alternativa a --inicio/--fim)")
    parser.add_argument("--manifesto", type=Path, default=DEFAULT_MANIFEST_PATH, help="Caminho para pipeline_manifest.json")
    parser.add_argument("--pdf", type=Path, default=None, help="Caminho para o arquivo PDF de origem")
    parser.add_argument("--out", type=Path, default=None, help="Caminho explícito opcional do .jsonl bruto")
    parser.add_argument("--inicio", type=int, default=None, help="Página inicial conforme numeração do leitor")
    parser.add_argument("--fim", type=int, default=None, help="Página final conforme numeração do leitor")
    parser.add_argument("--offset", type=int, default=None, help="Incremento aplicado às páginas de leitura do PDF")
    parser.add_argument("--categoria", type=str, default=None, help="Categoria da seção extraída")
    parser.add_argument("--livro", type=str, default=None, help="Nome do livro para source_sugerido")
    parser.add_argument(
        "--ignorar-tabelas",
        action="store_true",
        help="Desativa a extração estruturada de tabelas (por padrão, tabelas são extraídas sem poluir o texto corrido)",
    )
    parser.add_argument(
        "--engine",
        choices=["pymupdf", "docling"],
        default="pymupdf",
        help="Motor de extração: 'pymupdf' (padrão rápido ~0,08s/pág) ou 'docling' (IBM TableFormer offline de alta precisão)",
    )
    args = parser.parse_args()

    if args.secao:
        dados_man, sec = _carregar_secao_manifesto(args.secao, args.manifesto)
        ext_cfg = sec.get("extracao", {})
        if args.pdf is None:
            pdf_sec = ext_cfg.get("pdf") or dados_man.get("pdf_padrao")
            if pdf_sec:
                args.pdf = PROJECT_ROOT / str(pdf_sec)
        if args.livro is None:
            livro_sec = ext_cfg.get("livro") or dados_man.get("livro_padrao")
            if livro_sec:
                args.livro = str(livro_sec)
        if args.inicio is None and ext_cfg.get("inicio") is not None:
            args.inicio = int(ext_cfg["inicio"])
        if args.fim is None and ext_cfg.get("fim") is not None:
            args.fim = int(ext_cfg["fim"])
        if args.offset is None and ext_cfg.get("offset") is not None:
            args.offset = int(ext_cfg["offset"])
        if args.categoria is None and ext_cfg.get("categoria") is not None:
            args.categoria = str(ext_cfg["categoria"])
        if args.out is None and ext_cfg.get("bruto"):
            args.out = PROJECT_ROOT / ext_cfg["bruto"]

    if args.pdf is None:
        args.pdf = DEFAULT_PDF
    if args.offset is None:
        args.offset = 0
    if args.categoria is None:
        args.categoria = ""
    if args.livro is None:
        args.livro = "Herois de Arton"

    if args.inicio is None or args.fim is None:
        parser.error("Informe --secao <id> OU os argumentos --inicio e --fim.")

    if not args.pdf.exists():
        print(f"PDF não encontrado em: {args.pdf}")
        return

    manter_tabelas = not args.ignorar_tabelas
    out_path = resolver_arquivo_saida_bruto(args.out, args.categoria, args.inicio, args.fim)

    if args.engine == "docling":
        from docling_extractor import extrair_paginas_docling

        paginas, destaques, tabelas_geral = extrair_paginas_docling(
            pdf_path=str(args.pdf),
            pag_inicio=args.inicio,
            pag_fim=args.fim,
            offset=args.offset,
            manter_tabelas=manter_tabelas,
            categoria=args.categoria,
            livro=args.livro,
        )
    else:
        paginas, destaques, tabelas_geral = extrair_paginas(
            pdf_path=str(args.pdf),
            pag_inicio=args.inicio,
            pag_fim=args.fim,
            offset=args.offset,
            manter_tabelas=manter_tabelas,
            categoria=args.categoria,
            livro=args.livro,
        )

    alertas_qa = auditar_qualidade_extracao(paginas, destaques, tabelas_geral)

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
    print(f"Motor utilizado: {args.engine}")
    print(f"Páginas processadas: {len(paginas)} (leitor {args.inicio} a {args.fim} | pdf {ini_pdf} a {fim_pdf})")
    print(f"Quadros de destaque isolados: {len(destaques)}")
    print(f"Tabelas estruturadas extraídas: {len(tabelas_geral)}")
    if alertas_qa:
        print(f"Alertas QA pós-extração ({len(alertas_qa)}):")
        for al in alertas_qa:
            print(f"  [QA ALERTA] {al}")
        if args.engine == "pymupdf":
            print("  [DICA] Para páginas com tabelas complexas ou colunas quebradas, re-execute com --engine docling.")
    else:
        print("Alertas QA pós-extração: 0 (nenhuma anomalia detectada)")
    print(f"Arquivo bruto gerado: {out_path}")
    if args.secao:
        _atualizar_status_manifesto(args.manifesto, args.secao, "extracao", "concluido")


if __name__ == "__main__":
    main()