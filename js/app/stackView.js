// @ts-check

import { BackgroundLayer, isPointInCutoutImage } from '../render/layers/background.js';
import { LightLayer } from '../render/layers/light.js';
import { FogLayer } from '../render/layers/fogLayer.js';
import { STACK_BELOW_DESATURATION_ALPHA, STACK_BELOW_VEIL_ALPHA } from '../core/constants.js';
import { resolveLevelStack, roofImageUrlFor, roofMaskUrlFor, stackUnderRoofs } from '../core/schema.js';

/** @typedef {import('../core/types.js').MapPoint} MapPoint */

/**
 * Pile d'étages empilés (Chantier C), commune à la vue MJ et à la vue joueurs : couches de toit,
 * d'habillage et de découpe, couches de lumière et de brouillard par étage, tampon hors écran,
 * pile effective et occlusion. L'ordre du tracé reste dans `gm.js` et `player.js` : les deux vues
 * diffèrent volontairement (`ARCHITECTURE.md` §5).
 *
 * @param {{
 *   canvas: HTMLCanvasElement,
 *   topLightLayer: LightLayer,
 *   topFogLayer: FogLayer,
 *   imageLayers: { clearFailures: () => void }[],
 *   invalidate: () => void,
 *   resolveUrl?: import('../core/accesPacks.js').ResolveurUrl,
 *   onCutoutError?: (levelId: string, url: string) => void,
 * }} options `topLightLayer` et `topFogLayer` : couches de l'étage affiché, tenues par la vue.
 *   `imageLayers` : autres couches d'images de la vue, dont `clearAllBackgroundFailures` oublie
 *   aussi les échecs. `onCutoutError` : découpe d'étage illisible (message propre au MJ).
 */
