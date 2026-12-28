import json
import os
import re
import unicodedata
from pathlib import Path
from typing import Any

import fitz

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
DATA_PDF_DIR = PROJECT_ROOT / "Data_Extract" / "data"
OUT_JSON = PROJECT_ROOT / "parasita_aleatorio" / "data" / "classes_progressao.json"

PALAVRAS_MIN = {"da", "de", "do", "das", "dos", "e", "em", "na", "no", "a", "o"}

# Mapeamento de proficiências textuais -> chaves usadas em system.tracos no Foundry T20
PROF_ARMAS_MAP = [
    ("armas marciais", "marciais"),
    ("armas de fogo", "fogo"),
    ("armas exóticas", "exoticas"),
    ("armas exoticas", "exoticas"),
    ("armas simples", "simples"),
]
PROF_ARMADURAS_MAP = [
    ("armaduras pesadas", "pesadas"),
    ("armaduras leves", "leves"),
    ("escudos", "escudos"),
]


def _limpar(texto: str) -> str:
    txt = texto.replace("\ufeff", "").replace("\u00ad", "")
    # Corrige ligadura quebrada típica da DB (ex.: "Afni idade" -> "Afinidade")
    txt = re.sub(r"\bAfni\s+idade\b", "Afinidade", txt)
    txt = re.sub(r"([A-Za-zÀ-ÿ])-\s*\n\s*([a-zà-ÿ])", r"\1\2", txt)
    txt = re.sub(r"\s+", " ", txt)
    return txt.strip()


def _norm_cmp(texto: str) -> str:
    return unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode("ascii").lower().strip()


def _title_case_pt(texto: str) -> str:
    palavras = _limpar(texto).split()
    out: list[str] = []
    for i, p in enumerate(palavras):
        low = p.lower()
        if i > 0 and low in PALAVRAS_MIN:
            out.append(low)
        else:
            out.append(low[:1].upper() + low[1:])
    return " ".join(out)


def _dividir_habilidades(texto: str) -> list[str]:
    txt = _limpar(texto).rstrip(".")
    if not txt or txt in ("—", "-"):
        return []
    partes: list[str] = []
    buf: list[str] = []
    nivel = 0
    for ch in txt:
        if ch == "(":
            nivel += 1
        elif ch == ")" and nivel > 0:
            nivel -= 1
        if ch == "," and nivel == 0:
            item = "".join(buf).strip()
            if item:
                partes.append(item)
            buf = []
        else:
            buf.append(ch)
    ult = "".join(buf).strip()
    if ult:
        partes.append(ult)
    return partes


def _parsear_proficiencias(texto: str) -> dict[str, Any]:
    limpo = _limpar(texto)
    low = limpo.lower()
    armas: list[str] = []
    armaduras: list[str] = []

    for padrao, chave in PROF_ARMAS_MAP:
        if padrao in low and chave not in armas:
            armas.append(chave)
    for padrao, chave in PROF_ARMADURAS_MAP:
        if padrao in low and chave not in armaduras:
            armaduras.append(chave)

    herda_de = ""
    m_como = re.search(r"como\s+o\s+([A-Za-zÀ-ÿ\s]+?)\s+b[áa]sico", limpo, flags=re.IGNORECASE)
    if m_como:
        herda_de = _title_case_pt(m_como.group(1))

    return {
        "texto": limpo,
        "armas": armas,
        "armaduras": armaduras,
        "herda_de": herda_de,
    }


