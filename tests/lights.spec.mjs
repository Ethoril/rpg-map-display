// @ts-check
import { test, expect } from '@playwright/test';
import { installBrowserTransport, waitForApp } from './browserTestTransport.mjs';
import { createCampaign, createLevel, createToken } from '../js/core/schema.js';
import { VISION_MAX_RANGE_CELLS } from '../js/core/constants.js';

const snapshot = {
  campaign: {
    schemaVersion: 2, campaignId: 'lights', name: 'Lumières', links: [], templates: [],
    settings: {},
    levels: [{
      id: 'rdc', name: 'RDC', order: 0, imageUrl: '', videoUrl: null, animatedOverlays: [],
      pxPerCell: 100, widthCells: 12, heightCells: 8,
      grid: { type: 'square', offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: true },
      terrainCost: null, walls: [], portals: [], lights: [],
      ambient: { level: 0, baked: true },
    }],
    tokens: [{
      id: 'torch', levelId: 'rdc', cell: { a: 2, b: 2 }, sizeCells: 1, kind: 'npc', imageUrl: '',
      borderColor: '#ffcc66', label: 'Torche', hidden: false, visionBright: 0, visionDim: 0,
      emitsLight: null, speedCells: 0, playerMovable: false, locked: false, elevation: 0,
      markers: [], hp: null, health: 'unharmed',
    }],
  }, activeLevelId: 'rdc', selectedTokenId: null, activeHandout: null,
};

test('Lumière R3 : baked est visible et une torche republie la vision sans frame MJ', async ({ browser }) => {
  const context = await browser.newContext();
  const sessionId = `lights-${Date.now()}`;
  const gm = await context.newPage();
  const player = await context.newPage();
  await installBrowserTransport(gm, sessionId, snapshot);
  await installBrowserTransport(player, sessionId, snapshot);
  await gm.goto('/gm.html');
  await player.goto('/player.html');
  await waitForApp(gm);
  await waitForApp(player);

  // L'avertissement reste : l'étage se déclare cuit, et l'assombrir pourrait doubler sa
  // lumière. C'est un conseil.
  await expect(gm.locator('#gm-baked-warning')).toBeVisible();

  // ⭐ **Mais la bascule N'EST PLUS VERROUILLÉE — corrigé le 27/08/2026.**
  //
  // Ce test exigeait `toBeDisabled()`. Relevé sur les cinq exports réels du dépôt : Dungeon
  // Alchemist écrit `baked_lighting: true` **de jour comme de nuit**, et quel que soit le mode
  // d'export choisi — « lumière partout », « dans l'image », « dans le VTT ». Le drapeau ne
  // distingue rien, et il verrouillait cette bascule sur la TOTALITÉ des cartes du mainteneur :
  // il n'a jamais pu régler « Nuit » nulle part.
  //
  // ⛔ Un veto fondé sur un drapeau qui vaut toujours `true` n'est pas une garantie, c'est une
  // panne silencieuse. L'avertissement informe ; c'est le MJ qui tranche.
  await expect(gm.locator('#gm-ambient-day')).toBeEnabled();
  await expect(gm.locator('#gm-ambient-night')).toBeEnabled();

  // Et la bascule agit vraiment : régler « Nuit » sur un étage cuit écrit bien l'ambiante.
  await gm.click('#gm-ambient-night');
  await expect.poll(() => gm.evaluate(async () => {
    const store = await import('../js/state/store.js');
    return store.getRenderSnapshot().activeLevel?.ambient?.level;
  })).toBe(0);
  await expect(gm.locator('#gm-ambient-night')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => gm.evaluate(() =>
    /** @type {any} */ (window).__RPG_TEST_WIRE__.published.some((/** @type {any} */ e) => e.type === 'vision.update')
  )).toBe(true);

  const before = await gm.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.published.length);
  await gm.evaluate(async () => {
    /** @type {any} */ (window).requestAnimationFrame = () => 0;
    const store = await import('../js/state/store.js');
    store.updateToken('torch', { emitsLight: { range: 4, intensity: 1, color: '#ffcc66' } });
  });
  await expect.poll(() => gm.evaluate((count) =>
    /** @type {any} */ (window).__RPG_TEST_WIRE__.published.slice(count).some((/** @type {any} */ e) => e.type === 'vision.update'),
    before
  ), { timeout: 8000 }).toBe(true);
  await context.close();
});

/**
 * UX-07 — le curseur d'ambiance devient une bascule jour / nuit.
 *
 * Il offrait 21 positions de 0 à 1 par pas de 0,05, et le moteur n'en lisait **qu'une seule
 * chose** : `baked || level > 0`. 0,05 et 1,00 étaient rigoureusement indistinguables ; le seul
 * cran qui changeait quoi que ce soit était le passage par zéro. L'interface dit enfin ce que le
 * moteur fait.
 */
test('UX-07 : la bascule écrit 0 ou 1, et une campagne à 0,35 s\'affiche « jour »', async ({ page }) => {
  const sessionId = `ambiance-${Date.now()}`;
  // ⭐ Critère 2 : une campagne enregistrée AVANT ce changement porte une valeur fractionnaire —
  // et un `ambient.color` que plus rien ne lit. Les deux doivent traverser sans erreur.
  const heritee = {
    ...snapshot,
    campaign: {
      ...snapshot.campaign,
      levels: [
        {
          ...snapshot.campaign.levels[0],
          ambient: /** @type {any} */ ({ color: '#ffeecc', level: 0.35, baked: false }),
        },
      ],
    },
  };
  await installBrowserTransport(page, sessionId, heritee);
  await page.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(page);

  const jour = page.locator('#gm-ambient-day');
  const nuit = page.locator('#gm-ambient-night');

  await expect(jour, 'une ambiance à 0,35 est « jour » pour le moteur').toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(nuit).toHaveAttribute('aria-pressed', 'false');

  // Critère 1 : la bascule produit exactement les deux comportements que le moteur distingue.
  await nuit.click();
  await expect(nuit).toHaveAttribute('aria-pressed', 'true');
  await expect(jour).toHaveAttribute('aria-pressed', 'false');

  const apresNuit = await page.evaluate(async () => {
    const [store, fog] = await Promise.all([
      import('../js/state/store.js'),
      import('../js/render/layers/fogLayer.js'),
    ]);
    const level = store.getRenderSnapshot().activeLevel;
    return { level: level?.ambient?.level, eclaire: fog.isAmbientLit(/** @type {any} */ (level)) };
  });
  expect(apresNuit.level, 'la position « nuit » écrit exactement 0').toBe(0);
  expect(apresNuit.eclaire, 'et le moteur la lit comme éteinte').toBe(false);

  await jour.click();
  const apresJour = await page.evaluate(async () => {
    const [store, fog] = await Promise.all([
      import('../js/state/store.js'),
      import('../js/render/layers/fogLayer.js'),
    ]);
    const level = store.getRenderSnapshot().activeLevel;
    return { level: level?.ambient?.level, eclaire: fog.isAmbientLit(/** @type {any} */ (level)) };
  });
  expect(apresJour.level, 'la position « jour » écrit exactement 1').toBe(1);
  expect(apresJour.eclaire).toBe(true);

  // Les deux positions passent par le même événement réseau qu'avant, sans en inventer un.
  const publies = await page.evaluate(() =>
    /** @type {any} */ (window).__RPG_TEST_WIRE__.published
      .filter((/** @type {any} */ e) => e.type === 'level.ambient')
      .map((/** @type {any} */ e) => e.payload.ambient.level)
  );
  expect(publies).toEqual([0, 1]);
});

/**
 * Le besoin du mainteneur, mot pour mot : « je dois pouvoir en séance cocher ou décocher le
 * port d'une torche par un personnage ». `emitsLight` était déjà lu de bout en bout par le
 * moteur (`light.js`) mais rien ne l'écrivait en séance — le panneau MJ n'exposait aucune
 * torche sur un pion déjà posé.
 *
 * ⭐ **L'assertion porte sur l'EFFET, jamais sur l'état de la case à cocher.** Sur un étage à
 * ambiante nulle, allumer la torche d'un PJ doit changer ce que la table voit : la vision
 * publiée change. Une case cochée que le moteur ignorerait passerait au vert sur un test qui
 * ne lirait que le DOM ou le store — c'est le genre de faux vert déjà attrapé douze fois dans
 * ce dépôt.
 */
