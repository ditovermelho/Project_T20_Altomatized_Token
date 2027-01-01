/**
 * ParasitaAleatório — Ponto de Entrada do Módulo (`t20-extras`)
 *
 * - Registra a configuração `t20-extras.parasitaAtivo` em Game Settings (ativar/desativar sem tocar nos compêndios).
 * - Acopla o botão "ParasitaAleatório" no cabeçalho das fichas de Personagem (Foundry v14 ApplicationV2 e fallback v12/v13).
 * - Expõe `game.modules.get("t20-extras").api.abrirParasita(actor)` para uso pela Macro em `packs/macros-extras`.
 */

import {
  MODULE_ID,
  SETTING_COMPENDIOS_LISTA,
  SETTING_COMPENDIOS_MODO,
  SETTING_INCLUIR_MUNDO,
  invalidarCacheIndices,
} from "./catalog-loader.mjs";
import {
  ESTADO_CALENDARIO_PADRAO,
  ParasitaCalendarApp,
  SETTING_CALENDARIO_ARTON,
} from "./arton-calendar.mjs";
import {
  dividirMoedasEntreGrupo,
  obterIntegracoesAtivas,
  registrarHooksIntegracoes,
  rolarTesouroDoCombateAtual,
  solicitarTesteTokenBar,
} from "./integrations.mjs";
import {
  SETTING_ITEM_SCRIPT_ATIVO,
  registrarWrapperItemScript,
} from "./item-script.mjs";
import { ParasitaInspectorApp } from "./inspector-app.mjs";
import { abrirAssistenteBaseDominio, sincronizarEfeitosBaseParaResidentes } from "./base-dominio-app.mjs";
import { inicializarSocketParasita, registrarHandlerSocket } from "./parasita-socket.mjs";
import { ParasitaNewActorApp } from "./new-actor-app.mjs";
import { ParasitaEncounterApp } from "./encounter-roller.mjs";
import { ParasitaGolpePessoalApp } from "./golpe-pessoal.mjs";
import { abrirFerramentasCampanha as _abrirCampanhaApp } from "./campaign-tools.mjs";
import { registrarHooksNativosFoundry } from "./foundry-hooks.mjs";
import {
  abrirDialogoErrataItem,
  aplicarErratasNoDocumento,
  auditarErratasPacks,
  carregarErratasT20,
  importarErratasExtrasParaFilaQA,
  obterIndiceErratasSincrono,
  verificarErrataNoDocumento,
} from "./errata-manager.mjs";
import {
  autoConfigurarPastaQA,
  importarECorrigirEfeitosPacks,
  reaplicarPastaQANosCompendios,
  registrarHooksEscolhasItens,
} from "./effect-repair.mjs";
import {
  contarPoderesDistincaoNoAtor,
  registrarHooksDistincoes,
  sincronizarEfeitosDistincaoDoAtor,
} from "./distinction-tracker.mjs";
import {
  SETTING_QI_JOURNALS,
  indexarJournalsNoQuickInsert,
  registrarIntegracaoQuickInsert,
} from "./quick-insert-journals.mjs";
import {
  ESTADO_DOCK_PADRAO,
  MENU_PLAYERS_CONFIG_PADRAO,
  SETTING_DOCK_ESTADO,
  SETTING_EXIBIR_DOCK,
  SETTING_MENU_PLAYERS_CONFIG,
  renderizarDockParasita,
} from "./parasita-dock.mjs";
import {
  REGRAS_OPCIONAIS_PADRAO,
  RegrasOpcionaisMenuApp,
  SETTING_REGRAS_OPCIONAIS,
  lerRegrasOpcionais,
} from "./regras-opcionais.mjs";
import { ParasitaSceneAssistantApp } from "./scene-assistant.mjs";
import {
  posicionarEfeitoDeMapaNoClique,
  posicionarTokensDaPastaNoMapa,
  registrarHookDropPastaNoMapa,
} from "./quick-drop.mjs";
import { abrirMenuMutagenista, abrirMenuRitualLich } from "./special-menus.mjs";
import {
  registrarHooksAprimoramentosMagias,
  sincronizarAprimoramentosMagiasDoAtor,
} from "./spell-enhancements.mjs";
import {
  ParasitaUtilitiesApp,
  adicionarMultiplaIniciativa,
  executarDescansoGrupo,
  executarIniciativaUnicaInimigos,
  executarMacroConfuso,
  executarMacroSangrando,
} from "./t20-utilities.mjs";
import {
  SETTING_AGRUPAR_CONDICOES,
  reaplicarAgrupamentoEmTodosTokens,
  registrarHooksAgrupamentoCondicoes,
} from "./token-effects-cluster.mjs";
import {
  alternarMontariaSelecionados,
  desmontarToken,
  montarToken,
  registrarHooksMontaria,
} from "./token-mount.mjs";
import {
  aplicarTransformacaoToken,
  registrarGatilhosTransformacao,
  reverterTransformacaoToken,
} from "./token-transform.mjs";
import { ParasitaTreasureApp } from "./treasure-app.mjs";
import {
  SETTING_SYNC_TOKENS,
  registrarHooksSincronizacaoTokens,
  sincronizarTokenDoAtor,
} from "./token-sync.mjs";
import {
  SETTING_VISAO_AUTOMATICA_T20,
  calcularConfigVisaoTokenT20,
  extrairSentidosT20,
  registrarHooksVisaoT20,
  sincronizarVisaoTokenT20,
} from "./t20-vision.mjs";
import {
  ParasitaItemPileApp,
  abrirItemPileT20,
  calcularTrocoRealistaT20,
  executarCompraLojaT20,
  executarSaquePilhaT20,
  executarTrocaEntreAtoresT20,
  executarVendaLojaT20,
  marcarComoPilhaOuMercador,
  registrarSocketItemPilesT20,
} from "./item-piles-t20.mjs";
import {
  CATALOGO_AURAS_T20,
  CATALOGO_DANO_CONTINUO_T20,
  calcularTokensNaAura,
  formatarEstadoSaudeMetagame,
  processarDanoContinuoTurno,
  registrarAuraNoToken,
  registrarDanoContinuo,
  registrarHooksAurasEDanoContinuo,
} from "./t20-auras-dot.mjs";
import {
  CATALOGO_VENENOS_T20,
  alternarIdentificacaoItemT20,
  aplicarDanoComResistenciaT20,
  aplicarVenenoNaArmaT20,
  calcularDanoEsperadoT20,
  calcularNivelEfetivoBriga,
  consumirMunicaoT20,
  converterMagiaEmEngenhocaT20,
  montarAtaqueComEscudoT20,
  sincronizarAtaqueDesarmadoBriga,
} from "./t20-combat-automations.mjs";
import {
  CATALOGO_SKINS_T20,
  SETTING_SKIN_GLOBAL_T20,
  abrirSeletorSkinT20,
  aoMudarSkinGlobal,
  aplicarSkinEmElemento,
  definirSkinDoAtor,
  listarSkinsDisponiveis,
  obterSkinDoAtor,
  registrarHooksSkinsT20,
} from "./t20-skins.mjs";
import {
  SETTING_SYNC_DADOS_SKIN,
  abrirConfiguradorDados3D,
  aplicarDados3DPorSkin,
  registrarIntegracaoDiceSoNice,
} from "./dice-so-nice-t20.mjs";
import {
  CONFIG_LANDING_PAGE_PADRAO,
  PERFIS_LANDING_PAGE_T20,
  ParasitaLandingPageApp,
  SETTING_LANDING_PAGE_CONFIG,
  abrirLandingPageT20,
  gerarSpecTilesMATT,
  montarCartasJogadores,
  montarSpecCenaLandingPage,
  posicionarMobiliaNaCenaBase,
  registrarSocketLandingPage,
  registrarSyncMolduraCarrossel,
} from "./landing-page-builder.mjs";
import {
  SETTING_GRUPOS_JOGADORES,
  SETTING_LOJA_ATIVA,
  obterEstadoLojaAtiva,
  obterRecursosGrupoParaJogador,
} from "./party-groups.mjs";
import {
  abrirFichaSimplificadaT20,
  gerarLogAuditoriaFichaT20,
  gerarStatblockSimplificadoHTML,
} from "./ficha-auditoria.mjs";
import {
  abrirImportadorFichasDeNimb,
  importarFichaNimbParaDadosAtor,
} from "./fichas-nimb-tools.mjs";
import {
  ParasitaActorSheet,
  prepararContextoFichaParasita,
  registrarFichaParasitaT20,
} from "./parasita-actor-sheet.mjs";
import { abrirConfiguradorFichaParasita } from "./sheet-config-app.mjs";
import { ParasitaWizardApp } from "./wizard-app.mjs";
import { abrirObservadorAssistente, registrarSocketWizardMonitor } from "./wizard-monitor.mjs";
import { abrirDialogoParasita, escapeHtml } from "./ui-helpers.mjs";