def _extrair_niveis_de_tabela_ou_texto(page: fitz.Page) -> dict[str, list[str]]:
    """Extrai níveis 1..20 priorizando find_tables() (com quebra de células mescladas) e fallback por texto."""
    niveis: dict[str, list[str]] = {}

    # 1. Via find_tables() — inclui rows[0] para casos onde 1º vem colado ao cabeçalho
    for tab in page.find_tables().tables:
        rows = tab.extract()
        if not rows:
            continue
        cab = " ".join(str(c or "") for c in rows[0]).lower()
        if "nível" not in cab and "nivel" not in cab and "habilidades de classe" not in cab:
            continue
        for row in rows:
            celulas = [_limpar(str(c)) for c in row if c is not None and _limpar(str(c))]
            if not celulas:
                continue
            linha = " ".join(celulas)
            # Remove cabeçalho se vier colado ao 1º nível
            linha = re.sub(r"^N[íi]vel\s+Habilidades de Classe\s*", "", linha, flags=re.IGNORECASE).strip()
            # Corrige dígito separado por espaço no PDF (ex.: "1 8º" -> "18º")
            linha = re.sub(r"\b(\d)\s+(\d)\s*([ºªo°])", r"\1\2\3", linha)
            # Quebra células que mesclaram 2 níveis (ex.: "4º Poder ... 5º Habilidade ...")
            segmentos = re.split(r"(?=(?:^|\s)\d{1,2}\s*[ºªo°]\s+)", linha)
            for seg in segmentos:
                seg = seg.strip()
                m = re.match(r"^(\d{1,2})\s*[ºªo°]\s+(.+)$", seg)
                if m:
                    nv = int(m.group(1))
                    if 1 <= nv <= 20:
                        niveis[str(nv)] = _dividir_habilidades(m.group(2))

    if len(niveis) == 20:
        return niveis

    # 2. Fallback por linhas de texto (completa eventuais níveis faltantes ou tabelas zebradas como DB-233)
    blocos_txt = page.get_text("text")
    m_ini = re.search(r"N[íi]vel\s+Habilidades de Classe", blocos_txt, flags=re.IGNORECASE)
    trecho = blocos_txt[m_ini.end() :] if m_ini else blocos_txt

    linhas = [ln.strip() for ln in trecho.splitlines() if ln.strip()]
    nv_atual: int | None = None
    buf_atual: list[str] = []

    def _salvar() -> None:
        if nv_atual is not None and buf_atual:
            niveis.setdefault(str(nv_atual), _dividir_habilidades(" ".join(buf_atual)))

    for ln in linhas:
        if nv_atual == 20 and len(buf_atual) >= 1 and (ln.endswith(".") or len(ln) > 70):
            if not re.match(r"^[a-zà-ÿ(,+]", ln):
                break
        m_nv = re.match(r"^(\d{1,2})\s*[ºªo°](?:\s+(.*))?$", ln)
        if m_nv:
            cand = int(m_nv.group(1))
            if 1 <= cand <= 20 and (nv_atual is None or cand >= nv_atual):
                _salvar()
                nv_atual = cand
                resto = (m_nv.group(2) or "").strip()
                buf_atual = [resto] if resto else []
                continue
        if nv_atual is not None:
            if re.fullmatch(r"\d{1,3}", ln) or ln.startswith("Tabela "):
                continue
            buf_atual.append(ln)
    _salvar()

    return niveis


def _extrair_proficiencia_pagina(page: fitz.Page, apos_titulo: str | None = None) -> str:
    txt_raw = page.get_text("text")
    if apos_titulo:
        m_tit = re.search(re.escape(apos_titulo), txt_raw, flags=re.IGNORECASE)
        if m_tit:
            txt_raw = txt_raw[m_tit.end() :]
    txt = _limpar(txt_raw)
    m = re.search(r"Profici[êe]ncias?\.\s*([^.]+(?:\.[^.]+)?\.)", txt, flags=re.IGNORECASE)
    if not m:
        return ""
    trecho = m.group(1).strip()
    trecho = re.split(r"\b(?:Habilidades de Classe|Tabela\s+\d|Pontos de Vida|Per[íi]cias\.)\b", trecho)[0].strip()
    frases = re.split(r"(?<=\.)\s+", trecho)
    return frases[0].strip() if frases else trecho


def _extrair_mapa_variantes_herois(doc: fitz.Document) -> dict[str, str]:
    """Lê a Tabela 1-2: Classes Variantes (Heróis de Arton p. 22, pdf 24) -> {variante_norm: classe_base}."""
    mapa: dict[str, str] = {}
    page = doc[23]  # pag_pdf 24
    for tab in page.find_tables().tables:
        rows = tab.extract()
        if not rows:
            continue
        cab = " ".join(str(c or "") for c in rows[0]).lower()
        if "classe" not in cab or "variante" not in cab:
            continue
        for row in rows[1:]:
            celulas = [_limpar(str(c)) for c in row if c is not None and _limpar(str(c))]
            if len(celulas) >= 2:
                base_c, var_c = celulas[0], celulas[1]
            elif len(celulas) == 1:
                # Ex.: "Arcanista Necromante" -> primeira palavra é a classe base
                partes = celulas[0].split(" ", 1)
                if len(partes) != 2:
                    continue
                base_c, var_c = partes[0], partes[1]
            else:
                continue
            mapa[_norm_cmp(var_c)] = _title_case_pt(base_c)
    return mapa


