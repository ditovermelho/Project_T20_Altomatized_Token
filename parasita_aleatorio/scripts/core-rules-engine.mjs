/**
 * ParasitaAleatório — Motor de Regras Core T20 (Cobertura das 11 Lacunas dos Livros Core)
 *
 * Funções puras (100% testáveis em Node.js) cobrindo:
 * 1. Testes Estendidos (T20 p. 222)
 * 2. Fabricação / Ofício & Alquimia (T20 p. 121 / p. 164)
 * 3. Doenças, Venenos & Dano de Atributo (T20 p. 318)
 * 4. Viagem, Terreno Difícil, Clima & Ritmo de Marcha (T20 p. 266)
 * 5. Manobras de Combate & Modificadores Táticos (T20 p. 234 / p. 239)
 * 6. Veículos & Combate Montado/Naval (T20 p. 268)
 * 7. Adaptação de Criaturas / Templates (Ameaças p. 388)
 * 8. Regras de Chefes Finais (Bestiário p. 179)
 * 9. Turno Completo de Domínio & Guerra em Massa (Heróis p. 323–327)
 * 10. Tabelas de Efeitos Críticos & Falhas Críticas (Heróis p. 299–301)
 * 11. Obrigações & Restrições das 20 Divindades Maiores (T20 p. 96 / Deuses)
 */

// 1. TESTES ESTENDIDOS (T20 p. 222)
export function criarEstadoTesteEstendido(complexidade = "complexo", cd = 15) {
  const mapa = { simples: 3, complexo: 5, muito_complexo: 7 };
  return {
    complexidade,
    cd: Number(cd || 15),
    metaSucessos: mapa[complexidade] || 5,
    maxFalhas: 3,
    sucessos: 0,
    falhas: 0,
    bonusAjuda: 0,
    status: "em_andamento", // em_andamento | sucesso | falha
  };
}

export function registrarTesteEstendido(estado, resultadoTotal) {
  const prox = { ...estado };
  if (prox.status !== "em_andamento") return prox;
  const total = Number(resultadoTotal || 0) + Number(prox.bonusAjuda || 0);
  prox.bonusAjuda = 0;
  if (total >= prox.cd) {
    prox.sucessos += total >= prox.cd + 10 ? 2 : 1;
  } else {
    prox.falhas += 1;
  }
  if (prox.sucessos >= prox.metaSucessos) prox.status = "sucesso";
  else if (prox.falhas >= prox.maxFalhas) prox.status = "falha";
  return prox;
}

// 2. FABRICAÇÃO / OFÍCIO & ALQUIMIA (T20 p. 121)
export function calcularFabricacaoT20({ precoItem = 100, categoria = "comum", qtdMelhorias = 0, acelerar = false } = {}) {
  const preco = Math.max(0, Number(precoItem || 0));
  const custoMaterias = Math.round((preco / 3) * 100) / 100;
  const cdsBase = { comum: 15, superior: 20, alquimico: 20, complexo: 25, magico: 30 };
  const cdBase = cdsBase[categoria] || 15;
  const cd = cdBase + Number(qtdMelhorias || 0) * 5 + (acelerar ? 5 : 0);

  let tempoTexto = "1 dia";
  if (preco <= 10) tempoTexto = acelerar ? "1 hora" : "1 dia";
  else if (preco <= 100) tempoTexto = acelerar ? "1 dia" : "1 semana";
  else if (preco <= 1000) tempoTexto = acelerar ? "1 semana" : "1 mês";
  else tempoTexto = acelerar ? "1 mês" : "3 meses";

  return { preco, custoMaterias, cd, tempoTexto, acelerar: Boolean(acelerar) };
}

