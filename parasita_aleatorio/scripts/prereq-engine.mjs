/**
 * ParasitaAleatório — Motor Puro de Avaliação de Pré-Requisitos de Poderes (Tormenta20)
 *
 * Funções puras e determinísticas para validar pré-requisitos estruturados
 * (`data/prerequisitos_poderes.json`) tanto na Criação (Nível 1) quanto na Subida de Nível.
 */

import {
  buscarClasseEspecial,
  buscarClasseNoCatalogo,
  calcularMagiasGanhasNoIntervalo,
} from "./catalog-loader.mjs";
import { ATRIBUTOS_CHAVES, FAIXAS_ETARIAS } from "./regras-opcionais.mjs";
import {
  MAPA_PERICIAS_PT_PARA_SIGLA,
  MAPA_SIGLA_PARA_NOME,
  normalizarNome,
} from "./text-utils.mjs";

/**
 * @typedef {Object} PrereqAvaliacao
 * @property {boolean} elegivel - Indica se o personagem atende a todos os pré-requisitos conhecidos.
 * @property {string[]} faltando - Lista legível dos requisitos não atendidos.
 * @property {string} textoRegra - Texto original do pré-requisito no livro/compêndio.
 */

/**
 * @typedef {Object} ContextoPersonagem
 * @property {Record<string, number>} atributos - Valores dos atributos (`for`, `des`, `con`, `int`, `sab`, `car`).
 * @property {number} nivelTotal - Nível total do personagem (soma de todas as classes).
 * @property {Record<string, number>} niveisPorClasse - Mapa `nomeClasseNormalizado -> nivel`.
 * @property {Set<string>} periciasTreinadas - Conjunto de siglas de perícias treinadas (ex.: `"luta"`, `"mist"`).
 * @property {Set<string>} proficiencias - Conjunto normalizado de proficiências (ex.: `"pesadas"`, `"escudos"`).
 * @property {boolean} temMagias - Indica se o personagem é capaz de lançar magias.
 * @property {number} circuloMagiaMax - Maior círculo de magia que o personagem pode lançar (0 se não conjura).
 * @property {Set<string>} poderesNomes - Conjunto normalizado de poderes/habilidades que o personagem possui.
 */

const SIGLAS_ATRIBUTO = {
  for: "FOR",
  des: "DES",
  con: "CON",
  int: "INT",
  sab: "SAB",
  car: "CAR",
};

const LABELS_PROFICIENCIA = {
  pesadas: "Proficiência: Armaduras Pesadas",
  escudos: "Proficiência: Escudos",
  leves: "Proficiência: Armaduras Leves",
  marciais: "Proficiência: Armas Marciais",
  simples: "Proficiência: Armas Simples",
  exoticas: "Proficiência: Armas Exóticas",
  fogo: "Proficiência: Armas de Fogo",
};

/**
 * Escapa caracteres especiais para uso seguro em RegExp.
 * @param {string} texto
 * @returns {string}
 */
