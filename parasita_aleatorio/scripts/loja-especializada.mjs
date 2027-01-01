/**
 * ParasitaAleatório — Regras Puras da Loja Especializada, Player Lojista & Troca 2-Way (`loja-especializada.mjs`)
 *
 * Módulo 100% puro (sem dependência de DOM/Foundry em runtime) contendo:
 *  - Catálogo de Especialidades T20 com Ofícios oficiais e subdivisões reais.
 *  - Formatação automática de nome da loja com prefixo de Ofício.
 *  - Classificação e filtragem de itens T20 por especialidade e subdivisão.
 *  - Presets editáveis de Serviços, Animais/Montarias e Mercenários T20.
 *  - Regras do modo Player Lojista + Baú da Loja (Ranks 1 a 5 / Personalizado).
 *  - Máquina de estado de Troca entre Jogadores com Consentimento Mútuo (2-way confirmation).
 */

export const SETTING_TROCAS_PENDENTES = "trocasPendentesT20";

export const CAPACIDADE_BAU_LOJA_RANKS = Object.freeze({
  1: 50,
  2: 100,
  3: 500,
  4: 1000,
  5: null, // Personalizado pelo GM (fallback 2000)
});

export const CAPACIDADE_BAU_LOJA_FALLBACK_CUSTOM = 2000;

export const ESPECIALIDADES_LOJA_T20 = Object.freeze({
  armas: Object.freeze({
    id: "armas",
    oficio: "Armeiro",
    prefixo: "Armearia",
    rotulo: "Armas (Ofício: Armeiro)",
    subdivisoes: Object.freeze([
      Object.freeze({ id: "simples", label: "Simples" }),
      Object.freeze({ id: "marciais", label: "Marciais" }),
      Object.freeze({ id: "exoticas", label: "Exóticas" }),
      Object.freeze({ id: "fogo", label: "Armas de Fogo" }),
      Object.freeze({ id: "municoes", label: "Munições" }),
    ]),
  }),
  armaduras: Object.freeze({
    id: "armaduras",
    oficio: "Armeiro",
    prefixo: "Armearia & Escudos",
    rotulo: "Armaduras & Escudos (Ofício: Armeiro)",
    subdivisoes: Object.freeze([
      Object.freeze({ id: "leves", label: "Armaduras Leves" }),
      Object.freeze({ id: "pesadas", label: "Armaduras Pesadas" }),
      Object.freeze({ id: "escudos", label: "Escudos" }),
    ]),
  }),
  alquimicos: Object.freeze({
    id: "alquimicos",
    oficio: "Alquimista",
    prefixo: "Alquimia",
    rotulo: "Alquímicos (Ofício: Alquimista)",
    subdivisoes: Object.freeze([
      Object.freeze({ id: "preparados", label: "Preparados" }),
      Object.freeze({ id: "catalisadores", label: "Catalisadores" }),
      Object.freeze({ id: "venenos", label: "Venenos" }),
    ]),
  }),
  alimentacao: Object.freeze({
    id: "alimentacao",
    oficio: "Cozinheiro",
    prefixo: "Cozinha",
    rotulo: "Alimentação (Ofício: Cozinheiro)",
    subdivisoes: Object.freeze([
      Object.freeze({ id: "pratos", label: "Pratos" }),
      Object.freeze({ id: "bebidas", label: "Bebidas" }),
      Object.freeze({ id: "racao", label: "Ração" }),
    ]),
  }),
  vestuario: Object.freeze({
    id: "vestuario",
    oficio: "Alfaiate",
    prefixo: "Alfaiataria",
    rotulo: "Vestuário (Ofício: Alfaiate)",
    subdivisoes: Object.freeze([
      Object.freeze({ id: "trajes", label: "Trajes" }),
      Object.freeze({ id: "acessorios", label: "Acessórios" }),
    ]),
  }),
  aventura: Object.freeze({
    id: "aventura",
    oficio: "Artesão / Comerciante",
    prefixo: "Empório de Aventura",
    rotulo: "Aventura (Ofício: Artesão / Comerciante)",
    subdivisoes: Object.freeze([
      Object.freeze({ id: "equipamento_aventura", label: "Equipamento de Aventura" }),
      Object.freeze({ id: "ferramentas", label: "Ferramentas" }),
      Object.freeze({ id: "esotericos", label: "Esotéricos" }),
    ]),
  }),
  servicos: Object.freeze({
    id: "servicos",
    oficio: "Prestador de Serviços",
    prefixo: "Serviços",
    rotulo: "Prestador de Serviços",
    subdivisoes: Object.freeze([
      Object.freeze({ id: "hospedagem", label: "Hospedagem" }),
      Object.freeze({ id: "conserto", label: "Conserto" }),
      Object.freeze({ id: "transporte", label: "Transporte" }),
      Object.freeze({ id: "cura", label: "Cura" }),
    ]),
  }),
  animais_mercenarios: Object.freeze({
    id: "animais_mercenarios",
    oficio: "Criador / Estábulo / Guilda de Mercenários",
    prefixo: "Estábulo & Mercenários",
    rotulo: "Animais, Montarias & Mercenários",
    subdivisoes: Object.freeze([
      Object.freeze({ id: "animais", label: "Animais" }),
      Object.freeze({ id: "montarias", label: "Montarias" }),
      Object.freeze({ id: "mercenarios", label: "Mercenários" }),
    ]),
  }),
  livre: Object.freeze({
    id: "livre",
    oficio: "",
    prefixo: "",
    rotulo: "Livre (Vendedor Autônomo)",
    subdivisoes: Object.freeze([]),
  }),
});