const SETTING_ATIVO = "parasitaAtivo";

function estaAtivo() {
  try {
    return Boolean(game.settings.get(MODULE_ID, SETTING_ATIVO));
  } catch {
    return true;
  }
}

export function abrirParasita(actorOpcional = null) {
  if (!estaAtivo()) {
    ui.notifications.warn("ParasitaAleatório está desativado em Configurações do Jogo (Game Settings).");
    return null;
  }

  let actor = actorOpcional;
  if (!actor) {
    const controlado = canvas?.tokens?.controlled?.[0]?.actor;
    const placeables = canvas?.tokens?.placeables || [];
    const userChar = game.user?.character;
    const emCenaUserChar = userChar?.type === "character"
      ? placeables.find((t) => t.actor?.id === userChar.id)?.actor
      : null;
    const emCenaDono = placeables.find(
      (t) =>
        t.actor?.type === "character" &&
        Number(t.document?.disposition ?? 1) !== -1 &&
        (game.user?.isGM ? t.actor.hasPlayerOwner : t.actor.isOwner)
    )?.actor;

    if (controlado?.type === "character" && (controlado.isOwner || game.user?.isGM)) {
      actor = controlado;
    } else if (emCenaUserChar) {
      actor = emCenaUserChar;
    } else if (emCenaDono) {
      actor = emCenaDono;
    } else if (userChar?.type === "character") {
      actor = userChar;
    } else if (!game.user?.isGM) {
      actor = game.actors.find((a) => a.type === "character" && a.isOwner) || null;
    }
  }

  if (!actor || actor.type !== "character") {
    ui.notifications.warn("Selecione um personagem de jogador (type: character) para abrir o ParasitaAleatório.");
    return null;
  }

  if (!actor.isOwner && !game.user.isGM) {
    ui.notifications.warn(`Você não tem permissão de dono na ficha de ${actor.name}.`);
    return null;
  }

  const app = new ParasitaWizardApp(actor);
  app.render(true);
  return app;
}

export function abrirInspetorParasita(doc, opcoes = {}) {
  if (!estaAtivo()) {
    ui.notifications.warn("ParasitaAleatório está desativado em Configurações do Jogo (Game Settings).");
    return null;
  }
  if (!doc) return null;
  const ehItemEquipavel = doc.documentName === "Item" && ["arma", "equipamento"].includes(doc.type);
  if (!game.user.isGM && !(ehItemEquipavel && doc.isOwner)) {
    ui.notifications.warn("Este recurso do ParasitaAleatório é restrito ao Mestre (ou ao dono da arma/equipamento para Superiores & Encantos).");
    return null;
  }
  const app = new ParasitaInspectorApp(doc, opcoes);
  app.render(true);
  return app;
}

export function abrirAssistenteCena(scene) {
  if (!estaAtivo()) {
    ui.notifications.warn("ParasitaAleatório está desativado em Configurações do Jogo (Game Settings).");
    return null;
  }
  if (!game.user.isGM) {
    ui.notifications.warn("O Assistente de Mapas/Cenas é restrito ao Mestre.");
    return null;
  }
  if (!scene) return null;
  const app = new ParasitaSceneAssistantApp(scene);
  app.render(true);
  return app;
}

export function abrirRoladorTesouros(actorOpcional = null, opcoes = {}) {
  if (!estaAtivo()) {
    ui.notifications.warn("ParasitaAleatório está desativado em Configurações do Jogo (Game Settings).");
    return null;
  }
  if (!game.user.isGM) {
    ui.notifications.warn("A Rolagem de Tesouros do ParasitaAleatório é restrita ao Mestre.");
    return null;
  }
  const actor = actorOpcional || (!opcoes.resultadoInicial ? canvas?.tokens?.controlled?.[0]?.actor : null) || null;
  const app = new ParasitaTreasureApp(actor, opcoes);
  app.render(true);
  return app;
}

export function abrirCalendarioArton() {
  if (!estaAtivo()) {
    ui.notifications.warn("ParasitaAleatório está desativado em Configurações do Jogo (Game Settings).");
    return null;
  }
  const app = new ParasitaCalendarApp();
  app.render(true);
  return app;
}

export function abrirUtilitarios(abaInicial = "condicoes") {
  if (!estaAtivo()) {
    ui.notifications.warn("ParasitaAleatório está desativado em Configurações do Jogo (Game Settings).");
    return null;
  }
  const app = new ParasitaUtilitiesApp({ abaInicial });
  app.render(true);
  return app;
}

export function abrirNovaFicha() {
  if (!estaAtivo()) {
    ui.notifications.warn("ParasitaAleatório está desativado em Configurações do Jogo (Game Settings).");
    return null;
  }
  if (!game.user.isGM) {
    ui.notifications.warn("A criação de novas fichas pelo ParasitaAleatório é restrita ao Mestre.");
    return null;
  }
  const app = new ParasitaNewActorApp({ abrirWizard: (ator) => abrirParasita(ator) });
  app.render(true);
  return app;
}

export function abrirEncontros(abaInicial = "ameacas") {
  if (!estaAtivo()) {
    ui.notifications.warn("ParasitaAleatório está desativado em Configurações do Jogo (Game Settings).");
    return null;
  }
  const app = new ParasitaEncounterApp({ abaInicial, abrirTesouro: abrirRoladorTesouros });
  app.render(true);
  return app;
}

