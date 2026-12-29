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

export const FLAG_ITEM_PILE = "itemPileT20";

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
  const anterior = actor.flags?.[MODULE_ID]?.[FLAG_ITEM_PILE] || {};
  const cfg = {
    ...anterior,
    ativo: true,
    modo: modo === "mercador" ? "mercador" : "pilha",
    multiplicadorCompra: Number(opcoes.multiplicadorCompra ?? anterior.multiplicadorCompra ?? 1.0),
    multiplicadorVenda: Number(opcoes.multiplicadorVenda ?? anterior.multiplicadorVenda ?? 0.5),
    estoqueInfinito: Boolean(opcoes.estoqueInfinito ?? anterior.estoqueInfinito ?? false),
    permitirDeposito: Boolean(opcoes.permitirDeposito ?? anterior.permitirDeposito ?? true),
    visivelJogadores: Boolean(opcoes.visivelJogadores ?? anterior.visivelJogadores ?? true),
  };
  await actor.setFlag(MODULE_ID, FLAG_ITEM_PILE, cfg);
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
  const cfg = mercadorActor.flags?.[MODULE_ID]?.[FLAG_ITEM_PILE] || {};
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
 * Adiciona o item vendido ao estoque do mercador para permitir recompra.
 */
export async function executarVendaLojaT20(mercadorActor, vendedorActor, itemId, quantidade = 1) {
  if (!mercadorActor || !vendedorActor) return { ok: false, motivo: "Mercador ou vendedor ausente." };
  const cfg = mercadorActor.flags?.[MODULE_ID]?.[FLAG_ITEM_PILE] || {};
  const item = vendedorActor.items?.get?.(itemId) || (Array.isArray(vendedorActor.items) ? vendedorActor.items.find((i) => i.id === itemId || i._id === itemId) : null);
  if (!item) return { ok: false, motivo: "Item não encontrado no inventário." };

  const qtdDisp = Math.max(1, Number(item.system?.qtd ?? 1));
  const qtd = Math.max(1, Math.min(qtdDisp, Math.floor(Number(quantidade || 1))));
  const precoUnit = calcularPrecoLojaT20(item.system?.preco || 0, {
    operacao: "vender",
    multiplicador: Number(cfg.multiplicadorVenda ?? 0.5),
  });
  const totalGanhoTC = Math.round(precoUnit * qtd * 10);

  const novoSaldoVendedor = decomporDeTC(converterParaTC(_lerCarteiraAtor(vendedorActor)) + totalGanhoTC);
  await vendedorActor.update(_patchCarteiraAtor(novoSaldoVendedor));

  if (typeof mercadorActor.createEmbeddedDocuments === "function") {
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

    let res = { ok: false };
    if (acao === "saquear") res = await executarSaquePilhaT20(origem, destino, itemId, quantidade);
    else if (acao === "depositar") res = await executarSaquePilhaT20(destino, origem, itemId, quantidade);
    else if (acao === "comprar") res = await executarCompraLojaT20(origem, destino, itemId, quantidade);
    else if (acao === "vender") res = await executarVendaLojaT20(origem, destino, itemId, quantidade);
    else if (acao === "trocar") res = await executarTrocaEntreAtoresT20(origem, destino, { itemId, quantidade, moedasTS });

    if (res.ok && globalThis.ChatMessage?.create) {
      await globalThis.ChatMessage.create({
        content: `<div class="parasita-chat-card"><strong>${escapeHtml(destino.name)}</strong> realizou <em>${escapeHtml(acao)}</em> com <strong>${escapeHtml(origem.name)}</strong>${res.itemNome ? `: ${res.qtd}× ${escapeHtml(res.itemNome)}` : ""}${res.resumo ? `: ${escapeHtml(res.resumo)}` : ""}.</div>`,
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
  }

  async _prepareContext() {
    const todosAtores = globalThis.game?.actors?.contents || [];
    if (this.alvoActor?.id && globalThis.game?.actors?.get) {
      this.alvoActor = globalThis.game.actors.get(this.alvoActor.id) || this.alvoActor;
    }
    if (this.compradorActor?.id && globalThis.game?.actors?.get) {
      this.compradorActor = globalThis.game.actors.get(this.compradorActor.id) || this.compradorActor;
    }

    const cfgRaw = this.alvoActor?.flags?.[MODULE_ID]?.[FLAG_ITEM_PILE] || {};
    const cfg = {
      ativo: Boolean(cfgRaw.ativo),
      modo: cfgRaw.modo === "mercador" ? "mercador" : "pilha",
      multiplicadorCompra: Number(cfgRaw.multiplicadorCompra ?? 1.0),
      multiplicadorVenda: Number(cfgRaw.multiplicadorVenda ?? 0.5),
      estoqueInfinito: Boolean(cfgRaw.estoqueInfinito ?? false),
      permitirDeposito: Boolean(cfgRaw.permitirDeposito ?? true),
      visivelJogadores: Boolean(cfgRaw.visivelJogadores ?? true),
    };
    const ehMercador = cfg.modo === "mercador";

    const fichasCompat = todosAtores
      .filter((a) => ["simple", "npc", "character"].includes(a.type))
      .map((a) => {
        const f = a.flags?.[MODULE_ID]?.[FLAG_ITEM_PILE];
        const tag = f?.ativo ? (f.modo === "mercador" ? " [Loja]" : " [Baú]") : ` [${a.type}]`;
        return {
          id: a.id,
          name: `${a.name}${tag}`,
          selected: a.id === this.alvoActor?.id,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

    const pjsCompradores = todosAtores
      .filter((a) => a.type === "character" && (globalThis.game?.user?.isGM || a.isOwner))
      .map((a) => ({
        id: a.id,
        name: a.name,
        selected: a.id === this.compradorActor?.id,
      }));

    const itensAlvo = (this.alvoActor?.items?.contents || (Array.isArray(this.alvoActor?.items) ? this.alvoActor.items : []))
      .filter((it) => TIPOS_ITENS_NEGOCIAVEIS_T20.has(it.type))
      .map((it) => ({
        id: it.id,
        name: it.name,
        img: it.img,
        qtd: Number(it.system?.qtd ?? 1),
        preco: calcularPrecoLojaT20(it.system?.preco || 0, { operacao: "comprar", multiplicador: cfg.multiplicadorCompra }),
      }));
    const itensJogador = (this.compradorActor?.items?.contents || (Array.isArray(this.compradorActor?.items) ? this.compradorActor.items : []))
      .filter((it) => TIPOS_ITENS_NEGOCIAVEIS_T20.has(it.type))
      .map((it) => ({
        id: it.id,
        name: it.name,
        img: it.img,
        qtd: Number(it.system?.qtd ?? 1),
        precoVenda: calcularPrecoLojaT20(it.system?.preco || 0, { operacao: "vender", multiplicador: cfg.multiplicadorVenda }),
      }));
    const carteira = _lerCarteiraAtor(this.compradorActor);
    const carteiraAlvo = _lerCarteiraAtor(this.alvoActor);
    const temMoedasAlvo = converterParaTC(carteiraAlvo) > 0;
    const outrosPJs = todosAtores
      .filter((a) => a.type === "character" && a.id !== this.compradorActor?.id)
      .map((a) => ({ id: a.id, name: a.name }));

    return {
      alvoNome: this.alvoActor?.name || "Nenhuma Ficha Selecionada",
      temAlvo: Boolean(this.alvoActor),
      compradorNome: this.compradorActor?.name || "Selecione um Personagem",
      ehGM: Boolean(globalThis.game?.user?.isGM),
      ehMercador,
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
    await marcarComoPilhaOuMercador(this.alvoActor, "mercador", {
      multiplicadorCompra,
      multiplicadorVenda,
      estoqueInfinito,
    });
    globalThis.ui?.notifications?.info?.(`Configurações de Loja salvas na ficha "${this.alvoActor.name}".`);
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
      } else if (acao === "vender") {
        globalThis.ui?.notifications?.info?.(`Vendeu ${res.qtd}× ${res.itemNome} por +T$ ${res.valorRecebidoTS}.`);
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
    await ParasitaItemPileApp._despachar(this, "comprar", target?.dataset?.itemId);
  }

  static async _onVenderItem(_ev, target) {
    await ParasitaItemPileApp._despachar(this, "vender", target?.dataset?.itemId);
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
