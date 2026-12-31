"""
Resolução de assets/tokens existentes no módulo `t20-extras` com prioridade estrita:
  1) `img/Tokens/` (tokens oficiais)
  2) `img/Extraidas dos Livros/` (ilustrações oficiais extraídas)
  3) `img/Icones/` (ícones já gerados)

Módulo extraído de `LLM_Structurer/structurer.py`.
"""

from __future__ import annotations

import difflib
import re
import unicodedata
from pathlib import Path
from urllib.parse import quote


def slugify(texto: str) -> str:
    norm = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", "_", norm.lower()).strip("_")
    return slug or "item_sem_nome"


SINONIMOS_FAMILIA_TOKEN: dict[str, tuple[str, ...]] = {
    "engenhomato": ("engenhoca",),
    "engenhomatos": ("engenhoca", "engenhocas"),
    "engenhoca": ("engenhomato",),
    "engenhocas": ("engenhomatos", "engenhomato"),
}

_STOPWORDS_FAMILIA = {"de", "da", "do", "das", "dos", "e", "o", "a", "os", "as"}


def _chaves_variante_parenteses(limpo: str) -> list[str]:
    """
    Para tokens no formato `Familia (Variante)` (ex.: `Ensandecido (Caprino)`,
    `Engenhômatos (Aranha)`, `Feiticeiro Rubro (Iniciado)`, `Fera-Real (Grifo-Rei)`),
    gera chaves exatas da variante sem criar fallback genérico da família.
    """
    m = re.match(r"^(?P<fam>.+?)\s*\((?P<var>[^()]+)\)\s*$", limpo)
    if not m:
        return []
    fam_raw = m.group("fam").strip()
    var_raw = m.group("var").strip()
    fam_k = _chave_token(fam_raw)
    var_k = _chave_token(var_raw)
    if not fam_k or not var_k:
        return []

    chaves: list[str] = [f"{var_k} {fam_k}"]

    # Sinônimos conhecidos de família (ex.: engenhômatos <-> engenhoca)
    for sin in SINONIMOS_FAMILIA_TOKEN.get(fam_k, ()):
        chaves.append(f"{var_k} {sin}")
        chaves.append(f"{sin} {var_k}")

    # Palavra distintiva da família + variante (ex.: Feiticeiro Rubro (Iniciado) -> Iniciado Rubro)
    fam_pals = [p for p in fam_k.split() if len(p) >= 4 and p not in _STOPWORDS_FAMILIA]
    if len(fam_pals) >= 2:
        distintiva = fam_pals[-1]
        chaves.append(f"{var_k} {distintiva}")
        chaves.append(f"{distintiva} {var_k}")

    # Variante composta/única entre parênteses (ex.: Fera-Real (Grifo-Rei) -> Grifo-Rei)
    if "-" in var_raw or len(var_k.split()) >= 2:
        chaves.append(var_k)

    return chaves


def _chave_token(texto: str) -> str:
    """Chave normalizada sem apóstrofos, hífens ou caracteres CP850 para casar tokens oficiais."""
    limpo = (
        str(texto or "")
        .replace("╞", "a")
        .replace("╡", "a")
        .replace("’", "")
        .replace("'", "")
        .replace("-", " ")
    )
    norm = unicodedata.normalize("NFKD", limpo).encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", " ", norm).strip()


