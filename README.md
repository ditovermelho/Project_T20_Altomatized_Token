# Project_T20_Altomatized_Token

Pipeline local em Python para extrair conteúdo de regras de **Tormenta 20** a partir de PDFs, segmentar e estruturar entradas para o **Foundry VTT** com base em `templates_e_regras/` e preparar a fila de ícones (`.webp`) com execução sequencial e supervisão humana.

---

## Arquitetura em Etapas

O fluxo é dividido em estágios desacoplados para evitar reprocessamento desnecessário e manter a execução previsível:

1. **Extração Bruta (CPU — `extrator_bruto.py` → `database/bruto/`):**
   - Lê os intervalos de páginas do PDF (`--inicio`, `--fim`, `--offset`) com suporte a dois motores: `--engine pymupdf` (padrão rápido ~0,08s/pág com `get_drawings()`, captura da última linha zebrada e vínculo automático de títulos `Tabela X-Y:`) ou `--engine docling` (**IBM Docling + TableFormer** 100% offline para páginas com tabelas densas), com auditoria QA automática pós-extração.
   - Preserva a ordem natural de leitura das colunas, corrige quebras de linha/hifenização e capitulares, isola quadros/caixas de destaque e extrai tabelas estruturadas (`cabecalhos`, `linhas`, `titulo`, `html`) sem poluir o texto corrido.
   - Grava arquivos brutos `.jsonl` em `database/bruto/`.
2. **Segmentação e Agrupamento (`segmentador.py` → `database/extraido/`):**
   - Opera sobre os arquivos `.jsonl` de `database/bruto/` sem reabrir o PDF.
   - Aplica modos genéricos conforme o padrão da seção:
     - `itens`: entradas no formato `Nome. Descrição...` (ex.: poderes e complicações gerais).
     - `titulos`: seções encabeçadas por títulos ou nomes próprios de bloco (ex.: artefatos e regras temáticas).
     - `blocos`: agrupa títulos curtos com seus parágrafos e sub-rótulos (`Benefício`, `Penalidade`, `Conclusão`, etc.), com opção de separar regras introdutórias para `JournalEntry`.
3. **Estruturação para o Foundry VTT (`LLM_Structurer/`):**
   - `item_handlers.py` gera `descricao_html` **100% em Python** (preservando parágrafos, `<h2>`, listas, sub-rótulos em negrito e `<table>`, sem risco de truncamento).
   - **Bypass automático em CPU para `JournalEntry`:** Regras e tabelas são montadas instantaneamente em Python sem acionar o Ollama/GPU.
   - Para Itens, Poderes, Magias e Atores, `structurer.py` usa o `qwen2.5:3b` (Ollama, 4 GB VRAM) focado apenas em `resumo_mecanico`, `efeitos_sugeridos`, `descricao_visual` e `--chaves`, guiado por `templates_e_regras/regras/*.md`.
   - Mantém `efeitos_sugeridos` em `flags.t20-automatized` para revisão/aplicação humana no Foundry.
   - Gera os JSONs finais em `foundrymodule/` e alimenta o manifesto de ícones em `image_queue/fila_imagens_*.json` (`nome`, `descricao_visual`, `arquivo_saida` em `.webp`).
4. **QA, Assets e Importação no Foundry VTT (v12 / v13 / v14):**
   - `qa_assets/validar_foundry.py` valida schema, HTML, tipos/packs (incluindo `ActiveEffect` v14 e `hazard`) e caminhos `img` dos JSONs em `foundrymodule/`.
   - `qa_assets/processar_icones.py` pós-processa ícones gerados externamente para `670×670px` em `.webp` (`assets/img/icones_webp/`), com remoção opcional de fundo sem perda de qualidade (`--remover-fundo --lossless --manter-resolucao`).
   - `foundry_macros/importar_t20_mundo.js` (`DialogV2`) importa os documentos no **Mundo** do Foundry VTT organizados em **pastas por categoria** (sem inserir diretamente em compêndios).

