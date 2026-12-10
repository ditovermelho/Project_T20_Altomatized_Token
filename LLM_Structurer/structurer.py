import argparse
import copy
import json
import re
import time
import unicodedata
from pathlib import Path
from typing import Any

from config import (
    DATABASE_DIR,
    DEFAULT_MODEL,
    IMAGE_QUEUE_DIR,
    OLLAMA_BASE_URL,
    OUTPUT_FOUNDRY_DIR,
    RESUMO_TEMPLATES_PATH,
    ROOT_DIR,
    TEMPLATES_DIR,
    TEMPLATES_PACKS_DIR,
)
from ollama_client import OllamaClient

TIPOS_ITEM_VALIDOS_T20 = [
    "arma",
    "armadura",
    "escudo",
    "equipamento",
    "consumivel",
    "tesouro",
    "poder",
    "magia",
    "classe",
    "raca",
]

# Pastas de templates que representam Atores (não Itens) e devem ser ignoradas na estruturação de itens
PASTAS_ATORES = {"ameacas-extras", "convocacoes-extras"}

PALAVRAS_ACESSORIO_OU_OBJETO = (
    "algibeira",
    "ampulheta",
    "amuleto",
    "anel",
    "bastão",
    "berço",
    "bota",
    "botas",
    "braçadeira",
    "braçadeiras",
    "bracelete",
    "braceletes",
    "caixa",
    "cálice",
    "capa",
    "chapéu",
    "chave",
    "cinto",
    "cinturão",
    "colar",
    "corda",
    "coroa",
    "cristal",
    "elixir",
    "espelho",
    "frigideira",
    "gaiola",
    "gema",
    "instrumentos",
    "lâmpada",
    "máscara",
    "monóculo",
    "ocarina",
    "óculos",
    "papiro",
    "pedra",
    "pena",
    "pergaminho",
    "pérola",
    "pingente",
    "saco",
    "sandália",
    "sandálias",
    "tiara",
    "tomo",
)


def slugify(texto: str) -> str:
    norm = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", "_", norm.lower()).strip("_")
    return slug or "item_sem_nome"


def carregar_jsonl(caminho: Path) -> list[dict[str, Any]]:
    registros: list[dict[str, Any]] = []
    with caminho.open("r", encoding="utf-8") as f:
        for linha in f:
            linha = linha.strip()
            if linha:
                registros.append(json.loads(linha))
    return registros


def carregar_packs_do_modulo() -> list[str]:
    """Lê os nomes oficiais dos packs de tipo Item a partir do module.json, se disponível."""
    candidatos = [
        ROOT_DIR / "module.json",
        ROOT_DIR / "templates_e_regras" / "module.json",
        OUTPUT_FOUNDRY_DIR / "module.json",
    ]
    for caminho in candidatos:
        if caminho.exists():
            try:
                dados = json.loads(caminho.read_text(encoding="utf-8"))
                packs = dados.get("packs", [])
                return [
                    p["name"]
                    for p in packs
                    if isinstance(p, dict) and p.get("type") == "Item" and p.get("name")
                ]
            except Exception:
                pass
    return []


