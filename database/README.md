# Banco de Dados Intermediário (`database/`)

Esta pasta armazena os dados intermediários `.jsonl` produzidos pela **Fase A (CPU — `Data_Extract/`)** antes da estruturação semântica pela LLM (`LLM_Structurer/`). Os arquivos `.jsonl` locais ficam fora do versionamento público (`.gitignore`).

## Estrutura

- `bruto/`: Saída da **Etapa 1 (`extrator_bruto.py`)**, com um registro por página contendo texto limpo em ordem de colunas, quadros de destaque isolados (`destaques`) e tabelas estruturadas (`tabelas`).
  - Padrão de nome: `bruto_<categoria>.jsonl` (ex.: `bruto_objetivos_heroicos.jsonl`).
- `extraido/`: Saída da **Etapa 2 (`segmentador.py`)**, com um registro isolado por entrada (`nome`, `categoria`, `pagina`, `source_sugerido`, `texto_limpo` e `tabelas` opcional).
  - Padrão de nome: `extraido_<slug>.jsonl` e, quando `--separar-regras` está ativo, `extraido_<slug>_regras.jsonl`.

## Fluxo no Pipeline

1. **Extração Bruta (`Data_Extract/extrator_bruto.py`):** Lê o PDF uma única vez e grava em `database/bruto/`.
2. **Segmentação (`Data_Extract/segmentador.py`):** Lê o arquivo em `database/bruto/` (sem reabrir o PDF) e grava as entradas prontas em `database/extraido/`.
3. **Estruturação (`LLM_Structurer/structurer.py`):** Consome os arquivos de `database/extraido/` (manualmente via `--entrada` ou via `--secao <id>` lendo `pipeline_manifest.json`) e grava as saídas finais em `foundrymodule/` e `image_queue/`.

## Boas Práticas

- Não misturar arquivos `extraido_*.jsonl` na raiz de `database/`; manter sempre separados em `database/bruto/` e `database/extraido/`.
- Atualizar os caminhos e status em `pipeline_manifest.json` ao adicionar novas seções ou concluir etapas.
