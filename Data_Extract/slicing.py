import re
import fitz

from text_cleaning import (
    REGEX_ENTRADA_PONTO,
    REGEX_TITULO_LINHA,
    eh_ruido_bloco,
    eh_titulo_secao_valido,
    normalizar_bloco_bruto,
)
from table_parser import extrair_tabelas_pagina

PREFIXOS_FRASE_SOLTA = (
    "sua ",
    "outras ",
    "mas ",
    "a queda ",
    "a lenda",
    "quando ",
    "nem sempre ",
    "por exemplo",
    "contudo",
    "entretanto",
    "todavia",
)

REGEX_LINHA_ISOLADA = re.compile(
    r"(?:^|\n\n)([A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9][^\n]{1,85}?)[ \t]*(?=\n\n|$)"
)

REGEX_TITULO_ARTEFATO = re.compile(
    r"(?:^|\n\n|[.!?\"”]\s+)([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+(?:\s+(?:da|de|do|das|dos|e|o|a|os|as)?\s*[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+){1,4})(?=\s+(?:[A-ZÁÉÍÓÚÂÊÔÃÕÇ]|os\s+|as\s+|um\s+|uma\s+|este\s+|esta\s+|esse\s+|essa\s+|no\s+|na\s+|nos\s+|nas\s+|em\s+)|\n\n|$)"
)

REGEX_TITULO_APOS_PONTUACAO = re.compile(
    r"(?:[.!?\"”]\s+)([“”\"]?[A-ZÁÉÍÓÚÂÊÔÃÕÇ][^\n.!?]{0,60}?[”\"]?)(?=\s+(?:Você|Seu|Sua|Seus|Suas|A|As|O|Os|Um|Uma|Quando|Sempre|Em|No|Na|Nos|Nas|Ao|Aos)\b)"
)

REGEX_TITULO_ASPAS = re.compile(
    r"(?:^|\n\n|[.!?\"”]\s+)([“\"][A-ZÁÉÍÓÚÂÊÔÃÕÇ][^“”\"\n]{1,65}(?:…|\.{3})?[”\"](?:…|\.{3})?)(?=\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇa-záéíóúâêôãõç])"
)

def _parece_frase_narrativa(titulo: str) -> bool:
    baixo = titulo.strip().lower()
    if any(baixo.startswith(p) for p in PREFIXOS_FRASE_SOLTA):
        return True
    if re.search(r"\b(é|era|são|foram|foi|pode|podem|deve|devem)\b", baixo) and len(baixo.split()) > 4:
        return True
    return False


def obter_areas_destaque(page: fitz.Page) -> list[fitz.Rect]:
    areas: list[fitz.Rect] = []
    for desenho in page.get_drawings():
        if desenho.get("fill") is not None:
            rect = desenho.get("rect")
            if rect and rect.width > 45 and rect.height > 45:
                areas.append(fitz.Rect(rect))
    return areas


def bloco_em_area_destaque(bloco_rect: fitz.Rect, areas_destaque: list[fitz.Rect]) -> fitz.Rect | None:
    cx = (bloco_rect.x0 + bloco_rect.x1) / 2
    cy = (bloco_rect.y0 + bloco_rect.y1) / 2
    for area in areas_destaque:
        if area.contains(fitz.Point(cx, cy)):
            return area
    return None


def _montar_item_destaque(texto_box: str, pag_ref: int, categoria: str, livro: str) -> dict | None:
    partes = [p.strip() for p in re.split(r"\n\n+", texto_box.strip()) if p.strip()]
    if not partes:
        return None
    if len(partes) > 1 and len(partes[0]) <= 85:
        nome = partes[0]
        corpo_box = "\n\n".join(partes[1:])
    else:
        primeira_sentenca = re.split(r"(?<=[.!?])\s+", partes[0], maxsplit=1)
        nome = primeira_sentenca[0].strip().rstrip(".!?")[:85] or "Quadro de Destaque"
        restante = partes[0][len(primeira_sentenca[0]) :].strip()
        extras = "\n\n".join(partes[1:]) if len(partes) > 1 else ""
        corpo_box = f"{restante}\n\n{extras}".strip() if restante and extras else (restante or extras)

    return {
        "nome": nome,
        "categoria": categoria,
        "pagina": pag_ref,
        "source_sugerido": f"{livro}, p{pag_ref}",
        "texto_limpo": corpo_box.strip(),
        "_tipo": "destaque",
    }


