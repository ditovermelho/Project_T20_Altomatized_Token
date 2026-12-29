"""
Deduplicação somente-leitura contra compêndios existentes do módulo `t20-extras`.

Módulo isolado (regra de congelamento de `structurer.py`): evita recriar itens,
poderes, magias, ameaças ou parceiros que já existem nos packs do Foundry VTT.
"""

from __future__ import annotations

import os
import re
import sys
import unicodedata
from pathlib import Path
from typing import Any, Callable

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from qa_assets.status_projeto import detectar_pasta_modulo_t20, ler_nomes_compendio_readonly

MAPA_PACKS_SISTEMA_T20: dict[str, tuple[str, ...]] = {
    "ameacas-extras": ("ameacas",),
    "convocacoes-extras": ("convocacoes", "ameacas"),
    "parceiros-extras": ("parceiros",),
    "poderes-extras": ("poderes", "habilidades-de-criaturas"),
    "equipamentos-extras": ("equipamentos", "pocoes"),
    "itens-magicos-extras": ("equipamentos-magicos", "pocoes", "equipamentos"),
    "magias-extras": ("magias",),
    "raca-extras": ("racas",),
    "classe-extras": ("classes",),
    "origens-extras": ("origens", "basico"),
    "regras-efeitos-extras": ("poderes", "habilidades-de-criaturas", "efeitos"),
    "melhorias-encantos-extras": ("efeitos",),
}

PACKS_SISTEMA_T20_RELEVANTES: tuple[str, ...] = (
    "ameacas",
    "poderes",
    "habilidades-de-criaturas",
    "equipamentos",
    "equipamentos-magicos",
    "pocoes",
    "magias",
    "racas",
    "classes",
    "parceiros",
    "origens",
)


def detectar_pasta_sistema_t20(pasta_modulo: Path | None = None) -> Path | None:
    """Resolve automaticamente `FoundryVTT/Data/systems/tormenta20` (ou via `FOUNDRY_SYSTEM_T20_DIR`)."""
    env_dir = os.environ.get("FOUNDRY_SYSTEM_T20_DIR")
    if env_dir and Path(env_dir).exists():
        return Path(env_dir)
    mod_ref = pasta_modulo or detectar_pasta_modulo_t20()
    if mod_ref:
        cand_mod = mod_ref.parent.parent / "systems" / "tormenta20"
        if cand_mod.exists():
            return cand_mod
        if pasta_modulo is not None:
            return None
    local_app = os.environ.get("LOCALAPPDATA")
    if local_app:
        cand = Path(local_app) / "FoundryVTT" / "Data" / "systems" / "tormenta20"
        if cand.exists():
            return cand
    home_cand = Path.home() / ".local" / "share" / "FoundryVTT" / "Data" / "systems" / "tormenta20"
    if home_cand.exists():
        return home_cand
    return None


def normalizar_chave_dedup(nome: str) -> str:
    """Normaliza nome para comparação robusta (sem acentos, apóstrofos tipográficos ou prefixo 'Parceiro:')."""
    txt = str(nome or "").strip()
    txt = re.sub(r"^(?:parceiro|familiar|montaria)\s*:\s*", "", txt, flags=re.IGNORECASE)
    txt = txt.replace("’", "'").replace("‘", "'").replace("`", "'").replace("´", "'")
    txt = unicodedata.normalize("NFD", txt)
    txt = "".join(c for c in txt if unicodedata.category(c) != "Mn")
    txt = re.sub(r"[^a-z0-9]+", " ", txt.lower()).strip()
    return txt


def _ler_pack_com_alerta(
    pack_dir: Path,
    pack_label: str,
    leitor: Callable[[Path], set[str]],
) -> set[str]:
    """Lê um pack LevelDB em modo somente-leitura e emite `[AVISO DEDUP]` em stderr se houver erro ou leitura vazia com `.ldb` presente."""
    tem_ldb = False
    try:
        tem_ldb = any(p.suffix.lower() in (".ldb", ".log") for p in pack_dir.iterdir() if p.is_file())
    except (PermissionError, OSError) as exc:
        print(
            f"[AVISO DEDUP] Permissão negada / falha ao ler pack '{pack_label}' ({exc}) — deduplicação NÃO pôde ser garantida!",
            file=sys.stderr,
        )
        return set()

    try:
        brutos = leitor(pack_dir)
    except (PermissionError, OSError) as exc:
        print(
            f"[AVISO DEDUP] Permissão negada / falha ao ler pack '{pack_label}' ({exc}) — deduplicação NÃO pôde ser garantida!",
            file=sys.stderr,
        )
        return set()

    if not brutos and tem_ldb:
        print(
            f"[AVISO DEDUP] Permissão negada / falha ao ler pack '{pack_label}' (0 entradas apesar de arquivos .ldb/.log presentes) — deduplicação NÃO pôde ser garantida!",
            file=sys.stderr,
        )
    return brutos or set()


def carregar_nomes_existentes_pack(
    pack_name: str,
    pasta_modulo: Path | None = None,
    incluir_sistema_t20: bool = True,
    pasta_sistema_t20: Path | None = None,
    leitor_fn: Callable[[Path], set[str]] | None = None,
) -> set[str]:
    """
    Lê (somente-leitura) os nomes normalizados já presentes em `t20-extras/packs/<pack_name>`
    e, quando `incluir_sistema_t20=True`, também nos packs correspondentes do sistema base
    `systems/tormenta20/packs/*`. Degrada silenciosamente se o diretório não existir, mas
    emite `[AVISO DEDUP]` em `stderr` se o pack existir e a leitura falhar.
    """
    pack_limpo = str(pack_name or "").strip()
    if not pack_limpo or pack_limpo.lower() == "auto":
        return set()

    leitor = leitor_fn or ler_nomes_compendio_readonly
    nomes_unificados: set[str] = set()

    modulo_dir = pasta_modulo or detectar_pasta_modulo_t20()
    if modulo_dir:
        pack_dir = modulo_dir / "packs" / pack_limpo
        if pack_dir.exists():
            brutos = _ler_pack_com_alerta(pack_dir, pack_limpo, leitor)
            nomes_unificados.update(normalizar_chave_dedup(n) for n in brutos if n)

    if incluir_sistema_t20:
        sys_dir = pasta_sistema_t20 or detectar_pasta_sistema_t20(pasta_modulo=pasta_modulo)
        if sys_dir:
            packs_sys_dir = sys_dir / "packs"
            if packs_sys_dir.exists():
                for sys_pack in MAPA_PACKS_SISTEMA_T20.get(pack_limpo.lower(), ()):
                    sp_dir = packs_sys_dir / sys_pack
                    if sp_dir.exists():
                        brutos_sys = _ler_pack_com_alerta(sp_dir, f"tormenta20:{sys_pack}", leitor)
                        nomes_unificados.update(normalizar_chave_dedup(n) for n in brutos_sys if n)

    return nomes_unificados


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
