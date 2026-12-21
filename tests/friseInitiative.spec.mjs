// @ts-check
import { test, expect } from '@playwright/test';
import { installBrowserTransport, waitForApp, waitForPlayerVision } from './browserTestTransport.mjs';

/**
 * Scénarios e2e — bandeau de la frise d'initiative sur la tablette (cadrage du 06/12/2026).
 *
 * Deux postes réels, MJ (`gm.html`) et tablette (`player.html`), reliés par le vrai
 * `BroadcastChannel` `wfrp-map-link` (`mj.turn`) et le transport de test (`turn.select`).
 * Le filtrage de vision passe par le VRAI prédicat de `gm.js` (masque de vision courante du
 * Mac) : aucun bouchon. Fixtures autonomes en tête de fichier, aucune lecture dans `maps/`.
 */

const PX = 100;

/** Couloir 14 × 10, cloison verticale en x = 5 percée de `porte-1` entre (4,4) et (5,4). */
function niveauCouloir() {
  return {
    id: 'rdc',
    name: 'Couloir',
    order: 0,
    imageUrl: '',
    videoUrl: null,
    animatedOverlays: [],
    pxPerCell: PX,
    widthCells: 14,
    heightCells: 10,
    grid: { type: /** @type {const} */ ('square'), offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: true },
    terrainCost: null,
    walls: [
      [{ cellX: 5, cellY: 0 }, { cellX: 5, cellY: 4 }],
      [{ cellX: 5, cellY: 5 }, { cellX: 5, cellY: 10 }],
    ],
    portals: [
      { id: 'porte-1', a: { cellX: 5, cellY: 4 }, b: { cellX: 5, cellY: 5 }, state: /** @type {const} */ ('closed'), freestanding: false },
    ],
    lights: [],
    ambient: { level: 0, baked: false },
  };
}

/**
 * @param {string} id
 * @param {'pc'|'npc'} kind
 * @param {{ a: number, b: number }} cell
 * @param {string} label
 * @param {Record<string, any>} [overrides]
 */
function pion(id, kind, cell, label, overrides = {}) {
  return {
    id,
    levelId: 'rdc',
    cell,
    sizeCells: 1,
    kind,
    imageUrl: '',
    borderColor: kind === 'pc' ? '#22c55e' : '#ef4444',
    label,
    hidden: false,
    visionBright: kind === 'pc' ? 2 : 0,
    visionDim: kind === 'pc' ? 4 : 0,
    emitsLight: null,
    speedCells: 4,
    playerMovable: kind === 'pc',
    locked: false,
    elevation: 0,
    markers: [],
    hp: null,
    health: 'unharmed',
    camp: kind === 'pc' ? 'pj' : 'ennemi',
    link: { source: 'outil-mj', ref: `${kind === 'pc' ? 'pj' : 'pnj'}:${id}` },
    ...overrides,
  };
}

/** @param {any[]} tokens */
function snapshot(tokens) {
  return {
    campaign: {
      schemaVersion: 2,
      campaignId: 'frise',
      name: 'Frise',
      levels: [niveauCouloir()],
      links: [],
      tokens,
      reserve: [],
      templates: [],
      settings: {},
    },
    activeLevelId: 'rdc',
    selectedTokenId: null,
    activeHandout: null,
  };
}

/**
 * `mj.turn` sur le vrai canal de liaison, reçu par `gm.html`.
 * @param {import('@playwright/test').Page} gmPage
 * @param {{ ref: string|null, order?: string[], round?: number }} payload
 */
const envoyerTour = (gmPage, payload) =>
  gmPage.evaluate((p) => {
    const canal = new BroadcastChannel('wfrp-map-link');
    canal.postMessage({ v: 3, type: 'mj.turn', seq: Date.now(), at: Date.now(), from: 'outil-mj', payload: p });
    canal.close();
  }, payload);

/**
 * Cartouches du bandeau dans l'ordre affiché : `tokenId`, ou « ? » pour un cartouche neutre.
 * @param {import('@playwright/test').Page} page
 */
const cartouches = (page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('#player-turn-strip .player-turn-card')).map((c) =>
      c instanceof HTMLElement ? (c.dataset.tokenId ?? '?') : '!'
    )
  );

/** @param {import('@playwright/test').Page} page */
const legende = (page) =>
  page.evaluate(() => document.querySelector('#player-turn-strip .player-turn-caption')?.textContent ?? null);

/** @param {import('@playwright/test').Page} page */
const indexActif = (page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('#player-turn-strip .player-turn-card')).findIndex((c) =>
      c.classList.contains('player-turn-card-active')
    )
  );

/**
 * @param {import('@playwright/test').Browser} browser
 * @param {string} sessionId
 * @param {any} snap
 * @param {import('@playwright/test').BrowserContextOptions} [contextOptions]
 */
