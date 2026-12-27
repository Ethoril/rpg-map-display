// @ts-check
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { installBrowserTransport, waitForApp, waitForPlayerVision } from './browserTestTransport.mjs';

/**
 * Réveil d'un onglet endormi : quand faut-il resynchroniser, et surtout quand ne le faut-il pas ?
 *
 * Défaut de séance du 16 août 2026 : la tablette s'est désynchronisée après un changement
 * d'onglet sur le poste MJ suivi d'une inactivité. Cause : un onglet masqué cesse d'écrire son
 * curseur de rétention, sort de la barrière au bout de deux minutes, et un autre poste purge
 * alors des événements qu'il n'a jamais lus. `startAfter(curseur)` ne les livrera jamais.
 *
 * ⚠ Le second scénario est le plus important des deux : il interdit le correctif naïf « relire
 * l'instantané à chaque réveil ». L'instantané est réécrit 250 ms après chaque mutation, donc
 * il peut être en retard sur un événement déjà appliqué — le relire sans raison ferait
 * régresser l'état de façon permanente.
 */

const NIVEAU = {
  id: 'lvl',
  name: 'Carte',
  order: 0,
  imageUrl: '',
  videoUrl: null,
  animatedOverlays: [],
  pxPerCell: 100,
  widthCells: 20,
  heightCells: 16,
  grid: { type: 'square', offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: true },
  terrainCost: null,
  walls: [],
  portals: [],
  lights: [],
  ambient: { level: 1, baked: false },
};

/** @param {{a: number, b: number}} cell */
const pion = (cell) => ({
  id: 'pc-1',
  levelId: 'lvl',
  cell,
  sizeCells: 1,
  kind: 'pc',
  imageUrl: '',
  borderColor: '#00ff00',
  label: 'Hero',
  hidden: false,
  visionBright: 20,
  visionDim: 24,
  emitsLight: null,
  speedCells: 30,
  playerMovable: true,
  locked: false,
  elevation: 0,
  markers: [],
});

/** @param {{a: number, b: number}} cell */
const instantane = (cell) => ({
  campaign: {
    schemaVersion: 2,
    campaignId: 'c-reveil',
    name: 'Réveil',
    levels: [NIVEAU],
    links: [],
    tokens: [pion(cell)],
    templates: [],
    settings: {},
  },
  activeLevelId: 'lvl',
  selectedTokenId: null,
  activeHandout: null,
});

const S0 = instantane({ a: 2, b: 2 });
const S1 = instantane({ a: 5, b: 5 });
const S2 = instantane({ a: 8, b: 3 });

/**
 * Case du pion telle que la page la connaît réellement, lue dans le store.
 * @param {import('@playwright/test').Page} page
 */
const caseDuPion = (page) =>
  page.evaluate(async () => {
    const store = await import('../js/state/store.js');
    const token = (store.getCampaign()?.tokens ?? []).find((/** @type {any} */ t) => t.id === 'pc-1');
    return token ? `${token.cell.a},${token.cell.b}` : null;
  });

/**
 * Nombre de resynchros que le transport a réellement subies.
 * @param {import('@playwright/test').Page} page
 */
const resynchros = (page) =>
  page.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.resyncs);

/**
 * Endort puis réveille l'onglet, avec ou sans trou de rétention déclaré par le transport.
 * @param {import('@playwright/test').Page} page
 * @param {boolean} trou
 */
async function endormirPuisReveiller(page, trou) {
  await page.evaluate((gap) => {
    const wire = /** @type {any} */ (window).__RPG_TEST_WIRE__;
    wire.setHidden(true);
    wire.gap = gap;
    wire.setHidden(false);
  }, trou);
}

/**
 * Un tap du joueur, comme un vrai geste de déplacement.
 * @param {import('@playwright/test').Page} page
 * @param {number} x
 * @param {number} y
 */
const tap = (page, x, y) =>
  page.evaluate(
    ([mx, my]) => {
      /** @type {any} */ (window).__RPG_APP__.pointerInput.emit({
        type: 'tap',
        mapPos: { x: mx, y: my },
        screenPos: { x: 0, y: 0 },
      });
    },
    [x, y]
  );

/**
 * Ouvre une page MJ et une page joueurs sur la même session, avec le même instantané.
 * La page MJ est indispensable : c'est elle qui publie la vision réclamée au réveil.
 *
 * @param {import('@playwright/test').Browser} browser
 * @param {string} sessionId
 */
async function ouvrirLaTable(browser, sessionId) {
  const context = await browser.newContext();
  /** @type {string[]} */
  const erreurs = [];

  const gm = await context.newPage();
  gm.on('pageerror', (err) => erreurs.push(`mj: ${err.message}`));
  await installBrowserTransport(gm, sessionId, S0);
  await gm.goto('/gm.html');
  await waitForApp(gm);

  const player = await context.newPage();
  player.on('pageerror', (err) => erreurs.push(`joueur: ${err.message}`));
  await installBrowserTransport(player, sessionId, S0);
  await player.goto('/player.html');
  await waitForApp(player);

  return { context, gm, player, erreurs };
}

