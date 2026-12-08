// Lot L1 du catalogue externe (QUESTIONS-EN-ATTENTE I, PLAN-CATALOGUE-EXTERNE-2026-12-07).
// Test d'acceptation écrit avant le code.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  validateCatalog,
  loadCatalog,
  resolveCatalogUrls,
  validateCatalogSources,
} from '../js/import/catalog.js';
import { SITE_MANIFEST, estActifExterne } from '../scripts/build-site.mjs';

const PACK_URL = 'https://cartes.ethoril.party/p/9f2c/catalog.json';

function entree(extra = {}) {
  return {
    id: 'rt-pont-1',
    name: 'Pont du vaisseau',
    sourceUrl: 'a1/b2.webp',
    sceneUrl: 'a1/c3.scene.json',
    imageUrl: 'a1/b2.webp',
    thumbUrl: 'a1/b2.thumb.webp',
    levels: [
      { levelId: 'l1', name: 'Pont', thumbUrl: 'a1/b2.thumb.webp', gridType: 'square', source: 'image', updatedAt: 1 },
    ],
    sourceHash: 'sha256-abc',
    levelCount: 1,
    features: { walls: 0, portals: 0, lights: 0, bakedLighting: false },
    ...extra,
  };
}

test('L1-2 folder facultatif : chaîne acceptée, absence acceptée, autre type refusé', () => {
  assert.deepEqual(validateCatalog({ version: 1, maps: [entree({ folder: 'Vaisseau/Pont' })] }), []);
  assert.deepEqual(validateCatalog({ version: 1, maps: [entree()] }), []);
  assert.ok(validateCatalog({ version: 1, maps: [entree({ folder: 42 })] }).length > 0);
});

test('L1-3 URL validées par isPersistableAssetUrl', () => {
  for (const mauvaise of ['http://x.test/a.webp', 'javascript:alert(1)', '//x.test/a.webp', 'file:///c/a.webp']) {
    const errs = validateCatalog({ version: 1, maps: [entree({ imageUrl: mauvaise })] });
    assert.ok(errs.length > 0, `refus attendu pour ${mauvaise}`);
  }
  assert.deepEqual(
    validateCatalog({ version: 1, maps: [entree({ imageUrl: 'https://cartes.ethoril.party/a1/b2.webp' })] }),
    []
  );
  const errNiveau = validateCatalog({
    version: 1,
    maps: [entree({ levels: [{ ...entree().levels[0], thumbUrl: 'http://x.test/t.webp' }] })],
  });
  assert.ok(errNiveau.length > 0, 'thumbUrl d’étage en http refusé');
});

test('L1-4 pack externe : chemins relatifs résolus contre l’URL du catalogue, sans muter l’entrée', () => {
  const cat = { version: 1, maps: [entree({ folder: 'Vaisseau' })] };
  const avant = JSON.stringify(cat);
  const res = resolveCatalogUrls(cat, PACK_URL);
  assert.equal(JSON.stringify(cat), avant, 'catalogue d’entrée intact');
  const m = res.maps[0];
  assert.equal(m.imageUrl, 'https://cartes.ethoril.party/p/9f2c/a1/b2.webp');
  assert.equal(m.sceneUrl, 'https://cartes.ethoril.party/p/9f2c/a1/c3.scene.json');
  assert.equal(m.sourceUrl, 'https://cartes.ethoril.party/p/9f2c/a1/b2.webp');
  assert.equal(m.thumbUrl, 'https://cartes.ethoril.party/p/9f2c/a1/b2.thumb.webp');
  assert.equal(m.levels[0].thumbUrl, 'https://cartes.ethoril.party/p/9f2c/a1/b2.thumb.webp');
  // L1-5 (I-5) : le nom clair et le dossier ne viennent jamais du chemin.
  assert.equal(m.name, 'Pont du vaisseau');
  assert.equal(m.folder, 'Vaisseau');
  // Une URL déjà absolue reste telle quelle.
  const abs = resolveCatalogUrls({ version: 1, maps: [entree({ imageUrl: 'https://autre.test/x.webp' })] }, PACK_URL);
  assert.equal(abs.maps[0].imageUrl, 'https://autre.test/x.webp');
});