export const SERVICOS_PRESETS_T20 = Object.freeze([
  Object.freeze({
    id: "srv_hospedagem_comum",
    nome: "Hospedagem Comum (Estalagem)",
    categoria: "hospedagem",
    precoTS: 0.5,
    descricao: "Uma noite em quarto compartilhado com refeição simples (recuperação normal).",
    adicionaItem: false,
  }),
  Object.freeze({
    id: "srv_hospedagem_confortavel",
    nome: "Hospedagem Confortável",
    categoria: "hospedagem",
    precoTS: 2,
    descricao: "Quarto privativo limpo e refeição quente (recuperação confortável: dobro de PV/PM).",
    adicionaItem: false,
  }),
  Object.freeze({
    id: "srv_hospedagem_luxuosa",
    nome: "Hospedagem Luxuosa",
    categoria: "hospedagem",
    precoTS: 10,
    descricao: "Suíte nobre com banquete e serviços (recuperação luxuosa: triplo de PV/PM).",
    adicionaItem: false,
  }),
  Object.freeze({
    id: "srv_conserto",
    nome: "Conserto de Equipamento",
    categoria: "conserto",
    precoTS: 10,
    descricao: "Reparo completo de arma, armadura ou ferramenta avariada por um artesão qualificado.",
    adicionaItem: false,
  }),
  Object.freeze({
    id: "srv_transporte_carroca",
    nome: "Transporte de Carroça / Diligência (dia)",
    categoria: "transporte",
    precoTS: 5,
    descricao: "Viagem por estradas seguras entre povoados e cidades.",
    adicionaItem: false,
  }),
  Object.freeze({
    id: "srv_cura_templo",
    nome: "Cura em Templo (1º Círculo)",
    categoria: "cura",
    precoTS: 30,
    descricao: "Sacerdote conjura Curar Ferimentos ou purifica condição básica.",
    adicionaItem: false,
  }),
  Object.freeze({
    id: "srv_identificacao",
    nome: "Identificação Arcana (Comprovante)",
    categoria: "outros",
    precoTS: 50,
    descricao: "Estudioso analisa propriedades mágicas ou raras de um item e emite parecer escrito.",
    adicionaItem: true,
  }),
]);

export const ANIMAIS_MERCENARIOS_PRESETS_T20 = Object.freeze([
  Object.freeze({
    id: "ani_cavalo",
    nome: "Cavalo",
    categoria: "montarias",
    precoTS: 75,
    itemType: "equipamento",
    espacos: 0,
    bonusResumo: "Montaria Iniciante: deslocamento 12m e +1 ação de movimento por turno.",
    descricao: "Montaria padrão treinada para viagens longas em Arton (T20 Cap. 3).",
  }),
  Object.freeze({
    id: "ani_cavalo_guerra",
    nome: "Cavalo de Guerra",
    categoria: "montarias",
    precoTS: 400,
    itemType: "equipamento",
    espacos: 0,
    bonusResumo: "Montaria Veterano: deslocamento 12m, +1 ação de movimento e +2 em ataque em investida.",
    descricao: "Treinado para combate; não se assusta com barulhos de batalha (T20 Cap. 3).",
  }),
  Object.freeze({
    id: "ani_cao_caca",
    nome: "Cão de Caça",
    categoria: "animais",
    precoTS: 150,
    itemType: "equipamento",
    espacos: 0,
    bonusResumo: "Parceiro Perseguidor Iniciante: +2 em Percepção e Sobrevivência.",
    descricao: "Animal adestrado para rastrear trilhas e alertar contra emboscadas.",
  }),
  Object.freeze({
    id: "merc_capanga_adepto",
    nome: "Capanga / Mercenário Adepto",
    categoria: "mercenarios",
    precoTS: 150,
    itemType: "poder",
    espacos: 0,
    bonusResumo: "Parceiro Combatente Iniciante: +2 em testes de ataque.",
    descricao: "Mercenário contratado da guilda local para acompanhar o grupo em missões.",
  }),
  Object.freeze({
    id: "merc_veterano",
    nome: "Mercenário Veterano",
    categoria: "mercenarios",
    precoTS: 350,
    itemType: "poder",
    espacos: 0,
    bonusResumo: "Parceiro Combatente Veterano: +2 em testes de ataque e +1d6 em rolagens de dano.",
    descricao: "Espadachim experiente contratado para reforçar a linha de frente.",
  }),
  Object.freeze({
    id: "merc_guarda_costas",
    nome: "Guarda-Costas Veterano",
    categoria: "mercenarios",
    precoTS: 350,
    itemType: "poder",
    espacos: 0,
    bonusResumo: "Parceiro Guardião Veterano: +3 na Defesa.",
    descricao: "Especialista em escolta e proteção pessoal.",
  }),
]);

