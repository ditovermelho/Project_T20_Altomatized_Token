/**
 * ParasitaAleatório — Carregador de Catálogo JSON + Busca Unificada nos Compêndios
 * Lê `data/classes_progressao.json`, `data/origens.json`, `data/divindades.json` e `data/racas_especiais.json`
 * e resolve documentos reais em `tormenta20.*` e `t20-extras.*` sem modificar compêndios.
 */

export const MODULE_ID = "t20-extras";

const PACKS_POR_CATEGORIA = {
  racas: ["tormenta20.racas", `${MODULE_ID}.raca-extras`],
  classes: ["tormenta20.classes", `${MODULE_ID}.classe-extras`],
  poderes: ["tormenta20.poderes", `${MODULE_ID}.poderes-extras`],
  // Apenas equipamentos mundanos (itens mágicos e artefatos ficam fora de equipamentos iniciais/origem)
  equipamentos: [
    "tormenta20.equipamentos",
    `${MODULE_ID}.equipamentos-extras`,
  ],
  itensMagicos: [`${MODULE_ID}.itens-magicos-extras`],
  magias: ["tormenta20.magias", `${MODULE_ID}.magias-extras`],
};

export const MAPA_PERICIAS_PT_PARA_SIGLA = {
  acrobacia: "acro",
  adestramento: "ades",
  atletismo: "atle",
  atuacao: "atua",
  cavalgar: "cava",
  conhecimento: "conh",
  cura: "cura",
  diplomacia: "dipl",
  enganacao: "enga",
  fortitude: "fort",
  furtividade: "furt",
  guerra: "guer",
  iniciativa: "inic",
  intimidacao: "inti",
  intuicao: "intu",
  investigacao: "inve",
  jogatina: "joga",
  ladinagem: "ladi",
  luta: "luta",
  misticismo: "mist",
  nobreza: "nobr",
  percepcao: "perc",
  pilotagem: "pilo",
  pontaria: "pont",
  reflexos: "refl",
  religiao: "reli",
  sobrevivencia: "sobr",
  vontade: "vont",
  // Ofícios específicos do sistema tormenta20
  "oficio alfaiate": "alfa",
  "oficio alquimista": "alqu",
  "oficio alquimia": "alqu",
  "oficio armeiro": "arme",
  "oficio artesao": "arte",
  "oficio cozinheiro": "cozi",
  "oficio engenhoqueiro": "enge",
};

export const OFICIOS_SIGLAS = ["alfa", "alqu", "arme", "arte", "cozi", "enge"];

export const MAPA_SIGLA_PARA_NOME = {
  acro: "Acrobacia",
  ades: "Adestramento",
  atle: "Atletismo",
  atua: "Atuação",
  cava: "Cavalgar",
  conh: "Conhecimento",
  cura: "Cura",
  dipl: "Diplomacia",
  enga: "Enganação",
  fort: "Fortitude",
  furt: "Furtividade",
  guer: "Guerra",
  inic: "Iniciativa",
  inti: "Intimidação",
  intu: "Intuição",
  inve: "Investigação",
  joga: "Jogatina",
  ladi: "Ladinagem",
  luta: "Luta",
  mist: "Misticismo",
  nobr: "Nobreza",
  perc: "Percepção",
  pilo: "Pilotagem",
  pont: "Pontaria",
  refl: "Reflexos",
  reli: "Religião",
  sobr: "Sobrevivência",
  vont: "Vontade",
  alfa: "Ofício (Alfaiate)",
  alqu: "Ofício (Alquimista)",
  arme: "Ofício (Armeiro)",
  arte: "Ofício (Artesão)",
  cozi: "Ofício (Cozinheiro)",
  enge: "Ofício (Engenhoqueiro)",
};

