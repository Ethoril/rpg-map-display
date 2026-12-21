// @ts-check
/**
 * Accès réservé aux packs de cartes externes (QUESTIONS-EN-ATTENTE I-6, lot L3).
 *
 * Le Worker de `cartes.ethoril.party` ne sert un fichier qu'avec un jeton Firebase valide, porté
 * par le paramètre d'URL `t` (`<img>` et `<video>` n'envoient pas d'en-tête). Ce module décide,
 * **au moment du chargement**, quelle URL reçoit le jeton :
 *   — seulement une URL `https:` dont l'origine est celle d'un pack externe déclaré dans
 *     `maps/catalog-sources.json` ;
 *   — jamais une URL du dépôt, d'un pion, d'un autre hôte ;
 *   — ⛔ et jamais l'URL **persistée** : les appelants gardent l'URL nue et ne transmettent que le
 *     résultat de la résolution à `img.src`, `video.src` ou `fetch`.
 *
 * Pur : ni Firebase ni DOM. Le jeton est fourni par une fonction injectée (le transport, côté
 * application) ; le rendu reçoit un `ResolveurUrl` et ne sait rien d'autre.
 */

import { isTokenLibraryPath } from './schema.js';

/** Paramètre d'URL qui porte le jeton — le même que `worker/cartes.mjs`. */
export const PARAMETRE_JETON = 't';

/**
 * Bibliothèque de pions sur R2 (QUESTIONS-EN-ATTENTE I-7). Le nom clair `maps/tokens/<chemin>`
 * reste partout — campagnes, catalogue, contrat de liaison §6 — et n'est traduit qu'au chargement
 * en `<baseUrl><opaque><extension>`, où `<opaque>` est le hachage du pack et du chemin sous
 * `maps/tokens/` (même règle que `opaqueId` de `scripts/prepare-pack.mjs`).
 */
export const PREFIXE_PIONS = 'maps/tokens/';
/** Suffixe de la vignette légère d'un pion, à côté de l'image pleine. */
export const SUFFIXE_VIGNETTE_PION = '.thumb.webp';
/** Longueur du chemin opaque, en caractères hexadécimaux — `OPAQUE_LENGTH` du script de pack. */
export const LONGUEUR_OPAQUE = 24;

/**
 * Pack de pions déclaré par le registre : son identifiant (qui entre dans le hachage) et l'URL
 * `https:` du dossier du bucket, terminée par `/`.
 *
 * @typedef {{ id: string, baseUrl: string }} PackPions
 */

/**
 * Chemin opaque d'une image de pion : les 24 premiers caractères hexadécimaux du SHA-256 de
 * `<idPack>
<chemin sous maps/tokens/>`.
 *
 * @param {string} idPack
 * @param {string} chemin chemin relatif à `maps/tokens/`, séparateurs `/`
 * @returns {Promise<string>}
 */
export async function idOpaquePion(idPack, chemin) {
  const octets = new TextEncoder().encode(`${idPack}\n${chemin}`);
  const empreinte = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', octets));
  return Array.from(empreinte, (o) => o.toString(16).padStart(2, '0')).join('').slice(0, LONGUEUR_OPAQUE);
}

/**
 * URL nue, dans le bucket, de l'image (ou de la vignette) d'un pion de la bibliothèque. `null`
 * pour tout ce qui n'est pas un chemin de bibliothèque valide (contrat §6).
 *
 * @param {string} url
 * @param {PackPions} pack
 * @param {{ vignette?: boolean }} [options]
 * @returns {Promise<string|null>}
 */
export async function urlDePion(url, pack, options = {}) {
  if (!isTokenLibraryPath(url)) return null;
  const chemin = url.slice(PREFIXE_PIONS.length);
  const extension = /\.[A-Za-z0-9]+$/.exec(chemin)?.[0].toLowerCase() ?? '';
  const opaque = await idOpaquePion(pack.id, chemin);
  return `${pack.baseUrl}${opaque}${options.vignette ? SUFFIXE_VIGNETTE_PION : extension}`;
}

/**
 * Rend l'URL à donner au navigateur pour charger `url`. Synchrone (une chaîne) quand aucun jeton
 * n'est en jeu, asynchrone sinon. `frais: true` demande un jeton renouvelé : c'est le nouvel essai
 * après un refus, jamais le chargement ordinaire.
 *
 * `vignette: true` demande, pour une image de pion de la bibliothèque, sa vignette légère au lieu
 * de l'image pleine ; sans effet sur toute autre URL.
 *
 * @typedef {(url: string, options?: { frais?: boolean, vignette?: boolean }) => string|Promise<string>} ResolveurUrl
 */

