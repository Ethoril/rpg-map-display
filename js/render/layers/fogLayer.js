// @ts-check

import {
  FOG_MASK_PX_PER_CELL,
  FOG_VEIL_GM_EXPLORED,
  FOG_VEIL_GM_UNEXPLORED,
  FOG_VEIL_PLAYER_EXPLORED,
  FOG_VEIL_PLAYER_UNEXPLORED,
  OBSCURE_RING_SIDES,
  PARTIAL_OBSCURE_SIGHT_CELLS,
  VISION_MAX_RANGE_CELLS,
} from '../../core/constants.js';
import { isVisionSource } from '../../core/schema.js';
import { sweep } from '../../vision/sweep.js';
import { tokenObscurity } from './templates.js';
import { computeAlignedImageRect } from './background.js';

/** @typedef {import('../../core/types.js').Level} Level */
/** @typedef {import('../../core/types.js').Token} Token */
/** @typedef {import('../../core/types.js').MapPoint} MapPoint */
/** @typedef {import('../../core/types.js').Segment} Segment */
/** @typedef {import('../../grid/GridAdapter.js').GridAdapter} GridAdapter */
/** @typedef {import('./templates.js').ObscuringZone} ObscuringZone */

/**
 * Ténèbres (G-7, lot 2) : le cercle d'une zone en segments opaques, polygone INSCRIT — une source
 * hors du cercle est donc toujours hors du polygone (jamais enfermée dedans) ; l'écart au cercle
 * vaut moins de 1 % du rayon.
 * @param {ObscuringZone} zone
 * @returns {Segment[]}
 */
export function obscuringRingSegments(zone) {
  const n = OBSCURE_RING_SIDES;
  const r = zone.radiusPx;
  /** @type {MapPoint[]} */
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    pts.push({ x: zone.center.x + r * Math.cos(a), y: zone.center.y + r * Math.sin(a) });
  }
  return pts.map((p1, i) => ({ p1, p2: pts[(i + 1) % n] }));
}

/**
 * Une source de vision est-elle DANS la zone ? Elle voit alors normalement (G-7, lot 2 : la zone
 * n'arrête que les regards venus de l'extérieur). Jugé au centre de la source, contre le cercle,
 * comme `tokenObscurity`.
 * @param {MapPoint} point @param {ObscuringZone} zone
 */
function sourceDansZone(point, zone) {
  return Math.hypot(point.x - zone.center.x, point.y - zone.center.y) <= zone.radiusPx + 1e-6;
}

/**
 * Balayages d'une source de vision posée sur `token.cell`, ténèbres comprises (G-7, lot 2). Règle
 * unique, servie à la vision courante (`updateVision`) et au trajet marché (`revealAlongMove`,
 * `js/app/gm.js`) — audit du 21/12, C1-2 : le trajet l'ignorait et versait l'intérieur des ténèbres
 * dans l'exploré.
 *
 * Chaque zone devient un anneau de segments opaques, ajouté au balayage des seules sources qui sont
 * HORS de la zone. `total` arrête le regard ; `partial` aussi, sauf jusqu'à
 * `PARTIAL_OBSCURE_SIGHT_CELLS` cases, où un second balayage sans elle le laisse passer. Sans zone,
 * un seul balayage, avec les segments reçus tels quels.
 *
 * Choix du mainteneur du 07/12/2026 : le PORTEUR des ténèbres voit normalement ; tout autre pion
 * entièrement dans des ténèbres totales perd la vision, et dans des ténèbres partielles ne voit
 * qu'à `PARTIAL_OBSCURE_SIGHT_CELLS` cases.
 *
 * @param {GridAdapter} grid
 * @param {Token} token
 * @param {Segment[]} segments Murs et portes de l'étage
 * @param {ObscuringZone[]} zones Ténèbres de l'étage
 * @returns {{ center: MapPoint, sweeps: (rangePx: number) => { segments: Segment[], rangePx: number }[] }}
 */
export function visionSweeps(grid, token, segments, zones) {
  // G-1 : le centre du sweep vient de la boîte DESSINÉE (`cellBounds`), jamais d'une
  // arithmétique sur `mapFromCellPoint` — ce dernier rend un point du réseau de la
  // grille, pas le centre d'une case (C-5). L'écart mesuré entre les deux : rien en
  // carré, mais jusqu'à une case entière (100 px en x, 36,6 px en y à 140 px/case) pour
  // un pion de taille 2 en hexagonal. Sans ce détour, la vision d'une grande créature
  // part d'un endroit où elle n'est pas dessinée.
  const bounds = grid.cellBounds({ cellX: token.cell.a, cellY: token.cell.b }, Math.max(1, token.sizeCells || 1));
  const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };

  const etat = tokenObscurity(token, zones.filter((z) => z.porteur !== token.id), grid);
  if (etat === 'total') return { center, sweeps: () => [] };

  const origin0 = grid.mapFromCellPoint({ cellX: 0, cellY: 0 });
  const originPartial = grid.mapFromCellPoint({ cellX: PARTIAL_OBSCURE_SIGHT_CELLS, cellY: 0 });
  const partialPx = Math.hypot(originPartial.x - origin0.x, originPartial.y - origin0.y);
  const exterieures = zones.filter((z) => !sourceDansZone(center, z));
  const totales = exterieures.filter((z) => z.mode === 'total');
  const partielles = exterieures.filter((z) => z.mode === 'partial');
  const avecTotales = totales.length > 0 ? segments.concat(...totales.map(obscuringRingSegments)) : segments;
  const obstacles = partielles.length > 0 ? avecTotales.concat(...partielles.map(obscuringRingSegments)) : avecTotales;

  return {
    center,
    sweeps: (rangePx) => {
      const balayages = [{ segments: obstacles, rangePx: etat === 'partial' ? Math.min(rangePx, partialPx) : rangePx }];
      if (partielles.length > 0) balayages.push({ segments: avecTotales, rangePx: Math.min(rangePx, partialPx) });
      return balayages;
    },
  };
}

