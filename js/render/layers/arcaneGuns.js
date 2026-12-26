// @ts-check

import { beam, blast, cracks, disc, kick, muzzle, plate } from './arcaneArms.js';
import { bubble, lightning } from './arcaneMagic.js';
import { TAU, clamp, easeOut, hash, overshoot, smooth } from './arcaneStates.js';

/**
 * Rendu « Arcane » de la vue joueurs, lot 3 de la liste commune des effets : armes modernes et futuristes, lames
 * énergétiques, champs de force et boucliers (contrat de liaison §9.3). Dessinées pour Imperium Maledictum ; rien ici
 * n'est propre à un jeu, c'est l'outil MJ qui choisit la famille.
 *
 * Mêmes règles que `arcaneArms.js` : la scène a vérifié les pions, et tout coup porte à `IMPACT_LIMIT` au plus tard.
 *
 * @typedef {import('./arcane.js').ArcaneScene} ArcaneScene
 * @typedef {import('./arcane.js').Actor} Actor
 * @typedef {import('./arcane.js').Spot} Spot
 * @typedef {import('./arcaneArms.js').Arm} Arm
 * @typedef {import('./arcaneArms.js').Shot} Shot
 * @typedef {import('./arcaneArms.js').Line} Line
 * @typedef {{ x: number, y: number }} Point
 * @typedef {CanvasRenderingContext2D} Ctx
 */

const BLOOD = ['#e0242e', '#a5121b'];
const BRASS = '#e0b050';
const SMOKE = '#a8a4ac';
const TRACER = '#ffd890';

// ── Briques ────────────────────────────────────────────────────────────────────────────────────

/** Point voisin de `end`, décalé de part et d'autre de l'axe. @param {Shot} shot @param {number} i @param {number} spread en largeurs de pion @returns {Spot} */
function scatter({ end }, i, spread) {
  return { x: end.x + (hash(i * 3 + 1) - 0.5) * end.w * spread, y: end.y + (hash(i * 7 + 2) - 0.5) * end.w * spread, w: end.w };
}

/** Balle traçante : un trait court file jusqu'au but. @param {ArcaneScene} scene @param {Point} from @param {Point} to @param {string} color @param {number} [life] @param {number} [width] en cases */
function tracer(scene, from, to, color, life = 90, width = 0.035) {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  scene.effect(life, (ctx, k) => {
    const head = distance * k;
    ctx.translate(from.x, from.y);
    ctx.rotate(angle);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const [size, ink, alpha] of /** @type {[number, string, number][]} */ ([[3, color, 0.35], [1, '#ffffff', 0.95]])) {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = ink;
      ctx.lineWidth = scene.cellPx * width * size;
      ctx.beginPath();
      ctx.moveTo(Math.max(0, head - scene.cellPx * 0.7), 0);
      ctx.lineTo(head, 0);
      ctx.stroke();
    }
  });
}

/** Rayon droit et bref. @param {ArcaneScene} scene @param {Point} from @param {Point} to @param {string} color @param {number} life @param {number} width en cases @param {number} [delay] */
function ray(scene, from, to, color, life, width, delay = 0) {
  scene.effect(life, (ctx, k) => {
    const alpha = 1 - k * k;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const [size, ink, strength] of /** @type {[number, string, number][]} */ ([[3.2, color, 0.35], [1.2, color, 1], [0.45, '#ffffff', 1]])) {
      ctx.globalAlpha = strength * alpha;
      ctx.strokeStyle = ink;
      ctx.lineWidth = scene.cellPx * width * size;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
  }, { delay });
}

/** Éclair de bouche, douille et filet de fumée. @param {Shot} shot @param {number} size @param {number} i numéro du coup @param {{ casing?: boolean, color?: string }} [options] */
function report({ scene, line }, size, i, { casing = true, color = '#ffcf6a' } = {}) {
  const { x, y } = muzzle(line);
  const cell = scene.cellPx;
  scene.effect(110, (ctx, k) => {
    scene.pen.light(ctx, x, y, cell * 0.5 * size, color, 1 - k);
    ctx.translate(x, y);
    ctx.rotate(line.angle);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = '#fff4d0';
    ctx.beginPath();
    for (let j = 0; j < 10; j++) {
      const r = cell * size * (j % 2 ? 0.05 : j ? 0.16 : 0.42);
      ctx.lineTo(Math.cos(j * TAU / 10) * r, Math.sin(j * TAU / 10) * r);
    }
    ctx.fill();
  });
  scene.cloud({ x, y, w: cell * 0.35 * size }, 2, SMOKE, { alpha: 0.2, life: 500 });
  if (!casing) return;
  const { a } = line;
  scene.effect(620, (ctx, k) => {
    ctx.translate(a.x + cell * (0.1 - 0.5 * k * (0.7 + 0.5 * hash(i))), a.y - a.w * 0.2 - cell * 0.55 * Math.sin(Math.PI * Math.min(1, k * 1.3)) + cell * 0.4 * k);
    ctx.rotate(k * 15 + i);
    ctx.globalAlpha = 1 - smooth((k - 0.7) / 0.3);
    beam(ctx, cell, [[-0.045, 0], [0.045, 0]], BRASS, 0.03);
  });
}

