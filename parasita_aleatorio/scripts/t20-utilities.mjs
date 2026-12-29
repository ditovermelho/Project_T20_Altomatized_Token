/**
 * ParasitaAleatório — Utilitários de Combate & Mesa T20 (Foundry VTT v14 ApplicationV2)
 *
 * Incorpora e moderniza para v14 todas as 5 macros oficiais do sistema `tormenta20`:
 *  1. Condições (33 condições T20 agrupadas por tipo + envio no Chat + aplicar/remover no token)
 *  2. Descanso (Ruim / Normal / Confortável / Luxuoso + PV/PM extra + Cuidados/Médico + alerta Osteon/Golem)
 *  3. Confuso (1d6 + 1d8 com correção do bug de índice 1..8 -> 0..7)
 *  4. Sangrando / Teste de Morte (1d20 + @con vs CD 15 + 1d6 perda de PV)
 *  5. Iniciativa T20:
 *     - Regra Base: Iniciativa Única para Inimigos (por tipo/nome ou todos os hostis juntos)
 *     - Múltipla Iniciativa para Chefões (adiciona entrada extra no Combat Tracker)
 */

import { MODULE_ID, escapeHtml, normalizarNome } from "./text-utils.mjs";
import { aplicarIconeParasitaNaJanela } from "./ui-helpers.mjs";
import {
  PRESETS_FORMA_SELVAGEM,
  TAMANHOS_TRANSFORMACAO,
  aplicarTransformacaoToken,
  obterFormasSalvas,
  obterTransformacaoAtiva,
  removerFormaFavoritaDoAtor,
  reverterTransformacaoToken,
  salvarFormaFavoritaNoAtor,
} from "./token-transform.mjs";
import { detectarRecursosDoPersonagem } from "./parasita-dock.mjs";
import {
  FLAG_MONTADO_PERFIL,
  REGRAS_MONTARIA_T20,
  desmontarAtor,
  montarComPerfil,
  obterIdMontaria,
  obterPerfisMontaria,
  removerPerfilMontaria,
  salvarPerfilMontaria,
} from "./token-mount.mjs";

export const CONDICOES_T20 = [
  { id: "abalado", nome: "Abalado", tipo: "medo", tipoLabel: "Medo", resumo: "–2 em testes de perícia. Se ficar abalado novamente, fica apavorado." },
  { id: "agarrado", nome: "Agarrado", tipo: "paralisia", tipoLabel: "Paralisia", resumo: "Desprevenido e imóvel; –2 em ataques; só ataca com armas leves." },
  { id: "alquebrado", nome: "Alquebrado", tipo: "mental", tipoLabel: "Mental", resumo: "+1 no custo em PM de habilidades." },
  { id: "apavorado", nome: "Apavorado", tipo: "medo", tipoLabel: "Medo", resumo: "–5 em testes de perícia e deve fugir da fonte do medo." },
  { id: "atordoado", nome: "Atordoado", tipo: "mental", tipoLabel: "Mental", resumo: "Desprevenido e não pode fazer ações." },
  { id: "caido", nome: "Caído", tipo: "fisica", tipoLabel: "Física", resumo: "–5 em ataques corpo a corpo, desloc. 1,5m, –5 Defesa CaC, +5 Defesa à distância." },
  { id: "cego", nome: "Cego", tipo: "sentidos", tipoLabel: "Sentidos", resumo: "Desprevenido e lento; –5 em For/Des; sem Percepção visual; alvos têm camuflagem total." },
  { id: "confuso", nome: "Confuso", tipo: "mental", tipoLabel: "Mental", resumo: "Age aleatoriamente no início do turno (1d6)." },
  { id: "debilitado", nome: "Debilitado", tipo: "fisica", tipoLabel: "Física", resumo: "–5 em testes de For, Des e Con. Novamente: inconsciente." },
  { id: "desprevenido", nome: "Desprevenido", tipo: "fisica", tipoLabel: "Física", resumo: "–5 na Defesa e em Reflexos." },
  { id: "doente", nome: "Doente", tipo: "fisica", tipoLabel: "Física", resumo: "Sob efeito de uma doença (T20, p. 303)." },
  { id: "em_chamas", nome: "Em Chamas", tipo: "fisica", tipoLabel: "Física", resumo: "Sofre 1d6 de dano de fogo no início do turno. Ação padrão para apagar." },
  { id: "enjoado", nome: "Enjoado", tipo: "fisica", tipoLabel: "Física", resumo: "Apenas 1 ação padrão OU de movimento por rodada." },
  { id: "enredado", nome: "Enredado", tipo: "paralisia", tipoLabel: "Paralisia", resumo: "Lento, vulnerável e –2 em testes de ataque." },
  { id: "envenenado", nome: "Envenenado", tipo: "fisica", tipoLabel: "Física", resumo: "Sob efeito de um veneno (T20, p. 305)." },
  { id: "esmorecido", nome: "Esmorecido", tipo: "mental", tipoLabel: "Mental", resumo: "–5 em testes de Int, Sab e Car." },
  { id: "exausto", nome: "Exausto", tipo: "fadiga", tipoLabel: "Fadiga", resumo: "Debilitado, lento e vulnerável. Novamente: inconsciente." },
  { id: "fascinado", nome: "Fascinado", tipo: "mental", tipoLabel: "Mental", resumo: "–5 em Percepção e só observa o foco. Ação hostil encerra." },
  { id: "fatigado", nome: "Fatigado", tipo: "fadiga", tipoLabel: "Fadiga", resumo: "Fraco e vulnerável. Novamente: exausto." },
  { id: "fraco", nome: "Fraco", tipo: "fisica", tipoLabel: "Física", resumo: "–2 em testes de For, Des e Con. Novamente: debilitado." },
  { id: "frustrado", nome: "Frustrado", tipo: "mental", tipoLabel: "Mental", resumo: "–2 em testes de Int, Sab e Car. Novamente: esmorecido." },
  { id: "imovel", nome: "Imóvel", tipo: "paralisia", tipoLabel: "Paralisia", resumo: "Todas as formas de deslocamento reduzidas a 0m." },
  { id: "inconsciente", nome: "Inconsciente", tipo: "fisica", tipoLabel: "Física", resumo: "Indefeso e não pode fazer ações." },
  { id: "indefeso", nome: "Indefeso", tipo: "semtipo", tipoLabel: "Sem Tipo", resumo: "Desprevenido, –10 na Defesa, falha automática em Reflexos, sujeito a golpe de misericórdia." },
  { id: "lento", nome: "Lento", tipo: "paralisia", tipoLabel: "Paralisia", resumo: "Deslocamento à metade; não pode correr nem fazer investida." },
  { id: "ofuscado", nome: "Ofuscado", tipo: "sentidos", tipoLabel: "Sentidos", resumo: "–2 em testes de ataque e Percepção." },
  { id: "paralisado", nome: "Paralisado", tipo: "paralisia", tipoLabel: "Paralisia", resumo: "Imóvel, indefeso e só realiza ações puramente mentais." },
  { id: "pasmo", nome: "Pasmo", tipo: "mental", tipoLabel: "Mental", resumo: "Não pode fazer ações, exceto reações." },
  { id: "petrificado", nome: "Petrificado", tipo: "semtipo", tipoLabel: "Sem Tipo", resumo: "Inconsciente e recebe RD 8." },
  { id: "sangrando", nome: "Sangrando", tipo: "semtipo", tipoLabel: "Sem Tipo", resumo: "Teste de Con (CD 15) no início do turno; falha perde 1d6 PV." },
  { id: "surdo", nome: "Surdo", tipo: "sentidos", tipoLabel: "Sentidos", resumo: "Sem Percepção auditiva, –5 em Iniciativa, condição ruim para lançar magias." },
  { id: "surpreendido", nome: "Surpreendido", tipo: "fisica", tipoLabel: "Física", resumo: "Desprevenido e não pode fazer ações, exceto reações." },
  { id: "vulneravel", nome: "Vulnerável", tipo: "fisica", tipoLabel: "Física", resumo: "–2 na Defesa." },
];

export const DIRECOES_CONFUSO = [
  "cima (Norte)",
  "o canto superior-direito (Nordeste)",
  "direita (Leste)",
  "o canto inferior-direito (Sudeste)",
  "baixo (Sul)",
  "o canto inferior-esquerdo (Sudoeste)",
  "esquerda (Oeste)",
  "o canto superior-esquerdo (Noroeste)",
];

/**
 * Resolve o resultado da tabela da condição Confuso (1d6 + opcional 1d8).
 * Corrige o bug da macro original (`direcoes[d8]` falhava para d8=8).
 */