test('Bail périmé : la tablette resynchronise et rattrape l’état manqué', async ({ browser }) => {
  const { context, player, erreurs } = await ouvrirLaTable(browser, 'reveil-trou');

  await expect.poll(() => caseDuPion(player), { timeout: 5000 }).toBe('2,2');

  // L'état que la tablette a « manqué » pendant son sommeil : le pion a changé de case.
  await player.evaluate((suivant) => {
    /** @type {any} */ (window).__RPG_TEST_WIRE__.snapshot = suivant;
  }, S1);

  await endormirPuisReveiller(player, true);

  await expect.poll(() => resynchros(player), { timeout: 5000 }).toBe(1);
  await expect.poll(() => caseDuPion(player), { timeout: 5000 }).toBe('5,5');

  // ⛔ Le SECOND réveil est le vrai piège, et aucun test ne l'attrapait. Une version du
  // correctif retirait puis reposait un écouteur `visibilitychange` dans le transport à chaque
  // resynchro : le DOM classe les écouteurs par ordre d'insertion, donc le transport repassait
  // DERRIÈRE celui de l'application, qui interrogeait le trou avant qu'il soit constaté. La
  // resynchro ne fonctionnait qu'une seule fois par chargement de page — et la tablette restait
  // désynchronisée exactement comme le 16 août 2026.
  await player.evaluate((suivant) => {
    /** @type {any} */ (window).__RPG_TEST_WIRE__.snapshot = suivant;
  }, S2);

  await endormirPuisReveiller(player, true);

  await expect.poll(() => resynchros(player), { timeout: 5000 }).toBe(2);
  await expect.poll(() => caseDuPion(player), { timeout: 5000 }).toBe('8,3');

  expect(erreurs).toEqual([]);
  await context.close();
});

test('Bail valide : aucune resynchro, et aucune régression de l’état', async ({ browser }) => {
  const { context, player, erreurs } = await ouvrirLaTable(browser, 'reveil-sans-trou');

  await expect.poll(() => caseDuPion(player), { timeout: 5000 }).toBe('2,2');

  // Le store avance par un vrai geste, l'instantané reste celui du démarrage : il est donc
  // périmé, exactement comme l'instantané réel écrit 250 ms après la mutation.
  await waitForPlayerVision(player);
  await tap(player, 250, 250);
  await tap(player, 650, 250);
  // Le second tap prépare désormais le déplacement ; retaper le même endpoint le valide.
  await tap(player, 650, 250);
  await expect.poll(() => caseDuPion(player), { timeout: 5000 }).toBe('6,2');

  await endormirPuisReveiller(player, false);

  // Laisser au réveil le temps de faire le mal qu'il pourrait faire.
  await player.waitForTimeout(1000);
  expect(await caseDuPion(player)).toBe('6,2');
  expect(await resynchros(player)).toBe(0);

  expect(erreurs).toEqual([]);
  await context.close();
});

// A3 (audit du 22/09/2026) — la resynchro du réveil relisait l'instantané SANS l'étage mémorisé
// par la table : la tablette rebasculait sur l'étage que le MJ regardait, et mémorisait ce
// nouvel étage pour le prochain F5. Le démarrage, lui, le passait déjà.
test('Bail périmé : la resynchro garde l’étage choisi par la table, pas celui du MJ', async ({ browser }) => {
  const deuxEtages = structuredClone(S0);
  deuxEtages.campaign.levels.push({ ...NIVEAU, id: 'lvl2', name: 'Cave', order: 1 });
  const context = await browser.newContext();
  const player = await context.newPage();
  await installBrowserTransport(player, 'reveil-etage', deuxEtages);
  await player.goto('/player.html');
  await waitForApp(player);

  const etageActif = () =>
    player.evaluate(async () => (await import('../js/state/store.js')).getState().activeLevelId);
  await expect.poll(etageActif, { timeout: 5000 }).toBe('lvl');

  await player.evaluate(async () => (await import('../js/state/store.js')).selectLevel('lvl2'));
  await expect.poll(etageActif, { timeout: 5000 }).toBe('lvl2');

  // L'instantané porte l'étage du MJ, `lvl`, comme le vrai document.
  await player.evaluate((suivant) => {
    /** @type {any} */ (window).__RPG_TEST_WIRE__.snapshot = suivant;
  }, deuxEtages);
  await endormirPuisReveiller(player, true);

  await expect.poll(() => resynchros(player), { timeout: 5000 }).toBe(1);
  await player.waitForTimeout(300);
  expect(await etageActif()).toBe('lvl2');
  await context.close();
});

// A5 (audit du 22/09/2026) — la tablette réécrit l'instantané avec SON étage. Au F5 comme au
// réveil, le MJ le reprenait et se retrouvait sur l'étage choisi par la table.
test('MJ : au F5 comme au réveil, il garde SON étage, pas celui écrit par la tablette', async ({ browser }) => {
  const deuxEtages = structuredClone(S0);
  deuxEtages.campaign.levels.push({ ...NIVEAU, id: 'lvl2', name: 'Cave', order: 1 });
  deuxEtages.activeLevelId = 'lvl'; // l'étage de la TABLE, tel que le document le porte
  const context = await browser.newContext();
  const gm = await context.newPage();
  await gm.addInitScript(() => localStorage.setItem('rpg_gm_level_etage-mj', 'lvl2'));
  await installBrowserTransport(gm, 'etage-mj', deuxEtages);
  await gm.goto('/gm.html?session=etage-mj');
  await waitForApp(gm);

  const etageActif = () =>
    gm.evaluate(async () => (await import('../js/state/store.js')).getState().activeLevelId);
  await expect.poll(etageActif, { timeout: 5000 }).toBe('lvl2');

  await gm.evaluate((suivant) => {
    /** @type {any} */ (window).__RPG_TEST_WIRE__.snapshot = suivant;
  }, deuxEtages);
  await endormirPuisReveiller(gm, true);
  await expect.poll(() => resynchros(gm), { timeout: 5000 }).toBe(1);
  await gm.waitForTimeout(300);
  expect(await etageActif()).toBe('lvl2');
  await context.close();
});

