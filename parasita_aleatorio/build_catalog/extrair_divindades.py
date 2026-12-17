import json
import re
from pathlib import Path
from typing import Any

import fitz

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
DATA_PDF_DIR = PROJECT_ROOT / "Data_Extract" / "data"
OUT_JSON = PROJECT_ROOT / "parasita_aleatorio" / "data" / "divindades.json"

DEUSES_CONHECIDOS = [
    "Aharadak",
    "Allihanna",
    "Arsenal",
    "Azgher",
    "Hyninn",
    "Kallyadranoch",
    "Khalmyr",
    "Lena",
    "Lin-Wu",
    "Marah",
    "Megalokk",
    "Nimb",
    "Oceano",
    "Sszzaas",
    "Tanna-Toh",
    "Tenebra",
    "Thwor",
    "Thyatis",
    "Valkaria",
    "Wynna",
]


def _limpar_espacos(texto: str) -> str:
    limpo = texto.replace("\ufeff", "").replace("\u00ad", "")
    limpo = re.sub(r"-\s*\n\s*", "-", limpo)
    limpo = re.sub(r"\s+", " ", limpo)
    return limpo.strip()


def _parsear_lista_poderes(texto: str) -> list[str]:
    bruto = _limpar_espacos(texto).rstrip(".")
    if not bruto:
        return []
    return [p.strip() for p in bruto.split(",") if p.strip()]


def _extrair_tabela_basico(pdf_path: Path, pag_leitor: int = 97, offset: int = 6) -> dict[str, dict[str, Any]]:
    doc = fitz.open(str(pdf_path))
    page = doc[pag_leitor + offset - 1]
    tabelas = page.find_tables().tables
    doc.close()
    if not tabelas:
        raise RuntimeError(f"Tabela 1-20 não encontrada em {pdf_path.name} p.{pag_leitor}")

    resultado: dict[str, dict[str, Any]] = {}
    for row in tabelas[0].extract()[1:]:
        celulas = [_limpar_espacos(str(c)) for c in row if c is not None and _limpar_espacos(str(c))]
        if not celulas:
            continue

        if len(celulas) >= 3:
            nome, energia, poderes_txt = celulas[0], celulas[1], celulas[2]
        else:
            linha = " ".join(celulas)
            m = re.match(r"^([A-Za-zÀ-ÿ\-]+)\s+(Positiva|Negativa|Qualquer)\s+(.+)$", linha)
            if not m:
                continue
            nome, energia, poderes_txt = m.group(1), m.group(2), m.group(3)

        resultado[nome] = {
            "nome": nome,
            "energia": energia,
            "poderes_base": _parsear_lista_poderes(poderes_txt),
        }
    return resultado


def _extrair_tabela_deuses_arton(pdf_path: Path, pag_leitor: int = 43, offset: int = 2) -> dict[str, list[str]]:
    doc = fitz.open(str(pdf_path))
    page = doc[pag_leitor + offset - 1]
    tabelas = page.find_tables().tables
    doc.close()
    if not tabelas:
        raise RuntimeError(f"Tabela 1-2 não encontrada em {pdf_path.name} p.{pag_leitor}")

    resultado: dict[str, list[str]] = {}
    for row in tabelas[0].extract()[1:]:
        celulas = [_limpar_espacos(str(c)) for c in row if c is not None and _limpar_espacos(str(c))]
        if not celulas:
            continue

        if len(celulas) >= 2:
            nome, poderes_txt = celulas[0], celulas[1]
        else:
            linha = celulas[0]
            nome_match = next((d for d in DEUSES_CONHECIDOS if linha.startswith(d + " ")), None)
            if not nome_match:
                continue
            nome = nome_match
            poderes_txt = linha[len(nome_match) :].strip()

        resultado[nome] = _parsear_lista_poderes(poderes_txt)
    return resultado


def gerar_catalogo_divindades() -> dict[str, Any]:
    basico_pdf = DATA_PDF_DIR / "T20-Basico29092026-v1.3.pdf"
    deuses_pdf = DATA_PDF_DIR / "T20-Deuses-de-Arton-v1-1.pdf"

    base_map = _extrair_tabela_basico(basico_pdf)
    novos_map = _extrair_tabela_deuses_arton(deuses_pdf)

    divindades: list[dict[str, Any]] = []
    for nome in DEUSES_CONHECIDOS:
        info_base = base_map.get(nome, {"nome": nome, "energia": "", "poderes_base": []})
        poderes_base = info_base["poderes_base"]
        poderes_novos = novos_map.get(nome, [])

        todos: list[str] = []
        vistos: set[str] = set()
        for p in poderes_base + poderes_novos:
            chave = p.casefold()
            if chave not in vistos:
                vistos.add(chave)
                todos.append(p)

        divindades.append(
            {
                "nome": nome,
                "energia": info_base["energia"],
                "poderes_concedidos": todos,
                "fontes": {
                    "basico": poderes_base,
                    "deuses_de_arton": poderes_novos,
                },
            }
        )

    catalogo = {
        "versao_schema": "1.0",
        "fontes": [
            "T20-Basico29092026-v1.3.pdf (p. 97, Tabela 1-20: Deuses)",
            "T20-Deuses-de-Arton-v1-1.pdf (p. 43, Tabela 1-2: Novos Poderes Concedidos)",
        ],
        "total_divindades": len(divindades),
        "divindades": divindades,
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(catalogo, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return catalogo


if __name__ == "__main__":
    cat = gerar_catalogo_divindades()
    print(f"Divindades geradas: {cat['total_divindades']}")
    for d in cat["divindades"]:
        print(
            f"  {d['nome']:15s} | {d['energia']:8s} | "
            f"base={len(d['fontes']['basico'])} | deuses={len(d['fontes']['deuses_de_arton'])} | "
            f"total={len(d['poderes_concedidos'])}"
        )
    print(f"Arquivo gerado: {OUT_JSON}")
