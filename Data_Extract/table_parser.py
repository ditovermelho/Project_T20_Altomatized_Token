import html as html_lib
import re
import unicodedata
import pymupdf

from text_cleaning import converter_sobrescritos_linha

CLASSES_T20_CONHECIDAS = (
    "Arcanista",
    "Bárbaro",
    "Bardo",
    "Bucaneiro",
    "Caçador",
    "Cavaleiro",
    "Clérigo",
    "Druida",
    "Frade",
    "Guerreiro",
    "Inventor",
    "Ladino",
    "Lutador",
    "Místico",
    "Nobre",
    "Paladino",
    "Treinador",
)

REGEX_PALAVRAS_CABECALHO = re.compile(
    r"\b("
    r"classe|complica[çc][õo]es|tabela|d\d+|1d\d+|2d\d+|nome|custo|pre[çc]o|espa[çc]o|"
    r"benef[íi]cio|efeito|patamar|nd|idade|faixa|terreno|constru[çc][ãa]o|unidade|tipo|"
    r"b[ôo]nus|penalidade|localiza[çc][ãa]o|resultado|cr[íi]tico|falha|modificador|"
    r"descri[çc][ãa]o|requisito|cd|ego|tamanho|prato|ingrediente|dano|ataque|defesa|"
    r"pv|pm|rodada|dura[çc][ãa]o|alcance|alvo|categoria|item|itens|regra|poder"
    r")\b",
    re.IGNORECASE,
)


def _escapar_celula(valor: str) -> str:
    return html_lib.escape(valor, quote=True)


def _linha_parece_cabecalho(row: list[str]) -> bool:
    """Retorna True se a primeira linha parecer um cabeçalho real de tabela (e não dados)."""
    nao_vazias = [c.strip() for c in row if c and c.strip()]
    if not nao_vazias:
        return False
    # Cabeçalhos reais raramente terminam com símbolos de complicação (†) ou pontuação de frase
    if any("†" in c or c.endswith(".") for c in nao_vazias):
        return False
    # Se ao menos uma célula contém termo clássico de cabeçalho de tabela T20
    if any(REGEX_PALAVRAS_CABECALHO.search(c) for c in nao_vazias):
        return True
    return False


def _desmembrar_celula_fundida(row: list[str], cabecalhos: list[str] | None = None) -> list[str]:
    """Desmembra linhas onde o PyMuPDF fundiu 2+ colunas na primeira célula deixando a segunda vazia."""
    if len(row) < 2 or not row[0] or any(c.strip() for c in row[1:]):
        return row

    texto = row[0].strip()
    cab0 = (cabecalhos[0].strip().lower() if cabecalhos and cabecalhos[0] else "")

    # Caso 1: Tabela de Classes (ex.: "Bardo Estrelismo, Falastrão" ou "Divindade Exigente, Clérigo Preparação Litúrgica")
    if "classe" in cab0:
        for cls in CLASSES_T20_CONHECIDAS:
            if texto.startswith(cls + " "):
                resto = texto[len(cls) :].strip()
                if resto:
                    return [cls, resto] + row[2:]
            # Ordem invertida por quebra de linha do PDF (ex.: "Divindade Exigente, Clérigo Preparação Litúrgica")
            m_inv = re.match(rf"^(.+?),\s*{re.escape(cls)}\s+(.+)$", texto)
            if m_inv:
                return [cls, f"{m_inv.group(1).strip()}, {m_inv.group(2).strip()}"] + row[2:]
            # Caso "Arcanista de Rotina, Foco Exigente, Arcanista Linhagem Prepotente..."
            if cls in texto and texto.count(cls) >= 2:
                limpo = re.sub(rf"\b{re.escape(cls)}\s+", "", texto, count=1).strip()
                return [cls, limpo] + row[2:]

    # Caso 2: 2 colunas com valor numérico / dado / percentual no final
    if len(row) == 2:
        m = re.match(r"^(.+?)\s+([+\-–—]?\d+(?:d\d+)?%?)$", texto)
        if m:
            return [m.group(1).strip(), m.group(2).strip()]
        # Faixa de dado no início (ex.: "01–10 Algo aconteceu" ou "1–2 Efeito")
        m_ini = re.match(r"^(\d+(?:\s*[–\-a]\s*\d+)?)\s+(.+)$", texto)
        if m_ini:
            return [m_ini.group(1).strip(), m_ini.group(2).strip()]

    # Caso 3: 3+ colunas com preço T$ no meio (ex.: "Prato Especial T$ 10 +2 em testes...")
    if len(row) >= 3:
        m_ts = re.match(r"^(.+?)\s+(T\$\s*[\d.,]+|—|-)\s+(.+)$", texto)
        if m_ts:
            return [m_ts.group(1).strip(), m_ts.group(2).strip(), m_ts.group(3).strip()] + row[3:]

    return row


