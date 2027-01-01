# SESSION_HANDOFF — Project_T20_Altomatized_Token

- **Data:** 2027-01-01
- **Ferramenta / Chat:** Transição Gemini/Antigravity -> Claude
- **Objetivo atual:** Resolver bugs pendentes da Ficha Parasita (1 ID por chat via `parasita_aleatorio/PARIDADE_FICHA_T20.md`).
- **Status da fila (próximos itens):**
  - `P13` (`Quebrado`): Botão salvar Biografia/Diário não salva; trocar por ícone de lápis no canto direito abrindo editor padrão.
  - `P14` (`Quebrado`): Campos da ficha clara vindo escuros e ilegíveis (`parasita.css` / `skins.css`).
  - `P09` (`Quebrado`): Lata de lixo sem ação ao clicar.
  - `P04` (`Remover`): Remover função `auto` em perícias na ficha do jogador.
  - `P01` (`Pendente`): Editar nome do personagem ao clicar no campo.
- **Arquivos de governança ativos:** `WORKFLOW.md`, `agentes/t20-project-skills/SKILL.md`, `parasita_aleatorio/PARIDADE_FICHA_T20.md`.
- **Arquivos tocados nesta sessão:** Nenhum (baseline documental consolidado).
- **Último comando verde/vermelho:** Não executado neste handoff.
- **Bloqueio / Erro exato:** Nenhum.
- **Próximo micro-passo único:** Atacar `P13` isoladamente, testar no Foundry v14 após `deploy_foundry.ps1` + `Ctrl + F5` e marcar `OK` na matriz.