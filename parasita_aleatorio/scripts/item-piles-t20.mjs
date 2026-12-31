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

export const FLAG_ITEM_PILE = "itemPileT20";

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
  registrarHandlerSocket("itemPileAction", async (payload = {}) => {
    if (!globalThis.game?.user?.isGM) return;
    const { acao, origemId, destinoId, itemId, quantidade, moedasTS } = payload;
    const origem = globalThis.game.actors?.get(origemId);
    const destino = globalThis.game.actors?.get(destinoId);
    if (!origem || !destino) return;

    const acaoLoja = acao === "comprar" || acao === "vender" || acao === "furtar";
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

    if (res.ok) {
      const valorFmt =
        acao === "comprar"
          ? `T$ ${res.precoTotal}`
          : acao === "vender"
            ? `T$ ${res.valorRecebidoTS}`
            : "";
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
  });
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
    position: { width: 700, height: 640 },
    actions: {
      alternarLojaCampanha: ParasitaItemPileApp._onAlternarLojaCampanha,
      alternarAtivoMercador: ParasitaItemPileApp._onAlternarAtivoMercador,
      aplicarRegrasComunidadeLoja: ParasitaItemPileApp._onAplicarRegrasComunidadeLoja,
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
  }

  async _prepareContext() {
    const todosAtores = globalThis.game?.actors?.contents || [];
    const ehGM = Boolean(globalThis.game?.user?.isGM);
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

    const cfgRaw = _lerFlagItemPile(this.alvoActor) || {};
    const comunidadeAtual = obterRegraComunidadeT20(cfgRaw.comunidade || "vila");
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
    };
    const ehMercador = cfg.modo === "mercador";
    const mercadorAtivo = ehMercador && cfg.ativo;

    const fichasCompat = atoresPermitidos
      .map((a) => {
        const f = _lerFlagItemPile(a);
        let tag = ` [${a.type}]`;
        if (bauGrupoActor && a.id === bauGrupoActor.id) tag = " [Baú do Grupo]";
        else if (f?.modo === "mercador") {
          const padTag = f.ehPadrao ? " ★" : "";
          tag = f.ativo !== false ? ` [Loja Ativa${padTag}]` : " [Loja Inativa]";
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

    const itensAlvo = (this.alvoActor?.items?.contents || (Array.isArray(this.alvoActor?.items) ? this.alvoActor.items : []))
      .filter((it) => TIPOS_ITENS_NEGOCIAVEIS_T20.has(it.type))
      .map((it) => {
        const preco = calcularPrecoLojaT20(it.system?.preco || 0, { operacao: "comprar", multiplicador: cfg.multiplicadorCompra });
        const categoria = classificarCategoriaItemLoja(it);
        return {
          id: it.id,
          name: it.name,
          img: it.img || "icons/svg/item-bag.svg",
          qtd: Number(it.system?.qtd ?? 1),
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

    const itensJogador = (this.compradorActor?.items?.contents || (Array.isArray(this.compradorActor?.items) ? this.compradorActor.items : []))
      .filter((it) => TIPOS_ITENS_NEGOCIAVEIS_T20.has(it.type))
      .map((it) => ({
        id: it.id,
        name: it.name,
        img: it.img || "icons/svg/item-bag.svg",
        qtd: Number(it.system?.qtd ?? 1),
        precoVenda: calcularPrecoLojaT20(it.system?.preco || 0, { operacao: "vender", multiplicador: cfg.multiplicadorVenda }),
      }));
    const carteira = _lerCarteiraAtor(this.compradorActor);
    const carteiraAlvo = _lerCarteiraAtor(this.alvoActor);
    const temMoedasAlvo = converterParaTC(carteiraAlvo) > 0;
    const outrosPJs = listarAlvosTrocaEmCena(this.compradorActor)
      .map((a) => ({ id: a.id, name: a.name }));

    const podeRoubar = podeRoubarNaLoja(this.compradorActor);
    const alvosRoubo = podeRoubar
      ? listarAlvosRouboAtivos(todosAtores, { lojaAtiva }).map((a) => ({ id: a.id, name: a.name }))
      : [];
    const podeInteragirLoja = Boolean(
      (ehGM || lojaAtiva) && mercadorAtivo && !_mesmoAtor(this.alvoActor, this.compradorActor)
    );
    const mostrarSecaoRoubo = Boolean(
      lojaAtiva && podeRoubar && mercadorAtivo && alvosRoubo.length && !_mesmoAtor(this.alvoActor, this.compradorActor)
    );
    const mostrarSaldoVendedor = Boolean(ehGM || cfg.revelarSaldo);
    const caixaIlimitadoVendedor = Boolean(cfg.caixaIlimitado || comunidadeAtual.caixaIlimitado);

    return {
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
      podeRoubar,
      alvosRoubo,
      mostrarSecaoRoubo,
      mostrarSaldoVendedor,
      caixaIlimitadoVendedor,
      comunidadeAtual,
      comunidadesOpcoes,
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

  static async _onExecutarTrocaUI() {
    if (!this.compradorActor) {
      globalThis.ui?.notifications?.warn?.("Selecione seu personagem para realizar a troca.");
      return;
    }
    const el = this.element;
    const destinoId = el?.querySelector?.('[name="trocaDestinoId"]')?.value || "";
    const itemId = el?.querySelector?.('[name="trocaItemId"]')?.value || "";
    const moedasTS = Math.max(0, Number(el?.querySelector?.('[name="trocaMoedasTS"]')?.value || 0));
    const destino = globalThis.game?.actors?.get?.(destinoId);
    if (!destino) {
      globalThis.ui?.notifications?.warn?.("Escolha o personagem destinatário da troca.");
      return;
    }
    if (!itemId && moedasTS <= 0) {
      globalThis.ui?.notifications?.warn?.("Selecione um item ou informe uma quantia em T$ para trocar.");
      return;
    }
    if (globalThis.game?.user?.isGM) {
      const res = await executarTrocaEntreAtoresT20(this.compradorActor, destino, { itemId: itemId || null, quantidade: 1, moedasTS });
      if (!res?.ok) {
        globalThis.ui?.notifications?.warn?.(res?.motivo || "Falha na troca.");
        return;
      }
      globalThis.ui?.notifications?.info?.(`Troca concluída (${this.compradorActor.name} → ${destino.name}): ${res.resumo}`);
      await _enviarLogLojaChat({
        acao: "troca",
        playerNome: this.compradorActor.name,
        alvoNome: destino.name,
        resumo: res.resumo,
      });
    } else {
      await emitirAcaoParasitaSocket("itemPileAction", { acao: "trocar", origemId: this.compradorActor.id, destinoId: destino.id, itemId: itemId || null, quantidade: 1, moedasTS });
    }
    this.render();
  }
}

export function abrirItemPileT20(alvoActor = null, compradorActor = null) {
  const resolvido = resolverAtorAlvoItemPile(alvoActor);
  const app = new ParasitaItemPileApp(resolvido, compradorActor);
  app.render?.({ force: true });
  return app;
}
