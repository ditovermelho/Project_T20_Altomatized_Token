# Caso: Escudos Específicos e Variações (`escudo.md`)
- Use `"type": "equipamento"`, `"system.tipo": "escudo"`, `"system.equipado2.type": "hand"` e `"system.upgrades.itemType": ["shield"]`.
- Respeite as variações de escudo (leve, pesado, de couro, de madeira/metal ou mágico), mantendo `system.armadura` (`maxAtr`, `penalidade`, `value`), `system.espacos` e `system.preco` fiéis ao texto/template.
- Preserve bônus situacionais (ex.: bônus extra na Defesa contra ataques à distância), limitações de uso da mão ou uso improvisado como arma, e resistências/magias associadas sem alterar números.
- Em `efeitos_sugeridos`, use `"modo": "manual"` para bônus condicionais, uso improvisado/empunhadura, ativação de magias ou alterações de execução/área.
- Em `descricao_visual`, escreva SEMPRE em português natural (nunca em inglês) descrevendo apenas o escudo isolado (formato, material, cores, inscrições ou detalhes), sem texto e sem cenário.