export function abrirGolpePessoal(actorOpcional = null) {
  if (!estaAtivo()) {
    ui.notifications.warn("ParasitaAleatório está desativado em Configurações do Jogo (Game Settings).");
    return null;
  }
  const app = new ParasitaGolpePessoalApp(actorOpcional);
  app.render(true);
  return app;
}

export async function abrirPreviewEngenhocaT20(magiaDoc) {
  if (!estaAtivo()) {
    ui.notifications.warn("ParasitaAleatório está desativado em Configurações do Jogo (Game Settings).");
    return null;
  }
  if (!magiaDoc || magiaDoc.type !== "magia") return null;
  if (!magiaDoc.isOwner && !game.user?.isGM) {
    ui.notifications.warn("Você não tem permissão para converter esta magia em Engenhoca.");
    return null;
  }
  const eng = converterMagiaEmEngenhocaT20(magiaDoc);
  if (!eng) return null;
  const meta = eng.flags?.[MODULE_ID] || {};
  const podeCriarNoAtor = Boolean(magiaDoc.parent && typeof magiaDoc.parent.createEmbeddedDocuments === "function");
  const content = `
    <div class="parasita-engenhoca-preview">
      <p><strong>${escapeHtml(eng.name)}</strong></p>
      <ul>
        <li><strong>Círculo:</strong> ${meta.circulo ?? 1}º</li>
        <li><strong>Ativação:</strong> Ofício (Engenhoqueiro) <strong>CD ${meta.cdBase ?? 16}</strong> (+5 por uso adicional no dia)</li>
        <li><strong>Custo de Fabricação:</strong> T$ ${meta.precoFabricacao ?? 100} (1 espaço, 0 PM)</li>
      </ul>
      <p class="parasita-muted">${podeCriarNoAtor ? `Será adicionada à ficha de ${escapeHtml(magiaDoc.parent.name)}.` : "Será criada na aba Itens do Mundo."}</p>
    </div>
  `;
  return abrirDialogoParasita({
    tipo: "wait",
    classes: ["parasita-engenhoca-dialog"],
    title: `Engenhoca T20 — ${magiaDoc.name}`,
    width: 480,
    content,
    buttons: [
      {
        action: "criar",
        label: "Criar Engenhoca",
        icon: "fa-solid fa-gears",
        default: true,
        callback: async () => {
          if (podeCriarNoAtor) {
            await magiaDoc.parent.createEmbeddedDocuments("Item", [eng]);
            ui.notifications.info(`Engenhoca "${eng.name}" criada em ${magiaDoc.parent.name}.`);
          } else if (globalThis.Item?.create) {
            await Item.create(eng);
            ui.notifications.info(`Engenhoca "${eng.name}" criada no Mundo.`);
          }
          return eng;
        },
      },
      {
        action: "fechar",
        label: "Fechar",
        icon: "fa-solid fa-times",
      },
    ],
  });
}

export function abrirFerramentasCampanha(options = {}) {
  if (!estaAtivo()) {
    ui.notifications.warn("ParasitaAleatório está desativado em Configurações do Jogo (Game Settings).");
    return null;
  }
  return _abrirCampanhaApp(options);
}

