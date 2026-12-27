// @ts-check

import { beam, blast, cracks, disc } from './arcaneArms.js';
import { crackle, tint } from './arcaneGuns.js';
import { FIRE, boon, bubble, lightning, playSpell } from './arcaneMagic.js';
import { TAU, clamp, easeOut, hash, smooth } from './arcaneStates.js';

/**
 * Rendu « Arcane » de la vue joueurs, lot 3 de la liste commune des effets : pouvoirs psychiques, phénomènes et périls du Warp
 * (contrat de liaison §9.4), possession et mutation (§9.6), pièce du Destin (§9.7), aide, soins et rites (§9.9).
 *
 * L'outil MJ envoie des identifiants pris dans des listes fermées ; une valeur inconnue ne dessine rien de plus.
 *
 * ⛔ Un phénomène touche tout le monde autour du psyker. Seuls réagissent les pions que la table voit déjà, chacun à son propre lieu
 * (`witnesses`) : rien ne trahit un pion caché.
 *
 * @typedef {import('./arcane.js').ArcaneScene} ArcaneScene
 * @typedef {import('./arcane.js').Actor} Actor
 * @typedef {import('./arcane.js').Spot} Spot
 * @typedef {import('./arcaneMagic.js').Magic} Magic
 * @typedef {import('./arcaneMagic.js').Victim} Victim
 * @typedef {import('./arcaneMagic.js').Area} Area
 * @typedef {CanvasRenderingContext2D} Ctx
 */

const WARP = '#b46aff';
const PINK = '#ff6ad8';
/** Pions qui réagissent au plus à un phénomène : au-delà, la tablette peinerait. */
const WITNESSES_MAX = 8;
/** Portée d'un phénomène à l'écran, en cases. */
const WITNESS_CELLS = 8;

/** Apparition puis fondu. @param {number} k @param {number} rise @param {number} hold part de la vie avant le fondu */
export const envelope = (k, rise, hold) => Math.min(1, k * rise) * (1 - smooth((k - hold) / (1 - hold)));

// ── Briques ────────────────────────────────────────────────────────────────────────────────────

/** Voile de couleur sur tout l'étage. @param {ArcaneScene} scene @param {string} color @param {number} strength @param {number} life */
export function mood(scene, color, strength, life) {
  const cell = scene.cellPx;
  const { widthCells, heightCells } = scene.level;
  scene.effect(life, (ctx, k) => {
    ctx.globalAlpha = strength * envelope(k, 5, 0.7);
    ctx.fillStyle = color;
    ctx.fillRect(-cell, -cell, (widthCells + 2) * cell, (heightCells + 2) * cell);
  });
}

/** Chaque pion vu autour du psyker, lui compris, du plus proche au plus loin. @param {ArcaneScene} scene @param {Actor} caster @param {(actor: Actor, i: number) => void} run */
function witnesses(scene, caster, run) {
  const { x, y } = caster.spot;
  const away = (/** @type {Actor} */ a) => Math.hypot(a.spot.x - x, a.spot.y - y);
  [...scene.actors.values()]
    .filter((a) => a === caster || (a.shown && away(a) <= WITNESS_CELLS * scene.cellPx && scene.sees(scene.placeOf(caster, a))))
    .sort((a, b) => away(a) - away(b)).slice(0, WITNESSES_MAX)
    .forEach((actor, i) => scene.within(scene.placeOf(caster, actor), () => run(actor, i)));
}

/**
 * Double d'un pion : son portrait seul, sans PV ni état. Rend le peintre, centré sur le point donné.
 * @param {ArcaneScene} scene @param {Actor} actor @returns {(ctx: Ctx, x: number, y: number, alpha: number, sx?: number, sy?: number) => void}
 */
export function doubleOf(scene, actor) {
  if (scene.layer.reduced) return () => {};
  const { canvas, side } = scene.paint({ ...actor.token, hp: null, markers: [], elevation: 0, copyNumber: null }, false);
  return (ctx, x, y, alpha, sx = 1, sy = 1) => {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= clamp(alpha);
    ctx.translate(x, y);
    ctx.scale(sx, sy);
    ctx.drawImage(canvas, -side / 2, -side / 2, side, side);
    ctx.restore();
  };
}

/** Les yeux du psyker s'allument. @param {ArcaneScene} scene @param {Actor} caster @param {string} color @param {number} [life] */
function eyes(scene, caster, color, life = 620) {
  const { x, y, w } = caster.spot;
  scene.effect(life, (ctx, k) => {
    for (const side of [-1, 1]) scene.pen.light(ctx, x + side * w * 0.11, y - w * 0.12, w * 0.17, color, Math.sin(Math.PI * k));
  });
}

/** Déchirure du réel, un œil au centre. @param {ArcaneScene} scene @param {number} x @param {number} y @param {number} radius @param {number} life */
function tear(scene, x, y, radius, life) {
  scene.effect(life, (ctx, k) => {
    const alpha = envelope(k, 5, 0.75);
    const half = radius * alpha;
    scene.pen.light(ctx, x, y, radius * 1.2 * alpha, '#a04aff', 1, radius * 1.5 * alpha);
    ctx.fillStyle = '#07010d';
    ctx.strokeStyle = '#ffc8ff';
    ctx.lineWidth = scene.cellPx * 0.035;
    ctx.globalAlpha = Math.min(1, alpha * 1.5);
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const u = (i <= 12 ? i : 24 - i) / 6 - 1;
      ctx.lineTo(x + (i <= 12 ? 1 : -1) * (1 - u * u) * half * 0.42 + (hash(i) - 0.5) * radius * 0.12, y + u * half);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    scene.pen.shape(ctx, 'oeil', x, y, radius * 0.62, '#ff4ac8', smooth(k * 4 - 0.8));
  });
}

// ── Disciplines ────────────────────────────────────────────────────────────────────────────────

/** Orbe envoyé du psyker à sa cible. @param {import('./arcaneMagic.js').Bolt} bolt */
function orb({ scene, line, color }) {
  const cell = scene.cellPx;
  scene.shoot(line.a, line.b, 300, color, (ctx, x, y) => {
    scene.pen.light(ctx, x, y, cell * 0.32, color);
    scene.pen.light(ctx, x, y, cell * 0.14, '#ffffff');
  }, { delay: 100, trail: 0.1 });
}

