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

/** Paramètre d'URL qui porte le jeton — le même que `worker/cartes.mjs`. */
export const PARAMETRE_JETON = 't';

/**
 * Rend l'URL à donner au navigateur pour charger `url`. Synchrone (une chaîne) quand aucun jeton
 * n'est en jeu, asynchrone sinon. `frais: true` demande un jeton renouvelé : c'est le nouvel essai
 * après un refus, jamais le chargement ordinaire.
 *
 * @typedef {(url: string, options?: { frais?: boolean }) => string|Promise<string>} ResolveurUrl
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
 * Une URL qui n'est pas en `https:` absolue (dépôt, pions, `data:`, `blob:`) est rendue telle
 * quelle et **en synchrone** : le chargement des cartes du dépôt ne change pas d'un iota. Une URL
 * `https:` attend le registre des packs (`origines`, demandé à la première URL `https:` puis
 * gardé), puis le jeton si elle en relève.
 *
 * @param {{
 *   origines: () => Promise<ReadonlyArray<string>>,
 *   jeton: (frais: boolean) => Promise<string|null>
 * }} sources
 * @returns {ResolveurUrl}
 */
export function creerResolveurUrl(sources) {
  /** @type {Promise<ReadonlyArray<string>>|null} */
  let originesConnues = null;
  return (url, options = {}) => {
    if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return url;
    return (async () => {
      /** @type {ReadonlyArray<string>} */
      let origines;
      try {
        originesConnues ??= sources.origines();
        origines = await originesConnues;
      } catch {
        return url;
      }
      if (!estUrlDePack(url, origines)) return url;
      /** @type {string|null} */
      let jeton = null;
      try {
        jeton = await sources.jeton(options.frais === true);
      } catch {
        jeton = null;
      }
      return urlAvecJeton(url, origines, jeton);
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
