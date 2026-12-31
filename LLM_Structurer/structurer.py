import argparse
import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Any

_PROJECT_ROOT_FOR_QA = str(Path(__file__).resolve().parent.parent)
if _PROJECT_ROOT_FOR_QA not in sys.path:
    sys.path.insert(0, _PROJECT_ROOT_FOR_QA)
from qa_assets.upgrades_t20 import auto_aplicar_upgrades_item
from qa_assets.validar_foundry import auto_configurar_efeitos_documento

from config import (
    DEFAULT_CASE,
    DEFAULT_FOUNDRY_TYPE,
    DEFAULT_ICONS_PATH,
    DEFAULT_MODEL,
    DEFAULT_PACK,
    IMAGE_QUEUE_DIR,
    MANIFEST_PATH,
    OLLAMA_BASE_URL,
    OUTPUT_FOUNDRY_DIR,
    REGRAS_DIR,
    ROOT_DIR,
    TEMPLATES_PACKS_DIR,
)
from item_handlers import (
    carregar_packs_do_modulo,
    carregar_regras_caso,
    indexar_templates,
    montar_documento_foundry,
    normalizar_nome_registro,
)
from asset_resolver import _chave_token, indexar_tokens_existentes, resolver_token_existente, slugify
from compendium_dedup import carregar_nomes_existentes_pack, filtrar_registros_novos
from journal_builder import (
    _chave_ordenacao_fatia,
    consolidar_arquivos_fatiados_ordenado,
    consolidar_journals_multipagina,
)
from npc_parser import (
    _carregar_tipos_criaturas,
    _parse_int_t20,
    injetar_habilidades_tipo_criatura,
    preencher_statblock_npc_cpu,
    sanitizar_descricao_visual_npc,
)
from ollama_client import OllamaClient


def carregar_jsonl(caminho: Path) -> list[dict[str, Any]]:
    registros: list[dict[str, Any]] = []
    with caminho.open("r", encoding="utf-8") as f:
        for linha in f:
            linha = linha.strip()
            if linha:
                registros.append(json.loads(linha))
    return registros


def construir_system_prompt(
    regras_caso: str,
    packs_nomes: list[str],
    tipo_padrao: str,
    pack_padrao: str,
    chaves_cli: list[str],
) -> str:
    packs_str = ", ".join(packs_nomes) if packs_nomes else pack_padrao
    chaves_bloco = ""
    if chaves_cli:
        chaves_str = ", ".join(chaves_cli)
        chaves_bloco = (
            f"\nChaves solicitadas via comando (--chaves): [{chaves_str}]. "
            f"Inclua os valores correspondentes no JSON quando aplicável ao registro."
        )

    return f"""Você é um estruturador semântico de dados de Tormenta 20 para o Foundry VTT.
Receberá um registro em JSON com nome, categoria, pagina, source_sugerido e texto_limpo.
A formatação HTML da descrição é feita em Python; NÃO retorne descricao_html.
Responda EXCLUSIVAMENTE com um objeto JSON válido contendo estas chaves:
{{
  "tipo_foundry": "Tipo do documento no Foundry (padrão: {tipo_padrao})",
  "pack_sugerido": "Um dos packs do módulo [{packs_str}] (padrão: {pack_padrao})",
  "resumo_mecanico": "Resumo objetivo em português (1-2 frases) de bônus, penalidades, custos em PM, CDs ou condições.",
  "efeitos_sugeridos": [
    {{"chave": "caminho ou regra", "valor": "valor ou descrição", "modo": "add|override|manual"}}
  ],
  "descricao_visual": "Descrição visual objetiva EM PORTUGUÊS (8 a 20 palavras) do objeto/entidade isolada, sem texto e sem cenário."
}}
{chaves_bloco}

{regras_caso}
"""


