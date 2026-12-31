/**
 * ParasitaAleatório — Observador Ao Vivo do Assistente para o GM (`wizard-monitor.mjs`)
 *
 * Permite que o Mestre acompanhe em tempo real (via socket `wizardLiveSync`)
 * as escolhas que cada Jogador está fazendo no `ParasitaWizardApp` (Criação Nv 1 ou Subida de Nível).
 */

import { MAPA_SIGLA_PARA_NOME, MODULE_ID } from "./catalog-loader.mjs";
import { registrarHandlerSocket } from "./parasita-socket.mjs";
import { aplicarIconeParasitaNaJanela } from "./ui-helpers.mjs";

const _api = globalThis.foundry?.applications?.api || {};
const ApplicationV2 = _api.ApplicationV2 || class {};
const HandlebarsApplicationMixin = _api.HandlebarsApplicationMixin || ((Base) => Base);

const PASSOS_LABELS = Object.freeze({
  1: "1. Atributos",
  2: "2. Raça",
  3: "3. Origem",
  4: "4. Classe & Perícias",
  5: "5. Divindade",
  6: "6. Equipamento & Resumo",
});

const STATUS_BADGES = Object.freeze({
  aberto: "Aberto",
  editando: "Editando",
  aplicado: "Aplicado",
  fechado: "Fechado",
  ativo: "Ativo",
});

const ATRIBUTO_ORDEM = Object.freeze([
  ["for", "FOR"],
  ["des", "DES"],
  ["con", "CON"],
  ["int", "INT"],
  ["sab", "SAB"],
  ["car", "CAR"],
]);

/** @type {Map<string, Record<string, any>>} */
const _sessoesAtivas = new Map();
/** @type {ParasitaWizardMonitorApp | null} */
let _instanciaMonitor = null;

function _buscarNomePorUuid(lista, uuid) {
  if (!uuid) return "";
  const alvo = String(uuid);
  const arr = Array.isArray(lista) ? lista : [];
  const hit = arr.find((e) => e?.uuid === alvo || e?.id === alvo || e?._id === alvo);
  return hit?.name || "";
}

function _resolverListaUuids(listaIdx, uuids) {
  const arr = Array.isArray(uuids) ? uuids : [];
  const res = [];
  const vistos = new Set();
  for (const u of arr) {
    if (!u) continue;
    const nome = _buscarNomePorUuid(listaIdx, u) || (String(u).includes(".") ? "" : String(u));
    if (nome && !vistos.has(nome)) {
      vistos.add(nome);
      res.push(nome);
    }
  }
  return res;
}

function _formatarAtributosResumo(atributos = {}) {
  const atr = atributos && typeof atributos === "object" ? atributos : {};
  return ATRIBUTO_ORDEM.map(([k, sigla]) => {
    const val = Number(atr[k] ?? 0);
    const sinal = val > 0 ? `+${val}` : String(val);
    return `${sigla} ${sinal}`;
  }).join(" · ");
}

/**
 * Extrai um snapshot leve, puro e serializável do estado atual do `ParasitaWizardApp`.
 *
 * @param {Record<string, any>} app Instância do `ParasitaWizardApp` (ou mock equivalente)
 * @param {{ status?: string }} [opcoes]
 * @returns {{
 *   userId: string,
 *   userName: string,
 *   actorId: string,
 *   actorName: string,
 *   modo: string,
 *   modoLabel: string,
 *   passo: number,
 *   passoLabel: string,
 *   status: string,
 *   statusBadge: string,
 *   aberto: boolean,
 *   atualizadoEm: string,
 *   atributosResumo: string,
 *   raca: string,
 *   origem: string,
 *   classe: string,
 *   divindade: string,
 *   pericias: string[],
 *   poderes: string[],
 *   magias: string[],
 *   equipamentoResumo: string,
 * }}
 */