def renderizar_tabela_html(cabecalhos: list[str], corpo_linhas: list[list[str]], tem_cabecalho: bool = True) -> str:
    """Renderiza HTML limpo de tabela localmente em Python, preservando subtítulos de seção com colspan."""
    num_cols = max(1, len(cabecalhos))
    if tem_cabecalho:
        th_html = "".join(f"<th>{_escapar_celula(h)}</th>" for h in cabecalhos)
        thead_html = f"<thead><tr>{th_html}</tr></thead>"
        linhas_body = corpo_linhas
    else:
        thead_html = ""
        linhas_body = [cabecalhos] + corpo_linhas

    tbody_rows = []
    for row in linhas_body:
        # Linha de subtítulo de seção (apenas 1ª célula preenchida em tabela de 2+ colunas, sem dígitos de valor)
        if (
            num_cols >= 2
            and row
            and row[0].strip()
            and not any(c.strip() for c in row[1:])
            and not re.search(r"\d", row[0])
            and len(row[0].strip()) <= 60
        ):
            tbody_rows.append(f'<tr class="subtitulo-tabela"><th colspan="{num_cols}">{_escapar_celula(row[0].strip())}</th></tr>')
            continue
        tds = "".join(f"<td>{_escapar_celula(c)}</td>" for c in row)
        tbody_rows.append(f"<tr>{tds}</tr>")
    tbody_html = f"<tbody>{''.join(tbody_rows)}</tbody>" if tbody_rows else ""
    return f"<table>{thead_html}{tbody_html}</table>"


def _ler_linha_dict_ordenada(row_dict: dict, cabecalhos: list[str]) -> list[str]:
    """Reconstrói linha preservando colunas vazias (coluna_N) e cabeçalhos repetidos (chave_N)."""
    usadas: set[str] = set()
    row: list[str] = []
    for col_i, h in enumerate(cabecalhos):
        chave = h if h else f"coluna_{col_i + 1}"
        if chave in usadas and f"{chave}_{col_i + 1}" in row_dict:
            chave = f"{chave}_{col_i + 1}"
        usadas.add(chave)
        row.append(str(row_dict.get(chave, "") or "").strip())
    return row


