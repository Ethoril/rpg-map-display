// @ts-check

import { mixHex } from '../medallion.js';
import { BREATHS, blast, disc, plate } from './arcaneArms.js';
import { tint } from './arcaneGuns.js';
import { boon, bubble, burn } from './arcaneMagic.js';
import { gate } from './arcaneTraditions.js';
import { doubleOf, envelope, mood, pick } from './arcaneWarp.js';
import { TAU, clamp, easeOut, hash, overshoot, smooth } from './arcaneStates.js';

/**
 * Rendu « Arcane » de la vue joueurs, lot 4 de la liste commune des effets : Folie, démences, Souillure, Marque des ténèbres et destinée
 * (contrat de liaison §9.7), Concentration (§9.4), pouvoirs de créature (§9.6), action épique et carreau rechargé (§9.9), abri et
 * élément d'un coup (§9.3), mort explosive (§9.2).
 *
 * Aucun chiffre et aucun état ici : l'outil MJ les envoie à part, et la carte les montre quand ils changent.
 *
 * @typedef {import('./arcane.js').ArcaneScene} ArcaneScene
 * @typedef {import('./arcane.js').Actor} Actor
 * @typedef {import('./arcane.js').Spot} Spot
 * @typedef {import('./arcaneArms.js').Line} Line
 * @typedef {import('./arcaneMagic.js').Victim} Victim
 * @typedef {CanvasRenderingContext2D} Ctx
 */

const BLOOD = ['#e0242e', '#a5121b', '#7a0b10'];
const FOLLY = '#a8e05a';

/** @param {string} color @param {number} [t] */
const pale = (color, t = 0.4) => mixHex(color, '#ffffff', t);

// ── Folie et démences ──────────────────────────────────────────────────────────────────────────

/** Le portrait se dédouble et la lumière se retire. @param {ArcaneScene} scene @param {Actor} actor @param {number} [strength] */
function madness(scene, actor, strength = 1) {
  const { x, y, w } = actor.spot;
  const double = doubleOf(scene, actor);
  const life = 1500 + 400 * strength;
  mood(scene, '#04100c', 0.35 * strength, life);
  scene.motion(actor, 'shiver', 700);
  scene.gather(actor.spot, 13, FOLLY, 600);
  scene.effect(life, (ctx, k) => {
    const alpha = Math.sin(Math.PI * Math.min(1, k * 1.05));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const side of [-1, 1]) double(ctx, x + side * w * 0.42 * alpha + Math.sin(k * 40) * w * 0.03, y + Math.sin(k * 23) * w * 0.03, 0.6 * alpha);
    ctx.restore();
    scene.pen.light(ctx, x, y, w * 0.9, FOLLY, 0.4 * alpha);
  });
}

