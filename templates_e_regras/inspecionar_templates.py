import json
from collections import Counter, defaultdict
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
SAIDA_RESUMO = BASE_DIR / "resumo_templates.json"


def extrair_caminho_img(dados: dict) -> str | None:
    return dados.get("img")


def extrair_fonte(dados: dict) -> dict:
    system = dados.get("system", {})
    fonte = system.get("fonte")
    # Caso exista campo de fonte/origem em outro subcaminho do sistema T20
    if isinstance(fonte, dict):
        return fonte
    return {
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
        changes = []
        for ch in eff.get("changes", []) or []:
            if isinstance(ch, dict):
                changes.append(
                    {
                        "key": ch.get("key"),
                        "mode": ch.get("mode"),
                        "value": ch.get("value"),
                        "priority": ch.get("priority"),
                    }
                )
        resumo_effects.append(
            {
                "name": eff.get("name"),
                "disabled": eff.get("disabled"),
                "changes": changes,
            }
        )
    return resumo_effects


def main() -> None:
    arquivos = sorted(BASE_DIR.glob("fvtt-Item-*.json"))

    if not arquivos:
        print(f"Nenhum arquivo 'fvtt-Item-*.json' encontrado em: {BASE_DIR}")
        return

    contagem_tipos = Counter()
    contagem_keys = Counter()
    exemplos_por_key = defaultdict(list)
    imagens = []
    itens_resumo = []
    erros_leitura = []

    for arq in arquivos:
        try:
            with arq.open("r", encoding="utf-8") as f:
                dados = json.load(f)
        except Exception as e:
            erros_leitura.append({"arquivo": arq.name, "erro": str(e)})
            continue

        item_type = dados.get("type", "desconhecido")
        contagem_tipos[item_type] += 1

        img = extrair_caminho_img(dados)
        if img:
            imagens.append({"arquivo": arq.name, "img": img})

        effects_resumo = extrair_effects(dados)
        for eff in effects_resumo:
            for ch in eff["changes"]:
                chave = ch.get("key")
                if chave:
                    contagem_keys[chave] += 1
                    if len(exemplos_por_key[chave]) < 3:
                        exemplos_por_key[chave].append(
                            {
                                "item": dados.get("name", arq.name),
                                "mode": ch.get("mode"),
                                "value": ch.get("value"),
                            }
                        )

        itens_resumo.append(
            {
                "arquivo": arq.name,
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

    print(f"Arquivos analisados: {len(arquivos)}")
    print(f"Tipos encontrados: {dict(contagem_tipos)}")
    print(f"Keys de Active Effects mapeadas: {len(contagem_keys)}")
    for chave, qtd in contagem_keys.most_common():
        print(f"  - {chave}: {qtd}")
    print(f"\nRelatório salvo em: {SAIDA_RESUMO}")


if __name__ == "__main__":
    main()