let computeCount = 0;


/**
 * Compteur du nombre de recalculs réels de vision effectués (pour les tests).
 * @returns {number}
 */
export function getVisionComputeCount() {
  return computeCount;
}

/**
 * Réinitialise le compteur de recalculs de vision.
 * @returns {void}
 */
export function resetVisionComputeCount() {
  computeCount = 0;
}

/**
 * Génère la signature de mémoïsation incluant l'étage, les obstacles et les pions PJ porteurs de vision.
 *
 * @param {Level} level
 * @param {Token[]} tokens
 * @param {GridAdapter} grid
 * @param {ObscuringZone[]} [zones] Ténèbres de l'étage (G-7, lot 2) : elles changent la vision.
 * @returns {string}
 */
export function buildVisionSignature(level, tokens, grid, zones = []) {
  if (!level) return '';

  /** @type {string[]} */
  const parts = [`level:${level.id || 'default'}`];
  // Les polygones sont en pixels carte. Un réimport qui garde le même id mais change la
  // densité, l'origine, la topologie ou les dimensions doit donc invalider le cache, même si
  // murs, pions et lumières conservent exactement les mêmes coordonnées en cases.
  const gridOrigin = grid.mapFromCellPoint({ cellX: 0, cellY: 0 });
  const gridAxisA = grid.mapFromCellPoint({ cellX: 1, cellY: 0 });
  const gridAxisB = grid.mapFromCellPoint({ cellX: 0, cellY: 1 });
  parts.push(
    `grid:type=${level.grid?.type}:hex=${level.grid?.hexOrientation}:` +
    `map=${gridOrigin.x},${gridOrigin.y}|${gridAxisA.x},${gridAxisA.y}|${gridAxisB.x},${gridAxisB.y}:` +
    `size=${level.widthCells}x${level.heightCells}`
  );
  // Modèle binaire : une ambiante non nulle éclaire l'étage ; baked force ce même état pour
  // éviter d'assombrir une image dont la lumière est déjà peinte.
  const ambientLit = Number(level.ambient?.level) > 0;
  parts.push(`ambient:${ambientLit ? 'lit' : 'dark'}:level=${level.ambient?.level}:baked=${level.ambient?.baked}`);

  if (Array.isArray(level.walls)) {
    for (let i = 0; i < level.walls.length; i++) {
      const poly = level.walls[i];
      if (Array.isArray(poly)) {
        for (let j = 0; j < poly.length; j++) {
          const p = poly[j];
          if (p) parts.push(`w:${p.cellX},${p.cellY}`);
        }
      }
    }
  }

  if (Array.isArray(level.portals)) {
    for (let i = 0; i < level.portals.length; i++) {
      const p = level.portals[i];
      if (p) {
        parts.push(`p:${p.id}:${p.a?.cellX},${p.a?.cellY}-${p.b?.cellX},${p.b?.cellY}:${p.closed}:${p.state}`);
      }
    }
  }

  const levelLights = Array.isArray(level.lights) ? [...level.lights] : [];
  levelLights.sort((a, b) => String(a?.id).localeCompare(String(b?.id)));
  for (const light of levelLights) {
    if (!light) continue;
    // ⛔ `on` DOIT figurer ici — même piège que `buildLightSignature`
    // (`js/render/layers/light.js`), nommé par l'amendement C-2. Sans lui, basculer une lampe
    // ne change ni la géométrie ni les couleurs qui composent le reste de cette signature : le
    // garde-fou de `syncVisionForLevel` (js/app/gm.js) la jugerait identique et court-circuiterait
    // TOUTE la passe — recomposition du champ lumineux et republication du masque de vision
    // comprises — laissant la table voir une lampe encore allumée après qu'on l'a éteinte.
    parts.push(
      `l:${light.id}:at=${light.at?.cellX},${light.at?.cellY}:range=${light.range}:intensity=${light.intensity}:color=${light.color}:shadows=${light.shadows}:on=${light.on !== false}`
    );
  }

  // ⛔ **Tous les PJ de l'étage entrent dans la signature, sans condition** — corrigé avec la
  // tranche Z-05 le 26/08/2026.
  //
  // Le filtre d'avant excluait un PJ à `visionDim` nul sur un étage non éclairé, au motif
  // qu'il ne voyait rien et ne changeait donc rien au résultat. C'était vrai tant que la
  // vision d'un PJ se réduisait à sa portée propre. Ce n'est plus vrai : chaque PJ porte
  // désormais une **ligne de vue**, qui découpe le champ lumineux là où il passe. Un PJ sans
  // vision nocturne voit donc parfaitement une pièce éclairée — et le déplacer doit
  // invalider le cache. Le garder exclu aurait figé la vision de la table sur ses pas.
  const pcTokens = tokens.filter((t) => t && t.levelId === level.id && isVisionSource(t));
  pcTokens.sort((a, b) => a.id.localeCompare(b.id));

  for (const t of pcTokens) {
    const size = Math.max(1, t.sizeCells || 1);
    parts.push(
      `t:${t.id}:kind=${t.kind}:lvl=${t.levelId}:cell=${t.cell?.a},${t.cell?.b}:size=${size}:vDim=${t.visionDim}`
    );
    if (t.move) {
      parts.push(`m:${t.move.from?.a},${t.move.from?.b}->${t.move.to?.a},${t.move.to?.b}:${t.move.startedAt}`);
    }
  }

  const emittingTokens = tokens.filter(
    (t) => t && t.levelId === level.id && Number(t.emitsLight?.range) > 0
  );
  emittingTokens.sort((a, b) => a.id.localeCompare(b.id));
  for (const t of emittingTokens) {
    const size = Math.max(1, t.sizeCells || 1);
    parts.push(
      `light-token:${t.id}:cell=${t.cell?.a},${t.cell?.b}:size=${size}:range=${t.emitsLight?.range}:intensity=${t.emitsLight?.intensity}:color=${t.emitsLight?.color}`
    );
  }

  // G-7, lot 2 : une zone de ténèbres posée, déplacée, changée de mode ou portée par un pion qui
  // bouge change la vision — sans elle ici, la garde de `syncVisionForLevel` court-circuiterait tout.
  for (const z of Array.isArray(zones) ? zones : []) {
    parts.push(`obscure:${z.id}:${z.mode}:${z.center.x},${z.center.y}:${z.radiusPx}`);
  }

  return parts.join(';');
}

