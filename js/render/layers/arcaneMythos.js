// @ts-check

import { mixHex } from '../medallion.js';
import { cracks, disc, muzzle } from './arcaneArms.js';
import { crackle } from './arcaneGuns.js';
import { lightning, playSpell } from './arcaneMagic.js';
import { doubleOf, envelope, mood, pick } from './arcaneWarp.js';
import { TAU, clamp, easeOut, hash, smooth } from './arcaneStates.js';

/**
 * Rendu « Arcane » de la vue joueurs, lot 5 de la liste commune des effets : L'Appel de Cthulhu. Arme à foudre de Yith, empalement, blessure
 * grave et arme qui fond (contrat de liaison §9.3), sort du Mythe (§9.4), pouvoirs de créature (§9.6), Santé mentale et folies (§9.7).
 *
 * Aucun chiffre et aucun état ici : l'outil MJ les envoie à part, et la carte les montre quand ils changent.
 *
 * @typedef {import('./arcane.js').ArcaneScene} ArcaneScene
 * @typedef {import('./arcane.js').Actor} Actor
 * @typedef {import('./arcane.js').Spot} Spot
 * @typedef {import('./arcaneArms.js').Arm} Arm
 * @typedef {import('./arcaneArms.js').Line} Line
 * @typedef {import('./arcaneMagic.js').Area} Area
 * @typedef {import('./arcaneMagic.js').Magic} Magic
 * @typedef {import('./arcaneMagic.js').Victim} Victim
 * @typedef {CanvasRenderingContext2D} Ctx
 */

const BLOOD = ['#e0242e', '#a5121b'];
const YITH = '#7ae0ff';

/** @param {string} color @param {number} [t] */
const pale = (color, t = 0.4) => mixHex(color, '#ffffff', t);

// ── Coups ──────────────────────────────────────────────────────────────────────────────────────

/** Arme à foudre de Yith : un arc bleu saute sur la cible, qui reste blanche un instant puis fume. @type {Arm} */
const lightningGun = {
  impact: 200,
  push: 0.16,
  launch({ scene, line, end }) {
    const from = muzzle(line);
    scene.effect(520, (ctx, _k, age) => {
      const step = Math.floor(age / 50);
      const alpha = [1, 0.4, 1, 0.7, 0.3, 0.9, 0.5, 0.3, 0.2, 0.1][step] ?? 0.1;
      for (const [seed, strength, width] of [[3, 1, 0.05], [31, 0.7, 0.03], [60, 0.5, 0.022]]) lightning(scene, ctx, from.x, from.y, end.x, end.y, YITH, step + seed, alpha * strength, width);
      scene.pen.light(ctx, from.x, from.y, scene.cellPx * 0.5, YITH, alpha);
      scene.pen.light(ctx, end.x, end.y, scene.cellPx, YITH, alpha * 0.8);
    }, { delay: 110 });
  },
  land({ scene, line: { b } }) {
    crackle(scene, b, YITH, 900, 4);
    scene.effect(700, (ctx, k) => {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1 - k;
      disc(ctx, b.x, b.y, b.w * 0.49, '#eaffff');
    }, { delay: 90 });
    scene.later(260, () => scene.cloud({ x: b.x, y: b.y, w: b.w * 0.8 }, 9, '#6a7a80', { alpha: 0.4, rise: 1.2 }));
  },
};

/** @param {unknown} weapon @returns {Arm|null} */
export const mythosArmOf = (weapon) => (weapon === 'yith' ? lightningGun : null);

/**
 * Le coup traverse la cible : une gerbe jaillit de l'autre côté. `blade` : une lame reste plantée et vibre ; une balle ou des griffes, non.
 * @param {ArcaneScene} scene @param {Line} line @param {boolean} blade
 */
