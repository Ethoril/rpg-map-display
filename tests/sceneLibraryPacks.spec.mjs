// @ts-check
// Lot L2 du catalogue externe (PLAN-CATALOGUE-EXTERNE-2026-12-07) : test d'acceptation écrit avant le code.
// ⛔ Aucun appel réseau réel : tout ce qui vise cartes.ethoril.party est servi par page.route().
import { test, expect } from '@playwright/test';

const HOTE = 'https://cartes.ethoril.party';
const PACK_CATALOG = `${HOTE}/p/rt/catalog.json`;

const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

/** @param {string} id @param {string} name @param {string} folder @param {string} chemin */
function entree(id, name, folder, chemin) {
  return {
    id,
    name,
    folder,
    sourceUrl: `${chemin}.webp`,
    sceneUrl: `${chemin}.scene.json`,
    imageUrl: `${chemin}.webp`,
    thumbUrl: `${chemin}.thumb.webp`,
    sourceHash: `sha256-${id}`,
    levelCount: 1,
    features: { walls: 0, portals: 0, lights: 0, bakedLighting: false },
  };
}

// 30 cartes en deux dossiers ; chemins opaques (I-5), noms clairs.
const PACK = {
  version: 1,
  maps: [
    entree('rt-pont', 'Pont équipage', 'Vaisseau', 'a1/b2'),
    ...Array.from({ length: 19 }, (_, i) => entree(`rt-v${i}`, `Coursive ${i}`, 'Vaisseau', `v${i}/x${i}`)),
    ...Array.from({ length: 10 }, (_, i) => entree(`rt-a${i}`, `Arène ${i}`, 'Arènes', `r${i}/y${i}`)),
  ],
};

const LOCAL = {
  version: 1,
  maps: [
    {
      id: 'minimal',
      name: 'Carte minimale',
      sourceUrl: 'maps/minimal.uvtt',
      sceneUrl: 'maps/generated/minimal.scene.json',
      imageUrl: 'maps/minimal.webp',
      sourceHash: 'sha256-test',
      levelCount: 1,
      features: { walls: 0, portals: 0, lights: 0, bakedLighting: false },
    },
  ],
};

const SOURCES = {
  version: 1,
  packs: [
    { id: 'local', name: 'Cartes du dépôt', catalogUrl: 'maps/catalog.json', kind: 'maps' },
    { id: 'rt', name: 'WH40K — Rogue Trader', catalogUrl: PACK_CATALOG, kind: 'maps' },
  ],
};

/** Scène du pack : chemins RELATIFS à la scène, comme le produira la préparation (L4). */
const SCENE_PONT = {
  schemaVersion: 2,
  campaignId: 'rt-pont',
  name: 'Pont équipage',
  levels: [
    {
      id: 'rt-pont-l1',
      name: 'Pont équipage',
      order: 0,
      imageUrl: 'b2.webp',
      videoUrl: null,
      animatedOverlays: [],
      pxPerCell: 140,
      widthCells: 27,
      heightCells: 15,
      grid: { type: 'square', offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: true },
      terrainCost: null,
      walls: [],
      portals: [],
      lights: [],
      ambient: { level: 1, baked: false },
    },
  ],
  links: [],
  tokens: [],
  templates: [],
  settings: {},
};

/**
 * @param {import('@playwright/test').Page} page
 * @param {{ packStatus?: number }} [opts]
 * @returns {Promise<string[]>} URL demandées à l'hôte des packs
 */
async function monter(page, opts = {}) {
  /** @type {string[]} */
  const demandes = [];
  // Filet : tout ce qui part vers l'hôte des packs et n'est pas prévu répond 404, jamais le réseau.
  await page.route(`${HOTE}/**`, (route) => {
    demandes.push(route.request().url());
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route(`${HOTE}/**/*.thumb.webp`, (route) => {
    demandes.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1PX });
  });
  await page.route(PACK_CATALOG, (route) => {
    demandes.push(route.request().url());
    return route.fulfill({
      status: opts.packStatus ?? 200,
      contentType: 'application/json',
      body: JSON.stringify(PACK),
    });
  });
  await page.route(`${HOTE}/p/rt/a1/b2.scene.json`, (route) => {
    demandes.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SCENE_PONT) });
  });
  await page.route('**/maps/catalog-sources.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SOURCES) })
  );
  await page.route('**/maps/catalog.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(LOCAL) })
  );

  await page.goto('/gm.html');
  await page.click('#gm-mode-prep');
  await page.waitForSelector('.gm-tab-btn[data-tab="scene-library"]');
  await page.click('.gm-tab-btn[data-tab="scene-library"]');
  return demandes;
}

/** @param {import('@playwright/test').Page} page */
async function choisirPack(page) {
  await page.selectOption('.scene-library-pack', 'rt');
  // Le MJ attend que le pack soit chargé, comme à la table.
  await expect(page.locator('.scene-library-status')).not.toContainText('Chargement');
}