test('Panneau MJ : cocher/décocher la torche d\'un PJ republie la vision, et la portée saisie est celle qui part', async ({ page }) => {
  const sessionId = `torch-panel-${Date.now()}`;
  const pjSnapshot = {
    campaign: {
      ...snapshot.campaign,
      campaignId: 'torch-panel',
      tokens: [
        {
          id: 'pj1', levelId: 'rdc', cell: { a: 3, b: 3 }, sizeCells: 1, kind: 'pc', imageUrl: '',
          // ⚠ `visionDim` volontairement SOUS la portée de la torche (`TOKEN_TORCH_DEFAULT.range`,
          // 6) : la vision dans le noir vaut déjà de la vision sans lumière jusqu'à ce rayon-là,
          // donc une torche de même portée ne changerait rien au masque — et un test qui
          // constaterait « aucun changement » à tort serait exactement le faux vert redouté ici.
          borderColor: '#2563eb', label: 'Héros', hidden: false, visionBright: 0, visionDim: 2,
          emitsLight: null, speedCells: 6, playerMovable: false, locked: false, elevation: 0,
          markers: [], hp: null, health: 'unharmed',
        },
      ],
    },
    activeLevelId: 'rdc', selectedTokenId: 'pj1', activeHandout: null,
  };
  await installBrowserTransport(page, sessionId, pjSnapshot);
  await page.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(page);
  await page.click('.gm-tab-btn[data-tab="token-maker"]');
  // C-10 : vision et torche vivent dans un volet replié par défaut ; le MJ l'ouvre d'abord.
  await page.click('#gm-token-group-vision summary');

  await expect(page.locator('#token-edit-torch')).toBeEnabled();
  await expect(page.locator('#token-edit-torch')).not.toBeChecked();
  await expect(page.locator('#token-edit-torch-range')).toBeDisabled();

  /** PNG du masque de vision publié le plus récemment (le dernier `vision.update` reçu). */
  const dernierPng = () => page.evaluate(() => {
    const publies = /** @type {any} */ (window).__RPG_TEST_WIRE__.published.filter(
      (/** @type {any} */ e) => e.type === 'vision.update'
    );
    return publies.at(-1)?.payload?.png;
  });
  const pngAvant = await dernierPng();

  const before = await page.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.published.length);

  // Cocher : la portée par défaut (6) est déjà dans le champ, la torche s'allume.
  await page.check('#token-edit-torch');
  await expect(page.locator('#token-edit-torch-range')).toBeEnabled();
  await expect(page.locator('#token-edit-torch-range')).toHaveValue('6');

  await expect.poll(() => page.evaluate((count) =>
    /** @type {any} */ (window).__RPG_TEST_WIRE__.published.slice(count).some((/** @type {any} */ e) => e.type === 'vision.update'),
    before
  )).toBe(true);

  const rangeStore = await page.evaluate(async () =>
    (await import('../js/state/store.js')).getSelectedToken()?.emitsLight?.range
  );
  expect(rangeStore, 'la portée par défaut part bien dans le store/sur le réseau').toBe(6);
  const pngAllume = await dernierPng();
  expect(pngAllume, 'la torche allumée change le masque de vision publié').not.toBe(pngAvant);

  // Changer la portée d'une torche déjà allumée la republie avec la nouvelle portée.
  const beforeRange = await page.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.published.length);
  await page.fill('#token-edit-torch-range', '12');
  await page.locator('#token-edit-torch-range').dispatchEvent('change');
  await expect.poll(() => page.evaluate(async () => (await import('../js/state/store.js')).getSelectedToken()?.emitsLight?.range))
    .toBe(12);
  const rangePubliee = await page.evaluate((count) =>
    /** @type {any} */ (window).__RPG_TEST_WIRE__.published
      .slice(count)
      .filter((/** @type {any} */ e) => e.type === 'token.update')
      .map((/** @type {any} */ e) => e.payload.patch.emitsLight?.range),
    beforeRange
  );
  expect(rangePubliee, 'la portée saisie (12) est celle publiée sur le réseau').toContain(12);
  await expect.poll(dernierPng, 'la nouvelle portée change encore le masque de vision publié')
    .not.toBe(pngAllume);

  // ⛔ E-15 bis (02/10/2026) : le champ bornait la torche à 20 EN DUR quand le moteur acceptait
  // `VISION_MAX_RANGE_CELLS`. Une portée au-delà de 20, sous le plafond, doit passer.
  const porteeLongue = VISION_MAX_RANGE_CELLS - 5;
  await page.fill('#token-edit-torch-range', String(porteeLongue));
  await page.locator('#token-edit-torch-range').dispatchEvent('change');
  await expect.poll(() => page.evaluate(async () => (await import('../js/state/store.js')).getSelectedToken()?.emitsLight?.range))
    .toBe(porteeLongue);

  // Décocher ramène exactement à l'état d'avant : plus de source, le masque redevient identique.
  const beforeOff = await page.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.published.length);
  await page.uncheck('#token-edit-torch');
  await expect(page.locator('#token-edit-torch-range')).toBeDisabled();
  await expect.poll(() => page.evaluate((count) =>
    /** @type {any} */ (window).__RPG_TEST_WIRE__.published.slice(count).some((/** @type {any} */ e) => e.type === 'vision.update'),
    beforeOff
  )).toBe(true);
  const emitsLightApresExtinction = await page.evaluate(async () =>
    (await import('../js/state/store.js')).getSelectedToken()?.emitsLight
  );
  expect(emitsLightApresExtinction, 'décocher éteint bien la torche (emitsLight: null)').toBeNull();
  const pngEteint = await dernierPng();
  expect(pngEteint, 'et le masque de vision revient exactement à l\'état d\'avant la torche').toBe(pngAvant);
});

/**
 * Deuxième moitié du besoin : la vision dans le noir se règle aussi sur un pion déjà posé,
 * pas seulement à la création. Effet observé : la vision publiée change.
 */
test('Panneau MJ : modifier la vision dans le noir d\'un pion posé change la vision publiée', async ({ page }) => {
  const sessionId = `visiondim-panel-${Date.now()}`;
  const pjSnapshot = {
    campaign: {
      ...snapshot.campaign,
      campaignId: 'visiondim-panel',
      tokens: [
        {
          id: 'pj1', levelId: 'rdc', cell: { a: 3, b: 3 }, sizeCells: 1, kind: 'pc', imageUrl: '',
          borderColor: '#2563eb', label: 'Héros', hidden: false, visionBright: 0, visionDim: 6,
          emitsLight: null, speedCells: 6, playerMovable: false, locked: false, elevation: 0,
          markers: [], hp: null, health: 'unharmed',
        },
      ],
    },
    activeLevelId: 'rdc', selectedTokenId: 'pj1', activeHandout: null,
  };
  await installBrowserTransport(page, sessionId, pjSnapshot);
  await page.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(page);
  await page.click('.gm-tab-btn[data-tab="token-maker"]');
  // C-10 : vision et torche vivent dans un volet replié par défaut ; le MJ l'ouvre d'abord.
  await page.click('#gm-token-group-vision summary');

  await expect(page.locator('#token-edit-vision-dim')).toHaveValue('6');

  /** PNG du masque de vision publié le plus récemment. */
  const dernierPng = () => page.evaluate(() => {
    const publies = /** @type {any} */ (window).__RPG_TEST_WIRE__.published.filter(
      (/** @type {any} */ e) => e.type === 'vision.update'
    );
    return publies.at(-1)?.payload?.png;
  });
  const pngAvant = await dernierPng();

  const before = await page.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.published.length);
  await page.fill('#token-edit-vision-dim', '15');
  await page.locator('#token-edit-vision-dim').dispatchEvent('change');

  await expect.poll(() => page.evaluate(async () => (await import('../js/state/store.js')).getSelectedToken()?.visionDim))
    .toBe(15);
  await expect.poll(() => page.evaluate((count) =>
    /** @type {any} */ (window).__RPG_TEST_WIRE__.published.slice(count).some((/** @type {any} */ e) => e.type === 'vision.update'),
    before
  )).toBe(true);

  // ⭐ Et le masque lui-même doit AVOIR CHANGÉ : publier un evenement de vision qui n'honorerait
  // pas la nouvelle portée passerait au vert sur l'assertion ci-dessus.
  await expect.poll(dernierPng, 'la vision dans le noir portée à 15 change le masque publié')
    .not.toBe(pngAvant);
});

/**
 * La preuve réelle du stencil « vu sans lumière » (décision du mainteneur du 07/09/2026).
 *
 * ⛔ **Pourquoi un navigateur, et pas le mock de `lightLayer.test.mjs`.** Ce mock ne modélise
 * pas `globalCompositeOperation = 'saturation'` — il ne peut donc rien prouver sur la
 * désaturation elle-même, seulement sur les DÉCISIONS de la couche (quand elle peint, à
 * partir de quel cache). La composition réelle — un gris qui désature sans changer la
 * luminance — n'existe que dans un vrai Canvas 2D.
 *
 * Le montage passe par les VRAIES pièces de la règle tactique (`FogLayer.updateVision`,
 * `ExploredFog.composeVisible`, `LightLayer`), plutôt que par un masque visible fabriqué à la
 * main : c'est le stencil ∧ ¬champ qui est sous preuve, pas seulement son tampon.
 *
 * Géométrie : une lampe au centre de la case (2,2), portée 2 cases — bien en-deçà des 20
 * cases du plafond technique de ligne de vue, donc VUE quelle que soit la portée du PJ. Un PJ
 * en (7,7) avec `visionDim: 6` voit sa propre case dans le noir (Terme 2), à 707 px de la
 * lampe — largement hors de sa portée de 200 px. Aucun mur : la ligne de vue ne rogne rien.
 */
