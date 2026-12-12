# Caso: Novos Artefatos (`itens-magicos-extras/novos artefatos`)
- Use `"type": "equipamento"` e defina `system.tipo` e `system.equipado2.type` de acordo com a forma do artefato (`"acessorio"` / `"body"` quando não for arma ou escudo empunhado).
- Preserve fielmente bônus de PM, aumentos de CD, habilidades especiais, testes de resistência e efeitos colaterais/maldições/sentience sem alterar números.
- Em `resumo_mecanico`, escreva SEMPRE em português natural (texto corrido ou lista em HTML/texto simples), NUNCA uma string JSON serializada.
- Em `efeitos_sugeridos`, use `"modo": "manual"` para testes recorrentes, progressão de CD, efeitos colaterais, habilidades especiais ou regras narrativas complexas, mantendo valores e nomes de efeitos fiéis ao texto (sem inventar números ou alterar sinais).
- Em `descricao_visual`, escreva SEMPRE em português natural (nunca em inglês) descrevendo apenas o artefato isolado, forma, materiais e aura/detalhes visuais, sem texto e sem cenário.