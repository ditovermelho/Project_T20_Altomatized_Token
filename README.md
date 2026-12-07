# Repositório do Projeto T20-Extras Altomatized Token

## Descrição
Este repositório contém o desenvolvimento de um sistema automatizado para o do modulo t20-extras baseadas nas regras oficiais de Tormenta 20. O projeto é dividido em múltiplos módulos, incluindo a extração de dados dos livros oficiais, integração com a plataforma Foundry VTT.

__Objetivos Funcionais:__
* __Extração Automatizada de Dados__: Desenvolver um sistema em Python capaz de extrair automaticamente o texto e dados relevantes dos livros oficiais de Tormenta 20 para gerar fichas de personagens.
* __Geração de Arquivos Estruturados__: Criar uma série de arquivos `.JSON` contendo o conteúdo extraído, devidamente estruturado para facilitar a utilização em diferentes plataformas e ambientes de desenvolvimento.
* __Gerenciamento e Validação__: Utilizar JavaScript/TypeScript para controlar o processo de preenchimento e edição das fichas, com validação de dados para garantir que as regras de criação de personagens sejam respeitadas.

__Objetivos Não Funcionais:__
* __Design Responsivo__: Aplicar um design responsivo e estilizado à interface web, garantindo boa usabilidade em diferentes dispositivos (desktop, tablet e mobile).
* __Integração com Foundry VTT__: Criar um módulo compatível com o Foundry VTT, permitindo que as fichas geradas possam ser utilizadas diretamente dentro da plataforma virtual de mesa.

## Extrutura do Projeto
O projeto é organizado de forma modular para facilitar a separação das diferentes partes e linguagens utilizadas. Abaixo está uma descrição da estrutura de diretórios:

* __Asset__/: Contém arquivos estáticos, como imagens, ícones e fontes usadas no projeto.
* __Data_Extract__/: Contém a parte de extração automatizada de dados dos livros oficiais, implementada em Python.
* __Database__:/ Armazena os arquivos `.JSON` gerados pela extração de dados.
* __FoundryModule__/: Módulo desenvolvido para o Foundry VTT.
* __README.md__/: Este arquivo, que contém a documentação do projeto, incluindo os objetivos e estrutura do repositório.

# Etapas de Desenvolvimento

1. Preparação do Ambiente, Templates Reais e Dicionário T20
    * Verificar Python (`venv`), Node.js e driver/CUDA da RTX 3050 via terminal (`PowerShell`), mantendo o VS Code apenas como apoio para inspeção rápida de arquivos
    * Configurar `OLLAMA_MAX_LOADED_MODELS=1` no ambiente para proteger os **4 GB de VRAM** contra carregamentos simultâneos
    * Exportar em `.json` exemplos reais dos itens que você já montou manualmente no Foundry para servirem de gabarito de campos, `img`, `fonte` e `Active Effects`
    * Consolidar o mapeamento das *keys* de modificadores do `tormenta20` que você já utiliza nos seus efeitos

2. Refinamento da Extração de PDF (`extract.ipynb` → `pdf_extractor.py`)
    * Manter a base com `PyMuPDF` (`fitz`), separação por colunas e ordenação vertical em CPU no i5-12450H
    * Corrigir o corte entre seções/entradas para evitar vazamento de texto da próxima entrada (como ocorreu no fim de *Linhagem Rubra*)
    * Filtrar cabeçalhos, rodapés, numeração de página/capítulo, títulos de tabela e caracteres soltos de quebra de linha/marcadores antes de enviar o texto ao modelo
    * Exportar cada entrada isolada em formato estruturado (ex.: `.jsonl` com nome, tipo, texto limpo, página e fonte) em vez de manter tudo preso em células de notebook

3. Configuração dos Modelos Locais (Foco em 4 GB de VRAM)
    * Instalar o Ollama e baixar um modelo compacto e rápido na RTX 3050, como `qwen2.5-coder:3b` ou `qwen2.5:3b` (com `qwen2.5:7b` em quantização baixa apenas como teste pontual se necessário)
    * Padronizar chamadas com `num_ctx: 4096` para não inflar o KV cache na GPU e `keep_alive: 0` ao encerrar lotes de texto para liberar a VRAM imediatamente
    * Se usar agente de linha de comando no terminal, apontá-lo para o endpoint local (`localhost:11434`) sem deixar processos pesados competindo pela GPU

4. Scripts, Prompts em Estágios e Controle de Retomada
    * Dividir a geração em etapas curtas e especializadas (em vez de um prompt único gigante):
        1. **Estrutura base do item:** preencher nome, tipo, descrição HTML, custos/requisitos/campos do T20 e fonte com base nos seus JSONs modelo
        2. **Active Effects:** gerar o array `effects` consultando estritamente o dicionário de *keys* do sistema
        3. **Vínculo/geração de `.webp`:** casar primeiro com ícones `.webp` já prontos; para os pendentes, gerar via fila separada (SDXL Lightning/SD 1.5 com `--lowvram` no ComfyUI ou lista de prompts para rodar depois)
    * Adicionar registro de estado (`status.json`) e pasta de itens com erro/incerteza para o lote retomar do ponto exato sem reprocessar tudo

5. Execução Sequencial em Lote no Acer Nitro
    * Rodar o pipeline em fases estritamente sequenciais (nunca LLM e geração de imagem ao mesmo tempo na RTX 3050 de 4 GB):
        * **Fase A (CPU):** extração e limpeza do PDF para `.jsonl`
        * **Fase B (GPU — LLM):** conversão para JSON + `Active Effects` em lote, encerrando com `keep_alive: 0`
        * **Fase C (Assets):** vinculação de `.webp` existentes e geração/fila dos ícones faltantes
    * Fechar o Foundry VTT ou abas pesadas com aceleração de hardware durante as fases de GPU para preservar VRAM livre

6. Validação Técnica, Empacotamento e Revisão no Foundry VTT
    * Validar automaticamente sintaxe JSON, presença dos campos obrigatórios e existência dos caminhos `img` nos arquivos gerados
    * Compilar os JSONs aprovados para o banco LevelDB do compêndio do módulo
    * Testar no Foundry VTT com o sistema `tormenta20` abrindo amostras de cada tipo de item (comparando com os itens feitos manualmente para checar formatação, rolagens, efeitos e ícones)

# Como Rodar o Projeto
## Pré-requisitos
* __Python__: Certifique-se de ter Python 3.x instalado para rodar a extração de dados.
__Node.js__: .
__Foundry VTT__: Para utilizar o módulo gerado.