test('R… ⭐ VU SANS LUMIÈRE : la portée nocturne d’un PJ sort en gris, une source garde sa couleur', async ({ page }) => {
  /** @type {string[]} */
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.goto('/player.html');

  await page.addScriptTag({
    type: 'module',
    content: `
      import { FogLayer } from './js/render/layers/fogLayer.js';
      import { LightLayer } from './js/render/layers/light.js';
      import { gridFor } from './js/grid/index.js';
      import { createLevel, createToken } from './js/core/schema.js';
      import { ExploredFog } from './js/vision/fog.js';

      const level = createLevel({
        id: 'rdc', widthCells: 10, heightCells: 10, pxPerCell: 100,
        ambient: { level: 0, baked: false },
        lights: [{ id: 'l1', at: { cellX: 2, cellY: 2 }, range: 2, intensity: 1, color: '#ffffff' }],
      });
      const grid = gridFor(level);
      const pj = createToken({ id: 'pj1', levelId: 'rdc', kind: 'pc', cell: { a: 7, b: 7 }, visionDim: 6 });

      const fogLayer = new FogLayer();
      fogLayer.updateVision(grid, level, [pj], { segments: [] });

      const lightLayer = new LightLayer();
      lightLayer.update(grid, level, [pj], { segments: [] });

      const origin0 = grid.mapFromCellPoint({ cellX: 0, cellY: 0 });
      const origin1 = grid.mapFromCellPoint({ cellX: 1, cellY: 0 });
      const originY1 = grid.mapFromCellPoint({ cellX: 0, cellY: 1 });
      // ⚠ E-11 : deux echelles, une par axe. Ici la grille est CARREE — createLevel sans
      // propriete grid, donc de type square : les deux echelles sont egales, d ou le meme
      // calcul deux fois. ⛔ Pas de backtick dans ce commentaire : il vit DANS un template
      // literal injecte par addScriptTag, et un backtick y refermerait la chaine.
      const gridScaleX = Math.abs(origin1.x - origin0.x);
      const gridScaleY = Math.abs(originY1.y - origin0.y);

      const visibleFog = new ExploredFog(level.widthCells, level.heightCells);
      visibleFog.composeVisible({
        losPolygons: fogLayer.getLosPolygons(),
        nearPolygons: fogLayer.getNearPolygons(),
        litCanvas: lightLayer.getReachCanvas(),
        mapOrigin: origin0,
        gridScaleX,

        gridScaleY,
      });

      // Scène RÉELLE, à une couleur franche connue et UNIFORME sur toute la carte —
      // seule façon de comparer deux points de la même image sans qu'un décor déjà gris
      // n'affaiblisse l'assertion.
      const scene = document.createElement('canvas');
      scene.width = 1000; scene.height = 1000;
      const ctx = scene.getContext('2d');
      const brut = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);

      ctx.fillStyle = 'rgb(200, 60, 30)';
      ctx.fillRect(0, 0, scene.width, scene.height);
      const decorAvant = brut(250, 250); // vérifie la fixture AVANT toute lumière

      lightLayer.render(ctx, grid, level, { role: 'players', visibleCanvas: visibleFog.canvas });

      window.__mesuresNocturnes = {
        decorAvant,
        eclaire: brut(250, 250),     // au centre de la lampe
        nonEclaire: brut(750, 850),  // portée nocturne du PJ, à 707+ px de la lampe
      };
    `,
  });

  await page.waitForFunction(() => Boolean(/** @type {any} */ (window).__mesuresNocturnes));
  const { decorAvant, eclaire, nonEclaire } = await page.evaluate(
    () => /** @type {any} */ (window).__mesuresNocturnes
  );

  // ⭐ D'abord, la fixture : sa couleur est bien franche (canaux nettement inégaux), sans quoi
  // les deux assertions suivantes seraient creuses. Relu sur la scène AVANT tout rendu, pas
  // seulement supposé : (200, 60, 30), soit 170 d'écart entre R et B et 140 entre R et V.
  expect(decorAvant[0], 'fixture : rouge franc').toBe(200);
  expect(decorAvant[1], 'fixture : vert franc').toBe(60);
  expect(decorAvant[2], 'fixture : bleu franc').toBe(30);

  // Point A — dans la source : la couleur d'origine SURVIT (canaux nettement inégaux).
  // Une modulation par une lumière blanche ne peut qu'échelonner les trois canaux ensemble,
  // jamais les égaliser.
  expect(Math.abs(eclaire[0] - eclaire[1]), 'éclairé : R et V doivent rester nettement inégaux').toBeGreaterThan(60);
  expect(Math.abs(eclaire[0] - eclaire[2]), 'éclairé : R et B doivent rester nettement inégaux').toBeGreaterThan(60);

  // Point B — la portée nocturne du PJ, hors de portée de la lampe : VISIBLE (le plancher
  // l'empêche de tomber à noir) ET désaturé (R ≈ G ≈ B, à quelques unités près).
  const somme = nonEclaire[0] + nonEclaire[1] + nonEclaire[2];
  expect(somme, '⛔ vu sans lumière ne doit PAS être noir').toBeGreaterThan(15);
  expect(Math.abs(nonEclaire[0] - nonEclaire[1]), 'vision nocturne : R ≈ V').toBeLessThan(6);
  expect(Math.abs(nonEclaire[1] - nonEclaire[2]), 'vision nocturne : V ≈ B').toBeLessThan(6);
  expect(Math.abs(nonEclaire[0] - nonEclaire[2]), 'vision nocturne : R ≈ B').toBeLessThan(6);

  expect(erreurs).toEqual([]);
});

/**
 * La preuve en pixels du SEUIL de désaturation (décision du mainteneur du 10/09/2026).
 *
 * Mot pour mot, en séance : « avec un pion PJ qui est dans le noir, quand j'ajoute une lumière
 * ça modifie bien son champ de vision, ce qui est cool. Mais il continue à voir en niveaux de
 * gris alors que dans le champ de la lumière il devrait voir en couleur. »
 *
 * Même montage géométrique que le test « VU SANS LUMIÈRE » ci-dessus : lampe au centre de la
 * case (2,2), portée 2 cases (200 px, `pxPerCell: 100`), donc centrée en (200, 200). Le point
 * `(300, 200)` est à 100 px du centre — exactement la MI-RAYON du halo, alpha du champ brut
 * mesuré 0,47 (dégradé linéaire à 64 sommets, pas exactement 0,5). Avant le correctif,
 * `destination-out` par le champ BRUT y laissait la majorité du gris résiduel. Le point
 * `(390, 200)`, à 190 px (0,95 du rayon), reste dans la frange extérieure où le champ AMPLIFIÉ
 * n'a pas encore saturé — le dégradé doit y survivre, en comparatif seulement : la valeur
 * absolue dépend de la composition native `saturation` du navigateur, pas modélisable à la
 * main.
 *
 * ⚠ **`visionDim: 20` (le plafond), pas 6 comme le test précédent.** Sondé (mesure directe
 * du canvas) : avec `visionDim: 6`, le PJ à (7,7) est à 640 px du point mi-rayon, hors de son
 * disque de vision nocturne (600 px) — le masque visible s'y limite alors à `LoS ∩ éclairé`,
 * dont l'alpha suit lui-même le champ, ce qui mêle « visibilité partielle » et « gain de
 * désaturation » dans le même nombre et masque la mutation (a). Au plafond, le disque de
 * vision nocturne couvre tout le halo : le masque y est mesuré PLEINEMENT opaque (255), et
 * seul le gain de désaturation explique la différence mi-rayon / frange.
 */
test('R… ⭐ SEUIL DE COULEUR : à MI-RAYON d’un halo, la couleur est déjà revenue (gain de désaturation)', async ({ page }) => {
  /** @type {string[]} */
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.goto('/player.html');

  await page.addScriptTag({
    type: 'module',
    content: `
      import { FogLayer } from './js/render/layers/fogLayer.js';
      import { LightLayer } from './js/render/layers/light.js';
      import { gridFor } from './js/grid/index.js';
      import { createLevel, createToken } from './js/core/schema.js';
      import { ExploredFog } from './js/vision/fog.js';

      const level = createLevel({
        id: 'rdc', widthCells: 10, heightCells: 10, pxPerCell: 100,
        ambient: { level: 0, baked: false },
        lights: [{ id: 'l1', at: { cellX: 2, cellY: 2 }, range: 2, intensity: 1, color: '#ffffff' }],
      });
      const grid = gridFor(level);
      // ⭐ visionDim au PLAFOND (20 cases) : le disque de vision nocturne du PJ (Terme 2) couvre
      // alors tout le halo de la lampe, et le masque visible y est PLEINEMENT opaque partout —
      // découplé de l'alpha du champ. Sans ce découplage, le masque visible se limiterait à
      // (LoS ∩ éclairé) dans cette zone, dont l'alpha suit lui-même le champ : la comparaison
      // mi-rayon / frange se ferait alors sur un stencil déjà atténué par la visibilité, pas
      // seulement par le gain de désaturation — un mauvais test masquerait la mutation (a).
      const pj = createToken({ id: 'pj1', levelId: 'rdc', kind: 'pc', cell: { a: 7, b: 7 }, visionDim: 20 });

      const fogLayer = new FogLayer();
      fogLayer.updateVision(grid, level, [pj], { segments: [] });

      const lightLayer = new LightLayer();
      lightLayer.update(grid, level, [pj], { segments: [] });

      const origin0 = grid.mapFromCellPoint({ cellX: 0, cellY: 0 });
      const origin1 = grid.mapFromCellPoint({ cellX: 1, cellY: 0 });
      const originY1 = grid.mapFromCellPoint({ cellX: 0, cellY: 1 });
      // ⚠ E-11 : deux echelles, une par axe. Ici la grille est CARREE — createLevel sans
      // propriete grid, donc de type square : les deux echelles sont egales, d ou le meme
      // calcul deux fois. ⛔ Pas de backtick dans ce commentaire : il vit DANS un template
      // literal injecte par addScriptTag, et un backtick y refermerait la chaine.
      const gridScaleX = Math.abs(origin1.x - origin0.x);
      const gridScaleY = Math.abs(originY1.y - origin0.y);

      const visibleFog = new ExploredFog(level.widthCells, level.heightCells);
      visibleFog.composeVisible({
        losPolygons: fogLayer.getLosPolygons(),
        nearPolygons: fogLayer.getNearPolygons(),
        litCanvas: lightLayer.getReachCanvas(),
        mapOrigin: origin0,
        gridScaleX,

        gridScaleY,
      });

      const scene = document.createElement('canvas');
      scene.width = 1000; scene.height = 1000;
      const ctx = scene.getContext('2d');
      const brut = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);

      ctx.fillStyle = 'rgb(200, 60, 30)';
      ctx.fillRect(0, 0, scene.width, scene.height);

      // ⚠ HALO neutralisé ici, et seulement ici (02/10/2026). Ce test isole le stencil de
      // DÉSATURATION ; le halo d'une lampe blanche ajoute du blanc en screen, plus au mi-rayon
      // qu'en frange, ce qui fait baisser la saturation mesurée par construction et mêlerait deux
      // mécanismes dans le même nombre. Le halo a ses propres tests (lightLayer.test.mjs, H1-H10).
      lightLayer._field.glowCount = 0;
      lightLayer.render(ctx, grid, level, { role: 'players', visibleCanvas: visibleFog.canvas });

      window.__mesuresSeuilCouleur = {
        miRayon: brut(300, 200),   // 100 px du centre (200,200) : mi-rayon, alpha brut ≈ 0,47
        frange: brut(360, 200),    // 160 px du centre : frange extérieure, alpha brut ≈ 0,16
      };
    `,
  });

  await page.waitForFunction(() => Boolean(/** @type {any} */ (window).__mesuresSeuilCouleur));
  const { miRayon, frange } = await page.evaluate(
    () => /** @type {any} */ (window).__mesuresSeuilCouleur
  );

  // ⭐ Test 1 du brief, celui qui compte : à MI-RAYON, la couleur doit être revenue — canaux
  // nettement inégaux, exactement comme au centre de la lampe (voir le test précédent).
  // ⛔ Preuve par mutation (a) : revenir au champ BRUT pour le `destination-out` du stencil
  // couleur fait rougir ces deux assertions (le point retombe à moitié gris).
  const ecartRV = Math.abs(miRayon[0] - miRayon[1]);
  const ecartRB = Math.abs(miRayon[0] - miRayon[2]);
  expect(ecartRV, `mi-rayon : R et V doivent rester nettement inégaux (obtenu ${miRayon})`).toBeGreaterThan(60);
  expect(ecartRB, `mi-rayon : R et B doivent rester nettement inégaux (obtenu ${miRayon})`).toBeGreaterThan(60);

  // Test 2 du brief : la frange extérieure garde un dégradé — en COMPARATIF, jamais en seuil
  // absolu, puisque la composition `saturation` réelle du navigateur n'est pas modélisable à
  // la main. ⚠ **L'écart BRUT (R−V) ne suffit pas** : la frange est aussi plus SOMBRE que le
  // mi-rayon (moins de champ à multiplier), ce qui réduit l'écart brut par simple assombrissement
  // — indépendamment de toute désaturation, et ça a fait passer une mutation (b) inaperçue à la
  // première écriture de ce test. L'indicateur qui isole la SATURATION de la LUMINOSITÉ est le
  // rapport `|R−V| / (R+V+B)` : invariant à un assombrissement uniforme, il chute vers 0 quand un
  // gris s'y mélange. Le point à 0,8 du rayon doit rester MOINS saturé, au sens de ce rapport,
  // que le mi-rayon (déjà pleinement saturé, alpha amplifié ≥ 1).
  /** @param {number[]} rgb */
  const saturation = ([r, v, b]) => {
    const somme = r + v + b;
    return somme > 0 ? Math.abs(r - v) / somme : 0;
  };
  const saturationMiRayon = saturation(miRayon);
  const saturationFrange = saturation(frange);
  // ⛔ Preuve par mutation (b) : un gain énorme (100) sature aussi la frange — l'écart chute à
  // ~0 et cette assertion rougit. Marge de 0,05 : mesuré 0,376 (code fixé) contre 0,479 (gain
  // 100, quasi identique au 0,477 du mi-rayon) — largement au-delà du bruit de mesure.
  expect(
    saturationMiRayon - saturationFrange,
    `frange (${saturationFrange.toFixed(3)}) doit être MOINS saturée que mi-rayon (${saturationMiRayon.toFixed(3)}) — obtenu mi-rayon=${miRayon}, frange=${frange}`
  ).toBeGreaterThan(0.05);

  expect(erreurs).toEqual([]);
});

