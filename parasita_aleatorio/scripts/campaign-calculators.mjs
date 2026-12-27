/**
 * ParasitaAleatório — Calculadores Puros e Catálogos de Campanha T20
 * Módulo extraído de `campaign-tools.mjs`.
 */

import { MODULE_ID } from "./text-utils.mjs";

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
