/**
 * ParasitaAleatório — Auditoria, Auto-Configuração e Reparo em Lote de ActiveEffects (`t20-extras`)
 *
 * Fluxo completo em 3 passos seguros (100% via API oficial do Foundry VTT v14):
 *  1. `importarECorrigirEfeitosPacks()` — varre os packs de Itens de `t20-extras`, importa itens com
 *     erros reais para `QA — Efeitos Corrigidos` (gravando `flags.t20-extras.qaOrigem`) e saneia linhas quebradas.
 *  2. `autoConfigurarPastaQA()` — aplica receitas determinísticas oficiais de T20 (Distinções `@distincoes.<slug>`,
 *     Deslocamento `@attributes.movement.walk`, RollData `@con`/`@nivel`, Magias/Equipamentos/Parceiros e Traços).
 *  3. `reaplicarPastaQANosCompendios()` — destranca temporariamente cada compêndio de origem, atualiza o item
 *     no mesmo `_id` e na mesma pasta (preservando todos os `@UUID`!), retranca o compêndio e opcionalmente limpa a pasta QA.
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { validarActiveEffect } from "./effect-validator.mjs";
import { aplicarErratasNoDocumento } from "./errata-manager.mjs";

const CORRECOES_CHAVE_TYPO = {
  car: "system.atributos.car.racial",
  "system.attributes.pv.bonus": "system.attributes.pv.bonus.total",
  "system.attributes.pm.bonus": "system.attributes.pm.bonus.total",
  "system. attributes.movement.walk": "system.attributes.movement.walk.base",
  "percepção": "system.pericias.perc.bonus",
  percepcao: "system.pericias.perc.bonus",
};

const VALORES_CONHECIDOS_POR_ITEM = {
  "ossos de adamante": {
    "system.tracos.resistencias.impacto.bonus": "5",
  },
};

function _normNome(texto) {
  return String(texto || "")
    .replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F\s]+/gu, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function _efPassivo(name, changes, extraFlags = {}) {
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

function _efTemporario(name, changes, { disabled = false, rounds = 1 } = {}) {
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

function _efOnUse(name, { description = "", custo = null, automatic = false, aumenta = false, types = ["self"], names = [], changes = [] } = {}) {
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

const OPCOES_ATRIBUTOS = [
  { key: "for", label: "Força" },
  { key: "des", label: "Destreza" },
  { key: "con", label: "Constituição" },
  { key: "int", label: "Inteligência" },
  { key: "sab", label: "Sabedoria" },
  { key: "car", label: "Carisma" },
];

const OPCOES_ELEMENTOS = [
  { key: "acido", label: "Ácido" },
  { key: "eletricidade", label: "Eletricidade" },
  { key: "fogo", label: "Fogo" },
  { key: "frio", label: "Frio" },
  { key: "luz", label: "Luz" },
  { key: "trevas", label: "Trevas" },
];

/**
 * Monta os ActiveEffects oficiais a partir da escolha feita pelo jogador.
 * Função pura para testes unitários.
 */
export function montarEfeitosDeEscolha(nomeItem, cfg, selecoes = []) {
  const lista = (Array.isArray(selecoes) ? selecoes : [selecoes]).filter(Boolean);
  if (!cfg || !lista.length) return [];

  if (cfg.tipo === "atributo") {
    const sufixo = cfg.sufixo || "bonus";
    const changes = lista.map((atr, idx) => ({
      key: `system.atributos.${atr}.${sufixo}`,
      value: String(Array.isArray(cfg.valores) ? (cfg.valores[idx] ?? 1) : (cfg.valor ?? 1)),
      type: "add",
    }));
    return [_efPassivo(`${nomeItem} (${lista.map((a) => a.toUpperCase()).join(", ")})`, changes)];
  }

  if (cfg.tipo === "elemento") {
    const elem = lista[0];
    const ch = [{ key: `system.tracos.resistencias.${elem}.bonus`, value: String(cfg.valor ?? 5), type: cfg.modo || "add" }];
    return cfg.temporario
      ? [_efTemporario(`${nomeItem} (RD ${cfg.valor} ${elem})`, ch)]
      : [_efPassivo(`${nomeItem} (RD ${cfg.valor} ${elem})`, ch)];
  }

  if (cfg.tipo === "elemento_distincao") {
    const elem = lista[0];
    const dist = cfg.distincao || "dracomante_real";
    const mult = cfg.multiplicador || 3;
    return [
      _efPassivo(
        `${nomeItem} (RD ${mult}/poder — ${elem})`,
        [{ key: `system.tracos.resistencias.${elem}.bonus`, value: `${mult} * @distincoes.${dist}`, type: "add" }],
        {
          [MODULE_ID]: {
            distincaoEscala: {
              distincao: dist,
              chave: `system.tracos.resistencias.${elem}.bonus`,
              base: 0,
              multiplicador: mult,
              divisor: 1,
              formato: "numero",
            },
          },
        }
      ),
    ];
  }

  if (cfg.tipo === "deslocamento") {
    const modo = lista[0] === "swim" ? "swim" : "climb";
    const label = modo === "swim" ? "Natação" : "Escalada";
    return [
      _efPassivo(`${nomeItem} (${label})`, [
        { key: `system.attributes.movement.${modo}`, value: "@attributes.movement.walk", type: "upgrade" },
      ]),
    ];
  }

  if (cfg.tipo === "caminho_rei") {
    const soldado = lista[0] === "soldado";
    const atrs = soldado ? ["for", "des", "con"] : ["int", "sab", "car"];
    return [
      _efPassivo(
        `${nomeItem} (${soldado ? "Caminho do Soldado" : "Caminho do Governante"})`,
        atrs.map((a) => ({ key: `system.atributos.${a}.bonus`, value: "1", type: "add" }))
      ),
    ];
  }

  return [];
}

/**
 * Catálogo de Poderes de Distinção que concedem subpoderes selecionáveis (Deuses de Arton).
 * Quando adicionados à ficha de um personagem, o Parasita abre um DialogV2 para escolher
 * e adicionar automaticamente os subpoderes elegíveis do compêndio/Mundo.
 */
export const SUBPODERES_DISTINCAO_T20 = {
  "cabriolas de bobo": {
    distincao: "Bufão de Hyninn",
    prefixo: "Cabriola:",
    qtdInicial: 2,
    regra: "Você aprende 2 Cabriolas de Bobo iniciais (+1 adicional a cada outro poder de Bufão de Hyninn).",
  },
  "forma monstruosa": {
    distincao: "Colecionador Monstruoso",
    prefixo: "Transformação Monstruosa:",
    qtdInicial: 1,
    regra: "Escolha as habilidades de Transformação Monstruosa desbloqueadas pelos seus poderes da distinção.",
  },
  "circulo externo": {
    distincao: "Exegeta do Akzath",
    prefixo: "Akzath (Externo):",
    qtdInicial: 1,
    regra: "Escolha 1 conceito do Círculo Externo do Akzath (pode escolher novos conceitos ao pegar este poder novamente).",
  },
  "circulo interno": {
    distincao: "Exegeta do Akzath",
    prefixo: "Akzath (Interno):",
    qtdInicial: 1,
    regra: "Escolha 1 conceito do Círculo Interno do Akzath (requer o conceito correspondente do Círculo Externo).",
  },
  "pose de combate": {
    distincao: "Herói Henshin",
    prefixo: "Pose de Combate:",
    qtdInicial: 2,
    regra: "Você aprende 2 Poses de Combate iniciais (+1 adicional por outro poder de Herói Henshin).",
  },
  "inovacao tecnologica": {
    distincao: "Mestre de Armearia",
    prefixo: "Inovação:",
    qtdInicial: 1,
    regra: "Escolha 1 Inovação Tecnológica para aplicar em suas armas ou armaduras.",
  },
  "barganha planar": {
    distincao: "Taumaturgista",
    prefixo: "Barganha Planar:",
    qtdInicial: 1,
    regra: "Escolha o tipo de Barganha Planar (Abissal, Celestial, Elemental ou Feérico) vinculado ao seu Amigo de Outro Mundo.",
  },
};