// C-2, tranche 2 — les GESTES : basculer, poser, supprimer.
//
// ⭐ Chaque test précharge sa campagne via `installBrowserTransport` (INSTANTANÉ de transport),
// PAS via un `store.loadCampaign` après coup — c'est le piège documenté en tête de ce fichier
// pour `portals.spec.mjs` : `__RPG_TEST_WIRE__`, qui journalise ce qui est publié, n'existe que
// si le transport de test est injecté par `addInitScript` AVANT le premier script de la page.
// Un chargement tardif via `store.loadCampaign` laisserait `__RPG_TEST_WIRE__` absent.

test('C-2 : un tap MJ sur une lampe la bascule, et le champ lumineux se recompose (effet, pas seulement l\'état)', async ({ page }) => {
  const sessionId = `light-toggle-${Date.now()}`;
  const level = createLevel({
    id: 'level-toggle',
    name: 'Toggle',
    pxPerCell: 100,
    widthCells: 10,
    heightCells: 10,
    ambient: { level: 0, baked: false },
    lights: [{ id: 'l1', at: { cellX: 5.5, cellY: 5.5 }, range: 4, intensity: 1, color: '#ffffff', shadows: false, on: true }],
  });
  // ⚠ Un PJ est nécessaire pour que la ligne de vue atteigne la case de la lampe — sans lui,
  // `fogLayer` ne calcule aucune ligne de vue et le masque reste vide quel que soit l'état de la
  // lampe. ⛔ `visionDim: 0` est tout aussi délibéré : la vision propre dans le noir
  // (`nearPolygons`) s'AJOUTE SANS CONDITION au masque (`js/vision/fog.js`) — si elle couvrait
  // déjà la case de la lampe, la case resterait visible que la lampe soit allumée ou pas, et
  // l'assertion « le masque a changé » serait creuse. Loin du PJ, seule `(ligne de vue ∩
  // éclairé)` peut rendre cette case visible : c'est le terme que la bascule doit faire bouger.
  const pj = createToken({ id: 'pj1', levelId: 'level-toggle', cell: { a: 1, b: 1 }, kind: 'pc', visionDim: 0 });
  await installBrowserTransport(page, sessionId, {
    campaign: createCampaign({ campaignId: 'c-toggle', levels: [level], tokens: [pj] }),
    activeLevelId: 'level-toggle',
    selectedTokenId: null,
  });
  await page.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(page);

  /** PNG du masque de vision publié le plus récemment. */
  const dernierPng = () => page.evaluate(() => {
    const publies = /** @type {any} */ (window).__RPG_TEST_WIRE__?.published ?? [];
    return publies.filter((/** @type {any} */ e) => e.type === 'vision.update').at(-1)?.payload?.png;
  });

  // Attend que la passe d'autorité déclenchée par `loadCampaign` ait publié sa première vision,
  // sans quoi `pngAvant` serait `undefined` et l'assertion « a changé » serait creuse.
  await expect.poll(dernierPng).not.toBeUndefined();
  const pngAvant = await dernierPng();
  const onAvant = await page.evaluate(async () =>
    (await import('../js/state/store.js')).getCampaign()?.levels[0].lights[0].on
  );
  expect(onAvant, 'fixture : la lampe part allumée').toBe(true);

  // Tap en plein sur le centre de la case de la lampe (5,5) → (550, 550).
  await page.evaluate(() => {
    /** @type {any} */ (window).__RPG_APP__.pointerInput.emit({
      type: 'tap',
      screenPos: { x: 550, y: 550 },
      mapPos: { x: 550, y: 550 },
    });
  });

  const onApres = await page.evaluate(async () =>
    (await import('../js/state/store.js')).getCampaign()?.levels[0].lights[0].on
  );
  expect(onApres, 'la lampe est éteinte').toBe(false);

  const publieToggle = await page.evaluate(() =>
    /** @type {any} */ (window).__RPG_TEST_WIRE__.published.some(
      (/** @type {any} */ e) => e.type === 'light.toggle' && e.payload.on === false && e.payload.lightId === 'l1'
    )
  );
  expect(publieToggle, 'light.toggle est publié avec l\'état ABSOLU').toBe(true);

  // ⭐ L'assertion qui compte : l'EFFET, pas l'état lu seul. Une bascule que le moteur
  // ignorerait (champ lumineux non recomposé) passerait au vert sur les deux assertions
  // ci-dessus sans que rien n'ait changé à l'écran.
  await expect.poll(dernierPng, 'éteindre la lampe change le masque de vision publié').not.toBe(pngAvant);
});

