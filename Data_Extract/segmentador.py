import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent
DEFAULT_BRUTO_DIR = PROJECT_ROOT / "database" / "bruto"
DEFAULT_OUT_DIR = PROJECT_ROOT / "database"

if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from slicing import _encontrar_marcadores, _limpar_simbolo_adaga, _mesclar_fragmentos_mesmo_item
from text_cleaning import REGEX_ENTRADA_PONTO, eh_titulo_secao_valido, sanitizar_categoria_arquivo

SUBROTULOS_PADRAO = {
    "benefício",
    "beneficio",
    "penalidade",
    "conclusão",
    "conclusao",
    "efeito",
    "pré-requisito",
    "pre-requisito",
    "uso",
    "restrição",
    "restricao",
}


def carregar_bruto(caminho: Path) -> list[dict[str, Any]]:
    registros: list[dict[str, Any]] = []
    with caminho.open("r", encoding="utf-8") as f:
        for linha in f:
            linha = linha.strip()
            if linha:
                registros.append(json.loads(linha))
    return registros


def _slug_base_bruto(bruto_path: Path, categoria: str) -> str:
    nome_base = bruto_path.stem
    if nome_base.startswith("bruto_"):
        nome_base = nome_base[len("bruto_") :]
    slug = sanitizar_categoria_arquivo(nome_base) or sanitizar_categoria_arquivo(categoria)
    return slug or "segmentado"


def resolver_saida_segmentado(out_arg: Path | None, bruto_path: Path, categoria: str) -> Path:
    if out_arg is not None:
        return out_arg
    slug = _slug_base_bruto(bruto_path, categoria)
    return DEFAULT_OUT_DIR / f"extraido_{slug}.jsonl"


def resolver_saida_regras(regras_arg: Path | None, bruto_path: Path, categoria: str) -> Path:
    if regras_arg is not None:
        return regras_arg
    slug = _slug_base_bruto(bruto_path, categoria)
    return DEFAULT_OUT_DIR / f"extraido_{slug}_regras.jsonl"


def _unir_paginas_brutas(
    registros_brutos: list[dict[str, Any]],
) -> tuple[str, list[tuple[int, int]], list[dict[str, Any]], list[dict[str, Any]]]:
    partes: list[str] = []
    marcadores: list[tuple[int, int]] = []
    destaques_coletados: list[dict[str, Any]] = []
    tabelas_coletadas: list[dict[str, Any]] = []
    cursor = 0

    for reg in registros_brutos:
        pag = int(reg.get("pagina", 0))
        marcadores.append((cursor, pag))
        texto = _limpar_simbolo_adaga(str(reg.get("texto_limpo", "")).strip())
        if texto:
            partes.append(texto)
            cursor += len(texto) + 2

        for dest in reg.get("destaques", []) or []:
            if isinstance(dest, dict):
                dest_copia = dict(dest)
                dest_copia.setdefault("pagina", pag)
                destaques_coletados.append(dest_copia)

        for tab in reg.get("tabelas", []) or []:
            if isinstance(tab, dict):
                tab_copia = dict(tab)
                tab_copia.setdefault("pagina", pag)
                tabelas_coletadas.append(tab_copia)

    return "\n\n".join(partes), marcadores, destaques_coletados, tabelas_coletadas


def _pagina_na_posicao(marcadores: list[tuple[int, int]], pos: int) -> int:
    if not marcadores:
        return 0
    pag_ref = marcadores[0][1]
    for pos_mar, num_pag in marcadores:
        if pos_mar <= pos:
            pag_ref = num_pag
        else:
            break
    return pag_ref


def _parece_titulo_curto_valido(bloco: str) -> bool:
    limpo = bloco.strip().strip("“”\"'")
    if not limpo or len(limpo) > 55:
        return False
    if limpo.endswith((".", "!", "?", ":", ";")):
        return False
    palavras = limpo.split()
    if not (1 <= len(palavras) <= 5):
        return False
    # Evita frases oracionais com verbos conjugados típicos de corpo de texto
    if re.search(
        r"\b(você|voce|seu|sua|seus|suas|é|são|sao|foi|foram|pode|podem|deve|devem|recebe|sofre|fica|não|nao|quando|se|para|com|por|em|no|na|nos|nas|ao|aos|os|as|um|uma)\b",
        limpo.lower(),
    ):
        return False
    return limpo[0].isupper()


