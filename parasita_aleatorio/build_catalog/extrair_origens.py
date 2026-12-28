import json
import os
import re
import unicodedata
from pathlib import Path
from typing import Any

import fitz

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
DATA_PDF_DIR = PROJECT_ROOT / "Data_Extract" / "data"
OUT_JSON = PROJECT_ROOT / "parasita_aleatorio" / "data" / "origens.json"

PERICIAS_NOMES = [
    "Acrobacia",
    "Adestramento",
    "Atletismo",
    "Atuação",
    "Cavalgar",
    "Conhecimento",
    "Cura",
    "Diplomacia",
    "Enganação",
    "Fortitude",
    "Furtividade",
    "Guerra",
    "Iniciativa",
    "Intimidação",
    "Intuição",
    "Investigação",
    "Jogatina",
    "Ladinagem",
    "Luta",
    "Misticismo",
    "Nobreza",
    "Ofício",
    "Percepção",
    "Pilotagem",
    "Pontaria",
    "Reflexos",
    "Religião",
    "Sobrevivência",
    "Vontade",
]

PALAVRAS_MINUSCULAS_TITULO = {"da", "de", "do", "das", "dos", "e", "em", "na", "no", "nas", "nos", "com", "os", "as", "um", "uma", "para", "por", "a", "o"}


def _limpar_texto(texto: str) -> str:
    txt = texto.replace("\ufeff", "").replace("\u00ad", "")
    txt = re.sub(r"([A-Za-zÀ-ÿ])-\s*\n\s*([a-zà-ÿ])", r"\1\2", txt)
    txt = re.sub(r"\s+", " ", txt)
    return txt.strip()


def _title_case_pt(texto: str) -> str:
    palavras = _limpar_texto(texto).split()
    out: list[str] = []
    for i, p in enumerate(palavras):
        low = p.lower()
        if i > 0 and low in PALAVRAS_MINUSCULAS_TITULO:
            out.append(low)
        else:
            out.append(low[:1].upper() + low[1:])
    return " ".join(out)


def _norm_cmp(texto: str) -> str:
    return unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode("ascii").lower().strip()


def _extrair_linhas_ordenadas(
    doc: fitz.Document,
    pag_ini_leitor: int,
    pag_fim_leitor: int,
    offset: int,
    col_split: float = 0.50,
) -> list[dict[str, Any]]:
    """Extrai linhas ordenadas por (página, coluna, y0, x0) preservando fonte e tamanho."""
    linhas_out: list[dict[str, Any]] = []
    for pag_leitor in range(pag_ini_leitor, pag_fim_leitor + 1):
        pag_pdf = pag_leitor + offset
        if pag_pdf < 1 or pag_pdf > len(doc):
            continue
        page = doc[pag_pdf - 1]
        largura = page.rect.width
        altura = page.rect.height
        dados = page.get_text("dict")
        linhas_pag: list[dict[str, Any]] = []

        for block in dados.get("blocks", []):
            if block.get("type") != 0:
                continue
            for line in block.get("lines", []):
                spans = [s for s in line.get("spans", []) if str(s.get("text", "")).strip()]
                if not spans:
                    continue
                lb = line.get("bbox", block.get("bbox", (0, 0, 0, 0)))
                x0, y0, x1, y1 = float(lb[0]), float(lb[1]), float(lb[2]), float(lb[3])
                # Ignora cabeçalho/rodapé extremo
                if y0 < altura * 0.04 or y1 > altura * 0.96:
                    continue

                texto = "".join(str(s.get("text", "")) for s in line.get("spans", [])).strip()
                if not texto:
                    continue

                cx = (x0 + x1) / 2.0
                col = 0 if cx < largura * col_split else 1
                max_size = max(float(s.get("size", 0.0)) for s in spans)
                font_dom = max(spans, key=lambda s: float(s.get("size", 0.0))).get("font", "")

                linhas_pag.append(
                    {
                        "pagina": pag_leitor,
                        "col": col,
                        "x0": x0,
                        "y0": y0,
                        "x1": x1,
                        "y1": y1,
                        "texto": texto,
                        "size": round(max_size, 1),
                        "font": str(font_dom),
                        "spans": [
                            {
                                "text": str(s.get("text", "")),
                                "size": round(float(s.get("size", 0.0)), 1),
                                "font": str(s.get("font", "")),
                            }
                            for s in spans
                        ],
                    }
                )

        linhas_pag.sort(key=lambda item: (item["col"], item["y0"], item["x0"]))
        linhas_out.extend(linhas_pag)
    return linhas_out