// B10 (audit du 22/09/2026) — tout `resize` de la vue joueurs recadrait la caméra sur la carte
// entière, y compris le passage en plein écran au premier geste : le zoom réglé par la table
// était perdu. Il ne l'est plus dès que la table a touché sa caméra.
test('B10 : un redimensionnement garde la caméra que la table a réglée', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1000, height: 700 } });
  const player = await context.newPage();
  await installBrowserTransport(player, 'b10-camera', S0);
  await player.goto('/player.html?session=b10-camera');
  await waitForApp(player);

  const camera = () =>
    player.evaluate(() => {
      const c = /** @type {any} */ (window).__RPG_APP__.camera;
      return { x: c.x, y: c.y, zoom: c.zoom };
    });
  await player.evaluate(() => {
    const input = /** @type {any} */ (window).__RPG_APP__.pointerInput;
    input.emit({ type: 'pinchZoom', scaleFactor: 2, center: { screenX: 500, screenY: 350 } });
    input.emit({ type: 'panBy', deltaX: 40, deltaY: 0 });
  });
  const reglee = await camera();

  await player.setViewportSize({ width: 1200, height: 800 });
  await player.waitForTimeout(300);
  const apres = await camera();
  expect(apres.zoom).toBeCloseTo(reglee.zoom, 6);
  expect(apres.x).toBeCloseTo(reglee.x, 6);
  await context.close();
});

// D-6 (tranché le 23/09/2026) — plus aucun suivi de caméra : chaque écran cadre seul. Le MJ ne
// publie plus son cadrage, et une tablette ignore un `view.change` reçu, même ouverte avec
// l'ancien `?camera=follow`.
test('D-6 : le cadrage ne voyage plus, dans aucun sens', async ({ browser }) => {
  const context = await browser.newContext();
  const gm = await context.newPage();
  await installBrowserTransport(gm, 'd6-cadrage', S0);
  await gm.goto('/gm.html?session=d6-cadrage');
  await waitForApp(gm);
  const publies = await gm.evaluate(async () => {
    const app = /** @type {any} */ (window).__RPG_APP__;
    for (let i = 0; i < 10; i++) app.pointerInput.emit({ type: 'panBy', deltaX: 5, deltaY: 0 });
    app.pointerInput.emit({ type: 'pinchZoom', scaleFactor: 1.5, center: { screenX: 100, screenY: 100 } });
    await new Promise((ok) => setTimeout(ok, 300));
    return /** @type {any} */ (window).__RPG_TEST_WIRE__.published.filter((/** @type {any} */ e) => e.type === 'view.change').length;
  });
  expect(publies, 'le MJ ne publie plus son cadrage').toBe(0);

  const player = await context.newPage();
  await installBrowserTransport(player, 'd6-cadrage', S0);
  await player.goto('/player.html?session=d6-cadrage&camera=follow');
  await waitForApp(player);
  const avant = await player.evaluate(() => /** @type {any} */ (window).__RPG_APP__.camera.zoom);
  // Un ancien client MJ publierait encore ceci : on le publie à la main, par le vrai canal.
  await gm.evaluate(() =>
    /** @type {any} */ (window).__RPG_APP__.transport.publish({
      type: 'view.change', payload: { camera: { x: 1, y: 1, zoom: 7 } }, at: Date.now(), by: 'gm',
    })
  );
  await expect.poll(() => player.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.received.some((/** @type {any} */ e) => e.type === 'view.change'))).toBe(true);
  await player.waitForTimeout(200);
  expect(await player.evaluate(() => /** @type {any} */ (window).__RPG_APP__.camera.zoom)).toBe(avant);
  await context.close();
});

// D-5 (tranché le 23/09/2026) — la tablette n'écrit l'instantané que si aucun MJ n'est présent.
// Avant, elle le réécrivait à chaque mutation locale, et une tablette réveillée pouvait écraser
// l'état du MJ avec des données périmées.
test('D-5 : la tablette n’écrit l’instantané que si aucun MJ n’est présent', async ({ browser }) => {
  const context = await browser.newContext();
  const player = await context.newPage();
  await installBrowserTransport(player, 'd5-ecriture', S0);
  await player.goto('/player.html?session=d5-ecriture');
  await waitForApp(player);

  const ecrituresApres = (/** @type {boolean} */ mjPresent) =>
    player.evaluate(async (present) => {
      const [store, presence] = await Promise.all([import('../js/state/store.js'), import('../js/state/presence.js')]);
      const w = /** @type {any} */ (window);
      w.__ecritures = 0;
      w.__RPG_APP__.transport.saveSnapshot = async () => { w.__ecritures++; };
      presence.clearPresence();
      if (present) presence.updatePresence('mj-1', { role: 'gm', at: Date.now(), build: 1, label: 'x' });
      // Une vraie mutation de campagne, comme un déplacement joué à la table.
      store.moveTokenToCell('pc-1', { a: 3, b: 3 }, { from: { a: 2, b: 2 }, to: { a: 3, b: 3 }, path: [], startedAt: Date.now() });
      await new Promise((ok) => setTimeout(ok, 500));
      return w.__ecritures;
    }, mjPresent);

  expect(await ecrituresApres(true), 'un MJ présent persiste seul').toBe(0);
  expect(await ecrituresApres(false), 'sans MJ, la table persiste').toBe(1);
  await context.close();
});


// C5 (audit du 22/09/2026) — une resynchro qui échouait laissait la tablette sans écoute, et rien
// ne réessayait avant le prochain `visibilitychange`. Or une tablette castée ne se masque jamais.
test('C5 : une reprise échouée est réessayée seule, et la tablette rattrape l’état', async ({ browser }) => {
  const { context, player } = await ouvrirLaTable(browser, 'reveil-echec');
  await expect.poll(() => caseDuPion(player), { timeout: 5000 }).toBe('2,2');

  await player.evaluate((suivant) => {
    const wire = /** @type {any} */ (window).__RPG_TEST_WIRE__;
    wire.snapshot = suivant;
    wire.resyncFailures = 1;
  }, S1);
  await endormirPuisReveiller(player, true);

  // Premier essai : échec. Le second part seul, sans nouveau réveil.
  await expect.poll(() => resynchros(player), { timeout: 8000 }).toBe(2);
  await expect.poll(() => caseDuPion(player), { timeout: 5000 }).toBe('5,5');
  await context.close();
});