def extrair_paginas(
    pdf_path: str,
    pag_inicio: int,
    pag_fim: int,
    offset: int = 0,
    manter_tabelas: bool = False,
    categoria: str = "",
    livro: str = "Herois de Arton",
) -> tuple[list[dict], list[dict], list[dict]]:
    ini_pdf = pag_inicio + offset
    fim_pdf = pag_fim + offset

    doc = fitz.open(pdf_path)
    total = len(doc)
    paginas: list[dict] = []
    destaques: list[dict] = []
    tabelas_geral: list[dict] = []

    for num_pag_pdf in range(ini_pdf, fim_pdf + 1):
        idx = num_pag_pdf - 1
        if idx < 0 or idx >= total:
            continue

        page = doc[idx]
        altura = page.rect.height
        largura = page.rect.width
        areas_destaque = obter_areas_destaque(page)
        pag_ref = num_pag_pdf - offset

        rects_tabelas: list[fitz.Rect] = []
        if manter_tabelas:
            tabelas_geral.extend(extrair_tabelas_pagina(page, pag_ref))
            try:
                for tab in page.find_tables().tables:
                    rects_tabelas.append(fitz.Rect(tab.bbox))
            except Exception:
                pass

        grupos_destaque: dict[int, list[tuple[float, float, str]]] = {}
        blocos_principais: list[tuple[int, float, float, str]] = []

        for x0, y0, x1, y1, txt, _block_no, block_type in page.get_text("blocks"):
            if block_type != 0:
                continue
            rect = fitz.Rect(x0, y0, x1, y1)
            if eh_ruido_bloco(rect, altura, txt, manter_tabelas=manter_tabelas):
                continue

            if manter_tabelas and rects_tabelas and bloco_em_area_destaque(rect, rects_tabelas) is not None:
                continue

            texto_norm = normalizar_bloco_bruto(txt, manter_tabelas=manter_tabelas)
            if not texto_norm:
                continue

            area_match = bloco_em_area_destaque(rect, areas_destaque)
            if area_match is not None:
                chave_area = areas_destaque.index(area_match)
                grupos_destaque.setdefault(chave_area, []).append((y0, x0, texto_norm))
            else:
                coluna = 0 if (x0 + x1) / 2 < largura * 0.52 else 1
                blocos_principais.append((coluna, y0, x0, texto_norm))

        for _chave, itens_box in grupos_destaque.items():
            itens_box.sort(key=lambda item: (item[0], item[1]))
            texto_box = "\n\n".join(item[2] for item in itens_box if item[2])
            item_dest = _montar_item_destaque(texto_box, pag_ref, categoria, livro)
            if item_dest:
                destaques.append(item_dest)

        blocos_principais.sort(key=lambda item: (item[0], item[1], item[2]))
        texto_pag = "\n\n".join(item[3] for item in blocos_principais if item[3])

        paginas.append(
            {
                "pagina": pag_ref,
                "pagina_pdf": num_pag_pdf,
                "texto": texto_pag,
            }
        )

    doc.close()
    return paginas, destaques, tabelas_geral


def _adicionar_se_unico(
    encontrados: list[tuple[int, int, str]],
    pos_ini: int,
    pos_fim: int,
    titulo: str,
) -> None:
    for existente_ini, _existente_fim, _ in encontrados:
        if abs(existente_ini - pos_ini) <= 3:
            return
    encontrados.append((pos_ini, pos_fim, titulo))


