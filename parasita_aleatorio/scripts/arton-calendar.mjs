/**
 * ParasitaAleatório — Calendário de Arton & Controle de Tempo
 * (Absorvido de Seasons & Stars — Artonian Calendar)
 *
 * - 12 meses de 30 dias + 3 Dias de Nimb (após Pomo, Sirravia e Pharstyth) = 363 dias/ano
 * - 7 dias da semana de Arton, 4 estações, 8 fases da Lua
 * - Sincronização opcional com `environment.darknessLevel` da Cena ativa no Foundry VTT v14
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { aplicarIconeParasitaNaJanela } from "./ui-helpers.mjs";

export const SETTING_CALENDARIO_ARTON = "calendarioArtonEstado";

export const ESTADO_CALENDARIO_PADRAO = {
  ano: 1420,
  mes: 0, // 0..11
  dia: 1, // 1..30 (ou 0 quando ehDiaNimb=true)
  ehDiaNimb: false,
  hora: 8,
  minuto: 0,
  diaSemanaIdx: 0, // 0..6 (Dias de Nimb não avançam dia da semana!)
  sincronizarIluminacao: true,
  cartaNimb: null, // { mesIdx, mesNome, qtdDias } sorteado opcionalmente para o ano
};

let _cacheCalendario = null;

export async function carregarCalendarioArton() {
  if (_cacheCalendario) return _cacheCalendario;
  const url = new URL("../data/calendario_arton.json", import.meta.url).href;
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`Falha ao carregar calendario_arton.json (${resp.status})`);
  _cacheCalendario = await resp.json();
  return _cacheCalendario;
}

export function calcularPeriodoDoDia(hora) {
  const h = ((Number(hora) || 0) % 24 + 24) % 24;
  if (h >= 5 && h < 7) return { id: "amanhecer", label: "Amanhecer", darknessLevel: 0.35 };
  if (h >= 7 && h < 17) return { id: "dia", label: "Dia", darknessLevel: 0.0 };
  if (h >= 17 && h < 19) return { id: "entardecer", label: "Entardecer", darknessLevel: 0.5 };
  if (h >= 19 && h < 22) return { id: "noite", label: "Noite", darknessLevel: 0.85 };
  return { id: "madrugada", label: "Madrugada", darknessLevel: 0.95 };
}

/**
 * Avança (ou retrocede) o tempo no Calendário de Arton em minutos,
 * respeitando meses de 30 dias e os 3 Dias de Nimb intercalares (que não contam para dia da semana).
 */
export function avancarTempoArton(estadoAtual, deltaMinutos, calendario) {
  const meses = calendario?.meses || [];
  if (!meses.length) throw new Error("Calendário de Arton inválido.");

  const st = { ...ESTADO_CALENDARIO_PADRAO, ...(estadoAtual || {}) };
  let totalMin = st.hora * 60 + st.minuto + Math.trunc(Number(deltaMinutos) || 0);
  let deltaDias = Math.floor(totalMin / 1440);
  totalMin = ((totalMin % 1440) + 1440) % 1440;
  st.hora = Math.floor(totalMin / 60);
  st.minuto = totalMin % 60;

  while (deltaDias > 0) {
    deltaDias -= 1;
    const mesObj = meses[st.mes];
    if (st.ehDiaNimb) {
      // Sai do Dia de Nimb e entra no dia 1 do próximo mês
      st.ehDiaNimb = false;
      st.mes = (st.mes + 1) % meses.length;
      if (st.mes === 0) st.ano += 1;
      st.dia = 1;
      st.diaSemanaIdx = (st.diaSemanaIdx + 1) % 7;
    } else if (st.dia < mesObj.dias) {
      st.dia += 1;
      st.diaSemanaIdx = (st.diaSemanaIdx + 1) % 7;
    } else if (mesObj.nimbApos) {
      // Entra no Dia de Nimb (não avança dia da semana)
      st.ehDiaNimb = true;
      st.dia = 0;
    } else {
      st.mes = (st.mes + 1) % meses.length;
      if (st.mes === 0) st.ano += 1;
      st.dia = 1;
      st.diaSemanaIdx = (st.diaSemanaIdx + 1) % 7;
    }
  }

  while (deltaDias < 0) {
    deltaDias += 1;
    if (st.ehDiaNimb) {
      st.ehDiaNimb = false;
      st.dia = meses[st.mes].dias;
    } else if (st.dia > 1) {
      st.dia -= 1;
      st.diaSemanaIdx = (st.diaSemanaIdx + 6) % 7;
    } else {
      const mesAnt = (st.mes + meses.length - 1) % meses.length;
      if (st.mes === 0) st.ano -= 1;
      st.mes = mesAnt;
      st.diaSemanaIdx = (st.diaSemanaIdx + 6) % 7;
      if (meses[mesAnt].nimbApos) {
        st.ehDiaNimb = true;
        st.dia = 0;
      } else {
        st.dia = meses[mesAnt].dias;
      }
    }
  }

  return st;
}

