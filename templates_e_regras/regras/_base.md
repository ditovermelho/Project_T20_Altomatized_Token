# Regras Base (Todos os Casos — Otimizado para qwen2.5:3b)

## 1. Formato e Anti-Especulação
- Responda EXCLUSIVAMENTE com um objeto JSON válido (sem texto antes/depois e sem cercas ```json).
- NÃO retorne `descricao_html` (o HTML do texto é gerado deterministicamente em Python).
- Use SOMENTE informações presentes em `texto_limpo`. Nunca invente bônus, penalidades, custos em PM, CDs, alcances, durações ou pré-requisitos ausentes do texto.
- Preserve rigorosamente todos os números, dados (`1d6`, `2d4`), custos em PM, CDs, alcances e nomes de condições do texto original.

## 2. Resumo Mecânico (`resumo_mecanico`)
- Escreva UMA ou DUAS frases curtas em português simples (texto plano, nunca JSON, nunca chaves `{}` ou colchetes `[]`).
- Se o registro for apenas narrativo/conceitual sem modificadores numéricos, resuma a regra em 1 frase objetiva.

## 3. Efeitos Sugeridos (`efeitos_sugeridos`)
- Cada item deve ter exatamente: `{"chave": "...", "valor": "...", "modo": "add|override|manual"}`.
- Use `"modo": "add"` ou `"override"` SOMENTE para modificadores numéricos diretos e curtos (ex.: `+2`, `-1`, `+5`).
- Use `"modo": "manual"` para qualquer regra condicional, situacional, de texto longo ou escolha do jogador.
- Se não houver efeito mecânico claro (ou for `JournalEntry`), retorne `[]`.

## 4. Descrição Visual (`descricao_visual`)
- Escreva SEMPRE em português natural (8 a 20 palavras), descrevendo apenas o objeto/símbolo/criatura isolado (forma, material, cores e detalhes), sem texto e sem cenário.
- Para `JournalEntry`, retorne `""`.

## 5. Chaves Oficiais do `tormenta20` (para `efeitos_sugeridos`)
- Para `"modo": "add"` ou `"override"`, use EXATAMENTE uma das chaves reais abaixo. NUNCA invente nomes em português (como `forca`, `defesa`, `percepcao`). Se a regra não couber nestas chaves, use `"modo": "manual"`.
- **Atributos:** `system.atributos.{for|des|con|int|sab|car}.value` (ou `.bonus`)
- **Combate:** `system.attributes.defesa.{bonus|outros|pda}`, `system.attributes.{pv|pm}.{bonus|temp}`, `system.attributes.cd`, `system.attributes.carga.bonus`, `system.attributes.movement.{walk|fly|swim|climb}.base`
- **Modificadores:** `system.modificadores.ataque.{geral|cac|ad}`, `system.modificadores.dano.{geral|cac|ad|mag}`, `system.modificadores.pericias.{geral|resistencia}`, `system.modificadores.custoPM`
- **Resistências / RD:** `system.tracos.resistencias.{dano|acido|corte|eletricidade|fogo|frio|impacto|luz|perfuracao|psiquico|trevas|veneno}.value`
- **Perícias:** `system.pericias.<sigla>.bonus` (ou `.outros`), com `<sigla>` em: `acro, ades, atle, atua, cava, conh, cura, dipl, enga, fort, furt, guer, inic, inti, intu, inve, joga, ladi, luta, mist, nobr, perc, pilo, pont, refl, reli, sobr, vont`
- **Item / Melhoria / Encanto (uso direto):** `ataque`, `dano`, `cd`, `passos`, `criticoM`, `criticoX`, `execucao`, `alvo`, `area`, `resistencia`
