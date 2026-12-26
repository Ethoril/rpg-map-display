// @ts-check
import { test, expect } from '@playwright/test';
import { createCampaign, createLevel, createToken } from '../js/core/schema.js';
import { installBrowserTransport, waitForApp, waitForPlayerVision, setPlayerTestVision } from './browserTestTransport.mjs';
import { edgeKey } from '../js/core/cellKey.js';
import { movementRulesFor } from '../js/state/selection.js';

/** @typedef {import('@playwright/test').Browser} Browser */
/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('../js/core/types.js').Cell} Cell */

const START = { a: 2, b: 2 };
const LEVEL_ID = 'rdc';
const TOKEN_ID = 'hero-preview';
const CONFIRMER = 'Retoucher ici pour déplacer';

/** @param {{door?:boolean,npcOutsideFog?:boolean,hex?:boolean,hexNeighbor?:boolean,course?:boolean}} [options] */
function makeSnapshot({ door = false, npcOutsideFog = false, hex = false, hexNeighbor = false, course = false } = {}) {
  const level = createLevel({
    id: LEVEL_ID,
    name: 'RDC',
    imageUrl: 'maps/minimal.webp',
    widthCells: 10,
    heightCells: 8,
    pxPerCell: 140,
    ...(hex ? { grid: { type: 'hex' } } : {}),
    ambient: { level: 0, baked: false },
    portals: door ? [{
      id: 'door-preview',
      a: { cellX: 3, cellY: 2 },
      b: { cellX: 3, cellY: 3 },
      state: 'open',
      freestanding: true,
    }] : [],
  });
  const token = createToken({
    id: TOKEN_ID,
    levelId: LEVEL_ID,
    cell: START,
    kind: 'pc',
    imageUrl: 'maps/minimal.webp',
    speedCells: 3,
    visionDim: 2,
    playerMovable: true,
    ...(course ? { link: { source: 'outil-mj', ref: 'pj:preview' }, runCells: 8 } : {}),
  });
  const tokens = [token];
  if (hexNeighbor) {
    tokens.unshift(createToken({
      id: 'hex-neighbor',
      levelId: LEVEL_ID,
      cell: { a: 3, b: 2 },
      kind: 'pc',
      imageUrl: 'maps/minimal.webp',
      speedCells: 3,
      visionDim: 2,
      playerMovable: true,
    }));
  }
  if (npcOutsideFog) {
    tokens.push(createToken({
      id: 'npc-outside-fog',
      levelId: LEVEL_ID,
      cell: { a: 8, b: 6 },
      kind: 'npc',
      imageUrl: 'maps/minimal.webp',
      speedCells: 3,
      visionDim: 1,
    }));
  }
  return {
    campaign: createCampaign({ campaignId: 'move-preview-e2e', name: 'Aperçus', levels: [level], tokens }),
    activeLevelId: LEVEL_ID,
    selectedTokenId: null,
  };
}

