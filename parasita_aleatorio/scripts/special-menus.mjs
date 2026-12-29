/**
 * ParasitaAleatório — Menus Especiais de Heróis de Arton
 *
 * 1. Ingredientes Monstruosos (Mestre Cozinheiro — Tudo que Há de Bom):
 *    Catálogo + construtor de ActiveEffects v14 para injetar direto nos pratos da aba Culinária.
 * 2. Mutagenista (Fabricar Mutagênicos & Biochoque):
 *    Diálogo interativo para criar Tonificante / Energizante / Despersonalizante configurados
 *    e rolar Biochoque (Fort CD 10 + 5/teste) aplicando automaticamente os Estágios 1–4.
 * 3. Ritual do Lich (Necromante):
 *    Menu com checklist persistido no ator (Passo 1: Filactério, Passo 2: Poção do Sono Eterno,
 *    Passo 3: O Mago Imortal) + botão para concluir a transformação permanente em Lich.
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { abrirDialogoParasita } from "./ui-helpers.mjs";

const ICON_COZINHEIRO = "modules/t20-extras/img/Icones/Mestre%20Cozinheiro.webp";
const ICON_MUTAGENISTA = "modules/t20-extras/img/Icones/Mutagenista.webp";
const ICON_LICH = "modules/t20-extras/img/Icones/Ritual%20do%20Lich.webp";

// ============================================================================
// 1. INGREDIENTES MONSTRUOSOS (Mestre Cozinheiro — Tudo que Há de Bom)
// ============================================================================
export const INGREDIENTES_MONSTRUOSOS_T20 = Object.freeze([
  {
    id: "carne_monstruosa",
    nome: "Carne Monstruosa",
    resumo: "+5 PV temporários por poder de Mestre Cozinheiro (1 dia).",
    changes: [{ key: "system.attributes.pv.temp", value: "5 * @distincoes.mestre_cozinheiro", type: "add", phase: "initial", priority: 20 }],
    onuse: false,
    onuseNames: [],
  },
  {
    id: "ervas_aromaticas",
    nome: "Ervas Aromáticas",
    resumo: "+1d4 em 1 teste de Misticismo, Ofício, Percepção ou Vontade (+1 passo/outro poder).",
    changes: [{ key: "pericias", value: "1d4", type: "add", phase: "initial", priority: 20 }],
    onuse: true,
    onuseNames: ["Misticismo", "Ofício", "Percepção", "Vontade"],
  },
  {
    id: "especiarias_picantes",
    nome: "Especiarias Picantes",
    resumo: "+1d4 em 1 teste de Acrobacia, Atletismo, Iniciativa ou Reflexos (+1 passo/outro poder).",
    changes: [{ key: "pericias", value: "1d4", type: "add", phase: "initial", priority: 20 }],
    onuse: true,
    onuseNames: ["Acrobacia", "Atletismo", "Iniciativa", "Reflexos"],
  },
  {
    id: "nucleo_temperatura",
    nome: "Núcleo de Temperatura",
    resumo: "Os bônus numéricos e em dados do prato aumentam em +1.",
    changes: [],
    onuse: true,
    onuseNames: [],
  },
  {
    id: "raizes_curativas",
    nome: "Raízes Curativas",
    resumo: "+1d4 em 1 teste de resistência (+1 passo/outro poder).",
    changes: [{ key: "pericias", value: "1d4", type: "add", phase: "initial", priority: 20 }],
    onuse: true,
    onuseNames: ["Fortitude", "Reflexos", "Vontade"],
  },
  {
    id: "sal_azul",
    nome: "Sal Azul",
    resumo: "+1 PM temporário por poder de Mestre Cozinheiro (1 dia).",
    changes: [{ key: "system.attributes.pm.temp", value: "@distincoes.mestre_cozinheiro", type: "add", phase: "initial", priority: 20 }],
    onuse: false,
    onuseNames: [],
  },
]);

export function construirEfeitosIngredientesMonstruosos(idsSelecionados = []) {
  const set = new Set(idsSelecionados || []);
  const efeitos = [];
  for (const ing of INGREDIENTES_MONSTRUOSOS_T20) {
    if (!set.has(ing.id) && !set.has(ing.nome)) continue;
    efeitos.push({
      name: `Ingrediente: ${ing.nome}`,
      type: "base",
      img: ICON_COZINHEIRO,
      disabled: ing.onuse,
      transfer: !ing.onuse,
      description: `<p>${ing.resumo}</p>`,
      duration: { value: 1, units: "days", expiry: null, expired: false },
      system: {
        changes: ing.changes,
        onuse: ing.onuse,
        abilityUse: {
          description: ing.onuse ? ing.resumo : "",
          automatic: false,
          aumenta: false,
          custo: null,
          names: ing.onuseNames,
          types: ing.onuse ? (ing.onuseNames.length ? ["skill"] : ["consumable"]) : [],
        },
      },
      flags: {
        tormenta20: {
          onuse: ing.onuse,
          skill: ing.onuse && ing.onuseNames.length > 0,
          consumable: ing.onuse && ing.onuseNames.length === 0,
          items: ing.onuseNames.join(";"),
        },
      },
    });
  }
  return efeitos;
}

// ============================================================================
// 2. MUTAGENISTA — FABRICAÇÃO & BIOCHOQUE
// ============================================================================
export const ATRIBUTOS_T20 = Object.freeze([
  { id: "for", label: "Força (FOR)" },
  { id: "des", label: "Destreza (DES)" },
  { id: "con", label: "Constituição (CON)" },
  { id: "int", label: "Inteligência (INT)" },
  { id: "sab", label: "Sabedoria (SAB)" },
  { id: "car", label: "Carisma (CAR)" },
]);

export function montarPayloadMutagenico({ tipo = "tonificante", atributo = "for", detalhe = "" } = {}) {
  const atrInfo = ATRIBUTOS_T20.find((a) => a.id === atributo) || ATRIBUTOS_T20[0];
  if (tipo === "energizante") {
    const magia = String(detalhe || "Magia Arcana 1º Círculo").trim();
    return {
      name: `Mutagênico: Energizante (${magia})`,
      type: "consumivel",
      img: ICON_MUTAGENISTA,
      system: {
        tipo: "alchemy",
        subtipo: "Mutagênico",
        preco: 90,
        espacos: 0.5,
        qtd: 1,
        ativacao: { execucao: "action", custo: 0 },
        description: {
          value: `<p><strong>Mutagênico Energizante</strong> (T$ 90, ação padrão, 1 dia). Permite lançar <strong>${escapeHtml(magia)}</strong> (atributo-chave Constituição) como Magia Simulada. <strong>Exaurir (Livre):</strong> reduz o custo em –1 PM até o fim da cena.</p>`,
        },
      },
      effects: [
        {
          name: `Energizante: ${magia}`,
          type: "base",
          img: ICON_MUTAGENISTA,
          disabled: false,
          transfer: false,
          duration: { value: 1, units: "days", expiry: null, expired: false },
          system: { changes: [], onuse: false },
        },
        {
          name: `Energizante (Exaurir): –1 PM em ${magia}`,
          type: "base",
          img: ICON_MUTAGENISTA,
          disabled: true,
          transfer: false,
          system: {
            changes: [{ key: "custo", value: "-1", type: "add", phase: "initial", priority: 20 }],
            onuse: true,
            abilityUse: { description: "Exaurir: –1 PM até o fim da cena", names: [magia], types: ["spell"] },
          },
          flags: { tormenta20: { onuse: true, spell: true, items: magia, durationScene: true } },
        },
      ],
    };
  }

  if (tipo === "despersonalizante") {
    const hab = String(detalhe || "Habilidade Racial").trim();
    return {
      name: `Mutagênico: Despersonalizante (${hab})`,
      type: "consumivel",
      img: ICON_MUTAGENISTA,
      system: {
        tipo: "alchemy",
        subtipo: "Mutagênico",
        preco: 150,
        espacos: 0.5,
        qtd: 1,
        ativacao: { execucao: "action", custo: 0 },
        description: {
          value: `<p><strong>Mutagênico Despersonalizante</strong> (T$ 150, ação padrão, 1 dia). Concede a habilidade racial <strong>${escapeHtml(hab)}</strong>. <strong>Exaurir (Livre):</strong> +1 em ${atrInfo.label} (atributo racial positivo) até o fim da cena.</p>`,
        },
      },
      effects: [
        {
          name: `Despersonalizante: ${hab}`,
          type: "base",
          img: ICON_MUTAGENISTA,
          disabled: false,
          transfer: false,
          duration: { value: 1, units: "days", expiry: null, expired: false },
          system: { changes: [], onuse: false },
        },
        {
          name: `Despersonalizante (Exaurir): +1 ${atrInfo.id.toUpperCase()}`,
          type: "base",
          img: ICON_MUTAGENISTA,
          disabled: false,
          transfer: false,
          system: {
            changes: [{ key: `system.atributos.${atrInfo.id}.value`, value: "1", type: "add", phase: "initial", priority: 20 }],
            onuse: false,
          },
          flags: { tormenta20: { durationScene: true } },
        },
      ],
    };
  }

  // Padrão: Tonificante
  return {
    name: `Mutagênico: Tonificante (+1 ${atrInfo.id.toUpperCase()})`,
    type: "consumivel",
    img: ICON_MUTAGENISTA,
    system: {
      tipo: "alchemy",
      subtipo: "Mutagênico",
      preco: 60,
      espacos: 0.5,
      qtd: 1,
      ativacao: { execucao: "action", custo: 0 },
      description: {
        value: `<p><strong>Mutagênico Tonificante</strong> (T$ 60, ação padrão, 1 dia). Fornece +1 em <strong>${atrInfo.label}</strong> (não oferece PV, PM ou perícias adicionais). <strong>Exaurir (Livre):</strong> +1 adicional até o fim da cena.</p>`,
      },
    },
    effects: [
      {
        name: `Tonificante: +1 ${atrInfo.id.toUpperCase()}`,
        type: "base",
        img: ICON_MUTAGENISTA,
        disabled: false,
        transfer: false,
        duration: { value: 1, units: "days", expiry: null, expired: false },
        system: {
          changes: [{ key: `system.atributos.${atrInfo.id}.value`, value: "1", type: "add", phase: "initial", priority: 20 }],
          onuse: false,
        },
      },
      {
        name: `Tonificante (Exaurir): +1 ${atrInfo.id.toUpperCase()} adicional`,
        type: "base",
        img: ICON_MUTAGENISTA,
        disabled: false,
        transfer: false,
        system: {
          changes: [{ key: `system.atributos.${atrInfo.id}.value`, value: "1", type: "add", phase: "initial", priority: 20 }],
          onuse: false,
        },
        flags: { tormenta20: { durationScene: true } },
      },
    ],
  };
}

export function montarEfeitoBiochoque(estagio) {
  const est = Math.max(1, Math.min(4, Number(estagio || 1)));
  const defs = {
    1: {
      nome: "Biochoque: Estágio 1 (Enjoado)",
      desc: "O mutagênico funciona, mas você fica enjoado.",
      statuses: ["enjoado"],
      changes: [],
    },
    2: {
      nome: "Biochoque: Estágio 2 (–1d12 PV)",
      desc: "O mutagênico não funciona e você perde 1d12 PV.",
      statuses: [],
      changes: [],
    },
    3: {
      nome: "Biochoque: Estágio 3 (Confuso & Fúria)",
      desc: "O mutagênico não funciona, você perde 1d12 PV e fica confuso e em fúria (+2 ataque/dano corpo a corpo).",
      statuses: ["confuso"],
      changes: [
        { key: "system.modificadores.ataque.cac", value: "2", type: "add", phase: "initial", priority: 20 },
        { key: "system.modificadores.dano.cac", value: "2", type: "add", phase: "initial", priority: 20 },
      ],
    },
    4: {
      nome: "Biochoque: Estágio 4 (Mutações Fatais)",
      desc: "Seu corpo sofre mutações desordenadas por 1d4 rodadas. Após isso, você morre.",
      statuses: [],
      changes: [],
    },
  };
  const d = defs[est];
  return {
    name: d.nome,
    type: "base",
    img: ICON_MUTAGENISTA,
    disabled: false,
    transfer: false,
    statuses: d.statuses,
    description: `<p>${d.desc}</p>`,
    system: { changes: d.changes, status: d.statuses[0] || null },
    flags: { tormenta20: { durationScene: est !== 4 } },
  };
}

function _resolverPersonagemMenuEspecial(actorOpcional = null) {
  if (actorOpcional) return actorOpcional;
  const tokAtor = globalThis.canvas?.tokens?.controlled?.[0]?.actor;
  if (tokAtor) return tokAtor;
  if (globalThis.game?.user?.character) return globalThis.game.user.character;
  const todos = globalThis.game?.actors?.contents || [];
  if (globalThis.game?.user?.isGM) {
    return todos.find((a) => a.type === "character") || null;
  }
  return todos.find((a) => a.type === "character" && a.isOwner) || null;
}

export async function abrirMenuMutagenista(actorOpcional = null) {
  const actor = _resolverPersonagemMenuEspecial(actorOpcional);
  if (!actor) {
    ui.notifications?.warn?.("Nenhum personagem de jogador encontrado no Mundo para abrir o Menu do Mutagenista.");
    return null;
  }

  const estadoDia = actor.getFlag?.(MODULE_ID, "biochoqueHoje") || { testes: 0, falhas: 0 };
  const cdProxima = 10 + Number(estadoDia.testes || 0) * 5;
  if (!globalThis.foundry?.applications?.api?.DialogV2?.wait) return null;

  const optsAtr = ATRIBUTOS_T20.map((a) => `<option value="${a.id}">${a.label}</option>`).join("");
  const content = `
      <p style="margin-top:0;">Personagem: <strong>${escapeHtml(actor.name)}</strong> · Biochoque hoje: <strong>${estadoDia.testes} teste(s)</strong>, <strong>${estadoDia.falhas} falha(s)</strong> (próxima CD: <strong>Fort ${cdProxima}</strong>).</p>
      <div class="form-group">
        <label><strong>Tipo de Mutagênico</strong></label>
        <select name="mutTipo">
          <option value="tonificante">Tonificante (T$ 60 — +1 Atributo)</option>
          <option value="energizante">Energizante (T$ 90 — Magia Arcana 1º Círculo)</option>
          <option value="despersonalizante">Despersonalizante (T$ 150 — Habilidade Racial)</option>
        </select>
      </div>
      <div class="form-group">
        <label><strong>Atributo (Tonificante / Exaurir)</strong></label>
        <select name="mutAtr">${optsAtr}</select>
      </div>
      <div class="form-group">
        <label><strong>Magia (Energizante) ou Habilidade Racial (Despersonalizante)</strong></label>
        <input type="text" name="mutDetalhe" placeholder="Ex.: Armadura Arcana / Visão no Escuro" />
      </div>
  `;

  return abrirDialogoParasita({
    tipo: "wait",
    classes: ["parasita-mutagenista-dialog"],
    title: `Mutagenista — ${actor.name}`,
    width: 560,
    window: { icon: "fa-solid fa-flask-vial" },
    content,
    buttons: [
      {
        action: "fabricar",
        label: "🧪 Criar Mutagênico na Ficha",
        default: true,
        callback: async (_ev, button) => {
          const form = button.form;
          const payload = montarPayloadMutagenico({
            tipo: form?.elements?.mutTipo?.value || "tonificante",
            atributo: form?.elements?.mutAtr?.value || "for",
            detalhe: form?.elements?.mutDetalhe?.value || "",
          });
          await actor.createEmbeddedDocuments("Item", [payload]);
          ui.notifications?.info?.(`Mutagênico "${payload.name}" adicionado à ficha de ${actor.name}!`);
        },
      },
      {
        action: "biochoque",
        label: `☣️ Rolar Biochoque (CD ${cdProxima})`,
        callback: async () => {
          const fortBonus = Number(actor.system?.pericias?.fort?.value || 0);
          const roll = await new Roll(`1d20 + ${fortBonus}`).evaluate();
          const passou = roll.total >= cdProxima;
          const novosTestes = Number(estadoDia.testes || 0) + 1;
          const novasFalhas = Number(estadoDia.falhas || 0) + (passou ? 0 : 1);
          await actor.setFlag(MODULE_ID, "biochoqueHoje", { testes: novosTestes, falhas: novasFalhas });

          let extraMsg = "Passou! O mutagênico faz efeito normalmente.";
          if (!passou) {
            const est = Math.min(4, novasFalhas);
            const eff = montarEfeitoBiochoque(est);
            await actor.createEmbeddedDocuments("ActiveEffect", [eff]);
            extraMsg = `<strong>FALHOU → ${eff.name}!</strong> ${eff.description.replace(/<[^>]+>/g, "")}`;
          }
          await ChatMessage.create({
            content: `<div class="parasita-chat-card"><h4>☣️ Teste de Biochoque — ${escapeHtml(actor.name)}</h4><p>Fortitude: <strong>${roll.total}</strong> vs <strong>CD ${cdProxima}</strong></p><p>${extraMsg}</p></div>`,
          });
        },
      },
      {
        action: "resetar",
        label: "🌅 Resetar Dia",
        callback: async () => {
          await actor.setFlag(MODULE_ID, "biochoqueHoje", { testes: 0, falhas: 0 });
          ui.notifications?.info?.(`Contador diário de Biochoque de ${actor.name} resetado.`);
        },
      },
    ],
  });
}

// ============================================================================
// 3. RITUAL DO LICH (Necromante) — CHECKLIST PERSISTIDO + TRANSFORMAÇÃO
// ============================================================================
export const ETAPAS_RITUAL_LICH = Object.freeze([
  // Passo 1: O Filactério
  { id: "p1_filacterio", passo: 1, grupo: "Passo 1: O Filactério", label: "Adquirir/confeccionar o Filactério (T$ 20.000)" },
  { id: "p1_profanar", passo: 1, grupo: "Passo 1: O Filactério", label: "Lançar Profanar (aprimoramento permanente)" },
  { id: "p1_ligacao", passo: 1, grupo: "Passo 1: O Filactério", label: "Lançar Ligação Sombria (alvo: filactério)" },
  { id: "p1_roubar_alma", passo: 1, grupo: "Passo 1: O Filactério", label: "Lançar Roubar a Alma (em si mesmo)" },
  { id: "p1_tranca", passo: 1, grupo: "Passo 1: O Filactério", label: "Lançar Tranca Arcana (no filactério)" },
  // Passo 2: A Poção do Sono Eterno
  { id: "p2_venenos", passo: 2, grupo: "Passo 2: A Poção do Sono Eterno", label: "Reunir venenos: Beladona, Cicuta, Essência de Sombra e Pó de Lich" },
  { id: "p2_fabricar", passo: 2, grupo: "Passo 2: A Poção do Sono Eterno", label: "Fabricar a Poção do Sono Eterno (Ofício [alquimista] CD 35)" },
  { id: "p2_magias", passo: 2, grupo: "Passo 2: A Poção do Sono Eterno", label: "Lançar Erupção Glacial, Rogar Maldição e Servo Morto-Vivo na poção" },
  { id: "p2_lua_minguante", passo: 2, grupo: "Passo 2: A Poção do Sono Eterno", label: "Beber a Poção em uma noite de Lua Minguante (sem testemunho de Lena)" },
]);

export function lerProgressoRitualLich(actor) {
  const salvo = actor?.getFlag?.(MODULE_ID, "ritualLich") || {};
  const etapas = ETAPAS_RITUAL_LICH.map((e) => ({
    ...e,
    concluida: Boolean(salvo[e.id]),
  }));
  const concluidas = etapas.filter((e) => e.concluida).length;
  return {
    etapas,
    concluidas,
    total: etapas.length,
    completo: concluidas === etapas.length,
    transformado: Boolean(salvo.transformado),
  };
}

export function montarPacoteTransformacaoLich() {
  const efeitoTransformacao = {
    name: "Ritual do Lich: Transformação em Lich",
    type: "base",
    img: ICON_LICH,
    disabled: false,
    transfer: false,
    description:
      "<p>Características permanentes de Lich (Heróis de Arton): Int +1, Sab +1, Car +1, Con –1; Tipo Morto-Vivo; Visão no Escuro; +5 Defesa; RD 10/mágico; Imunidade a eletricidade, frio, trevas, cansaço, metabolismo, metamorfose e veneno.</p>",
    system: {
      changes: [
        { key: "system.atributos.int.value", value: "1", type: "add", phase: "initial", priority: 20 },
        { key: "system.atributos.sab.value", value: "1", type: "add", phase: "initial", priority: 20 },
        { key: "system.atributos.car.value", value: "1", type: "add", phase: "initial", priority: 20 },
        { key: "system.atributos.con.value", value: "-1", type: "add", phase: "initial", priority: 20 },
        { key: "system.attributes.defesa.bonus", value: "5", type: "add", phase: "initial", priority: 20 },
        { key: "system.tracos.resistencias.dano.value", value: "10", type: "add", phase: "initial", priority: 20 },
        { key: "system.tracos.resistencias.eletricidade.imunidade", value: "true", type: "override", phase: "initial", priority: 20 },
        { key: "system.tracos.resistencias.frio.imunidade", value: "true", type: "override", phase: "initial", priority: 20 },
        { key: "system.tracos.resistencias.trevas.imunidade", value: "true", type: "override", phase: "initial", priority: 20 },
        { key: "system.tracos.ic.value", value: "cansaco", type: "add", phase: "initial", priority: 20 },
        { key: "system.tracos.ic.value", value: "metabolismo", type: "add", phase: "initial", priority: 20 },
        { key: "system.tracos.ic.value", value: "metamorfose", type: "add", phase: "initial", priority: 20 },
        { key: "system.tracos.ic.value", value: "veneno", type: "add", phase: "initial", priority: 20 },
        { key: "system.detalhes.tipo", value: "mortovivo", type: "override", phase: "initial", priority: 20 },
      ],
    },
    flags: { [MODULE_ID]: { ritualLichAtivo: true } },
  };

  const poderToqueGelido = {
    name: "Toque Gélido (Lich)",
    type: "poder",
    img: ICON_LICH,
    system: {
      tipo: "ability",
      subtipo: "Necromante",
      ativacao: { execucao: "action", custo: 3 },
      resistencia: { pericia: "Fortitude", atributo: "int", bonus: 0, txt: "evita paralisado" },
      rolls: [{ name: "Dano de Frio", key: "dano0", type: "dano", parts: [["6d6+6", "frio"]], adaptavel: "", versatil: "" }],
      description: {
        value:
          "<p>Quando faz um ataque desarmado, você pode gastar 3 PM para envolver sua mão em frio sobrenatural. Se acertar, em vez do dano normal causa 6d6+6 pontos de dano de frio e a vítima fica paralisada por 1 rodada (1x/cena, Fort CD Int evita).</p>",
      },
    },
    effects: [],
  };

  const itemFilacterio = {
    name: "Filactério do Lich",
    type: "equipamento",
    img: ICON_LICH,
    system: {
      tipo: "acessorio",
      preco: 20000,
      espacos: 0.5,
      qtd: 1,
      equipado: false,
      description: {
        value:
          "<p>Receptáculo da alma do Lich. Possui <strong>RD 30</strong> e <strong>PV iguais aos do Lich</strong>. Se o Lich morrer, retorna completamente recuperado em 1d10 dias (precisa estar no mesmo Plano). Restaura todos os PV quando o Lich recupera PM por descanso.</p>",
      },
    },
    effects: [],
  };

  return { efeitoTransformacao, poderToqueGelido, itemFilacterio };
}

export async function abrirMenuRitualLich(actorOpcional = null) {
  const actor = _resolverPersonagemMenuEspecial(actorOpcional);
  if (!actor) {
    ui.notifications?.warn?.("Nenhum personagem de jogador encontrado no Mundo para abrir o Ritual do Lich.");
    return null;
  }

  if (!globalThis.foundry?.applications?.api?.DialogV2?.wait) return null;

  const prog = lerProgressoRitualLich(actor);
  const p1 = prog.etapas.filter((e) => e.passo === 1);
  const p2 = prog.etapas.filter((e) => e.passo === 2);

  const renderLista = (lista) =>
    lista
      .map(
        (e) => `
      <label style="display:flex; align-items:flex-start; gap:8px; margin:4px 0; cursor:pointer;">
        <input type="checkbox" name="${e.id}" ${e.concluida ? "checked" : ""} />
        <span>${escapeHtml(e.label)}</span>
      </label>`
      )
      .join("");

  const content = `
      <p style="margin-top:0;">
        Candidato a Lich: <strong>${escapeHtml(actor.name)}</strong> ·
        Progresso: <strong>${prog.concluidas} / ${prog.total} etapas</strong>
        ${prog.transformado ? "· <strong style='color:#16a34a;'>✅ Já é um Lich!</strong>" : ""}
      </p>
      <fieldset style="border:1px solid var(--p-border, #444); border-radius:6px; padding:8px; margin-bottom:8px;">
        <legend><strong>Passo 1: O Filactério</strong></legend>
        ${renderLista(p1)}
      </fieldset>
      <fieldset style="border:1px solid var(--p-border, #444); border-radius:6px; padding:8px; margin-bottom:8px;">
        <legend><strong>Passo 2: A Poção do Sono Eterno</strong></legend>
        ${renderLista(p2)}
      </fieldset>
      <p class="parasita-muted" style="font-size:0.86em; margin:4px 0 0;">
        <strong>Passo 3 — O Mago Imortal:</strong> concluir o ritual aplica permanentemente os atributos (+1 Int/Sab/Car, –1 Con), tipo Morto-Vivo, +5 Defesa, RD 10/mágico, imunidades, o poder <em>Toque Gélido</em> e cria o item <em>Filactério</em>.
      </p>
  `;

  const coletarChecks = (form) => {
    const salvo = { ...(actor.getFlag?.(MODULE_ID, "ritualLich") || {}) };
    for (const e of ETAPAS_RITUAL_LICH) {
      const inp = form?.elements?.[e.id];
      if (inp) salvo[e.id] = Boolean(inp.checked);
    }
    return salvo;
  };

  return abrirDialogoParasita({
    tipo: "wait",
    classes: ["parasita-lich-dialog"],
    title: `Ritual do Lich — ${actor.name}`,
    width: 600,
    height: 580,
    window: { icon: "fa-solid fa-skull" },
    content,
    buttons: [
      {
        action: "salvar",
        label: "💾 Salvar Progresso",
        default: true,
        callback: async (_ev, button) => {
          const salvo = coletarChecks(button.form);
          await actor.setFlag(MODULE_ID, "ritualLich", salvo);
          const done = ETAPAS_RITUAL_LICH.filter((e) => salvo[e.id]).length;
          ui.notifications?.info?.(`Progresso do Ritual do Lich de ${actor.name} salvo (${done}/${ETAPAS_RITUAL_LICH.length} etapas).`);
        },
      },
      {
        action: "concluir",
        label: "💀 Concluir Transformação em Lich",
        callback: async (_ev, button) => {
          const salvo = coletarChecks(button.form);
          salvo.transformado = true;
          await actor.setFlag(MODULE_ID, "ritualLich", salvo);

          const { efeitoTransformacao, poderToqueGelido, itemFilacterio } = montarPacoteTransformacaoLich();
          const jaTemEf = actor.effects?.some?.((ef) => ef.getFlag?.(MODULE_ID, "ritualLichAtivo"));
          if (!jaTemEf) {
            await actor.createEmbeddedDocuments("ActiveEffect", [efeitoTransformacao]);
          }
          const itensCriar = [];
          if (!actor.items?.some?.((i) => i.name === poderToqueGelido.name)) itensCriar.push(poderToqueGelido);
          if (!actor.items?.some?.((i) => i.name === itemFilacterio.name)) itensCriar.push(itemFilacterio);
          if (itensCriar.length) {
            await actor.createEmbeddedDocuments("Item", itensCriar);
          }

          await ChatMessage.create({
            content: `<div class="parasita-chat-card"><h4>💀 O Mago Imortal — ${escapeHtml(actor.name)} tornou-se um Lich!</h4><p>A alma foi selada no <strong>Filactério</strong>. Aplicados: <em>Int/Sab/Car +1, Con –1, Tipo Morto-Vivo, +5 Defesa, RD 10/mágico, Imunidades, Toque Gélido</em> e item <em>Filactério do Lich</em>.</p></div>`,
          });
          ui.notifications?.info?.(`${actor.name} completou o Ritual do Lich!`);
        },
      },
    ],
  });
}

// ============================================================================
// 4. DEUSES MENORES — STATUS DIVINO (1–5) & DESAFIOS DIVINOS (Deuses, pp. 230–239)
// ============================================================================
export const TABELA_DESAFIOS_DIVINOS_T20 = Object.freeze([
  {
    min: 2,
    max: 6,
    faixa: "2 a 6",
    nome: "Nenhum desafio",
    efeito: "Seus fiéis estão satisfeitos e nenhum problema os aflige por ora.",
  },
  {
    min: 7,
    max: 8,
    faixa: "7 a 8",
    nome: "Súplicas dos Fiéis",
    efeito:
      "Você precisa auxiliar alguns fiéis com uma tarefa complexa. Faça um teste de Religião (ou perícia do conceito aprovada pelo mestre) contra CD {cdSuplicas}. Se falhar, na próxima aventura seus PM máximos diminuem em 1 por nível de personagem.",
  },
  {
    min: 9,
    max: 9,
    faixa: "9",
    nome: "Ladainha Incessante",
    efeito: "Pessoas descobrem que você é um deus e o importunam pedindo milagres. Você fica fatigado pela próxima aventura (mesmo se imune).",
  },
  {
    min: 10,
    max: 10,
    faixa: "10",
    nome: "Reza Torta",
    efeito: "Pessoas rezam contra você, culpando-o por desgraças. Você fica frustrado pela próxima aventura (mesmo se imune).",
  },
  {
    min: 11,
    max: 11,
    faixa: "11",
    nome: "Inquisidores",
    efeito: "Um grupo espalha que você é um herege ou falso deus. Pela próxima aventura, seu status divino é reduzido em 1.",
  },
  {
    min: 12,
    max: 12,
    faixa: "12",
    nome: "Visita Extraplanar",
    efeito: "Um espírito (celestial ou abissal) de ND equivalente ao do grupo surge em algum momento da próxima aventura para atrapalhá-lo.",
  },
  {
    min: 13,
    max: 13,
    faixa: "13",
    nome: "Interferência Pessoal",
    efeito: "Sua energia divina interfere com equipamento encantado: um de seus itens mágicos, escolhido aleatoriamente, é destruído.",
  },
  {
    min: 14,
    max: 99,
    faixa: "14+",
    nome: "Maldição de Deus Maior",
    efeito:
      "Um deus maior fica com inveja e lança um raio divino. Faça três testes de perícias diferentes (busca; T20 p. 278) e passe nos três — caso contrário, seu status divino é reduzido em 1 e você fica alquebrado pela próxima aventura.",
  },
]);

export function calcularBeneficiosStatusDivino(statusDivino = 1, nivelDevoto = null) {
  const status = Math.max(1, Math.min(5, Math.floor(Number(statusDivino || 1))));
  const pmBase = 1 + status;
  const pmDevotoDivino = nivelDevoto !== null && Number.isFinite(Number(nivelDevoto))
    ? Math.min(Math.max(1, Number(nivelDevoto)), pmBase)
    : pmBase;
  return {
    statusDivino: status,
    circuloMaximoDevotos: status,
    pmAdicionalDevotoDivino: pmDevotoDivino,
    pmAdicionalFormula: `1 + ${status} = +${pmBase} PM (limitado ao nível)`,
    maxDadivas: status * 2,
    cdSuplicas: 20 + status * 2,
    notaEstruturas: "Benefícios de dádivas contam como bônus de estruturas e não se acumulam com bases, domínios ou negócios.",
  };
}

export function resolverDesafioDivino(rolagemD10, statusDivino = 1) {
  const status = Math.max(1, Math.min(5, Math.floor(Number(statusDivino || 1))));
  const d10 = Math.max(1, Math.min(10, Math.floor(Number(rolagemD10 || 1))));
  const total = d10 + status;
  const cdSuplicas = 20 + status * 2;
  const entrada =
    TABELA_DESAFIOS_DIVINOS_T20.find((e) => total >= e.min && total <= e.max) ||
    TABELA_DESAFIOS_DIVINOS_T20[TABELA_DESAFIOS_DIVINOS_T20.length - 1];
  return {
    d10,
    statusDivino: status,
    total,
    faixa: entrada.faixa,
    nome: entrada.nome,
    efeito: entrada.efeito.replace("{cdSuplicas}", String(cdSuplicas)),
  };
}