def carregar_referencia_templates(
    resumo_path: Path = RESUMO_TEMPLATES_PATH,
    packs_dir: Path = TEMPLATES_PACKS_DIR,
) -> tuple[list[str], dict[str, dict[str, Any]], list[str]]:
    """
    Varre templates_e_regras/templates/<pack>/*.json filtrando apenas documentos de Item
    (ignorando Atores/NPCs) e cruza com os packs oficiais do module.json.
    """
    tipos_validos: list[str] = []
    templates_por_tipo: dict[str, dict[str, Any]] = {}
    packs_oficiais = carregar_packs_do_modulo()
    packs_disponiveis: list[str] = list(packs_oficiais)

    if packs_dir.exists():
        for subpasta in sorted(packs_dir.iterdir()):
            if not subpasta.is_dir() or subpasta.name in PASTAS_ATORES:
                continue
            if not packs_oficiais and subpasta.name not in packs_disponiveis:
                packs_disponiveis.append(subpasta.name)

            for arq_json in sorted(subpasta.rglob("*.json")):
                try:
                    dados = json.loads(arq_json.read_text(encoding="utf-8"))
                except Exception:
                    continue

                candidatos = dados if isinstance(dados, list) else [dados]
                for doc in candidatos:
                    if not isinstance(doc, dict):
                        continue
                    item_doc = doc.get("item") if isinstance(doc.get("item"), dict) else doc

                    if "prototypeToken" in item_doc or "prototypeToken" in doc:
                        continue

                    tipo_raw = item_doc.get("type") or doc.get("type")
                    if isinstance(tipo_raw, str) and tipo_raw.strip():
                        tipo_limpo = tipo_raw.strip().lower()
                        if tipo_limpo == "npc":
                            continue
                        if tipo_limpo not in tipos_validos:
                            tipos_validos.append(tipo_limpo)
                        if tipo_limpo not in templates_por_tipo and isinstance(item_doc.get("system"), dict):
                            templates_por_tipo[tipo_limpo] = copy.deepcopy(item_doc)

    for t_padrao in TIPOS_ITEM_VALIDOS_T20:
        if t_padrao not in tipos_validos:
            tipos_validos.append(t_padrao)

    if not packs_disponiveis:
        packs_disponiveis = [
            "equipamentos-extras",
            "itens-magicos-extras",
            "poderes-extras",
            "magias-extras",
            "classe-extras",
            "raca-extras",
            "parceiros-extras",
        ]

    return tipos_validos, templates_por_tipo, packs_disponiveis


def construir_system_prompt(tipos_validos: list[str], packs_disponiveis: list[str]) -> str:
    tipos_str = ", ".join(tipos_validos)
    packs_str = ", ".join(packs_disponiveis)
    return f"""Você é um estruturador de dados de Tormenta 20 para o Foundry VTT.
Receberá um registro em JSON com nome, categoria, pagina, source_sugerido e texto_limpo.
Responda EXCLUSIVAMENTE com um objeto JSON válido contendo exatamente estas chaves:
{{
  "tipo_foundry": "Um dos tipos válidos: {tipos_str}",
  "pack_sugerido": "Um dos packs oficiais: {packs_str}",
  "descricao_html": "<p>Texto formatado em HTML limpo preservando fielmente as regras e o lore do texto_limpo, sem inventar valores.</p>",
  "resumo_mecanico": "Resumo curto em português das penalidades, bônus, custos em PM ou condições.",
  "efeitos_sugeridos": [
    {{"chave": "ex: system.attributes.defesa.outros ou regra_manual", "valor": "ex: 8 ou descricao", "modo": "add|override|manual"}}
  ],
  "descricao_visual": "Descrição visual objetiva EM PORTUGUÊS (8 a 20 palavras) do objeto para gerar um ícone RPG isolado, sem texto e sem cenário."
}}
Regras obrigatórias:
- Escolha "tipo_foundry" apenas entre: [{tipos_str}]. Nunca use "npc".
- Para acessórios, joias, vestimentas, ferramentas e objetos específicos (anel, colar, cinto, bota, coroa, máscara, monóculo, óculos, frigideira, pena, cristal, elixir etc.), prefira "equipamento" ou "tesouro", mesmo que o texto mencione uso improvisado como arma/escudo ou magias.
- Escolha "pack_sugerido" apenas entre: [{packs_str}]. Para artefatos e acessórios específicos, prefira "itens-magicos-extras" ou "equipamentos-extras".
- Nunca altere números, CDs, dados ou custos em PM do texto original.
- Em "efeitos_sugeridos", use "modo": "manual" sempre que a regra for condicional, situacional ou descritiva (ex.: depender de reflexo, raça/devoto, condição ou texto longo). Use valores numéricos curtos apenas quando houver bônus direto claro.
- Em "descricao_visual", escreva OBRIGATORIAMENTE EM PORTUGUÊS (nunca em inglês), descrevendo forma, material, cores e detalhes físicos do objeto.
"""


def _contem_palavra(texto: str, palavras: tuple[str, ...]) -> bool:
    return any(re.search(rf"\b{re.escape(p)}\b", texto) for p in palavras)


