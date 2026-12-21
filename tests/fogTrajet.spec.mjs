// @ts-check
import { test, expect } from '@playwright/test';
import { installBrowserTransport, waitForApp, waitForPlayerVision } from './browserTestTransport.mjs';

/**
 * Qui révèle un trajet, et qui ne le révèle pas.
 *
 * Un joueur **marche** son déplacement : les cases traversées et ce qu'il en a aperçu lui
 * restent acquis (critère 7). Le MJ, lui, franchit les murs et pose son pion où il veut :
 * son glisser n'est pas un trajet marché, et ne doit révéler que ce qui se voit depuis la
 * case d'arrivée.
 *
 * Le code faisait l'inverse jusqu'au 02/08/2026. Les deux moitiés du test cassent
 * indépendamment : ne vérifier que la première laisserait le glisser MJ continuer
 * d'ouvrir des couloirs que personne n'a parcourus.
 */

// Carte longue et vide. La vision est courte (2 cases) et le trajet long (24 cases) :
// le milieu du trajet est hors de portée du départ **comme** de l'arrivée. C'est la seule
// façon de distinguer « le trajet est révélé » de « l'arrivée est révélée ».
const CELL_DEPART = { a: 2, b: 8 };
const CELL_ARRIVEE = { a: 26, b: 8 };
const CELL_MILIEU = { a: 14, b: 8 };
const PX_PAR_CASE = 100;

/** @param {{a: number, b: number}} cell */
const centre = (cell) => ({
  x: (cell.a + 0.5) * PX_PAR_CASE,
  y: (cell.b + 0.5) * PX_PAR_CASE,
});

const LEVEL = {
  id: 'lvl',
  name: 'Couloir',
  order: 0,
  imageUrl: '',
  videoUrl: null,
  animatedOverlays: [],
  pxPerCell: PX_PAR_CASE,
  widthCells: 30,
  heightCells: 16,
  grid: { type: 'square', offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: true },
  terrainCost: null,
  walls: [],
  portals: [],
  lights: [],
  // Le scénario mesure le trajet dans l'obscurité. En ambiance pleine, le milieu
  // est déjà visible avant tout mouvement et l'assertion n'a plus de sens.
  ambient: { level: 0, baked: false },
};

const TOKEN = {
  id: 'pc-1',
  levelId: 'lvl',
  cell: CELL_DEPART,
  sizeCells: 1,
  kind: 'pc',
  imageUrl: '',
  borderColor: '#00ff00',
  label: 'Hero',
  hidden: false,
  visionBright: 1,
  visionDim: 2,
  emitsLight: null,
  speedCells: 60,
  playerMovable: true,
  locked: false,
  elevation: 0,
  markers: [],
};

const SNAPSHOT = {
  campaign: {
    schemaVersion: 2,
    campaignId: 'c1',
    name: 'Trajet',
    levels: [LEVEL],
    links: [],
    tokens: [TOKEN],
    templates: [],
    settings: {},
  },
  activeLevelId: 'lvl',
  selectedTokenId: null,
  activeHandout: null,
};

/**
 * Installe, dans la page joueurs, une sonde qui lit le masque exploré **tel que reçu**.
 *
 * On mesure le masque publié, pas les pixels rendus : le voile, la grille et le
 * placeholder de fond se superposent à l'écran, et une mesure de couleur dirait autant
 * du décor que du fog. Le module importé est la même instance que celle de
 * `app/player.js` — même URL, même singleton de store.
 *
 * @param {import('@playwright/test').Page} page
 */
