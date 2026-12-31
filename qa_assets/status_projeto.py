r"""
Ferramenta unificada de checagem, auditoria e atualização de andamento do projeto
Project_T20_Altomatized_Token.

Uso:
  python .\qa_assets\status_projeto.py
  python .\qa_assets\status_projeto.py --testes
  python .\qa_assets\status_projeto.py --checar-compendios --atualizar-manifesto
  python .\qa_assets\status_projeto.py --limpar-importados
  python .\qa_assets\status_projeto.py --sync-assets --livro "Ameacas de Arton"
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = PROJECT_ROOT / "pipeline_manifest.json"
FOUNDRY_DIR = PROJECT_ROOT / "foundrymodule"
IMAGE_QUEUE_DIR = PROJECT_ROOT / "image_queue"
BRUTO_DIR = PROJECT_ROOT / "database" / "bruto"
EXTRAIDO_DIR = PROJECT_ROOT / "database" / "extraido"
DATA_EXTRACT_DIR = PROJECT_ROOT / "Data_Extract"


def _resolver_python_venv() -> str:
    """Retorna o executável Python da venv do projeto se existir, com fallback em sys.executable."""
    candidatos = [
        PROJECT_ROOT / "venv" / "Scripts" / "python.exe",
        PROJECT_ROOT / "venv" / "bin" / "python",
    ]
    for cand in candidatos:
        if cand.exists() and cand.is_file():
            return str(cand)
    return sys.executable


def normalizar_nome_compendio(nome: str) -> str:
    """Normaliza nome para comparação insensível a acentos, caixa e traços tipográficos."""
    s = unicodedata.normalize("NFD", str(nome or ""))
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    s = s.replace("–", "-").replace("—", "-").replace("’", "'").replace("‘", "'")
    return " ".join(s.strip().lower().split())


def detectar_pasta_modulo_t20() -> Path | None:
    """Resolve automaticamente Data/modules/t20-extras do Foundry VTT no sistema local."""
    env_dir = os.environ.get("T20_EXTRAS_DIR")
    if env_dir and Path(env_dir).exists():
        return Path(env_dir)
    local_app = os.environ.get("LOCALAPPDATA")
    if local_app:
        cand = Path(local_app) / "FoundryVTT" / "Data" / "modules" / "t20-extras"
        if cand.exists():
            return cand
    home_cand = Path.home() / ".local" / "share" / "FoundryVTT" / "Data" / "modules" / "t20-extras"
    if home_cand.exists():
        return home_cand
    return None


def listar_arquivos_pendentes(pasta: Path) -> list[Path]:
    if not pasta.exists():
        return []
    return sorted(
        p for p in pasta.iterdir()
        if p.is_file() and p.name.lower() != "readme.md" and not p.name.startswith(".")
    )


def auditar_pastas_indevidas_data_extract() -> list[str]:
    """Garante que nenhuma pasta fora de `data/` e `__pycache__/` exista dentro de Data_Extract/."""
    permitidas = {"data", "__pycache__"}
    if not DATA_EXTRACT_DIR.exists():
        return []
    return sorted(
        p.name for p in DATA_EXTRACT_DIR.iterdir()
        if p.is_dir() and p.name not in permitidas
    )


def ler_nomes_compendio_readonly(pack_dir: Path) -> set[str]:
    """Lê nomes de documentos de um pack LevelDB Foundry via cópia temporária somente-leitura."""
    if not pack_dir.exists():
        return set()
    script = r"""