// 3. DOENÇAS & VENENOS (T20 p. 318)
export const CATALOGO_DOENCAS_VENENOS = [
  { id: "peconha_comum", tipo: "Veneno", nome: "Peçonha Comum", cd: 15, efeito: "1d12 pontos de dano de veneno (Fort reduz à metade)." },
  { id: "peconha_concentrada", tipo: "Veneno", nome: "Peçonha Concentrada", cd: 20, efeito: "1d12 de veneno por rodada durante 3 rodadas (Fort reduz para 1 rodada)." },
  { id: "beladona", tipo: "Veneno", nome: "Beladona", cd: 20, efeito: "Paralisado por 3 rodadas (Fort evita)." },
  { id: "bruma_sonolenta", tipo: "Veneno", nome: "Bruma Sonolenta", cd: 15, efeito: "Inconsciente (Fort reduz para enjoado por 1 rodada)." },
  { id: "febre_esgoto", tipo: "Doença", nome: "Febre do Esgoto", cd: 15, efeito: "Diária: Fatigado; 2ª falha: Exausto; 3ª falha: –1 em For/Des/Con até curar." },
  { id: "praga_coral", tipo: "Doença", nome: "Praga Coral", cd: 20, efeito: "Diária: Enjoado; 2ª falha: Fraco e 1d6 dano não recuperável; exige 2 sucessos seguidos." },
  { id: "corrupcao_tormenta", tipo: "Doença", nome: "Corrupção da Tormenta", cd: 25, efeito: "Diária: –1 em Carisma (cumulativo); ao chegar a –5, torna-se lefeu." },
  { id: "coriza_e_espirros", tipo: "Doença", nome: "Coriza e Espirros (Fadas — Deuses p. 289)", cd: 20, efeito: "Ao fim da 1ª cena interagindo com criaturas feéricas: Fortitude CD 20 ou contrai Febre do Riso (T20 p. 318) ou Rinite Feérica (Ameaças p. 360)." },
];

export function resolverTesteDoencaVeneno(itemId, rolagemFortitude) {
  const item = CATALOGO_DOENCAS_VENENOS.find((x) => x.id === itemId) || CATALOGO_DOENCAS_VENENOS[0];
  const passou = Number(rolagemFortitude || 0) >= item.cd;
  return {
    ...item,
    rolagem: Number(rolagemFortitude || 0),
    passou,
    resumo: passou
      ? `✅ Passou em Fortitude (${rolagemFortitude} vs CD ${item.cd}) contra ${item.nome}!`
      : `⚠️ Falhou em Fortitude (${rolagemFortitude} vs CD ${item.cd}) contra ${item.nome}: ${item.efeito}`,
  };
}

// 4. VIAGEM, TERRENO & RITMO DE MARCHA (T20 p. 266)
export function calcularViagemT20({ deslocamentoM = 9, ritmo = "normal", terreno = "estrada", dias = 1, viajantes = 4 } = {}) {
  const multRitmo = { cauteloso: 0.75, normal: 1.0, forcado: 1.25 }[ritmo] ?? 1.0;
  const multTerreno = { estrada: 1.0, planicie: 0.75, floresta: 0.5, montanha: 0.33, pantano: 0.33 }[terreno] ?? 1.0;
  const cdPerder = { estrada: 0, planicie: 15, floresta: 20, montanha: 20, pantano: 25 }[terreno] ?? 15;
  // Em T20, deslocamento 9m = ~36 km/dia em marcha normal em estrada (4 km por metro de deslocamento)
  const kmPorDia = Math.max(1, Math.round(Number(deslocamentoM || 9) * 4 * multRitmo * multTerreno));
  const kmTotal = kmPorDia * Math.max(1, Number(dias || 1));
  const racoesNecessarias = Math.max(1, Number(viajantes || 1)) * Math.max(1, Number(dias || 1));
  const avisoForcado = ritmo === "forcado" ? "Marcha Forçada: teste de Fortitude (CD 15 + 1/hora extra) ou fica Fatigado." : "";
  return { kmPorDia, kmTotal, cdPerder, racoesNecessarias, avisoForcado };
}

// 5. MANOBRAS DE COMBATE & MODIFICADORES TÁTICOS (T20 p. 234 & p. 239)
export const MANOBRAS_COMBATE_T20 = [
  { id: "agarrar", nome: "Agarrar", regra: "Teste oposto de Luta (alvo fica desprevenido e imóvel; você sofre –2 ataques e só usa arma leve)." },
  { id: "derrubar", nome: "Derrubar", regra: "Teste oposto de Luta (alvo fica Caído; se vencer por 5+, empurra 1,5m)." },
  { id: "desarmar", nome: "Desarmar", regra: "Teste oposto de Luta (+4 p/ arma 2 mãos). Alvo derruba o item no chão (ou 1d4+1 quadrados se vencer por 5+)." },
  { id: "empurrar", nome: "Empurrar", regra: "Teste oposto de Luta. Empurra alvo 1,5m (+1,5m a cada 5 pontos de diferença)." },
  { id: "quebrar", nome: "Quebrar", regra: "Teste oposto de Luta; se vencer, causa dano direto no objeto/arma (reduzido pela RD do material)." },
  { id: "atropelar", nome: "Atropelar", regra: "Ação completa durante investida: Atletismo/Luta oposto; se vencer, derruba o alvo e continua movendo." },
  { id: "investida", nome: "Investida", regra: "Ação completa: move até 2× deslocamento em linha reta, +2 no ataque, –2 na Defesa até o próximo turno." },
  { id: "fintar", nome: "Fintar", regra: "Ação padrão: Enganação oposto a Reflexos ou Intuição; alvo fica Desprevenido contra seu próximo ataque." },
];

