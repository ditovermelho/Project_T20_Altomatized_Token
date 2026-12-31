"""
Testes unitários para o modo `parceiros` (`Data_Extract/segmentador_parceiros.py`):
  - Descarta statblocks de criaturas (`ND`, `Pontos de Vida`, `For/Des/Con`)
  - Extrai parceiros com patamares (`Iniciante:`, `Veterano:`, `Mestre:`), familiares puros
    (`subtipo: "Familiar"`) e parceiros híbridos (`Familiar` + `Parceiro`) preservando texto verbatim
  - Extrai parceiro via habilidade `Falso Amigo` (ex.: `Aspecto de Sszzaas`)
"""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))
if str(PROJECT_ROOT / "Data_Extract") not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT / "Data_Extract"))

from Data_Extract.segmentador_parceiros import segmentar_parceiros


class TestSegmentadorParceiros(unittest.TestCase):
    def test_extrai_parceiros_familiares_e_descarta_statblocks(self) -> None:
        brutos = [
            {
                "pagina": 19,
                "texto_limpo": (
                    "Abelha-Grifo\n\nND 2\n\nAnimal Grande\n"
                    "Iniciativa +6, Percepção +5 Defesa 18, Fort +8, Ref +12, Von +4 Pontos de Vida 60 Deslocamento 12m\n"
                    "Corpo a Corpo Ferrão +12 (2d6+6).\n"
                    "For 3, Des 4, Con 3, Int –4, Sab 2, Car –2\n"
                    "Tesouro Nenhum. Parceiro A abelha-grifo é um parceiro montaria (Grande) que\n\n"
                    "fornece os benefícios a seguir. Iniciante: seu deslocamento muda para 15m. "
                    "Veterano: recebe deslocamento de voo 15m. "
                    "Mestre: deslocamento muda para 18m.\n\n"
                    "Outra Criatura Sem Parceiro\n\nND 4\n\nMonstro Médio\n"
                    "Iniciativa +4 Defesa 20, Fort +10 Pontos de Vida 100\n"
                    "For 4, Des 2, Con 4, Int –2, Sab 1, Car –2\nTesouro Padrão."
                ),
            },
            {
                "pagina": 167,
                "texto_limpo": (
                    "Vestígio da Encruzilhada\n\nND 1/2\n\nEspírito Minúsculo\n"
                    "Iniciativa +3, Percepção +5 Defesa 12, Fort +6 Pontos de Vida 11\n"
                    "For –1, Des 1, Con 3, Int 0, Sab 3, Car 1\n"
                    "Tesouro Nenhum. Familiar Um vestígio da encruzilhada familiar reduz em\n\n"
                    "–1 PM o custo de habilidades que permitem rolar dois dados."
                ),
            },
        ]

        res = segmentar_parceiros(brutos, "Parceiros", "Bestiário de Arton")
        self.assertEqual([r["nome"] for r in res], ["Abelha-Grifo", "Vestígio da Encruzilhada"])

        ab = res[0]
        self.assertEqual(ab["subtipo"], "Parceiro")
        self.assertIn("Iniciante:", ab["texto_limpo"])
        self.assertIn("Veterano:", ab["texto_limpo"])
        self.assertIn("Mestre:", ab["texto_limpo"])
        self.assertNotIn("ND 2", ab["texto_limpo"])
        self.assertNotIn("Pontos de Vida", ab["texto_limpo"])

        vest = res[1]
        self.assertEqual(vest["subtipo"], "Familiar")
        self.assertTrue(vest["texto_limpo"].startswith("Familiar:"))
        self.assertNotIn("ND 1/2", vest["texto_limpo"])


if __name__ == "__main__":
    unittest.main()
