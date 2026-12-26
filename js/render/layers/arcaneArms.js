// @ts-check

import { TAU, clamp, easeOut, hash, smooth } from './arcaneStates.js';

/**
 * Rendu « Arcane » de la vue joueurs, lots 2A et 2D : ce qu'une arme montre de plus que le coup lui-même
 * (docs/CADRAGE-RENDU-ARCANE-LOT2-2026-12-23.md ; contrat de liaison §9.3).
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
const kick = ({ scene, attacker, line }, force) => scene.recoil(attacker, { ux: -line.ux, uy: -line.uy }, force, 260);
/** Geste de lancer. @param {Shot} shot */
const toss = ({ scene, attacker, line }) => scene.motion(attacker, 'lunge', 460, { ux: line.ux, uy: line.uy, force: line.a.w * 0.3 });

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
 * @param {import('./arcaneStates.js').Pose} pose @param {'stumble'|'spin'|'grapple'|'drawn'} kind
 * @param {{ k: number, ux: number, uy: number }} motion @param {number} w
 */
export function armPose(pose, kind, { k, ux, uy }, w) {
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
  } else {
    const close = clamp(wave * 2);
    pose.dx += ux * w * 0.24 * close;
    pose.dy += uy * w * 0.24 * close;
    pose.rotation += Math.sin(k * 27 + ux) * 0.14 * wave;
  }
}