function _escapeRegExp(texto) {
  return String(texto || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Normaliza um texto de perícia preservando o conteúdo dentro de parênteses
 * (ex.: `"Ofício (alquimista)"` -> `"oficio alquimista"`).
 * @param {string} texto
 * @returns {string}
 */
function _normalizarChavePericia(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[()]/g, " ")
    .replace(/\s+/g, " ")
    .toLowerCase()
    .trim();
}

/**
 * Resolve uma perícia vinda de `prerequisitos_poderes.json` (nome PT ou sigla)
 * para a sigla oficial do sistema Tormenta20 e seu rótulo legível.
 * @param {string} entrada
 * @returns {{ sigla: string, label: string }}
 */
function _resolverPericiaRequisito(entrada) {
  const bruto = String(entrada || "").trim();
  if (MAPA_SIGLA_PARA_NOME[bruto]) {
    return { sigla: bruto, label: MAPA_SIGLA_PARA_NOME[bruto] };
  }
  const chave = _normalizarChavePericia(bruto);
  const sigla = MAPA_PERICIAS_PT_PARA_SIGLA[chave];
  if (sigla) {
    return { sigla, label: MAPA_SIGLA_PARA_NOME[sigla] || bruto };
  }
  if (chave === "oficio escriba") {
    return { sigla: "escr", label: "Ofício (Escriba)" };
  }
  return { sigla: chave, label: bruto };
}

/**
 * Verifica se o conjunto normalizado de poderes do personagem contém o poder exigido,
 * aceitando correspondência exata ou parcial delimitada (ex.: `"feiticeiro"` em `"caminho do arcanista: feiticeiro"`).
 * @param {Set<string> | null | undefined} poderesNomes
 * @param {string} reqNorm
 * @returns {boolean}
 */
function _possuiPoderNormalizado(poderesNomes, reqNorm) {
  if (!poderesNomes || !reqNorm) return false;
  if (poderesNomes.has(reqNorm)) return true;

  const padrao = new RegExp(`(?:^|[:\\s-])${_escapeRegExp(reqNorm)}(?:$|[:\\s-])`);
  for (const pNorm of poderesNomes) {
    if (padrao.test(pNorm)) return true;
  }
  return false;
}

/**
 * Avalia se um poder atende aos pré-requisitos estruturados para um dado contexto de personagem.
 * Função pura, sem efeitos colaterais.
 *
 * @param {{ norm?: string, name?: string } | null | undefined} poderEntry - Entrada do índice de poderes.
 * @param {ContextoPersonagem | null | undefined} ctxPersonagem - Estado calculado do personagem.
 * @param {{ prerequisitos?: Record<string, any> } | null | undefined} catalogos - Catálogos carregados.
 * @returns {PrereqAvaliacao}
 */
export function avaliarPrerequisitoPoder(poderEntry, ctxPersonagem, catalogos) {
  if (!poderEntry || !ctxPersonagem) {
    return { elegivel: true, faltando: [], textoRegra: "" };
  }

  const chaveNorm = poderEntry.norm || normalizarNome(poderEntry.name || "");
  const req = catalogos?.prerequisitos?.[chaveNorm];
  if (!req) {
    return { elegivel: true, faltando: [], textoRegra: "" };
  }

  const textoRegra = String(req.texto || "");
  const atributosReq = req.atributos && typeof req.atributos === "object" ? req.atributos : {};
  const nivelMin = Number(req.nivel_min || 0);
  const periciasReq = Array.isArray(req.pericias) ? req.pericias : [];
  const profsReq = Array.isArray(req.proficiencias) ? req.proficiencias : [];
  const circuloReq = Number(req.circulo_magia || 0);
  const requerMagias = Boolean(req.requer_magias);
  const poderesReq = Array.isArray(req.poderes) ? req.poderes : [];

  const temAlgumReq =
    Object.keys(atributosReq).length > 0 ||
    nivelMin > 0 ||
    periciasReq.length > 0 ||
    profsReq.length > 0 ||
    circuloReq > 0 ||
    requerMagias ||
    poderesReq.length > 0;

  if (!temAlgumReq) {
    return { elegivel: true, faltando: [], textoRegra };
  }

  /** @type {string[]} */
  const faltando = [];

  // 1. Atributos mínimos
  for (const [atrKey, valMin] of Object.entries(atributosReq)) {
    const reqNum = Number(valMin);
    const atual = Number(ctxPersonagem.atributos?.[atrKey] ?? 0);
    if (atual < reqNum) {
      faltando.push(`${SIGLAS_ATRIBUTO[atrKey] || atrKey.toUpperCase()} ${reqNum}`);
    }
  }

  // 2. Nível mínimo (de personagem OU de classe específica citada no texto)
  if (nivelMin > 0) {
    const matchClasse = textoRegra.match(/n[ií]vel\s+de\s+([^,.;)]+)/i);
    let classeBruta = matchClasse ? matchClasse[1].trim() : "";
    if (classeBruta.includes(" e ")) {
      classeBruta = classeBruta.split(/\s+e\s+/i)[0].trim();
    }
    const classeNorm = normalizarNome(classeBruta);

    if (classeNorm && classeNorm !== "personagem") {
      const nivelClasse = Number(ctxPersonagem.niveisPorClasse?.[classeNorm] || 0);
      if (nivelClasse < nivelMin) {
        faltando.push(`${nivelMin}º nível de ${classeBruta}`);
      }
    } else {
      const nivelTotal = Number(ctxPersonagem.nivelTotal || 0);
      if (nivelTotal < nivelMin) {
        faltando.push(`${nivelMin}º nível de personagem`);
      }
    }
  }

  // 3. Perícias treinadas (respeita cláusula "ou" quando presente no texto)
  if (periciasReq.length > 0) {
    const treinadas = ctxPersonagem.periciasTreinadas instanceof Set
      ? ctxPersonagem.periciasTreinadas
      : new Set(ctxPersonagem.periciasTreinadas || []);
    const resolvidas = periciasReq.map(_resolverPericiaRequisito);
    const ehClausulaOu =
      resolvidas.length > 1 && /treinado\s+em[^,;]*\bou\b/i.test(textoRegra);

    if (ehClausulaOu) {
      const atendeAlguma = resolvidas.some((r) => treinadas.has(r.sigla));
      if (!atendeAlguma) {
        faltando.push(`Treinado em ${resolvidas.map((r) => r.label).join(" ou ")}`);
      }
    } else {
      for (const r of resolvidas) {
        if (!treinadas.has(r.sigla)) {
          faltando.push(`Treinado em ${r.label}`);
        }
      }
    }
  }

  // 4. Proficiências
  if (profsReq.length > 0) {
    const profsSet = ctxPersonagem.proficiencias instanceof Set
      ? ctxPersonagem.proficiencias
      : new Set((ctxPersonagem.proficiencias || []).map((p) => normalizarNome(p)));
    for (const prof of profsReq) {
      const pNorm = normalizarNome(prof);
      if (pNorm && !profsSet.has(pNorm)) {
        faltando.push(LABELS_PROFICIENCIA[pNorm] || `Proficiência: ${prof}`);
      }
    }
  }

  // 5. Magias / Círculo mínimo
  const circMax = Number(ctxPersonagem.circuloMagiaMax || 0);
  if (circuloReq > 0) {
    if (circMax < circuloReq) {
      faltando.push(`Magias de ${circuloReq}º círculo`);
    }
  } else if (requerMagias) {
    if (!ctxPersonagem.temMagias && circMax < 1) {
      faltando.push("Lançar magias");
    }
  }

  // 6. Poderes / Habilidades prévias (suporta cláusulas "A ou B", ex.: "Briga ou Estilo Desarmado")
  if (poderesReq.length > 0) {
    const poderesSet = ctxPersonagem.poderesNomes instanceof Set
      ? ctxPersonagem.poderesNomes
      : new Set((ctxPersonagem.poderesNomes || []).map((n) => normalizarNome(n)));
    for (const podReq of poderesReq) {
      const alternativas = String(podReq || "")
        .split(/\s+ou\s+/i)
        .map((a) => normalizarNome(a))
        .filter(Boolean);
      if (alternativas.length && !alternativas.some((reqNorm) => _possuiPoderNormalizado(poderesSet, reqNorm))) {
        faltando.push(podReq);
      }
    }
  }

  return {
    elegivel: faltando.length === 0,
    faltando,
    textoRegra,
  };
}

