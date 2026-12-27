// @ts-check

import { TAU, clamp, easeOut, hash, overshoot, smooth } from './arcaneStates.js';

/**
 * Rendu « Arcane » de la vue joueurs, lots 2A et 2D, et lot 2 de la liste commune des effets : ce qu'une arme
 * montre de plus que le coup lui-même, les Traits de créature et les actions sans coup porté
 * (docs/CADRAGE-RENDU-ARCANE-LOT2-2026-12-23.md ; contrat de liaison §9.3, §9.6 et §9.9).
 *
 * L'outil MJ envoie une famille prise dans une liste fermée. Une famille absente ou inconnue garde le rendu
 * du lot 1 : élan au contact, trait de lumière à distance. Rien ici ne décide de qui est vu : la scène a
 * déjà vérifié les pions et reteste leurs cases à chaque image.
 *
 * ⚠ Tout coup porte à `IMPACT_LIMIT` au plus tard : la blessure et la mort envoyées par l'outil avec le coup
 * n'attendent pas davantage (critère 7), et le sang ne doit pas couler avant l'impact.
 *
 * @typedef {import('./arcane.js').ArcaneScene} ArcaneScene
 * @typedef {import('./arcane.js').Actor} Actor
 * @typedef {import('./arcane.js').Spot} Spot
 * @typedef {CanvasRenderingContext2D} Ctx
 *
 * @typedef {{ a: Spot, b: Spot, ux: number, uy: number, angle: number, distance: number }} Line
 *   de l'attaquant (`a`) à la cible (`b`), avec la direction unitaire
 * @typedef {{ scene: ArcaneScene, attacker: Actor, target: Actor, line: Line, end: Spot, element?: string }} Shot
 *   `end` : où finit le projectile ; à côté de la cible quand le coup manque
 * @typedef {Object} Arm
 * @property {number} impact délai avant l'impact
 * @property {boolean} [close] arme de contact : garde l'élan vers la cible
 * @property {number} [push] force du recul, en largeurs de pion
 * @property {(shot: Shot) => void} launch
 * @property {(shot: Shot) => void} [land] à l'impact, si le coup blesse
 * @property {(shot: Shot) => void} [end] à l'impact, porté ou non
 * @property {(shot: Shot, spot: Spot) => void} [splash] sur chaque autre pion touché par le même coup
 */

/** Aucun coup n'arrive après cette durée (unités de l'horloge des effets). */
export const IMPACT_LIMIT = 400;

const SPARKS = '#ffc46b';

/** Trait empenné, pointe vers `angle`. @param {Ctx} ctx @param {number} x @param {number} y @param {number} angle @param {number} cell */
function dart(ctx, x, y, angle, cell) {
  const half = cell * 0.38;
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = '#6a4526';
  ctx.lineWidth = cell * 0.035;
  ctx.beginPath();
  ctx.moveTo(-half, 0);
  ctx.lineTo(half * 0.6, 0);
  ctx.stroke();
  ctx.fillStyle = '#e8eef6';
  ctx.beginPath();
  ctx.moveTo(half, 0);
  ctx.lineTo(half * 0.55, -cell * 0.055);
  ctx.lineTo(half * 0.55, cell * 0.055);
  ctx.fill();
  ctx.fillStyle = '#c9d2dc';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-half, 0);
    ctx.lineTo(-half * 1.25, side * cell * 0.07);
    ctx.lineTo(-half * 0.75, side * cell * 0.07);
    ctx.lineTo(-half * 0.55, 0);
    ctx.fill();
  }
}

/** Hache, centrée sur l'origine. @param {Ctx} ctx @param {number} cell */
function axe(ctx, cell) {
  ctx.fillStyle = '#7a4f2c';
  ctx.fillRect(-cell * 0.03, -cell * 0.25, cell * 0.06, cell * 0.5);
  ctx.fillStyle = '#dbe3ee';
  ctx.beginPath();
  ctx.moveTo(0, -cell * 0.24);
  ctx.quadraticCurveTo(cell * 0.25, -cell * 0.32, cell * 0.22, -cell * 0.02);
  ctx.lineTo(0, -cell * 0.08);
  ctx.fill();
}

/** Filet ouvert, centré sur l'origine. @param {Ctx} ctx @param {number} radius @param {number} cell */
function mesh(ctx, radius, cell) {
  ctx.strokeStyle = '#cdb27c';
  ctx.lineWidth = cell * 0.022;
  ctx.beginPath();
  for (let i = -3; i <= 3; i++) {
    const at = i / 3.4 * radius;
    const half = Math.sqrt(1 - (i / 3.4) ** 2) * radius;
    ctx.moveTo(-half, at);
    ctx.quadraticCurveTo(0, at + radius * 0.12, half, at);
    ctx.moveTo(at, -half);
    ctx.quadraticCurveTo(at + radius * 0.12, 0, at, half);
  }
  ctx.moveTo(radius, 0);
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.stroke();
}

/** Souffle d'explosion. @param {ArcaneScene} scene @param {number} x @param {number} y @param {number} radius @param {string} color */
export function blast(scene, x, y, radius, color) {
  scene.quake(0.13, 420);
  scene.flash(x, y, radius * 1.1, color, 520);
  scene.ring(x, y, radius * 0.15, radius, color, 620, 0.12);
  scene.burst(x, y, radius, 44, [color, '#ffd86a', '#ffffff'], { speed: 2, life: 620 });
  scene.cloud({ x, y, w: radius * 0.9 }, 18, '#4a4048', { alpha: 0.4, life: 1300 });
}

/** Recul du tireur au départ du coup. @param {Shot} shot @param {number} force */
export const kick = ({ scene, attacker, line }, force) => scene.recoil(attacker, { ux: -line.ux, uy: -line.uy }, force, 260);
/** Geste de lancer. @param {Shot} shot */
export const toss = ({ scene, attacker, line }) => scene.motion(attacker, 'lunge', 460, { ux: line.ux, uy: line.uy, force: line.a.w * 0.3 });

// ── Attaques naturelles des créatures (lot 2D) ─────────────────────────────────────────────────

/** Couleurs d'un souffle ; `add` : il éclaire. @type {Record<string, { colors: string[], add: boolean }>} */
export const BREATHS = {
  fire: { colors: ['#ff6a1f', '#ffc43c', '#ff3a10'], add: true },
  cold: { colors: ['#a8e4ff', '#dcf4ff', '#7ac0f0'], add: true },
  poison: { colors: ['#8fc93a', '#bce07a', '#5f8a24'], add: false },
  corrosion: { colors: ['#d8e04a', '#eef08a', '#a8b01f'], add: false },
  lightning: { colors: ['#6fa0ff', '#dce8ff', '#4a7ae0'], add: true },
  smoke: { colors: ['#9a95a5', '#c0bcc8', '#6a6674'], add: false },
};
const PLAIN_BREATH = { colors: ['#e8e2d4', '#ffffff', '#b8b2a4'], add: false };

/** Toile en étoile, centrée sur l'origine. @param {Ctx} ctx @param {number} radius @param {number} cell */
function web(ctx, radius, cell) {
  ctx.strokeStyle = '#f2f4fa';
  ctx.lineWidth = cell * 0.02;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = radius * (1 + 0.2 * hash(i));
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(i * TAU / 10) * r, Math.sin(i * TAU / 10) * r);
  }
  for (const s of [0.3, 0.55, 0.8]) {
    ctx.moveTo(radius * s, 0);
    for (let i = 1; i <= 10; i++) {
      const a = i * TAU / 10;
      ctx.quadraticCurveTo(Math.cos(a - TAU / 20) * radius * s * 0.82, Math.sin(a - TAU / 20) * radius * s * 0.82, Math.cos(a) * radius * s, Math.sin(a) * radius * s);
    }
  }
  ctx.stroke();
}

/** La pierre gagne le portrait de bas en haut, puis s'efface : aucun état ne dit qu'elle dure. @param {ArcaneScene} scene @param {Spot} spot */
function stone(scene, { x, y, w }) {
  scene.effect(1900, (ctx, k) => {
    const risen = smooth(k * 2.4);
    const radius = w * 0.475;
    ctx.globalAlpha = 1 - smooth((k - 0.75) / 0.25);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.clip();
    ctx.beginPath();
    ctx.rect(x - w, y + radius - 2 * radius * risen, w * 2, w * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(150,146,134,.72)';
    ctx.fillRect(x - w, y - w, w * 2, w * 2);
    ctx.strokeStyle = 'rgba(40,38,34,.8)';
    ctx.lineWidth = w * 0.02;
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      let px = x + (hash(i) - 0.5) * w;
      let py = y + (hash(i * 3) - 0.5) * w;
      ctx.moveTo(px, py);
      for (let j = 0; j < 3; j++) ctx.lineTo(px += (hash(i * 7 + j) - 0.5) * w * 0.4, py += (hash(i * 5 + j) - 0.3) * w * 0.3);
    }
    ctx.stroke();
  });
}

/** Où sort l'attaque : devant la gueule. @param {Line} line */
const mouth = ({ a, ux, uy }) => ({ x: a.x + ux * a.w * 0.45, y: a.y + uy * a.w * 0.45 });

