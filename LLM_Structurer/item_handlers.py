import copy
import html as html_lib
import json
import re
import sys
from pathlib import Path
from typing import Any, Callable

_DATA_EXTRACT_DIR = Path(__file__).resolve().parent.parent / "Data_Extract"
if str(_DATA_EXTRACT_DIR) not in sys.path:
    sys.path.insert(0, str(_DATA_EXTRACT_DIR))

try:
    from table_parser import sanear_tabela_estrutura
except Exception:
    def sanear_tabela_estrutura(tab: Any) -> Any:
        return tab

from config import (
    DEFAULT_CASE,
    DEFAULT_FOUNDRY_TYPE,
    DEFAULT_PACK,
    MODULE_JSON_PATH,
    REGRAS_DIR,
    REGRA_BASE_PATH,
    REGRA_PADRAO_PATH,
    TEMPLATES_PACKS_DIR,
)

TIPOS_ATOR_FOUNDRY = {"npc", "simple", "character", "vehicle"}
TIPOS_PODER_T20 = {
    "geral",
    "combate",
    "destino",
    "magia",
    "tormenta",
    "concedido",
    "classe",
    "raca",
    "origem",
    "distincao",
}


def _ler_texto_seguro(caminho: Path) -> str:
    if caminho.exists() and caminho.is_file():
        return caminho.read_text(encoding="utf-8").strip()
    return ""


def carregar_packs_do_modulo(module_path: Path = MODULE_JSON_PATH) -> list[dict[str, Any]]:
    if not module_path.exists():
        return []
    try:
        dados = json.loads(module_path.read_text(encoding="utf-8"))
        packs = dados.get("packs", [])
        return [p for p in packs if isinstance(p, dict) and p.get("name")]
    except Exception:
        return []


def _tokenizar_caminho(caminho_rel: str) -> set[str]:
    normalizado = re.sub(r"[^a-z0-9/]+", " ", caminho_rel.lower())
    return {tok for tok in re.split(r"[\s/]+", normalizado) if tok}


def carregar_regras_caso(caso: str | None = None, regras_dir: Path = REGRAS_DIR) -> str:
    """Combina _base.md e as regras específicas do caso (ou _padrao.md para JournalEntry)."""
    partes: list[str] = []

    base_txt = _ler_texto_seguro(REGRA_BASE_PATH)
    if base_txt:
        partes.append(base_txt)

    if caso and caso.strip().lower() != DEFAULT_CASE.lower():
        tokens_caso = _tokenizar_caminho(caso.strip().strip("/\\"))
        arquivos_pontuados: list[tuple[int, Path]] = []

        for arq_md in sorted(regras_dir.rglob("*.md")):
            if arq_md.name.startswith("_"):
                continue
            rel_str = str(arq_md.relative_to(regras_dir)).replace("\\", "/")
            tokens_arq = _tokenizar_caminho(rel_str)
            score = len(tokens_caso & tokens_arq)
            if score > 0:
                arquivos_pontuados.append((score, arq_md))

        arquivos_pontuados.sort(key=lambda par: (-par[0], str(par[1])))
        for _, arq_md in arquivos_pontuados:
            conteudo = _ler_texto_seguro(arq_md)
            if conteudo:
                partes.append(conteudo)
    else:
        padrao_txt = _ler_texto_seguro(REGRA_PADRAO_PATH)
        if padrao_txt:
            partes.append(padrao_txt)

    return "\n\n---\n\n".join(partes)


