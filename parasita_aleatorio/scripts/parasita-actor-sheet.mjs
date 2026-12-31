/**
 * ParasitaAleatório — Template de Ficha Dedicado para Personagens T20 (`parasita-actor-sheet.mjs`)
 *
 * Inspirado na arquitetura visual do `t20-hayd-ui`, construído 100% em ApplicationV2 (Foundry v14)
 * sobre as variáveis `--t20-skin-*` (compatível com todas as 28 Skins T20 + Moldura de Carta de Baralho SVG):
 *  - Topo Hayd: Retrato + Nível, Nome + Ações, Chips (Raça/Classes/Origem/Divindade),
 *    Barras PV/PM com ajuste rápido (-1/+1), Escudo de Defesa e 6 Botões de Atributo roláveis.
 *  - Lateral esquerda recolhível: Lista de Perícias em coluna única com nomes completos oficiais (clique rola).
 *  - Corpo direito por abas (Combate, Inventário, Poderes, Magias, Efeitos & Auditoria):
 *    clicar no ÍCONE do item/arma/poder/magia executa a rolagem/lançamento nativo do Tormenta 20!
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { abrirDialogoParasita, aplicarIconeParasitaNaJanela, obterElementoRaizApp } from "./ui-helpers.mjs";
import { abrirSeletorSkinT20, aplicarSkinEmElemento, obterMolduraDoAtor, obterSkinDoAtor } from "./t20-skins.mjs";
import { abrirFichaSimplificadaT20, gerarLogAuditoriaFichaT20 } from "./ficha-auditoria.mjs";
import { sincronizarVisaoTokenT20 } from "./t20-vision.mjs";
import { obterEstadoLojaAtiva } from "./party-groups.mjs";
import {
  TIPOS_ITENS_NEGOCIAVEIS_T20,
  calcularPrecoLojaT20,
  executarVendaLojaT20,
  listarLojasAtivas,
} from "./item-piles-t20.mjs";
import { emitirAcaoParasitaSocket } from "./parasita-socket.mjs";
import { abrirConfiguradorFichaParasita } from "./sheet-config-app.mjs";
import {
  TAMANHOS_T20,
  agruparMagiasPorCirculo,
  agruparPoderesPorOrigemENivel,
  calcularCargaEPDA,
  classificarItemCombateEInventario,
  extrairProficienciasEIdiomas,
  extrairSecoesCombate,
  filtrarPericiasPorCena,
  isItemEquipado,
  montarPatchToggleEquipado,
  obterRegraPericiaT20,
  resolverValorDeslocamentoT20,
} from "./parasita-sheet-helpers.mjs";

const _BaseSheet =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.sheets?.ActorSheetV2
    ? globalThis.foundry.applications.api.HandlebarsApplicationMixin(
        globalThis.foundry.applications.sheets.ActorSheetV2
      )
    : class {
        constructor(options = {}) {
          this.document = options.document || null;
        }
      };

const ROTULOS_ATRIBUTOS = [
  { key: "for", label: "FOR", nome: "Força" },
  { key: "des", label: "DES", nome: "Destreza" },
  { key: "con", label: "CON", nome: "Constituição" },
  { key: "int", label: "INT", nome: "Inteligência" },
  { key: "sab", label: "SAB", nome: "Sabedoria" },
  { key: "car", label: "CAR", nome: "Carisma" },
];

export const TIPOS_CRIATURA_T20 = Object.freeze([
  Object.freeze({ key: "hum", label: "Humanoide" }),
  Object.freeze({ key: "mor", label: "Morto-vivo" }),
  Object.freeze({ key: "con", label: "Construto" }),
  Object.freeze({ key: "mon", label: "Monstro" }),
  Object.freeze({ key: "esp", label: "Espírito" }),
  Object.freeze({ key: "ani", label: "Animal" }),
]);

const MAPA_TIPOS_CRIATURA_T20 = Object.freeze({
  hum: "Humanoide",
  humanoide: "Humanoide",
  mor: "Morto-vivo",
  "morto-vivo": "Morto-vivo",
  mortovivo: "Morto-vivo",
  con: "Construto",
  construto: "Construto",
  mon: "Monstro",
  monstro: "Monstro",
  esp: "Espírito",
  espirito: "Espírito",
  ani: "Animal",
  animal: "Animal",
});

/**
 * Traduz a chave `system.detalhes.tipo` do Tormenta20 para PT-BR legível.
 *
 * @param {string | null | undefined} tipo
 * @returns {string}
 */
export function traduzirTipoCriaturaT20(tipo) {
  const raw = String(tipo ?? "").trim();
  if (!raw) return "Humanoide";
  const norm = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (MAPA_TIPOS_CRIATURA_T20[norm]) return MAPA_TIPOS_CRIATURA_T20[norm];
  return _capitalizarTermo(raw);
}

/**
 * Extrai `{ field, value, valid }` de um controle `[data-edit-field]`.
 *
 * @param {any} target
 * @returns {{ field: string, value: any, valid: boolean }}
 */
export function extrairValorCampoEditavel(target) {
  const field = String(target?.dataset?.editField || target?.getAttribute?.("data-edit-field") || "").trim();
  if (!field || target?.disabled) return { field: "", value: undefined, valid: false };
  const inputType = String(target?.type || "").toLowerCase();
  if (inputType === "checkbox") {
    return { field, value: Boolean(target.checked), valid: true };
  }
  if (inputType === "number") {
    const raw = String(target.value ?? "").trim();
    if (raw === "") return { field, value: 0, valid: true };
    const num = Number(raw);
    if (!Number.isFinite(num)) return { field, value: undefined, valid: false };
    return { field, value: num, valid: true };
  }
  return { field, value: String(target.value ?? "").trim(), valid: true };
}

function _obterPropriedade(obj, caminho) {
  if (!obj || typeof obj !== "object" || !caminho) return undefined;
  if (typeof globalThis.foundry?.utils?.getProperty === "function") {
    return globalThis.foundry.utils.getProperty(obj, caminho);
  }
  const partes = String(caminho).split(".");
  let atual = obj;
  for (const parte of partes) {
    if (atual == null || typeof atual !== "object") return undefined;
    atual = atual[parte];
  }
  return atual;
}

