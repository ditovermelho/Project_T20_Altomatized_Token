"""
Gera a fila enxuta de patches de ActiveEffects v14 (`parasita_aleatorio/data/fila_qa_efeitos_autofix.json`)
a partir de um snapshot somente-leitura dos compêndios de `t20-extras` (`%TEMP%/t20_extras_audit_dump.json`),
aplicando `qa_assets/effect_autofix.py` em memória sobre uma cópia de cada documento.

Uso:
  .\\venv\\Scripts\\python.exe .\\qa_assets\\gerar_fila_qa_efeitos.py
"""

from __future__ import annotations

import argparse
import copy
import json
import os
import sys
from collections import Counter
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from qa_assets.effect_autofix import auto_configurar_efeitos_documento

DEFAULT_DUMP = Path(os.environ.get("TEMP", ".")) / "t20_extras_audit_dump.json"
DEFAULT_OUT = PROJECT_ROOT / "parasita_aleatorio" / "data" / "fila_qa_efeitos_autofix.json"


def gerar_fila_patches(dump_data: dict[str, list[dict[str, Any]]]) -> dict[str, Any]:
    """Aplica `auto_configurar_efeitos_documento` em memória e monta a fila enxuta de patches."""
    patches: list[dict[str, Any]] = []
    docs_alterados: set[tuple[str, str]] = set()
    por_pack_docs: Counter[str] = Counter()
    por_pack_efeitos: Counter[str] = Counter()
    por_pack_ativ: Counter[str] = Counter()
    total_efeitos = 0
    total_ativacoes = 0

    for pack_short, docs in dump_data.items():
        if not isinstance(docs, list):
            continue
        pack_full = pack_short if pack_short.startswith("t20-extras.") else f"t20-extras.{pack_short}"

        for doc in docs:
            if not isinstance(doc, dict):
                continue
            doc_id = str(doc.get("_id") or "")
            doc_name = str(doc.get("name") or "")
            doc_type = str(doc.get("type") or "").lower()

            doc_copy = copy.deepcopy(doc)
            mudou = auto_configurar_efeitos_documento(doc_copy)
            if not mudou:
                continue

            if doc_type == "npc":
                orig_items = doc.get("items") or []
                new_items = doc_copy.get("items") or []
                for it_orig, it_new in zip(orig_items, new_items):
                    if not isinstance(it_orig, dict) or not isinstance(it_new, dict):
                        continue
                    efs_orig = it_orig.get("effects") or []
                    efs_new = it_new.get("effects") or []
                    novos_efs = efs_new[len(efs_orig):] if len(efs_new) > len(efs_orig) else []

                    ativ_orig = (it_orig.get("system") or {}).get("ativacao")
                    ativ_new = (it_new.get("system") or {}).get("ativacao")
                    ativ_mudou = ativ_new != ativ_orig and isinstance(ativ_new, dict)

                    if not novos_efs and not ativ_mudou:
                        continue

                    # Garantia absoluta: efeitos em poderes de NPC sempre transfer=False
                    for ef in novos_efs:
                        ef["transfer"] = False

                    patch: dict[str, Any] = {
                        "pack": pack_full,
                        "docId": doc_id,
                        "docName": doc_name,
                        "docType": "npc",
                        "itemId": str(it_new.get("_id") or ""),
                        "itemName": str(it_new.get("name") or ""),
                    }
                    if ativ_mudou:
                        patch["ativacao"] = ativ_new
                        total_ativacoes += 1
                        por_pack_ativ[pack_short] += 1
                    if novos_efs:
                        patch["effects"] = novos_efs
                        total_efeitos += len(novos_efs)
                        por_pack_efeitos[pack_short] += len(novos_efs)
                    else:
                        patch["effects"] = []

                    patches.append(patch)
                    if (pack_short, doc_id) not in docs_alterados:
                        docs_alterados.add((pack_short, doc_id))
                        por_pack_docs[pack_short] += 1
            else:
                efs_orig = doc.get("effects") or []
                efs_new = doc_copy.get("effects") or []
                novos_efs = efs_new[len(efs_orig):] if len(efs_new) > len(efs_orig) else []
                if not novos_efs:
                    continue
                patches.append(
                    {
                        "pack": pack_full,
                        "docId": doc_id,
                        "docName": doc_name,
                        "docType": doc_type,
                        "effects": novos_efs,
                    }
                )
                total_efeitos += len(novos_efs)
                por_pack_efeitos[pack_short] += len(novos_efs)
                if (pack_short, doc_id) not in docs_alterados:
                    docs_alterados.add((pack_short, doc_id))
                    por_pack_docs[pack_short] += 1

    por_pack_resumo = {}
    for pk in sorted(set(por_pack_docs.keys()) | set(por_pack_efeitos.keys()) | set(por_pack_ativ.keys())):
        por_pack_resumo[pk] = {
            "docs": por_pack_docs[pk],
            "efeitos": por_pack_efeitos[pk],
            "ativacoes": por_pack_ativ[pk],
        }

    return {
        "versao": "1.0",
        "resumo": {
            "total_docs": len(docs_alterados),
            "total_patches": len(patches),
            "total_efeitos": total_efeitos,
            "total_ativacoes_npc": total_ativacoes,
            "por_pack": por_pack_resumo,
        },
        "patches": patches,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Gera fila_qa_efeitos_autofix.json a partir do dump de auditoria.")
    parser.add_argument("--dump", type=Path, default=DEFAULT_DUMP, help="Caminho para t20_extras_audit_dump.json")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT, help="Caminho de saída do JSON de patches")
    args = parser.parse_args()

    if not args.dump.exists():
        print(f"[ERRO] Snapshot não encontrado: {args.dump}", file=sys.stderr)
        sys.exit(1)

    dump_data = json.loads(args.dump.read_text(encoding="utf-8"))
    fila = gerar_fila_patches(dump_data)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(fila, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Fila gerada: {args.out}")
    print(json.dumps(fila["resumo"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
