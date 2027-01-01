# ParasitaAleatório (`parasita_aleatorio/`)

Suite completa de automação e produtividade para **Tormenta 20 (v1.6.7)** no **Foundry VTT v14**, acoplada às fichas do sistema sem modificar o `tormenta20` nem alterar compêndios. Unifica os compêndios oficiais (`tormenta20.*`), o módulo **`t20-extras`**, outros compêndios configurados e os documentos do Mundo.

---

## Principais Módulos e Recursos

### 1. Assistente de Personagem (`wizard-app.mjs` / `wizard.hbs`)
- **Dois formatos na Criação (Nível 1):** **Passo a Passo Guiado** (6 etapas com *Anterior / Próximo*: *1. Atributos*, *2. Raça*, *3. Origem*, *4. Classe & Perícias*, *5. Divindade*, *6. Equipamento & Resumo*) ou **Modo Livre** (todas as seções na mesma tela), com pesquisa dinâmica e autocomplete em todas as listas.
- **Nome & Tabelas de Personagens (Tab. 1-24 a 1-29 + Escudo do Mestre):** digite o nome manualmente ou role nas tabelas mescladas (*Heróis de Arton* `1d100` + *Escudo do Mestre* `1d20`/`1d10`/`1d8`, incluindo a regra oficial de 2 rolagens `1d10 + 1d10` para **Epítetos Lefou**), além de rolar **Aparência (1-25)**, **Trejeitos (1-26)**, **Objetivos (1-27)**, **Montarias/Mascotes (1-28)** e **Guildas/Bandos (1-29)** e salvar na biografia.
- **Definindo seus Atributos:** Compra por **Pontos** (Tabela 1-1: 10 pts padrão ou 5/15 pts), **Rolagem Padrão (`4d6kh3`)**, **Rolagem Épica Simplificada (`1d6-2`)** e opções de *Heróis de Arton* (*Clássica 3d6*, *Épica 3d6kh2+6*, *Valkaria 8+7d6*, *Khalmyr* e *Nimb 7d20kh6* — ativáveis por **checkbox individual** em Regras Opcionais), com **validação automática de soma mínima (`≥ 6`) no Chat**, **persistência dos valores rolados na ficha** (`flags.t20-extras.atributosRolados`) para distribuir depois e alocação livre sem duplicar atributos.
- **Regras Opcionais da Campanha (`regras-opcionais.mjs`):** menu exclusivo do Mestre com presets de Estilo de Jogo (*Tática*, *Épica*, *Velha Guarda*), sincronização automática bidirecional com as **9 settings nativas do `tormenta20`** (`openRaces`, `lightFinesseWeapons`, `progressiveDefense`, `lancinatingVersion`, `carryWeight`, `currencyWeight`, `equipmentSlots`, `automaticManaSpend`, `showFoeDc`) e trava automática de visibilidade (`itemPermitidoPorRegrasOpcionais`): itens, poderes e painéis de regras extras só aparecem quando sua regra opcional está ativa (cobrindo **Raças Abertas**, **Devoções Abertas**, **Complicações**, **Idades Variadas**, **Objetivos Heroicos**, **Papéis no Grupo**, **Culinária Avançada**, **Domínios**, **Exploração de Masmorras**, **Itens Inteligentes**, **Maldições** e **Recursos Naturais**).
- **Raças Especiais & Magias Raciais:** suporte declarativo a **Golem** (base vs. expandido com Chassi, Fonte de Energia, Tamanho, *Propósito de Criação* e *Maravilha Mecânica* no *Chassi Mashin*), **Kallyanach**, **Kobolds** (incluindo sub-escolhas de *Talentos do Bando*: **Diferentão** → 1 Poder de Classe com pré-requisitos e **Ex-Familiar** → 10 Familiares básicos de Arcanista com `ActiveEffect` v14), **Vampiro** (incluindo **Resquícios da Outra Vida**: raça anterior humanoide/monstro + 1 habilidade racial + categoria de tamanho se ≠ Médio + cadeia completa de *Talentos do Bando*), **Duende** (5 passos + `2d6` Dons), escolhas genéricas (*Humano Versátil*, *Meio-Elfo Ambição Herdada*, *Lefou*, *Osteon*, *Kliren*, *Meio-Orc*) e magias raciais (*Qareen*, *Sereia/Tritão*, *Sílfide*, *Dahllan*).
- **Validação de Pré-requisitos & Heranças Automáticas:** valida atributos, nível total e de classe, perícias (`e`/`ou`/Ofícios), proficiências, círculo de magia e poderes requeridos na Criação e na Subida de Nível. Para Feiticeiro, exibe apenas as 4 linhagens base (*Dracônica*, *Feérica*, *Rubra*, *Abençoada*) e concede automaticamente *Básica*, *Aprimorada* e *Superior*.
- **Subida de Nível, Multiclasse & Distinções:** evolui 1 ou mais níveis respeitando o limite exato de poderes/magias do intervalo, multiclasse com `system.inicial = false`, **Duplo Feérico**, **Alma Livre** e **Distinções** (adicionando a Marca `🔖` automaticamente).
- **Idempotência + Clear (Limpar) / Reset Completo:** soma `+1` em itens físicos repetidos, registra histórico em `flags.t20-extras.parasitaHistorico` para reversão cirúrgica ou reset completo (Nível 0).
- **Observador Ao Vivo do Assistente (`wizard-monitor.mjs` / `wizard-monitor.hbs`):** permite ao Mestre acompanhar em tempo real (via socket `wizardLiveSync`) as escolhas que cada jogador faz no Assistente de Criação ou Subida de Nível.

