// @ts-check
// Lot L3 (QUESTIONS-EN-ATTENTE I-6) : le Worker des packs, hors réseau. Paire RSA générée ici,
// faux bucket, faux cache ; ni Cloudflare ni Google ne sont appelés.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createSign } from 'node:crypto';
import { traiterRequete, cleDeCache, EMETTEUR, PROJET_FIREBASE } from '../worker/cartes.mjs';

const HOTE = 'https://cartes.ethoril.party';
const MAINTENANT = Date.UTC(2026, 11, 7, 20, 0, 0);
const S = Math.floor(MAINTENANT / 1000);

/** @param {string} kid */
function paire(kid) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = /** @type {import('../worker/cartes.mjs').JwkRsa} */ ({ ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' });
  return { privateKey, jwk };
}

const BONNE = paire('cle-1');
const AUTRE = paire('cle-2');

/** @param {unknown} v */
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

/**
 * @param {Record<string, unknown>} [charge]
 * @param {{ kid?: string, cle?: import('node:crypto').KeyObject }} [opts]
 */
function jeton(charge = {}, opts = {}) {
  const entete = { alg: 'RS256', kid: opts.kid ?? 'cle-1', typ: 'JWT' };
  const corps = { iss: EMETTEUR, aud: PROJET_FIREBASE, sub: 'uid-mj', iat: S - 60, exp: S + 3000, ...charge };
  const donnees = `${b64(entete)}.${b64(corps)}`;
  const signature = createSign('RSA-SHA256').update(donnees).sign(opts.cle ?? BONNE.privateKey).toString('base64url');
  return `${donnees}.${signature}`;
}

const CONTENU = Buffer.from('0123456789abcdefghij'); // 20 octets

function fauxBucket() {
  /** @type {Map<string, Buffer>} */
  const objets = new Map([
    ['a1/b2.webp', CONTENU],
    ['p/rt/catalog.json', Buffer.from('{"version":1,"maps":[]}')],
  ]);
  const appels = { get: 0, head: 0 };
  /** @type {import('../worker/cartes.mjs').BucketR2} */
  const bucket = {
    async get(cle, options) {
      appels.get++;
      const donnees = objets.get(cle);
      if (!donnees) return null;
      const r = options?.range;
      const tranche = r ? donnees.subarray(r.offset, r.offset + r.length) : donnees;
      return { size: donnees.length, httpEtag: `"etag-${cle}"`, body: new Blob([new Uint8Array(tranche)]).stream() };
    },
    async head(cle) {
      appels.head++;
      const donnees = objets.get(cle);
      return donnees ? { size: donnees.length, httpEtag: `"etag-${cle}"` } : null;
    },
  };
  return { bucket, appels };
}

function fauxCache() {
  /** @type {Map<string, Response>} */
  const entrees = new Map();
  /** @type {string[]} */
  const cles = [];
  /** @type {import('../worker/cartes.mjs').CacheCartes} */
  const cache = {
    async match(cle) {
      cles.push(cle.url);
      return entrees.get(cle.url)?.clone();
    },
    async put(cle, reponse) {
      cles.push(cle.url);
      entrees.set(cle.url, reponse);
    },
  };
  return { cache, cles, entrees };
}

/**
 * @param {{ cache?: import('../worker/cartes.mjs').CacheCartes|null, uids?: string }} [opts]
 */
function monter(opts = {}) {
  const { bucket, appels } = fauxBucket();
  const env = {
    BUCKET: bucket,
    UID_AUTORISES: opts.uids ?? 'uid-tablette, uid-mj',
    ORIGINES: 'https://ethoril.github.io,http://127.0.0.1:4173',
  };
  /** @type {import('../worker/cartes.mjs').DepsCartes} */
  const deps = {
    clesPubliques: async () => [BONNE.jwk],
    maintenant: () => MAINTENANT,
    cache: opts.cache ?? null,
  };
  /**
   * @param {string} chemin
   * @param {RequestInit} [init]
   */
  const appeler = (chemin, init) => traiterRequete(new Request(`${HOTE}${chemin}`, init), env, deps);
  return { appeler, appels };
}

/** @param {string} chemin @param {string} t */
const avec = (chemin, t) => `${chemin}?t=${encodeURIComponent(t)}`;

test('W-1 jeton valide et uid autorisé → 200 et le corps', async () => {
  const { appeler } = monter();
  const r = await appeler(avec('/a1/b2.webp', jeton()), { headers: { Origin: 'https://ethoril.github.io' } });
  assert.equal(r.status, 200);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), CONTENU);
  assert.equal(r.headers.get('Content-Type'), 'image/webp');
  assert.equal(r.headers.get('Cache-Control'), 'public, max-age=604800');
  assert.equal(r.headers.get('ETag'), '"etag-a1/b2.webp"');
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://ethoril.github.io');
});

test('W-2 un .json est servi en no-cache', async () => {
  const { appeler } = monter();
  const r = await appeler(avec('/p/rt/catalog.json', jeton()));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Cache-Control'), 'no-cache');
});

