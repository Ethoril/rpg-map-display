// @ts-check
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import { installBrowserTransport, waitForApp, setPlayerTestVision } from './browserTestTransport.mjs';

/**
 * Amendement J-1 (15/12/2026) — Variantes visuelles à la volée (Lot 1).
 *
 * Cas de recette obligatoires du cadrage §3.3 :
 * 1. Bascule rapide entre variantes (fixe ↔ WebM) sur 2 pages (MJ + tablette), sans effet sur
 *    pions, brouillard, vision, `ambient` ni caméra, et ZÉRO UI côté joueurs.
 * 2. Média de variante en échec (image 404 & WebM 404) : zéro écran noir silencieux, retour
 *    possible à la variante d'origine.
 * 3. Tablette qui rejoint la session APRÈS le changement de variante : relit la variante active
 *    depuis le snapshot persisté (Firestore v3).
 * 4. Non-débordement de la barre du haut MJ à 1024 px et 1440 px avec multi-étages + variantes,
 *    et affichage du sélecteur de variante sur une carte à étage unique.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const racine = path.join(__dirname, '..');
const IMG_DAY = path.join(racine, 'fixtures', 'images', 'seconde-image.webp'); // vert vif
const IMG_NIGHT = path.join(racine, 'maps', 'minimal.webp');
const VID_OK = path.join(racine, 'fixtures', 'videos', 'diag-court.webm');

/** @param {{ multiLevel?: boolean }} [opts] */
function makeSnapshot(opts = {}) {
  const multiLevel = opts.multiLevel ?? true;
  const ext = {
    id: 'village-ext',
    name: 'Extérieur',
    order: 0,
    imageUrl: 'maps/generated/var-day.webp',
    videoUrl: null,
    activeVariantId: 'original-day',
    variants: [
      { id: 'original-day', label: 'Original (Jour)', imageUrl: 'maps/generated/var-day.webp', videoUrl: null },
      { id: 'night', label: 'Nuit', imageUrl: 'maps/generated/var-night.webp', videoUrl: null },
      { id: 'day-webm', label: 'Jour (animé)', imageUrl: 'maps/generated/var-day.webp', videoUrl: 'maps/generated/var-day.webm' },
      { id: 'broken-img', label: 'Image cassée', imageUrl: 'maps/generated/var-404.webp', videoUrl: null },
      { id: 'broken-webm', label: 'Vidéo cassée', imageUrl: 'maps/generated/var-day.webp', videoUrl: 'maps/generated/var-404.webm' },
    ],
    animatedOverlays: [],
    pxPerCell: 140,
    widthCells: 10,
    heightCells: 8,
    grid: { type: 'square', offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: true },
    terrainCost: null,
    walls: [[{ cellX: 1, cellY: 1 }, { cellX: 5, cellY: 1 }]],
    portals: [],
    lights: [],
    ambient: { level: 1, baked: false },
  };
  const floor1 = {
    ...ext,
    id: 'village-etage-1',
    name: 'Intérieur — Étage 1',
    order: 1,
    variants: undefined,
    activeVariantId: undefined,
  };
  return {
    campaign: {
      schemaVersion: 2,
      campaignId: 'c-variants-j1',
      name: 'Pilote Variantes',
      levels: multiLevel ? [ext, floor1] : [ext],
      links: [],
      tokens: [
        {
          id: 'pj-1',
          levelId: 'village-ext',
          cell: { a: 4, b: 4 },
          sizeCells: 1,
          kind: 'pc',
          imageUrl: '',
          borderColor: '#00ff00',
          label: 'Aldric',
          hidden: false,
          visionDim: 6,
          emitsLight: null,
          speedCells: 6,
          playerMovable: true,
          locked: false,
          elevation: 0,
          markers: [],
          hp: { current: 14, max: 16 },
          health: 'unharmed',
          mounted: false,
        },
      ],
      templates: [],
      settings: {},
    },
    activeLevelId: 'village-ext',
    selectedTokenId: null,
  };
}