---

## Estrutura do Repositório

- `agentes/`: Prompts e memórias indexadas dos agentes especializados ([`agentes/README.md`](agentes/README.md) — `t20-rules-architect` com índice completo dos 9 PDFs e `t20-foundry-rules-architect` com schemas reais do Foundry VTT v14 + `tormenta20` v1.6.7, atualizáveis via `build_memorias.py`).
- `Data_Extract/`: Scripts de extração, navegação local e segmentação em Python (`navegador_pdf.py`, `extrator_bruto.py`, `segmentador.py`, `segmentador_ameacas.py`, `extrator_imagens.py`, `slicing.py`, `table_parser.py`, `text_cleaning.py`) e PDFs locais em `Data_Extract/data/` (fora do versionamento público).
- `LLM_Structurer/`: Orquestrador enxuto (`structurer.py`) + módulos isolados por domínio: parser determinístico de NPCs (`npc_parser.py`), resolução de tokens/extraídas/ícones (`asset_resolver.py`), deduplicação somente-leitura contra `t20-extras/packs/*` (`compendium_dedup.py`), consolidação de Journals e tabelas (`journal_builder.py`), handlers por tipo (`item_handlers.py`), cliente Ollama (`ollama_client.py`) e configurações (`config.py`).
- `templates_e_regras/`: Gabaritos JSON por tipo/subtipo de documento, `module.json`, `resumo_templates.json`, extrator de efeitos (`extrair_active_effects.mjs`), inspetor (`inspecionar_templates.py`) e regras específicas em Markdown (`templates_e_regras/regras/`).
- `database/`: Arquivos `.jsonl` intermediários organizados em `database/bruto/` e `database/extraido/`.
- `foundrymodule/`: Documentos JSON consolidados prontos para validação e importação no Foundry VTT.
- `image_queue/`: Manifestos `fila_imagens_*.json` em português para geração e pós-processamento de ícones `.webp` (`670×670px`).
- `run_pipeline.py`: Orquestrador de 1 comando que executa os 5 estágios oficiais (`extrator_bruto` → `segmentador` → `structurer` com `--deduplicar-compendio` → `validar_foundry` → `auditar_lote`) para qualquer `--secao` de `pipeline_manifest.json` (use `--listar-secoes` para consultar os IDs).
- `qa_assets/`: Validador de schema/HTML/packs/ícones (`validar_foundry.py`), auto-configuração de `ActiveEffects`/ativação PM (`effect_autofix.py`), aplicador determinístico de materiais/melhorias/encantos (`upgrades_t20.py`), auditor local Estágio 5 (`auditar_lote.py`), painel de saúde/checagem/limpeza (`status_projeto.py`), pós-processador de ícones `.webp` estilo Squoosh (`processar_icones.py`) e suíte de regressão (`qa_assets/tests/`).
- `foundry_macros/`: Macro JS para Foundry VTT v12/v13/v14 (`importar_t20_mundo.js`) que importa `foundry_*.json` no Mundo em pastas por categoria, sem alterar compêndios.
- `parasita_aleatorio/`: Suíte completa para Foundry VTT v14 (`ApplicationV2`, 11 janelas responsivas) acoplada ao módulo `t20-extras` ([`parasita_aleatorio/README.md`](parasita_aleatorio/README.md)) — Assistente de Criação/Evolução (com validação e persistência de atributos rolados), Regras Opcionais da Campanha (checkboxes individuais + trava de visibilidade), Inspetor Universal (Active Effects, Superiores, Encantos & **32 Maldições**, Texto/`@UUID`, Imagens, Script T20 e Nomes), **Erratas Oficiais T20** (193 erratas + alerta `!`), **Utilitários de Mesa**, **Assistente de Base & Domínio** (`base-dominio-app.mjs` — 80 Construções, Turno de Domínio & Guerra em Massa), **Motor de Regras Core T20** (`core-rules-engine.mjs`), **Drop Rápido no Mapa** (`quick-drop.mjs` — pastas de tokens em lote & efeitos/armadilhas/luzes no clique), **Aprimoramentos Dinâmicos de Magias** (`spell-enhancements.mjs`), **Menus Especiais** (`special-menus.mjs` — Ingredientes Monstruosos, Mutagenista/Biochoque, Ritual do Lich c/ checklist, Status Divino & Desafios Divinos), **Peregrinos e Peregrinações DB 234** (60 Sítios + Mapa Numerado), **Dock Flutuante + Hooks Nativos v14**, **Keybindings**, **Socket multiplayer**, **i18n `pt-BR`**, Assistente de Mapas/Cenas (**FXMaster** + **Scene Regions v14**), **Tesouros & Baú no Mapa**, **Calendário de Arton**, **Montaria Leve**, **Campanha & Manutenção QA**, **17 catálogos JSON**, deploy (`deploy_foundry.ps1`) e suíte de testes (`npm test` — 77 testes).
- `requirements.txt`: Dependências Python pinadas do pipeline (`PyMuPDF`, `Pillow`).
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
pip install -r requirements.txt
```

### 2. Executar o pipeline completo de uma seção (`pipeline_manifest.json`)

Você pode rodar os 4 estágios em **1 comando** com `run_pipeline.py` (ou etapa por etapa):

```powershell
# Listar seções registradas no manifesto (ex.: ameacas_cap1_lote_02 .. ameacas_cap1_lote_06)
python .\run_pipeline.py --listar-secoes --filtro ameacas