/** @type {Record<string, Arm>} */
const NATURAL = {
  breath: {
    impact: 330,
    push: 0.22,
    launch({ scene, attacker, line, element }) {
      const cell = scene.cellPx;
      const { x, y } = mouth(line);
      const { colors, add } = (typeof element === 'string' && Object.hasOwn(BREATHS, element) ? BREATHS[element] : null) ?? PLAIN_BREATH;
      const reach = Math.max(line.distance, cell * 2) / cell;
      scene.recoil(attacker, { ux: -line.ux, uy: -line.uy }, 0.05, 300);
      for (let i = 0; i < 90; i++) {
        const a = line.angle + (hash(i * 3) - 0.5) * 0.85;
        const speed = cell * reach * (1 + 1.6 * hash(i * 7));
        scene.grain({
          x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, drag: 1.6, delay: 100 + 600 * i / 90, life: 620 + 260 * hash(i),
          r0: cell * 0.1, r1: cell * (element === 'cold' ? 0.22 : 0.42), alpha: add ? 0.75 : 0.42, color: colors[i % 3], add,
        });
      }
      scene.effect(850, (ctx, k) => scene.pen.light(ctx, x, y, cell * 0.7, colors[0], Math.sin(Math.PI * k) * (add ? 0.8 : 0.35)), { delay: 80 });
      if (element === 'lightning') {
        scene.effect(700, (ctx, k, age) => {
          const step = Math.floor(age / 70);
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 1 - k;
          ctx.strokeStyle = colors[1];
          ctx.lineWidth = cell * 0.05;
          ctx.beginPath();
          for (let j = -1; j <= 1; j++) {
            ctx.moveTo(x, y);
            for (let i = 1; i <= 6; i++) {
              const u = i / 6;
              const side = (j * 0.35 + (hash(step * 13 + i * 5 + j) - 0.5) * 0.35) * line.distance * u;
              ctx.lineTo(x + (line.b.x - x) * u - line.uy * side, y + (line.b.y - y) * u + line.ux * side);
            }
          }
          ctx.stroke();
        }, { delay: 180 });
      }
    },
  },
  gaze: {
    impact: 380,
    push: 0.06,
    launch({ scene, line, end }) {
      const cell = scene.cellPx;
      const { a, ux, uy } = line;
      scene.effect(1100, (ctx, k) => {
        ctx.globalCompositeOperation = 'lighter';
        for (const side of [-1, 1]) {
          for (const [width, color, strength] of /** @type {[number, string, number][]} */ ([[0.13, '#b8c46a', 0.4], [0.04, '#f8ffd0', 1]])) {
            ctx.globalAlpha = strength * Math.min(1, k * 6) * (1 - smooth((k - 0.7) / 0.3));
            ctx.strokeStyle = color;
            ctx.lineWidth = cell * width;
            ctx.beginPath();
            ctx.moveTo(a.x - uy * side * a.w * 0.13, a.y - a.w * 0.2 + ux * side * a.w * 0.13);
            ctx.lineTo(end.x - uy * side * cell * 0.05, end.y + ux * side * cell * 0.05);
            ctx.stroke();
          }
        }
      });
    },
    land({ scene, line: { b } }) {
      stone(scene, b);
      scene.later(300, () => scene.dust(b.x, b.y, b.w, 14));
    },
  },
  web: {
    impact: 400,
    push: 0.12,
    launch({ scene, line, end }) {
      scene.shoot(mouth(line), end, 300, '#f2f4fa', (ctx, x, y, _angle, k) => {
        ctx.translate(x, y);
        web(ctx, scene.cellPx * (0.12 + 0.4 * k), scene.cellPx);
      }, { delay: 100, trail: 0.08 });
    },
    // Comme le filet : l'état Empêtré, s'il vient, prend la suite.
    land({ scene, line: { b } }) {
      scene.effect(1100, (ctx, k) => {
        ctx.globalAlpha = 0.9 * (1 - smooth((k - 0.6) / 0.4));
        ctx.translate(b.x, b.y);
        web(ctx, b.w * 0.78 * easeOut(k * 4), scene.cellPx);
      });
    },
  },
  vomit: {
    impact: 400,
    push: 0.14,
    launch({ scene, attacker, line, end }) {
      const cell = scene.cellPx;
      const { x, y } = mouth(line);
      scene.motion(attacker, 'lunge', 520, { ux: line.ux, uy: line.uy, force: line.a.w * 0.25 });
      const flight = 0.3;
      for (let i = 0; i < 46; i++) {
        const away = 0.85 + 0.25 * hash(i);
        scene.grain({
          x, y, vx: (end.x - x) / flight * away, vy: (end.y - y) / flight * away - cell * 1.1 + (hash(i * 3) - 0.5) * cell, gravity: cell * 7.4,
          delay: 90 + 380 * i / 46, life: 320, r0: cell * 0.09, r1: cell * 0.16, alpha: 0.9, color: ['#9aa83a', '#c2c45a', '#6d7a22'][i % 3], add: false,
        });
      }
    },
    end({ scene, end }) {
      const cell = scene.cellPx;
      scene.stain(end.x, end.y, cell * 0.6, '#7d8a2a', 700);
      scene.burst(end.x, end.y, cell, 26, ['#9aa83a', '#c2c45a'], { solid: true, speed: 2.4, gravity: 3 });
      scene.cloud({ x: end.x, y: end.y, w: cell }, 8, '#a8b04a', { alpha: 0.3, rise: 0.5 });
    },
  },
  howl: {
    impact: 380,
    push: 0.24,
    launch({ scene, attacker, line }) {
      const { a } = line;
      const cell = scene.cellPx;
      const reach = Math.max(line.distance, cell * 2);
      scene.motion(attacker, 'land', 700);
      scene.quake(0.08, 900);
      for (let j = 0; j < 5; j++) {
        scene.effect(1000, (ctx, k) => {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = (1 - k) * 0.8;
          ctx.strokeStyle = j % 2 ? '#a8ffe8' : '#7ac8ff';
          ctx.lineWidth = cell * 0.07 * (1 - k * 0.6);
          ctx.beginPath();
          for (let i = 0; i <= 80; i++) {
            const t = i * TAU / 80;
            const r = a.w * 0.6 + reach * easeOut(k) + Math.sin(t * 13 + j + k * 20) * cell * 0.12;
            ctx.lineTo(a.x + Math.cos(t) * r, a.y + Math.sin(t) * r);
          }
          ctx.stroke();
        }, { delay: j * 170 });
      }
    },
  },
  tentacles: {
    impact: 380,
    push: 0.16,
    launch({ scene, line, end }) {
      const cell = scene.cellPx;
      const { a, ux, uy } = line;
      const steps = 24;
      scene.effect(1500, (ctx, k, age) => {
        const grown = Math.floor(steps * easeOut(age / 380) * (1 - smooth((k - 0.72) / 0.28)));
        ctx.lineCap = 'round';
        for (let j = -1; j <= 1; j++) {
          /** @param {number} n @returns {[number, number]} */
          const at = (n) => {
            const u = n / steps;
            const side = Math.sin(u * 7 - age / 160 + j * 2) * cell * 0.17 * u + j * cell * 0.42 * Math.sin(Math.PI * u);
            return [a.x + ux * a.w * 0.4 + (end.x - a.x - ux * a.w * 0.4) * u - uy * side, a.y + uy * a.w * 0.4 + (end.y - a.y - uy * a.w * 0.4) * u + ux * side];
          };
          for (const [color, width] of /** @type {[string, number][]} */ ([['#2a1030', 1], ['#8a4a8f', 0.68], ['#c88ac0', 0.22]])) {
            ctx.strokeStyle = color;
            for (let i = 1; i <= grown; i++) {
              ctx.lineWidth = cell * 0.2 * (1 - i / steps * 0.7) * width;
              ctx.beginPath();
              ctx.moveTo(...at(i - 1));
              ctx.lineTo(...at(i));
              ctx.stroke();
            }
          }
        }
      });
    },
    land({ scene, line: { b } }) {
      scene.effect(1000, (ctx, k) => {
        ctx.globalAlpha = 1 - smooth((k - 0.7) / 0.3);
        scene.pen.ropes(ctx, b.x, b.y, b.w, '#8a4a8f', easeOut(k * 4));
      });
    },
  },
};

// ── Armes de tir et de siège, attaques au corps (liste commune des effets, lot 2) ──────────────

const POWDER_SMOKE = '#b9b4b8';
const WOOD = '#8a5a34';
const FROST = '#8ae8ff';

/** Bouche de l'arme : au bord du pion, côté cible. @param {Line} line */
export const muzzle = ({ a, ux, uy }) => ({ x: a.x + ux * a.w * 0.52, y: a.y + uy * a.w * 0.52, w: a.w });

/** Départ d'un coup de poudre : lueur, gerbe et fumée. @param {Shot} shot @param {number} size */
function puff({ scene, line }, size) {
  const { x, y } = muzzle(line);
  const cell = scene.cellPx;
  scene.flash(x, y, cell * 0.65 * size, '#ffcf6a', 220);
  scene.burst(x, y, cell, Math.round(10 * size), '#ffd86a', { angle: line.angle, spread: 0.7, speed: 4, life: 280 });
  scene.cloud({ x: x + line.ux * cell * 0.3, y: y + line.uy * cell * 0.3, w: cell * 0.7 * size }, Math.round(7 * size), POWDER_SMOKE, { alpha: 0.4 });
}

/** Balle : un trait bref et vif. @param {ArcaneScene} scene @param {{ x: number, y: number }} from @param {{ x: number, y: number }} to @param {number} life @param {number} [delay] */
function bullet(scene, from, to, life, delay = 0) {
  scene.effect(life, (ctx, k) => {
    const tail = Math.max(0, k - 0.35);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#ffe0a0';
    ctx.lineWidth = scene.cellPx * 0.03;
    ctx.beginPath();
    ctx.moveTo(from.x + (to.x - from.x) * tail, from.y + (to.y - from.y) * tail);
    ctx.lineTo(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k);
    ctx.stroke();
  }, { delay });
}

/** Le sol se fend. @param {ArcaneScene} scene @param {{ x: number, y: number }} at @param {number} radius */
export function cracks(scene, { x, y }, radius) {
  scene.effect(1500, (ctx, k) => {
    const grown = easeOut(k * 6);
    ctx.globalAlpha = 0.85 * (1 - smooth((k - 0.6) / 0.4));
    ctx.strokeStyle = '#17120f';
    ctx.lineWidth = scene.cellPx * 0.045;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const angle = i * TAU / 8 + hash(i) * 0.5;
      ctx.moveTo(x, y);
      for (let j = 1; j <= 4; j++) {
        const bent = angle + (hash(i * 7 + j) - 0.5) * 0.5;
        const reach = radius * grown * j / 4 * (0.75 + 0.35 * hash(i * 3));
        ctx.lineTo(x + Math.cos(bent) * reach, y + Math.sin(bent) * reach);
      }
    }
    ctx.stroke();
  }, { under: true });
}

/** Trait à deux teintes, cerné de sombre. @param {Ctx} ctx @param {number} cell @param {[number, number][]} points en cases @param {string} color @param {number} width en cases */
export function beam(ctx, cell, points, color, width) {
  for (const [ink, size] of /** @type {[string, number][]} */ ([['#1c120c', 1.5], [color, 1]])) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = cell * width * size;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x * cell, y * cell) : ctx.moveTo(x * cell, y * cell)));
    ctx.stroke();
  }
}

/** Disque plein. @param {Ctx} ctx @param {number} x @param {number} y @param {number} radius @param {string} color */
export function disc(ctx, x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, radius), 0, TAU);
  ctx.fill();
}

/**
 * Engin de siège vu de dessus, posé devant son servant le temps du tir : origine au centre de la pièce, tir vers +x.
 * @param {Shot} shot @param {(ctx: Ctx, age: number, cell: number) => void} draw @returns {Spot} bout de la pièce
 */
function engine({ scene, line }, draw) {
  const cell = scene.cellPx;
  const ahead = line.a.w * 0.5 + cell * 0.35;
  const x = line.a.x + line.ux * ahead;
  const y = line.a.y + line.uy * ahead;
  scene.effect(1900, (ctx, k, age) => {
    ctx.globalAlpha = Math.min(1, age / 70) * (1 - smooth((k - 0.8) / 0.2));
    ctx.translate(x, y);
    ctx.rotate(line.angle);
    ctx.lineCap = 'round';
    draw(ctx, age, cell);
  });
  return { x: x + line.ux * cell * 0.55, y: y + line.uy * cell * 0.55, w: cell };
}

/** Épieu de baliste, bien plus gros qu'un carreau. @param {Ctx} ctx @param {number} x @param {number} y @param {number} angle @param {number} cell */
function spear(ctx, x, y, angle, cell) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  beam(ctx, cell, [[-0.6, 0], [0.42, 0]], '#9a6a3e', 0.065);
  ctx.fillStyle = '#e8eef6';
  ctx.beginPath();
  ctx.moveTo(cell * 0.72, 0);
  ctx.lineTo(cell * 0.4, -cell * 0.12);
  ctx.lineTo(cell * 0.46, 0);
  ctx.lineTo(cell * 0.4, cell * 0.12);
  ctx.fill();
  ctx.fillStyle = '#c8402e';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-cell * 0.62, 0);
    ctx.lineTo(-cell * 0.7, side * cell * 0.13);
    ctx.lineTo(-cell * 0.42, side * cell * 0.13);
    ctx.lineTo(-cell * 0.32, 0);
    ctx.fill();
  }
  ctx.restore();
}

