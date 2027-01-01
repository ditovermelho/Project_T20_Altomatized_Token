/**
 * ParasitaAleatório — Pilhas de Loot, Baús Interativos, Mercadores & Trocas T20 (`item-piles-t20.mjs`)
 *
 * Equivalente nativo ao Item Piles + T20 Loja para Tormenta 20 no Foundry VTT v14:
 *  - 100% ApplicationV2, zero dependências externas (usa o próprio `parasita-socket.mjs`).
 *  - Moedas nativas T20: 1 TO = 10 T$ = 100 TC (com troco realista automático).
 *  - 3 modos integrados:
 *      1. `pilha`: Baú / Pilha de Loot no mapa (jogadores saqueiam itens e dividem moedas via GM relay).
 *      2. `mercador`: Loja / Mercador T20 (compra, venda, multiplicador de preço e troco em TC/T$/TO).
 *      3. `troca`: Envio direto de item ou moedas entre personagens jogadores com registro no chat.
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { emitirAcaoParasitaSocket, registrarHandlerSocket } from "./parasita-socket.mjs";
import { aplicarIconeParasitaNaJanela, preservarEstadoAcordeoes } from "./ui-helpers.mjs";
import {
  definirEstadoLojaAtiva,
  obterEstadoLojaAtiva,
  obterRecursosGrupoParaJogador,
} from "./party-groups.mjs";
import {
  ANIMAIS_MERCENARIOS_PRESETS_T20,
  CAPACIDADE_BAU_LOJA_RANKS,
  ESPECIALIDADES_LOJA_T20,
  SERVICOS_PRESETS_T20,
  SETTING_TROCAS_PENDENTES,
  calcularEspacosOcupadosBauLoja,
  classificarItemEspecialidadeT20,
  criarItemComprovanteServico,
  criarItemFichaDeAnimalOuMercenario,
  criarPropostaTroca,
  ehUsuarioPlayerLojista,
  filtrarItensPorEspecialidadeT20,
  formatarNomeLojaEspecializada,
  normalizarCatalogoAnimaisMercenarios,
  normalizarCatalogoServicos,
  normalizarConfigPlayerLojista,
  obterCapacidadeBauLoja,
  obterEspecialidadeLojaT20,
  responderPropostaTroca,
  validarConclusaoTroca,
  validarDepositoBauLoja,
} from "./loja-especializada.mjs";

export {
  ANIMAIS_MERCENARIOS_PRESETS_T20,
  CAPACIDADE_BAU_LOJA_RANKS,
  ESPECIALIDADES_LOJA_T20,
  SERVICOS_PRESETS_T20,
  SETTING_TROCAS_PENDENTES,
  calcularEspacosOcupadosBauLoja,
  classificarItemEspecialidadeT20,
  criarItemComprovanteServico,
  criarItemFichaDeAnimalOuMercenario,
  criarPropostaTroca,
  ehUsuarioPlayerLojista,
  filtrarItensPorEspecialidadeT20,
  formatarNomeLojaEspecializada,
  normalizarCatalogoAnimaisMercenarios,
  normalizarCatalogoServicos,
  normalizarConfigPlayerLojista,
  obterCapacidadeBauLoja,
  obterEspecialidadeLojaT20,
  responderPropostaTroca,
  validarConclusaoTroca,
  validarDepositoBauLoja,
};

export const FLAG_ITEM_PILE = "itemPileT20";

let _trocasMemoriaFallback = [];

if (globalThis.Hooks?.once) {
  globalThis.Hooks.once("init", () => {
    try {
      if (globalThis.game?.settings?.register && !globalThis.game?.settings?.settings?.has?.(`${MODULE_ID}.${SETTING_TROCAS_PENDENTES}`)) {
        globalThis.game.settings.register(MODULE_ID, SETTING_TROCAS_PENDENTES, {
          name: "Trocas Pendentes entre Jogadores (2-Way)",
          scope: "world",
          config: false,
          type: Array,
          default: [],
        });
      }
    } catch {
      /* ambiente sem settings ou já registrada */
    }
  });
}

/**
 * Lê as propostas de troca 2-way persistidas no mundo (com fallback seguro em memória).
 */
export function lerTrocasPendentesT20(salvoOpcional = null) {
  let raw = salvoOpcional;
  if (raw === null || raw === undefined) {
    try {
      raw = globalThis.game?.settings?.get?.(MODULE_ID, SETTING_TROCAS_PENDENTES);
    } catch {
      raw = _trocasMemoriaFallback;
    }
  }
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = [];
    }
  }
  if (!Array.isArray(raw)) return Array.isArray(_trocasMemoriaFallback) ? [..._trocasMemoriaFallback] : [];
  return raw.filter((p) => p && typeof p === "object" && p.id);
}

/**
 * Persiste as propostas de troca 2-way no mundo (GM) ou em memória (testes).
 */
export async function salvarTrocasPendentesT20(lista = []) {
  const limpa = Array.isArray(lista) ? lista.filter((p) => p && typeof p === "object" && p.id) : [];
  _trocasMemoriaFallback = limpa;
  if (globalThis.game?.user?.isGM && typeof globalThis.game?.settings?.set === "function") {
    try {
      await globalThis.game.settings.set(MODULE_ID, SETTING_TROCAS_PENDENTES, limpa);
    } catch {
      /* fallback em memória já atualizado */
    }
  }
  return limpa;
}

/**
 * Regras oficiais de Comunidades do Livro Básico Tormenta20 (Cap. 6, pp. 271–273).
 */
export const COMUNIDADES_LOJA_T20 = Object.freeze({
  aldeia: Object.freeze({
    id: "aldeia",
    nome: "Aldeia",
    populacao: "até 1.000 hab.",
    limitePrecoTS: 50,
    formulaCaixa: "1d4 * 100",
    caixaIlimitado: false,
    permiteMagicos: false,
    estoqueFormula: "1d6",
    resumo: "Apenas itens de até T$ 50 (1d6 exemplares). Caixa: 1d4×T$ 100.",
  }),
  vila: Object.freeze({
    id: "vila",
    nome: "Vila",
    populacao: "até 5.000 hab.",
    limitePrecoTS: 1000,
    formulaCaixa: "1d6 * 1000",
    caixaIlimitado: false,
    permiteMagicos: false,
    estoqueFormula: "2d6",
    resumo: "Itens de até T$ 1.000 (raros limitados a 2d6). Caixa: 1d6×T$ 1.000.",
  }),
  cidade: Object.freeze({
    id: "cidade",
    nome: "Cidade",
    populacao: "até 25.000 hab.",
    limitePrecoTS: 10000,
    formulaCaixa: "2d4 * 10000",
    caixaIlimitado: false,
    permiteMagicos: false,
    estoqueFormula: "livre",
    resumo: "Qualquer item mundano até T$ 10.000. Caixa: 2d4×T$ 10.000.",
  }),
  metropole: Object.freeze({
    id: "metropole",
    nome: "Metrópole",
    populacao: "100.000+ hab.",
    limitePrecoTS: null,
    formulaCaixa: null,
    caixaIlimitado: true,
    permiteMagicos: true,
    estoqueFormula: "livre",
    resumo: "Tudo disponível (inclusive itens mágicos). Caixa virtualmente ilimitado.",
  }),
});

const CATEGORIAS_LOJA_ROTULOS = Object.freeze({
  todas: "Todas",
  armas: "Armas",
  armaduras: "Armaduras",
  equipamentos: "Equipamentos",
  consumiveis: "Consumíveis",
  tesouros: "Tesouros",
});