export async function rolarTesouroCombate(combatOpcional = null) {
  if (!estaAtivo()) {
    ui.notifications.warn("ParasitaAleatório está desativado em Configurações do Jogo (Game Settings).");
    return null;
  }
  if (!game.user.isGM) {
    ui.notifications.warn("A Rolagem de Tesouro do Combate é restrita ao Mestre.");
    return null;
  }
  return rolarTesouroDoCombateAtual(abrirRoladorTesouros, combatOpcional);
}

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, SETTING_ATIVO, {
    name: "Ativar ParasitaAleatório",
    hint: "Exibe o botão do Assistente de Criação/Evolução T20+ no cabeçalho das fichas de personagem e habilita a Macro em macros-extras.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register(MODULE_ID, SETTING_REGRAS_OPCIONAIS, {
    name: "Regras Opcionais da Campanha (Dados)",
    scope: "world",
    config: false,
    type: Object,
    default: REGRAS_OPCIONAIS_PADRAO,
  });

  game.settings.registerMenu(MODULE_ID, "regrasOpcionaisMenu", {
    name: "Regras Opcionais da Campanha (Heróis de Arton)",
    label: "Configurar Regras Opcionais",
    hint: "Ative ou desative regras opcionais (Atributos Variados, Raças/Devoções Abertas, Complicações, Idades Variadas, Objetivos, Papéis, Combate Avançado e Estilos de Jogo).",
    icon: "fa-solid fa-sliders",
    type: RegrasOpcionaisMenuApp,
    restricted: true,
  });

  game.settings.register(MODULE_ID, SETTING_SYNC_TOKENS, {
    name: "Sincronização Dinâmica Ficha ↔ Token",
    hint: "Sincroniza automaticamente Nome, Visão (Escuro/Penumbra/Percepção às Cegas), Tamanho e Movimento Terrestre padrão (Foundry v14) entre a ficha e o Token.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register(MODULE_ID, SETTING_COMPENDIOS_MODO, {
    name: "Compêndios Reconhecidos pelo Parasita",
    hint: "Escolha se o ParasitaAleatório lê apenas os compêndios padrão (Base + t20-extras), TODOS os compêndios ativos ou apenas os IDs especificados abaixo.",
    scope: "world",
    config: true,
    type: String,
    choices: {
      padrao: "Padrão (tormenta20 + t20-extras)",
      todos: "Todos os compêndios ativos do Mundo",
      especificos: "Apenas compêndios especificados na lista abaixo",
    },
    default: "padrao",
    onChange: () => invalidarCacheIndices(),
  });

  game.settings.register(MODULE_ID, SETTING_COMPENDIOS_LISTA, {
    name: "Lista de Compêndios Específicos (IDs)",
    hint: "Usado quando o modo acima estiver em 'Apenas compêndios especificados'. Separe os IDs por vírgula ou quebra de linha (ex.: tormenta20.equipamentos, t20-extras.equipamentos-extras, meu-mod.itens).",
    scope: "world",
    config: true,
    type: String,
    default: "",
    onChange: () => invalidarCacheIndices(),
  });

  game.settings.register(MODULE_ID, SETTING_INCLUIR_MUNDO, {
    name: "Reconhecer Todos os Itens do Mundo",
    hint: "Quando ativado, o ParasitaAleatório também reconhece raças, classes, poderes, magias, armas, armaduras, equipamentos, poções e itens mágicos criados diretamente na aba Itens do Mundo.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => invalidarCacheIndices(),
  });

  game.settings.register(MODULE_ID, SETTING_ITEM_SCRIPT_ATIVO, {
    name: "Executar Scripts em Itens ao Rolar (Item Script T20)",
    hint: "Quando ativado, itens com script JS configurado na aba 'Script' do Inspetor executam automaticamente ao serem rolados.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register(MODULE_ID, SETTING_CALENDARIO_ARTON, {
    name: "Calendário de Arton (Estado)",
    scope: "world",
    config: false,
    type: Object,
    default: ESTADO_CALENDARIO_PADRAO,
  });

  game.settings.register(MODULE_ID, SETTING_LANDING_PAGE_CONFIG, {
    name: "Landing Page & Base Interativa (Configurações Salvas)",
    scope: "world",
    config: false,
    type: Object,
    default: CONFIG_LANDING_PAGE_PADRAO,
  });

  game.settings.register(MODULE_ID, SETTING_AGRUPAR_CONDICOES, {
    name: "Agrupar Múltiplas Condições no Token (Ícone Único Expansível)",
    hint: "Quando um token possui 2 ou mais condições/efeitos ativos, substitui os vários ícones sobre o token por um único badge clicável (✦ N) que expande ao clicar.",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => reaplicarAgrupamentoEmTodosTokens(),
  });

  game.settings.register(MODULE_ID, SETTING_QI_JOURNALS, {
    name: "Integrar Páginas de Diários (Journals) no Quick Insert",
    hint: "Quando o módulo Quick Insert - Search Widget estiver ativo, injeta automaticamente todas as páginas e subtítulos (h2/h3) de Diários do Mundo e Compêndios na busca rápida (Ctrl+Espaço).",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: (ativo) => {
      if (ativo) indexarJournalsNoQuickInsert();
    },
  });

  game.settings.register(MODULE_ID, SETTING_VISAO_AUTOMATICA_T20, {
    name: "Visão & Sentidos Automáticos T20 (Foundry v14)",
    hint: "Sincroniza automaticamente os sentidos da ficha T20 (Visão no Escuro, Penumbra, Percepção às Cegas, Faro, Ver o Invisível, Visão da Verdade) para a visão nativa do token sem monkey-patch.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register(MODULE_ID, SETTING_SKIN_GLOBAL_T20, {
    name: "Skin Global T20 (Fichas & Chat)",
    hint: "Define o tema visual padrão aplicado às fichas do sistema Tormenta 20 e aos cartões de chat (cada personagem também pode escolher uma skin individual).",
    scope: "client",
    config: true,
    type: String,
    choices: Object.fromEntries(listarSkinsDisponiveis().map((s) => [s.id, s.nome])),
    default: "padrao",
    onChange: () => aoMudarSkinGlobal(),
  });

  game.settings.register(MODULE_ID, SETTING_SYNC_DADOS_SKIN, {
    name: "Sincronizar Dados 3D (Dice So Nice) com a Skin da Ficha",
    hint: "Quando ativado e o módulo Dice So Nice estiver ativo, atualiza automaticamente as cores, material e textura dos seus dados 3D sempre que a Skin da Ficha do seu personagem mudar.",
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
  });

  const _obterRecursosGrupoDock = (actorAlvo = null) => {
    const ator =
      actorAlvo ||
      game.user?.character ||
      canvas?.tokens?.controlled?.[0]?.actor ||
      game.actors?.find((a) => a.type === "character" && a.isOwner) ||
      null;
    let grupos = [];
    let lojaAtiva = false;
    try {
      grupos = game.settings.get(MODULE_ID, SETTING_GRUPOS_JOGADORES) || [];
    } catch {
      grupos = [];
    }
    try {
      lojaAtiva = Boolean(obterEstadoLojaAtiva());
    } catch {
      try {
        lojaAtiva = Boolean(game.settings.get(MODULE_ID, SETTING_LOJA_ATIVA));
      } catch {
        lojaAtiva = false;
      }
    }
    const recursosGrupo = obterRecursosGrupoParaJogador(ator, { grupos, lojaAtiva });
    const tokensCena = canvas?.tokens?.placeables || [];
    const temTrocaDisponivel = Boolean(
      ator &&
        tokensCena.some(
          (t) =>
            !t?.document?.hidden &&
            t?.actor?.type === "character" &&
            t.actor.id &&
            t.actor.id !== ator.id
        )
    );
    return { ...recursosGrupo, temTrocaDisponivel };
  };

  const _acoesDock = {
    _obterRecursosGrupo: _obterRecursosGrupoDock,
    wizard: () => abrirParasita(),
    landingPage: () => abrirLandingPageT20(),
    skin: () => abrirSeletorSkinT20(game.user?.character || null),
    loja: () => {
      const lojaAtor =
        game.actors?.find((a) => a.flags?.[MODULE_ID]?.itemPileT20?.modo === "mercador") ||
        game.actors?.find((a) => a.flags?.[MODULE_ID]?.itemPileT20?.ativo) ||
        null;
      abrirItemPileT20(lojaAtor, game.user?.character || null);
    },
    bauGrupo: () => {
      const rec = _obterRecursosGrupoDock();
      const bau = rec?.bauActorId ? game.actors?.get(rec.bauActorId) : null;
      if (bau) {
        abrirItemPileT20(bau, game.user?.character || null);
      } else if (rec?.temTrocaDisponivel) {
        abrirItemPileT20(null, game.user?.character || null);
      } else {
        ui.notifications.warn("Nenhum Baú do Grupo ou parceiro de troca disponível na cena.");
      }
    },
    baseDominio: () => {
      const rec = _obterRecursosGrupoDock();
      const base = rec?.baseActorId ? game.actors?.get(rec.baseActorId) : null;
      if (base) abrirAssistenteBaseDominio(base);
      else ui.notifications.warn("Nenhuma Base & Domínio configurada para o seu grupo.");
    },
    lojaOuPilha: () => {
      const sel = canvas?.tokens?.controlled?.[0]?.actor;
      const pilha = sel || game.actors?.find((a) => a.flags?.[MODULE_ID]?.itemPileT20?.ativo);
      abrirItemPileT20(pilha, game.user?.character || null);
    },
    importarNimb: () => abrirImportadorFichasDeNimb(),
    condicoes: () => abrirUtilitarios("condicoes"),
    regrasRapidas: () => abrirFerramentasCampanha({ aba: "regras" }),
    descanso: () => abrirUtilitarios("descanso"),
    turnos: () => abrirUtilitarios("turnos"),
    calendario: () => abrirCalendarioArton(),
    montar: () => alternarMontariaSelecionados(),
    transformacao: () => abrirUtilitarios("transformacao"),
    golpePessoal: () => abrirGolpePessoal(),
    convocacoes: () => abrirUtilitarios("convocacoes"),
    hostilidades: () => abrirUtilitarios("hostilidades"),
    tesouro: () => abrirRoladorTesouros(),
    iniciativa: () => abrirUtilitarios("iniciativa"),
    cena: () => {
      if (canvas?.scene) abrirAssistenteCena(canvas.scene);
      else ui.notifications.warn("Nenhuma cena ativa encontrada.");
    },
    novaFicha: () => abrirNovaFicha(),
    observarAssistente: () => abrirObservadorAssistente(),
    encontros: () => abrirEncontros("ameacas"),
    campanha: () => abrirFerramentasCampanha({ aba: "ferramentas" }),
  };

  const atualizarDock = () => renderizarDockParasita(_acoesDock);

  game.settings.register(MODULE_ID, SETTING_EXIBIR_DOCK, {
    name: "Exibir Menu Flutuante do Parasita (Dock)",
    hint: "Exibe uma barra flutuante compacta, arrastável e retrátil (estilo Monk's TokenBar) com atalhos rápidos para todas as funções do ParasitaAleatório.",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => atualizarDock(),
  });

  game.settings.register(MODULE_ID, SETTING_DOCK_ESTADO, {
    name: "Posição e Estado do Menu Flutuante do Parasita",
    scope: "client",
    config: false,
    type: Object,
    default: ESTADO_DOCK_PADRAO,
  });

  game.settings.register(MODULE_ID, SETTING_GRUPOS_JOGADORES, {
    name: "Grupos de Jogadores (Baú & Base do Grupo)",
    scope: "world",
    config: false,
    type: Array,
    default: [],
    onChange: () => atualizarDock(),
  });

  game.settings.register(MODULE_ID, SETTING_LOJA_ATIVA, {
    name: "Loja Ativa na Campanha (Exibir Loja no Dock dos Jogadores)",
    hint: "Quando ativado, os jogadores visualizam o botão da Loja T20 no Dock flutuante.",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: () => atualizarDock(),
  });

  game.settings.register(MODULE_ID, SETTING_MENU_PLAYERS_CONFIG, {
    name: "Configuração do Menu dos Jogadores (Dock)",
    hint: "Define quais botões opcionais aparecem no Menu Players do Dock flutuante (controlado pelo GM no Escudo do Mestre).",
    scope: "world",
    config: false,
    type: Object,
    default: MENU_PLAYERS_CONFIG_PADRAO,
    onChange: () => atualizarDock(),
  });

  let _dockTimer = null;
  const _agendarAtualizacaoDock = () => {
    clearTimeout(_dockTimer);
    _dockTimer = setTimeout(() => atualizarDock(), 120);
  };

  // Evolução v14: Atalhos de Teclado nativos (Configurar Controles do Foundry)
  if (game.keybindings?.register) {
    const _regKey = (id, name, key, onDown) => {
      try {
        game.keybindings.register(MODULE_ID, id, {
          name,
          editable: [{ key, modifiers: ["Alt"] }],
          onDown: () => {
            if (!estaAtivo()) return false;
            onDown();
            return true;
          },
          precedence: CONST?.KEYBINDING_PRECEDENCE?.NORMAL ?? 0,
        });
      } catch {
        // Ignora se já registrado
      }
    };
    _regKey("abrirWizard", "PARASITA.Keybindings.AbrirWizard", "KeyP", () => abrirParasita());
    _regKey("abrirUtilitarios", "PARASITA.Keybindings.AbrirUtilitarios", "KeyU", () => abrirUtilitariosT20());
    _regKey("abrirCalendario", "PARASITA.Keybindings.AbrirCalendario", "KeyK", () => abrirCalendarioArton());
    _regKey("montarDesmontar", "PARASITA.Keybindings.MontarDesmontar", "KeyM", () => alternarMontariaSelecionados());
    _regKey("abrirCampanha", "PARASITA.Keybindings.AbrirCampanha", "KeyG", () => abrirFerramentasCampanha());
  }

  Hooks.once("ready", () => {
    atualizarDock();
    registrarHandlerSocket("sincronizarBaseResidentes", async ({ baseId }) => {
      const base = game.actors?.get(baseId);
      if (base) await sincronizarEfeitosBaseParaResidentes(base);
    });
    registrarSocketItemPilesT20();
    registrarSocketLandingPage();
    registrarSocketWizardMonitor();
    inicializarSocketParasita();
  });
  Hooks.on("canvasReady", _agendarAtualizacaoDock);
  Hooks.on("createToken", _agendarAtualizacaoDock);
  Hooks.on("updateToken", _agendarAtualizacaoDock);
  Hooks.on("deleteToken", _agendarAtualizacaoDock);
  Hooks.on("updateActor", _agendarAtualizacaoDock);
  Hooks.on("createCombatant", _agendarAtualizacaoDock);
  Hooks.on("deleteCombatant", _agendarAtualizacaoDock);
  Hooks.on("updateCombat", _agendarAtualizacaoDock);
  Hooks.on("deleteCombat", _agendarAtualizacaoDock);
  Hooks.on("userConnected", _agendarAtualizacaoDock);

  // Ao pegar o poder "Golpe Pessoal" em uma ficha de personagem, abre o Construtor de Golpe Pessoal automaticamente
  // Ao pegar "Briga" (ou adicionar classe Lutador / subir nível com Briga), sincroniza o item "Ataque Desarmado" com debounce por ator
  const _timersBriga = new Map();
  const _agendarSincronizarBriga = (actor) => {
    if (!actor) return;
    const chave = actor.id || actor._id || actor;
    clearTimeout(_timersBriga.get(chave));
    _timersBriga.set(
      chave,
      setTimeout(() => {
        _timersBriga.delete(chave);
        sincronizarAtaqueDesarmadoBriga(actor).catch(() => {});
      }, 120)
    );
  };

  Hooks.on("createItem", (item, _opts, userId) => {
    if (!estaAtivo()) return;
    if (game.user?.id && userId && userId !== game.user.id) return;
    if (item?.flags?.[MODULE_ID]?.ataqueDesarmadoBriga === true) return;
    const actor = item?.parent;
    if (!actor || actor.documentName !== "Actor" || actor.type !== "character") return;
    const nomeNorm = String(item.name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    if (item.type === "poder" && nomeNorm === "golpe pessoal") {
      abrirGolpePessoal(actor);
    }
    if (
      (item.type === "poder" &&
        (nomeNorm === "briga" ||
          nomeNorm === "alma livre" ||
          nomeNorm.startsWith("alma livre ") ||
          nomeNorm === "diferentao" ||
          nomeNorm.startsWith("diferentao "))) ||
      (item.type === "classe" && (nomeNorm === "lutador" || calcularNivelEfetivoBriga(actor) > 0))
    ) {
      _agendarSincronizarBriga(actor);
    }
  });

  Hooks.on("updateItem", (item, changes, _opts, userId) => {
    if (!estaAtivo()) return;
    if (game.user?.id && userId && userId !== game.user.id) return;
    if (item?.flags?.[MODULE_ID]?.ataqueDesarmadoBriga === true) return;
    if (item?.type !== "classe" || changes?.system?.niveis === undefined) return;
    const actor = item?.parent;
    if (!actor || actor.documentName !== "Actor" || actor.type !== "character") return;
    if (calcularNivelEfetivoBriga(actor) > 0) {
      _agendarSincronizarBriga(actor);
    }
  });

  registrarHooksSincronizacaoTokens();
  registrarHooksAgrupamentoCondicoes();
  registrarWrapperItemScript();
  registrarHooksMontaria();
  registrarHooksIntegracoes({ abrirRoladorTesouros });
  registrarIntegracaoQuickInsert();
  registrarHooksDistincoes();
  registrarHooksEscolhasItens();
  registrarGatilhosTransformacao({ abrirTransformacao: () => abrirUtilitarios("transformacao") });
  registrarHooksNativosFoundry(estaAtivo);
  registrarHookDropPastaNoMapa(estaAtivo);
  registrarHooksAprimoramentosMagias(estaAtivo);
  registrarHooksVisaoT20(estaAtivo);
  registrarHooksAurasEDanoContinuo(estaAtivo);
  registrarHooksSkinsT20(estaAtivo);
  registrarIntegracaoDiceSoNice(estaAtivo);
  registrarSyncMolduraCarrossel();
  registrarFichaParasitaT20();
  carregarErratasT20().catch(() => {});

  // Invalida cache de índices quando itens soltos do Mundo são criados/editados/removidos
  const _aoMudarItemMundo = (item) => {
    if (item && !item.parent) invalidarCacheIndices();
  };
  Hooks.on("createItem", _aoMudarItemMundo);
  Hooks.on("updateItem", _aoMudarItemMundo);
  Hooks.on("deleteItem", _aoMudarItemMundo);

  const mod = game.modules.get(MODULE_ID);
  if (mod) {
    mod.api = {
      ...(mod.api || {}),
      abrirParasita,
      abrirInspetorParasita,
      abrirAssistenteCena,
      posicionarTokensDaPastaNoMapa,
      posicionarEfeitoDeMapaNoClique,
      abrirMenuMutagenista,
      abrirMenuRitualLich,
      sincronizarAprimoramentosMagiasDoAtor,
      abrirRoladorTesouros,
      abrirCalendarioArton,
      abrirUtilitarios,
      abrirNovaFicha,
      abrirEncontros,
      abrirGolpePessoal,
      abrirFerramentasCampanha,
      importarECorrigirEfeitosPacks,
      autoConfigurarPastaQA,
      reaplicarPastaQANosCompendios,
      auditarErratasPacks,
      importarErratasExtrasParaFilaQA,
      aplicarErratasNoDocumento,
      contarDistincoes: contarPoderesDistincaoNoAtor,
      sincronizarDistincoes: sincronizarEfeitosDistincaoDoAtor,
      indexarJournalsNoQuickInsert,
      atualizarDock,
      rolarTesouroCombate,
      executarDescansoGrupo,
      executarMacroConfuso,
      executarMacroSangrando,
      executarIniciativaUnicaInimigos,
      adicionarMultiplaIniciativa,
      alternarMontaria: alternarMontariaSelecionados,
      montarToken,
      desmontarToken,
      aplicarTransformacaoToken,
      reverterTransformacaoToken,
      dividirMoedasGrupo: dividirMoedasEntreGrupo,
      solicitarTesteTokenBar,
      obterIntegracoesAtivas,
      sincronizarTokenDoAtor,
      lerRegrasOpcionais,
      // Fase 1: Visão & Sentidos T20 v14
      extrairSentidosT20,
      calcularConfigVisaoTokenT20,
      sincronizarVisaoTokenT20,
      // Fase 2: Pilhas de Loot, Mercador/Loja & Trocas T20
      abrirItemPileT20,
      marcarComoPilhaOuMercador,
      calcularTrocoRealistaT20,
      executarSaquePilhaT20,
      executarCompraLojaT20,
      executarVendaLojaT20,
      executarTrocaEntreAtoresT20,
      // Fase 3: Auras, DoT, Metagame & Automações de Combate
      CATALOGO_AURAS_T20,
      CATALOGO_DANO_CONTINUO_T20,
      CATALOGO_VENENOS_T20,
      calcularTokensNaAura,
      formatarEstadoSaudeMetagame,
      registrarAuraNoToken,
      registrarDanoContinuo,
      processarDanoContinuoTurno,
      montarAtaqueComEscudoT20,
      consumirMunicaoT20,
      aplicarVenenoNaArmaT20,
      alternarIdentificacaoItemT20,
      converterMagiaEmEngenhocaT20,
      calcularDanoEsperadoT20,
      aplicarDanoComResistenciaT20,
      sincronizarAtaqueDesarmadoBriga,
      // Skins de Fichas & Chat T20
      CATALOGO_SKINS_T20,
      abrirSeletorSkinT20,
      definirSkinDoAtor,
      obterSkinDoAtor,
      aplicarSkinEmElemento,
      // Dice So Nice (Dados 3D sincronizados com a Skin)
      abrirConfiguradorDados3D,
      aplicarDados3DPorSkin,
      // Landing Page + Carrossel de Cartas + Base Interativa
      PERFIS_LANDING_PAGE_T20,
      abrirLandingPageT20,
      montarCartasJogadores,
      gerarSpecTilesMATT,
      montarSpecCenaLandingPage,
      posicionarMobiliaNaCenaBase,
      // Fichas de Nimb Tools (Itens 2-4: Importador JSON, Log Auditoria, Ficha Simplificada/PDF)
      importarFichaNimbParaDadosAtor,
      gerarLogAuditoriaFichaT20,
      gerarStatblockSimplificadoHTML,
      abrirFichaSimplificadaT20,
      abrirImportadorFichasDeNimb,
      abrirObservadorAssistente,
      abrirConfiguradorFichaParasita,
    };
  }

  globalThis.ParasitaAleatorio = {
    abrir: abrirParasita,
    inspetor: abrirInspetorParasita,
    cena: abrirAssistenteCena,
    tesouro: abrirRoladorTesouros,
    tesouroCombate: rolarTesouroCombate,
    rolarTesouroCombate,
    calendario: abrirCalendarioArton,
    novaFicha: abrirNovaFicha,
    encontros: abrirEncontros,
    golpePessoal: abrirGolpePessoal,
    campanha: abrirFerramentasCampanha,
    corrigirEfeitosPacks: importarECorrigirEfeitosPacks,
    autoConfigurarQA: autoConfigurarPastaQA,
    devolverQAAosCompendios: reaplicarPastaQANosCompendios,
    contarDistincoes: contarPoderesDistincaoNoAtor,
    sincronizarDistincoes: sincronizarEfeitosDistincaoDoAtor,
    indexarJournalsQuickInsert: indexarJournalsNoQuickInsert,
    dock: atualizarDock,
    utilitarios: abrirUtilitarios,
    condicoes: () => abrirUtilitarios("condicoes"),
    descanso: () => abrirUtilitarios("descanso"),
    confuso: executarMacroConfuso,
    sangrando: executarMacroSangrando,
    iniciativa: () => abrirUtilitarios("iniciativa"),
    iniciativaUnica: executarIniciativaUnicaInimigos,
    multiplaIniciativa: adicionarMultiplaIniciativa,
    montar: alternarMontariaSelecionados,
    transformacao: () => abrirUtilitarios("transformacao"),
    aplicarTransformacaoToken,
    reverterTransformacaoToken,
    dividirMoedas: dividirMoedasEntreGrupo,
    pedirTeste: solicitarTesteTokenBar,
    integracoes: obterIntegracoesAtivas,
    sincronizarToken: sincronizarTokenDoAtor,
    sincronizarVisao: sincronizarVisaoTokenT20,
    lojaOuPilha: abrirItemPileT20,
    marcarPilha: marcarComoPilhaOuMercador,
    registrarAura: registrarAuraNoToken,
    registrarDanoContinuo,
    estadoSaude: formatarEstadoSaudeMetagame,
    atacarComEscudo: montarAtaqueComEscudoT20,
    consumirMunicao: consumirMunicaoT20,
    aplicarVeneno: aplicarVenenoNaArmaT20,
    alternarIdentificacao: alternarIdentificacaoItemT20,
    converterEngenhoca: converterMagiaEmEngenhocaT20,
    calcularDano: calcularDanoEsperadoT20,
    aplicarDanoRD: aplicarDanoComResistenciaT20,
    sincronizarAtaqueDesarmadoBriga,
    skin: abrirSeletorSkinT20,
    definirSkinAtor: definirSkinDoAtor,
    dados3d: abrirConfiguradorDados3D,
    sincronizarDadosSkin: aplicarDados3DPorSkin,
    landingPage: abrirLandingPageT20,
    importarNimb: abrirImportadorFichasDeNimb,
    fichaSimplificada: abrirFichaSimplificadaT20,
    auditoriaFicha: gerarLogAuditoriaFichaT20,
    observarAssistente: abrirObservadorAssistente,
    configFicha: abrirConfiguradorFichaParasita,
  };
});

