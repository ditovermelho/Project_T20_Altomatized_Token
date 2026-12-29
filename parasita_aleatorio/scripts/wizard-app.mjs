/**
 * ParasitaAleatório — Interface ApplicationV2 (Foundry VTT v14)
 *
 * - Aba "Criação (Nível 1)" com alternância entre Passo a Passo Guiado e Modo Livre.
 * - Pesquisa instantânea em todas as listas (selects e grids de poderes).
 * - Perícias obrigatórias "X ou Y" + Ofício obrigatório (ex.: Inventor) sem duplicar nas opcionais.
 * - Divindades separadas em Panteão (20 Maiores), Deuses Menores e Deuses Antigos/Mortos.
 * - Aba "Subir de Nível" com múltiplos níveis, Distinção opcional (Marca 🔖 / Principal 📜)
 *   e filtro estrito de poderes elegíveis.
 */

import {
  FLAG_ALMA_LIVRE,
  FLAG_ESCOLAS_MAGIA,
  FLAG_HISTORICO,
  aplicarCriacaoNivel1,
  aplicarSubidaDeNivel,
  limparAlteracoesParasita,
  zerarFichaCompleta,
} from "./actor-applier.mjs";
import {
  MAPA_SIGLA_PARA_NOME,
  MODULE_ID,
  buscarClasseEspecial,
  buscarClasseNoCatalogo,
  buscarRacaEspecial,
  calcularMagiasGanhasNoIntervalo,
  carregarCatalogos,
  carregarIndicesCompendios,
  detectarEscolhasRaciaisDinamicas,
  filtrarMagiasParaClasse,
  filtrarPoderesElegiveisSubida,
  filtrarPoderesPorTipoEscolha,
  normalizarEscolaMagia,
  normalizarNome,
  parsearPericiasInatasClasse,
  resolverEscolhasClasseNoIntervalo,
  resolverMagiasConcedidasRaca,
  resolverOpcoesGrupoRaca,
  resolverPoderesAutomaticosRaca,
} from "./catalog-loader.mjs";
import {
  carregarCatalogoNomes,
  detectarRacaParaNomes,
  listarOpcoesRacasNomes,
  rolarNomePersonagem,
  rolarPerfilCompleto,
  rolarTabelaExtra,
} from "./name-generator.mjs";
import {
  avaliarPrerequisitoPoder,
  construirContextoCriacao,
  construirContextoSubida,
} from "./prereq-engine.mjs";
import {
  abrirDialogoParasita,
  aplicarIconeParasitaNaJanela,
  vincularAutocompleteSelects,
} from "./ui-helpers.mjs";
import {
  ATRIBUTOS_CHAVES,
  FAIXAS_ETARIAS,
  METODOS_ATRIBUTOS,
  calcularCustoPontosAtributos,
  converterRolagemParaAtributo,
  lerRegrasOpcionais,
} from "./regras-opcionais.mjs";

const _api = globalThis.foundry?.applications?.api || {};
const ApplicationV2 = _api.ApplicationV2 || class {};
const HandlebarsApplicationMixin = _api.HandlebarsApplicationMixin || ((Base) => Base);

const ATRIBUTOS_2D6_DUENDE = ["Força", "Destreza", "Constituição", "Inteligência", "Sabedoria", "Carisma"];

const PASSOS_CRIACAO = [
  { id: 1, label: "1. Atributos" },
  { id: 2, label: "2. Raça" },
  { id: 3, label: "3. Origem" },
  { id: 4, label: "4. Classe & Perícias" },
  { id: 5, label: "5. Divindade" },
  { id: 6, label: "6. Equipamento & Resumo" },
];

function _filtrarArmasPorProficiencia(equipamentosIdx, profsPermitidas) {
  const permitidas = new Set(profsPermitidas);
  return equipamentosIdx.filter((e) => {
    if (e.type !== "arma") return false;
    const p = e.proficiencia || "";
    if (permitidas.has("simples") && (p === "sim" || p === "simples")) return true;
    if (permitidas.has("marcial") && (p === "mar" || p === "marcial" || p === "marciais")) return true;
    if (permitidas.has("exotica") && (p === "exo" || p === "exotica" || p === "exoticas")) return true;
    return false;
  });
}

function _detectarArmasOrigem(itensTexto) {
  const low = normalizarNome(itensTexto);
  const profs = [];
  if (low.includes("arma simples") || low.includes("simples ou marcial")) profs.push("simples");
  if (low.includes("arma marcial") || low.includes("simples ou marcial")) profs.push("marcial");
  if (low.includes("arma exotica") || low.includes("marcial ou exotica")) profs.push("exotica");
  return profs;
}

export const FLAG_ATRIBUTOS_ROLADOS = "atributosRolados";

/**
 * Calcula a soma dos 6 valores rolados e retorna o selo de validação oficial T20 (soma mínima 6).
 */
export function formatarResumoValidacaoAtributos(valores, metodo) {
  const nums = Array.isArray(valores) ? valores.map((v) => Number(v) || 0) : [];
  const soma = nums.reduce((acc, v) => acc + v, 0);
  const exigeMin6 = Boolean(metodo?.regraSomaMinima6);
  const valida = !exigeMin6 || soma >= 6;
  const selo = exigeMin6
    ? valida
      ? `✅ Válida (soma ${soma} ≥ 6)`
      : `⚠️ Inválida (soma ${soma} &lt; 6 — pode rolar novamente ou rerrolar o menor valor)`
    : `Soma: ${soma}`;
  return { soma, exigeMin6, valida, selo };
}