/**
 * L'ambiante est binaire, et c'est ici que ça se décide : toute valeur strictement positive donne
 * la visibilité « éclairée », zéro laisse uniquement les portées de vision dans le noir et les
 * sources. `baked` force l'état éclairé sans modifier les données importées.
 *
 * ⭐ **Exporté depuis UX-07** : le panneau MJ n'offre plus qu'une bascule à deux états, parce que
 * ce prédicat est tout ce que le moteur distingue — le curseur à 21 crans promettait 21 rendus
 * dont 20 étaient identiques. La lecture reste tolérante aux valeurs fractionnaires des campagnes
 * enregistrées ; seule l'écriture est devenue binaire.
 *
 * @param {Level} level
 */
export function isAmbientLit(level) {
  return Number(level?.ambient?.level) > 0;
}

/** @param {number|undefined} range */
function cappedRange(range) {
  return Math.min(Math.max(0, Number(range) || 0), VISION_MAX_RANGE_CELLS);
}

/**
 * Fabrique d'élément canvas hors écran autonome.
 *
 * @param {number} width
 * @param {number} height
 * @param {CanvasRenderingContext2D} mainCtx
 * @param {((w: number, h: number) => any)} [factory]
 * @returns {any}
 */
function createOffscreenCanvas(width, height, mainCtx, factory) {
  if (typeof factory === 'function') {
    return factory(width, height);
  }
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  if (mainCtx?.canvas?.ownerDocument?.createElement) {
    const canvas = mainCtx.canvas.ownerDocument.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return null;
}

/**
 * Opacité à peindre à l'étape A pour que le voile des zones **jamais explorées** vaille
 * exactement `veilUnexplored` une fois l'étape B passée.
 *
 * ⚠ L'étape B pose le voile exploré **sous** ce qui reste de l'étape A (`destination-over`).
 * Dans les zones jamais explorées, où l'étape A n'a rien effacé, les deux voiles
 * s'additionnent au lieu de se remplacer : peindre directement l'opacité visée affiche
 * `1−(1−U)(1−E)`. C'est ce qui rendait la vue MJ bien plus opaque que ses propres valeurs ne
 * le disaient — 0,70 et 0,45 donnaient un voile réel de 0,835, et la zone non découverte était
 * illisible. On ne peint donc que le **complément**.
 *
 * Sans masque exploré, l'étape B n'a pas lieu : la valeur visée se peint telle quelle. Et côté
 * joueurs, `U` vaut 1, donc le complément vaut 1 aussi : rien ne change.
 *
 * ⭐ **Extraite de `render()` le 23/08/2026 pour être testable.** Elle y vivait en ligne, donc
 * hors de portée d'un test unitaire : sa seule garde était `tests/fogVeil.spec.mjs`, un e2e. Or
 * c'est un jugement purement arithmétique et reproductible — il a sa place dans la porte, pas
 * dans un test navigateur qui mesure aussi la machine.
 *
 * @param {number} veilUnexplored Opacité visée pour « jamais exploré »
 * @param {number} veilExplored Opacité du voile « exploré hors vision »
 * @param {boolean} aMasqueExplore Un masque exploré est-il fourni ? (sinon l'étape B n'a pas lieu)
 * @returns {number} L'opacité à peindre à l'étape A
 */
export function alphaNonExplore(veilUnexplored, veilExplored, aMasqueExplore) {
  if (!aMasqueExplore || veilExplored >= 1) return veilUnexplored;
  return Math.max(0, (veilUnexplored - veilExplored) / (1 - veilExplored));
}

/**
 * Couche de rendu du masque de fog / voile de vision à trois états (L-04).
 */
export class FogLayer {
  /**
   * @param {{ createOffscreenCanvas?: (w: number, h: number) => any }} [options]
   */
  constructor(options = {}) {
    /** @type {string} */
    this._lastSignature = '';
    /** @type {MapPoint[][]} */
    this._cachedPolygons = [];
    /** @type {MapPoint[][]} */
    this._losPolygons = [];
    /** @type {MapPoint[][]} */
    this._nearPolygons = [];
    /** @type {any} */
    this._offscreenCanvas = null;
    /** @type {CanvasRenderingContext2D|null} */
    this._offscreenCtx = null;
    /** @type {((w: number, h: number) => any)|undefined} */
    this._offscreenFactory = options.createOffscreenCanvas;
    /**
     * Empreinte de la dernière composition faite dans `_offscreenCanvas`, pour ne
     * recomposer que quand quelque chose que la porte ci-dessous liste a changé. Voir
     * `render()`, étape « composition » — `null` tant que rien n'a encore été composé.
     * @type {{exploredCanvas: any, exploredRev: any, visibleCanvas: any, visibleRev: any,
     *   polygons: MapPoint[][], maskWidth: number, maskHeight: number,
     *   veilUnexplored: number, veilExplored: number,
     *   cutoutImage: any, cutoutW: number, cutoutH: number,
     *   mapWidth: number, mapHeight: number,
     *   rectX: number, rectY: number, rectW: number, rectH: number}|null}
     */
    this._composeCache = null;
  }

  /**
   * Efface le cache de calcul interne.
   */
  invalidate() {
    this._lastSignature = '';
    this._cachedPolygons = [];
    /** @type {MapPoint[][]} */
    this._losPolygons = [];
    /** @type {MapPoint[][]} */
    this._nearPolygons = [];
    this._composeCache = null;
  }

  /**
   * Retourne les polygones de vision actuellement mis en cache.
   * @returns {MapPoint[][]}
   */
  /**
   * ⚠ **Ce n'est PAS « ce que la table voit » en mode tactique.** C'est le repli conservateur
   * — la vision nocturne seule — pour un appelant sans champ lumineux. La vision réelle se
   * compose avec `composeVisibleMask`, qui intersecte la ligne de vue avec l'éclairage.
   *
   * @returns {MapPoint[][]}
   */
  getVisiblePolygons() {
    return this._cachedPolygons;
  }

  /**
   * Signature de la vision courante, pour que l'appelant sache si elle a changé
   * **sans avoir à encoder le masque pour s'en apercevoir**.
   *
   * Sans elle, la publication encodait un PNG à chaque image — `getImageData` plus
   * deflate, environ 6 ms sur la grande carte — avant de constater que la chaîne
   * produite était identique à la précédente. Comparer la signature coûte une
   * comparaison de chaînes ; comparer le PNG coûtait tout l'encodage.
   *
   * @returns {string}
   */
  /**
   * Les sweeps de ligne de vue, au plafond technique. Premier terme de la règle tactique.
   * @returns {MapPoint[][]}
   */
  getLosPolygons() {
    return this._losPolygons ?? [];
  }

  /**
   * Les sweeps de portée propre dans le noir. Second terme, qui s'AJOUTE sans condition.
   * @returns {MapPoint[][]}
   */
  getNearPolygons() {
    return this._nearPolygons ?? [];
  }

  getVisionSignature() {
    return this._lastSignature;
  }

  /**
   * Recalcule la vision courante si elle a changé, **sans rien dessiner**.
   *
   * ⚠ Ce calcul ne doit surtout pas rester prisonnier du rendu. Côté MJ il est
   * autoritaire : c'est lui qui alimente le masque publié aux tablettes. Tant qu'il ne
   * vivait que dans `render()`, un onglet MJ caché, occulté ou minimisé — le navigateur
   * suspend alors `requestAnimationFrame` — cessait de recalculer la vision, et le fog
   * de toutes les tablettes restait figé jusqu'au retour de la fenêtre au premier plan.
   * Mesuré : privé de frames, le MJ ne publiait plus aucun `vision.update`.
   *
   * La mémoïsation par signature est conservée : appeler cette méthode à chaque mutation
   * du store coûte une construction de chaîne quand rien de visuel n'a bougé.
   *
   * @param {GridAdapter} grid
   * @param {Level|null} level
   * @param {Token[]} tokens
   * @param {Object} [options]
   * @param {Segment[]} [options.segments]
   * @param {(lvl: Level, g: GridAdapter) => Segment[]} [options.extractSegments]
   * @param {ObscuringZone[]} [options.obscuringZones] Ténèbres de l'étage (G-7, lot 2)
   * @returns {boolean} true si la vision a réellement été recalculée
   */
  updateVision(grid, level, tokens, options = {}) {
    if (!grid || !level) return false;

    const zones = Array.isArray(options.obscuringZones) ? options.obscuringZones : [];
    const signature = buildVisionSignature(level, tokens || [], grid, zones);
    if (signature === this._lastSignature) return false;
    this._lastSignature = signature;
    computeCount++;

    const pcTokens = (tokens || []).filter((t) => t && t.levelId === level.id && isVisionSource(t));

    // ⚠ **Ce bloc est redevenu une GARANTIE, alors qu'il n'était qu'une optimisation.**
    //
    // Tant que les lumières produisaient elles-mêmes des polygones de révélation, le vide
    // était assuré par `vuParUnPJ` : sans observateur, aucune source ne trouvait de ligne de
    // vue. `vuParUnPJ` a disparu avec la tranche Z-05 — plus rien d'autre ne dit « sans PJ,
    // rien n'est vu ». Le retirer laisserait un masque vide, ce qui tombe juste par accident
    // aujourd'hui, mais ne serait plus garanti par le code.
    if (pcTokens.length === 0) {
      // ⛔ **Les TROIS jeux, pas seulement l'ancien.** Ne vider que `_cachedPolygons` laissait
      // `_losPolygons` sur sa valeur précédente, et la vision composée à partir de lui
      // continuait d'être publiée alors que plus aucun PJ n'était là pour voir. Attrapé par
      // le scénario UX-13 : après « Remplacer l'étage courant », les pions partent en réserve
      // et le masque visible devait retomber à zéro — il gardait la vision d'avant.
      this._cachedPolygons = [];
      this._losPolygons = [];
      this._nearPolygons = [];
      return true;
    }

    /** @type {Segment[]} */
    const segments =
      options.segments ||
      (typeof options.extractSegments === 'function' ? options.extractSegments(level, grid) : []);

    const origin0 = grid.mapFromCellPoint({ cellX: 0, cellY: 0 });

    // ⭐ **DEUX jeux de polygones, et c'est tout le mode tactique** — tranche Z-05.
    //
    //     visible = (ligne de vue ∩ éclairé)  ∪  (ce que le PJ voit dans le noir)
    //
    // `losPolygons` porte le premier terme, `nearPolygons` le second. L'intersection avec
    // l'éclairage se fait à la rasterisation, dans `composeVisibleMask` — ici on ne produit
    // que de la géométrie, et elle ne dépend d'aucune lumière.
    /** @type {MapPoint[][]} */
    const losPolygons = [];
    /** @type {MapPoint[][]} */
    const nearPolygons = [];

    // Le plafond technique vaut pour TOUS les PJ, éclairés ou non : c'est la distance
    // au-delà de laquelle on cesse de balayer, pas une portée de jeu. Le prédicat
    // `ambientLit`, lui, a disparu — il était **global à l'étage**, donc une seule lampe
    // faisait basculer l'étage entier en « éclairé ». C'est le champ lumineux qui décide
    // désormais, point par point.
    const originMax = grid.mapFromCellPoint({ cellX: VISION_MAX_RANGE_CELLS, cellY: 0 });
    const maxRangePx = Math.hypot(originMax.x - origin0.x, originMax.y - origin0.y);

    for (const t of pcTokens) {
      // G-7, lot 2 : les ténèbres. La règle vit dans `visionSweeps`, partagée avec le trajet marché.
      const { center, sweeps } = visionSweeps(grid, t, segments, zones);
      for (const b of sweeps(maxRangePx)) {
        const los = sweep(center, b.segments, b.rangePx);
        if (Array.isArray(los) && los.length > 0) losPolygons.push(los);
      }

      // La portée propre du PJ dans le noir. ⛔ Elle ne se fait JAMAIS rogner par
      // l'obscurité : sans ce terme, un PJ dans un couloir noir ne verrait rien du tout.
      const dimCells = cappedRange(t.visionDim ?? 0);
      if (dimCells > 0) {
        const originDim = grid.mapFromCellPoint({ cellX: dimCells, cellY: 0 });
        const dimPx = Math.hypot(originDim.x - origin0.x, originDim.y - origin0.y);
        for (const b of sweeps(dimPx)) {
          const near = sweep(center, b.segments, b.rangePx);
          if (Array.isArray(near) && near.length > 0) nearPolygons.push(near);
        }
      }
    }

    // ⛔ **`vuParUnPJ` et l'ajout des sources comme polygones de RÉVÉLATION ont disparu ici**,
    // et avec eux la question 9 du §12. Jusqu'au 26/08/2026, chaque lumière produisait un
    // polygone de vision dès qu'un PJ avait une ligne de vue jusqu'à son **centre** : voir la
    // lampe révélait tout son halo, y compris ce que le PJ ne pouvait pas voir lui-même.
    //
    // Une lumière n'est pas un œil. Elle éclaire — c'est `js/vision/lightField.js` qui la
    // compose, sans aucun observateur — et c'est la ligne de vue du PJ **vers chaque point**
    // qui décide de ce qui est vu. Le halo derrière un angle cesse d'être révélé, sans qu'on
    // ait eu à traiter l'approximation : elle n'a plus d'objet.
    this._losPolygons = losPolygons;
    this._nearPolygons = nearPolygons;
    // ⛔ **Le repli est la vision NOCTURNE SEULE, jamais la ligne de vue.**
    //
    // `_cachedPolygons` sert à un appelant qui ne fournit pas de `visibleCanvas` : il n'a donc
    // pas de champ lumineux à intersecter, et le premier terme de la règle tactique n'est pas
    // calculable. Deux replis étaient possibles, et ils ne se valent pas :
    //
    // - la ligne de vue entière → on révèle une pièce noire à 20 cases. **Une fuite.**
    // - la portée propre seule   → on révèle moins que la règle ne l'autorise. Un désagrément.
    //
    // Dans le chemin qui décide de ce que la table voit, le sens conservateur n'est pas un
    // avis : révéler moins se corrige à l'œil, révéler plus ne se rattrape pas. C'est aussi
    // exactement l'ancien comportement sur un étage non éclairé, donc aucune surprise.
    //
    // ⚠ Ce repli a été trouvé par un test qui asserte un PIXEL — « ambiante nulle, PJ sans
    // vision nocturne, la carte reste voilée ». Avec l'union des deux termes il rougissait, et
    // il avait raison.
    this._cachedPolygons = nearPolygons;
    return true;
  }

  /**
   * Rendu du voile à trois états (vu maintenant, exploré-hors-vision, jamais exploré).
   *
   * @param {CanvasRenderingContext2D} ctx Contexte de scène principal
   * @param {GridAdapter} grid Adaptateur de grille
   * @param {Level|null} level Étage actif
   * @param {Token[]} tokens Liste des pions
   * @param {Object} [options]
   * @param {'gm'|'players'} [options.role] Rôle d'affichage ('gm' ou 'players')
   * @param {any} [options.exploredCanvas] Canvas du masque exploré (8 px/case)
   * @param {any} [options.visibleCanvas] Canvas du masque de vision courante (8 px/case)
   * @param {MapPoint[][]} [options.visiblePolygons] Polygones de vision transmis si calculés ailleurs
   * @param {Segment[]} [options.segments] Segments d'obstacles pré-extraits
   * @param {(lvl: Level, g: GridAdapter) => Segment[]} [options.extractSegments] Injecteur d'extraction
   * @param {ObscuringZone[]} [options.obscuringZones] Ténèbres de l'étage (G-7, lot 2), passées à `updateVision`
   * @param {any} [options.cutoutImage] Découpe alpha d'un étage empilé (Chantier C / Lot 2) :
   *   le voile de brouillard est découpé (`destination-in`) à son emprise opaque afin de ne jamais
   *   noircir la cour extérieure des étages inférieurs.
   */
  render(ctx, grid, level, tokens, options = {}) {
    if (!ctx || !grid || !level) return;

    const role = options.role || 'gm';
    const isPlayer = role === 'players';

    // 1. Calcul / mise à jour des polygones de vision courante (Mac / GM autoritaire).
    // Le calcul lui-même vit dans `updateVision`, que le MJ appelle aussi hors rendu.
    if (options.visiblePolygons) {
      this._cachedPolygons = options.visiblePolygons;
    } else if (role === 'gm') {
      this.updateVision(grid, level, tokens, options);
    }

    // ⛔ ORIGINE + échelle PAR AXE, jamais le coin bas-droit — E-12 : `mapFromCellPoint`
    // porte le décalage odd-r de la rangée (`0.5 * (cellY & 1)`), qui n'a rien à voir avec
    // la largeur de la carte. Interrogé en `cellY = heightCells`, il ajoutait une demi-case
    // sur toute carte hexagonale à nombre de rangées IMPAIR : le masque entier y était
    // étiré en largeur.
    const etendue = grid.mapExtent();
    const mapWidth = Math.ceil(etendue.width);
    const mapHeight = Math.ceil(etendue.height);

    if (mapWidth <= 0 || mapHeight <= 0) return;

    // Le tampon de composition travaille à la résolution du masque (8 px/case), pas à
    // celle de la carte — c'est tout le sujet de cette tranche
    // (BRIEF-FOG-BASSE-RESOLUTION.md) : les masques exploré et visible sont déjà à cette
    // résolution, et le composer à la taille de la carte ne faisait qu'étirer deux fois
    // un contenu de 520×568 vers un tampon 200 fois plus grand, balayé deux à trois fois
    // par image. Un seul agrandissement reste nécessaire, à l'étape D, une fois par image.
    const maskWidth = Math.max(1, Math.round(level.widthCells * FOG_MASK_PX_PER_CELL));
    const maskHeight = Math.max(1, Math.round(level.heightCells * FOG_MASK_PX_PER_CELL));

    if (
      !this._offscreenCanvas ||
      this._offscreenCanvas.width !== maskWidth ||
      this._offscreenCanvas.height !== maskHeight
    ) {
      this._offscreenCanvas = createOffscreenCanvas(maskWidth, maskHeight, ctx, this._offscreenFactory);
      if (this._offscreenCanvas) {
        this._offscreenCtx = this._offscreenCanvas.getContext('2d');
      }
      // Le tampon change de taille ⇒ tout ce qu'il portait est perdu, même si rien
      // d'autre n'a bougé : le cache de composition ne peut plus être valide.
      this._composeCache = null;
    }

    const offCtx = this._offscreenCtx;
    if (!offCtx || !this._offscreenCanvas) return;

    // Opacités visées selon la vue (CdC §5.6 / L-04 §7). Elles se règlent dans
    // `core/constants.js`, où le lien entre elles est documenté — vue MJ : trois états
    // qui doivent rester discernables ; vue joueurs : opacité pleine qui masque les pions.
    const veilUnexplored = isPlayer ? FOG_VEIL_PLAYER_UNEXPLORED : FOG_VEIL_GM_UNEXPLORED;
    const veilExplored = isPlayer ? FOG_VEIL_PLAYER_EXPLORED : FOG_VEIL_GM_EXPLORED;

    // ⚠ L'étape B pose le voile exploré **sous** ce qui reste de l'étape A
    // (`destination-over`). Dans les zones jamais explorées, où l'étape A n'a rien
    // effacé, les deux voiles s'additionnent donc au lieu de se remplacer : peindre
    // l'étape A directement à l'opacité visée affichait `1-(1-U)(1-E)`. C'est ce qui
    // rendait la vue MJ bien plus opaque que ses propres valeurs ne le disaient —
    // 0,70 et 0,45 donnaient un voile réel de 0,835, et la zone non découverte était
    // illisible. On ne peint ici que le **complément**, pour que la somme vaille U.
    //
    // Sans masque exploré, l'étape B n'a pas lieu : la valeur visée se peint telle
    // quelle. Et côté joueurs, U vaut 1 : le complément vaut 1 aussi, rien ne change.
    const unexploredAlpha = alphaNonExplore(veilUnexplored, veilExplored, Boolean(options.exploredCanvas));

    // Le masque exploré et le masque visible sont mutables **en place** : `reveal()`,
    // `paintDisc()` etc. (`js/vision/fog.js`) dessinent sur le même objet canvas d'un
    // appel à l'autre, sans jamais changer sa référence. Comparer les seules références
    // laisserait donc le cache figé sur le premier fog révélé — exactement le défaut que
    // le brief interdit. `__fogRevision` est l'estampille que `ExploredFog` pose sur son
    // canvas à chaque mutation ; à défaut (masque construit autrement, p.ex. décodé d'un
    // PNG reçu par la vue joueurs — un nouvel objet à chaque changement), la référence
    // seule suffit puisqu'elle change alors avec le contenu.
    const exploredRev = options.exploredCanvas
      ? options.exploredCanvas.__fogRevision ?? options.exploredCanvas
      : null;
    const visibleRev = options.visibleCanvas
      ? options.visibleCanvas.__fogRevision ?? options.visibleCanvas
      : null;

    const rect = grid.maskRect();
    const cutoutImage = options.cutoutImage ?? null;
    const cutoutW = cutoutImage ? (cutoutImage.naturalWidth || cutoutImage.width || 0) : 0;
    const cutoutH = cutoutImage ? (cutoutImage.naturalHeight || cutoutImage.height || 0) : 0;

    const cache = this._composeCache;
    const cacheValide =
      cache !== null &&
      cache.exploredCanvas === options.exploredCanvas &&
      cache.exploredRev === exploredRev &&
      cache.visibleCanvas === options.visibleCanvas &&
      cache.visibleRev === visibleRev &&
      cache.polygons === this._cachedPolygons &&
      cache.maskWidth === maskWidth &&
      cache.maskHeight === maskHeight &&
      cache.veilUnexplored === veilUnexplored &&
      cache.veilExplored === veilExplored &&
      cache.cutoutImage === cutoutImage &&
      cache.cutoutW === cutoutW &&
      cache.cutoutH === cutoutH &&
      cache.mapWidth === mapWidth &&
      cache.mapHeight === mapHeight &&
      cache.rectX === rect.x &&
      cache.rectY === rect.y &&
      cache.rectW === rect.width &&
      cache.rectH === rect.height;

    if (!cacheValide) {
      offCtx.save();
      offCtx.clearRect(0, 0, maskWidth, maskHeight);

      // Étape A : Remplir tout le canvas avec le voile non exploré
      offCtx.fillStyle = `rgba(0, 0, 0, ${unexploredAlpha})`;
      offCtx.fillRect(0, 0, maskWidth, maskHeight);

      // Étape B : Si le masque exploré existe, remplacer le voile non exploré par le voile exploré
      if (options.exploredCanvas) {
        // Effacer le voile non exploré dans les zones explorées avec destination-out
        offCtx.globalCompositeOperation = 'destination-out';
        offCtx.drawImage(options.exploredCanvas, 0, 0, maskWidth, maskHeight);

        // Appliquer le voile exploré dans ces zones libérées
        offCtx.globalCompositeOperation = 'destination-over';
        offCtx.fillStyle = `rgba(0, 0, 0, ${veilExplored})`;
        offCtx.fillRect(0, 0, maskWidth, maskHeight);
      }

      // Étape C : Percer le masque de vision courante (visible) avec destination-out
      if (options.visibleCanvas) {
        offCtx.globalCompositeOperation = 'destination-out';
        offCtx.drawImage(options.visibleCanvas, 0, 0, maskWidth, maskHeight);
      } else if (this._cachedPolygons.length > 0) {
        offCtx.globalCompositeOperation = 'destination-out';
        offCtx.beginPath();

        // Piège n°1 (BRIEF-FOG-BASSE-RESOLUTION.md §3) : ces polygones sont en pixels
        // carte (`MapPoint`), tracés ici tels quels ils seraient 17,5× trop grands à
        // 140 px/case. Même conversion que `ExploredFog.reveal()` : l'origine de
        // l'étage et l'échelle de la grille ramènent chaque point à l'espace du masque.
        //
        // ⛔ DEUX échelles, jamais une seule — E-11 : en grille hexagonale, l'axe Y (rangées,
        // espacées de √3/2 case) n'a pas la même échelle que l'axe X (colonnes).
        // Origine du MASQUE, pas du réseau : en hexagonal décalé (D-11) elles diffèrent.
        const { x: maskX, y: maskY } = grid.maskRect();
        const origin0 = { x: maskX, y: maskY };
        const { x: gridScaleX, y: gridScaleY } = grid.cellPitch();
        const scaleX = FOG_MASK_PX_PER_CELL / Math.max(1, gridScaleX);
        const scaleY = FOG_MASK_PX_PER_CELL / Math.max(1, gridScaleY);

        for (const poly of this._cachedPolygons) {
          if (!poly || poly.length === 0) continue;
          const first = poly[0];
          offCtx.moveTo((first.x - origin0.x) * scaleX, (first.y - origin0.y) * scaleY);
          for (let i = 1; i < poly.length; i++) {
            const pt = poly[i];
            offCtx.lineTo((pt.x - origin0.x) * scaleX, (pt.y - origin0.y) * scaleY);
          }
          offCtx.closePath();
        }

        offCtx.fillStyle = '#000000';
        offCtx.fill();
      }

      // Étape C-bis (Chantier C / Lot 2) : pour un étage empilé détouré, découper le voile de
      // brouillard à l'emprise opaque de `cutoutImage` (`destination-in`). Hors de cette emprise,
      // l'alpha reste à 0 pour laisser apparaître intégralement l'étage inférieur (cour, pions,
      // et son propre brouillard).
      if (cutoutImage && cutoutW > 0 && cutoutH > 0 && rect.width > 0 && rect.height > 0) {
        const aligned = computeAlignedImageRect(cutoutImage, mapWidth, mapHeight);
        if (aligned) {
          const sx = maskWidth / rect.width;
          const sy = maskHeight / rect.height;
          offCtx.globalCompositeOperation = 'destination-in';
          offCtx.drawImage(
            cutoutImage,
            (aligned.drawX - rect.x) * sx,
            (aligned.drawY - rect.y) * sy,
            aligned.drawWidth * sx,
            aligned.drawHeight * sy
          );
        }
      }

      offCtx.restore();

      this._composeCache = {
        exploredCanvas: options.exploredCanvas,
        exploredRev,
        visibleCanvas: options.visibleCanvas,
        visibleRev,
        polygons: this._cachedPolygons,
        maskWidth,
        maskHeight,
        veilUnexplored,
        veilExplored,
        cutoutImage,
        cutoutW,
        cutoutH,
        mapWidth,
        mapHeight,
        rectX: rect.x,
        rectY: rect.y,
        rectW: rect.width,
        rectH: rect.height,
      };
    }

    // Étape D : Déposer le voile final à trois états sur le contexte de scène en
    // source-over — le seul agrandissement de tout ce chemin, qu'il y ait eu
    // recomposition ou non.
    //
    // ⛔ Le masque se pose sur `maskRect()`, jamais sur `(0,0)–mapExtent()` (audit du 22/09,
    // A1) : il commence à l'origine de la grille. L'étirer depuis (0,0) le décalait d'autant
    // qu'il y a d'offset, et la table voyait jusqu'à une demi-case au-delà d'un mur.
    //
    // Ce qui déborde du masque dans l'étendue de la carte — la bande d'offset, et les
    // demi-cases des rangées impaires en hexagonal (E4) — n'est couvert par aucune cellule :
    // rien ne peut l'y avoir révélé. Il reçoit donc le voile non exploré, le sens conservateur
    // (révéler moins se corrige à l'œil, révéler plus ne se rattrape pas).
    // En mode empilé (`cutoutImage`), ces bandes ne sont pas peintes : le brouillard de l'étage
    // inférieur couvre déjà tout le pourtour.
    if (!cutoutImage) {
      const droite = rect.x + rect.width;
      const bas = rect.y + rect.height;
      const bandes = [
        [0, 0, mapWidth, rect.y],
        [0, bas, mapWidth, mapHeight - bas],
        [0, rect.y, rect.x, rect.height],
        [droite, rect.y, mapWidth - droite, rect.height],
      ].filter(([, , w, h]) => w > 0 && h > 0);
      if (bandes.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = `rgba(0, 0, 0, ${veilUnexplored})`;
        for (const [x, y, w, h] of bandes) ctx.fillRect(x, y, w, h);
        ctx.restore();
      }
    }
    ctx.drawImage(this._offscreenCanvas, rect.x, rect.y, rect.width, rect.height);
  }
}
