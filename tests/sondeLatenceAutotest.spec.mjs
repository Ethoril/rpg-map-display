// @ts-check
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { installBrowserTransport, waitForApp } from './browserTestTransport.mjs';

/**
 * La sonde de `docs/SONDE-LATENCE.md` s'exécute-t-elle réellement ?
 *
 * Le document ne duplique plus le module : ce test vérifie la ligne d'import recommandée, puis
 * exécute le vrai fichier dans une page MJ et qualifie aussi le cas d'un onglet masqué.
 */
test('la sonde de latence documentée s\'exécute et relève un déplacement', async ({ browser }) => {
  const doc = fs.readFileSync('docs/SONDE-LATENCE.md', 'utf8');
  expect(doc).toContain("import('./js/app/sondeLatence.js')");

  const context = await browser.newContext();
  const sessionId = `sonde-${Date.now()}`;
  const snapshot = {
    campaign: {
      schemaVersion: 2,
      campaignId: 'c-sonde',
      name: 'Sonde',
      levels: [
        {
          id: 'rdc', name: 'RDC', order: 0, imageUrl: 'maps/minimal.webp', videoUrl: null,
          animatedOverlays: [], pxPerCell: 100, widthCells: 12, heightCells: 10,
          grid: { type: 'square', offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: true },
          terrainCost: null, walls: [], portals: [], lights: [],
          ambient: { level: 1, baked: false },
        },
      ],
      links: [],
      tokens: [{
        id: 'pj-1', levelId: 'rdc', cell: { a: 2, b: 2 }, sizeCells: 1, kind: 'pc', imageUrl: '',
        borderColor: '#00ff00', label: 'PJ', hidden: false, visionBright: 8, visionDim: 12,
        emitsLight: null, speedCells: 30, playerMovable: true, locked: false, elevation: 0,
        markers: [], hp: null, health: 'unharmed',
      }],
      templates: [], settings: {},
    },
    activeLevelId: 'rdc', selectedTokenId: null, activeHandout: null,
  };

  /** @type {string[]} */
  const erreurs = [];
  const mj = await context.newPage();
  mj.on('pageerror', (e) => erreurs.push(e.message));
  await installBrowserTransport(mj, sessionId, snapshot);
  await mj.goto('/gm.html');
  await waitForApp(mj);

  const joueur = await context.newPage();
  await installBrowserTransport(joueur, sessionId, snapshot);
  await joueur.goto('/player.html?probe=1');
  await waitForApp(joueur);
  await expect
    .poll(() => joueur.evaluate(() => Boolean(document.querySelector('#probe-overlay'))), { timeout: 5000 })
    .toBe(true);
  expect(await joueur.evaluate(() => Boolean(/** @type {any} */ (window).__RPG_APP__.frameProbe))).toBe(true);

  // ── 1. Le module recommandé utilise le callback de la vraie boucle, jamais un rAF autonome.
  const module = fs.readFileSync('js/app/sondeLatence.js', 'utf8');
  expect(module).toContain('loop.addListener(renduExecute)');
  expect(module).not.toContain('requestAnimationFrame(');

  // ── 2. Le chemin recommandé : une seule ligne, celle que le mainteneur tapera.
  //
  // ⭐ La version « bloc à coller » lui a valu un `ReferenceError: js is not defined` — il avait
  // copié la clôture Markdown avec le code. Ce constat vérifie la ligne, pas seulement le code.
  // ⚠ L'import rend la main AVANT que la sonde soit armée : le module lance une fonction
  // asynchrone qu'il n'attend pas. C'est sans conséquence en console — le message « Sonde armée »
  // dit quand c'est prêt — mais un test qui vérifierait dans la foulée échouerait à tort.
  // Le spécificateur passe par une variable : écrit en clair, TypeScript le résoudrait depuis ce
  // fichier de test alors qu'il se résout depuis la page. C'est la ligne exacte que le mainteneur
  // tape dans sa console.
  await mj.evaluate((chemin) => import(/* @vite-ignore */ chemin), './js/app/sondeLatence.js');
  await expect
    .poll(() => mj.evaluate(() => Boolean(/** @type {any} */ (window).sonde)), { timeout: 5000 })
    .toBe(true);

  // Un déplacement venu du joueur, ce que la sonde guette.
  await joueur.evaluate(async () => {
    const store = await import('../js/state/store.js');
    store.moveTokenToCell('pj-1', { a: 5, b: 2 }, null);
    /** @type {any} */ (window).__RPG_APP_OPTIONS__.transport.publish({
      type: 'token.move',
      payload: { tokenId: 'pj-1', from: { a: 2, b: 2 }, to: { a: 5, b: 2 }, path: [] },
      at: Date.now(), by: 'players',
    });
  });

  await expect
    .poll(() => mj.evaluate(() => /** @type {any} */ (window).sonde.releves.length), { timeout: 10000 })
    .toBeGreaterThan(0);

  const releve = await mj.evaluate(() => /** @type {any} */ (window).sonde.releves[0]);
  console.log('\nRELEVÉ DE LA SONDE :', JSON.stringify(releve));
  expect(releve['attente rAF (ms)']).toBeGreaterThanOrEqual(0);
  expect(releve['présentation']).toContain('frame exécutée');

  // Le bilan et l'arrêt doivent fonctionner : ce sont les deux gestes que le mainteneur fera.
  await mj.evaluate(() => /** @type {any} */ (window).sonde.bilan());
  await mj.evaluate(() => /** @type {any} */ (window).sonde.stop());

  // Un délai rAF alors que la page est déclarée masquée est un délai de scheduling, pas une
  // preuve que les couches Canvas sont lentes. Le navigateur de test reste volontairement au
  // premier plan : on teste ici la qualification de la mesure sans fabriquer une attente lente.
  await mj.evaluate(async () => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    const specifier = `./js/app/sondeLatence.js?masquee=${Date.now()}`;
    await import(/* @vite-ignore */ specifier);
  });
  await expect
    .poll(() => mj.evaluate(() => Boolean(/** @type {any} */ (window).sonde?._actif)), { timeout: 5000 })
    .toBe(true);
  await joueur.evaluate(async () => {
    const store = await import('../js/state/store.js');
    store.moveTokenToCell('pj-1', { a: 6, b: 2 }, null);
    /** @type {any} */ (window).__RPG_APP_OPTIONS__.transport.publish({
      type: 'token.move',
      payload: { tokenId: 'pj-1', from: { a: 5, b: 2 }, to: { a: 6, b: 2 }, path: [] },
      at: Date.now(), by: 'players',
    });
  });
  await expect
    .poll(() => mj.evaluate(() => /** @type {any} */ (window).sonde.releves.length), { timeout: 10000 })
    .toBeGreaterThan(0);
  const releveMasque = await mj.evaluate(() => /** @type {any} */ (window).sonde.releves[0]);
  expect(releveMasque['présentation']).toContain('non mesurable');
  await mj.evaluate(() => {
    /** @type {any} */ (window).sonde.stop();
    Reflect.deleteProperty(document, 'visibilityState');
  });

  expect(erreurs).toEqual([]);
  await context.close();
});