export class ParasitaWizardApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "parasita-aleatorio-wizard",
    classes: ["parasita-aleatorio", "parasita-wizard"],
    tag: "form",
    window: {
      title: "ParasitaAleatório — Assistente T20+",
      icon: "fa-solid fa-wand-magic-sparkles",
      resizable: true,
    },
    position: {
      width: 780,
      height: 720,
    },
    actions: {
      trocarAba: ParasitaWizardApp._onTrocarAba,
      alternarModoGuiado: ParasitaWizardApp._onAlternarModoGuiado,
      irPasso: ParasitaWizardApp._onIrPasso,
      passoAnterior: ParasitaWizardApp._onPassoAnterior,
      passoProximo: ParasitaWizardApp._onPassoProximo,
      rolarAtributos: ParasitaWizardApp._onRolarAtributos,
      rerolarMenorAtributo: ParasitaWizardApp._onRerolarMenorAtributo,
      ajustarAtributo: ParasitaWizardApp._onAjustarAtributo,
      zerarAtributos: ParasitaWizardApp._onZerarAtributos,
      rolarDonsDuende: ParasitaWizardApp._onRolarDonsDuende,
      limparFicha: ParasitaWizardApp._onLimparFicha,
      rolarNomeWizard: ParasitaWizardApp._onRolarNomeWizard,
      aplicarNomeWizard: ParasitaWizardApp._onAplicarNomeWizard,
      rolarTabelaExtraWizard: ParasitaWizardApp._onRolarTabelaExtraWizard,
      rolarPerfilCompletoWizard: ParasitaWizardApp._onRolarPerfilCompletoWizard,
      inserirTracosBiografiaWizard: ParasitaWizardApp._onInserirTracosBiografiaWizard,
      aplicarCriacao: ParasitaWizardApp._onAplicarCriacao,
      aplicarSubida: ParasitaWizardApp._onAplicarSubida,
    },
  };

  static PARTS = {
    body: {
      template: "modules/t20-extras/parasita_aleatorio/templates/wizard.hbs",
      scrollable: [".parasita-scroll"],
    },
  };

  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
    const classesAtuais = actor.items.filter((i) => i.type === "classe");
    const regrasAtivas = lerRegrasOpcionais();

    const roladosSalvos = typeof actor?.getFlag === "function" ? actor.getFlag(MODULE_ID, FLAG_ATRIBUTOS_ROLADOS) : null;
    const temRoladosSalvos = Array.isArray(roladosSalvos?.valores) && roladosSalvos.valores.length === 6;

    this.estado = {
      abaAtiva: classesAtuais.length > 0 ? "subir" : "criacao",
      modoGuiado: true,
      passoAtual: 1,
      // Passo 1: Definindo seus Atributos
      aplicarAtributos: temRoladosSalvos,
      metodoAtributos: (temRoladosSalvos && roladosSalvos.metodoId) || regrasAtivas.geracaoAtributos || "pontos_10",
      atributos: temRoladosSalvos && roladosSalvos.atributos
        ? { for: 0, des: 0, con: 0, int: 0, sab: 0, car: 0, ...roladosSalvos.atributos }
        : { for: 0, des: 0, con: 0, int: 0, sab: 0, car: 0 },
      valoresRolados: temRoladosSalvos ? [...roladosSalvos.valores] : [],
      alocacaoRolados: temRoladosSalvos && Array.isArray(roladosSalvos.alocacao) && roladosSalvos.alocacao.length === 6
        ? [...roladosSalvos.alocacao]
        : ["", "", "", "", "", ""],
      ultimosRoladosTexto: (temRoladosSalvos && roladosSalvos.texto) || "",
      // Regras opcionais de personagem
      faixaEtariaId: "jovem",
      complicacaoUuid: "",
      poderExtraComplicacaoUuid: "",
      objetivoHeroicoUuid: "",
      papelGrupoUuid: "",
      // Criação Nível 1
      racaUuid: "",
      racaEspecialEscolhas: {},
      racaPericiasLivres: [],
      racaTrocarPericiaPorPoder: false,
      racaPoderLivreUuid: "",
      mashinAtributos: [],
      mashinPericias: [],
      mashinTrocarPorMaravilha: false,
      mashinMaravilhaUuid: "",
      magiasRaciaisUuids: [],
      donsDuendeRolagem: "",
      poderPropositoCriacaoUuid: "",
      origemNome: actor.system?.detalhes?.origem || "",
      periciasOrigem: [],
      poderesOrigem: [],
      poderEscolhaOrigemUuid: "",
      armaOrigemUuid: "",
      duploFeericoClasseNome: "",
      duploFeericoHabilidadeNome: "",
      adicionarItensOrigem: true,
      classeUuid: "",
      escolhasClasseCriacao: {},
      escolasMagia: (typeof actor.getFlag === "function" ? actor.getFlag(MODULE_ID, FLAG_ESCOLAS_MAGIA) : null) || [],
      magiasClasseCriacaoUuids: [],
      marcarPericiasObrigatorias: true,
      escolhasOu: {},
      periciasOpcionais: [],
      periciasInteligencia: [],
      categoriaDivindade: "maior",
      divindade: actor.system?.detalhes?.divindade || "",
      poderesDivindade: [],
      // Equipamento Inicial (Passo 6)
      incluirEquipamentoInicial: true,
      // Nome & Tabelas de Personagem (Tab. 1-24 a 1-29 + Escudo do Mestre)
      nomePersonagem: actor.name || "",
      tabelaNomeRaca: detectarRacaParaNomes(
        actor.items?.find?.((i) => i.type === "raca")?.name || ""
      ),
      fonteNome: "mesclado",
      generoNome: "qualquer",
      ultimoNomeRoladoInfo: "",
      tracosRolados: {
        aparencia: "",
        trejeito: "",
        objetivo: "",
        montaria: "",
        guilda: "",
      },
      armaSimplesInicialUuid: "",
      armaMarcialInicialUuid: "",
      armaduraInicialNome: "Armadura de couro",
      incluirEscudoInicial: true,
      rolarDinheiroInicial: true,
      // Subida de Nível
      modoSubida: "evoluir",
      classeItemId: classesAtuais[0]?.id || "",
      novaClasseUuid: "",
      niveisASubir: 1,
      distincaoUuid: "",
      almaLivreClasse: (typeof actor.getFlag === "function" ? actor.getFlag(MODULE_ID, FLAG_ALMA_LIVRE) : "") || "",
      escolhasClasseSubida: {},
      magiasSubidaUuids: [],
      poderesEscolhidosUuids: [],
      mostrarPoderesBloqueados: false,
    };
  }

  /** @override */
  async _prepareContext(_options) {
    const [catalogos, indices, catalogoNomes] = await Promise.all([
      carregarCatalogos(),
      carregarIndicesCompendios(),
      carregarCatalogoNomes().catch(() => null),
    ]);
    this._catalogoNomes = catalogoNomes;
    const regras = lerRegrasOpcionais();

    // Métodos de Atributos disponíveis (sempre inclui Pontos 10, Rolagem Padrão 4d6kh3 e Épica Simplificada 1d6-2,
    // mais a regra opcional configurada na campanha ou todos se liberado pelo Mestre)
    const metodosDisponiveis = METODOS_ATRIBUTOS.filter(
      (m) =>
        !m.opcional ||
        regras.liberarTodosMetodosAtributos ||
        m.id === regras.geracaoAtributos ||
        Boolean(regras.metodosAtributosAtivos?.[m.id])
    );
    if (!metodosDisponiveis.some((m) => m.id === this.estado.metodoAtributos)) {
      this.estado.metodoAtributos = metodosDisponiveis[0]?.id || "pontos_10";
    }
    const metodoAtrAtual =
      metodosDisponiveis.find((m) => m.id === this.estado.metodoAtributos) || METODOS_ATRIBUTOS[0];
    const ehCompraPontos = metodoAtrAtual.tipo === "pontos";
    const pontosGastos = ehCompraPontos ? calcularCustoPontosAtributos(this.estado.atributos) : 0;
    const pontosRestantes = ehCompraPontos ? Number(metodoAtrAtual.orcamento || 10) - pontosGastos : 0;

    // Slots de alocação livre para valores rolados / Khalmyr (sem permitir atributos duplicados)
    const temValoresRolados = !ehCompraPontos && Array.isArray(this.estado.valoresRolados) && this.estado.valoresRolados.length === 6;
    const somaRolados = temValoresRolados
      ? this.estado.valoresRolados.reduce((acc, v) => acc + Number(v || 0), 0)
      : 0;
    const precisaRerolarMenor = Boolean(temValoresRolados && metodoAtrAtual.regraSomaMinima6 && somaRolados < 6);
    const alocacaoUsados = new Set((this.estado.alocacaoRolados || []).filter(Boolean));
    const slotsRolados = temValoresRolados
      ? this.estado.valoresRolados.map((valor, idx) => {
          const atual = this.estado.alocacaoRolados[idx] || "";
          return {
            idx,
            valor,
            valorFmt: valor >= 0 ? `+${valor}` : `${valor}`,
            atual,
            opcoes: ATRIBUTOS_CHAVES.map((a) => ({
              key: a.key,
              label: `${a.sigla} (${a.label})`,
              selected: atual === a.key,
              disabled: atual !== a.key && alocacaoUsados.has(a.key),
            })),
          };
        })
      : [];

    const faixaEtariaSel = FAIXAS_ETARIAS.find((f) => f.id === this.estado.faixaEtariaId) || FAIXAS_ETARIAS[2];
    const atributosLista = ATRIBUTOS_CHAVES.map((a) => {
      const val = Number(this.estado.atributos[a.key] ?? 0);
      const modIdade = regras.idadesVariadas ? Number(faixaEtariaSel?.mods?.[a.key] ?? 0) : 0;
      return {
        ...a,
        valor: val,
        modIdade,
        valorComIdade: val + modIdade,
      };
    });

    const racas = (indices.racas || []).filter((e) => e.type === "race");
    const classesCompendio = (indices.classes || []).filter((e) => e.type === "classe");
    const poderesCompendio = (indices.poderes || []).filter((e) => e.type === "poder");
    const equipamentosIdx = indices.equipamentos || [];
    const magiasIdx = indices.magias || [];

    // Listas opcionais filtradas dos compêndios (Complicações, Objetivos Heroicos, Papéis no Grupo)
    const complicacoesOpcoes = regras.complicacoes
      ? poderesCompendio.filter(
          (p) =>
            p.subtipoPoder.includes("complicac") ||
            (p.folderPath || []).some((f) => f.includes("complicac"))
        )
      : [];
    const objetivosHeroicosOpcoes = regras.objetivosHeroicos
      ? poderesCompendio.filter(
          (p) =>
            p.subtipoPoder.includes("objetivo") ||
            (p.folderPath || []).some((f) => f.includes("objetivo"))
        )
      : [];
    const papeisGrupoOpcoes = regras.papeisNoGrupo
      ? poderesCompendio.filter(
          (p) =>
            p.subtipoPoder.includes("papel") ||
            p.subtipoPoder.includes("papeis") ||
            (p.folderPath || []).some((f) => f.includes("papel") || f.includes("papeis"))
        )
      : [];

    const armasSimples = _filtrarArmasPorProficiencia(equipamentosIdx, ["simples"]);
    const armasMarciais = _filtrarArmasPorProficiencia(equipamentosIdx, ["marcial"]);
    const marcasDistincao = poderesCompendio
      .filter((p) => p.ehMarcaDistincao)
      .sort((a, b) => (a.nomeDistincao || a.name).localeCompare(b.nomeDistincao || b.name, "pt-BR"));

    const poderesGerais = poderesCompendio.filter((p) => {
      if (p.ehMarcaDistincao || p.ehPrincipalDistincao) return false;
      return ["geral", "combate", "destino", "magia", "tormenta"].includes(p.tipoPoder);
    });

    // Raça selecionada -> Raça Especial + Escolhas Raciais (Versátil, Ambição Herdada, Deformidade, Memória Póstuma, etc.)
    const racaSelecionadaEntry = racas.find((r) => r.uuid === this.estado.racaUuid) || null;
    const nomeRacaAtiva = racaSelecionadaEntry?.name || this.actor.system?.detalhes?.raca || "";
    let racaEspecialRaw = buscarRacaEspecial(catalogos, nomeRacaAtiva);

    // Fallback dinâmico para raças novas/customizadas não listadas em racas_especiais.json
    let escolhasRaciaisCfg = racaEspecialRaw?.escolhas_raciais || null;
    if (!escolhasRaciaisCfg && this.estado.racaUuid) {
      try {
        const docRacaLive = await fromUuid(this.estado.racaUuid);
        const textoRaca = [
          docRacaLive?.system?.description?.value || "",
          JSON.stringify(docRacaLive?.system?.grants || {}),
        ].join(" ");
        escolhasRaciaisCfg = detectarEscolhasRaciaisDinamicas(textoRaca);
      } catch {
        // Ignora erro de leitura
      }
    }

    let racaEspecialInfo = null;
    if (racaEspecialRaw || escolhasRaciaisCfg) {
      racaEspecialRaw = racaEspecialRaw || {};
      const ehBaseSemExtras =
        Boolean(racaEspecialRaw.grupos_somente_extras) &&
        racaSelecionadaEntry?.origem === "Base";

      // Escolhas raciais genéricas (Humano Versátil, Meio-Elfo Ambição Herdada, Lefou, Osteon, Kliren, Meio-Orc)
      let escolhasRaciaisInfo = null;
      if (escolhasRaciaisCfg) {
        const basePer = Number(escolhasRaciaisCfg.pericias_qtd || 0);
        const permiteTroca = Boolean(escolhasRaciaisCfg.permite_trocar_por_poder);
        const trocou = permiteTroca && Boolean(this.estado.racaTrocarPericiaPorPoder);
        const qtdPericiasFinal = Math.max(0, basePer - (trocou ? 1 : 0));
        const mostrarPoderLivre = Number(escolhasRaciaisCfg.poderes_qtd || 0) > 0 || trocou;

        if (this.estado.racaPericiasLivres.length > qtdPericiasFinal) {
          this.estado.racaPericiasLivres = this.estado.racaPericiasLivres.slice(0, qtdPericiasFinal);
        }
        if (!mostrarPoderLivre) {
          this.estado.racaPoderLivreUuid = "";
        }

        const opcoesPoderRacial = mostrarPoderLivre
          ? filtrarPoderesPorTipoEscolha(
              poderesCompendio,
              catalogos,
              escolhasRaciaisCfg.tipo_poder || "geral"
            ).map((p) => ({
              ...p,
              selected: p.uuid === this.estado.racaPoderLivreUuid,
            }))
          : [];

        escolhasRaciaisInfo = {
          habilidade: escolhasRaciaisCfg.habilidade,
          nota: escolhasRaciaisCfg.nota,
          permiteTroca,
          tipoPoderLabel:
            escolhasRaciaisCfg.tipo_poder === "geral_ou_origem"
              ? "Poder Geral ou Poder Único de Origem"
              : escolhasRaciaisCfg.tipo_poder === "tormenta"
                ? "Poder da Tormenta"
                : "Poder Geral",
          mostrarPoderLivre,
          opcoesPoderRacial,
          qtdPericiasFinal,
          qtdPericiasSel: this.estado.racaPericiasLivres.length,
          periciasOpcoes:
            qtdPericiasFinal > 0
              ? Object.entries(MAPA_SIGLA_PARA_NOME).map(([sigla, nome]) => {
                  const checked = this.estado.racaPericiasLivres.includes(sigla);
                  return {
                    sigla,
                    nome,
                    checked,
                    disabled: !checked && this.estado.racaPericiasLivres.length >= qtdPericiasFinal,
                  };
                })
              : [],
        };
      }

      // Verifica se Chassi Mashin está selecionado para aplicar regras específicas do chassi
      const chassiSelUuid = this.estado.racaEspecialEscolhas?.golem_chassi || "";
      const chassiSelEntry = poderesCompendio.find((p) => p.uuid === chassiSelUuid) || null;
      const regraChassiAtiva =
        !ehBaseSemExtras && chassiSelEntry && racaEspecialRaw.regras_chassi
          ? racaEspecialRaw.regras_chassi[chassiSelEntry.norm] || null
          : null;

      const grupos = ehBaseSemExtras
        ? []
        : (racaEspecialRaw.grupos_escolha || []).map((g) => {
            const opcoesRaw = resolverOpcoesGrupoRaca(g, poderesCompendio);
            let selAtual = this.estado.racaEspecialEscolhas[g.id];
            const ehSelect = Number(g.qtd || 1) === 1;
            let travadoPorChassi = false;
            let avisoTravado = "";

            if (g.id === "golem_tamanho" && regraChassiAtiva?.tamanho_fixo) {
              travadoPorChassi = true;
              avisoTravado = `Travado em ${regraChassiAtiva.tamanho_fixo} pelo ${chassiSelEntry.name}.`;
              const opMedio = opcoesRaw.find(
                (o) => normalizarNome(o.name) === normalizarNome(regraChassiAtiva.tamanho_fixo)
              );
              if (opMedio) {
                selAtual = opMedio.uuid;
                this.estado.racaEspecialEscolhas[g.id] = opMedio.uuid;
              }
            }

            const limiteGrupo = Number(g.qtd || 1);
            if (!ehSelect && Array.isArray(selAtual) && selAtual.length > limiteGrupo) {
              selAtual = selAtual.slice(0, limiteGrupo);
              this.estado.racaEspecialEscolhas[g.id] = selAtual;
            }
            const qtdGrupoSel = !ehSelect && Array.isArray(selAtual) ? selAtual.length : 0;

            return {
              ...g,
              ehSelect,
              qtdGrupoSel,
              limiteGrupo,
              travadoPorChassi,
              avisoTravado,
              selecionado: ehSelect ? (typeof selAtual === "string" ? selAtual : "") : "",
              opcoes: opcoesRaw.map((op) => {
                const checked = !ehSelect && Array.isArray(selAtual) && selAtual.includes(op.uuid);
                return {
                  ...op,
                  selected: ehSelect && selAtual === op.uuid,
                  checked,
                  disabled: !ehSelect && !checked && qtdGrupoSel >= limiteGrupo,
                };
              }),
            };
          });

      // Sub-configuração específica do Chassi Mashin
      let mashinInfo = null;
      if (regraChassiAtiva) {
        const qtdPericiasMashin = this.estado.mashinTrocarPorMaravilha ? 1 : 2;
        if (this.estado.mashinPericias.length > qtdPericiasMashin) {
          this.estado.mashinPericias = this.estado.mashinPericias.slice(0, qtdPericiasMashin);
        }
        if (this.estado.mashinAtributos.length > 2) {
          this.estado.mashinAtributos = this.estado.mashinAtributos.slice(0, 2);
        }
        const maravilhas = resolverOpcoesGrupoRaca(
          { pasta_pai: "Golem", pasta: "Maravilha Mecânica" },
          poderesCompendio
        );
        mashinInfo = {
          nota: regraChassiAtiva.nota,
          qtdPericiasMashin,
          atributos: ATRIBUTOS_CHAVES.map((a) => {
            const checked = this.estado.mashinAtributos.includes(a.key);
            return {
              ...a,
              checked,
              disabled: !checked && this.estado.mashinAtributos.length >= 2,
            };
          }),
          pericias: Object.entries(MAPA_SIGLA_PARA_NOME).map(([sigla, nome]) => {
            const checked = this.estado.mashinPericias.includes(sigla);
            return {
              sigla,
              nome,
              checked,
              disabled: !checked && this.estado.mashinPericias.length >= qtdPericiasMashin,
            };
          }),
          maravilhas: maravilhas.map((m) => ({
            ...m,
            selected: m.uuid === this.estado.mashinMaravilhaUuid,
          })),
        };
      }

      const poderesAuto = resolverPoderesAutomaticosRaca(racaEspecialRaw, poderesCompendio);
      const limiteMagiasRaciais = Number(racaEspecialRaw.magias_concedidas?.qtd || 1);
      if (this.estado.magiasRaciaisUuids.length > limiteMagiasRaciais) {
        this.estado.magiasRaciaisUuids = this.estado.magiasRaciaisUuids.slice(0, limiteMagiasRaciais);
      }
      const magiasOpcoes = racaEspecialRaw.magias_concedidas
        ? resolverMagiasConcedidasRaca(racaEspecialRaw, magiasIdx).map((m) => {
            const checked = this.estado.magiasRaciaisUuids.includes(m.uuid);
            return {
              ...m,
              checked,
              disabled: !checked && this.estado.magiasRaciaisUuids.length >= limiteMagiasRaciais,
            };
          })
        : [];

      racaEspecialInfo = {
        ...racaEspecialRaw,
        ehBaseSemExtras,
        escolhasRaciaisInfo,
        grupos,
        mashinInfo,
        poderesAuto,
        temMagias: Boolean(racaEspecialRaw.magias_concedidas),
        limiteMagiasRaciais,
        qtdMagiasRaciaisSel: this.estado.magiasRaciaisUuids.length,
        magiasOpcoes,
      };
    }

    const classesAtuais = this.actor.items
      .filter((i) => i.type === "classe")
      .map((i) => ({
        id: i.id,
        name: i.name,
        niveis: Number(i.system?.niveis || 1),
        proximoNivel: Number(i.system?.niveis || 1) + 1,
      }));

    // Origem selecionada + filtro ESTRITO de poder livre e arma da origem
    const origemRaw =
      catalogos.origens.find(
        (o) => normalizarNome(o.nome) === normalizarNome(this.estado.origemNome)
      ) || null;

    let origemSel = null;
    if (origemRaw) {
      const poderesFixos = [];
      let labelPoderLivre = "";
      let filtroPoderLivre = "";

      for (const p of origemRaw.poderes || []) {
        if (/a sua escolha/i.test(p)) {
          labelPoderLivre = p;
          if (/combate/i.test(p)) filtroPoderLivre = "combate";
          else if (/destino/i.test(p)) filtroPoderLivre = "destino";
          else if (/magia/i.test(p)) filtroPoderLivre = "magia";
          else if (/tormenta/i.test(p)) filtroPoderLivre = "tormenta";
          else filtroPoderLivre = "geral";
        } else {
          poderesFixos.push(p);
        }
      }

      // Filtro estrito: apenas poderes condizentes com a categoria pedida (ex.: Gladiador -> combate)
      const opcoesPoderLivre = labelPoderLivre
        ? poderesCompendio.filter((p) => {
            if (p.ehMarcaDistincao || p.ehPrincipalDistincao) return false;
            if (["concedido", "raca", "racial", "origem", "classe", "distincao", "habilidade"].includes(p.tipoPoder)) {
              return false;
            }
            if (filtroPoderLivre === "geral") {
              return ["geral", "combate", "destino", "magia", "tormenta"].includes(p.tipoPoder);
            }
            return p.tipoPoder === filtroPoderLivre || p.subtipoPoder === filtroPoderLivre || p.subtipoPoder.includes(filtroPoderLivre);
          })
        : [];

      const profsArmaOrigem = _detectarArmasOrigem(origemRaw.itens_texto || "");
      const opcoesArmaOrigem = profsArmaOrigem.length
        ? _filtrarArmasPorProficiencia(equipamentosIdx, profsArmaOrigem)
        : [];

      // Duplo Feérico: permite escolher 1 habilidade obrigatória de 1º nível de outra classe
      const ehDuploFeerico = normalizarNome(origemRaw.nome) === "duplo feerico";
      let duploFeericoInfo = null;
      if (ehDuploFeerico) {
        const classeSelCriacao = classesCompendio.find((c) => c.uuid === this.estado.classeUuid);
        const classePropNorm = normalizarNome(classeSelCriacao?.name || "");
        const classesDisponiveis = (catalogos.classes || [])
          .filter((c) => normalizarNome(c.nome) !== classePropNorm)
          .map((c) => ({
            nome: c.nome,
            selected: normalizarNome(c.nome) === normalizarNome(this.estado.duploFeericoClasseNome),
          }));
        const classeDfCat = buscarClasseNoCatalogo(catalogos, this.estado.duploFeericoClasseNome);
        const habilidadesNv1Df = (classeDfCat?.habilidades_por_nivel?.["1"] || [])
          .filter((h) => h && !normalizarNome(h).startsWith("poder de "))
          .map((h) => ({
            nome: h,
            selected: h === this.estado.duploFeericoHabilidadeNome,
          }));
        duploFeericoInfo = {
          classesDisponiveis,
          habilidadesNv1Df,
        };
      }

      const limiteBenefOrigem = Number(origemRaw.escolhas_beneficio || 2);
      const totalBenefOrigemSel =
        this.estado.periciasOrigem.length +
        this.estado.poderesOrigem.length +
        (this.estado.poderEscolhaOrigemUuid ? 1 : 0);

      origemSel = {
        ...origemRaw,
        ehBasica: origemRaw.escolhas_beneficio > 1,
        ehDuploFeerico,
        duploFeericoInfo,
        limiteBenefOrigem,
        totalBenefOrigemSel,
        periciasMarcadas: (origemRaw.pericias || []).map((p) => {
          const checked = this.estado.periciasOrigem.includes(p);
          return {
            nome: p,
            checked,
            disabled: !checked && totalBenefOrigemSel >= limiteBenefOrigem,
          };
        }),
        poderesMarcados: poderesFixos.map((p) => {
          const checked = this.estado.poderesOrigem.includes(p);
          return {
            nome: p,
            checked,
            disabled: !checked && totalBenefOrigemSel >= limiteBenefOrigem,
          };
        }),
        labelPoderLivre,
        opcoesPoderLivre,
        temArmaOrigem: opcoesArmaOrigem.length > 0,
        opcoesArmaOrigem,
      };
    }

    // Classe selecionada na criação
    let classeCriacaoInfo = null;
    let profArmasClasse = [];
    let profArmadClasse = [];
    let ehArcanista = false;

    if (this.estado.classeUuid) {
      const docClasse = await fromUuid(this.estado.classeUuid);
      if (docClasse) {
        const perInfo = parsearPericiasInatasClasse(
          docClasse.system?.pericias?.inatas,
          docClasse.system?.pericias?.numero
        );
        const catClasse = buscarClasseNoCatalogo(catalogos, docClasse.name);
        profArmasClasse = catClasse?.proficiencias?.armas || [];
        profArmadClasse = catClasse?.proficiencias?.armaduras || [];
        const nomeNorm = normalizarNome(docClasse.name);
        ehArcanista = nomeNorm === "arcanista" || normalizarNome(catClasse?.variante_de || "") === "arcanista";

        const escolhidasOuSet = new Set();
        const gruposOuFormatados = (perInfo.gruposOu || []).map((grupoObj, idx) => {
          const chaveGrupo = `ou_${idx}`;
          const selecionada = this.estado.escolhasOu[chaveGrupo] || grupoObj.opcoes[0];
          this.estado.escolhasOu[chaveGrupo] = selecionada;
          escolhidasOuSet.add(selecionada);
          return {
            chave: chaveGrupo,
            label: grupoObj.label,
            opcoes: grupoObj.opcoes.map((sigla) => ({
              sigla,
              nome: MAPA_SIGLA_PARA_NOME[sigla] || sigla,
              checked: selecionada === sigla,
            })),
          };
        });

        // Remove das opcionais qualquer perícia/ofício já escolhido como obrigatório (ex.: Inventor)
        const opcionaisFiltradas = perInfo.opcionais.filter((s) => !escolhidasOuSet.has(s));
        const qtdOpcClasse = Number(perInfo.qtdEscolhas || 0);
        if (this.estado.periciasOpcionais.length > qtdOpcClasse) {
          this.estado.periciasOpcionais = this.estado.periciasOpcionais.slice(0, qtdOpcClasse);
        }

        // Perícias extras por Inteligência positiva (T20 Básico p. 17: +INT perícias treinadas à escolha)
        const intEfetiva = this.estado.aplicarAtributos
          ? Number(this.estado.atributos?.int ?? 0)
          : Number(this.actor.system?.atributos?.int?.value ?? this.actor.system?.atributos?.int?.base ?? 0);
        const qtdPericiasInt = Math.max(0, intEfetiva);
        if (this.estado.periciasInteligencia.length > qtdPericiasInt) {
          this.estado.periciasInteligencia = this.estado.periciasInteligencia.slice(0, qtdPericiasInt);
        }
        const jaTreinadasClasse = new Set([
          ...perInfo.obrigatorias,
          ...Array.from(escolhidasOuSet),
          ...this.estado.periciasOpcionais,
        ]);
        const periciasIntOpcoes =
          qtdPericiasInt > 0
            ? Object.entries(MAPA_SIGLA_PARA_NOME)
                .filter(([sigla]) => !jaTreinadasClasse.has(sigla))
                .map(([sigla, nome]) => {
                  const checked = this.estado.periciasInteligencia.includes(sigla);
                  return {
                    sigla,
                    nome,
                    checked,
                    disabled: !checked && this.estado.periciasInteligencia.length >= qtdPericiasInt,
                  };
                })
            : [];

        // Escolhas obrigatórias de classe no Nv 1 (ex.: Caminho do Arcanista + Linhagem) + Magias Nv 1
        const classeEspCriacao = buscarClasseEspecial(catalogos, docClasse.name);
        const escolhasClasseNv1 = resolverEscolhasClasseNoIntervalo(
          classeEspCriacao,
          1,
          1,
          poderesCompendio,
          this.estado.escolhasClasseCriacao
        );

        let magiasCriacaoInfo = null;
        if (classeEspCriacao?.magias) {
          const regraMag = classeEspCriacao.magias;
          const { qtdNovasMagias, circuloMax } = calcularMagiasGanhasNoIntervalo(regraMag, 1, 1);
          if (this.estado.magiasClasseCriacaoUuids.length > qtdNovasMagias) {
            this.estado.magiasClasseCriacaoUuids = this.estado.magiasClasseCriacaoUuids.slice(0, qtdNovasMagias);
          }
          const escolasLimite = Number(regraMag.escolas_limite || 0);
          if (escolasLimite > 0 && this.estado.escolasMagia.length > escolasLimite) {
            this.estado.escolasMagia = this.estado.escolasMagia.slice(0, escolasLimite);
          }
          const opcoesMagias = filtrarMagiasParaClasse(
            magiasIdx,
            regraMag,
            circuloMax,
            this.estado.escolasMagia
          ).map((m) => {
            const checked = this.estado.magiasClasseCriacaoUuids.includes(m.uuid);
            return {
              ...m,
              checked,
              disabled: !checked && this.estado.magiasClasseCriacaoUuids.length >= qtdNovasMagias,
            };
          });
          const escolasFiltroLista = (catalogos.escolasMagia || []).filter(
            (e) => !(regraMag.escolas_proibidas || []).includes(e.id)
          );
          const minimoMetadeNecro =
            regraMag.escola_minima_metade === "necro" ? Math.ceil(qtdNovasMagias / 2) : 0;
          const qtdNecroSel = this.estado.magiasClasseCriacaoUuids.filter((u) => {
            const m = opcoesMagias.find((x) => x.uuid === u);
            return m && normalizarNome(m.escola || "").startsWith("necr");
          }).length;

          magiasCriacaoInfo = {
            nota: regraMag.nota,
            qtdPermitidas: qtdNovasMagias,
            qtdSelecionadas: this.estado.magiasClasseCriacaoUuids.length,
            circuloMax,
            circulosFiltro: Array.from({ length: circuloMax }, (_, idx) => idx + 1),
            escolasFiltroLista,
            avisoMetadeNecro:
              minimoMetadeNecro > 0 && qtdNecroSel < minimoMetadeNecro
                ? `Caminho do Necromante: selecione pelo menos ${minimoMetadeNecro} magia(s) de Necromancia (atual: ${qtdNecroSel}).`
                : "",
            escolasLimite,
            escolasOpcoes: (catalogos.escolasMagia || []).map((e) => {
              const checked = this.estado.escolasMagia.includes(e.id);
              return {
                ...e,
                checked,
                disabled: escolasLimite > 0 && !checked && this.estado.escolasMagia.length >= escolasLimite,
              };
            }),
            opcoesMagias,
          };
        }

        classeCriacaoInfo = {
          nome: docClasse.name,
          obrigatorias: perInfo.obrigatorias.map((s) => ({
            sigla: s,
            nome: MAPA_SIGLA_PARA_NOME[s] || s,
          })),
          gruposOu: gruposOuFormatados,
          opcionais: opcionaisFiltradas.map((s) => {
            const checked = this.estado.periciasOpcionais.includes(s);
            return {
              sigla: s,
              nome: MAPA_SIGLA_PARA_NOME[s] || s,
              checked,
              disabled: !checked && this.estado.periciasOpcionais.length >= qtdOpcClasse,
            };
          }),
          qtdEscolhas: qtdOpcClasse,
          qtdOpcionaisSel: this.estado.periciasOpcionais.length,
          qtdPericiasInt,
          qtdPericiasIntSel: this.estado.periciasInteligencia.length,
          periciasIntOpcoes,
          proficienciasTexto: catClasse?.proficiencias?.texto || "Nenhuma.",
          habilidadesNv1: catClasse?.habilidades_por_nivel?.["1"] || [],
          escolhasClasseNv1,
          magiasCriacaoInfo,
        };
      }
    }

    // Avaliação de pré-requisitos na Criação Nv 1 (poderesGerais, opcoesPoderLivre, opcoesPoderRacial)
    const escolhasClasseCriacaoNomes = Object.values(this.estado.escolhasClasseCriacao || {})
      .map((u) => poderesCompendio.find((p) => p.uuid === u)?.name || "")
      .filter(Boolean);
    const ctxCriacao = construirContextoCriacao(
      this.actor,
      this.estado,
      catalogos,
      classeCriacaoInfo
        ? {
            ...classeCriacaoInfo,
            profArmas: profArmasClasse,
            profArmaduras: profArmadClasse,
            escolhasSelecionadasNomes: escolhasClasseCriacaoNomes,
          }
        : null
    );
    const aplicarPrereqsCriacao = (lista) => {
      const avaliados = (lista || []).map((p) => {
        const { elegivel, faltando, textoRegra } = avaliarPrerequisitoPoder(p, ctxCriacao, catalogos);
        return {
          ...p,
          prereqElegivel: elegivel,
          prereqFaltando: faltando.join(", "),
          prereqTexto: textoRegra,
        };
      });
      return this.estado.mostrarPoderesBloqueados
        ? avaliados
        : avaliados.filter((p) => p.prereqElegivel);
    };
    const poderesGeraisFiltrados = aplicarPrereqsCriacao(poderesGerais);
    if (origemSel?.opcoesPoderLivre?.length) {
      origemSel.opcoesPoderLivre = aplicarPrereqsCriacao(origemSel.opcoesPoderLivre);
    }
    if (racaEspecialInfo?.escolhasRaciaisInfo?.opcoesPoderRacial?.length) {
      racaEspecialInfo.escolhasRaciaisInfo.opcoesPoderRacial = aplicarPrereqsCriacao(
        racaEspecialInfo.escolhasRaciaisInfo.opcoesPoderRacial
      );
    }

    // Equipamento inicial (Passo 5)
    const proficienteMarciais = profArmasClasse.includes("marciais");
    const proficientePesadas = profArmadClasse.includes("pesadas");
    const proficienteEscudos = profArmadClasse.includes("escudos");

    const armadurasIniciais = ehArcanista
      ? []
      : [
          "Armadura de couro",
          "Couro batido",
          "Gibão de peles",
          ...(proficientePesadas ? ["Brunea"] : []),
        ];
    if (ehArcanista) {
      this.estado.armaduraInicialNome = "";
    } else if (!armadurasIniciais.includes(this.estado.armaduraInicialNome)) {
      this.estado.armaduraInicialNome = armadurasIniciais[0];
    }

    // Divindades por categoria (20 Maiores | Deuses Menores | Deuses Antigos/Mortos)
    let listaDivindadesAtual = catalogos.divindades;
    if (this.estado.categoriaDivindade === "menor") {
      listaDivindadesAtual = catalogos.deusesMenores;
    } else if (this.estado.categoriaDivindade === "antigo_morto") {
      listaDivindadesAtual = catalogos.deusesAntigos;
    }

    const divSel =
      listaDivindadesAtual.find(
        (d) => normalizarNome(d.nome) === normalizarNome(this.estado.divindade)
      ) || null;

    // Limite exato de poderes concedidos (1 normal ou Deus Menor; 2 para Clérigo/Frade/Paladino/Santo/Druida/Ermitão; Usurpador não pode ter devoção — Heróis p. 41)
    const CLASSES_DOIS_CONCEDIDOS = new Set(["clerigo", "frade", "paladino", "santo", "druida", "ermitao"]);
    const classeSelNorm = normalizarNome(
      classesCompendio.find((c) => c.uuid === this.estado.classeUuid)?.name || ""
    );
    const limiteConcedidosDiv =
      this.estado.categoriaDivindade === "menor"
        ? 1
        : CLASSES_DOIS_CONCEDIDOS.has(classeSelNorm)
          ? 2
          : 1;
    if (this.estado.poderesDivindade.length > limiteConcedidosDiv) {
      this.estado.poderesDivindade = this.estado.poderesDivindade.slice(0, limiteConcedidosDiv);
    }

    // Subida de Nível (suporta múltiplos níveis + Distinção opcional + Alma Livre + filtro estrito de poderes)
    const temAlmaLivreNaFicha = this.actor.items.some((i) => normalizarNome(i.name) === "alma livre");
    const selecionouAlmaLivreAgora = this.estado.poderesEscolhidosUuids.some((u) => {
      const p = poderesCompendio.find((x) => x.uuid === u);
      return p && p.norm === "alma livre";
    });
    const mostrarAlmaLivre = temAlmaLivreNaFicha || selecionouAlmaLivreAgora;
    const classesAtuaisNorm = new Set(classesAtuais.map((c) => normalizarNome(c.name)));
    const classesAlmaLivre = (catalogos.classes || [])
      .filter((c) => !classesAtuaisNorm.has(normalizarNome(c.nome)))
      .map((c) => ({
        nome: c.nome,
        selected: normalizarNome(c.nome) === normalizarNome(this.estado.almaLivreClasse),
      }));

    const qtdSubir = Math.max(1, Number(this.estado.niveisASubir || 1));
    let previewSubida = { classeNome: "", nivelDe: 1, nivelAte: 1, niveisLista: [] };
    if (this.estado.modoSubida === "evoluir" && this.estado.classeItemId) {
      const cAtual = classesAtuais.find((c) => c.id === this.estado.classeItemId);
      if (cAtual) {
        const catC = buscarClasseNoCatalogo(catalogos, cAtual.name);
        const ate = Math.min(20, cAtual.niveis + qtdSubir);
        const niveisLista = [];
        for (let nv = cAtual.niveis + 1; nv <= ate; nv++) {
          niveisLista.push({
            nivel: nv,
            habilidades: catC?.habilidades_por_nivel?.[String(nv)] || [],
          });
        }
        previewSubida = { classeNome: cAtual.name, nivelDe: cAtual.niveis + 1, nivelAte: ate, niveisLista };
      }
    } else if (this.estado.modoSubida === "multiclasse" && this.estado.novaClasseUuid) {
      const entryC = classesCompendio.find((c) => c.uuid === this.estado.novaClasseUuid);
      if (entryC) {
        const catC = buscarClasseNoCatalogo(catalogos, entryC.name);
        const ate = Math.min(20, qtdSubir);
        const niveisLista = [];
        for (let nv = 1; nv <= ate; nv++) {
          niveisLista.push({
            nivel: nv,
            habilidades: catC?.habilidades_por_nivel?.[String(nv)] || [],
          });
        }
        previewSubida = { classeNome: entryC.name, nivelDe: 1, nivelAte: ate, niveisLista };
      }
    }

    // Limite exato de poderes escolhíveis na Subida de Nível (conta quantos níveis no intervalo concedem "Poder de ...")
    let qtdPoderesPermitidosSubida = 0;
    for (const itemNv of previewSubida.niveisLista) {
      const temPoder = (itemNv.habilidades || []).some((h) => normalizarNome(h).startsWith("poder de "));
      if (temPoder) qtdPoderesPermitidosSubida += 1;
    }
    if (this.estado.poderesEscolhidosUuids.length > qtdPoderesPermitidosSubida) {
      this.estado.poderesEscolhidosUuids = this.estado.poderesEscolhidosUuids.slice(0, qtdPoderesPermitidosSubida);
    }

    const poderesSelNomesSubida = [
      ...this.estado.poderesEscolhidosUuids,
      ...Object.values(this.estado.escolhasClasseSubida || {}),
    ]
      .map((u) => poderesCompendio.find((x) => x.uuid === u)?.name || "")
      .filter(Boolean);
    const ctxSubida = construirContextoSubida(
      this.actor,
      previewSubida,
      poderesSelNomesSubida,
      catalogos
    );

    const distSel = marcasDistincao.find((m) => m.uuid === this.estado.distincaoUuid) || null;
    const poderesElegiveis = filtrarPoderesElegiveisSubida(
      poderesCompendio,
      this.actor,
      catalogos,
      distSel,
      {
        almaLivreClasse: mostrarAlmaLivre ? this.estado.almaLivreClasse : "",
        ctxPersonagem: ctxSubida,
        mostrarBloqueados: this.estado.mostrarPoderesBloqueados,
      }
    ).map((p) => {
      const checked = this.estado.poderesEscolhidosUuids.includes(p.uuid);
      return {
        ...p,
        checked,
        disabled: !checked && this.estado.poderesEscolhidosUuids.length >= qtdPoderesPermitidosSubida,
      };
    });

    // Escolhas obrigatórias de classe & Novas Magias na Subida de Nível
    const classeEspSubida = previewSubida.classeNome
      ? buscarClasseEspecial(catalogos, previewSubida.classeNome)
      : null;
    const escolhasClasseSubidaLista = classeEspSubida
      ? resolverEscolhasClasseNoIntervalo(
          classeEspSubida,
          previewSubida.nivelDe,
          previewSubida.nivelAte,
          poderesCompendio,
          this.estado.escolhasClasseSubida
        )
      : [];

    let magiasSubidaInfo = null;
    if (classeEspSubida?.magias && previewSubida.niveisLista.length) {
      const regraMag = classeEspSubida.magias;
      const { qtdNovasMagias, circuloMax } = calcularMagiasGanhasNoIntervalo(
        regraMag,
        previewSubida.nivelDe,
        previewSubida.nivelAte
      );
      if (qtdNovasMagias > 0) {
        if (this.estado.magiasSubidaUuids.length > qtdNovasMagias) {
          this.estado.magiasSubidaUuids = this.estado.magiasSubidaUuids.slice(0, qtdNovasMagias);
        }
        const escolasSalvas =
          (typeof this.actor.getFlag === "function" ? this.actor.getFlag(MODULE_ID, FLAG_ESCOLAS_MAGIA) : null) || [];
        const magiasJaConhecidas = new Set(
          this.actor.items.filter((i) => i.type === "magia").map((i) => normalizarNome(i.name))
        );
        const opcoesMagias = filtrarMagiasParaClasse(magiasIdx, regraMag, circuloMax, escolasSalvas)
          .filter((m) => !magiasJaConhecidas.has(m.norm))
          .map((m) => {
            const checked = this.estado.magiasSubidaUuids.includes(m.uuid);
            return {
              ...m,
              checked,
              disabled: !checked && this.estado.magiasSubidaUuids.length >= qtdNovasMagias,
            };
          });
        magiasSubidaInfo = {
          nota: regraMag.nota,
          qtdPermitidas: qtdNovasMagias,
          qtdSelecionadas: this.estado.magiasSubidaUuids.length,
          circuloMax,
          circulosFiltro: Array.from({ length: circuloMax }, (_, idx) => idx + 1),
          escolasFiltroLista: (catalogos.escolasMagia || []).filter(
            (e) => !(regraMag.escolas_proibidas || []).includes(e.id)
          ),
          opcoesMagias,
        };
      }
    }

    const passoVisivel = (n) => !this.estado.modoGuiado || this.estado.passoAtual === n;
    const temHistoricoParasita = Boolean(
      typeof this.actor.getFlag === "function" && this.actor.getFlag(MODULE_ID, FLAG_HISTORICO)
    );

    return {
      actor: this.actor,
      estado: this.estado,
      regras,
      temHistoricoParasita,
      passos: PASSOS_CRIACAO.map((p) => ({
        ...p,
        ativo: p.id === this.estado.passoAtual,
      })),
      mostrarPasso1: passoVisivel(1),
      mostrarPasso2: passoVisivel(2),
      mostrarPasso3: passoVisivel(3),
      mostrarPasso4: passoVisivel(4),
      mostrarPasso5: passoVisivel(5),
      mostrarPasso6: passoVisivel(6),
      ehPrimeiroPasso: this.estado.passoAtual <= 1,
      ehUltimoPasso: this.estado.passoAtual >= PASSOS_CRIACAO.length,
      metodosAtributos: metodosDisponiveis.map((m) => ({
        ...m,
        selected: m.id === this.estado.metodoAtributos,
      })),
      metodoAtrAtual,
      ehCompraPontos,
      pontosGastos,
      pontosRestantes,
      pontosExcedidos: ehCompraPontos && pontosRestantes < 0,
      temValoresRolados,
      slotsRolados,
      somaRolados,
      precisaRerolarMenor,
      atributosLista,
      faixasEtarias: FAIXAS_ETARIAS.map((f) => ({
        ...f,
        selected: f.id === this.estado.faixaEtariaId,
      })),
      faixaEtariaSel,
      complicacoesOpcoes,
      objetivosHeroicosOpcoes,
      papeisGrupoOpcoes,
      racas,
      racaEspecialInfo,
      escolasMagiaCatalogo: catalogos.escolasMagia || [],
      poderesGerais: poderesGeraisFiltrados,
      origens: catalogos.origens,
      origemSel,
      classesCompendio,
      classeCriacaoInfo,
      listaDivindadesAtual,
      divSel: divSel
        ? {
            ...divSel,
            limiteConcedidosDiv,
            qtdConcedidosSel: this.estado.poderesDivindade.length,
            poderesMarcados: (divSel.poderes_concedidos || []).map((p) => {
              const checked = this.estado.poderesDivindade.includes(p);
              return {
                nome: p,
                checked,
                disabled: !checked && this.estado.poderesDivindade.length >= limiteConcedidosDiv,
              };
            }),
          }
        : null,
      armasSimples,
      armasMarciais,
      proficienteMarciais,
      proficienteEscudos,
      ehArcanista,
      armadurasIniciais,
      classesAtuais,
      temClasseAtual: classesAtuais.length > 0,
      marcasDistincao,
      mostrarAlmaLivre,
      classesAlmaLivre,
      qtdPoderesPermitidosSubida,
      qtdPoderesSelecionadosSubida: this.estado.poderesEscolhidosUuids.length,
      escolhasClasseSubidaLista,
      magiasSubidaInfo,
      poderesElegiveis,
      previewSubida,
      racaNomeResumo: racas.find((r) => r.uuid === this.estado.racaUuid)?.name || "(Manter atual)",
      classeNomeResumo: classesCompendio.find((c) => c.uuid === this.estado.classeUuid)?.name || "(Nenhuma)",
      opcoesRacasNomes: listarOpcoesRacasNomes(catalogoNomes).map((o) => ({
        ...o,
        selected: o.id === this.estado.tabelaNomeRaca,
      })),
    };
  }

  /** @override */
  _onRender(context, options) {
    super._onRender(context, options);
    const root = this.element;
    if (!root) return;

    // Pesquisa instantânea + filtros de Escola, Círculo e Categoria (sem perder foco nem re-renderizar)
    const aplicarFiltrosLista = (targetSel) => {
      const alvo = root.querySelector(targetSel);
      if (!alvo) return;
      const searchEl = root.querySelector(`input.parasita-search[data-filter-target='${targetSel}']`);
      const escolaEl = root.querySelector(`select.parasita-filter-escola[data-filter-target='${targetSel}']`);
      const circuloEl = root.querySelector(`select.parasita-filter-circulo[data-filter-target='${targetSel}']`);
      const catEl = root.querySelector(`select.parasita-filter-categoria[data-filter-target='${targetSel}']`);

      const termo = normalizarNome(searchEl?.value || "");
      const escFiltro = normalizarEscolaMagia(escolaEl?.value || "");
      const circFiltro = String(circuloEl?.value || "");
      const catFiltro = normalizarNome(catEl?.value || "");

      if (alvo.tagName === "SELECT") {
        for (const opt of alvo.options) {
          if (!opt.value) {
            opt.hidden = false;
            continue;
          }
          const matchTexto = !termo || normalizarNome(opt.textContent).includes(termo);
          const optCat = normalizarNome(opt.dataset?.categoria || "");
          const matchCat = !catFiltro || optCat === catFiltro;
          opt.hidden = !(matchTexto && matchCat);
        }
      } else {
        alvo.querySelectorAll("[data-filter-item]").forEach((itemEl) => {
          const matchTexto = !termo || normalizarNome(itemEl.textContent).includes(termo);
          const itemEsc = normalizarEscolaMagia(itemEl.dataset.escola || "");
          const matchEsc = !escFiltro || (itemEsc && itemEsc === escFiltro);
          const itemCirc = String(itemEl.dataset.circulo || "");
          const matchCirc = !circFiltro || itemCirc === circFiltro;
          const itemCat = normalizarNome(itemEl.dataset.categoria || "");
          const matchCat = !catFiltro || itemCat === catFiltro || itemCat.includes(catFiltro);
          itemEl.style.display = matchTexto && matchEsc && matchCirc && matchCat ? "" : "none";
        });
      }
    };

    root.querySelectorAll("input.parasita-search").forEach((searchEl) => {
      searchEl.addEventListener("input", () => {
        if (searchEl.dataset.filterTarget) aplicarFiltrosLista(searchEl.dataset.filterTarget);
      });
    });
    vincularAutocompleteSelects(root, normalizarNome);
    aplicarIconeParasitaNaJanela(this);
    root.querySelectorAll("select.parasita-filter-escola, select.parasita-filter-circulo, select.parasita-filter-categoria").forEach((selEl) => {
      selEl.addEventListener("change", () => {
        if (selEl.dataset.filterTarget) aplicarFiltrosLista(selEl.dataset.filterTarget);
      });
    });

    root.querySelectorAll('input[name="nomePersonagem"]').forEach((el) => {
      el.addEventListener("input", () => {
        this.estado.nomePersonagem = el.value;
      });
    });

    root.querySelectorAll("select:not(.parasita-filter-escola):not(.parasita-filter-circulo):not(.parasita-filter-categoria), input:not(.parasita-search)").forEach((el) => {
      el.addEventListener("change", (ev) => {
        const target = ev.currentTarget;
        const name = target.name;
        if (!name) return;

        if (target.type === "radio" && name.startsWith("ou_")) {
          this.estado.escolhasOu[name] = target.value;
          // Re-renderiza para ocultar o Ofício obrigatório escolhido da lista de opcionais
          this.render();
          return;
        }

        if (target.type === "checkbox") {
          if (name.startsWith("racaGrupo_")) {
            const grupoId = name.slice("racaGrupo_".length);
            this.estado.racaEspecialEscolhas[grupoId] = Array.from(
              root.querySelectorAll(`input[name="${name}"]:checked`)
            ).map((i) => i.value);
            this.render();
            return;
          } else if (name === "racaPericiasLivres") {
            this.estado.racaPericiasLivres = Array.from(
              root.querySelectorAll('input[name="racaPericiasLivres"]:checked')
            ).map((i) => i.value);
            this.render();
            return;
          } else if (name === "racaTrocarPericiaPorPoder") {
            this.estado.racaTrocarPericiaPorPoder = target.checked;
            if (!target.checked) this.estado.racaPoderLivreUuid = "";
            this.render();
            return;
          } else if (name === "mashinAtributos") {
            this.estado.mashinAtributos = Array.from(
              root.querySelectorAll('input[name="mashinAtributos"]:checked')
            ).map((i) => i.value);
            this.render();
            return;
          } else if (name === "mashinPericias") {
            this.estado.mashinPericias = Array.from(
              root.querySelectorAll('input[name="mashinPericias"]:checked')
            ).map((i) => i.value);
            this.render();
            return;
          } else if (name === "mashinTrocarPorMaravilha") {
            this.estado.mashinTrocarPorMaravilha = target.checked;
            if (!target.checked) this.estado.mashinMaravilhaUuid = "";
            this.render();
            return;
          } else if (name === "magiasRaciaisUuids") {
            this.estado.magiasRaciaisUuids = Array.from(
              root.querySelectorAll('input[name="magiasRaciaisUuids"]:checked')
            ).map((i) => i.value);
            this.render();
            return;
          } else if (name === "periciasOpcionais") {
            this.estado.periciasOpcionais = Array.from(
              root.querySelectorAll('input[name="periciasOpcionais"]:checked')
            ).map((i) => i.value);
            this.render();
            return;
          } else if (name === "periciasInteligencia") {
            this.estado.periciasInteligencia = Array.from(
              root.querySelectorAll('input[name="periciasInteligencia"]:checked')
            ).map((i) => i.value);
            this.render();
            return;
          } else if (name === "periciasOrigem") {
            this.estado.periciasOrigem = Array.from(
              root.querySelectorAll('input[name="periciasOrigem"]:checked')
            ).map((i) => i.value);
            this.render();
            return;
          } else if (name === "poderesOrigem") {
            this.estado.poderesOrigem = Array.from(
              root.querySelectorAll('input[name="poderesOrigem"]:checked')
            ).map((i) => i.value);
            this.render();
            return;
          } else if (name === "poderesDivindade") {
            this.estado.poderesDivindade = Array.from(
              root.querySelectorAll('input[name="poderesDivindade"]:checked')
            ).map((i) => i.value);
            this.render();
            return;
          } else if (name === "escolasMagia") {
            this.estado.escolasMagia = Array.from(
              root.querySelectorAll('input[name="escolasMagia"]:checked')
            ).map((i) => i.value);
            this.estado.magiasClasseCriacaoUuids = [];
            this.render();
            return;
          } else if (name === "magiasClasseCriacaoUuids") {
            this.estado.magiasClasseCriacaoUuids = Array.from(
              root.querySelectorAll('input[name="magiasClasseCriacaoUuids"]:checked')
            ).map((i) => i.value);
            this.render();
            return;
          } else if (name === "magiasSubidaUuids") {
            this.estado.magiasSubidaUuids = Array.from(
              root.querySelectorAll('input[name="magiasSubidaUuids"]:checked')
            ).map((i) => i.value);
            this.render();
            return;
          } else if (name === "poderesEscolhidosUuids") {
            this.estado.poderesEscolhidosUuids = Array.from(
              root.querySelectorAll('input[name="poderesEscolhidosUuids"]:checked')
            ).map((i) => i.value);
            this.render();
            return;
          } else if (name === "mostrarPoderesBloqueados") {
            this.estado.mostrarPoderesBloqueados = target.checked;
            this.render();
            return;
          } else {
            this.estado[name] = target.checked;
          }
        } else if (target.type === "number") {
          if (name.startsWith("atr_")) {
            const key = name.slice(4);
            this.estado.atributos[key] = Number(target.value || 0);
            this.estado.aplicarAtributos = true;
            this.render();
            return;
          }
          this.estado[name] = Math.max(1, Number(target.value || 1));
        } else if (name.startsWith("alocarRolado_")) {
          const idx = Number(name.slice("alocarRolado_".length));
          this.estado.alocacaoRolados[idx] = target.value;
          // Recalcula atributos a partir das alocações escolhidas pelo jogador
          const novosAtr = { for: 0, des: 0, con: 0, int: 0, sab: 0, car: 0 };
          this.estado.alocacaoRolados.forEach((atrKey, i) => {
            if (atrKey && i < this.estado.valoresRolados.length) {
              novosAtr[atrKey] = Number(this.estado.valoresRolados[i] ?? 0);
            }
          });
          this.estado.atributos = novosAtr;
          this.estado.aplicarAtributos = true;
          this.render();
          return;
        } else if (name.startsWith("escolhaClasseCriacao_")) {
          const escId = name.slice("escolhaClasseCriacao_".length);
          this.estado.escolhasClasseCriacao[escId] = target.value;
          this.render();
          return;
        } else if (name.startsWith("escolhaClasseSubida_")) {
          const escId = name.slice("escolhaClasseSubida_".length);
          this.estado.escolhasClasseSubida[escId] = target.value;
          this.render();
          return;
        } else if (name.startsWith("racaGrupo_")) {
          const grupoId = name.slice("racaGrupo_".length);
          this.estado.racaEspecialEscolhas[grupoId] = target.value;
          if (grupoId === "golem_chassi") {
            this.estado.mashinAtributos = [];
            this.estado.mashinPericias = [];
            this.estado.mashinTrocarPorMaravilha = false;
            this.estado.mashinMaravilhaUuid = "";
            this.render();
            return;
          }
        } else {
          this.estado[name] = target.value;
          if (name === "racaUuid") {
            this.estado.racaEspecialEscolhas = {};
            this.estado.racaPericiasLivres = [];
            this.estado.racaTrocarPericiaPorPoder = false;
            this.estado.racaPoderLivreUuid = "";
            this.estado.mashinAtributos = [];
            this.estado.mashinPericias = [];
            this.estado.mashinTrocarPorMaravilha = false;
            this.estado.mashinMaravilhaUuid = "";
            this.estado.magiasRaciaisUuids = [];
            this.estado.donsDuendeRolagem = "";
            this.estado.poderPropositoCriacaoUuid = "";
          } else if (name === "origemNome") {
            this.estado.periciasOrigem = [];
            this.estado.poderesOrigem = [];
            this.estado.poderEscolhaOrigemUuid = "";
            this.estado.armaOrigemUuid = "";
            this.estado.duploFeericoClasseNome = "";
            this.estado.duploFeericoHabilidadeNome = "";
          } else if (name === "duploFeericoClasseNome") {
            this.estado.duploFeericoHabilidadeNome = "";
          } else if (name === "classeUuid") {
            this.estado.periciasOpcionais = [];
            this.estado.escolhasOu = {};
            this.estado.escolhasClasseCriacao = {};
            this.estado.escolasMagia = [];
            this.estado.magiasClasseCriacaoUuids = [];
            this.estado.armaMarcialInicialUuid = "";
          } else if (name === "metodoAtributos") {
            this.estado.valoresRolados = [];
            this.estado.alocacaoRolados = ["", "", "", "", "", ""];
            this.estado.ultimosRoladosTexto = "";
          } else if (name === "modoSubida" || name === "classeItemId" || name === "novaClasseUuid") {
            this.estado.escolhasClasseSubida = {};
            this.estado.magiasSubidaUuids = [];
            this.estado.poderesEscolhidosUuids = [];
          } else if (name === "categoriaDivindade") {
            this.estado.divindade = "";
            this.estado.poderesDivindade = [];
          } else if (name === "divindade") {
            this.estado.poderesDivindade = [];
          }
        }

        const camposDinamicos = new Set([
          "metodoAtributos",
          "faixaEtariaId",
          "origemNome",
          "duploFeericoClasseNome",
          "classeUuid",
          "categoriaDivindade",
          "divindade",
          "modoSubida",
          "classeItemId",
          "novaClasseUuid",
          "niveisASubir",
          "distincaoUuid",
          "almaLivreClasse",
          "racaUuid",
          "incluirEquipamentoInicial",
        ]);
        if (camposDinamicos.has(name)) {
          this.render();
        }
      });
    });
  }

  static _onTrocarAba(_event, target) {
    this.estado.abaAtiva = target.dataset.aba || "criacao";
    this.render();
  }

  static _onAlternarModoGuiado(_event, target) {
    this.estado.modoGuiado = target.dataset.modo === "guiado";
    this.render();
  }

  static _onIrPasso(_event, target) {
    this.estado.passoAtual = Number(target.dataset.passo || 1);
    this.render();
  }

  static _onPassoAnterior() {
    this.estado.passoAtual = Math.max(1, this.estado.passoAtual - 1);
    this.render();
  }

  static _onPassoProximo() {
    this.estado.passoAtual = Math.min(PASSOS_CRIACAO.length, this.estado.passoAtual + 1);
    this.render();
  }

  static _onAjustarAtributo(_event, target) {
    const key = target.dataset.atr;
    const delta = Number(target.dataset.delta || 0);
    if (!key) return;
    const metodo = METODOS_ATRIBUTOS.find((m) => m.id === this.estado.metodoAtributos);
    const min = metodo?.tipo === "pontos" ? -1 : -3;
    const max = metodo?.tipo === "pontos" ? 4 : 5;
    const atual = Number(this.estado.atributos[key] ?? 0);
    this.estado.atributos[key] = Math.max(min, Math.min(max, atual + delta));
    this.estado.aplicarAtributos = true;
    this.render();
  }

  static async _onZerarAtributos() {
    this.estado.atributos = { for: 0, des: 0, con: 0, int: 0, sab: 0, car: 0 };
    this.estado.valoresRolados = [];
    this.estado.alocacaoRolados = ["", "", "", "", "", ""];
    this.estado.ultimosRoladosTexto = "";
    try {
      await this.actor?.unsetFlag?.(MODULE_ID, FLAG_ATRIBUTOS_ROLADOS);
    } catch {
      // Ignora erro de permissão
    }
    this.render();
  }

  static async _onRerolarMenorAtributo() {
    if (!Array.isArray(this.estado.valoresRolados) || this.estado.valoresRolados.length !== 6) return;
    const metodo = METODOS_ATRIBUTOS.find((m) => m.id === this.estado.metodoAtributos);
    if (!metodo) return;

    let minIdx = 0;
    for (let i = 1; i < 6; i++) {
      if (this.estado.valoresRolados[i] < this.estado.valoresRolados[minIdx]) minIdx = i;
    }
    const antigo = this.estado.valoresRolados[minIdx];
    let novoVal = antigo;
    if (metodo.id === "rolagem_padrao") {
      const r = await new Roll("floor(((4d6kh3)-10)/2)").evaluate();
      novoVal = r.total;
    } else if (metodo.id === "rolagem_epica_simplificada") {
      const r = await new Roll("1d6-2").evaluate();
      novoVal = r.total;
    } else if (metodo.id === "classica" || metodo.id === "epica") {
      const r = await new Roll(metodo.formula).evaluate();
      novoVal = converterRolagemParaAtributo(r.total, false);
    }

    this.estado.valoresRolados[minIdx] = novoVal;
    const atrAloc = this.estado.alocacaoRolados[minIdx];
    if (atrAloc) this.estado.atributos[atrAloc] = novoVal;

    const valInfo = formatarResumoValidacaoAtributos(this.estado.valoresRolados, metodo);
    this.estado.ultimosRoladosTexto = `Resultado (${metodo.label}): [${this.estado.valoresRolados.join(", ")}] · Soma: ${valInfo.soma} (${valInfo.valida ? "Válida" : "Inválida < 6"}) — salvo na ficha.`;
    try {
      await this.actor?.setFlag?.(MODULE_ID, FLAG_ATRIBUTOS_ROLADOS, {
        metodoId: metodo.id,
        valores: [...this.estado.valoresRolados],
        alocacao: [...this.estado.alocacaoRolados],
        atributos: { ...this.estado.atributos },
        texto: this.estado.ultimosRoladosTexto,
        soma: valInfo.soma,
        valida: valInfo.valida,
      });
    } catch {
      // Ignora erro de permissão
    }

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content: `<div class="parasita-chat-card"><strong>ParasitaAleatório — Re-rolagem do menor valor (${metodo.label}):</strong><br>${antigo} → <strong>${novoVal}</strong> · Novo conjunto: <strong>[${this.estado.valoresRolados.join(", ")}]</strong><br><span>${valInfo.selo}</span></div>`,
    });
    this.render();
  }

  static async _onRolarAtributos() {
    const metodo = METODOS_ATRIBUTOS.find((m) => m.id === this.estado.metodoAtributos);
    if (!metodo) return;

    let valores = [];
    let detalheChat = "";

    if (metodo.tipo === "fixo") {
      valores = [...metodo.valores];
      detalheChat = `Valores fixos (${metodo.label}): <strong>[${valores.join(", ")}]</strong>`;
    } else if (metodo.id === "rolagem_padrao") {
      const partes = [];
      for (let i = 0; i < 6; i++) {
        const r = await new Roll("4d6kh3").evaluate();
        const mod = converterRolagemParaAtributo(r.total, false);
        valores.push(mod);
        partes.push(`${r.total}→${mod}`);
      }
      detalheChat = `Rolagem Padrão (<code style="display:inline;">4d6kh3 → Tab. 1-1</code>): <strong>[${partes.join(", ")}]</strong>`;
    } else if (metodo.id === "rolagem_epica_simplificada") {
      const partes = [];
      for (let i = 0; i < 6; i++) {
        const r = await new Roll("1d6-2").evaluate();
        valores.push(r.total);
        partes.push(r.total);
      }
      detalheChat = `Rolagem Épica Simplificada (<code style="display:inline;">1d6-2</code>): <strong>[${partes.join(", ")}]</strong>`;
    } else if (metodo.id === "classica" || metodo.id === "epica") {
      const brutos = [];
      for (let i = 0; i < 6; i++) {
        const r = await new Roll(metodo.formula).evaluate();
        brutos.push(r.total);
        valores.push(converterRolagemParaAtributo(r.total, false));
      }
      detalheChat = `${metodo.label} (<code style="display:inline;">${metodo.formula}</code> → [${brutos.join(", ")}]): <strong>[${valores.join(", ")}]</strong>`;
    } else if (metodo.id === "nimb") {
      const r = await new Roll("7d20kh6").evaluate();
      const dados = (r.dice?.[0]?.results || []).filter((d) => d.active).map((d) => d.result);
      valores = dados.slice(0, 6).map((v) => converterRolagemParaAtributo(v, true));
      detalheChat = `Método Nimb (<code style="display:inline;">7d20kh6</code> → [${dados.join(", ")}]): <strong>[${valores.join(", ")}]</strong>`;
    } else if (metodo.id === "valkaria") {
      const r = await new Roll("7d6").evaluate();
      const dados = (r.dice?.[0]?.results || []).map((d) => d.result);
      this.estado.valoresRolados = [];
      this.estado.ultimosRoladosTexto = `Dados Valkaria (base 8 + 7d6): [${dados.join(", ")}] — some cada dado a um atributo (base 8) e converta pela Tabela 1-1 (máx 4).`;
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: this.actor }),
        content: `<div class="parasita-chat-card"><strong>ParasitaAleatório — Método Valkaria (8 + 7d6):</strong> [${dados.join(", ")}]</div>`,
      });
      this.estado.aplicarAtributos = true;
      this.render();
      return;
    }

    if (valores.length === 6) {
      // Não atribui automaticamente em ordem: o jogador escolhe livremente onde aplicar cada valor!
      this.estado.valoresRolados = valores;
      this.estado.alocacaoRolados = ["", "", "", "", "", ""];
      this.estado.atributos = { for: 0, des: 0, con: 0, int: 0, sab: 0, car: 0 };
      this.estado.aplicarAtributos = true;
      const valInfo = formatarResumoValidacaoAtributos(valores, metodo);
      this.estado.ultimosRoladosTexto = `Resultado (${metodo.label}): [${valores.join(", ")}] · Soma: ${valInfo.soma} (${valInfo.valida ? "Válida" : "Inválida < 6"}) — salvo na ficha para distribuir quando quiser.`;
      try {
        await this.actor?.setFlag?.(MODULE_ID, FLAG_ATRIBUTOS_ROLADOS, {
          metodoId: metodo.id,
          valores: [...valores],
          alocacao: [...this.estado.alocacaoRolados],
          atributos: { ...this.estado.atributos },
          texto: this.estado.ultimosRoladosTexto,
          soma: valInfo.soma,
          valida: valInfo.valida,
        });
      } catch {
        // Ignora erro de permissão
      }
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: this.actor }),
        content: `<div class="parasita-chat-card"><strong>ParasitaAleatório — Atributos (${this.actor.name}):</strong><br>${detalheChat}<br><span>${valInfo.selo}</span></div>`,
      });
      this.render();
    }
  }

  static async _onRolarDonsDuende() {
    const roll = await new Roll("2d6").evaluate();
    const dados = roll.dice?.[0]?.results?.map((r) => r.result) || [1, 2];
    const atr1 = ATRIBUTOS_2D6_DUENDE[(dados[0] || 1) - 1] || "Força";
    const atr2 = ATRIBUTOS_2D6_DUENDE[(dados[1] || 2) - 1] || "Destreza";
    const avisoIgual = atr1 === atr2 ? " (iguais — re-role ou escolha outro se não for Natureza Animal)" : "";
    this.estado.donsDuendeRolagem = `2d6 = [${dados.join(", ")}] → +1 ${atr1}, +1 ${atr2}${avisoIgual}`;
    this.render();
  }

  static async _onLimparFicha() {
    const temHist = Boolean(
      typeof this.actor.getFlag === "function" && this.actor.getFlag(MODULE_ID, FLAG_HISTORICO)
    );
    const botoes = [];
    if (temHist) {
      botoes.push({
        action: "parasita",
        label: "Apenas Parasita",
        icon: "fa-solid fa-broom",
        default: true,
      });
    }
    botoes.push({
      action: "completo",
      label: "Zerar Ficha Completa (Reset Nv 0)",
      icon: "fa-solid fa-trash-can",
    });
    botoes.push({
      action: "cancelar",
      label: "Cancelar",
      icon: "fa-solid fa-xmark",
    });

    const escolha = await abrirDialogoParasita({
      tipo: "wait",
      classes: ["parasita-limpar-dialog"],
      title: `Limpar Ficha — ${this.actor.name}`,
      width: 540,
      content: `
        <p>Escolha o tipo de limpeza para <strong>${this.actor.name}</strong>:</p>
        <ul>
          ${temHist ? "<li><strong>Apenas Parasita:</strong> remove somente itens, perícias e campos aplicados pelo ParasitaAleatório.</li>" : ""}
          <li><strong>Zerar Ficha Completa (Reset Nv 0):</strong> remove <em>todos</em> os itens, poderes, magias, classes e raças da ficha (inclusive anteriores ao Parasita), zera atributos, perícias e Tibares.</li>
        </ul>
      `,
      buttons: botoes,
      rejectClose: false,
    });

    if (escolha === "parasita") {
      const ok = await limparAlteracoesParasita(this.actor);
      if (ok) {
        this.estado.abaAtiva = "criacao";
        this.estado.passoAtual = 1;
        this.render();
      }
    } else if (escolha === "completo") {
      await zerarFichaCompleta(this.actor);
      this.estado.abaAtiva = "criacao";
      this.estado.passoAtual = 1;
      this.render();
    }
  }

  static async _onRolarNomeWizard() {
    const cat = this._catalogoNomes || (await carregarCatalogoNomes());
    this._catalogoNomes = cat;
    const res = rolarNomePersonagem(cat, {
      racaId: this.estado.tabelaNomeRaca,
      fonte: this.estado.fonteNome,
      genero: this.estado.generoNome,
    });
    this.estado.nomePersonagem = res.nome;
    this.estado.ultimoNomeRoladoInfo = res.detalhes;
    this.render();
  }

  static async _onAplicarNomeWizard() {
    const input = this.element?.querySelector('input[name="nomePersonagem"]');
    if (input) this.estado.nomePersonagem = input.value;
    const novoNome = String(this.estado.nomePersonagem || "").trim();
    if (!novoNome) {
      ui.notifications.warn("Digite ou role um nome antes de aplicar.");
      return;
    }
    await this.actor.update({
      name: novoNome,
      "prototypeToken.name": novoNome,
    });
    ui.notifications.info(`Nome atualizado para "${novoNome}"!`);
    this.render();
  }

  static async _onRolarTabelaExtraWizard(_event, target) {
    const tabId = target.dataset.tabela;
    if (!tabId) return;
    const cat = this._catalogoNomes || (await carregarCatalogoNomes());
    this._catalogoNomes = cat;
    const res = rolarTabelaExtra(cat, tabId);
    const mapaCampo = {
      aparencia: "aparencia",
      trejeitos: "trejeito",
      objetivos: "objetivo",
      montarias_mascotes: "montaria",
      guildas_bandos: "guilda",
    };
    const campo = mapaCampo[tabId];
    if (campo) {
      this.estado.tracosRolados[campo] = `${res.valor} (1d100=${res.rolagem})`;
    }
    this.render();
  }

  static async _onRolarPerfilCompletoWizard() {
    const cat = this._catalogoNomes || (await carregarCatalogoNomes());
    this._catalogoNomes = cat;
    const p = rolarPerfilCompleto(cat, {
      racaId: this.estado.tabelaNomeRaca,
      fonte: this.estado.fonteNome,
      genero: this.estado.generoNome,
    });
    this.estado.nomePersonagem = p.nome.nome;
    this.estado.ultimoNomeRoladoInfo = p.nome.detalhes;
    this.estado.tracosRolados.aparencia = `${p.aparencia.valor} (1d100=${p.aparencia.rolagem})`;
    this.estado.tracosRolados.trejeito = `${p.trejeito.valor} (1d100=${p.trejeito.rolagem})`;
    this.estado.tracosRolados.objetivo = `${p.objetivo.valor} (1d100=${p.objetivo.rolagem})`;
    this.render();
  }

  static async _onInserirTracosBiografiaWizard() {
    const t = this.estado.tracosRolados || {};
    const linhas = [];
    if (t.aparencia) linhas.push(`<p><strong>Aparência:</strong> ${t.aparencia}</p>`);
    if (t.trejeito) linhas.push(`<p><strong>Trejeito:</strong> ${t.trejeito}</p>`);
    if (t.objetivo) linhas.push(`<p><strong>Objetivo:</strong> ${t.objetivo}</p>`);
    if (t.montaria) linhas.push(`<p><strong>Montaria/Mascote:</strong> ${t.montaria}</p>`);
    if (t.guilda) linhas.push(`<p><strong>Guilda/Bando:</strong> ${t.guilda}</p>`);
    if (!linhas.length) {
      ui.notifications.warn("Role ao menos uma tabela extra antes de inserir na biografia.");
      return;
    }
    const atual = String(this.actor.system?.detalhes?.biography?.value || "");
    await this.actor.update({
      "system.detalhes.biography.value": `${atual}${linhas.join("")}`,
    });
    ui.notifications.info("Traços rolados inseridos na biografia da ficha!");
  }

  static async _onAplicarCriacao() {
    if (this._processando) return;
    this._processando = true;
    try {
      const novoNome = String(this.estado.nomePersonagem || "").trim();
      if (novoNome && novoNome !== this.actor.name) {
        await this.actor.update({ name: novoNome, "prototypeToken.name": novoNome });
      }
      await aplicarCriacaoNivel1(this.actor, this.estado);
      this.close();
    } catch (err) {
      console.error("ParasitaAleatório: erro ao aplicar criação:", err);
      ui.notifications.error(`Erro ao aplicar criação: ${err.message || err}`);
    } finally {
      this._processando = false;
    }
  }

  static async _onAplicarSubida() {
    if (this._processando) return;
    this._processando = true;
    try {
      await aplicarSubidaDeNivel(this.actor, {
        modo: this.estado.modoSubida,
        classeItemId: this.estado.classeItemId,
        novaClasseUuid: this.estado.novaClasseUuid,
        niveisASubir: this.estado.niveisASubir,
        distincaoUuid: this.estado.distincaoUuid,
        almaLivreClasse: this.estado.almaLivreClasse,
        escolhasClasseSubida: this.estado.escolhasClasseSubida,
        magiasSubidaUuids: this.estado.magiasSubidaUuids,
        poderesEscolhidosUuids: this.estado.poderesEscolhidosUuids,
      });
      this.close();
    } catch (err) {
      console.error("ParasitaAleatório: erro ao aplicar subida de nível:", err);
      ui.notifications.error(`Erro ao aplicar subida de nível: ${err.message || err}`);
    } finally {
      this._processando = false;
    }
  }
}
