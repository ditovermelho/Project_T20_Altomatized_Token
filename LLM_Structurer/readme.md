# LLM_Structurer

Módulo responsável pela **Fase B** do pipeline **Project T20 Automatized Token**: leitura dos registros extraídos em formato `.jsonl` (`Data_Extract`), estruturação semântica e mecânica via LLM local (**Ollama**) guiada por templates oficiais e regras em Markdown (`templates_e_regras/`), gerando documentos prontos para o sistema **Tormenta 20 no Foundry VTT** e filas de metadados visuais em português para criação de ícones.

---

## Diretrizes da Arquitetura Atual

```text
database/extraido/extraido_*.jsonl
        │
        ├──► templates_e_regras/regras/**/*.md      (Regras modulares por caso/subpasta)
        ├──► templates_e_regras/templates/**/*.json (Estruturas base do Foundry VTT)
        │
        ▼
  [ structurer.py ] + [ item_handlers.py ]  ──►  Ollama (qwen2.5:3b / 4 GB VRAM)
        │
        ├──► foundrymodule/foundry_*.json           (Documentos estruturados para Foundry VTT)
        └──► image_queue/fila_imagens_*.json        (Fila de ícones em português — apenas para Itens/Atores)
```

### Princípios Estruturais
- **HTML 100% Determinístico em Python:** `descricao_html` (`<p>`, `<h2>`, `<ul><li>`, sub-rótulos em `<strong>...</strong>:` e `<table>`) é gerada diretamente em Python a partir de `texto_limpo`, garantindo fidelidade absoluta ao texto original sem risco de truncamento pelo `qwen2.5:3b`.
- **Bypass Automático do Ollama para `JournalEntry` + Separação de Tabelas:** Quando `tipo_padrao` é `JournalEntry` (tanto via `--entrada` quanto via `--secao`), o `structurer.py` monta os documentos **100% em CPU** sem acionar o Ollama/GPU. Ao consolidar múltiplos registros em `consolidar_journals_multipagina()`, as tabelas são extraídas automaticamente para um **Journal dedicado `<Título> — Tabelas`**, mantendo o texto corrido limpo e sem deslocamento de tabelas.
- **Foco Semântico da LLM (`qwen2.5:3b`):** Para Itens, Poderes, Magias e Atores, o modelo local é usado exclusivamente para `resumo_mecanico`, `efeitos_sugeridos`, `descricao_visual` e eventuais `--chaves`.
- **Orientação a Dados e Templates (`templates_e_regras/`):** A lógica de cada categoria fica em arquivos `.md` de instrução (`_base.md`, `_padrao.md` e regras específicas por pack/subpasta) combinados aos templates JSON do módulo.
- **Manifesto Central (`--secao`):** Ao executar com `--secao <id>`, o `structurer.py` lê todos os alvos de `pipeline_manifest.json` e atualiza automaticamente `status.estruturacao = "concluido"`.
- **Fallback Padrão em `JournalEntry` (CPU):** Quando `--caso` e `--tipo-padrao` não são informados, o pipeline estrutura o registro como documento textual (`JournalEntry`) no pack `regras-efeitos-extras` **diretamente em CPU (sem enviar ao Ollama)**, preservando `<table>` HTML, sem efeitos mecânicos automáticos (`efeitos_sugeridos: []`) e sem enfileirar geração de ícone.
- **Saneamento e Preservação Numérica:**
  - `effects` de itens equipáveis/consumíveis/armas são limpos (`[]`) para evitar herança acidental de efeitos de templates de exemplo.
  - Resumos mecânicos (`system.description.chat`) são saneados para texto/HTML legível em português, impedindo JSON serializado dentro de campos descritivos.
  - Sugestões complexas ou condicionais são marcadas com `"modo": "manual"`.
- **Geração de Ícones Desacoplada e em Português:**
  - O `structurer.py` gera apenas o manifesto (`nome`, `descricao_visual` em português natural e `arquivo_saida` em `.webp`).
  - Documentos `JournalEntry` são ignorados pela fila de imagens.

### Estrutura de Arquivos