def indexar_templates(packs_dir: Path = TEMPLATES_PACKS_DIR) -> dict[tuple[str, str], dict[str, Any]]:
    """Indexa templates JSON por (type_normalizado, subtipo_normalizado)."""
    indice: dict[tuple[str, str], dict[str, Any]] = {}
    if not packs_dir.exists():
        return indice

    for arq_json in sorted(packs_dir.rglob("*.json")):
        try:
            dados = json.loads(arq_json.read_text(encoding="utf-8"))
        except Exception:
            continue

        for doc in (dados if isinstance(dados, list) else [dados]):
            if not isinstance(doc, dict):
                continue
            # Ignora documentos de pasta (Folder) exportados junto com templates de compêndio
            if "sorting" in doc and "color" in doc:
                continue
            tipo = str(doc.get("type", "")).strip().lower()
            if not tipo:
                continue
            system = doc.get("system") if isinstance(doc.get("system"), dict) else {}
            subtipo = str(system.get("tipo") or system.get("subtipo") or "").strip().lower()
            indice.setdefault((tipo, subtipo), copy.deepcopy(doc))
            indice.setdefault((tipo, ""), copy.deepcopy(doc))
            if tipo == "base" and "changes" in system:
                indice.setdefault(("activeeffect", subtipo), copy.deepcopy(doc))
                indice.setdefault(("activeeffect", ""), copy.deepcopy(doc))

    return indice


def selecionar_template(
    indice_templates: dict[tuple[str, str], dict[str, Any]],
    tipo_foundry: str,
    subtipo: str = "",
) -> dict[str, Any]:
    tipo_limpo = tipo_foundry.strip().lower()
    sub_limpo = subtipo.strip().lower()
    if (tipo_limpo, sub_limpo) in indice_templates:
        return copy.deepcopy(indice_templates[(tipo_limpo, sub_limpo)])
    if (tipo_limpo, "") in indice_templates:
        return copy.deepcopy(indice_templates[(tipo_limpo, "")])
    for (t, _), doc in indice_templates.items():
        if t == tipo_limpo:
            return copy.deepcopy(doc)
    return {"name": "", "type": tipo_foundry, "system": {}, "effects": [], "flags": {}}


def normalizar_nome_registro(nome_raw: Any) -> str:
    """Remove duplicação exata imediata de título/nome (ex.: 'X X' -> 'X')."""
    texto = re.sub(r"\s+", " ", str(nome_raw or "")).strip()
    if not texto:
        return ""
    metade = len(texto) // 2
    if len(texto) % 2 == 1 and metade > 0 and texto[metade] == " ":
        esq = texto[:metade].strip()
        dir_ = texto[metade + 1 :].strip()
        if esq.lower() == dir_.lower():
            return esq
    m = re.match(r"^(.+?)\s+\1$", texto, flags=re.IGNORECASE)
    if m:
        return m.group(1).strip()
    return texto


def _set_caminho_aninhado(alvo: dict[str, Any], caminho: str, valor: Any) -> None:
    partes = [p for p in caminho.split(".") if p]
    if not partes:
        return
    atual = alvo
    for parte in partes[:-1]:
        if parte not in atual or not isinstance(atual[parte], dict):
            atual[parte] = {}
        atual = atual[parte]
    atual[partes[-1]] = valor


def _buscar_valor_chave(chave: str, valores_ia: dict[str, Any]) -> tuple[bool, Any]:
    if chave in valores_ia:
        return True, valores_ia[chave]

    for recipiente in ("system_updates", "system", "campos", "chaves"):
        sub = valores_ia.get(recipiente)
        if isinstance(sub, dict):
            if chave in sub:
                return True, sub[chave]
            if chave.startswith("system."):
                sem_prefixo = chave[len("system.") :]
                if sem_prefixo in sub:
                    return True, sub[sem_prefixo]

    if chave.startswith("system."):
        sem_prefixo = chave[len("system.") :]
        if sem_prefixo in valores_ia:
            return True, valores_ia[sem_prefixo]

    return False, None


def aplicar_chaves_informadas(doc: dict[str, Any], chaves: list[str], valores_ia: dict[str, Any]) -> None:
    """Aplica apenas as chaves solicitadas via --chaves quando a IA fornecer valor válido."""
    for chave in chaves:
        chave_limpa = chave.strip()
        if not chave_limpa:
            continue
        encontrado, valor = _buscar_valor_chave(chave_limpa, valores_ia)
        if encontrado and valor not in (None, ""):
            _set_caminho_aninhado(doc, chave_limpa, valor)


def _normalizar_assinatura_efeito(chave: str, valor: str, modo: str) -> tuple[str, str, str]:
    chave_norm = re.sub(r"\s+", " ", chave.strip().lower())
    valor_norm = re.sub(r"\s+", " ", valor.strip().lower().replace("–", "-").replace("—", "-"))
    return (chave_norm, valor_norm, modo)