/** Coups d'arme à feu espacés, le dernier à l'impact. @param {Shot} shot @param {number} count @param {number} spread @param {{ color?: string, size?: number, impact?: number }} [options] */
function volley(shot, count, spread, { color = TRACER, size = 1, impact = 390 } = {}) {
  const { scene, line } = shot;
  const pace = count > 1 ? (impact - 130) / (count - 1) : 0;
  for (let i = 0; i < count; i++) {
    const to = scatter(shot, i, spread);
    const at = impact - 90 - (count - 1 - i) * pace;
    scene.later(at, () => {
      kick(shot, 0.05 * size);
      report(shot, size, i);
      tracer(scene, muzzle(line), to, color);
    });
    scene.later(at + 90, () => scene.burst(to.x, to.y, to.w, 9, ['#ffd86a', '#ff7a4a'], { angle: line.angle, spread: 2.2, speed: 2.6 }));
  }
}

/** Arcs qui courent autour d'un pion. @param {ArcaneScene} scene @param {Spot} spot @param {string} color @param {number} life @param {number} count */
export function crackle(scene, { x, y, w }, color, life, count) {
  const r = w * 0.55;
  scene.effect(life, (ctx, k, age) => {
    const step = Math.floor(age / 65);
    for (let i = 0; i < count; i++) {
      const from = TAU * hash(step * 9 + i);
      const to = from + 0.9 + hash(step + i);
      lightning(scene, ctx, x + Math.cos(from) * r, y + Math.sin(from) * r, x + Math.cos(to) * r, y + Math.sin(to) * r, color, step * 5 + i, 1 - k * k, 0.022);
    }
  });
}

/** Le pion prend une teinte, puis la perd. @param {ArcaneScene} scene @param {Spot} spot @param {string} color @param {number} strength @param {number} life */
export function tint(scene, { x, y, w }, color, strength, life) {
  scene.effect(life, (ctx, k) => {
    ctx.globalAlpha = strength * Math.min(1, k * 5) * (1 - smooth((k - 0.65) / 0.35));
    disc(ctx, x, y, w * 0.49, color);
  });
}

/** Braise qui refroidit sur le corps ou au sol. @param {ArcaneScene} scene @param {Point} at @param {number} radius @param {string[]} colors du plus chaud au plus froid @param {number} life */
function glowing(scene, { x, y }, radius, colors, life) {
  scene.effect(life, (ctx, k) => scene.pen.light(ctx, x, y, radius, colors[Math.min(colors.length - 1, Math.floor(k * colors.length))], 1 - smooth(k)));
}

// ── Armes de tir ───────────────────────────────────────────────────────────────────────────────

/** Boule de plasma ; `f` grossit un tir surchargé. @param {Shot} shot @param {number} f */
function plasmaBall({ scene, line, end }, f) {
  const cell = scene.cellPx;
  const color = '#4ab8ff';
  const from = muzzle(line);
  scene.gather({ ...from, w: cell * 0.5 }, 14, color, 60);
  scene.shoot(from, end, 260, color, (ctx, x, y) => {
    scene.pen.light(ctx, x, y, cell * 0.42 * f, color);
    scene.pen.light(ctx, x, y, cell * 0.22 * f, '#ffffff');
  }, { delay: 140, trail: 0.2 * f });
}

/** @param {Shot} shot @param {number} f */
function plasmaSplash({ scene, end }, f) {
  const cell = scene.cellPx;
  scene.flash(end.x, end.y, cell * 1.2 * f, '#4ab8ff', 520);
  scene.ring(end.x, end.y, 0, cell * 0.9 * f, '#c0f0ff', 460, 0.12);
  scene.burst(end.x, end.y, cell, 26, ['#4ab8ff', '#ffffff'], { speed: 3 });
  scene.quake(0.07 * f, 280);
  glowing(scene, { x: end.x, y: end.y + cell * 0.1 }, cell * 0.6 * f, ['#4ab8ff', '#ff7a2a', '#ff7a2a'], 1500);
}