function _normalizarValorParaAtor(field, value, valorAtual) {
  if (field.endsWith(".treinado")) {
    if (typeof valorAtual === "number") return value ? 1 : 0;
    return Boolean(value);
  }
  if (typeof valorAtual === "boolean" && typeof value === "number") {
    return Boolean(value);
  }
  if (typeof valorAtual === "number" && typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return value;
}

/**
 * Coleta todos os controles `[data-edit-field]` de um container DOM e monta
 * o objeto `patch` pronto para `actor.update(patch, { diff: true })` em uma única chamada.
 * Quando `actorAtual` é fornecido, envia apenas campos realmente alterados (diff)
 * e normaliza tipos (ex.: `treinado` preservando `number` vs `boolean`).
 * Função pura (testável sem Foundry).
 *
 * @param {{ querySelectorAll?: (sel: string) => Iterable<any> } | null | undefined} root
 * @param {Record<string, any> | null} [actorAtual=null]
 * @returns {Record<string, any>}
 */
export function coletarPatchConfiguracaoFicha(root, actorAtual = null) {
  const patch = {};
  if (!root?.querySelectorAll) return patch;
  const campos = root.querySelectorAll("[data-edit-field]");
  if (!campos) return patch;
  for (const input of campos) {
    const { field, value, valid } = extrairValorCampoEditavel(input);
    if (!valid || !field) continue;
    if (actorAtual && typeof actorAtual === "object") {
      const valorAtual = _obterPropriedade(actorAtual, field);
      const valorNorm = _normalizarValorParaAtor(field, value, valorAtual);
      if (valorAtual !== undefined && valorNorm === valorAtual) continue;
      patch[field] = valorNorm;
    } else {
      patch[field] = value;
    }
  }
  return patch;
}

export const NOMES_PERICIAS_T20 = {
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
  ofic: "Ofício",
  perc: "Percepção",
  pilo: "Pilotagem",
  pont: "Pontaria",
  refl: "Reflexos",
  reli: "Religião",
  sobr: "Sobrevivência",
  vont: "Vontade",
  alfa: "Ofício (Alfaiate)",
  alqu: "Ofício (Alquimia)",
  arme: "Ofício (Armeiro)",
  arte: "Ofício (Artesanato)",
  cozi: "Ofício (Culinária)",
  enge: "Ofício (Engenhoqueiro)",
  escr: "Ofício (Escriba)",
  escl: "Ofício (Escultor)",
  mine: "Ofício (Minerador)",
  pint: "Ofício (Pintor)",
};

function _resolverNomePericia(sigla, p) {
  if (p?.label && typeof p.label === "string") {
    const loc = globalThis.game?.i18n?.localize?.(p.label);
    if (loc && loc !== p.label && !loc.startsWith("T20.")) return loc;
    if (!p.label.startsWith("T20.")) return p.label;
  }
  const k = String(sigla || "").toLowerCase();
  if (NOMES_PERICIAS_T20[k]) return NOMES_PERICIAS_T20[k];
  const cfgLabel = globalThis.CONFIG?.T20?.pericias?.[k]?.label;
  if (cfgLabel) {
    const loc = globalThis.game?.i18n?.localize?.(cfgLabel);
    if (loc && !loc.startsWith("T20.")) return loc;
  }
  return k.charAt(0).toUpperCase() + k.slice(1);
}

const NOMES_RESISTENCIAS_T20 = Object.freeze({
  dano: "",
  corte: "Corte",
  impacto: "Impacto",
  perfuracao: "Perfuração",
  acido: "Ácido",
  eletricidade: "Eletricidade",
  essencia: "Essência",
  fogo: "Fogo",
  frio: "Frio",
  luz: "Luz",
  psiquico: "Psíquico",
  trevas: "Trevas",
  veneno: "Veneno",
});

const NOMES_IMUNIDADES_T20 = Object.freeze({
  medo: "Medo",
  mental: "Efeitos Mentais",
  veneno: "Veneno",
  cansaco: "Cansaço",
  metabolismo: "Metabolismo",
  metamorfose: "Metamorfose",
  atordoamento: "Atordoamento",
  doenca: "Doença",
  paralisia: "Paralisia",
  sono: "Sono",
  sangramento: "Sangramento",
  sentidos: "Sentidos",
  movimento: "Movimento",
  encantamento: "Encantamento",
  ilusao: "Ilusão",
  necromancia: "Necromancia",
  eletricidade: "Eletricidade",
  fogo: "Fogo",
  frio: "Frio",
  acido: "Ácido",
  luz: "Luz",
  trevas: "Trevas",
  psiquico: "Psíquico",
  essencia: "Essência",
});

const NOMES_SENTIDOS_T20 = Object.freeze({
  escuro: "Visão no Escuro",
  penumbra: "Visão na Penumbra",
  cegas: "Percepção às Cegas",
  percepcao_as_cegas: "Percepção às Cegas",
  faro: "Faro",
  verdadeira: "Visão Verdadeira",
  visao_verdadeira: "Visão Verdadeira",
  mordida_tremor: "Sentido Sísmico",
  sentido_sismico: "Sentido Sísmico",
});

function _capitalizarTermo(s) {
  const limpo = String(s || "").replace(/[_-]+/g, " ").trim();
  if (!limpo) return "";
  return limpo.charAt(0).toUpperCase() + limpo.slice(1);
}

function _normalizarColecaoTexto(valor) {
  if (!valor) return [];
  if (valor instanceof Set) return Array.from(valor);
  if (Array.isArray(valor)) return valor;
  if (typeof valor === "string") return [valor];
  return [];
}

function _traduzirChaveT20(chave, mapaLocal, configTabela) {
  const raw = String(chave || "").trim();
  if (!raw) return "";
  const k = raw.toLowerCase();
  if (mapaLocal[k]) return mapaLocal[k];
  const cfg = configTabela?.[k] ?? configTabela?.[raw];
  if (typeof cfg === "string" && cfg) {
    const loc = globalThis.game?.i18n?.localize?.(cfg);
    if (loc && loc !== cfg && !loc.startsWith("T20.")) return loc;
    if (!cfg.startsWith("T20.")) return cfg;
  } else if (cfg?.label) {
    const loc = globalThis.game?.i18n?.localize?.(cfg.label);
    if (loc && loc !== cfg.label && !loc.startsWith("T20.")) return loc;
    if (!cfg.label.startsWith("T20.")) return cfg.label;
  }
  return _capitalizarTermo(raw);
}

function _htmlParaTextoPlano(html) {
  const raw = String(html || "");
  if (!raw.trim()) return "";
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function _textoPlanoParaHtml(texto) {
  const linhas = String(texto || "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (!linhas.length) return "";
  return linhas.map((l) => `<p>${escapeHtml(l)}</p>`).join("");
}

/**
 * Monta o contexto puro da Ficha Parasita (testável sem Foundry).
 *
 * @param {Record<string, any> | null | undefined} actor
 * @param {string} [abaAtual="combate"]
 * @param {boolean} [lateralAberta=true]
 * @param {{ modoEdicao?: boolean, filtroPericia?: "auto" | "todas" | "treinadas", emCombate?: boolean | null }} [opcoes]
 */
export function prepararContextoFichaParasita(actor, abaAtual = "combate", lateralAberta = true, opcoes = {}) {
  const ehConfig = abaAtual === "config";
  const modoEdicao = Boolean(opcoes?.modoEdicao || ehConfig);
  const filtroPericia = ["auto", "todas", "treinadas"].includes(opcoes?.filtroPericia) ? opcoes.filtroPericia : "auto";
  const lojaAtiva = Boolean(opcoes?.lojaAtiva ?? obterEstadoLojaAtiva());
  const modoExclusaoAba = ["poderes", "magias", "inventario"].includes(opcoes?.modoExclusaoAba)
    ? opcoes.modoExclusaoAba
    : null;
  const modoExclusaoAtivo = Boolean(modoExclusaoAba && modoExclusaoAba === abaAtual);
  if (!actor) {
    return {
      nome: "Personagem",
      modoEdicao,
      ehConfig,
      modoExclusaoAba,
      modoExclusaoAtivo,
      lojaAtiva,
      podeEditar: false,
      emCombate: false,
      temSaqueRapido: false,
      temBandoleiraPocoes: false,
      cd: 10,
      conjuracaoLabel: "",
      pvTemp: 0,
      pmTemp: 0,
      defesaAtributo: "des",
      defesaOutros: 0,
      atributosOpcoes: ROTULOS_ATRIBUTOS.map(({ key, label }) => ({ key, label, selected: key === "des" })),
      rdGeral: 0,
      sobrecarregado: false,
      pdaTotal: 0,
      resistenciasLista: [],
      imunidadesCondicoes: [],
      sentidosLista: [],
      biografiaTexto: "",
      diarioTexto: "",
      atributos: [],
      pericias: [],
      filtroPericia,
      ehFiltroAuto: filtroPericia === "auto",
      ehFiltroTodas: filtroPericia === "todas",
      ehFiltroTreinadas: filtroPericia === "treinadas",
      periciasVisiveis: [],
      periciasOutras: [],
      armas: [],
      poderes: [],
      gruposPoderes: [],
      magias: [],
      magiasPorCirculo: [],
      equipamentos: [],
      ataquesCombate: [],
      empunhados: [],
      magiasCombate: [],
      catalisadores: [],
      consumiveisCombate: [],
      poderesCombate: [],
      combateTotalCount: 0,
      temRdImunidadesOuSentidos: false,
      exibirMagiasCombate: false,
      temConteudoCombate: false,
      carga: { value: 0, limit: 10, max: 20, pct: 0, encumbered: false },
      vestidosCount: 0,
      empunhadosCount: 0,
      itensEquipados: [],
      itensMochila: [],
      itensInventarioTotal: 0,
      tamanho: "med",
      tamanhoLabel: "Médio",
      tamanhosOpcoes: TAMANHOS_T20.map((t) => ({ ...t, selected: t.key === "med" })),
      tipoCriaturaKey: "hum",
      tipoCriatura: "Humanoide",
      tiposCriaturaOpcoes: TIPOS_CRIATURA_T20.map((t) => ({ ...t, selected: t.key === "hum" })),
      profArmasLista: [],
      profArmadurasLista: [],
      idiomasLista: [],
      deslocamentosExtras: [],
      efeitos: [],
      auditoria: { passos: [] },
      molduraCarta: true,
      lateralAberta: true,
      ehDiario: abaAtual === "diario",
    };
  }
  const sys = actor.system || {};
  const atrs = sys.atributos || {};
  const attrs = sys.attributes || {};
  const det = sys.detalhes || {};
  const pers = sys.pericias || {};
  const din = sys.dinheiro || {};
  const itens = actor.items?.contents || (Array.isArray(actor.items) ? actor.items : []);
  const todosEfeitos = coletarTodosEfeitosDoAtor(actor);

  const emCombate =
    typeof opcoes?.emCombate === "boolean"
      ? opcoes.emCombate
      : Boolean(
          globalThis.game?.combat?.started &&
            Array.from(globalThis.game.combat.combatants?.values?.() || globalThis.game.combat.combatants || []).some(
              (c) => c?.actorId === actor.id || c?.actor?.id === actor.id
            )
        );

  const temSaqueRapido = itens.some((i) => {
    const n = String(i?.name || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
    return n === "saque rapido";
  });

  const temBandoleiraPocoes = itens.some((i) => isItemEquipado(i) && /bandoleira/i.test(i?.name || ""));

  const atributos = ROTULOS_ATRIBUTOS.map(({ key, label, nome }) => {
    const val = Number(atrs[key]?.value ?? 0);
    const base = Number(atrs[key]?.base ?? atrs[key]?.value ?? 0);
    const racial = Number(atrs[key]?.racial ?? 0);
    return {
      key,
      label,
      nome,
      value: val,
      base,
      racial,
      sinal: val >= 0 ? "+" : "",
      negativo: val < 0,
    };
  });

  const classes =
    itens
      .filter((i) => i.type === "classe")
      .map((c) => `${c.name} ${c.system?.niveis ?? 1}`)
      .join(" / ") || "Sem classe";

  const pericias = Object.entries(pers)
    .map(([sigla, p]) => {
      const val = Number(p?.value ?? p?.outros ?? 0);
      const regra = obterRegraPericiaT20(sigla);
      const treinado = Boolean(p?.treinado);
      const atributoKey = String(p?.atributo || "for").toLowerCase();
      return {
        key: sigla,
        sigla: sigla.toUpperCase(),
        nome: _resolverNomePericia(sigla, p),
        atributo: atributoKey.toUpperCase(),
        atributoKey,
        treinado,
        st: regra.st,
        pda: regra.pda,
        tatico: regra.tatico,
        bloqueada: Boolean(regra.st && !treinado),
        outros: Number(p?.outros ?? 0),
        custom: Boolean(p?.custom || (sigla.startsWith("ofic") && sigla !== "ofic")),
        valor: val,
        sinal: val >= 0 ? "+" : "",
        negativo: val < 0,
      };
    })
    .sort((a, b) => Number(b.treinado) - Number(a.treinado) || a.nome.localeCompare(b.nome, "pt-BR"));

  const { visiveis: periciasVisiveis, outras: periciasOutras } = filtrarPericiasPorCena(pericias, {
    filtro: filtroPericia,
    emCombate,
  });

  const favoritosIds = Array.isArray(actor.flags?.[MODULE_ID]?.combateFavoritos)
    ? actor.flags[MODULE_ID].combateFavoritos
    : [];
  const favSet = new Set(favoritosIds);

  const mapItem = (i) => {
    const id = i.id || i._id || "";
    const cls = classificarItemCombateEInventario(i);
    const preco = Math.max(0, Number(i.system?.preco || 0));
    const podeVender = Boolean(lojaAtiva && TIPOS_ITENS_NEGOCIAVEIS_T20.has(i.type) && preco > 0);
    const precoVenda = podeVender ? calcularPrecoLojaT20(preco, { operacao: "vender" }) : 0;
    return {
      id,
      name: i.name,
      img: i.img || "icons/svg/item-bag.svg",
      type: i.type,
      qtd: Number(i.system?.qtd ?? 1),
      espacos: Number(i.system?.espacos ?? 0),
      preco,
      precoVenda,
      podeVender,
      dano: i.system?.dano || i.system?.rolls?.find?.((r) => r.type === "dano")?.parts?.[0]?.[0] || "",
      critico: i.system?.criticoM ? `${i.system.criticoM}/${i.system.criticoX || 2}x` : "",
      circulo: i.system?.circulo ?? "",
      custoPm: i.system?.ativacao?.custo ?? "",
      execucao: i.system?.ativacao?.execucao ?? "",
      tipo: i.system?.tipo || "",
      tipoPoder: i.system?.tipo || "",
      subtipo: i.system?.subtipo || "",
      origemEscolha: i.flags?.[MODULE_ID]?.origemEscolha || null,
      categoria: cls.categoria,
      equipavel: cls.equipavel,
      ehEmpunhavel: cls.ehEmpunhavel,
      ehVestivel: cls.ehVestivel,
      natural: cls.natural,
      catLabel: cls.natural ? "Arma Natural" : "",
      equipado: isItemEquipado(i),
      combateFavorito: favSet.has(id),
      favoritoCombate: favSet.has(id),
      system: i.system,
    };
  };

  const skinAtual = obterSkinDoAtor(actor);
  const molduraAtual = obterMolduraDoAtor(actor);
  const auditoria = gerarLogAuditoriaFichaT20(actor);
  const molduraFlag = actor.flags?.[MODULE_ID]?.molduraCarta;
  const molduraCarta = molduraFlag === undefined ? true : Boolean(molduraFlag);
  const molduraVars = molduraAtual.overlayUrl
    ? `--t20-sheet-overlay-url:url('${molduraAtual.overlayUrl}')`
    : "";

  const armas = itens.filter((i) => i.type === "arma").map(mapItem);
  const poderes = itens.filter((i) => i.type === "poder").map(mapItem);
  const gruposPoderes = agruparPoderesPorOrigemENivel(poderes, actor);
  const magias = itens.filter((i) => i.type === "magia").map(mapItem);
  const magiasPorCirculo = agruparMagiasPorCirculo(magias);
  const equipamentos = itens.filter((i) => ["equipamento", "consumivel", "tesouro"].includes(i.type)).map(mapItem);
  const itensFisicosMapeados = itens
    .filter((i) => ["arma", "equipamento", "consumivel", "tesouro"].includes(i.type))
    .map(mapItem);
  // Armas naturais nunca vão para Mochila & Guardados
  const itensEquipados = itensFisicosMapeados.filter((i) => i.equipado || i.natural);
  const itensMochila = itensFisicosMapeados.filter((i) => !i.equipado && !i.natural);

  const {
    ataquesCombate,
    empunhados,
    magiasCombate,
    catalisadores,
    consumiveisCombate,
    poderesCombate,
  } = extrairSecoesCombate(itensFisicosMapeados, poderes, magias, {
    temSaqueRapido,
    temBandoleiraPocoes,
    favoritosIds,
  });
  const combateTotalCount =
    ataquesCombate.length + magiasCombate.length + poderesCombate.length + consumiveisCombate.length;

  const { carga, pdaTotal, sobrecarregado, vestidosCount, empunhadosCount } = calcularCargaEPDA(actor, itens);
  const {
    profArmasLista,
    profArmadurasLista,
    idiomasLista,
    tamanhoLabel,
    deslocamentosExtras,
  } = extrairProficienciasEIdiomas(sys);

  const nivel = Number(attrs.nivel?.value ?? 1);
  const conjuracaoRaw = String(attrs.conjuracao || "").trim();
  const conjuracaoKey = (conjuracaoRaw || "int").toLowerCase();
  const cdDireta = Number(attrs.cd?.value ?? attrs.cd);
  const cd = Number.isFinite(cdDireta) && cdDireta > 0
    ? cdDireta
    : 10 + Math.floor(nivel / 2) + Number(atrs[conjuracaoKey]?.value ?? 0);
  const conjuracaoLabel = conjuracaoRaw ? conjuracaoRaw.toUpperCase() : "";

  const pvTemp = Number(attrs.pv?.temp ?? 0);
  const pmTemp = Number(attrs.pm?.temp ?? 0);
  const defesaAtributo = String(attrs.defesa?.atributo ?? "des").toLowerCase();
  const defesaOutros = Number(attrs.defesa?.outros ?? 0);
  const atributosOpcoes = ROTULOS_ATRIBUTOS.map(({ key, label }) => ({
    key,
    label,
    selected: key === defesaAtributo,
  }));
  const tamanho = String(sys.tracos?.tamanho || "med").toLowerCase();
  const tamanhosOpcoes = TAMANHOS_T20.map(({ key, label }) => ({
    key,
    label,
    selected: key === tamanho,
  }));
  const tipoCriaturaKey = String(det.tipo || "hum").trim().toLowerCase() || "hum";
  const tipoCriatura = traduzirTipoCriaturaT20(det.tipo);
  const tiposCriaturaOpcoes = TIPOS_CRIATURA_T20.map(({ key, label }) => ({
    key,
    label,
    selected: key === tipoCriaturaKey,
  }));

  // RD & Resistências a Dano
  const resistenciasLista = [];
  let rdGeral = 0;
  for (const [chave, entry] of Object.entries(sys.tracos?.resistencias || {})) {
    if (!entry || typeof entry !== "object") continue;
    const k = String(chave || "").toLowerCase();
    const nomeTipo = k in NOMES_RESISTENCIAS_T20 ? NOMES_RESISTENCIAS_T20[k] : _capitalizarTermo(chave);
    const valBruto = entry.value ?? ((Number(entry.base || 0) + Number(entry.bonus || 0)) || 0);
    const val = Number(valBruto) || 0;
    if (entry.imunidade) {
      resistenciasLista.push(`Imune a ${nomeTipo || "Dano"}`);
    } else if (entry.vulnerabilidade) {
      resistenciasLista.push(`Vulnerável a ${nomeTipo || "Dano"}`);
    }
    if (val > 0) {
      resistenciasLista.push(nomeTipo ? `RD ${nomeTipo} ${val}` : `RD ${val}`);
      if (k === "dano") rdGeral = val;
    }
  }

  // Imunidades a Condições (Array / Set + custom)
  const imunidadesSet = new Set();
  for (const rawIc of _normalizarColecaoTexto(sys.tracos?.ic?.value)) {
    const label = _traduzirChaveT20(rawIc, NOMES_IMUNIDADES_T20, globalThis.CONFIG?.T20?.conditionTypes);
    if (label) imunidadesSet.add(label);
  }
  for (const customIc of String(sys.tracos?.ic?.custom || "").split(/[,;]/)) {
    const limpo = customIc.trim();
    if (limpo) imunidadesSet.add(limpo);
  }
  const imunidadesCondicoes = Array.from(imunidadesSet);

  // Sentidos (Array / Set + custom)
  const sentidosSet = new Set();
  for (const rawSent of _normalizarColecaoTexto(attrs.sentidos?.value)) {
    const label = _traduzirChaveT20(rawSent, NOMES_SENTIDOS_T20, globalThis.CONFIG?.T20?.senses);
    if (label) sentidosSet.add(label);
  }
  for (const customSent of String(attrs.sentidos?.custom || "").split(/[,;]/)) {
    const limpo = customSent.trim();
    if (limpo) sentidosSet.add(limpo);
  }
  const sentidosLista = Array.from(sentidosSet);

  const biografiaTexto = _htmlParaTextoPlano(det.biografia?.value ?? det.biography?.value ?? "");
  const diarioTexto = _htmlParaTextoPlano(det.diario?.value ?? "");
  const podeEditar = Boolean(actor.isOwner || globalThis.game?.user?.isGM);
  const exibirAbaMagias = atorPossuiMagiasOuConjuracao(actor);
  const abaEfetiva = !exibirAbaMagias && abaAtual === "magias" ? "combate" : abaAtual;
  const temRdImunidadesOuSentidos = Boolean(
    resistenciasLista.length || imunidadesCondicoes.length || sentidosLista.length
  );
  const exibirMagiasCombate = Boolean(exibirAbaMagias && magiasCombate.length);
  const temConteudoCombate = Boolean(
    ataquesCombate.length ||
      temRdImunidadesOuSentidos ||
      exibirMagiasCombate ||
      consumiveisCombate.length ||
      poderesCombate.length
  );

  return {
    id: actor.id || "",
    nome: actor.name || "Personagem",
    img: actor.img || "icons/svg/mystery-man.svg",
    modoEdicao,
    emCombate,
    temSaqueRapido,
    temBandoleiraPocoes,
    raca: det.raca || "—",
    origem: det.origem || "—",
    divindade: det.divindade || "Não devoto",
    classes,
    nivel,
    cd,
    conjuracaoLabel,
    rdGeral,
    sobrecarregado,
    pdaTotal,
    resistenciasLista,
    imunidadesCondicoes,
    sentidosLista,
    biografiaTexto,
    diarioTexto,
    podeEditar,
    lojaAtiva,
    pvAtual: Number(attrs.pv?.value ?? 0),
    pvMax: Number(attrs.pv?.max ?? 0),
    pvTemp,
    pvPct: Math.max(0, Math.min(100, Math.round((Number(attrs.pv?.value ?? 0) / Math.max(1, Number(attrs.pv?.max ?? 1))) * 100))),
    pmAtual: Number(attrs.pm?.value ?? 0),
    pmMax: Number(attrs.pm?.max ?? 0),
    pmTemp,
    pmPct: Math.max(0, Math.min(100, Math.round((Number(attrs.pm?.value ?? 0) / Math.max(1, Number(attrs.pm?.max ?? 1))) * 100))),
    defesa: Number(attrs.defesa?.value ?? attrs.defesa?.base ?? 10),
    defesaAtributo,
    defesaOutros,
    atributosOpcoes,
    deslocamento: resolverValorDeslocamentoT20(attrs.movement?.walk, 9),
    deslocamentosExtras,
    tamanho,
    tamanhoLabel,
    tamanhosOpcoes,
    tipoCriaturaKey,
    tipoCriatura,
    tiposCriaturaOpcoes,
    profArmasLista,
    profArmadurasLista,
    idiomasLista,
    dinheiro: {
      to: Number(din.to || 0),
      tp: Number(din.tp ?? din.ts ?? 0),
      ts: Number(din.tp ?? din.ts ?? 0),
      tc: Number(din.tc || 0),
    },
    atributos,
    pericias,
    filtroPericia,
    ehFiltroAuto: filtroPericia === "auto",
    ehFiltroTodas: filtroPericia === "todas",
    ehFiltroTreinadas: filtroPericia === "treinadas",
    periciasVisiveis,
    periciasOutras,
    armas,
    poderes,
    gruposPoderes,
    magias,
    magiasPorCirculo,
    modoExclusaoAba,
    modoExclusaoAtivo,
    equipamentos,
    ataquesCombate,
    empunhados,
    magiasCombate,
    catalisadores,
    consumiveisCombate,
    poderesCombate,
    combateTotalCount,
    temRdImunidadesOuSentidos,
    exibirMagiasCombate,
    temConteudoCombate,
    carga,
    vestidosCount,
    empunhadosCount,
    itensEquipados,
    itensMochila,
    itensInventarioTotal: itensFisicosMapeados.length,
    efeitos: todosEfeitos.map(({ id, uuid, name, img, disabled, origem }) => ({
      id,
      uuid,
      name,
      img,
      disabled,
      origem,
    })),
    skinAtual,
    molduraAtual,
    molduraStyle: molduraVars,
    molduraCarta,
    lateralAberta,
    auditoria,
    exibirAbaMagias,
    abaAtual: abaEfetiva,
    ehCombate: abaEfetiva === "combate",
    ehPoderes: abaEfetiva === "poderes",
    ehMagias: exibirAbaMagias && abaEfetiva === "magias",
    ehInventario: abaEfetiva === "inventario",
    ehDiario: abaEfetiva === "diario",
    ehAuditoria: abaEfetiva === "auditoria",
    ehConfig,
  };
}

const PODERES_CONJURACAO_T20 = new Set([
  "magias",
  "caminho do arcanista",
  "tatuagem mistica",
  "cancao dos mares",
  "magia das fadas",
  "amiga das plantas",
  "pratica arcana",
  "heranca feerica",
  "truque de magia",
]);

/**
 * Verifica se o ator possui ao menos 1 magia ou poder/habilidade que concede conjuração/magia.
 * Usado para exibir ou ocultar automaticamente a aba Magias na ficha do Parasita.
 */
export function atorPossuiMagiasOuConjuracao(actor) {
  if (!actor) return false;
  const itens = actor.items?.contents || (Array.isArray(actor.items) ? actor.items : []);
  for (const it of itens) {
    if (!it) continue;
    if (it.type === "magia") return true;
    if (it.type === "poder") {
      const nomeNorm = String(it.name || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();
      if (PODERES_CONJURACAO_T20.has(nomeNorm)) return true;
      const descNorm = String(it.system?.description?.value || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
      if (
        descNorm.includes("aprende e pode lancar") ||
        descNorm.includes("voce aprende a magia") ||
        descNorm.includes("pode lancar magias")
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Coleta todos os ActiveEffects aplicáveis ao ator:
 * `actor.allApplicableEffects()`, `actor.appliedEffects`, `actor.effects` e efeitos de itens com `transfer: true`,
 * deduplicando por `uuid` / `id` e preservando a origem (`"Ficha"` ou nome do Item).
 */
export function coletarTodosEfeitosDoAtor(actor) {
  if (!actor) return [];
  const vistos = new Set();
  const resultado = [];

  const adicionar = (ef, origemFallback = "Ficha") => {
    if (!ef) return;
    const id = String(ef.id || ef._id || "");
    const uuid = String(ef.uuid || "");
    const parentId = String(ef.parent?.id || ef.parent?._id || "actor");
    const chave = uuid || (id ? `${parentId}:${id}` : "");
    if (chave && vistos.has(chave)) return;
    if (chave) vistos.add(chave);

    const origem =
      ef.parent?.documentName === "Item" ? ef.parent.name || origemFallback : origemFallback;

    resultado.push({
      id,
      uuid,
      name: ef.name || ef.label || "Efeito",
      img: ef.img || ef.icon || "icons/svg/aura.svg",
      disabled: Boolean(ef.disabled),
      origem,
      doc: ef,
    });
  };

  if (typeof actor.allApplicableEffects === "function") {
    try {
      for (const ef of actor.allApplicableEffects()) {
        adicionar(ef);
      }
    } catch {
      // fallback para coleções diretas
    }
  }

  const aplicados =
    actor.appliedEffects?.contents || (Array.isArray(actor.appliedEffects) ? actor.appliedEffects : []);
  for (const ef of aplicados) adicionar(ef);

  const diretos = actor.effects?.contents || (Array.isArray(actor.effects) ? actor.effects : []);
  for (const ef of diretos) adicionar(ef, "Ficha");

  const itens = actor.items?.contents || (Array.isArray(actor.items) ? actor.items : []);
  for (const it of itens) {
    const efItem = it?.effects?.contents || (Array.isArray(it?.effects) ? it.effects : []);
    for (const ef of efItem) {
      if (ef?.transfer === true) {
        adicionar(ef, it.name || "Item");
      }
    }
  }

  return resultado;
}

async function _resolverEfeitoDoAtor(actor, { effectId = "", effectUuid = "" } = {}) {
  if (!actor) return null;
  if (effectId) {
    const direto = actor.effects?.get?.(effectId);
    if (direto) return direto;
  }
  const todos = coletarTodosEfeitosDoAtor(actor);
  const encontrado = todos.find(
    (e) => (effectUuid && e.uuid === effectUuid) || (effectId && e.id === effectId)
  );
  if (encontrado?.doc) return encontrado.doc;
  if (effectUuid && typeof globalThis.fromUuid === "function") {
    try {
      return (await globalThis.fromUuid(effectUuid)) || null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Monta o patch de atualização de imagem do ator para `actor.update(...)`.
 * Atualiza também `prototypeToken.texture.src` quando o token ainda está vazio,
 * usando o ícone padrão `mystery-man.svg` ou acompanhando o `actor.img` anterior
 * (sem sobrescrever tokens customizados). Função pura para testes unitários.
 *
 * @param {Record<string, any> | null | undefined} actor
 * @param {string} novoCaminho
 * @returns {Record<string, string>}
 */
export function montarPatchImagemAtor(actor, novoCaminho) {
  const caminho = String(novoCaminho || "").trim();
  if (!caminho) return {};
  const patch = { img: caminho };
  const tokenSrc = String(actor?.prototypeToken?.texture?.src || "").trim();
  const imgAtual = String(actor?.img || "").trim();
  if (!tokenSrc || tokenSrc === "icons/svg/mystery-man.svg" || (imgAtual && tokenSrc === imgAtual)) {
    patch["prototypeToken.texture.src"] = caminho;
  }
  return patch;
}

export class ParasitaActorSheet extends _BaseSheet {
  static DEFAULT_OPTIONS = {
    classes: ["parasita-aleatorio", "parasita-actor-sheet", "sheet", "actor"],
    window: {
      title: "Ficha ParasitaAleatório (T20)",
      icon: "fas fa-scroll",
      resizable: true,
    },
    position: { width: 840, height: 700 },
    form: {
      submitOnChange: false,
      closeOnSubmit: false,
    },
    actions: {
      trocarAba: ParasitaActorSheet._onTrocarAba,
      alternarLateral: ParasitaActorSheet._onAlternarLateral,
      alternarMolduraCarta: ParasitaActorSheet._onAlternarMolduraCarta,
      ajustarRecurso: ParasitaActorSheet._onAjustarRecurso,
      abrirWizard: ParasitaActorSheet._onAbrirWizard,
      abrirSkin: ParasitaActorSheet._onAbrirSkin,
      abrirSimplificada: ParasitaActorSheet._onAbrirSimplificada,
      sincronizarVisao: ParasitaActorSheet._onSincronizarVisao,
      abrirItem: ParasitaActorSheet._onAbrirItem,
      rolarAtributo: ParasitaActorSheet._onRolarAtributo,
      rolarPericia: ParasitaActorSheet._onRolarPericia,
      rolarItem: ParasitaActorSheet._onRolarItem,
      editarImagem: ParasitaActorSheet._onEditarImagem,
      salvarDiario: ParasitaActorSheet._onSalvarDiario,
      salvarConfiguracoes: ParasitaActorSheet._onSalvarConfiguracoes,
      alternarModoEdicao: ParasitaActorSheet._onAlternarModoEdicao,
      mudarFiltroPericia: ParasitaActorSheet._onMudarFiltroPericia,
      alternarTreinoPericia: ParasitaActorSheet._onAlternarTreinoPericia,
      adicionarOficio: ParasitaActorSheet._onAdicionarOficio,
      removerOficio: ParasitaActorSheet._onRemoverOficio,
      alternarEquipado: ParasitaActorSheet._onAlternarEquipado,
      criarItemFicha: ParasitaActorSheet._onCriarItemFicha,
      excluirItemFicha: ParasitaActorSheet._onExcluirItemFicha,
      venderItemFicha: ParasitaActorSheet._onVenderItemFicha,
      alternarEfeito: ParasitaActorSheet._onAlternarEfeito,
      criarEfeitoFicha: ParasitaActorSheet._onCriarEfeitoFicha,
      excluirEfeitoFicha: ParasitaActorSheet._onExcluirEfeitoFicha,
      alternarFavoritoCombate: ParasitaActorSheet._onAlternarFavoritoCombate,
      abrirConfigParasita: ParasitaActorSheet._onAbrirConfigParasita,
      alternarModoExclusao: ParasitaActorSheet._onAlternarModoExclusao,
      cancelarModoExclusao: ParasitaActorSheet._onCancelarModoExclusao,
      confirmarExclusaoLote: ParasitaActorSheet._onConfirmarExclusaoLote,
    },
  };

  static PARTS = {
    body: {
      template: `modules/${MODULE_ID}/parasita_aleatorio/templates/parasita-actor-sheet.hbs`,
      scrollable: [".parasita-scroll", ".p-hayd-pericias-scroll", ".p-hayd-conteudo"],
    },
  };

  constructor(options = {}) {
    super(options);
    this._abaAtual = "combate";
    this._lateralAberta = true;
    this._modoEdicao = false;
    this._filtroPericia = "auto";
    this._modoExclusaoAba = null;
  }

  async _prepareContext() {
    return prepararContextoFichaParasita(this.document, this._abaAtual, this._lateralAberta, {
      modoEdicao: this._modoEdicao,
      filtroPericia: this._filtroPericia,
      modoExclusaoAba: this._modoExclusaoAba,
    });
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);
    const el = obterElementoRaizApp(this.element);
    if (!el || !this.document) return;

    aplicarSkinEmElemento(el, obterSkinDoAtor(this.document), this.document);
    const molduraFlag = this.document.flags?.[MODULE_ID]?.molduraCarta;
    const ativa = molduraFlag === undefined ? true : Boolean(molduraFlag);
    el.classList?.toggle?.("p-com-moldura-carta", ativa);

    if (!el._parasitaConfigBound) {
      el._parasitaConfigBound = true;

      el.addEventListener("change", async (ev) => {
        const podeEditarAgora = Boolean(
          this.isEditable || this.document?.isOwner || globalThis.game?.user?.isGM
        );
        if (!podeEditarAgora || !this.document) return;

        const editInput = ev.target?.closest?.("[data-edit-field]");
        if (editInput) {
          // Na aba Configurar o usuário salva explicitamente via botão "Salvar Configurações"
          // para evitar re-renders assíncronos que anulam o clique do botão e concorrem com outros campos.
          if (this._abaAtual === "config") return;
          const { field, value, valid } = extrairValorCampoEditavel(editInput);
          if (!valid || !field || !this.document.update) return;
          const valorAtual = _obterPropriedade(this.document, field);
          const valorNorm = _normalizarValorParaAtor(field, value, valorAtual);
          if (valorAtual !== undefined && valorNorm === valorAtual) return;
          try {
            await this.document.update({ [field]: valorNorm }, { diff: true });
          } catch (err) {
            console.error(`[${MODULE_ID}] Erro ao atualizar campo ${field}:`, err);
            globalThis.ui?.notifications?.error?.(
              `Erro ao salvar configuração (${field}): ${err?.message || err}`
            );
          }
          return;
        }

        const qtdInput = ev.target?.closest?.("[data-item-qtd]");
        if (qtdInput) {
          const itemId = qtdInput.dataset?.itemId || qtdInput.dataset?.itemQtd;
          const item = itemId ? this.document?.items?.get?.(itemId) : null;
          if (!item?.update) return;
          const qtd = Math.max(0, Number(qtdInput.value || 0));
          if (!Number.isFinite(qtd)) return;
          try {
            await item.update({ "system.qtd": qtd });
          } catch (err) {
            console.error(`[${MODULE_ID}] Erro ao atualizar quantidade do item ${itemId}:`, err);
            globalThis.ui?.notifications?.error?.(
              `Erro ao atualizar quantidade: ${err?.message || err}`
            );
          }
        }
      });

      el.addEventListener("submit", async (ev) => {
        ev.preventDefault?.();
        if (this._abaAtual === "config") {
          await ParasitaActorSheet._onSalvarConfiguracoes.call(this);
        }
      });
    }

    if (!el._parasitaDropBound) {
      el._parasitaDropBound = true;
      el.addEventListener("dragover", (ev) => ev.preventDefault());
      el.addEventListener("drop", (ev) => this._onDrop(ev));
    }
  }

  async _onDrop(ev) {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return;
    const TE = globalThis.foundry?.applications?.ux?.TextEditor?.implementation || globalThis.TextEditor;
    let data = null;
    try {
      data = TE?.getDragEventData?.(ev) || JSON.parse(ev?.dataTransfer?.getData?.("text/plain") || "null");
    } catch {
      data = null;
    }
    if (!data || data.type !== "Item") return;
    ev.preventDefault?.();
    return this._onDropItem(ev, data);
  }

  async _onDropItem(_ev, data) {
    if (!this.document?.createEmbeddedDocuments) return null;
    const ItemCls = globalThis.Item;
    const doc = data?.uuid
      ? await globalThis.fromUuid?.(data.uuid).catch(() => null)
      : ItemCls?.fromDropData
        ? await ItemCls.fromDropData(data).catch(() => null)
        : null;
    if (!doc) return null;
    // Evita duplicar se o item já pertence a esta mesma ficha
    if (doc.parent?.id && doc.parent.id === this.document.id) return null;
    const obj = typeof doc.toObject === "function" ? doc.toObject() : structuredClone(doc);
    delete obj._id;
    return this.document.createEmbeddedDocuments("Item", [obj]);
  }

  static _onTrocarAba(_ev, target) {
    const aba = target?.dataset?.aba;
    if (aba) {
      this._abaAtual = aba;
      this._modoExclusaoAba = null;
      this.render();
    }
  }

  static _onAbrirConfigParasita() {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return null;
    return abrirConfiguradorFichaParasita(this.document);
  }

  static _onAlternarModoExclusao(_ev, target) {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return;
    const abaAlvo = target?.dataset?.abaAlvo || this._abaAtual;
    if (!["poderes", "magias", "inventario"].includes(abaAlvo)) return;
    this._modoExclusaoAba = this._modoExclusaoAba === abaAlvo ? null : abaAlvo;
    this.render();
  }

  static _onCancelarModoExclusao() {
    this._modoExclusaoAba = null;
    this.render();
  }

  static async _onConfirmarExclusaoLote() {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return null;
    if (!this.document?.deleteEmbeddedDocuments) return null;
    const root = obterElementoRaizApp(this.element);
    const marcados = root?.querySelectorAll?.(".p-bulk-check:checked") || [];
    const ids = Array.from(
      new Set(
        Array.from(marcados)
          .map((cb) => cb?.dataset?.excluirItemId || cb?.getAttribute?.("data-excluir-item-id") || "")
          .filter(Boolean)
      )
    );
    if (!ids.length) {
      globalThis.ui?.notifications?.warn?.("Nenhum item selecionado para excluir.");
      return null;
    }
    await this.document.deleteEmbeddedDocuments("Item", ids);
    this._modoExclusaoAba = null;
    globalThis.ui?.notifications?.info?.(
      `${ids.length} ${ids.length === 1 ? "item removido" : "itens removidos"} da ficha.`
    );
    this.render();
    return ids;
  }

  static _onAlternarLateral() {
    this._lateralAberta = !this._lateralAberta;
    this.render();
  }

  static async _onAlternarMolduraCarta() {
    if (!this.document?.setFlag) return;
    const atual = this.document.flags?.[MODULE_ID]?.molduraCarta;
    const novo = atual === undefined ? false : !atual;
    await this.document.setFlag(MODULE_ID, "molduraCarta", novo);
    this.render();
  }

  static async _onAjustarRecurso(_ev, target) {
    const recurso = target?.dataset?.recurso;
    const delta = Number(target?.dataset?.delta || 0);
    if (!recurso || !delta || !this.document?.update) return;
    const cur = Number(this.document.system?.attributes?.[recurso]?.value ?? 0);
    const max = Number(this.document.system?.attributes?.[recurso]?.max ?? 999);
    const next = Math.max(0, Math.min(max || 999, cur + delta));
    await this.document.update({ [`system.attributes.${recurso}.value`]: next });
  }

  static _onAbrirWizard() {
    globalThis.ParasitaAleatorio?.abrir?.(this.document);
  }

  static async _onAbrirSkin() {
    await abrirSeletorSkinT20(this.document);
    this.render();
  }

  static _onAbrirSimplificada() {
    abrirFichaSimplificadaT20(this.document);
  }

  static async _onSincronizarVisao() {
    await sincronizarVisaoTokenT20(this.document);
    globalThis.ui?.notifications?.info?.(`Visão T20 sincronizada para ${this.document?.name}!`);
  }

  static _onAbrirItem(_ev, target) {
    const item = this.document?.items?.get?.(target?.dataset?.itemId);
    if (item) item.sheet?.render?.(true);
  }

  static async _onRolarItem(ev, target) {
    const item = this.document?.items?.get?.(target?.dataset?.itemId);
    if (!item) return;
    if (typeof item.roll === "function") {
      return await item.roll({
        configureDialog: !ev?.shiftKey,
        createMessage: true,
        event: ev,
      });
    }
    if (typeof globalThis.game?.tormenta20?.rollItemMacro === "function") {
      return await globalThis.game.tormenta20.rollItemMacro(item.name);
    }
  }

  static async _onRolarAtributo(ev, target) {
    const atr = target?.dataset?.atributo;
    if (atr && typeof this.document?.rollAtributo === "function") {
      return await this.document.rollAtributo(atr, { message: true, event: ev });
    }
  }

  static async _onRolarPericia(ev, target) {
    const sigla = target?.dataset?.pericia;
    if (!sigla) return;
    const regra = obterRegraPericiaT20(sigla);
    const perData = this.document?.system?.pericias?.[sigla];
    const treinado = Boolean(perData?.treinado);
    if (regra.st && !treinado && !ev?.shiftKey) {
      const nomePer = _resolverNomePericia(sigla, perData);
      globalThis.ui?.notifications?.warn?.(
        `⚠️ ${nomePer}* exige treinamento em Tormenta20! (Segure Shift ao clicar para forçar a rolagem.)`
      );
      return;
    }
    if (typeof this.document?.rollPericia === "function") {
      return await this.document.rollPericia(sigla, { message: true, event: ev });
    }
  }

  static _onAlternarModoEdicao() {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return;
    this._modoEdicao = !this._modoEdicao;
    this.render();
  }

  static _onMudarFiltroPericia(_ev, target) {
    const filtro = target?.dataset?.filtro;
    if (["auto", "todas", "treinadas"].includes(filtro)) {
      this._filtroPericia = filtro;
      this.render();
    }
  }

  static async _onAlternarTreinoPericia(_ev, target) {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return;
    const sigla = target?.dataset?.pericia;
    if (!sigla || !this.document?.update) return;
    const atualRaw = this.document.system?.pericias?.[sigla]?.treinado;
    const proximo = typeof atualRaw === "number" ? (atualRaw ? 0 : 1) : !Boolean(atualRaw);
    await this.document.update({ [`system.pericias.${sigla}.treinado`]: proximo }, { diff: true });
  }

  static async _onAdicionarOficio() {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return;
    if (!this.document?.update) return;
    const pers = this.document.system?.pericias || {};
    let idx = 1;
    while (pers[`ofic${idx}`]) idx += 1;
    const chave = `ofic${idx}`;
    const root = obterElementoRaizApp(this.element);
    const inputEl = root?.querySelector?.('input[name="novoOficioNome"]');
    const nomeInformado = String(inputEl?.value || "").trim();
    const rotulo = nomeInformado
      ? /^of[ií]cio\b/i.test(nomeInformado)
        ? nomeInformado
        : `Ofício (${nomeInformado})`
      : `Ofício (Novo ${idx})`;
    await this.document.update({
      [`system.pericias.${chave}`]: {
        label: rotulo,
        atributo: "int",
        treinado: true,
        outros: 0,
        custom: true,
      },
    });
    if (inputEl) inputEl.value = "";
  }

  static async _onRemoverOficio(_ev, target) {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return;
    const sigla = target?.dataset?.pericia;
    if (!sigla || !sigla.startsWith("ofic") || sigla === "ofic" || !this.document?.update) return;
    await this.document.update({ [`system.pericias.-=${sigla}`]: null });
  }

  static async _onAlternarEquipado(_ev, target) {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return;
    const item = this.document?.items?.get?.(target?.dataset?.itemId);
    if (!item?.update) return;
    if (!isItemEquipado(item) && classificarItemCombateEInventario(item).ehEmpunhavel) {
      const itensAtor = this.document?.items?.contents || Array.from(this.document?.items?.values?.() || []);
      const empunhadosAtuais = itensAtor.filter(
        (i) => i && i.id !== item.id && isItemEquipado(i) && classificarItemCombateEInventario(i).ehEmpunhavel
      ).length;
      if (empunhadosAtuais >= 2) {
        globalThis.ui?.notifications?.warn?.("Regra T20: você já tem 2 itens empunhados nas mãos.");
      }
    }
    const patch = montarPatchToggleEquipado(item, this.document);
    await item.update(patch);
  }

  static async _onAlternarFavoritoCombate(_ev, target) {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return;
    const itemId = target?.dataset?.itemId;
    if (!itemId || !this.document?.setFlag) return;
    const atuais = Array.isArray(this.document.flags?.[MODULE_ID]?.combateFavoritos)
      ? this.document.flags[MODULE_ID].combateFavoritos
      : [];
    const existe = atuais.includes(itemId);
    const novaLista = existe ? atuais.filter((id) => id !== itemId) : [...atuais, itemId];
    await this.document.setFlag(MODULE_ID, "combateFavoritos", novaLista);
    this.render();
  }

  static async _onCriarItemFicha(_ev, target) {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return;
    if (!this.document?.createEmbeddedDocuments) return;
    const tipo = target?.dataset?.itemType || "equipamento";
    const nomesPadrao = {
      arma: "Nova Arma",
      equipamento: "Novo Equipamento / Item Geral",
      consumivel: "Novo Consumível",
      tesouro: "Novo Tesouro / Item Geral",
      poder: "Novo Poder",
      magia: "Nova Magia",
    };
    const [criado] = (await this.document.createEmbeddedDocuments("Item", [
      {
        name: nomesPadrao[tipo] || "Novo Item",
        type: tipo,
      },
    ])) || [];
    if (criado) criado.sheet?.render?.(true);
  }

  static async _onExcluirItemFicha(_ev, target) {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return;
    const itemId = target?.dataset?.itemId;
    if (!itemId) return;
    const item = this.document?.items?.get?.(itemId);
    if (item?.delete) await item.delete();
    else if (this.document?.deleteEmbeddedDocuments) {
      await this.document.deleteEmbeddedDocuments("Item", [itemId]);
    }
  }

  static async _onVenderItemFicha(_ev, target) {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return;
    if (!obterEstadoLojaAtiva()) {
      globalThis.ui?.notifications?.warn?.("A loja está desativada pelo Mestre no momento.");
      return;
    }
    const itemId = target?.dataset?.itemId;
    const item = itemId ? this.document?.items?.get?.(itemId) : null;
    if (!item) return;

    const precoBase = Math.max(0, Number(item.system?.preco || 0));
    if (!TIPOS_ITENS_NEGOCIAVEIS_T20.has(item.type) || precoBase <= 0) {
      globalThis.ui?.notifications?.warn?.("Este item não possui valor negociável para venda.");
      return;
    }

    const lojas = listarLojasAtivas(null, { excluirActorId: this.document?.id }).filter(
      (l) => l && l.id !== this.document?.id && l.type !== "character"
    );
    if (!lojas.length) {
      globalThis.ui?.notifications?.warn?.("Nenhuma loja ativa disponível no mundo para receber a venda.");
      return;
    }

    let lojaAlvo = lojas[0];
    if (lojas.length === 1) {
      const valorVenda = calcularPrecoLojaT20(precoBase, { operacao: "vender" });
      const confirmado = await abrirDialogoParasita({
        tipo: "confirm",
        title: "Confirmar Venda na Loja",
        width: 440,
        content: `<p>Deseja vender <strong>1× ${escapeHtml(item.name)}</strong> para <strong>${escapeHtml(lojaAlvo.name)}</strong> por <strong>+T$ ${valorVenda}</strong>?</p>`,
      });
      if (!confirmado) return;
    } else {
      const valorVenda = calcularPrecoLojaT20(precoBase, { operacao: "vender" });
      const opcoesHtml = lojas
        .map((l) => `<option value="${escapeHtml(l.id)}">${escapeHtml(l.name)}</option>`)
        .join("");
      const lojaIdEscolhida = await abrirDialogoParasita({
        tipo: "prompt",
        title: "Escolher Loja para Venda",
        width: 460,
        content: `
          <p>Vender <strong>1× ${escapeHtml(item.name)}</strong> (valor base de venda: <strong>+T$ ${valorVenda}</strong>):</p>
          <div class="form-group">
            <label>Loja Ativa</label>
            <select name="lojaActorId">${opcoesHtml}</select>
          </div>
        `,
        ok: {
          label: "Vender",
          icon: "fas fa-coins",
          callback: (_evDlg, _btn, dialog) =>
            dialog?.element?.querySelector?.('[name="lojaActorId"]')?.value || "",
        },
      });
      if (!lojaIdEscolhida) return;
      lojaAlvo = lojas.find((l) => l.id === lojaIdEscolhida) || null;
      if (!lojaAlvo) return;
    }

    if (globalThis.game?.user?.isGM) {
      const res = await executarVendaLojaT20(lojaAlvo, this.document, item.id, 1);
      if (!res?.ok) {
        globalThis.ui?.notifications?.warn?.(res?.motivo || "Não foi possível concluir a venda.");
        return;
      }
      globalThis.ui?.notifications?.info?.(
        `Vendeu ${res.qtd}× ${res.itemNome} para ${lojaAlvo.name} por +T$ ${res.valorRecebidoTS}.`
      );
    } else {
      await emitirAcaoParasitaSocket("itemPileAction", {
        acao: "vender",
        origemId: lojaAlvo.id,
        destinoId: this.document.id,
        itemId: item.id,
        quantidade: 1,
      });
      globalThis.ui?.notifications?.info?.(
        `Solicitação de venda de 1× ${item.name} enviada para ${lojaAlvo.name}.`
      );
    }
    this.render();
  }

  static async _onAlternarEfeito(_ev, target) {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return;
    const ef = await _resolverEfeitoDoAtor(this.document, {
      effectId: target?.dataset?.effectId || "",
      effectUuid: target?.dataset?.effectUuid || "",
    });
    if (!ef?.update) return;
    await ef.update({ disabled: !Boolean(ef.disabled) });
  }

  static async _onCriarEfeitoFicha() {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return;
    if (!this.document?.createEmbeddedDocuments) return;
    const [criado] = (await this.document.createEmbeddedDocuments("ActiveEffect", [
      {
        name: "Novo Efeito",
        img: "icons/svg/aura.svg",
        origin: this.document.uuid || "",
        disabled: false,
      },
    ])) || [];
    if (criado) criado.sheet?.render?.(true);
  }

  static async _onExcluirEfeitoFicha(_ev, target) {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return;
    const effectId = target?.dataset?.effectId || "";
    const effectUuid = target?.dataset?.effectUuid || "";
    if (!effectId && !effectUuid) return;
    const ef = await _resolverEfeitoDoAtor(this.document, { effectId, effectUuid });
    if (ef?.delete) await ef.delete();
    else if (effectId && this.document?.deleteEmbeddedDocuments) {
      await this.document.deleteEmbeddedDocuments("ActiveEffect", [effectId]);
    }
  }

  static _onEditarImagem() {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return;
    const FP = globalThis.foundry?.applications?.apps?.FilePicker?.implementation || globalThis.FilePicker;
    if (!FP) return;
    const fp = new FP({
      type: "image",
      current: this.document.img || "",
      callback: async (path) => {
        if (!path) return;
        await this.document.update(montarPatchImagemAtor(this.document, path));
      },
    });
    return fp.browse?.() ?? fp.render?.(true);
  }

  static async _onSalvarDiario() {
    if (!this.document?.isOwner && !globalThis.game?.user?.isGM) return;
    const root = obterElementoRaizApp(this.element);
    const bioRaw = root?.querySelector?.('textarea[name="biografiaTexto"]')?.value ?? "";
    const diarioRaw = root?.querySelector?.('textarea[name="diarioTexto"]')?.value ?? "";
    const bioHtml = _textoPlanoParaHtml(bioRaw);
    const diarioHtml = _textoPlanoParaHtml(diarioRaw);
    await this.document.update({
      "system.detalhes.biografia.value": bioHtml,
      "system.detalhes.diario.value": diarioHtml,
    });
    globalThis.ui?.notifications?.info?.("Diário e Biografia salvos!");
  }

  static async _onSalvarConfiguracoes() {
    const podeEditar = Boolean(
      this.isEditable || this.document?.isOwner || globalThis.game?.user?.isGM
    );
    if (!podeEditar || !this.document?.update) return null;
    const root = obterElementoRaizApp(this.element);
    const patch = coletarPatchConfiguracaoFicha(root, this.document);
    if (!Object.keys(patch).length) {
      globalThis.ui?.notifications?.info?.("Nenhuma alteração pendente para salvar.");
      return null;
    }
    try {
      const res = await this.document.update(patch, { diff: true });
      this.render?.(true);
      globalThis.ui?.notifications?.info?.("Configurações da ficha salvas!");
      return res;
    } catch (err) {
      console.error(`[${MODULE_ID}] Erro ao salvar configurações da ficha:`, err, { patch });
      globalThis.ui?.notifications?.error?.(
        `Erro ao salvar configurações: ${err?.message || err}`
      );
      return null;
    }
  }
}

/**
 * Registra a Ficha ParasitaAleatório como opção oficial de template de ficha de Personagem no Foundry v14.
 */
export function registrarFichaParasitaT20() {
  const cfg = globalThis.foundry?.applications?.apps?.DocumentSheetConfig;
  const ActorCls = globalThis.Actor;
  if (!ActorCls) return false;
  try {
    if (cfg?.registerSheet) {
      cfg.registerSheet(ActorCls, MODULE_ID, ParasitaActorSheet, {
        types: ["character"],
        makeDefault: false,
        label: "Ficha ParasitaAleatório (Estilo Hayd + Skins T20)",
      });
      return true;
    }
    if (globalThis.Actors?.registerSheet) {
      globalThis.Actors.registerSheet(MODULE_ID, ParasitaActorSheet, {
        types: ["character"],
        makeDefault: false,
        label: "Ficha ParasitaAleatório (Estilo Hayd + Skins T20)",
      });
      return true;
    }
  } catch {
    // Ignora se já registrado
  }
  return false;
}
