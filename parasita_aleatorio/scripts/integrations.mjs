/**
 * ParasitaAleatório — Bloco B: Integrações Opcionais com Módulos Ativos
 *
 * Integra-se de forma segura e não-invasiva (zero dependências rígidas) com:
 *  - Monk's TokenBar (`monks-tokenbar`): divisão automática de moedas (TO/T$/TC) entre o grupo
 *    e atalho para solicitar testes de perícia T20 via TokenBar.
 *  - Carousel Combat Tracker (`combat-tracker-dock`) & Combate Nativo:
 *    coleta ameaças derrotadas/hostis de um combate e rola o tesouro consolidado da cena.
 *  - Monk's Active Tiles (`monks-active-tiles`): registra ação customizada
 *    `parasita-rolar-tesouro` para rolar tesouros T20 ao acionar um Tile.
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { abrirDialogoParasita, aplicarIconeParasitaNaJanela } from "./ui-helpers.mjs";
import {
  NDS_OFICIAIS,
  TIPOS_TESOURO,
  carregarCatalogoTesouros,
  carregarPoolsNoFoundry,
  detectarConfigTesouroDoAtor,
  formatarCardChatTesouro,
  montarObjetoItemConfigurado,
  rolarTesouroPorND,
} from "./treasure-roller.mjs";

let _ultimoCombateSnapshot = null;
let _tileActionRegistrada = false;

/**
 * Retorna quais módulos integrados estão ativos no mundo atual.
 */
export function obterIntegracoesAtivas() {
  const ativo = (id) => Boolean(globalThis.game?.modules?.get?.(id)?.active);
  return {
    fxmaster: ativo("fxmaster"),
    diceSoNice: ativo("dice-so-nice"),
    monksTokenBar: ativo("monks-tokenbar"),
    monksActiveTiles: ativo("monks-active-tiles"),
    monksTileActionRegistrada: _tileActionRegistrada,
    carouselCombatTracker: ativo("combat-tracker-dock"),
    monksLittleDetails: ativo("monks-little-details"),
    monksSceneNavigation: ativo("monks-scene-navigation"),
    monksWallEnhancement: ativo("monks-wall-enhancement"),
  };
}

/**
 * Coleta os atores de jogadores (type: "character") ativos na cena ou no mundo.
 * Compatível com Monk's TokenBar e também funciona como fallback mesmo sem o módulo ativo.
 */
export function obterAtoresDaTokenBar() {
  const encontrados = new Map();

  // 1. Prioriza tokens de personagens de jogadores presentes na cena atual
  const tokensCena = globalThis.canvas?.tokens?.placeables || [];
  for (const tok of tokensCena) {
    const actor = tok?.actor;
    if (actor?.type === "character" && actor.hasPlayerOwner) {
      encontrados.set(actor.id, actor);
    }
  }

  // 2. Fallback: personagens com dono jogador em game.actors
  if (encontrados.size === 0) {
    const atores = globalThis.game?.actors || [];
    for (const actor of atores) {
      if (actor?.type === "character" && actor.hasPlayerOwner) {
        encontrados.set(actor.id, actor);
      }
    }
  }

  return [...encontrados.values()];
}

/**
 * Calcula a divisão justa de moedas T20 (1 TO = 10 T$ = 100 TC) entre `qtdJogadores`.
 * Função pura para cobertura de testes unitários.
 */
export function calcularDivisaoMoedas(moedas = {}, qtdJogadores = 1) {
  const n = Math.max(1, Math.floor(Number(qtdJogadores) || 1));
  const toOrig = Math.max(0, Math.floor(Number(moedas?.to) || 0));
  const tpOrig = Math.max(0, Math.floor(Number(moedas?.tp) || 0));
  const tcOrig = Math.max(0, Math.floor(Number(moedas?.tc) || 0));

  const totalTC = toOrig * 100 + tpOrig * 10 + tcOrig;
  const porJogadorTC = Math.floor(totalTC / n);
  const restoTC = totalTC % n;

  const decompor = (valorTC) => ({
    to: Math.floor(valorTC / 100),
    tp: Math.floor((valorTC % 100) / 10),
    tc: valorTC % 10,
  });

  return {
    qtdJogadores: n,
    totalTC,
    porJogador: decompor(porJogadorTC),
    resto: decompor(restoTC),
  };
}

function _decomporTC(valorTC) {
  const v = Math.max(0, Math.floor(Number(valorTC) || 0));
  return {
    to: Math.floor(v / 100),
    tp: Math.floor((v % 100) / 10),
    tc: v % 10,
  };
}

function _totalTSDeMoedas(m) {
  const totalTC =
    Math.max(0, Math.floor(Number(m?.to) || 0)) * 100 +
    Math.max(0, Math.floor(Number(m?.tp) || 0)) * 10 +
    Math.max(0, Math.floor(Number(m?.tc) || 0));
  return Number((totalTC / 10).toFixed(1));
}

/**
 * Calcula divisão de moedas igual ou proporcional por pesos personalizados.
 * `participantes`: Array<{ id?: string, name: string, peso?: number }>
 */
export function calcularDivisaoProporcional(moedas = {}, participantes = []) {
  const lista = (Array.isArray(participantes) ? participantes : [])
    .map((p, idx) => ({
      id: p?.id || `p_${idx}`,
      name: String(p?.name || `Jogador ${idx + 1}`),
      peso: Math.max(0, Number(p?.peso ?? 1) || 0),
    }))
    .filter((p) => p.peso > 0);

  const toOrig = Math.max(0, Math.floor(Number(moedas?.to) || 0));
  const tpOrig = Math.max(0, Math.floor(Number(moedas?.tp) || 0));
  const tcOrig = Math.max(0, Math.floor(Number(moedas?.tc) || 0));
  const totalTC = toOrig * 100 + tpOrig * 10 + tcOrig;

  if (!lista.length) {
    return {
      modo: "igual",
      totalTC,
      totalTS: Number((totalTC / 10).toFixed(1)),
      distribuicao: [],
      resto: _decomporTC(totalTC),
    };
  }

  const somaPesos = lista.reduce((acc, p) => acc + p.peso, 0);
  const todosIguais = lista.every((p) => p.peso === lista[0].peso);

  let distribuidoTC = 0;
  const distribuicao = lista.map((p) => {
    const shareTC = Math.floor((totalTC * p.peso) / somaPesos);
    distribuidoTC += shareTC;
    const moedasParte = _decomporTC(shareTC);
    return {
      id: p.id,
      name: p.name,
      peso: p.peso,
      percentual: Math.round((p.peso / somaPesos) * 1000) / 10,
      tcTotal: shareTC,
      totalTS: Number((shareTC / 10).toFixed(1)),
      moedas: moedasParte,
      moedasTexto: _formatarMoedasTexto(moedasParte),
    };
  });

  const restoTC = Math.max(0, totalTC - distribuidoTC);
  return {
    modo: todosIguais ? "igual" : "proporcional",
    totalTC,
    totalTS: Number((totalTC / 10).toFixed(1)),
    distribuicao,
    resto: _decomporTC(restoTC),
    restoTexto: _formatarMoedasTexto(_decomporTC(restoTC)),
  };
}

