# Agentes Especializados & Memórias (`agentes/`)

Esta pasta concentra os **prompts de sistema** e as **memórias/catálogos indexados** dos agentes especializados do projeto **Project_T20_Altomatized_Token**. O objetivo é manter fidelidade total às regras de **Tormenta 20**, ao schema real do **Foundry VTT v14 (`tormenta20` v1.6.7+)** e à execução controlada do pipeline de extração → estruturação → QA.

---

## Lista de Agentes Ativos no Projeto

### 1. Grupo de Execução do Pipeline (PDF → Foundry VTT)
| Agente | Prompt | Função Principal |
| :--- | :--- | :--- |
| **`pdf-navigator`** | [`pdf-navigator.md`](pdf-navigator.md) | Navega nos PDFs em `Data_Extract/data/`, extrai sumário (TOC) e offset real de páginas, cruza com o que já existe em `t20-extras` e separa os **blocos de extração** com páginas exatas e itens a pular. |
| **`pipeline-operator`** | [`pipeline-operator.md`](pipeline-operator.md) | Executa o projeto de ponta a ponta sempre que solicitado (*extração bruta → estruturação v14 → auto-configuração → geração de fila de imagens enxuta de 3 chaves → validação*) deixando os JSONs prontos para importação em `foundrymodule/`. |
| **`pipeline-inspector`** | [`pipeline-inspector.md`](pipeline-inspector.md) | Inspeciona de forma independente a execução do `pipeline-operator` (fidelidade ao PDF, schema `tormenta20` v1.6.7, ActiveEffects v14, paths `modules/t20-extras/img/Icones/`, fila de 3 chaves e anti-duplicata) e reporta **Acertos, Erros e Pontos de Melhoria**. |

### 2. Arquitetura, Engenharia, Design & QA
| Agente | Prompt | Memória Primária | Função Principal |
| :--- | :--- | :--- | :--- |
| **`t20-rules-architect`** | [`t20-rules-architect.md`](t20-rules-architect.md) | [`memoria_t20_rules.md`](memoria_t20_rules.md) + [`memoria_t20_rules.json`](memoria_t20_rules.json) | Guardião das regras oficiais dos livros PDF de Tormenta20 e catálogos determinísticos em `parasita_aleatorio/data/` (classes, raças, origens, divindades, pré-requisitos, tesouros). |
| **`t20-foundry-rules-architect`** | [`t20-foundry-rules-architect.md`](t20-foundry-rules-architect.md) | [`memoria_foundry_t20.md`](memoria_foundry_t20.md) + [`memoria_foundry_t20.json`](memoria_foundry_t20.json) | Especialista no schema real do Foundry VTT v14 e `tormenta20` v1.6.7 (`ActiveEffect` `type: "base"`, `system.changes[]`, packs, Game Settings, PrototypeToken, SceneConfig e `templates_e_regras/`). |
| **`design-engineer-senior`** | [`design-engineer-senior.md`](design-engineer-senior.md) | `parasita_aleatorio/styles/parasita.css` + `templates/*.hbs` | Identidade visual **Grimório de Arton / Baralho T20**, responsividade real em janelas redimensionáveis (`@container`, `max-height: 90vh`), acordeões `<details>`, acessibilidade WCAG AA e ergonomia UX. |
| **`parasita-qa-tester`** | [`parasita-qa-tester.md`](parasita-qa-tester.md) | `parasita_aleatorio/tests/*.test.mjs` (`npm test`) | QA automatizado do ParasitaAleatório: testes unitários mecânicos T20 (**89/89**), auditoria estática de UI/responsividade, hooks ApplicationV2, assets e zero regressões antes do deploy. |
| **`js-senior-engineer`** | Subagente especializado (JS/TS) | `parasita_aleatorio/scripts/*.mjs` | Auditoria e implementação ESM modular no ParasitaAleatório (zero dependências externas, contratos limpos, segurança e performance no Foundry v14). |
| **`python-senior-engineer`** | Subagente especializado (Python) | `Data_Extract/`, `LLM_Structurer/`, `qa_assets/` | Auditoria e evolução do pipeline Python (PyMuPDF, Docling, Pillow, normalização `NFC`, parser de tabelas, validador/auto-configurador Foundry v14). |

---

## Fluxo Padrão de Execução com o Grupo de Pipeline

```mermaid
flowchart LR
  A["pdf-navigator<br/>Mapeia TOC, offset e blocos"] --> B["pipeline-operator<br/>Extrai, estrutura, auto-corrige e gera filas"]
  B --> C["pipeline-inspector<br/>Audita fidelidade, schema e reporta QA"]
  C -->|Aprovado| D["Importação no Foundry VTT"]
  C -->|Erros| B
```

---

## Regras Obrigatórias de Delegação & Auditoria Contínua

1. **Delegação estrita por especialidade:**
   - Todo código `.py` é criado/alterado pelo **`python-senior-engineer`**.
   - Todo código `.js` / `.mjs` é criado/alterado pelo **`js-senior-engineer`**.
   - Toda estética, UI/UX, CSS, skins, molduras e layout passa pelo **`design-engineer-senior`**.
   - Regras T20, schemas Foundry v14, extração e QA passam pelos respectivos especialistas (`t20-rules-architect`, `t20-foundry-rules-architect`, `pdf-navigator`, `pipeline-operator`, `pipeline-inspector`, `parasita-qa-tester`).
   - **Criação sob demanda:** caso uma demanda não tenha agente especializado adequado, pesquisar e criar o novo agente antes de executar.
2. **Auditoria periódica e pós-mudança:**
   - Sempre após grandes mudanças ou após um período sem revisão, rodar auditoria completa para: **(a)** validar o andamento real do projeto, **(b)** identificar e remover códigos/arquivos legados ou órfãos e **(c)** verificar erros causados por alterações ou remoções.
3. **Saúde contínua:**
   - O projeto deve permanecer sempre saudável (`npm test`, `qa_assets/tests` e `validar_foundry.py` verdes) — problemas não podem perdurar.

---

## Como Atualizar as Memórias

Sempre que adicionar novos PDFs em `Data_Extract/data/` ou atualizar catálogos em `parasita_aleatorio/data/` / `templates_e_regras/`, regere as memórias em CPU com:

```powershell
python .\agentes\build_memorias.py
```
