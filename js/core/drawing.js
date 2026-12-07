// @ts-check

import { DRAWING_MAX_POINTS } from './constants.js';

/** @typedef {import('./types.js').CellPoint} CellPoint */

/** Tolérance de départ de Douglas-Peucker, en cases. */
const TOLERANCE_DEPART = 0.02;
/** Nombre de doublements de la tolérance avant de décimer. */
const DOUBLEMENTS_MAX = 12;

/** @param {number} n */
const arrondi2 = (n) => Math.round(n * 100) / 100;

/**
 * Distance d'un point au segment [a, b], en cases.
 * @param {CellPoint} p @param {CellPoint} a @param {CellPoint} b
 */
function distanceSegment(p, a, b) {
  const dx = b.cellX - a.cellX;
  const dy = b.cellY - a.cellY;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.cellX - a.cellX) * dx + (p.cellY - a.cellY) * dy) / l2));
  return Math.hypot(p.cellX - (a.cellX + t * dx), p.cellY - (a.cellY + t * dy));
}

/**
 * Douglas-Peucker itératif (pas de récursion : un tracé de plusieurs milliers de points ne doit
 * pas saturer la pile). Garde le premier et le dernier point.
 * @param {CellPoint[]} points @param {number} tolerance
 * @returns {CellPoint[]}
 */
function douglasPeucker(points, tolerance) {
  const garde = new Array(points.length).fill(false);
  garde[0] = true;
  garde[points.length - 1] = true;
  /** @type {Array<[number, number]>} */
  const pile = [[0, points.length - 1]];
  while (pile.length > 0) {
    const [debut, fin] = /** @type {[number, number]} */ (pile.pop());
    let max = -1;
    let indice = -1;
    for (let i = debut + 1; i < fin; i++) {
      const d = distanceSegment(points[i], points[debut], points[fin]);
      if (d > max) { max = d; indice = i; }
    }
    if (indice >= 0 && max > tolerance) {
      garde[indice] = true;
      pile.push([debut, indice], [indice, fin]);
    }
  }
  return points.filter((_, i) => garde[i]);
}

/**
 * Décimation uniforme à `maxPoints` points, premier et dernier gardés.
 * @param {CellPoint[]} points @param {number} maxPoints
 * @returns {CellPoint[]}
 */
function decimer(points, maxPoints) {
  if (points.length <= maxPoints) return points;
  const pas = (points.length - 1) / (maxPoints - 1);
  /** @type {CellPoint[]} */
  const sortie = [];
  for (let i = 0; i < maxPoints - 1; i++) sortie.push(points[Math.round(i * pas)]);
  sortie.push(points[points.length - 1]);
  return sortie;
}

/**
 * Simplifie un tracé à main levée (G-8) : deux décimales, doublons consécutifs ôtés, puis
 * Douglas-Peucker à tolérance croissante jusqu'à tenir sous `maxPoints`. Un tracé trop long est
 * toujours simplifié, jamais refusé. Moins de deux points distincts : `[]`.
 *
 * @param {CellPoint[]} points Points en coordonnées de cellule (lecture de géométrie)
 * @param {number} [maxPoints]
 * @returns {CellPoint[]}
 */
export function simplifyStroke(points, maxPoints = DRAWING_MAX_POINTS) {
  /** @type {CellPoint[]} */
  const nets = [];
  for (const p of points) {
    const q = { cellX: arrondi2(p.cellX), cellY: arrondi2(p.cellY) };
    const dernier = nets.at(-1);
    if (dernier && dernier.cellX === q.cellX && dernier.cellY === q.cellY) continue;
    nets.push(q);
  }
  if (nets.length < 2) return [];

  let tolerance = TOLERANCE_DEPART;
  let resultat = douglasPeucker(nets, tolerance);
  for (let i = 0; i < DOUBLEMENTS_MAX && resultat.length > maxPoints; i++) {
    tolerance *= 2;
    resultat = douglasPeucker(nets, tolerance);
  }
  return decimer(resultat, maxPoints);
}
