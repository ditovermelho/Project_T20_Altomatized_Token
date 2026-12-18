import json
from collections import Counter, defaultdict
from pathlib import Path

# comando de ativação: python .\templates_e_regras\inspecionar_templates.py

BASE_ROOT = Path(__file__).resolve().parent
TEMPLATES_DIR = BASE_ROOT / "templates"
SAIDA_RESUMO = BASE_ROOT / "resumo_templates.json"


def extrair_caminho_img(dados: dict) -> str | None:
    return dados.get("img")


def extrair_fonte(dados: dict) -> dict:
    system = dados.get("system") or {}
    fonte = system.get("fonte")
    if isinstance(fonte, dict):
        return fonte
    return {
        "source": system.get("source"),
        "fonte": fonte,
        "origem": system.get("origem"),
    }


def extrair_effects(dados: dict) -> list[dict]:
    effects = dados.get("effects", [])
    resumo_effects = []

    if not isinstance(effects, list):
        return resumo_effects

    for eff in effects:
        if not isinstance(eff, dict):
            continue
        eff_system = eff.get("system") or {}
        raw_changes = eff_system.get("changes")
        if raw_changes is None:
            raw_changes = eff.get("changes") or []

        changes = []
        for ch in raw_changes:
            if isinstance(ch, dict):
                changes.append(
                    {
                        "key": ch.get("key"),
                        "type": ch.get("type") or ch.get("mode"),
                        "value": ch.get("value"),
                        "phase": ch.get("phase"),
                        "priority": ch.get("priority"),
                    }
                )

        resumo_effects.append(
            {
                "name": eff.get("name"),
                "disabled": eff.get("disabled"),
                "onuse": bool(eff_system.get("onuse")),
                "abilityUse": eff_system.get("abilityUse") if eff_system.get("onuse") else None,
                "changes": changes,
            }
        )
    return resumo_effects


def eh_json_de_documento_foundry(dados: dict) -> bool:
    if not isinstance(dados, dict):
        return False
    if any(k in dados for k in ("type", "system", "effects", "transfer", "changes")):
        return True
    return "_id" in dados and "name" in dados and "img" in dados


def main() -> None:
    if not TEMPLATES_DIR.exists():
        print(f"Pasta 'templates' não encontrada em: {TEMPLATES_DIR}")
        return

    candidatos = sorted(
        p for p in TEMPLATES_DIR.rglob("*.json")
        if p.resolve() != SAIDA_RESUMO.resolve()
    )

    arquivos = []
    erros_leitura = []

    for arq in candidatos:
        try:
            with arq.open("r", encoding="utf-8") as f:
                dados = json.load(f)
            if eh_json_de_documento_foundry(dados):
                arquivos.append((arq, dados))
        except Exception as e:
            erros_leitura.append({"arquivo": str(arq.relative_to(TEMPLATES_DIR)), "erro": str(e)})

    if not arquivos:
        print(f"Nenhum JSON de documento Foundry encontrado em: {TEMPLATES_DIR}")
        if erros_leitura:
            print(f"Erros de leitura ({len(erros_leitura)}): {erros_leitura}")
        return

    contagem_tipos = Counter()
    contagem_keys = Counter()
    exemplos_por_key = defaultdict(list)
    imagens = []
    itens_resumo = []

    for arq, dados in arquivos:
        rel_path = str(arq.relative_to(TEMPLATES_DIR))

        eff_system = dados.get("system") or {}
        if "type" in dados:
            item_type = dados.get("type") or "desconhecido"
        elif "changes" in eff_system or "transfer" in dados or "changes" in dados:
            item_type = "activeEffect"
        else:
            item_type = "desconhecido"

        contagem_tipos[item_type] += 1

        img = extrair_caminho_img(dados)
        if img:
            imagens.append({"arquivo": rel_path, "img": img})

        if item_type == "activeEffect" and "effects" not in dados:
            effects_resumo = extrair_effects({"effects": [dados]})
        else:
            effects_resumo = extrair_effects(dados)

        for eff in effects_resumo:
            for ch in eff["changes"]:
                chave = ch.get("key")
                if chave:
                    contagem_keys[chave] += 1
                    if len(exemplos_por_key[chave]) < 3:
                        exemplos_por_key[chave].append(
                            {
                                "item": dados.get("name", rel_path),
                                "type": ch.get("type"),
                                "value": ch.get("value"),
                            }
                        )
                        
        itens_resumo.append(
            {
                "arquivo": rel_path,
                "nome": dados.get("name"),
                "type": item_type,
                "img": img,
                "fonte_info": extrair_fonte(dados),
                "qtd_effects": len(effects_resumo),
                "effects": effects_resumo,
                "chaves_system": sorted(list((dados.get("system") or {}).keys())),
            }
        )

    relatorio = {
        "pasta_base": TEMPLATES_DIR.relative_to(BASE_ROOT.parent).as_posix(),
        "total_arquivos": len(arquivos),
        "erros_leitura": erros_leitura,
        "tipos_de_item": dict(contagem_tipos),
        "keys_active_effects": {
            chave: {
                "ocorrencias": contagem_keys[chave],
                "exemplos": exemplos_por_key[chave],
            }
            for chave in sorted(contagem_keys.keys())
        },
        "imagens_referenciadas": imagens,
        "itens": itens_resumo,
    }

    with SAIDA_RESUMO.open("w", encoding="utf-8") as f:
        json.dump(relatorio, f, ensure_ascii=False, indent=2)

    print(f"Pasta inspecionada: {TEMPLATES_DIR}")
    print(f"Arquivos analisados: {len(arquivos)}")
    print(f"Tipos encontrados: {dict(contagem_tipos)}")
    print(f"Keys de Active Effects mapeadas: {len(contagem_keys)}")
    for chave, qtd in contagem_keys.most_common():
        print(f"  - {chave}: {qtd}")
    print(f"\nRelatório salvo em: {SAIDA_RESUMO}")


if __name__ == "__main__":
    main()