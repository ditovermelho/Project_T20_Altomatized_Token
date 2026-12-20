/**
 * ParasitaAleatório — Gerador de Nomes & Tabelas de Personagens T20
 *
 * Mescla e executa com fidelidade às regras oficiais:
 *  - Heróis de Arton (pp. 96–101): Tabelas 1-24 (Nomes), 1-25 (Aparência),
 *    1-26 (Trejeitos), 1-27 (Objetivos), 1-28 (Montarias/Mascotes) e 1-29 (Guildas/Bandos).
 *  - Escudo do Mestre Tormenta20 (p. 2): Nomes Aleatórios (1d20 / 1d10 / 1d8),
 *    incluindo a regra oficial de 2 rolagens (1d10 + 1d10) para Epítetos Lefou.
 */

import { normalizarNome } from "./text-utils.mjs";

let _cacheNomes = null;

export async function carregarCatalogoNomes() {
  if (_cacheNomes) return _cacheNomes;
  const url = new URL("../data/nomes.json", import.meta.url).href;
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`Falha ao carregar nomes.json (${resp.status})`);
  _cacheNomes = await resp.json();
  return _cacheNomes;
}

function _rolarInt(max, rng = Math.random) {
  const n = Math.max(1, Math.floor(Number(max) || 1));
  return Math.min(n, Math.floor(rng() * n) + 1);
}

const SUBSTANTIVOS_FEMININOS_LEFOU = new Set(["alma", "estrela", "tempestade"]);

/**
 * Aplica concordância de gênero ao Epíteto Lefou (Substantivo + Adjetivo do Escudo do Mestre).
 * Ex.: "Alma" + "Afiada(o)" -> "Alma Afiada"; "Fulgor" + "Afiada(o)" -> "Fulgor Afiado".
 */
export function ajustarEpitetoLefou(substantivo, adjetivo) {
  const sub = String(substantivo || "").trim();
  const adj = String(adjetivo || "").trim();
  const ehFem = SUBSTANTIVOS_FEMININOS_LEFOU.has(normalizarNome(sub));
  let adjFinal = adj;
  if (adj.includes("(o)")) {
    adjFinal = ehFem ? adj.replace(/\(o\)/g, "") : adj.replace(/a\(o\)/g, "o").replace(/\(o\)/g, "o");
  }
  return `${sub} ${adjFinal}`.trim();
}

/**
 * Mapeia o nome de uma raça do personagem (ex.: "Anão [Base]", "Sereia/Tritão")
 * para a chave correspondente em `nomes.json`.
 */
export function detectarRacaParaNomes(nomeRaca = "") {
  const n = normalizarNome(nomeRaca);
  if (!n) return "humano";
  if (n.includes("anao") || n.includes("ana")) return "anao";
  if (n.includes("dahllan")) return "dahllan";
  if (n.includes("elfo") || n.includes("elfa")) return "elfo";
  if (n.includes("goblin")) return "goblin";
  if (n.includes("hynne")) return "hynne";
  if (n.includes("lefou")) return "lefou";
  if (n.includes("minotauro")) return "minotauro";
  if (n.includes("qareen")) return "qareen";
  if (n.includes("sereia") || n.includes("tritao")) return "sereia_tritao";
  if (n.includes("silfide")) return "silfide";
  if (n.includes("trog")) return "trog";
  return "humano";
}

export function listarOpcoesRacasNomes(catalogo) {
  const racas = Object.values(catalogo?.nomes_por_raca || {}).map((r) => ({
    id: r.id,
    label: r.label,
    temHerois: Boolean(r.herois_d100?.length),
    dadoEscudo: r.escudo?.dado || "",
  }));
  return [
    ...racas,
    { id: "montarias_mascotes", label: "Montaria / Mascote (Tab. 1-28 · 1d100)", temHerois: true, dadoEscudo: "" },
    { id: "guildas_bandos", label: "Guilda / Bando (Tab. 1-29 · 1d100)", temHerois: true, dadoEscudo: "" },
    { id: "aleatoria", label: "Qualquer Raça (Aleatório)", temHerois: true, dadoEscudo: "" },
  ];
}

/**
 * Rola uma das tabelas extras (1-25 Aparência, 1-26 Trejeitos, 1-27 Objetivos,
 * 1-28 Montarias/Mascotes, 1-29 Guildas/Bandos) usando 1d100 oficial.
 */
export function rolarTabelaExtra(catalogo, tabelaId, { rng = Math.random } = {}) {
  const tab = catalogo?.tabelas_extras?.[tabelaId];
  if (!tab || !Array.isArray(tab.itens) || !tab.itens.length) {
    throw new Error(`Tabela extra de nomes inválida: ${tabelaId}`);
  }
  const rolagem = _rolarInt(100, rng);
  const entrada =
    tab.itens.find((e) => rolagem >= e.min && rolagem <= e.max) || tab.itens[tab.itens.length - 1];
  return {
    tabelaId: tab.id,
    titulo: tab.titulo,
    fonte: tab.fonte,
    dado: "1d100",
    rolagem,
    valor: entrada.valor,
  };
}

/**
 * Rola um nome respeitando as regras das tabelas de Heróis de Arton (1-24, 1-28, 1-29)
 * e Escudo do Mestre (incluindo 2 rolagens para Epítetos Lefou), podendo usar:
 *  - fonte: "mesclado" (padrão: mescla Heróis + Escudo), "herois" (1d100) ou "escudo" (1d20/1d10/1d8)
 *  - genero: "qualquer" | "feminino" | "masculino"
 */