/**
 * Aplica divisão de moedas (igual ou proporcional) diretamente em `system.dinheiro.{to,tp,tc}`
 * de cada ator informado.
 */
export async function dividirMoedasProporcionalmente(participantesComAtores = [], moedas = {}) {
  const validos = (participantesComAtores || []).filter((p) => p?.actor && Number(p.peso) > 0);
  if (!validos.length) {
    globalThis.ui?.notifications?.warn?.("Nenhum personagem selecionado com peso > 0 para dividir moedas.");
    return null;
  }

  const divisao = calcularDivisaoProporcional(
    moedas,
    validos.map((p) => ({ id: p.actor.id, name: p.actor.name, peso: p.peso }))
  );

  if (divisao.totalTC <= 0) {
    globalThis.ui?.notifications?.info?.("Não há moedas (> 0) para dividir.");
    return divisao;
  }

  for (const parte of divisao.distribuicao) {
    const alvo = validos.find((v) => v.actor.id === parte.id)?.actor;
    if (!alvo) continue;
    const atual = alvo.system?.dinheiro || {};
    await alvo.update({
      "system.dinheiro.to": Number(atual.to || 0) + parte.moedas.to,
      "system.dinheiro.tp": Number(atual.tp || 0) + parte.moedas.tp,
      "system.dinheiro.tc": Number(atual.tc || 0) + parte.moedas.tc,
    });
  }

  globalThis.ui?.notifications?.info?.(
    divisao.modo === "igual"
      ? `Moedas divididas igualmente entre ${divisao.distribuicao.length} personagem(ns)!`
      : `Moedas divididas proporcionalmente entre ${divisao.distribuicao.length} personagem(ns)!`
  );
  return divisao;
}

/**
 * Renderiza o HTML do Card de Tesouro de Combate (estado "pendente" com botão direto
 * ou estado "rolado" convertido in-place com moedas, T$, riquezas, itens, divisão e baú).
 */
export function renderizarCardTesouroCombateHtml(estado = {}) {
  const ameacas = Array.isArray(estado.ameacas) ? estado.ameacas : [];
  const nomesAmeacas = ameacas
    .map((a) => `${escapeHtml(a.nome)} (ND ${escapeHtml(a.nd)})`)
    .join(", ");

  if (estado.status !== "rolado" || !estado.resultado) {
    return `
      <div class="parasita-chat-card parasita-combat-loot-card">
        <h4><i class="fa-solid fa-swords"></i> Combate Encerrado — Tesouro Disponível</h4>
        <p><strong>Ameaças (${ameacas.length}):</strong> ${nomesAmeacas}</p>
        <div style="display:flex; flex-wrap:wrap; gap:0.4rem; margin-top:0.5rem;">
          <button type="button" class="parasita-chat-btn" data-parasita-chat-action="rolarTesouroCombate" style="width:100%; cursor:pointer;">
            <i class="fa-solid fa-coins"></i> Rolar Tesouro do Combate
          </button>
        </div>
      </div>
    `;
  }

  const res = estado.resultado;
  const moedasTxt = _formatarMoedasTexto(res.moedas || {});
  const moedasTS = _totalTSDeMoedas(res.moedas || {});
  const totalRiquezasTS = (res.riquezas || []).reduce((acc, r) => acc + (Number(r.valorTS) || 0), 0);
  const totalGeralTS = Number((moedasTS + totalRiquezasTS).toFixed(1));

  const riquezasHtml = (res.riquezas || []).length
    ? `<p><strong>Riquezas (${res.riquezas.length}):</strong></p><ul>${res.riquezas
        .map((r) => `<li>${escapeHtml(r.nome || r.descricao || "Riqueza")} — <strong>T$ ${escapeHtml(r.valorTS ?? 0)}</strong></li>`)
        .join("")}</ul>`
    : "";

  const itensHtml = (res.itens || []).length
    ? `<p><strong>Itens (${res.itens.length}):</strong></p><ul>${res.itens
        .map((it) => `<li>${escapeHtml(it.nome || it.descricao || "Item")}${it.origemAmeaca ? ` <em>(${escapeHtml(it.origemAmeaca)})</em>` : ""}</li>`)
        .join("")}</ul>`
    : `<p><em>Nenhum item rolado neste combate.</em></p>`;

  let divisaoHtml = `<p><strong>Divisão de Moedas:</strong> <em>Ainda não dividido.</em></p>`;
  if (estado.divisao?.distribuicao?.length) {
    const modoLabel =
      estado.divisao.modo === "igual"
        ? `Dividido igualmente (${estado.divisao.distribuicao.length} personagens)`
        : `Divisão proporcional (${estado.divisao.distribuicao.length} personagens)`;
    const linhasDiv = estado.divisao.distribuicao
      .map(
        (d) =>
          `<li><strong>${escapeHtml(d.name)}</strong> (${escapeHtml(d.percentual)}%): ${escapeHtml(d.moedasTexto)} <em>(T$ ${escapeHtml(d.totalTS)})</em></li>`
      )
      .join("");
    const sobra =
      estado.divisao.resto && (estado.divisao.resto.to || estado.divisao.resto.tp || estado.divisao.resto.tc)
        ? `<p style="margin:0.2rem 0 0;"><em>Sobra não divisível: ${escapeHtml(estado.divisao.restoTexto || _formatarMoedasTexto(estado.divisao.resto))}</em></p>`
        : "";
    divisaoHtml = `<p><strong>Divisão de Moedas:</strong> ${modoLabel}</p><ul>${linhasDiv}</ul>${sobra}`;
  }

  const bauInfo = estado.bau
    ? `<p><strong>Baú no Mapa:</strong> ${estado.bau.aberto ? "🔓 Aberto (itens e moedas liberados)" : "📦 Colocado na cena (fechado)"}</p>`
    : "";

  const btnBau = estado.bau
    ? `<button type="button" class="parasita-chat-btn" data-parasita-chat-action="abrirBauMapa" style="cursor:pointer;"><i class="fa-solid fa-box-open"></i> ${estado.bau.aberto ? "Ver Baú Aberto" : "Abrir Baú & Liberar Saque"}</button>`
    : `<button type="button" class="parasita-chat-btn" data-parasita-chat-action="colocarBauMapa" style="cursor:pointer;"><i class="fa-solid fa-treasure-chest"></i> Colocar Baú no Mapa</button>`;

  return `
    <div class="parasita-chat-card parasita-combat-loot-card">
      <h4><i class="fa-solid fa-coins"></i> Tesouro do Combate (${ameacas.length} ameaça${ameacas.length > 1 ? "s" : ""})</h4>
      <p style="font-size:0.85em;"><strong>Ameaças:</strong> ${nomesAmeacas}</p>
      <p><strong>Moedas:</strong> ${escapeHtml(moedasTxt)} <em>(≈ T$ ${escapeHtml(moedasTS)})</em> · <strong>Total em T$ (Moedas + Riquezas):</strong> T$ ${escapeHtml(totalGeralTS)}</p>
      ${riquezasHtml}
      ${itensHtml}
      ${divisaoHtml}
      ${bauInfo}
      <div style="display:flex; flex-wrap:wrap; gap:0.35rem; margin-top:0.5rem;">
        <button type="button" class="parasita-chat-btn" data-parasita-chat-action="dividirIgual" style="cursor:pointer;"><i class="fa-solid fa-scale-balanced"></i> Dividir Igual</button>
        <button type="button" class="parasita-chat-btn" data-parasita-chat-action="dividirProporcional" style="cursor:pointer;"><i class="fa-solid fa-chart-pie"></i> Proporcional</button>
        ${btnBau}
        <button type="button" class="parasita-chat-btn" data-parasita-chat-action="abrirRolador" style="cursor:pointer;"><i class="fa-solid fa-toolbox"></i> Rolador</button>
      </div>
    </div>
  `;
}

