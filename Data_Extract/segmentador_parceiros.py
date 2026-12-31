"""
Segmentador especializado de Parceiros & Familiares T20 (`modo: "parceiros"`).

Extrai exclusivamente os blocos de regras de Parceiros e Familiares (após `Tesouro` nos
statblocks ou habilidades como `Falso Amigo`), descartando statblocks de criaturas (`ND`,
`Pontos de Vida`, `For/Des/Con`, legendas duplicadas) e preservando 100% do texto verbatim
(tipo de parceiro, `Iniciante:`, `Veterano:`, `Mestre:`, `Familiar:` e requisitos).

Módulo isolado de `Data_Extract/segmentador.py`.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any

_PREPOSICOES_MIN = {"de", "da", "do", "das", "dos", "e", "em", "a", "o", "as", "os"}

_RX_CABECALHO_CRIATURA = re.compile(
    r"(?m)^(?P<nome>(?!Tesouro\b|For\s|Per[íi]cias\b|Equipamento\b|Parceiro\b|Familiar\b|ND\b)[A-ZÁÉÍÓÚÂÊÔÃÕÇ][^\n]{1,70})\n+"
    r"(?:ND\s+(?:[0-9/]+|S\+?|-|—|–)\s*\n+)*"
    r"(?:Animal|Construto|Esp[íi]rito|Humanoide|Monstro|Morto-?vivo)"
    r"(?:\s*\([^)\n]+\))?\s+"
    r"(?:Min[úu]scul[oa]|Pequen[oa]|M[ée]di[oa]|Grande|Enorme|Colossal)\b",
)


def _norm_chave(txt: str) -> str:
    return unicodedata.normalize("NFKD", str(txt or "")).encode("ascii", "ignore").decode("ascii").lower().strip()


def _title_criatura(nome: str) -> str:
    pals = re.sub(r"\s+", " ", str(nome or "")).strip(" .,:;—-").split()
    out: list[str] = []
    for i, w in enumerate(pals):
        if i > 0 and w.lower() in _PREPOSICOES_MIN:
            out.append(w.lower())
        elif "-" in w:
            partes = w.split("-")
            out.append("-".join(p[0].upper() + p[1:].lower() if p else p for p in partes))
        else:
            out.append(w[0].upper() + w[1:].lower() if w else w)
    return " ".join(out)


def _limpar_bloco_parceiro(texto: str) -> str:
    """Deshifeniza, remove legendas duplicadas de arte e normaliza espaços sem alterar números/regras."""
    limpo = re.sub(
        r"\b([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç'’\-]{2,})\s+\1\s+(?:(de|da|do|das|dos)\s+)?([A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'’\-]{3,})\s+(?:\2\s+)?\3\b",
        "",
        texto,
        flags=re.IGNORECASE,
    )
    limpo = re.sub(
        r"\b([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç'’\-]{2,}(?:\s+[A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'’\-]{2,}){1,3})\s+\1\b",
        "",
        limpo,
        flags=re.IGNORECASE,
    )
    limpo = re.sub(r"([A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç])-\s+([a-záéíóúâêôãõç])", r"\1\2", limpo)
    limpo = re.sub(r"\s+", " ", limpo).strip()
    return limpo


def _formatar_texto_parceiro(texto_bruto: str) -> str:
    """Separa `Familiar:`, `Iniciante:`, `Veterano:` e `Mestre:` em parágrafos limpos."""
    limpo = _limpar_bloco_parceiro(texto_bruto)
    # Remove rótulo inicial solto "Parceiro " quando seguido da frase introdutória
    limpo = re.sub(r"^Parceiro\s+", "", limpo)
    # Padroniza "Familiar <texto>" -> "Familiar: <texto>"
    limpo = re.sub(r"^Familiar\s+(?!:)", "Familiar: ", limpo)
    # Separa bloco Parceiro quando vier logo após Familiar
    limpo = re.sub(r"\s+Parceiro\s+", "\n\n", limpo)
    # Separa patamares em parágrafos próprios
    for pat in ("Iniciante:", "Veterano:", "Mestre:", "Familiar:"):
        limpo = re.sub(rf"(?<!^)(?<!\n)\s+{re.escape(pat)}", f"\n\n{pat}", limpo)
    return limpo.strip()


def _extrair_nome_do_bloco(bloco: str, nome_fallback: str) -> str:
    """Infere o nome oficial da criatura parceira a partir do cabeçalho ou da frase introdutória."""
    if nome_fallback:
        return _title_criatura(nome_fallback)
    m_sub = re.search(
        r"^(?:Parceiro\s+|Familiar\s+)?(?:O|A|Um|Uma)\s+([A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'’\- ]{2,40}?)\s+(?:é\s+um\s+parceiro|familiar\b|permite\b)",
        bloco.strip(),
        re.IGNORECASE,
    )
    if m_sub:
        return _title_criatura(m_sub.group(1))
    return ""


def _cortar_bloco_ate_fim_parceiro(trecho: str) -> str:
    """
    Recebe o trecho começando em `Parceiro ...` ou `Familiar ...` e corta exatamente ao fim
    das regras de parceiro/familiar, antes do próximo título de criatura, statblock ou legenda.
    """
    # Desfaz quebras no meio de frase (após letra/vírgula/hífen/ponto-e-vírgula/dígito quando a linha seguinte continua em minúscula, número ou sinal)
    unwrapped = re.sub(r"([A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç0-9,;–—-])\n+(?=[a-záéíóúâêôãõç0-9(–—+])", r"\1 ", trecho)
    # Também junta quando a quebra ocorre após um ponto seguido de patamar/continuação de parceiro/familiar
    unwrapped = re.sub(
        r"\.\n+(?=(?:Iniciante:|Veterano:|Mestre:|Parceiro\s+|Familiar\s+|Caso\s+|Se\s+|Além\s+disso|O\s+aspecto|Um\s+|Uma\s+|Você\s+|Por\s+ser|Esta\s+|Entretanto|Alternativamente))",
        ". ",
        unwrapped,
    )
    linhas = [ln.strip() for ln in unwrapped.splitlines() if ln.strip()]
    acum: list[str] = []
    for ln in linhas:
        # Para imediatamente se encontrar próximo statblock ou cabeçalho de criatura
        if re.match(r"^(?:ND\s+|Animal\s|Construto\s|Esp[íi]rito\s|Humanoide\s|Monstro\s|Morto-?vivo\s|Iniciativa\s|Defesa\s|Pontos\s+de\s+Vida|For\s+[+\-\d])", ln):
            break
        # Para se encontrar legenda duplicada de arte (ex.: "Grifo celestial Grifo celestial", "Aspecto de Aspecto de Hyninn Hyninn")
        if re.search(
            r"^(?:([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç'’\-]{2,})\s+\1\b|([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç'’\-]{2,}(?:\s+[A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç'’\-]{2,}){1,3})\s+\2$)",
            ln,
            re.IGNORECASE,
        ):
            break
        # Se já acumulamos pelo menos 1 linha terminada em ponto e a próxima linha parece título curto de nova criatura (sem ponto final)
        if acum and acum[-1].endswith(".") and len(ln) <= 45 and not ln.endswith(".") and ln[0].isupper() and not ln.startswith(("Parceiro ", "Familiar ", "Iniciante:", "Veterano:", "Mestre:")):
            break
        acum.append(ln)
        # Se a linha começa a falar do lore de outra criatura após um parágrafo completo de Parceiro, paramos no parágrafo
        if acum and ln.endswith(".") and not re.search(r"(?:a seguir\.|como acima\.)$", ln, re.IGNORECASE):
            # Verifica se o próximo bloco continua sendo Familiar/Parceiro (tratado pelo unwrapped acima)
            pass
    return "\n".join(acum).strip()


def segmentar_parceiros(
    registros_brutos: list[dict[str, Any]],
    categoria: str,
    livro: str,
) -> list[dict[str, Any]]:
    """
    Extrai exclusivamente os blocos de Parceiros & Familiares de `registros_brutos`,
    descartando statblocks de criaturas e preservando 100% do texto verbatim de regras.
    """
    texto_total = ""
    offsets: list[tuple[int, int]] = []
    for reg in registros_brutos:
        pag = int(reg.get("pagina") or 0)
        txt = str(reg.get("texto_limpo") or reg.get("texto") or "").strip()
        if not txt:
            continue
        offsets.append((len(texto_total), pag))
        texto_total += txt + "\n\n"

    if not texto_total:
        return []

    def _pag_de_pos(pos: int) -> int:
        pag_atual = offsets[0][1] if offsets else 0
        for off, p in offsets:
            if off <= pos:
                pag_atual = p
            else:
                break
        return pag_atual

    # Mapeia posições dos cabeçalhos de criaturas (statblocks) para associar cada Parceiro/Familiar ao nome correto
    criaturas_pos: list[tuple[int, str]] = []
    for m_cr in _RX_CABECALHO_CRIATURA.finditer(texto_total):
        nm_cr = re.sub(r"\s+", " ", m_cr.group("nome")).strip(" .,:;—-")
        criaturas_pos.append((m_cr.start(), nm_cr))

    def _criatura_anterior(pos: int) -> str:
        nome_ant = ""
        for p_cr, nm in criaturas_pos:
            if p_cr <= pos:
                nome_ant = nm
            else:
                break
        return nome_ant

    saida: list[dict[str, Any]] = []
    vistos: set[str] = set()

    # 1. Padrão principal: blocos `Familiar ...` e/ou `Parceiro ...` logo após `Tesouro ... .`
    # Captura a ocorrência imediatamente após Tesouro (ou em início de linha logo após legenda de Tesouro)
    rx_bloco = re.compile(
        r"(?:Tesouro\s+[^\n.]{1,160}\.(?:\s*\([^)]+\)\.)?\s*(?:[A-ZÁÉÍÓÚÂÊÔÃÕÇ][^\n]{0,60}\n+)?)"
        r"(?P<inicio>(?:Familiar|Parceiro)\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ])",
    )

    for m in rx_bloco.finditer(texto_total):
        pos_ini = m.start("inicio")
        trecho_bruto = texto_total[pos_ini : pos_ini + 2200]
        bloco_cortado = _cortar_bloco_ate_fim_parceiro(trecho_bruto)
        if len(bloco_cortado) < 35:
            continue

        nome_cand = _criatura_anterior(pos_ini)
        nome = _extrair_nome_do_bloco(bloco_cortado, nome_cand)
        if not nome:
            continue

        chave = _norm_chave(nome)
        if chave in vistos:
            continue
        vistos.add(chave)

        texto_fmt = _formatar_texto_parceiro(bloco_cortado)
        # Rejeita se ainda houver vazamento de statblock
        if re.search(r"\b(?:Pontos\s+de\s+Vida|Iniciativa\s+[+-]\d+|Defesa\s+\d+,\s*Fort)\b", texto_fmt):
            continue

        eh_familiar_puro = texto_fmt.startswith("Familiar:") and "Iniciante:" not in texto_fmt and "é um parceiro" not in texto_fmt.lower()
        pag = _pag_de_pos(pos_ini)
        saida.append(
            {
                "nome": nome,
                "categoria": categoria,
                "subtipo": "Familiar" if eh_familiar_puro else "Parceiro",
                "pagina": pag,
                "source_sugerido": f"{livro}, p. {pag}" if pag else livro,
                "texto_limpo": texto_fmt,
                "tabelas": [],
            }
        )

    # 2. Caso especial: criaturas que atuam como parceiro via habilidade `Falso Amigo` (ex.: Aspecto de Sszzaas, p. 32)
    for m_fa in re.finditer(r"Falso Amigo\s+(.{40,420})", texto_total, re.DOTALL):
        trecho_fa = _limpar_bloco_parceiro(m_fa.group(0))
        if "falso amigo" not in trecho_fa.lower() or "veterano" not in trecho_fa.lower():
            continue
        nome_fa = _title_criatura(_criatura_anterior(m_fa.start()))
        if not nome_fa or _norm_chave(nome_fa) in vistos:
            continue
        # Corta antes da próxima habilidade após ponto final (ex.: "... (p. 327). Mudar Forma ...")
        trecho_fa = re.split(r"(?<=\.)\s+(?:Mudar Forma|Veneno|For\s+\d)\b", trecho_fa)[0].strip()
        vistos.add(_norm_chave(nome_fa))
        pag_fa = _pag_de_pos(m_fa.start())
        saida.append(
            {
                "nome": nome_fa,
                "categoria": categoria,
                "subtipo": "Parceiro",
                "pagina": pag_fa,
                "source_sugerido": f"{livro}, p. {pag_fa}" if pag_fa else livro,
                "texto_limpo": trecho_fa,
                "tabelas": [],
            }
        )

    saida.sort(key=lambda r: (int(r.get("pagina") or 0), _norm_chave(r.get("nome", ""))))
    return saida