/** @param {Browser} browser @param {Parameters<typeof makeSnapshot>[0]} [options] */
async function openPair(browser, options = {}) {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 1280, height: 720 } });
  const gm = await context.newPage();
  const player = await context.newPage();
  const sessionId = `move-preview-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const snapshot = makeSnapshot(options);
  await Promise.all([
    installBrowserTransport(gm, sessionId, snapshot),
    installBrowserTransport(player, sessionId, snapshot),
  ]);
  await Promise.all([
    gm.goto(`/gm.html?session=${sessionId}`),
    player.goto(`/player.html?session=${sessionId}`),
  ]);
  await Promise.all([waitForApp(gm), waitForApp(player)]);
  await waitForPlayerVision(player);
  await Promise.all([instrumentMovePlanLayer(gm), instrumentMovePlanLayer(player)]);
  return { context, gm, player, sessionId };
}

/** @param {Page} page */
async function releverTextesCanvas(page) {
  await page.evaluate(() => {
    const app = /** @type {any} */ (window).__RPG_APP__;
    const ctx = /** @type {CanvasRenderingContext2D} */ (app.context);
    const clearRect = ctx.clearRect.bind(ctx);
    const fillText = ctx.fillText.bind(ctx);
    const w = /** @type {any} */ (window);
    w.__textesCanvas = [];
    ctx.clearRect = (x, y, width, height) => {
      if (x === 0 && y === 0 && width === ctx.canvas.width && height === ctx.canvas.height) w.__textesCanvas = [];
      clearRect(x, y, width, height);
    };
    ctx.fillText = (text, x, y, maxWidth) => {
      const tr = ctx.getTransform();
      const ratio = ctx.canvas.width / app.camera.screenWidth;
      const width = Math.min(maxWidth ?? Infinity, ctx.measureText(text).width) * tr.a / ratio;
      w.__textesCanvas.push({
        text, width, x: (x * tr.a + tr.e) / ratio, y: (y * tr.d + tr.f) / ratio,
        size: Number(ctx.font.match(/([\d.]+)px/)?.[1]) * tr.a / ratio,
      });
      fillText(text, x, y, maxWidth);
    };
  });
  return () => page.evaluate(() => /** @type {any} */ (window).__textesCanvas);
}

/** @param {Page} page */
async function instrumentMovePlanLayer(page) {
  await page.evaluate(async () => {
    const { MovePlanLayer } = await import('../js/render/layers/movePlan.js');
    const original = MovePlanLayer.prototype.render;
    /** @type {any} */ (window).__movePlanRenderCounts = [];
    /** @this {InstanceType<typeof MovePlanLayer>} @param {Parameters<typeof original>} args @returns {ReturnType<typeof original>} */
    const wrappedRender = function (...args) {
      const count = original.apply(this, args);
      /** @type {any} */ (window).__movePlanRenderCounts.push(count);
      return count;
    };
    MovePlanLayer.prototype.render = wrappedRender;
  });
}

/** @param {Page} page @param {Cell} cell */
async function screenPoint(page, cell) {
  return page.evaluate(/** @param {Cell} target */ async (target) => {
    const [{ gridFor }, store] = await Promise.all([
      import('../js/grid/index.js'),
      import('../js/state/store.js'),
    ]);
    const level = store.getActiveLevel();
    if (!level) throw new Error('Étage actif absent');
    const app = /** @type {any} */ (window).__RPG_APP__;
    const point = app.camera.mapToScreen(gridFor(level).pointFromCell(target));
    const rect = app.canvas.getBoundingClientRect();
    return { screenX: point.screenX + rect.left, screenY: point.screenY + rect.top };
  }, cell);
}

/** @param {Page} page @param {Cell} cell */
async function tapCell(page, cell) {
  const point = await screenPoint(page, cell);
  await page.mouse.click(point.screenX, point.screenY);
}

/** @param {Page} page @param {import('../js/core/types.js').MapPoint} mapPoint */
async function tapMapPoint(page, mapPoint) {
  const screen = await page.evaluate(/** @param {import('../js/core/types.js').MapPoint} target */ (target) => {
    const app = /** @type {any} */ (window).__RPG_APP__;
    const point = app.camera.mapToScreen(target);
    const rect = app.canvas.getBoundingClientRect();
    return { x: rect.left + point.screenX, y: rect.top + point.screenY };
  }, mapPoint);
  await page.mouse.click(screen.x, screen.y);
}

/** @param {Page} player @param {string} gmClientId */
async function addGmPresenceToPlayer(player, gmClientId) {
  await player.evaluate(/** @param {string} clientId */ async (clientId) => {
    const { updatePresence } = await import('../js/state/presence.js');
    updatePresence(clientId, { role: 'gm', at: Date.now(), build: 1, label: 'MJ' });
  }, gmClientId);
}

/** @param {Page} page @param {string} sessionId */
async function readSharedPreviews(page, sessionId) {
  return page.evaluate(/** @param {string} sid */ async (sid) =>
    /** @type {any} */ (window).__rpgTestMovePreviews('get', sid, 'test-reader', null), sessionId);
}

/** @param {Page} page @param {'visible'|'explored'} kind */
async function canvasPixelSignature(page, kind) {
  return page.evaluate(/** @param {'visible'|'explored'} which */ async (which) => {
    const store = await import('../js/state/store.js');
    const app = /** @type {any} */ (window).__RPG_APP__;
    const level = store.getActiveLevel();
    const canvas = which === 'visible'
      ? app.getPlayerVisibleCanvas(level)
      : app.getPlayerExploredCanvas(level);
    if (!canvas) return null;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const { width, height } = canvas;
    const pixels = ctx.getImageData(0, 0, width, height).data;
    let first = 2166136261;
    let second = 0x9e3779b9;
    for (const value of pixels) {
      first = Math.imul(first ^ value, 16777619) >>> 0;
      second = (Math.imul(second ^ value, 2246822519) + 3266489917) >>> 0;
    }
    return `${width}x${height}:${first.toString(16)}:${second.toString(16)}`;
  }, kind);
}

/** @param {Page} page @param {'visible'|'explored'} kind */
async function currentMaskObservation(page, kind) {
  return page.evaluate(/** @param {'visible'|'explored'} which */ async (which) => {
    const store = await import('../js/state/store.js');
    const { decodeFogPng } = await import('../js/vision/fog.js');
    const app = /** @type {any} */ (window).__RPG_APP__;
    const level = store.getActiveLevel();
    if (!level) return null;
    const png = which === 'visible'
      ? store.getSessionVision(level.id)
      : store.getSessionFog(level.id);
    const canvas = which === 'visible'
      ? app.getPlayerVisibleCanvas(level)
      : app.getPlayerExploredCanvas(level);
    if (!png || !canvas) return null;
    const expected = await decodeFogPng(png, level.widthCells, level.heightCells);
    if (!expected) return null;
    /** @param {any} source */
    const signature = (source) => {
      const ctx = source.getContext('2d');
      if (!ctx) return null;
      const pixels = ctx.getImageData(0, 0, source.width, source.height).data;
      let first = 2166136261;
      let second = 0x9e3779b9;
      for (const value of pixels) {
        first = Math.imul(first ^ value, 16777619) >>> 0;
        second = (Math.imul(second ^ value, 2246822519) + 3266489917) >>> 0;
      }
      return `${source.width}x${source.height}:${first.toString(16)}:${second.toString(16)}`;
    };
    return { actual: signature(canvas), decodedCurrentPng: signature(expected) };
  }, kind);
}

/** @param {Page} player */
async function waitForActualVisionCanvases(player) {
  await player.evaluate(async () => {
    const app = /** @type {any} */ (window).__RPG_APP__;
    await app.transport.publish({ type: 'vision.request', payload: {}, at: Date.now(), by: 'players' });
  });
  // Le fog initial est publié avec un délai trailing d'une seconde et son décodage est asynchrone.
  // L'accesseur de canvas peut alors rendre son ancien cache tout en décodant le PNG courant.
  // Attendre le décodage exact du PNG stocké, puis 1,2 s sans changement, garantit que le
  // baseline pris ensuite représente les masques finaux de la session, pas un canvas provisoire.
  /** @type {string|null} */
  let signatureStable = null;
  let stableSince = 0;
  await expect.poll(async () => {
    const observations = await Promise.all([
      currentMaskObservation(player, 'visible'),
      currentMaskObservation(player, 'explored'),
    ]);
    if (observations.some((observation) =>
      !observation || !observation.actual || observation.actual !== observation.decodedCurrentPng
    )) {
      signatureStable = null;
      stableSince = Date.now();
      return false;
    }
    const current = observations.map((observation) => observation?.actual).join('|');
    if (current !== signatureStable) {
      signatureStable = current;
      stableSince = Date.now();
      return false;
    }
    return Date.now() - stableSince >= 1200;
  }, { timeout: 15000, intervals: [100, 200] }).toBe(true);
}

test('le MJ prépare et valide un trajet rendu sur les deux vues sans toucher à la vision avant validation', async ({ browser }) => {
  const { context, gm, player, sessionId } = await openPair(browser);
  try {
    await waitForActualVisionCanvases(player);
    const textesMj = await releverTextesCanvas(gm);
    const textesJoueur = await releverTextesCanvas(player);
    const gmClientId = await gm.evaluate(() => /** @type {any} */ (window).__RPG_APP__.transport.getClientId());
    await addGmPresenceToPlayer(player, gmClientId);

    await tapCell(gm, START);
    await expect.poll(() => gm.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return store.getState().selectedTokenId;
    })).toBe(TOKEN_ID);
    await expect.poll(() => gm.evaluate(() => Boolean(/** @type {any} */ (window).__RPG_TEST_WIRE__.savedSnapshot))).toBe(true);
    const persistedBeforePreview = await gm.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.savedSnapshot);
    const signaturesBeforePreview = await Promise.all([
      canvasPixelSignature(player, 'visible'),
      canvasPixelSignature(player, 'explored'),
    ]);
    await tapCell(gm, { a: 3, b: 2 });
    await expect.poll(async () => Object.keys(await readSharedPreviews(gm, sessionId)).length).toBe(1);
    await expect.poll(async () => (await textesMj()).map((/** @type {any} */ entry) => entry.text)).toContain(CONFIRMER);
    expect((await textesJoueur()).map((/** @type {any} */ entry) => entry.text)).not.toContain(CONFIRMER);
    expect(await Promise.all([
      canvasPixelSignature(player, 'visible'),
      canvasPixelSignature(player, 'explored'),
    ])).toEqual(signaturesBeforePreview);
    await tapCell(gm, { a: 3, b: 3 });
    await expect.poll(async () => {
      const previews = await readSharedPreviews(gm, sessionId);
      return Object.values(previews)[0]?.revision;
    }).toBe(2);

    const gmPreview = Object.values(await readSharedPreviews(gm, sessionId))[0];
    expect(gmPreview).toMatchObject({
      levelId: LEVEL_ID,
      tokenId: TOKEN_ID,
      start: START,
      path: [START, { a: 3, b: 2 }, { a: 3, b: 3 }],
      destination: { a: 3, b: 3 },
      remaining: 1,
    });
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (window).__movePlanRenderCounts.some((/** @type {number} */ count) => count > 0))).toBe(true);
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (window).__movePlanRenderCounts.some((/** @type {number} */ count) => count > 0))).toBe(true);
    expect(await Promise.all([
      canvasPixelSignature(player, 'visible'),
      canvasPixelSignature(player, 'explored'),
    ])).toEqual(signaturesBeforePreview);

    const beforeCommit = await gm.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const wire = /** @type {any} */ (window).__RPG_TEST_WIRE__;
      return {
        cell: store.getCampaign()?.tokens.find((token) => token.id === 'hero-preview')?.cell,
        snapshot: wire.savedSnapshot,
      };
    });
    expect(beforeCommit.cell).toEqual(START);
    expect(beforeCommit.snapshot).toBeTruthy();
    expect(beforeCommit.snapshot).toBe(persistedBeforePreview);
    const parsedSnapshot = JSON.parse(beforeCommit.snapshot);
    expect(parsedSnapshot.movePreviews).toBeUndefined();
    expect(JSON.stringify(parsedSnapshot)).not.toContain(gmPreview.planId);

    // Confirmer l'arrivée valide le plan ; le contrôleur publie alors un unique token.move.
    await tapCell(gm, { a: 3, b: 3 });
    const committed = await gm.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const wire = /** @type {any} */ (window).__RPG_TEST_WIRE__;
      return {
        token: store.getCampaign()?.tokens.find((item) => item.id === 'hero-preview'),
        selected: store.getState().selectedTokenId,
        moves: wire.published.filter((/** @type {any} */ event) => event.type === 'token.move'),
      };
    });
    expect(committed.token?.cell).toEqual({ a: 3, b: 3 });
    expect(committed.selected).toBeNull();
    expect(committed.moves).toHaveLength(1);
    expect(committed.moves[0].payload.path).toEqual([START, { a: 3, b: 2 }, { a: 3, b: 3 }]);
    await expect.poll(async () => Object.keys(await readSharedPreviews(player, sessionId))).toHaveLength(0);
    await expect.poll(() => player.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return store.getCampaign()?.tokens.find((item) => item.id === 'hero-preview')?.cell;
    })).toEqual({ a: 3, b: 3 });
    await expect.poll(async () => {
      const after = await Promise.all([
        canvasPixelSignature(player, 'visible'),
        canvasPixelSignature(player, 'explored'),
      ]);
      return after.some((signature, index) => signature !== signaturesBeforePreview[index]);
    }, { timeout: 7000 }).toBe(true);
  } finally {
    await context.close();
  }
});

test('l’invite suit deux trajets tactiles, avec la portée et la Course près du bord à zoom d’ensemble', async ({ browser }, testInfo) => {
  const { context, gm, player, sessionId } = await openPair(browser, { course: true });
  try {
    const textes = await releverTextesCanvas(player);
    const textesMj = await releverTextesCanvas(gm);
    const arrivee = { a: 7, b: 4 };
    await player.evaluate(({ a, b }) => {
      const { camera, frameLoop } = /** @type {any} */ (window).__RPG_APP__;
      camera.setZoom(0.2);
      camera.setPan((a + 0.5) * 140 - (camera.screenWidth / 2 - 24) / camera.zoom,
        (b + 0.5) * 140 - (camera.screenHeight / 2 - 26) / camera.zoom);
      frameLoop.requestFrame();
    }, arrivee);
    const toucher = async (/** @type {Cell} */ cell) => {
      const { screenX, screenY } = await screenPoint(player, cell);
      await player.touchscreen.tap(Math.round(screenX), Math.round(screenY));
    };
    const lireInvite = async () => (await textes()).find((/** @type {any} */ entry) => entry.text === CONFIRMER) ?? null;

    await toucher(START);
    await expect(player.locator('#player-selection-strip')).toBeVisible();
    await toucher({ a: 3, b: 2 });
    await expect.poll(lireInvite).not.toBeNull();
    const inviteMarche = await lireInvite();
    expect((await textes()).map((/** @type {any} */ entry) => entry.text)).not.toContain('Course : Action utilisée');
    await player.touchscreen.tap(50, 550);
    await expect.poll(lireInvite).toBeNull();
    await expect.poll(async () => Object.keys(await readSharedPreviews(player, sessionId))).toHaveLength(0);

    await toucher({ a: 3, b: 3 });
    await expect.poll(lireInvite).not.toBeNull();
    const inviteEtape = await lireInvite();
    await toucher(arrivee);
    await expect.poll(async () => (await textes()).map((/** @type {any} */ entry) => entry.text)).toContain('Course : Action utilisée');
    const inviteCourse = await lireInvite();
    expect(inviteEtape.y).not.toBe(inviteMarche.y);
    expect(inviteCourse.y).not.toBe(inviteEtape.y);
    expect(inviteCourse.size).toBeCloseTo(16);
    expect(inviteCourse.x + inviteCourse.width / 2).toBeLessThan(1280);
    expect((await textes()).some((/** @type {any} */ entry) => entry.text.endsWith('de portée restante'))).toBe(true);
    expect((await textesMj()).map((/** @type {any} */ entry) => entry.text)).not.toContain(CONFIRMER);
    await player.screenshot({ path: testInfo.outputPath('confirmation-au-bord.png') });

    await toucher(arrivee);
    await expect.poll(lireInvite).toBeNull();
    await expect.poll(async () => player.evaluate(async () => (await import('../js/state/store.js')).getCampaign()?.tokens[0]?.cell))
      .toEqual(arrivee);
    await expect.poll(async () => Object.keys(await readSharedPreviews(player, sessionId))).toHaveLength(0);
  } finally {
    await context.close();
  }
});

test('le bouton de retour retire une étape, et toucher la même case permet un aller-retour', async ({ browser }) => {
  const { context, player, sessionId } = await openPair(browser, { course: true });
  try {
    const lire = () => readSharedPreviews(player, sessionId).then((previews) => Object.values(previews)[0]);
    const toucher = async (/** @type {Cell} */ cell) => {
      const { screenX, screenY } = await screenPoint(player, cell);
      await player.touchscreen.tap(Math.round(screenX), Math.round(screenY));
    };
    const first = { a: 3, b: 2 };
    const second = { a: 4, b: 3 };
    await toucher(START);
    await expect(player.locator('#player-selection-strip')).toBeVisible();
    await toucher(first);
    await expect.poll(lire).toMatchObject({ destination: first });
    const original = await lire();
    await toucher(second);
    await expect.poll(lire).toMatchObject({ destination: second });
    const retour = player.getByRole('button', { name: 'Retirer la dernière étape' });
    await retour.tap();
    await expect.poll(lire).toMatchObject({ planId: original.planId, revision: original.revision + 2,
      destination: first, path: original.path, remaining: original.remaining });
    await toucher(second);
    await expect.poll(lire).toMatchObject({ destination: second });
    await toucher(first);
    await expect.poll(lire).toMatchObject({ destination: first, path: [...original.path, second, first] });
    await retour.tap();
    await expect.poll(lire).toMatchObject({ destination: second });
    await retour.tap();
    await expect.poll(lire).toMatchObject({ destination: first });
    await retour.tap();
    await expect.poll(lire).toBeUndefined();
    await expect(retour).toBeHidden();
  } finally {
    await context.close();
  }
});

test('le guide peut être rejoué puis essayé sans interrompre les actions du MJ ni la préparation', async ({ browser }, testInfo) => {
  const { context, gm, player, sessionId } = await openPair(browser, { npcOutsideFog: true });
  try {
    await tapCell(player, START);
    await expect(player.locator('#player-selection-strip')).toBeVisible();
    await tapCell(player, { a: 3, b: 2 });
    const lireTrajets = () => readSharedPreviews(player, sessionId);
    await expect.poll(async () => Object.keys(await lireTrajets())).toHaveLength(1);
    const trajet = await lireTrajets();
    const lireCamera = () => player.evaluate(() => {
      const { x, y, zoom } = /** @type {any} */ (window).__RPG_APP__.camera;
      return { x, y, zoom };
    });
    const vue = await lireCamera();
    const aide = player.getByRole('button', { name: 'Aide de jeu' });
    expect(await aide.boundingBox()).toMatchObject({ width: 44, height: 44 });
    await aide.tap();
    const guide = player.getByRole('dialog', { name: 'Aide de jeu' });
    await expect(guide).toBeVisible();
    await guide.getByRole('button', { name: 'Déplacer mon personnage' }).tap();
    await guide.getByRole('button', { name: 'Choisir l’arrivée' }).tap();
    await expect(guide.getByText(CONFIRMER, { exact: true })).toBeVisible();
    await player.screenshot({ path: testInfo.outputPath('aide-de-jeu.png') });
    await guide.getByRole('button', { name: 'Rejouer la démonstration' }).tap();
    await expect(guide.getByText(/Ton personnage rejoint la case choisie/)).toBeVisible({ timeout: 6500 });
    await guide.getByRole('button', { name: 'À toi d’essayer' }).tap();
    await guide.getByRole('button', { name: 'Pion d’essai' }).tap();
    const cible = guide.getByRole('button', { name: 'Case 5, 3', exact: true });
    await cible.tap();
    await expect(guide.locator('[data-help-caption]')).toHaveText(CONFIRMER);
    await cible.tap();
    await expect(guide.locator('[data-help-caption]')).toHaveText('Ton personnage a rejoint l’arrivée.');

    await gm.evaluate(async () => {
      const transport = /** @type {any} */ (window).__RPG_APP__.transport;
      await transport.publish({ type: 'token.update', payload: { tokenId: 'npc-outside-fog', patch: { label: 'Renfort' } }, at: Date.now(), by: 'gm' });
    });
    await expect.poll(() => player.evaluate(async () => (await import('../js/state/store.js')).getCampaign()?.tokens[1]?.label))
      .toBe('Renfort');
    await guide.getByRole('button', { name: 'Revenir à la partie' }).tap();
    await expect(guide).toBeHidden();
    await expect(aide).toBeFocused();
    expect(await lireCamera()).toEqual(vue);
    expect(await lireTrajets()).toEqual(trajet);
    await expect(player.locator('#player-selection-strip')).toHaveAttribute('data-mode', 'selection');
  } finally {
    await context.close();
  }
});

test('le joueur annule un tap hors zone, conserve sa sélection puis désélectionne sur le second tap', async ({ browser }) => {
  const { context, player, sessionId } = await openPair(browser);
  try {
    await tapCell(player, START);
    await expect.poll(() => player.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return store.getState().selectedTokenId;
    })).toBe(TOKEN_ID);
    await tapCell(player, { a: 1, b: 2 });
    await expect.poll(async () => Object.keys(await readSharedPreviews(player, sessionId)).length).toBe(1);

    // (5,2) est à trois cases du départ mais à quatre de l'arrivée (1,2) : il est hors de
    // la capacité cumulative courante et doit annuler sans perdre la sélection.
    await tapCell(player, { a: 5, b: 2 });
    await expect.poll(async () => Object.keys(await readSharedPreviews(player, sessionId))).toHaveLength(0);
    const selectedAfterCancel = await player.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return store.getState().selectedTokenId;
    });
    expect(selectedAfterCancel).toBe(TOKEN_ID);

    // La même case redevient atteignable depuis le départ restauré. Le second tap sert à
    // confirmer la désélection, pas à lancer un nouveau trajet.
    await tapCell(player, { a: 5, b: 2 });
    await expect.poll(() => player.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return store.getState().selectedTokenId;
    })).toBeNull();
    const events = await player.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.published);
    expect(events.filter((/** @type {any} */ event) => event.type === 'token.move')).toHaveLength(0);
    expect(await readSharedPreviews(player, sessionId)).toEqual({});
  } finally {
    await context.close();
  }
});

test('masquer le personnage pendant sa préparation annule et désélectionne avant une ancienne destination', async ({ browser }) => {
  const { context, gm, player, sessionId } = await openPair(browser);
  try {
    await waitForActualVisionCanvases(player);
    const startIsVisible = await player.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const { gridFor } = await import('../js/grid/index.js');
      const { getOrExtractMaskAlpha, isCellVisibleInMask } = await import('../js/vision/fog.js');
      const app = /** @type {any} */ (window).__RPG_APP__;
      const level = store.getActiveLevel();
      if (!level) return false;
      const mask = getOrExtractMaskAlpha(app.getPlayerVisibleCanvas(level), level.widthCells, level.heightCells);
      return isCellVisibleInMask({ a: 2, b: 2 }, mask, level.widthCells, level.heightCells, level.grid.type, gridFor(level).maskLatticeShift());
    });
    expect(startIsVisible).toBe(true);

    await tapCell(player, START);
    await expect.poll(() => player.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return store.getState().selectedTokenId;
    })).toBe(TOKEN_ID);
    await tapCell(player, { a: 3, b: 2 });
    await expect.poll(async () => Object.keys(await readSharedPreviews(player, sessionId)).length).toBe(1);

    await gm.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const app = /** @type {any} */ (window).__RPG_APP__;
      store.updateToken('hero-preview', { hidden: true });
      await app.transport.publish({
        type: 'token.update',
        payload: { tokenId: 'hero-preview', patch: { hidden: true } },
        at: Date.now(),
        by: 'gm',
      });
    });
    await expect.poll(() => player.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return store.getState().selectedTokenId;
    })).toBeNull();
    await expect.poll(async () => Object.keys(await readSharedPreviews(player, sessionId))).toHaveLength(0);

    await tapCell(player, { a: 3, b: 2 });
    const afterOldDestinationTap = await player.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const wire = /** @type {any} */ (window).__RPG_TEST_WIRE__;
      return {
        token: store.getCampaign()?.tokens.find((item) => item.id === 'hero-preview'),
        selected: store.getState().selectedTokenId,
        moves: wire.published.filter((/** @type {any} */ event) => event.type === 'token.move'),
      };
    });
    expect(afterOldDestinationTap.token?.cell).toEqual(START);
    expect(afterOldDestinationTap.token?.hidden).toBe(true);
    expect(afterOldDestinationTap.selected).toBeNull();
    expect(afterOldDestinationTap.moves).toHaveLength(0);
  } finally {
    await context.close();
  }
});

test('un aperçu de PNJ dont la case est hors du masque publié reste invisible sur la vue joueurs', async ({ browser }) => {
  const { context, gm, player, sessionId } = await openPair(browser, { npcOutsideFog: true });
  try {
    await waitForActualVisionCanvases(player);
    const gmClientId = await gm.evaluate(() => /** @type {any} */ (window).__RPG_APP__.transport.getClientId());
    await addGmPresenceToPlayer(player, gmClientId);
    const ownerIsVisible = await player.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const { gridFor } = await import('../js/grid/index.js');
      const { getOrExtractMaskAlpha, isCellVisibleInMask } = await import('../js/vision/fog.js');
      const app = /** @type {any} */ (window).__RPG_APP__;
      const level = store.getActiveLevel();
      if (!level) return null;
      const mask = getOrExtractMaskAlpha(
        app.getPlayerVisibleCanvas(level), level.widthCells, level.heightCells
      );
      return isCellVisibleInMask(
        { a: 8, b: 6 }, mask, level.widthCells, level.heightCells,
        level.grid.type, gridFor(level).maskLatticeShift()
      );
    });
    expect(ownerIsVisible).toBe(false);
    await player.evaluate(() => { /** @type {any} */ (window).__movePlanRenderCounts = []; });

    await tapCell(gm, { a: 8, b: 6 });
    await expect.poll(() => gm.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return store.getState().selectedTokenId;
    })).toBe('npc-outside-fog');
    await tapCell(gm, { a: 9, b: 6 });
    await expect.poll(async () => Object.keys(await readSharedPreviews(gm, sessionId)).length).toBe(1);
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (window).__movePlanRenderCounts.length)).toBeGreaterThan(0);
    const renderedCounts = await player.evaluate(() => /** @type {any} */ (window).__movePlanRenderCounts);
    expect(renderedCounts.every((/** @type {number} */ count) => count === 0)).toBe(true);
  } finally {
    await context.close();
  }
});

test('une porte refermée ou une position changée invalide la préparation et retire son aperçu', async ({ browser }) => {
  const { context, gm, sessionId } = await openPair(browser, { door: true });
  try {
    await tapCell(gm, START);
    await expect.poll(() => gm.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return store.getState().selectedTokenId;
    })).toBe(TOKEN_ID);

    await tapCell(gm, { a: 3, b: 2 });
    await expect.poll(async () => Object.keys(await readSharedPreviews(gm, sessionId)).length).toBe(1);
    await gm.evaluate(async () => {
      const store = await import('../js/state/store.js');
      store.setPortalState('rdc', 'door-preview', 'closed');
    });
    await expect.poll(async () => Object.keys(await readSharedPreviews(gm, sessionId))).toHaveLength(0);

    await gm.evaluate(async () => {
      const store = await import('../js/state/store.js');
      store.setPortalState('rdc', 'door-preview', 'open');
    });
    await tapCell(gm, { a: 3, b: 2 });
    await expect.poll(async () => Object.keys(await readSharedPreviews(gm, sessionId)).length).toBe(1);
    await gm.evaluate(async () => {
      const store = await import('../js/state/store.js');
      store.moveTokenToCell('hero-preview', { a: 2, b: 3 });
    });
    await expect.poll(async () => Object.keys(await readSharedPreviews(gm, sessionId))).toHaveLength(0);
    const afterPositionChange = await gm.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return {
        cell: store.getCampaign()?.tokens.find((token) => token.id === 'hero-preview')?.cell,
        selected: store.getState().selectedTokenId,
      };
    });
    expect(afterPositionChange.cell).toEqual({ a: 2, b: 3 });
    expect(afterPositionChange.selected).toBe(TOKEN_ID);
  } finally {
    await context.close();
  }
});

test('en hexagone, une marge de hit sur un autre pion ne détourne pas le trajet; sa case exacte reste sélectionnable', async ({ browser }) => {
  const neighbor = { a: 3, b: 2 };
  const firstEndpoint = { a: 3, b: 1 };
  const lastEndpoint = { a: 2, b: 1 };
  for (const role of /** @type {const} */ (['gm', 'player'])) {
    const { context, gm, player, sessionId } = await openPair(browser, { hex: true, hexNeighbor: true });
    const page = role === 'gm' ? gm : player;
    try {
      const proof = await gm.evaluate(async ({ centerCell, edgeCell }) => {
        const [{ gridFor }, { findHitToken }, store] = await Promise.all([
          import('../js/grid/index.js'),
          import('../js/input/tokenHit.js'),
          import('../js/state/store.js'),
        ]);
        const level = store.getActiveLevel();
        const tokens = store.getCampaign()?.tokens ?? [];
        if (!level) throw new Error('Étage hex absent');
        const grid = gridFor(level);
        const center = grid.pointFromCell(centerCell);
        const end = grid.pointFromCell(edgeCell);
        const neighborCenter = grid.pointFromCell({ a: 3, b: 2 });
        // Tap proche du bord partagé avec le pion voisin, dans la cellule vide choisie.
        const edge = {
          x: end.x + (neighborCenter.x - end.x) * 0.35,
          y: end.y + (neighborCenter.y - end.y) * 0.35,
        };
        const inspect = /** @param {import('../js/core/types.js').MapPoint} point */ (point) => ({
          cell: grid.cellFromPoint(point),
          hit: findHitToken(grid, level, point, 0.5, tokens)?.token.id ?? null,
        });
        return { center: inspect(center), edge: inspect(edge), edgePoint: edge };
      }, { centerCell: firstEndpoint, edgeCell: lastEndpoint });
      expect(proof.center.cell).toEqual(firstEndpoint);
      expect(proof.center.hit).toBe('hex-neighbor');
      expect(proof.edge.cell).toEqual(lastEndpoint);
      expect(proof.edge.hit).toBe('hex-neighbor');

      await page.evaluate(async () => {
        const { gridFor } = await import('../js/grid/index.js');
        const store = await import('../js/state/store.js');
        const app = /** @type {any} */ (window).__RPG_APP__;
        const level = store.getActiveLevel();
        if (!level) throw new Error('Étage hex absent');
        app.camera.setZoom(0.5);
        const center = gridFor(level).pointFromCell({ a: 3, b: 2 });
        app.camera.setPan(center.x, center.y);
      });

      await tapCell(page, START);
      await expect.poll(() => page.evaluate(async () =>
        (await import('../js/state/store.js')).getState().selectedTokenId
      )).toBe(TOKEN_ID);

      // La cellule proprement occupée permet toujours de choisir explicitement l’autre pion.
      await tapCell(page, neighbor);
      await expect.poll(() => page.evaluate(async () =>
        (await import('../js/state/store.js')).getState().selectedTokenId
      )).toBe('hex-neighbor');
      await tapCell(page, START);
      await expect.poll(() => page.evaluate(async () =>
        (await import('../js/state/store.js')).getState().selectedTokenId
      )).toBe(TOKEN_ID);

      // Au centre d'une destination puis près du bord d'une seconde, le hit géométrique voit
      // le voisin, mais les deux cellules vides prolongent le trajet du pion déjà choisi.
      await tapCell(page, firstEndpoint);
      await expect.poll(async () => {
        const previews = await readSharedPreviews(page, sessionId);
        return Object.values(previews).some((preview) =>
          preview.tokenId === TOKEN_ID && preview.destination.a === firstEndpoint.a && preview.destination.b === firstEndpoint.b
        );
      }).toBe(true);
      await tapMapPoint(page, proof.edgePoint);
      await expect.poll(() => page.evaluate(async () =>
        (await import('../js/state/store.js')).getState().selectedTokenId
      )).toBe(TOKEN_ID);
      await expect.poll(async () => {
        const previews = await readSharedPreviews(page, sessionId);
        return Object.values(previews).some((preview) =>
          preview.tokenId === TOKEN_ID && preview.destination.a === lastEndpoint.a && preview.destination.b === lastEndpoint.b
        );
      }).toBe(true);

      // Le centre de ce même endpoint valide, même si sa cellule touche la marge du voisin.
      await tapCell(page, lastEndpoint);
      await expect.poll(() => page.evaluate(async () => {
        const store = await import('../js/state/store.js');
        return store.getCampaign()?.tokens.find((token) => token.id === 'hero-preview')?.cell;
      })).toEqual(lastEndpoint);
      await expect.poll(() => page.evaluate(async () =>
        (await import('../js/state/store.js')).getState().selectedTokenId
      )).toBeNull();
    } finally {
      await context.close();
    }
  }
});

// Audit du 08/11/2026, A14 — à la coupure, le transport retire l'aperçu partagé. La préparation
// locale ne doit pas lui survivre : sinon un seul toucher, au retour du réseau, validait un trajet
// que l'autre écran n'avait jamais vu.
test('A14 : une coupure du temps réel abandonne la préparation ; le toucher suivant ne valide rien', async ({ browser }) => {
  const { context, gm, sessionId } = await openPair(browser);
  try {
    await tapCell(gm, START);
    await expect.poll(() => gm.evaluate(async () => (await import('../js/state/store.js')).getState().selectedTokenId)).toBe(TOKEN_ID);
    await tapCell(gm, { a: 3, b: 2 });
    await expect.poll(async () => Object.keys(await readSharedPreviews(gm, sessionId)).length, { message: 'trajet préparé' }).toBe(1);
    await gm.evaluate(() => {
      const wire = /** @type {any} */ (window).__RPG_TEST_WIRE__;
      wire.setConnected(false);
      wire.setConnected(true);
    });
    await tapCell(gm, { a: 3, b: 2 });
    await gm.waitForTimeout(300);
    const cell = await gm.evaluate(async () => (await import('../js/state/store.js')).getCampaign()?.tokens.find((t) => t.id === 'hero-preview')?.cell);
    expect(cell, 'l’ancien trajet n’a pas été validé').toEqual(START);
  } finally {
    await context.close();
  }
});

// Simulation du 26/12/2026 : l'avis restait affiché jusqu'à la prochaine coupure réseau, sous le titre
// « Attention persistance », et recouvrait la sonde de rendu.
test('L’avis « Trajet préparé annulé » s’efface seul, sans parler de persistance', async ({ browser }) => {
  const { context, gm, player } = await openPair(browser);
  try {
    for (const [page, role] of /** @type {Array<[Page, string]>} */ ([[player, 'players'], [gm, 'gm']])) {
      const bandeau = page.locator(`#network-status-${role}`);
      await page.bringToFront();
      await tapCell(page, START);
      await expect.poll(() => page.evaluate(async () => (await import('../js/state/store.js')).getState().selectedTokenId)).toBe(TOKEN_ID);
      await page.evaluate(async () => (await import('../js/state/store.js')).selectToken(null));
      await expect(bandeau).toBeVisible();
      await expect(bandeau).toHaveText('Trajet préparé annulé : la sélection ou l’étage a changé');
      if (role === 'players') await expect(bandeau).toBeHidden({ timeout: 8000 });
      else await expect(bandeau).toContainText('Firebase connecté', { timeout: 8000 });
    }
  } finally {
    await context.close();
  }
});

