# Caso: Armaduras Não Mágicas (`equipamentos-extras`)
- Use `"type": "equipamento"`, `"system.equipado2.type": "body"` e `"system.upgrades.itemType": ["armor"]`.
- Preencha `system.tipo` com `"leve"` ou `"pesada"` e preserve `system.armadura` (`maxAtr`, `penalidade`, `value`), `system.espacos` e `system.preco` sem alterar números.
- Se a descrição indicar que a armadura não reduz o deslocamento ou concede bônus em perícia/CD, registre no `resumo_mecanico` e em `efeitos_sugeridos` com `"modo": "manual"` (ou `"add"` quando houver bônus numérico direto).
- Em `descricao_visual`, escreva SEMPRE em português natural (nunca em inglês) descrevendo apenas a armadura isolada (material, formato, cores e detalhes), sem texto e sem cenário.