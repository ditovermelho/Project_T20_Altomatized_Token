/**
 * Protótipo Prático (Foundry VTT v14 — DialogV2)
 * Assistente de Personagem T20 + t20-extras (Wizard Acoplado)
 *
 * O que este protótipo demonstra NA PRÁTICA:
 * 1. Lê simultaneamente os compêndios oficiais (`tormenta20.*`) e os do seu módulo (`t20-extras.*`).
 * 2. Permite escolher Raça, Classe (ex.: MÍSTICO de t20-extras), Origem e Divindade em uma única janela.
 * 3. Lê `system.pericias.inatas` da classe escolhida e marca automaticamente as perícias obrigatórias
 *    na ficha (`system.pericias.<sigla>.treinado = true`), sem alterar a ficha oficial do sistema.
 *
 * Como acoplar no cabeçalho da ficha quando virar script do módulo `t20-extras`:
 *   Hooks.on("getHeaderControlsActorSheetV2", (sheet, controls) => {
 *     if (sheet.document?.type !== "character") return;
 *     controls.push({
 *       icon: "fa-solid fa-wand-magic-sparkles",
 *       label: "Assistente T20+",
 *       onClick: () => abrirWizardT20(sheet.document),
 *     });
 *   });
 */

(async () => {
  const DialogV2 = foundry?.applications?.api?.DialogV2;
  if (!DialogV2) {
    ui.notifications.error("Este protótipo requer Foundry VTT v12+ (DialogV2).");
    return;
  }

  // Mapa de nomes em português -> chaves internas de system.pericias no sistema tormenta20
  const MAPA_PERICIAS = {
    acrobacia: "acro",
    adestramento: "ades",
    atletismo: "atle",
    atuacao: "atua",
    cavalgar: "cava",
    conhecimento: "conh",
    cura: "cura",
    diplomacia: "dipl",
    enganacao: "enga",
    fortitude: "fort",
    furtividade: "furt",
    guerra: "guer",
    iniciativa: "inic",
    intimidacao: "inti",
    intuicao: "intu",
    investigacao: "inve",
    jogatina: "joga",
    ladinagem: "ladi",
    luta: "luta",
    misticismo: "mist",
    nobreza: "nobr",
    percepcao: "perc",
    pilotagem: "pilo",
    pontaria: "pont",
    reflexos: "refl",
    religiao: "reli",
    sobrevivencia: "sobr",
    vontade: "vont",
  };

  const DIVINDADES_T20 = [
    "",
    "Aharadak",
    "Allihanna",
    "Arsenal",
    "Azgher",
    "Hyninn",
    "Kallyadranoch",
    "Khalmyr",
    "Lena",
    "Lin-Wu",
    "Marah",
    "Megalokk",
    "Nimb",
    "Oceano",
    "Sszzaas",
    "Tanna-Toh",
    "Tenebra",
    "Thwor",
    "Thyatis",
    "Valkaria",
    "Wynna",
  ];

  function normalizarChave(texto) {
    return String(texto || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  /**
   * Extrai as perícias obrigatórias antes de ", mais N a sua escolha..." em `system.pericias.inatas`.
   * Exemplo (MÍSTICO): "Misticismo (Int) e Vontade (Sab), mais 4 a sua escolha..." -> ["mist", "vont"]
   */
  function extrairPericiasObrigatorias(textoInatas) {
    const bruto = String(textoInatas || "");
    if (!bruto) return [];
    const trechoObrigatorio = bruto.split(/,?\s*mais\s+\d+/i)[0] || bruto;
    const norm = normalizarChave(trechoObrigatorio);
    const encontradas = new Set();

    for (const [nomePericia, sigla] of Object.entries(MAPA_PERICIAS)) {
      const rx = new RegExp(`\\b${nomePericia}\\b`, "i");
      if (rx.test(norm)) {
        encontradas.add(sigla);
      }
    }
    return Array.from(encontradas);
  }

  async function coletarOpcoesCompendios(idsPacks, tipoItemEsperado) {
    const opcoes = [];
    for (const packId of idsPacks) {
      const pack = game.packs.get(packId);
      if (!pack) continue;
      const idx = await pack.getIndex({ fields: ["type"] });
      const origemLabel = packId.startsWith("t20-extras") ? "t20-extras" : "Base";
      for (const entry of idx) {
        if (tipoItemEsperado && entry.type !== tipoItemEsperado) continue;
        opcoes.push({
          uuid: entry.uuid,
          name: entry.name,
          origem: origemLabel,
        });
      }
    }
    opcoes.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    return opcoes;
  }

  // 1. Escolhe o personagem alvo (token selecionado ou lista de personagens do Mundo)
  let actor = canvas.tokens?.controlled?.[0]?.actor;
  if (!actor || actor.type !== "character") {
    const personagens = game.actors.filter((a) => a.type === "character");
    if (!personagens.length) {
      ui.notifications.warn("Nenhum personagem (type: character) encontrado no Mundo.");
      return;
    }
    actor = personagens[0];
  }

  // 2. Indexa simultaneamente compêndios oficiais (tormenta20) + t20-extras
  const [racas, classes] = await Promise.all([
    coletarOpcoesCompendios(["tormenta20.racas", "t20-extras.raca-extras"], "race"),
    coletarOpcoesCompendios(["tormenta20.classes", "t20-extras.classe-extras"], "classe"),
  ]);

  const personagensMundo = game.actors.filter((a) => a.type === "character");
  const optPersonagens = personagensMundo
    .map((a) => `<option value="${a.id}" ${a.id === actor.id ? "selected" : ""}>${a.name}</option>`)
    .join("");
  const optRacas =
    `<option value="">(Manter atual: ${actor.system?.detalhes?.raca || "nenhuma"})</option>` +
    racas.map((r) => `<option value="${r.uuid}">${r.name} [${r.origem}]</option>`).join("");
  const optClasses =
    `<option value="">(Não adicionar classe)</option>` +
    classes.map((c) => `<option value="${c.uuid}">${c.name} [${c.origem}]</option>`).join("");
  const divAtual = actor.system?.detalhes?.divindade || "";
  const optDivindades = DIVINDADES_T20.map(
    (d) => `<option value="${d}" ${d === divAtual ? "selected" : ""}>${d || "(Sem Divindade)"}</option>`
  ).join("");

  const content = `
    <form class="t20-wizard-demo">
      <p style="margin-bottom:8px;">
        <strong>Assistente T20 + t20-extras:</strong> unifica compêndios oficiais e extras direto na ficha padrão.
      </p>
      <div class="form-group">
        <label><strong>Personagem:</strong></label>
        <select name="actorId">${optPersonagens}</select>
      </div>
      <div class="form-group">
        <label><strong>Raça (Base + t20-extras):</strong></label>
        <select name="racaUuid">${optRacas}</select>
      </div>
      <div class="form-group">
        <label><strong>Classe (Base + t20-extras):</strong></label>
        <select name="classeUuid">${optClasses}</select>
      </div>
      <div class="form-group">
        <label><strong>Origem:</strong></label>
        <input type="text" name="origem" value="${actor.system?.detalhes?.origem || ""}" placeholder="Ex.: Anão de Armas Doherimm" />
      </div>
      <div class="form-group">
        <label><strong>Divindade:</strong></label>
        <select name="divindade">${optDivindades}</select>
      </div>
      <div class="form-group">
        <label style="display:flex; align-items:center; gap:6px;">
          <input type="checkbox" name="marcarPericias" checked />
          Marcar automaticamente perícias obrigatórias da classe selecionada
        </label>
      </div>
    </form>
  `;

  await DialogV2.wait({
    window: { title: "Assistente T20+ (Protótipo Wizard)" },
    content,
    rejectClose: false,
    buttons: [
      {
        action: "aplicar",
        icon: "fa-solid fa-wand-magic-sparkles",
        label: "Aplicar na Ficha",
        default: true,
        callback: async (_event, button, dialog) => {
          const root = dialog?.element || button?.form;
          const actorId = root.querySelector('[name="actorId"]')?.value;
          const racaUuid = root.querySelector('[name="racaUuid"]')?.value;
          const classeUuid = root.querySelector('[name="classeUuid"]')?.value;
          const origem = String(root.querySelector('[name="origem"]')?.value || "").trim();
          const divindade = String(root.querySelector('[name="divindade"]')?.value || "").trim();
          const marcarPericias = Boolean(root.querySelector('[name="marcarPericias"]')?.checked);

          const alvo = game.actors.get(actorId);
          if (!alvo) return;

          const updates = {
            "system.detalhes.origem": origem,
            "system.detalhes.divindade": divindade,
          };
          const itensParaAdicionar = [];
          const periciasMarcadas = [];

          if (racaUuid) {
            const docRaca = await fromUuid(racaUuid);
            if (docRaca) {
              updates["system.detalhes.raca"] = docRaca.name;
              itensParaAdicionar.push(docRaca.toObject());
            }
          }

          if (classeUuid) {
            const docClasse = await fromUuid(classeUuid);
            if (docClasse) {
              itensParaAdicionar.push(docClasse.toObject());
              if (marcarPericias) {
                const siglas = extrairPericiasObrigatorias(docClasse.system?.pericias?.inatas);
                for (const sigla of siglas) {
                  updates[`system.pericias.${sigla}.treinado`] = true;
                  periciasMarcadas.push(sigla);
                }
              }
            }
          }

          await alvo.update(updates);
          if (itensParaAdicionar.length) {
            await alvo.createEmbeddedDocuments("Item", itensParaAdicionar);
          }

          ui.notifications.info(
            `Assistente T20+ aplicado em ${alvo.name}: ` +
              `${itensParaAdicionar.length} item(ns) adicionado(s), ` +
              `perícias marcadas: [${periciasMarcadas.join(", ") || "nenhuma"}].`
          );
          alvo.sheet.render(true);
        },
      },
      {
        action: "cancelar",
        icon: "fa-solid fa-times",
        label: "Cancelar",
      },
    ],
  });
})();