export function rolarNomePersonagem(
  catalogo,
  { racaId = "humano", fonte = "mesclado", genero = "qualquer", rng = Math.random } = {}
) {
  if (!catalogo?.nomes_por_raca) {
    throw new Error("Catálogo de nomes inválido.");
  }

  // Tabelas especiais de nomes (Montarias/Mascotes e Guildas/Bandos)
  if (racaId === "montarias_mascotes" || racaId === "guildas_bandos") {
    const res = rolarTabelaExtra(catalogo, racaId, { rng });
    return {
      nome: res.valor,
      racaId,
      fonte: res.fonte,
      dado: res.dado,
      rolagem: res.rolagem,
      detalhes: `${res.titulo} · 1d100 = ${res.rolagem}`,
    };
  }

  const chavesRacas = Object.keys(catalogo.nomes_por_raca);
  const racaFinal =
    racaId === "aleatoria"
      ? chavesRacas[_rolarInt(chavesRacas.length, rng) - 1]
      : catalogo.nomes_por_raca[racaId]
        ? racaId
        : "humano";

  const dadosRaca = catalogo.nomes_por_raca[racaFinal];
  const esc = dadosRaca.escudo;
  const herois = dadosRaca.herois_d100 || [];

  // Regra oficial Lefou (Escudo do Mestre): 2 rolagens de 1d10 (Substantivo + Adjetivo)
  if (esc?.tipo === "epiteto_lefou") {
    const r1 = _rolarInt(esc.itens.length, rng);
    const r2 = _rolarInt(esc.itens.length, rng);
    const sub = esc.itens[r1 - 1].col1;
    const adj = esc.itens[r2 - 1].col2;
    const nome = ajustarEpitetoLefou(sub, adj);
    return {
      nome,
      racaId: racaFinal,
      fonte: "Escudo do Mestre (Epíteto Lefou)",
      dado: "1d10 + 1d10",
      rolagem: [r1, r2],
      detalhes: `Lefou (regra oficial 2× 1d10): ${r1} (${sub}) + ${r2} (${adj})`,
    };
  }

  // Modo exclusivamente Heróis de Arton (1d100 — Tabela 1-24)
  if (fonte === "herois" && herois.length > 0) {
    const rol = _rolarInt(100, rng);
    const faixa = herois.find((f) => rol >= f.min && rol <= f.max) || herois[herois.length - 1];
    return {
      nome: faixa.nome,
      racaId: racaFinal,
      fonte: "Heróis de Arton (Tab. 1-24)",
      dado: "1d100",
      rolagem: rol,
      detalhes: `${dadosRaca.label} · Tabela 1-24 · 1d100 = ${rol}`,
    };
  }

  // Modo exclusivamente Escudo do Mestre (1d20 / 1d10 / 1d8)
  if (fonte === "escudo" || herois.length === 0) {
    const maxDado = esc.itens.length;
    const rol = _rolarInt(maxDado, rng);
    const item = esc.itens[rol - 1];
    let nome = item.col1;
    let rotuloCol = esc.rotulos?.[0] || "";
    if (esc.tipo === "par_genero" && item.col2) {
      const usarCol2 =
        genero === "masculino" ? true : genero === "feminino" ? false : rng() >= 0.5;
      if (usarCol2) {
        nome = item.col2;
        rotuloCol = esc.rotulos?.[1] || "Masculino";
      }
    }
    return {
      nome,
      racaId: racaFinal,
      fonte: "Escudo do Mestre",
      dado: esc.dado,
      rolagem: rol,
      detalhes: `${dadosRaca.label} · Escudo (${esc.dado} = ${rol}${rotuloCol ? `, ${rotuloCol}` : ""})`,
    };
  }

  // Modo Mesclado (padrão): une todos os nomes únicos de Heróis (Tab. 1-24) + Escudo do Mestre
  const pool = [];
  const vistos = new Set();
  const adicionar = (nome, origem) => {
    const limpo = String(nome || "").trim();
    const norm = normalizarNome(limpo);
    if (!norm || vistos.has(norm)) return;
    vistos.add(norm);
    pool.push({ nome: limpo, origem });
  };

  for (const f of herois) {
    adicionar(f.nome, "Heróis de Arton (Tab. 1-24)");
  }
  for (const item of esc.itens || []) {
    if (esc.tipo === "par_genero" && item.col2) {
      if (genero === "feminino") {
        adicionar(item.col1, "Escudo do Mestre (Fem.)");
      } else if (genero === "masculino") {
        adicionar(item.col2, "Escudo do Mestre (Masc.)");
      } else {
        adicionar(item.col1, "Escudo do Mestre (Fem.)");
        adicionar(item.col2, "Escudo do Mestre (Masc.)");
      }
    } else {
      adicionar(item.col1, "Escudo do Mestre");
    }
  }

  const idx = _rolarInt(pool.length, rng) - 1;
  const escolhido = pool[idx];
  return {
    nome: escolhido.nome,
    racaId: racaFinal,
    fonte: escolhido.origem,
    dado: `1d${pool.length}`,
    rolagem: idx + 1,
    detalhes: `${dadosRaca.label} (Mesclado: ${pool.length} nomes) · #${idx + 1} (${escolhido.origem})`,
  };
}

/**
 * Rola um perfil rápido completo: Nome + Aparência (1-25) + Trejeito (1-26) + Objetivo (1-27).
 */
export function rolarPerfilCompleto(catalogo, opcoes = {}) {
  const nome = rolarNomePersonagem(catalogo, opcoes);
  const aparencia = rolarTabelaExtra(catalogo, "aparencia", opcoes);
  const trejeito = rolarTabelaExtra(catalogo, "trejeitos", opcoes);
  const objetivo = rolarTabelaExtra(catalogo, "objetivos", opcoes);
  return { nome, aparencia, trejeito, objetivo };
}