def sanear_efeitos_sugeridos(efeitos_raw: Any) -> list[dict[str, str]]:
    """Saneia modo e deduplica efeitos sugeridos sem alterar valores nem invenções."""
    if not isinstance(efeitos_raw, list):
        return []

    resultado: list[dict[str, str]] = []
    vistos: set[tuple[str, str, str]] = set()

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

        valor_limpo_num = valor.replace("–", "-").replace("—", "-").strip()
        eh_numero_curto = len(valor_limpo_num) <= 12 and bool(
            re.fullmatch(r"[+-]?\d+(?:[.,]\d+)?", valor_limpo_num)
        )

        chave_lower = chave.lower()
        if modo == "override":
            if not eh_numero_curto or "reduz" in chave_lower:
                modo = "manual"
        elif modo == "add" and not eh_numero_curto:
            modo = "manual"

        assinatura = _normalizar_assinatura_efeito(chave or "regra_manual", valor, modo)
        if assinatura in vistos:
            continue
        vistos.add(assinatura)

        resultado.append({"chave": chave or "regra_manual", "valor": valor, "modo": modo})

    return resultado


def _formatar_estrutura_legivel(valor: Any) -> str:
    if isinstance(valor, dict):
        partes: list[str] = []
        for k, v in valor.items():
            if isinstance(v, dict):
                detalhes = ", ".join(f"{sub_k}: {sub_v}" for sub_k, sub_v in v.items())
                partes.append(f"{k} ({detalhes})")
            elif isinstance(v, list):
                partes.append(f"{k}: {', '.join(str(x) for x in v)}")
            else:
                partes.append(f"{k}: {v}")
        return "; ".join(partes)
    if isinstance(valor, list):
        return "; ".join(str(item) for item in valor)
    return str(valor)


def _formatar_resumo_legivel(resumo_raw: Any) -> str:
    """Garante que o resumo mecânico seja texto legível em português, sem JSON bruto ou eco do prompt."""
    if resumo_raw is None:
        return ""
    if isinstance(resumo_raw, (dict, list)):
        return _formatar_estrutura_legivel(resumo_raw)

    texto = str(resumo_raw).strip()
    if not texto:
        return ""

    texto = re.sub(r"\s*Efeitos Sugeridos:\s*\{.*?\}\s*$", "", texto, flags=re.IGNORECASE).strip()

    eco_padrao = "resumo objetivo em português de bônus, penalidades, custos em pm, cds ou condições."
    if texto.lower().rstrip(".") == eco_padrao.rstrip("."):
        return ""

    if texto.startswith("{") or texto.startswith("["):
        try:
            parsed = json.loads(texto)
            if isinstance(parsed, (dict, list)):
                return _formatar_estrutura_legivel(parsed)
        except json.JSONDecodeError:
            pass

    return texto


SUBROTULOS_HTML_PATTERN = (
    r"Benef[íi]cio|Penalidade|Conclus[ãa]o|Itens?|Efeito|"
    r"Pr[ée]-requisitos?|Requisitos?|Uso|Restri[çc][ãa]o|Poderes|Per[íi]cias|Especial|Custo"
)


def _formatar_subrotulos_html(conteudo_html: str) -> str:
    """
    Garante que sub-rótulos estruturais (ex.: Benefício:, Penalidade:, Conclusão:, Itens:)
    fiquem em parágrafos <p> próprios com o rótulo em <strong>Rótulo</strong>:.
    """
    html = conteudo_html
    # 1. Remove <strong> redundante ao redor do rótulo para normalizar antes de formatar
    html = re.sub(
        rf"<strong>\s*({SUBROTULOS_HTML_PATTERN})\s*:?\s*</strong>\s*:?",
        r"\1:",
        html,
        flags=re.IGNORECASE,
    )
    # 2. Se um sub-rótulo aparecer no meio de um parágrafo (após pontuação/espaço), abre novo <p>
    html = re.sub(
        rf"(?<=[.!?])\s+(?=(?:{SUBROTULOS_HTML_PATTERN})\s*[:.])",
        "</p><p>",
        html,
        flags=re.IGNORECASE,
    )
    # 3. Aplica <strong>Rótulo</strong>: no início de cada parágrafo <p>
    html = re.sub(
        rf"(<p>\s*)({SUBROTULOS_HTML_PATTERN})\s*[:.]\s*",
        r"\1<strong>\2</strong>: ",
        html,
        flags=re.IGNORECASE,
    )
    return html