/**
 * Janela Interativa de Saque do Baú de Tesouro (ApplicationV2 — Foundry VTT v14).
 * Substitui a abertura crua da ficha "Personagem do Mestre" (`simple`) por uma interface
 * dedicada com todos os itens reais, moedas, divisão para o grupo e transferência 1-clique.
 */
const _BaseBauApp =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.api?.ApplicationV2
    ? globalThis.foundry.applications.api.HandlebarsApplicationMixin(
        globalThis.foundry.applications.api.ApplicationV2
      )
    : class {};

export class ParasitaBauApp extends _BaseBauApp {
  static DEFAULT_OPTIONS = {
    id: "parasita-bau-tesouro",
    classes: ["parasita-aleatorio", "parasita-bau-tesouro"],
    tag: "section",
    window: {
      title: "ParasitaAleatório — Baú de Tesouro",
      icon: "fa-solid fa-box-open",
      resizable: true,
    },
    position: { width: 580, height: 500 },
    actions: {
      pegarItem: ParasitaBauApp._onPegarItem,
      pegarMoedas: ParasitaBauApp._onPegarMoedas,
      dividirMoedas: ParasitaBauApp._onDividirMoedas,
      pegarTudo: ParasitaBauApp._onPegarTudo,
    },
  };

  static PARTS = {
    body: {
      template: `modules/${MODULE_ID}/parasita_aleatorio/templates/loot-chest.hbs`,
      scrollable: [".parasita-scroll"],
    },
  };

  constructor(actorBau, options = {}) {
    super(options);
    this.actorBau = actorBau;
    this.personagemAlvoId =
      globalThis.canvas?.tokens?.controlled?.[0]?.actor?.type === "character"
        ? globalThis.canvas.tokens.controlled[0].actor.id
        : globalThis.game?.user?.character?.id || "";
  }

  get id() {
    return `parasita-bau-${this.actorBau?.id || "padrao"}`;
  }

  async _prepareContext() {
    const ator = globalThis.game?.actors?.get?.(this.actorBau?.id) || this.actorBau;
    const din = ator?.system?.dinheiro || { to: 0, tp: 0, tc: 0 };
    const moedasTexto = _formatarMoedasTexto(din);
    const moedasTS = _totalTSDeMoedas(din);
    const temMoedas = Number(din.to || 0) > 0 || Number(din.tp || 0) > 0 || Number(din.tc || 0) > 0;

    const itens = Array.from(ator?.items?.values ? ator.items.values() : ator?.items || []).map((it) => ({
      id: it.id,
      name: it.name,
      type: it.type,
      img: it.img || "icons/svg/item-bag.svg",
      preco: Number(it.system?.preco || 0),
      qtdEfeitos: it.effects?.size || 0,
    }));

    const ehGM = Boolean(globalThis.game?.user?.isGM);
    const chars = Array.from(globalThis.game?.actors || [])
      .filter((a) => a.type === "character" && (ehGM || a.isOwner))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

    if (!this.personagemAlvoId || !chars.some((c) => c.id === this.personagemAlvoId)) {
      this.personagemAlvoId = chars[0]?.id || "";
    }

    return {
      nomeBau: ator?.name || "Baú de Tesouro",
      imgBau: ator?.img || `modules/${MODULE_ID}/parasita_aleatorio/assets/bau_aberto.webp`,
      moedasTexto,
      moedasTS,
      temMoedas,
      itens,
      temAlgoNoBau: temMoedas || itens.length > 0,
      personagens: chars.map((c) => ({ id: c.id, name: c.name, selected: c.id === this.personagemAlvoId })),
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);
    const sel = this.element?.querySelector('[name="personagemAlvoId"]');
    if (sel) {
      sel.addEventListener("change", () => {
        this.personagemAlvoId = sel.value;
      });
    }
  }

  _obterDestino() {
    const ator = globalThis.game?.actors?.get?.(this.personagemAlvoId);
    if (!ator) {
      globalThis.ui?.notifications?.warn?.("Selecione um personagem de destino primeiro.");
      return null;
    }
    return ator;
  }