def sanear_tabela_estrutura(tab: dict) -> dict:
    """
    Saneia uma tabela já extraída (dict com cabecalhos, linhas, html):
    - Evita cabeçalho falso em listas multi-coluna sem header (ex.: Complicações Gerais)
    - Desmembra linhas onde 2+ colunas ficaram fundidas na 1ª célula
    - Reconstrói o HTML limpo localmente
    """
    if not isinstance(tab, dict):
        return tab
    cabecalhos = [str(c or "").strip() for c in (tab.get("cabecalhos") or [])]
    linhas_raw = tab.get("linhas") or []
    if not cabecalhos:
        return tab

    tem_cabecalho = _linha_parece_cabecalho(cabecalhos)
    corpo_linhas: list[list[str]] = []
    for row_dict in linhas_raw:
        if isinstance(row_dict, dict):
            row = _ler_linha_dict_ordenada(row_dict, cabecalhos)
        elif isinstance(row_dict, list):
            row = [str(c or "").strip() for c in row_dict]
        else:
            continue
        if not any(row):
            continue
        row = _desmembrar_celula_fundida(row, cabecalhos if tem_cabecalho else None)
        if len(row) < len(cabecalhos):
            row = row + [""] * (len(cabecalhos) - len(row))
        elif len(row) > len(cabecalhos):
            row = row[: len(cabecalhos)]
        corpo_linhas.append(row)

    linhas_dict: list[dict[str, str]] = []
    for row in corpo_linhas:
        item_row: dict[str, str] = {}
        for col_i, val in enumerate(row):
            chave = cabecalhos[col_i] if col_i < len(cabecalhos) and cabecalhos[col_i] else f"coluna_{col_i + 1}"
            if chave in item_row and item_row[chave]:
                chave = f"{chave}_{col_i + 1}"
            item_row[chave] = val
        linhas_dict.append(item_row)

    novo = dict(tab)
    novo["tem_cabecalho"] = tem_cabecalho
    novo["cabecalhos"] = cabecalhos
    novo["linhas"] = linhas_dict
    novo["html"] = renderizar_tabela_html(cabecalhos, corpo_linhas, tem_cabecalho=tem_cabecalho)
    return novo


def _linha_parece_subtitulo_secao(row: list[str]) -> str | None:
    """Detecta linha de subtítulo/banner de seção (ex.: 'Corpo a Corpo — Leves', 'Construções de Nobreza')."""
    nao_vazias = [c.strip() for c in row if c and c.strip()]
    if len(nao_vazias) != 1:
        return None
    txt = nao_vazias[0]
    if len(txt) > 65 or re.search(r"(T\$|\d+d\d+|\b\d+\b)", txt):
        return None
    return txt


def _extrair_limites_colunas(tab, cols_uteis: list[int]) -> list[tuple[float, float]] | None:
    """
    Infere os intervalos horizontais (x0, x1) de cada coluna útil da tabela a partir
    das linhas que possuem células separadas (não fundidas).
    """
    linhas_obj = getattr(tab, "rows", None)
    if not linhas_obj or len(cols_uteis) < 2:
        return None

    amostras: dict[int, list[tuple[float, float]]] = {i: [] for i in range(len(cols_uteis))}
    for row_obj in linhas_obj:
        cells = getattr(row_obj, "cells", None)
        if not cells:
            continue
        celulas_validas = []
        for idx_pos, c_idx in enumerate(cols_uteis):
            if c_idx < len(cells) and cells[c_idx] is not None:
                x0, _y0, x1, _y1 = cells[c_idx]
                celulas_validas.append((idx_pos, float(x0), float(x1)))
        # Só usa linhas onde TODAS as colunas úteis têm células distintas (não fundidas)
        if len(celulas_validas) == len(cols_uteis):
            xs_unicos = {(round(x0, 1), round(x1, 1)) for _, x0, x1 in celulas_validas}
            if len(xs_unicos) == len(cols_uteis):
                for idx_pos, x0, x1 in celulas_validas:
                    amostras[idx_pos].append((x0, x1))

    if not all(amostras[i] for i in range(len(cols_uteis))):
        return None

    limites: list[tuple[float, float]] = []
    for i in range(len(cols_uteis)):
        xs0 = sorted(p[0] for p in amostras[i])
        xs1 = sorted(p[1] for p in amostras[i])
        meio = len(xs0) // 2
        limites.append((xs0[meio], xs1[meio]))
    return limites


