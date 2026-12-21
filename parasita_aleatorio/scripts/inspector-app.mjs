/**
 * ParasitaAleatório — Inspetor Universal (ApplicationV2 — Foundry VTT v14)
 *
 * Acoplado em TODAS as fichas do sistema (ActiveEffect, Item, Poder, Magia, Ameaça/NPC, JournalEntry):
 * 1. Construtor de Active Effects com catálogo oficial de chaves T20 e sugestões automáticas da descrição.
 * 2. Itens Superiores (Melhorias até 4) e Encantos (até 3) com cálculo de preço/CD e aplicação de efeitos.
 * 3. Buscador de Hyperlinks `@UUID[...]{Nome}` em todos os compêndios (`tormenta20.*` + `t20-extras.*`).
 * 4. Verificador & Corretor de Caminho de Imagem (`.png/.jpg/.webp` / pré-padronização) + Validador Geral.
 */

import {
  MODULE_ID,
  normalizarNome,
  obterConfiguracaoFontes,
} from "./catalog-loader.mjs";
import { escapeHtml } from "./text-utils.mjs";
import { slugDistincao } from "./distinction-tracker.mjs";
import {
  calcularCustoSuperioresEncantos,
  carregarCatalogoEfeitos,
  decodificarCaminhoSeguro,
  formatarHyperlinkUUID,
  gerarCandidatosImagem,
  pontuarEFiltrarImagens,
  sugerirChangesDeTexto,
  validarDocumentoT20,
} from "./effect-validator.mjs";
import {
  FLAG_EFFECT_SCRIPT,
  PRESETS_ITEM_SCRIPT,
  executarScriptDoEfeito,
  executarScriptDoItem,
  lerScriptDoEfeito,
  lerScriptDoItem,
  salvarScriptNoItem,
} from "./item-script.mjs";
import {
  carregarCatalogoNomes,
  detectarRacaParaNomes,
  listarOpcoesRacasNomes,
  rolarNomePersonagem,
  rolarPerfilCompleto,
  rolarTabelaExtra,
} from "./name-generator.mjs";
import { sincronizarTokenDoAtor } from "./token-sync.mjs";
import { filtrarOpcoesPorTipo } from "./treasure-roller.mjs";
import {
  aplicarIconeParasitaNaJanela,
  vincularAutocompleteSelects,
} from "./ui-helpers.mjs";

export const TIPOS_EFEITO_T20 = [
  { id: "passivo", label: "Efeito Passivo", hint: "Aplica continuamente no Ator (transfer: true)" },
  { id: "temporario", label: "Efeito Temporário", hint: "Bônus/penalidade temporária no Ator (duração/cena)" },
  { id: "uso", label: "Efeito de Uso (onuse)", hint: "Modifica ataque, dano, crítico, CD ou custo ao usar" },
  { id: "uso_temporario", label: "Efeito de Uso Temporário", hint: "Ativado no uso e permanece pela cena/duração" },
];

export const SUGESTOES_VALORES_POR_CHAVE = {
  execucao: { modo: 5, valores: ["livre", "padrão", "movimento", "completa", "reação"] },
  alvo: { modo: 5, valores: ["1 criatura", "criaturas escolhidas", "você", "1 objeto", "1 criatura ou objeto"] },
  area: { modo: 5, valores: ["círculo de 3m de raio", "esfera de 6m de raio", "esfera de 9m de raio", "cone de 9m", "linha de 9m"] },
  duracao: { modo: 5, valores: ["instantânea", "1 rodada", "cena", "sustentada", "1 dia", "permanente"] },
  alcance: { modo: 5, valores: ["pessoal", "toque", "curto", "médio", "longo", "ilimitado"] },
  tamanho: { modo: 5, valores: ["min", "peq", "med", "gra", "eno", "col"] },
  "system.tracos.tamanho": { modo: 5, valores: ["min", "peq", "med", "gra", "eno", "col"] },
  "system.attributes.defesa.pda": { modo: 5, valores: ["0", "-2", "-5"] },
  "system.pericias.acro.pda": { modo: 5, valores: ["0"] },
  "system.pericias.atle.pda": { modo: 5, valores: ["0"] },
  "system.pericias.furt.pda": { modo: 5, valores: ["0"] },
  "system.pericias.ladi.pda": { modo: 5, valores: ["0"] },
  "system.pericias.pilo.pda": { modo: 5, valores: ["0"] },
  cd: { modo: 2, valores: ["@sab", "@int", "@car", "2"] },
  "system.attributes.cd": { modo: 2, valores: ["1", "2", "@sab", "@int", "@car"] },
  passos: { modo: 0, valores: ["1", "2", "-1"] },
  roll: { modo: 2, valores: ["+2", "+5", "+10", "1d6", "2d20kh", "2d20kl"] },
};

export const PERICIAS_T20_ESPECIFICAS = [
  { nome: "Acrobacia", sigla: "acro", atributo: "Des", pda: true },
  { nome: "Adestramento", sigla: "ades", atributo: "Car" },
  { nome: "Atletismo", sigla: "atle", atributo: "For", pda: true },
  { nome: "Atuação", sigla: "atua", atributo: "Car" },
  { nome: "Cavalgar", sigla: "cava", atributo: "Des" },
  { nome: "Conhecimento", sigla: "conh", atributo: "Int" },
  { nome: "Cura", sigla: "cura", atributo: "Sab" },
  { nome: "Diplomacia", sigla: "dipl", atributo: "Car" },
  { nome: "Enganação", sigla: "enga", atributo: "Car" },
  { nome: "Fortitude", sigla: "fort", atributo: "Con", resistencia: true },
  { nome: "Furtividade", sigla: "furt", atributo: "Des", pda: true },
  { nome: "Guerra", sigla: "guer", atributo: "Int" },
  { nome: "Iniciativa", sigla: "inic", atributo: "Des" },
  { nome: "Intimidação", sigla: "inti", atributo: "Car" },
  { nome: "Intuição", sigla: "intu", atributo: "Sab" },
  { nome: "Investigação", sigla: "inve", atributo: "Int" },
  { nome: "Jogatina", sigla: "joga", atributo: "Car" },
  { nome: "Ladinagem", sigla: "ladi", atributo: "Des", pda: true },
  { nome: "Luta", sigla: "luta", atributo: "For" },
  { nome: "Misticismo", sigla: "mist", atributo: "Int" },
  { nome: "Nobreza", sigla: "nobr", atributo: "Int" },
  { nome: "Ofício", sigla: "ofic", atributo: "Int" },
  { nome: "Percepção", sigla: "perc", atributo: "Sab" },
  { nome: "Pilotagem", sigla: "pilo", atributo: "Des" },
  { nome: "Pontaria", sigla: "pont", atributo: "Des" },
  { nome: "Reflexos", sigla: "refl", atributo: "Des", resistencia: true },
  { nome: "Religião", sigla: "reli", atributo: "Sab" },
  { nome: "Sobrevivência", sigla: "sobr", atributo: "Sab" },
  { nome: "Vontade", sigla: "vont", atributo: "Sab", resistencia: true },
];

export const GRUPOS_ITENS_ESPECIFICOS = [
  // Grupos de Perícias & Resistências T20
  { id: "resistencias", label: "Perícias: Testes de Resistência (Fort/Ref/Von)", nomesFixos: ["Fortitude", "Reflexos", "Vontade"] },
  { id: "pericias_for", label: "Perícias baseadas em Força", nomesFixos: ["Atletismo", "Luta"] },
  { id: "pericias_des", label: "Perícias baseadas em Destreza", nomesFixos: ["Acrobacia", "Cavalgar", "Furtividade", "Iniciativa", "Ladinagem", "Pilotagem", "Pontaria", "Reflexos"] },
  { id: "pericias_con", label: "Perícias baseadas em Constituição", nomesFixos: ["Fortitude"] },
  { id: "pericias_int", label: "Perícias baseadas em Inteligência", nomesFixos: ["Conhecimento", "Guerra", "Investigação", "Misticismo", "Nobreza", "Ofício"] },
  { id: "pericias_sab", label: "Perícias baseadas em Sabedoria", nomesFixos: ["Cura", "Intuição", "Percepção", "Religião", "Sobrevivência", "Vontade"] },
  { id: "pericias_car", label: "Perícias baseadas em Carisma", nomesFixos: ["Adestramento", "Atuação", "Diplomacia", "Enganação", "Intimidação", "Jogatina"] },
  { id: "pericias_car_sem_inti", label: "Perícias baseadas em Carisma (exceto Intimidação)", nomesFixos: ["Adestramento", "Atuação", "Diplomacia", "Enganação", "Jogatina"] },
  { id: "pericias_pda", label: "Perícias com Penalidade de Armadura (PDA)", nomesFixos: ["Acrobacia", "Atletismo", "Furtividade", "Ladinagem"] },
  { id: "todas_pericias", label: "Todas as Perícias (T20)", nomesFixos: PERICIAS_T20_ESPECIFICAS.map((p) => p.nome) },
  // Grupos de Magias T20
  { id: "magias_truque", label: "Magias: 1º Círculo com Truque", filtroMagia: "truque" },
  { id: "magias_1_circulo", label: "Magias: Todas de 1º Círculo", filtroMagia: "circulo1" },
  // Grupos de Armas & Equipamentos T20
  { id: "espadas", label: "Armas: Todas as Espadas", tipos: ["arma"], termos: ["espada", "montante", "florete", "cimitarra", "katana", "alfange", "sabre", "gladio"] },
  { id: "martelos", label: "Armas: Todos os Martelos & Marretas", tipos: ["arma"], termos: ["martelo", "marreta"] },
  { id: "machados", label: "Armas: Todos os Machados", tipos: ["arma"], termos: ["machado", "machadinha"] },
  { id: "lancas", label: "Armas: Todas as Lanças & Hastes", tipos: ["arma"], termos: ["lanca", "pique", "alabarda", "tridente", "azagaia", "gadanho"] },
  { id: "arcos_bestas", label: "Armas: Todos os Arcos & Bestas", tipos: ["arma"], termos: ["arco", "besta"] },
  { id: "armas_fogo", label: "Armas: Todas as Armas de Fogo", tipos: ["arma"], termos: ["pistola", "mosquete", "bacamarte", "arcabuz", "canhao"] },
  { id: "armas_anas", label: "Armas: Tradicionais Anãs", tipos: ["arma"], termos: ["machado", "machadinha", "martelo", "marreta", "picareta"] },
  { id: "adagas", label: "Armas: Todas as Adagas & Facas", tipos: ["arma"], termos: ["adaga", "faca", "punhal", "kukri", "estilete"] },
  { id: "escudos", label: "Equipamentos: Todos os Escudos", tipos: ["equipamento"], termos: ["escudo"] },
  { id: "esotericos", label: "Equipamentos: Todos os Esotéricos", tipos: ["equipamento"], termos: ["cajado", "cetro", "varinha", "orbe", "tomo", "medalhao", "luva de ferro", "bolsa de po", "costela de lich", "dedo de ente"] },
];

/**
 * Verifica se um documento de magia (ou entrada indexada) é uma magia de 1º círculo
 * que oferece o aprimoramento "Truque" (nos seus ActiveEffects/aprimoramentos ou descrição).
 */
export function ehMagiaComTruque(doc) {
  if (!doc || doc.type !== "magia") return false;
  const circulo = Number(doc.system?.circulo ?? doc.circulo ?? 0);
  if (circulo !== 1) return false;
  if (doc.temTruque === true) return true;

  const efeitos = doc.effects?.contents || (Array.isArray(doc.effects) ? doc.effects : []);
  for (const ef of efeitos) {
    const txtEf = [
      ef?.name,
      ef?.description,
      ef?.system?.abilityUse?.description,
      ef?.flags?.tormenta20?.abilityUse?.description,
    ]
      .filter(Boolean)
      .join(" ");
    if (/\btruque\b/i.test(txtEf)) return true;
  }

  const desc = String(doc.system?.description?.value || doc.description || "");
  if (/\btruque\s*[:.]/i.test(desc)) return true;
  return false;
}

/**
 * Resolve os nomes únicos de itens/perícias/magias que pertencem a um grupo (ex.: "resistencias",
 * "magias_truque", "pericias_car", "espadas", "martelos") ou que contenham um termo livre de busca.
 */
