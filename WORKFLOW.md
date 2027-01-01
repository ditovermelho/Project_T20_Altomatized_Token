# Workflow Operacional — Project_T20_Altomatized_Token

Este documento define o fluxo operacional oficial, a política obrigatória de execução local na CPU/contexto/custo, a governança por agentes especialistas, os gates de aprovação humana e as regras de saúde contínua e refatoração do projeto **Project_T20_Altomatized_Token**.

---

## 0. Política Obrigatória de Execução Local (CPU), Contexto e Custo (Prioridade Máxima)

### 0.1 Execução na CPU primeiro e proibição de reexecução automática
- **Toda execução do projeto é local (CPU):** comandos de navegação (`navegador_pdf.py`), extração, segmentação, estruturação determinística, testes (`pytest`, `npm test`) e auditorias (`auditar_lote.py`, `status_projeto.py`) rodam diretamente no terminal local do usuário, nunca sendo simulados ou narrados passo a passo no chat.
- **PROIBIDO reexecutar `run_pipeline.py` automaticamente:** ao receber um log de erro de terminal — especialmente durante correções, refatorações ou implementações no **ParasitaAleatório** (`.mjs`, `.js`, `.hbs`, `.css`) — o agente **não deve** disparar `run_pipeline.py` nem auditorias amplas do projeto sem autorização explícita do usuário.
- **Fila de imagens desacoplada:** o projeto não gera imagens internamente — apenas prepara e valida a fila (`image_queue/`); ver regras estritas em **0.6**.
- **Escopo estrito de auditoria e teste:** quando o usuário pedir auditoria ou teste de uma parte específica, executar apenas o auditor/arquivo de teste correspondente àquela área (ex.: `node --test parasita_aleatorio/tests/landing-carrossel-rotacao.test.mjs`), sem acionar o painel completo nem reprocessar estágios anteriores.

### 0.2 Arquivos bloqueados para leitura integral
Nunca abrir estes arquivos inteiros no contexto do chat. Usar busca pontual (`Select-String`/`rg`), leitura por faixa de linhas (máx. 120 linhas por chamada) ou script Python local que imprima apenas as chaves necessárias:
- `package-lock.json`
- `pipeline_manifest.json`
- `agentes/memoria_t20_rules.json` (usar `agentes/memoria_t20_rules.md`)
- `agentes/memoria_foundry_t20.json` (usar `agentes/memoria_foundry_t20.md`)
- `templates_e_regras/resumo_templates.json`
- `parasita_aleatorio/scripts/landing-page-builder.mjs`
- `parasita_aleatorio/scripts/item-piles-t20.mjs`
- `parasita_aleatorio/scripts/wizard-app.mjs`
- `parasita_aleatorio/scripts/actor-applier.mjs`
- `parasita_aleatorio/scripts/inspector-app.mjs`
- `parasita_aleatorio/scripts/sheet-config-app.mjs`
- `parasita_aleatorio/styles/parasita.css`
- `parasita_aleatorio/templates/wizard.hbs`
- `parasita_aleatorio/templates/campaign-tools.hbs`

### 0.3 Carregamento enxuto e saída compacta
- Carregar **apenas** o `.md` do agente especialista estritamente necessário em `agentes/` (nunca ler todos de uma vez).
- Limitar logs, diffs e stack traces exibidos no chat a no máximo ~40 linhas; preferir `git diff --stat`, `pytest -q --tb=short` e apenas o trecho exato da falha do console do Foundry.
- Para tarefas repetitivas ou rascunhos locais que não exijam modelo de nuvem, priorizar execução determinística em CPU e o pipeline local (`LLM_Structurer/ollama_client.py`).

### 0.4 Papéis, modelo e teto por etapa
- **Supervisor (custo alto — uso raro):** planejamento inicial, aprovação de mudança estrutural e desbloqueio após 2 falhas seguidas no mesmo erro. Máx. 1 chamada por marco.
- **Assistente de Código (modelo econômico):** aplica 1 micro-alteração por turno em até 2 arquivos fatiados por linha. Sem refatoração fora do escopo.
- **Agente Teste (modelo mais barato ou terminal local):** executa apenas o teste/auditor específico da área afetada com saída curta. Proibido reescrever código de produção.
- **Observador (modelo mais barato, sob demanda):** atualiza `SESSION_HANDOFF.md` (≤ 40 linhas) na raiz do projeto e verifica aderência a este `WORKFLOW.md` sem reler código-fonte inteiro.

