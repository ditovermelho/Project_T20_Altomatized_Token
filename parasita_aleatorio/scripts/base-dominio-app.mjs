/**
 * ParasitaAleatório — Assistente de Base & Domínio T20 (Heróis de Arton, pp. 246 & 314)
 *
 * Acoplado nativamente à ficha de Base (`Actor` type="bases"):
 * - Aplica e valida as regras oficiais de Bases (Porte, limite de Cômodos, 1 Mobília/Cômodo,
 *   Segurança, Residentes e sincronização de ActiveEffects `grantedFromBase` em 1 clique).
 * - Quando a regra opcional `dominios` está ativa em Regras Opcionais da Campanha,
 *   libera automaticamente a seção de Domínio (Nível, Terreno, Popularidade, LO, Fortificações,
 *   limite de 3×Nível Construções e adição em 1 clique de Construções como `type: "comodo"`).
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { lerRegrasOpcionais } from "./regras-opcionais.mjs";
import { aplicarIconeParasitaNaJanela, preservarEstadoAcordeoes } from "./ui-helpers.mjs";
import { executarTurnoDominio, resolverGuerraEmMassa } from "./core-rules-engine.mjs";

export const FLAG_BASE_CONFIG = "baseConfig";
export const FLAG_DOMINIO_CONFIG = "dominioConfig";

let _cacheBasesDominios = null;

export async function carregarCatalogoBasesDominios() {
  if (_cacheBasesDominios) return _cacheBasesDominios;
  const resp = await fetch(`modules/${MODULE_ID}/parasita_aleatorio/data/bases_dominios.json`);
  if (!resp.ok) throw new Error(`Falha ao carregar bases_dominios.json (${resp.status})`);
  _cacheBasesDominios = await resp.json();
  return _cacheBasesDominios;
}

/**
 * Calcula métricas oficiais de uma Base (e do Domínio, quando ativo) a partir da ficha `Actor` type="bases".
 */
export function avaliarRegrasBaseDominio(actor, catalogo, opcoes = {}) {
  const portes = catalogo?.portes_base || [];
  const terrenos = catalogo?.terrenos_dominio || [];
  const pops = catalogo?.popularidade_dominio || [];

  const baseFlag = (typeof actor?.getFlag === "function" ? actor.getFlag(MODULE_ID, FLAG_BASE_CONFIG) : null) || {};
  const domFlag = (typeof actor?.getFlag === "function" ? actor.getFlag(MODULE_ID, FLAG_DOMINIO_CONFIG) : null) || {};

  const porteId = opcoes.porteId || baseFlag.porteId || "casebre";
  const porte = portes.find((p) => p.id === porteId) || portes[1] || { id: "casebre", nome: "Casebre", comodosMax: 3, manutencao: 100, segurancaBase: 1 };

  const items = Array.from(actor?.items || []);
  const comodos = items.filter((i) => i.type === "comodo");
  const mobilias = items.filter((i) => i.type === "mobilia");
  const construcoesDominio = comodos.filter((i) => Boolean(i.flags?.[MODULE_ID]?.construcaoDominio || i.system?.tags?.includes("dominio")));
  const comodosBase = comodos.filter((i) => !construcoesDominio.includes(i));

  const comodosSemEfeito = [...comodos, ...mobilias].filter(
    (i) => Boolean(i.system?.residentes) && (!i.effects || (i.effects.size ?? i.effects.length ?? 0) === 0)
  );

  const residentesIds = Array.from(actor?.system?.residentes || []);
  const avisosBase = [];
  if (comodosBase.length > porte.comodosMax) {
    avisosBase.push(`Cômodos de Base (${comodosBase.length}) acima do limite do porte ${porte.nome} (máx. ${porte.comodosMax}).`);
  }
  if (mobilias.length > comodos.length) {
    avisosBase.push(`Mobílias (${mobilias.length}) acima do limite de 1 por cômodo (${comodos.length}).`);
  }
  if (comodosSemEfeito.length > 0) {
    avisosBase.push(`${comodosSemEfeito.length} cômodo(s)/mobília(s) com 'Residentes' ativo ainda sem ActiveEffect configurado.`);
  }

  // Domínio (Regra Opcional)
  const nivelDominio = Math.max(1, Number(opcoes.nivelDominio ?? domFlag.nivel ?? 1));
  const terrenoId = opcoes.terrenoId || domFlag.terrenoId || "planicie";
  const terreno = terrenos.find((t) => t.id === terrenoId) || terrenos[0] || { id: "planicie", nome: "Planície", nivelMax: 6, potencialMagico: 4 };
  const popId = opcoes.popularidadeId || domFlag.popularidadeId || "tolerado";
  const popularidade = pops.find((p) => p.id === popId) || pops[2] || { id: "tolerado", nome: "Tolerado", modAcoes: 0 };
  const tesouroLO = Number(opcoes.tesouroLO ?? domFlag.tesouroLO ?? 0);
  const limiteConstrucoes = nivelDominio * 3;

  // Soma fortificação das construções defensivas (Forte/Castelo + Paliçada/Muralha)
  const nomesConst = new Set(construcoesDominio.map((c) => String(c.name || "").toLowerCase()));
  let fortificacao = 0;
  if (Array.from(nomesConst).some((n) => n.includes("castelo"))) fortificacao += 5;
  else if (Array.from(nomesConst).some((n) => n.includes("forte"))) fortificacao += 2;
  if (Array.from(nomesConst).some((n) => n.includes("muralha"))) fortificacao += 5;
  else if (Array.from(nomesConst).some((n) => n.includes("paliçada") || n.includes("palicada"))) fortificacao += 2;

  const avisosDominio = [];
  if (nivelDominio > terreno.nivelMax) {
    avisosDominio.push(`Nível do Domínio (${nivelDominio}) excede o máximo padrão do terreno ${terreno.nome} (${terreno.nivelMax}).`);
  }
  if (construcoesDominio.length > limiteConstrucoes) {
    avisosDominio.push(`Construções (${construcoesDominio.length}) acima do limite de 3 × Nível (${limiteConstrucoes}).`);
  }

  return {
    porte,
    comodosBaseCount: comodosBase.length,
    mobiliasCount: mobilias.length,
    totalComodos: comodos.length,
    residentesCount: residentesIds.length,
    comodosSemEfeitoNomes: comodosSemEfeito.map((i) => i.name),
    avisosBase,
    dominio: {
      nivel: nivelDominio,
      terreno,
      popularidade,
      tesouroLO,
      fortificacao,
      construcoesCount: construcoesDominio.length,
      limiteConstrucoes,
      avisosDominio,
    },
  };
}