async function monterSession(browser, sessionId, snap, contextOptions = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...contextOptions });
  /** @type {string[]} */
  const erreurs = [];
  const gm = await context.newPage();
  gm.on('pageerror', (e) => erreurs.push(`gm: ${e.message}`));
  const player = await context.newPage();
  player.on('pageerror', (e) => erreurs.push(`player: ${e.message}`));
  await Promise.all([installBrowserTransport(gm, sessionId, snap), installBrowserTransport(player, sessionId, snap)]);
  await Promise.all([gm.goto(`/gm.html?session=${sessionId}`), player.goto(`/player.html?session=${sessionId}`)]);
  await Promise.all([waitForApp(gm), waitForApp(player)]);
  await waitForPlayerVision(player);
  return { context, gm, player, erreurs };
}

test('1 — avec `order` : bandeau, légende « Tour de X » et cartouches dans l’ordre, l’actif en tête', async ({ browser }) => {
  const snap = snapshot([
    pion('hero', 'pc', { a: 4, b: 4 }, 'Héros'),
    pion('gob', 'npc', { a: 3, b: 4 }, 'Gobelin'),
  ]);
  const { context, gm, player, erreurs } = await monterSession(browser, `frise-ordre-${Date.now()}`, snap);

  await expect(player.locator('#player-turn-strip')).toBeHidden();
  await envoyerTour(gm, { ref: 'pj:hero', order: ['pnj:gob', 'pj:hero'], round: 2 });

  await expect(player.locator('#player-turn-strip')).toBeVisible();
  await expect.poll(() => legende(player), { timeout: 8000 }).toBe('Tour de Héros');
  // L'actif en tête à gauche, puis les rangs passés (début du round suivant).
  await expect.poll(() => cartouches(player), { timeout: 8000 }).toEqual(['hero', 'gob']);
  expect(await indexActif(player)).toBe(0);
  await expect(player.locator('#player-turn-strip .player-turn-round')).toHaveText('Round 3');

  // Le tour passe au gobelin (visible) : mise à jour sans rechargement, légende et tête changent.
  await envoyerTour(gm, { ref: 'pnj:gob', order: ['pnj:gob', 'pj:hero'], round: 2 });
  await expect.poll(() => legende(player), { timeout: 8000 }).toBe('Tour de Gobelin');
  expect(await cartouches(player)).toEqual(['gob', 'hero']);
  expect(await indexActif(player)).toBe(0);

  // Lecture seule : le bandeau laisse passer tout geste à la carte.
  expect(await player.locator('#player-turn-strip').evaluate((e) => getComputedStyle(e).pointerEvents)).toBe('none');
  expect(erreurs).toEqual([]);
  await context.close();
});

test('2 — un ennemi masqué donne « ? » à son rang, et « Tour de ? » quand il est actif', async ({ browser }) => {
  const snap = snapshot([
    pion('hero', 'pc', { a: 4, b: 4 }, 'Héros'),
    pion('gob', 'npc', { a: 3, b: 4 }, 'Gobelin'),
    pion('ombre', 'npc', { a: 3, b: 5 }, 'Ombre', { hidden: true }),
  ]);
  const { context, gm, player, erreurs } = await monterSession(browser, `frise-masque-${Date.now()}`, snap);

  const order = ['pj:hero', 'pnj:ombre', 'pnj:gob'];
  await envoyerTour(gm, { ref: 'pj:hero', order });
  await expect.poll(() => cartouches(player), { timeout: 8000 }).toEqual(['hero', '?', 'gob']);
  expect(await legende(player)).toBe('Tour de Héros');

  // Aucune fuite : ni le nom ni le portrait de l'ombre n'est dans le bandeau.
  const texte = await player.locator('#player-turn-strip').innerText();
  expect(texte).not.toContain('Ombre');
  expect(await player.locator('#player-turn-strip [data-token-id="ombre"]').count()).toBe(0);

  // C'est au tour de l'ombre masquée : cartouche « ? » actif, en tête, légende « Tour de ? ».
  await envoyerTour(gm, { ref: 'pnj:ombre', order });
  await expect.poll(() => legende(player), { timeout: 8000 }).toBe('Tour de ?');
  expect(await cartouches(player)).toEqual(['?', 'gob', 'hero']);
  expect(await indexActif(player)).toBe(0);
  expect(erreurs).toEqual([]);
  await context.close();
});

test('3 — un ennemi hors de la vision des PJ donne « ? » et devient portrait dès qu’un PJ le voit (vrai prédicat de vision)', async ({ browser }) => {
  // `orc` est derrière la cloison fermée ; la porte ouverte lui donne une ligne de vue depuis `hero`.
  const snap = snapshot([
    pion('hero', 'pc', { a: 4, b: 4 }, 'Héros'),
    pion('orc', 'npc', { a: 6, b: 4 }, 'Orc'),
  ]);
  const { context, gm, player, erreurs } = await monterSession(browser, `frise-vision-${Date.now()}`, snap);

  const order = ['pj:hero', 'pnj:orc'];
  await envoyerTour(gm, { ref: 'pj:hero', order });
  await expect.poll(() => cartouches(player), { timeout: 8000 }).toEqual(['hero', '?']);

  // La porte s'ouvre : la vision courante change, l'orc entre dans la vision, sans nouveau `mj.turn`.
  await gm.evaluate(async () => {
    const store = await import('../js/state/store.js');
    store.setPortalState('rdc', 'porte-1', 'open');
  });
  await expect.poll(() => cartouches(player), { timeout: 10000 }).toEqual(['hero', 'orc']);

  // Il sort de la vision (porte refermée) : il redevient « ? ».
  await gm.evaluate(async () => {
    const store = await import('../js/state/store.js');
    store.setPortalState('rdc', 'porte-1', 'closed');
  });
  await expect.poll(() => cartouches(player), { timeout: 10000 }).toEqual(['hero', '?']);
  expect(erreurs).toEqual([]);
  await context.close();
});