/** Les douze résultats de la table. L'état ou la mort qui en découle arrive par ses propres messages. @type {Record<string, (scene: ArcaneScene, actor: Actor) => void>} */
const DEMENTIA = {
  // Spirales qui avalent le regard, des yeux s'ouvrent, puis tout se fend.
  'madness-death'(scene, actor) {
    const { x, y, w } = actor.spot;
    madness(scene, actor, 1.6);
    scene.effect(2300, (ctx, k) => {
      const alpha = envelope(k, 5, 0.7);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineWidth = w * 0.04;
      ctx.globalAlpha = 0.85 * alpha;
      for (let j = 0; j < 3; j++) {
        ctx.strokeStyle = j % 2 ? '#e0a8ff' : '#c04aff';
        ctx.beginPath();
        for (let i = 0; i <= 60; i++) {
          const a = i * 0.13 + j * TAU / 3 - k * 10;
          const r = w * (0.5 + 0.95 * i / 60 * easeOut(k * 2)) + Math.sin(i * 0.6) * w * 0.05;
          ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.85);
        }
        ctx.stroke();
      }
      ctx.restore();
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4 + 0.5;
        const r = w * (1.5 + 0.7 * hash(i));
        ctx.save();
        ctx.translate(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.75);
        ctx.scale(1, smooth((k - 0.15 - 0.05 * i) * 8) * alpha);
        scene.pen.shape(ctx, 'oeil', 0, 0, w * (0.42 + 0.26 * hash(i * 3)), '#e0a8ff');
        ctx.restore();
      }
    });
    scene.later(1700, () => { scene.flash(x, y, w * 1.2, '#c04aff', 420); scene.burst(x, y, w, 24, ['#c04aff', '#ffffff'], { speed: 2.6 }); });
  },
  'madness-catatonia'(scene, actor) {
    const { x, y, w } = actor.spot;
    tint(scene, actor.spot, '#6a7086', 0.7, 2100);
    mood(scene, '#20242e', 0.35, 2100);
    scene.effect(2100, (ctx, k) => {
      // Un œil se ferme, et ne se rouvre pas.
      ctx.translate(x, y - w * 0.95);
      ctx.scale(1, Math.max(0.06, 1 - smooth(k * 2.2)));
      scene.pen.shape(ctx, 'oeil', 0, 0, w * 0.7, '#b8c0d4', envelope(k, 8, 0.75));
    });
  },
  'madness-self-harm'(scene, actor) {
    const { x, y, w } = actor.spot;
    for (let i = 0; i < 3; i++) scene.later(150 + i * 330, () => {
      scene.claw(x, y, w * 0.75, '#ff4a4a', 0.5 + i * 0.9);
      scene.recoil(actor, { ux: i % 2 ? 1 : -1, uy: 0 }, 0.12, 260);
      scene.burst(x, y, w, 10, BLOOD, { speed: 2, gravity: 2, solid: true });
    });
  },
  'madness-horror'(scene, actor) {
    const { x, y, w } = actor.spot;
    mood(scene, '#0a0414', 0.5, 1500);
    scene.motion(actor, 'cower', 1300);
    scene.quake(0.05, 500);
    // Une main d'ombre à sept doigts se referme au-dessus du pion.
    scene.effect(1500, (ctx, k) => {
      ctx.globalAlpha = 0.85 * envelope(k, 5, 0.65);
      ctx.strokeStyle = '#1c0a30';
      ctx.lineCap = 'round';
      ctx.lineWidth = w * 0.1;
      const reach = easeOut(k * 2);
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI + (i + 0.5) * Math.PI / 7;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * w * 1.7, y + Math.sin(a) * w * 1.7);
        ctx.quadraticCurveTo(x + Math.cos(a + 0.25) * w * 1.1, y + Math.sin(a + 0.25) * w * 1.1, x + Math.cos(a) * w * (1.6 - 1.05 * reach), y + Math.sin(a) * w * (1.6 - 1.05 * reach));
        ctx.stroke();
      }
    });
  },
  'madness-disgust'(scene, actor) {
    const { x, y, w } = actor.spot;
    scene.motion(actor, 'stumble', 700);
    tint(scene, actor.spot, '#7a9a30', 0.45, 1700);
    scene.later(300, () => scene.burst(x + w * 0.3, y, w * 0.8, 26, ['#9aa83a', '#c2c45a'], { angle: 0.3, spread: 0.7, speed: 3.4, gravity: 4, solid: true, size: 0.08, life: 600 }));
    scene.later(620, () => scene.cloud({ x: x + w, y: y + w * 0.3, w: w * 0.6 }, 8, '#7d8a2a', { alpha: 0.35, rise: 0.2 }));
  },
  'madness-visions'(scene, actor) {
    const { x, y, w } = actor.spot;
    const colors = ['#ff5ab4', '#5ae0ff', '#ffe05a', '#8aff7a'];
    scene.effect(2300, (ctx, k) => {
      const alpha = Math.sin(Math.PI * k);
      ctx.save();
      ctx.globalAlpha = 0.45 * alpha;
      disc(ctx, x, y, w * 0.49, colors[Math.floor(k * 12) % 4]);
      ctx.restore();
      for (let i = 0; i < 9; i++) {
        const a = i * TAU / 9 + k * 5;
        const r = w * (1 + 0.35 * Math.sin(k * 11 + i));
        scene.pen.shape(ctx, /** @type {const} */ (['oeil', 'papillon', 'crane', 'note'])[i % 4], x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8, w * (0.34 + 0.12 * Math.sin(k * 15 + i)), colors[i % 4], 0.9 * alpha, k * 5 + i);
      }
    });
  },
  'madness-violence'(scene, actor) {
    const { x, y, w } = actor.spot;
    scene.ring(x, y, w * 0.4, w * 1.3, '#ff2a2a', 520, 0.1);
    for (let i = 0; i < 4; i++) scene.later(i * 260, () => {
      const a = i * 1.7;
      scene.motion(actor, 'lunge', 250, { ux: Math.cos(a), uy: Math.sin(a), force: w * 0.4 });
      scene.slash(x + Math.cos(a) * w * 0.6, y + Math.sin(a) * w * 0.6, w, a, '#ff4a3a', 260, 90);
    });
  },
  'madness-panic'(scene, actor) {
    const { x, y, w } = actor.spot;
    scene.motion(actor, 'sway', 1700);
    scene.motion(actor, 'shiver', 1700);
    for (let i = 0; i < 7; i++) scene.later(i * 220, () => scene.dust(x, y + w * 0.25, w, 5));
    scene.burst(x, y - w * 0.4, w * 0.8, 14, ['#a8e0ff', '#e0f4ff'], { angle: -TAU / 4, spread: 2.6, speed: 2.4, gravity: 2.5, life: 800, solid: true });
  },
  'madness-confusion'(scene, actor) {
    const { x, y, w } = actor.spot;
    scene.effect(2000, (ctx, _k, age) => {
      for (let i = 0; i < 4; i++) {
        const f = clamp((age - i * 200) / 1300);
        scene.pen.shape(ctx, 'point', x + (i - 1.5) * w * 0.38, y - w * (0.55 + 0.7 * f), w * (0.27 + 0.07 * (i % 2)), '#e6c8ff', Math.sin(Math.PI * f), Math.sin(f * 8 + i) * 0.3);
      }
    });
  },
  'madness-rage'(scene, actor) {
    const { x, y, w } = actor.spot;
    scene.motion(actor, 'loom', 1200);
    scene.quake(0.06, 500);
    scene.rise(actor.spot, 26, '#ff3a2a', { height: 1.4 });
    for (let i = 0; i < 3; i++) scene.later(i * 160, () => scene.ring(x, y, w * 0.4, w * 1.4, '#ff1f2a', 480, 0.1));
  },
  'madness-resolve'(scene, actor) {
    const { x, y, w } = actor.spot;
    scene.cloud(actor.spot, 12, '#2a2434', { alpha: 0.5 });
    scene.later(400, () => {
      scene.motion(actor, 'land', 350);
      scene.ring(x, y, w * 0.3, w * 1.2, '#cfe0ff', 620, 0.09);
      bubble(scene, actor.spot, '#cfe0ff', 1200);
    });
  },
  'madness-revelation'(scene, actor) {
    const { x, y, w } = actor.spot;
    mood(scene, '#080414', 0.6, 2400);
    scene.effect(2300, (ctx, k) => {
      const alpha = Math.sin(Math.PI * k);
      const top = y - w * 0.95;
      scene.pen.light(ctx, x, top, w * 1.2, '#ffe08a', alpha);
      ctx.translate(x, top);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = '#ffe9b0';
      ctx.globalAlpha = 0.55 * alpha;
      for (let i = 0; i < 16; i++) {
        ctx.rotate(TAU / 16);
        ctx.beginPath();
        ctx.moveTo(w * 0.22, -w * 0.025);
        ctx.lineTo(w * (i % 2 ? 0.75 : 1.15) * easeOut(k * 2), 0);
        ctx.lineTo(w * 0.22, w * 0.025);
        ctx.fill();
      }
      ctx.restore();
      ctx.scale(1, smooth(k * 4 - 0.5));
      scene.pen.shape(ctx, 'oeil', 0, 0, w * 0.68, '#fff6d8', alpha);
    });
  },
};

