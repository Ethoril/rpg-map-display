// @ts-check
import { expect, test } from '@playwright/test';

/**
 * Page de démonstration des joueurs (`demo.html`) : un téléphone, un doigt, aucune connexion.
 * L'horloge avance à la main (`demo.avance`) : le verdict ne dépend pas de la vitesse de la machine.
 */
test.use({ viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true });

/** @param {import('@playwright/test').Page} page */
async function ouvre(page) {
  /** @type {string[]} */
  const ennuis = [];
  page.on('pageerror', (e) => ennuis.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') ennuis.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) ennuis.push(`${r.status()} ${r.url()}`); });
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!['127.0.0.1', 'localhost'].includes(u.hostname)) ennuis.push(`appel hors du site : ${r.url()}`);
    if (/firebase|transport/i.test(u.pathname)) ennuis.push(`module de connexion chargé : ${u.pathname}`);
  });
  await page.goto('/demo.html');
  await page.waitForFunction(() => 'demo' in globalThis);
  await page.waitForLoadState('networkidle');
  return ennuis;
}

test('la démo s’ouvre sans session, tient dans l’écran et n’appelle que son site', async ({ page }) => {
  const ennuis = await ouvre(page);
  await expect(page.locator('#heros button')).toHaveText(['Elysia', 'Hellaya', 'Wren', 'Caelel', 'Bhelgi']);
  await expect(page.locator('#familles button')).toHaveCount(11);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(ennuis).toEqual([]);
});

test('chaque effet se voit, puis la scène revient au repos', async ({ page }) => {
  test.setTimeout(120_000);
  const ennuis = await ouvre(page);
  const bilan = await page.evaluate(() => {
    const demo = /** @type {any} */ (globalThis).demo;
    const toile = /** @type {HTMLCanvasElement} */ (document.getElementById('scene'));
    const petit = document.createElement('canvas');
    petit.width = 65;
    petit.height = 63;
    const g = /** @type {CanvasRenderingContext2D} */ (petit.getContext('2d', { willReadFrequently: true }));
    const vue = () => { g.drawImage(toile, 0, 0, 65, 63); return g.getImageData(0, 0, 65, 63).data; };
    /** @type {string[]} */
    const invisibles = [];
    /** @type {string[]} */
    const sansRepos = [];
    for (const { famille, e } of demo.TOUS) {
      demo.changeOnglet(`f-${famille}`, e);
      demo.avance(1);
      const avant = vue();
      let bouge = false;
      let actif = true;
      for (let i = 0; i < 260 && actif; i++) {
        actif = demo.avance(40);
        if (!bouge && i % 5 === 4) { const v = vue(); let n = 0; for (let k = 0; k < v.length; k += 4) if (Math.abs(v[k] - avant[k]) + Math.abs(v[k + 1] - avant[k + 1]) + Math.abs(v[k + 2] - avant[k + 2]) > 36) n++; bouge = n >= 6; }
      }
      if (!bouge) invisibles.push(e.id);
      if (actif) sansRepos.push(e.id);
    }
    return { total: demo.TOUS.length, invisibles, sansRepos };
  });
  expect(bilan).toEqual({ total: 117, invisibles: [], sansRepos: [] });
  expect(ennuis).toEqual([]);
});

test('« Tout voir » dit où il en est, repart au début après le dernier effet, et ne déplace rien', async ({ page }) => {
  await ouvre(page);
  const tout = page.locator('#tout');
  const cadres = () => page.evaluate(() => ['scene', 'heros', 'liste'].map((id) => { const { x, y, width, height } = /** @type {HTMLElement} */ (document.getElementById(id)).getBoundingClientRect(); return [x, y, width, height]; }));
  // L'avant-dernier effet : la visite passe au dernier, puis au premier.
  await page.evaluate(() => { const { demo } = /** @type {any} */ (globalThis); const { famille, e } = demo.TOUS[demo.TOUS.length - 2]; demo.changeOnglet(`f-${famille}`, e); });
  await expect(tout).toHaveText('Tout voir');
  const avant = await cadres();
  await tout.tap();
  await expect(tout).toHaveText('Arrêter116/117 ↻');
  expect(await cadres()).toEqual(avant);
  await expect(tout).toHaveText('Arrêter117/117 ↻', { timeout: 15_000 });
  await expect(tout).toHaveText('Arrêter1/117 ↻', { timeout: 15_000 });
  await expect(tout).toHaveAttribute('aria-label', 'Arrêter, effet 1 sur 117, en boucle');
  await tout.tap();
  await expect(tout).toHaveText('Tout voir');
  await expect(tout).not.toHaveAttribute('aria-label');
});