export function obterConfigSubpoderesDistincao(nomePoder) {
  return SUBPODERES_DISTINCAO_T20[_normNome(nomePoder)] || null;
}

/**
 * Registra o hook `createItem` que detecta automaticamente itens com `flags.t20-extras.escolhaAoAdicionar`
 * ou poderes de Distinção que concedem subpoderes selecionáveis (`SUBPODERES_DISTINCAO_T20`)
 * ao serem adicionados a um Ator e abre um diálogo para o jogador escolher.
 */
let _hookEscolhaRegistrado = false;
export function registrarHooksEscolhasItens() {
  if (_hookEscolhaRegistrado || typeof globalThis.Hooks?.on !== "function") return;
  _hookEscolhaRegistrado = true;

  globalThis.Hooks.on("createItem", async (item, _options, userId) => {
    if (!item?.parent || item.parent.documentName !== "Actor") return;
    if (globalThis.game?.user?.id && userId && userId !== globalThis.game.user.id) return;

    // 1. Poderes de Distinção que concedem subpoderes (Cabriolas, Akzath, Poses, Inovações, etc.)
    const cfgSub = obterConfigSubpoderesDistincao(item.name);
    if (cfgSub && !item.flags?.[MODULE_ID]?.subpoderesEscolhidos) {
      const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
      if (DialogV2?.prompt) {
        const actor = item.parent;
        const jaPossui = new Set((actor.items || []).map((i) => _normNome(i.name)));
        const candidatos = [];
        const vistos = new Set();
        const prefLow = cfgSub.prefixo.toLowerCase();

        // Coleta do Mundo primeiro e depois do compêndio poderes-extras
        for (const it of globalThis.game?.items || []) {
          if (it.type === "poder" && String(it.name || "").toLowerCase().startsWith(prefLow)) {
            const k = _normNome(it.name);
            if (!vistos.has(k) && !jaPossui.has(k)) {
              vistos.add(k);
              candidatos.push(it.toObject());
            }
          }
        }
        const packPoderes = globalThis.game?.packs?.get?.(`${MODULE_ID}.poderes-extras`);
        if (packPoderes) {
          const docs = await packPoderes.getDocuments().catch(() => []);
          for (const doc of docs) {
            if (doc.type === "poder" && String(doc.name || "").toLowerCase().startsWith(prefLow)) {
              const k = _normNome(doc.name);
              if (!vistos.has(k) && !jaPossui.has(k)) {
                vistos.add(k);
                candidatos.push(doc.toObject());
              }
            }
          }
        }

        if (candidatos.length) {
          candidatos.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
          const checksHtml = candidatos
            .map(
              (c, idx) =>
                `<label style="display:flex;align-items:center;gap:6px;margin:4px 0;"><input type="checkbox" name="sub_${idx}" value="${idx}" /> <span><strong>${escapeHtml(c.name)}</strong></span></label>`
            )
            .join("");

          await DialogV2.prompt({
            window: { title: `${cfgSub.distincao} — Escolher Subpoderes` },
            content: `<p>${escapeHtml(cfgSub.regra)}</p><p><small>Recomendado nesta escolha: <strong>${cfgSub.qtdInicial}</strong> opção(ões).</small></p><div style="max-height:260px;overflow-y:auto;padding:4px 2px;">${checksHtml}</div>`,
            rejectClose: false,
            ok: {
              label: "Adicionar Subpoderes à Ficha",
              callback: async (_ev, button) => {
                const form = button.form;
                const selecionados = [];
                for (let i = 0; i < candidatos.length; i++) {
                  if (form?.querySelector?.(`[name="sub_${i}"]`)?.checked) {
                    const obj = { ...candidatos[i] };
                    delete obj._id;
                    selecionados.push(obj);
                  }
                }
                if (selecionados.length) {
                  await actor.createEmbeddedDocuments("Item", selecionados);
                  globalThis.ui?.notifications?.info?.(
                    `${selecionados.length} subpoder(es) de ${cfgSub.distincao} adicionados à ficha de ${actor.name}!`
                  );
                }
                await item.setFlag(MODULE_ID, "subpoderesEscolhidos", selecionados.map((s) => s.name));
              },
            },
          });
        }
      }
      return;
    }

    const cfg = item.flags?.[MODULE_ID]?.escolhaAoAdicionar || obterConfigEscolhaAoAdicionar(item.name);
    if (!cfg) return;
    // Se já foi escolhido anteriormente nesta instância, não pergunta de novo
    if (item.flags?.[MODULE_ID]?.escolhaAplicada) return;

    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    if (!DialogV2?.prompt) return;

    let html = "";
    if (cfg.tipo === "atributo") {
      const opcoes = OPCOES_ATRIBUTOS.filter((o) => !(cfg.excluir || []).includes(o.key));
      const qtd = cfg.quantidade || 1;
      for (let i = 0; i < qtd; i++) {
        const valLbl = Array.isArray(cfg.valores) ? `+${cfg.valores[i]}` : `+${cfg.valor ?? 1}`;
        html += `<div class="form-group" style="margin-bottom:0.45rem;"><label>Atributo ${i + 1} (${valLbl})</label><select name="esc_${i}">${opcoes.map((o) => `<option value="${o.key}">${o.label}</option>`).join("")}</select></div>`;
      }
    } else if (cfg.tipo === "elemento" || cfg.tipo === "elemento_distincao") {
      html = `<div class="form-group"><label>Elemento</label><select name="esc_0">${OPCOES_ELEMENTOS.map((o) => `<option value="${o.key}">${o.label}</option>`).join("")}</select></div>`;
    } else if (cfg.tipo === "deslocamento") {
      html = `<div class="form-group"><label>Deslocamento Especial</label><select name="esc_0"><option value="climb">Escalada</option><option value="swim">Natação</option></select></div>`;
    } else if (cfg.tipo === "caminho_rei") {
      html = `<div class="form-group"><label>Caminho</label><select name="esc_0"><option value="soldado">Caminho do Soldado (For/Des/Con)</option><option value="governante">Caminho do Governante (Int/Sab/Car)</option></select></div>`;
    }

    await DialogV2.prompt({
      window: { title: cfg.titulo || `Configurar: ${item.name}` },
      content: `<p>Escolha a configuração para <strong>${escapeHtml(item.name)}</strong>:</p>${html}`,
      rejectClose: false,
      ok: {
        label: "Aplicar Escolha",
        callback: async (_ev, button) => {
          const form = button.form;
          const selecoes = [];
          const qtd = cfg.quantidade || 1;
          for (let i = 0; i < qtd; i++) {
            const v = form?.querySelector?.(`[name="esc_${i}"]`)?.value;
            if (v) selecoes.push(v);
          }
          const novosEfs = montarEfeitosDeEscolha(item.name, cfg, selecoes).map((ef) => ({
            ...ef,
            img: item.img || "icons/svg/aura.svg",
          }));
          if (novosEfs.length) {
            await item.createEmbeddedDocuments("ActiveEffect", novosEfs);
          }
          await item.setFlag(MODULE_ID, "escolhaAplicada", selecoes);
          globalThis.ui?.notifications?.info?.(`"${item.name}" configurado com sucesso (${selecoes.join(", ")})!`);
        },
      },
    });
  });
}

