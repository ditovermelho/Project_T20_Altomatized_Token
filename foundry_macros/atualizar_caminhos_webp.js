/**
 * Macro Foundry VTT (v12 / v13 / v14) — Atualizar Caminhos .png/.jpg -> .webp no `t20-extras`
 *
 * Atualiza com 100% de segurança (com o Foundry aberto!) todos os caminhos de imagem em:
 *  - Atores (img, prototypeToken.texture.src e itens embutidos), Itens e Cenas (background.src, tokens e tiles) do Mundo atual
 *  - Compêndios de `t20-extras` (destranca temporariamente e retranca ao final)
 *
 * Regras de segurança:
 *  - Só converte caminhos dentro de `modules/t20-extras/img/(Tokens|Icones|colecao-arton-mapas|FundoDeTela-Tormenta-Desktop)`.
 *  - NÃO toca em `Simbolos deuses/*.jpg`.
 *  - Valida existência do `.webp` via `fetch(encodeURI(...), { method: "HEAD" })` antes de alterar qualquer documento!
 */

(async () => {
  if (!game.user.isGM) {
    ui.notifications.error("Apenas o Mestre (GM) pode executar esta atualização.");
    return;
  }

  const RX_ALVO = /^(\/?modules\/t20-extras\/img\/(?:Tokens|Icones|colecao-arton-mapas|FundoDeTela-Tormenta-Desktop).*)\.(png|jpg|jpeg)$/i;
  const cacheExiste = new Map();

  async function webpExiste(url) {
    const clean = url.startsWith("/") ? url : `/${url}`;
    const encoded = encodeURI(decodeURI(clean));
    if (cacheExiste.has(encoded)) return cacheExiste.get(encoded);
    try {
      const resp = await fetch(encoded, { method: "HEAD" });
      cacheExiste.set(encoded, resp.ok);
      return resp.ok;
    } catch {
      cacheExiste.set(encoded, false);
      return false;
    }
  }

  async function tentarTrocarUrl(url) {
    if (!url || typeof url !== "string") return null;
    let dec = url;
    try { dec = decodeURI(url); } catch { /* mantém original */ }
    const m = dec.match(RX_ALVO);
    if (!m) return null;
    const novo = `${m[1]}.webp`;
    if (!(await webpExiste(novo))) return null;
    return url.includes("%20") ? encodeURI(novo) : novo;
  }

  async function atualizarDoc(doc) {
    let count = 0;
    const patch = {};
    if (doc.img) {
      const nImg = await tentarTrocarUrl(doc.img);
      if (nImg) patch.img = nImg;
    }
    if (doc.prototypeToken?.texture?.src) {
      const nTok = await tentarTrocarUrl(doc.prototypeToken.texture.src);
      if (nTok) patch["prototypeToken.texture.src"] = nTok;
    }
    if (doc.background?.src) {
      const nBg = await tentarTrocarUrl(doc.background.src);
      if (nBg) patch["background.src"] = nBg;
    }
    if (Object.keys(patch).length) {
      await doc.update(patch);
      count += 1;
    }

    // Itens embutidos em Atores
    if (doc.documentName === "Actor" && doc.items?.size) {
      const itemUpdates = [];
      for (const it of doc.items) {
        const nIt = await tentarTrocarUrl(it.img);
        if (nIt) itemUpdates.push({ _id: it.id, img: nIt });
      }
      if (itemUpdates.length) {
        await doc.updateEmbeddedDocuments("Item", itemUpdates);
        count += itemUpdates.length;
      }
    }

    // Tokens e Tiles posicionados em Cenas
    if (doc.documentName === "Scene") {
      const tokUpdates = [];
      for (const tk of doc.tokens || []) {
        const nSrc = await tentarTrocarUrl(tk.texture?.src);
        if (nSrc) tokUpdates.push({ _id: tk.id, "texture.src": nSrc });
      }
      if (tokUpdates.length) {
        await doc.updateEmbeddedDocuments("Token", tokUpdates);
        count += tokUpdates.length;
      }
      const tileUpdates = [];
      for (const tl of doc.tiles || []) {
        const nSrc = await tentarTrocarUrl(tl.texture?.src);
        if (nSrc) tileUpdates.push({ _id: tl.id, "texture.src": nSrc });
      }
      if (tileUpdates.length) {
        await doc.updateEmbeddedDocuments("Tile", tileUpdates);
        count += tileUpdates.length;
      }
    }

    return count;
  }

  const resumo = { mundo: 0, packs: 0 };
  ui.notifications.info("Atualizando caminhos .png/.jpg → .webp (validando existência antes de gravar)...");

  // 1. Mundo atual (Atores, Itens e Cenas)
  for (const col of [game.actors, game.items, game.scenes]) {
    for (const doc of col || []) {
      resumo.mundo += await atualizarDoc(doc);
    }
  }

  // 2. Compêndios do módulo t20-extras
  for (const pack of game.packs || []) {
    if (pack.metadata?.packageName !== "t20-extras") continue;
    if (!["Actor", "Item", "Scene"].includes(pack.documentName)) continue;
    const estavaTrancado = pack.locked;
    if (estavaTrancado) await pack.configure({ locked: false });
    try {
      const docs = await pack.getDocuments();
      for (const doc of docs) {
        resumo.packs += await atualizarDoc(doc);
      }
    } finally {
      if (estavaTrancado) await pack.configure({ locked: true });
    }
  }

  const total = resumo.mundo + resumo.packs;
  console.log("[t20-extras] Migração WebP concluída:", resumo);
  ui.notifications.info(`Migração WebP concluída! ${total} atualização(ões) (${resumo.mundo} no Mundo, ${resumo.packs} nos Compêndios).`);
})();
