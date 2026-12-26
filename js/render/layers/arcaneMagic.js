// @ts-check

import { mixHex } from '../medallion.js';
import { blast } from './arcaneArms.js';
import { TAU, clamp, easeOut, hash, overshoot, smooth } from './arcaneStates.js';

/**
 * Rendu « Arcane » de la vue joueurs, lot 2B : la magie (docs/CADRAGE-RENDU-ARCANE-LOT2-2026-12-23.md ; contrat §9.4).
 *
 * L'outil MJ envoie un domaine, une forme et une issue pris dans des listes fermées ; la carte y met une couleur et
 * un dessin. Un domaine inconnu prend celui de la magie mineure, une forme inconnue un simple éclat : rien n'est deviné.
 *
 * ⚠ Comme pour les armes, tout ce qui blesse porte à `HIT` au plus tard : la blessure envoyée avec le sort n'attend pas
 * davantage. ⛔ Chaque cible a son propre lieu, lanceur compris : une cible que la table ne voit pas ne montre rien.
 *
 * @typedef {import('./arcane.js').ArcaneScene} ArcaneScene
 * @typedef {import('./arcane.js').Actor} Actor
 * @typedef {import('./arcane.js').Spot} Spot
 * @typedef {import('./arcaneArms.js').Line} Line
 * @typedef {CanvasRenderingContext2D} Ctx
 *
 * @typedef {{ actor: Actor, damage: number|null }} Victim
 * @typedef {{ x: number, y: number, radius: number, place: import('./arcane.js').Place }} Area centre et rayon en pixels carte, et ce qui doit être vu
 * @typedef {{ scene: ArcaneScene, caster: Actor, victims: Victim[], area: Area|null, color: string, magic: Magic }} Cast
 * @typedef {{ scene: ArcaneScene, caster: Actor, target: Actor, line: Line, color: string, arc: string[] }} Bolt
 * @typedef {Object} Magic
 * @property {string} color
 * @property {string[]} [arc] couleurs d'une magie qui en a plusieurs
 * @property {number} impact délai avant l'impact
 * @property {number} [push] force du recul, en largeurs de pion
 * @property {string} [denied] mot d'un pouvoir contré, si ce n'est pas « Dissipé »
 * @property {(bolt: Bolt) => void} launch
 * @property {(bolt: Bolt) => void} land
 */

/** Le cercle s'ouvre sous le lanceur avant que le sort parte. */
const RUNE = 100;
/** Dernier instant d'un impact, en unités de l'horloge des effets. */
const HIT = 400;
const FLIGHT = HIT - RUNE;
/** Au-delà, les autres cibles reçoivent l'impact sans projectile dessiné. */
const BOLTS_MAX = 4;
const GLASS = '#dfe8f4';
const VIOLET = '#b04aff';

/** @param {string} color @param {number} [t] */
const pale = (color, t = 0.4) => mixHex(color, '#ffffff', t);
/** @param {string} color @param {number} t */
const dark = (color, t) => mixHex(color, '#000000', t);
/** Apparition puis fondu. @param {number} k @param {number} rise @param {number} hold part de la vie avant le fondu */
const envelope = (k, rise, hold) => Math.min(1, k * rise) * (1 - smooth((k - hold) / (1 - hold)));

// ── Briques ────────────────────────────────────────────────────────────────────────────────────

/**
 * Éclair brisé entre deux points.
 * @param {ArcaneScene} scene @param {Ctx} ctx @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1
 * @param {string} color @param {number} seed @param {number} [alpha] @param {number} [width] en cases
 */
export function lightning(scene, ctx, x0, y0, x1, y1, color, seed, alpha = 1, width = 0.05) {
  const cell = scene.cellPx;
  const length = Math.hypot(x1 - x0, y1 - y0) || 1;
  const nx = -(y1 - y0) / length;
  const ny = (x1 - x0) / length;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 9; i++) {
    const off = i % 9 ? (hash(seed * 13 + i) - 0.5) * Math.min(cell * 0.55, length * 0.4) : 0;
    const x = x0 + (x1 - x0) * i / 9 + nx * off;
    const y = y0 + (y1 - y0) * i / 9 + ny * off;
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  for (const [size, ink, strength] of /** @type {[number, string, number][]} */ ([[4, color, 0.35], [1.7, pale(color, 0.3), 0.8], [0.7, '#ffffff', 1]])) {
    ctx.globalAlpha = clamp(strength * alpha);
    ctx.strokeStyle = ink;
    ctx.lineWidth = cell * width * size;
    ctx.stroke();
  }
  ctx.restore();
}

/** Flammes sur un pion. @param {ArcaneScene} scene @param {Spot} spot @param {number} life @param {number} [size] */
export function burn(scene, { x, y, w }, life, size = 1) {
  scene.effect(life, (ctx, k, age) => {
    const alpha = envelope(k, 6, 0.6);
    scene.pen.light(ctx, x, y, w * 1.1 * size, '#ff6a1f', 0.55 * alpha);
    scene.pen.flame(ctx, x, y, w * 0.85 * size, alpha, age, 0);
    scene.pen.flame(ctx, x, y, w * 0.7 * size, alpha * 0.8, age, 1);
  });
}

/** Liens qui se serrent autour d'un pion, puis s'effacent. @param {ArcaneScene} scene @param {Spot} spot @param {string} color @param {number} life */
export function bind(scene, { x, y, w }, color, life) {
  scene.effect(life, (ctx, k) => {
    const pulled = easeOut(k * 5);
    const half = w * 0.5;
    ctx.globalAlpha = envelope(k, 6, 0.7);
    ctx.lineCap = 'round';
    ctx.translate(x, y);
    [-0.75, 0.7, -0.1, 0.25].forEach((tilt, j) => {
      const at = (j - 1.5) * w * 0.12;
      ctx.save();
      ctx.rotate(tilt);
      ctx.beginPath();
      ctx.moveTo(-half, at);
      ctx.quadraticCurveTo(0, at + w * 0.22, half * (2 * pulled - 1), at);
      ctx.restore();
      ctx.strokeStyle = dark(color, 0.65);
      ctx.lineWidth = w * 0.085;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = w * 0.045;
      ctx.stroke();
    });
  });
}

/** Chevrons qui montent, rune sous le pion. @param {ArcaneScene} scene @param {Actor} actor @param {string} color */
export function boon(scene, actor, color) {
  const { x, y, w } = actor.spot;
  scene.rune(x, y, w * 0.72, color, 1300);
  scene.rise(actor.spot, 22, color);
  for (let i = -1; i <= 1; i++) {
    scene.effect(900, (ctx, k) => scene.pen.shape(ctx, 'fleche', x + i * w * 0.36, y + w * 0.25 - w * 0.85 * easeOut(k), w * 0.26, pale(color), Math.sin(Math.PI * k)), { delay: 130 * (i + 1) });
  }
  scene.motion(actor, 'land', 300);
}

/** Chevrons qui descendent, ombre qui pèse. @param {ArcaneScene} scene @param {Actor} actor @param {string} color */
export function curse(scene, actor, color) {
  const { x, y, w } = actor.spot;
  scene.cloud(actor.spot, 14, dark(color, 0.75), { alpha: 0.55, rise: -0.1 });
  scene.rune(x, y, w * 0.75, color, 1500);
  for (let i = -1; i <= 1; i++) {
    scene.effect(1000, (ctx, k) => scene.pen.shape(ctx, 'fleche', x + i * w * 0.36, y - w * 0.6 + w * 0.85 * smooth(k), w * 0.26, color, Math.sin(Math.PI * k), Math.PI), { delay: 140 * (i + 1) });
  }
  scene.recoil(actor, { ux: 0, uy: 0 }, 0.08, 900);
}

