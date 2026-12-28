/**
 * ParasitaAleatório — Tabelas Dinâmicas de Encontros Aleatórios, NPCs, Aliados e Familiares
 * (Foundry VTT v14 ApplicationV2)
 *
 * Permite filtrar em tempo real por ND, Ordem Alfabética, Região, Bioma, Tipo de Criatura e Livro,
 * além de gerar Encontros Aleatórios seguindo as regras oficiais de composição por ND de Tormenta20.
 */

import { MODULE_ID, escapeHtml, normalizarNome } from "./text-utils.mjs";
import { aplicarIconeParasitaNaJanela } from "./ui-helpers.mjs";

let _cacheCatalogoEncontros = null;
let _cachePerigos = null;

export async function carregarCatalogoPerigos() {
  if (_cachePerigos) return _cachePerigos;
  const url = `modules/${MODULE_ID}/parasita_aleatorio/data/perigos.json`;
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`Falha ao carregar ${url}: HTTP ${resp.status}`);
  _cachePerigos = await resp.json();
  return _cachePerigos;
}

export function formatarNDNumero(ndNum) {
  const n = Number(ndNum);
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 22) return "S+";
  if (n >= 21) return "S";
  if (Math.abs(n - 0.25) < 0.01) return "1/4";
  if (Math.abs(n - 0.5) < 0.01) return "1/2";
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

/**
 * Calcula o ND efetivo de um grupo de N criaturas iguais (Tormenta20 JdA, p. 284).
 *  - ND < 1 (1/4 ou 1/2): multiplicação linear (ex.: 4 × 1/4 = 1).
 *  - ND >= 1: +2 por cada dobra de quantidade (2-3 -> +2, 4-7 -> +4, 8-15 -> +6, ...), teto 22 (S+).
 */
export function calcularNDLinha(ndStr, quantidade = 1) {
  const base = ndParaNumero(ndStr);
  const qtd = Math.max(1, Math.trunc(Number(quantidade) || 1));
  if (base === null) return 0;
  if (base < 1) {
    return Math.min(22, base * qtd);
  }
  const inc = qtd === 1 ? 0 : Math.floor(Math.log2(qtd)) * 2;
  return Math.min(22, base + inc);
}

/**
 * Calcula o ND combinado de múltiplas linhas de criaturas de NDs diferentes (Tormenta20 JdA).
 * Corrige o bug do site de referência ordenando em ordem DECRESCENTE pelo ND efetivo de cada linha.
 */
export function calcularNDCombinado(linhas = []) {
  const efetivos = (linhas || [])
    .map((l) => ({
      ...l,
      ndEfetivo: calcularNDLinha(l.nd, l.quantidade),
    }))
    .filter((l) => l.ndEfetivo > 0)
    .sort((a, b) => b.ndEfetivo - a.ndEfetivo);

  if (!efetivos.length) {
    return { ndTotal: 0, ndTotalFmt: "0", ndTesouro: "1/4", linhas: [] };
  }

  const maior = efetivos[0].ndEfetivo;
  let total = maior;
  for (let i = 1; i < efetivos.length; i++) {
    const diff = maior - efetivos[i].ndEfetivo;
    if (diff <= 0) total += 2;
    else if (diff <= 1) total += 1;
    else if (diff <= 2) total += 0.5;
    else if (diff <= 3) total += 0.25;
  }
  total = Math.min(22, total);
  const ndArredondado = total > 1 ? Math.floor(total) : total >= 0.5 ? 0.5 : 0.25;
  return {
    ndTotal: total,
    ndTotalFmt: formatarNDNumero(total),
    ndTesouro: formatarNDNumero(ndArredondado),
    linhas: efetivos,
  };
}

/**
 * Calcula o ajuste de ND do grupo conforme o número de jogadores (base padrão T20 = 4 jogadores)
 * e o perfil de otimização da mesa (estilo boxes de adaptação da Revista Tormenta20 / Ameaças de Arton).
 */
export function calcularAjusteNDGrupo(numJogadores = 4, perfilGrupo = "padrao") {
  const n = Math.max(1, Math.min(12, Math.trunc(Number(numJogadores) || 4)));
  let deltaJogadores = 0;
  if (n === 1) deltaJogadores = -3;
  else if (n === 2) deltaJogadores = -2;
  else if (n === 3) deltaJogadores = -1;
  else if (n === 4) deltaJogadores = 0;
  else if (n === 5) deltaJogadores = 1;
  else if (n === 6) deltaJogadores = 2;
  else if (n === 7) deltaJogadores = 3;
  else deltaJogadores = Math.min(5, 3 + Math.floor((n - 7) / 2));

  const mapaPerfil = {
    iniciante: { delta: -1, label: "Iniciante (-1 ND)" },
    padrao: { delta: 0, label: "Padrão (0 ND)" },
    otimizado: { delta: 1, label: "Otimizado / Combeiro (+1 ND)" },
    epico: { delta: 2, label: "Épico / Combo Extremo (+2 ND)" },
  };
  const cfgPerfil = mapaPerfil[perfilGrupo] || mapaPerfil.padrao;
  const deltaTotal = deltaJogadores + cfgPerfil.delta;

  return {
    numJogadores: n,
    perfilGrupo: mapaPerfil[perfilGrupo] ? perfilGrupo : "padrao",
    perfilLabel: cfgPerfil.label,
    deltaJogadores,
    deltaPerfil: cfgPerfil.delta,
    deltaTotal,
    deltaFmt: deltaTotal > 0 ? `+${deltaTotal}` : String(deltaTotal),
  };
}