  static async _onPegarItem(_ev, target) {
    if (this._ocupado) return;
    const destino = this._obterDestino();
    if (!destino) return;
    const itemId = target.dataset.itemId;
    const item = this.actorBau?.items?.get?.(itemId);
    if (!item) return;
    this._ocupado = true;
    try {
      const obj = item.toObject();
      delete obj._id;
      await item.delete();
      await destino.createEmbeddedDocuments("Item", [obj]);
      globalThis.ui?.notifications?.info?.(`"${obj.name}" transferido para ${destino.name}!`);
      this.render();
    } finally {
      this._ocupado = false;
    }
  }

  static async _onPegarMoedas() {
    if (this._ocupado) return;
    const destino = this._obterDestino();
    if (!destino) return;
    const din = this.actorBau?.system?.dinheiro || {};
    const to = Number(din.to || 0);
    const tp = Number(din.tp || 0);
    const tc = Number(din.tc || 0);
    if (to + tp + tc <= 0) return;

    this._ocupado = true;
    try {
      await this.actorBau.update({
        "system.dinheiro.to": 0,
        "system.dinheiro.tp": 0,
        "system.dinheiro.tc": 0,
      });
      const atual = destino.system?.dinheiro || {};
      await destino.update({
        "system.dinheiro.to": Number(atual.to || 0) + to,
        "system.dinheiro.tp": Number(atual.tp || 0) + tp,
        "system.dinheiro.tc": Number(atual.tc || 0) + tc,
      });
      globalThis.ui?.notifications?.info?.(`Moedas (${_formatarMoedasTexto({ to, tp, tc })}) transferidas para ${destino.name}!`);
      this.render();
    } finally {
      this._ocupado = false;
    }
  }

  static async _onDividirMoedas() {
    if (this._ocupado) return;
    if (!globalThis.game?.user?.isGM) {
      globalThis.ui?.notifications?.warn?.("Apenas o Mestre (GM) pode dividir moedas entre todos os personagens do grupo.");
      return;
    }
    this._ocupado = true;
    try {
      const din = this.actorBau?.system?.dinheiro || {};
      const atores = obterAtoresDaTokenBar();
      const div = await dividirMoedasProporcionalmente(
        atores.map((a) => ({ actor: a, peso: 1 })),
        din
      );
      if (!div) return;
      await this.actorBau.update({
        "system.dinheiro.to": div.resto?.to || 0,
        "system.dinheiro.tp": div.resto?.tp || 0,
        "system.dinheiro.tc": div.resto?.tc || 0,
      });
      this.render();
    } finally {
      this._ocupado = false;
    }
  }

  static async _onPegarTudo() {
    if (this._ocupado) return;
    const destino = this._obterDestino();
    if (!destino) return;
    this._ocupado = true;
    try {
      const itens = Array.from(this.actorBau?.items?.values() || []);
      if (itens.length) {
        const payloads = itens.map((it) => {
          const o = it.toObject();
          delete o._id;
          return o;
        });
        await this.actorBau.deleteEmbeddedDocuments("Item", itens.map((it) => it.id));
        await destino.createEmbeddedDocuments("Item", payloads);
      }
      const din = this.actorBau?.system?.dinheiro || {};
      const to = Number(din.to || 0);
      const tp = Number(din.tp || 0);
      const tc = Number(din.tc || 0);
      if (to + tp + tc > 0) {
        await this.actorBau.update({ "system.dinheiro.to": 0, "system.dinheiro.tp": 0, "system.dinheiro.tc": 0 });
        const atual = destino.system?.dinheiro || {};
        await destino.update({
          "system.dinheiro.to": Number(atual.to || 0) + to,
          "system.dinheiro.tp": Number(atual.tp || 0) + tp,
          "system.dinheiro.tc": Number(atual.tc || 0) + tc,
        });
      }
      globalThis.ui?.notifications?.info?.(`Todo o conteúdo do baú foi transferido para ${destino.name}!`);
      this.render();
    } finally {
      this._ocupado = false;
    }
  }
}

/**
 * Aguarda um clique do Mestre diretamente no Canvas para posicionar o Baú de Tesouro
 * no quadrado exato clicado (ESC cancela e usa o centro da cena).
 */
export function aguardarCliqueNoMapaParaBau(scene) {
  return new Promise((resolve) => {
    const view = globalThis.canvas?.app?.view;
    const stage = globalThis.canvas?.stage;
    if (!scene || !view || !stage) return resolve(null);

    const gridSize = scene.grid?.size || 100;
    const prevCursor = view.style.cursor;
    view.style.cursor = "crosshair";
    globalThis.ui?.notifications?.info?.(
      "Clique no mapa onde deseja posicionar o Baú de Tesouro (pressione ESC para colocar no centro)."
    );

    const limpar = () => {
      view.style.cursor = prevCursor || "";
      view.removeEventListener("pointerdown", onClick, true);
      window.removeEventListener("keydown", onKey, true);
    };

    const onClick = (ev) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      ev.stopPropagation();
      const rect = view.getBoundingClientRect();
      const local = stage.toLocal({ x: ev.clientX - rect.left, y: ev.clientY - rect.top });
      const snapped = globalThis.canvas?.grid?.getTopLeftPoint?.(local) || {
        x: Math.floor(local.x / gridSize) * gridSize,
        y: Math.floor(local.y / gridSize) * gridSize,
      };
      limpar();
      resolve({ x: Math.round(snapped.x), y: Math.round(snapped.y) });
    };

    const onKey = (ev) => {
      if (ev.key === "Escape") {
        limpar();
        resolve(null);
      }
    };

    view.addEventListener("pointerdown", onClick, true);
    window.addEventListener("keydown", onKey, true);
  });
}

/**
 * Cria um Baú de Tesouro (Actor `simple` em pasta "Baús de Tesouro" + Token na cena ativa se houver)
 * contendo TODAS as moedas, riquezas e itens REAIS (montados via `montarObjetoItemConfigurado`).
 * Quando `escolherPosicaoNoMapa: true` (padrão), direciona o Mestre para clicar no mapa e posicionar o baú.
 */