export function resolverGrupoItensEspecificos(grupoIdOuTermo, indiceItens = []) {
  const grupo = GRUPOS_ITENS_ESPECIFICOS.find((g) => g.id === grupoIdOuTermo);
  if (grupo?.nomesFixos?.length) {
    return [...grupo.nomesFixos];
  }

  const termoNorm = normalizarNome(grupoIdOuTermo);
  const ehFiltroTruque =
    grupo?.filtroMagia === "truque" ||
    (!grupo && (termoNorm === "truque" || termoNorm === "truques" || termoNorm === "magias com truque"));
  const ehFiltroCirculo1 = grupo?.filtroMagia === "circulo1";

  const lista = [
    ...PERICIAS_T20_ESPECIFICAS.map((p) => ({ name: p.nome, type: "pericia" })),
    ...(Array.isArray(indiceItens) ? indiceItens : []),
  ];
  const nomes = [];
  const vistos = new Set();

  for (const entry of lista) {
    const nome = String(entry.name || entry.nome || "").trim();
    if (!nome) continue;
    const norm = normalizarNome(nome);
    if (!norm || vistos.has(norm)) continue;

    if (ehFiltroTruque) {
      if (ehMagiaComTruque(entry)) {
        vistos.add(norm);
        nomes.push(nome);
      }
      continue;
    }

    if (ehFiltroCirculo1) {
      if (entry.type === "magia" && Number(entry.system?.circulo ?? entry.circulo ?? 0) === 1) {
        vistos.add(norm);
        nomes.push(nome);
      }
      continue;
    }

    if (grupo) {
      if (grupo.tipos?.length && entry.type && !grupo.tipos.includes(entry.type)) continue;
      if (grupo.termos.some((t) => norm.includes(t))) {
        vistos.add(norm);
        nomes.push(nome);
      }
    } else if (termoNorm && norm.includes(termoNorm)) {
      vistos.add(norm);
      nomes.push(nome);
    }
  }
  return nomes.sort((a, b) => a.localeCompare(b, "pt-BR"));
}

export const ABILITY_USE_TYPES_T20 = [
  { id: "self", label: "Próprio Item" },
  { id: "ability", label: "Atributo" },
  { id: "attack", label: "Ataque" },
  { id: "consumable", label: "Consumível" },
  { id: "equipment", label: "Equipamento" },
  { id: "power", label: "Poder" },
  { id: "skill", label: "Perícia" },
  { id: "spell", label: "Magia" },
];

export const PERICIAS_PDA = [
  { key: "system.attributes.defesa.pda", label: "Todas (PDA Geral)", mode: 5, value: "0" },
  { key: "system.attributes.movement.walk", label: "Deslocamento (+3m armadura pesada)", mode: 2, value: "3" },
  { key: "system.pericias.acro.pda", label: "Acrobacia", mode: 5, value: "0" },
  { key: "system.pericias.atle.pda", label: "Atletismo", mode: 5, value: "0" },
  { key: "system.pericias.furt.pda", label: "Furtividade", mode: 5, value: "0" },
  { key: "system.pericias.ladi.pda", label: "Ladinagem", mode: 5, value: "0" },
  { key: "system.pericias.enge.pda", label: "Ofício (Engenhoqueiro)", mode: 5, value: "0" },
  { key: "system.pericias.pilo.pda", label: "Pilotagem", mode: 5, value: "0" },
];

export function obterSugestoesValoresChave(chave) {
  return SUGESTOES_VALORES_POR_CHAVE[String(chave || "")] || null;
}

export function filtrarChavesPorTipoEfeito(chaves, tipoEfeito = "passivo") {
  const lista = Array.isArray(chaves) ? chaves : [];
  if (tipoEfeito === "uso") {
    return lista.filter((c) => {
      const g = normalizarNome(c.grupo || "");
      const k = String(c.key || "");
      return g.includes("item") || g.includes("melhoria") || !k.startsWith("system.") || k.includes("modificadores.ataque") || k.includes("modificadores.dano") || k === "system.attributes.cd";
    });
  }
  if (tipoEfeito === "passivo" || tipoEfeito === "temporario") {
    return lista.filter((c) => {
      const g = normalizarNome(c.grupo || "");
      const k = String(c.key || "");
      return !g.includes("item") && !g.includes("melhoria") && k.startsWith("system.");
    });
  }
  // uso_temporario: combina chaves de uso + bônus temporários de ator
  return lista;
}

const BaseAppV2 =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.api?.ApplicationV2
    ? foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2)
    : class {};

const MODOS_CHANGE = [
  { value: 2, label: "Add (+)" },
  { value: 5, label: "Override (=)" },
  { value: 4, label: "Upgrade (Máx)" },
  { value: 3, label: "Downgrade (Mín)" },
  { value: 1, label: "Multiply (×)" },
  { value: 0, label: "Custom" },
];

let _cacheTodosCompendios = null;
let _cacheMagiasCompletas = null;

async function _carregarMagiasCompletasParaGrupo(forcar = false) {
  if (_cacheMagiasCompletas && !forcar) return _cacheMagiasCompletas;
  const magias = [];
  const cfgFontes = obterConfiguracaoFontes();
  const listaEspSet = new Set(cfgFontes.listaEspecificos || []);

  const packsItem = [...(globalThis.game?.packs || [])].filter((pack) => {
    if ((pack.documentName || "Item") !== "Item") return false;
    const id = pack.collection;
    if (cfgFontes.modo === "todos") return true;
    if (cfgFontes.modo === "especificos" && listaEspSet.size > 0) {
      return listaEspSet.has(id) || id.startsWith("tormenta20.") || id.startsWith(`${MODULE_ID}.`);
    }
    return id.startsWith("tormenta20.") || id.startsWith(`${MODULE_ID}.`);
  });

  for (const pack of packsItem) {
    try {
      const idx = await pack.getIndex({ fields: ["type"] });
      if (!idx.some((e) => e.type === "magia")) continue;
      const docs = typeof pack.getDocuments === "function" ? await pack.getDocuments({ type: "magia" }) : [];
      for (const d of docs) {
        if (d?.type === "magia") magias.push(d);
      }
    } catch {
      // Ignora pack indisponível
    }
  }

  for (const it of globalThis.game?.items || []) {
    if (it?.type === "magia") magias.push(it);
  }

  _cacheMagiasCompletas = magias;
  return _cacheMagiasCompletas;
}

function _extrairTextoPlano(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Insere `@UUID[uuid]{label}` na posição do cursor ou substituindo a seleção atual no texto.
 * Quando há texto selecionado (`fim > inicio`), usa o próprio texto selecionado como label do link
 * para preservar a naturalidade da frase; caso contrário, usa `nomeFallback`.
 */
export function inserirHyperlinkNoTexto(texto, inicio, fim, uuid, nomeFallback = "") {
  const src = String(texto ?? "");
  const len = src.length;
  const start = Number.isFinite(Number(inicio)) ? Math.max(0, Math.min(len, Number(inicio))) : len;
  const end = Number.isFinite(Number(fim)) ? Math.max(start, Math.min(len, Number(fim))) : start;
  const selecionado = src.slice(start, end);
  const label = selecionado.trim() ? selecionado.trim() : String(nomeFallback || "").trim();
  const link = formatarHyperlinkUUID(uuid, label);

  // Preserva espaços nas extremidades da seleção (se o usuário selecionou com espaço extra)
  const prefixoEspaco = selecionado.match(/^\s+/)?.[0] || "";
  const sufixoEspaco = selecionado.match(/\s+$/)?.[0] || "";
  const insercao = `${prefixoEspaco}${link}${sufixoEspaco}`;
  const textoNovo = `${src.slice(0, start)}${insercao}${src.slice(end)}`;
  return {
    textoNovo,
    link,
    novoCursor: start + insercao.length,
  };
}

/**
 * Filtra e ordena o índice global de hyperlinks (Itens, Poderes, Magias, Ameaças, Journals e Páginas).
 * Não despeja toda a base quando não há termo de busca nem filtro ativo.
 */
export function filtrarIndiceHyperlinks(indice, { termo = "", filtroTipo = "", limite = 60 } = {}) {
  const termoNorm = normalizarNome(termo);
  const tipo = String(filtroTipo || "").trim();
  if (!termoNorm && !tipo) return [];

  const tokens = termoNorm ? termoNorm.split(/\s+/).filter(Boolean) : [];
  const resultados = [];

  for (const item of Array.isArray(indice) ? indice : []) {
    if (tipo) {
      const bateTipo =
        tipo === "JournalEntry"
          ? item.docType === "JournalEntry" || item.type === "JournalEntryPage"
          : tipo === "magias_truque"
            ? ehMagiaComTruque(item)
            : item.type === tipo || item.docType === tipo;
      if (!bateTipo) continue;
    }

    if (!tokens.length) {
      resultados.push({ ...item, score: 1, trecho: "" });
      continue;
    }

    const nomeNorm = item.norm || normalizarNome(item.name || "");
    const journalNorm = item.journalNorm || "";
    const conteudoNorm = item.conteudoNorm || "";
    const ehTruqueMatch =
      (termoNorm === "truque" || termoNorm === "truques" || termoNorm === "magias com truque") &&
      ehMagiaComTruque(item);
    const tudo = `${nomeNorm} ${journalNorm} ${conteudoNorm}`;
    if (!ehTruqueMatch && !tokens.every((t) => tudo.includes(t))) continue;

    let score = 0;
    if (nomeNorm === termoNorm) score += 100;
    else if (nomeNorm.startsWith(termoNorm)) score += 70;
    else if (ehTruqueMatch) score += 65;
    else if (nomeNorm.includes(termoNorm)) score += 50;
    else if (tokens.every((t) => nomeNorm.includes(t))) score += 40;
    else if (journalNorm && tokens.every((t) => journalNorm.includes(t))) score += 25;
    else score += 15; // Encontrado dentro do conteúdo da página do Journal

    let trecho = "";
    if (score < 40 && item.conteudoTexto) {
      const idx = normalizarNome(item.conteudoTexto).indexOf(tokens[0]);
      if (idx >= 0) {
        const ini = Math.max(0, idx - 35);
        const fim = Math.min(item.conteudoTexto.length, idx + 85);
        trecho = `${ini > 0 ? "…" : ""}${item.conteudoTexto.slice(ini, fim).trim()}${fim < item.conteudoTexto.length ? "…" : ""}`;
      }
    }

    resultados.push({ ...item, score, trecho });
  }

  resultados.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "pt-BR"));
  return resultados.slice(0, limite);
}