def _reconstruir_linha_por_coordenadas(
    page: pymupdf.Page,
    row_obj,
    col_bounds: list[tuple[float, float]],
) -> list[str] | None:
    """
    Reconstrói uma linha onde o PyMuPDF fundiu colunas (ex.: linhas zebradas em PDFs T20),
    projetando as palavras reais do PDF (`page.get_text('words')`) nos limites X das colunas.
    """
    bbox = getattr(row_obj, "bbox", None)
    if not bbox or not col_bounds:
        return None
    rect = pymupdf.Rect(bbox)
    palavras = page.get_text("words", clip=rect)
    if not palavras:
        return None

    colunas: list[list[tuple[float, float, str]]] = [[] for _ in col_bounds]
    for wx0, wy0, wx1, _wy1, txt, *_ in palavras:
        txt_limpo = str(txt or "").strip()
        if not txt_limpo:
            continue
        # Atribui a palavra à coluna cuja faixa X contém seu início/centro
        alvo = 0
        melhor_dist = float("inf")
        for c_i, (cx0, cx1) in enumerate(col_bounds):
            if cx0 - 3.0 <= wx0 <= cx1 - 1.0:
                alvo = c_i
                melhor_dist = -1.0
                break
            dist = min(abs(wx0 - cx0), abs((wx0 + wx1) / 2.0 - (cx0 + cx1) / 2.0))
            if dist < melhor_dist:
                melhor_dist = dist
                alvo = c_i
        colunas[alvo].append((float(wy0), float(wx0), txt_limpo))

    resultado: list[str] = []
    for col in colunas:
        col.sort(key=lambda it: (round(it[0] / 3.0), it[1]))
        resultado.append(re.sub(r"\s+", " ", " ".join(it[2] for it in col)).strip())

    # Só aceita se realmente preencheu mais de uma coluna
    if sum(1 for c in resultado if c) >= 2:
        return resultado
    return None


def _agrupar_minitabelas_sem_borda(tabelas: list[dict]) -> list[dict]:
    """
    Agrupa sequências de mini-tabelas de 1 linha geradas pelo PyMuPDF em tabelas
    zebradas sem linhas de grade (ex.: Tabela de Itens Gerais do Livro Básico).
    """
    if len(tabelas) < 2:
        return tabelas

    agrupadas: list[dict] = []
    i = 0
    while i < len(tabelas):
        atual = tabelas[i]
        num_cols = len(atual.get("cabecalhos") or [])
        linhas_atual = atual.get("linhas") or []

        # Só tenta agrupar se a tabela atual tem 0 linhas de corpo (ou seja, só 1 linha total) e >= 2 colunas
        if num_cols >= 2 and len(linhas_atual) == 0:
            cab_base = list(atual["cabecalhos"])
            tem_cab_base = bool(atual.get("tem_cabecalho"))
            corpo_acumulado: list[list[str]] = []
            if not tem_cab_base:
                corpo_acumulado.append(cab_base)

            j = i + 1
            while j < len(tabelas):
                prox = tabelas[j]
                prox_cab = list(prox.get("cabecalhos") or [])
                prox_linhas = prox.get("linhas") or []
                if len(prox_cab) != num_cols or len(prox_linhas) > 1:
                    break
                # Ignora cabeçalho repetido (ex.: 2ª coluna da mesma página repetindo ['Item', 'Preço', 'Espaços'])
                if tem_cab_base and prox_cab == cab_base:
                    j += 1
                    continue
                if not prox_linhas:
                    corpo_acumulado.append(prox_cab)
                else:
                    corpo_acumulado.append(prox_cab)
                    for row_d in prox_linhas:
                        corpo_acumulado.append([str(row_d.get(h, "") or "") for h in prox_cab])
                j += 1

            if j > i + 1 and corpo_acumulado:
                cab_final = cab_base if tem_cab_base else [f"Coluna {k + 1}" for k in range(num_cols)]
                linhas_dict = []
                for row in corpo_acumulado:
                    item_row = {}
                    for col_i, val in enumerate(row):
                        chave = cab_final[col_i] if col_i < len(cab_final) and cab_final[col_i] else f"coluna_{col_i + 1}"
                        item_row[chave] = val
                    linhas_dict.append(item_row)
                agrupadas.append(
                    {
                        "pagina": atual.get("pagina", 0),
                        "tabela_indice": len(agrupadas) + 1,
                        "tem_cabecalho": tem_cab_base,
                        "cabecalhos": cab_final,
                        "linhas": linhas_dict,
                        "html": renderizar_tabela_html(cab_final, corpo_acumulado, tem_cabecalho=tem_cab_base),
                    }
                )
                i = j
                continue

        copia = dict(atual)
        copia["tabela_indice"] = len(agrupadas) + 1
        agrupadas.append(copia)
        i += 1

    return agrupadas