/** Bulle d'hexagones. @param {ArcaneScene} scene @param {Spot} spot @param {string} color @param {number} life */
export function bubble(scene, { x, y, w }, color, life) {
  scene.effect(life, (ctx, k) => {
    const alpha = envelope(k, 6, 0.75);
    const radius = w * 0.68 * overshoot(k * 5);
    if (radius <= 0) return;
    const hex = w * 0.17;
    const sweep = (k * 3) % 1;
    scene.pen.light(ctx, x, y, radius * 1.3, color, 0.35 * alpha);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = pale(color, 0.35);
    ctx.lineWidth = scene.cellPx * 0.035;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.stroke();
    ctx.clip();
    ctx.lineWidth = scene.cellPx * 0.014;
    for (let i = -3; i <= 3; i++) {
      // Une colonne d'hexagones s'éclaire au passage du reflet.
      const cx = x + i * hex * 1.5;
      ctx.globalAlpha = alpha * (0.16 + 0.7 * Math.max(0, 1 - Math.abs((cx - x + radius) / (2 * radius) - sweep) * 5));
      ctx.beginPath();
      for (let j = -3; j <= 3; j++) {
        const cy = y + (j + (i & 1) / 2) * hex * 1.732;
        for (let s = 0; s <= 6; s++) {
          const px = cx + Math.cos(s * TAU / 6) * hex;
          const py = cy + Math.sin(s * TAU / 6) * hex;
          if (s) ctx.lineTo(px, py); else ctx.moveTo(px, py);
        }
      }
      ctx.stroke();
    }
  });
}

/** Contour d'une zone, tracé au sol. @param {ArcaneScene} scene @param {{ x: number, y: number, radius: number }} area @param {string} color @param {number} [life] */
function outline(scene, { x, y, radius }, color, life = 1900) {
  scene.effect(life, (ctx, k) => {
    const alpha = envelope(k, 7, 0.75);
    ctx.globalAlpha = 0.2 * alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius * easeOut(k * 5), 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.85 * alpha;
    ctx.strokeStyle = pale(color, 0.3);
    ctx.lineWidth = scene.cellPx * 0.04;
    ctx.stroke();
  }, { under: true });
}

/** Boule de lumière, tête d'un sort sans dessin propre. @param {ArcaneScene} scene @param {string} color @param {number} [size] */
const orb = (scene, color, size = 0.32) => (/** @type {Ctx} */ ctx, /** @type {number} */ x, /** @type {number} */ y) => {
  scene.pen.light(ctx, x, y, scene.cellPx * size, color);
  scene.pen.light(ctx, x, y, scene.cellPx * size * 0.45, '#ffffff');
};

// ── Signatures ─────────────────────────────────────────────────────────────────────────────────

/** Tir ordinaire d'une signature. @param {Bolt} bolt @param {(ctx: Ctx, x: number, y: number, angle: number, k: number) => void} head @param {{ curve?: number, trail?: number, life?: number }} [options] */
const bolt = ({ scene, line, color }, head, { life = FLIGHT, ...options } = {}) =>
  scene.shoot(line.a, line.b, life, color, head, { delay: HIT - life, ...options });

/** Contexte couché sur l'axe du sort : le lanceur à l'origine, la cible sur l'axe des x. @param {Ctx} ctx @param {Line} line */
function alongLine(ctx, { a, angle }) {
  ctx.translate(a.x, a.y);
  ctx.rotate(angle);
}

/** Points éparpillés sur la cible. @param {Spot} b @param {number} i @param {number} spread */
const around = (b, i, spread) => ({ x: b.x + (hash(i) - 0.5) * b.w * spread, y: b.y + (hash(i * 7) - 0.5) * b.w * spread });

