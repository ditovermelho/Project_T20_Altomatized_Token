# Macros do Foundry VTT (`foundry_macros/`)

Scripts JS da **Fase D** do pipeline para importação assistida no **Foundry VTT (v12 / v13 / v14 — `DialogV2`)** com sistema **Tormenta 20**.

## `importar_t20_mundo.js`

Importa um ou mais arquivos `foundrymodule/foundry_*.json` criando os documentos **diretamente no Mundo** (abas *Itens*, *Diários* e *Atores* — incluindo `npc`, `simple`, `character`, `vehicle`, `hazard` e `bases`), organizados automaticamente em **pastas hierárquicas por categoria** — **sem fazer inserções em compêndios**.

### Recursos de Auto-Configuração & Checagem no Import
- Saneia `system.tipo` e `equipamento.system.equipado` para conformidade com `tormenta20` v1.6.7.
- Auto-aplica material especial em `system.upgrades` quando citado na descrição de armas/armaduras/escudos.
- Auto-configura ActiveEffects v14 a partir de `flags.t20-automatized.efeitos_sugeridos` ou padrões mecânicos T20.
- Executa checagem pós-importação reportando resumo no chat.

### Como usar no Foundry VTT
1. No Foundry VTT (como Mestre/GM), abra a barra de macros e crie uma nova macro do tipo **Script**.
2. Cole o conteúdo de `foundry_macros/importar_t20_mundo.js` e salve.
3. Execute a macro:
   - Selecione um ou mais arquivos `foundry_*.json` da pasta `foundrymodule/`.
   - *(Opcional)* Informe uma **Pasta raiz** (ex.: `Heróis de Arton`) para agrupar todas as categorias importadas dentro dela.
   - Mantenha marcada a opção **Ignorar documentos existentes na mesma pasta** para evitar duplicatas ao reimportar.
4. Revise os itens, imagens (`.webp`) e `flags.t20-automatized.efeitos_sugeridos` no Mundo; só depois exporte manualmente para os compêndios do módulo `t20-extras`.

### Resolução automática de pastas
A macro define o caminho da pasta nesta ordem de prioridade:
1. `flags["t20-automatized"].pasta_mundo` (suporta hierarquia com `/`, ex.: `Poderes / Tipos de Objetivos`).
2. `flags["t20-automatized"].pack_sugerido` (fallback para JSONs antigos sem `pasta_mundo`).
3. Nome do arquivo `.json` (removendo o prefixo `foundry_`).

---

## `atualizar_caminhos_webp.js`

Macro utilitária (GM) para migração pontual de caminhos de imagem `.png` / `.jpg` / `.jpeg` → `.webp` nos documentos do **Mundo** (Atores, Itens, Cenas e Tokens) e nos compêndios desbloqueados do módulo `t20-extras`, verificando previamente se o arquivo `.webp` de destino existe antes de atualizar o caminho.

> **Uso controlado:** Execute apenas quando houver migração explícita de ativos para `.webp` (conferida antes por `node .\qa_assets\rechecagem_imagens.mjs --world teste`).