def _extrair_celula_com_sobrescritos(page: pymupdf.Page, cell_bbox, texto_fallback: str) -> str:
    """Re-lê uma célula via dict quando o bbox existe para preservar ¹, ², ³, º, ª."""
    if not cell_bbox:
        return texto_fallback
    try:
        rect = pymupdf.Rect(cell_bbox)
        if rect.width <= 0 or rect.height <= 0:
            return texto_fallback
        dados = page.get_text("dict", clip=rect)
        linhas: list[str] = []
        for blk in dados.get("blocks", []):
            if blk.get("type") != 0:
                continue
            for ln in blk.get("lines", []):
                txt_ln = converter_sobrescritos_linha(ln.get("spans", []))
                if txt_ln:
                    linhas.append(txt_ln)
        if linhas:
            return unicodedata.normalize("NFC", re.sub(r"\s+", " ", " ".join(linhas)).strip())
    except Exception:
        pass
    return unicodedata.normalize("NFC", texto_fallback)


REGEX_TITULO_TABELA_ACIMA = re.compile(
    r"(Tabela\s+\d+(?:-\d+)?\s*:[^\n]+|Exemplo\s+de\s+Tabela[^\n]*)",
    re.IGNORECASE,
)


def _capturar_titulo_tabela(page: pymupdf.Page, tab_bbox: pymupdf.Rect) -> tuple[str, pymupdf.Rect | None]:
    """Busca o título oficial (ex.: 'Tabela 3-13: ...') logo acima do bbox da tabela."""
    clip = pymupdf.Rect(
        max(0.0, tab_bbox.x0 - 8.0),
        max(52.0, tab_bbox.y0 - 52.0),
        min(page.rect.width, tab_bbox.x1 + 8.0),
        tab_bbox.y0 + 3.0,
    )
    if clip.height <= 4:
        return "", None
    dados = page.get_text("dict", clip=clip)
    candidatos: list[tuple[float, str, pymupdf.Rect]] = []
    for blk in dados.get("blocks", []):
        if blk.get("type") != 0:
            continue
        for ln in blk.get("lines", []):
            txt = converter_sobrescritos_linha(ln.get("spans", []))
            if not txt:
                continue
            m = REGEX_TITULO_TABELA_ACIMA.search(txt)
            if m:
                lb = pymupdf.Rect(ln.get("bbox", clip))
                candidatos.append((lb.y1, m.group(1).strip(), lb))
    if not candidatos:
        return "", None
    # Escolhe o título mais próximo do topo da tabela
    candidatos.sort(key=lambda it: it[0], reverse=True)
    return candidatos[0][1], candidatos[0][2]


