---
name: t20-project-skills
description: Conjunto enxuto de skills de engenharia e produtividade (handoff, tdd, diagnosing-bugs, code-review/codebase-design e grill-me) adaptado às travas do Project_T20_Altomatized_Token (pipeline Python + ParasitaAleatório / Foundry VTT v14).
---

# Project_T20_Altomatized_Token — Skills Consolidados

Use apenas o módulo abaixo que corresponde à sub-tarefa atual. Não carregue fluxos externos que não estão aqui (`skills/in-progress/`, `skills/deprecated/`, `pr`, `triage`, `wizard`, `teach`, `to-tickets`, `software-factory`, `setup-ts-deep-modules`, `perfect-docs`).

## Regras Invioláveis (prevalecem sobre qualquer skill)
1. **CPU primeiro:** testes, validações e auditorias rodam no terminal local.
2. **PROIBIDO** disparar `run_pipeline.py` automaticamente ao receber log de erro — especialmente em tarefas do `parasita_aleatorio/` (`.mjs`, `.js`, `.hbs`, `.css`).
3. **Sem leitura integral** dos arquivos bloqueados no `WORKFLOW.md` (use busca pontual ou fatias de até ~120 linhas).
4. **Foundry VTT v14:** não alterar o sistema `tormenta20` nem escrever direto nos LevelDBs de compêndio em `t20-extras/packs/*`.
5. **Tetos (Ratchet):** nunca aumentar linhas de arquivos congelados (`structurer.py` ≤ 530L, `segmentador.py` ≤ 710L, `validar_foundry.py` ≤ 600L, `landing-page-builder.mjs` ≤ 2.924L, `wizard-app.mjs` ≤ 2.554L, `actor-applier.mjs` ≤ 2.110L, `sheet-config-app.mjs` ≤ 1.957L, `inspector-app.mjs` ≤ 1.941L, `parasita.css` ≤ 3.639L, `wizard.hbs` ≤ 1.330L).

---

## 1. `handoff` — Rotação de Chat & Circuit Breaker
- **Agente / Papel:** Observador (apoio a todos).
- **Quando usar:** ao atingir ~12 turnos, fechar uma sub-tarefa ou após **2 falhas seguidas** no mesmo erro.
- **Execução:**
  - Atualize `SESSION_HANDOFF.md` com **no máximo 40 linhas**.
  - Registre apenas: (a) objetivo atual, (b) arquivos tocados, (c) último comando verde/vermelho (trecho curto ≤ 15 linhas), (d) erro exato se travou, (e) próximo micro-passo único.
  - Não releia arquivos bloqueados nem reabra o histórico inteiro.

## 2. `tdd` — Falhas Viram Teste (escopo curto)
- **Agentes:** `python-senior-dev` e `js-senior-engineer`.
- **Quando usar:** toda correção de regressão ou refatoração modular.
- **Execução:**
  1. Reproduza o comportamento esperado em um teste mínimo em `qa_assets/tests/` (Python) ou `parasita_aleatorio/tests/` (JS).
  2. Rode **apenas** o arquivo de teste da área afetada:
     - Python: `pytest -q --tb=short qa_assets/tests/<arquivo>.py`
     - JS: `node --test parasita_aleatorio/tests/<arquivo>.test.mjs`
  3. Aplique a menor correção possível até o teste passar.
  4. Deixe `npm test` completo e `status_projeto.py --testes` apenas para o fechamento da onda.

## 3. `diagnosing-bugs` — Diagnóstico antes de Editar
- **Agentes:** `python-senior-dev` e `js-senior-engineer`.
- **Quando usar:** erro de runtime no pipeline ou no console do Foundry v14.
- **Execução:**
  1. Colete apenas o trecho relevante do erro (~40 linhas) — nunca o log inteiro.
  2. Formule a hipótese de causa raiz (1 frase) e verifique lendo apenas a faixa de linhas suspeita.
  3. Confirme se é problema de código, schema (`tormenta20` v1.6.7 / `ActiveEffect` `type: "base"`), asset/caminho `.webp` ou UI (`ApplicationV2`, `scrollable: [".parasita-scroll"]`, `<details>`).
  4. Só edite depois de isolar a causa; se falhar 2 vezes seguidas, acione `handoff` e pare.