/** @param {import('@playwright/test').BrowserContext} context */
async function installerRoutesMedias(context) {
  await context.route('**/maps/generated/var-day.webp', (route) =>
    route.fulfill({ path: IMG_DAY, contentType: 'image/webp' })
  );
  await context.route('**/maps/generated/var-night.webp', (route) =>
    route.fulfill({ path: IMG_NIGHT, contentType: 'image/webp' })
  );
  await context.route('**/maps/generated/var-day.webm', (route) =>
    route.fulfill({ path: VID_OK, contentType: 'video/webm' })
  );
  await context.route('**/maps/generated/var-404.webp', (route) => route.fulfill({ status: 404 }));
  await context.route('**/maps/generated/var-404.webm', (route) => route.fulfill({ status: 404 }));
  await context.route('**/maps/generated/*.thumb.webp', (route) => route.fulfill({ status: 404 }));
}

/** Lit un pixel au centre-haut-gauche (hors pion) pour distinguer fond peint vs neutre #34383f. */
const lirePixelCarte = (/** @type {import('@playwright/test').Page} */ page) =>
  page.evaluate(() => {
    const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('board'));
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    const x = Math.floor(canvas.width * 0.25);
    const y = Math.floor(canvas.height * 0.25);
    const [r, g, b, a] = ctx.getImageData(x, y, 1, 1).data;
    return { r, g, b, a };
  });

const etatVariante = (/** @type {import('@playwright/test').Page} */ page) =>
  page.evaluate(async () => {
    const store = await import('../js/state/store.js');
    const lvl = store.getActiveLevel();
    const tok = store.getCampaign()?.tokens.find((t) => t.id === 'pj-1');
    const v = /** @type {HTMLVideoElement|null} */ (document.querySelector('.video-backdrop'));
    const app = /** @type {any} */ (window).__RPG_APP__;
    return {
      activeVariantId: lvl?.activeVariantId ?? null,
      imageUrl: lvl?.imageUrl ?? null,
      videoUrl: lvl?.videoUrl ?? null,
      ambient: lvl?.ambient ?? null,
      tokenCell: tok?.cell ?? null,
      bgStatus: app?.backgroundLayer?.status ?? null,
      videoDisplay: v ? getComputedStyle(v).display : null,
      videoReadyState: v ? v.readyState : -1,
      camera: app?.camera ? { x: app.camera.x, y: app.camera.y, zoom: app.camera.zoom } : null,
    };
  });

/**
 * La page MJ publie une fois sa vision et son brouillard au démarrage, à un moment qui dépend de la
 * machine. Une vision de test posée avant leur arrivée est écrasée en plein scénario (deux passages
 * rouges sur GitHub le 23/12/2026) : on attend donc les deux.
 *
 * Le MJ répond ensuite à la `vision.request` de la tablette : la vision 250 ms plus tard, le
 * brouillard au plus tard une seconde après le précédent (`scheduleFogPublish`). Ce second envoi
 * tombait au milieu du scénario : on attend que le fil se taise plus longtemps que ces deux délais.
 * @param {import('@playwright/test').Page} player
 */
async function premiereVisionDuMj(player) {
  await expect.poll(() => player.evaluate(() => {
    const recus = /** @type {any} */ (window).__RPG_TEST_WIRE__.received.map((/** @type {any} */ e) => e.type);
    return recus.includes('vision.update') && recus.includes('fog.update');
  }), { timeout: 10000 }).toBe(true);
  await expect.poll(() => player.evaluate(() => {
    const envois = /** @type {any} */ (window).__RPG_TEST_WIRE__.received
      .filter((/** @type {any} */ e) => e.type === 'vision.update' || e.type === 'fog.update');
    return Date.now() - Math.max(...envois.map((/** @type {any} */ e) => e.at));
  }), { timeout: 10000 }).toBeGreaterThan(1500);
}

