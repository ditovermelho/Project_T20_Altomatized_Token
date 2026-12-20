/**
 * ParasitaAleatório — Construtor de Golpe Pessoal (Guerreiro — Tormenta20)
 * (Foundry VTT v14 ApplicationV2)
 *
 * Implementa as regras oficiais de Golpe Pessoal (Livro Básico + Heróis de Arton + opcional DB):
 *  - Piso mínimo oficial de 1 PM (corrige custo negativo).
 *  - Crítico oficial T20: multiplica apenas os dados da arma + Brutal (Elemental, Carregado e
 *    Sequencial somam como dados extras sem multiplicar no crítico).
 *  - Lê as armas diretamente da ficha do personagem e cria o poder + ActiveEffect `onuse` em 1 clique.
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { aplicarIconeParasitaNaJanela } from "./ui-helpers.mjs";

export const EFEITOS_GOLPE_PESSOAL = Object.freeze([
  { id: "amplo", nome: "Amplo", custo: 3, fonte: "Básico", escalavel: false, resumo: "Atinge todas as criaturas em alcance curto (inclusive aliados) com um único teste de ataque." },
  { id: "atordoante", nome: "Atordoante", custo: 2, fonte: "Básico", escalavel: false, resumo: "Alvo que sofrer dano fica atordoado por 1 rodada (1×/cena; Fortitude anula)." },
  { id: "destruidor", nome: "Destruidor", custo: 2, fonte: "Básico", escalavel: true, maxQtd: 5, resumo: "+1 no multiplicador de crítico por escolha." },
  { id: "elemental", nome: "Elemental", custo: 2, fonte: "Básico", escalavel: true, maxQtd: 5, resumo: "+2d6 de dano elemental por escolha (Ácido, Eletricidade, Fogo ou Frio)." },
  { id: "letal", nome: "Letal", custo: 2, fonte: "Básico", escalavel: true, maxQtd: 2, resumo: "1× = +2 na margem de ameaça (2 PM); 2× = +5 no total (4 PM)." },
  { id: "conjurador", nome: "Conjurador", custo: 1, fonte: "Básico", escalavel: false, resumo: "Lança uma magia de 1º ou 2º círculo junto ao golpe (+1 PM além do custo da magia)." },
  { id: "sequencial", nome: "Sequencial", custo: 2, fonte: "Heróis", escalavel: false, resumo: "+1d6 de dano, subindo 1 passo a cada acerto na mesma cena (1d6 → 1d8 → 1d10 → 1d12)." },
  { id: "sifao", nome: "Sifão", custo: 2, fonte: "Heróis", escalavel: false, resumo: "Ganha 1 PM temporário a cada 10 pontos de dano rolados (limite por cena = nível)." },
  { id: "avanco", nome: "Avanço", custo: 1, fonte: "Heróis", escalavel: false, resumo: "Move até o seu deslocamento em linha reta antes de atacar." },
  { id: "brutal", nome: "Brutal", custo: 1, fonte: "Básico", escalavel: false, resumo: "+1 dado extra do mesmo tipo da arma (multiplica no crítico)." },
  { id: "carregado", nome: "Carregado", custo: 1, fonte: "Heróis", escalavel: false, resumo: "Gasta ação padrão para energizar; se atacar até a próxima rodada, causa +2d8 de dano." },
  { id: "distante", nome: "Distante", custo: 1, fonte: "Básico", escalavel: false, resumo: "Aumenta o alcance em 1 passo (corpo a corpo → curto → médio → longo)." },
  { id: "impactante", nome: "Impactante", custo: 1, fonte: "Básico", escalavel: false, resumo: "Empurra o alvo 1,5m para cada 10 pontos de dano causados." },
  { id: "penetrante", nome: "Penetrante", custo: 1, fonte: "Básico", escalavel: false, resumo: "Ignora 10 pontos de Redução de Dano (RD) do alvo." },
  { id: "preciso", nome: "Preciso", custo: 1, fonte: "Básico", escalavel: false, resumo: "Rola dois dados no teste de ataque e usa o melhor resultado." },
  { id: "qualquerarma", nome: "Qualquer Arma", custo: 1, fonte: "Básico", escalavel: false, resumo: "Permite usar este Golpe Pessoal com qualquer tipo de arma." },
  { id: "ricocheteante", nome: "Ricocheteante", custo: 1, fonte: "Básico", escalavel: false, resumo: "Arma de arremesso retorna à sua mão após o ataque." },
  { id: "teleguiado", nome: "Teleguiado", custo: 1, fonte: "Básico", escalavel: false, resumo: "Ignora penalidades de camuflagem e cobertura leves." },
  { id: "brando", nome: "Brando", custo: 0, fonte: "Heróis", escalavel: false, resumo: "O golpe causa dano não letal." },
  { id: "paralisante", nome: "Paralisante (DB)", custo: 2, fonte: "DB", db: true, escalavel: false, resumo: "Alvo que sofrer dano fica paralisado por 1 rodada (Fortitude anula)." },
  { id: "desconcertante", nome: "Desconcertante (DB)", custo: 1, fonte: "DB", db: true, escalavel: false, resumo: "Alvo que sofrer dano fica vulnerável por 1 rodada." },
]);

export const REDUCOES_GOLPE_PESSOAL = Object.freeze([
  { id: "nenhuma", nome: "Nenhuma redução", custo: 0, fonte: "Básico", resumo: "Sem restrições adicionais." },
  { id: "lento", nome: "Lento", custo: -2, fonte: "Básico", resumo: "Exige uma ação completa para ser executado." },
  { id: "perto_morte", nome: "Perto da Morte", custo: -2, fonte: "Básico", resumo: "Só pode ser usado com 1/4 ou menos dos seus PV." },
  { id: "sacrificio", nome: "Sacrifício", custo: -2, fonte: "Básico", resumo: "Você perde 10 PV cada vez que usa o golpe." },
  { id: "abertura", nome: "Golpe de Abertura", custo: -2, fonte: "Heróis", resumo: "Só pode ser usado no 1º turno de cada combate." },
  { id: "truque_secreto", nome: "Truque Secreto", custo: -2, fonte: "Heróis", resumo: "Só funciona 1 vez contra cada alvo por cena." },
  { id: "anunciado", nome: "Anunciado (DB)", custo: -1, fonte: "DB", db: true, resumo: "Exige ação de movimento gritando o nome do golpe antes de atacar." },
  { id: "desgastante", nome: "Desgastante (DB)", custo: -1, fonte: "DB", db: true, resumo: "Você fica fatigado após usar o golpe." },
]);

const PASSOS_SEQUENCIAL = [6, 8, 10, 12];

export function parsearDadoSimples(expr = "1d8") {
  const m = String(expr || "1d8").trim().match(/^(\d+)\s*d\s*(\d+)$/i);
  if (!m) return { qtd: 1, faces: 8 };
  return { qtd: Math.max(1, Number(m[1])), faces: Math.max(2, Number(m[2])) };
}

/**
 * Calcula custo em PM (com piso mínimo oficial de 1 PM), margem, multiplicador e estatísticas
 * de dano normal e crítico (regra oficial T20: apenas arma + Brutal multiplicam no crítico).
 * Função pura para cobertura de testes unitários.
 */
