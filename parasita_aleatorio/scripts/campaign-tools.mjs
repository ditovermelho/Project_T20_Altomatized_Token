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
  reaplicarPastaQANosCompendios,
} from "./effect-repair.mjs";
import { importarErratasExtrasParaFilaQA } from "./errata-manager.mjs";
import {
  contarPoderesDistincaoNoAtor,
  sincronizarEfeitosDistincaoDoAtor,
} from "./distinction-tracker.mjs";
import { lerRegrasOpcionais } from "./regras-opcionais.mjs";

const _BaseApp =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.api?.ApplicationV2
    ? globalThis.foundry.applications.api.HandlebarsApplicationMixin(
        globalThis.foundry.applications.api.ApplicationV2
      )
    : class {};

let _cacheTipos = null;
let _cacheCampanha = null;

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
      autoConfigurarPastaQA: ParasitaCampanhaApp.onAutoConfigurarPastaQA,
      devolverQAAosCompendios: ParasitaCampanhaApp.onDevolverQAAosCompendios,
      sincronizarDistincoesAtor: ParasitaCampanhaApp.onSincronizarDistincoesAtor,
      verificarErratasT20: ParasitaCampanhaApp.onVerificarErratasT20,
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
      ultimoEncontroErrante: "",
      ultimoEventoDominio: "",
      // Crafting
      pratoSelecionado: "Ensopado Reforçado",
      ingredientesSelecionados: [],
      recursoNd: "5",
      recursoSelecionado: "Couro / Carapaça de Monstro",
      ultimoItemInteligente: null,
      ultimaMaldicao: null,
      categoriaMaldicao: "armas",
      // Referência
      filtroRef: "",
      ultimoTraco: null,
      removerQaAposDevolver: true,
    };
  }

  async _prepareContext() {
    const [catTipos, catCamp] = await Promise.all([
      carregarCatalogoTiposCriaturas(),
      carregarCatalogoCampanha(),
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
      deusesFiltrados,
      distincoesFiltradas,
      totalDeuses: (catCamp.deuses_menores || []).length,
      totalDistincoes: (catCamp.distincoes || []).length,
      atorDistincoesNome: atorAlvo?.name || "",
      contagemDistincoesAtor,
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

    this.element?.querySelectorAll('input[name="ingredienteCulinaria"]').forEach((chk) => {
      chk.addEventListener("change", () => {
        const set = new Set(this.estado.ingredientesSelecionados);
        if (chk.checked) set.add(chk.value);
        else set.delete(chk.value);
        this.estado.ingredientesSelecionados = Array.from(set);
        this.render();
      });
    });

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
    const payload = {
      name: prato.nome,
      type: "consumivel",
      img: "icons/consumables/food/bowl-stew-brown.webp",
      system: {
        description: { value: prato.descricaoHtml },
        preco: prato.precoTotal,
        espacos: 0.5,
        tipo: "food",
      },
    };
    const tokenAtor = canvas?.tokens?.controlled?.[0]?.actor;
    if (tokenAtor) {
      await tokenAtor.createEmbeddedDocuments("Item", [payload]);
      ui.notifications?.info(`Prato "${prato.nome}" adicionado à ficha de ${tokenAtor.name}!`);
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