def _limpar_ruido_pdf_bloco(bloco: str) -> str:
    """Corrige capitular minúscula quebrada ('c omplicações') e legendas de arte duplicadas."""
    out = re.sub(
        r"^([bcdfghijklmnpqrstuvwxyzç])\s+([a-záéíóúâêôãõç]{3,})",
        lambda m: f"{m.group(1).upper()}{m.group(2)}",
        bloco.strip(),
    )
    # Remove frase repetida imediatamente (camada duplicada de legenda em PDF)
    out = re.sub(
        r"([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]+(?:\s+[a-zA-ZáéíóúâêôãõçÁÉÍÓÚÂÊÔÃÕÇ]+){2,7}[,.:;!?]?)\s+\1",
        r"\1",
        out,
    )
    return out


def _texto_limpo_para_html(texto_limpo: str) -> str:
    """
    Converte texto_limpo em HTML limpo, balanceado e 100% fiel ao texto extraído,
    evitando que modelos pequenos (qwen2.5:3b) omitam parágrafos ou quebrem tags.
    """
    texto = str(texto_limpo or "").strip()
    if not texto:
        return ""

    blocos = [b.strip() for b in re.split(r"\n\n+", texto) if b.strip()]
    partes_html: list[str] = []
    lista_itens: list[str] = []

    def _descarregar_lista() -> None:
        if lista_itens:
            itens_li = "".join(f"<li>{item}</li>" for item in lista_itens)
            partes_html.append(f"<ul>{itens_li}</ul>")
            lista_itens.clear()

    for bloco in blocos:
        if bloco.startswith("## "):
            _descarregar_lista()
            titulo_limpo = _limpar_ruido_pdf_bloco(bloco[3:].strip())
            titulo = html_lib.escape(titulo_limpo)
            partes_html.append(f"<h2>{titulo}</h2>")
            continue

        if bloco.startswith("•"):
            linhas_bullet = [ln.strip() for ln in bloco.splitlines() if ln.strip()]
            for ln in linhas_bullet:
                item_txt = _limpar_ruido_pdf_bloco(ln.lstrip("•").strip())
                if item_txt:
                    lista_itens.append(html_lib.escape(item_txt))
            continue

        _descarregar_lista()
        par = html_lib.escape(_limpar_ruido_pdf_bloco(re.sub(r"\s+", " ", bloco).strip()))
        partes_html.append(f"<p>{par}</p>")

    _descarregar_lista()
    return _formatar_subrotulos_html("\n".join(partes_html))


def _remover_redundancia_preco_espaco(html: str) -> str:
    """Remove trechos redundantes de Preço e Espaço(s) da descrição HTML de itens que já possuem system.preco/espacos."""
    if not html:
        return html
    out = html
    # Remove separador + Preço/Espaço dentro de parágrafo de metadados (ex.: "· <strong>Preço:</strong> T$ 15.000")
    out = re.sub(
        r"\s*[·•|–—-]?\s*<strong>\s*(?:Pre[çc]o|Espa[çc]os?)\s*:?\s*</strong>[^<]*",
        "",
        out,
        flags=re.IGNORECASE,
    )
    # Remove prefixos/trechos inline de Preço e Espaços em texto plano (preservando o resto do parágrafo, ex.: "Cozinhar: ...")
    out = re.sub(
        r"(?:Pre[çc]o\s*:\s*T\$\s*[\d.,]+\s*\.?\s*)?(?:Espa[çc]os?\s*:\s*[\d.,]+\s*\.?\s*)",
        "",
        out,
        flags=re.IGNORECASE,
    )
    out = re.sub(
        r"Pre[çc]o\s*:\s*T\$\s*[\d.,]+\s*\.?\s*",
        "",
        out,
        flags=re.IGNORECASE,
    )
    # Remove parágrafos vazios resultantes
    out = re.sub(r"<p>\s*[·•|,;–—.-]*\s*</p>", "", out)
    return out.strip()


