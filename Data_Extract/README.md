# Extração de Dados (`Data_Extract/`)

Esta pasta é responsável pela **Fase A (CPU)** do pipeline de extração automatizada de dados de **Tormenta 20**, convertendo PDFs de regras em registros `.jsonl` limpos e isolados por entrada antes da estruturação pela LLM na GPU (`LLM_Structurer/`).

## Arquitetura em Três Etapas

O fluxo foi dividido em etapas independentes para mapear livros com precisão e evitar reabrir o PDF a cada ajuste de segmentação:

0. **Etapa 0 — Navegação, TOC e Registro no Manifesto (`navegador_pdf.py` → `pipeline_manifest.json`):**
   - Lista PDFs em `Data_Extract/data/`, extrai o sumário (TOC), calcula o `offset` automático entre página do leitor e página física, estima statblocks por seção, cruza (somente-leitura) com `t20-extras/packs/*` para deduplicação e registra lotes balanceados em `pipeline_manifest.json`.

1. **Etapa 1 — Extração Bruta (`extrator_bruto.py` → `database/bruto/`):**
   - Lê as páginas do PDF em CPU com `PyMuPDF` (`fitz`).
   - Preserva a ordem natural das colunas, separa sub-blocos por salto de tamanho de fonte (evitando fundir títulos ao parágrafo anterior), isola quadros de destaque (`destaques`) e extrai tabelas estruturadas (`tabelas`) sem poluir o texto corrido.
   - Gera `database/bruto/bruto_<categoria>.jsonl` (um registro por página).

2. **Etapa 2 — Segmentação e Agrupamento (`segmentador.py` → `database/extraido/`):**
   - Opera **somente** sobre o arquivo `.jsonl` bruto (sem reabrir o PDF).
   - Corrige letras capitulares isoladas, reconstrói parágrafos partidos por quebra de página/coluna e aplica uma estratégia genérica de segmentação (`--modo`):
     - `itens`: entradas iniciadas por título seguido de ponto (ex.: poderes, maldições, acessórios).
     - `titulos`: entradas demarcadas por títulos/subtítulos isolados (ex.: artefatos, seções).
     - `blocos`: títulos curtos agrupados com descrição e sub-rótulos (`Benefício.`, `Penalidade.`, `Conclusão.`, `Itens.`, `Efeito.`, `Pré-requisito.`, etc.), cobrindo estruturas como *Tipos de Objetivos*, *Papéis no grupo* e *Origens Regionais*.
   - Com `--separar-regras` no modo `blocos`, separa a introdução/regras gerais e os quadros de destaque em `database/extraido_<slug>_regras.jsonl`.
   - Suporta filtros por intervalo (`--primeiro` / `--ultimo`) ou lista explícita (`--titulos`) e anexa automaticamente as `tabelas` estruturadas do bruto por página.

---

## Estrutura do Módulo

| Arquivo / Pasta | Papel | Status |
| :--- | :--- | :--- |
| `navegador_pdf.py` | Navegador local de PDFs (versão CLI sem LLM do `pdf-navigator`): lista PDFs, extrai TOC/offset automático, estima statblocks, cruza com `t20-extras/packs/*` e registra lotes balanceados em `pipeline_manifest.json`. | Ativo |
| `extrator_bruto.py` | CLI da **Etapa 1**: extrai páginas, destaques e tabelas do PDF para `database/bruto/` (`--engine pymupdf\|docling`) com auditoria QA automática pós-extração. | Ativo |
| `docling_extractor.py` | Motor opcional de alta precisão baseado em **IBM Docling + TableFormer** (`--engine docling`, 100% offline em CPU), recortando apenas o intervalo solicitado. | Ativo |
| `segmentador.py` | CLI da **Etapa 2**: segmenta o `.jsonl` bruto em `itens`, `titulos`, `blocos` (+ regras), `ameacas` (`segmentador_ameacas.py`), `parceiros` (`segmentador_parceiros.py`) ou `deuses_menores` (`segmentador_deuses_menores.py`). | Ativo |
| `segmentador_ameacas.py` | Módulo isolado de segmentação de fichas de Ameaças T20 (statblocks, destaques de chefes, tesouros multi-linha, 2 colunas e limpeza de glifos `e`). | Ativo |
| `segmentador_parceiros.py` | Módulo isolado de segmentação de Parceiros & Familiares T20 (`modo: "parceiros"`), descartando statblocks de criaturas e preservando 100% do texto verbatim (`Iniciante`, `Veterano`, `Mestre`, `Familiar`). | Ativo |
| `segmentador_deuses_menores.py` | Módulo isolado de segmentação do *Guia de Deuses Menores* (`modo: "deuses_menores"`): separa perfis de Deuses Menores (Journal) e Poderes Concedidos, vinculando cada poder ao `Símbolo Sagrado.` oficial da divindade (`icone_sugerido`, `icone_nome_fila`, `descricao_visual_sugerida`). | Ativo |
| `slicing.py` | Núcleo de leitura em `PyMuPDF` (sub-blocos por estilo, colunas, destaques, preservação de sobrescritos via `converter_sobrescritos_linha()`) e utilitários de marcadores/mesclagem. | Ativo |
| `text_cleaning.py` | Normalização Unicode **`NFC`** (preservando sobrescritos `¹ ² ³ º ª °`), preservação de hifenização PT-BR (prefixos/compostos/pronomes), limpeza de ruído, regexes de entrada e sanitização de slugs. | Ativo |
| `table_parser.py` | Extração e higienização de tabelas (`cabecalhos`, `linhas`, `titulo`, `html`) com captura da última linha branca de zebra-striping (`_capturar_ultima_linha_zebrada`), vínculo automático do título `Tabela X-Y:` e auditoria QA (`auditar_qualidade_extracao`). | Ativo |
| `extrator_imagens.py` | Extração de ilustrações diretamente de PDFs (unindo páginas duplas e filtrando imagens em branco/repetidas) para `assets/img/t20/<Livro>/`. | Ativo |
| `data/` | PDFs locais de origem (fora do versionamento público do Git). | Ativo (local) |

