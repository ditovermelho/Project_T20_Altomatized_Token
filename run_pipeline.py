r"""
Orquestrador de 1 comando para o pipeline oficial de 4 estágios:
  Estágio 1: Data_Extract/extrator_bruto.py --secao <id>
  Estágio 2: Data_Extract/segmentador.py --secao <id>
  Estágio 3: LLM_Structurer/structurer.py --secao <id>
  Estágio 4: qa_assets/validar_foundry.py --secao <id>

Uso:
  python .\run_pipeline.py --listar-secoes
  python .\run_pipeline.py --secao ameacas_cap1_lote_02
  python .\run_pipeline.py --secao ameacas_cap1_lote_02 --auto-corrigir --gerar-fila
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent
MANIFEST_PATH = PROJECT_ROOT / "pipeline_manifest.json"


def detectar_pasta_tokens() -> Path | None:
    env_dir = os.environ.get("T20_TOKENS_DIR")
    if env_dir and Path(env_dir).exists():
        return Path(env_dir)
    local_app = os.environ.get("LOCALAPPDATA")
    if local_app:
        cand = Path(local_app) / "FoundryVTT" / "Data" / "modules" / "t20-extras" / "img" / "Tokens"
        if cand.exists():
            return cand
    return None


def listar_secoes(filtro: str = "") -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    f_low = filtro.strip().lower()
    print("Seções registradas em pipeline_manifest.json:")
    for s in manifest.get("secoes", []):
        sid = str(s.get("id", ""))
        tit = str(s.get("titulo", ""))
        if f_low and f_low not in sid.lower() and f_low not in tit.lower():
            continue
        st = s.get("status", {})
        print(f"  - {sid:36s} | imp={st.get('importacao','?'):9s} | val={st.get('validacao','?'):9s} | {tit}")


def executar_etapa(nome: str, cmd: list[str]) -> None:
    print(f"\n>>> [{nome}] {' '.join(cmd)}")
    res = subprocess.run(cmd, cwd=str(PROJECT_ROOT))
    if res.returncode != 0:
        print(f"\n[FALHOU] {nome} encerrou com código {res.returncode}. Pipeline interrompido.")
        sys.exit(res.returncode)


def main() -> None:
    parser = argparse.ArgumentParser(description="Executa o pipeline oficial de 4 estágios para uma seção de pipeline_manifest.json.")
    parser.add_argument("--secao", type=str, default=None, help="ID exato da seção em pipeline_manifest.json (ex.: ameacas_cap1_lote_02)")
    parser.add_argument("--listar-secoes", action="store_true", help="Lista todas as seções disponíveis no manifesto")
    parser.add_argument("--filtro", type=str, default="", help="Filtro opcional para --listar-secoes (ex.: ameacas)")
    parser.add_argument("--pular-extracao", action="store_true", help="Pula o Estágio 1 se database/bruto/ já existir")
    parser.add_argument("--auto-corrigir", action="store_true", help="Passa --auto-corrigir ao Estágio 4 (validar_foundry.py)")
    parser.add_argument("--gerar-fila", action="store_true", help="Passa --gerar-fila ao Estágio 4 (usar com --auto-corrigir)")
    parser.add_argument("--pasta-tokens", type=Path, default=None, help="Pasta com tokens oficiais (padrão: detecta t20-extras/img/Tokens)")
    parser.add_argument("--sem-deduplicar", action="store_true", help="Desativa a deduplicação automática contra t20-extras/packs/* no Estágio 3")
    parser.add_argument("--sem-auditoria", action="store_true", help="Pula o Estágio 5 (qa_assets/auditar_lote.py)")
    args = parser.parse_args()

    if args.listar_secoes:
        listar_secoes(args.filtro)
        return

    if not args.secao:
        parser.error("Informe --secao <id> ou use --listar-secoes.")

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    if not any(s.get("id") == args.secao for s in manifest.get("secoes", [])):
        print(f"[ERRO] Seção '{args.secao}' não encontrada em pipeline_manifest.json.")
        listar_secoes("ameacas")
        sys.exit(1)

    py = sys.executable
    if not args.pular_extracao:
        executar_etapa("Estágio 1 — Extração Bruta", [py, "Data_Extract/extrator_bruto.py", "--secao", args.secao])

    executar_etapa("Estágio 2 — Segmentação", [py, "Data_Extract/segmentador.py", "--secao", args.secao])

    cmd_s3 = [py, "LLM_Structurer/structurer.py", "--secao", args.secao]
    if not args.sem_deduplicar:
        cmd_s3.append("--deduplicar-compendio")
    pasta_tokens = args.pasta_tokens or detectar_pasta_tokens()
    if pasta_tokens and pasta_tokens.exists():
        cmd_s3.extend(["--pasta-tokens", str(pasta_tokens)])
    executar_etapa("Estágio 3 — Estruturação Foundry", cmd_s3)

    cmd_s4 = [py, "qa_assets/validar_foundry.py", "--secao", args.secao]
    if args.auto_corrigir:
        cmd_s4.append("--auto-corrigir")
    if args.gerar_fila:
        cmd_s4.append("--gerar-fila")
    executar_etapa("Estágio 4 — Validação QA", cmd_s4)

    if not args.sem_auditoria:
        executar_etapa("Estágio 5 — Auditoria Local (Inspector)", [py, "qa_assets/auditar_lote.py", "--secao", args.secao])

    print(f"\n[OK] Pipeline completo (5 estágios) concluído e APROVADO para '{args.secao}'!")


if __name__ == "__main__":
    main()