// ── Corruption et destinée ─────────────────────────────────────────────────────────────────────

/** Des veines violettes rampent sur le portrait et une matière noire en goutte : la Corruption, sans l'étoile de Warhammer. @param {ArcaneScene} scene @param {Actor} actor */
function blight(scene, actor) {
  const { x, y, w } = actor.spot;
  scene.gather(actor.spot, 18, '#6a2a8a', 700);
  tint(scene, actor.spot, '#2a0a3a', 0.45, 1900);
  scene.effect(2000, (ctx, k) => {
    const grown = easeOut(k * 1.6);
    const alpha = 1 - smooth((k - 0.7) / 0.3);
    ctx.lineCap = 'round';
    ctx.globalAlpha = alpha;
    for (const [color, width] of /** @type {[string, number][]} */ ([['#0c0212', 0.06], ['#a03ad8', 0.022]])) {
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
    ctx.globalAlpha = 0.85 * alpha;
    ctx.fillStyle = '#0c0212';
    for (let i = 0; i < 9; i++) {
      const fall = clamp(k * 1.4 - i * 0.05);
      ctx.beginPath();
      ctx.ellipse(x + (i - 4) * w * 0.11, y + w * (0.42 + fall * 0.35), w * 0.05, w * (0.06 + 0.1 * fall), 0, 0, TAU);
      ctx.fill();
    }
  });
}

/** Un signe neutre se grave au fer rouge dans le portrait. @param {ArcaneScene} scene @param {Actor} actor */
function darkMark(scene, actor) {
  const { x, y, w } = actor.spot;
  mood(scene, '#0a0208', 0.45, 2300);
  scene.motion(actor, 'shiver', 900);
  scene.cloud({ x, y, w: w * 0.6 }, 8, '#3a3034', { alpha: 0.4, rise: 1.2, life: 1300 });
  scene.effect(2300, (ctx, k) => {
    const alpha = envelope(k, 5, 0.75);
    const drawn = smooth(k * 1.8);
    scene.pen.light(ctx, x, y, w * 0.6, '#ff4a1a', 0.7 * alpha * (1 - k * 0.5));
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    for (const [color, width] of /** @type {[string, number][]} */ ([['#140406', 0.1], [k < 0.55 ? '#ff7a2a' : '#8a1418', 0.045]])) {
      ctx.strokeStyle = color;
      ctx.lineWidth = w * width;
      ctx.beginPath();
      ctx.arc(x, y, w * 0.24, -TAU / 4, -TAU / 4 + TAU * drawn);
      for (let i = 0; i < 5; i++) {
        const a = i * TAU / 5 - TAU / 4;
        const out = 0.24 + 0.17 * clamp(drawn * 5 - i);
        ctx.moveTo(x + Math.cos(a) * w * 0.24, y + Math.sin(a) * w * 0.24);
        ctx.lineTo(x + Math.cos(a) * w * out, y + Math.sin(a) * w * out);
      }
      ctx.stroke();
    }
  });
}

/** Un dé tournoie au-dessus du pion hors de combat, puis rend son verdict. @param {ArcaneScene} scene @param {Actor} actor @param {'crane'|'plume'|'coeur'} name @param {string} color @param {(scene: ArcaneScene, actor: Actor) => void} verdict */
function doom(scene, actor, name, color, verdict) {
  const { x, y, w } = actor.spot;
  const top = y - w * 1.35;
  scene.effect(2100, (ctx, k) => {
    const alpha = envelope(k, 5, 0.8);
    const size = w * 0.36 * overshoot(k * 5);
    scene.pen.light(ctx, x, top, w * 0.75, color, 0.8 * alpha);
    ctx.save();
    ctx.translate(x, top);
    ctx.rotate((1 - easeOut(k * 2)) * 14);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#17101f';
    ctx.strokeStyle = pale(color, 0.35);
    ctx.lineWidth = w * 0.03;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) ctx.lineTo(Math.cos(i * TAU / 6 - TAU / 4) * size, Math.sin(i * TAU / 6 - TAU / 4) * size);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 3; i++) ctx.lineTo(Math.cos(i * TAU / 3 - TAU / 4) * size * 0.62, Math.sin(i * TAU / 3 - TAU / 4) * size * 0.62);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
    scene.pen.shape(ctx, name, x, top, size * 0.6, pale(color, 0.35), alpha * smooth(k * 3 - 1));
  });
  scene.later(900, () => verdict(scene, actor));
}

