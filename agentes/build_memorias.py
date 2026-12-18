"""Gerador determinístico de memórias/catálogos para os agentes especializados:
- agentes/memoria_t20_rules.json + agentes/memoria_t20_rules.md  (t20-rules-architect)
- agentes/memoria_foundry_t20.json + agentes/memoria_foundry_t20.md (t20-foundry-rules-architect)

Indexa todos os PDFs em Data_Extract/data/ (TOC completo + todas as Tabelas numeradas)
e consolida os catálogos JSON do projeto + schemas do sistema tormenta20 (Foundry VTT v14).
Usa apenas caminhos relativos.

Uso:
    python .\\agentes\\build_memorias.py
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import fitz

PROJECT_ROOT = Path(__file__).resolve().parent.parent
PDF_DIR = PROJECT_ROOT / "Data_Extract" / "data"
PARASITA_DATA = PROJECT_ROOT / "parasita_aleatorio" / "data"
TEMPLATES_DIR = PROJECT_ROOT / "templates_e_regras"
AGENTES_DIR = PROJECT_ROOT / "agentes"

TABELA_RE = re.compile(r"^\s*(Tabela\s+[A-Z0-9]+[-–]\d+\s*[:–-]?\s*[^\n]{0,90})", re.I)


def indexar_todos_pdfs() -> list[dict[str, Any]]:
    livros: list[dict[str, Any]] = []
    for pdf_path in sorted(PDF_DIR.glob("*.pdf")):
        doc = fitz.open(pdf_path)
        try:
            toc_raw = doc.get_toc()
            toc_limpo = [
                {"nivel": lvl, "titulo": " ".join(title.split()), "pagina_pdf": page}
                for lvl, title, page in toc_raw
                if page > 0 and title.strip()
            ]
            # Extrai todas as tabelas numeradas (Tabela X-Y: ...)
            tabelas: list[dict[str, Any]] = []
            vistas: set[tuple[int, str]] = set()
            for idx in range(len(doc)):
                txt = doc[idx].get_text("text")
                for line in txt.splitlines():
                    m = TABELA_RE.match(line.strip())
                    if m:
                        titulo_tab = " ".join(m.group(1).split())
                        chave = (idx + 1, titulo_tab.lower()[:40])
                        if chave not in vistas:
                            vistas.add(chave)
                            tabelas.append({"pagina_pdf": idx + 1, "titulo": titulo_tab})

            # Se o PDF não tiver TOC (ex: Guia de NPCs), extrai títulos de página/seção principais
            if not toc_limpo:
                for idx in range(len(doc)):
                    linhas = [l.strip() for l in doc[idx].get_text("text").splitlines() if l.strip()]
                    if linhas:
                        toc_limpo.append({"nivel": 1, "titulo": linhas[0][:80], "pagina_pdf": idx + 1})

            livros.append({
                "arquivo": pdf_path.name,
                "caminho_relativo": f"Data_Extract/data/{pdf_path.name}",
                "total_paginas": len(doc),
                "total_toc": len(toc_limpo),
                "total_tabelas": len(tabelas),
                "toc": toc_limpo,
                "tabelas": tabelas,
            })
        finally:
            doc.close()
    return livros


def resumir_catalogos_parasita() -> dict[str, Any]:
    resumo: dict[str, Any] = {}
    for nome in [
        "classes_progressao.json",
        "classes_especiais.json",
        "racas_especiais.json",
        "origens.json",
        "divindades.json",
        "prerequisitos_poderes.json",
        "tesouros.json",
        "chaves_efeitos_t20.json",
    ]:
        p = PARASITA_DATA / nome
        if not p.exists():
            continue
        dados = json.loads(p.read_text(encoding="utf-8"))
        info: dict[str, Any] = {"caminho": f"parasita_aleatorio/data/{nome}"}
        if isinstance(dados, dict):
            info["chaves_raiz"] = list(dados.keys())
            for k, v in dados.items():
                if isinstance(v, (list, dict)) and k != "meta":
                    info[f"qtd_{k}"] = len(v)
        elif isinstance(dados, list):
            info["qtd_itens"] = len(dados)
        resumo[nome] = info
    return resumo


def gerar_memoria_t20_rules(livros: list[dict[str, Any]], catalogos: dict[str, Any]) -> None:
    json_path = AGENTES_DIR / "memoria_t20_rules.json"
    md_path = AGENTES_DIR / "memoria_t20_rules.md"

    payload = {
        "meta": {
            "agente": "t20-rules-architect",
            "descricao": "Catálogo/memória completa de todos os 9 PDFs oficiais em Data_Extract/data/ e dos catálogos determinísticos de regras T20.",
            "regra_uso": "Consulte este arquivo e os catálogos em parasita_aleatorio/data/ PRIMEIRO. Só abra os PDFs em Data_Extract/data/ em última instância, indo direto na pagina_pdf indexada.",
        },
        "catalogos_deterministas": catalogos,
        "livros": livros,
    }
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    linhas: list[str] = [
        "# Memória & Catálogo de Regras T20 (`t20-rules-architect`)",
        "",
        "> **Protocolo de Consulta Rápida:** Consulte **primeiro** esta memória, o índice completo em `agentes/memoria_t20_rules.json` e os catálogos em `parasita_aleatorio/data/*.json`. **Só abra PDFs em `Data_Extract/data/` em última instância**, saltando diretamente para a `pagina_pdf` listada abaixo.",
        "",
        "## 1. Catálogos Determinísticos Já Extraídos (`parasita_aleatorio/data/`)",
        "",
        "| Catálogo | Caminho Relativo | Conteúdo Principal |",
        "| :--- | :--- | :--- |",
        "| Progressão de Classes | `parasita_aleatorio/data/classes_progressao.json` | 31 classes × 20 níveis, proficiências (incl. variantes) e habilidades obrigatórias |",
        "| Classes Especiais & Conjuração | `parasita_aleatorio/data/classes_especiais.json` | Regras de magias por classe (Arcanista, Bardo, Clérigo, Druida, Frade, Necromante, etc.) + 4 Linhagens base do Feiticeiro + Caminhos |",
        "| Raças Especiais | `parasita_aleatorio/data/racas_especiais.json` | Humano Versátil, Meio-Elfo Ambição Herdada, Lefou, Osteon, Kliren, Golem Base vs Expandido (Chassi Mashin), Kallyanach, Kobolds, Vampiro, Duende, Qareen, Sereia/Tritão, Sílfide, Dahllan |",
        "| Origens | `parasita_aleatorio/data/origens.json` | 135 origens (Básico, Heróis de Arton, Atlas de Arton, DB 233 Ubani) |",
        "| Divindades | `parasita_aleatorio/data/divindades.json` | 20 Deuses Maiores + Deuses Menores + Deuses Antigos/Mortos e Poderes Concedidos |",
        "| Pré-requisitos de Poderes | `parasita_aleatorio/data/prerequisitos_poderes.json` | 971 poderes únicos e 506 pré-requisitos estruturados (atributos, nível, perícias, proficiências, círculo, poderes) |",
        "| Tabelas de Tesouros | `parasita_aleatorio/data/tesouros.json` | Tabelas 8-1 a 8-15 completas (ND 1/4–20, Riquezas, Diversos, Equipamentos, Melhorias, Poções, Encantos, Itens Específicos, Acessórios Menores/Médios/Maiores) |",
        "",
        "## 2. Biblioteca Oficial Indexada (`Data_Extract/data/` — 9 PDFs)",
        "",
        "| Livro (PDF) | Páginas | Entradas TOC | Tabelas Numeradas | Escopo Mecânico |",
        "| :--- | ---: | ---: | ---: | :--- |",
    ]

    escopos = {
        "Ameacas-de-Arton-v1.0-17-11-2023.pdf": "Ameaças, regras de criação/adaptação de criaturas, recompensas por vários inimigos (p.378), novos equipamentos, itens superiores (p.401) e mágicos (p.404)",
        "Atlas-de-Arton-v1.0-17-11-2023.pdf": "Geografia, reinos, linha do tempo e Origens Regionais (p.470–479)",
        "DB-233-20261124-U4B1N444-1-001.pdf": "Ancestral Ubani: origens regionais (p.20–21), classe Místico (p.24–25) e Supremo Tribunal Regreiro (p.44)",
        "jamboeditora-t20-guia-de-npcs-1.1.pdf": "Fichas prontas de NPCs e aliados/ameaças urbanas",
        "T20-Basico29092026-v1.3.pdf": "Core T20 Jogo do Ano: Criação (Atributos, Raças, Classes, Origens, Divindades), Perícias, Poderes, Equipamentos/Superiores, Magias, Combate, Recompensas & Tesouros (p.330–355)",
        "T20-Bestiario-de-Arton-v1.1.pdf": "Regras de Criaturas (p.11–22) e fichas de monstros/ameaças (p.23–194)",
        "T20-Deuses-de-Arton-v1-1.pdf": "Classe Frade (p.38–40), Novos Poderes Concedidos (p.43), Deuses Antigos/Mortos, Itens Superiores (p.56) e Divindades do Panteão",
        "T20-Guia-de-Deuses-Menores-v1-1.pdf": "Regras de Devotos de Deuses Menores (p.6: 1 poder + PM = 1 + status divino p/ classes divinas) e catálogo de Deuses Menores",
        "T20-Herois-de-Arton-v1-1.pdf": "Novas Raças (p.10), Treinador (p.18), Classes Variantes (p.24–45), Origens Especiais (p.48–53), Distinções, Itens Superiores (p.241), Mágicos (p.258) e Regras Opcionais (Cap. 4)",
    }

    for liv in livros:
        linhas.append(
            f"| `{liv['arquivo']}` | {liv['total_paginas']} | {liv['total_toc']} | {liv['total_tabelas']} | {escopos.get(liv['arquivo'], 'Suplemento oficial T20')} |"
        )

    linhas.append("")
    linhas.append("## 3. Índice de Capítulos e Seções-Chave por Livro (página PDF exata)")
    linhas.append("")

    for liv in livros:
        linhas.append(f"### `{liv['arquivo']}` ({liv['total_paginas']} pgs)")
        # Mostra TOC nível 1 e 2 (limitado para manter o .md enxuto; TOC completo está no .json)
        principais = [t for t in liv["toc"] if t["nivel"] <= 2]
        if len(principais) > 35:
            principais = [t for t in liv["toc"] if t["nivel"] == 1]
        for t in principais[:40]:
            indent = "  " * max(0, t["nivel"] - 1)
            linhas.append(f"{indent}- **p.{t['pagina_pdf']}**: {t['titulo']}")
        if liv["tabelas"]:
            tabs_resumo = ", ".join(f"p.{tb['pagina_pdf']} {tb['titulo'][:45]}" for tb in liv["tabelas"][:12])
            extra = f" *(+{len(liv['tabelas']) - 12} tabelas em `memoria_t20_rules.json`)*" if len(liv["tabelas"]) > 12 else ""
            linhas.append(f"- **Tabelas principais:** {tabs_resumo}{extra}")
        linhas.append("")

    md_path.write_text("\n".join(linhas), encoding="utf-8")
    print(f"[OK] Memória t20-rules-architect gerada: {json_path.name} + {md_path.name}")


def gerar_memoria_foundry_t20(catalogos: dict[str, Any]) -> None:
    json_path = AGENTES_DIR / "memoria_foundry_t20.json"
    md_path = AGENTES_DIR / "memoria_foundry_t20.md"

    chaves_path = PARASITA_DATA / "chaves_efeitos_t20.json"
    chaves_data = json.loads(chaves_path.read_text(encoding="utf-8")) if chaves_path.exists() else {}
    resumo_tpl_path = TEMPLATES_DIR / "resumo_templates.json"
    resumo_tpl = json.loads(resumo_tpl_path.read_text(encoding="utf-8")) if resumo_tpl_path.exists() else {}

    payload = {
        "meta": {
            "agente": "t20-foundry-rules-architect",
            "foundry_vtt": "v14",
            "sistema": "tormenta20 v1.6.7",
            "modulo_extras": "t20-extras v1.0.0",
            "regra_uso": "Consulte esta memória, parasita_aleatorio/data/chaves_efeitos_t20.json e templates_e_regras/resumo_templates.json PRIMEIRO. Só inspecione o diretório local do Foundry em última instância.",
        },
        "packs_sistema_tormenta20": [
            {"id": "tormenta20.racas", "type": "Item", "label": "Raças"},
            {"id": "tormenta20.classes", "type": "Item", "label": "Classes"},
            {"id": "tormenta20.poderes", "type": "Item", "label": "Poderes"},
            {"id": "tormenta20.equipamentos", "type": "Item", "label": "Equipamentos"},
            {"id": "tormenta20.equipamentos-magicos", "type": "Item", "label": "Itens Mágicos"},
            {"id": "tormenta20.magias", "type": "Item", "label": "Magias"},
            {"id": "tormenta20.habilidades-de-criaturas", "type": "Item", "label": "Habilidades de Criaturas"},
            {"id": "tormenta20.pocoes", "type": "Item", "label": "Poções"},
            {"id": "tormenta20.parceiros", "type": "Item", "label": "Parceiros"},
            {"id": "tormenta20.ameacas", "type": "Actor", "label": "Ameaças"},
            {"id": "tormenta20.convocacoes", "type": "Actor", "label": "Convocações"},
            {"id": "tormenta20.basico", "type": "JournalEntry", "label": "Livro Básico"},
            {"id": "tormenta20.tabelas-de-tesouro", "type": "RollTable", "label": "Tabelas de Tesouro"},
            {"id": "tormenta20.macros", "type": "Macro", "label": "Macros"},
            {"id": "tormenta20.efeitos", "type": "ActiveEffect", "label": "Efeitos"},
        ],
        "packs_modulo_t20_extras": [
            {"id": "t20-extras.classe-extras", "type": "Item"},
            {"id": "t20-extras.magias-extras", "type": "Item"},
            {"id": "t20-extras.poderes-extras", "type": "Item"},
            {"id": "t20-extras.raca-extras", "type": "Item"},
            {"id": "t20-extras.regras-efeitos-extras", "type": "JournalEntry"},
            {"id": "t20-extras.equipamentos-extras", "type": "Item"},
            {"id": "t20-extras.convocacoes-extras", "type": "Actor"},
            {"id": "t20-extras.itens-magicos-extras", "type": "Item"},
            {"id": "t20-extras.parceiros-extras", "type": "Item"},
            {"id": "t20-extras.melhorias-encantos-extras", "type": "ActiveEffect"},
            {"id": "t20-extras.songs-extras", "type": "Playlist"},
            {"id": "t20-extras.macros-extras", "type": "Macro"},
            {"id": "t20-extras.ameacas-extras", "type": "Actor"},
        ],
        "document_types": {
            "Actor": ["character", "npc", "simple", "bases", "hazard"],
            "Item": ["arma", "equipamento", "classe", "comodo", "consumivel", "magia", "mobilia", "poder", "race", "tesouro"],
        },
        "game_settings_nativas_tormenta20": [
            "UsageConfig", "autoCollapseItemCards", "automaticManaSpend", "carryWeight",
            "currencyWeight", "disableExperience", "disableJournal", "drawRanges",
            "enableLanguages", "equipmentSlots", "experimentalAuras", "foeSheetCompactSpell",
            "gameSystem", "invertUsageConfig", "lancinatingVersion", "lightFinesseWeapons",
            "limitedSheet", "openRaces", "progressiveDefense", "segmentedScene",
            "showDamageCards", "showFoeDc", "showStatusCards", "systemMigrationVersion",
        ],
        "schema_v14_resumo": {
            "active_effect": {
                "type": "base",
                "changes_path": "system.changes",
                "change_fields": {"key": "string", "type": "add|override|custom|multiply|upgrade|downgrade", "value": "string", "phase": "initial", "priority": "number|null"},
                "onuse_flag": "flags.tormenta20.onuse",
            },
            "npc_tesouro": {
                "nd_path": "system.attributes.nd",
                "tesouro_texto_path": "system.detalhes.tesouro",
                "dinheiro_path": "system.dinheiro (tc=Cobre, tp=Prata/T$, to=Ouro, tl=Platina)",
                "item_tesouro_type": "tesouro",
                "pack_tabelas": "tormenta20.tabelas-de-tesouro",
            },
            "token_v14": {
                "movement_action": "prototypeToken.movementAction = 'walk'",
                "sight": "prototypeToken.sight (enabled, range, visionMode)",
                "scene_grid_t20": "grid.distance = 1.5, grid.units = 'm'",
                "scene_darkness": "environment.darknessLevel",
            },
        },
        "estatisticas_chaves_e_templates": {
            "total_chaves_oficiais": len(chaves_data.get("chaves_ator", [])) + len(chaves_data.get("chaves_item", [])) + len(chaves_data.get("chaves_melhorias_encantos", [])),
            "total_templates_inspecionados": resumo_tpl.get("total_arquivos", 0),
            "tipos_de_item_nos_templates": resumo_tpl.get("tipos_de_item", {}),
            "catalogos_parasita": catalogos,
        },
    }
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    md_lines = [
        "# Memória Técnica Foundry VTT v14 + `tormenta20` (`t20-foundry-rules-architect`)",
        "",
        "> **Protocolo de Consulta Rápida:** Consulte **primeiro** esta memória, `agentes/memoria_foundry_t20.json`, `parasita_aleatorio/data/chaves_efeitos_t20.json` e `templates_e_regras/resumo_templates.json`. Só inspecione a instalação local do Foundry em última instância.",
        "",
        "## 1. Ambiente Alvo",
        "- **Foundry VTT:** `v14` (`ApplicationV2`, `HandlebarsApplicationMixin`, `DialogV2`, `getHeaderControls*`)",
        "- **Sistema:** `tormenta20` `v1.6.7` (15 compêndios oficiais)",
        "- **Módulo:** `t20-extras` `v1.0.0` (13 compêndios extras) + assistente **ParasitaAleatório** (`parasita_aleatorio/`)",
        "",
        "## 2. Tipos de Documentos Oficiais (`tormenta20`)",
        "- **Actor:** `character`, `npc`, `simple`, `bases`, `hazard`",
        "- **Item:** `arma`, `equipamento`, `classe`, `comodo`, `consumivel`, `magia`, `mobilia`, `poder`, `race`, `tesouro`",
        "",
        "## 3. Schema Foundry VTT v14 — Active Effects, Ameaças/Tesouros, Tokens e Cenas",
        "- **ActiveEffect (v14):** `type: \"base\"`, mudanças em `system.changes[]` com `{ key, value, type: \"add\"|\"override\"|\"custom\", phase: \"initial\", priority }`. Flags em `flags.tormenta20.onuse`.",
        "- **Ameaças (`npc`) & Tesouros:**",
        "  - ND da criatura: `actor.system.attributes.nd` (`\"1/4\"`, `\"1/2\"`, `\"1\"`..`\"20\"`)",
        "  - Tipo de tesouro: `actor.system.detalhes.tesouro` (`\"Nenhum\"`, `\"Metade\"`, `\"Padrão\"`, `\"Dobro\"`, etc.)",
        "  - Moedas no Ator: `actor.system.dinheiro` (`{ tc, tp, to, tl }` — onde `tp` = T$ Tibares de Prata e `tl` = Platina)",
        "  - Item de riqueza/loot: `Item` com `type: \"tesouro\"` (`system.preco`, `system.espacos`, `system.qtd`, `system.description.value`)",
        "  - Compêndio nativo de tabelas: `tormenta20.tabelas-de-tesouro` (`RollTable`)",
        "- **Tokens (v14):** `prototypeToken.movementAction = \"walk\"`, `prototypeToken.sight` (`enabled`, `range`, `visionMode`), sincronização dinâmica com `actor.name`, `actor.img`, `system.tracos.tamanho` e sentidos.",
        "- **Cenas (v14):** `grid.distance = 1.5`, `grid.units = \"m\"`, iluminação em `environment.darknessLevel`.",
        "",
        "## 4. Game Settings Nativas Sincronizáveis (`tormenta20`)",
        "- `openRaces` (Raças Abertas), `lightFinesseWeapons` (Armas Leves e Ágeis), `progressiveDefense` (Defesa Épica), `lancinatingVersion` (Lancinante Revisado), `carryWeight`, `currencyWeight`, `equipmentSlots`, `automaticManaSpend`, `showFoeDc`.",
        "",
        "## 5. Compêndios Disponíveis (Leitura Apenas — Nunca Escrever em Compêndios!)",
        "- **Sistema (`tormenta20.*`):** `racas`, `classes`, `poderes`, `equipamentos`, `equipamentos-magicos`, `magias`, `habilidades-de-criaturas`, `pocoes`, `parceiros`, `ameacas`, `convocacoes`, `basico`, `tabelas-de-tesouro`, `macros`, `efeitos`.",
        "- **Módulo (`t20-extras.*`):** `classe-extras`, `magias-extras`, `poderes-extras`, `raca-extras`, `regras-efeitos-extras`, `equipamentos-extras`, `convocacoes-extras`, `itens-magicos-extras`, `parceiros-extras`, `melhorias-encantos-extras`, `songs-extras`, `macros-extras`, `ameacas-extras`.",
        "",
        "## 6. Referências de Chaves & Templates no Repositório",
        f"- **Chaves oficiais mapeadas:** `parasita_aleatorio/data/chaves_efeitos_t20.json` ({payload['estatisticas_chaves_e_templates']['total_chaves_oficiais']} chaves + 72 Melhorias/Materiais + 92 Encantos)",
        f"- **Templates inspecionados:** `templates_e_regras/resumo_templates.json` ({payload['estatisticas_chaves_e_templates']['total_templates_inspecionados']} arquivos)",
        "- **Base para `qwen2.5:3b`:** `templates_e_regras/regras/_base.md`",
        "- **Documentação in-game:** `templates_e_regras/templates/regras-efeitos-extras/fvtt-JournalEntry-sobre-o-sistema-no-foundry-E7v45YlQYn6BAxvI.json`",
        "",
    ]
    md_path.write_text("\n".join(md_lines), encoding="utf-8")
    print(f"[OK] Memória t20-foundry-rules-architect gerada: {json_path.name} + {md_path.name}")


def main() -> None:
    livros = indexar_todos_pdfs()
    catalogos = resumir_catalogos_parasita()
    gerar_memoria_t20_rules(livros, catalogos)
    gerar_memoria_foundry_t20(catalogos)


if __name__ == "__main__":
    main()