test('C-2 : l\'arbitrage à trois — le plus proche gagne, sans ordre de branche privilégié', async ({ page }) => {
  const sessionId = `light-arbitrage-${Date.now()}`;
  const level = createLevel({
    id: 'level-arbitrage',
    name: 'Arbitrage',
    pxPerCell: 100,
    widthCells: 20,
    heightCells: 20,
    ambient: { level: 1, baked: false },
    // Cas A (780, 750) : lampe à 10, porte à 15, pion à 20 — la lampe est la plus proche des
    // TROIS et doit l'emporter.
    lights: [
      { id: 'l-close', at: { cellX: 7.9, cellY: 7.5 }, range: 4, intensity: 1, color: '#ffffff', shadows: false, on: true },
      // Cas B (1000, 1000) : à portée d'un pion pile sous le doigt (dist 0) ET d'une lampe
      // dans sa tolérance (dist 15) — le pion doit gagner malgré la lampe candidate.
      { id: 'l-near-token', at: { cellX: 9.85, cellY: 10 }, range: 4, intensity: 1, color: '#ffffff', shadows: false, on: true },
    ],
    portals: [
      { id: 'door-far', a: { cellX: 7.65, cellY: 7 }, b: { cellX: 7.65, cellY: 8 }, state: 'closed', freestanding: false },
    ],
  });
  const tokenFar = createToken({ id: 'npc-far', levelId: 'level-arbitrage', cell: { a: 8, b: 7 }, kind: 'npc' });
  const tokenAtTap = createToken({ id: 'npc-under-tap', levelId: 'level-arbitrage', cell: { a: 10, b: 10 }, kind: 'npc' });
  await installBrowserTransport(page, sessionId, {
    campaign: createCampaign({ campaignId: 'c-arbitrage', levels: [level], tokens: [tokenFar, tokenAtTap] }),
    activeLevelId: 'level-arbitrage',
    selectedTokenId: null,
  });
  await page.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(page);

  // Cas A : (780, 750) — la lampe (dist 10) bat la porte (dist 15) et le pion (dist 20).
  await page.evaluate(() => {
    /** @type {any} */ (window).__RPG_APP__.pointerInput.emit({
      type: 'tap',
      screenPos: { x: 780, y: 750 },
      mapPos: { x: 780, y: 750 },
    });
  });

  const apresCasA = await page.evaluate(async () => {
    const store = await import('../js/state/store.js');
    const level = store.getCampaign()?.levels[0];
    return {
      lightOn: level?.lights.find((/** @type {any} */ l) => l.id === 'l-close')?.on,
      portalState: level?.portals[0].state,
      selectedTokenId: store.getState().selectedTokenId,
    };
  });
  expect(apresCasA.lightOn, 'la lampe la plus proche des trois est basculée').toBe(false);
  expect(apresCasA.portalState, 'la porte, plus loin, ne bouge pas').toBe('closed');
  expect(apresCasA.selectedTokenId, 'aucun pion n\'est sélectionné').toBeNull();

  // Cas B : (1000, 1000) — pile sur le pion `npc-under-tap` (dist 0), avec une lampe
  // `l-near-token` dans sa tolérance (dist 15). Le pion doit gagner.
  await page.evaluate(() => {
    /** @type {any} */ (window).__RPG_APP__.pointerInput.emit({
      type: 'tap',
      screenPos: { x: 1000, y: 1000 },
      mapPos: { x: 1000, y: 1000 },
    });
  });

  const apresCasB = await page.evaluate(async () => {
    const store = await import('../js/state/store.js');
    const level = store.getCampaign()?.levels[0];
    return {
      lightOn: level?.lights.find((/** @type {any} */ l) => l.id === 'l-near-token')?.on,
      selectedTokenId: store.getState().selectedTokenId,
    };
  });
  expect(apresCasB.selectedTokenId, 'le pion pile sous le doigt gagne').toBe('npc-under-tap');
  expect(apresCasB.lightOn, 'et la lampe voisine, plus loin, n\'est PAS basculée').toBe(true);
});

test('C-2 : poser crée la lampe exactement à la case tapée', async ({ page }) => {
  const sessionId = `light-place-${Date.now()}`;
  const level = createLevel({ id: 'level-place', name: 'Place', pxPerCell: 100, widthCells: 10, heightCells: 10 });
  await installBrowserTransport(page, sessionId, {
    campaign: createCampaign({ campaignId: 'c-place', levels: [level] }),
    activeLevelId: 'level-place',
    selectedTokenId: null,
  });
  await page.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(page);

  await page.evaluate(() => {
    /** @type {any} */ (window).__RPG_APP__.gmPanel.setActiveTool('light-place');
  });

  // Case tapée : (250, 250) → case (2, 2) (floor(250/100)).
  await page.evaluate(() => {
    /** @type {any} */ (window).__RPG_APP__.pointerInput.emit({
      type: 'tap',
      screenPos: { x: 250, y: 250 },
      mapPos: { x: 250, y: 250 },
    });
  });

  const apres = await page.evaluate(async () => {
    const store = await import('../js/state/store.js');
    const lights = store.getCampaign()?.levels[0].lights ?? [];
    return lights.map((/** @type {any} */ l) => ({ id: l.id, at: l.at, on: l.on, range: l.range, color: l.color }));
  });
  expect(apres.length, 'une seule lampe a été créée').toBe(1);
  // ⭐ Égalité avec la case VISÉE, pas seulement « différent de (0,0) ».
  expect(apres[0].at).toEqual({ cellX: 2.5, cellY: 2.5 });
  expect(apres[0].on, 'une lampe posée est allumée par défaut').toBe(true);

  const publie = await page.evaluate(() =>
    /** @type {any} */ (window).__RPG_TEST_WIRE__.published.find(
      (/** @type {any} */ e) => e.type === 'light.place'
    )
  );
  expect(publie?.payload?.levelId).toBe('level-place');
  expect(publie?.payload?.light?.at).toEqual({ cellX: 2.5, cellY: 2.5 });
});

test('C-2 : supprimer retire la lampe, et le rejeu converge sans lever', async ({ page }) => {
  const sessionId = `light-delete-${Date.now()}`;
  const level = createLevel({
    id: 'level-delete', name: 'Delete', pxPerCell: 100, widthCells: 10, heightCells: 10,
    lights: [{ id: 'l1', at: { cellX: 3.5, cellY: 3.5 }, range: 4, intensity: 1, color: '#ffffff', shadows: false, on: true }],
  });
  await installBrowserTransport(page, sessionId, {
    campaign: createCampaign({ campaignId: 'c-delete', levels: [level] }),
    activeLevelId: 'level-delete',
    selectedTokenId: null,
  });
  await page.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(page);

  await page.evaluate(() => {
    /** @type {any} */ (window).__RPG_APP__.gmPanel.setActiveTool('light-delete');
  });

  // Tap au centre de la case (3,3) → (350, 350).
  await page.evaluate(() => {
    /** @type {any} */ (window).__RPG_APP__.pointerInput.emit({
      type: 'tap',
      screenPos: { x: 350, y: 350 },
      mapPos: { x: 350, y: 350 },
    });
  });

  const apresSuppression = await page.evaluate(async () =>
    (await import('../js/state/store.js')).getCampaign()?.levels[0].lights.length
  );
  expect(apresSuppression, 'la lampe a été retirée, sans confirmation').toBe(0);

  const publie = await page.evaluate(() =>
    /** @type {any} */ (window).__RPG_TEST_WIRE__.published.some(
      (/** @type {any} */ e) => e.type === 'light.delete' && e.payload.lightId === 'l1'
    )
  );
  expect(publie).toBe(true);

  // Rejeu : `store.removeLight` sur une lampe déjà absente converge — `false`, sans lever.
  const rejeu = await page.evaluate(async () => {
    const store = await import('../js/state/store.js');
    try {
      return { ok: true, removed: store.removeLight('level-delete', 'l1') };
    } catch (e) {
      return { ok: false, message: /** @type {Error} */ (e).message };
    }
  });
  expect(rejeu).toEqual({ ok: true, removed: false });
});

test('C-2 : light.place sur une lampe éteinte qui existe déjà la laisse ÉTEINTE (un champ, un écrivain)', async ({ page }) => {
  const sessionId = `light-place-preserve-on-${Date.now()}`;
  await page.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(page);

  const onApresRepose = await page.evaluate(async () => {
    const [store, schema] = await Promise.all([
      import('../js/state/store.js'),
      import('../js/core/schema.js'),
    ]);
    const level = schema.createLevel(/** @type {any} */ ({
      id: 'level-preserve', name: 'Preserve', pxPerCell: 100, widthCells: 10, heightCells: 10,
      lights: [{ id: 'l1', at: { cellX: 1.5, cellY: 1.5 }, range: 4, intensity: 1, color: '#ffffff', shadows: false, on: true }],
    }));
    const campaign = schema.createCampaign({ levels: [level] });
    store.loadCampaign(campaign);

    // La lampe est éteinte par `light.toggle`...
    store.setLightState('level-preserve', 'l1', false);

    // ...puis « reposée » par `light.place`, au même identifiant, avec `on: true` dans les
    // données — comme le ferait un MJ qui tape à nouveau la même case avec l'outil « Poser ».
    store.placeLight('level-preserve', {
      id: 'l1', at: { cellX: 1.5, cellY: 1.5 }, range: 6, intensity: 1, color: '#ffdca8', shadows: true, on: true,
    });

    return store.getCampaign()?.levels[0].lights.find((/** @type {any} */ l) => l.id === 'l1')?.on;
  });

  expect(onApresRepose, 'light.place ne touche jamais `on` sur une lampe existante').toBe(false);
});

test('C-2 : les joueurs n\'ont aucun chemin vers la bascule — un tap sur une lampe ne publie rien et ne change rien', async ({ page }) => {
  const sessionId = `light-player-notouch-${Date.now()}`;
  const playerPage = page;
  await playerPage.goto(`/player.html?session=${sessionId}`);
  await waitForApp(playerPage);

  await playerPage.evaluate(async () => {
    const [store, schema] = await Promise.all([
      import('../js/state/store.js'),
      import('../js/core/schema.js'),
    ]);
    const level = schema.createLevel(/** @type {any} */ ({
      id: 'level-player', name: 'Player', pxPerCell: 100, widthCells: 10, heightCells: 10,
      lights: [{ id: 'l1', at: { cellX: 5.5, cellY: 5.5 }, range: 4, intensity: 1, color: '#ffffff', shadows: false, on: true }],
    }));
    const campaign = schema.createCampaign({ levels: [level] });
    store.loadCampaign(campaign);
  });

  // Tap en plein sur le centre de la case de la lampe (5,5) → (550, 550), côté JOUEURS.
  await playerPage.evaluate(() => {
    /** @type {any} */ (window).__RPG_APP__.pointerInput.emit({
      type: 'tap',
      screenPos: { x: 550, y: 550 },
      mapPos: { x: 550, y: 550 },
    });
  });

  const apres = await playerPage.evaluate(async () => {
    const store = await import('../js/state/store.js');
    return {
      on: store.getCampaign()?.levels[0].lights[0].on,
      publieToggle: /** @type {any} */ (window).__RPG_TEST_WIRE__?.published?.some(
        (/** @type {any} */ e) => e.type === 'light.toggle'
      ) ?? false,
    };
  });
  expect(apres.on, 'la lampe reste allumée : les joueurs ne peuvent pas la basculer').toBe(true);
  expect(apres.publieToggle, 'aucun light.toggle ne part côté joueurs').toBe(false);
});