/** @type {Record<string, Magic>} */
const DISCIPLINES = {
  psychic: {
    color: '#b48aff', denied: 'Nié', impact: 400, push: 0.16, launch: orb,
    land({ scene, line: { b }, color }) {
      scene.flash(b.x, b.y, b.w, color);
      scene.burst(b.x, b.y, b.w, 18, color);
      scene.ring(b.x, b.y, b.w * 0.2, b.w * 0.9, color);
    },
  },
  // Une double hélice de chair et de sève tourne autour de la cible, qui enfle.
  biomancy: {
    color: '#7ae07a', denied: 'Nié', impact: 400, push: 0.08, launch: orb,
    land({ scene, target, line: { b } }) {
      scene.motion(target, 'warped', 1500, { force: 0.5 });
      scene.effect(1700, (ctx, k) => {
        const grown = smooth(k * 2.4);
        const alpha = envelope(k, 6, 0.75);
        for (let i = 0; i < 26 * grown; i++) {
          const u = i / 26;
          for (const side of [0, Math.PI]) {
            const a = u * 9 + side + k * 8;
            const front = Math.sin(a) > 0;
            ctx.globalAlpha = alpha * (front ? 1 : 0.45);
            disc(ctx, b.x + Math.cos(a) * b.w * 0.62, b.y + b.w * 0.6 - u * b.w * 1.25 + Math.sin(a) * b.w * 0.1, scene.cellPx * (front ? 0.065 : 0.045), side ? '#e88a9a' : '#7ae07a');
          }
        }
      });
      scene.rise(b, 14, '#7ae07a');
    },
  },
  // Un œil s'ouvre au-dessus de la cible et révèle ses lignes.
  divination: {
    color: '#6ad8e8', denied: 'Nié', impact: 400, push: 0.04, launch: () => {},
    land({ scene, line: { b }, color }) {
      const cell = scene.cellPx;
      const top = b.y - b.w * 1.05;
      scene.effect(1600, (ctx, k) => {
        const alpha = envelope(k, 6, 0.75);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.28 * alpha;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(b.x - cell * 0.1, top);
        ctx.lineTo(b.x + cell * 0.1, top);
        ctx.lineTo(b.x + b.w * 0.6, b.y + b.w * 0.45);
        ctx.lineTo(b.x - b.w * 0.6, b.y + b.w * 0.45);
        ctx.fill();
        ctx.globalAlpha = 0.8 * alpha;
        ctx.strokeStyle = '#b8f0f8';
        ctx.lineWidth = cell * 0.014;
        ctx.beginPath();
        for (let i = 0; i < 9 * smooth(k * 2); i++) {
          const a = i * 2.3 + k;
          const r = b.w * (0.75 + 0.5 * hash(i));
          ctx.lineTo(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r * 0.8);
        }
        ctx.stroke();
        ctx.restore();
        scene.pen.light(ctx, b.x, top, cell * 0.7, color, 0.8 * alpha);
        ctx.translate(b.x, top);
        ctx.scale(1, smooth(k * 3) * (Math.abs(k - 0.5) < 0.025 ? 0.15 : 1));
        scene.pen.shape(ctx, 'oeil', 0, 0, cell * 0.85, '#d8fbff', alpha);
      });
    },
  },
  pyromancy: { ...FIRE, color: '#ff7a1f', denied: 'Nié' },
  // La cible est soulevée, tenue en l'air, puis écrasée au sol.
  telekinesis: {
    color: '#a8b8ff', denied: 'Nié', impact: 400, push: 0, launch: () => {},
    land({ scene, target, line: { a, b }, color }) {
      const own = a === b || (a.x === b.x && a.y === b.y);
      scene.motion(target, 'levitate', 1200, { force: 0.9 });
      scene.effect(1150, (ctx, k) => {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = color;
        ctx.lineWidth = scene.cellPx * 0.04;
        for (let i = 0; i < 3; i++) {
          const f = (k * 2 + i / 3) % 1;
          ctx.globalAlpha = Math.sin(Math.PI * f) * Math.min(1, (1 - k) * 4);
          ctx.beginPath();
          ctx.ellipse(b.x, b.y + b.w * (0.5 - 1.1 * f), b.w * 0.6, b.w * 0.18, 0, 0, TAU);
          ctx.stroke();
        }
      });
      if (own) return;
      scene.later(1100, () => {
        scene.dust(b.x, b.y + b.w * 0.25, b.w, 16);
        scene.quake(0.09, 280);
        cracks(scene, { x: b.x, y: b.y + b.w * 0.2 }, b.w * 0.8);
      });
    },
  },
  // Des ondes passent d'un esprit à l'autre, la cible tremble.
  telepathy: {
    color: '#ff8ad0', denied: 'Nié', impact: 400, push: 0,
    launch({ scene, line: { a, b, angle, distance }, color }) {
      const cell = scene.cellPx;
      for (let i = 0; i < 5; i++) {
        scene.effect(420, (ctx, k) => {
          ctx.translate(a.x, a.y);
          ctx.rotate(angle);
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = Math.sin(Math.PI * k);
          ctx.strokeStyle = color;
          ctx.lineWidth = cell * 0.045;
          ctx.beginPath();
          ctx.ellipse(distance * k, 0, cell * (0.1 + 0.16 * k), b.w * (0.22 + 0.45 * k), 0, -1.3, 1.3);
          ctx.stroke();
        }, { delay: i * 90 });
      }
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
          for (let i = 0; i <= 60; i++) {
            const a = i * TAU / 60;
            const r = b.w * (0.55 + j * 0.13) + Math.sin(a * 9 + age / 50 + j) * scene.cellPx * 0.05;
            ctx.lineTo(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r);
          }
          ctx.stroke();
        }
      });
    },
  },
};

/** Le lien d'un pouvoir maintenu ondule entre le psyker et ses cibles. @param {ArcaneScene} scene @param {Actor} caster @param {Victim[]} victims @param {string} color */
function sustain(scene, caster, victims, color) {
  const cell = scene.cellPx;
  const link = (/** @type {Spot} */ a, /** @type {Spot} */ b) => scene.effect(2400, (ctx, k) => {
    const alpha = envelope(k, 5, 0.85);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.8 * alpha;
    for (let j = 0; j < 3; j++) {
      ctx.strokeStyle = j ? color : '#ffffff';
      ctx.lineWidth = cell * (j ? 0.035 : 0.015);
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const u = i / 40;
        const side = Math.sin(u * 14 - k * 34 + j * 2) * cell * 0.1 * Math.sin(Math.PI * u);
        ctx.lineTo(a.x + dx * u - dy / d * side, a.y + dy * u + dx / d * side);
      }
      ctx.stroke();
    }
    ctx.restore();
    scene.pen.light(ctx, b.x, b.y, b.w * 0.8, color, 0.5 * alpha);
  });
  const others = victims.filter((v) => v.actor !== caster);
  for (const { actor } of others) scene.within(scene.placeOf(caster, actor), () => link(caster.spot, actor.spot));
  const { x, y, w } = caster.spot;
  scene.effect(2400, (ctx, k) => scene.pen.light(ctx, x, y, w * 0.85, color, 0.5 * envelope(k, 5, 0.85)));
  if (!others.length) scene.rune(x, y, w * 0.8, color, 2200);
}