def _capturar_ultima_linha_zebrada(
    page: pymupdf.Page,
    tab_bbox: pymupdf.Rect,
    col_bounds: list[tuple[float, float]] | None,
    num_cols: int,
) -> tuple[list[str] | None, pymupdf.Rect | None]:
    """
    Em PDFs de T20 com zebra-striping (linhas cinza/branco alternadas), `find_tables()`
    frequentemente corta a última linha quando ela tem fundo branco. Esta função
    verifica a faixa logo abaixo da tabela (ou até a barra decorativa inferior) e
    projeta as palavras reais nos limites X das colunas.
    """
    if not col_bounds or len(col_bounds) < 2:
        return None, None

    # Procura barra decorativa de fechamento alinhada em X logo abaixo (até 85pt)
    limite_y1 = min(page.rect.height - 62.0, tab_bbox.y1 + 28.0)
    try:
        for d in page.get_drawings():
            r = d.get("rect")
            fill = d.get("fill")
            if not r or not fill or r.height > 14 or r.width < 60:
                continue
            if abs(r.x0 - tab_bbox.x0) < 25 and 4.0 <= (r.y0 - tab_bbox.y1) <= 85.0:
                limite_y1 = max(limite_y1, r.y0)
    except Exception:
        pass

    faixa = pymupdf.Rect(tab_bbox.x0 - 3.0, tab_bbox.y1 + 0.5, tab_bbox.x1 + 3.0, limite_y1)
    if faixa.height < 6:
        return None, None

    palavras = page.get_text("words", clip=faixa)
    if not palavras:
        return None, None

    # Agrupa palavras por linha visual (Y próximo) e filtra títulos de próxima tabela ou notas longas
    palavras_ord = sorted(palavras, key=lambda w: (round(w[1] / 4.0), w[0]))
    texto_faixa = " ".join(str(w[4]) for w in palavras_ord).strip()
    if not texto_faixa or REGEX_TITULO_TABELA_ACIMA.match(texto_faixa):
        return None, None
    # Evita capturar notas de rodapé / parágrafos explicativos logo abaixo da tabela
    if re.match(r"^(?:Se\s+um\b|Nota\b|\*|Fonte\b|Obs\.?\b)", texto_faixa, re.I):
        return None, None
    # Evita capturar parágrafos de prosa longa que começam abaixo da tabela
    if len(texto_faixa) > 220 and not re.match(r"^(?:\d+[-–]\s*\d+|Anci[ãa]o|Comunica[çc][ãa]o)", texto_faixa, re.I):
        return None, None

    # Projeta nas colunas da tabela
    colunas: list[list[tuple[float, float, str]]] = [[] for _ in col_bounds]
    for wx0, wy0, wx1, _wy1, txt, *_ in palavras_ord:
        txt_l = str(txt or "").strip()
        if not txt_l:
            continue
        alvo = 0
        melhor_dist = float("inf")
        for c_i, (cx0, cx1) in enumerate(col_bounds):
            if cx0 - 4.0 <= wx0 <= cx1 - 1.0:
                alvo = c_i
                melhor_dist = -1.0
                break
            dist = min(abs(wx0 - cx0), abs((wx0 + wx1) / 2.0 - (cx0 + cx1) / 2.0))
            if dist < melhor_dist:
                melhor_dist = dist
                alvo = c_i
        colunas[alvo].append((float(wy0), float(wx0), txt_l))

    resultado: list[str] = []
    for col in colunas:
        col.sort(key=lambda it: (round(it[0] / 3.0), it[1]))
        resultado.append(unicodedata.normalize("NFC", re.sub(r"\s+", " ", " ".join(it[2] for it in col)).strip()))

    # Só aceita se preencheu pelo menos 2 colunas reais da tabela
    if sum(1 for c in resultado if c) >= 2:
        if len(resultado) < num_cols:
            resultado.extend([""] * (num_cols - len(resultado)))
        y_max = max(float(w[3]) for w in palavras_ord)
        return resultado[:num_cols], pymupdf.Rect(tab_bbox.x0, tab_bbox.y1, tab_bbox.x1, y_max + 2.0)
    return None, None


