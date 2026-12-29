/**
 * ParasitaAleatório — Auditoria de Ficha ("Passo-a-passo") & Ficha Simplificada / PDF (`ficha-auditoria.mjs`)
 *
 * Funciona para QUALQUER ficha do Foundry VTT (`tormenta20` v1.6.7):
 *  - `gerarLogAuditoriaFichaT20(actor)`: explica a origem de cada bônus (Raça, Classe, Origem, Poderes, ActiveEffects).
 *  - `gerarStatblockSimplificadoHTML(actor)`: statblock compacto estilo livro de T20.
 *  - `abrirFichaSimplificadaT20(actor)`: DialogV2 com botão "Imprimir / Salvar PDF".
 */

import { escapeHtml } from "./text-utils.mjs";
import { abrirDialogoParasita } from "./ui-helpers.mjs";

/**
 * Gera o Log de Auditoria ("Passo-a-passo da criação") explicando de onde vem cada bônus da ficha.
 */
export function gerarLogAuditoriaFichaT20(actor) {
  if (!actor) return { passos: [], html: "<p>Nenhum ator selecionado.</p>" };
  const itens = actor.items?.contents || (Array.isArray(actor.items) ? actor.items : []);
  const efeitos = actor.effects?.contents || (Array.isArray(actor.effects) ? actor.effects : []);

  const passos = [];
  const det = actor.system?.detalhes || {};
  const attrs = actor.system?.attributes || {};

  passos.push({
    etapa: "1. Identidade & Base",
    resumo: `${actor.name} — Raça: ${det.raca || "—"} | Origem: ${det.origem || "—"} | Divindade: ${det.divindade || "Não devoto"} | Nível ${attrs.nivel?.value ?? 1}`,
  });

  const classes = itens.filter((i) => i.type === "classe");
  if (classes.length) {
    passos.push({
      etapa: "2. Classes & Progressão",
      resumo: classes.map((c) => `${c.name} (Nv ${c.system?.niveis ?? 1})`).join(" / "),
    });
  }

  const poderes = itens.filter((i) => i.type === "poder");
  if (poderes.length) {
    const porTipo = {};
    for (const p of poderes) {
      const t = p.system?.tipo || "geral";
      porTipo[t] = (porTipo[t] || 0) + 1;
    }
    passos.push({
      etapa: `3. Poderes & Habilidades (${poderes.length})`,
      resumo: Object.entries(porTipo).map(([k, v]) => `${k}: ${v}`).join(" · "),
    });
  }

  const magias = itens.filter((i) => i.type === "magia");
  if (magias.length) {
    passos.push({
      etapa: `4. Magias Conhecidas (${magias.length})`,
      resumo: magias.slice(0, 10).map((m) => m.name).join(", ") + (magias.length > 10 ? ` (+${magias.length - 10})` : ""),
    });
  }

  const efeitosAtivos = efeitos.filter((e) => !e.disabled);
  const mudancas = [];
  for (const ef of efeitosAtivos) {
    const chs = Array.isArray(ef.system?.changes) && ef.system.changes.length ? ef.system.changes : (ef.changes || []);
    for (const ch of chs) {
      if (ch?.key) mudancas.push(`${ef.name}: ${ch.key} (${ch.value})`);
    }
  }
  if (mudancas.length) {
    passos.push({
      etapa: `5. Origem de Bônus Ativos (${mudancas.length} modificadores)`,
      resumo: mudancas.slice(0, 12).join(" | ") + (mudancas.length > 12 ? ` (+${mudancas.length - 12})` : ""),
    });
  }

  const html = `<div class="parasita-auditoria-ficha">
    <h4>Passo-a-passo & Auditoria: ${escapeHtml(actor.name)}</h4>
    <ul>${passos.map((p) => `<li><strong>${escapeHtml(p.etapa)}:</strong> ${escapeHtml(p.resumo)}</li>`).join("")}</ul>
  </div>`;

  return { passos, html };
}

/**
 * Gera a visualização "Ficha Simplificada" (Statblock compacto estilo livro T20) pronta para leitura ou impressão PDF.
 */