def extrair_classes_livro(
    pdf_name: str,
    pag_ini_leitor: int,
    pag_fim_leitor: int,
    offset: int,
    fonte_label: str,
    primeiro: str,
    ultimo: str,
    mapa_variantes: dict[str, str] | None = None,
    nome_unico: str | None = None,
) -> list[dict[str, Any]]:
    doc = fitz.open(str(DATA_PDF_DIR / pdf_name))
    mapa_variantes = mapa_variantes or {}

    if nome_unico is not None:
        prof_txt = ""
        niveis: dict[str, list[str]] = {}
        for pag_leitor in range(pag_ini_leitor, pag_fim_leitor + 1):
            page = doc[pag_leitor + offset - 1]
            if not prof_txt:
                prof_txt = _extrair_proficiencia_pagina(page)
            nv_pag = _extrair_niveis_de_tabela_ou_texto(page)
            if len(nv_pag) > len(niveis):
                niveis = nv_pag
        doc.close()
        return [
            {
                "nome": nome_unico,
                "fonte": fonte_label,
                "pagina": pag_ini_leitor,
                "variante_de": "",
                "proficiencias": _parsear_proficiencias(prof_txt),
                "habilidades_por_nivel": {str(k): niveis.get(str(k), []) for k in range(1, 21)},
            }
        ]

    # Detecta páginas onde começa cada classe (Tormenta20-Regular >= 26pt, ou 60+pt para Treinador)
    ocorrencias: list[tuple[int, str]] = []
    iniciado = False
    encerrado = False
    primeiro_norm = _norm_cmp(primeiro)
    ultimo_norm = _norm_cmp(ultimo)

    for pag_leitor in range(pag_ini_leitor, pag_fim_leitor + 1):
        page = doc[pag_leitor + offset - 1]
        d = page.get_text("dict")
        candidatos_pag: list[tuple[float, str]] = []
        for b in d.get("blocks", []):
            if b.get("type") != 0:
                continue
            for l in b.get("lines", []):
                spans = [s for s in l.get("spans", []) if str(s.get("text", "")).strip()]
                if not spans:
                    continue
                font_dom = str(max(spans, key=lambda s: float(s.get("size", 0.0))).get("font", ""))
                max_sz = max(float(s.get("size", 0.0)) for s in spans)
                txt = _limpar("".join(str(s.get("text", "")) for s in spans))
                if "Tormenta20" in font_dom and (25.0 <= max_sz <= 30.0 or 60.0 <= max_sz <= 70.0):
                    if len(txt) <= 35 and _norm_cmp(txt) not in {"classes variantes", "classes", "capitulo 1", "capitulo um"}:
                        y0 = float(l.get("bbox", (0, 0, 0, 0))[1])
                        candidatos_pag.append((y0, _title_case_pt(txt)))

        candidatos_pag.sort(key=lambda item: item[0])
        # Junta títulos de classe quebrados em 2 linhas muito próximas (ex.: "Machado" + "de Pedra")
        agrupados: list[str] = []
        y_ant: float | None = None
        for y0, nome_c in candidatos_pag:
            if y_ant is not None and abs(y0 - y_ant) <= 34.0 and agrupados:
                agrupados[-1] = _title_case_pt(f"{agrupados[-1]} {nome_c}")
            else:
                agrupados.append(nome_c)
            y_ant = y0

        for nome_c in agrupados:
            n_cmp = _norm_cmp(nome_c)
            if not iniciado:
                if n_cmp == primeiro_norm:
                    iniciado = True
                else:
                    continue
            if encerrado:
                break
            ocorrencias.append((pag_leitor, nome_c))
            if n_cmp == ultimo_norm:
                encerrado = True

    classes_out: list[dict[str, Any]] = []
    for idx, (pag_ini_c, nome_c) in enumerate(ocorrencias):
        pag_fim_c = ocorrencias[idx + 1][0] if idx + 1 < len(ocorrencias) else pag_fim_leitor
        # Se a próxima classe começa na mesma página, olha até pag_fim_c + 1 para tabela
        pag_busca_fim = min(pag_fim_leitor, max(pag_fim_c, pag_ini_c + 1))

        prof_txt = ""
        niveis: dict[str, list[str]] = {}
        for p in range(pag_ini_c, pag_busca_fim + 1):
            page = doc[p + offset - 1]
            # Evita roubar proficiência/tabela de outra classe se p == pag_fim_c e já temos dados
            if p == pag_fim_c and idx + 1 < len(ocorrencias) and pag_fim_c > pag_ini_c and niveis:
                break
            if not prof_txt:
                prof_txt = _extrair_proficiencia_pagina(page, apos_titulo=nome_c if p == pag_ini_c else None)
            nv_pag = _extrair_niveis_de_tabela_ou_texto(page)
            if len(nv_pag) > len(niveis):
                niveis = nv_pag

        # Descarta subseções que não são classes (ex.: "O Melhor Amigo" em Treinador)
        if len(niveis) < 10:
            continue

        variante_de = mapa_variantes.get(_norm_cmp(nome_c), "")
        prof_info = _parsear_proficiencias(prof_txt)
        if not variante_de and prof_info["herda_de"]:
            variante_de = prof_info["herda_de"]

        classes_out.append(
            {
                "nome": nome_c,
                "fonte": fonte_label,
                "pagina": pag_ini_c,
                "variante_de": variante_de,
                "proficiencias": prof_info,
                "habilidades_por_nivel": {str(k): niveis.get(str(k), []) for k in range(1, 21)},
            }
        )

    doc.close()
    return classes_out