### 2. Inspetor Universal (`inspector-app.mjs` / `inspector.hbs`)
Acoplado no cabeçalho de **Active Effects**, **Itens/Poderes/Magias/Armas/Equipamentos/Consumíveis**, **Ameaças (NPCs)** e **Diários (`JournalEntry`)** (jogadores donos de armas/equipamentos têm acesso direto à aba *Superiores & Encantos*):
- **Aba Active Effects:**
  - **Efeitos Existentes no Documento:** lista todos os efeitos já presentes no Item/Ator com botões **Editar** (carrega tudo no editor abaixo para atualizar sem duplicar), **Duplicar** e **Excluir**.
  - **Construtor v14 (`type: "base"`):** 4 tipos oficiais (*Efeito Passivo*, *Efeito Temporário*, *Efeito de Uso (`onuse`)* e *Efeito de Uso Temporário*), custo em PM (aceitando **valores negativos**, ex.: `-1 PM`), modo **`Custom`** (selecionado automaticamente para `passos`), chave **`roll`**, todas as **RDs** pesquisáveis por `RD`, deslocamentos em português, sugestões de valores por chave e atalho **Ignorar PDA** (incluindo deslocamento).
  - **Itens Específicos & Grupos (para Efeitos de Uso):** busca deduplicada de A a Z cobrindo todas as **29 perícias oficiais**, magias, poderes, armas, equipamentos e consumíveis + campo de **pesquisa de grupos** com atalhos prontos para **Testes de Resistência**, **Perícias por Atributo** (inclusive *Carisma exceto Intimidação*), **Perícias com PDA**, **Magias de 1º Círculo com Truque**, **Todas de 1º Círculo** e grupos de armas/escudos/esotéricos.
  - **Script ao Usar / Ativar este Efeito:** acopla qualquer **Preset** (ex.: *Aplicar Passos em todos os dados rolados*), **Macro de script do Mundo** ou código JS customizado em `flags.t20-extras.effectScript`.