export const MODIFICADORES_TATICOS_T20 = [
  { id: "flanquear", nome: "Flanquear", efeito: "+2 em testes de ataque corpo a corpo contra alvo entre você e um aliado." },
  { id: "cobertura_leve", nome: "Cobertura Leve", efeito: "+5 na Defesa contra ataques à distância e corpo a corpo através do obstáculo." },
  { id: "cobertura_total", nome: "Cobertura Total", efeito: "Alvo não pode ser atacado diretamente nem escolhido por efeitos que exigem linha de efeito." },
  { id: "camuflagem_leve", nome: "Camuflagem Leve", efeito: "20% de chance de falha (1–2 em 1d10) em ataques contra o alvo." },
  { id: "camuflagem_total", nome: "Camuflagem Total", efeito: "50% de chance de falha (1–5 em 1d10) em ataques contra o alvo." },
  { id: "terreno_elevado", nome: "Terreno Elevado", efeito: "+2 em testes de ataque corpo a corpo contra alvos em nível inferior." },
];

// 6. VEÍCULOS (T20 p. 268)
export const VEICULOS_T20 = [
  { id: "carroca", nome: "Carroça", pv: 50, rd: 5, deslocamento: "Tração animal", pericia: "Cavalgar", ocupantes: "4 + carga" },
  { id: "carruagem", nome: "Carruagem", pv: 80, rd: 5, deslocamento: "Tração animal", pericia: "Cavalgar", ocupantes: "6 (cobertura leve)" },
  { id: "barco", nome: "Barco / Veleiro", pv: 150, rd: 10, deslocamento: "12m (água)", pericia: "Pilotagem", ocupantes: "10" },
  { id: "galeao", nome: "Galeão", pv: 500, rd: 15, deslocamento: "15m (água)", pericia: "Pilotagem", ocupantes: "100 + canhões" },
  { id: "balao_goblin", nome: "Balão Goblin", pv: 100, rd: 5, deslocamento: "12m (voo)", pericia: "Pilotagem", ocupantes: "4 (instável)" },
  { id: "dirigivel", nome: "Dirigível", pv: 350, rd: 10, deslocamento: "18m (voo)", pericia: "Pilotagem", ocupantes: "40" },
];

// 7. TEMPLATES DE CRIATURA (Ameaças de Arton, p. 388)
export const TEMPLATES_CRIATURA_T20 = [
  { id: "ameacador", nome: "Ameaçador (+1 ND)", deltaNd: 1, deltaDef: 2, deltaAtq: 2, multPv: 1.25, resumo: "+1 ND, +25% PV, +2 Defesa, +2 Ataque e +1 passo de dano." },
  { id: "gigante", nome: "Gigante (+2 ND)", deltaNd: 2, deltaDef: 2, deltaAtq: 3, multPv: 1.5, tamanhoUp: true, resumo: "+2 ND, +50% PV, +1 categoria de tamanho, +2 Defesa, +3 Ataque." },
  { id: "sombrio", nome: "Sombrio (+1 ND)", deltaNd: 1, deltaDef: 2, deltaAtq: 1, multPv: 1.15, resumo: "+1 ND, Visão no Escuro, Camuflagem em penumbra, RD 5 Trevas." },
  { id: "tormenta", nome: "Corrompido pela Tormenta (+2 ND)", deltaNd: 2, deltaDef: 3, deltaAtq: 2, multPv: 1.35, resumo: "+2 ND, subtipo Lefeu, imunidade a acertos críticos/flanquear, +3 Defesa, +35% PV." },
];