def _encontrar_marcadores(corpo: str, modo_titulos: bool) -> list[tuple[int, int, str]]:
    encontrados: list[tuple[int, int, str]] = []

    if modo_titulos:
        for regex in (REGEX_TITULO_LINHA, REGEX_LINHA_ISOLADA, REGEX_TITULO_APOS_PONTUACAO, REGEX_TITULO_ASPAS):
            for m in regex.finditer(corpo):
                bruto = m.group(1).strip()
                if "\n" in bruto:
                    bruto = bruto.split("\n", 1)[0].strip()
                titulo_limpo = bruto.strip("“”\"'")
                titulo_sem_reticencias = titulo_limpo.rstrip(".…").strip()
                eh_aspas = bruto.startswith(("“", '"')) and ("”" in bruto or '"' in bruto)
                if (
                    (eh_titulo_secao_valido(titulo_sem_reticencias) or eh_aspas)
                    and not _parece_frase_narrativa(titulo_sem_reticencias)
                    and len(titulo_sem_reticencias.split()) <= 7
                ):
                    offset = m.group(0).lower().find(bruto.lower())
                    pos_ini = m.start() + max(0, offset)
                    pos_fim = pos_ini + len(bruto)
                    _adicionar_se_unico(encontrados, pos_ini, pos_fim, bruto)
    else:
        for m in REGEX_ENTRADA_PONTO.finditer(corpo):
            titulo = m.group(1).strip()
            if _parece_frase_narrativa(titulo):
                continue
            offset = m.group(0).lower().find(titulo.lower())
            pos_ini = m.start() + max(0, offset)
            _adicionar_se_unico(encontrados, pos_ini, m.end(), titulo)

    encontrados.sort(key=lambda item: item[0])
    return encontrados


def _mesclar_fragmentos_mesmo_item(registros: list[dict]) -> list[dict]:
    consolidados: list[dict] = []
    for reg in registros:
        nome = reg["nome"].strip()
        texto = reg["texto_limpo"].strip()

        # Se o nome já existe no último registro, ou o texto começa com minúscula / o nome é "Crânio Negro" após a armadura
        if consolidados:
            anterior = consolidados[-1]
            nome_ant = anterior["nome"].strip().lower()
            mesmo_nome = nome.lower() == nome_ant
            continua_armadura = ("crânio negro" in nome_ant and nome.lower() == "crânio negro")
            comeca_minuscula = bool(texto) and texto[0].islower()

            if mesmo_nome or continua_armadura or (comeca_minuscula and not texto.startswith("•")):
                partes = []
                if not mesmo_nome and not continua_armadura:
                    partes.append(nome)
                if texto:
                    partes.append(texto)
                acrescimo = " ".join(partes).strip()
                if acrescimo:
                    anterior["texto_limpo"] = f"{anterior['texto_limpo']}\n\n{acrescimo}".strip()
                continue

        consolidados.append(reg)
    return consolidados


def _localizar_titulo_no_corpo(corpo: str, titulo_alvo: str) -> tuple[int, int] | None:
    alvo = titulo_alvo.strip()
    if not alvo:
        return None
    padrao = re.compile(
        rf"(?:^|\n\n|\s){re.escape(alvo)}(?=[.?!]?(?:\s|$|\n\n))",
        re.IGNORECASE,
    )
    match = padrao.search(corpo)
    if not match:
        match = re.search(rf"\b{re.escape(alvo)}\b", corpo, flags=re.IGNORECASE)
    if not match:
        return None

    trecho = match.group(0)
    offset = trecho.lower().find(alvo.lower())
    pos_ini = match.start() + max(0, offset)
    pos_fim = pos_ini + len(alvo)
    if pos_fim < len(corpo) and corpo[pos_fim] in ".?!":
        pos_fim += 1
    return pos_ini, pos_fim