/** @type {Record<string, Arm>} */
const GUNS = {
  laser: {
    impact: 330,
    push: 0.08,
    launch(shot) {
      const { scene, line } = shot;
      const cell = scene.cellPx;
      for (const i of [0, 1]) {
        const to = { x: shot.end.x - line.ux * shot.end.w * 0.2, y: shot.end.y + (i - 0.5) * shot.end.w * 0.24 };
        scene.later(120 + i * 210, () => {
          ray(scene, muzzle(line), to, '#ff3a30', 190, 0.05);
          scene.flash(to.x, to.y, cell * 0.5, '#ff5a3a', 240);
          scene.burst(to.x, to.y, cell * 0.8, 8, ['#ffb08a', '#ff4a30']);
          // La brûlure fume.
          scene.effect(1300, (ctx, k) => {
            ctx.globalAlpha = 1 - smooth((k - 0.5) * 2);
            disc(ctx, to.x, to.y, cell * 0.06, '#160a0a');
            scene.pen.light(ctx, to.x, to.y, cell * 0.12, '#ff5a20', 1 - k);
          });
          scene.cloud({ ...to, w: cell * 0.25 }, 3, '#8a8690', { alpha: 0.3, rise: 1.4, life: 900 });
        });
      }
    },
  },
  // Un projectile-fusée se plante, puis explose à l'intérieur : la blessure vient avec l'explosion.
  bolter: {
    impact: 400,
    push: 0.3,
    launch(shot) {
      const { scene, line, end } = shot;
      const cell = scene.cellPx;
      scene.later(50, () => {
        kick(shot, 0.12);
        report(shot, 1.4, 0, { color: '#ffb040' });
      });
      scene.shoot(muzzle(line), end, 200, '#ff9a3a', (ctx, x, y, angle) => {
        ctx.translate(x, y);
        ctx.rotate(angle);
        scene.pen.light(ctx, -cell * 0.12, 0, cell * 0.2, '#ff9a3a');
        ctx.fillStyle = '#d8c08a';
        ctx.beginPath();
        ctx.moveTo(cell * 0.13, 0);
        for (const [px, py] of [[0.04, -0.045], [-0.08, -0.045], [-0.08, 0.045], [0.04, 0.045]]) ctx.lineTo(px * cell, py * cell);
        ctx.fill();
      }, { delay: 60, trail: 0.12 });
      scene.later(260, () => scene.burst(end.x, end.y, cell, 8, '#ffe2a0', { angle: line.angle + Math.PI, spread: 1.6 }));
    },
    end({ scene, end }) {
      const cell = scene.cellPx;
      scene.flash(end.x, end.y, cell * 1.1, '#ff7a2a', 420);
      scene.ring(end.x, end.y, cell * 0.1, cell * 0.9, '#ffb060', 380, 0.1);
      scene.cloud({ x: end.x, y: end.y, w: cell * 0.7 }, 7, '#4a4048', { alpha: 0.4 });
      scene.quake(0.09, 300);
    },
    land: ({ scene, line: { b } }) => scene.burst(b.x, b.y, b.w, 26, [BLOOD[0], '#ff9a3a', BLOOD[1]], { solid: true, speed: 3.6, gravity: 2 }),
  },
  slugs: { impact: 390, push: 0.12, launch: (shot) => volley(shot, 3, 0.5) },
  // Seize balles balaient la zone ; les autres pions touchés arrivent par `others`.
  burst: {
    impact: 260,
    push: 0.16,
    launch(shot) {
      const { scene, line, end } = shot;
      const cell = scene.cellPx;
      for (let i = 0; i < 16; i++) {
        const side = (i / 15 * 1.7 - 0.45 + (hash(i * 3) - 0.5) * 0.3) * end.w;
        const deep = (hash(i) - 0.5) * end.w * 0.7;
        const to = { x: end.x - line.uy * side + line.ux * deep, y: end.y + line.ux * side + line.uy * deep };
        scene.later(60 + i * 62, () => {
          kick(shot, 0.035);
          report(shot, 0.9, i, { casing: i % 2 === 0 });
          tracer(scene, muzzle(line), to, TRACER, 100);
        });
        scene.later(160 + i * 62, () => {
          scene.burst(to.x, to.y, cell * 0.7, 5, '#ffc46b');
          scene.dust(to.x, to.y, cell * 0.3, 2);
        });
      }
      scene.quake(0.03, 1100);
    },
  },
  sniper: {
    impact: 240,
    push: 0.3,
    launch(shot) {
      const { scene, line } = shot;
      scene.later(150, () => {
        kick(shot, 0.2);
        report(shot, 1.7, 0);
        scene.quake(0.05, 200);
        tracer(scene, muzzle(line), shot.end, '#fff0c0', 90, 0.05);
      });
    },
    // La balle ressort de la cible.
    land({ scene, line: { b, angle, ux, uy } }) {
      const out = { x: b.x + ux * b.w * 0.4, y: b.y + uy * b.w * 0.4 };
      scene.burst(out.x, out.y, b.w, 18, BLOOD, { angle, spread: 0.7, speed: 4, gravity: 2, solid: true });
      tracer(scene, out, { x: b.x + ux * b.w * 1.5, y: b.y + uy * b.w * 1.5 }, '#fff0c0', 120);
    },
  },
  plasma: {
    impact: 400,
    push: 0.24,
    launch: (shot) => plasmaBall(shot, 1),
    end: (shot) => plasmaSplash(shot, 1),
  },
  overcharge: {
    impact: 400,
    push: 0.34,
    launch(shot) {
      const { scene, attacker, line } = shot;
      const cell = scene.cellPx;
      crackle(scene, attacker.spot, '#4ab8ff', 320, 3);
      plasmaBall(shot, 1.5);
      // Puis l'arme crache vapeur et étincelles dans les mains du tireur.
      scene.later(760, () => {
        const at = muzzle(line);
        scene.cloud({ ...at, w: cell * 0.6 }, 14, '#dfeaf2', { alpha: 0.5, rise: 1.2, life: 1300 });
        scene.burst(at.x, at.y, cell * 0.7, 14, ['#4ab8ff', '#ffffff'], { speed: 2 });
        glowing(scene, at, cell * 0.45, ['#ff6a2a'], 1100);
        crackle(scene, attacker.spot, '#4ab8ff', 700, 3);
      });
    },
    end: (shot) => plasmaSplash(shot, 1.5),
  },
  melta: {
    impact: 300,
    push: 0.12,
    launch({ scene, line, end }) {
      const cell = scene.cellPx;
      const from = muzzle(line);
      const angle = Math.atan2(end.y - from.y, end.x - from.x);
      const reach = Math.hypot(end.x - from.x, end.y - from.y);
      scene.effect(850, (ctx, k) => {
        const alpha = Math.min(1, k * 7) * (1 - smooth((k - 0.6) / 0.4));
        const length = reach * easeOut(k * 5);
        ctx.translate(from.x, from.y);
        ctx.rotate(angle);
        ctx.globalCompositeOperation = 'lighter';
        for (const [wide, color, strength] of /** @type {[number, string, number][]} */ ([[0.5, '#ff5a1a', 0.28], [0.3, '#ffb04a', 0.45], [0.12, '#ffffff', 0.95]])) {
          ctx.globalAlpha = strength * alpha;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          for (let i = 0; i <= 12; i++) ctx.lineTo(length * i / 12, -cell * wide * i / 12 * (0.85 + 0.25 * Math.sin(i * 2 + k * 60)));
          for (let i = 12; i >= 0; i--) ctx.lineTo(length * i / 12, cell * wide * i / 12 * (0.85 + 0.25 * Math.sin(i * 2.3 - k * 55)));
          ctx.fill();
        }
      }, { delay: 110 });
    },
    // La cible chauffe à blanc, du métal fondu coule.
    land({ scene, line: { b } }) {
      const cell = scene.cellPx;
      glowing(scene, b, b.w * 0.85, ['#ffffff', '#ffb04a', '#ff4a1a'], 1700);
      for (let i = 0; i < 16; i++) {
        scene.grain({
          x: b.x + (hash(i) - 0.5) * b.w * 0.8, y: b.y + b.w * 0.2, vy: cell * 0.1, gravity: cell * 1.6, delay: i * 45, life: 620,
          r0: cell * 0.07, r1: cell * 0.03, color: i % 2 ? '#ff8a2a' : '#ffd86a',
        });
      }
      scene.stain(b.x, b.y + b.w * 0.25, b.w * 0.5, '#5a2a18', 900);
    },
  },
  // Cône de feu : à la différence du lance-feu à malepierre, des flammes ordinaires.
  flamer: {
    impact: 380,
    push: 0.12,
    launch({ scene, line }) {
      const cell = scene.cellPx;
      const { x, y } = muzzle(line);
      const reach = Math.max(line.distance, cell * 2);
      for (let i = 0; i < 100; i++) {
        const a = line.angle + (hash(i * 3) - 0.5) * 0.55;
        const v = reach * (1.4 + 1.6 * hash(i * 7));
        scene.grain({
          x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 1.5, delay: 60 + 8 * i, life: 560 + 260 * hash(i),
          r0: cell * 0.07, r1: cell * 0.4, alpha: 0.7, color: ['#ff6a1f', '#ffc43c', '#ff3a10'][i % 3],
        });
      }
      scene.effect(900, (ctx, k) => scene.pen.light(ctx, x, y, cell * 0.5, '#ffb04a', Math.sin(Math.PI * k)), { delay: 40 });
    },
  },
  needles: {
    impact: 400,
    push: 0.04,
    launch(shot) {
      const { scene, line, end } = shot;
      const cell = scene.cellPx;
      const needle = (/** @type {Ctx} */ ctx, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ angle) => {
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.strokeStyle = '#e8f4ff';
        ctx.lineWidth = cell * 0.02;
        ctx.beginPath();
        ctx.moveTo(-cell * 0.18, 0);
        ctx.lineTo(cell * 0.12, 0);
        ctx.stroke();
        ctx.fillStyle = '#8fe04a';
        ctx.fillRect(-cell * 0.2, -cell * 0.025, cell * 0.07, cell * 0.05);
      };
      for (let i = 0; i < 5; i++) {
        const side = (i - 2) * end.w * 0.13;
        const to = { x: end.x - line.uy * side - line.ux * end.w * 0.18 * hash(i), y: end.y + line.ux * side - line.uy * end.w * 0.18 * hash(i) };
        scene.shoot(muzzle(line), to, 160, '#c8ffa8', needle, { delay: 60 + i * 42, trail: 0.025 });
        // Elles restent plantées un instant.
        scene.effect(1300, (ctx, k) => {
          ctx.globalAlpha = 1 - smooth((k - 0.7) / 0.3);
          needle(ctx, to.x, to.y, line.angle);
        }, { delay: 220 + i * 42 });
      }
    },
    land: ({ scene, line: { b } }) => scene.later(180, () => scene.cloud({ ...b, w: b.w * 0.6 }, 7, '#5da82a', { alpha: 0.35 })),
  },
  // L'espace se resserre : la cible s'écrase, le sol se fend.
  graviton: {
    impact: 400,
    push: 0.04,
    launch({ scene, target, line, end }) {
      const cell = scene.cellPx;
      scene.effect(1500, (ctx, k) => {
        const alpha = Math.min(1, k * 6) * (1 - smooth((k - 0.75) / 0.25));
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = '#b8a0ff';
        for (let i = 0; i < 5; i++) {
          const f = (k * 2.6 + i / 5) % 1;
          const r = end.w * 1.45 * (1 - f);
          ctx.globalAlpha = alpha * f;
          ctx.lineWidth = cell * 0.05 * f;
          ctx.beginPath();
          ctx.ellipse(end.x, end.y, r, r * 0.8, 0, 0, TAU);
          ctx.stroke();
        }
      });
      if (end === line.b) scene.later(260, () => scene.motion(target, 'crushed', 900));
    },
    end({ scene, end }) {
      const cell = scene.cellPx;
      cracks(scene, { x: end.x, y: end.y + cell * 0.1 }, end.w * 1.1);
      scene.quake(0.1, 520);
      scene.dust(end.x, end.y + end.w * 0.3, end.w, 18);
    },
  },
  shuriken: {
    impact: 400,
    push: 0.08,
    launch(shot) {
      const { scene, line } = shot;
      const cell = scene.cellPx;
      for (let i = 0; i < 9; i++) {
        const to = scatter(shot, i, 0.6);
        scene.shoot(muzzle(line), to, 170, '#a8fff0', (ctx, x, y, _angle, k) => {
          ctx.translate(x, y);
          ctx.rotate(k * 40);
          ctx.fillStyle = '#d8fff8';
          ctx.beginPath();
          for (let j = 0; j < 6; j++) {
            const r = cell * (j % 2 ? 0.03 : 0.11);
            ctx.lineTo(Math.cos(j * TAU / 6) * r, Math.sin(j * TAU / 6) * r);
          }
          ctx.fill();
        }, { delay: 40 + i * 24, trail: 0.045 });
        scene.later(210 + i * 24, () => {
          scene.slash(to.x, to.y, to.w * 0.5, hash(i) * 6, '#a8fff0', 200);
          scene.burst(to.x, to.y, to.w * 0.6, 3, '#d0202a', { solid: true });
        });
      }
    },
  },
  pulse: {
    impact: 400,
    push: 0.14,
    launch(shot) {
      const { scene, line, end } = shot;
      const cell = scene.cellPx;
      const color = '#58d8ff';
      for (let i = 0; i < 3; i++) {
        const side = (i - 1) * end.w * 0.17;
        const to = { x: end.x - line.uy * side, y: end.y + line.ux * side };
        const from = muzzle(line);
        scene.later(30 + i * 105, () => {
          kick(shot, 0.04);
          scene.ring(from.x, from.y, 0, cell * 0.3, color, 200, 0.05);
          scene.shoot(from, to, 160, color, (ctx, x, y, angle) => {
            ctx.translate(x, y);
            ctx.rotate(angle);
            scene.pen.light(ctx, 0, 0, cell * 0.24, color);
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.ellipse(0, 0, cell * 0.15, cell * 0.045, 0, 0, TAU);
            ctx.fill();
          }, { trail: 0.09 });
        });
        scene.later(190 + i * 105, () => {
          scene.flash(to.x, to.y, cell * 0.6, color, 260);
          scene.ring(to.x, to.y, 0, cell * 0.45, color, 260, 0.05);
        });
      }
    },
  },
  arc: {
    impact: 200,
    push: 0.18,
    launch({ scene, line, end }) {
      const from = muzzle(line);
      scene.effect(520, (ctx, _k, age) => {
        const n = Math.floor(age / 50);
        const alpha = [1, 0.4, 1, 0.7, 0.3, 0.9, 0.5, 0.3, 0.2, 0.1][n] ?? 0.1;
        lightning(scene, ctx, from.x, from.y, end.x, end.y, '#8ac0ff', n + 3, alpha);
        lightning(scene, ctx, from.x, from.y, end.x, end.y, '#8ac0ff', n + 60, alpha * 0.5, 0.022);
        scene.pen.light(ctx, end.x, end.y, scene.cellPx, '#8ac0ff', alpha * 0.8);
      }, { delay: 110 });
    },
    land: ({ scene, line: { b } }) => crackle(scene, b, '#8ac0ff', 900, 4),
    // L'éclair saute sur le voisin.
    splash({ scene, line: { b } }, { x, y, w }) {
      scene.effect(300, (ctx, k, age) => lightning(scene, ctx, b.x, b.y, x, y, '#8ac0ff', Math.floor(age / 50) + 9, 1 - k, 0.03));
      crackle(scene, { x, y, w }, '#8ac0ff', 700, 3);
    },
  },
  phosphor: {
    impact: 390,
    push: 0.14,
    launch({ scene, line, end }) {
      const cell = scene.cellPx;
      scene.shoot(muzzle(line), end, 280, '#fff6d8', (ctx, x, y) => {
        scene.pen.light(ctx, x, y, cell * 0.3, '#fff0b0');
        scene.pen.light(ctx, x, y, cell * 0.14, '#ffffff');
      }, { delay: 110, trail: 0.12 });
    },
    // Une lumière blanche qui colle et continue de brûler.
    end({ scene, end }) {
      const cell = scene.cellPx;
      scene.flash(end.x, end.y, cell * 1.3, '#fffbe8', 560);
      for (let i = 0; i < 26; i++) {
        const a = -Math.PI / 2 + (hash(i) - 0.5) * 4;
        scene.grain({
          x: end.x, y: end.y, vx: Math.cos(a) * cell * 1.6 * hash(i * 3), vy: Math.sin(a) * cell * 1.8, gravity: cell * 3,
          life: 1100 * (0.5 + 0.6 * hash(i * 5)), r0: cell * 0.05, r1: cell * 0.012, color: i % 3 ? '#ffffff' : '#ffe890',
        });
      }
      scene.cloud({ x: end.x, y: end.y, w: cell * 0.9 }, 12, '#f2f0ea', { alpha: 0.4, rise: 1.4, life: 1600 });
      scene.effect(1700, (ctx, k, age) => {
        const alpha = 1 - smooth((k - 0.5) * 2);
        for (let i = 0; i < 5; i++) scene.pen.light(ctx, end.x + (hash(i) - 0.5) * end.w * 0.7, end.y + (hash(i * 3) - 0.5) * end.w * 0.7, cell * (0.2 + 0.05 * Math.sin(age / 30 + i)), '#fffbe0', alpha);
      });
    },
  },
  radium: {
    impact: 340,
    push: 0.12,
    launch: (shot) => volley(shot, 2, 0.4, { color: '#b8ff5a', impact: 340 }),
    // La cible luit et grésille.
    land({ scene, line: { b } }) {
      const cell = scene.cellPx;
      tint(scene, b, '#4a7a10', 0.35, 1800);
      scene.effect(1900, (ctx, k, age) => {
        const alpha = Math.min(1, k * 6) * (1 - smooth((k - 0.65) / 0.35));
        const step = Math.floor(age / 70);
        scene.pen.light(ctx, b.x, b.y, b.w * (0.85 + 0.06 * Math.sin(age / 60)), '#8aff3a', 0.7 * alpha);
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = '#d8ff9a';
        ctx.globalAlpha = alpha;
        for (let i = 0; i < 26; i++) {
          if (hash(i + step * 3) < 0.6) continue;
          const a = TAU * hash(i * 3 + step);
          const r = b.w * 0.68 * hash(i * 7 + step);
          ctx.fillRect(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r, cell * 0.025, cell * 0.025);
        }
      });
    },
  },
  rocket: {
    impact: 400,
    push: 0.4,
    launch(shot) {
      const { scene, line, end } = shot;
      const cell = scene.cellPx;
      const { a, ux, uy, angle } = line;
      const back = { x: a.x - ux * a.w * 0.55, y: a.y - uy * a.w * 0.55 };
      scene.later(40, () => {
        kick(shot, 0.08);
        scene.flash(back.x, back.y, cell * 0.7, '#ffcf6a', 200);
        scene.cloud({ ...back, w: cell * 0.6 }, 10, '#b0acb4', { alpha: 0.4 });
      });
      scene.shoot(muzzle(line), end, 350, '#ffb060', (ctx, x, y, heading) => {
        ctx.translate(x, y);
        ctx.rotate(heading);
        scene.pen.light(ctx, -cell * 0.25, 0, cell * 0.26, '#ff9a3a');
        beam(ctx, cell, [[-0.18, 0], [0.12, 0]], '#5a6248', 0.11);
        ctx.fillStyle = '#c03a2a';
        ctx.beginPath();
        ctx.moveTo(cell * 0.24, 0);
        ctx.lineTo(cell * 0.12, -cell * 0.055);
        ctx.lineTo(cell * 0.12, cell * 0.055);
        ctx.fill();
      }, { delay: 50, trail: 0.1, curve: 0.03 });
      // La traînée reste derrière le missile.
      for (let i = 0; i < 10; i++) {
        const u = i / 10;
        const at = { x: a.x + Math.cos(angle) * line.distance * u, y: a.y + Math.sin(angle) * line.distance * u };
        scene.grain({ ...at, vy: -cell * 0.1, delay: 50 + 350 * u, life: 900, r0: cell * 0.08, r1: cell * 0.28, alpha: 0.35, color: '#c8c4cc', add: false });
      }
    },
    end({ scene, end }) {
      cracks(scene, end, scene.cellPx);
      blast(scene, end.x, end.y, scene.cellPx * 1.7, '#ff7a2a');
    },
  },
  volkite: {
    impact: 230,
    push: 0.1,
    launch: ({ scene, line, end }) => ray(scene, muzzle(line), end, '#ff2a4a', 620, 0.13, 120),
    // La cible part en cendres.
    land({ scene, line: { b } }) {
      const cell = scene.cellPx;
      scene.flash(b.x, b.y, b.w, '#ff2a4a', 500);
      glowing(scene, b, b.w * 0.8, ['#ff7a2a', '#b01a1a'], 1500);
      tint(scene, b, '#1a0c0a', 0.7, 1700);
      for (let i = 0; i < 40; i++) {
        scene.grain({
          x: b.x + (hash(i) - 0.5) * b.w * 0.9, y: b.y + (hash(i * 3) - 0.5) * b.w * 0.9, vx: cell * (0.4 + 0.5 * hash(i * 5)), vy: -cell * (0.4 + 0.9 * hash(i * 7)),
          drag: 0.6, delay: i * 22, life: 900, r0: cell * 0.04, r1: cell * 0.01, color: i % 3 ? '#4a3c3a' : '#ff8a3a', add: i % 3 === 0,
        });
      }
    },
  },
};