test('4 — sans `order` : pas de bandeau ; un `mj.turn` sans `order` efface une frise affichée', async ({ browser }) => {
  const snap = snapshot([
    pion('hero', 'pc', { a: 4, b: 4 }, 'Héros'),
    pion('gob', 'npc', { a: 3, b: 4 }, 'Gobelin'),
  ]);
  const { context, gm, player, erreurs } = await monterSession(browser, `frise-sans-order-${Date.now()}`, snap);

  // Un tour classique, sans frise : le halo existe, aucun bandeau.
  await envoyerTour(gm, { ref: 'pj:hero' });
  await expect
    .poll(() => player.evaluate(async () => (await import('../js/state/store.js')).getTurn()?.tokenId ?? null), { timeout: 8000 })
    .toBe('hero');
  await expect(player.locator('#player-turn-strip')).toBeHidden();
  expect(await cartouches(player)).toEqual([]);

  // Avec `order` le bandeau apparaît ; sans `order`, aucun affichage résiduel.
  await envoyerTour(gm, { ref: 'pj:hero', order: ['pj:hero', 'pnj:gob'] });
  await expect(player.locator('#player-turn-strip')).toBeVisible();
  await envoyerTour(gm, { ref: 'pj:hero' });
  await expect(player.locator('#player-turn-strip')).toBeHidden();
  expect(await cartouches(player)).toEqual([]);
  expect(erreurs).toEqual([]);
  await context.close();
});

test('5 — le « ? » d’étage suit l’étage affiché par la tablette : l’ennemi de l’étage B donne « ? » sur A, portrait sur B, sans nouveau `mj.turn`', async ({ browser }) => {
  // Deux étages. `pja` sur A (rdc), `pjb` et l'ennemi `gob` sur B (etage) : `gob` est dans la
  // vision réelle de `pjb` (calculée par gm.js pour l'étage propre du pion), donc l'unique
  // raison d'un « ? » côté tablette est l'étage affiché.
  const etageB = { ...niveauCouloir(), id: 'etage', name: 'Étage', order: 1, walls: [], portals: [] };
  const snap = snapshot([
    pion('pja', 'pc', { a: 2, b: 2 }, 'Aline'),
    pion('pjb', 'pc', { a: 4, b: 4 }, 'Boris', { levelId: 'etage' }),
    pion('gob', 'npc', { a: 3, b: 4 }, 'Gobelin', { levelId: 'etage' }),
  ]);
  snap.campaign.levels.push(etageB);
  const { context, gm, player, erreurs } = await monterSession(browser, `frise-etage-${Date.now()}`, snap);

  // Les deux étages sont « connus » de la tablette : le sélecteur d'étage apparaît.
  await player.evaluate(async () => {
    const [store, fog] = await Promise.all([import('../js/state/store.js'), import('../js/vision/fog.js')]);
    for (const id of ['rdc', 'etage']) {
      const level = store.getCampaign()?.levels.find((l) => l.id === id);
      if (!level) throw new Error(`étage inconnu : ${id}`);
      const masque = new fog.ExploredFog(level.widthCells, level.heightCells);
      masque.revealAll();
      store.setSessionFog(id, await masque.exportPng());
    }
  });
  await expect(player.locator('#player-level-tabs')).toBeVisible();
  expect(await player.evaluate(async () => (await import('../js/state/store.js')).getActiveLevelId())).toBe('rdc');

  const order = ['pj:pja', 'pnj:gob', 'pj:pjb'];
  await envoyerTour(gm, { ref: 'pj:pja', order });

  // Tablette sur l'étage A : l'ennemi de B est « ? » à son rang ; les PJ gardent leur portrait,
  // même `pjb` qui est sur l'étage B.
  await expect.poll(() => cartouches(player), { timeout: 10000 }).toEqual(['pja', '?', 'pjb']);

  // Geste réel : l'onglet de l'étage B. Aucun nouveau `mj.turn`.
  await player.click('.player-level-tab[data-level-id="etage"]');
  await expect
    .poll(() => player.evaluate(async () => (await import('../js/state/store.js')).getActiveLevelId()))
    .toBe('etage');
  await expect.poll(() => cartouches(player), { timeout: 10000 }).toEqual(['pja', 'gob', 'pjb']);

  // Retour sur A : « ? » de nouveau.
  await player.click('.player-level-tab[data-level-id="rdc"]');
  await expect.poll(() => cartouches(player), { timeout: 10000 }).toEqual(['pja', '?', 'pjb']);
  expect(erreurs).toEqual([]);
  await context.close();
});

