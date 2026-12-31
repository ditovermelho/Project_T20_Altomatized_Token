/**
 * ParasitaAleatório — Menu de Regras Opcionais da Campanha (Heróis de Arton, p. 280–328)
 *
 * - Registra um ApplicationV2 em Game Settings (`t20-extras.regrasOpcionaisMenu`) exclusivo do Mestre.
 * - Sincroniza automaticamente as 9 regras/configurações nativas do sistema `tormenta20` v1.6.7:
 *   `openRaces`, `lightFinesseWeapons`, `progressiveDefense`, `lancinatingVersion`,
 *   `carryWeight`, `currencyWeight`, `equipmentSlots`, `automaticManaSpend` e `showFoeDc`.
 * - Controla quais regras opcionais aparecem dinamicamente no Assistente T20+ (`ParasitaWizardApp`).
 */

import { MODULE_ID, normalizarNome } from "./text-utils.mjs";
import { aplicarIconeParasitaNaJanela } from "./ui-helpers.mjs";

export const SETTING_REGRAS_OPCIONAIS = "regrasOpcionais";

export const ATRIBUTOS_CHAVES = [
  { key: "for", label: "Força", sigla: "FOR" },
  { key: "des", label: "Destreza", sigla: "DES" },
  { key: "con", label: "Constituição", sigla: "CON" },
  { key: "int", label: "Inteligência", sigla: "INT" },
  { key: "sab", label: "Sabedoria", sigla: "SAB" },
  { key: "car", label: "Carisma", sigla: "CAR" },
];

export const CUSTO_PONTOS_ATRIBUTO = {
  "-1": -1,
  "0": 0,
  "1": 1,
  "2": 2,
  "3": 4,
  "4": 7,
};

export const METODOS_ATRIBUTOS = [
  { id: "pontos_10", label: "Pontos (10 pontos — Padrão)", tipo: "pontos", orcamento: 10, opcional: false, regraSomaMinima6: false },
  { id: "rolagem_padrao", label: "Rolagem Padrão (4d6kh3 → Tabela 1-1)", tipo: "rolagem", formula: "floor(((4d6kh3)-10)/2)", opcional: false, regraSomaMinima6: true },
  { id: "rolagem_epica_simplificada", label: "Rolagem Épica Simplificada (1d6-2)", tipo: "rolagem", formula: "1d6-2", opcional: false, regraSomaMinima6: true },
  { id: "pontos_5", label: "Pontos Variados (5 pontos — Pé no Chão)", tipo: "pontos", orcamento: 5, opcional: true, regraSomaMinima6: false },
  { id: "pontos_15", label: "Pontos Variados (15 pontos — Épico)", tipo: "pontos", orcamento: 15, opcional: true, regraSomaMinima6: false },
  { id: "classica", label: "Rolagem Clássica (3d6 → Tabela 1-1)", tipo: "rolagem", formula: "3d6", opcional: true, regraSomaMinima6: true },
  { id: "epica", label: "Rolagem Épica (3d6kh2+6 → Tabela 1-1)", tipo: "rolagem", formula: "3d6kh2+6", opcional: true, regraSomaMinima6: true },
  { id: "valkaria", label: "Método Valkaria (base 8 + 7d6 livres → Tabela 1-1)", tipo: "valkaria", formula: "7d6", opcional: true, regraSomaMinima6: false },
  { id: "khalmyr", label: "Método Khalmyr (fixos: 3, 3, 2, 1, 0, -1)", tipo: "fixo", valores: [3, 3, 2, 1, 0, -1], opcional: true, regraSomaMinima6: false },
  { id: "nimb", label: "Método Nimb (7d20kh6 → Tabela Nimb)", tipo: "nimb", formula: "7d20kh6", opcional: true, regraSomaMinima6: false },
];

