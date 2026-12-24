import argparse
import json
import re
import unicodedata
import sys
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent
DEFAULT_BRUTO_DIR = PROJECT_ROOT / "database" / "bruto"
DEFAULT_OUT_DIR = PROJECT_ROOT / "database" / "extraido"
DEFAULT_MANIFEST_PATH = PROJECT_ROOT / "pipeline_manifest.json"

if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from slicing import (
    _anexar_tabelas_por_pagina,
    _encontrar_marcadores,
    _fatiar_titulos_especificos,
    _limpar_simbolo_adaga,
    _mesclar_fragmentos_mesmo_item,
)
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
    "pré-requisitos",
    "pre-requisitos",
    "requisito",
    "requisitos",
    "uso",
    "restrição",
    "restricao",
    "itens",
    "item",
    "poderes",
    "perícias",
    "pericias",
    "especial",
    "custo",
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


def _corrigir_capitulares_texto(texto: str) -> str:
    """Junta letra capitular isolada (ex.: 'C\\n\\nom...' ou 'c omplicações') ao início do parágrafo."""
    out = re.sub(
        r"(^|\n\n)([A-ZÁÉÍÓÚÂÊÔÃÕÇ])\n\n(?=[a-záéíóúâêôãõç])",
        r"\1\2",
        texto,
    )
    # Capitular minúscula separada por espaço (ignora artigos/conjunções válidas: a, e, o, à, é, ó)
    out = re.sub(
        r"(^|\n\n)([bcdfghijklmnpqrstuvwxyzç])\s+([a-záéíóúâêôãõç]{3,})",
        lambda m: f"{m.group(1)}{m.group(2).upper()}{m.group(3)}",
        out,
    )
    return out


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
        texto = _corrigir_capitulares_texto(
            _limpar_simbolo_adaga(str(reg.get("texto_limpo", "")).strip())
        )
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
    bruto = bloco.strip()
    entre_aspas = bool(re.match(r'^[“"][^“”"]{2,55}[”"]$', bruto))
    limpo = bruto.strip("“”\"'")
    if len(limpo) < 2 or len(limpo) > 60:
        return False
    # Títulos entre aspas (ex.: “Devagar, Jovem!”, “No Meu Tempo...”) podem terminar em !, ? ou ...
    if not entre_aspas and limpo.endswith((".", "!", "?", ":", ";")):
        return False
    if any(ch in limpo for ch in ("/", "+")):
        return False
    palavras = limpo.split()
    if not (1 <= len(palavras) <= 6):
        return False
    # Evita frases oracionais com verbos conjugados ou pronomes típicos de corpo de texto,
    # mas permite artigos e preposições comuns em títulos (ex.: "Concluindo um Objetivo", "Anão de Armas Doherimm").
    if re.search(
        r"\b(você|voce|seu|sua|seus|suas|é|são|sao|foi|foram|pode|podem|deve|devem|recebe|sofre|fica|não|nao|quando|se)\b",
        limpo.lower(),
    ):
        return False
    return limpo[0].isupper()


def _descolar_titulo_final(bloco: str) -> tuple[str, str] | None:
    """
    Detecta quando um título curto veio colado no final de um parágrafo encerrado por pontuação
    (ex.: 'Se for o advogado, você recebe +1 ponto de mana. Arquivista').
    """
    m = re.search(
        r"^(.*[.!?][”\"']?)\s+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][^\n.!?]{1,59})$",
        bloco.strip(),
        flags=re.DOTALL,
    )
    if not m:
        return None
    antes = m.group(1).strip()
    candidato = m.group(2).strip()
    if antes and _parece_titulo_curto_valido(candidato):
        return antes, candidato
    return None