test('6 — bandeau centré et haut (09/12/2026) ; portrait = image du pion, liseré = liseré du pion', async ({ browser }) => {
  const snap = snapshot([
    pion('hero', 'pc', { a: 4, b: 4 }, 'Héros', { imageUrl: 'maps/tokens/essai/heros.png' }),
    pion('gob', 'npc', { a: 3, b: 4 }, 'Gobelin'),
  ]);
  const { context, gm, player, erreurs } = await monterSession(browser, `frise-gabarit-${Date.now()}`, snap);
  // Image servie par la route : le test juge le cartouche, pas la présence d'un fichier du dépôt.
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  await player.route('**/maps/tokens/essai/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: png }));

  await envoyerTour(gm, { ref: 'pj:hero', order: ['pj:hero', 'pnj:gob'] });
  await expect.poll(() => cartouches(player), { timeout: 8000 }).toEqual(['hero', 'gob']);

  // Centré : le milieu du bandeau est le milieu de la fenêtre.
  const g = await player.evaluate(() => {
    const strip = /** @type {HTMLElement} */ (document.getElementById('player-turn-strip'));
    const r = strip.getBoundingClientRect();
    const actif = /** @type {HTMLElement} */ (strip.querySelector('.player-turn-card-active')).getBoundingClientRect();
    const autre = /** @type {HTMLElement} */ (strip.querySelector('.player-turn-card:not(.player-turn-card-active)')).getBoundingClientRect();
    return { milieu: r.left + r.width / 2, fenetre: window.innerWidth / 2, actif: actif.height, autre: autre.height };
  });
  expect(Math.abs(g.milieu - g.fenetre)).toBeLessThanOrEqual(1);
  expect(g.actif).toBeGreaterThanOrEqual(80);
  expect(g.autre).toBeGreaterThanOrEqual(60);

  // Portrait : l'image du pion, par le même chemin que la couche des pions, et chargée.
  const img = player.locator('#player-turn-strip [data-token-id="hero"] img');
  await expect(img).toHaveCount(1);
  await expect.poll(() => img.evaluate((e) => /** @type {HTMLImageElement} */ (e).naturalWidth), { timeout: 8000 }).toBe(1);
  expect(await img.getAttribute('src')).toContain('maps/tokens/essai/heros.png');

  // Liseré du cartouche non actif = liseré que la couche des pions dessine pour ce pion (pion lié :
  // teinte de son camp ; le blanc translucide par défaut serait rouge ici).
  const lisere = await player
    .locator('#player-turn-strip [data-token-id="gob"]')
    .evaluate((e) => getComputedStyle(e).borderTopColor);
  const attendu = await player.evaluate(async (s) => {
    const { tokenRingColor } = await import('../js/render/layers/tokens.js');
    const sonde = document.createElement('div');
    sonde.style.color = tokenRingColor(s);
    document.body.appendChild(sonde);
    const c = getComputedStyle(sonde).color;
    sonde.remove();
    return c;
  }, snap.campaign.tokens.find((/** @type {any} */ t) => t.id === 'gob'));
  expect(lisere).toBe(attendu);
  expect(lisere).not.toBe('rgba(255, 255, 255, 0.45)');

  expect(erreurs).toEqual([]);
  await context.close();
});

/**
 * Sonde posée dans la tablette : à chaque image, elle retient le plus grand nombre d'animations
 * vues sur les cartouches / la légende / le séparateur (`cartes`), sur le conteneur lui-même
 * (`bandeau`) et sur les nœuds marqués par le test (`marques`). Elle observe l'EFFET (ce que le
 * navigateur anime vraiment), pas un drapeau posé par le code.
 * @param {import('@playwright/test').Page} page
 */
const surveiller = (page) =>
  page.evaluate(() => {
    const w = /** @type {any} */ (window);
    w.__frise = { cartes: 0, bandeau: 0, marques: 0 };
    const tick = () => {
      const bandeau = document.getElementById('player-turn-strip');
      if (bandeau) {
        let cartes = 0;
        let marques = 0;
        for (const e of bandeau.querySelectorAll('.player-turn-card, .player-turn-caption, .player-turn-round')) {
          const n = e.getAnimations().length;
          cartes += n;
          if (/** @type {any} */ (e).__marque) marques += n;
        }
        w.__frise.cartes = Math.max(w.__frise.cartes, cartes);
        w.__frise.marques = Math.max(w.__frise.marques, marques);
        w.__frise.bandeau = Math.max(w.__frise.bandeau, bandeau.getAnimations().length);
      }
      requestAnimationFrame(tick);
    };
    tick();
  });

/** @param {import('@playwright/test').Page} page */
const lireSonde = (page) =>
  page.evaluate(() => /** @type {{ cartes: number, bandeau: number, marques: number }} */ (/** @type {any} */ (window).__frise));

/**
 * Marque chaque cartouche affiché par une propriété JS : un nœud gardé la conserve.
 * @param {import('@playwright/test').Page} page
 */
const marquerCartouches = (page) =>
  page.evaluate(() => {
    for (const c of document.querySelectorAll('#player-turn-strip .player-turn-card')) /** @type {any} */ (c).__marque = true;
  });

/** @param {import('@playwright/test').Page} page */
const cartouchesMarques = (page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('#player-turn-strip .player-turn-card')).map((c) => /** @type {any} */ (c).__marque === true)
  );