def _preencher_descricao_item(doc: dict[str, Any], entrada: dict[str, Any], ia: dict[str, Any]) -> None:
    system = doc.setdefault("system", {})
    desc = system.setdefault("description", {})
    texto_original = str(entrada.get("texto_limpo", "")).strip()
    if texto_original:
        html_final = _texto_limpo_para_html(texto_original)
    else:
        html_raw = str(ia.get("descricao_html", ""))
        html_final = _formatar_subrotulos_html(html_raw)
    if str(doc.get("type", "")).lower() in {"equipamento", "consumivel", "arma", "tesouro"}:
        html_final = _remover_redundancia_preco_espaco(html_final)
    desc["value"] = html_final
    desc["chat"] = _formatar_resumo_legivel(ia.get("resumo_mecanico", ""))
    desc.setdefault("unidentified", "")
    if entrada.get("source_sugerido"):
        system["source"] = entrada["source_sugerido"]


def _anexar_html_tabelas(conteudo_html: str, tabelas: Any) -> str:
    """Saneia localmente e anexa o HTML das tabelas estruturadas quando ainda não houver <table> no HTML."""
    if not isinstance(tabelas, list) or not tabelas:
        return conteudo_html
    if "<table" in conteudo_html.lower():
        return conteudo_html
    blocos_html: list[str] = []
    for tab in tabelas:
        if not isinstance(tab, dict):
            continue
        tab_saneada = sanear_tabela_estrutura(tab)
        html_tab = str(tab_saneada.get("html", "")).strip()
        if html_tab:
            blocos_html.append(html_tab)
    if not blocos_html:
        return conteudo_html
    base = conteudo_html.strip()
    extra = "\n".join(blocos_html)
    return f"{base}\n{extra}".strip() if base else extra


def _converter_marcadores_h2(conteudo_html: str) -> str:
    """Converte linhas/parágrafos marcados com '## Subtítulo' em <h2>Subtítulo</h2>."""
    html = re.sub(
        r"<p>\s*##\s+([^<]+?)\s*</p>",
        r"<h2>\1</h2>",
        conteudo_html,
        flags=re.IGNORECASE,
    )
    html = re.sub(
        r"(?m)^##\s+([^\n<]+?)\s*$",
        r"<h2>\1</h2>",
        html,
    )
    return html


def handle_journal_entry(
    doc: dict[str, Any],
    entrada: dict[str, Any],
    ia: dict[str, Any],
    icone_relativo: str,
    pack_valido: str,
) -> dict[str, Any]:
    """JournalEntry é documento textual/de consulta: sem efeitos mecânicos e sem ícone, mas preserva tabelas."""
    doc["type"] = "JournalEntry"
    doc["name"] = normalizar_nome_registro(entrada.get("nome", doc.get("name", "")))
    tabelas_raw = entrada.get("tabelas", []) if isinstance(entrada.get("tabelas"), list) else []
    tabelas = [sanear_tabela_estrutura(t) if isinstance(t, dict) else t for t in tabelas_raw]
    texto_original = str(entrada.get("texto_limpo", "")).strip()
    if texto_original:
        conteudo_html = _texto_limpo_para_html(texto_original)
    else:
        conteudo_html = _converter_marcadores_h2(str(ia.get("descricao_html", "")))
        conteudo_html = _formatar_subrotulos_html(conteudo_html)
    # Tabelas são mantidas estruturadas em flags['t20-automatized']['tabelas'] para
    # geração de Journal separado de Tabelas (evitando tabelas fora de lugar no texto).
    eh_tabela_avulsa = bool(re.match(r"^Tabela\s+\d", doc["name"], re.IGNORECASE))
    if eh_tabela_avulsa:
        conteudo_html = _anexar_html_tabelas(conteudo_html, tabelas)
    paginas = doc.get("pages")
    if isinstance(paginas, list) and paginas and isinstance(paginas[0], dict):
        paginas[0]["name"] = doc["name"]
        paginas[0].setdefault("type", "text")
        paginas[0].setdefault("title", {"show": True, "level": 1})
        paginas[0]["text"] = {"format": 1, "content": conteudo_html}
    else:
        doc["pages"] = [
            {
                "name": doc["name"],
                "type": "text",
                "title": {"show": True, "level": 1},
                "text": {"format": 1, "content": conteudo_html},
            }
        ]
    doc.setdefault("flags", {})["t20-automatized"] = {
        "resumo_mecanico": _formatar_resumo_legivel(ia.get("resumo_mecanico", "")),
        "efeitos_sugeridos": [],
        "tabelas": tabelas,
        "icone_sugerido": "",
        "pack_sugerido": pack_valido,
    }
    return doc


