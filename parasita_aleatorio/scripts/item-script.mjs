/**
 * ParasitaAleatório — Item Script T20 (absorvido de `item-script-para-tormenta-20`)
 *
 * Permite associar um script JS personalizado a qualquer Item do sistema Tormenta 20
 * (armazenado em `flags.t20-extras.itemScript`, com leitura retrocompatível de
 * `flags.item-script-para-tormenta-20.script`) que roda automaticamente após `item.roll()`.
 */

import { MODULE_ID } from "./text-utils.mjs";

export const FLAG_ITEM_SCRIPT = "itemScript";
export const FLAG_EFFECT_SCRIPT = "effectScript";
export const SETTING_ITEM_SCRIPT_ATIVO = "itemScriptAtivo";

export const PRESETS_ITEM_SCRIPT = [
  {
    id: "chat_efeito",
    label: "Anunciar efeito especial no Chat",
    codigo: `await ChatMessage.create({
  speaker,
  content: \`<p><strong>\${item.name}</strong> ativou seu efeito especial!</p>\`
});`,
  },
  {
    id: "rolar_dano_extra",
    label: "Rolar dano extra (1d6) no Chat",
    codigo: `const r = await new Roll("1d6").evaluate();
await r.toMessage({ speaker, flavor: \`Dano extra — \${item.name}\` });`,
  },
  {
    id: "notificar_gm",
    label: "Sussurrar lembrete ao Mestre",
    codigo: `await ChatMessage.create({
  speaker,
  whisper: ChatMessage.getWhisperRecipients("GM").map((u) => u.id),
  content: \`<p><em>Lembrete (\${item.name}):</em> verificar teste de resistência ou condição.</p>\`
});`,
  },
  {
    id: "passos_todos_dados",
    label: "Aplicar Passos (+1 / -1) em todos os dados rolados",
    codigo: `// Altere PASSOS (+1, +2, -1, etc.) conforme a habilidade/item
const PASSOS = 1;
const TABELA = ["1d2","1d3","1d4","1d6","1d8","1d10","1d12","3d6","4d6","4d8","4d10","4d12"];
const EQUIV = { "2d4": "1d8", "2d6": "1d12", "3d4": "1d12", "2d8": "3d6", "2d10": "4d6" };
const FACES = [2, 3, 4, 6, 8, 10, 12];

function alterarDado(qtd, faces, passos) {
  const chave = \`\${qtd}d\${faces}\`;
  const canon = EQUIV[chave] || chave;
  const idx = TABELA.indexOf(canon);
  if (idx >= 0) {
    const novoIdx = Math.max(0, Math.min(TABELA.length - 1, idx + passos));
    return TABELA[novoIdx];
  }
  const fIdx = FACES.indexOf(faces);
  if (fIdx >= 0) {
    const novoF = FACES[Math.max(0, Math.min(FACES.length - 1, fIdx + passos))];
    return \`\${qtd}d\${novoF}\`;
  }
  return chave;
}

const aplicarPassos = (formula, p) =>
  String(formula || "").replace(/(\\d+)d(\\d+)/gi, (_m, q, f) =>
    alterarDado(Number(q), Number(f), p)
  );

// Captura todas as rolagens do último card/rollResult (ignora 1d20 de ataque/teste)
const rolls = [];
if (rollResult?.rolls?.length) rolls.push(...rollResult.rolls);
else if (rollResult?.formula) rolls.push(rollResult);
else {
  const ultMsg = game.messages.contents.slice().reverse().find((m) => m.rolls?.length);
  if (ultMsg) rolls.push(...ultMsg.rolls);
}

const formulasDano = rolls
  .map((r) => r.formula)
  .filter((f) => f && !/^\\s*\\d*d20\\b/i.test(f));

if (!formulasDano.length) {
  ui.notifications.warn("Nenhuma rolagem de dano/efeito encontrada para aplicar passos.");
  return;
}

for (const orig of formulasDano) {
  const nova = aplicarPassos(orig, PASSOS);
  if (nova === orig) continue;
  const novoRoll = await new Roll(nova, actor?.getRollData?.() || {}).evaluate();
  await novoRoll.toMessage({
    speaker,
    flavor: \`<strong>\${item?.name || "Passos"}</strong> (\${PASSOS > 0 ? "+" : ""}\${PASSOS} passo): <code>\${orig}</code> → <code>\${nova}</code>\`,
  });
}`,
  },
];