function _norm(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Retorna a definição de uma especialidade de loja T20 (fallback `"livre"`).
 */
export function obterEspecialidadeLojaT20(tipoLoja = "livre") {
  const k = _norm(tipoLoja);
  return ESPECIALIDADES_LOJA_T20[k] || ESPECIALIDADES_LOJA_T20.livre;
}

const _PREFIXOS_MASCULINOS = new Set(["seu", "sr", "sr.", "mestre", "dom", "velho", "tio", "frei", "padre", "capitao"]);
const _EXCECOES_MASCULINAS_EM_A = new Set(["luca", "joshua", "borba", "costa", "garcia", "nikita", "sasha", "mustafa"]);

function _escolherPreposicaoPT(nomeLojista) {
  const limpo = String(nomeLojista || "").trim();
  if (!limpo) return "de";
  const primeira = _norm(limpo.split(/\s+/)[0] || "");
  if (!primeira) return "de";
  if (_PREFIXOS_MASCULINOS.has(primeira)) return "do";
  if (primeira.endsWith("a") && !_EXCECOES_MASCULINAS_EM_A.has(primeira)) return "da";
  if (/[oeirlnmsuz]$/.test(primeira)) return "do";
  return "de";
}

/**
 * Formata automaticamente o nome de uma Loja Especializada combinando o Ofício real T20
 * com o nome do lojista (ex.: "Armearia do Seu Zé", "Cozinha da Joana", "Alfaiataria do João").
 * Quando `usarPrefixoOficio === false` ou `tipoLoja === "livre"`, retorna apenas `nomeLojista`.
 */
export function formatarNomeLojaEspecializada({
  tipoLoja = "livre",
  nomeLojista = "",
  usarPrefixoOficio = true,
} = {}) {
  const nome = String(nomeLojista || "").trim();
  const esp = obterEspecialidadeLojaT20(tipoLoja);
  if (!usarPrefixoOficio || esp.id === "livre" || !esp.prefixo) {
    return nome || "Loja";
  }
  if (!nome) return esp.prefixo;

  // Evita duplicação caso o nome já comece com o prefixo
  if (_norm(nome).startsWith(_norm(esp.prefixo))) return nome;

  // Se o nome já começar com preposição ("do ...", "da ...", "de ..."), concatena diretamente
  if (/^(de|do|da|dos|das)\s+/i.test(nome)) {
    return `${esp.prefixo} ${nome}`;
  }

  if (esp.id === "servicos" || esp.id === "animais_mercenarios") {
    return `${esp.prefixo} de ${nome}`;
  }

  const prep = _escolherPreposicaoPT(nome);
  return `${esp.prefixo} ${prep} ${nome}`;
}

const _RE_MUNICAO = /\b(flecha|virote|bala|pedra de funda|munic|dardos?|setas?)\b/;
const _RE_FOGO = /\b(pistola|mosquete|arcabuz|bacamarte|espingarda|canhao|garrucha)\b/;
const _RE_VENENO = /\b(veneno|peconha|beladona|cicuta|bruma sonolenta|essencia de sombra|nevoa toxica|estrangulador|riza|bile|bolor|toxina)\b/;
const _RE_CATALISADOR = /\b(catalisador|baga-de-fogo|dente-de-dragao|essencia abissal|liquen lilas|musgo purpura|ossos de monstro|po de cristal|po de giz|saco de sal|seixo de ambar|terra de cemiterio|cristal de mana)\b/;
const _RE_PREPARADO = /\b(acido|agua benta|balsamo|bomba|cosmetico|elixir|essencia de mana|fogo alquimico|po azul|po do desaparecimento|pocao|unguento|oleo|alquim)\b/;
const _RE_BEBIDA = /\b(cerveja|vinho|hidromel|gorad|cha|cafe|aguardente|licor|suco|rum|whisky|hidromel|bebida)\b/;
const _RE_RACAO = /\b(racao|mantimento|provisao)\b/;
const _RE_PRATO = /\b(prato|sopa|ensopado|assado|torta|pao|queijo|banquete|macarrao|curry|batata|bife|carne|peixe|bolo|guisado|refeicao|salada|frango)\b/;
const _RE_ACESSORIO = /\b(anel|amuleto|colar|capa|manto|botas?|luvas?|cinto|chapeu|coroa|bracelete|bandana|oculos|brinco|broche|fivel)\b/;
const _RE_TRAJE = /\b(traje|veste|tunica|roupa|tabardo|casaco|camisa|calca|vestido|uniforme|robe|quimono|avental)\b/;
const _RE_ESOTERICO = /\b(varinha|cajado|cetro|orbe|simbolo sagrado|tomo|medalhao|luva de ferro|dedal|esoterico|foco arcano|grimorio)\b/;
const _RE_FERRAMENTA = /\b(ferramenta|kit|instrumento|maleta|gazua|alambique|martelo de ferreiro|colecao|oficio|lupa|bussola|astrolabio)\b/;
const _RE_MONTARIA = /\b(cavalo|ponei|trobo|grifo|pegaso|lobo-das-cavernas|urso|montaria|mula|burro|camelo)\b/;
const _RE_ANIMAL = /\b(cao|cachorro|falcao|coruja|gato|corvo|animal|pet|familiar|boi|cabra|galinha)\b/;
const _RE_MERCENARIO = /\b(mercenario|capanga|guarda-costas|escudeiro|soldado|assassino de aluguel|guia)\b/;

/**
 * Classifica um item T20 em `{ tipoLoja, subdivisao }`.
 */
export function classificarItemEspecialidadeT20(item) {
  if (!item) return { tipoLoja: "livre", subdivisao: "geral" };
  const type = _norm(item.type);
  const sys = item.system || {};
  const tipo = _norm(sys.tipo ?? item.tipo);
  const subtipo = _norm(sys.subtipo ?? item.subtipo ?? sys.categoria);
  const prof = _norm(sys.proficiencia);
  const prop = _norm(sys.proposito);
  const nome = _norm(item.name || item.nome);

  // 1. Armas & Munições
  if (type === "arma" || tipo === "municao" || subtipo === "municao" || prop === "municao") {
    if (tipo === "municao" || subtipo === "municao" || prop === "municao" || _RE_MUNICAO.test(nome)) {
      return { tipoLoja: "armas", subdivisao: "municoes" };
    }
    if (prof === "fogo" || tipo === "fogo" || _RE_FOGO.test(nome)) {
      return { tipoLoja: "armas", subdivisao: "fogo" };
    }
    if (prof === "exotica" || tipo === "exotica") {
      return { tipoLoja: "armas", subdivisao: "exoticas" };
    }
    if (prof === "marcial" || tipo === "marcial") {
      return { tipoLoja: "armas", subdivisao: "marciais" };
    }
    return { tipoLoja: "armas", subdivisao: "simples" };
  }

  // 2. Armaduras & Escudos
  if (
    tipo === "escudo" ||
    subtipo === "escudo" ||
    tipo === "armadura" ||
    tipo === "leve" ||
    tipo === "pesada" ||
    subtipo === "armadura"
  ) {
    if (tipo === "escudo" || subtipo === "escudo" || nome.includes("escudo")) {
      return { tipoLoja: "armaduras", subdivisao: "escudos" };
    }
    if (tipo === "pesada" || subtipo === "pesada") {
      return { tipoLoja: "armaduras", subdivisao: "pesadas" };
    }
    return { tipoLoja: "armaduras", subdivisao: "leves" };
  }

  // 3. Alquímicos (Preparados / Catalisadores / Venenos)
  if (
    tipo === "alquimico" ||
    tipo === "veneno" ||
    tipo === "catalisador" ||
    tipo === "preparado" ||
    subtipo === "veneno" ||
    subtipo === "catalisador" ||
    subtipo === "preparado" ||
    (type === "consumivel" && (_RE_VENENO.test(nome) || _RE_CATALISADOR.test(nome) || _RE_PREPARADO.test(nome)))
  ) {
    if (tipo === "veneno" || subtipo === "veneno" || _RE_VENENO.test(nome)) {
      return { tipoLoja: "alquimicos", subdivisao: "venenos" };
    }
    if (tipo === "catalisador" || subtipo === "catalisador" || _RE_CATALISADOR.test(nome)) {
      return { tipoLoja: "alquimicos", subdivisao: "catalisadores" };
    }
    return { tipoLoja: "alquimicos", subdivisao: "preparados" };
  }

  // 4. Alimentação (Pratos / Bebidas / Ração)
  if (
    tipo === "alimentacao" ||
    tipo === "comida" ||
    tipo === "bebida" ||
    subtipo === "alimentacao" ||
    subtipo === "prato" ||
    subtipo === "bebida" ||
    subtipo === "racao" ||
    (type === "consumivel" && (_RE_BEBIDA.test(nome) || _RE_RACAO.test(nome) || _RE_PRATO.test(nome)))
  ) {
    if (tipo === "bebida" || subtipo === "bebida" || _RE_BEBIDA.test(nome)) {
      return { tipoLoja: "alimentacao", subdivisao: "bebidas" };
    }
    if (subtipo === "racao" || _RE_RACAO.test(nome)) {
      return { tipoLoja: "alimentacao", subdivisao: "racao" };
    }
    return { tipoLoja: "alimentacao", subdivisao: "pratos" };
  }

  // 5. Vestuário (Trajes / Acessórios)
  if (
    tipo === "vestuario" ||
    subtipo === "vestuario" ||
    subtipo === "traje" ||
    subtipo === "acessorio" ||
    (type === "equipamento" && (_RE_TRAJE.test(nome) || _RE_ACESSORIO.test(nome)))
  ) {
    if (subtipo === "acessorio" || (_RE_ACESSORIO.test(nome) && !_RE_TRAJE.test(nome))) {
      return { tipoLoja: "vestuario", subdivisao: "acessorios" };
    }
    return { tipoLoja: "vestuario", subdivisao: "trajes" };
  }

  // 6. Animais & Mercenários
  if (
    tipo === "animal" ||
    tipo === "montaria" ||
    tipo === "mercenario" ||
    subtipo === "animal" ||
    subtipo === "montaria" ||
    subtipo === "mercenario" ||
    _RE_MONTARIA.test(nome) ||
    _RE_ANIMAL.test(nome) ||
    _RE_MERCENARIO.test(nome)
  ) {
    if (tipo === "mercenario" || subtipo === "mercenario" || _RE_MERCENARIO.test(nome)) {
      return { tipoLoja: "animais_mercenarios", subdivisao: "mercenarios" };
    }
    if (tipo === "montaria" || subtipo === "montaria" || _RE_MONTARIA.test(nome)) {
      return { tipoLoja: "animais_mercenarios", subdivisao: "montarias" };
    }
    return { tipoLoja: "animais_mercenarios", subdivisao: "animais" };
  }

  // 7. Aventura (Esotéricos / Ferramentas / Equipamento de Aventura)
  if (tipo === "esoterico" || subtipo === "esoterico" || _RE_ESOTERICO.test(nome)) {
    return { tipoLoja: "aventura", subdivisao: "esotericos" };
  }
  if (tipo === "ferramenta" || subtipo === "ferramenta" || _RE_FERRAMENTA.test(nome)) {
    return { tipoLoja: "aventura", subdivisao: "ferramentas" };
  }
  if (type === "consumivel") {
    return { tipoLoja: "alquimicos", subdivisao: "preparados" };
  }
  if (type === "equipamento" || type === "tesouro") {
    return { tipoLoja: "aventura", subdivisao: "equipamento_aventura" };
  }

  return { tipoLoja: "livre", subdivisao: "geral" };
}

/**
 * Filtra e agrupa itens T20 respeitando especialidade (`tipoLoja`) e subdivisão real
 * (ex.: Alquímicos → Preparados / Catalisadores / Venenos; Armas → Simples / Marciais / Exóticas / Fogo / Munições).
 *
 * @param {Array<Record<string, any>>} itens
 * @param {string} [tipoLoja="livre"]
 * @param {string} [subdivisao="todas"]
 * @returns {{ tipoLoja: string, subdivisao: string, itens: Array<any>, grupos: Record<string, Array<any>> }}
 */
export function filtrarItensPorEspecialidadeT20(itens = [], tipoLoja = "livre", subdivisao = "todas") {
  const lista = Array.isArray(itens) ? itens : [];
  const esp = obterEspecialidadeLojaT20(tipoLoja);
  const subNorm = _norm(subdivisao || "todas") || "todas";
  const filtrados = [];
  const grupos = {};

  for (const sub of esp.subdivisoes) {
    grupos[sub.id] = [];
  }

  for (const it of lista) {
    if (!it) continue;
    const cls = classificarItemEspecialidadeT20(it);
    if (esp.id !== "livre" && cls.tipoLoja !== esp.id) continue;
    if (subNorm !== "todas" && cls.subdivisao !== subNorm) continue;
    const enriquecido = { ...it, _especialidade: cls.tipoLoja, _subdivisao: cls.subdivisao };
    filtrados.push(enriquecido);
    if (!grupos[cls.subdivisao]) grupos[cls.subdivisao] = [];
    grupos[cls.subdivisao].push(enriquecido);
  }

  return {
    tipoLoja: esp.id,
    subdivisao: subNorm,
    itens: filtrados,
    grupos,
  };
}

/**
 * Normaliza catálogo de serviços da loja (mantém presets ou entradas customizadas do GM).
 */
export function normalizarCatalogoServicos(lista = []) {
  const arr = Array.isArray(lista) ? lista : [];
  return arr
    .filter((s) => s && typeof s === "object" && String(s.nome || "").trim())
    .map((s, idx) => ({
      id: String(s.id || `srv_${idx + 1}`).trim(),
      nome: String(s.nome).trim(),
      categoria: String(s.categoria || "outros").trim().toLowerCase(),
      precoTS: Math.max(0, Math.round(Number(s.precoTS ?? s.preco ?? 0) * 10) / 10),
      descricao: String(s.descricao || "").trim(),
      adicionaItem: Boolean(s.adicionaItem),
    }));
}

/**
 * Normaliza catálogo de animais, montarias e mercenários da loja.
 */
export function normalizarCatalogoAnimaisMercenarios(lista = []) {
  const arr = Array.isArray(lista) ? lista : [];
  return arr
    .filter((a) => a && typeof a === "object" && String(a.nome || "").trim())
    .map((a, idx) => ({
      id: String(a.id || `ani_${idx + 1}`).trim(),
      nome: String(a.nome).trim(),
      categoria: String(a.categoria || "animais").trim().toLowerCase(),
      precoTS: Math.max(0, Math.round(Number(a.precoTS ?? a.preco ?? 0) * 10) / 10),
      itemType: ["equipamento", "tesouro", "poder"].includes(String(a.itemType || "").toLowerCase())
        ? String(a.itemType).toLowerCase()
        : (String(a.categoria || "").toLowerCase() === "mercenarios" ? "poder" : "equipamento"),
      espacos: Math.max(0, Number(a.espacos ?? 0)),
      bonusResumo: String(a.bonusResumo || "").trim(),
      descricao: String(a.descricao || "").trim(),
    }));
}

/**
 * Constrói o documento de Item T20 para adicionar na ficha do jogador ao comprar um animal/montaria ou contratar um mercenário.
 */
export function criarItemFichaDeAnimalOuMercenario(entrada) {
  const norm = normalizarCatalogoAnimaisMercenarios([entrada])[0];
  if (!norm) return null;
  const img =
    norm.categoria === "mercenarios"
      ? "icons/environment/people/infantry-armored.webp"
      : norm.categoria === "montarias"
        ? "icons/environment/creatures/horse-brown.webp"
        : "icons/creatures/mammals/hound-stalking-gray.webp";
  const descHtml = `<p><strong>${norm.bonusResumo || "Parceiro / Animal T20"}</strong></p><p>${norm.descricao || ""}</p>`;
  return {
    name: norm.nome,
    type: norm.itemType,
    img,
    system: {
      qtd: 1,
      preco: norm.precoTS,
      espacos: norm.espacos,
      tipo: norm.categoria === "mercenarios" ? "geral" : "animal",
      description: { value: descHtml },
    },
  };
}

/**
 * Constrói o item comprovante de serviço quando `adicionaItem === true`.
 */
export function criarItemComprovanteServico(servico, nomeLojista = "Lojista") {
  const norm = normalizarCatalogoServicos([servico])[0];
  if (!norm) return null;
  return {
    name: `Comprovante: ${norm.nome}`,
    type: "tesouro",
    img: "icons/sundries/documents/document-sealed-brown-red.webp",
    system: {
      qtd: 1,
      preco: 0,
      espacos: 0,
      description: {
        value: `<p>Serviço contratado com <strong>${String(nomeLojista || "Lojista")}</strong> por T$ ${norm.precoTS}.</p><p>${norm.descricao || ""}</p>`,
      },
    },
  };
}

/**
 * Retorna a capacidade em espaços do Baú da Loja de um Player Lojista conforme o Rank (1 a 5).
 *  - Rank 1: 50 | Rank 2: 100 | Rank 3: 500 | Rank 4: 1000
 *  - Rank 5 (Personalizado): `capacidadeCustom` (inteiro > 0), fallback 2000.
 */
export function obterCapacidadeBauLoja(rank = 1, capacidadeCustom = null) {
  const r = Math.floor(Number(rank || 1));
  if (r >= 1 && r <= 4) return CAPACIDADE_BAU_LOJA_RANKS[r];
  if (r >= 5) {
    const custom = Math.floor(Number(capacidadeCustom));
    return Number.isFinite(custom) && custom > 0 ? custom : CAPACIDADE_BAU_LOJA_FALLBACK_CUSTOM;
  }
  return CAPACIDADE_BAU_LOJA_RANKS[1];
}

/**
 * Normaliza a configuração de Player Lojista gravada na flag da loja.
 */
export function normalizarConfigPlayerLojista(raw = null) {
  const src = raw && typeof raw === "object" ? raw : {};
  const rankNum = Math.floor(Number(src.rankBau ?? 1));
  const rankBau = Math.max(1, Math.min(5, Number.isFinite(rankNum) ? rankNum : 1));
  const customNum = src.capacidadeCustom !== null && src.capacidadeCustom !== undefined && src.capacidadeCustom !== ""
    ? Math.floor(Number(src.capacidadeCustom))
    : null;
  return {
    ativo: Boolean(src.ativo),
    actorId: String(src.actorId || "").trim(),
    userId: String(src.userId || "").trim(),
    rankBau,
    capacidadeCustom: Number.isFinite(customNum) && customNum > 0 ? customNum : null,
  };
}

/**
 * Verifica se o jogador/personagem atual é o Player Lojista designado para esta loja.
 */
export function ehUsuarioPlayerLojista(cfgPlayerLojista, { userId = "", actorId = "" } = {}) {
  const cfg = normalizarConfigPlayerLojista(cfgPlayerLojista);
  if (!cfg.ativo) return false;
  const uid = String(userId || "").trim();
  const aid = String(actorId || "").trim();
  if (cfg.actorId && aid && cfg.actorId === aid) return true;
  if (cfg.userId && uid && cfg.userId === uid) return true;
  return false;
}

/**
 * Calcula o total de espaços ocupados pelos itens de um Baú da Loja.
 */
export function calcularEspacosOcupadosBauLoja(itens = []) {
  const lista = Array.isArray(itens) ? itens : [];
  let total = 0;
  for (const it of lista) {
    if (!it) continue;
    const esp = Math.max(0, Number(it.system?.espacos ?? it.espacos ?? 1));
    const qtd = Math.max(1, Math.floor(Number(it.system?.qtd ?? it.qtd ?? 1)));
    total += esp * qtd;
  }
  return Math.round(total * 100) / 100;
}

/**
 * Valida se um depósito de item cabe no Baú da Loja conforme o Rank configurado.
 */
export function validarDepositoBauLoja({
  espacosAtuais = 0,
  espacosItem = 1,
  quantidade = 1,
  rankBau = 1,
  capacidadeCustom = null,
} = {}) {
  const capacidade = obterCapacidadeBauLoja(rankBau, capacidadeCustom);
  const atuais = Math.max(0, Number(espacosAtuais || 0));
  const qtd = Math.max(1, Math.floor(Number(quantidade || 1)));
  const espUnit = Math.max(0, Number(espacosItem ?? 1));
  const adicionais = Math.round(espUnit * qtd * 100) / 100;
  const espacosFinal = Math.round((atuais + adicionais) * 100) / 100;
  if (espacosFinal > capacidade) {
    return {
      ok: false,
      capacidade,
      espacosAtuais: atuais,
      espacosAdicionais: adicionais,
      espacosFinal,
      motivo: `Espaço insuficiente no Baú da Loja (Rank ${Math.max(1, Math.min(5, Math.floor(Number(rankBau || 1))))}): ${espacosFinal}/${capacidade} espaços.`,
    };
  }
  return {
    ok: true,
    capacidade,
    espacosAtuais: atuais,
    espacosAdicionais: adicionais,
    espacosFinal,
  };
}

/**
 * Cria uma proposta de troca 2-way (status `"pendente"`, `aceiteOrigem: true`, `aceiteDestino: false`).
 * Nunca efetua transferência unilateral.
 */
export function criarPropostaTroca({
  id = "",
  origemActorId = "",
  origemNome = "Jogador A",
  destinoActorId = "",
  destinoNome = "Jogador B",
  ofertaItemId = null,
  ofertaItemNome = "",
  ofertaQtd = 1,
  ofertaMoedasTS = 0,
  pedidoItemId = null,
  pedidoItemNome = "",
  pedidoQtd = 1,
  pedidoMoedasTS = 0,
  criadoEm = null,
} = {}) {
  const origId = String(origemActorId || "").trim();
  const destId = String(destinoActorId || "").trim();
  if (!origId || !destId) {
    return { ok: false, motivo: "Origem e destino são obrigatórios para propor uma troca." };
  }
  if (origId === destId) {
    return { ok: false, motivo: "Não é possível propor troca consigo mesmo." };
  }

  const ofItemId = ofertaItemId ? String(ofertaItemId).trim() : null;
  const ofMoedas = Math.max(0, Math.round(Number(ofertaMoedasTS || 0) * 10) / 10);
  const pedItemId = pedidoItemId ? String(pedidoItemId).trim() : null;
  const pedMoedas = Math.max(0, Math.round(Number(pedidoMoedasTS || 0) * 10) / 10);

  if (!ofItemId && ofMoedas <= 0 && !pedItemId && pedMoedas <= 0) {
    return { ok: false, motivo: "Informe ao menos um item ou valor em T$ (ofertado ou pedido) para propor a troca." };
  }

  const propId = String(id || "").trim() || `trc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const proposta = {
    id: propId,
    origemActorId: origId,
    origemNome: String(origemNome || "Jogador A").trim(),
    destinoActorId: destId,
    destinoNome: String(destinoNome || "Jogador B").trim(),
    oferta: {
      itemId: ofItemId,
      itemNome: String(ofertaItemNome || "").trim(),
      qtd: Math.max(1, Math.floor(Number(ofertaQtd || 1))),
      moedasTS: ofMoedas,
    },
    pedido: {
      itemId: pedItemId,
      itemNome: String(pedidoItemNome || "").trim(),
      qtd: Math.max(1, Math.floor(Number(pedidoQtd || 1))),
      moedasTS: pedMoedas,
    },
    aceiteOrigem: true,
    aceiteDestino: false,
    status: "pendente",
    criadoEm: criadoEm || Date.now(),
  };

  return { ok: true, proposta };
}

/**
 * Processa a resposta (aceitar ou recusar/cancelar) de um participante em uma proposta de troca 2-way.
 * Função pura: não muta o objeto original.
 */
export function responderPropostaTroca(proposta, { actorId = "", aceitar = false } = {}) {
  if (!proposta || typeof proposta !== "object") {
    return { ok: false, prontaParaConcluir: false, motivo: "Proposta de troca inválida.", proposta: null };
  }
  if (proposta.status !== "pendente") {
    return { ok: false, prontaParaConcluir: false, motivo: `Proposta já encerrada (${proposta.status}).`, proposta };
  }

  const aid = String(actorId || "").trim();
  const ehOrigem = aid && aid === String(proposta.origemActorId || "").trim();
  const ehDestino = aid && aid === String(proposta.destinoActorId || "").trim();
  if (!ehOrigem && !ehDestino) {
    return { ok: false, prontaParaConcluir: false, motivo: "Apenas os participantes da troca podem responder.", proposta };
  }

  const atualizada = {
    ...proposta,
    oferta: { ...(proposta.oferta || {}) },
    pedido: { ...(proposta.pedido || {}) },
  };

  if (!aceitar) {
    if (ehOrigem) {
      atualizada.aceiteOrigem = false;
      atualizada.status = "cancelada";
    } else {
      atualizada.aceiteDestino = false;
      atualizada.status = "recusada";
    }
    return { ok: true, prontaParaConcluir: false, proposta: atualizada };
  }

  if (ehOrigem) atualizada.aceiteOrigem = true;
  if (ehDestino) atualizada.aceiteDestino = true;

  const ambosAceitaram = Boolean(atualizada.aceiteOrigem && atualizada.aceiteDestino);
  if (ambosAceitaram) {
    atualizada.status = "aprovada";
  }
  return { ok: true, prontaParaConcluir: ambosAceitaram, proposta: atualizada };
}

/**
 * Valida se uma proposta de troca pode ser executada atomicamente.
 * Exige consentimento mútuo explícito (`aceiteOrigem && aceiteDestino`).
 */
export function validarConclusaoTroca(proposta) {
  if (!proposta || typeof proposta !== "object") {
    return { ok: false, motivo: "Proposta ausente." };
  }
  if (!proposta.origemActorId || !proposta.destinoActorId || proposta.origemActorId === proposta.destinoActorId) {
    return { ok: false, motivo: "Participantes da troca inválidos." };
  }
  if (!proposta.aceiteOrigem || !proposta.aceiteDestino) {
    return { ok: false, motivo: "A troca exige consentimento mútuo de ambos os jogadores." };
  }
  if (!["aprovada", "pendente"].includes(proposta.status)) {
    return { ok: false, motivo: `Status incompatível para conclusão: ${proposta.status}.` };
  }
  return { ok: true };
}
