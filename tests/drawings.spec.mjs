// @ts-check
import { test, expect } from '@playwright/test';
import { installBrowserTransport, waitForApp, waitForPlayerVision } from './browserTestTransport.mjs';

/**
 * G-8 — dessin à main levée du MJ, caché par le brouillard (cadrage
 * `docs/CADRAGE-G7-G8-2026-12-04.md` §2.4, critères d'acceptation repris un par un).
 *
 * Deux postes réels, MJ (`gm.html`) et tablette (`player.html`), reliés par le transport de test.
 * Le brouillard de la tablette est le VRAI : la vision calculée par le Mac pour le PJ, enfermé à
 * gauche d'une cloison pleine en x = 6 ; la moitié droite n'est ni vue ni explorée. Aucun bouchon,
 * aucune carte de `maps/`.
 *
 * Interface attendue (palette « Dessin » du rail, `js/ui/gm/drawingTools.js`) :
 * `#gm-rail-drawing-tools`, `#gm-draw-pen` (outil `draw`), `#gm-draw-eraser` (outil `draw-erase`),
 * `#gm-draw-clear` (« Tout effacer », étage affiché). Défauts : rouge `#ef4444`, 0,15 case.
 * Les tracés partent à droite de x = 450 px carte : la palette ouverte couvre le coin haut gauche du
 * canvas, comme pour le pinceau de fog.
 */

const PX = 100;