const TABELA_PASSOS_T20 = ["1d2", "1d3", "1d4", "1d6", "1d8", "1d10", "1d12", "3d6", "4d6", "4d8", "4d10", "4d12"];
const EQUIV_PASSOS_T20 = { "2d4": "1d8", "2d6": "1d12", "3d4": "1d12", "2d8": "3d6", "2d10": "4d6" };
const FACES_PASSOS_T20 = [2, 3, 4, 6, 8, 10, 12];

/**
 * Aplica `passos` (+1, +2, -1...) em todos os termos `NdF` de uma fórmula de rolagem T20
 * respeitando a Tabela de Passos de Dano oficial (T20 JdA, p. 106).
 */
export function aplicarPassosEmFormula(formula, passos = 1) {
  const p = Math.trunc(Number(passos) || 0);
  if (!p) return String(formula || "");
  return String(formula || "").replace(/(\d+)d(\d+)/gi, (_m, qStr, fStr) => {
    const q = Number(qStr);
    const f = Number(fStr);
    const chave = `${q}d${f}`;
    const canon = EQUIV_PASSOS_T20[chave] || chave;
    const idx = TABELA_PASSOS_T20.indexOf(canon);
    if (idx >= 0) {
      return TABELA_PASSOS_T20[Math.max(0, Math.min(TABELA_PASSOS_T20.length - 1, idx + p))];
    }
    const fIdx = FACES_PASSOS_T20.indexOf(f);
    if (fIdx >= 0) {
      return `${q}d${FACES_PASSOS_T20[Math.max(0, Math.min(FACES_PASSOS_T20.length - 1, fIdx + p))]}`;
    }
    return chave;
  });
}

export function lerScriptDoItem(item) {
  if (!item) return "";
  const próprio =
    typeof item.getFlag === "function"
      ? item.getFlag(MODULE_ID, FLAG_ITEM_SCRIPT)
      : item.flags?.[MODULE_ID]?.[FLAG_ITEM_SCRIPT];
  if (próprio) return String(próprio);
  const legado = item.flags?.["item-script-para-tormenta-20"]?.script;
  return legado ? String(legado) : "";
}

export async function salvarScriptNoItem(item, codigo) {
  if (!item) return false;
  const limpo = String(codigo || "").trim();
  if (!limpo) {
    if (typeof item.unsetFlag === "function") {
      await item.unsetFlag(MODULE_ID, FLAG_ITEM_SCRIPT);
    } else {
      await item.update({ [`flags.${MODULE_ID}.-=${FLAG_ITEM_SCRIPT}`]: null });
    }
    return true;
  }
  if (typeof item.setFlag === "function") {
    await item.setFlag(MODULE_ID, FLAG_ITEM_SCRIPT, limpo);
  } else {
    await item.update({ [`flags.${MODULE_ID}.${FLAG_ITEM_SCRIPT}`]: limpo });
  }
  return true;
}

export function lerScriptDoEfeito(effect) {
  if (!effect) return { presetId: "", codigo: "" };
  const raw =
    typeof effect.getFlag === "function"
      ? effect.getFlag(MODULE_ID, FLAG_EFFECT_SCRIPT)
      : effect.flags?.[MODULE_ID]?.[FLAG_EFFECT_SCRIPT];
  if (!raw) return { presetId: "", codigo: "" };
  if (typeof raw === "string") return { presetId: "", codigo: raw };
  return {
    presetId: String(raw.presetId || ""),
    codigo: String(raw.codigo || ""),
  };
}

export async function executarScriptDoEfeito(effect, { item = null, actor = null, rollResult = null, codigoOverride = null } = {}) {
  const cfg = lerScriptDoEfeito(effect);
  const script = codigoOverride != null ? String(codigoOverride) : cfg.codigo;
  if (!script.trim()) return false;
  try {
    const parentDoc = effect?.parent || null;
    const itemRef = item || (parentDoc?.documentName === "Item" ? parentDoc : null);
    const actorRef =
      actor ||
      (parentDoc?.documentName === "Actor" ? parentDoc : itemRef?.actor || itemRef?.parent || null);
    const token = actorRef?.getActiveTokens?.()?.[0] || null;
    const speaker = typeof ChatMessage !== "undefined" ? ChatMessage.getSpeaker({ actor: actorRef, token }) : {};
    const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
    const fn = new AsyncFn(
      "actor",
      "item",
      "effect",
      "rollResult",
      "token",
      "speaker",
      "ChatMessage",
      "Roll",
      "canvas",
      "game",
      "ui",
      script
    );
    await fn(
      actorRef,
      itemRef,
      effect,
      rollResult,
      token,
      speaker,
      globalThis.ChatMessage,
      globalThis.Roll,
      globalThis.canvas,
      globalThis.game,
      globalThis.ui
    );
    return true;
  } catch (err) {
    console.error(`ParasitaAleatório [Effect Script] erro em '${effect?.name}':`, err);
    globalThis.ui?.notifications?.error(`Erro no Script do Efeito '${effect?.name}' (veja o console F12).`);
    return false;
  }
}