def segmentar_itens(
    corpo: str,
    marcadores: list[tuple[int, int]],
    categoria: str,
    livro: str,
) -> list[dict[str, Any]]:
    matches = list(REGEX_ENTRADA_PONTO.finditer(corpo))
    if not matches:
        return []

    itens: list[dict[str, Any]] = []
    for i, m in enumerate(matches):
        nome = m.group(1).strip()
        if not eh_titulo_secao_valido(nome):
            continue
        inicio_txt = m.end()
        fim_txt = matches[i + 1].start() if i + 1 < len(matches) else len(corpo)
        texto_item = re.sub(r"\s+", " ", corpo[inicio_txt:fim_txt]).strip()
        pag_ref = _pagina_na_posicao(marcadores, m.start())
        itens.append(
            {
                "nome": nome,
                "categoria": categoria,
                "pagina": pag_ref,
                "source_sugerido": f"{livro}, p{pag_ref}",
                "texto_limpo": texto_item,
            }
        )
    return _mesclar_fragmentos_mesmo_item(itens)


def segmentar_titulos(
    corpo: str,
    marcadores: list[tuple[int, int]],
    categoria: str,
    livro: str,
) -> list[dict[str, Any]]:
    marcadores_tit = _encontrar_marcadores(corpo, modo_titulos=True)
    if not marcadores_tit:
        return []

    itens: list[dict[str, Any]] = []
    for i, (pos_ini, pos_fim, nome) in enumerate(marcadores_tit):
        nome_limpo = nome.strip()
        if not eh_titulo_secao_valido(nome_limpo.rstrip(".…")):
            continue
        fim_txt = marcadores_tit[i + 1][0] if i + 1 < len(marcadores_tit) else len(corpo)
        texto_item = corpo[pos_fim:fim_txt].strip()
        pag_ref = _pagina_na_posicao(marcadores, pos_ini)
        itens.append(
            {
                "nome": nome_limpo,
                "categoria": categoria,
                "pagina": pag_ref,
                "source_sugerido": f"{livro}, p{pag_ref}",
                "texto_limpo": texto_item,
            }
        )
    return itens


