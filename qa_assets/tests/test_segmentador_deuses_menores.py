"""Testes unitários para o segmentador de Deuses Menores e suporte de ícones no structurer."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))
if str(PROJECT_ROOT / "Data_Extract") not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT / "Data_Extract"))

from Data_Extract.segmentador_deuses_menores import segmentar_deuses_menores
from LLM_Structurer import structurer


class TestSegmentadorDeusesMenores(unittest.TestCase):
    def test_extracao_deus_simbolo_poder_limpeza_glifo_legenda_e_epigrafe(self) -> None:
        paginas = [
            {
                "pagina": 10,
                "texto_limpo": (
                    "deuses menores de arton\n\n"
                    "Apis\n\n"
                    "Deusa das Abelhas\n\n"
                    "Mortal ascendido, status divino 3\n\n"
                    "Apis é a rainha de todas as abelhas.\n\n"
                    "Apis, a Deusa Apis, a Deusa Menor das Abelhas Menor das Abelhas\n\n"
                    "Crenças e Objetivos. Proteger a colmeia.\n\n"
                    "Símbolo Sagrado. Uma abelha em um hexágono\n"
                    "imitando um favo de mel.\n\n"
                    "Canalizar Energia. Qualquer.\n\n"
                    "Arma Preferida. Lança.\n\n"
                    "Devotos. Dahllan, druidas.\n\n"
                    "Obrigações & Restrições. Não matar abelhas.\n\n"
                    "Chamado da Colmeia\n\n"
                    "poder concedido Você pode gastar 1 PM para invocar um enxame de abelhas que causa 2d6 de dano. e\n\n"
                    "“O mel é doce, a ferroada nem tanto.”\n"
                    "— Druida anônimo\n"
                ),
                "destaques": [],
            }
        ]

        poderes, regras = segmentar_deuses_menores(paginas, "Deuses Menores de Arton", "Guia de Deuses Menores")

        self.assertEqual(len(regras), 1)
        self.assertEqual(regras[0]["nome"], "Apis")
        self.assertEqual(regras[0]["source_sugerido"], "Guia de Deuses Menores, p10")
        self.assertNotIn("Apis, a Deusa Apis, a Deusa", regras[0]["texto_limpo"])
        self.assertFalse(regras[0]["texto_limpo"].endswith(" e"))

        self.assertEqual(len(poderes), 1)
        pod = poderes[0]
        self.assertEqual(pod["nome"], "Chamado da Colmeia")
        self.assertEqual(pod["subtipo"], "concedido")
        self.assertEqual(pod["icone_sugerido"], "simbolo_apis.webp")
        self.assertEqual(pod["icone_nome_fila"], "Símbolo Sagrado — Apis")
        self.assertEqual(
            pod["descricao_visual_sugerida"],
            "Símbolo sagrado de Apis: Uma abelha em um hexágono imitando um favo de mel.",
        )
        self.assertIn("2d6 de dano.", pod["texto_limpo"])
        self.assertNotIn("2d6 de dano. e", pod["texto_limpo"])
        self.assertNotIn("Druida anônimo", pod["texto_limpo"])
        self.assertTrue(pod["texto_limpo"].endswith("Deus Menor: Apis."))

    def test_deus_com_dois_poderes_compartilhando_icone_e_destaques(self) -> None:
        paginas = [
            {
                "pagina": 42,
                "texto_limpo": (
                    "Rhond\n\n"
                    "Deus das Armas\n\n"
                    "Mortal ascendido, status divino 3\n\n"
                    "Ferreiro divino.\n\n"
                    "Símbolo Sagrado. Uma espada, um machado e um martelo sobre uma bigorna.\n\n"
                    "Canalizar Energia. Qualquer.\n\n"
                    "Forja Sagrada poder concedido\n"
                    "Você recebe +2 em Ofício (armeiro). e\n"
                ),
                "destaques": [
                    {
                        "nome": "Obrigações & Restrições",
                        "pagina": 42,
                        "texto_limpo": (
                            "Devotos de Rhond devem afiar armas diariamente.\n\n"
                            "Artista das Armas\n\n"
                            "poder concedido Você infunde armas com uma fagulha divina. e"
                        ),
                    }
                ],
            }
        ]

        poderes, regras = segmentar_deuses_menores(paginas, "Deuses Menores de Arton", "Guia de Deuses Menores")

        self.assertEqual(len(regras), 1)
        self.assertEqual(len(poderes), 2)
        self.assertEqual([p["nome"] for p in poderes], ["Forja Sagrada", "Artista das Armas"])
        for pod in poderes:
            self.assertEqual(pod["icone_sugerido"], "simbolo_rhond.webp")
            self.assertEqual(pod["icone_nome_fila"], "Símbolo Sagrado — Rhond")
            self.assertEqual(
                pod["descricao_visual_sugerida"],
                "Símbolo sagrado de Rhond: Uma espada, um machado e um martelo sobre uma bigorna.",
            )
            self.assertNotIn(". e", pod["texto_limpo"])
            self.assertTrue(pod["texto_limpo"].endswith("Deus Menor: Rhond."))

    def test_structurer_usa_icone_sugerido_descricao_visual_e_deduplica_fila(self) -> None:
        registros = [
            {
                "nome": "Forja Sagrada",
                "categoria": "Deuses Menores de Arton",
                "subtipo": "concedido",
                "pagina": 42,
                "source_sugerido": "Guia de Deuses Menores, p42",
                "texto_limpo": "Você recebe +2 em Ofício (armeiro).\n\nDeus Menor: Rhond.",
                "icone_sugerido": "simbolo_rhond.webp",
                "icone_nome_fila": "Símbolo Sagrado — Rhond",
                "descricao_visual_sugerida": "Símbolo sagrado de Rhond: Uma bigorna com armas cruzadas.",
            },
            {
                "nome": "Artista das Armas",
                "categoria": "Deuses Menores de Arton",
                "subtipo": "concedido",
                "pagina": 42,
                "source_sugerido": "Guia de Deuses Menores, p42",
                "texto_limpo": "Você infunde armas com uma fagulha divina.\n\nDeus Menor: Rhond.",
                "icone_sugerido": "simbolo_rhond.webp",
                "icone_nome_fila": "Símbolo Sagrado — Rhond",
                "descricao_visual_sugerida": "Símbolo sagrado de Rhond: Uma bigorna com armas cruzadas.",
            },
        ]

        resposta_ia_fake = {
            "tipo_foundry": "poder",
            "pack_sugerido": "poderes-extras",
            "resumo_mecanico": "Resumo teste",
            "efeitos_sugeridos": [],
            "descricao_visual": "Descrição genérica da IA que NÃO deve sobrescrever a oficial",
        }

        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            entrada = tmp / "extraido_teste_deuses.jsonl"
            entrada.write_text(
                "\n".join(json.dumps(r, ensure_ascii=False) for r in registros) + "\n",
                encoding="utf-8",
            )
            out_foundry = tmp / "foundry_teste.json"
            out_fila = tmp / "fila_teste.json"

            with (
                patch.object(structurer, "OllamaClient") as mock_cli_cls,
                patch.object(structurer, "gerar_com_retry", return_value=resposta_ia_fake),
            ):
                mock_cli_cls.return_value.descarregar_vram.return_value = None
                res_foundry, res_fila = structurer.processar_lote(
                    arquivo_entrada=entrada,
                    model="modelo-fake",
                    base_url="http://localhost:11434",
                    pasta_icones_foundry="modules/t20-extras/img/Icones",
                    pasta_templates=structurer.TEMPLATES_PACKS_DIR,
                    pasta_regras=structurer.REGRAS_DIR,
                    caso="poderes-extras",
                    tipo_padrao="poder",
                    pack_padrao="poderes-extras",
                    subtipo_caso="concedido",
                    chaves=None,
                    inicio=0,
                    limite=None,
                    pasta_mundo="Guia de Deuses Menores / Poderes Concedidos",
                    out_foundry_override=out_foundry,
                    out_fila_override=out_fila,
                )

            docs = json.loads(res_foundry.read_text(encoding="utf-8"))
            self.assertEqual(len(docs), 2)
            for doc in docs:
                self.assertEqual(doc["img"], "modules/t20-extras/img/Icones/simbolo_rhond.webp")

            self.assertIsNotNone(res_fila)
            fila = json.loads(res_fila.read_text(encoding="utf-8"))
            self.assertEqual(len(fila), 1)
            self.assertEqual(
                fila[0],
                {
                    "nome": "Símbolo Sagrado — Rhond",
                    "descricao_visual": "Símbolo sagrado de Rhond: Uma bigorna com armas cruzadas.",
                    "arquivo_saida": "simbolo_rhond.webp",
                },
            )


if __name__ == "__main__":
    unittest.main()