function _adicionarControleV2(controls, action, label, onClick, icon = "fa-solid fa-wand-magic-sparkles") {
  if (controls.some((c) => c.action === action || c.label === label)) return;
  controls.push({
    action,
    icon,
    label,
    onClick,
  });
}

function _adicionarBotaoV1(buttons, cssClass, label, onclick, icon = "fas fa-wand-magic-sparkles") {
  if (buttons.some((b) => b.class === cssClass || b.label === label)) return;
  buttons.unshift({
    label,
    class: cssClass,
    icon,
    onclick,
  });
}

// Foundry VTT v13 / v14 (ApplicationV2) — Fichas de Ator (Personagem -> Wizard; Ameaça/NPC -> Inspetor GM + Tesouro; Simple -> Loja/Baú)
Hooks.on("getHeaderControlsActorSheetV2", (sheet, controls) => {
  if (!estaAtivo()) return;
  const actor = sheet?.document;
  if (!actor) return;
  const podeEditar = Boolean(actor.isOwner || game.user.isGM);
  if (actor.type === "character" && podeEditar) {
    _adicionarControleV2(controls, "parasita-wizard", "ParasitaAleatório", () => abrirParasita(actor));
  } else if (actor.type === "bases" && podeEditar) {
    _adicionarControleV2(controls, "parasita-base-dominio", "Parasita (Base & Domínio)", () => abrirAssistenteBaseDominio(actor), "fa-solid fa-chess-rook");
  } else if (actor.type === "simple" && podeEditar) {
    _adicionarControleV2(controls, "parasita-item-pile", "Loja / Baú", () => abrirItemPileT20(actor, game.user?.character || null), "fa-solid fa-store");
  }
  if (game.user.isGM && !["character", "bases"].includes(actor.type)) {
    _adicionarControleV2(controls, "parasita-validar-ator", "Parasita (Validar)", () => abrirInspetorParasita(actor), "fa-solid fa-shield-halved");
    if (["npc", "simple"].includes(actor.type)) {
      _adicionarControleV2(controls, "parasita-tesouro-ator", "Parasita (Tesouro)", () => abrirRoladorTesouros(actor), "fa-solid fa-coins");
    }
  }
  if (["character", "npc", "bases"].includes(actor.type) && podeEditar) {
    _adicionarControleV2(controls, "parasita-skin-ator", "Skin da Ficha", () => abrirSeletorSkinT20(actor), "fa-solid fa-palette");
  }
  if (actor.type === "character" && podeEditar) {
    _adicionarControleV2(controls, "parasita-dados-3d", "Dados 3D", () => abrirConfiguradorDados3D(actor), "fa-solid fa-dice-d20");
  }
});