def _dividir_itens_lista(itens_txt: str) -> list[str]:
    txt = _limpar_texto(itens_txt).rstrip(".")
    if not txt:
        return []
    # Evita quebrar vírgulas dentro de parênteses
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
    ultimo = "".join(buf).strip()
    if ultimo:
        partes.append(ultimo)
    return partes


def _detectar_pericias_no_texto(texto: str) -> list[str]:
    encontradas: list[str] = []
    for p in PERICIAS_NOMES:
        if re.search(rf"\b{re.escape(p)}\b", texto, flags=re.IGNORECASE):
            if p not in encontradas:
                encontradas.append(p)
    return encontradas


def _parsear_beneficios_basico(benef_txt: str) -> tuple[list[str], list[str]]:
    pericias: list[str] = []
    poderes: list[str] = []

    m_per = re.search(r"^(.*?)\(per[íi]cias?\)", benef_txt, flags=re.IGNORECASE)
    if m_per:
        pericias = [p.strip() for p in re.split(r",|\be\b", m_per.group(1)) if p.strip()]
        resto = benef_txt[m_per.end() :].lstrip(" ;,.")
    else:
        resto = benef_txt

    m_pod = re.search(r"^(.*?)\(poder(?:es)?\)", resto, flags=re.IGNORECASE)
    if m_pod:
        poderes = [p.strip() for p in m_pod.group(1).split(",") if p.strip()]

    return pericias, poderes


def _extrair_bloco_subrotulos(corpo_texto: str) -> tuple[str, str]:
    """Extrai os textos dos sub-rótulos Itens. e Benefício(s). de um bloco de origem."""
    texto = _limpar_texto(corpo_texto)
    itens_txt = ""
    benef_txt = ""

    m_it = re.search(r"\bItens?\.\s*(.+?)(?=\bBenef[íi]cios?\.|$)", texto, flags=re.IGNORECASE)
    if m_it:
        itens_txt = m_it.group(1).strip()

    m_be = re.search(r"\bBenef[íi]cios?\.\s*(.+?)(?=\bItens?\.|$)", texto, flags=re.IGNORECASE)
    if m_be:
        benef_txt = m_be.group(1).strip()

    return itens_txt, benef_txt


def extrair_origens_basico() -> list[dict[str, Any]]:
    pdf = DATA_PDF_DIR / "T20-Basico29092026-v1.3.pdf"
    doc = fitz.open(str(pdf))
    linhas = _extrair_linhas_ordenadas(doc, 85, 95, offset=6)
    doc.close()

    origens: list[dict[str, Any]] = []
    atual: dict[str, Any] | None = None
    iniciado = False
    encerrado = False
    ultimo_era_titulo = False

    for ln in linhas:
        txt = ln["texto"].strip()
        eh_titulo_origem = "Tormenta20" in ln["font"] and 19.0 <= ln["size"] <= 23.0
        eh_titulo_poder = "Tormenta20" in ln["font"] and 14.5 <= ln["size"] <= 17.5

        if eh_titulo_origem:
            if not iniciado:
                if _norm_cmp(txt) == "acolito":
                    iniciado = True
                else:
                    continue
            if ultimo_era_titulo and atual is not None and not atual["linhas_corpo"]:
                atual["nome"] = _limpar_texto(f"{atual['nome']} {txt}")
                if _norm_cmp(atual["nome"]) == "trabalhador":
                    encerrado = True
                continue
            if encerrado:
                break
            if atual is not None:
                origens.append(atual)
            atual = {
                "nome": _limpar_texto(txt),
                "pagina": ln["pagina"],
                "linhas_corpo": [],
                "poder_unico": "",
            }
            ultimo_era_titulo = True
            if _norm_cmp(txt) == "trabalhador":
                encerrado = True
            continue

        ultimo_era_titulo = False
        if not iniciado or atual is None:
            continue

        if eh_titulo_poder and not atual["poder_unico"]:
            atual["poder_unico"] = _limpar_texto(txt)
            continue

        if not atual["poder_unico"]:
            atual["linhas_corpo"].append(txt)

    if atual is not None:
        origens.append(atual)

    saida: list[dict[str, Any]] = []
    for o in origens:
        corpo = "\n".join(o["linhas_corpo"])
        itens_txt, benef_txt = _extrair_bloco_subrotulos(corpo)
        pericias, poderes = _parsear_beneficios_basico(benef_txt)
        if o["poder_unico"] and o["poder_unico"] not in poderes:
            poderes.append(o["poder_unico"])
        saida.append(
            {
                "nome": o["nome"],
                "tipo": "basica",
                "fonte": "Tormenta20 Básico",
                "pagina": o["pagina"],
                "regiao": "",
                "escolhas_beneficio": 2,
                "itens": _dividir_itens_lista(itens_txt),
                "itens_texto": itens_txt,
                "pericias": pericias,
                "poderes": poderes,
                "poder_unico": o["poder_unico"],
                "beneficio_texto": benef_txt,
            }
        )
    return saida