test('Un avis passager ne masque ni n’efface un état réseau', async ({ page }) => {
  await page.goto('/attributions.html');
  const releve = await page.evaluate(async () => {
    const { createNetworkStatus } = await import('../js/app/session.js');
    const statut = createNetworkStatus('players', 'x');
    const lire = () => (statut.element.style.display === 'none' ? '' : statut.element.textContent);
    const attendre = () => new Promise((ok) => setTimeout(ok, 120));
    const releve = [];
    statut.update('offline');
    statut.notify('avis', 60);
    releve.push(lire());
    statut.update('connected');
    statut.notify('avis', 60);
    releve.push(lire());
    statut.update('offline');
    await attendre();
    releve.push(lire());
    statut.update('warning', 'instantané lourd');
    statut.notify('avis', 60);
    releve.push(lire());
    await attendre();
    releve.push(lire());
    return releve;
  });
  const horsLigne = 'Hors ligne — rien n’est partagé. Reconnexion en cours…';
  expect(releve).toEqual([horsLigne, 'avis', horsLigne, 'avis', 'Attention persistance — instantané lourd']);
});

// ── Audit du 08/11/2026, A12 : la portée d’un grand pion suit toute son emprise, vraie vue joueurs ──
test('A12 : la portée ne propose pas une arrivée hors carte pour un pion 2×2', async ({ browser }) => {
  const sid = `audit-large-border-${Date.now()}`;
  const level = createLevel({ id: 'a', pxPerCell: 100, widthCells: 4, heightCells: 4 });
  const token = createToken({ id: 'hero', levelId: 'a', kind: 'pc', sizeCells: 2, cell: { a: 1, b: 1 }, speedCells: 4 });
  const snapshot = { campaign: createCampaign({ campaignId: sid, levels: [level], tokens: [token] }), activeLevelId: 'a' };
  const context = await browser.newContext();
  try {
    const player = await context.newPage();
    await installBrowserTransport(player, sid, snapshot);
    await player.goto(`/player.html?session=${sid}`);
    await waitForApp(player);
    await setPlayerTestVision(player);
    await player.evaluate(() => {
      const app = /** @type {any} */ (window).__RPG_APP__;
      const point = { x: 150, y: 150 };
      app.pointerInput.onIntention({ type: 'tap', mapPos: point, screenPos: app.camera.mapToScreen(point) });
    });
    await expect.poll(() => player.evaluate(async () => (await import('../js/state/store.js')).getState().selectedTokenId)).toBe('hero');
    await player.evaluate(() => {
      const app = /** @type {any} */ (window).__RPG_APP__;
      const point = { x: 350, y: 150 };
      app.pointerInput.onIntention({ type: 'tap', mapPos: point, screenPos: app.camera.mapToScreen(point) });
    });
    await player.waitForTimeout(300);
    const previews = await player.evaluate(sessionId => /** @type {any} */ (window).__rpgTestMovePreviews('get', sessionId, 'audit-reader', null), sid);
    const destinations = Object.values(/** @type {Record<string, any>} */ (previews)).map(preview => preview.destination);
    await player.evaluate(() => {
      const app = /** @type {any} */ (window).__RPG_APP__;
      const point = { x: 350, y: 150 };
      app.pointerInput.onIntention({ type: 'tap', mapPos: point, screenPos: app.camera.mapToScreen(point) });
    });
    expect(await player.evaluate(async () => (await import('../js/state/store.js')).getCampaign()?.tokens[0]?.cell)).toEqual({ a: 1, b: 1 });
    expect(destinations).not.toContainEqual({ a: 3, b: 1 });
  } finally {
    await context.close();
  }
});