| Arquivo | Função |
| :--- | :--- |
| `config.py` | Centraliza caminhos padrão (`ROOT_DIR`, `DATABASE_DIR`, `OUTPUT_FOUNDRY_DIR`, `IMAGE_QUEUE_DIR`, `REGRAS_DIR`, `TEMPLATES_PACKS_DIR`, `MODULE_JSON_PATH`), constantes de fallback (`JournalEntry`, `regras-efeitos-extras`) e limites de VRAM. |
| `ollama_client.py` | Cliente HTTP leve (biblioteca padrão `urllib`) para comunicação com a API `/api/chat` do Ollama com saída forçada em JSON e liberação explícita de memória (`keep_alive=0`). |
| `item_handlers.py` | Carrega regras `.md` por tokenização de caso/subpasta, indexa templates JSON por `(type, subtipo)`, despacha handlers específicos por tipo (`equipamento`, `consumivel`, `arma`, `poder`, `magia`, `classe`, `race`, `npc`, `hazard`, `ActiveEffect` v14, `JournalEntry`), aplica `--chaves` e saneia resumos/efeitos. |
| `structurer.py` | Orquestrador CLI enxuto (~510 linhas). Lê `.jsonl`, aplica deduplicação contra compêndios (`--deduplicar-compendio`), respeita `icone_sugerido`/`icone_nome_fila`/`descricao_visual_sugerida` com deduplicação por `arquivo_saida` na fila de imagens, aciona CPU/Ollama, salva saídas e atualiza o manifesto. |
| `npc_parser.py` | Parser determinístico em CPU de statblocks de Ameaças (reset total do template, ataques, habilidades e injeção automática de habilidades de Tipo/Subtipo). |
| `asset_resolver.py` | Indexação e resolução de assets já existentes no `t20-extras` com prioridade estrita (`Tokens/` → `Extraidas dos Livros/` → `Icones/`). |
| `compendium_dedup.py` | Deduplicação somente-leitura contra `t20-extras/packs/*` (ignora registros já presentes no compêndio alvo). |
| `journal_builder.py` | Consolidação de `JournalEntry` multipágina com separação automática de tabelas em `<Título> — Tabelas` e mesclagem ordenada de fatias. |

---

## Requisitos e Otimização de Hardware

- **Python:** 3.10+ (utiliza exclusivamente biblioteca padrão: `json`, `urllib`, `pathlib`, `re`, `unicodedata`, `argparse`, `copy`, `time`, `typing`).
- **Ollama:** Serviço local ativo em `http://localhost:11434` com o modelo configurado (`qwen2.5:3b` por padrão).
- **Gerenciamento de VRAM (4 GB):**
  - Contexto limitado a `num_ctx: 4096`, `temperature: 0.15` e `top_p: 0.9` em `config.py`.
  - Durante o lote, o modelo permanece carregado com `keep_alive: "2m"`; no último registro e no bloco `finally`, envia `keep_alive: 0` para liberar a VRAM imediatamente.
  - Suporte nativo a processamento fatiado (`--inicio` e `--limite`) com salvamento incremental a cada item e consolidação ordenada automática ao final.

---

## Como Executar

A partir da raiz do projeto (`Project_T20_Altomatized_Token`), execute:

**1. Pelo manifesto central (`pipeline_manifest.json` — recomendado):**
```powershell
python .\LLM_Structurer\structurer.py --secao objetivos_heroicos
python .\LLM_Structurer\structurer.py --secao papeis_no_grupo
```

**2. Padrão manual (`JournalEntry` para regras e tabelas):**
```powershell
python .\LLM_Structurer\structurer.py --entrada .\database\extraido\extraido_combate_avancado.jsonl
```

**3. Caso específico com template, pack e chaves direcionadas:**
```powershell
python .\LLM_Structurer\structurer.py --entrada .\database\extraido\extraido_artefatos.jsonl --caso artefato --tipo-padrao equipamento --subtipo acessorio --pack itens-magicos-extras
```

**4. Execução fatiada (lotes pequenos para validação ou economia de tempo):**
```powershell
python .\LLM_Structurer\structurer.py --entrada .\database\extraido\extraido_magias.jsonl --caso magias-extras/arcanas --tipo-padrao magia --pack magias-extras --inicio 0 --limite 10
```

### Argumentos Disponíveis

