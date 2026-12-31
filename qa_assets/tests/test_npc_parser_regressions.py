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

    def test_pontos_de_vida_case_insensitive_e_pm_rolagem_dados(self) -> None:
        doc_dragao = _mock_npc_aucharai_completo()
        doc_dragao["name"] = "Dragão-de-Aço"
        sb_dragao = (
            "Dragão-de-Aço\n\nND 20\n\nConstruto Colossal\n"
            "Iniciativa +20, Percepção +20 Defesa 60, Fort +35, Ref +22, Von +28 "
            "Pontos de vida 1.050 Deslocamento 15m (10q)\n\n"
            "For 14, Des 2, Con 12, Int 6, Sab 6, Car 5\nTesouro Triplo."
        )
        preencher_statblock_npc_cpu(doc_dragao, sb_dragao)
        self.assertEqual(doc_dragao["system"]["attributes"]["pv"]["max"], 1050)
        self.assertEqual(doc_dragao["system"]["attributes"]["pv"]["value"], 1050)

        doc_hipo = _mock_npc_aucharai_completo()
        doc_hipo["name"] = "Hipogrifo de Nimb"
        sb_hipo = (
            "Hipogrifo de Nimb\n\nND 15\n\nEspírito Grande\n"
            "Iniciativa +20, Percepção +17 Defesa 50, Fort +15, Ref +28, Von +22 "
            "Pontos de Vida 750 Deslocamento 15m (10q)\n\n"
            "Pontos de Mana 5d20 Corpo a Corpo Mordida +39 (4d10+25).\n\n"
            "For 7, Des 6, Con 5, Int 2, Sab 4, Car 6\nTesouro Nenhum."
        )
        preencher_statblock_npc_cpu(doc_hipo, sb_hipo)
        self.assertEqual(doc_hipo["system"]["attributes"]["pm"]["max"], 52)
        self.assertEqual(doc_hipo["system"]["attributes"]["pm"]["value"], 52)

    def test_drigg_artesao_bomba_ossea_e_drigg_cacador_ataque_furtivo_veneno(self) -> None:
        doc_art = _mock_npc_aucharai_completo()
        doc_art["name"] = "Drigg Artesão"
        sb_art = (
            "Drigg Artesão\n\nND 1/4\n\nHumanoide (drigg) Pequeno\n"
            "Iniciativa +4, Percepção +3, faro Defesa 11, Fort –2, Ref +0, Von +3, evasão "
            "Pontos de Vida 5 Deslocamento 6m (4q), natação 6m (4q), sem redução por\n\n"
            "terreno difícil natural Bomba Óssea (Padrão) O drigg artesão arremessa uma bomba de veneno ósseo.\n\n"
            "For –1, Des 2, Con 1, Int 0, Sab 2, Car 1\nTesouro Metade."
        )
        preencher_statblock_npc_cpu(doc_art, sb_art)
        nomes_art = [it["name"] for it in doc_art["items"] if it["type"] == "poder"]
        self.assertIn("Bomba Óssea", nomes_art)

        doc_cac = _mock_npc_aucharai_completo()
        doc_cac["name"] = "Drigg Caçador"
        sb_cac = (
            "Drigg Caçador\n\nND 1/2\n\nHumanoide (drigg) Pequeno\n"
            "Iniciativa +5, Percepção +4, faro Defesa 14, Fort +3, Ref +6, Von –1, evasão "
            "Pontos de Vida 15 Deslocamento 6m (4q)\n\n"
            "Corpo a Corpo Clava +7 (1d6). À Distância Funda +7 (1d6 mais veneno). "
            "Ataque Furtivo +2d6. Veneno Veneno ósseo (perde 4d4 pontos de vida e fica sangrando, Fort CD 13 reduz).\n\n"
            "For –1, Des 3, Con 2, Int 0, Sab 2, Car 0\nTesouro Metade."
        )
        preencher_statblock_npc_cpu(doc_cac, sb_cac)
        nomes_cac = [it["name"] for it in doc_cac["items"] if it["type"] == "poder"]
        self.assertIn("Ataque Furtivo", nomes_cac)
        self.assertIn("Veneno", nomes_cac)

    def test_segmentador_rejeita_titulo_minusculo_que_captura_coruja_e_dragotauro_nd12(self) -> None:
        from Data_Extract.segmentador_ameacas import segmentar_ameacas
        from LLM_Structurer.npc_parser import sanitizar_descricao_visual_npc

        brutos = [
            {
                "pagina": 60,
                "texto_limpo": (
                    "Dragotauro\n\nMonstro Enorme\n"
                    "Iniciativa +12, Percepção +11 Defesa 43, Fort +26, Ref +12, Von +20 Pontos de Vida 620 Deslocamento 12m (8q)\n"
                    "Corpo a Corpo Mordida +36 (4d10+20, 18).\n"
                    "For 9, Des 2, Con 7, Int 2, Sab 1, Car 2\n"
                    "Tesouro Padrão e 2 peças de couro de dragão (CD 27 para extrair).\n\n"
                    "Dragotauro Dragotauro\n\nND 12"
                ),
            },
            {
                "pagina": 67,
                "texto_limpo": (
                    "Texto anterior que\n\nCoruja Engenhoca\n\nND 1/2\n\nConstruto Minúsculo\n"
                    "Iniciativa +5, Percepção +4 Defesa 14, Fort –1, Ref +6, Von +3 Pontos de Vida 15 Deslocamento 3m (2q)\n"
                    "Corpo a Corpo Garras +7 (2d4+5). Mergulho Quando faz uma investida alada, a coruja enge-\nnhoca continua se movendo.\n"
                    "For –2, Des 4, Con 1, Int –3, Sab 2, Car –3\nTesouro Nenhum."
                ),
            },
        ]
        segs = segmentar_ameacas(brutos, "Lote 02", "Bestiário de Arton")
        self.assertEqual([s["nome"] for s in segs], ["Dragotauro", "Coruja Engenhoca"])
        self.assertIn("ND 12", segs[0]["texto_limpo"])

        # Sanitização de descricao_visual rejeita legenda repetida e habilidade vazada
        d1 = sanitizar_descricao_visual_npc("Coruja Engenhoca", "Construto Minúsculo", "Coruja Coruja engenhoca engenhoca")
        self.assertEqual(d1, "Retrato de fantasia medieval de Coruja Engenhoca, Construto Minúsculo, pintura digital detalhada")
        d2 = sanitizar_descricao_visual_npc(
            "Elefante-Rei",
            "Animal Colossal",
            "Empatia Selvagem O grifo-rei pode usar Adestramento para mudar atitude e persuasão com grifos.",
        )
        self.assertEqual(d2, "Retrato de fantasia medieval de Elefante-Rei, Animal Colossal, pintura digital detalhada")

    def test_dedup_emite_aviso_quando_permission_error_ou_ldb_vazio(self) -> None:
        import contextlib
        import io
        import tempfile
        from LLM_Structurer.compendium_dedup import carregar_nomes_existentes_pack

        with tempfile.TemporaryDirectory() as td:
            mod_dir = Path(td) / "t20-extras"
            pack_dir = mod_dir / "packs" / "equipamentos-extras"
            pack_dir.mkdir(parents=True)
            (pack_dir / "000005.ldb").write_bytes(b"fake-ldb")

            # Caso 1: leitor lança PermissionError -> deve emitir [AVISO DEDUP] em stderr
            def leitor_negado(_p: Path) -> set[str]:
                raise PermissionError("Acesso negado ao .ldb")

            buf1 = io.StringIO()
            with contextlib.redirect_stderr(buf1):
                res1 = carregar_nomes_existentes_pack(
                    "equipamentos-extras",
                    pasta_modulo=mod_dir,
                    incluir_sistema_t20=False,
                    leitor_fn=leitor_negado,
                )
            self.assertEqual(res1, set())
            self.assertIn("[AVISO DEDUP]", buf1.getvalue())
            self.assertIn("equipamentos-extras", buf1.getvalue())

            # Caso 2: .ldb existe mas leitor retorna set() (ex.: subprocess falhou em sandbox) -> deve emitir [AVISO DEDUP]
            buf2 = io.StringIO()
            with contextlib.redirect_stderr(buf2):
                res2 = carregar_nomes_existentes_pack(
                    "equipamentos-extras",
                    pasta_modulo=mod_dir,
                    incluir_sistema_t20=False,
                    leitor_fn=lambda _p: set(),
                )
            self.assertEqual(res2, set())
            self.assertIn("[AVISO DEDUP]", buf2.getvalue())

    def test_asset_resolver_tokens_com_parenteses_e_sem_fallback_generico(self) -> None:
        import tempfile
        from LLM_Structurer.asset_resolver import indexar_tokens_existentes, resolver_token_existente

        nomes_arquivos = [
            "Token - Engenhômatos (Aranha).webp",
            "Token - Engenhômatos (Coruja).webp",
            "Token - Engenhômatos (Cão).webp",
            "Token - Ensandecido (Caprino).webp",
            "Token - Ensandecido (Suíno).webp",
            "Token - Esqueleto (Amálgama).webp",
            "Token - Feiticeiro Rubro (Iniciado).webp",
            "Token - Fera-Real (Grifo-Rei).webp",
            "Token - Elfo-do-Gelo.webp",
        ]
        with tempfile.TemporaryDirectory() as td:
            pasta_tokens = Path(td) / "Tokens"
            pasta_tokens.mkdir(parents=True)
            for arq in nomes_arquivos:
                (pasta_tokens / arq).write_bytes(b"webp")

            indice = indexar_tokens_existentes(pasta_tokens)
            esperados = {
                "Aranha Engenhoca": "Engenh%C3%B4matos%20%28Aranha%29.webp",
                "Coruja Engenhoca": "Engenh%C3%B4matos%20%28Coruja%29.webp",
                "Cão Engenhoca": "Engenh%C3%B4matos%20%28C%C3%A3o%29.webp",
                "Caprino Ensandecido": "Ensandecido%20%28Caprino%29.webp",
                "Suíno Ensandecido": "Ensandecido%20%28Su%C3%ADno%29.webp",
                "Amálgama Esqueleto": "Esqueleto%20%28Am%C3%A1lgama%29.webp",
                "Iniciado Rubro": "Feiticeiro%20Rubro%20%28Iniciado%29.webp",
                "Grifo-Rei": "Fera-Real%20%28Grifo-Rei%29.webp",
            }
            for criatura, sufixo in esperados.items():
                res = resolver_token_existente(criatura, indice)
                self.assertIsNotNone(res, f"Não resolveu token para {criatura}")
                assert res is not None
                self.assertTrue(res.endswith(sufixo), f"{criatura} -> {res}")

            # Variante sem token próprio NÃO pode receber o token genérico da família
            self.assertIsNone(resolver_token_existente("Elfo-do-Gelo Caçador", indice))

    def test_effect_autofix_npc_items_gera_efeito_transfer_false_e_atualiza_pm(self) -> None:
        from qa_assets.effect_autofix import auto_configurar_efeitos_documento

        npc = _mock_npc_aucharai_completo()
        npc["name"] = "Caprino Ensandecido"
        npc["items"] = [
            {
                "name": "Frenesi Ensandecido",
                "type": "poder",
                "img": "icons/svg/aura.svg",
                "system": {
                    "description": {
                        "value": "<p>Frenesi Ensandecido (Reação, 2 PM) Até o fim da cena, recebe +2 em testes de ataque, +2 na Defesa e +2 em testes de resistência.</p>",
                    },
                    "ativacao": {"execucao": "passivo", "custo": 0},
                },
                "effects": [],
            }
        ]
        alterou = auto_configurar_efeitos_documento(npc)
        self.assertTrue(alterou)
        pod = npc["items"][0]
        self.assertEqual(pod["system"]["ativacao"]["execucao"], "reação")
        self.assertEqual(pod["system"]["ativacao"]["custo"], 2)
        self.assertEqual(len(pod["effects"]), 1)
        ef = pod["effects"][0]
        self.assertEqual(ef["type"], "base")
        self.assertFalse(ef["transfer"])  # CRÍTICO: nunca transfer=True em poderes de NPC!
        self.assertEqual(ef["img"], pod["img"])
        chaves = {c["key"] for c in ef["system"]["changes"]}
        self.assertIn("ataque", chaves)
        self.assertIn("system.attributes.defesa.bonus", chaves)
        self.assertIn("system.pericias.fort.bonus", chaves)
        self.assertIn("system.pericias.refl.bonus", chaves)
        self.assertIn("system.pericias.vont.bonus", chaves)

    def test_sombra_tipografica_multipalavra_subbullets_lobisomem_e_titulos_kerning_romanos(self) -> None:
        from Data_Extract.segmentador_ameacas import segmentar_ameacas
        from LLM_Structurer.npc_parser import sanitizar_descricao_visual_npc

        # 1. Sombra tipográfica multi-palavra em poderes e descricao_visual
        doc_pileus = _mock_npc_aucharai_completo()
        doc_pileus["name"] = "Pileus Colosso"
        sb_pileus = (
            "Pileus Colosso\n\nND 20\n\nMorto-vivo Grande\n"
            "Iniciativa +22, Percepção +19 Defesa 60, Fort +33, Ref +21, Von +28 Pontos de Vida 360 Deslocamento 12m (8q)\n\n"
            "Corpo a Corpo Duas pancadas +56 (2d100+25, 18/x4). "
            "Pileus Pileus colosso colosso Varrer (Livre) Quando acerta um ataque, pode fazer outro ataque.\n\n"
            "For 14, Des 2, Con 10, Int 6, Sab 6, Car 5\nTesouro Nenhum."
        )
        preencher_statblock_npc_cpu(doc_pileus, sb_pileus)
        nomes_p = [it["name"] for it in doc_pileus["items"] if it["type"] == "poder"]
        self.assertIn("Varrer", nomes_p)
        self.assertFalse(any("colosso" in n.lower() for n in nomes_p), nomes_p)

        doc_pir = _mock_npc_aucharai_completo()
        doc_pir["name"] = "Veleiro de Piratas Condenados"
        sb_pir = (
            "Veleiro de Piratas Condenados\n\nND 15\n\nMorto-vivo Colossal\n"
            "Iniciativa +15, Percepção +19 Defesa 48, Fort +22, Ref +15, Von +28 Pontos de Vida 500 Deslocamento natação 15m\n\n"
            "À Distância Canhão +41 (4d12+15 trevas). "
            "Atropelamento Etéreo (Completa) Cada criatura afetada sofre 8d6 pontos de dano. "
            "Desprezo pela Prosperidade Piratas Piratas condenados condenados Por cada T$ 100, o dano aumenta.\n\n"
            "For 10, Des 2, Con 8, Int 4, Sab 4, Car 4\nTesouro Nenhum."
        )
        preencher_statblock_npc_cpu(doc_pir, sb_pir)
        nomes_pir = [it["name"] for it in doc_pir["items"] if it["type"] == "poder"]
        self.assertIn("Atropelamento Etéreo", nomes_pir)
        self.assertIn("Desprezo pela Prosperidade", nomes_pir)

        dv = sanitizar_descricao_visual_npc(
            "Pileus Colosso",
            "Morto-vivo Grande",
            "Falsa vidente Falsa vidente Em todas as formas, pileus são astutos e inteligentes.",
        )
        self.assertEqual(dv, "Retrato de fantasia medieval de Pileus Colosso, Morto-vivo Grande, pintura digital detalhada")

        # 2. Sub-bullets de ataques por forma (Lobisomem Bárbaro)
        doc_lob = _mock_npc_aucharai_completo()
        doc_lob["name"] = "Lobisomem Bárbaro"
        sb_lob = (
            "Lobisomem Bárbaro\n\nND 5\n\nHumanoide (humano) Médio\n"
            "Iniciativa +5, Percepção +7 Defesa 25, Fort +17, Ref +11, Von +5 Pontos de Vida 240 Deslocamento 12m (8q)\n\n"
            "Corpo a Corpo Conforme sua forma (veja Mudança de Forma). "
            "• Humanoide. Machado de batalha +18 (2d12+12, x3). "
            "• Híbrida. Machado de batalha +20 (2d12+14, x3), garra +20 (2d6+8) e mordida +20 (2d6+8) ou duas garras +20 (2d6+8) e mordida +20 (2d6+8). "
            "• Lobo. Mordida +18 (2d6+6). "
            "Empatia com Lobos O lobisomem pode se comunicar com lobos.\n\n"
            "For 6, Des 3, Con 5, Int 0, Sab 2, Car 0\nTesouro Padrão."
        )
        preencher_statblock_npc_cpu(doc_lob, sb_lob)
        armas_lob = [it["name"] for it in doc_lob["items"] if it["type"] == "arma"]
        self.assertIn("Machado de batalha (Humanoide)", armas_lob)
        self.assertIn("Machado de batalha (Híbrida)", armas_lob)
        self.assertIn("Garra (Híbrida)", armas_lob)
        self.assertIn("Mordida (Lobo)", armas_lob)
        self.assertIn("Empatia com Lobos", [it["name"] for it in doc_lob["items"] if it["type"] == "poder"])

        # 3. Kerning quebrado ('M ago' -> 'Mago') e numerais romanos ('XIII') em títulos
        brutos = [
            {
                "pagina": 107,
                "texto_limpo": (
                    "Saedius Caecilianus, Legado da XIII\n\nND 16\n\nMorto-vivo Médio\n"
                    "Iniciativa +16, Percepção +16 Defesa 54, Fort +30, Ref +17, Von +23 Pontos de Vida 1.200 Deslocamento 6m\n"
                    "For 8, Des 2, Con 8, Int 4, Sab 4, Car 4\nTesouro Dobro."
                ),
            },
            {
                "pagina": 132,
                "texto_limpo": (
                    "Pileus M ago (Estágio Três)\n\nND 20\n\nMorto-vivo Médio\n"
                    "Iniciativa +26, Percepção +21 Defesa 60, Fort +21, Ref +28, Von +33 Pontos de Vida 840 Deslocamento voo 18m\n"
                    "For 4, Des 6, Con 6, Int 10, Sab 6, Car 6\nTesouro Nenhum."
                ),
            },
        ]
        segs = segmentar_ameacas(brutos, "Lote 03", "Bestiário de Arton")
        self.assertEqual([s["nome"] for s in segs], ["Saedius Caecilianus, Legado da XIII", "Pileus Mago (Estágio Três)"])

    def test_salamandra_subtipo_apos_tamanho_pericias_multilinha_e_equipamento_deshifenizado(self) -> None:
        from Data_Extract.segmentador_ameacas import segmentar_ameacas

        brutos = [
            {
                "pagina": 152,
                "texto_limpo": (
                    "Salamandra Nobre\n\nND 8\n\nEspírito Médio (salamandra)\n"
                    "Iniciativa +10, Percepção +12 Defesa 32, Fort +18, Ref +14, Von +16 Pontos de Vida 320 Deslocamento 9m\n"
                    "Corpo a Corpo Lança +24 (2d8+12).\n"
                    "For 4, Des 4, Con 5, Int 2, Sab 3, Car 4\nTesouro Padrão."
                ),
            }
        ]
        segs = segmentar_ameacas(brutos, "Lote 04", "Bestiário de Arton")
        self.assertEqual([s["nome"] for s in segs], ["Salamandra Nobre"])

        doc_sal = _mock_npc_aucharai_completo()
        doc_sal["name"] = "Salamandra Nobre"
        preencher_statblock_npc_cpu(doc_sal, segs[0]["texto_limpo"])
        self.assertEqual(doc_sal["system"]["detalhes"]["tipo"], "esp")
        self.assertEqual(doc_sal["system"]["tracos"]["tamanho"], "med")
        self.assertEqual(doc_sal["system"]["detalhes"]["raca"], "salamandra")

        doc_pc = _mock_npc_aucharai_completo()
        doc_pc["name"] = "Príncipe Centauro"
        for pk in ("ades", "atle", "inti", "reli", "sobr"):
            doc_pc["system"]["pericias"][pk] = {"outros": 0, "treinado": False}
        sb_pc = (
            "Príncipe Centauro\n\nND 12\n\nHumanoide Grande\n"
            "Iniciativa +10, Percepção +12 Defesa 38, Fort +20, Ref +14, Von +18 Pontos de Vida 500 Deslocamento 15m\n"
            "For 6, Des 2, Con 5,\n\nInt 0, Sab 6, Car 1\n\n"
            "Perícias Adestramento +20,\n\nAtletismo +20, Intimidação +15, Religião +20, Sobrevivência +22. "
            "Equipamento Gadanho\n\nmaciço, símbolo sagrado de Allihan-na. Tesouro Nenhum."
        )
        preencher_statblock_npc_cpu(doc_pc, sb_pc)
        pers = doc_pc["system"]["pericias"]
        self.assertEqual(pers["ades"]["outros"], 20)
        self.assertEqual(pers["atle"]["outros"], 20)
        self.assertEqual(pers["inti"]["outros"], 15)
        self.assertEqual(pers["reli"]["outros"], 20)
        self.assertEqual(pers["sobr"]["outros"], 22)
        self.assertIn("Allihanna", doc_pc["system"]["detalhes"]["equipamento"])
        self.assertNotIn("Allihan-na", doc_pc["system"]["detalhes"]["equipamento"])


if __name__ == "__main__":
    unittest.main()