/** @type {Record<string, (scene: ArcaneScene, actor: Actor) => void>} */
const FATES = {
  madness,
  ...DEMENTIA,
  blight,
  'dark-mark': darkMark,
  'doom-death': (scene, actor) => doom(scene, actor, 'crane', '#e0404a', (s, { spot }) => { s.ring(spot.x, spot.y, spot.w * 1.2, spot.w * 0.3, '#e0404a', 520, 0.09); s.cloud(spot, 14, '#1a0408', { alpha: 0.55 }); }),
  'doom-dying': (scene, actor) => doom(scene, actor, 'plume', '#c8a0ff', (s, a) => { s.motion(a, 'shiver', 900); s.cloud(a.spot, 10, '#2a1a3a', { alpha: 0.5 }); }),
  'doom-recovered': (scene, actor) => doom(scene, actor, 'coeur', '#8aff9a', (s, a) => { s.motion(a, 'land', 420); boon(s, a, '#8aff9a'); }),
};

/** Folie, démence, Corruption ou destinée ; faux si le point n'est pas dessiné ici. @param {ArcaneScene} scene @param {Actor} actor @param {{ point?: string }} op */
export function playFate(scene, actor, op) {
  const draw = pick(FATES, op.point);
  draw?.(scene, actor);
  return draw !== null;
}