def _detectar_tipo_por_texto(entrada: dict[str, Any], tipos_set: dict[str, str]) -> str | None:
    nome = str(entrada.get("nome", "")).lower()
    categoria = str(entrada.get("categoria", "")).lower()
    texto_limpo = str(entrada.get("texto_limpo", "")).lower()
    texto_completo = f"{nome} {categoria} {texto_limpo}"

    # Acessórios e objetos específicos têm prioridade para não virarem arma/escudo por uso improvisado
    if _contem_palavra(nome, PALAVRAS_ACESSORIO_OU_OBJETO) or "acessorios-especificos" in categoria:
        if "tesouro" in tipos_set and _contem_palavra(
            nome,
            (
                "anel",
                "amuleto",
                "colar",
                "coroa",
                "tiara",
                "cristal",
                "elixir",
                "espelho",
                "gaiola",
                "gema",
                "lâmpada",
                "papiro",
                "pedra",
                "pergaminho",
                "pérola",
                "pingente",
                "saco",
                "tomo",
                "algibeira",
                "ampulheta",
                "cálice",
                "caixa",
                "chave",
                "corda",
            ),
        ):
            return tipos_set["tesouro"]
        if "equipamento" in tipos_set:
            return tipos_set["equipamento"]
        if "tesouro" in tipos_set:
            return tipos_set["tesouro"]

    if _contem_palavra(texto_completo, ("escudo",)):
        for cand in ("escudo", "equipamento"):
            if cand in tipos_set:
                return tipos_set[cand]

    if _contem_palavra(texto_completo, ("armadura", "couraça", "brunea")):
        for cand in ("armadura", "equipamento"):
            if cand in tipos_set:
                return tipos_set[cand]

    if _contem_palavra(
        texto_completo,
        (
            "espada",
            "arco",
            "wakizashi",
            "adaga",
            "machado",
            "lança",
            "maça",
            "martelo",
            "arma",
        ),
    ):
        for cand in ("arma", "equipamento"):
            if cand in tipos_set:
                return tipos_set[cand]

    return None


def resolver_tipo_foundry(
    entrada: dict[str, Any],
    ia: dict[str, Any],
    tipos_validos: list[str],
) -> str:
    tipos_set = {t.lower(): t for t in tipos_validos}
    nome = str(entrada.get("nome", "")).lower()
    categoria = str(entrada.get("categoria", "")).lower()
    texto_limpo = str(entrada.get("texto_limpo", "")).lower()
    texto_completo = f"{nome} {categoria} {texto_limpo}"

    tipo_textual = _detectar_tipo_por_texto(entrada, tipos_set)
    if tipo_textual:
        return tipo_textual

    tipo_ia = str(ia.get("tipo_foundry", "")).strip().lower()
    if tipo_ia in tipos_set and tipo_ia != "npc":
        if tipo_ia == "magia" and _contem_palavra(texto_completo, PALAVRAS_ACESSORIO_OU_OBJETO):
            for cand in ("equipamento", "tesouro"):
                if cand in tipos_set:
                    return tipos_set[cand]
        return tipos_set[tipo_ia]

    if "poder" in tipos_set:
        return tipos_set["poder"]
    return tipos_validos[0]


def resolver_pack_sugerido(ia: dict[str, Any], entrada: dict[str, Any], packs_disponiveis: list[str]) -> str:
    pack_ia = str(ia.get("pack_sugerido", "")).strip().lower()
    if pack_ia in packs_disponiveis:
        return pack_ia

    categoria = str(entrada.get("categoria", "")).lower()
    if "artefato" in categoria or "mágico" in categoria or "magico" in categoria or "acessorios" in categoria:
        if "itens-magicos-extras" in packs_disponiveis:
            return "itens-magicos-extras"
    if "equipamentos-extras" in packs_disponiveis:
        return "equipamentos-extras"
    return packs_disponiveis[0]