/**
 * Classifica a dificuldade relativa do encontro comparando o ND Total com o ND efetivo do grupo
 * (ajustado pelo número de jogadores e perfil da mesa; retrocompatível quando chamado sem opções).
 */
export function classificarDificuldadeEncontro(ndTotal, nivelMedioGrupo = 4, opcoes = {}) {
  const nd = Number(ndTotal || 0);
  const nv = Math.max(1, Number(nivelMedioGrupo || 1));
  const ajuste = calcularAjusteNDGrupo(opcoes.numJogadores ?? 4, opcoes.perfilGrupo ?? "padrao");
  const ndAlvoGrupo = Math.max(0.25, Math.min(22, nv + ajuste.deltaTotal));
  if (nd <= 0) {
    return {
      label: "Sem criaturas",
      classe: "",
      ndAlvoGrupo,
      ndAlvoGrupoFmt: formatarNDNumero(ndAlvoGrupo),
      diff: 0,
      ajuste,
    };
  }
  const diff = nd - ndAlvoGrupo;
  let label = "Épico / Extremo";
  let classe = "danger";
  if (diff <= -2) {
    label = "Fácil";
    classe = "ok";
  } else if (diff <= 0) {
    label = "Padrão (Equilibrado)";
    classe = "ok";
  } else if (diff <= 2) {
    label = "Desafiador";
    classe = "warn";
  } else if (diff <= 4) {
    label = "Mortal (Chefe)";
    classe = "danger";
  }
  return {
    label,
    classe,
    ndAlvoGrupo,
    ndAlvoGrupoFmt: formatarNDNumero(ndAlvoGrupo),
    diff: Math.round(diff * 100) / 100,
    ajuste,
  };
}

/**
 * Gera sugestões concretas de adaptação de encontro no estilo Revista Tormenta20 (RT20)
 * para mesas fora do padrão de 4 jogadores ou encontros fora da faixa desejada.
 */
export function gerarSugestoesAjusteRT20({
  ndEncontro = 0,
  nivelMedioGrupo = 4,
  numJogadores = 4,
  perfilGrupo = "padrao",
  linhas = [],
} = {}) {
  const dif = classificarDificuldadeEncontro(ndEncontro, nivelMedioGrupo, { numJogadores, perfilGrupo });
  const n = dif.ajuste.numJogadores;
  const ndAlvo = dif.ndAlvoGrupo;
  const totalCriaturas = (linhas || []).reduce((s, l) => s + Math.max(1, Number(l.quantidade) || 1), 0);
  const ndLacaioSug = formatarNDNumero(Math.max(0.25, Math.floor(ndAlvo) - 3));
  const sugestoes = [];

  if (n < 4) {
    const passos = 4 - n;
    const pctPv = Math.min(60, passos * 20);
    const penStats = passos * 2;
    sugestoes.push({
      icone: "fa-solid fa-user-minus",
      titulo: `Grupo Reduzido (${n} jogador${n > 1 ? "es" : ""} vs. padrão 4)`,
      texto: `ND alvo ajustado para ND ${dif.ndAlvoGrupoFmt} (${dif.ajuste.deltaFmt}). Para adaptar um encontro pronto de 4 PJs: reduza os PV das ameaças em ~${pctPv}%, aplique -${penStats} em Ataque/Defesa/CD ou remova ${passos} lacaio(s). ${n <= 2 ? "Considere conceder 1 Parceiro Veterano ao grupo para equilibrar a economia de ações." : ""}`.trim(),
    });
  } else if (n > 4) {
    const extras = n - 4;
    const pctPv = Math.min(100, extras * 25);
    sugestoes.push({
      icone: "fa-solid fa-user-plus",
      titulo: `Grupo Grande (${n} jogadores vs. padrão 4)`,
      texto: `ND alvo ajustado para ND ${dif.ndAlvoGrupoFmt} (${dif.ajuste.deltaFmt}). Preferência RT20: adicione +${extras} a +${extras * 2} lacaio(s) de ND ${ndLacaioSug} para equilibrar a economia de ações. Se for chefe solo, aumente os PV em +${pctPv}% e dê +1 ação/reação tática (evite apenas inflar Defesa/CD).`,
    });
  } else {
    sugestoes.push({
      icone: "fa-solid fa-users",
      titulo: "Grupo Padrão T20 (4 jogadores)",
      texto: `Mesa no padrão oficial do livro (ND alvo ${dif.ndAlvoGrupoFmt}${dif.ajuste.deltaPerfil !== 0 ? ` com ajuste ${dif.ajuste.perfilLabel}` : ""}).`,
    });
  }

  if (ndEncontro > 0) {
    if (dif.diff > 2) {
      const passosAcima = Math.ceil(dif.diff - 1);
      sugestoes.push({
        icone: "fa-solid fa-skull",
        titulo: `Alerta de Letalidade (+${dif.diff} acima do ND alvo)`,
        texto: `Encontro ${dif.label}. Para trazer de volta para Desafiador/Padrão: remova ${totalCriaturas > 1 ? "1–2 criaturas secundárias" : `~${Math.min(50, passosAcima * 20)}% dos PV e -${Math.min(6, passosAcima * 2)} em Ataque/CD`}, ou divida o combate em 2 ondas.`,
      });
    } else if (dif.diff < -1.5) {
      const qtdAdd = Math.max(1, Math.ceil(Math.abs(dif.diff)));
      sugestoes.push({
        icone: "fa-solid fa-angles-up",
        titulo: `Encontro Abaixo da Curva (${dif.diff} em relação ao ND alvo)`,
        texto: `Risco de combate trivial. Adicione +${qtdAdd} criatura(s) de ND ${ndLacaioSug}, aplique um Template (Ameaçador / Furioso) ou adicione um Perigo Complexo de ND ${formatarNDNumero(Math.max(1, Math.floor(ndAlvo) - 1))}.`,
      });
    } else {
      sugestoes.push({
        icone: "fa-solid fa-scale-balanced",
        titulo: "Curva de Recursos Estimada",
        texto: dif.diff <= 0
          ? "Encontro Padrão: espera-se consumo de ~20%–30% dos PV/PM do grupo."
          : "Encontro Desafiador: espera-se consumo de ~40%–55% dos PV/PM do grupo (ótimo para clímax intermediário).",
      });
    }
  }

  return {
    ...dif,
    ndLacaioSug,
    sugestoes,
  };
}