### 0.5 Circuit breaker e rotação de chat (Handoff)
- Máximo de **1 sub-tarefa por chat** (ou ~12 turnos).
- Se o mesmo erro falhar **2 vezes seguidas**, **PARAR**, registrar o estado atual em `SESSION_HANDOFF.md` (gerado sob demanda na raiz do projeto) e aguardar aprovação ou abrir um chat novo apontando apenas `WORKFLOW.md` e `SESSION_HANDOFF.md`.

### 0.6 Critério anti-duplicação (`image_queue` e Ollama)
- **Escopo da `image_queue`:**
  - Nunca enfileirar `JournalEntry` (incluindo fallback determinístico em CPU e páginas de tabelas).
  - Respeitar `icone_sugerido`, `icone_nome_fila` e `descricao_visual_sugerida` antes de criar entrada nova, e deduplicar por `arquivo_saida` (`.webp`).
  - Manter o manifesto enxuto com as 3 chaves estritas (`nome`, `descricao_visual`, `arquivo_saida`) e sem geração interna de imagem.
- **Bypass e deduplicação antes do Ollama:**
  - Executar deduplicação contra `t20-extras/packs/*` (`compendium_dedup.py`) e reaproveitamento de ativos (`asset_resolver.py`: `Tokens/` → `Extraidas dos Livros/` → `Icones/`) antes de acionar `qwen2.5:3b`.
  - Bypass automático em CPU para `JournalEntry` e `npc` (`npc_parser.py`); usar `qwen2.5:3b` apenas para `resumo_mecanico`, `efeitos_sugeridos`, `descricao_visual` e `--chaves`.
  - Limpar `effects` de itens equipáveis/consumíveis/armas para não herdar templates de exemplo; em falha/timeout/JSON inválido do Ollama, cair para fallback determinístico (e marcar casos complexos como `"modo": "manual"`) sem reprocessar o lote inteiro.

---

## 1. Premissa e Governança

- **Diretor / Aprovador (Usuário):** Define objetivos, prioridades e aprova os gates críticos. Nenhum comando pesado, alteração de contrato/schema ou criação de macro/artefato no mundo Foundry acontece sem autorização explícita.
- **Delegação Obrigatória por Especialidade (5 Agentes Oficiais — `agentes/README.md`):**
  - **Design, UX & Front-end (`.hbs` / `.css`)** → **`design-engineer-senior`** (`agentes/design-engineer-senior.md`): estética, layouts responsivos, Design System do Parasita, Skins, Molduras e auditorias visuais.
  - **Engenharia JavaScript / Foundry v14 (`.js` / `.mjs`)** → **`js-senior-engineer`** (`agentes/js-senior-engineer.md`): lógica do ParasitaAleatório, `ApplicationV2`, Sockets, auditores `.mjs` e suíte `npm test`.
  - **Engenharia Python (`.py`)** → **`python-senior-dev`** (`agentes/python-senior-dev.md`): criação/correção de código no pipeline (`Data_Extract/`, `LLM_Structurer/`, `qa_assets/`), testes em `qa_assets/tests/` e respeito aos Freeze-Caps.
  - **Regras oficiais de Tormenta 20** → **`t20-rules-architect`** (`agentes/t20-rules-architect.md` + `memoria_t20_rules.md`/`.json`): guardião das regras dos PDFs de T20 e catálogos determinísticos em `parasita_aleatorio/data/`.
  - **Schema Foundry VTT v14 + `tormenta20` v1.6.7** → **`t20-foundry-rules-architect`** (`agentes/t20-foundry-rules-architect.md` + `memoria_foundry_t20.md`/`.json`): `ActiveEffect` `type: "base"`, `system.changes[]`, packs, Game Settings, `PrototypeToken`, `SceneConfig` e `templates_e_regras/`.
  - **Funções locais do pipeline/QA:** antigas rotinas de operação/navegação/inspeção já foram absorvidas como funções locais executadas na CPU via `Data_Extract/navegador_pdf.py`, `run_pipeline.py`, `qa_assets/auditar_lote.py`, `qa_assets/status_projeto.py` e `npm test`.
  - **Especialidade não coberta:** pesquisar e definir um novo agente especialista antes de executar.
  - **Skills consolidadas sob demanda:** o pacote reduzido (`handoff`, `tdd`, `diagnosing-bugs`, `code-review`/`codebase-design` e `grill-me`) fica em `agentes/t20-project-skills/SKILL.md` e só deve ser carregado quando a sub-tarefa exigir esse apoio, sempre subordinado às regras deste `WORKFLOW.md` (CPU primeiro, sem reexecutar `run_pipeline.py` automaticamente, arquivos bloqueados e tetos de congelamento/ratchet).

