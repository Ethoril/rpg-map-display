// @ts-check
import { test, expect } from '@playwright/test';
import { installBrowserTransport, waitForApp } from './browserTestTransport.mjs';

/**
 * Point d'impact d'un sort de zone (contrat de liaison §10.1, version 3, révision du 27/11/2026).
 *
 * L'outil MJ est simulé par le vrai canal `wfrp-map-link` ouvert dans la page MJ (comme
 * `tourDeJeu.spec.mjs`). Le visé se fait en deux temps : `mj.impactQuery` → bandeau et aperçu sur
 * l'écran MJ → le clic POSE le cercle sur la table, visible des joueurs, et ne répond pas → clics
 * et glissers le replacent, accroché à la case → Entrée ou « Valider » envoie l'unique
 * `map.impact { queryId, levelId, cell, refs }`, calculé sur la case finale, et laisse le gabarit.
 * Tout abandon (Échap, demande remplacée, `mj.impactCancel`) retire le cercle de la table.
 * La tablette ne voit ni le bandeau ni l'aperçu — elle voit le cercle dès la pose, c'est le but.
 */

const PX = 100;
const BANDEAU = '#gm-active-tool-banner';

/**
 * @param {string} id @param {string} ref @param {{ a: number, b: number }} cell
 * @param {Record<string, any>} [overrides]
 */
function pionLie(id, ref, cell, overrides = {}) {
  return {
    id, levelId: 'rdc', cell, sizeCells: 1, kind: ref.startsWith('pj:') ? 'pc' : 'npc', imageUrl: '',
    borderColor: '#22c55e', label: id, hidden: false, visionBright: 3, visionDim: 6, emitsLight: null,
    speedCells: 4, playerMovable: true, locked: false, elevation: 0, markers: [], hp: null, health: 'unharmed',
    link: { source: 'outil-mj', ref }, camp: ref.startsWith('pj:') ? 'pj' : 'ennemi',
    ...overrides,
  };
}

/** Pion ordinaire (non lié) : jamais dans `refs`. @param {Record<string, any>} pion */
function nonLie({ link: _link, camp: _camp, ...pion }) {
  return pion;
}

