# Extração de Dados (`Data_Extract/`)

Esta pasta é responsável pela **Fase A (CPU)** do pipeline do projeto **T20-Extras Automatized Token**, convertendo os PDFs de regras de **Tormenta 20** em blocos de texto limpos, estruturados e isolados por entrada antes do processamento pelos modelos locais no **Acer Nitro**.

## Objetivo
Extrair o conteúdo bruto dos PDFs sem consumir VRAM da GPU, separando corretamente colunas, capítulos e itens individuais (poderes, magias, equipamentos, habilidades de classe/raça e regras) e removendo ruídos de diagramação para alimentar a etapa de geração de JSON do **Foundry VTT**.

## Estrutura Esperada
* `data/`: Diretório local para armazenar os arquivos PDF de origem (ex.: `jamboeditora-t20-jogo-do.pdf`), mantidos fora do versionamento público do Git.
* `extract.ipynb`: Notebook de exploração e prototipagem usado para mapear sumários, testar cortes de página e calibrar regras de limpeza.
* `pdf_extractor.py` *(etapa seguinte)*: Script principal em Python (`PyMuPDF` / `fitz`) que executa a extração automatizada em lote e grava os registros limpos.
* `saida/` *(etapa seguinte)*: Arquivos intermediários gerados em formato `.jsonl` (uma entrada por linha contendo título, categoria, texto limpo, página e fonte).

## Regras de Extração e Limpeza
* **Execução 100% em CPU:** Utiliza `PyMuPDF` (`fitz`) para leitura de blocos e ordenação vertical por coluna, preservando a VRAM da RTX 3050 para a etapa seguinte.
* **Isolamento de Entradas:** Cada item, poder, magia ou habilidade deve ser cortado no início do título seguinte, evitando vazamento de texto entre seções adjacentes.
* **Remoção de Ruído:** Filtrar cabeçalhos e rodapés de página, numeração de capítulo, títulos de tabelas soltos e hifenizações/quebras de linha antes de exportar o bloco.
* **Padronização de Fonte:** Registrar o livro e a página de origem em cada registro extraído para preenchimento automático do campo de fonte no Foundry VTT.

## Como Executar
Com o ambiente virtual (`venv`) ativado na raiz do repositório:

```powershell
pip install PyMuPDF
python .\Data_Extract\pdf_extractor.py

## Comandos de inicio de projeto 
caso estejá usando na maquina local:

1. Criando maquina virtual:
```javascript
python -m venv venv
```

2. Ativar a venv:
```javascript
./venv/Scripts/Activate.ps1
```

3. Atualização do pip da venv:
```javascript
python -m pip install --upgrade pip
```

4. Selecione a venv como Kernel do notebook, só usar o notebook.