/** Rocher. @param {Ctx} ctx @param {number} x @param {number} y @param {number} radius @param {number} angle */
function rock(ctx, x, y, radius, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = '#77717f';
  ctx.strokeStyle = '#1f1b26';
  ctx.lineWidth = radius * 0.12;
  ctx.beginPath();
  for (let i = 0; i < 9; i++) {
    const r = radius * (0.82 + 0.25 * hash(i));
    ctx.lineTo(Math.cos(i * TAU / 9) * r, Math.sin(i * TAU / 9) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  disc(ctx, -radius * 0.25, -radius * 0.3, radius * 0.27, '#a8a2b0');
  ctx.restore();
}

/**
 * Deux tirs coup sur coup sur la même cible ; le second porte la blessure.
 * @param {Shot} shot @param {(from: Spot, to: Spot, index: number) => void} fire dans la scène du tir
 */
function twice(shot, fire) {
  const { scene, line, end } = shot;
  for (const i of [0, 1]) {
    const aside = (i - 0.5) * end.w * 0.34;
    const to = { x: end.x - line.uy * aside, y: end.y + line.ux * aside, w: end.w };
    scene.later(30 + i * 200, () => {
      kick(shot, 0.08);
      fire(muzzle(line), to, i);
    });
    scene.later(170 + i * 200, () => scene.burst(to.x, to.y, to.w, 9, ['#ffd86a', '#ff7a4a'], { angle: line.angle, spread: 2.2, speed: 2.6 }));
  }
}

/** Griffures croisées. @param {ArcaneScene} scene @param {Spot} spot @param {string} color */
export function clawing(scene, { x, y, w }, color) {
  scene.claw(x, y, w, color, 0.7);
  scene.later(110, () => scene.claw(x, y, w * 0.95, '#ffffff', 2.3));
}

/** Membre effilé tracé point par point. @param {Ctx} ctx @param {number} steps @param {(n: number) => [number, number]} at @param {[string, number][]} inks teinte et largeur @param {number} taper part perdue au bout */
function limb(ctx, steps, at, inks, taper) {
  ctx.lineCap = 'round';
  for (const [color, width] of inks) {
    ctx.strokeStyle = color;
    for (let i = 1; i <= steps; i++) {
      ctx.lineWidth = width * (1 - taper * i / steps);
      ctx.beginPath();
      ctx.moveTo(...at(i - 1));
      ctx.lineTo(...at(i));
      ctx.stroke();
    }
  }
}

/** Givre qui gagne le pion depuis le bord. @param {ArcaneScene} scene @param {Spot} spot */
function frost(scene, { x, y, w }) {
  scene.effect(1500, (ctx, k) => {
    const grown = easeOut(k * 3);
    const left = 1 - smooth((k - 0.7) / 0.3);
    scene.pen.veil(ctx, x, y, w * 0.55, '#5ac0f0', 0.5 * grown * left);
    ctx.globalAlpha = left;
    ctx.strokeStyle = '#e8fbff';
    ctx.lineWidth = scene.cellPx * 0.028;
    ctx.beginPath();
    for (let i = 0; i < 9; i++) {
      const angle = i * TAU / 9;
      const inner = w * (0.5 - 0.26 * grown * (0.6 + 0.6 * hash(i)));
      const middle = (w * 0.5 + inner) / 2;
      ctx.moveTo(x + Math.cos(angle) * w * 0.5, y + Math.sin(angle) * w * 0.5);
      ctx.lineTo(x + Math.cos(angle) * inner, y + Math.sin(angle) * inner);
      for (const side of [-0.22, 0.22]) {
        ctx.moveTo(x + Math.cos(angle) * middle, y + Math.sin(angle) * middle);
        ctx.lineTo(x + Math.cos(angle + side) * (middle - w * 0.07), y + Math.sin(angle + side) * (middle - w * 0.07));
      }
    }
    ctx.stroke();
  });
}

/** @type {Record<string, Arm>} */
const SHOTS = {
  sling: {
    impact: 400,
    push: 0.18,
    launch({ scene, line, end }) {
      const cell = scene.cellPx;
      const { a } = line;
      scene.effect(180, (ctx, k) => {
        ctx.translate(a.x + a.w * 0.2, a.y - a.w * 0.5);
        ctx.rotate(k * 20);
        ctx.strokeStyle = '#a8845a';
        ctx.lineWidth = cell * 0.03;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(cell * 0.36, 0);
        ctx.stroke();
        disc(ctx, cell * 0.38, 0, cell * 0.06, '#d8d4dc');
      });
      scene.shoot({ x: a.x + a.w * 0.2, y: a.y - a.w * 0.5 }, end, 230, '#d8d4dc', (ctx, x, y) => disc(ctx, x, y, cell * 0.075, '#d8d4dc'), { delay: 170, trail: 0.05, curve: -0.04 });
    },
    // La pierre ricoche.
    end({ scene, line, end }) {
      const cell = scene.cellPx;
      scene.burst(end.x, end.y, cell, 10, '#e8e0d0', { angle: line.angle + Math.PI, spread: 2, solid: true });
      const away = { x: end.x + (line.uy - line.ux) * cell * 0.7, y: end.y - (line.ux + line.uy) * cell * 0.7 };
      scene.shoot(end, away, 260, '#d8d4dc', (ctx, x, y, _angle, k) => { ctx.globalAlpha = 1 - k; disc(ctx, x, y, cell * 0.06, '#b8b4bc'); }, { trail: 0, curve: 0.3 });
    },
  },
  blowpipe: {
    impact: 380,
    push: 0.05,
    launch({ scene, line, end }) {
      const cell = scene.cellPx;
      const from = muzzle(line);
      scene.later(90, () => scene.cloud({ ...from, w: cell * 0.25 }, 4, '#ffffff', { alpha: 0.3, life: 400 }));
      scene.shoot(from, end, 270, '#c8ff9a', (ctx, x, y, angle) => {
        ctx.translate(x, y);
        ctx.rotate(angle);
        beam(ctx, cell, [[-0.12, 0], [0.12, 0]], '#e8d8b0', 0.022);
        ctx.fillStyle = '#d05a3a';
        ctx.beginPath();
        ctx.moveTo(-cell * 0.08, 0);
        ctx.lineTo(-cell * 0.2, -cell * 0.06);
        ctx.lineTo(-cell * 0.2, cell * 0.06);
        ctx.fill();
      }, { delay: 110, trail: 0.025 });
    },
    land({ scene, line: { b } }) {
      scene.rise(b, 5, '#c8ff9a', { height: 0.4 });
    },
  },
  scatter: {
    impact: 240,
    push: 0.32,
    launch(shot) {
      const { scene, line, end } = shot;
      const from = muzzle(line);
      const angle = Math.atan2(end.y - from.y, end.x - from.x);
      const distance = Math.hypot(end.x - from.x, end.y - from.y);
      scene.later(120, () => {
        kick(shot, 0.18);
        scene.quake(0.05, 200);
        puff(shot, 1.7);
        for (let i = 0; i < 13; i++) {
          const a = angle + (i - 6) * 0.05 + (hash(i) - 0.5) * 0.04;
          const reach = distance * (0.9 + 0.22 * hash(i * 3));
          const to = { x: from.x + Math.cos(a) * reach, y: from.y + Math.sin(a) * reach };
          bullet(scene, from, to, 120);
          scene.later(120, () => scene.burst(to.x, to.y, scene.cellPx * 0.5, 4, SPARKS));
        }
      });
    },
  },
  repeater: {
    impact: 370,
    push: 0.16,
    launch(shot) {
      const { scene } = shot;
      twice(shot, (from, to) => scene.shoot(from, to, 140, '#dfe6f0', (ctx, x, y, angle) => dart(ctx, x, y, angle, scene.cellPx * 0.7), { trail: 0.04 }));
    },
  },
  volley: {
    impact: 370,
    push: 0.2,
    launch(shot) {
      twice(shot, (from, to) => {
        puff(shot, 1);
        bullet(shot.scene, from, to, 130);
      });
    },
  },
  cannon: {
    impact: 380,
    push: 0.42,
    launch(shot) {
      const { scene, line, end } = shot;
      const fired = 240;
      const tip = engine(shot, (ctx, age, cell) => {
        if (age > fired) ctx.translate(-cell * 0.3 * Math.exp(-(age - fired) / 420), 0);
        for (const side of [-0.24, 0.24]) beam(ctx, cell, [[-0.26, side], [0.2, side]], '#4a3020', 0.1);
        beam(ctx, cell, [[-0.42, 0], [0.1, 0]], WOOD, 0.18);
        ctx.fillStyle = '#c89a4a';
        ctx.strokeStyle = '#3a2408';
        ctx.lineWidth = cell * 0.03;
        ctx.beginPath();
        ctx.moveTo(-cell * 0.36, -cell * 0.15);
        ctx.lineTo(cell * 0.52, -cell * 0.1);
        ctx.lineTo(cell * 0.52, cell * 0.1);
        ctx.lineTo(-cell * 0.36, cell * 0.15);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        plate(ctx, cell * 0.44, -cell * 0.13, cell * 0.09, cell * 0.26, cell * 0.02);
        ctx.stroke();
        if (age < fired) scene.pen.light(ctx, -cell * 0.28, 0, cell * 0.2, '#ffb040', 0.7 + 0.3 * Math.sin(age / 12));
      });
      const cell = scene.cellPx;
      const fuse = { x: tip.x - line.ux * cell * 0.83, y: tip.y - line.uy * cell * 0.83 };
      for (let i = 0; i < 5; i++) scene.later(i * 45, () => scene.burst(fuse.x, fuse.y, cell * 0.35, 4, ['#ffd86a', '#ff9a3a'], { speed: 1.6, life: 220 }));
      scene.later(fired, () => {
        scene.quake(0.12, 380);
        kick(shot, 0.08);
        scene.flash(tip.x, tip.y, cell * 1.3, '#ffb04a', 260);
        scene.burst(tip.x, tip.y, cell, 16, '#ffd86a', { angle: line.angle, spread: 0.8, speed: 5, life: 300 });
        scene.cloud({ x: tip.x, y: tip.y, w: cell * 1.1 }, 16, POWDER_SMOKE, { life: 1300 });
      });
      scene.shoot(tip, end, 135, '#ffb060', (ctx, x, y) => {
        disc(ctx, x, y, cell * 0.14, '#1a171d');
        disc(ctx, x - cell * 0.04, y - cell * 0.04, cell * 0.04, '#6a6472');
      }, { delay: fired + 5, trail: 0.14 });
    },
    end({ scene, end }) {
      const cell = scene.cellPx;
      cracks(scene, end, cell * 1.1);
      blast(scene, end.x, end.y, cell * 1.4, '#ff8a3a');
    },
  },
  ballista: {
    impact: 390,
    push: 0.4,
    launch(shot) {
      const { scene, end } = shot;
      const fired = 240;
      const tip = engine(shot, (ctx, age, cell) => {
        const drawn = age < fired ? smooth(age / 200) : 0;
        const shiver = age > fired ? Math.sin(age / 6) * Math.exp(-(age - fired) / 90) * 0.05 : 0;
        const armX = 0.14 - 0.12 * drawn;
        const armY = 0.62 - 0.08 * drawn;
        beam(ctx, cell, [[-0.55, 0], [0.45, 0]], WOOD, 0.13);
        for (const side of [-1, 1]) beam(ctx, cell, [[0.32, 0], [armX + shiver, side * armY]], WOOD, 0.08);
        ctx.strokeStyle = '#f0e6d0';
        ctx.lineWidth = cell * 0.024;
        ctx.beginPath();
        ctx.moveTo(armX * cell, -armY * cell);
        ctx.lineTo((0.12 - 0.52 * drawn + shiver) * cell, 0);
        ctx.lineTo(armX * cell, armY * cell);
        ctx.stroke();
        if (age < fired) spear(ctx, cell * (0.42 - 0.35 * drawn), 0, 0, cell);
      });
      scene.later(fired, () => {
        scene.quake(0.05, 180);
        scene.dust(shot.line.a.x, shot.line.a.y, shot.line.a.w * 0.8, 8);
      });
      scene.shoot(tip, end, 150, '#e8eef6', (ctx, x, y, angle) => spear(ctx, x, y, angle, scene.cellPx), { delay: fired, trail: 0.06 });
    },
    // L'épieu reste planté un instant, dans la cible ou dans le sol.
    end({ scene, line, end }) {
      const cell = scene.cellPx;
      scene.quake(0.08, 260);
      scene.ring(end.x, end.y, 0, cell * 0.8, '#fff0d0', 320);
      scene.effect(1500, (ctx, k, age) => {
        ctx.globalAlpha = 1 - smooth((k - 0.75) / 0.25);
        spear(ctx, end.x - line.ux * cell * 0.2, end.y - line.uy * cell * 0.2, line.angle + Math.sin(age / 12) * 0.08 * Math.exp(-age / 150), cell);
      });
    },
    land({ scene, line: { b, angle } }) {
      scene.burst(b.x, b.y, b.w, 20, ['#e0242e', '#a5121b'], { angle, spread: 0.9, speed: 3.6, gravity: 2, solid: true });
    },
  },
  catapult: {
    impact: 400,
    push: 0.3,
    launch(shot) {
      const { scene, end } = shot;
      const cell = scene.cellPx;
      const fired = 60;
      const tip = engine(shot, (ctx, age) => {
        const swung = easeOut((age - fired) / 90);
        const head = -0.55 + 1.05 * swung;
        for (const side of [-0.26, 0.26]) beam(ctx, cell, [[-0.55, side], [0.45, side]], WOOD, 0.1);
        beam(ctx, cell, [[0.2, -0.32], [0.2, 0.32]], WOOD, 0.1);
        beam(ctx, cell, [[0.2, 0], [head, 0]], WOOD, 0.09);
        disc(ctx, head * cell, 0, cell * 0.15, '#5a3a22');
        if (age < fired) rock(ctx, head * cell, 0, cell * 0.15, 0);
      });
      scene.later(110, () => scene.dust(shot.line.a.x, shot.line.a.y, shot.line.a.w * 0.8, 9));
      // Le rocher monte vers l'œil : il grossit, son ombre reste au sol.
      scene.effect(300, (ctx, k) => {
        const x = tip.x + (end.x - tip.x) * k;
        const y = tip.y + (end.y - tip.y) * k;
        const height = Math.sin(Math.PI * k);
        scene.pen.veil(ctx, x, y + cell * 0.1, cell * (0.34 - 0.1 * height), '#000000', 0.55 - 0.2 * height);
        rock(ctx, x, y - cell * 1.7 * height, cell * (0.2 + 0.24 * height), k * 6);
      }, { delay: 100 });
    },
    end({ scene, end }) {
      const cell = scene.cellPx;
      scene.quake(0.17, 520);
      cracks(scene, end, cell * 1.3);
      scene.dust(end.x, end.y, cell * 1.7, 26);
      scene.cloud({ x: end.x, y: end.y, w: cell * 1.1 }, 12, '#a89a86', { alpha: 0.4 });
      scene.burst(end.x, end.y, cell * 1.2, 24, ['#8d8794', '#5a5562', '#a8a2b0'], { speed: 3, gravity: 2.4, size: 0.09, life: 800, solid: true });
      scene.ring(end.x, end.y, cell * 0.2, cell * 1.3, '#d8c8a8', 440, 0.1);
    },
  },
  flamethrower: {
    impact: 340,
    push: 0.14,
    launch({ scene, attacker, line, end }) {
      const cell = scene.cellPx;
      const { x, y } = muzzle(line);
      const angle = Math.atan2(end.y - y, end.x - x);
      const reach = Math.max(line.distance, cell * 2);
      scene.recoil(attacker, { ux: -line.ux, uy: -line.uy }, 0.06, 500);
      for (let i = 0; i < 90; i++) {
        const a = angle + (hash(i * 3) - 0.5) * 0.5;
        const speed = reach * (1.2 + 1.4 * hash(i * 7));
        scene.grain({
          x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, drag: 1.5, delay: 60 + 640 * i / 90, life: 560 + 260 * hash(i),
          r0: cell * 0.07, r1: cell * 0.4, alpha: 0.7, color: ['#6aff3a', '#c8ff5a', '#2ab84a', '#ffd84a'][i % 4],
        });
      }
      scene.effect(800, (ctx, k, age) => scene.pen.light(ctx, x, y, cell * 0.6, '#6aff3a', Math.sin(Math.PI * k) * (0.8 + 0.2 * Math.sin(age / 15))), { delay: 40 });
    },
    // La malepierre continue de brûler en vert sur sa cible.
    land({ scene, line: { b } }) {
      scene.effect(1100, (ctx, k, age) => scene.pen.light(ctx, b.x, b.y, b.w * 0.8, '#4aff2a', 0.55 * (1 - k) * (0.8 + 0.2 * Math.sin(age / 30))));
      scene.rise(b, 22, '#8aff4a', { height: 1.1 });
    },
  },
  whip: {
    impact: 280,
    push: 0.12,
    launch({ scene, attacker, line, end }) {
      const cell = scene.cellPx;
      const { a } = line;
      const angle = Math.atan2(end.y - a.y, end.x - a.x);
      const length = Math.hypot(end.x - a.x, end.y - a.y);
      scene.motion(attacker, 'lunge', 460, { ux: line.ux, uy: line.uy, force: a.w * 0.12 });
      scene.effect(620, (ctx, k) => {
        const out = Math.sin(Math.PI * Math.min(1, k * 1.15));
        ctx.translate(a.x, a.y);
        ctx.rotate(angle);
        limb(ctx, 26, (n) => {
          const u = n / 26;
          return [length * u * out, Math.sin(u * 8 - k * 16) * cell * 0.42 * (1 - u * 0.5) * (1 - out * 0.8)];
        }, [['#1c0f08', cell * 0.075], ['#a8683a', cell * 0.042]], 0.75);
      });
    },
    // Le claquement.
    end({ scene, line, end }) {
      const x = end.x - line.ux * end.w * 0.25;
      const y = end.y - line.uy * end.w * 0.25;
      scene.flash(x, y, scene.cellPx * 0.45, '#fff0d0', 180);
      scene.ring(x, y, 0, scene.cellPx * 0.55, '#fff0d0', 260, 0.05);
    },
    land({ scene, line: { b } }) {
      scene.slash(b.x, b.y, b.w * 0.8, 0.2, '#ffb0a0', 260);
    },
  },
  claws: {
    impact: 210,
    close: true,
    push: 0.24,
    launch() {},
    end({ scene, end }) { clawing(scene, end, '#d8c8b0'); },
    land({ scene, line: { b } }) {
      scene.quake(0.06, 240);
      scene.burst(b.x, b.y, b.w, 16, ['#e0242e', '#a5121b'], { speed: 3.2, gravity: 2, solid: true });
    },
  },
  bite: {
    impact: 260,
    close: true,
    push: 0.2,
    launch({ scene, end: { x, y, w } }) {
      const cell = scene.cellPx;
      scene.effect(620, (ctx, k) => {
        const shut = easeOut(k / 0.42);
        const gap = w * (0.72 - 0.62 * shut);
        ctx.globalAlpha = Math.min(1, k * 8) * (1 - smooth((k - 0.65) / 0.35));
        ctx.fillStyle = '#f6eeda';
        ctx.strokeStyle = '#3a1218';
        ctx.lineWidth = cell * 0.02;
        for (const side of [-1, 1]) {
          for (let i = -3; i <= 3; i++) {
            const tx = x + i * w * 0.145;
            const ty = y + side * (gap - Math.abs(i) * w * 0.035);
            const length = w * (Math.abs(i) === 2 ? 0.34 : 0.22);
            ctx.beginPath();
            ctx.moveTo(tx - w * 0.07, ty);
            ctx.lineTo(tx, ty - side * length);
            ctx.lineTo(tx + w * 0.07, ty);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
        }
      });
    },
    land({ scene, line: { b } }) {
      scene.quake(0.05, 180);
      scene.burst(b.x, b.y, b.w, 18, ['#e0242e', '#a5121b'], { speed: 2.6, gravity: 2.2, solid: true });
    },
  },
  horns: {
    impact: 240,
    close: true,
    push: 0.3,
    launch({ scene, line, end }) {
      const cell = scene.cellPx;
      const { a, angle } = line;
      const reach = Math.max(0, line.distance - end.w * 0.5 - cell * 0.45);
      scene.dust(a.x - line.ux * a.w * 0.3, a.y + a.w * 0.3, a.w * 0.7, 9);
      scene.effect(620, (ctx, k, age) => {
        const x = Math.min(reach, a.w * 0.4) + Math.max(0, reach - a.w * 0.4) * smooth((age - 90) / 150);
        ctx.globalAlpha = Math.min(1, age / 80) * (1 - smooth((k - 0.7) / 0.3));
        ctx.translate(a.x, a.y);
        ctx.rotate(angle);
        for (const side of [-1, 1]) {
          limb(ctx, 6, (n) => [x + cell * 0.5 * n / 6, side * cell * (0.42 - 0.24 * (n / 6) ** 2)], [['#2a1c14', cell * 0.17], ['#efe2c4', cell * 0.11]], 0.85);
        }
      });
    },
    land({ scene, target, line: { b, angle } }) {
      scene.quake(0.11, 340);
      scene.flash(b.x, b.y, b.w * 0.8, '#fff0d0', 220);
      scene.burst(b.x, b.y, b.w, 16, ['#e0242e', '#a5121b'], { angle, spread: 1.6, speed: 3, gravity: 2, solid: true });
      scene.motion(target, 'tossed', 560);
      scene.later(540, () => scene.dust(b.x, b.y + b.w * 0.3, b.w * 0.8, 12));
    },
  },
  tail: {
    impact: 385,
    push: 0.28,
    launch({ scene, attacker, line, end }) {
      const cell = scene.cellPx;
      const { a } = line;
      const angle = Math.atan2(end.y - a.y, end.x - a.x);
      const length = Math.hypot(end.x - a.x, end.y - a.y);
      scene.recoil(attacker, { ux: -line.uy, uy: line.ux }, 0.08, 460);
      scene.effect(800, (ctx, k) => {
        const swing = angle + 1.35 - 2.3 * smooth(k * 1.15);
        ctx.globalAlpha = Math.min(1, k * 7) * (1 - smooth((k - 0.78) / 0.22));
        limb(ctx, 20, (n) => {
          const u = n / 20;
          const bent = swing + 0.55 * u * u * (1 - k);
          const r = length * (0.28 + 0.75 * u);
          return [a.x + Math.cos(bent) * r, a.y + Math.sin(bent) * r];
        }, [['#1c241a', cell * 0.34], ['#5f7a48', cell * 0.25], ['#93ad6a', cell * 0.08]], 0.82);
      });
    },
    land({ scene, target, line: { b } }) {
      scene.quake(0.06, 220);
      scene.ring(b.x, b.y, 0, b.w * 0.7, '#fff0d0', 300);
      scene.motion(target, 'stumble', 620);
      scene.later(200, () => scene.dust(b.x, b.y + b.w * 0.2, b.w, 14));
    },
  },
  chill: {
    impact: 390,
    push: 0.05,
    launch({ scene, line, end }) {
      const cell = scene.cellPx;
      const { a } = line;
      const angle = Math.atan2(end.y - a.y, end.x - a.x);
      const length = Math.max(cell * 0.3, Math.hypot(end.x - a.x, end.y - a.y) - cell * 0.42);
      scene.cloud({ x: a.x, y: a.y, w: a.w * 0.7 }, 8, '#7ac8e8', { alpha: 0.25 });
      scene.effect(1700, (ctx, k, age) => {
        const x = a.w * 0.3 + Math.max(0, length - a.w * 0.3) * smooth(age / 330);
        const grip = smooth((age - 330) / 200);
        ctx.globalAlpha = 0.85 * Math.min(1, age / 120) * (1 - smooth((k - 0.7) / 0.3));
        ctx.translate(a.x, a.y);
        ctx.rotate(angle);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        scene.pen.light(ctx, x + cell * 0.3, 0, cell * 0.8, FROST, 0.6);
        for (const [color, size] of /** @type {[string, number][]} */ ([['#1a5a78', 1.5], [FROST, 1], ['#ffffff', 0.35]])) {
          ctx.strokeStyle = color;
          ctx.lineWidth = cell * 0.2 * size;
          ctx.beginPath();
          ctx.moveTo(a.w * 0.3, 0);
          ctx.quadraticCurveTo((a.w * 0.3 + x) / 2, -cell * 0.12 * Math.sin(age / 120), x, 0);
          ctx.stroke();
          ctx.lineWidth = cell * 0.085 * size;
          ctx.beginPath();
          for (let i = -2; i <= 2; i++) {
            const q = i * 0.52;
            const r = cell * (0.54 - 0.06 * Math.abs(i));
            const fx = x + Math.cos(q) * r;
            const fy = Math.sin(q) * r;
            ctx.moveTo(x, Math.sin(q) * cell * 0.1);
            ctx.lineTo(fx, fy);
            ctx.lineTo(fx + cell * (0.24 - 0.06 * grip), fy - Math.sin(q) * cell * 0.36 * grip);
          }
          ctx.stroke();
        }
      });
    },
    land({ scene, line: { b } }) {
      scene.flash(b.x, b.y, b.w * 0.8, FROST);
      frost(scene, b);
      scene.rise(b, 16, '#d8f6ff', { height: 0.6 });
    },
  },
  engulf: {
    impact: 380,
    push: 0.05,
    // La masse s'étire sur la cible, puis revient ; la cible reste visible à l'intérieur.
    launch({ scene, line, end }) {
      const cell = scene.cellPx;
      const { a } = line;
      const angle = Math.atan2(end.y - a.y, end.x - a.x);
      const length = Math.hypot(end.x - a.x, end.y - a.y);
      scene.effect(2300, (ctx, k, age) => {
        const out = length * smooth(age / 380) * (1 - 0.75 * smooth((age - 560) / 500));
        const rx = a.w * 0.56 + out / 2;
        const ry = a.w * 0.56;
        ctx.globalAlpha = Math.min(1, age / 120) * (1 - smooth((k - 0.85) / 0.15));
        ctx.translate(a.x, a.y);
        ctx.rotate(angle);
        ctx.beginPath();
        for (let i = 0; i <= 40; i++) {
          const q = i * TAU / 40;
          const wobble = 1 + 0.06 * Math.sin(q * 3 + age / 170) + 0.04 * Math.sin(q * 5 - age / 120);
          ctx.lineTo(out / 2 + Math.cos(q) * rx * wobble, Math.sin(q) * ry * wobble);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(110,190,70,.48)';
        ctx.fill();
        ctx.strokeStyle = '#d8ffa0';
        ctx.lineWidth = cell * 0.045;
        ctx.stroke();
        for (let i = 0; i < 7; i++) {
          const u = (age / 1300 + hash(i)) % 1;
          disc(ctx, out / 2 + (hash(i * 3) - 0.5) * rx * 1.2, ry * (0.6 - 1.2 * u), cell * (0.03 + 0.04 * hash(i * 7)), 'rgba(230,255,190,.6)');
        }
      });
    },
    land({ scene, target, line: { a, b, ux, uy, distance } }) {
      scene.burst(b.x, b.y, b.w, 14, ['#8ad05a', '#d8ffa0'], { speed: 2, gravity: 2, solid: true });
      scene.motion(target, 'swallowed', 1900, { ux: -ux, uy: -uy, force: Math.max(0, distance - a.w * 0.35) });
    },
  },
};

/**
 * Trait de créature sans attaque (`fx.trait`, contrat §9.6). Aucun chiffre : les Blessures perdues ou regagnées arrivent par
 * leurs propres messages.
 * @param {ArcaneScene} scene @param {Actor} actor @param {{ actor: Actor }[]} victims @param {{ trait?: string }} op
 */
export function playTrait(scene, actor, victims, op) {
  const { x, y, w } = actor.spot;
  switch (op.trait) {
    case 'regeneration':
      scene.effect(1300, (ctx, k) => {
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#a8ff7a';
        for (let i = 0; i < 4; i++) {
          const open = clamp(1 - k * 1.4 + i * 0.1);
          const cx = x + (hash(i) - 0.5) * w * 0.6;
          const cy = y + (hash(i * 3) - 0.5) * w * 0.6;
          ctx.globalAlpha = open;
          ctx.lineWidth = w * 0.035 * open;
          ctx.beginPath();
          ctx.moveTo(cx - w * 0.17 * open, cy - w * 0.08 * open);
          ctx.lineTo(cx + w * 0.17 * open, cy + w * 0.08 * open);
          ctx.stroke();
        }
        scene.pen.light(ctx, x, y, w * 0.7, '#4ac43a', 0.5 * Math.sin(Math.PI * k));
      });
      scene.rise(actor.spot, 24, '#8aff5a', { height: 0.5 });
      break;
    case 'corrosive':
      scene.burst(x, y, w, 12, ['#c8f03a', '#7ab81a'], { solid: true, speed: 2 });
      for (const victim of victims) {
        const { x: vx, y: vy, w: vw } = victim.actor.spot;
        const angle = Math.atan2(vy - y, vx - x);
        scene.within(scene.placeOf(actor, victim.actor), () => {
          scene.burst(x, y, w, 26, ['#c8f03a', '#7ab81a', '#eaff8a'], { angle, spread: 1.2, speed: 4, solid: true, size: 0.07 });
          scene.later(180, () => {
            scene.cloud({ x: vx, y: vy, w: vw }, 12, '#c8e08a', { alpha: 0.35, rise: 0.6 });
            scene.recoil(victim.actor, { ux: Math.cos(angle), uy: Math.sin(angle) }, 0.12, 380);
            scene.rise({ x: vx, y: vy, w: vw }, 14, '#c8f03a', { height: 0.6 });
          });
        });
      }
      break;
    // Les crocs percent, puis le venin verdit la cible.
    case 'venom':
      for (const victim of victims) {
        const spot = victim.actor.spot;
        scene.within(scene.placeOf(actor, victim.actor), () => {
          clawing(scene, { ...spot, w: spot.w * 0.8 }, '#d8f0a0');
          scene.recoil(victim.actor, { ux: (Math.sign(spot.x - x) || 1), uy: 0 }, 0.1, 380);
          scene.later(300, () => {
            scene.effect(1300, (ctx, k) => scene.pen.veil(ctx, spot.x, spot.y, spot.w * 0.55, '#5da82a', 0.5 * Math.sin(Math.PI * k)));
            scene.cloud({ ...spot, w: spot.w * 0.7 }, 9, '#5da82a', { alpha: 0.4 });
            scene.rise(spot, 14, '#9be04a', { height: 0.6 });
          });
        });
      }
      break;
    // Des filets de sang quittent la proie pour le vampire ; sans proie connue, ils se rassemblent autour de lui.
    case 'drain':
      if (!victims.length) scene.gather(actor.spot, 26, '#ff3a4a', 700);
      for (const victim of victims) {
        const from = victim.actor.spot;
        scene.within(scene.placeOf(actor, victim.actor), () => {
          scene.effect(1300, (ctx, k) => scene.pen.veil(ctx, from.x, from.y, from.w * 0.52, '#c8c0d0', 0.45 * Math.sin(Math.PI * k)));
          scene.effect(1500, (ctx, _k, age) => {
            for (let i = 0; i < 34; i++) {
              const k = (age - i * 26) / (420 + 200 * hash(i * 3));
              if (k <= 0 || k >= 1) continue;
              const side = (hash(i) - 0.5) * scene.cellPx * 1.1 * Math.sin(Math.PI * k);
              const d = Math.hypot(x - from.x, y - from.y) || 1;
              ctx.globalAlpha = Math.sin(Math.PI * k) ** 0.5;
              disc(ctx, from.x + (x - from.x) * k - (y - from.y) / d * side, from.y + (y - from.y) * k + (x - from.x) / d * side,
                scene.cellPx * (0.035 + 0.03 * hash(i * 7)), i % 3 ? '#e0242e' : '#ff6a6a');
            }
          });
        });
      }
      scene.later(900, () => {
        scene.flash(x, y, w * 0.9, '#ff5a6a');
        scene.rise(actor.spot, 16, '#ff5a6a', { height: 0.7 });
      });
      break;
    // Le pion part et ses deux moitiés arrivent par la liaison : ici, le corps qui se déchire à sa place.
    case 'split':
      scene.recoil(actor, { ux: 1, uy: 0 }, 0.08, 400);
      scene.effect(700, (ctx, k) => {
        for (const side of [-1, 1]) scene.pen.light(ctx, x + side * w * 0.7 * easeOut(k), y, w * 0.6, side < 0 ? '#ff7ac8' : '#7ab8ff', 1 - k * k);
      });
      scene.flash(x, y, w * 1.2, '#ff7ac8');
      scene.burst(x, y, w, 34, ['#ff7ac8', '#7ab8ff'], { speed: 3 });
      break;
    case 'phoenix':
      scene.effect(900, (ctx, k, age) => {
        const alpha = Math.min(1, k * 6) * (1 - smooth((k - 0.6) / 0.4));
        scene.pen.light(ctx, x, y, w * 1.3, '#ff6a1f', 0.55 * alpha);
        scene.pen.flame(ctx, x, y, w * 1.1, alpha, age, 0);
      });
      scene.later(400, () => {
        scene.quake(0.08, 400);
        scene.flash(x, y, w * 1.7, '#ff9a2a', 700);
        scene.rise(actor.spot, 40, '#ffb03a', { height: 2 });
        wings(scene, actor.spot);
      });
      break;
    default:
  }
}

// ── Actions sans coup porté (`fx.action`, contrat §9.9) ────────────────────────────────────────

/** Cases dessinées au plus dans une jauge de recharge ; un total plus grand se montre à l'échelle. */
const GAUGE_MAX = 24;
/** Côté protégé par le pavois, vers l'extérieur du pion. @type {Record<string, [number, number]>} */
const FACINGS = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };

/** Rectangle aux coins ronds. @param {Ctx} ctx @param {number} x @param {number} y @param {number} width @param {number} height @param {number} radius */
export function plate(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

/**
 * Test de recharge : une case par DR demandé, celles que ce Test gagne tombent une à une. Prête, l'arme s'illumine ; ratée, la jauge
 * tremble sans bouger.
 * @param {ArcaneScene} scene @param {Actor} actor @param {{ before: number, gain: number, total: number }} progress
 */
function reload(scene, actor, progress) {
  const { x, y, w } = actor.spot;
  const cell = scene.cellPx;
  const scale = Math.min(1, GAUGE_MAX / progress.total);
  const total = Math.round(progress.total * scale);
  const ready = progress.before + progress.gain >= progress.total;
  const reached = ready ? total : Math.min(total - 1, Math.round((progress.before + progress.gain) * scale));
  const before = Math.min(reached, Math.round(progress.before * scale));
  const gain = progress.gain;
  if (scene.layer.reduced) {
    scene.label(actor, `${progress.before + gain}/${progress.total}`, ready ? '#ffd86a' : '#e0d6e6');
    return;
  }
  const top = y - w * 0.84;
  const step = Math.min(cell * 0.27, cell * 1.75 / total);
  const left = x - step * total / 2;
  const pace = Math.min(330, 1300 / Math.max(1, reached - before));
  const fallsAt = (/** @type {number} */ i) => 300 + (i - before) * pace;
  const done = fallsAt(reached) + 60;
  scene.effect(Math.max(2200, done + 1300), (ctx, k, age) => {
    const alpha = Math.min(1, age / 200) * (1 - smooth((k - 0.88) / 0.12));
    const lit = ready && age > done;
    if (!gain && age > 300) ctx.translate(Math.sin(age / 22) * cell * 0.05 * Math.exp(-(age - 300) / 160), 0);
    ctx.globalAlpha = alpha * 0.88;
    ctx.fillStyle = '#17101c';
    ctx.strokeStyle = lit ? '#ffe2a0' : gain ? '#a89cb0' : '#c86a5a';
    ctx.lineWidth = cell * 0.028;
    plate(ctx, left - cell * 0.09, top - cell * 0.17, step * total + cell * 0.18, cell * 0.34, cell * 0.09);
    ctx.fill();
    ctx.stroke();
    ctx.globalAlpha = alpha;
    const width = step * 0.8;
    const height = cell * 0.2;
    for (let i = 0; i < total; i++) {
      const fresh = i >= before && i < reached;
      const grown = i < before ? 1 : fresh ? overshoot((age - fallsAt(i)) / 260) : 0;
      const middle = left + step * (i + 0.5);
      ctx.fillStyle = '#3a2c42';
      plate(ctx, middle - width / 2, top - height / 2, width, height, cell * 0.03);
      ctx.fill();
      if (grown <= 0) continue;
      const fall = (1 - Math.min(1, grown)) * cell * 0.45;
      ctx.fillStyle = lit ? '#ffd86a' : fresh ? '#f0b04a' : '#a87434';
      plate(ctx, middle - width * grown / 2, top - fall - height * grown / 2, width * grown, height * grown, cell * 0.03);
      ctx.fill();
      if (fresh) scene.pen.light(ctx, middle, top, cell * 0.3, '#ffc46a', 1 - clamp((age - fallsAt(i) - 150) / 500));
    }
  });
  if (!gain) {
    scene.later(300, () => scene.cloud({ x: x + w * 0.35, y, w: cell * 0.3 }, 4, '#8a8494', { alpha: 0.3, life: 700 }));
    return;
  }
  // La manivelle tourne tant que la jauge se remplit.
  scene.effect(done, (ctx, k, age) => {
    ctx.globalAlpha = Math.min(1, age / 200) * (1 - smooth((k - 0.9) / 0.1));
    ctx.translate(x + w * 0.42, y + w * 0.3);
    ctx.rotate(Math.sin(age / 130) * 0.7);
    ctx.lineCap = 'round';
    beam(ctx, cell, [[0, 0], [0, -0.34], [0.15, -0.34]], '#c89a5a', 0.07);
  });
  if (!ready) return;
  scene.later(done, () => {
    scene.ring(x, top, cell * 0.1, cell * 1.1, '#ffe2a0', 420);
    scene.burst(x, top, cell, 20, ['#ffd86a', '#ffffff'], { speed: 1.9 });
    scene.motion(actor, 'land', 320);
  });
}

/** Un réticule cherche la cible, puis se verrouille. @param {ArcaneScene} scene @param {Spot} spot */
function reticle(scene, { x, y, w }) {
  scene.effect(1800, (ctx, k) => {
    const locked = smooth(k * 2.6);
    const radius = w * (1.7 - 1.08 * locked);
    ctx.translate(x + Math.sin(k * 15) * w * 0.3 * (1 - locked), y + Math.cos(k * 12) * w * 0.24 * (1 - locked));
    ctx.globalAlpha = Math.min(1, k * 6) * (1 - smooth((k - 0.8) / 0.2));
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = locked > 0.98 ? '#ff4a3a' : '#ffb0a0';
    ctx.lineWidth = scene.cellPx * 0.04;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = i * TAU / 4 + 0.785 * (1 - locked);
      ctx.moveTo(Math.cos(a + 0.25) * radius, Math.sin(a + 0.25) * radius);
      ctx.arc(0, 0, radius, a + 0.25, a + 1.32);
      ctx.moveTo(Math.cos(a) * radius * 0.72, Math.sin(a) * radius * 0.72);
      ctx.lineTo(Math.cos(a) * radius * 1.15, Math.sin(a) * radius * 1.15);
    }
    ctx.stroke();
    scene.pen.light(ctx, 0, 0, w * 0.14, '#ff3a2a', locked);
  });
}

/** Un muret se dresse, le pion se baisse derrière. @param {ArcaneScene} scene @param {Actor} actor */
function shelter(scene, actor) {
  const { x, y, w } = actor.spot;
  const wall = x - w * 0.72;
  scene.motion(actor, 'crouch', 2000);
  scene.later(120, () => scene.dust(wall, y + w * 0.4, w * 0.7, 12));
  scene.effect(2000, (ctx, k, age) => {
    ctx.globalAlpha = 1 - smooth((k - 0.85) / 0.15);
    ctx.strokeStyle = '#25202c';
    ctx.lineWidth = w * 0.02;
    for (let i = 0; i < 10; i++) {
      const grown = overshoot(age / 330 - i * 0.12);
      if (grown <= 0) continue;
      const half = w * 0.1 * grown;
      ctx.fillStyle = ['#8d8794', '#77717f', '#9b95a2'][i % 3];
      plate(ctx, wall + (i % 2 ? -1 : 1) * w * 0.09 - half, y + w * 0.5 - Math.floor(i / 2) * w * 0.21 - half, half * 2, half * 1.9, w * 0.03);
      ctx.fill();
      ctx.stroke();
    }
  });
}

/** Le pavois tombe et se plante, du côté qu'il protège. @param {ArcaneScene} scene @param {Actor} actor @param {unknown} facing */
function plantPavise(scene, actor, facing) {
  const { x, y, w } = actor.spot;
  const [ux, uy] = (typeof facing === 'string' && Object.hasOwn(FACINGS, facing) ? FACINGS[facing] : null) ?? FACINGS.west;
  const px = x + ux * w * 0.66;
  const py = y + uy * w * 0.66;
  scene.effect(2000, (ctx, k, age) => {
    const fallen = clamp((age - 80) / 220);
    ctx.globalAlpha = Math.min(1, age / 140) * (1 - smooth((k - 0.86) / 0.14));
    ctx.translate(px, py - w * 0.8 * (1 - fallen * fallen));
    ctx.rotate(age > 300 ? Math.sin(age / 18) * 0.06 * Math.exp(-(age - 300) / 130) : 0);
    // De face au nord et au sud, de profil sur les côtés.
    const half = w * (uy ? 0.4 : 0.24);
    const tall = w * (uy ? 0.34 : 0.52);
    ctx.fillStyle = '#7a2a2e';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-half, -tall * 0.8);
    ctx.quadraticCurveTo(0, -tall * 1.15, half, -tall * 0.8);
    ctx.lineTo(half * 0.92, tall * 0.9);
    ctx.lineTo(-half * 0.92, tall * 0.9);
    ctx.closePath();
    ctx.fill();
    for (const [ink, size] of /** @type {[string, number][]} */ ([['#1c1014', 0.07], ['#c9a24a', 0.035]])) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = w * size;
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(28,16,20,.55)';
    ctx.lineWidth = w * 0.018;
    ctx.beginPath();
    for (const side of [-0.34, 0.34]) {
      ctx.moveTo(side * half, -tall * 0.88);
      ctx.lineTo(side * half, tall * 0.86);
    }
    ctx.stroke();
    disc(ctx, 0, 0, w * 0.09, '#1c1014');
    disc(ctx, 0, 0, w * 0.065, '#b9b4bc');
  });
  scene.later(300, () => {
    scene.dust(px, py + w * 0.35, w * 0.8, 14);
    scene.quake(0.04, 160);
  });
}

/** Arcs de vitesse d'un côté du pion. @param {Ctx} ctx @param {Spot} spot @param {number} angle @param {number} alpha @param {number} width */
function guardArcs(ctx, { x, y, w }, angle, alpha, width) {
  ctx.strokeStyle = '#a8f0ff';
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const half = 0.75 - i * 0.13;
    ctx.globalAlpha = alpha * (1 - i * 0.25);
    ctx.lineWidth = width * (1 - i * 0.2);
    ctx.beginPath();
    ctx.arc(x, y, w * (0.64 + i * 0.12), angle - half, angle + half);
    ctx.stroke();
  }
}

/** Le pion pare et se couvre face à l'ennemi, sans quitter sa case : c'est le MJ qui le déplace. @param {ArcaneScene} scene @param {Actor} actor @param {Actor|undefined} foe */
function breakAway(scene, actor, foe) {
  const { x, y, w } = actor.spot;
  const angle = foe ? Math.atan2(foe.spot.y - y, foe.spot.x - x) : 0;
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  scene.later(120, () => {
    const at = { x: x + ux * w * 0.55, y: y + uy * w * 0.55 };
    scene.flash(at.x, at.y, w * 0.5, '#fff0c0', 220);
    scene.burst(at.x, at.y, w * 0.8, 16, ['#ffd86a', '#ffffff'], { speed: 2.8, life: 320 });
    // Pas un recul de coup reçu : personne n'est blessé.
    scene.motion(actor, 'drawn', 760, { ux: -ux * 0.3, uy: -uy * 0.3 });
  });
  scene.effect(1300, (ctx, k) => guardArcs(ctx, actor.spot, angle, Math.min(1, k * 8) * (1 - smooth((k - 0.6) / 0.4)), scene.cellPx * 0.06), { delay: 160 });
  scene.later(640, () => scene.dust(x, y + w * 0.35, w * 0.7, 9));
}

/** Une ombre rouge grandit derrière l'intimidateur ; ceux qui cèdent se tassent. @param {ArcaneScene} scene @param {Actor} actor @param {{ actor: Actor }[]} victims */
function loom(scene, actor, victims) {
  const { x, y, w } = actor.spot;
  if (!scene.layer.reduced) {
    const shade = scene.paint({ ...actor.token, hp: null, markers: [], elevation: 0, copyNumber: null }, false);
    scene.effect(1700, (ctx, k, age) => {
      const alpha = smooth(age / 380) * (1 - smooth((k - 0.7) / 0.3));
      const size = shade.side * (1 + 0.75 * alpha);
      scene.pen.light(ctx, x, y - w * 0.15, w * 1.35, '#ff3a2a', 0.75 * alpha);
      ctx.globalAlpha = 0.45 * alpha;
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(shade.canvas, x - size / 2, y - w * 0.3 * alpha - size / 2, size, size);
    }, { under: true });
  }
  scene.motion(actor, 'loom', 1500);
  const towards = victims.length ? victims.map((v) => Math.atan2(v.actor.spot.y - y, v.actor.spot.x - x)) : [0, TAU / 3, 2 * TAU / 3];
  for (let i = 0; i < 3; i++) {
    scene.effect(520, (ctx, k) => {
      ctx.globalAlpha = (1 - k) * 0.9;
      ctx.strokeStyle = i % 2 ? '#ffb08a' : '#ff4a3a';
      ctx.lineCap = 'round';
      ctx.lineWidth = scene.cellPx * 0.08 * (1 - k * 0.5);
      for (const angle of towards) {
        ctx.beginPath();
        ctx.arc(x, y, w * (0.55 + 0.7 * k), angle - 0.6, angle + 0.6);
        ctx.stroke();
      }
    }, { delay: 300 + i * 170 });
  }
  for (const victim of victims) {
    const dx = victim.actor.spot.x - x;
    const dy = victim.actor.spot.y - y;
    const d = Math.hypot(dx, dy) || 1;
    scene.within(scene.placeOf(actor, victim.actor), () => scene.later(520, () => {
      scene.quake(0.05, 420);
      scene.motion(victim.actor, 'cower', 1100, { ux: dx / d, uy: dy / d });
    }));
  }
}

/**
 * Action sans coup porté (contrat §9.9). Aucun pion ne se déplace : le MJ le fait à la main.
 * @param {ArcaneScene} scene @param {Actor} actor @param {{ actor: Actor }[]} victims
 * @param {{ action?: string, facing?: unknown, progress?: { before: number, gain: number, total: number } }} op
 */
export function playAction(scene, actor, victims, op) {
  const { x, y, w } = actor.spot;
  switch (op.action) {
    case 'aim':
      for (const victim of victims) scene.within(scene.placeOf(actor, victim.actor), () => reticle(scene, victim.actor.spot));
      break;
    case 'reload':
      if (op.progress) reload(scene, actor, op.progress);
      break;
    case 'cover': shelter(scene, actor); break;
    case 'pavise': plantPavise(scene, actor, op.facing); break;
    case 'guard':
      scene.motion(actor, 'sway', 1500);
      scene.effect(1600, (ctx, k) => {
        for (const angle of [0, Math.PI]) guardArcs(ctx, actor.spot, angle, Math.sin(Math.PI * k), scene.cellPx * 0.045);
      });
      break;
    case 'disengage': {
      const foe = victims[0]?.actor;
      if (foe) scene.within(scene.placeOf(actor, foe), () => breakAway(scene, actor, foe));
      else breakAway(scene, actor, undefined);
      break;
    }
    case 'flee':
      scene.motion(actor, 'cower', 900);
      scene.burst(x, y - w * 0.35, w * 0.8, 12, ['#a8e0ff', '#e0f4ff'], { angle: -Math.PI / 2, spread: 2.6, speed: 2.6, gravity: 2.5, life: 800, size: 0.1, solid: true });
      for (let i = 0; i < 5; i++) {
        scene.later(180 + i * 130, () => {
          const side = i % 2 ? -1 : 1;
          scene.dust(x + side * w * 0.3, y + w * 0.38, w * 0.7, 7);
          scene.cloud({ x: x + side * w * 0.35, y: y + w * 0.3, w: w * 0.4 }, 2, '#8a8494', { alpha: 0.3, life: 700 });
        });
      }
      break;
    case 'intimidate': loom(scene, actor, victims); break;
    default:
  }
}

/** Deux ailes de feu qui s'ouvrent. @param {ArcaneScene} scene @param {Spot} spot */
function wings(scene, { x, y, w }) {
  scene.effect(1300, (ctx, k) => {
    const open = easeOut(k * 2.5);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.6 * (1 - smooth((k - 0.5) / 0.5));
    ctx.translate(x, y);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const length = w * (1.75 - i * 0.18) * open;
        ctx.save();
        ctx.scale(side, 1);
        ctx.rotate(-1.15 + i * 0.25 + (1 - open));
        const fire = ctx.createLinearGradient(0, 0, length, 0);
        fire.addColorStop(0, '#fff0b0');
        fire.addColorStop(0.5, '#ff8a1f');
        fire.addColorStop(1, '#ff2a1000');
        ctx.fillStyle = fire;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(length * 0.5, -w * 0.2, length, 0);
        ctx.quadraticCurveTo(length * 0.5, w * 0.12, 0, 0);
        ctx.fill();
        ctx.restore();
      }
    }
  }, { under: true });
}