export function gerarStatblockSimplificadoHTML(actor) {
  if (!actor) return "<p>Ator inválido.</p>";
  const sys = actor.system || {};
  const atrs = sys.atributos || {};
  const attrs = sys.attributes || {};
  const det = sys.detalhes || {};
  const pers = sys.pericias || {};
  const itens = actor.items?.contents || (Array.isArray(actor.items) ? actor.items : []);

  const fmtMod = (v) => {
    const n = Number(v ?? 0);
    return n >= 0 ? `+${n}` : `${n}`;
  };

  const classes = itens.filter((i) => i.type === "classe").map((c) => `${c.name} ${c.system?.niveis ?? 1}`).join(" / ");
  const armas = itens.filter((i) => i.type === "arma");
  const poderes = itens.filter((i) => i.type === "poder");
  const magias = itens.filter((i) => i.type === "magia");
  const equipamentos = itens.filter((i) => ["equipamento", "consumivel"].includes(i.type));

  const periciasTreinadas = Object.entries(pers)
    .filter(([, p]) => p?.treinado)
    .map(([k, p]) => `${k.toUpperCase()} ${fmtMod(p.value ?? p.outros ?? 0)}`)
    .join(", ");

  const linhaAtrs = ["for", "des", "con", "int", "sab", "car"]
    .map((s) => `<strong>${s.toUpperCase()}</strong> ${Number(atrs[s]?.value ?? 0)}`)
    .join(" · ");

  const auditoria = gerarLogAuditoriaFichaT20(actor);

  return `<article class="parasita-statblock-t20" style="font-family:Georgia,serif;padding:14px;border:2px solid #8c1d18;border-radius:8px;background:#fbf6e9;color:#241911;line-height:1.45;">
    <header style="border-bottom:2px solid #8c1d18;padding-bottom:6px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:baseline;">
      <h2 style="margin:0;color:#8c1d18;font-size:1.35rem;">${escapeHtml(actor.name)}</h2>
      <span style="font-weight:700;color:#8c1d18;">${actor.type === "npc" ? `ND ${escapeHtml(attrs.nd || "?")}` : `Nível ${Number(attrs.nivel?.value ?? 1)}`}</span>
    </header>
    <p style="margin:0 0 6px 0;font-style:italic;">${escapeHtml([det.raca, classes, det.origem, det.divindade].filter(Boolean).join(" · ") || "Personagem Tormenta 20")}</p>
    <p style="margin:0 0 6px 0;"><strong>Defesa</strong> ${Number(attrs.defesa?.value ?? attrs.defesa?.base ?? 10)} · <strong>PV</strong> ${Number(attrs.pv?.value ?? 0)}/${Number(attrs.pv?.max ?? 0)} · <strong>PM</strong> ${Number(attrs.pm?.value ?? 0)}/${Number(attrs.pm?.max ?? 0)} · <strong>Deslocamento</strong> ${Number(attrs.movement?.walk?.base ?? 9)}m</p>
    <p style="margin:0 0 8px 0;padding:4px 8px;background:rgba(140,29,24,0.08);border-radius:4px;">${linhaAtrs}</p>
    ${armas.length ? `<p style="margin:0 0 6px 0;"><strong>Ataques:</strong> ${armas.map((a) => `${escapeHtml(a.name)} (${escapeHtml(a.system?.dano || "—")})`).join("; ")}.</p>` : ""}
    ${periciasTreinadas ? `<p style="margin:0 0 6px 0;"><strong>Perícias:</strong> ${escapeHtml(periciasTreinadas)}.</p>` : ""}
    ${poderes.length ? `<p style="margin:0 0 6px 0;"><strong>Poderes (${poderes.length}):</strong> ${poderes.map((p) => escapeHtml(p.name)).join(", ")}.</p>` : ""}
    ${magias.length ? `<p style="margin:0 0 6px 0;"><strong>Magias (${magias.length}):</strong> ${magias.map((m) => `${escapeHtml(m.name)} (${m.system?.circulo ?? 1}º)`).join(", ")}.</p>` : ""}
    ${equipamentos.length ? `<p style="margin:0 0 6px 0;"><strong>Equipamento:</strong> ${equipamentos.map((e) => escapeHtml(e.name)).join(", ")}.</p>` : ""}
    <details class="parasita-accordion" style="margin-top:10px;border-top:1px solid #b59b6d;padding-top:6px;">
      <summary style="cursor:pointer;font-weight:700;color:#8c1d18;"><span class="parasita-accordion-title">Passo-a-passo &amp; Auditoria da Ficha</span></summary>
      ${auditoria.html}
    </details>
  </article>`;
}

/** Abre a Ficha Simplificada (Statblock + Auditoria) em um diálogo padronizado com botão Imprimir / Salvar PDF. */
export async function abrirFichaSimplificadaT20(actor) {
  if (!actor || !globalThis.foundry?.applications?.api?.DialogV2?.prompt) return null;
  const html = gerarStatblockSimplificadoHTML(actor);
  return abrirDialogoParasita({
    tipo: "prompt",
    classes: ["parasita-ficha-simplificada-dialog"],
    title: `Ficha Simplificada — ${actor.name}`,
    width: 680,
    height: 640,
    content: html,
    rejectClose: false,
    ok: {
      label: "Imprimir / Salvar PDF",
      callback: () => {
        if (typeof globalThis.window?.open === "function") {
          const w = globalThis.window.open("", "_blank");
          if (w) {
            w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(actor.name)}</title></head><body style="margin:20px;">${html}</body></html>`);
            w.document.close();
            w.print?.();
          }
        }
      },
    },
  });
}