test('L1-4 catalogue local : chemins relatifs au site conservés tels quels', () => {
  const cat = { version: 1, maps: [entree({ imageUrl: 'maps/generated/x.webp', sceneUrl: 'maps/generated/x.scene.json' })] };
  const res = resolveCatalogUrls(cat, 'maps/catalog.json');
  assert.equal(res.maps[0].imageUrl, 'maps/generated/x.webp');
  assert.equal(res.maps[0].sceneUrl, 'maps/generated/x.scene.json');
});

// Régression du 08/12/2026, vue sur Pages : la page est servie en https, le catalogue local
// relatif devenait https une fois résolu contre la page, et ses chemins étaient résolus une
// seconde fois contre lui — `maps/maps/generated/…`, vignettes cassées. Les e2e ne le voyaient
// pas : servis en http, et leurs routes de vignettes acceptaient le chemin doublé.
test('L1-4 loadCatalog du catalogue local, page en https : chemins relatifs au site conservés', async () => {
  const fausseReponse = async () =>
    new Response(
      JSON.stringify({ version: 1, maps: [entree({ imageUrl: 'maps/generated/x.webp', sceneUrl: 'maps/generated/x.scene.json', thumbUrl: 'maps/generated/x.thumb.webp' })] }),
      { status: 200 }
    );
  const cat = await loadCatalog('maps/catalog.json', 'https://ethoril.github.io/rpg-map-display/gm.html', fausseReponse);
  assert.equal(cat.maps[0].thumbUrl, 'maps/generated/x.thumb.webp');
  assert.equal(cat.maps[0].imageUrl, 'maps/generated/x.webp');
  assert.equal(cat.maps[0].sceneUrl, 'maps/generated/x.scene.json');
});

test('L1-4 loadCatalog d’un pack https rend des URL absolues du pack', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ version: 1, maps: [entree()] }), { status: 200 });
  try {
    const cat = await loadCatalog(PACK_URL, 'https://ethoril.github.io/rpg-map-display/gm.html');
    assert.equal(cat.maps[0].imageUrl, 'https://cartes.ethoril.party/p/9f2c/a1/b2.webp');
  } finally {
    globalThis.fetch = original;
  }
});

test('L1-1 registre des packs : une entrée invalide est écartée, les autres restent', () => {
  const r = validateCatalogSources({
    version: 1,
    packs: [
      { id: 'local', name: 'Cartes du dépôt', catalogUrl: 'maps/catalog.json', kind: 'maps' },
      { id: 'rt', name: 'WH40K — Rogue Trader', catalogUrl: PACK_URL, kind: 'maps' },
      { id: 'mauvais', name: 'HTTP', catalogUrl: 'http://x.test/c.json', kind: 'maps' },
      { id: 'rt', name: 'Doublon', catalogUrl: PACK_URL, kind: 'maps' },
      { id: 'sans-nom', catalogUrl: PACK_URL, kind: 'maps' },
      { id: 'scenes', name: 'Scènes', catalogUrl: PACK_URL, kind: 'scenes' },
    ],
  });
  assert.deepEqual(r.packs.map((p) => p.id), ['local', 'rt']);
  assert.equal(r.errors.length, 4);
  for (const e of r.errors) assert.equal(typeof e, 'string');
});

test('L1-1 registre des packs : forme globale invalide', () => {
  assert.ok(validateCatalogSources(null).errors.length > 0);
  assert.ok(validateCatalogSources({ version: 1 }).errors.length > 0);
  assert.ok(validateCatalogSources({ version: 0, packs: [] }).errors.length > 0);
  assert.deepEqual(validateCatalogSources({ version: 1, packs: [] }).packs, []);
});

test('L1-1 le registre du dépôt est valide et déclare le pack local', () => {
  const brut = JSON.parse(fs.readFileSync(new URL('../maps/catalog-sources.json', import.meta.url), 'utf8'));
  const r = validateCatalogSources(brut);
  assert.deepEqual(r.errors, []);
  const local = r.packs.find((p) => p.id === 'local');
  assert.ok(local);
  assert.equal(local.catalogUrl, 'maps/catalog.json');
});

test('L1-6 publication : actifs externes reconnus, registre publié', () => {
  assert.equal(estActifExterne('https://cartes.ethoril.party/a/b.webp'), true);
  assert.equal(estActifExterne('//cartes.ethoril.party/a/b.webp'), true);
  assert.equal(estActifExterne('maps/generated/x.webp'), false);
  assert.equal(estActifExterne('maps/generated/https.webp'), false);
  assert.ok(JSON.stringify(SITE_MANIFEST).includes('maps/catalog-sources.json'));
});