/**
 * Retorna a receita de auto-configuração oficial para um nome de item (ou null se exigir escolha manual).
 */
export function obterReceitaAutoConfig(nomeItem) {
  const chave = _normNome(nomeItem);
  const fn = AUTO_CONFIG_EFEITOS_T20[chave];
  return typeof fn === "function" ? fn() : null;
}

/**
 * Saneia o array de `changes` de um ActiveEffect, removendo linhas quebradas
 * (key vazia, value vazio sem valor conhecido, chaves corrompidas como "rd e")
 * e corrigindo typos conhecidos.
 */
export function sanearChangesEfeito(effect, nomeItem = "") {
  const sysCh = Array.isArray(effect?.system?.changes) && effect.system.changes.length
    ? effect.system.changes
    : Array.isArray(effect?.changes)
      ? effect.changes
      : [];

  const mapaValores = VALORES_CONHECIDOS_POR_ITEM[String(nomeItem || "").trim().toLowerCase()] || {};
  const novosChanges = [];
  const alteracoes = [];

  for (const ch of sysCh) {
    let key = String(ch?.key || "").trim();
    let val = String(ch?.value ?? "").trim();

    if (!key) {
      alteracoes.push("Removida linha com Attribute Key vazia");
      continue;
    }

    if (key.toLowerCase() === "rd e") {
      alteracoes.push("Removida chave corrompida 'rd e'");
      continue;
    }

    if (CORRECOES_CHAVE_TYPO[key.toLowerCase()]) {
      const corrigida = CORRECOES_CHAVE_TYPO[key.toLowerCase()];
      alteracoes.push(`Chave '${key}' corrigida para '${corrigida}'`);
      key = corrigida;
    }

    if (!val && mapaValores[key]) {
      val = mapaValores[key];
      alteracoes.push(`Preenchido valor oficial '${val}' para '${key}'`);
    }

    if (!val) {
      alteracoes.push(`Removida linha com valor vazio para '${key}'`);
      continue;
    }

    novosChanges.push({
      key,
      value: val,
      type: ch.type || (Number(ch.mode) === 5 ? "override" : Number(ch.mode) === 0 ? "custom" : "add"),
      phase: ch.phase || "initial",
      priority: ch.priority ?? 20,
    });
  }

  return {
    alterado: alteracoes.length > 0,
    changes: novosChanges,
    alteracoes,
  };
}

let _qaEmExecucao = false;

/**
 * Passo 1: Varre todos os packs de Itens do módulo `t20-extras`, importa itens com erros reais
 * de ActiveEffect para `pastaDestino` no Mundo (gravando `flags.t20-extras.qaOrigem`) e saneia seus efeitos.
 */