async function _carregarIndiceGlobalCompendios(forcar = false) {
  if (_cacheTodosCompendios && !forcar) return _cacheTodosCompendios;
  const lista = [];
  const vistos = new Set();

  const registrar = (entry) => {
    if (!entry?.uuid || vistos.has(entry.uuid)) return;
    vistos.add(entry.uuid);
    lista.push(entry);
  };

  // 1. Compêndios permitidos (respeitando configuração do usuário: Padrão / Todos / Específicos)
  const cfgFontes = obterConfiguracaoFontes();
  const listaEspSet = new Set(cfgFontes.listaEspecificos || []);
  const packsPermitidos = [...(globalThis.game?.packs || [])].filter((pack) => {
    const docName = pack.documentName || "Item";
    if (!["Item", "Actor", "JournalEntry"].includes(docName)) return false;
    const id = pack.collection;
    if (cfgFontes.modo === "todos") return true;
    if (cfgFontes.modo === "especificos" && listaEspSet.size > 0) {
      return listaEspSet.has(id) || id.startsWith("tormenta20.") || id.startsWith(`${MODULE_ID}.`);
    }
    return id.startsWith("tormenta20.") || id.startsWith(`${MODULE_ID}.`);
  });

  for (const pack of packsPermitidos) {
    const id = pack.collection;
    const origem = id.startsWith(MODULE_ID) ? "t20-extras" : id.startsWith("tormenta20.") ? "Base" : "Módulo";
    const docType = pack.documentName || "Item";
    const packLabel = pack.metadata?.label || id;

    try {
      if (docType === "JournalEntry") {
        // Carrega os documentos do compêndio de Diários para indexar todas as páginas + conteúdo textual
        const docs = typeof pack.getDocuments === "function" ? await pack.getDocuments() : [];
        for (const j of docs) {
          const jNome = String(j.name || "");
          const jNorm = normalizarNome(jNome);
          registrar({
            uuid: j.uuid,
            name: jNome,
            norm: jNorm,
            type: "JournalEntry",
            docType: "JournalEntry",
            packLabel,
            origem,
          });
          const paginas = j.pages?.contents || (Array.isArray(j.pages) ? j.pages : []);
          for (const p of paginas) {
            const pId = p.id || p._id;
            const pNome = String(p.name || "").trim();
            if (!pId || !pNome) continue;
            const pTexto = _extrairTextoPlano(p.text?.content || "");
            registrar({
              uuid: p.uuid || `${j.uuid}.JournalEntryPage.${pId}`,
              name: `${pNome} (${jNome})`,
              nomePuro: pNome,
              norm: normalizarNome(pNome),
              journalNome: jNome,
              journalNorm: jNorm,
              conteudoTexto: pTexto,
              conteudoNorm: normalizarNome(pTexto),
              type: "JournalEntryPage",
              docType: "JournalEntry",
              packLabel,
              origem,
            });
          }
        }
      } else {
        const idx = await pack.getIndex({ fields: ["type", "img", "system.circulo"] });
        const temMagias = docType === "Item" && idx.some((e) => e.type === "magia");
        const mapaTruquePorId = new Map();
        if (temMagias && typeof pack.getDocuments === "function") {
          try {
            const docsMagia = await pack.getDocuments({ type: "magia" });
            for (const dm of docsMagia) {
              if (ehMagiaComTruque(dm)) mapaTruquePorId.set(dm.id, true);
            }
          } catch {
            // Fallback silencioso
          }
        }
        for (const e of idx) {
          registrar({
            uuid: e.uuid,
            name: String(e.name || ""),
            norm: normalizarNome(e.name || ""),
            type: e.type || docType,
            docType,
            circulo: e.system?.circulo ?? null,
            temTruque: mapaTruquePorId.get(e._id) === true,
            packLabel,
            origem,
          });
        }
      }
    } catch {
      // Ignora packs indisponíveis
    }
  }

  // 2. Documentos do Mundo (Journals + Páginas com conteúdo completo sempre, Itens/Atores se habilitado)
  for (const j of globalThis.game?.journal || []) {
    const jNome = String(j.name || "");
    const jNorm = normalizarNome(jNome);
    registrar({
      uuid: j.uuid,
      name: jNome,
      norm: jNorm,
      type: "JournalEntry",
      docType: "JournalEntry",
      packLabel: "Diários do Mundo",
      origem: "Mundo",
    });
    for (const p of j.pages?.contents || j.pages || []) {
      const pNome = String(p.name || "").trim();
      if (!pNome) continue;
      const pTexto = _extrairTextoPlano(p.text?.content || "");
      registrar({
        uuid: p.uuid || `${j.uuid}.JournalEntryPage.${p.id}`,
        name: `${pNome} (${jNome})`,
        nomePuro: pNome,
        norm: normalizarNome(pNome),
        journalNome: jNome,
        journalNorm: jNorm,
        conteudoTexto: pTexto,
        conteudoNorm: normalizarNome(pTexto),
        type: "JournalEntryPage",
        docType: "JournalEntry",
        packLabel: "Diários do Mundo",
        origem: "Mundo",
      });
    }
  }

  if (cfgFontes.incluirItensMundo) {
    for (const it of globalThis.game?.items || []) {
      registrar({
        uuid: it.uuid,
        name: String(it.name || ""),
        norm: normalizarNome(it.name || ""),
        type: it.type || "Item",
        docType: "Item",
        circulo: it.system?.circulo ?? null,
        temTruque: it.type === "magia" ? ehMagiaComTruque(it) : false,
        packLabel: "Itens do Mundo",
        origem: "Mundo",
      });
    }

    for (const ac of globalThis.game?.actors || []) {
      registrar({
        uuid: ac.uuid,
        name: String(ac.name || ""),
        norm: normalizarNome(ac.name || ""),
        type: ac.type || "Actor",
        docType: "Actor",
        packLabel: "Atores do Mundo",
        origem: "Mundo",
      });
    }
  }

  lista.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  _cacheTodosCompendios = lista;
  return _cacheTodosCompendios;
}

async function _verificarUrlImagemExiste(url) {
  if (!url) return false;
  try {
    const resp = await fetch(url, { method: "HEAD" });
    return resp.ok;
  } catch {
    return false;
  }
}

let _cacheArquivosImagemModulo = null;

async function _listarTodasImagensModulo(forcar = false) {
  if (_cacheArquivosImagemModulo && !forcar) return _cacheArquivosImagemModulo;
  const fp = globalThis.foundry?.applications?.apps?.FilePicker?.implementation || globalThis.FilePicker;
  if (!fp?.browse) return [];

  const arquivos = [];
  const visitadas = new Set();
  const fila = [{ dir: `modules/${MODULE_ID}/img`, depth: 0 }];

  while (fila.length) {
    const { dir, depth } = fila.shift();
    if (!dir || visitadas.has(dir) || depth > 3) continue;
    visitadas.add(dir);
    try {
      const res = await fp.browse("data", dir);
      for (const arq of res.files || []) {
        if (/\.(webp|png|jpe?g|svg)$/i.test(arq)) {
          arquivos.push(arq);
        }
      }
      for (const sub of res.dirs || []) {
        if (!visitadas.has(sub)) {
          fila.push({ dir: sub, depth: depth + 1 });
        }
      }
    } catch {
      // Pasta opcional inexistente
    }
  }

  _cacheArquivosImagemModulo = arquivos;
  return arquivos;
}

async function _buscarImagensNaPastaModulo(termoBusca, caminhoAtual = "", { testarDiretos = true } = {}) {
  const encontrados = [];
  const vistos = new Set();

  // 1. Testa candidatos diretos (extensões trocadas + slug padrão)
  if (testarDiretos && caminhoAtual) {
    const candidatos = gerarCandidatosImagem(caminhoAtual, termoBusca);
    for (const cand of candidatos) {
      if (await _verificarUrlImagemExiste(cand)) {
        if (!vistos.has(cand)) {
          vistos.add(cand);
          encontrados.push({
            caminho: cand,
            caminhoLegivel: decodificarCaminhoSeguro(cand),
            motivo: "Caminho / Extensão correspondente",
          });
        }
      }
    }
  }

  // 2. Busca recursiva em modules/t20-extras/img (com decodeURIComponent + pontuação de similaridade)
  const todosArquivos = await _listarTodasImagensModulo();
  const parecidos = pontuarEFiltrarImagens(todosArquivos, termoBusca, { limite: 40 });
  for (const hit of parecidos) {
    if (!vistos.has(hit.caminho)) {
      vistos.add(hit.caminho);
      encontrados.push(hit);
    }
  }

  return encontrados;
}

export class ParasitaInspectorApp extends BaseAppV2 {
  static DEFAULT_OPTIONS = {
    id: "parasita-aleatorio-inspector",
    classes: ["parasita-aleatorio", "parasita-inspector"],
    tag: "form",
    window: {
      title: "ParasitaAleatório — Efeitos, Superiores, Texto & Validação",
      icon: "fa-solid fa-wand-magic-sparkles",
      resizable: true,
    },
    position: {
      width: 780,
      height: 700,
    },
    actions: {
      trocarAba: ParasitaInspectorApp._onTrocarAba,
      adicionarChangeManual: ParasitaInspectorApp._onAdicionarChangeManual,
      aplicarSugestaoValor: ParasitaInspectorApp._onAplicarSugestaoValor,
      aplicarIgnorarPda: ParasitaInspectorApp._onAplicarIgnorarPda,
      inserirFormulaDistincao: ParasitaInspectorApp._onInserirFormulaDistincao,
      adicionarItemEspecifico: ParasitaInspectorApp._onAdicionarItemEspecifico,
      adicionarGrupoEspecifico: ParasitaInspectorApp._onAdicionarGrupoEspecifico,
      limparItensEspecificos: ParasitaInspectorApp._onLimparItensEspecificos,
      adicionarSugestao: ParasitaInspectorApp._onAdicionarSugestao,
      aplicarTodasSugestoes: ParasitaInspectorApp._onAplicarTodasSugestoes,
      removerChange: ParasitaInspectorApp._onRemoverChange,
      editarEfeitoExistente: ParasitaInspectorApp._onEditarEfeitoExistente,
      cancelarEdicaoEfeito: ParasitaInspectorApp._onCancelarEdicaoEfeito,
      duplicarEfeitoExistente: ParasitaInspectorApp._onDuplicarEfeitoExistente,
      excluirEfeitoExistente: ParasitaInspectorApp._onExcluirEfeitoExistente,
      aplicarScriptNoEfeito: ParasitaInspectorApp._onAplicarScriptNoEfeito,
      testarScriptDoEfeito: ParasitaInspectorApp._onTestarScriptDoEfeito,
      limparScriptDoEfeito: ParasitaInspectorApp._onLimparScriptDoEfeito,
      salvarEfeito: ParasitaInspectorApp._onSalvarEfeito,
      aplicarSuperioresEncantos: ParasitaInspectorApp._onAplicarSuperioresEncantos,
      copiarLink: ParasitaInspectorApp._onCopiarLink,
      inserirLink: ParasitaInspectorApp._onInserirLink,
      abrirDocumentoLink: ParasitaInspectorApp._onAbrirDocumentoLink,
      buscarSelecaoLink: ParasitaInspectorApp._onBuscarSelecaoLink,
      salvarTextoHyperlinks: ParasitaInspectorApp._onSalvarTextoHyperlinks,
      recarregarTextoHyperlinks: ParasitaInspectorApp._onRecarregarTextoHyperlinks,
      verificarImagem: ParasitaInspectorApp._onVerificarImagem,
      pesquisarImagens: ParasitaInspectorApp._onPesquisarImagens,
      aplicarImagem: ParasitaInspectorApp._onAplicarImagem,
      sincronizarTokenAgora: ParasitaInspectorApp._onSincronizarTokenAgora,
      aplicarPresetScript: ParasitaInspectorApp._onAplicarPresetScript,
      testarScriptItem: ParasitaInspectorApp._onTestarScriptItem,
      salvarScriptItem: ParasitaInspectorApp._onSalvarScriptItem,
      rolarNomeActor: ParasitaInspectorApp._onRolarNomeActor,
      aplicarNomeActor: ParasitaInspectorApp._onAplicarNomeActor,
      rolarTabelaExtraActor: ParasitaInspectorApp._onRolarTabelaExtraActor,
      rolarPerfilCompletoActor: ParasitaInspectorApp._onRolarPerfilCompletoActor,
      inserirTracosBiografiaActor: ParasitaInspectorApp._onInserirTracosBiografiaActor,
    },
  };

  static PARTS = {
    body: {
      template: "modules/t20-extras/parasita_aleatorio/templates/inspector.hbs",
      scrollable: [".parasita-scroll"],
    },
  };

