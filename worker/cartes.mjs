// @ts-check
/**
 * Worker Cloudflare devant le bucket R2 des packs de cartes (QUESTIONS-EN-ATTENTE I-6).
 *
 * Il sert `cartes.ethoril.party` : chaque fichier n'est rendu qu'à un poste **connecté** avec un
 * compte de la **liste blanche**. Le jeton Firebase (ID token) arrive dans le paramètre d'URL `t`,
 * parce que `<img>` et `<video>` n'envoient aucun en-tête ; l'URL persistée par l'application reste
 * nue, le jeton n'est ajouté qu'au chargement (`js/core/accesPacks.js`).
 *
 * Ordre de traitement, et il compte :
 *   1. pré-vol `OPTIONS` (sans jeton, le navigateur n'en envoie pas) ;
 *   2. méthode : `GET` et `HEAD` seuls, 405 sinon ;
 *   3. `robots.txt` sans jeton (`Disallow: /`) ;
 *   4. jeton : 401 s'il manque ou ne se vérifie pas (signature RS256, `kid`, `iss`, `aud`, `exp`,
 *      `iat`, `sub`) ;
 *   5. liste blanche : 403 si l'`uid` n'y est pas ;
 *   6. seulement ensuite le cache Cloudflare, puis le bucket. ⛔ Une réponse en cache ne court-
 *      circuite JAMAIS la vérification : elle n'est consultée qu'après les étapes 4 et 5.
 * La clé de cache est l'URL **sans `t`** : deux postes, deux jetons, une seule entrée.
 *
 * Hors du site publié (`scripts/build-site.mjs` procède par liste blanche) et sans dépendance :
 * WebCrypto seul, ni `jose` ni SDK Cloudflare.
 *
 * ─── Déploiement, par le mainteneur (rien n'est déployé depuis le dépôt) ─────────────────────
 *
 *  1. Tableau de bord Cloudflare › Workers & Pages › Créer › Worker « cartes » ; coller ce fichier
 *     comme module (ou `wrangler deploy worker/cartes.mjs` avec `main = "worker/cartes.mjs"`).
 *  2. Réglages du Worker › Liaisons › R2 : variable **`BUCKET`** → le bucket des packs.
 *  3. Réglages › Variables (type texte, ou secret pour la liste blanche) :
 *       - **`UID_AUTORISES`** : uid Firebase autorisés, séparés par des virgules ; un compte de
 *         l'outil MJ s'écrit `outil-mj-warhammer:<uid>` (I-7) (console Firebase ›
 *         Authentication › Utilisateurs : le poste MJ et la tablette). ⛔ Jamais dans le dépôt.
 *       - **`ORIGINES`** : `https://ethoril.github.io` en production ; ajouter
 *         `http://127.0.0.1:4173,http://localhost:4173` pour essayer depuis le poste.
 *  4. Bucket R2 › Réglages : **retirer le domaine personnalisé** `cartes.ethoril.party` et
 *     **désactiver l'accès `r2.dev`** — sinon le Worker se contourne (I-6).
 *  5. Worker › Réglages › Domaines et routes : ajouter le **domaine personnalisé**
 *     `cartes.ethoril.party` (le DNS est créé par Cloudflare).
 *  6. Vérifier : `https://cartes.ethoril.party/robots.txt` répond ; un fichier du pack sans `?t=`
 *     répond 401 ; depuis la vue MJ connectée, la bibliothèque affiche le pack.
 *  La limite de débit (I-6) se règle dans Sécurité › WAF › Règles de limitation, pas ici.
 */

/** Projet Firebase de la carte : ses uid s'inscrivent tels quels dans `UID_AUTORISES`. */
export const PROJET_FIREBASE = 'rpg-map-display';
/** Émetteur attendu des jetons du projet. */
export const EMETTEUR = `https://securetoken.google.com/${PROJET_FIREBASE}`;
/**
 * Projet Firebase de l'outil MJ (I-7, choix du 08/12/2026) : il affiche les vignettes de la
 * bibliothèque de pions. Ses uid s'inscrivent **préfixés** dans `UID_AUTORISES`
 * (`outil-mj-warhammer:<uid>`) : un compte d'un projet n'ouvre jamais l'accès au titre de l'autre.
 */