def gerar_catalogo_classes() -> dict[str, Any]:
    basicas = extrair_classes_livro(
        pdf_name="T20-Basico29092026-v1.3.pdf",
        pag_ini_leitor=36,
        pag_fim_leitor=82,
        offset=6,
        fonte_label="Tormenta20 Básico",
        primeiro="Arcanista",
        ultimo="Paladino",
    )

    doc_herois = fitz.open(str(DATA_PDF_DIR / "T20-Herois-de-Arton-v1-1.pdf"))
    mapa_var = _extrair_mapa_variantes_herois(doc_herois)
    doc_herois.close()

    herois = extrair_classes_livro(
        pdf_name="T20-Herois-de-Arton-v1-1.pdf",
        pag_ini_leitor=16,
        pag_fim_leitor=45,
        offset=2,
        fonte_label="Heróis de Arton",
        primeiro="Treinador",
        ultimo="Ventanista",
        mapa_variantes=mapa_var,
    )

    frade = extrair_classes_livro(
        pdf_name="T20-Deuses-de-Arton-v1-1.pdf",
        pag_ini_leitor=38,
        pag_fim_leitor=40,
        offset=2,
        fonte_label="Deuses de Arton",
        primeiro="Frade",
        ultimo="Frade",
        nome_unico="Frade",
    )

    mistico = extrair_classes_livro(
        pdf_name=os.environ.get("T20_DB233_PDF", "Dragao-Brasil-233.pdf"),
        pag_ini_leitor=24,
        pag_fim_leitor=25,
        offset=0,
        fonte_label="DB-233",
        primeiro="Místico",
        ultimo="Místico",
        nome_unico="Místico",
    )

    todas = basicas + herois + frade + mistico

    # Resolve proficiências herdadas de classes variantes (ex.: "Como o ladino básico.")
    mapa_por_nome = {_norm_cmp(c["nome"]): c for c in todas}
    for c in todas:
        prof = c["proficiencias"]
        base_ref = prof.get("herda_de") or c.get("variante_de")
        if prof.get("herda_de") and base_ref and _norm_cmp(base_ref) in mapa_por_nome:
            prof_base = mapa_por_nome[_norm_cmp(base_ref)]["proficiencias"]
            for a in prof_base["armas"]:
                if a not in prof["armas"]:
                    prof["armas"].append(a)
            for ar in prof_base["armaduras"]:
                if ar not in prof["armaduras"]:
                    prof["armaduras"].append(ar)

    catalogo = {
        "versao_schema": "1.0",
        "nota": "Perícias obrigatórias/opcionais já existem no item de classe no Foundry (system.pericias.inatas). Este catálogo cobre proficiências, variantes e progressão de habilidades por nível (1..20).",
        "fontes": [
            "T20-Basico29092026-v1.3.pdf (p. 36-82: Arcanista..Paladino)",
            "T20-Herois-de-Arton-v1-1.pdf (p. 16-45: Treinador..Ventanista)",
            "T20-Deuses-de-Arton-v1-1.pdf (p. 38-40: Frade)",
            "Dragao-Brasil-233.pdf (p. 24-25: Místico)",
        ],
        "total_classes": len(todas),
        "classes": todas,
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(catalogo, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return catalogo


if __name__ == "__main__":
    cat = gerar_catalogo_classes()
    print(f"Total de classes: {cat['total_classes']}")
    for c in cat["classes"]:
        nvs_ok = sum(1 for k, v in c["habilidades_por_nivel"].items() if v)
        var_str = f" (variante de {c['variante_de']})" if c["variante_de"] else ""
        print(
            f"  {c['nome']:22s} | {c['fonte']:18s} | p{c['pagina']:2d} | "
            f"niveis={nvs_ok:2d}/20 | armas={c['proficiencias']['armas']} | armad={c['proficiencias']['armaduras']}{var_str}"
        )
    print(f"Arquivo gerado: {OUT_JSON}")
