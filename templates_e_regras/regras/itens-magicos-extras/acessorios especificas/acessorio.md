# Caso: Acessórios Específicos / Itens Mágicos (`equipamento` + `tipo: "acessorio"`)
- Use `"type": "equipamento"` e `"system.tipo": "acessorio"` para acessórios específicos, anéis, amuletos, colares, cintos, botas, coroas, máscaras, monóculos, óculos e ferramentas mágicas.
- Se for elixir ou item consumível de uso único, avalie usar `"type": "consumivel"` quando o template correspondente estiver disponível.
- Mantenha `"effects": []` vazio e não copie efeitos de outros itens de exemplo.
- Se o item mencionar uso improvisado como arma ou escudo na lore, priorize sua função principal como acessório/item mágico no `resumo_mecanico` e `efeitos_sugeridos`.