/**
 * Origines des packs **externes** du registre : celles des `catalogUrl` en `https:`. Le pack du
 * dépôt (`maps/catalog.json`, relatif) n'en donne aucune.
 *
 * @param {ReadonlyArray<{ catalogUrl: string }>} packs
 * @returns {string[]}
 */
export function originesDesPacks(packs) {
  /** @type {Set<string>} */
  const origines = new Set();
  for (const pack of packs) {
    if (typeof pack?.catalogUrl !== 'string' || !/^https:\/\//i.test(pack.catalogUrl)) continue;
    try {
      origines.add(new URL(pack.catalogUrl).origin);
    } catch {
      // URL illisible : aucune origine, donc aucun jeton.
    }
  }
  return [...origines];
}

/**
 * L'URL reçoit-elle le jeton ? Vrai seulement pour une URL absolue `https:` dont l'origine est
 * celle d'un pack.
 *
 * @param {string} url
 * @param {ReadonlyArray<string>} origines
 * @returns {boolean}
 */
export function estUrlDePack(url, origines) {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return false;
  try {
    return origines.includes(new URL(url).origin);
  } catch {
    return false;
  }
}

/**
 * Ajoute le jeton à une URL de pack ; rend toute autre URL **inchangée**, de même qu'une URL de
 * pack quand il n'y a pas de jeton (poste non connecté : le Worker refusera).
 *
 * @param {string} url
 * @param {ReadonlyArray<string>} origines
 * @param {string|null|undefined} jeton
 * @returns {string}
 */
export function urlAvecJeton(url, origines, jeton) {
  if (!jeton || !estUrlDePack(url, origines)) return url;
  const avec = new URL(url);
  avec.searchParams.set(PARAMETRE_JETON, jeton);
  return avec.href;
}

/**
 * Fabrique le résolveur d'une page.
 *
 * Une URL qui n'est pas en `https:` absolue (dépôt, `data:`, `blob:`) est rendue telle quelle et
 * **en synchrone** : le chargement des cartes du dépôt ne change pas d'un iota. Une URL `https:`
 * attend le registre des packs (`origines`, demandé à la première URL `https:` puis gardé — sauf un
 * échec, redemandé à l'URL suivante ; de même pour `pions`), puis le jeton si elle en relève.
 *
 * Une image de pion de la bibliothèque (`maps/tokens/…`, I-7) part vers le pack de pions du
 * registre (`pions`), avec le jeton. Sans pack de pions déclaré, ou **sans jeton** (poste non
 * connecté, mode local, tests), elle reste le chemin du dépôt : le poste de préparation qui garde
 * `maps/tokens/` sur son disque voit ses pions, les autres retombent sur le disque de camp.
 *
 * @param {{
 *   origines: () => Promise<ReadonlyArray<string>>,
 *   jeton: (frais: boolean) => Promise<string|null>,
 *   pions?: () => Promise<PackPions|null>
 * }} sources
 * @returns {ResolveurUrl}
 */
export function creerResolveurUrl(sources) {
  /** @type {Promise<ReadonlyArray<string>>|null} */
  let originesConnues = null;
  /** @type {Promise<PackPions|null>|null} */
  let pionsConnus = null;
  /** @param {boolean} frais */
  const jetonOuRien = async (frais) => {
    try {
      return await sources.jeton(frais);
    } catch {
      return null;
    }
  };
  return (url, options = {}) => {
    if (typeof url === 'string' && sources.pions && url.startsWith(PREFIXE_PIONS) && isTokenLibraryPath(url)) {
      const lirePions = sources.pions;
      return (async () => {
        /** @type {PackPions|null} */
        let pack;
        const lecture = (pionsConnus ??= lirePions());
        try {
          pack = await lecture;
        } catch {
          if (pionsConnus === lecture) pionsConnus = null;
          pack = null;
        }
        if (!pack) return url;
        const jeton = await jetonOuRien(options.frais === true);
        if (!jeton) return url;
        const nue = await urlDePion(url, pack, options);
        if (!nue) return url;
        const avec = new URL(nue);
        avec.searchParams.set(PARAMETRE_JETON, jeton);
        return avec.href;
      })();
    }
    if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return url;
    return (async () => {
      /** @type {ReadonlyArray<string>} */
      let origines;
      const lecture = (originesConnues ??= sources.origines());
      try {
        origines = await lecture;
      } catch {
        if (originesConnues === lecture) originesConnues = null;
        return url;
      }
      if (!estUrlDePack(url, origines)) return url;
      return urlAvecJeton(url, origines, await jetonOuRien(options.frais === true));
    })();
  };
}

/** Résolveur neutre : chaque URL telle quelle. C'est le comportement d'avant le lot L3. */
/** @type {ResolveurUrl} */
export const RESOLVEUR_NEUTRE = (url) => url;

/**
 * Pose la source d'un média (`<img>`, `<video>`) par le résolveur, avec **un seul** nouvel essai
 * à jeton frais.
 *
 * `poser(src)` reçoit l'URL résolue. Sur une erreur de chargement, l'appelant appelle
 * `reessayer()` : vrai si un nouvel essai part (la source portait un jeton et n'a pas encore été
 * retentée), faux sinon — échec définitif, l'appelant retombe sur son repli. Un média ne dit pas
 * son statut HTTP : une erreur d'une source à jeton est lue comme un jeton périmé, et le second
 * échec est définitif. Jamais de boucle.
 *
 * `confirmer()` dit que la source a réellement chargé : un échec **ultérieur** (vidéo lue plus
 * d'une heure, dont une requête de plage tombe sur un jeton expiré) a de nouveau droit à un
 * essai. Il faut un succès entre deux essais : la boucle reste impossible.
 *
 * @param {string} url URL nue
 * @param {ResolveurUrl} resoudre
 * @param {(src: string) => void} poser
 * @returns {{ reessayer: () => boolean, confirmer: () => void, annuler: () => void }}
 */
export function poserSourceAvecJeton(url, resoudre, poser) {
  let jetonPose = false;
  let dejaRetente = false;
  let annule = false;
  /** @param {string} src */
  const appliquer = (src) => {
    if (annule) return;
    jetonPose = src !== url;
    poser(src);
  };
  /** @param {boolean} frais */
  const lancer = (frais) => {
    const resolu = resoudre(url, frais ? { frais: true } : undefined);
    if (typeof resolu === 'string') appliquer(resolu);
    else resolu.then(appliquer, () => appliquer(url));
  };
  lancer(false);
  return {
    reessayer() {
      if (annule || !jetonPose || dejaRetente) return false;
      dejaRetente = true;
      lancer(true);
      return true;
    },
    confirmer() {
      dejaRetente = false;
    },
    annuler() {
      annule = true;
    },
  };
}

/**
 * `fetch` par le résolveur : une réponse **401** d'une requête qui portait un jeton est retentée
 * **une seule fois** avec un jeton forcé frais. Deux 401 : la seconde réponse est rendue, pas de
 * troisième essai.
 *
 * @param {string} url URL nue
 * @param {ResolveurUrl} resoudre
 * @param {RequestInit} [init]
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<Response>}
 */
export async function fetchAvecJeton(url, resoudre, init, fetchImpl = globalThis.fetch) {
  const premiere = await resoudre(url);
  const reponse = await fetchImpl(premiere, init);
  if (reponse.status !== 401 || premiere === url) return reponse;
  const seconde = await resoudre(url, { frais: true });
  return fetchImpl(seconde, init);
}

/**
 * Pose la source d'un `<img>` d'interface par le résolveur, avec un seul nouvel essai à jeton frais
 * sur erreur (même règle que `poserSourceAvecJeton`). `vignette: true` demande la vignette légère
 * d'un pion de la bibliothèque (I-7) ; sans effet sur toute autre URL.
 *
 * @param {{ src: string, addEventListener: (type: 'error', ecouteur: () => void) => void }} img
 * @param {string} url URL nue
 * @param {ResolveurUrl} resoudre
 * @param {{ vignette?: boolean }} [options]
 * @returns {{ reessayer: () => boolean, confirmer: () => void, annuler: () => void }}
 */
export function poserImageAvecJeton(img, url, resoudre, options = {}) {
  /** @type {ResolveurUrl} */
  const avecOptions = options.vignette ? (u, o) => resoudre(u, { ...o, vignette: true }) : resoudre;
  const source = poserSourceAvecJeton(url, avecOptions, (src) => {
    img.src = src;
  });
  img.addEventListener('error', () => {
    source.reessayer();
  });
  return source;
}
