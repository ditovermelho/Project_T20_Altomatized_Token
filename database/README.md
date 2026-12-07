# Banco de Dados e Controle de Lote (`database/`)

Esta pasta armazena os dados intermediários extraídos dos PDFs de **Tormenta 20**, o controle de progresso e retomada dos lotes processados no **Acer Nitro**, os itens encaminhados para revisão e os arquivos JSON validados prontos para compilação no módulo **`t20-extras`** do **Foundry VTT**[cite: 2, 3, 4].

## Objetivo
Separar claramente o que é entrada bruta/intermediária, o que falhou ou exige conferência manual e o que já está aprovado para empacotamento nos compêndios (`packs/`) do sistema `tormenta20`, permitindo retomar execuções sem retrabalho na GPU[cite: 2, 4].

## Estrutura Esperada
* `extraido.jsonl` *(etapa seguinte)*: Saída estruturada gerada pela etapa de extração em CPU (`Data_Extract/`), com uma entrada isolada por linha (nome, categoria, texto limpo, página e fonte)[cite: 2, 3].
* `status.json` *(etapa seguinte)*: Registro de estado do pipeline em lote (itens concluídos, pendentes, falhas de validação e último ponto processado) para retomada segura.
* `quarentena/` *(etapa seguinte)*: JSONs com erro de schema, dúvida em `Active Effects` ou necessidade de revisão humana antes de irem para o build.
* `build_ready/` *(etapa seguinte)*: Arquivos JSON validados e prontos para compilação nos bancos LevelDB do módulo em `foundry_module/`[cite: 2, 4].

## Fluxo no Pipeline
1. **Entrada (`extraido.jsonl`):** Recebe os blocos limpos extraídos do PDF sem uso de GPU.
2. **Processamento e Estado (`status.json`):** O script de geração em lote percorre as entradas de forma sequencial, atualizando o status de cada item.
3. **Triagem (`quarentena/` vs. `build_ready/`):** Itens que passam na validação técnica (JSON válido, campos obrigatórios e `img` existente) seguem para `build_ready/`; casos inconsistentes vão para `quarentena/` para ajuste.
4. **Empacotamento:** Os arquivos de `build_ready/` alimentam a compilação dos compêndios (`classe-extras`, `magias-extras`, `poderes-extras`, `raca-extras`, `equipamentos-extras`, `itens-magicos-extras`, `parceiros-extras`, etc.) no módulo[cite: 4].

## Boas Práticas
* Não misturar rascunhos ou arquivos não validados dentro da pasta final de compilação do módulo[cite: 2, 4].
* Manter o `status.json` atualizado para evitar reprocessamento desnecessário na RTX 3050 (4 GB VRAM).
* Conferir sempre o caminho relativo de `img` antes de considerar um item pronto para o Foundry VTT.