// Fallback V1 para Fichas de Ator (Personagem, Bases, Simple e Ameaças/NPCs) — cada botão precisa de `class` única no V1!
Hooks.on("getActorSheetHeaderButtons", (sheet, buttons) => {
  if (!estaAtivo()) return;
  const actor = sheet?.actor || sheet?.document;
  if (!actor) return;
  const podeEditar = Boolean(actor.isOwner || game.user.isGM);
  if (actor.type === "character" && podeEditar) {
    _adicionarBotaoV1(buttons, "parasita-btn-wizard", "ParasitaAleatório", () => abrirParasita(actor));
  } else if (actor.type === "bases" && podeEditar) {
    _adicionarBotaoV1(buttons, "parasita-btn-base-dominio", "Base & Domínio", () => abrirAssistenteBaseDominio(actor), "fas fa-chess-rook");
  } else if (actor.type === "simple" && podeEditar) {
    _adicionarBotaoV1(buttons, "parasita-btn-item-pile", "Loja / Baú", () => abrirItemPileT20(actor, game.user?.character || null), "fas fa-store");
  }
  if (["character", "npc", "bases"].includes(actor.type) && podeEditar) {
    _adicionarBotaoV1(buttons, "parasita-btn-skin-ator", "Skin", () => abrirSeletorSkinT20(actor), "fas fa-palette");
  }
  if (actor.type === "character" && podeEditar) {
    _adicionarBotaoV1(buttons, "parasita-btn-dados-3d", "Dados 3D", () => abrirConfiguradorDados3D(actor), "fas fa-dice-d20");
  }
  if (game.user.isGM && !["character", "bases"].includes(actor.type)) {
    _adicionarBotaoV1(buttons, "parasita-btn-validar-ator", "Parasita (Validar)", () => abrirInspetorParasita(actor), "fas fa-shield-halved");
    if (["npc", "simple"].includes(actor.type)) {
      _adicionarBotaoV1(buttons, "parasita-btn-tesouro-ator", "Tesouro", () => abrirRoladorTesouros(actor), "fas fa-coins");
    }
  }
});