def _anexar_paragrafo(destino: list[str], texto_par: str) -> None:
    """
    Adiciona parágrafo à lista, unindo com espaço quando o bloco anterior foi partido
    no meio de uma frase por quebra de página ou coluna.
    """
    if (
        destino
        and texto_par
        and texto_par[0].islower()
        and not destino[-1].endswith((".", "!", "?", ":", ";", "”", '"', ")"))
    ):
        destino[-1] = f"{destino[-1]} {texto_par}"
    else:
        destino.append(texto_par)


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
    inicio_itens: str | None = None,
    categoria_regras: str | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """
    Agrupa títulos de bloco curtos com seus parágrafos e sub-rótulos (ex.: Benefício, Penalidade, Conclusão, Itens).
    Quando separar_regras=True, separa a introdução/regras iniciais (e quadros de destaque) como documentos de regra.
    Opcionalmente usa inicio_itens para marcar explicitamente o primeiro título de item estruturado.
    """
    blocos_brutos = [b.strip() for b in re.split(r"\n\n+", corpo) if b.strip()]
    blocos: list[str] = []
    for b in blocos_brutos:
        separado = _descolar_titulo_final(b)
        if separado is not None:
            blocos.append(separado[0])
            blocos.append(separado[1])
        else:
            blocos.append(b)

    regras_intro: list[str] = []
    grupos: list[dict[str, Any]] = []
    atual: dict[str, Any] | None = None
    pos_acumulada = 0
    inicio_itens_norm = inicio_itens.strip().casefold() if inicio_itens and inicio_itens.strip() else None
    cat_regras = (categoria_regras or categoria).strip()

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
                atual["tem_subrotulo"] = True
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
                "tem_subrotulo": False,
            }
            continue

        texto_par = re.sub(r"\s+", " ", bloco).strip()
        if atual is not None:
            _anexar_paragrafo(atual["partes"], texto_par)
        else:
            _anexar_paragrafo(regras_intro, texto_par)

    if atual is not None:
        grupos.append(atual)

    grupos_itens = grupos
    if separar_regras:
        idx_corte = 0
        if inicio_itens_norm is not None:
            for idx, grp in enumerate(grupos):
                if grp["nome"].strip().casefold() == inicio_itens_norm:
                    idx_corte = idx
                    break
        else:
            for idx, grp in enumerate(grupos):
                if grp["tem_subrotulo"]:
                    idx_corte = idx
                    break

        if idx_corte > 0:
            for grp in grupos[:idx_corte]:
                regras_intro.append(f"## {grp['nome']}")
                regras_intro.extend(grp["partes"])
            grupos_itens = grupos[idx_corte:]

    itens_final: list[dict[str, Any]] = []
    for grp in grupos_itens:
        itens_final.append(
            {
                "nome": grp["nome"],
                "categoria": grp["categoria"],
                "pagina": grp["pagina"],
                "source_sugerido": grp["source_sugerido"],
                "texto_limpo": "\n\n".join(grp["partes"]).strip(),
            }
        )

    destaques_formatados: list[dict[str, Any]] = []
    for dest in destaques:
        pag_d = int(dest.get("pagina", 0))
        destaques_formatados.append(
            {
                "nome": str(dest.get("nome", "Destaque")).strip(),
                "categoria": str(dest.get("categoria", cat_regras if separar_regras else categoria)).strip(),
                "pagina": pag_d,
                "source_sugerido": str(dest.get("source_sugerido", f"{livro}, p{pag_d}")).strip(),
                "texto_limpo": str(dest.get("texto_limpo", "")).strip(),
            }
        )

    regras_final: list[dict[str, Any]] = []
    if separar_regras:
        for dest in destaques_formatados:
            if dest["nome"]:
                regras_intro.append(f"## {dest['nome']}")
            if dest["texto_limpo"]:
                regras_intro.append(dest["texto_limpo"])

        if regras_intro:
            pag_ini = marcadores[0][1] if marcadores else 0
            regras_final.append(
                {
                    "nome": f"{cat_regras} - Regras e Introdução".strip(" -"),
                    "categoria": cat_regras,
                    "pagina": pag_ini,
                    "source_sugerido": f"{livro}, p{pag_ini}",
                    "texto_limpo": "\n\n".join(regras_intro).strip(),
                }
            )
    else:
        itens_final.extend(destaques_formatados)

    return itens_final, regras_final