export function obterFeriadosDoDia(mesIdx, dia, calendario, ehDiaNimb = false) {
  if (ehDiaNimb) return [];
  return (calendario?.feriados || []).filter(
    (f) => Number(f.mes) === Number(mesIdx) && Number(dia) >= Number(f.diaInicio) && Number(dia) <= Number(f.diaFim)
  );
}

/**
 * Sorteia a Carta de Nimb do ano (regra oficial do Atlas de Arton, pp. 31–32):
 * 2 a 8 Dias de Nimb ocorrendo no fim de um dos 12 meses.
 */
export function sortearCartaDeNimb(calendario, rng = Math.random) {
  const meses = calendario?.meses || [];
  const mesIdx = Math.min(meses.length - 1, Math.floor(rng() * Math.max(1, meses.length)));
  const qtdDias = Math.floor(rng() * 7) + 2; // 2..8 dias
  return {
    mesIdx,
    mesNome: meses[mesIdx]?.nome || "Caravana",
    qtdDias,
  };
}

export function construirGradeMesArton(estado, calendario) {
  const st = { ...ESTADO_CALENDARIO_PADRAO, ...(estado || {}) };
  const mesObj = calendario?.meses?.[st.mes] || { nome: "Caravana", dias: 30 };
  const dias = [];
  for (let d = 1; d <= (mesObj.dias || 30); d++) {
    const fers = obterFeriadosDoDia(st.mes, d, calendario, false);
    dias.push({
      dia: d,
      atual: !st.ehDiaNimb && d === st.dia,
      temFeriado: fers.length > 0,
      feriadoNome: fers.map((f) => f.nome).join(" · "),
    });
  }
  return dias;
}

export function formatarDataArton(estado, calendario) {
  const st = { ...ESTADO_CALENDARIO_PADRAO, ...(estado || {}) };
  const mesObj = calendario?.meses?.[st.mes] || { nome: "Caravana", estacao: "Primavera" };
  const diaSem = calendario?.diasSemana?.[st.diaSemanaIdx] || "Valk";
  const hh = String(st.hora).padStart(2, "0");
  const mm = String(st.minuto).padStart(2, "0");
  const periodo = calcularPeriodoDoDia(st.hora);
  const faseLua = st.ehDiaNimb
    ? "Caos de Nimb"
    : calendario?.fasesLua?.find((f) => st.dia >= f.inicio && st.dia <= f.fim)?.nome || "Lua Nova";
  const feriadosHoje = obterFeriadosDoDia(st.mes, st.dia, calendario, st.ehDiaNimb);
  const sufixo = calendario?.sufixoAno || "d.C.E.";

  const dataCurta = st.ehDiaNimb
    ? `Dia de Nimb (após ${mesObj.nome}), ${st.ano} ${sufixo}`
    : `${diaSem}, ${st.dia} de ${mesObj.nome} de ${st.ano} ${sufixo}`;

  const dataCulta = st.ehDiaNimb
    ? `Dia de Nimb sob o caos de ${st.ano} da chegada dos elfos`
    : `${diaSem} ${st.dia} sob ${mesObj.nome}, ${st.ano} anos da chegada dos elfos`;

  return {
    dataCurta,
    dataCulta,
    horaFormatada: `${hh}:${mm}`,
    estacao: mesObj.estacao,
    faseLua,
    periodo,
    mesNome: mesObj.nome,
    mesLore: mesObj.lore || "",
    feriadosHoje,
  };
}

export function lerEstadoCalendario() {
  try {
    return { ...ESTADO_CALENDARIO_PADRAO, ...(game.settings.get(MODULE_ID, SETTING_CALENDARIO_ARTON) || {}) };
  } catch {
    return { ...ESTADO_CALENDARIO_PADRAO };
  }
}

export async function salvarEstadoCalendario(novoEstado) {
  if (typeof game !== "undefined" && game.settings) {
    await game.settings.set(MODULE_ID, SETTING_CALENDARIO_ARTON, novoEstado);
  }
  if (novoEstado.sincronizarIluminacao && globalThis.canvas?.scene && globalThis.game?.user?.isGM) {
    const periodo = calcularPeriodoDoDia(novoEstado.hora);
    try {
      await canvas.scene.update({ "environment.darknessLevel": periodo.darknessLevel });
    } catch (err) {
      console.warn("ParasitaAleatório [Calendário]: falha ao sincronizar iluminação da cena:", err);
    }
  }
  return novoEstado;
}

const BaseAppV2 =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.api?.ApplicationV2
    ? foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2)
    : class {};

