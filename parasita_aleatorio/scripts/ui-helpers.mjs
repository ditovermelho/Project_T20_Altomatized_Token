/**
 * ParasitaAleatório — Helpers Compartilhados de UI (Foundry VTT v14)
 * - Autocomplete dinâmico para campos `input.parasita-search[data-filter-target]`
 * - Injeção do ícone oficial do Parasita na barra superior da janela (.window-header)
 */

export const PARASITA_ICON_SM = "modules/t20-extras/parasita_aleatorio/assets/parasita_icon_sm.webp";

/**
 * Resolve o elemento DOM raiz de uma aplicação Foundry (v14 ApplicationV2 ou v1 legado).
 * Em ApplicationV2 com `tag: "form"`, `app.element` já é um `HTMLFormElement` cujo índice `[0]`
 * aponta para o primeiro controle interno do formulário — NÃO para o próprio form!
 */
export function obterElementoRaizApp(el) {
  if (!el) return null;
  if (typeof el.querySelector === "function") return el;
  if (el[0] && typeof el[0].querySelector === "function") return el[0];
  return el;
}

export function escapeHtml(texto) {
  return String(texto ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function _normalizarPadrao(texto) {
  return String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Preserva o estado aberto/fechado de todos os `<details class="parasita-accordion">`
 * entre re-renders do ApplicationV2 (evita que caixas fechadas pelo usuário se reabram ao clicar em botões).
 */
export function preservarEstadoAcordeoes(app) {
  const el = obterElementoRaizApp(app?.element);
  if (!el || typeof el.querySelectorAll !== "function") return;
  if (!(app._parasitaAcordeoesEstado instanceof Map)) {
    app._parasitaAcordeoesEstado = new Map();
  }
  const mapa = app._parasitaAcordeoesEstado;
  const lista = el.querySelectorAll("details.parasita-accordion");

  lista.forEach((det, idx) => {
    const tituloEl = det.querySelector("summary .parasita-accordion-title") || det.querySelector("summary");
    const chaveBase = det.dataset?.accordionKey || _normalizarPadrao(tituloEl?.textContent || `acc_${idx}`);
    const chave = chaveBase || `acc_${idx}`;

    if (mapa.has(chave)) {
      det.open = Boolean(mapa.get(chave));
    }

    if (det.dataset?.parasitaToggleBound !== "1") {
      if (det.dataset) det.dataset.parasitaToggleBound = "1";
      det.addEventListener?.("toggle", () => {
        mapa.set(chave, Boolean(det.open));
      });
    }
  });
}

/**
 * Injeta o ícone oficial do Parasita na barra superior da janela ApplicationV2 (.window-header)
 * e preserva o estado dos acordeões (<details>) entre re-renders.
 */
export function aplicarIconeParasitaNaJanela(app) {
  preservarEstadoAcordeoes(app);
  const el = obterElementoRaizApp(app?.element);
  if (!el || typeof el.querySelector !== "function") return;
  const header = el.querySelector(".window-header");
  if (!header) return;
  if (header.querySelector("img.parasita-window-icon")) return;

  const iconFa = header.querySelector("i.window-icon, i.fa-solid, i.fas");
  const img = document.createElement("img");
  img.src = PARASITA_ICON_SM;
  img.alt = "ParasitaAleatório";
  img.className = "parasita-window-icon";
  img.width = 20;
  img.height = 20;

  if (iconFa) {
    iconFa.replaceWith(img);
  } else {
    const title = header.querySelector(".window-title");
    if (title) header.insertBefore(img, title);
  }
}

/**
 * Abre um `DialogV2` (`prompt`, `wait` ou `confirm`) padronizado com todas as regras das telas do Parasita:
 * - `classes: ["parasita-aleatorio", "parasita-dialog", ...classes]`
 * - `window.resizable = true`
 * - `position` com `width` e `height` opcional (contido em `max-height: 90vh`)
 * - conteúdo envolvido em `.parasita-container > .parasita-scroll` (evita cortar rodapé)
 * - injeção automática do ícone `parasita_icon_sm.webp` no header + `preservarEstadoAcordeoes`
 *
 * @param {Object} opcoes
 * @param {"prompt"|"wait"|"confirm"} [opcoes.tipo="prompt"]
 * @param {string[]} [opcoes.classes=[]]
 * @param {string} [opcoes.title="ParasitaAleatório"]
 * @param {number} [opcoes.width=560]
 * @param {number | null} [opcoes.height=null]
 * @param {string} [opcoes.content=""]
 * @returns {Promise<any>}
 */
export async function abrirDialogoParasita({
  tipo = "prompt",
  classes = [],
  title = "ParasitaAleatório",
  width = 560,
  height = null,
  content = "",
  ...opcoes
} = {}) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  const metodo = DialogV2?.[tipo];
  if (typeof metodo !== "function") return null;

  const classesFinais = Array.from(
    new Set([
      "parasita-aleatorio",
      "parasita-dialog",
      ...(Array.isArray(classes) ? classes : []),
      ...(Array.isArray(opcoes.classes) ? opcoes.classes : []),
    ])
  );

  const htmlBruto = String(content ?? "");
  const contentFinal = /parasita-scroll/.test(htmlBruto)
    ? htmlBruto
    : `<div class="parasita-container"><div class="parasita-scroll">${htmlBruto}</div></div>`;

  const userRender = opcoes.render;
  const { window: winExtra, position: posExtra, classes: _ignClasses, render: _ignRender, ...resto } = opcoes;

  return metodo.call(DialogV2, {
    rejectClose: false,
    ...resto,
    classes: classesFinais,
    window: {
      title,
      resizable: true,
      ...(winExtra || {}),
    },
    position: {
      width,
      ...(height ? { height } : {}),
      ...(posExtra || {}),
    },
    content: contentFinal,
    render: (ev, dialog) => {
      aplicarIconeParasitaNaJanela(dialog || ev?.target);
      userRender?.(ev, dialog);
    },
  });
}

/**
 * Ativa dropdown dinâmico de autocomplete em todos os `input.parasita-search`
 * cujo `data-filter-target` aponta para um `<select>`.
 * Ao digitar (ex.: "mon"), exibe imediatamente as opções correspondentes para clique ou Enter.
 */
export function vincularAutocompleteSelects(root, normalizarFn = _normalizarPadrao) {
  if (!root) return;
  const inputs = root.querySelectorAll("input.parasita-search[data-filter-target]");

  inputs.forEach((input) => {
    if (input.dataset.parasitaAcBound === "1") return;
    const targetSel = input.dataset.filterTarget;
    if (!targetSel) return;
    const alvo = root.querySelector(targetSel);
    if (!alvo || alvo.tagName !== "SELECT") return;

    input.dataset.parasitaAcBound = "1";

    // Envolve o input em um container relativo para posicionar o dropdown
    let wrap = input.parentElement;
    if (!wrap || !wrap.classList.contains("parasita-ac-wrap")) {
      wrap = document.createElement("div");
      wrap.className = "parasita-ac-wrap";
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
    }

    const dropdown = document.createElement("div");
    dropdown.className = "parasita-ac-dropdown";
    dropdown.hidden = true;
    wrap.appendChild(dropdown);

    const fechar = () => {
      dropdown.hidden = true;
    };

    const renderSugestoes = () => {
      const termoBruto = String(input.value || "").trim();
      const termo = normalizarFn(termoBruto);
      if (!termo) {
        fechar();
        return;
      }

      const correspondencias = [];
      for (const opt of alvo.options) {
        if (!opt.value || opt.disabled) continue;
        const txt = String(opt.textContent || "").trim();
        if (normalizarFn(txt).includes(termo)) {
          correspondencias.push({ value: opt.value, text: txt });
        }
        if (correspondencias.length >= 25) break;
      }

      dropdown.innerHTML = "";
      if (!correspondencias.length) {
        const vazio = document.createElement("div");
        vazio.className = "parasita-ac-empty";
        vazio.textContent = "Nenhum item encontrado.";
        dropdown.appendChild(vazio);
        dropdown.hidden = false;
        return;
      }

      for (const item of correspondencias) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "parasita-ac-item";
        btn.textContent = item.text;
        btn.addEventListener("mousedown", (ev) => {
          ev.preventDefault();
          alvo.value = item.value;
          input.value = "";
          fechar();
          // Reexibe todas as opções do select e dispara change para atualizar o estado do app
          for (const o of alvo.options) o.hidden = false;
          alvo.dispatchEvent(new Event("change", { bubbles: true }));
        });
        dropdown.appendChild(btn);
      }
      dropdown.hidden = false;
    };

    input.addEventListener("input", renderSugestoes);
    input.addEventListener("focus", renderSugestoes);
    input.addEventListener("blur", () => setTimeout(fechar, 150));
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        fechar();
      } else if (ev.key === "Enter" && !dropdown.hidden) {
        const primeiro = dropdown.querySelector("button.parasita-ac-item");
        if (primeiro) {
          ev.preventDefault();
          primeiro.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
        }
      }
    });
  });
}
