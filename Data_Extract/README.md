# Extração de Dados (`Data_Extract/`)

Esta pasta é responsável pela **Fase A (CPU)** do pipeline do projeto de extração automatizada de dados de **Tormenta 20**, convertendo os PDFs de regras em registos `.jsonl` limpos, estruturados e isolados por entrada antes do processamento pelos modelos locais na GPU.

## Objetivo
Extrair o conteúdo dos PDFs sem consumir VRAM da GPU, separando corretamente colunas, capítulos, quadros de destaque, tabelas e itens individuais (poderes, magias, equipamentos, maldições, artefactos, habilidades e regras) e removendo ruídos de diagramação para alimentar a etapa de geração estruturada para o **Foundry VTT**.

## Estrutura do Módulo
* `data/`: Diretório local para armazenar os ficheiros PDF de origem (mantidos fora do versionamento público do Git).
* `pdf_extractor.py`: Ponto de entrada da CLI (`argparse`), responsável por resolver o caminho de saída, orquestrar a extração/fatiamento e gravar o ficheiro `.jsonl`.
* `text_cleaning.py`: Funções de normalização Unicode, remoção de hifenização e quebras de linha, filtragem de ruído/linhas de tabela e validação de títulos/secções.
* `table_parser.py`: Extração e higienização de tabelas via `PyMuPDF` (`page.find_tables()`), gerando estrutura em dicionário (`cabecalhos` e `linhas`) e marcação `<table>` em HTML escapado.
* `slicing.py`: Leitura de páginas e blocos em `PyMuPDF`, deteção de quadros de destaque, localização de marcadores, fatiamento por `--primeiro` / `--ultimo` / `--titulos` / `--modo-titulos` e associação de tabelas aos registos.
* `../database/`: Diretório na raiz do projeto onde os ficheiros intermediários `.jsonl` são gravados (`extraido.jsonl` por padrão ou `extraido_<categoria>.jsonl` quando `--categoria` é informada).

## Regras de Extração e Limpeza
* **Execução em CPU:** Utiliza `PyMuPDF` (`fitz`) para leitura de blocos, ordenação por coluna/posição vertical e análise de tabelas, preservando a VRAM da GPU para a etapa seguinte.
* **Isolamento de Entradas:** Suporta fatiamento por títulos terminados em ponto, por títulos/subtítulos (`--modo-titulos`), por intervalo (`--primeiro` e `--ultimo`) ou por lista explícita (`--titulos`), reduzindo o vazamento de texto entre secções adjacentes.
* **Remoção de Ruído e Tabelas Estruturadas:** Filtra cabeçalhos e rodapés, numeração de página isolada e hifenizações. Quando `--manter-tabelas` está ativo, extrai as tabelas em formato estruturado (`cabecalhos`, `linhas` e `html`) e evita duplicar o conteúdo da tabela no texto corrido.
* **Padronização de Fonte e Offset:** Aceita o intervalo conforme a numeração do leitor (`--inicio` e `--fim`) com deslocamento opcional (`--offset`), gravando a página de referência e `source_sugerido` para o Foundry VTT.

## Parâmetros da CLI

| Parâmetro | Tipo | Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `--inicio` | `int` | Obrigatório | Página inicial conforme a numeração do leitor |
| `--fim` | `int` | Obrigatório | Página final conforme a numeração do leitor |
| `--offset` | `int` | `0` | Deslocamento aplicado na leitura física do PDF (subtraído na página de referência) |
| `--categoria` | `str` | `""` | Categoria gravada no registo e usada no sufixo de `extraido_<categoria>.jsonl` |
| `--livro` | `str` | `"Herois de Arton"` | Rótulo de origem usado em `source_sugerido` (ex.: `Herois de Arton, p269`) |
| `--primeiro` | `str` | `None` | Título inicial a partir do qual o fatiamento começa |
| `--ultimo` | `str` | `None` | Título final até onde o fatiamento é recortado |
| `--titulos` | `str` (`nargs="*"`) | `[]` | Lista opcional de títulos específicos a extrair |
| `--manter-tabelas` | `flag` | `False` | Extrai tabelas estruturadas (dicionário e HTML) e mantém linhas de tabela |
| `--modo-titulos` | `flag` | `False` | Trata títulos/subtítulos como entradas, agrupando o texto até o marcador seguinte |
| `--pdf` | `Path` | `Data_Extract/data/T20-Herois-de-Arton-v1-1.pdf` | Caminho alternativo para o PDF de origem |
| `--out` | `Path` | `database/extraido[_<categoria>].jsonl` | Caminho explícito de saída `.jsonl` |

## Configuração Inicial do Ambiente (`venv`)

1. Criar o ambiente virtual na raiz do repositório:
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
pip install PyMuPDF
```
4. Como Executar exmplos
```javascript
python .\Data_Extract\pdf_extractor.py --inicio  --fim  --categoria ""
```

Extração com deslocamento (--offset) e recorte por título (--primeiro / --ultimo)
```javascript
python .\Data_Extract\pdf_extractor.py --inicio  --fim  --offset 2 --categoria "" --primeiro "" --ultimo ""
```

Extração direta por intervalo e categoria
```javascript
python .\Data_Extract\pdf_extractor.py --inicio 271 --fim 272 --offset 2 --categoria "Maldições de Armas" --primeiro "Acalentadora" --ultimo "Vaidosa"
```

Extração de regras e tabelas estruturadas de Itens Inteligentes:
```javascript
python .\Data_Extract\pdf_extractor.py --inicio 269  --fim 269  --offset 2 --categoria "Itens-Inteligentes" --titulos "Itens Inteligentes" "Criando um Item Mágico Inteligente" "Ego"
```

Extração focada nas tabelas de Itens Inteligentes:
```javascript 
python .\Data_Extract\pdf_extractor.py --inicio 270 --fim 270 --offset 2 --categoria "Itens Inteligentes Tabelas" --manter-tabelas --titulos "Tabela 3-13: Capacidades de Itens Mágicos Inteligentes" "Tabela 3-14: Poderes de Itens Mágicos Inteligentes" "Tabela 3-15: Ego"
```

Extração de Artefatos por intervalo de títulos:
```javascript
python .\Data_Extract\pdf_extractor.py --inicio 274 --fim 277 --offset 2 --categoria "Artefatos" --modo-titulos --primeiro "A Armadura de Crânio Negro" --ultimo "Wakizashi da Morte"
```
