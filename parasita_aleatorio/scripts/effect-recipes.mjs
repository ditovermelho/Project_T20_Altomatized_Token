/**
 * ParasitaAleatório — Catálogo de Receitas Oficiais de ActiveEffects & Escolhas T20
 * Módulo extraído de `effect-repair.mjs`.
 */

import { MODULE_ID } from "./text-utils.mjs";

export function _normNome(texto) {
  return String(texto || "")
    .replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F\s]+/gu, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function _efPassivo(name, changes, extraFlags = {}) {
  return {
    name,
    type: "base",
    transfer: true,
    disabled: false,
    duration: {},
    flags: {
      tormenta20: { onuse: false, durationScene: false },
      ...extraFlags,
    },
    system: {
      onuse: false,
      abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
      changes: changes.map((c) => ({
        key: c.key,
        value: String(c.value),
        type: c.type || "add",
        phase: "initial",
        priority: 20,
      })),
    },
  };
}

export function _efTemporario(name, changes, { disabled = false, rounds = 1 } = {}) {
  return {
    name,
    type: "base",
    transfer: true,
    disabled,
    duration: { rounds },
    flags: { tormenta20: { onuse: false, durationScene: true } },
    system: {
      onuse: false,
      abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
      changes: changes.map((c) => ({
        key: c.key,
        value: String(c.value),
        type: c.type || "add",
        phase: "initial",
        priority: 20,
      })),
    },
  };
}

export function _efOnUse(name, { description = "", custo = null, automatic = false, aumenta = false, types = ["self"], names = [], changes = [] } = {}) {
  return {
    name,
    type: "base",
    description: description ? `<p>${description}</p>` : "",
    transfer: true,
    disabled: false,
    duration: {},
    flags: {
      tormenta20: {
        onuse: true,
        self: types.includes("self"),
        spell: types.includes("spell"),
        ability: types.includes("ability"),
        skill: types.includes("skill"),
        attack: types.includes("attack"),
        items: names.join(", "),
        custo: custo != null ? String(custo) : "",
        aumenta,
        durationScene: false,
      },
    },
    system: {
      onuse: true,
      abilityUse: {
        description,
        automatic,
        aumenta,
        custo,
        names,
        types,
      },
      changes: changes.map((c) => ({
        key: c.key,
        value: String(c.value),
        type: c.type || "add",
        phase: "initial",
        priority: 20,
      })),
    },
  };
}

/**
 * Receitas determinísticas oficiais (Padrões 1, 3, 4 determinísticos, 5, 6 e 7)
 * indexadas por nome normalizado (sem emojis/acentos).
 */
