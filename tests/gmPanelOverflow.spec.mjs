// @ts-check
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { installBrowserTransport, waitForApp } from './browserTestTransport.mjs';

/**
 * Le panneau MJ ne doit rien laisser dépasser à droite.
 *
 * Constaté en séance le 11/08/2026 : « l'interface disparaît en partie à droite de l'écran,
 * et ça s'est corrigé quand j'ai commencé à entrer des valeurs pour créer un pion ».
 *
 * Cause trouvée : le formulaire du créateur de pions est une grille
 * `grid-template-columns: 140px 1fr`, et **un champ de saisie ne descend pas sous sa largeur
 * intrinsèque** — environ vingt caractères — tant qu'on ne lui donne pas `min-width: 0`. La
 * colonne `1fr` refusait donc de rétrécir, `#token-id` sortait de 26 px, et `#gm-app` étant
 * en `overflow: hidden`, la partie droite était coupée net.
 *
 * ⚠ Pourquoi une garde générale plutôt qu'un test sur ce champ : le piège est structurel. Tout
 * champ ajouté demain dans une grille ou un flex le reproduira, et personne ne s'en souviendra.
 * On vérifie donc l'invariant — rien ne dépasse — onglet par onglet.
 */

const scene = JSON.parse(fs.readFileSync('fixtures/scenes/testvideo-3.scene.json', 'utf8'));
const niveau = scene.levels[0];

const SNAPSHOT = {
  campaign: {
    schemaVersion: 2,
    campaignId: 'panneau-debordement',
    name: 'Panneau',
    levels: [niveau],
    links: [],
    tokens: [],
    templates: [],
    settings: {},
  },
  activeLevelId: niveau.id,
  selectedTokenId: null,
  activeHandout: null,
};

// ⚠ « Image » est le nom d'un onglet dans chaque mode (partage d'image en Jouer, C-13 ; import en
// Préparer) : les boutons se cherchent donc parmi les onglets VISIBLES.
const ONGLETS_JOUER = ['Pions', 'Image'];
const ONGLETS_PREPARER = ['Cartes', 'Image', 'Grille'];
// C-10 : les quatre anciens onglets d'outil sont des palettes posées sur la carte.
const PALETTES = ['fog-tools', 'template-tools', 'wall-editor', 'link-editor'];