export async function criarBauTesouroNaCena(
  resultado,
  { nomeBau = "Baú de Tesouro — Combate", catalogo = null, escolherPosicaoNoMapa = true } = {}
) {
  const cat = catalogo || (await carregarCatalogoTesouros().catch(() => null));
  const moedas = resultado?.moedas || { to: 0, tp: 0, tc: 0 };
  const itensEmbedded = [];

  for (const r of resultado?.riquezas || []) {
    itensEmbedded.push({
      name: r.nome || r.descricao || "Riqueza",
      type: "tesouro",
      img: "icons/commodities/gems/gem-faceted-ruby-red.webp",
      system: {
        description: { value: `<p>${escapeHtml(r.descricao || r.nome || "Objeto de valor / pedra preciosa.")}</p>` },
        preco: Number(r.valorTS || 0),
        espacos: 0.5,
      },
    });
  }

  for (const it of resultado?.itens || []) {
    let docObj = null;
    try {
      docObj = await montarObjetoItemConfigurado(it, cat);
    } catch {
      // fallback abaixo
    }
    if (!docObj) {
      docObj = {
        name: it.nomeExibicao || it.nomeBase || it.nome || it.descricao || "Item de Tesouro",
        type: "tesouro",
        img: "icons/svg/item-bag.svg",
        system: {
          description: { value: `<p>${escapeHtml(it.detalhe || it.descricao || it.nomeExibicao || "Item de tesouro.")}</p>` },
          preco: Number(it.preco || it.valorTS || 0),
          espacos: 1,
        },
      };
    }
    delete docObj._id;
    itensEmbedded.push(docObj);
  }

  const imgFechado = `modules/${MODULE_ID}/parasita_aleatorio/assets/bau_fechado.webp`;
  const imgAberto = `modules/${MODULE_ID}/parasita_aleatorio/assets/bau_aberto.webp`;
  const imgAbrindo = `modules/${MODULE_ID}/parasita_aleatorio/assets/bau_abrindo.webp`;

  let pastaBaus = globalThis.game?.folders?.find?.((f) => f.type === "Actor" && f.name === "Baús de Tesouro");
  if (!pastaBaus && globalThis.Folder?.create) {
    pastaBaus = await globalThis.Folder.create({ name: "Baús de Tesouro", type: "Actor", color: "#9a6b24" });
  }

  const atorBau = await globalThis.Actor.create({
    name: nomeBau,
    type: "simple",
    folder: pastaBaus?.id || null,
    img: imgFechado,
    ownership: { default: 3 },
    system: {
      dinheiro: {
        to: Number(moedas.to || 0),
        tp: Number(moedas.tp || 0),
        tc: Number(moedas.tc || 0),
      },
    },
    items: itensEmbedded,
    prototypeToken: {
      name: nomeBau,
      actorLink: true,
      disposition: 0,
      texture: { src: imgFechado },
    },
    flags: {
      [MODULE_ID]: {
        bauTesouro: {
          aberto: false,
          imgFechado,
          imgAberto,
          imgAbrindo,
        },
      },
    },
  });

  const scene = globalThis.canvas?.scene;
  let tokenId = null;
  if (scene) {
    const gridSize = scene.grid?.size || 100;
    const pontoEscolhido = escolherPosicaoNoMapa ? await aguardarCliqueNoMapaParaBau(scene) : null;
    const cx = pontoEscolhido?.x ?? Math.round(((scene.dimensions?.sceneX || 0) + (scene.dimensions?.sceneWidth || 1000) / 2) / gridSize) * gridSize;
    const cy = pontoEscolhido?.y ?? Math.round(((scene.dimensions?.sceneY || 0) + (scene.dimensions?.sceneHeight || 1000) / 2) / gridSize) * gridSize;
    const [tokenDoc] = await scene.createEmbeddedDocuments("Token", [
      {
        name: nomeBau,
        actorId: atorBau.id,
        actorLink: true,
        x: cx,
        y: cy,
        disposition: 0,
        texture: { src: imgFechado },
      },
    ]);
    tokenId = tokenDoc?.id || null;
  }

  globalThis.ui?.notifications?.info?.(
    scene
      ? `Baú "${nomeBau}" colocado no mapa com ${itensEmbedded.length} item(ns) e ${_formatarMoedasTexto(moedas)}!`
      : `Baú "${nomeBau}" criado na pasta "Baús de Tesouro" (${itensEmbedded.length} item(ns) + ${_formatarMoedasTexto(moedas)}) pronto para arrastar ao mapa!`
  );
  return { actorId: atorBau.id, tokenId, sceneId: scene?.id || null, aberto: false };
}

/**
 * Abre o Baú de Tesouro no mapa, troca o ícone para aberto, exibe a animação no Chat
 * e abre a Janela Interativa de Saque (`ParasitaBauApp`) com todos os itens reais e moedas.
 */
export async function abrirBauTesouro(bauInfo) {
  const actor = bauInfo?.documentName === "Actor"
    ? bauInfo
    : globalThis.game?.actors?.get?.(bauInfo?.actorId);
  if (!actor) {
    globalThis.ui?.notifications?.warn?.("Baú de Tesouro não encontrado nos Atores do Mundo.");
    return false;
  }

  const flag = actor.flags?.[MODULE_ID]?.bauTesouro || {};
  const imgAberto = flag.imgAberto || `modules/${MODULE_ID}/parasita_aleatorio/assets/bau_aberto.webp`;
  const imgAbrindo = flag.imgAbrindo || `modules/${MODULE_ID}/parasita_aleatorio/assets/bau_abrindo.webp`;

  const scene = globalThis.game?.scenes?.get?.(bauInfo?.sceneId) || globalThis.canvas?.scene;
  const atualizarTokensDoBau = async () => {
    const alvos = new Map();
    const byId = bauInfo?.tokenId ? scene?.tokens?.get?.(bauInfo.tokenId) : null;
    if (byId) alvos.set(byId.id, byId);
    for (const t of scene?.tokens?.contents || scene?.tokens || []) {
      if (t?.actorId === actor.id) alvos.set(t.id, t);
    }
    for (const t of actor.getActiveTokens?.(false, true) || []) {
      if (t?.id) alvos.set(t.id, t);
    }
    for (const tDoc of alvos.values()) {
      if (tDoc.texture?.src !== imgAberto) {
        await tDoc.update({ "texture.src": imgAberto });
      }
    }
  };

  if (!flag.aberto) {
    await actor.update({
      img: imgAberto,
      "prototypeToken.texture.src": imgAberto,
      [`flags.${MODULE_ID}.bauTesouro.aberto`]: true,
    });
    await atualizarTokensDoBau();
    const din = actor.system?.dinheiro || {};
    const qtdItens = actor.items?.size || 0;
    await globalThis.ChatMessage?.create?.({
      content: `<div class="parasita-chat-card"><h4><i class="fa-solid fa-box-open"></i> ${escapeHtml(actor.name)} Aberto!</h4><div style="text-align:center; margin:0.4rem 0;"><img src="${imgAbrindo}" alt="Baú abrindo" style="max-width:100%; border-radius:6px; border:0;" /></div><p><strong>Moedas:</strong> ${escapeHtml(_formatarMoedasTexto(din))} · <strong>Itens disponíveis:</strong> ${qtdItens}</p><p><em>Clique nos botões da janela do baú para pegar os itens e moedas!</em></p></div>`,
    });
  } else {
    await atualizarTokensDoBau();
  }

  const app = new ParasitaBauApp(actor);
  app.render(true);
  return true;
}