/** @type {Record<string, Magic>} */
const DOMAINS = {
  petty: {
    color: '#8fb4ff', impact: HIT,
    launch: (b) => bolt(b, orb(b.scene, b.color)),
    land({ scene, line: { b }, color }) {
      scene.flash(b.x, b.y, b.w, color);
      scene.ring(b.x, b.y, 0, b.w, color);
      scene.burst(b.x, b.y, b.w, 20, color);
    },
  },
  fire: {
    color: '#ff6a1f', impact: HIT,
    launch(b) {
      const { pen, cellPx } = b.scene;
      bolt(b, (ctx, x, y, _angle, k) => {
        pen.light(ctx, x, y, cellPx * 0.42, b.color);
        pen.light(ctx, x, y, cellPx * 0.2, '#fff2b0');
        pen.flame(ctx, x, y, cellPx * 0.42, 0.9, k * 900, 1);
      }, { trail: 0.2 });
    },
    land({ scene, line: { b }, color }) {
      scene.flash(b.x, b.y, b.w * 1.1, color);
      scene.ring(b.x, b.y, b.w * 0.3, b.w * 1.2, color);
      burn(scene, b, 1300);
      scene.burst(b.x, b.y, b.w, 26, [color, '#ffd23c', '#ff3a10'], { gravity: -1 });
    },
  },
  heavens: {
    color: '#4d8dff', impact: RUNE + 60, push: 0.22,
    launch({ scene, line: { a, b }, color }) {
      scene.effect(420, (ctx, _k, age) => {
        const n = Math.floor(age / 60);
        const alpha = [1, 0.25, 1, 0.6, 0.9, 0.4, 0.2][n] ?? 0;
        lightning(scene, ctx, a.x, a.y, b.x, b.y, color, n + 1, alpha);
        lightning(scene, ctx, a.x, a.y, b.x, b.y, color, n + 40, alpha * 0.5, 0.025);
        scene.pen.light(ctx, b.x, b.y, b.w * 1.2, color, alpha);
      }, { delay: RUNE });
    },
    land({ scene, line: { b }, color }) {
      scene.burst(b.x, b.y, b.w, 24, [color, '#ffffff'], { speed: 3.4 });
      scene.quake(0.05, 220);
      scene.effect(700, (ctx, k, age) => {
        const step = Math.floor(age / 70);
        for (let i = 0; i < 3; i++) {
          const from = TAU * hash(i + step);
          const r = b.w * 0.55;
          lightning(scene, ctx, b.x + Math.cos(from) * r, b.y + Math.sin(from) * r, b.x + Math.cos(from + 1.6) * r, b.y + Math.sin(from + 1.6) * r, color, i + step * 3, 1 - k, 0.018);
        }
      });
    },
  },
  metal: {
    color: '#f0b82e', impact: 320,
    launch({ scene, line, color }) {
      const cell = scene.cellPx;
      const blade = (/** @type {Ctx} */ ctx, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ angle) => {
        ctx.translate(x, y);
        ctx.rotate(angle);
        for (const [side, ink] of /** @type {[number, string][]} */ ([[-1, '#fff6c8'], [1, dark(color, 0.35)]])) {
          ctx.fillStyle = ink;
          ctx.beginPath();
          ctx.moveTo(cell * 0.24, 0);
          ctx.lineTo(0, side * cell * 0.075);
          ctx.lineTo(-cell * 0.24, 0);
          ctx.fill();
        }
      };
      for (let i = 0; i < 9; i++) {
        const goal = { x: line.b.x + (hash(i) - 0.5) * line.b.w * 0.7, y: line.b.y + (hash(i * 3) - 0.5) * line.b.w * 0.7 };
        const delay = RUNE + i * 12;
        scene.shoot(line.a, goal, 200, color, blade, { delay, trail: 0.05, curve: (hash(i * 9) - 0.5) * 0.3 });
        // La lame reste plantée un instant.
        scene.effect(900, (ctx, k) => {
          ctx.globalAlpha = 1 - smooth((k - 0.5) * 2);
          blade(ctx, goal.x, goal.y, line.angle + (hash(i * 5) - 0.5) * 0.6);
        }, { delay: delay + 200 });
      }
    },
    land: ({ scene, line: { b }, color }) => scene.burst(b.x, b.y, b.w, 24, [color, '#ffffff']),
  },
  beasts: {
    color: '#c9782c', impact: HIT, push: 0.26,
    launch(b) {
      const { pen, cellPx: cell } = b.scene;
      bolt(b, (ctx, x, y, angle) => {
        ctx.translate(x, y);
        ctx.rotate(angle);
        pen.light(ctx, 0, 0, cell * 0.35, b.color, 0.8);
        ctx.fillStyle = pale(b.color, 0.55);
        ctx.beginPath();
        ctx.moveTo(cell * 0.55, 0);
        for (const [px, py] of [[0.2, -0.1], [-0.7, -0.03], [-0.7, 0.03], [0.2, 0.1]]) ctx.lineTo(cell * px, cell * py);
        ctx.fill();
      }, { trail: 0.08, life: 260 });
    },
    land({ scene, line: { b, angle }, color }) {
      scene.claw(b.x, b.y, b.w, color, 0.7);
      scene.claw(b.x, b.y, b.w * 0.8, '#ffffff', 0.7);
      scene.burst(b.x, b.y, b.w, 18, color, { angle, spread: 1.8, speed: 3 });
    },
  },
  life: {
    color: '#35c46a', impact: HIT, push: 0.12,
    launch({ scene, line, color }) {
      const cell = scene.cellPx;
      scene.effect(1700, (ctx, k, age) => {
        const grown = Math.floor(26 * easeOut(age / 330));
        alongLine(ctx, line);
        ctx.globalAlpha = 1 - smooth((k - 0.7) / 0.3);
        ctx.lineCap = 'round';
        for (let j = -2; j <= 2; j++) {
          const at = (/** @type {number} */ i) => {
            const u = i / 26;
            return { x: line.distance * u * 0.96, y: Math.sin(u * 9 + j * 1.7) * cell * 0.13 + j * cell * 0.12 * Math.sin(Math.PI * u) };
          };
          ctx.beginPath();
          for (let i = 0; i <= grown; i++) {
            const p = at(i);
            if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
          }
          ctx.strokeStyle = '#0e3a1d';
          ctx.lineWidth = cell * 0.085;
          ctx.stroke();
          ctx.strokeStyle = j % 2 ? color : '#6be08f';
          ctx.lineWidth = cell * 0.045;
          ctx.stroke();
          for (let i = 3; i < grown; i += 4) {
            const p = at(i);
            scene.pen.shape(ctx, 'feuille', p.x, p.y - cell * 0.08, cell * 0.2, i % 8 === 3 ? '#8af0a8' : color, 1, (i + j) * 1.3);
          }
        }
      }, { under: true, delay: RUNE });
    },
    land({ scene, line: { b }, color }) {
      bind(scene, b, color, 1300);
      scene.burst(b.x, b.y, b.w, 16, color);
    },
  },
  light: {
    color: '#fff3c4', impact: RUNE + 110, push: 0.14,
    launch({ scene, line, color }) {
      const cell = scene.cellPx;
      scene.effect(620, (ctx, k) => {
        const alpha = envelope(k, 8, 0.45);
        const length = line.distance * easeOut(k * 6);
        alongLine(ctx, line);
        ctx.globalCompositeOperation = 'lighter';
        for (const [width, ink, strength] of /** @type {[number, string, number][]} */ ([[0.42, '#ffd97a', 0.3], [0.2, color, 0.7], [0.08, '#ffffff', 1]])) {
          const e = cell * width * (0.7 + 0.3 * Math.sin(k * 40));
          ctx.globalAlpha = strength * alpha;
          ctx.fillStyle = ink;
          ctx.beginPath();
          ctx.moveTo(0, -e * 0.25);
          ctx.lineTo(length, -e / 2);
          ctx.lineTo(length, e / 2);
          ctx.lineTo(0, e * 0.25);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        scene.pen.light(ctx, length, 0, cell, color, alpha);
      }, { delay: RUNE });
    },
    land({ scene, line: { b }, color }) {
      scene.effect(700, (ctx, k) => {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = color;
        ctx.translate(b.x, b.y);
        ctx.rotate(k * 0.5);
        for (let i = 0; i < 12; i++) {
          ctx.rotate(TAU / 12);
          ctx.beginPath();
          ctx.moveTo(0, -scene.cellPx * 0.05);
          ctx.lineTo(b.w * (i % 2 ? 0.8 : 1.35) * easeOut(k * 2), 0);
          ctx.lineTo(0, scene.cellPx * 0.05);
          ctx.fill();
        }
      });
    },
  },
  death: {
    color: '#9a4be0', impact: HIT,
    launch(b) {
      const { pen, cellPx: cell } = b.scene;
      bolt(b, (ctx, x, y, _angle, k) => {
        ctx.translate(x, y);
        ctx.rotate(k * 16);
        pen.light(ctx, 0, 0, cell * 0.55, b.color);
        ctx.fillStyle = pale(b.color, 0.55);
        ctx.beginPath();
        ctx.arc(0, 0, cell * 0.42, -2.2, 0.6);
        ctx.arc(cell * 0.09, cell * 0.09, cell * 0.36, 0.5, -2.1, true);
        ctx.fill();
      }, { trail: 0.16, curve: -0.16 });
    },
    land({ scene, target, line: { b }, color }) {
      scene.slash(b.x, b.y, b.w * 1.3, 0, color, 340);
      scene.flash(b.x, b.y, b.w, color);
      scene.soul(target, target.token, color);
    },
  },
  shadow: {
    color: '#8f97ab', impact: HIT, push: 0.1,
    launch(b) {
      const { scene, line, color } = b;
      for (let j = -1; j <= 1; j++) {
        scene.shoot(line.a, line.b, FLIGHT, color, (ctx, x, y) => {
          scene.pen.veil(ctx, x, y, scene.cellPx * 0.34, '#1d1a2a', 0.8);
          scene.pen.light(ctx, x, y, scene.cellPx * 0.42, color, 0.9);
        }, { delay: RUNE, curve: j * 0.24, trail: 0.05 });
      }
    },
    land({ scene, line: { b }, color }) {
      scene.cloud(b, 26, '#2b2939', { life: 1500, alpha: 0.6 });
      scene.cloud(b, 8, color, { alpha: 0.4 });
    },
  },
  high: { color: '#ffffff', arc: ['#ff6a1f', '#f0b82e', '#35c46a', '#4d8dff', '#9a4be0', '#fff3c4'], impact: HIT, push: 0.24, launch: prism, land: prismLand },
  tzeentch: { color: '#38a8ff', arc: ['#38a8ff', '#ff58c8', '#8a5bff', '#38ffd8'], impact: HIT, push: 0.24, launch: prism, land: prismLand },
  witchcraft: {
    color: '#b0307a', impact: HIT, push: 0.1,
    launch(b) {
      const { pen, cellPx: cell } = b.scene;
      bolt(b, (ctx, x, y) => {
        pen.veil(ctx, x, y, cell * 0.4, '#1a0614', 0.9);
        pen.shape(ctx, 'oeil', x, y, cell * 0.5, b.color);
        pen.light(ctx, x, y, cell * 0.4, b.color, 0.6);
      }, { curve: 0.1 });
    },
    land: ({ scene, target, color }) => curse(scene, target, color),
  },
  hedgecraft: {
    color: '#a9c24a', impact: HIT, push: 0.12,
    launch({ scene, line, color }) {
      for (let i = 0; i < 14; i++) {
        scene.shoot(line.a, around(line.b, i, 0.8), 240, color, (ctx, x, y, _angle, k) => {
          scene.pen.shape(ctx, 'feuille', x, y, scene.cellPx * 0.24, i % 3 ? color : '#dcae4a', 1, k * 14 + i);
        }, { delay: RUNE + i * 9, curve: (hash(i * 5) - 0.5) * 0.7, trail: 0 });
      }
    },
    land({ scene, line: { b }, color }) {
      scene.ring(b.x, b.y, b.w * 0.2, b.w, color);
      scene.burst(b.x, b.y, b.w, 18, color);
    },
  },
  necromancy: {
    color: '#5fe0a8', impact: HIT, push: 0.22,
    launch(b) {
      const { pen, cellPx: cell } = b.scene;
      bolt(b, (ctx, x, y, _angle, k) => {
        pen.light(ctx, x, y, cell * 0.6, b.color, 0.9);
        pen.shape(ctx, 'crane', x, y, cell * (0.55 + 0.08 * Math.sin(k * 30)), '#e8fff4', 1, Math.sin(k * 12) * 0.2);
      }, { curve: 0.12, trail: 0.2 });
    },
    land({ scene, line: { b }, color }) {
      scene.flash(b.x, b.y, b.w, color);
      scene.ring(b.x, b.y, 0, b.w * 1.3, color);
      scene.cloud(b, 12, '#1f5a45', { alpha: 0.5 });
      scene.burst(b.x, b.y, b.w, 20, color);
    },
  },
  daemonology: {
    color: '#e03434', impact: HIT, push: 0.1,
    launch: ({ scene, line: { b }, color }) => star(scene, b, b.w * 1.05, color, 1600),
    land({ scene, line: { b }, color }) {
      scene.quake(0.05);
      scene.rise(b, 30, color, { span: 500, height: 1.5 });
      scene.effect(800, (ctx, k, age) => {
        scene.pen.light(ctx, b.x, b.y - b.w * 0.5, b.w * 0.7, color, 1 - k, b.w * 1.4);
        scene.pen.flame(ctx, b.x, b.y, b.w * 0.9, 1 - k, age, 0);
      });
    },
  },
  nurgle: {
    color: '#a4b332', impact: HIT, push: 0.08,
    launch({ scene, line: { a, b }, color }) {
      scene.effect(1700, (ctx, k, age) => {
        const u = smooth(age / FLIGHT);
        const x = a.x + (b.x - a.x) * u;
        const y = a.y + (b.y - a.y) * u;
        const alpha = 1 - smooth((k - 0.8) / 0.2);
        scene.pen.veil(ctx, x, y, b.w * 0.9, dark(color, 0.35), 0.55 * alpha);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#12140a';
        ctx.beginPath();
        for (let i = 0; i < 60; i++) {
          const turn = i * 2.4 + k * 26 * (i % 2 ? 1 : -1);
          const r = b.w * (0.15 + 0.6 * hash(i)) * (0.8 + 0.3 * Math.sin(k * 40 + i));
          const fx = x + Math.cos(turn) * r;
          const fy = y + Math.sin(turn * 1.3) * r * 0.9;
          ctx.moveTo(fx + b.w * 0.03, fy);
          ctx.arc(fx, fy, b.w * 0.03, 0, TAU);
        }
        ctx.fill();
      }, { delay: RUNE });
    },
    land: ({ scene, line: { b }, color }) => scene.cloud(b, 14, color, { alpha: 0.35 }),
  },
  slaanesh: {
    color: '#f070c4', impact: HIT, push: 0.06,
    launch({ scene, line, color }) {
      const cell = scene.cellPx;
      const { b, distance } = line;
      scene.effect(1500, (ctx, k, age) => {
        const alpha = 1 - smooth((k - 0.6) / 0.4);
        const grown = 40 * Math.min(1, age / FLIGHT * 0.6 + Math.max(0, age - FLIGHT) / 900);
        alongLine(ctx, line);
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        for (let j = 0; j < 3; j++) {
          ctx.beginPath();
          for (let i = 0; i <= grown; i++) {
            const u = i / 40;
            const v = u / 0.6;
            const turn = Math.PI + (u - 0.6) * 24 * (j % 2 ? -1 : 1);
            const px = u < 0.6 ? (distance - b.w * 0.62) * v : distance + Math.cos(turn) * b.w * 0.62;
            const py = u < 0.6 ? Math.sin(v * 8 + j * 2 + k * 7) * cell * 0.32 * Math.sin(Math.PI * v) :
              Math.sin(turn) * b.w * (0.5 + j * 0.06);
            if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
          }
          ctx.globalAlpha = 0.35 * alpha;
          ctx.strokeStyle = color;
          ctx.lineWidth = cell * 0.13;
          ctx.stroke();
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = j ? pale(color) : '#c08bff';
          ctx.lineWidth = cell * 0.035;
          ctx.stroke();
        }
      }, { delay: RUNE });
    },
    land: ({ scene, line: { b }, color }) => scene.burst(b.x, b.y, b.w, 18, [color, '#c08bff', '#ffffff'], { speed: 1.6, life: 800 }),
  },
  waaagh: {
    color: '#6fdc2c', impact: HIT, push: 0.1,
    launch({ scene, line: { b }, color }) {
      const cell = scene.cellPx;
      scene.effect(FLIGHT, (ctx, k) => {
        const high = 1 - k * k;
        const size = b.w * (1.2 + high * 0.8);
        const y = b.y - high * cell * 2.2;
        scene.pen.veil(ctx, b.x + high * cell * 0.4, b.y + high * cell * 0.4, b.w * (0.7 + high * 0.4), '#000000', 0.6 * k);
        scene.pen.light(ctx, b.x, y, b.w * 1.1, color, 0.7);
        scene.pen.shape(ctx, 'poing', b.x, y, size, pale(color, 0.15), Math.min(1, k * 4));
        const s = size / 24;
        ctx.globalAlpha = Math.min(1, k * 4);
        ctx.strokeStyle = dark(color, 0.6);
        ctx.lineWidth = s;
        ctx.beginPath();
        for (const i of [-4, 0, 4]) {
          ctx.moveTo(b.x + i * s, y - s * 5);
          ctx.lineTo(b.x + i * s, y + s * 1.5);
        }
        ctx.moveTo(b.x - s * 7, y + s * 2.5);
        ctx.lineTo(b.x + s * 3, y + s * 2.5);
        ctx.stroke();
      }, { delay: RUNE });
    },
    land({ scene, target, line: { b }, color }) {
      scene.motion(target, 'land', 260);
      scene.quake(0.13, 340);
      scene.ring(b.x, b.y, b.w * 0.3, b.w * 1.6, color, 520, 0.12);
      scene.dust(b.x, b.y, b.w * 1.2, 20);
      scene.burst(b.x, b.y, b.w, 26, color, { speed: 3 });
      scene.label(target, 'WAAAGH !', color, 1.1);
    },
  },
  maw: {
    color: '#d0522c', impact: HIT, push: 0.12,
    launch({ scene, line: { b }, color }) {
      const r = b.w * 0.78;
      scene.effect(900, (ctx, k) => {
        const shut = smooth(k / 0.33);
        const alpha = envelope(k, 6, 0.65);
        scene.pen.light(ctx, b.x, b.y, r * 1.6, color, 0.6 * alpha);
        ctx.globalAlpha = alpha;
        for (const side of [-1, 1]) {
          const y = b.y + side * r * (1.35 - shut * 0.9);
          ctx.fillStyle = '#5a1410';
          ctx.beginPath();
          ctx.ellipse(b.x, y + side * r * 0.32, r * 1.1, r * 0.5, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#f6ead0';
          ctx.beginPath();
          for (let i = -3; i <= 3; i++) {
            ctx.moveTo(b.x + (i - 0.5) * r * 0.29, y + side * r * 0.1);
            ctx.lineTo(b.x + i * r * 0.29, y - side * r * (0.36 - Math.abs(i) * 0.05));
            ctx.lineTo(b.x + (i + 0.5) * r * 0.29, y + side * r * 0.1);
          }
          ctx.fill();
        }
      }, { delay: RUNE });
    },
    land({ scene, line: { b } }) {
      scene.quake(0.08);
      scene.burst(b.x, b.y, b.w, 22, ['#c02018', '#7a0f0c'], { solid: true, speed: 2.6, gravity: 2 });
    },
  },
  sea: {
    color: '#2fc0c8', impact: HIT, push: 0.3,
    launch({ scene, line, color }) {
      const cell = scene.cellPx;
      scene.effect(800, (ctx, k, age) => {
        const u = smooth(age / FLIGHT * 0.8);
        const alpha = envelope(k, 7, 0.55);
        const x = (line.distance + line.b.w * 0.5) * u;
        const h = cell * (0.5 + 0.75 * u);
        alongLine(ctx, line);
        for (const [e, ink, strength] of /** @type {[number, string, number][]} */ ([[1, dark(color, 0.55), 0.75], [0.72, color, 0.8], [0.4, pale(color, 0.35), 0.75]])) {
          const tail = x - cell * 1.7 * e * u;
          ctx.globalAlpha = strength * alpha;
          ctx.fillStyle = ink;
          ctx.beginPath();
          ctx.moveTo(tail, -h * 0.75 * e);
          ctx.quadraticCurveTo(x + cell * 0.1, -h * 1.1 * e, x + cell * 0.18, 0);
          ctx.quadraticCurveTo(x + cell * 0.1, h * 1.1 * e, tail, h * 0.75 * e);
          ctx.quadraticCurveTo(x - cell * 0.5 * e, 0, tail, -h * 0.75 * e);
          ctx.fill();
        }
        ctx.globalAlpha = 0.9 * alpha;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        for (let i = 0; i < 26; i++) {
          const v = i / 12.5 - 1;
          const fx = x + cell * (0.18 - v * v * 0.45);
          const r = cell * (0.05 + 0.06 * hash(i * 3 + Math.floor(k * 20)));
          ctx.moveTo(fx + r, v * h * 0.95);
          ctx.arc(fx, v * h * 0.95, r, 0, TAU);
        }
        ctx.fill();
      }, { delay: RUNE });
    },
    land({ scene, line: { b, angle }, color }) {
      scene.quake(0.05);
      scene.burst(b.x, b.y, b.w, 34, ['#ffffff', color], { angle, spread: 2.4, speed: 3.4, gravity: 4, solid: true });
      scene.ring(b.x, b.y, b.w * 0.3, b.w * 1.2, color);
    },
  },
  elven: {
    color: '#a8ecff', impact: HIT,
    launch({ scene, line, color }) {
      const cell = scene.cellPx;
      for (let i = 0; i < 5; i++) {
        scene.shoot(line.a, line.b, 220, color, (ctx, x, y, _angle, k) => {
          ctx.translate(x, y);
          ctx.rotate(k * 6 + i);
          scene.pen.light(ctx, 0, 0, cell * 0.24, color);
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          for (let j = 0; j < 8; j++) {
            const r = cell * (j % 2 ? 0.05 : 0.2);
            ctx.lineTo(Math.cos(j * TAU / 8) * r, Math.sin(j * TAU / 8) * r);
          }
          ctx.fill();
        }, { delay: RUNE + i * 20, curve: (i - 2) * 0.12, trail: 0.07 });
      }
    },
    land({ scene, line: { b }, color }) {
      scene.ring(b.x, b.y, 0, b.w * 1.1, color);
      scene.flash(b.x, b.y, b.w, color);
      scene.burst(b.x, b.y, b.w, 20, ['#ffffff', color]);
    },
  },
};

/** Faisceau de couleurs qui convergent. @param {Bolt} b */
function prism({ scene, line, arc }) {
  arc.forEach((color, i) => scene.shoot(line.a, line.b, FLIGHT, color, orb(scene, color, 0.26), { delay: RUNE, curve: (i - (arc.length - 1) / 2) * 0.13, trail: 0.1 }));
}

/** @param {Bolt} b */
function prismLand({ scene, line: { b }, arc }) {
  scene.flash(b.x, b.y, b.w * 1.4, '#ffffff');
  arc.forEach((color, i) => scene.later(i * 60, () => scene.ring(b.x, b.y, b.w * 0.2, b.w * (0.9 + i * 0.15), color, 520, 0.05)));
  scene.burst(b.x, b.y, b.w, 36, arc, { speed: 3 });
}

/** Étoile à huit branches tracée au sol : démons et invocations. @param {ArcaneScene} scene @param {{ x: number, y: number }} at @param {number} radius @param {string} color @param {number} life */
function star(scene, { x, y }, radius, color, life) {
  scene.effect(life, (ctx, k) => {
    const alpha = envelope(k, 5, 0.65);
    const outer = radius * (0.8 + 0.2 * easeOut(k * 2));
    scene.pen.light(ctx, x, y, outer * 1.25, color, 0.45 * alpha);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = pale(color);
    ctx.lineWidth = scene.cellPx * 0.025;
    ctx.translate(x, y);
    ctx.rotate(-k * 1.4);
    ctx.beginPath();
    ctx.arc(0, 0, outer, 0, TAU);
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i <= 4; i++) {
        const a = TAU * i / 4 + j * Math.PI / 4;
        if (i) ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer); else ctx.moveTo(Math.cos(a) * outer, Math.sin(a) * outer);
      }
    }
    ctx.stroke();
  }, { under: true });
}