  constructor(doc, options = {}) {
    super(options);
    this.doc = doc;
    const ehEffect = doc.documentName === "ActiveEffect";
    const ehJournal = doc.documentName === "JournalEntry";
    const ehGM = Boolean(game.user?.isGM);
    const abaPadrao = !ehGM ? "superiores" : options.abaInicial || (ehJournal ? "links" : "efeitos");

    this.estado = {
      abaAtiva: abaPadrao,
      // Aba 1: Efeitos
      efeitoEditandoId: null,
      efeitoScriptPreset: ehEffect ? lerScriptDoEfeito(doc).presetId : "",
      efeitoScriptCodigo: ehEffect ? lerScriptDoEfeito(doc).codigo : "",
      efeitoNome: ehEffect ? doc.name : `Efeito: ${doc.name}`,
      efeitoDescricao: ehEffect
        ? String(doc.description || doc.system?.abilityUse?.description || "").replace(/<[^>]+>/g, "").trim()
        : "",
      efeitoCustoPM: ehEffect && doc.system?.abilityUse?.custo != null ? String(doc.system.abilityUse.custo) : "",
      efeitoAumenta: ehEffect ? Boolean(doc.system?.abilityUse?.aumenta) : false,
      efeitoAutomatic: ehEffect
        ? Boolean(doc.system?.abilityUse?.automatic ?? ((doc.system?.onuse ?? doc.flags?.tormenta20?.onuse) ? !doc.disabled : false))
        : false,
      efeitoAbilityTypes: ehEffect
        ? Array.from(doc.system?.abilityUse?.types || ["self"])
        : ["self"],
      efeitoItensEspecificos: ehEffect
        ? Array.from(doc.system?.abilityUse?.names || []).join(", ")
        : "",
      buscaItemEspecifico: "",
      grupoItemEspecificoSel: "espadas",
      // Aba 5: Item Script T20 (GM, apenas Item)
      itemScriptCodigo: doc.documentName === "Item" ? lerScriptDoItem(doc) : "",
      itemScriptPreset: PRESETS_ITEM_SCRIPT[0]?.id || "",
      // Aba 6: Nomes & Tabelas (Actor / NPC / Ameaça)
      nomeAtorEdit: doc.name || "",
      tabelaNomeRaca: detectarRacaParaNomes(
        doc.system?.detalhes?.raca || doc.items?.find?.((i) => i.type === "raca")?.name || doc.name || ""
      ),
      fonteNome: "mesclado",
      generoNome: "qualquer",
      ultimoNomeRoladoInfo: "",
      tracosRolados: {
        aparencia: "",
        trejeito: "",
        objetivo: "",
        montaria: "",
        guilda: "",
      },
      tipoEfeito: ehEffect
        ? ((doc.system?.onuse ?? doc.flags?.tormenta20?.onuse)
            ? (doc.flags?.tormenta20?.durationScene ? "uso_temporario" : "uso")
            : (doc.transfer ? "passivo" : "temporario"))
        : (["consumivel", "magia"].includes(doc.type) ? "temporario" : "passivo"),
      efeitoTransfer: ehEffect ? Boolean(doc.transfer) : !["consumivel", "magia"].includes(doc.type),
      efeitoDisabled: ehEffect ? Boolean(doc.disabled) : false,
      efeitoDuracaoRodadas: ehEffect ? Number(doc.duration?.rounds || 1) : 1,
      pdaAlvosSel: [],
      novaChave: "system.attributes.defesa.bonus",
      novoModo: 2,
      novoValor: "1",
      distincaoNome: ehEffect ? String(doc.flags?.[MODULE_ID]?.distincaoEscala?.distincao || "") : String(doc.system?.subtipo || ""),
      distincaoBase: ehEffect ? String(doc.flags?.[MODULE_ID]?.distincaoEscala?.base ?? "0") : "0",
      distincaoMult: ehEffect ? String(doc.flags?.[MODULE_ID]?.distincaoEscala?.multiplicador ?? "1") : "1",
      distincaoDiv: ehEffect ? String(doc.flags?.[MODULE_ID]?.distincaoEscala?.divisor ?? "1") : "1",
      distincaoFormato: ehEffect ? String(doc.flags?.[MODULE_ID]?.distincaoEscala?.formato || "numero") : "numero",
      distincaoDado: ehEffect ? String(doc.flags?.[MODULE_ID]?.distincaoEscala?.dado || "d6") : "d6",
      distincaoAutoEscala: ehEffect ? Boolean(doc.flags?.[MODULE_ID]?.distincaoEscala?.distincao) : false,
      changesFila: ehEffect
        ? foundry.utils.deepClone(doc.system?.changes || doc.changes || [])
        : [],
      // Aba 2: Superiores & Encantos (+ Maldições — Itens Amaldiçoados)
      melhoriasSel: [],
      encantosSel: [],
      maldicoesSel: [],
      // Aba 3: Links
      filtroTipoLink: "",
      termoBuscaLink: "",
      paginaJournalId: ehJournal ? (doc.pages?.contents?.[0]?.id || "") : "",
      textoHyperlink: "",
      textoHyperlinkAlterado: false,
      cursorInicio: null,
      cursorFim: null,
      // Aba 4: Imagem
      statusImagem: "nao_verificada",
      candidatosImagem: [],
      termoBuscaImg: doc.name || "",
      caminhoManualImg: doc.img || "",
      atualizarTokenTambem: doc.documentName === "Actor",
    };
    this.estado.textoHyperlink = this._obterTextoEditavelAtual();
    this._ultimoIndiceLinks = [];
  }

  _obterTextoEditavelAtual() {
    if (this.doc.documentName === "Item") {
      return String(this.doc.system?.description?.value || "");
    }
    if (this.doc.documentName === "ActiveEffect") {
      return String(this.doc.description || "");
    }
    if (this.doc.documentName === "Actor") {
      return String(this.doc.system?.detalhes?.biography?.value || "");
    }
    if (this.doc.documentName === "JournalEntry") {
      const pags = this.doc.pages?.contents || [];
      const pag = pags.find((p) => p.id === this.estado.paginaJournalId) || pags[0];
      return String(pag?.text?.content || "");
    }
    return "";
  }

  _obterDescricaoAlvo() {
    if (this.doc.documentName === "ActiveEffect") {
      return this.doc.parent?.system?.description?.value || this.doc.description || "";
    }
    if (this.doc.documentName === "Actor") {
      return this.doc.system?.detalhes?.biography?.value || "";
    }
    return this.doc.system?.description?.value || "";
  }

