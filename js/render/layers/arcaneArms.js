// @ts-check

import { TAU, clamp, easeOut, hash, smooth } from './arcaneStates.js';

/**
 * Rendu « Arcane » de la vue joueurs, lot 2A : ce qu'une arme montre de plus que le coup lui-même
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
 * @typedef {{ scene: ArcaneScene, attacker: Actor, target: Actor, line: Line, end: Spot }} Shot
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

/** @type {Record<string, Arm>} */
const ARMS = {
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
