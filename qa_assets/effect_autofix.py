"""
Auto-configuração de ActiveEffects Foundry v14 (`type: "base"`, `system.changes[]`),
detecção de ativações com gasto de PM e ícones genéricos do módulo `t20-extras`.

Módulo extraído de `qa_assets/validar_foundry.py`.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any

# Ícones genéricos já existentes em modules/t20-extras/img/Icones/ (NÃO devem gerar fila de imagem nova)
ICONES_GENERICOS_MODULO = {
    "melhoria": "Melhoria.webp",
    "encanto": "Encanto.webp",
    "maldicao": "amaldicoado.webp",
    "poder_geral": "poder%20geral.webp",
    "poder_destino": "poder%20geral.webp",
    "poder_combate": "poder%20de%20combate.webp",
    "poder_magia": "poder%20magico.webp",
    "poder_tormenta": "poder%20da%20tormenta.webp",
    "poder_raca": "poder%20de%20ra%C3%A7a.webp",
    "poder_grupo": "poder%20de%20grupo.webp",
    "equipamento_generico": "equipamentos.webp",
}
ICONES_GENERICOS_SET = {v.lower() for v in ICONES_GENERICOS_MODULO.values()} | {
    "melhoria.webp", "encanto.webp", "amaldicoado.webp", "equipamentos.webp",
    "poder geral.webp", "poder de combate.webp", "poder magico.webp",
    "poder da tormenta.webp", "poder de raça.webp", "poder de grupo.webp",
}

MAPA_PERICIAS_AUTO = {
    "acrobacia": "acro", "adestramento": "ades", "atletismo": "atle", "atuacao": "atua",
    "cavalgar": "cava", "conhecimento": "conh", "cura": "cura", "diplomacia": "dipl",
    "enganacao": "enga", "fortitude": "fort", "furtividade": "furt", "guerra": "guer",
    "iniciativa": "inic", "intimidacao": "inti", "intuicao": "intu", "investigacao": "inve",
    "jogatina": "joga", "ladinagem": "ladi", "luta": "luta", "misticismo": "mist",
    "nobreza": "nobr", "percepcao": "perc", "pilotagem": "pilo", "pontaria": "pont",
    "reflexos": "refl", "religiao": "reli", "sobrevivencia": "sobr", "vontade": "vont",
}
MAPA_ATRIBUTOS_AUTO = {
    "forca": "for", "destreza": "des", "constituicao": "con",
    "inteligencia": "int", "sabedoria": "sab", "carisma": "car",
}
MAPA_RD_TIPO_AUTO = {
    "acido": "acido", "corte": "corte", "eletricidade": "eletricidade",
    "fogo": "fogo", "frio": "frio", "impacto": "impacto", "luz": "luz",
    "perfuracao": "perfuracao", "psiquico": "psiquico", "trevas": "trevas",
    "veneno": "veneno",
}
CONDICOES_IMUNIDADE_T20 = {
    "abalado": "abalado", "alquebrado": "alquebrado", "apavorado": "apavorado",
    "atordoado": "atordoado", "caido": "caido", "cego": "cego",
    "confuso": "confuso", "desprevenido": "desprevenido", "doenca": "doenca",
    "doencas": "doenca", "enredado": "enredado", "envenenado": "envenenado",
    "exausto": "exausto", "fascinado": "fascinado", "fatigado": "fatigado",
    "imovel": "imovel", "inconsciente": "inconsciente", "lento": "lento",
    "medo": "medo", "ofuscado": "ofuscado", "paralisado": "paralisia",
    "paralisia": "paralisia", "pasmo": "pasmo", "petrificado": "petrificado",
    "sangrando": "sangrando", "surdo": "surdo", "surpreendido": "surpreendido",
    "veneno": "veneno", "vulneravel": "vulneravel",
}

_MAPA_EXEC_T20 = {
    "padrao": "action",
    "de movimento": "move",
    "movimento": "move",
    "completa": "full",
    "livre": "free",
    "reacao": "reaction",
}

_RX_ATIVACAO_PM = re.compile(
    r"(?:gastar|pagar|gastando)\s+"
    r"(?:(?:uma\s+)?a[çc][ãa]o\s+(?P<exec>padr[ãa]o|movimento|completa|livre|rea[çc][ãa]o)\s+e\s+)?"
    r"(?P<custo>\d+)\s*pm\s+(?:para\s+)?(?P<texto>[^.]{8,160})",
    re.IGNORECASE,
)

_RX_PODER_EXEC_PM = re.compile(
    r"\b(?:pode\s+gastar|gastar|gastando|pagar)\s+"
    r"(?:uma\s+)?acao\s+(?P<exec>padrao|de\s+movimento|movimento|completa|livre|reacao)\s+e\s+"
    r"(?P<custo>\d+)\s*pm\b",
    re.IGNORECASE,
)
_RX_PODER_PM_EXEC = re.compile(
    r"\b(?:pode\s+gastar|gastar|gastando|pagar)\s+"
    r"(?P<custo>\d+)\s*pm\s+e\s+(?:uma\s+)?acao\s+"
    r"(?P<exec>padrao|de\s+movimento|movimento|completa|livre|reacao)\b",
    re.IGNORECASE,
)
_RX_PODER_PM_SOLO = re.compile(
    r"\b(?:pode\s+gastar|gastar|gastando|pagar)\s+(?P<custo>\d+)\s*pm\b",
    re.IGNORECASE,
)
_RX_PODER_PM_VAR = re.compile(
    r"\bpode\s+gastar\s+uma\s+quantidade\s+de\s+pm\b[^.]{0,70}\(minimo\s+de\s+(?P<custo>\d+)\)",
    re.IGNORECASE,
)
_RX_GATILHO_REACAO = re.compile(
    r"\b(?:quando\s+(?:sofre\s+dano|erra\s+um\s+ataque|uma\s+criatura\b[^.]{0,45}faz\s+um\s+teste"
    r"|voce\s+ou\s+um\s+aliado\b[^.]{0,45}(?:faz\s+um\s+teste|sofre\s+dano))"
    r"|sempre\s+que\s+fizer\s+um\s+teste\s+de\s+(?:vontade|fortitude|reflexos)\s+para\s+resistir)\b",
    re.IGNORECASE,
)

_MAPA_EXEC_PM = {
    "padrao": "padrao",
    "movimento": "movimento",
    "completa": "completa",
    "livre": "livre",
    "reacao": "reacao",
}


def detectar_icone_generico(doc: dict[str, Any]) -> str | None:
    """Retorna o nome do ícone genérico já existente no módulo quando o item não precisa de ícone exclusivo."""
    tipo_low = str(doc.get("type", "")).strip().lower()
    nome_low = unicodedata.normalize("NFKD", str(doc.get("name", ""))).encode("ascii", "ignore").decode("ascii").lower()
    pasta_low = unicodedata.normalize("NFKD", str(doc.get("pasta_mundo") or doc.get("flags", {}).get("t20-automatized", {}).get("pasta_mundo") or "")).encode("ascii", "ignore").decode("ascii").lower()
    subtipo = unicodedata.normalize("NFKD", str(doc.get("system", {}).get("subtipo") or doc.get("system", {}).get("tipo") or "")).encode("ascii", "ignore").decode("ascii").lower()

    if "melhoria" in nome_low or "melhoria" in pasta_low:
        return ICONES_GENERICOS_MODULO["melhoria"]
    if "encanto" in nome_low or "encanto" in pasta_low:
        return ICONES_GENERICOS_MODULO["encanto"]
    if "maldicao" in nome_low or "maldicoes" in nome_low or "maldicao" in pasta_low:
        return ICONES_GENERICOS_MODULO["maldicao"]
    if tipo_low == "poder":
        if "combate" in subtipo or "poderes de combate" in pasta_low:
            return ICONES_GENERICOS_MODULO["poder_combate"]
        if "magia" in subtipo or "poderes de magia" in pasta_low:
            return ICONES_GENERICOS_MODULO["poder_magia"]
        if "tormenta" in subtipo or "poderes da tormenta" in pasta_low:
            return ICONES_GENERICOS_MODULO["poder_tormenta"]
        if "raca" in subtipo or "racial" in subtipo or "poderes de raca" in pasta_low:
            return ICONES_GENERICOS_MODULO["poder_raca"]
        if "grupo" in subtipo or "grupo" in pasta_low:
            return ICONES_GENERICOS_MODULO["poder_grupo"]
        if "destino" in subtipo or "geral" in subtipo or "destino" in pasta_low:
            return ICONES_GENERICOS_MODULO["poder_geral"]
    return None


def detectar_ativacao_pm_na_descricao(doc: dict[str, Any]) -> dict[str, Any] | None:
    """
    Detecta ativações com gasto de PM na descrição de `arma` ou `equipamento`
    (ex.: 'gastar 1 PM para explodir dados ímpares', 'gastar uma ação completa e 5 PM para...').
    """
    tipo_low = str(doc.get("type", "")).strip().lower()
    if tipo_low not in {"arma", "equipamento"}:
        return None
    system = doc.get("system") if isinstance(doc.get("system"), dict) else {}
    desc_html = str(system.get("description", {}).get("value", ""))
    desc = re.sub(r"<[^>]+>", " ", desc_html)
    desc = re.sub(r"\s+", " ", desc).strip()
    if not desc:
        return None
    norm = unicodedata.normalize("NFD", desc).encode("ascii", "ignore").decode("ascii").lower()
    m = _RX_ATIVACAO_PM.search(norm)
    if not m:
        return None
    custo = int(m.group("custo"))
    if custo <= 0 or custo > 20:
        return None
    exec_raw = (m.group("exec") or "").strip()
    exec_norm = _MAPA_EXEC_PM.get(exec_raw, "")
    trecho_orig = desc
    for sent in re.split(r"(?<=[.!?])\s+", desc):
        s_norm = unicodedata.normalize("NFD", sent).encode("ascii", "ignore").decode("ascii").lower()
        if _RX_ATIVACAO_PM.search(s_norm):
            trecho_orig = sent.strip()
            break
    return {"custo": custo, "execucao": exec_norm, "descricao": trecho_orig[:260]}


_RX_EXEC_PM_PODER = re.compile(
    r"\(\s*(?P<exec>Padr[ãa]o|Movimento|Livre|Completa|Rea[çc][ãa]o)(?:\s*,\s*(?P<custo>\d+)\s*PM)?[^)]*\)",
    re.IGNORECASE,
)


_RX_PODER_ATIVADO = re.compile(
    r"\b(?:pode\s+gastar|gastar|gastando|pagar)\s+(?:(?:uma\s+)?acao\s+(?:padrao|de\s+movimento|movimento|completa|livre|reacao)\s+e\s+)?\d+\s*pm\b"
    r"|\b(?:pode\s+gastar|gastar|gastando|pagar)\s+\d+\s*pm\s+e\s+(?:uma\s+)?acao\b"
    r"|\bpode\s+gastar\s+uma\s+quantidade\s+de\s+pm\b"
    r"|\b(?:pode\s+gastar|gastar)\s+uma\s+acao\s+(?:padrao|de\s+movimento|movimento|completa)\b"
    r"|\bacao\s+(?:padrao|de\s+movimento|completa)\s+e\s+\d+\s*pm\b",
    re.IGNORECASE,
)

_RX_LISTA_ESCOLHA = re.compile(
    r"\b(?:beneficios?|opcoes?|efeitos?)\s+a\s+sua\s+escolha\s+entre\b"
    r"|\ba\s+sua\s+escolha\s+entre\s+os\s+seguintes\b"
    r"|\bescolha\s+(?:um|uma|dois|duas|tres)\s+(?:dos?|das?)\s+(?:seguintes|efeitos|beneficios)\b",
    re.IGNORECASE,
)

_RX_CONDICAO_PREFIXO = re.compile(
    r"\b(?:enquanto\s+est(?:a|iver|ao|iverem)|quando\s+(?:ataca|faz|fizer|esta|estiver|sofre|erra|causa)"
    r"|se\s+(?:voce\s+)?(?:estiver|passar|fizer|terminar|tiver|descansar)"
    r"|sempre\s+que\b|contra\s+(?:criaturas|inimigos|ele|esse\s+dano))\b",
    re.IGNORECASE,
)
_RX_CONDICAO_SUFIXO = re.compile(
    r"\b(?:contra\s+(?:criaturas|inimigos|ele|esse\s+dano)"
    r"|em\s+(?:terreno\s+elevado|investidas?|uma\s+comunidade|uma\s+area\s+de\s+escuridao)"
    r"|com\s+espadas?)\b",
    re.IGNORECASE,
)


def _eh_bonus_condicional(norm: str, pos: int) -> bool:
    """Retorna True se o bônus na posição `pos` vier sob condição 'em vez disso' / 'se já for...'."""
    ctx = norm[max(0, pos - 64):pos]
    ultima_frase = ctx.rsplit(".", 1)[-1]
    return bool(re.search(r"\b(?:em\s+vez\s+disso|se\s+ja\s+(?:for|tiver|possuir))\b", ultima_frase))


def _eh_frase_condicional(norm: str, pos: int) -> bool:
    """Retorna True se a cláusula contendo `pos` depender de condição situacional (nunca passivo permanente)."""
    ini = norm.rfind(".", 0, pos) + 1
    prefixo = norm[ini:pos]
    if _RX_CONDICAO_PREFIXO.search(prefixo):
        return True
    fim_ponto = norm.find(".", pos)
    fim_virg = norm.find(",", pos)
    lims = [x for x in (fim_ponto, fim_virg) if x != -1]
    fim = min(lims) if lims else len(norm)
    sufixo = norm[pos:fim]
    return bool(_RX_CONDICAO_SUFIXO.search(sufixo))


def detectar_ativacao_poder(norm: str) -> dict[str, Any] | None:
    """
    Detecta custo em PM e execução (`action`, `move`, `full`, `free`, `reaction`) em poderes T20.
    Ignora menções de redução de custo (`diminui em -1 pm`), aprimoramento (`+1 pm`) ou recuperação de PM.
    """
    if not norm:
        return None
    for rx in (_RX_PODER_EXEC_PM, _RX_PODER_PM_EXEC):
        m = rx.search(norm)
        if m:
            custo = int(m.group("custo"))
            if 1 <= custo <= 20:
                exec_norm = _MAPA_EXEC_T20.get(m.group("exec").strip().lower(), "free")
                return {"custo": custo, "execucao": exec_norm}
    m = _RX_PODER_PM_SOLO.search(norm)
    if m:
        custo = int(m.group("custo"))
        if 1 <= custo <= 20:
            exec_norm = "reaction" if _RX_GATILHO_REACAO.search(norm) else "free"
            return {"custo": custo, "execucao": exec_norm}
    m = _RX_PODER_PM_VAR.search(norm)
    if m:
        custo = int(m.group("custo"))
        if 1 <= custo <= 20:
            return {"custo": custo, "execucao": "free"}
    return None


def auto_preencher_ativacao_poder(doc: dict[str, Any], norm: str) -> bool:
    """Preenche `system.ativacao.custo` e `system.ativacao.execucao` em documentos `type == 'poder'`."""
    if str(doc.get("type", "")).strip().lower() != "poder":
        return False
    ativ_det = detectar_ativacao_poder(norm)
    if not ativ_det:
        return False
    system = doc.setdefault("system", {})
    if not isinstance(system, dict):
        return False
    ativ = system.setdefault("ativacao", {})
    if not isinstance(ativ, dict):
        return False
    alterou = False
    custo_atual = ativ.get("custo")
    if not custo_atual or custo_atual == 0:
        ativ["custo"] = ativ_det["custo"]
        alterou = True
    exec_atual = str(ativ.get("execucao") or "").strip().lower()
    if exec_atual in {"", "passive", "passivo"} and ativ_det["execucao"]:
        ativ["execucao"] = ativ_det["execucao"]
        alterou = True
    return alterou


def _extrair_changes_deterministicos(
    norm: str,
    incluir_ataque_resist: bool = False,
    ignorar_condicional_frase: bool = False,
) -> list[dict[str, Any]]:
    """Extrai `system.changes[]` determinísticos de uma descrição normalizada T20."""
    changes: list[dict[str, Any]] = []
    vistos: set[tuple[str, str]] = set()

    def add_ch(key: str, val: str, ctype: str = "add") -> None:
        v = str(val).replace("+", "").strip()
        if not key or not v or (key, v) in vistos:
            return
        vistos.add((key, v))
        changes.append({"key": key, "value": v, "type": ctype, "phase": "initial", "priority": 20})

    def _pular(pos: int) -> bool:
        if _eh_bonus_condicional(norm, pos):
            return True
        if ignorar_condicional_frase and _eh_frase_condicional(norm, pos):
            return True
        return False

    if not norm or _RX_LISTA_ESCOLHA.search(norm):
        return changes

    for m in re.finditer(r"([+-]\d+)\s+(?:na|em)\s+defesa\b", norm):
        if _pular(m.start()):
            continue
        add_ch("system.attributes.defesa.bonus", m.group(1))
    for m in re.finditer(r"([+-]\d+)\s+(?:em|nas?)\s+[^.,;]{3,45}\s+e\s+na\s+defesa\b", norm):
        if _pular(m.start()):
            continue
        add_ch("system.attributes.defesa.bonus", m.group(1))
    for m in re.finditer(r"([+-]\d+)\s+(?:em|nas?)\s+rolagens?\s+de\s+dano\s+corpo\s+a\s+corpo\b", norm):
        if _pular(m.start()):
            continue
        add_ch("system.modificadores.dano.cac", m.group(1))
    for m in re.finditer(r"\+(\d+)\s+(?:pv|pontos?\s+de\s+vida)\b(?!\s+tempor)", norm):
        if _pular(m.start()):
            continue
        ctx_pv = norm[max(0, m.start() - 32):m.start()]
        if re.search(r"(?:d\d+\s*$|\bcur[ae]\w*|\brecuper\w*|\bperde\w*|\bcausa\w*)", ctx_pv):
            continue
        add_ch("system.attributes.pv.bonus.total", m.group(1))
    for m in re.finditer(r"(?<!gastar\s)(?<!pagar\s)(?<!custa\s)(?<!custo\s)\+(\d+)\s+(?:pm|pontos?\s+de\s+mana)\b(?!\s+tempor)(?!\s*:)", norm):
        if _pular(m.start()):
            continue
        ctx = norm[max(0, m.start() - 36):m.start()]
        if any(w in ctx for w in ("gast", "pag", "custo", "custa", "por ", "adicional")):
            continue
        if re.search(r"(?:d\d+\s*$|\brecuper\w*|\brestaur\w*|\bcur[ae]\w*|\bperde\w*)", ctx):
            continue
        val_pm = int(m.group(1))
        if val_pm > 0:
            add_ch("system.attributes.pm.bonus.total", str(val_pm))
    for m in re.finditer(r"\+(\d+)\s+na\s+cd\b", norm):
        if _pular(m.start()):
            continue
        ctx_cd = norm[max(0, m.start() - 40):m.start()]
        if any(w in ctx_cd for w in ("gnoll", "aliados", "criaturas na area", "nessa area")):
            continue
        add_ch("system.attributes.cd", m.group(1))
    for m in re.finditer(r"\+(\d+)m\s+(?:de\s+|no\s+|em\s+)?deslocamento\b", norm):
        if _pular(m.start()):
            continue
        add_ch("system.attributes.movement.walk", m.group(1))
    for m in re.finditer(r"deslocamento\s+de\s+voo\b.{0,65}?(?:igual\s+a\s+|de\s+)?(\d+)m\b", norm):
        if _pular(m.start()):
            continue
        add_ch("system.attributes.movement.fly", m.group(1), "override")
    for m in re.finditer(r"reducao\s+de\s+dano\s+(\d+)\b(?!/)", norm):
        if _pular(m.start()):
            continue
        add_ch("system.tracos.resistencias.dano.bonus", m.group(1))
    for tipo_rd, chave_rd in MAPA_RD_TIPO_AUTO.items():
        for m in re.finditer(rf"reducao\s+de\s+{tipo_rd}\s+(\d+)\b", norm):
            if _pular(m.start()):
                continue
            add_ch(f"system.tracos.resistencias.{chave_rd}.value", m.group(1))
    for m in re.finditer(r"\b(?:recebe[rm]?|fornece[rm]?)\s+rd\s+(\d+)\b(?!/)", norm):
        if _pular(m.start()):
            continue
        ctx_rd = norm[max(0, m.start() - 42):m.start()]
        if any(w in ctx_rd for w in ("azul (", "ou ", "texugo", "cristal")):
            continue
        add_ch("system.tracos.resistencias.dano.value", m.group(1))
    for m in re.finditer(r"\bimunes?\s+a(?:s\s+condic(?:ao|oes))?\s+([a-z]+(?:\s+e\s+[a-z]+)?)", norm):
        if _pular(m.start()):
            continue
        ctx_im = norm[max(0, m.start() - 20):m.start()]
        if "ja for" in ctx_im or "ja e" in ctx_im:
            continue
        for tok in re.split(r"\s+e\s+", m.group(1).strip()):
            cond = CONDICOES_IMUNIDADE_T20.get(tok.strip())
            if cond:
                add_ch("system.tracos.ic.value", cond)
    if incluir_ataque_resist:
        for m in re.finditer(r"([+-]\d+)\s+em\s+testes\s+de\s+ataque\b", norm):
            if _pular(m.start()):
                continue
            add_ch("ataque", m.group(1))
        for m in re.finditer(r"([+-]\d+)\s+em\s+testes\s+de\s+resistencia\b", norm):
            if _pular(m.start()):
                continue
            for sg_res in ("fort", "refl", "vont"):
                add_ch(f"system.pericias.{sg_res}.bonus", m.group(1))
    for nome_atr, sigla in MAPA_ATRIBUTOS_AUTO.items():
        for m in re.finditer(rf"([+-]\d+)\s+(?:em|de)\s+{nome_atr}\b", norm):
            if _pular(m.start()):
                continue
            add_ch(f"system.atributos.{sigla}.bonus", m.group(1))
    for nome_per, sigla in MAPA_PERICIAS_AUTO.items():
        for m in re.finditer(rf"([+-]\d+)\s+(?:em\s+(?:testes\s+de\s+)?)?{nome_per}\b", norm):
            if _pular(m.start()):
                continue
            add_ch(f"system.pericias.{sigla}.bonus", m.group(1))
    return changes


def _extrair_efeito_onuse_poder(
    doc: dict[str, Any],
    desc: str,
    norm: str,
    custo_pm: int,
) -> dict[str, Any] | None:
    """
    Extrai um ActiveEffect condicional / ativável (`transfer: False`) para `type == 'poder'`,
    usando `flags.tormenta20.onuse: True` (ou toggle temporário para soma de atributo em perícias).
    NUNCA gera efeito passivo permanente (`transfer: True`) nem dispara em listas de escolha.
    """
    if not norm or _RX_LISTA_ESCOLHA.search(norm):
        return None

    # Caso especial: soma atributo condicional em lista de perícias (ex.: Manha da Cidade)
    m_soma_atr = re.search(
        r"soma\s+(?:sua|seu)\s+(forca|destreza|constituicao|inteligencia|sabedoria|carisma)\b[^.]{0,35}em\s+testes\s+de\s+([^.]+)",
        norm,
    )
    if m_soma_atr:
        sigla_atr = MAPA_ATRIBUTOS_AUTO.get(m_soma_atr.group(1))
        trecho_per = m_soma_atr.group(2)
        ch_per: list[dict[str, Any]] = []
        if sigla_atr:
            for nome_per, sg_per in MAPA_PERICIAS_AUTO.items():
                if re.search(rf"\b{nome_per}\b", trecho_per):
                    ch_per.append({
                        "key": f"system.pericias.{sg_per}.bonus",
                        "value": f"@{sigla_atr}",
                        "type": "add",
                        "phase": "initial",
                        "priority": 20,
                    })
        if ch_per:
            return {
                "name": f"Efeito: {doc.get('name', 'Poder')}",
                "type": "base",
                "img": doc.get("img") or "icons/svg/aura.svg",
                "transfer": False,
                "disabled": False,
                "duration": {},
                "flags": {"tormenta20": {"onuse": False, "durationScene": False}},
                "system": {
                    "onuse": False,
                    "abilityUse": {"description": "", "automatic": False, "aumenta": False, "custo": None, "names": [], "types": []},
                    "changes": ch_per,
                },
            }

    changes: list[dict[str, Any]] = []
    vistos: set[tuple[str, str]] = set()
    tipos_uso: list[str] = []
    aumenta = False

    def add_ou(key: str, val: str, tipo_uso: str | None = None, ctype: str = "add") -> None:
        v = str(val).replace("+", "").strip()
        if not key or not v or (key, v) in vistos:
            return
        vistos.add((key, v))
        changes.append({"key": key, "value": v, "type": ctype, "phase": "initial", "priority": 20})
        if tipo_uso and tipo_uso not in tipos_uso:
            tipos_uso.append(tipo_uso)

    # 1. Dano + multiplicador de crítico (ex.: "+1 nas rolagens de dano e no multiplicador de crítico")
    for m in re.finditer(r"([+-]\d+)\s+nas?\s+rolagens?\s+de\s+dano\s+e\s+no\s+multiplicador\s+de\s+critico\b", norm):
        add_ou("dano", m.group(1), "attack")
        add_ou("criticoX", m.group(1), "attack")

    # 2. Margem de ameaça (ex.: "+1 na margem de ameaça" -> criticoM: -1 no tormenta20)
    for m in re.finditer(r"\+(\d+)\s+na\s+margem\s+de\s+ameaca\b", norm):
        add_ou("criticoM", f"-{m.group(1)}", "attack")

    # 3. Ataque e dano combinados (ex.: "+2 em testes de ataque e rolagens de dano")
    for m in re.finditer(r"([+-]\d+)\s+em\s+testes\s+de\s+ataque\s+e\s+(?:nas?\s+)?rolagens?\s+de\s+dano\b", norm):
        add_ou("ataque", m.group(1), "attack")
        add_ou("dano", m.group(1), "attack")

    # 4. Ataque isolado condicional
    for m in re.finditer(r"([+-]\d+)\s+em\s+testes\s+de\s+ataque\b", norm):
        if _eh_bonus_condicional(norm, m.start()):
            continue
        add_ou("ataque", m.group(1), "attack")

    # 5. Dano condicional / extra / veneno
    for m in re.finditer(r"([+-]\d+(?:d\d+)?)\s+(?:na|nas|em)\s+(?:rolagem|rolagens)\s+de\s+dano\b", norm):
        if _eh_bonus_condicional(norm, m.start()):
            continue
        add_ou("dano", m.group(1), "attack")
    for m in re.finditer(r"(?:seu\s+ataque\s+causa|causa\s+dano\s+extra\s+de)\s+\+(\d+d\d+(?:[+-]\d+)?)\s+(?:pontos?\s+de\s+)?dano\b", norm):
        add_ou("dano", m.group(1), "attack")
    for m in re.finditer(r"a\s+arma\s+causa\s+perda\s+de\s+(\d+d\d+)\s+pv\b", norm):
        add_ou("dano", m.group(1), "attack")

    # 6. CD condicional (armadilhas, venenos)
    for m in re.finditer(r"cd\s+(?:de\s+todas\s+as\s+suas\s+\w+|para\s+resistir\s+a(?:os)?\s+seus?\s+\w+)\s+aumenta\s+em\s+\+(\d+)\b", norm):
        add_ou("cd", m.group(1), "ability")

    # 7. Bônus em testes / perícias / resistência (roll)
    for m in re.finditer(
        r"(?:recebe[rm]?|fornece[rm]?)\s+(?:um\s+bonus\s+(?P<cum>cumulativo\s+)?de\s+)?\+(?P<val>\d+(?:d\d+)?)\s+"
        r"(?:em\s+(?:todos\s+os\s+|um\s+)?testes?\s+de\s+pericias?|nesse\s+teste(?:\s+de\s+resistencia)?)\b",
        norm,
    ):
        if _eh_bonus_condicional(norm, m.start()):
            continue
        if m.group("cum"):
            aumenta = True
        add_ou("roll", m.group("val"), "skill")
    for m in re.finditer(
        r"para\s+somar\s+\+(?P<val>\d+(?:d\d+)?)\s+(?:como\s+um\s+bonus\s+no\s+teste|(?P<pat>por\s+patamar)\s+no\s+teste)\b",
        norm,
    ):
        if m.group("pat"):
            aumenta = True
        add_ou("roll", m.group("val"), "skill")

    if not changes:
        return None

    custo_str = str(custo_pm) if custo_pm > 0 else ""
    custo_num = custo_pm if custo_pm > 0 else None
    flag_t20: dict[str, Any] = {
        "onuse": True,
        "custo": custo_str,
        "aumenta": aumenta,
    }
    if "attack" in tipos_uso:
        flag_t20["attack"] = True
    if "skill" in tipos_uso:
        flag_t20["skill"] = True
    if "ability" in tipos_uso:
        flag_t20["ability"] = True
    if not tipos_uso:
        flag_t20["self"] = True
        tipos_uso = ["self"]

    resumo_desc = desc.split("Deus Menor:")[0].strip()[:260]
    return {
        "name": f"Efeito: {doc.get('name', 'Poder')}",
        "type": "base",
        "img": doc.get("img") or "icons/svg/aura.svg",
        "transfer": False,
        "disabled": False,
        "duration": {},
        "flags": {"tormenta20": flag_t20},
        "system": {
            "onuse": True,
            "abilityUse": {
                "description": resumo_desc,
                "automatic": False,
                "aumenta": aumenta,
                "custo": custo_num,
                "names": [],
                "types": tipos_uso,
            },
            "changes": changes,
        },
    }


def _auto_configurar_efeitos_npc_items(doc: dict[str, Any]) -> bool:
    """
    Percorre `doc["items"]` de um NPC (itens `type == "poder"`), atualizando `ativacao`
    (execução/custo em PM) e gerando `ActiveEffects` v14 SEMPRE com `transfer: False`
    (efeitos ativáveis/temporários sob demanda — nunca somados passivamente ao statblock).
    """
    items = doc.get("items")
    if not isinstance(items, list):
        return False
    alterou = False
    for it in items:
        if not isinstance(it, dict) or str(it.get("type", "")).strip().lower() != "poder":
            continue
        sys_it = it.setdefault("system", {})
        desc_html = str((sys_it.get("description") or {}).get("value", ""))
        desc = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", desc_html)).strip()
        if not desc:
            continue
        norm = unicodedata.normalize("NFD", desc).encode("ascii", "ignore").decode("ascii").lower()

        # Atualiza ativacao (execucao e custo em PM) quando detectado no cabeçalho da habilidade
        m_ex = _RX_EXEC_PM_PODER.search(desc[:140])
        if m_ex:
            ativ = sys_it.setdefault("ativacao", {})
            if isinstance(ativ, dict):
                exec_val = m_ex.group("exec").strip().lower()
                if exec_val and ativ.get("execucao") != exec_val:
                    ativ["execucao"] = exec_val
                    alterou = True
                if m_ex.group("custo"):
                    custo_pm = int(m_ex.group("custo"))
                    if ativ.get("custo") != custo_pm:
                        ativ["custo"] = custo_pm
                        alterou = True

        if isinstance(it.get("effects"), list) and len(it["effects"]) > 0:
            continue

        changes = _extrair_changes_deterministicos(norm, incluir_ataque_resist=True)
        if not changes:
            continue

        it["effects"] = [
            {
                "name": f"Efeito: {it.get('name', 'Habilidade')}",
                "type": "base",
                "img": it.get("img") or "icons/svg/aura.svg",
                "transfer": False,
                "disabled": False,
                "duration": {},
                "flags": {"tormenta20": {"onuse": False, "durationScene": True}},
                "system": {
                    "onuse": False,
                    "abilityUse": {"description": "", "automatic": False, "aumenta": False, "custo": None, "names": [], "types": []},
                    "changes": changes,
                },
            }
        ]
        alterou = True
    return alterou


def auto_configurar_efeitos_documento(doc: dict[str, Any]) -> bool:
    """
    Auto-gera um ActiveEffect Foundry v14 (`type: "base"`, `system.changes[]`) para Itens
    que ainda estão sem `effects`, a partir de `flags.t20-automatized.efeitos_sugeridos`
    e de padrões determinísticos oficiais T20 na descrição HTML.
    Em poderes (`type: "poder"`), também preenche `system.ativacao` (custo/execucao) e
    gera efeitos condicionais/ativos (`transfer: False`, `onuse: True`).
    Em NPCs (`type: "npc"`), percorre `doc["items"]` (`poder`) gerando apenas efeitos com `transfer: False`.
    """
    tipo_low = str(doc.get("type", "")).strip().lower()
    if tipo_low == "npc":
        return _auto_configurar_efeitos_npc_items(doc)
    if tipo_low not in {"poder", "equipamento", "arma", "consumivel", "comodo", "mobilia"}:
        return False

    system = doc.get("system") if isinstance(doc.get("system"), dict) else {}
    desc_html = str(system.get("description", {}).get("value", ""))
    desc = re.sub(r"<[^>]+>", " ", desc_html)
    desc = re.sub(r"\s+", " ", desc).strip()
    norm = unicodedata.normalize("NFD", desc).encode("ascii", "ignore").decode("ascii").lower()

    alterou_ativ = auto_preencher_ativacao_poder(doc, norm) if tipo_low == "poder" else False

    if isinstance(doc.get("effects"), list) and len(doc["effects"]) > 0:
        return alterou_ativ

    changes: list[dict[str, Any]] = []
    vistos: set[tuple[str, str]] = set()

    def add_ch(key: str, val: str, ctype: str = "add") -> None:
        v = str(val).replace("+", "").strip()
        if not key or not v or (key, v) in vistos:
            return
        vistos.add((key, v))
        changes.append({"key": key, "value": v, "type": ctype, "phase": "initial", "priority": 20})

    efs_sug = doc.get("flags", {}).get("t20-automatized", {}).get("efeitos_sugeridos") or []
    for ef in efs_sug:
        if not isinstance(ef, dict):
            continue
        k = str(ef.get("chave") or "").strip()
        v = str(ef.get("valor") or "").strip()
        if k == "system.attributes.pv.bonus":
            k = "system.attributes.pv.bonus.total"
        elif k == "system.attributes.pm.bonus":
            k = "system.attributes.pm.bonus.total"
        if k.startswith("system.") and v:
            add_ch(k, v, "override" if ef.get("modo") == "override" else "add")

    poder_ativado = tipo_low == "poder" and bool(_RX_PODER_ATIVADO.search(norm))

    if not changes and norm:
        changes = _extrair_changes_deterministicos(
            norm,
            incluir_ataque_resist=False,
            ignorar_condicional_frase=(tipo_low == "poder" and not poder_ativado),
        )

    if not changes:
        if tipo_low == "poder":
            custo_atual = int((system.get("ativacao") or {}).get("custo") or 0)
            ef_onuse = _extrair_efeito_onuse_poder(doc, desc, norm, custo_atual)
            if ef_onuse:
                doc["effects"] = [ef_onuse]
                return True
            return alterou_ativ

        ativ_pm = detectar_ativacao_pm_na_descricao(doc)
        if not ativ_pm:
            return alterou_ativ
        ch_pm: list[dict[str, Any]] = []
        if ativ_pm["execucao"]:
            ch_pm.append({"key": "execucao", "value": ativ_pm["execucao"], "type": "override", "phase": "initial", "priority": 20})
        sufixo_exec = f", {ativ_pm['execucao'].capitalize()}" if ativ_pm["execucao"] else ""
        doc["effects"] = [
            {
                "name": f"{doc.get('name', 'Item')} ({ativ_pm['custo']} PM{sufixo_exec})",
                "type": "base",
                "img": doc.get("img") or "icons/svg/aura.svg",
                "transfer": False,
                "disabled": False,
                "duration": {},
                "flags": {"tormenta20": {"onuse": True, "self": True, "custo": str(ativ_pm["custo"]), "aumenta": False}},
                "system": {
                    "onuse": True,
                    "abilityUse": {
                        "description": ativ_pm["descricao"],
                        "automatic": False,
                        "aumenta": False,
                        "custo": ativ_pm["custo"],
                        "names": [],
                        "types": ["self"],
                    },
                    "changes": ch_pm,
                },
            }
        ]
        return True

    eh_transfer = tipo_low not in {"consumivel", "comodo", "mobilia"} and not poder_ativado
    duracao_cena = poder_ativado and ("ate o fim da cena" in norm)
    doc["effects"] = [
        {
            "name": f"Efeito: {doc.get('name', 'Item')}",
            "type": "base",
            "img": doc.get("img") or "icons/svg/aura.svg",
            "transfer": eh_transfer,
            "disabled": False,
            "duration": {},
            "flags": {"tormenta20": {"onuse": False, "durationScene": duracao_cena}},
            "system": {
                "onuse": False,
                "abilityUse": {"description": "", "automatic": False, "aumenta": False, "custo": None, "names": [], "types": []},
                "changes": changes,
            },
        }
    ]
    return True
