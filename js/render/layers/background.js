// @ts-check
import { poserSourceAvecJeton, RESOLVEUR_NEUTRE } from '../../core/accesPacks.js';
import {
  STACK_CUTOUT_ALPHA_THRESHOLD,
  STACK_CUTOUT_MASK_MAX_DIM,
} from '../../core/constants.js';

/** @typedef {import('../../core/accesPacks.js').ResolveurUrl} ResolveurUrl */
/** @typedef {HTMLImageElement | ImageBitmap} DrawableImage */

const BACKGROUND_CACHE_LIMIT = 8;
const THUMBNAIL_MAX_DIM = 1024;
const WARM_THRESHOLD_MS = 4000;

/**
 * Nombre de doublures conservées, et c'est une contrainte de **mémoire**, pas de cache.
 *
 * Une doublure de 1024 px fait ~3,9 Mio décodés. Le cache d'images en garde huit entrées : y
 * attacher une doublure par entrée retiendrait ~31 Mio, alors que le critère 5 du chantier P plafonne
 * à 8 Mio. Deux doublures font 7,8 Mio, et deux suffisent — l'étage courant et celui d'où l'on
 * vient. Au-delà, l'`ImageBitmap` est **fermé** : il tient de la mémoire hors tas que le ramasse-
 * miettes ne rendra pas de lui-même.
 */
const THUMBNAIL_KEEP = 2;

/**
 * Sentinelles de `decodedAt`, et le choix de `-Infinity` n'est pas une coquetterie.
 *
 * `0` semblait dire « jamais décodée », mais l'horloge est **monotone** : `performance.now()` vaut
 * quelques centaines de millisecondes juste après le chargement de la page, donc `now - 0` reste
 * sous le seuil de chaleur pendant les quatre premières secondes de vie de l'onglet. Une carte
 * ouverte tôt était donc présumée chaude et repayait le décodage synchrone de 484 ms — le défaut
 * qu'on corrige, revenu par la sentinelle, et de façon non déterministe puisqu'il dépend de la
 * vitesse de démarrage. `-Infinity` ne peut être récent sous aucune horloge.
 */
const JAMAIS_DECODEE = -Infinity;
/** Chaude en permanence : image locale déjà en mémoire, il n'y a rien à redécoder. */
const TOUJOURS_CHAUDE = Infinity;

/**
 * @typedef {'idle'|'loading'|'ready'|'error'} BackgroundStatus
 * @typedef {{
 *   status: 'loading'|'ready'|'error',
 *   image: HTMLImageElement|null,
 *   thumbnail: ImageBitmap|null,
 *   decodedAt: number,
 *   decodePending: boolean,
 *   decodeUnusable: boolean,
 *   error: Error|null,
 *   promise: Promise<HTMLImageElement>
 * }} CacheEntry
 */

/** @type {Map<string, CacheEntry>} */
const imageCache = new Map();

/** @param {CacheEntry|null|undefined} entry */
function releaseThumbnail(entry) {
  if (!entry || !entry.thumbnail) return;
  if (typeof entry.thumbnail.close === 'function') entry.thumbnail.close();
  entry.thumbnail = null;
}

/** @param {string} url @param {CacheEntry} entry */
function remember(url, entry) {
  imageCache.delete(url);
  imageCache.set(url, entry);
  while (imageCache.size > BACKGROUND_CACHE_LIMIT) {
    const oldest = imageCache.keys().next().value;
    if (oldest === undefined) break;
    // Garde-fou et non chemin d'exécution : tant que `THUMBNAIL_KEEP` est inférieur à
    // `BACKGROUND_CACHE_LIMIT`, l'élagage ci-dessous a déjà fermé la doublure d'une entrée bien
    // avant qu'elle puisse être évincée. Cette ligne n'existe que pour le jour où l'un des deux
    // plafonds bougera — aucun test ne l'atteint, et c'est normal.
    releaseThumbnail(imageCache.get(oldest));
    imageCache.delete(oldest);
  }

  // Les doublures des entrées les plus anciennes sont libérées même quand l'entrée reste en cache :
  // c'est le budget mémoire de `THUMBNAIL_KEEP`, pas la taille du cache, qui décide. Une entrée sans
  // doublure reste parfaitement utilisable — elle repasse simplement par le fond neutre le temps
  // d'un décodage.
  const urls = [...imageCache.keys()];
  for (let i = 0; i < urls.length - THUMBNAIL_KEEP; i++) {
    releaseThumbnail(imageCache.get(urls[i]));
  }
}

/** @param {unknown} value @returns {Error} */
function asError(value) {
  return value instanceof Error ? value : new Error('Impossible de charger l’image de fond');
}

/**
 * Génère de manière asynchrone une doublure basse résolution (ImageBitmap <= 1024px)
 * stockée à côté de l'entrée de cache partagée.
 *
 * @param {HTMLImageElement} image
 * @param {CacheEntry} entry
 */