export function calcularPatchTemplateAmeaca(actor, templateId) {
  const tpl = TEMPLATES_CRIATURA_T20.find((t) => t.id === templateId) || TEMPLATES_CRIATURA_T20[0];
  const pvMax = Number(actor?.system?.attributes?.pv?.max || 30);
  const novoPv = Math.max(1, Math.round(pvMax * tpl.multPv));
  const defAtual = Number(actor?.system?.attributes?.defesa?.base ?? 10);
  const ndAtual = Number(actor?.system?.attributes?.nd || 1);
  const novoNd = String(Math.min(20, Math.max(1, Math.round(ndAtual + tpl.deltaNd))));
  return {
    tpl,
    patch: {
      name: `${actor?.name || "Ameaça"} (${tpl.nome.split(" (")[0]})`,
      "system.attributes.nd": novoNd,
      "system.attributes.pv.max": novoPv,
      "system.attributes.pv.value": novoPv,
      "system.attributes.defesa.base": defAtual + tpl.deltaDef,
    },
  };
}

// 8. CHEFES FINAIS (Bestiário de Arton, p. 179)
export function montarConfigChefeFinal(actor, acoesExtras = 2) {
  const pvMax = Number(actor?.system?.attributes?.pv?.max || 100);
  return {
    ativo: true,
    acoesExtrasPorRodada: Math.max(1, Number(acoesExtras || 2)),
    gatilhoFase2Pv: Math.floor(pvMax / 2),
    efeitoFase2: "Ao atingir 50% PV: encerra condições negativas atuais, recarrega habilidade principal e muda a arena/tática.",
  };
}

// 9. TURNO DE DOMÍNIO & GUERRA EM MASSA (Heróis de Arton, pp. 323–327)
export function executarTurnoDominio({ nivel = 1, popularidadeMod = 0, tesouroLO = 0, unidadesCount = 0, rng = Math.random } = {}) {
  const d20 = Math.floor(rng() * 20) + 1;
  const totalImpostos = d20 + Number(nivel || 1) + Number(popularidadeMod || 0);
  const ganhoLO = totalImpostos >= 25 ? nivel * 3 : totalImpostos >= 15 ? nivel * 2 : Math.max(1, nivel);
  const manutencaoUnidades = Math.max(0, Number(unidadesCount || 0));
  const saldoFinalLO = Math.max(0, Number(tesouroLO || 0) + ganhoLO - manutencaoUnidades);
  return { d20, totalImpostos, ganhoLO, manutencaoUnidades, saldoFinalLO };
}

export function resolverGuerraEmMassa({ poderAliado = 10, fortificacao = 0, poderInimigo = 10, rng = Math.random } = {}) {
  const rAli = Math.floor(rng() * 20) + 1;
  const rIni = Math.floor(rng() * 20) + 1;
  const totAli = rAli + Number(poderAliado || 0) + Number(fortificacao || 0);
  const totIni = rIni + Number(poderInimigo || 0);
  const diff = totAli - totIni;
  const resultado = diff >= 10 ? "Vitória Esmagadora" : diff >= 0 ? "Vitória" : diff >= -9 ? "Derrota" : "Derrota Catastrófica";
  return { rAli, totAli, rIni, totIni, diff, resultado };
}

// 10. EFEITOS CRÍTICOS & FALHAS CRÍTICAS (Heróis de Arton, pp. 299–301)
export const TABELA_EFEITOS_CRITICOS = [
  "Sangramento Profundo: alvo fica Sangrando (perde 1d6 PV/turno até estancar).",
  "Golpe Atordoante: alvo deve passar em Fortitude (CD 10 + 1/2 nível + atr) ou fica Atordoado por 1 rodada.",
  "Desequilíbrio Total: alvo cai Caído e sofre –2 na Defesa até se levantar.",
  "Corte na Guarda: alvo perde o bônus de escudo/aparar até o fim da próxima rodada.",
  "Fôlego Cortado: alvo fica Fatigado até o fim da cena.",
  "Impacto Devastador: +1 dado extra de dano da arma (não multiplicado).",
];