function instantane() {
  return {
    campaign: {
      schemaVersion: 2,
      campaignId: 'dessin-mj',
      name: 'Dessin du MJ',
      levels: [{
        id: 'rdc', name: 'Salle', order: 0, imageUrl: '', videoUrl: null, animatedOverlays: [],
        pxPerCell: PX, widthCells: 12, heightCells: 10,
        grid: { type: /** @type {const} */ ('square'), offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: true },
        terrainCost: null,
        walls: [[{ cellX: 6, cellY: 0 }, { cellX: 6, cellY: 10 }]],
        portals: [], lights: [], ambient: { level: 1, baked: false },
      }],
      links: [],
      tokens: [{
        id: 'pj', levelId: 'rdc', cell: { a: 2, b: 8 }, sizeCells: 1, kind: 'pc', imageUrl: '',
        borderColor: '#22c55e', label: 'PJ', hidden: false, visionBright: 20, visionDim: 20, emitsLight: null,
        speedCells: 4, playerMovable: true, locked: false, elevation: 0, markers: [], hp: null, health: 'unharmed',
      }],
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
 * Point client et écran du point carte `(x, y)` (pixels carte : cellule × 100, origine nulle).
 * @param {import('@playwright/test').Page} page @param {number} x @param {number} y
 */
async function point(page, x, y) {
  const s = await page.evaluate((mp) => /** @type {any} */ (window).__RPG_APP__.camera.mapToScreen(mp), { x, y });
  const box = await page.locator('#board').boundingBox();
  if (!box) throw new Error('Canvas #board introuvable');
  return { x: box.x + s.screenX, y: box.y + s.screenY, sx: s.screenX, sy: s.screenY };
}

/** Pixel du canvas au point carte `(x, y)`. @param {import('@playwright/test').Page} page @param {number} x @param {number} y */
async function pixel(page, x, y) {
  const p = await point(page, x, y);
  return page.evaluate(([sx, sy]) => {
    const app = /** @type {any} */ (window).__RPG_APP__;
    const res = app.context.canvas.width / app.context.canvas.clientWidth || 1;
    return Array.from(app.context.getImageData(Math.round(sx * res), Math.round(sy * res), 1, 1).data);
  }, [p.sx, p.sy]);
}

/** @param {number[]} a @param {number[]} b */
const ecart = (a, b) => Math.max(...a.slice(0, 3).map((v, i) => Math.abs(v - b[i])));

/**
 * Trace au doigt (souris) la polyligne donnée en points carte. `avantRelacher` s'exécute bouton
 * encore enfoncé, après le dernier mouvement.
 * @param {import('@playwright/test').Page} page
 * @param {Array<[number, number]>} points
 * @param {(() => Promise<void>)} [avantRelacher]
 */
async function tracer(page, points, avantRelacher) {
  const [x0, y0] = points[0];
  const depart = await point(page, x0, y0);
  await page.mouse.move(depart.x, depart.y);
  await page.mouse.down();
  for (const [x, y] of points.slice(1)) {
    const p = await point(page, x, y);
    await page.mouse.move(p.x, p.y, { steps: 6 });
  }
  if (avantRelacher) await avantRelacher();
  await page.mouse.up();
}

/** @param {import('@playwright/test').Page} page @returns {Promise<any[]>} */
const traits = (page) => page.evaluate(async () => (await import('../js/state/store.js')).getCampaign()?.drawings ?? []);

/** @param {import('@playwright/test').Page} page @returns {Promise<any[]>} */
const publies = (page) => page.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.published
  .filter((/** @type {any} */ e) => typeof e.type === 'string' && e.type.startsWith('drawing.'))
  .map((/** @type {any} */ e) => ({ type: e.type, payload: e.payload, by: e.by })));

/** @param {import('@playwright/test').Page} gm */
async function armerCrayon(gm) {
  if (!(await gm.locator('#gm-draw-pen').isVisible())) await gm.locator('#gm-rail-drawing-tools').click();
  await gm.locator('#gm-draw-pen').click();
  await expect.poll(() => gm.evaluate(() => /** @type {any} */ (window).__RPG_APP__.gmPanel.getActiveToolName())).toBe('draw');
}

/** @param {import('@playwright/test').Browser} browser */
async function monter(browser) {
  const sessionId = `dessin-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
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
  await waitForPlayerVision(player);
  return { context, gm, player, erreurs };
}

test('G-8 : un trait relâché apparaît sur la tablette ; rien n’est publié pendant le tracé', async ({ browser }) => {
  const { context, gm, player, erreurs } = await monter(browser);
  try {
    await armerCrayon(gm);
    await tracer(gm, [[460, 250], [580, 250], [580, 450]], async () => {
      expect(await publies(gm), 'rien ne part pendant le tracé').toEqual([]);
      expect(await traits(player)).toEqual([]);
    });

    await expect.poll(() => traits(player).then((t) => t.length)).toBe(1);
    const envoyes = await publies(gm);
    expect(envoyes.map((e) => e.type)).toEqual(['drawing.add']);
    expect(envoyes[0].by).toBe('gm');
    const d = envoyes[0].payload.drawing;
    expect(d.levelId).toBe('rdc');
    expect(d.color).toBe('#ef4444');
    expect(d.width).toBe(0.15);
    // Coordonnées de cellule, jamais de pixel (CONVENTIONS.md §1) : (460, 250) px → (4,6 ; 2,5).
    expect(d.points[0].cellX).toBeCloseTo(4.6, 1);
    expect(d.points[0].cellY).toBeCloseTo(2.5, 1);
    expect(d.points.at(-1).cellX).toBeCloseTo(5.8, 1);
    expect(d.points.at(-1).cellY).toBeCloseTo(4.5, 1);
    expect(await traits(player)).toEqual([d]);

    // La tablette le DESSINE, en rouge, dans la zone vue.
    await expect.poll(async () => {
      const [r, g] = await pixel(player, 520, 250);
      return r > 150 && g < 120;
    }).toBe(true);
    expect(erreurs).toEqual([]);
  } finally {
    await context.close();
  }
});

test('G-8 : un trait dans une zone non révélée ne se voit pas sur la tablette, puis apparaît à la révélation', async ({ browser }) => {
  const { context, gm, player, erreurs } = await monter(browser);
  try {
    await armerCrayon(gm);
    await tracer(gm, [[800, 250], [1100, 250]]);
    await expect.poll(() => traits(player).then((t) => t.length)).toBe(1);

    // Sous le fog : le pixel du trait est celui d'un endroit voisin sans trait.
    await player.waitForTimeout(300);
    expect(ecart(await pixel(player, 950, 250), await pixel(player, 950, 450)), 'le trait se voit sous le brouillard').toBeLessThanOrEqual(4);

    // Le MJ révèle la moitié droite au pinceau : le trait apparaît, sans nouvel envoi de trait.
    await gm.evaluate(() => /** @type {any} */ (window).__RPG_APP__.gmPanel.setActiveTool('fog-reveal'));
    for (const y of [150, 250, 350, 450]) await tracer(gm, [[650, y], [1150, y]]);
    await expect.poll(async () => ecart(await pixel(player, 950, 250), await pixel(player, 950, 450)), { timeout: 8000 })
      .toBeGreaterThan(30);
    expect((await publies(gm)).map((e) => e.type)).toEqual(['drawing.add']);
    expect(erreurs).toEqual([]);
  } finally {
    await context.close();
  }
});

test('G-8 : gomme et « Tout effacer » sur les deux écrans ; un F5 du MJ retrouve les traits', async ({ browser }) => {
  const { context, gm, player, erreurs } = await monter(browser);
  try {
    await armerCrayon(gm);
    await tracer(gm, [[460, 250], [580, 250]]);
    await tracer(gm, [[460, 450], [580, 450]]);
    await expect.poll(() => traits(player).then((t) => t.length)).toBe(2);
    const [haut, bas] = await traits(gm);

    // Gomme : un tap sur le trait du haut le retire, et lui seul.
    await gm.locator('#gm-draw-eraser').click();
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (window).__RPG_APP__.gmPanel.getActiveToolName())).toBe('draw-erase');
    const cible = await point(gm, 520, 252);
    await gm.mouse.click(cible.x, cible.y);
    await expect.poll(() => traits(player).then((t) => t.map((d) => d.id))).toEqual([bas.id]);
    expect((await traits(gm)).map((d) => d.id)).toEqual([bas.id]);
    expect((await publies(gm)).at(-1)).toEqual({ type: 'drawing.remove', payload: { drawingId: haut.id }, by: 'gm' });

    // F5 du MJ : le trait restant revient de la sauvegarde.
    await expect.poll(() => gm.evaluate(() => {
      const saved = /** @type {any} */ (window).__RPG_TEST_WIRE__.savedSnapshot;
      return saved ? (JSON.parse(saved).campaign.drawings ?? []).map((/** @type {any} */ d) => d.id) : [];
    })).toEqual([bas.id]);
    const sauve = await gm.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.savedSnapshot);
    await gm.addInitScript((json) => { /** @type {any} */ (window).__RPG_TEST_WIRE__.snapshot = JSON.parse(json); }, sauve);
    await gm.reload();
    await waitForApp(gm);
    expect((await traits(gm)).map((d) => d.id)).toEqual([bas.id]);

    // « Tout effacer » vide l'étage affiché, sur les deux écrans.
    await gm.locator('#gm-rail-drawing-tools').click();
    await gm.locator('#gm-draw-clear').click();
    await expect.poll(() => traits(player)).toEqual([]);
    expect(await traits(gm)).toEqual([]);
    expect((await publies(gm)).at(-1)).toEqual({ type: 'drawing.clear', payload: { levelId: 'rdc' }, by: 'gm' });
    expect(erreurs).toEqual([]);
  } finally {
    await context.close();
  }
});

test('G-8 : la tablette n’offre aucun outil de dessin, un glisser y reste un pan', async ({ browser }) => {
  const { context, gm, player, erreurs } = await monter(browser);
  try {
    await expect(player.locator('[id^="gm-draw"], #gm-rail-drawing-tools')).toHaveCount(0);
    const a = await point(player, 300, 300);
    await player.mouse.move(a.x, a.y);
    await player.mouse.down();
    await player.mouse.move(a.x + 120, a.y + 60, { steps: 8 });
    await player.mouse.up();
    await player.waitForTimeout(200);
    expect(await publies(player)).toEqual([]);
    expect(await traits(player)).toEqual([]);
    expect(await traits(gm)).toEqual([]);
    expect(erreurs).toEqual([]);
  } finally {
    await context.close();
  }
});

test('G-8 : un long gribouillis est simplifié sous le plafond, jamais refusé', async ({ browser }) => {
  const { context, gm, player, erreurs } = await monter(browser);
  try {
    await armerCrayon(gm);
    /** @type {Array<[number, number]>} */
    const gribouillis = [];
    for (let i = 0; i < 150; i++) gribouillis.push([460 + i * 0.8, i % 2 === 0 ? 120 : 520]);
    await tracer(gm, gribouillis);
    await expect.poll(() => traits(player).then((t) => t.length)).toBe(1);
    const { DRAWING_MAX_POINTS } = await gm.evaluate(() => import('../js/core/constants.js').then((m) => ({ DRAWING_MAX_POINTS: m.DRAWING_MAX_POINTS })));
    const [d] = await traits(player);
    expect(d.points.length).toBeGreaterThanOrEqual(2);
    expect(d.points.length).toBeLessThanOrEqual(DRAWING_MAX_POINTS);
    expect(erreurs).toEqual([]);
  } finally {
    await context.close();
  }
});
