// @ts-check
import { fetchAvecJeton, poserSourceAvecJeton, RESOLVEUR_NEUTRE } from '../../core/accesPacks.js';
import {
  STACK_CUTOUT_ALPHA_THRESHOLD,
  STACK_CUTOUT_MASK_MAX_DIM,
} from '../../core/constants.js';
import {
  overlayImageUrlFor,
  resolveLevelStack,
  roofImageUrlFor,
  roofMaskUrlFor,
} from '../../core/schema.js';

/** @typedef {import('../../core/accesPacks.js').ResolveurUrl} ResolveurUrl */
/** @typedef {HTMLImageElement | ImageBitmap} DrawableImage */
/**
 * Image à précharger pour la pile courante (O4) : `crossOrigin` comme le chargement affiché qui la
 * demandera, `alphaMask` quand son canal alpha sert au test d'occlusion (découpes, emprise des toits),
 * `maskOnly` quand elle ne sert **qu'à** ce test — l'emprise des toits n'est jamais tracée, sa
 * pyramide serait ~158 Mio décodés pour rien (lot 2).
 * @typedef {{ url: string, crossOrigin?: string, alphaMask?: boolean, maskOnly?: boolean }} PrefetchRequest
 */

const BACKGROUND_CACHE_LIMIT = 8;
const THUMBNAIL_MAX_DIM = 1024;
const WARM_THRESHOLD_MS = 4000;

/**
 * Nombre de doublures conservées **sur le chemin de repli** (octets illisibles), et c'est une
 * contrainte de **mémoire**, pas de cache.
 *
 * Une doublure de 1024 px fait ~3,9 Mio décodés. Le cache d'images en garde huit entrées : y
 * attacher une doublure par entrée retiendrait ~31 Mio, alors que le critère 5 du chantier P plafonne
 * à 8 Mio. Deux doublures font 7,8 Mio, et deux suffisent — l'étage courant et celui d'où l'on
 * vient. Au-delà, l'`ImageBitmap` est **fermé** : il tient de la mémoire hors tas que le ramasse-
 * miettes ne rendra pas de lui-même. Sur le chemin des octets, la doublure est le niveau ⅛ de la
 * pyramide (voir `PYRAMID_SCALES`).
 */
const THUMBNAIL_KEEP = 2;

/**
 * Échelles de la pyramide d'une image (lot 2 des lenteurs de rendu, « solution 2 » de l'audit du
 * 17/12/2026, variante pAF/pABF), croissantes : ⅛, ¼, ½ et pleine taille.
 *
 * Chaque niveau est un `ImageBitmap` tiré des octets d'**un seul** téléchargement par
 * `createImageBitmap` ; le décodage du format se fait **hors du fil principal**. Le tracé prend le
 * plus petit niveau qui couvre l'échelle écran (`pyramidScaleFor`) : plus aucun `drawImage` d'un
 * `HTMLImageElement` pleine taille, donc plus aucun décodage paresseux de 30 Mpx dans l'image
 * d'animation (C1, 190–300 ms par image et par palier sur PC), ni de second décodage après
 * `image.decode()` (C6). Le niveau ⅛ sert de doublure, et le masque d'occlusion se lit sur le plus
 * petit niveau qui le couvre.
 *
 * ⚠ Le **redimensionnement**, lui, se fait sur le fil principal (Chrome, relevé le 18/12/2026 sur une
 * image de 4620 × 6440, PC ×1 / ×6 de ralentissement) : ½ en qualité `medium` bloque 95 / 970 ms, ¼
 * 36 / 272 ms, ⅛ 18 / 151 ms ; la pleine taille, sans redimensionnement, 5 / 8 ms. D'où les recettes
 * de `runPump` : ½ en `low` (une division exacte par deux en bilinéaire EST une moyenne 2 × 2 :
 * écart ≤ 1/255 avec `medium`), 30 / 225 ms ; ¼ **dérivé du ½** en `low`, 7 / 50 ms, au lieu d'un
 * second décodage (écart moyen 0,6/255 avec `medium`) ; ⅛ en `medium`, tiré des octets dès le
 * départ pour la doublure — en `low` directement, il crénelle (écarts jusqu'à 144/255).
 */
export const PYRAMID_SCALES = Object.freeze([0.125, 0.25, 0.5, 1]);
/** Le niveau ⅛ : doublure de l'image, hors plafond (~1,9 Mio pour 30 Mpx). */
const DOUBLURE_SCALE = PYRAMID_SCALES[0];
/** Le niveau ¼, qu'on dérive du ½ quand il est là. */
const QUARTER_SCALE = PYRAMID_SCALES[1];
/** Le niveau ½ : réduction exacte par deux, faite en bilinéaire (`low`). */
const HALF_SCALE = PYRAMID_SCALES[2];

/**
 * Plafond des images **résidentes en grande résolution** — niveaux ¼, ½ et pleine taille, ~156 Mio
 * décodés pour une image de 4620 × 6440 (119 + 30 + 7,4) —, et il n'est pas arbitraire.
 *
 * 4, c'est le nombre d'images **tracées** de la plus grosse pile du pilote (Heart of the Village,
 * lot A, relevé le 17/12/2026 sur les trois scènes) : fond du RDC, toits, découpes des 2e et 3e
 * étages ; en hiver, fond (qui sert aussi de toits), superposition et les deux découpes. L'emprise
 * des toits n'est jamais tracée (`maskOnly`) : elle ne prend pas de place. Moins de 4, et le
 * préchargement de la pile (O4) ne tiendrait pas : le premier passage à un étage redécoderait. Plus
 * de 4, et une ancienne variante resterait décodée à côté de la nouvelle, pour ~156 Mio chacune.
 * Prix au plafond : ~625 Mio pour quatre images de 30 Mpx — celui accepté à l'essai sur la
 * tablette, lu par la sonde (`decodedImageMemory`).
 *
 * Au-delà, une image qu'aucune place ne peut accueillir retombe sur le chemin d'avant (`<img>`,
 * `decode()`), juste et lent — jamais une carte floue à demeure.
 */
export const PYRAMID_RESIDENT_LIMIT = 4;

/** Repos de la carte (aucune image dessinée) avant d'envoyer un niveau à la carte graphique. */
const GPU_UPLOAD_REST_MS = 200;
/** Côté de la toile des envois : en dessous de ~128 px, Chrome dessine sans la carte graphique. */
const GPU_UPLOAD_CANVAS_PX = 256;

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
 * @typedef {{ width: number, height: number, alpha: Uint8Array }} AlphaMask
 * @typedef {{
 *   status: 'loading'|'ready'|'error',
 *   image: HTMLImageElement|null,
 *   thumbnail: ImageBitmap|null,
 *   decodedAt: number,
 *   decodePending: boolean,
 *   decodeUnusable: boolean,
 *   error: Error|null,
 *   promise: Promise<HTMLImageElement>,
 *   url?: string,
 *   resolveUrl?: ResolveurUrl,
 *   crossOrigin?: string,
 *   adopted?: boolean,
 *   thumbnailPending?: boolean,
 *   thumbnailDeferred?: boolean,
 *   alphaMaskWanted?: boolean,
 *   bytes?: Blob|null,
 *   levels?: Map<number, ImageBitmap>,
 *   failedScales?: Set<number>,
 *   pyramidUnusable?: boolean,
 *   hasSlot?: boolean,
 *   lastNeed?: number|null,
 *   lastUse?: number,
 *   watchers?: Set<BackgroundLayer>,
 *   maskOnly?: boolean,
 *   maskWaiters?: Array<(mask: AlphaMask|null) => void>,
 *   overCap?: boolean
 * }} CacheEntry
 *
 * `url` et `resolveUrl` : l'adresse nue de l'image et son résolveur (jeton des packs, lot L3).
 * `adopted` : une couche affichée a demandé l'image ; faux tant qu'elle n'est que préchargée (O4).
 * `thumbnailDeferred` : image préchargée puis affichée, dont la doublure attend son premier décodage
 * (chemin de repli seulement).
 * `alphaMaskWanted` : son masque alpha se prépare hors fil (O3).
 * Lot 2 — `bytes` : les octets du seul téléchargement, d'où se décode la pyramide ; `null` sur le
 * chemin de repli. `levels` : niveaux décodés par échelle. `hasSlot` : une des
 * `PYRAMID_RESIDENT_LIMIT` places en grande résolution. `lastNeed` : échelle écran du dernier tracé.
 * `watchers` : couches qui l'affichent ou l'attendent. `maskOnly` : jamais tracée (emprise).
 * `overCap` : affichée sans place libre, le plafond étant tenu par des images affichées — elle
 * passe par le chemin d'avant jusqu'à ce que son niveau soit décodé.
 */

/** @type {Map<string, CacheEntry>} */
const imageCache = new Map();