export const TABELA_FALHAS_CRITICAS = [
  "Tropeço: você cai Caído e termina seu movimento imediatamente.",
  "Arma Escorregadia: você derruba sua arma em um quadrado adjacente aleatório.",
  "Guarda Aberta: você fica Desprevenido até o início do seu próximo turno.",
  "Esforço Excessivo: você fica Fatigado por 1d4 rodadas.",
  "Fogo Amigo / Ricochete: seu ataque acerta um aliado adjacente (ou a si mesmo) causando metade do dano.",
  "Equipamento Danificado: a arma/item usado sofre dano e impõe –2 em ataques até ser reparado.",
];

export function rolarEfeitoCritico(rng = Math.random) {
  const idx = Math.floor(rng() * TABELA_EFEITOS_CRITICOS.length);
  return { rolagem: idx + 1, efeito: TABELA_EFEITOS_CRITICOS[idx] };
}

export function rolarFalhaCritica(rng = Math.random) {
  const idx = Math.floor(rng() * TABELA_FALHAS_CRITICAS.length);
  return { rolagem: idx + 1, efeito: TABELA_FALHAS_CRITICAS[idx] };
}

// 11. OBRIGAÇÕES & RESTRIÇÕES DAS 20 DIVINDADES MAIORES (T20 p. 96)
export const OBRIGACOES_DIVINDADES_T20 = {
  aharadak: "Deve fazer um teste de Vontade (CD 15) sempre que encontrar um não-devoto em situação de vulnerabilidade ou agir com compaixão; nunca recusar um favor à Tormenta.",
  allihanna: "Não pode usar armaduras ou escudos de metal; deve descansar ao relento sempre que possível.",
  arsenal: "Nunca pode ser derrotado em combate ou desafio sem buscar revanche; proibido recuar sem estratégia de vitória.",
  azgher: "Deve manter o rosto sempre coberto (máscara, capuz ou elmo) e doar 20% de todo tesouro obtido à igreja do Sol.",
  hyninn: "Deve cometer um pequeno furto ou trapaça por semana e nunca recusar um desafio de esperteza.",
  kallyadranoch: "Deve oferecer tesouros em oferenda ao subir de nível e demonstrar superioridade diante de criaturas inferiores.",
  khalmyr: "Não pode usar itens mágicos criados por devotos de outros deuses (exceto se purificados) e deve cumprir sempre a lei e sua palavra.",
  lena: "Proibido causar dano letal a seres vivos (pode usar dano não-letal); apenas mulheres podem ser devotas.",
  lin_wu: "Deve seguir o código de honra (nunca atacar pelas costas, usar venenos ou mentir); penalidade severa por desonra.",
  marah: "Proibido causar dano letal ou realizar ações violentas (exceto defesa pessoal estrita ou magia não-ofensiva).",
  megalokk: "Proibido recuar de combate ou fazer testes de Diplomacia (exceto Intimidação); deve caçar presas dignas.",
  nimb: "No início de cada cena de ação, rola 1d6: em 1, fica Confuso por 1 rodada; não pode planejar rigidamente.",
  oceano: "Não pode usar armas perfurantes/cortantes pesadas fora d'água (apenas tridente, arpão, rede, azagaia) e deve retornar ao mar regularmente.",
  sszzaas: "Deve realizar um ato de traição, intriga ou envenenamento relevante regularmente; manter segredo absoluto sobre sua devoção.",
  tanna_toh: "Proibido mentir ou recusar responder uma pergunta direta sobre conhecimento que possua.",
  tenebra: "Deve evitar exposição direta à luz solar (sofre –1 em testes sob sol pleno sem proteção) e proteger mortos-vivos inteligentes.",
  thwor: "Nunca pode recuar diante de um inimigo mais forte e deve honrar o Mundo Como Deve Ser.",
  thyatis: "Proibido matar criaturas inteligentes (deve aplicar dano não-letal quando possível) e oferecer segundas chances.",
  valkaria: "Proibido permanecer mais de 2d10+10 dias no mesmo assentamento; nunca recusar uma aventura ou desafio novo.",
  wynna: "Proibido matar criaturas mágicas (fadas, dragões, elementais, etc.) e deve aceitar pedidos de ajuda de conjuradores.",
};

export function obterObrigacaoDivindade(nomeDivindade) {
  const norm = String(nomeDivindade || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, "_")
    .replace(/^_|_$/g, "");
  for (const [chave, texto] of Object.entries(OBRIGACOES_DIVINDADES_T20)) {
    if (norm.includes(chave)) return { divindade: nomeDivindade, obrigacao: texto };
  }
  return null;
}