| Flag | Obrigatório | Padrão | Descrição |
| :--- | :---: | :--- | :--- |
| `--entrada` | Condicional* | `None` | Caminho para o arquivo `.jsonl` gerado na etapa de extração (*obrigatório se `--secao` não for informado). |
| `--secao` | Condicional* | `None` | ID de uma seção em `pipeline_manifest.json` (carrega entrada, caso, tipo, pack, `pasta_mundo` e saídas automaticamente). |
| `--manifesto` | Não | `pipeline_manifest.json` | Caminho alternativo para o arquivo de manifesto central. |
| `--caso` | Não | `JournalEntry` | Nome ou subcaminho da pasta em `templates_e_regras/regras/` usado para carregar as regras `.md` específicas. |
| `--tipo-padrao` | Não | `JournalEntry` | Tipo determinístico no Foundry VTT (`JournalEntry`, `equipamento`, `consumivel`, `arma`, `poder`, `magia`, `classe`, `race`, `npc`). Use `auto` para delegar à IA. |
| `--pack` | Não | `regras-efeitos-extras` | Compêndio (`pack`) determinístico registrado em `flags`. Use `auto` para delegar à IA (validado contra `module.json`). |
| `--subtipo` | Não | `""` | Subtipo usado na seleção do template base (ex.: `acessorio`, `alchemy`, `geral`, `combate`). |
| `--pasta-mundo` | Não | `""` | Pasta de categoria no Mundo do Foundry gravada em `flags.t20-automatized.pasta_mundo` para a macro de importação. |
| `--chaves` | Não | `None` | Lista separada por vírgula de caminhos a preencher via IA no documento (ex.: `system.tipo,system.espacos,system.preco`). |
| `--pasta-icones` | Não | `modules/t20-extras/img/Icones` | Prefixo de diretório referenciado no campo `img` dos itens/atores gerados. |
| `--pasta-tokens` | Não | `None` | Pasta local de tokens oficiais (`t20-extras/img/Tokens`) para reaproveitamento automático antes de enfileirar novos ícones. |
| `--deduplicar-compendio` | Não | `False` | Ignora registros cujo nome normalizado já existe no compêndio alvo em `t20-extras/packs/*` (somente-leitura). |
| `--pasta-templates` | Não | `templates_e_regras/templates` | Diretório raiz onde ficam os templates JSON de referência. |
| `--pasta-regras` | Não | `templates_e_regras/regras` | Diretório raiz onde ficam os arquivos `.md` de regras por caso. |
| `--inicio` | Não | `0` | Índice inicial (base 0) para processamento fatiado. |
| `--limite` | Não | `None` | Quantidade máxima de registros a processar a partir de `--inicio`. |
| `--model` | Não | `qwen2.5:3b` | Nome do modelo carregado no Ollama. |
| `--url` | Não | `http://localhost:11434` | URL base da API do Ollama. |

---

## Formatos de Saída

### 1. Dados do Foundry VTT (`foundrymodule/foundry_<categoria>.json`)
Lista de documentos compatíveis com importação no Foundry VTT (sistema Tormenta 20). Quando executado com `--inicio` ou `--limite`, gera arquivos fatiados (`foundry_<categoria>_<inicio>_<fim>.json`) e consolida automaticamente no arquivo principal ordenado:

- **Para Itens / Poderes / Magias:**
  - `name`: Nome original do registro.
  - `type`: Tipo do documento no Foundry (`equipamento`, `consumivel`, `arma`, `poder`, `magia`, etc.).
  - `img`: Caminho relativo completo apontando para o arquivo `.webp` final.
  - `system.description.value`: Descrição em HTML limpo preservando regras, valores e *lore* originais.
  - `system.description.chat`: Resumo mecânico legível em português (bônus, penalidades, custos em PM, CDs ou condições).
  - `flags.t20-automatized`: Contém `efeitos_sugeridos` (`add`, `override` ou `manual`), `tabelas` e `pack_sugerido`.
- **Para `JournalEntry` (Regras e Tabelas):**
  - `name` e `type: "JournalEntry"`.
  - `pages`: Lista com página textual (`type: "text"`, `text.format: 1`, `text.content` em HTML).
  - `flags.t20-automatized`: Mantém `resumo_mecanico`, `efeitos_sugeridos: []`, `icone_sugerido: ""` e `pack_sugerido`.

### 2. Fila de Imagens (`image_queue/fila_imagens_<categoria>.json`)
Manifesto enxuto contendo **apenas documentos que exigem ícone** (exclui `JournalEntry`), pronto para alimentar o gerador de imagens:

```json
[
  {
    "nome": "Armadura",
    "descricao_visual": "Armadura completa de placas",
    "arquivo_saida": "armadura_completa.webp"
  }
]
```

#### Diretrizes Visuais para Geração de Ícones
1. **Dimensão e Formato:** Exportar/converter o resultado final para **670×670px** em formato **`.webp`**.
2. **Composição:** Objeto ou ícone único isolado, centralizado, ocupando cerca de **80% a 90%** do quadro, sem personagens segurando ou vestindo o item (salvo quando o próprio registro for uma criatura/NPC).
3. **Estilo Visual:** Fusão de *cel-shading* com pintura digital texturizada em estética *gritty dark fantasy*, silhueta limpa e fundo neutro sólido, sem textos, bordas ou marcas d'água.