/**
 * Monta o payload oficial de criação de Actor type="hazard" (Perigo Complexo) para o sistema tormenta20 v1.6.7.
 */
/**
 * Extrai ActiveEffects estruturados (Foundry v14 `type: "base"`) e ações mecânicas
 * a partir da descrição oficial de um Perigo Complexo ou Perigo Diverso de Tormenta20.
 */
export function estruturarEfeitosDoPerigo(perigo = {}) {
  const texto = `${perigo?.efeito || ""} ${perigo?.acoes || ""}`;
  const norm = normalizarNome(texto);
  const effects = [];

  const addEf = (name, changes, statuses = [], description = "") => {
    effects.push({
      name,
      type: "base",
      img: "icons/svg/hazard.svg",
      description: description ? `<p>${escapeHtml(description)}</p>` : "",
      transfer: false,
      disabled: false,
      duration: { rounds: 1 },
      statuses,
      flags: { tormenta20: { onuse: false, durationScene: true } },
      system: {
        onuse: false,
        abilityUse: { description, automatic: false, aumenta: false, custo: null, names: [], types: [] },
        changes: changes.map((c) => ({
          key: c.key,
          value: String(c.value),
          type: c.type || "add",
          phase: "initial",
          priority: 20,
        })),
      },
    });
  };

  // Condições oficiais detectadas no texto do perigo
  if (/\bfatigad[oa]s?\b/.test(norm)) {
    addEf("Perigo: Fatigado", [
      { key: "system.modificadores.pericias.fisicas", value: "-2", type: "add" },
    ], ["fatigado"], "Penalidade de condição Fatigado (T20).");
  }
  if (/\bconfus[oa]s?\b/.test(norm)) {
    addEf("Perigo: Confuso", [], ["confuso"], "Criatura afetada fica Confusa (role 1d8 no início do turno).");
  }
  if (/\bagarrad[oa]s?\b|\bsoterrad[oa]s?\b/.test(norm)) {
    addEf("Perigo: Agarrado / Soterrado", [
      { key: "system.attributes.defesa.bonus", value: "-2", type: "add" },
    ], ["agarrado"], "Criatura fica Agarrada/Soterrada (desprevenida e imóvel).");
  }
  if (/\bfrac[oa]s?\b/.test(norm)) {
    addEf("Perigo: Fraco", [
      { key: "system.modificadores.pericias.fisicas", value: "-2", type: "add" },
    ], ["fraco"], "Condição Fraco (-2 em testes de For, Des, Con e perícias relacionadas).");
  }

  // Penalidades numéricas específicas
  if (norm.includes("-5 em percepcao") || norm.includes("5 em percepcao")) {
    addEf("Perigo: Vento / Chuva Forte (-5 Percepção e Ataques à Distância)", [
      { key: "system.pericias.perc.bonus", value: "-5", type: "add" },
      { key: "system.modificadores.ataque.ad", value: "-5", type: "add" },
    ], [], "Chuva forte / vendaval impõe -5 em Percepção e ataques à distância.");
  }
  if (norm.includes("-2 em todos os testes de resistencia") || norm.includes("2 em todos os testes de resistencia")) {
    addEf("Perigo: Maldição (-2 Resistências)", [
      { key: "system.pericias.fort.bonus", value: "-2", type: "add" },
      { key: "system.pericias.refl.bonus", value: "-2", type: "add" },
      { key: "system.pericias.vont.bonus", value: "-2", type: "add" },
    ], [], "Sofre -2 em Fortitude, Reflexos e Vontade.");
  }
  if (norm.includes("-2 em con") || norm.includes("2 em con")) {
    addEf("Perigo: Debilidade (-2 Constituição)", [
      { key: "system.atributos.con.bonus", value: "-2", type: "add" },
    ], [], "Redução de -2 em Constituição até curar a doença.");
  }
  if (norm.includes("camuflagem")) {
    addEf("Perigo: Camuflagem (Fumaça / Névoa)", [], [], "Alvos na área recebem camuflagem (20% ou 50% de chance de falha).");
  }
  if (norm.includes("terreno dificil") || norm.includes("dobro de deslocamento")) {
    addEf("Perigo: Terreno Difícil", [], [], "Cada quadrado custa o dobro de deslocamento e impede investidas.");
  }

  // Extrai CD e Dano para efeito/habilidade principal do perigo
  const mDano = texto.match(/(\d+d\d+(?:[+-]\d+)?)\s*(?:pontos\s+de\s+)?dano(?:\s+de\s+([a-zA-ZÀ-ÿ]+))?/i);
  const mCd = texto.match(/(Fortitude|Reflexos|Vontade)\s+CD\s+(\d+)/i);
  const items = [];
  if (mDano || mCd) {
    const formula = mDano ? mDano[1] : "";
    const tipoDano = mDano?.[2] || "impacto";
    const res = mCd ? `${mCd[1]} CD ${mCd[2]}` : "";
    items.push({
      name: `Efeito de Rodada (${formula || res})`,
      type: "poder",
      img: "icons/svg/hazard.svg",
      system: {
        description: {
          value: `<p>${escapeHtml(perigo?.efeito || "")}</p>${formula ? `<p><strong>Dano:</strong> [[/r ${formula}]] (${escapeHtml(tipoDano)})</p>` : ""}${res ? `<p><strong>Resistência:</strong> ${escapeHtml(res)}</p>` : ""}`,
        },
        tipo: "ability",
        ativacao: { execucao: "padrao", custo: 0 },
      },
      effects: [],
    });
  }

  return { effects, items };
}