export function montarSnapshotAssistente(app, { status = "ativo" } = {}) {
  const actor = app?.actor || {};
  const est = app?.estado || {};
  const idx = app?._indices || {};

  const userId = String(globalThis.game?.user?.id || app?._monitorUserId || "anon");
  const userName = String(globalThis.game?.user?.name || app?._monitorUserName || "Jogador");
  const actorId = String(actor.id || actor._id || "");
  const actorName = String(est.nomePersonagem || actor.name || "Sem nome").trim();

  const modo = est.abaAtiva === "subir" ? "subir" : "criacao";
  const modoLabel = modo === "subir" ? "Subir de Nível" : "Criação (Nv 1)";
  const passo = modo === "subir" ? 0 : Math.max(1, Math.min(6, Number(est.passoAtual || 1)));
  const passoLabel = modo === "subir"
    ? `Subir +${Math.max(1, Number(est.niveisASubir || 1))} nível(is)`
    : PASSOS_LABELS[passo] || `Passo ${passo}`;

  const statusNorm = STATUS_BADGES[status] ? status : "ativo";
  const statusBadge = STATUS_BADGES[statusNorm] || "Ativo";
  const aberto = statusNorm !== "fechado" && statusNorm !== "aplicado";

  const atributosAtor = {
    for: actor.system?.atributos?.for?.value ?? actor.system?.atributos?.for?.base ?? 0,
    des: actor.system?.atributos?.des?.value ?? actor.system?.atributos?.des?.base ?? 0,
    con: actor.system?.atributos?.con?.value ?? actor.system?.atributos?.con?.base ?? 0,
    int: actor.system?.atributos?.int?.value ?? actor.system?.atributos?.int?.base ?? 0,
    sab: actor.system?.atributos?.sab?.value ?? actor.system?.atributos?.sab?.base ?? 0,
    car: actor.system?.atributos?.car?.value ?? actor.system?.atributos?.car?.base ?? 0,
  };
  const usarAtributosEstado =
    modo === "criacao" &&
    est.atributos &&
    (est.aplicarAtributos !== false || Object.values(est.atributos).some((v) => Number(v || 0) !== 0));
  const atributosFonte = usarAtributosEstado ? est.atributos : atributosAtor;
  const atributosResumo = _formatarAtributosResumo(atributosFonte);

  const itensAtor = Array.from(
    actor.items?.values?.() || actor.items?.contents || (Array.isArray(actor.items) ? actor.items : [])
  );
  const racaItemAtor = itensAtor.find((i) => i?.type === "raca")?.name || "";
  const racaBase =
    _buscarNomePorUuid(idx.racas, est.racaUuid) ||
    String(app?._racaNomeAtiva || est.racaNome || "").trim() ||
    String(actor.system?.detalhes?.raca || racaItemAtor || "").trim();
  const subEscolhasRaca = _resolverListaUuids(
    idx.poderes,
    Object.values(est.racaEspecialEscolhas || {}).flat()
  );
  const raca = racaBase && subEscolhasRaca.length ? `${racaBase} (${subEscolhasRaca.join(", ")})` : racaBase;

  const origemBase = String(est.origemNome || actor.system?.detalhes?.origem || "").trim();
  const origem =
    origemBase && est.duploFeericoHabilidadeNome
      ? `${origemBase} (${est.duploFeericoHabilidadeNome})`
      : origemBase;

  const classeItemAtor = itensAtor.find((i) => i?.type === "classe")?.name || "";
  let classe = "";
  if (modo === "subir") {
    if (est.modoSubida === "multiclasse") {
      classe =
        _buscarNomePorUuid(idx.classes, est.novaClasseUuid) ||
        String(est.novaClasseNome || app?._classeNomeAtiva || "").trim();
    } else if (est.classeItemId) {
      const clsItem = itensAtor.find((i) => i.id === est.classeItemId || i._id === est.classeItemId);
      classe = clsItem?.name || String(app?._classeNomeAtiva || classeItemAtor || "").trim();
    } else {
      classe = String(app?._classeNomeAtiva || classeItemAtor || "").trim();
    }
  } else {
    classe =
      _buscarNomePorUuid(idx.classes, est.classeUuid) ||
      String(app?._classeNomeAtiva || est.classeNome || classeItemAtor || "").trim();
  }

  const divBase = String(est.divindade || actor.system?.detalhes?.divindade || "").trim();
  const catDivLabel =
    est.categoriaDivindade === "menor"
      ? "Deus Menor"
      : est.categoriaDivindade === "antigo_morto"
      ? "Deus Antigo/Morto"
      : "";
  const divindade = divBase && catDivLabel ? `${divBase} (${catDivLabel})` : divBase;

  const periciasObrigatorias =
    modo === "criacao" && est.marcarPericiasObrigatorias !== false
      ? Array.isArray(app?._periciasObrigatoriasClasse)
        ? app._periciasObrigatoriasClasse
        : Array.isArray(est.periciasObrigatoriasClasse)
        ? est.periciasObrigatoriasClasse
        : []
      : [];

  const periciasRaw = [
    ...periciasObrigatorias,
    ...(Array.isArray(est.racaPericiasLivres) ? est.racaPericiasLivres : []),
    ...(Array.isArray(est.mashinPericias) ? est.mashinPericias : []),
    ...(Array.isArray(est.periciasOrigem) ? est.periciasOrigem : []),
    ...(Array.isArray(est.periciasOpcionais) ? est.periciasOpcionais : []),
    ...(Array.isArray(est.periciasInteligencia) ? est.periciasInteligencia : []),
    ...Object.values(est.escolhasOu || {}),
  ];
  const periciasSet = new Set();
  for (const p of periciasRaw) {
    const s = String(p || "").trim();
    if (!s) continue;
    periciasSet.add(MAPA_SIGLA_PARA_NOME[s] || s);
  }
  const pericias = Array.from(periciasSet);

  const poderesIdxCombinado = [
    ...(Array.isArray(idx.poderes) ? idx.poderes : []),
    ...(Array.isArray(idx.magias) ? idx.magias : []),
  ];
  const poderesBrutos = [
    ...(Array.isArray(est.poderesOrigem) ? est.poderesOrigem : []),
    ...(Array.isArray(est.poderesDivindade) ? est.poderesDivindade : []),
    ...(Array.isArray(est.poderesEscolhidosUuids) ? est.poderesEscolhidosUuids : []),
    est.racaPoderLivreUuid,
    est.poderEscolhaOrigemUuid,
    est.complicacaoUuid,
    est.poderExtraComplicacaoUuid,
    est.objetivoHeroicoUuid,
    est.papelGrupoUuid,
    est.poderPropositoCriacaoUuid,
    est.mashinMaravilhaUuid,
    est.duploFeericoHabilidadeNome,
    ...Object.values(est.escolhasClasseCriacao || {}),
    ...Object.values(est.escolhasClasseSubida || {}),
  ];
  const poderes = _resolverListaUuids(poderesIdxCombinado, poderesBrutos);

  const magiasBrutas = [
    ...(Array.isArray(est.magiasRaciaisUuids) ? est.magiasRaciaisUuids : []),
    ...(Array.isArray(est.magiasClasseCriacaoUuids) ? est.magiasClasseCriacaoUuids : []),
    ...(Array.isArray(est.magiasSubidaUuids) ? est.magiasSubidaUuids : []),
  ];
  const magias = _resolverListaUuids(idx.magias, magiasBrutas);

  let equipamentoResumo = "";
  if (modo === "subir") {
    const distNome = _buscarNomePorUuid(idx.distincoes, est.distincaoUuid);
    equipamentoResumo = distNome
      ? `+${Math.max(1, Number(est.niveisASubir || 1))} nível(is) · Distinção: ${distNome}`
      : `+${Math.max(1, Number(est.niveisASubir || 1))} nível(is)`;
  } else if (est.incluirEquipamentoInicial === false) {
    const itemOrNome = _buscarNomePorUuid(idx.equipamentos, est.armaOrigemUuid || est.itemOrigemUuid);
    equipamentoResumo = itemOrNome ? `Origem: ${itemOrNome} (inicial desativado)` : "Equipamento inicial desativado";
  } else {
    const partes = [];
    const itemOr = _buscarNomePorUuid(idx.equipamentos, est.armaOrigemUuid || est.itemOrigemUuid);
    const armaS = _buscarNomePorUuid(idx.equipamentos, est.armaSimplesInicialUuid);
    const armaM = _buscarNomePorUuid(idx.equipamentos, est.armaMarcialInicialUuid);
    if (itemOr) partes.push(`Origem: ${itemOr}`);
    if (armaS) partes.push(armaS);
    if (armaM) partes.push(armaM);
    if (est.armaduraInicialNome) partes.push(est.armaduraInicialNome);
    if (est.incluirEscudoInicial && app?._proficienteEscudos !== false) partes.push("Escudo leve");
    if (est.rolarDinheiroInicial) partes.push("4d6 T$");
    equipamentoResumo = partes.join(" · ") || "Padrão T20";
  }

  return {
    userId,
    userName,
    actorId,
    actorName,
    modo,
    modoLabel,
    passo,
    passoLabel,
    status: statusNorm,
    statusBadge,
    aberto,
    atualizadoEm: new Date().toISOString(),
    atributosResumo,
    raca,
    origem,
    classe,
    divindade,
    pericias,
    poderes,
    magias,
    equipamentoResumo,
  };
}

