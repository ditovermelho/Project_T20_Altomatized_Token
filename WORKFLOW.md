# Workflow Operacional — Project_T20_Altomatized_Token

Este documento define as regras de colaboração entre **Você (Diretor / Aprovador)** e os quatro papéis operacionais (**Supervisor**, **Assistente de Código**, **Agente Teste** e **Observador**) no ambiente VS Code + terminal + ferramenta agêntica.

---

## 1. Premissa e Modo de Operação

- **Controle humano explícito:** Os agentes apoiam a implementação, validam contratos e avaliam alinhamento ao objetivo do projeto — sem terceirização cega.
- **Supervisão por padrão:** Nenhuma edição em arquivos críticos ou execução de comando pesado/lote acontece sem confirmação explícita do Diretor nos gates definidos.
- **Contexto enxuto e baixo consumo:** Trabalhar com escopo curto, trechos relevantes e amostras pequenas durante validações.

---

## 2. Papéis do Sistema

### Diretor / Aprovador (Você)
- Define o objetivo e o prompt de cada rodada.
- Aprova ou rejeita mudanças nos pontos de controle (*gates*).
- Decide prioridades e próximos passos do projeto.

### Supervisor (Coordenação e Alinhamento ao Objetivo)
- Quebra o pedido em passos pequenos e sequenciais.
- Define a ordem de atuação entre **Observador**, **Assistente de Código** e **Agente Teste**.
- Avalia se cada alteração aproxima o `Project_T20_Altomatized_Token` do objetivo real ou apenas adiciona complexidade sem ganho.
- Resume cada rodada, aponta bloqueios e solicita aprovação nos checkpoints.

### Assistente de Código (Execução Guiada — Baixo Consumo)
- Executa **apenas** o que consta no prompt do passo e nos contratos acordados.
- Faz edições cirúrgicas, sem reescrever arquivos inteiros sem necessidade e sem adicionar dependências desnecessárias.
- Não reintroduz legados removidos (como `InvokeAI`).

### Agente Teste (Validação de Resultados — Baixo Custo)
- Valida saídas contra os contratos usando amostras reduzidas e verificações rápidas:
  - Tipos válidos em `templates_e_regras/resumo_templates.json`.
  - Regras em `templates_e_regras/regras/` (incluindo casos como `acessorios-especificos`, `shield`, `JournalEntry`, `convocacoes-extras` e custos de PM por círculo de 1º a 5º).
  - Casos de borda e campos da fila de ícones.
- Reporta falhas objetivas e regressões sem tentar reescrever o projeto inteiro sozinho.

### Observador (Estrutura do Projeto e Etapas)
- Monitora a organização dos diretórios e módulos principais:
  - `extrator_bruto.py`, `segmentador.py`, `structurer.py`, `item_handlers.py`, `ollama_client.py`, `config.py`
  - `pipeline_manifest.json`, `database/bruto/`, `database/extraido/`, `templates_e_regras/`, `foundrymodule/`, `image_queue/`, `parasita_aleatorio/`, `agentes/`, `README.md`
- Aponta inconsistências entre código, templates/regras e documentação, além de etapas puladas antes que virem dívida técnica.

### Agentes Especialistas Permanentes (`agentes/`)
- **`t20-rules-architect` (`agentes/t20-rules-architect.md`):** guardião das regras oficiais de Tormenta 20, apoiado pela memória indexada dos 9 PDFs (`agentes/memoria_t20_rules.md/.json`).
- **`t20-foundry-rules-architect` (`agentes/t20-foundry-rules-architect.md`):** guardião do schema real do Foundry VTT v14 + `tormenta20` v1.6.7 + `t20-extras`, apoiado por `agentes/memoria_foundry_t20.md/.json`.

---

## 3. Regras e Guardrails

- **Escopo estrito:** Proibido alterar módulos fora do passo aprovado sem aviso prévio.
- **Sem lotes pesados em testes de lógica:** Proibido rodar varreduras completas de PDF, lotes grandes no Ollama ou geração massiva de imagens para testar lógica ou regras.
- **Fidelidade ao domínio T20:** Manter aderência estrita aos schemas, regras e convenções de Tormenta 20 e Foundry VTT do repositório.

---

## 4. Gates de Aprovação Humana (Obrigatórios)

Exigem confirmação explícita antes da execução:
1. **Schema, contratos e regras centrais:** Antes de alterar schemas de dados, contratos entre estágios ou regras centrais em `templates_e_regras/`.
2. **Comandos pesados / lotes:** Antes de rodar extração massiva em PDF, varreduras grandes com modelo local/Ollama ou geração em lote de imagens.
3. **Regras e aprendizado em Markdown:** Antes de adicionar ou alterar regras de domínio persistidas em `templates_e_regras/regras/` sem validação prévia.

---

## 5. Contratos de Entrada e Saída por Etapa

- **Extração bruta (`extrator_bruto.py` / `database/bruto/*.jsonl`):** Suporta `--engine pymupdf` (padrão rápido com `get_drawings()`, captura de última linha zebrada e vínculo automático de títulos `Tabela X-Y:`) ou `--engine docling` (**IBM Docling + TableFormer** offline para tabelas densas), com auditoria QA pós-extração. Preserva ordem natural das colunas, sobrescritos (`NFC`: `¹ ² ³ º ª °`) e hifenização PT-BR. A segmentação/agrupamento (`segmentador.py`) opera sobre o bruto sem reabrir o PDF, cobrindo modos `itens`, `titulos` e `blocos` (com `--separar-regras`, `--inicio-itens`, `--primeiro`/`--ultimo`, `--titulos` e anexo de `tabelas`).
- **Estruturação (`structurer.py`, `item_handlers.py`, `templates_e_regras/regras/*.md`):** Produz saída tipada em `foundrymodule/foundry_*.json` conforme `templates_e_regras/resumo_templates.json` e regras `.md`, mantendo `efeitos_sugeridos` em `flags.t20-automatized` para revisão humana e separando automaticamente tabelas de regras em Journals dedicados (`<Título> — Tabelas`).
- **Fila de ícones e QA (`image_queue/fila_imagens_*.json`, `qa_assets/`, `requirements.txt`):** Manifestos em português com `nome`, `descricao_visual` e `arquivo_saida` (`.webp`, `670×670px` ou `--remover-fundo --lossless --manter-resolucao`), excluindo `JournalEntry`, validados em conjunto com o schema (incluindo `ActiveEffect` v14 e `hazard`) e caminhos `img` antes da importação.
- **Importação no Foundry VTT (v12/v13/v14):** Macro/script JS que cria os documentos no Mundo organizados em pastas por categoria, **sem fazer inserções diretas em compêndios**.
- **Controle de progresso (`pipeline_manifest.json`):** Registra parâmetros e status por etapa de cada seção do livro, respeitando os gates humanos.

---

## 6. Ciclo da Rodada e Resumo de Estado

**Ordem padrão da rodada:**
1. Diretor define o objetivo e o passo.
2. **Observador** verifica estrutura, contratos e pendências.
3. **Assistente de Código** aplica a mudança cirúrgica (respeitando os gates).
4. **Agente Teste** executa validação rápida em amostra reduzida.
5. **Supervisor** consolida o resumo e pede aprovação do Diretor.

**Template curto de Resumo de Rodada:**
- **Objetivo da rodada:** ...
- **Arquivos em escopo:** ...
- **Checklist do Observador:** ...
- **Resultado do Agente Teste:** ...
- **Decisão / Próximo passo:** ...