def _anexar_tabelas_por_pagina(registros: list[dict], tabelas_geral: list[dict]) -> list[dict]:
    if not tabelas_geral or not registros:
        return registros

    regs_por_pag: dict[int, list[int]] = {}
    for idx_r, reg in enumerate(registros):
        pag = reg.get("pagina")
        if pag is not None:
            regs_por_pag.setdefault(pag, []).append(idx_r)

    tabs_por_pag: dict[int, list[dict]] = {}
    for tab in tabelas_geral:
        pag = tab.get("pagina")
        if pag is not None:
            tabs_por_pag.setdefault(pag, []).append({k: v for k, v in tab.items() if k != "pagina"})

    for pag, tabs in tabs_por_pag.items():
        indices_reg = regs_por_pag.get(pag, [])
        if not indices_reg:
            registros[-1].setdefault("tabelas", []).extend(tabs)
            continue

        for t_idx, tab_limpa in enumerate(tabs):
            alvo_idx = indices_reg[t_idx] if t_idx < len(indices_reg) else indices_reg[-1]
            registros[alvo_idx].setdefault("tabelas", []).append(tab_limpa)

    return registros

def _limpar_simbolo_adaga(texto: str) -> str:
    limpo = re.sub(r"\s*†\s*", " ", texto)
    limpo = re.sub(r"[ \t]+", " ", limpo)
    limpo = re.sub(r" *\n\n *", "\n\n", limpo)
    return limpo.strip()


def _fatiar_titulos_especificos(
    corpo: str,
    marcadores_pagina: list[tuple[int, int]],
    destaques: list[dict],
    titulos_alvo: list[str],
    categoria: str,
    livro: str,
    modo_titulos: bool = False,
) -> list[dict]:
    mapa_destaques = {d["nome"].strip().lower(): d for d in destaques}
    registros: list[dict] = []

    ocorrencias_corpo: list[tuple[int, int, str]] = []
    for t in titulos_alvo:
        if t.strip().lower() in mapa_destaques:
            continue
        loc = _localizar_titulo_no_corpo(corpo, t)
        if loc:
            ocorrencias_corpo.append((loc[0], loc[1], t.strip()))
    ocorrencias_corpo.sort(key=lambda item: item[0])

    todos_limites = [m.start() for m in REGEX_TITULO_LINHA.finditer(corpo)]
    todos_limites.extend(m.start() for m in REGEX_ENTRADA_PONTO.finditer(corpo))
    todos_limites.sort()

    for i, (pos_ini, pos_fim, titulo) in enumerate(ocorrencias_corpo):
        if i + 1 < len(ocorrencias_corpo):
            fim_corpo = ocorrencias_corpo[i + 1][0]
        elif modo_titulos:
            fim_corpo = len(corpo)
        else:
            candidatos_fim = [pos for pos in todos_limites if pos > pos_fim]
            fim_corpo = candidatos_fim[0] if candidatos_fim else len(corpo)

        texto_item = corpo[pos_fim:fim_corpo].strip()
        if i + 1 < len(ocorrencias_corpo):
            prox_tit = re.escape(ocorrencias_corpo[i + 1][2].strip())
            texto_item = re.sub(rf"(?:\n\n|\s+){prox_tit}\s*$", "", texto_item, flags=re.IGNORECASE).strip()

        texto_item = re.sub(r"[ \t]+", " ", texto_item).strip()

        pag_ref = marcadores_pagina[0][1] if marcadores_pagina else 0
        for pos_mar, num_pag in marcadores_pagina:
            if pos_mar <= pos_ini:
                pag_ref = num_pag
            else:
                break

        registros.append(
            {
                "nome": titulo,
                "categoria": categoria,
                "pagina": pag_ref,
                "source_sugerido": f"{livro}, p{pag_ref}",
                "texto_limpo": texto_item,
            }
        )

    for t in titulos_alvo:
        chave = t.strip().lower()
        if chave in mapa_destaques:
            d = mapa_destaques[chave]
            registros.append({k: v for k, v in d.items() if k != "_tipo"})

    return registros