/** Signature du Feu, reprise par la Pyromancie. */
export const FIRE = DOMAINS.fire;

// ── Formes ─────────────────────────────────────────────────────────────────────────────────────

/** @param {Actor} caster @param {Actor} target @returns {Line} */
function lineTo(caster, target) {
  const a = caster.spot;
  const b = target.spot;
  const distance = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { a, b, distance, ux: (b.x - a.x) / distance, uy: (b.y - a.y) / distance, angle: Math.atan2(b.y - a.y, b.x - a.x) };
}

/** Chiffre et recul d'une cible. @param {Cast} cast @param {Victim} victim @param {number} push */
function strike({ scene, caster }, { actor, damage }, push) {
  if (damage === null) return;
  scene.recoil(actor, lineTo(caster, actor), damage > 0 ? push : 0.07);
  scene.label(actor, String(damage), damage > 0 ? '#ffe2a0' : '#c6ccd8', damage > 0 ? 1.1 : 0.8);
}

/** Chaque cible, à son propre lieu. @param {Cast} cast @param {(victim: Victim, i: number) => void} run */
function each({ scene, caster, victims }, run) {
  victims.forEach((victim, i) => scene.within(scene.placeOf(caster, victim.actor), () => run(victim, i)));
}

/** Ceux que le sort touche, ou le lanceur quand il n'a pas d'autre cible. @param {Cast} cast @param {(actor: Actor) => void} run */
function onSubjects(cast, run) {
  if (cast.victims.length) each(cast, ({ actor }) => run(actor));
  else run(cast.caster);
}