/** La charge s'échappe en volutes, puis le calme revient. @param {ArcaneScene} scene @param {Actor} caster */
function purge(scene, caster) {
  const { x, y, w } = caster.spot;
  const cell = scene.cellPx;
  scene.effect(1700, (ctx, k) => {
    for (let i = 0; i < 26; i++) {
      const f = clamp(k * 1.7 - i * 0.022);
      if (f <= 0 || f >= 1) continue;
      const a = i * 2.4 + f * 2;
      const r = w * 0.4 + cell * 1.5 * f;
      scene.pen.light(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8 - cell * 0.5 * f, cell * 0.18 * (1 - f * 0.5), i % 2 ? WARP : '#6a3aa0', 1 - f);
    }
  });
  scene.later(1000, () => {
    scene.ring(x, y, w * 1.2, w * 0.5, '#e8e0ff', 520, 0.05);
    scene.flash(x, y, w * 0.7, '#ffffff', 340);
  });
}

/** Le psyker force son pouvoir : le Warp s'amasse. Le coup garde son heure, la blessure part avec lui. @param {ArcaneScene} scene @param {Actor} caster */
function pushed(scene, caster) {
  const { x, y, w } = caster.spot;
  for (const color of [WARP, PINK]) scene.gather({ x, y, w: w * 1.2 }, 20, color, 300);
  scene.effect(900, (ctx, k) => scene.pen.light(ctx, x, y, w * (0.6 + 0.9 * k), WARP, Math.sin(Math.PI * k)));
  crackle(scene, caster.spot, PINK, 1000, 5);
  scene.quake(0.04, 700);
  scene.later(400, () => scene.flash(x, y, w * 1.2, '#e0b0ff', 360));
}

// ── Phénomènes psychiques ──────────────────────────────────────────────────────────────────────

