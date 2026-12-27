"""
Deduplicação somente-leitura contra compêndios existentes do módulo `t20-extras`.

Módulo isolado (regra de congelamento de `structurer.py`): evita recriar itens,
poderes, magias, ameaças ou parceiros que já existem nos packs do Foundry VTT.
"""

from __future__ import annotations

import re
import sys
import unicodedata
from pathlib import Path
from typing import Any, Callable

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from qa_assets.status_projeto import detectar_pasta_modulo_t20, ler_nomes_compendio_readonly


def normalizar_chave_dedup(nome: str) -> str:
    """Normaliza nome para comparação robusta (sem acentos, apóstrofos tipográficos ou prefixo 'Parceiro:')."""
    txt = str(nome or "").strip()
    txt = re.sub(r"^(?:parceiro|familiar|montaria)\s*:\s*", "", txt, flags=re.IGNORECASE)
    txt = txt.replace("’", "'").replace("‘", "'").replace("`", "'").replace("´", "'")
    txt = unicodedata.normalize("NFD", txt)
    txt = "".join(c for c in txt if unicodedata.category(c) != "Mn")
    txt = re.sub(r"[^a-z0-9]+", " ", txt.lower()).strip()
    return txt


def carregar_nomes_existentes_pack(
    pack_name: str,
    pasta_modulo: Path | None = None,
) -> set[str]:
    """Lê (somente-leitura) os nomes normalizados já presentes em `t20-extras/packs/<pack_name>`."""
    pack_limpo = str(pack_name or "").strip()
    if not pack_limpo or pack_limpo.lower() == "auto":
        return set()
    modulo_dir = pasta_modulo or detectar_pasta_modulo_t20()
    if not modulo_dir:
        return set()
    pack_dir = modulo_dir / "packs" / pack_limpo
    if not pack_dir.exists():
        return set()
    brutos = ler_nomes_compendio_readonly(pack_dir)
    return {normalizar_chave_dedup(n) for n in brutos if n}


def filtrar_registros_novos(
    registros: list[dict[str, Any]],
    nomes_existentes: set[str],
    normalizar_nome_fn: Callable[[str], str] | None = None,
) -> tuple[list[dict[str, Any]], list[str]]:
    """
    Remove da lista de entrada os registros cujo nome já existe no compêndio.
    Retorna `(registros_filtrados, nomes_ignorados)`.
    """
    if not nomes_existentes:
        return registros, []

    filtrados: list[dict[str, Any]] = []
    ignorados: list[str] = []
    for reg in registros:
        nome_raw = str(reg.get("nome") or "")
        nome_norm_exib = normalizar_nome_fn(nome_raw) if normalizar_nome_fn else nome_raw
        chave = normalizar_chave_dedup(nome_norm_exib)
        if chave and chave in nomes_existentes:
            ignorados.append(nome_norm_exib)
        else:
            filtrados.append(reg)
    return filtrados, ignorados