// C-2, tranche 3 — le GLISSER de lampe.
//
// ⭐ Ces quatre tests pilotent de VRAIS événements pointer sur le canvas, pas
// `pointerInput.emit({ type: 'dragLight' })` comme les tests de tap ci-dessus. C'est délibéré :
// une intention émise à la main court-circuiterait `canStartLightDrag`, donc l'arbitrage
// pion/lampe/porte — précisément le mécanisme que le test 3 doit éprouver.

/**
 * Position PAGE (le repère de `page.mouse`) d'un point CARTE, calculée par la VRAIE caméra de
 * la page : ni les tests ni cette suite ne rejouent la conversion carte→écran.
 *
 * @param {import('@playwright/test').Page} page
 * @param {{x: number, y: number, width: number, height: number}} box Boîte du canvas
 * @param {{x: number, y: number}} mapPos
 * @returns {Promise<{x: number, y: number}>}
 */
async function pagePointFor(page, box, mapPos) {
  const p = await page.evaluate(
    (m) => /** @type {any} */ (window).__RPG_APP__.camera.mapToScreen(m),
    mapPos
  );
  const dedans = p.screenX >= 0 && p.screenX <= box.width && p.screenY >= 0 && p.screenY <= box.height;
  expect(
    dedans,
    `le point carte (${mapPos.x}, ${mapPos.y}) doit tomber DANS le canvas pour être atteignable à la souris — obtenu (${p.screenX}, ${p.screenY}) dans ${box.width}x${box.height}`
  ).toBe(true);
  return { x: box.x + p.screenX, y: box.y + p.screenY };
}

/**
 * Boîte du canvas MJ, non nulle.
 * @param {import('@playwright/test').Page} page
 */
async function boardBox(page) {
  const box = await page.locator('#board').boundingBox();
  if (!box) throw new Error('#board boundingBox est null');
  return box;
}

/**
 * Ce qui a réellement été publié, filtré par type.
 * @param {import('@playwright/test').Page} page
 * @param {string} type
 * @returns {Promise<any[]>}
 */
function publishedOfType(page, type) {
  return page.evaluate(
    (t) =>
      (/** @type {any} */ (window).__RPG_TEST_WIRE__?.published ?? []).filter(
        (/** @type {any} */ e) => e.type === t
      ),
    type
  );
}

/**
 * Position de la lampe `id` sur le premier étage.
 * @param {import('@playwright/test').Page} page
 * @param {string} id
 */
function lightAt(page, id) {
  return page.evaluate(async (lightId) => {
    const store = await import('../js/state/store.js');
    const light = store
      .getCampaign()
      ?.levels[0].lights.find((/** @type {any} */ l) => l.id === lightId);
    return light ? { ...light.at } : null;
  }, id);
}

test('C-2 : glisser une lampe la déplace et ne publie light.move QU\'UNE FOIS', async ({ page }) => {
  const sessionId = `light-drag-${Date.now()}`;
  const level = createLevel({
    id: 'level-drag', name: 'Drag', pxPerCell: 100, widthCells: 10, heightCells: 10,
    ambient: { level: 1, baked: false },
    lights: [{ id: 'l1', at: { cellX: 5.5, cellY: 5.5 }, range: 4, intensity: 1, color: '#ffffff', shadows: false, on: true }],
  });
  await installBrowserTransport(page, sessionId, {
    campaign: createCampaign({ campaignId: 'c-drag', levels: [level] }),
    activeLevelId: 'level-drag',
    selectedTokenId: null,
  });
  await page.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(page);

  const box = await boardBox(page);
  // Départ : le centre de la case (5,5). Arrivée : (750, 650) → case (7, 6).
  const depart = await pagePointFor(page, box, { x: 550, y: 550 });
  const arrivee = await pagePointFor(page, box, { x: 750, y: 650 });

  await page.mouse.move(depart.x, depart.y);
  await page.mouse.down();
  await page.mouse.move(arrivee.x, arrivee.y, { steps: 5 });
  await page.mouse.up();

  expect(await lightAt(page, 'l1'), 'la lampe est arrivée exactement sur la case relâchée')
    .toEqual({ cellX: 7.5, cellY: 6.5 });

  // ⭐ On COMPTE les publications : un `light.move` par `pointermove` laisserait la dernière
  // juste tout en inondant le réseau, et « la dernière est la bonne » passerait au vert.
  const moves = await publishedOfType(page, 'light.move');
  expect(moves.length, 'exactement UN light.move, quel que soit le nombre de pointermove').toBe(1);
  expect(moves[0].payload).toEqual({
    levelId: 'level-drag', lightId: 'l1', at: { cellX: 7.5, cellY: 6.5 },
  });
});

test('C-2 : pendant le glisser, AVANT le relâcher, rien n\'est publié et le store est intact', async ({ page }) => {
  const sessionId = `light-drag-silence-${Date.now()}`;
  const level = createLevel({
    id: 'level-silence', name: 'Silence', pxPerCell: 100, widthCells: 10, heightCells: 10,
    ambient: { level: 0, baked: false },
    lights: [{ id: 'l1', at: { cellX: 5.5, cellY: 5.5 }, range: 4, intensity: 1, color: '#ffffff', shadows: false, on: true }],
  });
  // Un PJ, pour que la vision soit réellement calculée et publiée : sans lui, « aucune vision
  // n'est partie » serait vrai même sur une régression.
  const pj = createToken({ id: 'pj1', levelId: 'level-silence', cell: { a: 1, b: 1 }, kind: 'pc', visionDim: 0 });
  await installBrowserTransport(page, sessionId, {
    campaign: createCampaign({ campaignId: 'c-silence', levels: [level], tokens: [pj] }),
    activeLevelId: 'level-silence',
    selectedTokenId: null,
  });
  await page.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(page);

  // La passe d'autorité du démarrage publie sa vision ; on attend qu'elle soit passée, sinon
  // le décompte de référence ci-dessous serait pris au milieu.
  await expect.poll(async () => (await publishedOfType(page, 'vision.update')).length)
    .toBeGreaterThan(0);
  const visionsAvant = (await publishedOfType(page, 'vision.update')).length;

  const box = await boardBox(page);
  const depart = await pagePointFor(page, box, { x: 550, y: 550 });
  const arrivee = await pagePointFor(page, box, { x: 750, y: 650 });

  await page.mouse.move(depart.x, depart.y);
  await page.mouse.down();
  await page.mouse.move(arrivee.x, arrivee.y, { steps: 5 });

  // ⛔ Le doigt est ENCORE POSÉ. C'est la règle centrale : rien ne se publie avant `pointerup`,
  // et rien n'a bougé dans le store — donc le champ éclairé n'a pas été recomposé.
  expect((await publishedOfType(page, 'light.move')).length, 'aucun light.move avant le relâcher').toBe(0);
  expect((await publishedOfType(page, 'vision.update')).length, 'aucune vision republiée pendant le glisser').toBe(visionsAvant);
  expect(await lightAt(page, 'l1'), 'la lampe est toujours sur sa case de départ')
    .toEqual({ cellX: 5.5, cellY: 5.5 });

  // Et le relâcher, lui, agit : sans cette moitié, un glisser totalement inerte serait vert.
  await page.mouse.up();
  expect(await lightAt(page, 'l1')).toEqual({ cellX: 7.5, cellY: 6.5 });
  expect((await publishedOfType(page, 'light.move')).length).toBe(1);
});

