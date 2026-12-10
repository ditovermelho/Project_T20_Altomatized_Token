# Caso: Armas Não Mágicas (`equipamentos-extras`)
- Use `"type": "arma"`, `"system.equipado2.type": "hand"` e `"system.upgrades.itemType": ["weapon"]`.
- Defina `system.proficiencia` (`"simples"`, `"marcial"`, `"exotica"`, `"fogo"`, `"natural"`), `system.proposito` (`"corpo-a-corpo"` ou `"disparo"`), `system.empunhadura` (`"leve"`, `"uma"`, `"duas"`), `system.criticoM`, `system.criticoX` e `system.rolls` conforme a arma descrita.
- Preserve propriedades como desbalanceada, ação de recarga, dano não letal ou penalidades ao sofrer dano no `resumo_mecanico` e em `efeitos_sugeridos` com `"modo": "manual"`.
- Em `descricao_visual`, escreva SEMPRE em português natural (nunca em inglês) descrevendo apenas a arma isolada (formato, material, cor e detalhes), sem texto e sem cenário.