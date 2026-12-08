// @ts-check

import { DRAWING_HIT_SCREEN_PX } from '../core/constants.js';

/**
 * @typedef {import('../core/types.js').Drawing} Drawing
 * @typedef {import('../core/types.js').MapPoint} MapPoint
 */

/**
 * Distance d'un point à un segment, en pixels carte.
 *
 * @param {MapPoint} p
 * @param {MapPoint} a
 * @param {MapPoint} b
 * @returns {number}
 */
function distanceToSegment(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Désigne le trait sous le doigt du MJ (gomme, G-8) : seuls les traits de l'étage affiché comptent,
 * le plus proche gagne. Marge = `DRAWING_HIT_SCREEN_PX` en pixels écran (donc divisée par le zoom
 * pour rester la même sous le doigt) + la demi-épaisseur du trait.
 *
 * Les points sont lus en GÉOMÉTRIE (`mapFromGeometryPoint`), comme le rendu : désigner ce qui est
 * dessiné, pas ce qui serait dessiné ailleurs.
 *
 * @param {import('../grid/GridAdapter.js').GridAdapter} grid Grille de l'étage affiché
 * @param {string} levelId Étage affiché
 * @param {Drawing[]} drawings Traits de toute la campagne
 * @param {MapPoint} mapPos Position du tap en pixels carte
 * @param {number} zoom Zoom courant de la caméra
 * @returns {{ drawing: Drawing, dist: number } | null}
 */
export function findHitDrawing(grid, levelId, drawings, mapPos, zoom) {
  if (!grid || !mapPos || !Array.isArray(drawings)) return null;
  const margin = DRAWING_HIT_SCREEN_PX / Math.max(zoom, 1e-4);
  const origin = grid.mapFromGeometryPoint({ cellX: 0, cellY: 0 });
  /** @type {{ drawing: Drawing, dist: number } | null} */
  let best = null;
  let bestScore = Infinity;
  for (const drawing of drawings) {
    if (!drawing || drawing.levelId !== levelId || !Array.isArray(drawing.points) || drawing.points.length < 1) continue;
    const halfWidth = (grid.mapFromGeometryPoint({ cellX: drawing.width, cellY: 0 }).x - origin.x) / 2;
    const pts = drawing.points.map((pt) => grid.mapFromGeometryPoint(pt));
    let dist = Infinity;
    if (pts.length === 1) dist = Math.hypot(mapPos.x - pts[0].x, mapPos.y - pts[0].y);
    for (let i = 0; i < pts.length - 1; i++) {
      dist = Math.min(dist, distanceToSegment(mapPos, pts[i], pts[i + 1]));
    }
    if (dist > margin + Math.abs(halfWidth)) continue;
    if (dist < bestScore) {
      bestScore = dist;
      best = { drawing, dist };
    }
  }
  return best;
}
