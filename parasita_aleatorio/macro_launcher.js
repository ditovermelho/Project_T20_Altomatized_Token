/**
 * Macro Script para `packs/macros-extras` — ParasitaAleatório
 *
 * Abre o Assistente de Criação (Passo a Passo Guiado ou Modo Livre) e Subida de Nível / Multiclasse
 * respeitando a configuração `t20-extras.parasitaAtivo` em Game Settings.
 */

(() => {
  const api = game.modules.get("t20-extras")?.api;
  if (!api?.abrirParasita) {
    ui.notifications.error(
      "ParasitaAleatório não está carregado. Verifique se o módulo 't20-extras' está ativo e com `parasita_aleatorio/scripts/main.mjs` registrado em `module.json`."
    );
    return;
  }

  const controlado = canvas.tokens?.controlled?.[0]?.actor;
  api.abrirParasita(controlado?.type === "character" ? controlado : null);
})();