- **Aba Superiores & Encantos:** até 4 Melhorias/Materiais Especiais, até 3 Encantos filtrados pelo tipo do item e **até 3 Maldições (Itens Amaldiçoados — 15 de Armas + 17 Vestíveis, sempre liberadas para o GM)**, com cálculo de preço/CD e importação/criação dos Active Effects reais de `tormenta20.*`, `t20-extras.melhorias-encantos-extras` e `maldicoes_t20.json`.
- **Aba Texto (`@UUID`):**
  - Exibe o texto editável do documento (com seletor de página para `JournalEntry`) para posicionar o cursor ou **selecionar um trecho** onde o hyperlink será inserido (substituindo o trecho selecionado como rótulo do link).
  - Botão **Buscar Seleção** + busca sob demanda (sem despejar toda a base ao abrir) em **Itens, Poderes, Magias, Ameaças, Diários (`JournalEntry`) e Páginas (`JournalEntryPage`, inclusive conteúdo textual)** + filtro **Magias: 1º Círculo com Truque**.
  - Botão **Abrir** em cada resultado para inspecionar a ficha/página antes de **Copiar** ou **Inserir**.
- **Aba Imagem & Validação:** verifica carregamento (`HEAD`), busca recursivamente imagens correspondentes (`.webp`/`.png`/`.jpg`/`.svg`) com decodificação segura de URL e similaridade de nome em `modules/t20-extras/img/`, valida campos de Itens/Efeitos/Ameaças e oferece sincronização instantânea de Token.
- **Aba Script (GM, em Itens — `item-script.mjs`):** edita, testa e salva scripts JS (`flags.t20-extras.itemScript`, retrocompatível com `flags.item-script-para-tormenta-20.script`) executados após `item.roll()` via `libWrapper` (ou fallback seguro), incluindo presets prontos como **Aplicar Passos (+1 / -1) em todos os dados rolados**.
- **Aba Nomes & Tabelas (GM, em Atores/NPCs):** digita ou rola nomes nas tabelas mescladas (*Heróis* 1-24/1-28/1-29 + *Escudo do Mestre*), rola perfil completo (Aparência/Trejeito/Objetivo), aplica na ficha + Token e salva traços na biografia.