/**
 * Sincroniza todos os ActiveEffects de Cômodos/Mobílias (`system.residentes === true`)
 * diretamente para os jogadores listados em `baseActor.system.residentes` (padrão oficial `grantedFromBase`).
 */
export async function sincronizarEfeitosBaseParaResidentes(baseActor) {
  if (!baseActor || baseActor.type !== "bases") {
    return { residentesAtualizados: 0, efeitosAplicados: 0 };
  }
  const toCreate = [];
  for (const item of baseActor.items || []) {
    if (!["comodo", "mobilia"].includes(item.type)) continue;
    if (!item.system?.residentes || !item.effects?.size) continue;
    for (const effect of item.effects) {
      const effectData = effect.toObject ? effect.toObject() : effect.toJSON();
      delete effectData._id;
      effectData.transfer = false;
      effectData.flags = effectData.flags || {};
      effectData.flags.tormenta20 = { ...(effectData.flags.tormenta20 || {}), grantedFromBase: true };
      toCreate.push(effectData);
    }
  }

  let residentesAtualizados = 0;
  for (const id of Array.from(baseActor.system?.residentes || [])) {
    const res = game.actors?.get(id);
    if (!res || !res.isOwner) continue;
    const antigosIds = (res.effects || [])
      .filter((ef) => ef.getFlag?.("tormenta20", "grantedFromBase"))
      .map((ef) => ef.id);
    if (antigosIds.length) {
      await res.deleteEmbeddedDocuments("ActiveEffect", antigosIds);
    }
    if (toCreate.length) {
      await res.createEmbeddedDocuments("ActiveEffect", toCreate);
    }
    residentesAtualizados += 1;
  }

  return { residentesAtualizados, efeitosAplicados: toCreate.length };
}

const _BaseApp =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.api?.ApplicationV2
    ? foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2)
    : class {};