function instantane() {
  return {
    campaign: {
      schemaVersion: 2,
      campaignId: 'point-impact',
      name: 'Point d’impact',
      levels: [{
        id: 'rdc', name: 'Salle', order: 0, imageUrl: '', videoUrl: null, animatedOverlays: [],
        pxPerCell: PX, widthCells: 12, heightCells: 10,
        grid: { type: /** @type {const} */ ('square'), offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: true },
        terrainCost: null, walls: [], portals: [], lights: [], ambient: { level: 1, baked: false },
      }],
      links: [],
      tokens: [
        pionLie('lanceur', 'pj:lanceur', { a: 2, b: 4 }),
        pionLie('gobelin', 'p:gobelin', { a: 5, b: 4 }),
        pionLie('ogre', 'p:ogre', { a: 9, b: 4 }),
        nonLie(pionLie('libre', 'p:x', { a: 4, b: 5 })),
      ],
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
 * Ouvre l'écoute de la carte sur le canal (les `map.impact` émis) et rend l'émetteur outil MJ.
 * @param {import('@playwright/test').Page} gm
 */
async function simulerOutil(gm) {
  await gm.evaluate(() => {
    const w = /** @type {any} */ (window);
    w.__impacts = [];
    w.__outil = new BroadcastChannel('wfrp-map-link');
    w.__outil.onmessage = (/** @type {MessageEvent} */ e) => {
      if (e.data?.from === 'map' && e.data.type === 'map.impact') w.__impacts.push(e.data);
    };
  });
}

/**
 * @param {import('@playwright/test').Page} gm @param {string} type @param {any} payload
 */
const envoyer = (gm, type, payload) => gm.evaluate(([t, p]) => {
  /** @type {any} */ (window).__outil.postMessage({ v: 3, type: t, seq: Date.now(), at: Date.now(), from: 'outil-mj', payload: p });
}, /** @type {const} */ ([type, payload]));

/** @param {import('@playwright/test').Page} gm @returns {Promise<any[]>} */
const impacts = (gm) => gm.evaluate(() => /** @type {any} */ (window).__impacts.map((/** @type {any} */ m) => ({ v: m.v, ...m.payload })));

/** @param {import('@playwright/test').Page} page */
const outilActif = (page) => page.evaluate(() => /** @type {any} */ (window).__RPG_APP__.gmPanel.getActiveToolName());

/** @param {import('@playwright/test').Page} page */
const gabarits = (page) => page.evaluate(async () => (await import('../js/state/store.js')).getCampaign()?.templates ?? []);

/**
 * Point client du centre de la case `(a, b)`, décalé de `(dx, dy)` cases.
 * @param {import('@playwright/test').Page} page @param {number} a @param {number} b
 */
async function pointClient(page, a, b, dx = 0, dy = 0) {
  const s = await page.evaluate((mp) => /** @type {any} */ (window).__RPG_APP__.camera.mapToScreen(mp),
    { x: (a + 0.5 + dx) * PX, y: (b + 0.5 + dy) * PX });
  const box = await page.locator('#board').boundingBox();
  if (!box) throw new Error('Canvas #board introuvable');
  return { x: box.x + s.screenX, y: box.y + s.screenY, sx: s.screenX, sy: s.screenY };
}

/** @param {import('@playwright/test').Page} page @param {number} a @param {number} b */
async function cliquerCase(page, a, b) {
  const p = await pointClient(page, a, b);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.up();
}

/**
 * Pixel du canvas MJ au centre de la case `(a, b)` décalé d'un tiers de case (hors pion).
 * @param {import('@playwright/test').Page} page @param {number} a @param {number} b
 */
async function pixel(page, a, b) {
  const p = await pointClient(page, a, b, 0.3, 0.3);
  return page.evaluate(([x, y]) => {
    const app = /** @type {any} */ (window).__RPG_APP__;
    const res = app.context.canvas.width / app.context.canvas.clientWidth || 1;
    return Array.from(app.context.getImageData(Math.round(x * res), Math.round(y * res), 1, 1).data);
  }, [p.sx, p.sy]);
}

/**
 * @param {import('@playwright/test').Browser} browser
 */
async function monter(browser) {
  const sessionId = `point-impact-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const snap = instantane();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  /** @type {string[]} */
  const erreurs = [];
  const gm = await context.newPage();
  const player = await context.newPage();
  gm.on('pageerror', (e) => erreurs.push(`gm: ${e.message}`));
  player.on('pageerror', (e) => erreurs.push(`player: ${e.message}`));
  await Promise.all([installBrowserTransport(gm, sessionId, snap), installBrowserTransport(player, sessionId, snap)]);
  await Promise.all([gm.goto(`/gm.html?session=${sessionId}`), player.goto(`/player.html?session=${sessionId}`)]);
  await Promise.all([waitForApp(gm), waitForApp(player)]);
  await simulerOutil(gm);
  return { context, gm, player, erreurs };
}

/**
 * Glisse le cercle visé depuis le centre de `(a, b)` jusqu'au point `(a2, b2)` décalé, en
 * franchissant le seuil spatial du glisser de gabarit (5 px) avant le relâchement.
 * @param {import('@playwright/test').Page} page
 * @param {number} a @param {number} b @param {number} a2 @param {number} b2
 */
async function glisserCercle(page, a, b, a2, b2, dx = 0, dy = 0) {
  const depart = await pointClient(page, a, b);
  const arrivee = await pointClient(page, a2, b2, dx, dy);
  await page.mouse.move(depart.x, depart.y);
  await page.mouse.down();
  await page.mouse.move(depart.x + 12, depart.y + 12);
  await page.mouse.move(arrivee.x, arrivee.y, { steps: 4 });
  await page.mouse.up();
}

test('mj.impactQuery → pose du cercle sur la table, replacement, puis Entrée → un seul map.impact', async ({ browser }) => {
  const { context, gm, player, erreurs } = await monter(browser);
  try {
    // Un outil armé est désarmé par le mode, comme par tout changement d'outil.
    await gm.evaluate(() => /** @type {any} */ (window).__RPG_APP__.gmPanel.setActiveTool('ping'));
    await expect(gm.locator('#gm-ping-arm')).toHaveAttribute('aria-pressed', 'true');
    await envoyer(gm, 'mj.impactQuery', { queryId: 'q1', label: 'Boule de feu', radiusCells: 2, casterRef: 'pj:lanceur' });

    const bandeau = gm.locator(BANDEAU);
    const valider = gm.locator('#gm-impact-validate');
    await expect(bandeau).toBeVisible();
    await expect(bandeau).toContainText('Point d’impact : Boule de feu · rayon 2 cases');
    await expect(bandeau).toContainText('clique une case ; Échap annule');
    expect(await outilActif(gm)).toBe('impact-pick');
    await expect(gm.locator('#gm-ping-arm')).toHaveAttribute('aria-pressed', 'false');
    // Rien à valider tant que rien n'est posé.
    await expect(valider).toBeHidden();

    // Aperçu du cercle sous le pointeur, sur l'écran MJ seulement.
    const avant = await pixel(gm, 7, 7);
    const survol = await pointClient(gm, 7, 6);
    await gm.mouse.move(survol.x, survol.y);
    await expect.poll(() => pixel(gm, 7, 7)).not.toEqual(avant);
    const apres = await pixel(gm, 7, 7);
    expect(apres[0]).toBeGreaterThan(apres[1]);
    expect(await gabarits(gm)).toEqual([]);
    expect(await impacts(gm)).toEqual([]);

    // La tablette ne voit ni bandeau ni aperçu.
    await expect(player.locator(BANDEAU)).toHaveCount(0);
    expect(await gabarits(player)).toEqual([]);

    // ⭐ Le clic POSE et ne répond pas : le cercle arrive sur la table, visible des joueurs.
    await cliquerCase(gm, 4, 4);
    await expect.poll(async () => (await gabarits(gm)).length).toBe(1);
    const pose = (await gabarits(gm))[0];
    expect(pose).toMatchObject({ levelId: 'rdc', shape: 'circle', radiusCells: 2, origin: { x: 450, y: 450 }, visibleToPlayers: true });
    await expect.poll(async () => (await gabarits(player)).map((/** @type {any} */ t) => t.id)).toEqual([pose.id]);
    await gm.waitForTimeout(300);
    expect(await impacts(gm)).toEqual([]);

    // Le mode reste armé, et le bandeau passe au second temps du visé.
    expect(await outilActif(gm)).toBe('impact-pick');
    await expect(bandeau).toContainText('déplace le cercle ; Entrée valide, Échap annule');
    await expect(valider).toBeVisible();

    // Un nouveau clic replace le cercle : la tablette suit, et toujours aucune réponse.
    await cliquerCase(gm, 7, 4);
    await expect.poll(async () => (await gabarits(gm))[0].origin).toEqual({ x: 750, y: 450 });
    await expect.poll(async () => (await gabarits(player))[0].origin).toEqual({ x: 750, y: 450 });
    expect(await gabarits(gm)).toHaveLength(1);
    await gm.waitForTimeout(200);
    expect(await impacts(gm)).toEqual([]);

    // Entrée valide : une seule réponse, et les refs sont celles de la case FINALE.
    await gm.keyboard.press('Enter');
    await expect.poll(() => impacts(gm)).toHaveLength(1);
    await gm.waitForTimeout(300);
    const recus = await impacts(gm);
    expect(recus).toHaveLength(1);
    expect(recus[0]).toEqual({ v: 3, queryId: 'q1', levelId: 'rdc', cell: { a: 7, b: 4 }, refs: ['p:gobelin', 'p:ogre'] });

    // Le point d'impact validé reste sur la table, et le mode est rangé.
    await expect(bandeau).toBeHidden();
    expect(await outilActif(gm)).toBe('none');
    expect(await gabarits(gm)).toHaveLength(1);
    expect(await gabarits(player)).toHaveLength(1);

    // Un second clic ne répond plus : la demande est close.
    await cliquerCase(gm, 6, 6);
    await gm.waitForTimeout(200);
    expect(await impacts(gm)).toHaveLength(1);
    expect(erreurs).toEqual([]);
  } finally {
    await context.close();
  }
});

test('visé : le cercle se glisse et s’accroche à la case, « Valider » répond pour la case du glisser', async ({ browser }) => {
  const { context, gm, player, erreurs } = await monter(browser);
  try {
    await envoyer(gm, 'mj.impactQuery', { queryId: 'q1', label: 'Tempête', radiusCells: 2, casterRef: null });
    await cliquerCase(gm, 4, 4);
    await expect.poll(async () => (await gabarits(gm)).length).toBe(1);

    // Glisser jusqu'à un tiers de case après le centre de (6,4) : le cercle se range sur le centre.
    await glisserCercle(gm, 4, 4, 6, 4, 0.3, 0.3);
    await expect.poll(async () => (await gabarits(gm))[0].origin).toEqual({ x: 650, y: 450 });
    await expect.poll(async () => (await gabarits(player))[0].origin).toEqual({ x: 650, y: 450 });
    await gm.waitForTimeout(200);
    expect(await impacts(gm)).toEqual([]);

    await gm.locator('#gm-impact-validate').click();
    await expect.poll(() => impacts(gm)).toEqual([
      { v: 3, queryId: 'q1', levelId: 'rdc', cell: { a: 6, b: 4 }, refs: ['p:gobelin'] },
    ]);
    expect(await outilActif(gm)).toBe('none');
    expect(await gabarits(gm)).toHaveLength(1);
    expect(erreurs).toEqual([]);
  } finally {
    await context.close();
  }
});

test('abandon après la pose : Échap, demande remplacée et mj.impactCancel retirent le cercle de la table', async ({ browser }) => {
  const { context, gm, player, erreurs } = await monter(browser);
  try {
    const bandeau = gm.locator(BANDEAU);

    // Échap avant toute pose : réponse d'abandon, rien n'est arrivé sur la table.
    await envoyer(gm, 'mj.impactQuery', { queryId: 'q0', label: 'Éclair', radiusCells: 1, casterRef: null });
    await expect(bandeau).toContainText('Point d’impact : Éclair · rayon 1 case —');
    await gm.keyboard.press('Escape');
    await expect.poll(() => impacts(gm)).toEqual([{ v: 3, queryId: 'q0', cancelled: true }]);
    await expect(bandeau).toBeHidden();
    expect(await gabarits(gm)).toEqual([]);

    // Échap APRÈS la pose : le cercle quitte la table, chez le MJ comme sur la tablette.
    await envoyer(gm, 'mj.impactQuery', { queryId: 'q1', label: 'Tempête', radiusCells: 1, casterRef: null });
    await cliquerCase(gm, 4, 4);
    await expect.poll(async () => (await gabarits(player)).length).toBe(1);
    await gm.keyboard.press('Escape');
    await expect.poll(() => impacts(gm)).toHaveLength(2);
    expect((await impacts(gm))[1]).toEqual({ v: 3, queryId: 'q1', cancelled: true });
    await expect.poll(async () => (await gabarits(gm)).length).toBe(0);
    await expect.poll(async () => (await gabarits(player)).length).toBe(0);
    await expect(bandeau).toBeHidden();

    // Demande remplacée pendant le visé : le cercle de la première s'en va avec elle.
    await envoyer(gm, 'mj.impactQuery', { queryId: 'q2', label: 'A', radiusCells: 1, casterRef: null });
    await cliquerCase(gm, 4, 4);
    await expect.poll(async () => (await gabarits(gm)).length).toBe(1);
    await envoyer(gm, 'mj.impactQuery', { queryId: 'q3', label: 'B', radiusCells: 3, casterRef: null });
    await expect(bandeau).toContainText('Point d’impact : B · rayon 3 cases');
    await expect(bandeau).toContainText('clique une case ; Échap annule');
    await expect.poll(() => impacts(gm)).toHaveLength(3);
    expect((await impacts(gm))[2]).toEqual({ v: 3, queryId: 'q2', cancelled: true });
    await expect.poll(async () => (await gabarits(gm)).length).toBe(0);
    await expect.poll(async () => (await gabarits(player)).length).toBe(0);
    await expect(gm.locator('#gm-impact-validate')).toBeHidden();

    // `mj.impactCancel` pendant le visé : cercle retiré, bandeau rangé, AUCUNE réponse de plus.
    await cliquerCase(gm, 4, 4);
    await expect.poll(async () => (await gabarits(gm)).length).toBe(1);
    await envoyer(gm, 'mj.impactCancel', { queryId: 'q3' });
    await expect(bandeau).toBeHidden();
    expect(await outilActif(gm)).toBe('none');
    await expect.poll(async () => (await gabarits(gm)).length).toBe(0);
    await gm.waitForTimeout(300);
    expect(await impacts(gm)).toHaveLength(3);
    expect(await gabarits(player)).toEqual([]);
    expect(erreurs).toEqual([]);
  } finally {
    await context.close();
  }
});

test('sort annulé dans l’outil MJ : son cercle validé quitte la table, celui d’un autre sort reste', async ({ browser }) => {
  const { context, gm, player, erreurs } = await monter(browser);
  try {
    for (const [i, queryId] of ['q1', 'q2'].entries()) {
      await envoyer(gm, 'mj.impactQuery', { queryId, label: 'Purification', radiusCells: 1, casterRef: null });
      await cliquerCase(gm, 4 + 3 * i, 4);
      await expect.poll(async () => (await gabarits(gm)).length).toBe(i + 1);
      await gm.keyboard.press('Enter');
      await expect.poll(() => impacts(gm)).toHaveLength(i + 1);
    }
    await expect.poll(async () => (await gabarits(player)).length).toBe(2);
    await envoyer(gm, 'fx.undo', { impactId: 'q1' });
    for (const page of [gm, player]) await expect.poll(async () => (await gabarits(page)).map((/** @type {any} */ t) => t.origin)).toEqual([{ x: 750, y: 450 }]);
    // Une seconde fois, ou pour un sort sans cercle : rien.
    await envoyer(gm, 'fx.undo', { impactId: 'q1' });
    await envoyer(gm, 'fx.undo', { impactId: 'q9' });
    await gm.waitForTimeout(200);
    expect(await gabarits(gm)).toHaveLength(1);
    expect(erreurs).toEqual([]);
  } finally {
    await context.close();
  }
});