// ── Concentration ──────────────────────────────────────────────────────────────────────────────

/** Deux anneaux tournent autour du lanceur, ou éclatent ; faux pour une autre forme. @param {ArcaneScene} scene @param {Actor} actor @param {{ form?: string, outcome?: string }} op */
export function playConcentration(scene, actor, op) {
  if (op.form !== 'concentrate' && op.form !== 'concentrate-broken') return false;
  const { x, y, w } = actor.spot;
  const broken = op.form === 'concentrate-broken';
  const color = '#8fb4ff';
  scene.effect(broken ? 400 : 2300, (ctx, k) => {
    const alpha = broken ? Math.min(1, k * 8) : envelope(k, 5, 0.85);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = pale(color, 0.3);
    ctx.lineWidth = w * 0.032;
    ctx.globalAlpha = 0.9 * alpha;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(x, y, w * 0.72, w * 0.3, side * 0.7 + k * 2, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
    for (let i = 0; i < 3; i++) {
      const a = k * 9 + i * TAU / 3;
      scene.pen.light(ctx, x + Math.cos(a) * w * 0.75, y + Math.sin(a) * w * 0.6, w * 0.17, color, alpha);
    }
  });
  if (!broken) return true;
  scene.later(390, () => {
    scene.recoil(actor, { ux: 1, uy: 0 }, 0.14, 420);
    scene.flash(x, y, w * 0.8, color, 260);
    scene.effect(700, (ctx, k) => {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = pale(color, 0.3);
      ctx.lineWidth = w * 0.034;
      const out = w * 0.6 * easeOut(k);
      for (let i = 0; i < 12; i++) {
        const a = i * TAU / 12;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * out, y + Math.sin(a) * out + w * 0.35 * k * k, w * 0.72, a - 0.12, a + 0.12);
        ctx.stroke();
      }
    });
    scene.label(actor, 'Rompue', '#c6d6ff', 0.9);
  });
  return true;
}

// ── Pouvoirs de créature ───────────────────────────────────────────────────────────────────────

/** Contour pointillé d'une silhouette qui s'efface. @param {Ctx} ctx @param {Spot} spot @param {string} color @param {number} alpha */
function outline(ctx, { x, y, w }, color, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = w * 0.024;
  ctx.beginPath();
  for (let i = 0; i < 14; i++) {
    const a = i * TAU / 14;
    ctx.moveTo(x + Math.cos(a) * w * 0.5, y + Math.sin(a) * w * 0.5);
    ctx.arc(x, y, w * 0.5, a, a + 0.25);
  }
  ctx.stroke();
  ctx.restore();
}

/** Chaque cible, à son propre lieu. @param {ArcaneScene} scene @param {Actor} actor @param {Victim[]} victims @param {(target: Actor, dir: { ux: number, uy: number, distance: number }) => void} run */
function onTargets(scene, actor, victims, run) {
  for (const { actor: target } of victims) {
    if (target === actor) continue;
    const dx = target.spot.x - actor.spot.x;
    const dy = target.spot.y - actor.spot.y;
    const distance = Math.hypot(dx, dy) || 1;
    scene.within(scene.placeOf(actor, target), () => run(target, { ux: dx / distance, uy: dy / distance, distance }));
  }
}