export function montarPayloadPerigoComplexo(perigo) {
  const estruturado = estruturarEfeitosDoPerigo(perigo);
  return {
    name: String(perigo?.nome || "Novo Perigo Complexo").trim(),
    type: "hazard",
    img: "icons/svg/hazard.svg",
    system: {
      attributes: {
        nd: String(perigo?.nd || "1"),
      },
      detalhes: {
        goal: `<p>${escapeHtml(perigo?.objetivo || "")}</p>`,
        effects: `<p>${escapeHtml(perigo?.efeito || "")}</p>`,
        actions: `<p>${escapeHtml(perigo?.acoes || "")}</p>`,
        source: `${perigo?.fonte || "Tormenta20"}${perigo?.pagina ? `, p. ${perigo.pagina}` : ""}`,
      },
    },
    effects: estruturado.effects,
    items: estruturado.items,
  };
}

export const NIVEIS_ND_OPCOES = Object.freeze([
  { id: "", label: "Qualquer", num: null },
  { id: "1/4", label: "ND 1/4", num: 0.25 },
  { id: "1/2", label: "ND 1/2", num: 0.5 },
  ...Array.from({ length: 20 }, (_, i) => ({ id: String(i + 1), label: `ND ${i + 1}`, num: i + 1 })),
  { id: "S", label: "ND S", num: 21 },
  { id: "S+", label: "ND S+", num: 22 },
]);

export function ndParaNumero(ndStr) {
  const s = String(ndStr ?? "").trim().toUpperCase();
  if (!s) return null;
  if (s === "1/4") return 0.25;
  if (s === "1/2") return 0.5;
  if (s === "S") return 21;
  if (s === "S+") return 22;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export async function carregarCatalogoEncontros() {
  if (_cacheCatalogoEncontros) return _cacheCatalogoEncontros;
  const url = `modules/${MODULE_ID}/parasita_aleatorio/data/encontros_ameacas.json`;
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`Falha ao carregar ${url}: HTTP ${resp.status}`);
  _cacheCatalogoEncontros = await resp.json();
  return _cacheCatalogoEncontros;
}

/**
 * Filtra e ordena dinamicamente registros de Ameaças, NPCs, Aliados ou Familiares.
 * Função pura para cobertura de testes unitários.
 */
