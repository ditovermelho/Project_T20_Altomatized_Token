# Matriz de Paridade — Ficha Parasita vs. Ficha Padrão (`tormenta20` v1.6.7)

> **Regra de uso:** cada chat / sub-tarefa ataca **1 linha por vez** (priorizando `Quebrado` e `Parcial`). Ao concluir, rodar o teste direcionado da área e atualizar o status nesta tabela.

**Legenda:** `OK` · `Parcial` · `Quebrado` · `Pendente` · `Remover` · `N/A`

| ID | Área / Aba | Função / Requisito | Status na Ficha Parasita | Arquivo responsável | Teste / Verificação | Observações / Bug encontrado |
| :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| P01 | Cabeçalho | Alterar o nome do personagem ao clicar no campo | `Pendente` | `parasita-actor-sheet.mjs` | Manual (Foundry v14) | Permitir edição inline do nome ao clicar no campo. |
| P02 | Cabeçalho | Botões de contexto (Skins, Dados 3D, Configurador) | `Pendente` | `parasita-actor-sheet.mjs` | `node --test` / Manual | |
| P03 | Atributos | Modificadores, edição direta e rolagem de atributo | `Pendente` | `parasita-sheet-helpers.mjs` | Manual | |
| P04 | Perícias | Remover função `auto` nas perícias da ficha do jogador | `Remover` | `parasita-actor-sheet.mjs` / `parasita-sheet-helpers.mjs` | Manual | Botão/função `auto` em perícias não faz nada — remover. |
| P05 | Combate | Ataques (rolar acerto/dano, crítico, passo) | `Pendente` | `parasita-actor-sheet.mjs` | Manual | |
| P06 | Combate | Defesa, RD, deslocamentos e tamanho | `Pendente` | `parasita-actor-sheet.mjs` | Manual | |
| P07 | Inventário | Itens físicos, peso/carga, equipar/vestir e moedas | `Pendente` | `parasita-sheet-helpers.mjs` | Manual | |
| P08 | Inventário | Botão rápido Vender / integração Loja (`item-piles-t20`) | `Pendente` | `item-piles-t20.mjs` | Manual | |
| P09 | Inventário / Ações | Botão da **lata de lixo** (exclusão / Modo Lixeira) | `Quebrado` | `parasita-actor-sheet.mjs` / `parasita-sheet-helpers.mjs` | Manual | Ao clicar na lata de lixo nada acontece. |
| P10 | Poderes | Divisórias por origem/nível, ativar e gasto de PM | `Pendente` | `parasita-sheet-helpers.mjs` | Manual | |
| P11 | Magias | Círculos, custo em PM, aprimoramentos dinâmicos e rolagem | `Pendente` | `spell-enhancements.mjs` | Manual | |
| P12 | Efeitos | Lista de `ActiveEffects` (`type: "base"`), toggle e edição | `Pendente` | `inspector-app.mjs` | Manual | |
| P13 | Biografia / Diário | Salvar texto e edição via ícone de lápis no canto direito | `Quebrado` | `parasita-actor-sheet.mjs` / template `.hbs` | Manual | Botão "Salvar" no final não salva e é desnecessário; trocar por ícone de lápis no canto direito de Biografia e Diário que abre o editor de texto padrão. |
| P14 | UI / Layout | Contraste da **ficha clara** (`scrollable`, `<details>`, 9-Slice) | `Quebrado` | `parasita.css` / `skins.css` | Manual (`Ctrl + F5`) | Campos da ficha clara estão vindo escuros e ilegíveis. |
| P15 | Wizard — Origem | Origem **Herdeiro**: escolher item de herança (inclusive 2×) | `Quebrado` | `wizard-app.mjs` / `origens.json` | `node --test` / Manual | Não deixa selecionar o item de herança nem selecionar herança 2 vezes. |
| P16 | Wizard — Raças | Escolhas raciais no log (ex.: poder escolhido pelo Humano) | `Quebrado` | `wizard-app.mjs` / `racas_especiais.json` | `node --test` / Manual | Poder do Humano não aparece no log para trocar; **todas** as raças com opções de escolha devem constar no log para edição. |
| P17 | Wizard — Fluxo | Salvar passo a passo completo (Nv. 1 e Nv. 2+) e trava Player vs. GM | `Pendente` | `wizard-app.mjs` / `actor-applier.mjs` | `node --test` / Manual | Assistente salva todo o passo a passo; edição passa a ser feita nele. Ao salvar, trava opções para players (GM ainda pode editar). Ao abrir *Evoluir*, pré-preenche escolhas salvas bloqueadas para players. |
| P18 | Config (`sheet-config-app`) | Redefinir Config como ficha detalhada (sem editar log) | `Pendente` | `sheet-config-app.mjs` | Manual | Focar em: configurar perícias, visualizar o log (somente leitura), identidade e raio-X de atributos. |

## Próximo item da fila (1 por chat)
- **ID:** `P13` *(sugestão de início rápido)*
- **Problema exato:** Botão de salvar diário/biografia não funciona; remover botão e colocar ícone de lápis no canto direito das duas caixas abrindo o editor padrão.
- **Teste direcionado:** Validação manual no Foundry VTT v14 após `deploy_foundry.ps1`.