// ── Armes de mêlée ─────────────────────────────────────────────────────────────────────────────

/** Coup de lame énergétique. @param {Shot} shot @param {string} color */
function glowingBlade({ scene, line: { b, angle } }, color) {
  scene.slash(b.x, b.y, b.w * 1.35, angle, color, 320);
  scene.slash(b.x, b.y, b.w * 1.1, angle, '#ffffff', 220);
  scene.flash(b.x, b.y, b.w * 0.8, color, 300);
}

/** @type {Record<string, Arm>} */
const BLADES = {
  chain: {
    impact: 200,
    close: true,
    push: 0.1,
    launch: ({ scene, line: { a } }) => scene.cloud({ ...a, w: a.w * 0.5 }, 3, SMOKE, { alpha: 0.2, life: 500 }),
    // La chaîne tourne et mord : étincelles et sang alternent.
    land({ scene, attacker, target, line: { b, ux, uy, angle } }) {
      const cell = scene.cellPx;
      const x = b.x - ux * b.w * 0.22;
      const y = b.y - uy * b.w * 0.22;
      scene.motion(attacker, 'grapple', 850, { ux, uy });
      scene.motion(target, 'grapple', 800, { ux: -ux * 0.3, uy: -uy * 0.3 });
      scene.effect(820, (ctx, k, age) => {
        const slip = (age / 22) % 1;
        ctx.translate(x, y);
        ctx.rotate(angle - 0.75);
        ctx.globalAlpha = 1 - smooth((k - 0.8) / 0.2);
        ctx.fillStyle = '#3a3c44';
        ctx.fillRect(-cell * 0.42, -cell * 0.075, cell * 0.84, cell * 0.15);
        ctx.fillStyle = '#e8ecf4';
        ctx.beginPath();
        for (let i = -6; i <= 6; i++) {
          for (const side of [-1, 1]) {
            const at = (i + slip * side) * cell * 0.066;
            ctx.moveTo(at, side * cell * 0.075);
            ctx.lineTo(at + side * cell * 0.045, side * cell * 0.125);
            ctx.lineTo(at + side * cell * 0.05, side * cell * 0.075);
          }
        }
        ctx.fill();
      });
      for (let i = 0; i < 11; i++) {
        scene.later(i * 70, () => scene.burst(x, y, cell, 7, i % 2 ? ['#ffd86a', '#ffffff'] : BLOOD, { solid: i % 2 === 0, angle: angle - 2.2, spread: 1.7, speed: 3.6, gravity: 4 }));
      }
      scene.quake(0.05, 800);
    },
  },
  power: {
    impact: 200,
    close: true,
    push: 0.22,
    launch: ({ scene, line }) => crackle(scene, { ...muzzle(line), w: line.a.w * 0.6 }, '#a8e0ff', 200, 2),
    land(shot) {
      const { scene, line: { b } } = shot;
      glowingBlade(shot, '#5ab8ff');
      crackle(scene, b, '#a8e0ff', 620, 4);
      scene.burst(b.x, b.y, b.w, 20, ['#5ab8ff', '#ffffff'], { speed: 3 });
      scene.quake(0.06, 220);
    },
  },
  // La lame porte la puissance du psyker : une rune éclate dans la plaie.
  force: {
    impact: 200,
    close: true,
    push: 0.2,
    launch: ({ scene, line: { a } }) => crackle(scene, a, '#b46aff', 420, 3),
    land(shot) {
      const { scene, line: { b } } = shot;
      glowingBlade(shot, '#b46aff');
      scene.rune(b.x, b.y, b.w * 0.8, '#b46aff', 900);
      scene.later(150, () => {
        scene.flash(b.x, b.y, b.w * 1.1, '#b46aff', 420);
        scene.rise(b, 18, '#d8b0ff', { height: 1.4 });
      });
    },
  },
  shock: {
    impact: 200,
    close: true,
    push: 0.12,
    launch: ({ scene, line }) => scene.flash(muzzle(line).x, muzzle(line).y, line.a.w * 0.3, '#ffe86a', 200),
    land(shot) {
      const { scene, target, line: { b } } = shot;
      glowingBlade(shot, '#ffe86a');
      crackle(scene, b, '#ffe86a', 1100, 6);
      scene.motion(target, 'cower', 900);
    },
  },
};