export const AUTO_CONFIG_EFEITOS_T20 = {
  // Padrão 1 — Distinções (@distincoes.<slug> + distincaoEscala)
  "conexao feerica": () => [
    _efPassivo(
      "Conexão Feérica (+1 PM por poder da distinção)",
      [{ key: "system.attributes.pm.bonus.total", value: "@distincoes.cavaleiro_feerico", type: "add" }],
      { [MODULE_ID]: { distincaoEscala: { distincao: "cavaleiro_feerico", base: 0, multiplicador: 1, divisor: 1, formato: "numero" } } }
    ),
  ],
  "saude perfeita": () => [
    _efPassivo(
      "Saúde Perfeita (+1 Con, Imune a Veneno, +2 PM/poder)",
      [
        { key: "system.atributos.con.bonus", value: "1", type: "add" },
        { key: "system.tracos.ic.value", value: "veneno", type: "add" },
        { key: "system.attributes.pm.bonus.total", value: "2 * @distincoes.medico_de_salistick", type: "add" },
      ],
      {
        [MODULE_ID]: {
          distincaoEscala: {
            distincao: "medico_de_salistick",
            chave: "system.attributes.pm.bonus.total",
            base: 0,
            multiplicador: 2,
            divisor: 1,
            formato: "numero",
          },
        },
      }
    ),
  ],
  "exterminar presa": () => [
    _efOnUse("Exterminar Presa (+1 PM temp. por poder da distinção)", {
      description: "Quando usa Marca da Presa, recebe +1 PM temporário por poder da distinção (apenas contra a criatura marcada).",
      types: ["ability"],
      names: ["Marca da Presa"],
      automatic: false,
      changes: [{ key: "system.attributes.pm.temp", value: "@distincoes.cacador_de_cabecas", type: "add" }],
    }),
  ],

  // Padrão 3 — Deslocamento Especial & Tamanho
  "armadura de pedra": () => [
    _efPassivo("Armadura de Pedra (-3m Deslocamento)", [
      { key: "system.attributes.movement.walk", value: "-3", type: "add" },
    ]),
  ],
  asas: () => [
    _efPassivo("Asas (Voo igual ao deslocamento base)", [
      { key: "system.attributes.movement.fly", value: "@attributes.movement.walk", type: "upgrade" },
    ]),
  ],
  "patas de aranha": () => [
    _efPassivo("Patas de Aranha (Escalada igual ao deslocamento base)", [
      { key: "system.attributes.movement.climb", value: "@attributes.movement.walk", type: "upgrade" },
    ]),
  ],
  "passo vampirico": () => [
    _efPassivo("Passo Vampírico (+3m Deslocamento e Escalada)", [
      { key: "system.attributes.movement.walk", value: "3", type: "add" },
      { key: "system.attributes.movement.climb", value: "@attributes.movement.walk", type: "upgrade" },
    ]),
  ],
  "afinidade elemental - agua": () => [
    _efPassivo("Afinidade Elemental — Água (Natação igual ao deslocamento base)", [
      { key: "system.attributes.movement.swim", value: "@attributes.movement.walk", type: "upgrade" },
    ]),
  ],
  mensageiro: () => [
    _efPassivo("Mensageiro (+3m Deslocamento e +2 Resistências)", [
      { key: "system.attributes.movement.walk", value: "3", type: "add" },
      { key: "system.pericias.fort.bonus", value: "2", type: "add" },
      { key: "system.pericias.refl.bonus", value: "2", type: "add" },
      { key: "system.pericias.vont.bonus", value: "2", type: "add" },
    ]),
  ],
  veloz: () => [
    _efPassivo("Veloz (+2 Defesa, +3m Deslocamento, +2 Atletismo)", [
      { key: "system.attributes.defesa.bonus", value: "2", type: "add" },
      { key: "system.attributes.movement.walk", value: "3", type: "add" },
      { key: "system.pericias.atle.bonus", value: "2", type: "add" },
    ]),
  ],
  medio: () => [
    _efPassivo("Médio (Tamanho Médio e Deslocamento 9m)", [
      { key: "system.tracos.tamanho", value: "med", type: "override" },
      { key: "system.attributes.movement.walk", value: "9", type: "override" },
    ]),
  ],

  // Padrão 4 (determinísticos)
  "entrada triunfal": () => [
    _efTemporario("Entrada Triunfal (PV Temp = 1/2 PV Máx)", [
      { key: "system.attributes.pv.temp", value: "floor(@attributes.pv.max / 2)", type: "upgrade" },
    ]),
  ],
  "combinacao: um-dois": () => [
    _efOnUse("Combinação: Um-Dois (Flanquear Sozinho +2 Ataque)", {
      description: "Gasta 1 PM para flanquear o oponente sem precisar de aliado (+2 no teste de ataque).",
      custo: 1,
      types: ["attack"],
      automatic: false,
      changes: [{ key: "ataque", value: "2", type: "add" }],
    }),
  ],
  direcionar: () => [
    _efOnUse("Direcionar (+Car no teste do Melhor Amigo)", {
      description: "Gasta 2 PM para somar seu Carisma no teste de perícia do melhor amigo em alcance curto.",
      custo: 2,
      types: ["skill"],
      automatic: false,
      changes: [{ key: "roll", value: "@car", type: "add" }],
    }),
  ],
  erudicao: () => [
    _efOnUse("Erudição (+2 em perícia por PM gasto)", {
      description: "Gasta até sua Inteligência em PM para receber +2 no teste de perícia (exceto ataque) por PM gasto.",
      custo: 1,
      aumenta: true,
      types: ["skill"],
      automatic: false,
      changes: [{ key: "roll", value: "2", type: "add" }],
    }),
  ],
  "sequencia defensiva": () => [
    _efTemporario("Sequência Defensiva (+2 Defesa por acerto)", [
      { key: "system.attributes.defesa.bonus", value: "2", type: "add" },
    ]),
  ],
  "cancioneiro da esperanca": () => [
    _efTemporario("Cancioneiro da Esperança (+2 Perícias)", [
      { key: "system.modificadores.pericias.geral", value: "2", type: "add" },
    ]),
  ],

  // Padrão 5 — Fórmulas RollData
  "tanga de peles": () => [
    _efPassivo("Tanga de Peles (+Con na Defesa sem armadura)", [
      { key: "system.attributes.defesa.bonus", value: "@con", type: "add" },
    ]),
  ],
  "poder sem limites": () => [
    _efPassivo("Poder Sem Limites (+Patamar na CD de Habilidades)", [
      { key: "system.attributes.cd", value: "ceil(@nivel / 5)", type: "add" },
    ]),
  ],
  "autoridade eclesiastica megalokk": () => [
    _efOnUse("Autoridade Eclesiástica (+5 Diplomacia/Intimidação com devotos)", {
      description: "Recebe +5 em testes de Diplomacia e Intimidação ao lidar com devotos de Megalokk.",
      types: ["skill"],
      names: ["Diplomacia", "Intimidação"],
      automatic: false,
      changes: [{ key: "roll", value: "5", type: "add" }],
    }),
  ],
  "desprezar os pequenos": () => [
    _efOnUse("Desprezar os Pequenos (+2 RD por categoria de tamanho menor)", {
      description: "Recebe RD 2 por categoria de tamanho de diferença contra atacantes menores que você.",
      types: ["self"],
      aumenta: true,
      automatic: false,
      changes: [{ key: "system.tracos.resistencias.dano.bonus", value: "2", type: "add" }],
    }),
  ],

  // Padrão 6 — Equipamentos, Magias & Parceiros
  "armadura de engenhoqueiro goblin": () => [
    _efOnUse("Armadura de Engenhoqueiro (+2 Ofício Engenhoqueiro)", {
      description: "Fornece +2 em testes de Ofício (engenhoqueiro).",
      types: ["skill"],
      names: ["Ofício (Engenhoqueiro)"],
      automatic: false,
      changes: [{ key: "roll", value: "2", type: "add" }],
    }),
  ],
  "maquina de combate": () => [
    _efTemporario("Máquina de Combate (+5 Atletismo e Luta)", [
      { key: "system.pericias.atle.bonus", value: "5", type: "add" },
      { key: "system.pericias.luta.bonus", value: "5", type: "add" },
    ]),
  ],
  "transformacao em dragao": () => [
    _efTemporario("Transformação em Dragão (+2 For/Con/Car, +4 Defesa, Voo 18m)", [
      { key: "system.atributos.for.bonus", value: "2", type: "add" },
      { key: "system.atributos.con.bonus", value: "2", type: "add" },
      { key: "system.atributos.car.bonus", value: "2", type: "add" },
      { key: "system.attributes.defesa.bonus", value: "4", type: "add" },
      { key: "system.attributes.movement.fly", value: "18", type: "upgrade" },
    ]),
  ],
  "calor natural": () => [
    _efOnUse("Calor Natural (+2 Ofício Ferreiro)", {
      description: "Você recebe +2 em testes de Ofício (ferreiro).",
      types: ["skill"],
      names: ["Ofício (Ferreiro)"],
      automatic: false,
      changes: [{ key: "roll", value: "2", type: "add" }],
    }),
    _efOnUse("Calor Natural — Dano de Fogo (+1d6)", {
      description: "Gasta 2 PM para causar +1d6 pontos de dano de fogo com seus ataques até o fim da cena.",
      custo: 2,
      types: ["attack"],
      automatic: false,
      changes: [{ key: "dano", value: "1d6", type: "add" }],
    }),
  ],

  // Padrão 7 — Traços de Raça / Tipo
  "natureza nao viva": () => [
    _efPassivo("Natureza Não Viva (Imunidades de Morto-Vivo)", [
      { key: "system.tracos.ic.value", value: "cansaco", type: "add" },
      { key: "system.tracos.ic.value", value: "metabolismo", type: "add" },
      { key: "system.tracos.ic.value", value: "veneno", type: "add" },
      { key: "system.tracos.resistencias.trevas.imunidade", value: "true", type: "override" },
    ]),
  ],
  vegetal: () => [
    _efPassivo("Natureza Vegetal (Imune a Atordoamento e Metamorfose)", [
      { key: "system.tracos.ic.value", value: "atordoamento", type: "add" },
      { key: "system.tracos.ic.value", value: "metamorfose", type: "add" },
    ]),
  ],
  "chamado das trevas": () => [
    _efTemporario("Sem Repouso na Terra (-2 Perícias)", [
      { key: "system.modificadores.pericias.geral", value: "-2", type: "add" },
    ], { disabled: true }),
  ],

  // Restantes dos 65 itens de QA (onuse / temporários / equipamentos / magias / parceiros)
  "anel da beleza ilusoria": () => [
    _efPassivo("Beleza Ilusória (+5 Carisma exceto Intimidação)", [
      { key: "system.pericias.atua.bonus", value: "5", type: "add" },
      { key: "system.pericias.dipl.bonus", value: "5", type: "add" },
      { key: "system.pericias.enga.bonus", value: "5", type: "add" },
      { key: "system.pericias.joga.bonus", value: "5", type: "add" },
    ]),
    _efOnUse("Enfeitiçar (-1 PM se já conhece)", {
      description: "Se já puder lançar Enfeitiçar, seu custo diminui em -1 PM.",
      custo: -1,
      types: ["spell"],
      names: ["Enfeitiçar"],
      automatic: false,
    }),
  ],
  "farejar fortuna": () => [
    _efOnUse("Aprimoramento: Identificar Item (+5 Perícia)", {
      description: "Muda alcance para toque, alvo para 1 item e duração para instantânea: +5 em testes de perícia para identificar o item.",
      types: ["skill"],
      automatic: false,
      changes: [{ key: "roll", value: "5", type: "add" }],
    }),
  ],
  "ossos de adamante": () => [
    _efTemporario("Ossos de Adamante (RD Impacto 5)", [
      { key: "system.tracos.resistencias.impacto.bonus", value: "5", type: "add" },
    ]),
  ],
  "guia elemental luz guardiao": () => [
    _efOnUse("Curar (2 PM)", {
      description: "Uma criatura dentro do alcance curto cura PV conforme o nível do guia elemental de Luz.",
      custo: 2,
      types: ["self"],
      automatic: true,
    }),
  ],
  "guia elemental luz medico": () => [
    _efOnUse("Curar (2 PM)", {
      description: "Uma criatura dentro do alcance curto cura PV conforme o nível do guia elemental de Luz.",
      custo: 2,
      types: ["self"],
      automatic: true,
    }),
  ],
  "guia elemental luz vigilante": () => [
    _efOnUse("Curar (2 PM)", {
      description: "Uma criatura dentro do alcance curto cura PV conforme o nível do guia elemental de Luz.",
      custo: 2,
      types: ["self"],
      automatic: true,
    }),
  ],
  "cascos poderosos": () => [
    _efOnUse("Cascos Poderosos (1 PM, +1 dado de dano)", {
      description: "Ao fazer ataque desarmado, gasta 1 PM para causar +1 dado de dano do mesmo tipo (não pode ser não letal).",
      custo: 1,
      types: ["attack"],
      automatic: false,
    }),
  ],
  "na mosca": () => [
    _efOnUse("Na Mosca (1 PM, +1 dado de dano à distância)", {
      description: "Ao acertar ataque à distância, gasta 1 PM para causar +1 dado extra de dano do mesmo tipo.",
      custo: 1,
      types: ["attack"],
      automatic: false,
    }),
  ],
  "toque de nao vida": () => [
    _efOnUse("Toque de Não Vida (2 PM, Ação de Movimento)", {
      description: "Fornece a si mesmo ou a 1 criatura adjacente 2d12 PV temporários.",
      custo: 2,
      types: ["self"],
      automatic: true,
      changes: [{ key: "execucao", value: "movimento", type: "override" }],
    }),
  ],
  "guarda magica": () => [
    _efOnUse("Guarda Mágica (PV Temp = PM gastos)", {
      description: "Ao lançar magia arcana, recebe PV temporários iguais ao total de PM gastos até o início do próximo turno.",
      types: ["spell"],
      automatic: false,
    }),
  ],
  "transbordar cura": () => [
    _efOnUse("Transbordar Cura (Excedente vira PV Temp)", {
      description: "PV excedentes de efeitos de cura tornam-se PV temporários (máximo igual ao dobro do nível).",
      types: ["spell", "ability"],
      automatic: false,
    }),
  ],
  "trazemos a luz": () => [
    _efOnUse("Trazemos a Luz (3 PM, Movimento, 1x/combate)", {
      description: "Teste de Guerra: recebe PV temporários iguais ao resultado e bônus táticos conforme a distinção.",
      custo: 3,
      types: ["self"],
      automatic: true,
      changes: [{ key: "execucao", value: "movimento", type: "override" }],
    }),
  ],
  "discurso de batalha": () => [
    _efOnUse("Discurso de Batalha (Ação Completa, 1º turno)", {
      description: "Teste de Diplomacia ou Intimidação no 1º turno de combate para conceder bônus ao grupo.",
      types: ["self"],
      automatic: true,
      changes: [{ key: "execucao", value: "completa", type: "override" }],
    }),
  ],
  "camuflagem mimetica": () => [
    _efTemporario("Camuflagem Mimética (+5 Furtividade)", [
      { key: "system.pericias.furt.bonus", value: "5", type: "add" },
    ]),
  ],
  "combinacao: chute no joelho": () => [
    _efOnUse("Combinação: Chute no Joelho (1 PM)", {
      description: "Se acertar, até o fim do seu próximo turno o oponente fica lento e sofre penalidades.",
      custo: 1,
      types: ["attack"],
      automatic: false,
    }),
  ],
  "dadiva da fe - colera divina": () => [
    _efOnUse("Cólera Divina (até 2 PM/círculo)", {
      description: "Energiza o símbolo sagrado até o fim da cena para ampliar dano/ataques.",
      custo: 2,
      aumenta: true,
      types: ["self"],
      automatic: false,
      changes: [{ key: "execucao", value: "movimento", type: "override" }],
    }),
  ],
  "dadiva da fe - protecao sagrada": () => [
    _efOnUse("Proteção Sagrada (+1 CD por 2 PM)", {
      description: "Energiza o símbolo sagrado até o fim da cena, aumentando a CD.",
      custo: 2,
      aumenta: true,
      types: ["self"],
      automatic: false,
      changes: [{ key: "system.attributes.cd", value: "1", type: "add" }],
    }),
  ],
  "escudo rubro": () => [
    _efOnUse("Escudo Rubro (até @distincoes.bruxo_da_tormenta)", {
      description: "Recebe pontos de insanidade (limitado pelos poderes da distinção) para melhorar resistência ou reduzir dano.",
      aumenta: true,
      types: ["self"],
      automatic: false,
    }),
  ],
  "hedonismo aristocratico": () => [
    _efTemporario("Hedonismo Aristocrático (Luxo Diário)", [
      { key: "system.attributes.pv.temp", value: "10", type: "add" },
    ], { disabled: true }),
  ],
  imperador: () => [
    _efOnUse("Imperador (Poder de 20º Nível)", {
      description: "Aplica os benefícios políticos e de liderança de Imperador em cena.",
      types: ["self"],
      automatic: false,
    }),
  ],
  "julgamento divino: desafio": () => [
    _efOnUse("Julgamento Divino: Desafio (2 PM)", {
      description: "Marca 1 inimigo em alcance curto; sempre que ele ataca um aliado seu, sofre -1 cumulativo em ataque.",
      custo: 2,
      types: ["self"],
      automatic: true,
      changes: [{ key: "alcance", value: "curto", type: "override" }],
    }),
  ],
  magnata: () => [
    _efOnUse("Magnata (Desmoralizar reduz CD)", {
      description: "A penalidade de Desmoralizar também se aplica à CD das habilidades das criaturas afetadas.",
      types: ["skill"],
      names: ["Intimidação"],
      automatic: false,
    }),
  ],
  "mente disciplinada": () => [
    _efOnUse("Mente Disciplinada (+1 em bônus de aliado)", {
      description: "Aumenta em +1 bônus numéricos recebidos de habilidades de aliados em perícias, dano ou Defesa.",
      types: ["skill", "attack"],
      automatic: false,
      changes: [{ key: "roll", value: "1", type: "add" }],
    }),
  ],
  "novo rico": () => [
    _efPassivo("Novo Rico (+1 PM por nível de poder de itens mágicos)", [
      { key: "system.attributes.pm.bonus.total", value: "1", type: "add" },
    ]),
  ],
  "ordens agressivas": () => [
    _efOnUse("Ordens Agressivas (Soma bônus de Gritar Ordens no dano)", {
      description: "Gritar Ordens também soma seu bônus na primeira rolagem de dano dos aliados até o início do seu próximo turno.",
      types: ["ability"],
      names: ["Gritar Ordens"],
      automatic: false,
    }),
  ],
  repulsivo: () => [
    _efTemporario("Repulsivo (-2 no 1º ataque do inimigo)", [
      { key: "system.modificadores.ataque.geral", value: "-2", type: "add" },
    ], { disabled: true }),
  ],

  // Itens com Escolha do Jogador ao adicionar na ficha (efeitos fixos + flag `escolhaAoAdicionar`)
  "escamas elementais": () => [
    _efPassivo("Escamas Elementais (+2 Defesa)", [
      { key: "system.attributes.defesa.bonus", value: "2", type: "add" },
    ]),
  ],
  "afinidade draconica": () => [
    _efOnUse("Afinidade Dracônica (+2 CD magias do elemento do mestre)", {
      description: "Recebe +2 na CD de magias que causam dano do tipo da essência dracônica do seu mestre.",
      types: ["spell"],
      automatic: false,
      changes: [{ key: "cd", value: "2", type: "add" }],
    }),
  ],
  "alguma coisa de nimb...": () => [
    _efOnUse("Explodir Dados Ímpares (1 PM)", {
      description: "Ao atacar, gasta 1 PM para explodir dados ímpares na rolagem de dano (cada resultado ímpar rola um dado extra de dano).",
      custo: 1,
      types: ["self"],
      automatic: false,
    }),
  ],
  "alguma coisa de nimb": () => [
    _efOnUse("Explodir Dados Ímpares (1 PM)", {
      description: "Ao atacar, gasta 1 PM para explodir dados ímpares na rolagem de dano (cada resultado ímpar rola um dado extra de dano).",
      custo: 1,
      types: ["self"],
      automatic: false,
    }),
  ],
  "armadura do julgamento": () => [
    _efOnUse("Julgamento Divino (2 PM, Reação)", {
      description: "Ao ser atacado, gasta 2 PM para deixar o atacante pasmo por 1 rodada e frustrado (Vontade CD Sab reduz para apenas frustrado).",
      custo: 2,
      types: ["self"],
      automatic: false,
      changes: [{ key: "execucao", value: "reacao", type: "override" }],
    }),
  ],
  "baculo da retribuicao": () => [
    _efOnUse("Retribuição Luminosa (ao gastar ≥ 1 PM em cura de luz)", {
      description: "Sempre que gasta pelo menos 1 PM em uma magia de cura de luz, role 1d4 para o efeito de retribuição do báculo.",
      types: ["spell"],
      automatic: false,
    }),
  ],
  "emblema religioso": () => [
    _efOnUse("Emblema Religioso (1 PM, Movimento)", {
      description: "Gasta uma ação de movimento e 1 PM para receber os benefícios de ser treinado em Religião em um teste dessa perícia até o fim da cena.",
      custo: 1,
      types: ["self"],
      automatic: false,
      changes: [{ key: "execucao", value: "movimento", type: "override" }],
    }),
  ],
  "espada imaculada": () => [
    _efOnUse("Lâmina de Plasma Vermelho (2 PM, Cena)", {
      description: "Torna a lâmina plasma vermelho pela cena: +4 em ataques, +2 passos de dano (fogo não letal) e ignora 20 de RD.",
      custo: 2,
      types: ["self"],
      automatic: false,
      changes: [
        { key: "ataque", value: "4", type: "add" },
        { key: "passos", value: "2", type: "add" },
      ],
    }),
  ],
  "jarro das profundezas": () => [
    _efOnUse("Onda das Profundezas (1 PM, Padrão)", {
      description: "Gasta ação padrão e 1 PM para criar 2L de água salgada ou disparar onda em cone de 6m que derruba (Reflexos CD Sab evita).",
      custo: 1,
      types: ["self"],
      automatic: false,
      changes: [{ key: "execucao", value: "padrao", type: "override" }],
    }),
  ],
  "livro de metodos anti-nimb": () => [
    _efOnUse("Métodos Anti-Nimb (1 PM, 1 min, Cena)", {
      description: "Gasta 1 minuto consultando o livro e 1 PM para substituir testes de Jogatina por testes de Conhecimento até o fim da cena.",
      custo: 1,
      types: ["self"],
      automatic: false,
    }),
  ],
  "panfleto de aforismos": () => [
    _efOnUse("Aforismo Reconfortante (1 PM, Completa)", {
      description: "Gasta uma ação completa e 1 PM para remover uma das condições listadas na descrição.",
      custo: 1,
      types: ["self"],
      automatic: false,
      changes: [{ key: "execucao", value: "completa", type: "override" }],
    }),
  ],
  shuriken: () => [
    _efOnUse("Shuriken Adicional (1 PM)", {
      description: "Ao atacar com shuriken, pode gastar 1 PM para fazer um ataque adicional de shuriken contra o mesmo alvo.",
      custo: 1,
      types: ["self"],
      automatic: false,
    }),
  ],
  "sistema de refrigeracao": () => [
    _efOnUse("Resfriar Engenhoca (1 PM, Completa)", {
      description: "Gasta uma ação completa e 1 PM para acionar as ventoinhas e resfriar a engenhoca.",
      custo: 1,
      types: ["self"],
      automatic: false,
      changes: [{ key: "execucao", value: "completa", type: "override" }],
    }),
  ],
  "texto sagrado": () => [
    _efOnUse("Leitura Sagrada (1 PM, Completa)", {
      description: "Gasta uma ação completa e 1 PM para remover uma das condições listadas na descrição.",
      custo: 1,
      types: ["self"],
      automatic: false,
      changes: [{ key: "execucao", value: "completa", type: "override" }],
    }),
  ],
  "a coroa da uniao purpura": () => [
    _efOnUse("Invocar Guerreiros Púrpuras (2 PM, Movimento)", {
      description: "Gasta uma ação de movimento e 2 PM para invocar 2d6+1 capangas guerreiros púrpuras em espaços desocupados em alcance curto.",
      custo: 2,
      types: ["self"],
      automatic: false,
      changes: [{ key: "execucao", value: "movimento", type: "override" }],
    }),
  ],
  kaminari: () => [
    _efOnUse("Corte Relâmpago em Cone 30m (5 PM, Completa)", {
      description: "Gasta uma ação completa e 5 PM para atacar todas as criaturas em um cone de 30m.",
      custo: 5,
      types: ["self"],
      automatic: false,
      changes: [{ key: "execucao", value: "completa", type: "override" }],
    }),
  ],
};