test('C-2 : ⭐ le tap et le glisser désignent le MÊME objet, lampe comme pion', async ({ page }) => {
  const sessionId = `light-drag-arbitrage-${Date.now()}`;
  const level = createLevel({
    id: 'level-drag-arb', name: 'Arbitrage du glisser', pxPerCell: 100, widthCells: 20, heightCells: 20,
    ambient: { level: 1, baked: false },
    lights: [
      // Point A (780, 750) : centre de cette lampe à (790, 750), donc à 10 — et le pion
      // `npc-far` (case 8,7 → rectangle x 800..900) à 20, dans sa marge de saisie mais PLUS
      // LOIN. La lampe doit gagner les deux gestes.
      { id: 'l-close', at: { cellX: 7.9, cellY: 7.5 }, range: 4, intensity: 1, color: '#ffffff', shadows: false, on: true },
      // Point B (1000, 1000) : centre de cette lampe à (985, 1000), donc à 15 — et le pion
      // `npc-under-tap` pile sous le doigt, à 0. Le pion doit gagner les deux gestes.
      { id: 'l-near-token', at: { cellX: 9.85, cellY: 10 }, range: 4, intensity: 1, color: '#ffffff', shadows: false, on: true },
      // Point C (1500, 1450) : centre de cette lampe à (1515, 1450), donc à 15 — et la PORTE
      // ci-dessous à 5. C'est le point où le crochet de la lampe doit RENDRE LA MAIN : sans
      // l'arbitrage commun, il saisirait cette lampe alors que le tap, lui, ouvre la porte.
      { id: 'l-behind-door', at: { cellX: 15.15, cellY: 14.5 }, range: 4, intensity: 1, color: '#ffffff', shadows: false, on: true },
    ],
    portals: [
      { id: 'door-near', a: { cellX: 15.05, cellY: 14 }, b: { cellX: 15.05, cellY: 15 }, state: 'closed', freestanding: false },
    ],
  });
  const tokenFar = createToken({ id: 'npc-far', levelId: 'level-drag-arb', cell: { a: 8, b: 7 }, kind: 'npc' });
  const tokenAtTap = createToken({ id: 'npc-under-tap', levelId: 'level-drag-arb', cell: { a: 10, b: 10 }, kind: 'npc' });
  await installBrowserTransport(page, sessionId, {
    campaign: createCampaign({ campaignId: 'c-drag-arb', levels: [level], tokens: [tokenFar, tokenAtTap] }),
    activeLevelId: 'level-drag-arb',
    selectedTokenId: null,
  });
  await page.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(page);

  /**
   * Case courante d'un pion.
   * @param {string} id
   */
  const cellOf = (id) => page.evaluate(async (tokenId) => {
    const store = await import('../js/state/store.js');
    const token = store.getCampaign()?.tokens.find((/** @type {any} */ t) => t.id === tokenId);
    return token ? { ...token.cell } : null;
  }, id);

  // 1. Le TAP au point A bascule la LAMPE — c'est l'arbitrage de référence.
  await page.evaluate(() => {
    /** @type {any} */ (window).__RPG_APP__.pointerInput.emit({
      type: 'tap', screenPos: { x: 780, y: 750 }, mapPos: { x: 780, y: 750 },
    });
  });
  const onApresTap = await page.evaluate(async () =>
    (await import('../js/state/store.js')).getCampaign()?.levels[0].lights
      .find((/** @type {any} */ l) => l.id === 'l-close')?.on
  );
  expect(onApresTap, 'le tap au point A désigne la lampe, pas le pion voisin').toBe(false);

  // 2. Le GLISSER depuis CE MÊME point A doit déplacer la LAMPE, et laisser le pion en place.
  const box = await boardBox(page);
  let depart = await pagePointFor(page, box, { x: 780, y: 750 });
  let arrivee = await pagePointFor(page, box, { x: 450, y: 450 });
  await page.mouse.move(depart.x, depart.y);
  await page.mouse.down();
  await page.mouse.move(arrivee.x, arrivee.y, { steps: 5 });
  await page.mouse.up();

  expect(await lightAt(page, 'l-close'), 'le glisser au point A a déplacé la LAMPE')
    .toEqual({ cellX: 4.5, cellY: 4.5 });
  expect(await cellOf('npc-far'), 'et le pion voisin n\'a PAS bougé').toEqual({ a: 8, b: 7 });

  // 3. L'inverse au point B : le pion gagne, et le glisser déplace le PION.
  depart = await pagePointFor(page, box, { x: 1000, y: 1000 });
  arrivee = await pagePointFor(page, box, { x: 350, y: 1450 });
  await page.mouse.move(depart.x, depart.y);
  await page.mouse.down();
  await page.mouse.move(arrivee.x, arrivee.y, { steps: 5 });
  await page.mouse.up();

  expect(await cellOf('npc-under-tap'), 'le glisser au point B a déplacé le PION')
    .toEqual({ a: 3, b: 14 });
  expect(await lightAt(page, 'l-near-token'), 'et la lampe voisine, plus loin, n\'a PAS bougé')
    .toEqual({ cellX: 9.85, cellY: 10 });

  // 4. Point C : la PORTE gagne. Le tap l'ouvre — et le glisser depuis ce même point ne doit
  // PAS emporter la lampe qui traîne dans sa tolérance ; il pan la carte, comme un glisser
  // dans le vide. C'est ici que le crochet de la lampe doit rendre la main.
  await page.evaluate(() => {
    /** @type {any} */ (window).__RPG_APP__.pointerInput.emit({
      type: 'tap', screenPos: { x: 1500, y: 1450 }, mapPos: { x: 1500, y: 1450 },
    });
  });
  const porteApresTap = await page.evaluate(async () =>
    (await import('../js/state/store.js')).getCampaign()?.levels[0].portals[0].state
  );
  expect(porteApresTap, 'le tap au point C désigne la porte, pas la lampe voisine').toBe('open');

  depart = await pagePointFor(page, box, { x: 1500, y: 1450 });
  arrivee = await pagePointFor(page, box, { x: 1900, y: 1900 });
  await page.mouse.move(depart.x, depart.y);
  await page.mouse.down();
  await page.mouse.move(arrivee.x, arrivee.y, { steps: 5 });
  await page.mouse.up();

  expect(await lightAt(page, 'l-behind-door'), 'le glisser au point C n\'emporte PAS la lampe')
    .toEqual({ cellX: 15.15, cellY: 14.5 });
});

test('C-2 : un glisser relâché hors carte ne déplace rien et ne publie rien', async ({ page }) => {
  const sessionId = `light-drag-hors-carte-${Date.now()}`;
  const level = createLevel({
    id: 'level-hors', name: 'Hors carte', pxPerCell: 100, widthCells: 10, heightCells: 10,
    ambient: { level: 1, baked: false },
    lights: [{ id: 'l1', at: { cellX: 5.5, cellY: 5.5 }, range: 4, intensity: 1, color: '#ffffff', shadows: false, on: true }],
  });
  await installBrowserTransport(page, sessionId, {
    campaign: createCampaign({ campaignId: 'c-hors', levels: [level] }),
    activeLevelId: 'level-hors',
    selectedTokenId: null,
  });
  await page.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(page);

  const box = await boardBox(page);
  const depart = await pagePointFor(page, box, { x: 550, y: 550 });
  // Au-delà du bord DROIT de la carte (10 cases × 100 px = 1000) : `cellFromPoint` rend `null`,
  // et la marge que la caméra laisse autour de l'étage rend ce point atteignable à la souris.
  const arrivee = await pagePointFor(page, box, { x: 1100, y: 550 });

  await page.mouse.move(depart.x, depart.y);
  await page.mouse.down();
  await page.mouse.move(arrivee.x, arrivee.y, { steps: 5 });
  await page.mouse.up();

  expect(await lightAt(page, 'l1'), 'la lampe est restée sur sa case').toEqual({ cellX: 5.5, cellY: 5.5 });
  expect((await publishedOfType(page, 'light.move')).length, 'rien ne part sur le réseau').toBe(0);
});

// Décision du mainteneur du 02/10/2026 — un CLIC sur une lampe la bascule, il ne la déplace pas.
//
// ⭐ La lampe est posée HORS du centre de sa case, comme celles d'un UVTT : un glisser parasite
// la recentrerait, et la position change alors de façon observable, pas seulement le journal.

test('C-2 : ⭐ un clic TENU sur une lampe, avec un pixel de tremblement, la bascule et ne la déplace pas', async ({ page }) => {
  const sessionId = `light-clic-tenu-${Date.now()}`;
  const level = createLevel({
    id: 'level-clic', name: 'Clic tenu', pxPerCell: 100, widthCells: 10, heightCells: 10,
    ambient: { level: 1, baked: false },
    lights: [{ id: 'l1', at: { cellX: 5.2, cellY: 5.3 }, range: 4, intensity: 1, color: '#ffffff', shadows: false, on: true }],
  });
  await installBrowserTransport(page, sessionId, {
    campaign: createCampaign({ campaignId: 'c-clic', levels: [level] }),
    activeLevelId: 'level-clic',
    selectedTokenId: null,
  });
  await page.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(page);

  const box = await boardBox(page);
  const depart = await pagePointFor(page, box, { x: 520, y: 530 });

  // ⛔ 300 ms : au-delà du seuil temporel de glisser (150 ms), en deçà de l'appui long (500 ms).
  // C'est le clic de trackpad réel qui, avant le 02/10, devenait un glisser.
  await page.mouse.move(depart.x, depart.y);
  await page.mouse.down();
  await page.waitForTimeout(300);
  await page.mouse.move(depart.x + 1, depart.y);
  await page.mouse.up();

  const etat = await page.evaluate(async () =>
    (await import('../js/state/store.js')).getCampaign()?.levels[0].lights[0].on
  );
  expect(etat, 'la lampe a basculé : elle est éteinte').toBe(false);
  const toggles = await publishedOfType(page, 'light.toggle');
  expect(toggles.length, 'exactement UN light.toggle').toBe(1);
  expect(toggles[0].payload.lightId).toBe('l1');
  expect(toggles[0].payload.on).toBe(false);
  expect((await publishedOfType(page, 'light.move')).length, 'aucun light.move').toBe(0);
  expect(await lightAt(page, 'l1'), 'la lampe n\'a pas été recentrée').toEqual({ cellX: 5.2, cellY: 5.3 });
});

test('C-2 : un vrai glisser relâché dans la case de la lampe ne la déplace pas et ne publie rien', async ({ page }) => {
  const sessionId = `light-drag-meme-case-${Date.now()}`;
  const level = createLevel({
    id: 'level-meme', name: 'Même case', pxPerCell: 100, widthCells: 10, heightCells: 10,
    ambient: { level: 1, baked: false },
    lights: [{ id: 'l1', at: { cellX: 5.2, cellY: 5.3 }, range: 4, intensity: 1, color: '#ffffff', shadows: false, on: true }],
  });
  await installBrowserTransport(page, sessionId, {
    campaign: createCampaign({ campaignId: 'c-meme', levels: [level] }),
    activeLevelId: 'level-meme',
    selectedTokenId: null,
  });
  await page.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(page);

  const box = await boardBox(page);
  const depart = await pagePointFor(page, box, { x: 520, y: 530 });
  // (590, 590) : toujours dans la case (5,5).
  const arrivee = await pagePointFor(page, box, { x: 590, y: 590 });
  // Garde : le geste doit franchir le seuil de DISTANCE (5 px écran), sinon ce serait un tap et
  // le test ne prouverait rien sur la fin de glisser.
  expect(Math.hypot(arrivee.x - depart.x, arrivee.y - depart.y)).toBeGreaterThan(10);

  await page.mouse.move(depart.x, depart.y);
  await page.mouse.down();
  await page.mouse.move(arrivee.x, arrivee.y, { steps: 5 });
  await page.mouse.up();

  expect(await lightAt(page, 'l1'), 'la lampe n\'a pas été recentrée').toEqual({ cellX: 5.2, cellY: 5.3 });
  expect((await publishedOfType(page, 'light.move')).length, 'aucun light.move').toBe(0);
});