---

## 2. Fluxo Oficial do Pipeline (Etapa 0 + 5 Estágios — Execução Local na CPU)

0. **Etapa 0 — Mapeamento e Deduplicação (`Data_Extract/navegador_pdf.py`):**
   - Extrai TOC, calcula `offset` real, estima statblocks, cruza (somente-leitura) contra `t20-extras/packs/*` (`--checar-pack todos` por padrão) e registra lotes balanceados em `pipeline_manifest.json` (`--registrar-manifesto`).
1. **Estágio 1 — Extração Bruta (`Data_Extract/extrator_bruto.py` → `database/bruto/`):**
   - Motores `--engine pymupdf` (padrão rápido) ou `--engine docling` (IBM TableFormer offline), preservando colunas, sobrescritos `NFC`, quadros de destaque e tabelas estruturadas com auditoria QA pós-extração.
2. **Estágio 2 — Segmentação (`Data_Extract/segmentador.py` + `segmentador_ameacas.py` + `segmentador_parceiros.py` + `segmentador_deuses_menores.py` → `database/extraido/`):**
   - Opera somente sobre `database/bruto/*.jsonl` nos modos `itens`, `titulos`, `blocos` (com `--separar-regras`), `ameacas`, `parceiros` e `deuses_menores`.
3. **Estágio 3 — Estruturação Foundry (`LLM_Structurer/structurer.py` → `foundrymodule/` + `image_queue/`):**
   - Bypass determinístico em CPU para `JournalEntry` e `npc` (`npc_parser.py`), reaproveitamento de ativos (`asset_resolver.py` — `Tokens/` → `Extraidas dos Livros/` → `Icones/`), deduplicação contra compêndios (`compendium_dedup.py`) e `qwen2.5:3b` (Ollama 4 GB VRAM) para metadados semânticos. Apenas gera a fila de imagens (sem geração interna).
4. **Estágio 4 — Validação QA (`qa_assets/validar_foundry.py` + `effect_autofix.py` + `upgrades_t20.py`):**
   - Valida schema `tormenta20` v1.6.7 / Foundry v14, HTML, `ActiveEffects`, upgrades, caminhos `img` e ausência de vazamentos de template (`Aucharai`). Exige **0 erros** antes da importação.
5. **Estágio 5 — Auditoria Local (`qa_assets/auditar_lote.py`):**
   - Conferência determinística contra o PDF fonte, fidelidade mecânica, fila de imagens (3 chaves estritas) e aprovação final para importação via [foundry_macros/importar_t20_mundo.js](foundry_macros/importar_t20_mundo.js) (sempre na raiz do Mundo, nunca direto nos LevelDBs de compêndio).

> Todos os 5 estágios são orquestrados em 1 comando local por `python .\run_pipeline.py --secao <id> --auto-corrigir` (**sujeito ao Gate 2 — nunca executar automaticamente após logs de erro do ParasitaAleatório**).

---

## 3. Gates de Aprovação Humana (Obrigatórios)

1. **Schema, contratos e regras centrais:** Antes de alterar `templates_e_regras/` ou contratos entre estágios.
2. **Comandos pesados / lotes:** Antes de rodar varreduras amplas de PDF, `run_pipeline.py` (completo ou em lote), lotes grandes no Ollama ou auditorias completas.
3. **Regras de domínio em Markdown:** Antes de adicionar ou alterar `templates_e_regras/regras/*.md` sem validação prévia.

---

## 4. Saúde Contínua, Congelamento, Refatoração (Ratchet) e Auditoria Periódica

- **Documentação sempre atualizada (Regra Permanente):** Toda criação, alteração relevante ou remoção de módulo, script, catálogo, regra ou comportamento deve atualizar os READMEs e o `WORKFLOW.md` correspondentes antes de encerrar a entrega (evitar edições cosméticas em mudanças triviais).
- **Falhas viram teste (Regra Permanente):** Toda regressão corrigida no pipeline ou no ParasitaAleatório ganha teste automatizado em `qa_assets/tests/` (**46 testes Python**) ou `parasita_aleatorio/tests/` (**203 testes JS**).
- **Congelamento de Monólitos — Pipeline Python (`test_teto_congelamento_monolitos`):**
  - `structurer.py` ≤ 530L
  - `segmentador.py` ≤ 710L
  - `validar_foundry.py` ≤ 600L
  - Novas regras nascem em módulos isolados.