---

## Parâmetros da CLI

### Etapa 0 — `navegador_pdf.py`

| Parâmetro | Tipo | Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `--listar-pdfs` | `flag` | `False` | Lista todos os PDFs disponíveis em `Data_Extract/data/` com total de páginas |
| `--pdf` | `str` | `None` | Nome parcial ou caminho do PDF a inspecionar (ex.: `"Bestiario"`, `"Atlas"`) |
| `--checar-pack` | `str` | `"todos"` | Cruza os títulos encontrados contra `t20-extras/packs/<pack>` ou `"todos"` (padrão: todos os 8 packs relevantes, somente-leitura) |
| `--max-por-lote` | `int` | `65` | Limite sugerido de entradas/statblocks por lote balanceado |
| `--max-nivel` | `int` | `2` | Profundidade máxima de títulos do TOC a exibir/considerar |
| `--prefixo` | `str` | `None` | Prefixo customizado para IDs das seções ao registrar no manifesto |
| `--livro` | `str` | `None` | Sobrescreve o rótulo de livro gravado no manifesto |
| `--pack` | `str` | `None` | Define o pack alvo ao registrar lotes no manifesto |
| `--registrar-manifesto` | `flag` | `False` | Registra os lotes sugeridos diretamente em `pipeline_manifest.json` sem duplicar IDs |

### Etapa 1 — `extrator_bruto.py`

| Parâmetro | Tipo | Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `--secao` | `str` | `None` | ID de seção em `pipeline_manifest.json` (carrega parâmetros e atualiza `status.extracao`) |
| `--manifesto` | `Path` | `pipeline_manifest.json` | Caminho alternativo para o manifesto central |
| `--inicio` | `int` | Condicional* | Página inicial conforme a numeração do leitor (*obrigatório sem `--secao`) |
| `--fim` | `int` | Condicional* | Página final conforme a numeração do leitor (*obrigatório sem `--secao`) |
| `--offset` | `int` | `0` | Deslocamento entre a numeração do leitor e a página física do PDF |
| `--categoria` | `str` | `""` | Categoria gravada nos registros e usada em `bruto_<categoria>.jsonl` |
| `--livro` | `str` | `"Herois de Arton"` | Rótulo de origem usado em `source_sugerido` |
| `--ignorar-tabelas` | `flag` | `False` | Desativa a extração estruturada de tabelas (por padrão, tabelas são extraídas) |
| `--engine` | `pymupdf` \| `docling` | `"pymupdf"` | Motor de extração: `pymupdf` (padrão rápido) ou `docling` (IBM TableFormer offline de alta precisão para tabelas densas) |
| `--pdf` | `Path` | `data_extract/data/T20-Herois-de-Arton-v1-1.pdf` | Caminho alternativo para o PDF de origem |
| `--out` | `Path` | `database/bruto/bruto_<categoria>.jsonl` | Caminho explícito de saída do bruto |

### Etapa 2 — `segmentador.py`

| Parâmetro | Tipo | Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `--secao` | `str` | `None` | ID de seção em `pipeline_manifest.json` (carrega parâmetros e atualiza `status.segmentacao`) |
| `--manifesto` | `Path` | `pipeline_manifest.json` | Caminho alternativo para o manifesto central |
| `--bruto` | `Path` | Condicional* | Caminho para o arquivo `.jsonl` em `database/bruto/` (*obrigatório sem `--secao`) |
| `--modo` | `itens` \| `titulos` \| `blocos` \| `ameacas` \| `parceiros` \| `deuses_menores` | Condicional* | Estratégia genérica de segmentação aplicada ao bruto (`ameacas` isola statblocks NPC T20 limpando glifos `e`; `parceiros` isola blocos de Parceiros e Familiares; `deuses_menores` separa perfis de Deuses Menores e Poderes Concedidos com metadados do `Símbolo Sagrado`) (*obrigatório sem `--secao`) |
| `--separar-regras` | `flag` | `False` | No modo `blocos`, separa introdução/regras iniciais e quadros de destaque em `*_regras.jsonl` |
| `--inicio-itens` | `str` | `None` | No modo `blocos` com `--separar-regras`, marca o primeiro título de item estruturado (tudo antes vai para regras) |
| `--primeiro` | `str` | `None` | Primeiro título do intervalo a manter na saída |
| `--ultimo` | `str` | `None` | Último título do intervalo a manter na saída |
| `--titulos` | `str` (`nargs="*"`) | `[]` | Lista opcional de títulos específicos a extrair do bruto |
| `--saida-regras` | `Path` | `database/extraido_<slug>_regras.jsonl` | Caminho explícito opcional do `.jsonl` de regras |
| `--categoria` | `str` | Categoria do bruto | Sobrescreve a categoria nos itens de saída (regras preservam a categoria do bruto) |
| `--livro` | `str` | `"Herois de Arton"` | Nome do livro para `source_sugerido` |
| `--out` | `Path` | `database/extraido/extraido_<slug>.jsonl` | Caminho explícito opcional do `.jsonl` segmentado |

