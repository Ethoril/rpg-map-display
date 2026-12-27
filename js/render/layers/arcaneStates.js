// @ts-check

import { mixHex } from '../medallion.js';
import { FX_IMAGE_DIR } from './fx.js';

/**
 * Rendu « Arcane » de la vue joueurs : le pinceau partagé (halos, silhouettes, flammes) et les
 * marques des états des quatre jeux (docs/CADRAGE-RENDU-ARCANE-2026-12-23.md).
 *
 * Un état a une entrée animée de `STATE_ENTRY` unités, puis une marque FIXE : passé cet âge, aucune
 * fonction d'ici ne lit plus le temps, et la tablette n'a donc rien à redessiner. Les badges chiffrés
 * de `statusBadges.js` restent la source des niveaux ; un état sans marque ici n'a que son badge.
 */

export const TAU = Math.PI * 2;

/** Durée de l'entrée d'un état, à l'horloge des effets. */
export const STATE_ENTRY = 900;

/** @param {number} v @param {number} [a] @param {number} [b] */
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** @param {number} t */
export const smooth = (t) => { const k = clamp(t); return k * k * (3 - 2 * k); };
/** @param {number} t */
export const easeOut = (t) => 1 - (1 - clamp(t)) ** 3;
/** @param {number} t */
export const overshoot = (t) => { const k = clamp(t); return Math.max(0, 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2); };
/** Hasard reproductible, entre 0 et 1. @param {number} n */
export const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

/** Une couleur `#rrggbb`, ou un gris neutre : les halos lui ajoutent leur opacité. @param {unknown} c */
export function hex6(c) {
  if (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)) return c;
  if (typeof c === 'string' && /^#[0-9a-f]{3}$/i.test(c)) return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`;
  return '#8a8f98';
}

/** Silhouettes, sur une trame de 24 × 24. */
const SHAPES = {
  crane: 'M12 1a10 10 0 0 0-10 10c0 3 1 5 4 7v5h3v-3h1.500v3h3v-3H15v3h3v-5c3-2 4-4 4-7A10 10 0 0 0 12 1zM8 9a2.500 2.500 0 1 0 .01 0zM16 9a2.500 2.500 0 1 0 .01 0zM12 14l1.500 3h-3z',
  oeil: 'M0 12C5 4 19 4 24 12 19 20 5 20 0 12zM12 7a5 5 0 1 0 .01 0z',
  fleche: 'M12 1l9 10h-6v12H9V11H3z',
  feuille: 'M12 23c-9-6-9-15 0-22 9 7 9 16 0 22zM11.500 5v15h1V5z',
  poids: 'M9 6a3.500 3.500 0 1 1 6 0h3l4 16H2L6 6zM12 2.300a1.500 1.500 0 1 0 .01 0z',
  coeur: 'M12 22C4 15 2 11 2 8a5 5 0 0 1 10-2 5 5 0 0 1 10 2c0 3-2 7-10 14z',
  plume: 'M4 22C5 10 11 3 21 2c0 9-6 15-14 16l-2 4z',
  note: 'M9 3l11-2v15a4 3.500 0 1 1-2-3V6l-7 1.300V19a4 3.500 0 1 1-2-3z',
  engrenage: 'M10 1h4l.6 3 2.200.9 2.600-1.700 2.800 2.800-1.700 2.600.9 2.200 3 .6v4l-3 .6-.9 2.200 1.700 2.600-2.800 2.800-2.600-1.700-2.200.9-.6 3h-4l-.6-3-2.200-.9-2.600 1.700-2.800-2.800 1.700-2.600-.9-2.200-3-.6v-4l3-.6.9-2.200-1.700-2.600 2.800-2.800 2.600 1.700 2.200-.9zM12 8a4 4 0 1 0 .01 0z',
  fiole: 'M9 1h6v2h-1v6l6 11c1 2 0 3-2 3H6c-2 0-3-1-2-3l6-11V3H9z',
  papillon: 'M12 7c2-6 10-7 11-3 1 5-3 8-7 8 4 1 5 6 2 9-3 1-6-2-6-7 0 5-3 8-6 7-3-3-2-8 2-9-4 0-8-3-7-8 1-4 9-3 11 3z',
  ecu: 'M12 1l10 3v8c0 6-4 9-10 12C6 21 2 18 2 12V4z',
  point: 'M7 8c0-9 14-8 11 1-1 3-4 3-4 7h-4c0-6 4-5 4-8 0-2-3-2-3 0zM10 18h4v4h-4z',
  poing: 'M4 8c0-3 3-4 4-2 1-3 4-3 4 0 1-3 4-3 4 0 1-2 4-1 4 2v8c0 4-3 6-7 6H9c-3 0-5-3-5-6zM8 8v5M12 7v6M16 8v5',
};

