# Project_T20_Altomatized_Token

Pipeline local em Python para extrair conteúdo de regras de **Tormenta 20** a partir de PDFs, segmentar e estruturar entradas para o **Foundry VTT** com base em `templates_e_regras/` e preparar a fila de ícones (`.webp`) com execução sequencial e supervisão humana.

---

## Arquitetura em Etapas

O fluxo é dividido em estágios desacoplados para evitar reprocessamento desnecessário e manter a execução previsível:

1. **Extração Bruta (CPU — `extrator_bruto.py` → `database/bruto/`):**
   - Lê os intervalos de páginas do PDF (`--inicio`, `--fim`, `--offset`) usando `PyMuPDF` (`fitz`).
   - Preserva a ordem natural de leitura das colunas, corrige quebras de linha/hifenização e capitulares, isola quadros/caixas de destaque e extrai tabelas estruturadas (`cabecalhos`, `linhas`, `html`) sem poluir o texto corrido.
   - Grava arquivos brutos `.jsonl` em `database/bruto/`.
2. **Segmentação e Agrupamento (`segmentador.py` → `database/`):**
   - Opera sobre os arquivos `.jsonl` de `database/bruto/` sem reabrir o PDF.
   - Aplica modos genéricos conforme o padrão da seção:
     - `itens`: entradas no formato `Nome. Descrição...` (ex.: poderes e complicações gerais).
     - `titulos`: seções encabeçadas por títulos ou nomes próprios de bloco (ex.: artefatos e regras temáticas).
     - `blocos`: agrupa títulos curtos com seus parágrafos e sub-rótulos (`Benefício`, `Penalidade`, `Conclusão`, etc.), com opção de separar regras introdutórias para `JournalEntry`.
3. **Estruturação para o Foundry VTT (`LLM_Structurer/`):**
   - `structurer.py` e `item_handlers.py` montam os documentos JSON tipados conforme `templates_e_regras/resumo_templates.json` e as diretrizes em `templates_e_regras/regras/`.
   - `learning_store.py` gerencia regras aprendidas e validações do pipeline.
   - Gera os JSONs finais em `database/` e alimenta a fila de ícones em `.webp`.
4. **Assets e Validação no Foundry VTT:**
   - Processa a fila de ícones de forma isolada em relação às etapas pesadas de texto/modelo.
   - Confere schema, caminhos de imagem (`img`), campos obrigatórios e comportamento dos itens no sistema `tormenta20` do Foundry VTT.

---

## Estrutura do Repositório

- `data_extract/`: Scripts de extração e segmentação em Python (`extrator_bruto.py`, `segmentador.py`, `slicing.py`, `table_parser.py`, `text_cleaning.py`) e PDFs locais em `data_extract/data/` (fora do versionamento público).
- `LLM_Structurer/`: Orquestração da estruturação (`structurer.py`), handlers por tipo de item (`item_handlers.py`), persistência de aprendizado (`learning_store.py`) e configurações (`config.py`).
- `templates_e_regras/`: Gabaritos JSON por tipo/subtipo de documento, `resumo_templates.json` e regras específicas por caso em `templates_e_regras/regras/`.
- `database/`: Arquivos `.jsonl` intermediários e consolidados, `database/bruto/` (extração bruta por página/seção), saídas JSON do Foundry e filas de ícones.

---

## Modo de Operação e Guardrails

- **Você no controle (Diretor / Aprovador):** Os agentes atuam como apoio técnico, avaliadores de alinhamento e executores guiados — sem terceirização cega.
- **Gates de aprovação obrigatórios:**
  1. Antes de alterar schemas de dados, contratos entre estágios ou regras centrais em `templates_e_regras/`.
  2. Antes de rodar comandos pesados ou em lote (varreduras amplas de PDF, lotes grandes no modelo local ou geração em massa de imagens).
  3. Antes de persistir regras em `learning_store.py` sem validação prévia.
- **Execução enxuta:** Validar lógica em amostras pequenas e rodar fases pesadas de forma sequencial, evitando sobrecarga de memória ou retrabalho.

---

## Como Executar (Fluxo Base)

### 1. Preparar o ambiente (`venv`)

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install PyMuPDF