test('au doigt : le héros choisi avance, frappe, et la vague suivante arrive', async ({ page }) => {
  const ennuis = await ouvre(page);
  /** @param {number} ms */
  const avance = (ms) => page.evaluate((duree) => { const { demo } = /** @type {any} */ (globalThis); for (let t = 0; t < duree; t += 16) demo.avance(16); }, ms);
  /** @param {number} cellX @param {number} cellY */
  const touche = async (cellX, cellY) => {
    const p = await page.evaluate(([x, y]) => /** @type {any} */ (globalThis).demo.ecran(x, y), [cellX, cellY]);
    const cadre = await page.locator('#scene').boundingBox();
    if (!cadre) throw new Error('scène absente');
    expect(p.screenX).toBeGreaterThan(0);
    expect(p.screenX).toBeLessThan(cadre.width);
    await page.touchscreen.tap(cadre.x + p.screenX, cadre.y + p.screenY);
  };
  /** @returns {Promise<{ id: string, a: number, b: number, taille: number, pv: number, hero: boolean, debout: boolean }[]>} */
  const pions = () => page.evaluate(() => /** @type {any} */ (globalThis).demo.scene.pions.map((/** @type {any} */ p) => ({
    id: p.id, a: p.cell.a, b: p.cell.b, taille: p.sizeCells, pv: p.hp.current, hero: p.kind === 'pc', debout: !p.dead && !p.absent,
  })));
  await avance(1500);

  await page.locator('#heros button', { hasText: 'Wren' }).tap();
  await touche(10.5, 5.5);
  await avance(1500);
  expect((await pions()).find((p) => p.id === 'wren')).toMatchObject({ a: 10, b: 5 });

  await page.locator('#effets button', { hasText: 'Aqshy' }).tap();
  const cible = (await pions()).filter((p) => !p.hero)[0];
  await touche(cible.a + 0.5, cible.b + 0.5);
  await avance(1500);
  expect((await pions()).find((p) => p.id === cible.id)?.pv).toBeLessThan(cible.pv);

  let suivante = false;
  for (let coup = 0; coup < 30 && !suivante; coup++) {
    const ennemi = (await pions()).find((p) => !p.hero && p.debout);
    if (ennemi) await touche(ennemi.a + ennemi.taille / 2, ennemi.b + ennemi.taille / 2);
    await avance(2500);
    suivante = (await pions()).some((p) => p.id.startsWith('m1-') && p.debout);
  }
  expect(suivante).toBe(true);
  expect(ennuis).toEqual([]);
});

test.describe('sur ordinateur', () => {
  test.use({ hasTouch: false, isMobile: false });
  for (const viewport of [{ width: 2555, height: 1270 }, { width: 1366, height: 650 }]) {
    test(`rien n’est coupé en ${viewport.width} × ${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      const ennuis = await ouvre(page);
      const coupes = await page.evaluate(() => {
        const demo = /** @type {any} */ (globalThis).demo;
        const { width, height } = /** @type {HTMLElement} */ (document.getElementById('scene')).getBoundingClientRect();
        /** @type {Set<string>} */
        const hors = new Set();
        /** @param {string} ou */
        const controle = (ou) => {
          for (const p of demo.scene.pions) {
            const a = demo.ecran(p.cell.a, p.cell.b);
            const b = demo.ecran(p.cell.a + p.sizeCells, p.cell.b + p.sizeCells);
            if (a.screenX < 0 || a.screenY < 0 || b.screenX > width || b.screenY > height) hors.add(`${ou} : ${p.id}`);
          }
        };
        controle('combat');
        // La vague la plus haute : le dragon, rangées 1 et 2.
        if (demo.ecran(10, 1).screenY < 0) hors.add('combat : dragon');
        for (const { famille, e } of demo.TOUS) {
          demo.changeOnglet(`f-${famille}`, e);
          controle(e.id);
          for (let i = 0; i < 12; i++) { demo.avance(200); controle(e.id); }
        }
        const bande = /** @type {HTMLElement} */ (document.getElementById('familles'));
        if (bande.scrollWidth > bande.clientWidth) hors.add('onglets');
        return [...hors];
      });
      expect(coupes).toEqual([]);
      expect(ennuis).toEqual([]);
    });
  }
});

test('toute mort libère une âme qui s’élève', async ({ page }) => {
  await ouvre(page);
  const sansAme = await page.evaluate(() => {
    const demo = /** @type {any} */ (globalThis).demo;
    const peint = CanvasRenderingContext2D.prototype.drawImage;
    /** @type {number[]} */
    let hauteurs = [];
    let croix = false;
    CanvasRenderingContext2D.prototype.drawImage = /** @type {any} */ (/** @this {CanvasRenderingContext2D} @param {any[]} args */ function (...args) {
      const ctx = this;
      if (args[0] === demo.scene.sprites.get('ame')?.c && ctx.globalAlpha > 0.1) {
        hauteurs.push(ctx.getTransform().f);
        // Le visage du vivant : jamais la croix blanche du mort. Le témoin est peint vivant, sans PV.
        const temoin = demo.scene.sprite({ ...demo.scene.B, id: 'temoin', hp: null, dead: false }).c;
        if (hauteurs.length === 5 && args[0].toDataURL() !== temoin.toDataURL()) croix = true;
      }
      return peint.apply(ctx, /** @type {any} */ (args));
    });
    const morts = demo.TOUS.filter((/** @type {any} */ x) => x.e.id.startsWith('mort-'));
    const manque = [];
    for (const { famille, e } of morts) {
      hauteurs = [];
      demo.changeOnglet(`f-${famille}`, e);
      for (let i = 0; i < 100; i++) demo.avance(30);
      if (hauteurs.length < 5 || hauteurs[hauteurs.length - 1] > hauteurs[0] - 10) manque.push(e.id);
    }
    CanvasRenderingContext2D.prototype.drawImage = peint;
    return { morts: morts.length, manque, croix };
  });
  expect(sansAme).toEqual({ morts: 6, manque: [], croix: false });
});
