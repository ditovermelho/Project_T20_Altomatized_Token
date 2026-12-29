/**
 * ParasitaAleatório — Hooks de Escolhas ao Adicionar Itens & Subpoderes de Distinções
 * Módulo extraído de `effect-repair.mjs`.
 */

import { MODULE_ID, escapeHtml } from "./text-utils.mjs";
import { abrirDialogoParasita } from "./ui-helpers.mjs";
import {
  _efPassivo,
  _efTemporario,
  _normNome,
  obterConfigEscolhaAoAdicionar,
} from "./effect-recipes.mjs";

const OPCOES_ATRIBUTOS = [
  { key: "for", label: "Força" },
  { key: "des", label: "Destreza" },
  { key: "con", label: "Constituição" },
  { key: "int", label: "Inteligência" },
  { key: "sab", label: "Sabedoria" },
  { key: "car", label: "Carisma" },
];

const OPCOES_ELEMENTOS = [
  { key: "acido", label: "Ácido" },
  { key: "eletricidade", label: "Eletricidade" },
  { key: "fogo", label: "Fogo" },
  { key: "frio", label: "Frio" },
  { key: "luz", label: "Luz" },
  { key: "trevas", label: "Trevas" },
];

/**
 * Monta os ActiveEffects oficiais a partir da escolha feita pelo jogador.
 * Função pura para testes unitários.
 */
export function montarEfeitosDeEscolha(nomeItem, cfg, selecoes = []) {
  const lista = (Array.isArray(selecoes) ? selecoes : [selecoes]).filter(Boolean);
  if (!cfg || !lista.length) return [];

  if (cfg.tipo === "atributo") {
    const sufixo = cfg.sufixo || "bonus";
    const changes = lista.map((atr, idx) => ({
      key: `system.atributos.${atr}.${sufixo}`,
      value: String(Array.isArray(cfg.valores) ? (cfg.valores[idx] ?? 1) : (cfg.valor ?? 1)),
      type: "add",
    }));
    return [_efPassivo(`${nomeItem} (${lista.map((a) => a.toUpperCase()).join(", ")})`, changes)];
  }

  if (cfg.tipo === "elemento") {
    const elem = lista[0];
    const ch = [{ key: `system.tracos.resistencias.${elem}.bonus`, value: String(cfg.valor ?? 5), type: cfg.modo || "add" }];
    return cfg.temporario
      ? [_efTemporario(`${nomeItem} (RD ${cfg.valor} ${elem})`, ch)]
      : [_efPassivo(`${nomeItem} (RD ${cfg.valor} ${elem})`, ch)];
  }

  if (cfg.tipo === "elemento_distincao") {
    const elem = lista[0];
    const dist = cfg.distincao || "dracomante_real";
    const mult = cfg.multiplicador || 3;
    return [
      _efPassivo(
        `${nomeItem} (RD ${mult}/poder — ${elem})`,
        [{ key: `system.tracos.resistencias.${elem}.bonus`, value: `${mult} * @distincoes.${dist}`, type: "add" }],
        {
          [MODULE_ID]: {
            distincaoEscala: {
              distincao: dist,
              chave: `system.tracos.resistencias.${elem}.bonus`,
              base: 0,
              multiplicador: mult,
              divisor: 1,
              formato: "numero",
            },
          },
        }
      ),
    ];
  }

  if (cfg.tipo === "deslocamento") {
    const modo = lista[0] === "swim" ? "swim" : "climb";
    const label = modo === "swim" ? "Natação" : "Escalada";
    return [
      _efPassivo(`${nomeItem} (${label})`, [
        { key: `system.attributes.movement.${modo}`, value: "@attributes.movement.walk", type: "upgrade" },
      ]),
    ];
  }

  if (cfg.tipo === "caminho_rei") {
    const soldado = lista[0] === "soldado";
    const atrs = soldado ? ["for", "des", "con"] : ["int", "sab", "car"];
    return [
      _efPassivo(
        `${nomeItem} (${soldado ? "Caminho do Soldado" : "Caminho do Governante"})`,
        atrs.map((a) => ({ key: `system.atributos.${a}.bonus`, value: "1", type: "add" }))
      ),
    ];
  }

  return [];
}

/**
 * Catálogo de Poderes de Distinção que concedem subpoderes selecionáveis (Deuses de Arton).
 * Quando adicionados à ficha de um personagem, o Parasita abre um DialogV2 para escolher
 * e adicionar automaticamente os subpoderes elegíveis do compêndio/Mundo.
 */