test('D-11 : en hexagonal décalé, la lampe posée est stockée en lecture CARRÉE au centre de l’hexagone tapé', async ({ page }) => {
  const sessionId = `light-place-hex-${Date.now()}`;
  const level = createLevel({
    id: 'level-hex', name: 'Hex', pxPerCell: 100, widthCells: 10, heightCells: 10,
    grid: { type: 'hex', hexShiftX: -25 },
  });
  await installBrowserTransport(page, sessionId, {
    campaign: createCampaign({ campaignId: 'c-place-hex', levels: [level] }),
    activeLevelId: 'level-hex',
    selectedTokenId: null,
  });
  await page.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(page);
  await page.evaluate(() => {
    /** @type {any} */ (window).__RPG_APP__.gmPanel.setActiveTool('light-place');
  });

  // (250, 400) tombe dans l'hexagone (2, 4), rangée paire, centré en (−25 + 250, 400·√3/2 + 50)
  // = (225 ; 396,41). Lu en carré, ce centre vaut (2,25 ; 3,9641). La lecture de la grille, elle,
  // aurait rendu (2,5 ; 4,577) — et la lampe aurait éclairé 25 px à droite, 60 px plus bas.
  await page.evaluate(() => {
    /** @type {any} */ (window).__RPG_APP__.pointerInput.emit({
      type: 'tap',
      screenPos: { x: 250, y: 400 },
      mapPos: { x: 250, y: 400 },
    });
  });
  const at = await page.evaluate(async () =>
    (await import('../js/state/store.js')).getCampaign()?.levels[0].lights[0]?.at
  );
  expect(at?.cellX).toBeCloseTo(2.25, 9);
  expect(at?.cellY).toBeCloseTo(4 * (Math.sqrt(3) / 2) + 0.5, 9);
});

// ── G-4 (arbitré le 03/12/2026) : masquer les repères de portes et de lampes côté MJ ────────
//
// ⭐ Réglage LOCAL au poste MJ : aucune publication, effet intact. Et règle 4 : un repère masqué
// n'est la cible d'aucun geste — un tap ne bascule pas une porte qu'on ne voit pas. Les outils
// Lampe / Ôter lampe et la palette Murs, armés, les réaffichent.

/**
 * Espionne le rendu RÉEL des deux couches : on relève ce qu'elles ont dessiné, pas un drapeau.
 * Les murs servent d'horloge : leur couche passe à chaque image.
 * @param {import('@playwright/test').Page} page
 */
async function espionnerReperes(page) {
  await page.evaluate(async () => {
    const [{ LightMarkersLayer }, { PortalsLayer }, { WallsLayer }] = await Promise.all([
      import('../js/render/layers/lightMarkers.js'),
      import('../js/render/layers/portals.js'),
      import('../js/render/layers/walls.js'),
    ]);
    const w = /** @type {any} */ (window);
    w.__G4__ = { images: 0, lampes: 0, portes: 0 };
    const lm = LightMarkersLayer.prototype.render;
    LightMarkersLayer.prototype.render = function (/** @type {any[]} */ ...args) {
      const n = lm.apply(this, /** @type {any} */ (args));
      w.__G4__.lampes += n;
      return n;
    };
    const pr = PortalsLayer.prototype.render;
    PortalsLayer.prototype.render = function (/** @type {any[]} */ ...args) {
      const r = pr.apply(this, /** @type {any} */ (args));
      w.__G4__.portes += r.renderedCount;
      return r;
    };
    const wr = WallsLayer.prototype.render;
    WallsLayer.prototype.render = function (/** @type {any[]} */ ...args) {
      w.__G4__.images++;
      return wr.apply(this, /** @type {any} */ (args));
    };
  });
}

/**
 * Remet les compteurs à zéro, force deux images, et rend ce que les couches ont dessiné.
 * @param {import('@playwright/test').Page} page
 */
async function dessinDesReperes(page) {
  await page.evaluate(() => {
    const w = /** @type {any} */ (window);
    w.__G4__ = { images: 0, lampes: 0, portes: 0 };
    w.__RPG_APP__.frameLoop.requestFrame();
  });
  await expect.poll(() => page.evaluate(() => /** @type {any} */ (window).__G4__.images)).toBeGreaterThan(0);
  return page.evaluate(() => {
    const g = /** @type {any} */ (window).__G4__;
    return { lampes: g.lampes, portes: g.portes };
  });
}

/** @param {import('@playwright/test').Page} page @param {{x: number, y: number}} mapPos @param {'tap'|'longPress'} [type] */
function emettre(page, mapPos, type = 'tap') {
  return page.evaluate(({ m, t }) => {
    /** @type {any} */ (window).__RPG_APP__.pointerInput.emit({ type: t, screenPos: { x: m.x, y: m.y }, mapPos: m });
  }, { m: mapPos, t: type });
}

/** @param {import('@playwright/test').Page} page */
function etatReperes(page) {
  return page.evaluate(async () => {
    const level = (await import('../js/state/store.js')).getCampaign()?.levels[0];
    return { lampe: level?.lights[0]?.on, lampeAt: level?.lights[0] ? { ...level.lights[0].at } : null, porte: level?.portals[0]?.state };
  });
}

test('G-4 : la case « Repères » masque portes et lampes, les rend insaisissables, sans rien publier, et se souvient', async ({ page }) => {
  const sessionId = `g4-${Date.now()}`;
  const level = createLevel({
    id: 'level-g4', name: 'G4', pxPerCell: 100, widthCells: 10, heightCells: 10,
    ambient: { level: 1, baked: false },
    lights: [{ id: 'l1', at: { cellX: 5.5, cellY: 5.5 }, range: 4, intensity: 1, color: '#ffffff', shadows: false, on: true }],
    portals: [{ id: 'd1', a: { cellX: 2, cellY: 1 }, b: { cellX: 2, cellY: 2 }, state: 'closed', freestanding: false }],
  });
  await installBrowserTransport(page, sessionId, {
    campaign: createCampaign({ campaignId: 'c-g4', levels: [level] }),
    activeLevelId: 'level-g4',
    selectedTokenId: null,
  });
  await page.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(page);
  await espionnerReperes(page);

  const caseReperes = page.locator('#gm-topbar #gm-show-markers');
  await expect(caseReperes, 'cochée par défaut : un poste neuf voit tout').toBeChecked();
  const visibles = await dessinDesReperes(page);
  expect(visibles.lampes, 'repères affichés : la lampe est dessinée').toBeGreaterThan(0);
  expect(visibles.portes, 'et la porte aussi').toBeGreaterThan(0);

  const publiesAvant = await page.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.published.length);
  await caseReperes.uncheck();
  const masques = await dessinDesReperes(page);
  expect(masques, 'décochée : ni lampe ni porte dessinée').toEqual({ lampes: 0, portes: 0 });
  expect(
    await page.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.published.length),
    'réglage local : rien ne part sur le réseau'
  ).toBe(publiesAvant);

  // Règle 4 : rien d'invisible ne se saisit — tap sur la lampe, tap et appui long sur la porte.
  await emettre(page, { x: 550, y: 550 });
  await emettre(page, { x: 200, y: 150 });
  await emettre(page, { x: 200, y: 150 }, 'longPress');
  expect(await etatReperes(page)).toEqual({ lampe: true, lampeAt: { cellX: 5.5, cellY: 5.5 }, porte: 'closed' });

  // Ni glisser : la lampe masquée ne suit pas la souris.
  const box = await boardBox(page);
  const depart = await pagePointFor(page, box, { x: 550, y: 550 });
  const arrivee = await pagePointFor(page, box, { x: 750, y: 650 });
  await page.mouse.move(depart.x, depart.y);
  await page.mouse.down();
  await page.mouse.move(arrivee.x, arrivee.y, { steps: 5 });
  await page.mouse.up();
  expect((await etatReperes(page)).lampeAt, 'la lampe masquée n’a pas bougé').toEqual({ cellX: 5.5, cellY: 5.5 });
  expect(await publishedOfType(page, 'light.move')).toEqual([]);
  expect(await publishedOfType(page, 'light.toggle')).toEqual([]);
  expect(await publishedOfType(page, 'portal.toggle')).toEqual([]);

  // Armer « Lampe » les réaffiche ; ranger l'outil les remasque.
  await page.click('#gm-light-place-arm');
  const armes = await dessinDesReperes(page);
  expect(armes.lampes, 'outil Lampe armé : les lampes se revoient').toBeGreaterThan(0);
  expect(armes.portes).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  expect(await dessinDesReperes(page)).toEqual({ lampes: 0, portes: 0 });

  // La palette Murs armée aussi.
  await page.click('#gm-rail-wall-editor');
  await page.evaluate(() => /** @type {any} */ (window).__RPG_APP__.gmPanel.setActiveTool('wall-draw'));
  expect((await dessinDesReperes(page)).portes, 'palette Murs armée : les portes se revoient').toBeGreaterThan(0);
  await page.evaluate(() => /** @type {any} */ (window).__RPG_APP__.gmPanel.setActiveTool('none'));

  // Le poste s'en souvient au rechargement.
  await page.reload();
  await waitForApp(page);
  await espionnerReperes(page);
  await expect(page.locator('#gm-show-markers')).not.toBeChecked();
  expect(await dessinDesReperes(page)).toEqual({ lampes: 0, portes: 0 });

  // Recochée : tout revient, et le tap sur la lampe la bascule de nouveau.
  await page.locator('#gm-show-markers').check();
  expect((await dessinDesReperes(page)).lampes).toBeGreaterThan(0);
  await emettre(page, { x: 550, y: 550 });
  expect((await etatReperes(page)).lampe).toBe(false);
});

test('G-4 : un stockage local illisible vaut « repères affichés »', async ({ page }) => {
  const sessionId = `g4-ls-${Date.now()}`;
  await page.addInitScript(() => {
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (/** @type {string} */ k) {
      if (String(k).includes('repere')) throw new Error('stockage refusé');
      return get.call(this, k);
    };
  });
  await installBrowserTransport(page, sessionId, snapshot);
  await page.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(page);
  await expect(page.locator('#gm-show-markers')).toBeChecked();
});