def ajustar_campos_por_tipo(
    tipo_item: str,
    system_base: dict[str, Any],
    entrada: dict[str, Any],
) -> None:
    """Ajusta campos herdados do template de exemplo quando não condizem com o item."""
    texto = f"{entrada.get('nome', '')} {entrada.get('texto_limpo', '')}".lower()

    if tipo_item == "escudo":
        system_base["tipo"] = "escudo"
        equipado2 = system_base.get("equipado2")
        if isinstance(equipado2, dict):
            equipado2["type"] = "hand"
        if isinstance(system_base.get("armadura"), dict):
            system_base["armadura"]["maxAtr"] = 0
            system_base["armadura"]["penalidade"] = 0

    if tipo_item == "arma":
        if system_base.get("proficiencia") == "fogo" and not _contem_palavra(texto, ("fogo",)):
            system_base["proficiencia"] = ""
        if system_base.get("proposito") == "disparo":
            if _contem_palavra(texto, ("arco",)):
                system_base["proposito"] = "disparo"
                system_base["empunhadura"] = "duas"
            elif _contem_palavra(
                texto, ("espada", "wakizashi", "adaga", "machado", "lança", "maça", "martelo")
            ):
                system_base["proposito"] = "corpo-a-corpo"
                if _contem_palavra(texto, ("wakizashi", "adaga")) or "espada curta" in texto:
                    system_base["empunhadura"] = "leve"
                elif system_base.get("empunhadura") == "duas" and "duas mãos" not in texto:
                    system_base["empunhadura"] = "uma"


def sanear_efeitos_sugeridos(efeitos_raw: Any) -> list[dict[str, str]]:
    if not isinstance(efeitos_raw, list):
        return []

    saneados: list[dict[str, str]] = []
    for ef in efeitos_raw:
        if not isinstance(ef, dict):
            continue
        chave = str(ef.get("chave", "")).strip()
        valor = str(ef.get("valor", "")).strip()
        modo = str(ef.get("modo", "manual")).strip().lower()

        if not chave and not valor:
            continue
        if modo not in {"add", "override", "manual"}:
            modo = "manual"

        if modo in {"add", "override"} and (len(valor) > 12 or not re.fullmatch(r"[+-]?\d+(?:[.,]\d+)?", valor)):
            modo = "manual"

        saneados.append(
            {
                "chave": chave or "regra_manual",
                "valor": valor,
                "modo": modo,
            }
        )
    return saneados


def montar_item_foundry(
    entrada: dict[str, Any],
    ia: dict[str, Any],
    caminho_icone_relativo: str,
    tipos_validos: list[str],
    templates_por_tipo: dict[str, dict[str, Any]],
    packs_disponiveis: list[str],
) -> dict[str, Any]:
    tipo_item = resolver_tipo_foundry(entrada, ia, tipos_validos)
    pack_valido = resolver_pack_sugerido(ia, entrada, packs_disponiveis)

    template_origem = templates_por_tipo.get(tipo_item) or templates_por_tipo.get("equipamento") or {}
    base = copy.deepcopy(template_origem)

    base.pop("_id", None)
    base.pop("_stats", None)
    base["folder"] = None
    base["effects"] = []

    system_base = base.get("system") if isinstance(base.get("system"), dict) else {}
    desc_base = system_base.get("description") if isinstance(system_base.get("description"), dict) else {}

    system_base["description"] = {
        **desc_base,
        "value": ia.get("descricao_html", f"<p>{entrada['texto_limpo']}</p>"),
        "chat": ia.get("resumo_mecanico", ""),
        "unidentified": desc_base.get("unidentified", ""),
    }
    system_base["source"] = entrada.get("source_sugerido", system_base.get("source", ""))
    system_base["categoria"] = entrada.get("categoria", system_base.get("categoria", ""))
    system_base["pagina"] = entrada.get("pagina", system_base.get("pagina"))
    ajustar_campos_por_tipo(tipo_item, system_base, entrada)

    flags_base = base.get("flags") if isinstance(base.get("flags"), dict) else {}
    flags_base["t20-automatized"] = {
        "efeitos_sugeridos": sanear_efeitos_sugeridos(ia.get("efeitos_sugeridos", [])),
        "tabelas": entrada.get("tabelas", []),
        "pack_sugerido": pack_valido,
    }

    base["name"] = entrada["nome"]
    base["type"] = tipo_item
    base["img"] = caminho_icone_relativo
    base["system"] = system_base
    base["flags"] = flags_base
    return base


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
            return cliente.gerar_json(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                keep_alive=keep_alive,
            )
        except Exception as exc:
            ultimo_erro = exc
            if tentativa < tentativas:
                print(f"  [Aviso] Tentativa {tentativa}/{tentativas} falhou ({exc}). Tentando novamente...")
                time.sleep(espera_seg)
    raise ultimo_erro  # type: ignore[misc]


