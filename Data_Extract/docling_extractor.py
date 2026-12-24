"""
Extrator de Alta Precisão baseado em IBM Docling (Layout + TableFormer) para Data_Extract.

Opera 100% offline (quando o cache HuggingFace já está populado) e recorta apenas
o intervalo de páginas solicitado em um PDF temporário, devolvendo exatamente o
mesmo contrato (paginas, destaques, tabelas_geral) de `slicing.extrair_paginas`.
"""

from __future__ import annotations

import os
import re
import tempfile
import unicodedata
from pathlib import Path
from typing import Any

import pymupdf

from table_parser import _linha_parece_cabecalho, renderizar_tabela_html

REGEX_TITULO_TABELA = re.compile(
    r"^(Tabela\s+\d+(?:-\d+)?\s*:[^\n]+|Exemplo\s+de\s+Tabela[^\n]*)$",
    re.IGNORECASE,
)
REGEX_CAPITULAR_SEPARADA = re.compile(r"(?:^|\n)([A-ZÁÉÍÓÚÂÊÔÃÕÇ])\s+([a-záéíóúâêôãõç]{2,})")


def _limpar_texto_docling(texto: str) -> str:
    txt = unicodedata.normalize("NFC", str(texto or "").strip())
    if not txt:
        return ""
    # Reúne capitulares separadas pelo layout (ex.: "P ersonagens" -> "Personagens")
    txt = REGEX_CAPITULAR_SEPARADA.sub(
        lambda m: (("\n" if m.group(0).startswith("\n") else "") + m.group(1) + m.group(2)),
        txt,
    )
    txt = re.sub(r"[ \t]+", " ", txt)
    return txt.strip()


def _converter_tabela_docling(table_item: Any, doc: Any, pag_ref: int, idx_tab: int, titulo: str = "") -> dict[str, Any] | None:
    """Converte um TableItem do Docling para o schema padrão do pipeline Data_Extract."""
    try:
        df = table_item.export_to_dataframe(doc=doc)
    except TypeError:
        df = table_item.export_to_dataframe()
    except Exception:
        return None
    if df is None or df.empty:
        return None

    cab_raw = [unicodedata.normalize("NFC", str(c or "").strip()) for c in list(df.columns)]
    # Remove sufixos ".1", ".2" adicionados automaticamente pelo pandas em cabeçalhos duplicados (ex.: "d%.1" -> "d%")
    cabecalhos = [re.sub(r"\.\d+$", "", c).strip() for c in cab_raw]
    corpo_linhas: list[list[str]] = []
    for _, row in df.iterrows():
        vals = [unicodedata.normalize("NFC", re.sub(r"\s+", " ", str(v or "").strip())) for v in row.tolist()]
        if any(vals):
            corpo_linhas.append(vals)

    if not cabecalhos or not corpo_linhas:
        return None

    tem_cabecalho = _linha_parece_cabecalho(cabecalhos) or any(cabecalhos)
    linhas_dict: list[dict[str, str]] = []
    for row in corpo_linhas:
        item_row: dict[str, str] = {}
        for col_i, val in enumerate(row):
            chave = cabecalhos[col_i] if col_i < len(cabecalhos) and cabecalhos[col_i] else f"coluna_{col_i + 1}"
            if chave in item_row and item_row[chave]:
                chave = f"{chave}_{col_i + 1}"
            item_row[chave] = val
        linhas_dict.append(item_row)

    return {
        "pagina": pag_ref,
        "tabela_indice": idx_tab,
        "titulo": titulo,
        "tem_cabecalho": tem_cabecalho,
        "cabecalhos": cabecalhos,
        "linhas": linhas_dict,
        "html": renderizar_tabela_html(cabecalhos, corpo_linhas, tem_cabecalho=tem_cabecalho),
    }


