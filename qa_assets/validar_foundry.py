import argparse
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
FOUNDRY_DIR = PROJECT_ROOT / "foundrymodule"
IMAGE_QUEUE_DIR = PROJECT_ROOT / "image_queue"
TEMPLATES_DIR = PROJECT_ROOT / "templates_e_regras"
RESUMO_TEMPLATES_PATH = TEMPLATES_DIR / "resumo_templates.json"
MODULE_JSON_PATH = TEMPLATES_DIR / "module.json"
MANIFEST_PATH = PROJECT_ROOT / "pipeline_manifest.json"

TIPOS_ATOR = {"npc", "simple", "character", "vehicle"}
TIPOS_SEM_EFFECTS_HERDADOS = {"equipamento", "consumivel", "arma", "poder"}
MODOS_EFEITO_VALIDOS = {"add", "override", "manual"}
VOID_HTML_TAGS = {"br", "hr", "img", "input", "meta", "link", "col", "source", "wbr"}


class _HTMLBalanceChecker(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.pilha: list[str] = []
        self.erros: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        if t not in VOID_HTML_TAGS:
            self.pilha.append(t)

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in VOID_HTML_TAGS:
            return
        if not self.pilha:
            self.erros.append(f"Tag de fechamento inesperada </{t}>")
            return
        if self.pilha[-1] == t:
            self.pilha.pop()
        elif t in self.pilha:
            while self.pilha and self.pilha[-1] != t:
                aberta = self.pilha.pop()
                self.erros.append(f"Tag <{aberta}> não fechada antes de </{t}>")
            if self.pilha:
                self.pilha.pop()
        else:
            self.erros.append(f"Tag </{t}> sem abertura correspondente")


def verificar_html(conteudo: str) -> list[str]:
    checker = _HTMLBalanceChecker()
    try:
        checker.feed(conteudo)
        checker.close()
    except Exception as exc:
        return [f"Erro ao parsear HTML: {exc}"]
    erros = list(checker.erros)
    for aberta in reversed(checker.pilha):
        erros.append(f"Tag <{aberta}> aberta sem fechamento")
    return erros


def carregar_tipos_validos(resumo_path: Path = RESUMO_TEMPLATES_PATH) -> set[str]:
    tipos = {"JournalEntry"}
    if resumo_path.exists():
        dados = json.loads(resumo_path.read_text(encoding="utf-8"))
        for k in dados.get("tipos_de_item", {}).keys():
            tipos.add(str(k))
    return tipos


def carregar_packs_validos(module_path: Path = MODULE_JSON_PATH) -> set[str]:
    if not module_path.exists():
        return set()
    dados = json.loads(module_path.read_text(encoding="utf-8"))
    return {str(p["name"]) for p in dados.get("packs", []) if isinstance(p, dict) and p.get("name")}


def validar_documento(
    doc: Any,
    idx: int,
    tipos_validos_lower: set[str],
    packs_validos: set[str],
    pasta_icones_local: Path | None = None,
) -> tuple[list[str], list[str]]:
    erros: list[str] = []
    avisos: list[str] = []

    if not isinstance(doc, dict):
        return [f"Registro #{idx}: não é um objeto JSON."], []

    nome = str(doc.get("name", "")).strip()
    ref = f"[{idx}: {nome or 'SEM_NOME'}]"
    if not nome:
        erros.append(f"{ref} Campo 'name' ausente ou vazio.")

    tipo = str(doc.get("type", "")).strip()
    if not tipo:
        erros.append(f"{ref} Campo 'type' ausente ou vazio.")
    elif tipo.lower() not in tipos_validos_lower:
        erros.append(f"{ref} Tipo inválido '{tipo}' (fora de resumo_templates.json / JournalEntry).")

    if "_id" in doc or "_stats" in doc:
        avisos.append(f"{ref} Contém '_id' ou '_stats' residual de template.")

    flags_mod = doc.get("flags", {}).get("t20-automatized")
    if not isinstance(flags_mod, dict):
        erros.append(f"{ref} Bloco 'flags.t20-automatized' ausente.")
        flags_mod = {}
    else:
        pack_sug = str(flags_mod.get("pack_sugerido", "")).strip()
        if not pack_sug:
            erros.append(f"{ref} 'flags.t20-automatized.pack_sugerido' vazio.")
        elif packs_validos and pack_sug not in packs_validos:
            erros.append(f"{ref} Pack inválido '{pack_sug}' (não existe em module.json).")

        if not str(flags_mod.get("pasta_mundo", "")).strip():
            avisos.append(f"{ref} 'flags.t20-automatized.pasta_mundo' ausente (macro usará fallback).")

    tipo_low = tipo.lower()
    if tipo_low == "journalentry":
        pages = doc.get("pages")
        if not isinstance(pages, list) or not pages or not isinstance(pages[0], dict):
            erros.append(f"{ref} JournalEntry sem 'pages[0]' válido.")
        else:
            conteudos_paginas: list[str] = []
            for p_idx, pg in enumerate(pages):
                if not isinstance(pg, dict):
                    erros.append(f"{ref} JournalEntry com 'pages[{p_idx}]' inválido.")
                    continue
                conteudo_pg = str(pg.get("text", {}).get("content", "")).strip()
                if not conteudo_pg:
                    erros.append(f"{ref} JournalEntry com 'pages[{p_idx}].text.content' vazio ('{pg.get('name', '')}').")
                else:
                    conteudos_paginas.append(conteudo_pg)
                    for err_html in verificar_html(conteudo_pg):
                        avisos.append(f"{ref} HTML (pág {p_idx + 1}): {err_html}")
            conteudo_total = "\n".join(conteudos_paginas)
            tabs_flag = flags_mod.get("tabelas", [])
            if isinstance(tabs_flag, list) and tabs_flag and "<table" not in conteudo_total.lower():
                erros.append(f"{ref} Possui {len(tabs_flag)} tabela(s) nas flags, mas nenhum <table> no HTML.")

        if flags_mod.get("efeitos_sugeridos"):
            avisos.append(f"{ref} JournalEntry deveria ter 'efeitos_sugeridos' vazio.")
    else:
        img = str(doc.get("img", "")).strip()
        if not img:
            erros.append(f"{ref} Campo 'img' ausente ou vazio.")
        else:
            if not img.lower().endswith(".webp"):
                avisos.append(f"{ref} Campo 'img' não termina em .webp ('{img}').")
            nome_arq_img = Path(img).name
            if re.search(r"\s", nome_arq_img):
                erros.append(f"{ref} Nome do arquivo em 'img' contém espaços ('{nome_arq_img}').")
            if pasta_icones_local is not None:
                if not (pasta_icones_local / nome_arq_img).exists():
                    avisos.append(f"{ref} Ícone não encontrado em disco: {pasta_icones_local / nome_arq_img}")

        system = doc.get("system") if isinstance(doc.get("system"), dict) else {}
        if tipo_low in {"base", "activeeffect"}:
            desc_val = str(doc.get("description", "")).strip()
            desc_chat = ""
        elif tipo_low == "hazard":
            desc_val = str(
                system.get("detalhes", {}).get("effects", "")
                or system.get("detalhes", {}).get("biography", {}).get("value", "")
            ).strip()
            desc_chat = ""
        elif tipo_low in TIPOS_ATOR:
            desc_val = str(system.get("detalhes", {}).get("biography", {}).get("value", "")).strip()
            desc_chat = ""
        else:
            desc_obj = system.get("description") if isinstance(system.get("description"), dict) else {}
            desc_val = str(desc_obj.get("value", "")).strip()
            desc_chat = str(desc_obj.get("chat", "")).strip()

        if not desc_val:
            erros.append(f"{ref} Descrição HTML principal vazia.")
        else:
            for err_html in verificar_html(desc_val):
                avisos.append(f"{ref} HTML: {err_html}")

        if desc_chat.startswith("{") or desc_chat.startswith("["):
            erros.append(f"{ref} 'system.description.chat' parece conter JSON bruto.")

        effects = doc.get("effects")
        if tipo_low in TIPOS_SEM_EFFECTS_HERDADOS and isinstance(effects, list) and len(effects) > 0:
            avisos.append(f"{ref} 'effects' não está vazio ({len(effects)} efeito(s)) — verificar herança de template.")

        efeitos_sug = flags_mod.get("efeitos_sugeridos", [])
        if not isinstance(efeitos_sug, list):
            erros.append(f"{ref} 'efeitos_sugeridos' deve ser uma lista.")
        else:
            for ef in efeitos_sug:
                if not isinstance(ef, dict):
                    erros.append(f"{ref} Item inválido em 'efeitos_sugeridos' (não é objeto).")
                    continue
                modo = str(ef.get("modo", "")).strip().lower()
                if modo not in MODOS_EFEITO_VALIDOS:
                    erros.append(f"{ref} Modo inválido em 'efeitos_sugeridos': '{modo}'.")

    return erros, avisos


def validar_arquivo(
    caminho: Path,
    tipos_validos_lower: set[str],
    packs_validos: set[str],
    pasta_icones_local: Path | None = None,
) -> dict[str, Any]:
    if not caminho.exists():
        return {"arquivo": str(caminho), "total": 0, "erros": [f"Arquivo não encontrado: {caminho}"], "avisos": []}

    try:
        dados = json.loads(caminho.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        return {"arquivo": str(caminho), "total": 0, "erros": [f"JSON inválido: {exc}"], "avisos": []}

    if not isinstance(dados, list) or not dados:
        return {"arquivo": str(caminho), "total": 0, "erros": ["Arquivo deve conter uma lista JSON não vazia."], "avisos": []}

    erros_arq: list[str] = []
    avisos_arq: list[str] = []
    for idx, doc in enumerate(dados, start=1):
        e, a = validar_documento(doc, idx, tipos_validos_lower, packs_validos, pasta_icones_local)
        erros_arq.extend(e)
        avisos_arq.extend(a)

    return {
        "arquivo": str(caminho),
        "total": len(dados),
        "erros": erros_arq,
        "avisos": avisos_arq,
    }


def resolver_arquivos_secao(secao_id: str, manifest_path: Path = MANIFEST_PATH) -> list[Path]:
    dados = json.loads(manifest_path.read_text(encoding="utf-8"))
    for sec in dados.get("secoes", []):
        if str(sec.get("id", "")).strip() == secao_id.strip():
            return [
                PROJECT_ROOT / alvo["saida_foundry"]
                for alvo in sec.get("estruturacao", [])
                if alvo.get("saida_foundry")
            ]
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
    parser = argparse.ArgumentParser(description="Valida arquivos JSON do Foundry VTT (foundrymodule/*.json).")
    parser.add_argument("--arquivo", type=Path, default=None, help="Caminho de um arquivo foundry_*.json específico")
    parser.add_argument("--secao", type=str, default=None, help="ID de seção em pipeline_manifest.json")
    parser.add_argument("--todos", action="store_true", help="Valida todos os arquivos foundry_*.json em foundrymodule/")
    parser.add_argument(
        "--pasta-icones-local",
        type=Path,
        default=None,
        help="Opcional: pasta local com .webp finais para verificar se cada campo 'img' existe no disco",
    )
    args = parser.parse_args()

    alvos: list[Path] = []
    if args.arquivo is not None:
        alvos = [args.arquivo]
    elif args.secao:
        alvos = resolver_arquivos_secao(args.secao)
    elif args.todos:
        alvos = sorted(FOUNDRY_DIR.glob("foundry_*.json"))
    else:
        parser.error("Informe --arquivo <path>, --secao <id> ou --todos.")

    tipos_validos_lower = {t.lower() for t in carregar_tipos_validos()}
    packs_validos = carregar_packs_validos()

    total_docs = 0
    total_erros = 0
    total_avisos = 0

    for arq in alvos:
        res = validar_arquivo(arq, tipos_validos_lower, packs_validos, args.pasta_icones_local)
        total_docs += res["total"]
        total_erros += len(res["erros"])
        total_avisos += len(res["avisos"])
        status = "OK" if not res["erros"] else "FALHOU"
        print(f"[{status}] {Path(res['arquivo']).name} | docs={res['total']} | erros={len(res['erros'])} | avisos={len(res['avisos'])}")
        for err in res["erros"]:
            print(f"  [ERRO]  {err}")
        for av in res["avisos"]:
            print(f"  [AVISO] {av}")

    print(f"\nResumo QA: arquivos={len(alvos)} | docs={total_docs} | erros={total_erros} | avisos={total_avisos}")
    if args.secao:
        _atualizar_status_manifesto(
            MANIFEST_PATH,
            args.secao,
            "validacao",
            "concluido" if total_erros == 0 else "erro",
        )
    sys.exit(1 if total_erros > 0 else 0)


if __name__ == "__main__":
    main()
