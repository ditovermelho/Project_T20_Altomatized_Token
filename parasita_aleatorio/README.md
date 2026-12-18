# ParasitaAleatório (`parasita_aleatorio/`)

Assistente de Criação de Personagem (Nível 1) e Subida de Nível / Multiclasse acoplado às fichas oficiais do sistema **Tormenta 20 (v1.6.7)** no **Foundry VTT v14**, unificando os compêndios oficiais (`tormenta20.*`) com o módulo **`t20-extras`** sem modificar o sistema nem alterar compêndios.

## Recursos
- **Game Settings (`t20-extras.parasitaAtivo` + Fontes de Compêndios/Mundo + Menu de Regras Opcionais):**
  - Ativar/desativar o assistente sem tocar nos compêndios.
  - **Fontes de Compêndios (`fontesCompendiosModo` / `fontesCompendiosLista`):** escolha entre `Padrão` (`tormenta20` + `t20-extras`), **Todos os compêndios ativos do Mundo** ou **apenas compêndios especificados por ID**.
  - **Itens do Mundo (`incluirItensMundo`):** permite que todo o ParasitaAleatório reconheça também itens, raças, classes, poderes, magias e equipamentos criados diretamente na aba *Itens do Mundo*.
  - **Menu de Regras Opcionais da Campanha** (*Heróis de Arton*, p. 280–328), com presets de Estilo de Jogo (*Tática*, *Épica*, *Velha Guarda*) e sincronização automática com as 4 settings nativas do `tormenta20` (`openRaces`, `lightFinesseWeapons`, `progressiveDefense`, `lancinatingVersion`).
- **Dois modos na Criação (Nível 1):** o jogador escolhe entre **Passo a Passo Guiado** (6 etapas com *Anterior / Próximo*: *1. Atributos*, *2. Raça*, *3. Origem*, *4. Classe & Perícias*, *5. Divindade*, *6. Equipamento & Resumo*) ou **Modo Livre** (todas as seções na mesma tela), com pesquisa instantânea em todas as listas.
- **Definindo seus Atributos:** suporta compra por **Pontos** (Tabela 1-1: 10 pts padrão, ou 5/15 pts), **Rolagem Padrão (`4d6kh3`)**, **Rolagem Épica Simplificada (`1d6-2`)** e as opções de *Heróis de Arton* (*Clássica 3d6*, *Épica 3d6kh2+6*, *Valkaria 8+7d6*, *Khalmyr* e *Nimb 7d20kh6*), com envio automático da rolagem no Chat e reversão segura via **Limpar (Clear)**.
- **Regras Opcionais integradas ao Assistente:** quando ativas no Menu da Campanha, exibe automaticamente **Raças Abertas**, **Devoções Abertas**, **Complicações** (+1 Poder Geral extra), **Idades Variadas** (7 faixas etárias + *Morte por Velhice*), **Objetivos Heroicos** e **Papéis no Grupo**.
- **Raças Especiais e Magias Raciais:** suporte declarativo a sub-escolhas de **Golem** (Chassi, Fonte de Energia, Tamanho, *Propósito de Criação* no lugar de Origem e *Maravilha Mecânica* para *Chassi Mashin*), **Kallyanach** (*Bênção de Kallyadranoch*), **Kobolds** (*Talentos do Bando*), **Vampiro** (*Bênçãos Vampíricas* + *Perda da Humanidade*), **Duende** (5 passos + rolagem opcional `2d6` para Dons) e magias raciais (**Qareen**, **Sereia/Tritão**, **Sílfide**, **Dahllan**).
- **Cruzamento de Classes e Distinções:** suporte a **Duplo Feérico** (habilidade obrigatória de 1º nível de outra classe), **Alma Livre** (libera poderes da classe escolhida na Subida de Nível) e **Distinções** listadas pelo nome limpo (adicionando a Marca `🔖` automaticamente).
- **Subida de Nível & Multiclasse (Regras T20):** evolui 1 ou mais níveis da classe atual ou adiciona multiclasse com `system.inicial = false` (PV de nível subsequente, PM somado, sem perícias/proficiências extras), filtrando rigorosamente os poderes elegíveis e separando itens mágicos/artefatos dos equipamentos mundanos iniciais.
- **Idempotente + Clear (Limpar) + Log no Chat:** nunca duplica poderes (e soma `+1` na quantidade de itens físicos repetidos), registra histórico em `flags.t20-extras.parasitaHistorico` para o botão **Limpar (Clear)** reverter com segurança apenas o que o Parasita aplicou, e envia resumo ao chat para o Mestre.
- **Inspetor Universal do Mestre (todas as fichas):** acoplado automaticamente no cabeçalho de **Active Effects**, **Itens/Poderes/Magias/Armas/Equipamentos/Consumíveis**, **Ameaças (NPCs)** e **Diários (`JournalEntry`)**, oferecendo:
  - **Construtor de Active Effects:** catálogo pesquisável das chaves oficiais do `tormenta20` + sugestões automáticas extraídas da descrição e de `flags.t20-automatized.efeitos_sugeridos`.
  - **Itens Superiores & Encantos (Mestre e Jogadores donos de Armas/Equipamentos):** seleção de até 4 Melhorias / Materiais Especiais e até 3 Encantos, com cálculo de preço adicional, CD de Ofício e **importação automática dos Active Effects reais** já existentes em `tormenta20.*` e `t20-extras.melhorias-encantos-extras` (com fallback para o catálogo local).
  - **Hyperlinks (`@UUID`):** busca instantânea em todos os compêndios (`tormenta20.*` + `t20-extras.*`) para copiar ou inserir `@UUID[...]{Nome}` direto na descrição.
  - **Verificador & Corretor de Imagem (`img`) + Validador:** testa se a imagem atual carrega (`HEAD`), busca candidatas com extensão trocada (`.webp`/`.png`/`.jpg`/`.jpeg`) ou nome pré-padronização na pasta `modules/t20-extras/img/Icones` e valida campos de Itens, Active Effects e Ameaças (ND, PV, Defesa, Token e ataques).