/** Démon renvoyé : une faille s'ouvre sous lui et se referme (mort `banished`). @param {ArcaneScene} scene @param {Spot} spot */
export function rift(scene, { x, y, w }) {
  scene.effect(1500, (ctx, k) => {
    const open = Math.sin(Math.PI * Math.min(1, k * 1.05));
    const half = w * 1.05 * open;
    ctx.translate(x, y);
    ctx.rotate(0.25);
    scene.pen.light(ctx, 0, 0, w * 0.9 * open, '#c03aff', 0.9, half * 1.3);
    ctx.fillStyle = '#0a0210';
    ctx.strokeStyle = '#f0a8ff';
    ctx.lineWidth = w * 0.03;
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const u = (i <= 20 ? i : 40 - i) / 10 - 1;
      const side = i <= 20 ? 1 : -1;
      ctx.lineTo(side * (1 - u * u) * w * 0.36 * open + (hash(i) - 0.5) * w * 0.1, u * half);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }, { under: true });
  scene.gather({ x, y, w }, 30, '#e07aff', 900);
  scene.later(1100, () => {
    scene.flash(x, y, w * 0.8, '#e07aff');
    scene.burst(x, y, w, 20, ['#e07aff', '#7a2ab0'], { speed: 2 });
  });
}

/** @type {Record<string, Arm>} */
const ARMS = {
  ...NATURAL,
  ...SHOTS,
  arrow: {
    impact: 380,
    launch(shot) {
      const { scene, line, end } = shot;
      kick(shot, 0.05);
      scene.shoot(line.a, end, 260, '#dfe6f0', (ctx, x, y, angle) => dart(ctx, x, y, angle, scene.cellPx), { delay: 120, trail: 0.05 });
    },
    land({ scene, line }) {
      const { b, ux, uy, angle } = line;
      scene.burst(b.x, b.y, b.w, 10, '#ffe2a0', { angle, spread: 2 });
      // Le trait planté vibre, puis s'efface.
      scene.effect(1300, (ctx, k, age) => {
        ctx.globalAlpha = 1 - smooth((k - 0.7) / 0.3);
        dart(ctx, b.x - ux * b.w * 0.3, b.y - uy * b.w * 0.3, angle + Math.sin(age / 18) * 0.12 * Math.exp(-age / 160), scene.cellPx);
      });
    },
  },
  powder: {
    impact: 170,
    push: 0.28,
    launch(shot) {
      const { scene, line, end } = shot;
      const cell = scene.cellPx;
      const x = line.a.x + line.ux * line.a.w * 0.55;
      const y = line.a.y + line.uy * line.a.w * 0.55;
      scene.later(150, () => {
        kick(shot, 0.14);
        scene.flash(x, y, cell * 0.8, '#ffcf6a', 220);
        scene.burst(x, y, cell, 18, '#ffd86a', { angle: line.angle, spread: 0.7, speed: 4, life: 300 });
        for (let i = 0; i < 12; i++) {
          const ahead = 0.4 + 1.6 * hash(i);
          const aside = (hash(i * 3) - 0.5) * 0.6;
          scene.grain({
            x, y, vx: cell * (ahead * line.ux - aside * line.uy), vy: cell * (ahead * line.uy + aside * line.ux), drag: 2.5,
            life: 1000 + 500 * hash(i * 7), r0: cell * 0.12, r1: cell * 0.42, alpha: 0.45, color: '#b9b4b8', add: false,
          });
        }
        scene.effect(150, (ctx, k) => {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 1 - k;
          ctx.strokeStyle = '#fff0c0';
          ctx.lineWidth = cell * 0.04;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(end.x, end.y);
          ctx.stroke();
        });
      });
    },
    land({ scene, line }) {
      scene.burst(line.b.x, line.b.y, line.b.w, 18, ['#ffd86a', '#ff7a4a'], { angle: line.angle, spread: 2 });
      scene.quake(0.06, 220);
    },
  },
  thrown: {
    impact: 400,
    push: 0.22,
    launch(shot) {
      const { scene, line, end } = shot;
      toss(shot);
      scene.shoot(line.a, end, 320, '#ff9a8a', (ctx, x, y, _angle, k) => {
        ctx.translate(x, y);
        ctx.rotate(k * 22);
        axe(ctx, scene.cellPx);
      }, { delay: 80, trail: 0.09, curve: -0.12 });
    },
    land({ scene, line: { b } }) {
      scene.slash(b.x, b.y, b.w * 1.1, 0.4, '#ffd0c8', 300);
      scene.burst(b.x, b.y, b.w, 14, SPARKS);
    },
  },
  bomb: {
    impact: 400,
    push: 0.3,
    launch(shot) {
      const { scene, line, end } = shot;
      const cell = scene.cellPx;
      toss(shot);
      scene.shoot(line.a, end, 340, '#ffb060', (ctx, x, y, _angle, k) => {
        const hop = Math.abs(Math.sin(k * 7)) * cell * 0.5 * (1 - k);
        scene.pen.veil(ctx, x, y + cell * 0.1, cell * 0.2, '#000000', 0.6);
        ctx.fillStyle = '#23202a';
        ctx.beginPath();
        ctx.arc(x, y - hop, cell * 0.14, 0, TAU);
        ctx.fill();
        scene.pen.light(ctx, x + cell * 0.1, y - hop - cell * 0.12, cell * 0.16, '#ffcf5a', 0.6 + 0.4 * Math.sin(k * 90));
      }, { delay: 60, trail: 0 });
    },
    // L'engin éclate où qu'il tombe, cible touchée ou non.
    end: ({ scene, end }) => blast(scene, end.x, end.y, scene.cellPx * 1.9, '#ff7a2a'),
  },
  net: {
    impact: 400,
    push: 0.1,
    launch(shot) {
      const { scene, line, end } = shot;
      toss(shot);
      scene.shoot(line.a, end, 340, '#cdb27c', (ctx, x, y, _angle, k) => {
        ctx.translate(x, y);
        ctx.rotate(k * 4);
        mesh(ctx, scene.cellPx * (0.12 + 0.55 * k), scene.cellPx);
      }, { delay: 60, trail: 0 });
    },
    // L'état Empêtré, s'il vient, pose ses propres cordes : ici, le filet se resserre puis s'efface.
    land({ scene, line: { b } }) {
      scene.effect(700, (ctx, k) => {
        ctx.globalAlpha = 1 - k;
        ctx.translate(b.x, b.y);
        mesh(ctx, b.w * (0.67 - 0.12 * easeOut(k * 2)), scene.cellPx);
      });
    },
  },
  brawl: {
    impact: 200,
    close: true,
    launch({ scene, attacker, target, line }) {
      const { a, b, ux, uy } = line;
      const x = (a.x + b.x) / 2;
      const y = (a.y + b.y) / 2;
      scene.motion(attacker, 'grapple', 1500, { ux, uy });
      scene.motion(target, 'grapple', 1500, { ux: -ux, uy: -uy });
      for (let i = 0; i < 6; i++) {
        scene.later(120 + i * 200, () => {
          scene.dust(x, y, a.w * 0.8, 10);
          scene.burst(x + (hash(i) - 0.5) * a.w, y + (hash(i * 3) - 0.5) * a.w, a.w, 6, '#ffe25a', { speed: 1.6 });
        });
      }
    },
  },
};