/**
 * Configuração de escolha automática ao adicionar o item na ficha do personagem (`createItem`).
 */
export const CONFIG_ESCOLHA_AO_ADICIONAR = {
  animal: { tipo: "atributo", quantidade: 1, valor: 1, sufixo: "bonus", titulo: "Animal — Escolha 1 Atributo (+1)" },
  "aspirante a heroi": { tipo: "atributo", quantidade: 1, valor: 1, sufixo: "bonus", titulo: "Aspirante a Herói — Escolha 1 Atributo (+1)" },
  "chassi de bronze": { tipo: "atributo", quantidade: 2, valor: 1, sufixo: "racial", titulo: "Chassi de Bronze — Escolha 2 Atributos (+1 racial)" },
  "chassi mashin": { tipo: "atributo", quantidade: 2, valor: 1, sufixo: "racial", titulo: "Chassi Mashin — Escolha 2 Atributos (+1 racial)" },
  "condicionamento especial": { tipo: "atributo", quantidade: 2, valores: [2, 1], excluir: ["int"], sufixo: "bonus", titulo: "Condicionamento Especial — Escolha 2 Atributos (+2 e +1, exceto Int)" },
  "rei mercenario": { tipo: "caminho_rei", titulo: "Rei Mercenário — Escolha o Caminho" },
  "heranca draconica": { tipo: "elemento", quantidade: 1, valor: 5, modo: "add", titulo: "Herança Dracônica — Escolha o Elemento (RD 5)" },
  "escamas elementais": { tipo: "elemento", quantidade: 1, valor: 10, modo: "upgrade", titulo: "Escamas Elementais — Escolha o Elemento (RD 10)" },
  "afinidade draconica": { tipo: "elemento_distincao", quantidade: 1, distincao: "dracomante_real", multiplicador: 3, titulo: "Afinidade Dracônica — Elemento do Mestre (RD 3 × Poderes)" },
  "temperado pelo clima": { tipo: "elemento", quantidade: 1, valor: 5, modo: "add", titulo: "Temperado pelo Clima — Elemento do Terreno (RD 5)" },
  "adaptacao elemental": { tipo: "elemento", quantidade: 1, valor: 10, modo: "add", temporario: true, titulo: "Adaptação Elemental — Elemento (RD 10 na cena)" },
  "deslocamento especial": { tipo: "deslocamento", titulo: "Deslocamento Especial — Escalada ou Natação" },
};

export function obterConfigEscolhaAoAdicionar(nomeItem) {
  return CONFIG_ESCOLHA_AO_ADICIONAR[_normNome(nomeItem)] || null;
}

/**
 * Retorna a receita de auto-configuração oficial para um nome de item (ou null se exigir escolha manual).
 */
export function obterReceitaAutoConfig(nomeItem) {
  const chave = _normNome(nomeItem);
  const fn = AUTO_CONFIG_EFEITOS_T20[chave];
  return typeof fn === "function" ? fn() : null;
}