def indexar_tokens_existentes(pasta_tokens: Path | None) -> dict[str, str]:
    """
    Indexa assets já existentes no módulo t20-extras respeitando prioridade estrita:
      1) Tokens oficiais (`img/Tokens/`)
      2) Ilustrações extraídas dos livros (`img/Extraidas dos Livros/`)
      3) Ícones já gerados (`img/Icones/`)
    """
    indice: dict[str, str] = {}
    if not pasta_tokens or not pasta_tokens.exists():
        return indice
    exts = {".webp", ".png", ".jpg", ".jpeg"}

    # 1. Tokens oficiais (prioridade máxima)
    for arq in sorted(pasta_tokens.rglob("*")):
        if arq.is_file() and arq.suffix.lower() in exts:
            rel = arq.relative_to(pasta_tokens).as_posix()
            rel_enc = "/".join(quote(seg, safe="") for seg in rel.split("/"))
            url = f"modules/t20-extras/img/Tokens/{rel_enc}"
            stem_fix = arq.stem.replace("╞", "a").replace("╡", "a")
            indice.setdefault(_chave_token(stem_fix), url)
            limpo = re.sub(r"^(?:token\s*[a-z]?\s*[-_]\s*|\d+\s*-\s*)", "", stem_fix, flags=re.IGNORECASE).strip()
            if limpo:
                indice.setdefault(_chave_token(limpo), url)
                for ch_var in _chaves_variante_parenteses(limpo):
                    indice.setdefault(ch_var, url)

    # 2. Ilustrações já extraídas em Extraidas dos Livros/ (.webp, .png, .jpg)
    pasta_extraidas = pasta_tokens.parent / "Extraidas dos Livros"
    if pasta_extraidas.exists():
        for arq in sorted(pasta_extraidas.rglob("*")):
            if arq.is_file() and arq.suffix.lower() in exts:
                rel = arq.relative_to(pasta_extraidas).as_posix()
                rel_enc = "/".join(quote(seg, safe="") for seg in rel.split("/"))
                url = f"modules/t20-extras/img/Extraidas%20dos%20Livros/{rel_enc}"
                stem_limpo = re.sub(r"^token[_\s-]+", "", arq.stem, flags=re.IGNORECASE).replace("_", " ").strip()
                indice.setdefault(_chave_token(stem_limpo), url)

    # 3. Ícones já gerados em Icones/ (.webp) — prioriza token_*.webp com strip de prefixo
    pasta_icones = pasta_tokens.parent / "Icones"
    if pasta_icones.exists():
        # 3a. Primeiro indexa token_*.webp (tokens de criaturas em Icones/)
        for arq in sorted(pasta_icones.glob("token_*.webp")):
            if arq.is_file():
                url = f"modules/t20-extras/img/Icones/{quote(arq.name, safe='')}"
                stem_limpo = re.sub(r"^token[_\s-]+", "", arq.stem, flags=re.IGNORECASE).replace("_", " ").strip()
                if stem_limpo:
                    indice.setdefault(_chave_token(stem_limpo), url)
        # 3b. Depois demais ícones .webp em Icones/ (apenas match exato, nunca fuzzy)
        for arq in sorted(pasta_icones.glob("*.webp")):
            if arq.is_file():
                url = f"modules/t20-extras/img/Icones/{quote(arq.name, safe='')}"
                indice.setdefault(_chave_token(arq.stem.replace("_", " ")), url)

    return indice


def resolver_token_existente(nome: str, tokens_existentes: dict[str, str]) -> str | None:
    """
    Resolve asset já existente no módulo com ALTA PRECISÃO (sem repetições indevidas de
    prefixo genérico como 'Cavalo' para 'Cavalo Glacial' nem falso positivo 'Pirata' -> 'Prata.webp'):
      1) correspondência exata (ignorando apóstrofos ’/', hífens, acentos e CP850);
      2) parte antes de vírgula (ex.: 'Tarso, Dragão-Rei dos Mortos' -> 'tarso');
      3) variação de consoante dobrada (ex.: 'Pakk' -> 'Pak');
      4) match aproximado estrito (cutoff 0.90, len >= 8) APENAS em Tokens/ e Extraidas dos Livros/
         (nunca contra ícones genéricos de equipamentos em Icones/ como Prata.webp).
    """
    if not tokens_existentes:
        return None
    chave = _chave_token(nome)
    if not chave:
        return None
    if chave in tokens_existentes:
        return tokens_existentes[chave]

    # 2. Parte antes de vírgula (ex.: "Tarso, Dragão-Rei dos Mortos" -> "tarso")
    if "," in nome:
        chave_antes = _chave_token(nome.split(",")[0])
        if chave_antes and chave_antes in tokens_existentes:
            return tokens_existentes[chave_antes]

    # 3. Variação de consoante dobrada no final/meio (ex.: pakk -> pak)
    chave_sem_duplas = re.sub(r"([a-z])\1+", r"\1", chave)
    for k, url in tokens_existentes.items():
        if len(k) >= 3 and re.sub(r"([a-z])\1+", r"\1", k) == chave_sem_duplas:
            return url

    # 4. Match aproximado estrito (cutoff 0.90, len >= 8) SOMENTE contra Tokens/ e Extraidas dos Livros/
    if len(chave) >= 8:
        candidatos_oficiais = [
            k for k, u in tokens_existentes.items()
            if "/Tokens/" in u or "/Extraidas%20dos%20Livros/" in u
        ]
        close = difflib.get_close_matches(chave, candidatos_oficiais, n=1, cutoff=0.90)
        if close:
            return tokens_existentes[close[0]]

    return None