export function filtrarEntradasEncontro(
  lista = [],
  {
    busca = "",
    ndMin = "",
    ndMax = "",
    regiao = "",
    bioma = "",
    tipo = "",
    categoria = "",
    livro = "",
    ordenacao = "alfabetica", // "alfabetica" | "nd"
  } = {}
) {
  const termo = normalizarNome(busca);
  const minNum = ndParaNumero(ndMin);
  const maxNum = ndParaNumero(ndMax);
  const regNorm = normalizarNome(regiao);
  const bioNorm = normalizarNome(bioma);
  const tipoNorm = normalizarNome(tipo);
  const catNorm = normalizarNome(categoria);
  const livroNorm = normalizarNome(livro);

  const filtrados = (lista || []).filter((item) => {
    if (termo) {
      const alvo = normalizarNome(
        `${item.nome || ""} ${item.tipo || ""} ${item.categoria || ""} ${item.regiao || ""} ${item.bioma || ""} ${item.secao || ""} ${item.efeito || ""} ${item.niveis || ""}`
      );
      if (!alvo.includes(termo)) return false;
    }
    if (minNum !== null && item.ndNum !== undefined && Number(item.ndNum) < minNum) return false;
    if (maxNum !== null && item.ndNum !== undefined && Number(item.ndNum) > maxNum) return false;
    if (regNorm && normalizarNome(item.regiao || "") !== regNorm) return false;
    if (bioNorm && normalizarNome(item.bioma || "") !== bioNorm) return false;
    if (tipoNorm && normalizarNome(item.tipo || "") !== tipoNorm) return false;
    if (catNorm && normalizarNome(item.categoria || "") !== catNorm) return false;
    if (livroNorm && normalizarNome(item.livro || "") !== livroNorm) return false;
    return true;
  });

  if (ordenacao === "nd") {
    filtrados.sort((a, b) => (Number(a.ndNum ?? 99) - Number(b.ndNum ?? 99)) || String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR"));
  } else {
    filtrados.sort((a, b) => String(a.nome || "").localeCompare(String(b.nome || ""), "pt-BR"));
  }
  return filtrados;
}

function _sortearItem(lista, rng = Math.random) {
  if (!lista.length) return null;
  const idx = Math.min(lista.length - 1, Math.floor(rng() * lista.length));
  return lista[idx];
}

function _buscarPorNdProximo(lista, ndAlvo, rng = Math.random) {
  if (!lista.length) return null;
  const alvo = Math.max(0.25, Number(ndAlvo || 1));
  const exatos = lista.filter((x) => Math.abs(Number(x.ndNum ?? 1) - alvo) < 0.01);
  if (exatos.length) return _sortearItem(exatos, rng);
  const proximos = lista.filter((x) => Math.abs(Number(x.ndNum ?? 1) - alvo) <= 1);
  if (proximos.length) return _sortearItem(proximos, rng);
  // Mais próximo absoluto
  const ordenados = [...lista].sort((a, b) => Math.abs(Number(a.ndNum ?? 1) - alvo) - Math.abs(Number(b.ndNum ?? 1) - alvo));
  const menorDist = Math.abs(Number(ordenados[0].ndNum ?? 1) - alvo);
  const empatados = ordenados.filter((x) => Math.abs(Number(x.ndNum ?? 1) - alvo) <= menorDist + 0.01);
  return _sortearItem(empatados, rng);
}

/**
 * Gera um Encontro Aleatório seguindo as regras oficiais de composição de combate de Tormenta20
 * sobre a lista de ameaças já filtrada (por região, bioma, tipo, livro).
 */
export function gerarEncontroAleatorioT20(
  ameacasFiltradas = [],
  { ndGrupo = 4, composicaoId = "solo_chefe", rng = Math.random } = {}
) {
  const nd = Math.max(1, Math.min(20, Math.trunc(Number(ndGrupo) || 1)));
  if (!ameacasFiltradas.length) {
    return { ndGrupo: nd, composicaoId, entradas: [], resumo: "Nenhuma ameaça compatível com os filtros atuais." };
  }

  const entradas = [];
  if (composicaoId === "chefe_lacaios") {
    const lider = _buscarPorNdProximo(ameacasFiltradas, Math.max(0.5, nd - 1), rng);
    const lacaio = _buscarPorNdProximo(ameacasFiltradas, Math.max(0.25, nd - 4), rng);
    if (lider) entradas.push({ quantidade: 1, papel: "Líder", criatura: lider });
    if (lacaio) entradas.push({ quantidade: 3, papel: "Lacaios", criatura: lacaio });
  } else {
    const mapa = {
      solo_chefe: { qtd: 1, delta: 0, papel: "Solo / Chefe" },
      dupla: { qtd: 2, delta: -2, papel: "Dupla" },
      grupo_4: { qtd: 4, delta: -4, papel: "Grupo" },
      bando_6: { qtd: 6, delta: -5, papel: "Bando" },
    };
    const cfg = mapa[composicaoId] || mapa.solo_chefe;
    const ndAlvo = Math.max(0.25, nd + cfg.delta);
    const escolhida = _buscarPorNdProximo(ameacasFiltradas, ndAlvo, rng);
    if (escolhida) entradas.push({ quantidade: cfg.qtd, papel: cfg.papel, criatura: escolhida });
  }

  const resumo = entradas
    .map((e) => `${e.quantidade}× ${e.criatura.nome} (ND ${e.criatura.nd} · ${e.criatura.tipo}, ${e.criatura.livro})`)
    .join(" + ");

  return { ndGrupo: nd, composicaoId, entradas, resumo };
}

function _valoresUnicosOrdenados(lista, campo) {
  const set = new Set();
  for (const item of lista || []) {
    const v = String(item?.[campo] || "").trim();
    if (v) set.add(v);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, "pt-BR"));
}

const BaseAppV2 =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.api?.ApplicationV2
    ? foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2)
    : class {};

