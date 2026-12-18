# Templates e Regras (`templates_e_regras/`)

Esta pasta concentra os gabaritos JSON reais exportados do **Foundry VTT v14 (`tormenta20` v1.6.7 / módulo `t20-extras`)**, as regras enxutas em Markdown que guiam o `qwen2.5:3b` no `LLM_Structurer/` e os utilitários de inspeção/extração de Active Effects.

## Objetivo
Garantir que todos os documentos e Active Effects gerados pelo pipeline respeitem o schema real do Foundry VTT v14 (`type: "base"`, `system.changes[]`), o padrão visual dos ícones `.webp` e as convenções do módulo `t20-extras` — eliminando alucinação de chaves.

## Estrutura Atual
- `templates/`: Gabaritos JSON reais organizados por compêndio (`poderes-extras/`, `equipamentos-extras/`, `itens-magicos-extras/`, `magias-extras/`, `melhorias-encantos-extras/`, `regras-efeitos-extras/`, `ameacas-extras/`, `classe-extras/`, `raca-extras/`, etc.), incluindo o JournalEntry de referência `Sobre O Sistema No Foundry`.
- `regras/`: Regras enxutas calibradas para `num_ctx: 4096`:
  - `_base.md`: Regras globais + seção de chaves oficiais do `tormenta20` v14.
  - `_padrao.md` e subpastas por tipo/subtipo de documento.
- `module.json`: Manifesto oficial do módulo `t20-extras` usado pelo `qa_assets/validar_foundry.py`.
- `inspecionar_templates.py`: Varre `templates/` e atualiza `resumo_templates.json` (com caminhos relativos).
- `resumo_templates.json`: Inventário estruturado de todos os templates, tipos válidos e chaves reais de `ActiveEffect`.
- `extrair_active_effects.mjs`: Extrai Active Effects de um pack LevelDB do Foundry VTT para `templates/melhorias-encantos-extras/` (aceita caminho via CLI ou `FOUNDRY_PACK_DIR`, com fallback dinâmico via `LOCALAPPDATA`).

## Fluxo de Uso
```powershell
# 1. Atualizar o inventário de templates e chaves de Active Effects
python .\templates_e_regras\inspecionar_templates.py

# 2. (Opcional) Extrair Active Effects do compêndio local do Foundry
node .\templates_e_regras\extrair_active_effects.mjs
```