export function calcularGolpePessoal({
  danoBase = "1d8",
  critMargem = 20,
  critMult = 2,
  bonusFixo = 0,
  efeitos = {}, // { brutal: true, destruidor: 1, elemental: 1, letal: 1, ... }
  tipoElemental = "Fogo",
  custoMagiaConjurador = 0,
  acertosSequencial = 1,
  reducaoId = "nenhuma",
} = {}) {
  const base = parsearDadoSimples(danoBase);
  let custoBruto = 0;
  const efeitosAtivos = [];

  for (const ef of EFEITOS_GOLPE_PESSOAL) {
    const val = efeitos[ef.id];
    if (!val) continue;
    const qtd = ef.escalavel ? Math.max(1, Math.min(ef.maxQtd || 5, Number(val) || 1)) : 1;
    custoBruto += ef.custo * qtd;
    if (ef.id === "conjurador") {
      custoBruto += Math.max(0, Number(custoMagiaConjurador) || 0);
    }
    efeitosAtivos.push({ ...ef, qtd });
  }

  const reducao = REDUCOES_GOLPE_PESSOAL.find((r) => r.id === reducaoId) || REDUCOES_GOLPE_PESSOAL[0];
  custoBruto += reducao.custo;
  const custoPM = Math.max(1, custoBruto);

  const qtdLetal = efeitos.letal ? Math.min(2, Number(efeitos.letal) || 1) : 0;
  const bonusMargem = qtdLetal === 2 ? 5 : qtdLetal === 1 ? 2 : 0;
  const margemFinal = Math.max(2, Number(critMargem || 20) - bonusMargem);

  const qtdDestruidor = efeitos.destruidor ? Math.max(1, Number(efeitos.destruidor) || 1) : 0;
  const multFinal = Math.max(2, Number(critMult || 2) + qtdDestruidor);

  // Dados que multiplicam no crítico (arma + Brutal)
  const dadosArmaQtd = base.qtd + (efeitos.brutal ? 1 : 0);
  const dadosArmaFaces = base.faces;

  // Dados extras que NÃO multiplicam no crítico (regra oficial T20)
  const dadosExtras = [];
  if (efeitos.elemental) {
    const qEl = Math.max(1, Number(efeitos.elemental) || 1);
    dadosExtras.push({ qtd: 2 * qEl, faces: 6, label: `${2 * qEl}d6 (${tipoElemental})` });
  }
  if (efeitos.carregado) {
    dadosExtras.push({ qtd: 2, faces: 8, label: "2d8 (Carregado)" });
  }
  if (efeitos.sequencial) {
    const idxPasso = Math.min(PASSOS_SEQUENCIAL.length - 1, Math.max(0, (Number(acertosSequencial) || 1) - 1));
    const facesSeq = PASSOS_SEQUENCIAL[idxPasso];
    dadosExtras.push({ qtd: 1, faces: facesSeq, label: `1d${facesSeq} (Sequencial)` });
  }

  const flat = Number(bonusFixo) || 0;
  const minExtras = dadosExtras.reduce((s, d) => s + d.qtd, 0);
  const maxExtras = dadosExtras.reduce((s, d) => s + d.qtd * d.faces, 0);
  const medExtras = dadosExtras.reduce((s, d) => s + d.qtd * ((d.faces + 1) / 2), 0);

  const normalMin = dadosArmaQtd + minExtras + flat;
  const normalMax = dadosArmaQtd * dadosArmaFaces + maxExtras + flat;
  const normalMed = Math.round((dadosArmaQtd * ((dadosArmaFaces + 1) / 2) + medExtras + flat) * 10) / 10;

  const critDadosArma = dadosArmaQtd * multFinal;
  const critMin = critDadosArma + minExtras + flat;
  const critMax = critDadosArma * dadosArmaFaces + maxExtras + flat;
  const critMed = Math.round((critDadosArma * ((dadosArmaFaces + 1) / 2) + medExtras + flat) * 10) / 10;

  const partesFormula = [`${dadosArmaQtd}d${dadosArmaFaces}`];
  for (const ex of dadosExtras) partesFormula.push(`${ex.qtd}d${ex.faces}`);
  if (flat !== 0) partesFormula.push(flat > 0 ? `${flat}` : `${flat}`);

  return {
    custoBruto,
    custoPM,
    margemFinal,
    multFinal,
    formulaNormal: partesFormula.join(" + ").replace(/\+ -/g, "- "),
    formulaCritico: [`${critDadosArma}d${dadosArmaFaces}`, ...dadosExtras.map((e) => `${e.qtd}d${e.faces}`), ...(flat ? [String(flat)] : [])]
      .join(" + ")
      .replace(/\+ -/g, "- "),
    normal: { min: normalMin, med: normalMed, max: normalMax },
    critico: { min: critMin, med: critMed, max: critMax },
    efeitosAtivos,
    reducao,
    dadosExtras,
  };
}

