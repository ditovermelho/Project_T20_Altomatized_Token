/**
 * ParasitaAleatório — Motor de Rolagem & Configurador de Tesouros (Tormenta 20 Jogo do Ano, Cap. 8)
 *
 * - Suporta todas as Tabelas 8-1 a 8-15 + Catálogo Completo (Base + Heróis + Ameaças + Deuses + t20-extras + Mundo)
 * - Suporta Regra Oficial de Fabricação de Poções (T20 p. 333: T$ 30 × PM², CD 20 + PM)
 * - Configurador interativo: permite escolher OU rolar Item Base, Melhorias (0–4) e Encantos (0–3)
 * - Monta itens prontos para ficha com Active Effects (Foundry VTT v14 `type: "base"`, `system.changes[]`)
 * - Respeita `fontesCompendiosModo`, `fontesCompendiosLista` e `incluirItensMundo`
 */

import {
  MODULE_ID,
  carregarIndicesCompendios,
  obterConfiguracaoFontes,
  resolverPacksPermitidos,
} from "./catalog-loader.mjs";
import { escapeHtml } from "./ui-helpers.mjs";

let _cacheCatalogoTesouros = null;

export function normalizarTexto(txt) {
  return String(txt || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export const NDS_OFICIAIS = [
  "1/4", "1/2", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10",
  "11", "12", "13", "14", "15", "16", "17", "18", "19", "20",
];

export const TIPOS_TESOURO = [
  { id: "padrao", label: "Padrão" },
  { id: "metade", label: "Metade (dinheiro ÷ 2)" },
  { id: "dobro", label: "Dobro (2× em cada coluna)" },
  { id: "nenhum", label: "Nenhum" },
];

export const CATEGORIAS_ITEM_CONFIG = [
  { id: "arma", label: "Arma" },
  { id: "armadura", label: "Armadura / Escudo" },
  { id: "esoterico", label: "Esotérico" },
  { id: "diverso", label: "Item Diverso / Equipamento" },
  { id: "pocao", label: "Poção (Tabela 8-12)" },
  { id: "pocao_fabricada", label: "Poção Fabricada (Regra de Magia)" },
  { id: "acessorio", label: "Acessório / Item Mágico Específico" },
];

export async function carregarCatalogoTesouros() {
  if (_cacheCatalogoTesouros) return _cacheCatalogoTesouros;
  const url = new URL("../data/tesouros.json", import.meta.url).href;
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Falha ao carregar catálogo de tesouros (${resp.status}): ${url}`);
  }
  _cacheCatalogoTesouros = await resp.json();
  return _cacheCatalogoTesouros;
}

export function rolarDado(faces, rng = Math.random) {
  return Math.floor(rng() * faces) + 1;
}

export function rolarFormulaDados(formula, rng = Math.random) {
  const limpa = String(formula || "")
    .replace(/\./g, "")
    .replace(/[xX×]/g, "*")
    .replace(/\s+/g, "");

  const m = limpa.match(/^(\d+)d(\d+)([+-]\d+)?(?:\*(\d+))?$/i);
  if (!m) {
    const num = Number(limpa);
    return { total: Number.isFinite(num) ? num : 0, detalhe: limpa };
  }
  const qtd = Number(m[1]);
  const faces = Number(m[2]);
  const mod = m[3] ? Number(m[3]) : 0;
  const mult = m[4] ? Number(m[4]) : 1;

  const dados = [];
  let soma = 0;
  for (let i = 0; i < qtd; i++) {
    const r = rolarDado(faces, rng);
    dados.push(r);
    soma += r;
  }
  const base = soma + mod;
  const total = base * mult;
  const detalhe = `[${dados.join("+")}]${mod ? (mod > 0 ? `+${mod}` : `${mod}`) : ""}${mult > 1 ? ` × ${mult}` : ""} = ${total}`;
  return { total, detalhe };
}

export function buscarNaTabelaD100(tabela, roll) {
  const r = Math.max(1, Math.min(100, Math.floor(roll)));
  return tabela.find((e) => r >= e.min && r <= e.max) || tabela[tabela.length - 1] || null;
}

export function buscarRiquezaNaTabela82(tabela82, grau, roll) {
  const r = Math.max(1, Math.min(100, Math.floor(roll)));
  const chave = grau === "maior" ? "maior" : grau === "media" ? "media" : "menor";
  return (
    tabela82.find((e) => Array.isArray(e[chave]) && r >= e[chave][0] && r <= e[chave][1]) ||
    tabela82.find((e) => Array.isArray(e[chave])) ||
    null
  );
}

/**
 * Regra oficial de fabricação de poções/óleos/granadas (T20 Jogo do Ano, Cap. 8, p. 333):
 * Preço = T$ 30 × (PM²), mínimo 1 PM; CD = 20 + PM; Espaços = 0,5.
 */
export function calcularPocaoPorRegra(pm = 1, formato = "Poção") {
  const pmValido = Math.max(1, Math.floor(Number(pm) || 1));
  const preco = 30 * pmValido * pmValido;
  const cd = 20 + pmValido;
  return {
    pm: pmValido,
    formato: formato || "Poção",
    preco,
    cd,
    espacos: 0.5,
  };
}

export function detectarConfigTesouroDoAtor(actor) {
  const ndBruto = String(actor?.system?.attributes?.nd ?? "1").trim();
  let nd = "1";
  if (ndBruto === "0.25" || ndBruto === "1/4") nd = "1/4";
  else if (ndBruto === "0.5" || ndBruto === "1/2") nd = "1/2";
  else {
    const n = Math.max(1, Math.min(20, Math.round(Number(ndBruto) || 1)));
    nd = String(n);
  }

  const textoTesouro = normalizarTexto(actor?.system?.detalhes?.tesouro || "padrao");
  let tipoTesouro = "padrao";
  if (textoTesouro.includes("nenhum") || textoTesouro === "-" || textoTesouro === "—") {
    tipoTesouro = "nenhum";
  } else if (textoTesouro.includes("dobro")) {
    tipoTesouro = "dobro";
  } else if (textoTesouro.includes("metade")) {
    tipoTesouro = "metade";
  }

  return {
    nd,
    tipoTesouro,
    textoOriginal: String(actor?.system?.detalhes?.tesouro || "Padrão"),
  };
}

/**
 * Monta pools completos unindo Tabelas do Livro Básico + Catálogo Completo (`tesouros.json` / `chaves_efeitos_t20.json`)
 * + todos os itens reais dos Compêndios configurados + Itens do Mundo (se habilitado).
 */
export function construirPoolsCompletosTesouro(catalogo, indicesCompendios = null) {
  const dedup = (lista) => {
    const mapa = new Map();
    for (const item of lista) {
      const nome = String(item.nome || item.name || "").trim();
      if (!nome) continue;
      const chave = normalizarTexto(nome);
      if (!mapa.has(chave)) {
        mapa.set(chave, {
          nome,
          uuid: item.uuid || "",
          origem: item.origem || "Básico",
          preco: Number(item.preco || 0),
          tipo: item.tipo || "",
          circulo: Number(item.circulo || 0),
          efeito: item.efeito || "",
          changes: item.changes || [],
        });
      } else if (item.uuid && !mapa.get(chave).uuid) {
        // Prioriza a entrada com UUID real do compêndio/Mundo
        mapa.get(chave).uuid = item.uuid;
        mapa.get(chave).origem = item.origem || mapa.get(chave).origem;
      }
    }
    return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  };

  const equipsIdx = indicesCompendios?.equipamentos || [];
  const magicosIdx = indicesCompendios?.itensMagicos || [];
  const pocoesIdx = indicesCompendios?.pocoes || [];
  const magiasIdx = indicesCompendios?.magias || [];

  const armasComp = equipsIdx.filter((e) => e.type === "arma");
  const armadurasComp = equipsIdx.filter(
    (e) =>
      e.type === "equipamento" &&
      ["leve", "pesada", "escudo", "armadura"].some((k) =>
        normalizarTexto(`${e.subtipo} ${e.proficiencia}`).includes(k)
      )
  );
  const esotericosComp = equipsIdx.filter(
    (e) =>
      e.type === "equipamento" &&
      normalizarTexto(`${e.subtipo} ${e.folderName}`).includes("esoteric")
  );
  const diversosComp = equipsIdx.filter(
    (e) => e.type === "consumivel" || e.type === "equipamento" || e.type === "tesouro"
  );

  const armas = dedup([
    ...(catalogo?.tabela_8_4_equipamentos?.arma || []),
    ...armasComp,
  ]);

  const armaduras = dedup([
    ...(catalogo?.tabela_8_4_equipamentos?.armadura || []),
    ...armadurasComp,
  ]);

  const esotericos = dedup([
    ...(catalogo?.tabela_8_4_equipamentos?.esoterico || []),
    ...esotericosComp,
  ]);

  const diversos = dedup([
    ...(catalogo?.tabela_8_3_diversos || []),
    ...diversosComp,
  ]);

  const pocoes = dedup([
    ...(catalogo?.pocoes || []),
    ...pocoesIdx,
  ]);

  const magias = dedup(
    magiasIdx.map((m) => ({
      nome: m.name,
      uuid: m.uuid,
      origem: m.origem,
      circulo: m.circulo || 1,
    }))
  );

  const acessorios = dedup([
    ...(catalogo?.acessorios_menores || []).map((a) => ({ ...a, origem: "Menor" })),
    ...(catalogo?.acessorios_medios || []).map((a) => ({ ...a, origem: "Médio" })),
    ...(catalogo?.acessorios_maiores || []).map((a) => ({ ...a, origem: "Maior" })),
    ...(catalogo?.armas_especificas || []).map((a) => ({ ...a, origem: "Arma Específica" })),
    ...(catalogo?.armaduras_especificas || []).map((a) => ({ ...a, origem: "Armadura Específica" })),
    ...(catalogo?.catalogo_completo?.acessorios_especificos_extras || []),
    ...magicosIdx,
  ]);

  // Melhorias + Materiais Especiais (72+ do catálogo completo + Tabela 8-5)
  const melhoriasTodas = dedup([
    ...(catalogo?.catalogo_completo?.melhorias || []),
    ...(catalogo?.tabela_8_5_melhorias?.arma || []).filter((m) => !m.eh_material_especial).map((m) => ({ ...m, tipo: "arma" })),
    ...(catalogo?.tabela_8_5_melhorias?.armadura || []).filter((m) => !m.eh_material_especial).map((m) => ({ ...m, tipo: "armadura" })),
    ...(catalogo?.tabela_8_5_melhorias?.esoterico || []).filter((m) => !m.eh_material_especial).map((m) => ({ ...m, tipo: "esoterico" })),
    ...(catalogo?.tabela_8_5_melhorias?.materiais_especiais_1d6 || []).map((m) => ({
      nome: `Material especial (${m.nome})`,
      tipo: "material",
    })),
  ]);

  // Encantos (92+ do catálogo completo + Tabelas 8-8 e 8-10)
  const encantosTodos = dedup([
    ...(catalogo?.catalogo_completo?.encantos || []),
    ...(catalogo?.encantos_armas || []).filter((e) => !normalizarTexto(e.nome).includes("especifica")).map((e) => ({ ...e, tipo: "arma" })),
    ...(catalogo?.encantos_armaduras || []).filter((e) => !normalizarTexto(e.nome).includes("especifico")).map((e) => ({ ...e, tipo: "armadura" })),
  ]);

  return {
    arma: armas,
    armadura: armaduras,
    esoterico: esotericos,
    diverso: diversos,
    pocao: pocoes,
    magias,
    acessorio: acessorios,
    melhorias: melhoriasTodas,
    encantos: encantosTodos,
  };
}

/**
 * Detecta restrição explícita de subtipo no nome da melhoria/material (ex.:
 * "Material Especial: Casco de Monstro — Arma (Ameacas de Arton)",
 * "Material Especial: Casco de Monstro — Armadura Leve/Escudo",
 * "Material Especial: Casco de Monstro — Armadura Pesada",
 * "Material Especial: Casco de Monstro — Esotérico").
 */
export function detectarSubtipoNoNomeModificador(nome) {
  const n = normalizarTexto(nome);
  const m = n.match(/(?:—|–|\s-\s)\s*([^(]+)/);
  if (!m) return null;
  const seg = m[1].trim();
  if (seg.includes("esoteric")) return "esoterico";
  if (seg.includes("armadura") || seg.includes("escudo")) return "armadura";
  if (seg.includes("acessor")) return "acessorio";
  if (seg.includes("arma")) return "arma";
  return null;
}

export function filtrarOpcoesPorTipo(lista, tipoAlvo) {
  if (!tipoAlvo || tipoAlvo === "todos" || tipoAlvo === "diverso") return lista;
  const alvo = normalizarTexto(tipoAlvo);
  return lista.filter((entry) => {
    const t = normalizarTexto(entry.tipo || "");
    if (!t) return false;

    // Respeita restrição explícita "<nome> — <tipo>" (ex.: Materiais do Ameaças de Arton)
    const subNoNome = detectarSubtipoNoNomeModificador(entry.nome || entry.name || "");
    if (subNoNome) {
      return subNoNome === alvo;
    }

    if (t === "geral" || t === "todos") return true;
    if (t === "material") return ["arma", "armadura", "esoterico"].includes(alvo);
    if (alvo === "arma") return t === "arma";
    if (alvo === "armadura") return t === "armadura" || t === "escudo" || t.includes("armadura") || t.includes("escudo");
    if (alvo === "esoterico") return t === "esoterico" || t.includes("esoteric");
    if (alvo === "acessorio") return t === "acessorio" || t.includes("acessor");
    return t === alvo;
  });
}

export function atualizarNomeExibicaoItem(item) {
  if (!item) return item;
  const mel = (item.melhorias || []).filter(Boolean);
  const enc = (item.encantos || []).filter(Boolean);

  if (item.subcategoria === "pocao_fabricada") {
    const calc = calcularPocaoPorRegra(item.pocaoPm || 1, item.pocaoFormato || "Poção");
    item.preco = calc.preco;
    item.pocaoCd = calc.cd;
    item.nomeExibicao = `${calc.formato}: ${item.nomeBase || "Magia"} (${calc.pm} PM · T$ ${calc.preco})`;
    return item;
  }

  let nome = item.nomeBase || "Item";
  if (item.subcategoria === "pocao" && !normalizarTexto(nome).startsWith("pocao")) {
    nome = `Poção: ${nome}`;
  }
  if (mel.length) nome += ` [${mel.join(", ")}]`;
  if (enc.length) nome += ` {${enc.join(", ")}}`;
  item.nomeExibicao = nome;
  return item;
}

export function criarItemConfigManual(subcategoria = "arma") {
  const item = {
    id: `it_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
    categoria: subcategoria === "pocao" || subcategoria === "pocao_fabricada" ? "pocao" : subcategoria === "acessorio" ? "magico" : "equipamento",
    subcategoria,
    nomeBase: "",
    nomeExibicao: "Novo Item",
    preco: 0,
    pocaoPm: 1,
    pocaoFormato: "Poção",
    pocaoCd: 21,
    melhorias: [],
    encantos: [],
    detalhe: "Configurado manualmente",
  };
  return atualizarNomeExibicaoItem(item);
}

function rolarTipoEquipamento(escolha2D, rng) {
  const mapTipo = (d) => (d <= 3 ? "arma" : d <= 5 ? "armadura" : "esoterico");
  const d1 = rolarDado(6, rng);
  if (!escolha2D) {
    return { tipo: mapTipo(d1), nota: `1d6=${d1}` };
  }
  const d2 = rolarDado(6, rng);
  const t1 = mapTipo(d1);
  const t2 = mapTipo(d2);
  return { tipo: t1, nota: `2d6=(${d1}:${t1}, ${d2}:${t2}) → ${t1}` };
}

function rolarTipoMagico(escolha2D, rng) {
  const mapTipo = (d) => (d <= 2 ? "arma" : d === 3 ? "armadura" : "acessorio");
  const d1 = rolarDado(6, rng);
  if (!escolha2D) {
    return { tipo: mapTipo(d1), nota: `1d6=${d1}` };
  }
  const d2 = rolarDado(6, rng);
  const t1 = mapTipo(d1);
  const t2 = mapTipo(d2);
  return { tipo: t1, nota: `2d6=(${d1}:${t1}, ${d2}:${t2}) → ${t1}` };
}

export function rolarMelhorias(catalogo, tipoEquip, qtdMelhorias, rng = Math.random, poolCompleto = null) {
  if (Array.isArray(poolCompleto) && poolCompleto.length > 0) {
    const compativeis = filtrarOpcoesPorTipo(poolCompleto, tipoEquip);
    const escolhidas = [];
    const vistos = new Set();
    let tent = 0;
    while (escolhidas.length < qtdMelhorias && tent < 40 && compativeis.length > 0) {
      tent++;
      const pick = compativeis[Math.floor(rng() * compativeis.length)];
      const ehMaterial = normalizarTexto(pick.tipo || "") === "material" || normalizarTexto(pick.nome).startsWith("material especial");
      if (ehMaterial) {
        if (vistos.has("__MATERIAL__")) continue;
        vistos.add("__MATERIAL__");
      }
      const norm = normalizarTexto(pick.nome);
      if (vistos.has(norm)) continue;
      vistos.add(norm);
      escolhidas.push(pick.nome);
    }
    return escolhidas;
  }

  const tab = catalogo.tabela_8_5_melhorias?.[tipoEquip] || [];
  const materiais = catalogo.tabela_8_5_melhorias?.materiais_especiais_1d6 || [];
  const escolhidas = [];
  const nomesVistos = new Set();
  let tentativas = 0;

  while (escolhidas.length < qtdMelhorias && tentativas < 30) {
    tentativas++;
    const r = rolarDado(100, rng);
    const hit = buscarNaTabelaD100(tab, r);
    if (!hit) break;
    let label = hit.nome;
    if (hit.eh_material_especial) {
      if (nomesVistos.has("__MATERIAL__")) continue;
      nomesVistos.add("__MATERIAL__");
      const d6 = rolarDado(6, rng);
      const mat = materiais.find((m) => m.d6 === d6)?.nome || "Adamante";
      label = `Material especial (${mat})`;
    } else {
      const norm = normalizarTexto(label);
      if (nomesVistos.has(norm)) continue;
      nomesVistos.add(norm);
    }
    escolhidas.push(label);
  }
  return escolhidas;
}

export function rolarEncantos(tabelaEncantos, tabelaEspecificos, qtdEncantos, rng = Math.random, poolCompleto = null, tipoEquip = "arma") {
  if (Array.isArray(poolCompleto) && poolCompleto.length > 0) {
    const compativeis = filtrarOpcoesPorTipo(poolCompleto, tipoEquip);
    const encantos = [];
    const vistos = new Set();
    let tent = 0;
    while (encantos.length < qtdEncantos && tent < 40 && compativeis.length > 0) {
      tent++;
      const pick = compativeis[Math.floor(rng() * compativeis.length)];
      const norm = normalizarTexto(pick.nome);
      if (vistos.has(norm)) continue;
      vistos.add(norm);
      encantos.push(pick.nome);
    }
    return { especifico: null, encantos };
  }

  const encantos = [];
  const vistos = new Set();
  let especifico = null;
  let tentativas = 0;

  while (encantos.length < qtdEncantos && tentativas < 30) {
    tentativas++;
    const r = rolarDado(100, rng);
    const hit = buscarNaTabelaD100(tabelaEncantos, r);
    if (!hit) break;
    const norm = normalizarTexto(hit.nome);
    if (norm.includes("especifica") || norm.includes("especifico")) {
      const rEsp = rolarDado(100, rng);
      especifico = buscarNaTabelaD100(tabelaEspecificos, rEsp);
      return { especifico, encantos: [] };
    }
    if (vistos.has(norm)) continue;
    vistos.add(norm);
    encantos.push(hit.nome);
  }
  return { especifico, encantos };
}

function processarResultadoDinheiro(entry, tipoTesouro, catalogo, rng, acumulador) {
  const res = entry.resultado;
  if (!res || res === "—" || res === "-") {
    acumulador.log.push(`Dinheiro (d%=${entry._roll}): Nenhum.`);
    return;
  }

  const mMoeda = res.match(/^([\ddxX+*.\-]+)\s*(TC|T\$|TO)$/i);
  if (mMoeda) {
    const formula = mMoeda[1];
    const unidade = mMoeda[2].toUpperCase();
    const { total, detalhe } = rolarFormulaDados(formula, rng);
    const valorFinal = tipoTesouro === "metade" ? Math.floor(total / 2) : total;
    const chave = unidade === "TC" ? "tc" : unidade === "TO" ? "to" : "tp";
    acumulador.moedas[chave] += valorFinal;
    const notaMetade = tipoTesouro === "metade" ? " (÷2 Metade)" : "";
    acumulador.log.push(`Dinheiro (d%=${entry._roll}): ${res} → ${detalhe}${notaMetade} = ${valorFinal} ${unidade}`);
    return;
  }

  const mRiq = res.match(/^([\dd+]+)\s+riquezas?\s+(menor|menores|m[eé]dia|m[eé]dias|maior|maiores)$/i);
  if (mRiq) {
    const qtdRoll = rolarFormulaDados(mRiq[1], rng);
    const qtd = Math.max(1, qtdRoll.total);
    const grauNorm = normalizarTexto(mRiq[2]);
    const grau = grauNorm.startsWith("maior") ? "maior" : grauNorm.startsWith("media") ? "media" : "menor";
    const bonus = entry.bonus_pct ? 20 : 0;

    for (let i = 0; i < qtd; i++) {
      const rBase = rolarDado(100, rng);
      const rFinal = Math.min(100, rBase + bonus);
      const faixa = buscarRiquezaNaTabela82(catalogo.tabela_8_2_riquezas || [], grau, rFinal);
      if (!faixa) continue;
      const valRoll = rolarFormulaDados(faixa.formula, rng);
      const valorFinal = tipoTesouro === "metade" ? Math.floor(valRoll.total / 2) : valRoll.total;
      acumulador.riquezas.push({
        grau,
        valorTS: valorFinal,
        exemplos: faixa.exemplos,
        roll: rFinal,
        bonusPct: Boolean(bonus),
      });
    }
    acumulador.log.push(
      `Dinheiro (d%=${entry._roll}): ${res}${bonus ? " (+20%)" : ""} → ${qtd} riqueza(s) ${grau}(es).`
    );
  }
}

function processarResultadoItem(entry, catalogo, rng, acumulador, usarPoolCompleto, pools) {
  const res = entry.resultado;
  if (!res || res === "—" || res === "-") {
    acumulador.log.push(`Item (d%=${entry._roll}): Nenhum.`);
    return;
  }

  const norm = normalizarTexto(res);
  const nextId = () => `it_${acumulador.itens.length + 1}_${Math.floor(rng() * 100000)}`;

  // 1. Diverso
  if (norm === "diverso") {
    const r = rolarDado(100, rng);
    const hit =
      usarPoolCompleto && pools?.diverso?.length
        ? pools.diverso[Math.floor(rng() * pools.diverso.length)]
        : buscarNaTabelaD100(catalogo.tabela_8_3_diversos || [], r);
    if (hit) {
      acumulador.itens.push(
        atualizarNomeExibicaoItem({
          id: nextId(),
          categoria: "diverso",
          subcategoria: "diverso",
          nomeBase: hit.nome,
          melhorias: [],
          encantos: [],
          detalhe: usarPoolCompleto ? "Pool Completo (Diversos)" : `Tabela 8-3 (d%=${r})`,
        })
      );
      acumulador.log.push(`Item (d%=${entry._roll}): Diverso → ${hit.nome}`);
    }
    return;
  }

  // 2. Equipamento comum
  if (norm === "equipamento") {
    const { tipo, nota } = rolarTipoEquipamento(entry.escolha_2d6, rng);
    const r = rolarDado(100, rng);
    const hit =
      usarPoolCompleto && pools?.[tipo]?.length
        ? pools[tipo][Math.floor(rng() * pools[tipo].length)]
        : buscarNaTabelaD100(catalogo.tabela_8_4_equipamentos?.[tipo] || [], r);
    if (hit) {
      acumulador.itens.push(
        atualizarNomeExibicaoItem({
          id: nextId(),
          categoria: "equipamento",
          subcategoria: tipo,
          nomeBase: hit.nome,
          melhorias: [],
          encantos: [],
          detalhe: usarPoolCompleto ? `Pool Completo (${nota})` : `Tabela 8-4 (${nota}, d%=${r})`,
        })
      );
      acumulador.log.push(`Item (d%=${entry._roll}): Equipamento (${nota}) → ${hit.nome}`);
    }
    return;
  }

  // 3. Poções
  if (norm.includes("pocao") || norm.includes("pocoes")) {
    const mQtd = res.match(/^([\dd+]+)/i);
    const qtd = mQtd ? Math.max(1, rolarFormulaDados(mQtd[1], rng).total) : 1;
    const bonus = entry.bonus_pct ? 20 : 0;
    for (let i = 0; i < qtd; i++) {
      const rBase = rolarDado(100, rng);
      const rFinal = Math.min(100, rBase + bonus);
      const hit = buscarNaTabelaD100(catalogo.pocoes || [], rFinal);
      if (hit) {
        acumulador.itens.push(
          atualizarNomeExibicaoItem({
            id: nextId(),
            categoria: "pocao",
            subcategoria: "pocao",
            nomeBase: hit.nome,
            preco: hit.preco || 0,
            melhorias: [],
            encantos: [],
            detalhe: `Tabela 8-12 (d%=${rFinal}${bonus ? ", +20%" : ""})`,
          })
        );
      }
    }
    acumulador.log.push(`Item (d%=${entry._roll}): ${res}${bonus ? " (+20%)" : ""} → ${qtd} poção(ões).`);
    return;
  }

  // 4. Superior (1 a 4 melhorias)
  const mSup = res.match(/Superior\s*\((\d+)\s+melhoria/i);
  if (mSup) {
    const qtdMel = Number(mSup[1]) || 1;
    const { tipo, nota } = rolarTipoEquipamento(entry.escolha_2d6, rng);
    const r = rolarDado(100, rng);
    const hit =
      usarPoolCompleto && pools?.[tipo]?.length
        ? pools[tipo][Math.floor(rng() * pools[tipo].length)]
        : buscarNaTabelaD100(catalogo.tabela_8_4_equipamentos?.[tipo] || [], r);
    const melhorias = rolarMelhorias(
      catalogo,
      tipo,
      qtdMel,
      rng,
      usarPoolCompleto ? pools?.melhorias : null
    );
    if (hit) {
      acumulador.itens.push(
        atualizarNomeExibicaoItem({
          id: nextId(),
          categoria: "superior",
          subcategoria: tipo,
          nomeBase: hit.nome,
          melhorias,
          encantos: [],
          detalhe: `Superior ${qtdMel}M (${nota})`,
        })
      );
      acumulador.log.push(`Item (d%=${entry._roll}): Superior (${qtdMel}M, ${nota}) → ${hit.nome} [${melhorias.join(", ")}]`);
    }
    return;
  }

  // 5. Mágico (menor / médio / maior)
  const mMag = res.match(/M[aá]gico\s*\((menor|m[eé]dio|maior)\)/i);
  if (mMag) {
    const grauNorm = normalizarTexto(mMag[1]);
    const qtdEncantos = grauNorm === "maior" ? 3 : grauNorm === "medio" ? 2 : 1;
    const { tipo, nota } = rolarTipoMagico(entry.escolha_2d6, rng);

    if (tipo === "acessorio") {
      const tabKey =
        grauNorm === "maior"
          ? "acessorios_maiores"
          : grauNorm === "medio"
            ? "acessorios_medios"
            : "acessorios_menores";
      const r = rolarDado(100, rng);
      const hit =
        usarPoolCompleto && pools?.acessorio?.length
          ? pools.acessorio[Math.floor(rng() * pools.acessorio.length)]
          : buscarNaTabelaD100(catalogo[tabKey] || [], r);
      if (hit) {
        acumulador.itens.push(
          atualizarNomeExibicaoItem({
            id: nextId(),
            categoria: "magico",
            subcategoria: "acessorio",
            grau: grauNorm,
            nomeBase: hit.nome,
            preco: hit.preco || 0,
            melhorias: [],
            encantos: [],
            detalhe: `Acessório ${grauNorm} (${nota})`,
          })
        );
        acumulador.log.push(`Item (d%=${entry._roll}): Mágico ${grauNorm} (${nota}) → ${hit.nome}`);
      }
      return;
    }

    const tabEquip = catalogo.tabela_8_4_equipamentos?.[tipo] || [];
    const tabEnc = tipo === "arma" ? catalogo.encantos_armas || [] : catalogo.encantos_armaduras || [];
    const tabEsp = tipo === "arma" ? catalogo.armas_especificas || [] : catalogo.armaduras_especificas || [];
    const { especifico, encantos } = rolarEncantos(
      tabEnc,
      tabEsp,
      qtdEncantos,
      rng,
      usarPoolCompleto ? pools?.encantos : null,
      tipo
    );

    if (especifico) {
      acumulador.itens.push(
        atualizarNomeExibicaoItem({
          id: nextId(),
          categoria: "magico",
          subcategoria: "acessorio",
          grau: grauNorm,
          nomeBase: especifico.nome,
          preco: especifico.preco || 0,
          melhorias: [],
          encantos: [],
          detalhe: `Item Mágico Específico (${nota})`,
        })
      );
      acumulador.log.push(`Item (d%=${entry._roll}): Mágico ${grauNorm} (${nota}) → Específico: ${especifico.nome}`);
    } else {
      const rEquip = rolarDado(100, rng);
      const base =
        usarPoolCompleto && pools?.[tipo]?.length
          ? pools[tipo][Math.floor(rng() * pools[tipo].length)]
          : buscarNaTabelaD100(tabEquip, rEquip);
      if (base) {
        acumulador.itens.push(
          atualizarNomeExibicaoItem({
            id: nextId(),
            categoria: "magico",
            subcategoria: tipo,
            grau: grauNorm,
            nomeBase: base.nome,
            melhorias: [],
            encantos,
            detalhe: `Mágico ${grauNorm} (${nota}, ${qtdEncantos} encanto(s))`,
          })
        );
        acumulador.log.push(`Item (d%=${entry._roll}): Mágico ${grauNorm} (${nota}) → ${base.nome} {${encantos.join(", ")}}`);
      }
    }
  }
}

export function rolarTesouroPorND({
  nd = "1",
  tipoTesouro = "padrao",
  quantidade = 1,
  catalogo,
  usarPoolCompleto = false,
  pools = null,
  rng = Math.random,
}) {
  if (!catalogo?.tabela_8_1_nd) {
    throw new Error("Catálogo de tesouros não fornecido ou inválido.");
  }

  const ndKey = String(nd).trim();
  const faixaND = catalogo.tabela_8_1_nd[ndKey];
  if (!faixaND) {
    throw new Error(`ND inválido para Tabela 8-1: ${ndKey}`);
  }

  const tipoNorm = normalizarTexto(tipoTesouro || "padrao");
  const qtdCriaturas = Math.max(1, Math.min(20, Math.floor(Number(quantidade) || 1)));
  const resultado = {
    nd: ndKey,
    tipoTesouro: tipoNorm,
    quantidade: qtdCriaturas,
    tesouroMedioCenaTS: catalogo.tabela_8_6_tesouro_medio?.[ndKey] || null,
    moedas: { tc: 0, tp: 0, to: 0 },
    riquezas: [],
    itens: [],
    log: [],
  };

  if (tipoNorm === "nenhum") {
    resultado.log.push("Tipo de tesouro: Nenhum (sem rolagem na Tabela 8-1).");
    return resultado;
  }

  const vezesPorCriatura = tipoNorm === "dobro" ? 2 : 1;
  const totalRolagens = qtdCriaturas * vezesPorCriatura;

  for (let i = 0; i < totalRolagens; i++) {
    const rDin = rolarDado(100, rng);
    const hitDin = buscarNaTabelaD100(faixaND.dinheiro, rDin);
    if (hitDin) {
      processarResultadoDinheiro({ ...hitDin, _roll: rDin }, tipoNorm, catalogo, rng, resultado);
    }

    const rIt = rolarDado(100, rng);
    const hitIt = buscarNaTabelaD100(faixaND.itens, rIt);
    if (hitIt) {
      processarResultadoItem({ ...hitIt, _roll: rIt }, catalogo, rng, resultado, usarPoolCompleto, pools);
    }
  }

  return resultado;
}

export function formatarCardChatTesouro(resultado, { nomeOrigem = "", uuidsPorNome = {} } = {}) {
  const titulo = nomeOrigem
    ? `Tesouro de ${escapeHtml(nomeOrigem)} (ND ${escapeHtml(resultado.nd)} · ${escapeHtml(resultado.tipoTesouro)})`
    : `Tesouro Rolado (ND ${escapeHtml(resultado.nd)} · ${escapeHtml(resultado.tipoTesouro)})`;

  const partesMoedas = [];
  if (resultado.moedas?.to > 0) partesMoedas.push(`<strong>${resultado.moedas.to} TO</strong>`);
  if (resultado.moedas?.tp > 0) partesMoedas.push(`<strong>${resultado.moedas.tp} T$</strong>`);
  if (resultado.moedas?.tc > 0) partesMoedas.push(`<strong>${resultado.moedas.tc} TC</strong>`);

  const htmlMoedas = partesMoedas.length
    ? `<p><strong>Moedas:</strong> ${partesMoedas.join(" · ")}</p>`
    : "";

  const htmlRiquezas = resultado.riquezas?.length
    ? `<p><strong>Riquezas:</strong></p><ul>${resultado.riquezas
        .map((r) => `<li><strong>T$ ${r.valorTS.toLocaleString("pt-BR")}</strong> (Riqueza ${escapeHtml(r.grau)}) — <em>${escapeHtml(r.exemplos)}</em></li>`)
        .join("")}</ul>`
    : "";

  const htmlItens = resultado.itens?.length
    ? `<p><strong>Itens:</strong></p><ul>${resultado.itens
        .map((it) => {
          const uuid = uuidsPorNome[normalizarTexto(it.nomeBase)];
          const nomeEsc = escapeHtml(it.nomeExibicao);
          const ref = uuid ? `@UUID[${uuid}]{${nomeEsc}}` : `<strong>${nomeEsc}</strong>`;
          return `<li>${ref} <small>(${escapeHtml(it.detalhe)})</small></li>`;
        })
        .join("")}</ul>`
    : `<p><strong>Itens:</strong> Nenhum</p>`;

  return `
    <div class="parasita-chat-tesouro">
      <h3>${titulo}</h3>
      ${htmlMoedas}
      ${htmlRiquezas}
      ${htmlItens}
    </div>
  `.trim();
}

/**
 * Busca um item pelo nome respeitando `fontesCompendiosModo`, `fontesCompendiosLista` e `incluirItensMundo`.
 */
export async function buscarItemNosCompendios(nomeBase) {
  if (typeof game === "undefined") return null;
  const alvo = normalizarTexto(nomeBase).replace(/\s*\(\d+\)\s*$/, "");
  if (!alvo) return null;

  const cfg = obterConfiguracaoFontes();

  // 1. Itens do Mundo (prioridade se configurado)
  if (cfg.incluirItensMundo && game.items) {
    const itemMundo = game.items.find((i) => normalizarTexto(i.name) === alvo);
    if (itemMundo) return itemMundo;
  }

  // 2. Compêndios permitidos pela configuração global
  const packsPadrao = [
    "tormenta20.equipamentos",
    "tormenta20.equipamentos-magicos",
    "tormenta20.pocoes",
    `${MODULE_ID}.equipamentos-extras`,
    `${MODULE_ID}.itens-magicos-extras`,
  ];
  const packIds = resolverPacksPermitidos({
    documentName: "Item",
    packsPadrao,
    configFontes: cfg,
  });

  for (const id of packIds) {
    const pack = game.packs?.get(id);
    if (!pack || pack.documentName !== "Item") continue;
    const index = await pack.getIndex();
    const match = index.find((e) => normalizarTexto(e.name) === alvo);
    if (match) {
      return await pack.getDocument(match._id);
    }
  }
  return null;
}

/**
 * Busca um ActiveEffect pronto (ex.: `t20-extras.melhorias-encantos-extras` ou `tormenta20.efeitos`)
 * ou constrói um ActiveEffect Foundry v14 (`type: "base"`, `system.changes[]`) a partir do catálogo.
 */
export async function construirActiveEffectParaModificador(nomeMod, catalogo) {
  const alvo = normalizarTexto(nomeMod).replace(/^material especial\s*\(([^)]+)\)$/i, "$1").trim();
  const cfg = obterConfiguracaoFontes();

  // 1. Tenta importar o ActiveEffect oficial do compêndio (suporta packs de ActiveEffect e packs de Item com effects[])
  if (typeof game !== "undefined" && game.packs) {
    const packIds = [
      ...new Set([
        `${MODULE_ID}.melhorias-encantos-extras`,
        "tormenta20.efeitos",
        ...resolverPacksPermitidos({
          documentName: "ActiveEffect",
          packsPadrao: [`${MODULE_ID}.melhorias-encantos-extras`, "tormenta20.efeitos"],
          configFontes: cfg,
        }),
        ...resolverPacksPermitidos({
          documentName: "Item",
          packsPadrao: [],
          configFontes: cfg,
        }),
      ]),
    ];
    for (const id of packIds) {
      const pack = game.packs.get(id);
      if (!pack || !["ActiveEffect", "Item"].includes(pack.documentName)) continue;
      const idx = await pack.getIndex();
      const match = idx.find((e) => normalizarTexto(e.name) === alvo);
      if (match) {
        const doc = await pack.getDocument(match._id);
        if (!doc) continue;
        if (doc.documentName === "ActiveEffect") {
          const obj = doc.toObject();
          delete obj._id;
          return obj;
        }
        const effEmbed = doc.effects?.contents?.[0];
        if (effEmbed) {
          const obj = effEmbed.toObject();
          delete obj._id;
          return obj;
        }
      }
    }
  }

  // 2. Fallback determinístico usando `catalogo_completo` (schema Foundry VTT v14)
  const todos = [
    ...(catalogo?.catalogo_completo?.melhorias || []),
    ...(catalogo?.catalogo_completo?.encantos || []),
  ];
  const entry = todos.find((m) => normalizarTexto(m.nome) === alvo);
  const modeToType = { 1: "multiply", 2: "add", 3: "downgrade", 4: "upgrade", 5: "override", 0: "custom" };
  const changes = (entry?.changes || []).map((c) => ({
    key: c.key,
    value: String(c.value ?? ""),
    type: c.type || modeToType[c.mode] || "add",
    phase: "initial",
    priority: c.priority ?? null,
  }));

  return {
    name: nomeMod,
    type: "base",
    img: "icons/svg/upgrade.svg",
    disabled: false,
    transfer: true,
    description: entry?.efeito ? `<p>${entry.efeito}</p>` : "",
    system: {
      changes,
    },
  };
}

/**
 * Monta o objeto Item pronto para criar na ficha do Ator, com preço atualizado,
 * descrição formatada e todos os Active Effects das melhorias/encantos acoplados!
 */
export async function montarObjetoItemConfigurado(it, catalogo) {
  atualizarNomeExibicaoItem(it);

  // Caso especial: Poção Fabricada pela Regra Oficial (T20 p. 333)
  if (it.subcategoria === "pocao_fabricada") {
    const calc = calcularPocaoPorRegra(it.pocaoPm || 1, it.pocaoFormato || "Poção");
    return {
      name: it.nomeExibicao,
      type: "consumivel",
      img: "icons/consumables/potions/potion-flask-corked-red.webp",
      system: {
        tipo: "potion",
        preco: calc.preco,
        espacos: calc.espacos,
        qtd: 1,
        description: {
          value: `<p><strong>${calc.formato}</strong> contendo a magia <strong>${it.nomeBase || "Magia"}</strong> (${calc.pm} PM).</p><p><strong>Preço de mercado:</strong> T$ ${calc.preco} (30 × ${calc.pm}²) · <strong>CD de Fabricação:</strong> ${calc.cd}</p>`,
        },
      },
      effects: [],
    };
  }

  const docCompendio = await buscarItemNosCompendios(it.nomeBase);
  let obj;
  if (docCompendio) {
    obj = docCompendio.toObject();
    delete obj._id;
  } else {
    const tipoFoundry =
      it.subcategoria === "arma"
        ? "arma"
        : it.subcategoria === "armadura" || it.subcategoria === "esoterico"
          ? "equipamento"
          : it.subcategoria === "pocao"
            ? "consumivel"
            : "tesouro";
    obj = {
      name: it.nomeBase || it.nomeExibicao,
      type: tipoFoundry,
      img: "icons/containers/chest/chest-reinforced-steel-oak.webp",
      system: {
        preco: Number(it.preco || 0),
        espacos: tipoFoundry === "consumivel" ? 0.5 : 1,
        qtd: 1,
        description: { value: "" },
      },
      effects: [],
    };
  }

  obj.name = it.nomeExibicao;
  obj.system = obj.system || {};
  obj.system.description = obj.system.description || { value: "" };
  obj.effects = Array.isArray(obj.effects) ? [...obj.effects] : [];

  const mel = (it.melhorias || []).filter(Boolean);
  const enc = (it.encantos || []).filter(Boolean);

  // Soma custo oficial de Melhorias (Tab. 3-2) e Encantos (Tab. 8-7)
  const custosMel = catalogo?.catalogo_completo?.custos_melhorias || { "1": 300, "2": 3000, "3": 9000, "4": 18000 };
  const custosEnc = catalogo?.catalogo_completo?.custos_encantos || { "1": 18000, "2": 36000, "3": 72000 };
  const acrescimoMel = mel.length ? Number(custosMel[String(Math.min(4, mel.length))] || 0) : 0;
  const acrescimoEnc = enc.length ? Number(custosEnc[String(Math.min(3, enc.length))] || 0) : 0;
  obj.system.preco = Number(obj.system.preco || it.preco || 0) + acrescimoMel + acrescimoEnc;

  // Acopla Active Effects reais para cada Melhoria e Encanto
  for (const mNome of mel) {
    const eff = await construirActiveEffectParaModificador(mNome, catalogo);
    if (eff) obj.effects.push(eff);
  }
  for (const eNome of enc) {
    const eff = await construirActiveEffectParaModificador(eNome, catalogo);
    if (eff) obj.effects.push(eff);
  }

  if (mel.length || enc.length) {
    const cabecalho = [
      mel.length ? `<p><strong>Melhorias (${mel.length}):</strong> ${mel.join(", ")}</p>` : "",
      enc.length ? `<p><strong>Encantos (${enc.length}):</strong> ${enc.join(", ")}</p>` : "",
    ].join("");
    obj.system.description.value = `${cabecalho}${obj.system.description.value || ""}`;
  }

  return obj;
}

export async function aplicarTesouroEmAtor(actor, resultado, catalogo = null) {
  if (!actor) throw new Error("Ator de destino não informado.");
  const cat = catalogo || (await carregarCatalogoTesouros());

  const dinheiroAtual = actor.system?.dinheiro || { tc: 0, tp: 0, to: 0 };
  const novoDinheiro = {
    tc: Number(dinheiroAtual.tc || 0) + Number(resultado.moedas?.tc || 0),
    tp: Number(dinheiroAtual.tp || 0) + Number(resultado.moedas?.tp || 0),
    to: Number(dinheiroAtual.to || 0) + Number(resultado.moedas?.to || 0),
  };

  if (resultado.moedas?.tc || resultado.moedas?.tp || resultado.moedas?.to) {
    await actor.update({ "system.dinheiro": novoDinheiro });
  }

  const itensCriar = [];
  for (const riq of resultado.riquezas || []) {
    itensCriar.push({
      name: `Riqueza ${riq.grau.charAt(0).toUpperCase() + riq.grau.slice(1)} (T$ ${riq.valorTS})`,
      type: "tesouro",
      img: "icons/commodities/treasure/coins-gold-stack.webp",
      system: {
        preco: riq.valorTS,
        espacos: 0.5,
        qtd: 1,
        description: {
          value: `<p><strong>Riqueza (${riq.grau})</strong> — Valor de venda: <strong>T$ ${riq.valorTS}</strong>.</p><p><em>Exemplos:</em> ${riq.exemplos}</p>`,
        },
      },
    });
  }

  for (const it of resultado.itens || []) {
    const obj = await montarObjetoItemConfigurado(it, cat);
    itensCriar.push(obj);
  }

  if (itensCriar.length) {
    await actor.createEmbeddedDocuments("Item", itensCriar);
  }

  return {
    moedasAdicionadas: resultado.moedas || { tc: 0, tp: 0, to: 0 },
    itensAdicionados: itensCriar.length,
  };
}

export async function carregarPoolsNoFoundry(catalogo) {
  const indices = typeof game !== "undefined" ? await carregarIndicesCompendios() : null;
  return construirPoolsCompletosTesouro(catalogo, indices);
}

export async function listarTabelasTesouroNativas() {
  if (typeof game === "undefined" || !game.packs) return [];
  const cfg = obterConfiguracaoFontes();
  const packIds = resolverPacksPermitidos({
    documentName: "RollTable",
    packsPadrao: ["tormenta20.tabelas-de-tesouro"],
    configFontes: cfg,
  });
  const todas = [];
  for (const id of packIds) {
    const pack = game.packs.get(id);
    if (!pack || pack.documentName !== "RollTable") continue;
    const idx = await pack.getIndex();
    for (const e of idx) {
      todas.push({
        id: `${id}::${e._id}`,
        packId: id,
        tableId: e._id,
        name: id === "tormenta20.tabelas-de-tesouro" ? e.name : `${e.name} [${pack.metadata?.packageName || id}]`,
      });
    }
  }
  return todas.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