function _formatarMoedasTexto(m) {
  const partes = [];
  if (m.to) partes.push(`${m.to} TO`);
  if (m.tp) partes.push(`${m.tp} T$`);
  if (m.tc) partes.push(`${m.tc} TC`);
  return partes.length ? partes.join(", ") : "0 T$";
}

/**
 * Divide moedas entre os atores informados (ou os personagens ativos na TokenBar/cena)
 * somando diretamente em `system.dinheiro.{to,tp,tc}` e enviando resumo no Chat.
 */
export async function dividirMoedasEntreGrupo(atoresOpcional = null, moedas = {}, opcoes = {}) {
  const atores = Array.isArray(atoresOpcional) && atoresOpcional.length
    ? atoresOpcional
    : obterAtoresDaTokenBar();

  if (!atores.length) {
    globalThis.ui?.notifications?.warn?.(
      "Nenhum personagem de jogador encontrado na cena ou no mundo para dividir as moedas."
    );
    return null;
  }

  const divisao = calcularDivisaoMoedas(moedas, atores.length);
  if (divisao.totalTC <= 0) {
    globalThis.ui?.notifications?.info?.("Não há moedas (> 0) para dividir.");
    return divisao;
  }

  for (const actor of atores) {
    const atual = actor.system?.dinheiro || {};
    await actor.update({
      "system.dinheiro.to": Number(atual.to || 0) + divisao.porJogador.to,
      "system.dinheiro.tp": Number(atual.tp || 0) + divisao.porJogador.tp,
      "system.dinheiro.tc": Number(atual.tc || 0) + divisao.porJogador.tc,
    });
  }

  if (opcoes.enviarChat !== false && globalThis.ChatMessage?.create) {
    const nomesHtml = atores.map((a) => `<li>${escapeHtml(a.name)}</li>`).join("");
    const restoTxt =
      divisao.resto.to || divisao.resto.tp || divisao.resto.tc
        ? `<p><em>Sobra não divisível: ${_formatarMoedasTexto(divisao.resto)}</em></p>`
        : "";
    await globalThis.ChatMessage.create({
      content: `
        <div class="parasita-chat-card">
          <h3><i class="fa-solid fa-coins"></i> Divisão de Moedas — Grupo (${atores.length})</h3>
          <p><strong>Cada personagem recebeu:</strong> ${escapeHtml(_formatarMoedasTexto(divisao.porJogador))}</p>
          <ul>${nomesHtml}</ul>
          ${restoTxt}
        </div>
      `,
    });
  }

  globalThis.ui?.notifications?.info?.(
    `Moedas divididas entre ${atores.length} personagem(ns): ${_formatarMoedasTexto(divisao.porJogador)} cada.`
  );
  return divisao;
}

/**
 * Solicita um teste de perícia T20 via Monk's TokenBar (quando ativo).
 */
export async function solicitarTesteTokenBar(periciaSigla = "perc", cd = null, atoresOpcional = null) {
  const mtb = globalThis.game?.MonksTokenBar;
  if (!mtb || typeof mtb.requestRoll !== "function") {
    globalThis.ui?.notifications?.warn?.(
      "Monk's TokenBar não está ativo neste mundo."
    );
    return false;
  }

  const atores = Array.isArray(atoresOpcional) && atoresOpcional.length
    ? atoresOpcional
    : obterAtoresDaTokenBar();

  const tokens = atores
    .map((a) => a.getActiveTokens?.()?.[0] || { id: a.id, actor: a })
    .filter(Boolean);

  if (!tokens.length) {
    globalThis.ui?.notifications?.warn?.("Nenhum token de jogador disponível para solicitar o teste.");
    return false;
  }

  const opcoesRoll = {
    request: [{ type: "skill", key: String(periciaSigla) }],
    silent: false,
    fastForward: false,
  };
  if (cd !== null && cd !== undefined && Number.isFinite(Number(cd))) {
    opcoesRoll.dc = Number(cd);
  }

  await mtb.requestRoll(tokens, opcoesRoll);
  return true;
}

/**
 * Coleta ameaças (NPCs) de um combate do Foundry / Carousel Combat Tracker.
 * Prioriza ameaças derrotadas; se nenhuma estiver marcada como derrotada, coleta todos os NPCs hostis.
 */
export function coletarAmeacasDoCombate(combat, opcoes = {}) {
  if (!combat?.combatants) return [];
  const lista = Array.from(combat.combatants.values ? combat.combatants.values() : combat.combatants);
  const npcs = [];

  for (const c of lista) {
    const actor = c?.actor;
    if (!actor || actor.type !== "npc") continue;
    const disposicao = c?.token?.disposition ?? actor?.prototypeToken?.disposition ?? -1;
    if (opcoes.incluirAliados !== true && disposicao > 0) continue;

    const cfg = detectarConfigTesouroDoAtor(actor);
    npcs.push({
      id: c.id || actor.id,
      nome: c.name || actor.name || "Ameaça",
      nd: cfg.nd,
      tipoTesouro: cfg.tipoTesouro,
      textoOriginal: cfg.textoOriginal,
      derrotado: Boolean(c.isDefeated || c.defeated || Number(actor.system?.attributes?.pv?.value ?? 1) <= 0),
    });
  }

  const derrotados = npcs.filter((n) => n.derrotado);
  if (opcoes.apenasDerrotados === true) return derrotados;
  return derrotados.length > 0 ? derrotados : npcs;
}

/**
 * Rola e consolida o tesouro de todas as ameaças coletadas de um combate.
 */