test('C5 (MJ) : une reprise échouée est réessayée seule', async ({ browser }) => {
  const context = await browser.newContext();
  const gm = await context.newPage();
  await installBrowserTransport(gm, 'reveil-echec-mj', S0);
  await gm.goto('/gm.html?session=reveil-echec-mj');
  await waitForApp(gm);
  await gm.evaluate((suivant) => {
    const wire = /** @type {any} */ (window).__RPG_TEST_WIRE__;
    wire.snapshot = suivant;
    wire.resyncFailures = 1;
  }, S1);
  await endormirPuisReveiller(gm, true);
  await expect.poll(() => resynchros(gm), { timeout: 8000 }).toBe(2);
  await expect.poll(() => caseDuPion(gm), { timeout: 5000 }).toBe('5,5');
  await context.close();
});

// C4 (audit du 22/09/2026 ; D-10) — démarrage hors ligne. La connexion ne rendait jamais la main :
// page figée, plateau vide. Passé l'échéance, la partie de ce poste s'affiche avec un bandeau
// « hors ligne » ; quand le réseau revient, la page redémarre en ligne. Le MJ qui a modifié la
// partie hors ligne POUSSE son état ; sinon, il relit l'état partagé.
for (const modifie of [true, false]) {
  test(`C4 : démarrage hors ligne, puis retour du réseau — MJ ${modifie ? 'qui a modifié la partie' : 'qui n’a rien touché'}`, async ({ browser }) => {
    const sessionId = `c4-${modifie ? 'pousse' : 'relit'}`;
    const context = await browser.newContext();
    const gm = await context.newPage();
    await gm.addInitScript(([sid, local]) => {
      if (sessionStorage.getItem('test_c4_init')) return;
      sessionStorage.setItem('test_c4_init', '1');
      sessionStorage.setItem('test_connexion_bloquee', '1');
      localStorage.setItem(`rpg_campaign_${sid}`, JSON.stringify(local));
    }, /** @type {const} */ ([sessionId, S0.campaign]));
    // L'état partagé diffère de la copie locale : c'est ce qui rend le choix observable.
    await installBrowserTransport(gm, sessionId, S1);
    await gm.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(gm);

    await expect(gm.locator('#network-status-gm')).toContainText('Hors ligne');
    expect(await caseDuPion(gm), 'la partie de ce poste s’affiche').toBe('2,2');

    if (modifie) {
      await gm.evaluate(async () => {
        const store = await import('../js/state/store.js');
        store.moveTokenToCell('pc-1', { a: 7, b: 7 });
      });
    }

    const rechargement = gm.waitForEvent('load');
    await gm.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.debloquer());
    await rechargement;
    await waitForApp(gm);

    await expect(gm.locator('#network-status-gm')).not.toContainText('Hors ligne');
    if (modifie) {
      await expect.poll(() => caseDuPion(gm), { timeout: 5000 }).toBe('7,7');
      const scene = await gm.evaluate(() =>
        /** @type {any} */ (window).__RPG_TEST_WIRE__.published.find((/** @type {any} */ e) => e.type === 'scene.load')
      );
      expect(scene?.payload?.campaign?.tokens?.[0]?.cell, 'l’état local est publié à la table').toEqual({ a: 7, b: 7 });
    } else {
      await expect.poll(() => caseDuPion(gm), { timeout: 5000 }).toBe('5,5');
    }
    await context.close();
  });
}

test('C4 (tablette) : démarrage hors ligne, puis retour du réseau — la table relit l’état partagé', async ({ browser }) => {
  const sessionId = 'c4-tablette';
  const context = await browser.newContext();
  const player = await context.newPage();
  await player.addInitScript(([sid, local]) => {
    if (sessionStorage.getItem('test_c4_init')) return;
    sessionStorage.setItem('test_c4_init', '1');
    sessionStorage.setItem('test_connexion_bloquee', '1');
    localStorage.setItem(`rpg_campaign_${sid}`, JSON.stringify(local));
  }, /** @type {const} */ ([sessionId, S0.campaign]));
  await installBrowserTransport(player, sessionId, S1);
  await player.goto(`/player.html?session=${sessionId}`);
  await waitForApp(player);

  await expect(player.locator('#network-status-players')).toContainText('Hors ligne');
  expect(await caseDuPion(player)).toBe('2,2');

  const rechargement = player.waitForEvent('load');
  await player.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.debloquer());
  await rechargement;
  await waitForApp(player);
  await expect.poll(() => caseDuPion(player), { timeout: 5000 }).toBe('5,5');
  await context.close();
});

// ── Audit du 08/11/2026 : A4 et A8 ────────────────────────────────────────────────────────────