export class ParasitaEncounterApp extends BaseAppV2 {
  static DEFAULT_OPTIONS = {
    id: "parasita-encounter-roller",
    classes: ["parasita-aleatorio", "parasita-encounter-roller"],
    tag: "form",
    window: {
      title: "ParasitaAleatório — Encontros, NPCs, Aliados & Familiares",
      icon: "fa-solid fa-dragon",
      resizable: true,
    },
    position: {
      width: 780,
      height: 660,
    },
    actions: {
      trocarAba: ParasitaEncounterApp._onTrocarAba,
      limparFiltros: ParasitaEncounterApp._onLimparFiltros,
      rolarAleatorio: ParasitaEncounterApp._onRolarAleatorio,
      gerarEncontro: ParasitaEncounterApp._onGerarEncontro,
      enviarItemChat: ParasitaEncounterApp._onEnviarItemChat,
      enviarResultadoChat: ParasitaEncounterApp._onEnviarResultadoChat,
      adicionarLinhaND: ParasitaEncounterApp._onAdicionarLinhaND,
      removerLinhaND: ParasitaEncounterApp._onRemoverLinhaND,
      importarCombateND: ParasitaEncounterApp._onImportarCombateND,
      rolarTesouroNDTotal: ParasitaEncounterApp._onRolarTesouroNDTotal,
      criarPerigoHazard: ParasitaEncounterApp._onCriarPerigoHazard,
    },
  };

  static PARTS = {
    body: {
      template: `modules/${MODULE_ID}/parasita_aleatorio/templates/encounter-roller.hbs`,
      scrollable: [".parasita-scroll"],
    },
  };

  constructor(options = {}) {
    super(options);
    this._catalogo = null;
    this._perigos = null;
    this._onAbrirTesouro = options.abrirTesouro || null;
    this.estado = {
      abaAtiva: options.abaInicial || "ameacas", // "ameacas" | "npcs" | "aliados" | "familiares" | "calcnd" | "perigos"
      busca: "",
      ndMin: "",
      ndMax: "",
      regiao: "",
      bioma: "",
      tipo: "",
      categoria: "",
      livro: "",
      ordenacao: "alfabetica",
      ndGrupo: 4,
      composicaoId: "solo_chefe",
      ultimoResultado: null,
      // Calculadora de ND
      calcNivelGrupo: 4,
      calcNumJogadores: 4,
      calcPerfilGrupo: "padrao",
      calcNovaCriatura: "",
      calcNovoND: "1",
      calcNovaQtd: 1,
      calcLinhas: [],
      // Perigos
      perigoSubAba: "complexos", // "complexos" | "diversos"
    };
  }

  _listaAbaAtual() {
    if (this.estado.abaAtiva === "perigos") {
      if (!this._perigos) return [];
      return this.estado.perigoSubAba === "diversos"
        ? this._perigos.diversos || []
        : this._perigos.complexos || [];
    }
    if (!this._catalogo) return [];
    if (this.estado.abaAtiva === "npcs") return this._catalogo.npcs || [];
    if (this.estado.abaAtiva === "aliados") return this._catalogo.aliados || [];
    if (this.estado.abaAtiva === "familiares") return this._catalogo.familiares || [];
    return this._catalogo.ameacas || [];
  }

