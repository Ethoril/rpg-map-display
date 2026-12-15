// @ts-check
//
// I-8 — onglet « Publication » de l'outil de cartes : une case cochée = une carte en ligne.
//
// ⛔ Hermétique : l'API locale est interceptée, aucun rclone ni bucket. On vérifie ce que la page
// ENVOIE (la sélection, la confirmation) et ce qu'elle MONTRE (écart, jauge, liste des retraits),
// pas un drapeau interne.

import { test, expect } from '@playwright/test';

const MO = 1e6;

const ETAT = {
  fichier: 'maps/packs-locaux.json',
  packs: [
    {
      id: 'rt',
      name: 'Rogue Trader',
      cartes: [
        { id: 'a', name: 'Pont', folder: 'Vaisseau', octets: 3 * MO, enLigne: true },
        { id: 'b', name: 'Soute', folder: 'Vaisseau', octets: 2 * MO, enLigne: true },
        { id: 'c', name: 'Arène', folder: null, octets: 5 * MO, enLigne: false },
      ],
    },
  ],
  erreurs: [],
  bucketOctets: 235 * MO,
  limiteOctets: 10e9,
};

/** @param {import('@playwright/test').Page} page */
async function ouvrir(page) {
  /** @type {any[]} */
  const appliques = [];
  const json = (/** @type {any} */ corps) => ({ contentType: 'application/json', body: JSON.stringify(corps) });
  await page.route('**/api/sources', (r) =>
    r.fulfill(json({ defaults: { targetPxPerCell: 140, maxTexturePx: 8192, quality: 90 }, sources: [], illisibles: [] }))
  );
  await page.route('**/api/tokens', (r) => r.fulfill(json({ tokens: [], errors: [] })));
  await page.route('**/api/maps', (r) => r.fulfill(json({ maps: [] })));
  await page.route('**/api/scene?*', (r) => r.fulfill(json({ id: 'x', levels: [], links: [] })));
  await page.route('**/api/publication', (r) => r.fulfill(json(ETAT)));
  await page.route('**/api/publication/appliquer', (r) => {
    const charge = r.request().postDataJSON();
    appliques.push(charge);
    return r.fulfill(json({ envoyees: 1, retirees: charge.confirmeRetrait ? 1 : 0 }));
  });
  await page.goto('/prepare.html');
  await expect(page.locator('#outil')).not.toHaveClass(/cache/);
  await page.click('#onglet-publication');
  await expect(page.locator('.pack-publication h3')).toHaveText('Rogue Trader — 2 / 3 carte(s) cochée(s)');
  return appliques;
}

test('PUB-E1 état initial : cases = cartes en ligne, dossier coché, jauge du bucket', async ({ page }) => {
  await ouvrir(page);
  await expect(page.locator('input[data-carte="a"]')).toBeChecked();
  await expect(page.locator('input[data-carte="c"]')).not.toBeChecked();
  await expect(page.locator('#publication-jauge-texte')).toHaveText('En ligne : 235.0 Mo sur 10.00 Go gratuits');
  await expect(page.locator('.pack-tete .ecart')).toHaveText('à jour');
  await expect(page.locator('.pack-tete button')).toBeDisabled();
});

test('PUB-E2 cocher seulement : envoi sans confirmation, sélection exacte envoyée', async ({ page }) => {
  const appliques = await ouvrir(page);
  await page.locator('details', { hasText: 'Sans dossier' }).locator('summary').click();
  await page.locator('input[data-carte="c"]').check();
  await expect(page.locator('.pack-tete .ecart')).toHaveText('+1 à envoyer (5.0 Mo)');
  await expect(page.locator('#publication-jauge-texte')).toContainText('→ 240.0 Mo après application');
  await page.locator('.pack-tete button').click();
  await expect.poll(() => appliques.length).toBe(1);
  expect(appliques[0].packId).toBe('rt');
  expect([...appliques[0].voulues].sort()).toEqual(['a', 'b', 'c']);
  expect(appliques[0].confirmeRetrait).toBe(false);
  await expect(page.locator('#publication-confirmation')).toBeHidden();
});

test('PUB-E3 décocher : confirmation listant la carte et le poids, rien envoyé avant', async ({ page }) => {
  const appliques = await ouvrir(page);
  await page.locator('details', { hasText: 'Vaisseau' }).locator('summary').click();
  await page.locator('input[data-carte="b"]').uncheck();
  // Dossier à moitié coché.
  const dossier = page.locator('details', { hasText: 'Vaisseau' }).locator('summary input');
  expect(await dossier.evaluate((/** @type {HTMLInputElement} */ e) => e.indeterminate)).toBe(true);
  await expect(page.locator('.pack-tete .ecart')).toHaveText('−1 à retirer (2.0 Mo)');
  await page.locator('.pack-tete button').click();
  await expect(page.locator('#publication-confirmation')).toBeVisible();
  await expect(page.locator('#publication-confirmation-titre')).toContainText('Retirer 1 carte(s)');
  await expect(page.locator('#publication-confirmation-titre')).toContainText('2.0 Mo libérés');
  await expect(page.locator('#publication-confirmation-liste li')).toHaveText(['Vaisseau / Soute']);
  expect(appliques.length).toBe(0);

  await page.click('#btn-publication-annuler');
  await expect(page.locator('#publication-confirmation')).toBeHidden();
  expect(appliques.length).toBe(0);

  await page.locator('.pack-tete button').click();
  await page.click('#btn-publication-confirmer');
  await expect.poll(() => appliques.length).toBe(1);
  expect(appliques[0].confirmeRetrait).toBe(true);
  expect(appliques[0].voulues).toEqual(['a']);
});

test('PUB-E4 case de dossier : coche ou décoche toutes ses cartes', async ({ page }) => {
  await ouvrir(page);
  const dossier = page.locator('details', { hasText: 'Vaisseau' }).locator('summary input');
  await dossier.uncheck();
  await expect(page.locator('.pack-tete .ecart')).toHaveText('−2 à retirer (5.0 Mo)');
  await dossier.check();
  await expect(page.locator('.pack-tete .ecart')).toHaveText('à jour');
});