def extrair_paginas_docling(
    pdf_path: str,
    pag_inicio: int,
    pag_fim: int,
    offset: int = 0,
    manter_tabelas: bool = True,
    categoria: str = "",
    livro: str = "Herois de Arton",
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    """
    Extrai o intervalo [pag_inicio..pag_fim] (com offset) usando IBM Docling + TableFormer.
    Usa cache local offline por padrão (`HF_HUB_OFFLINE=1`).
    """
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    try:
        from docling.datamodel.base_models import InputFormat
        from docling.datamodel.pipeline_options import PdfPipelineOptions
        from docling.document_converter import DocumentConverter, PdfFormatOption
    except ImportError as exc:
        raise RuntimeError(
            "IBM Docling não está instalado no ambiente virtual. "
            "Instale com: python -m pip install docling --extra-index-url https://download.pytorch.org/whl/cpu"
        ) from exc

    ini_pdf = pag_inicio + offset
    fim_pdf = pag_fim + offset

    src = pymupdf.open(pdf_path)
    total = len(src)
    mapa_paginas: dict[int, tuple[int, int]] = {}  # pag_slice_1based -> (pag_ref, num_pag_pdf)

    slice_doc = pymupdf.open()
    for num_pag_pdf in range(ini_pdf, fim_pdf + 1):
        idx = num_pag_pdf - 1
        if 0 <= idx < total:
            slice_doc.insert_pdf(src, from_page=idx, to_page=idx)
            mapa_paginas[len(slice_doc)] = (num_pag_pdf - offset, num_pag_pdf)
    src.close()

    if len(slice_doc) == 0:
        slice_doc.close()
        return [], [], []

    tmp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(suffix=".pdf", delete=False) as tmp:
            tmp_path = Path(tmp.name)
        slice_doc.save(str(tmp_path))
        slice_doc.close()

        opts = PdfPipelineOptions()
        opts.do_ocr = False
        opts.do_table_structure = bool(manter_tabelas)
        converter = DocumentConverter(
            format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=opts)}
        )
        conv_res = converter.convert(str(tmp_path))
        doc = conv_res.document
    finally:
        if tmp_path and tmp_path.exists():
            try:
                tmp_path.unlink()
            except OSError:
                pass

    blocos_por_pag: dict[int, list[str]] = {p_slice: [] for p_slice in mapa_paginas}
    tabelas_geral: list[dict[str, Any]] = []
    destaques: list[dict[str, Any]] = []
    ultimo_titulo_tabela_por_pag: dict[int, str] = {}
    contador_tab_por_pag: dict[int, int] = {}

    for item, _level in doc.iterate_items():
        prov = getattr(item, "prov", None) or []
        pag_slice = int(prov[0].page_no) if prov else 1
        if pag_slice not in mapa_paginas:
            pag_slice = 1
        pag_ref, _pag_pdf = mapa_paginas[pag_slice]

        label = str(getattr(item, "label", "") or "").lower()
        cls_name = type(item).__name__.lower()

        if "table" in cls_name or label == "table":
            if not manter_tabelas:
                continue
            contador_tab_por_pag[pag_slice] = contador_tab_por_pag.get(pag_slice, 0) + 1
            titulo_tab = ultimo_titulo_tabela_por_pag.pop(pag_slice, "")
            tab_dict = _converter_tabela_docling(item, doc, pag_ref, contador_tab_por_pag[pag_slice], titulo=titulo_tab)
            if tab_dict:
                tabelas_geral.append(tab_dict)
            continue

        # Ignora cabeçalhos/rodapés de página já classificados pelo Docling
        if label in ("page_header", "page_footer"):
            continue

        txt_item = _limpar_texto_docling(getattr(item, "text", "") or "")
        if not txt_item:
            continue

        # Se for título explícito de tabela, guarda para vincular à tabela seguinte sem poluir a prosa
        if manter_tabelas and REGEX_TITULO_TABELA.match(txt_item):
            ultimo_titulo_tabela_por_pag[pag_slice] = txt_item
            continue

        if label == "list_item" and not txt_item.startswith(("•", "-", "–")):
            txt_item = f"• {txt_item}"

        blocos_por_pag[pag_slice].append(txt_item)

    paginas: list[dict[str, Any]] = []
    for p_slice in sorted(mapa_paginas.keys()):
        pag_ref, num_pag_pdf = mapa_paginas[p_slice]
        texto_pag = "\n\n".join(blocos_por_pag.get(p_slice, []))
        paginas.append(
            {
                "pagina": pag_ref,
                "pagina_pdf": num_pag_pdf,
                "texto": texto_pag,
            }
        )

    return paginas, destaques, tabelas_geral
