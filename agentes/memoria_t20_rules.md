# Memória & Catálogo de Regras T20 (`t20-rules-architect`)

> **Protocolo de Consulta Rápida:** Consulte **primeiro** esta memória, o índice completo em `agentes/memoria_t20_rules.json` e os catálogos em `parasita_aleatorio/data/*.json`. **Só abra PDFs em `Data_Extract/data/` em última instância**, saltando diretamente para a `pagina_pdf` listada abaixo.

## 1. Catálogos Determinísticos Já Extraídos (`parasita_aleatorio/data/`)

| Catálogo | Caminho Relativo | Conteúdo Principal |
| :--- | :--- | :--- |
| Progressão de Classes | `parasita_aleatorio/data/classes_progressao.json` | 31 classes × 20 níveis, proficiências (incl. variantes) e habilidades obrigatórias |
| Classes Especiais & Conjuração | `parasita_aleatorio/data/classes_especiais.json` | Regras de magias por classe (Arcanista, Bardo, Clérigo, Druida, Frade, Necromante, etc.) + 4 Linhagens base do Feiticeiro + Caminhos |
| Raças Especiais | `parasita_aleatorio/data/racas_especiais.json` | Humano Versátil, Meio-Elfo Ambição Herdada, Lefou, Osteon, Kliren, Golem Base vs Expandido (Chassi Mashin), Kallyanach, Kobolds, Vampiro, Duende, Qareen, Sereia/Tritão, Sílfide, Dahllan |
| Origens | `parasita_aleatorio/data/origens.json` | 135 origens (Básico, Heróis de Arton, Atlas de Arton, DB 233 Ubani) |
| Divindades | `parasita_aleatorio/data/divindades.json` | 20 Deuses Maiores + Deuses Menores + Deuses Antigos/Mortos e Poderes Concedidos |
| Pré-requisitos de Poderes | `parasita_aleatorio/data/prerequisitos_poderes.json` | 971 poderes únicos e 506 pré-requisitos estruturados (atributos, nível, perícias, proficiências, círculo, poderes) |
| Tabelas de Tesouros | `parasita_aleatorio/data/tesouros.json` | Tabelas 8-1 a 8-15 completas (ND 1/4–20, Riquezas, Diversos, Equipamentos, Melhorias, Poções, Encantos, Itens Específicos, Acessórios Menores/Médios/Maiores) |

## 2. Biblioteca Oficial Indexada (`Data_Extract/data/` — 9 PDFs)

| Livro (PDF) | Páginas | Entradas TOC | Tabelas Numeradas | Escopo Mecânico |
| :--- | ---: | ---: | ---: | :--- |
| `Ameacas-de-Arton-v1.0-17-11-2023.pdf` | 436 | 413 | 17 | Ameaças, regras de criação/adaptação de criaturas, recompensas por vários inimigos (p.378), novos equipamentos, itens superiores (p.401) e mágicos (p.404) |
| `Atlas-de-Arton-v1.0-17-11-2023.pdf` | 484 | 70 | 0 | Geografia, reinos, linha do tempo e Origens Regionais (p.470–479) |
| `DB-233-20261124-U4B1N444-1-001.pdf` | 97 | 15 | 0 | Ancestral Ubani: origens regionais (p.20–21), classe Místico (p.24–25) e Supremo Tribunal Regreiro (p.44) |
| `jamboeditora-t20-guia-de-npcs-1.1.pdf` | 25 | 25 | 0 | Fichas prontas de NPCs e aliados/ameaças urbanas |
| `T20-Basico29092026-v1.3.pdf` | 407 | 278 | 67 | Core T20 Jogo do Ano: Criação (Atributos, Raças, Classes, Origens, Divindades), Perícias, Poderes, Equipamentos/Superiores, Magias, Combate, Recompensas & Tesouros (p.330–355) |
| `T20-Bestiario-de-Arton-v1.1.pdf` | 194 | 146 | 6 | Regras de Criaturas (p.11–22) e fichas de monstros/ameaças (p.23–194) |
| `T20-Deuses-de-Arton-v1-1.pdf` | 324 | 195 | 5 | Classe Frade (p.38–40), Novos Poderes Concedidos (p.43), Deuses Antigos/Mortos, Itens Superiores (p.56) e Divindades do Panteão |
| `T20-Guia-de-Deuses-Menores-v1-1.pdf` | 68 | 75 | 0 | Regras de Devotos de Deuses Menores (p.6: 1 poder + PM = 1 + status divino p/ classes divinas) e catálogo de Deuses Menores |
| `T20-Herois-de-Arton-v1-1.pdf` | 332 | 183 | 64 | Novas Raças (p.10), Treinador (p.18), Classes Variantes (p.24–45), Origens Especiais (p.48–53), Distinções, Itens Superiores (p.241), Mágicos (p.258) e Regras Opcionais (Cap. 4) |

