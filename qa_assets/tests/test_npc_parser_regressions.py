"""
Testes permanentes de regressão para os 5 bugs estruturais detectados na auditoria do
Lote 01 do Bestiário de Arton (regra "Falhas viram teste"):

1. Vazamento do template Aucharai em `atributos.*.base` e `prototypeToken` (name, width/height, texture.src).
2. Sinal menos Unicode U+2212 (`−`) e traço isolado (`Int −`) em atributos/perícias/fronteira `For ... Des ...`.
3. Defesa no Foundry (`defesa.base = defesa_pdf - des.value`).
4. RD falsa capturada de texto de magia (ex.: Resistência a Energia) + suporte a RD por tipo de dano no cabeçalho.
5. Deshifenização, remoção de legendas duplicadas de arte e habilidades (`Representante da Noite`, `Presença Manhosa`).
6. Novas checagens de NPC em `qa_assets/validar_foundry.py`.
"""

from __future__ import annotations

import copy
import sys
import unittest
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))
if str(PROJECT_ROOT / "LLM_Structurer") not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT / "LLM_Structurer"))

from LLM_Structurer.npc_parser import injetar_habilidades_tipo_criatura, preencher_statblock_npc_cpu
from qa_assets.validar_foundry import validar_documento


def _mock_npc_aucharai_completo() -> dict:
    return {
        "name": "Aucharai",
        "type": "npc",
        "img": "modules/t20-extras/img/Icones/teste.webp",
        "prototypeToken": {
            "name": "aucharai",
            "width": 1,
            "height": 1,
            "texture": {"src": "modules/t20-extras/img/Tokens/Token%20-%20Aucharai.png"},
        },
        "system": {
            "detalhes": {
                "biography": {"value": "<p>Texto vo- cês.</p>", "public": ""},
                "raca": "abissal",
                "tipo": "esp",
                "tesouro": "Padrão.",
                "ataquescac": "",
                "ataquesad": "",
            },
            "tracos": {
                "tamanho": "med",
                "resistencias": {
                    k: {"value": 0, "base": 5 if k == "dano" else 0, "imunidade": False, "vulnerabilidade": False, "bonus": []}
                    for k in ("perda", "acido", "corte", "eletricidade", "essencia", "fogo", "frio", "impacto", "luz", "psiquico", "perfuracao", "trevas", "dano")
                },
                "ic": {"value": ["veneno"], "custom": ""},
            },
            "attributes": {
                "nd": "6",
                "cd": 24,
                "pv": {"value": 240, "min": 0, "max": 240, "temp": 0},
                "pm": {"value": 0, "min": 0, "max": 0, "temp": 0},
                "defesa": {"base": 21, "value": 10, "outros": 0, "atributo": "des", "pda": 0, "bonus": []},
                "sentidos": {"value": ["escuro"], "custom": ""},
                "movement": {k: {"base": 0, "bonus": []} for k in ("walk", "fly", "swim", "climb", "burrow")},
            },
            "atributos": {k: {"value": 0, "base": 4, "racial": 1, "bonus": 2} for k in ("for", "des", "con", "int", "sab", "car")},
            "pericias": {k: {"outros": 10, "treinado": True} for k in ("inic", "perc", "fort", "refl", "vont", "furt", "intu", "reli")},
        },
        "items": [],
        "effects": [],
        "flags": {"t20-automatized": {"pack_sugerido": "ameacas-extras", "pasta_mundo": "Bestiário", "efeitos_sugeridos": []}},
    }


