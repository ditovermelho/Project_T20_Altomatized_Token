/**
 * ParasitaAleatório — UI & Handlers de Grupos de Jogadores e Loja da Campanha
 * Módulo extraído de `campaign-tools.mjs`.
 */

import { obterElementoRaizApp } from "./ui-helpers.mjs";
import {
  atualizarGrupoJogadores,
  criarGrupoJogadores,
  definirEstadoLojaAtiva,
  lerGruposJogadores,
  obterEstadoLojaAtiva,
  removerGrupoJogadores,
  salvarGruposJogadores,
} from "./party-groups.mjs";

export function criarEstadoGrupoVazio() {
  return {
    id: "",
    nome: "",
    membrosIds: [],
    bauAtivo: false,
    bauActorId: "",
    baseAtiva: false,
    baseActorId: "",
  };
}

export function prepararContextoGruposCampanha(estado) {
  const todosAtoresMundo = globalThis.game?.actors?.contents || [];
  const gruposRaw = lerGruposJogadores();
  const mapaAtoresPorId = new Map(todosAtoresMundo.map((a) => [a.id, a]));
  const grupoForm = estado?.grupoEditando || criarEstadoGrupoVazio();
  const membrosFormSet = new Set(Array.isArray(grupoForm.membrosIds) ? grupoForm.membrosIds : []);

  const gruposJogadores = gruposRaw.map((g) => ({
    ...g,
    membrosNomes:
      g.membrosIds.map((id) => mapaAtoresPorId.get(id)?.name || id).join(", ") || "Nenhum personagem",
    bauNome: g.bauAtivo && g.bauActorId ? mapaAtoresPorId.get(g.bauActorId)?.name || g.bauActorId : "—",
    baseNome: g.baseAtiva && g.baseActorId ? mapaAtoresPorId.get(g.baseActorId)?.name || g.baseActorId : "—",
  }));

  const pjsGrupoOpcoes = todosAtoresMundo
    .filter((a) => a.type === "character")
    .map((a) => ({ id: a.id, name: a.name, checked: membrosFormSet.has(a.id) }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const bausGrupoOpcoes = todosAtoresMundo
    .filter((a) => a.type === "simple")
    .map((a) => ({ id: a.id, name: a.name, selected: a.id === grupoForm.bauActorId }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const basesGrupoOpcoes = todosAtoresMundo
    .filter((a) => a.type === "bases")
    .map((a) => ({ id: a.id, name: a.name, selected: a.id === grupoForm.baseActorId }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  return {
    lojaAtivaCampanha: obterEstadoLojaAtiva(),
    gruposJogadores,
    grupoForm,
    editandoGrupo: Boolean(grupoForm.id),
    pjsGrupoOpcoes,
    bausGrupoOpcoes,
    basesGrupoOpcoes,
  };
}

export async function onAlternarLojaCampanha() {
  if (!globalThis.game?.user?.isGM) return;
  const proximo = !obterEstadoLojaAtiva();
  await definirEstadoLojaAtiva(proximo);
  globalThis.ui?.notifications?.info?.(
    proximo ? "Loja da campanha ATIVADA para os jogadores." : "Loja da campanha DESATIVADA."
  );
  this.render();
}

export function resetarGrupoForm(app) {
  app.estado.grupoEditando = criarEstadoGrupoVazio();
}

export async function onSalvarGrupoJogadores() {
  if (!globalThis.game?.user?.isGM) return;
  const root = obterElementoRaizApp(this.element);
  const nome = String(root?.querySelector?.('[name="grupoNome"]')?.value || "").trim();
  const membrosIds = Array.from(root?.querySelectorAll?.('input[name="grupoMembroId"]:checked') || [])
    .map((el) => String(el.value || "").trim())
    .filter(Boolean);
  const bauAtivo = Boolean(root?.querySelector?.('[name="grupoBauAtivo"]')?.checked);
  const bauActorId = String(root?.querySelector?.('[name="grupoBauActorId"]')?.value || "").trim();
  const baseAtiva = Boolean(root?.querySelector?.('[name="grupoBaseAtiva"]')?.checked);
  const baseActorId = String(root?.querySelector?.('[name="grupoBaseActorId"]')?.value || "").trim();

  if (!nome) {
    globalThis.ui?.notifications?.warn?.("Informe um nome para o Grupo de Jogadores.");
    return;
  }

  const atuais = lerGruposJogadores();
  const idEdicao = String(this.estado.grupoEditando?.id || "").trim();
  const atualizados = idEdicao
    ? atualizarGrupoJogadores(atuais, idEdicao, { nome, membrosIds, bauAtivo, bauActorId, baseAtiva, baseActorId })
    : criarGrupoJogadores(atuais, { nome, membrosIds, bauAtivo, bauActorId, baseAtiva, baseActorId });

  await salvarGruposJogadores(atualizados);
  resetarGrupoForm(this);
  globalThis.ui?.notifications?.info?.(idEdicao ? `Grupo "${nome}" atualizado!` : `Grupo "${nome}" criado!`);
  this.render();
}

export function onEditarGrupoJogadores(_ev, target) {
  if (!globalThis.game?.user?.isGM) return;
  const id = String(target?.dataset?.grupoId || "").trim();
  const grupo = lerGruposJogadores().find((g) => g.id === id);
  if (!grupo) return;
  this.estado.grupoEditando = {
    id: grupo.id,
    nome: grupo.nome,
    membrosIds: [...grupo.membrosIds],
    bauAtivo: Boolean(grupo.bauAtivo),
    bauActorId: grupo.bauActorId || "",
    baseAtiva: Boolean(grupo.baseAtiva),
    baseActorId: grupo.baseActorId || "",
  };
  this.render();
}

export function onCancelarEdicaoGrupo() {
  resetarGrupoForm(this);
  this.render();
}

export async function onExcluirGrupoJogadores(_ev, target) {
  if (!globalThis.game?.user?.isGM) return;
  const id = String(target?.dataset?.grupoId || "").trim();
  if (!id) return;
  const atuais = lerGruposJogadores();
  const alvo = atuais.find((g) => g.id === id);
  const restantes = removerGrupoJogadores(atuais, id);
  await salvarGruposJogadores(restantes);
  if (this.estado.grupoEditando?.id === id) {
    resetarGrupoForm(this);
  }
  globalThis.ui?.notifications?.info?.(`Grupo "${alvo?.nome || id}" removido.`);
  this.render();
}
