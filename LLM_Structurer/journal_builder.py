"""
Consolidação de JournalEntry multipágina (regras + tabelas dedicadas) e mesclagem ordenada de fatias.

Módulo extraído de `LLM_Structurer/structurer.py`.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any


def consolidar_journals_multipagina(
    itens_foundry: list[dict[str, Any]],
    titulo_journal: str,
    pack_padrao: str,
    pasta_mundo: str = "",
) -> list[dict[str, Any]]:
    """
    Consolida múltiplos JournalEntry de uma mesma seção em:
      1. 1 JournalEntry multi-página de Regras/Texto limpo (sem tabelas embutidas fora de lugar)
      2. 1 JournalEntry separado `<Título> — Tabelas` contendo TODAS as tabelas extraídas,
         saneadas e deduplicadas (sem perda e sem ruído).
    """
    if not itens_foundry:
        return itens_foundry
    if not all(str(d.get("type", "")).lower() == "journalentry" for d in itens_foundry):
        return itens_foundry
    if len(itens_foundry) == 1:
        tabs_unico = ((itens_foundry[0].get("flags") or {}).get("t20-automatized") or {}).get("tabelas") or []
        if not tabs_unico:
            return itens_foundry

    if pack_padrao == "regras-efeitos-extras" and pasta_mundo and not pasta_mundo.lower().startswith("regras"):
        pasta_mundo = f"Regras / {pasta_mundo}"

    paginas_regras: list[dict[str, Any]] = []
    paginas_tabelas: list[dict[str, Any]] = []
    tabelas_todas: list[Any] = []
    html_tabelas_vistos: set[str] = set()

    for doc in itens_foundry:
        nome_doc = str(doc.get("name", "")).strip()
        pages = doc.get("pages") or []
        conteudo = str(pages[0].get("text", {}).get("content", "")).strip() if pages else ""
        flags_t20 = (doc.get("flags") or {}).get("t20-automatized") or {}
        tabs_doc = flags_t20.get("tabelas") if isinstance(flags_t20.get("tabelas"), list) else []

        eh_tabela_avulsa = bool(re.match(r"^Tabela\s+\d", nome_doc, re.IGNORECASE))
        tem_html_tabela = "<table" in conteudo.lower()
        if eh_tabela_avulsa and (tem_html_tabela or tabs_doc):
            if tabs_doc and len(tabs_doc) > 1:
                for idx_t, tab in enumerate(tabs_doc, start=1):
                    if not isinstance(tab, dict):
                        continue
                    html_tab = str(tab.get("html", "")).strip()
                    if not html_tab:
                        continue
                    assinatura = re.sub(r"\s+", " ", html_tab)
                    if assinatura in html_tabelas_vistos:
                        continue
                    html_tabelas_vistos.add(assinatura)
                    tabelas_todas.append(tab)
                    cab_preview = ", ".join(str(c).strip() for c in (tab.get("cabecalhos") or [])[:3] if str(c).strip())
                    titulo_t = f"{nome_doc} — Tabela {idx_t}" if idx_t < len(tabs_doc) else nome_doc
                    if cab_preview and len(titulo_t) < 60:
                        titulo_t = f"{titulo_t} [{cab_preview[:40]}]"
                    paginas_tabelas.append(
                        {
                            "name": titulo_t,
                            "type": "text",
                            "title": {"show": True, "level": 1},
                            "text": {"format": 1, "content": html_tab},
                        }
                    )
            else:
                if tem_html_tabela:
                    assinatura = re.sub(r"\s+", " ", conteudo)
                    if assinatura not in html_tabelas_vistos:
                        html_tabelas_vistos.add(assinatura)
                        paginas_tabelas.append(
                            {
                                "name": nome_doc,
                                "type": "text",
                                "title": {"show": True, "level": 1},
                                "text": {"format": 1, "content": conteudo},
                            }
                        )
                for tab in tabs_doc:
                    if isinstance(tab, dict):
                        h_t = re.sub(r"\s+", " ", str(tab.get("html", "")).strip())
                        if h_t:
                            html_tabelas_vistos.add(h_t)
                        tabelas_todas.append(tab)
            continue

        for idx_t, tab in enumerate(tabs_doc, start=1):
            if not isinstance(tab, dict):
                continue
            html_tab = str(tab.get("html", "")).strip()
            if not html_tab:
                continue
            assinatura = re.sub(r"\s+", " ", html_tab)
            if assinatura in html_tabelas_vistos:
                continue
            html_tabelas_vistos.add(assinatura)
            tabelas_todas.append(tab)
            titulo_explicito = str(tab.get("titulo", "") or "").strip()
            pag_num = tab.get("pagina")
            cab_preview = ", ".join(str(c).strip() for c in (tab.get("cabecalhos") or [])[:3] if str(c).strip())
            sufixo_pag = f" (p. {pag_num})" if pag_num else ""
            if titulo_explicito:
                titulo_tab = titulo_explicito
            else:
                titulo_tab = f"{nome_doc} — Tabela {idx_t}{sufixo_pag}" if nome_doc else f"Tabela {len(paginas_tabelas) + 1}{sufixo_pag}"
                if cab_preview and len(titulo_tab) < 60:
                    titulo_tab = f"{titulo_tab} [{cab_preview[:40]}]"
            paginas_tabelas.append(
                {
                    "name": titulo_tab,
                    "type": "text",
                    "title": {"show": True, "level": 1},
                    "text": {"format": 1, "content": html_tab},
                }
            )

        texto_plano = re.sub(r"<[^>]+>", "", conteudo).strip()
        if not texto_plano:
            continue
        if len(texto_plano) < 35 and len(nome_doc) > 45 and nome_doc[:20].lower() in nome_doc[20:].lower():
            continue

        paginas_regras.append(
            {
                "name": nome_doc or titulo_journal,
                "type": "text",
                "title": {"show": True, "level": 1},
                "text": {"format": 1, "content": conteudo},
            }
        )

    doc_regras: dict[str, Any] = {
        "name": titulo_journal,
        "type": "JournalEntry",
        "system": {},
        "effects": [],
        "flags": {
            "t20-automatized": {
                "resumo_mecanico": "",
                "efeitos_sugeridos": [],
                "tabelas": [],
                "icone_sugerido": "",
                "pack_sugerido": pack_padrao,
                **({"pasta_mundo": pasta_mundo} if pasta_mundo else {}),
            }
        },
        "folder": None,
        "pages": paginas_regras,
    }

    saida: list[dict[str, Any]] = [doc_regras]
    if paginas_tabelas:
        doc_tabelas: dict[str, Any] = {
            "name": f"{titulo_journal} — Tabelas",
            "type": "JournalEntry",
            "system": {},
            "effects": [],
            "flags": {
                "t20-automatized": {
                    "resumo_mecanico": f"Tabelas extraídas de {titulo_journal} ({len(paginas_tabelas)} tabela(s)).",
                    "efeitos_sugeridos": [],
                    "tabelas": tabelas_todas,
                    "icone_sugerido": "",
                    "pack_sugerido": pack_padrao,
                    **({"pasta_mundo": pasta_mundo} if pasta_mundo else {}),
                }
            },
            "folder": None,
            "pages": paginas_tabelas,
        }
        saida.append(doc_tabelas)

    return saida


def _chave_ordenacao_fatia(caminho: Path, stem_limpo: str) -> tuple[int, int, str]:
    """Ordena arquivos fatiados pelo índice inicial numérico (ex.: _0_31 antes de _32_63)."""
    match = re.search(rf"_{re.escape(stem_limpo)}_(\d+)_(\d+)\.json$", caminho.name)
    if match:
        return (0, int(match.group(1)), caminho.name)
    return (1, 10**9, caminho.name)


def consolidar_arquivos_fatiados_ordenado(
    foundry_dir: Path,
    fila_dir: Path,
    stem_limpo: str,
    ordem_nomes: list[str] | None = None,
) -> None:
    """Mescla fatias respeitando a ordem numérica das fatias e, se disponível, a ordem do .jsonl."""
    foundry_consolidado = foundry_dir / f"foundry_{stem_limpo}.json"
    fila_consolidada = fila_dir / f"fila_imagens_{stem_limpo}.json"

    mapa_foundry: dict[str, dict[str, Any]] = {}
    mapa_fila: dict[str, dict[str, Any]] = {}

    arqs_foundry = sorted(
        foundry_dir.glob(f"foundry_{stem_limpo}_*.json"),
        key=lambda p: _chave_ordenacao_fatia(p, stem_limpo),
    )
    for arq in arqs_foundry:
        try:
            dados = json.loads(arq.read_text(encoding="utf-8"))
            if isinstance(dados, list):
                for item in dados:
                    if isinstance(item, dict) and item.get("name"):
                        mapa_foundry[str(item["name"])] = item
        except Exception:
            continue

    arqs_fila = sorted(
        fila_dir.glob(f"fila_imagens_{stem_limpo}_*.json"),
        key=lambda p: _chave_ordenacao_fatia(p, stem_limpo),
    )
    for arq in arqs_fila:
        try:
            dados = json.loads(arq.read_text(encoding="utf-8"))
            if isinstance(dados, list):
                for item in dados:
                    if isinstance(item, dict) and item.get("nome"):
                        mapa_fila[str(item["nome"])] = item
        except Exception:
            continue

    if ordem_nomes:
        posicao = {nome: idx for idx, nome in enumerate(ordem_nomes)}
        lista_foundry = sorted(
            mapa_foundry.values(),
            key=lambda it: posicao.get(str(it.get("name", "")), 10**9),
        )
        lista_fila = sorted(
            mapa_fila.values(),
            key=lambda it: posicao.get(str(it.get("nome", "")), 10**9),
        )
    else:
        lista_foundry = list(mapa_foundry.values())
        lista_fila = list(mapa_fila.values())

    if lista_foundry:
        foundry_consolidado.write_text(
            json.dumps(lista_foundry, ensure_ascii=False, indent=2), encoding="utf-8"
        )
    if lista_fila:
        fila_consolidada.write_text(
            json.dumps(lista_fila, ensure_ascii=False, indent=2), encoding="utf-8"
        )