/**
 * Constrói o contexto de avaliação de pré-requisitos durante a Criação (Nível 1),
 * combinando atributos planejados, perícias marcadas, proficiências da classe,
 * capacidade de conjuração e poderes/habilidades já escolhidos no wizard.
 *
 * @param {any} actor - Ator do Foundry (ou mock compatível).
 * @param {Record<string, any>} estado - Estado atual do ParasitaWizardApp.
 * @param {Record<string, any>} catalogos - Catálogos carregados por `carregarCatalogos()`.
 * @param {{
 *   nome?: string,
 *   obrigatorias?: Array<{ sigla: string } | string>,
 *   habilidadesNv1?: string[],
 *   profArmas?: string[],
 *   profArmaduras?: string[],
 *   escolhasSelecionadasNomes?: string[],
 * } | null} [infoClasse] - Resumo da classe selecionada na criação.
 * @returns {ContextoPersonagem}
 */
export function construirContextoCriacao(actor, estado = {}, catalogos = {}, infoClasse = null) {
  const faixaEtaria = estado.faixaEtariaId
    ? FAIXAS_ETARIAS.find((f) => f.id === estado.faixaEtariaId) || null
    : null;
  const mashinAtrSet = new Set((estado.mashinAtributos || []).slice(0, 2));

  /** @type {Record<string, number>} */
  const atributos = {};
  for (const { key } of ATRIBUTOS_CHAVES) {
    const baseVal = estado.aplicarAtributos
      ? Number(estado.atributos?.[key] ?? 0)
      : Number(actor?.system?.atributos?.[key]?.value ?? actor?.system?.atributos?.[key]?.base ?? 0);
    const modIdade = Number(faixaEtaria?.mods?.[key] ?? 0);
    const modMashin = mashinAtrSet.has(key) ? 1 : 0;
    atributos[key] = baseVal + modIdade + modMashin;
  }

  /** @type {Record<string, number>} */
  const niveisPorClasse = {};
  const nomeClasse = infoClasse?.nome || "";
  if (nomeClasse) {
    const cNorm = normalizarNome(nomeClasse);
    if (cNorm) niveisPorClasse[cNorm] = 1;
    const catClasse = buscarClasseNoCatalogo(catalogos, nomeClasse);
    if (catClasse?.variante_de) {
      niveisPorClasse[normalizarNome(catClasse.variante_de)] = 1;
    }
  }

  /** @type {Set<string>} */
  const periciasTreinadas = new Set();
  for (const [sigla, dados] of Object.entries(actor?.system?.pericias || {})) {
    if (dados?.treinado) periciasTreinadas.add(sigla);
  }
  if (estado.marcarPericiasObrigatorias !== false && Array.isArray(infoClasse?.obrigatorias)) {
    for (const item of infoClasse.obrigatorias) {
      const sigla = typeof item === "string" ? item : item?.sigla;
      if (sigla) periciasTreinadas.add(sigla);
    }
  }
  for (const sigla of Object.values(estado.escolhasOu || {})) {
    if (sigla) periciasTreinadas.add(sigla);
  }
  for (const sigla of estado.periciasOpcionais || []) {
    if (sigla) periciasTreinadas.add(sigla);
  }
  for (const sigla of estado.periciasInteligencia || []) {
    if (sigla) periciasTreinadas.add(sigla);
  }
  for (const sigla of estado.racaPericiasLivres || []) {
    if (sigla) periciasTreinadas.add(sigla);
  }
  for (const sigla of estado.mashinPericias || []) {
    if (sigla) periciasTreinadas.add(sigla);
  }
  for (const perNome of estado.periciasOrigem || []) {
    const { sigla } = _resolverPericiaRequisito(perNome);
    if (sigla) periciasTreinadas.add(sigla);
  }

  /** @type {Set<string>} */
  const proficiencias = new Set();
  for (const p of actor?.system?.tracos?.profArmas?.value || []) {
    proficiencias.add(normalizarNome(p));
  }
  for (const p of actor?.system?.tracos?.profArmaduras?.value || []) {
    proficiencias.add(normalizarNome(p));
  }
  if (nomeClasse) {
    const catClasse = buscarClasseNoCatalogo(catalogos, nomeClasse);
    for (const p of infoClasse?.profArmas || catClasse?.proficiencias?.armas || []) {
      proficiencias.add(normalizarNome(p));
    }
    for (const p of infoClasse?.profArmaduras || catClasse?.proficiencias?.armaduras || []) {
      proficiencias.add(normalizarNome(p));
    }
  }

  let temMagias = false;
  let circuloMagiaMax = 0;
  if (nomeClasse) {
    const classeEsp = buscarClasseEspecial(catalogos, nomeClasse);
    if (classeEsp?.magias) {
      const { circuloMax } = calcularMagiasGanhasNoIntervalo(classeEsp.magias, 1, 1);
      temMagias = true;
      circuloMagiaMax = Math.max(circuloMagiaMax, circuloMax || 1);
    }
  }
  const actorItems = Array.from(actor?.items || []);
  if (
    (estado.magiasRaciaisUuids || []).length > 0 ||
    (estado.magiasClasseCriacaoUuids || []).length > 0 ||
    actorItems.some((i) => i.type === "magia")
  ) {
    temMagias = true;
    circuloMagiaMax = Math.max(circuloMagiaMax, 1);
  }

  /** @type {Set<string>} */
  const poderesNomes = new Set();
  for (const it of actorItems) {
    const n = normalizarNome(it?.name);
    if (n) poderesNomes.add(n);
  }
  for (const n of estado.poderesOrigem || []) {
    const norm = normalizarNome(n);
    if (norm) poderesNomes.add(norm);
  }
  for (const n of estado.poderesDivindade || []) {
    const norm = normalizarNome(n);
    if (norm) poderesNomes.add(norm);
  }
  for (const n of infoClasse?.habilidadesNv1 || []) {
    const norm = normalizarNome(n);
    if (norm && !norm.startsWith("poder de ")) poderesNomes.add(norm);
  }
  for (const n of infoClasse?.escolhasSelecionadasNomes || []) {
    const norm = normalizarNome(n);
    if (norm) poderesNomes.add(norm);
  }
  if (estado.duploFeericoHabilidadeNome) {
    const norm = normalizarNome(estado.duploFeericoHabilidadeNome);
    if (norm) poderesNomes.add(norm);
  }

  return {
    atributos,
    nivelTotal: 1,
    niveisPorClasse,
    periciasTreinadas,
    proficiencias,
    temMagias,
    circuloMagiaMax,
    poderesNomes,
  };
}

