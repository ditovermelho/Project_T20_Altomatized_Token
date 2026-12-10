# LLM_Structurer

Módulo responsável pela **Fase B** do pipeline **Project T20 Automatized Token**: leitura dos registros extraídos em formato `.jsonl` (`Data_Extract`), estruturação semântica e mecânica via LLM local (**Ollama**) para o sistema **Tormenta 20 no Foundry VTT**, e geração de filas de metadados visuais para criação de ícones.

---

## Arquitetura e Fluxo de Dados

```text
database/extraido_*.jsonl
        │
        ▼
  [ structurer.py ]  ──►  Ollama (qwen2.5:3b / 4 GB VRAM)
        │
        ├──► foundrymodule/foundry_*.json      (Dados estruturados para Foundry VTT)
        └──► image_queue/fila_imagens_*.json   (Fila limpa para geração de ícones via modelo de ia gerador de img)
```

### Mudança de Arquitetura (Geração de Imagens)
Anteriormente, o pipeline acoplava um consumidor local via **InvokeAI (Stable Diffusion 1.5)** (`invoke_queue.py`). Devido às limitações de hardware (**4 GB de VRAM**) e à baixa fidelidade semântica com nomes e itens específicos de Tormenta 20, a geração de imagens foi **desacoplada** da execução local:
- O `structurer.py` agora produz apenas os metadados essenciais (`nome`, `subject_en` como guia descritivo visual e `arquivo_saida` padronizado em `.webp`).
- As imagens são geradas externamente (via **modelo de ia gerador de img** / agente especializado de ícones) mantendo o padrão visual do projeto (**670×670px**, formato `.webp`, estética *gritty dark fantasy*, fusão de *cel-shading* e pintura digital texturizada, objeto isolado centralizado em fundo neutro).

---

## Estrutura de Arquivos

| Arquivo | Função |
| :--- | :--- |
| `config.py` | Centraliza caminhos padrão (`ROOT_DIR`, `DATABASE_DIR`, `OUTPUT_FOUNDRY_DIR`, `IMAGE_QUEUE_DIR`), endpoint do Ollama e parâmetros de contenção de VRAM (`num_ctx`, `temperature`, `top_p`). |
| `ollama_client.py` | Cliente HTTP leve (biblioteca padrão `urllib`) para comunicação com a API `/api/chat` do Ollama com saída forçada em JSON e liberação explícita de memória (`keep_alive=0`). |
| `structurer.py` | Orquestrador da fase de estruturação. Lê os arquivos `.jsonl`, monta os prompts de sistema, valida a saída JSON, gera os objetos no padrão Foundry VTT e salva a fila de imagens. |

---

## Requisitos e Otimização de Hardware

- **Python:** 3.10+ (utiliza apenas bibliotecas padrão: `json`, `urllib`, `pathlib`, `re`, `unicodedata`, `argparse`).
- **Ollama:** Serviço local ativo em `http://localhost:11434` com o modelo configurado (`qwen2.5:3b` por padrão).
- **Gerenciamento de VRAM (4 GB):**
  - Contexto limitado a `num_ctx: 4096` e `temperature: 0.15` em `config.py`.
  - No último item do lote (e no bloco `finally`), o `OllamaClient` envia `keep_alive=0` para descarregar o modelo da GPU imediatamente após o término.

---

## Como Executar

A partir da raiz do projeto (`Project_T20_Altomatized_Token`), execute:

```bash
python .\LLM_Structurer\structurer.py --entrada .\database\extraido_artefatos.jsonl
```

### Argumentos Disponíveis

| Flag | Obrigatório | Padrão | Descrição |
| :--- | :---: | :--- | :--- |
| `--entrada` | Sim | — | Caminho para o arquivo `.jsonl` gerado na etapa de extração. |
| `--pasta-icones` | Não | `modules/t20-extras/img/Icones` | Prefixo de diretório referenciado no campo `img` dos itens gerados para o Foundry VTT. |
| `--model` | Não | `qwen2.5:3b` | Nome do modelo carregado no Ollama. |
| `--url` | Não | `http://localhost:11434` | URL base da API do Ollama. |

---

## Formatos de Saída

### 1. Dados do Foundry VTT (`foundrymodule/foundry_<categoria>.json`)
Lista de itens compatíveis com importação no Foundry VTT (sistema Tormenta 20):
- `name`: Nome original do registro.
- `type`: Tipo do documento (ex.: `"poder"`).
- `img`: Caminho relativo completo apontando para o arquivo `.webp` final.
- `system.description.value`: Descrição em HTML limpo preservando regras, valores e *lore* originais.
- `system.description.chat`: Resumo mecânico curto (bônus, custos em PM, condições).
- `flags.t20-automatized`: Sugestões de automação de efeitos (`add`, `override` ou `manual`) e tabelas extraídas.

### 2. Fila de Imagens (`image_queue/fila_imagens_<categoria>.json`)
Manifesto enxuto para alimentar a geração de ícones via modelo de ia gerador de im:

```json
[
  {
    "nome": "A Armadura de Crânio Negro",
    "subject_en": "Armadura Negra Oculta",
    "arquivo_saida": "a_armadura_de_cranio_negro.webp"
  }
]
```

---

## Diretrizes para Geração de Ícones (Padrão do Projeto)

Ao utilizar `fila_imagens_*.json` no modelo de ia gerador de img, para produzir os arquivos finais listados em `arquivo_saida`:
1. **Dimensão e Formato:** Exportar/converter o resultado final para **670×670px** em formato **`.webp`**.
2. **Composição:** Objeto ou ícone único isolado, centralizado, ocupando cerca de **80% a 90%** do quadro, sem personagens segurando ou vestindo o item (salvo quando o próprio registro for uma criatura/NPC).
3. **Estilo Visual:** Fusão de *cel-shading* com pintura digital texturizada em estética *gritty dark fantasy*, silhueta limpa e fundo neutro sólido, sem textos, bordas ou marcas d'água.