## 3. Índice de Capítulos e Seções-Chave por Livro (página PDF exata)

### `Ameacas-de-Arton-v1.0-17-11-2023.pdf` (436 pgs)
- **p.1**: Capa
- **p.4**: Créditos
- **p.5**: Sumário
- **p.8**: Prefácio: Sonho Monstruoso
- **p.10**: Introdução: Mundo Ameaçador
- **p.12**: Capítulo 1: Ameaças
- **p.374**: Capítulo 2: Regras Avançadas de Ameaças
- **p.392**: Capítulo 3: Bazar Monstruoso
- **p.408**: Lista de Apoiadores
- **p.418**: Apêndice A: Raças e Parceiros
- **p.420**: Apêndice B: Criaturas por Ordem Alfabética
- **p.422**: Apêndice C: Criaturas por ND
- **p.424**: Apêndice D: Encontros Aleatórios
- **p.436**: 4ª Capa
- **Tabelas principais:** p.15 Tabela 1-1: Tamanho de Criaturas, p.77 Tabela 1-2: Energia Dracônica, p.376 Tabela 2-1: Armas Naturais, p.381 Tabela 2-2: Deslocamentos de Criaturas, p.384 Tabela 2-3 A: Parâmetros de Criaturas, p.385 Tabela 2-3 B: Parâmetros de Criaturas, p.386 Tabela 2-3 C: Parâmetros de Criaturas, p.387 Tabela 2-4: Categorias, p.388 Tabela 2-3. Por sua composição química e mági, p.396 Tabela 3-1: Novas Armas, p.397 Tabela 3-2: Novas Armaduras e Escudos, p.400 Tabela 3-3: Novos Itens Gerais *(+5 tabelas em `memoria_t20_rules.json`)*

### `Atlas-de-Arton-v1.0-17-11-2023.pdf` (484 pgs)
- **p.1**: Capa
- **p.4**: Folha de Rosto
- **p.8**: Créditos
- **p.9**: Sumário
- **p.10**: Prefácio: A Primeira Lição
- **p.12**: Introdução: Boas-vindas a Arton
- **p.46**: Capítulo 1: O Reinado
- **p.172**: Capítulo 2: Além do Reinado
- **p.324**: Capítulo 3: Além de Arton
- **p.424**: Capítulo 4: Organizações
- **p.448**: Capítulo 5: Vida em Arton
- **p.472**: Apêndice: Origens Regionais
- **p.484**: 4ª Capa

### `DB-233-20261124-U4B1N444-1-001.pdf` (97 pgs)
- **p.1**: Capa
- **p.2**: Editorial
- **p.3**: Sumário
- **p.4**: Dicas de Mestre
- **p.10**: Tormenta20
  - **p.10**: Ancestral Ubani
  - **p.44**: Supremo Tribunal Regreiro
  - **p.50**: Breves Jornadas
  - **p.60**: Gazeta do Reinado
- **p.62**: 3DeT Victory
- **p.76**: Daggerheart Compatible
- **p.86**: Fabula Ultima MOD
- **p.96**: Mural dos Conselheiros
- **p.1**: DB 233-p32.pdf
- **p.1**: DB 233_p24-25.pdf

### `jamboeditora-t20-guia-de-npcs-1.1.pdf` (25 pgs)
- **p.1**: Mais de 40 fichas prontas para o maior RPG do Brasil
- **p.2**: Introdução
- **p.3**: Guia de NPCs
- **p.4**: Guia de NPCs
- **p.5**: Guia de NPCs
- **p.6**: Guia de NPCs
- **p.7**: Guia de NPCs
- **p.8**: Guia de NPCs
- **p.9**: Guia de NPCs
- **p.10**: Guia de NPCs
- **p.11**: Guia de NPCs
- **p.12**: Guia de NPCs
- **p.13**: Guia de NPCs
- **p.14**: Guia de NPCs
- **p.15**: Guia de NPCs
- **p.16**: Guia de NPCs
- **p.17**: Guia de NPCs
- **p.18**: Guia de NPCs
- **p.19**: Guia de NPCs
- **p.20**: Guia de NPCs
- **p.21**: Guia de NPCs
- **p.22**: Guia de NPCs
- **p.23**: Guia de NPCs
- **p.24**: Guia de NPCs
- **p.25**: Open Game License