export function impale(scene, { b, ux, uy, angle }, blade) {
  const cell = scene.cellPx;
  if (blade) {
    scene.effect(1300, (ctx, k, age) => {
      const x = -b.w * 0.8 * (1 - easeOut(age / 130));
      ctx.globalAlpha = 1 - smooth((k - 0.75) / 0.25);
      ctx.translate(b.x, b.y);
      ctx.rotate(angle + Math.sin(age / 16) * 0.05 * Math.exp(-age / 220));
      ctx.fillStyle = '#2a1a14';
      ctx.fillRect(x - b.w * 0.6, -cell * 0.035, b.w * 0.44, cell * 0.07);
      const tip = b.w * 0.8;
      for (const [ink, from] of /** @type {[string, number][]} */ ([['#e4ebf4', -b.w * 0.17], ['#c4141d', b.w * 0.44]])) {
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.moveTo(x + tip, 0);
        ctx.lineTo(x + tip - b.w * 0.24, -cell * 0.055);
        ctx.lineTo(x + from, -cell * 0.055);
        ctx.lineTo(x + from, cell * 0.055);
        ctx.lineTo(x + tip - b.w * 0.24, cell * 0.055);
        ctx.fill();
      }
    });
  }
  scene.quake(0.1, 320);
  scene.burst(b.x + ux * b.w * 0.4, b.y + uy * b.w * 0.4, cell, 34, BLOOD, { angle, spread: 0.8, speed: 5, gravity: 2, solid: true });
  scene.stain(b.x + ux * b.w * 0.5, b.y + uy * b.w * 0.5, b.w * 0.4, '#a5121b', 700);
}

/** Une longue plaie s'ouvre, les bords de l'écran rougissent, une grande flaque se forme. @param {ArcaneScene} scene @param {Actor} actor */
export function gravelyWounded(scene, actor) {
  const { x, y, w } = actor.spot;
  const cell = scene.cellPx;
  const { widthCells, heightCells } = scene.level;
  scene.quake(0.11, 380);
  scene.effect(1500, (ctx, k) => {
    const edge = ctx.createRadialGradient(x, y, cell * 0.8, x, y, cell * 4);
    edge.addColorStop(0, '#5a000800');
    edge.addColorStop(1, '#5a0008c0');
    ctx.globalAlpha = 1 - smooth((k - 0.6) / 0.4);
    ctx.fillStyle = edge;
    ctx.fillRect(-cell, -cell, (widthCells + 2) * cell, (heightCells + 2) * cell);
  });
  scene.effect(1500, (ctx, k) => {
    const open = easeOut(k * 5);
    ctx.translate(x, y);
    ctx.rotate(-0.7);
    ctx.lineCap = 'round';
    ctx.globalAlpha = 1 - smooth((k - 0.65) / 0.35);
    for (const [ink, width] of /** @type {[string, number][]} */ ([['#3a0206', 0.15], ['#e0242e', 0.08], ['#ff9a90', 0.023]])) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = w * width;
      ctx.beginPath();
      for (let i = 0; i <= 12; i++) ctx.lineTo((-0.42 + 0.84 * open * i / 12) * w, (hash(i * 3) - 0.5) * w * 0.09);
      ctx.stroke();
    }
  });
  scene.burst(x, y, w, 34, BLOOD, { speed: 3.6, gravity: 3, solid: true });
  scene.stain(x, y + w * 0.15, w * 0.6, '#a5121b', 900);
}

/** Après le tir, l'arme chauffe à blanc et coule entre les mains du tireur. @param {ArcaneScene} scene @param {Actor} attacker @param {Line} line @param {boolean} shot le tir est parti juste avant */
export function meltWeapon(scene, attacker, line, shot) {
  const cell = scene.cellPx;
  scene.later(shot ? 620 : 60, () => {
    const { x, y } = muzzle(line);
    crackle(scene, attacker.spot, YITH, 900, 5);
    scene.effect(1700, (ctx, k) => scene.pen.light(ctx, x, y, cell * 0.55, k < 0.35 ? '#ffffff' : k < 0.6 ? '#ffb04a' : '#ff4a1a', 1 - smooth(k)));
    for (let i = 0; i < 16; i++) {
      scene.grain({ x: x + (hash(i) - 0.5) * cell * 0.4, y, vx: 0, vy: cell * 0.1, gravity: cell * 1.7, delay: 150 + i * 50, life: 600, r0: cell * 0.06, r1: cell * 0.03, color: i % 2 ? '#ff8a2a' : '#c8f4ff' });
    }
    scene.cloud({ x, y, w: cell * 0.5 }, 12, '#9aa6aa', { alpha: 0.45, rise: 1.2, life: 1300 });
    scene.recoil(attacker, { ux: -line.ux, uy: -line.uy }, 0.08);
  });
}