  async _prepareContext() {
    if (!this._catalogo) {
      this._catalogo = await carregarCatalogoEncontros();
    }
    if (!this._perigos) {
      this._perigos = await carregarCatalogoPerigos().catch(() => ({ complexos: [], diversos: [] }));
    }
    const listaBruta = this._listaAbaAtual();
    const filtrados = filtrarEntradasEncontro(listaBruta, this.estado);
    const exibidos = filtrados.slice(0, 120);

    const marcarSel = (arr, atual) => arr.map((v) => ({ value: v, label: v, selected: v === atual }));
    const composicoes = (this._catalogo.regras_encontro_t20?.composicoes || []).map((c) => ({
      ...c,
      selected: c.id === this.estado.composicaoId,
    }));

    const calcRes = calcularNDCombinado(this.estado.calcLinhas);
    const calcAjuste = gerarSugestoesAjusteRT20({
      ndEncontro: calcRes.ndTotal,
      nivelMedioGrupo: this.estado.calcNivelGrupo,
      numJogadores: this.estado.calcNumJogadores,
      perfilGrupo: this.estado.calcPerfilGrupo,
      linhas: this.estado.calcLinhas,
    });
    const calcDif = calcAjuste;

    return {
      estado: this.estado,
      totais: {
        ...(this._catalogo._meta?.totais || {}),
        perigos: (this._perigos.complexos?.length || 0) + (this._perigos.diversos?.length || 0),
      },
      ehAmeacas: this.estado.abaAtiva === "ameacas",
      ehNpcs: this.estado.abaAtiva === "npcs",
      ehAliados: this.estado.abaAtiva === "aliados",
      ehFamiliares: this.estado.abaAtiva === "familiares",
      ehCalcND: this.estado.abaAtiva === "calcnd",
      ehPerigos: this.estado.abaAtiva === "perigos",
      ehPerigosComplexos: this.estado.abaAtiva === "perigos" && this.estado.perigoSubAba === "complexos",
      temND: this.estado.abaAtiva === "ameacas" || this.estado.abaAtiva === "npcs" || (this.estado.abaAtiva === "perigos" && this.estado.perigoSubAba === "complexos"),
      ndOpcoesMin: NIVEIS_ND_OPCOES.map((o) => ({ ...o, selected: o.id === this.estado.ndMin })),
      ndOpcoesMax: NIVEIS_ND_OPCOES.map((o) => ({ ...o, selected: o.id === this.estado.ndMax })),
      ndOpcoesCalc: NIVEIS_ND_OPCOES.filter((o) => o.id !== "").map((o) => ({ ...o, selected: o.id === this.estado.calcNovoND })),
      regioes: marcarSel(_valoresUnicosOrdenados(listaBruta, "regiao"), this.estado.regiao),
      biomas: marcarSel(_valoresUnicosOrdenados(listaBruta, "bioma"), this.estado.bioma),
      tipos: marcarSel(_valoresUnicosOrdenados(listaBruta, "tipo"), this.estado.tipo),
      categorias: marcarSel(_valoresUnicosOrdenados(listaBruta, "categoria"), this.estado.categoria),
      livros: marcarSel(_valoresUnicosOrdenados(listaBruta, "livro"), this.estado.livro),
      composicoes,
      calcRes,
      calcDif,
      calcPerfisGrupo: [
        { id: "iniciante", label: "Iniciante (-1 ND)", selected: this.estado.calcPerfilGrupo === "iniciante" },
        { id: "padrao", label: "Padrão (0 ND)", selected: this.estado.calcPerfilGrupo === "padrao" },
        { id: "otimizado", label: "Otimizado / Combeiro (+1 ND)", selected: this.estado.calcPerfilGrupo === "otimizado" },
        { id: "epico", label: "Épico / Combo Extremo (+2 ND)", selected: this.estado.calcPerfilGrupo === "epico" },
      ],
      calcLinhasView: this.estado.calcLinhas.map((l, idx) => ({
        ...l,
        idx,
        ndEfetivoFmt: formatarNDNumero(calcularNDLinha(l.nd, l.quantidade)),
      })),
      totalFiltrados: filtrados.length,
      totalBruto: listaBruta.length,
      exibidos,
      truncado: filtrados.length > exibidos.length,
      ultimoResultado: this.estado.ultimoResultado,
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);
    const root = this.element;
    if (!root) return;

    root.querySelectorAll("select, input[type='number'], input[name='calcNovaCriatura']").forEach((el) => {
      const naoReRender = ["calcNovaCriatura", "calcNovoND", "calcNovaQtd"].includes(el.name);
      const evTipo = el.name === "calcNovaCriatura" ? "input" : "change";
      el.addEventListener(evTipo, () => {
        if (!el.name) return;
        this.estado[el.name] = el.type === "number" ? Number(el.value) : el.value;
        if (!naoReRender) this.render();
      });
    });

    const buscaEl = root.querySelector('input[name="busca"]');
    if (buscaEl) {
      let timer = null;
      buscaEl.addEventListener("input", () => {
        this.estado.busca = buscaEl.value;
        clearTimeout(timer);
        timer = setTimeout(() => this.render(), 180);
      });
    }
  }

  static _onTrocarAba(_ev, target) {
    this.estado.abaAtiva = target.dataset.aba || "ameacas";
    this.estado.regiao = "";
    this.estado.bioma = "";
    this.estado.tipo = "";
    this.estado.categoria = "";
    this.estado.livro = "";
    this.estado.ndMin = "";
    this.estado.ndMax = "";
    this.estado.ultimoResultado = null;
    this.render();
  }

  static _onLimparFiltros() {
    this.estado.busca = "";
    this.estado.ndMin = "";
    this.estado.ndMax = "";
    this.estado.regiao = "";
    this.estado.bioma = "";
    this.estado.tipo = "";
    this.estado.categoria = "";
    this.estado.livro = "";
    this.render();
  }

  static _onRolarAleatorio() {
    const filtrados = filtrarEntradasEncontro(this._listaAbaAtual(), this.estado);
    if (!filtrados.length) {
      globalThis.ui?.notifications?.warn?.("Nenhum item compatível com os filtros atuais para rolar.");
      return;
    }
    const sorteado = _sortearItem(filtrados);
    this.estado.ultimoResultado = {
      titulo: `Rolagem Aleatória (1d${filtrados.length})`,
      resumo: sorteado.nd
        ? `${sorteado.nome} — ND ${sorteado.nd} (${sorteado.tipo}, ${sorteado.regiao} · ${sorteado.livro})`
        : `${sorteado.nome} (${sorteado.categoria || sorteado.tipo || "T20"} · ${sorteado.livro})${sorteado.efeito || sorteado.niveis ? ` — ${sorteado.efeito || sorteado.niveis}` : ""}`,
    };
    this.render();
  }