def _extrair_origens_unicas(
    pdf_name: str,
    pag_ini: int,
    pag_fim: int,
    offset: int,
    primeiro: str,
    ultimo: str,
    fonte_label: str,
    tipo_origem: str,
    font_match: str,
    size_min: float,
    size_max: float,
    regiao_padrao: str = "",
    normalizar_caixa: bool = False,
) -> list[dict[str, Any]]:
    doc = fitz.open(str(DATA_PDF_DIR / pdf_name))
    linhas = _extrair_linhas_ordenadas(doc, pag_ini, pag_fim, offset=offset)
    doc.close()

    origens: list[dict[str, Any]] = []
    atual: dict[str, Any] | None = None
    iniciado = False
    encerrado = False
    ultimo_era_titulo = False

    primeiro_norm = _norm_cmp(primeiro)
    ultimo_norm = _norm_cmp(ultimo)

    for ln in linhas:
        spans_titulo = [
            s for s in ln["spans"] if font_match in s["font"] and size_min <= s["size"] <= size_max
        ]
        spans_outros = [
            s for s in ln["spans"] if not (font_match in s["font"] and size_min <= s["size"] <= size_max)
        ]

        if spans_titulo:
            tit_txt = _limpar_texto("".join(s["text"] for s in spans_titulo))
            reg_txt = _limpar_texto("".join(s["text"] for s in spans_outros)) if spans_outros else ""
            if normalizar_caixa:
                tit_txt = _title_case_pt(tit_txt)

            if not iniciado:
                if _norm_cmp(tit_txt).startswith(primeiro_norm):
                    iniciado = True
                else:
                    continue

            # Junta títulos quebrados em 2 linhas consecutivas (ex.: "Amazona" + "de Hippion")
            if ultimo_era_titulo and atual is not None and not atual["linhas_corpo"]:
                atual["nome"] = _limpar_texto(f"{atual['nome']} {tit_txt}")
                if normalizar_caixa:
                    atual["nome"] = _title_case_pt(atual["nome"])
                if reg_txt and not atual["regiao"]:
                    atual["regiao"] = reg_txt
                if _norm_cmp(atual["nome"]) == ultimo_norm:
                    encerrado = True
                continue

            if encerrado:
                break

            if atual is not None:
                origens.append(atual)
            atual = {
                "nome": tit_txt,
                "pagina": ln["pagina"],
                "regiao": reg_txt or regiao_padrao,
                "linhas_corpo": [],
            }
            ultimo_era_titulo = True
            if _norm_cmp(tit_txt) == ultimo_norm:
                encerrado = True
            continue

        ultimo_era_titulo = False
        if not iniciado or atual is None:
            continue

        # Ignora tags de região isoladas logo abaixo do título no Atlas (fonte pequena < 9pt ou maiúscula curta sem ponto)
        if not atual["linhas_corpo"] and len(ln["texto"]) <= 35 and not ln["texto"].endswith(".") and ln["size"] <= 9.0:
            if not atual["regiao"]:
                atual["regiao"] = _limpar_texto(ln["texto"])
            continue

        atual["linhas_corpo"].append(ln["texto"].strip())

    if atual is not None:
        origens.append(atual)

    saida: list[dict[str, Any]] = []
    for o in origens:
        corpo = "\n".join(o["linhas_corpo"])
        itens_txt, benef_txt = _extrair_bloco_subrotulos(corpo)
        pericias = _detectar_pericias_no_texto(benef_txt) if re.search(r"treinad[oa]", benef_txt, re.IGNORECASE) else []
        saida.append(
            {
                "nome": o["nome"],
                "tipo": tipo_origem,
                "fonte": fonte_label,
                "pagina": o["pagina"],
                "regiao": o["regiao"],
                "escolhas_beneficio": 1,
                "itens": _dividir_itens_lista(itens_txt),
                "itens_texto": itens_txt,
                "pericias": pericias,
                "poderes": [o["nome"]],
                "poder_unico": o["nome"],
                "beneficio_texto": benef_txt,
            }
        )
    return saida


