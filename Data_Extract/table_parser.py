import html as html_lib
import re
import fitz


def _escapar_celula(valor: str) -> str:
    return html_lib.escape(valor, quote=True)


def _desmembrar_celula_fundida(row: list[str]) -> list[str]:
    if len(row) == 2 and row[0] and not row[1]:
        m = re.match(r"^(.+?)\s+([+\-–—]?\d+(?:d\d+)?%?)$", row[0].strip())
        if m:
            return [m.group(1).strip(), m.group(2).strip()]
    return row


def extrair_tabelas_pagina(page: fitz.Page, pag_ref: int) -> list[dict]:
    tabelas_extraidas: list[dict] = []
    try:
        finder = page.find_tables()
    except Exception:
        return tabelas_extraidas

    for idx, tab in enumerate(finder.tables, start=1):
        dados = tab.extract()
        if not dados:
            continue

        linhas_limpas = [
            [re.sub(r"\s+", " ", cel.strip()) if cel else "" for cel in linha]
            for linha in dados
            if any(cel and cel.strip() for cel in linha)
        ]
        if not linhas_limpas:
            continue

        num_cols = max(len(r) for r in linhas_limpas)
        grade = [r + [""] * (num_cols - len(r)) for r in linhas_limpas]

        cols_uteis = [
            c_idx
            for c_idx in range(num_cols)
            if any(grade[r_idx][c_idx] for r_idx in range(len(grade)))
        ]
        if not cols_uteis:
            continue

        grade_filtrada = [[linha[c_idx] for c_idx in cols_uteis] for linha in grade]
        cabecalhos = grade_filtrada[0]
        corpo_bruto = grade_filtrada[1:] if len(grade_filtrada) > 1 else []

        corpo_linhas: list[list[str]] = []
        for row in corpo_bruto:
            if not any(cel.strip() for cel in row):
                continue
            linha_ajustada = _desmembrar_celula_fundida(row)
            if len(linha_ajustada) < len(cabecalhos):
                linha_ajustada = linha_ajustada + [""] * (len(cabecalhos) - len(linha_ajustada))
            elif len(linha_ajustada) > len(cabecalhos):
                linha_ajustada = linha_ajustada[: len(cabecalhos)]
            corpo_linhas.append(linha_ajustada)

        linhas_dict: list[dict[str, str]] = []
        for row in corpo_linhas:
            item_row: dict[str, str] = {}
            for col_i, val in enumerate(row):
                chave = (
                    cabecalhos[col_i]
                    if col_i < len(cabecalhos) and cabecalhos[col_i]
                    else f"coluna_{col_i + 1}"
                )
                if chave in item_row and item_row[chave]:
                    chave = f"{chave}_{col_i + 1}"
                item_row[chave] = val
            linhas_dict.append(item_row)

        th_html = "".join(f"<th>{_escapar_celula(h)}</th>" for h in cabecalhos)
        thead_html = f"<thead><tr>{th_html}</tr></thead>"
        tbody_rows = []
        for row in corpo_linhas:
            tds = "".join(f"<td>{_escapar_celula(c)}</td>" for c in row)
            tbody_rows.append(f"<tr>{tds}</tr>")
        tbody_html = f"<tbody>{''.join(tbody_rows)}</tbody>" if tbody_rows else ""

        tabelas_extraidas.append(
            {
                "pagina": pag_ref,
                "tabela_indice": idx,
                "cabecalhos": cabecalhos,
                "linhas": linhas_dict,
                "html": f"<table>{thead_html}{tbody_html}</table>",
            }
        )

    return tabelas_extraidas