export class ParasitaCalendarApp extends BaseAppV2 {
  static DEFAULT_OPTIONS = {
    id: "parasita-arton-calendar",
    classes: ["parasita-aleatorio", "parasita-calendar"],
    tag: "form",
    window: {
      title: "ParasitaAleatório — Calendário de Arton",
      icon: "fa-solid fa-calendar-days",
      resizable: true,
    },
    position: { width: 620, height: 620 },
    actions: {
      avancarTempo: ParasitaCalendarApp._onAvancarTempo,
      selecionarDia: ParasitaCalendarApp._onSelecionarDia,
      alternarDiaNimb: ParasitaCalendarApp._onAlternarDiaNimb,
      sortearCartaNimb: ParasitaCalendarApp._onSortearCartaNimb,
      pularParaFeriado: ParasitaCalendarApp._onPularParaFeriado,
      anunciarChat: ParasitaCalendarApp._onAnunciarChat,
      salvarDataManual: ParasitaCalendarApp._onSalvarDataManual,
    },
  };

  static PARTS = {
    form: {
      template: `modules/${MODULE_ID}/parasita_aleatorio/templates/arton-calendar.hbs`,
      scrollable: [".parasita-scroll"],
    },
  };

  async _prepareContext() {
    const cal = await carregarCalendarioArton();
    const estado = lerEstadoCalendario();
    const fmt = formatarDataArton(estado, cal);
    return {
      estado,
      fmt,
      ehGM: Boolean(globalThis.game?.user?.isGM),
      gradeDias: construirGradeMesArton(estado, cal),
      diasSemana: cal.diasSemana || [],
      feriados: cal.feriados || [],
      meses: cal.meses.map((m, idx) => ({ idx, nome: m.nome, estacao: m.estacao, nimbApos: m.nimbApos, selected: idx === estado.mes })),
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);
  }

  static async _onAvancarTempo(_event, target) {
    if (!game.user?.isGM) return;
    const min = Number(target.dataset.minutos) || 0;
    const cal = await carregarCalendarioArton();
    const atual = lerEstadoCalendario();
    const prox = avancarTempoArton(atual, min, cal);
    await salvarEstadoCalendario(prox);
    this.render();
  }

  static async _onSelecionarDia(_event, target) {
    if (!game.user?.isGM) return;
    const dia = Math.max(1, Math.min(30, Number(target.dataset.dia) || 1));
    const atual = lerEstadoCalendario();
    await salvarEstadoCalendario({ ...atual, dia, ehDiaNimb: false });
    this.render();
  }

  static async _onAlternarDiaNimb() {
    if (!game.user?.isGM) return;
    const atual = lerEstadoCalendario();
    await salvarEstadoCalendario({ ...atual, ehDiaNimb: !atual.ehDiaNimb });
    this.render();
  }

  static async _onSortearCartaNimb() {
    if (!game.user?.isGM) return;
    const cal = await carregarCalendarioArton();
    const carta = sortearCartaDeNimb(cal);
    const atual = lerEstadoCalendario();
    await salvarEstadoCalendario({ ...atual, cartaNimb: carta });
    ui.notifications.info(`Carta de Nimb (${atual.ano}): ${carta.qtdDias} Dias de Nimb após o mês de ${carta.mesNome}!`);
    this.render();
  }

  static async _onPularParaFeriado(_event, target) {
    if (!game.user?.isGM) return;
    const mes = Math.max(0, Math.min(11, Number(target.dataset.mes) || 0));
    const dia = Math.max(1, Math.min(30, Number(target.dataset.dia) || 1));
    const atual = lerEstadoCalendario();
    await salvarEstadoCalendario({ ...atual, mes, dia, ehDiaNimb: false });
    this.render();
  }

  static async _onSalvarDataManual() {
    if (!game.user?.isGM) return;
    const root = this.element;
    const val = (n) => root?.querySelector(`[name="${n}"]`)?.value;
    const chk = (n) => Boolean(root?.querySelector(`[name="${n}"]`)?.checked);
    const atual = lerEstadoCalendario();
    const novo = {
      ...atual,
      ano: Math.max(1, Number(val("ano")) || atual.ano),
      mes: Math.max(0, Math.min(11, Number(val("mes")) || 0)),
      dia: Math.max(1, Math.min(30, Number(val("dia")) || 1)),
      ehDiaNimb: false,
      hora: Math.max(0, Math.min(23, Number(val("hora")) || 0)),
      minuto: Math.max(0, Math.min(59, Number(val("minuto")) || 0)),
      sincronizarIluminacao: chk("sincronizarIluminacao"),
    };
    await salvarEstadoCalendario(novo);
    ui.notifications.info("Data de Arton atualizada!");
    this.render();
  }

  static async _onAnunciarChat() {
    const cal = await carregarCalendarioArton();
    const fmt = formatarDataArton(lerEstadoCalendario(), cal);
    await ChatMessage.create({
      content: `
        <div class="parasita-chat-tesouro">
          <h3>Calendário de Arton</h3>
          <p><strong>${escapeHtml(fmt.dataCurta)}</strong> — <strong>${escapeHtml(fmt.horaFormatada)}</strong> (${escapeHtml(fmt.periodo.label)})</p>
          <p><small>Estação: ${escapeHtml(fmt.estacao)} · Lua: ${escapeHtml(fmt.faseLua)}</small></p>
        </div>
      `,
    });
  }
}
