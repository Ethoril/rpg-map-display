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