/**
 * Monta o documento oficial `Item` (`type: "poder"`) de Golpe Pessoal pronto para `actor.createEmbeddedDocuments("Item", [...])`.
 */
export function montarItemGolpePessoal({ nomeGolpe = "Golpe Pessoal", nomeArma = "", calculo, tipoElemental = "Fogo" }) {
  const listaEfeitos = calculo.efeitosAtivos
    .map((e) => `<li><strong>${escapeHtml(e.nome)}${e.qtd > 1 ? ` (${e.qtd}×)` : ""}:</strong> ${escapeHtml(e.resumo)}</li>`)
    .join("");
  const blocoRed =
    calculo.reducao?.id !== "nenhuma"
      ? `<p><strong>Redução (${escapeHtml(calculo.reducao.nome)}):</strong> ${escapeHtml(calculo.reducao.resumo)}</p>`
      : "";

  const changes = [];
  if (calculo.efeitosAtivos.some((e) => e.id === "brutal")) {
    changes.push({ key: "dano", value: "1", type: "custom", priority: 0 });
  }
  const el = calculo.efeitosAtivos.find((e) => e.id === "elemental");
  if (el) {
    changes.push({ key: "dano", value: `+${2 * el.qtd}d6`, type: "add", priority: 0 });
  }
  const letal = calculo.efeitosAtivos.find((e) => e.id === "letal");
  if (letal) {
    changes.push({ key: "criticoM", value: letal.qtd >= 2 ? "-5" : "-2", type: "add", priority: 0 });
  }
  const dest = calculo.efeitosAtivos.find((e) => e.id === "destruidor");
  if (dest) {
    changes.push({ key: "criticoX", value: String(dest.qtd), type: "add", priority: 0 });
  }

  return {
    name: `Golpe Pessoal: ${String(nomeGolpe || "Técnica").trim()}`,
    type: "poder",
    img: "icons/skills/melee/strike-sword-orange.webp",
    system: {
      tipo: "classe",
      subtipo: "Guerreiro",
      ativacao: {
        execucao: calculo.reducao?.id === "lento" ? "completa" : "livre",
        custo: calculo.custoPM,
      },
      description: {
        value: `
          <p><strong>Arma:</strong> ${escapeHtml(nomeArma || "Arma escolhida")} · <strong>Custo:</strong> ${calculo.custoPM} PM</p>
          <p><strong>Dano Normal:</strong> ${escapeHtml(calculo.formulaNormal)} (média ${calculo.normal.med}) · <strong>Crítico (${calculo.margemFinal}/×${calculo.multFinal}):</strong> ${escapeHtml(calculo.formulaCritico)} (média ${calculo.critico.med})</p>
          ${listaEfeitos ? `<ul>${listaEfeitos}</ul>` : ""}
          ${blocoRed}
          ${el ? `<p><em>Elemento escolhido: ${escapeHtml(tipoElemental)}</em></p>` : ""}
        `.trim(),
        chat: `Golpe Pessoal (${calculo.custoPM} PM): ${calculo.formulaNormal} | Crít ${calculo.margemFinal}/×${calculo.multFinal}`,
      },
    },
    effects: [
      {
        name: `Golpe Pessoal: ${String(nomeGolpe || "Técnica").trim()}`,
        img: "icons/skills/melee/strike-sword-orange.webp",
        disabled: true,
        transfer: true,
        type: "base",
        changes,
        flags: {
          tormenta20: {
            onuse: true,
            attack: true,
            custo: String(calculo.custoPM),
          },
        },
      },
    ],
  };
}

