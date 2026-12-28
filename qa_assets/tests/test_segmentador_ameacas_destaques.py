"""
Testes permanentes de regressão para exportação automática de caixas de destaque
(`*_destaques.jsonl`) no modo `ameacas` (`Data_Extract/segmentador_ameacas.py` + `segmentador.py`).
"""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))
if str(PROJECT_ROOT / "Data_Extract") not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT / "Data_Extract"))

from Data_Extract.segmentador_ameacas import exportar_destaques_ameacas, extrair_destaques_ameacas


class TestSegmentadorAmeacasDestaques(unittest.TestCase):
    def test_extrai_e_exporta_destaques_com_metadados_deshifenizacao_e_deduplicacao(self) -> None:
        paginas = [
            {
                "pagina": 20,
                "categoria": "Criaturas Lote 01",
                "source_sugerido": "Bestiário de Arton, p. 20",
                "texto_limpo": "Abelha-Grifo...",
                "destaques": [
                    {
                        "nome": "Tesouros das Abelhas-Grifo",
                        "categoria": "Criaturas Lote 01",
                        "pagina": 20,
                        "source_sugerido": "Bestiário de Arton, p. 20",
                        "texto_limpo": "Cera de Abelha-Grifo. Usada para constru- ir itens alquímicos valiosos em Arton.",
                        "tabelas": [{"titulo": "Custos", "linhas": [["Cera", "T$ 50"]]}],
                    },
                    # Duplicata na mesma página (deve ser ignorada)
                    {
                        "nome": "Tesouros das Abelhas-Grifo",
                        "pagina": 20,
                        "texto_limpo": "Cera de Abelha-Grifo repetida na mesma página com texto longo.",
                    },
                    # Ruído curto (< 30 chars, deve ser ignorado)
                    {
                        "nome": "Ruído",
                        "pagina": 20,
                        "texto_limpo": "Curto demais.",
                    },
                ],
            },
            {
                "pagina": 25,
                "categoria": "Criaturas Lote 01",
                "source_sugerido": "Bestiário de Arton, p. 25",
                "texto_limpo": "Ankthyr...",
                "destaques": [
                    {
                        "nome": "Carapaça de Ankthyr",
                        "pagina": 25,
                        "texto_limpo": "Carapaças de ankthyr podem ser usadas para fabricar armadu- ras resistentes e leves.",
                    }
                ],
            },
        ]

        extraidos = extrair_destaques_ameacas(paginas, "Criaturas Lote 01", "Bestiário de Arton")
        self.assertEqual([d["nome"] for d in extraidos], ["Tesouros das Abelhas-Grifo", "Carapaça de Ankthyr"])
        self.assertIn("construir", extraidos[0]["texto_limpo"])
        self.assertNotIn("constru- ir", extraidos[0]["texto_limpo"])
        self.assertEqual(len(extraidos[0]["tabelas"]), 1)
        self.assertIn("armaduras", extraidos[1]["texto_limpo"])
        self.assertEqual(extraidos[1]["source_sugerido"], "Bestiário de Arton, p. 25")

        with tempfile.TemporaryDirectory() as td:
            out_main = Path(td) / "extraido_bestiario_criaturas_lote_01.jsonl"
            dest_path, exportados = exportar_destaques_ameacas(paginas, out_main, "Criaturas Lote 01", "Bestiário de Arton")
            self.assertIsNotNone(dest_path)
            assert dest_path is not None
            self.assertEqual(dest_path.name, "extraido_bestiario_criaturas_lote_01_destaques.jsonl")
            self.assertTrue(dest_path.exists())
            linhas = [json.loads(ln) for ln in dest_path.read_text(encoding="utf-8").splitlines() if ln.strip()]
            self.assertEqual(len(linhas), 2)
            self.assertEqual(len(exportados), 2)

    def test_nao_cria_arquivo_vazio_quando_nao_ha_destaques(self) -> None:
        paginas = [
            {"pagina": 10, "texto_limpo": "Criatura sem destaques.", "destaques": []},
            {"pagina": 11, "texto_limpo": "Outra criatura.", "destaques": [{"nome": "Curto", "texto_limpo": "Só 12 chars."}]},
        ]
        with tempfile.TemporaryDirectory() as td:
            out_main = Path(td) / "extraido_sem_destaques.jsonl"
            dest_path, exportados = exportar_destaques_ameacas(paginas, out_main, "Teste", "Livro")
            self.assertIsNone(dest_path)
            self.assertEqual(exportados, [])
            self.assertFalse((Path(td) / "extraido_sem_destaques_destaques.jsonl").exists())


if __name__ == "__main__":
    unittest.main()