- **Sincronização Dinâmica Ficha ↔ Token (`t20-extras.sincronizarTokens`):** sincroniza automaticamente Nome, Sentidos (*Visão no Escuro*, *Visão na Penumbra*, *Percepção às Cegas*), Tamanho (`0.5` a `4` quadrados) e Movimento Terrestre padrão (`movementAction = "walk"` no Foundry v14) para Personagens e Ameaças/NPCs.
- **Assistente de Mapas / Cenas T20 (`SceneConfig` — exclusivo do Mestre):** lê as dimensões reais da imagem de fundo, calcula grid quadrado proporcional em `1,5m`/quadrado (por colunas ou presets `70/100/140/200 px`) e aplica presets de iluminação/visão (*Dia*, *Entardecer*, *Noite*, *Masmorra*, *Taverna*).
- **Rolagem & Configurador Interativo de Tesouros (`treasure-roller.mjs` / `treasure-app.mjs` — exclusivo do Mestre):**
  - Acoplado ao cabeçalho de fichas de Ameaça (`npc`) e Baú (`simple`) e acessível via API (`ParasitaAleatorio.tesouro()`), detectando automaticamente `system.attributes.nd` e `system.detalhes.tesouro` (*Nenhum*, *Metade*, *Padrão*, *Dobro*).
  - Implementa todas as tabelas oficiais do Cap. 8 (`Tabela 8-1` a `8-15`, ND `1/4` a `20`, modificadores `+%` e `2D`, Riquezas, Diversos, Equipamentos, Melhorias + Materiais Especiais `1d6`, Poções, Encantos, Itens Específicos e Acessórios Menores/Médios/Maiores) + **Regra Oficial de Fabricação de Poções** (T20 p. 333: `T$ 30 × PM²`, `CD 20 + PM`).
  - Mescla em tempo real com os compêndios configurados e itens do Mundo; cada item rolado (ou adicionado manualmente) pode ter **Item Base**, **Melhorias (0–4)** e **Encantos (0–3)** escolhidos ou re-rolados individualmente, gerando o item pronto com preço atualizado e **Active Effects Foundry v14 acoplados**.
  - Entrega individual ou em lote para o **Chat** (público/sussurro GM) ou direto na ficha de **Jogadores Ativos (Online)**, **Outros Personagens (Offline)** ou **NPCs/Baús**, além de compatibilidade direta com `tormenta20.tabelas-de-tesouro`.