// A4 — la tablette se tait en présence du MJ (D-5) ; le MJ appliquait son coup sans l'écrire.
test('A4 : en présence du MJ, c’est lui qui écrit le coup joué à la table', async ({ browser }) => {
  const { context, gm, player, erreurs } = await ouvrirLaTable(browser, 'a4-ecriture');
  const gmId = await gm.evaluate(() => /** @type {any} */ (window).__RPG_APP__.transport.getClientId());
  await player.evaluate(async (id) => {
    const presence = await import('../js/state/presence.js');
    presence.updatePresence(id, { role: 'gm', at: Date.now(), build: 1, label: 'MJ' });
  }, gmId);
  await gm.waitForTimeout(500);
  for (const page of [gm, player]) {
    await page.evaluate(() => { /** @type {any} */ (window).__RPG_TEST_WIRE__.savedSnapshot = null; });
  }
  // Préparer puis valider, comme au doigt.
  await waitForPlayerVision(player);
  await tap(player, 250, 250);
  await tap(player, 350, 250);
  await tap(player, 350, 250);
  await expect.poll(() => caseDuPion(gm), { timeout: 5000 }).toBe('3,2');
  await gm.waitForTimeout(600);
  const ecritTablette = await player.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.savedSnapshot);
  expect(ecritTablette, 'D-5 : la tablette se tait').toBeNull();
  const ecritMj = await gm.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.savedSnapshot);
  expect(ecritMj && JSON.parse(ecritMj).campaign.tokens[0].cell, 'le MJ écrit le coup reçu').toEqual({ a: 3, b: 2 });
  expect(erreurs).toEqual([]);
  await context.close();
});

// A8 — une reprise qui rend la main APRÈS un coup joué pendant son attente ne doit pas le défaire.
for (const role of /** @type {const} */ (['gm', 'player'])) {
  test(`A8 (${role === 'gm' ? 'MJ' : 'tablette'}) : une reprise tardive ne défait pas le coup joué pendant son attente`, async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await installBrowserTransport(page, `a8-${role}`, S0);
    await page.goto(`/${role === 'gm' ? 'gm' : 'player'}.html?session=a8-${role}`);
    await waitForApp(page);
    // La relecture est retenue sur le réseau ; l'instantané qu'elle rendra est l'ancien (2,2).
    await page.evaluate(() => {
      const w = /** @type {any} */ (window);
      const resyncOrigine = w.__RPG_APP__.transport.resync.bind(w.__RPG_APP__.transport);
      w.__RPG_APP__.transport.resync = async () => {
        await new Promise((ok) => { w.__relacherReprise = ok; });
        return resyncOrigine();
      };
    });
    await endormirPuisReveiller(page, true);
    await expect.poll(() => page.evaluate(() => typeof /** @type {any} */ (window).__relacherReprise)).toBe('function');
    await page.evaluate(async () => {
      const store = await import('../js/state/store.js');
      store.moveTokenToCell('pc-1', { a: 3, b: 2 });
    });
    await page.evaluate(() => /** @type {any} */ (window).__relacherReprise());
    await page.waitForTimeout(400);
    expect(await caseDuPion(page), 'le coup joué pendant l’attente reste').toBe('3,2');
    await context.close();
  });
}

// A8, suite côté tablette : l'instantané écarté n'est pas abandonné, il est relu seul ensuite.
test('A8 (tablette) : la relecture écartée est retentée seule et rattrape l’état', async ({ browser }) => {
  const context = await browser.newContext();
  const player = await context.newPage();
  await installBrowserTransport(player, 'a8-relecture', S0);
  await player.goto('/player.html?session=a8-relecture');
  await waitForApp(player);
  await player.evaluate(() => {
    const w = /** @type {any} */ (window);
    let premiere = true;
    const resyncOrigine = w.__RPG_APP__.transport.resync.bind(w.__RPG_APP__.transport);
    w.__RPG_APP__.transport.resync = async () => {
      if (premiere) {
        premiere = false;
        await new Promise((ok) => { w.__relacherReprise = ok; });
      }
      return resyncOrigine();
    };
  });
  await endormirPuisReveiller(player, true);
  await expect.poll(() => player.evaluate(() => typeof /** @type {any} */ (window).__relacherReprise)).toBe('function');
  await player.evaluate(async (suivant) => {
    const store = await import('../js/state/store.js');
    store.moveTokenToCell('pc-1', { a: 3, b: 2 });
    const wire = /** @type {any} */ (window).__RPG_TEST_WIRE__;
    // Entre-temps, le MJ a écrit un état plus récent, et le trou de rétention est refermé.
    wire.snapshot = suivant;
    wire.gap = false;
  }, S2);
  await player.evaluate(() => /** @type {any} */ (window).__relacherReprise());
  await expect.poll(() => caseDuPion(player), { timeout: 8000 }).toBe('8,3');
  await context.close();
});

// ── Recette du 25/12/2026 : A10, A11, B1 ──────────────────────────────────────────────────────
//
// Des pions posés hors ligne restaient absents chez les joueurs après la reconnexion. La consigne
// « pousser mon état » n'était écrite qu'au rechargement automatique : quitter la page (lien
// « Attributions », F5) ou redémarrer une seconde fois hors ligne la perdait.

/** Contexte à une page MJ, copie locale S0, démarrage hors ligne ; `partage` = état du serveur. */
async function ouvrirMjHorsLigne(/** @type {import('@playwright/test').Browser} */ browser, /** @type {string} */ sessionId, /** @type {any} */ partage) {
  const context = await browser.newContext();
  const gm = await context.newPage();
  await gm.addInitScript(([sid, local]) => {
    if (sessionStorage.getItem('test_c4_init')) return;
    sessionStorage.setItem('test_c4_init', '1');
    sessionStorage.setItem('test_connexion_bloquee', '1');
    localStorage.setItem(`rpg_campaign_${sid}`, JSON.stringify(local));
  }, /** @type {const} */ ([sessionId, S0.campaign]));
  await installBrowserTransport(gm, sessionId, partage);
  await gm.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(gm);
  await expect(gm.locator('#network-status-gm')).toContainText('Hors ligne');
  return { context, gm };
}