export const PROJET_OUTIL_MJ = 'outil-mj-warhammer';
/** Projets dont les jetons sont acceptés. */
export const PROJETS_ACCEPTES = Object.freeze([PROJET_FIREBASE, PROJET_OUTIL_MJ]);
/** Clés publiques de Google pour les jetons Firebase, au format JWK. */
export const URL_CLES_GOOGLE =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
/** Paramètre d'URL qui porte le jeton — le même que `js/core/accesPacks.js`. */
export const PARAMETRE_JETON = 't';
/** Tolérance d'horloge sur `iat`, en secondes. */
export const TOLERANCE_HORLOGE_S = 300;
/** `Cache-Control` des médias (images, vidéos) : une semaine. */
export const CACHE_MEDIAS = 'public, max-age=604800';
/** `Cache-Control` des `.json` (catalogues, scènes) : toujours revalidés. */
export const CACHE_JSON = 'no-cache';

const ROBOTS = 'User-agent: *\nDisallow: /\n';

/**
 * @typedef {{ kid?: string, kty?: string, n?: string, e?: string, alg?: string }} JwkRsa
 * @typedef {{ offset: number, length: number }} PlageR2
 * @typedef {{
 *   size: number,
 *   httpEtag?: string,
 *   httpMetadata?: { contentType?: string },
 *   body?: ReadableStream<Uint8Array>|null
 * }} ObjetR2
 * @typedef {{
 *   get: (cle: string, options?: { range?: PlageR2 }) => Promise<ObjetR2|null>,
 *   head: (cle: string) => Promise<ObjetR2|null>
 * }} BucketR2 Le sous-ensemble de l'API R2 dont le Worker se sert.
 * @typedef {{ BUCKET: BucketR2, UID_AUTORISES?: string, ORIGINES?: string }} EnvCartes
 * @typedef {{
 *   match: (cle: Request) => Promise<Response|undefined>,
 *   put: (cle: Request, reponse: Response) => Promise<void>
 * }} CacheCartes Le sous-ensemble de `caches.default` dont le Worker se sert.
 * @typedef {{
 *   clesPubliques: () => Promise<JwkRsa[]>,
 *   maintenant: () => number,
 *   cache?: CacheCartes|null,
 *   differer?: (travail: Promise<unknown>) => void
 * }} DepsCartes `maintenant` en millisecondes ; `differer` reçoit les écritures de cache
 *   (`ctx.waitUntil` en production).
 */

// ─── Utilitaires ─────────────────────────────────────────────────────────────────────────────