// ── Sort du Mythe ──────────────────────────────────────────────────────────────────────────────

/** Des volutes verdâtres rampent jusqu'à la cible et l'avalent. ⚠ Couleur du catalogue validé par David, pas des livres. @type {Magic} */
const MYTHOS = {
  color: '#8ae05a', impact: 400, push: 0.1,
  launch({ scene, line, color }) {
    const cell = scene.cellPx;
    const { a, b, ux, uy } = line;
    for (let j = 0; j < 4; j++) {
      scene.effect(620, (ctx, k, age) => {
        const head = easeOut(age / 290);
        for (let i = 0; i < 9; i++) {
          const u = head - i * 0.055;
          if (u <= 0) continue;
          const side = Math.sin(u * 9 + j * TAU / 4) * Math.sin(Math.PI * u) * cell * (0.25 + 0.14 * j);
          const x = a.x + (b.x - a.x) * u - uy * side;
          const y = a.y + (b.y - a.y) * u + ux * side;
          const alpha = (1 - i / 9) * (1 - smooth((k - 0.6) / 0.4));
          scene.pen.veil(ctx, x, y, cell * (0.3 - i * 0.02), '#12240e', 0.7 * alpha);
          scene.pen.light(ctx, x, y, cell * (0.34 - i * 0.025), color, 0.7 * alpha);
        }
      }, { delay: 100, under: j % 2 === 0 });
    }
  },
  land({ scene, line: { b }, color }) {
    scene.cloud(b, 26, '#16301a', { life: 1500, alpha: 0.6 });
    scene.cloud(b, 8, color, { alpha: 0.4 });
    // Elles se referment sur la cible.
    scene.effect(1300, (ctx, k) => {
      const closed = smooth(k * 2);
      for (let i = 0; i < 12; i++) {
        const angle = i * TAU / 12 + k * 5;
        const reach = b.w * (0.95 - 0.6 * closed);
        scene.pen.light(ctx, b.x + Math.cos(angle) * reach, b.y + Math.sin(angle) * reach * 0.8, b.w * 0.2, color, 0.8 * Math.sin(Math.PI * k));
      }
    });
  },
};

/**
 * Sort du Mythe ; faux si c'en est un autre. Une forme, un échec ou une dissipation gardent leur dessin commun, à sa couleur.
 * @param {ArcaneScene} scene @param {Actor} caster @param {Victim[]} victims @param {Area|null} area
 * @param {{ domain?: string, form?: string, outcome?: string, mishap?: string }} op
 */
export function playMythosSpell(scene, caster, victims, area, op) {
  if (op.domain !== 'mythos') return false;
  const own = !op.form && op.outcome === 'cast';
  playSpell(scene, caster, own && !victims.length ? [{ actor: caster, damage: null }] : victims, area, own ? { ...op, form: 'missile' } : op, MYTHOS);
  return true;
}

// ── Santé mentale ──────────────────────────────────────────────────────────────────────────────

/** L'esprit est atteint : le portrait se dédouble, la lumière se retire. @param {ArcaneScene} scene @param {Actor} actor @param {number} strength 1 : un frisson */
function shaken(scene, actor, strength) {
  const { x, y, w } = actor.spot;
  const color = strength > 1 ? '#a8e05a' : '#9ad0c0';
  const life = 1100 + 700 * strength;
  const double = doubleOf(scene, actor);
  if (strength > 1) mood(scene, '#04100c', 0.3 * strength, life);
  scene.motion(actor, 'shiver', 700);
  scene.gather(actor.spot, Math.round(8 * strength), color, 600);
  scene.effect(life, (ctx, k) => {
    const alpha = Math.sin(Math.PI * Math.min(1, k * 1.05));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const side of [-1, 1]) double(ctx, x + side * w * 0.3 * strength * alpha + Math.sin(k * 40) * w * 0.03, y + Math.sin(k * 23) * w * 0.03, 0.6 * alpha);
    ctx.restore();
    scene.pen.light(ctx, x, y, w * 0.9, color, 0.25 * strength * alpha);
  });
}