## 4. `code-review` + `codebase-design` — Revisão Cirúrgica & Fatiamento de Monólitos
- **Agentes:** `js-senior-engineer`, `python-senior-dev` e `design-engineer-senior`.
- **Quando usar:** revisão de diff curto ou extração de submódulos (ex.: Onda 1 em `landing-page-builder.mjs`).
- **Execução:**
  - Use `git diff --stat` e revise apenas os trechos modificados.
  - Ao fatiar um monólito: extraia **1 submódulo por rodada**, preserve exports/assinaturas compatíveis e confirme **redução real de linhas** no arquivo-alvo.
  - Ignore convenções externas de TypeScript ou `deep-modules` que quebrem o padrão `.mjs`/`.py` do projeto.
  - Para UI/CSS/HBS, confira manualmente no Foundry: `scrollable: [".parasita-scroll"]`, `preservarEstadoAcordeoes(app)`, CSS 9-Slice das molduras e contraste WCAG.

## 5. `grill-me` — Alinhamento Antes dos Gates
- **Agentes:** `t20-rules-architect` e `t20-foundry-rules-architect`.
- **Quando usar:** antes de alterar `templates_e_regras/`, schemas, `ActiveEffect` v14 ou arquivos em `templates_e_regras/regras/*.md` (Gates 1 e 3).
- **Execução:**
  - Faça perguntas objetivas apenas sobre decisões abertas de regra de Tormenta 20 ou contrato Foundry v14 (uma decisão por vez).
  - Não altere arquivos nem gere macros enquanto houver ambiguidade.
  - Assim que o usuário confirmar a decisão, encerre o `grill-me` e passe para a execução da micro-alteração.

## 6. Micro-Checklist UI/UX — Foundry VTT v14 (`parasita.css` / `skins.css` / `.hbs`)
- **Tema claro & contraste:** ao mexer em cores/fundos, validar legibilidade de inputs, selects, labels e botões tanto no tema **escuro** quanto no **claro** (contraste WCAG, sem texto escuro em fundo escuro ou vice-versa).
- **Ações inline:** preferir controles contextuais compactos (ex.: ícone de lápis no canto direito para editar Biografia/Diário) em vez de botões duplicados no rodapé.
- **Contenção `ApplicationV2`:** declarar `scrollable: [".parasita-scroll"]`, `max-height: 90vh`, `min-height: 0` e preservar acordeões `<details>` com `preservarEstadoAcordeoes(app)`.
- **Skins & molduras:** respeitar CSS 9-Slice (`border-image`) sem sobrepor atributos, botões ou perícias, mantendo `parasita_icon_sm.webp` no header.
- **Validação final:** testar no Foundry após `deploy_foundry.ps1` + `Ctrl + F5`.

## 7. Micro-Checklist JS / Estado — `parasita_aleatorio` (`ApplicationV2` + `tormenta20` v1.6.7)
- **Permissão Player vs. GM:** travar escolhas salvas para jogadores (mantendo edição livre para o GM) e pré-preencher o estado salvo ao reabrir o *Evoluir*.
- **Idempotência & histórico:** persistir escolhas de criação/evolução em `flags.t20-extras` sem duplicar itens/poderes ao re-renderizar ou reabrir o Assistente.
- **Eventos & handlers:** confirmar que todo botão/ícone (`data-action`, lixeira, editar nome inline, lápis) tem handler ativo, feedback visual e não falha silenciosamente.
- **Fronteiras do sistema:** não modificar o sistema `tormenta20`, não escrever direto nos LevelDBs de `t20-extras/packs/*` e manter degradação segura sem módulos opcionais.
- **Escopo mínimo:** alterar 1 item da `PARIDADE_FICHA_T20.md` por rodada e rodar apenas o teste direcionado (`node --test parasita_aleatorio/tests/<arquivo>.test.mjs`) antes de fechar a onda.
```[cite: 1, 2, 5, 7]

Quando você for abrir o próximo chat para atacar os itens da `PARIDADE_FICHA_T20.md` (ex.: `P13` ou `P14`), basta apontar `WORKFLOW.md`, `PARIDADE_FICHA_T20.md` e `agentes/t20-project-skills/SKILL.md`.