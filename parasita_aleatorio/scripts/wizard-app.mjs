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
  filtrarMagiasParaClasse,
  filtrarPoderesElegiveisSubida,
  normalizarNome,
  parsearPericiasInatasClasse,
  resolverEscolhasClasseNoIntervalo,
  resolverMagiasConcedidasRaca,
  resolverOpcoesGrupoRaca,
  resolverPoderesAutomaticosRaca,
} from "./catalog-loader.mjs";
import {
  ATRIBUTOS_CHAVES,
  FAIXAS_ETARIAS,
  METODOS_ATRIBUTOS,
  calcularCustoPontosAtributos,
  converterRolagemParaAtributo,
  lerRegrasOpcionais,
} from "./regras-opcionais.mjs";

const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;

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

export class ParasitaWizardApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "parasita-aleatorio-wizard",
    classes: ["parasita-aleatorio"],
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
      aplicarCriacao: ParasitaWizardApp._onAplicarCriacao,
      aplicarSubida: ParasitaWizardApp._onAplicarSubida,
    },
  };

  static PARTS = {
    body: {
      template: "modules/t20-extras/parasita_aleatorio/templates/wizard.hbs",
    },
  };

  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
    const classesAtuais = actor.items.filter((i) => i.type === "classe");
    const regrasAtivas = lerRegrasOpcionais();

    this.estado = {
      abaAtiva: classesAtuais.length > 0 ? "subir" : "criacao",
      modoGuiado: true,
      passoAtual: 1,
      // Passo 1: Definindo seus Atributos
      aplicarAtributos: false,
      metodoAtributos: regrasAtivas.geracaoAtributos || "pontos_10",
      atributos: { for: 0, des: 0, con: 0, int: 0, sab: 0, car: 0 },
      valoresRolados: [],
      alocacaoRolados: ["", "", "", "", "", ""],
      ultimosRoladosTexto: "",
      // Regras opcionais de personagem
      faixaEtariaId: "jovem",
      complicacaoUuid: "",
      poderExtraComplicacaoUuid: "",
      objetivoHeroicoUuid: "",
      papelGrupoUuid: "",
      // Criação Nível 1
      racaUuid: "",
      racaEspecialEscolhas: {},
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
      categoriaDivindade: "maior",
      divindade: actor.system?.detalhes?.divindade || "",
      poderesDivindade: [],
      // Equipamento Inicial (Passo 6)
      incluirEquipamentoInicial: true,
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
    };
  }

  /** @override */
  async _prepareContext(_options) {
    const [catalogos, indices] = await Promise.all([
      carregarCatalogos(),
      carregarIndicesCompendios(),
    ]);
    const regras = lerRegrasOpcionais();

    // Métodos de Atributos disponíveis (sempre inclui Pontos 10, Rolagem Padrão 4d6kh3 e Épica Simplificada 1d6-2,
    // mais a regra opcional configurada na campanha ou todos se liberado pelo Mestre)
    const metodosDisponiveis = METODOS_ATRIBUTOS.filter(
      (m) => !m.opcional || regras.liberarTodosMetodosAtributos || m.id === regras.geracaoAtributos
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

    // Raça selecionada -> Raça Especial + Golem Base vs Expandido + Chassi Mashin + Magias Raciais
    const racaSelecionadaEntry = racas.find((r) => r.uuid === this.estado.racaUuid) || null;
    const nomeRacaAtiva = racaSelecionadaEntry?.name || this.actor.system?.detalhes?.raca || "";
    const racaEspecialRaw = buscarRacaEspecial(catalogos, nomeRacaAtiva);

    let racaEspecialInfo = null;
    if (racaEspecialRaw) {
      const ehBaseSemExtras =
        Boolean(racaEspecialRaw.grupos_somente_extras) &&
        racaSelecionadaEntry?.origem === "Base";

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

            return {
              ...g,
              ehSelect,
              travadoPorChassi,
              avisoTravado,
              selecionado: ehSelect ? (typeof selAtual === "string" ? selAtual : "") : "",
              opcoes: opcoesRaw.map((op) => ({
                ...op,
                selected: ehSelect && selAtual === op.uuid,
                checked: !ehSelect && Array.isArray(selAtual) && selAtual.includes(op.uuid),
              })),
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
      const magiasOpcoes = racaEspecialRaw.magias_concedidas
        ? resolverMagiasConcedidasRaca(racaEspecialRaw, magiasIdx).map((m) => ({
            ...m,
            checked: this.estado.magiasRaciaisUuids.includes(m.uuid),
          }))
        : [];

      racaEspecialInfo = {
        ...racaEspecialRaw,
        ehBaseSemExtras,
        grupos,
        mashinInfo,
        poderesAuto,
        temMagias: Boolean(racaEspecialRaw.magias_concedidas),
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

      origemSel = {
        ...origemRaw,
        ehBasica: origemRaw.escolhas_beneficio > 1,
        ehDuploFeerico,
        duploFeericoInfo,
        periciasMarcadas: (origemRaw.pericias || []).map((p) => ({
          nome: p,
          checked: this.estado.periciasOrigem.includes(p),
        })),
        poderesMarcados: poderesFixos.map((p) => ({
          nome: p,
          checked: this.estado.poderesOrigem.includes(p),
        })),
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
          opcionais: opcionaisFiltradas.map((s) => ({
            sigla: s,
            nome: MAPA_SIGLA_PARA_NOME[s] || s,
            checked: this.estado.periciasOpcionais.includes(s),
          })),
          qtdEscolhas: perInfo.qtdEscolhas,
          proficienciasTexto: catClasse?.proficiencias?.texto || "Nenhuma.",
          habilidadesNv1: catClasse?.habilidades_por_nivel?.["1"] || [],
          escolhasClasseNv1,
          magiasCriacaoInfo,
        };
      }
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

    const distSel = marcasDistincao.find((m) => m.uuid === this.estado.distincaoUuid) || null;
    const poderesElegiveis = filtrarPoderesElegiveisSubida(
      poderesCompendio,
      this.actor,
      catalogos,
      distSel,
      { almaLivreClasse: mostrarAlmaLivre ? this.estado.almaLivreClasse : "" }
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
      poderesGerais,
      origens: catalogos.origens,
      origemSel,
      classesCompendio,
      classeCriacaoInfo,
      listaDivindadesAtual,
      divSel: divSel
        ? {
            ...divSel,
            poderesMarcados: (divSel.poderes_concedidos || []).map((p) => ({
              nome: p,
              checked: this.estado.poderesDivindade.includes(p),
            })),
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
    };
  }

  /** @override */
  _onRender(context, options) {
    super._onRender(context, options);
    const root = this.element;
    if (!root) return;

    // Pesquisa instantânea + filtros de Escola e Círculo (sem perder foco nem re-renderizar)
    const aplicarFiltrosLista = (targetSel) => {
      const alvo = root.querySelector(targetSel);
      if (!alvo) return;
      const searchEl = root.querySelector(`input.parasita-search[data-filter-target='${targetSel}']`);
      const escolaEl = root.querySelector(`select.parasita-filter-escola[data-filter-target='${targetSel}']`);
      const circuloEl = root.querySelector(`select.parasita-filter-circulo[data-filter-target='${targetSel}']`);

      const termo = normalizarNome(searchEl?.value || "");
      const escFiltro = normalizarNome(escolaEl?.value || "");
      const circFiltro = String(circuloEl?.value || "");

      if (alvo.tagName === "SELECT") {
        for (const opt of alvo.options) {
          if (!opt.value) {
            opt.hidden = false;
            continue;
          }
          opt.hidden = Boolean(termo) && !normalizarNome(opt.textContent).includes(termo);
        }
      } else {
        alvo.querySelectorAll("[data-filter-item]").forEach((itemEl) => {
          const matchTexto = !termo || normalizarNome(itemEl.textContent).includes(termo);
          const itemEsc = normalizarNome(itemEl.dataset.escola || "");
          const matchEsc =
            !escFiltro ||
            (itemEsc &&
              (itemEsc === escFiltro ||
                itemEsc.startsWith(escFiltro.slice(0, 4)) ||
                escFiltro.startsWith(itemEsc.slice(0, 4))));
          const itemCirc = String(itemEl.dataset.circulo || "");
          const matchCirc = !circFiltro || itemCirc === circFiltro;
          itemEl.style.display = matchTexto && matchEsc && matchCirc ? "" : "none";
        });
      }
    };

    root.querySelectorAll("input.parasita-search").forEach((searchEl) => {
      searchEl.addEventListener("input", () => {
        if (searchEl.dataset.filterTarget) aplicarFiltrosLista(searchEl.dataset.filterTarget);
      });
    });
    root.querySelectorAll("select.parasita-filter-escola, select.parasita-filter-circulo").forEach((selEl) => {
      selEl.addEventListener("change", () => {
        if (selEl.dataset.filterTarget) aplicarFiltrosLista(selEl.dataset.filterTarget);
      });
    });

    root.querySelectorAll("select:not(.parasita-filter-escola):not(.parasita-filter-circulo), input:not(.parasita-search)").forEach((el) => {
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
          } else if (name === "periciasOpcionais") {
            this.estado.periciasOpcionais = Array.from(
              root.querySelectorAll('input[name="periciasOpcionais"]:checked')
            ).map((i) => i.value);
          } else if (name === "periciasOrigem") {
            this.estado.periciasOrigem = Array.from(
              root.querySelectorAll('input[name="periciasOrigem"]:checked')
            ).map((i) => i.value);
          } else if (name === "poderesOrigem") {
            this.estado.poderesOrigem = Array.from(
              root.querySelectorAll('input[name="poderesOrigem"]:checked')
            ).map((i) => i.value);
          } else if (name === "poderesDivindade") {
            this.estado.poderesDivindade = Array.from(
              root.querySelectorAll('input[name="poderesDivindade"]:checked')
            ).map((i) => i.value);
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

  static _onZerarAtributos() {
    this.estado.atributos = { for: 0, des: 0, con: 0, int: 0, sab: 0, car: 0 };
    this.estado.valoresRolados = [];
    this.estado.alocacaoRolados = ["", "", "", "", "", ""];
    this.estado.ultimosRoladosTexto = "";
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

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: this.actor }),
      content: `<div class="parasita-chat-card"><strong>ParasitaAleatório — Re-rolagem do menor valor (${metodo.label}):</strong> ${antigo} → <strong>${novoVal}</strong> (novo conjunto: [${this.estado.valoresRolados.join(", ")}])</div>`,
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
      detalheChat = `Valores fixos (${metodo.label}): <strong>${valores.join(", ")}</strong>`;
    } else if (metodo.id === "rolagem_padrao") {
      const partes = [];
      for (let i = 0; i < 6; i++) {
        const r = await new Roll("floor(((4d6kh3)-10)/2)").evaluate();
        valores.push(r.total);
        partes.push(r.total);
      }
      detalheChat = `Rolagem Padrão (<code>4d6kh3 → Tabela 1-1</code>): <strong>[${partes.join(", ")}]</strong>`;
    } else if (metodo.id === "rolagem_epica_simplificada") {
      const partes = [];
      for (let i = 0; i < 6; i++) {
        const r = await new Roll("1d6-2").evaluate();
        valores.push(r.total);
        partes.push(r.total);
      }
      detalheChat = `Rolagem Épica Simplificada (<code>1d6-2</code>): <strong>[${partes.join(", ")}]</strong>`;
    } else if (metodo.id === "classica" || metodo.id === "epica") {
      const brutos = [];
      for (let i = 0; i < 6; i++) {
        const r = await new Roll(metodo.formula).evaluate();
        brutos.push(r.total);
        valores.push(converterRolagemParaAtributo(r.total, false));
      }
      detalheChat = `${metodo.label} (<code>${metodo.formula}</code> → [${brutos.join(", ")}]): <strong>[${valores.join(", ")}]</strong>`;
    } else if (metodo.id === "nimb") {
      const r = await new Roll("7d20kh6").evaluate();
      const dados = (r.dice?.[0]?.results || []).filter((d) => d.active).map((d) => d.result);
      valores = dados.slice(0, 6).map((v) => converterRolagemParaAtributo(v, true));
      detalheChat = `Método Nimb (<code>7d20kh6</code> → [${dados.join(", ")}]): <strong>[${valores.join(", ")}]</strong>`;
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
      this.estado.ultimosRoladosTexto = `Resultado (${metodo.label}): [${valores.join(", ")}] — escolha abaixo em qual atributo aplicar cada valor.`;
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: this.actor }),
        content: `<div class="parasita-chat-card"><strong>ParasitaAleatório — Atributos (${this.actor.name}):</strong> ${detalheChat}</div>`,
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

    const escolha = await DialogV2.wait({
      window: { title: `Limpar Ficha — ${this.actor.name}` },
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

  static async _onAplicarCriacao() {
    await aplicarCriacaoNivel1(this.actor, this.estado);
    this.close();
  }

  static async _onAplicarSubida() {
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
  }
}
