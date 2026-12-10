# Caso: Melhorias e Encantos de Acessórios (`melhorias-encantos-extras/acessorios`)
- Estruture como `ActiveEffect` (`"type": "base"`, `"transfer": true`) preservando `name`, `img`, `description`, `system.changes`, `system.onuse` e `system.abilityUse` sem alterar valores.
- Preserve melhorias de descanso (ex.: melhorar descanso em uma categoria), bônus em perícias fornecidas por ferramentas (ex.: `+2`) e condições de uso sem inventar campos.
- Em `efeitos_sugeridos`, use `"modo": "manual"` para melhorias de categoria de descanso ou bônus dependentes da perícia da ferramenta.
- Em `descricao_visual`, escreva SEMPRE em português natural (nunca em inglês) descrevendo apenas um ícone/emblema de encanto ou acessório isolado, sem texto e sem cenário.