def salvar_saidas(
    out_foundry: Path,
    out_fila_img: Path,
    itens_foundry: list[dict[str, Any]],
    fila_imagens: list[dict[str, Any]],
) -> None:
    out_foundry.write_text(json.dumps(itens_foundry, ensure_ascii=False, indent=2), encoding="utf-8")
    out_fila_img.write_text(json.dumps(fila_imagens, ensure_ascii=False, indent=2), encoding="utf-8")


def consolidar_arquivos_fatiados(
    stem_limpo: str,
    total_registros: int,
) -> None:
    """Mescla arquivos foundry_<stem>_<ini>_<fim>.json e fila_imagens_<stem>_<ini>_<fim>.json se existirem."""
    foundry_consolidado = OUTPUT_FOUNDRY_DIR / f"foundry_{stem_limpo}.json"
    fila_consolidada = IMAGE_QUEUE_DIR / f"fila_imagens_{stem_limpo}.json"

    mapa_foundry: dict[str, dict[str, Any]] = {}
    mapa_fila: dict[str, dict[str, Any]] = {}

    for arq in sorted(OUTPUT_FOUNDRY_DIR.glob(f"foundry_{stem_limpo}_*.json")):
        try:
            dados = json.loads(arq.read_text(encoding="utf-8"))
            if isinstance(dados, list):
                for item in dados:
                    if isinstance(item, dict) and item.get("name"):
                        mapa_foundry[str(item["name"])] = item
        except Exception:
            pass

    for arq in sorted(IMAGE_QUEUE_DIR.glob(f"fila_imagens_{stem_limpo}_*.json")):
        try:
            dados = json.loads(arq.read_text(encoding="utf-8"))
            if isinstance(dados, list):
                for item in dados:
                    if isinstance(item, dict) and item.get("nome"):
                        mapa_fila[str(item["nome"])] = item
        except Exception:
            pass

    if mapa_foundry:
        foundry_consolidado.write_text(
            json.dumps(list(mapa_foundry.values()), ensure_ascii=False, indent=2), encoding="utf-8"
        )
    if mapa_fila:
        fila_consolidada.write_text(
            json.dumps(list(mapa_fila.values()), ensure_ascii=False, indent=2), encoding="utf-8"
        )