/**
 * O1 (audit du 17/12/2026, C8) : la colonne « Lumière » de la sonde côté MJ est la durée de CETTE
 * image, pas la somme depuis l'ouverture. Elle s'additionne étage par étage (`+=`) et n'était
 * jamais remise à zéro : 124,8 ms affichés pour ≤ 6 ms réels.
 *
 * Pour que l'écart soit certain et non une affaire de résolution d'horloge, le rendu de la lumière
 * est rallongé de 3 ms par image : une durée de lumière ne peut alors jamais dépasser la durée
 * totale de l'image qui la contient — sauf si elle cumule.
 */
test('O1 sonde MJ : la durée de la lumière est celle de l’image, jamais un cumul', async ({ browser }) => {
  const context = await browser.newContext();
  const sessionId = `sonde-lumiere-${Date.now()}`;
  const snapshot = {
    campaign: {
      schemaVersion: 2, campaignId: 'c-sonde-lumiere', name: 'Sonde lumière',
      levels: [{
        id: 'rdc', name: 'RDC', order: 0, imageUrl: 'maps/minimal.webp', videoUrl: null,
        animatedOverlays: [], pxPerCell: 100, widthCells: 8, heightCells: 6,
        grid: { type: 'square', offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: true },
        terrainCost: null, walls: [], portals: [], lights: [], ambient: { level: 1, baked: false },
      }],
      links: [], tokens: [], templates: [], settings: {},
    },
    activeLevelId: 'rdc', selectedTokenId: null, activeHandout: null,
  };
  const mj = await context.newPage();
  /** @type {string[]} */
  const erreurs = [];
  mj.on('pageerror', (e) => erreurs.push(e.message));
  await installBrowserTransport(mj, sessionId, snapshot);
  await mj.goto('/gm.html');
  await waitForApp(mj);

  const releves = await mj.evaluate(async () => {
    const { LightLayer } = await import('../js/render/layers/light.js');
    const rendre = LightLayer.prototype.render;
    /** @this {any} @param {any[]} args */
    LightLayer.prototype.render = function (...args) {
      const fin = performance.now() + 3;
      while (performance.now() < fin) { /* image volontairement lente */ }
      return rendre.apply(this, /** @type {any} */ (args));
    };
    const app = /** @type {any} */ (window).__RPG_APP__;
    const depart = app.frameProbe.frameCount;
    for (let i = 0; i < 6; i++) {
      app.frameLoop.requestFrame();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    LightLayer.prototype.render = rendre;
    return app.frameProbe.records
      .filter((/** @type {any} */ r) => r.frameCount > depart)
      .map((/** @type {any} */ r) => ({ light: r.layers.light, total: r.total }));
  });

  expect(releves.length).toBeGreaterThanOrEqual(5);
  for (const r of releves) {
    expect(r.light, `lumière ${r.light} ms`).toBeGreaterThanOrEqual(2.9);
    expect(r.light, `lumière ${r.light} ms pour une image de ${r.total} ms`).toBeLessThanOrEqual(r.total);
  }
  expect(erreurs).toEqual([]);
  await context.close();
});

/**
 * Lot 2 des lenteurs de rendu : pendant l'essai sur la tablette, le MJ lit dans la sonde existante
 * (`player.html?probe=1`, touche P côté MJ) la mémoire tenue par les cartes décodées — la somme
 * `largeur × hauteur × 4` des `ImageBitmap` vivants. Aucune UI permanente : la ligne n'existe que
 * dans le cartouche de la sonde, actualisé au toucher.
 */
test('lot 2 : la sonde joueurs affiche la mémoire des cartes décodées', async ({ browser }) => {
  const context = await browser.newContext();
  const sessionId = `sonde-memoire-${Date.now()}`;
  const snapshot = {
    campaign: {
      schemaVersion: 2, campaignId: 'c-sonde-memoire', name: 'Sonde mémoire',
      levels: [{
        id: 'rdc', name: 'RDC', order: 0, imageUrl: 'maps/minimal.webp', videoUrl: null,
        animatedOverlays: [], pxPerCell: 100, widthCells: 8, heightCells: 6,
        grid: { type: 'square', offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: true },
        terrainCost: null, walls: [], portals: [], lights: [], ambient: { level: 1, baked: false },
      }],
      links: [], tokens: [], templates: [], settings: {},
    },
    activeLevelId: 'rdc', selectedTokenId: null, activeHandout: null,
  };
  /** @type {string[]} */
  const erreurs = [];
  const joueur = await context.newPage();
  joueur.on('pageerror', (e) => erreurs.push(e.message));
  await installBrowserTransport(joueur, sessionId, snapshot);
  await joueur.goto(`/player.html?session=${sessionId}&probe=1`);
  await waitForApp(joueur);

  // Sans la ligne, rien à lire : le cartouche est ouvert d'office, et on le touche pour l'actualiser.
  const ligne = joueur.locator('#probe-overlay [data-probe="image-memory"]');
  await expect
    .poll(async () => {
      await joueur.locator('#probe-overlay').click();
      return (await ligne.textContent()) ?? '';
    }, { timeout: 10000 })
    .toContain('4 ImageBitmap');
  // minimal.webp fait 640 × 512 : ⅛, ¼, ½ et pleine taille = 4 × 435 200 px × 4 octets = 1,7 Mio.
  await expect(ligne).toContainText('4 ImageBitmap · 1,7 Mio · 1 image(s) en grande résolution (plafond 4)');
  expect(erreurs).toEqual([]);
  await context.close();
});