  async _prepareContext(_options) {
    const precisaIndiceComp =
      this.estado.abaAtiva === "links" ||
      (this.estado.abaAtiva === "efeitos" && ["uso", "uso_temporario"].includes(this.estado.tipoEfeito));
    const [catalogo, indiceLinks, catalogoNomes] = await Promise.all([
      carregarCatalogoEfeitos(),
      precisaIndiceComp ? _carregarIndiceGlobalCompendios() : Promise.resolve([]),
      this.doc.documentName === "Actor" ? carregarCatalogoNomes().catch(() => null) : Promise.resolve(null),
    ]);
    this._catalogoNomes = catalogoNomes;

    const chavesTodas = catalogo.chaves || [];
    const chaves = filtrarChavesPorTipoEfeito(chavesTodas, this.estado.tipoEfeito);
    const chavesValidasSet = new Set(chavesTodas.map((c) => c.key));
    if (chaves.length && !chaves.some((c) => c.key === this.estado.novaChave)) {
      this.estado.novaChave = chaves[0].key;
    }

    const flagsAuto =
      this.doc.documentName === "ActiveEffect"
        ? this.doc.parent?.flags?.["t20-automatized"]
        : this.doc.flags?.["t20-automatized"];
    const sugestoes = sugerirChangesDeTexto(this._obterDescricaoAlvo(), flagsAuto);

    const problemas = validarDocumentoT20(this.doc, chavesValidasSet);
    const qtdErros = problemas.filter((p) => p.nivel === "erro").length;
    const qtdAvisos = problemas.filter((p) => p.nivel === "aviso").length;

    let maldicoesCat = { armas: [], vestiveis: [] };
    try {
      const respM = await fetch(`modules/${MODULE_ID}/parasita_aleatorio/data/maldicoes_t20.json`);
      if (respM.ok) maldicoesCat = await respM.json();
    } catch {
      // Fallback silencioso
    }
    const listaMaldicoesBase =
      this.doc.type === "arma"
        ? maldicoesCat.armas || []
        : this.doc.type === "equipamento"
          ? maldicoesCat.vestiveis || []
          : [...(maldicoesCat.armas || []), ...(maldicoesCat.vestiveis || [])];
    const maldicoesLista = listaMaldicoesBase.map((m) => {
      const checked = this.estado.maldicoesSel.includes(m.id);
      return { ...m, checked, disabled: !checked && this.estado.maldicoesSel.length >= 3 };
    });

    const custosSup = calcularCustoSuperioresEncantos(
      this.estado.melhoriasSel.length,
      this.estado.encantosSel.length,
      catalogo
    );

    this._ultimoIndiceLinks = indiceLinks;
    const linksFiltrados = filtrarIndiceHyperlinks(indiceLinks, {
      termo: this.estado.termoBuscaLink,
      filtroTipo: this.estado.filtroTipoLink,
      limite: 60,
    });
    const paginasJournal =
      this.doc.documentName === "JournalEntry"
        ? (this.doc.pages?.contents || []).map((p) => ({
            id: p.id,
            name: p.name,
            selected: p.id === this.estado.paginaJournalId,
          }))
        : [];

    return {
      doc: this.doc,
      docName: this.doc.documentName,
      ehGM: Boolean(game.user?.isGM),
      ehCompendio: Boolean(this.doc.pack),
      ehActiveEffect: this.doc.documentName === "ActiveEffect",
      podeGerenciarEfeitos: ["Item", "Actor"].includes(this.doc.documentName),
      editandoEfeitoExistente: Boolean(this.estado.efeitoEditandoId),
      efeitosExistentes: ["Item", "Actor"].includes(this.doc.documentName)
        ? Array.from(this.doc.effects?.values ? this.doc.effects.values() : this.doc.effects || []).map((ef) => {
            const onuse = Boolean(ef.system?.onuse ?? ef.flags?.tormenta20?.onuse);
            const temp = Boolean(
              ef.system?.abilityUse?.durationScene === true ||
                ef.flags?.tormenta20?.durationScene === true ||
                Number(ef.duration?.rounds || 0) > 0 ||
                Number(ef.duration?.seconds || 0) > 0 ||
                Number(ef.duration?.turns || 0) > 0
            );
            const tipoLabel = onuse
              ? (temp ? "Uso Temporário" : "Efeito de Uso")
              : (ef.transfer ? "Passivo" : "Temporário");
            const custo = ef.system?.abilityUse?.custo;
            const custoLabel = custo !== null && custo !== undefined && custo !== "" ? `${custo} PM` : "";
            const qtdChanges = (ef.system?.changes || ef.changes || []).length;
            return {
              id: ef.id,
              name: ef.name || "(Sem nome)",
              tipoLabel,
              custoLabel,
              qtdChanges,
              disabled: Boolean(ef.disabled),
              editando: ef.id === this.estado.efeitoEditandoId,
            };
          })
        : [],
      ehItem: this.doc.documentName === "Item",
      ehItemEquipavel: this.doc.documentName === "Item" && ["arma", "equipamento"].includes(this.doc.type),
      ehActor: this.doc.documentName === "Actor",
      opcoesRacasNomes: listarOpcoesRacasNomes(catalogoNomes).map((o) => ({
        ...o,
        selected: o.id === this.estado.tabelaNomeRaca,
      })),
      presetsItemScript: PRESETS_ITEM_SCRIPT.map((p) => ({
        ...p,
        selected: p.id === this.estado.itemScriptPreset,
      })),
      opcoesScriptEfeito: [
        ...PRESETS_ITEM_SCRIPT.map((p) => ({
          id: `preset:${p.id}`,
          label: `Preset: ${p.label}`,
          selected: `preset:${p.id}` === this.estado.efeitoScriptPreset,
        })),
        ...Array.from(globalThis.game?.macros?.values ? globalThis.game.macros.values() : globalThis.game?.macros || [])
          .filter((m) => m.type === "script")
          .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pt-BR"))
          .map((m) => ({
            id: `macro:${m.uuid}`,
            label: `Macro do Mundo: ${m.name}`,
            selected: `macro:${m.uuid}` === this.estado.efeitoScriptPreset,
          })),
      ],
      estado: this.estado,
      chaves,
      sugestoesValorAtual: obterSugestoesValoresChave(this.estado.novaChave)?.valores || [],
      periciasPdaLista: PERICIAS_PDA.map((p) => ({
        ...p,
        checked: this.estado.pdaAlvosSel.includes(p.key),
      })),
      tiposEfeito: TIPOS_EFEITO_T20.map((t) => ({ ...t, checked: t.id === this.estado.tipoEfeito })),
      ehEfeitoUso: ["uso", "uso_temporario"].includes(this.estado.tipoEfeito),
      ehEfeitoTemporario: ["temporario", "uso_temporario"].includes(this.estado.tipoEfeito),
      abilityUseTypesLista: ABILITY_USE_TYPES_T20.map((t) => ({
        ...t,
        checked: (this.estado.efeitoAbilityTypes || []).includes(t.id),
      })),
      gruposItensEspecificos: GRUPOS_ITENS_ESPECIFICOS.map((g) => ({
        ...g,
        selected: g.id === this.estado.grupoItemEspecificoSel,
      })),
      itensEspecificosOpcoes: (() => {
        const vistos = new Set();
        const opcoes = [];
        for (const p of PERICIAS_T20_ESPECIFICAS) {
          const k = normalizarNome(p.nome);
          if (vistos.has(k)) continue;
          vistos.add(k);
          opcoes.push({ name: p.nome, type: `Perícia · ${p.atributo}` });
        }
        for (const l of indiceLinks) {
          if (!["arma", "equipamento", "consumivel", "poder", "magia"].includes(l.type)) continue;
          const k = l.norm || normalizarNome(l.name);
          if (!k || vistos.has(k)) continue;
          vistos.add(k);
          opcoes.push({ name: l.name, type: l.type });
        }
        return opcoes;
      })(),
      modosChange: MODOS_CHANGE,
      sugestoes,
      changesFila: this.estado.changesFila.map((c, idx) => {
        const typeToLabel = {
          add: "Add (+)",
          override: "Override (=)",
          upgrade: "Upgrade (Máx)",
          downgrade: "Downgrade (Mín)",
          multiply: "Multiply (×)",
          custom: "Custom",
        };
        const modoLabel =
          (c.type && typeToLabel[String(c.type).toLowerCase()]) ||
          MODOS_CHANGE.find((m) => m.value === Number(c.mode))?.label ||
          c.type ||
          c.mode ||
          "Add (+)";
        return { ...c, idx, modoLabel };
      }),
      melhoriasLista: filtrarOpcoesPorTipo(
        catalogo.regras_superiores?.melhorias || [],
        this.doc.type === "arma"
          ? "arma"
          : normalizarNome(this.doc.system?.tipo || "").includes("esoteric")
            ? "esoterico"
            : this.doc.type === "equipamento"
              ? "armadura"
              : "todos"
      ).map((m) => {
        const checked = this.estado.melhoriasSel.includes(m.id);
        return { ...m, checked, disabled: !checked && this.estado.melhoriasSel.length >= 4 };
      }),
      encantosLista: filtrarOpcoesPorTipo(
        catalogo.regras_encantos?.encantos || [],
        this.doc.type === "arma"
          ? "arma"
          : normalizarNome(this.doc.system?.tipo || "").includes("esoteric")
            ? "esoterico"
            : this.doc.type === "equipamento"
              ? "armadura"
              : "todos"
      ).map((e) => {
        const checked = this.estado.encantosSel.includes(e.id);
        return { ...e, checked, disabled: !checked && this.estado.encantosSel.length >= 3 };
      }),
      maldicoesLista,
      custosSup,
      ehJournal: this.doc.documentName === "JournalEntry",
      paginasJournal,
      temBuscaLinkAtiva: Boolean(String(this.estado.termoBuscaLink || "").trim() || this.estado.filtroTipoLink),
      linksLista: linksFiltrados,
      totalIndiceLinks: indiceLinks.length,
      totalLinks: linksFiltrados.length,
      problemas,
      qtdErros,
      qtdAvisos,
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);
    const root = this.element;
    if (!root) return;
    vincularAutocompleteSelects(root, normalizarNome);

    // Checkboxes exclusivos dos 4 tipos de Active Effect (re-renderiza filtrando chaves dinamicamente)
    root.querySelectorAll('input[name="tipoEfeito"]').forEach((chk) => {
      chk.addEventListener("change", () => {
        this.estado.tipoEfeito = chk.value;
        this.estado.efeitoTransfer = chk.value === "passivo";
        this.render();
      });
    });

    // Enter no campo de pesquisa de imagem dispara a busca imediatamente
    const buscaImgEl = root.querySelector('input[name="termoBuscaImg"]');
    if (buscaImgEl) {
      buscaImgEl.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          this.estado.termoBuscaImg = buscaImgEl.value;
          ParasitaInspectorApp._onPesquisarImagens.call(this);
        }
      });
    }

    // Pesquisa instantânea (chaves, melhorias/encantos, hyperlinks)
    root.querySelectorAll("input.parasita-search").forEach((searchEl) => {
      searchEl.addEventListener("input", () => {
        const termo = normalizarNome(searchEl.value);
        const alvo = root.querySelector(searchEl.dataset.filterTarget);
        if (!alvo) return;
        if (alvo.tagName === "SELECT") {
          for (const opt of alvo.options) {
            if (!opt.value) {
              opt.hidden = false;
              continue;
            }
            opt.hidden = Boolean(termo) && !normalizarNome(opt.textContent).includes(termo);
          }
        } else {
          alvo.querySelectorAll("[data-filter-item]").forEach((el) => {
            el.style.display = !termo || normalizarNome(el.textContent).includes(termo) ? "" : "none";
          });
        }
      });
    });

    // Mantém campos de texto/número sincronizados a cada tecla (evita perder valor ao clicar direto em Salvar/+Change)
    root.querySelectorAll('input[type="text"], input[type="number"], textarea').forEach((el) => {
      if (el.classList.contains("parasita-search") || !el.name) return;
      el.addEventListener("input", () => {
        this.estado[el.name] = el.value;
      });
    });

    root.querySelectorAll('input:not(.parasita-search):not([name="tipoEfeito"]), select, textarea').forEach((el) => {
      el.addEventListener("change", (ev) => {
        const t = ev.currentTarget;
        const name = t.name;
        if (!name) return;
        if (t.type === "checkbox") {
          if (name === "melhoriasSel") {
            this.estado.melhoriasSel = Array.from(root.querySelectorAll('input[name="melhoriasSel"]:checked')).map(
              (i) => i.value
            );
            this.render();
          } else if (name === "encantosSel") {
            this.estado.encantosSel = Array.from(root.querySelectorAll('input[name="encantosSel"]:checked')).map(
              (i) => i.value
            );
            this.render();
          } else if (name === "maldicoesSel") {
            this.estado.maldicoesSel = Array.from(root.querySelectorAll('input[name="maldicoesSel"]:checked')).map(
              (i) => i.value
            );
            this.render();
          } else if (name === "pdaAlvosSel") {
            this.estado.pdaAlvosSel = Array.from(root.querySelectorAll('input[name="pdaAlvosSel"]:checked')).map(
              (i) => i.value
            );
          } else if (name === "efeitoAbilityTypes") {
            this.estado.efeitoAbilityTypes = Array.from(
              root.querySelectorAll('input[name="efeitoAbilityTypes"]:checked')
            ).map((i) => i.value);
          } else {
            this.estado[name] = t.checked;
          }
        } else {
          this.estado[name] = name === "novoModo" ? Number(t.value) : t.value;
          if (name === "novaChave") {
            const sug = obterSugestoesValoresChave(t.value);
            if (sug?.modo !== undefined) this.estado.novoModo = sug.modo;
            this.render();
          } else if (name === "filtroTipoLink") {
            this._atualizarListaLinksDOM();
          } else if (name === "paginaJournalId") {
            this.estado.textoHyperlink = this._obterTextoEditavelAtual();
            this.estado.textoHyperlinkAlterado = false;
            this.render();
          }
        }
      });
    });

    // Rastreia posição do cursor/seleção no editor de texto de Hyperlinks
    const editorLinkEl = root.querySelector('textarea[name="textoHyperlink"]');
    if (editorLinkEl) {
      const salvarSelecao = () => {
        this.estado.cursorInicio = editorLinkEl.selectionStart;
        this.estado.cursorFim = editorLinkEl.selectionEnd;
      };
      editorLinkEl.addEventListener("select", salvarSelecao);
      editorLinkEl.addEventListener("keyup", salvarSelecao);
      editorLinkEl.addEventListener("mouseup", salvarSelecao);
      editorLinkEl.addEventListener("input", () => {
        this.estado.textoHyperlink = editorLinkEl.value;
        this.estado.textoHyperlinkAlterado = true;
        salvarSelecao();
      });
    }

    // Busca dinâmica de hyperlinks (sem perder foco nem despejar todos os itens ao abrir)
    const buscaLinkEl = root.querySelector('input[name="termoBuscaLink"]');
    if (buscaLinkEl) {
      buscaLinkEl.addEventListener("input", () => {
        this.estado.termoBuscaLink = buscaLinkEl.value;
        this._atualizarListaLinksDOM();
      });
    }
  }

  _atualizarListaLinksDOM() {
    const root = this.element;
    if (!root) return;
    const container = root.querySelector("#parasita-links-lista");
    const contador = root.querySelector("#parasita-links-contador");
    if (!container) return;

    const termo = String(this.estado.termoBuscaLink || "").trim();
    const filtroTipo = String(this.estado.filtroTipoLink || "").trim();
    const resultados = filtrarIndiceHyperlinks(this._ultimoIndiceLinks || [], {
      termo,
      filtroTipo,
      limite: 60,
    });

    if (contador) {
      contador.textContent = termo || filtroTipo ? `${resultados.length} encontrado(s)` : `0 exibido(s)`;
    }

    if (!termo && !filtroTipo) {
      container.innerHTML = `<p class="parasita-muted" style="margin: 0.35rem 0;">Digite na busca acima ou selecione uma palavra no texto e clique em <strong>Buscar Seleção</strong> para encontrar itens, poderes, magias, ameaças ou páginas de Diários (Journals).</p>`;
      return;
    }

    if (!resultados.length) {
      container.innerHTML = `<p class="parasita-muted" style="margin: 0.35rem 0;">Nenhuma referência encontrada para "<strong>${escapeHtml(termo || filtroTipo)}</strong>".</p>`;
      return;
    }

    const disabledAttr = this.doc.pack ? "disabled" : "";
    container.innerHTML = resultados
      .map((r) => {
        const nomeExib = escapeHtml(r.name);
        const nomeLink = escapeHtml(r.nomePuro || r.name);
        const uuidEsc = escapeHtml(r.uuid);
        const meta = escapeHtml(`${r.origem} · ${r.packLabel}`);
        const trechoHtml = r.trecho
          ? `<div class="parasita-muted" style="font-size:0.76rem; margin-top:2px;"><em>${escapeHtml(r.trecho)}</em></div>`
          : "";
        return `
          <div class="parasita-aloc-row">
            <span style="flex:1; min-width:0;">
              <strong>${nomeExib}</strong>
              <small class="parasita-muted">[${meta}]</small>
              ${trechoHtml}
            </span>
            <button type="button" data-action="abrirDocumentoLink" data-uuid="${uuidEsc}" title="Abrir ficha/diário para conferir antes de criar o link">
              <i class="fa-solid fa-up-right-from-square"></i> Abrir
            </button>
            <button type="button" data-action="copiarLink" data-uuid="${uuidEsc}" data-nome="${nomeLink}" title="Copiar @UUID">
              <i class="fa-solid fa-copy"></i> Copiar
            </button>
            <button type="button" data-action="inserirLink" data-uuid="${uuidEsc}" data-nome="${nomeLink}" ${disabledAttr} class="primary" title="Inserir no cursor ou substituir texto selecionado">
              <i class="fa-solid fa-plus"></i> Inserir
            </button>
          </div>
        `;
      })
      .join("");
  }

  static _onTrocarAba(_event, target) {
    this.estado.abaAtiva = target.dataset.aba || "efeitos";
    this.render();
  }

  _sincronizarFormularioEfeito() {
    const root = this.element;
    if (!root) return;
    const val = (name) => root.querySelector(`[name="${name}"]`)?.value;
    const chk = (name) => root.querySelector(`[name="${name}"]`)?.checked;

    const nome = val("efeitoNome");
    if (nome !== undefined) this.estado.efeitoNome = nome;
    const desc = val("efeitoDescricao");
    if (desc !== undefined) this.estado.efeitoDescricao = desc;
    const custo = val("efeitoCustoPM");
    if (custo !== undefined) this.estado.efeitoCustoPM = custo;
    const dur = val("efeitoDuracaoRodadas");
    if (dur !== undefined) this.estado.efeitoDuracaoRodadas = dur;
    const esp = val("efeitoItensEspecificos");
    if (esp !== undefined) this.estado.efeitoItensEspecificos = esp;
    const tr = chk("efeitoTransfer");
    if (tr !== undefined) this.estado.efeitoTransfer = Boolean(tr);
    const dis = chk("efeitoDisabled");
    if (dis !== undefined) this.estado.efeitoDisabled = Boolean(dis);
    const aum = chk("efeitoAumenta");
    if (aum !== undefined) this.estado.efeitoAumenta = Boolean(aum);
    const aut = chk("efeitoAutomatic");
    if (aut !== undefined) this.estado.efeitoAutomatic = Boolean(aut);

    const tiposMarcados = root.querySelectorAll('input[name="efeitoAbilityTypes"]');
    if (tiposMarcados.length) {
      this.estado.efeitoAbilityTypes = Array.from(tiposMarcados)
        .filter((i) => i.checked)
        .map((i) => i.value);
    }
  }

  static _onAdicionarChangeManual() {
    this._sincronizarFormularioEfeito();
    if (!this.estado.novaChave || !String(this.estado.novoValor).trim()) {
      ui.notifications.warn("Informe a chave e o valor antes de adicionar.");
      return;
    }
    this.estado.changesFila.push({
      key: this.estado.novaChave,
      mode: Number(this.estado.novoModo || 2),
      value: String(this.estado.novoValor).trim(),
      priority: 20,
    });
    this.render();
  }

  static _onAplicarSugestaoValor(_event, target) {
    const val = target.dataset.valor ?? "";
    const sug = obterSugestoesValoresChave(this.estado.novaChave);
    this.estado.novoValor = val;
    if (sug?.modo) this.estado.novoModo = sug.modo;
    this.render();
  }

  static _onAplicarIgnorarPda() {
    const root = this.element;
    const alvos = root
      ? Array.from(root.querySelectorAll('input[name="pdaAlvosSel"]:checked')).map((i) => i.value)
      : this.estado.pdaAlvosSel;
    if (!alvos.length) {
      ui.notifications.warn("Marque 'Todas (PDA Geral)' ou uma ou mais perícias para ignorar Penalidade de Armadura.");
      return;
    }
    for (const key of alvos) {
      const spec = PERICIAS_PDA.find((p) => p.key === key) || { key, mode: 5, value: "0" };
      if (!this.estado.changesFila.some((c) => c.key === spec.key)) {
        this.estado.changesFila.push({ key: spec.key, mode: spec.mode, value: spec.value, priority: 20 });
      }
    }
    this.estado.pdaAlvosSel = [];
    this.render();
  }

  _anexarNomesEspecificos(novosNomes) {
    this._sincronizarFormularioEfeito();
    const atuais = String(this.estado.efeitoItensEspecificos || "")
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const vistos = new Set(atuais.map((n) => normalizarNome(n)));
    let adicionados = 0;
    for (const nome of novosNomes || []) {
      const limpo = String(nome || "").trim();
      const norm = normalizarNome(limpo);
      if (limpo && norm && !vistos.has(norm)) {
        vistos.add(norm);
        atuais.push(limpo);
        adicionados += 1;
      }
    }
    this.estado.efeitoItensEspecificos = atuais.join(", ");
    return adicionados;
  }

  static _onAdicionarItemEspecifico() {
    this._sincronizarFormularioEfeito();
    const sel = this.element?.querySelector('select[name="itemEspecificoSelect"]');
    const nome = sel?.value || "";
    if (!nome) {
      ui.notifications.warn("Pesquise e selecione um item para adicionar.");
      return;
    }
    this._anexarNomesEspecificos([nome]);
    this.render();
  }

  static async _onAdicionarGrupoEspecifico(_event, target) {
    this._sincronizarFormularioEfeito();
    const modo = target.dataset.modo || "grupo";
    const indice = await _carregarIndiceGlobalCompendios();
    const apenasItens = indice.filter((l) => ["arma", "equipamento", "consumivel", "poder", "magia"].includes(l.type));

    let nomes = [];
    let label = "";
    if (modo === "termo") {
      const buscaEl = this.element?.querySelector('input[data-filter-target=\'select[name="itemEspecificoSelect"]\']');
      const termo = String(buscaEl?.value || "").trim();
      if (!termo) {
        ui.notifications.warn("Digite um termo na busca (ex.: Espada, Martelo, Truque) para adicionar todos os correspondentes.");
        return;
      }
      const termoNorm = normalizarNome(termo);
      const fonte =
        termoNorm === "truque" || termoNorm === "truques" || termoNorm === "magias com truque"
          ? await _carregarMagiasCompletasParaGrupo()
          : apenasItens;
      nomes = resolverGrupoItensEspecificos(termo, fonte);
      label = `"${termo}"`;
    } else {
      const grpId = this.element?.querySelector('select[name="grupoItemEspecificoSel"]')?.value || this.estado.grupoItemEspecificoSel;
      const grpObj = GRUPOS_ITENS_ESPECIFICOS.find((g) => g.id === grpId);
      const fonte = grpObj?.filtroMagia ? await _carregarMagiasCompletasParaGrupo() : apenasItens;
      nomes = resolverGrupoItensEspecificos(grpId, fonte);
      label = grpObj?.label || grpId;
    }

    if (!nomes.length) {
      ui.notifications.warn(`Nenhum item encontrado para ${label}.`);
      return;
    }
    const qtd = this._anexarNomesEspecificos(nomes);
    ui.notifications.info(`Adicionados ${qtd} item(ns) de ${label} em Itens Específicos.`);
    this.render();
  }

  static _onLimparItensEspecificos() {
    this.estado.efeitoItensEspecificos = "";
    this.render();
  }

  static _onAdicionarSugestao(_event, target) {
    const key = target.dataset.key;
    const mode = Number(target.dataset.mode || 2);
    const value = target.dataset.value;
    if (!key) return;
    this.estado.changesFila.push({ key, mode, value, priority: 20 });
    this.render();
  }

  static async _onAplicarTodasSugestoes() {
    const flagsAuto =
      this.doc.documentName === "ActiveEffect"
        ? this.doc.parent?.flags?.["t20-automatized"]
        : this.doc.flags?.["t20-automatized"];
    const sugs = sugerirChangesDeTexto(this._obterDescricaoAlvo(), flagsAuto);
    for (const s of sugs) {
      if (!this.estado.changesFila.some((c) => c.key === s.key && String(c.value) === String(s.value))) {
        this.estado.changesFila.push({ key: s.key, mode: s.mode, value: s.value, priority: 20 });
      }
    }
    this.render();
  }

  static _onRemoverChange(_event, target) {
    const idx = Number(target.dataset.idx);
    if (!Number.isNaN(idx)) {
      this.estado.changesFila.splice(idx, 1);
      this.render();
    }
  }

  _carregarEfeitoNoEditor(ef) {
    if (!ef) return;
    const onuse = Boolean(ef.system?.onuse ?? ef.flags?.tormenta20?.onuse);
    const temp = Boolean(ef.flags?.tormenta20?.durationScene || ef.duration?.rounds || ef.duration?.seconds);
    this.estado.efeitoEditandoId = ef.id;
    this.estado.efeitoNome = ef.name || "";
    this.estado.efeitoDescricao = String(ef.system?.abilityUse?.description || ef.description || "")
      .replace(/<[^>]+>/g, "")
      .trim();
    this.estado.efeitoCustoPM =
      ef.system?.abilityUse?.custo !== null && ef.system?.abilityUse?.custo !== undefined
        ? String(ef.system.abilityUse.custo)
        : "";
    this.estado.efeitoAumenta = Boolean(ef.system?.abilityUse?.aumenta);
    this.estado.efeitoAutomatic = Boolean(ef.system?.abilityUse?.automatic ?? (onuse ? !ef.disabled : false));
    this.estado.efeitoAbilityTypes = Array.from(ef.system?.abilityUse?.types || []);
    this.estado.efeitoItensEspecificos = Array.from(ef.system?.abilityUse?.names || []).join(", ");
    this.estado.tipoEfeito = onuse
      ? (temp ? "uso_temporario" : "uso")
      : (ef.transfer ? "passivo" : "temporario");
    this.estado.efeitoTransfer = Boolean(ef.transfer);
    this.estado.efeitoDisabled = Boolean(ef.disabled);
    this.estado.efeitoDuracaoRodadas = Number(ef.duration?.rounds || 1);
    const rawChanges = ef.system?.changes || ef.changes || [];
    this.estado.changesFila = globalThis.foundry?.utils?.deepClone
      ? foundry.utils.deepClone(rawChanges)
      : JSON.parse(JSON.stringify(rawChanges));
    const scriptCfg = lerScriptDoEfeito(ef);
    this.estado.efeitoScriptPreset = scriptCfg.presetId || "";
    this.estado.efeitoScriptCodigo = scriptCfg.codigo || "";
  }

  _resetarEditorNovoEfeito() {
    this.estado.efeitoEditandoId = null;
    this.estado.efeitoScriptPreset = "";
    this.estado.efeitoScriptCodigo = "";
    this.estado.efeitoNome = `Efeito: ${this.doc.name}`;
    this.estado.efeitoDescricao = "";
    this.estado.efeitoCustoPM = "";
    this.estado.efeitoAumenta = false;
    this.estado.efeitoAutomatic = false;
    this.estado.efeitoAbilityTypes = ["self"];
    this.estado.efeitoItensEspecificos = "";
    this.estado.tipoEfeito = ["consumivel", "magia"].includes(this.doc.type) ? "temporario" : "passivo";
    this.estado.efeitoTransfer = !["consumivel", "magia"].includes(this.doc.type);
    this.estado.efeitoDisabled = false;
    this.estado.efeitoDuracaoRodadas = 1;
    this.estado.changesFila = [];
  }

  static _onEditarEfeitoExistente(_event, target) {
    const id = target.dataset.id;
    const ef = this.doc.effects?.get?.(id);
    if (!ef) return;
    this._carregarEfeitoNoEditor(ef);
    this.render();
  }

  static _onCancelarEdicaoEfeito() {
    this._resetarEditorNovoEfeito();
    this.render();
  }

  static async _onDuplicarEfeitoExistente(_event, target) {
    if (this.doc.pack) {
      ui.notifications.warn("Importe o documento para o Mundo antes de duplicar efeitos.");
      return;
    }
    const id = target.dataset.id;
    const ef = this.doc.effects?.get?.(id);
    if (!ef) return;
    const dados = ef.toObject ? ef.toObject() : JSON.parse(JSON.stringify(ef));
    delete dados._id;
    dados.name = `${dados.name || "Efeito"} (Cópia)`;
    await this.doc.createEmbeddedDocuments("ActiveEffect", [dados]);
    ui.notifications.info(`Efeito "${ef.name}" duplicado em "${this.doc.name}".`);
    this.render();
  }

  static async _onExcluirEfeitoExistente(_event, target) {
    if (this.doc.pack) {
      ui.notifications.warn("Importe o documento para o Mundo antes de excluir efeitos.");
      return;
    }
    const id = target.dataset.id;
    const ef = this.doc.effects?.get?.(id);
    if (!ef) return;
    const nome = ef.name;
    await this.doc.deleteEmbeddedDocuments("ActiveEffect", [id]);
    if (this.estado.efeitoEditandoId === id) {
      this._resetarEditorNovoEfeito();
    }
    ui.notifications.info(`Efeito "${nome}" removido de "${this.doc.name}".`);
    this.render();
  }

  static _onAplicarScriptNoEfeito() {
    this._sincronizarFormularioEfeito();
    const sel = String(this.estado.efeitoScriptPreset || "");
    if (!sel) {
      this.estado.efeitoScriptCodigo = "";
      this.render();
      return;
    }
    if (sel.startsWith("preset:")) {
      const id = sel.slice("preset:".length);
      const preset = PRESETS_ITEM_SCRIPT.find((p) => p.id === id);
      if (preset) this.estado.efeitoScriptCodigo = preset.codigo;
    } else if (sel.startsWith("macro:")) {
      const uuid = sel.slice("macro:".length);
      this.estado.efeitoScriptCodigo = `const macro = await fromUuid("${uuid}");\nif (macro) await macro.execute({ actor, item, effect, rollResult });`;
    }
    this.render();
  }

  static async _onTestarScriptDoEfeito() {
    this._sincronizarFormularioEfeito();
    const codigo = String(this.estado.efeitoScriptCodigo || "").trim();
    if (!codigo) {
      ui.notifications.warn("Selecione um preset/macro ou escreva um código antes de testar.");
      return;
    }
    const efFake =
      this.doc.documentName === "ActiveEffect"
        ? this.doc
        : { name: this.estado.efeitoNome || this.doc.name, parent: this.doc };
    const ok = await executarScriptDoEfeito(efFake, {
      item: this.doc.documentName === "Item" ? this.doc : null,
      actor: this.doc.documentName === "Actor" ? this.doc : this.doc.actor || this.doc.parent || null,
      codigoOverride: codigo,
    });
    if (ok) ui.notifications.info("Script do efeito executado com sucesso!");
  }

  static _onLimparScriptDoEfeito() {
    this.estado.efeitoScriptPreset = "";
    this.estado.efeitoScriptCodigo = "";
    this.render();
  }

  static _onInserirFormulaDistincao() {
    const dist = String(this.estado.distincaoNome || "").trim();
    if (!dist) {
      ui.notifications?.warn("Informe ou selecione uma Distinção primeiro.");
      return;
    }
    const sl = slugDistincao(dist);
    const base = Number(this.estado.distincaoBase) || 0;
    const mult = Number(this.estado.distincaoMult) || 1;
    const div = Math.max(1, Number(this.estado.distincaoDiv) || 1);
    const fmt = String(this.estado.distincaoFormato || "numero");
    const dado = String(this.estado.distincaoDado || "d6").trim().replace(/^\d+/, "");

    let expr = `@distincoes.${sl}`;
    if (mult !== 1) expr = `${mult} * ${expr}`;
    if (div > 1) expr = `floor((${expr}) / ${div})`;
    if (base !== 0) expr = `${base} + ${expr}`;
    if (fmt === "dado") expr = `(${expr})${dado}`;

    this.estado.novoValor = expr;
    this.render();
  }

  static async _onSalvarEfeito() {
    this._sincronizarFormularioEfeito();
    if (this.doc.pack) {
      ui.notifications.warn("Este documento está em um compêndio (somente leitura). Clique em Import primeiro.");
      return;
    }

    const tipoEf = this.estado.tipoEfeito || "passivo";
    const ehOnUse = tipoEf === "uso" || tipoEf === "uso_temporario";
    const ehTemp = tipoEf === "temporario" || tipoEf === "uso_temporario";
    const transfer = Boolean(this.estado.efeitoTransfer);
    const custoRaw = String(this.estado.efeitoCustoPM ?? "").trim();
    const custoNum = Number(custoRaw);
    const custoPM = custoRaw === "" || !Number.isFinite(custoNum) ? null : custoNum;
    const descTexto = String(this.estado.efeitoDescricao || "").trim();
    const descHtml = descTexto ? (descTexto.includes("<") ? descTexto : `<p>${descTexto}</p>`) : "";

    const scriptEfCodigo = String(this.estado.efeitoScriptCodigo || "").trim();
    const flagsModulo = {};
    if (scriptEfCodigo) {
      flagsModulo[FLAG_EFFECT_SCRIPT] = {
        presetId: String(this.estado.efeitoScriptPreset || ""),
        codigo: scriptEfCodigo,
      };
    } else {
      flagsModulo[`-=${FLAG_EFFECT_SCRIPT}`] = null;
    }
    if (this.estado.distincaoAutoEscala && String(this.estado.distincaoNome || "").trim()) {
      flagsModulo.distincaoEscala = {
        distincao: slugDistincao(this.estado.distincaoNome),
        base: Number(this.estado.distincaoBase) || 0,
        multiplicador: Number(this.estado.distincaoMult) || 1,
        divisor: Math.max(1, Number(this.estado.distincaoDiv) || 1),
        formato: this.estado.distincaoFormato || "numero",
        dado: this.estado.distincaoDado || "d6",
      };
    } else {
      flagsModulo["-=distincaoEscala"] = null;
    }

    const flagsT20 = {
      tormenta20: {
        onuse: ehOnUse,
        durationScene: ehTemp,
      },
      [MODULE_ID]: flagsModulo,
    };
    const duration = ehTemp ? { rounds: Math.max(1, Number(this.estado.efeitoDuracaoRodadas) || 1) } : {};

    const modeToType = { 1: "multiply", 2: "add", 3: "downgrade", 4: "upgrade", 5: "override", 0: "custom" };
    const changesV14 = (this.estado.changesFila || []).map((c) => ({
      key: c.key,
      value: String(c.value ?? ""),
      type: c.type || modeToType[Number(c.mode)] || "add",
      phase: c.phase || "initial",
      priority: c.priority ?? null,
    }));

    const nomesEspecificos = String(this.estado.efeitoItensEspecificos || "")
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const typesUso = ehOnUse
      ? (Array.isArray(this.estado.efeitoAbilityTypes) && this.estado.efeitoAbilityTypes.length
          ? this.estado.efeitoAbilityTypes
          : nomesEspecificos.length
            ? []
            : ["self"])
      : [];

    const systemPayload = {
      onuse: ehOnUse,
      abilityUse: {
        description: descTexto,
        automatic: ehOnUse ? Boolean(this.estado.efeitoAutomatic) : false,
        aumenta: ehOnUse ? Boolean(this.estado.efeitoAumenta) : false,
        custo: custoPM,
        names: ehOnUse ? nomesEspecificos : [],
        types: typesUso,
      },
      changes: changesV14,
    };

    const disabledFinal = ehOnUse
      ? !Boolean(this.estado.efeitoAutomatic)
      : Boolean(this.estado.efeitoDisabled);

    if (this.doc.documentName === "ActiveEffect") {
      await this.doc.update({
        name: this.estado.efeitoNome || this.doc.name,
        description: descHtml,
        transfer,
        disabled: disabledFinal,
        duration,
        flags: flagsT20,
        system: systemPayload,
      });
      ui.notifications.info(`ParasitaAleatório: Active Effect '${this.estado.efeitoNome}' atualizado (${tipoEf}).`);
    } else if (["Item", "Actor"].includes(this.doc.documentName)) {
      const efAlvo = this.estado.efeitoEditandoId
        ? this.doc.effects?.get?.(this.estado.efeitoEditandoId)
        : null;
      if (efAlvo) {
        await efAlvo.update({
          name: this.estado.efeitoNome || efAlvo.name,
          description: descHtml,
          transfer,
          disabled: disabledFinal,
          duration,
          flags: flagsT20,
          system: systemPayload,
        });
        ui.notifications.info(`ParasitaAleatório: Active Effect '${this.estado.efeitoNome}' atualizado em '${this.doc.name}'.`);
      } else {
        await this.doc.createEmbeddedDocuments("ActiveEffect", [
          {
            name: this.estado.efeitoNome || `Efeito: ${this.doc.name}`,
            type: "base",
            img: this.doc.img || "icons/svg/aura.svg",
            description: descHtml,
            transfer,
            disabled: disabledFinal,
            duration,
            flags: flagsT20,
            system: systemPayload,
          },
        ]);
        ui.notifications.info(`ParasitaAleatório: Active Effect (${tipoEf}) criado em '${this.doc.name}'.`);
      }
    }
    this.render();
  }

  static async _onAplicarSuperioresEncantos() {
    if (this.doc.pack) {
      ui.notifications.warn("Importe o item para o Mundo antes de aplicar Melhorias/Encantos.");
      return;
    }
    const catalogo = await carregarCatalogoEfeitos();
    const melhorias = (catalogo.regras_superiores?.melhorias || []).filter((m) =>
      this.estado.melhoriasSel.includes(m.id)
    );
    const encantos = (catalogo.regras_encantos?.encantos || []).filter((e) =>
      this.estado.encantosSel.includes(e.id)
    );
    let maldicoesCat = { armas: [], vestiveis: [] };
    try {
      const respM = await fetch(`modules/${MODULE_ID}/parasita_aleatorio/data/maldicoes_t20.json`);
      if (respM.ok) maldicoesCat = await respM.json();
    } catch {
      // Ignora
    }
    const todasMaldicoes = [...(maldicoesCat.armas || []), ...(maldicoesCat.vestiveis || [])];
    const maldicoes = todasMaldicoes.filter((m) => this.estado.maldicoesSel.includes(m.id));
    if (!melhorias.length && !encantos.length && !maldicoes.length) {
      ui.notifications.warn("Selecione pelo menos 1 Melhoria, Encanto ou Maldição.");
      return;
    }

    const custos = calcularCustoSuperioresEncantos(melhorias.length, encantos.length, catalogo);
    const precoAtual = Number(this.doc.system?.preco || 0);
    const novoPreco = precoAtual + custos.custoTotalAdicional;

    const linhasHtml = [];
    if (melhorias.length) {
      linhasHtml.push(`<p><strong>Melhorias (${melhorias.length}):</strong> ${melhorias.map((m) => `${m.nome} (${m.efeito})`).join("; ")}</p>`);
    }
    if (encantos.length) {
      linhasHtml.push(`<p><strong>Encantos (${encantos.length}):</strong> ${encantos.map((e) => `${e.nome} (${e.efeito})`).join("; ")}</p>`);
    }
    if (maldicoes.length) {
      linhasHtml.push(`<p><strong>Maldições (${maldicoes.length}):</strong> ${maldicoes.map((m) => `${m.nome} — ${m.descricao}`).join(" | ")}</p>`);
    }
    const descAtual = String(this.doc.system?.description?.value || "");
    const espacosExtraMald = maldicoes.reduce((acc, m) => acc + Number(m.espacosExtra || 0), 0);
    const updateDoc = {
      "system.preco": novoPreco,
      "system.description.value": `${descAtual}\n${linhasHtml.join("\n")}`,
    };
    if (espacosExtraMald > 0) {
      updateDoc["system.espacos"] = Number(this.doc.system?.espacos || 0) + espacosExtraMald;
    }
    await this.doc.update(updateDoc);

    // Busca os Active Effects reais nos compêndios (tormenta20.* + t20-extras.melhorias-encantos-extras)
    const efeitosParaCriar = [];
    const changesFallback = [];
    const packsBusca = [
      `${MODULE_ID}.melhorias-encantos-extras`,
      "tormenta20.efeitos",
      "tormenta20.equipamentos-magicos",
      "tormenta20.equipamentos",
      "tormenta20.poderes",
    ];

    const indiceMelhorias = [];
    for (const pid of packsBusca) {
      const pack = game.packs?.get(pid);
      if (!pack) continue;
      try {
        const idx = await pack.getIndex({ fields: ["type"] });
        for (const e of idx) {
          indiceMelhorias.push({ uuid: e.uuid, norm: normalizarNome(e.name) });
        }
      } catch {
        // Ignora pack indisponível
      }
    }

    // Cria ActiveEffects v14 para Maldições selecionadas (até 3)
    for (const mald of maldicoes) {
      efeitosParaCriar.push({
        name: `Maldição: ${mald.nome}`,
        type: "base",
        img: "modules/t20-extras/img/Icones/Encanto.webp",
        system: {
          changes: Array.isArray(mald.changes) ? mald.changes : [],
          onuse: Boolean(mald.onuse),
          abilityUse: {
            description: mald.onuse ? String(mald.descricao || "").slice(0, 180) : "",
            automatic: false,
            aumenta: false,
            custo: null,
            names: [],
            types: ["self"],
          },
        },
        description: `<p><strong>Maldição:</strong> ${mald.descricao}</p>`,
        transfer: !mald.onuse,
        flags: { [MODULE_ID]: { maldicao: true, categoriaMaldicao: mald.categoria } },
      });
    }

    for (const modItem of [...melhorias, ...encantos]) {
      const nomeLimpo = modItem.nome.replace(/^Material Especial:\s*/i, "").replace(/\s*\([^)]*\)/g, "").trim();
      const alvoNorm = normalizarNome(nomeLimpo);
      const match = indiceMelhorias.find((e) => e.norm === alvoNorm || e.norm.startsWith(alvoNorm));
      let importouEfeitoReal = false;

      if (match) {
        try {
          const docComp = await fromUuid(match.uuid);
          if (docComp?.documentName === "ActiveEffect") {
            const efObj = docComp.toObject();
            delete efObj._id;
            efObj.transfer = true;
            efObj.disabled = false;
            efeitosParaCriar.push(efObj);
            importouEfeitoReal = true;
          } else if (docComp?.effects?.size) {
            for (const ef of docComp.effects) {
              const efObj = ef.toObject();
              delete efObj._id;
              efObj.name = efObj.name || nomeLimpo;
              efObj.transfer = efObj.flags?.tormenta20?.onuse ? false : true;
              efObj.disabled = false;
              efeitosParaCriar.push(efObj);
            }
            importouEfeitoReal = true;
          }
        } catch {
          // Fallback abaixo
        }
      }

      if (!importouEfeitoReal && Array.isArray(modItem.changes) && modItem.changes.length) {
        changesFallback.push(...modItem.changes);
      }
    }

    if (changesFallback.length) {
      const modeToType = { 1: "multiply", 2: "add", 3: "downgrade", 4: "upgrade", 5: "override", 0: "custom" };
      efeitosParaCriar.push({
        name: `Superiores/Encantos (${this.doc.name})`,
        type: "base",
        img: this.doc.img || "icons/svg/upgrade.svg",
        transfer: true,
        disabled: false,
        system: {
          changes: changesFallback.map((c) => ({
            key: c.key,
            value: String(c.value ?? ""),
            type: c.type || modeToType[Number(c.mode)] || "add",
            phase: "initial",
            priority: 20,
          })),
        },
      });
    }

    if (efeitosParaCriar.length) {
      await this.doc.createEmbeddedDocuments("ActiveEffect", efeitosParaCriar);
    }

    this.estado.melhoriasSel = [];
    this.estado.encantosSel = [];
    ui.notifications.info(
      `ParasitaAleatório: aplicados ${melhorias.length} melhoria(s), ${encantos.length} encanto(s) (+T$ ${custos.custoTotalAdicional}) e ${efeitosParaCriar.length} Active Effect(s).`
    );
    this.render();
  }

  static async _onSincronizarTokenAgora() {
    if (this.doc.documentName !== "Actor") return;
    await sincronizarTokenDoAtor(this.doc, { notificar: true });
    this.render();
  }

  static async _onCopiarLink(_event, target) {
    const link = formatarHyperlinkUUID(target.dataset.uuid, target.dataset.nome);
    try {
      if (game.clipboard?.copyPlainText) {
        await game.clipboard.copyPlainText(link);
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
      }
      ui.notifications.info(`Link copiado: ${link}`);
    } catch {
      ui.notifications.warn(`Não foi possível copiar automaticamente. Copie manualmente: ${link}`);
    }
  }

  static async _onAbrirDocumentoLink(_event, target) {
    const uuid = target.dataset.uuid;
    if (!uuid || typeof globalThis.fromUuid !== "function") return;
    try {
      const doc = await globalThis.fromUuid(uuid);
      if (!doc) {
        ui.notifications.warn("Documento não encontrado para este UUID.");
        return;
      }
      if (doc.documentName === "JournalEntryPage" && doc.parent?.sheet) {
        doc.parent.sheet.render(true, { pageId: doc.id });
      } else if (doc.sheet) {
        doc.sheet.render(true);
      } else {
        ui.notifications.info(`Documento localizado: ${doc.name}`);
      }
    } catch (err) {
      ui.notifications.warn(`Não foi possível abrir o documento: ${err.message}`);
    }
  }

  static _onBuscarSelecaoLink() {
    const root = this.element;
    const editor = root?.querySelector('textarea[name="textoHyperlink"]');
    const start = editor ? editor.selectionStart : this.estado.cursorInicio;
    const end = editor ? editor.selectionEnd : this.estado.cursorFim;
    const texto = editor ? editor.value : String(this.estado.textoHyperlink || "");
    const sel = Number.isFinite(start) && Number.isFinite(end) && end > start
      ? texto.slice(start, end).trim()
      : "";
    if (!sel) {
      ui.notifications.warn("Selecione primeiro uma palavra ou trecho no texto do documento acima.");
      return;
    }
    this.estado.cursorInicio = start;
    this.estado.cursorFim = end;
    this.estado.termoBuscaLink = sel;
    const inputEl = root?.querySelector('input[name="termoBuscaLink"]');
    if (inputEl) inputEl.value = sel;
    this._atualizarListaLinksDOM();
  }

  static async _onInserirLink(_event, target) {
    if (this.doc.pack) {
      ui.notifications.warn("Documento em compêndio (somente leitura). Use 'Copiar @UUID' ou importe primeiro.");
      return;
    }
    const root = this.element;
    const editor = root?.querySelector('textarea[name="textoHyperlink"]');
    const textoAtual = editor ? editor.value : String(this.estado.textoHyperlink || "");
    const inicio = this.estado.cursorInicio ?? (editor ? editor.selectionStart : textoAtual.length);
    const fim = this.estado.cursorFim ?? (editor ? editor.selectionEnd : inicio);

    const { textoNovo, link, novoCursor } = inserirHyperlinkNoTexto(
      textoAtual,
      inicio,
      fim,
      target.dataset.uuid,
      target.dataset.nome
    );

    this.estado.textoHyperlink = textoNovo;
    this.estado.textoHyperlinkAlterado = true;
    this.estado.cursorInicio = novoCursor;
    this.estado.cursorFim = novoCursor;

    if (editor) {
      editor.value = textoNovo;
      editor.focus();
      editor.setSelectionRange(novoCursor, novoCursor);
    }
    const avisoSalvar = root?.querySelector("#parasita-links-status");
    if (avisoSalvar) {
      avisoSalvar.textContent = "Alterações pendentes — clique em 'Salvar Texto no Documento' abaixo.";
    }
    ui.notifications.info(`Hyperlink inserido no texto: ${link}. Clique em "Salvar Texto" quando terminar.`);
  }

  static async _onSalvarTextoHyperlinks() {
    if (this.doc.pack) {
      ui.notifications.warn("Documento em compêndio (somente leitura). Importe antes de salvar.");
      return;
    }
    const editor = this.element?.querySelector('textarea[name="textoHyperlink"]');
    const novoTexto = editor ? editor.value : String(this.estado.textoHyperlink || "");

    if (this.doc.documentName === "Item") {
      await this.doc.update({ "system.description.value": novoTexto });
    } else if (this.doc.documentName === "ActiveEffect") {
      await this.doc.update({ description: novoTexto });
    } else if (this.doc.documentName === "Actor") {
      await this.doc.update({ "system.detalhes.biography.value": novoTexto });
    } else if (this.doc.documentName === "JournalEntry") {
      const pags = this.doc.pages?.contents || [];
      const pag = pags.find((p) => p.id === this.estado.paginaJournalId) || pags[0];
      if (pag) {
        await pag.update({ "text.content": novoTexto });
      }
    }
    this.estado.textoHyperlink = novoTexto;
    this.estado.textoHyperlinkAlterado = false;
    ui.notifications.info(`Texto com hyperlinks salvo em "${this.doc.name}"!`);
    this.render();
  }

  static _onRecarregarTextoHyperlinks() {
    this.estado.textoHyperlink = this._obterTextoEditavelAtual();
    this.estado.textoHyperlinkAlterado = false;
    this.render();
  }

  static async _onVerificarImagem() {
    const imgAtual = String(this.doc.img || "");
    const existe = imgAtual ? await _verificarUrlImagemExiste(imgAtual) : false;
    this.estado.statusImagem = !imgAtual || imgAtual.includes("icons/svg/")
      ? "generica"
      : existe
        ? "ok"
        : "quebrada";
    const termo = this.estado.termoBuscaImg || this.doc.name || "";
    this.estado.candidatosImagem = await _buscarImagensNaPastaModulo(termo, imgAtual, { testarDiretos: true });
    this.render();
  }

  static async _onPesquisarImagens() {
    const inputEl = this.element?.querySelector('input[name="termoBuscaImg"]');
    if (inputEl) this.estado.termoBuscaImg = inputEl.value;
    const termo = String(this.estado.termoBuscaImg || "").trim();
    if (!termo) {
      ui.notifications.warn("Digite um termo para pesquisar imagens (ex.: Anel, Proteção, Espada).");
      return;
    }
    this.estado.candidatosImagem = await _buscarImagensNaPastaModulo(termo, "", { testarDiretos: false });
    if (!this.estado.candidatosImagem.length) {
      ui.notifications.info(`Nenhuma imagem parecida com "${termo}" encontrada em modules/${MODULE_ID}/img/.`);
    }
    this.render();
  }

  static async _onAplicarImagem(_event, target) {
    if (this.doc.pack) {
      ui.notifications.warn("Importe o documento para o Mundo antes de alterar a imagem.");
      return;
    }
    const novoCaminho = target.dataset.caminho || this.estado.caminhoManualImg;
    if (!novoCaminho) return;

    const updates = { img: novoCaminho };
    if (this.doc.documentName === "Actor" && this.estado.atualizarTokenTambem) {
      updates["prototypeToken.texture.src"] = novoCaminho;
    }
    await this.doc.update(updates);
    this.estado.caminhoManualImg = novoCaminho;
    this.estado.statusImagem = (await _verificarUrlImagemExiste(novoCaminho)) ? "ok" : "quebrada";
    ui.notifications.info(`Imagem atualizada para: ${novoCaminho}`);
    this.render();
  }

  static _onAplicarPresetScript() {
    const preset = PRESETS_ITEM_SCRIPT.find((p) => p.id === this.estado.itemScriptPreset);
    if (!preset) return;
    this.estado.itemScriptCodigo = preset.codigo;
    this.render();
  }

  static async _onTestarScriptItem() {
    if (this.doc.documentName !== "Item") return;
    const codigo = String(this.estado.itemScriptCodigo || "").trim();
    if (!codigo) {
      ui.notifications.warn("Escreva um script ou aplique um preset antes de testar.");
      return;
    }
    const ok = await executarScriptDoItem(this.doc, codigo);
    if (ok) {
      ui.notifications.info(`Script de "${this.doc.name}" executado com sucesso!`);
    }
  }

  static async _onSalvarScriptItem() {
    if (this.doc.documentName !== "Item") return;
    if (this.doc.pack) {
      ui.notifications.warn("Importe o item para o Mundo antes de salvar o script.");
      return;
    }
    await salvarScriptNoItem(this.doc, this.estado.itemScriptCodigo || "");
    ui.notifications.info(`Script salvo em "${this.doc.name}"!`);
    this.render();
  }

  static async _onRolarNomeActor() {
    if (this.doc.documentName !== "Actor") return;
    const cat = this._catalogoNomes || (await carregarCatalogoNomes());
    this._catalogoNomes = cat;
    const res = rolarNomePersonagem(cat, {
      racaId: this.estado.tabelaNomeRaca,
      fonte: this.estado.fonteNome,
      genero: this.estado.generoNome,
    });
    this.estado.nomeAtorEdit = res.nome;
    this.estado.ultimoNomeRoladoInfo = res.detalhes;
    this.render();
  }

  static async _onAplicarNomeActor() {
    if (this.doc.documentName !== "Actor") return;
    if (this.doc.pack) {
      ui.notifications.warn("Importe o ator para o Mundo antes de renomear.");
      return;
    }
    const input = this.element?.querySelector('input[name="nomeAtorEdit"]');
    if (input) this.estado.nomeAtorEdit = input.value;
    const novoNome = String(this.estado.nomeAtorEdit || "").trim();
    if (!novoNome) {
      ui.notifications.warn("Digite ou role um nome antes de aplicar.");
      return;
    }
    await this.doc.update({
      name: novoNome,
      "prototypeToken.name": novoNome,
    });
    await sincronizarTokenDoAtor(this.doc, { notificar: false });
    ui.notifications.info(`Nome atualizado para "${novoNome}" (ficha + token)!`);
    this.render();
  }

  static async _onRolarTabelaExtraActor(_event, target) {
    const tabId = target.dataset.tabela;
    if (!tabId) return;
    const cat = this._catalogoNomes || (await carregarCatalogoNomes());
    this._catalogoNomes = cat;
    const res = rolarTabelaExtra(cat, tabId);
    const mapa = {
      aparencia: "aparencia",
      trejeitos: "trejeito",
      objetivos: "objetivo",
      montarias_mascotes: "montaria",
      guildas_bandos: "guilda",
    };
    const campo = mapa[tabId];
    if (campo) this.estado.tracosRolados[campo] = `${res.valor} (1d100=${res.rolagem})`;
    this.render();
  }

  static async _onRolarPerfilCompletoActor() {
    const cat = this._catalogoNomes || (await carregarCatalogoNomes());
    this._catalogoNomes = cat;
    const p = rolarPerfilCompleto(cat, {
      racaId: this.estado.tabelaNomeRaca,
      fonte: this.estado.fonteNome,
      genero: this.estado.generoNome,
    });
    this.estado.nomeAtorEdit = p.nome.nome;
    this.estado.ultimoNomeRoladoInfo = p.nome.detalhes;
    this.estado.tracosRolados.aparencia = `${p.aparencia.valor} (1d100=${p.aparencia.rolagem})`;
    this.estado.tracosRolados.trejeito = `${p.trejeito.valor} (1d100=${p.trejeito.rolagem})`;
    this.estado.tracosRolados.objetivo = `${p.objetivo.valor} (1d100=${p.objetivo.rolagem})`;
    this.render();
  }

  static async _onInserirTracosBiografiaActor() {
    if (this.doc.documentName !== "Actor" || this.doc.pack) return;
    const t = this.estado.tracosRolados || {};
    const linhas = [];
    if (t.aparencia) linhas.push(`<p><strong>Aparência:</strong> ${escapeHtml(t.aparencia)}</p>`);
    if (t.trejeito) linhas.push(`<p><strong>Trejeito:</strong> ${escapeHtml(t.trejeito)}</p>`);
    if (t.objetivo) linhas.push(`<p><strong>Objetivo:</strong> ${escapeHtml(t.objetivo)}</p>`);
    if (t.montaria) linhas.push(`<p><strong>Montaria/Mascote:</strong> ${escapeHtml(t.montaria)}</p>`);
    if (t.guilda) linhas.push(`<p><strong>Guilda/Bando:</strong> ${escapeHtml(t.guilda)}</p>`);
    if (!linhas.length) {
      ui.notifications.warn("Role ao menos uma tabela extra antes de inserir na biografia.");
      return;
    }
    const atual = String(this.doc.system?.detalhes?.biography?.value || "");
    await this.doc.update({
      "system.detalhes.biography.value": `${atual}${linhas.join("")}`,
    });
    ui.notifications.info(`Traços inseridos na biografia de "${this.doc.name}"!`);
  }
}