const BaseAppV2 =
  globalThis.foundry?.applications?.api?.HandlebarsApplicationMixin &&
  globalThis.foundry?.applications?.api?.ApplicationV2
    ? foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2)
    : class {};

export class ParasitaGolpePessoalApp extends BaseAppV2 {
  static DEFAULT_OPTIONS = {
    id: "parasita-golpe-pessoal",
    classes: ["parasita-aleatorio", "parasita-golpe-pessoal"],
    tag: "form",
    window: {
      title: "ParasitaAleatório — Construtor de Golpe Pessoal (T20)",
      icon: "fa-solid fa-burst",
      resizable: true,
    },
    position: {
      width: 720,
      height: 640,
    },
    actions: {
      criarNaFicha: ParasitaGolpePessoalApp._onCriarNaFicha,
      enviarNoChat: ParasitaGolpePessoalApp._onEnviarNoChat,
      resetarGolpe: ParasitaGolpePessoalApp._onResetarGolpe,
    },
  };

  static PARTS = {
    body: {
      template: `modules/${MODULE_ID}/parasita_aleatorio/templates/golpe-pessoal.hbs`,
      scrollable: [".parasita-scroll"],
    },
  };

  static _resolverAtorPersonagemAtual() {
    const controlado = globalThis.canvas?.tokens?.controlled?.[0]?.actor;
    if (controlado?.type === "character" && (controlado.isOwner || globalThis.game?.user?.isGM)) {
      return controlado;
    }
    const placeables = globalThis.canvas?.tokens?.placeables || [];
    const userChar = globalThis.game?.user?.character;
    if (userChar?.type === "character") {
      const emCena = placeables.find((t) => t.actor?.id === userChar.id)?.actor;
      if (emCena) return emCena;
    }
    const emCenaDono = placeables.find(
      (t) =>
        t.actor?.type === "character" &&
        (globalThis.game?.user?.isGM ? t.actor.hasPlayerOwner : t.actor.isOwner)
    )?.actor;
    if (emCenaDono) return emCenaDono;
    if (userChar?.type === "character") return userChar;
    return (globalThis.game?.actors?.contents || []).find((a) => a.type === "character" && a.isOwner) || null;
  }

