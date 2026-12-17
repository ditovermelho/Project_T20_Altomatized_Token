# ParasitaAleatório (`parasita_aleatorio/`)

Assistente de Criação de Personagem (Nível 1) e Subida de Nível / Multiclasse acoplado às fichas oficiais do sistema **Tormenta 20 (v1.6.7)** no **Foundry VTT v14**, unificando os compêndios oficiais (`tormenta20.*`) com o módulo **`t20-extras`** sem modificar o sistema nem alterar compêndios.

## Recursos
- **Game Settings (`t20-extras.parasitaAtivo` + Menu de Regras Opcionais):** Mestre pode ativar/desativar o assistente e configurar todas as **Regras Opcionais da Campanha** (*Heróis de Arton*, p. 280–328), com presets de Estilo de Jogo (*Tática*, *Épica*, *Velha Guarda*) e sincronização automática com as 4 settings nativas do `tormenta20` (`openRaces`, `lightFinesseWeapons`, `progressiveDefense`, `lancinatingVersion`).
- **Dois modos na Criação (Nível 1):** o jogador escolhe entre **Passo a Passo Guiado** (6 etapas com *Anterior / Próximo*: *1. Atributos*, *2. Raça*, *3. Origem*, *4. Classe & Perícias*, *5. Divindade*, *6. Equipamento & Resumo*) ou **Modo Livre** (todas as seções na mesma tela), com pesquisa instantânea em todas as listas.
- **Definindo seus Atributos:** suporta compra por **Pontos** (Tabela 1-1: 10 pts padrão, ou 5/15 pts), **Rolagem Padrão (`4d6kh3`)**, **Rolagem Épica Simplificada (`1d6-2`)** e as opções de *Heróis de Arton* (*Clássica 3d6*, *Épica 3d6kh2+6*, *Valkaria 8+7d6*, *Khalmyr* e *Nimb 7d20kh6*), com envio automático da rolagem no Chat e reversão segura via **Limpar (Clear)**.
- **Regras Opcionais integradas ao Assistente:** quando ativas no Menu da Campanha, exibe automaticamente **Raças Abertas**, **Devoções Abertas**, **Complicações** (+1 Poder Geral extra), **Idades Variadas** (7 faixas etárias + *Morte por Velhice*), **Objetivos Heroicos** e **Papéis no Grupo**.
- **Raças Especiais e Magias Raciais:** suporte declarativo a sub-escolhas de **Golem** (Chassi, Fonte de Energia, Tamanho, *Propósito de Criação* no lugar de Origem e *Maravilha Mecânica* para *Chassi Mashin*), **Kallyanach** (*Bênção de Kallyadranoch*), **Kobolds** (*Talentos do Bando*), **Vampiro** (*Bênçãos Vampíricas* + *Perda da Humanidade*), **Duende** (5 passos + rolagem opcional `2d6` para Dons) e magias raciais (**Qareen**, **Sereia/Tritão**, **Sílfide**, **Dahllan**).
- **Cruzamento de Classes e Distinções:** suporte a **Duplo Feérico** (habilidade obrigatória de 1º nível de outra classe), **Alma Livre** (libera poderes da classe escolhida na Subida de Nível) e **Distinções** listadas pelo nome limpo (adicionando a Marca `🔖` automaticamente).
- **Subida de Nível & Multiclasse (Regras T20):** evolui 1 ou mais níveis da classe atual ou adiciona multiclasse com `system.inicial = false` (PV de nível subsequente, PM somado, sem perícias/proficiências extras), filtrando rigorosamente os poderes elegíveis e separando itens mágicos/artefatos dos equipamentos mundanos iniciais.
- **Idempotente + Clear (Limpar) + Log no Chat:** nunca duplica poderes (e soma `+1` na quantidade de itens físicos repetidos), registra histórico em `flags.t20-extras.parasitaHistorico` para o botão **Limpar (Clear)** reverter com segurança apenas o que o Parasita aplicou, e envia resumo ao chat para o Mestre.
- **Catálogo JSON completo (`data/`):**
  - `divindades.json`: 20 divindades maiores (*Básico* + *Deuses de Arton*) + seções separadas para Deuses Menores e Deuses Antigos/Mortos.
  - `origens.json`: 135 origens (*Básico*, *Heróis de Arton*, *Atlas de Arton* e *DB-233 Ubani*).
  - `classes_progressao.json`: 31 classes com 20/20 níveis (*Básico*, *Heróis de Arton* + variantes, *Frade* e *Místico*).
  - `classes_especiais.json`: regras de magias de classes conjuradoras (Arcanista, Necromante, Bardo, Magimarcialista, Clérigo, Usurpador, Frade, Druida, Ermitão, Místico) e escolhas obrigatórias de classe (*Caminho do Arcanista* + *Linhagem*, *Caminho do Cavaleiro*, *Bênção da Justiça*).
  - `racas_especiais.json`: catálogo extensível de raças com sub-escolhas, poderes desbloqueados na subida e magias raciais concedidas.

## Como instalar no módulo `t20-extras`

1. Copie a pasta `parasita_aleatorio/` (com `scripts/`, `templates/`, `styles/` e `data/`) para dentro da pasta do seu módulo `Data/modules/t20-extras/`.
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
4. Recarregue o mundo no Foundry VTT v14: o botão **ParasitaAleatório** aparecerá no cabeçalho de todas as fichas de personagem (*Ficha T20* e *Ficha T20 - Abas*) e a opção **Ativar ParasitaAleatório** ficará disponível em *Game Settings*.