/** @param {unknown} weapon @returns {Arm|null} */
export const armOf = (weapon) => (typeof weapon === 'string' && Object.hasOwn(ARMS, weapon) ? ARMS[weapon] : null);

/** Fin du projectile : la cible, ou à côté d'elle quand le coup manque. @param {Line} line @param {string} outcome @returns {Spot} */
export function endOf({ b, ux, uy }, outcome) {
  return outcome === 'miss' ? { x: b.x - uy * b.w * 0.62, y: b.y + ux * b.w * 0.62, w: b.w } : b;
}

/** Course finale d'une charge : poussière et traits derrière l'attaquant. @param {Shot} shot */
export function chargeIn({ scene, line }) {
  const { a, ux, uy, angle } = line;
  for (let i = 0; i < 3; i++) scene.later(i * 60, () => scene.dust(a.x + ux * a.w * 0.2 * i, a.y + uy * a.w * 0.2 * i + a.w * 0.25, a.w, 10));
  scene.effect(320, (ctx, k) => {
    ctx.translate(a.x, a.y);
    ctx.rotate(angle);
    ctx.globalAlpha = 0.6 * (1 - k);
    ctx.fillStyle = '#cfe0ff';
    for (const j of [-1, 0, 1]) ctx.fillRect(-a.w * (0.8 + k), j * a.w * 0.25, a.w * 0.8, scene.cellPx * 0.03);
  });
}