/** Couleurs de halo gardées en mémoire. */
const GLOW_CACHE_LIMIT = 64;

/**
 * @typedef {CanvasRenderingContext2D} Ctx
 * @typedef {HTMLCanvasElement} Toile
 * @typedef {{ complete: boolean, naturalWidth: number } & CanvasImageSource} FxImage
 */

/** Les dessins élémentaires, communs aux effets et aux états. */
export class ArcanePen {
  /**
   * @param {{
   *   canvasFactory?: (width: number, height: number) => Toile,
   *   loadImage?: (url: string) => FxImage,
   *   invalidate?: () => void,
   * }} [options]
   */
  constructor(options = {}) {
    this.canvasFactory = options.canvasFactory ?? ((width, height) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      return canvas;
    });
    this.loadImage = options.loadImage ?? ((url) => {
      const image = new Image();
      image.onload = () => options.invalidate?.();
      image.src = url;
      return image;
    });
    /** @type {Map<string, Toile>} */
    this.glows = new Map();
    /** @type {Map<string, FxImage>} */
    this.images = new Map();
    /** @type {Map<string, Path2D>} */
    this.paths = new Map();
  }

  /** @param {number} width @param {number} [height] */
  canvas(width, height = width) {
    return this.canvasFactory(Math.max(1, Math.ceil(width)), Math.max(1, Math.ceil(height)));
  }

  /** Disque dégradé d'une couleur, peint une fois. @param {string} color @param {number} [core] part pleine */
  glow(color, core = 0) {
    const key = `${color}|${core}`;
    let canvas = this.glows.get(key);
    if (canvas) return canvas;
    if (this.glows.size >= GLOW_CACHE_LIMIT) this.glows.clear();
    canvas = this.canvas(128);
    const ctx = /** @type {Ctx} */ (canvas.getContext('2d'));
    const gradient = ctx.createRadialGradient(64, 64, 64 * core, 64, 64, 64);
    gradient.addColorStop(0, `${color}ff`);
    gradient.addColorStop(0.5, `${color}80`);
    gradient.addColorStop(1, `${color}00`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
    this.glows.set(key, canvas);
    return canvas;
  }

  /**
   * Lumière additive.
   * @param {Ctx} ctx @param {number} x @param {number} y @param {number} radius @param {string} color
   * @param {number} [alpha] @param {number} [radiusY]
   */
  light(ctx, x, y, radius, color, alpha = 1, radiusY = radius) {
    if (alpha <= 0 || radius <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha *= clamp(alpha);
    ctx.drawImage(this.glow(color), x - radius, y - radiusY, radius * 2, radiusY * 2);
    ctx.restore();
  }

  /**
   * Voile coloré, qui couvre au lieu d'éclairer.
   * @param {Ctx} ctx @param {number} x @param {number} y @param {number} radius @param {string} color @param {number} [alpha]
   */
  veil(ctx, x, y, radius, color, alpha = 1) {
    if (alpha <= 0 || radius <= 0) return;
    ctx.save();
    ctx.globalAlpha *= clamp(alpha);
    ctx.drawImage(this.glow(color, 0.35), x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  /**
   * @param {Ctx} ctx @param {keyof typeof SHAPES} name @param {number} x @param {number} y @param {number} size
   * @param {string} color @param {number} [alpha] @param {number} [rotation]
   */
  shape(ctx, name, x, y, size, color, alpha = 1, rotation = 0) {
    let path = this.paths.get(name);
    if (!path) this.paths.set(name, path = new Path2D(SHAPES[name]));
    ctx.save();
    ctx.globalAlpha *= clamp(alpha);
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.scale(size / 24, size / 24);
    ctx.translate(-12, -12);
    ctx.fillStyle = color;
    ctx.fill(path, 'evenodd');
    ctx.restore();
  }

  /**
   * Nappe de flammes (image sur fond noir, posée en `screen`). `age` constant : flammes fixes.
   * @param {Ctx} ctx @param {number} x @param {number} y @param {number} radius @param {number} alpha
   * @param {number} age @param {0|1} sheet
   */
  flame(ctx, x, y, radius, alpha, age, sheet) {
    const url = `${FX_IMAGE_DIR}${sheet ? 'flammes-2' : 'flammes-1'}.webp`;
    let image = this.images.get(url);
    if (!image) this.images.set(url, image = this.loadImage(url));
    if (!image.complete || !image.naturalWidth || radius <= 0) return;
    const half = radius * (1 + 0.08 * Math.sin(age / 85 + sheet));
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha *= clamp(alpha);
    ctx.translate(x, y);
    ctx.rotate(sheet * 2.1);
    ctx.drawImage(image, -half, -half, half * 2, half * 2);
    ctx.restore();
  }

  /**
   * Cordes serrées autour d'un pion.
   * @param {Ctx} ctx @param {number} x @param {number} y @param {number} w @param {string} color @param {number} progress
   */
  ropes(ctx, x, y, w, color, progress) {
    ctx.save();
    ctx.lineCap = 'round';
    [-0.75, 0.7, -0.1, 0.25].forEach((angle, j) => {
      const half = w * 0.5;
      const offset = (j - 1.5) * w * 0.12;
      ctx.beginPath();
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.moveTo(-half, offset);
      ctx.quadraticCurveTo(0, offset + w * 0.22, -half + 2 * half * progress, offset);
      ctx.restore();
      ctx.strokeStyle = mixHex(color, '#000000', 0.65);
      ctx.lineWidth = w * 0.085;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = w * 0.045;
      ctx.stroke();
    });
    ctx.restore();
  }
}

/**
 * Ce qu'une marque reçoit : le pion (centre, diamètre), l'avancement de l'entrée `k` (0 à 1), sa
 * version amortie `e`, l'âge, et `live` tant que l'entrée court. `live` faux : rien ne dépend du temps.
 * @typedef {{ x: number, y: number, w: number, k: number, e: number, age: number, live: boolean }} Mark
 */

/** Découpe le disque du pion. @param {Ctx} ctx @param {Mark} m */
function clipDisc(ctx, { x, y, w }) {
  ctx.beginPath();
  ctx.arc(x, y, w * 0.49, 0, TAU);
  ctx.clip();
}

/** Fissures d'un pion Brisé, en fractions du diamètre : départ puis arrivée. */
const CRACKS = [
  [0, 0, -0.5, -0.35], [0, 0, 0.12, -0.5], [0, 0, 0.5, -0.1], [0, 0, 0.3, 0.45], [0, 0, -0.25, 0.48],
  [0, 0, -0.5, 0.12], [-0.25, -0.17, -0.1, -0.5], [0.25, -0.05, 0.4, -0.4], [0.15, 0.22, 0.5, 0.25],
  [-0.12, 0.24, -0.45, 0.35],
];

/** @param {ArcanePen} pen @param {Ctx} ctx @param {Mark} m @param {boolean} terror */
function drawFear(pen, ctx, m, terror) {
  const { x, y, w, k, e, age, live } = m;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha *= 0.8;
  ctx.strokeStyle = terror ? '#7a1fd0' : '#6b63c8';
  ctx.lineWidth = w * 0.03;
  ctx.beginPath();
  for (let i = 0; i <= 48; i++) {
    const a = TAU * i / 48;
    const radius = w * (0.55 + (i % 2 ? (terror ? 0.17 : 0.08) : 0) * e);
    ctx.lineTo(x + Math.cos(a) * radius, y + Math.sin(a) * radius);
  }
  ctx.stroke();
  ctx.restore();
  pen.shape(ctx, terror ? 'crane' : 'oeil', x, y - w * 0.68, w * (terror ? 0.46 : 0.36) * overshoot(age / 350), terror ? '#d8b8ff' : '#b8b4ff');
  if (terror && live) {
    pen.veil(ctx, x, y - w * 0.3, w * 1.5 * e, '#12041f', 0.7 * (1 - k));
    pen.shape(ctx, 'crane', x, y - w * 0.4, w * 1.7 * e, '#b48aff', 0.7 * (1 - k));
  }
}

/**
 * Une marque par état. L'appelant encadre chaque appel de `save` / `restore`.
 * @type {Record<string, (pen: ArcanePen, ctx: Ctx, m: Mark) => void>}
 */
const MARKS = {
  // À Terre et Fatigué se lisent d'abord à la posture du pion (`statePose`).
  prone: () => {},
  stunned: (pen, ctx, { x, y, w, e }) => {
    for (let i = 0; i < 4; i++) {
      const a = TAU * i / 4 - (1 - e) * 5;
      const sx = x + Math.cos(a) * w * 0.46;
      const sy = y - w * 0.38 + Math.sin(a) * w * 0.14;
      pen.light(ctx, sx, sy, w * 0.13, '#ffe25a', 0.8);
      ctx.fillStyle = '#fff3a8';
      ctx.beginPath();
      for (let j = 0; j < 10; j++) {
        const radius = w * (j % 2 ? 0.032 : 0.08);
        ctx.lineTo(sx + Math.cos(j * TAU / 10 - 1.57) * radius, sy + Math.sin(j * TAU / 10 - 1.57) * radius);
      }
      ctx.fill();
    }
  },
  unconscious: (_pen, ctx, { x, y, w, e }) => {
    ctx.fillStyle = `rgba(16,12,34,${0.62 * e})`;
    ctx.beginPath();
    ctx.arc(x, y, w * 0.49, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#cfd6ff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 3; i++) {
      const z = clamp(e * 3 - i);
      ctx.globalAlpha = z;
      ctx.font = `800 ${w * (0.2 + i * 0.07)}px sans-serif`;
      ctx.fillText('z', x + w * (0.12 + i * 0.16), y - w * (0.12 + i * 0.17) + (1 - z) * w * 0.2);
    }
  },
  // Mourant : plongé dans l'ombre et cerné de rouge, sans les « z » du sommeil (David, 26/12/2026).
  dying: (_pen, ctx, { x, y, w, e }) => {
    ctx.fillStyle = `rgba(30,4,8,${0.6 * e})`;
    ctx.beginPath();
    ctx.arc(x, y, w * 0.49, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#ff5a3a';
    ctx.lineWidth = w * 0.045;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const [px, py] of [[-0.45, 0], [-0.16, 0], [-0.08, -0.2], [0.03, 0.18], [0.12, -0.08], [0.18, 0], [0.45, 0]]) ctx.lineTo(x + px * w * e, y + py * w);
    ctx.stroke();
  },
  // Neutralisé : le portrait passe derrière des barreaux ternes.
  incapacitated: (_pen, ctx, { x, y, w, e }) => {
    ctx.fillStyle = `rgba(40,46,60,${0.6 * e})`;
    ctx.beginPath();
    ctx.arc(x, y, w * 0.49, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#c4ccd8';
    ctx.lineWidth = w * 0.05;
    ctx.beginPath();
    for (let i = -2; i <= 2; i++) {
      const half = Math.sqrt(0.25 - (i * 0.19) ** 2) * w * e;
      ctx.moveTo(x + i * 0.19 * w, y - half);
      ctx.lineTo(x + i * 0.19 * w, y + half);
    }
    ctx.stroke();
    ctx.strokeStyle = '#8a94a6';
    ctx.lineWidth = w * 0.06;
    ctx.beginPath();
    ctx.arc(x, y, w * 0.52, 0, TAU * e);
    ctx.stroke();
  },
  // Surchargé : un poids tombe sur le pion et y reste.
  overloaded: (pen, ctx, { x, y, w, age }) => {
    const size = overshoot(age / 380);
    const top = y - w * (0.62 + 0.5 * (1 - clamp(age / 200)));
    pen.shape(ctx, 'poids', x, top, w * 0.62 * size, '#17141c');
    pen.shape(ctx, 'poids', x, top, w * 0.54 * size, '#a7a2b4');
  },
  blinded: (pen, ctx, m) => {
    const { x, y, w, e } = m;
    clipDisc(ctx, m);
    ctx.fillStyle = '#0b0a12';
    ctx.save();
    ctx.translate(x, y - w * 0.1);
    ctx.rotate(-0.08);
    ctx.fillRect(-w * e / 2, -w * 0.09, w * e, w * 0.18);
    ctx.restore();
    pen.veil(ctx, x - w * 0.25, y - w * 0.1, w * 0.26, '#0b0a12', e);
    pen.veil(ctx, x + w * 0.25, y - w * 0.12, w * 0.26, '#0b0a12', e);
  },
  deafened: (_pen, ctx, { x, y, w, k, live }) => {
    ctx.strokeStyle = '#d5dcec';
    ctx.lineCap = 'round';
    ctx.lineWidth = w * 0.035;
    for (const side of [0, Math.PI]) {
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = clamp((live ? Math.sin(Math.PI * clamp(k * 2 - i * 0.2)) + 0.75 * k : 0.75) * (1 - i * 0.2));
        ctx.beginPath();
        ctx.arc(x, y, w * (0.55 + i * 0.09), side - 0.4, side + 0.4);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = k;
    ctx.strokeStyle = '#ff5a4a';
    ctx.lineWidth = w * 0.05;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x + side * w * 0.55, y + w * 0.2);
      ctx.lineTo(x + side * w * 0.75, y - w * 0.2);
      ctx.stroke();
    }
  },
  bleeding: (_pen, ctx, { x, y, w, k, e, live }) => {
    ctx.strokeStyle = '#b0121a';
    ctx.lineWidth = w * 0.045;
    ctx.globalAlpha *= 0.85;
    ctx.beginPath();
    ctx.arc(x, y, w * 0.47, 0.35, Math.PI - 0.35);
    ctx.stroke();
    ctx.fillStyle = '#c4141d';
    for (let i = 0; i < 6; i++) {
      const offset = (i - 2.5) * 0.14;
      const dropX = x + offset * w;
      const top = y + Math.sqrt(Math.max(0, 0.22 - offset ** 2)) * w;
      const length = w * (0.07 + 0.13 * hash(i * 3)) * e;
      ctx.beginPath();
      ctx.moveTo(dropX - w * 0.022, top);
      ctx.lineTo(dropX - w * 0.03, top + length);
      ctx.arc(dropX, top + length, w * 0.034, Math.PI, 0, true);
      ctx.lineTo(dropX + w * 0.022, top);
      ctx.fill();
      if (live) {
        const fall = (k * 2 + i * 0.17) % 1;
        ctx.beginPath();
        ctx.arc(dropX, top + length + fall * w * 0.35, w * 0.03 * (1 - fall), 0, TAU);
        ctx.fill();
      }
    }
  },
  surprised: (pen, ctx, { x, y, w, k, age, live }) => {
    const scale = overshoot(age / 300);
    const top = y - w * 0.62;
    pen.light(ctx, x, top, w * 0.4 * scale, '#ffb02a', live ? 1 - k * 0.6 : 0.4);
    ctx.translate(x, top);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#ffd24a';
    ctx.strokeStyle = '#4a2200';
    ctx.lineWidth = w * 0.03;
    ctx.beginPath();
    ctx.moveTo(-w * 0.07, -w * 0.24);
    ctx.lineTo(w * 0.07, -w * 0.24);
    ctx.lineTo(w * 0.035, w * 0.06);
    ctx.lineTo(-w * 0.035, w * 0.06);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, w * 0.15, w * 0.05, 0, TAU);
    ctx.stroke();
    ctx.fill();
  },
  entangled: (pen, ctx, { x, y, w, e }) => pen.ropes(ctx, x, y, w, '#b89a62', e),
  ablaze: (pen, ctx, { x, y, w, e, age, live }) => {
    const flicker = live ? age : 0;
    pen.light(ctx, x, y, w * 0.95, '#ff6a1f', 0.55);
    pen.flame(ctx, x, y - w * 0.05, w * 0.72 * e, 0.9, flicker, 0);
    pen.flame(ctx, x, y - w * 0.05, w * 0.62 * e, 0.7, flicker, 1);
  },
  broken: (_pen, ctx, m) => {
    const { x, y, w, e } = m;
    clipDisc(ctx, m);
    ctx.fillStyle = `rgba(190,200,225,${0.2 * e})`;
    ctx.fillRect(x - w, y - w, w * 2, w * 2);
    for (const [color, width] of /** @type {[string, number][]} */ ([['#0a0c14', 0.05], ['#eef3ff', 0.018]])) {
      ctx.strokeStyle = color;
      ctx.lineWidth = w * width;
      ctx.beginPath();
      for (const [x0, y0, x1, y1] of CRACKS) {
        const dx = (x1 - x0) * e;
        const dy = (y1 - y0) * e;
        ctx.moveTo(x + x0 * w, y + y0 * w);
        ctx.lineTo(x + (x0 + dx * 0.5 + 0.03) * w, y + (y0 + dy * 0.5 - 0.03) * w);
        ctx.lineTo(x + (x0 + dx) * w, y + (y0 + dy) * w);
      }
      ctx.stroke();
    }
  },
  poisoned: (_pen, ctx, m) => {
    const { x, y, w, k, e, live } = m;
    ctx.save();
    clipDisc(ctx, m);
    ctx.fillStyle = `rgba(70,150,30,${0.38 * e})`;
    ctx.fillRect(x - w, y - w, w * 2, w * 2);
    ctx.restore();
    ctx.globalAlpha *= 0.9 * e;
    for (let i = 0; i < 9; i++) {
      const distance = w * (0.3 + 0.24 * hash(i));
      const rise = live ? (k * 1.5 + hash(i * 4)) % 1 : hash(i * 4);
      const bx = x + Math.cos(i * 2.4) * distance;
      const by = y + Math.sin(i * 2.4) * distance - rise * w * 0.2;
      ctx.fillStyle = '#8fe04a';
      ctx.strokeStyle = '#234a10';
      ctx.lineWidth = w * 0.012;
      ctx.beginPath();
      ctx.arc(bx, by, w * (0.03 + 0.045 * hash(i * 6)), 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f0ffd8';
      ctx.beginPath();
      ctx.arc(bx - w * 0.015, by - w * 0.015, w * 0.012, 0, TAU);
      ctx.fill();
    }
  },
  fatigued: (pen, ctx, { x, y, w, e }) => {
    ctx.fillStyle = `rgba(60,62,80,${0.42 * e})`;
    ctx.beginPath();
    ctx.arc(x, y, w * 0.49, 0, TAU);
    ctx.fill();
    for (let i = -1; i <= 1; i++) pen.shape(ctx, 'fleche', x + i * w * 0.24, y - w * 0.62 + w * 0.12 * e, w * 0.17, '#b9c0d8', 0.9 * e, Math.PI);
  },
  tainted: (_pen, ctx, { x, y, w, e }) => {
    ctx.globalAlpha *= 0.85 * e;
    for (let i = 0; i < 8; i++) {
      const a = i * 2.1;
      const distance = w * (0.36 * hash(i * 3) + 0.08);
      ctx.fillStyle = i % 2 ? '#5b4a16' : '#7a6a22';
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * distance, y + Math.sin(a) * distance, w * (0.05 + 0.07 * hash(i)) * e, w * (0.04 + 0.05 * hash(i * 7)) * e, a, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#b4bc5a';
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + (1 - e) * 8;
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * w * 0.55, y - w * 0.12 + Math.sin(a) * w * 0.42, w * 0.036, w * 0.022, a, 0, TAU);
      ctx.fill();
    }
  },
  fear: (pen, ctx, m) => drawFear(pen, ctx, m, false),
  terror: (pen, ctx, m) => drawFear(pen, ctx, m, true),
  frenzy: (pen, ctx, { x, y, w, e, age, live }) => {
    pen.light(ctx, x, y, w * 0.9, '#ff1f2a', 0.45);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = '#ff3a2a';
    ctx.globalAlpha *= 0.85;
    for (let i = 0; i < 14; i++) {
      const a = TAU * i / 14;
      const tip = w * (0.62 + 0.13 * hash(i + (live ? Math.floor(age / 60) : 0))) * e;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a - 0.1) * w * 0.49, y + Math.sin(a - 0.1) * w * 0.49);
      ctx.lineTo(x + Math.cos(a) * tip, y + Math.sin(a) * tip);
      ctx.lineTo(x + Math.cos(a + 0.1) * w * 0.49, y + Math.sin(a + 0.1) * w * 0.49);
      ctx.fill();
    }
  },
  // Affaibli : le gris monte sur le portrait, qui s'effrite.
  weakened: (pen, ctx, m) => {
    const { x, y, w, k, e, age, live } = m;
    ctx.save();
    clipDisc(ctx, m);
    const top = y + w * 0.5 - w * 0.72 * e;
    ctx.fillStyle = 'rgba(70,66,84,.62)';
    ctx.beginPath();
    ctx.moveTo(x - w, y + w);
    for (let i = 0; i <= 20; i++) ctx.lineTo(x - w * 0.5 + w * i / 20, top + Math.sin(i * 1.3 + (live ? age / 70 : 0)) * w * 0.035);
    ctx.lineTo(x + w, y + w);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.fillStyle = '#b6aebf';
    const base = ctx.globalAlpha;
    for (let i = 0; i < 7; i++) {
      const fall = live ? (k * 2 + hash(i)) % 1 : hash(i) * 0.7;
      ctx.globalAlpha = base * 0.85 * (1 - fall);
      ctx.fillRect(x + (hash(i * 3) - 0.5) * w * 0.9, y + w * (0.38 + 0.25 * fall), w * 0.035, w * 0.035);
    }
    ctx.restore();
    const at = y - w * 0.6 + w * 0.08 * e;
    pen.shape(ctx, 'poing', x + w * 0.16, at, w * 0.42, '#1b1722', e, 0.9 * e);
    pen.shape(ctx, 'poing', x + w * 0.16, at, w * 0.36, '#b6aebf', e, 0.9 * e);
  },
  // Charmé : des cœurs tournent puis se posent.
  charmed: (pen, ctx, { x, y, w, e, age }) => {
    pen.light(ctx, x, y, w * 0.85, '#ff6ac0', 0.4);
    for (let i = 0; i < 5; i++) {
      const a = i * TAU / 5 - 1.57 + (1 - e) * 5;
      const cx = x + Math.cos(a) * w * 0.62;
      const cy = y + Math.sin(a) * w * 0.62;
      const size = overshoot(age / 350);
      pen.shape(ctx, 'coeur', cx, cy, w * (0.17 + 0.05 * (i % 2)) * size, '#3a0a28');
      pen.shape(ctx, 'coeur', cx, cy, w * (0.13 + 0.05 * (i % 2)) * size, i % 2 ? '#ff9ad6' : '#ff5ab4');
    }
  },
  // Contraint : une croix de marionnettiste tient le pion par des fils.
  compelled: (pen, ctx, { x, y, w, e }) => {
    const top = y - w * 1.02 - (1 - e) * w * 0.8;
    ctx.strokeStyle = '#e8dcff';
    ctx.lineWidth = w * 0.016;
    for (const [from, tx, ty] of [[-0.42, -0.42, -0.14], [-0.15, -0.2, -0.42], [0.15, 0.2, -0.42], [0.42, 0.42, -0.14]]) {
      ctx.beginPath();
      ctx.moveTo(x + from * w, top);
      ctx.lineTo(x + tx * w, y + ty * w);
      ctx.stroke();
      pen.light(ctx, x + tx * w, y + ty * w, w * 0.08, '#c8a0ff');
    }
    ctx.fillStyle = '#5b3a22';
    ctx.strokeStyle = '#1c1008';
    ctx.lineWidth = w * 0.03;
    ctx.beginPath();
    ctx.rect(x - 0.52 * w, top - 0.045 * w, 1.04 * w, 0.09 * w);
    ctx.rect(x - 0.045 * w, top - 0.14 * w, 0.09 * w, 0.28 * w);
    ctx.stroke();
    ctx.fill();
  },
  // Malade : teint jaune, pustules et sueur.
  diseased: (_pen, ctx, m) => {
    const { x, y, w, e, age } = m;
    ctx.save();
    clipDisc(ctx, m);
    ctx.fillStyle = `rgba(170,160,40,${0.36 * e})`;
    ctx.fillRect(x - w, y - w, w * 2, w * 2);
    for (let i = 0; i < 11; i++) {
      const r = w * (0.12 + 0.32 * hash(i * 5));
      const size = w * (0.025 + 0.03 * hash(i)) * overshoot(clamp(age / 300 - i * 0.12));
      for (const [ink, grown] of /** @type {[string, number][]} */ ([['#7a2a30', 1.5], ['#e8e08a', 0.8]])) {
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(x + Math.cos(i * 2.4) * r, y + Math.sin(i * 2.4) * r, size * grown, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.fillStyle = '#a8d8ff';
    for (const [dx, dy] of [[-0.35, -0.55], [0, -0.66], [0.35, -0.55]]) {
      ctx.save();
      ctx.translate(x + dx * w, y + dy * w);
      ctx.rotate(dx * 1.2);
      ctx.beginPath();
      ctx.moveTo(0, -w * 0.08 * e);
      ctx.quadraticCurveTo(w * 0.07 * e, w * 0.05 * e, 0, w * 0.06 * e);
      ctx.quadraticCurveTo(-w * 0.07 * e, w * 0.05 * e, 0, -w * 0.08 * e);
      ctx.fill();
      ctx.restore();
    }
  },
  // Ralenti : des images en retard, une petite horloge à côté.
  slowed: (_pen, ctx, { x, y, w, e }) => {
    const base = ctx.globalAlpha;
    ctx.strokeStyle = '#7fb8e8';
    ctx.lineCap = 'round';
    ctx.lineWidth = w * 0.045;
    for (let i = 0; i < 3; i++) {
      ctx.globalAlpha = base * (0.75 - i * 0.22) * e;
      ctx.beginPath();
      ctx.arc(x - w * (0.1 + 0.12 * i) * e, y, w * 0.52, 1.75, 4.5);
      ctx.stroke();
    }
    ctx.globalAlpha = base * e;
    const cx = x + w * 0.5;
    const cy = y - w * 0.48;
    const r = w * 0.19;
    ctx.fillStyle = '#14233a';
    ctx.strokeStyle = '#a8d8ff';
    ctx.lineWidth = w * 0.03;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
    ctx.stroke();
    const hand = -1.57 + e * 2.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(hand) * r * 0.7, cy + Math.sin(hand) * r * 0.7);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy - r * 0.5);
    ctx.stroke();
  },
  // Stupéfait : une spirale tourne au-dessus de la tête, puis se fige.
  dazed: (_pen, ctx, { x, y, w, k, e, age, live }) => {
    ctx.lineCap = 'round';
    for (const [color, width] of /** @type {[string, number][]} */ ([['#23182e', 0.07], ['#e6c8ff', 0.035]])) {
      ctx.strokeStyle = color;
      ctx.lineWidth = w * width;
      ctx.beginPath();
      for (let i = 0; i <= 46 * e; i++) {
        const a = i * 0.33 + (live ? age / 110 * (1 - k) : 0);
        const r = w * 0.27 * i / 46;
        ctx.lineTo(x + Math.cos(a) * r * 1.5, y - w * 0.6 + Math.sin(a) * r * 0.75);
      }
      ctx.stroke();
    }
  },
  // Vulnérable : un bouclier fendu, une cible rouge autour du pion.
  defenseless: (pen, ctx, { x, y, w, e }) => {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(x + side * w * 0.13 * e, y - w * 0.66 + w * 0.04 * e);
      ctx.rotate(side * 0.28 * e);
      ctx.beginPath();
      ctx.rect(side < 0 ? -w : 0, -w, w, w * 2);
      ctx.clip();
      pen.shape(ctx, 'ecu', 0, 0, w * 0.5, '#2a1418');
      pen.shape(ctx, 'ecu', 0, 0, w * 0.42, '#ff8f7a');
      ctx.restore();
    }
    ctx.strokeStyle = '#ff6a5a';
    ctx.lineWidth = w * 0.04;
    ctx.globalAlpha *= 0.9;
    for (let i = 0; i < 4; i++) {
      const a = TAU / 8 + i * TAU / 4;
      ctx.beginPath();
      ctx.arc(x, y, w * (0.8 - 0.22 * e), a - 0.28, a + 0.28);
      ctx.stroke();
    }
  },
};

