# QA e Assets (`qa_assets/`)

Módulo responsável pela **Fase C** do pipeline: validação automatizada dos JSONs do Foundry VTT e pós-processamento dos ícones `.webp`.

## Scripts

### 1. `validar_foundry.py`
Valida e auto-corrige arquivos `foundrymodule/foundry_*.json` contra `templates_e_regras/resumo_templates.json` e `templates_e_regras/module.json`, conferindo tipos (incluindo `ActiveEffect` v14, `hazard` e `bases`), enums oficiais `tormenta20` v1.6.7, packs, balanceamento de HTML, `<table>` em `JournalEntry`, `efeitos_sugeridos`, upgrades declarados na descrição (`upgrades_t20.py`), `pasta_mundo` e existência física dos `.webp` (`--pasta-icones-local`). Aceita tokens `.png` em `img/Tokens/` e símbolos `.jpg` em `img/Simbolos%20deuses/`. Quando executado com `--secao`, atualiza automaticamente `status.validacao` em `pipeline_manifest.json`.

```powershell
# Validar uma seção do manifesto
python .\qa_assets\validar_foundry.py --secao ameacas_cap1_lote_01

# Auto-corrigir schema, upgrades (system.upgrades), ActiveEffects e gerar fila de ícones
python .\qa_assets\validar_foundry.py --arquivo .\foundrymodule\foundry_exemplo.json --auto-corrigir --gerar-fila

# Validar todos os arquivos de foundrymodule/
python .\qa_assets\validar_foundry.py --todos
```

### 2. `upgrades_t20.py`
Detector e aplicador determinístico de **Materiais Especiais**, **Melhorias** e **Encantos** oficiais do sistema `tormenta20` v1.6.7 (`system.upgrades` + `enableAutoUpgrades: true`). Acionado automaticamente no `LLM_Structurer/structurer.py` e no `validar_foundry.py` (com proteção contra falsos positivos em itens mundanos e acessórios).

### 3. `status_projeto.py`
Ferramenta unificada de **checagem, saúde e atualização de andamento do projeto** (para uso manual ou por agentes):
- Verifica higiene estrutural (`Data_Extract/` sem pastas indevidas) e arquivos pendentes em `foundrymodule/`, `database/` e `image_queue/`.
- `--checar-compendios --atualizar-manifesto`: cruza (somente-leitura) os JSONs de `foundrymodule/` com os compêndios reais do `t20-extras` e atualiza `status.importacao` e `status.assets` em `pipeline_manifest.json`.
- `--limpar-importados`: remove arquivos intermediários/JSONs apenas de seções já marcadas como `importacao: "concluido"`.
- `--sync-assets --livro "<Livro>"`: copia `.webp` prontos para `Extraidas dos Livros/<Livro>/` e `Icones/` no módulo `t20-extras`.
- `--testes`: roda `validar_foundry.py --todos` e `npm test` (77 testes).

```powershell
# Painel completo + testes
python .\qa_assets\status_projeto.py --testes

# Checar se tudo em foundrymodule/ já está no compêndio, atualizar manifesto e limpar
python .\qa_assets\status_projeto.py --checar-compendios --atualizar-manifesto --limpar-importados
```

### 4. `processar_icones.py`
Converte imagens brutas (`.png`, `.jpg`, `.jpeg`, `.webp`, etc.) para **670×670px em `.webp`** em `assets/img/icones_webp/` com perfil de compressão estilo **Squoosh**:
- Converte automaticamente imagens 100% opacas para **RGB** (economiza 15–30% evitando canal alfa morto) e preserva `icc_profile`.
- Qualidade padrão **`82`** (`method=6`) + `UnsharpMask` leve pós-downscale `LANCZOS`.
- Usa automaticamente **`cwebp`** (`libwebp` nativo — mesmo motor do Squoosh — com `-sharp_yuv -m 6 -pass 6 -sns 50 -f 60 -af -alpha_q 100`) se disponível no PATH (`winget install Google.Libwebp`), com fallback transparente para Pillow.

Também oferece remoção de fundo sólido pelas bordas sem perda de qualidade:
- `--remover-fundo`: remove fundo uniforme conectado às bordas via flood-fill estrito contra a cor mediana da borda (sem invadir detalhes internos escuros/claros).
- `--tolerancia-fundo <int>`: tolerância de cor por canal RGB (padrão `14`; para pelagens/bordas delicadas recomenda-se `10`).
- `--lossless`: salva o `.webp` em modo sem perdas (`lossless=True`, `exact=True`, `method=6`).
- `--manter-resolucao`: preserva exatamente a largura e altura originais da imagem sem redimensionar para `670×670px`.

```powershell
# Padrão de fila de ícones (670x670 .webp)
python .\qa_assets\processar_icones.py `
  --origem .\assets\img\"para processar" `
  --fila .\image_queue\fila_imagens_exemplo.json

# Remoção de fundo sem perda de qualidade mantendo resolução original
python .\qa_assets\processar_icones.py `
  --origem .\assets\img\"para processar" `
  --destino .\assets\img\icones_webp `
  --remover-fundo --tolerancia-fundo 10 --lossless --manter-resolucao
```