const ARMS = { ...GUNS, ...BLADES };

/** @param {unknown} weapon @returns {Arm|null} */
export const gunOf = (weapon) => (typeof weapon === 'string' && Object.hasOwn(ARMS, weapon) ? /** @type {Record<string, Arm>} */ (ARMS)[weapon] : null);

/** Rien ne part : deux déclics, des étincelles, une balle barrée. @param {ArcaneScene} scene @param {Actor} attacker @param {Line} line */
export function jammed(scene, attacker, line) {
  const cell = scene.cellPx;
  const at = muzzle(line);
  for (const delay of [80, 340]) {
    scene.later(delay, () => {
      scene.recoil(attacker, line, 0.03, 180);
      scene.burst(at.x, at.y, cell * 0.5, 6, ['#ffd86a', '#ffffff'], { speed: 1.6 });
      scene.ring(at.x, at.y, 0, cell * 0.3, '#d8d4dc', 240, 0.04);
    });
  }
  scene.later(380, () => {
    scene.cloud({ ...at, w: cell * 0.35 }, 7, '#8a8690', { alpha: 0.4, rise: 0.8, life: 1000 });
    scene.label(attacker, 'Enrayée', '#e8c06a');
  });
  scene.effect(1700, (ctx, k) => {
    const { x, y, w } = attacker.spot;
    const size = cell * (0.8 + 0.2 * overshoot(k * 5));
    ctx.globalAlpha = Math.min(1, k * 8) * (1 - smooth((k - 0.75) / 0.25));
    ctx.translate(x - w * 0.55, y - w * 0.75);
    ctx.scale(size, size);
    ctx.fillStyle = '#e8c06a';
    ctx.strokeStyle = '#2a1a08';
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    ctx.moveTo(-0.2, -0.07);
    ctx.lineTo(0.06, -0.07);
    ctx.quadraticCurveTo(0.2, -0.05, 0.22, 0);
    ctx.quadraticCurveTo(0.2, 0.05, 0.06, 0.07);
    ctx.lineTo(-0.2, 0.07);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#ff4a3a';
    ctx.lineWidth = 0.045;
    ctx.beginPath();
    ctx.arc(0, 0, 0.3, 0, TAU);
    ctx.moveTo(-0.21, 0.21);
    ctx.lineTo(0.21, -0.21);
    ctx.stroke();
  }, { delay: 380 });
}