/** Les états qui ont une marque Arcane. */
export const ARCANE_STATES = Object.freeze(Object.keys(MARKS));

/**
 * Peint les marques d'un pion.
 * @param {ArcanePen} pen @param {Ctx} ctx @param {readonly string[]} markers
 * @param {(id: string) => number} ageOf âge de l'état, à l'horloge des effets
 * @param {{ x: number, y: number, w: number }} at
 */
export function drawStates(pen, ctx, markers, ageOf, at) {
  for (const id of markers) {
    const draw = Object.hasOwn(MARKS, id) ? MARKS[id] : null;
    if (!draw) continue;
    const live = ageOf(id) < STATE_ENTRY;
    const age = live ? Math.max(0, ageOf(id)) : STATE_ENTRY;
    const k = age / STATE_ENTRY;
    ctx.save();
    ctx.globalAlpha *= Math.min(1, age / 200);
    draw(pen, ctx, { ...at, k, e: easeOut(k), age, live });
    ctx.restore();
  }
}

/**
 * Posture d'un pion, modifiée par ses effets et ses états. `dx`, `dy` en pixels carte, `lift` en cases.
 * @typedef {{
 *   dx: number, dy: number, lift: number, rotation: number, scaleX: number, scaleY: number, scale: number,
 *   flash: number, walk: number, headingX: number, halo: number, grounded: boolean, alpha: number,
 * }} Pose
 */