export function createStackView({
  canvas,
  topLightLayer,
  topFogLayer,
  imageLayers,
  invalidate,
  resolveUrl,
  onCutoutError = () => {},
}) {
  // J-11 : intérieur du rez-de-chaussée posé sur un habillage « toits » (base de la pile seulement).
  const overlayLayer = new BackgroundLayer({ invalidate, resolveUrl });
  // J-13 : vue toits de la base et emprise de ses bâtiments, quand la table est à un étage supérieur.
  const roofLayer = new BackgroundLayer({ invalidate, resolveUrl });
  const roofMaskLayer = new BackgroundLayer({ invalidate, resolveUrl });

  /**
   * Vrai quand la base de la pile se peint en vue toits (J-13) : la table est au-dessus d'elle,
   * la variante active déclare ses toits, et l'image comme l'emprise sont lisibles. Un toit
   * introuvable (404) rend faux : la pile s'affiche entière, comme avant, sans écran noir.
   *
   * @param {import('../core/types.js').Level[]} stack
   * @returns {boolean}
   */
  function isRoofStack(stack) {
    if (stack.length < 2) return false;
    const base = stack[0];
    const url = roofImageUrlFor(base);
    const mask = roofMaskUrlFor(base);
    if (!url || !mask) return false;
    void roofLayer.load(url, { contextKey: base.id });
    // O3 : l'emprise ne sert qu'au test d'occlusion — son masque se prépare hors fil. Lot 2 :
    // jamais tracée, elle ne garde aucun niveau de pyramide (`maskOnly`).
    void roofMaskLayer.load(mask, { contextKey: base.id, crossOrigin: 'anonymous', alphaMask: true, maskOnly: true });
    return (
      roofLayer.status !== 'error' &&
      roofMaskLayer.status !== 'error' &&
      roofLayer.getReadyImage() !== null &&
      roofMaskLayer.getReadyImage() !== null
    );
  }

  // Couches par étage (évite de casser les caches d'éclairage, de brouillard et de découpes entre
  // étages à chaque image) + un seul canvas hors écran réutilisable à la taille du viewport
  // (budget GPU borné sur Tab S9 FE).
  /** @type {Map<string, BackgroundLayer>} */
  const cutoutBackgroundLayers = new Map();
  /** @type {Map<string, LightLayer>} */
  const stackLightLayers = new Map();
  /** @type {Map<string, FogLayer>} */
  const stackFogLayers = new Map();
  /** @type {HTMLCanvasElement|null} */
  let stackScratchCanvas = null;
  /** @type {CanvasRenderingContext2D|null} */
  let stackScratchCtx = null;

  /** @param {string} levelId */
  function getCutoutLayer(levelId) {
    let layer = cutoutBackgroundLayers.get(levelId);
    if (!layer) {
      layer = new BackgroundLayer({ invalidate, resolveUrl, onError: (url) => onCutoutError(levelId, url) });
      cutoutBackgroundLayers.set(levelId, layer);
    }
    return layer;
  }

  function clearAllBackgroundFailures() {
    overlayLayer.clearFailures();
    roofLayer.clearFailures();
    roofMaskLayer.clearFailures();
    for (const layer of imageLayers) layer.clearFailures();
    for (const layer of cutoutBackgroundLayers.values()) {
      layer.clearFailures();
    }
  }

  /** @param {string} levelId @param {boolean} isTop */
  function getLightLayerForFloor(levelId, isTop) {
    if (isTop) return topLightLayer;
    let layer = stackLightLayers.get(levelId);
    if (!layer) {
      layer = new LightLayer();
      stackLightLayers.set(levelId, layer);
    }
    return layer;
  }

  /** @param {string} levelId @param {boolean} isTop */
  function getFogLayerForFloor(levelId, isTop) {
    if (isTop) return topFogLayer;
    let layer = stackFogLayers.get(levelId);
    if (!layer) {
      layer = new FogLayer();
      stackFogLayers.set(levelId, layer);
    }
    return layer;
  }

  function ensureStackScratch() {
    if (typeof document === 'undefined') return null;
    const w = Math.max(1, canvas.width);
    const h = Math.max(1, canvas.height);
    if (!stackScratchCanvas) {
      stackScratchCanvas = document.createElement('canvas');
      stackScratchCanvas.width = w;
      stackScratchCanvas.height = h;
      stackScratchCtx = stackScratchCanvas.getContext('2d');
    } else if (stackScratchCanvas.width !== w || stackScratchCanvas.height !== h) {
      stackScratchCanvas.width = w;
      stackScratchCanvas.height = h;
      stackScratchCtx = stackScratchCanvas.getContext('2d');
    }
    return stackScratchCanvas && stackScratchCtx
      ? { canvas: stackScratchCanvas, ctx: stackScratchCtx }
      : null;
  }

  /**
   * Résout la pile d'étages effectivement empilée pour l'étage actif (Chantier C / Lot 2).
   * Repli automatique sur `[activeLevel]` si une variante vidéo opaque joue sur l'étage actif
   * ou si une découpe supérieure est en erreur définitive sans image retenue.
   *
   * @param {import('../core/types.js').Campaign|null|undefined} campaign
   * @param {import('../core/types.js').Level|null|undefined} activeLevel
   * @returns {import('../core/types.js').Level[]}
   */
  function getEffectiveStack(campaign, activeLevel) {
    if (!campaign || !activeLevel) return [];
    const resolved = resolveLevelStack(campaign, activeLevel.id);
    if (resolved.length <= 1) return resolved;
    if (activeLevel.videoUrl) return [activeLevel];
    for (let i = 1; i < resolved.length; i++) {
      const layer = cutoutBackgroundLayers.get(resolved[i].id);
      if (
        layer &&
        layer.currentUrl === resolved[i].cutoutImageUrl &&
        layer.status === 'error' &&
        !layer.getReadyImage()
      ) {
        return [activeLevel];
      }
    }
    // J-13 : au-dessus de la base, les étages intermédiaires disparaissent sous leurs toits.
    return isRoofStack(resolved) ? stackUnderRoofs(resolved) : resolved;
  }

  /**
   * Teste si `mapPos` est recouvert par un pixel opaque d'une découpe d'étage supérieur (D6-B).
   *
   * @param {number} floorIndex
   * @param {MapPoint} mapPos
   * @param {import('../core/types.js').Level[]} stack
   * @param {{ width: number, height: number }} mapExtent
   * @returns {boolean}
   */
  function isPointOccludedAbove(floorIndex, mapPos, stack, mapExtent) {
    // J-13 : sous un toit de la base, un pion est caché et ne se saisit pas.
    if (floorIndex === 0 && isRoofStack(stack)) {
      const emprise = roofMaskLayer.getReadyImage();
      if (emprise && isPointInCutoutImage(emprise, mapPos, mapExtent.width, mapExtent.height)) return true;
    }
    for (let u = floorIndex + 1; u < stack.length; u++) {
      const cutoutImg = cutoutBackgroundLayers.get(stack[u].id)?.getReadyImage() ?? null;
      if (cutoutImg && isPointInCutoutImage(cutoutImg, mapPos, mapExtent.width, mapExtent.height)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Teste si un pion d'un étage inférieur est intégralement occulté par un étage supérieur (D6-B).
   *
   * @param {number} floorIndex
   * @param {import('../core/types.js').Token} token
   * @param {import('../grid/GridAdapter.js').GridAdapter} floorGrid
   * @param {import('../core/types.js').Level[]} stack
   * @param {{ width: number, height: number }} mapExtent
   * @returns {boolean}
   */
  function isTokenOccludedAbove(floorIndex, token, floorGrid, stack, mapExtent) {
    if (floorIndex >= stack.length - 1) return false;
    const cells = floorGrid.cellsOccupied(token.cell, token.sizeCells || 1);
    return cells.every((c) => isPointOccludedAbove(floorIndex, floorGrid.cellCenter(c), stack, mapExtent));
  }

  /**
   * Applique le léger voile / désaturation d'altitude sur les étages `< actif` (décision D7-A).
   *
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} width
   * @param {number} height
   * @param {boolean} videoSuppressed
   */
  function applyAltitudeVeil(ctx, width, height, videoSuppressed) {
    if (width <= 0 || height <= 0) return;
    ctx.save();
    if (!videoSuppressed) {
      ctx.globalCompositeOperation = 'saturation';
      ctx.fillStyle = `rgba(128, 128, 128, ${STACK_BELOW_DESATURATION_ALPHA})`;
      ctx.fillRect(0, 0, width, height);
    }
    // Noir pur pour préserver exactement #000000 dans les zones non explorées de l'étage inférieur
    // (aucune silhouette fantôme entre fog L0 et fog L1 sur écran sombre / TV OLED).
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(0, 0, 0, ${STACK_BELOW_VEIL_ALPHA})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  return {
    overlayLayer,
    roofLayer,
    isRoofStack,
    getCutoutLayer,
    clearAllBackgroundFailures,
    getLightLayerForFloor,
    getFogLayerForFloor,
    ensureStackScratch,
    getEffectiveStack,
    isPointOccludedAbove,
    isTokenOccludedAbove,
    applyAltitudeVeil,
  };
}