import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(path.resolve(process.cwd(), "package.json"));
const { ClassicLevel } = require("classic-level");
const src = process.argv[2];
const dst = process.argv[3];
await fs.rm(dst, { recursive: true, force: true });
await fs.cp(src, dst, { recursive: true, filter: (p) => path.basename(p) !== "LOCK" });
const db = new ClassicLevel(dst, { valueEncoding: "json" });
const nomes = [];
for await (const [k, v] of db.iterator()) {
  if ((k.startsWith("!items!") || k.startsWith("!actors!") || k.startsWith("!journal!") || k.startsWith("!journal.pages!") || k.startsWith("!effects!")) && v?.name) {
    nomes.push(String(v.name).trim().toLowerCase());
  }
}
await db.close();
await fs.rm(dst, { recursive: true, force: true });
console.log(JSON.stringify(nomes));
"""
    with tempfile.TemporaryDirectory(prefix="t20_pack_ro_") as tmpdir:
        tmp_js = Path(tmpdir) / "read_pack.mjs"
        tmp_db = Path(tmpdir) / "db_copy"
        tmp_js.write_text(script, encoding="utf-8")
        res = subprocess.run(
            ["node", str(tmp_js), str(pack_dir), str(tmp_db)],
            cwd=str(PROJECT_ROOT),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if res.returncode != 0:
            return set()
        try:
            brutos = json.loads((res.stdout or "").strip().splitlines()[-1])
            return {normalizar_nome_compendio(n) for n in brutos if n}
        except Exception:
            return set()


def _doc_presente_no_compendio(
    doc: dict[str, Any],
    pack_sug: str,
    packs_cache: dict[str, set[str]],
    modulo_dir: Path,
    leitor_fn=ler_nomes_compendio_readonly,
) -> bool:
    """Verifica se `doc` existe em `pack_sug`, com fallback `<Raça>: Habilidades de Raça` -> `raca-extras`."""
    if not pack_sug:
        return False
    if pack_sug not in packs_cache:
        packs_cache[pack_sug] = leitor_fn(modulo_dir / "packs" / pack_sug)
    nome_norm = normalizar_nome_compendio(str(doc.get("name", "")))
    if nome_norm in packs_cache[pack_sug]:
        return True
    if str(doc.get("type", "")).strip().lower() == "journalentry":
        m_raca = re.match(r"^([^:]{2,50}):\s*habilidades\s+de\s+raca\b", nome_norm)
        if m_raca:
            raca_norm = m_raca.group(1).strip()
            if "raca-extras" not in packs_cache:
                packs_cache["raca-extras"] = leitor_fn(modulo_dir / "packs" / "raca-extras")
            if raca_norm in packs_cache["raca-extras"]:
                return True
    return False


def checar_compendios_e_manifesto(
    manifest: dict[str, Any],
    modulo_dir: Path | None,
    atualizar_manifesto: bool = False,
) -> dict[str, Any]:
    """Cruza arquivos presentes em foundrymodule/ com os compêndios reais do t20-extras."""
    resultados: list[dict[str, Any]] = []
    if not modulo_dir:
        return {"modulo_encontrado": False, "secoes_checadas": [], "atualizadas": 0}

    packs_cache: dict[str, set[str]] = {}
    atualizadas = 0

    for sec in manifest.get("secoes", []):
        est = sec.get("estruturacao") or []
        if not isinstance(est, list) or not est:
            continue
        arqs_existentes = [
            PROJECT_ROOT / item["saida_foundry"]
            for item in est
            if item.get("saida_foundry") and (PROJECT_ROOT / item["saida_foundry"]).exists()
        ]
        if not arqs_existentes:
            continue

        total_docs = 0
        no_pack = 0
        img_faltando = 0
        for arq in arqs_existentes:
            try:
                docs = json.loads(arq.read_text(encoding="utf-8"))
            except Exception:
                continue
            if not isinstance(docs, list):
                continue
            for doc in docs:
                if not isinstance(doc, dict) or not doc.get("name"):
                    continue
                total_docs += 1
                pack_sug = str(
                    doc.get("flags", {}).get("t20-automatized", {}).get("pack_sugerido", "")
                ).strip()
                if pack_sug and _doc_presente_no_compendio(doc, pack_sug, packs_cache, modulo_dir):
                    no_pack += 1
                img = str(doc.get("img", "")).strip()
                if img.startswith("modules/t20-extras/"):
                    from urllib.parse import unquote
                    rel = unquote(img.replace("modules/t20-extras/", "", 1))
                    if not (modulo_dir / rel).exists():
                        img_faltando += 1

        completo_pack = total_docs > 0 and no_pack == total_docs
        resultados.append({
            "secao": sec["id"],
            "docs": total_docs,
            "no_pack": no_pack,
            "img_faltando": img_faltando,
            "importado_100": completo_pack,
        })

        if atualizar_manifesto and completo_pack:
            st = sec.setdefault("status", {})
            if st.get("importacao") != "concluido" or (img_faltando == 0 and st.get("assets") != "concluido"):
                st["importacao"] = "concluido"
                if img_faltando == 0:
                    st["assets"] = "concluido"
                atualizadas += 1

    if atualizar_manifesto and atualizadas > 0:
        MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    return {"modulo_encontrado": True, "secoes_checadas": resultados, "atualizadas": atualizadas}


def limpar_arquivos_importados(manifest: dict[str, Any]) -> list[str]:
    """Remove arquivos de foundrymodule/, database/ e image_queue/ APENAS de seções com status.importacao == 'concluido'."""
    removidos: list[str] = []
    for sec in manifest.get("secoes", []):
        if sec.get("status", {}).get("importacao") != "concluido":
            continue
        caminhos: list[str] = []
        ext = sec.get("extracao") or {}
        seg = sec.get("segmentacao") or {}
        if ext.get("bruto"):
            caminhos.append(ext["bruto"])
        for k in ("saida_itens", "saida_regras"):
            if seg.get(k):
                caminhos.append(seg[k])
        for item in sec.get("estruturacao") or []:
            for k in ("entrada", "saida_foundry", "fila_imagens"):
                if item.get(k):
                    caminhos.append(item[k])
        for rel in caminhos:
            fp = PROJECT_ROOT / rel
            if fp.exists() and fp.is_file():
                fp.unlink()
                removidos.append(rel)
    return removidos


def sincronizar_assets_para_modulo(modulo_dir: Path | None, livro: str | None) -> dict[str, int]:
    """Copia .webp prontos de assets/img/t20/<Livro>/ e assets/img/icones_webp/ para o módulo t20-extras."""
    if not modulo_dir:
        raise FileNotFoundError("Diretório do módulo t20-extras não encontrado.")
    copiados_livro = 0
    copiados_icones = 0

    if livro:
        origem_livro = PROJECT_ROOT / "assets" / "img" / "t20" / livro
        destino_livro = modulo_dir / "img" / "Extraidas dos Livros" / livro
        if origem_livro.exists():
            destino_livro.mkdir(parents=True, exist_ok=True)
            for arq in origem_livro.glob("*.webp"):
                shutil.copy2(arq, destino_livro / arq.name)
                copiados_livro += 1

    origem_icones = PROJECT_ROOT / "assets" / "img" / "icones_webp"
    destino_icones = modulo_dir / "img" / "Icones"
    if origem_icones.exists():
        destino_icones.mkdir(parents=True, exist_ok=True)
        for arq in origem_icones.glob("*.webp"):
            shutil.copy2(arq, destino_icones / arq.name)
            copiados_icones += 1

    return {"extraidas_livro": copiados_livro, "icones": copiados_icones}


def resumir_por_livro(manifest: dict[str, Any]) -> dict[str, Counter[str]]:
    grupos: dict[str, Counter[str]] = defaultdict(Counter)
    for sec in manifest.get("secoes", []):
        st = sec.get("status", {})
        imp = st.get("importacao", "pendente")
        if imp == "nao_aplicavel":
            continue
        livro = str(sec.get("extracao", {}).get("livro") or "Outros").strip()
        val = st.get("validacao", "pendente")
        if imp == "concluido":
            grupos[livro]["importado"] += 1
        elif val == "concluido":
            grupos[livro]["pronto_import"] += 1
        else:
            grupos[livro]["pendente"] += 1
        grupos[livro]["total"] += 1
    return dict(grupos)


def main() -> None:
    parser = argparse.ArgumentParser(description="Painel de saúde, validação e atualização de andamento do projeto T20.")
    parser.add_argument("--checar-compendios", action="store_true", help="Cruza JSONs em foundrymodule/ com os compêndios reais do t20-extras (somente-leitura)")
    parser.add_argument("--atualizar-manifesto", action="store_true", help="Atualiza status.importacao/assets em pipeline_manifest.json para seções 100% presentes no compêndio")
    parser.add_argument("--limpar-importados", action="store_true", help="Remove artefatos em foundrymodule/, database/ e image_queue/ de seções já marcadas como importacao='concluido'")
    parser.add_argument("--sync-assets", action="store_true", help="Copia .webp de assets/img/t20/<livro>/ e assets/img/icones_webp/ para o módulo t20-extras")
    parser.add_argument("--livro", type=str, default=None, help="Nome limpo do livro para --sync-assets (ex.: 'Ameacas de Arton')")
    parser.add_argument("--auditar-imagens", action="store_true", help="Roda qa_assets/auditar_imagens_modulo.mjs (imagens usadas/órfãs/quebradas)")
    parser.add_argument("--auditar-mundo", nargs="?", const="teste", default=None, help="Roda qa_assets/auditar_mundo.mjs na raiz do mundo (padrão: teste)")
    parser.add_argument("--auditar-efeitos", action="store_true", help="Roda qa_assets/auditar_efeitos_packs.mjs nos compêndios t20-extras")
    parser.add_argument("--testes", action="store_true", help="Executa também validar_foundry.py --todos e npm test")
    args = parser.parse_args()

    if not MANIFEST_PATH.exists():
        print(f"[ERRO] Manifesto não encontrado: {MANIFEST_PATH}")
        sys.exit(1)

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    modulo_dir = detectar_pasta_modulo_t20()

    print("=== STATUS DO PROJETO (Project_T20_Altomatized_Token) ===")
    print(f"Módulo t20-extras: {modulo_dir or 'NÃO DETECTADO (sandbox/fora do host)'}")

    # 1. Higiene estrutural
    pastas_indevidas = auditar_pastas_indevidas_data_extract()
    if pastas_indevidas:
        print(f"[ALERTA] Pastas indevidas em Data_Extract/: {pastas_indevidas}")
    else:
        print("[OK] Estrutura de Data_Extract/ limpa (sem pastas indevidas).")

    # 2. Arquivos pendentes no workspace
    for nome, pasta in [
        ("foundrymodule", FOUNDRY_DIR),
        ("image_queue", IMAGE_QUEUE_DIR),
        ("database/bruto", BRUTO_DIR),
        ("database/extraido", EXTRAIDO_DIR),
    ]:
        arqs = listar_arquivos_pendentes(pasta)
        print(f"  {nome}/: {len(arqs)} arquivo(s)" + (f" -> {[a.name for a in arqs[:6]]}" if arqs else ""))

    # 3. Checagem contra compêndios reais
    if args.checar_compendios or args.atualizar_manifesto:
        chk = checar_compendios_e_manifesto(manifest, modulo_dir, atualizar_manifesto=args.atualizar_manifesto)
        if not chk["modulo_encontrado"]:
            print("[AVISO] Não foi possível checar compêndios (t20-extras inacessível).")
        else:
            print(f"\nChecagem contra compêndios ({len(chk['secoes_checadas'])} seção(ões) em foundrymodule/):")
            for r in chk["secoes_checadas"]:
                tag = "OK" if r["importado_100"] else "PENDENTE"
                print(f"  [{tag}] {r['secao']}: {r['no_pack']}/{r['docs']} no pack | imagens faltando: {r['img_faltando']}")
            if args.atualizar_manifesto:
                print(f"  Manifesto atualizado: {chk['atualizadas']} seção(ões).")

    # 4. Sync de assets
    if args.sync_assets:
        res_sync = sincronizar_assets_para_modulo(modulo_dir, args.livro)
        print(f"\n[SYNC] Copiados -> Extraidas dos Livros: {res_sync['extraidas_livro']} | Icones: {res_sync['icones']}")

    # 5. Limpeza pós-importação
    if args.limpar_importados:
        rems = limpar_arquivos_importados(manifest)
        print(f"\n[LIMPEZA] {len(rems)} arquivo(s) já importados removidos.")
        for r in rems:
            print(f"  - {r}")

    # 6. Painel por livro
    print("\nProgresso por Livro (pipeline_manifest.json):")
    for livro, cnt in sorted(resumir_por_livro(manifest).items()):
        print(
            f"  - {livro}: {cnt['importado']}/{cnt['total']} importadas | "
            f"{cnt['pronto_import']} prontas p/ import | {cnt['pendente']} pendentes"
        )

    # 7. Auditores permanentes (somente-leitura via Node)
    falhou = False
    if args.auditar_imagens:
        print("\nRodando auditar_imagens_modulo.mjs...")
        r_img = subprocess.run(["node", str(PROJECT_ROOT / "qa_assets" / "auditar_imagens_modulo.mjs")], cwd=str(PROJECT_ROOT))
        if r_img.returncode != 0:
            falhou = True
    if args.auditar_mundo:
        print(f"\nRodando auditar_mundo.mjs (--mundo {args.auditar_mundo} --comparar-foundry)...")
        r_mun = subprocess.run(
            ["node", str(PROJECT_ROOT / "qa_assets" / "auditar_mundo.mjs"), "--mundo", args.auditar_mundo, "--comparar-foundry"],
            cwd=str(PROJECT_ROOT),
        )
        if r_mun.returncode != 0:
            falhou = True
    if args.auditar_efeitos:
        print("\nRodando auditar_efeitos_packs.mjs...")
        r_ef = subprocess.run(["node", str(PROJECT_ROOT / "qa_assets" / "auditar_efeitos_packs.mjs")], cwd=str(PROJECT_ROOT))
        if r_ef.returncode != 0:
            falhou = True

    # 8. Testes automatizados
    if args.testes:
        py_exec = _resolver_python_venv()
        f_arqs = listar_arquivos_pendentes(FOUNDRY_DIR)
        if f_arqs:
            print("\nRodando validar_foundry.py --todos...")
            r_val = subprocess.run([py_exec, str(PROJECT_ROOT / "qa_assets" / "validar_foundry.py"), "--todos"], cwd=str(PROJECT_ROOT))
            if r_val.returncode != 0:
                falhou = True
        else:
            print("\n[OK] validar_foundry.py: nenhum arquivo pendente em foundrymodule/.")

        print("Rodando testes Python do pipeline (qa_assets/tests)...")
        r_py = subprocess.run(
            [py_exec, "-m", "unittest", "discover", "-s", "qa_assets/tests", "-v"],
            cwd=str(PROJECT_ROOT),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        linhas_py = ((r_py.stderr or "") + "\n" + (r_py.stdout or "")).splitlines()
        for linha in linhas_py:
            if linha.startswith("Ran ") or linha.startswith("OK") or linha.startswith("FAILED"):
                print(" ", linha)
        if r_py.returncode != 0:
            marcadores_erro = (
                "ModuleNotFoundError",
                "ImportError",
                "AssertionError",
                "SyntaxError",
                "FAIL:",
                "ERROR:",
            )
            for linha in linhas_py:
                if any(m in linha for m in marcadores_erro):
                    print(" ", linha)
            print("[ERRO] Testes Python falharam!")
            falhou = True

        print("Rodando npm test (ParasitaAleatório)...")
        npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
        r_npm = subprocess.run(
            [npm_cmd, "test"],
            cwd=str(PROJECT_ROOT),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        for linha in (r_npm.stdout or "").splitlines():
            if linha.startswith("# tests") or linha.startswith("# pass") or linha.startswith("# fail"):
                print(" ", linha)
        if r_npm.returncode != 0:
            print("[ERRO] npm test falhou!")
            falhou = True

    sys.exit(1 if (falhou or pastas_indevidas) else 0)


if __name__ == "__main__":
    main()
