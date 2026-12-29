r"""
Navegador local de PDFs T20 (`Data_Extract/navegador_pdf.py`) — versão CLI local do `pdf-navigator`.

Funções principais (100% local, sem LLM):
  - `--listar-pdfs`: lista PDFs disponíveis em `Data_Extract/data/`.
  - `--pdf <nome_ou_caminho>`: inspeciona TOC (sumário), calcula `offset` automático,
    conta statblocks por seção e sugere lotes balanceados (`--max-por-lote`).
  - `--checar-pack <pack>`: cruza (somente-leitura) os títulos encontrados com `t20-extras/packs/<pack>`.
  - `--registrar-manifesto`: registra lotes sugeridos diretamente em `pipeline_manifest.json` sem duplicar IDs.

Exemplos:
  python .\Data_Extract\navegador_pdf.py --listar-pdfs
  python .\Data_Extract\navegador_pdf.py --pdf "Atlas"
  python .\Data_Extract\navegador_pdf.py --pdf "Bestiario" --checar-pack ameacas-extras --max-por-lote 65
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path
from typing import Any, Callable

import pymupdf

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = PROJECT_ROOT / "Data_Extract" / "data"
MANIFEST_PATH = PROJECT_ROOT / "pipeline_manifest.json"

if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from LLM_Structurer.compendium_dedup import (
    PACKS_SISTEMA_T20_RELEVANTES,
    _ler_pack_com_alerta,
    carregar_nomes_existentes_pack,
    detectar_pasta_sistema_t20,
    normalizar_chave_dedup,
)
from qa_assets.status_projeto import detectar_pasta_modulo_t20, ler_nomes_compendio_readonly

PACKS_RELEVANTES_PADRAO: tuple[str, ...] = (
    "ameacas-extras",
    "raca-extras",
    "Parceiros-Extras",
    "poderes-extras",
    "equipamentos-extras",
    "itens-magicos-extras",
    "magias-extras",
    "classe-extras",
)

RE_STATBLOCK = re.compile(
    r"(?im)(?:^|\n)([^\n]{2,70})\s*\n+\s*ND\s+(?:1/4|1/2|\d+|S\+?)\b.*?\bDefesa\s+\d+",
    re.DOTALL,
)
RE_NUM_PAGINA_RODAPE = re.compile(r"^\s*(\d{1,3})\s*$")


def _slug(texto: str) -> str:
    txt = unicodedata.normalize("NFD", str(texto or ""))
    txt = "".join(c for c in txt if unicodedata.category(c) != "Mn")
    txt = re.sub(r"[^a-zA-Z0-9]+", "_", txt).strip("_").lower()
    return txt or "secao"


def listar_pdfs_disponiveis(data_dir: Path = DATA_DIR) -> list[dict[str, Any]]:
    if not data_dir.exists():
        return []
    resultado = []
    for pdf in sorted(data_dir.rglob("*.pdf")):
        try:
            with pymupdf.open(pdf) as doc:
                paginas = len(doc)
        except Exception:
            paginas = 0
        resultado.append({
            "relpath": str(pdf.relative_to(PROJECT_ROOT)).replace("\\", "/"),
            "nome": pdf.name,
            "paginas": paginas,
            "tamanho_mb": round(pdf.stat().st_size / 1e6, 1),
        })
    return resultado


def resolver_pdf(alvo: str, data_dir: Path = DATA_DIR) -> Path:
    p = Path(alvo)
    if p.exists() and p.is_file():
        return p.resolve()
    cand_root = PROJECT_ROOT / alvo
    if cand_root.exists() and cand_root.is_file():
        return cand_root.resolve()
    chave = _slug(alvo)
    pdfs = sorted(data_dir.rglob("*.pdf")) if data_dir.exists() else []
    for pdf in pdfs:
        if chave in _slug(pdf.stem):
            return pdf.resolve()
    raise FileNotFoundError(f"PDF não encontrado para '{alvo}' em {data_dir}")


def detectar_offset_pdf(doc: pymupdf.Document, amostra_paginas: int = 25) -> int:
    """Estima `offset = pagina_pdf - pagina_impressa` analisando números isolados no rodapé/topo."""
    diffs: dict[int, int] = {}
    total = len(doc)
    inicio = min(5, max(0, total - 1))
    fim = min(total, inicio + amostra_paginas)
    for idx in range(inicio, fim):
        linhas = [ln.strip() for ln in doc[idx].get_text("text").splitlines() if ln.strip()]
        candidatos = linhas[:2] + linhas[-2:]
        for ln in candidatos:
            m = RE_NUM_PAGINA_RODAPE.match(ln)
            if not m:
                continue
            num_impresso = int(m.group(1))
            pag_pdf = idx + 1
            diff = pag_pdf - num_impresso
            if -5 <= diff <= 15:
                diffs[diff] = diffs.get(diff, 0) + 1
    if not diffs:
        return 0
    return max(diffs.items(), key=lambda kv: kv[1])[0]


def mapear_secoes_pdf(pdf_path: Path, max_nivel_toc: int = 2) -> dict[str, Any]:
    """Extrai TOC, offset estimado, contagem de statblocks por seção e sugestões de lotes."""
    with pymupdf.open(pdf_path) as doc:
        total_paginas = len(doc)
        offset = detectar_offset_pdf(doc)
        toc = doc.get_toc() or []

        secoes: list[dict[str, Any]] = []
        entradas_filtradas = [t for t in toc if t[0] <= max_nivel_toc and t[2] >= 1]
        if not entradas_filtradas:
            entradas_filtradas = [[1, pdf_path.stem, 1]]

        for i, (nivel, titulo, pag_inicio) in enumerate(entradas_filtradas):
            pag_fim = total_paginas
            for j in range(i + 1, len(entradas_filtradas)):
                if entradas_filtradas[j][0] <= nivel:
                    pag_fim = max(pag_inicio, entradas_filtradas[j][2] - 1)
                    break

            statblocks: list[str] = []
            for pno in range(max(1, pag_inicio), min(total_paginas, pag_fim) + 1):
                txt = doc[pno - 1].get_text("text")
                for m in RE_STATBLOCK.finditer(txt):
                    nome_cand = re.sub(r"\s+", " ", m.group(1)).strip()
                    if len(nome_cand) >= 3 and not nome_cand.lower().startswith("tabela "):
                        statblocks.append(nome_cand)

            secoes.append({
                "nivel": nivel,
                "titulo": str(titulo).strip(),
                "pdf_inicio": pag_inicio,
                "pdf_fim": pag_fim,
                "leitor_inicio": max(1, pag_inicio - offset),
                "leitor_fim": max(1, pag_fim - offset),
                "total_paginas": pag_fim - pag_inicio + 1,
                "statblocks_estimados": len(statblocks),
                "amostra_statblocks": statblocks[:5],
                "todos_statblocks": statblocks,
            })

    return {
        "pdf": str(pdf_path.relative_to(PROJECT_ROOT)).replace("\\", "/")
        if pdf_path.is_relative_to(PROJECT_ROOT)
        else str(pdf_path),
        "total_paginas": total_paginas,
        "offset_estimado": offset,
        "secoes": secoes,
    }


def carregar_nomes_existentes_packs(
    checar_pack: str | None = "todos",
    pasta_modulo: Path | None = None,
    packs_padrao: tuple[str, ...] = PACKS_RELEVANTES_PADRAO,
    loader_fn: Callable[[str, Path | None], set[str]] | None = None,
    incluir_sistema_t20: bool = True,
    pasta_sistema_t20: Path | None = None,
    sistema_leitor_fn: Callable[[Path], set[str]] | None = None,
) -> tuple[set[str], list[str]]:
    """
    Carrega e unifica (somente-leitura) os nomes já existentes nos compêndios do módulo `t20-extras`
    e, quando `incluir_sistema_t20=True`, também nos packs do sistema base `systems/tormenta20/packs/*`.
    - `checar_pack="todos"` (padrão): carrega todos os packs existentes em `packs_padrao` + sistema `tormenta20`.
    - `checar_pack="nenhum"`: desativa a checagem contra packs.
    - `checar_pack="pack1,pack2"` ou nome único: carrega os packs informados (e correspondentes do sistema).
    Retorna `(nomes_normalizados_unificados, lista_de_packs_carregados)`.
    """
    modo = str(checar_pack or "todos").strip()
    if modo.lower() in ("nenhum", "none", "off"):
        return set(), []

    modulo_dir = pasta_modulo or detectar_pasta_modulo_t20()
    packs_dir = (modulo_dir / "packs") if modulo_dir else None
    loader = loader_fn or (
        lambda pn, md: carregar_nomes_existentes_pack(
            pn,
            pasta_modulo=md,
            incluir_sistema_t20=(incluir_sistema_t20 and modo.lower() not in ("todos", "all")),
            pasta_sistema_t20=pasta_sistema_t20,
            leitor_fn=sistema_leitor_fn,
        )
    )

    if modo.lower() in ("todos", "all"):
        alvos = [p for p in packs_padrao if packs_dir and packs_dir.exists() and (packs_dir / p).exists()]
    else:
        alvos = [p.strip() for p in modo.split(",") if p.strip()]

    existentes: set[str] = set()
    carregados: list[str] = []
    for pack_nome in alvos:
        nomes = loader(pack_nome, modulo_dir)
        if nomes or (packs_dir and (packs_dir / pack_nome).exists()):
            carregados.append(pack_nome)
            existentes.update(nomes)

    if incluir_sistema_t20 and modo.lower() in ("todos", "all"):
        sys_dir = pasta_sistema_t20 or detectar_pasta_sistema_t20(pasta_modulo=pasta_modulo)
        sys_packs_dir = (sys_dir / "packs") if sys_dir else None
        if sys_packs_dir and sys_packs_dir.exists():
            leitor_sys = sistema_leitor_fn or ler_nomes_compendio_readonly
            for sp in PACKS_SISTEMA_T20_RELEVANTES:
                sp_dir = sys_packs_dir / sp
                if sp_dir.exists():
                    brutos_sys = _ler_pack_com_alerta(sp_dir, f"tormenta20:{sp}", leitor_sys)
                    carregados.append(f"tormenta20:{sp}")
                    existentes.update(normalizar_chave_dedup(n) for n in brutos_sys if n)

    return existentes, carregados


def sugerir_lotes_balanceados(
    secoes: list[dict[str, Any]],
    max_por_lote: int = 70,
    nivel_alvo: int = 2,
    existentes: set[str] | None = None,
) -> list[dict[str, Any]]:
    """Agrupa subseções contíguas em lotes balanceados respeitando `max_por_lote` statblocks.
    Quando `existentes` é informado, ignora seções cujos statblocks já estejam 100% no módulo.
    """
    def _contar_novos(sec: dict[str, Any]) -> int:
        if not existentes:
            return int(sec.get("statblocks_estimados", 0))
        todos = sec.get("todos_statblocks")
        if not todos:
            return int(sec.get("statblocks_estimados", 0))
        return sum(1 for n in todos if normalizar_chave_dedup(n) not in existentes)

    elegiveis = [s for s in secoes if s["nivel"] == nivel_alvo and _contar_novos(s) > 0]
    if not elegiveis:
        elegiveis = [s for s in secoes if _contar_novos(s) > 0]
    if not elegiveis:
        return []

    lotes: list[dict[str, Any]] = []
    atual: list[dict[str, Any]] = []
    acum = 0
    for sec in elegiveis:
        qtd = _contar_novos(sec)
        if atual and (acum + qtd > max_por_lote):
            lotes.append(_fechar_lote(len(lotes) + 1, atual, acum))
            atual = [sec]
            acum = qtd
        else:
            atual.append(sec)
            acum += qtd
    if atual:
        lotes.append(_fechar_lote(len(lotes) + 1, atual, acum))
    return lotes


def _fechar_lote(idx: int, subsecoes: list[dict[str, Any]], total_sb: int) -> dict[str, Any]:
    return {
        "lote": idx,
        "leitor_inicio": subsecoes[0]["leitor_inicio"],
        "leitor_fim": subsecoes[-1]["leitor_fim"],
        "statblocks_estimados": total_sb,
        "subsecoes": [
            {"nome": s["titulo"], "inicio": s["leitor_inicio"], "fim": s["leitor_fim"]}
            for s in subsecoes
        ],
    }


def registrar_lotes_manifesto(
    mapa: dict[str, Any],
    lotes: list[dict[str, Any]],
    prefixo: str,
    livro: str,
    pack: str = "ameacas-extras",
    tipo_padrao: str = "npc",
    manifest_path: Path = MANIFEST_PATH,
) -> int:
    """Adiciona lotes sugeridos ao `pipeline_manifest.json` sem sobrescrever IDs já existentes."""
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    secoes_exist = manifest.setdefault("secoes", [])
    ids_exist = {s.get("id") for s in secoes_exist}
    adicionadas = 0

    for lt in lotes:
        sid = f"{_slug(prefixo)}_lote_{lt['lote']:02d}"
        if sid in ids_exist:
            continue
        secoes_exist.append({
            "id": sid,
            "titulo": f"{livro} — Lote {lt['lote']:02d} (p. {lt['leitor_inicio']}-{lt['leitor_fim']})",
            "extracao": {
                "pdf": mapa["pdf"],
                "livro": livro,
                "inicio": lt["leitor_inicio"],
                "fim": lt["leitor_fim"],
                "offset": mapa["offset_estimado"],
                "categoria": f"{livro} Lote {lt['lote']:02d}",
                "bruto": f"database/bruto/bruto_{sid}.jsonl",
            },
            "segmentacao": {
                "modo": "ameacas" if tipo_padrao == "npc" else "blocos",
                "separar_regras": False,
                "inicio_itens": None,
                "categoria_itens": f"{livro} Lote {lt['lote']:02d}",
                "saida_itens": f"database/extraido/extraido_{sid}.jsonl",
                "saida_regras": None,
            },
            "estruturacao": [
                {
                    "entrada": f"database/extraido/extraido_{sid}.jsonl",
                    "caso": pack,
                    "tipo_padrao": tipo_padrao,
                    "subtipo": "",
                    "pack": pack,
                    "pasta_mundo": livro,
                    "subsecoes": lt["subsecoes"],
                    "saida_foundry": f"foundrymodule/foundry_{sid}.json",
                    "fila_imagens": f"image_queue/fila_imagens_{sid}.json",
                }
            ],
            "status": {
                "extracao": "pendente",
                "segmentacao": "pendente",
                "estruturacao": "pendente",
                "validacao": "pendente",
                "assets": "pendente",
                "importacao": "pendente",
            },
        })
        ids_exist.add(sid)
        adicionadas += 1

    if adicionadas > 0:
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return adicionadas


def main() -> None:
    parser = argparse.ArgumentParser(description="Navegador local de PDFs T20 (TOC, offset, lotes e diff contra packs).")
    parser.add_argument("--listar-pdfs", action="store_true", help="Lista os PDFs encontrados em Data_Extract/data/")
    parser.add_argument("--pdf", type=str, default=None, help="Nome parcial ou caminho do PDF a mapear")
    parser.add_argument("--max-nivel", type=int, default=2, help="Profundidade máxima do sumário (padrão: 2)")
    parser.add_argument("--max-por-lote", type=int, default=70, help="Máximo estimado de statblocks por lote")
    parser.add_argument(
        "--checar-pack",
        type=str,
        default="todos",
        help="Compara statblocks encontrados com pack(s) de t20-extras ('todos' por padrão, nome do pack ou 'nenhum')",
    )
    parser.add_argument("--registrar-manifesto", action="store_true", help="Registra os lotes sugeridos em pipeline_manifest.json")
    parser.add_argument("--prefixo", type=str, default=None, help="Prefixo de ID ao registrar no manifesto (ex.: bestiario_cap1)")
    parser.add_argument("--livro", type=str, default=None, help="Nome limpo do livro ao registrar no manifesto")
    parser.add_argument("--pack", type=str, default="ameacas-extras", help="Pack alvo ao registrar no manifesto")
    args = parser.parse_args()

    if args.listar_pdfs:
        pdfs = listar_pdfs_disponiveis()
        print(f"PDFs em Data_Extract/data/ ({len(pdfs)}):")
        for item in pdfs:
            print(f"  - {item['nome']} ({item['paginas']} págs | {item['tamanho_mb']} MB)")
        return

    if not args.pdf:
        parser.error("Informe --pdf <nome> ou --listar-pdfs.")

    pdf_path = resolver_pdf(args.pdf)
    mapa = mapear_secoes_pdf(pdf_path, max_nivel_toc=args.max_nivel)
    print(f"\n=== NAVEGADOR PDF LOCAL: {mapa['pdf']} ===")
    print(f"Páginas: {mapa['total_paginas']} | Offset estimado: {mapa['offset_estimado']}")

    existentes, packs_carregados = carregar_nomes_existentes_packs(args.checar_pack)
    if packs_carregados:
        print(
            f"Packs carregados (somente-leitura, modo '{args.checar_pack}'): "
            f"{len(packs_carregados)} pack(s) [{', '.join(packs_carregados)}] -> {len(existentes)} entradas existentes."
        )

    print("\nSeções do Sumário:")
    for s in mapa["secoes"]:
        indent = "  " * s["nivel"]
        extra = ""
        if existentes and s["todos_statblocks"]:
            ja = sum(1 for n in s["todos_statblocks"] if normalizar_chave_dedup(n) in existentes)
            extra = f" | já no módulo: {ja}/{s['statblocks_estimados']}"
        print(
            f"{indent}- {s['titulo']} | p.{s['leitor_inicio']}-{s['leitor_fim']} "
            f"(PDF {s['pdf_inicio']}-{s['pdf_fim']}, {s['total_paginas']}p) | ~{s['statblocks_estimados']} statblocks{extra}"
        )

    lotes = sugerir_lotes_balanceados(mapa["secoes"], max_por_lote=args.max_por_lote, existentes=existentes or None)
    if lotes:
        print(f"\nLotes sugeridos (máx ~{args.max_por_lote} statblocks/lote):")
        for lt in lotes:
            nomes_sub = ", ".join(sub["nome"] for sub in lt["subsecoes"])
            print(
                f"  Lote {lt['lote']:02d}: p.{lt['leitor_inicio']}-{lt['leitor_fim']} "
                f"(~{lt['statblocks_estimados']} statblocks) -> {nomes_sub}"
            )

    if args.registrar_manifesto:
        if not args.prefixo or not args.livro:
            parser.error("Para --registrar-manifesto informe --prefixo e --livro.")
        qtd = registrar_lotes_manifesto(mapa, lotes, prefixo=args.prefixo, livro=args.livro, pack=args.pack)
        print(f"\nManifesto atualizado: {qtd} nova(s) seção(ões) registrada(s).")


if __name__ == "__main__":
    main()
