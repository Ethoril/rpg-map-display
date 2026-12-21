// @ts-check
// Lot L3 (QUESTIONS-EN-ATTENTE I-6) : jeton des packs externes ajouté AU CHARGEMENT, aux seules
// URL des packs déclarés, avec un seul nouvel essai à jeton frais. Hors réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  originesDesPacks,
  urlAvecJeton,
  creerResolveurUrl,
  fetchAvecJeton,
  PARAMETRE_JETON,
} from '../js/core/accesPacks.js';
import { creerResolveurDePage } from '../js/app/session.js';
import { BackgroundLayer } from '../js/render/layers/background.js';
import { VideoBackdrop } from '../js/render/videoBackdrop.js';

const HOTE = 'https://cartes.ethoril.party';
const SOURCES = {
  version: 1,
  packs: [
    { id: 'local', name: 'Cartes du dépôt', catalogUrl: 'maps/catalog.json', kind: 'maps' },
    { id: 'rt', name: 'Rogue Trader', catalogUrl: `${HOTE}/p/rt/catalog.json`, kind: 'maps' },
  ],
};

const attendre = () => new Promise((r) => setTimeout(r, 0));

/**
 * Résolveur de test : jeton `jeton-N`, N croissant à chaque demande ; trace de `frais`.
 * @param {{ sansUtilisateur?: boolean }} [opts]
 */
function resolveur(opts = {}) {
  /** @type {boolean[]} */
  const demandes = [];
  const resoudre = creerResolveurUrl({
    origines: async () => originesDesPacks(SOURCES.packs),
    jeton: async (frais) => {
      demandes.push(frais);
      return opts.sansUtilisateur ? null : `jeton-${demandes.length}`;
    },
  });
  return { resoudre, demandes };
}

// ─── Filtre d'origine ────────────────────────────────────────────────────────────────────────

test('A-1 origines : seuls les catalogues https des packs externes en donnent une', () => {
  assert.deepEqual(originesDesPacks(SOURCES.packs), [HOTE]);
  assert.deepEqual(originesDesPacks([{ catalogUrl: 'http://cartes.ethoril.party/c.json' }]), []);
});

test('A-2 URL d’un pack → jeton ajouté au chargement', async () => {
  const { resoudre } = resolveur();
  const url = `${HOTE}/a1/b2.webp`;
  const resolu = await resoudre(url);
  const lu = new URL(resolu);
  assert.equal(lu.origin + lu.pathname, url);
  assert.equal(lu.searchParams.get(PARAMETRE_JETON), 'jeton-1');
});

test('A-3 URL du dépôt, d’un pion, d’un autre hôte → inchangée (et sans jeton demandé)', async () => {
  const { resoudre, demandes } = resolveur();
  for (const url of [
    'maps/generated/manoir.webp',
    'maps/tokens/orc.webp',
    'https://ethoril.github.io/rpg-map-display/maps/generated/manoir.webp',
    'https://exemple.org/a1/b2.webp',
    'https://cartes.ethoril.party.exemple.org/a1/b2.webp',
    'http://cartes.ethoril.party/a1/b2.webp',
    'data:image/png;base64,AAAA',
  ]) {
    assert.equal(await resoudre(url), url, url);
  }
  // Une URL du dépôt reste résolue en SYNCHRONE : rien ne change pour les cartes locales.
  assert.equal(resoudre('maps/generated/manoir.webp'), 'maps/generated/manoir.webp');
  assert.deepEqual(demandes, []);
});

test('A-4 sans utilisateur connecté, l’URL du pack part nue', async () => {
  const { resoudre } = resolveur({ sansUtilisateur: true });
  assert.equal(await resoudre(`${HOTE}/a1/b2.webp`), `${HOTE}/a1/b2.webp`);
  assert.equal(urlAvecJeton(`${HOTE}/x.webp`, [HOTE], null), `${HOTE}/x.webp`);
});