/**
 * Retorna a lista ordenada de sessões acompanhadas pelo Observador (abertas primeiro).
 *
 * @returns {Array<Record<string, any>>}
 */
export function obterSessoesAssistenteAtivas() {
  return Array.from(_sessoesAtivas.values()).sort((a, b) => {
    if (Boolean(a.aberto) !== Boolean(b.aberto)) return a.aberto ? -1 : 1;
    return String(b.atualizadoEm || "").localeCompare(String(a.atualizadoEm || ""));
  });
}

/**
 * Limpa todas as sessões armazenadas em memória (útil para testes unitários).
 */
export function limparSessoesMonitorWizard() {
  _sessoesAtivas.clear();
}

/**
 * Processa um snapshot recebido via socket `"wizardLiveSync"` no cliente GM.
 *
 * @param {Record<string, any>} snapshot
 * @param {{ userId?: string }} [meta]
 * @returns {Record<string, any> | null}
 */
export function processarSyncWizardLive(snapshot, meta = {}) {
  if (!globalThis.game?.user?.isGM) return null;
  if (!snapshot || typeof snapshot !== "object") return null;

  const chaveUser = String(meta?.userId || snapshot.userId || "").trim();
  if (!chaveUser) return null;

  const anterior = _sessoesAtivas.get(chaveUser);
  const status = STATUS_BADGES[snapshot.status] ? snapshot.status : "ativo";
  const registro = {
    ...snapshot,
    userId: chaveUser,
    status,
    statusBadge: snapshot.statusBadge || STATUS_BADGES[status] || "Ativo",
    aberto: status !== "fechado" && status !== "aplicado",
    atualizadoEm: snapshot.atualizadoEm || new Date().toISOString(),
  };

  _sessoesAtivas.set(chaveUser, registro);

  if (status === "aberto" && !anterior?.aberto) {
    globalThis.ui?.notifications?.info?.(
      `ParasitaAleatório: ${registro.userName} abriu o Assistente para '${registro.actorName}'. Abra o Observador (ícone de olho no Dock GM ou ParasitaAleatorio.observarAssistente()) para acompanhar ao vivo.`
    );
  }

  if (_instanciaMonitor?.rendered) {
    _instanciaMonitor.render({ force: false });
  }
  return registro;
}

