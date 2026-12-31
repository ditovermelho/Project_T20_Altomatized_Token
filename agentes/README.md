# Agentes Especializados & Memórias (`agentes/`)

Esta pasta concentra os **prompts de sistema** e as **memórias/catálogos indexados** dos agentes especializados do projeto **Project_T20_Altomatized_Token**. O objetivo é manter fidelidade total às regras de **Tormenta 20**, ao schema real do **Foundry VTT v14 (`tormenta20` v1.6.7+)** e à qualidade de engenharia e design em todo o repositório.

---

## Lista Oficial de Agentes Ativos no Projeto (5 Especialistas)

| Agente | Especialidade / Escopo | Prompt / Memória | Função Principal |
| :--- | :--- | :--- | :--- |
| **`design-engineer-senior`** | Design, UX & Front-end (`.hbs` / `.css`) | [`design-engineer-senior.md`](design-engineer-senior.md) · `parasita_aleatorio/styles/parasita.css` + `templates/*.hbs` | Estética, layouts responsivos, Design System do Parasita, Skins, Molduras e auditorias visuais. |
| **`js-senior-engineer`** | Engenharia JavaScript / Foundry v14 (`.js` / `.mjs`) | [`js-senior-engineer.md`](js-senior-engineer.md) · `parasita_aleatorio/scripts/*.mjs` | Lógica do ParasitaAleatório, `ApplicationV2`, Sockets, auditores `.mjs` e suíte `npm test` (**203 testes JS**). |
| **`python-senior-dev`** | Engenharia Python (`.py`) | [`python-senior-dev.md`](python-senior-dev.md) · `Data_Extract/`, `LLM_Structurer/`, `qa_assets/` | Criação/correção de código no pipeline (`Data_Extract/`, `LLM_Structurer/`, `qa_assets/`), testes em `qa_assets/tests/` (**46 testes Python**) e respeito aos Freeze-Caps. |
| **`t20-rules-architect`** | Regras oficiais de Tormenta 20 | [`t20-rules-architect.md`](t20-rules-architect.md) · [`memoria_t20_rules.md`](memoria_t20_rules.md) + [`memoria_t20_rules.json`](memoria_t20_rules.json) | Guardião das regras oficiais dos livros PDF de Tormenta 20 e catálogos determinísticos em `parasita_aleatorio/data/` (classes, raças, origens, divindades, pré-requisitos, tesouros). |
| **`t20-foundry-rules-architect`** | Schema Foundry VTT v14 + `tormenta20` v1.6.7 | [`t20-foundry-rules-architect.md`](t20-foundry-rules-architect.md) · [`memoria_foundry_t20.md`](memoria_foundry_t20.md) + [`memoria_foundry_t20.json`](memoria_foundry_t20.json) | Especialista no schema real do Foundry VTT v14 e `tormenta20` v1.6.7 (`ActiveEffect` `type: "base"`, `system.changes[]`, packs, Game Settings, `PrototypeToken`, `SceneConfig` e `templates_e_regras/`). |

> **Nota sobre papéis automatizados localmente:** Antigos papéis operacionais (`pdf-navigator`, `pipeline-operator`, `pipeline-inspector` e `parasita-qa-tester`) já foram absorvidos como funções locais automatizadas do projeto — executadas diretamente por `Data_Extract/navegador_pdf.py`, `run_pipeline.py`, `qa_assets/auditar_lote.py`, `qa_assets/status_projeto.py` e `npm test`. Os arquivos `.md` correspondentes permanecem apenas como referência histórica.

---

## Regras Obrigatórias de Delegação, Documentação & Saúde Contínua

1. **Delegação estrita por especialidade:**
   - Todo código `.py` é criado/alterado pelo **`python-senior-dev`**.
   - Todo código `.js` / `.mjs` é criado/alterado pelo **`js-senior-engineer`**.
   - Toda estética, UI/UX, `.hbs`, `.css`, skins, molduras e layout passa pelo **`design-engineer-senior`**.
   - Regras de Tormenta 20 passam pelo **`t20-rules-architect`** e schemas Foundry v14 / `tormenta20` v1.6.7 pelo **`t20-foundry-rules-architect`**.
   - **Criação sob demanda:** caso uma demanda não tenha agente especializado adequado, pesquisar e criar o novo agente antes de executar.
2. **Documentação sempre atualizada (Regra Permanente):**
   - O projeto deve se manter devidamente documentado. Qualquer novo módulo, script, catálogo, regra ou mudança de comportamento precisa ser refletido nos READMEs e no `WORKFLOW.md` antes de concluir a entrega.
3. **Auditoria periódica e pós-mudança:**
   - Sempre após grandes mudanças ou após um período sem revisão, rodar auditoria completa para: **(a)** validar o andamento real do projeto, **(b)** identificar e remover códigos/arquivos legados ou órfãos e **(c)** verificar erros causados por alterações ou remoções.
4. **Saúde contínua:**
   - O projeto deve permanecer sempre saudável (`npm test`, `qa_assets/tests` e `validar_foundry.py` verdes) — problemas não podem perdurar.

---

## Como Atualizar as Memórias

Sempre que adicionar novos PDFs em `Data_Extract/data/` ou atualizar catálogos em `parasita_aleatorio/data/` / `templates_e_regras/`, regere as memórias em CPU com:

```powershell
python .\agentes\build_memorias.py
```
