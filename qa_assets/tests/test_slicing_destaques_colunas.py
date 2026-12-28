import sys
import unittest
from pathlib import Path

import pymupdf

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_EXTRACT_DIR = PROJECT_ROOT / "Data_Extract"
if str(DATA_EXTRACT_DIR) not in sys.path:
    sys.path.insert(0, str(DATA_EXTRACT_DIR))

from slicing import _extrair_subblocos_por_estilo, obter_areas_destaque


class _FakePage:
    def __init__(self, width: float, height: float, drawings=None, text_dict=None):
        self.rect = pymupdf.Rect(0.0, 0.0, width, height)
        self._drawings = drawings or []
        self._text_dict = text_dict or {"blocks": []}

    def get_drawings(self):
        return self._drawings

    def get_text(self, mode="dict"):
        assert mode == "dict"
        return self._text_dict


class TestSlicingDestaquesColunas(unittest.TestCase):
    def test_obter_areas_destaque_ignora_fundo_spread(self):
        page = _FakePage(
            581.1,
            779.5,
            drawings=[
                # Fundo de spread (2 páginas) como no Bestiário de Arton
                {"fill": (0.0, 0.0, 0.0), "rect": pymupdf.Rect(-602.4, -15.6, 595.3, 793.7)},
                # Quadro de destaque real (~24% da página)
                {"fill": (0.72, 0.16, 0.16), "rect": pymupdf.Rect(46.6, 0.0, 277.8, 476.2)},
            ],
        )
        areas = obter_areas_destaque(page)
        self.assertEqual(len(areas), 1)
        self.assertAlmostEqual(areas[0].x0, 46.6, places=1)
        self.assertAlmostEqual(areas[0].x1, 277.8, places=1)

    def test_extrair_subblocos_separa_colunas_no_mesmo_block(self):
        # Simula p.24 do Bestiário: 'Consultando' (col esq, 13pt) e 'ND 8' (col dir, 14.4pt)
        # agrupados no mesmo block pelo PyMuPDF
        page = _FakePage(
            581.1,
            779.5,
            text_dict={
                "blocks": [
                    {
                        "type": 0,
                        "bbox": (69.1, 52.5, 499.6, 77.8),
                        "lines": [
                            {
                                "bbox": (69.1, 52.5, 147.1, 69.7),
                                "spans": [{"text": "Consultando", "size": 13.0, "flags": 0}],
                            },
                            {
                                "bbox": (475.0, 62.6, 499.6, 77.8),
                                "spans": [{"text": "ND 8", "size": 14.4, "flags": 0}],
                            },
                        ],
                    }
                ]
            },
        )
        subblocos = _extrair_subblocos_por_estilo(page)
        self.assertEqual(len(subblocos), 2)
        self.assertEqual(subblocos[0][4], "Consultando")
        self.assertLess(subblocos[0][2], 290.0)
        self.assertEqual(subblocos[1][4], "ND 8")
        self.assertGreater(subblocos[1][0], 450.0)


if __name__ == "__main__":
    unittest.main()