export function rolarTesouroConsolidadoCombate(combat, catalogo, opcoes = {}) {
  const ameacas = Array.isArray(combat?.ameacasSnapshot)
    ? combat.ameacasSnapshot
    : coletarAmeacasDoCombate(combat, opcoes);

  const consolidado = {
    nd: "Combate",
    tipoTesouro: "consolidado",
    ameacas,
    moedas: { tc: 0, tp: 0, to: 0 },
    riquezas: [],
    itens: [],
    log: [],
    tesouroMedioCenaTS: 0,
  };

  for (const ameaca of ameacas) {
    const res = rolarTesouroPorND({
      catalogo,
      nd: ameaca.nd,
      tipoTesouro: ameaca.tipoTesouro,
      rng: opcoes.rng,
      pools: opcoes.pools,
      usarPoolCompleto: opcoes.usarPoolCompleto !== false,
      actorOrigem: ameaca.nome,
    });
    if (ameaca.tipoTesouro === "nenhum" && !(res.itens || []).length) {
      consolidado.log.push(`${ameaca.nome} (ND ${ameaca.nd}): Sem tesouro.`);
      continue;
    }
    consolidado.moedas.tc += Number(res.moedas?.tc || 0);
    consolidado.moedas.tp += Number(res.moedas?.tp || 0);
    consolidado.moedas.to += Number(res.moedas?.to || 0);
    consolidado.tesouroMedioCenaTS += Number(res.tesouroMedioCenaTS || 0);

    for (const r of res.riquezas || []) {
      consolidado.riquezas.push({ ...r, origemAmeaca: ameaca.nome });
    }
    for (const item of res.itens || []) {
      consolidado.itens.push({ ...item, origemAmeaca: ameaca.nome });
    }
    consolidado.log.push(`— ${ameaca.nome} (ND ${ameaca.nd} · ${ameaca.tipoTesouro}) —`);
    for (const linha of res.log || []) {
      consolidado.log.push(linha);
    }
  }

  return consolidado;
}

/**
 * Abre o Rolador de Tesouros já preenchido com o tesouro consolidado do combate atual
 * (ou do último combate recém-encerrado).
 */
export async function rolarTesouroDoCombateAtual(abrirRoladorTesouros, combatOpcional = null) {
  const combat = combatOpcional || globalThis.game?.combat || _ultimoCombateSnapshot;
  if (!combat) {
    globalThis.ui?.notifications?.warn?.("Nenhum combate ativo ou recém-encerrado encontrado.");
    return null;
  }

  const catalogo = await carregarCatalogoTesouros();
  const pools = await carregarPoolsNoFoundry();
  const resultado = rolarTesouroConsolidadoCombate(combat, catalogo, {
    pools,
    usarPoolCompleto: true,
  });

  if (!resultado.ameacas.length) {
    globalThis.ui?.notifications?.warn?.("Nenhuma ameaça hostil encontrada neste combate.");
    return null;
  }

  return abrirRoladorTesouros(null, {
    resultadoInicial: resultado,
    tituloOrigem: `Combate (${resultado.ameacas.length} ameaça${resultado.ameacas.length > 1 ? "s" : ""})`,
  });
}

/**
 * Registra os hooks opcionais do Bloco B:
 *  - `setupTileActions` para Monk's Active Tiles
 *  - `deleteCombat` para capturar snapshot das ameaças do combate recém-encerrado
 */