export const FAIXAS_ETARIAS = [
  {
    id: "crianca",
    nome: "Criança (9 a 12 anos)",
    mods: { for: -2, con: -1, sab: -1 },
    resumo: "For -2, Con -1, Sab -1 · Tamanho Menor, Protegido dos Deuses, Sem Origem.",
  },
  {
    id: "adolescente",
    nome: "Adolescente (13 a 17 anos)",
    mods: { sab: -1 },
    resumo: "Sab -1 · Ímpeto Juvenil, Origem em Construção.",
  },
  {
    id: "jovem",
    nome: "Jovem (18 a 24 anos — Padrão)",
    mods: {},
    resumo: "Nenhum modificador (faixa etária padrão de T20).",
  },
  {
    id: "adulto",
    nome: "Adulto (25 a 39 anos)",
    mods: {},
    resumo: "1 poder geral extra, 1 complicação de idade (opcional).",
  },
  {
    id: "maduro",
    nome: "Maduro (40 a 59 anos)",
    mods: {},
    resumo: "+1 nível extra, 2 complicações de idade (O Peso da Idade).",
  },
  {
    id: "velho",
    nome: "Velho (60 a 79 anos)",
    mods: { for: -1, des: -1, con: -1 },
    resumo: "For -1, Des -1, Con -1 · +2 níveis extras, 3 complicações de idade, Aumento de Atributo bloqueado para físicos.",
  },
  {
    id: "anciao",
    nome: "Ancião (80+ anos)",
    mods: { for: -2, des: -2, con: -2 },
    resumo: "For -2, Des -2, Con -2 · +3 níveis extras, 4 complicações de idade, Aumento de Atributo bloqueado para físicos.",
  },
];

export const REGRAS_OPCIONAIS_PADRAO = {
  // Geração de Atributos (p. 280)
  geracaoAtributos: "pontos_10",
  liberarTodosMetodosAtributos: false,
  metodosAtributosAtivos: {
    pontos_5: false,
    pontos_15: false,
    classica: false,
    epica: false,
    valkaria: false,
    khalmyr: false,
    nimb: false,
  },
  // Personagens (p. 281-295)
  racasAbertas: false, // Sincronizado com tormenta20.openRaces
  devocoesAbertas: false,
  complicacoes: false,
  idadesVariadas: false,
  mortePorVelhice: false,
  objetivosHeroicos: false,
  papeisNoGrupo: false,
  // Combate Avançado (p. 296-304 — todas as 19 regras mecânicas)
  armasLevesAgeis: false, // Sincronizado com tormenta20.lightFinesseWeapons
  defesaEpica: false, // Sincronizado com tormenta20.progressiveDefense
  lancinanteRevisado: false, // Sincronizado com tormenta20.lancinatingVersion
  acoesRapidas: false,
  ataquesOportunidade: false,
  ataquesMirados: false,
  coberturaLeveEfeitos: false,
  desafiandoMorte: false,
  efeitosCriticos: false,
  escalandoCriaturas: false,
  falhasCriticas: false,
  morteAlternativa: false,
  ferimentosPermanentes: false,
  lesoes: false,
  maisArmasAgeis: false,
  movimentoIntercalado: false,
  posicionamento: false,
  rdCombinada: false,
  saqueRapidoLimitado: false,
  // Gerais (p. 305-327)
  culinariaAvancada: false,
  exploracaoMasmorras: false,
  dominios: false,
  // Configurações nativas adicionais do sistema tormenta20 v1.6.7
  regraCarga: true, // Sincronizado com tormenta20.carryWeight
  pesoMoedas: true, // Sincronizado com tormenta20.currencyWeight
  limiteItensVestidos: true, // Sincronizado com tormenta20.equipmentSlots
  gastoAutomaticoPM: false, // Sincronizado com tormenta20.automaticManaSpend
  mostrarCdAmeacas: false, // Sincronizado com tormenta20.showFoeDc
};

export const PRESETS_ESTILO_JOGO = {
  padrao: { ...REGRAS_OPCIONAIS_PADRAO },
  tatica: {
    ...REGRAS_OPCIONAIS_PADRAO,
    efeitosCriticos: true,
    falhasCriticas: true,
    morteAlternativa: true,
    lancinanteRevisado: true,
    rdCombinada: true,
  },
  epica: {
    ...REGRAS_OPCIONAIS_PADRAO,
    geracaoAtributos: "epica",
    defesaEpica: true,
    rdCombinada: true,
  },
  velha_guarda: {
    ...REGRAS_OPCIONAIS_PADRAO,
    geracaoAtributos: "classica",
    papeisNoGrupo: true,
    efeitosCriticos: true,
    falhasCriticas: true,
    lesoes: true,
    ferimentosPermanentes: true,
    exploracaoMasmorras: true,
  },
};

