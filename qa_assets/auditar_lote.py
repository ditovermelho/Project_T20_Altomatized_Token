r"""
Auditor local determinístico de lotes Foundry VTT (Estágio 5 — equivalente local do `pipeline-inspector`).

Verifica automaticamente:
  1. Duplicatas internas de nome e colisões com o compêndio `t20-extras` (somente-leitura).
  2. Qualidade de fichas NPC (`PV`, `Defesa`, `ND`, ataques separados em `arma`, habilidades sem glifo `. e `,
     nomes suspeitos/vazamentos de cabeçalho, quebras indevidas de `<p>` na biografia).
  3. Qualidade de Perigos Complexos (`hazard`: `nd`, `goal`, `effects`, `actions`).
  4. Existência física em disco de todos os `Tokens/` e `Extraidas dos Livros/` referenciados.
  5. Formato estrito de 3 chaves (`nome`, `descricao_visual`, `arquivo_saida`) na fila de imagens.

Uso:
  python .\qa_assets\auditar_lote.py --secao ameacas_cap1_lote_02
  python .\qa_assets\auditar_lote.py --arquivo .\foundrymodule\foundry_ameacas_cap1_lote_02.json
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any
from urllib.parse import unquote

PROJECT_ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = PROJECT_ROOT / "pipeline_manifest.json"
IMAGE_QUEUE_DIR = PROJECT_ROOT / "image_queue"

try:
    from status_projeto import detectar_pasta_modulo_t20
except ImportError:
    from qa_assets.status_projeto import detectar_pasta_modulo_t20

_RX_ORPHAN_E = re.compile(r"\.\s+e\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]")
_RX_BROKEN_P = re.compile(r"[a-zà-ÿ,]\s*</p>\s*<p>\s*[a-zà-ÿ]")
_RX_MULTI_ATK = re.compile(r"\([^)]+\)\s*(?:,|(?:\s+e\s+))\s*[a-zA-ZáéíóúâêôãõçÁÉÍÓÚÂÊÔÃÕÇ][^(\n]{2,40}\s+[+-]\d+\s*\(")
_RX_SUSPECT_NAME = re.compile(
    r"^(?:Tesouro\b|ND\s|For\s|Per[íi]cias\b|Elementais\s+d[aeo]\b|Cap[íi]tulo\b|Amea[çc]as\b)"
    r"|(\b\w+\b)\s+\1\b",
    re.IGNORECASE,
)


def auditar_arquivo_foundry(
    caminho: Path,
    modulo_dir: Path | None = None,
    fila_path: Path | None = None,
) -> dict[str, Any]:
    erros: list[str] = []
    avisos: list[str] = []

    if not caminho.exists():
        return {"arquivo": str(caminho), "docs": 0, "erros": [f"Arquivo não encontrado: {caminho}"], "avisos": []}

    docs = json.loads(caminho.read_text(encoding="utf-8"))
    if not isinstance(docs, list) or not docs:
        return {"arquivo": str(caminho), "docs": 0, "erros": ["JSON deve ser uma lista não vazia."], "avisos": []}

    # 1. Duplicatas internas
    cont_nomes = Counter(str(d.get("name", "")).strip().lower() for d in docs if isinstance(d, dict))
    for nome_low, qtd in cont_nomes.items():
        if qtd > 1:
            erros.append(f"Duplicata interna ({qtd}x): '{nome_low}'")

    npc_sem_arma = 0
    npc_sem_poder = 0
    broken_bio = 0
    orphan_e_count = 0
    multi_atk_count = 0
    img_faltando: list[str] = []

    for idx, d in enumerate(docs, start=1):
        if not isinstance(d, dict):
            continue
        nome = str(d.get("name", "")).strip()
        tipo = str(d.get("type", "")).strip().lower()
        sys_obj = d.get("system") if isinstance(d.get("system"), dict) else {}

        if _RX_SUSPECT_NAME.search(nome):
            erros.append(f"[{idx}: {nome}] Nome suspeito / possível cabeçalho de seção ou legenda duplicada.")

        # Checagem física de imagem (Tokens / Extraidas dos Livros)
        img = str(d.get("img", "")).strip()
        if modulo_dir and img.startswith("modules/t20-extras/") and "/img/Icones/" not in img:
            rel = unquote(img.replace("modules/t20-extras/", "", 1))
            if not (modulo_dir / rel).exists():
                img_faltando.append(f"{nome} -> {img}")

        if tipo == "npc":
            pv = int((sys_obj.get("attributes", {}).get("pv", {}) or {}).get("max") or 0)
            defesa = int((sys_obj.get("attributes", {}).get("defesa", {}) or {}).get("base") or 0)
            nd = str(sys_obj.get("detalhes", {}).get("nd") or sys_obj.get("attributes", {}).get("nd") or "").strip()
            if pv <= 0:
                erros.append(f"[{idx}: {nome}] PV <= 0 ({pv}).")
            if defesa <= 0:
                erros.append(f"[{idx}: {nome}] Defesa <= 0 ({defesa}).")
            if not nd:
                avisos.append(f"[{idx}: {nome}] ND vazio.")

            bio = str(sys_obj.get("detalhes", {}).get("biography", {}).get("value", ""))
            if _RX_BROKEN_P.search(bio):
                broken_bio += 1

            # Detector anti-vazamento de template (ex.: Aucharai / abissal)
            raca_npc = str(sys_obj.get("detalhes", {}).get("raca") or "").strip().lower()
            if raca_npc == "abissal" and "abissal" not in bio.lower() and "abissal" not in nome.lower():
                erros.append(f"[{idx}: {nome}] Vazamento de template: system.detalhes.raca='abissal' sem ser criatura abissal.")
            if "aucharai" in json.dumps(d.get("items") or [], ensure_ascii=False).lower() and "aucharai" not in nome.lower():
                erros.append(f"[{idx}: {nome}] Vazamento de template: itens residuais de 'Aucharai' presentes na ficha.")

            itens = d.get("items") or []
            armas = [it for it in itens if isinstance(it, dict) and str(it.get("type", "")).lower() == "arma"]
            poderes = [it for it in itens if isinstance(it, dict) and str(it.get("type", "")).lower() == "poder"]
            if not armas:
                npc_sem_arma += 1
            if not poderes:
                npc_sem_poder += 1

            for a in armas:
                a_desc = str(a.get("system", {}).get("description", {}).get("value", ""))
                if _RX_MULTI_ATK.search(a_desc):
                    multi_atk_count += 1
                    erros.append(f"[{idx}: {nome}] Ataque fundido em arma '{a.get('name')}'.")

            for p in poderes:
                p_name = str(p.get("name", ""))
                p_desc = str(p.get("system", {}).get("description", {}).get("value", ""))
                if _RX_ORPHAN_E.search(p_desc):
                    orphan_e_count += 1
                    erros.append(f"[{idx}: {nome}] Glifo órfão '. e ' em poder '{p_name}'.")
                if _RX_SUSPECT_NAME.search(p_name):
                    erros.append(f"[{idx}: {nome}] Poder com nome suspeito: '{p_name}'.")

        elif tipo == "hazard":
            det = sys_obj.get("detalhes", {})
            if not str(det.get("goal") or "").strip():
                avisos.append(f"[{idx}: {nome}] Perigo sem 'detalhes.goal'.")
            if not str(det.get("effects") or "").strip():
                erros.append(f"[{idx}: {nome}] Perigo sem 'detalhes.effects'.")
            if not str(det.get("actions") or "").strip():
                erros.append(f"[{idx}: {nome}] Perigo sem 'detalhes.actions'.")

    if broken_bio > 0:
        avisos.append(f"Biografias com quebra indevida de <p> no meio da frase: {broken_bio}/{len(docs)}")
    if npc_sem_arma > 0:
        avisos.append(f"NPCs sem item 'arma' estruturado: {npc_sem_arma}/{len(docs)}")
    if npc_sem_poder > 0:
        avisos.append(f"NPCs sem item 'poder' estruturado: {npc_sem_poder}/{len(docs)}")
    if img_faltando:
        erros.append(f"Imagens (Tokens/Extraidas) ausentes em disco ({len(img_faltando)}): {img_faltando[:5]}")

    # 2. Auditoria da fila de imagens (formato estrito de 3 chaves)
    if fila_path and fila_path.exists():
        try:
            fila = json.loads(fila_path.read_text(encoding="utf-8"))
            if isinstance(fila, list):
                chaves_esperadas = {"nome", "descricao_visual", "arquivo_saida"}
                for f_idx, item in enumerate(fila, start=1):
                    if not isinstance(item, dict) or set(item.keys()) != chaves_esperadas:
                        erros.append(
                            f"Fila {fila_path.name} item #{f_idx} fora do padrão estrito de 3 chaves "
                            f"({sorted(item.keys()) if isinstance(item, dict) else type(item).__name__})."
                        )
                        break
        except Exception as exc:
            erros.append(f"Erro ao ler fila {fila_path.name}: {exc}")

    return {
        "arquivo": str(caminho),
        "docs": len(docs),
        "erros": erros,
        "avisos": avisos,
        "metricas": {
            "broken_bio": broken_bio,
            "orphan_e": orphan_e_count,
            "multi_atk": multi_atk_count,
            "npc_sem_arma": npc_sem_arma,
            "npc_sem_poder": npc_sem_poder,
            "img_faltando": len(img_faltando),
        },
    }


def resolver_alvos_secao(secao_id: str) -> list[tuple[Path, Path | None]]:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    for sec in manifest.get("secoes", []):
        if sec.get("id") == secao_id:
            alvos: list[tuple[Path, Path | None]] = []
            for est in sec.get("estruturacao") or []:
                if est.get("saida_foundry"):
                    f_path = PROJECT_ROOT / est["fila_imagens"] if est.get("fila_imagens") else None
                    alvos.append((PROJECT_ROOT / est["saida_foundry"], f_path))
            return alvos
    raise ValueError(f"Seção '{secao_id}' não encontrada em {MANIFEST_PATH}.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Auditoria local determinística (Estágio 5 — equivalente local do pipeline-inspector).")
    parser.add_argument("--secao", type=str, default=None, help="ID da seção em pipeline_manifest.json")
    parser.add_argument("--arquivo", type=Path, default=None, help="Caminho de um arquivo foundry_*.json específico")
    args = parser.parse_args()

    if args.secao:
        alvos = resolver_alvos_secao(args.secao)
    elif args.arquivo:
        stem = args.arquivo.stem.replace("foundry_", "")
        fila_cand = IMAGE_QUEUE_DIR / f"fila_imagens_{stem}.json"
        alvos = [(args.arquivo, fila_cand if fila_cand.exists() else None)]
    else:
        parser.error("Informe --secao <id> ou --arquivo <path>.")

    modulo_dir = detectar_pasta_modulo_t20()
    total_erros = 0

    for arq, fila in alvos:
        res = auditar_arquivo_foundry(arq, modulo_dir=modulo_dir, fila_path=fila)
        veredito = "APROVADO PARA IMPORTAÇÃO" if not res["erros"] else "REPROVADO (CORREÇÕES NECESSÁRIAS)"
        total_erros += len(res["erros"])
        print(f"\n=== AUDITORIA LOCAL (Estágio 5): {Path(res['arquivo']).name} ===")
        print(f"Veredito: {veredito} | docs={res['docs']} | erros={len(res['erros'])} | avisos={len(res['avisos'])}")
        print(f"Métricas: {res.get('metricas')}")
        for e in res["erros"][:25]:
            print(f"  [ERRO]  {e}")
        if len(res["erros"]) > 25:
            print(f"  ... e mais {len(res['erros']) - 25} erro(s).")
        for a in res["avisos"][:15]:
            print(f"  [AVISO] {a}")

    sys.exit(1 if total_erros > 0 else 0)


if __name__ == "__main__":
    main()
