// @ts-check
// I-7 : bibliothèque de pions sur R2. Le nom clair `maps/tokens/…` reste partout ; il n'est traduit
// qu'au chargement en chemin opaque du bucket, avec le jeton. Hors réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  creerResolveurUrl,
  idOpaquePion,
  urlDePion,
  poserImageAvecJeton,
} from '../js/core/accesPacks.js';
import { creerResolveurDePage } from '../js/app/session.js';
import { validateCatalogSources } from '../js/import/catalog.js';
import { TokensLayer } from '../js/render/layers/tokens.js';

const BASE = 'https://cartes.ethoril.party/pions0123/';
const PACK = { id: 'pions', baseUrl: BASE };
/** Même règle que `opaqueId` de `scripts/prepare-pack.mjs` (Node), recalculée ici à la main. */
const attendu = (/** @type {string} */ chemin) =>
  crypto.createHash('sha256').update(`pions\n${chemin}`).digest('hex').slice(0, 24);
/**
 * Attend qu'une condition se réalise : le hachage passe par `crypto.subtle`, dont la durée varie avec
 * la charge de la machine — un seul tour de boucle ne suffit pas sous la porte complète.
 * @param {() => boolean} condition
 */
async function jusqua(condition) {
  for (let i = 0; i < 200 && !condition(); i++) await new Promise((r) => setTimeout(r, 5));
}

/** @param {{ sansJeton?: boolean, pack?: any }} [opts] */
function resolveur(opts = {}) {
  /** @type {boolean[]} */
  const demandes = [];
  const resoudre = creerResolveurUrl({
    origines: async () => [],
    pions: async () => (opts.pack === undefined ? PACK : opts.pack),
    jeton: async (frais) => {
      demandes.push(frais);
      return opts.sansJeton ? null : `jeton-${demandes.length}`;
    },
  });
  return { resoudre, demandes };
}

test('P-1 chemin opaque : SHA-256 du pack et du chemin sous maps/tokens/, 24 caractères', async () => {
  assert.equal(await idOpaquePion('pions', 'bestiaire/loup.webp'), attendu('bestiaire/loup.webp'));
  assert.equal(await urlDePion('maps/tokens/goblin.webp', PACK), `${BASE}${attendu('goblin.webp')}.webp`);
  assert.equal(await urlDePion('maps/tokens/pnj/a.PNG', PACK), `${BASE}${attendu('pnj/a.PNG')}.png`);
  assert.equal(
    await urlDePion('maps/tokens/goblin.webp', PACK, { vignette: true }),
    `${BASE}${attendu('goblin.webp')}.thumb.webp`
  );
  assert.equal(await urlDePion('maps/tokens/../secret.webp', PACK), null);
  assert.equal(await urlDePion('maps/tokens/catalog.json', PACK), null);
});

test('P-2 un pion de la bibliothèque part vers le bucket avec le jeton ; la vignette sur demande', async () => {
  const { resoudre, demandes } = resolveur();
  assert.equal(
    await resoudre('maps/tokens/bestiaire/loup.webp'),
    `${BASE}${attendu('bestiaire/loup.webp')}.webp?t=jeton-1`
  );
  assert.equal(
    await resoudre('maps/tokens/bestiaire/loup.webp', { vignette: true, frais: true }),
    `${BASE}${attendu('bestiaire/loup.webp')}.thumb.webp?t=jeton-2`
  );
  assert.deepEqual(demandes, [false, true]);
});

test('P-3 sans jeton, sans pack de pions ou hors bibliothèque : le chemin du dépôt, tel quel', async () => {
  assert.equal(await resolveur({ sansJeton: true }).resoudre('maps/tokens/goblin.webp'), 'maps/tokens/goblin.webp');
  assert.equal(await resolveur({ pack: null }).resoudre('maps/tokens/goblin.webp'), 'maps/tokens/goblin.webp');
  const { resoudre, demandes } = resolveur();
  for (const url of ['maps/tokens/catalog.json', 'maps/tokens/../x.webp', 'maps/generated/a.webp', 'data:image/webp;base64,AA']) {
    assert.equal(await resoudre(url), url, url);
  }
  assert.deepEqual(demandes, []);
  // Sans source `pions` (anciens appelants), un pion reste synchrone et inchangé.
  const neutre = creerResolveurUrl({ origines: async () => [], jeton: async () => 'j' });
  assert.equal(neutre('maps/tokens/goblin.webp'), 'maps/tokens/goblin.webp');
});