def _casar_titulo(nome: str, alvo: str) -> tuple[bool, bool]:
    """Retorna (casamento_exato, casamento_parcial) case-insensitive."""
    n_norm = nome.strip().casefold()
    a_norm = alvo.strip().casefold()
    if not a_norm:
        return False, False
    return n_norm == a_norm, a_norm in n_norm


def _indice_titulo(registros: list[dict[str, Any]], alvo: str, inicio: int = 0) -> int | None:
    parcial_idx: int | None = None
    for i in range(inicio, len(registros)):
        exato, parcial = _casar_titulo(str(registros[i].get("nome", "")), alvo)
        if exato:
            return i
        if parcial and parcial_idx is None:
            parcial_idx = i
    return parcial_idx


def filtrar_por_intervalo(
    registros: list[dict[str, Any]],
    primeiro: str | None = None,
    ultimo: str | None = None,
) -> list[dict[str, Any]]:
    """Recorta os registros do intervalo [primeiro..ultimo], se informados."""
    if not registros or (not primeiro and not ultimo):
        return registros

    idx_ini = 0
    if primeiro and primeiro.strip():
        achado_ini = _indice_titulo(registros, primeiro)
        if achado_ini is not None:
            idx_ini = achado_ini

    idx_fim = len(registros) - 1
    if ultimo and ultimo.strip():
        achado_fim = _indice_titulo(registros, ultimo, inicio=idx_ini)
        if achado_fim is not None:
            idx_fim = achado_fim

    return registros[idx_ini : idx_fim + 1]


def filtrar_por_titulos(
    registros: list[dict[str, Any]],
    titulos: list[str],
) -> list[dict[str, Any]]:
    """Seleciona registros cujos nomes correspondem aos títulos solicitados."""
    alvos = [t.strip() for t in titulos if t and t.strip()]
    if not alvos:
        return registros

    selecionados: list[dict[str, Any]] = []
    usados: set[int] = set()
    for alvo in alvos:
        idx = _indice_titulo(registros, alvo)
        if idx is not None and idx not in usados:
            selecionados.append(registros[idx])
            usados.add(idx)
    return selecionados


_RX_CABECALHO_AMEACA = re.compile(
    r"(?m)^(?:ND\s+(?:[0-9/]+|S\+?|-|—|–)\s+)?(?P<nome>(?!Tesouro\b|For\s|Per[íi]cias\b|Equipamento\b)[A-ZÁÉÍÓÚÂÊÔÃÕÇ][^\n]{1,75})\n+"
    r"(?:ND\s+(?P<nd>[0-9/]+|S\+?|-|—|–)\s*\n+)?"
    r"(?P<tipo>(?:Animal|Construto|Esp[íi]rito|Humanoide|Monstro|Morto-?vivo)"
    r"(?:\s*\([^)\n]+\))?\s+"
    r"(?:Min[úu]scul[oa]|Pequen[oa]|M[ée]di[oa]|Grande|Enorme|Colossal))\s+"
    r"(?=Iniciativa\s+[+-–—]?\d+|Defesa\s+\d+|Defesa\s+[—–-])",
)


_CABECALHOS_SECAO_IGNORAR = {
    "elementais da agua", "elementais do ar", "elementais do fogo", "elementais da terra",
    "centauros", "duyshidakk", "elementais", "ermos", "gnolls", "golens",
    "areas de tormenta", "brutos & indomaveis", "capangas & bandoleiros",
    "culto de aharadak", "dragoes",
}


def _norm_titulo_ameaca(txt: str) -> str:
    return unicodedata.normalize("NFKD", txt).encode("ascii", "ignore").decode("ascii").lower().strip()


