// @ts-check
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { installBrowserTransport, waitForApp } from './browserTestTransport.mjs';

// Bouton « Rechercher une mise à jour » du pied du panneau MJ : la version publiée est lue dans
// js/core/version.js, interceptée ici pour simuler une publication plus récente ou une panne.

const scene = JSON.parse(fs.readFileSync('fixtures/scenes/testvideo-3.scene.json', 'utf8'));
const niveau = scene.levels[0];
const SNAPSHOT = {
  campaign: {
    schemaVersion: 2, campaignId: 'version-maj', name: 'Version', levels: [niveau],
    links: [], tokens: [], templates: [], settings: {},
  },
  activeLevelId: niveau.id,
  selectedTokenId: null,
  activeHandout: null,
};

/**
 * @param {import('@playwright/test').Page} page
 * @param {(build: number) => number | null} publie build publié en fonction du build local ; null = réseau coupé
 */
async function ouvrirMj(page, publie) {
  await page.route(/\/js\/core\/version\.js\?/, async (route) => {
    const local = await (await route.fetch()).text();
    const build = Number(/build:\s*(\d+)/.exec(local)?.[1]);
    const cible = publie(build);
    if (cible === null) return route.abort('internetdisconnected');
    return route.fulfill({ contentType: 'text/javascript', body: local.replace(/build:\s*\d+/, `build: ${cible}`) });
  });
  await installBrowserTransport(page, 'VMAJ1', SNAPSHOT);
  await page.goto('/gm.html');
  await waitForApp(page);
}

test('MJ : aucune mise à jour quand le build publié est le build local', async ({ page }) => {
  await ouvrirMj(page, (b) => b);
  const bouton = page.locator('#gm-version-check');
  await expect(bouton).toHaveText('Rechercher une mise à jour');
  await bouton.click();
  await expect(page.locator('#gm-version-status')).toHaveText('Aucune mise à jour disponible.');
  await expect(page.locator('#gm-version-update')).toHaveCount(0);
  await expect(bouton).toBeEnabled();
});

test('MJ : build plus récent publié → « Mettre à jour » qui recharge réellement la page', async ({ page }) => {
  await ouvrirMj(page, (b) => b + 7);
  await page.locator('#gm-version-check').click();
  await expect(page.locator('#gm-version-status')).toHaveText(/^Mise à jour disponible \(build \d+\)\.$/);
  const maj = page.locator('#gm-version-update');
  await expect(maj).toHaveText('Mettre à jour');
  await page.evaluate(() => { /** @type {any} */ (window).__avantRechargement = true; });
  // Attendre le rechargement avant d'interroger la page : un `evaluate` lancé pendant la navigation
  // échoue (« Execution context was destroyed »), et la porte GitHub a rougi ainsi le 22/12/2026.
  await Promise.all([page.waitForEvent('load'), maj.click()]);
  expect(await page.evaluate(() => /** @type {any} */ (window).__avantRechargement === true)).toBe(false);
});

test('MJ : réseau coupé → message hors connexion', async ({ page }) => {
  await ouvrirMj(page, () => null);
  await page.locator('#gm-version-check').click();
  await expect(page.locator('#gm-version-status')).toHaveText('Recherche de mise à jour impossible hors connexion.');
  await expect(page.locator('#gm-version-update')).toHaveCount(0);
});