export const SUBPODERES_DISTINCAO_T20 = {
  "cabriolas de bobo": {
    distincao: "Bufão de Hyninn",
    prefixo: "Cabriola:",
    qtdInicial: 2,
    regra: "Você aprende 2 Cabriolas de Bobo iniciais (+1 adicional a cada outro poder de Bufão de Hyninn).",
  },
  "forma monstruosa": {
    distincao: "Colecionador Monstruoso",
    prefixo: "Transformação Monstruosa:",
    qtdInicial: 1,
    regra: "Escolha as habilidades de Transformação Monstruosa desbloqueadas pelos seus poderes da distinção.",
  },
  "circulo externo": {
    distincao: "Exegeta do Akzath",
    prefixo: "Akzath (Externo):",
    qtdInicial: 1,
    regra: "Escolha 1 conceito do Círculo Externo do Akzath (pode escolher novos conceitos ao pegar este poder novamente).",
  },
  "circulo interno": {
    distincao: "Exegeta do Akzath",
    prefixo: "Akzath (Interno):",
    qtdInicial: 1,
    regra: "Escolha 1 conceito do Círculo Interno do Akzath (requer o conceito correspondente do Círculo Externo).",
  },
  "pose de combate": {
    distincao: "Herói Henshin",
    prefixo: "Pose de Combate:",
    qtdInicial: 2,
    regra: "Você aprende 2 Poses de Combate iniciais (+1 adicional por outro poder de Herói Henshin).",
  },
  "inovacao tecnologica": {
    distincao: "Mestre de Armearia",
    prefixo: "Inovação:",
    qtdInicial: 1,
    regra: "Escolha 1 Inovação Tecnológica para aplicar em suas armas ou armaduras.",
  },
  "barganha planar": {
    distincao: "Taumaturgista",
    prefixo: "Barganha Planar:",
    qtdInicial: 1,
    regra: "Escolha o tipo de Barganha Planar (Abissal, Celestial, Elemental ou Feérico) vinculado ao seu Amigo de Outro Mundo.",
  },
};

export function obterConfigSubpoderesDistincao(nomePoder) {
  return SUBPODERES_DISTINCAO_T20[_normNome(nomePoder)] || null;
}

/**
 * Registra o hook `createItem` que detecta automaticamente itens com `flags.t20-extras.escolhaAoAdicionar`
 * ou poderes de Distinção que concedem subpoderes selecionáveis (`SUBPODERES_DISTINCAO_T20`)
 * ao serem adicionados a um Ator e abre um diálogo para o jogador escolher.
 */
