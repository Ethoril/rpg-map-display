// @ts-check
import { RENDER_RESOLUTION_CAP } from '../core/constants.js';

export const CANVAS_LAYER_ORDER = Object.freeze([
  'background',
  'grid',
  // ⭐ Rang 3 — chantier Z, 26/08/2026. La lumière module le DÉCOR (fond et quadrillage) et
  // s'arrête là : tout ce qui suit garde ses couleurs propres, parce que sa lisibilité à trois
  // écrans a été validée en séance.
  //
  // ⛔ **C'est ICI que l'ordre vit, pas au point d'appel.** `renderLayerStack` parcourt cette
  // liste, jamais les clés qu'on lui passe : une couche branchée dans `gm.js` mais absente
  // d'ici n'est jamais appelée, **en silence**. C'est ce qui est arrivé à `light` le 26/08, et
  // ni le typage ni la porte ne l'ont vu — seule l'image l'a montré.
  'light',
  // ⭐ Rang 3b — G-8 : le trait du MJ se pose sur le décor éclairé et SOUS tout le reste, donc sous
  // le fog : un trait dans une zone non révélée ne se voit pas sur la tablette, et apparaît à la
  // révélation sans nouvel envoi.
  'drawings',
  'walls',
  'portals',
  'links',
  'moveZone',
  'movePlan',
  'templates',
  // Traits d'engagement de l'outil MJ (contrat de liaison §10) — ⛔ vue MJ SEULE, SOUS les pions :
  // tracé de centre à centre, il se voit entre les médaillons sans barrer portraits ni initiales.
  'engagements',
  'tokens',
  // Effets de blessure et de mort (contrat §9) : sur les pions, SOUS le fog — un effet dans une
  // case non vue ne doit pas la trahir à la tablette.
  'fx',
  'fog',
  'feedback',
  // ⭐ Rang 12 — chantier C-2, ⛔ vue MJ SEULE. Écart assumé au patron des portes : une porte
  // fermée n'a pas besoin de se dessiner, le décor la montre déjà ; une lampe éteinte, si —
  // rien dans le décor ne la signale. Décision du mainteneur du 10/09/2026.
  'lightMarkers',
  'measure',
  // ⭐ Le ping est **au-dessus du fog**, délibérément. Un marqueur « regarde ici » masqué par le
  // brouillard serait invisible sans que le MJ sache pourquoi, et il pointerait dans le vide. Ce
  // n'est pas une fuite : le MJ désigne cet endroit **exprès**, c'est un acte explicite, alors
  // qu'une fuite est ce qui échappe. Dernier de la pile pour la même raison — rien ne doit le
  // recouvrir, pas même le retour de destination.
  'pings',
]);

/**
 * Exécute les fonctions de rendu dans l'ordre canonique. Une couche non encore
 * implantée peut être omise sans créer de faux conteneur.
 *
 * @param {Partial<Record<(typeof CANVAS_LAYER_ORDER)[number], () => void>>} renderers
 */
export function renderLayerStack(renderers) {
  for (const name of CANVAS_LAYER_ORDER) {
    const render = renderers[name];
    if (render) render();
  }
}

/**
 * Initialise un canvas 2D sans installer d'écouteur global. Le point d'entrée
 * reste propriétaire du resize et de l'invalidation qui doit en découler.
 *
 * @param {HTMLCanvasElement} [canvasElement]
 * @returns {Promise<{
 *   canvas: HTMLCanvasElement,
 *   context: CanvasRenderingContext2D,
 *   resolution: number,
 *   width: number,
 *   height: number,
 *   resize: () => boolean
 * }>}
 */
export async function initStage(canvasElement) {
  const canvas = canvasElement || document.createElement('canvas');
  const resolution = typeof window === 'undefined'
    ? 1
    : Math.min(window.devicePixelRatio || 1, RENDER_RESOLUTION_CAP);
  let logicalWidth = 0;
  let logicalHeight = 0;

  function resize() {
    const parent = canvas.parentElement;
    const width = Math.max(
      1,
      parent?.clientWidth ||
        canvas.clientWidth ||
        (typeof window !== 'undefined' ? window.innerWidth : 800)
    );
    const height = Math.max(
      1,
      parent?.clientHeight ||
        canvas.clientHeight ||
        (typeof window !== 'undefined' ? window.innerHeight : 600)
    );
    const backingWidth = Math.max(1, Math.round(width * resolution));
    const backingHeight = Math.max(1, Math.round(height * resolution));
    const changed = canvas.width !== backingWidth || canvas.height !== backingHeight;

    if (changed) {
      canvas.width = backingWidth;
      canvas.height = backingHeight;
    }
    logicalWidth = width;
    logicalHeight = height;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    return changed;
  }

  resize();
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Impossible de récupérer le contexte 2D du canvas');
  }

  return {
    canvas,
    context,
    resolution,
    get width() { return logicalWidth; },
    get height() { return logicalHeight; },
    resize,
  };
}