// ── Champs de force et boucliers (`defence`) ───────────────────────────────────────────────────

const FIELD = '#7ad8ff';

/** Éclats plats qui s'écartent et tombent. @param {ArcaneScene} scene @param {Point} at @param {number} reach @param {number} count @param {(ctx: Ctx, i: number) => void} draw en cases */
function shards(scene, { x, y }, reach, count, draw) {
  const cell = scene.cellPx;
  scene.effect(1100, (ctx, k) => {
    ctx.globalAlpha = 1 - smooth((k - 0.5) / 0.5);
    for (let i = 0; i < count; i++) {
      const a = i * TAU / count + hash(i) * 0.4;
      const r = reach * easeOut(k * 1.3) * (0.6 + 0.6 * hash(i * 3));
      ctx.save();
      ctx.translate(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.85 + cell * 0.35 * k * k);
      ctx.rotate(k * (4 + i % 4) * (i % 2 ? 1 : -1));
      ctx.scale(cell, cell);
      draw(ctx, i);
      ctx.restore();
    }
  });
}

/**
 * Ce que la cible oppose au coup (contrat §9.3) : champ de force qui tient, qui surcharge ou qui éclaire, bouclier brisé. Faux si la valeur
 * est inconnue : le coup se joue alors comme d'ordinaire.
 * @param {ArcaneScene} scene @param {unknown} defence @param {Actor} target @param {{ ux: number, uy: number }} dir sens du coup
 */