/** Choc d'une charge qui porte. @param {Shot} shot */
export function chargeHit({ scene, target, line }) {
  const { b, ux, uy, angle } = line;
  scene.ring(b.x - ux * b.w * 0.3, b.y - uy * b.w * 0.3, 0, b.w * 1.6, '#ff8a7a', 520, 0.14);
  scene.recoil(target, line, 0.42, 520);
  scene.quake(0.12, 340);
  scene.burst(b.x, b.y, b.w, 26, SPARKS, { angle, spread: 1.8, speed: 4 });
}

/** Grand cercle de lame autour de l'attaquant. @param {ArcaneScene} scene @param {Actor} attacker */
export function sweep(scene, attacker) {
  const { x, y, w } = attacker.spot;
  scene.motion(attacker, 'spin', 520);
  scene.effect(620, (ctx, k) => {
    const radius = w * 1.35;
    ctx.translate(x, y);
    ctx.rotate(-0.6 + easeOut(k) * TAU);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 1 - k * k;
    ctx.fillStyle = '#ff8a7a';
    ctx.beginPath();
    ctx.arc(0, 0, radius, -2.4, 0);
    ctx.arc(w * 0.06, 0, radius * 0.78, 0, -2.2, true);
    ctx.fill();
  });
}

/** L'attaquant trébuche et son arme lui échappe. @param {ArcaneScene} scene @param {Actor} attacker */
function fumble(scene, attacker) {
  const { x, y, w } = attacker.spot;
  scene.motion(attacker, 'stumble', 800);
  scene.effect(1500, (ctx, k) => {
    const m = easeOut(k * 1.8);
    ctx.globalAlpha = 1 - smooth((k - 0.75) / 0.25);
    ctx.translate(x - w * 1.2 * m, y + w * 0.5 * m - Math.sin(Math.PI * m) * w * 0.7);
    ctx.rotate(-m * 14);
    axe(ctx, scene.cellPx);
  });
  scene.later(200, () => scene.label(attacker, 'Maladresse', '#ff9a8a', 1.1));
  scene.later(700, () => scene.dust(x - w * 1.2, y + w * 0.5, w * 0.5, 8));
}