const deplacer = (/** @type {import('@playwright/test').Page} */ page, /** @type {{a: number, b: number}} */ cell) =>
  page.evaluate(async (c) => { (await import('../js/state/store.js')).moveTokenToCell('pc-1', c); }, cell);

const scenePubliee = (/** @type {import('@playwright/test').Page} */ page) => page.evaluate(() =>
  /** @type {any} */ (window).__RPG_TEST_WIRE__.published
    .find((/** @type {any} */ e) => e.type === 'scene.load')?.payload.campaign.tokens[0]?.cell ?? null);

const caseSauvee = (/** @type {import('@playwright/test').Page} */ page) => page.evaluate(() => {
  const brut = /** @type {any} */ (window).__RPG_TEST_WIRE__.savedSnapshot;
  return brut ? JSON.parse(brut).campaign.tokens[0]?.cell ?? null : null;
});

test('Recette A10 : quitter la table hors ligne puis y revenir en ligne partage ce que le MJ a joué', async ({ browser }) => {
  const sessionId = 'recette-attributions';
  const { context, gm } = await ouvrirMjHorsLigne(browser, sessionId, S1);
  await deplacer(gm, { a: 7, b: 7 });
  await gm.goto('/attributions.html');
  await gm.evaluate(() => sessionStorage.removeItem('test_connexion_bloquee'));
  await gm.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(gm);
  expect(await caseDuPion(gm), 'le coup du MJ n’est pas défait').toBe('7,7');
  expect(await scenePubliee(gm), 'la table reçoit l’état du MJ').toEqual({ a: 7, b: 7 });
  await expect.poll(() => caseSauvee(gm), { timeout: 5000 }).toEqual({ a: 7, b: 7 });

  // Une fois partagé, c'est fini : le F5 suivant relit l'état commun, comme d'habitude.
  await gm.reload();
  await waitForApp(gm);
  expect(await caseDuPion(gm)).toBe('5,5');
  expect(await scenePubliee(gm)).toBeNull();
  await context.close();
});

test('Recette A10 : un second démarrage hors ligne n’oublie pas ce que le MJ a joué au premier', async ({ browser }) => {
  const sessionId = 'recette-second-demarrage';
  const { context, gm } = await ouvrirMjHorsLigne(browser, sessionId, S1);
  await deplacer(gm, { a: 7, b: 7 });
  await gm.reload();
  await waitForApp(gm);
  await expect(gm.locator('#network-status-gm')).toContainText('Hors ligne');
  const rechargement = gm.waitForEvent('load');
  await gm.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.debloquer());
  await rechargement;
  await waitForApp(gm);
  expect(await caseDuPion(gm)).toBe('7,7');
  expect(await scenePubliee(gm)).toEqual({ a: 7, b: 7 });
  await context.close();
});

test('Recette A10 : une coupure en cours de partie, puis la page quittée, ne perd rien', async ({ browser }) => {
  const sessionId = 'recette-coupure';
  const context = await browser.newContext();
  const gm = await context.newPage();
  await installBrowserTransport(gm, sessionId, S0);
  await gm.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(gm);
  await gm.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.setConnected(false));
  await deplacer(gm, { a: 7, b: 7 });
  await gm.waitForTimeout(600); // la sauvegarde partie pendant la coupure ne vaut pas partage
  await gm.goto('/attributions.html');
  await gm.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(gm);
  expect(await caseDuPion(gm)).toBe('7,7');
  expect(await scenePubliee(gm)).toEqual({ a: 7, b: 7 });
  await context.close();
});

test('Recette A10 : la coupure finie sans quitter la page, l’état est sauvé et le F5 relit l’état commun', async ({ browser }) => {
  const sessionId = 'recette-coupure-finie';
  const context = await browser.newContext();
  const gm = await context.newPage();
  await installBrowserTransport(gm, sessionId, S0);
  await gm.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(gm);
  await gm.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.setConnected(false));
  await deplacer(gm, { a: 7, b: 7 });
  await gm.waitForTimeout(600);
  await gm.evaluate(() => {
    const wire = /** @type {any} */ (window).__RPG_TEST_WIRE__;
    wire.savedSnapshot = null;
    wire.setConnected(true);
  });
  await expect.poll(() => caseSauvee(gm), { timeout: 5000 }).toEqual({ a: 7, b: 7 });
  await gm.waitForTimeout(100);
  await gm.reload();
  await waitForApp(gm);
  expect(await scenePubliee(gm), 'plus rien à pousser').toBeNull();
  await context.close();
});

// Le cas exact de la recette : session neuve, donc AUCUN état partagé. Le transport rend alors la
// copie locale, et le MJ se croyait en ligne avec des pions que personne d'autre n'avait.
test('Recette A11 : session encore vide sur le serveur, la partie locale du MJ arrive chez les joueurs', async ({ browser }) => {
  const sessionId = 'recette-session-vide';
  const contexteJoueurs = await browser.newContext();
  const contexteMj = contexteJoueurs; // même canal de test entre les deux pages
  const player = await contexteJoueurs.newPage();
  const sansPion = structuredClone(S0);
  sansPion.campaign.tokens = [];
  await installBrowserTransport(player, sessionId, sansPion);
  await player.goto(`/player.html?session=${sessionId}`);
  await waitForApp(player);
  const gm = await contexteMj.newPage();
  await installBrowserTransport(gm, sessionId, { ...S1, etatPartageAbsent: true });
  await gm.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(gm);
  await expect.poll(() => caseDuPion(player), { timeout: 5000 }).toBe('5,5');
  await expect.poll(() => caseSauvee(gm), { timeout: 5000 }).toEqual({ a: 5, b: 5 });
  await contexteJoueurs.close();
});