def segmentar_ameacas(
    registros_brutos: list[dict[str, Any]],
    categoria: str,
    livro: str,
) -> list[dict[str, Any]]:
    """
    Segmenta fichas completas de Ameaças T20 (statblocks com Tipo/Tamanho, Iniciativa,
    Defesa, Pontos de Vida, Atributos e Tesouro/ND) preservando destaques de página inteira,
    evitando cabeçalhos de seção / duplicatas e limpando glifos órfãos ` e `.
    """
    partes: list[tuple[int, str]] = []
    for reg in registros_brutos:
        pag = int(reg.get("pagina") or 0)
        txt = str(reg.get("texto_limpo") or reg.get("texto") or "").strip()
        if txt:
            partes.append((pag, txt))
        for dst in reg.get("destaques") or []:
            if isinstance(dst, dict):
                dnome = str(dst.get("nome") or "").strip()
                dtxt = str(dst.get("texto_limpo") or dst.get("texto") or "").strip()
                if dtxt and ("Pontos de Vida" in dtxt or "Iniciativa" in dtxt):
                    # Separa eventual "ND X" colado no fim do título do destaque
                    m_nd_fim = re.match(r"^(?P<n>.+?)\s+(ND\s+(?:[0-9/]+|S\+?|-|—|–))$", dnome)
                    if m_nd_fim:
                        cab = f"{m_nd_fim.group('n').strip()}\n\n{m_nd_fim.group(2).strip()}"
                    else:
                        cab = dnome
                    partes.append((pag, f"{cab}\n\n{dtxt}" if cab else dtxt))
            else:
                dtxt = str(dst).strip()
                if dtxt and ("Pontos de Vida" in dtxt or "Iniciativa" in dtxt):
                    partes.append((pag, dtxt))

    blocos_saida: list[dict[str, Any]] = []
    vistos: set[str] = set()

    texto_total = ""
    offsets: list[tuple[int, int]] = []
    for pag, txt in partes:
        offsets.append((len(texto_total), pag))
        texto_total += txt + "\n\n"

    def _pag_de_pos(pos: int) -> int:
        pag_atual = offsets[0][1] if offsets else 0
        for off, p in offsets:
            if off <= pos:
                pag_atual = p
            else:
                break
        return pag_atual

    matches = list(_RX_CABECALHO_AMEACA.finditer(texto_total))
    for i, m in enumerate(matches):
        ini = m.start()
        fim = matches[i + 1].start() if i + 1 < len(matches) else len(texto_total)
        trecho = texto_total[ini:fim].strip()
        m_tes = re.search(r"(?m)Tesouro\s+[^\n]+(?:\n+ND\s+[^\n]+)?", trecho)
        if m_tes:
            trecho = trecho[: m_tes.end()].strip()

        nome = re.sub(r"\s+", " ", m.group("nome")).strip(" \t.:—-")
        # Se há 2 títulos curtos empilhados antes do statblock (vazamento de 2 colunas: ex. "Golem de Barro\n\nGolem de Bronze"),
        # verifica qual dos dois nomes aparece citado no corpo do próprio statblock.
        antes_linhas = [
            ln.strip(" \t.:—-")
            for ln in texto_total[max(0, ini - 120):ini].strip().splitlines()
            if ln.strip() and len(ln.strip()) <= 50 and not ln.strip().endswith(".") and not ln.strip().startswith(("ND ", "Tesouro ", "For ", "Perícias "))
        ]
        if antes_linhas:
            cand_acima = re.sub(r"\s+", " ", antes_linhas[-1]).strip()
            pal_ac = cand_acima.split()
            if len(pal_ac) >= 2 and len(pal_ac) % 2 == 0 and pal_ac[: len(pal_ac) // 2] == pal_ac[len(pal_ac) // 2 :]:
                cand_acima = " ".join(pal_ac[: len(pal_ac) // 2])
            corpo_norm = _norm_titulo_ameaca(trecho[len(m.group(0)) : len(m.group(0)) + 900])
            n_atual = _norm_titulo_ameaca(nome)
            n_acima = _norm_titulo_ameaca(cand_acima)
            if n_atual in _CABECALHOS_SECAO_IGNORAR:
                nome = cand_acima
            elif n_acima and n_acima not in _CABECALHOS_SECAO_IGNORAR and n_acima in corpo_norm and n_atual not in corpo_norm:
                nome = cand_acima

        # Limpa duplicação de legenda de arte ("Serpentaar Serpentaar" -> "Serpentaar")
        palavras = nome.split()
        if len(palavras) >= 2 and len(palavras) % 2 == 0 and palavras[: len(palavras) // 2] == palavras[len(palavras) // 2 :]:
            nome = " ".join(palavras[: len(palavras) // 2])

        # Corrige letras maiúsculas anômalas de fonte do PDF (ex.: "Kaijin BRUTO" -> "Kaijin Bruto", "Kappa BrigãO" -> "Kappa Brigão", "Kobold-MÃE" -> "Kobold-Mãe")
        def _fix_caps_palavra(w: str) -> str:
            if w in {"I", "II", "III", "IV", "V", "VI", "ND", "PM", "PV", "CD", "RD"}:
                return w
            if "-" in w:
                return "-".join(_fix_caps_palavra(p) for p in w.split("-"))
            if len(w) >= 3 and (w.isupper() or (w[0].isupper() and w[-1].isupper() and any(c.islower() for c in w))):
                return w[0].upper() + w[1:].lower()
            return w

        nome = " ".join(_fix_caps_palavra(w) for w in nome.split())

        pag = _pag_de_pos(ini)
        chave = _norm_titulo_ameaca(nome)
        if not nome or chave in vistos or chave in _CABECALHOS_SECAO_IGNORAR:
            continue
        vistos.add(chave)

        trecho_limpo = re.sub(r"\.\s+e\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])", ".\n", trecho)
        trecho_limpo = re.sub(r"\s+e\s*$", "", trecho_limpo, flags=re.MULTILINE).strip()

        # Se este statblock não tem ND mas o início do próximo match carregou "ND <X> <OutroNome>",
        # esse ND pertence a esta ficha (vazamento de selo ND à direita no PDF em 2 colunas).
        if not re.search(r"(?m)^ND\s+([0-9/]+|S\+?)\b", trecho_limpo) and i + 1 < len(matches):
            prox_ini = texto_total[matches[i + 1].start() : matches[i + 1].start() + 30]
            m_nd_prox = re.match(r"^ND\s+([0-9/]+|S\+?)\s+", prox_ini)
            if m_nd_prox:
                trecho_limpo = f"{trecho_limpo}\nND {m_nd_prox.group(1)}"

        blocos_saida.append(
            {
                "nome": nome,
                "categoria": categoria,
                "pagina": pag,
                "source_sugerido": f"{livro}, p. {pag}" if pag else livro,
                "texto_limpo": trecho_limpo,
                "tabelas": [],
            }
        )

    return blocos_saida


def _distribuir_tabelas(
    segmentados: list[dict[str, Any]],
    regras_segmentadas: list[dict[str, Any]],
    tabelas: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Anexa tabelas estruturadas por página aos itens segmentados (ou regras, se a página for exclusiva de regra)."""
    if not tabelas:
        return segmentados, regras_segmentadas

    if not segmentados and regras_segmentadas:
        return segmentados, _anexar_tabelas_por_pagina(regras_segmentadas, tabelas)

    if not regras_segmentadas:
        return _anexar_tabelas_por_pagina(segmentados, tabelas), regras_segmentadas

    pags_itens = {r.get("pagina") for r in segmentados if r.get("pagina") is not None}
    pags_regras = {r.get("pagina") for r in regras_segmentadas if r.get("pagina") is not None}

    tabs_itens: list[dict[str, Any]] = []
    tabs_regras: list[dict[str, Any]] = []
    for tab in tabelas:
        pag = tab.get("pagina")
        if pag not in pags_itens and pag in pags_regras:
            tabs_regras.append(tab)
        else:
            tabs_itens.append(tab)

    if tabs_itens:
        segmentados = _anexar_tabelas_por_pagina(segmentados, tabs_itens)
    if tabs_regras:
        regras_segmentadas = _anexar_tabelas_por_pagina(regras_segmentadas, tabs_regras)

    return segmentados, regras_segmentadas


def _carregar_secao_manifesto(secao_id: str, manifest_path: Path = DEFAULT_MANIFEST_PATH) -> tuple[str, dict[str, Any]]:
    if not manifest_path.exists():
        raise FileNotFoundError(f"Manifesto não encontrado em: {manifest_path}")
    dados = json.loads(manifest_path.read_text(encoding="utf-8"))
    livro_padrao = str(dados.get("livro_padrao", "Herois de Arton")).strip() or "Herois de Arton"
    for sec in dados.get("secoes", []):
        if str(sec.get("id", "")).strip() == secao_id.strip():
            return livro_padrao, sec
    raise ValueError(f"Seção '{secao_id}' não encontrada em {manifest_path}.")


def _atualizar_status_manifesto(manifest_path: Path, secao_id: str, etapa: str, valor: str) -> None:
    if not manifest_path.exists():
        return
    dados = json.loads(manifest_path.read_text(encoding="utf-8"))
    for sec in dados.get("secoes", []):
        if str(sec.get("id", "")).strip() == secao_id.strip():
            sec.setdefault("status", {})[etapa] = valor
            manifest_path.write_text(json.dumps(dados, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(f"Manifesto atualizado: [{secao_id}] status.{etapa} = '{valor}'")
            return


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Etapa 2: Segmenta/agrupa um arquivo .jsonl de database/bruto/ sem reabrir o PDF"
    )
    parser.add_argument("--bruto", type=Path, default=None, help="Caminho para o arquivo .jsonl em database/bruto/")
    parser.add_argument("--secao", type=str, default=None, help="ID de seção em pipeline_manifest.json (alternativa a --bruto/--modo)")
    parser.add_argument("--manifesto", type=Path, default=DEFAULT_MANIFEST_PATH, help="Caminho para pipeline_manifest.json")
    parser.add_argument("--out", type=Path, default=None, help="Caminho explícito opcional do .jsonl segmentado")
    parser.add_argument(
        "--modo",
        type=str,
        choices=["itens", "titulos", "blocos", "ameacas"],
        default=None,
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
    parser.add_argument(
        "--inicio-itens",
        type=str,
        default=None,
        help="No modo 'blocos' com --separar-regras, título do primeiro item estruturado (tudo antes vai para regras)",
    )
    parser.add_argument("--primeiro", type=str, default=None, help="Primeiro título do intervalo a manter na saída")
    parser.add_argument("--ultimo", type=str, default=None, help="Último título do intervalo a manter na saída")
    parser.add_argument(
        "--titulos",
        type=str,
        nargs="*",
        default=[],
        help="Lista opcional de títulos específicos a extrair do bruto",
    )
    parser.add_argument("--categoria", type=str, default=None, help="Sobrescreve a categoria no arquivo de saída")
    parser.add_argument("--livro", type=str, default="Herois de Arton", help="Nome do livro para source_sugerido")
    args = parser.parse_args()

    if args.secao:
        livro_man, sec = _carregar_secao_manifesto(args.secao, args.manifesto)
        ext_cfg = sec.get("extracao", {})
        seg_cfg = sec.get("segmentacao", {})
        if args.bruto is None and ext_cfg.get("bruto"):
            args.bruto = PROJECT_ROOT / ext_cfg["bruto"]
        if args.modo is None and seg_cfg.get("modo"):
            args.modo = str(seg_cfg["modo"])
        if not args.separar_regras and seg_cfg.get("separar_regras"):
            args.separar_regras = True
        if args.inicio_itens is None and seg_cfg.get("inicio_itens"):
            args.inicio_itens = str(seg_cfg["inicio_itens"])
        if args.categoria is None and seg_cfg.get("categoria_itens"):
            args.categoria = str(seg_cfg["categoria_itens"])
        if args.out is None and seg_cfg.get("saida_itens"):
            args.out = PROJECT_ROOT / seg_cfg["saida_itens"]
        if args.saida_regras is None and seg_cfg.get("saida_regras"):
            args.saida_regras = PROJECT_ROOT / seg_cfg["saida_regras"]
        if args.livro == "Herois de Arton":
            args.livro = livro_man

    if args.bruto is None or args.modo is None:
        parser.error("Informe --secao <id> OU os argumentos --bruto <arquivo> e --modo <itens|titulos|blocos>.")

    if not args.bruto.exists():
        print(f"Arquivo bruto não encontrado em: {args.bruto}")
        return

    registros_brutos = carregar_bruto(args.bruto)
    if not registros_brutos:
        print("Nenhum registro encontrado no arquivo bruto.")
        return

    categoria_bruto = str(registros_brutos[0].get("categoria", "")).strip()
    categoria = (
        args.categoria.strip()
        if args.categoria is not None and args.categoria.strip()
        else categoria_bruto
    )

    corpo, marcadores, destaques, tabelas = _unir_paginas_brutas(registros_brutos)
    regras_segmentadas: list[dict[str, Any]] = []

    if args.titulos and args.modo in ("itens", "titulos"):
        segmentados = _fatiar_titulos_especificos(
            corpo=corpo,
            marcadores_pagina=marcadores,
            destaques=destaques,
            titulos_alvo=args.titulos,
            categoria=categoria,
            livro=args.livro,
            modo_titulos=(args.modo == "titulos"),
        )
    elif args.modo == "itens":
        segmentados = segmentar_itens(corpo, marcadores, categoria, args.livro)
    elif args.modo == "titulos":
        segmentados = segmentar_titulos(corpo, marcadores, categoria, args.livro)
    elif args.modo == "ameacas":
        segmentados = segmentar_ameacas(registros_brutos, categoria, args.livro)
        if args.titulos:
            segmentados = filtrar_por_titulos(segmentados, args.titulos)
    else:
        segmentados, regras_segmentadas = segmentar_blocos(
            corpo=corpo,
            marcadores=marcadores,
            destaques=destaques,
            categoria=categoria,
            livro=args.livro,
            separar_regras=args.separar_regras,
            inicio_itens=args.inicio_itens,
            categoria_regras=categoria_bruto or categoria,
        )
        if args.titulos:
            segmentados = filtrar_por_titulos(segmentados, args.titulos)

    if args.primeiro or args.ultimo:
        segmentados = filtrar_por_intervalo(segmentados, args.primeiro, args.ultimo)

    segmentados, regras_segmentadas = _distribuir_tabelas(segmentados, regras_segmentadas, tabelas)

    out_path = resolver_saida_segmentado(args.out, args.bruto, categoria)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with out_path.open("w", encoding="utf-8") as f:
        for reg in segmentados:
            f.write(json.dumps(reg, ensure_ascii=False) + "\n")

    total_tabelas_anexadas = sum(len(r.get("tabelas", [])) for r in segmentados) + sum(
        len(r.get("tabelas", [])) for r in regras_segmentadas
    )
    print(f"Modo aplicado: {args.modo}")
    print(f"Registros segmentados: {len(segmentados)}")
    if total_tabelas_anexadas:
        print(f"Tabelas anexadas: {total_tabelas_anexadas}")
    print(f"Arquivo gerado: {out_path}")

    if args.separar_regras and regras_segmentadas:
        regras_path = resolver_saida_regras(args.saida_regras, args.bruto, categoria)
        regras_path.parent.mkdir(parents=True, exist_ok=True)
        with regras_path.open("w", encoding="utf-8") as f:
            for reg in regras_segmentadas:
                f.write(json.dumps(reg, ensure_ascii=False) + "\n")
        print(f"Arquivo de regras gerado: {regras_path}")

    if args.secao:
        _atualizar_status_manifesto(args.manifesto, args.secao, "segmentacao", "concluido")


if __name__ == "__main__":
    main()