/** Spirale qui avale le regard ; à chaque degré, plus d'yeux, et le sol se brise au dernier. @param {ArcaneScene} scene @param {Actor} actor @param {number} degree 0 temporaire, 1 persistante, 2 permanente */
function insanity(scene, actor, degree) {
  const { x, y, w } = actor.spot;
  const color = ['#a8e05a', '#5ae0b0', '#c04aff'][degree];
  const arms = degree > 1 ? 3 : 2;
  shaken(scene, actor, 1.4 + degree * 0.5);
  scene.motion(actor, 'sway', 1900);
  scene.effect(2000 + degree * 300, (ctx, k) => {
    const alpha = envelope(k, 5, 0.7);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineWidth = w * 0.032;
    ctx.globalAlpha = 0.85 * alpha;
    for (let j = 0; j < arms; j++) {
      ctx.strokeStyle = j % 2 ? pale(color) : color;
      ctx.beginPath();
      for (let i = 0; i <= 60; i++) {
        const angle = i * 0.133 + j * TAU / arms - k * 10;
        const reach = w * (0.5 + 0.95 * i / 60 * easeOut(k * 2)) + Math.sin(i * 0.8) * w * 0.035 * degree;
        ctx.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach * 0.85);
      }
      ctx.stroke();
    }
    ctx.restore();
    if (!degree) return;
    for (let i = 0; i < 3 + degree * 3; i++) {
      const angle = i * 2.4 + 0.5;
      const reach = w * (1.45 + 0.65 * hash(i));
      ctx.save();
      ctx.translate(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach * 0.75);
      ctx.scale(1, smooth((k - 0.15 - 0.05 * i) * 8) * alpha);
      scene.pen.shape(ctx, 'oeil', 0, 0, w * (0.46 + 0.28 * hash(i * 3)), pale(color), alpha);
      ctx.restore();
    }
  });
  if (degree < 2) return;
  scene.later(1700, () => {
    cracks(scene, { x, y }, w * 1.2);
    scene.burst(x, y, w, 24, [color, '#ffffff'], { speed: 2.6 });
  });
}

/** @type {Record<string, (scene: ArcaneScene, actor: Actor) => void>} */
const MINDS = {
  sanity: (scene, actor) => shaken(scene, actor, 1),
  'sanity-major': (scene, actor) => shaken(scene, actor, 2),
  'insanity-temporary': (scene, actor) => insanity(scene, actor, 0),
  'insanity-indefinite': (scene, actor) => insanity(scene, actor, 1),
  'insanity-permanent': (scene, actor) => insanity(scene, actor, 2),
};

/** Santé mentale perdue ou folie ; faux si le point n'en est pas. @param {ArcaneScene} scene @param {Actor} actor @param {{ point?: string }} op */
export function playSanity(scene, actor, op) {
  const draw = pick(MINDS, op.point);
  draw?.(scene, actor);
  return draw !== null;
}

// ── Pouvoirs de créature ───────────────────────────────────────────────────────────────────────

/** Chaque cible, à son propre lieu. @param {ArcaneScene} scene @param {Actor} actor @param {Victim[]} victims @param {(target: Actor, line: Line) => void} run */
function onTargets(scene, actor, victims, run) {
  for (const { actor: target } of victims) {
    if (target === actor) continue;
    const a = actor.spot;
    const b = target.spot;
    const distance = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const line = { a, b, distance, ux: (b.x - a.x) / distance, uy: (b.y - a.y) / distance, angle: Math.atan2(b.y - a.y, b.x - a.x) };
    scene.within(scene.placeOf(actor, target), () => run(target, line));
  }
}