export function playDefence(scene, defence, target, { ux, uy }) {
  const { x, y, w } = target.spot;
  const cell = scene.cellPx;
  if (defence === 'shield-broken') {
    const at = { x: x - ux * w * 0.45, y: y - uy * w * 0.45 };
    scene.flash(at.x, at.y, w * 0.7, '#dfe8f4', 260);
    scene.quake(0.08, 260);
    scene.recoil(target, { ux, uy }, 0.1);
    scene.burst(at.x, at.y, w, 16, '#dfe8f4', { speed: 3, gravity: 3 });
    shards(scene, at, w, 7, (ctx, i) => {
      ctx.fillStyle = i % 2 ? '#8a94a6' : '#5c6678';
      ctx.strokeStyle = '#dfe8f4';
      ctx.lineWidth = 0.015;
      ctx.beginPath();
      for (const [px, py] of [[-0.14, -0.1], [0.13, -0.06], [0.05, 0.15], [-0.1, 0.09]]) ctx.lineTo(px, py);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    });
    scene.label(target, 'Bouclier brisé', '#dfe8f4');
    return true;
  }
  if (defence !== 'field' && defence !== 'field-overload' && defence !== 'field-flash') return false;
  // La bulle s'allume là où le coup la frappe.
  const at = { x: x - ux * w * 0.68, y: y - uy * w * 0.68 };
  bubble(scene, target.spot, FIELD, defence === 'field' ? 1100 : 620);
  scene.flash(at.x, at.y, cell * 0.6, FIELD, 320);
  scene.burst(at.x, at.y, cell, 14, [FIELD, '#ffffff'], { angle: Math.atan2(-uy, -ux), spread: 2.2, speed: 2.4 });
  if (defence === 'field-overload') {
    scene.later(320, () => {
      scene.quake(0.07, 300);
      scene.flash(x, y, w * 1.2, FIELD, 420);
      crackle(scene, target.spot, FIELD, 1100, 5);
      shards(scene, target.spot, w * 1.5, 16, (ctx) => {
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = '#a8e6ff';
        ctx.lineWidth = 0.02;
        ctx.beginPath();
        for (let s = 0; s <= 6; s++) ctx.lineTo(Math.cos(s * TAU / 6) * 0.12, Math.sin(s * TAU / 6) * 0.12);
        ctx.stroke();
      });
      scene.cloud({ x, y, w: w * 0.6 }, 8, '#6a6672', { alpha: 0.35, rise: 1 });
      scene.label(target, 'Champ éteint', '#bfeaff');
    });
  } else if (defence === 'field-flash') {
    scene.later(100, () => {
      scene.effect(1300, (ctx, k) => {
        const reach = cell * 5;
        ctx.globalAlpha = 0.85 * (1 - easeOut(k));
        ctx.drawImage(scene.pen.glow('#fff6d8', 0.4), x - reach, y - reach, reach * 2, reach * 2);
        scene.pen.light(ctx, x, y, reach * 0.6, '#ffffff', 1 - k);
      });
      scene.ring(x, y, w * 0.5, cell * 3.5, '#fff6d8', 700, 0.12);
    });
  }
  return true;
}