# Executar todos os 4 estágios de uma seção em sequência
python .\run_pipeline.py --secao ameacas_cap1_lote_02 --auto-corrigir

# Checar saúde do projeto, atualizar status pós-importação e rodar testes
python .\qa_assets\status_projeto.py --checar-compendios --atualizar-manifesto --testes

# Limpar arquivos de foundrymodule/, database/ e image_queue/ já importados no compêndio
python .\qa_assets\status_projeto.py --limpar-importados
```

Ou executar cada etapa manualmente:

```powershell
# Etapa 1 (opcional se o bruto já existir): Extração bruta do PDF -> database/bruto/
python .\Data_Extract\extrator_bruto.py --secao ameacas_cap1_lote_02

# Etapa 2: Segmentação -> database/extraido/
python .\Data_Extract\segmentador.py --secao ameacas_cap1_lote_02

# Etapa 3: Estruturação -> foundrymodule/ e image_queue/
python .\LLM_Structurer\structurer.py --secao ameacas_cap1_lote_02

# Etapa 4: Validação QA -> confere schema, HTML, packs, upgrades e ativação PM
python .\qa_assets\validar_foundry.py --secao ameacas_cap1_lote_02
```

### 3. Assets e Importação no Foundry VTT (v12 / v13 / v14)

```powershell
# (Opcional) Extrair ilustrações do PDF (resolve o PDF automaticamente por --livro) -> assets/img/t20/<Livro>/
python .\Data_Extract\extrator_imagens.py --offset 2 --livro "Ameacas de Arton"

# Pós-processar ícones gerados externamente para 670x670 .webp (perfil Squoosh) -> assets/img/icones_webp/
python .\qa_assets\processar_icones.py --origem .\assets\img\"para processar" --fila .\image_queue\fila_imagens_ameacas_perigos_complexos.json

# (Opcional) Remover fundo sólido sem perda de qualidade e manter resolução original em .webp
python .\qa_assets\processar_icones.py --origem .\assets\img\"para processar" --destino .\assets\img\icones_webp --remover-fundo --lossless --manter-resolucao
```

Por fim, execute a macro [foundry_macros/importar_t20_mundo.js](foundry_macros/importar_t20_mundo.js) no Foundry VTT para importar os arquivos de `foundrymodule/` diretamente em **pastas por categoria no Mundo** (sem alterar compêndios).