export function resolverResultadoConfuso(d6, d8 = null) {
  const r6 = Math.max(1, Math.min(6, Math.trunc(Number(d6) || 1)));
  if (r6 === 1) {
    const r8 = Math.max(1, Math.min(8, Math.trunc(Number(d8) || 1)));
    return `Movimenta-se para ${DIRECOES_CONFUSO[r8 - 1]} (1d8 = ${r8}).`;
  }
  if (r6 === 2 || r6 === 3) {
    return "Não pode fazer ações, exceto reações, e fica balbuciando incoerentemente.";
  }
  if (r6 === 4 || r6 === 5) {
    return "Usa a arma que estiver empunhando para atacar a criatura mais próxima, ou a si mesmo se estiver sozinho (apenas role o dano).";
  }
  return "A condição termina e pode agir normalmente!";
}

/**
 * Determina se um Token ou Combatant representa um inimigo / ameaça em T20.
 *  - Personagem de Jogador (`character`): NUNCA é tratado como inimigo em Iniciativa Única.
 *  - Ameaça (`npc`) ou Perigo Complexo (`hazard`): sempre inimigo, exceto aliado explícito (disposition === 1) com dono jogador.
 *  - Personagem do Mestre (`simple`): apenas se marcado como Hostil (disposition === -1) ou com flag explícita de inimigo.
 */
export function ehInimigoT20(entry) {
  const actor = entry?.actor;
  const disp = Number(
    entry?.token?.disposition ??
      entry?.document?.disposition ??
      entry?.disposition ??
      actor?.prototypeToken?.disposition ??
      0
  );
  if (!actor) return disp === -1;
  if (actor.type === "character" || actor.type === "bases") return false;
  if (actor.type === "npc" || actor.type === "hazard") {
    if (disp === -1) return true;
    const nomeNorm = normalizarNome(actor.name || entry?.name || "");
    const ehConvocacao = /\b(capanga|convocad[oa]|invocad[oa]|familiar|parceiro|aliado|montaria)\b/i.test(nomeNorm);
    if ((disp === 1 && actor.hasPlayerOwner === true) || ehConvocacao) return false;
    return true;
  }
  if (actor.type === "simple") {
    return disp === -1 || Boolean(entry?.flags?.[MODULE_ID]?.grupoInimigo);
  }
  return false;
}

/**
 * Determina se um Token representa uma ficha de jogador (PC) na cena.
 */
export function ehTokenJogadorT20(token) {
  const actor = token?.actor;
  return Boolean(actor && actor.type === "character");
}

/**
 * Classifica todos os tokens ativos da cena em dois grupos:
 *  - `jogadores`: fichas `character` (marcadas por padrão)
 *  - `naoJogadores`: Ameaças (`npc`), Perigos Complexos (`hazard`), Personagens do Mestre (`simple`), etc.
 *    (apenas `npc` e `hazard` vêm marcados por padrão para não puxar NPCs pacíficos).
 */
export function listarTokensCenaParaCombate(placeables = []) {
  const tipoLabels = {
    npc: "Ameaça",
    hazard: "Perigo Complexo",
    simple: "NPC Mestre",
    bases: "Base",
  };
  const jogadores = [];
  const naoJogadores = [];
  for (const t of placeables || []) {
    if (!t?.id || !t?.actor) continue;
    const bonusIni = Number(t.actor.system?.pericias?.inic?.value ?? t.actor.system?.atributos?.des?.value ?? 0);
    const item = {
      id: t.id,
      name: t.name || t.actor.name || "Token",
      actorType: t.actor.type,
      tipoLabel: tipoLabels[t.actor.type] || t.actor.type,
      bonusIni,
      bonusIniFmt: bonusIni >= 0 ? `+${bonusIni}` : `${bonusIni}`,
      marcadoPadrao: ehTokenJogadorT20(t) || ehInimigoT20(t),
    };
    if (ehTokenJogadorT20(t)) {
      jogadores.push(item);
    } else if (t.actor.type !== "bases") {
      naoJogadores.push(item);
    }
  }
  return { jogadores, naoJogadores };
}

/**
 * Calcula grupos, atualizações e remoções de Iniciativa Única para Inimigos (Regra Base T20, p. 231).
 * Nunca inclui fichas de jogadores (`character`).
 *  - modo "por_tipo": agrupa inimigos pelo nome base (ex.: "Aranha Gigante (2×)").
 *  - modo "todos_inimigos": coloca todos os inimigos em um único grupo ("Inimigos (N×)").
 *  - compactarCarrossel = true: mantém apenas 1 combatente representante por grupo no Combat Tracker / Carrossel
 *    e devolve os demais IDs em `removerIds` para evitar poluição visual.
 */
