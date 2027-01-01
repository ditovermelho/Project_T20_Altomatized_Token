"""
Segmentador especializado de fichas de Ameaças (statblocks T20).

Módulo extraído de `Data_Extract/segmentador.py`.
"""

from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path
from typing import Any

_ND_TOKEN = r"(?:[0-9/]+\*?|[Ss]\+?\*?|-|—|–)"
_RX_ND_LINHA = re.compile(r"^ND\s+", re.IGNORECASE)
_PREP_TITULO = {
    "a", "as", "o", "os", "e", "de", "da", "do", "das", "dos",
    "em", "na", "no", "nas", "nos", "com", "sem", "por", "para",
}

_RX_CABECALHO_AMEACA = re.compile(
    rf"(?m)^(?:ND\s+{_ND_TOKEN}\s+)?"
    r"(?P<nome>(?!Tesouro\b|For\s|Per[íi]cias\b|Equipamento\b|e\s*$)"
    r"(?:[A-ZÁÉÍÓÚÂÊÔÃÕÇ][^\n]{1,75}|[a-záéíóúâêôãõç][^\n.!?]{1,50}(?=\n+ND\s+)))\n+"
    rf"(?:ND\s+(?P<nd>{_ND_TOKEN})\s*\n+)?"
    r"(?P<tipo>(?:Animal|Construto|Esp[íi]rito|Humanoide|Monstro|Morto-?vivo)"
    r"(?:\s*\([^)\n]+\))?\s+"
    r"(?:Min[úu]scul[oa]|Pequen[oa]|M[ée]di[oa]|Grande|Enorme|Colossal)"
    r"(?:\s*\([^)\n]+\))?)\s+"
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


def _recuar_titulo_antes_nd(
    texto_total: str,
    ini: int,
    pag_atual: int,
    pag_fn: Any,
    stopwords: set[str],
) -> str:
    """Recua na mesma página antes de um `ND ...` para recuperar o título real da ameaça."""
    janela_ini = max(0, ini - 600)
    cursor = ini
    for ln in reversed(texto_total[janela_ini:ini].splitlines()):
        cursor -= len(ln) + 1
        if pag_atual and pag_fn(max(0, cursor)) != pag_atual:
            break
        cand = re.sub(r"\s+", " ", ln).strip(" \t.,;:—–-")
        if not cand or len(cand) < 2 or len(cand) > 75:
            continue
        if _RX_ND_LINHA.match(cand):
            continue
        if ln.strip().endswith((".", "!", "?")):
            continue
        if cand.startswith(("Tesouro ", "For ", "Perícias ", "Equipamento ")):
            continue
        norm = _norm_titulo_ameaca(cand)
        if norm in stopwords or norm in _CABECALHOS_SECAO_IGNORAR:
            continue
        return cand
    return ""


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
                    m_nd_fim = re.match(rf"^(?P<n>.+?)\s+(ND\s+{_ND_TOKEN})$", dnome)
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
        # Preserva descrições de Tesouro multi-linha (incluindo parênteses com CD/valor T$) até o ponto final completo
        m_tes_ini = re.search(r"(?m)\bTesouro\s+", trecho)
        if m_tes_ini:
            pos_t = m_tes_ini.end()
            prof_par = 0
            fim_tes = len(trecho)
            for idx_c in range(pos_t, min(len(trecho), pos_t + 450)):
                ch = trecho[idx_c]
                if ch == "(":
                    prof_par += 1
                elif ch == ")" and prof_par > 0:
                    prof_par -= 1
                elif ch == "." and prof_par == 0:
                    resto = trecho[idx_c + 1 : idx_c + 30].lstrip()
                    if not resto.startswith("("):
                        fim_tes = idx_c + 1
                        break
            m_nd_pos = re.match(r"(?:\s*\n+[^\n]{0,80})?\s*\n+ND\s+([0-9/]+\*?|[Ss]\+?\*?)(?=\s|$)", trecho[fim_tes:])
            if m_nd_pos:
                trecho = trecho[:fim_tes].strip() + f"\nND {m_nd_pos.group(1)}"
            else:
                trecho = trecho[:fim_tes].strip()

        nome = re.sub(r"\s+", " ", m.group("nome")).strip(" \t.,;:—–-")
        m_nd_nome = re.search(r"\s+(ND\s+(?:[0-9/]+\*?|[Ss]\+?\*?))$", nome)
        if m_nd_nome:
            nome = nome[: m_nd_nome.start()].strip(" \t.,;:—–-")
            if not re.search(r"(?m)^ND\s+", trecho):
                trecho = f"{nome}\n\n{m_nd_nome.group(1)}\n\n" + trecho[len(m.group("nome")) :].lstrip()

        # Captura um trecho puramente visual do lore imediatamente anterior ao statblock (sem regras, tesouro, parceiro ou marcas)
        lore_antes = texto_total[max(0, ini - 650) : ini].strip()
        m_ult_tes = list(re.finditer(r"\bTesouro\s+[^\n]+", lore_antes))
        if m_ult_tes:
            lore_antes = lore_antes[m_ult_tes[-1].end() :].strip()
        lore_limpo = re.sub(r"\s+", " ", lore_antes).strip()
        rx_mecanico_ou_marca = re.compile(
            r"\b(?:iniciante|veterano|mestre|tesouro|parceiro|familiar|montaria|tormenta\s*20?|arton|"
            r"pv|pm|nd|cd\s+\d+|rd\s+\d+|dano|rodada|alcance|b[ôo]nus|teste\s+de|per[íi]cia|a[çc][ãa]o|extrair|t\$|"
            r"pode\s+usar|adestramento|persuas[ãa]o|atitude|habilidade)\b",
            re.IGNORECASE,
        )
        rx_habilidade_inline = re.compile(
            r"^[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç'’\-]+(?:\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç'’\-]+){1,3}\s+(?:O|A|Os|As|Quando|Sempre|Se|Enquanto|Cada)\b"
        )
        rx_legenda_dup = re.compile(
            r"\b([A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç]{3,})\s+\1\b|"
            r"\b([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç'’\-]{2,}(?:\s+[A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'’\-]{2,}){1,3})\s+\2\b",
            re.IGNORECASE,
        )
        frases_lore = [
            fr.strip()
            for fr in re.split(r"(?<=[.!?])\s+", lore_limpo)
            if 30 <= len(fr.strip()) <= 200
            and fr.strip()[0].isupper()
            and not rx_mecanico_ou_marca.search(fr)
            and not rx_habilidade_inline.search(fr.strip())
            and not rx_legenda_dup.search(fr.strip())
            and not re.match(r"^(?:For|Des|Con|Per[íi]cias|Equipamento|Iniciativa|Defesa|Pontos|Deslocamento|Corpo|À Distância)\b", fr.strip())
        ]
        desc_visual_sug = frases_lore[0][:180].strip() if frases_lore else ""

        _STOPWORDS_TITULO = {
            "que", "para", "com", "por", "uma", "como", "mais", "mas", "entre", "sobre",
            "quando", "onde", "pelo", "pela", "dos", "das", "nos", "nas", "aos", "seu", "sua",
        }
        if _RX_ND_LINHA.match(nome):
            nome = _recuar_titulo_antes_nd(texto_total, ini, _pag_de_pos(ini), _pag_de_pos, _STOPWORDS_TITULO)
            if not nome or _RX_ND_LINHA.match(nome):
                continue

        antes_linhas = [
            ln.strip(" \t.,;:—–-")
            for ln in texto_total[max(0, ini - 120):ini].strip().splitlines()
            if ln.strip()
            and ln.strip()[0].isupper()
            and 3 <= len(ln.strip()) <= 50
            and not ln.strip().endswith(".")
            and not ln.strip().startswith(("ND ", "Tesouro ", "For ", "Perícias "))
        ]
        if antes_linhas:
            cand_acima = re.sub(r"\s+", " ", antes_linhas[-1]).strip()
            pal_ac = cand_acima.split()
            if len(pal_ac) >= 2 and len(pal_ac) % 2 == 0 and pal_ac[: len(pal_ac) // 2] == pal_ac[len(pal_ac) // 2 :]:
                cand_acima = " ".join(pal_ac[: len(pal_ac) // 2])
            corpo_deshif = re.sub(r"([A-Za-zÀ-ÿ])-\s+([a-zà-ÿ])", r"\1\2", trecho[len(m.group(0)) : len(m.group(0)) + 900])
            corpo_norm = _norm_titulo_ameaca(corpo_deshif)
            n_atual = _norm_titulo_ameaca(nome)
            n_acima = _norm_titulo_ameaca(cand_acima)
            if n_atual in _CABECALHOS_SECAO_IGNORAR and n_acima not in _STOPWORDS_TITULO:
                nome = cand_acima
            elif (
                len(n_acima) >= 4
                and n_acima not in _STOPWORDS_TITULO
                and n_acima not in _CABECALHOS_SECAO_IGNORAR
                and re.search(rf"\b{re.escape(n_acima)}\b", corpo_norm)
                and not re.search(rf"\b{re.escape(n_atual)}\b", corpo_norm)
            ):
                nome = cand_acima

        palavras = nome.split()
        if len(palavras) >= 2 and len(palavras) % 2 == 0 and palavras[: len(palavras) // 2] == palavras[len(palavras) // 2 :]:
            nome = " ".join(palavras[: len(palavras) // 2])

        # Corrige kerning quebrado em títulos (ex.: "M ago" -> "Mago"), preservando artigos isolados A/O/E
        nome = re.sub(
            r"\b([A-ZÁÉÍÓÚÂÊÔÃÕÇ])\s+([a-záéíóúâêôãõç]{3,})\b",
            lambda mk: (mk.group(1) + mk.group(2)) if mk.group(1) not in ("A", "O", "E") else mk.group(0),
            nome,
        )

        _SIGLAS_E_ROMANOS = {
            "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X",
            "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX",
            "ND", "PM", "PV", "CD", "RD",
        }

        def _fix_caps_palavra(w: str) -> str:
            if w.upper() in _SIGLAS_E_ROMANOS and w.isupper():
                return w
            if "-" in w:
                return "-".join(_fix_caps_palavra(p) for p in w.split("-"))
            if len(w) >= 3 and (w.isupper() or (w[0].isupper() and w[-1].isupper() and any(c.islower() for c in w))):
                return w[0].upper() + w[1:].lower()
            return w

        nome = " ".join(_fix_caps_palavra(w) for w in nome.split())
        if nome and nome == nome.lower():
            nome = " ".join(
                (p.capitalize() if idx == 0 or p not in _PREP_TITULO else p)
                for idx, p in enumerate(nome.split())
            )
        nome = nome.strip(" \t.,;:—–-")

        pag = _pag_de_pos(ini)
        chave = _norm_titulo_ameaca(nome)
        if not nome or len(nome) < 2 or _RX_ND_LINHA.match(nome) or chave in vistos or chave in _CABECALHOS_SECAO_IGNORAR:
            continue
        vistos.add(chave)

        trecho_limpo = re.sub(r"\.\s+e\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])", ".\n", trecho)
        trecho_limpo = re.sub(r"\s+e\s*$", "", trecho_limpo, flags=re.MULTILINE).strip()

        if not re.search(r"(?m)^ND\s+([0-9/]+\*?|[Ss]\+?\*?)(?=\s|$)", trecho_limpo) and i + 1 < len(matches):
            prox_ini = texto_total[matches[i + 1].start() : matches[i + 1].start() + 30]
            m_nd_prox = re.match(r"^ND\s+([0-9/]+\*?|[Ss]\+?\*?)\s+", prox_ini)
            if m_nd_prox:
                trecho_limpo = f"{trecho_limpo}\nND {m_nd_prox.group(1)}"

        blocos_saida.append(
            {
                "nome": nome,
                "categoria": categoria,
                "pagina": pag,
                "source_sugerido": f"{livro}, p. {pag}" if pag else livro,
                "texto_limpo": trecho_limpo,
                "descricao_visual_sugerida": desc_visual_sug,
                "tabelas": [],
            }
        )

    return blocos_saida


def extrair_destaques_ameacas(
    paginas_brutas: list[dict[str, Any]],
    categoria_padrao: str,
    livro: str = "",
) -> list[dict[str, Any]]:
    """
    Percorre todas as páginas do .jsonl bruto e extrai os registros de `destaques`
    (materiais especiais, itens, consumíveis, bênçãos, regras e variantes),
    deshifenizando o texto, ignorando ruído curto (< 30 chars) e deduplicando por `(nome_norm, pagina)`.
    """
    saida: list[dict[str, Any]] = []
    vistos: set[tuple[str, int]] = set()

    for reg in paginas_brutas:
        pag_reg = int(reg.get("pagina") or 0)
        src_reg = str(reg.get("source_sugerido") or "").strip()
        for dst in reg.get("destaques") or []:
            if isinstance(dst, dict):
                nome_raw = str(dst.get("nome") or "").strip()
                txt_raw = str(dst.get("texto_limpo") or dst.get("texto") or "").strip()
                pag = int(dst.get("pagina") or pag_reg or 0)
                cat = str(dst.get("categoria") or categoria_padrao or "").strip() or categoria_padrao
                src = str(dst.get("source_sugerido") or src_reg or "").strip()
                tabs = dst.get("tabelas") if isinstance(dst.get("tabelas"), list) else []
            else:
                linhas = [ln.strip() for ln in str(dst or "").splitlines() if ln.strip()]
                if len(linhas) < 2:
                    continue
                nome_raw = linhas[0]
                txt_raw = "\n\n".join(linhas[1:])
                pag = pag_reg
                cat = categoria_padrao
                src = src_reg
                tabs = []

            nome = re.sub(r"\s+", " ", nome_raw).strip(" \t.:—-")
            txt_limpo = re.sub(r"([A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç])-\s+([a-záéíóúâêôãõç])", r"\1\2", txt_raw).strip()
            if not nome or len(txt_limpo) < 30:
                continue

            chave = (_norm_titulo_ameaca(nome), pag)
            if chave in vistos:
                continue
            vistos.add(chave)

            if not src:
                src = f"{livro}, p. {pag}" if (livro and pag) else livro

            saida.append(
                {
                    "nome": nome,
                    "categoria": cat,
                    "pagina": pag,
                    "source_sugerido": src,
                    "texto_limpo": txt_limpo,
                    "tabelas": tabs,
                }
            )

    return saida


def exportar_destaques_ameacas(
    paginas_brutas: list[dict[str, Any]],
    out_path: Path,
    categoria_padrao: str,
    livro: str = "",
) -> tuple[Path | None, list[dict[str, Any]]]:
    """
    Extrai e grava as caixas de destaque no arquivo irmão `*_destaques.jsonl`.
    Não cria arquivo vazio quando não houver destaques.
    """
    destaques = extrair_destaques_ameacas(paginas_brutas, categoria_padrao, livro)
    if not destaques:
        return None, []
    nome_arq = out_path.name
    dest_name = (nome_arq[:-6] + "_destaques.jsonl") if nome_arq.endswith(".jsonl") else (out_path.stem + "_destaques.jsonl")
    dest_path = out_path.with_name(dest_name)
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    with dest_path.open("w", encoding="utf-8") as f:
        for item in destaques:
            f.write(json.dumps(item, ensure_ascii=False) + "\n")
    return dest_path, destaques