/**
 * Attend que plus aucune animation ne tourne sous le bandeau.
 * @param {import('@playwright/test').Page} page
 */
const attendreRepos = (page) =>
  expect
    .poll(() => page.evaluate(() => document.getElementById('player-turn-strip')?.getAnimations({ subtree: true }).length ?? 0), {
      timeout: 5000,
    })
    .toBe(0);

const troisPions = () => [
  pion('hero', 'pc', { a: 4, b: 4 }, 'Héros'),
  pion('gob', 'npc', { a: 3, b: 4 }, 'Gobelin'),
  pion('pjb', 'pc', { a: 2, b: 4 }, 'Boris'),
];

test('7 — passage de tour : les cartouches gardés sont les MÊMES nœuds DOM et glissent (animation réelle)', async ({ browser }) => {
  const { context, gm, player, erreurs } = await monterSession(browser, `frise-glisse-${Date.now()}`, snapshot(troisPions()));
  const order = ['pj:hero', 'pnj:gob', 'pj:pjb'];
  await envoyerTour(gm, { ref: 'pj:hero', order, round: 1 });
  await expect.poll(() => cartouches(player), { timeout: 8000 }).toEqual(['hero', 'gob', 'pjb']);
  await attendreRepos(player);

  await marquerCartouches(player);
  await surveiller(player);
  await envoyerTour(gm, { ref: 'pnj:gob', order, round: 1 });
  await expect.poll(() => legende(player), { timeout: 8000 }).toBe('Tour de Gobelin');

  expect(await cartouches(player)).toEqual(['gob', 'pjb', 'hero']);
  // Aucun cartouche reconstruit : les trois portent encore la marque.
  expect(await cartouchesMarques(player)).toEqual([true, true, true]);
  await expect.poll(async () => (await lireSonde(player)).marques, { timeout: 3000 }).toBeGreaterThan(0);
  // Pas de transform résiduel une fois fini.
  await attendreRepos(player);
  const residuel = await player.evaluate(() =>
    Array.from(document.querySelectorAll('#player-turn-strip .player-turn-card')).map((c) => getComputedStyle(c).transform)
  );
  expect(residuel).toEqual(['none', 'none', 'none']);
  expect(erreurs).toEqual([]);
  await context.close();
});