function createThumbnailAsync(image, entry) {
  if (typeof createImageBitmap !== 'function') return;
  const srcW = image.naturalWidth || image.width || 0;
  const srcH = image.naturalHeight || image.height || 0;
  if (srcW <= 0 || srcH <= 0) return;

  let resizeW = srcW;
  let resizeH = srcH;
  if (Math.max(srcW, srcH) > THUMBNAIL_MAX_DIM) {
    if (srcW >= srcH) {
      resizeW = THUMBNAIL_MAX_DIM;
      resizeH = Math.round((srcH / srcW) * THUMBNAIL_MAX_DIM);
    } else {
      resizeH = THUMBNAIL_MAX_DIM;
      resizeW = Math.round((srcW / srcH) * THUMBNAIL_MAX_DIM);
    }
  }

  createImageBitmap(image, { resizeWidth: resizeW, resizeHeight: resizeH })
    .then((bitmap) => {
      entry.thumbnail = bitmap;
    })
    .catch(() => {
      entry.thumbnail = null;
    });
}

/**
 * URL de la vignette préparée (320 px) d'un étage, ou `null` hors convention (G-2, arbitré le
 * 03/12/2026, étendu au lot L2 des packs externes).
 *
 * Vignette d'abord sur la vue joueurs : rien pour un fond animé (`videoUrl`), et rien hors des
 * conventions :
 *   — locale : `maps/generated/<id>.webp` → `maps/generated/<id>.thumb.webp` ;
 *   — pack externe (lot L2) : une URL `https://` dont le chemin finit par `.webp` sans être
 *     déjà un `.thumb.webp`, sans query ni hash, et ne passant pas par le dossier `maps/` du
 *     site (un tel chemin est un asset du dépôt, soumis à la seule convention locale — les
 *     chemins des packs sont opaques, I-5) → la même URL avec `.webp` remplacée par
 *     `.thumb.webp`.
 * Échec ou absence de la vignette = comportement d'avant, fond neutre.
 *
 * @param {{ id: string, imageUrl?: string|null, videoUrl?: string|null }} level
 * @returns {string|null}
 */