/**
 * Registra o handler de socket `"wizardLiveSync"` para atualização ao vivo no GM.
 */
export function registrarSocketWizardMonitor() {
  registrarHandlerSocket("wizardLiveSync", (snapshot, meta) => {
    processarSyncWizardLive(snapshot, meta);
  });
}

export class ParasitaWizardMonitorApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "parasita-wizard-monitor",
    classes: ["parasita-aleatorio", "parasita-wizard-monitor"],
    tag: "section",
    window: {
      title: "ParasitaAleatório — Observador do Assistente (Ao Vivo)",
      icon: "fa-solid fa-eye",
      resizable: true,
    },
    position: {
      width: 640,
      height: 580,
    },
    actions: {
      limparEncerradas: ParasitaWizardMonitorApp._onLimparEncerradas,
      abrirFicha: ParasitaWizardMonitorApp._onAbrirFicha,
      atualizar: ParasitaWizardMonitorApp._onAtualizar,
    },
  };

  static PARTS = {
    body: {
      template: `modules/${MODULE_ID}/parasita_aleatorio/templates/wizard-monitor.hbs`,
      scrollable: [".parasita-scroll"],
    },
  };

  async _prepareContext() {
    const sessoes = obterSessoesAssistenteAtivas().map((s) => ({
      ...s,
      horaFormatada: (() => {
        try {
          return new Date(s.atualizadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
        } catch {
          return "";
        }
      })(),
      periciasTexto: Array.isArray(s.pericias) ? s.pericias.join(", ") : "",
      poderesTexto: Array.isArray(s.poderes) ? s.poderes.join(", ") : "",
      magiasTexto: Array.isArray(s.magias) ? s.magias.join(", ") : "",
    }));
    const totalAtivas = sessoes.filter((s) => s.aberto).length;
    const totalEncerradas = sessoes.length - totalAtivas;
    return {
      sessoes,
      totalAtivas,
      totalEncerradas,
      temSessoes: sessoes.length > 0,
      temEncerradas: totalEncerradas > 0,
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);
  }

  async close(options = {}) {
    if (_instanciaMonitor === this) _instanciaMonitor = null;
    return super.close?.(options);
  }

  static _onLimparEncerradas() {
    for (const [k, s] of _sessoesAtivas.entries()) {
      if (!s?.aberto) _sessoesAtivas.delete(k);
    }
    this.render();
  }

  static _onAbrirFicha(_ev, target) {
    const actorId = target?.dataset?.actorId;
    const actor = actorId ? globalThis.game?.actors?.get?.(actorId) : null;
    if (actor) actor.sheet?.render?.(true);
    else globalThis.ui?.notifications?.warn?.("Ficha não encontrada no Mundo.");
  }

  static _onAtualizar() {
    this.render();
  }
}

/**
 * Abre (ou traz ao foco) a janela do Observador Ao Vivo do Assistente (exclusivo GM).
 *
 * @returns {ParasitaWizardMonitorApp | null}
 */
export function abrirObservadorAssistente() {
  if (!globalThis.game?.user?.isGM) {
    globalThis.ui?.notifications?.warn?.("Apenas o Mestre pode abrir o Observador do Assistente.");
    return null;
  }
  if (!_instanciaMonitor) {
    _instanciaMonitor = new ParasitaWizardMonitorApp();
  }
  _instanciaMonitor.render({ force: true });
  return _instanciaMonitor;
}