def gerar_com_retry(
    cliente: OllamaClient,
    system_prompt: str,
    user_prompt: str,
    keep_alive: Any,
    tentativas: int = 3,
    espera_seg: float = 2.0,
) -> dict[str, Any]:
    ultimo_erro: Exception | None = None
    for tentativa in range(1, tentativas + 1):
        try:
            resultado = cliente.gerar_json(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                keep_alive=keep_alive,
            )
            if isinstance(resultado, dict):
                return resultado
            raise ValueError("Formato inesperado retornado pelo cliente Ollama.")
        except Exception as exc:
            ultimo_erro = exc
            if tentativa < tentativas:
                print(f"  [Aviso] Tentativa {tentativa}/{tentativas} falhou ({exc}). Tentando novamente...")
                time.sleep(espera_seg)
    raise ultimo_erro  # type: ignore[misc]


def salvar_saidas(
    out_foundry: Path,
    out_fila_img: Path | None,
    itens_foundry: list[dict[str, Any]],
    fila_imagens: list[dict[str, Any]],
) -> None:
    out_foundry.parent.mkdir(parents=True, exist_ok=True)
    out_foundry.write_text(json.dumps(itens_foundry, ensure_ascii=False, indent=2), encoding="utf-8")
    if out_fila_img is not None and fila_imagens:
        out_fila_img.parent.mkdir(parents=True, exist_ok=True)
        out_fila_img.write_text(json.dumps(fila_imagens, ensure_ascii=False, indent=2), encoding="utf-8")


def _parsear_chaves(chaves_raw: str | None) -> list[str]:
    if not chaves_raw:
        return []
    return [c.strip() for c in chaves_raw.split(",") if c.strip()]


def carregar_alvos_manifesto(secao_id: str, manifest_path: Path = MANIFEST_PATH) -> tuple[str, list[dict[str, Any]]]:
    """Carrega a lista de alvos de estruturação para uma seção do pipeline_manifest.json."""
    if not manifest_path.exists():
        raise FileNotFoundError(f"Manifesto não encontrado em: {manifest_path}")
    dados = json.loads(manifest_path.read_text(encoding="utf-8"))
    pasta_icones = str(dados.get("pasta_icones_foundry", DEFAULT_ICONS_PATH)).rstrip("/")
    for sec in dados.get("secoes", []):
        if str(sec.get("id", "")).strip() == secao_id.strip():
            alvos = sec.get("estruturacao", [])
            if not isinstance(alvos, list) or not alvos:
                raise ValueError(f"Seção '{secao_id}' não possui alvos em 'estruturacao'.")
            return pasta_icones, alvos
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


def resolver_pasta_por_subsecao(
    pasta_base: str,
    pagina: int | None,
    subsecoes: list[dict[str, Any]] | None = None,
) -> str:
    """Resolve `pasta_mundo` hierárquica (ex.: 'Ameaças de Arton / Duyshidakk') pela página da criatura."""
    if not subsecoes or pagina is None:
        return pasta_base
    try:
        pag_int = int(pagina)
    except (TypeError, ValueError):
        return pasta_base
    raiz = pasta_base.split("/")[0].strip() if pasta_base else ""
    for sub in subsecoes:
        ini = int(sub.get("inicio", -1))
        fim = int(sub.get("fim", -1))
        nome_sub = str(sub.get("nome", "")).strip()
        if nome_sub and ini <= pag_int <= fim:
            return f"{raiz} / {nome_sub}" if raiz else nome_sub
    return pasta_base