async function installerSonde(page) {
  await page.addScriptTag({
    type: 'module',
    content: `
      import * as store from './js/state/store.js';
      import { decodeFogPng } from './js/vision/fog.js';

      window.__sondeFog = {
        pngRecu: () => store.getSessionFog('lvl'),
        // Alpha du masque exploré au centre d'une case : 0 = jamais exploré.
        alphaCase: async (a, b) => {
          const png = store.getSessionFog('lvl');
          if (!png) return null;
          const canvas = await decodeFogPng(png, ${LEVEL.widthCells}, ${LEVEL.heightCells});
          const ctx = canvas.getContext('2d');
          return ctx.getImageData(a * 8 + 4, b * 8 + 4, 1, 1).data[3];
        },
      };
    `,
  });
  await page.waitForFunction(() => Boolean(/** @type {any} */ (window).__sondeFog));
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {{a: number, b: number}} cell
 * @returns {Promise<number|null>}
 */
const alphaCase = (page, cell) =>
  page.evaluate(
    ([a, b]) => /** @type {any} */ (window).__sondeFog.alphaCase(a, b),
    [cell.a, cell.b]
  );

/**
 * Monte une session MJ + joueurs sur un identifiant propre.
 * @param {import('@playwright/test').Browser} browser
 * @param {string} sessionId
 */
async function monterSession(browser, sessionId) {
  const context = await browser.newContext();
  /** @type {string[]} */
  const erreurs = [];

  const gm = await context.newPage();
  gm.on('pageerror', (err) => erreurs.push(`mj: ${err.message}`));
  await installBrowserTransport(gm, sessionId, SNAPSHOT);
  await gm.goto('/gm.html');
  await waitForApp(gm);

  const player = await context.newPage();
  player.on('pageerror', (err) => erreurs.push(`joueur: ${err.message}`));
  await installBrowserTransport(player, sessionId, SNAPSHOT);
  await player.goto('/player.html');
  await waitForApp(player);
  await installerSonde(player);

  // On attend la première publication : sans elle, un « pas encore exploré » ne
  // prouverait rien, il dirait seulement que rien n'est encore arrivé.
  await expect.poll(() => alphaCase(player, CELL_DEPART), { timeout: 8000 }).toBeGreaterThan(0);
  await waitForPlayerVision(player);

  return { context, gm, player, erreurs };
}

test('Un déplacement joueur révèle tout le trajet, y compris son milieu', async ({ browser }) => {
  const { context, player, erreurs } = await monterSession(browser, 'fog-trajet-joueur');

  expect(await alphaCase(player, CELL_MILIEU)).toBe(0);

  // Le joueur sélectionne son pion, puis tape la case d'arrivée : un vrai geste.
  const deplacement = await player.evaluate(
    async ([depart, arrivee]) => {
      const store = await import('../js/state/store.js');
      const input = /** @type {any} */ (window).__RPG_APP__.pointerInput;
      input.emit({ type: 'tap', mapPos: depart, screenPos: { x: 0, y: 0 } });
      const selection = store.getState().selectedTokenId;
      input.emit({ type: 'tap', mapPos: arrivee, screenPos: { x: 0, y: 0 } });
      input.emit({ type: 'tap', mapPos: arrivee, screenPos: { x: 0, y: 0 } });
      return { selection, cell: store.getCampaign()?.tokens[0]?.cell };
    },
    [centre(CELL_DEPART), centre(CELL_ARRIVEE)]
  );
  expect(deplacement).toEqual({ selection: TOKEN.id, cell: CELL_ARRIVEE });

  await expect.poll(() => alphaCase(player, CELL_ARRIVEE), { timeout: 8000 }).toBeGreaterThan(0);

  // Le milieu est à douze cases de chaque extrémité, pour une vision de deux : il n'est
  // révélé que si le trajet lui-même l'a été.
  //
  // ⚠ `poll` et non une assertion sèche, et ce n'est pas une précaution de style : les deux
  // cases arrivent dans DEUX publications distinctes, mesuré le 05/08/2026. La vision de la
  // case d'arrivée part dès le commit du déplacement (relevé entre 336 ms et 2,4 s), le
  // trajet marché ne suit qu'à la fin de l'animation — `TOKEN_MOVE_STEP_MS` × 24 pas, soit
  // 3 840 ms (relevé entre 3,3 s et 4,4 s). Le `poll` ci-dessus est donc satisfait par la
  // première, bien avant que la seconde n'existe.
  //
  // Sur une machine au repos les deux publications se coalescent et l'assertion sèche
  // passait ; sous la charge des workers parallèles l'écart de 3,5 s s'ouvre et elle lisait
  // l'état intermédiaire. 2 échecs sur 16 en `--repeat-each=8 --workers=6`. La convergence,
  // elle, n'a jamais manqué : le milieu finit toujours par être révélé, et le masque ne
  // régresse jamais — ce n'était donc pas un défaut de l'application.
  await expect.poll(() => alphaCase(player, CELL_MILIEU), { timeout: 8000 }).toBeGreaterThan(0);

  expect(erreurs).toEqual([]);
  await context.close();
});

test('Un glisser MJ ne révèle que la case d arrivée, pas la ligne parcourue', async ({
  browser,
}) => {
  const { context, gm, player, erreurs } = await monterSession(browser, 'fog-trajet-mj');

  expect(await alphaCase(player, CELL_MILIEU)).toBe(0);

  await gm.evaluate(
    ([arrivee]) => {
      /** @type {any} */ (window).__RPG_APP__.pointerInput.emit({
        type: 'dragToken',
        phase: 'end',
        tokenId: 'pc-1',
        mapPos: arrivee,
        screenPos: { x: 0, y: 0 },
      });
    },
    [centre(CELL_ARRIVEE)]
  );

  await expect.poll(() => alphaCase(player, CELL_ARRIVEE), { timeout: 8000 }).toBeGreaterThan(0);

  // Le MJ a franchi la carte d'un geste ; personne n'a marché ce couloir.
  //
  // ⚠ L'attente n'est pas superflue, elle est ce qui rend l'assertion capable d'échouer.
  // Vérifier une **absence** juste après le `poll` ci-dessus la vérifiait à un instant où
  // aucune publication de trajet n'a encore pu partir — mesuré le 05/08/2026, celle du
  // déplacement joueur n'arrive qu'après `TOKEN_MOVE_STEP_MS` × 24 pas. L'assertion passait
  // donc quoi qu'il arrive, y compris si l'application révélait le couloir à tort : un test
  // qui ne peut pas échouer ne vérifie rien.
  //
  // La fenêtre est dérivée de la constante d'animation, pas choisie : 24 pas × 160 ms, plus
  // une marge. Sonde à l'appui, le couloir reste noir sur 10 s de relevé — l'absence est
  // réelle, elle est désormais aussi prouvée.
  await player.waitForTimeout(24 * 160 + 1200);
  expect(await alphaCase(player, CELL_MILIEU)).toBe(0);

  expect(erreurs).toEqual([]);
  await context.close();
});

// B1 (audit du 22/09/2026) — un pion MJ lâché sur une case OCCUPÉE. `moveTokenToCell` lève
// (C-6) ; l'exception remontait sans garde jusqu'à l'automate de gestes. Attendu : aucune
// erreur de page, aucun déplacement, aucune publication.
test('B1 : un pion MJ lâché sur une case occupée reste en place, sans erreur ni publication', async ({ browser }) => {
  const occupe = structuredClone(SNAPSHOT);
  occupe.campaign.tokens.push({ ...TOKEN, id: 'pc-2', label: 'Voisin', cell: { a: 5, b: 8 } });
  const context = await browser.newContext();
  const gm = await context.newPage();
  /** @type {string[]} */
  const erreurs = [];
  gm.on('pageerror', (err) => erreurs.push(err.message));
  await installBrowserTransport(gm, 'b1-occupe', occupe);
  await gm.goto('/gm.html?session=b1-occupe');
  await waitForApp(gm);

  await gm.evaluate(([arrivee]) => {
    /** @type {any} */ (window).__RPG_APP__.pointerInput.emit({
      type: 'dragToken', phase: 'end', tokenId: 'pc-1', mapPos: arrivee, screenPos: { x: 0, y: 0 },
    });
  }, [centre({ a: 5, b: 8 })]);

  const etat = await gm.evaluate(async () => {
    const store = await import('../js/state/store.js');
    const pion = store.getCampaign()?.tokens.find((t) => t.id === 'pc-1');
    return {
      cell: pion?.cell,
      moves: /** @type {any} */ (window).__RPG_TEST_WIRE__.published.filter((/** @type {any} */ e) => e.type === 'token.move').length,
    };
  });
  expect(erreurs).toEqual([]);
  expect(etat.cell).toEqual(CELL_DEPART);
  expect(etat.moves).toBe(0);
  await context.close();
});

// C1-2 (audit du 21/12/2026) — le trajet marché suit la même règle que la vision courante devant
// des ténèbres (G-7, lot 2). Il balayait avec les seuls murs et versait l'intérieur du nuage dans
// l'exploré.

/**
 * Monte le MJ seul, joue un trajet marché reçu de la table, rend l'alpha de l'exploré du MJ aux
 * cases demandées, une fois `temoin` (case que seul le TRAJET peut révéler) exploré.
 * @param {import('@playwright/test').Browser} browser
 * @param {{ pion: Record<string, any>, zone: Record<string, any>, walls?: any[], path: {a: number, b: number}[],
 *   temoin: {a: number, b: number}, cases: {a: number, b: number}[] }} scenario
 */
async function jouerTrajet(browser, { pion, zone, walls = [], path, temoin, cases }) {
  const sessionId = `trajet-tenebres-${Date.now()}`;
  const snap = structuredClone(SNAPSHOT);
  /** @type {any} */ (snap.campaign.levels[0]).walls = walls;
  Object.assign(snap.campaign.tokens[0], { cell: path[0] }, pion);
  /** @type {any[]} */ (snap.campaign.templates).push({
    id: 'nuage', levelId: 'lvl', shape: 'circle', origin: { x: 0, y: 0 }, radiusCells: 3, directionDeg: 0,
    color: '#000000', visibleToPlayers: true, ...zone,
  });
  const context = await browser.newContext();
  const gm = await context.newPage();
  /** @type {string[]} */
  const erreurs = [];
  gm.on('pageerror', (err) => erreurs.push(err.message));
  await installBrowserTransport(gm, sessionId, snap);
  await gm.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(gm);
  await installerSonde(gm);
  await expect.poll(() => alphaCase(gm, path[0]), { timeout: 8000 }).not.toBeNull();
  expect(await alphaCase(gm, temoin), 'précondition : témoin pas encore exploré').toBe(0);
  await gm.evaluate(
    ({ sessionId, path }) => {
      const canal = new BroadcastChannel(`rpg-test-${sessionId}`);
      canal.postMessage({
        type: 'token.move', by: 'players', at: Date.now(), eventId: crypto.randomUUID(), clientId: 'tablette',
        payload: { tokenId: 'pc-1', from: path[0], to: path[path.length - 1], path, startedAt: Date.now() },
      });
      canal.close();
    },
    { sessionId, path }
  );
  await expect.poll(() => alphaCase(gm, temoin), { timeout: 8000 }).toBeGreaterThan(0);
  const alphas = [];
  for (const c of cases) alphas.push(await alphaCase(gm, c));
  expect(erreurs).toEqual([]);
  await context.close();
  return alphas;
}

/** Cases de la rangée 8, de `de` à `a` compris. @param {number} de @param {number} a */
const rangee8 = (de, a) => Array.from({ length: a - de + 1 }, (_, i) => ({ a: de + i, b: 8 }));

for (const mode of ['total', 'partial']) {
  test(`C1-2 : marcher à côté de ténèbres (${mode}) n’en révèle pas l’intérieur`, async ({ browser }) => {
    // Nuage centré en (14, 3), rayon 3 ; le PJ longe la rangée 8 avec 12 cases de vision propre.
    const [centreNuage] = await jouerTrajet(browser, {
      pion: { visionDim: 12 },
      zone: { origin: centre({ a: 14, b: 3 }), obscures: mode },
      path: rangee8(2, 26),
      temoin: { a: 14, b: 13 },
      cases: [{ a: 14, b: 3 }],
    });
    expect(centreNuage).toBe(0);
  });
}

test('C1-2 : un pion parti de l’intérieur de ténèbres totales n’y révèle pas son trajet', async ({ browser }) => {
  const [dedans] = await jouerTrajet(browser, {
    pion: { visionDim: 2 },
    zone: { origin: centre({ a: 14, b: 8 }), radiusCells: 4, obscures: 'total' },
    path: rangee8(13, 22),
    temoin: { a: 19, b: 8 },
    cases: [{ a: 14, b: 8 }],
  });
  expect(dedans).toBe(0);
});

test('C1-2 : le porteur des ténèbres révèle son trajet, la zone marche avec lui', async ({ browser }) => {
  // (10, 14) ne se voit que depuis (8, 6), à travers la case d'arrivée (10, 10) : le mur la cache à
  // toutes les autres. Laisser la zone à l'arrivée pendant tout le trajet la masquerait à tort.
  const [cible] = await jouerTrajet(browser, {
    pion: { visionDim: 9 },
    zone: { attachedTo: 'pc-1', radiusCells: 2, obscures: 'total' },
    walls: [[{ cellX: 10, cellY: 12 }, { cellX: 14, cellY: 12 }]],
    path: [{ a: 2, b: 2 }, { a: 8, b: 6 }, { a: 9, b: 7 }, { a: 10, b: 8 }, { a: 10, b: 9 }, { a: 10, b: 10 }],
    temoin: { a: 16, b: 3 },
    cases: [{ a: 10, b: 14 }],
  });
  expect(cible).toBeGreaterThan(0);
});