test('A-5 résolveur de page : registre lu par le dépôt, jeton du transport', async () => {
  /** @type {Array<boolean|undefined>} */
  const forces = [];
  const transport = /** @type {any} */ ({
    /** @param {boolean} [forcer] */
    async getAccessToken(forcer) {
      forces.push(forcer);
      return 'jeton-page';
    },
  });
  /** @type {string[]} */
  const lus = [];
  const resoudre = creerResolveurDePage(Promise.resolve(transport), {
    fetchImpl: /** @type {typeof fetch} */ (async (url) => {
      lus.push(String(url));
      return new Response(JSON.stringify(SOURCES), { status: 200 });
    }),
  });
  assert.equal(await resoudre(`${HOTE}/a.webp`), `${HOTE}/a.webp?t=jeton-page`);
  assert.equal(await resoudre(`${HOTE}/b.webp`, { frais: true }), `${HOTE}/b.webp?t=jeton-page`);
  assert.equal(await resoudre('https://exemple.org/a.webp'), 'https://exemple.org/a.webp');
  assert.deepEqual(lus, ['maps/catalog-sources.json'], 'registre lu une seule fois');
  assert.deepEqual(forces, [false, true]);
});

/**
 * Page dont le registre échoue au premier essai (`panne`), puis répond.
 * @param {() => Response} panne Rend la réponse en échec, ou lève.
 */
function pageAvecPanne(panne) {
  let lectures = 0;
  const resoudre = creerResolveurDePage(Promise.resolve(/** @type {any} */ ({ getAccessToken: async () => 'jp' })), {
    fetchImpl: /** @type {typeof fetch} */ (async () => {
      lectures++;
      return lectures === 1 ? panne() : new Response(JSON.stringify(SOURCES), { status: 200 });
    }),
  });
  return { resoudre, lectures: () => lectures };
}

/** @type {Array<[string, () => Response]>} */
const PANNES = [
  ['réseau coupé', () => { throw new TypeError('Failed to fetch'); }],
  ['503', () => new Response('', { status: 503 })],
  ['JSON illisible', () => new Response('<html>', { status: 200 })],
];

for (const [nom, panne] of PANNES) {
  test(`A-5 bis (C1-5a) registre en échec (${nom}) : l’échec n’est pas gardé, la demande suivante relit`, async () => {
    const { resoudre, lectures } = pageAvecPanne(panne);
    // Deux demandes simultanées partagent la lecture en échec : pas de rafale.
    assert.deepEqual(await Promise.all([resoudre(`${HOTE}/a.webp`), resoudre(`${HOTE}/b.webp`)]), [
      `${HOTE}/a.webp`,
      `${HOTE}/b.webp`,
    ]);
    assert.equal(lectures(), 1);
    assert.equal(await resoudre(`${HOTE}/a.webp`), `${HOTE}/a.webp?t=jp`);
    // La réussite, elle, est gardée.
    assert.equal(await resoudre(`${HOTE}/b.webp`), `${HOTE}/b.webp?t=jp`);
    assert.equal(lectures(), 2);
  });
}

// ─── fetch : un seul nouvel essai sur 401 ────────────────────────────────────────────────────

/** @param {number[]} statuts */
function fauxFetch(statuts) {
  /** @type {string[]} */
  const appels = [];
  const impl = /** @type {typeof fetch} */ (async (url) => {
    appels.push(String(url));
    return new Response('', { status: statuts[Math.min(appels.length - 1, statuts.length - 1)] });
  });
  return { impl, appels };
}

test('A-6 fetch : 401 puis succès après un seul nouvel essai, jeton forcé frais', async () => {
  const { resoudre, demandes } = resolveur();
  const { impl, appels } = fauxFetch([401, 200]);
  const r = await fetchAvecJeton(`${HOTE}/p/rt/catalog.json`, resoudre, undefined, impl);
  assert.equal(r.status, 200);
  assert.deepEqual(appels, [`${HOTE}/p/rt/catalog.json?t=jeton-1`, `${HOTE}/p/rt/catalog.json?t=jeton-2`]);
  assert.deepEqual(demandes, [false, true]);
});