- **Teto de Não-Expansão (Ratchet) — ParasitaAleatório (JS / CSS / HBS):**
  - Nenhum dos arquivos abaixo pode ultrapassar sua linha base; toda nova funcionalidade nasce em submódulo auxiliar (`*-helpers.mjs`, novos componentes em `scripts/` ou parciais `.hbs`/`.css`), e cada refatoração deve **reduzir** o tamanho do arquivo-alvo:
    - `parasita_aleatorio/scripts/landing-page-builder.mjs` ≤ 2.924L *(Onda 1: extrair `landing-storage.mjs`, `landing-rooms-builder.mjs`, `landing-cards-frames.mjs` e `landing-pixi-canvas.mjs`)*
    - `parasita_aleatorio/scripts/item-piles-t20.mjs` *(Onda 2 — 104.785 bytes; sem aumento até medir linhas base)*
    - `parasita_aleatorio/scripts/wizard-app.mjs` ≤ 2.554L *(Onda 3)*
    - `parasita_aleatorio/scripts/actor-applier.mjs` ≤ 2.110L *(Onda 3)*
    - `parasita_aleatorio/scripts/sheet-config-app.mjs` ≤ 1.957L *(Onda 4)*
    - `parasita_aleatorio/scripts/inspector-app.mjs` ≤ 1.941L *(Onda 4)*
    - `parasita_aleatorio/styles/parasita.css` ≤ 3.639L *(Onda 5)*
    - `parasita_aleatorio/templates/wizard.hbs` ≤ 1.330L *(Onda 5)*
    - `parasita_aleatorio/templates/campaign-tools.hbs` *(Onda 5 — 63.718 bytes; sem aumento até medir linhas base)*
  - **Validação de cada onda:** rodar primeiro apenas os testes direcionados da área (ex.: `landing-carrossel-rotacao.test.mjs`, `landing-e-dock-v14.test.mjs`), executando `npm test` completo apenas no fechamento da onda.

### 4.1 Checklist de regressão em refatorações (`qa_assets` + `parasita_aleatorio`)
- **Antes de alterar (baseline curto):**
  - Rodar apenas o teste/auditor do domínio afetado (`pytest -q --tb=short <arquivo>` em `qa_assets/tests/` ou `node --test <arquivo>.test.mjs` em `parasita_aleatorio/tests/`), guardando `npm test` completo e `status_projeto.py --testes` para o fechamento da onda.
  - Confirmar que o arquivo-alvo está dentro do teto de congelamento/ratchet antes de extrair submódulos.
- **Contrato de código e dados (pipeline + Foundry v14):**
  - Preservar exports/assinaturas existentes e **reduzir** linhas no arquivo-alvo ao extrair helpers.
  - Em `foundrymodule/`, validar `validar_foundry.py` (schema `tormenta20` v1.6.7, `ActiveEffect` `type: "base"`, `system.upgrades`, `img` e ausência de vazamento `Aucharai`/`abissal`) e `auditar_lote.py` (3 chaves da fila).
  - Em `t20-extras`, não alterar o sistema `tormenta20` nem escrever direto em LevelDBs de compêndio; em mudanças de efeitos/ativos, checar com `auditar_efeitos_packs.mjs`, `auditar_imagens_modulo.mjs` e `rechecagem_imagens.mjs`.
- **UI/UX que teste unitário não cobre (`parasita_aleatorio`):**
  - Janelas `ApplicationV2` com `scrollable: [".parasita-scroll"]`, `max-height: 90vh`, `min-height: 0` e `<details>` preservados via `preservarEstadoAcordeoes(app)`.
  - Skins/Molduras: CSS 9-Slice (`border-image`) sem sobreposição, contraste WCAG e `parasita_icon_sm.webp` no header.
  - Landing Page/Canvas: máscaras PixiJS v8, rotação 0°/90°/180°/270°, persistência `landingPageConfig` e `Scene Regions` v14.
  - Integrações/Multijogador: degradação segura sem módulos opcionais e recarga limpa (`Ctrl + F5`) após `deploy_foundry.ps1`.
- **Fechamento obrigatório:**
  - Toda regressão corrigida ganha 1 teste em `qa_assets/tests/` ou `parasita_aleatorio/tests/`.

- **Painel único de saúde (sob demanda no terminal local):** `python .\qa_assets\status_projeto.py --checar-compendios --atualizar-manifesto --testes` (com auditores opcionais `--auditar-imagens`, `--auditar-mundo`, `--auditar-efeitos` e limpeza `--limpar-importados`).
- **Auditoria periódica:** Após grandes entregas ou longos intervalos sem revisão, auditar código, documentação, `pipeline_manifest.json` e módulo `t20-extras` para remover legados/órfãos e prevenir dívida técnica.