### Extração de Imagens — `extrator_imagens.py`

| Parâmetro | Tipo | Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `--pdf` | `Path` | Auto por `--livro` | Caminho explícito do PDF de origem |
| `--livro` | `str` | `None` | Nome do livro (resolve o PDF em `Data_Extract/data/` e define pasta de saída) |
| `--out-dir` | `Path` | `assets/img/t20/<Livro>` | Diretório de saída das ilustrações extraídas |
| `--inicio` / `--fim` | `int` | PDF inteiro | Intervalo de páginas do leitor a extrair |
| `--offset` | `int` | `0` | Deslocamento entre página do leitor e página física do PDF |
| `--min-largura` / `--min-altura` | `int` | `150` / `150` | Dimensão mínima (px) para ignorar ornamentos/ícones minúsculos |
| `--max-repeticoes` | `int` | `3` | Ignora imagens repetidas em mais de N páginas (molduras/fundos) |
| `--prefixo` | `str` | `""` | Prefixo opcional no nome dos arquivos extraídos |
| `--nao-juntar-duplas` | `flag` | `False` | Desativa a união automática de ilustrações de página dupla |
| `--sem-indice` | `flag` | `False` | Não gera arquivo de índice JSON das imagens extraídas |

---

## Configuração Inicial do Ambiente (`venv`)

```powershell
# 1. Criar e ativar o ambiente virtual na raiz do repositório
python -m venv venv
.\venv\Scripts\Activate.ps1

# 2. Instalar dependência principal
python -m pip install --upgrade pip
pip install PyMuPDF
```

---

## Exemplos de Execução

### 0. Navegação e Registro no Manifesto (Etapa 0)

```powershell
# Listar PDFs locais disponíveis
python .\Data_Extract\navegador_pdf.py --listar-pdfs

# Mapear TOC, offset e sugerir lotes balanceados cruzando com o compêndio
python .\Data_Extract\navegador_pdf.py --pdf "Bestiario" --checar-pack ameacas-extras --max-por-lote 65

# Registrar lotes diretamente em pipeline_manifest.json
python .\Data_Extract\navegador_pdf.py --pdf "Bestiario" --checar-pack ameacas-extras --max-por-lote 65 --registrar-manifesto
```

### 1. Extração Bruta (Etapa 1)

```powershell
# Extrair páginas de Objetivos Heroicos (leitor 292–293, PDF 294–295)
python .\data_extract\extrator_bruto.py --inicio 292 --fim 293 --offset 2 --categoria "Objetivos heroicos"

# Extrair páginas de Papéis no Grupo (leitor 294–295, PDF 296–297)
python .\data_extract\extrator_bruto.py --inicio 294 --fim 295 --offset 2 --categoria "Papéis no grupo"
```

### 2. Segmentação (Etapa 2)

```powershell
# Objetivos Heroicos: separa regras + quadro de destaque e gera os 7 Tipos de Objetivos
python .\data_extract\segmentador.py `
  --bruto .\database\bruto\bruto_objetivos_heroicos.jsonl `
  --modo blocos `
  --separar-regras `
  --inicio-itens "Desafio" `
  --categoria "Tipos de Objetivos" `
  --out .\database\extraido_tipos_de_objetivos_heroicos.jsonl `
  --saida-regras .\database\extraido_objetivos_heroicos_regras.jsonl

# Papéis no Grupo: separa regras introdutórias e gera os 9 papéis
python .\Data_Extract\segmentador.py --secao papeis_no_grupo
```

### 3. Extração de Imagens do PDF (`extrator_imagens.py`)

Usa `pymupdf` (sem aviso de depreciação `fitz`), resolve automaticamente o PDF em `Data_Extract/data/` a partir de `--livro` e grava na pasta limpa `assets/img/t20/<Livro>/` (unindo páginas duplas e filtrando em branco/repetidas):

```powershell
# Extrair imagens do PDF inteiro (resolve automaticamente Ameacas-de-Arton-*.pdf)
python .\Data_Extract\extrator_imagens.py --offset 2 --livro "Ameacas de Arton"

# Extrair apenas de um intervalo de páginas (amostra rápida)
python .\Data_Extract\extrator_imagens.py --livro "Herois de Arton" --inicio 292 --fim 295 --offset 2
```