// ── Recharge sans jauge ────────────────────────────────────────────────────────────────────────

/** Les cartouches se rangent une à une, puis un déclic. @param {ArcaneScene} scene @param {Actor} actor */
export function reloadMagazine(scene, actor) {
  const { x, y, w } = actor.spot;
  const cell = scene.cellPx;
  const top = y - w * 0.85;
  scene.effect(2000, (ctx, k, age) => {
    const alpha = Math.min(1, k * 8) * (1 - smooth((k - 0.82) / 0.18));
    ctx.globalAlpha = alpha * 0.85;
    ctx.fillStyle = '#17101c';
    ctx.strokeStyle = age > 1250 ? '#ffe2a0' : '#8a8494';
    ctx.lineWidth = cell * 0.02;
    plate(ctx, x - cell * 0.5, top - cell * 0.2, cell, cell * 0.4, cell * 0.08);
    ctx.fill();
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const put = easeOut(clamp((age - 200 - i * 150) / 180));
      if (put <= 0) continue;
      const cx = x + (i - 2.5) * cell * 0.145;
      const cy = top - (1 - put) * cell * 0.5;
      ctx.globalAlpha = alpha * put;
      ctx.fillStyle = '#e8b85a';
      ctx.fillRect(cx - cell * 0.04, cy - cell * 0.05, cell * 0.08, cell * 0.17);
      disc(ctx, cx, cy - cell * 0.05, cell * 0.04, '#b8683a');
    }
  });
  scene.later(1250, () => {
    scene.ring(x, top, cell * 0.1, cell * 0.7, '#ffe2a0', 320, 0.06);
    scene.burst(x, top, cell * 0.6, 10, '#ffd86a', { speed: 1.8 });
  });
}