// Itens / Poderes / Magias / Armas / Equipamentos / Consumíveis (V2 e V1)
// GM: acesso completo | Player dono de arma/equipamento: acesso à aba Superiores & Encantos | Magia: Engenhoca
Hooks.on("getHeaderControlsItemSheetV2", (sheet, controls) => {
  if (!estaAtivo()) return;
  const doc = sheet?.document;
  if (!doc) return;
  const indErr = obterIndiceErratasSincrono();
  if (indErr && verificarErrataNoDocumento(doc, indErr).temPendente) {
    _adicionarControleV2(controls, "parasita-errata-item", "! Errata T20", () => abrirDialogoErrataItem(doc), "fa-solid fa-exclamation");
  }
  if (doc.type === "magia" && (doc.isOwner || game.user.isGM)) {
    _adicionarControleV2(controls, "parasita-engenhoca", "Engenhoca", () => abrirPreviewEngenhocaT20(doc), "fa-solid fa-gears");
  }
  if (game.user.isGM) {
    _adicionarControleV2(controls, "parasita-validar-item", "Parasita (Efeitos/Validar)", () => abrirInspetorParasita(doc), "fa-solid fa-bolt");
  } else if (["arma", "equipamento"].includes(doc.type) && doc.isOwner) {
    _adicionarControleV2(
      controls,
      "parasita-superiores-item",
      "Superiores & Encantos",
      () => abrirInspetorParasita(doc, { abaInicial: "superiores" }),
      "fa-solid fa-hammer"
    );
  }
});