def _montar_item_padrao(
    doc: dict[str, Any],
    entrada: dict[str, Any],
    ia: dict[str, Any],
    icone_relativo: str,
    pack_valido: str,
    limpar_effects: bool = True,
) -> dict[str, Any]:
    doc["img"] = icone_relativo
    if limpar_effects:
        doc["effects"] = []
    _preencher_descricao_item(doc, entrada, ia)
    doc.setdefault("flags", {})["t20-automatized"] = {
        "efeitos_sugeridos": sanear_efeitos_sugeridos(ia.get("efeitos_sugeridos", [])),
        "tabelas": entrada.get("tabelas", []),
        "pack_sugerido": pack_valido,
    }
    return doc


def handle_equipamento(
    doc: dict[str, Any],
    entrada: dict[str, Any],
    ia: dict[str, Any],
    icone_relativo: str,
    pack_valido: str,
) -> dict[str, Any]:
    doc["type"] = "equipamento"
    _montar_item_padrao(doc, entrada, ia, icone_relativo, pack_valido, limpar_effects=True)
    system = doc.setdefault("system", {})
    if not system.get("tipo"):
        system["tipo"] = "acessorio"
    if isinstance(system.get("equipado2"), dict) and not system["equipado2"].get("type"):
        system["equipado2"]["type"] = "hand" if system["tipo"] in {"escudo", "esoterico"} else "body"
    return doc


def handle_consumivel(
    doc: dict[str, Any],
    entrada: dict[str, Any],
    ia: dict[str, Any],
    icone_relativo: str,
    pack_valido: str,
) -> dict[str, Any]:
    doc["type"] = "consumivel"
    _montar_item_padrao(doc, entrada, ia, icone_relativo, pack_valido, limpar_effects=True)
    system = doc.setdefault("system", {})
    system.setdefault("tipo", "alchemy")
    if entrada.get("preco") is not None:
        system["preco"] = entrada["preco"]
    if entrada.get("espacos") is not None:
        system["espacos"] = entrada["espacos"]
    return doc


def handle_arma(
    doc: dict[str, Any],
    entrada: dict[str, Any],
    ia: dict[str, Any],
    icone_relativo: str,
    pack_valido: str,
) -> dict[str, Any]:
    doc["type"] = "arma"
    _montar_item_padrao(doc, entrada, ia, icone_relativo, pack_valido, limpar_effects=True)
    system = doc.setdefault("system", {})
    if isinstance(system.get("equipado2"), dict):
        system["equipado2"]["type"] = "hand"
    return doc


def handle_poder(
    doc: dict[str, Any],
    entrada: dict[str, Any],
    ia: dict[str, Any],
    icone_relativo: str,
    pack_valido: str,
) -> dict[str, Any]:
    doc["type"] = "poder"
    _montar_item_padrao(doc, entrada, ia, icone_relativo, pack_valido, limpar_effects=True)
    system = doc.setdefault("system", {})
    system["tipo"] = system.get("tipo") or "geral"
    # Limpa subtipo herdado de templates de exemplo (ex.: "Capangas")
    system["subtipo"] = ""
    return doc