  static _onGerarEncontro() {
    const ameacasFiltradas = filtrarEntradasEncontro(this._catalogo?.ameacas || [], this.estado);
    const enc = gerarEncontroAleatorioT20(ameacasFiltradas, {
      ndGrupo: this.estado.ndGrupo,
      composicaoId: this.estado.composicaoId,
    });
    this.estado.ultimoResultado = {
      titulo: `Encontro Aleatório T20 (ND do Grupo ${enc.ndGrupo})`,
      resumo: enc.resumo,
    };
    this.render();
  }

  static async _onEnviarItemChat(_ev, target) {
    const nome = target.dataset.nome || "";
    const detalhe = target.dataset.detalhe || "";
    await globalThis.ChatMessage?.create?.({
      whisper: (globalThis.game?.users?.filter?.((u) => u.isGM) || []).map((u) => u.id),
      content: `<div class="parasita-chat-card"><h3>${escapeHtml(nome)}</h3><p>${escapeHtml(detalhe)}</p></div>`,
    });
  }

  static async _onEnviarResultadoChat() {
    const res = this.estado.ultimoResultado;
    if (!res) return;
    await globalThis.ChatMessage?.create?.({
      whisper: (globalThis.game?.users?.filter?.((u) => u.isGM) || []).map((u) => u.id),
      content: `<div class="parasita-chat-card"><h3><i class="fa-solid fa-dragon"></i> ${escapeHtml(res.titulo)}</h3><p>${escapeHtml(res.resumo)}</p></div>`,
    });
    globalThis.ui?.notifications?.info?.("Resultado enviado no chat (sussurrado ao Mestre).");
  }

  static _onAdicionarLinhaND() {
    const root = this.element;
    const nomeDom = root?.querySelector?.('input[name="calcNovaCriatura"]')?.value;
    const ndDom = root?.querySelector?.('select[name="calcNovoND"]')?.value;
    const qtdDom = root?.querySelector?.('input[name="calcNovaQtd"]')?.value;

    const nd = String(ndDom ?? this.estado.calcNovoND ?? "1");
    const nome = String(nomeDom ?? this.estado.calcNovaCriatura ?? "").trim() || `Ameaça ND ${nd}`;
    const quantidade = Math.max(1, Math.trunc(Number(qtdDom ?? this.estado.calcNovaQtd) || 1));

    this.estado.calcNovoND = nd;
    this.estado.calcNovaQtd = quantidade;
    this.estado.calcLinhas.push({ nome, nd, quantidade });
    this.estado.calcNovaCriatura = "";
    this.render();
  }

  static _onRemoverLinhaND(_ev, target) {
    const idx = Number(target.dataset.idx);
    if (Number.isInteger(idx) && idx >= 0 && idx < this.estado.calcLinhas.length) {
      this.estado.calcLinhas.splice(idx, 1);
      this.render();
    }
  }

  static _onImportarCombateND() {
    const combat = globalThis.game?.combat;
    if (!combat) {
      globalThis.ui?.notifications?.warn?.("Nenhum combate ativo para importar ameaças.");
      return;
    }
    const grupos = new Map();
    const niveisPC = [];
    for (const c of combat.combatants?.values?.() || []) {
      const a = c.actor;
      if (!a) continue;
      if (a.type === "character") {
        niveisPC.push(Number(a.system?.attributes?.nivel?.value || 1));
      } else if (a.type === "npc" || a.type === "hazard") {
        const nd = String(a.system?.attributes?.nd || "1");
        const chave = `${a.name}|${nd}`;
        if (!grupos.has(chave)) grupos.set(chave, { nome: a.name, nd, quantidade: 0 });
        grupos.get(chave).quantidade++;
      }
    }
    if (niveisPC.length) {
      this.estado.calcNivelGrupo = Math.round(niveisPC.reduce((s, x) => s + x, 0) / niveisPC.length);
      this.estado.calcNumJogadores = Math.max(1, niveisPC.length);
    }
    this.estado.calcLinhas = Array.from(grupos.values());
    globalThis.ui?.notifications?.info?.(
      `Importadas ${this.estado.calcLinhas.length} linha(s) e ${niveisPC.length || this.estado.calcNumJogadores} jogador(es) do combate ativo.`
    );
    this.render();
  }

  static _onRolarTesouroNDTotal() {
    const res = calcularNDCombinado(this.estado.calcLinhas);
    if (typeof this._onAbrirTesouro === "function") {
      this._onAbrirTesouro(null, { ndInicial: res.ndTesouro });
    } else if (globalThis.ParasitaAleatorio?.tesouro) {
      globalThis.ParasitaAleatorio.tesouro(null, { ndInicial: res.ndTesouro });
    }
  }

  static async _onCriarPerigoHazard(_ev, target) {
    if (!globalThis.game?.user?.isGM) {
      globalThis.ui?.notifications?.warn?.("Apenas o Mestre pode criar fichas de Perigo Complexo.");
      return;
    }
    const nome = target.dataset.nome;
    const perigo = (this._perigos?.complexos || []).find((p) => p.nome === nome);
    if (!perigo) return;
    const ator = await globalThis.Actor.create(montarPayloadPerigoComplexo(perigo));
    if (ator) {
      globalThis.ui?.notifications?.info?.(`Perigo Complexo "${ator.name}" (ND ${perigo.nd}) criado no Mundo!`);
      ator.sheet?.render?.(true);
    }
  }
}
