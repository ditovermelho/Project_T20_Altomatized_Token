# Memória Técnica Foundry VTT v14 + `tormenta20` (`t20-foundry-rules-architect`)

> **Protocolo de Consulta Rápida:** Consulte **primeiro** esta memória, `agentes/memoria_foundry_t20.json`, `parasita_aleatorio/data/chaves_efeitos_t20.json` e `templates_e_regras/resumo_templates.json`. Só inspecione a instalação local do Foundry em última instância.

## 1. Ambiente Alvo
- **Foundry VTT:** `v14` (`ApplicationV2`, `HandlebarsApplicationMixin`, `DialogV2`, `getHeaderControls*`)
- **Sistema:** `tormenta20` `v1.6.7` (15 compêndios oficiais)
- **Módulo:** `t20-extras` `v1.0.0` (13 compêndios extras) + assistente **ParasitaAleatório** (`parasita_aleatorio/`)

## 2. Tipos de Documentos Oficiais (`tormenta20`)
- **Actor:** `character`, `npc`, `simple`, `bases`, `hazard`
- **Item:** `arma`, `equipamento`, `classe`, `comodo`, `consumivel`, `magia`, `mobilia`, `poder`, `race`, `tesouro`

## 3. Schema Foundry VTT v14 — Active Effects, Ameaças/Tesouros, Tokens e Cenas
- **ActiveEffect (v14):** `type: "base"`, mudanças em `system.changes[]` com `{ key, value, type: "add"|"override"|"custom", phase: "initial", priority }`. Efeito de uso em `system.onuse: true` + `system.abilityUse: { description, automatic, aumenta, custo, names, types: ["self"] }`.
- **Ameaças (`npc`) & Tesouros:**
  - ND da criatura: `actor.system.attributes.nd` (`"1/4"`, `"1/2"`, `"1"`..`"20"`)
  - Tipo de tesouro: `actor.system.detalhes.tesouro` (`"Nenhum"`, `"Metade"`, `"Padrão"`, `"Dobro"`, etc.)
  - Moedas no Ator: `actor.system.dinheiro` (`{ tc, tp, to, tl }` — onde `tp` = T$ Tibares de Prata e `tl` = Platina)
  - Item de riqueza/loot: `Item` com `type: "tesouro"` (`system.preco`, `system.espacos`, `system.qtd`, `system.description.value`)
  - Compêndio nativo de tabelas: `tormenta20.tabelas-de-tesouro` (`RollTable`)
- **Tokens (v14):** `prototypeToken.movementAction = "walk"`, `prototypeToken.sight` (`enabled`, `range`, `visionMode`), sincronização dinâmica com `actor.name`, `actor.img`, `system.tracos.tamanho` e sentidos.
- **Cenas (v14):** `grid.distance = 1.5`, `grid.units = "m"`, iluminação em `environment.darknessLevel`.

## 4. Game Settings Nativas Sincronizáveis (`tormenta20`)
- `openRaces` (Raças Abertas), `lightFinesseWeapons` (Armas Leves e Ágeis), `progressiveDefense` (Defesa Épica), `lancinatingVersion` (Lancinante Revisado), `carryWeight`, `currencyWeight`, `equipmentSlots`, `automaticManaSpend`, `showFoeDc`.

## 5. Compêndios Disponíveis (Leitura Apenas — Nunca Escrever em Compêndios!)
- **Sistema (`tormenta20.*`):** `racas`, `classes`, `poderes`, `equipamentos`, `equipamentos-magicos`, `magias`, `habilidades-de-criaturas`, `pocoes`, `parceiros`, `ameacas`, `convocacoes`, `basico`, `tabelas-de-tesouro`, `macros`, `efeitos`.
- **Módulo (`t20-extras.*`):** `classe-extras`, `magias-extras`, `poderes-extras`, `raca-extras`, `regras-efeitos-extras`, `equipamentos-extras`, `convocacoes-extras`, `itens-magicos-extras`, `parceiros-extras`, `melhorias-encantos-extras`, `songs-extras`, `macros-extras`, `ameacas-extras`.

## 6. Referências de Chaves & Templates no Repositório
- **Chaves oficiais mapeadas:** `parasita_aleatorio/data/chaves_efeitos_t20.json` (0 chaves + 72 Melhorias/Materiais + 92 Encantos)
- **Templates inspecionados:** `templates_e_regras/resumo_templates.json` (207 arquivos)
- **Base para `qwen2.5:3b`:** `templates_e_regras/regras/_base.md`
- **Documentação in-game:** `templates_e_regras/templates/regras-efeitos-extras/fvtt-JournalEntry-sobre-o-sistema-no-foundry-E7v45YlQYn6BAxvI.json`