/**
 * Converte uma rolagem numérica (ex.: 3d6, 4d6kh3, 3d6kh2+6, 7d20kh6) para valor de atributo T20 (Tabela 1-1 / Nimb).
 */
export function converterRolagemParaAtributo(valor, modoNimb = false) {
  const n = Number(valor || 0);
  if (modoNimb) {
    if (n <= 3) return -3;
    if (n <= 7) return -2;
    if (n <= 9) return -1;
    if (n <= 11) return 0;
    if (n <= 13) return 1;
    if (n <= 15) return 2;
    if (n <= 17) return 3;
    if (n <= 19) return 4;
    return 5;
  }
  if (n <= 7) return -2;
  if (n <= 9) return -1;
  if (n <= 11) return 0;
  if (n <= 13) return 1;
  if (n <= 15) return 2;
  if (n <= 17) return 3;
  return 4;
}

/**
 * Calcula o total de pontos gastos na compra de atributos (Tabela 1-1: -1=-1pt, 0=0, 1=1, 2=2, 3=4, 4=7).
 */
export function calcularCustoPontosAtributos(atributosObj) {
  let total = 0;
  for (const { key } of ATRIBUTOS_CHAVES) {
    const val = Math.max(-1, Math.min(4, Number(atributosObj?.[key] ?? 0)));
    total += CUSTO_PONTOS_ATRIBUTO[String(val)] ?? 0;
  }
  return total;
}

function _lerSettingSegura(scope, key, fallback) {
  try {
    return game.settings.get(scope, key);
  } catch {
    return fallback;
  }
}

export function lerRegrasOpcionais() {
  const salvo = _lerSettingSegura(MODULE_ID, SETTING_REGRAS_OPCIONAIS, {}) || {};
  const openRaces = Boolean(_lerSettingSegura("tormenta20", "openRaces", salvo.racasAbertas || false));
  const lightFinesse = Boolean(_lerSettingSegura("tormenta20", "lightFinesseWeapons", salvo.armasLevesAgeis || false));
  const progressiveDef = Boolean(_lerSettingSegura("tormenta20", "progressiveDefense", salvo.defesaEpica || false));
  const lancVersion = _lerSettingSegura("tormenta20", "lancinatingVersion", "default");
  const carryWeight = Boolean(
    _lerSettingSegura("tormenta20", "carryWeight", salvo.regraCarga ?? REGRAS_OPCIONAIS_PADRAO.regraCarga)
  );
  const currencyWeight = Boolean(
    _lerSettingSegura("tormenta20", "currencyWeight", salvo.pesoMoedas ?? REGRAS_OPCIONAIS_PADRAO.pesoMoedas)
  );
  const equipmentSlots = Boolean(
    _lerSettingSegura(
      "tormenta20",
      "equipmentSlots",
      salvo.limiteItensVestidos ?? REGRAS_OPCIONAIS_PADRAO.limiteItensVestidos
    )
  );
  const automaticManaSpend = Boolean(
    _lerSettingSegura(
      "tormenta20",
      "automaticManaSpend",
      salvo.gastoAutomaticoPM ?? REGRAS_OPCIONAIS_PADRAO.gastoAutomaticoPM
    )
  );
  const showFoeDc = Boolean(
    _lerSettingSegura("tormenta20", "showFoeDc", salvo.mostrarCdAmeacas ?? REGRAS_OPCIONAIS_PADRAO.mostrarCdAmeacas)
  );

  return {
    ...REGRAS_OPCIONAIS_PADRAO,
    ...salvo,
    racasAbertas: openRaces,
    armasLevesAgeis: lightFinesse,
    defesaEpica: progressiveDef,
    lancinanteRevisado: lancVersion !== "default",
    regraCarga: carryWeight,
    pesoMoedas: currencyWeight,
    limiteItensVestidos: equipmentSlots,
    gastoAutomaticoPM: automaticManaSpend,
    mostrarCdAmeacas: showFoeDc,
  };
}

const PODERES_CULINARIA_AVANCADA = new Set([
  "as da cozinha",
  "bom de garfo",
  "tempero especial",
]);