def fatiar_entradas(
    paginas: list[dict],
    destaques: list[dict],
    categoria: str,
    livro: str,
    primeiro: str | None = None,
    ultimo: str | None = None,
    modo_titulos: bool = False,
    titulos: list[str] | None = None,
    tabelas_geral: list[dict] | None = None,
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
    corpo = _limpar_simbolo_adaga(corpo)

    if titulos:
        registros = _fatiar_titulos_especificos(
            corpo=corpo,
            marcadores_pagina=marcadores,
            destaques=destaques,
            titulos_alvo=titulos,
            categoria=categoria,
            livro=livro,
            modo_titulos=modo_titulos,
        )
        return _anexar_tabelas_por_pagina(registros, tabelas_geral or [])

    matches = _encontrar_marcadores(corpo, modo_titulos=modo_titulos)

    for marcador_nome in (primeiro, ultimo):
        if marcador_nome:
            alvo_low = marcador_nome.strip().lower()
            ja_existe = any(
                m[2].strip().lower() == alvo_low or alvo_low in m[2].strip().lower()
                for m in matches
            )
            if not ja_existe:
                loc = _localizar_titulo_no_corpo(corpo, marcador_nome)
                if loc:
                    _adicionar_se_unico(matches, loc[0], loc[1], marcador_nome.strip())
    matches.sort(key=lambda item: item[0])

    if not matches:
        registros_pag = [
            {
                "nome": f"Pagina_{p['pagina']}",
                "categoria": categoria,
                "pagina": p["pagina"],
                "source_sugerido": f"{livro}, p{p['pagina']}",
                "texto_limpo": p["texto"],
            }
            for p in paginas
        ]
        for d in destaques:
            registros_pag.append({k: v for k, v in d.items() if k != "_tipo"})
        return _anexar_tabelas_por_pagina(registros_pag, tabelas_geral or [])

    idx_inicio = 0
    if primeiro:
        alvo_ini = primeiro.strip().lower()
        for i, (_pos_ini, _pos_fim, nome_m) in enumerate(matches):
            if nome_m.strip().lower() == alvo_ini or alvo_ini in nome_m.strip().lower():
                idx_inicio = i
                break

    idx_fim = len(matches) - 1
    corte_exato_ultimo = None
    if ultimo:
        alvo_fim = ultimo.strip().lower()
        for i in range(idx_inicio, len(matches)):
            nome_atual = matches[i][2].strip().lower()
            if nome_atual == alvo_fim or alvo_fim in nome_atual:
                idx_fim = i
                if i + 1 < len(matches):
                    corte_exato_ultimo = matches[i + 1][0]
                else:
                    apos_item = matches[i][1]
                    candidatos = []
                    m_lin = REGEX_TITULO_LINHA.search(corpo, pos=apos_item)
                    if m_lin:
                        candidatos.append(m_lin.start())
                    m_pt = REGEX_ENTRADA_PONTO.search(corpo, pos=apos_item)
                    if m_pt:
                        candidatos.append(m_pt.start())
                    corte_exato_ultimo = min(candidatos) if candidatos else len(corpo)
                break

    selecionados = matches[idx_inicio : idx_fim + 1]
    registros: list[dict] = []

    for pos_local, (pos_ini, pos_fim, nome) in enumerate(selecionados):
        inicio_corpo = pos_fim

        if pos_local + 1 < len(selecionados):
            fim_corpo = selecionados[pos_local + 1][0]
        elif corte_exato_ultimo is not None:
            fim_corpo = corte_exato_ultimo
        else:
            fim_corpo = len(corpo)

        texto_item = corpo[inicio_corpo:fim_corpo].strip()
        if pos_local + 1 < len(selecionados):
            prox_titulo = re.escape(selecionados[pos_local + 1][2].strip())
            texto_item = re.sub(rf"(?:\n\n|\s+){prox_titulo}\s*$", "", texto_item, flags=re.IGNORECASE).strip()

        texto_item = re.sub(r"[ \t]+", " ", texto_item).strip()

        pag_ref = marcadores[0][1] if marcadores else 0
        for pos_mar, num_pag in marcadores:
            if pos_mar <= pos_ini:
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
    
    registros = _mesclar_fragmentos_mesmo_item(registros)

    if not ultimo:
        for d in destaques:
            pag_d = d["pagina"]
            if paginas and not (paginas[0]["pagina"] <= pag_d <= paginas[-1]["pagina"]):
                continue
            registros.append({k: v for k, v in d.items() if k != "_tipo"})

    return _anexar_tabelas_por_pagina(registros, tabelas_geral or [])