test('A12 : un pion 2×2 ne traverse pas un mur avec son emprise', async ({ browser }) => {
  const sid = `audit-large-wall-${Date.now()}`;
  const level = createLevel({ id: 'a', pxPerCell: 100, widthCells: 5, heightCells: 5, walls: [[{ cellX: 2, cellY: 0 }, { cellX: 2, cellY: 5 }]] });
  const token = createToken({ id: 'hero', levelId: 'a', kind: 'pc', sizeCells: 2, cell: { a: 0, b: 1 }, speedCells: 2 });
  expect(movementRulesFor(token, level).blockedEdges.has(edgeKey({ a: 1, b: 1 }, { a: 2, b: 1 }))).toBe(true);
  const snapshot = { campaign: createCampaign({ campaignId: sid, levels: [level], tokens: [token] }), activeLevelId: 'a' };
  const context = await browser.newContext();
  try {
    const player = await context.newPage();
    await installBrowserTransport(player, sid, snapshot);
    await player.goto(`/player.html?session=${sid}`);
    await waitForApp(player);
    await setPlayerTestVision(player);
    await player.evaluate(() => {
      const app = /** @type {any} */ (window).__RPG_APP__;
      const point = { x: 50, y: 150 };
      app.pointerInput.onIntention({ type: 'tap', mapPos: point, screenPos: app.camera.mapToScreen(point) });
    });
    await expect.poll(() => player.evaluate(async () => (await import('../js/state/store.js')).getState().selectedTokenId)).toBe('hero');
    await player.evaluate(() => {
      const app = /** @type {any} */ (window).__RPG_APP__;
      const point = { x: 150, y: 150 };
      app.pointerInput.onIntention({ type: 'tap', mapPos: point, screenPos: app.camera.mapToScreen(point) });
      app.pointerInput.onIntention({ type: 'tap', mapPos: point, screenPos: app.camera.mapToScreen(point) });
    });
    const position = await player.evaluate(async () => (await import('../js/state/store.js')).getCampaign()?.tokens[0]?.cell);
    expect(position).toEqual({ a: 0, b: 1 });
  } finally {
    await context.close();
  }
});
