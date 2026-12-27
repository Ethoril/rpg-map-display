// @ts-check

import { mixHex } from '../medallion.js';
import { cracks, disc } from './arcaneArms.js';
import { crackle, tint } from './arcaneGuns.js';
import { bubble, curse, playSpell } from './arcaneMagic.js';
import { doubleOf, envelope, pick } from './arcaneWarp.js';
import { TAU, clamp, easeOut, hash, overshoot, smooth } from './arcaneStates.js';

/**
 * Rendu « Arcane » de la vue joueurs, lot 4 de la liste commune des effets : les traditions de magie de L'Ombre du Seigneur Démon qui
 * n'ont pas d'équivalent dans les autres jeux (contrat de liaison §9.4).
 *
 * ⚠ Couleurs et formes viennent du catalogue validé par David (26/12/2026), pas des livres : leur aspect y reste à vérifier.
 * ⛔ La carte ne déplace personne : une téléportation, une lévitation ou une bourrasque rend toujours le pion à sa case.
 *
 * @typedef {import('./arcane.js').ArcaneScene} ArcaneScene
 * @typedef {import('./arcane.js').Actor} Actor
 * @typedef {import('./arcane.js').Spot} Spot
 * @typedef {import('./arcaneArms.js').Line} Line
 * @typedef {import('./arcaneMagic.js').Magic} Magic
 * @typedef {import('./arcaneMagic.js').Victim} Victim
 * @typedef {import('./arcaneMagic.js').Area} Area
 * @typedef {CanvasRenderingContext2D} Ctx
 * @typedef {Magic & { self?: boolean }} Tradition `self` : le dessin est celui du lanceur, une seule fois ; les cibles ne réagissent pas
 */

/** Le cercle s'ouvre sous le lanceur avant que le sort parte, qui porte à `HIT` au plus tard. */
const START = 100;
const HIT = 400;

/** @param {string} color @param {number} [t] */
const pale = (color, t = 0.4) => mixHex(color, '#ffffff', t);
/** @param {string} color @param {number} [t] */
const dark = (color, t = 0.4) => mixHex(color, '#000000', t);
const nothing = () => {};
/** Point du trajet, écarté de `side` pixels. @param {Line} line @param {number} u @param {number} side @returns {[number, number]} */
const along = ({ a, b, ux, uy }, u, side) => [a.x + (b.x - a.x) * u - uy * side, a.y + (b.y - a.y) * u + ux * side];
/** Contexte posé sur le lanceur, l'axe des x vers la cible. @param {Ctx} ctx @param {Line} line */
function onAxis(ctx, { a, angle }) {
  ctx.translate(a.x, a.y);
  ctx.rotate(angle);
}

// ── Briques ────────────────────────────────────────────────────────────────────────────────────

/** Lignes brisées qui courent du lanceur à la cible, à même le sol. @param {ArcaneScene} scene @param {Line} line @param {string} color @param {number} count @param {number} spread écart en cases */
function veins(scene, line, color, count, spread) {
  const cell = scene.cellPx;
  scene.effect(1900, (ctx, k, age) => {
    const grown = easeOut(age / 300);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 1 - smooth((k - 0.7) / 0.3);
    for (const [ink, width] of /** @type {[string, number][]} */ ([['#08020a', 0.08], [color, 0.028]])) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = cell * width;
      ctx.beginPath();
      for (let j = 0; j < count; j++) {
        ctx.moveTo(line.a.x, line.a.y);
        for (let i = 1; i <= 20 * grown; i++) {
          const u = i / 20;
          ctx.lineTo(...along(line, u, (Math.sin(Math.PI * u) * (j - (count - 1) / 2) * spread + (hash(i + j * 31) - 0.5) * 0.22) * cell));
        }
      }
      ctx.stroke();
    }
  }, { under: true, delay: START });
}

/** Épée de lumière couchée sur l'axe des x. @param {ArcaneScene} scene @param {Ctx} ctx @param {number} length @param {string} color */
function sword(scene, ctx, length, color) {
  scene.pen.light(ctx, 0, 0, length * 0.7, color, 0.6);
  ctx.fillStyle = pale(color, 0.6);
  ctx.beginPath();
  for (const [x, y] of [[0.6, 0], [0.45, -0.06], [-0.25, -0.06], [-0.25, 0.06], [0.45, 0.06]]) ctx.lineTo(x * length, y * length);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(-length * 0.31, -length * 0.17, length * 0.06, length * 0.34);
  ctx.fillRect(-length * 0.5, -length * 0.035, length * 0.2, length * 0.07);
}

/** Anneaux tracés au ras d'une ellipse, qui montent le long d'un pion. @param {ArcaneScene} scene @param {Spot} spot @param {string} color @param {number} life */
function hoops(scene, { x, y, w }, color, life) {
  scene.effect(life, (ctx, k) => {
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = pale(color, 0.3);
    ctx.lineWidth = scene.cellPx * 0.03;
    for (let i = 0; i < 3; i++) {
      const f = (k * 2 + i / 3) % 1;
      ctx.globalAlpha = Math.sin(Math.PI * f) * Math.min(1, (1 - k) * 4);
      ctx.beginPath();
      ctx.ellipse(x, y + w * (0.45 - 1.2 * f), w * 0.58, w * 0.18, 0, 0, TAU);
      ctx.stroke();
    }
  });
}