/**
 * Constrói o contexto de avaliação de pré-requisitos durante a Subida de Nível / Multiclasse,
 * considerando os níveis projetados no `previewSubida` e os poderes já selecionados no wizard.
 *
 * @param {any} actor - Ator do Foundry (ou mock compatível).
 * @param {{
 *   classeNome?: string,
 *   nivelDe?: number,
 *   nivelAte?: number,
 *   niveisLista?: Array<{ nivel: number, habilidades?: string[] }>
 * } | null} previewSubida - Projeção do intervalo de níveis a subir.
 * @param {string[]} [poderesSelecionadosNomes] - Nomes dos poderes/escolhas marcados na subida atual.
 * @param {Record<string, any>} [catalogos] - Catálogos carregados por `carregarCatalogos()`.
 * @returns {ContextoPersonagem}
 */
export function construirContextoSubida(
  actor,
  previewSubida = null,
  poderesSelecionadosNomes = [],
  catalogos = {}
) {
  /** @type {Record<string, number>} */
  const atributos = {};
  for (const { key } of ATRIBUTOS_CHAVES) {
    atributos[key] = Number(
      actor?.system?.atributos?.[key]?.value ??
        actor?.system?.atributos?.[key]?.total ??
        actor?.system?.atributos?.[key]?.base ??
        0
    );
  }

  const actorItems = Array.from(actor?.items || []);

  /** @type {Record<string, number>} */
  const niveisBasePorClasse = {};
  /** @type {Array<{ nome: string, norm: string, nivel: number }>} */
  const classesResumo = [];

  for (const it of actorItems) {
    if (it?.type !== "classe") continue;
    const norm = normalizarNome(it.name);
    if (!norm) continue;
    const nv = Number(it.system?.niveis || 1);
    niveisBasePorClasse[norm] = nv;
    classesResumo.push({ nome: it.name, norm, nivel: nv });
  }

  if (previewSubida?.classeNome) {
    const alvoNorm = normalizarNome(previewSubida.classeNome);
    const nivelAlvo = Number(previewSubida.nivelAte || 1);
    if (alvoNorm) {
      niveisBasePorClasse[alvoNorm] = Math.max(Number(niveisBasePorClasse[alvoNorm] || 0), nivelAlvo);
      const existente = classesResumo.find((c) => c.norm === alvoNorm);
      if (existente) {
        existente.nivel = niveisBasePorClasse[alvoNorm];
      } else {
        classesResumo.push({
          nome: previewSubida.classeNome,
          norm: alvoNorm,
          nivel: niveisBasePorClasse[alvoNorm],
        });
      }
    }
  }

  const nivelTotal = Object.values(niveisBasePorClasse).reduce((acc, nv) => acc + Number(nv || 0), 0);

  /** @type {Record<string, number>} */
  const niveisPorClasse = { ...niveisBasePorClasse };
  for (const cls of classesResumo) {
    const cat = buscarClasseNoCatalogo(catalogos, cls.nome);
    if (cat?.variante_de) {
      const varNorm = normalizarNome(cat.variante_de);
      if (varNorm) {
        niveisPorClasse[varNorm] = Math.max(Number(niveisPorClasse[varNorm] || 0), cls.nivel);
      }
    }
  }

  /** @type {Set<string>} */
  const periciasTreinadas = new Set();
  for (const [sigla, dados] of Object.entries(actor?.system?.pericias || {})) {
    if (dados?.treinado) periciasTreinadas.add(sigla);
  }

  /** @type {Set<string>} */
  const proficiencias = new Set();
  for (const p of actor?.system?.tracos?.profArmas?.value || []) {
    proficiencias.add(normalizarNome(p));
  }
  for (const p of actor?.system?.tracos?.profArmaduras?.value || []) {
    proficiencias.add(normalizarNome(p));
  }

  let temMagias = false;
  let circuloMagiaMax = 0;
  for (const it of actorItems) {
    if (it?.type === "magia") {
      temMagias = true;
      circuloMagiaMax = Math.max(circuloMagiaMax, Number(it.system?.circulo || 1));
    }
  }
  for (const cls of classesResumo) {
    const classeEsp = buscarClasseEspecial(catalogos, cls.nome);
    if (classeEsp?.magias) {
      const { circuloMax } = calcularMagiasGanhasNoIntervalo(classeEsp.magias, 1, cls.nivel);
      temMagias = true;
      circuloMagiaMax = Math.max(circuloMagiaMax, circuloMax || 1);
    }
  }

  /** @type {Set<string>} */
  const poderesNomes = new Set();
  for (const it of actorItems) {
    const n = normalizarNome(it?.name);
    if (n) poderesNomes.add(n);
  }
  for (const n of poderesSelecionadosNomes || []) {
    const norm = normalizarNome(n);
    if (norm) poderesNomes.add(norm);
  }
  for (const nvItem of previewSubida?.niveisLista || []) {
    for (const hab of nvItem.habilidades || []) {
      const norm = normalizarNome(hab);
      if (norm && !norm.startsWith("poder de ")) poderesNomes.add(norm);
    }
  }

  return {
    atributos,
    nivelTotal,
    niveisPorClasse,
    periciasTreinadas,
    proficiencias,
    temMagias,
    circuloMagiaMax,
    poderesNomes,
  };
}