def processar_lote(
    arquivo_entrada: Path,
    model: str = DEFAULT_MODEL,
    base_url: str = OLLAMA_BASE_URL,
    pasta_icones_foundry: str = "modules/t20-extras/img/Icones",
    resumo_templates_path: Path = RESUMO_TEMPLATES_PATH,
    templates_packs_dir: Path = TEMPLATES_PACKS_DIR,
    inicio: int = 0,
    limite: int | None = None,
) -> tuple[Path, Path]:
    registros_todos = carregar_jsonl(arquivo_entrada)
    if not registros_todos:
        raise ValueError(f"Nenhum registro encontrado em {arquivo_entrada}")

    fim = inicio + limite if limite is not None else None
    registros = registros_todos[inicio:fim]
    if not registros:
        raise ValueError(f"Nenhum registro encontrado no intervalo inicio={inicio}, limite={limite}")

    OUTPUT_FOUNDRY_DIR.mkdir(parents=True, exist_ok=True)
    IMAGE_QUEUE_DIR.mkdir(parents=True, exist_ok=True)

    tipos_validos, templates_por_tipo, packs_disponiveis = carregar_referencia_templates(
        resumo_path=resumo_templates_path,
        packs_dir=templates_packs_dir,
    )
    system_prompt = construir_system_prompt(tipos_validos, packs_disponiveis)

    stem_limpo = arquivo_entrada.stem.replace("extraido_", "")
    fatiado = inicio > 0 or limite is not None
    sufixo_fatia = f"_{inicio}_{inicio + len(registros) - 1}" if fatiado else ""
    out_foundry = OUTPUT_FOUNDRY_DIR / f"foundry_{stem_limpo}{sufixo_fatia}.json"
    out_fila_img = IMAGE_QUEUE_DIR / f"fila_imagens_{stem_limpo}{sufixo_fatia}.json"

    cliente = OllamaClient(base_url=base_url, model=model)
    itens_foundry: list[dict[str, Any]] = []
    fila_imagens: list[dict[str, Any]] = []

    total = len(registros)
    try:
        for idx, reg in enumerate(registros, start=1):
            indice_global = inicio + idx
            nome = reg["nome"]
            categoria = reg.get("categoria", stem_limpo)
            slug_item = slugify(nome)
            nome_arquivo_webp = f"{slug_item}.webp"
            caminho_icone_foundry = f"{pasta_icones_foundry}/{nome_arquivo_webp}"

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

            descricao_visual = str(resposta_ia.get("descricao_visual", slug_item.replace("_", " "))).strip()

            itens_foundry.append(
                montar_item_foundry(
                    entrada=reg,
                    ia=resposta_ia,
                    caminho_icone_relativo=caminho_icone_foundry,
                    tipos_validos=tipos_validos,
                    templates_por_tipo=templates_por_tipo,
                    packs_disponiveis=packs_disponiveis,
                )
            )
            fila_imagens.append(
                {
                    "nome": nome,
                    "descricao_visual": descricao_visual,
                    "arquivo_saida": nome_arquivo_webp,
                }
            )
            salvar_saidas(out_foundry, out_fila_img, itens_foundry, fila_imagens)
    finally:
        cliente.descarregar_vram()

    salvar_saidas(out_foundry, out_fila_img, itens_foundry, fila_imagens)
    if fatiado:
        consolidar_arquivos_fatiados(stem_limpo=stem_limpo, total_registros=len(registros_todos))

    return out_foundry, out_fila_img


def main() -> None:
    parser = argparse.ArgumentParser(description="Fase B: Estruturação T20 via Ollama (4 GB VRAM).")
    parser.add_argument(
        "--entrada",
        type=Path,
        required=True,
        help="Caminho para o arquivo .jsonl gerado pelo Data_Extract (ex: database/extraido_artefatos.jsonl)",
    )
    parser.add_argument(
        "--pasta-icones",
        type=str,
        default="modules/t20-extras/img/Icones",
        help="Prefixo de caminho dos ícones dentro do módulo do Foundry VTT",
    )
    parser.add_argument(
        "--resumo-templates",
        type=Path,
        default=RESUMO_TEMPLATES_PATH,
        help="Caminho para resumo_templates.json",
    )
    parser.add_argument(
        "--pasta-templates",
        type=Path,
        default=TEMPLATES_PACKS_DIR,
        help="Diretório base dos templates separados por pack",
    )
    parser.add_argument("--inicio", type=int, default=0, help="Índice inicial (0-based) do arquivo .jsonl")
    parser.add_argument("--limite", type=int, default=None, help="Quantidade máxima de registros a processar")
    parser.add_argument("--model", type=str, default=DEFAULT_MODEL, help="Modelo Ollama (padrão: qwen2.5:3b)")
    parser.add_argument("--url", type=str, default=OLLAMA_BASE_URL, help="Endpoint do Ollama")
    args = parser.parse_args()

    out_foundry, out_fila = processar_lote(
        arquivo_entrada=args.entrada,
        model=args.model,
        base_url=args.url,
        pasta_icones_foundry=args.pasta_icones.rstrip("/"),
        resumo_templates_path=args.resumo_templates,
        templates_packs_dir=args.pasta_templates,
        inicio=args.inicio,
        limite=args.limite,
    )
    print("\nConcluído! VRAM liberada (keep_alive=0).")
    print(f"Foundry JSON: {out_foundry}")
    print(f"Fila de Imagens: {out_fila}")


if __name__ == "__main__":
    main()