def gerar_catalogo_origens() -> dict[str, Any]:
    basicas = extrair_origens_basico()
    herois = _extrair_origens_unicas(
        pdf_name="T20-Herois-de-Arton-v1-1.pdf",
        pag_ini=46,
        pag_fim=53,
        offset=2,
        primeiro="Bacharel",
        ultimo="Suporte de Tropas",
        fonte_label="Heróis de Arton",
        tipo_origem="especial",
        font_match="Tormenta20",
        size_min=19.0,
        size_max=23.0,
    )
    atlas = _extrair_origens_unicas(
        pdf_name="Atlas-de-Arton-v1.0-17-11-2023.pdf",
        pag_ini=470,
        pag_fim=479,
        offset=2,
        primeiro="Agricultor Sambur",
        ultimo="Um com os Kami",
        fonte_label="Atlas de Arton",
        tipo_origem="regional",
        font_match="Tormenta20",
        size_min=14.5,
        size_max=17.5,
    )
    ubani = _extrair_origens_unicas(
        pdf_name=os.environ.get("T20_DB233_PDF", "Dragao-Brasil-233.pdf"),
        pag_ini=20,
        pag_fim=21,
        offset=0,
        primeiro="Ajudante Nato",
        ultimo="Verdugo da Morte",
        fonte_label="DB-233 (Ubani)",
        tipo_origem="regional",
        font_match="Arpona-Bold",
        size_min=16.5,
        size_max=20.0,
        regiao_padrao="Ubani",
        normalizar_caixa=True,
    )

    todas = basicas + herois + atlas + ubani
    catalogo = {
        "versao_schema": "1.0",
        "fontes": [
            "T20-Basico29092026-v1.3.pdf (p. 85-95: Acólito..Trabalhador)",
            "T20-Herois-de-Arton-v1-1.pdf (p. 46-53: Bacharel..Suporte de Tropas)",
            "Atlas-de-Arton-v1.0-17-11-2023.pdf (p. 470-479: Agricultor Sambur..Um com os Kami)",
            "Dragao-Brasil-233.pdf (p. 20-21: Ajudante Nato..Verdugo da Morte)",
        ],
        "totais_por_fonte": {
            "Tormenta20 Básico": len(basicas),
            "Heróis de Arton": len(herois),
            "Atlas de Arton": len(atlas),
            "DB-233 (Ubani)": len(ubani),
        },
        "total_origens": len(todas),
        "origens": todas,
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(catalogo, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return catalogo


if __name__ == "__main__":
    cat = gerar_catalogo_origens()
    print(f"Total origens: {cat['total_origens']} | Por fonte: {cat['totais_por_fonte']}")
    for fonte in cat["totais_por_fonte"]:
        lista = [o for o in cat["origens"] if o["fonte"] == fonte]
        sem_benef = [o["nome"] for o in lista if not o["beneficio_texto"]]
        sem_itens = [o["nome"] for o in lista if not o["itens_texto"]]
        print(
            f"  {fonte:18s}: {len(lista):2d} | primeiro='{lista[0]['nome']}' | ultimo='{lista[-1]['nome']}' "
            f"| sem_benef={len(sem_benef)} | sem_itens={len(sem_itens)}"
        )
        if sem_benef:
            print(f"    [!] sem_benef: {sem_benef[:8]}")
        if sem_itens:
            print(f"    [!] sem_itens: {sem_itens[:8]}")
    print(f"Arquivo gerado: {OUT_JSON}")
