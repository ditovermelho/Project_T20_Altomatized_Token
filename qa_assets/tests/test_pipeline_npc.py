"""
Suíte de testes de regressão Python para o pipeline T20 (Data_Extract + LLM_Structurer + qa_assets).

Garante que os bugs reais encontrados em produção NÃO voltem a ocorrer:
  1. Zero vazamento do template Aucharai ('abissal', itens residuais, ataques/perícias herdadas).
  2. Segmentação de statblocks em 2 colunas (prefixo ND colado, título de próxima coluna, destaques de chefes).
  3. Parsing de ataques com quebra de linha dentro de parênteses e múltiplos ataques separados em itens `arma`.
  4. Parsing de habilidades inline logo após 'Corpo a Corpo ...).' em itens `poder` + corte de 'Parceiro' no Tesouro.
  5. Casamento de tokens com apóstrofo tipográfico (Aquin'ne/T'Peel/Hallus'tir), consoante dobrada (Pakk->Pak) e família.
  6. Preservação de caminhos oficiais `Tokens/` e `Extraidas dos Livros/` no `--auto-corrigir`.
  7. Upgrades (materiais/melhorias/encantos) sem falsos positivos mundanos + ativação por PM em `validar_foundry.py`.
  8. Auditor local (`auditar_lote.py`) reprovando vazamentos de template Aucharai/abissal.
"""

from __future__ import annotations

import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))
if str(PROJECT_ROOT / "LLM_Structurer") not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT / "LLM_Structurer"))

from Data_Extract.navegador_pdf import registrar_lotes_manifesto, sugerir_lotes_balanceados
from Data_Extract.segmentador import segmentar_ameacas
from LLM_Structurer.compendium_dedup import filtrar_registros_novos, normalizar_chave_dedup
from LLM_Structurer.structurer import preencher_statblock_npc_cpu, resolver_pasta_por_subsecao, resolver_token_existente
from qa_assets.auditar_lote import auditar_arquivo_foundry
from qa_assets.upgrades_t20 import auto_aplicar_upgrades_item, verificar_upgrades_ausentes
from qa_assets.validar_foundry import (
    auto_configurar_efeitos_documento,
    auto_corrigir_arquivo,
    detectar_ativacao_pm_na_descricao,
)


def _mock_template_aucharai() -> dict:
    return {
        "name": "Aucharai",
        "type": "npc",
        "img": "icons/svg/mystery-man.svg",
        "system": {
            "detalhes": {
                "biography": {"value": "<p>Texto.</p>", "public": ""},
                "raca": "abissal",
                "tipo": "esp",
                "tesouro": "Padrão.",
                "ataquescac": "Duas espadas curtas +20 (2d6+18, 19).",
                "ataquesad": "",
            },
            "tracos": {
                "tamanho": "med",
                "resistencias": {
                    "acido": {"value": 0, "base": 0, "imunidade": True, "vulnerabilidade": False, "bonus": []},
                    "dano": {"value": 0, "base": 5, "imunidade": False, "vulnerabilidade": False, "bonus": []},
                },
                "ic": {"value": ["veneno", "envenenado"], "custom": ""},
            },
            "attributes": {
                "nd": "6",
                "cd": 24,
                "pv": {"value": 240, "min": 0, "max": 240, "temp": 0},
                "pm": {"value": 0, "min": 0, "max": 0, "temp": 0},
                "defesa": {"base": 21, "value": 10, "outros": 0, "pda": 0, "bonus": []},
                "sentidos": {"value": ["escuro"], "custom": ""},
                "movement": {k: {"base": 12 if k == "walk" else 0, "bonus": []} for k in ("walk", "fly", "swim", "climb", "burrow")},
            },
            "atributos": {k: {"value": 4} for k in ("for", "des", "con", "int", "sab", "car")},
            "pericias": {k: {"outros": 10, "treinado": True} for k in ("inic", "perc", "fort", "refl", "vont", "acro", "furt")},
        },
        "items": [
            {"name": "Duas espadas curtas", "type": "arma", "system": {"description": {"value": "<p>Aucharai</p>"}}},
            {"name": "Visão Abissal", "type": "poder", "system": {"description": {"value": "<p>O aucharai...</p>"}}},
        ],
        "effects": [{"name": "Efeito Residual"}],
    }