def segmentar_blocos(
    corpo: str,
    marcadores: list[tuple[int, int]],
    destaques: list[dict[str, Any]],
    categoria: str,
    livro: str,
    separar_regras: bool = False,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """
    Agrupa títulos de bloco curtos com seus parágrafos e sub-rótulos (ex.: Benefício, Penalidade, Conclusão).
    Opcionalmente separa a introdução/regras iniciais como documento de regra (JournalEntry).
    """
    blocos = [b.strip() for b in re.split(r"\n\n+", corpo) if b.strip()]
    regras_intro: list[str] = []
    grupos: list[dict[str, Any]] = []
    atual: dict[str, Any] | None = None
    pos_acumulada = 0

    for bloco in blocos:
        pos_bloco = corpo.find(bloco, pos_acumulada)
        if pos_bloco == -1:
            pos_bloco = pos_acumulada
        pos_acumulada = pos_bloco + len(bloco)
        pag_ref = _pagina_na_posicao(marcadores, pos_bloco)

        m_sub = re.match(
            r"^([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç\-]+)\.\s*(.+)$",
            bloco,
            flags=re.DOTALL,
        )
        if m_sub and m_sub.group(1).strip().lower() in SUBROTULOS_PADRAO:
            rotulo = m_sub.group(1).strip()
            conteudo_sub = re.sub(r"\s+", " ", m_sub.group(2)).strip()
            if atual is not None:
                atual["partes"].append(f"{rotulo}: {conteudo_sub}")
            else:
                regras_intro.append(f"{rotulo}: {conteudo_sub}")
            continue

        if _parece_titulo_curto_valido(bloco):
            if atual is not None:
                grupos.append(atual)
            atual = {
                "nome": bloco.strip(),
                "categoria": categoria,
                "pagina": pag_ref,
                "source_sugerido": f"{livro}, p{pag_ref}",
                "partes": [],
            }
            continue

        texto_par = re.sub(r"\s+", " ", bloco).strip()
        if atual is not None:
            atual["partes"].append(texto_par)
        else:
            regras_intro.append(texto_par)

    if atual is not None:
        grupos.append(atual)

    itens_final: list[dict[str, Any]] = []
    for grp in grupos:
        itens_final.append(
            {
                "nome": grp["nome"],
                "categoria": grp["categoria"],
                "pagina": grp["pagina"],
                "source_sugerido": grp["source_sugerido"],
                "texto_limpo": "\n\n".join(grp["partes"]).strip(),
            }
        )

    for dest in destaques:
        pag_d = int(dest.get("pagina", 0))
        itens_final.append(
            {
                "nome": str(dest.get("nome", "Destaque")).strip(),
                "categoria": str(dest.get("categoria", categoria)).strip(),
                "pagina": pag_d,
                "source_sugerido": str(dest.get("source_sugerido", f"{livro}, p{pag_d}")).strip(),
                "texto_limpo": str(dest.get("texto_limpo", "")).strip(),
            }
        )

    regras_final: list[dict[str, Any]] = []
    if separar_regras and regras_intro:
        pag_ini = marcadores[0][1] if marcadores else 0
        regras_final.append(
            {
                "nome": f"{categoria} - Regras e Introdução".strip(" -"),
                "categoria": categoria,
                "pagina": pag_ini,
                "source_sugerido": f"{livro}, p{pag_ini}",
                "texto_limpo": "\n\n".join(regras_intro).strip(),
            }
        )

    return itens_final, regras_final


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Etapa 2: Segmenta/agrupa um arquivo .jsonl de database/bruto/ sem reabrir o PDF"
    )
    parser.add_argument("--bruto", type=Path, required=True, help="Caminho para o arquivo .jsonl em database/bruto/")
    parser.add_argument("--out", type=Path, default=None, help="Caminho explícito opcional do .jsonl segmentado")
    parser.add_argument(
        "--modo",
        type=str,
        choices=["itens", "titulos", "blocos"],
        required=True,
        help="Estratégia genérica de segmentação aplicada ao bruto",
    )
    parser.add_argument(
        "--separar-regras",
        action="store_true",
        help="No modo 'blocos', separa a introdução/regras iniciais em um arquivo *_regras.jsonl",
    )
    parser.add_argument(
        "--saida-regras",
        type=Path,
        default=None,
        help="Caminho explícito opcional do .jsonl de regras/introdução",
    )
    parser.add_argument("--categoria", type=str, default=None, help="Sobrescreve a categoria no arquivo de saída")
    parser.add_argument("--livro", type=str, default="Herois de Arton", help="Nome do livro para source_sugerido")
    args = parser.parse_args()

    if not args.bruto.exists():
        print(f"Arquivo bruto não encontrado em: {args.bruto}")
        return

    registros_brutos = carregar_bruto(args.bruto)
    if not registros_brutos:
        print("Nenhum registro encontrado no arquivo bruto.")
        return

    categoria = (
        args.categoria.strip()
        if args.categoria is not None and args.categoria.strip()
        else str(registros_brutos[0].get("categoria", "")).strip()
    )

    corpo, marcadores, destaques, _tabelas = _unir_paginas_brutas(registros_brutos)
    regras_segmentadas: list[dict[str, Any]] = []

    if args.modo == "itens":
        segmentados = segmentar_itens(corpo, marcadores, categoria, args.livro)
    elif args.modo == "titulos":
        segmentados = segmentar_titulos(corpo, marcadores, categoria, args.livro)
    else:
        segmentados, regras_segmentadas = segmentar_blocos(
            corpo=corpo,
            marcadores=marcadores,
            destaques=destaques,
            categoria=categoria,
            livro=args.livro,
            separar_regras=args.separar_regras,
        )

    out_path = resolver_saida_segmentado(args.out, args.bruto, categoria)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8") as f:
        for reg in segmentados:
            f.write(json.dumps(reg, ensure_ascii=False) + "\n")

    print(f"Modo aplicado: {args.modo}")
    print(f"Registros segmentados: {len(segmentados)}")
    print(f"Arquivo gerado: {out_path}")

    if args.separar_regras and regras_segmentadas:
        regras_path = resolver_saida_regras(args.saida_regras, args.bruto, categoria)
        regras_path.parent.mkdir(parents=True, exist_ok=True)
        with regras_path.open("w", encoding="utf-8") as f:
            for reg in regras_segmentadas:
                f.write(json.dumps(reg, ensure_ascii=False) + "\n")
        print(f"Arquivo de regras gerado: {regras_path}")


if __name__ == "__main__":
    main()