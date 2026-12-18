// @ts-check
// Sonde navigateur contre le vrai CanvasRenderingContext2D.

import { initStage, renderLayerStack } from '../js/render/stage.js';
import { FrameLoop } from '../js/render/frame.js';
import { SquareGrid } from '../js/grid/SquareGrid.js';
import { gridFor } from '../js/grid/index.js';
import { GridLayer } from '../js/render/layers/gridLayer.js';
import { BackgroundLayer } from '../js/render/layers/background.js';
import { TokensLayer } from '../js/render/layers/tokens.js';
import { MoveZoneLayer } from '../js/render/layers/moveZone.js';
import { createLevel } from '../js/core/schema.js';
import { Camera } from '../js/render/camera.js';
import { PointerInput } from '../js/input/pointer.js';

let canvas = /** @type {HTMLCanvasElement|null} */ (document.getElementById('board'));
if (!canvas) {
  canvas = document.createElement('canvas');
  canvas.id = 'board';
  document.body.appendChild(canvas);
}

const stage = await initStage(canvas);
const { canvas: canvasElem, context, resolution } = stage;
const loop = new FrameLoop(() => {});
const gridLayer = new GridLayer();
let tokenInvalidations = 0;
const tokensLayer = new TokensLayer({ invalidate: () => tokenInvalidations++ });
const moveZoneLayer = new MoveZoneLayer();

/** @type {string[]} */
const layerOrder = [];
renderLayerStack({
  background: () => layerOrder.push('background'),
  grid: () => layerOrder.push('grid'),
  moveZone: () => layerOrder.push('moveZone'),
  templates: () => layerOrder.push('templates'),
  tokens: () => layerOrder.push('tokens'),
  fog: () => layerOrder.push('fog'),
  feedback: () => layerOrder.push('feedback'),
});

const camera = new Camera(stage.width, stage.height);
/** @type {import('../js/input/gestures.js').InputIntention[]} */
const emittedIntentions = [];
/** @type {PointerInput|null} */
let currentInput = null;
let gestureAllowed = false;
let gestureContextKey = 'probe';

/** @param {number} width @param {number} height */
function resetCanvas(width, height) {
  canvasElem.width = width;
  canvasElem.height = height;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, width, height);
}

/**
 * @param {number} width
 * @param {number} height
 * @param {Uint8ClampedArray} pixels
 * @param {number} x
 * @param {number} y
 */
function pixelAt(width, height, pixels, x, y) {
  if (x < 0 || y < 0 || x >= width || y >= height) return { r: 0, g: 0, b: 0, a: 0 };
  const index = (Math.floor(y) * width + Math.floor(x)) * 4;
  return {
    r: pixels[index] || 0,
    g: pixels[index + 1] || 0,
    b: pixels[index + 2] || 0,
    a: pixels[index + 3] || 0,
  };
}