  constructor(actorOpcional = null, options = {}) {
    super(options);
    this.actor = actorOpcional?.type === "character" ? actorOpcional : ParasitaGolpePessoalApp._resolverAtorPersonagemAtual();
    this.estado = {
      nomeGolpe: "Corte Devastador",
      armaItemId: "",
      nomeArma: "Espada Longa",
      danoBase: "1d8",
      critMargem: 19,
      critMult: 2,
      bonusFixo: 0,
      mostrarDB: false,
      tipoElemental: "Fogo",
      custoMagiaConjurador: 1,
      acertosSequencial: 1,
      reducaoId: "nenhuma",
      efeitos: { brutal: true },
    };
  }

  async _prepareContext() {
    const armasAtor = (this.actor?.items?.contents || [])
      .filter((it) => it.type === "arma")
      .map((it) => ({
        id: it.id,
        name: it.name,
        selected: it.id === this.estado.armaItemId,
      }));

    const efeitosLista = EFEITOS_GOLPE_PESSOAL.filter((e) => this.estado.mostrarDB || !e.db).map((e) => ({
      ...e,
      ativo: Boolean(this.estado.efeitos[e.id]),
      qtd: e.escalavel ? Number(this.estado.efeitos[e.id] || 1) : 1,
    }));

    const reducoesLista = REDUCOES_GOLPE_PESSOAL.filter((r) => this.estado.mostrarDB || !r.db).map((r) => ({
      ...r,
      selected: r.id === this.estado.reducaoId,
    }));

    const calculo = calcularGolpePessoal(this.estado);
    const nivelAtor = Number(this.actor?.system?.attributes?.nivel?.value || 0);
    const alertaLimitePM = nivelAtor > 0 && calculo.custoPM > nivelAtor;

    return {
      estado: this.estado,
      atorNome: this.actor?.name || "",
      temAtor: Boolean(this.actor),
      armasAtor,
      efeitosLista,
      reducoesLista,
      calculo,
      alertaLimitePM,
      nivelAtor,
    };
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    aplicarIconeParasitaNaJanela(this);
    const root = this.element;
    if (!root) return;

    root.querySelectorAll("input[data-ef-check]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const id = cb.dataset.efCheck;
        if (cb.checked) {
          this.estado.efeitos[id] = Number(this.estado.efeitos[id]) || 1;
        } else {
          delete this.estado.efeitos[id];
        }
        this.render();
      });
    });

    root.querySelectorAll("input[data-ef-qtd]").forEach((inp) => {
      inp.addEventListener("change", () => {
        const id = inp.dataset.efQtd;
        this.estado.efeitos[id] = Math.max(1, Number(inp.value) || 1);
        this.render();
      });
    });

    root.querySelectorAll("input:not([data-ef-check]):not([data-ef-qtd]), select").forEach((el) => {
      el.addEventListener("change", () => {
        if (!el.name) return;
        if (el.name === "armaItemId" && el.value && this.actor) {
          const arma = this.actor.items?.get?.(el.value);
          if (arma) {
            this.estado.armaItemId = arma.id;
            this.estado.nomeArma = arma.name;
            const dmg = arma.system?.rolls?.find?.((r) => r.type === "dano")?.parts?.[0]?.[0] || arma.system?.dano || "1d8";
            this.estado.danoBase = String(dmg).match(/\d+d\d+/i)?.[0] || "1d8";
            this.estado.critMargem = Number(arma.system?.criticoM ?? 20);
            this.estado.critMult = Number(arma.system?.criticoX ?? 2);
            this.render();
            return;
          }
        }
        this.estado[el.name] = el.type === "checkbox" ? el.checked : el.type === "number" ? Number(el.value) : el.value;
        this.render();
      });
    });
  }

  static _onResetarGolpe() {
    this.estado.efeitos = {};
    this.estado.reducaoId = "nenhuma";
    this.render();
  }

  static async _onCriarNaFicha() {
    if (!this.actor) {
      globalThis.ui?.notifications?.warn?.("Selecione o token do personagem para criar o Golpe Pessoal na ficha.");
      return;
    }
    const calculo = calcularGolpePessoal(this.estado);
    const itemData = montarItemGolpePessoal({
      nomeGolpe: this.estado.nomeGolpe,
      nomeArma: this.estado.nomeArma,
      calculo,
      tipoElemental: this.estado.tipoElemental,
    });
    const [criado] = await this.actor.createEmbeddedDocuments("Item", [itemData]);
    if (criado) {
      globalThis.ui?.notifications?.info?.(`"${criado.name}" (${calculo.custoPM} PM) adicionado à ficha de ${this.actor.name}!`);
      criado.sheet?.render?.(true);
    }
  }

  static async _onEnviarNoChat() {
    const calculo = calcularGolpePessoal(this.estado);
    await globalThis.ChatMessage?.create?.({
      content: `
        <div class="parasita-chat-card">
          <h3><i class="fa-solid fa-burst"></i> Golpe Pessoal: ${escapeHtml(this.estado.nomeGolpe)} (${calculo.custoPM} PM)</h3>
          <p><strong>Arma:</strong> ${escapeHtml(this.estado.nomeArma)} · <strong>Ameaça:</strong> ${calculo.margemFinal}/×${calculo.multFinal}</p>
          <p><strong>Normal:</strong> ${escapeHtml(calculo.formulaNormal)} (Mín ${calculo.normal.min} · Méd ${calculo.normal.med} · Máx ${calculo.normal.max})</p>
          <p><strong>Crítico:</strong> ${escapeHtml(calculo.formulaCritico)} (Mín ${calculo.critico.min} · Méd ${calculo.critico.med} · Máx ${calculo.critico.max})</p>
        </div>
      `,
    });
  }
}