test('W-3 uid hors liste blanche → 403, rien lu du bucket', async () => {
  const { appeler, appels } = monter();
  const r = await appeler(avec('/a1/b2.webp', jeton({ sub: 'uid-inconnu' })));
  assert.equal(r.status, 403);
  assert.equal(appels.get + appels.head, 0);
  assert.doesNotMatch(await r.text(), /uid|liste/i);
});

test('W-4 liste blanche vide → 403 pour tous', async () => {
  const { appeler } = monter({ uids: '' });
  assert.equal((await appeler(avec('/a1/b2.webp', jeton()))).status, 403);
});

/** @type {Array<[string, () => string]>} */
const REFUS = [
  ['signature d’une autre clé', () => jeton({}, { cle: AUTRE.privateKey })],
  ['kid inconnu', () => jeton({}, { kid: 'cle-2', cle: AUTRE.privateKey })],
  ['aud d’un autre projet', () => jeton({ aud: 'autre-projet' })],
  ['iss d’un autre projet', () => jeton({ iss: 'https://securetoken.google.com/autre-projet' })],
  ['expiré', () => jeton({ exp: S - 1, iat: S - 3700 })],
  ['iat dans le futur au-delà de la tolérance', () => jeton({ iat: S + 301 })],
  ['sub vide', () => jeton({ sub: '' })],
  ['mal formé', () => 'pas.un.jeton'],
  ['charge altérée après signature', () => {
    const [h, , s] = jeton().split('.');
    return `${h}.${b64({ iss: EMETTEUR, aud: PROJET_FIREBASE, sub: 'uid-mj', iat: S, exp: S + 99999 })}.${s}`;
  }],
];

for (const [cas, fabriquer] of REFUS) {
  test(`W-5 ${cas} → 401, rien lu du bucket, corps muet`, async () => {
    const { appeler, appels } = monter();
    const r = await appeler(avec('/a1/b2.webp', fabriquer()));
    assert.equal(r.status, 401);
    assert.equal(appels.get + appels.head, 0);
    assert.equal(await r.text(), 'Non autorisé.');
  });
}

test('W-5 iat juste dans la tolérance (5 min) → accepté', async () => {
  const { appeler } = monter();
  assert.equal((await appeler(avec('/a1/b2.webp', jeton({ iat: S + 299 })))).status, 200);
});

test('W-6 sans jeton → 401', async () => {
  const { appeler, appels } = monter();
  const r = await appeler('/a1/b2.webp');
  assert.equal(r.status, 401);
  assert.equal(appels.get + appels.head, 0);
});

test('W-7 objet absent → 404 ; racine et dossier → 404 (pas de listing)', async () => {
  const { appeler } = monter();
  assert.equal((await appeler(avec('/inconnu.webp', jeton()))).status, 404);
  assert.equal((await appeler(avec('/', jeton()))).status, 404);
  assert.equal((await appeler(avec('/a1/', jeton()))).status, 404);
});

test('W-8 Range → 206 avec Content-Range, et la tranche demandée', async () => {
  const { appeler } = monter();
  const r = await appeler(avec('/a1/b2.webp', jeton()), {
    headers: { Range: 'bytes=5-9', Origin: 'https://ethoril.github.io' },
  });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('Content-Range'), 'bytes 5-9/20');
  assert.equal(r.headers.get('Content-Length'), '5');
  assert.equal(Buffer.from(await r.arrayBuffer()).toString(), '56789');
  assert.match(r.headers.get('Access-Control-Expose-Headers') ?? '', /Content-Range/);

  const fin = await appeler(avec('/a1/b2.webp', jeton()), { headers: { Range: 'bytes=-3' } });
  assert.equal(fin.status, 206);
  assert.equal(fin.headers.get('Content-Range'), 'bytes 17-19/20');
  const hors = await appeler(avec('/a1/b2.webp', jeton()), { headers: { Range: 'bytes=40-' } });
  assert.equal(hors.status, 416);
  assert.equal(hors.headers.get('Content-Range'), 'bytes */20');
});

test('W-8 Range sans jeton → 401', async () => {
  const { appeler, appels } = monter();
  const r = await appeler('/a1/b2.webp', { headers: { Range: 'bytes=0-1' } });
  assert.equal(r.status, 401);
  assert.equal(appels.get + appels.head, 0);
});

test('W-9 OPTIONS d’une origine autorisée → en-têtes CORS ; d’une autre → aucun', async () => {
  const { appeler } = monter();
  const ok = await appeler('/a1/b2.webp', {
    method: 'OPTIONS',
    headers: { Origin: 'http://127.0.0.1:4173', 'Access-Control-Request-Method': 'GET' },
  });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'http://127.0.0.1:4173');
  assert.match(ok.headers.get('Access-Control-Allow-Methods') ?? '', /GET/);
  assert.equal(ok.headers.get('Access-Control-Expose-Headers'), 'Content-Length, Content-Range, ETag');

  const ko = await appeler('/a1/b2.webp', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
  assert.equal(ko.headers.get('Access-Control-Allow-Origin'), null);
  const koGet = await appeler(avec('/a1/b2.webp', jeton()), { headers: { Origin: 'https://evil.example' } });
  assert.equal(koGet.headers.get('Access-Control-Allow-Origin'), null);
});

