# Macros do Foundry VTT (`foundry_macros/`)

Scripts JS da **Fase D** do pipeline para importação assistida no **Foundry VTT (v12 / v13 / v14 — `DialogV2`)** com sistema **Tormenta 20**.

## `importar_t20_mundo.js`

Importa um ou mais arquivos `foundrymodule/foundry_*.json` criando os documentos **diretamente no Mundo** (abas *Itens*, *Diários* e *Atores*), organizados automaticamente em **pastas hierárquicas por categoria** — **sem fazer inserções em compêndios**.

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