const COMPLICACOES_IDADE = new Set([
  "abatido",
  "catarata",
  "dedos tremulos",
  "definhamento",
  "desatento",
  "devagar, jovem!",
  "devagar jovem",
  "gota",
  "juntas duras",
  "melancolico",
  "memorias tristes",
  "no meu tempo...",
  "no meu tempo",
  "pulmao ruim",
  "rabugento",
  "recurvado",
  "sono ruim",
  "teimoso",
  "tosse",
  "turrao",
  "velha ferida",
]);

const PAPEIS_NO_GRUPO_NOMES = new Set([
  "advogado",
  "arquivista",
  "bibliotecario",
  "cartografo",
  "enfermeiro",
  "estrategista",
  "juiz",
  "mestre de cerimonias",
  "tesoureiro",
]);

const OBJETIVOS_HEROICOS_NOMES = new Set([
  "desafio",
  "descoberta",
  "lideranca",
  "obra",
  "riqueza",
  "salvacao",
  "vinganca",
]);

/**
 * Identifica a qual regra opcional um Item/Poder pertence (ou `null` se for regra padrão T20).
 * Função pura para cobertura de testes unitários.
 */
export function detectarRegraOpcionalDoItem(item) {
  if (!item) return null;
  const nomeNorm = normalizarNome(item.name || item.nome || "");
  const pasta = normalizarNome(
    `${item.folderName || ""} ${item.parentFolderName || ""} ${item.folder?.name || ""} ${item.flags?.["t20-automatized"]?.pasta_mundo || ""}`
  );
  const sub = normalizarNome(item.subtipoPoder || item.system?.subtipo || "");
  const tp = normalizarNome(item.tipoPoder || item.system?.tipo || "");
  const contexto = `${pasta} ${sub}`.trim();
  const ehPoderPadraoExplicito =
    ["classe", "origem", "raca", "racial", "concedido", "tormenta", "combate", "destino", "magia"].includes(tp) &&
    !contexto.includes("complicac") &&
    !contexto.includes("idade") &&
    !contexto.includes("papeis") &&
    !contexto.includes("objetivos") &&
    !contexto.includes("culinaria");

  if (
    PODERES_CULINARIA_AVANCADA.has(nomeNorm) ||
    contexto.includes("culinaria") ||
    contexto.includes("pratos especiais") ||
    contexto.includes("ingredientes")
  ) {
    return "culinariaAvancada";
  }

  if (
    contexto.includes("idades variadas") ||
    contexto.includes("peso da idade") ||
    contexto.includes("complicacoes de idade") ||
    (!ehPoderPadraoExplicito && item.type === "poder" && COMPLICACOES_IDADE.has(nomeNorm))
  ) {
    return "idadesVariadas";
  }

  if (contexto.includes("complicac")) {
    return "complicacoes";
  }

  if (
    contexto.includes("papeis no grupo") ||
    contexto.includes("papel no grupo") ||
    (!ehPoderPadraoExplicito && item.type === "poder" && PAPEIS_NO_GRUPO_NOMES.has(nomeNorm))
  ) {
    return "papeisNoGrupo";
  }

  if (
    contexto.includes("objetivos heroicos") ||
    contexto.includes("objetivo heroico") ||
    (!ehPoderPadraoExplicito && item.type === "poder" && OBJETIVOS_HEROICOS_NOMES.has(nomeNorm))
  ) {
    return "objetivosHeroicos";
  }

  if (contexto.includes("dominios") || contexto.includes("construcoes de guerra")) {
    return "dominios";
  }

  if (contexto.includes("exploracao de masmorras")) {
    return "exploracaoMasmorras";
  }

  return null;
}

/**
 * Retorna `true` se o Item/Poder puder aparecer na campanha atual conforme as Regras Opcionais ativas.
 * Itens/poderes de regras opcionais desativadas são ocultados automaticamente.
 */
export function itemPermitidoPorRegrasOpcionais(item, regrasOpcional = null) {
  const regra = detectarRegraOpcionalDoItem(item);
  if (!regra) return true;
  const regras = regrasOpcional || lerRegrasOpcionais();
  return Boolean(regras?.[regra]);
}