test('8 — premier affichage : aucune animation sur les cartouches ; avec prefers-reduced-motion : aucune animation du tout', async ({ browser }) => {
  const order = ['pj:hero', 'pnj:gob', 'pj:pjb'];
  const normal = await monterSession(browser, `frise-premier-${Date.now()}`, snapshot(troisPions()));
  await surveiller(normal.player);
  await envoyerTour(normal.gm, { ref: 'pj:hero', order });
  await expect.poll(() => cartouches(normal.player), { timeout: 8000 }).toEqual(['hero', 'gob', 'pjb']);
  await normal.player.waitForTimeout(500);
  expect((await lireSonde(normal.player)).cartes).toBe(0);
  expect(normal.erreurs).toEqual([]);
  await normal.context.close();

  const reduit = await monterSession(browser, `frise-reduit-${Date.now()}`, snapshot(troisPions()), { reducedMotion: 'reduce' });
  expect(await reduit.player.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
  await surveiller(reduit.player);
  await envoyerTour(reduit.gm, { ref: 'pj:hero', order });
  await expect.poll(() => cartouches(reduit.player), { timeout: 8000 }).toEqual(['hero', 'gob', 'pjb']);
  await envoyerTour(reduit.gm, { ref: 'pnj:gob', order });
  await expect.poll(() => cartouches(reduit.player), { timeout: 8000 }).toEqual(['gob', 'pjb', 'hero']);
  await envoyerTour(reduit.gm, { ref: 'pnj:gob', order: ['pnj:gob', 'pj:hero'] });
  await expect.poll(() => cartouches(reduit.player), { timeout: 8000 }).toEqual(['gob', 'hero']);
  await envoyerTour(reduit.gm, { ref: 'pj:hero' });
  await expect(reduit.player.locator('#player-turn-strip')).toBeHidden();
  expect(await lireSonde(reduit.player)).toEqual({ cartes: 0, bandeau: 0, marques: 0 });
  expect(reduit.erreurs).toEqual([]);
  await reduit.context.close();
});

test('9 — fin de combat : le bandeau s’efface par un fondu et finit masqué et vide ; il revient intact', async ({ browser }) => {
  const { context, gm, player, erreurs } = await monterSession(browser, `frise-fin-${Date.now()}`, snapshot(troisPions()));
  const order = ['pj:hero', 'pnj:gob', 'pj:pjb'];
  await surveiller(player);
  await envoyerTour(gm, { ref: 'pj:hero', order });
  await expect(player.locator('#player-turn-strip')).toBeVisible();
  await expect.poll(async () => (await lireSonde(player)).bandeau, { timeout: 3000 }).toBeGreaterThan(0);
  await attendreRepos(player);

  await envoyerTour(gm, { ref: 'pj:hero' });
  await expect(player.locator('#player-turn-strip')).toBeHidden();
  expect(await cartouches(player)).toEqual([]);
  expect(await player.evaluate(() => getComputedStyle(/** @type {Element} */ (document.getElementById('player-turn-strip'))).display)).toBe('none');
  await attendreRepos(player);

  // Le combat reprend : bandeau complet, opaque, sans résidu du fondu précédent.
  await envoyerTour(gm, { ref: 'pnj:gob', order });
  await expect(player.locator('#player-turn-strip')).toBeVisible();
  await expect.poll(() => cartouches(player), { timeout: 8000 }).toEqual(['gob', 'pjb', 'hero']);
  await attendreRepos(player);
  expect(await player.evaluate(() => getComputedStyle(/** @type {Element} */ (document.getElementById('player-turn-strip'))).opacity)).toBe('1');
  expect(erreurs).toEqual([]);
  await context.close();
});

test('10 — deux `mj.turn` enchaînés sans pause : état final exact (actif, ordre, aucun transform résiduel)', async ({ browser }) => {
  const { context, gm, player, erreurs } = await monterSession(browser, `frise-rapide-${Date.now()}`, snapshot(troisPions()));
  const order = ['pj:hero', 'pnj:gob', 'pj:pjb'];
  await envoyerTour(gm, { ref: 'pj:hero', order });
  await expect.poll(() => cartouches(player), { timeout: 8000 }).toEqual(['hero', 'gob', 'pjb']);
  await attendreRepos(player);

  await envoyerTour(gm, { ref: 'pnj:gob', order });
  await envoyerTour(gm, { ref: 'pj:pjb', order });
  await expect.poll(() => legende(player), { timeout: 8000 }).toBe('Tour de Boris');
  expect(await cartouches(player)).toEqual(['pjb', 'hero', 'gob']);
  expect(await indexActif(player)).toBe(0);
  await attendreRepos(player);
  const g = await player.evaluate(() =>
    Array.from(document.querySelectorAll('#player-turn-strip .player-turn-card')).map((c) => ({
      transform: getComputedStyle(c).transform,
      gauche: c.getBoundingClientRect().left,
    }))
  );
  expect(g.map((c) => c.transform)).toEqual(['none', 'none', 'none']);
  expect(g[0].gauche).toBeLessThan(g[1].gauche);
  expect(g[1].gauche).toBeLessThan(g[2].gauche);
  expect(erreurs).toEqual([]);
  await context.close();
});

test('11 — id ↔ « ? » seul (vision) : le cartouche est mis à jour sans aucune animation d’entrée ni de sortie', async ({ browser }) => {
  const snap = snapshot([
    pion('hero', 'pc', { a: 4, b: 4 }, 'Héros'),
    pion('orc', 'npc', { a: 6, b: 4 }, 'Orc'),
  ]);
  const { context, gm, player, erreurs } = await monterSession(browser, `frise-idnull-${Date.now()}`, snap);
  await envoyerTour(gm, { ref: 'pj:hero', order: ['pj:hero', 'pnj:orc'] });
  await expect.poll(() => cartouches(player), { timeout: 8000 }).toEqual(['hero', '?']);
  await attendreRepos(player);
  await surveiller(player);

  await gm.evaluate(async () => {
    const store = await import('../js/state/store.js');
    store.setPortalState('rdc', 'porte-1', 'open');
  });
  await expect.poll(() => cartouches(player), { timeout: 10000 }).toEqual(['hero', 'orc']);
  await gm.evaluate(async () => {
    const store = await import('../js/state/store.js');
    store.setPortalState('rdc', 'porte-1', 'closed');
  });
  await expect.poll(() => cartouches(player), { timeout: 10000 }).toEqual(['hero', '?']);
  await player.waitForTimeout(500);
  expect(await lireSonde(player)).toEqual({ cartes: 0, bandeau: 0, marques: 0 });
  expect(erreurs).toEqual([]);
  await context.close();
});

test('12 — un 2e `mj.turn` en plein glissement : l’animation périmée est menée à son terme avant la mesure (aucun cartouche ne continue de glisser)', async ({ browser }) => {
  const { context, gm, player, erreurs } = await monterSession(browser, `frise-reprise-${Date.now()}`, snapshot(troisPions()));
  const order = ['pj:hero', 'pnj:gob', 'pj:pjb'];
  await envoyerTour(gm, { ref: 'pj:hero', order, round: 1 });
  await expect.poll(() => cartouches(player), { timeout: 8000 }).toEqual(['hero', 'gob', 'pjb']);
  await attendreRepos(player);

  // 1er changement : tout glisse (230 ms). Dès qu'un glissement court, le 2e `mj.turn` part : même
  // actif, seul le round change (« Round 2 » → « Round 3 », même largeur) — aucun cartouche ne
  // change de place, donc aucune nouvelle animation ne recouvre le glissement en cours.
  await envoyerTour(gm, { ref: 'pnj:gob', order, round: 1 });
  await player.waitForFunction(() =>
    document.getAnimations().some((a) => a.playState === 'running' && a.effect instanceof KeyframeEffect && a.effect.target instanceof Element && a.effect.target.classList.contains('player-turn-card'))
  );
  // Précondition : le glissement du 1er tour est bien en cours (sinon le test ne prouverait rien).
  const enVol = await player.evaluate(() =>
    Array.from(document.querySelectorAll('#player-turn-strip .player-turn-card')).some((c) => getComputedStyle(c).transform !== 'none')
  );
  expect(enVol).toBe(true);

  await envoyerTour(gm, { ref: 'pnj:gob', order, round: 2 });
  // Dès que le 2e rendu est là (séparateur « Round 3 »), le glissement périmé a été mené à son terme
  // (la mesure part d'un layout vrai) : plus de transform, plus d'animation sur les cartouches.
  // Lu dans la même tâche que le test du texte : rien ne peut finir entre les deux.
  const etat = await player.waitForFunction(() => {
    const sep = document.querySelector('#player-turn-strip .player-turn-round');
    if (sep?.textContent !== 'Round 3') return false;
    const cartes = Array.from(document.querySelectorAll('#player-turn-strip .player-turn-card'));
    return {
      transforms: cartes.map((c) => getComputedStyle(c).transform),
      animations: cartes.reduce((n, c) => n + c.getAnimations().length, 0),
    };
  }, undefined, { polling: 'raf', timeout: 8000 });
  expect(await etat.jsonValue()).toEqual({ transforms: ['none', 'none', 'none'], animations: 0 });
  expect(await cartouches(player)).toEqual(['gob', 'pjb', 'hero']);
  expect(erreurs).toEqual([]);
  await context.close();
});

test('13 — un combattant ajouté à une frise déjà affichée : son NOUVEAU cartouche s’anime (fondu + échelle), les gardés non reconstruits', async ({ browser }) => {
  const { context, gm, player, erreurs } = await monterSession(browser, `frise-entree-${Date.now()}`, snapshot(troisPions()));
  await envoyerTour(gm, { ref: 'pj:hero', order: ['pj:hero', 'pnj:gob'] });
  await expect.poll(() => cartouches(player), { timeout: 8000 }).toEqual(['hero', 'gob']);
  await attendreRepos(player);
  await marquerCartouches(player);
  await player.evaluate(() => {
    const w = /** @type {any} */ (window);
    w.__entree = { anims: 0, echelle: false, opacite: false };
    const tick = () => {
      for (const c of document.querySelectorAll('#player-turn-strip .player-turn-card')) {
        if (/** @type {any} */ (c).__marque) continue; // seulement le NOUVEAU cartouche
        const anims = c.getAnimations();
        w.__entree.anims = Math.max(w.__entree.anims, anims.length);
        for (const a of anims) {
          for (const k of /** @type {KeyframeEffect} */ (a.effect).getKeyframes()) {
            if (String(k.transform).includes('scale')) w.__entree.echelle = true;
            if (k.opacity !== undefined) w.__entree.opacite = true;
          }
        }
      }
      requestAnimationFrame(tick);
    };
    tick();
  });

  await envoyerTour(gm, { ref: 'pj:hero', order: ['pj:hero', 'pnj:gob', 'pj:pjb'] });
  await expect.poll(() => cartouches(player), { timeout: 8000 }).toEqual(['hero', 'gob', 'pjb']);
  await expect
    .poll(() => player.evaluate(() => /** @type {any} */ (window).__entree.anims), { timeout: 3000 })
    .toBeGreaterThan(0);
  const entree = await player.evaluate(() => /** @type {any} */ (window).__entree);
  expect(entree.echelle).toBe(true);
  expect(entree.opacite).toBe(true);
  // Les deux cartouches déjà là sont restés les mêmes nœuds ; le nouveau n'est pas marqué.
  expect(await cartouchesMarques(player)).toEqual([true, true, false]);
  await attendreRepos(player);
  expect(erreurs).toEqual([]);
  await context.close();
});

test('14 — fin de combat : le bandeau reste visible pendant le fondu (opacité intermédiaire vue), puis seulement masqué', async ({ browser }) => {
  const { context, gm, player, erreurs } = await monterSession(browser, `frise-fondu-${Date.now()}`, snapshot(troisPions()));
  await envoyerTour(gm, { ref: 'pj:hero', order: ['pj:hero', 'pnj:gob', 'pj:pjb'] });
  await expect.poll(() => cartouches(player), { timeout: 8000 }).toEqual(['hero', 'gob', 'pjb']);
  await attendreRepos(player);

  // À chaque image : le bandeau est-il encore affiché, et avec quelle opacité calculée ?
  await player.evaluate(() => {
    const w = /** @type {any} */ (window);
    w.__fondu = { visibleIntermediaire: false, animationOpacite: false };
    const bandeau = /** @type {HTMLElement} */ (document.getElementById('player-turn-strip'));
    const tick = () => {
      const style = getComputedStyle(bandeau);
      const o = Number(style.opacity);
      if (style.display !== 'none' && o > 0.02 && o < 0.98) w.__fondu.visibleIntermediaire = true;
      if (bandeau.getAnimations().some((a) => /** @type {KeyframeEffect} */ (a.effect).getKeyframes().some((k) => k.opacity !== undefined))) {
        w.__fondu.animationOpacite = true;
      }
      requestAnimationFrame(tick);
    };
    tick();
  });

  await envoyerTour(gm, { ref: 'pj:hero' });
  await expect(player.locator('#player-turn-strip')).toBeHidden();
  const fondu = await player.evaluate(() => /** @type {any} */ (window).__fondu);
  expect(fondu).toEqual({ visibleIntermediaire: true, animationOpacite: true });
  expect(await cartouches(player)).toEqual([]);
  expect(erreurs).toEqual([]);
  await context.close();
});

// C1-1 (audit du 21/12/2026) : le MJ republie le tour à une tablette qui se recharge et après une
// annulation. Un `turn.select` sans `order` efface la frise : cette republication doit la porter.

/** Nombre de `turn.select` reçus par la page. @param {import('@playwright/test').Page} page */
const toursRecus = (page) =>
  page.evaluate(
    () => /** @type {any} */ (window).__RPG_TEST_WIRE__.received.filter((/** @type {any} */ e) => e.type === 'turn.select').length
  );

test('15 — la frise survit au rechargement de la tablette, puis à l’annulation du tour', async ({ browser }) => {
  const snap = snapshot([
    pion('hero', 'pc', { a: 4, b: 4 }, 'Héros'),
    pion('gob', 'npc', { a: 3, b: 4 }, 'Gobelin'),
  ]);
  const { context, gm, player, erreurs } = await monterSession(browser, `frise-reveil-${Date.now()}`, snap);
  await envoyerTour(gm, { ref: 'pj:hero', order: ['pj:hero', 'pnj:gob'] });
  await expect.poll(() => cartouches(player), { timeout: 8000 }).toEqual(['hero', 'gob']);

  // 1. Un pas marché, puis « Annuler » : le MJ répond par un `turn.select`.
  await player.evaluate(() => {
    const input = /** @type {any} */ (window).__RPG_APP__.pointerInput;
    for (const mapPos of [{ x: 450, y: 450 }, { x: 450, y: 250 }, { x: 450, y: 250 }]) {
      input.emit({ type: 'tap', mapPos, screenPos: { x: 0, y: 0 } });
    }
  });
  await expect
    .poll(() => gm.evaluate(async () => (await import('../js/state/store.js')).getTurn()?.spentCells ?? 0), { timeout: 8000 })
    .toBeGreaterThan(0);
  await expect(player.locator('#player-turn-undo-btn')).toHaveCount(1);
  await player.waitForTimeout(500);
  const avant = await toursRecus(player);
  await player.locator('#player-turn-undo-btn').click();
  await expect.poll(() => toursRecus(player), { timeout: 8000 }).toBeGreaterThan(avant);
  expect(
    await player.evaluate(async () => (await import('../js/state/store.js')).getTurnOrder()?.order ?? null),
    'frise après l’annulation'
  ).toEqual(['hero', 'gob']);

  // 2. Rechargement de la tablette : elle n'a plus rien, le MJ lui rend le tour ET la frise.
  await player.reload();
  await waitForApp(player);
  await expect.poll(() => cartouches(player), { timeout: 8000 }).toEqual(['hero', 'gob']);
  expect(erreurs).toEqual([]);
  await context.close();
});

test('16 — combattant actif sans pion posé : la tablette rechargée retrouve la frise', async ({ browser }) => {
  const snap = snapshot([pion('hero', 'pc', { a: 4, b: 4 }, 'Héros')]);
  const { context, gm, player, erreurs } = await monterSession(browser, `frise-sans-pion-${Date.now()}`, snap);
  await envoyerTour(gm, { ref: 'pnj:absent', order: ['pnj:absent', 'pj:hero'] });
  await expect.poll(() => cartouches(player), { timeout: 8000 }).toEqual(['?', 'hero']);
  expect(await gm.evaluate(async () => (await import('../js/state/store.js')).getTurn())).toBeNull();

  await player.reload();
  await waitForApp(player);
  await expect.poll(() => cartouches(player), { timeout: 8000 }).toEqual(['?', 'hero']);
  expect(erreurs).toEqual([]);
  await context.close();
});