export function registrarHooksIntegracoes({ abrirRoladorTesouros } = {}) {
  if (typeof globalThis.Hooks === "undefined") return;

  // 1. Monk's Active Tiles: ação customizada "Rolar Tesouro T20"
  globalThis.Hooks.on("setupTileActions", (app) => {
    if (!app?.registerTileAction) return;
    try {
      app.registerTileAction("t20-extras", "parasita-rolar-tesouro", {
        name: "ParasitaAleatório: Rolar Tesouro T20",
        ctrls: [
          {
            id: "nd",
            name: "Nível de Desafio (ND)",
            type: "list",
            list: () =>
              Object.fromEntries(NDS_OFICIAIS.map((nd) => [String(nd), `ND ${nd}`])),
            defvalue: "1",
          },
          {
            id: "tipoTesouro",
            name: "Tipo de Tesouro",
            type: "list",
            list: () =>
              Object.fromEntries(TIPOS_TESOURO.map((t) => [t.id, t.label])),
            defvalue: "padrao",
          },
          {
            id: "sussurroGM",
            name: "Sussurrar apenas para o Mestre",
            type: "checkbox",
            defvalue: true,
          },
        ],
        fn: async (args = {}) => {
          const nd = args.action?.data?.nd || "1";
          const tipo = args.action?.data?.tipoTesouro || "padrao";
          const sussurro = args.action?.data?.sussurroGM !== false;
          const catalogo = await carregarCatalogoTesouros();
          const pools = await carregarPoolsNoFoundry();
          const resultado = rolarTesouroPorND({
            catalogo,
            nd,
            tipoTesouro: tipo,
            pools,
            usarPoolCompleto: true,
          });
          const html = formatarCardChatTesouro(resultado, { titulo: `Tesouro do Tile (ND ${nd})` });
          const whisper = sussurro
            ? (globalThis.game?.users?.filter?.((u) => u.isGM) || []).map((u) => u.id)
            : [];
          await globalThis.ChatMessage?.create?.({ content: html, whisper });
          return resultado;
        },
      });
      _tileActionRegistrada = true;
    } catch (err) {
      console.warn("[ParasitaAleatório] Falha ao registrar ação no Monk's Active Tiles:", err);
    }
  });

  // 2. Combate / Carousel Combat Tracker: captura snapshot ao encerrar combate com botão direto (apenas activeGM)
  globalThis.Hooks.on("deleteCombat", (combat) => {
    if (!globalThis.game?.users?.activeGM?.isSelf) return;
    const ameacas = coletarAmeacasDoCombate(combat);
    if (!ameacas.length) return;
    _ultimoCombateSnapshot = { ameacasSnapshot: ameacas };

    const gmIds = (globalThis.game?.users?.filter?.((u) => u.isGM) || []).map((u) => u.id);
    const estadoInicial = { status: "pendente", ameacas, resultado: null, divisao: null, bau: null };
    globalThis.ChatMessage?.create?.({
      whisper: gmIds,
      content: renderizarCardTesouroCombateHtml(estadoInicial),
      flags: { [MODULE_ID]: { tesouroCombate: estadoInicial } },
    });
  });

  // 3. Interações diretas nos botões do Card de Tesouro de Combate (Foundry v14 renderChatMessageHTML + fallback)
  const _bindBotoesCardCombate = (message, htmlEl) => {
    const root = htmlEl instanceof HTMLElement ? htmlEl : htmlEl?.[0];
    if (!root) return;
    const botoes = root.querySelectorAll("[data-parasita-chat-action]");
    if (!botoes.length) return;

    botoes.forEach((btn) => {
      if (btn.dataset.parasitaBound) return;
      btn.dataset.parasitaBound = "1";
      btn.addEventListener("click", async (ev) => {
        ev.preventDefault();
        if (btn.disabled) return;
        const acao = btn.dataset.parasitaChatAction;
        const estado = foundry.utils.deepClone(message.flags?.[MODULE_ID]?.tesouroCombate || {});
        btn.disabled = true;
        try {
          if (acao === "rolarTesouroCombate") {
            if (!globalThis.game?.user?.isGM || estado.status === "rolado") return;
            const catalogo = await carregarCatalogoTesouros();
            const pools = await carregarPoolsNoFoundry();
            const resultado = rolarTesouroConsolidadoCombate(
              { ameacasSnapshot: estado.ameacas || _ultimoCombateSnapshot?.ameacasSnapshot || [] },
              catalogo,
              { pools, usarPoolCompleto: true }
            );
            const novoEstado = { ...estado, status: "rolado", resultado };
            await message.update({
              content: renderizarCardTesouroCombateHtml(novoEstado),
              [`flags.${MODULE_ID}.tesouroCombate`]: novoEstado,
            });
            return;
          }

          if (acao === "dividirIgual") {
            if (!globalThis.game?.user?.isGM || !estado.resultado) return;
            if (estado.divisao) {
              globalThis.ui?.notifications?.warn?.("As moedas deste combate já foram divididas.");
              return;
            }
            const atores = obterAtoresDaTokenBar();
            const divisao = await dividirMoedasProporcionalmente(
              atores.map((a) => ({ actor: a, peso: 1 })),
              estado.resultado.moedas || {}
            );
            if (!divisao) return;
            const novoEstado = { ...estado, divisao };
            await message.update({
              content: renderizarCardTesouroCombateHtml(novoEstado),
              [`flags.${MODULE_ID}.tesouroCombate`]: novoEstado,
            });
            return;
          }

          if (acao === "dividirProporcional") {
            if (!globalThis.game?.user?.isGM || !estado.resultado) return;
            if (estado.divisao) {
              globalThis.ui?.notifications?.warn?.("As moedas deste combate já foram divididas.");
              return;
            }
            const atores = obterAtoresDaTokenBar();
            if (!atores.length) {
              globalThis.ui?.notifications?.warn?.("Nenhum personagem de jogador encontrado para dividir.");
              return;
            }
            const linhas = atores
              .map(
                (a) =>
                  `<div style="display:flex; justify-content:space-between; align-items:center; gap:0.5rem; margin-bottom:0.35rem;">
                    <label style="flex:1;"><strong>${escapeHtml(a.name)}</strong></label>
                    <input type="number" name="peso_${a.id}" value="1" min="0" step="0.5" style="width:5rem;" />
                  </div>`
              )
              .join("");
            await abrirDialogoParasita({
              tipo: "prompt",
              classes: ["parasita-divisao-moedas-dialog"],
              title: "Divisão Proporcional de Moedas (Pesos / Partes)",
              width: 520,
              content: `<p>Informe o peso ou percentual de cada personagem (ex.: 2, 1, 1 ou 50, 25, 25):</p>${linhas}`,
              rejectClose: false,
              ok: {
                label: "Aplicar Divisão",
                callback: async (event, button) => {
                  const form = button.form;
                  const parts = atores.map((a) => ({
                    actor: a,
                    peso: Number(form?.querySelector?.(`[name="peso_${a.id}"]`)?.value ?? 1),
                  }));
                  const divisao = await dividirMoedasProporcionalmente(parts, estado.resultado.moedas || {});
                  if (!divisao) return;
                  const novoEstado = { ...estado, divisao };
                  await message.update({
                    content: renderizarCardTesouroCombateHtml(novoEstado),
                    [`flags.${MODULE_ID}.tesouroCombate`]: novoEstado,
                  });
                },
              },
            });
          return;
        }

        if (acao === "colocarBauMapa") {
          if (!globalThis.game?.user?.isGM || !estado.resultado) return;
          const bau = await criarBauTesouroNaCena(estado.resultado);
          if (!bau) return;
          const novoEstado = { ...estado, bau };
          await message.update({
            content: renderizarCardTesouroCombateHtml(novoEstado),
            [`flags.${MODULE_ID}.tesouroCombate`]: novoEstado,
          });
          return;
        }

        if (acao === "abrirBauMapa") {
          if (!estado.bau) return;
          const abriu = await abrirBauTesouro(estado.bau);
          if (abriu && !estado.bau.aberto && globalThis.game?.user?.isGM) {
            const novoEstado = { ...estado, bau: { ...estado.bau, aberto: true } };
            await message.update({
              content: renderizarCardTesouroCombateHtml(novoEstado),
              [`flags.${MODULE_ID}.tesouroCombate`]: novoEstado,
            });
          }
          return;
        }

        if (acao === "abrirRolador" && typeof abrirRoladorTesouros === "function") {
          abrirRoladorTesouros(null, {
            resultadoInicial: estado.resultado,
            tituloOrigem: `Combate (${(estado.ameacas || []).length} ameaças)`,
          });
        }
        } finally {
          btn.disabled = false;
        }
      });
    });
  };

  globalThis.Hooks.on("renderChatMessageHTML", _bindBotoesCardCombate);
  globalThis.Hooks.on("renderChatMessage", _bindBotoesCardCombate);

  // 4. Ao abrir a ficha de um Baú de Tesouro (duplo clique no token no mapa),
  // redireciona automaticamente da ficha crua "Personagem do Mestre" para a janela `ParasitaBauApp`
  const _interceptarFichaBau = (sheet) => {
    const actor = sheet?.document || sheet?.actor;
    if (!actor?.flags?.[MODULE_ID]?.bauTesouro) return;
    setTimeout(() => {
      try {
        sheet.close?.();
      } catch {
        // ignora
      }
      abrirBauTesouro(actor);
    }, 0);
  };
  globalThis.Hooks.on("renderActorSheetV2", _interceptarFichaBau);
  globalThis.Hooks.on("renderActorSheet", _interceptarFichaBau);
}