/** @type {Record<string, (scene: ArcaneScene, actor: Actor, victims: Victim[]) => void>} */
const POWERS = {
  // Des rayons tombent, la peau fume et se consume.
  sunburn(scene, actor) {
    const { x, y, w } = actor.spot;
    scene.effect(2000, (ctx, k) => {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.6 * envelope(k, 4, 0.75);
      const light = ctx.createLinearGradient(x - w * 2.6, y - w * 3.3, x, y);
      light.addColorStop(0, '#fff0b000');
      light.addColorStop(0.4, '#fff0b0');
      light.addColorStop(1, '#ffd06050');
      ctx.fillStyle = light;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(x - w * 2.8 + i * w * 0.32, y - w * 3.6);
        ctx.lineTo(x + i * w * 0.34 - w * 0.14, y + w * 0.65);
        ctx.lineTo(x + i * w * 0.34 + w * 0.17, y + w * 0.65);
        ctx.fill();
      }
    });
    scene.later(380, () => {
      scene.motion(actor, 'cower', 1300);
      tint(scene, actor.spot, '#ff8a2a', 0.35, 1400);
      scene.rise(actor.spot, 34, '#ffb04a', { height: 1.1, span: 1000 });
      scene.cloud({ x, y, w: w * 0.8 }, 14, '#5a4a40', { alpha: 0.4, rise: 1.4, life: 1300 });
    });
  },
  // Le démon tombe dans un trou noir et en ressort ; le trajet, c'est le MJ qui le fait, sans être montré.
  'void-step'(scene, actor) {
    const { x, y, w } = actor.spot;
    gate(scene, x, y + w * 0.1, w * 0.72, '#7a2ad0', 1700);
    scene.motion(actor, 'sink', 1500);
    scene.later(1250, () => scene.ring(x, y, w * 0.35, w * 1.1, '#7a2ad0', 500));
    scene.expectBlink(actor);
  },
  // La silhouette se précise peu à peu dans une brume pâle.
  manifest(scene, actor) {
    const { x, y, w } = actor.spot;
    scene.motion(actor, 'reveal', 1500);
    scene.cloud({ x, y, w: w * 1.2 }, 22, '#8ad8d8', { alpha: 0.3, life: 1700 });
    scene.effect(1600, (ctx, k) => scene.pen.light(ctx, x, y, w * 1.1, '#a8fff0', 0.7 * Math.sin(Math.PI * k), w * 1.45));
    scene.later(1450, () => scene.ring(x, y, w * 0.4, w * 1.2, '#a8fff0', 600));
  },
  // La silhouette s'efface dans la brume, un contour pointillé reste un instant ; le MJ masque ensuite le pion.
  unseen(scene, actor) {
    scene.cloud(actor.spot, 16, '#a8c8d8', { alpha: 0.5, life: 1500 });
    scene.motion(actor, 'fade', 2200, { force: 0.96 });
    scene.effect(2200, (ctx, k) => outline(ctx, actor.spot, '#d8d0ff', 0.9 * Math.sin(Math.PI * k)));
  },
  // Translucide, le pion flotte et laisse des images de lui-même.
  intangible(scene, actor) {
    const { x, y, w } = actor.spot;
    const double = doubleOf(scene, actor);
    scene.motion(actor, 'fade', 2000, { force: 0.6 });
    scene.effect(2000, (ctx, k) => {
      const alpha = Math.sin(Math.PI * k);
      scene.pen.light(ctx, x, y, w * 0.9, '#8ad8ff', 0.5 * alpha);
      for (const side of [-1, 1]) double(ctx, x + side * w * 0.22 * Math.sin(k * 9), y - w * 0.15 * alpha, 0.35 * alpha);
    });
  },
  // La créature se dresse, retombe de tout son poids et écrase sa victime ; le sol ne se fend pas (David, 26/12/2026).
  trample(scene, actor, victims) {
    const { x, y, w } = actor.spot;
    scene.motion(actor, 'levitate', 560, { force: 0.35 });
    const prey = victims.filter((v) => v.actor !== actor);
    if (!prey.length) scene.later(520, () => { scene.dust(x, y + w * 0.35, w, 18); scene.quake(0.1, 320); });
    onTargets(scene, actor, prey, (target, { ux, uy, distance }) => {
      const b = target.spot;
      scene.motion(actor, 'lunge', 1100, { ux, uy, force: distance * 0.8 });
      for (let i = 0; i < 3; i++) scene.later(280 + i * 170, () => {
        const near = 0.5 + i * 0.25;
        scene.dust(x + ux * distance * near, y + uy * distance * near + w * 0.3, w * 0.8, 12);
        scene.quake(0.07, 200);
      });
      scene.later(420, () => {
        scene.motion(target, 'crushed', 1100);
        scene.burst(b.x, b.y, b.w, 14, BLOOD, { speed: 2.4, gravity: 2, solid: true });
        scene.quake(0.1, 340);
      });
    });
  },
  // Une gueule s'ouvre sur la créature, la proie est happée ; la carte la rend ensuite à sa case.
  swallow(scene, actor, victims) {
    const { x, y, w } = actor.spot;
    scene.effect(1900, (ctx, k) => {
      const r = w * 0.38 * smooth(k * 5) * (1 - smooth((k - 0.8) / 0.2));
      ctx.translate(x, y);
      ctx.fillStyle = '#12040a';
      ctx.beginPath();
      ctx.ellipse(0, 0, r, r * 0.85, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#f0e6d0';
      for (let i = 0; i < 16; i++) {
        ctx.rotate(TAU / 16);
        ctx.beginPath();
        ctx.moveTo(r, -r * 0.13);
        ctx.lineTo(r * 0.68, 0);
        ctx.lineTo(r, r * 0.13);
        ctx.fill();
      }
    });
    onTargets(scene, actor, victims, (target, { ux, uy, distance }) => {
      scene.motion(target, 'swallowed', 1900, { ux: -ux, uy: -uy, force: distance * 0.92 });
      scene.motion(target, 'fade', 1900, { force: 0.9 });
      scene.later(800, () => {
        scene.quake(0.08, 260);
        scene.motion(actor, 'land', 420);
        scene.burst(x, y, w, 14, BLOOD, { speed: 2.4, gravity: 2, solid: true });
        scene.ring(x, y, w * 0.3, w * 0.8, '#d8a0a0', 480, 0.07);
      });
    });
  },
};