/** @param {string|undefined} brut @returns {string[]} */
function liste(brut) {
  return (brut ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

/** @param {string} b64url @returns {Uint8Array<ArrayBuffer>} */
function octets(b64url) {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const binaire = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const sortie = new Uint8Array(binaire.length);
  for (let i = 0; i < binaire.length; i++) sortie[i] = binaire.charCodeAt(i);
  return sortie;
}

/** @param {string} b64url @returns {any} */
function jsonDe(b64url) {
  return JSON.parse(new TextDecoder().decode(octets(b64url)));
}

/** @type {WeakMap<JwkRsa, Promise<CryptoKey>>} */
const clesImportees = new WeakMap();

/** @param {JwkRsa} jwk @returns {Promise<CryptoKey>} */
function importer(jwk) {
  let cle = clesImportees.get(jwk);
  if (!cle) {
    cle = crypto.subtle.importKey(
      'jwk',
      { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    clesImportees.set(jwk, cle);
  }
  return cle;
}

/**
 * Vérifie un ID token Firebase et rend son identifiant de liste blanche — l'`uid` pour le projet
 * de la carte, `<projet>:<uid>` pour l'outil MJ —, ou `null` au moindre écart. Aucune raison
 * n'est rendue : le corps des réponses de refus ne doit rien apprendre à l'appelant.
 *
 * @param {string} jeton
 * @param {JwkRsa[]} cles
 * @param {number} maintenantMs
 * @returns {Promise<string|null>}
 */
export async function verifierJeton(jeton, cles, maintenantMs) {
  try {
    const parties = jeton.split('.');
    if (parties.length !== 3 || parties.some((p) => p === '' || /[^A-Za-z0-9_-]/.test(p))) return null;
    const [h, p, s] = parties;
    const entete = jsonDe(h);
    if (!entete || entete.alg !== 'RS256' || typeof entete.kid !== 'string') return null;
    const jwk = cles.find((c) => c.kid === entete.kid);
    if (!jwk || jwk.kty !== 'RSA' || typeof jwk.n !== 'string' || typeof jwk.e !== 'string') return null;

    const valide = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      await importer(jwk),
      octets(s),
      new TextEncoder().encode(`${h}.${p}`)
    );
    if (!valide) return null;

    const charge = jsonDe(p);
    if (!charge || typeof charge !== 'object') return null;
    const maintenant = maintenantMs / 1000;
    if (typeof charge.aud !== 'string' || !PROJETS_ACCEPTES.includes(charge.aud)) return null;
    if (charge.iss !== `https://securetoken.google.com/${charge.aud}`) return null;
    if (typeof charge.exp !== 'number' || !(charge.exp > maintenant)) return null;
    if (typeof charge.iat !== 'number' || !(charge.iat <= maintenant + TOLERANCE_HORLOGE_S)) return null;
    if (typeof charge.sub !== 'string' || charge.sub === '') return null;
    return charge.aud === PROJET_FIREBASE ? charge.sub : `${charge.aud}:${charge.sub}`;
  } catch {
    return null;
  }
}

/**
 * Clé de cache d'une requête : son URL **sans le jeton**, en `GET`. Deux jetons, une clé.
 *
 * @param {Request} requete
 * @returns {Request}
 */
export function cleDeCache(requete) {
  const url = new URL(requete.url);
  url.searchParams.delete(PARAMETRE_JETON);
  return new Request(url.href, { method: 'GET' });
}

/**
 * En-têtes CORS pour l'origine de la requête, vides si elle n'est pas autorisée.
 *
 * @param {Request} requete
 * @param {EnvCartes} env
 * @returns {Record<string, string>}
 */
function enTetesCors(requete, env) {
  const origine = requete.headers.get('Origin');
  if (!origine || !liste(env.ORIGINES).includes(origine)) return {};
  return {
    'Access-Control-Allow-Origin': origine,
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, ETag',
  };
}

/**
 * @param {number} statut
 * @param {string} corps
 * @param {Record<string, string>} cors
 * @param {Record<string, string>} [plus]
 */
function texte(statut, corps, cors, plus = {}) {
  return new Response(corps, {
    status: statut,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Origin',
      ...cors,
      ...plus,
    },
  });
}

/** @type {Record<string, string>} */
const TYPES = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webm: 'video/webm',
  mp4: 'video/mp4',
  json: 'application/json; charset=utf-8',
};

/** @param {string} cle @param {ObjetR2} objet */
function typeDe(cle, objet) {
  const declare = objet.httpMetadata?.contentType;
  if (declare) return declare;
  const ext = /\.([a-z0-9]+)$/i.exec(cle)?.[1]?.toLowerCase() ?? '';
  return TYPES[ext] ?? 'application/octet-stream';
}

/**
 * Lit un en-tête `Range` d'une seule plage. `null` : pas de plage exploitable (on sert tout) ;
 * `'insatisfiable'` : 416.
 *
 * @param {string|null} brut
 * @param {number} taille
 * @returns {PlageR2|null|'insatisfiable'}
 */
export function lirePlage(brut, taille) {
  if (!brut) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(brut.trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  if (m[1] === '') {
    const suffixe = Number(m[2]);
    if (suffixe === 0 || taille === 0) return 'insatisfiable';
    const longueur = Math.min(suffixe, taille);
    return { offset: taille - longueur, length: longueur };
  }
  const debut = Number(m[1]);
  if (debut >= taille) return 'insatisfiable';
  const fin = m[2] === '' ? taille - 1 : Math.min(Number(m[2]), taille - 1);
  if (fin < debut) return 'insatisfiable';
  return { offset: debut, length: fin - debut + 1 };
}

// ─── Traitement ──────────────────────────────────────────────────────────────────────────────

/**
 * Traite une requête vers le bucket des packs. Exportée pour les tests, qui injectent les clés,
 * l'horloge et le cache ; l'export `default` branche les vraies.
 *
 * @param {Request} requete
 * @param {EnvCartes} env
 * @param {DepsCartes} deps
 * @returns {Promise<Response>}
 */
export async function traiterRequete(requete, env, deps) {
  const cors = enTetesCors(requete, env);
  const methode = requete.method.toUpperCase();

  if (methode === 'OPTIONS') {
    /** @type {Record<string, string>} */
    const preVol = cors['Access-Control-Allow-Origin']
      ? {
          ...cors,
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Access-Control-Allow-Headers': 'Range',
          'Access-Control-Max-Age': '86400',
        }
      : {};
    return new Response(null, { status: 204, headers: { Vary: 'Origin', ...preVol } });
  }
  if (methode !== 'GET' && methode !== 'HEAD') {
    return texte(405, 'Méthode non permise.', cors, { Allow: 'GET, HEAD, OPTIONS' });
  }

  const url = new URL(requete.url);
  if (url.pathname === '/robots.txt') {
    return texte(200, methode === 'HEAD' ? '' : ROBOTS, cors, { 'Cache-Control': 'public, max-age=86400' });
  }

  // ⛔ Jeton et liste blanche AVANT toute lecture du cache ou du bucket.
  const jeton = url.searchParams.get(PARAMETRE_JETON);
  if (!jeton) return texte(401, 'Non autorisé.', cors);
  const uid = await verifierJeton(jeton, await deps.clesPubliques(), deps.maintenant());
  if (!uid) return texte(401, 'Non autorisé.', cors);
  if (!liste(env.UID_AUTORISES).includes(uid)) return texte(403, 'Interdit.', cors);

  /** @type {string} */
  let cle;
  try {
    cle = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
  } catch {
    return texte(404, 'Introuvable.', cors);
  }
  // Pas de listing : ni racine, ni « dossier ».
  if (cle === '' || cle.endsWith('/')) return texte(404, 'Introuvable.', cors);

  const estJson = /\.json$/i.test(cle);
  const cacheControl = estJson ? CACHE_JSON : CACHE_MEDIAS;
  const plageDemandee = requete.headers.get('Range');

  if (methode === 'HEAD' || plageDemandee) {
    const tete = await env.BUCKET.head(cle);
    if (!tete) return texte(404, 'Introuvable.', cors);
    const enTetes = enTetesObjet(cle, tete, cacheControl, cors);
    if (methode === 'HEAD') {
      enTetes.set('Content-Length', String(tete.size));
      return new Response(null, { status: 200, headers: enTetes });
    }
    const plage = lirePlage(plageDemandee, tete.size);
    if (plage === 'insatisfiable') {
      return texte(416, 'Plage non satisfiable.', cors, { 'Content-Range': `bytes */${tete.size}` });
    }
    if (plage) {
      const partiel = await env.BUCKET.get(cle, { range: plage });
      if (!partiel) return texte(404, 'Introuvable.', cors);
      enTetes.set('Content-Length', String(plage.length));
      enTetes.set('Content-Range', `bytes ${plage.offset}-${plage.offset + plage.length - 1}/${tete.size}`);
      return new Response(partiel.body ?? null, { status: 206, headers: enTetes });
    }
    // En-tête `Range` illisible ou multiple : on sert l'objet entier, comme le permet la RFC.
  }

  // Cache Cloudflare : médias seulement (un catalogue doit rester frais), clé sans jeton.
  const cache = estJson ? null : deps.cache ?? null;
  const cleCache = cache ? cleDeCache(requete) : null;
  if (cache && cleCache) {
    const enCache = await cache.match(cleCache);
    if (enCache) {
      const reponse = new Response(enCache.body, enCache);
      for (const [nom, valeur] of Object.entries(cors)) reponse.headers.set(nom, valeur);
      reponse.headers.set('Vary', 'Origin');
      return reponse;
    }
  }

  const objet = await env.BUCKET.get(cle);
  if (!objet) return texte(404, 'Introuvable.', cors);
  const enTetes = enTetesObjet(cle, objet, cacheControl, cors);
  enTetes.set('Content-Length', String(objet.size));
  const reponse = new Response(objet.body ?? null, { status: 200, headers: enTetes });

  if (cache && cleCache) {
    // La copie mise en cache ne porte PAS les en-têtes CORS : ils dépendent de l'origine de
    // chaque requête et sont reposés à la lecture.
    const aStocker = reponse.clone();
    for (const nom of Object.keys(cors)) aStocker.headers.delete(nom);
    const ecriture = cache.put(cleCache, aStocker).catch(() => {});
    if (deps.differer) deps.differer(ecriture);
    else await ecriture;
  }
  return reponse;
}

/**
 * @param {string} cle
 * @param {ObjetR2} objet
 * @param {string} cacheControl
 * @param {Record<string, string>} cors
 * @returns {Headers}
 */
function enTetesObjet(cle, objet, cacheControl, cors) {
  const enTetes = new Headers({
    'Content-Type': typeDe(cle, objet),
    'Cache-Control': cacheControl,
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
    ...cors,
  });
  if (objet.httpEtag) enTetes.set('ETag', objet.httpEtag);
  return enTetes;
}

// ─── Branchement réel ────────────────────────────────────────────────────────────────────────

/** @type {{ cles: JwkRsa[], expireA: number }|null} */
let clesEnMemoire = null;

/**
 * Clés publiques de Google, gardées le temps que dit leur `Cache-Control` (`max-age`).
 *
 * @returns {Promise<JwkRsa[]>}
 */
async function clesGoogle() {
  const maintenant = Date.now();
  if (clesEnMemoire && clesEnMemoire.expireA > maintenant) return clesEnMemoire.cles;
  const reponse = await fetch(URL_CLES_GOOGLE);
  if (!reponse.ok) throw new Error(`clés publiques indisponibles (${reponse.status})`);
  const corps = /** @type {{ keys?: JwkRsa[] }} */ (await reponse.json());
  const maxAge = Number(/max-age=(\d+)/.exec(reponse.headers.get('Cache-Control') ?? '')?.[1] ?? 0);
  const cles = Array.isArray(corps.keys) ? corps.keys : [];
  clesEnMemoire = { cles, expireA: maintenant + maxAge * 1000 };
  return cles;
}

export default {
  /**
   * @param {Request} requete
   * @param {EnvCartes} env
   * @param {{ waitUntil: (travail: Promise<unknown>) => void }} ctx
   * @returns {Promise<Response>}
   */
  async fetch(requete, env, ctx) {
    const cache = /** @type {{ default?: CacheCartes }} */ (/** @type {unknown} */ (globalThis.caches)).default ?? null;
    try {
      return await traiterRequete(requete, env, {
        clesPubliques: clesGoogle,
        maintenant: () => Date.now(),
        cache,
        differer: (travail) => ctx.waitUntil(travail),
      });
    } catch {
      // Clés de Google injoignables, bucket en panne : rien d'utile dans le corps.
      return new Response('Service indisponible.', { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
  },
};