test('A-7 fetch : 401 deux fois → pas de troisième essai', async () => {
  const { resoudre } = resolveur();
  const { impl, appels } = fauxFetch([401, 401, 200]);
  const r = await fetchAvecJeton(`${HOTE}/p/rt/catalog.json`, resoudre, undefined, impl);
  assert.equal(r.status, 401);
  assert.equal(appels.length, 2);
});

test('A-8 fetch : 401 d’une URL hors pack → aucun nouvel essai ; 404 d’un pack → aucun non plus', async () => {
  const { resoudre } = resolveur();
  const hors = fauxFetch([401, 200]);
  assert.equal((await fetchAvecJeton('maps/catalog.json', resoudre, undefined, hors.impl)).status, 401);
  assert.equal(hors.appels.length, 1);
  const absent = fauxFetch([404, 200]);
  assert.equal((await fetchAvecJeton(`${HOTE}/x.json`, resoudre, undefined, absent.impl)).status, 404);
  assert.equal(absent.appels.length, 1);
});

// ─── Couche de fond : image et vignette G-2 ──────────────────────────────────────────────────

function imageFactice() {
  /** @type {string[]} */
  const sources = [];
  const image = {
    naturalWidth: 100,
    naturalHeight: 100,
    width: 100,
    height: 100,
    /** @type {any} */ onload: null,
    /** @type {any} */ onerror: null,
    get src() {
      return sources.at(-1) ?? '';
    },
    set src(v) {
      sources.push(v);
    },
  };
  return { image, sources };
}

/** @param {(url: string, options?: { frais?: boolean }) => string|Promise<string>} resolveUrl */
function couche(resolveUrl) {
  /** @type {ReturnType<typeof imageFactice>[]} */
  const images = [];
  const layer = new BackgroundLayer({
    resolveUrl,
    imageFactory: () => {
      const f = imageFactice();
      images.push(f);
      return /** @type {any} */ (f.image);
    },
  });
  return { layer, images };
}

test('A-9 fond d’un pack : jeton sur la source, URL nue comme URL courante', async () => {
  const { resoudre } = resolveur();
  const { layer, images } = couche(resoudre);
  const url = `${HOTE}/fond-a9.webp`;
  const fin = layer.load(url);
  await attendre();
  assert.deepEqual(images[0].sources, [`${url}?t=jeton-1`]);
  assert.equal(layer.currentUrl, url);
  images[0].image.onload();
  await fin;
  assert.equal(layer.status, 'ready');
});

test('A-10 fond d’un pack : refus puis succès après un seul nouvel essai à jeton frais', async () => {
  const { resoudre, demandes } = resolveur();
  const { layer, images } = couche(resoudre);
  const url = `${HOTE}/fond-a10.webp`;
  const fin = layer.load(url);
  await attendre();
  images[0].image.onerror(new Error('401'));
  await attendre();
  assert.deepEqual(images[0].sources, [`${url}?t=jeton-1`, `${url}?t=jeton-2`]);
  assert.deepEqual(demandes, [false, true]);
  images[0].image.onload();
  await fin;
  assert.equal(layer.status, 'ready');
});

test('A-11 fond d’un pack : deux refus → erreur, pas de troisième essai', async () => {
  const { resoudre } = resolveur();
  const { layer, images } = couche(resoudre);
  const url = `${HOTE}/fond-a11.webp`;
  const fin = layer.load(url);
  await attendre();
  images[0].image.onerror(new Error('401'));
  await attendre();
  images[0].image.onerror(new Error('401'));
  await attendre();
  // Compté AVANT d'attendre la fin : un troisième essai laisserait la promesse en suspens.
  assert.equal(images[0].sources.length, 2);
  await fin;
  assert.equal(layer.status, 'error');
});

test('A-12 fond du dépôt : source inchangée, posée en synchrone, aucun nouvel essai sur erreur', async () => {
  const { resoudre, demandes } = resolveur();
  const { layer, images } = couche(resoudre);
  const fin = layer.load('maps/generated/a12.webp');
  assert.deepEqual(images[0].sources, ['maps/generated/a12.webp']);
  images[0].image.onerror(new Error('404'));
  await fin;
  assert.equal(images[0].sources.length, 1);
  assert.equal(layer.status, 'error');
  assert.deepEqual(demandes, []);
});

