// @ts-check
// Lot L3 (QUESTIONS-EN-ATTENTE I-6) : le jeton part avec les requêtes du pack, jamais dans le store.
// ⛔ Aucun appel réseau réel : l'hôte des packs est servi par page.route(), le jeton est factice.
import { test, expect } from '@playwright/test';

const HOTE = 'https://cartes.ethoril.party';
const PACK_CATALOG = `${HOTE}/p/rt/catalog.json`;

const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

const PACK = {
  version: 1,
  maps: [
    {
      id: 'rt-pont',
      name: 'Pont équipage',
      folder: 'Vaisseau',
      sourceUrl: 'a1/b2.webp',
      sceneUrl: 'a1/b2.scene.json',
      imageUrl: 'a1/b2.webp',
      thumbUrl: 'a1/b2.thumb.webp',
      sourceHash: 'sha256-rt-pont',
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

/** @param {string} imageUrl */
function scene(imageUrl) {
  return {
    schemaVersion: 2,
    campaignId: 'rt-pont',
    name: 'Pont équipage',
    levels: [
      {
        id: 'rt-pont-l1',
        name: 'Pont équipage',
        order: 0,
        imageUrl,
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
}

/**
 * Transport de test injecté avant les modules : jeton `jeton-N`, N croissant à chaque demande
 * (forcée ou non), ou aucun utilisateur.
 *
 * @param {import('@playwright/test').Page} page
 * @param {{ connecte: boolean }} opts
 */
async function injecterTransport(page, opts) {
  await page.addInitScript((connecte) => {
    class TransportDeTest {
      constructor() {
        /** @type {Array<boolean|undefined>} */
        this.jetons = [];
      }
      async connect() {}
      async publish() {
        return { ok: true };
      }
      subscribe() {
        return () => {};
      }
      async snapshot() {
        return {};
      }
      async saveSnapshot() {}
      onError() {
        return () => {};
      }
      isOwnEvent() {
        return false;
      }
      disconnect() {}
      /** @param {boolean} [forcer] */
      async getAccessToken(forcer) {
        this.jetons.push(forcer);
        return connecte ? `jeton-${this.jetons.length}` : null;
      }
    }
    const transport = new TransportDeTest();
    /** @type {any} */ (window).__TRANSPORT_TEST__ = transport;
    /** @type {any} */ (window).__RPG_APP_OPTIONS__ = { transport };
  }, opts.connecte);
}

/**
 * Sert l'hôte des packs. `refusAvant` : nombre de 401 rendus par le catalogue avant de répondre.
 *
 * @param {import('@playwright/test').Page} page
 * @param {{ refusCatalogue?: number }} [opts]
 * @returns {Promise<string[]>} URL demandées à l'hôte des packs
 */
async function servirPack(page, opts = {}) {
  /** @type {string[]} */
  const demandes = [];
  let refus = opts.refusCatalogue ?? 0;
  await page.route(`${HOTE}/**`, (route) => {
    const url = route.request().url();
    demandes.push(url);
    const chemin = new URL(url).pathname;
    // Comme le Worker : sans jeton, 401.
    if (!new URL(url).searchParams.get('t')) return route.fulfill({ status: 401, body: 'Non autorisé.' });
    if (chemin === '/p/rt/catalog.json') {
      if (refus > 0) {
        refus--;
        return route.fulfill({ status: 401, body: 'Non autorisé.' });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PACK) });
    }
    if (chemin === '/p/rt/a1/b2.scene.json') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(scene('b2.webp')) });
    }
    if (chemin.endsWith('.webp')) return route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1PX });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route('**/maps/catalog-sources.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SOURCES) })
  );
  await page.route('**/maps/catalog.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(LOCAL) })
  );
  return demandes;
}

/** @param {import('@playwright/test').Page} page */
async function ouvrirPack(page) {
  await page.goto('/gm.html');
  await page.click('#gm-mode-prep');
  await page.waitForSelector('.gm-tab-btn[data-tab="scene-library"]');
  await page.click('.gm-tab-btn[data-tab="scene-library"]');
  await expect(page.locator('.scene-card-name')).toHaveText(['Carte minimale']);
  await page.selectOption('.scene-library-pack', 'rt');
  await expect(page.locator('.scene-library-status')).not.toContainText('Chargement');
}

/** @param {string[]} demandes @param {string} chemin */
const vers = (demandes, chemin) => demandes.filter((u) => new URL(u).pathname === chemin);

test.describe('L3 — jeton des packs externes au chargement', () => {
  test('L3-1 vue MJ : catalogue, vignette, scène et fond portent le jeton ; le store garde l’URL nue', async ({ page }) => {
    await injecterTransport(page, { connecte: true });
    const demandes = await servirPack(page);
    await ouvrirPack(page);
    await expect(page.locator('.scene-card-name')).toHaveText(['Pont équipage']);

    await page.locator('.scene-card-load').first().click();
    await expect(page.locator('.scene-library-status')).toContainText('chargée');
    const url = await page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return store.getActiveLevel()?.imageUrl ?? null;
    });
    expect(url).toBe(`${HOTE}/p/rt/a1/b2.webp`);
    // ⛔ Rien de ce qui est écrit ne porte le jeton.
    const campagne = await page.evaluate(async () => JSON.stringify((await import('../js/state/store.js')).getCampaign()));
    expect(campagne).not.toContain('jeton-');

    await expect.poll(() => vers(demandes, '/p/rt/a1/b2.webp').length).toBeGreaterThan(0);
    for (const chemin of ['/p/rt/catalog.json', '/p/rt/a1/b2.thumb.webp', '/p/rt/a1/b2.scene.json', '/p/rt/a1/b2.webp']) {
      const lues = vers(demandes, chemin);
      expect(lues.length, chemin).toBeGreaterThan(0);
      for (const u of lues) expect(new URL(u).searchParams.get('t'), u).toMatch(/^jeton-\d+$/);
    }
  });

  test('L3-2 catalogue refusé une fois (jeton expiré) : un seul nouvel essai, jeton forcé frais', async ({ page }) => {
    await injecterTransport(page, { connecte: true });
    const demandes = await servirPack(page, { refusCatalogue: 1 });
    await ouvrirPack(page);
    await expect(page.locator('.scene-card-name')).toHaveText(['Pont équipage']);
    const lues = vers(demandes, '/p/rt/catalog.json');
    expect(lues).toHaveLength(2);
    expect(new URL(lues[0]).searchParams.get('t')).not.toBe(new URL(lues[1]).searchParams.get('t'));
    const forces = await page.evaluate(() => /** @type {any} */ (window).__TRANSPORT_TEST__.jetons);
    expect(forces).toContain(true);
  });

  test('L3-3 catalogue refusé deux fois : pas de troisième essai, message clair dans le panneau', async ({ page }) => {
    await injecterTransport(page, { connecte: true });
    const demandes = await servirPack(page, { refusCatalogue: 5 });
    await ouvrirPack(page);
    await expect(page.locator('.scene-library-status')).toContainText('Accès refusé');
    await expect(page.locator('.scene-library-status')).toContainText('Rogue Trader');
    expect(vers(demandes, '/p/rt/catalog.json')).toHaveLength(2);
  });

  test('L3-4 poste non connecté : URL nue, refus dit dans le panneau', async ({ page }) => {
    await injecterTransport(page, { connecte: false });
    const demandes = await servirPack(page);
    await ouvrirPack(page);
    await expect(page.locator('.scene-library-status')).toContainText('pas connecté');
    const lues = vers(demandes, '/p/rt/catalog.json');
    expect(lues).toHaveLength(1);
    expect(new URL(lues[0]).searchParams.get('t')).toBeNull();
  });

  test('L3-5 vue joueurs : le fond d’un pack part avec le jeton', async ({ page }) => {
    await injecterTransport(page, { connecte: true });
    const demandes = await servirPack(page);
    await page.goto('/player.html');
    await page.waitForFunction(() => Boolean(/** @type {any} */ (window).__RPG_APP__));
    await page.evaluate(async (s) => {
      const [store, schema] = await Promise.all([import('../js/state/store.js'), import('../js/core/schema.js')]);
      store.loadCampaign(schema.normalizeCampaign(s));
    }, scene(`${HOTE}/p/rt/a1/b2.webp`));
    await expect.poll(() => vers(demandes, '/p/rt/a1/b2.webp').length).toBeGreaterThan(0);
    for (const u of [...vers(demandes, '/p/rt/a1/b2.webp'), ...vers(demandes, '/p/rt/a1/b2.thumb.webp')]) {
      expect(new URL(u).searchParams.get('t'), u).toMatch(/^jeton-\d+$/);
    }
  });
});