/** Point visé, à défaut la première cible. @param {Cast} cast @param {number} cells rayon de repli, en cases @returns {Area|null} */
const areaOf = ({ scene, caster, area, victims }, cells) => area ??
  (victims[0] ? { ...victims[0].actor.spot, radius: scene.cellPx * cells, place: scene.placeOf(caster, victims[0].actor) } : null);

/** @type {Record<string, (cast: Cast) => void>} */
const FORMS = {
  channel({ scene, caster, color, magic }) {
    const { x, y, w } = caster.spot;
    (magic.arc ?? [color]).forEach((ink, _i, all) => scene.gather(caster.spot, Math.ceil(46 / all.length), ink, 1500));
    scene.rune(x, y, w * 0.95, color, 2000);
    scene.effect(2000, (ctx, k) => {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1 - smooth((k - 0.85) / 0.15);
      ctx.strokeStyle = pale(color);
      ctx.lineWidth = scene.cellPx * 0.06;
      ctx.beginPath();
      ctx.arc(x, y, w * 0.68, -Math.PI / 2, -Math.PI / 2 + TAU * smooth(k * 1.25));
      ctx.stroke();
    });
    scene.later(1650, () => scene.flash(x, y, w, color));
  },
  missile(cast) {
    const { scene, caster, color, magic } = cast;
    each(cast, (victim, i) => {
      const shot = { scene, caster, target: victim.actor, line: lineTo(caster, victim.actor), color, arc: magic.arc ?? [color] };
      const own = victim.actor === caster;
      if (i < BOLTS_MAX && !own) magic.launch(shot);
      scene.later(magic.impact, () => {
        strike(cast, victim, magic.push ?? 0.18);
        magic.land(shot);
      });
    });
  },
  area(cast) {
    const { scene, caster, victims, area, color } = cast;
    const harmful = victims.some((v) => v.damage !== null);
    if (area) {
      scene.within(area.place, () => {
        outline(scene, area, color);
        if (harmful) {
          scene.shoot(caster.spot, area, FLIGHT, color, orb(scene, color, 0.35), { delay: RUNE, trail: 0.16 });
          scene.later(HIT, () => blast(scene, area.x, area.y, area.radius, color));
        } else scene.later(RUNE, () => scene.rise({ x: area.x, y: area.y, w: area.radius * 2 }, 40, color, { height: 0.3 }));
      });
    }
    each(cast, (victim) => scene.later(HIT, () => {
      const { x, y, w } = victim.actor.spot;
      strike(cast, victim, 0.28);
      scene.flash(x, y, w * 0.8, color);
      if (!area) scene.burst(x, y, w, 16, color);
    }));
  },
  wall(cast) {
    const { scene, caster, color } = cast;
    const area = areaOf(cast, 1.5);
    if (!area) return;
    const cell = scene.cellPx;
    // Le mur barre la route du lanceur : en travers de la ligne qui va de lui au point visé.
    const facing = Math.atan2(area.y - caster.spot.y, area.x - caster.spot.x) + Math.PI / 2;
    const parts = Math.max(3, Math.min(15, Math.round(area.radius * 2 / cell)));
    const posts = Array.from({ length: parts }, (_, i) => {
      const along = (i - (parts - 1) / 2) * cell;
      return { x: area.x + Math.cos(facing) * along, y: area.y + Math.sin(facing) * along };
    });
    scene.within(area.place, () => {
      scene.effect(3200, (ctx, k, age) => {
        const fade = 1 - smooth((k - 0.8) / 0.2);
        posts.forEach((post, i) => {
          const up = age > i * 100 ? overshoot((age - i * 100) / 420) * fade : 0;
          if (up <= 0) return;
          scene.pen.light(ctx, post.x, post.y, cell * 0.6, color, 0.5 * up, cell * 0.75);
          ctx.globalCompositeOperation = 'lighter';
          for (let j = 0; j < 4; j++) {
            const h = cell * (0.55 + 0.3 * hash(i * 4 + j)) * up;
            const px = post.x + (j - 1.5) * cell * 0.24;
            const py = post.y + cell * (0.15 + 0.3 * hash(i * 9 + j));
            ctx.globalAlpha = 0.8 * fade;
            ctx.fillStyle = j % 2 ? color : pale(color, 0.5);
            ctx.beginPath();
            ctx.moveTo(px - cell * 0.1, py);
            ctx.lineTo(px, py - h);
            ctx.lineTo(px + cell * 0.1, py);
            ctx.fill();
          }
        });
      });
      posts.forEach((post, i) => scene.later(i * 100, () => scene.dust(post.x, post.y + cell * 0.2, cell * 0.7, 5)));
    });
    each(cast, (victim) => scene.later(HIT, () => strike(cast, victim, 0.18)));
  },
  vortex(cast) {
    const { scene, color } = cast;
    const area = areaOf(cast, 2);
    if (!area) return;
    const { x, y, radius } = area;
    scene.within(area.place, () => scene.effect(2400, (ctx, k) => {
      const alpha = envelope(k, 5, 0.8);
      scene.pen.veil(ctx, x, y, radius * 0.55, '#0a0714', 0.8 * alpha);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.7 * alpha;
      ctx.lineWidth = scene.cellPx * 0.07;
      for (let j = 0; j < 5; j++) {
        ctx.beginPath();
        for (let i = 0; i <= 40; i++) {
          const u = i / 40;
          const turn = j * TAU / 5 + u * 4.5 - k * 14;
          const r = radius * (1 - u) ** 0.8;
          if (i) ctx.lineTo(x + Math.cos(turn) * r, y + Math.sin(turn) * r); else ctx.moveTo(x + Math.cos(turn) * r, y + Math.sin(turn) * r);
        }
        ctx.strokeStyle = j % 2 ? pale(color) : color;
        ctx.stroke();
      }
    }, { under: true }));
    each(cast, (victim) => {
      const { spot } = victim.actor;
      scene.motion(victim.actor, 'drawn', 2400, { ux: (x - spot.x) / spot.w * 0.3, uy: (y - spot.y) / spot.w * 0.3 });
      scene.later(HIT, () => strike(cast, victim, 0.1));
    });
  },
  ward: (cast) => onSubjects(cast, (actor) => bubble(cast.scene, actor.spot, cast.color, 2300)),
  boon: (cast) => onSubjects(cast, (actor) => boon(cast.scene, actor, cast.color)),
  curse: (cast) => onSubjects(cast, (actor) => cast.scene.later(RUNE, () => curse(cast.scene, actor, cast.color))),
  // Les Blessures rendues et leur chiffre se jouent déjà quand elles changent : ici, la lumière du domaine.
  heal: (cast) => onSubjects(cast, ({ spot }) => {
    cast.scene.rune(spot.x, spot.y, spot.w * 0.7, cast.color, 1200);
    cast.scene.gather(spot, 18, cast.color, 350);
    cast.scene.rise(spot, 24, cast.color, { height: 1.2 });
  }),
  teleport: (cast) => onSubjects(cast, (actor) => {
    const { x, y, w } = actor.spot;
    cast.scene.rune(x, y, w * 0.85, cast.color, 1300);
    cast.scene.gather(actor.spot, 24, cast.color, 700);
    cast.scene.expectBlink(actor);
  }),
  summon({ scene, caster, color }) {
    star(scene, caster.spot, caster.spot.w, color, 2300);
    scene.gather(caster.spot, 24, color, 700);
    scene.expectSummon(color);
  },
};