/** Pouvoir de créature ; faux s'il n'est pas dessiné ici. @param {ArcaneScene} scene @param {Actor} actor @param {Victim[]} victims @param {{ trait?: string }} op */
export function playPower(scene, actor, victims, op) {
  const draw = pick(POWERS, op.trait);
  draw?.(scene, actor, victims);
  return draw !== null;
}

// ── Actions ────────────────────────────────────────────────────────────────────────────────────

/** La créature gronde, une onde de braise parcourt la scène. @param {ArcaneScene} scene @param {Actor} actor */
function epic(scene, actor) {
  const { x, y, w } = actor.spot;
  const color = '#ff7a2a';
  mood(scene, '#120404', 0.5, 1900);
  scene.rune(x, y, w * 0.78, color, 1500);
  scene.rise(actor.spot, 40, '#ffb04a');
  scene.motion(actor, 'loom', 1300);
  scene.later(350, () => {
    scene.ring(x, y, w * 0.4, w * 0.5 + scene.cellPx * 3, color, 800, 0.16);
    scene.quake(0.1, 420);
  });
}

/** Un carreau se met en place, puis un déclic. @param {ArcaneScene} scene @param {Actor} actor */
function boltIn(scene, actor) {
  const { x, y, w } = actor.spot;
  const cell = scene.cellPx;
  const top = y - w * 0.85;
  scene.effect(1900, (ctx, k, age) => {
    const alpha = envelope(k, 8, 0.82);
    ctx.globalAlpha = 0.85 * alpha;
    ctx.fillStyle = '#17101c';
    ctx.strokeStyle = age > 900 ? '#ffe2a0' : '#8a8494';
    ctx.lineWidth = cell * 0.02;
    plate(ctx, x - cell * 0.5, top - cell * 0.2, cell, cell * 0.4, cell * 0.08);
    ctx.fill();
    ctx.stroke();
    const put = easeOut(clamp((age - 250) / 500));
    if (put <= 0) return;
    ctx.globalAlpha = alpha * put;
    ctx.translate(x - (1 - put) * cell * 0.7, top);
    ctx.fillStyle = '#c8a070';
    ctx.fillRect(-cell * 0.34, -cell * 0.02, cell * 0.6, cell * 0.04);
    ctx.fillStyle = '#d05a3a';
    ctx.fillRect(-cell * 0.36, -cell * 0.06, cell * 0.12, cell * 0.12);
    ctx.fillStyle = '#e8eef6';
    ctx.beginPath();
    for (const [px, py] of [[0.38, 0], [0.24, -0.06], [0.24, 0.06]]) ctx.lineTo(px * cell, py * cell);
    ctx.fill();
  });
  scene.later(900, () => {
    scene.ring(x, top, cell * 0.1, cell * 0.7, '#ffe2a0', 320, 0.06);
    scene.burst(x, top, cell * 0.6, 10, '#ffd86a', { speed: 1.8 });
  });
}

/** Action dessinée ici ; faux si elle ne l'est pas. @param {ArcaneScene} scene @param {Actor} actor @param {{ action?: string }} op */
export function playDeed(scene, actor, op) {
  if (op.action === 'epic') epic(scene, actor);
  else if (op.action === 'reload-bolt') boltIn(scene, actor);
  else return false;
  return true;
}