export async function salvarRegrasOpcionais(novasRegras) {
  const mesclado = { ...REGRAS_OPCIONAIS_PADRAO, ...novasRegras };
  await game.settings.set(MODULE_ID, SETTING_REGRAS_OPCIONAIS, mesclado);

  // Sincroniza as 9 settings nativas do sistema tormenta20 quando disponíveis
  const sincronizarNativa = async (key, valor) => {
    try {
      if (game.settings.settings.has(`tormenta20.${key}`)) {
        await game.settings.set("tormenta20", key, valor);
      }
    } catch (err) {
      console.warn(`ParasitaAleatório: não foi possível sincronizar tormenta20.${key}`, err);
    }
  };

  await sincronizarNativa("openRaces", Boolean(mesclado.racasAbertas));
  await sincronizarNativa("lightFinesseWeapons", Boolean(mesclado.armasLevesAgeis));
  await sincronizarNativa("progressiveDefense", Boolean(mesclado.defesaEpica));
  await sincronizarNativa("lancinatingVersion", mesclado.lancinanteRevisado ? "revised" : "default");
  await sincronizarNativa("carryWeight", Boolean(mesclado.regraCarga));
  await sincronizarNativa("currencyWeight", Boolean(mesclado.pesoMoedas));
  await sincronizarNativa("equipmentSlots", Boolean(mesclado.limiteItensVestidos));
  await sincronizarNativa("automaticManaSpend", Boolean(mesclado.gastoAutomaticoPM));
  await sincronizarNativa("showFoeDc", Boolean(mesclado.mostrarCdAmeacas));

  return mesclado;
}

const BaseAppV2 =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.api?.ApplicationV2
    ? foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2)
    : class {};

export class RegrasOpcionaisMenuApp extends BaseAppV2 {
  static DEFAULT_OPTIONS = {
    id: "t20-extras-regras-opcionais",
    classes: ["parasita-aleatorio", "parasita-regras-menu"],
    tag: "form",
    window: {
      title: "T20-Extras — Regras Opcionais da Campanha",
      icon: "fa-solid fa-sliders",
      resizable: true,
    },
    position: {
      width: 700,
      height: 680,
    },
    actions: {
      aplicarPreset: RegrasOpcionaisMenuApp._onAplicarPreset,
      salvarRegras: RegrasOpcionaisMenuApp._onSalvarRegras,
    },
  };

  static PARTS = {
    body: {
      template: "modules/t20-extras/parasita_aleatorio/templates/regras-opcionais.hbs",
      scrollable: [".parasita-scroll"],
    },
  };

  constructor(options = {}) {
    super(options);
    this.regras = lerRegrasOpcionais();
  }

  async _prepareContext(_options) {
    const ativos = this.regras.metodosAtributosAtivos || {};
    return {
      regras: this.regras,
      metodosAtributos: METODOS_ATRIBUTOS.map((m) => ({
        ...m,
        selected: m.id === this.regras.geracaoAtributos,
      })),
      metodosOpcionaisChecks: METODOS_ATRIBUTOS.filter((m) => m.opcional).map((m) => ({
        ...m,
        checked: Boolean(ativos[m.id] || this.regras.liberarTodosMetodosAtributos),
      })),
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);
    const root = this.element;
    if (!root) return;

    root.querySelectorAll("input, select").forEach((el) => {
      el.addEventListener("change", (ev) => {
        const t = ev.currentTarget;
        if (!t.name) return;
        if (t.name.startsWith("metodoOpcional_")) {
          const mid = t.name.replace("metodoOpcional_", "");
          this.regras.metodosAtributosAtivos = {
            ...(this.regras.metodosAtributosAtivos || {}),
            [mid]: Boolean(t.checked),
          };
          return;
        }
        this.regras[t.name] = t.type === "checkbox" ? t.checked : t.value;
      });
    });
  }

  static _onAplicarPreset(_event, target) {
    const presetId = target.dataset.preset || "padrao";
    const preset = PRESETS_ESTILO_JOGO[presetId];
    if (!preset) return;
    this.regras = { ...preset };
    this.render();
  }

  static async _onSalvarRegras() {
    await salvarRegrasOpcionais(this.regras);
    ui.notifications.info("T20-Extras: Regras Opcionais da Campanha salvas e sincronizadas com o sistema Tormenta20.");
    this.close();
  }
}
