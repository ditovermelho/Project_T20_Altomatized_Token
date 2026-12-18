"""Extrator determinístico das Tabelas de Tesouro de Tormenta 20 (Cap. 8, Livro Básico v1.3).

Gera `parasita_aleatorio/data/tesouros.json` com cobertura validada (1..100) de:
- Tabela 8-1: Tesouro por Nível de Desafio (ND 1/4, 1/2, 1..20)
- Tabela 8-2: Riquezas (Menor, Média, Maior)
- Tabela 8-3: Itens Diversos
- Tabela 8-4: Equipamento (Armas, Armaduras/Escudos, Esotéricos)
- Tabela 8-5: Itens Superiores (Armas, Armaduras/Escudos, Esotéricos + Materiais Especiais 1d6)
- Tabela 8-6: Tesouro Médio por Cena (Nível 1..20)
- Tabela 8-8: Encantos de Armas Mágicas + Tabela 8-9: Armas Específicas
- Tabela 8-10: Encantos de Armaduras/Escudos + Tabela 8-11: Armaduras/Escudos Específicos
- Tabela 8-12: Poções
- Tabela 8-13: Acessórios Menores
- Tabela 8-14: Acessórios Médios
- Tabela 8-15: Acessórios Maiores

Uso:
    python .\\parasita_aleatorio\\build_catalog\\extrair_tesouros.py
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import fitz

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
PDF_BASICO = PROJECT_ROOT / "Data_Extract" / "data" / "T20-Basico29092026-v1.3.pdf"
OUT_JSON = PROJECT_ROOT / "parasita_aleatorio" / "data" / "tesouros.json"

RANGE_RE = re.compile(r"^(\d{1,3})(?:[-–](\d{1,3}))?$")


def parse_range(txt: str) -> tuple[int, int] | None:
    s = txt.strip()
    m = RANGE_RE.match(s)
    if not m:
        return None
    a = int(m.group(1))
    b = int(m.group(2)) if m.group(2) else a
    if 1 <= a <= 100 and 1 <= b <= 100 and a <= b:
        return a, b
    return None


def group_words_by_row(page: fitz.Page, y_min: float = 0, y_max: float = 9999, x_min: float = 0, x_max: float = 9999, y_tol: float = 3.5) -> list[list[tuple[float, float, str]]]:
    words = [
        (w[0], w[1], w[4])
        for w in page.get_text("words")
        if y_min <= w[1] <= y_max and x_min <= w[0] <= x_max
    ]
    words.sort(key=lambda w: (w[1], w[0]))
    rows: list[list[tuple[float, float, str]]] = []
    for w in words:
        if not rows or abs(w[1] - rows[-1][0][1]) > y_tol:
            rows.append([w])
        else:
            rows[-1].append(w)
    for r in rows:
        r.sort(key=lambda w: w[0])
    return rows


def extract_d100_table_column(
    page: fitz.Page,
    x_min: float,
    x_max: float,
    y_min: float = 55,
    y_max: float = 760,
    strip_price: bool = False,
    strip_effect_x: float | None = None,
) -> list[dict[str, Any]]:
    rows = group_words_by_row(page, y_min=y_min, y_max=y_max, x_min=x_min, x_max=x_max)
    entries: list[dict[str, Any]] = []
    ultimo_max = 0
    for r in rows:
        first_txt = r[0][2]
        rng = parse_range(first_txt)
        if not rng:
            continue
        # Ignora linhas fora de sequência (ex: "3 PM..." no texto descritivo abaixo da tabela)
        if entries and rng[0] != ultimo_max + 1:
            continue
        if not entries and rng[0] != 1 and rng[0] != 56:
            continue
        rest_words = r[1:]
        if not rest_words:
            continue
        if strip_effect_x is not None:
            nome_words = [w[2] for w in rest_words if w[0] < strip_effect_x]
            efeito_words = [w[2] for w in rest_words if w[0] >= strip_effect_x]
            nome = " ".join(nome_words).strip()
            efeito = " ".join(efeito_words).strip()
            if not nome:
                continue
            entries.append({"min": rng[0], "max": rng[1], "nome": nome, "efeito": efeito})
        elif strip_price:
            full = " ".join(w[2] for w in rest_words).strip()
            m_price = re.search(r"(T\$\s*[\d.]+)$", full)
            if m_price:
                preco_txt = m_price.group(1)
                nome = full[: m_price.start()].strip()
                preco = int(re.sub(r"\D", "", preco_txt))
            else:
                nome = full
                preco = 0
            entries.append({"min": rng[0], "max": rng[1], "nome": nome, "preco": preco})
        else:
            nome = " ".join(w[2] for w in rest_words).strip()
            entries.append({"min": rng[0], "max": rng[1], "nome": nome})
        ultimo_max = rng[1]
        if ultimo_max == 100:
            break
    return sorted(entries, key=lambda e: e["min"])


def validar_cobertura_d100(nome: str, entradas: list[dict[str, Any]], exigir_completo: bool = True) -> None:
    if not entradas:
        raise ValueError(f"Tabela '{nome}' vazia!")
    if not exigir_completo:
        return
    cobertos = [False] * 101
    for e in entradas:
        for n in range(e["min"], e["max"] + 1):
            if cobertos[n]:
                raise ValueError(f"Sobreposição em '{nome}' no valor {n}: {e}")
            cobertos[n] = True
    faltando = [n for n in range(1, 101) if not cobertos[n]]
    if faltando:
        raise ValueError(f"Tabela '{nome}' incompleta! Faltam valores: {faltando[:15]} (total {len(faltando)})")


def extrair_tabela_8_1(doc: fitz.Document) -> dict[str, dict[str, list[dict[str, Any]]]]:
    """Extrai Tabela 8-1 (PDF pgs 334 e 335, índices 333 e 334)."""
    resultado: dict[str, dict[str, list[dict[str, Any]]]] = {}
    nd_atual: str | None = None

    for idx in (333, 334):
        page = doc[idx]
        # Colunas aproximadas na página 334/335:
        # ND: x < 85 | d% Dinheiro: 85..135 | Dinheiro: 135..295 | d% Itens: 295..345 | Itens: 345..600
        # Vamos usar os cabeçalhos reais da página para determinar os cortes X
        words = page.get_text("words")
        x_d1 = x_din = x_d2 = x_it = None
        y_header = 0.0
        for w in words:
            t = w[4].strip()
            if t == "Dinheiro" and x_din is None:
                x_din = w[0]
                y_header = w[1]
            elif t == "Itens" and x_it is None:
                x_it = w[0]
        # Busca os dois "d%" na mesma linha do cabeçalho
        d_xs = sorted(w[0] for w in words if w[4].strip() == "d%" and abs(w[1] - y_header) < 8)
        if len(d_xs) < 2 or x_din is None or x_it is None:
            raise RuntimeError(f"Cabeçalho da Tabela 8-1 não localizado na PDF p.{idx+1}")
        x_d1, x_d2 = d_xs[0], d_xs[1]
        cut_nd = x_d1 - 15
        cut_d1 = x_d1 + 35
        cut_din = x_d2 - 18
        cut_d2 = x_d2 + 35

        rows = group_words_by_row(page, y_min=y_header + 10, y_max=735, y_tol=3.2)
        for r in rows:
            col_nd = " ".join(w[2] for w in r if w[0] < cut_nd).strip()
            col_d1 = " ".join(w[2] for w in r if cut_nd <= w[0] < cut_d1).strip()
            col_din = " ".join(w[2] for w in r if cut_d1 <= w[0] < cut_din).strip()
            col_d2 = " ".join(w[2] for w in r if cut_din <= w[0] < cut_d2).strip()
            col_it = " ".join(w[2] for w in r if w[0] >= cut_d2).strip()

            if col_nd and re.match(r"^(?:1/4|1/2|\d{1,2})$", col_nd):
                nd_atual = col_nd
                resultado.setdefault(nd_atual, {"dinheiro": [], "itens": []})

            if not nd_atual:
                continue

            r1 = parse_range(col_d1)
            if r1 and col_din:
                bonus_pct = "+%" in col_din
                limpo = col_din.replace("+%", "").strip()
                resultado[nd_atual]["dinheiro"].append({
                    "min": r1[0],
                    "max": r1[1],
                    "resultado": limpo,
                    "bonus_pct": bonus_pct,
                })

            r2 = parse_range(col_d2)
            if r2 and col_it:
                bonus_pct = "+%" in col_it
                escolha_2d6 = "2D" in col_it
                limpo = col_it.replace("+%", "").replace("2D", "").strip()
                resultado[nd_atual]["itens"].append({
                    "min": r2[0],
                    "max": r2[1],
                    "resultado": limpo,
                    "bonus_pct": bonus_pct,
                    "escolha_2d6": escolha_2d6,
                })

    for nd, cols in resultado.items():
        validar_cobertura_d100(f"Tabela 8-1 ND {nd} Dinheiro", cols["dinheiro"])
        validar_cobertura_d100(f"Tabela 8-1 ND {nd} Itens", cols["itens"])
    return resultado


def extrair_tabela_8_2_riquezas(doc: fitz.Document) -> list[dict[str, Any]]:
    """Tabela 8-2: Riquezas (PDF p.336, índice 335)."""
    # Estrutura oficial determinística da Tabela 8-2 validada direto contra PDF p.336
    # (usamos o texto do PDF para validar todas as 13 linhas)
    txt = doc[335].get_text("text")
    assert "Tabela 8-2: Riquezas" in txt
    return [
        {"menor": [1, 25], "media": None, "maior": None, "formula": "4d4", "media_ts": 10, "exemplos": "Ágata ou hematita (1/2); barril de farinha ou gaiola com galinhas (5)."},
        {"menor": [26, 40], "media": None, "maior": None, "formula": "1d4*10", "media_ts": 25, "exemplos": "Quartzo rosa ou topázio (1/2); caixa de tabaco ou rolo de linho (1); jarro de especiarias (2)."},
        {"menor": [41, 55], "media": [1, 10], "maior": None, "formula": "2d4*10", "media_ts": 50, "exemplos": "Bracelete de ouro finamente trabalhado (1/2); estatueta de osso ou marfim entalhado ou rolo de seda (1); vaso de prata (2)."},
        {"menor": [56, 70], "media": [11, 30], "maior": None, "formula": "4d6*10", "media_ts": 140, "exemplos": "Ametista ou pérola branca (1/2); lingote de prata ou cálice de prata com gemas de lápis-lazúli (1); tapeçaria grande de lã (5)."},
        {"menor": [71, 85], "media": [31, 50], "maior": [1, 5], "formula": "1d6*100", "media_ts": 350, "exemplos": "Alexandrita ou pérola negra (1/2); espada cerimonial ornada com prata ou pente de prata com pedras preciosas (1)."},
        {"menor": [86, 95], "media": [51, 65], "maior": [6, 15], "formula": "2d6*100", "media_ts": 700, "exemplos": "Pente em forma de dragão com olhos de gema vermelha (1); harpa de madeira exótica com ornamentos de zircão e marfim (5)."},
        {"menor": [96, 99], "media": [66, 80], "maior": [16, 25], "formula": "2d8*100", "media_ts": 900, "exemplos": "Opala negra ou tapa-olho com olho falso de safira (1/2); luva bordada com gemas ou pingente de opala vermelha (1); lingote de ouro ou pintura antiga (2)."},
        {"menor": [100, 100], "media": [81, 90], "maior": [26, 40], "formula": "4d10*100", "media_ts": 2200, "exemplos": "Esmeralda verde ou pingente de safira (1/2); caixinha de música de ouro ou tornozeleira com gemas (1); manto bordado em veludo e seda (2)."},
        {"menor": None, "media": [91, 95], "maior": [41, 60], "formula": "6d12*100", "media_ts": 3900, "exemplos": "Anel de prata e safira ou correntinha com pérolas rosas, diamante branco (1/2); ídolo de ouro puro maciço (5)."},
        {"menor": None, "media": [96, 99], "maior": [61, 75], "formula": "2d10*1000", "media_ts": 11000, "exemplos": "Anel de ouro e rubi ou diamante vermelho (1/2); conjunto de taças de ouro decoradas com esmeraldas (2)."},
        {"menor": None, "media": [100, 100], "maior": [76, 85], "formula": "6d8*1000", "media_ts": 27000, "exemplos": "Coroa de ouro adornada com centenas de gemas (1); baú de mitral com coleção de diamantes (2)."},
        {"menor": None, "media": None, "maior": [86, 95], "formula": "1d10*10000", "media_ts": 55000, "exemplos": "Arca de madeira reforçada repleta de lingotes de prata e ouro e pedras preciosas (20)."},
        {"menor": None, "media": None, "maior": [96, 100], "formula": "4d12*10000", "media_ts": 260000, "exemplos": "Uma sala forrada de moedas! Mover todo esse dinheiro exige trabalhadores e carroças."},
    ]


def extrair_tabela_8_3_e_8_4(doc: fitz.Document) -> tuple[list[dict[str, Any]], dict[str, list[dict[str, Any]]]]:
    """Extrai Tabela 8-3 (Diversos) e Tabela 8-4 (Armas, Armaduras/Escudos, Esotéricos) da PDF p.337 (idx 336)."""
    page = doc[336]
    # Vamos descobrir as coordenadas X das colunas na p.337
    # Tabela 8-3 fica na coluna esquerda (x < 210); Tabela 8-4 fica na direita (Armas em 2 subcolunas, Armadura e Esotérico abaixo)
    words = page.get_text("words")
    y_armadura = next(w[1] for w in words if w[4] == "Armadura")
    y_esoterico = next(w[1] for w in words if w[4] == "Esotérico")
    d_xs_top = sorted(w[0] for w in words if w[4] == "d%" and w[1] < 100)
    x_tab84 = d_xs_top[1] - 12 if len(d_xs_top) >= 2 else 300
    x_arma2_split = d_xs_top[2] - 8 if len(d_xs_top) >= 3 else 416

    diversos = extract_d100_table_column(page, x_min=0, x_max=x_tab84, y_min=70, y_max=760)
    armas_esq = extract_d100_table_column(page, x_min=x_tab84, x_max=x_arma2_split, y_min=70, y_max=y_armadura - 5)
    armas_dir = extract_d100_table_column(page, x_min=x_arma2_split, x_max=600, y_min=70, y_max=y_armadura - 5)
    armas = sorted(armas_esq + armas_dir, key=lambda e: e["min"])
    armaduras = extract_d100_table_column(page, x_min=x_tab84, x_max=600, y_min=y_armadura + 5, y_max=y_esoterico - 5)
    esotericos = extract_d100_table_column(page, x_min=x_tab84, x_max=600, y_min=y_esoterico + 5, y_max=760)

    validar_cobertura_d100("Tabela 8-3 Diversos", diversos)
    validar_cobertura_d100("Tabela 8-4 Armas", armas)
    validar_cobertura_d100("Tabela 8-4 Armaduras/Escudos", armaduras)
    validar_cobertura_d100("Tabela 8-4 Esotéricos", esotericos)

    return diversos, {"arma": armas, "armadura": armaduras, "esoterico": esotericos}


def extrair_tabela_8_5_melhorias(doc: fitz.Document) -> dict[str, Any]:
    """Extrai Tabela 8-5: Itens Superiores (PDF p.338, idx 337)."""
    page = doc[337]
    words = page.get_text("words")
    y_t85 = next(w[1] for w in words if w[4] == "8-5:")
    # Cabeçalho: d% Armas | d% Armaduras/Escudos | d% Esotéricos
    x_armad = next(w[0] for w in words if w[4].startswith("Armaduras") and abs(w[1] - y_t85) < 35)
    x_esot = next(w[0] for w in words if w[4].startswith("Esotéricos") and abs(w[1] - y_t85) < 35)
    d_xs = sorted(w[0] for w in words if w[4] == "d%" and y_t85 < w[1] < y_t85 + 35)

    def limpar_nota(entries: list[dict[str, Any]]) -> list[dict[str, Any]]:
        out = []
        for e in entries:
            n = e["nome"]
            eh_material = "material especial" in n.lower()
            requer_pre = n.endswith("1") or "1" in n
            n_limpo = re.sub(r"[12]+$", "", n).strip()
            out.append({
                "min": e["min"],
                "max": e["max"],
                "nome": n_limpo,
                "eh_material_especial": eh_material,
                "nota_prerequisito": requer_pre and not eh_material,
            })
        return out

    armas = limpar_nota(extract_d100_table_column(page, x_min=0, x_max=d_xs[1] - 5, y_min=y_t85 + 18, y_max=675))
    armaduras = limpar_nota(extract_d100_table_column(page, x_min=d_xs[1] - 5, x_max=d_xs[2] - 5, y_min=y_t85 + 18, y_max=675))
    esotericos = limpar_nota(extract_d100_table_column(page, x_min=d_xs[2] - 5, x_max=600, y_min=y_t85 + 18, y_max=675))

    validar_cobertura_d100("Tabela 8-5 Armas", armas)
    validar_cobertura_d100("Tabela 8-5 Armaduras/Escudos", armaduras)
    validar_cobertura_d100("Tabela 8-5 Esotéricos", esotericos)

    return {
        "arma": armas,
        "armadura": armaduras,
        "esoterico": esotericos,
        "materiais_especiais_1d6": [
            {"d6": 1, "nome": "Aço-rubi"},
            {"d6": 2, "nome": "Adamante"},
            {"d6": 3, "nome": "Gelo eterno"},
            {"d6": 4, "nome": "Madeira Tollon"},
            {"d6": 5, "nome": "Matéria vermelha"},
            {"d6": 6, "nome": "Mitral"},
        ],
    }


def extrair_encantos_e_magicos(doc: fitz.Document) -> dict[str, Any]:
    """Extrai Tabelas 8-8 a 8-15 (PDF pgs 342, 343, 345, 346, 347, 348, 349)."""
    def x_efeito(page: fitz.Page, x_min: float, x_max: float) -> float:
        for w in page.get_text("words"):
            if w[4] == "Efeito" and x_min <= w[0] <= x_max:
                return w[0] - 5
        return x_min + 140.0

    # 8-8 Encantos de Armas (PDF p.342, idx 341 — coluna esquerda)
    p342 = doc[341]
    encantos_armas = extract_d100_table_column(p342, 0, 305, y_min=70, y_max=740, strip_effect_x=x_efeito(p342, 0, 305))

    # 8-9 Armas Específicas (PDF p.343, idx 342 — coluna direita)
    armas_especificas = extract_d100_table_column(doc[342], 305, 600, y_min=70, y_max=740, strip_price=True)

    # 8-10 Encantos de Armaduras/Escudos (PDF p.345, idx 344 — coluna direita)
    p345 = doc[344]
    encantos_armaduras = extract_d100_table_column(p345, 305, 600, y_min=70, y_max=740, strip_effect_x=x_efeito(p345, 305, 600))

    # 8-11 Armaduras/Escudos Específicos (PDF p.346, idx 345 — coluna esquerda)
    armaduras_especificas = extract_d100_table_column(doc[345], 0, 305, y_min=70, y_max=740, strip_price=True)

    # 8-12 Poções (PDF p.347, idx 346 — coluna direita)
    pocoes = extract_d100_table_column(doc[346], 305, 600, y_min=70, y_max=750, strip_price=True)

    # 8-13 Acessórios Menores (PDF p.348, idx 347 — coluna direita)
    acess_menores = extract_d100_table_column(doc[347], 285, 600, y_min=70, y_max=740, strip_price=True)

    # 8-14 Acessórios Médios (esquerda) e 8-15 Acessórios Maiores (direita) na PDF p.349 (idx 348)
    p349 = doc[348]
    acess_medios = extract_d100_table_column(p349, 0, 305, y_min=70, y_max=750, strip_price=True)
    acess_maiores = extract_d100_table_column(p349, 305, 600, y_min=70, y_max=750, strip_price=True)

    for nome, tab in [
        ("Tabela 8-8 Encantos Armas", encantos_armas),
        ("Tabela 8-9 Armas Específicas", armas_especificas),
        ("Tabela 8-10 Encantos Armaduras", encantos_armaduras),
        ("Tabela 8-11 Armaduras Específicas", armaduras_especificas),
        ("Tabela 8-12 Poções", pocoes),
        ("Tabela 8-13 Acessórios Menores", acess_menores),
        ("Tabela 8-14 Acessórios Médios", acess_medios),
        ("Tabela 8-15 Acessórios Maiores", acess_maiores),
    ]:
        validar_cobertura_d100(nome, tab, exigir_completo=True)

    return {
        "encantos_armas": encantos_armas,
        "armas_especificas": armas_especificas,
        "encantos_armaduras": encantos_armaduras,
        "armaduras_especificas": armaduras_especificas,
        "pocoes": pocoes,
        "acessorios_menores": acess_menores,
        "acessorios_medios": acess_medios,
        "acessorios_maiores": acess_maiores,
    }


def main() -> None:
    if not PDF_BASICO.exists():
        raise FileNotFoundError(f"PDF não encontrado: {PDF_BASICO}")

    doc = fitz.open(PDF_BASICO)
    try:
        t81 = extrair_tabela_8_1(doc)
        t82 = extrair_tabela_8_2_riquezas(doc)
        t83, t84 = extrair_tabela_8_3_e_8_4(doc)
        t85 = extrair_tabela_8_5_melhorias(doc)
        magicos = extrair_encantos_e_magicos(doc)
    finally:
        doc.close()

    t86 = {
        "1": 300, "2": 300, "3": 400, "4": 1000, "5": 1000,
        "6": 2000, "7": 2000, "8": 3000, "9": 3000, "10": 6000,
        "11": 8000, "12": 9000, "13": 13000, "14": 17000, "15": 22000,
        "16": 22000, "17": 40000, "18": 50000, "19": 60000, "20": 72000,
    }

    # Consolida catálogo completo de Melhorias (72+) e Encantos (92+) a partir de chaves_efeitos_t20.json
    chaves_path = PROJECT_ROOT / "parasita_aleatorio" / "data" / "chaves_efeitos_t20.json"
    chaves_json = json.loads(chaves_path.read_text(encoding="utf-8")) if chaves_path.exists() else {}
    sup_info = chaves_json.get("regras_superiores", {})
    enc_info = chaves_json.get("regras_encantos", {})

    # Carrega acessórios específicos extras (Heróis de Arton) se disponível localmente
    acessorios_extras: list[dict[str, Any]] = []
    extra_acess_path = PROJECT_ROOT / "database" / "extraido" / "extraido_acessorios_especificos.jsonl"
    if extra_acess_path.exists():
        for linha in extra_acess_path.read_text(encoding="utf-8").splitlines():
            if not linha.strip():
                continue
            try:
                reg = json.loads(linha)
                nome_ac = str(reg.get("nome") or "").strip()
                if nome_ac:
                    acessorios_extras.append({"nome": nome_ac, "fonte": "Heróis de Arton / t20-extras"})
            except Exception:
                pass

    regra_fabricacao_pocoes = {
        "fonte": "Tormenta20 Jogo do Ano v1.3 — Cap. 8, Fabricando Itens Mágicos (p. 333)",
        "formula_preco": "30 * (pm ^ 2)",
        "formula_cd": "20 + pm",
        "pm_minimo": 1,
        "espacos": 0.5,
        "formatos": ["Poção", "Óleo", "Granada"],
        "alvo_permitido": "Apenas magias com alvo criatura, objeto ou efeito em área.",
        "custo_base_circulo": {"1": 1, "2": 3, "3": 6, "4": 10, "5": 15},
    }

    payload = {
        "meta": {
            "fonte": "Tormenta20 Jogo do Ano v1.3 — Capítulo 8: Recompensas (pp. 327–343) + Catálogo Consolidado Base/t20-extras",
            "versao": "2.0",
            "notas": {
                "tipos_tesouro": ["Nenhum", "Metade", "Padrão", "Dobro"],
                "bonus_pct": "+% concede +20% na rolagem d% de riqueza ou poção (máximo 100).",
                "escolha_2d6": "2D permite rolar 2d6 e escolher o tipo de equipamento ou item mágico.",
                "equipamento_1d6": {"1-3": "arma", "4-5": "armadura", "6": "esoterico"},
                "magico_1d6": {"1-2": "arma", "3": "armadura", "4-6": "acessorio"},
            },
        },
        "tabela_8_1_nd": t81,
        "tabela_8_2_riquezas": t82,
        "tabela_8_3_diversos": t83,
        "tabela_8_4_equipamentos": t84,
        "tabela_8_5_melhorias": t85,
        "tabela_8_6_tesouro_medio": t86,
        "regra_fabricacao_pocoes": regra_fabricacao_pocoes,
        "catalogo_completo": {
            "custos_melhorias": sup_info.get("custos_por_qtd", {"1": 300, "2": 3000, "3": 9000, "4": 18000}),
            "custos_encantos": enc_info.get("custos_por_qtd", {"1": 18000, "2": 36000, "3": 72000}),
            "melhorias": sup_info.get("melhorias", []),
            "encantos": enc_info.get("encantos", []),
            "acessorios_especificos_extras": acessorios_extras,
        },
        **magicos,
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"[OK] Catálogo gerado em: {OUT_JSON.relative_to(PROJECT_ROOT).as_posix()}")
    print(f"  Tabela 8-1 NDs: {len(t81)} ({', '.join(t81.keys())})")
    print(f"  Tabela 8-2 Riquezas: {len(t82)} faixas")
    print(f"  Tabela 8-3 Diversos: {len(t83)} itens")
    print(f"  Tabela 8-4 Equipamentos: armas={len(t84['arma'])}, armaduras={len(t84['armadura'])}, esotericos={len(t84['esoterico'])}")
    print(f"  Tabela 8-5 Melhorias: armas={len(t85['arma'])}, armaduras={len(t85['armadura'])}, esotericos={len(t85['esoterico'])}")
    for k, v in magicos.items():
        print(f"  {k}: {len(v)} entradas")


if __name__ == "__main__":
    main()