test.describe('L2 — bibliothèque MJ et packs externes', () => {
  test('L2-1 sélecteur de pack ; le catalogue du pack ne part qu’à sa sélection', async ({ page }) => {
    const demandes = await monter(page);
    await expect(page.locator('.scene-card-name')).toHaveText(['Carte minimale']);
    const options = await page.locator('.scene-library-pack option').allTextContents();
    expect(options).toEqual(['Cartes du dépôt', 'WH40K — Rogue Trader']);
    expect(demandes.filter((u) => u === PACK_CATALOG)).toEqual([]);

    await choisirPack(page);
    await expect(page.locator('.scene-folder')).toHaveCount(2);
    expect(demandes.filter((u) => u === PACK_CATALOG)).toHaveLength(1);
  });

  test('L2-2 recherche sans accents ni casse, sur le nom clair', async ({ page }) => {
    await monter(page);
    await choisirPack(page);
    await page.fill('.scene-library-search', 'EQUIPAGE');
    await expect(page.locator('.scene-card-name')).toHaveText(['Pont équipage']);
    await page.fill('.scene-library-search', 'arene 3');
    await expect(page.locator('.scene-card-name')).toHaveText(['Arène 3']);
    await page.fill('.scene-library-search', '');
    await expect(page.locator('.scene-folder')).toHaveCount(2);
  });

  test('L2-3 dossiers repliables et affichage progressif', async ({ page }) => {
    await monter(page);
    await choisirPack(page);
    const noms = await page.locator('.scene-folder-name').allTextContents();
    expect(noms.map((n) => n.trim())).toEqual(expect.arrayContaining([expect.stringContaining('Vaisseau'), expect.stringContaining('Arènes')]));

    // Affichage progressif : les 30 cartes ne sont pas toutes rendues d'un coup.
    const avant = await page.locator('.scene-card').count();
    expect(avant).toBeGreaterThan(0);
    expect(avant).toBeLessThan(30);
    while (await page.locator('.scene-library-more').count()) {
      await page.locator('.scene-library-more').first().click();
    }
    await expect(page.locator('.scene-card')).toHaveCount(30);

    // Vignettes paresseuses.
    const lazy = await page.locator('img.scene-card-thumb').evaluateAll((imgs) =>
      imgs.every((i) => /** @type {HTMLImageElement} */ (i).loading === 'lazy')
    );
    expect(lazy).toBe(true);

    // Replier un dossier masque ses cartes.
    const vaisseau = page.locator('.scene-folder', { hasText: 'Vaisseau' });
    await vaisseau.locator('.scene-folder-name').click();
    await expect(vaisseau.locator('.scene-card').first()).toBeHidden();
  });

  test('L2-4 pack injoignable : message, pack local intact, panneau vivant', async ({ page }) => {
    /** @type {string[]} */
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await monter(page, { packStatus: 404 });
    await choisirPack(page);
    await expect(page.locator('.scene-library-status')).toContainText('Rogue Trader');
    await expect(page.locator('.scene-library-status')).toHaveClass(/gm-err/);
    await page.selectOption('.scene-library-pack', 'local');
    await expect(page.locator('.scene-card-name')).toHaveText(['Carte minimale']);
    expect(errors).toEqual([]);
  });

  test('L2-5 une carte du pack se charge ; l’URL persistée est l’https nue du pack', async ({ page }) => {
    await monter(page);
    await choisirPack(page);
    await page.fill('.scene-library-search', 'pont');
    await page.locator('.scene-card-load').first().click();
    await expect(page.locator('.scene-library-status')).toContainText('chargée');
    const url = await page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return store.getActiveLevel()?.imageUrl ?? null;
    });
    expect(url).toBe(`${HOTE}/p/rt/a1/b2.webp`);
  });

  test('L2-7 le panneau ne déborde pas à 1024 px avec le pack ouvert', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await monter(page);
    await choisirPack(page);
    const deborde = await page.locator('#scene-library-mount').evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    expect(deborde).toBe(false);
  });
});