export async function importarECorrigirEfeitosPacks({
  pastaDestino = "QA — Efeitos Corrigidos",
  apenasAuditar = false,
} = {}) {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Apenas o Mestre pode auditar e corrigir compêndios.");
    return { totalEncontrados: 0, corrigidos: [] };
  }
  if (_qaEmExecucao) {
    ui.notifications?.warn("Manutenção QA já está em execução — aguarde concluir.");
    return { totalEncontrados: 0, corrigidos: [] };
  }
  _qaEmExecucao = true;
  try {
  const resp = await fetch(`modules/${MODULE_ID}/parasita_aleatorio/data/chaves_efeitos_t20.json`);
  const chavesJson = resp.ok ? await resp.json() : { chaves: [] };
  const chavesValidas = new Set((chavesJson.chaves || []).map((c) => c.key));

  const packsAlvo = game.packs.filter(
    (p) => p.metadata?.packageName === MODULE_ID && p.documentName === "Item"
  );

  let pasta = null;
  if (!apenasAuditar) {
    pasta =
      game.folders.find((f) => f.type === "Item" && f.name === pastaDestino) ||
      (await Folder.create({ name: pastaDestino, type: "Item", color: "#8a2c2c" }));
  }

  const corrigidos = [];
  const chavesCriadas = new Set();
  for (const pack of packsAlvo) {
    const docs = await pack.getDocuments();
    for (const doc of docs) {
      const efs = Array.from(doc.effects?.values ? doc.effects.values() : doc.effects || []);
      const ehBaseSemEfeito =
        ["comodo", "mobilia"].includes(doc.type) &&
        Boolean(doc.system?.residentes) &&
        efs.length === 0;
      const ehBaseMelhoravel =
        ["comodo", "mobilia"].includes(doc.type) &&
        efs.every((ef) => {
          const ch = ef?.system?.changes?.length ? ef.system.changes : ef?.changes || [];
          return ch.length === 0;
        }) &&
        (() => {
          const ded = deduzirEfeitoBaseComodoMobilia(doc);
          return Array.isArray(ded) && ded.some((ef) => (ef?.system?.changes?.length || 0) > 0);
        })();
      const temChaveCorrigivel = efs.some((ef) => {
        const ch = ef?.system?.changes?.length ? ef.system.changes : ef?.changes || [];
        return ch.some((c) => {
          const k = String(c?.key || "").trim().toLowerCase();
          return (
            Boolean(CORRECOES_CHAVE_TYPO[k]) ||
            k === "system.pericias.ofic.bonus" ||
            k === "ofício (ferreiro)" ||
            k === "oficio (ferreiro)"
          );
        });
      });
      if (!efs.length && !ehBaseSemEfeito) continue;

      const temErro =
        ehBaseSemEfeito ||
        ehBaseMelhoravel ||
        temChaveCorrigivel ||
        efs.some((ef) =>
          validarActiveEffect(ef, chavesValidas, doc.type).some((p) => p.nivel === "erro")
        );
      if (!temErro) continue;

      if (apenasAuditar) {
        corrigidos.push({ pack: pack.collection, name: doc.name, id: doc.id, status: "erro_detectado" });
        continue;
      }

      const chaveUnica = `${pack.collection}::${doc.id}`;
      if (chavesCriadas.has(chaveUnica)) continue;
      chavesCriadas.add(chaveUnica);

      const qaOrigem = {
        pack: pack.collection,
        docId: doc.id,
        folderId: doc.folder?.id || doc.folder || null,
        name: doc.name,
      };

      let itemMundo = game.items.find(
        (i) =>
          i.folder?.id === pasta?.id &&
          (i.flags?.[MODULE_ID]?.qaOrigem?.docId === doc.id || i.name === doc.name)
      );
      if (!itemMundo) {
        const obj = doc.toObject();
        delete obj._id;
        obj.folder = pasta?.id || null;
        obj.flags = { ...(obj.flags || {}), [MODULE_ID]: { ...(obj.flags?.[MODULE_ID] || {}), qaOrigem } };
        itemMundo = await Item.create(obj);
      } else if (!itemMundo.flags?.[MODULE_ID]?.qaOrigem) {
        await itemMundo.setFlag(MODULE_ID, "qaOrigem", qaOrigem);
      }

      const updates = [];
      const resumoItem = [];
      for (const ef of Array.from(itemMundo.effects?.values() || [])) {
        const res = sanearChangesEfeito(ef, itemMundo.name);
        if (res.alterado) {
          updates.push({
            _id: ef.id,
            "system.changes": res.changes,
          });
          resumoItem.push(`${ef.name}: ${res.alteracoes.join("; ")}`);
        }
      }

      if (updates.length) {
        await itemMundo.updateEmbeddedDocuments("ActiveEffect", updates);
      }

      corrigidos.push({
        pack: pack.collection,
        name: itemMundo.name,
        id: itemMundo.id,
        efeitosCorrigidos: updates.length,
        detalhes: resumoItem,
      });
    }
  }

  if (!apenasAuditar && corrigidos.length) {
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><h4>QA — Efeitos Corrigidos (${corrigidos.length} itens)</h4><p>Importados para a pasta <strong>${pastaDestino}</strong> com efeitos quebrados saneados.</p></div>`,
    });
    ui.notifications?.info(`${corrigidos.length} item(ns) com efeitos quebrados importados e saneados em "${pastaDestino}".`);
  }

  return { totalEncontrados: corrigidos.length, corrigidos };
  } finally {
    _qaEmExecucao = false;
  }
}

/**
 * Remove itens duplicados dentro da pasta `QA — Efeitos Corrigidos` (mantendo a melhor cópia por nome+tipo).
 */
export async function limparDuplicatasPastaQA({
  pastaDestino = "QA — Efeitos Corrigidos",
} = {}) {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Apenas o Mestre pode limpar duplicatas da pasta QA.");
    return { removidos: 0 };
  }
  const pasta = game.folders.find((f) => f.type === "Item" && f.name === pastaDestino);
  if (!pasta) {
    ui.notifications?.info(`Pasta "${pastaDestino}" não encontrada.`);
    return { removidos: 0 };
  }
  const itens = game.items.filter((i) => i.folder?.id === pasta.id);
  const grupos = new Map();
  for (const it of itens) {
    const chave = `${it.type}::${String(it.name || "").trim().toLowerCase()}`;
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(it);
  }
  const idsRemover = [];
  for (const lista of grupos.values()) {
    if (lista.length <= 1) continue;
    // Mantém o que tiver mais efeitos ou qaOrigem válido
    lista.sort((a, b) => {
      const scoreA = (a.effects?.size || 0) * 10 + (a.flags?.[MODULE_ID]?.qaOrigem?.docId ? 5 : 0);
      const scoreB = (b.effects?.size || 0) * 10 + (b.flags?.[MODULE_ID]?.qaOrigem?.docId ? 5 : 0);
      return scoreB - scoreA;
    });
    for (let i = 1; i < lista.length; i++) {
      idsRemover.push(lista[i].id);
    }
  }
  if (idsRemover.length) {
    await Item.deleteDocuments(idsRemover);
    ui.notifications?.info(`${idsRemover.length} item(ns) duplicado(s) removido(s) de "${pastaDestino}".`);
  } else {
    ui.notifications?.info(`Nenhuma duplicata encontrada em "${pastaDestino}".`);
  }
  return { removidos: idsRemover.length };
}

/**
 * Passo 2: Aplica receitas determinísticas oficiais de T20 (`AUTO_CONFIG_EFEITOS_T20`)
 * nos itens da pasta `QA — Efeitos Corrigidos`, substituindo efeitos quebrados/vazios por efeitos
 * Foundry v14 completos (incluindo `@distincoes.<slug>`, `@attributes.movement.walk`, `@con`, etc.).
 */
const MAPA_PERICIAS_BASE = {
  acrobacia: "acro", adestramento: "ades", atletismo: "atle", atuacao: "atua",
  cavalgar: "cava", conhecimento: "conh", cura: "cura", diplomacia: "dipl",
  enganacao: "enga", fortitude: "fort", furtividade: "furt", guerra: "guer",
  iniciativa: "inic", intimidacao: "inti", intuicao: "intu", investigacao: "inve",
  jogatina: "joga", ladinagem: "ladi", luta: "luta", misticismo: "mist",
  nobreza: "nobr", percepcao: "perc", pilotagem: "pilo",
  pontaria: "pont", reflexos: "refl", religiao: "reli", sobrevivencia: "sobr",
  vontade: "vont",
};

const RECEITAS_EXATAS_BASE_MOBILIA = {
  despensa: (item) => [
    {
      name: `Base — ${item.name} (+2 Espaços de Carga)`,
      type: "base",
      img: item.img || "icons/environment/settlement/city-hall.webp",
      transfer: false,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.attributes.carga.bonus", value: "2", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true } },
    },
  ],
  "bau reforcado": (item) => [
    {
      name: `Base — ${item.name} (+1 Espaço Adicional na Despensa)`,
      type: "base",
      img: item.img || "icons/containers/chest/chest-reinforced-steel-oak.webp",
      transfer: false,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.attributes.carga.bonus", value: "1", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true } },
    },
  ],
  "colchao de penas exoticas": (item) => [
    {
      name: `Base — ${item.name} (+3 PV Extras)`,
      type: "base",
      img: item.img || "icons/environment/settlement/city-hall.webp",
      transfer: false,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.attributes.pv.bonus.total", value: "3", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true } },
    },
  ],
  lareira: (item) => [
    {
      name: `Base — ${item.name} (RD Fogo 2)`,
      type: "base",
      img: item.img || "icons/magic/fire/flame-burning-hearth-stone.webp",
      transfer: false,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.tracos.resistencias.fogo.bonus", value: "2", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true } },
    },
    {
      ..._efOnUse(`Base — ${item.name} (+1 CD em Efeitos de Fogo)`, {
        description: "Fornece +1 na CD de efeitos de fogo.",
        types: ["spell", "ability"],
        changes: [{ key: "cd", value: "1", type: "add" }],
      }),
      transfer: false,
    },
  ],
  retratos: (item) => [
    {
      ..._efOnUse(`Base — ${item.name} (+5 Ajudar Residentes)`, {
        description: "Os residentes recebem +5 em testes de perícia para ajudar outros residentes.",
        types: ["skill"],
        changes: [{ key: "roll", value: "5", type: "add" }],
      }),
      transfer: false,
    },
  ],
  "patio de treinamento": (item) => [
    {
      ..._efOnUse(`Base — ${item.name} (+1 Ataque c/ Arma Escolhida)`, {
        description: "Os residentes recebem +1 nos testes de ataque com uma arma a sua escolha.",
        types: ["attack"],
        changes: [{ key: "ataque", value: "1", type: "add" }],
      }),
      transfer: false,
    },
  ],
  forjaria: (item) => [
    {
      ..._efOnUse(`Base — ${item.name} (+1 Dano c/ Arma Escolhida)`, {
        description: "Os residentes recebem +1 nas rolagens de dano com uma arma empunhada a sua escolha.",
        types: ["attack"],
        changes: [{ key: "dano", value: "1", type: "add" }],
      }),
      transfer: false,
    },
  ],
  estufa: (item) => [
    {
      ..._efOnUse(`Base — ${item.name} (+1 CD Preparados e Poções)`, {
        description: "Fornece +1 na CD de todos os seus preparados e poções.",
        types: ["ability", "consumable"],
        changes: [{ key: "cd", value: "1", type: "add" }],
      }),
      transfer: false,
    },
  ],
  "oficina de trabalho": (item) => [
    {
      ..._efOnUse(`Base — ${item.name} (+1 Ofício Escolhido)`, {
        description: "Cada residente recebe +1 em um Ofício a sua escolha.",
        types: ["skill"],
        changes: [{ key: "roll", value: "1", type: "add" }],
      }),
      transfer: false,
    },
  ],
  "oficina (dominio)": (item) => [
    {
      ..._efOnUse(`Domínio — ${item.name} (+2 Ofício)`, {
        description: "Fornece +2 em testes de Ofício (qualquer).",
        types: ["skill"],
        changes: [{ key: "roll", value: "2", type: "add" }],
      }),
      transfer: false,
    },
  ],
  // Segurança aplicada diretamente na ficha de Base (`system.seguranca.bonus`, transfer: true)
  guarita: (item) => [
    {
      name: `Base — ${item.name} (+4 Segurança)`,
      type: "base",
      img: item.img || "icons/environment/settlement/watchtower-lit.webp",
      transfer: true,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.seguranca.bonus", value: "4", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true, aplicaNaBase: true } },
    },
  ],
  "casa da guarda": (item) => [
    {
      name: `Base — ${item.name} (+4 Segurança)`,
      type: "base",
      img: item.img || "icons/environment/settlement/watchtower-lit.webp",
      transfer: true,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.seguranca.bonus", value: "4", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true, aplicaNaBase: true } },
    },
  ],
  "quarto do capitao": (item) => [
    {
      name: `Base — ${item.name} (+2 Segurança)`,
      type: "base",
      img: item.img || "icons/environment/settlement/watchtower-lit.webp",
      transfer: true,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.seguranca.bonus", value: "2", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true, aplicaNaBase: true } },
    },
  ],
  "domo protetor": (item) => [
    {
      name: `Base — ${item.name} (+2 Segurança)`,
      type: "base",
      img: item.img || "icons/magic/defensive/barrier-shield-dome-deflect-blue.webp",
      transfer: true,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.seguranca.bonus", value: "2", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true, aplicaNaBase: true } },
    },
  ],
  "sistema de seguranca": (item) => [
    {
      name: `Base — ${item.name} (+4 Segurança)`,
      type: "base",
      img: item.img || "icons/environment/traps/trap-jaw-steel.webp",
      transfer: true,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.seguranca.bonus", value: "4", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true, aplicaNaBase: true } },
    },
  ],
  "gargula animada": (item) => [
    {
      name: `Base — ${item.name} (+2 Segurança)`,
      type: "base",
      img: item.img || "icons/creatures/magical/construct-stone-earth-gray.webp",
      transfer: true,
      system: {
        onuse: false,
        abilityUse: { description: "", automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: [{ key: "system.seguranca.bonus", value: "2", type: "add", phase: "initial", priority: 20 }],
      },
      flags: { [MODULE_ID]: { efeitoBaseAuto: true, aplicaNaBase: true } },
    },
  ],
};

/**
 * Deduz um ActiveEffect Foundry v14 para itens `comodo` ou `mobilia` de Bases/Domínios
 * que possuem `system.residentes = true` (ou são cômodos de segurança da própria Base).
 */
export function deduzirEfeitoBaseComodoMobilia(item) {
  if (!item || !["comodo", "mobilia"].includes(item.type)) return null;
  const chaveNome = _normNome(item.name);
  if (typeof RECEITAS_EXATAS_BASE_MOBILIA[chaveNome] === "function") {
    return RECEITAS_EXATAS_BASE_MOBILIA[chaveNome](item);
  }
  if (!item.system?.residentes) return null;
  const desc = String(item.system?.description?.value || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (!desc) return null;

  const normDesc = desc.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const changes = [];
  const addCh = (key, val) => changes.push({ key, value: String(val), type: "add", phase: "initial", priority: 20 });

  const mDef = desc.match(/\+(\d+)\s+na\s+Defesa/i);
  if (mDef) addCh("system.attributes.defesa.bonus", mDef[1]);

  const mPv = desc.match(/\+(\d+)\s+(?:PV|pontos?\s+de\s+vida)/i);
  if (mPv) addCh("system.attributes.pv.bonus.total", mPv[1]);

  const mPm = desc.match(/\+(\d+)\s+(?:PM|pontos?\s+de\s+mana)/i);
  if (mPm) addCh("system.attributes.pm.bonus.total", mPm[1]);

  for (const [nomePer, sigla] of Object.entries(MAPA_PERICIAS_BASE)) {
    const rx = new RegExp(`\\+(\\d+)\\s+(?:em\\s+(?:testes\\s+de\\s+)?)?${nomePer}\\b`, "i");
    const mp = normDesc.match(rx);
    if (mp) addCh(`system.pericias.${sigla}.bonus`, mp[1]);
  }

  return [
    {
      name: `${/\(dom[ií]nio\)/i.test(item.name) ? "Domínio" : "Base"} — ${item.name}`,
      type: "base",
      img: item.img || "icons/environment/settlement/city-hall.webp",
      system: {
        changes,
        onuse: changes.length === 0,
        abilityUse: {
          description: changes.length === 0 ? desc.slice(0, 180) : "",
          automatic: false,
          aumenta: false,
          custo: null,
          names: [],
          types: ["self"],
        },
      },
      description: `<p>${desc}</p>`,
      transfer: false,
      flags: { [MODULE_ID]: { efeitoBaseAuto: true } },
    },
  ];
}

export async function autoConfigurarPastaQA({
  pastaDestino = "QA — Efeitos Corrigidos",
} = {}) {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Apenas o Mestre pode auto-configurar itens de QA.");
    return { configurados: [], manuais: [] };
  }
  if (_qaEmExecucao) {
    ui.notifications?.warn("Manutenção QA já está em execução — aguarde concluir.");
    return { configurados: [], manuais: [] };
  }
  _qaEmExecucao = true;
  try {

  const pasta = game.folders.find((f) => f.type === "Item" && f.name === pastaDestino);
  if (!pasta) {
    ui.notifications?.warn(`Pasta "${pastaDestino}" não encontrada. Execute o Passo 1 primeiro.`);
    return { configurados: [], manuais: [] };
  }

  const itensPasta = game.items.filter((i) => i.folder?.id === pasta.id);
  const configurados = [];
  const manuais = [];

  for (const item of itensPasta) {
    const receita = obterReceitaAutoConfig(item.name) || deduzirEfeitoBaseComodoMobilia(item);
    const cfgEscolha = obterConfigEscolhaAoAdicionar(item.name);
    const aplicouErrata = await aplicarErratasNoDocumento(item).catch(() => false);
    const diagUp = detectarUpgradesAusentesT20(item);
    let aplicouUpgrades = false;
    if (diagUp.patchUpgrades) {
      await item.update({ "system.upgrades": diagUp.patchUpgrades });
      aplicouUpgrades = true;
    }

    if (!receita && !cfgEscolha && !aplicouErrata && !aplicouUpgrades) {
      manuais.push(item.name);
      continue;
    }

    if (receita || cfgEscolha) {
      const idsAntigos = Array.from(item.effects?.values() || []).map((e) => e.id);
      if (idsAntigos.length) {
        await item.deleteEmbeddedDocuments("ActiveEffect", idsAntigos);
      }

      if (receita) {
        const aplicaNaBase = receita.some((ef) => ef?.flags?.[MODULE_ID]?.aplicaNaBase);
        if (aplicaNaBase && item.system?.residentes !== false) {
          await item.update({ "system.residentes": false });
        }
        const novos = receita.map((ef) => ({
          ...ef,
          img: item.img || "icons/svg/aura.svg",
        }));
        await item.createEmbeddedDocuments("ActiveEffect", novos);
      }
      if (cfgEscolha) {
        await item.setFlag(MODULE_ID, "escolhaAoAdicionar", cfgEscolha);
      }
    }
    const tags = [];
    if (receita) tags.push("efeitos");
    if (cfgEscolha) tags.push("escolha ao adicionar");
    if (aplicouErrata) tags.push("errata oficial");
    if (aplicouUpgrades) tags.push(`upgrades (${diagUp.faltando.join(", ")})`);
    configurados.push(`${item.name} (${tags.join(" + ")})`);
  }

  await ChatMessage.create({
    content: `<div class="parasita-chat-card"><h4>Auto-Configuração QA Concluída</h4><p><strong>${configurados.length}</strong> item(ns) auto-configurados com fórmulas oficiais T20 v14:</p><p style="font-size:0.85em;">${configurados.join(", ") || "Nenhum"}</p><p><strong>${manuais.length}</strong> item(ns) mantidos apenas saneados (exigem escolha do jogador ou ajuste narrativo).</p></div>`,
  });
  ui.notifications?.info(`Auto-configuração concluída: ${configurados.length} configurados, ${manuais.length} para revisão manual.`);

  return { configurados, manuais };
  } finally {
    _qaEmExecucao = false;
  }
}

/**
 * Passo 3: Devolve todos os itens da pasta `QA — Efeitos Corrigidos` de volta aos seus compêndios
 * originais de `t20-extras`, substituindo os originais no mesmo `_id` e na mesma pasta (preservando `@UUID`).
 */
export async function reaplicarPastaQANosCompendios({
  pastaDestino = "QA — Efeitos Corrigidos",
  removerDaRaiz = true,
} = {}) {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Apenas o Mestre pode gravar de volta nos compêndios.");
    return { substituidos: [], naoEncontrados: [] };
  }

  const pasta = game.folders.find((f) => f.type === "Item" && f.name === pastaDestino);
  if (!pasta) {
    ui.notifications?.warn(`Pasta "${pastaDestino}" não encontrada.`);
    return { substituidos: [], naoEncontrados: [] };
  }

  const itensPasta = game.items.filter((i) => i.folder?.id === pasta.id);
  if (!itensPasta.length) {
    ui.notifications?.info(`Nenhum item na pasta "${pastaDestino}".`);
    return { substituidos: [], naoEncontrados: [] };
  }

  // Indexa todos os packs de Item do módulo `t20-extras` por nome para fallback se `qaOrigem` não existir
  const packsModulo = game.packs.filter(
    (p) => p.metadata?.packageName === MODULE_ID && p.documentName === "Item"
  );
  const mapaFallback = new Map();
  for (const pack of packsModulo) {
    const idx = await pack.getIndex({ fields: ["folder"] });
    for (const entry of idx) {
      if (!mapaFallback.has(entry.name)) {
        mapaFallback.set(entry.name, {
          pack: pack.collection,
          docId: entry._id,
          folderId: entry.folder || null,
        });
      }
    }
  }

  // Agrupa itens por compêndio de destino para destrancar/retrancar cada pack uma única vez
  const porPack = new Map();
  const naoEncontrados = [];

  for (const item of itensPasta) {
    const origem = item.flags?.[MODULE_ID]?.qaOrigem || mapaFallback.get(item.name);
    const docId = origem?.docId || origem?.originalId;
    if (!origem?.pack || !docId) {
      naoEncontrados.push(item.name);
      continue;
    }
    if (!porPack.has(origem.pack)) porPack.set(origem.pack, []);
    porPack.get(origem.pack).push({ item, origem: { ...origem, docId } });
  }

  const substituidos = [];

  for (const [packCollection, lista] of porPack.entries()) {
    const pack = game.packs.get(packCollection);
    if (!pack) {
      for (const { item } of lista) naoEncontrados.push(item.name);
      continue;
    }

    const estavaTrancado = Boolean(pack.locked);
    try {
      if (estavaTrancado) {
        await pack.configure({ locked: false });
      }

      for (const { item, origem } of lista) {
        const dados = item.toObject();
        dados._id = origem.docId;
        dados.folder = origem.folderId || null;
        if (dados.flags?.[MODULE_ID]?.qaOrigem) {
          delete dados.flags[MODULE_ID].qaOrigem;
        }

        const docExistente = await pack.getDocument(origem.docId);
        const backupExistente = docExistente ? docExistente.toObject() : null;
        if (docExistente) {
          // Substitui mantendo exatamente o mesmo _id e folder (preserva @UUID!)
          await docExistente.delete();
        }
        try {
          await Item.create(dados, { pack: pack.collection, keepId: true });
        } catch (errCreate) {
          if (backupExistente) {
            await Item.create(backupExistente, { pack: pack.collection, keepId: true }).catch(() => {});
          }
          throw errCreate;
        }

        if (removerDaRaiz) {
          await item.delete();
        }
        substituidos.push({ name: item.name, pack: pack.collection, id: origem.docId });
      }
    } finally {
      if (estavaTrancado) {
        await pack.configure({ locked: true });
      }
    }
  }

  // Se a pasta ficou vazia e removerDaRaiz=true, remove a pasta vazia também
  if (removerDaRaiz && !game.items.some((i) => i.folder?.id === pasta.id)) {
    await pasta.delete();
  }

  await ChatMessage.create({
    content: `<div class="parasita-chat-card"><h4>Devolução aos Compêndios Concluída</h4><p><strong>${substituidos.length}</strong> item(ns) substituídos nos seus compêndios originais (mesmo ID e pasta, <code>@UUID</code> preservados).</p>${naoEncontrados.length ? `<p><strong>Não localizados (${naoEncontrados.length}):</strong> ${naoEncontrados.join(", ")}</p>` : ""}</div>`,
  });
  ui.notifications?.info(`${substituidos.length} item(ns) devolvidos aos compêndios originais!`);

  return { substituidos, naoEncontrados };
}

// =============================================================================
// AUDITORIA & AUTO-APLICAÇÃO DE UPGRADES (MATERIAIS / MELHORIAS / ENCANTOS T20)
// =============================================================================

const _MATERIAIS_T20_JS = {
  "aco-rubi": "rubySteel", "aco rubi": "rubySteel", "adamante": "adamant",
  "gelo eterno": "everlastingIce", "madeira tollon": "darkWood", "madeira de tollon": "darkWood",
  "materia vermelha": "redMatter", "mitral": "mithril", "couro de dragao": "dragonLeather",
  "metal arco-iris": "rainbowMetal", "metal arco iris": "rainbowMetal", "prata": "silver",
  "casco de monstro": "monsterHull", "couraca de kaiju": "kaijuPlating",
  "couro de bulette": "buletteLeather", "cristal de sol": "sunCrystal",
  "ferro coral": "ironCoral", "pena de kraken": "krakenFeather",
  "quitina quelicerossauro": "razzaChitin", "quitina razza": "razzaChitin",
};

const _MELHORIAS_ARMA_JS = {
  certeira: "accurate", certeiro: "accurate", pungente: "pungent", cruel: "cruel",
  atroz: "atrocious", equilibrada: "balanced", equilibrado: "balanced",
  harmonizada: "harmonized", harmonizado: "harmonized", "injecao alquimica": "injection",
  macica: "massive", macico: "massive", "mira telescopica": "scope",
  precisa: "precise", preciso: "precise", penetrante: "penetrating",
  "banhado a ouro": "golden", "banhada a ouro": "golden",
  "cravejado de gemas": "gems", "cravejada de gemas": "gems",
  discreto: "discreet", discreta: "discreet", macabro: "macabre", macabra: "macabre",
};

const _MELHORIAS_EQUIP_JS = {
  ajustada: "adjusted", ajustado: "adjusted", "sob medida": "undermeasure",
  delicada: "delicate", delicado: "delicate", espinhosa: "thorny", espinhoso: "thorny",
  polida: "polished", polido: "polished", reforcada: "reinforced", reforcado: "reinforced",
  selada: "sealed", selado: "sealed", energetico: "energetic", energetica: "energetic",
  harmonizado: "harmonized", harmonizada: "harmonized", poderoso: "powerful", poderosa: "powerful",
  potencializador: "enhancer", canalizador: "channeler", vigilante: "vigilant",
  aprimorado: "enhanced", aprimorada: "enhanced",
  "banhado a ouro": "golden", "banhada a ouro": "golden",
  "cravejado de gemas": "gems", "cravejada de gemas": "gems",
  discreto: "discreet", discreta: "discreet", macabro: "macabre", macabra: "macabre",
};

const _ENCANTOS_ARMA_JS = {
  ameacadora: "menacing", ameacador: "menacing", anticriatura: "bane", arremesso: "throwing",
  assassina: "assassin", assassino: "assassin", cacadora: "hunting", cacador: "hunting",
  congelante: "frost", conjuradora: "spellstoring", conjurador: "spellstoring",
  corrosiva: "corrosive", corrosivo: "corrosive", dancarina: "dancing", dancarino: "dancing",
  defensora: "defending", defensor: "defending", destruidora: "destroying", destruidor: "destroying",
  dilacerante: "rending", drenante: "draining", eletrica: "shock", eletrico: "shock",
  energetica: "energetic", energetico: "energetic", excruciante: "excruciating",
  flamejante: "flaming", formidavel: "formidable", lancinante: "lancinating",
  magnifica: "magnificent", magnifico: "magnificent", piedosa: "merciful", piedoso: "merciful",
  profana: "unholy", profano: "unholy", sagrada: "holy", sagrado: "holy",
  sanguinaria: "wounding", sanguinario: "wounding", trovoada: "thundering",
  trovejante: "thundering", veloz: "speed", venenosa: "venomous", venenoso: "venomous",
};

const _ENCANTOS_EQUIP_JS = {
  abascanto: "abascanth", abascanta: "abascanth", abencoado: "blessed", abencoada: "blessed",
  acrobatico: "acrobatic", acrobatica: "acrobatic", alado: "winged", alada: "winged",
  animado: "animated", animada: "animated", assustador: "frightful", assustadora: "frightful",
  caustica: "caustic", caustico: "caustic", defensor: "defending", defensora: "defending",
  escorregadio: "slick", escorregadia: "slick", esmagador: "bashing", esmagadora: "bashing",
  fantasmagorico: "ghostly", fantasmagorica: "ghostly", gelido: "frost", gelida: "frost",
  guardiao: "guardian", guardia: "guardian", hipnotico: "hypnotic", hipnotica: "hypnotic",
  ilusorio: "illusory", ilusoria: "illusory", incandescente: "incandescent",
  invulneravel: "invulnerable", opaco: "opaque", opaca: "opaque",
  protetor: "protector", protetora: "protector", refletor: "reflecting", refletora: "reflecting",
  relampejante: "lightning", reluzente: "blinding", sombrio: "shadow", sombria: "shadow",
  zeloso: "zealous", zelosa: "zealous",
};

const _TERMOS_AMBIGUOS_UP = new Set([
  "discreto", "discreta", "equilibrada", "equilibrado", "delicada", "delicado",
  "polida", "polido", "ajustada", "ajustado", "reforcada", "reforcado",
  "alado", "alada", "macabro", "macabra", "poderoso", "poderosa",
  "precisa", "preciso", "assustador", "assustadora",
]);

function _normUp(txt) {
  return String(txt || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function _escRx(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Detecta upgrades oficiais (material especial, melhorias e encantos) declarados na
 * descrição de uma `arma` ou `equipamento` (armadura/escudo/esotérico) que ainda não
 * estejam preenchidos em `system.upgrades`.
 */
export function detectarUpgradesAusentesT20(doc) {
  const tipoLow = String(doc?.type || "").trim().toLowerCase();
  if (tipoLow !== "arma" && tipoLow !== "equipamento") {
    return { faltando: [], patchUpgrades: null };
  }
  const sys = doc?.system || {};
  const subtipo = String(sys.tipo || "").trim().toLowerCase();
  if (tipoLow === "equipamento" && !["leve", "pesada", "escudo", "esoterico"].includes(subtipo)) {
    return { faltando: [], patchUpgrades: null };
  }

  const norm = _normUp(sys?.description?.value || "");
  if (!norm) return { faltando: [], patchUpgrades: null };

  const sentencas = norm.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  if (!sentencas.length) return { faltando: [], patchUpgrades: null };
  const comProp = sentencas.filter((s) => s.includes("propriedades:"));
  const relevantes = comProp.length
    ? comProp
    : [
        sentencas[0],
        ...sentencas.slice(1).filter((s) =>
          /(?:propriedades\s*:|(?:esta|este|essa|esse|ela|ele)\s+(?:e\s+um[a]?\s+|arma|armadura|escudo)|conta\s+como|funciona\s+como|possui\s+(?:a|as)\s+(?:melhoria|encanto)|feita?\s+de|forjad[ao]\s+(?:em|de)|feito\s+de|material\s+especial)/.test(s)
        ),
      ];
  const bloco = relevantes.join(" . ");

  // 1. Material especial
  let matDetectado = null;
  for (const [termo, matId] of Object.entries(_MATERIAIS_T20_JS)) {
    if (termo === "prata" && tipoLow !== "arma") continue;
    const rx = new RegExp(`(?:de|em|material\\s+especial(?:\\s+de)?)\\s+${_escRx(termo)}\\b`);
    if (rx.test(bloco)) {
      if (termo === "prata" && /(?:pecas?|moedas?|t\$|tp)\s+de\s+prata/.test(bloco)) continue;
      if (new RegExp(`esferas\\s+de\\s+${_escRx(termo)}\\b`).test(bloco)) continue;
      matDetectado = matId;
      break;
    }
  }

  const packCol = String(doc?.pack || doc?.flags?.["t20-automatized"]?.pack_sugerido || "").toLowerCase();
  const precoNum = Number(sys.preco || 0);
  const ehForte =
    bloco.includes("propriedades:") ||
    bloco.includes("melhoria") ||
    bloco.includes("superior") ||
    bloco.includes("encanto") ||
    norm.includes("artefato") ||
    packCol.includes("itens-magicos") ||
    precoNum >= 18000;
  const ehMagico =
    bloco.includes("propriedades:") ||
    bloco.includes("encanto") ||
    bloco.includes("encantad") ||
    norm.includes("artefato") ||
    norm.includes("item magico") ||
    norm.includes("arma magica") ||
    norm.includes("armadura magica") ||
    norm.includes("escudo magico") ||
    packCol.includes("itens-magicos") ||
    precoNum >= 18000;
  const mapaMel = tipoLow === "arma" ? _MELHORIAS_ARMA_JS : _MELHORIAS_EQUIP_JS;
  const mapaEnc = tipoLow === "arma" ? _ENCANTOS_ARMA_JS : _ENCANTOS_EQUIP_JS;

  const mels = [];
  for (const [termo, id] of Object.entries(mapaMel)) {
    if (mels.includes(id)) continue;
    if (_TERMOS_AMBIGUOS_UP.has(termo) && !ehForte) continue;
    if (new RegExp(`(?<![a-z0-9-])${_escRx(termo)}(?![a-z0-9-])`).test(bloco)) {
      mels.push(id);
      if (mels.length >= 4) break;
    }
  }

  const encs = [];
  if (ehMagico) {
    for (const [termo, id] of Object.entries(mapaEnc)) {
      if (encs.includes(id)) continue;
      if (_TERMOS_AMBIGUOS_UP.has(termo) && !ehForte) continue;
      if (termo === "arremesso") {
        const semCat = bloco.replace(/(?:armas?|ataques?|testes?)\s+de\s+arremesso/g, "");
        if (!/(?<![a-z0-9-])arremesso(?![a-z0-9-])/.test(semCat)) continue;
      }
      if (new RegExp(`(?<![a-z0-9-])${_escRx(termo)}(?![a-z0-9-])`).test(bloco)) {
        encs.push(id);
        if (encs.length >= 3) break;
      }
    }
  }

  if (!matDetectado && !mels.length && !encs.length) {
    return { faltando: [], patchUpgrades: null };
  }

  const upAtual = sys.upgrades && typeof sys.upgrades === "object" ? sys.upgrades : {};
  const itemType =
    Array.isArray(upAtual.itemType) && upAtual.itemType.length
      ? [...upAtual.itemType]
      : [tipoLow === "arma" ? "weapon" : subtipo === "escudo" ? "shield" : subtipo === "esoterico" ? "esoteric" : "armor"];
  const novoUp = {
    itemType,
    improvement: Array.isArray(upAtual.improvement) ? [...upAtual.improvement] : [],
    material: Array.isArray(upAtual.material) ? [...upAtual.material] : [],
    enchantment: Array.isArray(upAtual.enchantment) ? [...upAtual.enchantment] : [],
    curse: Array.isArray(upAtual.curse) ? [...upAtual.curse] : [],
    innovation: Array.isArray(upAtual.innovation) ? [...upAtual.innovation] : [],
    melhoria1: String(upAtual.melhoria1 || ""),
    melhoria2: String(upAtual.melhoria2 || ""),
    melhoria3: String(upAtual.melhoria3 || ""),
    melhoria4: String(upAtual.melhoria4 || ""),
    materialEspecial1: String(upAtual.materialEspecial1 || ""),
    encanto1: String(upAtual.encanto1 || ""),
    encanto2: String(upAtual.encanto2 || ""),
    encanto3: String(upAtual.encanto3 || ""),
    enableAutoUpgrades: true,
  };

  const faltando = [];
  if (matDetectado && !novoUp.materialEspecial1 && !novoUp.material.length) {
    novoUp.materialEspecial1 = matDetectado;
    faltando.push(`material:${matDetectado}`);
  }

  if (!novoUp.improvement.length) {
    const existMel = new Set([novoUp.melhoria1, novoUp.melhoria2, novoUp.melhoria3, novoUp.melhoria4].filter(Boolean));
    for (const m of mels) {
      if (existMel.has(m)) continue;
      for (const slot of ["melhoria1", "melhoria2", "melhoria3", "melhoria4"]) {
        if (!novoUp[slot]) {
          novoUp[slot] = m;
          existMel.add(m);
          faltando.push(`melhoria:${m}`);
          break;
        }
      }
    }
  }

  if (!novoUp.enchantment.length) {
    const existEnc = new Set([novoUp.encanto1, novoUp.encanto2, novoUp.encanto3].filter(Boolean));
    for (const e of encs) {
      if (existEnc.has(e)) continue;
      for (const slot of ["encanto1", "encanto2", "encanto3"]) {
        if (!novoUp[slot]) {
          novoUp[slot] = e;
          existEnc.add(e);
          faltando.push(`encanto:${e}`);
          break;
        }
      }
    }
  }

  return { faltando, patchUpgrades: faltando.length ? novoUp : null };
}

/**
 * Passo 1c (Manutenção QA): Audita `itens-magicos-extras` e `equipamentos-extras`
 * buscando armas/armaduras/escudos/esotéricos com material especial, melhorias ou encantos
 * citados na descrição mas ausentes em `system.upgrades`, importa-os para a pasta
 * `QA — Efeitos Corrigidos` já com `system.upgrades` preenchido e prontos para o Passo 3.
 */
export async function importarUpgradesFaltantesParaFilaQA(pastaDestino = "QA — Efeitos Corrigidos") {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Apenas o Mestre pode executar a auditoria de upgrades QA.");
    return { importados: [], ignorados: 0 };
  }
  if (_qaEmExecucao) {
    ui.notifications?.warn("Uma operação de manutenção QA já está em andamento. Aguarde concluir.");
    return { importados: [], ignorados: 0 };
  }
  _qaEmExecucao = true;
  try {
    let pasta = game.folders.find((f) => f.type === "Item" && f.name === pastaDestino);
    if (!pasta) {
      pasta = await Folder.create({ name: pastaDestino, type: "Item", sorting: "a" });
    }

    const existentesIds = new Set(
      game.items
        .filter((i) => i.folder?.id === pasta.id)
        .map((i) => i.flags?.[MODULE_ID]?.qaOrigem?.docId || i.name.toLowerCase())
    );

    const packsAlvo = [
      game.packs.get(`${MODULE_ID}.itens-magicos-extras`),
      game.packs.get(`${MODULE_ID}.equipamentos-extras`),
    ].filter(Boolean);

    const importados = [];
    let ignorados = 0;

    for (const pack of packsAlvo) {
      const docs = await pack.getDocuments();
      for (const doc of docs) {
        if (doc.type !== "arma" && doc.type !== "equipamento") continue;
        const diag = detectarUpgradesAusentesT20(doc);
        const semEfeitos = !doc.effects || doc.effects.size === 0;
        const receitaFaltante = semEfeitos ? obterReceitaAutoConfig(doc.name) : null;
        if (!diag.patchUpgrades && !receitaFaltante) continue;

        if (existentesIds.has(doc.id) || existentesIds.has(doc.name.toLowerCase())) {
          ignorados += 1;
          continue;
        }

        const dados = doc.toObject();
        delete dados._id;
        dados.folder = pasta.id;
        dados.system = dados.system || {};
        if (diag.patchUpgrades) {
          dados.system.upgrades = diag.patchUpgrades;
        }
        if (receitaFaltante) {
          dados.effects = receitaFaltante.map((ef) => ({
            ...ef,
            img: doc.img || "icons/svg/aura.svg",
          }));
        }
        dados.flags = dados.flags || {};
        dados.flags[MODULE_ID] = {
          ...(dados.flags[MODULE_ID] || {}),
          qaOrigem: {
            pack: pack.collection,
            docId: doc.id,
            folderId: doc.folder?.id || doc.folder || null,
          },
        };

        await Item.create(dados);
        existentesIds.add(doc.id);
        const resumoMotivo = [
          ...(diag.faltando || []),
          ...(receitaFaltante ? ["efeito PM"] : []),
        ].join(", ");
        importados.push(`${doc.name} (${resumoMotivo})`);
      }
    }

    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><h4>Auditoria de Upgrades (Materiais / Melhorias / Encantos)</h4><p><strong>${importados.length}</strong> item(ns) importados para <strong>${pastaDestino}</strong> já com <code>system.upgrades</code> preenchido${ignorados ? ` (${ignorados} já estavam na fila)` : ""}:</p><p style="font-size:0.85em;">${importados.join("<br>") || "Nenhum item com upgrade faltante encontrado."}</p><p class="parasita-hint">Revise os itens na pasta e clique em <strong>3. Devolver ao Compêndio (Substituir)</strong>.</p></div>`,
    });
    ui.notifications?.info(
      importados.length
        ? `${importados.length} item(ns) com upgrades faltantes importados e configurados em "${pastaDestino}"!`
        : "Nenhum item com upgrades faltantes encontrado nos compêndios."
    );
    return { importados, ignorados };
  } finally {
    _qaEmExecucao = false;
  }
}
