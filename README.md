# Repositório do Projeto T20-Extras Altomatized Token

Sistema local de automação para popular compêndios e assets de um módulo de conteúdo extra para o sistema **Tormenta 20** no **Foundry VTT**, calibrado para execução sequencial em hardware com **4 GB de VRAM** (RTX 3050 / Acer Nitro).

## Estrutura de Pastas
* `assets/`: Ícones `.webp` existentes, assets gerados e fila/controle de ícones.
* `data_extract/`: Extração e limpeza de PDFs em Python (`extract.ipynb` e scripts `.py`) gerando blocos estruturados (`.jsonl`).
* `templates_e_regras/`: JSONs modelo exportados de itens feitos manualmente, dicionário de *keys* de `Active Effects` do T20 e prompts por etapa.
* `database/`: Saídas JSON intermediárias, controle de retomada (`status.json`) e itens enviados para revisão.
* `foundry_module/`: Estrutura do módulo do Foundry VTT e compêndios compilados (LevelDB).

## Etapas de Desenvolvimento
1. **Preparação do Ambiente, Templates Reais e Dicionário T20**
   * Verificar Python (`venv`), Node.js e driver/CUDA da RTX 3050 via terminal (`PowerShell`), usando o VS Code apenas como apoio para inspeção rápida.
   * Configurar `OLLAMA_MAX_LOADED_MODELS=1` para evitar carregamentos simultâneos nos **4 GB de VRAM**.
   * Exportar em `.json` exemplos reais de itens já montados manualmente no Foundry para servir de gabarito (`system`, `effects`, `img` e fonte).
   * Consolidar o mapeamento das *keys* de modificadores do `tormenta20` usados nos efeitos.
2. **Refinamento da Extração de PDF (`extract.ipynb` → `pdf_extractor.py`)**
   * Manter `PyMuPDF` (`fitz`), separação por colunas e ordenação vertical em CPU.
   * Corrigir cortes entre entradas para impedir vazamento de texto da seção seguinte.
   * Remover cabeçalhos, rodapés, numeração, títulos de tabela e quebras soltas antes do envio ao modelo.
   * Exportar cada entrada isolada em `.jsonl` para processamento em lote.
3. **Configuração dos Modelos Locais (Foco em 4 GB de VRAM)**
   * Instalar o Ollama e usar modelo compacto (`qwen2.5-coder:3b` ou `qwen2.5:3b`; `qwen2.5:7b` em quantização baixa apenas para testes pontuais).
   * Fixar `num_ctx: 4096` para conter o KV cache na VRAM e usar `keep_alive: 0` ao fim dos lotes de texto.
   * Se usar agente de terminal, apontá-lo para `localhost:11434` sem processos pesados competindo pela GPU.
4. **Scripts, Prompts em Estágios e Controle de Retomada**
   * Dividir em etapas curtas: (1) estrutura base do item, (2) `Active Effects` conforme o dicionário de *keys*, (3) vínculo/geração de `.webp` em fila separada.
   * Manter registro de progresso (`status.json`) e fila de revisão/erro para retomar lotes sem reprocessar tudo.
5. **Execução Sequencial em Lote no Acer Nitro**
   * Executar em fases isoladas (nunca LLM e geração de imagem ao mesmo tempo na RTX 3050 de 4 GB): CPU (extração) → GPU LLM (`keep_alive: 0`) → Assets.
   * Fechar o Foundry VTT ou abas pesadas com aceleração gráfica durante as fases de GPU.
6. **Validação Técnica, Empacotamento e Revisão no Foundry VTT**
   * Validar sintaxe JSON, campos obrigatórios e caminhos `img`.
   * Compilar os JSONs aprovados para o banco LevelDB do módulo.
   * Testar amostras de cada tipo de item no Foundry VTT (`tormenta20`) comparando com os itens feitos à mão.

# Como Rodar o Projeto
## Pré-requisitos
* __Python__: Certifique-se de ter Python 3.x instalado para rodar a extração de dados.
* __Node.js__: .
* __Foundry VTT__: Para utilizar o módulo gerado.