/** Porte ronde ouverte au sol, au tourbillon lumineux. @param {ArcaneScene} scene @param {number} x @param {number} y @param {number} radius @param {string} color @param {number} life */
export function gate(scene, x, y, radius, color, life) {
  scene.effect(life, (ctx, k) => {
    const open = envelope(k, 5, 0.75);
    ctx.translate(x, y);
    ctx.scale(1, 0.62);
    scene.pen.light(ctx, 0, 0, radius * 1.7 * open, color, open);
    ctx.globalAlpha = open;
    disc(ctx, 0, 0, radius * open, '#07020e');
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineWidth = radius * 0.05;
    for (let j = 0; j < 4; j++) {
      ctx.strokeStyle = j % 2 ? pale(color) : color;
      ctx.beginPath();
      for (let i = 0; i <= 26; i++) {
        const a = i * 0.14 + j * TAU / 4 + k * 9;
        const r = radius * open * (1 - i / 32);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.stroke();
    }
  }, { under: true });
}

/** Six signes abstraits, sans modèle dans les livres : traits en fractions de leur demi-hauteur. @type {[number, number][][][]} */
const SIGNS = [
  [[[0, -1], [0, 1]], [[0, -1], [0.7, -0.4]], [[0, -0.2], [0.7, 0.4]]],
  [[[-0.5, -1], [-0.5, 1]], [[0.5, -1], [0.5, 1]], [[-0.5, -0.4], [0.5, 0.4]]],
  [[[0, -1], [0, 1]], [[-0.6, -0.5], [0, 0], [0.6, -0.5]]],
  [[[-0.6, 1], [0, -1], [0.6, 1]], [[-0.3, 0.1], [0.3, 0.1]]],
  [[[0, -1], [0.6, 0], [0, 1], [-0.6, 0], [0, -1]]],
  [[[-0.5, -1], [0.5, 0], [-0.5, 1]]],
];

// ── Traditions ─────────────────────────────────────────────────────────────────────────────────

/** @type {Record<string, Tradition>} */
export const TRADITIONS = {
  // Une bourrasque traverse la scène et repousse la cible, qui revient à sa case.
  air: {
    color: '#d8ecff', impact: 330, push: 0.4,
    launch({ scene, line, color }) {
      const cell = scene.cellPx;
      scene.effect(900, (ctx, _k, age) => {
        onAxis(ctx, line);
        ctx.lineCap = 'round';
        ctx.lineWidth = cell * 0.022;
        for (let i = 0; i < 26; i++) {
          const f = (age - i * 20) / 330;
          if (f <= 0 || f >= 1) continue;
          const side = (hash(i) - 0.5) * cell * 1.7;
          const length = cell * (0.5 + hash(i * 3));
          const x = (line.distance + cell) * f;
          ctx.globalAlpha = Math.sin(Math.PI * f) * 0.8;
          ctx.strokeStyle = i % 3 ? color : '#ffffff';
          ctx.beginPath();
          ctx.moveTo(x, side);
          ctx.quadraticCurveTo(x + length * 0.5, side - cell * 0.12, x + length, side);
          ctx.stroke();
        }
      });
    },
    land({ scene, target, line }) {
      const { b, angle } = line;
      scene.recoil(target, line, 0.4, 900);
      scene.dust(b.x, b.y + b.w * 0.2, b.w * 1.2, 22);
      scene.burst(b.x, b.y, b.w, 14, ['#c8d0a0', '#e8eee0'], { angle, spread: 1, speed: 3, solid: true });
    },
  },
  // La cible s'étire, se tasse et se dédouble en couleurs fausses.
  alteration: {
    color: '#c88aff', impact: START, push: 0, launch: nothing,
    land({ scene, target, line: { b }, color }) {
      const double = doubleOf(scene, target);
      const cell = scene.cellPx;
      scene.motion(target, 'warped', 1600, { force: 1.2 });
      scene.effect(1700, (ctx, k) => {
        const alpha = Math.sin(Math.PI * k);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const [side, ink] of /** @type {[number, string][]} */ ([[-1, '#ff50b0'], [1, '#40f0ff']])) {
          const x = b.x + side * cell * 0.22 * alpha;
          scene.pen.light(ctx, x, b.y, b.w * 0.7, ink, 0.4 * alpha);
          double(ctx, x, b.y, 0.3 * alpha, 1 + 0.2 * alpha * Math.sin(k * 20 + side), 1);
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = cell * 0.025;
        ctx.globalAlpha = 0.8 * alpha;
        for (let j = 0; j < 4; j++) {
          ctx.beginPath();
          for (let i = 0; i <= 50; i++) {
            const a = i * TAU / 50;
            const r = b.w * (0.6 + j * 0.13) * (1 + 0.13 * Math.sin(a * 3 + k * 14 + j));
            ctx.lineTo(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r);
          }
          ctx.stroke();
        }
        ctx.restore();
      });
    },
  },
  // Sept fléchettes de lumière frappent l'une après l'autre.
  arcana: {
    color: '#7ab0ff', impact: 300, push: 0.06,
    launch({ scene, line, color }) {
      const cell = scene.cellPx;
      for (let i = 0; i < 7; i++) {
        const goal = { x: line.b.x + (hash(i) - 0.5) * line.b.w * 0.6, y: line.b.y + (hash(i * 3) - 0.5) * line.b.w * 0.6 };
        scene.shoot(line.a, goal, 200, color, (ctx, x, y, angle) => {
          ctx.translate(x, y);
          ctx.rotate(angle);
          scene.pen.light(ctx, 0, 0, cell * 0.2, color);
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          for (const [px, py] of [[0.2, 0], [-0.12, -0.055], [-0.05, 0], [-0.12, 0.055]]) ctx.lineTo(px * cell, py * cell);
          ctx.fill();
        }, { delay: START + i * 40, curve: (i - 3) * 0.12, trail: 0.08 });
        scene.later(START + 200 + i * 40, () => scene.flash(goal.x, goal.y, line.b.w * 0.45, color, 220));
      }
    },
    land: ({ scene, line: { b }, color }) => scene.burst(b.x, b.y, b.w, 24, color),
  },
  // Une portée ondule jusqu'à la cible, chargée de notes.
  song: {
    color: '#ffc46a', impact: HIT, push: 0,
    launch({ scene, line, color }) {
      const cell = scene.cellPx;
      scene.effect(1500, (ctx, k) => {
        const grown = smooth(k * 4);
        const alpha = 1 - smooth((k - 0.7) / 0.3);
        const at = (/** @type {number} */ u, /** @type {number} */ j) => along(line, u, (Math.sin(u * 7 - k * 9) * 0.22 + (j - 2) * 0.11) * cell);
        ctx.strokeStyle = color;
        ctx.lineWidth = cell * 0.016;
        ctx.globalAlpha = 0.75 * alpha;
        ctx.beginPath();
        for (let j = 0; j < 5; j++) for (let i = 0; i <= 30 * grown; i++) if (i) ctx.lineTo(...at(i / 30, j)); else ctx.moveTo(...at(0, j));
        ctx.stroke();
        ctx.globalAlpha = 1;
        for (let i = 0; i < 8; i++) {
          const [x, y] = at((i + 0.5) / 8 * grown, 1 + i % 4);
          scene.pen.light(ctx, x, y, cell * 0.25, color, 0.7 * alpha);
          scene.pen.shape(ctx, 'note', x, y, cell * 0.3, pale(color, 0.7), alpha, Math.sin(k * 12 + i) * 0.25);
        }
      }, { delay: START });
    },
    land({ scene, target, line: { b }, color }) {
      scene.motion(target, 'land', 420);
      for (let i = 0; i < 3; i++) scene.later(i * 170, () => scene.ring(b.x, b.y, b.w * 0.4, b.w * 1.2, color, 600, 0.05));
    },
  },
  // Cinq traits de couleurs contraires se tordent et éclatent ensemble.
  chaos: {
    color: '#ff58c8', arc: ['#ff58c8', '#58ff9a', '#ffb03a', '#6a7aff', '#f0ff5a'], impact: HIT, push: 0.18,
    launch({ scene, line, arc }) {
      const cell = scene.cellPx;
      scene.effect(HIT - START, (ctx, k) => {
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        ctx.lineWidth = cell * 0.06;
        arc.forEach((color, j) => {
          ctx.strokeStyle = color;
          ctx.beginPath();
          for (let i = 0; i <= 16; i++) {
            const u = k * (0.4 + 0.6 * i / 16);
            ctx.lineTo(...along(line, u, Math.sin(u * 13 + j * TAU / 5) * cell * 0.38 * Math.sin(Math.PI * Math.min(1, u))));
          }
          ctx.stroke();
        });
      }, { delay: START });
    },
    land({ scene, line: { b }, arc }) {
      arc.forEach((color, i) => {
        const a = i * TAU / arc.length;
        scene.flash(b.x + Math.cos(a) * b.w * 0.3, b.y + Math.sin(a) * b.w * 0.3, b.w * 0.6, color, 420);
      });
      scene.burst(b.x, b.y, b.w, 40, arc, { speed: 3.2 });
    },
  },
  // Cinq épées spectrales se dressent puis plongent sur la cible.
  battle: {
    color: '#9ad0ff', impact: 330, push: 0.12,
    launch({ scene, line: { a, b }, color }) {
      const cell = scene.cellPx;
      for (let i = 0; i < 5; i++) {
        const from = -TAU / 4 + (i - 2) * 0.62;
        const x = a.x + Math.cos(from) * cell;
        const y = a.y + Math.sin(from) * cell * 0.9;
        const leave = 230 + i * 45;
        const aim = Math.atan2(b.y - y, b.x - x);
        scene.effect(leave + 100, (ctx, _k, age) => {
          const flown = clamp((age - leave) / 100) ** 2;
          ctx.globalAlpha = Math.min(1, age / 90);
          ctx.translate(x + (b.x - x) * flown, y + (b.y - y) * flown);
          ctx.rotate(-TAU / 4 + (aim + TAU / 4) * smooth((age - 90) / 120));
          sword(scene, ctx, cell * 0.62, color);
        });
        scene.slash(b.x, b.y, b.w * 0.9, (i - 2) * 0.7, color, 240, leave + 100);
      }
    },
    land: ({ scene, line: { b }, color }) => scene.burst(b.x, b.y, b.w, 26, color, { speed: 3 }),
  },
  // Le sol se fend jusqu'à la cible et explose sous elle.
  destruction: {
    color: '#ff5a2a', impact: HIT, push: 0.34,
    launch: ({ scene, line, color }) => veins(scene, line, color, 3, 0.3),
    land({ scene, line: { b }, color }) {
      cracks(scene, b, scene.cellPx * 1.5);
      scene.quake(0.15, 480);
      scene.flash(b.x, b.y, b.w * 1.3, color, 480);
      scene.ring(b.x, b.y, b.w * 0.2, b.w * 1.6, color, 520, 0.13);
      scene.burst(b.x, b.y, b.w, 30, ['#6a6470', '#3b3740', '#8e8894'], { speed: 4, gravity: 5, size: 0.09, solid: true });
    },
  },
  // Un œil doré s'ouvre au-dessus de la cible, une constellation se dessine autour d'elle.
  foresight: {
    color: '#ffd86a', impact: START, push: 0, launch: nothing,
    land({ scene, line: { b }, color }) {
      const cell = scene.cellPx;
      const top = b.y - b.w * 1.2;
      scene.effect(1700, (ctx, k) => {
        const alpha = envelope(k, 6, 0.75);
        const star = (/** @type {number} */ i) => {
          const r = b.w * (0.75 + 0.5 * hash(i));
          return /** @type {[number, number]} */ ([b.x + Math.cos(i * 2.3 + k) * r, b.y + Math.sin(i * 2.3 + k) * r * 0.8]);
        };
        const shown = Math.ceil(9 * smooth(k * 2));
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.3 * alpha;
        ctx.fillStyle = color;
        ctx.beginPath();
        for (const [x, y] of [[-0.1, -1.2], [0.1, -1.2], [0.6, 0.45], [-0.6, 0.45]]) ctx.lineTo(b.x + x * b.w, b.y + y * b.w);
        ctx.fill();
        ctx.globalAlpha = 0.8 * alpha;
        ctx.strokeStyle = pale(color);
        ctx.lineWidth = cell * 0.014;
        ctx.beginPath();
        for (let i = 0; i < shown; i++) ctx.lineTo(...star(i));
        ctx.stroke();
        for (let i = 0; i < shown; i++) disc(ctx, ...star(i), cell * 0.03, '#ffffff');
        ctx.restore();
        scene.pen.light(ctx, b.x, top, cell * 0.7, color, 0.8 * alpha);
        ctx.translate(b.x, top);
        ctx.scale(1, smooth(k * 3) * (Math.abs(k - 0.5) < 0.025 ? 0.15 : 1));
        scene.pen.shape(ctx, 'oeil', 0, 0, cell * 0.95, pale(color, 0.6), alpha);
      });
      scene.later(450, () => scene.ring(b.x, b.y, b.w * 0.6, b.w * 0.4, color, 700));
    },
  },
  // Deux rubans de poussière rose et une spirale hypnotique ; la cible se balance.
  enchantment: {
    color: '#ff7ad0', impact: HIT, push: 0,
    launch({ scene, line, color }) {
      const cell = scene.cellPx;
      scene.effect(1500, (ctx, k) => {
        const alpha = 1 - smooth((k - 0.7) / 0.3);
        const grown = smooth(k * 4);
        for (let j = 0; j < 2; j++) {
          for (let i = 0; i < 24 * grown; i++) {
            const u = i / 24;
            const [x, y] = along(line, u, Math.sin(u * 11 + j * Math.PI + k * 9) * cell * 0.3 * Math.sin(Math.PI * u));
            scene.pen.light(ctx, x, y, cell * (0.09 + 0.05 * hash(i + Math.floor(k * 30))), j ? '#ffd0f4' : color, 0.9 * alpha);
          }
        }
      }, { delay: START });
    },
    land({ scene, target, line: { b }, color }) {
      scene.motion(target, 'sway', 1200);
      scene.effect(1300, (ctx, k) => {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = envelope(k, 6, 0.6);
        ctx.strokeStyle = pale(color, 0.3);
        ctx.lineWidth = scene.cellPx * 0.035;
        ctx.beginPath();
        for (let i = 0; i <= 90; i++) {
          const a = i * 0.21 - k * 13;
          ctx.lineTo(b.x + Math.cos(a) * b.w * 0.75 * i / 90, b.y + Math.sin(a) * b.w * 0.75 * i / 90);
        }
        ctx.stroke();
      });
    },
  },
  // Le lanceur se démultiplie en cinq reflets ; personne d'autre ne réagit (David, 26/12/2026).
  illusion: {
    color: '#a8a0ff', impact: START, self: true, launch: nothing,
    land({ scene, caster, line: { a }, color }) {
      const double = doubleOf(scene, caster);
      const cell = scene.cellPx;
      scene.cloud({ ...a, w: a.w * 1.6 }, 14, color, { alpha: 0.25, life: 1500 });
      scene.effect(1600, (ctx, k) => {
        const away = Math.sin(Math.PI * Math.min(1, k * 1.05));
        for (let i = 0; i < 5; i++) {
          const angle = i * TAU / 5 + k * 2.2;
          const x = a.x + Math.cos(angle) * cell * 1.15 * away;
          const y = a.y + Math.sin(angle) * cell * 0.86 * away;
          scene.pen.light(ctx, x, y, a.w * 0.6, color, 0.35 * away);
          double(ctx, x, y, 0.7 * away * (hash(i + Math.floor(k * 26)) > 0.18 ? 1 : 0.35), 0.92, 0.92);
        }
      });
    },
  },
  // Des veines noires rampent au sol et prennent la cible.
  forbidden: {
    color: '#d01a4a', impact: HIT, push: 0.1,
    launch: ({ scene, line, color }) => veins(scene, line, color, 6, 0.2),
    land({ scene, line: { b }, color }) {
      tint(scene, b, '#12000c', 0.7, 1300);
      scene.effect(1300, (ctx, k) => {
        const alpha = 1 - smooth((k - 0.65) / 0.35);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = color;
        ctx.lineCap = 'round';
        ctx.lineWidth = scene.cellPx * 0.03;
        ctx.beginPath();
        for (let i = 0; i < 9; i++) {
          let a = i * TAU / 9;
          let r = b.w * 0.5;
          ctx.moveTo(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r);
          for (let j = 0; j < 5 * easeOut(k * 2); j++) {
            a += (hash(i * 7 + j) - 0.5) * 0.8;
            r -= b.w * 0.08;
            ctx.lineTo(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r);
          }
        }
        ctx.stroke();
        ctx.restore();
        scene.pen.shape(ctx, 'oeil', b.x, b.y, b.w * 0.5, color, alpha * smooth(k * 4));
      });
    },
  },
  // Une porte s'ouvre au sol près du lanceur ; une silhouette en sort et se dissipe : le vrai pion, c'est le MJ qui le pose.
  conjuration: {
    color: '#8a5aff', impact: START, self: true, launch: nothing,
    land({ scene, line: { a }, color }) {
      const cell = scene.cellPx;
      const x = a.x + a.w * 0.6 + cell * 0.7;
      const y = a.y + a.w * 0.3;
      gate(scene, x, y, cell * 0.65, color, 1900);
      scene.effect(1300, (ctx, k) => {
        const up = easeOut(k * 1.6);
        const alpha = envelope(k, 5, 0.6);
        const top = y - cell * 0.75 * up;
        scene.pen.light(ctx, x, top + cell * 0.2, cell * 0.6, color, 0.7 * alpha, cell * 0.85);
        ctx.globalAlpha = 0.85 * alpha;
        ctx.fillStyle = '#0c0618';
        ctx.beginPath();
        ctx.moveTo(x - cell * 0.32, y);
        ctx.quadraticCurveTo(x - cell * 0.34, top + cell * 0.1, x, top - cell * 0.18);
        ctx.quadraticCurveTo(x + cell * 0.34, top + cell * 0.1, x + cell * 0.32, y);
        ctx.fill();
        for (const side of [-1, 1]) scene.pen.light(ctx, x + side * cell * 0.09, top + cell * 0.06, cell * 0.1, '#e8dcff', alpha);
      }, { delay: 300 });
      scene.later(300, () => scene.rise({ x, y, w: cell }, 26, color, { height: 1.3 }));
    },
  },
  // Un œil maudit flotte jusqu'à la cible et l'accable.
  hex: {
    color: '#a03a8a', impact: HIT, push: 0,
    launch({ scene, line, color }) {
      const cell = scene.cellPx;
      scene.shoot(line.a, line.b, HIT - START, color, (ctx, x, y, _angle, k) => {
        scene.pen.light(ctx, x, y, cell * 0.5, color);
        ctx.translate(x, y);
        ctx.scale(1, 0.75 + 0.25 * Math.sin(k * 14));
        scene.pen.shape(ctx, 'oeil', 0, 0, cell * 0.6, '#1a0416');
        scene.pen.shape(ctx, 'oeil', 0, 0, cell * 0.5, '#ff9ae0');
      }, { delay: START, trail: 0.12 });
    },
    land: ({ scene, target, color }) => curse(scene, target, color),
  },
  // Un dôme d'hexagones se dresse ; un trait venu d'ailleurs s'y écrase.
  protection: {
    color: '#7ae0d0', impact: START, push: 0, launch: nothing,
    land({ scene, line: { b }, color }) {
      const cell = scene.cellPx;
      const at = { x: b.x + b.w * 0.5, y: b.y - b.w * 0.42 };
      bubble(scene, b, color, 2100);
      scene.ring(b.x, b.y, b.w * 0.2, b.w * 0.8, color);
      scene.shoot({ x: at.x + cell * 1.3, y: at.y - cell }, at, 220, '#ff9a6a', (ctx, x, y) => scene.pen.light(ctx, x, y, cell * 0.2, '#ff9a6a'), { delay: 520 });
      scene.later(740, () => {
        scene.flash(at.x, at.y, b.w * 0.5, color);
        scene.burst(at.x, at.y, b.w, 22, [color, '#ff9a6a'], { angle: -0.7, spread: 2.4, speed: 2.6 });
      });
    },
  },
  // Six signes s'allument un à un, puis libèrent leur force.
  runes: {
    color: '#ffa03a', impact: HIT, push: 0.16,
    launch({ scene, line: { b }, color }) {
      const cell = scene.cellPx;
      SIGNS.forEach((sign, i) => scene.effect(1000 - i * 45, (ctx, k) => {
        const a = -TAU / 4 + i * TAU / SIGNS.length;
        const alpha = envelope(k, 7, 0.7);
        const size = cell * 0.17 * overshoot(k * 7);
        const x = b.x + Math.cos(a) * b.w * 0.85;
        const y = b.y + Math.sin(a) * b.w * 0.85;
        scene.pen.light(ctx, x, y, cell * 0.3, color, 0.8 * alpha);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = pale(color, 0.7);
        ctx.lineCap = 'round';
        ctx.lineWidth = cell * 0.035;
        ctx.beginPath();
        for (const stroke of sign) stroke.forEach(([px, py], n) => (n ? ctx.lineTo(x + px * size, y + py * size) : ctx.moveTo(x + px * size, y + py * size)));
        ctx.stroke();
      }, { delay: i * 45 }));
    },
    land({ scene, line: { b }, color }) {
      scene.ring(b.x, b.y, b.w * 0.9, b.w * 0.2, color, 420, 0.09);
      scene.flash(b.x, b.y, b.w, color);
      scene.rise(b, 34, color, { span: 300, height: 1.7 });
      scene.quake(0.05, 220);
    },
  },
  // Trois rouages de laiton broient la cible dans la vapeur et les étincelles.
  technomancy: {
    color: '#e0a050', impact: 300, push: 0.2, launch: nothing,
    land({ scene, line: { b }, color }) {
      scene.effect(1500, (ctx, k) => {
        const alpha = envelope(k, 6, 0.75);
        for (const [dx, dy, size, turn] of [[-0.55, -0.35, 0.8, 1], [0.35, -0.6, 0.58, -1.4], [0.55, 0.35, 0.95, 0.85]]) {
          const x = b.x + dx * b.w;
          const y = b.y + dy * b.w;
          scene.pen.light(ctx, x, y, b.w * size * 0.6, color, 0.4 * alpha);
          scene.pen.shape(ctx, 'engrenage', x, y, b.w * size, '#3a2410', alpha, k * 8 * turn);
          scene.pen.shape(ctx, 'engrenage', x, y, b.w * size * 0.9, color, alpha, k * 8 * turn);
        }
      });
      crackle(scene, b, '#ffe0a0', 700, 4);
      scene.cloud(b, 16, '#e6e2dc', { alpha: 0.4, rise: 0.8 });
      scene.burst(b.x, b.y, b.w, 24, [color, '#fff2c0'], { gravity: 3, speed: 3 });
    },
  },
  // Des ondes passent d'un esprit à l'autre, la cible tremble.
  mindspeech: {
    color: '#c0a0ff', impact: HIT, push: 0,
    launch({ scene, line, color }) {
      const cell = scene.cellPx;
      const { a, b, distance } = line;
      scene.effect(900, (ctx, k) => scene.pen.light(ctx, a.x, a.y - a.w * 0.3, cell * 0.4, color, 0.7 * Math.sin(Math.PI * k)));
      scene.effect(860, (ctx, _k, age) => {
        onAxis(ctx, line);
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = pale(color, 0.35);
        ctx.lineWidth = cell * 0.045;
        for (let i = 0; i < 5; i++) {
          const f = (age - i * 110) / 400;
          if (f <= 0 || f >= 1) continue;
          ctx.globalAlpha = Math.sin(Math.PI * f);
          ctx.beginPath();
          ctx.ellipse(distance * f, 0, cell * (0.1 + 0.16 * f), b.w * (0.22 + 0.45 * f), 0, -1.3, 1.3);
          ctx.stroke();
        }
      });
    },
    land({ scene, target, line: { b }, color }) {
      scene.motion(target, 'cower', 1000);
      scene.effect(1200, (ctx, k, age) => {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = color;
        ctx.lineWidth = scene.cellPx * 0.03;
        for (let j = 0; j < 3; j++) {
          ctx.globalAlpha = Math.sin(Math.PI * k) * (1 - j * 0.25);
          ctx.beginPath();
          for (let i = 0; i <= 50; i++) {
            const a = i * TAU / 50;
            const r = b.w * (0.55 + j * 0.13) + Math.sin(a * 9 + age / 50 + j) * scene.cellPx * 0.05;
            ctx.lineTo(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r);
          }
          ctx.stroke();
        }
      });
    },
  },
  // Le lanceur se défait en lumière et se recompose, à sa case : où il va, c'est le MJ qui le dit en déplaçant le pion.
  teleportation: {
    color: '#5ad8ff', impact: START, self: true, launch: nothing,
    land({ scene, caster, line: { a }, color }) {
      scene.gather(a, 20, color, 300);
      scene.motion(caster, 'fade', 1300, { force: 0.92 });
      scene.effect(1300, (ctx, k) => {
        const alpha = Math.sin(Math.PI * k);
        scene.pen.light(ctx, a.x, a.y, a.w * 0.35, '#ffffff', 0.8 * alpha, a.w * (0.5 + 1.3 * alpha));
        scene.pen.light(ctx, a.x, a.y, a.w * 0.7, color, 0.7 * alpha, a.w * (0.6 + 1.6 * alpha));
      });
      scene.rise(a, 30, color, { height: 1.8 });
      scene.later(1000, () => scene.ring(a.x, a.y, a.w * 0.2, a.w * 1.2, color, 520));
    },
  },
  // Un cadran tourne à l'envers sous la cible, dont les gestes se rejouent.
  time: {
    color: '#e8d08a', impact: START, push: 0, launch: nothing,
    land({ scene, target, line: { b }, color }) {
      const double = doubleOf(scene, target);
      const cell = scene.cellPx;
      const r = b.w * 1.05;
      scene.effect(2100, (ctx, k) => {
        const alpha = envelope(k, 5, 0.78);
        scene.pen.light(ctx, b.x, b.y, r * 1.2, color, 0.5 * alpha);
        ctx.translate(b.x, b.y);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = pale(color, 0.5);
        ctx.fillStyle = pale(color, 0.7);
        ctx.lineWidth = cell * 0.03;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, TAU);
        ctx.stroke();
        for (let i = 0; i < 12; i++) {
          ctx.fillRect(r * 0.82, -cell * 0.018, r * (i % 3 ? 0.09 : 0.16), cell * 0.036);
          ctx.rotate(TAU / 12);
        }
        const turned = -k * 22 * (1 - k * 0.7);
        for (const [speed, length, width] of [[1, 0.78, 0.035], [1 / 12, 0.55, 0.055]]) {
          ctx.save();
          ctx.rotate(turned * speed - TAU / 4);
          ctx.fillRect(0, -cell * width / 2, r * length, cell * width);
          ctx.restore();
        }
      }, { under: true });
      scene.motion(target, 'sway', 1700);
      scene.effect(1700, (ctx, k) => {
        for (let i = 1; i < 5; i++) double(ctx, b.x + Math.sin((k - i * 0.035) * TAU * 2) * b.w * 0.3, b.y, 0.4 * (1 - i / 5) * Math.sin(Math.PI * k));
      }, { under: true });
    },
  },
  // Des pics de pierre jaillissent en ligne jusqu'à la cible.
  earth: {
    color: '#a8825a', impact: HIT, push: 0.28,
    launch({ scene, line: { a, b }, color }) {
      const cell = scene.cellPx;
      for (let i = 0; i < 8; i++) {
        const u = (i + 1) / 8;
        const x = a.x + (b.x - a.x) * u;
        const y = a.y + (b.y - a.y) * u;
        const delay = START + i * 38;
        scene.effect(1400 - i * 60, (ctx, k) => {
          const h = cell * (0.35 + 0.55 * u) * overshoot(k * 7) * (1 - smooth((k - 0.72) / 0.28));
          ctx.translate(x, y + cell * 0.3);
          for (const [dx, f] of [[-0.2, 0.65], [0.22, 0.75], [0, 1]]) {
            const wide = cell * 0.17 * f;
            for (const [side, ink] of /** @type {[number, string][]} */ ([[-1, dark(color, 0.45)], [1, pale(color, 0.15)]])) {
              ctx.fillStyle = ink;
              ctx.beginPath();
              ctx.moveTo(dx * cell + side * wide, 0);
              ctx.lineTo(dx * cell, -h * f);
              ctx.lineTo(dx * cell, cell * 0.05);
              ctx.fill();
            }
          }
        }, { delay, under: i < 7 });
        scene.later(delay, () => scene.dust(x, y + cell * 0.2, cell * 0.5, 4));
      }
    },
    land({ scene, line: { b }, color }) {
      scene.quake(0.1, 320);
      scene.burst(b.x, b.y, b.w, 16, [color, dark(color)], { speed: 3, gravity: 5, solid: true });
    },
  },
  // Une colonne d'or tombe sur la cible, des plumes descendent.
  theurgy: {
    color: '#ffd86a', impact: 300, push: 0.12, launch: nothing,
    land({ scene, line: { b }, color }) {
      const cell = scene.cellPx;
      scene.effect(1500, (ctx, k) => {
        const half = cell * 0.62 * easeOut(k * 3);
        const alpha = 1 - smooth((k - 0.55) / 0.45);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const [wide, ink] of /** @type {[number, string][]} */ ([[1, color], [0.6, color], [0.22, '#ffffff']])) {
          ctx.globalAlpha = 0.32 * alpha;
          ctx.fillStyle = ink;
          ctx.fillRect(b.x - half * wide, b.y - cell * 5, half * wide * 2, cell * 5.3);
        }
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = pale(color, 0.5);
        ctx.lineWidth = cell * 0.05;
        ctx.beginPath();
        ctx.ellipse(b.x, b.y - b.w * 0.85, b.w * 0.42, b.w * 0.13, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
        scene.pen.light(ctx, b.x, b.y + b.w * 0.2, cell * 1.1, color, 0.6 * alpha, cell * 0.6);
      });
      scene.effect(1700, (ctx, _k, age) => {
        for (let i = 0; i < 9; i++) {
          const f = clamp((age - i * 50) / 1250);
          scene.pen.shape(ctx, 'plume', b.x + (hash(i) - 0.5) * cell * 1.6 + Math.sin(f * 7 + i) * cell * 0.12, b.y - cell * (1.6 - 1.9 * f), cell * 0.22, '#fffbe8', Math.sin(Math.PI * f), Math.sin(f * 6 + i));
        }
      });
      scene.ring(b.x, b.y, 0, b.w * 1.3, color, 600);
    },
  },
  // Le corps mue dans la lumière puis revient ; la forme nouvelle, c'est l'outil MJ qui l'envoie.
  transformation: {
    color: '#d08a4a', impact: START, push: 0, launch: nothing,
    land({ scene, target, line: { b }, color }) {
      scene.gather(b, 24, color, 300);
      scene.motion(target, 'flip', 1100);
      scene.motion(target, 'warped', 1100, { force: 0.7 });
      scene.effect(1100, (ctx, k) => scene.pen.light(ctx, b.x, b.y, b.w * 0.85, color, 0.9 * Math.sin(Math.PI * k)));
      scene.later(850, () => {
        scene.flash(b.x, b.y, b.w * 1.2, color);
        scene.burst(b.x, b.y, b.w, 26, [color, '#fff0d8'], { speed: 1.8, life: 800 });
      });
    },
  },
  // Un cœur bat au-dessus de la cible, des feuilles poussent autour d'elle.
  vitality: {
    color: '#6ae07a', impact: START, push: 0, launch: nothing,
    land({ scene, line: { b }, color }) {
      const cell = scene.cellPx;
      scene.effect(1600, (ctx, k) => {
        for (let i = 0; i < 9; i++) {
          const a = i * TAU / 9;
          scene.pen.shape(ctx, 'feuille', b.x + Math.cos(a) * b.w * 0.75, b.y + Math.sin(a) * b.w * 0.75, cell * 0.26 * overshoot(k * 4 - i * 0.1), i % 2 ? color : '#b8f59a', 1 - smooth((k - 0.7) / 0.3), a + TAU / 4);
        }
      }, { under: true });
      scene.effect(1600, (ctx, k) => {
        const beat = 1 + 0.18 * Math.max(0, Math.sin(k * 22));
        const alpha = Math.sin(Math.PI * k);
        scene.pen.light(ctx, b.x, b.y, b.w * beat, color, 0.6 * alpha);
        scene.pen.shape(ctx, 'coeur', b.x, b.y - b.w * 0.75, b.w * 0.5 * beat, pale(color, 0.45), alpha);
      });
      for (let i = 0; i < 3; i++) scene.later(150 + i * 350, () => scene.ring(b.x, b.y, b.w * 0.4, b.w * 1.15, color, 600, 0.06));
      scene.rise(b, 20, color);
    },
  },
  // Une fiole vole, se brise et la mixture bouillonne.
  alchemy: {
    color: '#6ae0a0', impact: HIT, push: 0.1,
    launch({ scene, line, color }) {
      const cell = scene.cellPx;
      scene.shoot(line.a, line.b, HIT - START, color, (ctx, x, y, _angle, k) => {
        const top = y - Math.sin(Math.PI * k) * cell * 0.7;
        scene.pen.light(ctx, x, top, cell * 0.3, color);
        scene.pen.shape(ctx, 'fiole', x, top, cell * 0.4, '#e6fff4', 0.9, k * 11);
        scene.pen.shape(ctx, 'fiole', x, top, cell * 0.26, color, 1, k * 11);
      }, { delay: START, trail: 0 });
    },
    land({ scene, line: { b }, color }) {
      const cell = scene.cellPx;
      scene.burst(b.x, b.y, b.w, 16, ['#e6fff4', '#c0e8e0'], { speed: 3, gravity: 4, solid: true });
      scene.cloud(b, 20, color, { alpha: 0.4, life: 1500, rise: 0.5 });
      scene.effect(1500, (ctx, k) => {
        const alpha = 1 - smooth((k - 0.7) / 0.3);
        ctx.lineWidth = cell * 0.02;
        for (let i = 0; i < 14; i++) {
          const f = (k * 2 + hash(i)) % 1;
          ctx.globalAlpha = (1 - f) * alpha;
          ctx.strokeStyle = i % 2 ? pale(color, 0.5) : '#ffb0f0';
          ctx.beginPath();
          ctx.arc(b.x + (hash(i * 3) - 0.5) * b.w * 1.1, b.y + b.w * 0.3 - f * b.w, cell * (0.03 + 0.06 * hash(i * 5)), 0, TAU);
          ctx.stroke();
        }
      });
    },
  },
  // L'âme de la cible est tirée hors du corps, puis revient d'un coup.
  soul: {
    color: '#a8d0ff', impact: 300, push: 0.1, launch: nothing,
    land({ scene, caster, target, line: { a, b }, color }) {
      const double = doubleOf(scene, target);
      const cell = scene.cellPx;
      const own = caster === target;
      scene.motion(target, 'fade', 1600, { force: 0.45 });
      scene.effect(1600, (ctx, k) => {
        const alpha = Math.sin(Math.PI * k);
        const out = alpha * 0.5;
        const x = own ? b.x : b.x + (a.x - b.x) * out;
        const y = (own ? b.y - b.w * 1.4 * out : b.y + (a.y - b.y) * out) - cell * 0.15 * out;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.6 * alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = cell * 0.022;
        ctx.beginPath();
        for (let j = -2; j <= 2; j++) {
          ctx.moveTo(b.x, b.y + j * cell * 0.08);
          ctx.quadraticCurveTo((b.x + x) / 2, (b.y + y) / 2 + j * cell * 0.18, x, y + j * cell * 0.04);
          if (!own) ctx.lineTo(a.x, a.y + j * cell * 0.05);
        }
        ctx.stroke();
        ctx.restore();
        scene.pen.light(ctx, x, y, b.w * 0.65, color, 0.6 * alpha);
        double(ctx, x, y, 0.75 * alpha, 0.9, 0.9);
      });
      scene.later(1550, () => scene.flash(b.x, b.y, b.w * 0.8, color));
    },
  },
  // Une silhouette descend et entre dans le lanceur.
  convocation: {
    color: '#d0a0ff', impact: START, self: true, launch: nothing,
    land({ scene, caster, line: { a }, color }) {
      const double = doubleOf(scene, caster);
      const cell = scene.cellPx;
      scene.effect(1100, (ctx, k) => {
        const y = a.y - cell * 2.3 * (1 - smooth(k * 1.25));
        const alpha = envelope(k, 5, 0.8);
        scene.pen.light(ctx, a.x, y, cell * 0.8, color, 0.6 * alpha, cell * 1.1);
        ctx.save();
        ctx.globalAlpha = 0.6 * alpha;
        ctx.fillStyle = dark(color, 0.25);
        ctx.beginPath();
        ctx.moveTo(a.x - cell * 0.42, y + cell * 0.75);
        ctx.quadraticCurveTo(a.x - cell * 0.55, y, a.x, y - cell * 0.12);
        ctx.quadraticCurveTo(a.x + cell * 0.55, y, a.x + cell * 0.42, y + cell * 0.75);
        ctx.quadraticCurveTo(a.x, y + cell * 0.45, a.x - cell * 0.42, y + cell * 0.75);
        ctx.fill();
        ctx.restore();
        scene.pen.shape(ctx, 'crane', a.x, y - cell * 0.2, cell * 0.5, '#ffffff', 0.9 * alpha);
      });
      scene.later(900, () => {
        scene.flash(a.x, a.y, a.w * 0.8, color, 260);
        scene.ring(a.x, a.y, a.w * 0.3, a.w * 1.3, color, 600, 0.1);
        scene.motion(caster, 'land', 420);
        scene.effect(1100, (ctx, k, age) => {
          for (const side of [-1, 1]) double(ctx, a.x + side * cell * 0.13 * Math.sin(age / 90), a.y, 0.4 * (1 - smooth(k)), 1.1, 1.1);
        });
      });
    },
  },
  // Des tentacules blafards sortent du sol et ondulent autour de la cible.
  madness: {
    color: '#d8c8d8', impact: 250, push: 0.05, launch: nothing,
    land({ scene, target, line: { b }, color }) {
      const cell = scene.cellPx;
      tint(scene, b, '#1a1020', 0.4, 1900);
      scene.motion(target, 'shiver', 1500);
      scene.effect(2000, (ctx, k, age) => {
        const grown = easeOut(age / 450) * (1 - smooth((k - 0.78) / 0.22));
        ctx.lineCap = 'round';
        for (let j = 0; j < 7; j++) {
          const a = j * TAU / 7 + 0.3;
          const x = b.x + Math.cos(a) * b.w * 0.72;
          const y = b.y + Math.sin(a) * b.w * 0.6;
          const at = (/** @type {number} */ n) => {
            const u = n / 10;
            return /** @type {[number, number]} */ ([x + (b.x - x) * u * 0.5 + Math.sin(u * 5 + age / 170 + j) * cell * 0.2 * u, y - u * cell * 0.95 + (b.y - y) * u * 0.3]);
          };
          for (const [ink, wide] of /** @type {[string, number][]} */ ([[dark(color, 0.7), 1], [color, 0.7]])) {
            ctx.strokeStyle = ink;
            for (let i = 1; i <= 10 * grown; i++) {
              ctx.lineWidth = cell * 0.13 * (1 - i / 12) * wide;
              ctx.beginPath();
              ctx.moveTo(...at(i - 1));
              ctx.lineTo(...at(i));
              ctx.stroke();
            }
          }
        }
      });
    },
  },
  // Un vol de papillons, puis un cercle de champignons.
  faerie: {
    color: '#ffb0e0', arc: ['#ffb0e0', '#a8e8ff', '#fff0a0', '#c8ffb8', '#e0b8ff'], impact: HIT, push: 0,
    launch({ scene, line: { a, b }, arc }) {
      const cell = scene.cellPx;
      scene.effect(1500, (ctx, _k, age) => {
        for (let i = 0; i < 9; i++) {
          const k = clamp((age - i * 30) / 1200);
          const u = smooth(k * 2.6);
          const turn = i * TAU / 9 + k * 5;
          const x = a.x + (b.x - a.x) * u + Math.cos(turn) * b.w * 0.8 * u;
          const y = a.y + (b.y - a.y) * u + Math.sin(turn) * b.w * 0.64 * u - Math.sin(Math.PI * u) * cell * 0.4;
          const alpha = Math.min(1, k * 8) * (1 - smooth((k - 0.75) / 0.25));
          const color = arc[i % arc.length];
          scene.pen.light(ctx, x, y, cell * 0.24, color, 0.8 * alpha);
          ctx.save();
          ctx.translate(x, y);
          ctx.scale(Math.abs(Math.cos(k * 32 + i)) * 0.8 + 0.2, 1);
          scene.pen.shape(ctx, 'papillon', 0, 0, cell * 0.24, color, alpha, 0.3);
          ctx.restore();
        }
      }, { delay: START });
    },
    land({ scene, line: { b }, arc }) {
      const cell = scene.cellPx;
      scene.effect(1400, (ctx, k) => {
        ctx.globalAlpha = 1 - smooth((k - 0.7) / 0.3);
        for (let i = 0; i < 12; i++) {
          const a = i * TAU / 12;
          const size = cell * 0.09 * overshoot(k * 6 - i * 0.12);
          const x = b.x + Math.cos(a) * b.w * 0.95;
          const y = b.y + Math.sin(a) * b.w * 0.8;
          ctx.fillStyle = '#f4ecd8';
          ctx.fillRect(x - size * 0.3, y, size * 0.6, size);
          ctx.fillStyle = arc[i % arc.length];
          ctx.beginPath();
          ctx.arc(x, y, size, Math.PI, 0);
          ctx.fill();
        }
      }, { under: true });
      scene.burst(b.x, b.y, b.w, 20, arc, { speed: 1.6, life: 900 });
    },
  },
  // Une figure géométrique parfaite se referme sur la cible.
  order: {
    color: '#f0ecd0', impact: 350, push: 0,
    launch: ({ scene, line: { b }, color }) => closing(scene, b, color),
    land({ scene, caster, target, line: { b }, color }) {
      if (caster === target) closing(scene, b, color);
      scene.motion(target, 'land', 260);
      scene.flash(b.x, b.y, b.w * 0.9, color, 300);
    },
  },
  // Trois esprits tournoient et traversent la cible.
  spiritualism: {
    color: '#8ae8f0', impact: HIT, push: 0.12,
    launch: ({ scene, line, color }) => spirits(scene, line, color),
    land({ scene, caster, target, line, color }) {
      if (caster === target) spirits(scene, line, color);
      scene.ring(line.b.x, line.b.y, 0, line.b.w, color);
    },
  },
  // La cible est soulevée, tenue en l'air, puis relâchée au sol, qui se fend.
  levitation: {
    color: '#b0b8ff', impact: START, push: 0, launch: nothing,
    land({ scene, caster, target, line: { b }, color }) {
      scene.motion(target, 'levitate', 1100, { force: 1.1 });
      hoops(scene, b, color, 1050);
      if (caster === target) return;
      scene.later(1060, () => {
        scene.quake(0.13, 360);
        scene.dust(b.x, b.y + b.w * 0.2, b.w * 1.3, 24);
        scene.ring(b.x, b.y, b.w * 0.3, b.w * 1.5, color, 520, 0.1);
        cracks(scene, b, scene.cellPx * 0.95);
      });
    },
  },
  // Des fils de sang quittent la cible et nourrissent le lanceur.
  blood: {
    color: '#e01a2a', impact: 300, push: 0.14, launch: nothing,
    land({ scene, caster, target, line, color }) {
      const cell = scene.cellPx;
      const { a, b } = line;
      if (caster !== target) scene.effect(1300, (ctx, k) => {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let j = 0; j < 7; j++) {
          const from = clamp(k * 1.7 - 0.5 - j * 0.02);
          const to = clamp(k * 1.9 - j * 0.03);
          if (to <= from) continue;
          ctx.beginPath();
          for (let i = 0; i <= 18; i++) {
            const u = from + (to - from) * i / 18;
            ctx.lineTo(...along(line, 1 - u, (Math.sin(Math.PI * u) * (j - 3) * 0.22 + Math.sin(u * 12 + k * 14 + j) * 0.05) * cell));
          }
          for (const [ink, width] of /** @type {[string, number][]} */ ([['#4a0408', 0.06], [color, 0.035]])) {
            ctx.strokeStyle = ink;
            ctx.lineWidth = cell * width;
            ctx.stroke();
          }
        }
      });
      scene.burst(b.x, b.y, b.w, 12, [color, '#7a0b10'], { speed: 1.8, gravity: 2, solid: true });
      scene.later(800, () => {
        scene.effect(800, (ctx, k) => scene.pen.light(ctx, a.x, a.y, a.w * 0.9, color, 0.9 * Math.sin(Math.PI * k)));
        scene.motion(caster, 'land', 420);
      });
    },
  },
};

