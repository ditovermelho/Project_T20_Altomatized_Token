/**
 * ParasitaAleatório — UI & Handlers de Peregrinações (DB 234), Status Divino & Menus Especiais
 * Módulo extraído de `campaign-tools.mjs`.
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { carregarCatalogoPeregrinos } from "./campaign-calculators.mjs";
import {
  TABELA_DESAFIOS_DIVINOS_T20,
  abrirMenuMutagenista,
  abrirMenuRitualLich,
  calcularBeneficiosStatusDivino,
  resolverDesafioDivino,
} from "./special-menus.mjs";

export function resolverAtorPJ() {
  const tokAtor = globalThis.canvas?.tokens?.controlled?.[0]?.actor;
  if (tokAtor && tokAtor.type === "character") return tokAtor;
  if (globalThis.game?.user?.character) return globalThis.game.user.character;
  const todos = globalThis.game?.actors?.contents || [];
  if (globalThis.game?.user?.isGM) {
    return todos.find((a) => a.type === "character") || tokAtor || null;
  }
  return todos.find((a) => a.type === "character" && a.isOwner) || tokAtor || null;
}

export function prepararContextoPeregrinosEDivino(estado, catPereg, atorAlvo) {
  const filtro = String(estado.filtroRef || "").trim().toLowerCase();
  const cdSuplicas = String(20 + Number(estado.statusDivinoSel || 1) * 2);
  return {
    peregrinosResumo: catPereg.resumo_regras || {},
    peregrinosDeuses: (catPereg.deuses || []).map((d) => ({
      nome: d,
      selected: d === estado.peregrinoDeus,
    })),
    peregrinosTotal: (catPereg.sitios || []).length,
    peregrinosSitios: (catPereg.sitios || []).filter((s) => {
      if (estado.peregrinoDeus !== "Todos" && s.deus !== estado.peregrinoDeus) return false;
      if (!filtro) return true;
      return `${s.numero} ${s.deus} ${s.nome} ${s.tipo} ${s.descricao}`.toLowerCase().includes(filtro);
    }),
    statusDivinoCalc: calcularBeneficiosStatusDivino(
      estado.statusDivinoSel,
      atorAlvo?.system?.attributes?.nivel?.value ?? null
    ),
    tabelaDesafiosDivinos: TABELA_DESAFIOS_DIVINOS_T20.map((d) => ({
      ...d,
      efeito: d.efeito.replace("{cdSuplicas}", cdSuplicas),
    })),
  };
}

export async function onAbrirMutagenista() {
  await abrirMenuMutagenista();
}

export async function onAbrirRitualLich() {
  await abrirMenuRitualLich();
}

export async function onAbrirMapaPeregrinacoes() {
  const cat = await carregarCatalogoPeregrinos();
  const src =
    cat.mapa_img ||
    `modules/${MODULE_ID}/img/Extraidas%20dos%20Livros/Dragao%20Brasil%20234/mapa_peregrinacoes_db234.webp`;
  const Popout = globalThis.foundry?.applications?.apps?.ImagePopout || globalThis.ImagePopout;
  if (Popout) {
    new Popout({
      src,
      window: { title: "Mapa Numerado de Peregrinações — 60 Sítios Sagrados (DB 234)" },
    }).render(true);
  } else {
    window.open(src, "_blank");
  }
}

export async function onEnviarSitioChat(_event, target) {
  const num = Number(target?.dataset?.numero || 0);
  const cat = await carregarCatalogoPeregrinos();
  const sitio = (cat.sitios || []).find((s) => s.numero === num);
  if (!sitio) return;
  await ChatMessage.create({
    content: `<div class="parasita-chat-card"><h4>🙏 #${sitio.numero} — ${escapeHtml(sitio.nome)} (${escapeHtml(sitio.deus)})</h4><p><em>${escapeHtml(sitio.tipo)} · DB #234</em></p><p>${escapeHtml(sitio.descricao)}</p></div>`,
  });
  ui.notifications?.info?.(`Sítio #${sitio.numero} (${sitio.nome}) enviado ao chat.`);
}

export async function onAplicarDadivaSitio(_event, target) {
  const num = Number(target?.dataset?.numero || 0);
  const cat = await carregarCatalogoPeregrinos();
  const sitio = (cat.sitios || []).find((s) => s.numero === num);
  if (!sitio) return;
  const ator = resolverAtorPJ();
  if (!ator) {
    ui.notifications?.warn?.("Nenhum personagem de jogador encontrado no Mundo para aplicar a Dádiva Divina.");
    return;
  }
  await ator.createEmbeddedDocuments("ActiveEffect", [
    {
      name: `Dádiva (#${sitio.numero}): ${sitio.nome} (${sitio.deus})`,
      type: "base",
      img: "icons/svg/angel.svg",
      disabled: false,
      transfer: false,
      description: `<p><strong>${escapeHtml(sitio.nome)} (${escapeHtml(sitio.deus)}, DB #234):</strong> ${escapeHtml(sitio.dadiva || sitio.descricao)}</p>`,
      system: { changes: [] },
      flags: { [MODULE_ID]: { sitioPeregrinacao: sitio.numero, deus: sitio.deus } },
    },
  ]);
  ui.notifications?.info?.(`Dádiva de "${sitio.nome}" aplicada em ${ator.name}!`);
}

export async function onRolarDesafioDivino() {
  const status = Math.max(1, Math.min(5, Number(this.estado.statusDivinoSel || 1)));
  const roll = await new Roll("1d10").evaluate();
  const res = resolverDesafioDivino(roll.total, status);
  this.estado.ultimoDesafioDivino = res;
  await ChatMessage.create({
    content: `<div class="parasita-chat-card"><h4>⚡ Desafio Divino — ${escapeHtml(res.nome)}</h4><p><strong>Rolagem:</strong> 1d10 (${res.d10}) + Status Divino (${res.statusDivino}) = <strong>${res.total}</strong> (faixa ${res.faixa})</p><p>${escapeHtml(res.efeito)}</p></div>`,
  });
  this.render();
}

export async function onSalvarStatusDivinoAtor() {
  const ator = resolverAtorPJ();
  if (!ator) {
    ui.notifications?.warn?.("Nenhum personagem de jogador encontrado no Mundo para salvar o Status Divino.");
    return;
  }
  const status = Math.max(1, Math.min(5, Number(this.estado.statusDivinoSel || 1)));
  await ator.setFlag(MODULE_ID, "statusDivino", status);
  ui.notifications?.info?.(`Status Divino ${status} salvo na ficha de ${ator.name} (máx. ${status * 2} Dádivas).`);
}