// A6 : une connexion régulièrement plus lente que l'échéance rechargeait la page sans fin.
for (const vue of /** @type {const} */ (['gm', 'player'])) {
  test(`Recette A6 (${vue}) : une connexion lente aboutit au lieu de recharger la page en boucle`, async ({ browser }) => {
    const sessionId = `recette-lente-${vue}`;
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.addInitScript(() => {
      sessionStorage.setItem('test_connexion_lente_ms', '500');
      sessionStorage.setItem('test_chargements', String(Number(sessionStorage.getItem('test_chargements') ?? 0) + 1));
    });
    await installBrowserTransport(page, sessionId, S1);
    await page.goto(`/${vue}.html?session=${sessionId}`);
    // Le bandeau « hors ligne » ne dure que 200 ms ici : on compte les chargements au lieu de le
    // guetter. Un sondage qui tombe pendant le rechargement perd son contexte : « pas encore ».
    const chargements = () => page.evaluate(() => /** @type {any} */ (window).__RPG_APP__?.transport
      ? Number(sessionStorage.getItem('test_chargements')) : null).catch(() => null);
    await expect.poll(chargements, { timeout: 8000, message: 'la page finit en ligne, après un seul rechargement' }).toBe(2);
    await expect(page.locator(`#network-status-${vue === 'gm' ? 'gm' : 'players'}`)).toHaveAttribute('data-status', 'connected');
    await context.close();
  });
}

// A6 : tant que Google attend une connexion, ce n'est pas le réseau qui manque.
test('Recette A6 : l’échéance passée pendant l’attente de Google ne se dit pas « hors ligne »', async ({ page }) => {
  await page.goto('/attributions.html');
  const textes = await page.evaluate(async () => {
    const { createNetworkStatus } = await import('../js/app/session.js');
    const statut = createNetworkStatus('gm', 'x');
    statut.update('auth');
    statut.update('offline');
    const attente = statut.element.textContent;
    statut.update('connecting');
    statut.update('offline');
    return [attente, statut.element.textContent];
  });
  expect(textes[0]).toContain('Connexion Google requise');
  expect(textes[1]).toContain('Hors ligne');
});

// Avis n° 2 de la recette du 25/12 : le bouton passait inaperçu, puis disparaissait quand le panneau se construisait.
test('Vue MJ : « Se connecter avec Google » est au milieu de la carte et y reste après l’échéance', async ({ page }) => {
  test.setTimeout(45_000);
  await page.addInitScript(() => { /** @type {any} */ (window).RPG_FIREBASE_CONFIG = { apiKey: 'x', authDomain: 'x', projectId: 'x', databaseURL: 'https://x.test', appId: 'x' }; });
  await page.route('**/js/transport/FirebaseTransport.js*', (route) => route.fulfill({ contentType: 'text/javascript', body: `
    export class FirebaseTransport {
      onError() {}
      async currentUser() { return null; }
      signInWithGoogle() { window.__connexionDemandee = true; return new Promise(() => {}); }
    }` }));
  await page.goto('/gm.html?session=recette-google');
  const bouton = page.getByRole('button', { name: 'Se connecter avec Google' });
  await expect(bouton).toBeVisible();
  // Le panneau du MJ n'apparaît qu'une fois l'échéance de connexion passée.
  await expect(page.locator('.gm-panel-attributions')).toBeAttached({ timeout: 20_000 });
  await expect(bouton).toBeVisible();
  const [carte, place] = await Promise.all([page.locator('#canvas-container').boundingBox(), bouton.boundingBox()]);
  if (!carte || !place) throw new Error('carte ou bouton absent');
  expect(Math.abs(place.x + place.width / 2 - (carte.x + carte.width / 2))).toBeLessThan(4);
  expect(Math.abs(place.y + place.height / 2 - (carte.y + carte.height / 2))).toBeLessThan(carte.height / 6);
  await bouton.click();
  expect(await page.evaluate(() => /** @type {any} */ (window).__connexionDemandee)).toBe(true);
});

// Recette du 27/12/2026, partie E : connexion Google après l'échéance, page jamais rechargée. Le badge disait
// « Firebase connecté » alors que rien ne partait. Une réponse 204 laisse la page en place, comme un rechargement refusé.
for (const vue of /** @type {const} */ (['gm', 'player'])) {
  test(`Recette E6 : ${vue}, connexion tardive sans rechargement — le badge ne se dit pas connecté`, async ({ page }) => {
    await page.addInitScript(() => {
      const w = /** @type {any} */ (window);
      w.__RPG_APP_OPTIONS__ = { sessionId: 'recette-tardive', connexionDelaiMs: 300, firebaseConfig: { apiKey: 'x', authDomain: 'x', projectId: 'x', databaseURL: 'https://x.test', appId: 'x' } };
    });
    await page.route('**/js/transport/FirebaseTransport.js*', (route) => route.fulfill({ contentType: 'text/javascript', body: `
      export class FirebaseTransport {
        onError() {}
        async currentUser() { return null; }
        async signInWithGoogle() { return {}; }
        async connect() {}
      }` }));
    let documents = 0;
    await page.route(`**/${vue}.html*`, (route) => (documents++ === 0 ? route.continue() : route.fulfill({ status: 204 })));
    await page.goto(`/${vue}.html?session=recette-tardive`);
    await page.waitForFunction(() => Boolean(/** @type {any} */ (window).__RPG_APP__));
    await page.getByRole('button', { name: 'Se connecter avec Google' }).click();
    await expect.poll(() => documents, { message: 'le rechargement est bien demandé' }).toBe(2);
    const badge = page.locator(`#network-status-${vue === 'gm' ? 'gm' : 'players'}`);
    await expect(badge).toBeVisible();
    await expect(badge).toContainText('rien n’est partagé');
    await expect(badge).toContainText('rechargez la page');
  });
}

