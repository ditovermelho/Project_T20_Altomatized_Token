# Caso: Escudos Não Mágicos (`equipamentos-extras`)
- Use `"type": "equipamento"`, `"system.tipo": "escudo"`, `"system.equipado2.type": "hand"` e `"system.upgrades.itemType": ["shield"]`.
- Preserve `system.armadura` (`maxAtr`, `penalidade`, `value`), `system.espacos` e `system.preco` conforme o texto/template.
- Registre regras situacionais (como bônus na Defesa contra ataques à distância, restrição de uso da mão ou impossibilidade de usar como arma) no `resumo_mecanico` e em `efeitos_sugeridos` com `"modo": "manual"`.
- Em `descricao_visual`, escreva SEMPRE em português natural (nunca em inglês) descrevendo apenas o escudo isolado (formato, material, cores e detalhes), sem texto e sem cenário.