// ── Coups et mort ──────────────────────────────────────────────────────────────────────────────

/**
 * Un muret se dresse devant la cible, du côté du tir. Rend le point où un tir manqué s'écrase.
 * @param {ArcaneScene} scene @param {Actor} target @param {Line} line @returns {Spot}
 */
export function raiseCover(scene, target, { ux, uy }) {
  const { x, y, w } = target.spot;
  const wall = { x: x - ux * w * 0.74, y: y - uy * w * 0.74 };
  scene.motion(target, 'crouch', 1700);
  scene.dust(wall.x, wall.y + w * 0.3, w * 0.7, 10);
  scene.effect(1900, (ctx, k, age) => {
    ctx.globalAlpha = 1 - smooth((k - 0.85) / 0.15);
    ctx.strokeStyle = '#25202c';
    ctx.lineWidth = w * 0.02;
    // En travers du tir : cinq colonnes de deux moellons.
    for (let i = 0; i < 10; i++) {
      const grown = overshoot(age / 200 - (i >> 1) * 0.1);
      if (grown <= 0) continue;
      const half = w * 0.12 * grown;
      const side = (i % 5 - 2) * w * 0.24;
      const row = i < 5 ? 0 : 1;
      ctx.fillStyle = ['#8d8794', '#77717f', '#9b95a2'][i % 3];
      plate(ctx, wall.x - uy * side - half, wall.y + ux * side - row * w * 0.2 - half, half * 2, half * 1.9, w * 0.03);
      ctx.fill();
      ctx.stroke();
    }
  });
  return { ...wall, w };
}

/** Le tir manqué s'écrase sur l'abri. @param {ArcaneScene} scene @param {Spot} wall @param {number} angle sens du tir */
export function hitCover(scene, wall, angle) {
  scene.burst(wall.x, wall.y, wall.w, 16, ['#ffd86a', '#c8c2ce'], { angle: angle + Math.PI, spread: 2.2, speed: 2.4, solid: true });
  scene.dust(wall.x, wall.y, wall.w * 0.5, 8);
}

/** Un coup de mêlée porte aussi un élément : flammes, givre, venin… @param {ArcaneScene} scene @param {Spot} spot @param {unknown} element */
export function elementalTouch(scene, spot, element) {
  const look = pick(BREATHS, element);
  if (!look) return;
  const { x, y, w } = spot;
  scene.burst(x, y, w, 20, look.colors, { speed: 2.4, solid: !look.add });
  if (element === 'fire') burn(scene, spot, 900, 0.8);
  else {
    tint(scene, spot, look.colors[0], 0.4, 1100);
    scene.cloud(spot, 8, look.colors[2], { alpha: 0.35 });
  }
}

/** Le corps gonfle et rougeoie, puis éclate en boule de feu : une vraie explosion (David, 26/12/2026). @param {ArcaneScene} scene @param {Actor} actor @param {() => void} soul */
export function explode(scene, actor, soul) {
  const { x, y, w } = actor.spot;
  scene.motion(actor, 'swell', 420);
  scene.effect(420, (ctx, k) => {
    scene.pen.light(ctx, x, y, w * (0.45 + 0.75 * k), '#ff7a2a', k);
    scene.pen.light(ctx, x, y, w * 0.5 * k, '#fff0c0', k * k);
  });
  scene.later(400, () => {
    blast(scene, x, y, w * 1.9, '#ff7a2a');
    scene.quake(0.2, 620);
    scene.effect(170, (ctx, k) => scene.pen.light(ctx, x, y, w * 2.4, '#ffffff', 1 - k));
    scene.effect(1000, (ctx, _k, age) => {
      for (let i = 0; i < 14; i++) {
        const k = clamp((age - i * 12) / 800);
        const a = i * TAU / 14 + hash(i) * 0.3;
        const out = w * (0.4 + 0.8 * hash(i * 3)) * easeOut(k);
        scene.pen.flame(ctx, x + Math.cos(a) * out, y + Math.sin(a) * out * 0.85 - w * 0.35 * k, w * 0.6 * (1 - 0.4 * k), 1 - smooth((k - 0.45) / 0.55), k * 760, i % 2 ? 1 : 0);
      }
    });
    scene.burst(x, y, w * 1.5, 40, ['#5a1016', '#a5121b', '#2a1e16'], { speed: 3, gravity: 2.4, size: 0.07, life: 900, solid: true });
    scene.later(700, soul);
  });
}