/** L'arme à poudre éclate dans les mains du tireur. @param {ArcaneScene} scene @param {Actor} attacker @param {Line} line */
function burstWeapon(scene, attacker, line) {
  const { x, y, w } = attacker.spot;
  scene.later(200, () => {
    blast(scene, x + line.ux * w * 0.3, y + line.uy * w * 0.3, w * 1.1, '#ff8a2a');
    scene.recoil(attacker, { ux: -line.ux, uy: -line.uy }, 0.3, 520);
    scene.cloud(attacker.spot, 14, '#1c181c', { alpha: 0.6, life: 1700 });
    scene.label(attacker, 'Explosion', '#ff9a8a', 1.1);
  });
}

/**
 * Le coup se retourne contre son auteur. Rend faux si la valeur est inconnue : le coup se joue alors comme d'ordinaire.
 * @param {ArcaneScene} scene @param {unknown} mishap @param {Actor} attacker @param {Line} line
 */
export function playMishap(scene, mishap, attacker, line) {
  if (mishap === 'fumble') fumble(scene, attacker);
  else if (mishap === 'explosion') burstWeapon(scene, attacker, line);
  else return false;
  return true;
}

/**
 * Pose d'un pion pris dans un de ces mouvements.
 * @param {import('./arcaneStates.js').Pose} pose @param {import('./arcane.js').ArmMotion} kind
 * @param {{ k: number, ux: number, uy: number, force: number }} motion @param {number} w
 */