export function thumbUrlForLevel(level) {
  if (!level || !level.id || level.videoUrl) return null;
  const imageUrl = level.imageUrl;
  if (typeof imageUrl !== 'string' || imageUrl === '') return null;

  // Lot L2 (G-2 étendu) : carte d'un pack externe préparée — <base>.webp → <base>.thumb.webp.
  if (/^https:\/\//i.test(imageUrl)) {
    /** @type {URL} */
    let url;
    try {
      url = new URL(imageUrl);
    } catch {
      return null;
    }
    // Ni query ni hash : la convention du pack ne porte que sur le chemin.
    if (url.search !== '' || url.hash !== '') return null;
    // Chemin du dépôt (`maps/`), pas d'un pack opaque : la convention locale seule s'applique.
    if (/(?:^|\/)maps\//.test(url.pathname)) return null;
    if (!url.pathname.endsWith('.webp') || url.pathname.endsWith('.thumb.webp')) return null;
    return `${imageUrl.slice(0, -'.webp'.length)}.thumb.webp`;
  }

  if (imageUrl !== `maps/generated/${level.id}.webp`) return null;
  return `maps/generated/${level.id}.thumb.webp`;
}

/**
 * Calcule le rectangle de dessin centré (aspect-fit) d'une image dans l'étendue carte `(width, height)`.
 * Source unique partagée entre `BackgroundLayer`, le masquage alpha du fog/éclairage empilé et le
 * hit-test d'occlusion des étages inférieurs (Chantier C / Lot 2).
 *
 * @param {any} image
 * @param {number} width
 * @param {number} height
 * @returns {{ drawX: number, drawY: number, drawWidth: number, drawHeight: number }|null}
 */
export function computeAlignedImageRect(image, width, height) {
  if (!image || width <= 0 || height <= 0) return null;
  const sourceWidth = image.naturalWidth || image.width || 0;
  const sourceHeight = image.naturalHeight || image.height || 0;
  if (sourceWidth <= 0 || sourceHeight <= 0) return null;
  const scale = Math.min(width / sourceWidth, height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  const drawX = (width - drawWidth) / 2;
  const drawY = (height - drawHeight) / 2;
  return { drawX, drawY, drawWidth, drawHeight };
}

/**
 * Peint une image (ou découpe alpha) cadrée dans l'étendue carte `(width, height)`.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {any} image
 * @param {number} width
 * @param {number} height
 * @returns {boolean}
 */
export function drawImageAligned(ctx, image, width, height) {
  if (!ctx) return false;
  const rect = computeAlignedImageRect(image, width, height);
  if (!rect) return false;
  ctx.drawImage(image, rect.drawX, rect.drawY, rect.drawWidth, rect.drawHeight);
  return true;
}

/** @type {WeakMap<object, { width: number, height: number, alpha: Uint8Array } | null>} */
const cutoutAlphaMaskCache = new WeakMap();

/**
 * Extrait et met en cache le canal alpha d'une découpe d'étage dans un tampon compact
 * (`<= STACK_CUTOUT_MASK_MAX_DIM`) pour tester en O(1) l'occlusion des étages inférieurs (D6-B).
 *
 * @param {any} image
 * @param {(w: number, h: number) => any} [canvasFactory]
 * @returns {{ width: number, height: number, alpha: Uint8Array }|null}
 */
export function extractCutoutAlphaMask(image, canvasFactory) {
  if (!image || typeof image !== 'object') return null;
  if (cutoutAlphaMaskCache.has(image)) {
    return cutoutAlphaMaskCache.get(image) ?? null;
  }

  const srcW = image.naturalWidth || image.width || 0;
  const srcH = image.naturalHeight || image.height || 0;
  if (srcW <= 0 || srcH <= 0) {
    return null;
  }

  let maskW = srcW;
  let maskH = srcH;
  if (Math.max(srcW, srcH) > STACK_CUTOUT_MASK_MAX_DIM) {
    if (srcW >= srcH) {
      maskW = STACK_CUTOUT_MASK_MAX_DIM;
      maskH = Math.max(1, Math.round((srcH / srcW) * STACK_CUTOUT_MASK_MAX_DIM));
    } else {
      maskH = STACK_CUTOUT_MASK_MAX_DIM;
      maskW = Math.max(1, Math.round((srcW / srcH) * STACK_CUTOUT_MASK_MAX_DIM));
    }
  }

  let canvas = null;
  if (typeof canvasFactory === 'function') {
    canvas = canvasFactory(maskW, maskH);
  } else if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    canvas = document.createElement('canvas');
    canvas.width = maskW;
    canvas.height = maskH;
  }
  if (!canvas || typeof canvas.getContext !== 'function') return null;

  const ctx = canvas.getContext('2d', { willReadFrequently: true }) ?? canvas.getContext('2d');
  if (!ctx || typeof ctx.getImageData !== 'function') return null;

  try {
    ctx.clearRect(0, 0, maskW, maskH);
    ctx.drawImage(image, 0, 0, maskW, maskH);
    const data = ctx.getImageData(0, 0, maskW, maskH).data;
    const alpha = new Uint8Array(maskW * maskH);
    for (let i = 0; i < alpha.length; i++) {
      alpha[i] = data[i * 4 + 3];
    }
    const mask = { width: maskW, height: maskH, alpha };
    cutoutAlphaMaskCache.set(image, mask);
    return mask;
  } catch (err) {
    // Ex. `SecurityError` sur une image distante sans en-tête CORS : signaler clairement et
    // mettre en cache l'indisponibilité plutôt que de planter chaque tap.
    console.warn('[background] Extraction du masque alpha de découpe impossible :', err);
    cutoutAlphaMaskCache.set(image, null);
    return null;
  }
}

/**
 * Teste en O(1) si un point en coordonnées carte tombe sur un pixel opaque d'une découpe d'étage
 * supérieur (`alpha >= STACK_CUTOUT_ALPHA_THRESHOLD`), donc s'il occulte les étages inférieurs.
 *
 * @param {any} image
 * @param {{ x: number, y: number }} mapPos
 * @param {number} mapWidth
 * @param {number} mapHeight
 * @param {{ canvasFactory?: (w: number, h: number) => any, threshold?: number }} [options]
 * @returns {boolean}
 */
export function isPointInCutoutImage(image, mapPos, mapWidth, mapHeight, options = {}) {
  if (!image || !mapPos) return false;
  const rect = computeAlignedImageRect(image, mapWidth, mapHeight);
  if (!rect || rect.drawWidth <= 0 || rect.drawHeight <= 0) return false;
  const u = (mapPos.x - rect.drawX) / rect.drawWidth;
  const v = (mapPos.y - rect.drawY) / rect.drawHeight;
  if (u < 0 || u >= 1 || v < 0 || v >= 1) return false;
  const mask = extractCutoutAlphaMask(image, options.canvasFactory);
  if (!mask) return false;
  const px = Math.min(mask.width - 1, Math.max(0, Math.floor(u * mask.width)));
  const py = Math.min(mask.height - 1, Math.max(0, Math.floor(v * mask.height)));
  const threshold = options.threshold ?? STACK_CUTOUT_ALPHA_THRESHOLD;
  return mask.alpha[py * mask.width + px] >= threshold;
}

/**
 * Fond de carte Canvas avec état explicite, cache LRU par URL, doublure basse résolution
 * et décodage asynchrone hors du chemin critique de rendu (Chantier P).
 */
export class BackgroundLayer {
  /**
   * @param {{
   *   invalidate?: () => void,
   *   imageFactory?: () => HTMLImageElement,
   *   clock?: () => number,
   *   resolveUrl?: ResolveurUrl,
   *   onError?: (url: string, error: Error) => void
   * }} [options] `resolveUrl` : URL donnée à l'image au chargement — le jeton des packs
   *   externes (lot L3). Le rendu ne connaît pas Firebase : l'application l'injecte, comme
   *   `loadImage` dans `fx.js`. Absent, chaque URL part telle quelle.
   */
  constructor(options = {}) {
    this.invalidate = options.invalidate ?? (() => {});
    this.imageFactory = options.imageFactory ?? (() => new Image());
    /** @type {ResolveurUrl} */
    this.resolveUrl = options.resolveUrl ?? RESOLVEUR_NEUTRE;
    /** @type {(url: string, error: Error) => void} */
    this.onError = options.onError ?? (() => {});
    // ⛔ L'horloge appartient à la couche, et `render` n'en accepte AUCUNE en paramètre.
    //
    // La chaleur d'un bitmap est une **durée**, donc elle se mesure sur une horloge monotone.
    // `renderAll` passe déjà un `now: Date.now()` aux couches portes et pions — pour comparer avec
    // des horodatages venus du réseau, ce qui est un autre besoin. Accepter un `now` ici, en
    // écrivant `decodedAt` sur `performance.now()`, laissait une mine amorcée : un appelant qui
    // suivait la convention des autres couches injectait un écart de 1,7 × 10¹², l'état passait
    // froid en permanence, et la carte restait floue en bouclant à 60 fps. La seule façon de rendre
    // la faute impossible plutôt que déconseillée est de ne pas offrir le paramètre.
    // Les tests injectent l'horloge ici, une fois, ce qui garantit qu'elle est la même partout.
    this.clock =
      options.clock ??
      (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    /** @type {BackgroundStatus} */
    this.status = 'idle';
    /** @type {string|null} */
    this.currentUrl = null;
    /** @type {HTMLImageElement|null} */
    this.image = null;
    /** @type {Error|null} */
    this.error = null;
    /** @type {Promise<void>} */
    this.pending = Promise.resolve();
    this.loadVersion = 0;
    /** @type {CacheEntry|null} */
    this.localEntry = null;
    /** @type {string|null} */
    this.previewUrl = null;
    /** @type {HTMLImageElement|null} */
    this.previewImage = null;
    /** @type {BackgroundStatus} */
    this.previewStatus = 'idle';
    this.previewVersion = 0;
    /** @type {string|null} Clé de contexte (ex. `levelId`) pour éviter le flash noir entre variantes du même étage (J-1). */
    this.currentContextKey = null;
    /** @type {string|null} */
    this.retainedContextKey = null;
    /** @type {HTMLImageElement|null} */
    this.retainedImage = null;
    /** @type {CacheEntry|null} */
    this.retainedEntry = null;
    /** @type {DrawableImage|null} Image ou doublure effectivement peinte au dernier `render()`. */
    this._lastPaintedImage = null;
  }

  /**
   * Image ou doublure effectivement peinte lors du dernier `render()` (null si rien n'a été peint,
   * ex. découpe encore en chargement ou froide sans doublure). Garantit que le masquage du fog et
   * de la lumière d'un étage empilé correspond exactement aux pixels peints sur cette frame.
   *
   * @returns {DrawableImage|null}
   */
  getPaintedImage() {
    return this._lastPaintedImage;
  }

  /**
   * Image source prête (ou retenue pour le même contexte de variante), utilisable pour le hit-test
   * d'occlusion alpha sans dépendre de la chaleur de décodage GPU.
   *
   * @returns {HTMLImageElement|null}
   */
  getReadyImage() {
    if (this.status === 'ready' && this.image) return this.image;
    if (
      this.retainedImage &&
      this.currentContextKey &&
      this.retainedContextKey === this.currentContextKey
    ) {
      return this.retainedImage;
    }
    return null;
  }

  /**
   * @param {string|null|undefined} imageUrl
   * @param {{ retry?: boolean, contextKey?: string|null, crossOrigin?: string }} [options]
   *   `contextKey` (ex. `level.id`) : tant que la clé ne change pas, la dernière image prête est
   *   conservée comme fond transitoire pendant le chargement/décodage d'une nouvelle variante ou
   *   en cas d'erreur réseau, évitant tout flash ou écran noir.
   *   `crossOrigin` (ex. `'anonymous'` pour les découpes alpha) : permet la lecture du canal alpha
   *   sur les packs externes servis avec CORS (Worker R2).
   * @returns {Promise<void>}
   */
  load(imageUrl, options = {}) {
    const url = imageUrl?.trim() ?? '';
    const nextContextKey = options.contextKey !== undefined ? (options.contextKey ?? null) : null;
    const sameContext = Boolean(nextContextKey && nextContextKey === this.currentContextKey);

    if (!sameContext) {
      this.retainedContextKey = null;
      this.retainedImage = null;
      this.retainedEntry = null;
      this._lastPaintedImage = null;
    }

    if (!url) {
      this.loadVersion++;
      this.currentContextKey = nextContextKey;
      this.retainedContextKey = null;
      this.retainedImage = null;
      this.retainedEntry = null;
      this._lastPaintedImage = null;
      this.currentUrl = null;
      this.image = null;
      this.error = null;
      this.status = 'idle';
      this.localEntry = null;
      this.pending = Promise.resolve();
      return this.pending;
    }

    if (
      !options.retry &&
      this.currentUrl === url &&
      (this.status === 'loading' || this.status === 'ready' || this.status === 'error')
    ) {
      this.currentContextKey = nextContextKey;
      return this.pending;
    }

    // Bascule de variante sur le même étage : retenir l'image prête courante (ou garder celle
    // déjà retenue lors d'une bascule rapide A → B → C) tant que la nouvelle n'est pas peignable.
    if (sameContext && this.status === 'ready' && this.image) {
      this.retainedContextKey = nextContextKey;
      this.retainedImage = this.image;
      this.retainedEntry = this._warmthEntry();
    }

    const version = ++this.loadVersion;
    this.currentContextKey = nextContextKey;
    this.currentUrl = url;
    this.image = null;
    this.error = null;
    this.status = 'loading';
    this.localEntry = null;

    if (options.retry) imageCache.delete(url);
    let entry = imageCache.get(url);
    if (entry?.status === 'error' && !options.retry) {
      this.status = 'error';
      this.error = entry.error;
      this.pending = Promise.resolve();
      remember(url, entry);
      if (this.error) this.onError(url, this.error);
      return this.pending;
    }
    if (!entry || entry.status === 'error') {
      const image = this.imageFactory();
      if (options.crossOrigin) {
        image.crossOrigin = options.crossOrigin;
      }
      /** @type {CacheEntry} */
      const nextEntry = {
        status: 'loading',
        image: null,
        thumbnail: null,
        decodedAt: JAMAIS_DECODEE,
        decodePending: false,
        decodeUnusable: false,
        error: null,
        promise: Promise.resolve(image),
      };
      nextEntry.promise = new Promise((resolve, reject) => {
        image.onload = () => {
          nextEntry.status = 'ready';
          nextEntry.image = image;
          // ⛔ `decodedAt` reste à 0, donc l'image est FROIDE au premier rendu, et c'est le point.
          // `onload` dit que l'image est *chargée*, pas que ses pixels sont *décodés* — c'est le
          // mensonge dont tout le défaut découle. La mesure du chantier N l'a chiffré : la première
          // frame qui peint réellement la carte coûtait 484 ms, autant qu'une frame post-inactivité.
          // Déclarer l'image chaude ici conserverait ce gel-là intact.
          remember(url, nextEntry);
          createThumbnailAsync(image, nextEntry);
          resolve(image);
        };
        /** @type {{ reessayer: () => boolean }|null} */
        let acces = null;
        image.onerror = (event) => {
          // Lot L3 : une source à jeton refusée repart une fois avec un jeton frais.
          if (acces?.reessayer()) return;
          const error = asError(event);
          nextEntry.status = 'error';
          nextEntry.error = error;
          remember(url, nextEntry);
          reject(error);
        };
        // ⛔ L'URL nue reste la clé du cache et `currentUrl` : seule la source donnée à l'image
        // porte le jeton (lot L3).
        acces = poserSourceAvecJeton(url, this.resolveUrl, (src) => {
          image.src = src;
        });
      });
      // Évite un rejet non observé entre la création et l'abonnement ci-dessous.
      nextEntry.promise.catch(() => {});
      entry = nextEntry;
      remember(url, entry);
    } else {
      remember(url, entry);
    }

    if (entry.status === 'ready' && entry.image) {
      this.image = entry.image;
      this.status = 'ready';
      this.pending = Promise.resolve();
      return this.pending;
    }

    this.pending = entry.promise.then(
      (image) => {
        if (this.loadVersion !== version || this.currentUrl !== url) return;
        this.image = image;
        this.error = null;
        this.status = 'ready';
        this.invalidate();
      },
      (reason) => {
        if (this.loadVersion !== version || this.currentUrl !== url) return;
        this.image = null;
        this.error = asError(reason);
        this.status = 'error';
        this.onError(url, this.error);
        this.invalidate();
      }
    );
    return this.pending;
  }

  /**
   * Oublie les fonds en échec : le prochain `load` de ces URL repart du réseau. Appelé par le
   * geste « Charger » du MJ, jamais par une frame — une image définitivement absente ne boucle
   * donc pas (recette G-7/G-8 du 09/12/2026, E-1 : « réessayez le chargement » ne retentait rien).
   */
  clearFailures() {
    for (const [url, entry] of imageCache) {
      if (entry.status === 'error') imageCache.delete(url);
    }
    if (this.status !== 'error') return;
    this.loadVersion++;
    this.currentUrl = null;
    this.image = null;
    this.error = null;
    this.status = 'idle';
    this.invalidate();
  }

  /** @returns {Promise<void>} */
  retry() {
    if (!this.currentUrl) return Promise.resolve();
    return this.load(this.currentUrl, { retry: true });
  }

  /**
   * Charge (ou oublie) la vignette préparée (320 px) affichée tant que le fond plein n'est pas
   * peignable (G-2, arbitré le 03/12/2026). Un échec de chargement de la vignette retombe en
   * silence sur le comportement d'avant (fond neutre).
   *
   * @param {string|null|undefined} url
   */
  loadPreview(url) {
    const nextUrl = url?.trim() ?? '';
    if (!nextUrl) {
      this.previewVersion++;
      this.previewUrl = null;
      this.previewImage = null;
      this.previewStatus = 'idle';
      return;
    }
    if (this.previewUrl === nextUrl) return;

    const version = ++this.previewVersion;
    this.previewUrl = nextUrl;
    this.previewImage = null;
    this.previewStatus = 'loading';

    const image = this.imageFactory();
    /** @type {{ reessayer: () => boolean }|null} */
    let acces = null;
    image.onload = () => {
      if (this.previewVersion !== version || this.previewUrl !== nextUrl) return;
      this.previewImage = image;
      this.previewStatus = 'ready';
      this.invalidate();
    };
    image.onerror = () => {
      if (this.previewVersion !== version || this.previewUrl !== nextUrl) return;
      // Lot L3 : vignette de pack à jeton refusée → un nouvel essai, jeton frais.
      if (acces?.reessayer()) return;
      // Échec = comportement d'avant : vignette inutilisable, rien de dessiné.
      this.previewImage = null;
      this.previewStatus = 'error';
    };
    acces = poserSourceAvecJeton(nextUrl, this.resolveUrl, (src) => {
      image.src = src;
    });
  }

  /**
   * Peint la vignette préparée (320 px) cadrée comme le fond plein, floue parce qu'étirée (G-2).
   *
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} width
   * @param {number} height
   * @private
   */
  _drawPreview(ctx, width, height) {
    if (this.previewStatus !== 'ready' || !this.previewImage) return;
    const sourceWidth = this.previewImage.naturalWidth || this.previewImage.width;
    const sourceHeight = this.previewImage.naturalHeight || this.previewImage.height;
    if (sourceWidth <= 0 || sourceHeight <= 0) return;
    const scale = Math.min(width / sourceWidth, height / sourceHeight);
    const drawWidth = sourceWidth * scale;
    const drawHeight = sourceHeight * scale;
    const drawX = (width - drawWidth) / 2;
    const drawY = (height - drawHeight) / 2;
    // Vignette d'abord (G-2) : floue parce qu'étirée depuis 320 px jusqu'à la taille de la carte.
    ctx.filter = 'blur(6px)';
    ctx.drawImage(this.previewImage, drawX, drawY, drawWidth, drawHeight);
    ctx.filter = 'none';
  }

  /**
   * Installe une image locale transitoire sans la placer dans le cache partagé.
   *
   * Déclarée **chaude en permanence** et sans doublure : ce sont des images locales et petites,
   * déjà en mémoire, pour l'outil de préparation et la calibration. Aucun chemin ne doit y décoder
   * en synchrone, et il n'y a rien à redécoder.
   *
   * @param {HTMLImageElement} image
   * @param {string} [url]
   */
  setImage(image, url = '') {
    this.loadVersion++;
    this.currentUrl = url || image.currentSrc || image.src || null;
    this.image = image;
    this.error = null;
    this.status = 'ready';
    this.localEntry = {
      status: 'ready',
      image,
      thumbnail: null,
      decodedAt: TOUJOURS_CHAUDE,
      decodePending: false,
      decodeUnusable: true,
      error: null,
      promise: Promise.resolve(image),
    };
    this.pending = Promise.resolve();
    this.invalidate();
  }

  /**
   * Domicile de la chaleur pour l'image courante.
   *
   * L'état (`decodedAt`, `decodePending`, doublure) appartient à l'**image décodée**, donc à
   * l'entrée de cache : partagée par URL, elle fait qu'une vue qui garde le fond chaud le garde
   * chaud pour l'autre vue du même onglet.
   *
   * Il faut malgré tout un repli d'instance, et il n'est pas théorique : le cache n'a que huit
   * entrées, et l'entrée de l'image affichée peut en être évincée alors que l'instance tient encore
   * son `HTMLImageElement`. Sans domicile de repli, `render` n'aurait aucun endroit où retenir la
   * chaleur ; et présumer chaud faute d'entrée ramènerait le gel de 490 ms **en silence**.
   *
   * @returns {CacheEntry|null}
   * @private
   */
  _warmthEntry() {
    if (!this.image) return null;
    if (this.currentUrl) {
      const cached = imageCache.get(this.currentUrl);
      if (cached && cached.image === this.image) return cached;
    }
    if (!this.localEntry || this.localEntry.image !== this.image) {
      this.localEntry = {
        status: 'ready',
        image: this.image,
        thumbnail: null,
        decodedAt: JAMAIS_DECODEE,
        decodePending: false,
        decodeUnusable: false,
        error: null,
        promise: Promise.resolve(this.image),
      };
    }
    return this.localEntry;
  }

  /**
   * Peint la dernière image prête retenue pour le même contexte (`level.id`) afin d'éviter tout
   * flash neutre pendant le chargement/décodage d'une nouvelle variante ou en repli sur erreur.
   * Respecte le contrat anti-gel du chantier P : ne dessine jamais une image froide pleine taille
   * de manière synchrone (doublure si froide, sinon décodage asynchrone).
   *
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} width
   * @param {number} height
   * @param {number} now
   * @returns {boolean} `true` si un fond transitoire a été peint
   * @private
   */
  _drawRetained(ctx, width, height, now) {
    if (
      !this.retainedImage ||
      !this.currentContextKey ||
      this.retainedContextKey !== this.currentContextKey
    ) {
      return false;
    }
    const sourceWidth = this.retainedImage.naturalWidth || this.retainedImage.width;
    const sourceHeight = this.retainedImage.naturalHeight || this.retainedImage.height;
    if (sourceWidth <= 0 || sourceHeight <= 0) return false;
    const scale = Math.min(width / sourceWidth, height / sourceHeight);
    const drawWidth = sourceWidth * scale;
    const drawHeight = sourceHeight * scale;
    const drawX = (width - drawWidth) / 2;
    const drawY = (height - drawHeight) / 2;

    const entry = this.retainedEntry;
    const isWarm =
      !entry || entry.decodeUnusable || now - entry.decodedAt < WARM_THRESHOLD_MS;
    if (isWarm) {
      ctx.drawImage(this.retainedImage, drawX, drawY, drawWidth, drawHeight);
      if (entry && entry.decodedAt !== TOUJOURS_CHAUDE) entry.decodedAt = now;
      this._lastPaintedImage = this.retainedImage;
      return true;
    }
    if (entry.thumbnail) {
      ctx.drawImage(entry.thumbnail, drawX, drawY, drawWidth, drawHeight);
      this._lastPaintedImage = entry.thumbnail;
      return true;
    }
    // Image retenue encore froide (ex. affiche d'un WebM jamais peinte avant bascule) :
    // déclencher un décodage asynchrone borné plutôt qu'un décodage synchrone bloquant.
    if (!entry.decodePending) {
      entry.decodePending = true;
      const image = this.retainedImage;
      if (typeof image.decode === 'function') {
        image.decode().then(
          () => {
            entry.decodedAt = this.clock();
            entry.decodePending = false;
            this.invalidate();
          },
          () => {
            entry.decodeUnusable = true;
            entry.decodePending = false;
            this.invalidate();
          }
        );
      } else {
        entry.decodeUnusable = true;
        entry.decodePending = false;
        this.invalidate();
      }
    }
    return false;
  }

  /**
   * Rendu du fond avec machine à états pour le décodage asynchrone (Chantier P).
   *
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} width Largeur de la carte en pixels carte
   * @param {number} height Hauteur de la carte en pixels carte
   * @param {{
   *   role?: 'gm'|'players',
   *   neutralColor?: string,
   *   suppressed?: boolean,
   *   transparent?: boolean
   * }} [options] `suppressed` : un fond animé peint sous le canvas, cette couche doit
   *   alors ne rien dessiner (voir `js/render/videoBackdrop.js`).
   *   `transparent` : mode découpe alpha d'un étage empilé (Chantier C) — aucun fond neutre
   *   ni vignette opaque ne sont peints.
   */
  render(ctx, width, height, options = {}) {
    this._lastPaintedImage = null;
    if (!ctx || width <= 0 || height <= 0) return;

    // ⭐ Un fond animé peint **sous** le canvas (`js/render/videoBackdrop.js`). Cette
    // couche doit alors ne rien dessiner du tout — **pas même le fond neutre**, qui
    // masquerait la vidéo puisque le canvas est au-dessus.
    //
    // L'appelant ne passe `suppressed` que lorsque la vidéo a des pixels décodés. Tant
    // qu'elle n'en a pas, on repasse ici et l'affiche est peinte : c'est ce qui rend le
    // repli automatique plutôt qu'écrit à la main.
    if (options.suppressed) return;

    const now = this.clock();
    const transparent = options.transparent === true;

    ctx.save();
    if (!transparent) {
      ctx.fillStyle = options.neutralColor ?? '#34383f';
      ctx.fillRect(0, 0, width, height);
    }

    if (this.status === 'ready' && this.image) {
      const sourceWidth = this.image.naturalWidth || this.image.width;
      const sourceHeight = this.image.naturalHeight || this.image.height;
      if (sourceWidth > 0 && sourceHeight > 0) {
        const scale = Math.min(width / sourceWidth, height / sourceHeight);
        const drawWidth = sourceWidth * scale;
        const drawHeight = sourceHeight * scale;
        const drawX = (width - drawWidth) / 2;
        const drawY = (height - drawHeight) / 2;

        const entry = this._warmthEntry();
        // Pas d'entrée : impossible, `_warmthEntry` en fabrique une dès qu'il y a une image. Le test
        // reste pour que la lecture du type ne suggère pas un chemin « présumé chaud » — il n'y en a
        // aucun, parce qu'un tel chemin ramènerait le gel sans que rien ne le signale.
        const isWarm =
          !entry || entry.decodeUnusable || now - entry.decodedAt < WARM_THRESHOLD_MS;

        if (isWarm) {
          ctx.drawImage(this.image, drawX, drawY, drawWidth, drawHeight);
          this._lastPaintedImage = this.image;
          // Une peinture pleine taille réussie repousse l'échéance : pendant l'interaction continue,
          // l'état ne redevient jamais froid, donc la doublure n'apparaît jamais.
          if (entry && entry.decodedAt !== TOUJOURS_CHAUDE) entry.decodedAt = now;
          if (this.currentContextKey) {
            this.retainedContextKey = this.currentContextKey;
            this.retainedImage = this.image;
            this.retainedEntry = entry;
          }
        } else {
          // Chemin froid. La doublure si elle existe, sinon l'image précédente de la même carte
          // (bascule de variante sans flash), sinon la vignette floue (G-2), sinon le fond neutre
          // déjà peint — jamais un `drawImage` pleine taille synchrone.
          if (entry.thumbnail) {
            ctx.drawImage(entry.thumbnail, drawX, drawY, drawWidth, drawHeight);
            this._lastPaintedImage = entry.thumbnail;
          } else if (
            !(
              this.retainedImage !== this.image &&
              this._drawRetained(ctx, width, height, now)
            )
          ) {
            if (!transparent) this._drawPreview(ctx, width, height);
          }

          if (!entry.decodePending) {
            entry.decodePending = true;
            const image = this.image;
            // ⭐ L'horloge est relue **à la résolution**, jamais celle de cette frame-ci. Avec le
            // `now` capturé, un décodage plus long que WARM_THRESHOLD_MS — 245 Mio sur la tablette,
            // ce n'est pas une hypothèse d'école — laissait l'état froid à la frame suivante, qui
            // relançait un décodage : la boucle infinie que le §4.4 du brief interdit.
            const settle = () => {
              entry.decodedAt = this.clock();
              entry.decodePending = false;
              this.invalidate();
            };
            if (typeof image.decode === 'function') {
              image.decode().then(settle, () => {
                // Un décodage en échec ne rend PAS l'image chaude — sinon la frame suivante la
                // repeindrait en pleine taille et en synchrone, ramenant le gel par le chemin
                // d'erreur. Mais il ne doit pas non plus être retenté à chaque frame : on renonce
                // à `decode()` pour cette image et on repasse au comportement d'avant le chantier,
                // qui est mauvais mais borné. Une seule invalidation, aucune boucle.
                entry.decodeUnusable = true;
                entry.decodePending = false;
                this.invalidate();
              });
            } else {
              // Navigateur sans `decode()`, ou objet-image de test : même renoncement explicite.
              entry.decodeUnusable = true;
              entry.decodePending = false;
              this.invalidate();
            }
          }
        }
      }
    } else if (this.status === 'loading') {
      // Bascule de variante sur le même étage : garder la variante précédente affichée le temps
      // du téléchargement ; sinon vignette floue G-2 (ou fond neutre).
      if (!this._drawRetained(ctx, width, height, now) && !transparent) {
        this._drawPreview(ctx, width, height);
      }
    } else if (this.status === 'error') {
      // Média de variante en échec : si l'étage avait déjà une image prête, la conserver à
      // l'écran pour éviter tout écran noir silencieux (retour possible à la variante d'origine).
      const repliDessine = this._drawRetained(ctx, width, height, now);
      if (!repliDessine && !transparent && options.role === 'gm') {
        ctx.fillStyle = '#fff';
        ctx.font = '16px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        // « Retirée du stockage » : I-8, une carte de pack décochée dans l'outil de cartes. Recochée,
        // elle revient à la même adresse et ce même geste la recharge.
        ctx.fillText('Carte indisponible (hors ligne, ou retirée du stockage en ligne) — réessayez le chargement', width / 2, height / 2);
      }
    }
    ctx.restore();
  }
}
