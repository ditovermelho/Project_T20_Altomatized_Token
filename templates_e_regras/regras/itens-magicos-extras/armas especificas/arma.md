# Caso: Armas Específicas e Variações (`arma.md`)
- Use `"type": "arma"`, `"system.equipado2.type": "hand"` e `"system.upgrades.itemType": ["weapon"]`.
- Ajuste as variedades de arma conforme o texto e o template de referência:
  - `system.proficiencia`: `"simples"`, `"marcial"`, `"exotica"`, `"fogo"` ou `"natural"`.
  - `system.proposito`: `"corpo-a-corpo"` ou `"disparo"`.
  - `system.empunhadura`: `"leve"`, `"uma"` ou `"duas"`.
  - `system.criticoM`, `system.criticoX` e `system.rolls` (dados de dano e tipo de dano, como `corte`, `perfuracao`, `impacto` ou `dano`).
- Preserve fielmente propriedades especiais, custos em PM, condições (como dano não letal, desbalanceada ou efeitos ao acertar) sem alterar números.
- Em `efeitos_sugeridos`, use `"modo": "manual"` para efeitos disparados no acerto, gastos de PM, condições aplicadas ou regras situacionais.
- Em `descricao_visual`, escreva SEMPRE em português natural (nunca em inglês) descrevendo apenas a arma isolada (lâmina/cano/haste, guarda/empunhadura, material, cor e detalhes), sem texto e sem cenário.