/** Un sort sans forme connue : un éclat du lanceur vers chaque cible, ou autour de lui. @param {Cast} cast */
function glimmer(cast) {
  const { scene, caster, color } = cast;
  each(cast, (victim) => {
    const { actor } = victim;
    if (actor !== caster) scene.shoot(caster.spot, actor.spot, FLIGHT, color, orb(scene, color, 0.24), { delay: RUNE, trail: 0.08 });
    scene.later(HIT, () => {
      strike(cast, victim, 0.18);
      scene.ring(actor.spot.x, actor.spot.y, actor.spot.w * 0.3, actor.spot.w * 0.8, color);
      scene.rise(actor.spot, 12, color);
    });
  });
  if (!cast.victims.length) scene.rise(caster.spot, 24, color);
}

// ── Issues ─────────────────────────────────────────────────────────────────────────────────────

/** Le sort se brise sur une barrière. @param {Cast} cast */
function dispelled(cast) {
  const { scene, caster, color, magic } = cast;
  const shatter = (/** @type {Actor} */ actor, /** @type {number} */ x, /** @type {number} */ y) => {
    const { w } = actor.spot;
    bubble(scene, actor.spot, GLASS, 1300);
    scene.later(HIT, () => {
      scene.ring(x, y, 0, w * 0.8, GLASS, 420);
      scene.burst(x, y, w, 34, [GLASS, color], { speed: 2.2, gravity: 3, life: 800 });
      scene.label(actor, magic.denied ?? 'Dissipé', GLASS);
    });
  };
  const aimed = cast.victims.filter((v) => v.actor !== caster).slice(0, BOLTS_MAX);
  if (!aimed.length) shatter(caster, caster.spot.x, caster.spot.y);
  else {
    each({ ...cast, victims: aimed }, ({ actor }) => {
      const line = lineTo(caster, actor);
      const end = { x: line.b.x - line.ux * line.b.w * 0.68, y: line.b.y - line.uy * line.b.w * 0.68 };
      scene.shoot(line.a, end, FLIGHT, color, orb(scene, color, 0.34), { delay: RUNE, trail: 0.14 });
      shatter(actor, end.x, end.y);
    });
  }
}

/** La rune se forme mal, grésille et s'éteint. @param {Cast} cast */
function failed({ scene, caster, color }) {
  const { x, y, w } = caster.spot;
  scene.effect(900, (ctx, k, age) => {
    if (hash(Math.floor(age / 50)) < k) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = color;
    ctx.lineWidth = scene.cellPx * 0.03;
    ctx.beginPath();
    for (const r of [0.75, 0.62]) {
      for (let i = 0; i < 12; i++) {
        const a = TAU * i / 12;
        ctx.moveTo(x + Math.cos(a) * w * r, y + Math.sin(a) * w * r);
        ctx.arc(x, y, w * r, a, a + 0.32);
      }
    }
    ctx.stroke();
  }, { under: true });
  scene.later(HIT, () => {
    scene.cloud({ x: x + w * 0.3, y, w: w * 0.7 }, 12, '#8d8797', { alpha: 0.4 });
    scene.label(caster, 'Raté', '#c6ccd8');
  });
}

/** La magie déborde sur son lanceur. @param {ArcaneScene} scene @param {Actor} caster @param {boolean} major */
function mishap(scene, caster, major) {
  const { x, y, w } = caster.spot;
  const cell = scene.cellPx;
  const force = major ? 1.5 : 0.6;
  scene.gather({ x, y, w: cell }, 20, VIOLET, 200);
  scene.later(HIT, () => {
    scene.quake(0.09 * force, 500 * force + 200);
    scene.flash(x, y, w * force, VIOLET, 500);
    scene.recoil(caster, { ux: -1, uy: 0 }, 0.16 * force, 600);
    scene.burst(x, y, w * force, 34, [VIOLET, '#ff4ac8', '#4ac8ff'], { speed: 2.6 });
    scene.effect(900 * force + 300, (ctx, k, age) => {
      for (let i = 0; i < 3 + 3 * force; i++) {
        const n = Math.floor(age / 70) * 7 + i;
        const a = TAU * hash(n);
        const r = w * 1.5 * force;
        lightning(scene, ctx, x, y, x + Math.cos(a) * r, y + Math.sin(a) * r, i % 2 ? VIOLET : '#ff4ac8', n, (1 - k) * 0.9, 0.035);
      }
    });
    if (major) tear(scene, x + w * 1.1 + cell * 0.5, y - cell * 0.2);
  });
}