test.describe('J-1 — Variantes visuelles à la volée (MJ + Tablette)', () => {
  test('bascule rapide fixe ↔ WebM synchronisée sur 2 pages, zéro UI joueurs, état et caméra préservés', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await installerRoutesMedias(context);
    const sessionId = `var-sync-${Date.now()}`;
    const snap = makeSnapshot({ multiLevel: true });

    const player = await context.newPage();
    const gm = await context.newPage();
    /** @type {string[]} */
    const erreurs = [];
    gm.on('pageerror', (e) => erreurs.push(`gm: ${e.message}`));
    player.on('pageerror', (e) => erreurs.push(`player: ${e.message}`));

    await installBrowserTransport(player, sessionId, snap);
    await installBrowserTransport(gm, sessionId, snap);
    await Promise.all([
      player.goto(`/player.html?session=${sessionId}`),
      gm.goto(`/gm.html?session=${sessionId}`),
    ]);
    await Promise.all([waitForApp(player), waitForApp(gm)]);
    await premiereVisionDuMj(player);
    await setPlayerTestVision(player, undefined, true);

    // Zéro UI de variante sur la tablette
    await expect(player.locator('#gm-variant-select')).toHaveCount(0);
    await expect(gm.locator('#gm-variant-select')).toBeVisible();

    // Décaler la caméra des deux écrans pour prouver que la bascule ne touche pas au cadrage
    for (const p of [gm, player]) {
      await p.evaluate(() => {
        const app = /** @type {any} */ (window).__RPG_APP__;
        app.camera.setPan(612, 488);
        app.camera.setZoom(0.75);
        app.frameLoop.requestFrame();
      });
    }
    const camGmAvant = (await etatVariante(gm)).camera;
    const camPlayerAvant = (await etatVariante(player)).camera;
    const fogAvant = await player.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return store.getSessionFog('village-ext');
    });

    // Bascule rapide : Jour → Nuit → Jour (animé WebM)
    await gm.selectOption('#gm-variant-select', 'night');
    await gm.selectOption('#gm-variant-select', 'day-webm');

    // La tablette reçoit bien l'événement `level.variant` et lance le fond animé
    await expect.poll(() => etatVariante(player)).toMatchObject({
      activeVariantId: 'day-webm',
      imageUrl: 'maps/generated/var-day.webp',
      videoUrl: 'maps/generated/var-day.webm',
      ambient: { level: 1, baked: false },
      tokenCell: { a: 4, b: 4 },
    });
    await expect
      .poll(() => etatVariante(player).then((s) => s.videoReadyState), { timeout: 15000 })
      .toBeGreaterThanOrEqual(2);
    await expect
      .poll(() => etatVariante(gm).then((s) => s.videoReadyState), { timeout: 15000 })
      .toBeGreaterThanOrEqual(2);

    // Retour rapide WebM → Nuit fixe → Original (Jour)
    await gm.selectOption('#gm-variant-select', 'night');
    await gm.selectOption('#gm-variant-select', 'original-day');
    await expect.poll(() => etatVariante(player)).toMatchObject({
      activeVariantId: 'original-day',
      imageUrl: 'maps/generated/var-day.webp',
      videoUrl: null,
      videoDisplay: 'none',
      bgStatus: 'ready',
      ambient: { level: 1, baked: false },
      tokenCell: { a: 4, b: 4 },
    });

    // Vérifier ce qui a transité sur le fil : uniquement { levelId, variantId }
    const wireEvents = await player.evaluate(() =>
      /** @type {any} */ (window).__RPG_TEST_WIRE__.received.filter((/** @type {any} */ e) => e.type === 'level.variant')
    );
    expect(wireEvents.length).toBeGreaterThanOrEqual(3);
    for (const ev of wireEvents) {
      expect(Object.keys(ev.payload).sort()).toEqual(['levelId', 'variantId']);
    }

    // Brouillard et caméra intacts des deux côtés
    const fogApres = await player.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return store.getSessionFog('village-ext');
    });
    expect(fogApres).toBe(fogAvant);
    expect((await etatVariante(gm)).camera).toEqual(camGmAvant);
    expect((await etatVariante(player)).camera).toEqual(camPlayerAvant);
    expect(erreurs).toEqual([]);
    await context.close();
  });

  test('média en échec (image 404 et WebM 404) : aucun écran noir silencieux et retour à l’origine', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await installerRoutesMedias(context);
    const sessionId = `var-err-${Date.now()}`;
    const snap = makeSnapshot({ multiLevel: true });

    const player = await context.newPage();
    const gm = await context.newPage();
    /** @type {string[]} */
    const erreurs = [];
    gm.on('pageerror', (e) => erreurs.push(e.message));
    player.on('pageerror', (e) => erreurs.push(e.message));

    await installBrowserTransport(player, sessionId, snap);
    await installBrowserTransport(gm, sessionId, snap);
    await Promise.all([
      player.goto(`/player.html?session=${sessionId}`),
      gm.goto(`/gm.html?session=${sessionId}`),
    ]);
    await Promise.all([waitForApp(player), waitForApp(gm)]);
    await premiereVisionDuMj(player);
    await setPlayerTestVision(player, undefined, true);

    // Attendre que la variante d'origine (vert vif) soit peinte sur les deux écrans
    await expect
      .poll(async () => {
        const px = await lirePixelCarte(player);
        return px.g > px.r + 30;
      }, { timeout: 10000 })
      .toBe(true);

    // 1. Bascule vers image 404 : repli sur l'image précédente (toujours verte, pas neutre #34383f ni noir)
    await gm.selectOption('#gm-variant-select', 'broken-img');
    await expect.poll(() => etatVariante(gm).then((s) => s.bgStatus)).toBe('error');
    await expect.poll(() => etatVariante(player).then((s) => s.bgStatus)).toBe('error');
    await expect(gm.locator('#gm-level-status')).toContainText('indisponible');

    const pxPlayerSurErreur = await lirePixelCarte(player);
    expect(pxPlayerSurErreur.g, 'la tablette ne doit pas afficher d’écran noir sur image en échec')
      .toBeGreaterThan(pxPlayerSurErreur.r + 30);

    // 2. Bascule vers WebM 404 (avec poster valide) : repli automatique sur l'affiche
    await gm.selectOption('#gm-variant-select', 'broken-webm');
    await expect.poll(() => etatVariante(player)).toMatchObject({
      activeVariantId: 'broken-webm',
      bgStatus: 'ready',
      videoDisplay: 'none',
    });
    const pxPlayerWebmCasse = await lirePixelCarte(player);
    expect(pxPlayerWebmCasse.g).toBeGreaterThan(pxPlayerWebmCasse.r + 30);

    // 3. Retour propre à la variante d'origine
    await gm.selectOption('#gm-variant-select', 'original-day');
    await expect.poll(() => etatVariante(gm).then((s) => s.bgStatus)).toBe('ready');
    await expect.poll(() => etatVariante(player).then((s) => s.bgStatus)).toBe('ready');
    await expect(gm.locator('#gm-level-status')).toHaveText('');
    expect(erreurs).toEqual([]);
    await context.close();
  });

  test('une tablette qui rejoint APRÈS la bascule relit la variante active depuis le snapshot persisté', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await installerRoutesMedias(context);
    const sessionId = `var-late-${Date.now()}`;
    const snapInitial = makeSnapshot({ multiLevel: true });

    const gm = await context.newPage();
    await installBrowserTransport(gm, sessionId, snapInitial);
    await gm.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(gm);

    await gm.selectOption('#gm-variant-select', 'night');

    // Attendre que le snapshot MJ soit effectivement sauvegardé (debounce snapshotSaver)
    await expect
      .poll(
        () =>
          gm.evaluate(() => {
            const raw = /** @type {any} */ (window).__RPG_TEST_WIRE__.savedSnapshot;
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            return parsed.campaign?.levels?.[0]?.activeVariantId ?? null;
          }),
        { timeout: 10000 }
      )
      .toBe('night');

    const snapshotPersiste = await gm.evaluate(() =>
      JSON.parse(/** @type {any} */ (window).__RPG_TEST_WIRE__.savedSnapshot)
    );

    // Une nouvelle tablette rejoint uniquement avec l'instantané persisté (aucun événement `level.variant` reçu)
    const latePlayer = await context.newPage();
    await installBrowserTransport(latePlayer, `${sessionId}-rejoin`, snapshotPersiste);
    await latePlayer.goto(`/player.html?session=${sessionId}-rejoin`);
    await waitForApp(latePlayer);

    await expect.poll(() => etatVariante(latePlayer)).toMatchObject({
      activeVariantId: 'night',
      imageUrl: 'maps/generated/var-night.webp',
      videoUrl: null,
    });
    await context.close();
  });

  test('barre du haut MJ : aucun débordement à 1024 px et 1440 px avec multi-étages + variantes, et visible sur étage unique', async ({
    browser,
  }) => {
    for (const largeur of [1024, 1440]) {
      const context = await browser.newContext({ viewport: { width: largeur, height: 900 } });
      await installerRoutesMedias(context);
      const page = await context.newPage();
      await installBrowserTransport(page, `V${largeur}`.slice(0, 5), makeSnapshot({ multiLevel: true }));
      await page.goto('/gm.html');
      await waitForApp(page);

      await expect(page.locator('#gm-level-select')).toBeVisible();
      await expect(page.locator('#gm-variant-select')).toBeVisible();

      const mesure = await page.evaluate(() => {
        const topbar = /** @type {HTMLElement} */ (document.getElementById('gm-topbar'));
        const sel = /** @type {HTMLElement} */ (document.getElementById('gm-variant-select'));
        const rt = topbar.getBoundingClientRect();
        const rs = sel.getBoundingClientRect();
        return {
          scroll: topbar.scrollWidth,
          client: topbar.clientWidth,
          selectWidth: rs.width,
          selectOverflowRight: rs.right - rt.right,
        };
      });
      expect(mesure.scroll, `topbar ${largeur} px déborde`).toBeLessThanOrEqual(mesure.client);
      expect(mesure.selectWidth, `sélecteur variante trop étroit à ${largeur} px`).toBeGreaterThanOrEqual(48);
      expect(mesure.selectOverflowRight).toBeLessThan(1);
      await context.close();
    }

    // Carte à UN SEUL étage avec >= 2 variantes : la barre n'affiche que le sélecteur de variante
    const ctxSingle = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await installerRoutesMedias(ctxSingle);
    const pageSingle = await ctxSingle.newPage();
    await installBrowserTransport(pageSingle, 'SING1', makeSnapshot({ multiLevel: false }));
    await pageSingle.goto('/gm.html');
    await waitForApp(pageSingle);

    await expect(pageSingle.locator('#gm-level-bar')).toBeVisible();
    await expect(pageSingle.locator('#gm-level-group')).toBeHidden();
    await expect(pageSingle.locator('#gm-variant-group')).toBeVisible();
    await expect(pageSingle.locator('#gm-variant-select')).toBeVisible();
    await ctxSingle.close();
  });

  test('J-9 ambiance commune : « Nuit » bascule tous les étages qui l’ont, l’habillage reste propre à l’étage', async ({
    browser,
  }) => {
    const snap = makeSnapshot({ multiLevel: true });
    const [ext, etage] = /** @type {any[]} */ (snap.campaign.levels);
    ext.variants = [
      { id: 'original-day', label: 'Original (Jour)', imageUrl: 'maps/generated/var-day.webp', videoUrl: null, moment: 'day' },
      { id: 'night', label: 'Nuit', imageUrl: 'maps/generated/var-night.webp', videoUrl: null, moment: 'night' },
      { id: 'day-webm', label: 'Jour (animé)', imageUrl: 'maps/generated/var-day.webp', videoUrl: 'maps/generated/var-day.webm', moment: 'day' },
      { id: 'winter', label: 'Hiver', imageUrl: 'maps/generated/var-night.webp', videoUrl: null },
    ];
    etage.variants = [
      { id: 'etage-day', label: 'Original (Jour)', imageUrl: 'maps/generated/var-day.webp', videoUrl: null, moment: 'day' },
      { id: 'night', label: 'Nuit', imageUrl: 'maps/generated/var-night.webp', videoUrl: null, moment: 'night' },
    ];
    etage.activeVariantId = 'etage-day';

    const context = await browser.newContext({ viewport: { width: 1024, height: 900 } });
    await installerRoutesMedias(context);
    const sessionId = `amb-${Date.now()}`;
    const gm = await context.newPage();
    const player = await context.newPage();
    /** @type {string[]} */
    const erreurs = [];
    gm.on('pageerror', (e) => erreurs.push(`gm: ${e.message}`));
    player.on('pageerror', (e) => erreurs.push(`player: ${e.message}`));
    await installBrowserTransport(gm, sessionId, snap);
    await installBrowserTransport(player, sessionId, snap);
    await Promise.all([gm.goto(`/gm.html?session=${sessionId}`), player.goto(`/player.html?session=${sessionId}`)]);
    await Promise.all([waitForApp(gm), waitForApp(player)]);

    await expect(gm.locator('#gm-ambiance-select')).toBeVisible();
    const optionsAmbiance = await gm.locator('#gm-ambiance-select option:not([disabled])').evaluateAll((os) =>
      os.map((o) => /** @type {HTMLOptionElement} */ (o).value)
    );
    expect(optionsAmbiance).toEqual(['day', 'night', 'day-anim']);
    const optionsVariante = await gm.locator('#gm-variant-select option').evaluateAll((os) =>
      os.map((o) => /** @type {HTMLOptionElement} */ (o).value)
    );
    expect(optionsVariante, 'jour / nuit quittent le sélecteur de variante').toEqual(['', 'winter']);

    const variantesActives = (/** @type {import('@playwright/test').Page} */ page) =>
      page.evaluate(async () => {
        const store = await import('../js/state/store.js');
        return store.getCampaign()?.levels.map((l) => l.activeVariantId ?? null);
      });

    await gm.selectOption('#gm-ambiance-select', 'night');
    await expect.poll(() => variantesActives(gm)).toEqual(['night', 'night']);
    await expect.poll(() => variantesActives(player), { timeout: 8000 }).toEqual(['night', 'night']);
    await expect(gm.locator('#gm-variant-select')).toHaveValue('');

    // Un habillage ne touche que l'étage affiché ; l'ambiance n'en a plus.
    await gm.selectOption('#gm-variant-select', 'winter');
    await expect.poll(() => variantesActives(player), { timeout: 8000 }).toEqual(['winter', 'night']);
    await expect(gm.locator('#gm-ambiance-select')).toHaveValue('');

    // Retour au jour : l'habillage est remplacé (règle provisoire J-9), sur tous les étages.
    await gm.selectOption('#gm-ambiance-select', 'day');
    await expect.poll(() => variantesActives(player), { timeout: 8000 }).toEqual(['original-day', 'etage-day']);

    const mesure = await gm.evaluate(() => {
      const topbar = /** @type {HTMLElement} */ (document.getElementById('gm-topbar'));
      return { scroll: topbar.scrollWidth, client: topbar.clientWidth };
    });
    expect(mesure.scroll, 'topbar 1024 px déborde avec le sélecteur d’ambiance').toBeLessThanOrEqual(mesure.client);
    await expect(player.locator('#gm-ambiance-select')).toHaveCount(0);
    expect(erreurs).toEqual([]);
    await context.close();
  });
});