export function armPose(pose, kind, { k, ux, uy, force }, w) {
  const wave = Math.sin(Math.PI * k);
  if (kind === 'stumble') {
    pose.rotation -= 0.5 * wave;
    pose.dy += w * 0.1 * wave;
  } else if (kind === 'spin') {
    pose.rotation += TAU * smooth(k);
  } else if (kind === 'drawn') {
    pose.dx += ux * w * wave;
    pose.dy += uy * w * wave;
    pose.rotation += 0.5 * wave;
  } else if (kind === 'tossed') {
    pose.lift += 0.8 * wave;
    pose.rotation += 0.35 * wave;
  } else if (kind === 'swallowed') {
    // Attiré dans la masse, puis rendu à sa case : la carte ne déplace personne.
    const inside = smooth((k - 0.1) / 0.28) * (1 - smooth((k - 0.82) / 0.18));
    pose.dx += ux * force * inside;
    pose.dy += uy * force * inside;
    pose.scale *= 1 - 0.35 * inside;
    pose.rotation += Math.sin(k * 7) * 0.12 * inside;
  } else if (kind === 'crushed') {
    pose.scaleY *= 1 - 0.42 * wave;
    pose.scaleX *= 1 + 0.16 * wave;
    pose.dy += w * 0.12 * wave;
    pose.dx += Math.sin(k * 56) * w * 0.02 * wave;
  } else if (kind === 'levitate') {
    // Soulevé, tenu en l'air, puis lâché : `force`, hauteur en cases.
    const high = smooth(k / 0.45) * (1 - clamp((k - 0.86) / 0.14) ** 2);
    pose.lift += force * high;
    pose.rotation += Math.sin(k * 7) * 0.22 * high;
  } else if (kind === 'warped') {
    pose.scaleX *= 1 + 0.3 * force * wave * Math.sin(k * 30);
    pose.scaleY *= 1 + 0.26 * force * wave * Math.sin(k * 23 + 1);
  } else if (kind === 'shiver') {
    pose.dx += Math.sin(k * 130) * w * 0.025 * clamp(wave * 4);
  } else if (kind === 'sink') {
    // Tombe dans un trou noir puis en ressort, à la même case : le MJ déplace le pion lui-même.
    const gone = smooth((k - 0.12) / 0.26) * (1 - smooth((k - 0.62) / 0.3));
    pose.scale *= 1 - 0.97 * gone;
    pose.rotation += 3 * gone * (k < 0.5 ? 1 : -1);
    pose.alpha *= 1 - gone;
    pose.halo *= 1 - gone;
  } else if (kind === 'fade') {
    // S'efface jusqu'à `force`, puis revient : un pion présent reste toujours lisible au repos.
    const pale = smooth(k * 4) * (1 - smooth((k - 0.75) / 0.25));
    pose.alpha *= 1 - force * pale;
    pose.halo *= 1 - pale;
    pose.lift += 0.18 * pale;
  } else if (kind === 'swell') {
    pose.scale *= 1 + 0.3 * k * k * (1 - smooth((k - 0.9) / 0.1));
    pose.dx += Math.sin(k * 65) * w * 0.05 * wave;
  } else if (kind === 'crouch') {
    const low = smooth(k * 5) * (1 - smooth((k - 0.85) / 0.15));
    pose.scaleY -= 0.13 * low;
    pose.scaleX -= 0.06 * low;
    pose.dx += w * 0.06 * low;
  } else if (kind === 'sway') {
    pose.dx += Math.sin(k * TAU * 2) * w * 0.2 * wave;
    pose.rotation += Math.sin(k * TAU * 2) * 0.12 * wave;
  } else if (kind === 'loom') {
    const tall = smooth(k * 4) * (1 - smooth((k - 0.7) / 0.3));
    pose.scale *= 1 + 0.16 * tall;
    pose.lift += 0.15 * tall;
  } else if (kind === 'cower') {
    pose.dx += (Math.sin(k * 78) * 0.035 + ux * 0.12) * w * wave;
    pose.dy += uy * w * 0.12 * wave;
    pose.scale *= 1 - 0.12 * wave;
  } else {
    const close = clamp(wave * 2);
    pose.dx += ux * w * 0.24 * close;
    pose.dy += uy * w * 0.24 * close;
    pose.rotation += Math.sin(k * 27 + ux) * 0.14 * wave;
  }
}