def processar_lote(
    arquivo_entrada: Path,
    model: str = DEFAULT_MODEL,
    base_url: str = OLLAMA_BASE_URL,
    pasta_icones_foundry: str = DEFAULT_ICONS_PATH,
    pasta_templates: Path = TEMPLATES_PACKS_DIR,
    pasta_regras: Path = REGRAS_DIR,
    caso: str = DEFAULT_CASE,
    tipo_padrao: str = DEFAULT_FOUNDRY_TYPE,
    pack_padrao: str = DEFAULT_PACK,
    subtipo_caso: str = "",
    chaves: str | None = None,
    inicio: int = 0,
    limite: int | None = None,
    pasta_mundo: str = "",
    out_foundry_override: Path | None = None,
    out_fila_override: Path | None = None,
    pasta_tokens: Path | None = None,
    subsecoes: list[dict[str, Any]] | None = None,
    deduplicar_compendio: bool = False,
) -> tuple[Path, Path | None]:
    registros_todos = carregar_jsonl(arquivo_entrada)
    if not registros_todos:
        raise ValueError(f"Nenhum registro encontrado em {arquivo_entrada}")
    if deduplicar_compendio and pack_padrao:
        existentes = carregar_nomes_existentes_pack(pack_padrao)
        registros_todos, ignorados_pack = filtrar_registros_novos(registros_todos, existentes, normalizar_nome_registro)
        if ignorados_pack:
            print(f"[DEDUP] {len(ignorados_pack)} registro(s) ignorado(s) por já existirem em '{pack_padrao}': {', '.join(ignorados_pack[:8])}{'...' if len(ignorados_pack) > 8 else ''}")
        if not registros_todos:
            print(f"[DEDUP] Todos os registros de {arquivo_entrada.name} já existem em '{pack_padrao}'. Nada a gerar.")
            return (out_foundry_override or (OUTPUT_FOUNDRY_DIR / f"foundry_{arquivo_entrada.stem.replace('extraido_', '')}.json")), None

    fim = inicio + limite if limite is not None else None
    registros = registros_todos[inicio:fim]
    if not registros:
        raise ValueError(f"Nenhum registro no intervalo inicio={inicio}, limite={limite}")

    OUTPUT_FOUNDRY_DIR.mkdir(parents=True, exist_ok=True)
    IMAGE_QUEUE_DIR.mkdir(parents=True, exist_ok=True)

    chaves_cli = _parsear_chaves(chaves)
    packs_nomes = [str(p["name"]) for p in carregar_packs_do_modulo()]
    packs_validos = set(packs_nomes)
    indice_templates = indexar_templates(pasta_templates)
    regras_caso = carregar_regras_caso(caso=caso, regras_dir=pasta_regras)
    system_prompt = construir_system_prompt(
        regras_caso=regras_caso,
        packs_nomes=packs_nomes,
        tipo_padrao=tipo_padrao,
        pack_padrao=pack_padrao,
        chaves_cli=chaves_cli,
    )

    stem_limpo = arquivo_entrada.stem.replace("extraido_", "")
    fatiado = inicio > 0 or limite is not None
    sufixo_fatia = f"_{inicio}_{inicio + len(registros) - 1}" if fatiado else ""
    if out_foundry_override is not None and not fatiado:
        out_foundry = out_foundry_override
    else:
        out_foundry = OUTPUT_FOUNDRY_DIR / f"foundry_{stem_limpo}{sufixo_fatia}.json"

    if out_fila_override is not None and not fatiado:
        out_fila_img: Path | None = out_fila_override
    else:
        out_fila_img = IMAGE_QUEUE_DIR / f"fila_imagens_{stem_limpo}{sufixo_fatia}.json"

    usar_ollama = tipo_padrao.strip().lower() not in {"journalentry", "npc"} and caso.strip().lower() != "parceiros-extras"
    cliente = OllamaClient(base_url=base_url, model=model) if usar_ollama else None
    tokens_existentes = indexar_tokens_existentes(
        pasta_tokens or (Path(os.environ["T20_TOKENS_DIR"]) if os.environ.get("T20_TOKENS_DIR") else None)
    )
    itens_foundry: list[dict[str, Any]] = []
    fila_imagens: list[dict[str, Any]] = []
    arquivos_fila_vistos: set[str] = set()

    total = len(registros)
    try:
        for idx, reg in enumerate(registros, start=1):
            indice_global = inicio + idx
            nome = normalizar_nome_registro(reg["nome"])
            categoria = reg.get("categoria", stem_limpo)
            slug_item = slugify(nome)
            nome_arquivo_webp = str(reg.get("icone_sugerido") or f"{slug_item}.webp").strip()
            caminho_icone_foundry = f"{pasta_icones_foundry}/{nome_arquivo_webp}"

            if usar_ollama and cliente is not None:
                print(f"[{indice_global}/{len(registros_todos)}] Processando: {nome}...")
                user_prompt = json.dumps(
                    {
                        "nome": nome,
                        "categoria": categoria,
                        "pagina": reg.get("pagina"),
                        "source_sugerido": reg.get("source_sugerido"),
                        "texto_limpo": reg.get("texto_limpo", ""),
                    },
                    ensure_ascii=False,
                )

                keep_alive = 0 if idx == total else "2m"
                resposta_ia = gerar_com_retry(
                    cliente=cliente,
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    keep_alive=keep_alive,
                )
            else:
                print(f"[{indice_global}/{len(registros_todos)}] Processando (CPU / {tipo_padrao}): {nome}...")
                m_tipo_vis = re.search(
                    r"(?m)^((?:Animal|Construto|Esp[íi]rito|Humanoide|Monstro|Morto-?vivo)(?:\s*\([^)\n]+\))?\s+(?:Min[úu]scul[oa]|Pequen[oa]|M[ée]di[oa]|Grande|Enorme|Colossal))",
                    str(reg.get("texto_limpo", "")),
                )
                tipo_vis = m_tipo_vis.group(1).strip() if m_tipo_vis else "criatura de fantasia medieval"
                desc_final_vis = sanitizar_descricao_visual_npc(
                    nome,
                    tipo_vis,
                    str(reg.get("descricao_visual_sugerida") or ""),
                )
                resposta_ia = {
                    "tipo_foundry": tipo_padrao,
                    "pack_sugerido": pack_padrao,
                    "resumo_mecanico": "",
                    "efeitos_sugeridos": [],
                    "descricao_visual": desc_final_vis,
                }

            pasta_doc = resolver_pasta_por_subsecao(pasta_mundo, reg.get("pagina"), subsecoes)
            subtipo_efetivo = str(reg.get("subtipo") or subtipo_caso or "").strip()
            doc_foundry = montar_documento_foundry(
                entrada=reg,
                ia=resposta_ia,
                icone_relativo=caminho_icone_foundry,
                indice_templates=indice_templates,
                tipo_padrao=tipo_padrao,
                pack_padrao=pack_padrao,
                subtipo_caso=subtipo_efetivo,
                chaves_cli=chaves_cli,
                packs_validos=packs_validos,
                pasta_mundo=pasta_doc,
            )

            preencher_statblock_npc_cpu(doc_foundry, str(reg.get("texto_limpo", "")))
            injetar_habilidades_tipo_criatura(doc_foundry, str(reg.get("texto_limpo", "")))
            auto_aplicar_upgrades_item(doc_foundry)
            auto_configurar_efeitos_documento(doc_foundry)

            tipo_doc_lower = str(doc_foundry.get("type", "")).lower()
            eh_avatar_deus = "avatar_de_" in slug_item or "avatar" in slugify(str(categoria))
            token_existente = (
                resolver_token_existente(nome, tokens_existentes)
                if (tipo_doc_lower in ("npc", "hazard") or caso.strip().lower() == "parceiros-extras")
                else None
            )

            if token_existente:
                doc_foundry["img"] = token_existente
            elif eh_avatar_deus and tipo_doc_lower == "npc":
                doc_foundry.setdefault("flags", {}).setdefault("t20-extras", {})["origemImagem"] = "extrair_pdf_deuses"
            if isinstance(doc_foundry.get("prototypeToken"), dict) and doc_foundry.get("img"):
                doc_foundry["prototypeToken"].setdefault("texture", {})["src"] = doc_foundry["img"]

            itens_foundry.append(doc_foundry)
            if tipo_doc_lower != "journalentry" and not token_existente and not (eh_avatar_deus and tipo_doc_lower == "npc"):
                if nome_arquivo_webp not in arquivos_fila_vistos:
                    arquivos_fila_vistos.add(nome_arquivo_webp)
                    descricao_visual = str(
                        reg.get("descricao_visual_sugerida")
                        or resposta_ia.get("descricao_visual", slug_item.replace("_", " "))
                    ).strip()
                    fila_imagens.append(
                        {
                            "nome": str(reg.get("icone_nome_fila") or nome).strip(),
                            "descricao_visual": descricao_visual,
                            "arquivo_saida": nome_arquivo_webp,
                        }
                    )
            if usar_ollama:
                salvar_saidas(out_foundry, out_fila_img, itens_foundry, fila_imagens)
    finally:
        if cliente is not None:
            cliente.descarregar_vram()

    if not fatiado and tipo_padrao.strip().lower() == "journalentry" and len(itens_foundry) >= 1:
        titulo_journal = (
            pasta_mundo.split("/")[-1].strip()
            if pasta_mundo and "/" in pasta_mundo
            else (
                str(registros[0].get("categoria", "")).strip()
                or stem_limpo.replace("_", " ").title()
            )
        )
        itens_foundry = consolidar_journals_multipagina(
            itens_foundry=itens_foundry,
            titulo_journal=titulo_journal,
            pack_padrao=pack_padrao,
            pasta_mundo=pasta_mundo,
        )

    salvar_saidas(out_foundry, out_fila_img, itens_foundry, fila_imagens)
    if fatiado:
        ordem_nomes = [normalizar_nome_registro(r.get("nome", "")) for r in registros_todos]
        consolidar_arquivos_fatiados_ordenado(
            foundry_dir=OUTPUT_FOUNDRY_DIR,
            fila_dir=IMAGE_QUEUE_DIR,
            stem_limpo=stem_limpo,
            ordem_nomes=ordem_nomes,
        )

    return out_foundry, (out_fila_img if fila_imagens else None)