/**
 * @param {Pose} pose @param {readonly string[]} markers @param {(id: string) => number} ageOf @param {number} w
 */
export function statePose(pose, markers, ageOf, w) {
  /** @param {string} id */
  const age = (id) => (markers.includes(id) ? Math.max(0, ageOf(id)) : -1);
  let a = age('prone');
  if (a >= 0) {
    const k = overshoot(a / 420);
    pose.grounded = true;
    pose.scaleY *= 1 - 0.42 * k;
    pose.rotation += 0.5 * k;
    pose.dy += w * 0.12 * k;
    pose.halo = 0.35;
  }
  a = age('overloaded');
  if (a >= 0) {
    const k = overshoot(a / 380);
    pose.grounded = true;
    pose.scaleY *= 1 - 0.14 * k;
    pose.scaleX *= 1 + 0.07 * k;
    pose.dy += w * 0.06 * k;
  }
  a = Math.max(age('unconscious'), age('dying'));
  if (a >= 0) {
    const k = smooth(a / 700);
    pose.grounded = true;
    pose.rotation -= 0.28 * k;
    pose.halo = 1 - k;
    pose.dy += w * 0.05 * k;
  }
  a = age('fatigued');
  if (a >= 0) {
    const k = smooth(a / 600);
    pose.grounded = true;
    pose.scaleY *= 1 - 0.07 * k;
    pose.dy += w * 0.05 * k;
    pose.halo = Math.min(pose.halo, 1 - 0.7 * k);
  }
  a = age('stunned');
  if (a >= 0 && a < STATE_ENTRY) pose.rotation += Math.sin(a / 60) * 0.12 * (1 - a / STATE_ENTRY);
  a = Math.max(age('fear'), age('terror'));
  if (a >= 0 && a < STATE_ENTRY) pose.dx += Math.sin(a / 18) * w * 0.035 * (1 - a / STATE_ENTRY);
  a = age('frenzy');
  if (a >= 0) {
    pose.scale *= 1 + 0.06 * overshoot(a / 400);
    if (a < STATE_ENTRY) pose.dx += Math.sin(a / 22) * w * 0.025 * (1 - a / STATE_ENTRY);
  }
  a = age('weakened');
  if (a >= 0) {
    const k = smooth(a / 600);
    pose.scaleY *= 1 - 0.05 * k;
    pose.rotation += 0.09 * k;
    pose.halo = Math.min(pose.halo, 1 - 0.6 * k);
  }
  // Les autres entrées ne font que secouer le pion, puis le rendent à sa posture.
  const shaken = (/** @type {string} */ id) => { const at = age(id); return at >= 0 && at < STATE_ENTRY ? { at, left: 1 - at / STATE_ENTRY } : null; };
  let shake = shaken('dazed');
  if (shake) pose.rotation += Math.sin(shake.at / 130) * 0.2 * shake.left;
  shake = shaken('charmed');
  if (shake) pose.rotation += Math.sin(shake.at / 140) * 0.1 * shake.left;
  shake = shaken('diseased');
  if (shake) pose.dx += Math.sin(shake.at / 26) * w * 0.03 * shake.left;
  shake = shaken('compelled');
  if (shake) {
    pose.lift += 0.16 * Math.sin(Math.PI * shake.at / STATE_ENTRY);
    pose.rotation += Math.sin(shake.at / 75) * 0.1 * shake.left;
  }
}
