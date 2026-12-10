# Caso: Alquímicos — Venenos (`equipamentos-extras/itens gerais/alquimicos venenos`)
- Use `"type": "consumivel"` e `"system.tipo": "alchemy"`.
- Preserve método de exposição (inalação, contato, ingestão, ferimento), duração (`system.duracao`), alcance (`system.alcance`), efeito principal (`system.efeito`), condições aplicadas e imunidades temporárias sem alterar valores.
- Em `efeitos_sugeridos`, use `"modo": "manual"` para condições (como paralisado, lento, enjoado), durações por rodada/cena e imunidades subsequentes.
- Em `descricao_visual`, escreva SEMPRE em português natural (nunca em inglês) descrevendo apenas o frasco, esporos ou substância venenosa isolada (recipiente, névoa/líquido/pó, cores e detalhes), sem texto e sem cenário.