/** @type {Record<string, (scene: ArcaneScene, caster: Actor) => void>} */
const PHENOMENA = {
  frost(scene, caster) {
    const { x, y } = caster.spot;
    const cell = scene.cellPx;
    mood(scene, '#6ab8e8', 0.28, 2400);
    scene.effect(2400, (ctx, k) => {
      const grown = easeOut(k * 2);
      ctx.strokeStyle = '#e8f8ff';
      ctx.lineWidth = cell * 0.018;
      ctx.globalAlpha = 0.85 * (1 - smooth((k - 0.75) / 0.25));
      ctx.beginPath();
      for (let i = 0; i < 26; i++) {
        const a = i * 2.4;
        const r = cell * (0.6 + 2.2 * hash(i * 3));
        const cx = x + Math.cos(a) * r;
        const cy = y + Math.sin(a) * r * 0.8;
        const size = cell * (0.16 + 0.16 * hash(i)) * clamp(grown * 1.8 - r / cell / 3);
        for (let j = 0; j < 6; j++) {
          const b = j * TAU / 6 + i;
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(b) * size, cy + Math.sin(b) * size);
          ctx.moveTo(cx + Math.cos(b) * size * 0.6, cy + Math.sin(b) * size * 0.6);
          ctx.lineTo(cx + Math.cos(b + 0.5) * size * 0.9, cy + Math.sin(b + 0.5) * size * 0.9);
        }
      }
      ctx.stroke();
    }, { under: true });
    witnesses(scene, caster, (actor) => tint(scene, actor.spot, '#bfe8ff', 0.4, 2200));
  },
  banshee(scene, caster) {
    const { x, y } = caster.spot;
    const cell = scene.cellPx;
    for (let j = 0; j < 7; j++) {
      scene.effect(950, (ctx, k) => {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (1 - k) * 0.8;
        ctx.strokeStyle = j % 2 ? '#d8c8ff' : '#8a9aff';
        ctx.lineWidth = cell * 0.05 * (1 - k * 0.5);
        ctx.beginPath();
        for (let i = 0; i <= 90; i++) {
          const a = i * TAU / 90;
          const r = cell * (0.5 + 4.4 * easeOut(k) + (i % 2 ? 0.1 : -0.1));
          ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
        ctx.stroke();
      }, { delay: j * 150 });
    }
    scene.quake(0.07, 1100);
    witnesses(scene, caster, (actor) => scene.motion(actor, 'cower', 1200));
  },
  'blood-tears'(scene, caster) {
    mood(scene, '#4a0610', 0.3, 2400);
    witnesses(scene, caster, (actor) => {
      const { x, y, w } = actor.spot;
      scene.effect(2200, (ctx, k) => {
        ctx.globalAlpha = 1 - smooth((k - 0.8) / 0.2);
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#c0141d';
        ctx.lineWidth = w * 0.035;
        ctx.beginPath();
        for (const side of [-1, 1]) {
          for (let j = 0; j < 2; j++) {
            const px = x + side * w * (0.11 + 0.05 * j);
            ctx.moveTo(px, y - w * 0.1);
            ctx.lineTo(px + side * w * 0.01, y - w * 0.1 + w * (0.25 + 0.2 * j) * smooth(k * 1.7));
          }
        }
        ctx.stroke();
      });
    });
  },
  'breath-leech'(scene, caster) {
    mood(scene, '#1a2030', 0.45, 2200);
    witnesses(scene, caster, (actor) => {
      const { x, y, w } = actor.spot;
      scene.effect(1800, (ctx, _k, age) => {
        for (let i = 0; i < 12; i++) {
          const k = (age - i * 90) / 700;
          if (k <= 0 || k >= 1) continue;
          const a = hash(i) * TAU;
          const r = w * 0.3 * (1 - k);
          scene.pen.light(ctx, x + Math.cos(a) * r, y - w * 0.1 + Math.sin(a) * r - w * k * k, w * 0.12, '#dff0ff', 0.8 * Math.sin(Math.PI * k));
        }
      });
      tint(scene, actor.spot, '#5a70a0', 0.42, 1900);
    });
  },
  omen(scene, caster) {
    const { x, y } = caster.spot;
    const cell = scene.cellPx;
    mood(scene, '#0a0614', 0.55, 2500);
    scene.effect(2500, (ctx, _k, age) => {
      ctx.strokeStyle = '#b8b0d0';
      ctx.lineWidth = cell * 0.02;
      for (let i = 0; i < 22; i++) {
        const k = (age - i * 70) / 900;
        if (k <= 0 || k >= 1) continue;
        const sx = x + cell * (12 * hash(i) - 7);
        const sy = y + cell * (4.4 * hash(i * 3) - 2.2);
        ctx.globalAlpha = 0.5 * Math.sin(Math.PI * k);
        ctx.beginPath();
        for (let j = 0; j < 14; j++) ctx.lineTo(sx + (k * 2 + j * 0.09) * cell, sy + Math.sin(j * 0.6 + i + k * 5) * cell * 0.1);
        ctx.stroke();
      }
    });
    witnesses(scene, caster, (actor) => {
      const { x: px, y: py, w } = actor.spot;
      scene.effect(2200, (ctx, k) => scene.pen.veil(ctx, px + w * 0.25, py - w * 0.15, w * (0.8 + 0.5 * smooth(k * 2)), '#000000', 0.55 * Math.sin(Math.PI * k)), { under: true });
    });
  },
  // Le reflet de chacun se tord à ses pieds.
  reflection(scene, caster) {
    witnesses(scene, caster, (actor) => {
      const { x, y, w } = actor.spot;
      const double = doubleOf(scene, actor);
      scene.effect(2200, (ctx, k) => {
        const alpha = Math.sin(Math.PI * k);
        for (let i = 0; i < 6; i++) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(x - w, y + w * (0.42 + i * 0.13), w * 2, w * 0.13);
          ctx.clip();
          double(ctx, x + Math.sin(k * 14 + i * 1.3) * w * 0.12, y + w * 0.9, 0.7 * alpha, 1 + 0.3 * Math.sin(k * 9 + i), -0.95);
          ctx.restore();
        }
      });
    });
  },
  'upward-fall'(scene, caster) {
    scene.rise({ ...caster.spot, w: scene.cellPx * 5 }, 50, '#c0a8ff', { height: 0.7, span: 1100 });
    witnesses(scene, caster, (actor, i) => scene.later(i * 60, () => {
      const { x, y, w } = actor.spot;
      scene.motion(actor, 'levitate', 1570, { force: 1.3 });
      scene.later(1480, () => {
        scene.dust(x, y + w * 0.2, w, 12);
        scene.quake(0.09, 260);
      });
    }));
  },
  'deep-cold'(scene, caster) {
    mood(scene, '#2a5a8a', 0.3, 2400);
    witnesses(scene, caster, (actor, i) => {
      const { x, y, w } = actor.spot;
      scene.motion(actor, 'shiver', 2200);
      for (let j = 0; j < 3; j++) scene.later(200 + j * 620 + i * 130, () => scene.cloud({ x: x + w * 0.35, y: y - w * 0.1, w: w * 0.3 }, 5, '#e8f6ff', { alpha: 0.4, life: 700, rise: 0.5 }));
    });
  },
  'memory-worm'(scene, caster) {
    witnesses(scene, caster, (actor, n) => {
      const { x, y, w } = actor.spot;
      scene.effect(2200, (ctx, k) => {
        ctx.globalAlpha = 1 - smooth((k - 0.8) / 0.2);
        for (let i = 0; i < 16; i++) {
          const u = k * 1.5 - i * 0.018;
          const a = u * 13 + n;
          const r = w * (0.55 - 0.3 * smooth(u));
          disc(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r, w * 0.05 * (1 - i / 22), i % 3 ? '#e8b8d8' : '#b87aa8');
        }
        ctx.globalAlpha *= smooth(k * 3 - 0.7);
        ctx.fillStyle = '#f0d0e8';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${w * 0.4}px sans-serif`;
        ctx.fillText('?', x, y - w * (0.8 + 0.1 * k));
      });
    });
  },
  // Des yeux s'ouvrent dans le noir.
  paranoia(scene, caster) {
    const { x, y } = caster.spot;
    const cell = scene.cellPx;
    mood(scene, '#05030a', 0.6, 2500);
    scene.effect(2500, (ctx, k) => {
      for (let i = 0; i < 20; i++) {
        const a = i * 2.4;
        const r = cell * (1.5 + 2.3 * hash(i * 3));
        const alpha = smooth((k - 0.04 * (i % 10)) * 8) * (1 - smooth((k - 0.78) / 0.2));
        if (alpha <= 0) continue;
        const blink = Math.abs(Math.sin(k * 9 + i)) < 0.08 ? 0.1 : 1;
        ctx.save();
        ctx.translate(x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 0.75);
        ctx.scale(1, alpha * blink);
        scene.pen.shape(ctx, 'oeil', 0, 0, cell * (0.24 + 0.2 * hash(i)), i % 3 ? '#ffe08a' : '#ff8a6a', alpha);
        ctx.restore();
      }
    });
  },
  rot(scene, caster) {
    const { x, y } = caster.spot;
    const cell = scene.cellPx;
    mood(scene, '#4a4a10', 0.35, 2400);
    scene.effect(2400, (ctx, k) => {
      ctx.globalAlpha = 0.65 * (1 - smooth((k - 0.75) / 0.25));
      for (let i = 0; i < 24; i++) {
        const a = i * 2.4;
        const r = cell * 3 * Math.sqrt(hash(i * 3));
        ctx.fillStyle = i % 2 ? '#3a3410' : '#6a6a24';
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 0.8, cell * 0.26 * hash(i) * easeOut(k * 3), cell * 0.17 * hash(i) * easeOut(k * 3), a, 0, TAU);
        ctx.fill();
      }
    }, { under: true });
    scene.effect(2400, (ctx, k) => {
      ctx.globalAlpha = Math.sin(Math.PI * k);
      ctx.fillStyle = '#0e1006';
      for (let i = 0; i < 60; i++) {
        const a = i * 2.4 + k * 14 * (i % 2 ? 1 : -1);
        const r = cell * (0.6 + 2.4 * hash(i));
        ctx.fillRect(x + Math.cos(a) * r, y + Math.sin(a * 1.2) * r * 0.6, cell * 0.06, cell * 0.035);
      }
    });
  },
  gloom(scene, caster) {
    mood(scene, '#000005', 0.8, 2700);
    witnesses(scene, caster, (actor) => {
      const { x, y, w } = actor.spot;
      scene.effect(2700, (ctx, k) => scene.pen.light(ctx, x, y, w * (1 - 0.4 * smooth(k * 2)), '#5a6aa0', 0.5 * Math.sin(Math.PI * k)));
    });
    scene.cloud({ ...caster.spot, w: scene.cellPx * 3 }, 22, '#050308', { alpha: 0.5, life: 2200 });
  },
  echoes(scene, caster) {
    witnesses(scene, caster, (actor) => {
      const { x, y, w } = actor.spot;
      const double = doubleOf(scene, actor);
      scene.effect(2400, (ctx, k) => {
        const alpha = Math.sin(Math.PI * k);
        for (let i = 1; i <= 3; i++) for (const side of [-1, 1]) double(ctx, x + side * w * 0.4 * i * alpha, y - Math.sin(k * 6 + i) * w * 0.08, 0.6 / i * alpha * (0.7 + 0.3 * Math.sin(k * 50 + i)));
      });
    });
  },
};

// ── Périls du Warp ─────────────────────────────────────────────────────────────────────────────

/** Un cercle rouge s'allume, le possédé s'élève, des cornes d'ombre apparaissent. @param {ArcaneScene} scene @param {Actor} actor */
function possessed(scene, actor) {
  const { x, y, w } = actor.spot;
  mood(scene, '#3a0410', 0.55, 2700);
  scene.rune(x, y, w * 1.1, '#ff3a4a', 2600);
  scene.motion(actor, 'levitate', 2500, { force: 0.6 });
  scene.effect(2500, (ctx, k) => {
    const alpha = smooth(k * 2.5) * (1 - smooth((k - 0.8) / 0.2));
    const top = y - w * 0.55 * alpha;
    for (const side of [-1, 1]) {
      scene.pen.light(ctx, x + side * w * 0.12, top - w * 0.12, w * 0.2, '#ff3a2a', alpha);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#1a0608';
      ctx.strokeStyle = '#ff5a4a';
      ctx.lineWidth = w * 0.022;
      ctx.beginPath();
      ctx.moveTo(x + side * w * 0.16, top - w * 0.48);
      ctx.quadraticCurveTo(x + side * w * 0.5, top - w * 0.6, x + side * w * 0.42, top - w * 1.02);
      ctx.quadraticCurveTo(x + side * w * 0.66, top - w * 0.6, x + side * w * 0.36, top - w * 0.36);
      ctx.fill();
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  });
}

/** @type {Record<string, (scene: ArcaneScene, caster: Actor) => void>} */
const PERILS = {
  // Neuf résultats discrets de la table partagent ce crépitement (choix du catalogue, trié par David le 26/12/2026).
  surge(scene, caster) {
    const { x, y, w } = caster.spot;
    scene.gather(caster.spot, 14, '#a04aff', 100);
    scene.later(360, () => {
      crackle(scene, caster.spot, WARP, 1100, 4);
      scene.flash(x, y, w * 0.8, '#a04aff', 400);
      scene.recoil(caster, { ux: -1, uy: 0 }, 0.12, 500);
    });
  },
  warplight(scene, caster) {
    const { x, y, w } = caster.spot;
    scene.gather(caster.spot, 20, '#c08aff', 200);
    scene.later(380, () => {
      scene.flash(x, y, w * 1.3, '#c08aff', 500);
      witnesses(scene, caster, (actor, i) => {
        if (actor === caster) return;
        scene.later(i * 90, () => {
          const b = actor.spot;
          scene.effect(620, (ctx, k, age) => {
            const n = Math.floor(age / 55);
            lightning(scene, ctx, x, y, b.x, b.y, ['#ff6ad8', '#6ae8ff', '#ffe86a', '#9a6aff'][(n + i) % 4], n + i * 7, 1 - k * 0.8, 0.045);
          });
          scene.recoil(actor, { ux: Math.sign(b.x - x), uy: Math.sign(b.y - y) }, 0.12);
          crackle(scene, b, PINK, 700, 3);
        });
      });
    });
  },
  backlash(scene, caster) {
    const { x, y, w } = caster.spot;
    scene.gather(caster.spot, 24, '#a04aff', 260);
    scene.later(460, () => {
      scene.flash(x, y - w * 0.2, w * 0.9, '#d8a0ff', 460);
      scene.recoil(caster, { ux: -1, uy: 0 }, 0.26, 700);
      crackle(scene, caster.spot, '#d8a0ff', 900, 5);
      scene.quake(0.08, 300);
    });
  },
  'locked-in'(scene, caster) {
    const { x, y, w } = caster.spot;
    scene.effect(2300, (ctx, k) => {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.8 * envelope(k, 5, 0.8);
      ctx.strokeStyle = '#b48aff';
      ctx.lineWidth = scene.cellPx * 0.045;
      for (let i = 0; i < 4; i++) {
        const r = w * (1.3 - 0.7 * smooth(k * 3));
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * (0.3 + 0.1 * Math.sin(k * 8 + i)), i * 0.785 + k * 1.5 * (i % 2 ? 1 : -1), 0, TAU);
        ctx.stroke();
      }
    });
    scene.later(700, () => scene.motion(caster, 'land', 250));
  },
  shockwave(scene, caster) {
    const { x, y } = caster.spot;
    const cell = scene.cellPx;
    scene.gather(caster.spot, 20, '#a04aff', 200);
    scene.later(400, () => {
      scene.quake(0.17, 560);
      scene.flash(x, y, cell * 1.7, '#e8d8ff', 460);
      scene.ring(x, y, cell * 0.2, cell * 4.6, '#d8c0ff', 800, 0.22);
      scene.dust(x, y, cell * 3, 30);
      witnesses(scene, caster, (actor) => {
        if (actor === caster) return;
        const dx = actor.spot.x - x;
        const dy = actor.spot.y - y;
        const d = Math.hypot(dx, dy) || 1;
        scene.later(200, () => scene.recoil(actor, { ux: dx / d, uy: dy / d }, 0.42, 620));
      });
    });
  },
  'blood-rain'(scene, caster) {
    const { x, y } = caster.spot;
    const cell = scene.cellPx;
    mood(scene, '#2a0206', 0.6, 2900);
    const drops = 150;
    // Une seule boucle pour toute la pluie : la goutte tombe, puis s'étale.
    scene.effect(2900, (ctx, _k, age) => {
      ctx.strokeStyle = '#ff2a34';
      ctx.lineWidth = cell * 0.04;
      ctx.beginPath();
      for (let i = 0; i < drops; i++) {
        const k = (age - 2000 * i / drops) / 230;
        if (k <= 0 || k >= 1) continue;
        const px = x + cell * (11 * hash(i) - 5.5);
        const py = y + cell * (6 * hash(i * 3) - 3) - cell * 2 * (1 - k);
        ctx.moveTo(px, py);
        ctx.lineTo(px, py - cell * 0.5);
      }
      ctx.stroke();
      ctx.fillStyle = '#c0141d';
      for (let i = 0; i < drops; i++) {
        const k = (age - 2000 * i / drops - 230) / 900;
        if (k <= 0 || k >= 1) continue;
        ctx.globalAlpha = 0.8 * (1 - k);
        ctx.beginPath();
        ctx.ellipse(x + cell * (11 * hash(i) - 5.5), y + cell * (6 * hash(i * 3) - 3), cell * 0.16 * easeOut(k * 4), cell * 0.09 * easeOut(k * 4), 0, 0, TAU);
        ctx.fill();
      }
    });
  },
  // Le psyker glisse hors du temps. Son pion reste en place : c'est le MJ qui le retire.
  timeslip(scene, caster) {
    const { x, y, w } = caster.spot;
    const double = doubleOf(scene, caster);
    scene.effect(1300, (ctx, k) => {
      for (let i = 1; i < 5; i++) double(ctx, x + w * 0.36 * i * smooth(k * 2), y, (0.7 - i * 0.12) * (1 - k));
    });
    scene.later(260, () => {
      scene.ring(x, y, w * 0.9, w * 0.01, '#7ae0ff', 600, 0.08);
      scene.flash(x, y, w * 0.9, '#7ae0ff', 400);
      tint(scene, caster.spot, '#0a2a38', 0.8, 1900);
    });
    scene.effect(1600, (ctx, k) => {
      ctx.globalAlpha = 0.8 * (1 - smooth((k - 0.7) / 0.3));
      ctx.strokeStyle = '#7ae0ff';
      ctx.lineWidth = w * 0.028;
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = i * TAU / 12;
        ctx.moveTo(x + Math.cos(a) * w * 0.52, y + Math.sin(a) * w * 0.52);
        ctx.arc(x, y, w * 0.52, a, a + 0.3);
      }
      ctx.stroke();
    }, { delay: 700 });
  },
  // Le démon lui-même est un pion que le MJ pose : il sort de la déchirure s'il arrive ensuite.
  emergence(scene, caster) {
    const { x, y, w } = caster.spot;
    const cell = scene.cellPx;
    mood(scene, '#3a0a4a', 0.4, 2400);
    tear(scene, x + w * 0.5 + cell, y - cell * 0.2, cell, 1700);
    scene.quake(0.07, 900);
    scene.expectSummon('#ff4ac8');
  },
  cataclysm(scene, caster) {
    const { x, y, w } = caster.spot;
    const cell = scene.cellPx;
    for (const color of ['#a04aff', '#ff4ac8', '#4ac8ff']) scene.gather({ x, y, w: w * 1.6 }, 13, color, 400);
    scene.effect(700, (ctx, k) => scene.pen.light(ctx, x, y, cell * 1.4 * k, '#ffffff', k));
    scene.later(690, () => {
      mood(scene, '#f4e0ff', 0.7, 700);
      blast(scene, x, y, cell * 3.6, '#b45aff');
      scene.quake(0.24, 800);
      cracks(scene, caster.spot, cell * 3);
      witnesses(scene, caster, (actor) => {
        if (actor !== caster) scene.recoil(actor, { ux: Math.sign(actor.spot.x - x), uy: Math.sign(actor.spot.y - y) }, 0.45, 700);
      });
    });
  },
  daemonhost: possessed,
  'eye-of-terror'(scene, caster) {
    const { x, y } = caster.spot;
    const cell = scene.cellPx;
    mood(scene, '#4a0a5a', 0.6, 3300);
    scene.quake(0.12, 2600);
    scene.effect(3200, (ctx, k) => {
      const alpha = envelope(k, 3, 0.82);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineWidth = cell * 0.09;
      ctx.globalAlpha = 0.5 * alpha;
      for (let j = 0; j < 6; j++) {
        ctx.strokeStyle = ['#ff4ac8', '#a04aff', '#4ac8ff'][j % 3];
        ctx.beginPath();
        for (let i = 0; i <= 50; i++) {
          const a = i * 0.13 + j * TAU / 6 + k * 7;
          const r = cell * 3.1 * alpha * (1 - i / 56);
          ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.62);
        }
        ctx.stroke();
      }
      ctx.restore();
      scene.pen.light(ctx, x, y, cell * 1.7 * alpha, '#ff4ac8', 0.9);
      ctx.translate(x, y);
      ctx.scale(1, smooth(k * 3 - 0.6));
      scene.pen.shape(ctx, 'oeil', 0, 0, cell * 2.5, '#12021a', alpha);
      scene.pen.shape(ctx, 'oeil', 0, 0, cell * 2.3, '#ffb0f0', alpha);
    }, { under: true });
  },
};

/** @template T @param {Record<string, T>} table @param {unknown} key @returns {T|null} */
export const pick = (table, key) => (typeof key === 'string' && Object.hasOwn(table, key) ? table[key] : null);

/**
 * Sort ou pouvoir psychique (contrat §9.4), avec le phénomène ou le péril qu'il entraîne. Une magie d'un autre jeu passe telle quelle.
 * @param {ArcaneScene} scene @param {Actor} caster @param {Victim[]} victims @param {Area|null} area
 * @param {{ domain?: string, form?: string, outcome?: string, mishap?: string, push?: boolean, phenomenon?: string, peril?: string }} op
 */
export function playPsychic(scene, caster, victims, area, op) {
  const discipline = pick(DISCIPLINES, op.domain);
  const omen = pick(PHENOMENA, op.phenomenon);
  const peril = pick(PERILS, op.peril);
  // Un phénomène envoyé seul : pas de sort à montrer.
  const alone = (omen || peril) && !op.domain && !op.form;
  if (discipline || op.push === true) {
    eyes(scene, caster, discipline?.color ?? WARP);
    crackle(scene, caster.spot, WARP, 620, 3);
  }
  if (op.push === true) pushed(scene, caster);
  if (op.form === 'sustain' && op.outcome === 'cast') sustain(scene, caster, victims, discipline?.color ?? WARP);
  else if (op.form === 'purge' && op.outcome === 'cast') purge(scene, caster);
  else if (!alone) {
    // Une discipline a son propre dessin : sans forme précise, il se joue sur chaque cible, ou sur le psyker.
    const plain = discipline && !op.form;
    playSpell(scene, caster, plain && !victims.length ? [{ actor: caster, damage: null }] : victims, area, plain ? { ...op, form: 'missile' } : op, discipline);
  }
  const after = alone ? 0 : 500;
  if (omen) scene.later(after, () => omen(scene, caster));
  if (peril) scene.later(after, () => peril(scene, caster));
}

// ── Traits de créature ─────────────────────────────────────────────────────────────────────────

/** @type {Record<string, (scene: ArcaneScene, actor: Actor) => void>} */
const TRAITS = {
  // Le corps se tord, des excroissances poussent et un œil s'ouvre.
  mutation(scene, actor) {
    const { x, y, w } = actor.spot;
    scene.gather(actor.spot, 12, '#c03aff', 500);
    scene.gather(actor.spot, 12, '#5aff8a', 600);
    scene.later(200, () => scene.motion(actor, 'warped', 1500, { force: 1 }));
    scene.effect(2100, (ctx, k) => {
      const grown = smooth(k * 2.5) * (1 - smooth((k - 0.8) / 0.2));
      ctx.save();
      ctx.lineCap = 'round';
      ctx.globalAlpha = grown;
      for (let j = 0; j < 5; j++) {
        const at = (/** @type {number} */ n) => {
          const r = w * (0.4 + 0.07 * n * grown);
          const a = j * TAU / 5 + 0.4 + Math.sin(n * 0.5 + k * 13 + j) * 0.2;
          return /** @type {[number, number]} */ ([x + Math.cos(a) * r, y + Math.sin(a) * r]);
        };
        for (const [color, width] of /** @type {[string, number][]} */ ([['#1a0420', 0.12], ['#a04ab8', 0.075]])) {
          ctx.strokeStyle = color;
          for (let i = 1; i <= 8; i++) {
            ctx.lineWidth = w * width * (1 - i / 10);
            ctx.beginPath();
            ctx.moveTo(...at(i - 1));
            ctx.lineTo(...at(i));
            ctx.stroke();
          }
        }
      }
      ctx.restore();
      scene.pen.shape(ctx, 'oeil', x + w * 0.16, y + w * 0.18, w * 0.3, '#b8ff6a', grown);
    });
  },
  possession: possessed,
  // Une colonne dorée arrache l'ombre du corps, puis la dissout.
  exorcism(scene, actor) {
    const { x, y, w } = actor.spot;
    const double = doubleOf(scene, actor);
    scene.motion(actor, 'cower', 1000);
    scene.effect(1900, (ctx, k) => {
      const alpha = 0.55 * (1 - smooth((k - 0.55) / 0.45));
      const half = w * 0.62 * easeOut(k * 3);
      ctx.globalCompositeOperation = 'lighter';
      for (const [wide, color] of /** @type {[number, string][]} */ ([[1, '#ffe08a'], [0.55, '#ffe08a'], [0.2, '#ffffff']])) {
        ctx.globalAlpha = alpha * 0.6;
        ctx.fillStyle = color;
        ctx.fillRect(x - half * wide, y - w * 5, half * wide * 2, w * 5.3);
      }
    });
    scene.effect(1500, (ctx, k) => {
      const up = smooth((k - 0.2) * 1.4);
      const alpha = Math.min(1, k * 6);
      const top = y - w * 1.2 * up;
      double(ctx, x + Math.sin(k * 26) * w * 0.05, top, 0.55 * alpha, 1 + 0.25 * up, 1 + 0.4 * up);
      scene.pen.light(ctx, x, top, w * 0.85, '#c03aff', 0.6 * alpha);
    });
    scene.later(1450, () => {
      scene.flash(x, y - w * 1.2, w, '#c03aff', 420);
      scene.burst(x, y - w * 1.2, w, 30, ['#c03aff', '#ffe08a', '#ffffff'], { speed: 3 });
    });
  },
  // Le noir se fait, deux lueurs s'ouvrent, puis la créature surgit.
  reveal(scene, actor) {
    const { x, y, w } = actor.spot;
    mood(scene, '#020104', 0.8, 1700);
    tint(scene, actor.spot, '#020104', 0.96, 1200);
    scene.effect(1000, (ctx, k) => {
      const alpha = Math.min(1, k * 4);
      for (const side of [-1, 1]) scene.pen.light(ctx, x + side * w * 0.14, y - w * 0.1, w * 0.16 * smooth(k * 3), '#c8ffd0', alpha);
    }, { delay: 150 });
    scene.later(1150, () => {
      scene.motion(actor, 'loom', 1200);
      scene.quake(0.2, 700);
      scene.ring(x, y, w * 0.4, w * 2.2, '#7ae0b0', 700, 0.12);
      scene.dust(x, y + w * 0.3, w * 1.2, 20);
    });
  },
  // La silhouette se fond dans une ombre ; le MJ retire ensuite le pion.
  vanish(scene, actor) {
    const { x, y, w } = actor.spot;
    scene.cloud(actor.spot, 16, '#4a3a7a', { alpha: 0.5, life: 1500 });
    tint(scene, actor.spot, '#0c0818', 0.92, 2400);
    scene.effect(2000, (ctx, k) => {
      ctx.globalAlpha = Math.sin(Math.PI * k) * 0.9;
      ctx.strokeStyle = '#d8d0ff';
      ctx.lineWidth = w * 0.022;
      ctx.beginPath();
      for (let i = 0; i < 14; i++) {
        const a = i * TAU / 14;
        ctx.moveTo(x + Math.cos(a) * w * 0.5, y + Math.sin(a) * w * 0.5);
        ctx.arc(x, y, w * 0.5, a, a + 0.25);
      }
      ctx.stroke();
    });
  },
};

/** Trait dessiné ici ; faux s'il ne l'est pas. @param {ArcaneScene} scene @param {Actor} actor @param {{ trait?: string }} op */
export function playWarpTrait(scene, actor, op) {
  const draw = pick(TRAITS, op.trait);
  draw?.(scene, actor);
  return draw !== null;
}

// ── Destin ─────────────────────────────────────────────────────────────────────────────────────

/** Pièce d'or à étoile, sans la comète de Warhammer. Brûlée, elle s'enflamme et protège. @param {ArcaneScene} scene @param {Actor} actor @param {boolean} burnt */
function destiny(scene, actor, burnt) {
  const { x, y, w } = actor.spot;
  const cell = scene.cellPx;
  const gold = '#ffd86a';
  const top = y - w * 1.02;
  scene.effect(burnt ? 2300 : 1500, (ctx, k, age) => {
    const alpha = envelope(k, 6, 0.75);
    const alight = burnt && k > 0.3;
    scene.pen.light(ctx, x, top, cell * (burnt ? 0.95 : 0.6), alight ? '#ff6a1f' : gold, alpha);
    ctx.save();
    ctx.translate(x, top);
    ctx.scale(Math.cos((1 - smooth(k * 2)) * 14), 1);
    ctx.globalAlpha = alpha;
    disc(ctx, 0, 0, cell * 0.27, '#6a4a10');
    disc(ctx, 0, 0, cell * 0.235, gold);
    ctx.strokeStyle = '#6a4a10';
    ctx.lineWidth = cell * 0.02;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const r = cell * (i % 2 ? 0.07 : 0.17);
      ctx.lineTo(Math.cos(i * TAU / 16) * r, Math.sin(i * TAU / 16) * r);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
    if (alight) scene.pen.flame(ctx, x, top, cell * 0.5, alpha, age, 0);
  });
  scene.later(burnt ? 1100 : 650, () => {
    const color = burnt ? '#ff9a3a' : gold;
    scene.rise(actor.spot, 24, color);
    scene.ring(x, y, w * 0.4, w * (burnt ? 1.7 : 1.1), color, 650, 0.08);
    scene.motion(actor, 'land', 380);
    scene.label(actor, burnt ? 'Destin brûlé' : 'Destin', '#ffe9a8', 1.1);
    if (!burnt) return;
    scene.quake(0.07, 300);
    bubble(scene, actor.spot, gold, 1100);
  });
}

/** Point dessiné ici ; faux s'il ne l'est pas. @param {ArcaneScene} scene @param {Actor} actor @param {{ point?: string }} op */
export function playDestiny(scene, actor, op) {
  if (op.point !== 'destiny' && op.point !== 'destiny-burnt') return false;
  destiny(scene, actor, op.point === 'destiny-burnt');
  return true;
}

// ── Actions ────────────────────────────────────────────────────────────────────────────────────

/** Un fil d'or va de l'aide à l'aidé, qui s'illumine. @param {ArcaneScene} scene @param {Actor} actor @param {Actor} ally */
function aid(scene, actor, ally) {
  const a = actor.spot;
  const b = ally.spot;
  const cell = scene.cellPx;
  scene.effect(1500, (ctx, k) => {
    const reach = easeOut(k * 3);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#ffe08a';
    ctx.lineCap = 'round';
    for (const [width, alpha] of [[0.09, 0.3], [0.03, 1]]) {
      ctx.globalAlpha = alpha * (1 - smooth((k - 0.7) / 0.3));
      ctx.lineWidth = cell * width;
      ctx.beginPath();
      for (let i = 0; i <= 20; i++) {
        const u = i / 20 * reach;
        ctx.lineTo(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u - Math.sin(Math.PI * u) * cell * 0.55);
      }
      ctx.stroke();
    }
  });
  scene.later(480, () => boon(scene, ally, '#ffe08a'));
}

/** Des bandages s'enroulent, une onde chaude. @param {ArcaneScene} scene @param {Actor} patient */
function bandage(scene, patient) {
  const { x, y, w } = patient.spot;
  scene.effect(1700, (ctx, k) => {
    ctx.globalAlpha = 1 - smooth((k - 0.75) / 0.25);
    ctx.beginPath();
    ctx.arc(x, y, w * 0.5, 0, TAU);
    ctx.clip();
    for (let i = -1; i <= 1; i++) {
      const length = clamp(k * 5 - (i + 1) * 0.6);
      if (length <= 0) continue;
      ctx.save();
      ctx.translate(x, y + i * w * 0.14);
      ctx.rotate(i * 0.22 - 0.2);
      beam(ctx, w, [[-0.55, 0], [-0.55 + 1.1 * length, 0]], '#efe8da', 0.1);
      ctx.restore();
    }
  });
  scene.later(700, () => {
    scene.ring(x, y, w * 0.4, w, '#ffe9c0', 700, 0.05);
    scene.rise(patient.spot, 14, '#ffe2a8');
    scene.motion(patient, 'land', 320);
  });
}

/** Trois chevrons filent au-dessus du pion, qui bondit. @param {ArcaneScene} scene @param {Actor} actor */
function takeInitiative(scene, actor) {
  const { x, y, w } = actor.spot;
  scene.motion(actor, 'levitate', 620, { force: 0.3 });
  scene.later(600, () => {
    scene.ring(x, y, w * 0.4, w * 1.2, '#ffd24a', 460, 0.09);
    scene.dust(x, y + w * 0.3, w, 10);
  });
  scene.effect(1500, (ctx, k) => {
    ctx.strokeStyle = '#ffd24a';
    ctx.lineWidth = w * 0.085;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < 3; i++) {
      const f = clamp(k * 1.8 - i * 0.16);
      const top = y - w * (0.55 + 0.85 * easeOut(f));
      ctx.globalAlpha = Math.sin(Math.PI * f);
      ctx.beginPath();
      ctx.moveTo(x - w * 0.26, top + w * 0.17);
      ctx.lineTo(x, top);
      ctx.lineTo(x + w * 0.26, top + w * 0.17);
      ctx.stroke();
    }
  });
}

/** Un rouage lumineux et des colonnes de 0 et de 1. @param {ArcaneScene} scene @param {Actor} actor */
function binary(scene, actor) {
  const { x, y, w } = actor.spot;
  const color = '#ff8a3a';
  scene.effect(2000, (ctx, k) => {
    const alpha = envelope(k, 5, 0.75);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(k * 3);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.6 * alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = w * 0.07;
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const r = w * (i % 6 < 3 ? 0.92 : 0.76);
      ctx.lineTo(Math.cos(i * TAU / 48) * r, Math.sin(i * TAU / 48) * r);
    }
    ctx.stroke();
    ctx.restore();
    ctx.font = `800 ${w * 0.18}px monospace`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd0a0';
    for (let i = 0; i < 30; i++) {
      const f = (k * 1.6 + hash(i)) % 1;
      ctx.globalAlpha = alpha * Math.sin(Math.PI * f);
      ctx.fillText(hash(i + Math.floor(k * 14)) > 0.5 ? '1' : '0', x + (hash(i * 3) - 0.5) * w * 2, y + w * (0.75 - f * 1.8));
    }
  });
}

/** Un circuit vert relie les pions connectés, deux à deux, chaque lien à son propre lieu. @param {ArcaneScene} scene @param {Actor[]} actors */
function noosphere(scene, actors) {
  const color = '#5af0c0';
  const cell = scene.cellPx;
  actors.forEach((actor, i) => {
    const { x, y, w } = actor.spot;
    scene.within(scene.placeOf(actor), () => scene.effect(2300, (ctx, k) => {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = envelope(k, 5, 0.8);
      ctx.strokeStyle = color;
      ctx.lineWidth = cell * 0.03;
      ctx.beginPath();
      for (let s = 0; s <= 6; s++) ctx.lineTo(x + Math.cos(s * TAU / 6) * w * 0.62, y + Math.sin(s * TAU / 6) * w * 0.62);
      ctx.stroke();
    }));
    for (const other of actors.slice(i + 1)) {
      const b = other.spot;
      const half = (x + b.x) / 2;
      scene.within(scene.placeOf(actor, other), () => scene.effect(2300, (ctx, k) => {
        const alpha = envelope(k, 5, 0.8);
        const drawn = smooth(k * 3 - 0.2 * i) * 3;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.7 * alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = cell * 0.022;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (half - x) * Math.min(1, drawn), y);
        if (drawn > 1) ctx.lineTo(half, y + (b.y - y) * Math.min(1, drawn - 1));
        if (drawn > 2) ctx.lineTo(half + (b.x - half) * (drawn - 2), b.y);
        ctx.stroke();
        ctx.restore();
        if (drawn < 3) return;
        const f = (k * 3 + i * 0.3) % 1;
        scene.pen.light(ctx, f < 0.5 ? x + (half - x) * f * 2 : half + (b.x - half) * (f * 2 - 1), f < 0.5 ? y : b.y, cell * 0.13, '#c0ffe8', alpha);
      }));
    }
  });
}

/** Action dessinée ici ; faux si elle ne l'est pas. @param {ArcaneScene} scene @param {Actor} actor @param {{ actor: Actor }[]} victims @param {{ action?: string }} op */
export function playSupport(scene, actor, victims, op) {
  const others = victims.map((v) => v.actor).filter((a) => a !== actor);
  const onEach = (/** @type {(other: Actor) => void} */ run) => { for (const other of others) scene.within(scene.placeOf(actor, other), () => run(other)); };
  switch (op.action) {
    case 'aid':
      onEach((ally) => aid(scene, actor, ally));
      return true;
    case 'first-aid':
      if (others.length) onEach((patient) => {
        const dx = patient.spot.x - actor.spot.x;
        const dy = patient.spot.y - actor.spot.y;
        const d = Math.hypot(dx, dy) || 1;
        scene.motion(actor, 'lunge', 460, { ux: dx / d, uy: dy / d, force: actor.spot.w * 0.3 });
        scene.later(260, () => bandage(scene, patient));
      });
      else bandage(scene, actor);
      return true;
    case 'initiative': takeInitiative(scene, actor); return true;
    case 'rite':
      binary(scene, actor);
      if (others.length) onEach((ally) => scene.later(700, () => boon(scene, ally, '#ff8a3a')));
      else scene.later(700, () => boon(scene, actor, '#ff8a3a'));
      return true;
    case 'noosphere': noosphere(scene, [actor, ...others]); return true;
    default: return false;
  }
}
