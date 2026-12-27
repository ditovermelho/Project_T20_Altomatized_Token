/**
 * ParasitaAleatório — Constantes e Helpers Puros do Inspetor Universal T20
 * Módulo extraído de `inspector-app.mjs`.
 */

import { normalizarNome } from "./catalog-loader.mjs";
import { formatarHyperlinkUUID } from "./effect-validator.mjs";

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

export function _extrairTextoPlano(html) {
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