/** Carré quadrillé et losange qui se resserrent. @param {ArcaneScene} scene @param {Spot} spot @param {string} color */
function closing(scene, { x, y, w }, color) {
  const cell = scene.cellPx;
  scene.effect(1700, (ctx, k, age) => {
    const alpha = envelope(k, 6, 0.75);
    const r = w * (1.5 - 0.82 * smooth(age / 350));
    scene.pen.light(ctx, x, y, r * 1.2, color, 0.4 * alpha);
    ctx.translate(x, y);
    ctx.strokeStyle = pale(color, 0.5);
    ctx.globalAlpha = alpha;
    ctx.lineWidth = cell * 0.04;
    ctx.beginPath();
    ctx.rect(-r, -r, r * 2, r * 2);
    ctx.stroke();
    ctx.globalAlpha = alpha * 0.7;
    ctx.lineWidth = cell * 0.012;
    ctx.beginPath();
    for (let i = -3; i <= 3; i++) {
      const at = i / 4 * r;
      ctx.moveTo(at, -r);
      ctx.lineTo(at, r);
      ctx.moveTo(-r, at);
      ctx.lineTo(r, at);
    }
    ctx.stroke();
    ctx.rotate(TAU / 8);
    ctx.globalAlpha = alpha;
    ctx.lineWidth = cell * 0.025;
    ctx.beginPath();
    ctx.rect(-r * 0.707, -r * 0.707, r * 1.414, r * 1.414);
    ctx.stroke();
  });
}

