// @ts-check

/**
 * @typedef {Object} CalibrationParams
 * @property {{ x?: number, y?: number, w: number, h?: number }} rectPx Rectangle de sélection en pixels carte
 * @property {number} cellsWide Nombre de cases en largeur
 * @property {number} [cellsHigh] Nombre de cases en hauteur (optionnel)
 * @property {{ w: number, h: number }} [imageSize] Dimensions totales de l'image
 */

/**
 * Calibre une image simple (source B) à partir d'un rectangle de sélection.
 *
 * @param {CalibrationParams} params
 * @returns {{ pxPerCell: number, offsetX: number, offsetY: number, widthCells: number, heightCells: number }}
 */
export function calibrateFromRect(params) {
  const { rectPx, cellsWide, cellsHigh, imageSize } = params;
  if (!rectPx || !cellsWide || cellsWide <= 0) {
    throw new Error('Paramètres de calibration invalides');
  }

  const pxPerCell = rectPx.w / cellsWide;
  const offsetX = rectPx.x ?? 0;
  const offsetY = rectPx.y ?? 0;

  let widthCells = 0;
  let heightCells = 0;
  if (imageSize) {
    widthCells = Math.round(imageSize.w / pxPerCell);
    heightCells = Math.round(imageSize.h / pxPerCell);
  } else if (cellsHigh) {
    widthCells = cellsWide;
    heightCells = cellsHigh;
  }

  return {
    pxPerCell,
    offsetX,
    offsetY,
    widthCells,
    heightCells,
  };
}