def handle_magia(
    doc: dict[str, Any],
    entrada: dict[str, Any],
    ia: dict[str, Any],
    icone_relativo: str,
    pack_valido: str,
) -> dict[str, Any]:
    doc["type"] = "magia"
    _montar_item_padrao(doc, entrada, ia, icone_relativo, pack_valido, limpar_effects=False)
    system = doc.setdefault("system", {})
    system.setdefault("circulo", 1)
    system.setdefault("tipo", "uni")
    return doc


def handle_classe_ou_raca(
    doc: dict[str, Any],
    entrada: dict[str, Any],
    ia: dict[str, Any],
    icone_relativo: str,
    pack_valido: str,
) -> dict[str, Any]:
    return _montar_item_padrao(doc, entrada, ia, icone_relativo, pack_valido, limpar_effects=False)


def handle_ator(
    doc: dict[str, Any],
    entrada: dict[str, Any],
    ia: dict[str, Any],
    icone_relativo: str,
    pack_valido: str,
) -> dict[str, Any]:
    doc["img"] = icone_relativo
    system = doc.setdefault("system", {})
    detalhes = system.setdefault("detalhes", {})
    bio = detalhes.setdefault("biography", {})
    texto_original = str(entrada.get("texto_limpo", "")).strip()
    bio["value"] = _texto_limpo_para_html(texto_original) if texto_original else ""
    doc.setdefault("flags", {})["t20-automatized"] = {
        "resumo_mecanico": _formatar_resumo_legivel(ia.get("resumo_mecanico", "")),
        "efeitos_sugeridos": sanear_efeitos_sugeridos(ia.get("efeitos_sugeridos", [])),
        "pack_sugerido": pack_valido,
    }
    return doc


def handle_active_effect(
    doc: dict[str, Any],
    entrada: dict[str, Any],
    ia: dict[str, Any],
    icone_relativo: str,
    pack_valido: str,
) -> dict[str, Any]:
    """Monta ActiveEffect no schema nativo do Foundry VTT v14 (tormenta20 v1.6.7: type='base', system.changes)."""
    doc["type"] = "base"
    doc["img"] = icone_relativo or doc.get("img") or "icons/svg/aura.svg"
    texto_original = str(entrada.get("texto_limpo", "")).strip()
    html_desc = _anexar_html_tabelas(_texto_limpo_para_html(texto_original), entrada.get("tabelas", []))
    doc["description"] = html_desc

    efeitos = sanear_efeitos_sugeridos(ia.get("efeitos_sugeridos", []))
    changes_v14: list[dict[str, Any]] = []
    for ef in efeitos:
        if ef["modo"] in {"add", "override"} and ef["chave"] and ef["valor"]:
            changes_v14.append({
                "key": ef["chave"],
                "type": ef["modo"],
                "value": ef["valor"].replace(",", ".").lstrip("+"),
                "phase": "initial",
            })

    system = doc.setdefault("system", {})
    system["changes"] = changes_v14
    doc.setdefault("transfer", True)
    doc["disabled"] = False
    doc.setdefault("flags", {})["t20-automatized"] = {
        "resumo_mecanico": _formatar_resumo_legivel(ia.get("resumo_mecanico", "")),
        "efeitos_sugeridos": efeitos,
        "pack_sugerido": pack_valido,
    }
    return doc


def handle_hazard(
    doc: dict[str, Any],
    entrada: dict[str, Any],
    ia: dict[str, Any],
    icone_relativo: str,
    pack_valido: str,
) -> dict[str, Any]:
    """Monta Actor de Perigo Complexo (type='hazard') no schema oficial tormenta20 v1.6.7."""
    doc["type"] = "hazard"
    doc["img"] = icone_relativo or "icons/svg/hazard.svg"
    system = doc.setdefault("system", {})
    attrs = system.setdefault("attributes", {})
    attrs.setdefault("nd", str(entrada.get("nd") or ia.get("nd") or "1"))
    detalhes = system.setdefault("detalhes", {})
    texto_original = str(entrada.get("texto_limpo", "")).strip()
    html_desc = _texto_limpo_para_html(texto_original) if texto_original else ""
    detalhes.setdefault("goal", str(ia.get("objetivo", "")))
    detalhes["effects"] = str(ia.get("efeitos_perigo", "")) or html_desc
    detalhes.setdefault("actions", str(ia.get("acoes_perigo", "")))
    doc.setdefault("prototypeToken", {"actorLink": False, "disposition": -1})
    doc.setdefault("flags", {})["t20-automatized"] = {
        "resumo_mecanico": _formatar_resumo_legivel(ia.get("resumo_mecanico", "")),
        "efeitos_sugeridos": sanear_efeitos_sugeridos(ia.get("efeitos_sugeridos", [])),
        "pack_sugerido": pack_valido,
    }
    return doc