- **Validação de Pré-requisitos & Heranças Automáticas de Feiticeiro:** valida atributos, nível total e nível de classe, perícias (`e`/`ou`/Ofícios), proficiências, círculo de magia e poderes requeridos tanto na Criação quanto na Subida de Nível (com opção de exibir poderes bloqueados mostrando exatamente o que falta). Na escolha de Feiticeiro, lista apenas as 4 linhagens base (*Dracônica*, *Feérica*, *Rubra*, *Abençoada*) e concede automaticamente a **Básica** (no Nv 1), **Aprimorada** (com *Herança Aprimorada*) e **Superior** (com *Herança Superior*).
- **Interface Limpa com Acordeões Colapsáveis:** seções organizadas em `<details>/<summary>` nativos com badges de contagem, tokens CSS consistentes, acessibilidade por teclado e respeito a `prefers-reduced-motion`.
- **Catálogo JSON completo (`data/`):**
  - `divindades.json`: 20 divindades maiores (*Básico* + *Deuses de Arton*) + seções separadas para Deuses Menores e Deuses Antigos/Mortos.
  - `origens.json`: 135 origens (*Básico*, *Heróis de Arton*, *Atlas de Arton* e *DB-233 Ubani*).
  - `classes_progressao.json`: 31 classes com 20/20 níveis (*Básico*, *Heróis de Arton* + variantes, *Frade* e *Místico*).
  - `classes_especiais.json`: regras de magias de classes conjuradoras e escolhas obrigatórias de classe (*Caminho do Arcanista* + 4 Linhagens base do Feiticeiro com herança automática, *Caminho do Cavaleiro*, *Bênção da Justiça*).
  - `racas_especiais.json`: catálogo extensível de raças com sub-escolhas, escolhas raciais genéricas (*Humano*, *Meio-Elfo*, *Lefou*, *Osteon*, *Kliren*, *Meio-Orc*), poderes desbloqueados na subida e magias raciais concedidas.
  - `prerequisitos_poderes.json`: **971 poderes** extraídos dos PDFs oficiais (*Básico*, *Heróis de Arton* e *Deuses de Arton*) com **506 pré-requisitos estruturados**.
  - `chaves_efeitos_t20.json`: 122 chaves oficiais de Active Effects do `tormenta20`, 72 Melhorias/Materiais Especiais e 92 Encantos.
  - `tesouros.json`: Tabelas `8-1` a `8-15` completas + regra de fabricação de poções + catálogo consolidado de melhorias/encantos/acessórios.

## Como instalar, fazer deploy e rodar testes

1. **Deploy automático (Windows PowerShell):** execute o script abaixo (usa `$env:LOCALAPPDATA` por padrão ou aceite `-Destino "<caminho>"`):
   ```powershell
   .\parasita_aleatorio\deploy_foundry.ps1
   ```
   *(Copia `scripts/`, `templates/`, `styles/`, `data/` e `assets/parasita_icon.webp` para `Data/modules/t20-extras/parasita_aleatorio/`, excluindo `build_catalog/` e `tests/`.)*
2. No `module.json` do `t20-extras`, adicione apenas `esmodules` e `styles` (sem mexer em `packs`):
   ```json
   "esmodules": [
     "parasita_aleatorio/scripts/main.mjs"
   ],
   "styles": [
     "parasita_aleatorio/styles/parasita.css"
   ]
   ```
3. *(Opcional)* Crie uma Macro Script em `packs/macros-extras` com o conteúdo de `parasita_aleatorio/macro_launcher.js`.
4. Recarregue o mundo no Foundry VTT v14 (`F5`).
5. **Rodar a suíte de testes unitários (Node.js):**
   ```powershell
   npm test
   ```
