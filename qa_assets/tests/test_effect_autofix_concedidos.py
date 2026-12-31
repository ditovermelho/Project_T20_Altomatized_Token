"""Testes unitários para auto-fix de ActiveEffects v14 e ativação em poderes concedidos T20."""

from __future__ import annotations

import json
import unittest
from pathlib import Path

from qa_assets.effect_autofix import (
    auto_configurar_efeitos_documento,
    detectar_ativacao_poder,
)

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def _mk_poder(nome: str, desc: str, effects: list | None = None, custo: int = 0, execucao: str = "passive") -> dict:
    return {
        "name": nome,
        "type": "poder",
        "img": "modules/t20-extras/img/Icones/simbolo_teste.webp",
        "system": {
            "description": {"value": f"<p>{desc}</p>", "chat": ""},
            "ativacao": {"custo": custo, "execucao": execucao, "condicao": "", "qtd": "", "special": ""},
            "tipo": "concedido",
        },
        "effects": list(effects or []),
        "flags": {"t20-automatized": {"efeitos_sugeridos": []}},
    }


class TestEffectAutofixConcedidos(unittest.TestCase):
    def test_passivos_permanentes_rd_elemental_e_imunidade(self) -> None:
        doc_frio = _mk_poder(
            "Bênção do Frio",
            "Você recebe redução de frio 5. Além disso, se terminar o seu turno adjacente a inimigos, eles ficam enredados.",
        )
        self.assertTrue(auto_configurar_efeitos_documento(doc_frio))
        ef = doc_frio["effects"][0]
        self.assertEqual(ef["type"], "base")
        self.assertTrue(ef["transfer"])
        self.assertFalse(ef["flags"]["tormenta20"]["onuse"])
        self.assertEqual(
            [(c["key"], c["value"]) for c in ef["system"]["changes"]],
            [("system.tracos.resistencias.frio.value", "5")],
        )

        # Cláusula condicional posterior na mesma frase NÃO bloqueia o passivo incondicional anterior
        doc_fogo = _mk_poder(
            "Alma em Erupção",
            "Você recebe redução de fogo 10 e, quando causa dano, pode perder 2 pontos de vida para causar +1d8 pontos de dano de fogo.",
        )
        self.assertTrue(auto_configurar_efeitos_documento(doc_fogo))
        ef_f = doc_fogo["effects"][0]
        self.assertTrue(ef_f["transfer"])
        self.assertEqual(
            [(c["key"], c["value"]) for c in ef_f["system"]["changes"]],
            [("system.tracos.resistencias.fogo.value", "10")],
        )

        # Imunidade a medo sem vazar o '+2 em Vontade' do 'em vez disso'
        doc_medo = _mk_poder(
            "Irmão da Coragem",
            "Você se torna imune a medo (se já for imune, em vez disso recebe +2 em Vontade).",
        )
        self.assertTrue(auto_configurar_efeitos_documento(doc_medo))
        ef_m = doc_medo["effects"][0]
        self.assertTrue(ef_m["transfer"])
        self.assertEqual(
            [(c["key"], c["value"]) for c in ef_m["system"]["changes"]],
            [("system.tracos.ic.value", "medo")],
        )

    def test_condicionais_onuse_nunca_passivos(self) -> None:
        doc_espada = _mk_poder(
            "Espadachim Divino",
            "Você recebe +1 nas rolagens de dano e no multiplicador de crítico com espadas.",
        )
        self.assertTrue(auto_configurar_efeitos_documento(doc_espada))
        ef = doc_espada["effects"][0]
        self.assertFalse(ef["transfer"])
        self.assertTrue(ef["flags"]["tormenta20"]["onuse"])
        self.assertTrue(ef["system"]["onuse"])
        self.assertEqual(
            [(c["key"], c["value"]) for c in ef["system"]["changes"]],
            [("dano", "1"), ("criticoX", "1")],
        )

        doc_alcateia = _mk_poder(
            "Espírito da Alcateia",
            "Além disso, quando ataca um inimigo que você esteja flanqueando, você recebe +2 na rolagem de dano.",
        )
        self.assertTrue(auto_configurar_efeitos_documento(doc_alcateia))
        ef_a = doc_alcateia["effects"][0]
        self.assertFalse(ef_a["transfer"])
        self.assertTrue(ef_a["flags"]["tormenta20"]["onuse"])
        self.assertEqual([(c["key"], c["value"]) for c in ef_a["system"]["changes"]], [("dano", "2")])

        doc_ginete = _mk_poder(
            "Ginete Altivo",
            "Enquanto está montado sobre um cavalo, você recebe +2 em testes de ataque e em Cavalgar. Por fim, recebe +2 nas rolagens de dano com armas em investidas.",
        )
        self.assertTrue(auto_configurar_efeitos_documento(doc_ginete))
        ef_g = doc_ginete["effects"][0]
        self.assertFalse(ef_g["transfer"])
        self.assertTrue(ef_g["flags"]["tormenta20"]["onuse"])
        self.assertEqual(
            [(c["key"], c["value"]) for c in ef_g["system"]["changes"]],
            [("ataque", "2"), ("dano", "2")],
        )

        doc_polvora = _mk_poder(
            "Pólvora Sagrada",
            "Você recebe proficiência com armas de fogo. Além disso, pode gastar 1 PM para abençoar até 10 balas. Até o fim da cena, estas balas fornecem +1 na margem de ameaça e +2 nas rolagens de dano.",
        )
        self.assertTrue(auto_configurar_efeitos_documento(doc_polvora))
        self.assertEqual(doc_polvora["system"]["ativacao"]["custo"], 1)
        self.assertEqual(doc_polvora["system"]["ativacao"]["execucao"], "free")
        ef_p = doc_polvora["effects"][0]
        self.assertFalse(ef_p["transfer"])
        self.assertTrue(ef_p["flags"]["tormenta20"]["onuse"])
        self.assertEqual(
            [(c["key"], c["value"]) for c in ef_p["system"]["changes"]],
            [("criticoM", "-1"), ("dano", "2")],
        )

        doc_ego = _mk_poder(
            "Ego",
            "Quando faz um teste, você pode gastar 1 PM para receber +5 nesse teste.",
        )
        self.assertTrue(auto_configurar_efeitos_documento(doc_ego))
        self.assertEqual(doc_ego["system"]["ativacao"]["custo"], 1)
        ef_e = doc_ego["effects"][0]
        self.assertFalse(ef_e["transfer"])
        self.assertTrue(ef_e["flags"]["tormenta20"]["onuse"])
        self.assertEqual([(c["key"], c["value"]) for c in ef_e["system"]["changes"]], [("roll", "5")])

    def test_efeitos_temporarios_ativaveis_e_ativacao(self) -> None:
        doc_estrada = _mk_poder(
            "Pé na Estrada",
            "Você pode gastar 3 PM para fornecer o dom da caminhada. Até o fim da cena, as criaturas afetadas recebem +3m em deslocamento, ficam imunes às condições imóvel e lento.",
        )
        self.assertTrue(auto_configurar_efeitos_documento(doc_estrada))
        self.assertEqual(doc_estrada["system"]["ativacao"]["custo"], 3)
        self.assertEqual(doc_estrada["system"]["ativacao"]["execucao"], "free")
        ef = doc_estrada["effects"][0]
        self.assertFalse(ef["transfer"])
        self.assertTrue(ef["flags"]["tormenta20"]["durationScene"])
        self.assertEqual(
            [(c["key"], c["value"]) for c in ef["system"]["changes"]],
            [
                ("system.attributes.movement.walk", "3"),
                ("system.tracos.ic.value", "imovel"),
                ("system.tracos.ic.value", "lento"),
            ],
        )

        doc_texugo = _mk_poder(
            "Revoada de Texugos",
            "Você pode gastar uma ação de movimento e 3 PM para invocar texugos até o fim da cena. Enquanto estiverem ao seu redor, os texugos fornecem +2 em rolagens de dano corpo a corpo e na Defesa. Além disso, quando sofre dano, você pode gastar um dos texugos alados para receber RD 5 contra esse dano.",
        )
        self.assertTrue(auto_configurar_efeitos_documento(doc_texugo))
        self.assertEqual(doc_texugo["system"]["ativacao"]["custo"], 3)
        self.assertEqual(doc_texugo["system"]["ativacao"]["execucao"], "move")
        ef_t = doc_texugo["effects"][0]
        self.assertFalse(ef_t["transfer"])
        self.assertEqual(
            [(c["key"], c["value"]) for c in ef_t["system"]["changes"]],
            [
                ("system.attributes.defesa.bonus", "2"),
                ("system.modificadores.dano.cac", "2"),
            ],
        )

        doc_casco = _mk_poder(
            "Casco de Tartaruga",
            "Uma vez por rodada, quando sofre dano, você pode gastar 2 PM para receber RD 20 contra esse dano.",
        )
        self.assertTrue(auto_configurar_efeitos_documento(doc_casco))
        self.assertEqual(doc_casco["system"]["ativacao"]["custo"], 2)
        self.assertEqual(doc_casco["system"]["ativacao"]["execucao"], "reaction")
        self.assertFalse(doc_casco["effects"][0]["transfer"])
        self.assertEqual(
            [(c["key"], c["value"]) for c in doc_casco["effects"][0]["system"]["changes"]],
            [("system.tracos.resistencias.dano.value", "20")],
        )

        # Mesmo com ActiveEffect já existente, deve preencher system.ativacao
        doc_existente = _mk_poder(
            "Despertar do Gigante",
            "Você pode gastar uma ação de movimento e 3 PM para se tornar fisicamente mais imponente.",
            effects=[{"name": "Existente", "type": "base", "transfer": False, "system": {"changes": []}}],
        )
        self.assertTrue(auto_configurar_efeitos_documento(doc_existente))
        self.assertEqual(doc_existente["system"]["ativacao"]["custo"], 3)
        self.assertEqual(doc_existente["system"]["ativacao"]["execucao"], "move")
        self.assertEqual(len(doc_existente["effects"]), 1)

    def test_sem_falsos_positivos(self) -> None:
        # Lista de escolha: preenche custo, NÃO gera ActiveEffect automático
        doc_escolha = _mk_poder(
            "Natureza Gloriosa",
            "Você pode gastar 2 PM para assumir forma animalesca. Quando faz isso, você recebe dois benefícios a sua escolha entre os seguintes: +2 na Defesa; +6m de deslocamento; ou +5 em Atletismo e Fortitude.",
        )
        self.assertTrue(auto_configurar_efeitos_documento(doc_escolha))
        self.assertEqual(doc_escolha["system"]["ativacao"]["custo"], 2)
        self.assertEqual(doc_escolha["effects"], [])

        # Redução de custo em magia (-1 PM) NÃO dispara ativacao.custo
        doc_mascara = _mk_poder(
            "Máscara Mística",
            "Se estiver usando uma máscara, você pode lançar Disfarce Ilusório. Caso aprenda essa magia, seu custo diminui em –1 PM.",
        )
        self.assertFalse(auto_configurar_efeitos_documento(doc_mascara))
        self.assertEqual(doc_mascara["system"]["ativacao"]["custo"], 0)
        self.assertEqual(doc_mascara["effects"], [])

        # Recuperação de PV/PM em poção NÃO gera bônus máximo de PV/PM
        doc_agua = _mk_poder(
            "Água da Vida",
            "Beber essa água mágica é uma ação padrão e recupera 2d8+2 PV e 1d4+1 PM.",
        )
        self.assertFalse(auto_configurar_efeitos_documento(doc_agua))
        self.assertEqual(doc_agua["system"]["ativacao"]["custo"], 0)
        self.assertEqual(doc_agua["effects"], [])

        # Invocação com custo e ação padrão: preenche ativacao sem efeito espúrio
        doc_colmeia = _mk_poder(
            "Chamado da Colmeia",
            "Você pode gastar 1 PM e uma ação padrão para invocar um enxame de abelhas Grande.",
        )
        self.assertTrue(auto_configurar_efeitos_documento(doc_colmeia))
        self.assertEqual(doc_colmeia["system"]["ativacao"]["custo"], 1)
        self.assertEqual(doc_colmeia["system"]["ativacao"]["execucao"], "action")
        self.assertEqual(doc_colmeia["effects"], [])

        # Detector direto de ativação para variável com mínimo
        self.assertEqual(
            detectar_ativacao_poder("voce pode gastar uma quantidade de pm limitada por sua sabedoria (minimo de 1)"),
            {"custo": 1, "execucao": "free"},
        )

    def test_lote_deuses_menores_schema_v14(self) -> None:
        caminho = PROJECT_ROOT / "foundrymodule" / "foundry_deuses_menores_poderes.json"
        if not caminho.exists():
            self.skipTest("Arquivo foundry_deuses_menores_poderes.json não encontrado.")
        docs = json.loads(caminho.read_text(encoding="utf-8"))
        self.assertEqual(len(docs), 56)
        com_efeito = [d for d in docs if d.get("effects")]
        com_custo = [d for d in docs if (d.get("system", {}).get("ativacao", {}).get("custo") or 0) > 0]
        self.assertGreaterEqual(len(com_efeito), 30)
        self.assertGreaterEqual(len(com_custo), 25)
        for d in com_efeito:
            for ef in d["effects"]:
                self.assertEqual(ef.get("type"), "base")
                self.assertIn("changes", ef.get("system", {}))
                if ef.get("flags", {}).get("tormenta20", {}).get("onuse"):
                    self.assertFalse(ef.get("transfer"), f"Efeito onuse em {d['name']} não pode ter transfer=True")


if __name__ == "__main__":
    unittest.main()
