# QA e Assets (`qa_assets/`)

Módulo responsável pela **Fase C** do pipeline: validação automatizada dos JSONs do Foundry VTT e pós-processamento dos ícones `.webp`.

## Scripts

### 1. `validar_foundry.py`
Valida arquivos `foundrymodule/foundry_*.json` contra `templates_e_regras/resumo_templates.json` e `templates_e_regras/module.json`, conferindo tipos, packs, balanceamento de HTML, `<table>` em `JournalEntry`, `efeitos_sugeridos`, `effects` herdados, `pasta_mundo` e existência física dos `.webp` (`--pasta-icones-local`). Quando executado com `--secao`, atualiza automaticamente `status.validacao` em `pipeline_manifest.json`.

```powershell
# Validar uma seção do manifesto
python .\qa_assets\validar_foundry.py --secao objetivos_heroicos

# Validar um arquivo específico checando os ícones .webp em disco
python .\qa_assets\validar_foundry.py --arquivo .\foundrymodule\foundry_tipos_de_objetivos_heroicos.json --pasta-icones-local .\assets\img\icones_webp

# Validar todos os arquivos de foundrymodule/
python .\qa_assets\validar_foundry.py --todos
```

### 2. `processar_icones.py`
Converte imagens brutas (`.png`, `.jpg`, `.jpeg`, `.webp`, etc.) para **670×670px em `.webp`** em `assets/img/icones_webp/`, normalizando o nome para `slug.webp` e eliminando lacunas de fundo no modo `auto` (estende fundo sólido uniforme, usa `cover` em fundos texturizados e preserva alpha em imagens transparentes).

```powershell
python .\qa_assets\processar_icones.py `
  --origem .\pasta_icones_brutos `
  --fila .\image_queue\fila_imagens_tipos_de_objetivos_heroicos.json
```