test('Recette A10 : le lien « Attributions » ne fait pas quitter la table', async ({ browser }) => {
  const context = await browser.newContext();
  const gm = await context.newPage();
  await installBrowserTransport(gm, 'recette-lien', S0);
  await gm.goto('/gm.html?session=recette-lien');
  await waitForApp(gm);
  const nouvelOnglet = context.waitForEvent('page', { timeout: 5000 });
  await gm.locator('.gm-panel-attributions').evaluate((lien) => /** @type {HTMLElement} */ (lien).click());
  await expect(await nouvelOnglet).toHaveURL(/attributions\.html/);
  await expect(gm).toHaveURL(/gm\.html/);
  await context.close();
});

test('Recette A10 : connexion refusée, puis page rechargée en ligne — le coup du MJ est partagé', async ({ browser }) => {
  const sessionId = 'recette-refusee';
  const context = await browser.newContext();
  const gm = await context.newPage();
  await gm.addInitScript(([sid, local]) => {
    if (sessionStorage.getItem('test_c4_init')) return;
    sessionStorage.setItem('test_c4_init', '1');
    sessionStorage.setItem('test_connexion_refusee', '1');
    localStorage.setItem(`rpg_campaign_${sid}`, JSON.stringify(local));
  }, /** @type {const} */ ([sessionId, S0.campaign]));
  await installBrowserTransport(gm, sessionId, S1);
  await gm.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(gm);
  await deplacer(gm, { a: 7, b: 7 });
  await gm.evaluate(() => sessionStorage.removeItem('test_connexion_refusee'));
  await gm.reload();
  await waitForApp(gm);
  expect(await caseDuPion(gm)).toBe('7,7');
  expect(await scenePubliee(gm)).toEqual({ a: 7, b: 7 });
  await context.close();
});

test('Recette A10 : une sauvegarde partie avant la coupure et acquittée après ne vaut pas partage', async ({ browser }) => {
  const sessionId = 'recette-acquittement';
  const context = await browser.newContext();
  const gm = await context.newPage();
  await installBrowserTransport(gm, sessionId, S0);
  await gm.goto(`/gm.html?session=${sessionId}`);
  await waitForApp(gm);
  await gm.evaluate(() => { /** @type {any} */ (window).__RPG_TEST_WIRE__.retenirSauvegarde = true; });
  await deplacer(gm, { a: 3, b: 3 });
  await expect.poll(() => gm.evaluate(() => typeof /** @type {any} */ (window).__RPG_TEST_WIRE__.acquitterSauvegarde)).toBe('function');
  await gm.evaluate(() => /** @type {any} */ (window).__RPG_TEST_WIRE__.setConnected(false));
  await deplacer(gm, { a: 7, b: 7 });
  await gm.evaluate(() => {
    const wire = /** @type {any} */ (window).__RPG_TEST_WIRE__;
    wire.setConnected(true);
    wire.acquitterSauvegarde(); // l'ancienne ; la suivante reste retenue
  });
  await gm.waitForTimeout(100);
  await gm.reload();
  await waitForApp(gm);
  expect(await caseDuPion(gm)).toBe('7,7');
  expect(await scenePubliee(gm)).toEqual({ a: 7, b: 7 });
  await context.close();
});

// Le vrai `FirebaseTransport.snapshot()`, SDK remplacé par des bouchons : seule une lecture RÉUSSIE
// d'un document inexistant dit « personne n'a cette partie ». Une panne ne le dit jamais, sinon la
// copie locale, peut-être périmée, écraserait l'état commun.
test('Recette A11 : « absent du serveur » se distingue d’une lecture en échec', async ({ page }) => {
  const source = readFileSync(new URL('../js/transport/FirebaseTransport.js', import.meta.url), 'utf8');
  await page.route('https://www.gstatic.com/firebasejs/**', (route) => {
    const module = /firebase-([a-z]+)\.js/.exec(route.request().url())?.[1];
    const bloc = new RegExp(`import \\{([^}]*)\\} from 'firebase/${module}'`).exec(source)?.[1] ?? '';
    const noms = bloc.split(',').map((nom) => nom.trim().split(' as ')[0]).filter(Boolean);
    return route.fulfill({
      contentType: 'text/javascript',
      headers: { 'access-control-allow-origin': '*' },
      body: noms.map((nom) => nom === 'getDocFromServer'
        ? `export const ${nom} = (...a) => window.__lireDocument(...a);`
        : /^[A-Z]/.test(nom) ? `export class ${nom} {}` : `export const ${nom} = () => ({});`).join('\n'),
    });
  });
  await page.goto('/gm.html?session=bouchon');
  const lus = await page.evaluate(async (campagne) => {
    const { FirebaseTransport } = await import('../js/transport/FirebaseTransport.js');
    localStorage.setItem('rpg_campaign_vide', JSON.stringify(campagne));
    const lire = async (/** @type {() => Promise<any>} */ document) => {
      /** @type {any} */ (window).__lireDocument = document;
      const t = /** @type {any} */ (new FirebaseTransport({ apiKey: 'x', authDomain: 'x', databaseURL: 'x', projectId: 'x', appId: 'x' }));
      t.onError(() => {});
      t._sessionId = 'vide';
      t._firestore = {};
      const etat = await t.snapshot();
      return { pions: etat.campaign?.tokens.length, absent: etat.etatPartageAbsent === true };
    };
    return [await lire(async () => ({ exists: () => false })), await lire(async () => { throw new Error('unavailable'); })];
  }, S0.campaign);
  expect(lus).toEqual([{ pions: 1, absent: true }, { pions: 1, absent: false }]);
});