def main() -> None:
    parser = argparse.ArgumentParser(description="Estruturação T20 para Foundry VTT via Ollama.")
    parser.add_argument("--entrada", type=Path, default=None, help="Caminho para o arquivo .jsonl de entrada")
    parser.add_argument("--secao", type=str, default=None, help="ID de seção em pipeline_manifest.json (alternativa a --entrada)")
    parser.add_argument("--manifesto", type=Path, default=MANIFEST_PATH, help="Caminho para pipeline_manifest.json")
    parser.add_argument("--caso", type=str, default=DEFAULT_CASE, help="Caso/pasta de regras (padrão: JournalEntry)")
    parser.add_argument(
        "--tipo-padrao",
        type=str,
        default=DEFAULT_FOUNDRY_TYPE,
        help="Tipo padrão no Foundry VTT (padrão: JournalEntry; use 'auto' para delegar à IA)",
    )
    parser.add_argument(
        "--pack",
        type=str,
        default=DEFAULT_PACK,
        help="Pack padrão do módulo (padrão: regras-efeitos-extras; use 'auto' para delegar à IA)",
    )
    parser.add_argument("--subtipo", type=str, default="", help="Subtipo do template (ex.: acessorio, alchemy, geral)")
    parser.add_argument("--pasta-mundo", type=str, default="", help="Pasta de categoria no Mundo do Foundry (gravada em flags)")
    parser.add_argument("--chaves", type=str, default=None, help="Chaves separadas por vírgula a aplicar no documento")
    parser.add_argument("--pasta-icones", type=str, default=DEFAULT_ICONS_PATH, help="Caminho base dos ícones no módulo")
    parser.add_argument("--pasta-tokens", type=Path, default=None, help="Diretório local de img/Tokens existentes para pular geração de imagens já presentes")
    parser.add_argument("--deduplicar-compendio", action="store_true", help="Ignora automaticamente registros já presentes no compêndio alvo de t20-extras")
    parser.add_argument("--pasta-templates", type=Path, default=TEMPLATES_PACKS_DIR, help="Diretório dos templates")
    parser.add_argument("--pasta-regras", type=Path, default=REGRAS_DIR, help="Diretório das regras .md")
    parser.add_argument("--inicio", type=int, default=0, help="Índice inicial (0-based)")
    parser.add_argument("--limite", type=int, default=None, help="Quantidade máxima de registros")
    parser.add_argument("--model", type=str, default=DEFAULT_MODEL, help="Modelo Ollama")
    parser.add_argument("--url", type=str, default=OLLAMA_BASE_URL, help="Endpoint do Ollama")
    args = parser.parse_args()

    if not args.secao and args.entrada is None:
        parser.error("Informe --entrada <arquivo.jsonl> ou --secao <id_no_manifesto>.")

    if args.secao:
        pasta_icones_man, alvos = carregar_alvos_manifesto(args.secao, args.manifesto)
        usou_ollama = False
        for alvo in alvos:
            entrada_path = ROOT_DIR / alvo["entrada"]
            out_foundry_path = ROOT_DIR / alvo["saida_foundry"] if alvo.get("saida_foundry") else None
            out_fila_path = ROOT_DIR / alvo["fila_imagens"] if alvo.get("fila_imagens") else None
            tipo_alvo = str(alvo.get("tipo_padrao", DEFAULT_FOUNDRY_TYPE))
            if tipo_alvo.strip().lower() != "journalentry":
                usou_ollama = True
            print(f"\n=== Manifesto [{args.secao}] -> {entrada_path.name} ({tipo_alvo}) ===")
            out_foundry, out_fila = processar_lote(
                arquivo_entrada=entrada_path,
                model=args.model,
                base_url=args.url,
                pasta_icones_foundry=pasta_icones_man,
                pasta_templates=args.pasta_templates,
                pasta_regras=args.pasta_regras,
                caso=str(alvo.get("caso", DEFAULT_CASE)),
                tipo_padrao=tipo_alvo,
                pack_padrao=str(alvo.get("pack", DEFAULT_PACK)),
                subtipo_caso=str(alvo.get("subtipo", "")),
                chaves=args.chaves,
                inicio=args.inicio,
                limite=args.limite,
                pasta_mundo=str(alvo.get("pasta_mundo", "")),
                out_foundry_override=out_foundry_path,
                out_fila_override=out_fila_path,
                pasta_tokens=args.pasta_tokens,
                subsecoes=alvo.get("subsecoes"),
                deduplicar_compendio=args.deduplicar_compendio,
            )
            print(f"Foundry JSON: {out_foundry}")
            print(f"Fila de Imagens: {out_fila if out_fila else 'Nenhuma (JournalEntry)'}")
        if args.inicio == 0 and args.limite is None:
            _atualizar_status_manifesto(args.manifesto, args.secao, "estruturacao", "concluido")
        if usou_ollama:
            print("\nConcluído! VRAM liberada (keep_alive=0).")
        else:
            print("\nConcluído em CPU (JournalEntry — Ollama não acionado).")
        return

    out_foundry, out_fila = processar_lote(
        arquivo_entrada=args.entrada,
        model=args.model,
        base_url=args.url,
        pasta_icones_foundry=args.pasta_icones.rstrip("/"),
        pasta_templates=args.pasta_templates,
        pasta_regras=args.pasta_regras,
        caso=args.caso,
        tipo_padrao=args.tipo_padrao,
        pack_padrao=args.pack,
        subtipo_caso=args.subtipo,
        chaves=args.chaves,
        inicio=args.inicio,
        limite=args.limite,
        pasta_mundo=args.pasta_mundo,
        pasta_tokens=args.pasta_tokens,
        deduplicar_compendio=args.deduplicar_compendio,
    )
    if args.tipo_padrao.strip().lower() != "journalentry":
        print("\nConcluído! VRAM liberada (keep_alive=0).")
    else:
        print("\nConcluído em CPU (JournalEntry — Ollama não acionado).")
    print(f"Foundry JSON: {out_foundry}")
    print(f"Fila de Imagens: {out_fila if out_fila else 'Nenhuma (JournalEntry)'}")


if __name__ == "__main__":
    main()