### `T20-Basico29092026-v1.3.pdf` (407 pgs)
- **p.1**: Sobrecapa
- **p.3**: Capa
- **p.4**: Mapa de Arton
- **p.6**: Sobre os Autores
- **p.7**: Folha de rosto
- **p.8**: Créditos
- **p.9**: Sumário
- **p.10**: Prefácio
- **p.12**: Introdução
- **p.20**: Capítulo 1: Construção de Personagem
- **p.118**: Capítulo 2: Perícias & Poderes
- **p.144**: Capítulo 3: Equipamento
- **p.174**: Capítulo 4: Magia
- **p.218**: Capítulo 5: Jogando
- **p.246**: Capítulo 6: O Mestre
- **p.286**: Capítulo 7: Ameaças
- **p.330**: Capítulo 8: Recompensas
- **p.356**: Capítulo 9: Mundo de Arton
- **p.398**: Playtesters
- **p.400**: Apêndice: Lista de Condições
- **p.402**: Índice Remissivo
- **p.406**: Ficha de Personagem
- **p.407**: 4ª Capa
- **Tabelas principais:** p.23 Tabela 1-1: Atributos, p.24 Tabela 1-2: Raças, p.38 Tabela 1-3: Classes, p.41 Tabela 1-4:, p.43 Tabela 1-5: O Arcanista, p.47 Tabela 1-6: O Bárbaro, p.50 Tabela 1-7: O Bardo, p.53 Tabela 1-8: O Bucaneiro, p.56 Tabela 1-9: O Caçador, p.59 Tabela 1-10: O Cavaleiro, p.63 Tabela 1-11: O Clérigo, p.67 Tabela 1-12: O Druida *(+55 tabelas em `memoria_t20_rules.json`)*

### `T20-Bestiario-de-Arton-v1.1.pdf` (194 pgs)
- **p.1**: Capa
- **p.2**: Guarda
- **p.5**: Folha de Rosto
- **p.6**: Créditos
- **p.7**: Sumário
- **p.11**: Regras de Criaturas
- **p.23**: Criaturas
- **p.179**: Chefes Finais
- **p.187**: Apêndice A: Raças e Parceiros
- **p.188**: Apêndice B: Criaturas por ND
- **p.190**: 4ª Capa
- **p.191**: Extra digital: Baú Secreto dos Monstros
- **Tabelas principais:** p.11 Tabela 1-1: Tamanho de Criaturas, p.16 Tabela 1-2: Armas Naturais, p.187 Tabela a-1:, p.187 Tabela a-2: Parceiros, p.194 Tabela A-1: Raças para, p.194 Tabela A-2: Parceiros (p. 183). Em Chacal,

### `T20-Deuses-de-Arton-v1-1.pdf` (324 pgs)
- **p.1**: Capa
- **p.4**: Créditos
- **p.5**: Sumário
- **p.7**: Introdução
- **p.11**: Capítulo 1: Campeões dos Deuses
- **p.69**: Capítulo 2: Distinções
- **p.145**: Capítulo 3: Deuses e Avatares
- **p.253**: Capítulo 4: Ameaças Divinas
- **Tabelas principais:** p.42 Tabela 1-1: O Frade, p.45 Tabela 1-2: Novos Poderes Concedidos, p.52 Tabela 1-3: Itens Gerais, p.56 Tabela 1-4: Melhorias, p.321 Tabela 4-1: Ameaças por Nível de Desafio

### `T20-Guia-de-Deuses-Menores-v1-1.pdf` (68 pgs)
- **p.1**: Capa
- **p.3**: Sumário
- **p.4**: Introdução
- **p.7**: Deuses Menores de Arton
- **p.54**: Deuses Mortos e Renascidos
- **p.56**: Apêndice: Resumo dos Deuses
- **p.58**: Lista de Apoiadores
- **p.68**: 4ª Capa

### `T20-Herois-de-Arton-v1-1.pdf` (332 pgs)
- **p.1**: Capa
- **p.4**: Créditos
- **p.5**: Sumário
- **p.6**: Prefácio
- **p.7**: Sobre este Livro
- **p.8**: Capítulo 1: Campeões de Arton
- **p.104**: Capítulo 2: Distinções
- **p.216**: Capítulo 3: Arsenal dos Heróis
- **p.280**: Capítulo 4: Regras Opcionais
- **p.332**: 4ª Capa
- **Tabelas principais:** p.20 Tabela 1-1: O Treinador, p.24 Tabela 1-2: Classes Variantes, p.25 Tabela 1-3: O Alquimista, p.27 Tabela 1-4: O Atleta, p.28 Tabela 1-5: O Burguês, p.29 Tabela 1-6: O Duelista, p.31 Tabela 1-7: O Ermitão, p.33 Tabela 1-8: O Inovador, p.34 Tabela 1-9:, p.35 Tabela 1-10: O Magimarcialista, p.36 Tabela 1-11: O Necromante, p.39 Tabela 1-12: O Santo *(+52 tabelas em `memoria_t20_rules.json`)*