function _normalizarTextoBusca(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Retorna a regra oficial da comunidade T20 (`aldeia`, `vila`, `cidade`, `metropole`).
 * Fallback seguro para `"vila"`.
 */
export function obterRegraComunidadeT20(id = "vila") {
  const k = String(id || "vila").trim().toLowerCase();
  return COMUNIDADES_LOJA_T20[k] || COMUNIDADES_LOJA_T20.vila;
}

/**
 * Rola o caixa disponível em Tibares (T$) conforme a comunidade T20.
 * Aceita `rollFn(formula)` opcional para testes determinísticos.
 */
export function rolarCaixaComunidadeT20(id = "vila", rollFn = null) {
  const regra = obterRegraComunidadeT20(id);
  if (regra.caixaIlimitado || !regra.formulaCaixa) {
    return { comunidade: regra.id, ilimitado: true, totalTS: null, formula: null };
  }
  if (typeof rollFn === "function") {
    const totalTS = Math.max(0, Math.floor(Number(rollFn(regra.formulaCaixa) || 0)));
    return { comunidade: regra.id, ilimitado: false, totalTS, formula: regra.formulaCaixa };
  }
  const m = String(regra.formulaCaixa).match(/^(\d+)d(\d+)\s*\*\s*(\d+)$/i);
  if (!m) {
    return { comunidade: regra.id, ilimitado: false, totalTS: 0, formula: regra.formulaCaixa };
  }
  const qtdDados = Number(m[1]);
  const faces = Number(m[2]);
  const mult = Number(m[3]);
  let soma = 0;
  for (let i = 0; i < qtdDados; i += 1) {
    soma += Math.floor(Math.random() * faces) + 1;
  }
  return { comunidade: regra.id, ilimitado: false, totalTS: soma * mult, formula: regra.formulaCaixa };
}

/**
 * Verifica se um item é permitido segundo os limites oficiais de preço e magia da comunidade T20.
 */
export function itemPermitidoNaComunidadeT20(item, comunidadeId = "vila") {
  if (!item) return false;
  const regra = obterRegraComunidadeT20(comunidadeId);
  const sys = item.system || {};
  const ehMagico = Boolean(
    sys.magico ||
      (Array.isArray(sys.encantos) && sys.encantos.length > 0) ||
      item.flags?.[MODULE_ID]?.magico ||
      String(sys.tipo || "").toLowerCase() === "magico"
  );
  if (ehMagico && !regra.permiteMagicos) return false;
  const preco = Math.max(0, Number(sys.preco ?? item.preco ?? 0));
  if (regra.limitePrecoTS != null && preco > regra.limitePrecoTS) return false;
  return true;
}

/**
 * Formata a mensagem padronizada de log no chat para compra, venda e troca.
 */
export function formatarMensagemLogLoja({
  acao = "",
  playerNome = "Jogador",
  alvoNome = "Lojista",
  itemNome = "",
  quantidade = 1,
  valorFormatado = "",
  resumo = "",
} = {}) {
  const player = String(playerNome || "Jogador").trim();
  const alvo = String(alvoNome || "Lojista").trim();
  const item = String(itemNome || "Item").trim();
  const qtd = Math.max(1, Math.floor(Number(quantidade || 1)));
  const valor = String(valorFormatado || "T$ 0").trim();
  const ac = String(acao || "").toLowerCase().trim();

  if (ac === "venda" || ac === "vender") {
    return `${player} vendeu ${item} (×${qtd}) para ${alvo} por ${valor}.`;
  }
  if (ac === "compra" || ac === "comprar") {
    return `${player} comprou ${item} (×${qtd}) de ${alvo} por ${valor}.`;
  }
  if (ac === "servico" || ac === "contratar_servico") {
    return `${player} contratou ${item} com ${alvo} por ${valor}.`;
  }
  if (ac === "animal_mercenario" || ac === "contratar_parceiro") {
    return `${player} adquiriu/contratou ${item} com ${alvo} por ${valor}.`;
  }
  if (ac === "troca" || ac === "trocar") {
    const detalhe = String(resumo || (itemNome ? `${item} (×${qtd})` : valor)).trim();
    return `${player} trocou ${detalhe} com ${alvo}.`;
  }
  return `${player} realizou ${ac || "ação"} com ${alvo}${itemNome ? `: ${item} (×${qtd})` : ""}.`;
}

/**
 * Classifica um item da loja nas mesmas categorias da Ficha Parasita:
 * `"armas"`, `"armaduras"`, `"equipamentos"`, `"consumiveis"`, `"tesouros"`.
 */
export function classificarCategoriaItemLoja(item) {
  const type = String(item?.type || "").toLowerCase().trim();
  const tipo = String(item?.system?.tipo ?? item?.tipo ?? "").toLowerCase().trim();
  const subtipo = String(item?.system?.subtipo ?? item?.subtipo ?? "").toLowerCase().trim();
  if (type === "arma") return "armas";
  if (type === "consumivel") return "consumiveis";
  if (type === "tesouro") return "tesouros";
  if (type === "equipamento") {
    if (["armadura", "leve", "pesada", "escudo"].includes(tipo) || ["armadura", "escudo"].includes(subtipo)) {
      return "armaduras";
    }
    return "equipamentos";
  }
  return "equipamentos";
}

/**
 * Filtra itens de loja por categoria (`todas`, `armas`, `armaduras`, `equipamentos`, `consumiveis`, `tesouros`)
 * e por termo de busca no nome (insensível a acentos e maiúsculas).
 */
export function filtrarItensLojaPorCategoria(itens = [], categoria = "todas", busca = "") {
  const lista = Array.isArray(itens) ? itens : [];
  const cat = String(categoria || "todas").toLowerCase().trim();
  const q = _normalizarTextoBusca(busca);
  return lista.filter((it) => {
    if (!it) return false;
    if (cat && cat !== "todas") {
      const catItem = String(it.categoria || classificarCategoriaItemLoja(it)).toLowerCase();
      if (catItem !== cat) return false;
    }
    if (q) {
      const nomeNorm = _normalizarTextoBusca(it.name || it.nome || "");
      if (!nomeNorm.includes(q)) return false;
    }
    return true;
  });
}

function _lerFlagItemPile(actor) {
  const modFlags = actor?.flags?.[MODULE_ID];
  if (!modFlags || typeof modFlags !== "object") return null;
  return modFlags[FLAG_ITEM_PILE] || modFlags.itemPile || null;
}

function _mesmoAtor(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const idA = String(a.id || a._id || "").trim();
  const idB = String(b.id || b._id || "").trim();
  return Boolean(idA && idB && idA === idB);
}

/**
 * Filtro estrito de Lojas: retorna SOMENTE atores explicitamente marcados como
 * mercador (`modo === "mercador"`) e ativos (`ativo !== false`).
 * Nunca retorna NPCs comuns, mercadores desativados nem o próprio `excluirActorId`.
 *
 * @param {Array<Record<string, any>> | null} [actorsLista=null]
 * @param {{ excluirActorId?: string | { id?: string } | null }} [opcoes]
 * @returns {Array<Record<string, any>>}
 */
export function listarLojasAtivas(actorsLista = null, { excluirActorId = null } = {}) {
  const todos = Array.isArray(actorsLista)
    ? actorsLista
    : (globalThis.game?.actors?.contents || []);
  const excluirId = String(excluirActorId?.id ?? excluirActorId ?? "").trim();
  return todos.filter((a) => {
    if (!a) return false;
    const cfg = _lerFlagItemPile(a);
    if (!cfg || cfg.modo !== "mercador" || cfg.ativo === false) return false;
    const idA = String(a.id || a._id || "").trim();
    if (excluirId && idA && idA === excluirId) return false;
    return true;
  });
}

/**
 * Retorna o Lojista Padrão entre as lojas ativas (flag `ehPadrao === true`),
 * ou a primeira loja ativa como fallback.
 */
export function obterLojistaPadrao(actorsLista = null, { excluirActorId = null } = {}) {
  const ativas = listarLojasAtivas(actorsLista, { excluirActorId });
  if (!ativas.length) return null;
  return ativas.find((a) => Boolean(_lerFlagItemPile(a)?.ehPadrao)) || ativas[0];
}

/**
 * Verifica se o personagem possui Ladinagem treinada para usar a opção de Roubo / Furtar na loja.
 *
 * @param {Record<string, any> | null | undefined} actor
 * @returns {boolean}
 */
export function podeRoubarNaLoja(actor) {
  return Boolean(actor?.system?.pericias?.ladi?.treinado);
}

/**
 * Retorna apenas os alvos/lojas ativos elegíveis para Roubo / Furtar.
 *
 * @param {Array<Record<string, any>> | null} [actorsLista=null]
 * @param {{ lojaAtiva?: boolean }} [opcoes]
 * @returns {Array<Record<string, any>>}
 */
export function listarAlvosRouboAtivos(actorsLista = null, { lojaAtiva = true } = {}) {
  if (lojaAtiva === false) return [];
  return listarLojasAtivas(actorsLista);
}

/**
 * Filtro estrito de Troca: retorna SOMENTE personagens de jogadores (`type === "character"`)
 * presentes e visíveis (não ocultos) na cena atual, excluindo o próprio `origemActor`.
 * Nunca lista NPCs nem personagens fora de cena.
 *
 * @param {Record<string, any> | string | null | undefined} origemActor
 * @param {Array<Record<string, any>> | null} [tokensCena=null]
 * @returns {Array<Record<string, any>>}
 */
export function listarAlvosTrocaEmCena(origemActor, tokensCena = null) {
  const origemId = typeof origemActor === "string"
    ? origemActor.trim()
    : String(origemActor?.id || "").trim();
  const tokens = Array.isArray(tokensCena)
    ? tokensCena
    : (globalThis.canvas?.tokens?.placeables || []);
  const vistos = new Set();
  const resultado = [];
  for (const tok of tokens) {
    if (!tok) continue;
    const oculto = Boolean(tok.document?.hidden ?? tok.hidden);
    if (oculto) continue;
    const actor = tok.actor;
    if (!actor || actor.type !== "character") continue;
    const id = String(actor.id || "").trim();
    if (origemId && id === origemId) continue;
    if (id && vistos.has(id)) continue;
    if (id) vistos.add(id);
    resultado.push(actor);
  }
  return resultado;
}

const _BaseApp =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.api?.ApplicationV2
    ? globalThis.foundry.applications.api.HandlebarsApplicationMixin(
        globalThis.foundry.applications.api.ApplicationV2
      )
    : class {};

/** Converte moedas T20 `{ tc, ts, to }` para total em Tibares de Cobre (TC). */
export function converterParaTC(dinheiro = {}) {
  const tc = Math.max(0, Math.floor(Number(dinheiro.tc || 0)));
  const ts = Math.max(0, Math.floor(Number(dinheiro.ts ?? dinheiro.tp ?? 0)));
  const to = Math.max(0, Math.floor(Number(dinheiro.to || 0)));
  return tc + ts * 10 + to * 100;
}

/** Decompõe um valor em TC para `{ to, ts, tc }` otimizado (menor quantidade de moedas). */
export function decomporDeTC(totalTC = 0) {
  const limpo = Math.max(0, Math.floor(Number(totalTC || 0)));
  const to = Math.floor(limpo / 100);
  const resto1 = limpo % 100;
  const ts = Math.floor(resto1 / 10);
  const tc = resto1 % 10;
  return { to, ts, tc };
}

/**
 * Calcula pagamento com troco realista em T20 (preço em T$, aceita fração decimal como 0.5 T$ = 5 TC).
 * Retorna `{ ok, motivo?, novoSaldo, troco, custoTC }`.
 */
export function calcularTrocoRealistaT20(carteira = {}, precoEmTS = 0) {
  const saldoTC = converterParaTC(carteira);
  const custoTC = Math.max(0, Math.round(Number(precoEmTS || 0) * 10));
  if (saldoTC < custoTC) {
    return {
      ok: false,
      motivo: `Saldo insuficiente (precisa de T$ ${(custoTC / 10).toFixed(1)}, possui T$ ${(saldoTC / 10).toFixed(1)}).`,
      saldoTC,
      custoTC,
      novoSaldo: decomporDeTC(saldoTC),
      troco: { to: 0, ts: 0, tc: 0 },
    };
  }
  const restanteTC = saldoTC - custoTC;
  return {
    ok: true,
    saldoTC,
    custoTC,
    novoSaldo: decomporDeTC(restanteTC),
    troco: decomporDeTC(restanteTC),
  };
}

/** Calcula preço final de compra ou venda na loja (padrão T20: venda = 50% do preço). */
export function calcularPrecoLojaT20(precoBaseTS = 0, { operacao = "comprar", multiplicador = null } = {}) {
  const base = Math.max(0, Number(precoBaseTS || 0));
  const mult = multiplicador != null ? Number(multiplicador) : (operacao === "vender" ? 0.5 : 1.0);
  return Math.round(base * mult * 10) / 10;
}

function _lerCarteiraAtor(actor) {
  const din = actor?.system?.dinheiro || {};
  return {
    tc: Number(din.tc || 0),
    ts: Number(din.tp ?? din.ts ?? 0),
    to: Number(din.to || 0),
  };
}

function _patchCarteiraAtor(novoSaldo) {
  return {
    "system.dinheiro.to": novoSaldo.to,
    "system.dinheiro.tp": novoSaldo.ts,
    "system.dinheiro.ts": novoSaldo.ts,
    "system.dinheiro.tc": novoSaldo.tc,
  };
}

/**
 * Marca um Ator ou Token como Pilha de Loot (`pilha`) ou Mercador (`mercador`).
 */
export async function marcarComoPilhaOuMercador(alvo, modo = "pilha", opcoes = {}) {
  if (!alvo) return null;
  const actor = alvo.documentName === "Token" ? alvo.actor : alvo;
  if (!actor || typeof actor.setFlag !== "function") return null;
  const anterior = _lerFlagItemPile(actor) || {};
  const comunidade = obterRegraComunidadeT20(opcoes.comunidade ?? anterior.comunidade ?? "vila").id;
  const regraCom = obterRegraComunidadeT20(comunidade);
  const tipoLoja = obterEspecialidadeLojaT20(opcoes.tipoLoja ?? anterior.tipoLoja ?? "livre").id;
  const nomeLojista = String(opcoes.nomeLojista ?? anterior.nomeLojista ?? "").trim();
  const usarPrefixoOficio =
    opcoes.usarPrefixoOficio !== undefined
      ? Boolean(opcoes.usarPrefixoOficio)
      : (anterior.usarPrefixoOficio !== undefined ? Boolean(anterior.usarPrefixoOficio) : true);
  const servicosLoja =
    opcoes.servicosLoja !== undefined
      ? normalizarCatalogoServicos(opcoes.servicosLoja)
      : normalizarCatalogoServicos(anterior.servicosLoja || []);
  const animaisMercenariosLoja =
    opcoes.animaisMercenariosLoja !== undefined
      ? normalizarCatalogoAnimaisMercenarios(opcoes.animaisMercenariosLoja)
      : normalizarCatalogoAnimaisMercenarios(anterior.animaisMercenariosLoja || []);
  const playerLojista = normalizarConfigPlayerLojista(
    opcoes.playerLojista !== undefined ? opcoes.playerLojista : anterior.playerLojista
  );
  const cfg = {
    ...anterior,
    ativo: opcoes.ativo !== undefined ? Boolean(opcoes.ativo) : true,
    modo: modo === "mercador" ? "mercador" : "pilha",
    multiplicadorCompra: Number(opcoes.multiplicadorCompra ?? anterior.multiplicadorCompra ?? 1.0),
    multiplicadorVenda: Number(opcoes.multiplicadorVenda ?? anterior.multiplicadorVenda ?? 0.5),
    estoqueInfinito: Boolean(opcoes.estoqueInfinito ?? anterior.estoqueInfinito ?? false),
    permitirDeposito: Boolean(opcoes.permitirDeposito ?? anterior.permitirDeposito ?? true),
    visivelJogadores: Boolean(opcoes.visivelJogadores ?? anterior.visivelJogadores ?? true),
    ehPadrao: Boolean(opcoes.ehPadrao ?? anterior.ehPadrao ?? false),
    revelarSaldo: Boolean(opcoes.revelarSaldo ?? anterior.revelarSaldo ?? false),
    comunidade,
    caixaIlimitado: Boolean(opcoes.caixaIlimitado ?? (opcoes.comunidade ? regraCom.caixaIlimitado : anterior.caixaIlimitado ?? regraCom.caixaIlimitado)),
    tipoLoja,
    nomeLojista,
    usarPrefixoOficio,
    servicosLoja,
    animaisMercenariosLoja,
    playerLojista,
  };
  await actor.setFlag(MODULE_ID, FLAG_ITEM_PILE, cfg);

  // Ao definir como Lojista Padrão, desmarca os demais mercadores do mundo
  if (cfg.modo === "mercador" && cfg.ehPadrao) {
    const outros = globalThis.game?.actors?.contents || [];
    for (const outro of outros) {
      if (!outro || _mesmoAtor(outro, actor) || typeof outro.setFlag !== "function") continue;
      const fOutro = _lerFlagItemPile(outro);
      if (fOutro?.modo === "mercador" && fOutro.ehPadrao) {
        await outro.setFlag(MODULE_ID, FLAG_ITEM_PILE, { ...fOutro, ehPadrao: false });
      }
    }
  }
  return cfg;
}

/**
 * Resolve automaticamente a melhor ficha alvo para `abrirItemPileT20` quando nenhum token
 * está selecionado no canvas: prioriza token controlado, depois ficha já marcada como Baú/Loja,
 * depois qualquer ficha `simple`/`npc`/`character` do mundo.
 */
export function resolverAtorAlvoItemPile(alvoOpcional = null, actorsLista = null) {
  if (alvoOpcional) {
    return alvoOpcional.documentName === "Token" ? alvoOpcional.actor || null : alvoOpcional;
  }
  const tokSel = globalThis.canvas?.tokens?.controlled?.[0]?.actor;
  if (tokSel) return tokSel;

  const todos = Array.isArray(actorsLista)
    ? actorsLista
    : (globalThis.game?.actors?.contents || []);
  const marcado = todos.find((a) => a?.flags?.[MODULE_ID]?.[FLAG_ITEM_PILE]?.ativo);
  if (marcado) return marcado;
  return (
    todos.find((a) => a?.type === "simple") ||
    todos.find((a) => a?.type === "npc") ||
    todos.find((a) => a?.type === "character") ||
    null
  );
}

/**
 * Executa saque de item de uma Pilha/Baú para um Personagem (função pura/async testável).
 */
export async function executarSaquePilhaT20(pilhaActor, compradorActor, itemId, quantidade = 1) {
  if (!pilhaActor || !compradorActor) return { ok: false, motivo: "Ator de origem ou destino ausente." };
  const item = pilhaActor.items?.get?.(itemId) || (Array.isArray(pilhaActor.items) ? pilhaActor.items.find((i) => i.id === itemId || i._id === itemId) : null);
  if (!item) return { ok: false, motivo: "Item não encontrado na pilha." };

  const qtdDisp = Math.max(1, Number(item.system?.qtd ?? 1));
  const qtd = Math.max(1, Math.min(qtdDisp, Math.floor(Number(quantidade || 1))));
  const obj = typeof item.toObject === "function" ? item.toObject() : JSON.parse(JSON.stringify(item));
  delete obj._id;
  if (obj.system) obj.system.qtd = qtd;

  await compradorActor.createEmbeddedDocuments("Item", [obj]);
  if (qtd >= qtdDisp) {
    await pilhaActor.deleteEmbeddedDocuments("Item", [item.id || item._id]);
  } else {
    await pilhaActor.updateEmbeddedDocuments("Item", [{ _id: item.id || item._id, "system.qtd": qtdDisp - qtd }]);
  }
  return { ok: true, itemNome: item.name, qtd };
}

/**
 * Executa compra em Mercador/Loja T20 com dedução de moedas e troco realista.
 */
export async function executarCompraLojaT20(mercadorActor, compradorActor, itemId, quantidade = 1) {
  if (!mercadorActor || !compradorActor) return { ok: false, motivo: "Mercador ou comprador ausente." };
  if (_mesmoAtor(mercadorActor, compradorActor)) {
    return { ok: false, motivo: "Um personagem não pode vender ou comprar de si mesmo." };
  }
  const cfg = _lerFlagItemPile(mercadorActor) || {};
  const item = mercadorActor.items?.get?.(itemId) || (Array.isArray(mercadorActor.items) ? mercadorActor.items.find((i) => i.id === itemId || i._id === itemId) : null);
  if (!item) return { ok: false, motivo: "Item não disponível no mercador." };

  const qtdDisp = Math.max(1, Number(item.system?.qtd ?? 1));
  const qtd = cfg.estoqueInfinito ? Math.max(1, Math.floor(Number(quantidade || 1))) : Math.max(1, Math.min(qtdDisp, Math.floor(Number(quantidade || 1))));
  const precoUnit = calcularPrecoLojaT20(item.system?.preco || 0, {
    operacao: "comprar",
    multiplicador: Number(cfg.multiplicadorCompra ?? 1.0),
  });
  const precoTotal = Math.round(precoUnit * qtd * 10) / 10;

  const pgto = calcularTrocoRealistaT20(_lerCarteiraAtor(compradorActor), precoTotal);
  if (!pgto.ok) return pgto;

  await compradorActor.update(_patchCarteiraAtor(pgto.novoSaldo));

  const saldoMercTC = converterParaTC(_lerCarteiraAtor(mercadorActor)) + pgto.custoTC;
  await mercadorActor.update(_patchCarteiraAtor(decomporDeTC(saldoMercTC)));

  const obj = typeof item.toObject === "function" ? item.toObject() : JSON.parse(JSON.stringify(item));
  delete obj._id;
  if (obj.system) obj.system.qtd = qtd;
  await compradorActor.createEmbeddedDocuments("Item", [obj]);

  if (!cfg.estoqueInfinito) {
    if (qtd >= qtdDisp) {
      await mercadorActor.deleteEmbeddedDocuments("Item", [item.id || item._id]);
    } else {
      await mercadorActor.updateEmbeddedDocuments("Item", [{ _id: item.id || item._id, "system.qtd": qtdDisp - qtd }]);
    }
  }

  return { ok: true, itemNome: item.name, qtd, precoTotal, novoSaldo: pgto.novoSaldo };
}

export const TIPOS_ITENS_NEGOCIAVEIS_T20 = new Set(["arma", "equipamento", "consumivel", "tesouro"]);

/**
 * Executa venda de item de um Personagem para um Mercador (padrão T20: 50% do preço).
 * Remove/decrementa da ficha do vendedor, adiciona (ou soma `qtd` se já existir) ao estoque do mercador
 * e debita o caixa do mercador quando a comunidade não tiver caixa ilimitado.
 */
export async function executarVendaLojaT20(mercadorActor, vendedorActor, itemId, quantidade = 1, opcoes = {}) {
  if (!mercadorActor || !vendedorActor) return { ok: false, motivo: "Mercador ou vendedor ausente." };
  if (_mesmoAtor(mercadorActor, vendedorActor)) {
    return { ok: false, motivo: "Um personagem não pode vender ou comprar de si mesmo." };
  }
  const cfg = _lerFlagItemPile(mercadorActor) || {};
  const item = vendedorActor.items?.get?.(itemId) || (Array.isArray(vendedorActor.items) ? vendedorActor.items.find((i) => i.id === itemId || i._id === itemId) : null);
  if (!item) return { ok: false, motivo: "Item não encontrado no inventário." };

  const qtdDisp = Math.max(1, Number(item.system?.qtd ?? 1));
  const qtd = Math.max(1, Math.min(qtdDisp, Math.floor(Number(quantidade || 1))));
  const precoUnit = calcularPrecoLojaT20(item.system?.preco || 0, {
    operacao: "vender",
    multiplicador: Number(cfg.multiplicadorVenda ?? 0.5),
  });
  const totalGanhoTC = Math.round(precoUnit * qtd * 10);

  const regraCom = obterRegraComunidadeT20(cfg.comunidade || "vila");
  const caixaIlimitado = Boolean(cfg.caixaIlimitado || regraCom.caixaIlimitado);
  const checarCaixa = opcoes.checarCaixa !== false && !caixaIlimitado;

  if (checarCaixa) {
    const saldoMercTC = converterParaTC(_lerCarteiraAtor(mercadorActor));
    if (saldoMercTC < totalGanhoTC) {
      return {
        ok: false,
        motivo: `O lojista não possui saldo suficiente em caixa (precisa de T$ ${(totalGanhoTC / 10).toFixed(1)}, possui T$ ${(saldoMercTC / 10).toFixed(1)}).`,
      };
    }
    if (typeof mercadorActor.update === "function") {
      await mercadorActor.update(_patchCarteiraAtor(decomporDeTC(saldoMercTC - totalGanhoTC)));
    }
  }

  const novoSaldoVendedor = decomporDeTC(converterParaTC(_lerCarteiraAtor(vendedorActor)) + totalGanhoTC);
  await vendedorActor.update(_patchCarteiraAtor(novoSaldoVendedor));

  // Transfere item para a ficha do lojista (somando qtd se já existir item com mesmo nome normalizado)
  const itensMerc = mercadorActor.items?.contents || (Array.isArray(mercadorActor.items) ? mercadorActor.items : []);
  const nomeNorm = _normalizarTextoBusca(item.name);
  const existenteMerc = itensMerc.find((it) => _normalizarTextoBusca(it?.name) === nomeNorm && it?.type === item.type);
  if (existenteMerc && typeof mercadorActor.updateEmbeddedDocuments === "function") {
    const qtdAtualMerc = Math.max(1, Number(existenteMerc.system?.qtd ?? 1));
    await mercadorActor.updateEmbeddedDocuments("Item", [
      { _id: existenteMerc.id || existenteMerc._id, "system.qtd": qtdAtualMerc + qtd },
    ]);
  } else if (typeof mercadorActor.createEmbeddedDocuments === "function") {
    const obj = typeof item.toObject === "function" ? item.toObject() : JSON.parse(JSON.stringify(item));
    delete obj._id;
    if (obj.system) obj.system.qtd = qtd;
    await mercadorActor.createEmbeddedDocuments("Item", [obj]);
  }

  if (qtd >= qtdDisp) {
    await vendedorActor.deleteEmbeddedDocuments("Item", [item.id || item._id]);
  } else {
    await vendedorActor.updateEmbeddedDocuments("Item", [{ _id: item.id || item._id, "system.qtd": qtdDisp - qtd }]);
  }

  return { ok: true, itemNome: item.name, qtd, valorRecebidoTS: totalGanhoTC / 10, novoSaldo: novoSaldoVendedor };
}

/**
 * Contrata um Serviço da Loja: desconta T$ do jogador, credita caixa do mercador e,
 * se `adicionaItem === true`, cria comprovante na ficha do jogador.
 */
export async function executarContratacaoServicoT20(mercadorActor, compradorActor, servicoId) {
  if (!mercadorActor || !compradorActor) return { ok: false, motivo: "Mercador ou comprador ausente." };
  if (_mesmoAtor(mercadorActor, compradorActor)) {
    return { ok: false, motivo: "Um personagem não pode contratar serviços de si mesmo." };
  }
  const cfg = _lerFlagItemPile(mercadorActor) || {};
  const servicos = normalizarCatalogoServicos(cfg.servicosLoja || []);
  const srv = servicos.find((s) => s.id === servicoId);
  if (!srv) return { ok: false, motivo: "Serviço não encontrado no catálogo desta loja." };

  const pgto = calcularTrocoRealistaT20(_lerCarteiraAtor(compradorActor), srv.precoTS);
  if (!pgto.ok) return pgto;

  await compradorActor.update(_patchCarteiraAtor(pgto.novoSaldo));
  if (typeof mercadorActor.update === "function") {
    const saldoMercTC = converterParaTC(_lerCarteiraAtor(mercadorActor)) + pgto.custoTC;
    await mercadorActor.update(_patchCarteiraAtor(decomporDeTC(saldoMercTC)));
  }

  let adicionouItem = false;
  if (srv.adicionaItem && typeof compradorActor.createEmbeddedDocuments === "function") {
    const doc = criarItemComprovanteServico(srv, mercadorActor.name);
    if (doc) {
      await compradorActor.createEmbeddedDocuments("Item", [doc]);
      adicionouItem = true;
    }
  }

  return {
    ok: true,
    servicoNome: srv.nome,
    precoTS: srv.precoTS,
    adicionouItem,
    novoSaldo: pgto.novoSaldo,
  };
}

/**
 * Compra um Animal/Montaria ou contrata um Mercenário: desconta T$ do jogador,
 * credita caixa do mercador e adiciona automaticamente o item/parceiro na ficha do jogador.
 */
export async function executarCompraAnimalOuMercenarioT20(mercadorActor, compradorActor, entradaId) {
  if (!mercadorActor || !compradorActor) return { ok: false, motivo: "Mercador ou comprador ausente." };
  if (_mesmoAtor(mercadorActor, compradorActor)) {
    return { ok: false, motivo: "Um personagem não pode comprar de si mesmo." };
  }
  const cfg = _lerFlagItemPile(mercadorActor) || {};
  const lista = normalizarCatalogoAnimaisMercenarios(cfg.animaisMercenariosLoja || []);
  const entrada = lista.find((a) => a.id === entradaId);
  if (!entrada) return { ok: false, motivo: "Animal ou mercenário não encontrado no catálogo desta loja." };

  const pgto = calcularTrocoRealistaT20(_lerCarteiraAtor(compradorActor), entrada.precoTS);
  if (!pgto.ok) return pgto;

  await compradorActor.update(_patchCarteiraAtor(pgto.novoSaldo));
  if (typeof mercadorActor.update === "function") {
    const saldoMercTC = converterParaTC(_lerCarteiraAtor(mercadorActor)) + pgto.custoTC;
    await mercadorActor.update(_patchCarteiraAtor(decomporDeTC(saldoMercTC)));
  }

  const itemDoc = criarItemFichaDeAnimalOuMercenario(entrada);
  if (itemDoc && typeof compradorActor.createEmbeddedDocuments === "function") {
    await compradorActor.createEmbeddedDocuments("Item", [itemDoc]);
  }

  return {
    ok: true,
    nome: entrada.nome,
    categoria: entrada.categoria,
    itemType: itemDoc?.type || entrada.itemType,
    precoTS: entrada.precoTS,
    novoSaldo: pgto.novoSaldo,
  };
}

/**
 * Player Lojista deposita item do próprio inventário no Baú da Loja respeitando o limite de espaços do Rank.
 */
export async function executarDepositoPlayerLojistaT20(
  lojaActor,
  playerActor,
  itemId,
  { quantidade = 1, precoVendaTS = null, userId = "" } = {}
) {
  if (!lojaActor || !playerActor) return { ok: false, motivo: "Loja ou jogador ausente." };
  const cfg = _lerFlagItemPile(lojaActor) || {};
  const cfgPL = normalizarConfigPlayerLojista(cfg.playerLojista);
  if (!ehUsuarioPlayerLojista(cfgPL, { actorId: playerActor.id, userId })) {
    return { ok: false, motivo: "Apenas o Player Lojista designado pode abastecer o Baú desta Loja." };
  }

  const item =
    playerActor.items?.get?.(itemId) ||
    (Array.isArray(playerActor.items) ? playerActor.items.find((i) => i.id === itemId || i._id === itemId) : null);
  if (!item) return { ok: false, motivo: "Item não encontrado no seu inventário." };

  const qtdDisp = Math.max(1, Number(item.system?.qtd ?? 1));
  const qtd = Math.max(1, Math.min(qtdDisp, Math.floor(Number(quantidade || 1))));
  const itensLoja = lojaActor.items?.contents || (Array.isArray(lojaActor.items) ? lojaActor.items : []);
  const espacosAtuais = calcularEspacosOcupadosBauLoja(itensLoja);
  const validacao = validarDepositoBauLoja({
    espacosAtuais,
    espacosItem: Number(item.system?.espacos ?? 1),
    quantidade: qtd,
    rankBau: cfgPL.rankBau,
    capacidadeCustom: cfgPL.capacidadeCustom,
  });
  if (!validacao.ok) return validacao;

  const obj = typeof item.toObject === "function" ? item.toObject() : JSON.parse(JSON.stringify(item));
  delete obj._id;
  obj.system = obj.system || {};
  obj.system.qtd = qtd;
  if (precoVendaTS !== null && precoVendaTS !== undefined && Number(precoVendaTS) >= 0) {
    obj.system.preco = Math.round(Number(precoVendaTS) * 10) / 10;
  }

  await lojaActor.createEmbeddedDocuments("Item", [obj]);
  if (qtd >= qtdDisp) {
    await playerActor.deleteEmbeddedDocuments("Item", [item.id || item._id]);
  } else {
    await playerActor.updateEmbeddedDocuments("Item", [{ _id: item.id || item._id, "system.qtd": qtdDisp - qtd }]);
  }

  return {
    ok: true,
    itemNome: item.name,
    qtd,
    precoTS: obj.system.preco ?? 0,
    espacosFinal: validacao.espacosFinal,
    capacidade: validacao.capacidade,
  };
}

/**
 * Player Lojista retira item do Baú da Loja de volta para sua ficha.
 */
export async function executarRetiradaPlayerLojistaT20(lojaActor, playerActor, itemId, { quantidade = 1, userId = "" } = {}) {
  if (!lojaActor || !playerActor) return { ok: false, motivo: "Loja ou jogador ausente." };
  const cfg = _lerFlagItemPile(lojaActor) || {};
  const cfgPL = normalizarConfigPlayerLojista(cfg.playerLojista);
  if (!ehUsuarioPlayerLojista(cfgPL, { actorId: playerActor.id, userId })) {
    return { ok: false, motivo: "Apenas o Player Lojista designado pode retirar itens do Baú desta Loja." };
  }
  return await executarSaquePilhaT20(lojaActor, playerActor, itemId, quantidade);
}

/**
 * Player Lojista saca todo o saldo acumulado no caixa da sua loja para a própria ficha.
 */
export async function executarSaqueSaldoPlayerLojistaT20(lojaActor, playerActor, { userId = "" } = {}) {
  if (!lojaActor || !playerActor) return { ok: false, motivo: "Loja ou jogador ausente." };
  const cfg = _lerFlagItemPile(lojaActor) || {};
  const cfgPL = normalizarConfigPlayerLojista(cfg.playerLojista);
  if (!ehUsuarioPlayerLojista(cfgPL, { actorId: playerActor.id, userId })) {
    return { ok: false, motivo: "Apenas o Player Lojista designado pode sacar o saldo desta Loja." };
  }
  const saldoLojaTC = converterParaTC(_lerCarteiraAtor(lojaActor));
  if (saldoLojaTC <= 0) return { ok: false, motivo: "Não há saldo acumulado na loja para sacar." };

  const novoSaldoPlayer = decomporDeTC(converterParaTC(_lerCarteiraAtor(playerActor)) + saldoLojaTC);
  await playerActor.update(_patchCarteiraAtor(novoSaldoPlayer));
  await lojaActor.update(_patchCarteiraAtor({ to: 0, ts: 0, tc: 0 }));
  return { ok: true, sacado: decomporDeTC(saldoLojaTC), novoSaldo: novoSaldoPlayer };
}

/**
 * Executa troca bidirecional atômica SOMENTE quando ambos os lados aceitaram (`validarConclusaoTroca`).
 * Valida saldos e itens de ambos os personagens ANTES de efetuar qualquer alteração.
 */
export async function executarTrocaBidirecionalT20(origemActor, destinoActor, proposta) {
  const chk = validarConclusaoTroca(proposta);
  if (!chk.ok) return chk;
  if (!origemActor || !destinoActor) return { ok: false, motivo: "Participantes da troca não encontrados." };

  const oferta = proposta.oferta || {};
  const pedido = proposta.pedido || {};

  // Pré-validações atômicas (sem mutação)
  if (Number(oferta.moedasTS || 0) > 0) {
    const pgtoO = calcularTrocoRealistaT20(_lerCarteiraAtor(origemActor), Number(oferta.moedasTS));
    if (!pgtoO.ok) return { ok: false, motivo: `${origemActor.name}: ${pgtoO.motivo}` };
  }
  if (Number(pedido.moedasTS || 0) > 0) {
    const pgtoD = calcularTrocoRealistaT20(_lerCarteiraAtor(destinoActor), Number(pedido.moedasTS));
    if (!pgtoD.ok) return { ok: false, motivo: `${destinoActor.name}: ${pgtoD.motivo}` };
  }

  const buscarItem = (actor, itemId) =>
    actor.items?.get?.(itemId) ||
    (Array.isArray(actor.items) ? actor.items.find((i) => i.id === itemId || i._id === itemId) : null);

  if (oferta.itemId && !buscarItem(origemActor, oferta.itemId)) {
    return { ok: false, motivo: `Item ofertado não foi encontrado em ${origemActor.name}.` };
  }
  if (pedido.itemId && !buscarItem(destinoActor, pedido.itemId)) {
    return { ok: false, motivo: `Item pedido não foi encontrado em ${destinoActor.name}.` };
  }

  const partesOrigem = [];
  const partesDestino = [];

  if (Number(oferta.moedasTS || 0) > 0 || oferta.itemId) {
    const r1 = await executarTrocaEntreAtoresT20(origemActor, destinoActor, {
      itemId: oferta.itemId || null,
      quantidade: oferta.qtd || 1,
      moedasTS: Number(oferta.moedasTS || 0),
    });
    if (!r1.ok) return r1;
    if (r1.resumo) partesOrigem.push(r1.resumo);
  }

  if (Number(pedido.moedasTS || 0) > 0 || pedido.itemId) {
    const r2 = await executarTrocaEntreAtoresT20(destinoActor, origemActor, {
      itemId: pedido.itemId || null,
      quantidade: pedido.qtd || 1,
      moedasTS: Number(pedido.moedasTS || 0),
    });
    if (!r2.ok) return r2;
    if (r2.resumo) partesDestino.push(r2.resumo);
  }

  const resumoFinal = [
    partesOrigem.length ? `(${origemActor.name} enviou: ${partesOrigem.join(" + ")})` : "",
    partesDestino.length ? `(${destinoActor.name} enviou: ${partesDestino.join(" + ")})` : "",
  ]
    .filter(Boolean)
    .join(" ⇄ ");

  return { ok: true, resumo: resumoFinal || "troca concluída" };
}

/**
 * Executa troca direta de item ou moedas entre dois personagens.
 */
export async function executarTrocaEntreAtoresT20(origemActor, destinoActor, { itemId = null, quantidade = 1, moedasTS = 0 } = {}) {
  if (!origemActor || !destinoActor) return { ok: false, motivo: "Origem ou destino ausente." };
  const resumo = [];

  if (Number(moedasTS || 0) > 0) {
    const pgto = calcularTrocoRealistaT20(_lerCarteiraAtor(origemActor), Number(moedasTS));
    if (!pgto.ok) return pgto;
    await origemActor.update(_patchCarteiraAtor(pgto.novoSaldo));
    const destTC = converterParaTC(_lerCarteiraAtor(destinoActor)) + pgto.custoTC;
    await destinoActor.update(_patchCarteiraAtor(decomporDeTC(destTC)));
    resumo.push(`T$ ${Number(moedasTS).toFixed(1)}`);
  }

  if (itemId) {
    const resItem = await executarSaquePilhaT20(origemActor, destinoActor, itemId, quantidade);
    if (!resItem.ok) return resItem;
    resumo.push(`${resItem.qtd}× ${resItem.itemNome}`);
  }

  return { ok: true, resumo: resumo.join(" + ") };
}

async function _enviarLogLojaChat({ acao, playerNome, alvoNome, itemNome = "", quantidade = 1, valorFormatado = "", resumo = "" }) {
  if (!globalThis.ChatMessage?.create) return;
  const texto = formatarMensagemLogLoja({ acao, playerNome, alvoNome, itemNome, quantidade, valorFormatado, resumo });
  await globalThis.ChatMessage.create({
    content: `<div class="parasita-chat-card">${escapeHtml(texto)}</div>`,
  });
}

/**
 * Registra o handler de socket GM-relayed para que jogadores interajam com Baús/Mercadores sem ser Owner.
 */
export function registrarSocketItemPilesT20() {
  registrarHandlerSocket("itemPileAction", async (payload = {}, meta = {}) => {
    if (!globalThis.game?.user?.isGM) return;
    const { acao, origemId, destinoId, itemId, quantidade, moedasTS, servicoId, entradaId, precoVendaTS, proposta, propostaId, actorId, aceitar } = payload;

    // Ações de Troca 2-Way (Consentimento Mútuo)
    if (acao === "proporTroca" && proposta) {
      const lista = lerTrocasPendentesT20();
      lista.push(proposta);
      await salvarTrocasPendentesT20(lista);
      if (globalThis.ChatMessage?.create) {
        await globalThis.ChatMessage.create({
          content: `<div class="parasita-chat-card"><i class="fa-solid fa-handshake"></i> <strong>Proposta de Troca:</strong> ${escapeHtml(proposta.origemNome)} propôs uma troca com ${escapeHtml(proposta.destinoNome)}. Abra a aba <strong>Troca</strong> para aceitar ou recusar.</div>`,
        });
      }
      return;
    }

    if (acao === "responderTroca" && propostaId) {
      const lista = lerTrocasPendentesT20();
      const idx = lista.findIndex((p) => p.id === propostaId);
      if (idx < 0) return;
      const resp = responderPropostaTroca(lista[idx], { actorId, aceitar: Boolean(aceitar) });
      if (!resp.ok) return;
      let atualizada = resp.proposta;
      if (resp.prontaParaConcluir) {
        const origAt = globalThis.game.actors?.get(atualizada.origemActorId);
        const destAt = globalThis.game.actors?.get(atualizada.destinoActorId);
        const exec = await executarTrocaBidirecionalT20(origAt, destAt, atualizada);
        if (exec.ok) {
          atualizada = { ...atualizada, status: "concluida" };
          await _enviarLogLojaChat({
            acao: "troca",
            playerNome: origAt.name,
            alvoNome: destAt.name,
            resumo: exec.resumo,
          });
        } else {
          atualizada = { ...atualizada, status: "erro", motivoErro: exec.motivo };
        }
      }
      lista[idx] = atualizada;
      await salvarTrocasPendentesT20(lista);
      return;
    }

    const origem = globalThis.game.actors?.get(origemId);
    const destino = globalThis.game.actors?.get(destinoId);
    if (!origem || !destino) return;

    const acaoLoja =
      acao === "comprar" ||
      acao === "vender" ||
      acao === "furtar" ||
      acao === "contratarServico" ||
      acao === "comprarAnimalMercenario";
    if (acaoLoja && !obterEstadoLojaAtiva()) return;
    if (acao === "furtar") {
      if (!podeRoubarNaLoja(destino)) return;
      if (!listarLojasAtivas([origem]).length) return;
    }

    let res = { ok: false };
    if (acao === "saquear") res = await executarSaquePilhaT20(origem, destino, itemId, quantidade);
    else if (acao === "depositar") res = await executarSaquePilhaT20(destino, origem, itemId, quantidade);
    else if (acao === "comprar") res = await executarCompraLojaT20(origem, destino, itemId, quantidade);
    else if (acao === "vender") res = await executarVendaLojaT20(origem, destino, itemId, quantidade);
    else if (acao === "furtar") res = await executarSaquePilhaT20(origem, destino, itemId, quantidade);
    else if (acao === "trocar") res = await executarTrocaEntreAtoresT20(origem, destino, { itemId, quantidade, moedasTS });
    else if (acao === "contratarServico") res = await executarContratacaoServicoT20(origem, destino, servicoId);
    else if (acao === "comprarAnimalMercenario") res = await executarCompraAnimalOuMercenarioT20(origem, destino, entradaId);
    else if (acao === "depositarBauLoja") {
      res = await executarDepositoPlayerLojistaT20(origem, destino, itemId, {
        quantidade,
        precoVendaTS,
        userId: meta?.userId || "",
      });
    } else if (acao === "retirarBauLoja") {
      res = await executarRetiradaPlayerLojistaT20(origem, destino, itemId, {
        quantidade,
        userId: meta?.userId || "",
      });
    } else if (acao === "sacarSaldoLoja") {
      res = await executarSaqueSaldoPlayerLojistaT20(origem, destino, { userId: meta?.userId || "" });
    } else if (acao === "atualizarPrecoBauLoja") {
      const cfg = _lerFlagItemPile(origem) || {};
      if (ehUsuarioPlayerLojista(cfg.playerLojista, { actorId: destino.id, userId: meta?.userId || "" })) {
        await origem.updateEmbeddedDocuments("Item", [{ _id: itemId, "system.preco": Math.max(0, Number(precoVendaTS || 0)) }]);
        res = { ok: true };
      }
    }

    if (res.ok) {
      if (acao === "contratarServico") {
        await _enviarLogLojaChat({
          acao: "servico",
          playerNome: destino.name,
          alvoNome: origem.name,
          itemNome: res.servicoNome,
          valorFormatado: `T$ ${res.precoTS}`,
        });
        return;
      }
      if (acao === "comprarAnimalMercenario") {
        await _enviarLogLojaChat({
          acao: "animal_mercenario",
          playerNome: destino.name,
          alvoNome: origem.name,
          itemNome: res.nome,
          valorFormatado: `T$ ${res.precoTS}`,
        });
        return;
      }
      const valorFmt =
        acao === "comprar"
          ? `T$ ${res.precoTotal}`
          : acao === "vender"
            ? `T$ ${res.valorRecebidoTS}`
            : "";
      if (["comprar", "vender", "trocar", "furtar"].includes(acao)) {
        await _enviarLogLojaChat({
          acao: acao === "comprar" ? "compra" : acao === "vender" ? "venda" : acao === "trocar" ? "troca" : acao,
          playerNome: acao === "trocar" ? origem.name : destino.name,
          alvoNome: acao === "trocar" ? destino.name : origem.name,
          itemNome: res.itemNome || "",
          quantidade: res.qtd || 1,
          valorFormatado: valorFmt,
          resumo: res.resumo || "",
        });
      }
    }
  });
}

function _resolverModoEAbaInicial(options = {}) {
  const modoRaw = String(options?.modoJanela || "").trim().toLowerCase();
  const abaRaw = String(options?.abaInicial || "").trim().toLowerCase();
  if (modoRaw === "loja") {
    return {
      modoJanela: "loja",
      abaAtiva: abaRaw === "roubo" ? "roubo" : "loja",
      subAbaLoja: abaRaw === "roubo" ? "roubo" : "estoque",
    };
  }
  if (modoRaw === "bau_troca") {
    return {
      modoJanela: "bau_troca",
      abaAtiva: abaRaw === "troca" ? "troca" : "bau",
      subAbaLoja: "estoque",
    };
  }
  if (abaRaw === "bau" || abaRaw === "troca") {
    return {
      modoJanela: "bau_troca",
      abaAtiva: abaRaw,
      subAbaLoja: "estoque",
    };
  }
  if (abaRaw === "loja" || abaRaw === "roubo") {
    return {
      modoJanela: "loja",
      abaAtiva: abaRaw,
      subAbaLoja: abaRaw === "roubo" ? "roubo" : "estoque",
    };
  }
  return {
    modoJanela: "completo",
    abaAtiva: "loja",
    subAbaLoja: "estoque",
  };
}

export class ParasitaItemPileApp extends _BaseApp {
  static DEFAULT_OPTIONS = {
    id: "parasita-item-pile",
    classes: ["parasita-aleatorio", "parasita-item-pile"],
    tag: "section",
    window: {
      title: "ParasitaAleatório — Pilha de Loot, Loja & Troca T20",
      icon: "fas fa-coins",
      resizable: true,
    },
    position: { width: 740, height: 680 },
    actions: {
      trocarAbaPrincipal: ParasitaItemPileApp._onTrocarAbaPrincipal,
      trocarSubAbaLoja: ParasitaItemPileApp._onTrocarSubAbaLoja,
      alternarLojaCampanha: ParasitaItemPileApp._onAlternarLojaCampanha,
      alternarAtivoMercador: ParasitaItemPileApp._onAlternarAtivoMercador,
      aplicarRegrasComunidadeLoja: ParasitaItemPileApp._onAplicarRegrasComunidadeLoja,
      aplicarEspecialidadeLoja: ParasitaItemPileApp._onAplicarEspecialidadeLoja,
      popularEstoqueEspecialidade: ParasitaItemPileApp._onPopularEstoqueEspecialidade,
      buscarCatalogoGM: ParasitaItemPileApp._onBuscarCatalogoGM,
      adicionarItemCatalogoGM: ParasitaItemPileApp._onAdicionarItemCatalogoGM,
      criarItemRapidoEstoqueGM: ParasitaItemPileApp._onCriarItemRapidoEstoqueGM,
      removerItemEstoqueGM: ParasitaItemPileApp._onRemoverItemEstoqueGM,
      carregarPresetsServicos: ParasitaItemPileApp._onCarregarPresetsServicos,
      adicionarServicoLoja: ParasitaItemPileApp._onAdicionarServicoLoja,
      removerServicoLoja: ParasitaItemPileApp._onRemoverServicoLoja,
      contratarServico: ParasitaItemPileApp._onContratarServico,
      carregarPresetsAnimais: ParasitaItemPileApp._onCarregarPresetsAnimais,
      adicionarAnimalMercenarioLoja: ParasitaItemPileApp._onAdicionarAnimalMercenarioLoja,
      removerAnimalMercenarioLoja: ParasitaItemPileApp._onRemoverAnimalMercenarioLoja,
      comprarAnimalMercenario: ParasitaItemPileApp._onComprarAnimalMercenario,
      salvarConfigPlayerLojista: ParasitaItemPileApp._onSalvarConfigPlayerLojista,
      depositarBauLojaPlayer: ParasitaItemPileApp._onDepositarBauLojaPlayer,
      retirarBauLojaPlayer: ParasitaItemPileApp._onRetirarBauLojaPlayer,
      atualizarPrecoBauLojaPlayer: ParasitaItemPileApp._onAtualizarPrecoBauLojaPlayer,
      sacarSaldoLojaPlayer: ParasitaItemPileApp._onSacarSaldoLojaPlayer,
      filtrarCategoriaLoja: ParasitaItemPileApp._onFiltrarCategoriaLoja,
      alternarModoPilha: ParasitaItemPileApp._onAlternarModoPilha,
      ativarModoPilha: ParasitaItemPileApp._onAtivarModoPilha,
      ativarModoMercador: ParasitaItemPileApp._onAtivarModoMercador,
      salvarConfigPilha: ParasitaItemPileApp._onSalvarConfigPilha,
      salvarConfigLoja: ParasitaItemPileApp._onSalvarConfigLoja,
      criarFichaPilhaOuLoja: ParasitaItemPileApp._onCriarFichaPilhaOuLoja,
      saquearItem: ParasitaItemPileApp._onSaquearItem,
      depositarItem: ParasitaItemPileApp._onDepositarItem,
      comprarItem: ParasitaItemPileApp._onComprarItem,
      venderItem: ParasitaItemPileApp._onVenderItem,
      furtarItem: ParasitaItemPileApp._onFurtarItem,
      dividirMoedasBau: ParasitaItemPileApp._onDividirMoedasBau,
      executarTrocaUI: ParasitaItemPileApp._onExecutarTrocaUI,
      proporTroca2Way: ParasitaItemPileApp._onProporTroca2Way,
      aceitarTroca2Way: ParasitaItemPileApp._onAceitarTroca2Way,
      recusarTroca2Way: ParasitaItemPileApp._onRecusarTroca2Way,
    },
  };

  static PARTS = {
    body: {
      template: `modules/${MODULE_ID}/parasita_aleatorio/templates/item-pile-t20.hbs`,
      scrollable: [".parasita-scroll"],
    },
  };

  constructor(alvoActor = null, compradorActor = null, options = {}) {
    super(options);
    const { modoJanela, abaAtiva, subAbaLoja } = _resolverModoEAbaInicial(options);
    this.modoJanela = modoJanela;
    this.abaAtiva = abaAtiva;
    this._subAbaLoja = subAbaLoja;
    this.alvoActor = resolverAtorAlvoItemPile(alvoActor);
    const todos = globalThis.game?.actors?.contents || [];
    this.compradorActor =
      compradorActor ||
      globalThis.game?.user?.character ||
      todos.find((a) => a.type === "character" && a.isOwner) ||
      todos.find((a) => a.type === "character") ||
      null;
    this._acordeoes = {};
    this._categoriaLoja = "todas";
    this._buscaLoja = "";
    this._buscaCatalogoGM = "";
    this._resultadosCatalogoGM = [];
    this._subdivisaoPopular = "todas";
    this._trocaDestinoSelId = "";
  }

  async _prepareContext() {
    const todosAtores = globalThis.game?.actors?.contents || [];
    const ehGM = Boolean(globalThis.game?.user?.isGM);
    const userIdAtual = String(globalThis.game?.user?.id || "");
    if (this.alvoActor?.id && globalThis.game?.actors?.get) {
      this.alvoActor = globalThis.game.actors.get(this.alvoActor.id) || this.alvoActor;
    }
    if (this.compradorActor?.id && globalThis.game?.actors?.get) {
      this.compradorActor = globalThis.game.actors.get(this.compradorActor.id) || this.compradorActor;
    }

    const recursosGrupo = obterRecursosGrupoParaJogador(this.compradorActor);
    const lojaAtiva = recursosGrupo.lojaAtiva;
    const temBauGrupo = ehGM || recursosGrupo.temBauGrupo;
    const lojasAtivas = listarLojasAtivas(todosAtores, {
      excluirActorId: this.compradorActor?.id || null,
    });
    const bauGrupoActor = recursosGrupo.temBauGrupo
      ? todosAtores.find((a) => a.id === recursosGrupo.bauActorId) || null
      : null;

    let atoresPermitidos;
    if (ehGM) {
      atoresPermitidos = todosAtores.filter((a) => ["simple", "npc", "character"].includes(a.type));
    } else {
      const mapa = new Map();
      if (bauGrupoActor) mapa.set(bauGrupoActor.id, bauGrupoActor);
      // Inclui também lojas onde o jogador é Player Lojista (mesmo que lojaAtiva esteja off para gestão)
      for (const a of todosAtores) {
        const fl = _lerFlagItemPile(a);
        if (fl?.modo === "mercador" && ehUsuarioPlayerLojista(fl.playerLojista, { userId: userIdAtual, actorId: this.compradorActor?.id })) {
          mapa.set(a.id, a);
        }
      }
      if (lojaAtiva) {
        for (const loja of lojasAtivas) mapa.set(loja.id, loja);
      }
      atoresPermitidos = Array.from(mapa.values());
      if (this.alvoActor && !mapa.has(this.alvoActor.id)) {
        const padrao = lojaAtiva
          ? obterLojistaPadrao(todosAtores, { excluirActorId: this.compradorActor?.id || null })
          : null;
        this.alvoActor = (padrao && mapa.has(padrao.id) ? padrao : atoresPermitidos[0]) || null;
      } else if (!this.alvoActor && atoresPermitidos.length) {
        const padrao = lojaAtiva
          ? obterLojistaPadrao(todosAtores, { excluirActorId: this.compradorActor?.id || null })
          : null;
        this.alvoActor = (padrao && mapa.has(padrao.id) ? padrao : atoresPermitidos[0]) || null;
      }
    }

    // No modo Baú/Troca, se existir um Baú do Grupo e o alvo atual for mercador, prioriza o Baú para Players
    if (this.modoJanela === "bau_troca" && bauGrupoActor && !ehGM) {
      this.alvoActor = bauGrupoActor;
    }

    const cfgRaw = _lerFlagItemPile(this.alvoActor) || {};
    const comunidadeAtual = obterRegraComunidadeT20(cfgRaw.comunidade || "vila");
    const especialidadeAtual = obterEspecialidadeLojaT20(cfgRaw.tipoLoja || "livre");
    const playerLojistaCfg = normalizarConfigPlayerLojista(cfgRaw.playerLojista);
    const servicosLoja = normalizarCatalogoServicos(cfgRaw.servicosLoja || []);
    const animaisMercenariosLoja = normalizarCatalogoAnimaisMercenarios(cfgRaw.animaisMercenariosLoja || []);

    const cfg = {
      ativo: cfgRaw.ativo !== undefined ? Boolean(cfgRaw.ativo) : false,
      modo: cfgRaw.modo === "mercador" ? "mercador" : "pilha",
      multiplicadorCompra: Number(cfgRaw.multiplicadorCompra ?? 1.0),
      multiplicadorVenda: Number(cfgRaw.multiplicadorVenda ?? 0.5),
      estoqueInfinito: Boolean(cfgRaw.estoqueInfinito ?? false),
      permitirDeposito: Boolean(cfgRaw.permitirDeposito ?? true),
      visivelJogadores: Boolean(cfgRaw.visivelJogadores ?? true),
      ehPadrao: Boolean(cfgRaw.ehPadrao ?? false),
      revelarSaldo: Boolean(cfgRaw.revelarSaldo ?? false),
      comunidade: comunidadeAtual.id,
      caixaIlimitado: Boolean(cfgRaw.caixaIlimitado ?? comunidadeAtual.caixaIlimitado),
      tipoLoja: especialidadeAtual.id,
      nomeLojista: String(cfgRaw.nomeLojista || ""),
      usarPrefixoOficio: cfgRaw.usarPrefixoOficio !== undefined ? Boolean(cfgRaw.usarPrefixoOficio) : true,
      servicosLoja,
      animaisMercenariosLoja,
      playerLojista: playerLojistaCfg,
    };
    const ehMercador = cfg.modo === "mercador";
    const mercadorAtivo = ehMercador && cfg.ativo;
    const ehPlayerLojistaAtual = Boolean(
      ehMercador &&
        ehUsuarioPlayerLojista(playerLojistaCfg, {
          userId: userIdAtual,
          actorId: this.compradorActor?.id || "",
        })
    );

    const fichasCompat = atoresPermitidos
      .map((a) => {
        const f = _lerFlagItemPile(a);
        let tag = ` [${a.type}]`;
        if (bauGrupoActor && a.id === bauGrupoActor.id) tag = " [Baú do Grupo]";
        else if (f?.modo === "mercador") {
          const padTag = f.ehPadrao ? " ★" : "";
          const plTag = f.playerLojista?.ativo ? " 👤" : "";
          tag = f.ativo !== false ? ` [Loja Ativa${padTag}${plTag}]` : " [Loja Inativa]";
        } else if (f?.ativo) tag = " [Baú]";
        return {
          id: a.id,
          name: `${a.name}${tag}`,
          selected: a.id === this.alvoActor?.id,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

    const pjsCompradores = todosAtores
      .filter((a) => a.type === "character" && (ehGM || a.isOwner))
      .map((a) => ({
        id: a.id,
        name: a.name,
        selected: a.id === this.compradorActor?.id,
      }));

    const todosPJsMundo = todosAtores
      .filter((a) => a.type === "character")
      .map((a) => ({
        id: a.id,
        name: a.name,
        selected: a.id === playerLojistaCfg.actorId,
      }));

    const itensAlvoRaw = this.alvoActor?.items?.contents || (Array.isArray(this.alvoActor?.items) ? this.alvoActor.items : []);
    const itensAlvo = itensAlvoRaw
      .filter((it) => TIPOS_ITENS_NEGOCIAVEIS_T20.has(it.type))
      .map((it) => {
        const precoBase = Number(it.system?.preco || 0);
        const preco = calcularPrecoLojaT20(precoBase, { operacao: "comprar", multiplicador: cfg.multiplicadorCompra });
        const categoria = classificarCategoriaItemLoja(it);
        return {
          id: it.id,
          name: it.name,
          img: it.img || "icons/svg/item-bag.svg",
          qtd: Number(it.system?.qtd ?? 1),
          espacos: Number(it.system?.espacos ?? 1),
          precoBase,
          preco,
          precoCompraLabel: `T$ ${preco}`,
          categoria,
          categoriaLabel: CATEGORIAS_LOJA_ROTULOS[categoria] || "Equipamentos",
        };
      });
    const itensLojaFiltrados = filtrarItensLojaPorCategoria(itensAlvo, this._categoriaLoja, this._buscaLoja);
    const categoriasLoja = Object.entries(CATEGORIAS_LOJA_ROTULOS).map(([id, label]) => ({
      id,
      label,
      ativa: id === this._categoriaLoja,
      count: id === "todas" ? itensAlvo.length : itensAlvo.filter((i) => i.categoria === id).length,
    }));
    const comunidadesOpcoes = Object.values(COMUNIDADES_LOJA_T20).map((c) => ({
      id: c.id,
      nome: c.nome,
      resumo: c.resumo,
      selected: c.id === cfg.comunidade,
    }));
    const especialidadesOpcoes = Object.values(ESPECIALIDADES_LOJA_T20).map((e) => ({
      id: e.id,
      rotulo: e.rotulo,
      oficio: e.oficio,
      selected: e.id === cfg.tipoLoja,
    }));
    const subdivisoesEspecialidade = [
      { id: "todas", label: "Todas as Subdivisões", selected: this._subdivisaoPopular === "todas" },
      ...(especialidadeAtual.subdivisoes || []).map((s) => ({
        id: s.id,
        label: s.label,
        selected: s.id === this._subdivisaoPopular,
      })),
    ];
    const previewNomeLoja = formatarNomeLojaEspecializada({
      tipoLoja: cfg.tipoLoja,
      nomeLojista: cfg.nomeLojista || this.alvoActor?.name || "",
      usarPrefixoOficio: cfg.usarPrefixoOficio,
    });

    const itensJogador = (this.compradorActor?.items?.contents || (Array.isArray(this.compradorActor?.items) ? this.compradorActor.items : []))
      .filter((it) => TIPOS_ITENS_NEGOCIAVEIS_T20.has(it.type))
      .map((it) => ({
        id: it.id,
        name: it.name,
        img: it.img || "icons/svg/item-bag.svg",
        qtd: Number(it.system?.qtd ?? 1),
        espacos: Number(it.system?.espacos ?? 1),
        precoBase: Number(it.system?.preco || 0),
        precoVenda: calcularPrecoLojaT20(it.system?.preco || 0, { operacao: "vender", multiplicador: cfg.multiplicadorVenda }),
      }));
    const carteira = _lerCarteiraAtor(this.compradorActor);
    const carteiraAlvo = _lerCarteiraAtor(this.alvoActor);
    const temMoedasAlvo = converterParaTC(carteiraAlvo) > 0;
    const outrosPJs = listarAlvosTrocaEmCena(this.compradorActor).map((a) => ({
      id: a.id,
      name: a.name,
      selected: a.id === this._trocaDestinoSelId,
    }));
    if (!this._trocaDestinoSelId && outrosPJs.length) {
      this._trocaDestinoSelId = outrosPJs[0].id;
      outrosPJs[0].selected = true;
    }
    const atorDestinoTroca = globalThis.game?.actors?.get?.(this._trocaDestinoSelId) || null;
    const itensDestinoTroca = (atorDestinoTroca?.items?.contents || (Array.isArray(atorDestinoTroca?.items) ? atorDestinoTroca.items : []))
      .filter((it) => TIPOS_ITENS_NEGOCIAVEIS_T20.has(it.type))
      .map((it) => ({
        id: it.id,
        name: it.name,
        qtd: Number(it.system?.qtd ?? 1),
      }));

    // Propostas de Troca 2-Way pendentes relacionadas ao personagem atual (ou todas para GM)
    const todasTrocas = lerTrocasPendentesT20();
    const meuId = String(this.compradorActor?.id || "");
    const trocasPendentes = todasTrocas
      .filter((p) => p.status === "pendente" && (ehGM || p.origemActorId === meuId || p.destinoActorId === meuId))
      .map((p) => ({
        ...p,
        ehDestinatario: Boolean(meuId && p.destinoActorId === meuId),
        ehRemetente: Boolean(meuId && p.origemActorId === meuId),
        podeAceitar: Boolean((ehGM || (meuId && p.destinoActorId === meuId)) && !p.aceiteDestino),
        podeCancelar: Boolean(ehGM || (meuId && (p.origemActorId === meuId || p.destinoActorId === meuId))),
      }));

    // Capacidade do Baú da Loja (Player Lojista)
    const capacidadeBauLoja = obterCapacidadeBauLoja(playerLojistaCfg.rankBau, playerLojistaCfg.capacidadeCustom);
    const espacosUsadosBauLoja = calcularEspacosOcupadosBauLoja(itensAlvoRaw.filter((it) => TIPOS_ITENS_NEGOCIAVEIS_T20.has(it.type)));
    const pctBauLoja = capacidadeBauLoja > 0 ? Math.min(100, Math.round((espacosUsadosBauLoja / capacidadeBauLoja) * 100)) : 0;
    const ranksBauOpcoes = [
      { rank: 1, label: "Rank 1 (50 espaços)", selected: playerLojistaCfg.rankBau === 1 },
      { rank: 2, label: "Rank 2 (100 espaços)", selected: playerLojistaCfg.rankBau === 2 },
      { rank: 3, label: "Rank 3 (500 espaços)", selected: playerLojistaCfg.rankBau === 3 },
      { rank: 4, label: "Rank 4 (1.000 espaços)", selected: playerLojistaCfg.rankBau === 4 },
      { rank: 5, label: "Rank 5 (Personalizado pelo GM)", selected: playerLojistaCfg.rankBau === 5 },
    ];

    const podeRoubar = podeRoubarNaLoja(this.compradorActor);
    const alvosRoubo = podeRoubar
      ? listarAlvosRouboAtivos(todosAtores, { lojaAtiva }).map((a) => ({ id: a.id, name: a.name }))
      : [];
    const podeInteragirLoja = Boolean(
      (ehGM || lojaAtiva) &&
        mercadorAtivo &&
        !ehPlayerLojistaAtual &&
        !_mesmoAtor(this.alvoActor, this.compradorActor)
    );
    const mostrarSecaoRoubo = Boolean(
      lojaAtiva &&
        podeRoubar &&
        mercadorAtivo &&
        !ehPlayerLojistaAtual &&
        alvosRoubo.length &&
        !_mesmoAtor(this.alvoActor, this.compradorActor)
    );
    const mostrarSaldoVendedor = Boolean(ehGM || ehPlayerLojistaAtual || cfg.revelarSaldo);
    const caixaIlimitadoVendedor = Boolean(cfg.caixaIlimitado || comunidadeAtual.caixaIlimitado);

    // Modos de página: "loja", "bau_troca" ou "completo"
    const modoSomenteLoja = this.modoJanela === "loja";
    const modoBauTroca = this.modoJanela === "bau_troca";
    const modoCompleto = this.modoJanela === "completo";
    const mostrarSecaoLoja = modoSomenteLoja || modoCompleto;
    const mostrarSecaoBau = modoCompleto || (modoBauTroca && this.abaAtiva === "bau");
    const mostrarSecaoTroca = modoCompleto || (modoBauTroca && this.abaAtiva === "troca");

    // Se o usuário é Player Lojista e estava na sub-aba padrão, foca "minha_loja" automaticamente
    if (ehPlayerLojistaAtual && this._subAbaLoja === "estoque") {
      this._subAbaLoja = "minha_loja";
    } else if (!ehPlayerLojistaAtual && this._subAbaLoja === "minha_loja") {
      this._subAbaLoja = "estoque";
    }

    return {
      modoJanela: this.modoJanela,
      abaAtiva: this.abaAtiva,
      subAbaLoja: this._subAbaLoja,
      modoSomenteLoja,
      modoBauTroca,
      modoCompleto,
      mostrarSecaoLoja,
      mostrarSecaoBau,
      mostrarSecaoTroca,
      ehAbaBau: this.abaAtiva === "bau",
      ehAbaTroca: this.abaAtiva === "troca",
      ehSubEstoque: this._subAbaLoja === "estoque",
      ehSubServicos: this._subAbaLoja === "servicos",
      ehSubAnimais: this._subAbaLoja === "animais",
      ehSubMinhaLoja: this._subAbaLoja === "minha_loja",
      ehSubGestaoGM: this._subAbaLoja === "gestao_gm",
      ehSubRoubo: this._subAbaLoja === "roubo",
      alvoNome: this.alvoActor?.name || "Nenhuma Ficha Selecionada",
      alvoImg: this.alvoActor?.img || "",
      temAlvo: Boolean(this.alvoActor),
      compradorNome: this.compradorActor?.name || "Selecione um Personagem",
      ehGM,
      ehMercador,
      mercadorAtivo,
      lojaAtiva,
      temBauGrupo,
      bauGrupoNome: bauGrupoActor?.name || "",
      podeInteragirLoja,
      ehPlayerLojistaAtual,
      podeRoubar,
      alvosRoubo,
      mostrarSecaoRoubo,
      mostrarSaldoVendedor,
      caixaIlimitadoVendedor,
      comunidadeAtual,
      comunidadesOpcoes,
      especialidadeAtual,
      especialidadesOpcoes,
      subdivisoesEspecialidade,
      previewNomeLoja,
      servicosLoja,
      animaisMercenariosLoja,
      capacidadeBauLoja,
      espacosUsadosBauLoja,
      pctBauLoja,
      ranksBauOpcoes,
      ehRankPersonalizado: playerLojistaCfg.rankBau === 5,
      todosPJsMundo,
      buscaCatalogoGM: this._buscaCatalogoGM,
      resultadosCatalogoGM: this._resultadosCatalogoGM,
      pctVenda: Math.round(cfg.multiplicadorVenda * 100),
      categoriaLojaAtual: this._categoriaLoja,
      buscaLoja: this._buscaLoja,
      categoriasLoja,
      itensLojaFiltrados,
      cfg,
      fichasCompat,
      pjsCompradores,
      itensAlvo,
      itensJogador,
      carteira,
      carteiraAlvo,
      temMoedasAlvo,
      outrosPJs,
      itensDestinoTroca,
      trocasPendentes,
      qtdTrocasPendentes: trocasPendentes.length,
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);
    const root = this.element;
    if (!root) return;
    root.querySelector('select[name="alvoActorId"]')?.addEventListener("change", (ev) => {
      const id = ev.currentTarget.value;
      this.alvoActor = globalThis.game?.actors?.get?.(id) || null;
      this.render();
    });
    root.querySelector('select[name="compradorActorId"]')?.addEventListener("change", (ev) => {
      const id = ev.currentTarget.value;
      this.compradorActor = globalThis.game?.actors?.get?.(id) || null;
      this.render();
    });
    root.querySelector('select[name="trocaDestinoId"]')?.addEventListener("change", (ev) => {
      this._trocaDestinoSelId = String(ev.currentTarget.value || "");
      this.render();
    });
    root.querySelector('select[name="cfgSubdivisaoPopular"]')?.addEventListener("change", (ev) => {
      this._subdivisaoPopular = String(ev.currentTarget.value || "todas");
    });
    const buscaEl = root.querySelector('input[name="buscaLoja"]');
    if (buscaEl) {
      buscaEl.addEventListener("input", (ev) => {
        this._buscaLoja = String(ev.currentTarget.value || "");
        this.render();
      });
    }
  }

  static async _onCriarFichaPilhaOuLoja() {
    if (!globalThis.game?.user?.isGM || !globalThis.Actor?.create) return;
    let criada = null;
    try {
      criada = await globalThis.Actor.create({
        name: "Baú / Mercador T20",
        type: "simple",
        img: "icons/containers/chest/chest-reinforced-steel-oak.webp",
      });
    } catch {
      criada = await globalThis.Actor.create({
        name: "Baú / Mercador T20",
        type: "npc",
        img: "icons/containers/chest/chest-reinforced-steel-oak.webp",
      });
    }
    if (criada) {
      await marcarComoPilhaOuMercador(criada, "pilha");
      this.alvoActor = criada;
      globalThis.ui?.notifications?.info?.(`Ficha "${criada.name}" criada e selecionada!`);
      this.render();
    }
  }

  static async _onAlternarLojaCampanha() {
    if (!globalThis.game?.user?.isGM) return;
    const proximo = !obterEstadoLojaAtiva();
    await definirEstadoLojaAtiva(proximo);
    globalThis.ui?.notifications?.info?.(
      proximo ? "Loja da campanha ATIVADA para os jogadores." : "Loja da campanha DESATIVADA."
    );
    this.render();
  }

  static async _onAlternarAtivoMercador() {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    const atual = _lerFlagItemPile(this.alvoActor);
    const proximo = !(atual?.ativo !== false && atual?.modo === "mercador");
    await marcarComoPilhaOuMercador(this.alvoActor, "mercador", { ativo: proximo });
    globalThis.ui?.notifications?.info?.(
      proximo
        ? `Mercador "${this.alvoActor.name}" ATIVADO.`
        : `Mercador "${this.alvoActor.name}" DESATIVADO.`
    );
    this.render();
  }

  static async _onAtivarModoPilha() {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    await marcarComoPilhaOuMercador(this.alvoActor, "pilha");
    globalThis.ui?.notifications?.info?.(`'${this.alvoActor.name}' ativado como Pilha de Loot / Baú.`);
    this.render();
  }

  static async _onAtivarModoMercador() {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    await marcarComoPilhaOuMercador(this.alvoActor, "mercador");
    globalThis.ui?.notifications?.info?.(`'${this.alvoActor.name}' ativado como Mercador / Loja.`);
    this.render();
  }

  static async _onSalvarConfigPilha() {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    const el = this.element;
    const permitirDeposito = Boolean(el?.querySelector?.('[name="cfgPermitirDeposito"]')?.checked ?? true);
    const visivelJogadores = Boolean(el?.querySelector?.('[name="cfgVisivelJogadores"]')?.checked ?? true);
    await marcarComoPilhaOuMercador(this.alvoActor, "pilha", { permitirDeposito, visivelJogadores });
    globalThis.ui?.notifications?.info?.(`Configurações de Baú salvas na ficha "${this.alvoActor.name}".`);
    this.render();
  }

  static async _onSalvarConfigLoja() {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    const el = this.element;
    const multiplicadorCompra = Math.max(0.1, Number(el?.querySelector?.('[name="cfgMultCompra"]')?.value || 1.0));
    const multiplicadorVenda = Math.max(0, Number(el?.querySelector?.('[name="cfgMultVenda"]')?.value ?? 0.5));
    const estoqueInfinito = Boolean(el?.querySelector?.('[name="cfgEstoqueInfinito"]')?.checked);
    const mercadorAtivoEl = el?.querySelector?.('[name="cfgMercadorAtivo"]');
    const ativo = mercadorAtivoEl ? Boolean(mercadorAtivoEl.checked) : true;
    const ehPadrao = Boolean(el?.querySelector?.('[name="cfgEhPadrao"]')?.checked);
    const revelarSaldo = Boolean(el?.querySelector?.('[name="cfgRevelarSaldo"]')?.checked);
    const comunidade = String(el?.querySelector?.('[name="cfgComunidade"]')?.value || "vila");
    await marcarComoPilhaOuMercador(this.alvoActor, "mercador", {
      ativo,
      multiplicadorCompra,
      multiplicadorVenda,
      estoqueInfinito,
      ehPadrao,
      revelarSaldo,
      comunidade,
    });
    globalThis.ui?.notifications?.info?.(`Configurações de Loja salvas na ficha "${this.alvoActor.name}".`);
    this.render();
  }

  static async _onAplicarRegrasComunidadeLoja() {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    const el = this.element;
    const comunidade = String(el?.querySelector?.('[name="cfgComunidade"]')?.value || "vila");
    const regra = obterRegraComunidadeT20(comunidade);
    const rolagem = rolarCaixaComunidadeT20(regra.id);

    await marcarComoPilhaOuMercador(this.alvoActor, "mercador", {
      comunidade: regra.id,
      caixaIlimitado: rolagem.ilimitado,
    });

    if (!rolagem.ilimitado && typeof this.alvoActor.update === "function") {
      await this.alvoActor.update({
        "system.dinheiro.to": 0,
        "system.dinheiro.tp": rolagem.totalTS,
        "system.dinheiro.ts": rolagem.totalTS,
        "system.dinheiro.tc": 0,
      });
    }

    globalThis.ui?.notifications?.info?.(
      rolagem.ilimitado
        ? `Regras de ${regra.nome} aplicadas em "${this.alvoActor.name}" (Caixa Ilimitado).`
        : `Regras de ${regra.nome} aplicadas em "${this.alvoActor.name}": Caixa rolado = T$ ${rolagem.totalTS} (${rolagem.formula}).`
    );
    this.render();
  }

  static _onFiltrarCategoriaLoja(_ev, target) {
    const cat = String(target?.dataset?.categoria || "todas").trim();
    this._categoriaLoja = cat || "todas";
    this.render();
  }

  static async _onAlternarModoPilha() {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    const atual = this.alvoActor.flags?.[MODULE_ID]?.[FLAG_ITEM_PILE]?.modo === "mercador" ? "mercador" : "pilha";
    const proximo = atual === "mercador" ? "pilha" : "mercador";
    await marcarComoPilhaOuMercador(this.alvoActor, proximo);
    globalThis.ui?.notifications?.info?.(`'${this.alvoActor.name}' configurado como ${proximo === "mercador" ? "Mercador / Loja" : "Pilha de Loot / Baú"}.`);
    this.render();
  }

  static async _despachar(app, acao, itemId) {
    if (!app.alvoActor || !app.compradorActor) {
      globalThis.ui?.notifications?.warn?.("Selecione um Personagem válido para interagir.");
      return;
    }
    const payload = { acao, origemId: app.alvoActor.id, destinoId: app.compradorActor.id, itemId, quantidade: 1 };
    if (globalThis.game?.user?.isGM) {
      let res = { ok: false, motivo: "Ação desconhecida." };
      if (acao === "saquear") res = await executarSaquePilhaT20(app.alvoActor, app.compradorActor, itemId, 1);
      else if (acao === "depositar") res = await executarSaquePilhaT20(app.compradorActor, app.alvoActor, itemId, 1);
      else if (acao === "comprar") res = await executarCompraLojaT20(app.alvoActor, app.compradorActor, itemId, 1);
      else if (acao === "vender") res = await executarVendaLojaT20(app.alvoActor, app.compradorActor, itemId, 1);

      if (!res?.ok) {
        globalThis.ui?.notifications?.warn?.(res?.motivo || "Não foi possível concluir a operação.");
        return;
      }
      if (acao === "comprar") {
        globalThis.ui?.notifications?.info?.(`Comprou ${res.qtd}× ${res.itemNome} por T$ ${res.precoTotal} (Saldo: ${res.novoSaldo.to} TO · ${res.novoSaldo.ts} T$ · ${res.novoSaldo.tc} TC).`);
        await _enviarLogLojaChat({
          acao: "compra",
          playerNome: app.compradorActor.name,
          alvoNome: app.alvoActor.name,
          itemNome: res.itemNome,
          quantidade: res.qtd,
          valorFormatado: `T$ ${res.precoTotal}`,
        });
      } else if (acao === "vender") {
        globalThis.ui?.notifications?.info?.(`Vendeu ${res.qtd}× ${res.itemNome} por +T$ ${res.valorRecebidoTS}.`);
        await _enviarLogLojaChat({
          acao: "venda",
          playerNome: app.compradorActor.name,
          alvoNome: app.alvoActor.name,
          itemNome: res.itemNome,
          quantidade: res.qtd,
          valorFormatado: `T$ ${res.valorRecebidoTS}`,
        });
      } else if (acao === "depositar") {
        globalThis.ui?.notifications?.info?.(`Depositou ${res.qtd}× ${res.itemNome} em ${app.alvoActor.name}.`);
      } else {
        globalThis.ui?.notifications?.info?.(`Pegou ${res.qtd}× ${res.itemNome} de ${app.alvoActor.name}.`);
      }
    } else {
      await emitirAcaoParasitaSocket("itemPileAction", payload);
    }
    app.render();
  }

  static async _onSaquearItem(_ev, target) {
    await ParasitaItemPileApp._despachar(this, "saquear", target?.dataset?.itemId);
  }

  static async _onDepositarItem(_ev, target) {
    await ParasitaItemPileApp._despachar(this, "depositar", target?.dataset?.itemId);
  }

  static async _onComprarItem(_ev, target) {
    if (!globalThis.game?.user?.isGM && !obterEstadoLojaAtiva()) {
      globalThis.ui?.notifications?.warn?.("A loja está desativada no momento.");
      return;
    }
    await ParasitaItemPileApp._despachar(this, "comprar", target?.dataset?.itemId);
  }

  static async _onVenderItem(_ev, target) {
    if (!globalThis.game?.user?.isGM && !obterEstadoLojaAtiva()) {
      globalThis.ui?.notifications?.warn?.("A loja está desativada no momento.");
      return;
    }
    await ParasitaItemPileApp._despachar(this, "vender", target?.dataset?.itemId);
  }

  static async _onFurtarItem(_ev, target) {
    if (!obterEstadoLojaAtiva()) {
      globalThis.ui?.notifications?.warn?.("A loja está desativada no momento.");
      return;
    }
    if (!podeRoubarNaLoja(this.compradorActor)) {
      globalThis.ui?.notifications?.warn?.("Apenas personagens treinados em Ladinagem podem tentar furtar na loja.");
      return;
    }
    if (!this.alvoActor || !listarLojasAtivas([this.alvoActor]).length) {
      globalThis.ui?.notifications?.warn?.("Selecione uma loja ativa para tentar furtar.");
      return;
    }
    const itemId = target?.dataset?.itemId;
    if (!itemId) return;
    if (typeof this.compradorActor?.rollPericia === "function") {
      await this.compradorActor.rollPericia("ladi", { message: true });
    }
    if (globalThis.game?.user?.isGM) {
      const res = await executarSaquePilhaT20(this.alvoActor, this.compradorActor, itemId, 1);
      if (res?.ok) {
        globalThis.ui?.notifications?.info?.(`${this.compradorActor.name} furtou ${res.qtd}× ${res.itemNome} de ${this.alvoActor.name}.`);
      }
      this.render();
    } else {
      await emitirAcaoParasitaSocket("itemPileAction", {
        acao: "furtar",
        origemId: this.alvoActor.id,
        destinoId: this.compradorActor.id,
        itemId,
        quantidade: 1,
      });
      this.render();
    }
  }

  static async _onDividirMoedasBau() {
    if (!this.alvoActor) return;
    const carteiraBau = _lerCarteiraAtor(this.alvoActor);
    const totalTC = converterParaTC(carteiraBau);
    if (totalTC <= 0) {
      globalThis.ui?.notifications?.warn?.("Não há moedas no baú para dividir.");
      return;
    }
    const pjs = (globalThis.game?.actors?.contents || []).filter((a) => a.type === "character" && a.hasPlayerOwner);
    const alvos = pjs.length ? pjs : (this.compradorActor ? [this.compradorActor] : []);
    if (!alvos.length) {
      globalThis.ui?.notifications?.warn?.("Nenhum personagem de jogador encontrado para receber a divisão.");
      return;
    }
    const cotaTC = Math.floor(totalTC / alvos.length);
    const restoTC = totalTC % alvos.length;
    for (const pj of alvos) {
      const novoTC = converterParaTC(_lerCarteiraAtor(pj)) + cotaTC;
      await pj.update(_patchCarteiraAtor(decomporDeTC(novoTC)));
    }
    await this.alvoActor.update(_patchCarteiraAtor(decomporDeTC(restoTC)));
    const cota = decomporDeTC(cotaTC);
    globalThis.ui?.notifications?.info?.(`Moedas divididas entre ${alvos.length} PJ(s): ${cota.to} TO · ${cota.ts} T$ · ${cota.tc} TC cada (resto no baú: ${restoTC} TC).`);
    this.render();
  }

  static _onTrocarAbaPrincipal(_ev, target) {
    const aba = String(target?.dataset?.aba || "bau").trim().toLowerCase();
    this.abaAtiva = aba;
    this.render();
  }

  static _onTrocarSubAbaLoja(_ev, target) {
    const sub = String(target?.dataset?.subaba || "estoque").trim().toLowerCase();
    this._subAbaLoja = sub;
    this.render();
  }

  static async _coletarItensCompendiosEMundo() {
    const itens = [];
    const vistos = new Set();
    const mundo = globalThis.game?.items?.contents || [];
    for (const it of mundo) {
      if (!it || !TIPOS_ITENS_NEGOCIAVEIS_T20.has(it.type)) continue;
      const key = `${it.type}:${_normalizarTextoBusca(it.name)}`;
      if (vistos.has(key)) continue;
      vistos.add(key);
      itens.push({ fonte: "mundo", uuid: it.uuid || it.id, doc: it, name: it.name, type: it.type, img: it.img, system: it.system || {} });
    }
    const packs = globalThis.game?.packs?.contents || (Array.isArray(globalThis.game?.packs) ? globalThis.game.packs : []);
    for (const pack of packs) {
      if (!pack || pack.documentName !== "Item") continue;
      try {
        const docs = typeof pack.getDocuments === "function" ? await pack.getDocuments() : [];
        for (const it of docs) {
          if (!it || !TIPOS_ITENS_NEGOCIAVEIS_T20.has(it.type)) continue;
          const key = `${it.type}:${_normalizarTextoBusca(it.name)}`;
          if (vistos.has(key)) continue;
          vistos.add(key);
          itens.push({ fonte: pack.metadata?.label || pack.collection || "compendio", uuid: it.uuid || it.id, doc: it, name: it.name, type: it.type, img: it.img, system: it.system || {} });
        }
      } catch {
        /* ignora compêndio inacessível */
      }
    }
    return itens;
  }

  static async _onAplicarEspecialidadeLoja() {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    const el = this.element;
    const tipoLoja = String(el?.querySelector?.('[name="cfgTipoLoja"]')?.value || "livre");
    const nomeLojista = String(el?.querySelector?.('[name="cfgNomeLojista"]')?.value || "").trim();
    const usarPrefixoOficio = Boolean(el?.querySelector?.('[name="cfgUsarPrefixoOficio"]')?.checked ?? true);
    const nomeFormatado = formatarNomeLojaEspecializada({
      tipoLoja,
      nomeLojista: nomeLojista || this.alvoActor.name,
      usarPrefixoOficio,
    });
    await marcarComoPilhaOuMercador(this.alvoActor, "mercador", {
      tipoLoja,
      nomeLojista,
      usarPrefixoOficio,
    });
    if (typeof this.alvoActor.update === "function" && nomeFormatado && nomeFormatado !== this.alvoActor.name) {
      await this.alvoActor.update({ name: nomeFormatado });
    }
    globalThis.ui?.notifications?.info?.(`Loja configurada como "${nomeFormatado}".`);
    this.render();
  }

  static async _onPopularEstoqueEspecialidade() {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    const el = this.element;
    const tipoLoja = String(el?.querySelector?.('[name="cfgTipoLoja"]')?.value || _lerFlagItemPile(this.alvoActor)?.tipoLoja || "livre");
    const subdivisao = String(el?.querySelector?.('[name="cfgSubdivisaoPopular"]')?.value || this._subdivisaoPopular || "todas");
    const comunidade = String(el?.querySelector?.('[name="cfgComunidade"]')?.value || _lerFlagItemPile(this.alvoActor)?.comunidade || "vila");
    const qtdPadrao = Math.max(1, Math.floor(Number(el?.querySelector?.('[name="cfgQtdPopular"]')?.value || 3)));

    const todos = await ParasitaItemPileApp._coletarItensCompendiosEMundo();
    const filtrados = filtrarItensPorEspecialidadeT20(todos, tipoLoja, subdivisao).itens.filter((it) =>
      itemPermitidoNaComunidadeT20(it, comunidade)
    );
    if (!filtrados.length) {
      globalThis.ui?.notifications?.warn?.("Nenhum item compatível encontrado nos compêndios/mundo para esta especialidade e comunidade.");
      return;
    }

    const existentes = new Set(
      (this.alvoActor.items?.contents || (Array.isArray(this.alvoActor.items) ? this.alvoActor.items : []))
        .map((i) => _normalizarTextoBusca(i.name))
    );
    const novosDocs = [];
    for (const entry of filtrados.slice(0, 40)) {
      if (existentes.has(_normalizarTextoBusca(entry.name))) continue;
      const obj = typeof entry.doc?.toObject === "function"
        ? entry.doc.toObject()
        : JSON.parse(JSON.stringify(entry.doc || entry));
      delete obj._id;
      obj.system = obj.system || {};
      obj.system.qtd = qtdPadrao;
      novosDocs.push(obj);
    }
    if (!novosDocs.length) {
      globalThis.ui?.notifications?.info?.("Todos os itens filtrados já estão presentes no estoque.");
      return;
    }
    await this.alvoActor.createEmbeddedDocuments("Item", novosDocs);
    globalThis.ui?.notifications?.info?.(`${novosDocs.length} item(ns) adicionados ao estoque de "${this.alvoActor.name}"!`);
    this.render();
  }

  static async _onBuscarCatalogoGM() {
    if (!globalThis.game?.user?.isGM) return;
    const el = this.element;
    const termo = String(el?.querySelector?.('[name="buscaCatalogoGM"]')?.value || "").trim();
    this._buscaCatalogoGM = termo;
    const q = _normalizarTextoBusca(termo);
    const todos = await ParasitaItemPileApp._coletarItensCompendiosEMundo();
    this._resultadosCatalogoGM = todos
      .filter((it) => !q || _normalizarTextoBusca(it.name).includes(q))
      .slice(0, 25)
      .map((it) => ({
        uuid: it.uuid,
        name: it.name,
        type: it.type,
        img: it.img || "icons/svg/item-bag.svg",
        preco: Number(it.system?.preco || 0),
        fonte: it.fonte,
        doc: it.doc,
      }));
    this.render();
  }

  static async _onAdicionarItemCatalogoGM(_ev, target) {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    const uuid = String(target?.dataset?.uuid || "").trim();
    const row = target?.closest?.(".p-gm-stock-row");
    const qtd = Math.max(1, Math.floor(Number(row?.querySelector?.('[name="gmAddQtd"]')?.value || 1)));
    const precoInput = row?.querySelector?.('[name="gmAddPreco"]')?.value;
    const encontrado = this._resultadosCatalogoGM.find((r) => String(r.uuid) === uuid);
    let doc = encontrado?.doc || null;
    if (!doc && uuid && typeof globalThis.fromUuid === "function") {
      doc = await globalThis.fromUuid(uuid);
    }
    if (!doc) {
      globalThis.ui?.notifications?.warn?.("Item não encontrado para inclusão.");
      return;
    }
    const obj = typeof doc.toObject === "function" ? doc.toObject() : JSON.parse(JSON.stringify(doc));
    delete obj._id;
    obj.system = obj.system || {};
    obj.system.qtd = qtd;
    if (precoInput !== undefined && precoInput !== "") {
      obj.system.preco = Math.max(0, Number(precoInput));
    }
    await this.alvoActor.createEmbeddedDocuments("Item", [obj]);
    globalThis.ui?.notifications?.info?.(`"${obj.name}" (×${qtd}) adicionado ao estoque de ${this.alvoActor.name}.`);
    this.render();
  }

  static async _onCriarItemRapidoEstoqueGM() {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    const el = this.element;
    const name = String(el?.querySelector?.('[name="gmRapidoNome"]')?.value || "").trim();
    if (!name) {
      globalThis.ui?.notifications?.warn?.("Informe o nome do item rápido.");
      return;
    }
    const type = String(el?.querySelector?.('[name="gmRapidoTipo"]')?.value || "equipamento");
    const preco = Math.max(0, Number(el?.querySelector?.('[name="gmRapidoPreco"]')?.value || 10));
    const qtd = Math.max(1, Math.floor(Number(el?.querySelector?.('[name="gmRapidoQtd"]')?.value || 1)));
    await this.alvoActor.createEmbeddedDocuments("Item", [
      {
        name,
        type: TIPOS_ITENS_NEGOCIAVEIS_T20.has(type) ? type : "equipamento",
        img: "icons/svg/item-bag.svg",
        system: { preco, qtd, espacos: 1 },
      },
    ]);
    globalThis.ui?.notifications?.info?.(`Item "${name}" criado no estoque de ${this.alvoActor.name}.`);
    this.render();
  }

  static async _onRemoverItemEstoqueGM(_ev, target) {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    const itemId = String(target?.dataset?.itemId || "").trim();
    if (!itemId) return;
    await this.alvoActor.deleteEmbeddedDocuments("Item", [itemId]);
    this.render();
  }

  static async _onCarregarPresetsServicos() {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    const atual = normalizarCatalogoServicos(_lerFlagItemPile(this.alvoActor)?.servicosLoja || []);
    const ids = new Set(atual.map((s) => s.id));
    const mesclados = [...atual, ...SERVICOS_PRESETS_T20.filter((p) => !ids.has(p.id))];
    await marcarComoPilhaOuMercador(this.alvoActor, "mercador", { servicosLoja: mesclados });
    globalThis.ui?.notifications?.info?.(`Presets de Serviços T20 carregados em "${this.alvoActor.name}".`);
    this.render();
  }

  static async _onAdicionarServicoLoja() {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    const el = this.element;
    const nome = String(el?.querySelector?.('[name="srvNovoNome"]')?.value || "").trim();
    if (!nome) {
      globalThis.ui?.notifications?.warn?.("Informe o nome do serviço.");
      return;
    }
    const precoTS = Math.max(0, Number(el?.querySelector?.('[name="srvNovoPreco"]')?.value || 5));
    const categoria = String(el?.querySelector?.('[name="srvNovoCategoria"]')?.value || "outros");
    const descricao = String(el?.querySelector?.('[name="srvNovoDesc"]')?.value || "").trim();
    const adicionaItem = Boolean(el?.querySelector?.('[name="srvNovoAdicionaItem"]')?.checked);
    const atual = normalizarCatalogoServicos(_lerFlagItemPile(this.alvoActor)?.servicosLoja || []);
    atual.push({ id: `srv_${Date.now().toString(36)}`, nome, categoria, precoTS, descricao, adicionaItem });
    await marcarComoPilhaOuMercador(this.alvoActor, "mercador", { servicosLoja: atual });
    this.render();
  }

  static async _onRemoverServicoLoja(_ev, target) {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    const id = String(target?.dataset?.servicoId || "").trim();
    const atual = normalizarCatalogoServicos(_lerFlagItemPile(this.alvoActor)?.servicosLoja || []);
    await marcarComoPilhaOuMercador(this.alvoActor, "mercador", {
      servicosLoja: atual.filter((s) => s.id !== id),
    });
    this.render();
  }

  static async _onContratarServico(_ev, target) {
    if (!this.alvoActor || !this.compradorActor) return;
    if (!globalThis.game?.user?.isGM && !obterEstadoLojaAtiva()) {
      globalThis.ui?.notifications?.warn?.("A loja está desativada no momento.");
      return;
    }
    const servicoId = String(target?.dataset?.servicoId || "").trim();
    if (!servicoId) return;
    if (globalThis.game?.user?.isGM) {
      const res = await executarContratacaoServicoT20(this.alvoActor, this.compradorActor, servicoId);
      if (!res.ok) {
        globalThis.ui?.notifications?.warn?.(res.motivo || "Não foi possível contratar o serviço.");
        return;
      }
      globalThis.ui?.notifications?.info?.(`Serviço "${res.servicoNome}" contratado por T$ ${res.precoTS}.`);
      await _enviarLogLojaChat({
        acao: "servico",
        playerNome: this.compradorActor.name,
        alvoNome: this.alvoActor.name,
        itemNome: res.servicoNome,
        valorFormatado: `T$ ${res.precoTS}`,
      });
    } else {
      await emitirAcaoParasitaSocket("itemPileAction", {
        acao: "contratarServico",
        origemId: this.alvoActor.id,
        destinoId: this.compradorActor.id,
        servicoId,
      });
    }
    this.render();
  }

  static async _onCarregarPresetsAnimais() {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    const atual = normalizarCatalogoAnimaisMercenarios(_lerFlagItemPile(this.alvoActor)?.animaisMercenariosLoja || []);
    const ids = new Set(atual.map((a) => a.id));
    const mesclados = [...atual, ...ANIMAIS_MERCENARIOS_PRESETS_T20.filter((p) => !ids.has(p.id))];
    await marcarComoPilhaOuMercador(this.alvoActor, "mercador", { animaisMercenariosLoja: mesclados });
    globalThis.ui?.notifications?.info?.(`Presets de Animais & Mercenários T20 carregados em "${this.alvoActor.name}".`);
    this.render();
  }

  static async _onAdicionarAnimalMercenarioLoja() {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    const el = this.element;
    const nome = String(el?.querySelector?.('[name="aniNovoNome"]')?.value || "").trim();
    if (!nome) {
      globalThis.ui?.notifications?.warn?.("Informe o nome do animal/mercenário.");
      return;
    }
    const categoria = String(el?.querySelector?.('[name="aniNovoCategoria"]')?.value || "animais");
    const precoTS = Math.max(0, Number(el?.querySelector?.('[name="aniNovoPreco"]')?.value || 100));
    const bonusResumo = String(el?.querySelector?.('[name="aniNovoBonus"]')?.value || "").trim();
    const itemType = categoria === "mercenarios" ? "poder" : "equipamento";
    const atual = normalizarCatalogoAnimaisMercenarios(_lerFlagItemPile(this.alvoActor)?.animaisMercenariosLoja || []);
    atual.push({ id: `ani_${Date.now().toString(36)}`, nome, categoria, precoTS, itemType, bonusResumo, descricao: bonusResumo });
    await marcarComoPilhaOuMercador(this.alvoActor, "mercador", { animaisMercenariosLoja: atual });
    this.render();
  }

  static async _onRemoverAnimalMercenarioLoja(_ev, target) {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    const id = String(target?.dataset?.entradaId || "").trim();
    const atual = normalizarCatalogoAnimaisMercenarios(_lerFlagItemPile(this.alvoActor)?.animaisMercenariosLoja || []);
    await marcarComoPilhaOuMercador(this.alvoActor, "mercador", {
      animaisMercenariosLoja: atual.filter((a) => a.id !== id),
    });
    this.render();
  }

  static async _onComprarAnimalMercenario(_ev, target) {
    if (!this.alvoActor || !this.compradorActor) return;
    if (!globalThis.game?.user?.isGM && !obterEstadoLojaAtiva()) {
      globalThis.ui?.notifications?.warn?.("A loja está desativada no momento.");
      return;
    }
    const entradaId = String(target?.dataset?.entradaId || "").trim();
    if (!entradaId) return;
    if (globalThis.game?.user?.isGM) {
      const res = await executarCompraAnimalOuMercenarioT20(this.alvoActor, this.compradorActor, entradaId);
      if (!res.ok) {
        globalThis.ui?.notifications?.warn?.(res.motivo || "Não foi possível concluir a contratação/compra.");
        return;
      }
      globalThis.ui?.notifications?.info?.(`"${res.nome}" adicionado à ficha de ${this.compradorActor.name} por T$ ${res.precoTS}.`);
      await _enviarLogLojaChat({
        acao: "animal_mercenario",
        playerNome: this.compradorActor.name,
        alvoNome: this.alvoActor.name,
        itemNome: res.nome,
        valorFormatado: `T$ ${res.precoTS}`,
      });
    } else {
      await emitirAcaoParasitaSocket("itemPileAction", {
        acao: "comprarAnimalMercenario",
        origemId: this.alvoActor.id,
        destinoId: this.compradorActor.id,
        entradaId,
      });
    }
    this.render();
  }

  static async _onSalvarConfigPlayerLojista() {
    if (!this.alvoActor || !globalThis.game?.user?.isGM) return;
    const el = this.element;
    const ativo = Boolean(el?.querySelector?.('[name="cfgPLAtivo"]')?.checked);
    const actorId = String(el?.querySelector?.('[name="cfgPLActorId"]')?.value || "").trim();
    const rankBau = Math.max(1, Math.min(5, Math.floor(Number(el?.querySelector?.('[name="cfgPLRankBau"]')?.value || 1))));
    const capRaw = el?.querySelector?.('[name="cfgPLCapacidadeCustom"]')?.value;
    const capacidadeCustom = rankBau === 5 && capRaw ? Math.max(1, Math.floor(Number(capRaw))) : null;
    const donoUser = (globalThis.game?.users?.contents || []).find(
      (u) => !u.isGM && (u.character?.id === actorId || globalThis.game?.actors?.get?.(actorId)?.testUserPermission?.(u, "OWNER"))
    );
    await marcarComoPilhaOuMercador(this.alvoActor, "mercador", {
      playerLojista: {
        ativo,
        actorId,
        userId: donoUser?.id || "",
        rankBau,
        capacidadeCustom,
      },
    });
    const cap = obterCapacidadeBauLoja(rankBau, capacidadeCustom);
    globalThis.ui?.notifications?.info?.(
      ativo
        ? `Player Lojista ativado (Rank ${rankBau} — ${cap} espaços no Baú da Loja).`
        : "Modo Player Lojista desativado nesta loja."
    );
    this.render();
  }

  static async _onDepositarBauLojaPlayer(_ev, target) {
    if (!this.alvoActor || !this.compradorActor) return;
    const itemId = String(target?.dataset?.itemId || "").trim();
    const row = target?.closest?.(".p-shop-item-row");
    const precoRaw = row?.querySelector?.('[name="plPrecoVenda"]')?.value;
    const precoVendaTS = precoRaw !== undefined && precoRaw !== "" ? Math.max(0, Number(precoRaw)) : null;
    if (globalThis.game?.user?.isGM) {
      const res = await executarDepositoPlayerLojistaT20(this.alvoActor, this.compradorActor, itemId, {
        quantidade: 1,
        precoVendaTS,
        userId: globalThis.game?.user?.id || "",
      });
      if (!res.ok) globalThis.ui?.notifications?.warn?.(res.motivo || "Falha ao depositar no Baú da Loja.");
      else globalThis.ui?.notifications?.info?.(`"${res.itemNome}" colocado à venda por T$ ${res.precoTS} (${res.espacosFinal}/${res.capacidade} espaços).`);
    } else {
      await emitirAcaoParasitaSocket("itemPileAction", {
        acao: "depositarBauLoja",
        origemId: this.alvoActor.id,
        destinoId: this.compradorActor.id,
        itemId,
        quantidade: 1,
        precoVendaTS,
      });
    }
    this.render();
  }

  static async _onRetirarBauLojaPlayer(_ev, target) {
    if (!this.alvoActor || !this.compradorActor) return;
    const itemId = String(target?.dataset?.itemId || "").trim();
    if (globalThis.game?.user?.isGM) {
      const res = await executarRetiradaPlayerLojistaT20(this.alvoActor, this.compradorActor, itemId, {
        quantidade: 1,
        userId: globalThis.game?.user?.id || "",
      });
      if (!res.ok) globalThis.ui?.notifications?.warn?.(res.motivo || "Falha ao retirar do Baú da Loja.");
    } else {
      await emitirAcaoParasitaSocket("itemPileAction", {
        acao: "retirarBauLoja",
        origemId: this.alvoActor.id,
        destinoId: this.compradorActor.id,
        itemId,
        quantidade: 1,
      });
    }
    this.render();
  }

  static async _onAtualizarPrecoBauLojaPlayer(_ev, target) {
    if (!this.alvoActor || !this.compradorActor) return;
    const itemId = String(target?.dataset?.itemId || "").trim();
    const row = target?.closest?.(".p-shop-item-row");
    const precoVendaTS = Math.max(0, Number(row?.querySelector?.('[name="plPrecoAtual"]')?.value || 0));
    if (globalThis.game?.user?.isGM) {
      await this.alvoActor.updateEmbeddedDocuments("Item", [{ _id: itemId, "system.preco": precoVendaTS }]);
      globalThis.ui?.notifications?.info?.(`Preço atualizado para T$ ${precoVendaTS}.`);
    } else {
      await emitirAcaoParasitaSocket("itemPileAction", {
        acao: "atualizarPrecoBauLoja",
        origemId: this.alvoActor.id,
        destinoId: this.compradorActor.id,
        itemId,
        precoVendaTS,
      });
    }
    this.render();
  }

  static async _onSacarSaldoLojaPlayer() {
    if (!this.alvoActor || !this.compradorActor) return;
    if (globalThis.game?.user?.isGM) {
      const res = await executarSaqueSaldoPlayerLojistaT20(this.alvoActor, this.compradorActor, {
        userId: globalThis.game?.user?.id || "",
      });
      if (!res.ok) globalThis.ui?.notifications?.warn?.(res.motivo || "Sem saldo para sacar.");
      else globalThis.ui?.notifications?.info?.(`Saldo sacado da loja: ${res.sacado.to} TO · ${res.sacado.ts} T$ · ${res.sacado.tc} TC.`);
    } else {
      await emitirAcaoParasitaSocket("itemPileAction", {
        acao: "sacarSaldoLoja",
        origemId: this.alvoActor.id,
        destinoId: this.compradorActor.id,
      });
    }
    this.render();
  }

  static async _onProporTroca2Way() {
    if (!this.compradorActor) {
      globalThis.ui?.notifications?.warn?.("Selecione seu personagem para propor a troca.");
      return;
    }
    const el = this.element;
    const destinoId = String(el?.querySelector?.('[name="trocaDestinoId"]')?.value || "").trim();
    const destino = globalThis.game?.actors?.get?.(destinoId);
    if (!destino) {
      globalThis.ui?.notifications?.warn?.("Escolha o personagem destinatário na cena atual.");
      return;
    }
    const ofertaItemId = String(el?.querySelector?.('[name="trocaItemId"]')?.value || "").trim() || null;
    const ofertaMoedasTS = Math.max(0, Number(el?.querySelector?.('[name="trocaMoedasTS"]')?.value || 0));
    const pedidoItemId = String(el?.querySelector?.('[name="trocaPedidoItemId"]')?.value || "").trim() || null;
    const pedidoMoedasTS = Math.max(0, Number(el?.querySelector?.('[name="trocaPedidoMoedasTS"]')?.value || 0));

    const itemOf = ofertaItemId ? this.compradorActor.items?.get?.(ofertaItemId) : null;
    const itemPed = pedidoItemId ? destino.items?.get?.(pedidoItemId) : null;

    const criada = criarPropostaTroca({
      origemActorId: this.compradorActor.id,
      origemNome: this.compradorActor.name,
      destinoActorId: destino.id,
      destinoNome: destino.name,
      ofertaItemId,
      ofertaItemNome: itemOf?.name || "",
      ofertaQtd: 1,
      ofertaMoedasTS,
      pedidoItemId,
      pedidoItemNome: itemPed?.name || "",
      pedidoQtd: 1,
      pedidoMoedasTS,
    });
    if (!criada.ok) {
      globalThis.ui?.notifications?.warn?.(criada.motivo);
      return;
    }

    if (globalThis.game?.user?.isGM) {
      const lista = lerTrocasPendentesT20();
      lista.push(criada.proposta);
      await salvarTrocasPendentesT20(lista);
      globalThis.ui?.notifications?.info?.(`Proposta de troca enviada para ${destino.name} (aguardando aceite mútuo).`);
      if (globalThis.ChatMessage?.create) {
        await globalThis.ChatMessage.create({
          content: `<div class="parasita-chat-card"><i class="fa-solid fa-handshake"></i> <strong>Proposta de Troca:</strong> ${escapeHtml(this.compradorActor.name)} propôs uma troca com ${escapeHtml(destino.name)}. Aguardando aceite na aba <strong>Troca</strong>.</div>`,
        });
      }
    } else {
      await emitirAcaoParasitaSocket("itemPileAction", { acao: "proporTroca", proposta: criada.proposta });
      globalThis.ui?.notifications?.info?.(`Proposta de troca enviada para ${destino.name}. Aguardando confirmação.`);
    }
    this.render();
  }

  static async _onAceitarTroca2Way(_ev, target) {
    await ParasitaItemPileApp._responderTrocaUI(this, target?.dataset?.propostaId, true);
  }

  static async _onRecusarTroca2Way(_ev, target) {
    await ParasitaItemPileApp._responderTrocaUI(this, target?.dataset?.propostaId, false);
  }

  static async _responderTrocaUI(app, propostaId, aceitar) {
    const id = String(propostaId || "").trim();
    if (!id) return;
    const lista = lerTrocasPendentesT20();
    const idx = lista.findIndex((p) => p.id === id);
    if (idx < 0) return;
    const prop = lista[idx];
    const actorId = globalThis.game?.user?.isGM
      ? (aceitar ? prop.destinoActorId : (app.compradorActor?.id || prop.destinoActorId))
      : String(app.compradorActor?.id || "");

    if (globalThis.game?.user?.isGM) {
      const resp = responderPropostaTroca(prop, { actorId, aceitar });
      if (!resp.ok) {
        globalThis.ui?.notifications?.warn?.(resp.motivo || "Não foi possível responder à proposta.");
        return;
      }
      let atualizada = resp.proposta;
      if (resp.prontaParaConcluir) {
        const origAt = globalThis.game.actors?.get?.(atualizada.origemActorId);
        const destAt = globalThis.game.actors?.get?.(atualizada.destinoActorId);
        const exec = await executarTrocaBidirecionalT20(origAt, destAt, atualizada);
        if (!exec.ok) {
          globalThis.ui?.notifications?.warn?.(exec.motivo || "Falha ao executar troca.");
          return;
        }
        atualizada = { ...atualizada, status: "concluida" };
        globalThis.ui?.notifications?.info?.(`Troca concluída entre ${origAt.name} e ${destAt.name}!`);
        await _enviarLogLojaChat({
          acao: "troca",
          playerNome: origAt.name,
          alvoNome: destAt.name,
          resumo: exec.resumo,
        });
      } else {
        globalThis.ui?.notifications?.info?.(aceitar ? "Aceite registrado." : "Proposta de troca recusada/cancelada.");
      }
      lista[idx] = atualizada;
      await salvarTrocasPendentesT20(lista);
    } else {
      await emitirAcaoParasitaSocket("itemPileAction", { acao: "responderTroca", propostaId: id, actorId, aceitar });
    }
    app.render();
  }

  static async _onExecutarTrocaUI() {
    // Mantém compatibilidade de action name, delegando para o fluxo 2-way (nunca transfere unilateralmente!)
    return await ParasitaItemPileApp._onProporTroca2Way.call(this);
  }
}

export function abrirItemPileT20(alvoActor = null, compradorActor = null, options = {}) {
  const resolvido = resolverAtorAlvoItemPile(alvoActor);
  const app = new ParasitaItemPileApp(resolvido, compradorActor, options);
  app.render?.({ force: true });
  return app;
}