/**
 * Images préchargées pour la pile courante (O4, audit du 17/12/2026), **hors** du LRU.
 *
 * ⛔ Hors du LRU exprès. Y entrer aurait deux effets, tous deux visibles : les doublures étant
 * limitées aux `THUMBNAIL_KEEP` entrées les plus récentes, les images préchargées prendraient leurs
 * places à celles qu'on affiche — après chaque pause de plus de 4 s, la carte affichée repasserait
 * par le fond neutre au lieu de la doublure ; et huit entrées au plus, ce sont des images affichées
 * évincées par des images qu'on n'affiche pas. Une entrée préchargée n'entre donc dans le LRU que
 * quand une couche la demande (`load`), comme si elle venait d'arriver du réseau. Le magasin ne
 * garde que la pile courante : il est élagué à chaque changement de pile ou de variante.
 *
 * @type {Map<string, CacheEntry>}
 */
const prefetchStore = new Map();
let prefetchSignature = '';
let prefetchGeneration = 0;
/** @type {Promise<void>} */
let prefetchRun = Promise.resolve();

/**
 * Images vivantes décodées par cette couche (niveaux de pyramide, doublures de repli), avec leur
 * poids `largeur × hauteur × 4`. C'est ce que lit la sonde : un `ImageBitmap` tient de la mémoire
 * hors tas que le ramasse-miettes ne rend pas tant qu'il n'est pas fermé.
 * @type {Map<ImageBitmap, number>}
 */
const liveBitmaps = new Map();
/**
 * Dimensions de l'image source d'un niveau de pyramide : un niveau se cadre comme l'image entière,
 * sans l'erreur d'arrondi de ses propres dimensions (578 × 805 n'a pas tout à fait le rapport de
 * 4620 × 6440 — 0,09 %, soit 4 px de carte au bord d'une découpe).
 * @type {WeakMap<object, { width: number, height: number }>}
 */
const levelSource = new WeakMap();
/** Entrée de cache d'un élément `<img>` chargé par cette couche. @type {WeakMap<object, CacheEntry>} */
const imageEntries = new WeakMap();
/** Un seul décodage de pyramide à la fois : ~119 Mo transitoires par image de 30 Mpx. */
let pyramidBusy = false;
/** Horloge logique des usages (tracé, préchargement) : l'ordre suffit, pas la durée. */
let useCounter = 0;
/**
 * Image d'animation du dernier tracé. Une couche n'affiche une image que si elle a été tracée
 * **dans la dernière image d'animation** : la couche d'un étage qu'on a quitté n'est plus appelée,
 * et sa dernière image ne doit pas rester protégée de l'éviction pour autant.
 */
let latestFrame = -Infinity;
let fallbackFrame = 0;
let fallbackFrameOpen = false;
/** Une pompe est déjà programmée pour la fin de la tâche en cours. */
let pumpScheduled = false;
/**
 * Niveaux déjà tracés au moins une fois, donc déjà envoyés à la carte graphique (à l'écran, ou à
 * l'avance par `sendNextLevelToGpu`).
 * @type {WeakSet<ImageBitmap>}
 */
const levelsOnGpu = new WeakSet();
/** @type {ReturnType<typeof setTimeout>|null} */
let gpuTimer = null;
/** Petite toile hors écran qui sert aux envois à l'avance. @type {HTMLCanvasElement|null} */
let gpuCanvas = null;

/**
 * Horodatage de l'image d'animation courante : `document.timeline.currentTime` est le même pour
 * tous les tracés d'une même image. Sans lui (Node), une tâche synchrone tient lieu d'image : le
 * compteur n'avance qu'une fois par tâche.
 * @returns {number}
 */
function frameStamp() {
  const time = typeof document !== 'undefined' ? document.timeline?.currentTime : null;
  if (typeof time === 'number') return time;
  if (!fallbackFrameOpen) {
    fallbackFrameOpen = true;
    fallbackFrame++;
    queueMicrotask(() => {
      fallbackFrameOpen = false;
    });
  }
  return fallbackFrame;
}

/**
 * Dimensions d'une image ramenée dans un carré de `maxDim`, proportions gardées, jamais agrandie.
 *
 * @param {number} srcW
 * @param {number} srcH
 * @param {number} maxDim
 * @returns {{ width: number, height: number }}
 */
function fitWithin(srcW, srcH, maxDim) {
  if (Math.max(srcW, srcH) <= maxDim) return { width: srcW, height: srcH };
  return srcW >= srcH
    ? { width: maxDim, height: Math.max(1, Math.round((srcH / srcW) * maxDim)) }
    : { width: Math.max(1, Math.round((srcW / srcH) * maxDim)), height: maxDim };
}

/**
 * Dimensions d'un niveau de pyramide.
 * @param {number} srcW @param {number} srcH @param {number} scale
 * @returns {{ width: number, height: number }}
 */
function levelSize(srcW, srcH, scale) {
  if (scale >= 1) return { width: srcW, height: srcH };
  return { width: Math.max(1, Math.round(srcW * scale)), height: Math.max(1, Math.round(srcH * scale)) };
}

/**
 * Octets d'une image par `fetch`. Le jeton des packs passe par le même résolveur que l'image, avec
 * son nouvel essai sur 401 (lot L3).
 *
 * @param {string} url URL nue
 * @param {ResolveurUrl} resolveUrl
 * @returns {Promise<Blob>}
 */
async function fetchImageBytes(url, resolveUrl) {
  if (typeof fetch !== 'function') throw new Error('fetch indisponible');
  const response = await fetchAvecJeton(url, resolveUrl);
  if (!response.ok) throw new Error(`Octets de l’image refusés (HTTP ${response.status})`);
  return response.blob();
}

/**
 * Le chemin des octets est-il praticable ? Il faut lire les octets (`fetch`), les décoder hors fil
 * (`createImageBitmap`) et en nourrir l'élément `<img>` sans nouvelle requête (`blob:`).
 */
function bytesPathAvailable() {
  return (
    typeof fetch === 'function' &&
    typeof createImageBitmap === 'function' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  );
}

/** @param {ImageBitmap} bitmap @returns {ImageBitmap} */
function trackBitmap(bitmap) {
  liveBitmaps.set(bitmap, (bitmap.width || 0) * (bitmap.height || 0) * 4);
  return bitmap;
}

/** @param {ImageBitmap|null|undefined} bitmap */
function closeBitmap(bitmap) {
  if (!bitmap) return;
  liveBitmaps.delete(bitmap);
  if (typeof bitmap.close === 'function') bitmap.close();
}

/** @param {CacheEntry|null|undefined} entry */
function releaseThumbnail(entry) {
  if (!entry || !entry.thumbnail) return;
  closeBitmap(entry.thumbnail);
  entry.thumbnail = null;
}

/** Entrées vivantes : celles du LRU et celles de la pile préchargée, chacune une fois. */
function liveEntries() {
  /** @type {Set<CacheEntry>} */
  const entries = new Set(imageCache.values());
  for (const entry of prefetchStore.values()) entries.add(entry);
  return [...entries];
}

/** @param {CacheEntry} entry */
function isLive(entry) {
  return Boolean(entry.url) && (imageCache.get(entry.url ?? '') === entry || prefetchStore.get(entry.url ?? '') === entry);
}

/** @param {CacheEntry} entry @param {AlphaMask|null} mask */
function resolveMaskWaiters(entry, mask) {
  const waiters = entry.maskWaiters;
  if (!waiters || waiters.length === 0) return;
  entry.maskWaiters = [];
  for (const resolve of waiters) resolve(mask);
}

/**
 * Ferme les niveaux ¼, ½ et pleine taille d'une entrée et lui retire sa place. La doublure (⅛)
 * reste : l'image repasse par elle, floue, le temps d'un décodage si on la réaffiche.
 * @param {CacheEntry} entry
 */
function releaseLargeLevels(entry) {
  for (const [scale, bitmap] of [...(entry.levels ?? [])]) {
    if (scale <= DOUBLURE_SCALE) continue;
    closeBitmap(bitmap);
    entry.levels?.delete(scale);
  }
  entry.hasSlot = false;
}

/**
 * Une entrée sortie du LRU **et** de la pile ne sert plus à personne : tous ses `ImageBitmap` sont
 * fermés et ses octets lâchés. Sans cela, chaque changement de scène ou de variante laisserait sa
 * pyramide derrière lui — de la mémoire hors tas que rien ne rendrait.
 * @param {CacheEntry|null|undefined} entry
 */
function forget(entry) {
  if (!entry || isLive(entry)) return;
  for (const bitmap of entry.levels?.values() ?? []) closeBitmap(bitmap);
  entry.levels?.clear();
  entry.hasSlot = false;
  entry.bytes = null;
  releaseThumbnail(entry);
  resolveMaskWaiters(entry, null);
}