class TestPipelineRegressoes(unittest.TestCase):
    def test_reset_total_template_aucharai_sem_vazamento_abissal(self) -> None:
        doc = _mock_template_aucharai()
        doc["name"] = "Hiena"
        statblock = (
            "Hiena\n\nND 1\n\nAnimal Médio Iniciativa +5, Percepção +6, faro, visão na penumbra "
            "Defesa 14, Fort +9, Ref +6, Von +1 Pontos de Vida 17 Deslocamento 15m (10q)\n\n"
            "Corpo a Corpo Mordida +9 (1d6+7, x3). Derrubar (Livre) Mordida (teste +9). "
            "Oportunista A hiena recebe +2 em rolagens de dano contra inimigos.\n\n"
            "For 3, Des 3, Con 3, Int –4, Sab 2, Car –2\n\n"
            "Perícias Furtividade +5.\n"
            "Tesouro Nenhum. Parceiro A hiena é um parceiro especial."
        )
        preencher_statblock_npc_cpu(doc, statblock)

        self.assertEqual(doc["system"]["detalhes"]["tipo"], "ani")
        self.assertEqual(doc["system"]["detalhes"]["raca"], "")
        self.assertEqual(doc["system"]["attributes"]["nd"], "1")
        self.assertEqual(doc["system"]["attributes"]["pv"]["max"], 17)
        self.assertEqual(doc["system"]["attributes"]["defesa"]["base"], 11)  # 14 (PDF) - 3 (Des)
        self.assertEqual(doc["system"]["attributes"]["defesa"]["base"] + doc["system"]["atributos"]["des"]["value"], 14)
        self.assertEqual(doc["system"]["detalhes"]["tesouro"], "Nenhum.")
        self.assertEqual(doc["system"]["tracos"]["ic"]["value"], [])
        self.assertFalse(doc["system"]["tracos"]["resistencias"]["acido"]["imunidade"])
        self.assertEqual(doc["system"]["tracos"]["resistencias"]["dano"]["base"], 0)
        nomes_itens = [it["name"] for it in doc["items"]]
        self.assertNotIn("Duas espadas curtas", nomes_itens)
        self.assertNotIn("Visão Abissal", nomes_itens)
        self.assertIn("Mordida", nomes_itens)
        self.assertIn("Derrubar", nomes_itens)
        self.assertIn("Oportunista", nomes_itens)

    def test_ataque_com_quebra_linha_em_parenteses_e_subtipo_lefeu(self) -> None:
        doc = _mock_template_aucharai()
        doc["name"] = "Golem de Matéria Vermelha"
        statblock = (
            "Golem de Matéria Vermelha\n\nND 18\n\nConstruto (lefeu) Enorme Iniciativa +15, Percepção +20, visão no escuro "
            "Defesa 50, Fort +32, Ref +26, Von +18, redução de dano 20 Pontos de Vida 900 Deslocamento 9m (6q)\n\n"
            "Corpo a Corpo Duas pancadas +50 (3d10+30, x3, mais 2d6\n\nmatéria vermelha). "
            "Abraço Corrosivo (Livre) O golem cobre de ácido uma criatura.\n\n"
            "For 14, Des 2, Con 10, Int –4, Sab 0, Car –5\nTesouro Nenhum."
        )
        preencher_statblock_npc_cpu(doc, statblock)

        self.assertEqual(doc["system"]["detalhes"]["tipo"], "con")
        self.assertEqual(doc["system"]["detalhes"]["raca"], "lefeu")
        self.assertEqual(doc["system"]["tracos"]["resistencias"]["dano"]["base"], 20)
        armas = [it for it in doc["items"] if it["type"] == "arma"]
        poderes = [it for it in doc["items"] if it["type"] == "poder"]
        self.assertEqual(len(armas), 1)
        self.assertEqual(armas[0]["name"], "Duas pancadas")
        self.assertEqual(armas[0]["system"]["ataque"], 50)
        self.assertTrue(any(p["name"] == "Abraço Corrosivo" for p in poderes))

    def test_segmentar_ameacas_destaques_chefes_e_prefixo_nd(self) -> None:
        brutos = [
            {
                "pagina": 89,
                "texto_limpo": (
                    "Pamgra\n\nEspírito (elemental) Médio Iniciativa +7, Percepção +6 Defesa 31 Pontos de Vida 280\n"
                    "Tesouro Nenhum.\n\n"
                    "ND 7 Bando de Pamgras\n\nND 11\n\nEspírito (elemental) Grande Iniciativa +9, Percepção +8 Defesa 36 Pontos de Vida 400\n"
                    "Tesouro Nenhum."
                ),
                "destaques": [
                    {
                        "nome": "Sangue do Ayrrak ND 19",
                        "texto_limpo": "Humanoide (bugbear) Médio Iniciativa +21, Percepção +17 Defesa 59 Pontos de Vida 950\nTesouro Dobro.",
                    }
                ],
            }
        ]
        segs = segmentar_ameacas(brutos, "Lote Teste", "Ameaças de Arton")
        nomes = [s["nome"] for s in segs]
        self.assertEqual(nomes, ["Pamgra", "Bando de Pamgras", "Sangue do Ayrrak"])
        # Pamgra deve ter recuperado ND 7 do selo colado no próximo bloco
        self.assertIn("ND 7", segs[0]["texto_limpo"])
        self.assertIn("ND 19", segs[2]["texto_limpo"])

    def test_resolver_token_apostrofos_consoante_dobrada_e_sem_repeticao_indevida(self) -> None:
        indice = {
            "aquinne": "modules/t20-extras/img/Tokens/Token%20-%20Aquin%27ne.png",
            "tpeel": "modules/t20-extras/img/Tokens/Token%20-%20T%27peel.png",
            "hallustir": "modules/t20-extras/img/Tokens/Token%20C%20-%20Hallus%27tir.png",
            "pak": "modules/t20-extras/img/Tokens/Token%20-%20Pak.png",
            "raangoran": "modules/t20-extras/img/Tokens/Token%20G%20-%20Raangoran.png",
            "tarso": "modules/t20-extras/img/Tokens/Token%20C%20-%20Tarso.png",
            "cavalo": "modules/t20-extras/img/Tokens/Token%20G%20-%20Cavalo.png",
        }
        self.assertEqual(resolver_token_existente("Aquin’ne", indice), indice["aquinne"])
        self.assertEqual(resolver_token_existente("T’Peel", indice), indice["tpeel"])
        self.assertEqual(resolver_token_existente("Hallus’tir", indice), indice["hallustir"])
        self.assertEqual(resolver_token_existente("Pakk", indice), indice["pak"])
        self.assertEqual(resolver_token_existente("Raagoran", indice), indice["raangoran"])
        self.assertEqual(resolver_token_existente("Tarso, Dragão-Rei dos Mortos", indice), indice["tarso"])
        # Não deve repetir token genérico 'Cavalo' em variantes distintas
        self.assertIsNone(resolver_token_existente("Cavalo Glacial", indice))
        self.assertIsNone(resolver_token_existente("Cavalo Esqueleto", indice))

    def test_auto_corrigir_preserva_tokens_e_extraidas(self) -> None:
        doc = {
            "name": "Golem de Ferro",
            "type": "npc",
            "img": "modules/t20-extras/img/Tokens/Token%20G%20-%20Golem%20de%20Ferro.png",
            "system": {"detalhes": {"biography": {"value": "<p>Ok</p>"}}},
            "flags": {"t20-automatized": {"pack_sugerido": "ameacas-extras", "pasta_mundo": "Teste", "efeitos_sugeridos": []}},
        }
        with tempfile.TemporaryDirectory() as td:
            arq = Path(td) / "foundry_teste.json"
            arq.write_text(json.dumps([doc]), encoding="utf-8")
            auto_corrigir_arquivo(arq)
            res = json.loads(arq.read_text(encoding="utf-8"))[0]
            self.assertEqual(res["img"], doc["img"])

    def test_upgrades_e_ativacao_pm_sem_falsos_positivos_mundanos(self) -> None:
        artefato = {
            "name": "Armadura de Arsenal",
            "type": "equipamento",
            "system": {"tipo": "pesada", "description": {"value": "<p>Propriedades: Esta é uma armadura completa de adamante guardiã invulnerável protetora.</p>"}},
        }
        self.assertTrue(len(verificar_upgrades_ausentes(artefato)) >= 3)
        auto_aplicar_upgrades_item(artefato)
        self.assertEqual(artefato["system"]["upgrades"]["materialEspecial1"], "adamant")
        self.assertEqual(verificar_upgrades_ausentes(artefato), [])

        mundano = {
            "name": "Shuriken",
            "type": "arma",
            "system": {"tipo": "exotica", "description": {"value": "<p>Uma arma de arremesso. Pode gastar 1 PM para fazer um ataque adicional contra o mesmo alvo.</p>"}},
            "effects": [],
        }
        self.assertEqual(verificar_upgrades_ausentes(mundano), [])
        ativ = detectar_ativacao_pm_na_descricao(mundano)
        self.assertIsNotNone(ativ)
        self.assertEqual(ativ["custo"], 1)
        self.assertTrue(auto_configurar_efeitos_documento(mundano))
        self.assertEqual(len(mundano["effects"]), 1)

    def test_auditor_local_reprova_vazamento_aucharai(self) -> None:
        doc_vazado = copy.deepcopy(_mock_template_aucharai())
        doc_vazado["name"] = "Hiena"
        with tempfile.TemporaryDirectory() as td:
            arq = Path(td) / "foundry_vazado.json"
            arq.write_text(json.dumps([doc_vazado]), encoding="utf-8")
            res = auditar_arquivo_foundry(arq)
            self.assertTrue(any("abissal" in e.lower() or "aucharai" in e.lower() for e in res["erros"]))


    def test_resolver_pasta_por_subsecao_cria_pastas_por_secao(self) -> None:
        subs = [
            {"nome": "Duyshidakk", "inicio": 80, "fim": 89},
            {"nome": "Elementais", "inicio": 90, "fim": 103},
            {"nome": "Golens", "inicio": 126, "fim": 137},
        ]
        self.assertEqual(resolver_pasta_por_subsecao("Ameaças de Arton", 84, subs), "Ameaças de Arton / Duyshidakk")
        self.assertEqual(resolver_pasta_por_subsecao("Ameaças de Arton", 96, subs), "Ameaças de Arton / Elementais")
        self.assertEqual(resolver_pasta_por_subsecao("Ameaças de Arton", 132, subs), "Ameaças de Arton / Golens")


    def test_tesouro_multilinha_sem_corte_e_sem_fantasma_e(self) -> None:
        brutos = [
            {
                "pagina": 195,
                "texto_limpo": (
                    "O escudeiro lembra um besouro encouraçado de carapaça óssea reluzente.\n\n"
                    "Escudeiro\n\nND 1/2\n\nAnimal Minúsculo Iniciativa +2, Percepção +3 Defesa 15 Pontos de Vida 12\n"
                    "Tesouro Carapaça óssea (CD 15 para extrair; vale T$ 50 para\n"
                    "fabricar um escudo superior). Familiar Um escudeiro concede +1 na Defesa.\n\n"
                    "e\n\nAnimal Pequeno Iniciativa +1, Percepção +1 Defesa 12 Pontos de Vida 8\nTesouro Nenhum."
                ),
                "destaques": [],
            }
        ]
        segs = segmentar_ameacas(brutos, "Mascotes", "Ameaças de Arton")
        self.assertEqual([s["nome"] for s in segs], ["Escudeiro"])
        doc = _mock_template_aucharai()
        doc["name"] = "Escudeiro"
        preencher_statblock_npc_cpu(doc, segs[0]["texto_limpo"])
        self.assertEqual(
            doc["system"]["detalhes"]["tesouro"],
            "Carapaça óssea (CD 15 para extrair; vale T$ 50 para fabricar um escudo superior).",
        )
        self.assertTrue(segs[0]["descricao_visual_sugerida"].startswith("O escudeiro"))

    def test_deduplicacao_compendio_ignora_existentes_com_normalizacao(self) -> None:
        existentes = {
            normalizar_chave_dedup("Aquin'ne"),
            normalizar_chave_dedup("Parceiro: Pakk"),
            normalizar_chave_dedup("Besta de Carga"),
        }
        registros = [
            {"nome": "Aquin’ne"},
            {"nome": "Pakk"},
            {"nome": "Besta de Carga"},
            {"nome": "Asa-assassina"},
            {"nome": "Capivara"},
        ]
        novos, ignorados = filtrar_registros_novos(registros, existentes)
        self.assertEqual([r["nome"] for r in novos], ["Asa-assassina", "Capivara"])
        self.assertEqual(ignorados, ["Aquin’ne", "Pakk", "Besta de Carga"])

    def test_navegador_pdf_lotes_balanceados_e_manifesto_sem_duplicata(self) -> None:
        secoes = [
            {"nivel": 2, "titulo": "Duyshidakk", "leitor_inicio": 80, "leitor_fim": 89, "statblocks_estimados": 40},
            {"nivel": 2, "titulo": "Elementais", "leitor_inicio": 90, "leitor_fim": 103, "statblocks_estimados": 35},
            {"nivel": 2, "titulo": "Golens", "leitor_inicio": 126, "leitor_fim": 137, "statblocks_estimados": 20},
        ]
        lotes = sugerir_lotes_balanceados(secoes, max_por_lote=60)
        self.assertEqual(len(lotes), 2)
        self.assertEqual([s["nome"] for s in lotes[0]["subsecoes"]], ["Duyshidakk"])
        self.assertEqual([s["nome"] for s in lotes[1]["subsecoes"]], ["Elementais", "Golens"])

        with tempfile.TemporaryDirectory() as td:
            mpath = Path(td) / "manifest.json"
            mpath.write_text(json.dumps({"secoes": []}), encoding="utf-8")
            mapa = {"pdf": "Data_Extract/data/Teste.pdf", "offset_estimado": 2}
            q1 = registrar_lotes_manifesto(mapa, lotes, prefixo="teste_cap1", livro="Livro Teste", manifest_path=mpath)
            q2 = registrar_lotes_manifesto(mapa, lotes, prefixo="teste_cap1", livro="Livro Teste", manifest_path=mpath)
            self.assertEqual(q1, 2)
            self.assertEqual(q2, 0)  # Idempotente: não duplica seções já registradas

    def test_pirata_nao_casa_com_prata_em_icones(self) -> None:
        """Regressão: 'Pirata' nunca deve fazer fuzzy match com 'Icones/Prata.webp', mas casa com 'token_pirata.webp'."""
        tokens = {
            "prata": "modules/t20-extras/img/Icones/Prata.webp",
            "raagoran": "modules/t20-extras/img/Tokens/Token - Raagoran.webp",
        }
        self.assertIsNone(resolver_token_existente("Pirata", tokens))
        tokens["pirata"] = "modules/t20-extras/img/Icones/token_pirata.webp"
        self.assertEqual(
            resolver_token_existente("Pirata", tokens),
            "modules/t20-extras/img/Icones/token_pirata.webp",
        )

    def test_teto_congelamento_monolitos(self) -> None:
        """Regra de congelamento: novas regras devem nascer em módulos isolados, sem inflar os 3 monólitos."""
        tetos = {
            "LLM_Structurer/structurer.py": 530,
            "Data_Extract/segmentador.py": 710,
            "qa_assets/validar_foundry.py": 600,
            "parasita_aleatorio/scripts/effect-repair.mjs": 830,
            "parasita_aleatorio/scripts/campaign-tools.mjs": 870,
            "parasita_aleatorio/scripts/inspector-app.mjs": 1970,
        }
        for rel, max_linhas in tetos.items():
            linhas = len((PROJECT_ROOT / rel).read_text(encoding="utf-8").splitlines())
            self.assertLessEqual(
                linhas,
                max_linhas,
                f"{rel} atingiu {linhas} linhas (teto={max_linhas}). Extraia lógica para um módulo dedicado!",
            )

    def test_auditores_permanentes_mjs_sem_caminhos_hardcoded(self) -> None:
        """Garante que os 4 auditores permanentes em qa_assets/ não contenham caminhos locais de disco."""
        for nome in ("auditar_imagens_modulo.mjs", "auditar_mundo.mjs", "auditar_efeitos_packs.mjs", "rechecagem_imagens.mjs"):
            arq = PROJECT_ROOT / "qa_assets" / nome
            self.assertTrue(arq.exists(), f"Auditor permanente ausente: {nome}")
            txt = arq.read_text(encoding="utf-8")
            self.assertNotIn("C:\\Users\\", txt, f"Caminho hardcoded em {nome}")
            self.assertNotIn("C:/Users/", txt, f"Caminho hardcoded em {nome}")
            self.assertNotIn("D:\\Documents\\", txt, f"Caminho hardcoded em {nome}")
            self.assertNotIn("d:/Documents/", txt, f"Caminho hardcoded em {nome}")

    def test_status_projeto_utf8_e_normalizacao_acentos(self) -> None:
        """Regressão: status_projeto.py deve ler stdout do Node em UTF-8 e normalizar acentos/traços ao checar packs."""
        from qa_assets.status_projeto import normalizar_nome_compendio

        self.assertEqual(normalizar_nome_compendio("Dragão Celestial Venerável"), "dragao celestial veneravel")
        self.assertEqual(normalizar_nome_compendio("Kobold-Mãe"), "kobold-mae")
        self.assertEqual(normalizar_nome_compendio("Aquin’ne – Chefe"), "aquin'ne - chefe")
        src = (PROJECT_ROOT / "qa_assets" / "status_projeto.py").read_text(encoding="utf-8")
        self.assertIn('encoding="utf-8"', src)
        self.assertIn('!journal.pages!', src)

    def test_status_projeto_fallback_habilidades_de_raca_para_raca_extras(self) -> None:
        from qa_assets.status_projeto import _doc_presente_no_compendio

        packs_fake = {
            "regras-efeitos-extras": {"licantropia"},
            "raca-extras": {"lamia", "manotauro"},
        }
        leitor_fake = lambda p: set(packs_fake.get(p.name, set()))
        cache: dict[str, set[str]] = {}
        mod_fake = Path("/fake/t20-extras")

        doc_lamia = {"name": "Lâmia: Habilidades de Raça", "type": "JournalEntry"}
        doc_outra = {"name": "Sereia: Habilidades de Raça", "type": "JournalEntry"}
        doc_regra = {"name": "Licantropia", "type": "JournalEntry"}

        self.assertTrue(_doc_presente_no_compendio(doc_lamia, "regras-efeitos-extras", cache, mod_fake, leitor_fn=leitor_fake))
        self.assertFalse(_doc_presente_no_compendio(doc_outra, "regras-efeitos-extras", cache, mod_fake, leitor_fn=leitor_fake))
        self.assertTrue(_doc_presente_no_compendio(doc_regra, "regras-efeitos-extras", cache, mod_fake, leitor_fn=leitor_fake))

    def test_status_projeto_resolve_python_venv(self) -> None:
        """Regressão: status_projeto.py deve resolver venv/Scripts/python.exe quando a venv existe."""
        from qa_assets.status_projeto import _resolver_python_venv

        resolvido = Path(_resolver_python_venv())
        venv_win = PROJECT_ROOT / "venv" / "Scripts" / "python.exe"
        venv_posix = PROJECT_ROOT / "venv" / "bin" / "python"
        if venv_win.exists():
            self.assertEqual(resolvido.resolve(), venv_win.resolve())
        elif venv_posix.exists():
            self.assertEqual(resolvido.resolve(), venv_posix.resolve())
        else:
            self.assertEqual(resolvido.resolve(), Path(sys.executable).resolve())

    def test_navegador_pdf_checar_pack_todos_unifica_multi_packs_e_filtra_ja_importados(self) -> None:
        """Regressão: navegador_pdf.py deve unificar múltiplos packs em --checar-pack todos e evitar sugerir seções 100% no módulo."""
        from Data_Extract.navegador_pdf import PACKS_RELEVANTES_PADRAO, carregar_nomes_existentes_packs

        with tempfile.TemporaryDirectory() as td:
            mod_dir = Path(td)
            packs_dir = mod_dir / "packs"
            for nome_pack in ("ameacas-extras", "Parceiros-Extras", "poderes-extras"):
                (packs_dir / nome_pack).mkdir(parents=True)

            dados_fake = {
                "ameacas-extras": {"dragao jovem", "hiena"},
                "Parceiros-Extras": {"baleote"},
                "poderes-extras": {"coracao de dragao"},
            }
            existentes, carregados = carregar_nomes_existentes_packs(
                "todos",
                pasta_modulo=mod_dir,
                loader_fn=lambda p, _m: dados_fake.get(p, set()),
            )
            self.assertEqual(carregados, ["ameacas-extras", "Parceiros-Extras", "poderes-extras"])
            self.assertEqual(existentes, {"dragao jovem", "hiena", "baleote", "coracao de dragao"})
            self.assertIn("ameacas-extras", PACKS_RELEVANTES_PADRAO)
            self.assertIn("Parceiros-Extras", PACKS_RELEVANTES_PADRAO)
            self.assertIn("classe-extras", PACKS_RELEVANTES_PADRAO)

            # Modo 'nenhum' retorna vazio
            vazio, car_vazio = carregar_nomes_existentes_packs("nenhum", pasta_modulo=mod_dir)
            self.assertEqual((vazio, car_vazio), (set(), []))

            # Lotes sugeridos devem pular seção 100% já presente nos packs
            secoes = [
                {
                    "nivel": 2,
                    "titulo": "Já Importada",
                    "leitor_inicio": 10,
                    "leitor_fim": 15,
                    "statblocks_estimados": 2,
                    "todos_statblocks": ["Dragão Jovem", "Hiena"],
                },
                {
                    "nivel": 2,
                    "titulo": "Nova Seção",
                    "leitor_inicio": 16,
                    "leitor_fim": 25,
                    "statblocks_estimados": 2,
                    "todos_statblocks": ["Abelha-Grifo", "Drachnir"],
                },
            ]
            lotes = sugerir_lotes_balanceados(secoes, max_por_lote=50, existentes=existentes)
            self.assertEqual(len(lotes), 1)
            self.assertEqual([s["nome"] for s in lotes[0]["subsecoes"]], ["Nova Seção"])


if __name__ == "__main__":
    unittest.main()