export function normalizarNome(texto) {
  return String(texto || "")
    .replace(/[🔖📜]/g, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\([^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase()
    .trim();
}

/**
 * Extrai perícias obrigatórias, grupos de escolha obrigatória ("X ou Y" ou "Ofício" genérico obrigatório),
 * opcionais (excluindo as que já são obrigatórias) e quantidade de escolhas.
 */
export function parsearPericiasInatasClasse(textoInatas, numeroFallback = 0) {
  const bruto = String(textoInatas || "");
  if (!bruto) {
    return { obrigatorias: [], gruposOu: [], opcionais: [], qtdEscolhas: Number(numeroFallback) || 0 };
  }

  const mMais = bruto.match(/,?\s*mais\s+(\d+)\s+a\s+sua\s+escolha\s+entre\s+(.+)$/i);
  const trechoObr = mMais ? bruto.slice(0, mMais.index) : bruto;
  const trechoOpc = mMais ? mMais[2] : "";
  const qtdEscolhas = mMais ? Number(mMais[1]) : Number(numeroFallback) || 0;

  const extrairSiglasTrecho = (trecho, expandirOficioGenerico = false) => {
    const norm = normalizarNome(trecho);
    const encontradas = [];

    // 1. Ofícios específicos primeiro (ex.: "Ofício Alquimista")
    let encontrouOficioEspecifico = false;
    for (const [nomePt, sigla] of Object.entries(MAPA_PERICIAS_PT_PARA_SIGLA)) {
      if (nomePt.startsWith("oficio ")) {
        if (new RegExp(`\\b${nomePt}\\b`, "i").test(norm) && !encontradas.includes(sigla)) {
          encontradas.push(sigla);
          encontrouOficioEspecifico = true;
        }
      }
    }

    // 2. Perícias padrão
    for (const [nomePt, sigla] of Object.entries(MAPA_PERICIAS_PT_PARA_SIGLA)) {
      if (nomePt.startsWith("oficio ")) continue;
      if (new RegExp(`\\b${nomePt}\\b`, "i").test(norm) && !encontradas.includes(sigla)) {
        encontradas.push(sigla);
      }
    }

    // 3. "Ofício" genérico -> expande para os 6 ofícios do sistema quando solicitado
    if (expandirOficioGenerico && !encontrouOficioEspecifico && /\boficio\b/i.test(norm)) {
      for (const sigOf of OFICIOS_SIGLAS) {
        if (!encontradas.includes(sigOf)) encontradas.push(sigOf);
      }
    }
    return encontradas;
  };

  const obrigatorias = [];
  const gruposOu = [];
  const clausulas = trechoObr
    .split(/(?:,\s*|\s+e\s+)/i)
    .map((c) => c.trim())
    .filter(Boolean);

  for (const cl of clausulas) {
    if (/\s+ou\s+/i.test(cl)) {
      const opcoes = cl
        .split(/\s+ou\s+/i)
        .flatMap((parte) => extrairSiglasTrecho(parte, false));
      const unicas = Array.from(new Set(opcoes));
      if (unicas.length >= 2) {
        gruposOu.push({ label: "Escolha obrigatória (selecione 1)", opcoes: unicas });
      } else if (unicas.length === 1 && !obrigatorias.includes(unicas[0])) {
        obrigatorias.push(unicas[0]);
      }
    } else {
      const especificas = extrairSiglasTrecho(cl, false);
      if (especificas.length) {
        for (const s of especificas) {
          if (!obrigatorias.includes(s)) obrigatorias.push(s);
        }
      } else if (/\boficio\b/i.test(normalizarNome(cl))) {
        // Ex.: Inventor: "Ofício (Int) e Vontade (Sab)" -> 1 Ofício obrigatório à escolha!
        gruposOu.push({ label: "Ofício obrigatório da classe (selecione 1)", opcoes: [...OFICIOS_SIGLAS] });
      }
    }
  }

  // Remove das opcionais qualquer perícia/ofício que já seja obrigatório fixo
  const setObr = new Set(obrigatorias);
  const opcionais = extrairSiglasTrecho(trechoOpc, true).filter((s) => !setObr.has(s));

  return { obrigatorias, gruposOu, opcionais, qtdEscolhas };
}

let _cacheCatalogo = null;
let _cacheIndices = null;

function _baseDataUrl() {
  return new URL("../data/", import.meta.url).href;
}

export async function carregarCatalogos(forcar = false) {
  if (_cacheCatalogo && !forcar) return _cacheCatalogo;

  const base = _baseDataUrl();
  const [classesRes, origensRes, divindadesRes, racasEspRes, classesEspRes] = await Promise.all([
    fetch(`${base}classes_progressao.json`).then((r) => r.json()),
    fetch(`${base}origens.json`).then((r) => r.json()),
    fetch(`${base}divindades.json`).then((r) => r.json()),
    fetch(`${base}racas_especiais.json`).then((r) => r.json()).catch(() => ({ racas: [] })),
    fetch(`${base}classes_especiais.json`).then((r) => r.json()).catch(() => ({ classes: [], escolas_magia: [] })),
  ]);

  const maiores = (divindadesRes.divindades || []).map((d) => ({ ...d, categoria: "maior" }));
  const menores = (divindadesRes.deuses_menores || []).map((d) => ({ ...d, categoria: "menor" }));
  const antigos = (divindadesRes.deuses_antigos_mortos || []).map((d) => ({ ...d, categoria: "antigo_morto" }));

  _cacheCatalogo = {
    classes: classesRes.classes || [],
    origens: origensRes.origens || [],
    divindades: maiores,
    deusesMenores: menores,
    deusesAntigos: antigos,
    racasEspeciais: racasEspRes.racas || [],
    classesEspeciais: classesEspRes.classes || [],
    escolasMagia: classesEspRes.escolas_magia || [],
  };
  return _cacheCatalogo;
}

function _resolverCaminhoPasta(pack, folderId) {
  if (!folderId || !pack?.folders) return { folderName: "", folderPath: [] };
  const nomes = [];
  let atual = pack.folders.get(folderId);
  let guarda = 0;
  while (atual && guarda < 10) {
    nomes.unshift(String(atual.name || ""));
    atual = atual.folder ? (typeof atual.folder === "string" ? pack.folders.get(atual.folder) : atual.folder) : null;
    guarda += 1;
  }
  return {
    folderName: nomes[nomes.length - 1] || "",
    folderPath: nomes.map((n) => normalizarNome(n)),
  };
}

function _extrairNomeDistincao(rawName, rawSubtipo, folderName) {
  const folderNorm = normalizarNome(folderName);
  const subNorm = normalizarNome(rawSubtipo);
  const pastasGenericas = new Set(["", "distincoes", "distincao", "marcas", "marca da distincao", "poderes"]);
  if (folderName && !pastasGenericas.has(folderNorm)) {
    return folderName.trim();
  }
  if (rawSubtipo && !pastasGenericas.has(subNorm)) {
    return String(rawSubtipo).trim();
  }
  return String(rawName || "")
    .replace(/[🔖📜]/g, "")
    .replace(/^marca\s+da\s+distin[cç][aã]o\s*[:-]?\s*/i, "")
    .replace(/^marca\s*[:-]\s*/i, "")
    .trim();
}

function _ehItemMagicoOuArtefato(entry, folderPath) {
  const tp = normalizarNome(entry.system?.tipo || "");
  const sub = normalizarNome(entry.system?.subtipo || "");
  const caminho = (folderPath || []).join("/");
  return (
    tp.includes("magico") ||
    tp.includes("artefato") ||
    sub.includes("magico") ||
    sub.includes("artefato") ||
    caminho.includes("magico") ||
    caminho.includes("artefato")
  );
}

export async function carregarIndicesCompendios(forcar = false) {
  if (_cacheIndices && !forcar) return _cacheIndices;

  const resultado = {};
  for (const [categoria, packIds] of Object.entries(PACKS_POR_CATEGORIA)) {
    const lista = [];
    for (const packId of packIds) {
      const pack = game.packs.get(packId);
      if (!pack) continue;
      const idx = await pack.getIndex({
        fields: [
          "type",
          "img",
          "folder",
          "system.tipo",
          "system.subtipo",
          "system.proficiencia",
          "system.tipoUso",
          "system.circulo",
          "system.escola",
        ],
      });
      const origem = packId.startsWith(MODULE_ID) ? "t20-extras" : "Base";
      for (const entry of idx) {
        const rawName = String(entry.name || "");
        const { folderName, folderPath } = _resolverCaminhoPasta(pack, entry.folder);

        // Garante que itens mágicos e artefatos nunca entrem na lista de equipamentos mundanos
        if (categoria === "equipamentos" && _ehItemMagicoOuArtefato(entry, folderPath)) {
          continue;
        }

        const rawSubtipo = String(entry.system?.subtipo || "");
        const tipoPoder = normalizarNome(entry.system?.tipo || "");
        const subtipoPoder = normalizarNome(rawSubtipo);
        const ehMarcaDistincao = rawName.includes("🔖");
        const ehPrincipalDistincao = rawName.includes("📜");
        const nomeDistincao = ehMarcaDistincao
          ? _extrairNomeDistincao(rawName, rawSubtipo, folderName)
          : "";

        lista.push({
          uuid: entry.uuid,
          name: rawName,
          norm: normalizarNome(rawName),
          type: entry.type,
          img: entry.img || "",
          folder: entry.folder || null,
          folderName,
          folderPath,
          tipoPoder,
          subtipoPoder,
          subtipo: subtipoPoder || tipoPoder,
          proficiencia: normalizarNome(entry.system?.proficiencia || entry.system?.tipoUso || ""),
          circulo: Number(entry.system?.circulo || 0),
          escola: String(entry.system?.escola || ""),
          ehMarcaDistincao,
          ehPrincipalDistincao,
          nomeDistincao,
          packId,
          origem,
        });
      }
    }
    lista.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    resultado[categoria] = lista;
  }

  _cacheIndices = resultado;
  return _cacheIndices;
}

export function buscarRacaEspecial(catalogos, nomeRaca) {
  const alvo = normalizarNome(nomeRaca);
  if (!alvo) return null;
  for (const r of catalogos?.racasEspeciais || []) {
    for (const n of r.nomes || []) {
      const nn = normalizarNome(n);
      if (nn === alvo || alvo.startsWith(`${nn} `)) return r;
    }
  }
  return null;
}

function _matchPasta(entry, pastaPai, pasta) {
  const path = entry.folderPath || [];
  const pNorm = normalizarNome(pasta);
  const paiNorm = normalizarNome(pastaPai);
  if (pNorm && paiNorm) {
    return path.includes(paiNorm) && path.includes(pNorm);
  }
  if (pNorm) {
    return path.includes(pNorm) || normalizarNome(entry.folderName) === pNorm;
  }
  if (paiNorm) {
    return path.includes(paiNorm);
  }
  return false;
}

export function resolverOpcoesGrupoRaca(grupo, poderesIdx) {
  if (!grupo || !Array.isArray(poderesIdx)) return [];
  const apenasPoderes = poderesIdx.filter((p) => p.type === "poder");

  // 1. Tentativa por pasta (ex.: Golem / Chassi, Duende / Natureza, Vampiro / Bênçãos Vampíricas)
  if (grupo.pasta) {
    const porPasta = apenasPoderes.filter((p) => _matchPasta(p, grupo.pasta_pai, grupo.pasta));
    if (porPasta.length) return porPasta;
  }

  // 2. Tentativa por lista explícita (opcoes_fallback), priorizando itens na pasta_pai ou subtipo da raça
  if (Array.isArray(grupo.opcoes_fallback) && grupo.opcoes_fallback.length) {
    const alvos = new Set(grupo.opcoes_fallback.map((n) => normalizarNome(n)));
    const paiNorm = normalizarNome(grupo.pasta_pai || "");
    const encontrados = [];
    const vistos = new Set();
    for (const alvoNorm of alvos) {
      const candidatos = apenasPoderes.filter((p) => p.norm === alvoNorm);
      if (!candidatos.length) continue;
      const preferido =
        candidatos.find((p) => (p.folderPath || []).includes(paiNorm) || p.subtipoPoder.includes(paiNorm)) ||
        candidatos[0];
      if (!vistos.has(preferido.uuid)) {
        vistos.add(preferido.uuid);
        encontrados.push(preferido);
      }
    }
    if (encontrados.length) return encontrados;
  }

  // 3. Tentativa por prefixo no nome (ex.: "Chassi")
  if (grupo.prefixo_nome) {
    const pref = normalizarNome(grupo.prefixo_nome);
    const porPref = apenasPoderes.filter((p) => p.norm.startsWith(`${pref} `));
    if (porPref.length) return porPref;
  }

  return [];
}

export function resolverPoderesAutomaticosRaca(racaEsp, poderesIdx) {
  if (!racaEsp || !Array.isArray(poderesIdx)) return [];
  const apenasPoderes = poderesIdx.filter((p) => p.type === "poder");
  const resultado = [];
  const vistos = new Set();

  const pastaAuto = racaEsp.poderes_automaticos_pasta;
  if (pastaAuto?.pasta) {
    for (const p of apenasPoderes) {
      if (_matchPasta(p, pastaAuto.pasta_pai, pastaAuto.pasta) && !vistos.has(p.uuid)) {
        vistos.add(p.uuid);
        resultado.push(p);
      }
    }
  }

  if (!resultado.length && Array.isArray(racaEsp.poderes_automaticos)) {
    for (const nome of racaEsp.poderes_automaticos) {
      const alvo = normalizarNome(nome);
      const match = apenasPoderes.find((p) => p.norm === alvo);
      if (match && !vistos.has(match.uuid)) {
        vistos.add(match.uuid);
        resultado.push(match);
      }
    }
  }

  return resultado;
}

export function resolverMagiasConcedidasRaca(racaEsp, magiasIdx) {
  const cfg = racaEsp?.magias_concedidas;
  if (!cfg || !Array.isArray(magiasIdx)) return [];
  const apenasMagias = magiasIdx.filter((m) => m.type === "magia");

  if (cfg.tipo_lista === "lista" && Array.isArray(cfg.lista)) {
    const alvos = new Set(cfg.lista.map((n) => normalizarNome(n)));
    return apenasMagias.filter((m) => alvos.has(m.norm));
  }

  if (cfg.circulo) {
    return apenasMagias.filter((m) => Number(m.circulo || 0) === Number(cfg.circulo));
  }

  return apenasMagias;
}

export function buscarClasseEspecial(catalogos, nomeClasse) {
  const alvo = normalizarNome(nomeClasse);
  if (!alvo) return null;
  for (const c of catalogos?.classesEspeciais || []) {
    for (const n of c.nomes || []) {
      if (normalizarNome(n) === alvo) return c;
    }
  }
  return null;
}

export function calcularMagiasGanhasNoIntervalo(regraMagia, nivelDe, nivelAte) {
  if (!regraMagia) return { qtdNovasMagias: 0, circuloMax: 0 };
  let qtd = 0;
  for (let nv = Number(nivelDe); nv <= Number(nivelAte); nv++) {
    if (nv === 1) {
      qtd += Number(regraMagia.magias_nv1 || 0);
    } else if (regraMagia.magias_por_nivel === "todos") {
      qtd += 1;
    } else if (regraMagia.magias_por_nivel === "pares" && nv % 2 === 0) {
      qtd += 1;
    }
  }
  let circuloMax = 1;
  for (const [nvStr, circ] of Object.entries(regraMagia.circulos || {})) {
    if (Number(nivelAte) >= Number(nvStr)) {
      circuloMax = Math.max(circuloMax, Number(circ));
    }
  }
  return { qtdNovasMagias: qtd, circuloMax };
}

export function filtrarMagiasParaClasse(magiasIdx, regraMagia, circuloMax, escolasSelecionadas = []) {
  if (!regraMagia || !Array.isArray(magiasIdx)) return [];
  const tipoClasse = normalizarNome(regraMagia.tipo || "ambas");
  const escolasSet = new Set((escolasSelecionadas || []).map((e) => normalizarNome(e)));
  const proibidas = (regraMagia.escolas_proibidas || []).map((e) => normalizarNome(e));
  const divinasPermitidas = (regraMagia.escolas_divinas_permitidas || []).map((e) => normalizarNome(e));

  const bateEscola = (escNorm, lista) =>
    Boolean(escNorm) &&
    lista.some((e) => escNorm === e || escNorm.startsWith(e.slice(0, 4)) || e.startsWith(escNorm.slice(0, 4)));

  return magiasIdx.filter((m) => {
    if (m.type !== "magia") return false;
    const circ = Number(m.circulo || 1);
    if (circ > Number(circuloMax || 1)) return false;

    const escNorm = normalizarNome(m.escola || "");
    if (proibidas.length && bateEscola(escNorm, proibidas)) {
      return false;
    }

    const tpMagia = m.tipoPoder || "";
    if (tipoClasse === "arcana") {
      const ehArcana = !tpMagia || ["arc", "arcana", "uni", "universal"].includes(tpMagia);
      const ehDivinaPermitida =
        divinasPermitidas.length > 0 &&
        ["div", "divina"].includes(tpMagia) &&
        bateEscola(escNorm, divinasPermitidas);
      if (!ehArcana && !ehDivinaPermitida) return false;
    } else if (tipoClasse === "divina") {
      if (tpMagia && !["div", "divina", "uni", "universal"].includes(tpMagia)) return false;
    }

    if (Number(regraMagia.escolas_limite || 0) > 0 && escolasSet.size > 0) {
      if (escNorm && !bateEscola(escNorm, Array.from(escolasSet))) return false;
    }
    return true;
  });
}

export function resolverEscolhasClasseNoIntervalo(classeEsp, nivelDe, nivelAte, poderesIdx, selecoesAtuais = {}) {
  if (!classeEsp?.escolhas_por_nivel || !Array.isArray(poderesIdx)) return [];
  const apenasPoderes = poderesIdx.filter((p) => p.type === "poder");
  const resultado = [];

  for (let nv = Number(nivelDe); nv <= Number(nivelAte); nv++) {
    const listaNv = classeEsp.escolhas_por_nivel[String(nv)] || [];
    for (const esc of listaNv) {
      const alvos = new Set((esc.opcoes || []).map((o) => normalizarNome(o)));
      const opcoes = [];
      const vistos = new Set();
      for (const p of apenasPoderes) {
        if (alvos.has(p.norm) && !vistos.has(p.uuid)) {
          vistos.add(p.uuid);
          opcoes.push(p);
        }
      }
      const selUuid = selecoesAtuais[esc.id] || "";
      const selObj = opcoes.find((o) => o.uuid === selUuid) || null;

      // Sub-escolha condicional (ex.: Caminho do Arcanista: Feiticeiro -> Linhagem Sobrenatural)
      let subEscolha = null;
      if (selObj && esc.sub_escolha_por_opcao) {
        for (const [chave, subCfg] of Object.entries(esc.sub_escolha_por_opcao)) {
          if (selObj.norm.includes(normalizarNome(chave))) {
            const pref = normalizarNome(subCfg.prefixo_nome || "");
            let subOpcoes = pref
              ? apenasPoderes.filter((p) => p.norm.startsWith(`${pref} `))
              : [];
            if (!subOpcoes.length && Array.isArray(subCfg.opcoes_fallback)) {
              const fbSet = new Set(subCfg.opcoes_fallback.map((x) => normalizarNome(x)));
              subOpcoes = apenasPoderes.filter((p) => fbSet.has(p.norm));
            }
            subEscolha = {
              ...subCfg,
              selecionado: selecoesAtuais[subCfg.id] || "",
              opcoes: subOpcoes.map((o) => ({
                ...o,
                selected: o.uuid === (selecoesAtuais[subCfg.id] || ""),
              })),
            };
            break;
          }
        }
      }

      resultado.push({
        ...esc,
        nivel: nv,
        selecionado: selUuid,
        opcoes: opcoes.map((o) => ({
          ...o,
          selected: o.uuid === selUuid,
        })),
        subEscolha,
      });
    }
  }
  return resultado;
}

/**
 * Filtra poderes elegíveis para escolha na Subida de Nível de um personagem específico.
 * Exclui: concedidos, habilidades de raça, habilidades exclusivas de origem, habilidades obrigatórias de nível,
 * poderes de outras classes, poderes raciais de outras raças e distinções que o personagem não possui.
 * Desbloqueia:
 * - Poderes da classe escolhida em Alma Livre (se o personagem possuir ou selecionar Alma Livre);
 * - Poderes raciais desbloqueáveis na subida (ex.: Maravilha Mecânica para Golem Mashin,
 *   Bênção de Kallyadranoch, Talentos do Bando, Bênçãos Vampíricas, Presentes de Magia e de Caos).
 */
export function filtrarPoderesElegiveisSubida(
  poderesIdx,
  actor,
  catalogos,
  distincaoSelecionada = null,
  opcoesExtras = {}
) {
  const classesPersonagem = new Set();
  for (const it of actor.items.filter((i) => i.type === "classe")) {
    const n = normalizarNome(it.name);
    classesPersonagem.add(n);
    const cat = buscarClasseNoCatalogo(catalogos, it.name);
    if (cat?.variante_de) classesPersonagem.add(normalizarNome(cat.variante_de));
  }

  // Alma Livre: libera poderes de uma classe adicional escolhida pelo personagem
  const almaLivreClasse =
    opcoesExtras.almaLivreClasse ||
    (typeof actor.getFlag === "function" ? actor.getFlag(MODULE_ID, "almaLivreClasse") : "") ||
    "";
  if (almaLivreClasse) {
    const alNorm = normalizarNome(almaLivreClasse);
    classesPersonagem.add(alNorm);
    const catAl = buscarClasseNoCatalogo(catalogos, almaLivreClasse);
    if (catAl?.variante_de) classesPersonagem.add(normalizarNome(catAl.variante_de));
  }

  const racaPersonagem = normalizarNome(actor.system?.detalhes?.raca || "");

  // Poderes desbloqueados por Raça Especial (ex.: Maravilha Mecânica, Bênção de Kallyadranoch, Presentes, etc.)
  const uuidsDesbloqueadosRaca = new Set();
  const racaEsp = buscarRacaEspecial(catalogos, racaPersonagem);
  if (racaEsp) {
    const itensNormActor = new Set(actor.items.map((i) => normalizarNome(i.name)));
    for (const grupo of racaEsp.grupos_escolha || []) {
      if (grupo.desbloqueia_subida) {
        for (const op of resolverOpcoesGrupoRaca(grupo, poderesIdx)) {
          uuidsDesbloqueadosRaca.add(op.uuid);
        }
      }
      if (grupo.desbloqueia_por_opcao) {
        for (const [opcaoChave, regraDesb] of Object.entries(grupo.desbloqueia_por_opcao)) {
          if (itensNormActor.has(normalizarNome(opcaoChave))) {
            for (const p of poderesIdx) {
              if (p.type === "poder" && _matchPasta(p, regraDesb.pasta_pai, regraDesb.pasta)) {
                uuidsDesbloqueadosRaca.add(p.uuid);
              }
            }
          }
        }
      }
    }
  }

  // Distinções que o personagem já possui (por Marca 🔖 na ficha) ou selecionou agora
  const distincoesAtivas = new Set();
  for (const it of actor.items) {
    if (String(it.name || "").includes("🔖")) {
      distincoesAtivas.add(normalizarNome(it.name));
      if (it.system?.subtipo) distincoesAtivas.add(normalizarNome(it.system.subtipo));
    }
  }
  if (distincaoSelecionada) {
    distincoesAtivas.add(normalizarNome(distincaoSelecionada.name));
    if (distincaoSelecionada.nomeDistincao) {
      distincoesAtivas.add(normalizarNome(distincaoSelecionada.nomeDistincao));
    }
    if (distincaoSelecionada.subtipoPoder) distincoesAtivas.add(distincaoSelecionada.subtipoPoder);
    if (distincaoSelecionada.folderName) distincoesAtivas.add(normalizarNome(distincaoSelecionada.folderName));
  }

  // Conjuntos de nomes conhecidos para exclusão rigorosa
  const nomesOrigens = new Set();
  for (const o of catalogos.origens || []) {
    nomesOrigens.add(normalizarNome(o.nome));
    if (o.poder_unico) nomesOrigens.add(normalizarNome(o.poder_unico));
  }

  const nomesConcedidos = new Set();
  const todasDivindades = [
    ...(catalogos.divindades || []),
    ...(catalogos.deusesMenores || []),
    ...(catalogos.deusesAntigos || []),
  ];
  for (const d of todasDivindades) {
    for (const p of d.poderes_concedidos || []) nomesConcedidos.add(normalizarNome(p));
  }

  // Poderes Concedidos são Poderes Gerais: liberados na Subida de Nível para devotos daquela divindade
  const divindadeActorNorm = normalizarNome(actor.system?.detalhes?.divindade || "");
  const concedidosDaDivindadeActor = new Set();
  if (divindadeActorNorm) {
    const divObj = todasDivindades.find((d) => normalizarNome(d.nome) === divindadeActorNorm);
    for (const p of divObj?.poderes_concedidos || []) {
      concedidosDaDivindadeActor.add(normalizarNome(p));
    }
  }

  const nomesHabilidadesNivel = new Set();
  for (const c of catalogos.classes || []) {
    for (const lista of Object.values(c.habilidades_por_nivel || {})) {
      for (const h of lista) {
        const hn = normalizarNome(h);
        if (hn && !hn.startsWith("poder de ")) nomesHabilidadesNivel.add(hn);
      }
    }
  }

  const todasClassesNomes = new Set((catalogos.classes || []).map((c) => normalizarNome(c.nome)));

  return poderesIdx.filter((p) => {
    if (p.type !== "poder") return false;
    // Nunca listar Marcas 🔖 como poder escolhível (são concedidas pela Distinção)
    if (p.ehMarcaDistincao) return false;

    // Poder explicitamente desbloqueado pela Raça Especial do personagem (ex.: Maravilha Mecânica, Bênçãos, Presentes)
    if (uuidsDesbloqueadosRaca.has(p.uuid)) return true;

    const tp = p.tipoPoder;
    const sub = p.subtipoPoder;
    const fNorm = normalizarNome(p.folderName || "");

    // 1. Poderes Concedidos: permitidos APENAS se pertencerem à divindade da qual o personagem é devoto
    if (tp === "concedido" || nomesConcedidos.has(p.norm)) {
      return concedidosDaDivindadeActor.has(p.norm);
    }

    // 1b. Excluir raça e origem
    if (tp === "raca" || tp === "racial" || tp === "origem") return false;
    if (nomesOrigens.has(p.norm)) return false;

    // 2. Excluir habilidades obrigatórias de nível (não são poderes escolhíveis)
    if (tp === "habilidade" || nomesHabilidadesNivel.has(p.norm)) return false;

    // 3. Poderes de Distinção: só se o personagem possuir/selecionar a distinção
    const ehDistincao = tp === "distincao" || sub.includes("distincao") || p.ehPrincipalDistincao;
    if (ehDistincao) {
      if (!distincoesAtivas.size) return false;
      for (const dist of distincoesAtivas) {
        if (
          dist &&
          ((sub && (sub.includes(dist) || dist.includes(sub))) ||
            p.norm.includes(dist) ||
            (fNorm && (fNorm.includes(dist) || dist.includes(fNorm))))
        ) {
          return true;
        }
      }
      return false;
    }

    // 4. Poderes de Classe: somente das classes que o personagem possui (ou Alma Livre)
    if (tp === "classe") {
      if (!classesPersonagem.size) return false;
      if (!sub) return false;
      for (const cNorm of classesPersonagem) {
        if (sub.includes(cNorm) || cNorm.includes(sub)) return true;
      }
      return false;
    }

    // Se o subtipo cita explicitamente uma classe que o personagem não possui, excluir
    if (sub && todasClassesNomes.has(sub) && !classesPersonagem.has(sub)) {
      return false;
    }

    // 5. Poderes Gerais com restrição de raça no subtipo (ex.: "Raça: Elfo"): só se for da raça do personagem
    if (sub.includes("raca") && racaPersonagem && !sub.includes(racaPersonagem)) {
      return false;
    }

    // Aceita Poderes Gerais (combate, destino, magia, tormenta, geral)
    return true;
  });
}

export async function buscarDocumentoPorNome(nomeAlvo, categorias = ["poderes", "equipamentos"]) {
  const indices = await carregarIndicesCompendios();
  const alvoNorm = normalizarNome(nomeAlvo);
  if (!alvoNorm) return null;

  for (const cat of categorias) {
    const lista = indices[cat] || [];
    const exato = lista.find((e) => e.norm === alvoNorm);
    if (exato) return await fromUuid(exato.uuid);
  }

  for (const cat of categorias) {
    const lista = indices[cat] || [];
    const parcial = lista.find((e) => e.norm.startsWith(alvoNorm) || alvoNorm.startsWith(e.norm));
    if (parcial) return await fromUuid(parcial.uuid);
  }

  return null;
}

export function buscarClasseNoCatalogo(catalogos, nomeClasse) {
  const alvo = normalizarNome(nomeClasse);
  return catalogos.classes.find((c) => normalizarNome(c.nome) === alvo) || null;
}