Hooks.on("getItemSheetHeaderButtons", (sheet, buttons) => {
  if (!estaAtivo()) return;
  const doc = sheet?.item || sheet?.document;
  if (!doc) return;
  const indErr = obterIndiceErratasSincrono();
  if (indErr && verificarErrataNoDocumento(doc, indErr).temPendente) {
    _adicionarBotaoV1(buttons, "parasita-btn-errata-item", "! Errata", () => abrirDialogoErrataItem(doc), "fas fa-exclamation");
  }
  if (doc.type === "magia" && (doc.isOwner || game.user.isGM)) {
    _adicionarBotaoV1(buttons, "parasita-btn-engenhoca", "Engenhoca", () => abrirPreviewEngenhocaT20(doc), "fas fa-gears");
  }
  if (game.user.isGM) {
    _adicionarBotaoV1(buttons, "parasita-btn-validar-item", "Parasita", () => abrirInspetorParasita(doc), "fas fa-bolt");
  } else if (["arma", "equipamento"].includes(doc.type) && doc.isOwner) {
    _adicionarBotaoV1(
      buttons,
      "parasita-btn-superiores-item",
      "Superiores",
      () => abrirInspetorParasita(doc, { abaInicial: "superiores" }),
      "fas fa-hammer"
    );
  }
});

// ActiveEffectConfig, Cenas (SceneConfig), Tabelas (RollTableConfig) & Diários (Foundry v14 ApplicationV2 + V1 fallback)
Hooks.on("getHeaderControlsActiveEffectConfig", (sheet, controls) => {
  if (!estaAtivo() || !game.user.isGM) return;
  const doc = sheet?.document;
  if (!doc) return;
  _adicionarControleV2(controls, "parasita-efeito", "Parasita (Efeitos)", () => abrirInspetorParasita(doc), "fa-solid fa-bolt");
});

Hooks.on("getHeaderControlsSceneConfig", (sheet, controls) => {
  if (!estaAtivo() || !game.user.isGM) return;
  const doc = sheet?.document;
  if (!doc) return;
  _adicionarControleV2(controls, "parasita-cena", "Parasita (Mapa/Grid T20)", () => abrirAssistenteCena(doc), "fa-solid fa-map");
});

Hooks.on("getHeaderControlsRollTableConfig", (sheet, controls) => {
  if (!estaAtivo() || !game.user.isGM) return;
  const doc = sheet?.document;
  if (!doc) return;
  _adicionarControleV2(controls, "parasita-rolltable", "Parasita (Tesouros/Tabelas)", () => abrirRoladorTesouros(), "fa-solid fa-dice-d20");
});

Hooks.on("getHeaderControlsJournalEntrySheet", (sheet, controls) => {
  if (!estaAtivo() || !game.user.isGM) return;
  const doc = sheet?.document;
  if (!doc) return;
  _adicionarControleV2(controls, "parasita-journal", "Parasita (Links/Validar)", () => abrirInspetorParasita(doc), "fa-solid fa-link");
});

Hooks.on("getJournalSheetHeaderButtons", (sheet, buttons) => {
  if (!estaAtivo() || !game.user.isGM) return;
  const doc = sheet?.document || sheet?.object;
  if (!doc) return;
  _adicionarBotaoV1(buttons, "parasita-btn-journal", "Parasita", () => abrirInspetorParasita(doc), "fas fa-link");
});

// Rede de segurança genérica ApplicationV2 (cobre subclasses customizadas do sistema tormenta20)
Hooks.on("getHeaderControlsApplicationV2", (app, controls) => {
  if (!estaAtivo()) return;
  const doc = app?.document;
  if (!doc) return;
  if (doc.documentName === "Actor") {
    const podeEditar = Boolean(doc.isOwner || game.user.isGM);
    if (doc.type === "character" && podeEditar) {
      _adicionarControleV2(controls, "parasita-wizard", "ParasitaAleatório", () => abrirParasita(doc));
    } else if (doc.type === "bases" && podeEditar) {
      _adicionarControleV2(controls, "parasita-base-dominio", "Parasita (Base & Domínio)", () => abrirAssistenteBaseDominio(doc), "fa-solid fa-chess-rook");
    } else if (doc.type === "simple" && podeEditar) {
      _adicionarControleV2(controls, "parasita-item-pile", "Loja / Baú", () => abrirItemPileT20(doc, game.user?.character || null), "fa-solid fa-store");
    }
    if (game.user.isGM && !["character", "bases"].includes(doc.type)) {
      _adicionarControleV2(controls, "parasita-validar-ator", "Parasita (Validar)", () => abrirInspetorParasita(doc), "fa-solid fa-shield-halved");
      if (["npc", "simple"].includes(doc.type)) {
        _adicionarControleV2(controls, "parasita-tesouro-ator", "Parasita (Tesouro)", () => abrirRoladorTesouros(doc), "fa-solid fa-coins");
      }
    }
    if (["character", "npc", "bases"].includes(doc.type) && podeEditar) {
      _adicionarControleV2(controls, "parasita-skin-ator", "Skin da Ficha", () => abrirSeletorSkinT20(doc), "fa-solid fa-palette");
    }
    if (doc.type === "character" && podeEditar) {
      _adicionarControleV2(controls, "parasita-dados-3d", "Dados 3D", () => abrirConfiguradorDados3D(doc), "fa-solid fa-dice-d20");
    }
    return;
  }
  if (doc.documentName === "Item") {
    const indErr = obterIndiceErratasSincrono();
    if (indErr && verificarErrataNoDocumento(doc, indErr).temPendente) {
      _adicionarControleV2(controls, "parasita-errata-item", "! Errata T20", () => abrirDialogoErrataItem(doc), "fa-solid fa-exclamation");
    }
    if (doc.type === "magia" && (doc.isOwner || game.user.isGM)) {
      _adicionarControleV2(controls, "parasita-engenhoca", "Engenhoca", () => abrirPreviewEngenhocaT20(doc), "fa-solid fa-gears");
    }
  }
  if (game.user.isGM) {
    if (doc.documentName === "Scene") {
      _adicionarControleV2(controls, "parasita-cena", "Parasita (Mapa/Grid T20)", () => abrirAssistenteCena(doc), "fa-solid fa-map");
    } else if (doc.documentName === "ActiveEffect") {
      _adicionarControleV2(controls, "parasita-efeito", "Parasita (Efeitos)", () => abrirInspetorParasita(doc), "fa-solid fa-bolt");
    } else if (doc.documentName === "Item") {
      _adicionarControleV2(controls, "parasita-validar-item", "Parasita (Efeitos/Validar)", () => abrirInspetorParasita(doc), "fa-solid fa-bolt");
    } else if (doc.documentName === "JournalEntry") {
      _adicionarControleV2(controls, "parasita-journal", "Parasita (Links/Validar)", () => abrirInspetorParasita(doc), "fa-solid fa-link");
    } else if (doc.documentName === "RollTable") {
      _adicionarControleV2(controls, "parasita-rolltable", "Parasita (Tesouros/Tabelas)", () => abrirRoladorTesouros(), "fa-solid fa-dice-d20");
    }
  } else if (doc.documentName === "Item" && ["arma", "equipamento"].includes(doc.type) && doc.isOwner) {
    _adicionarControleV2(
      controls,
      "parasita-superiores-item",
      "Superiores & Encantos",
      () => abrirInspetorParasita(doc, { abaInicial: "superiores" }),
      "fa-solid fa-hammer"
    );
  }
});