### 3. Rolador & Configurador de Tesouros (`treasure-roller.mjs` / `treasure-app.mjs`)
- Acoplado às fichas de Ameaça (`npc`) e Baú (`simple`), além de `ParasitaAleatorio.tesouro()` e `ParasitaAleatorio.rolarTesouroCombate()`.
- Tabelas `8-1` a `8-15` completas (`ND 1/4` a `20`), modificadores `+%` e `2D`, regra oficial de fabricação de poções (`T$ 30 × PM²`, `CD 20 + PM`), pool completo com compêndios + Mundo, configuração interativa de **Item Base**, **Melhorias (0–4)** e **Encantos (0–3)** com Active Effects v14 acoplados.
- Entrega individual ou em lote para o **Chat**, ficha de **Jogadores Ativos / Offline / Baús**, colocação interativa de **Baú de Tesouro no Mapa** (com troca automática de ícone fechado ↔ aberto e saque via `ParasitaBauApp`) e botão **Dividir Moedas** (igual ou proporcional, integrado ao *Monk's TokenBar*).

### 4. Utilitários de Mesa, Dock Flutuante, Hooks Nativos v14 & Transformação
- **Utilitários de Mesa (`t20-utilities.mjs` / `t20-utilities.hbs`):**
  - **Condições T20 (33 oficiais)**, **Descanso** (com detecção de itens de descanso e opção individual/grupo), **Sangrando & Confuso**, **Iniciativa Única** (por tipo ou todos os inimigos, compactando o Carrossel), **Minhas Convocações** (para jogadores com aliados/invocações) e **Hostilidades** (controle rápido de disposição `+1 / 0 / -1 / -2` na cena).
  - **Transformação com Perfis & Personalização (`token-transform.mjs`):** troca dinâmica de token com preservação do original, perfis salvos por personagem (criação/edição liberada mesmo sem token selecionado), presets T20 (*Forma Selvagem*, *Forma de Dragão*, *Metamorfose*, além de 6 perfis de animais prontos: **Vaca**, **Macaco**, **Cachorro**, **Lhama**, **Coelho** e **Ovelha**), escala, opacidade, tint, espelhamento, visão/luz e bônus mecânicos via Active Effect.
- **Dock Flutuante (`parasita-dock.mjs`) & Hooks Nativos (`foundry-hooks.mjs`):** barra retrátil separada em grupos *Player* (contextualizado) e *GM*, faixas independentes de tokens ativos (*NPCs/Aliados* e *Ameaças em Combate* sincronizados com o *Monk's TokenBar*), agrupamento de ícones de condições (`token-effects-cluster.mjs`), botões contextuais na **Token HUD**, alertas de turno em combate (`combatTurn`/`combatRound`), **auto-seleção geométrica de alvos em `MeasuredTemplate`** (`createMeasuredTemplate` — círculo, cone, linha e retângulo), **barra rápida de Dano / Metade / Com RD / Curar** em `ChatMessage` (`renderChatMessageHTML`), botões de cabeçalho unificados em `character`/`npc`/`bases` (Skins), `simple` (Loja/Baú), `magia` (Preview Engenhoca) e `RollTableConfig`, disposição padrão em `preCreateActor` e data do **Calendário de Arton** na tela de pausa (`renderGamePause`).

### 5. Campanha, Erratas Oficiais T20, Manutenção QA & Distinções
- **Erratas Oficiais T20 (`errata-manager.mjs` / `data/erratas_t20.json`):** catálogo com **193 erratas** (v1.1 Nov/2026). Exibe alerta **`! Errata T20`** na barra superior de itens do sistema base com errata pendente e integra a **Fila QA** de `t20-extras` em *Manutenção QA*.
- **Ferramentas de Campanha, Regras Core & Manutenção QA (`campaign-tools.mjs`, `core-rules-engine.mjs`, `effect-repair.mjs`, `effect-qa-queue.mjs`, `distinction-tracker.mjs`):**
  - Gerenciador de Regras Opcionais, Contador de Poderes de Distinção, **Lista pesquisável de Regras de T20** no Escudo GM, auto-correção/reimportação de efeitos em compêndios via **Fila QA Autofix (`effect-qa-queue.mjs` + `data/fila_qa_efeitos_autofix.json`)** (incluindo **`1c. Upgrades Faltantes (Fila QA)`** para aplicar automaticamente materiais especiais, melhorias e encantos ausentes em `system.upgrades`, além da auto-configuração de **Cômodos & Mobílias de Bases**), construtor de **Golpe Pessoal** (`golpe-pessoal.mjs`), **Encontros & Perigos (`hazard`)** (`encounter-roller.mjs`) e **Nova Ficha** (`new-actor-app.mjs`, criando `character` com a ficha padrão **`t20-extras.ParasitaActorSheet`**).
  - **Aba Regras Core T20 (`core-rules-engine.mjs`):** Testes Estendidos, Fabricação/Ofício & Alquimia, Doenças & Venenos (incluindo *Coriza e Espirros — Fadas*, Deuses p. 289), Viagem/Terreno/Ritmo de Marcha, Manobras de Combate & Modificadores Táticos, Veículos, Templates de Criatura, Chefes Finais (*Bestiário*, p. 179), Tabelas de Críticos & Falhas Críticas (*Combate Avançado*) e Obrigações & Restrições (O&R) das 20 Divindades Maiores.
- **Assistente de Base & Domínio (`base-dominio-app.mjs` / `base-dominio.hbs`):** acoplado diretamente à ficha de **Base** (`actor.type === "bases"`), validando Porte, limite de Cômodos/Mobílias, Segurança e sincronizando `ActiveEffects` aos Residentes (`grantedFromBase`). Quando a regra opcional **Domínios** está ativa, libera Nível, Terreno, Popularidade, Tesouro (LO), Fortificações, adição em 1 clique das **80 Construções de Domínio**, **Turno Completo de Domínio** e **Guerra em Massa**.

### 6. Calendário de Arton, Montaria Leve, Token Sync & Assistente de Cenas (FXMaster)
- **Calendário de Arton (`arton-calendar.mjs` / `calendario_arton.json`):** 12 meses de 30 dias + 3 **Dias de Nimb** intercalares (sem avançar o dia da semana), 10 feriados oficiais, 7 dias da semana artoniana, 4 estações, 8 fases da Lua e sincronização opcional de `environment.darknessLevel` (`ParasitaAleatorio.calendario()`).
- **Montar / Seguir Token Leve (`token-mount.mjs`):** vincula passageiro à montaria/veículo em `flags.t20-extras.montadoEm` centralizando o menor em cima do maior (`ParasitaAleatorio.montar()`).
- **Sincronização Dinâmica Ficha ↔ Token (`token-sync.mjs`):** sincroniza Nome, Imagem, Sentidos (*Escuro*, *Penumbra*, *Percepção às Cegas*), Tamanho e `movementAction = "walk"` (Foundry v14).
- **Assistente de Mapas / Cenas (`scene-assistant.mjs` / `scene-regions.mjs`):** calcula grid quadrado proporcional em `1,5m`/quadrado, aplica presets de iluminação, integra o **Gambit's FXMaster** (presets temáticos T20 + painel categorizado em 3 colunas) e cria **Scene Regions nativas do Foundry v14** (*Área de Tormenta*, *Terreno Difícil*, *Perigo: Incêndio/Chamas*, *Escuridão Mágica*).
- **Evoluções Foundry VTT v14:** **Keybindings nativos** (`Alt+P` Wizard, `Alt+U` Utilitários, `Alt+K` Calendário, `Alt+M` Montar, `Alt+G` Campanha/Escudo), **Socket multiplayer** (`parasita-socket.mjs`, canal `module.t20-extras`) e **internacionalização** (`lang/pt-BR.json`).

### 7. Integrações Opcionais (`integrations.mjs` / `quick-insert-journals.mjs`)
Todas degradam de forma segura caso algum módulo esteja desativado:
- **Monk's TokenBar (`monks-tokenbar`):** divisão justa de moedas (`1 TO = 10 T$ = 100 TC`) entre o grupo (`ParasitaAleatorio.dividirMoedas(...)`), deduplicação com o Dock e atalho `ParasitaAleatorio.pedirTeste("perc", 15)`.
- **Carousel Combat Tracker (`combat-tracker-dock`):** captura snapshot das ameaças ao encerrar combate (`deleteCombat`), exibe botão direto de tesouro/baú no card e compacta grupos na Iniciativa Única.
- **Monk's Active Tiles (`monks-active-tiles`):** registra ação customizada **`ParasitaAleatório: Rolar Tesouro T20`** (`parasita-rolar-tesouro`) em `setupTileActions`.
- **Quick Insert (`quick-insert`):** injeta busca em páginas e subtítulos de **Journals** (`quick-insert-journals.mjs`).
- **Dice So Nice (`dice-so-nice` — `dice-so-nice-t20.mjs`):** configurador de dados 3D acessível pelo cabeçalho da ficha (`Dados 3D`), pelo seletor de Skins ou por `ParasitaAleatorio.dados3d()`, com **sincronização automática com a Skin da Ficha** (derivando cores com contraste WCAG, material e textura temáticos para qualquer uma das 70 Skins + Skin Customizada), preview ao vivo e botão **Rolar d20 de Teste 3D**.

### 8. Skins, Molduras Unificadas, Ficha Parasita & Landing Page (`t20-skins.mjs`, `skins-catalog.mjs`, `parasita-actor-sheet.mjs`, `parasita-sheet-helpers.mjs`, `landing-page-builder.mjs`)
- **70 Skins T20 + Skin Customizada (22 Paletas Teoria das Cores):** Padrão do Sistema, Carta Oficial T20, Temas Clássicos (*Rubi da Tormenta*, *Obsidiana & Ouro*, *Pergaminho de Arton*, *Palácio de Prata Líquida*, *Lorde dos Mistérios*), **19 Papéis de Parede & Jogos** (*Ravenswatch*, *Hollow Knight*, *Astrolábio Carmesim*, *Filtro dos Sonhos Lunar*, etc.), **19 Cartas de Classes & Caminhos** (incluindo Bruxo, Feiticeiro e Mago), **4 Fichas Estilizadas** e **20 Deuses Maiores** (com Símbolo Sagrado `.webp` transparente no fundo). Suporta upload de imagem local salva no mundo ou seleção via FilePicker.
- **30 Molduras SVG Unificadas (`assets/landing/moldura/frame_overlay_*.svg`):** compartilhadas 1-para-1 entre **Fichas** e **Cartas da Landing Page**, com **Seletor Visual em Grade** (busca + miniaturas reais) e aplicação via **CSS 9-Slice (`border-image`)** nas fichas para manter os 4 cantos proporcionais sem distorção nem sobreposição sobre atributos/botões/perícias.
- **Landing Page, Carrossel de Cartas & Base Interativa (`landing-page-builder.mjs`):** cria cena widescreen (*FundoDeTela-Tormenta-Desktop*) com até **5 cartas clicáveis** no mapa (template único `card_template_t20_side.svg` + máscaras PixiJS v8 + rotação e edição global ou por carta exclusiva do GM, com **atualização dinâmica de molduras `herdar_ficha`** sincronizada automaticamente com a ficha do player via `updateActor`/socket), persistência automática em `t20-extras.landingPageConfig`, construtor interativo de cômodos (Tile + Paredes com Porta + Luz, com rotação 0°/90°/180°/270° e pré-visualização no canvas) e integração com **FA Nexus**, **FA Battlemaps** e **Baileywiki**.
- **Grupos de Jogadores (`party-groups.mjs`), Loja, Baú, Roubo & Trocas (`item-piles-t20.mjs`) e Calculadora de ND RT20 (`encounter-roller.mjs`):** gerenciamento de **Grupos de Players** pelo GM (membros PJs, Baú do Grupo e Base/Domínio), toggle global **Loja Ativa/Desativada** (liberando o botão rápido **Vender** no Inventário da Ficha Parasita e o atalho exclusivo de Loja no Dock dos Players), **regras oficiais de Comunidades T20** (Livro Básico Cap. 6, p. 271–273: **Aldeia**, **Vila**, **Cidade** e **Metrópole** com limite de preço e rolagem automática de caixa da região), **Lojista Padrão**, **Cartão do Vendedor** (imagem, nome, saldo oculto para players com opção do GM de revelar e caixa com regras de venda), **estoque em caixa contraível filtrável por categoria** (`Armas`, `Armaduras`, `Equipamentos`, `Consumíveis`, `Tesouros` + busca), transferência real na venda (player → lojista somando `qtd` e debitando caixa) com log padronizado no chat (`<player> vendeu|comprou|trocou ...`), bloqueio de auto-venda/auto-compra, **Roubo/Furto** restrito a **Ladinagem treinada** e alvos ativos, **Troca** restrita a **PJs ativos na cena**, e ajuste dinâmico de ND por número de jogadores (1–12).

### 9. UI Responsiva & Preservação de Acordeões (`parasita.css` / `skins.css` / `ui-helpers.mjs`)
- Todas as janelas `ApplicationV2` declaram `scrollable: [".parasita-scroll"]`, usam `@container parasita`, contenção `max-height: 90vh`, `min-height: 0`, contraste WCAG (temas Escuro e Claro), ícone `parasita_icon_sm.webp` exclusivo na `.window-header` e `preservarEstadoAcordeoes(app)` para manter cada `<details>` aberto ou fechado entre re-renders.

---

## Catálogos JSON (`data/` — 19 arquivos)
| Arquivo | Conteúdo |
| :--- | :--- |
| `divindades.json` | 20 divindades maiores (*Básico* + *Deuses de Arton*) + **60 Deuses Menores** (*Guia de Deuses Menores*, com status divino, energia, arma preferida, símbolo sagrado e seus 60 poderes concedidos) + seção para Deuses Antigos/Mortos. |
| `origens.json` | 135 origens (*Básico*, *Heróis de Arton*, *Atlas de Arton* e *DB-233 Ubani*). |
| `classes_progressao.json` | 31 classes com progressão completa 20/20 níveis (*Básico*, *Heróis* + variantes, *Frade*, *Místico*). |
| `classes_especiais.json` | Regras de magias de conjuradores e escolhas obrigatórias de classe (incluindo as 4 Linhagens base do Feiticeiro). |
| `racas_especiais.json` | Sub-escolhas de raças especiais (*Golem*, *Kallyanach*, *Kobolds*, *Vampiro*, *Duende*, *Humano*, *Meio-Elfo*, etc.) e magias raciais. |
| `prerequisitos_poderes.json` | 971 poderes oficiais com 506 pré-requisitos estruturados. |
| `chaves_efeitos_t20.json` | Chaves oficiais de Active Effects (incluindo `roll`, `passos`, todas as RDs e deslocamentos), 72 Melhorias/Materiais e 92 Encantos. |
| `tesouros.json` | Tabelas `8-1` a `8-15` (ND `1/4` a `20`), fabricação de poções e catálogo consolidado de tesouros. |
| `calendario_arton.json` | 12 meses artonianos, 7 dias da semana, 3 Dias de Nimb, 10 feriados e 8 fases lunares. |
| `nomes.json` | Tabelas `1-24` a `1-29` de *Heróis de Arton* mescladas com *Escudo do Mestre* (12 raças + Epítetos Lefou + 5 tabelas extras `1d100`). |
| `encontros_ameacas.json` | Catálogo unificado de Ameaças, NPCs, Aliados e Familiares com filtros dinâmicos por ND, tipo, região e bioma. |
| `perigos.json` | Perigos Complexos (`hazard`) e Perigos Diversos oficiais de Tormenta 20. |
| `tipos_criaturas_t20.json` | Parâmetros oficiais de criação de ameaças (3 papéis × 24 NDs) e traços automáticos por tipo/subtipo (Lefeu, Construto, Morto-Vivo, etc.). |
| `erratas_t20.json` | 193 erratas oficiais de Tormenta 20 (v1.1 Nov/2026) para detecção de pendências na base e fila QA. |
| `maldicoes_t20.json` | 32 Maldições oficiais de Itens Amaldiçoados (15 de Armas + 17 de Armaduras, Escudos e Acessórios). |
| `bases_dominios.json` | Portes de Base, Terrenos/Popularidade de Domínio e 80 Construções de Domínio oficiais (*Heróis de Arton*). |
| `peregrinos_db234.json` | Regras de Peregrinos e Peregrinações, Usurpadores e os 60 Sítios Sagrados / Jornadas Espirituais com Mapa Numerado (*Dragão Brasil #234*). |
| `regras_campanha_t20.json` | Tabelas e parâmetros de campanha consumidos por `campaign-calculators.mjs` e `distinction-tracker.mjs`. |
| `fila_qa_efeitos_autofix.json` | Fila enxuta de patches de `ActiveEffects` v14 e ativações de PM gerada por `qa_assets/gerar_fila_qa_efeitos.py` e consumida por `effect-qa-queue.mjs`. |

### Módulos Auxiliares & Automações Ativas (`scripts/`)
- **Drop Rápido no Mapa (`quick-drop.mjs`):** arraste qualquer Pasta de Atores direto no canvas (ou no Assistente de Cena) para soltar todos os tokens em formação (*Grade*, *Linha*, *Círculo*, *Empilhado*) + posicionamento 1-clique no mapa (estilo Baú) para Regiões Táticas, *Armadilha Oculta (T20)* e Luzes/Escuridão.
- **Aprimoramentos Dinâmicos de Magias (`spell-enhancements.mjs`):** injeta e sincroniza automaticamente aprimoramentos extras válidos por ficha de personagem (*Conjurar Mortos-Vivos* para Arcanos / Devotos de Arsenal / Sszzaas, *Flecha Explosiva*, *Magia Venenosa*, *Proeminência Solar*, *Resistência à Tormenta*).
- **Menus Especiais & Deuses Menores (`special-menus.mjs`):** *Ingredientes Monstruosos* na aba Culinária, *Menu do Mutagenista & Biochoque*, *Menu do Ritual do Lich* com checklist persistido de 9 etapas, e painel *Jogando como um Deus Menor — Status Divino (1–5) & Rolador de Desafios Divinos (`1d10 + Status Divino`)*.
- **Combate, Auras & Visão:** `t20-auras-dot.mjs` (auras e dano contínuo por turno), `t20-combat-automations.mjs` (automações de combate T20) e `t20-vision.mjs` (regras de visão/iluminação).
- **Auditoria, Importação & Utilitários Internos:** `sheet-config-app.mjs` (Configurador & Raio-X Editável da Ficha via Parasita: atributos rolados/fixos/escolhidos, origem de perícias, tipo de criatura, recursos e histórico), `ficha-auditoria.mjs` (auditoria da ficha do jogador), `fichas-nimb-tools.mjs` (importador de JSON do Fichas de Nimb), `parasita-sheet-helpers.mjs` (funções puras de perícias, carga/PDA, divisórias de poderes por origem/nível e seções táticas da Ficha Parasita com Modo Lixeira em lote), `effect-qa-queue.mjs` (ciclo de importação, aplicação de patches e devolução da Pasta QA), `wizard-monitor.mjs` (Observador Ao Vivo do Assistente para o GM), `party-groups.mjs` (Grupos de Players & Loja da Campanha), `dice-so-nice-t20.mjs` (integração 3D Dice So Nice com Skins), `campaign-calculators.mjs` (calculadoras de campanha), `campaign-groups-ui.mjs` (UI de Grupos de Players & Loja), `campaign-divine-ui.mjs` (UI de Peregrinações DB 234 & Status Divino), `upgrades-audit.mjs` (auditoria de melhorias/encantos), `item-choices-hooks.mjs` (escolhas de itens), `effect-recipes.mjs` (receitas de ActiveEffects), `inspector-helpers.mjs`, `name-generator.mjs` e `text-utils.mjs`.

---

## API Global (`ParasitaAleatorio` e `game.modules.get("t20-extras").api`)
- `ParasitaAleatorio.abrir(actor)` — abre o Wizard de Criação / Subida de Nível.
- `ParasitaAleatorio.inspetor(doc, opcoes)` — abre o Inspetor Universal em qualquer documento.
- `ParasitaAleatorio.cena(scene)` — abre o Assistente de Mapas / Cenas.
- `ParasitaAleatorio.tesouro(actor)` — abre o Rolador & Configurador de Tesouros.
- `ParasitaAleatorio.rolarTesouroCombate(combat)` — abre o Rolador preenchido com o tesouro consolidado do combate atual ou recém-encerrado.
- `ParasitaAleatorio.calendario()` — abre o Calendário de Arton.
- `ParasitaAleatorio.montar()` — monta/desmonta os tokens selecionados.
- `ParasitaAleatorio.dividirMoedas(atores, moedas)` — divide `TO`/`T$`/`TC` igualmente entre o grupo.
- `ParasitaAleatorio.pedirTeste(sigla, cd, atores)` — solicita teste de perícia via *Monk's TokenBar*.
- `ParasitaAleatorio.sincronizarToken(actor)` — sincroniza Ficha ↔ Token imediatamente.
- `ParasitaAleatorio.integracoes()` — retorna o status dos módulos integrados ativos.

---

## Deploy & Testes
1. **Deploy automático (Windows PowerShell):**
   ```powershell
   .\parasita_aleatorio\deploy_foundry.ps1
   ```
   *(Usa `$env:LOCALAPPDATA` por padrão ou `-Destino "<caminho>"`, copiando apenas os arquivos de runtime para `Data/modules/t20-extras/parasita_aleatorio/`.)*
2. No `module.json` do `t20-extras`, mantenha `esmodules` e `styles`:
   ```json
   "esmodules": [
     "parasita_aleatorio/scripts/main.mjs"
   ],
   "styles": [
     "parasita_aleatorio/styles/parasita.css",
     "parasita_aleatorio/styles/skins.css"
   ]
   ```
3. Recarregue o mundo no Foundry VTT v14 (`Ctrl + F5`).
4. **Suíte automatizada de testes (Node.js — 203 testes):**
   ```powershell
   npm test
   ```