/** @type {Record<string, (scene: ArcaneScene, actor: Actor, victims: Victim[]) => void>} */
const POWERS = {
  // Un vent violent se lève et bouscule la cible, qui revient à sa case.
  gust(scene, actor, victims) {
    const { x, y, w } = actor.spot;
    const cell = scene.cellPx;
    scene.ring(x, y, w * 0.3, w * 1.3, '#b8d8d0', 600, 0.09);
    scene.dust(x, y + w * 0.3, w * 1.2, 16);
    onTargets(scene, actor, victims, (target, line) => {
      const { a, b, angle, distance } = line;
      scene.effect(1100, (ctx, _k, age) => {
        ctx.translate(a.x, a.y);
        ctx.rotate(angle);
        ctx.lineCap = 'round';
        ctx.lineWidth = cell * 0.024;
        for (let i = 0; i < 30; i++) {
          const f = (age - i * 22) / 380;
          if (f <= 0 || f >= 1) continue;
          const side = (hash(i) - 0.5) * cell * 1.9;
          const length = cell * (0.5 + hash(i * 3));
          const at = (distance + cell) * f;
          ctx.globalAlpha = Math.sin(Math.PI * f) * 0.8;
          ctx.strokeStyle = i % 3 ? '#b8d8d0' : '#ffffff';
          ctx.beginPath();
          ctx.moveTo(at, side);
          ctx.quadraticCurveTo(at + length * 0.5, side - cell * 0.14, at + length, side);
          ctx.stroke();
        }
      });
      scene.later(330, () => {
        scene.recoil(target, line, 0.45, 900);
        scene.dust(b.x, b.y + b.w * 0.2, b.w * 1.2, 22);
        scene.quake(0.06, 260);
      });
    });
  },
  // Le corps se tord sous la lune, puis la bête surgit ; son portrait, c'est le MJ qui le change.
  shapeshift(scene, actor) {
    const { x, y, w } = actor.spot;
    mood(scene, '#060a18', 0.5, 2300);
    scene.effect(2200, (ctx, k) => scene.pen.light(ctx, x, y - w * 0.2, w * 1.7, '#c8d4ff', 0.4 * Math.sin(Math.PI * k)), { under: true });
    scene.motion(actor, 'warped', 1150, { force: 1 });
    scene.motion(actor, 'shiver', 1150);
    [350, 700, 1000].forEach((at) => scene.later(at, () => scene.claw(x, y, w * 0.8, '#d8c8b0', at / 300)));
    scene.later(1150, () => {
      scene.motion(actor, 'loom', 1000);
      scene.quake(0.08, 320);
      scene.burst(x, y, w, 28, ['#5a4634', '#8a7050', '#2a1e16'], { speed: 2.8, gravity: 1.5, solid: true, life: 800 });
      scene.ring(x, y, w * 0.4, w * 1.5, '#e8dcc8', 460, 0.07);
    });
  },
  // Des anneaux pâles serrent l'esprit de la victime, dont une part s'échappe.
  'mind-assault'(scene, actor, victims) {
    const color = '#a8ffe0';
    const cell = scene.cellPx;
    scene.effect(1900, (ctx, k) => scene.pen.light(ctx, actor.spot.x, actor.spot.y, actor.spot.w, color, 0.5 * envelope(k, 5, 0.8)));
    onTargets(scene, actor, victims, (target, { a, b, angle }) => {
      const double = doubleOf(scene, target);
      scene.effect(1900, (ctx, k) => {
        const alpha = envelope(k, 5, 0.8);
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = color;
        ctx.lineWidth = cell * 0.03;
        for (let i = 0; i < 7; i++) {
          const u = (k * 2.2 + i / 7) % 1;
          ctx.globalAlpha = alpha * Math.sin(Math.PI * u) * 0.9;
          ctx.beginPath();
          ctx.ellipse(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, cell * 0.09, cell * (0.2 + 0.2 * Math.abs(Math.sin(u * 9))), angle, 0, TAU);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        scene.pen.light(ctx, b.x, b.y - b.w * 0.1, b.w * 0.8, color, 0.5 * alpha * Math.abs(Math.sin(k * 14)));
      });
      scene.later(400, () => scene.motion(target, 'shiver', 1400));
      scene.effect(1100, (ctx, k) => double(ctx, b.x + b.w * 0.55 * k, b.y - b.w * 0.28 * k, 0.55 * clamp(Math.sin(Math.PI * k))), { delay: 1250 });
      scene.later(1250, () => scene.rise(b, 16, color));
    });
  },
};

/** Pouvoir de créature du Mythe ; faux s'il n'est pas dessiné ici. @param {ArcaneScene} scene @param {Actor} actor @param {Victim[]} victims @param {{ trait?: string }} op */
export function playMythosPower(scene, actor, victims, op) {
  const draw = pick(POWERS, op.trait);
  draw?.(scene, actor, victims);
  return draw !== null;
}