/** Trois crânes de lumière et leur traîne. @param {ArcaneScene} scene @param {Line} line @param {string} color */
function spirits(scene, { a, b }, color) {
  const cell = scene.cellPx;
  scene.effect(1600, (ctx, k) => {
    const alpha = envelope(k, 6, 0.8);
    for (let i = 0; i < 3; i++) {
      for (let j = 7; j >= 0; j--) {
        const past = Math.max(0, k - j * 0.014);
        const u = smooth(past * 4 - i * 0.12);
        const turn = past * 13 + i * 2.1;
        const r = cell * (0.25 + 0.6 * u);
        const x = a.x + (b.x - a.x) * u + Math.cos(turn) * r;
        const y = a.y + (b.y - a.y) * u + Math.sin(turn) * r * 0.75;
        scene.pen.light(ctx, x, y, cell * (j ? 0.2 * (1 - j / 9) : 0.34), color, (j ? 0.45 : 1) * alpha);
        if (!j) scene.pen.shape(ctx, 'crane', x, y, cell * 0.32, '#f0fbff', 0.9 * alpha);
      }
    }
  }, { delay: START });
}

/**
 * Sort d'une tradition dessinée ici ; faux s'il ne l'est pas.
 * Une forme, une zone, un échec ou une dissipation gardent leur dessin commun, à la couleur de la tradition.
 * @param {ArcaneScene} scene @param {Actor} caster @param {Victim[]} victims @param {Area|null} area
 * @param {{ domain?: string, form?: string, outcome?: string, mishap?: string }} op
 */
export function playTradition(scene, caster, victims, area, op) {
  const tradition = pick(TRADITIONS, op.domain);
  if (!tradition) return false;
  const own = !op.form && op.outcome === 'cast';
  /** @type {Victim} */
  const self = { actor: caster, damage: null };
  if (own && tradition.self) {
    // Le dessin est celui du lanceur ; seules les cibles blessées se montrent touchées.
    playSpell(scene, caster, [self, ...victims.filter((v) => v.damage !== null && v.actor !== caster)], area, { ...op, form: 'missile' }, {
      ...tradition, land: (bolt) => { if (bolt.target === caster) tradition.land(bolt); },
    });
  } else playSpell(scene, caster, own && !victims.length ? [self] : victims, area, own ? { ...op, form: 'missile' } : op, tradition);
  return true;
}
