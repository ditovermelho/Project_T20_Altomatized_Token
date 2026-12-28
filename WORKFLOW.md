# Workflow Operacional — Project_T20_Altomatized_Token

Este documento define o fluxo operacional oficial, a governança por agentes especialistas, os gates de aprovação humana e as regras de saúde contínua do projeto **Project_T20_Altomatized_Token**.

---

## 1. Premissa e Governança

- **Diretor / Aprovador (Usuário):** Define objetivos, prioridades e aprova os gates críticos. Nenhum comando pesado, alteração de contrato/schema ou criação de macro/artefato no mundo Foundry acontece sem autorização explícita.
- **Delegação Obrigatória por Especialidade (`agentes/`):**
  - Código `.py` → **Engenheiro Python Sênior** (`python-senior-dev` / `agentes/python-senior-engineer.md`).
  - Código `.js` / `.mjs` → **Engenheiro JS/TS Sênior** (`js-senior-engineer` / `agentes/js-senior-engineer.md`).
  - Estética, UI/UX, CSS, skins e molduras → **Design Engineer Sênior** (`design-engineer-senior` / `agentes/design-engineer-senior.md`).
  - Regras de Tormenta 20 → **`t20-rules-architect`** (`agentes/t20-rules-architect.md` + índice dos 9 PDFs).
  - Schema Foundry VTT v14 + `tormenta20` v1.6.7 → **`t20-foundry-rules-architect`** (`agentes/t20-foundry-rules-architect.md`).
  - Navegação de PDFs e TOC → **`pdf-navigator`** (`agentes/pdf-navigator.md`) / CLI `Data_Extract/navegador_pdf.py`.
  - Execução de lotes do pipeline → **`pipeline-operator`** (`agentes/pipeline-operator.md`).
  - Auditoria independente de lotes → **`pipeline-inspector`** (`agentes/pipeline-inspector.md`).
  - QA do módulo ParasitaAleatório → **`parasita-qa-tester`** (`agentes/parasita-qa-tester.md`).
  - **Especialidade não coberta:** pesquisar e definir um novo agente especialista antes de executar.

---

## 2. Fluxo Oficial do Pipeline (Etapa 0 + 5 Estágios)

0. **Etapa 0 — Mapeamento e Deduplicação (`Data_Extract/navegador_pdf.py`):**
   - Extrai TOC, calcula `offset` real, estima statblocks, cruza (somente-leitura) contra `t20-extras/packs/*` (`--checar-pack todos` por padrão) e registra lotes balanceados em `pipeline_manifest.json` (`--registrar-manifesto`).
1. **Estágio 1 — Extração Bruta (`Data_Extract/extrator_bruto.py` → `database/bruto/`):**
   - Motores `--engine pymupdf` (padrão rápido) ou `--engine docling` (IBM TableFormer offline), preservando colunas, sobrescritos `NFC`, quadros de destaque e tabelas estruturadas com auditoria QA pós-extração.
2. **Estágio 2 — Segmentação (`Data_Extract/segmentador.py` + `segmentador_ameacas.py` → `database/extraido/`):**
   - Opera somente sobre `database/bruto/*.jsonl` nos modos `itens`, `titulos`, `blocos` (com `--separar-regras`) e `ameacas`.
3. **Estágio 3 — Estruturação Foundry (`LLM_Structurer/structurer.py` → `foundrymodule/` + `image_queue/`):**
   - Bypass determinístico em CPU para `JournalEntry` e `npc` (`npc_parser.py`), reaproveitamento de ativos (`asset_resolver.py` — `Tokens/` → `Extraidas dos Livros/` → `Icones/`), deduplicação contra compêndios (`compendium_dedup.py`) e `qwen2.5:3b` (Ollama 4 GB VRAM) para metadados semânticos.
4. **Estágio 4 — Validação QA (`qa_assets/validar_foundry.py` + `effect_autofix.py` + `upgrades_t20.py`):**
   - Valida schema `tormenta20` v1.6.7 / Foundry v14, HTML, `ActiveEffects`, upgrades, caminhos `img` e ausência de vazamentos de template (`Aucharai`). Exige **0 erros** antes da importação.
5. **Estágio 5 — Auditoria Local & Independente (`qa_assets/auditar_lote.py` + `pipeline-inspector`):**
   - Conferência contra o PDF fonte, fidelidade mecânica, fila de imagens (3 chaves estritas) e aprovação final para importação via [foundry_macros/importar_t20_mundo.js](foundry_macros/importar_t20_mundo.js) (sempre na raiz do Mundo, nunca direto nos LevelDBs de compêndio).

> Todos os 5 estágios são orquestrados em 1 comando por `python .\run_pipeline.py --secao <id> --auto-corrigir`.

---

## 3. Gates de Aprovação Humana (Obrigatórios)

1. **Schema, contratos e regras centrais:** Antes de alterar `templates_e_regras/` ou contratos entre estágios.
2. **Comandos pesados / lotes:** Antes de rodar varreduras amplas de PDF, lotes grandes no Ollama ou geração massiva de imagens.
3. **Regras de domínio em Markdown:** Antes de adicionar ou alterar `templates_e_regras/regras/*.md` sem validação prévia.

---

## 4. Saúde Contínua e Auditoria Periódica

- **Falhas viram teste (Regra Permanente):** Toda regressão corrigida no pipeline ou no ParasitaAleatório ganha teste automatizado em `qa_assets/tests/` (**24+ testes Python**) ou `parasita_aleatorio/tests/` (**89+ testes JS**).
- **Congelamento de Monólitos (`test_teto_congelamento_monolitos`):** `structurer.py` ≤ 530L, `segmentador.py` ≤ 710L e `validar_foundry.py` ≤ 600L. Novas regras nascem em módulos isolados.
- **Painel único de saúde:** `python .\qa_assets\status_projeto.py --checar-compendios --atualizar-manifesto --testes` (com auditores opcionais `--auditar-imagens`, `--auditar-mundo`, `--auditar-efeitos` e limpeza `--limpar-importados`).
- **Auditoria periódica:** Após grandes entregas ou longos intervalos sem revisão, auditar código, documentação, `pipeline_manifest.json` e módulo `t20-extras` para remover legados/órfãos e prevenir dívida técnica.