export async function executarScriptDoItem(item, codigoOverride = null, rollResult = null) {
  const script = codigoOverride != null ? String(codigoOverride) : lerScriptDoItem(item);
  if (!script.trim()) return false;
  try {
    const actor = item?.actor || item?.parent || null;
    const token = actor?.getActiveTokens?.()?.[0] || null;
    const speaker = typeof ChatMessage !== "undefined" ? ChatMessage.getSpeaker({ actor, token }) : {};
    const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
    const fn = new AsyncFn(
      "actor",
      "item",
      "rollResult",
      "token",
      "speaker",
      "ChatMessage",
      "Roll",
      "canvas",
      "game",
      "ui",
      script
    );
    await fn(
      actor,
      item,
      rollResult,
      token,
      speaker,
      globalThis.ChatMessage,
      globalThis.Roll,
      globalThis.canvas,
      globalThis.game,
      globalThis.ui
    );
    return true;
  } catch (err) {
    console.error(`ParasitaAleatório [Item Script] erro em '${item?.name}':`, err);
    globalThis.ui?.notifications?.error(`Erro no Script de '${item?.name}' (veja o console F12).`);
    return false;
  }
}

async function _executarScriptsAposRollItem(item, rollResult) {
  if (lerScriptDoItem(item)) {
    await executarScriptDoItem(item, null, rollResult);
  }
  const efeitosItem = Array.from(item?.effects?.values ? item.effects.values() : item?.effects || []);
  for (const ef of efeitosItem) {
    const onuse = Boolean(ef.system?.onuse ?? ef.flags?.tormenta20?.onuse);
    if (!onuse || ef.disabled) continue;
    if (lerScriptDoEfeito(ef).codigo) {
      await executarScriptDoEfeito(ef, { item, actor: item.actor || item.parent, rollResult });
    }
  }
}

export function registrarWrapperItemScript() {
  Hooks.once("ready", () => {
    const estaHabilitado = () => {
      try {
        return Boolean(game.settings.get(MODULE_ID, SETTING_ITEM_SCRIPT_ATIVO));
      } catch {
        return true;
      }
    };

    // 1. Executa scripts de Item e de Efeitos de Uso ativos ao rolar o Item
    const ItemCls = CONFIG.Item?.documentClass;
    if (ItemCls?.prototype?.roll) {
      if (globalThis.libWrapper?.register) {
        globalThis.libWrapper.register(
          MODULE_ID,
          "CONFIG.Item.documentClass.prototype.roll",
          async function (wrapped, ...args) {
            const result = await wrapped(...args);
            if (estaHabilitado()) {
              await _executarScriptsAposRollItem(this, result);
            }
            return result;
          },
          "WRAPPER"
        );
      } else {
        const originalRoll = ItemCls.prototype.roll;
        ItemCls.prototype.roll = async function (...args) {
          const result = await originalRoll.apply(this, args);
          if (estaHabilitado()) {
            await _executarScriptsAposRollItem(this, result);
          }
          return result;
        };
      }
    }

    // 2. Executa scripts acoplados em Active Effects quando aplicados/ativados em um Ator
    Hooks.on("createActiveEffect", async (effect, _options, userId) => {
      if (!estaHabilitado() || userId !== game.user?.id) return;
      if (effect?.disabled || effect?.parent?.documentName !== "Actor") return;
      if (lerScriptDoEfeito(effect).codigo) {
        await executarScriptDoEfeito(effect, { actor: effect.parent });
      }
    });

    Hooks.on("updateActiveEffect", async (effect, changes, _options, userId) => {
      if (!estaHabilitado() || userId !== game.user?.id) return;
      if (changes?.disabled !== false || effect?.parent?.documentName !== "Actor") return;
      if (lerScriptDoEfeito(effect).codigo) {
        await executarScriptDoEfeito(effect, { actor: effect.parent });
      }
    });
  });
}