/** Déchirure dans le réel : tout l'étage vire au violet, un œil regarde. @param {ArcaneScene} scene @param {number} x @param {number} y */
function tear(scene, x, y) {
  const cell = scene.cellPx;
  const { widthCells, heightCells } = scene.level;
  scene.effect(1700, (ctx, k) => {
    const alpha = envelope(k, 6, 0.6);
    ctx.save();
    ctx.globalCompositeOperation = 'color';
    ctx.globalAlpha = 0.6 * alpha;
    ctx.fillStyle = VIOLET;
    ctx.fillRect(-cell, -cell, (widthCells + 2) * cell, (heightCells + 2) * cell);
    ctx.restore();
    scene.pen.light(ctx, x, y, cell * 0.9, '#ff4ac8', alpha, cell * 2);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#08010e';
    ctx.strokeStyle = '#ffd0ff';
    ctx.lineWidth = cell * 0.035;
    ctx.beginPath();
    for (let i = 0; i < 26; i++) {
      const u = (i < 13 ? i : 25 - i) / 6 - 1;
      const side = i < 13 ? 1 : -1;
      const px = x + side * (1 - u * u) * cell * 0.3 * alpha + (hash(i * 3) - 0.5) * cell * 0.16;
      if (i) ctx.lineTo(px, y + u * cell * 1.7); else ctx.moveTo(px, y + u * cell * 1.7);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.globalAlpha = 1;
    scene.pen.shape(ctx, 'oeil', x, y, cell * 0.5 * smooth(k * 3), '#ff4ac8', alpha);
  });
}

/** @param {Record<string, any>} table @param {unknown} key */
const pick = (table, key) => (typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : null);

/**
 * Joue un sort. Les pions et leurs lieux ont été vérifiés par la scène.
 * @param {ArcaneScene} scene @param {Actor} caster @param {Victim[]} victims @param {Area|null} area
 * @param {{ domain?: string, form?: string, outcome?: string, mishap?: string }} op
 * @param {Magic|null} [own] dessin d'une magie décrite ailleurs (`arcaneWarp.js`)
 */
export function playSpell(scene, caster, victims, area, op, own = null) {
  /** @type {Magic} */
  const magic = own ?? pick(DOMAINS, op.domain) ?? DOMAINS.petty;
  const { color } = magic;
  /** @type {Cast} */
  const cast = { scene, caster, victims, area, color, magic };
  const { x, y, w } = caster.spot;
  if (op.outcome === 'failed') failed(cast);
  else {
    if (op.form !== 'channel') {
      scene.rune(x, y, w * 0.8, color, 750);
      scene.gather(caster.spot, 14, magic.arc?.[0] ?? color, RUNE);
    }
    if (op.outcome === 'dispelled') dispelled(cast);
    else (pick(FORMS, op.form) ?? glimmer)(cast);
  }
  if (op.mishap === 'minor' || op.mishap === 'major') mishap(scene, caster, op.mishap === 'major');
}

// ── Prières (lot 2C, contrat §9.5) ─────────────────────────────────────────────────────────────

/**
 * Couleur de chaque dieu. ⚠ Pas de symbole sacré : aucun livre n'est dans le dépôt pour en attester un, et rien ne
 * s'invente hors des livres. Une lumière à la couleur du dieu, tant que David n'a pas donné la source.
 * @type {Record<string, string>}
 */
export const GODS = {
  sigmar: '#ffcf4a', ulric: '#bfe4ff', shallya: '#ffffff', morr: '#8d7bd8', manann: '#2fa8c8', myrmidia: '#ff8a3c', rhya: '#d8c23c', taal: '#4fae5a',
  verena: '#dfe6f2', ranald: '#c9a0ff', handrich: '#e8b33a', solkan: '#ffe07a', stromfels: '#3c7f9c', mathlann: '#58d8d0',
};
const HEAVENLY = '#fff0c0';
const WRATH = '#ff4a3a';

/** Rayon qui descend sur un pion. @param {ArcaneScene} scene @param {Spot} spot @param {string} color @param {number} life @param {number} width */
function ray(scene, { x, y, w }, color, life, width) {
  scene.effect(life, (ctx, k) => {
    const alpha = envelope(k, 4, 0.5);
    const come = easeOut(k * 2.2);
    scene.pen.light(ctx, x, y - w * (1.5 - 0.7 * come), w * width, color, 0.75 * alpha, w * 1.9);
    scene.pen.light(ctx, x, y - w * (1.5 - 0.7 * come), w * width * 0.45, '#ffffff', 0.6 * alpha, w * 1.7);
  });
}

/**
 * Prière (contrat §9.5) : bénédiction, miracle, prière sans réponse, et le Courroux du dieu sur son prêtre, qui peut
 * suivre une prière exaucée.
 * @param {ArcaneScene} scene @param {Actor} caster @param {Victim[]} victims
 * @param {{ god?: string, rite?: string, outcome?: string, wrath?: boolean }} op
 */
export function playPrayer(scene, caster, victims, op) {
  const color = pick(GODS, op.god) ?? HEAVENLY;
  const { x, y, w } = caster.spot;
  const cell = scene.cellPx;
  if (op.outcome === 'granted') {
    const blessed = victims.length ? victims.map((v) => v.actor) : [caster];
    if (op.rite === 'miracle') {
      scene.rune(x, y, cell * 1.4, color, 1900);
      scene.later(RUNE, () => ray(scene, { x, y, w: cell * 1.5 }, color, 1500, 0.55));
      scene.later(HIT, () => {
        scene.quake(0.08, 420);
        scene.ring(x, y, cell * 0.4, cell * 2.4, color, 900, 0.12);
        scene.rise({ x, y, w: cell * 2.4 }, 40, color, { height: 0.6 });
      });
    }
    for (const actor of blessed) {
      if (op.rite === 'miracle' && actor === caster) continue;
      scene.within(scene.placeOf(caster, actor), () => scene.later(op.rite === 'miracle' ? HIT : 0, () => {
        scene.rune(actor.spot.x, actor.spot.y, actor.spot.w * 0.75, color, 1500);
        ray(scene, actor.spot, color, 1500, 0.5);
        scene.rise(actor.spot, 14, color, { height: 0.7 });
      }));
    }
  } else if (!op.wrath) {
    scene.effect(1300, (ctx, k) => scene.pen.light(ctx, x, y - w * (0.95 - 0.2 * k), w * 0.45, '#9a96a4', 0.8 * Math.sin(Math.PI * k), w * 0.9));
    scene.later(700, () => scene.cloud({ x, y: y - w * 0.6, w: w * 0.5 }, 6, '#9a96a4', { alpha: 0.25 }));
    scene.label(caster, 'Sans réponse', '#c6ccd8');
  }
  if (op.wrath) scene.later(op.outcome === 'granted' ? 700 : 0, () => wrath(scene, caster, color));
}

/** L'étage s'assombrit autour d'un pion. @param {ArcaneScene} scene @param {{ x: number, y: number }} spot @param {string} ink @param {number} strength @param {number} life */
function dim(scene, { x, y }, ink, strength, life) {
  const cell = scene.cellPx;
  const { widthCells, heightCells } = scene.level;
  scene.effect(life, (ctx, k) => {
    const shade = ctx.createRadialGradient(x, y, cell * 0.6, x, y, cell * 2.4);
    shade.addColorStop(0, `${ink}00`);
    shade.addColorStop(1, ink);
    ctx.globalAlpha = strength * envelope(k, 6, 0.75);
    ctx.fillStyle = shade;
    ctx.fillRect(-cell, -cell, (widthCells + 2) * cell, (heightCells + 2) * cell);
  });
}

/** Le dieu punit son prêtre : sa lumière vire au rouge et la foudre frappe. @param {ArcaneScene} scene @param {Actor} caster @param {string} color */
function wrath(scene, caster, color) {
  const { x, y, w } = caster.spot;
  dim(scene, caster.spot, '#1a0508', 0.55, 1700);
  scene.effect(1500, (ctx, k) => scene.pen.light(ctx, x, y - w * 1.1, w * 0.7, k < 0.28 ? color : WRATH, envelope(k, 4, 0.75)));
  scene.later(HIT, () => {
    scene.quake(0.15, 460);
    scene.recoil(caster, { ux: 0.4, uy: 0.6 }, 0.24, 520);
    scene.flash(x, y, w * 1.3, WRATH);
    scene.effect(420, (ctx, k, age) => lightning(scene, ctx, x + w * 0.2, y - w * 3, x, y, WRATH, Math.floor(age / 60), 1 - k, 0.07));
    scene.burst(x, y, w, 30, [WRATH, '#ffd0a0'], { speed: 3 });
    scene.label(caster, 'Courroux', '#ff9a8a', 1.1);
  });
}

// ── Points (lot 2E, contrat §9.7) ──────────────────────────────────────────────────────────────

const GOLD = '#ffd86a';

/** Pièce d'or qui tournoie puis éclate. @param {ArcaneScene} scene @param {Actor} actor */
function coin(scene, actor) {
  const { x, y, w } = actor.spot;
  scene.effect(1000, (ctx, k) => {
    ctx.translate(x, y - w * (0.6 + 0.7 * Math.sin(Math.PI * Math.min(1, k * 1.05))));
    ctx.scale(Math.max(0.08, Math.abs(Math.cos(k * 16))), 1);
    scene.pen.light(ctx, 0, 0, w * 0.5, '#ffcf4a', 0.8);
    ctx.fillStyle = '#ffd86e';
    ctx.strokeStyle = '#a8781c';
    ctx.lineWidth = w * 0.03;
    for (const radius of [0.21, 0.15]) {
      ctx.beginPath();
      ctx.arc(0, 0, w * radius, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
  });
  scene.later(980, () => {
    scene.flash(x, y - w * 0.5, w * 0.8, '#ffcf4a');
    scene.burst(x, y - w * 0.5, w, 26, ['#ffcf4a', '#ffffff'], { speed: 2, gravity: 2 });
    scene.rise(actor.spot, 12, '#ffcf4a');
    scene.label(actor, 'Chance', '#ffe7a4', 1.2);
  });
}

/** Le temps se fige : tout s'assombrit sauf le pion, qu'une comète à deux queues vient couvrir. @param {ArcaneScene} scene @param {Actor} actor */
function fate(scene, actor) {
  const { x, y, w } = actor.spot;
  dim(scene, actor.spot, '#080614', 0.72, 2200);
  scene.effect(1500, (ctx, k) => {
    const m = easeOut(k * 1.6);
    const alpha = 1 - smooth((k - 0.75) / 0.25);
    const cx = x + w * 3 * (1 - m);
    const cy = y - w * 0.75 - w * 2 * (1 - m);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha;
    for (const side of [-0.18, 0.18]) {
      const length = w * 1.9 * (1 - k * 0.5);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.6 + side);
      const tail = ctx.createLinearGradient(0, 0, length, 0);
      tail.addColorStop(0, '#ffe9a8');
      tail.addColorStop(1, '#ffb02a00');
      ctx.fillStyle = tail;
      ctx.beginPath();
      ctx.moveTo(0, -w * 0.1);
      ctx.lineTo(length, 0);
      ctx.lineTo(0, w * 0.1);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    scene.pen.light(ctx, cx, cy, w * 0.5, '#ffe9a8', alpha);
    scene.pen.light(ctx, cx, cy, w * 0.2, '#ffffff', alpha);
  }, { delay: 250 });
  scene.later(1100, () => {
    bubble(scene, actor.spot, GOLD, 1000);
    scene.label(actor, 'Destin', '#ffe9a8', 1.3);
  });
}

/** Les chevrons dorés se brisent et tombent. @param {ArcaneScene} scene @param {Actor} actor */
function momentumLost(scene, actor) {
  const { x, y, w } = actor.spot;
  scene.effect(1100, (ctx, k) => {
    for (let i = -1; i <= 1; i++) scene.pen.shape(ctx, 'fleche', x + i * w * 0.34, y - w * 0.65 + w * 0.9 * k * k, w * 0.28, '#b89a4a', 1 - k, i * 2 * k);
  });
  scene.burst(x, y - w * 0.6, w, 14, '#c8a85a', { solid: true, gravity: 4, speed: 1.4 });
  scene.label(actor, 'Élan perdu', '#d8c08a');
}

/** Une onde part du meneur, chaque allié touché se redresse. @param {ArcaneScene} scene @param {Actor} actor @param {Victim[]} victims */
function rally(scene, actor, victims) {
  const { x, y, w } = actor.spot;
  const reach = victims.reduce((far, v) => Math.max(far, Math.hypot(v.actor.spot.x - x, v.actor.spot.y - y)), w * 1.5) + w * 0.4;
  scene.motion(actor, 'land', 360);
  scene.ring(x, y, w * 0.4, reach, GOLD, 1000, 0.16);
  scene.ring(x, y, w * 0.2, reach * 0.8, '#fff0b8', 1000, 0.06);
  scene.flash(x, y, w, GOLD);
  for (const { actor: ally } of victims) {
    if (ally === actor) continue;
    scene.within(scene.placeOf(actor, ally), () => scene.later(420, () => {
      scene.motion(ally, 'land', 420);
      scene.rise(ally.spot, 18, GOLD);
      scene.flash(ally.spot.x, ally.spot.y, ally.spot.w * 0.8, GOLD);
    }));
  }
}

/** Des veines violettes rampent sur le portrait, une étoile à huit branches clignote. @param {ArcaneScene} scene @param {Actor} actor */
function corruption(scene, actor) {
  const { x, y, w } = actor.spot;
  scene.gather(actor.spot, 20, '#c03aff', 700);
  scene.effect(1900, (ctx, k) => {
    const grown = easeOut(k * 1.6);
    const alpha = 1 - smooth((k - 0.7) / 0.3);
    ctx.lineCap = 'round';
    ctx.globalAlpha = alpha;
    for (const [color, width] of /** @type {[string, number][]} */ ([['#1a0424', 0.055], ['#c03aff', 0.022]])) {
      ctx.strokeStyle = color;
      ctx.lineWidth = w * width;
      ctx.beginPath();
      for (let i = 0; i < 11; i++) {
        let a = i * TAU / 11;
        let r = w * 0.48;
        ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        for (let j = 1; j <= 5 * grown; j++) {
          a += (hash(i * 5 + j) - 0.5) * 0.7;
          r -= w * 0.07;
          ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
      }
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(x, y - w * 0.95);
    ctx.globalAlpha = alpha * (0.6 + 0.4 * Math.sin(k * 30));
    ctx.fillStyle = '#e08aff';
    for (let i = 0; i < 8; i++) {
      ctx.rotate(TAU / 8);
      ctx.fillRect(-w * 0.018, 0, w * 0.036, w * 0.26);
      ctx.beginPath();
      ctx.moveTo(-w * 0.055, w * 0.22);
      ctx.lineTo(0, w * 0.34);
      ctx.lineTo(w * 0.055, w * 0.22);
      ctx.fill();
    }
  });
}

/** @type {Record<string, (scene: ArcaneScene, actor: Actor, victims: Victim[]) => void>} */
const POINTS = {
  fortune: coin,
  fate,
  momentum(scene, actor) {
    boon(scene, actor, '#ffc83a');
    scene.label(actor, 'Élan', '#ffe08a', 1.1);
  },
  'momentum-lost': momentumLost,
  rally,
  corruption,
};

/** Point gagné ou dépensé (contrat §9.7). @param {ArcaneScene} scene @param {Actor} actor @param {Victim[]} victims @param {{ point?: string }} op */
export function playPoint(scene, actor, victims, op) {
  pick(POINTS, op.point)?.(scene, actor, victims);
}
