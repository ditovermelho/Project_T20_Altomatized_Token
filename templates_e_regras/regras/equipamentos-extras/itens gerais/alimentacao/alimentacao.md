# Caso: Alimentação (`equipamentos-extras/itens gerais/alimentacao`)
- Use `"type": "consumivel"` e `"system.tipo": "food"`.
- Preserve duração (`system.duracao`), testes de resistência (`system.resistencia`), bônus em perícias/atributos e efeitos de múltiplas doses ou intoxicação (como ficar enjoado ou perder bônus de alimentação) sem alterar números.
- Em `efeitos_sugeridos`, use `"modo": "manual"` para regras de acúmulo de doses, testes repetidos ou perda de bônus; use `"add"` apenas quando houver bônus direto simples sem condição complexa.
- Em `descricao_visual`, escreva SEMPRE em português natural (nunca em inglês) descrevendo apenas o alimento ou bebida isolado (garrafa, caneca, prato, cor, textura e detalhes), sem texto e sem cenário.