"""Segmentador dedicado ao Guia de Deuses Menores (modo `deuses_menores`).

Extrai, a partir do `.jsonl` bruto:
- `regras` (`saida_regras`): 1 registro por Deus Menor com o perfil completo (JournalEntry).
- `poderes` (`saida_itens`): 1 registro por Poder Concedido, enriquecido com
  `icone_sugerido`, `icone_nome_fila` e `descricao_visual_sugerida` construída
  a partir do campo oficial `Símbolo Sagrado.` da divindade.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any

_RE_STATUS_DIVINO = re.compile(r",\s*status divino\s+\d+", re.IGNORECASE)
_RE_EPITETO = re.compile(
    r"^(?:deus(?:a)?|drag[ãa]o-?rei|dragoa-?rainha|a\s+grande\s+divindade|o\s+gigante)\b",
    re.IGNORECASE,
)
_RE_SIMBOLO_SAGRADO = re.compile(r"^S[íi]mbolo\s+Sagrado\.\s*(.*)$", re.IGNORECASE)
_RE_ROTULO_PERFIL = re.compile(
    r"^(?:Cren[çc]as\s+e\s+Objetivos\.|S[íi]mbolo\s+Sagrado\.|Canalizar(?:\s+Energia\.)?|Arma\s+Preferida\.|Devotos\.|Obriga[çc][õo]es\s*&\s*Restri[çc][õo]es\.)",
    re.IGNORECASE,
)
_RE_PODER_CONCEDIDO = re.compile(r"\bpoder\s+concedido\b", re.IGNORECASE)
_RE_EPIGRAFE_INICIO = re.compile(r"^[“\"—]")
_RE_GLIFO_E_FINAL = re.compile(r"(?<=[\.\!\?…\)])\s+e\s*$")


def _slugify_deus(texto: str) -> str:
    norm = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", "_", norm.lower()).strip("_")
    return slug or "deus_menor"


def _eh_legenda_duplicada(linha: str) -> bool:
    """Detecta legendas de ilustração duplicadas pelo PyMuPDF (ex.: 'A A' ou 'A A B B')."""
    words = linha.strip().split()
    n = len(words)
    if n < 2:
        return False
    dp = [False] * (n + 1)
    dp[0] = True
    for i in range(n):
        if not dp[i]:
            continue
        for k in range(1, (n - i) // 2 + 1):
            if words[i : i + k] == words[i + k : i + 2 * k]:
                dp[i + 2 * k] = True
    return dp[n]


def _limpar_glifo_final(texto: str) -> str:
    limpo = texto.strip()
    if limpo == "e":
        return ""
    limpo = _RE_GLIFO_E_FINAL.sub("", limpo).strip()
    return limpo


def _unir_linhas_paragrafo(linhas: list[str]) -> str:
    """Une linhas de um mesmo parágrafo deshifenizando quebras de linha."""
    resultado = ""
    for ln in linhas:
        pedaco = _limpar_glifo_final(ln)
        if not pedaco:
            continue
        if not resultado:
            resultado = pedaco
        elif resultado.endswith("-") and pedaco and pedaco[0].islower():
            resultado = resultado[:-1] + pedaco
        else:
            resultado = f"{resultado} {pedaco}"
    return _limpar_glifo_final(re.sub(r"\s{2,}", " ", resultado))


def _coletar_linhas_brutas(registros_brutos: list[dict[str, Any]]) -> list[tuple[int, str]]:
    """Normaliza o fluxo de linhas do bruto, limpando ruídos e reintegrando destaques."""
    linhas: list[tuple[int, str]] = []
    for reg in registros_brutos:
        pagina = int(reg.get("pagina") or 1)
        texto = str(reg.get("texto_limpo") or "")
        for ln in texto.splitlines():
            s = ln.strip()
            if not s or s == "e":
                continue
            if s.lower() == "deuses menores de arton":
                continue
            if _eh_legenda_duplicada(s):
                continue
            linhas.append((pagina, s))

        for dest in reg.get("destaques") or []:
            nome_d = str(dest.get("nome") or "").strip()
            txt_d = str(dest.get("texto_limpo") or "").strip()
            pag_d = int(dest.get("pagina") or pagina)
            partes = [p.strip() for p in txt_d.splitlines() if p.strip() and p.strip() != "e"]
            if not partes:
                continue
            if nome_d and not partes[0].lower().startswith(nome_d.lower()):
                linhas.append((pag_d, f"{nome_d}. {partes[0]}"))
            else:
                linhas.append((pag_d, partes[0]))
            for p in partes[1:]:
                if not _eh_legenda_duplicada(p):
                    linhas.append((pag_d, p))
    return linhas


def _extrair_simbolo_sagrado(bloco_linhas: list[tuple[int, str]]) -> str:
    for idx, (_, ln) in enumerate(bloco_linhas):
        m = _RE_SIMBOLO_SAGRADO.match(ln)
        if not m:
            continue
        partes = [m.group(1).strip()] if m.group(1).strip() else []
        j = idx + 1
        while j < len(bloco_linhas):
            prox = bloco_linhas[j][1]
            if _RE_ROTULO_PERFIL.match(prox) or _RE_PODER_CONCEDIDO.search(prox):
                break
            partes.append(prox)
            j += 1
        return _unir_linhas_paragrafo(partes)
    return ""


def _montar_descricao_visual_simbolo(nome_deus: str, simbolo_sagrado: str) -> str:
    simb = simbolo_sagrado.strip().rstrip(".")
    if not simb:
        return ""
    return f"Símbolo sagrado de {nome_deus}: {simb}."


def _extrair_poderes_do_bloco(
    nome_deus: str,
    simbolo_sagrado: str,
    bloco_linhas: list[tuple[int, str]],
    categoria: str,
    livro: str,
) -> list[dict[str, Any]]:
    ocorrencias: list[tuple[int, int, str, str, int]] = []
    # Cada tupla: (idx_inicio_bloco_poder, idx_linha_marcador, nome_poder, resto_linha, pagina)
    for idx, (pag, ln) in enumerate(bloco_linhas):
        m = _RE_PODER_CONCEDIDO.search(ln)
        if not m:
            continue
        antes = ln[: m.start()].strip()
        depois = ln[m.end() :].strip()
        if antes:
            nome_poder = antes
            idx_inicio = idx
            pag_poder = pag
        else:
            idx_inicio = idx - 1 if idx > 0 else idx
            nome_poder = bloco_linhas[idx_inicio][1].strip() if idx > 0 else ""
            pag_poder = bloco_linhas[idx_inicio][0] if idx > 0 else pag
        ocorrencias.append((idx_inicio, idx, nome_poder, depois, pag_poder))

    slug_deus = _slugify_deus(nome_deus)
    icone_sugerido = f"simbolo_{slug_deus}.webp"
    icone_nome_fila = f"Símbolo Sagrado — {nome_deus}"
    desc_visual = _montar_descricao_visual_simbolo(nome_deus, simbolo_sagrado)

    poderes: list[dict[str, Any]] = []
    for k, (_, idx_marcador, nome_poder, resto_linha, pag_poder) in enumerate(ocorrencias):
        limite = ocorrencias[k + 1][0] if k + 1 < len(ocorrencias) else len(bloco_linhas)
        linhas_desc: list[str] = []
        if resto_linha:
            linhas_desc.append(resto_linha)
        for j in range(idx_marcador + 1, limite):
            cand = bloco_linhas[j][1]
            if _RE_EPIGRAFE_INICIO.match(cand):
                break
            linhas_desc.append(cand)

        desc_limpa = _unir_linhas_paragrafo(linhas_desc)
        if not nome_poder or not desc_limpa:
            continue

        poderes.append(
            {
                "nome": nome_poder,
                "categoria": categoria,
                "subtipo": "concedido",
                "pagina": pag_poder,
                "source_sugerido": f"{livro}, p{pag_poder}",
                "texto_limpo": f"{desc_limpa}\n\nDeus Menor: {nome_deus}.",
                "icone_sugerido": icone_sugerido,
                "icone_nome_fila": icone_nome_fila,
                "descricao_visual_sugerida": desc_visual,
            }
        )
    return poderes


def _montar_texto_perfil_deus(bloco_linhas: list[tuple[int, str]]) -> str:
    linhas_limpas: list[str] = []
    for _, ln in bloco_linhas:
        limpo = _limpar_glifo_final(ln)
        if limpo:
            linhas_limpas.append(limpo)
    return "\n\n".join(linhas_limpas).strip()


def segmentar_deuses_menores(
    registros_brutos: list[dict[str, Any]],
    categoria: str,
    livro: str,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Segmenta o bruto do Guia de Deuses Menores em (poderes_concedidos, perfis_regras)."""
    linhas = _coletar_linhas_brutas(registros_brutos)
    if not linhas:
        return [], []

    status_idxs = [i for i, (_, ln) in enumerate(linhas) if _RE_STATUS_DIVINO.search(ln)]
    if not status_idxs:
        return [], []

    deuses_inicio: list[tuple[int, str, int]] = []
    for idx in status_idxs:
        if idx >= 2 and _RE_EPITETO.match(linhas[idx - 1][1]):
            idx_nome = idx - 2
        elif idx >= 1:
            idx_nome = idx - 1
        else:
            continue
        pag_deus, nome_deus = linhas[idx_nome]
        deuses_inicio.append((idx_nome, nome_deus.strip(), pag_deus))

    poderes: list[dict[str, Any]] = []
    regras: list[dict[str, Any]] = []

    for k, (inicio, nome_deus, pag_deus) in enumerate(deuses_inicio):
        fim = deuses_inicio[k + 1][0] if k + 1 < len(deuses_inicio) else len(linhas)
        bloco = linhas[inicio:fim]
        simbolo = _extrair_simbolo_sagrado(bloco)

        regras.append(
            {
                "nome": nome_deus,
                "categoria": categoria,
                "pagina": pag_deus,
                "source_sugerido": f"{livro}, p{pag_deus}",
                "texto_limpo": _montar_texto_perfil_deus(bloco),
            }
        )

        poderes.extend(
            _extrair_poderes_do_bloco(
                nome_deus=nome_deus,
                simbolo_sagrado=simbolo,
                bloco_linhas=bloco,
                categoria=categoria,
                livro=livro,
            )
        )

    return poderes, regras