class TestNpcParserRegressoes(unittest.TestCase):
    def test_unicode_minus_traco_isolado_base_atributos_e_fronteira_for(self) -> None:
        doc = _mock_npc_aucharai_completo()
        doc["name"] = "Come-Sonhos"
        statblock = (
            "Come-Sonhos\n\nND 2\n\nEspírito Minúsculo\n"
            "Iniciativa +6, Percepção +5, visão no escuro Defesa 18, Fort +3, Ref +12, Von +7, "
            "redução de dano 5/mitral Pontos de Vida 14 Deslocamento 9m (6q)\n\n"
            "Corpo a Corpo Mordida +13 (4d4+4 mais 2d6 psíquico).\n"
            "Êxtase Onírico Se fosse sofrer dano psíquico, em vez disso o come-sonhos cura PV.\n\n"
            "For −3, Des 3, Con 2, Int −, Sab 2, Car −1\n\n"
            "Perícias Furtividade +13, Intuição +7. Tesouro 1d4 doses de essência de mana."
        )
        preencher_statblock_npc_cpu(doc, statblock)

        atrs = doc["system"]["atributos"]
        esperados = {"for": -3, "des": 3, "con": 2, "int": 0, "sab": 2, "car": -1}
        for sg, val in esperados.items():
            self.assertEqual(atrs[sg]["value"], val, f"{sg}.value")
            self.assertEqual(atrs[sg]["base"], val, f"{sg}.base")
            self.assertEqual(atrs[sg]["racial"], 0)
            self.assertEqual(atrs[sg]["bonus"], 0)

        # Defesa.base = 18 - Des(3) = 15
        self.assertEqual(doc["system"]["attributes"]["defesa"]["base"], 15)
        self.assertEqual(doc["prototypeToken"]["name"], "Come-Sonhos")
        self.assertEqual(doc["prototypeToken"]["width"], 1)
        self.assertEqual(doc["prototypeToken"]["height"], 1)
        # Nenhum poder pode conter vazamento da linha For/Perícias/Tesouro
        for it in doc["items"]:
            desc = it["system"]["description"]["value"]
            self.assertNotIn("Perícias Furtividade", desc)
            self.assertNotIn("Tesouro", desc)

    def test_rd_so_do_cabecalho_rd_elemental_legendas_e_representante_da_noite(self) -> None:
        doc = _mock_npc_aucharai_completo()
        doc["name"] = "Couatl das Trevas"
        statblock = (
            "Couatl das Trevas\n\nND 12\n\nEspírito Grande\n"
            "Iniciativa +14, Percepção +14, visão no escuro Defesa 37, Fort +12, Ref +20, Von +25, evasão, "
            "redução de\n\nfrio e trevas 10 Pontos de Vida 425 Deslocamento 6m (4q), voo 18m (12q)\n\n"
            "Pontos de Mana 64 Corpo a Corpo Mordida x2 +34 (4d8+20 mais 4d12 frio mais veneno). "
            "Representante da Noite Contra criaturas sem visão no escuro, a CD para resistir às habi- lidades aumenta em +2. "
            "Telepatia O couatl pode se comunicar telepaticamente (Int −3 ou maior).\n"
            "Couatl das trevas Couatl das trevas\n\n"
            "Magias Como um clérigo de Tenebra de 12º nível (CD 35). "
            "• Resistência a Energia (Padrão, 3 PM) Até o fim da cena, uma criatura adjacente recebe redução de dano 15 contra ácido.\n\n"
            "For 5, Des 4, Con 3, Int 3, Sab 4, Car 3\n\n"
            "Perícias Religião +19. Tesouro Dobro."
        )
        preencher_statblock_npc_cpu(doc, statblock)

        res = doc["system"]["tracos"]["resistencias"]
        # NÃO pode capturar RD 15 de Resistência a Energia!
        self.assertEqual(res["dano"]["base"], 0)
        # DEVE capturar RD de frio e trevas 10 do cabeçalho!
        self.assertEqual(res["frio"]["base"], 10)
        self.assertEqual(res["trevas"]["base"], 10)
        # Defesa.base = 37 - Des(4) = 33
        self.assertEqual(doc["system"]["attributes"]["defesa"]["base"], 33)
        # Token Grande = 2x2
        self.assertEqual(doc["prototypeToken"]["width"], 2)
        self.assertEqual(doc["prototypeToken"]["height"], 2)
        self.assertEqual(doc["prototypeToken"]["name"], "Couatl das Trevas")

        poderes = {it["name"]: it["system"]["description"]["value"] for it in doc["items"] if it["type"] == "poder"}
        self.assertIn("Representante da Noite", poderes)
        self.assertIn("habilidades", poderes["Representante da Noite"])
        self.assertNotIn("habi- lidades", poderes["Representante da Noite"])
        for desc in poderes.values():
            self.assertNotIn("Couatl das trevas Couatl das trevas", desc)

    def test_presenca_manhosa_separada_de_determinacao_vaidosa_e_deshifenizacao_bio(self) -> None:
        doc = _mock_npc_aucharai_completo()
        doc["name"] = "Aspecto de Tenebra"
        statblock = (
            "Aspecto de Tenebra\n\nND 5\n\nMorto-vivo Minúsculo\n"
            "Iniciativa +14, Percepção +10, visão no escuro Defesa 22, Fort +5, Ref +11, Von +17 Pontos de Vida 140 Deslocamento 12m (8q)\n\n"
            "Pontos de Mana 31 Corpo a Corpo Garra +15 (1d6+8 mais 2d6 trevas). "
            "Determinação Vaidosa (Reação) Quando o aspecto falha em um teste de resistência, ele pode repetir esse teste usando Vontade. "
            "Presença Manhosa Qualquer criatura que tente executar uma ação hostil contra o aspecto deve fazer um teste de Vontade (CD 22).\n\n"
            "Aspecto Aspecto de Tenebra de Tenebra\n\n"
            "For 0, Des 8, Con 2, Int 7, Sab 4, Car 8\nTesouro Nenhum."
        )
        preencher_statblock_npc_cpu(doc, statblock)

        poderes = {it["name"]: it["system"]["description"]["value"] for it in doc["items"] if it["type"] == "poder"}
        self.assertIn("Determinação Vaidosa", poderes)
        self.assertIn("Presença Manhosa", poderes)
        self.assertNotIn("Presença Manhosa", poderes["Determinação Vaidosa"])
        self.assertEqual(doc["system"]["attributes"]["defesa"]["base"], 14)  # 22 - Des(8)
        self.assertNotIn("vo- cês", doc["system"]["detalhes"]["biography"]["value"])
        self.assertIn("vocês", doc["system"]["detalhes"]["biography"]["value"])

    def test_validar_foundry_reprova_vazamento_aucharai_e_base_divergente(self) -> None:
        doc = copy.deepcopy(_mock_npc_aucharai_completo())
        doc["name"] = "Abelha-Grifo"
        doc["system"]["atributos"]["for"] = {"value": 2, "base": 4, "racial": 0, "bonus": 0}
        # Caso 1: prototypeToken vazado (name='aucharai' e texture.src Aucharai) + atributos base != value
        erros, avisos = validar_documento(doc, 1, {"npc"}, {"ameacas-extras"})
        self.assertTrue(any("prototypeToken.name" in e for e in erros), erros)
        self.assertTrue(any("prototypeToken.texture.src" in e for e in erros), erros)
        self.assertTrue(any("system.atributos.for.base" in e for e in erros), erros)

        # Caso 2: NPC limpo mas com 6 atributos zerados gera aviso
        doc["prototypeToken"]["name"] = "Abelha-Grifo"
        doc["prototypeToken"]["texture"]["src"] = doc["img"]
        for sg in ("for", "des", "con", "int", "sab", "car"):
            doc["system"]["atributos"][sg] = {"value": 0, "base": 0, "racial": 0, "bonus": 0}
        erros2, avisos2 = validar_documento(doc, 1, {"npc"}, {"ameacas-extras"})
        self.assertEqual(erros2, [])
        self.assertTrue(any("6 atributos zerados" in a for a in avisos2), avisos2)

    def test_injetar_habilidades_tipo_nao_vaza_morto_vivo_de_habilidade_do_corpo(self) -> None:
        # Espírito com "Contra mortos-vivos" nas habilidades NÃO pode receber Traços de Morto-Vivo
        couatl = _mock_npc_aucharai_completo()
        couatl["name"] = "Couatl da Luz"
        sb_couatl = (
            "Couatl da Luz\n\nND 12\n\nEspírito Grande\n"
            "Iniciativa +14, Percepção +14, visão no escuro Defesa 37, Fort +12, Ref +20, Von +25, "
            "redução de fogo e luz 10 Pontos de Vida 425 Deslocamento 6m (4q)\n\n"
            "Corpo a Corpo Mordida +34 (4d8+20). "
            "Representante do Sol Contra mortos-vivos, devotos de deuses que canalizam apenas energia negativa, a CD aumenta em +2.\n\n"
            "For 5, Des 4, Con 3, Int 3, Sab 4, Car 3\nTesouro Dobro."
        )
        preencher_statblock_npc_cpu(couatl, sb_couatl)
        injetar_habilidades_tipo_criatura(couatl, sb_couatl)

        nomes_couatl = [it["name"] for it in couatl["items"]]
        self.assertFalse(any("morto-vivo" in n.lower() for n in nomes_couatl), nomes_couatl)
        self.assertEqual(couatl["system"]["tracos"]["ic"]["value"], [])

        # Morto-vivo real CONTINUA recebendo habilidades e imunidades normalmente
        morto = _mock_npc_aucharai_completo()
        morto["name"] = "Aspecto de Tenebra"
        sb_morto = (
            "Aspecto de Tenebra\n\nND 5\n\nMorto-vivo Minúsculo\n"
            "Iniciativa +14, Percepção +10, visão no escuro Defesa 22, Fort +5, Ref +11, Von +17 "
            "Pontos de Vida 140 Deslocamento 12m (8q)\n\n"
            "For 0, Des 8, Con 2, Int 7, Sab 4, Car 8\nTesouro Nenhum."
        )
        preencher_statblock_npc_cpu(morto, sb_morto)
        injetar_habilidades_tipo_criatura(morto, sb_morto)

        self.assertEqual(morto["system"]["detalhes"]["tipo"], "mor")
        self.assertTrue(len(morto["system"]["tracos"]["ic"]["value"]) > 0)
        self.assertTrue(any(it.get("system", {}).get("subtipo") == "Morto-Vivo" for it in morto["items"]))

    def test_effect_autofix_nao_gera_pv_bonus_para_formulas_de_cura(self) -> None:
        from qa_assets.effect_autofix import auto_configurar_efeitos_documento

        for nome, desc in [
            ("Semente Rubra", "<p>Consumir uma semente carmesim cura 10d8+10 PV e remove condições.</p>"),
            ("Fruto da Espada-Mãe", "<p>Ingerir um fruto da espada-mãe é uma ação padrão e cura 4d8+4 pontos de vida.</p>"),
            ("Poção Teste", "<p>Recupera 2d6+2 PV imediatamente.</p>"),
        ]:
            item = {
                "name": nome,
                "type": "consumivel",
                "img": "modules/t20-extras/img/Icones/teste.webp",
                "system": {"tipo": "food", "description": {"value": desc}},
                "effects": [],
                "flags": {"t20-automatized": {"efeitos_sugeridos": []}},
            }
            gerou = auto_configurar_efeitos_documento(item)
            self.assertFalse(gerou, f"{nome} não deve gerar ActiveEffect de pv.bonus.total: {item['effects']}")
            self.assertEqual(item["effects"], [])

    def test_dedup_sistema_base_tormenta20_em_compendium_dedup_e_navegador_pdf(self) -> None:
        import tempfile
        from Data_Extract.navegador_pdf import carregar_nomes_existentes_packs
        from LLM_Structurer.compendium_dedup import carregar_nomes_existentes_pack, filtrar_registros_novos

        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            mod_dir = root / "modules" / "t20-extras"
            sys_dir = root / "systems" / "tormenta20"
            (mod_dir / "packs" / "poderes-extras").mkdir(parents=True)
            (sys_dir / "packs" / "poderes").mkdir(parents=True)
            (sys_dir / "packs" / "habilidades-de-criaturas").mkdir(parents=True)

            dados_fake = {
                (mod_dir / "packs" / "poderes-extras"): {"Combate Montado"},
                (sys_dir / "packs" / "poderes"): {"Medo de Altura"},
                (sys_dir / "packs" / "habilidades-de-criaturas"): {"Ódio Puro"},
            }

            def leitor_fake(pack_path: Path) -> set[str]:
                return set(dados_fake.get(pack_path, set()))

            # 1. compendium_dedup.py cruza poderes-extras com tormenta20.poderes e habilidades-de-criaturas
            exist_dedup = carregar_nomes_existentes_pack(
                "poderes-extras",
                pasta_modulo=mod_dir,
                incluir_sistema_t20=True,
                pasta_sistema_t20=sys_dir,
                leitor_fn=leitor_fake,
            )
            self.assertIn("combate montado", exist_dedup)
            self.assertIn("medo de altura", exist_dedup)
            self.assertIn("odio puro", exist_dedup)

            registros = [
                {"nome": "Medo de Altura"},
                {"nome": "Ódio Puro"},
                {"nome": "Combate Montado"},
                {"nome": "Sabedoria Estrígia"},
            ]
            novos, ignorados = filtrar_registros_novos(registros, exist_dedup)
            self.assertEqual([r["nome"] for r in novos], ["Sabedoria Estrígia"])
            self.assertEqual(ignorados, ["Medo de Altura", "Ódio Puro", "Combate Montado"])

            # 2. navegador_pdf.py (--checar-pack todos) inclui packs de systems/tormenta20/packs/*
            exist_nav, carregados_nav = carregar_nomes_existentes_packs(
                "todos",
                pasta_modulo=mod_dir,
                loader_fn=lambda p, m: leitor_fake(m / "packs" / p) if m else set(),
                incluir_sistema_t20=True,
                pasta_sistema_t20=sys_dir,
                sistema_leitor_fn=leitor_fake,
            )
            self.assertIn("tormenta20:poderes", carregados_nav)
            self.assertIn("tormenta20:habilidades-de-criaturas", carregados_nav)
            self.assertIn("medo de altura", exist_nav)
            self.assertIn("odio puro", exist_nav)

            # 3. Degradação silenciosa quando systems/tormenta20 não existe
            exist_sem_sys = carregar_nomes_existentes_pack(
                "poderes-extras",
                pasta_modulo=mod_dir,
                incluir_sistema_t20=True,
                pasta_sistema_t20=root / "inexistente",
                leitor_fn=leitor_fake,
            )
            self.assertEqual(exist_sem_sys, {"combate montado"})


if __name__ == "__main__":
    unittest.main()