const probe = {
  layerOrder,
  resolution,
  logicalSize: () => ({
    width: stage.width,
    height: stage.height,
    backingWidth: canvasElem.width,
    backingHeight: canvasElem.height,
  }),
  frameCount: () => loop.frameCount,
  loopRunning: () => loop.running,
  requestFrames: (/** @type {number} */ n) => {
    for (let index = 0; index < n; index++) loop.requestFrame();
  },
  camera,
  getIntentions: () => [...emittedIntentions],
  /** État de l'automate d'entrée, pour les tests qui éprouvent sa remise à zéro. */
  getInputState: () => ({
    mode: currentInput?.mode ?? null,
    pointers: currentInput?.activePointers.size ?? 0,
  }),
  clearIntentions: () => {
    emittedIntentions.length = 0;
  },
  setGestureContext: (/** @type {boolean} */ allowed, /** @type {string} */ key) => {
    gestureAllowed = allowed;
    gestureContextKey = key;
    currentInput?.invalidatePendingTapIfContextChanged();
  },
  setupInput: (
    /** @type {'gm'|'players'} */ role = 'players',
    /** @type {boolean} */ canDrag = true,
    /**
     * Seuils temporels, à surcharger quand un test doit maintenir l'appui dans
     * une fenêtre bornée — voir le commentaire de `waitForIntention` dans
     * `tests/input.spec.mjs`.
     * `throwOnDragEnd` fait lever l'application à la fin d'un glisser de pion, comme
     * `moveTokenToCell` sur une case occupée (audit du 22/09, B1).
     * @type {{longPressMs?: number, dragHoldMs?: number, throwOnDragEnd?: boolean, doubleTapMs?: number, doubleTapAllowed?: boolean, contextKey?: string}}
     */
    options = {}
  ) => {
    currentInput?.detach();
    emittedIntentions.length = 0;
    const { throwOnDragEnd = false, doubleTapAllowed = false, contextKey = 'probe', ...seuils } = options;
    gestureAllowed = Boolean(doubleTapAllowed);
    gestureContextKey = contextKey;
    currentInput = new PointerInput(canvasElem, camera, {
      role,
      ...seuils,
      canDoubleTap: () => gestureAllowed,
      contextKey: () => gestureContextKey,
      // ⛔ AUCUNE garde de rôle ici (audit du 22/09, D1). Le hit-test de l'application répond
      // « il y a un pion » quel que soit le rôle : c'est `pointer.js` qui doit refuser le
      // glisser côté joueurs. Une garde `role === 'gm'` dans ce mock produisait elle-même le
      // comportement testé, et l'interdiction n°1 restait verte sans sa garde de production.
      canStartTokenDrag: (_screenPoint, _mapPoint) => (canDrag ? 'probe-token' : null),
      onIntention: (intention) => {
        emittedIntentions.push(intention);
        if (throwOnDragEnd && intention.type === 'dragToken' && intention.phase === 'end') {
          throw new Error('case occupée (simulée)');
        }
        if (intention.type === 'panBy') {
          camera.setPan(
            camera.x - intention.deltaX / camera.zoom,
            camera.y - intention.deltaY / camera.zoom
          );
        } else if (intention.type === 'pinchZoom') {
          camera.setZoom(camera.zoom * intention.scaleFactor);
        }
      },
    });
  },
  applyPanToIntention: (/** @type {any} */ intention) => {
    if (intention.type === 'panBy') {
      camera.setPan(
        camera.x - intention.deltaX / camera.zoom,
        camera.y - intention.deltaY / camera.zoom
      );
    }
  },
  testGridRowScan: async (
    /** @type {any} */ levelOverrides,
    /** @type {number} */ scanY
  ) => {
    const level = createLevel(levelOverrides);
    const width = level.grid.offsetX + level.widthCells * level.pxPerCell + 2;
    const height = level.grid.offsetY + level.heightCells * level.pxPerCell + 2;
    resetCanvas(width, height);
    gridLayer.render(context, new SquareGrid(level));
    const pixels = context.getImageData(0, 0, width, height).data;
    /** @type {number[]} */
    const borderColumns = [];
    for (let x = 0; x < width; x++) {
      if (pixelAt(width, height, pixels, x, scanY).a > 0) borderColumns.push(x);
    }
    return { width, height, borderColumns };
  },
  /**
   * Chargement du fond contre un vrai décodeur d'image, et les deux chemins du chantier P.
   *
   * L'horloge est **pilotée par le test** : la couche ne prend plus de `now` en paramètre de rendu,
   * précisément pour qu'aucun appelant ne puisse en injecter une qui ne soit pas la sienne.
   */
  testBackgroundLoad: async (/** @type {string} */ url) => {
    let invalidations = 0;
    let fauxTemps = 10_000;
    const layer = new BackgroundLayer({
      invalidate: () => invalidations++,
      clock: () => fauxTemps,
    });
    await layer.load(url);
    resetCanvas(120, 80);
    const loadInvalidations = invalidations;

    // 1. Premier rendu : FROID. `onload` ne décode pas, donc rien n'autorise à peindre en pleine
    //    taille — c'est ce qui évite les 484 ms mesurées au chargement (chantier N, ligne 4).
    //    La peinture de la doublure elle-même se prouve dans `tests/background.test.mjs`, où
    //    `createImageBitmap` est sous contrôle : ici elle dépend d'une promesse dont l'échéance ne
    //    s'observe pas, et un test qui attend « assez longtemps » redevient rouge un jour sur le
    //    runner.
    layer.render(context, 120, 80, { role: 'gm' });
    const invalidationsApresFroid = invalidations;

    // 2. Lot 2 : les niveaux de pyramide se décodent hors fil. Chaque arrivée qui change le niveau
    //    tracé invalide une fois : la doublure ⅛ si elle arrive d'abord, puis le niveau qui couvre
    //    l'écran. L'ordre d'arrivée dépend de la file : on attend que le compte se stabilise.
    const limite = performance.now() + 10_000;
    let stable = -1;
    while (performance.now() < limite) {
      await new Promise((r) => setTimeout(r, 300));
      if (invalidations === stable && invalidations >= 2) break;
      stable = invalidations;
    }
    const invalidationsNiveau = invalidations;
    // Les autres niveaux arrivent en arrière-plan : ils ne changent pas ce qui se trace, donc
    // n'invalident pas — pas de boucle.
    await new Promise((r) => setTimeout(r, 300));

    // 3. La frame suivante peint net, sans avoir avancé l'horloge : c'est l'arrivée du niveau qui
    //    l'a permis, pas le temps qui passe.
    resetCanvas(120, 80);
    layer.render(context, 120, 80, { role: 'gm' });
    const pixels = context.getImageData(0, 0, 120, 80).data;
    const peinte = /** @type {any} */ (layer.getPaintedImage());

    return {
      status: layer.status,
      invalidations,
      loadInvalidations,
      invalidationsApresFroid,
      invalidationsNiveau,
      peinte: peinte ? `${peinte.constructor?.name}:${peinte.width}x${peinte.height}` : null,
      center: pixelAt(120, 80, pixels, 60, 40),
    };
  },
  testBackgroundRaceAndRetry: async () => {
    /** @type {any[]} */
    const images = [];
    const imageFactory = () => {
      const image = {
        src: '',
        naturalWidth: 10,
        naturalHeight: 10,
        width: 10,
        height: 10,
        onload: null,
        onerror: null,
      };
      images.push(image);
      return /** @type {HTMLImageElement} */ (/** @type {unknown} */ (image));
    };
    let invalidations = 0;
    const layer = new BackgroundLayer({ imageFactory, invalidate: () => invalidations++ });
    const first = layer.load('/first.webp');
    const second = layer.load('/second.webp');
    images[0].onload();
    await first;
    const afterObsolete = { status: layer.status, hasImage: Boolean(layer.image), invalidations };
    images[1].onerror(new Error('404'));
    await second;
    const afterError = { status: layer.status, invalidations };
    const retry = layer.retry();
    images[2].onload();
    await retry;
    return {
      afterObsolete,
      afterError,
      afterRetry: {
        status: layer.status,
        currentUrl: layer.currentUrl,
        invalidations,
      },
    };
  },
  testTokensRender: async (/** @type {any} */ {
    levelOverrides = {},
    tokensList = [],
    selectionData = null,
    options = {},
  }) => {
    const level = createLevel(levelOverrides);
    const width = level.grid.offsetX + level.widthCells * level.pxPerCell;
    const height = level.grid.offsetY + level.heightCells * level.pxPerCell;
    await Promise.all(tokensList.map((/** @type {any} */ token) => tokensLayer.preload(token.imageUrl)));
    // Cerclages des médaillons (lot P2) : chargés seulement à la demande du test, pour ne pas
    // compter leurs invalidations dans celles des images de pions.
    if (options.medallions === true) await tokensLayer.medallions.preloadAll();
    resetCanvas(width, height);
    const grid = new SquareGrid(level);
    const result = tokensLayer.render(context, grid, tokensList, selectionData, {
      role: options.role,
      isGM: options.isGM,
      activeLevelId: options.activeLevelId ?? level.id,
      now: options.now,
      dragPreview: options.dragPreview,
      zoom: options.zoom,
    });
    const pixels = context.getImageData(0, 0, width, height).data;
    /** @type {Record<string, number>} */
    const cellAlphaMap = {};
    /** @type {Record<string, {r:number,g:number,b:number,a:number}>} */
    const cellColorMap = {};
    for (let a = 0; a < level.widthCells; a++) {
      for (let b = 0; b < level.heightCells; b++) {
        const point = grid.pointFromCell({ a, b });
        const pixel = pixelAt(width, height, pixels, point.x, point.y);
        cellAlphaMap[`${a},${b}`] = pixel.a;
        cellColorMap[`${a},${b}`] = pixel;
      }
    }
    // Points de carte à échantillonner en plus du centre des cases (bande du cerclage, etc.).
    const samples = (options.samplePoints ?? []).map(
      (/** @type {{x: number, y: number}} */ p) => pixelAt(width, height, pixels, p.x, p.y)
    );
    return {
      renderedTokenIds: result.renderedTokenIds,
      animationActive: result.animationActive,
      cellAlphaMap,
      cellColorMap,
      samples,
      invalidations: tokenInvalidations,
    };
  },
  testMoveZoneRender: async (/** @type {any} */ {
    levelOverrides = {},
    token = null,
    cellsReachableKeys = [],
    // Points de carte supplémentaires à échantillonner, en plus du centre de chaque case —
    // sert à sonder un point précis (p. ex. juste à l'intérieur d'une case voisine, côté
    // débordement d'une boîte englobante hexagonale) sans exposer toute l'image.
    samplePoints = [],
  }) => {
    const level = createLevel(levelOverrides);
    const width = level.grid.offsetX + level.widthCells * level.pxPerCell;
    const height = level.grid.offsetY + level.heightCells * level.pxPerCell;
    resetCanvas(width, height);
    const grid = gridFor(level);
    const reachableCells = new Map(cellsReachableKeys.map((/** @type {string} */ key) => [key, 1]));
    const renderedCells = moveZoneLayer.render(context, grid, {
      selectedToken: token,
      reachableCells,
    });
    const pixels = context.getImageData(0, 0, width, height).data;
    /** @type {Record<string, number>} */
    const cellAlphaMap = {};
    for (let a = 0; a < level.widthCells; a++) {
      for (let b = 0; b < level.heightCells; b++) {
        const point = grid.pointFromCell({ a, b });
        cellAlphaMap[`${a},${b}`] = pixelAt(width, height, pixels, point.x, point.y).a;
      }
    }
    const sampleAlphas = samplePoints.map(
      (/** @type {{x: number, y: number}} */ p) => pixelAt(width, height, pixels, p.x, p.y).a
    );
    return { cellAlphaMap, renderedCells, sampleAlphas };
  },
  testMoveZoneFeedbackRender: (/** @type {any} */ {
    levelOverrides = {},
    cell,
    kind,
    elapsed = 0,
    offsets = [],
  }) => {
    const level = createLevel(levelOverrides);
    const width = level.grid.offsetX + level.widthCells * level.pxPerCell;
    const height = level.grid.offsetY + level.heightCells * level.pxPerCell;
    resetCanvas(width, height);
    const grid = new SquareGrid(level);
    moveZoneLayer.showDestinationFeedback(cell, kind);
    const active = moveZoneLayer.renderDestinationFeedback(context, grid, {
      now: Date.now() + elapsed,
      zoom: 1,
    });
    const p0 = grid.mapFromCellPoint({ cellX: cell.a, cellY: cell.b });
    const p1 = grid.mapFromCellPoint({ cellX: cell.a + 1, cellY: cell.b + 1 });
    const pixels = context.getImageData(0, 0, width, height).data;
    const cx = (p0.x + p1.x) / 2;
    const cy = (p0.y + p1.y) / 2;
    const center = pixelAt(width, height, pixels, cx, cy);
    // H-11 : pixels relevés à des décalages (pixels carte) du centre de la case, pour juger la FORME.
    const at = offsets.map((/** @type {{dx: number, dy: number}} */ o) => pixelAt(width, height, pixels, cx + o.dx, cy + o.dy));
    return { active, center, at };
  },
};

/** @type {any} */ (window).__stageProbe = probe;
