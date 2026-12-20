# Agentes Especializados & Memórias (`agentes/`)

Esta pasta concentra os **prompts de sistema** e as **memórias/catálogos indexados** dos agentes especializados do projeto **Project_T20_Altomatized_Token**. O objetivo é manter fidelidade total às regras de **Tormenta 20** e ao schema real do **Foundry VTT v14 (`tormenta20` v1.6.7+)** com consulta instantânea e mínimo consumo de contexto.

---

## Agentes Permanentes do Projeto

| Agente | Prompt | Memória Primária | Escopo |
| :--- | :--- | :--- | :--- |
| **`t20-rules-architect`** | [`t20-rules-architect.md`](t20-rules-architect.md) | [`memoria_t20_rules.md`](memoria_t20_rules.md) + [`memoria_t20_rules.json`](memoria_t20_rules.json) | Regras oficiais dos 9 livros PDF em `Data_Extract/data/`, catálogos determinísticos em `parasita_aleatorio/data/` (classes, raças, origens, divindades, pré-requisitos, tesouros) e fidelidade mecânica T20. |
| **`t20-foundry-rules-architect`** | [`t20-foundry-rules-architect.md`](t20-foundry-rules-architect.md) | [`memoria_foundry_t20.md`](memoria_foundry_t20.md) + [`memoria_foundry_t20.json`](memoria_foundry_t20.json) | Schema real do Foundry VTT v14 e do sistema `tormenta20` v1.6.7 + `t20-extras` (Active Effects `type: "base"` / `system.changes[]`, 15 packs do sistema, 13 packs extras, 24 Game Settings nativas, RollTables de Tesouro, PrototypeToken, SceneConfig e otimização de `templates_e_regras/` para `qwen2.5:3b`). |
| **`design-engineer-senior`** | [`design-engineer-senior.md`](design-engineer-senior.md) | `parasita_aleatorio/styles/parasita.css` + `templates/*.hbs` | Design Responsivo real em janelas redimensionáveis Foundry v14 (`@container`, `max-height: 90vh`, `min-height: 0`), componentes expansíveis (`<details class="parasita-accordion">`), acessibilidade e identidade visual. |
| **`parasita-qa-tester`** | [`parasita-qa-tester.md`](parasita-qa-tester.md) | `parasita_aleatorio/tests/*.test.mjs` (`npm test`) | QA automatizado do ParasitaAleatório: testes unitários mecânicos T20, auditoria estática de UI/responsividade/acordeões (`ui-audit.test.mjs`), hooks ApplicationV2 (`action` único), assets e zero regressões antes do deploy. |
| **`python-senior-engineer`** | Subagente especializado (Python) | `Data_Extract/`, `LLM_Structurer/`, `qa_assets/`, `requirements.txt` | Auditoria e evolução do pipeline Python (PyMuPDF, Pillow, normalização `NFC`, parser de tabelas, handlers v14, qualidade de código e validação QA). |

> **Nota sobre agentes de implementação do ParasitaAleatório:** durante evoluções de código e UI do `parasita_aleatorio/`, os dois arquitetos acima atuam em conjunto com os papéis de **Engenheiro Sênior JS/TS** (código ESM modular e testes `node --test`) e **Design Engineer Sênior** (UI limpa com acordeões `<details>/<summary>` e tokens CSS em `parasita_aleatorio/styles/parasita.css`), além dos papéis operacionais descritos em [`WORKFLOW.md`](../WORKFLOW.md).

---

## Protocolo de Consulta (Economia de Contexto)

1. **Consultar primeiro a memória (`.md` + `.json`)** e os catálogos determinísticos já extraídos em `parasita_aleatorio/data/*.json`.
2. **Abrir PDFs em `Data_Extract/data/` ou inspecionar a instalação local do Foundry apenas em última instância**, saltando diretamente para a `pagina_pdf` indexada em `memoria_t20_rules.json`.
3. **Sempre que uma nova regra/seção for extraída de um PDF**, gerar também o bruto correspondente em `database/bruto/bruto_<secao>.jsonl` via `Data_Extract/extrator_bruto.py` para manter compatibilidade com os 4 passos do pipeline.

---

## Como Atualizar as Memórias

Sempre que adicionar novos PDFs em `Data_Extract/data/` ou atualizar catálogos em `parasita_aleatorio/data/` / `templates_e_regras/`, regere as memórias em CPU com:

```powershell
python .\agentes\build_memorias.py
```

O script é 100% determinístico, usa apenas caminhos relativos e atualiza automaticamente `memoria_t20_rules.json`, `memoria_t20_rules.md`, `memoria_foundry_t20.json` e `memoria_foundry_t20.md`.
