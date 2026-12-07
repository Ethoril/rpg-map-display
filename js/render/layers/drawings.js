// @ts-check

/**
 * @typedef {import('../../core/types.js').Drawing} Drawing
 * @typedef {import('../../core/types.js').MapPoint} MapPoint
 * @typedef {{ points: MapPoint[], color: string, width: number }} DrawingPreview Trait en cours du MJ :
 *   points en pixels carte, épaisseur en cases (jamais publié avant le relâchement).
 */

/**
 * Couche des traits à main levée du MJ (G-8). Ne lit pas le store, ne mute rien : elle dessine ce
 * qu'on lui donne. Posée au rang 3b de `CANVAS_LAYER_ORDER` — sur le décor éclairé, sous le fog.
 */
export class DrawingsLayer {
  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {import('../../grid/GridAdapter.js').GridAdapter} grid
   * @param {import('../../core/types.js').Level} level Étage affiché
   * @param {Drawing[]} drawings Traits de toute la campagne : seuls ceux de l'étage sont dessinés
   * @param {DrawingPreview|null} [preview] Trait en cours, dessiné pareil
   * @returns {number} Nombre de traits dessinés (aperçu compris)
   */
  render(ctx, grid, level, drawings, preview = null) {
    if (!ctx || !grid || !level) return 0;
    const delivered = Array.isArray(drawings) ? drawings.filter((d) => d && d.levelId === level.id) : [];
    if (delivered.length === 0 && !(preview && preview.points.length > 0)) return 0;

    const origin = grid.mapFromGeometryPoint({ cellX: 0, cellY: 0 });
    /** @param {number} widthCells */
    const widthPx = (widthCells) => grid.mapFromGeometryPoint({ cellX: widthCells, cellY: 0 }).x - origin.x;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    let count = 0;
    /** @param {MapPoint[]} pts @param {string} color @param {number} width */
    const stroke = (pts, color, width) => {
      if (pts.length === 0) return;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      // Un point seul se dessine comme un point (capuchon rond), pas comme rien.
      if (pts.length === 1) ctx.lineTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.strokeStyle = color;
      ctx.lineWidth = widthPx(width);
      ctx.stroke();
      count++;
    };
    for (const d of delivered) {
      stroke(d.points.map((pt) => grid.mapFromGeometryPoint(pt)), d.color, d.width);
    }
    if (preview) stroke(preview.points, preview.color, preview.width);
    ctx.restore();
    return count;
  }
}