let _hookEscolhaRegistrado = false;
export function registrarHooksEscolhasItens() {
  if (_hookEscolhaRegistrado || typeof globalThis.Hooks?.on !== "function") return;
  _hookEscolhaRegistrado = true;

  globalThis.Hooks.on("createItem", async (item, _options, userId) => {
    if (!item?.parent || item.parent.documentName !== "Actor") return;
    if (globalThis.game?.user?.id && userId && userId !== globalThis.game.user.id) return;

    // 1. Poderes de Distinção que concedem subpoderes (Cabriolas, Akzath, Poses, Inovações, etc.)
    const cfgSub = obterConfigSubpoderesDistincao(item.name);
    if (cfgSub && !item.flags?.[MODULE_ID]?.subpoderesEscolhidos) {
      const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
      if (DialogV2?.prompt) {
        const actor = item.parent;
        const jaPossui = new Set((actor.items || []).map((i) => _normNome(i.name)));
        const candidatos = [];
        const vistos = new Set();
        const prefLow = cfgSub.prefixo.toLowerCase();

        // Coleta do Mundo primeiro e depois do compêndio poderes-extras
        for (const it of globalThis.game?.items || []) {
          if (it.type === "poder" && String(it.name || "").toLowerCase().startsWith(prefLow)) {
            const k = _normNome(it.name);
            if (!vistos.has(k) && !jaPossui.has(k)) {
              vistos.add(k);
              candidatos.push(it.toObject());
            }
          }
        }
        const packPoderes = globalThis.game?.packs?.get?.(`${MODULE_ID}.poderes-extras`);
        if (packPoderes) {
          const docs = await packPoderes.getDocuments().catch(() => []);
          for (const doc of docs) {
            if (doc.type === "poder" && String(doc.name || "").toLowerCase().startsWith(prefLow)) {
              const k = _normNome(doc.name);
              if (!vistos.has(k) && !jaPossui.has(k)) {
                vistos.add(k);
                candidatos.push(doc.toObject());
              }
            }
          }
        }

        if (candidatos.length) {
          candidatos.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
          const checksHtml = candidatos
            .map(
              (c, idx) =>
                `<label style="display:flex;align-items:center;gap:6px;margin:4px 0;"><input type="checkbox" name="sub_${idx}" value="${idx}" /> <span><strong>${escapeHtml(c.name)}</strong></span></label>`
            )
            .join("");

          await abrirDialogoParasita({
            tipo: "prompt",
            classes: ["parasita-subpoderes-dialog"],
            title: `${cfgSub.distincao} — Escolher Subpoderes`,
            width: 520,
            height: 460,
            content: `<p>${escapeHtml(cfgSub.regra)}</p><p><small>Recomendado nesta escolha: <strong>${cfgSub.qtdInicial}</strong> opção(ões).</small></p><div style="padding:4px 2px;">${checksHtml}</div>`,
            rejectClose: false,
            ok: {
              label: "Adicionar Subpoderes à Ficha",
              callback: async (_ev, button) => {
                const form = button.form;
                const selecionados = [];
                for (let i = 0; i < candidatos.length; i++) {
                  if (form?.querySelector?.(`[name="sub_${i}"]`)?.checked) {
                    const obj = { ...candidatos[i] };
                    delete obj._id;
                    selecionados.push(obj);
                  }
                }
                if (selecionados.length) {
                  await actor.createEmbeddedDocuments("Item", selecionados);
                  globalThis.ui?.notifications?.info?.(
                    `${selecionados.length} subpoder(es) de ${cfgSub.distincao} adicionados à ficha de ${actor.name}!`
                  );
                }
                await item.setFlag(MODULE_ID, "subpoderesEscolhidos", selecionados.map((s) => s.name));
              },
            },
          });
        }
      }
      return;
    }

    const cfg = item.flags?.[MODULE_ID]?.escolhaAoAdicionar || obterConfigEscolhaAoAdicionar(item.name);
    if (!cfg) return;
    // Se já foi escolhido anteriormente nesta instância, não pergunta de novo
    if (item.flags?.[MODULE_ID]?.escolhaAplicada) return;

    const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
    if (!DialogV2?.prompt) return;

    let html = "";
    if (cfg.tipo === "atributo") {
      const opcoes = OPCOES_ATRIBUTOS.filter((o) => !(cfg.excluir || []).includes(o.key));
      const qtd = cfg.quantidade || 1;
      for (let i = 0; i < qtd; i++) {
        const valLbl = Array.isArray(cfg.valores) ? `+${cfg.valores[i]}` : `+${cfg.valor ?? 1}`;
        html += `<div class="form-group" style="margin-bottom:0.45rem;"><label>Atributo ${i + 1} (${valLbl})</label><select name="esc_${i}">${opcoes.map((o) => `<option value="${o.key}">${o.label}</option>`).join("")}</select></div>`;
      }
    } else if (cfg.tipo === "elemento" || cfg.tipo === "elemento_distincao") {
      html = `<div class="form-group"><label>Elemento</label><select name="esc_0">${OPCOES_ELEMENTOS.map((o) => `<option value="${o.key}">${o.label}</option>`).join("")}</select></div>`;
    } else if (cfg.tipo === "deslocamento") {
      html = `<div class="form-group"><label>Deslocamento Especial</label><select name="esc_0"><option value="climb">Escalada</option><option value="swim">Natação</option></select></div>`;
    } else if (cfg.tipo === "caminho_rei") {
      html = `<div class="form-group"><label>Caminho</label><select name="esc_0"><option value="soldado">Caminho do Soldado (For/Des/Con)</option><option value="governante">Caminho do Governante (Int/Sab/Car)</option></select></div>`;
    }

    await abrirDialogoParasita({
      tipo: "prompt",
      classes: ["parasita-escolha-item-dialog"],
      title: cfg.titulo || `Configurar: ${item.name}`,
      width: 480,
      content: `<p>Escolha a configuração para <strong>${escapeHtml(item.name)}</strong>:</p>${html}`,
      rejectClose: false,
      ok: {
        label: "Aplicar Escolha",
        callback: async (_ev, button) => {
          const form = button.form;
          const selecoes = [];
          const qtd = cfg.quantidade || 1;
          for (let i = 0; i < qtd; i++) {
            const v = form?.querySelector?.(`[name="esc_${i}"]`)?.value;
            if (v) selecoes.push(v);
          }
          const novosEfs = montarEfeitosDeEscolha(item.name, cfg, selecoes).map((ef) => ({
            ...ef,
            img: item.img || "icons/svg/aura.svg",
          }));
          if (novosEfs.length) {
            await item.createEmbeddedDocuments("ActiveEffect", novosEfs);
          }
          await item.setFlag(MODULE_ID, "escolhaAplicada", selecoes);
          globalThis.ui?.notifications?.info?.(`"${item.name}" configurado com sucesso (${selecoes.join(", ")})!`);
        },
      },
    });
  });
}
