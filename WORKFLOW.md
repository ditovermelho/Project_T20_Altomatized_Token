# Workflow Operacional — Project_T20_Altomatized_Token

Este documento define o fluxo operacional oficial, a governança por agentes especialistas, os gates de aprovação humana e as regras de saúde contínua do projeto **Project_T20_Altomatized_Token**.

---

## 1. Premissa e Governança

- **Diretor / Aprovador (Usuário):** Define objetivos, prioridades e aprova os gates críticos. Nenhum comando pesado, alteração de contrato/schema ou criação de macro/artefato no mundo Foundry acontece sem autorização explícita.
- **Delegação Obrigatória por Especialidade (5 Agentes Oficiais — `agentes/README.md`):**
  - **Design, UX & Front-end (`.hbs` / `.css`)** → **`design-engineer-senior`** (`agentes/design-engineer-senior.md`): estética, layouts responsivos, Design System do Parasita, Skins, Molduras e auditorias visuais.
  - **Engenharia JavaScript / Foundry v14 (`.js` / `.mjs`)** → **`js-senior-engineer`** (`agentes/js-senior-engineer.md`): lógica do ParasitaAleatório, `ApplicationV2`, Sockets, auditores `.mjs` e suíte `npm test`.
  - **Engenharia Python (`.py`)** → **`python-senior-dev`** (`agentes/python-senior-dev.md`): criação/correção de código no pipeline (`Data_Extract/`, `LLM_Structurer/`, `qa_assets/`), testes em `qa_assets/tests/` e respeito aos Freeze-Caps.
  - **Regras oficiais de Tormenta 20** → **`t20-rules-architect`** (`agentes/t20-rules-architect.md` + `memoria_t20_rules.md`/`.json`): guardião das regras dos PDFs de T20 e catálogos determinísticos em `parasita_aleatorio/data/`.
  - **Schema Foundry VTT v14 + `tormenta20` v1.6.7** → **`t20-foundry-rules-architect`** (`agentes/t20-foundry-rules-architect.md` + `memoria_foundry_t20.md`/`.json`): `ActiveEffect` `type: "base"`, `system.changes[]`, packs, Game Settings, `PrototypeToken`, `SceneConfig` e `templates_e_regras/`.
  - **Funções locais do pipeline/QA:** antigas rotinas de operação/navegação/inspeção (`pdf-navigator`, `pipeline-operator`, `pipeline-inspector`, `parasita-qa-tester`) já foram absorvidas como funções locais executadas via `Data_Extract/navegador_pdf.py`, `run_pipeline.py`, `qa_assets/auditar_lote.py`, `qa_assets/status_projeto.py` e `npm test`.
  - **Especialidade não coberta:** pesquisar e definir um novo agente especialista antes de executar.

---

## 2. Fluxo Oficial do Pipeline (Etapa 0 + 5 Estágios)

0. **Etapa 0 — Mapeamento e Deduplicação (`Data_Extract/navegador_pdf.py`):**
   - Extrai TOC, calcula `offset` real, estima statblocks, cruza (somente-leitura) contra `t20-extras/packs/*` (`--checar-pack todos` por padrão) e registra lotes balanceados em `pipeline_manifest.json` (`--registrar-manifesto`).
1. **Estágio 1 — Extração Bruta (`Data_Extract/extrator_bruto.py` → `database/bruto/`):**
   - Motores `--engine pymupdf` (padrão rápido) ou `--engine docling` (IBM TableFormer offline), preservando colunas, sobrescritos `NFC`, quadros de destaque e tabelas estruturadas com auditoria QA pós-extração.
2. **Estágio 2 — Segmentação (`Data_Extract/segmentador.py` + `segmentador_ameacas.py` + `segmentador_parceiros.py` + `segmentador_deuses_menores.py` → `database/extraido/`):**
   - Opera somente sobre `database/bruto/*.jsonl` nos modos `itens`, `titulos`, `blocos` (com `--separar-regras`), `ameacas`, `parceiros` e `deuses_menores`.
3. **Estágio 3 — Estruturação Foundry (`LLM_Structurer/structurer.py` → `foundrymodule/` + `image_queue/`):**
   - Bypass determinístico em CPU para `JournalEntry` e `npc` (`npc_parser.py`), reaproveitamento de ativos (`asset_resolver.py` — `Tokens/` → `Extraidas dos Livros/` → `Icones/`), deduplicação contra compêndios (`compendium_dedup.py`) e `qwen2.5:3b` (Ollama 4 GB VRAM) para metadados semânticos.
4. **Estágio 4 — Validação QA (`qa_assets/validar_foundry.py` + `effect_autofix.py` + `upgrades_t20.py`):**
   - Valida schema `tormenta20` v1.6.7 / Foundry v14, HTML, `ActiveEffects`, upgrades, caminhos `img` e ausência de vazamentos de template (`Aucharai`). Exige **0 erros** antes da importação.
5. **Estágio 5 — Auditoria Local (`qa_assets/auditar_lote.py`):**
   - Conferência determinística contra o PDF fonte, fidelidade mecânica, fila de imagens (3 chaves estritas) e aprovação final para importação via [foundry_macros/importar_t20_mundo.js](foundry_macros/importar_t20_mundo.js) (sempre na raiz do Mundo, nunca direto nos LevelDBs de compêndio).

> Todos os 5 estágios são orquestrados em 1 comando por `python .\run_pipeline.py --secao <id> --auto-corrigir`.

---

## 3. Gates de Aprovação Humana (Obrigatórios)

1. **Schema, contratos e regras centrais:** Antes de alterar `templates_e_regras/` ou contratos entre estágios.
2. **Comandos pesados / lotes:** Antes de rodar varreduras amplas de PDF, lotes grandes no Ollama ou geração massiva de imagens.
3. **Regras de domínio em Markdown:** Antes de adicionar ou alterar `templates_e_regras/regras/*.md` sem validação prévia.

---

## 4. Saúde Contínua, Documentação e Auditoria Periódica

- **Documentação sempre atualizada (Regra Permanente):** O projeto deve se manter devidamente documentado. Toda criação, alteração relevante ou remoção de módulo, script, catálogo, regra ou comportamento deve atualizar os READMEs e o `WORKFLOW.md` correspondentes antes de encerrar a entrega.
- **Falhas viram teste (Regra Permanente):** Toda regressão corrigida no pipeline ou no ParasitaAleatório ganha teste automatizado em `qa_assets/tests/` (**46 testes Python**) ou `parasita_aleatorio/tests/` (**203 testes JS**).
- **Congelamento de Monólitos (`test_teto_congelamento_monolitos`):** `structurer.py` ≤ 530L, `segmentador.py` ≤ 710L e `validar_foundry.py` ≤ 600L. Novas regras nascem em módulos isolados.
- **Painel único de saúde:** `python .\qa_assets\status_projeto.py --checar-compendios --atualizar-manifesto --testes` (com auditores opcionais `--auditar-imagens`, `--auditar-mundo`, `--auditar-efeitos` e limpeza `--limpar-importados`).
- **Auditoria periódica:** Após grandes entregas ou longos intervalos sem revisão, auditar código, documentação, `pipeline_manifest.json` e módulo `t20-extras` para remover legados/órfãos e prevenir dívida técnica.
