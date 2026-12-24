/**
 * ParasitaAleatório — Regras & Ferramentas de Campanha T20
 * Cobre:
 *  1. Criador de Ameaças por ND & Papel (Ameaças de Arton pp. 382–384) + Auto-injeção de habilidades de Tipo/Subtipo (Lefeu, Construto, Morto-Vivo, Gênio, Bando, Enxame)
 *  2. Exploração de Masmorras, Tempo Entre Aventuras & Domínios/Bases (Heróis de Arton / T20 Básico)
 *  3. Culinária Avançada, Recursos Naturais (Extração de Monstros), Itens Inteligentes & Amaldiçoados
 *  4. Escudo do Mestre (Tabelas Rápidas de CDs, Combate, Ambiente & Atitudes)
 *  5. Deuses Menores (Guia de Deuses Menores), Distinções (Heróis + Deuses) & Gerador de Traços/Objetivos/Papéis
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { aplicarIconeParasitaNaJanela } from "./ui-helpers.mjs";
import {
  autoConfigurarPastaQA,
  importarECorrigirEfeitosPacks,
  importarUpgradesFaltantesParaFilaQA,
  limparDuplicatasPastaQA,
  reaplicarPastaQANosCompendios,
} from "./effect-repair.mjs";
import { importarErratasExtrasParaFilaQA } from "./errata-manager.mjs";
import {
  contarPoderesDistincaoNoAtor,
  sincronizarEfeitosDistincaoDoAtor,
} from "./distinction-tracker.mjs";
import { lerRegrasOpcionais } from "./regras-opcionais.mjs";
import {
  INGREDIENTES_MONSTRUOSOS_T20,
  TABELA_DESAFIOS_DIVINOS_T20,
  abrirMenuMutagenista,
  abrirMenuRitualLich,
  calcularBeneficiosStatusDivino,
  construirEfeitosIngredientesMonstruosos,
  resolverDesafioDivino,
} from "./special-menus.mjs";
import {
  CATALOGO_DOENCAS_VENENOS,
  MANOBRAS_COMBATE_T20,
  MODIFICADORES_TATICOS_T20,
  OBRIGACOES_DIVINDADES_T20,
  TEMPLATES_CRIATURA_T20,
  VEICULOS_T20,
  calcularFabricacaoT20,
  calcularPatchTemplateAmeaca,
  calcularViagemT20,
  criarEstadoTesteEstendido,
  montarConfigChefeFinal,
  obterObrigacaoDivindade,
  registrarTesteEstendido,
  resolverTesteDoencaVeneno,
  rolarEfeitoCritico,
  rolarFalhaCritica,
} from "./core-rules-engine.mjs";

const _BaseApp =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.api?.ApplicationV2
    ? globalThis.foundry.applications.api.HandlebarsApplicationMixin(
        globalThis.foundry.applications.api.ApplicationV2
      )
    : class {};

let _cacheTipos = null;
let _cacheCampanha = null;
let _cachePeregrinos = null;

export const REGRAS_T20_ESCUDO = [
  { categoria: "Atributos & Testes", regra: "Testes & CDs (T20 p. 220)", resumo: "1d20 + bônus da perícia ≥ CD. 20 natural = sucesso automático (crítico em ataque); 1 natural = falha automática. Margem de +5/-5 altera resultados." },
  { categoria: "Atributos & Testes", regra: "Teste Estendido (T20 p. 222)", resumo: "Exige 3 (simples), 5 (complexo) ou 7 (muito complexo) sucessos antes de 3 falhas. Testes de ajuda dão +1 (+1 a cada 5 acima de 10)." },
  { categoria: "Combate & Ações", regra: "Economia de Ações (T20 p. 233)", resumo: "Por turno: 1 Ação Padrão + 1 Ação de Movimento + Ações Livres + 1 Reação por gatilho. Ação Completa consome Padrão + Movimento." },
  { categoria: "Combate & Ações", regra: "Iniciativa Única (T20 p. 231)", resumo: "Ameaças idênticas (ou todos os inimigos) compartilham 1 rolagem de Iniciativa usando o maior bônus do grupo." },
  { categoria: "Combate & Ações", regra: "Flanquear, Cobertura & Camuflagem (T20 p. 239)", resumo: "Flanquear: +2 ataque corpo a corpo. Cobertura Leve: +5 Defesa; Total: não pode ser alvo. Camuflagem Leve: 20% falha; Total: 50% falha." },
  { categoria: "Combate & Ações", regra: "Manobras de Combate (T20 p. 234)", resumo: "Teste oposto de Luta (Agarrar, Derrubar, Desarmar, Empurrar, Quebrar). Atropelar (ação completa) usa teste oposto de Atletismo ou Luta." },
  { categoria: "Combate & Ações", regra: "Investida & Fintar (T20 p. 234)", resumo: "Investida (completa): move até 2× desloc., +2 ataque, –2 Defesa até próximo turno. Fintar (padrão): Enganação vs Reflexos/Intuição deixa alvo desprevenido." },
  { categoria: "Dano, Morte & Descanso", regra: "Sangrando & Morte (T20 p. 236)", resumo: "0 PV ou menos = inconsciente e sangrando (Constituição CD 15 no início do turno; falha perde 1d6 PV). Morre ao atingir –metade dos PV máx (mín –10)." },
  { categoria: "Dano, Morte & Descanso", regra: "Descanso (T20 p. 106)", resumo: "Ruim: 1/2 nível PV/PM (mín 1). Normal: 1× nível. Confortável: 2× nível. Luxuoso: 3× nível. Itens (Saco de Dormir, Berço das Fadas) elevam a categoria." },
  { categoria: "Magia & PM", regra: "Limite de PM & Aprimoramentos (T20 p. 171)", resumo: "Gasto máximo por magia/habilidade = nível na classe (mín 1). Execução de magia com aprimoramentos nunca excede o limite de PM." },
  { categoria: "Magia & PM", regra: "Concentração & Condições (T20 p. 170)", resumo: "Lançar magia sofrendo dano ou em condição ruim exige Vontade (CD 15 + PM ou dano). Armadura impõe teste de Misticismo (CD 20 + PM) para magias arcanas." },
  { categoria: "Equipamento & Magia", regra: "Carga & Sobrecarga (T20 p. 141)", resumo: "Espaços = 10 + 2×Força (mín 10). Acima do limite até o dobro = Sobrecarregado (–5 PDA, –3m deslocamento). Acima do dobro não consegue carregar." },
  { categoria: "Equipamento & Magia", regra: "Superiores, Encantos & Maldições (T20 p. 164 / HA p. 271)", resumo: "Até 4 Melhorias (+T$ 300/3k/9k/18k) e 3 Encantos (+T$ 18k/36k/72k). Maldições (até 3) só saem do usuário com Purificação +3 PM e do item com Desejo/Intervenção." },
  { categoria: "Exploração & Perigos", regra: "Perigos Ambientais (T20 p. 318)", resumo: "Queda (1d6/1,5m, máx 20d6), Fogo (1d6/rodada), Afogamento (prende ar Con rodadas), Fome/Sede (Fortitude CD 15+1/dia), Clima extremo." },
  { categoria: "Exploração & Perigos", regra: "Perigos Complexos (Ameaças p. 396)", resumo: "Usam ficha tipo 'hazard' com Iniciativa própria, ações por rodada e testes de perícia acumulativos para desarmar/escapar." },
  { categoria: "Bases & Domínios", regra: "Bases & Residentes (Heróis p. 246)", resumo: "Portes: Acampamento (1), Casebre (3), Estalagem (6), Mansão (10), Castelo (15 cômodos). Máx 1 Mobília/Cômodo. Efeitos transferidos aos Residentes." },
  { categoria: "Bases & Domínios", regra: "Domínios (Heróis p. 314 — Regra Opcional)", resumo: "Máx 3×Nível Construções (1 LO = T$ 1.000). Popularidade modifica Ações de Domínio (+5 a –5). Fortificações somam bônus em Guerra." },
  { categoria: "Mestre & Tesouros", regra: "Encontros, ND & Tesouros (T20 p. 280 / p. 328)", resumo: "ND = nível do grupo (Desafio padrão). 2 criaturas iguais = ND +2; 4 = ND +4. Tesouros seguem Tabelas 8-1 a 8-15 (Nenhum, Metade, Padrão, Dobro)." },
];

export async function carregarCatalogoTiposCriaturas() {
  if (_cacheTipos) return _cacheTipos;
  const resp = await fetch(`modules/${MODULE_ID}/parasita_aleatorio/data/tipos_criaturas_t20.json`);
  if (!resp.ok) throw new Error(`Falha ao carregar tipos_criaturas_t20.json (${resp.status})`);
  _cacheTipos = await resp.json();
  return _cacheTipos;
}

export async function carregarCatalogoCampanha() {
  if (_cacheCampanha) return _cacheCampanha;
  const resp = await fetch(`modules/${MODULE_ID}/parasita_aleatorio/data/regras_campanha_t20.json`);
  if (!resp.ok) throw new Error(`Falha ao carregar regras_campanha_t20.json (${resp.status})`);
  _cacheCampanha = await resp.json();
  return _cacheCampanha;
}

export async function carregarCatalogoPeregrinos() {
  if (_cachePeregrinos) return _cachePeregrinos;
  try {
    const resp = await fetch(`modules/${MODULE_ID}/parasita_aleatorio/data/peregrinos_db234.json`);
    if (!resp.ok) return { deuses: [], sitios: [], resumo_regras: {}, mapa_img: "" };
    _cachePeregrinos = await resp.json();
    return _cachePeregrinos;
  } catch {
    return { deuses: [], sitios: [], resumo_regras: {}, mapa_img: "" };
  }
}

export function converterNdNumerico(nd) {
  const s = String(nd || "1").trim().toUpperCase();
  if (s === "1/4") return 0.25;
  if (s === "1/2") return 0.5;
  if (s === "S") return 21;
  if (s === "S+") return 22;
  const n = Number(s);
  return Number.isFinite(n) ? n : 1;
}

export function calcularParametrosAmeaca(papel = "solo", nd = "1", catalogoTipos = null) {
  const mapa = catalogoTipos?.parametros_nd || {};
  const lista = mapa[String(papel || "solo").toLowerCase()] || mapa.solo || [];
  const ndStr = String(nd || "1").trim().toUpperCase();
  const linha = lista.find((l) => String(l.nd).toUpperCase() === ndStr) || lista[2] || {
    patamar: "Iniciante",
    nd: "1",
    ataque: 9,
    dano: 15,
    defesa: 16,
    resForte: 11,
    resMedia: 5,
    resFraca: 0,
    pv: 35,
    cd: 14,
  };
  const ndNum = converterNdNumerico(linha.nd);
  const pmSugerido = Math.max(3, Math.round(ndNum * 3));
  return { ...linha, papel: String(papel || "solo").toLowerCase(), pmSugerido };
}

export function coletarHabilidadesTipoSubtipo(tipo = "monstro", subtipo = "", catalogoTipos = null) {
  const defs = catalogoTipos?.tipos_e_subtipos || {};
  const chaves = [];
  const tKey = String(tipo || "").trim().toLowerCase();
  const sKey = String(subtipo || "").trim().toLowerCase();
  if (tKey && defs[tKey]) chaves.push(tKey);
  if (sKey && defs[sKey] && !chaves.includes(sKey)) chaves.push(sKey);

  const habilidades = [];
  const imunidadesCondicao = new Set();
  const sentidos = new Set();
  const nomesVistos = new Set();

  for (const ch of chaves) {
    const info = defs[ch];
    for (const s of info.sentidos || []) sentidos.add(s);
    for (const ic of info.imunidades_condicao || []) imunidadesCondicao.add(ic);
    for (const hab of info.habilidades || []) {
      if (!hab?.nome || nomesVistos.has(hab.nome)) continue;
      nomesVistos.add(hab.nome);
      habilidades.push({
        name: hab.nome,
        type: "poder",
        img: "icons/svg/aura.svg",
        system: {
          description: { value: hab.descricao || "", chat: "", unidentified: "" },
          tipo: "ability",
          subtipo: info.label || ch,
          ativacao: { execucao: hab.execucao || "passivo", custo: 0 },
        },
        effects: [],
      });
    }
  }

  return {
    habilidades,
    imunidadesCondicao: Array.from(imunidadesCondicao),
    sentidos: Array.from(sentidos),
  };
}

export function montarDadosAtorAmeaca({
  nome = "Nova Ameaça",
  papel = "solo",
  nd = "1",
  tipo = "monstro",
  subtipo = "",
  tamanho = "med",
  usarPM = false,
  resForte = "fort",
  resMedia = "refl",
  catalogoTipos = null,
} = {}) {
  const params = calcularParametrosAmeaca(papel, nd, catalogoTipos);
  const tracosAuto = coletarHabilidadesTipoSubtipo(tipo, subtipo, catalogoTipos);

  const mapaRes = { fort: params.resFraca, refl: params.resFraca, vont: params.resFraca };
  if (mapaRes[resForte] !== undefined) mapaRes[resForte] = params.resForte;
  if (mapaRes[resMedia] !== undefined && resMedia !== resForte) mapaRes[resMedia] = params.resMedia;

  const ataqueItem = {
    name: `Ataque Principal (+${params.ataque}, média ${params.dano})`,
    type: "arma",
    img: "icons/svg/sword.svg",
    system: {
      description: {
        value: `<p>Ataque padrão de ameaça <strong>${params.papel.toUpperCase()} ND ${params.nd}</strong> (Ameaças de Arton, pp. 382–384). Valor de ataque <strong>+${params.ataque}</strong>, dano médio <strong>${params.dano}</strong>, CD de habilidades <strong>${params.cd}</strong>.</p>`,
      },
      ataqueBonus: String(params.ataque),
      dano: `1d8+${Math.max(1, params.dano - 4)}`,
      criticoM: 20,
      criticoX: 2,
      equipado: true,
    },
  };

  const mapaTipoT20 = {
    humanoide: "hum",
    monstro: "mon",
    animal: "ani",
    construto: "con",
    espirito: "esp",
    "morto-vivo": "mor",
  };
  const tipoCodigo = mapaTipoT20[String(tipo || "monstro").toLowerCase()] || "mon";

  return {
    name: String(nome || "Nova Ameaça").trim(),
    type: "npc",
    img: "icons/svg/skull.svg",
    system: {
      attributes: {
        pv: { value: params.pv, max: params.pv, min: 0, temp: 0 },
        pm: { value: usarPM ? params.pmSugerido : 0, max: usarPM ? params.pmSugerido : 0, min: 0, temp: 0 },
        defesa: { base: params.defesa, value: params.defesa },
        nd: String(params.nd),
        cd: params.cd,
        sentidos: { value: tracosAuto.sentidos },
      },
      detalhes: {
        tipo: tipoCodigo,
        raca: subtipo || "",
        role: params.papel,
      },
      pericias: {
        fort: { bonus: mapaRes.fort, treinado: resForte === "fort" },
        refl: { bonus: mapaRes.refl, treinado: resForte === "refl" },
        vont: { bonus: mapaRes.vont, treinado: resForte === "vont" },
      },
      tracos: {
        tamanho: tamanho || "med",
        ic: { value: tracosAuto.imunidadesCondicao },
      },
    },
    prototypeToken: {
      actorLink: false,
      disposition: -1,
    },
    items: [ataqueItem, ...tracosAuto.habilidades],
    flags: {
      [MODULE_ID]: {
        criadoPorParasita: true,
        papelAmeaca: params.papel,
        cdPadrao: params.cd,
      },
    },
  };
}

export function calcularExtracaoRecurso(nd = "1", recursoNome = "", catalogoTipos = null) {
  const ndNum = Math.floor(converterNdNumerico(nd));
  const cd = 15 + Math.max(0, ndNum);
  const exemplos = catalogoTipos?.recursos_naturais?.exemplos || [];
  const recurso = exemplos.find((r) => r.nome === recursoNome) || exemplos[0] || {
    nome: "Recurso Natural de Monstro",
    pericia: "Sobrevivência ou Ofício",
    uso: "Matéria-prima para fabricação.",
    precoBase: 100,
  };
  const precoEstimado = Math.max(recurso.precoBase, recurso.precoBase * Math.max(1, ndNum));
  return {
    ...recurso,
    nd: String(nd),
    cd,
    tempo: "1 hora",
    precoEstimado,
  };
}

export function calcularPratoCulinaria(pratoNome = "", ingredientesNomes = [], catalogoCampanha = null) {
  const cul = catalogoCampanha?.culinaria_avancada || { pratos: [], ingredientes: [] };
  const prato = cul.pratos.find((p) => p.nome === pratoNome) || cul.pratos[0] || {
    nome: "Prato Especial",
    cd: 15,
    preco: 15,
    efeito: "+5 PV temporários.",
  };
  const selecionados = (cul.ingredientes || []).filter((i) => ingredientesNomes.includes(i.nome));
  const cdTotal = prato.cd + selecionados.reduce((acc, i) => acc + Number(i.modCd || 0), 0);
  const precoTotal = prato.preco + selecionados.reduce((acc, i) => acc + Number(i.preco || 0), 0);
  const efeitos = [prato.efeito, ...selecionados.map((i) => `${i.nome}: ${i.bonus}`)];
  return {
    nome: selecionados.length ? `${prato.nome} (${selecionados.map((i) => i.nome).join(", ")})` : prato.nome,
    cdTotal,
    precoTotal,
    efeitos,
    descricaoHtml: `<p><strong>Culinária Avançada</strong> (Ofício Cozinheiro CD ${cdTotal}).</p><ul>${efeitos.map((e) => `<li>${e}</li>`).join("")}</ul>`,
  };
}

export function gerarItemInteligente(catalogoCampanha = null, rng = Math.random) {
  const ii = catalogoCampanha?.itens_inteligentes || {};
  const pick = (arr) => (arr?.length ? arr[Math.floor(rng() * arr.length)] : "—");
  const intel = 1 + Math.floor(rng() * 4);
  const sab = 1 + Math.floor(rng() * 4);
  const car = 1 + Math.floor(rng() * 4);
  const ego = 10 + intel + sab + car;
  return {
    personalidade: pick(ii.personalidades),
    comunicacao: pick(ii.comunicacao),
    proposito: pick(ii.propositos),
    int: intel,
    sab,
    car,
    ego,
  };
}

export function rolarMaldicao(categoria = "armas", catalogoCampanha = null, rng = Math.random) {
  const lista = catalogoCampanha?.maldicoes?.[categoria] || catalogoCampanha?.maldicoes?.armas || [];
  if (!lista.length) return { nome: "Maldição Desconhecida", efeito: "Consulte Heróis de Arton, p. 272." };
  return lista[Math.floor(rng() * lista.length)];
}

export function rolarTracosPersonagem(catalogoCampanha = null, rng = Math.random) {
  const tp = catalogoCampanha?.tabelas_personagem || {};
  const pick = (arr) => (arr?.length ? arr[Math.floor(rng() * arr.length)] : "—");
  return {
    objetivo: pick(tp.objetivos_heroicos),
    papel: pick(tp.papeis_grupo),
    traco: pick(tp.tracos),
    origemNarrativa: pick(tp.origens_narrativas),
  };
}

export class ParasitaCampanhaApp extends _BaseApp {
  static DEFAULT_OPTIONS = {
    id: "parasita-campanha-tools",
    classes: ["parasita-aleatorio", "parasita-campanha-tools"],
    tag: "section",
    window: {
      title: "ParasitaAleatório — Regras & Ferramentas T20",
      icon: "fas fa-book-open",
      resizable: true,
    },
    position: { width: 820, height: 680 },
    actions: {
      trocarAba: ParasitaCampanhaApp.onTrocarAba,
      criarAmeaca: ParasitaCampanhaApp.onCriarAmeaca,
      avancarTurnoMasmorra: ParasitaCampanhaApp.onAvancarTurnoMasmorra,
      resetarMasmorra: ParasitaCampanhaApp.onResetarMasmorra,
      rolarEncontroErrante: ParasitaCampanhaApp.onRolarEncontroErrante,
      rolarEventoDominio: ParasitaCampanhaApp.onRolarEventoDominio,
      criarPratoCulinaria: ParasitaCampanhaApp.onCriarPratoCulinaria,
      criarRecursoNatural: ParasitaCampanhaApp.onCriarRecursoNatural,
      gerarItemInteligente: ParasitaCampanhaApp.onGerarItemInteligente,
      rolarMaldicao: ParasitaCampanhaApp.onRolarMaldicao,
      enviarEscudoChat: ParasitaCampanhaApp.onEnviarEscudoChat,
      rolarTracos: ParasitaCampanhaApp.onRolarTracos,
      enviarTracosChat: ParasitaCampanhaApp.onEnviarTracosChat,
      corrigirEfeitosPacks: ParasitaCampanhaApp.onCorrigirEfeitosPacks,
      limparDuplicatasQA: ParasitaCampanhaApp.onLimparDuplicatasQA,
      autoConfigurarPastaQA: ParasitaCampanhaApp.onAutoConfigurarPastaQA,
      devolverQAAosCompendios: ParasitaCampanhaApp.onDevolverQAAosCompendios,
      sincronizarDistincoesAtor: ParasitaCampanhaApp.onSincronizarDistincoesAtor,
      verificarErratasT20: ParasitaCampanhaApp.onVerificarErratasT20,
      verificarUpgradesT20: ParasitaCampanhaApp.onVerificarUpgradesT20,
      estendidoRegistrar: ParasitaCampanhaApp.onEstendidoRegistrar,
      estendidoAjuda: ParasitaCampanhaApp.onEstendidoAjuda,
      estendidoResetar: ParasitaCampanhaApp.onEstendidoResetar,
      testarDoencaVeneno: ParasitaCampanhaApp.onTestarDoencaVeneno,
      aplicarTemplateAmeaca: ParasitaCampanhaApp.onAplicarTemplateAmeaca,
      ativarChefeFinal: ParasitaCampanhaApp.onAtivarChefeFinal,
      rolarCriticoOp: ParasitaCampanhaApp.onRolarCriticoOp,
      rolarFalhaOp: ParasitaCampanhaApp.onRolarFalhaOp,
      abrirMutagenista: ParasitaCampanhaApp.onAbrirMutagenista,
      abrirRitualLich: ParasitaCampanhaApp.onAbrirRitualLich,
      abrirMapaPeregrinacoes: ParasitaCampanhaApp.onAbrirMapaPeregrinacoes,
      enviarSitioChat: ParasitaCampanhaApp.onEnviarSitioChat,
      aplicarDadivaSitio: ParasitaCampanhaApp.onAplicarDadivaSitio,
      rolarDesafioDivino: ParasitaCampanhaApp.onRolarDesafioDivino,
      salvarStatusDivinoAtor: ParasitaCampanhaApp.onSalvarStatusDivinoAtor,
    },
  };

  static PARTS = {
    body: {
      template: `modules/${MODULE_ID}/parasita_aleatorio/templates/campaign-tools.hbs`,
    },
  };

  constructor(options = {}) {
    super(options);
    this.estado = {
      aba: options.aba || "ameaca",
      // Ameaça
      ameacaNome: "Nova Ameaça T20",
      ameacaPapel: "solo",
      ameacaNd: "5",
      ameacaTipo: "monstro",
      ameacaSubtipo: "",
      ameacaTamanho: "med",
      ameacaUsarPM: false,
      ameacaResForte: "fort",
      ameacaResMedia: "refl",
      // Masmorra & Domínios
      turnosMasmorra: 0,
      tochasRestantes: 6,
      // Regras Core T20 (Lacunas 1–8, 10–11)
      estendido: criarEstadoTesteEstendido("complexo", 15),
      estendidoRolagem: 15,
      fabPreco: 100,
      fabCategoria: "comum",
      fabMelhorias: 0,
      fabAcelerar: false,
      doencaSel: "peconha_comum",
      doencaRolagem: 15,
      ultimoResultadoDoenca: "",
      viagemDesloc: 9,
      viagemRitmo: "normal",
      viagemTerreno: "estrada",
      viagemDias: 1,
      viagemViajantes: 4,
      templateSel: "ameacador",
      chefeAcoesExtras: 2,
      ultimoCriticoTexto: "",
      divindadeOrSel: "khalmyr",
      ultimoEncontroErrante: "",
      ultimoEventoDominio: "",
      // Crafting
      pratoSelecionado: "Ensopado Reforçado",
      ingredientesSelecionados: [],
      ingredientesMonstruososSelecionados: [],
      recursoNd: "5",
      recursoSelecionado: "Couro / Carapaça de Monstro",
      ultimoItemInteligente: null,
      ultimaMaldicao: null,
      categoriaMaldicao: "armas",
      // Referência
      filtroRef: "",
      peregrinoDeus: "Todos",
      statusDivinoSel: 1,
      ultimoDesafioDivino: null,
      ultimoTraco: null,
      removerQaAposDevolver: true,
    };
  }

  async _prepareContext() {
    const [catTipos, catCamp, catPereg] = await Promise.all([
      carregarCatalogoTiposCriaturas(),
      carregarCatalogoCampanha(),
      carregarCatalogoPeregrinos(),
    ]);

    const paramsAmeaca = calcularParametrosAmeaca(this.estado.ameacaPapel, this.estado.ameacaNd, catTipos);
    const habsAuto = coletarHabilidadesTipoSubtipo(this.estado.ameacaTipo, this.estado.ameacaSubtipo, catTipos);
    const extracao = calcularExtracaoRecurso(this.estado.recursoNd, this.estado.recursoSelecionado, catTipos);
    const pratoCalc = calcularPratoCulinaria(this.estado.pratoSelecionado, this.estado.ingredientesSelecionados, catCamp);

    const termo = String(this.estado.filtroRef || "").trim().toLowerCase();
    const deusesFiltrados = (catCamp.deuses_menores || []).filter(
      (d) => !termo || d.nome.toLowerCase().includes(termo) || d.epiteto.toLowerCase().includes(termo) || d.natureza.toLowerCase().includes(termo)
    );
    const distincoesFiltradas = (catCamp.distincoes || []).filter(
      (d) => !termo || d.nome.toLowerCase().includes(termo) || d.admissao.toLowerCase().includes(termo) || d.fonte.toLowerCase().includes(termo)
    );

    const atorAlvo =
      globalThis.canvas?.tokens?.controlled?.[0]?.actor ||
      globalThis.game?.user?.character ||
      null;
    const nomesDistincoesOficiais = (catCamp.distincoes || []).map((d) => d.nome);
    const contagemDistincoesAtor = atorAlvo
      ? Object.values(contarPoderesDistincaoNoAtor(atorAlvo, nomesDistincoesOficiais))
      : [];

    const ndsDisponiveis = (catTipos.parametros_nd?.solo || []).map((l) => ({
      nd: l.nd,
      label: `ND ${l.nd} (${l.patamar})`,
      selectedAmeaca: String(l.nd) === String(this.estado.ameacaNd),
      selectedRecurso: String(l.nd) === String(this.estado.recursoNd),
    }));

    const tiposLista = Object.entries(catTipos.tipos_e_subtipos || {})
      .filter(([, v]) => v.categoria === "tipo")
      .map(([k, v]) => ({ key: k, label: v.label, selected: k === this.estado.ameacaTipo }));

    const subtiposLista = [
      { key: "", label: "Nenhum (padrão)", selected: !this.estado.ameacaSubtipo },
      ...Object.entries(catTipos.tipos_e_subtipos || {})
        .filter(([, v]) => v.categoria === "subtipo")
        .map(([k, v]) => ({ key: k, label: v.label, selected: k === this.estado.ameacaSubtipo })),
    ];

    const regrasOp = lerRegrasOpcionais();
    return {
      ehGM: Boolean(game.user?.isGM),
      estado: this.estado,
      regrasOp,
      regraMasmorrasAtiva: Boolean(regrasOp.exploracaoMasmorras),
      regraDominiosAtiva: Boolean(regrasOp.dominios),
      regraCulinariaAtiva: Boolean(regrasOp.culinariaAvancada),
      regraObjetivosAtiva: Boolean(regrasOp.objetivosHeroicos),
      regraPapeisAtiva: Boolean(regrasOp.papeisNoGrupo),
      abaAmeaca: this.estado.aba === "ameaca",
      abaCampanha: this.estado.aba === "campanha",
      abaCrafting: this.estado.aba === "crafting",
      abaEscudo: this.estado.aba === "escudo",
      abaReferencia: this.estado.aba === "referencia",
      abaCore: this.estado.aba === "core",
      regraCriticosAtiva: Boolean(regrasOp.efeitosCriticos || regrasOp.falhasCriticas),
      fabCalc: calcularFabricacaoT20({
        precoItem: this.estado.fabPreco,
        categoria: this.estado.fabCategoria,
        qtdMelhorias: this.estado.fabMelhorias,
        acelerar: this.estado.fabAcelerar,
      }),
      viagemCalc: calcularViagemT20({
        deslocamentoM: this.estado.viagemDesloc,
        ritmo: this.estado.viagemRitmo,
        terreno: this.estado.viagemTerreno,
        dias: this.estado.viagemDias,
        viajantes: this.estado.viagemViajantes,
      }),
      doencasLista: CATALOGO_DOENCAS_VENENOS.map((d) => ({ ...d, selected: d.id === this.estado.doencaSel })),
      manobrasLista: MANOBRAS_COMBATE_T20,
      taticosLista: MODIFICADORES_TATICOS_T20,
      veiculosLista: VEICULOS_T20,
      templatesLista: TEMPLATES_CRIATURA_T20.map((t) => ({ ...t, selected: t.id === this.estado.templateSel })),
      divindadesOrLista: Object.entries(OBRIGACOES_DIVINDADES_T20).map(([k, txt]) => ({
        id: k,
        nome: k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        obrigacao: txt,
        selected: k === this.estado.divindadeOrSel,
      })),
      obrigacaoAtorAlvo: atorAlvo?.system?.detalhes?.divindade
        ? obterObrigacaoDivindade(atorAlvo.system.detalhes.divindade)
        : null,
      ndsDisponiveis,
      tiposLista,
      subtiposLista,
      paramsAmeaca,
      habsAutoNomes: habsAuto.habilidades.map((h) => h.name),
      imunidadesAuto: habsAuto.imunidadesCondicao,
      sentidosAuto: habsAuto.sentidos,
      masmorra: catCamp.exploracao_masmorras,
      tempoMinutos: this.estado.turnosMasmorra * (catCamp.exploracao_masmorras?.duracao_turno_min || 10),
      acoesEntreAventuras: catCamp.tempo_entre_aventuras || [],
      dominios: catCamp.dominios_e_bases || {},
      culinaria: {
        regra: catCamp.culinaria_avancada?.regra || "",
        pratos: (catCamp.culinaria_avancada?.pratos || []).map((p) => ({
          ...p,
          selected: p.nome === this.estado.pratoSelecionado,
        })),
        ingredientes: (catCamp.culinaria_avancada?.ingredientes || []).map((i) => ({
          ...i,
          checked: this.estado.ingredientesSelecionados.includes(i.nome),
        })),
        ingredientesMonstruosos: INGREDIENTES_MONSTRUOSOS_T20.map((im) => ({
          ...im,
          checked: this.estado.ingredientesMonstruososSelecionados.includes(im.id),
        })),
        calculado: pratoCalc,
      },
      recursos: {
        regra: catTipos.recursos_naturais?.regra || "",
        exemplos: (catTipos.recursos_naturais?.exemplos || []).map((r) => ({
          ...r,
          selected: r.nome === this.estado.recursoSelecionado,
        })),
        calculado: extracao,
      },
      escudo: catCamp.escudo_mestre || {},
      regrasEscudo: REGRAS_T20_ESCUDO.filter((r) => {
        const f = String(this.estado.filtroRegrasEscudo || "").trim().toLowerCase();
        if (!f) return true;
        return `${r.categoria} ${r.regra} ${r.resumo}`.toLowerCase().includes(f);
      }),
      totalRegrasEscudo: REGRAS_T20_ESCUDO.length,
      deusesFiltrados,
      distincoesFiltradas,
      totalDeuses: (catCamp.deuses_menores || []).length,
      totalDistincoes: (catCamp.distincoes || []).length,
      atorDistincoesNome: atorAlvo?.name || "",
      contagemDistincoesAtor,
      peregrinosResumo: catPereg.resumo_regras || {},
      peregrinosDeuses: (catPereg.deuses || []).map((d) => ({
        nome: d,
        selected: d === this.estado.peregrinoDeus,
      })),
      peregrinosTotal: (catPereg.sitios || []).length,
      peregrinosSitios: (catPereg.sitios || []).filter((s) => {
        if (this.estado.peregrinoDeus !== "Todos" && s.deus !== this.estado.peregrinoDeus) return false;
        const q = String(this.estado.filtroRef || "").trim().toLowerCase();
        if (!q) return true;
        return `${s.numero} ${s.deus} ${s.nome} ${s.tipo} ${s.descricao}`.toLowerCase().includes(q);
      }),
      statusDivinoCalc: calcularBeneficiosStatusDivino(
        this.estado.statusDivinoSel,
        atorAlvo?.system?.attributes?.nivel?.value ?? null
      ),
      tabelaDesafiosDivinos: TABELA_DESAFIOS_DIVINOS_T20.map((d) => ({
        ...d,
        efeito: d.efeito.replace("{cdSuplicas}", String(20 + Number(this.estado.statusDivinoSel || 1) * 2)),
      })),
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);

    const bind = (sel, key, parse = (v) => v, rerender = true) => {
      const el = this.element?.querySelector(sel);
      if (!el) return;
      el.addEventListener("change", () => {
        this.estado[key] = parse(el.type === "checkbox" ? el.checked : el.value);
        if (rerender) this.render();
      });
    };

    bind('[name="ameacaNome"]', "ameacaNome", (v) => v, false);
    bind('[name="ameacaPapel"]', "ameacaPapel");
    bind('[name="ameacaNd"]', "ameacaNd");
    bind('[name="ameacaTipo"]', "ameacaTipo");
    bind('[name="ameacaSubtipo"]', "ameacaSubtipo");
    bind('[name="ameacaTamanho"]', "ameacaTamanho", (v) => v, false);
    bind('[name="ameacaUsarPM"]', "ameacaUsarPM");
    bind('[name="ameacaResForte"]', "ameacaResForte", (v) => v, false);
    bind('[name="ameacaResMedia"]', "ameacaResMedia", (v) => v, false);
    bind('[name="pratoSelecionado"]', "pratoSelecionado");
    bind('[name="recursoNd"]', "recursoNd");
    bind('[name="recursoSelecionado"]', "recursoSelecionado");
    bind('[name="categoriaMaldicao"]', "categoriaMaldicao", (v) => v, false);
    bind('[name="removerQaAposDevolver"]', "removerQaAposDevolver", (v) => Boolean(v), false);
    bind('[name="estendidoRolagem"]', "estendidoRolagem", (v) => Number(v || 0), false);
    bind('[name="fabPreco"]', "fabPreco", (v) => Number(v || 0));
    bind('[name="fabCategoria"]', "fabCategoria");
    bind('[name="fabMelhorias"]', "fabMelhorias", (v) => Number(v || 0));
    bind('[name="fabAcelerar"]', "fabAcelerar", (v) => Boolean(v));
    bind('[name="doencaSel"]', "doencaSel", (v) => v, false);
    bind('[name="doencaRolagem"]', "doencaRolagem", (v) => Number(v || 0), false);
    bind('[name="viagemDesloc"]', "viagemDesloc", (v) => Number(v || 9));
    bind('[name="viagemRitmo"]', "viagemRitmo");
    bind('[name="viagemTerreno"]', "viagemTerreno");
    bind('[name="viagemDias"]', "viagemDias", (v) => Number(v || 1));
    bind('[name="viagemViajantes"]', "viagemViajantes", (v) => Number(v || 4));
    bind('[name="templateSel"]', "templateSel", (v) => v, false);
    bind('[name="chefeAcoesExtras"]', "chefeAcoesExtras", (v) => Number(v || 2), false);
    bind('[name="divindadeOrSel"]', "divindadeOrSel");
    bind('[name="peregrinoDeus"]', "peregrinoDeus");
    bind('[name="statusDivinoSel"]', "statusDivinoSel", (v) => Number(v || 1));

    const estComp = this.element?.querySelector('[name="estendidoComplexidade"]');
    const estCd = this.element?.querySelector('[name="estendidoCd"]');
    if (estComp) {
      estComp.addEventListener("change", () => {
        this.estado.estendido = criarEstadoTesteEstendido(estComp.value, this.estado.estendido.cd);
        this.render();
      });
    }
    if (estCd) {
      estCd.addEventListener("change", () => {
        this.estado.estendido = { ...this.estado.estendido, cd: Number(estCd.value || 15) };
        this.render();
      });
    }

    this.element?.querySelectorAll('input[name="ingredienteCulinaria"]').forEach((chk) => {
      chk.addEventListener("change", () => {
        const set = new Set(this.estado.ingredientesSelecionados);
        if (chk.checked) set.add(chk.value);
        else set.delete(chk.value);
        this.estado.ingredientesSelecionados = Array.from(set);
        this.render();
      });
    });

    this.element?.querySelectorAll('input[name="ingredienteMonstruoso"]').forEach((chk) => {
      chk.addEventListener("change", () => {
        const set = new Set(this.estado.ingredientesMonstruososSelecionados);
        if (chk.checked) set.add(chk.value);
        else set.delete(chk.value);
        this.estado.ingredientesMonstruososSelecionados = Array.from(set);
        this.render();
      });
    });

    const filtroEscudoEl = this.element?.querySelector('[name="filtroRegrasEscudo"]');
    if (filtroEscudoEl) {
      filtroEscudoEl.addEventListener("input", () => {
        this.estado.filtroRegrasEscudo = filtroEscudoEl.value;
        this.render();
      });
    }

    const filtroEl = this.element?.querySelector('[name="filtroRef"]');
    if (filtroEl) {
      filtroEl.addEventListener("input", () => {
        this.estado.filtroRef = filtroEl.value;
        this.render();
      });
    }
  }

  static onTrocarAba(event, target) {
    this.estado.aba = target.dataset.aba || "ameaca";
    this.render();
  }

  static async onCriarAmeaca() {
    const catTipos = await carregarCatalogoTiposCriaturas();
    const dados = montarDadosAtorAmeaca({
      nome: this.estado.ameacaNome,
      papel: this.estado.ameacaPapel,
      nd: this.estado.ameacaNd,
      tipo: this.estado.ameacaTipo,
      subtipo: this.estado.ameacaSubtipo,
      tamanho: this.estado.ameacaTamanho,
      usarPM: this.estado.ameacaUsarPM,
      resForte: this.estado.ameacaResForte,
      resMedia: this.estado.ameacaResMedia,
      catalogoTipos: catTipos,
    });
    const ator = await Actor.create(dados);
    ui.notifications?.info(`Ameaça "${ator?.name}" (ND ${this.estado.ameacaNd}) criada com ${dados.items.length - 1} habilidade(s) de tipo/subtipo!`);
    ator?.sheet?.render(true);
  }

  static async onAvancarTurnoMasmorra() {
    this.estado.turnosMasmorra += 1;
    this.estado.tochasRestantes = Math.max(0, this.estado.tochasRestantes - 1);
    if (this.estado.tochasRestantes === 0) {
      ui.notifications?.warn("A tocha atual se apagou! Acenda uma nova fonte de luz.");
    }
    this.render();
  }

  static onResetarMasmorra() {
    this.estado.turnosMasmorra = 0;
    this.estado.tochasRestantes = 6;
    this.estado.ultimoEncontroErrante = "";
    this.render();
  }

  static async onRolarEncontroErrante() {
    const roll = await new Roll("1d6").evaluate();
    const total = roll.total;
    this.estado.ultimoEncontroErrante = total === 1
      ? `Resultado ${total} (1d6): ENCONTRO ERRANTE!`
      : `Resultado ${total} (1d6): Nenhum encontro neste turno.`;
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><h4>Exploração de Masmorra — Encontro Errante</h4><p>${this.estado.ultimoEncontroErrante}</p></div>`,
    });
    this.render();
  }

  static async onRolarEventoDominio() {
    const cat = await carregarCatalogoCampanha();
    const eventos = cat.dominios_e_bases?.eventos_dominio || [];
    const ev = eventos[Math.floor(Math.random() * eventos.length)] || "Sem eventos.";
    this.estado.ultimoEventoDominio = ev;
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><h4>Turno de Domínio — Evento Aleatório</h4><p>${ev}</p></div>`,
    });
    this.render();
  }

  static async onCriarPratoCulinaria() {
    const cat = await carregarCatalogoCampanha();
    const prato = calcularPratoCulinaria(this.estado.pratoSelecionado, this.estado.ingredientesSelecionados, cat);
    const efeitosMonst = construirEfeitosIngredientesMonstruosos(this.estado.ingredientesMonstruososSelecionados);
    let descFinal = prato.descricaoHtml;
    let nomeFinal = prato.nome;
    if (efeitosMonst.length) {
      const nomesMonst = efeitosMonst.map((e) => e.name.replace(/^Ingrediente:\s*/, ""));
      nomeFinal = `${prato.nome} [${nomesMonst.join(", ")}]`;
      const lis = efeitosMonst
        .map((e) => `<li><strong>${escapeHtml(e.name)}:</strong> ${e.description.replace(/<\/?p>/g, "")}</li>`)
        .join("");
      descFinal += `<p><strong>Ingredientes Monstruosos (Mestre Cozinheiro):</strong></p><ul>${lis}</ul>`;
    }
    const payload = {
      name: nomeFinal,
      type: "consumivel",
      img: "icons/consumables/food/bowl-stew-brown.webp",
      system: {
        description: { value: descFinal },
        preco: prato.precoTotal,
        espacos: 0.5,
        tipo: "food",
      },
      effects: efeitosMonst,
    };
    const tokenAtor = canvas?.tokens?.controlled?.[0]?.actor;
    if (tokenAtor) {
      await tokenAtor.createEmbeddedDocuments("Item", [payload]);
      ui.notifications?.info(
        `Prato "${nomeFinal}" adicionado à ficha de ${tokenAtor.name}${efeitosMonst.length ? ` com ${efeitosMonst.length} efeito(s) de Ingrediente Monstruoso` : ""}!`
      );
    } else {
      const it = await Item.create(payload);
      ui.notifications?.info(`Prato "${it?.name}" criado nos Itens do Mundo!`);
    }
  }

  static async onCriarRecursoNatural() {
    const catTipos = await carregarCatalogoTiposCriaturas();
    const rec = calcularExtracaoRecurso(this.estado.recursoNd, this.estado.recursoSelecionado, catTipos);
    const payload = {
      name: `${rec.nome} (ND ${rec.nd})`,
      type: "tesouro",
      img: "icons/commodities/biological/claw-brown-white.webp",
      system: {
        description: { value: `<p><strong>Recurso Natural</strong> (CD ${rec.cd}, ${rec.pericia}, ${rec.tempo}). ${rec.uso}</p>` },
        preco: rec.precoEstimado,
        espacos: 0.5,
      },
    };
    const tokenAtor = canvas?.tokens?.controlled?.[0]?.actor;
    if (tokenAtor) {
      await tokenAtor.createEmbeddedDocuments("Item", [payload]);
      ui.notifications?.info(`Recurso "${payload.name}" adicionado à ficha de ${tokenAtor.name}!`);
    } else {
      const it = await Item.create(payload);
      ui.notifications?.info(`Recurso "${it?.name}" criado nos Itens do Mundo!`);
    }
  }

  static async onGerarItemInteligente() {
    const cat = await carregarCatalogoCampanha();
    const res = gerarItemInteligente(cat);
    this.estado.ultimoItemInteligente = res;
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><h4>Item Inteligente Gerado</h4><p><strong>Personalidade:</strong> ${res.personalidade}</p><p><strong>Comunicação:</strong> ${res.comunicacao}</p><p><strong>Propósito:</strong> ${res.proposito}</p><p><strong>Atributos:</strong> Int +${res.int} · Sab +${res.sab} · Car +${res.car} · <strong>Ego ${res.ego}</strong></p></div>`,
    });
    this.render();
  }

  static async onRolarMaldicao() {
    const cat = await carregarCatalogoCampanha();
    const m = rolarMaldicao(this.estado.categoriaMaldicao, cat);
    this.estado.ultimaMaldicao = m;
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><h4>Maldição de Item Mágico (${this.estado.categoriaMaldicao})</h4><p><strong>${m.nome}:</strong> ${m.efeito}</p></div>`,
    });
    this.render();
  }

  static async onEnviarEscudoChat(event, target) {
    const titulo = escapeHtml(target.dataset.titulo || "Escudo do Mestre");
    const texto = escapeHtml(target.dataset.texto || "");
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><h4>${titulo}</h4><p>${texto}</p></div>`,
    });
    ui.notifications?.info(`Regra "${target.dataset.titulo || "Escudo do Mestre"}" enviada ao chat.`);
  }

  static async onRolarTracos() {
    const cat = await carregarCatalogoCampanha();
    this.estado.ultimoTraco = rolarTracosPersonagem(cat);
    this.render();
  }

  static async onEnviarTracosChat() {
    const t = this.estado.ultimoTraco;
    if (!t) return;
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><h4>Perfil Narrativo de Personagem (Heróis de Arton)</h4><p><strong>Objetivo Heroico:</strong> ${t.objetivo}</p><p><strong>Papel no Grupo:</strong> ${t.papel}</p><p><strong>Traço:</strong> ${t.traco}</p><p><strong>Origem Narrativa:</strong> ${t.origemNarrativa}</p></div>`,
    });
  }

  static async onCorrigirEfeitosPacks() {
    await importarECorrigirEfeitosPacks({ pastaDestino: "QA — Efeitos Corrigidos" });
  }

  static async onLimparDuplicatasQA() {
    await limparDuplicatasPastaQA({ pastaDestino: "QA — Efeitos Corrigidos" });
  }

  static async onAutoConfigurarPastaQA() {
    await autoConfigurarPastaQA({ pastaDestino: "QA — Efeitos Corrigidos" });
  }

  static async onDevolverQAAosCompendios() {
    await reaplicarPastaQANosCompendios({
      pastaDestino: "QA — Efeitos Corrigidos",
      removerDaRaiz: Boolean(this.estado.removerQaAposDevolver),
    });
  }

  static async onVerificarErratasT20() {
    await importarErratasExtrasParaFilaQA("QA — Efeitos Corrigidos");
  }

  static async onVerificarUpgradesT20() {
    await importarUpgradesFaltantesParaFilaQA("QA — Efeitos Corrigidos");
  }

  static async onSincronizarDistincoesAtor() {
    const ator =
      globalThis.canvas?.tokens?.controlled?.[0]?.actor ||
      globalThis.game?.user?.character ||
      null;
    if (!ator) {
      ui.notifications?.warn("Selecione um token na cena ou vincule um personagem ao usuário para sincronizar Distinções.");
      return;
    }
    const res = await sincronizarEfeitosDistincaoDoAtor(ator);
    const qtdDist = Object.keys(res.contagem || {}).length;
    ui.notifications?.info(
      `Distinções de "${ator.name}" sincronizadas: ${qtdDist} distinção(ões) detectada(s), ${res.efeitosAtualizados} efeito(s) escalonado(s).`
    );
    this.render();
  }

  static async onEstendidoRegistrar() {
    this.estado.estendido = registrarTesteEstendido(this.estado.estendido, this.estado.estendidoRolagem);
    const e = this.estado.estendido;
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><strong>Teste Estendido (CD ${e.cd})</strong><br>Sucessos: <strong>${e.sucessos}/${e.metaSucessos}</strong> · Falhas: <strong>${e.falhas}/${e.maxFalhas}</strong> · Status: <strong>${e.status.toUpperCase()}</strong></div>`,
    });
    this.render();
  }

  static onEstendidoAjuda() {
    this.estado.estendido = { ...this.estado.estendido, bonusAjuda: Number(this.estado.estendido.bonusAjuda || 0) + 1 };
    this.render();
  }

  static onEstendidoResetar() {
    this.estado.estendido = criarEstadoTesteEstendido(this.estado.estendido.complexidade, this.estado.estendido.cd);
    this.render();
  }

  static async onTestarDoencaVeneno() {
    const res = resolverTesteDoencaVeneno(this.estado.doencaSel, this.estado.doencaRolagem);
    this.estado.ultimoResultadoDoenca = res.resumo;
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><strong>${escapeHtml(res.tipo)}: ${escapeHtml(res.nome)}</strong><br>${escapeHtml(res.resumo)}</div>`,
    });
    this.render();
  }

  static async onAplicarTemplateAmeaca() {
    const tok = canvas?.tokens?.controlled?.[0];
    const actor = tok?.actor;
    if (!actor || actor.type !== "npc") {
      ui.notifications?.warn("Selecione o token de uma Ameaça (NPC) na cena para aplicar o Template.");
      return;
    }
    const { tpl, patch } = calcularPatchTemplateAmeaca(actor, this.estado.templateSel);
    await actor.update(patch);
    ui.notifications?.info(`Template "${tpl.nome}" aplicado em "${actor.name}"!`);
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><strong>Template Aplicado: ${escapeHtml(tpl.nome)}</strong><br>${escapeHtml(tpl.resumo)}</div>`,
    });
  }

  static async onAtivarChefeFinal() {
    const tok = canvas?.tokens?.controlled?.[0];
    const actor = tok?.actor;
    if (!actor || actor.type !== "npc") {
      ui.notifications?.warn("Selecione o token de uma Ameaça (NPC) na cena para ativar o modo Chefe Final.");
      return;
    }
    const cfg = montarConfigChefeFinal(actor, this.estado.chefeAcoesExtras);
    await actor.setFlag(MODULE_ID, "chefeFinal", cfg);
    ui.notifications?.info(`Modo Chefe Final ativado em "${actor.name}" (${cfg.acoesExtrasPorRodada} ações extras/rodada, Fase 2 em ${cfg.gatilhoFase2Pv} PV).`);
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><strong>Chefe Final: ${escapeHtml(actor.name)}</strong><br>Ações extras/rodada: <strong>${cfg.acoesExtrasPorRodada}</strong> · Gatilho Fase 2: <strong>${cfg.gatilhoFase2Pv} PV</strong>.<br>${escapeHtml(cfg.efeitoFase2)}</div>`,
    });
  }

  static async onRolarCriticoOp() {
    const r = rolarEfeitoCritico();
    this.estado.ultimoCriticoTexto = `Efeito Crítico (#${r.rolagem}): ${r.efeito}`;
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><strong>Efeito Crítico (Combate Avançado)</strong><br>${escapeHtml(r.efeito)}</div>`,
    });
    this.render();
  }

  static async onRolarFalhaOp() {
    const r = rolarFalhaCritica();
    this.estado.ultimoCriticoTexto = `Falha Crítica (#${r.rolagem}): ${r.efeito}`;
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><strong>Falha Crítica (Combate Avançado)</strong><br>${escapeHtml(r.efeito)}</div>`,
    });
    this.render();
  }

  static async onAbrirMutagenista() {
    await abrirMenuMutagenista();
  }

  static async onAbrirRitualLich() {
    await abrirMenuRitualLich();
  }

  static async onAbrirMapaPeregrinacoes() {
    const cat = await carregarCatalogoPeregrinos();
    const src = cat.mapa_img || `modules/${MODULE_ID}/img/Extraidas%20dos%20Livros/Dragao%20Brasil%20234/mapa_peregrinacoes_db234.webp`;
    const Popout = globalThis.foundry?.applications?.apps?.ImagePopout || globalThis.ImagePopout;
    if (Popout) {
      new Popout({
        src,
        window: { title: "Mapa Numerado de Peregrinações — 60 Sítios Sagrados (DB 234)" },
      }).render(true);
    } else {
      window.open(src, "_blank");
    }
  }

  static async onEnviarSitioChat(_event, target) {
    const num = Number(target?.dataset?.numero || 0);
    const cat = await carregarCatalogoPeregrinos();
    const sitio = (cat.sitios || []).find((s) => s.numero === num);
    if (!sitio) return;
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><h4>🙏 #${sitio.numero} — ${escapeHtml(sitio.nome)} (${escapeHtml(sitio.deus)})</h4><p><em>${escapeHtml(sitio.tipo)} · DB #234</em></p><p>${escapeHtml(sitio.descricao)}</p></div>`,
    });
    ui.notifications?.info?.(`Sítio #${sitio.numero} (${sitio.nome}) enviado ao chat.`);
  }

  static async onAplicarDadivaSitio(_event, target) {
    const num = Number(target?.dataset?.numero || 0);
    const cat = await carregarCatalogoPeregrinos();
    const sitio = (cat.sitios || []).find((s) => s.numero === num);
    if (!sitio) return;
    const ator =
      globalThis.canvas?.tokens?.controlled?.[0]?.actor ||
      globalThis.game?.user?.character ||
      null;
    if (!ator) {
      ui.notifications?.warn?.("Selecione um token na cena ou vincule um personagem para aplicar a Dádiva Divina.");
      return;
    }
    await ator.createEmbeddedDocuments("ActiveEffect", [
      {
        name: `Dádiva (#${sitio.numero}): ${sitio.nome} (${sitio.deus})`,
        type: "base",
        img: "icons/svg/angel.svg",
        disabled: false,
        transfer: false,
        description: `<p><strong>${escapeHtml(sitio.nome)} (${escapeHtml(sitio.deus)}, DB #234):</strong> ${escapeHtml(sitio.dadiva || sitio.descricao)}</p>`,
        system: { changes: [] },
        flags: { [MODULE_ID]: { sitioPeregrinacao: sitio.numero, deus: sitio.deus } },
      },
    ]);
    ui.notifications?.info?.(`Dádiva de "${sitio.nome}" aplicada em ${ator.name}!`);
  }

  static async onRolarDesafioDivino() {
    const status = Math.max(1, Math.min(5, Number(this.estado.statusDivinoSel || 1)));
    const roll = await new Roll("1d10").evaluate();
    const res = resolverDesafioDivino(roll.total, status);
    this.estado.ultimoDesafioDivino = res;
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><h4>⚡ Desafio Divino — ${escapeHtml(res.nome)}</h4><p><strong>Rolagem:</strong> 1d10 (${res.d10}) + Status Divino (${res.statusDivino}) = <strong>${res.total}</strong> (faixa ${res.faixa})</p><p>${escapeHtml(res.efeito)}</p></div>`,
    });
    this.render();
  }

  static async onSalvarStatusDivinoAtor() {
    const ator =
      globalThis.canvas?.tokens?.controlled?.[0]?.actor ||
      globalThis.game?.user?.character ||
      null;
    if (!ator) {
      ui.notifications?.warn?.("Selecione um token na cena ou vincule seu personagem para salvar o Status Divino.");
      return;
    }
    const status = Math.max(1, Math.min(5, Number(this.estado.statusDivinoSel || 1)));
    await ator.setFlag(MODULE_ID, "statusDivino", status);
    ui.notifications?.info?.(`Status Divino ${status} salvo na ficha de ${ator.name} (máx. ${status * 2} Dádivas).`);
  }
}

export function abrirFerramentasCampanha(options = {}) {
  const existente = foundry.applications.instances.get("parasita-campanha-tools");
  if (existente) {
    if (options.aba) existente.estado.aba = options.aba;
    existente.render(true);
    return existente;
  }
  const app = new ParasitaCampanhaApp(options);
  app.render(true);
  return app;
}