/** @param {string} url @param {CacheEntry} entry */
function remember(url, entry) {
  const previous = imageCache.get(url);
  imageCache.delete(url);
  imageCache.set(url, entry);
  if (previous && previous !== entry) forget(previous);
  while (imageCache.size > BACKGROUND_CACHE_LIMIT) {
    const oldest = imageCache.keys().next().value;
    if (oldest === undefined) break;
    const evicted = imageCache.get(oldest);
    imageCache.delete(oldest);
    // Garde-fou et non chemin d'exécution pour la doublure de repli : tant que `THUMBNAIL_KEEP` est
    // inférieur à `BACKGROUND_CACHE_LIMIT`, l'élagage ci-dessous l'a déjà fermée.
    releaseThumbnail(evicted);
    // Pyramide : fermée si l'entrée n'est pas non plus dans la pile préchargée.
    forget(evicted);
  }

  // Les doublures de repli des entrées les plus anciennes sont libérées même quand l'entrée reste en
  // cache : c'est le budget mémoire de `THUMBNAIL_KEEP`, pas la taille du cache, qui décide. Une
  // entrée sans doublure reste parfaitement utilisable — elle repasse simplement par le fond neutre
  // le temps d'un décodage.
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
 * Doublure basse résolution (≤ 1024 px) du **chemin de repli** — octets illisibles : pack sans CORS,
 * jeton refusé, réseau. Elle est tirée de l'élément `<img>`, donc décodée sur le fil principal
 * (C5) : c'est le chemin d'avant l'audit, lent mais juste. ⛔ Pas de nouvelle lecture des octets :
 * ils viennent d'être refusés, et le lot 2 n'admet qu'un téléchargement par image. Sur le chemin
 * des octets, la doublure est le niveau ⅛ de la pyramide.
 *
 * @param {CacheEntry} entry
 */
function createThumbnailAsync(entry) {
  const image = entry.image;
  // L'emprise des toits n'est jamais tracée : une doublure serait un décodage pour rien.
  if (!image || entry.bytes || entry.maskOnly || entry.thumbnail || entry.thumbnailPending) return;
  if (typeof createImageBitmap !== 'function') return;
  const srcW = image.naturalWidth || image.width || 0;
  const srcH = image.naturalHeight || image.height || 0;
  if (srcW <= 0 || srcH <= 0) return;

  const size = fitWithin(srcW, srcH, THUMBNAIL_MAX_DIM);
  entry.thumbnailPending = true;
  Promise.resolve()
    .then(() => createImageBitmap(image, { resizeWidth: size.width, resizeHeight: size.height }))
    .then((bitmap) => {
      entry.thumbnail = trackBitmap(bitmap);
    })
    .catch(() => {
      entry.thumbnail = null;
    })
    .finally(() => {
      entry.thumbnailPending = false;
    });
}

// ── Pyramide (lot 2) ─────────────────────────────────────────────────────────────────────────

/**
 * Échelle de la pyramide **adéquate** pour une échelle écran `need` (pixels écran par pixel
 * d'image) : le plus petit niveau qui la couvre. Au-delà de ½ — et donc aussi au-delà de 1:1, la
 * toile joueurs étant à ×1,5 au zoom maximal —, la pleine taille : aucun niveau plus grand n'existe,
 * et retomber sur l'élément `<img>` y ramenait le décodage paresseux à chaque zoom (380–480 ms,
 * piège mesuré par l'audit, §2.2).
 *
 * @param {number} need
 * @returns {number}
 */
export function pyramidScaleFor(need) {
  if (!Number.isFinite(need) || need <= 0) return 1;
  if (need > 0.5) return 1;
  for (const scale of PYRAMID_SCALES) {
    // Tolérance d'arrondi : 0,25 calculé 0,2500000001 reste le niveau ¼.
    if (scale >= need * (1 - 1e-6)) return scale;
  }
  return 1;
}

/**
 * Niveau à tracer parmi ceux qui existent, pour une échelle écran `need` : le niveau adéquat s'il est
 * là ; sinon le plus petit niveau plus grand (net, un peu plus cher) ; sinon le plus grand niveau
 * plus petit (flou, le temps que l'adéquat se décode) ; sinon rien.
 *
 * @param {Iterable<number>} available échelles décodées
 * @param {number} need
 * @returns {{ scale: number, sharp: boolean }|null}
 */
export function choosePyramidLevel(available, need) {
  const wanted = pyramidScaleFor(need);
  const scales = [...available].sort((a, b) => a - b);
  if (scales.includes(wanted)) return { scale: wanted, sharp: true };
  const larger = scales.find((scale) => scale > wanted);
  if (larger !== undefined) return { scale: larger, sharp: true };
  const smaller = scales.filter((scale) => scale < wanted).pop();
  return smaller === undefined ? null : { scale: smaller, sharp: false };
}

/**
 * Échelle écran d'un tracé : pixels de la toile par pixel de l'image, transformation du contexte
 * comprise (résolution de la toile, zoom de la caméra).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} drawWidth largeur tracée, en pixels carte
 * @param {number} sourceWidth largeur de l'image
 */
function deviceScaleOf(ctx, drawWidth, sourceWidth) {
  let k = 1;
  if (typeof ctx.getTransform === 'function') {
    const m = ctx.getTransform();
    k = Math.hypot(m.a, m.b);
  }
  return sourceWidth > 0 ? (k * drawWidth) / sourceWidth : 1;
}

/** @param {CacheEntry} entry @returns {{ width: number, height: number }|null} */
function entrySourceSize(entry) {
  const image = entry.image;
  if (!image) return null;
  const width = image.naturalWidth || image.width || 0;
  const height = image.naturalHeight || image.height || 0;
  return width > 0 && height > 0 ? { width, height } : null;
}

/**
 * Plus petite échelle dont le niveau couvre le masque alpha compact (`≤ STACK_CUTOUT_MASK_MAX_DIM`),
 * donc qui le donne sans perte : ⅛ pour une image de 30 Mpx (578 × 805 pour un masque 367 × 512).
 * @param {CacheEntry} entry
 * @returns {number|null}
 */
function maskScaleOf(entry) {
  const source = entrySourceSize(entry);
  if (!source) return null;
  const mask = fitWithin(source.width, source.height, STACK_CUTOUT_MASK_MAX_DIM);
  for (const scale of PYRAMID_SCALES) {
    if (entry.failedScales?.has(scale)) continue;
    const level = levelSize(source.width, source.height, scale);
    if (level.width >= mask.width && level.height >= mask.height) return scale;
  }
  return null;
}

/**
 * Masque alpha compact lu sur un niveau de pyramide — une petite image, déjà décodée hors fil.
 * @param {CacheEntry} entry
 * @param {ImageBitmap} bitmap
 */
function maskFromLevel(entry, bitmap) {
  const image = entry.image;
  // Une tentative par demande, quelle qu'en soit l'issue : un masque illisible ne doit pas faire
  // redécoder son niveau en boucle (l'emprise ne garde pas ce niveau).
  entry.alphaMaskWanted = false;
  if (!image || cutoutAlphaMaskCache.has(image)) {
    resolveMaskWaiters(entry, image ? (cutoutAlphaMaskCache.get(image) ?? null) : null);
    return;
  }
  const size = alphaMaskSize(image);
  if (!size || typeof document === 'undefined') {
    // Rien à préparer ici : le chemin synchrone reste en place, et l'attente est tranchée.
    resolveMaskWaiters(entry, null);
    return;
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Contexte 2D indisponible');
    ctx.drawImage(bitmap, 0, 0, size.width, size.height);
    const data = ctx.getImageData(0, 0, size.width, size.height).data;
    const alpha = new Uint8Array(size.width * size.height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
    cutoutAlphaMaskCache.set(image, { width: size.width, height: size.height, alpha });
  } catch (err) {
    // Pas de masque préparé : le chemin synchrone reste en place, rien d'autre ne change.
    console.warn('[background] Masque alpha depuis la pyramide impossible, chemin synchrone conservé :', err);
  }
  resolveMaskWaiters(entry, cutoutAlphaMaskCache.get(image) ?? null);
}

/**
 * Prépare le masque depuis un niveau déjà décodé qui le couvre, s'il y en a un.
 * @param {CacheEntry} entry
 * @returns {boolean} vrai si le masque est prêt (ou définitivement tranché)
 */
function maskFromExistingLevels(entry) {
  const image = entry.image;
  if (!image) return false;
  if (cutoutAlphaMaskCache.has(image)) {
    resolveMaskWaiters(entry, cutoutAlphaMaskCache.get(image) ?? null);
    return true;
  }
  // Le niveau du masque, et lui seul : lire la pleine taille parce qu'elle serait arrivée la
  // première, ce serait réduire 30 Mpx sur le fil principal — le coût qu'on retire.
  const scale = maskScaleOf(entry);
  const bitmap = scale === null ? null : entry.levels?.get(scale);
  if (!bitmap) return false;
  maskFromLevel(entry, bitmap);
  return true;
}

/**
 * Rang d'une entrée pour l'attribution des places : 2 affichée (ou attendue) par une couche,
 * 1 dans la pile préchargée, 0 sinon (ancienne variante encore dans le LRU).
 * @param {CacheEntry} entry
 */
function rankOf(entry) {
  for (const layer of entry.watchers ?? []) {
    if (layer.renderedFrame === latestFrame) return 2;
  }
  return entry.url && prefetchStore.get(entry.url) === entry ? 1 : 0;
}

/**
 * Une place en grande résolution pour `entry` : libre, ou prise à une entrée de rang inférieur (à
 * rang égal, la moins récemment utilisée). ⛔ Jamais à une image affichée. `evict` faux : simple
 * question, rien ne bouge.
 *
 * @param {CacheEntry} entry
 * @param {boolean} evict
 * @returns {boolean}
 */
function slotFor(entry, evict) {
  if (entry.hasSlot) return true;
  const holders = liveEntries().filter((e) => e.hasSlot);
  if (holders.length < PYRAMID_RESIDENT_LIMIT) {
    if (evict) entry.hasSlot = true;
    return true;
  }
  const rank = rankOf(entry);
  const use = entry.lastUse ?? 0;
  /** @type {CacheEntry|null} */
  let victim = null;
  for (const holder of holders) {
    const r = rankOf(holder);
    if (r >= 2) continue;
    if (r > rank || (r === rank && (holder.lastUse ?? 0) >= use)) continue;
    if (
      !victim ||
      r < rankOf(victim) ||
      (r === rankOf(victim) && (holder.lastUse ?? 0) < (victim.lastUse ?? 0))
    ) {
      victim = holder;
    }
  }
  if (!victim) return false;
  if (evict) {
    releaseLargeLevels(victim);
    entry.hasSlot = true;
  }
  return true;
}

/** @param {CacheEntry} entry @param {number} scale */
function canBuild(entry, scale) {
  return !entry.levels?.has(scale) && !entry.failedScales?.has(scale);
}

/** @param {CacheEntry} entry @param {number} scale */
function slotAllows(entry, scale) {
  return scale <= DOUBLURE_SCALE || slotFor(entry, true);
}

/**
 * Le ¼ d'une image qui n'a pas encore son ½ passe par le ½ : un décodage des octets réduit en `low`
 * (30 ms de fil principal sur PC), dont le ¼ se dérive ensuite pour 7 ms — au lieu d'un ¼ tiré des
 * octets en `medium` (36 ms), puis d'un ½ (95 ms). Le ½ est net lui aussi pour l'échelle du ¼, et il
 * prend la même place au plafond. Pas pour une emprise : elle ne garde aucun niveau.
 *
 * @param {CacheEntry} entry
 * @param {number} scale
 * @returns {{ entry: CacheEntry, scale: number }}
 */
function viaHalf(entry, scale) {
  const halfFirst =
    scale === QUARTER_SCALE && !entry.maskOnly && !entry.levels?.has(HALF_SCALE) && canBuild(entry, HALF_SCALE);
  return { entry, scale: halfFirst ? HALF_SCALE : scale };
}

/**
 * Prochain niveau à décoder, ou `null`. Dans l'ordre :
 *   1. le niveau adéquat d'une image **affichée** qui ne l'a pas encore — c'est ce qui est flou à
 *      l'écran ;
 *   2. le niveau qui donne son masque d'occlusion à une image qui l'attend ;
 *   3. par échelle croissante — doublures d'abord —, les niveaux des images affichées puis de la
 *      pile préchargée.
 * Une image chargée mais pas encore tracée attend son premier tracé : c'est lui qui dit quel niveau
 * presse.
 *
 * @returns {{ entry: CacheEntry, scale: number }|null}
 */
function nextPyramidJob() {
  const ready = liveEntries().filter(
    (e) => e.status === 'ready' && e.image && e.bytes && e.levels && !e.pyramidUnusable
  );
  const byUse = (/** @type {CacheEntry} */ a, /** @type {CacheEntry} */ b) => (b.lastUse ?? 0) - (a.lastUse ?? 0);

  for (const entry of ready.filter((e) => rankOf(e) === 2 && e.lastNeed != null).sort(byUse)) {
    const need = /** @type {number} */ (entry.lastNeed);
    if (choosePyramidLevel(entry.levels?.keys() ?? [], need)?.sharp) continue;
    for (const scale of PYRAMID_SCALES) {
      if (scale < pyramidScaleFor(need) || !canBuild(entry, scale)) continue;
      if (slotAllows(entry, scale)) return viaHalf(entry, scale);
      // Plafond tenu par des images toutes affichées : celle-ci repasse par le chemin d'avant,
      // juste et lent, jusqu'à ce qu'une place se libère — jamais floue à demeure.
      if (!entry.overCap) {
        entry.overCap = true;
        for (const layer of entry.watchers ?? []) layer.invalidate();
      }
      break;
    }
  }

  for (const entry of ready) {
    if (!entry.alphaMaskWanted || !entry.image || cutoutAlphaMaskCache.has(/** @type {object} */ (entry.image))) continue;
    if (maskFromExistingLevels(entry)) continue;
    const scale = maskScaleOf(entry);
    if (scale === null || !canBuild(entry, scale)) continue;
    // Une emprise ne garde aucun niveau : celui du masque est fermé sitôt lu, il ne prend pas de place.
    if (entry.maskOnly || slotAllows(entry, scale)) return viaHalf(entry, scale);
  }

  const eager = ready
    .filter((e) => !e.maskOnly && rankOf(e) >= 1)
    .sort((a, b) => rankOf(b) - rankOf(a) || byUse(a, b));
  for (const scale of PYRAMID_SCALES) {
    for (const entry of eager) {
      if (canBuild(entry, scale) && slotAllows(entry, scale)) return viaHalf(entry, scale);
    }
  }
  return null;
}

/**
 * Range un niveau décodé : gardé (et compté) s'il a encore un usage, sinon fermé sur-le-champ.
 * Les couches qui affichent l'image redemandent une image **seulement si le niveau change ce
 * qu'elles traceraient** : les niveaux qui arrivent en arrière-plan ne réveillent pas la boucle.
 *
 * @param {CacheEntry} entry
 * @param {number} scale
 * @param {ImageBitmap} bitmap
 */
function adoptLevel(entry, scale, bitmap) {
  const source = entrySourceSize(entry);
  if (source) levelSource.set(bitmap, source);
  if (entry.alphaMaskWanted && entry.image && !cutoutAlphaMaskCache.has(entry.image) && scale === maskScaleOf(entry)) {
    maskFromLevel(entry, bitmap);
  }
  const keep =
    isLive(entry) &&
    Boolean(entry.bytes) &&
    !entry.maskOnly &&
    (scale <= DOUBLURE_SCALE || entry.hasSlot === true);
  if (!keep || !entry.levels) {
    bitmap.close();
    return;
  }
  const need = entry.lastNeed;
  const before = need == null ? null : choosePyramidLevel(entry.levels.keys(), need);
  entry.levels.set(scale, trackBitmap(bitmap));
  const after = need == null ? null : choosePyramidLevel(entry.levels.keys(), need);
  let changed = before?.scale !== after?.scale || before?.sharp !== after?.sharp;
  if (entry.overCap && after?.sharp) {
    // Une place s'est libérée et le niveau voulu est là : retour à la pyramide.
    entry.overCap = false;
    changed = true;
  }
  if (changed) {
    for (const layer of entry.watchers ?? []) layer.invalidate();
  }
}

/**
 * Lance le prochain décodage de pyramide s'il n'y en a pas déjà un en vol. **Un seul à la fois** :
 * chacun décode l'image entière hors du fil principal (~119 Mo transitoires pour 30 Mpx) ; plusieurs
 * de front au préchargement d'une pile, c'est la mémoire de la tablette qu'on mettrait en jeu.
 * N'invalide jamais en synchrone : `render` peut l'appeler.
 */
function pumpPyramids() {
  if (pumpScheduled || !bytesPathAvailable()) return;
  pumpScheduled = true;
  // ⭐ Différée à la fin de la tâche, donc **après l'image entière** : une couche tracée tôt dans
  // l'image ne sait pas encore si celle d'à côté va se tracer à son tour. Décider des places au
  // milieu de l'image, c'était prendre la sienne à une image encore affichée.
  queueMicrotask(() => {
    pumpScheduled = false;
    runPump();
  });
}

/** Lance le décodage du prochain niveau, s'il y en a un et qu'aucun autre n'est en vol. */
function runPump() {
  if (pyramidBusy) return;
  scheduleGpuUpload();
  const job = nextPyramidJob();
  if (!job) return;
  const { entry, scale } = job;
  const source = entrySourceSize(entry);
  const bytes = entry.bytes;
  if (!source || !bytes) return;
  pyramidBusy = true;
  const size = levelSize(source.width, source.height, scale);
  const resize = { resizeWidth: size.width, resizeHeight: size.height };
  // Recettes et coûts de fil principal : voir `PYRAMID_SCALES`.
  const half = scale === QUARTER_SCALE ? entry.levels?.get(HALF_SCALE) : undefined;
  const decoding =
    scale >= 1
      ? createImageBitmap(bytes)
      : half
        ? createImageBitmap(half, { ...resize, resizeQuality: 'low' })
        : createImageBitmap(bytes, { ...resize, resizeQuality: scale === HALF_SCALE ? 'low' : 'medium' });
  decoding
    .then(
      (bitmap) => adoptLevel(entry, scale, bitmap),
      (err) => {
        // Niveau indécodable (mémoire, format) : on ne le retente pas. Sans aucun niveau, l'image
        // retombe tout entière sur le chemin d'avant (`<img>`, `decode()`), juste et lent.
        (entry.failedScales ??= new Set()).add(scale);
        if ((entry.levels?.size ?? 0) === 0 && scale <= DOUBLURE_SCALE) entry.pyramidUnusable = true;
        console.warn(`[background] Niveau ${scale} de la pyramide indécodable :`, err);
        if (entry.alphaMaskWanted && maskScaleOf(entry) === null) resolveMaskWaiters(entry, null);
        for (const layer of entry.watchers ?? []) layer.invalidate();
      }
    )
    .catch((err) => console.warn('[background] Pyramide :', err))
    .finally(() => {
      pyramidBusy = false;
      pumpPyramids();
    });
}

/**
 * Prochain niveau d'une image **affichée** jamais envoyé à la carte graphique, du plus petit au
 * plus grand. Pas ceux des étages préchargés : ils prendraient de la mémoire graphique pour des
 * étages que la table n'ouvrira peut-être pas. Un niveau affiché, lui, y serait de toute façon au
 * premier zoom.
 * @returns {ImageBitmap|null}
 */
function nextLevelForGpu() {
  const shown = liveEntries().filter((e) => rankOf(e) === 2 && !e.maskOnly);
  for (const scale of PYRAMID_SCALES) {
    for (const entry of shown) {
      const bitmap = entry.levels?.get(scale);
      if (bitmap && !levelsOnGpu.has(bitmap)) return bitmap;
    }
  }
  return null;
}

/**
 * Programme l'envoi à l'avance du prochain niveau, **carte au repos** : chaque image dessinée
 * repousse l'échéance.
 *
 * Décodé hors fil, un niveau n'est encore qu'en mémoire centrale : Chrome l'envoie à la carte
 * graphique à son premier tracé, dans l'image d'animation. Relevé le 28/12/2026 (trace, PC) :
 * 33 ms par image de 30 Mpx, donc 60 à 90 ms au premier zoom d'un étage à deux images.
 */
function scheduleGpuUpload() {
  if (typeof document === 'undefined' || gpuTimer !== null || !nextLevelForGpu()) return;
  gpuTimer = setTimeout(sendNextLevelToGpu, GPU_UPLOAD_REST_MS);
}

/** Envoie **un seul** niveau, puis reprogramme : jamais deux envois dans la même tâche. */
function sendNextLevelToGpu() {
  gpuTimer = null;
  if (document.hidden) return;
  const bitmap = nextLevelForGpu();
  if (!bitmap) return;
  if (!gpuCanvas) {
    gpuCanvas = document.createElement('canvas');
    gpuCanvas.width = GPU_UPLOAD_CANVAS_PX;
    gpuCanvas.height = GPU_UPLOAD_CANVAS_PX;
  }
  const ctx = gpuCanvas.getContext('2d');
  if (!ctx) return;
  levelsOnGpu.add(bitmap);
  // À l'échelle 1, et c'est voulu : réduite, Chrome enverrait une copie réduite, inutile au zoom.
  const side = GPU_UPLOAD_CANVAS_PX;
  ctx.drawImage(bitmap, 0, 0, side, side, 0, 0, side, side);
  scheduleGpuUpload();
}

/**
 * Mémoire tenue par les images décodées de la carte, lue par la sonde (`?probe=1`) pendant l'essai
 * sur la tablette : la somme `largeur × hauteur × 4` des `ImageBitmap` vivants, le nombre d'images
 * résidentes en grande résolution et leur plafond, et les octets compressés retenus pour les
 * redécoder sans nouveau téléchargement.
 *
 * @returns {{ bitmaps: number, bytes: number, residentImages: number, residentLimit: number, compressedBytes: number }}
 */
export function decodedImageMemory() {
  let bytes = 0;
  for (const weight of liveBitmaps.values()) bytes += weight;
  let residentImages = 0;
  let compressedBytes = 0;
  for (const entry of liveEntries()) {
    if ([...(entry.levels?.keys() ?? [])].some((scale) => scale > DOUBLURE_SCALE)) residentImages++;
    compressedBytes += entry.bytes?.size ?? 0;
  }
  return {
    bitmaps: liveBitmaps.size,
    bytes,
    residentImages,
    residentLimit: PYRAMID_RESIDENT_LIMIT,
    compressedBytes,
  };
}

/**
 * Taille du masque alpha compact d'une image (`<= STACK_CUTOUT_MASK_MAX_DIM`), ou `null`.
 *
 * @param {any} image
 * @returns {{ width: number, height: number }|null}
 */
function alphaMaskSize(image) {
  const srcW = image.naturalWidth || image.width || 0;
  const srcH = image.naturalHeight || image.height || 0;
  if (srcW <= 0 || srcH <= 0) return null;
  return fitWithin(srcW, srcH, STACK_CUTOUT_MASK_MAX_DIM);
}

/**
 * Prépare **hors du fil principal** le masque alpha d'une découpe ou d'une emprise de toits (O3,
 * audit du 17/12/2026, C3) et le range dans le cache que lit `extractCutoutAlphaMask`.
 *
 * Lot 2 : le masque se lit sur le **plus petit niveau de pyramide qui le couvre** (⅛ pour une image
 * de 30 Mpx), décodé hors fil depuis les octets du seul téléchargement de l'image — plus de
 * seconde requête. Le chemin synchrone tirait l'image pleine taille sur une toile
 * `willReadFrequently`, donc un décodage logiciel de 30 Mpx dans l'image d'animation (177 et 234 ms
 * au premier passage à l'étage 2 côté MJ).
 *
 * ⛔ **Tant que ce masque n'est pas prêt, rien ne change** : `extractCutoutAlphaMask` garde son
 * chemin synchrone. Jamais « non occulté » par défaut — un pion sous un toit apparaîtrait une
 * image sur la TV. Une image chargée par le chemin de repli (octets illisibles) n'a pas de masque
 * préparé : `null`, et le chemin synchrone reste en place.
 *
 * @param {HTMLImageElement} image image chargée par une `BackgroundLayer`
 * @returns {Promise<AlphaMask|null>}
 */
export function prepareCutoutAlphaMask(image) {
  if (!image || typeof image !== 'object') return Promise.resolve(null);
  if (cutoutAlphaMaskCache.has(image)) return Promise.resolve(cutoutAlphaMaskCache.get(image) ?? null);
  const entry = imageEntries.get(image);
  if (!entry || entry.image !== image || !entry.bytes || entry.pyramidUnusable) return Promise.resolve(null);
  entry.alphaMaskWanted = true;
  /** @type {Promise<AlphaMask|null>} */
  const ready = new Promise((resolve) => {
    (entry.maskWaiters ??= []).push(resolve);
  });
  if (!maskFromExistingLevels(entry)) pumpPyramids();
  return ready;
}

/**
 * Le masque d'une entrée qui le demande se prépare dès que l'image est là (O3) : par la pyramide
 * sur le chemin des octets, par le seul chemin synchrone sur le chemin de repli.
 * @param {CacheEntry} entry
 */
function requestAlphaMask(entry) {
  if (!entry.alphaMaskWanted || entry.status !== 'ready' || !entry.image || !entry.bytes) return;
  if (!maskFromExistingLevels(entry)) pumpPyramids();
}

/**
 * Crée une entrée et lance le chargement de son image. `adopted` : demandée par une couche
 * affichée — elle reçoit alors sa place dans le LRU dès le chargement. Une entrée préchargée (O4)
 * la recevra quand une couche la demandera.
 *
 * ⭐ Lot 2 : **un seul téléchargement**. Les octets sont lus par `fetch` ; l'élément `<img>` en est
 * nourri par une URL `blob:` (aucune requête), et la pyramide se décode de ces mêmes octets. Octets
 * illisibles — pack sans CORS, jeton refusé, 401/403, réseau — : repli complet sur le chemin
 * d'avant, l'élément charge l'URL lui-même, avec le jeton et son nouvel essai (lot L3), et c'est
 * son échec qui fait l'erreur de l'entrée (E-1 : « Charger » la retentera).
 *
 * @param {string} url URL nue
 * @param {{
 *   imageFactory: () => HTMLImageElement,
 *   resolveUrl: ResolveurUrl,
 *   crossOrigin?: string,
 *   adopted: boolean,
 *   maskOnly?: boolean
 * }} options
 * @returns {CacheEntry}
 */
function startEntry(url, options) {
  const image = options.imageFactory();
  if (options.crossOrigin) {
    image.crossOrigin = options.crossOrigin;
  }
  /** @type {CacheEntry} */
  const entry = {
    status: 'loading',
    image: null,
    thumbnail: null,
    decodedAt: JAMAIS_DECODEE,
    decodePending: false,
    decodeUnusable: false,
    error: null,
    promise: Promise.resolve(image),
    url,
    resolveUrl: options.resolveUrl,
    crossOrigin: options.crossOrigin,
    adopted: options.adopted,
    thumbnailPending: false,
    alphaMaskWanted: false,
    bytes: null,
    levels: new Map(),
    hasSlot: false,
    lastNeed: null,
    lastUse: ++useCounter,
    watchers: new Set(),
    maskOnly: options.maskOnly === true,
  };
  imageEntries.set(image, entry);
  entry.promise = new Promise((resolve, reject) => {
    let objectUrl = '';
    const releaseObjectUrl = () => {
      if (!objectUrl) return;
      URL.revokeObjectURL(objectUrl);
      objectUrl = '';
    };
    /** @type {{ reessayer: () => boolean }|null} */
    let acces = null;
    // Chemin d'avant : l'élément charge l'URL, jeton compris (lot L3).
    const loadFromNetwork = () => {
      // ⛔ L'URL nue reste la clé du cache et `currentUrl` : seule la source donnée à l'image
      // porte le jeton (lot L3).
      acces = poserSourceAvecJeton(url, options.resolveUrl, (src) => {
        image.src = src;
      });
    };
    image.onload = () => {
      releaseObjectUrl();
      entry.status = 'ready';
      entry.image = image;
      // ⛔ `decodedAt` reste à `JAMAIS_DECODEE`, donc l'image est FROIDE au premier rendu, et c'est
      // le point. `onload` dit que l'image est *chargée*, pas que ses pixels sont *décodés* — c'est
      // le mensonge dont tout le défaut découle (chantier N : 484 ms sur la première frame).
      if (entry.adopted) {
        remember(url, entry);
        createThumbnailAsync(entry);
      }
      requestAlphaMask(entry);
      pumpPyramids();
      resolve(image);
    };
    image.onerror = (event) => {
      if (objectUrl) {
        // Octets lus mais indécodables par l'élément : repli sur le chemin d'avant, qui tranchera.
        releaseObjectUrl();
        entry.bytes = null;
        loadFromNetwork();
        return;
      }
      // Lot L3 : une source à jeton refusée repart une fois avec un jeton frais.
      if (acces?.reessayer()) return;
      const error = asError(event);
      entry.status = 'error';
      entry.error = error;
      if (entry.adopted) remember(url, entry);
      reject(error);
    };
    if (!bytesPathAvailable()) {
      loadFromNetwork();
      return;
    }
    fetchImageBytes(url, options.resolveUrl).then(
      (blob) => {
        // Réglée entre-temps (objet-image de test piloté à la main) : rien à faire.
        if (entry.status !== 'loading') return;
        try {
          objectUrl = URL.createObjectURL(blob);
        } catch {
          loadFromNetwork();
          return;
        }
        entry.bytes = blob;
        image.src = objectUrl;
      },
      () => {
        if (entry.status === 'loading') loadFromNetwork();
      }
    );
  });
  // Évite un rejet non observé entre la création et l'abonnement de l'appelant.
  entry.promise.catch(() => {});
  return entry;
}

/**
 * Entrée préchargée utilisable pour `url` (O4), ou `null`. Une image chargée sans CORS ne sert pas
 * une couche qui doit en lire les pixels.
 *
 * @param {string} url
 * @param {string|undefined} crossOrigin
 * @returns {CacheEntry|null}
 */
function takePrefetched(url, crossOrigin) {
  const entry = prefetchStore.get(url);
  if (!entry || entry.status === 'error') return null;
  if (crossOrigin && entry.crossOrigin !== crossOrigin) return null;
  return entry;
}

/**
 * Images de **toute la pile** d'un étage (O4) : les étages au-dessus comme au-dessous de lui,
 * c'est-à-dire tous ceux qui reposent sur la même base. Pour chacun, ce que `renderAll` chargerait
 * s'il était l'étage actif : l'image de la base, sa superposition (J-11), ses toits et l'emprise
 * de ses bâtiments (J-13) dès qu'un étage s'y empile, et la découpe de chaque étage empilé.
 * Mêmes `crossOrigin` que les chargements affichés, qui partageront donc les mêmes images.
 * `maskOnly` : l'image ne sert qu'au test d'occlusion — vrai seulement si **aucun** de ses usages
 * ne la trace (en hiver, l'emprise est aussi la superposition, tracée).
 *
 * @param {import('../../core/types.js').Campaign|null|undefined} campaign
 * @param {string|null|undefined} levelId
 * @returns {PrefetchRequest[]}
 */
export function stackImageRequests(campaign, levelId) {
  if (!campaign || !Array.isArray(campaign.levels) || !levelId) return [];
  const base = resolveLevelStack(campaign, levelId)[0];
  if (!base) return [];
  const stacks = [...campaign.levels]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((level) => resolveLevelStack(campaign, level.id))
    .filter((stack) => stack[0]?.id === base.id);

  /** @type {Map<string, PrefetchRequest>} */
  const byUrl = new Map();
  /**
   * @param {string|null|undefined} url
   * @param {string|undefined} crossOrigin
   * @param {boolean} alphaMask
   * @param {boolean} [maskOnly]
   */
  const add = (url, crossOrigin, alphaMask, maskOnly = false) => {
    const clean = typeof url === 'string' ? url.trim() : '';
    if (!clean) return;
    const prev = byUrl.get(clean);
    /** @type {PrefetchRequest} */
    const request = { url: clean };
    const origin = prev?.crossOrigin || crossOrigin;
    if (origin) request.crossOrigin = origin;
    if (prev?.alphaMask || alphaMask) request.alphaMask = true;
    if ((prev ? prev.maskOnly === true : true) && maskOnly) request.maskOnly = true;
    byUrl.set(clean, request);
  };

  add(base.imageUrl, undefined, false);
  add(overlayImageUrlFor(base, campaign), 'anonymous', false);
  const roof = roofImageUrlFor(base);
  const roofMask = roofMaskUrlFor(base);
  if (roof && roofMask && stacks.some((stack) => stack.length > 1)) {
    add(roof, undefined, false);
    add(roofMask, 'anonymous', true, true);
  }
  for (const stack of stacks) {
    for (let i = 1; i < stack.length; i++) add(stack[i].cutoutImageUrl, 'anonymous', true);
  }
  return [...byUrl.values()];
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
 * Dimensions de l'image **source** : celles de l'image entière pour un niveau de pyramide.
 * @param {any} image
 * @returns {{ width: number, height: number }}
 */
function sourceSizeOf(image) {
  const source = levelSource.get(image);
  if (source) return source;
  return { width: image.naturalWidth || image.width || 0, height: image.naturalHeight || image.height || 0 };
}

/**
 * Calcule le rectangle de dessin centré (aspect-fit) d'une image dans l'étendue carte `(width, height)`.
 * Source unique partagée entre `BackgroundLayer`, le masquage alpha du fog/éclairage empilé et le
 * hit-test d'occlusion des étages inférieurs (Chantier C / Lot 2). Un niveau de pyramide se cadre
 * comme son image entière.
 *
 * @param {any} image
 * @param {number} width
 * @param {number} height
 * @returns {{ drawX: number, drawY: number, drawWidth: number, drawHeight: number }|null}
 */
export function computeAlignedImageRect(image, width, height) {
  if (!image || width <= 0 || height <= 0) return null;
  const { width: sourceWidth, height: sourceHeight } = sourceSizeOf(image);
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

/** @type {WeakMap<object, AlphaMask | null>} */
const cutoutAlphaMaskCache = new WeakMap();

/**
 * Extrait et met en cache le canal alpha d'une découpe d'étage dans un tampon compact
 * (`<= STACK_CUTOUT_MASK_MAX_DIM`) pour tester en O(1) l'occlusion des étages inférieurs (D6-B).
 *
 * @param {any} image
 * @param {(w: number, h: number) => any} [canvasFactory]
 * @returns {AlphaMask|null}
 */
export function extractCutoutAlphaMask(image, canvasFactory) {
  if (!image || typeof image !== 'object') return null;
  if (cutoutAlphaMaskCache.has(image)) {
    return cutoutAlphaMaskCache.get(image) ?? null;
  }

  // Chemin synchrone : celui d'avant l'audit, gardé tant que le masque préparé depuis la pyramide
  // (`prepareCutoutAlphaMask`, O3) n'est pas là. Mêmes dimensions que lui.
  const size = alphaMaskSize(image);
  if (!size) {
    return null;
  }
  const maskW = size.width;
  const maskH = size.height;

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
 * Fond de carte Canvas avec état explicite, cache LRU par URL, pyramide d'`ImageBitmap` décodée
 * hors fil (lot 2) et, sur le chemin de repli, doublure basse résolution et décodage asynchrone
 * hors du chemin critique de rendu (Chantier P).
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
    /** @type {CacheEntry[]} Entrées affichées ou attendues par cette couche au dernier `render()`. */
    this._watched = [];
    /** @type {CacheEntry[]} */
    this._nextWatched = [];
    /** Image d'animation du dernier `render()` (voir `frameStamp`). */
    this.renderedFrame = -Infinity;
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
   * @param {{ retry?: boolean, contextKey?: string|null, crossOrigin?: string, alphaMask?: boolean, maskOnly?: boolean }} [options]
   *   `contextKey` (ex. `level.id`) : tant que la clé ne change pas, la dernière image prête est
   *   conservée comme fond transitoire pendant le chargement/décodage d'une nouvelle variante ou
   *   en cas d'erreur réseau, évitant tout flash ou écran noir.
   *   `crossOrigin` (ex. `'anonymous'` pour les découpes alpha) : permet la lecture du canal alpha
   *   sur les packs externes servis avec CORS (Worker R2).
   *   `alphaMask` : le canal alpha sert au test d'occlusion (découpes, emprise des toits) — son
   *   masque compact se prépare hors du fil principal dès le chargement (O3).
   *   `maskOnly` : l'image ne sert **qu'à** ce test et n'est jamais tracée (emprise des toits) —
   *   aucune pyramide ne se garde pour elle (lot 2).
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

    if (options.retry) {
      const previous = imageCache.get(url);
      imageCache.delete(url);
      forget(previous);
    }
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
      // O4 : une image préchargée pour la pile courante entre ici sans nouvelle requête, comme si
      // elle venait d'arriver du réseau — place dans le LRU, puis doublure. Un `retry` repart du
      // réseau, toujours.
      const prefetched = options.retry ? null : takePrefetched(url, options.crossOrigin);
      if (prefetched) {
        entry = prefetched;
        entry.adopted = true;
        remember(url, entry);
        // Chemin de repli, déjà chargée : sa doublure attend la fin de son premier décodage (voir
        // `render`), pour ne pas décoder deux fois de front la même image pleine taille. Encore en
        // chargement : `onload` la fabriquera. Chemin des octets : la doublure est le niveau ⅛.
        if (entry.status === 'ready' && !entry.bytes) entry.thumbnailDeferred = true;
      } else {
        entry = startEntry(url, {
          imageFactory: this.imageFactory,
          resolveUrl: this.resolveUrl,
          crossOrigin: options.crossOrigin,
          adopted: true,
          maskOnly: options.maskOnly,
        });
        remember(url, entry);
      }
    } else {
      remember(url, entry);
    }
    // Une image tracée par une seule couche n'est plus « masque seulement » (en hiver, l'emprise
    // est aussi la superposition).
    if (!options.maskOnly) entry.maskOnly = false;
    if (options.alphaMask) {
      entry.alphaMaskWanted = true;
      requestAlphaMask(entry);
    }

    if (entry.status === 'ready' && entry.image) {
      this.image = entry.image;
      this.status = 'ready';
      this.pending = Promise.resolve();
      pumpPyramids();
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
   * Précharge les images de la pile courante (O4, audit du 17/12/2026, C7) : au premier passage à
   * un étage, ses images sont déjà là, leur pyramide décodée et les masques d'occlusion prêts (O3),
   * au lieu d'être téléchargées puis décodées dans l'image même du changement d'étage.
   *
   * ⭐ Ne touche à rien de ce que la couche affiche : ni son image, ni son état, ni le LRU partagé
   * (voir `prefetchStore`). Rien ne se déplace, aucune vue ne bascule, rien ne part sur le canal de
   * séance — des `GET` d'images, comme l'affichage en fera.
   *
   * Une seule liste à la fois, chargée **une image après l'autre** pour ne pas disputer le réseau aux
   * images affichées. Redemander la même liste ne refait rien ; une liste nouvelle (autre pile,
   * autre variante) abandonne la précédente et élague ce qui ne sert plus — pyramides fermées.
   *
   * @param {PrefetchRequest[]} requests
   * @returns {Promise<void>} résolue quand la liste est chargée, ou abandonnée
   */
  prefetch(requests) {
    const signature = requests
      .map((r) => `${r.url} ${r.crossOrigin ?? ''} ${r.alphaMask ? 'masque' : ''} ${r.maskOnly ? 'seul' : ''}`)
      .join('\n');
    if (signature === prefetchSignature) return prefetchRun;
    prefetchSignature = signature;
    const generation = ++prefetchGeneration;
    const wanted = new Set(requests.map((r) => r.url.trim()));
    for (const [url, entry] of [...prefetchStore]) {
      if (wanted.has(url)) continue;
      prefetchStore.delete(url);
      forget(entry);
    }
    prefetchRun = (async () => {
      for (const request of requests) {
        if (generation !== prefetchGeneration) return;
        await this._prefetchOne(request);
      }
    })();
    return prefetchRun;
  }

  /**
   * @param {PrefetchRequest} request
   * @returns {Promise<void>}
   * @private
   */
  async _prefetchOne(request) {
    const url = request.url.trim();
    if (!url) return;
    const cached = imageCache.get(url);
    // Déjà en échec à l'affichage : c'est le geste « Charger » du MJ qui retente, pas le préchargement.
    if (cached?.status === 'error') return;
    let entry = cached ?? takePrefetched(url, request.crossOrigin);
    if (!entry) {
      entry = startEntry(url, {
        imageFactory: this.imageFactory,
        resolveUrl: this.resolveUrl,
        crossOrigin: request.crossOrigin,
        adopted: false,
        maskOnly: request.maskOnly,
      });
    } else if (!request.maskOnly) {
      entry.maskOnly = false;
    }
    entry.lastUse = ++useCounter;
    // Gardée aussi quand elle est déjà affichée : si le LRU l'évince, elle reste à portée de la pile.
    prefetchStore.set(url, entry);
    if (request.alphaMask) {
      entry.alphaMaskWanted = true;
      requestAlphaMask(entry);
    }
    pumpPyramids();
    try {
      await entry.promise;
    } catch {
      // L'échec reste inscrit sur l'entrée, qu'on retire : l'affichage repartira du réseau et
      // c'est lui qui le signalera, par son propre chemin d'erreur, comme avant le préchargement.
      if (prefetchStore.get(url) === entry) {
        prefetchStore.delete(url);
        forget(entry);
      }
    }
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
   * L'état (`decodedAt`, `decodePending`, doublure, pyramide) appartient à l'**image décodée**, donc
   * à l'entrée de cache : partagée par URL, elle fait qu'une vue qui garde le fond chaud le garde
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
      const prefetched = prefetchStore.get(this.currentUrl);
      if (prefetched && prefetched.image === this.image) return prefetched;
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
   * Cette couche affiche ou attend `entry` à cette image : elle la garde de l'éviction et sera
   * réveillée quand un niveau qui change son tracé arrivera.
   * @param {CacheEntry|null} entry
   * @private
   */
  _watch(entry) {
    if (!entry || !entry.levels) return;
    (entry.watchers ??= new Set()).add(this);
    entry.lastUse = ++useCounter;
    if (!this._nextWatched.includes(entry)) this._nextWatched.push(entry);
  }

  /** @private */
  _commitWatched() {
    for (const entry of this._watched) {
      if (!this._nextWatched.includes(entry)) entry.watchers?.delete(this);
    }
    this._watched = this._nextWatched;
    this._nextWatched = [];
  }

  /**
   * Niveau de pyramide de `entry` à tracer dans ce rectangle, ou `null`.
   * @param {CanvasRenderingContext2D} ctx
   * @param {CacheEntry} entry
   * @param {number} drawWidth
   * @param {number} sourceWidth
   * @returns {ImageBitmap|null}
   * @private
   */
  _pyramidLevel(ctx, entry, drawWidth, sourceWidth) {
    if (!entry.levels || entry.levels.size === 0) return null;
    const choice = choosePyramidLevel(entry.levels.keys(), deviceScaleOf(ctx, drawWidth, sourceWidth));
    return choice ? (entry.levels.get(choice.scale) ?? null) : null;
  }

  /**
   * Tracé par la pyramide (lot 2). Faux quand l'image n'est pas sur le chemin des octets, ou quand
   * le plafond ne lui laisse aucune place : le chemin d'avant prend alors le relais.
   *
   * ⛔ **Jamais l'élément `<img>`** ici, ni `decode()` : tant que le niveau voulu n'est pas décodé,
   * le plus proche (flou), sinon l'image précédente de la même carte, sinon la vignette, sinon le
   * fond neutre déjà peint.
   *
   * @param {CanvasRenderingContext2D} ctx
   * @param {CacheEntry} entry
   * @param {{ drawX: number, drawY: number, drawWidth: number, drawHeight: number, sourceWidth: number }} rect
   * @param {number} width
   * @param {number} height
   * @param {number} now
   * @param {boolean} transparent
   * @returns {boolean}
   * @private
   */
  _renderFromPyramid(ctx, entry, rect, width, height, now, transparent) {
    if (!entry.bytes || !entry.levels || entry.pyramidUnusable) return false;
    const need = deviceScaleOf(ctx, rect.drawWidth, rect.sourceWidth);
    entry.lastNeed = need;
    entry.maskOnly = false;
    this._watch(entry);
    const choice = choosePyramidLevel(entry.levels.keys(), need);
    // Plafond tenu par des images toutes affichées (constat de la pompe, après l'image) : le chemin
    // d'avant, juste et lent.
    if (entry.overCap && !choice?.sharp) return false;
    const bitmap = choice ? (entry.levels.get(choice.scale) ?? null) : null;
    if (bitmap) {
      ctx.drawImage(bitmap, rect.drawX, rect.drawY, rect.drawWidth, rect.drawHeight);
      levelsOnGpu.add(bitmap);
      this._lastPaintedImage = bitmap;
      if (this.currentContextKey) {
        this.retainedContextKey = this.currentContextKey;
        this.retainedImage = this.image;
        this.retainedEntry = entry;
      }
    } else if (
      !(this.retainedImage !== this.image && this._drawRetained(ctx, width, height, now))
    ) {
      if (!transparent) this._drawPreview(ctx, width, height);
    }
    pumpPyramids();
    return true;
  }

  /**
   * Peint la dernière image prête retenue pour le même contexte (`level.id`) afin d'éviter tout
   * flash neutre pendant le chargement/décodage d'une nouvelle variante ou en repli sur erreur.
   * Respecte le contrat anti-gel du chantier P : ne dessine jamais une image froide pleine taille
   * de manière synchrone (pyramide, sinon doublure si froide, sinon décodage asynchrone).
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
    // Lot 2 : l'image retenue est sur le chemin des octets — son niveau, jamais l'élément.
    if (entry && entry.bytes && entry.levels && !entry.pyramidUnusable) {
      const level = this._pyramidLevel(ctx, entry, drawWidth, sourceWidth);
      if (!level) return false;
      ctx.drawImage(level, drawX, drawY, drawWidth, drawHeight);
      levelsOnGpu.add(level);
      this._lastPaintedImage = level;
      this._watch(entry);
      return true;
    }
    const isWarm =
      !entry || entry.decodeUnusable || now - entry.decodedAt < WARM_THRESHOLD_MS;
    if (isWarm) {
      ctx.drawImage(this.retainedImage, drawX, drawY, drawWidth, drawHeight);
      if (entry && entry.decodedAt !== TOUJOURS_CHAUDE) entry.decodedAt = now;
      this._lastPaintedImage = this.retainedImage;
      return true;
    }
    const doublure = entry.thumbnail ?? entry.levels?.get(DOUBLURE_SCALE) ?? null;
    if (doublure) {
      ctx.drawImage(doublure, drawX, drawY, drawWidth, drawHeight);
      this._lastPaintedImage = doublure;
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
   * Rendu du fond : pyramide décodée hors fil sur le chemin des octets (lot 2), machine à états
   * pour le décodage asynchrone sur le chemin de repli (Chantier P).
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
    this._nextWatched = [];
    // La carte bouge, quel que soit le chemin de tracé : l'envoi à l'avance attend le prochain repos.
    if (gpuTimer !== null) clearTimeout(gpuTimer);
    gpuTimer = null;
    this.renderedFrame = frameStamp();
    if (this.renderedFrame > latestFrame) latestFrame = this.renderedFrame;

    // ⭐ Un fond animé peint **sous** le canvas (`js/render/videoBackdrop.js`). Cette
    // couche doit alors ne rien dessiner du tout — **pas même le fond neutre**, qui
    // masquerait la vidéo puisque le canvas est au-dessus.
    //
    // L'appelant ne passe `suppressed` que lorsque la vidéo a des pixels décodés. Tant
    // qu'elle n'en a pas, on repasse ici et l'affiche est peinte : c'est ce qui rend le
    // repli automatique plutôt qu'écrit à la main.
    if (options.suppressed) {
      this._commitWatched();
      return;
    }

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
        if (
          entry &&
          this._renderFromPyramid(ctx, entry, { drawX, drawY, drawWidth, drawHeight, sourceWidth }, width, height, now, transparent)
        ) {
          // Lot 2 : tracé par la pyramide.
        } else {
          this._renderLegacy(ctx, entry, { drawX, drawY, drawWidth, drawHeight }, width, height, now, transparent);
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
    this._commitWatched();
  }

  /**
   * Chemin d'avant le lot 2 (chantier P) : octets illisibles, image locale, ou plafond atteint.
   *
   * @param {CanvasRenderingContext2D} ctx
   * @param {CacheEntry|null} entry
   * @param {{ drawX: number, drawY: number, drawWidth: number, drawHeight: number }} rect
   * @param {number} width
   * @param {number} height
   * @param {number} now
   * @param {boolean} transparent
   * @private
   */
  _renderLegacy(ctx, entry, rect, width, height, now, transparent) {
    const image = this.image;
    if (!image) return;
    const { drawX, drawY, drawWidth, drawHeight } = rect;
    // Pas d'entrée : impossible, `_warmthEntry` en fabrique une dès qu'il y a une image. Le test
    // reste pour que la lecture du type ne suggère pas un chemin « présumé chaud » — il n'y en a
    // aucun, parce qu'un tel chemin ramènerait le gel sans que rien ne le signale.
    const isWarm =
      !entry || entry.decodeUnusable || now - entry.decodedAt < WARM_THRESHOLD_MS;

    if (isWarm) {
      ctx.drawImage(image, drawX, drawY, drawWidth, drawHeight);
      this._lastPaintedImage = image;
      // Une peinture pleine taille réussie repousse l'échéance : pendant l'interaction continue,
      // l'état ne redevient jamais froid, donc la doublure n'apparaît jamais.
      if (entry && entry.decodedAt !== TOUJOURS_CHAUDE) entry.decodedAt = now;
      if (this.currentContextKey) {
        this.retainedContextKey = this.currentContextKey;
        this.retainedImage = image;
        this.retainedEntry = entry;
      }
      return;
    }
    // Chemin froid. La doublure si elle existe, sinon l'image précédente de la même carte
    // (bascule de variante sans flash), sinon la vignette floue (G-2), sinon le fond neutre
    // déjà peint — jamais un `drawImage` pleine taille synchrone.
    const doublure = entry.thumbnail ?? entry.levels?.get(DOUBLURE_SCALE) ?? null;
    if (doublure) {
      ctx.drawImage(doublure, drawX, drawY, drawWidth, drawHeight);
      this._lastPaintedImage = doublure;
    } else if (!(this.retainedImage !== image && this._drawRetained(ctx, width, height, now))) {
      if (!transparent) this._drawPreview(ctx, width, height);
    }

    if (!entry.decodePending) {
      entry.decodePending = true;
      // ⭐ L'horloge est relue **à la résolution**, jamais celle de cette frame-ci. Avec le
      // `now` capturé, un décodage plus long que WARM_THRESHOLD_MS — 245 Mio sur la tablette,
      // ce n'est pas une hypothèse d'école — laissait l'état froid à la frame suivante, qui
      // relançait un décodage : la boucle infinie que le §4.4 du brief interdit.
      const settle = () => {
        entry.decodedAt = this.clock();
        entry.decodePending = false;
        // O4 : la doublure d'une image préchargée, une fois son premier décodage fini.
        if (entry.thumbnailDeferred) {
          entry.thumbnailDeferred = false;
          createThumbnailAsync(entry);
        }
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
