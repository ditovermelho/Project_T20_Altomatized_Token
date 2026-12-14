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
   - `structurer.py` e `item_handlers.py` montam os documentos JSON tipados conforme `templates_e_regras/resumo_templates.json` e as regras modulares em `templates_e_regras/regras/*.md` (sem `learning_store.py`).
   - Mantém `efeitos_sugeridos` em `flags.t20-automatized` para revisão/aplicação humana no Foundry.
   - Gera os JSONs finais em `foundrymodule/` e alimenta o manifesto de ícones em `image_queue/fila_imagens_*.json` (`nome`, `descricao_visual`, `arquivo_saida` em `.webp`).
4. **QA, Assets e Importação no Foundry VTT (v12/v13):**
   - Valida schema, HTML, tipos/packs e caminhos `img` dos JSONs em `foundrymodule/`.
   - Pós-processa ícones gerados externamente para `670×670px` em `.webp`.
   - Importa os documentos via macro/script JS no **Mundo** do Foundry VTT organizados em **pastas por categoria** (sem inserir diretamente em compêndios).

---

## Estrutura do Repositório

- `data_extract/`: Scripts de extração e segmentação em Python (`extrator_bruto.py`, `segmentador.py`, `slicing.py`, `table_parser.py`, `text_cleaning.py`) e PDFs locais em `data_extract/data/` (fora do versionamento público).
- `LLM_Structurer/`: Orquestração da estruturação (`structurer.py`), handlers por tipo de item (`item_handlers.py`), cliente Ollama (`ollama_client.py`) e configurações (`config.py`).
- `templates_e_regras/`: Gabaritos JSON por tipo/subtipo de documento, `module.json`, `resumo_templates.json` e regras específicas em Markdown (`templates_e_regras/regras/`).
- `database/`: Arquivos `.jsonl` intermediários (`database/bruto/` e `database/extraido_*.jsonl`).
- `foundrymodule/`: Documentos JSON consolidados prontos para validação e importação no Foundry VTT.
- `image_queue/`: Manifestos `fila_imagens_*.json` em português para geração e pós-processamento de ícones `.webp` (`670×670px`).
- `pipeline_manifest.json`: Manifesto central por seção registrando parâmetros e status de cada etapa do pipeline.

---

## Modo de Operação e Guardrails

- **Você no controle (Diretor / Aprovador):** Os agentes atuam como apoio técnico, avaliadores de alinhamento e executores guiados — sem terceirização cega.
- **Gates de aprovação obrigatórios:**
  1. Antes de alterar schemas de dados, contratos entre estágios ou regras centrais em `templates_e_regras/`.
  2. Antes de rodar comandos pesados ou em lote (varreduras amplas de PDF, lotes grandes no modelo local ou geração em massa de imagens).
  3. Antes de adicionar ou alterar regras de domínio em `templates_e_regras/regras/` sem validação prévia.
- **Execução enxuta:** Validar lógica em amostras pequenas e rodar fases pesadas de forma sequencial, evitando sobrecarga de memória ou retrabalho.

---

## Como Executar (Fluxo Base)

### 1. Preparar o ambiente (`venv`)

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install PyMuPDF
```