/**
 * ParasitaAleatório — Motor de Sugestão de Active Effects, Validação de Fichas/Ameaças,
 * Itens Superiores/Encantos, Hyperlinks @UUID e Verificação/Correção de Caminhos de Imagem.
 */

import { MAPA_PERICIAS_PT_PARA_SIGLA, normalizarNome } from "./catalog-loader.mjs";

let _cacheEfeitos = null;

function _baseDataUrl() {
  return new URL("../data/", import.meta.url).href;
}

export async function carregarCatalogoEfeitos(forcar = false) {
  if (_cacheEfeitos && !forcar) return _cacheEfeitos;
  const res = await fetch(`${_baseDataUrl()}chaves_efeitos_t20.json`).then((r) => r.json());
  _cacheEfeitos = res;
  return _cacheEfeitos;
}

export function limparHtmlParaTexto(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/[–—−]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export function gerarSlugArquivo(nome) {
  return String(nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function decodificarCaminhoSeguro(caminho) {
  try {
    return decodeURIComponent(String(caminho || ""));
  } catch {
    return String(caminho || "");
  }
}

const STOPWORDS_IMG = new Set(["da", "de", "do", "das", "dos", "e", "em", "na", "no", "a", "o", "as", "os", "para", "com", "por"]);

/**
 * Pontua e filtra caminhos de imagem (inclusive URL-encoded com `%20`, `%C3%A7`, etc.)
 * contra um termo de busca ou nome de documento, ordenando da maior similaridade para a menor.
 */
export function pontuarEFiltrarImagens(arquivos, termoBusca, { limite = 40 } = {}) {
  const termoDec = decodificarCaminhoSeguro(termoBusca).trim();
  const slugAlvo = gerarSlugArquivo(termoDec);
  if (!slugAlvo) return [];

  const tokensBrutos = slugAlvo.split("_").filter(Boolean);
  const palavras = tokensBrutos.filter((w) => w.length >= 2 && !STOPWORDS_IMG.has(w));
  const palavrasBusca = palavras.length ? palavras : tokensBrutos;

  const resultados = [];
  for (const arq of arquivos || []) {
    if (!/\.(webp|png|jpe?g|svg)$/i.test(arq)) continue;
    const dec = decodificarCaminhoSeguro(arq);
    const baseArq = dec.split("/").pop().replace(/\.[^/.]+$/, "");
    const slugArq = gerarSlugArquivo(baseArq);
    if (!slugArq) continue;

    let score = 0;
    let motivo = "";

    if (slugArq === slugAlvo) {
      score = 120;
      motivo = "Match exato";
    } else if (slugArq.includes(slugAlvo) || slugAlvo.includes(slugArq)) {
      score = 80;
      motivo = "Nome muito parecido";
    } else {
      const tokensArq = slugArq.split("_").filter(Boolean);
      let hitsExatos = 0;
      let hitsParciais = 0;
      for (const p of palavrasBusca) {
        if (tokensArq.includes(p)) {
          hitsExatos += 1;
        } else if (p.length >= 3 && (slugArq.includes(p) || tokensArq.some((t) => t.length >= 3 && (t.startsWith(p) || p.startsWith(t))))) {
          hitsParciais += 1;
        }
      }
      const totalHits = hitsExatos + hitsParciais;
      if (totalHits === 0) continue;
      score = hitsExatos * 25 + hitsParciais * 12;
      if (totalHits === palavrasBusca.length && palavrasBusca.length >= 2) {
        score += 30;
        motivo = "Todas as palavras encontradas";
      } else {
        motivo = `Match parecido (${totalHits}/${palavrasBusca.length} termos)`;
      }
    }

    resultados.push({
      caminho: arq,
      caminhoLegivel: dec,
      motivo,
      score,
    });
  }

  resultados.sort((a, b) => b.score - a.score || a.caminhoLegivel.localeCompare(b.caminhoLegivel, "pt-BR"));
  return resultados.slice(0, limite);
}

export function formatarHyperlinkUUID(uuid, nome) {
  return `@UUID[${uuid}]{${nome}}`;
}

const MAPA_ATRIBUTOS_PT = {
  forca: "for",
  destreza: "des",
  constituicao: "con",
  inteligencia: "int",
  sabedoria: "sab",
  carisma: "car",
};

const MAPA_RESISTENCIAS_PT = {
  acido: "acido",
  corte: "corte",
  eletricidade: "eletricidade",
  fogo: "fogo",
  frio: "frio",
  impacto: "impacto",
  luz: "luz",
  perfuracao: "perfuracao",
  psiquico: "psiquico",
  trevas: "trevas",
  veneno: "veneno",
};

/**
 * Extrai sugestões determinísticas de Active Effects (`{ key, mode, value, origem }`)
 * a partir do texto da descrição e de `flags["t20-automatized"].efeitos_sugeridos`.
 */
export function sugerirChangesDeTexto(textoHtml, flagsAutomatized = null) {
  const texto = limparHtmlParaTexto(textoHtml);
  const norm = normalizarNome(texto);
  const sugestoes = [];
  const vistos = new Set();

  const addSug = (key, value, mode = 2, origem = "Texto") => {
    const valLimpo = String(value).replace(",", ".").replace(/^\+/, "").trim();
    const sig = `${key}|${mode}|${valLimpo}`;
    if (!key || !valLimpo || vistos.has(sig)) return;
    vistos.add(sig);
    sugestoes.push({ key, mode, value: valLimpo, origem });
  };

  // 1. Defesa: "+2 na Defesa" ou "-2 na Defesa"
  for (const m of norm.matchAll(/([+-]\d+)\s+(?:na|em)\s+defesa\b/g)) {
    addSug("system.attributes.defesa.bonus", m[1], 2, "Descrição");
  }

  // 2. PV / PM temporários
  for (const m of norm.matchAll(/([+-]\d+)\s+pv\s+temporarios?\b/g)) {
    addSug("system.attributes.pv.temp", m[1], 2, "Descrição");
  }
  for (const m of norm.matchAll(/([+-]\d+)\s+pm\s+temporarios?\b/g)) {
    addSug("system.attributes.pm.temp", m[1], 2, "Descrição");
  }

  // 3. Testes de resistência
  for (const m of norm.matchAll(/([+-]\d+)\s+em\s+testes?\s+de\s+resistencia\b/g)) {
    addSug("system.modificadores.pericias.resistencia", m[1], 2, "Descrição");
  }

  // 4. Ataque / Dano (corpo a corpo, à distância, magias)
  for (const m of norm.matchAll(/([+-]\d+)\s+em\s+(?:testes?\s+de\s+)?ataques?\s+corpo\s+a\s+corpo\b/g)) {
    addSug("system.modificadores.ataque.cac", m[1], 2, "Descrição");
  }
  for (const m of norm.matchAll(/([+-]\d+)\s+em\s+(?:testes?\s+de\s+)?ataques?\s+a\s+distancia\b/g)) {
    addSug("system.modificadores.ataque.ad", m[1], 2, "Descrição");
  }
  for (const m of norm.matchAll(/([+-]\d+)\s+em\s+rolagens?\s+de\s+dano\s+corpo\s+a\s+corpo\b/g)) {
    addSug("system.modificadores.dano.cac", m[1], 2, "Descrição");
  }
  for (const m of norm.matchAll(/([+-]\d+)\s+em\s+rolagens?\s+de\s+dano\s+a\s+distancia\b/g)) {
    addSug("system.modificadores.dano.ad", m[1], 2, "Descrição");
  }
  for (const m of norm.matchAll(/([+-]\d+)\s+em\s+rolagens?\s+de\s+dano\s+de\s+magias?\b/g)) {
    addSug("system.modificadores.dano.mag", m[1], 2, "Descrição");
  }

  // 5. Deslocamento: "+1,5m no deslocamento" ou "-3m no deslocamento"
  for (const m of norm.matchAll(/([+-]\d+(?:[.,]\d+)?)\s*m\s+(?:no|em|de)\s+deslocamento\b/g)) {
    addSug("system.attributes.movement.walk", m[1], 2, "Descrição");
  }

  // 6. Redução de Dano (RD X)
  for (const m of norm.matchAll(/\brd\s+(\d+)\b/g)) {
    addSug("system.tracos.resistencias.dano.value", m[1], 2, "Descrição");
  }

  // 7. Resistência elemental / física (ex.: "Resistência a fogo 10" ou "Resistência a veneno +5")
  for (const [pt, chaveRes] of Object.entries(MAPA_RESISTENCIAS_PT)) {
    const rx = new RegExp(`resistencia\\s+a\\s+${pt}\\s+\\+?(\\d+)\\b`, "g");
    for (const m of norm.matchAll(rx)) {
      addSug(`system.tracos.resistencias.${chaveRes}.value`, m[1], 2, "Descrição");
    }
  }

  // 8. Perícias específicas (ex.: "+2 em Percepção", "-5 em Diplomacia", "+2 em testes de Vontade")
  for (const [nomePt, sigla] of Object.entries(MAPA_PERICIAS_PT_PARA_SIGLA)) {
    if (nomePt.startsWith("oficio ")) continue;
    const rx = new RegExp(`([+-]\\d+)\\s+em\\s+(?:testes?\\s+de\\s+)?${nomePt}\\b`, "g");
    for (const m of norm.matchAll(rx)) {
      addSug(`system.pericias.${sigla}.bonus`, m[1], 2, "Descrição");
    }
  }

  // 9. Atributos específicos (ex.: "+2 em Força", "-1 em Constituição")
  for (const [nomePt, sigla] of Object.entries(MAPA_ATRIBUTOS_PT)) {
    const rx = new RegExp(`([+-]\\d+)\\s+(?:em|de)\\s+${nomePt}\\b`, "g");
    for (const m of norm.matchAll(rx)) {
      addSug(`system.atributos.${sigla}.value`, m[1], 2, "Descrição");
    }
  }

  // 10. Flags geradas pelo pipeline (`flags["t20-automatized"].efeitos_sugeridos`)
  const chavesItemValidas = new Set(["ataque", "dano", "cd", "passos", "criticoM", "criticoX", "execucao", "alvo", "area", "resistencia", "pericias"]);
  const efPipe = flagsAutomatized?.efeitos_sugeridos || [];
  for (const ef of efPipe) {
    const chave = String(ef?.chave || "").trim();
    const val = String(ef?.valor || "").trim();
    if ((chave.startsWith("system.") || chavesItemValidas.has(chave)) && val) {
      const modo = ef.modo === "override" ? 5 : 2;
      addSug(chave, val, modo, "Pipeline IA");
    }
  }

  return sugestoes;
}

/**
 * Valida um ActiveEffect individual contra as chaves conhecidas do sistema tormenta20.
 */
export function validarActiveEffect(effect, chavesValidasSet = new Set(), tipoPai = "") {
  const problemas = [];
  const nome = effect?.name || "(Sem nome)";

  const ehOnuse = Boolean(effect?.system?.onuse ?? effect?.flags?.tormenta20?.onuse);

  if (effect?.disabled && !ehOnuse) {
    problemas.push({
      nivel: "aviso",
      origem: nome,
      mensagem: "Efeito está Suspenso (Effect Suspended = true) e não será aplicado até ser ativado.",
    });
  }

  // Suporte nativo Foundry v14 (`effect.system.changes` com `type`) + fallback v12/v13 (`effect.changes` com `mode`)
  const changes = Array.isArray(effect?.system?.changes) && effect.system.changes.length
    ? effect.system.changes
    : Array.isArray(effect?.changes)
      ? effect.changes
      : [];
  const temCustoOnuse = ehOnuse && Boolean(
    String(effect?.system?.abilityUse?.custo ?? effect?.flags?.tormenta20?.custo ?? "").trim()
  );
  if (!changes.length && !temCustoOnuse) {
    problemas.push({
      nivel: "aviso",
      origem: nome,
      mensagem: "Nenhuma alteração (Change) configurada neste Active Effect.",
    });
  }

  const chavesConjuntoTexto = new Set([
    "system.tracos.ic.value",
    "system.tracos.idiomas.value",
    "system.tracos.profArmas.value",
    "system.tracos.profArmaduras.value",
    "system.tracos.sentidos.value",
  ]);
  const chavesVistas = new Set();
  for (const ch of changes) {
    const key = String(ch?.key || "").trim();
    const val = String(ch?.value ?? "").trim();
    const tipoStr = String(ch?.type || "").toLowerCase();
    const mode = tipoStr === "add" ? 2 : tipoStr === "override" ? 5 : tipoStr === "custom" ? 0 : Number(ch?.mode ?? 2);

    if (!key) {
      problemas.push({ nivel: "erro", origem: nome, mensagem: "Existe uma linha de Change com Attribute Key vazia." });
      continue;
    }
    if (chavesValidasSet.size && !chavesValidasSet.has(key) && key.startsWith("system.")) {
      problemas.push({
        nivel: "aviso",
        origem: nome,
        mensagem: `Chave '${key}' não está no catálogo padrão do tormenta20 (verifique possível erro de grafia).`,
      });
    }
    if (chavesVistas.has(key) && !chavesConjuntoTexto.has(key)) {
      problemas.push({ nivel: "aviso", origem: nome, mensagem: `Chave duplicada no mesmo efeito: '${key}'.` });
    }
    chavesVistas.add(key);

    if (!val) {
      problemas.push({ nivel: "erro", origem: nome, mensagem: `Valor vazio para a chave '${key}'.` });
    } else if (
      mode === 2 &&
      !chavesConjuntoTexto.has(key) &&
      !/^([+-]?\d+(?:d\d+)?(?:[.,]\d+)?|[+-]?\d+d\d+(?:[+-]\d+)?|@.+)$/i.test(val)
    ) {
      problemas.push({
        nivel: "aviso",
        origem: nome,
        mensagem: `Valor '${val}' em modo Add para '${key}' pode não ser numérico/fórmula válida.`,
      });
    }
  }

  if (tipoPai === "equipamento" && effect?.transfer === false && !ehOnuse) {
    problemas.push({
      nivel: "aviso",
      origem: nome,
      mensagem: "Equipamento com 'Apply Effect to Actor' (transfer) desmarcado — se for bônus passivo, marque transfer.",
    });
  }
  if (tipoPai === "consumivel" && effect?.transfer === true) {
    problemas.push({
      nivel: "aviso",
      origem: nome,
      mensagem: "Consumível com 'Apply Effect to Actor' (transfer) marcado — consumíveis normalmente usam Efeito de Uso (transfer=false).",
    });
  }

  return problemas;
}

/**
 * Valida qualquer documento do Foundry (Item, Ameaça/NPC, ActiveEffect ou JournalEntry).
 */
export function validarDocumentoT20(doc, chavesValidasSet = new Set()) {
  const problemas = [];
  if (!doc) return problemas;

  if (doc.pack) {
    problemas.push({
      nivel: "info",
      origem: "Compêndio",
      mensagem: `Documento aberto do compêndio '${doc.pack}' (somente leitura). Clique em Import para editar/salvar.`,
    });
  }

  const docName = doc.documentName || (doc.changes ? "ActiveEffect" : "Item");

  if (docName === "ActiveEffect") {
    const tipoPai = doc.parent?.type || "";
    problemas.push(...validarActiveEffect(doc, chavesValidasSet, tipoPai));
    return problemas;
  }

  // Checagem de imagem
  const img = String(doc.img || "");
  if (!img || img.includes("icons/svg/")) {
    problemas.push({
      nivel: "aviso",
      origem: "Imagem",
      mensagem: `Ícone genérico ou ausente (${img || "vazio"}). Use a aba 'Imagem & Validação' para corrigir.`,
    });
  }

  if (docName === "Item") {
    const desc = limparHtmlParaTexto(doc.system?.description?.value || "");
    if (!desc) {
      problemas.push({ nivel: "aviso", origem: "Descrição", mensagem: "Descrição principal do item está vazia." });
    }
    if (["equipamento", "consumivel", "arma"].includes(doc.type)) {
      if (doc.system?.preco === undefined || doc.system?.preco === null) {
        problemas.push({ nivel: "aviso", origem: "Preço", mensagem: "Preço não definido." });
      }
      if (doc.system?.espacos === undefined || doc.system?.espacos === null) {
        problemas.push({ nivel: "aviso", origem: "Espaços", mensagem: "Espaços ocupados não definido." });
      }
    }
    for (const ef of doc.effects || []) {
      problemas.push(...validarActiveEffect(ef, chavesValidasSet, doc.type));
    }
  } else if (docName === "Actor") {
    // Validação específica para Ameaças (NPCs)
    const attrs = doc.system?.attributes || {};
    if (doc.type === "npc") {
      if (!attrs.nd && attrs.nd !== 0) {
        problemas.push({ nivel: "aviso", origem: "Ameaça", mensagem: "ND (Nível de Desafio) não definido." });
      }
      if (Number(attrs.pv?.max || 0) <= 0) {
        problemas.push({ nivel: "erro", origem: "Ameaça", mensagem: "PV máximo da ameaça está zerado." });
      }
      if (Number(attrs.defesa?.base || attrs.defesa?.value || 0) <= 0) {
        problemas.push({ nivel: "aviso", origem: "Ameaça", mensagem: "Defesa base da ameaça está zerada." });
      }
      const tokenImg = String(doc.prototypeToken?.texture?.src || "");
      if (!tokenImg || tokenImg.includes("icons/svg/")) {
        problemas.push({ nivel: "aviso", origem: "Token", mensagem: "Imagem do Prototype Token está genérica ou ausente." });
      }
      const ataques = (doc.items || []).filter((i) => i.type === "arma" || i.type === "ataque");
      if (!ataques.length) {
        problemas.push({ nivel: "aviso", origem: "Combate", mensagem: "Ameaça não possui armas/ataques cadastrados." });
      }
    }
    for (const ef of doc.effects || []) {
      problemas.push(...validarActiveEffect(ef, chavesValidasSet, doc.type));
    }
  }

  return problemas;
}

/**
 * Gera caminhos candidatos para corrigir imagens quebradas, renomeadas ou geradas antes da padronização.
 */
export function gerarCandidatosImagem(caminhoAtual, nomeDoc) {
  const candidatos = [];
  const vistos = new Set();
  const add = (p) => {
    const limpo = String(p || "").replace(/\\/g, "/").trim();
    if (limpo && limpo !== caminhoAtual && !vistos.has(limpo)) {
      vistos.add(limpo);
      candidatos.push(limpo);
    }
  };

  const exts = [".webp", ".png", ".jpg", ".jpeg"];
  const slug = gerarSlugArquivo(nomeDoc);

  // 1. Mesmo diretório trocando extensão (.png / .jpg / .jpeg / .webp)
  if (caminhoAtual && caminhoAtual.includes(".")) {
    const semExt = caminhoAtual.replace(/\.[^/.]+$/, "");
    for (const ext of exts) add(`${semExt}${ext}`);
    const dir = caminhoAtual.includes("/") ? caminhoAtual.slice(0, caminhoAtual.lastIndexOf("/")) : "";
    if (dir && slug) {
      for (const ext of exts) add(`${dir}/${slug}${ext}`);
    }
  }

  // 2. Caminho padronizado do módulo t20-extras
  if (slug) {
    for (const ext of exts) add(`modules/t20-extras/img/Icones/${slug}${ext}`);
  }

  return candidatos;
}

export function calcularCustoSuperioresEncantos(qtdMelhorias, qtdEncantos, catalogo) {
  const m = Math.max(0, Math.min(4, Number(qtdMelhorias || 0)));
  const e = Math.max(0, Math.min(3, Number(qtdEncantos || 0)));
  const custoMelhorias = Number(catalogo?.regras_superiores?.custos_por_qtd?.[String(m)] || 0);
  const cdOficio = Number(catalogo?.regras_superiores?.cd_oficio_por_qtd?.[String(m)] || 0);
  const custoEncantos = Number(catalogo?.regras_encantos?.custos_por_qtd?.[String(e)] || 0);
  return {
    qtdMelhorias: m,
    qtdEncantos: e,
    custoMelhorias,
    cdOficio,
    custoEncantos,
    custoTotalAdicional: custoMelhorias + custoEncantos,
  };
}