HandlerFn = Callable[[dict[str, Any], dict[str, Any], dict[str, Any], str, str], dict[str, Any]]

HANDLERS_POR_TIPO: dict[str, HandlerFn] = {
    "journalentry": handle_journal_entry,
    "activeeffect": handle_active_effect,
    "efeito": handle_active_effect,
    "base": handle_active_effect,
    "equipamento": handle_equipamento,
    "consumivel": handle_consumivel,
    "arma": handle_arma,
    "poder": handle_poder,
    "magia": handle_magia,
    "classe": handle_classe_ou_raca,
    "race": handle_classe_ou_raca,
    "raca": handle_classe_ou_raca,
    "npc": handle_ator,
    "simple": handle_ator,
    "character": handle_ator,
    "hazard": handle_hazard,
    "perigo": handle_hazard,
}


def montar_documento_foundry(
    entrada: dict[str, Any],
    ia: dict[str, Any],
    icone_relativo: str,
    indice_templates: dict[tuple[str, str], dict[str, Any]],
    tipo_padrao: str = DEFAULT_FOUNDRY_TYPE,
    pack_padrao: str = DEFAULT_PACK,
    subtipo_caso: str = "",
    chaves_cli: list[str] | None = None,
    packs_validos: set[str] | None = None,
    pasta_mundo: str = "",
) -> dict[str, Any]:
    tipo_padrao_limpo = str(tipo_padrao or DEFAULT_FOUNDRY_TYPE).strip()
    tipo_ia = str(ia.get("tipo_foundry") or "").strip()

    if tipo_padrao_limpo.lower() == "auto":
        tipo_escolhido = tipo_ia if tipo_ia.lower() in HANDLERS_POR_TIPO else DEFAULT_FOUNDRY_TYPE
    else:
        tipo_escolhido = tipo_padrao_limpo

    pack_fallback = str(pack_padrao or DEFAULT_PACK).strip()
    pack_ia = str(ia.get("pack_sugerido") or "").strip()
    if pack_fallback.lower() == "auto":
        if packs_validos:
            pack_valido = pack_ia if pack_ia in packs_validos else DEFAULT_PACK
        else:
            pack_valido = pack_ia or DEFAULT_PACK
    else:
        pack_valido = pack_fallback

    doc = selecionar_template(indice_templates, tipo_escolhido, subtipo=subtipo_caso)
    doc.pop("_id", None)
    doc.pop("_stats", None)
    doc["folder"] = None
    doc["name"] = normalizar_nome_registro(entrada.get("nome", doc.get("name", "")))

    handler = HANDLERS_POR_TIPO.get(tipo_escolhido.lower(), handle_journal_entry)
    doc = handler(doc, entrada, ia, icone_relativo, pack_valido)

    if tipo_escolhido.lower() == "poder" and subtipo_caso and subtipo_caso.strip():
        sub_limpo = subtipo_caso.strip()
        system_poder = doc.setdefault("system", {})
        if sub_limpo.lower() in TIPOS_PODER_T20:
            system_poder["tipo"] = sub_limpo.lower()
            system_poder["subtipo"] = ""
        else:
            system_poder["tipo"] = "geral"
            system_poder["subtipo"] = sub_limpo

    flags_mod = doc.setdefault("flags", {}).setdefault("t20-automatized", {})
    if pasta_mundo:
        flags_mod["pasta_mundo"] = pasta_mundo
    elif entrada.get("categoria"):
        flags_mod.setdefault("pasta_mundo", str(entrada["categoria"]).strip())

    if chaves_cli:
        aplicar_chaves_informadas(doc, chaves_cli, ia)

    return doc