# CLAUDE.md — Project_T20_Altomatized_Token

Leia e obedeça **WORKFLOW.md**, **parasita_aleatorio/PARIDADE_FICHA_T20.md** e **SESSION_HANDOFF.md** (se existir).

- **Execução local (CPU):** rode testes e auditorias apenas no escopo da tarefa; **nunca** reexecute `run_pipeline.py` automaticamente após erros.
- **Arquivos bloqueados:** proibido ler integralmente os arquivos listados na Seção 0.2 do `WORKFLOW.md` (use busca pontual ou fatias ≤ 120 linhas).
- **Tetos (Ratchet):** nunca aumentar linhas de arquivos congelados em `Data_Extract/`, `LLM_Structurer/`, `qa_assets/` ou `parasita_aleatorio/`.
- **Fronteiras Foundry v14:** não alterar o sistema `tormenta20` nem escrever direto em LevelDBs de `t20-extras/packs/*`.
- **Escopo por turno:** 1 item de `PARIDADE_FICHA_T20.md` por vez, até 2 arquivos editados, `git diff --stat` e teste direcionado (`pytest -q --tb=short` ou `node --test`).
- **Gates humanos:** peça aprovação antes de alterar `templates_e_regras/`, schemas, contratos ou rodar lotes pesados.