def auditar_qualidade_extracao(
    paginas: list[dict],
    destaques: list[dict],
    tabelas_geral: list[dict],
) -> list[str]:
    """
    Checklist automático de QA pós-extração (Opção C):
    - Tabela de rolagem (d%, 1d100, 1d20) que não termina no teto esperado (100 / 20)
    - Referência a 'Tabela X-Y:' solta na prosa sem tabela vinculada
    - Parágrafo encerrado sem pontuação final antes de quebra/título (possível corte de coluna)
    """
    alertas: list[str] = []
    titulos_tabelas = {str(t.get("titulo", "")).strip().lower() for t in tabelas_geral if t.get("titulo")}

    for t in tabelas_geral:
        pag = t.get("pagina", "?")
        cab = [str(c or "").strip().lower() for c in (t.get("cabecalhos") or [])]
        linhas = t.get("linhas") or []
        if not cab or not linhas:
            continue
        col0_h = cab[0]
        ultima = linhas[-1]
        primeiro_val = ""
        if isinstance(ultima, dict):
            chave0 = (t.get("cabecalhos") or [""])[0] or "coluna_1"
            primeiro_val = str(ultima.get(chave0, "") or "").strip()
        elif isinstance(ultima, list) and ultima:
            primeiro_val = str(ultima[0] or "").strip()

        if col0_h in ("d%", "1d100", "d100") and "100" not in primeiro_val:
            alertas.append(
                f"[p.{pag}] Tabela '{t.get('titulo') or t.get('tabela_indice')}' usa {col0_h}, "
                f"mas última linha termina em '{primeiro_val}' (esperado '100' — possível linha cortada)."
            )
        elif col0_h in ("1d20", "d20") and "20" not in primeiro_val:
            alertas.append(
                f"[p.{pag}] Tabela '{t.get('titulo') or t.get('tabela_indice')}' usa {col0_h}, "
                f"mas última linha termina em '{primeiro_val}' (esperado '20')."
            )

    for p in paginas:
        pag = p.get("pagina", "?")
        txt = str(p.get("texto", "") or "")
        for m in re.finditer(r"^(Tabela\s+\d+-\d+\s*:[^\n]+)$", txt, re.MULTILINE | re.IGNORECASE):
            tit = m.group(1).strip()
            if tit.lower() not in titulos_tabelas:
                alertas.append(f"[p.{pag}] Título '{tit}' encontrado solto na prosa sem tabela vinculada.")

        blocos = [b.strip() for b in re.split(r"\n\n+", txt) if b.strip()]
        for i in range(len(blocos) - 1):
            atual = blocos[i]
            prox = blocos[i + 1]
            if (
                len(atual) > 90
                and atual[-1] not in ".!?:…\"”)"
                and len(prox) <= 60
                and prox[0].isupper()
            ):
                alertas.append(
                    f"[p.{pag}] Possível corte de frase antes do bloco '{prox[:40]}': "
                    f"trecho anterior termina em '...{atual[-35:]}'."
                )

    return alertas