export class ParasitaBaseDominioApp extends _BaseApp {
  static DEFAULT_OPTIONS = {
    id: "parasita-base-dominio",
    classes: ["parasita-aleatorio", "parasita-base-dominio"],
    tag: "form",
    window: {
      title: "ParasitaAleatório — Base & Domínio T20",
      icon: "fa-solid fa-chess-rook",
      resizable: true,
    },
    position: {
      width: 660,
      height: 620,
    },
    actions: {
      salvarConfigBaseDominio: ParasitaBaseDominioApp._onSalvarConfig,
      sincronizarResidentes: ParasitaBaseDominioApp._onSincronizarResidentes,
      adicionarConstrucaoDominio: ParasitaBaseDominioApp._onAdicionarConstrucao,
      executarTurnoDominio: ParasitaBaseDominioApp._onExecutarTurnoDominio,
      resolverGuerraMassa: ParasitaBaseDominioApp._onResolverGuerraMassa,
    },
  };

  static PARTS = {
    body: {
      template: "modules/t20-extras/parasita_aleatorio/templates/base-dominio.hbs",
      scrollable: [".parasita-scroll"],
    },
  };

  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
    const baseFlag = actor?.getFlag?.(MODULE_ID, FLAG_BASE_CONFIG) || {};
    const domFlag = actor?.getFlag?.(MODULE_ID, FLAG_DOMINIO_CONFIG) || {};
    this.estado = {
      porteId: baseFlag.porteId || "casebre",
      nivelDominio: Number(domFlag.nivel ?? 1),
      terrenoId: domFlag.terrenoId || "planicie",
      popularidadeId: domFlag.popularidadeId || "tolerado",
      tesouroLO: Number(domFlag.tesouroLO ?? 0),
      unidadesCount: Number(domFlag.unidadesCount ?? 0),
      poderInimigoGuerra: 10,
      construcaoSel: "Adega",
      ultimoTurnoTexto: "",
      ultimaGuerraTexto: "",
    };
  }

  async _prepareContext() {
    const cat = await carregarCatalogoBasesDominios();
    const regras = lerRegrasOpcionais();
    const aval = avaliarRegrasBaseDominio(this.actor, cat, this.estado);

    return {
      nomeBase: this.actor?.name || "Base",
      ehGM: Boolean(game.user?.isGM),
      dominioAtivo: Boolean(regras.dominios),
      estado: this.estado,
      aval,
      portes: (cat.portes_base || []).map((p) => ({ ...p, selected: p.id === this.estado.porteId })),
      terrenos: (cat.terrenos_dominio || []).map((t) => ({ ...t, selected: t.id === this.estado.terrenoId })),
      popularidades: (cat.popularidade_dominio || []).map((p) => ({ ...p, selected: p.id === this.estado.popularidadeId })),
      construcoes: (cat.construcoes || []).map((c) => ({ ...c, selected: c.nome === this.estado.construcaoSel })),
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);
    preservarEstadoAcordeoes(this);
    const root = this.element;
    if (!root) return;
    root.querySelectorAll("input, select").forEach((el) => {
      el.addEventListener("change", () => {
        if (!el.name) return;
        this.estado[el.name] = el.type === "number" ? Number(el.value || 0) : el.value;
        if (["porteId", "nivelDominio", "terrenoId", "popularidadeId"].includes(el.name)) {
          this.render();
        }
      });
    });
  }

  static async _onSalvarConfig() {
    if (!this.actor?.isOwner && !game.user?.isGM) return;
    await this.actor.setFlag(MODULE_ID, FLAG_BASE_CONFIG, { porteId: this.estado.porteId });
    await this.actor.setFlag(MODULE_ID, FLAG_DOMINIO_CONFIG, {
      nivel: this.estado.nivelDominio,
      terrenoId: this.estado.terrenoId,
      popularidadeId: this.estado.popularidadeId,
      tesouroLO: this.estado.tesouroLO,
      unidadesCount: this.estado.unidadesCount,
    });
    ui.notifications?.info(`Configurações de Base/Domínio salvas em "${this.actor.name}".`);
    this.render();
  }

  static async _onSincronizarResidentes() {
    const res = await sincronizarEfeitosBaseParaResidentes(this.actor);
    ui.notifications?.info(
      `Base "${this.actor.name}": ${res.efeitosAplicados} efeito(s) sincronizado(s) para ${res.residentesAtualizados} residente(s).`
    );
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><strong>${escapeHtml(this.actor.name)} — Efeitos de Base/Domínio Sincronizados</strong><br>${res.efeitosAplicados} efeito(s) aplicado(s) em ${res.residentesAtualizados} residente(s).</div>`,
    });
    this.render();
  }

  static async _onAdicionarConstrucao() {
    const cat = await carregarCatalogoBasesDominios();
    const c = (cat.construcoes || []).find((x) => x.nome === this.estado.construcaoSel);
    if (!c) return;
    const itemPayload = {
      name: `${c.nome} (Domínio)`,
      type: "comodo",
      img: "icons/environment/settlement/city-hall.webp",
      system: {
        description: { value: `<p><strong>Construção de Domínio (${c.pericia}) · ${c.custoLO} LO.</strong></p><p>${c.beneficio}.</p>`, unidentified: "" },
        source: "Herois de Arton, p318",
        tags: ["dominio", c.pericia.toLowerCase()],
        preco: c.custoLO * 1000,
        residentes: Boolean(c.residentes),
      },
      effects: c.residentes
        ? [
            {
              name: `Domínio — ${c.nome}`,
              type: "base",
              img: "icons/environment/settlement/city-hall.webp",
              system: {
                changes: [],
                onuse: !c.temEfeitoPassivo,
                abilityUse: { description: c.beneficio, automatic: false, aumenta: false, custo: null, names: [], types: ["self"] },
              },
              description: `<p>${c.beneficio}.</p>`,
              transfer: false,
            },
          ]
        : [],
      flags: { [MODULE_ID]: { construcaoDominio: true, pericia: c.pericia, custoLO: c.custoLO } },
    };
    await this.actor.createEmbeddedDocuments("Item", [itemPayload]);
    ui.notifications?.info(`Construção "${c.nome} (Domínio)" adicionada à ficha "${this.actor.name}".`);
    this.render();
  }

  static async _onExecutarTurnoDominio() {
    const cat = await carregarCatalogoBasesDominios();
    const aval = avaliarRegrasBaseDominio(this.actor, cat, this.estado);
    const res = executarTurnoDominio({
      nivel: aval.dominio.nivel,
      popularidadeMod: aval.dominio.popularidade.modAcoes,
      tesouroLO: this.estado.tesouroLO,
      unidadesCount: this.estado.unidadesCount,
    });
    this.estado.tesouroLO = res.saldoFinalLO;
    this.estado.ultimoTurnoTexto = `Impostos (1d20=${res.d20} → total ${res.totalImpostos}): +${res.ganhoLO} LO − ${res.manutencaoUnidades} LO (unidades) = ${res.saldoFinalLO} LO.`;
    await this.actor.setFlag(MODULE_ID, FLAG_DOMINIO_CONFIG, {
      nivel: this.estado.nivelDominio,
      terrenoId: this.estado.terrenoId,
      popularidadeId: this.estado.popularidadeId,
      tesouroLO: this.estado.tesouroLO,
      unidadesCount: this.estado.unidadesCount,
    });
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><strong>${escapeHtml(this.actor.name)} — Turno de Domínio</strong><br>${this.estado.ultimoTurnoTexto}</div>`,
    });
    this.render();
  }

  static async _onResolverGuerraMassa() {
    const cat = await carregarCatalogoBasesDominios();
    const aval = avaliarRegrasBaseDominio(this.actor, cat, this.estado);
    const poderAliado = Math.max(1, this.estado.unidadesCount * 3 + aval.dominio.nivel * 2);
    const res = resolverGuerraEmMassa({
      poderAliado,
      fortificacao: aval.dominio.fortificacao,
      poderInimigo: this.estado.poderInimigoGuerra,
    });
    this.estado.ultimaGuerraTexto = `${res.resultado} — Aliados: ${res.totAli} (d20=${res.rAli} + poder ${poderAliado} + fort. ${aval.dominio.fortificacao}) vs. Inimigo: ${res.totIni} (d20=${res.rIni}).`;
    await ChatMessage.create({
      content: `<div class="parasita-chat-card"><strong>${escapeHtml(this.actor.name)} — Guerra em Massa</strong><br>${this.estado.ultimaGuerraTexto}</div>`,
    });
    this.render();
  }
}

export function abrirAssistenteBaseDominio(actor) {
  if (!actor || actor.type !== "bases") {
    ui.notifications?.warn("Abra uma ficha de Base para usar o Assistente de Base & Domínio.");
    return null;
  }
  const app = new ParasitaBaseDominioApp(actor);
  app.render(true);
  return app;
}