test('P-4 registre : pack de pions facultatif, validé, signalé s’il est faux', () => {
  const base = { version: 1, packs: [] };
  assert.equal(validateCatalogSources(base).pions, null);
  assert.deepEqual(validateCatalogSources({ ...base, pions: PACK }), { packs: [], pions: PACK, errors: [] });
  for (const faux of [
    { id: 'pions', baseUrl: 'http://cartes.ethoril.party/p/' },
    { id: 'pions', baseUrl: 'https://cartes.ethoril.party/p' },
    { id: 'Pions!', baseUrl: BASE },
    'pions',
  ]) {
    const r = validateCatalogSources({ ...base, pions: faux });
    assert.equal(r.pions, null, JSON.stringify(faux));
    assert.equal(r.errors.length, 1, JSON.stringify(faux));
  }
});

test('P-5 résolveur de page : registre lu une seule fois pour les packs et les pions', async () => {
  /** @type {string[]} */
  const lus = [];
  const resoudre = creerResolveurDePage(Promise.resolve(/** @type {any} */ ({ getAccessToken: async () => 'jp' })), {
    fetchImpl: /** @type {typeof fetch} */ (async (url) => {
      lus.push(String(url));
      return new Response(
        JSON.stringify({ version: 1, packs: [{ id: 'rt', name: 'RT', catalogUrl: `${BASE}c.json`, kind: 'maps' }], pions: PACK }),
        { status: 200 }
      );
    }),
  });
  assert.equal(await resoudre('maps/tokens/goblin.webp'), `${BASE}${attendu('goblin.webp')}.webp?t=jp`);
  assert.equal(await resoudre(`${BASE}a.webp`), `${BASE}a.webp?t=jp`);
  assert.deepEqual(lus, ['maps/catalog-sources.json']);
});

test('P-5 bis (C1-5a) registre en échec puis de retour : le pion suivant part vers le bucket', async () => {
  let lectures = 0;
  const resoudre = creerResolveurDePage(Promise.resolve(/** @type {any} */ ({ getAccessToken: async () => 'jp' })), {
    fetchImpl: /** @type {typeof fetch} */ (async () => {
      lectures++;
      if (lectures === 1) throw new TypeError('Failed to fetch');
      return new Response(JSON.stringify({ version: 1, packs: [], pions: PACK }), { status: 200 });
    }),
  });
  assert.equal(await resoudre('maps/tokens/goblin.webp'), 'maps/tokens/goblin.webp');
  assert.equal(await resoudre('maps/tokens/goblin.webp'), `${BASE}${attendu('goblin.webp')}.webp?t=jp`);
  assert.equal(await resoudre('maps/tokens/loup.webp'), `${BASE}${attendu('loup.webp')}.webp?t=jp`);
  assert.equal(lectures, 2);
});

test('P-5 ter (C1-5a) aucun pack de pions déclaré est une réponse, pas un échec : une seule lecture', async () => {
  let lectures = 0;
  const resoudre = creerResolveurDePage(Promise.resolve(null), {
    fetchImpl: /** @type {typeof fetch} */ (async () => {
      lectures++;
      return new Response(JSON.stringify({ version: 1, packs: [] }), { status: 200 });
    }),
  });
  assert.equal(await resoudre('maps/tokens/goblin.webp'), 'maps/tokens/goblin.webp');
  assert.equal(await resoudre('maps/tokens/loup.webp'), 'maps/tokens/loup.webp');
  assert.equal(lectures, 1);
});