def extrair_tabelas_pagina(page: pymupdf.Page, pag_ref: int) -> list[dict]:
    tabelas_extraidas: list[dict] = []
    try:
        finder = page.find_tables()
    except Exception:
        return _agrupar_minitabelas_sem_borda(tabelas_extraidas)

    for idx, tab in enumerate(finder.tables, start=1):
        dados = tab.extract()
        if not dados:
            continue

        linhas_obj_raw = getattr(tab, "rows", None) or []
        pares_limpos: list[tuple[list[str], object | None]] = []
        for r_i, linha in enumerate(dados):
            row_obj = linhas_obj_raw[r_i] if r_i < len(linhas_obj_raw) else None
            cells_bbox = getattr(row_obj, "cells", None) or []
            limpa: list[str] = []
            for c_i, cel in enumerate(linha):
                txt_base = re.sub(r"\s+", " ", cel.strip()) if cel else ""
                if txt_base and c_i < len(cells_bbox) and cells_bbox[c_i] is not None:
                    txt_base = _extrair_celula_com_sobrescritos(page, cells_bbox[c_i], txt_base)
                limpa.append(txt_base)
            if any(limpa):
                pares_limpos.append((limpa, row_obj))

        if not pares_limpos:
            continue

        num_cols = max(len(r) for r, _ in pares_limpos)
        grade = [(r + [""] * (num_cols - len(r)), robj) for r, robj in pares_limpos]

        cols_uteis = [
            c_idx
            for c_idx in range(num_cols)
            if any(grade[r_idx][0][c_idx] for r_idx in range(len(grade)))
        ]
        if not cols_uteis:
            continue

        col_bounds = _extrair_limites_colunas(tab, cols_uteis)
        grade_filtrada = [([linha[c_idx] for c_idx in cols_uteis], robj) for linha, robj in grade]

        # Se linha 0 é um super-cabeçalho esparso (>= 50% vazio) e linha 1 é o cabeçalho completo real, promove linha 1
        if (
            len(grade_filtrada) >= 2
            and sum(1 for c in grade_filtrada[0][0] if c.strip()) <= len(cols_uteis) // 2
            and sum(1 for c in grade_filtrada[1][0] if c.strip()) > sum(1 for c in grade_filtrada[0][0] if c.strip())
            and _linha_parece_cabecalho(grade_filtrada[1][0])
        ):
            grade_filtrada = grade_filtrada[1:]

        cabecalhos = grade_filtrada[0][0]
        tem_cabecalho = _linha_parece_cabecalho(cabecalhos)
        corpo_bruto = grade_filtrada[1:] if len(grade_filtrada) > 1 else []

        corpo_linhas: list[list[str]] = []
        for row, robj in corpo_bruto:
            if not any(cel.strip() for cel in row):
                continue
            linha_ajustada = row
            qtd_preenchidas = sum(1 for c in row if c.strip())
            subtitulo_txt = _linha_parece_subtitulo_secao(row)
            if subtitulo_txt is not None:
                linha_ajustada = [subtitulo_txt] + [""] * (len(cabecalhos) - 1)
            # Se alguma coluna ficou vazia (fusão parcial ou total de células zebradas), tenta projeção X real do PDF
            elif len(row) >= 2 and qtd_preenchidas < len(row):
                reconstruida = (
                    _reconstruir_linha_por_coordenadas(page, robj, col_bounds)
                    if (robj is not None and col_bounds is not None)
                    else None
                )
                if reconstruida is not None and sum(1 for c in reconstruida if c.strip()) > qtd_preenchidas:
                    linha_ajustada = reconstruida
                elif row[0].strip() and not any(c.strip() for c in row[1:]):
                    linha_ajustada = _desmembrar_celula_fundida(row, cabecalhos if tem_cabecalho else None)
            if len(linha_ajustada) < len(cabecalhos):
                linha_ajustada = linha_ajustada + [""] * (len(cabecalhos) - len(linha_ajustada))
            elif len(linha_ajustada) > len(cabecalhos):
                linha_ajustada = linha_ajustada[: len(cabecalhos)]
            corpo_linhas.append(linha_ajustada)

        # Tenta capturar última linha branca de zebra-striping que find_tables() eventualmente cortou
        tab_bbox_rect = pymupdf.Rect(tab.bbox)
        ultima_extra, rect_extra = _capturar_ultima_linha_zebrada(page, tab_bbox_rect, col_bounds, len(cabecalhos))
        if ultima_extra:
            corpo_linhas.append(ultima_extra)
            if rect_extra is not None:
                tab_bbox_rect = tab_bbox_rect | rect_extra

        titulo_tab, rect_titulo = _capturar_titulo_tabela(page, pymupdf.Rect(tab.bbox))
        if rect_titulo is not None:
            tab_bbox_rect = tab_bbox_rect | rect_titulo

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

        tabelas_extraidas.append(
            {
                "pagina": pag_ref,
                "tabela_indice": idx,
                "titulo": titulo_tab,
                "tem_cabecalho": tem_cabecalho,
                "cabecalhos": cabecalhos,
                "linhas": linhas_dict,
                "html": renderizar_tabela_html(cabecalhos, corpo_linhas, tem_cabecalho=tem_cabecalho),
                "_bbox": [round(tab_bbox_rect.x0, 1), round(tab_bbox_rect.y0, 1), round(tab_bbox_rect.x1, 1), round(tab_bbox_rect.y1, 1)],
            }
        )

    return _agrupar_minitabelas_sem_borda(tabelas_extraidas)