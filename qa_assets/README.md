# QA e Assets (`qa_assets/`)

Módulo responsável pela **Fase C** do pipeline: validação automatizada dos JSONs do Foundry VTT, testes de regressão e pós-processamento dos ícones `.webp`.

> **Regra Permanente — Falhas viram teste:** Toda falha ou bug encontrado e corrigido no pipeline (extração, segmentação, estruturação, QA ou imagens) **deve** ganhar um teste automatizado em `qa_assets/tests/` (Python) ou `parasita_aleatorio/tests/` (JS) antes de encerrar a correção, evitando que erros já resolvidos voltem em lotes futuros. Execute tudo com `python .\qa_assets\status_projeto.py --testes`.
>
> **Regra de Congelamento de Monólitos:** `LLM_Structurer/structurer.py` (teto 530L), `Data_Extract/segmentador.py` (teto 710L) e `qa_assets/validar_foundry.py` (teto 600L) estão congelados para crescimento líquido — novas regras nascem em módulos isolados (`npc_parser.py`, `asset_resolver.py`, `compendium_dedup.py`, `journal_builder.py`, `segmentador_ameacas.py`, `effect_autofix.py`, `upgrades_t20.py`, `navegador_pdf.py`) e o teste `test_teto_congelamento_monolitos` bloqueia regressões automaticamente.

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

### 2. `effect_autofix.py` & `upgrades_t20.py`
- `effect_autofix.py`: Auto-geração de `ActiveEffects` Foundry v14 (`type: "base"`, `system.changes[]`), detecção de ativações com gasto de PM (`detectar_ativacao_pm_na_descricao`) e detecção de ícones genéricos do módulo (`detectar_icone_generico`).
- `upgrades_t20.py`: Detector e aplicador determinístico de **Materiais Especiais**, **Melhorias** e **Encantos** oficiais do sistema `tormenta20` v1.6.7 (`system.upgrades` + `enableAutoUpgrades: true`). Acionado automaticamente no `LLM_Structurer/structurer.py` e no `validar_foundry.py` (com proteção contra falsos positivos em itens mundanos e acessórios).

### 3. `auditar_lote.py` & Auditores Permanentes do Módulo/Mundo (`.mjs`)
- `auditar_lote.py`: Auditor local do **Estágio 5** (equivalente local do `pipeline-inspector`): valida duplicatas, PV/Defesa/ND, vazamento de template `Aucharai`/`abissal`, ataques fundidos, `<p>` quebrados, glifos `e`, caminhos físicos de imagens e formato estrito de 3 chaves da fila de imagens.
- `auditar_imagens_modulo.mjs`: Auditor somente-leitura de todas as imagens do `t20-extras` (`Tokens/`, `Icones/`, `Extraidas dos Livros/`, `Simbolos deuses/`) cruzadas contra os compêndios (usadas, órfãs, referências quebradas e repetições). Acionável também via `status_projeto.py --auditar-imagens`.
- `auditar_mundo.mjs`: Inspetor somente-leitura da raiz do mundo Foundry (`--mundo teste --comparar-foundry`) para detectar fantasmas, vazamentos `abissal`, tesouros truncados e tokens repetidos antes de subir aos compêndios. Acionável via `status_projeto.py --auditar-mundo`.
- `auditar_efeitos_packs.mjs`: Valida todos os `ActiveEffects` reais dentro de `t20-extras/packs/*` contra `effect-validator.mjs` e `chaves_efeitos_t20.json` (Foundry v14). Acionável via `status_projeto.py --auditar-efeitos`.
- `rechecagem_imagens.mjs`: Rechecagem completa de referências `modules/t20-extras/img/...` nos LevelDBs de **todos os compêndios + mundo Foundry**, separando links válidos, `.png/.jpg` aguardando migração para `.webp` e links realmente quebrados (com dono/pack).

### 4. `converter_ativos_por_regra.py` & `vetorizar_molduras_svg.py`
Conversão em lote de ativos gráficos para `.webp` respeitando as regras específicas de cada categoria (`--preset tudo|mapas|wallpaper|tokens|icones|moveis`, `--dry-run`, `--remover-originais`, `--relatorio`):
- `mapas` / `wallpaper`: resolução 100% original, RGB, WebP `q=75` (`method=6`).
- `tokens`: resolução original, preserva transparência RGBA, WebP `q=75`.
- `icones`: apenas PNG/JPG ainda não convertidos, máx `670×670px`, WebP `q=75`.
- `moveis`: tiles, móveis e portas (ex.: *Forgotten Adventures* / *2-Minute Tabletop*), preserva transparência RGBA, máx `1024px`, WebP `q=80`.

```powershell
# Simular conversão completa do módulo
python .\qa_assets\converter_ativos_por_regra.py --preset tudo --dry-run

# Converter pacote de móveis/tiles (ex.: 2-Minute Tabletop) para WebP
python .\qa_assets\converter_ativos_por_regra.py --preset moveis --origem "C:\...\assets\2mt"

# Rechecar links de imagens em compêndios e mundo
node .\qa_assets\rechecagem_imagens.mjs --world teste
```

### 5. `status_projeto.py`
Ferramenta unificada de **checagem, saúde e atualização de andamento do projeto** (para uso manual ou por agentes):
- Verifica higiene estrutural (`Data_Extract/` sem pastas indevidas) e arquivos pendentes em `foundrymodule/`, `database/` e `image_queue/`.
- `--checar-compendios --atualizar-manifesto`: cruza (somente-leitura) os JSONs de `foundrymodule/` com os compêndios reais do `t20-extras` e atualiza `status.importacao` e `status.assets` em `pipeline_manifest.json`.
- `--limpar-importados`: remove arquivos intermediários/JSONs apenas de seções já marcadas como `importacao: "concluido"`.
- `--sync-assets --livro "<Livro>"`: copia `.webp` prontos para `Extraidas dos Livros/<Livro>/` e `Icones/` no módulo `t20-extras`.
- `--testes`: roda `validar_foundry.py --todos`, `qa_assets/tests/` (**15 testes Python**) e `npm test` (**89 testes JS**).

```powershell
# Painel completo + testes
python .\qa_assets\status_projeto.py --testes

# Checar se tudo em foundrymodule/ já está no compêndio, atualizar manifesto e limpar
python .\qa_assets\status_projeto.py --checar-compendios --atualizar-manifesto --limpar-importados
```

### 6. `processar_icones.py`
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