// C1-4 (audit du 21/12/2026) : une réponse lente n'écrase plus la dernière demande du MJ.
test.describe('C1-4 — réponses lentes', () => {
  /**
   * Retient une réponse JSON jusqu'à l'appel de `lacher`, qui attend qu'elle soit livrée.
   * @param {import('@playwright/test').Page} page
   * @param {string} url
   * @param {any} corps
   * @param {number} [status]
   */
  async function retenir(page, url, corps, status = 200) {
    /** @type {() => void} */
    let ouvrir = () => {};
    const porte = new Promise((ok) => { ouvrir = () => ok(undefined); });
    await page.route(url, async (route) => {
      await porte;
      await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corps) });
    });
    return async () => {
      const livree = page.waitForResponse((r) => r.url().endsWith(url.replace('**', '')));
      ouvrir();
      await (await livree).finished();
      await page.waitForTimeout(200);
    };
  }

  /** Scène et entrée de catalogue d'une carte de test, chemins relatifs à `dossier`. @param {string} id @param {string} [dossier] */
  const carte = (id, dossier = 'maps/generated/') => ({
    entree: {
      ...LOCAL.maps[0], id, name: `Carte ${id}`,
      sourceUrl: `${dossier}${id}.uvtt`, sceneUrl: `${dossier}${id}.scene.json`, imageUrl: `${dossier}${id}.webp`,
    },
    scene: { ...SCENE_PONT, campaignId: id, levels: [{ ...SCENE_PONT.levels[0], id, name: id, imageUrl: `${dossier}${id}.webp` }] },
  });

  /** @param {import('@playwright/test').Page} page */
  const etages = (page) =>
    page.evaluate(async () => (await import('../js/state/store.js')).getCampaign()?.levels.map((l) => l.id) ?? []);

  /** @param {import('@playwright/test').Page} page */
  async function monterDeuxCartes(page) {
    const a = carte('a-lente');
    const b = carte('b-rapide');
    await page.route('**/maps/generated/b-rapide.scene.json', (r) =>
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b.scene) }));
    LOCAL_DEUX.maps = [a.entree, b.entree];
    await monter(page);
    await page.route('**/maps/catalog.json', (r) =>
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(LOCAL_DEUX) }));
    await page.reload();
    await page.click('#gm-mode-prep');
    await page.click('.gm-tab-btn[data-tab="scene-library"]');
    await expect(page.locator('.scene-card-name')).toHaveText(['Carte a-lente', 'Carte b-rapide']);
    return a;
  }
  /** @type {{ version: number, maps: any[] }} */
  const LOCAL_DEUX = { version: 1, maps: [] };

  for (const status of [200, 404]) {
    test(`le dernier pack choisi garde la liste (pack lent : ${status})`, async ({ page }) => {
      await monter(page);
      const lacher = await retenir(page, PACK_CATALOG, PACK, status);
      await page.selectOption('.scene-library-pack', 'rt');
      await page.selectOption('.scene-library-pack', 'local');
      await expect(page.locator('.scene-card-name')).toHaveText(['Carte minimale']);
      await lacher();
      await expect(page.locator('.scene-card-name')).toHaveText(['Carte minimale']);
      await expect(page.locator('.scene-library-status')).toHaveText(/1 carte/);
    });
  }

  for (const status of [200, 404]) {
    test(`la dernière carte « Charger » reste chargée (première réponse : ${status})`, async ({ page }) => {
      const a = await monterDeuxCartes(page);
      const lacher = await retenir(page, '**/maps/generated/a-lente.scene.json', a.scene, status);
      await page.locator('.scene-card-load').nth(0).click();
      await page.locator('.scene-card-load').nth(1).click();
      await expect.poll(() => etages(page)).toEqual(['b-rapide']);
      await lacher();
      expect(await etages(page)).toEqual(['b-rapide']);
      await expect(page.locator('.scene-library-status')).toContainText('« Carte b-rapide » chargée');
      // La carte abandonnée se recharge : ses boutons sont rendus.
      await expect(page.locator('.scene-card-load').nth(0)).toBeEnabled();
    });
  }

  test('deux étages ajoutés coup sur coup sont posés tous les deux', async ({ page }) => {
    const a = await monterDeuxCartes(page);
    const lacher = await retenir(page, '**/maps/generated/a-lente.scene.json', a.scene);
    await page.evaluate(async (campagne) => {
      (await import('../js/state/store.js')).loadCampaign(/** @type {any} */ (campagne));
    }, carte('socle').scene);
    await page.locator('.scene-card-add').nth(0).click();
    await page.locator('.scene-card-add').nth(1).click();
    await expect.poll(() => etages(page)).toEqual(['socle', 'b-rapide']);
    await lacher();
    expect(await etages(page)).toEqual(['socle', 'b-rapide', 'a-lente']);
  });

  test('changer de pack pendant un chargement ne change pas la règle des chemins', async ({ page }) => {
    // Pack autonome : la scène et le catalogue portent des chemins relatifs à leur dossier.
    const c = carte('salle', '');
    await monter(page);
    await page.route('**/maps/catalog-sources.json', (r) =>
      r.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ version: 1, packs: [SOURCES.packs[0], { id: 'lan', name: 'Pack du poste', catalogUrl: 'maps/lan/catalog.json', kind: 'maps' }] }),
      }));
    await page.route('**/maps/lan/catalog.json', (r) =>
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ version: 1, relativeToCatalog: true, maps: [c.entree] }) }));
    const lacher = await retenir(page, '**/maps/lan/salle.scene.json', c.scene);
    await page.reload();
    await page.click('#gm-mode-prep');
    await page.click('.gm-tab-btn[data-tab="scene-library"]');
    await page.selectOption('.scene-library-pack', 'lan');
    await page.locator('.scene-card', { hasText: 'Carte salle' }).locator('.scene-card-load').click();
    await page.selectOption('.scene-library-pack', 'local');
    await expect(page.locator('.scene-card-name')).toHaveText(['Carte minimale']);
    await lacher();
    expect(
      await page.evaluate(async () => (await import('../js/state/store.js')).getActiveLevel()?.imageUrl ?? null)
    ).toBe('maps/lan/salle.webp');
  });
});