test('A-13 vignette G-2 d’un pack : jeton, un seul nouvel essai', async () => {
  const { resoudre } = resolveur();
  const { layer, images } = couche(resoudre);
  const url = `${HOTE}/fond-a13.thumb.webp`;
  layer.loadPreview(url);
  await attendre();
  assert.deepEqual(images[0].sources, [`${url}?t=jeton-1`]);
  images[0].image.onerror();
  await attendre();
  images[0].image.onerror();
  await attendre();
  assert.deepEqual(images[0].sources, [`${url}?t=jeton-1`, `${url}?t=jeton-2`]);
  assert.equal(layer.previewStatus, 'error');
  assert.equal(layer.previewUrl, url);
});

// ─── Fond animé ──────────────────────────────────────────────────────────────────────────────

function videoFactice() {
  /** @type {Record<string, Array<() => void>>} */
  const ecouteurs = {};
  /** @type {string[]} */
  const sources = [];
  const video = {
    style: /** @type {Record<string, string>} */ ({}),
    duration: 0,
    currentTime: 0,
    get src() {
      return sources.at(-1) ?? '';
    },
    set src(v) {
      sources.push(v);
    },
    /** @param {string} type @param {() => void} fn */
    addEventListener(type, fn) {
      (ecouteurs[type] ??= []).push(fn);
    },
    /** @param {string} type */
    emit(type) {
      for (const fn of ecouteurs[type] ?? []) fn();
    },
    setAttribute() {},
    removeAttribute() {},
    load() {},
    play() {
      return Promise.resolve();
    },
  };
  return { video, sources };
}

/** @param {(url: string, options?: { frais?: boolean }) => string|Promise<string>} resolveUrl */
function fondAnime(resolveUrl) {
  const f = videoFactice();
  const backdrop = new VideoBackdrop({
    resolveUrl,
    documentRef: /** @type {any} */ ({ createElement: () => f.video }),
    setTimer: () => 0,
    clearTimer: () => {},
  });
  backdrop.attach(/** @type {any} */ ({ insertBefore() {}, firstChild: null }), /** @type {any} */ ({}));
  return { backdrop, ...f };
}

test('A-14 fond animé d’un pack : jeton, un nouvel essai, puis repli sur l’affiche', async () => {
  const { resoudre } = resolveur();
  const { backdrop, video, sources } = fondAnime(resoudre);
  const url = `${HOTE}/fond.webm`;
  backdrop.sync({ videoUrl: url });
  await attendre();
  assert.deepEqual(sources, [`${url}?t=jeton-1`]);
  assert.equal(backdrop.currentUrl, url);
  video.emit('error');
  await attendre();
  assert.deepEqual(sources, [`${url}?t=jeton-1`, `${url}?t=jeton-2`]);
  assert.equal(backdrop.failed, false);
  video.emit('error');
  await attendre();
  assert.equal(sources.length, 2);
  assert.equal(backdrop.failed, true);
});

test('A-15 fond animé : après un chargement réussi, un refus ultérieur a de nouveau droit à un essai', async () => {
  const { resoudre } = resolveur();
  const { backdrop, video, sources } = fondAnime(resoudre);
  const url = `${HOTE}/fond-long.webm`;
  backdrop.sync({ videoUrl: url });
  await attendre();
  video.emit('error');
  await attendre();
  video.emit('loadeddata');
  video.emit('error'); // une heure plus tard, requête de plage sur un jeton expiré
  await attendre();
  assert.equal(sources.length, 3);
  assert.equal(backdrop.failed, false);
});

test('A-16 fond animé du dépôt : source inchangée et sans nouvel essai', () => {
  const { resoudre } = resolveur();
  const { backdrop, video, sources } = fondAnime(resoudre);
  backdrop.sync({ videoUrl: 'maps/generated/a16.webm' });
  assert.deepEqual(sources, ['maps/generated/a16.webm']);
  video.emit('error');
  assert.equal(sources.length, 1);
  assert.equal(backdrop.failed, true);
});