export function calcularIniciativaUnicaInimigos(
  combatants = [],
  { modo = "por_tipo", compactarCarrossel = true, rolarFn = null } = {}
) {
  const lista = Array.from(combatants?.values ? combatants.values() : combatants || []);
  const hostis = lista.filter((c) => ehInimigoT20(c));

  const grupos = new Map();
  for (const c of hostis) {
    const nomeLimpo = String(c.name || c.actor?.name || "Inimigo")
      .replace(/\s*\(\d+[×x]\)\s*$/gi, "")
      .replace(/\s*(?:#?\d+|\([A-Za-z0-9]+\))\s*$/g, "")
      .trim();
    const chave = modo === "todos_inimigos" ? "__todos_inimigos__" : normalizarNome(nomeLimpo) || "inimigo";
    if (!grupos.has(chave)) {
      grupos.set(chave, {
        chave,
        label: modo === "todos_inimigos" ? "Inimigos" : nomeLimpo,
        membros: [],
      });
    }
    grupos.get(chave).membros.push(c);
  }

  const updates = [];
  const removerIds = [];
  const resumoGrupos = [];
  for (const grp of grupos.values()) {
    // Usa o maior bônus de iniciativa do grupo e escolhe o líder representante
    let maiorBonus = -999;
    let lider = grp.membros[0];
    for (const m of grp.membros) {
      const b = Number(m.actor?.system?.pericias?.inic?.value ?? m.actor?.system?.atributos?.des?.value ?? 0);
      if (b > maiorBonus) {
        maiorBonus = b;
        lider = m;
      }
    }
    if (!Number.isFinite(maiorBonus) || maiorBonus === -999) maiorBonus = 0;

    const d20 = typeof rolarFn === "function" ? Number(rolarFn(grp, maiorBonus)) : Math.floor(Math.random() * 20) + 1;
    const iniciativaFinal = d20 + maiorBonus;
    const nomeGrupo = grp.membros.length > 1 ? `${grp.label} (${grp.membros.length}×)` : grp.label;

    if (compactarCarrossel && grp.membros.length > 1) {
      updates.push({ _id: lider.id, name: nomeGrupo, initiative: iniciativaFinal });
      for (const m of grp.membros) {
        if (m.id !== lider.id) removerIds.push(m.id);
      }
    } else {
      for (const m of grp.membros) {
        updates.push({
          _id: m.id,
          ...(compactarCarrossel && modo === "todos_inimigos" ? { name: nomeGrupo } : {}),
          initiative: iniciativaFinal,
        });
      }
    }

    resumoGrupos.push({
      label: nomeGrupo,
      quantidade: grp.membros.length,
      d20,
      bonus: maiorBonus,
      iniciativa: iniciativaFinal,
      liderId: lider.id,
      membrosNomes: grp.membros.map((m) => m.name || m.actor?.name || "Inimigo"),
    });
  }

  return { updates, removerIds, grupos: resumoGrupos };
}

/**
 * Envia a descrição de uma condição no Chat (usa `msgFromJournal` do tormenta20 quando disponível,
 * com fallback limpo para o resumo oficial).
 */
export async function enviarCondicaoNoChat(nomeCondicao) {
  const cond = CONDICOES_T20.find((c) => normalizarNome(c.nome) === normalizarNome(nomeCondicao) || c.id === nomeCondicao);
  const nomeFinal = cond?.nome || String(nomeCondicao || "Abalado");

  if (globalThis.game?.tormenta20?.macros?.msgFromJournal) {
    try {
      await globalThis.game.tormenta20.macros.msgFromJournal(nomeFinal, "tormenta20.basico", "Condições");
      return true;
    } catch {
      // Fallback abaixo
    }
  }

  await globalThis.ChatMessage?.create?.({
    content: `
      <div class="parasita-chat-card">
        <h3>${escapeHtml(nomeFinal)}${cond ? ` <small>(${escapeHtml(cond.tipoLabel)})</small>` : ""}</h3>
        <p>${escapeHtml(cond?.resumo || "Consulte o capítulo de Condições de Tormenta20.")}</p>
      </div>
    `,
  });
  return true;
}

/**
 * Executa a macro modernizada de Confuso (1d6 + 1d8 corrigido) para o token selecionado.
 */
export async function executarMacroConfuso(tokenOpcional = null) {
  const tok = tokenOpcional || globalThis.canvas?.tokens?.controlled?.[0] || null;
  if (!tok) {
    globalThis.ui?.notifications?.warn?.("Selecione um token para rolar a condição Confuso.");
    return null;
  }

  const r6 = await new Roll("1d6").evaluate();
  const rolls = [r6];
  let r8 = null;
  if (r6.total === 1) {
    r8 = await new Roll("1d8").evaluate();
    rolls.push(r8);
  }
  const texto = resolverResultadoConfuso(r6.total, r8?.total ?? null);

  await globalThis.ChatMessage?.create?.({
    speaker: ChatMessage.getSpeaker({ token: tok.document || tok, actor: tok.actor }),
    rolls,
    content: `
      <div class="parasita-chat-card">
        <h3><i class="fa-solid fa-hurricane"></i> Confuso — ${escapeHtml(tok.name)}</h3>
        <p><strong>1d6 = ${r6.total}${r8 ? ` · 1d8 = ${r8.total}` : ""}</strong></p>
        <p>${escapeHtml(texto)}</p>
      </div>
    `,
  });
  return { d6: r6.total, d8: r8?.total ?? null, texto };
}

/**
 * Executa a macro modernizada de Sangrando / Teste de Morte (1d20 + @con vs CD 15 + 1d6 perda).
 */
export async function executarMacroSangrando(tokenOpcional = null, { aplicarPerdaPV = false } = {}) {
  let tok = tokenOpcional || globalThis.canvas?.tokens?.controlled?.[0] || null;
  if (!tok && globalThis.game?.user?.character) {
    const charId = globalThis.game.user.character.id;
    tok =
      (globalThis.canvas?.tokens?.placeables || []).find((t) => t.actor?.id === charId) ||
      { name: globalThis.game.user.character.name, actor: globalThis.game.user.character };
  }
  if (!tok?.actor) {
    globalThis.ui?.notifications?.warn?.("Selecione o token do seu personagem para fazer o Teste de Morte (Sangrando).");
    return null;
  }
  if (!globalThis.game?.user?.isGM && tok.actor && !tok.actor.isOwner) {
    globalThis.ui?.notifications?.warn?.("Você só pode rolar Sangrando para um personagem que você controla.");
    return null;
  }

  const con = Number(tok.actor.system?.atributos?.con?.value ?? 0);
  const teste = await new Roll(`1d20 + ${con}`).evaluate();
  const passou = teste.total >= 15;
  const rolls = [teste];
  let perda = null;

  if (!passou) {
    perda = await new Roll("1d6").evaluate();
    rolls.push(perda);
    if (aplicarPerdaPV) {
      const pvAtual = Number(tok.actor.system?.attributes?.pv?.value ?? 0);
      await tok.actor.update({ "system.attributes.pv.value": pvAtual - perda.total });
    }
  }

  await globalThis.ChatMessage?.create?.({
    speaker: ChatMessage.getSpeaker({ token: tok.document || tok, actor: tok.actor }),
    rolls,
    content: `
      <div class="parasita-chat-card">
        <h3><i class="fa-solid fa-droplet"></i> Sangrando (Teste de Morte) — ${escapeHtml(tok.name)}</h3>
        <p><strong>Teste de Constituição (CD 15):</strong> ${teste.total} → <strong>${passou ? "Estabilizou!" : `Falhou! Perde ${perda.total} PV`}</strong>${!passou && aplicarPerdaPV ? " <em>(PV atualizado)</em>" : ""}</p>
      </div>
    `,
  });
  return { teste: teste.total, passou, perda: perda?.total ?? 0 };
}

/**
 * Detecta itens e habilidades no ator que afetam a condição ou recuperação de descanso em T20
 * (ex.: Berço das Fadas -> mínimo Confortável; Saco de dormir -> evita Ruim ao relento; Barraca; Refugiado; pratos especiais).
 */
export function detectarItensDeDescanso(actor) {
  const itens = Array.from(actor?.items?.values ? actor.items.values() : actor?.items || []);
  const achados = [];
  let qualidadeMinima = 0;

  for (const it of itens) {
    const nome = String(it?.name || "").trim();
    const norm = normalizarNome(nome);
    const descNorm = normalizarNome(String(it?.system?.description?.value || "").replace(/<[^>]+>/g, " "));
    if (!norm) continue;

    if (norm.includes("berco das fadas")) {
      qualidadeMinima = Math.max(qualidadeMinima, 2);
      achados.push({ nome, efeito: "Condição mínima Confortável (2/nv) mesmo ao relento + Suporte Ambiental" });
    } else if (norm.includes("saco de dormir")) {
      qualidadeMinima = Math.max(qualidadeMinima, 1);
      achados.push({ nome, efeito: "Evita descanso Ruim ao relento (mínimo Normal 1/nv)" });
    } else if (norm.includes("barraca")) {
      qualidadeMinima = Math.max(qualidadeMinima, 1);
      achados.push({ nome, efeito: "Abrigo ao relento (mínimo Normal 1/nv)" });
    } else if (
      norm.includes("refugiado") ||
      norm.includes("descanso") ||
      descNorm.includes("condicao de descanso") ||
      descNorm.includes("quando descansa") ||
      descNorm.includes("ao descansar")
    ) {
      achados.push({ nome, efeito: "Afeta recuperação/condição de descanso" });
    }
  }

  return { itens: achados, qualidadeMinima };
}

/**
 * Executa Descanso T20 em todos os tokens selecionados (ou personagens ativos) no Foundry v14,
 * aplicando automaticamente itens que garantem qualidade mínima (ex.: Berço das Fadas, Saco de dormir).
 */
export async function executarDescansoGrupo({
  qualidade = 1,
  modPV = 0,
  modPM = 0,
  curaCP = false,
  curaAC = false,
  aplicarItensDescanso = true,
  atores = null,
} = {}) {
  const listaAtores = Array.isArray(atores) && atores.length
    ? atores
    : (globalThis.canvas?.tokens?.controlled || []).map((t) => t.actor).filter(Boolean);

  if (!listaAtores.length) {
    globalThis.ui?.notifications?.warn?.("Selecione ao menos um token para descansar.");
    return null;
  }

  const condLabels = { 0.5: "Ruim (0,5/nv)", 1: "Normal (1/nv)", 2: "Confortável (2/nv)", 3: "Luxuoso (3/nv)" };
  const msgs = [];
  const avisosRaca = [];
  const notasItens = [];

  for (const actor of listaAtores) {
    const racaNome = normalizarNome(
      actor.items?.find?.((i) => i.type === "raca")?.name || actor.system?.detalhes?.raca || ""
    );
    if (racaNome.includes("osteon") || racaNome.includes("golem")) {
      avisosRaca.push(`${actor.name} (${racaNome})`);
    }

    const detItens = detectarItensDeDescanso(actor);
    const qualEfetiva =
      aplicarItensDescanso && detItens.qualidadeMinima > qualidade
        ? detItens.qualidadeMinima
        : qualidade;

    if (detItens.itens.length) {
      const listaNomes = detItens.itens.map((x) => x.nome).join(", ");
      const upgradeTxt = qualEfetiva > qualidade ? ` → elevado para ${condLabels[qualEfetiva] || qualEfetiva}` : "";
      notasItens.push(`<strong>${escapeHtml(actor.name)}:</strong> ${escapeHtml(listaNomes)}${escapeHtml(upgradeTxt)}`);
    }

    if (typeof actor.descanso === "function") {
      const m = await actor.descanso(qualEfetiva, modPV, modPM, curaCP ? 1 : 0, curaAC ? 1 : 0, false);
      if (m) msgs.push(String(m));
    } else {
      const nv = Math.max(1, Number(actor.system?.attributes?.nivel?.value ?? 1));
      const recPV = Math.max(1, Math.floor((qualEfetiva + modPV + (curaCP ? 1 : 0) + (curaAC ? 1 : 0)) * nv));
      const recPM = Math.max(1, Math.floor((qualEfetiva + modPM) * nv));
      const pv = actor.system?.attributes?.pv || { value: 0, max: 0 };
      const pm = actor.system?.attributes?.pm || { value: 0, max: 0 };
      await actor.update({
        "system.attributes.pv.value": Math.min(Number(pv.max || 0), Number(pv.value || 0) + recPV),
        "system.attributes.pm.value": Math.min(Number(pm.max || 0), Number(pm.value || 0) + recPM),
      });
      msgs.push(`${escapeHtml(actor.name)}: +${recPV} PV, +${recPM} PM`);
    }
  }

  const avisoHtml = avisosRaca.length
    ? `<p><em>Nota (exceções de descanso): ${escapeHtml(avisosRaca.join(", "))}</em></p>`
    : "";
  const itensHtml = notasItens.length
    ? `<p><strong>Itens/Habilidades de Descanso:</strong><br>${notasItens.join("<br>")}</p>`
    : "";

  await globalThis.ChatMessage?.create?.({
    content: `
      <div class="parasita-chat-card">
        <h3><i class="fa-solid fa-campground"></i> Descanso — ${escapeHtml(condLabels[qualidade] || `${qualidade}/nv`)}</h3>
        ${modPV ? `<p>Extra PV: +${modPV}/nível</p>` : ""}
        ${modPM ? `<p>Extra PM: +${modPM}/nível</p>` : ""}
        ${curaCP ? `<p>Cuidados Prolongados (+1 PV/nível)</p>` : ""}
        ${curaAC ? `<p>Acompanhamento Médico (+1 PV/nível)</p>` : ""}
        <p>${msgs.join("<br>")}</p>
        ${itensHtml}
        ${avisoHtml}
      </div>
    `,
  });
  return msgs;
}

/**
 * Inicia um Combate na cena ativa (compatível com Carousel Combat Tracker / `combat-tracker-dock`),
 * usando exatamente os tokens marcados nos grupos Jogadores e Não-Jogadores,
 * e compactando os inimigos em 1 carta por grupo no Carrossel quando Iniciativa Única está ativa.
 */
export async function iniciarCombateT20({
  tokenIdsJogadores = null, // Array<string> explícito da checklist (ou null para todos jogadores da cena)
  tokenIdsInimigos = null,  // Array<string> explícito da checklist (ou null para ameaças da cena)
  modoIniciativaInimigos = "todos_inimigos", // "todos_inimigos" | "por_tipo" | "individual"
  compactarCarrossel = true,
  rolarJogadores = false,
} = {}) {
  const scene = globalThis.canvas?.scene;
  if (!scene) {
    globalThis.ui?.notifications?.warn?.("Nenhuma cena ativa para iniciar combate.");
    return null;
  }

  const placeables = globalThis.canvas?.tokens?.placeables || [];
  const porId = new Map(placeables.map((t) => [t.id, t]));

  const jogadoresTokens = Array.isArray(tokenIdsJogadores)
    ? tokenIdsJogadores.map((id) => porId.get(id)).filter(Boolean)
    : placeables.filter((t) => ehTokenJogadorT20(t));

  const inimigosTokens = Array.isArray(tokenIdsInimigos)
    ? tokenIdsInimigos.map((id) => porId.get(id)).filter(Boolean)
    : placeables.filter((t) => ehInimigoT20(t));

  if (!jogadoresTokens.length && !inimigosTokens.length) {
    globalThis.ui?.notifications?.warn?.("Marque ao menos um jogador ou inimigo para iniciar o combate.");
    return null;
  }

  let combat = globalThis.game?.combat;
  if (!combat) {
    combat = await globalThis.Combat.create({ scene: scene.id, active: true });
  }

  const existentes = new Set(Array.from(combat.combatants?.values?.() || []).map((c) => c.tokenId));
  const novos = [];

  for (const t of jogadoresTokens) {
    if (existentes.has(t.id)) continue;
    novos.push({
      tokenId: t.id,
      sceneId: scene.id,
      actorId: t.actor?.id,
      hidden: Boolean(t.document?.hidden),
    });
  }

  const gruposResumoChat = [];
  if (
    inimigosTokens.length > 0 &&
    compactarCarrossel &&
    (modoIniciativaInimigos === "todos_inimigos" || modoIniciativaInimigos === "por_tipo")
  ) {
    // Cria apenas 1 combatente representante por grupo para não poluir o Carrossel
    const res = calcularIniciativaUnicaInimigos(
      inimigosTokens.map((t) => ({ id: t.id, name: t.name, actor: t.actor, token: t.document, flags: { [MODULE_ID]: { grupoInimigo: true } } })),
      { modo: modoIniciativaInimigos, compactarCarrossel: true }
    );
    for (const grp of res.grupos) {
      const tok = porId.get(grp.liderId);
      if (!tok || existentes.has(tok.id)) continue;
      novos.push({
        tokenId: tok.id,
        sceneId: scene.id,
        actorId: tok.actor?.id,
        name: grp.label,
        initiative: grp.iniciativa,
        hidden: Boolean(tok.document?.hidden),
        flags: { [MODULE_ID]: { grupoInimigo: true, membros: grp.membrosNomes } },
      });
      gruposResumoChat.push(grp);
    }
  } else {
    for (const t of inimigosTokens) {
      if (existentes.has(t.id)) continue;
      novos.push({
        tokenId: t.id,
        sceneId: scene.id,
        actorId: t.actor?.id,
        hidden: Boolean(t.document?.hidden),
        flags: { [MODULE_ID]: { grupoInimigo: true } },
      });
    }
  }

  if (novos.length) {
    await combat.createEmbeddedDocuments("Combatant", novos);
  }

  if (gruposResumoChat.length) {
    const linhas = gruposResumoChat
      .map(
        (g) =>
          `<li><strong>${escapeHtml(g.label)}</strong>: <strong>${g.iniciativa}</strong> <small>(1d20=${g.d20} ${g.bonus >= 0 ? "+" : ""}${g.bonus})</small></li>`
      )
      .join("");
    await globalThis.ChatMessage?.create?.({
      whisper: (globalThis.game?.users?.filter?.((u) => u.isGM) || []).map((u) => u.id),
      content: `
        <div class="parasita-chat-card">
          <h3><i class="fa-solid fa-swords"></i> Iniciativa Única — Inimigos (${modoIniciativaInimigos === "todos_inimigos" ? "Grupo Único" : "Por Tipo"})</h3>
          <ul>${linhas}</ul>
        </div>
      `,
    });
  } else if (inimigosTokens.length > 0) {
    if (modoIniciativaInimigos === "por_tipo" || modoIniciativaInimigos === "todos_inimigos") {
      await executarIniciativaUnicaInimigos(modoIniciativaInimigos, combat, { compactarCarrossel });
    } else {
      await combat.rollNPC();
    }
  }

  if (rolarJogadores) {
    const idsPC = Array.from(combat.combatants?.values?.() || [])
      .filter((c) => c.actor?.type === "character")
      .map((c) => c.id);
    if (idsPC.length) await combat.rollInitiative(idsPC);
  }

  if (!combat.started) {
    await combat.startCombat();
  }

  if (globalThis.ui?.combatDock?.render) {
    globalThis.ui.combatDock.render(true);
  }

  globalThis.ui?.notifications?.info?.(
    `Combate iniciado com ${combat.combatants?.size || novos.length} entrada(s) no Carrossel!`
  );
  return combat;
}

/**
 * Aplica Iniciativa Única para Inimigos (Regra Base T20) no combate ativo.
 * Quando `compactarCarrossel = true`, remove as duplicatas do mesmo grupo deixando 1 carta por grupo no Carrossel.
 */
export async function executarIniciativaUnicaInimigos(
  modo = "por_tipo",
  combatOpcional = null,
  { compactarCarrossel = true } = {}
) {
  const combat = combatOpcional || globalThis.game?.combat;
  if (!combat) {
    globalThis.ui?.notifications?.warn?.("Nenhum combate ativo no momento.");
    return null;
  }
  const res = calcularIniciativaUnicaInimigos(combat.combatants, { modo, compactarCarrossel });
  if (!res.updates.length) {
    globalThis.ui?.notifications?.warn?.("Nenhuma ameaça, perigo complexo ou inimigo encontrado no combate ativo.");
    return res;
  }
  await combat.updateEmbeddedDocuments("Combatant", res.updates);
  if (compactarCarrossel && res.removerIds.length) {
    await combat.deleteEmbeddedDocuments("Combatant", res.removerIds);
  }
  if (globalThis.ui?.combatDock?.render) {
    globalThis.ui.combatDock.render(true);
  }

  const linhas = res.grupos
    .map(
      (g) =>
        `<li><strong>${escapeHtml(g.label)}</strong>: <strong>${g.iniciativa}</strong> <small>(1d20=${g.d20} ${g.bonus >= 0 ? "+" : ""}${g.bonus})</small></li>`
    )
    .join("");
  await globalThis.ChatMessage?.create?.({
    whisper: (globalThis.game?.users?.filter?.((u) => u.isGM) || []).map((u) => u.id),
    content: `
      <div class="parasita-chat-card">
        <h3><i class="fa-solid fa-swords"></i> Iniciativa Única — Inimigos (${modo === "todos_inimigos" ? "Grupo Único" : "Por Tipo"})</h3>
        <ul>${linhas}</ul>
      </div>
    `,
  });
  globalThis.ui?.notifications?.info(
    `Iniciativa única aplicada em ${res.grupos.length} grupo(s)${res.removerIds.length ? ` (${res.removerIds.length} duplicata(s) compactada(s) no Carrossel)` : ""}.`
  );
  return res;
}

/**
 * Adiciona uma entrada extra de iniciativa (Múltipla Iniciativa) para chefões selecionados.
 */
export async function adicionarMultiplaIniciativa({ deltaIniciativa = null } = {}) {
  const combat = globalThis.game?.combat;
  const tokens = globalThis.canvas?.tokens?.controlled || [];
  if (!combat || !tokens.length) {
    globalThis.ui?.notifications?.warn?.("Selecione ao menos um token e tenha um combate ativo.");
    return [];
  }
  const criar = tokens.map((t) => {
    const existente = combat.combatants?.find?.((c) => c.tokenId === t.id);
    const iniBase = existente?.initiative != null && deltaIniciativa != null
      ? Number(existente.initiative) + Number(deltaIniciativa)
      : null;
    return {
      tokenId: t.id,
      sceneId: t.scene?.id || globalThis.canvas?.scene?.id,
      actorId: t.actor?.id,
      hidden: Boolean(t.document?.hidden),
      ...(iniBase !== null ? { initiative: iniBase } : {}),
    };
  });
  const criados = await combat.createEmbeddedDocuments("Combatant", criar);
  globalThis.ui?.notifications?.info(`Múltipla iniciativa adicionada para ${criar.length} token(s).`);
  return criados;
}

const BaseAppV2 =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.api?.ApplicationV2
    ? foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2)
    : class {};

export class ParasitaUtilitiesApp extends BaseAppV2 {
  static DEFAULT_OPTIONS = {
    id: "parasita-t20-utilities",
    classes: ["parasita-aleatorio", "parasita-utilities"],
    tag: "form",
    window: {
      title: "ParasitaAleatório — Utilitários de Mesa T20",
      icon: "fa-solid fa-toolbox",
      resizable: true,
    },
    position: {
      width: 680,
      height: 620,
    },
    actions: {
      trocarAba: ParasitaUtilitiesApp._onTrocarAba,
      enviarCondicao: ParasitaUtilitiesApp._onEnviarCondicao,
      alternarCondicaoToken: ParasitaUtilitiesApp._onAlternarCondicaoToken,
      executarDescanso: ParasitaUtilitiesApp._onExecutarDescanso,
      rolarConfuso: ParasitaUtilitiesApp._onRolarConfuso,
      rolarSangrando: ParasitaUtilitiesApp._onRolarSangrando,
      iniciarCombate: ParasitaUtilitiesApp._onIniciarCombate,
      iniciativaUnicaPorTipo: ParasitaUtilitiesApp._onIniciativaUnicaPorTipo,
      iniciativaUnicaTodos: ParasitaUtilitiesApp._onIniciativaUnicaTodos,
      adicionarMultiplaIni: ParasitaUtilitiesApp._onAdicionarMultiplaIni,
      marcarGrupoCombate: ParasitaUtilitiesApp._onMarcarGrupoCombate,
      atualizarListaCena: ParasitaUtilitiesApp._onAtualizarListaCena,
      escolherImagemForma: ParasitaUtilitiesApp._onEscolherImagemForma,
      aplicarTransformacao: ParasitaUtilitiesApp._onAplicarTransformacao,
      reverterTransformacao: ParasitaUtilitiesApp._onReverterTransformacao,
      salvarFormaFavorita: ParasitaUtilitiesApp._onSalvarFormaFavorita,
      aplicarFormaSalva: ParasitaUtilitiesApp._onAplicarFormaSalva,
      editarFormaSalva: ParasitaUtilitiesApp._onEditarFormaSalva,
      removerFormaSalva: ParasitaUtilitiesApp._onRemoverFormaSalva,
      novoPerfilForma: ParasitaUtilitiesApp._onNovoPerfilForma,
      alterarHostilidadeToken: ParasitaUtilitiesApp._onAlterarHostilidadeToken,
      focarConvocacaoToken: ParasitaUtilitiesApp._onFocarConvocacaoToken,
      montarPerfilUI: ParasitaUtilitiesApp._onMontarPerfilUI,
      desmontarAtorUI: ParasitaUtilitiesApp._onDesmontarAtorUI,
      salvarPerfilMontariaUI: ParasitaUtilitiesApp._onSalvarPerfilMontariaUI,
      editarPerfilMontariaUI: ParasitaUtilitiesApp._onEditarPerfilMontariaUI,
      removerPerfilMontariaUI: ParasitaUtilitiesApp._onRemoverPerfilMontariaUI,
      escolherImagemMontaria: ParasitaUtilitiesApp._onEscolherImagemMontaria,
    },
  };

  static PARTS = {
    body: {
      template: `modules/${MODULE_ID}/parasita_aleatorio/templates/t20-utilities.hbs`,
      scrollable: [".parasita-scroll"],
    },
  };

  constructor(options = {}) {
    super(options);
    const ehGM = Boolean(globalThis.game?.user?.isGM);
    let abaInicial = options.abaInicial || (ehGM ? "condicoes" : "descanso");
    if (!ehGM && ["condicoes", "hostilidades", "iniciativa"].includes(abaInicial)) {
      abaInicial = "descanso";
    }
    this.estado = {
      abaAtiva: abaInicial,
      buscaCondicao: "",
      qualidadeDescanso: "1",
      modPV: 0,
      modPM: 0,
      curaCP: false,
      curaAC: false,
      descansoGrupo: ehGM,
      aplicarItensDescanso: true,
      aplicarPerdaPVSangrando: true,
      modoIniciativaInimigos: "todos_inimigos",
      compactarCarrossel: true,
      rolarJogadoresCombate: false,
      tokensMarcados: {},
      deltaMultiplaIni: "",
      formaPreset: "feroz",
      formaNome: "Forma Feroz",
      formaCategoria: "Druida — Forma Selvagem",
      formaImg: "",
      formaTamanho: "med",
      formaScale: 1,
      formaAlpha: 1,
      formaUsarTint: false,
      formaTint: "#ffffff",
      formaEspelharX: false,
      formaVisaoEscuro: 0,
      formaLuzRaio: 0,
      formaAplicarBonus: true,
      formaBonusFor: 2,
      formaBonusDes: 0,
      formaBonusCon: 0,
      formaBonusDefesa: 2,
      formaBonusDesloc: 0,
      formaBonusRD: 0,
      formaEditandoId: "",
      formaAtorAlvoId: "",
      formaAtorOrigemId: "",
      formaAlterarNome: false,
      montariaAtorId: "",
      montariaEditandoId: "",
      montariaNome: "",
      montariaImg: "icons/svg/horse.svg",
      montariaTamanho: "gra",
      montariaDeslocamento: 12,
    };
  }

  async _prepareContext() {
    const ehGM = Boolean(globalThis.game?.user?.isGM);
    const termo = normalizarNome(this.estado.buscaCondicao);
    const condicoes = CONDICOES_T20.filter(
      (c) => !termo || normalizarNome(`${c.nome} ${c.tipoLabel} ${c.resumo}`).includes(termo)
    );
    const selecionados = globalThis.canvas?.tokens?.controlled || [];
    const tokenPrincipal = selecionados[0] || null;
    const atorUsuario = ehGM
      ? tokenPrincipal?.actor || globalThis.game?.user?.character || null
      : tokenPrincipal?.actor ||
        globalThis.game?.user?.character ||
        (globalThis.game?.actors?.contents || []).find((a) => a.type === "character" && a.isOwner) ||
        null;
    const recursos = detectarRecursosDoPersonagem(atorUsuario);

    const placeables = globalThis.canvas?.tokens?.placeables || [];
    const tokensConvocacoesCena = placeables
      .filter((t) => {
        const a = t.actor;
        if (!a || a.type === "character") return false;
        const nomeNorm = normalizarNome(t.name || a.name || "");
        const pareceConv = /\b(capanga|convocad[oa]|invocad[oa]|familiar|parceiro|aliado|montaria|elemental)\b/i.test(nomeNorm);
        return (a.isOwner && pareceConv) || (a.isOwner && a.type === "simple");
      })
      .map((t) => ({
        id: t.id,
        name: t.name,
        img: t.document?.texture?.src || t.actor?.img || "icons/svg/mystery-man.svg",
      }));

    const tokensCenaHostilidade = ehGM
      ? placeables.map((t) => ({
          id: t.id,
          name: t.name,
          type: t.actor?.type || "token",
          img: t.document?.texture?.src || t.actor?.img || "icons/svg/mystery-man.svg",
          disposition: Number(t.document?.disposition ?? 0),
        }))
      : [];

    const mostrarAbaTurnos = ehGM || recursos.sangrandoOuConfuso;
    const mostrarAbaTransformacao = ehGM || recursos.temTransformacao;
    const mostrarAbaConvocacoes = ehGM || recursos.temConvocacao || tokensConvocacoesCena.length > 0;

    if (!ehGM) {
      if (
        ["condicoes", "hostilidades", "iniciativa"].includes(this.estado.abaAtiva) ||
        (this.estado.abaAtiva === "turnos" && !mostrarAbaTurnos) ||
        (this.estado.abaAtiva === "transformacao" && !mostrarAbaTransformacao) ||
        (this.estado.abaAtiva === "convocacoes" && !mostrarAbaConvocacoes)
      ) {
        this.estado.abaAtiva = "descanso";
      }
    }

    const alvosDescanso = this.estado.descansoGrupo
      ? selecionados
      : atorUsuario
        ? [{ name: atorUsuario.name, actor: atorUsuario }]
        : selecionados;
    const itensDescansoResumo = alvosDescanso
      .map((t) => {
        const det = detectarItensDeDescanso(t.actor);
        return det.itens.length
          ? { ator: t.name, itens: det.itens.map((x) => `${x.nome} (${x.efeito})`).join("; ") }
          : null;
      })
      .filter(Boolean);

    const cena = listarTokensCenaParaCombate(placeables);
    const aplicarMarcacao = (lista) =>
      lista.map((item) => {
        if (this.estado.tokensMarcados[item.id] === undefined) {
          this.estado.tokensMarcados[item.id] = item.marcadoPadrao;
        }
        return { ...item, checked: Boolean(this.estado.tokensMarcados[item.id]) };
      });

    const atorAlvoForma =
      tokenPrincipal?.actor ||
      (this.estado.formaAtorAlvoId ? globalThis.game?.actors?.get?.(this.estado.formaAtorAlvoId) : null) ||
      atorUsuario ||
      (ehGM ? (globalThis.game?.actors?.contents || []).find((a) => a.type === "character") : null) ||
      null;
    if (atorAlvoForma && !this.estado.formaAtorAlvoId) {
      this.estado.formaAtorAlvoId = atorAlvoForma.id;
    }
    const atoresAlvoForma = (globalThis.game?.actors?.contents || [])
      .filter((a) => ehGM || a.isOwner)
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pt-BR"))
      .map((a) => ({
        id: a.id,
        name: a.name,
        selected: a.id === (atorAlvoForma?.id || this.estado.formaAtorAlvoId),
      }));

    const transformacaoAtiva = tokenPrincipal ? obterTransformacaoAtiva(tokenPrincipal.document) : null;
    const formasSalvas = atorAlvoForma ? obterFormasSalvas(atorAlvoForma) : [];
    const atoresMundoTransformacao = (globalThis.game?.actors?.contents || [])
      .filter((a) => a.id !== tokenPrincipal?.actor?.id)
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pt-BR"))
      .map((a) => ({
        id: a.id,
        name: a.name,
        img: a.prototypeToken?.texture?.src || a.img || "",
        width: Number(a.prototypeToken?.width || 1),
        selected: a.id === this.estado.formaAtorOrigemId,
      }));

    return {
      estado: this.estado,
      condicoes,
      itensDescansoResumo,
      tokensJogadoresCena: aplicarMarcacao(cena.jogadores),
      tokensNaoJogadoresCena: aplicarMarcacao(cena.naoJogadores),
      tokenPrincipalNome: tokenPrincipal?.name || "",
      temTokenPrincipal: Boolean(tokenPrincipal),
      atorAlvoFormaNome: atorAlvoForma?.name || "",
      atoresAlvoForma,
      transformacaoAtiva,
      formasSalvas,
      atoresMundoTransformacao,
      presetsFormaSelvagem: PRESETS_FORMA_SELVAGEM.map((p) => ({
        ...p,
        selected: p.id === this.estado.formaPreset,
      })),
      tamanhosTransformacao: TAMANHOS_TRANSFORMACAO.map((t) => ({
        ...t,
        selected: t.id === this.estado.formaTamanho,
      })),
      ehGM,
      mostrarAbaTurnos,
      mostrarAbaTransformacao,
      mostrarAbaConvocacoes,
      convocacoesItens: recursos.convocacoesItens || [],
      tokensConvocacoesCena,
      tokensCenaHostilidade,
      atorUsuarioNome: atorUsuario?.name || "",
      qtdSelecionados: selecionados.length,
      temCombate: Boolean(globalThis.game?.combat),
      ...this._prepararContextoMontaria(ehGM, atorUsuario),
    };
  }

  _obterAtorAlvoMontaria() {
    if (this.estado.montariaAtorId) {
      const a = globalThis.game?.actors?.get?.(this.estado.montariaAtorId);
      if (a) return a;
    }
    const tok = globalThis.canvas?.tokens?.controlled?.[0];
    if (tok?.actor) return tok.actor;
    if (globalThis.game?.user?.character) return globalThis.game.user.character;
    const todos = globalThis.game?.actors?.contents || [];
    return (
      todos.find((a) => a.type === "character" && (globalThis.game?.user?.isGM || a.isOwner)) ||
      todos.find((a) => a.type === "character") ||
      null
    );
  }

  _prepararContextoMontaria(ehGM, atorUsuario) {
    const todos = globalThis.game?.actors?.contents || [];
    const atorMont = this._obterAtorAlvoMontaria() || atorUsuario;
    if (atorMont && !this.estado.montariaAtorId) {
      this.estado.montariaAtorId = atorMont.id;
    }
    const atoresMontaria = todos
      .filter((a) => a.type === "character" && (ehGM || a.isOwner))
      .map((a) => ({ id: a.id, name: a.name, selected: a.id === atorMont?.id }));

    const perfisMontaria = atorMont
      ? obterPerfisMontaria(atorMont).map((p) => ({
          ...p,
          ehPerfilSalvo: p.origem === "perfil",
          origemLabel: p.origem === "perfil" ? "Perfil Salvo" : "Ficha",
        }))
      : [];

    const flagMontado = atorMont?.flags?.[MODULE_ID]?.[FLAG_MONTADO_PERFIL] || null;
    const tokAtor = atorMont
      ? (globalThis.canvas?.tokens?.placeables || []).find((t) => t.actor?.id === atorMont.id) || null
      : null;
    const vinculoToken = tokAtor ? obterIdMontaria(tokAtor.document) : null;
    const montadoAtualmente = Boolean(flagMontado?.ativo || vinculoToken);
    const montariaAtivaNome = flagMontado?.nome || (vinculoToken ? "Montaria na cena" : "");

    return {
      atoresMontaria,
      atorMontariaNome: atorMont?.name || "Nenhum Personagem",
      perfisMontaria,
      montadoAtualmente,
      montariaAtivaNome,
      regrasMontaria: REGRAS_MONTARIA_T20,
      tamanhosMontaria: TAMANHOS_TRANSFORMACAO.map((t) => ({
        ...t,
        selected: t.id === this.estado.montariaTamanho,
      })),
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);
    const root = this.element;
    if (!root) return;

    const busca = root.querySelector('input[name="buscaCondicao"]');
    if (busca) {
      busca.addEventListener("input", () => {
        this.estado.buscaCondicao = busca.value;
        const termo = normalizarNome(busca.value);
        root.querySelectorAll("[data-condicao-item]").forEach((el) => {
          el.style.display = !termo || normalizarNome(el.textContent).includes(termo) ? "" : "none";
        });
      });
    }

    root.querySelectorAll("input[data-combate-token-id]").forEach((cb) => {
      cb.addEventListener("change", () => {
        this.estado.tokensMarcados[cb.dataset.combateTokenId] = cb.checked;
      });
    });

    root.querySelectorAll("input:not([name='buscaCondicao']):not([data-combate-token-id]), select").forEach((el) => {
      el.addEventListener("change", () => {
        if (!el.name) return;
        this.estado[el.name] = el.type === "checkbox" ? el.checked : el.value;
        if (el.name === "formaPreset") {
          const preset = PRESETS_FORMA_SELVAGEM.find((p) => p.id === el.value);
          if (preset) {
            this.estado.formaNome = preset.nome;
            this.estado.formaCategoria = preset.categoria || "Personalizado";
            if (preset.img) this.estado.formaImg = preset.img;
            this.estado.formaTamanho = preset.tamanho;
            this.estado.formaScale = Number(preset.scale ?? 1);
            this.estado.formaAlpha = Number(preset.alpha ?? 1);
            this.estado.formaUsarTint = Boolean(preset.usarTint);
            this.estado.formaTint = preset.tint || "#ffffff";
            this.estado.formaVisaoEscuro = Number(preset.visaoEscuro || 0);
            this.estado.formaLuzRaio = Number(preset.luzRaio || 0);
            this.estado.formaBonusFor = Number(preset.bonus?.for || 0);
            this.estado.formaBonusDes = Number(preset.bonus?.des || 0);
            this.estado.formaBonusCon = Number(preset.bonus?.con || 0);
            this.estado.formaBonusDefesa = Number(preset.bonus?.defesa || 0);
            this.estado.formaBonusDesloc = Number(preset.bonus?.deslocamento || 0);
            this.estado.formaBonusRD = Number(preset.bonus?.rd || 0);
            this.estado.formaEditandoId = "";
            this.render();
          }
        } else if (el.name === "formaAtorOrigemId" && el.value) {
          const ator = globalThis.game?.actors?.get?.(el.value);
          if (ator) {
            this.estado.formaImg = ator.prototypeToken?.texture?.src || ator.img || this.estado.formaImg;
            const w = Number(ator.prototypeToken?.width || 1);
            this.estado.formaTamanho = w >= 4 ? "col" : w === 3 ? "eno" : w === 2 ? "gra" : "med";
            if (!this.estado.formaNome || this.estado.formaNome === "Metamorfose / Outra") {
              this.estado.formaNome = ator.name;
            }
            this.render();
          }
        } else if (el.name === "montariaAtorId") {
          this.estado.montariaAtorId = el.value;
          this.estado.montariaEditandoId = "";
          this.render();
        }
      });
    });
  }

  static _onTrocarAba(_ev, target) {
    this.estado.abaAtiva = target.dataset.aba || "condicoes";
    this.render();
  }

  static async _onEnviarCondicao(_ev, target) {
    await enviarCondicaoNoChat(target.dataset.nome);
  }

  static async _onAlternarCondicaoToken(_ev, target) {
    const condId = target.dataset.id;
    const tokens = globalThis.canvas?.tokens?.controlled || [];
    if (!tokens.length) {
      ui.notifications.warn("Selecione ao menos um token no mapa para aplicar/remover a condição.");
      return;
    }
    for (const t of tokens) {
      if (t.actor?.toggleStatusEffect) {
        await t.actor.toggleStatusEffect(condId);
      }
    }
  }

  static async _onExecutarDescanso() {
    const ehGM = Boolean(globalThis.game?.user?.isGM);
    let atores = null;
    if (!this.estado.descansoGrupo) {
      const atorProprio = ehGM
        ? (globalThis.canvas?.tokens?.controlled || [])[0]?.actor || globalThis.game?.user?.character || null
        : globalThis.game?.user?.character ||
          (globalThis.canvas?.tokens?.controlled || []).find((t) => t.actor?.isOwner)?.actor ||
          (globalThis.game?.actors?.contents || []).find((a) => a.type === "character" && a.isOwner) ||
          null;
      if (atorProprio) atores = [atorProprio];
    } else {
      const selecionados = (globalThis.canvas?.tokens?.controlled || []).map((t) => t.actor).filter(Boolean);
      if (selecionados.length) {
        atores = selecionados;
      } else {
        const pjsCena = (globalThis.canvas?.tokens?.placeables || [])
          .filter((t) => t.actor?.type === "character")
          .map((t) => t.actor);
        if (pjsCena.length) atores = pjsCena;
      }
    }
    await executarDescansoGrupo({
      qualidade: parseFloat(this.estado.qualidadeDescanso) || 1,
      modPV: parseInt(this.estado.modPV, 10) || 0,
      modPM: parseInt(this.estado.modPM, 10) || 0,
      curaCP: Boolean(this.estado.curaCP),
      curaAC: Boolean(this.estado.curaAC),
      aplicarItensDescanso: Boolean(this.estado.aplicarItensDescanso),
      atores,
    });
  }

  static async _onIniciarCombate() {
    const cena = listarTokensCenaParaCombate(globalThis.canvas?.tokens?.placeables || []);
    const tokenIdsJogadores = cena.jogadores
      .filter((t) => this.estado.tokensMarcados[t.id] ?? t.marcadoPadrao)
      .map((t) => t.id);
    const tokenIdsInimigos = cena.naoJogadores
      .filter((t) => this.estado.tokensMarcados[t.id] ?? t.marcadoPadrao)
      .map((t) => t.id);

    await iniciarCombateT20({
      tokenIdsJogadores,
      tokenIdsInimigos,
      modoIniciativaInimigos: this.estado.modoIniciativaInimigos || "todos_inimigos",
      compactarCarrossel: Boolean(this.estado.compactarCarrossel),
      rolarJogadores: Boolean(this.estado.rolarJogadoresCombate),
    });
    this.render();
  }

  static _onMarcarGrupoCombate(_ev, target) {
    const grupo = target.dataset.grupo;
    const modo = target.dataset.modo;
    const cena = listarTokensCenaParaCombate(globalThis.canvas?.tokens?.placeables || []);
    const lista = grupo === "jogadores" ? cena.jogadores : cena.naoJogadores;
    for (const item of lista) {
      if (modo === "todos") this.estado.tokensMarcados[item.id] = true;
      else if (modo === "nenhum") this.estado.tokensMarcados[item.id] = false;
      else if (modo === "ameacas") this.estado.tokensMarcados[item.id] = item.actorType === "npc" || item.actorType === "hazard";
    }
    this.render();
  }

  static _onAtualizarListaCena() {
    this.render();
  }

  static async _onRolarConfuso() {
    await executarMacroConfuso();
  }

  static async _onRolarSangrando() {
    await executarMacroSangrando(null, { aplicarPerdaPV: Boolean(this.estado.aplicarPerdaPVSangrando) });
  }

  static async _onIniciativaUnicaPorTipo() {
    await executarIniciativaUnicaInimigos("por_tipo", null, {
      compactarCarrossel: Boolean(this.estado.compactarCarrossel),
    });
  }

  static async _onIniciativaUnicaTodos() {
    await executarIniciativaUnicaInimigos("todos_inimigos", null, {
      compactarCarrossel: Boolean(this.estado.compactarCarrossel),
    });
  }

  static async _onAdicionarMultiplaIni() {
    const deltaRaw = String(this.estado.deltaMultiplaIni ?? "").trim();
    const delta = deltaRaw === "" ? null : Number(deltaRaw);
    await adicionarMultiplaIniciativa({ deltaIniciativa: Number.isFinite(delta) ? delta : null });
  }

  static _onEscolherImagemForma() {
    const FP = globalThis.foundry?.applications?.apps?.FilePicker?.implementation || globalThis.FilePicker;
    if (!FP) {
      globalThis.ui?.notifications?.warn?.("FilePicker indisponível neste ambiente.");
      return;
    }
    const fp = new FP({
      type: "image",
      current: this.estado.formaImg || "",
      callback: (path) => {
        this.estado.formaImg = path;
        this.render();
      },
    });
    fp.browse();
  }

  _montarConfigFormaAtual() {
    return {
      id: this.estado.formaEditandoId || undefined,
      nomeForma: this.estado.formaNome || "Forma Selvagem",
      categoria: this.estado.formaCategoria || "Personalizado",
      img: this.estado.formaImg,
      tamanho: this.estado.formaTamanho || "med",
      scale: Number(this.estado.formaScale || 1),
      alpha: Number(this.estado.formaAlpha ?? 1),
      usarTint: Boolean(this.estado.formaUsarTint),
      tint: this.estado.formaTint || "#ffffff",
      espelharX: Boolean(this.estado.formaEspelharX),
      visaoEscuro: Number(this.estado.formaVisaoEscuro || 0),
      luzRaio: Number(this.estado.formaLuzRaio || 0),
      alterarNome: Boolean(this.estado.formaAlterarNome),
      aplicarBonus: Boolean(this.estado.formaAplicarBonus),
      bonus: {
        for: Number(this.estado.formaBonusFor || 0),
        des: Number(this.estado.formaBonusDes || 0),
        con: Number(this.estado.formaBonusCon || 0),
        defesa: Number(this.estado.formaBonusDefesa || 0),
        deslocamento: Number(this.estado.formaBonusDesloc || 0),
        rd: Number(this.estado.formaBonusRD || 0),
      },
    };
  }

  static async _onAplicarTransformacao() {
    const tok = globalThis.canvas?.tokens?.controlled?.[0];
    if (!tok) {
      globalThis.ui?.notifications?.warn?.("Selecione o token do personagem no mapa para transformar.");
      return;
    }
    if (!this.estado.formaImg && !this.estado.formaUsarTint && Number(this.estado.formaAlpha ?? 1) === 1) {
      globalThis.ui?.notifications?.warn?.("Escolha uma imagem de token, um ator do mundo ou uma personalização visual.");
      return;
    }
    await aplicarTransformacaoToken(tok.document, this._montarConfigFormaAtual());
    this.render();
  }

  static async _onReverterTransformacao() {
    const tok = globalThis.canvas?.tokens?.controlled?.[0];
    if (!tok) {
      globalThis.ui?.notifications?.warn?.("Selecione o token transformado no mapa para reverter.");
      return;
    }
    await reverterTransformacaoToken(tok.document);
    this.render();
  }

  _obterAtorAlvoForma() {
    const tok = globalThis.canvas?.tokens?.controlled?.[0];
    if (tok?.actor) return tok.actor;
    if (this.estado.formaAtorAlvoId) {
      const a = globalThis.game?.actors?.get?.(this.estado.formaAtorAlvoId);
      if (a) return a;
    }
    return globalThis.game?.user?.character || null;
  }

  static _onNovoPerfilForma() {
    this.estado.formaEditandoId = "";
    this.estado.formaPreset = "polimorfar";
    this.estado.formaNome = "Novo Perfil Personalizado";
    this.estado.formaCategoria = "Personalizado";
    this.estado.formaImg = "";
    this.estado.formaTamanho = "med";
    this.estado.formaScale = 1;
    this.estado.formaAlpha = 1;
    this.estado.formaUsarTint = false;
    this.estado.formaTint = "#ffffff";
    this.estado.formaEspelharX = false;
    this.estado.formaVisaoEscuro = 0;
    this.estado.formaLuzRaio = 0;
    this.estado.formaBonusFor = 0;
    this.estado.formaBonusDes = 0;
    this.estado.formaBonusCon = 0;
    this.estado.formaBonusDefesa = 0;
    this.estado.formaBonusDesloc = 0;
    this.estado.formaBonusRD = 0;
    this.render();
  }

  static async _onSalvarFormaFavorita() {
    const ator = this._obterAtorAlvoForma();
    if (!ator) {
      globalThis.ui?.notifications?.warn?.("Selecione um personagem/ator alvo para salvar o perfil na ficha.");
      return;
    }
    const cfg = this._montarConfigFormaAtual();
    await salvarFormaFavoritaNoAtor(ator, cfg);
    this.estado.formaEditandoId = "";
    globalThis.ui?.notifications?.info?.(`Perfil "${cfg.nomeForma}" salvo na ficha de ${ator.name}!`);
    this.render();
  }

  static _onEditarFormaSalva(_ev, target) {
    const ator = this._obterAtorAlvoForma();
    if (!ator) return;
    const forma = obterFormasSalvas(ator).find((f) => f.id === target.dataset.formaId);
    if (!forma) return;
    this.estado.formaEditandoId = forma.id;
    this.estado.formaNome = forma.nomeForma || "";
    this.estado.formaCategoria = forma.categoria || "Personalizado";
    this.estado.formaImg = forma.img || "";
    this.estado.formaTamanho = forma.tamanho || "med";
    this.estado.formaScale = Number(forma.scale ?? 1);
    this.estado.formaAlpha = Number(forma.alpha ?? 1);
    this.estado.formaUsarTint = Boolean(forma.usarTint);
    this.estado.formaTint = forma.tint || "#ffffff";
    this.estado.formaEspelharX = Boolean(forma.espelharX);
    this.estado.formaVisaoEscuro = Number(forma.visaoEscuro || 0);
    this.estado.formaLuzRaio = Number(forma.luzRaio || 0);
    this.estado.formaAlterarNome = Boolean(forma.alterarNome);
    this.estado.formaAplicarBonus = forma.aplicarBonus !== false;
    this.estado.formaBonusFor = Number(forma.bonus?.for || 0);
    this.estado.formaBonusDes = Number(forma.bonus?.des || 0);
    this.estado.formaBonusCon = Number(forma.bonus?.con || 0);
    this.estado.formaBonusDefesa = Number(forma.bonus?.defesa || 0);
    this.estado.formaBonusDesloc = Number(forma.bonus?.deslocamento || 0);
    this.estado.formaBonusRD = Number(forma.bonus?.rd || 0);
    this.render();
  }

  static async _onAplicarFormaSalva(_ev, target) {
    const tok = globalThis.canvas?.tokens?.controlled?.[0];
    const ator = this._obterAtorAlvoForma();
    if (!ator) return;
    const forma = obterFormasSalvas(ator).find((f) => f.id === target.dataset.formaId);
    if (!forma) return;
    if (!tok) {
      globalThis.ui?.notifications?.warn?.("Selecione o token no mapa para assumir este perfil.");
      return;
    }
    await aplicarTransformacaoToken(tok.document, forma);
    this.render();
  }

  static async _onRemoverFormaSalva(_ev, target) {
    const ator = this._obterAtorAlvoForma();
    if (!ator) return;
    await removerFormaFavoritaDoAtor(ator, target.dataset.formaId);
    this.render();
  }

  static async _onAlterarHostilidadeToken(_ev, target) {
    if (!globalThis.game?.user?.isGM) return;
    const tokenId = target.dataset.tokenId;
    const novaDisp = Number(target.dataset.disp);
    const tok = (globalThis.canvas?.tokens?.placeables || []).find((t) => t.id === tokenId);
    if (!tok?.document || !Number.isFinite(novaDisp)) return;
    await tok.document.update({ disposition: novaDisp });
    globalThis.game?.modules?.get?.(MODULE_ID)?.api?.atualizarDock?.();
    this.render();
  }

  static _onFocarConvocacaoToken(_ev, target) {
    const tokenId = target.dataset.tokenId;
    const tok = (globalThis.canvas?.tokens?.placeables || []).find((t) => t.id === tokenId);
    if (!tok) return;
    if (tok.isOwner) tok.control?.({ releaseOthers: true });
    globalThis.canvas?.animatePan?.({ x: tok.x, y: tok.y, duration: 250 });
  }

  static async _onMontarPerfilUI(_ev, target) {
    const ator = this._obterAtorAlvoMontaria();
    if (!ator) {
      globalThis.ui?.notifications?.warn?.("Selecione um personagem para montar.");
      return;
    }
    const pid = target.dataset.perfilId;
    const perfil = obterPerfisMontaria(ator).find((p) => p.id === pid);
    if (!perfil) return;
    await montarComPerfil(ator, perfil);
    this.render();
  }

  static async _onDesmontarAtorUI() {
    const ator = this._obterAtorAlvoMontaria();
    if (!ator) return;
    await desmontarAtor(ator);
    this.render();
  }

  static async _onSalvarPerfilMontariaUI() {
    const ator = this._obterAtorAlvoMontaria();
    if (!ator) {
      globalThis.ui?.notifications?.warn?.("Selecione um personagem para salvar o perfil de montaria.");
      return;
    }
    const nome = String(this.estado.montariaNome || "").trim();
    if (!nome) {
      globalThis.ui?.notifications?.warn?.("Informe o nome da montaria.");
      return;
    }
    await salvarPerfilMontaria(ator, {
      id: this.estado.montariaEditandoId || undefined,
      nome,
      img: this.estado.montariaImg || "icons/svg/horse.svg",
      tamanho: this.estado.montariaTamanho || "gra",
      deslocamento: Number(this.estado.montariaDeslocamento || 12),
    });
    this.estado.montariaEditandoId = "";
    this.estado.montariaNome = "";
    globalThis.ui?.notifications?.info?.(`Perfil de montaria "${nome}" salvo na ficha de ${ator.name}!`);
    this.render();
  }

  static _onEditarPerfilMontariaUI(_ev, target) {
    const ator = this._obterAtorAlvoMontaria();
    if (!ator) return;
    const perfil = obterPerfisMontaria(ator).find((p) => p.id === target.dataset.perfilId);
    if (!perfil) return;
    this.estado.montariaEditandoId = perfil.origem === "perfil" ? perfil.id : "";
    this.estado.montariaNome = perfil.nome || "";
    this.estado.montariaImg = perfil.img || "icons/svg/horse.svg";
    this.estado.montariaTamanho = perfil.tamanho || "gra";
    this.estado.montariaDeslocamento = Number(perfil.deslocamento || 12);
    this.render();
  }

  static async _onRemoverPerfilMontariaUI(_ev, target) {
    const ator = this._obterAtorAlvoMontaria();
    if (!ator) return;
    await removerPerfilMontaria(ator, target.dataset.perfilId);
    this.render();
  }

  static _onEscolherImagemMontaria() {
    const FP = globalThis.foundry?.applications?.apps?.FilePicker?.implementation || globalThis.FilePicker;
    if (!FP) return;
    const fp = new FP({
      type: "image",
      current: this.estado.montariaImg || "icons/svg/horse.svg",
      callback: (p) => {
        this.estado.montariaImg = p;
        this.render();
      },
    });
    fp.render(true);
  }
}
