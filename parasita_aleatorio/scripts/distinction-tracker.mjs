/**
 * ParasitaAleatório — Contador e Escalonamento Dinâmico de Poderes de Distinção (T20)
 *
 * Regra Oficial (Heróis de Arton, p. 107 / Deuses de Arton, p. 70):
 *  - A "Marca da Distinção" NÃO conta como um poder da distinção para efeitos que escalam
 *    "para cada poder da distinção que você possui".
 *  - Cada poder pertencente à mesma Distinção incrementa o contador `quantidade`.
 *  - Expõe `@distincoes.<slug>` em `Actor.prototype.getRollData()` para uso direto em fórmulas
 *    de ActiveEffects e rolagens (ex.: `@distincoes.cavaleiro_do_corvo`, `2 * @distincoes.dracomante_real`).
 *  - Sincroniza automaticamente ActiveEffects com `flags["t20-extras"].distincaoEscala` quando
 *    poderes são adicionados, editados ou removidos do ator.
 */

import { MODULE_ID } from "./text-utils.mjs";

let _cacheNomesDistincoes = null;

export function slugDistincao(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function ehMarcaDistincao(item) {
  const nome = String(item?.name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  return nome.startsWith("marca da distincao") || nome.startsWith("marca de distincao") || nome.includes("(marca da distincao)");
}

/**
 * Carrega a lista de nomes oficiais das 59 Distinções (Heróis + Deuses de Arton).
 */
export async function carregarNomesDistincoes() {
  if (_cacheNomesDistincoes) return _cacheNomesDistincoes;
  try {
    const resp = await fetch(`modules/${MODULE_ID}/parasita_aleatorio/data/regras_campanha_t20.json`);
    if (!resp.ok) return [];
    const data = await resp.json();
    _cacheNomesDistincoes = (data.distincoes || []).map((d) => d.nome);
    return _cacheNomesDistincoes;
  } catch {
    return [];
  }
}

/**
 * Identifica a qual Distinção um item `poder` pertence.
 * Prioridade:
 *  1. `item.flags["t20-extras"].distincao`
 *  2. `item.system.subtipo` correspondendo a uma Distinção conhecida (ou contendo "Distinção:")
 *  3. `item.system.origin` / nome da Marca da Distinção correspondendo a uma Distinção conhecida
 */
export function detectarDistincaoDoItem(item, nomesDistincoes = []) {
  if (!item || item.type !== "poder") return null;

  const flagDist = String(item.flags?.[MODULE_ID]?.distincao || "").trim();
  if (flagDist) return { nome: flagDist, slug: slugDistincao(flagDist) };

  const mapaOficial = new Map();
  for (const n of nomesDistincoes) {
    mapaOficial.set(slugDistincao(n), n);
  }

  const subtipo = String(item.system?.subtipo || "").trim();
  if (subtipo) {
    // Formato explícito "Distinção: Cavaleiro do Corvo"
    const mExpl = subtipo.match(/^distin[çc][ãa]o\s*[:\-–]\s*(.+)$/i);
    if (mExpl) {
      const nomeLimpo = mExpl[1].trim();
      const sl = slugDistincao(nomeLimpo);
      return { nome: mapaOficial.get(sl) || nomeLimpo, slug: sl };
    }
    const slSub = slugDistincao(subtipo);
    if (mapaOficial.has(slSub)) {
      return { nome: mapaOficial.get(slSub), slug: slSub };
    }
  }

  const origem = String(item.system?.origin || "").trim();
  if (origem) {
    const slOrig = slugDistincao(origem);
    if (mapaOficial.has(slOrig)) {
      return { nome: mapaOficial.get(slOrig), slug: slOrig };
    }
  }

  // Fallback para "Marca da Distinção: <Nome>" ou "Marca da Distinção (<Nome>)"
  const nomeItem = String(item.name || "").trim();
  if (ehMarcaDistincao(item)) {
    const mMarca = nomeItem.match(/(?:marca\s+d[ae]\s+distin[çc][ãa]o)\s*[:\-–(]\s*([^)]+)\)?/i);
    if (mMarca) {
      const n = mMarca[1].trim();
      const sl = slugDistincao(n);
      return { nome: mapaOficial.get(sl) || n, slug: sl };
    }
  }

  return null;
}

/**
 * Conta todos os poderes de Distinção no ator, agrupados por slug.
 * Pela regra oficial de T20, a Marca da Distinção é registrada em `temMarca`,
 * mas NÃO é somada em `quantidade`.
 */
export function contarPoderesDistincaoNoAtor(actor, nomesDistincoes = []) {
  const resultado = {};
  const itens = Array.from(actor?.items?.values ? actor.items.values() : actor?.items || []);

  for (const item of itens) {
    const dist = detectarDistincaoDoItem(item, nomesDistincoes);
    if (!dist || !dist.slug) continue;

    if (!resultado[dist.slug]) {
      resultado[dist.slug] = {
        slug: dist.slug,
        nome: dist.nome,
        quantidade: 0,
        temMarca: false,
        poderes: [],
      };
    }

    if (ehMarcaDistincao(item)) {
      resultado[dist.slug].temMarca = true;
    } else {
      resultado[dist.slug].quantidade += 1;
      resultado[dist.slug].poderes.push(item.name);
    }
  }

  return resultado;
}

/**
 * Calcula o valor escalonado de um efeito com base na quantidade de poderes da Distinção.
 *
 * Exemplos:
 *  - "+1 por poder da distinção": { base: 0, multiplicador: 1, divisor: 1, formato: "numero" }
 *  - "+2 por poder da distinção": { base: 0, multiplicador: 2, divisor: 1, formato: "numero" }
 *  - "+1 a cada 2 poderes (mín. 1)": { base: 0, multiplicador: 1, divisor: 2, minimo: 1, formato: "numero" }
 *  - "+1d6 por poder da distinção": { base: 0, multiplicador: 1, divisor: 1, formato: "dado", dado: "d6" }
 */
export function calcularValorEscalaDistincao(quantidade, escala = {}) {
  const qtd = Math.max(0, Number(quantidade) || 0);
  const base = Number(escala.base ?? 0) || 0;
  const mult = Number(escala.multiplicador ?? 1);
  const div = Math.max(1, Number(escala.divisor ?? 1) || 1);
  const formato = String(escala.formato || "numero").toLowerCase();

  let calculado = base + Math.floor((qtd * (Number.isFinite(mult) ? mult : 1)) / div);
  if (escala.minimo !== undefined && escala.minimo !== null && escala.minimo !== "") {
    calculado = Math.max(Number(escala.minimo), calculado);
  }
  if (escala.maximo !== undefined && escala.maximo !== null && escala.maximo !== "") {
    calculado = Math.min(Number(escala.maximo), calculado);
  }

  if (formato === "dado") {
    const dado = String(escala.dado || "d6").trim().replace(/^\d+/, "");
    return calculado > 0 ? `${calculado}${dado}` : "0";
  }

  return String(calculado);
}

/**
 * Gera mapa plano `{ [slug]: quantidade }` para injeção em `rollData.distincoes`.
 */
export function construirRollDataDistincoes(contagem) {
  const mapa = {};
  let total = 0;
  for (const [slug, info] of Object.entries(contagem || {})) {
    const q = Number(info?.quantidade || 0);
    mapa[slug] = q;
    total += q;
  }
  mapa.total = total;
  return mapa;
}

/**
 * Sincroniza as flags de contagem e todos os ActiveEffects com `flags["t20-extras"].distincaoEscala`
 * pertencentes ao ator (tanto diretos no ator quanto embutidos em seus itens).
 */
export async function sincronizarEfeitosDistincaoDoAtor(actor, nomesDistincoesOpcional = null) {
  if (!actor) return { contagem: {}, efeitosAtualizados: 0 };
  const nomesDistincoes = nomesDistincoesOpcional || (await carregarNomesDistincoes());
  const contagem = contarPoderesDistincaoNoAtor(actor, nomesDistincoes);

  let efeitosAtualizados = 0;

  // Atualiza ActiveEffects diretos do ator
  const efeitosAtor = Array.from(actor.effects?.values ? actor.effects.values() : actor.effects || []);
  const updatesAtor = [];
  for (const ef of efeitosAtor) {
    const escala = ef.flags?.[MODULE_ID]?.distincaoEscala;
    if (!escala?.distincao) continue;
    const sl = slugDistincao(escala.distincao);
    const qtd = contagem[sl]?.quantidade || 0;
    const novoVal = calcularValorEscalaDistincao(qtd, escala);
    const changes = Array.isArray(ef.system?.changes) ? ef.system.changes.map((c) => ({ ...c })) : [];
    const chaveAlvo = String(escala.chave || "").trim();
    let mudou = false;

    for (const ch of changes) {
      if (!chaveAlvo || ch.key === chaveAlvo) {
        if (String(ch.value) !== novoVal) {
          ch.value = novoVal;
          mudou = true;
        }
      }
    }
    if (mudou) {
      updatesAtor.push({ _id: ef.id, "system.changes": changes });
      efeitosAtualizados++;
    }
  }
  if (updatesAtor.length && typeof actor.updateEmbeddedDocuments === "function") {
    await actor.updateEmbeddedDocuments("ActiveEffect", updatesAtor);
  }

  // Atualiza ActiveEffects embutidos nos itens do ator
  const itens = Array.from(actor.items?.values ? actor.items.values() : actor.items || []);
  for (const item of itens) {
    const efsItem = Array.from(item.effects?.values ? item.effects.values() : item.effects || []);
    const updatesItem = [];
    for (const ef of efsItem) {
      const escala = ef.flags?.[MODULE_ID]?.distincaoEscala;
      if (!escala?.distincao) continue;
      const sl = slugDistincao(escala.distincao);
      const qtd = contagem[sl]?.quantidade || 0;
      const novoVal = calcularValorEscalaDistincao(qtd, escala);
      const changes = Array.isArray(ef.system?.changes) ? ef.system.changes.map((c) => ({ ...c })) : [];
      const chaveAlvo = String(escala.chave || "").trim();
      let mudou = false;

      for (const ch of changes) {
        if (!chaveAlvo || ch.key === chaveAlvo) {
          if (String(ch.value) !== novoVal) {
            ch.value = novoVal;
            mudou = true;
          }
        }
      }
      if (mudou) {
        updatesItem.push({ _id: ef.id, "system.changes": changes });
        efeitosAtualizados++;
      }
    }
    if (updatesItem.length && typeof item.updateEmbeddedDocuments === "function") {
      await item.updateEmbeddedDocuments("ActiveEffect", updatesItem);
    }
  }

  // Persiste resumo da contagem na flag do ator apenas se mudou (evita loop de updateActor)
  const anterior = JSON.stringify(actor.flags?.[MODULE_ID]?.distincoes || {});
  const atual = JSON.stringify(contagem);
  if (anterior !== atual && typeof actor.setFlag === "function") {
    await actor.setFlag(MODULE_ID, "distincoes", contagem);
  }

  return { contagem, efeitosAtualizados };
}

let _hooksRegistrados = false;

/**
 * Registra o wrapper de `Actor.prototype.getRollData` (expondo `@distincoes.<slug>`)
 * e os hooks automáticos de `createItem`, `updateItem` e `deleteItem`.
 */
export function registrarHooksDistincoes() {
  if (_hooksRegistrados) return;
  _hooksRegistrados = true;

  // Pré-carrega lista oficial de distinções em background
  carregarNomesDistincoes();

  // Wrapper não-invasivo em Actor.prototype.getRollData para expor `@distincoes.<slug>`
  if (typeof globalThis.Actor?.prototype?.getRollData === "function" && !globalThis.Actor.prototype.getRollData._parasitaDistWrapped) {
    const originalGetRollData = globalThis.Actor.prototype.getRollData;
    const wrapped = function (...args) {
      const data = originalGetRollData.apply(this, args);
      if (data && typeof data === "object") {
        const contagem = contarPoderesDistincaoNoAtor(this, _cacheNomesDistincoes || []);
        data.distincoes = construirRollDataDistincoes(contagem);
      }
      return data;
    };
    wrapped._parasitaDistWrapped = true;
    globalThis.Actor.prototype.getRollData = wrapped;
  }

  if (typeof globalThis.Hooks?.on === "function") {
    const aoAlterarItem = (item, _opts, userId) => {
      if (userId && globalThis.game?.user?.id && userId !== globalThis.game.user.id) return;
      const actor = item?.parent;
      if (!actor || actor.documentName !== "Actor" || item.type !== "poder") return;
      if (!actor.isOwner && !game.user?.isGM) return;
      sincronizarEfeitosDistincaoDoAtor(actor).catch((err) =>
        console.warn("[ParasitaAleatório] Falha ao sincronizar distinções:", err)
      );
    };
    Hooks.on("createItem", aoAlterarItem);
    Hooks.on("updateItem", aoAlterarItem);
    Hooks.on("deleteItem", aoAlterarItem);
  }
}
