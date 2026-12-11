// @ts-check

import test from 'node:test';
import assert from 'node:assert/strict';

import { lireBuildPublie, rechercherMiseAJourCarte } from '../js/ui/versionBadge.js';

// Bouton « Rechercher une mise à jour » de la vue MJ (repris de la version mobile des fiches).
// La carte n'a pas de service worker : la version publiée se lit dans js/core/version.js,
// estampillé au déploiement, en contournant tout cache.

const SOURCE_VERSION = `// @ts-check
// FICHIER GÉNÉRÉ par scripts/stamp-version.mjs — toute édition manuelle sera écrasée.
export const VERSION = {
  version: '0.1.0',
  build: 412,
  builtAt: '2026-12-11T09:25:28.600Z',
  commit: 'abc1234',
  label: '0.1.0+412',
};
`;

/** @param {{ ok?: boolean, body?: string, leve?: boolean }} reponse */
function fauxFetch(reponse) {
  /** @type {Array<{ url: string, init: any }>} */
  const appels = [];
  /** @type {any} */
  const fetchRef = async (/** @type {any} */ url, /** @type {any} */ init) => {
    appels.push({ url: String(url), init });
    if (reponse.leve) throw new TypeError('Failed to fetch');
    return { ok: reponse.ok ?? true, text: async () => reponse.body ?? '' };
  };
  return { fetchRef, appels };
}

test('lireBuildPublie lit le build publié sans cache, URL rendue unique', async () => {
  const { fetchRef, appels } = fauxFetch({ body: SOURCE_VERSION });
  const build = await lireBuildPublie({ fetchRef, url: 'https://exemple.test/js/core/version.js' });
  assert.equal(build, 412);
  assert.equal(appels.length, 1);
  assert.equal(appels[0].init?.cache, 'no-store');
  assert.match(appels[0].url, /^https:\/\/exemple\.test\/js\/core\/version\.js\?/);
});

test('lireBuildPublie : réponse illisible ou en erreur → null ; réseau coupé → exception', async () => {
  assert.equal(await lireBuildPublie({ fetchRef: fauxFetch({ body: 'rien' }).fetchRef, url: 'https://x.test/v.js' }), null);
  assert.equal(await lireBuildPublie({ fetchRef: fauxFetch({ ok: false, body: SOURCE_VERSION }).fetchRef, url: 'https://x.test/v.js' }), null);
  await assert.rejects(lireBuildPublie({ fetchRef: fauxFetch({ leve: true }).fetchRef, url: 'https://x.test/v.js' }));
});

test('rechercherMiseAJourCarte compare au build local', async () => {
  assert.deepEqual(await rechercherMiseAJourCarte({ localBuild: 400, lire: async () => 412 }), {
    etat: 'disponible', build: 412, message: 'Mise à jour disponible (build 412).',
  });
  assert.deepEqual(await rechercherMiseAJourCarte({ localBuild: 412, lire: async () => 412 }), {
    etat: 'aucune', build: 412, message: 'Aucune mise à jour disponible.',
  });
  // Poste en avance sur la publication (développement) : rien à proposer.
  assert.equal((await rechercherMiseAJourCarte({ localBuild: 500, lire: async () => 412 })).etat, 'aucune');
  assert.deepEqual(await rechercherMiseAJourCarte({ localBuild: 400, lire: async () => null }), {
    etat: 'illisible', build: null, message: 'Version publiée illisible. Réessayez.',
  });
  assert.deepEqual(await rechercherMiseAJourCarte({ localBuild: 400, lire: async () => { throw new TypeError('x'); } }), {
    etat: 'hors-ligne', build: null, message: 'Recherche de mise à jour impossible hors connexion.',
  });
});