test('W-9 un refus 401 porte les en-têtes CORS de l’origine autorisée (l’appli doit lire le statut)', async () => {
  const { appeler } = monter();
  const r = await appeler('/a1/b2.webp', { headers: { Origin: 'https://ethoril.github.io' } });
  assert.equal(r.status, 401);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://ethoril.github.io');
});

test('W-10 robots.txt sans jeton → 200 Disallow: /', async () => {
  const { appeler } = monter();
  const r = await appeler('/robots.txt');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Disallow: \//);
});

test('W-11 POST → 405', async () => {
  const { appeler } = monter();
  const r = await appeler(avec('/a1/b2.webp', jeton()), { method: 'POST', body: 'x' });
  assert.equal(r.status, 405);
  assert.match(r.headers.get('Allow') ?? '', /GET/);
});

test('W-12 HEAD → en-têtes sans corps', async () => {
  const { appeler } = monter();
  const r = await appeler(avec('/a1/b2.webp', jeton()), { method: 'HEAD' });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Content-Length'), '20');
  assert.equal((await r.arrayBuffer()).byteLength, 0);
});

test('W-13 deux jetons différents → même clé de cache, sans t ; second servi depuis le cache', async () => {
  const { cache, cles } = fauxCache();
  const { appeler, appels } = monter({ cache });
  const t1 = jeton({ sub: 'uid-mj' });
  const t2 = jeton({ sub: 'uid-tablette' });
  assert.notEqual(t1, t2);

  const r1 = await appeler(avec('/a1/b2.webp', t1), { headers: { Origin: 'https://ethoril.github.io' } });
  const r2 = await appeler(avec('/a1/b2.webp', t2), { headers: { Origin: 'http://127.0.0.1:4173' } });
  assert.equal(r1.status, 200);
  assert.equal(r2.status, 200);
  assert.deepEqual(Buffer.from(await r2.arrayBuffer()), CONTENU);
  assert.equal(appels.get, 1, 'la seconde requête vient du cache');
  assert.ok(cles.length >= 2);
  assert.deepEqual([...new Set(cles)], [`${HOTE}/a1/b2.webp`]);
  // Les en-têtes CORS sont ceux de la requête, jamais ceux mis en cache.
  assert.equal(r2.headers.get('Access-Control-Allow-Origin'), 'http://127.0.0.1:4173');

  const direct = cleDeCache(new Request(`${HOTE}/a1/b2.webp?t=abc&v=2`));
  assert.equal(direct.url, `${HOTE}/a1/b2.webp?v=2`);
});

test('W-14 une entrée en cache ne contourne jamais la vérification du jeton', async () => {
  const { cache } = fauxCache();
  const { appeler } = monter({ cache });
  assert.equal((await appeler(avec('/a1/b2.webp', jeton()))).status, 200);
  assert.equal((await appeler('/a1/b2.webp')).status, 401);
  assert.equal((await appeler(avec('/a1/b2.webp', jeton({}, { cle: AUTRE.privateKey })))).status, 401);
  assert.equal((await appeler(avec('/a1/b2.webp', jeton({ sub: 'uid-inconnu' })))).status, 403);
});

// ─── I-7 : comptes de l'outil MJ (autre projet Firebase), vignettes de la bibliothèque de pions ──

test('W-I7 jeton de l’outil MJ : accepté seulement si son uid est inscrit préfixé du projet', async () => {
  const OUTIL = 'outil-mj-warhammer';
  const outil = (/** @type {Record<string, unknown>} */ charge = {}) =>
    jeton({ iss: `https://securetoken.google.com/${OUTIL}`, aud: OUTIL, sub: 'uid-outil', ...charge });
  // Inscrit préfixé : 200.
  let { appeler } = monter({ uids: `uid-mj, ${OUTIL}:uid-outil` });
  assert.equal((await appeler(avec('/a1/b2.webp', outil()))).status, 200);
  // Inscrit SANS préfixe : un uid de l'outil n'ouvre pas l'accès au titre de la carte.
  ({ appeler } = monter({ uids: 'uid-mj, uid-outil' }));
  assert.equal((await appeler(avec('/a1/b2.webp', outil()))).status, 403);
  // Un uid de la carte inscrit nu ne vaut pas pour l'outil, et inversement.
  ({ appeler } = monter({ uids: `${OUTIL}:uid-mj` }));
  assert.equal((await appeler(avec('/a1/b2.webp', jeton({ sub: 'uid-mj' })))).status, 403);
  // Émetteur d'un projet, audience de l'autre : refusé.
  ({ appeler } = monter({ uids: `uid-mj, ${OUTIL}:uid-outil` }));
  assert.equal((await appeler(avec('/a1/b2.webp', outil({ iss: EMETTEUR })))).status, 401);
  // Projet inconnu, même cohérent : refusé.
  assert.equal(
    (await appeler(avec('/a1/b2.webp', outil({ aud: 'autre', iss: 'https://securetoken.google.com/autre' })))).status,
    401
  );
});