/** Image factice : trace les sources posées. */
function fausseImage() {
  /** @type {any} */
  const image = { sources: [], onload: null, onerror: null };
  Object.defineProperty(image, 'src', {
    set(v) { image.sources.push(v); },
    get() { return image.sources.at(-1); },
  });
  return image;
}

test('P-6 couche des pions : jeton au chargement, clé de cache nue, un seul nouvel essai à jeton frais', async () => {
  const { resoudre, demandes } = resolveur();
  /** @type {any[]} */
  const images = [];
  const layer = new TokensLayer({
    resolveUrl: resoudre,
    imageFactory: () => {
      const i = fausseImage();
      images.push(i);
      return i;
    },
    medallionImageFactory: null,
    canvasFactory: null,
  });
  const url = 'maps/tokens/goblin.webp';
  const fin = layer.preload(url);
  await jusqua(() => images[0]?.sources.length === 1);
  const opaque = `${BASE}${attendu('goblin.webp')}.webp`;
  assert.deepEqual(images[0].sources, [`${opaque}?t=jeton-1`]);
  assert.equal(layer.imageStatus(url), 'loading');
  images[0].onerror(new Error('401'));
  await jusqua(() => images[0].sources.length === 2);
  assert.deepEqual(images[0].sources, [`${opaque}?t=jeton-1`, `${opaque}?t=jeton-2`]);
  assert.deepEqual(demandes, [false, true]);
  images[0].onerror(new Error('401'));
  await fin;
  assert.equal(layer.imageStatus(url), 'error', 'deux refus : échec définitif, pas de troisième essai');
  assert.equal(images[0].sources.length, 2);
});

test('P-6 bis (C1-5b) image de pion en échec : redemandée après « Charger », jamais par une frame', async () => {
  /** @type {any[]} */
  const images = [];
  let rendus = 0;
  const layer = new TokensLayer({
    invalidate: () => { rendus++; },
    imageFactory: () => {
      const i = fausseImage();
      images.push(i);
      return i;
    },
    medallionImageFactory: null,
    canvasFactory: null,
  });
  const ratee = layer.preload('maps/orc.webp');
  const reussie = layer.preload('maps/loup.webp');
  void layer.preload('maps/en-cours.webp');
  images[0].onerror(new Error('coupure'));
  images[1].onload();
  await Promise.all([ratee, reussie]);

  // Chaque frame redemande l'image : un échec ne doit pas partir en rafale.
  void layer.preload('maps/orc.webp');
  assert.equal(images.length, 3);

  const avant = rendus;
  layer.clearFailures();
  assert.equal(rendus, avant + 1, 'une frame est demandée : sans elle, personne ne redemande l’image');
  assert.equal(layer.imageStatus('maps/loup.webp'), 'ready', 'une image chargée est gardée');
  assert.equal(layer.imageStatus('maps/en-cours.webp'), 'loading', 'un chargement en cours est gardé');
  void layer.preload('maps/orc.webp');
  assert.equal(images.length, 4);
  images[3].onload();
  assert.equal(layer.imageStatus('maps/orc.webp'), 'ready');
});

test('P-7 image d’interface : vignette demandée, un seul nouvel essai sur erreur', async () => {
  const { resoudre } = resolveur();
  /** @type {Array<() => void>} */
  const ecouteurs = [];
  const img = { src: '', addEventListener: (/** @type {string} */ _t, /** @type {() => void} */ f) => ecouteurs.push(f) };
  poserImageAvecJeton(img, 'maps/tokens/goblin.webp', resoudre, { vignette: true });
  await jusqua(() => img.src !== '');
  const vignette = `${BASE}${attendu('goblin.webp')}.thumb.webp`;
  assert.equal(img.src, `${vignette}?t=jeton-1`);
  ecouteurs.forEach((f) => f());
  await jusqua(() => img.src.endsWith('jeton-2'));
  assert.equal(img.src, `${vignette}?t=jeton-2`, 'le nouvel essai garde la vignette');
  ecouteurs.forEach((f) => f());
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(img.src, `${vignette}?t=jeton-2`);
});
