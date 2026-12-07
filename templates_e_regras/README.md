# Templates e Regras (`templates_e_regras/`)

Esta pasta concentra os arquivos de referência exportados manualmente do **Foundry VTT (sistema Tormenta 20)** para o módulo **`t20-extras`**, além dos scripts de inspeção, mapeamentos de regras e prompts utilizados pelos modelos locais na geração estruturada de conteúdo.

## Objetivo
Garantir que os itens e efeitos gerados automaticamente respeitem a estrutura real de dados do sistema `tormenta20`, o padrão visual dos ícones `.webp` e as convenções do módulo `t20-extras` sem depender de adivinhação por parte dos modelos locais.

## Estrutura Esperada
* `fvtt-Item-*.json`: Exemplos reais de itens configurados manualmente e exportados do Foundry VTT, usados como gabarito de campos (`system`, `img`, fonte e `effects`).
* `inspecionar_templates.py`: Script Python que varre os JSONs exportados e consolida tipos de item, caminhos de imagem, campos preenchidos e *keys* de `Active Effects`.
* `resumo_templates.json`: Saída gerada pelo `inspecionar_templates.py` contendo o inventário estruturado dos templates e as ocorrências reais de modificadores do T20.
* `schemas/` *(etapa seguinte)*: Modelos JSON limpos por tipo de documento/item (`poder`, `magia`, `equipamento`, `item-magico`, etc.) para validação e *Structured Outputs*.
* `prompts/` *(etapa seguinte)*: Prompts curtos divididos por estágio (estruturação base do item, geração de `Active Effects` e descrição/vínculo de ícone `.webp`), calibrados para contexto enxuto (`num_ctx: 4096`).

## Fluxo de Uso
1. **Exportar referências do Foundry VTT:** Sempre que adicionar um novo padrão mecânico ou tipo de documento ao módulo `t20-extras`, exporte um exemplo configurado manualmente (`Export Data`) para esta pasta.
2. **Atualizar o mapeamento:** Execute o script de inspeção com o ambiente virtual (`venv`) ativo na raiz do projeto:
   ```powershell
   python .\templates_e_regras\inspecionar_templates.py