// 1024 est la largeur basse annoncée tenue par la phase R0 ; 1440 est le poste du MJ.
for (const largeur of [1024, 1440]) {
  test(`panneau MJ : aucun débordement à droite, tous onglets, ${largeur} px`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: largeur, height: 900 } });
    const page = await context.newPage();
    /** @type {string[]} */
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    // ⚠ Un code de session **réaliste** : `createSessionCode` en produit un de 5 caractères,
    // fait pour être dicté. Un identifiant long et bavard poussait le bouton « Quitter la
    // session » hors du panneau et faisait échouer ce test pour une raison qui n'arrive
    // jamais en séance. La fragilité de l'en-tête aux noms longs est réelle mais distincte,
    // et elle ne doit pas masquer l'invariant qu'on cherche à tenir ici.
    await installBrowserTransport(page, `T${largeur}A`.slice(0, 5).toUpperCase(), SNAPSHOT);
    await page.goto('/gm.html');
    await waitForApp(page);

    /** @returns {Promise<{ debordement: number, coupable: string }>} */
    const mesure = () =>
      page.evaluate(() => {
        const panel = /** @type {HTMLElement} */ (document.getElementById('gm-panel'));
        const rp = panel.getBoundingClientRect();
        let pire = 0;
        let coupable = '';
        for (const el of panel.querySelectorAll('*')) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const depassement = r.right - rp.right;
          if (depassement > pire) {
            pire = depassement;
            coupable = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}`;
          }
        }
        return { debordement: pire, coupable };
      });

    /** @type {string[]} */
    const vus = [];

    // 1. Parcours du mode Jouer (mode par défaut)
    await page.click('#gm-mode-play');
    for (const nom of ONGLETS_JOUER) {
      const bouton = page.locator('.gm-tabs-header button:visible', { hasText: nom }).first();
      await bouton.click();
      await page.waitForTimeout(250);
      const { debordement, coupable } = await mesure();
      vus.push(nom);
      // 1 px de tolérance : les rectangles sont fractionnaires.
      expect(debordement, `mode Jouer — onglet « ${nom} » — ${coupable} dépasse de ${Math.round(debordement)} px`)
        .toBeLessThan(1);
    }

    // 2. Parcours du mode Préparer
    await page.click('#gm-mode-prep');
    for (const nom of ONGLETS_PREPARER) {
      const bouton = page.locator('.gm-tabs-header button:visible', { hasText: nom }).first();
      await bouton.click();
      await page.waitForTimeout(250);
      const { debordement, coupable } = await mesure();
      vus.push(nom);
      // 1 px de tolérance : les rectangles sont fractionnaires.
      expect(debordement, `mode Préparer — onglet « ${nom} » — ${coupable} dépasse de ${Math.round(debordement)} px`)
        .toBeLessThan(1);
    }

    // ⛔ Contrôle des 5 onglets réellement visités sur les 2 modes
    expect(vus.length, `onglets réellement visités : ${vus.join(', ')}`).toBe(5);

    // 2 bis. Les palettes, une à une : rien ne dépasse à droite de la palette elle-même.
    for (const nom of PALETTES) {
      await page.click(`#gm-rail-${nom}`);
      await expect(page.locator(`#palette-${nom}`)).toBeVisible();
      await page.waitForTimeout(250);
      const { debordement, coupable } = await page.evaluate(() => {
        const palette = /** @type {HTMLElement} */ (document.getElementById('gm-tool-palette'));
        const rp = palette.getBoundingClientRect();
        let pire = 0;
        let fautif = '';
        for (const el of palette.querySelectorAll('*')) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const depassement = r.right - rp.right;
          if (depassement > pire) {
            pire = depassement;
            fautif = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}`;
          }
        }
        return { debordement: pire, coupable: fautif };
      });
      vus.push(nom);
      expect(debordement, `palette « ${nom} » — ${coupable} dépasse de ${Math.round(debordement)} px`)
        .toBeLessThan(1);
    }
    expect(vus.length, `onglets et palettes réellement visités : ${vus.join(', ')}`).toBe(9);

    // 2 ter. La barre du haut ne déborde pas horizontalement.
    const barre = await page.evaluate(() => {
      const topbar = /** @type {HTMLElement} */ (document.getElementById('gm-topbar'));
      return { scroll: topbar.scrollWidth, client: topbar.clientWidth };
    });
    expect(barre.scroll, `barre du haut : ${barre.scroll} px de contenu pour ${barre.client} px`)
      .toBeLessThanOrEqual(barre.client);

    // 3. UX-04 — la barre de vitalité, VISIBLE, dans ses deux formes.
    //
    // ⚠ Sans ce bloc, ce test mesurait la barre **masquée** : elle ne s'affiche qu'avec un pion
    // sélectionné, et rien plus haut n'en sélectionne. Or sa forme PNJ aligne trois boutons —
    // « Indemne », « Blessé », « Critique » — dans un panneau qui ne fait que 360 px à 1024, et
    // c'est exactement la forme du débordement qui a déjà rougi en CI sur des fontes plus larges
    // (voir la leçon du 13/08 dans QUESTIONS-EN-ATTENTE.md §F). Le mesurer masqué revenait à ne
    // rien mesurer.
    for (const [id, kind, cell] of /** @type {[string, 'pc'|'npc', {a: number, b: number}][]} */ ([
      ['pj-overflow', 'pc', { a: 1, b: 1 }],
      // ⚠ Case distincte (C-6, `docs/QUESTIONS-EN-ATTENTE.md`) : une case, un pion — même quand,
      // comme ici, les deux pions ne partagent jamais l'écran (un seul est sélectionné à la fois).
      ['pnj-overflow', 'npc', { a: 2, b: 1 }],
    ])) {
      await page.evaluate(
        async ({ id: identifiant, kind: espece, cell: c }) => {
          const [store, schema] = await Promise.all([
            import('../js/state/store.js'),
            import('../js/core/schema.js'),
          ]);
          // ⚠ L'étage vient d'une fixture de scène : son identifiant se lit, il ne se suppose pas.
          const levelId = store.getActiveLevelId() ?? undefined;
          store.addToken(
            schema.createToken({
              id: identifiant,
              // Un nom long exprès : la barre doit le tronquer, pas pousser le reste dehors.
              label: espece === 'pc' ? 'Aldric de Montcorbeau l’Ancien' : 'Gobelin sanguinaire',
              kind: espece,
              levelId,
              cell: c,
              hp: { current: 12, max: 20 },
            })
          );
          store.selectToken(identifiant);
        },
        { id, kind, cell }
      );
      await expect(page.locator('#gm-vitals-bar')).toBeVisible();
      await page.waitForTimeout(250);
      const { debordement, coupable } = await mesure();
      expect(
        debordement,
        `barre de vitalité — ${kind} — ${coupable} dépasse de ${Math.round(debordement)} px`
      ).toBeLessThan(1);
    }

    expect(erreurs).toEqual([]);
    await context.close();
  });
}

// J-9 / J-11 : barre du haut chargée au maximum — plusieurs étages, ambiances et habillages à
// libellés longs. Constaté le 17/12/2026 à 1400 px : « Supprimer l'étage » recouvrait
// « Ambiance », « Nuit » recouvrait « Repères ». Aucun contrôle ne doit en chevaucher un autre,
// ni voir son texte sortir de sa boîte.
const NIVEAUX_VARIANTES = ['rdc', 'etage'].map((id, i) => ({
  ...niveau,
  id,
  name: i === 0 ? 'Rez-de-chaussée' : 'Intérieur — Étage 2',
  activeVariantId: `${id}-jour`,
  variants: [
    { id: `${id}-jour`, label: 'Original (Day)', imageUrl: niveau.imageUrl, videoUrl: null, moment: 'day' },
    { id: `${id}-nuit`, label: 'Night', imageUrl: niveau.imageUrl, videoUrl: null, moment: 'night' },
    { id: `${id}-hiver`, label: 'Night (animé) — toits fermés', imageUrl: niveau.imageUrl, videoUrl: null },
  ],
}));

for (const largeur of [1024, 1280, 1400, 1440, 1600]) {
  test(`barre du haut : aucun chevauchement avec étages, ambiance et variante, ${largeur} px`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: largeur, height: 900 } });
    const page = await context.newPage();
    await installBrowserTransport(page, `V${largeur}B`.slice(0, 5), {
      ...SNAPSHOT,
      campaign: { ...SNAPSHOT.campaign, levels: NIVEAUX_VARIANTES },
      activeLevelId: 'rdc',
    });
    await page.goto('/gm.html');
    await waitForApp(page);
    await page.click('#gm-mode-play');
    for (const id of ['#gm-level-select', '#gm-ambiance-select', '#gm-variant-select', '#gm-level-delete']) {
      await expect(page.locator(id), `${id} visible`).toBeVisible();
    }
    const fautes = await page.evaluate(() => {
      const topbar = /** @type {HTMLElement} */ (document.getElementById('gm-topbar'));
      const feuilles = [...topbar.querySelectorAll('button, select, input, label, span, strong, a')].filter((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        // Feuille de contrôle : aucun descendant de la même liste (on garde le bouton, pas son <span>).
        return !el.parentElement?.closest('button, label, a') && getComputedStyle(el).visibility !== 'hidden';
      });
      const nom = (/** @type {Element} */ el) =>
        `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}«${(el.textContent ?? '').trim().slice(0, 18)}»`;
      /** @type {string[]} */
      const res = [];
      for (const el of feuilles) {
        const s = getComputedStyle(el);
        if (s.textOverflow !== 'ellipsis' && el.tagName !== 'SELECT' && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
          res.push(`${nom(el)} : texte de ${el.scrollWidth} px dans ${el.clientWidth} px`);
        }
      }
      for (let i = 0; i < feuilles.length; i++) {
        for (let j = i + 1; j < feuilles.length; j++) {
          if (feuilles[i].contains(feuilles[j]) || feuilles[j].contains(feuilles[i])) continue;
          const a = feuilles[i].getBoundingClientRect();
          const b = feuilles[j].getBoundingClientRect();
          const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (x > 1 && y > 1) res.push(`${nom(feuilles[i])} chevauche ${nom(feuilles[j])} (${Math.round(x)} px)`);
        }
      }
      const r = topbar.getBoundingClientRect();
      for (const el of feuilles) {
        const e = el.getBoundingClientRect();
        if (e.right > r.right + 1 || e.left < r.left - 1) res.push(`${nom(el)} sort de la barre`);
      }
      return res;
    });
    expect(fautes, fautes.join('\n')).toEqual([]);
    await context.close();
  });
}
