// @ts-check

import { getOrExtractMaskAlpha, isCellVisibleInMask } from '../../vision/fog.js';
import { displayImageUrl } from '../../core/schema.js';
import { linkedTint, mixHex } from '../medallion.js';
import { lastMarkIndex, woundIntensity } from './fx.js';
import {
  OBSCURED_TOKEN_ALPHA,
  PLAYER_DAMAGE_MS,
  PLAYER_FX_PACE,
  mergedMarkers,
  playerMoveStepMs,
  selectedIdOf,
  tokenPosition,
} from './tokens.js';
import { armOf, armPose, chargeHit, chargeIn, endOf, playAction, playMishap, playTrait, rift, sweep } from './arcaneArms.js';
import { gunOf, jammed, playDefence, reloadMagazine } from './arcaneGuns.js';
import { playPoint, playPrayer } from './arcaneMagic.js';
import { elementalTouch, explode, hitCover, playConcentration, playDeed, playFate, playPower, raiseCover } from './arcaneDoom.js';
import { gravelyWounded, impale, meltWeapon, mythosArmOf, playMythosPower, playMythosSpell, playSanity } from './arcaneMythos.js';
import { playTradition } from './arcaneTraditions.js';
import { playDestiny, playPsychic, playSupport, playWarpTrait } from './arcaneWarp.js';
import { ArcanePen, TAU, clamp, drawStates, easeOut, hash, hex6, overshoot, smooth, statePose } from './arcaneStates.js';

/**
 * Rendu « Arcane » de la vue joueurs (docs/CADRAGE-RENDU-ARCANE-2026-12-23.md, lot 1).
 *
 * ⛔ **Présentation seule.** Cette couche compare l'image d'avant à celle d'après et joue la différence.
 * Elle n'écrit dans aucun état, ne publie rien : gestes, fog et zone de déplacement lisent la vraie case.
 *
 * ⛔ **Aucune fuite.** Qui est dessiné reste décidé par `TokensLayer.visibleEntries`, seul endroit. Un
 * effet porte son `Place` : les cases qui doivent TOUTES être vues, retestées à chaque image (H-4). Une
 * disparition se joue là où le pion a été dessiné pour la dernière fois, jamais où il est allé.
 *
 * ⛔ **Rien ne bouge au repos.** Tout effet a une fin ; `animationActive` redevient faux avec le dernier.
 *
 * Le temps des effets (`t`) est l'horloge locale multipliée par `PLAYER_FX_PACE` : les durées ci-dessous
 * sont celles du catalogue au rythme « vif », et le rythme se règle en un seul endroit (`tokens.js`).
 *
 * @typedef {import('../../core/types.js').Token} Token
 * @typedef {import('../../core/types.js').Cell} Cell
 * @typedef {import('../../core/types.js').Level} Level
 * @typedef {import('../../core/types.js').Template} Template
 * @typedef {import('../../grid/GridAdapter.js').GridAdapter} GridAdapter
 * @typedef {import('./tokens.js').RenderOptions} RenderOptions
 * @typedef {import('./tokens.js').TokensLayer} TokensLayer
 * @typedef {import('./arcaneStates.js').Pose} Pose
 * @typedef {CanvasRenderingContext2D} Ctx
 *
 * @typedef {{ x: number, y: number, w: number }} Spot centre et diamètre, en pixels carte
 * @typedef {{ cell: Cell, sizeCells: number }} Part
 * @typedef {{ parts: Part[], forced?: boolean, frame?: number, seen?: boolean }} Place
 *
 * @typedef {{ key: string, scale: number, version: number, canvas: HTMLCanvasElement, side: number, w: number, white: HTMLCanvasElement|null }} Sprite
 * @typedef {{ t0: number, life: number, ux: number, uy: number, force: number }} Motion
 * @typedef {'land'|'lunge'|'hit'|'dodge'|'appear'|'reveal'|'die'|'flip'|'zero'|ArmMotion} MotionKind
 * @typedef {typeof ARM_MOTIONS[number]} ArmMotion poses de `arcaneArms.js`
 *
 * @typedef {Object} Actor Ce que la table voit d'un pion, et ce qui se joue sur lui.
 * @property {string} id
 * @property {Token} token
 * @property {'dimmed'|'forced'|undefined} shade
 * @property {boolean} shown dessiné à l'image précédente
 * @property {Spot} spot dernière place dessinée
 * @property {Cell} cell case de cette place
 * @property {Map<string, number>} since début de chaque état
 * @property {Map<MotionKind, Motion>} motions
 * @property {number} busyUntil
 * @property {{ token: Token, until: number }|null} old aspect encore montré pendant un effet
 * @property {{ from: number, t0: number }} lift hauteur au repos avant le dernier changement d'élévation
 * @property {number} deathAt dernière mort jouée
 * @property {number} [undoneAt] dernier coup annulé par le MJ
 * @property {number} deathEnd fin de cette mort : retiré avant, le pion reste dessiné jusque-là
 *
 * @typedef {{ kind: 'dissolve'|'floor'|'saddle'|'mount', id: string, token: Token, sprite: Sprite, spot: Spot, place: Place, t0: number, life: number, to?: Spot, shade: boolean }} Ghost
 * @typedef {{ x: number, y: number, vx: number, vy: number, gravity: number, drag: number, delay: number, life: number, r0: number, r1: number, alpha: number, color: string, add: boolean, t0: number, place: Place|null }} Grain
 * @typedef {{ t0: number, life: number, under: boolean, place: Place|null, draw: (ctx: Ctx, k: number, age: number) => void }} Effect
 * @typedef {{ id: string, x: number, y: number, size: number, text: string, color: string, t0: number, rank: number, place: Place|null }} Label
 * @typedef {{ x: number, y: number, radius: number, color: string, t0: number, grow: number, seed: number, place: Place|null, life: number, mark?: import('./fx.js').UndoneOnToken }} Stain
 */

/** L'état affiché n'attend jamais la fin d'un effet plus d'une seconde réelle (critère 7). */
const MAX_WAIT = 1000 * PLAYER_FX_PACE;
/** Une tâche en retard de plus de deux secondes réelles (onglet endormi) est abandonnée. */
const LATE = 2000 * PLAYER_FX_PACE;
/** Un événement que l'écran n'a pas pu montrer dans les deux secondes (onglet endormi) est perdu. */
const EVENT_LIFE_MS = 2000;
/** Délai laissé à l'effet de mort de l'outil MJ avant de jouer une mort sans cause. */
const DEATH_GRACE = 600 * PLAYER_FX_PACE;
/** Durée de la plus longue mort, du premier coup à l'âme envolée : le feu, puis l'âme (950 + 1300). */
const DEATH_LIFE = 2300;
/** Après une annulation, délai où les PV rendus au pion ne se montrent pas comme un soin. */
const UNDO_GRACE = 3000 * PLAYER_FX_PACE;
/** La tache de sang s'estompe en 90 s réelles, comme sur l'écran du MJ. */
const STAIN_LIFE = 90_000 * PLAYER_FX_PACE;
const LABEL_LIFE = PLAYER_DAMAGE_MS * PLAYER_FX_PACE;
/** Durée d'un fondu en mouvement réduit. */
const REDUCED_LIFE = 250 * PLAYER_FX_PACE;

const APPEAR = 950;
const REVEAL = 300;
const DISSOLVE = 1150;
/** Une téléportation ou une invocation attend le geste du MJ sur sa carte, une minute réelle au plus. */
const GESTURE_WAIT_MS = 60_000;
const FLOOR_CHANGE = 1050;
const SADDLE = 420;
const ZONE_OPENING = 700;

const MAX_GRAINS = 260;
const MAX_STAINS = 24;
/** Côté maximal d'un pion peint, en pixels réels : une bête géante très zoomée ne remplit pas la mémoire. */
const MAX_SPRITE_PX = 1024;
/** Un zoom est tenu pour terminé après ce calme, en ms réelles : les pions se repeignent alors nets. */
const ZOOM_SETTLE_MS = 160;

/** Hauteur de flottement, en cases. */
const FLOAT = 0.09;
/** Hauteur d'un pion en l'air. Au-delà, le centre du disque quitterait sa case et le doigt la manquerait. */
const FLYING = 0.3;

const BLOOD = ['#e0242e', '#a5121b'];

/** @param {Token} token @returns {string} */
function tintOf(token) {
  const color = hex6(linkedTint(token) ?? token.borderColor);
  // Un liseré presque noir (la valeur par défaut) n'éclairerait rien.
  const light = [1, 3, 5].reduce((sum, i) => sum + parseInt(color.slice(i, i + 2), 16), 0);
  return light < 96 ? '#8a8f98' : color;
}

/** @param {string} color @param {number} [t] */
const pale = (color, t = 0.4) => mixHex(color, '#ffffff', t);

/** Tout ce qui change l'aspect peint d'un pion. @param {Token} t @returns {string} */
function aspectOf(t) {
  return JSON.stringify([
    t.imageUrl, t.formImageUrl, t.sizeCells, t.dead, t.hp, t.markers, t.markerLevels, t.rider, t.mounted, t.borderColor,
    t.color, t.camp, t.label, t.kind, t.elevation, t.copyNumber, t.health, t.link,
  ]);
}

/** @param {Token} token */
const sizeOf = (token) => Math.max(1, token.sizeCells || 1);
/** @param {Token} token */
const restLift = (token) => (token.elevation > 0 ? FLYING : 0);

/** Genres de `fx` qui portent un pouvoir : des cases, pas un pion (contrat §9.4 à §9.7 et §9.9). @type {readonly string[]} */
export const POWER_KINDS = ['spell', 'prayer', 'trait', 'point', 'action'];
/** Coups portés du corps, en plus des armes de mêlée : leur `element` se montre à l'impact. @type {readonly string[]} */
const BODY_WEAPONS = ['whip', 'tail', 'chill', 'tentacles'];
/** Mouvements d'un pion pris dans une arme, un Trait ou une action. */
const ARM_MOTIONS = /** @type {const} */ (['stumble', 'spin', 'grapple', 'drawn', 'tossed', 'swallowed', 'crouch', 'sway', 'loom', 'cower', 'crushed', 'levitate', 'warped', 'shiver', 'sink', 'fade', 'swell']);

/** Les effets d'un étage. Un étage de la pile = une scène. */
export class ArcaneScene {
  /** @param {ArcaneLayer} layer @param {GridAdapter} grid @param {Level} level */
  constructor(layer, grid, level) {
    this.layer = layer;
    this.pen = layer.pen;
    this.grid = grid;
    this.level = level;
    this.key = '';
    this.frame = -2;
    /** Vraie pour l'image de référence : elle photographie sans rien jouer. */
    this.fresh = true;
    this.blind = true;
    this.cellPx = 1;
    /** @type {Map<string, Actor>} */
    this.actors = new Map();
    /** @type {Map<string, Sprite>} */
    this.sprites = new Map();
    /** @type {Map<string, boolean>} */
    this.lamps = new Map();
    /** @type {Map<string, boolean>} */
    this.doors = new Map();
    /** @type {Map<string, number>} */
    this.zones = new Map();
    /** @type {string|null} */
    this.turnTokenId = null;
    /** @type {Uint8Array|null} */
    this.mask = null;
    /** @type {Uint8Array|null} */
    this.previousMask = null;
    /** @type {Place|null} */
    this.place = null;
    /** @type {{ at: number, place: Place|null, run: () => void }[]} */
    this.tasks = [];
    /** Événements reçus depuis la dernière image, datés à l'horloge LOCALE. @type {{ at: number, tokenId?: string, run: () => void }[]} */
    this.inbox = [];
    /** @type {Ghost[]} */
    this.ghosts = [];
    /** @type {Grain[]} */
    this.grains = [];
    /** @type {Effect[]} */
    this.effects = [];
    /** @type {Label[]} */
    this.labels = [];
    /** @type {Stain[]} */
    this.stains = [];
    /** @type {{ t0: number, life: number, force: number }|null} */
    this.shake = null;
    /** Pions téléportés : leur prochain trajet se fait sans être vu. @type {Map<string, { until: number, from: number|undefined, hidden?: number, still: WeakMap<Token, Token> }>} */
    this.blinks = new Map();
    /** Invocation en attente : le prochain PNJ qui arrive sort du cercle. @type {{ until: number, color: string }|null} */
    this.summoning = null;
  }

  /** L'image de référence part d'un écran vide. */
  clear() {
    this.tasks = [];
    this.inbox = [];
    this.ghosts = [];
    this.grains = [];
    this.effects = [];
    this.labels = [];
    this.stains = [];
    this.shake = null;
    this.blinks.clear();
    this.summoning = null;
    this.actors.clear();
    this.sprites.clear();
  }

  get t() {
    return this.layer.t;
  }

  // ── Visibilité ───────────────────────────────────────────────────────────────────────────────

  /** @param {Cell} cell @param {Uint8Array|null} mask */
  cellSeen(cell, mask) {
    if (this.blind) return false;
    if (!mask) return true;
    const { widthCells, heightCells } = this.level;
    return isCellVisibleInMask(cell, mask, widthCells, heightCells, this.grid.type, this.grid.maskLatticeShift());
  }

  /** Chaque partie doit être vue, par une case au moins : la règle de `FxLayer`. @param {Place|null} place */
  sees(place) {
    if (!place || place.forced) return true;
    if (place.frame !== this.layer.frame) {
      place.frame = this.layer.frame;
      place.seen = place.parts.every((part) => this.grid.cellsOccupied(part.cell, part.sizeCells)
        .some((cell) => this.cellSeen(cell, this.mask)));
    }
    return place.seen === true;
  }

  /**
   * Un pion en marche peut-il être montré à cette place ? Un pion des joueurs, toujours ; un PNJ, si la
   * case est sous les yeux de la table.
   * @param {Actor} actor @param {{ cellX: number, cellY: number }} position
   */
  showsAt(actor, position) {
    if (actor.token.kind === 'pc' || actor.shade) return true;
    const cell = { a: Math.round(position.cellX), b: Math.round(position.cellY) };
    return this.grid.cellsOccupied(cell, sizeOf(actor.token)).some((c) => this.cellSeen(c, this.mask));
  }

  /** @param {Actor[]} actors @returns {Place} */
  placeOf(...actors) {
    return {
      parts: actors.map((a) => ({ cell: { ...a.cell }, sizeCells: sizeOf(a.token) })),
      forced: actors.every((a) => a.shade === 'forced'),
    };
  }

  /** Tout ce que `run` crée appartient à ce lieu. @param {Place|null} place @param {() => void} run */
  within(place, run) {
    const before = this.place;
    this.place = place;
    run();
    this.place = before;
  }

  /** @param {number} delay @param {() => void} run */
  later(delay, run) {
    this.tasks.push({ at: this.t + delay, place: this.place, run });
  }

  // ── Géométrie ────────────────────────────────────────────────────────────────────────────────

  /** @param {Token} token @param {number} [now] @returns {Spot} */
  spotOf(token, now = this.layer.now) {
    return this.spotAt(tokenPosition(token, now, playerMoveStepMs), sizeOf(token));
  }

  /** @param {import('../../core/types.js').CellPoint} position @param {number} sizeCells @returns {Spot} */
  spotAt(position, sizeCells) {
    const bounds = this.grid.cellBounds(position, sizeCells);
    return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2, w: bounds.width };
  }

  // ── Briques ──────────────────────────────────────────────────────────────────────────────────

  /**
   * @param {number} life @param {(ctx: Ctx, k: number, age: number) => void} draw
   * @param {{ under?: boolean, delay?: number }} [options]
   */
  effect(life, draw, { under = false, delay = 0 } = {}) {
    if (this.layer.reduced) return;
    this.effects.push({ t0: this.t + delay, life, under, place: this.place, draw });
  }

  /** @param {Partial<Grain> & { x: number, y: number, life: number, r0: number, r1: number, color: string }} grain */
  grain(grain) {
    if (this.layer.reduced || this.grains.length >= MAX_GRAINS) return;
    this.grains.push({ vx: 0, vy: 0, gravity: 0, drag: 0, delay: 0, alpha: 1, add: true, t0: this.t, place: this.place, ...grain });
  }

  /** @param {Actor} actor @param {MotionKind} kind @param {number} life @param {Partial<Motion>} [more] */
  motion(actor, kind, life, more = {}) {
    if (this.layer.reduced && kind !== 'appear' && kind !== 'reveal') return;
    actor.motions.set(kind, { t0: this.t, life, ux: 0, uy: 0, force: 0, ...more });
  }

  /** @param {number} force en cases @param {number} [life] */
  quake(force, life = 280) {
    if (this.layer.reduced || !this.sees(this.place)) return;
    this.shake = { t0: this.t, life, force: this.cellPx * force };
  }

  /**
   * Un mot ou un chiffre au-dessus d'un pion. Le précédent monte d'une ligne ; au-delà de deux, le plus
   * ancien s'efface (critère 7).
   * @param {Actor} actor @param {string} text @param {string} color @param {number} [size]
   */
  label(actor, text, color, size = 1) {
    const { x, y, w } = actor.spot;
    this.labels = this.labels.filter((l) => l.id !== actor.id || ++l.rank < 2);
    this.labels.push({ id: actor.id, x, y: y - w * 0.5, size: this.cellPx * size, text, color, t0: this.t, rank: 0, place: this.place });
  }

  /** @param {number} x @param {number} y @param {number} r0 @param {number} r1 @param {string} color @param {number} [life] @param {number} [width] @param {boolean} [under] */
  ring(x, y, r0, r1, color, life = 480, width = 0.07, under = false) {
    this.effect(life, (ctx, k) => {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (1 - k) * 0.9;
      ctx.strokeStyle = pale(color, 0.3);
      ctx.lineWidth = this.cellPx * width * (1 - k * 0.7);
      ctx.beginPath();
      ctx.arc(x, y, r0 + (r1 - r0) * easeOut(k), 0, TAU);
      ctx.stroke();
    }, { under });
  }

  /** @param {number} x @param {number} y @param {number} radius @param {string} color @param {number} [life] */
  flash(x, y, radius, color, life = 380) {
    this.effect(life, (ctx, k) => {
      this.pen.light(ctx, x, y, radius * (0.5 + 0.9 * easeOut(k)), color, 1.2 * (1 - k));
      this.pen.light(ctx, x, y, radius * 0.6 * (1 - k), '#ffffff', 1 - k);
    });
  }

  /** Cercle de runes au sol. @param {number} x @param {number} y @param {number} radius @param {string} color @param {number} [life] */
  rune(x, y, radius, color, life = 900) {
    this.effect(life, (ctx, k) => {
      const alpha = Math.min(1, k * 5) * (1 - smooth((k - 0.65) / 0.35));
      const outer = radius * (0.8 + 0.2 * easeOut(k * 2));
      this.pen.light(ctx, x, y, outer * 1.25, color, 0.45 * alpha);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.strokeStyle = pale(color);
      ctx.lineWidth = this.cellPx * 0.022;
      ctx.beginPath();
      ctx.arc(0, 0, outer, 0, TAU);
      ctx.moveTo(outer * 0.86, 0);
      ctx.arc(0, 0, outer * 0.86, 0, TAU);
      ctx.stroke();
      ctx.rotate(k * 1.4);
      ctx.beginPath();
      for (const start of [0, Math.PI / 3]) {
        for (let i = 0; i <= 3; i++) {
          const a = start + TAU * i / 3;
          const px = Math.cos(a) * outer * 0.86;
          const py = Math.sin(a) * outer * 0.86;
          if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
        }
      }
      for (let i = 0; i < 24; i++) {
        const a = TAU * i / 24;
        const tip = i % 3 ? 0.92 : 0.98;
        ctx.moveTo(Math.cos(a) * outer * 0.88, Math.sin(a) * outer * 0.88);
        ctx.lineTo(Math.cos(a) * outer * tip, Math.sin(a) * outer * tip);
      }
      ctx.stroke();
    }, { under: true });
  }

  /**
   * Gerbe de particules.
   * @param {number} x @param {number} y @param {number} w @param {number} count @param {string|string[]} color
   * @param {{ angle?: number, spread?: number, speed?: number, life?: number, gravity?: number, size?: number, solid?: boolean }} [options]
   */
  burst(x, y, w, count, color, { angle = 0, spread = TAU, speed = 2.4, life = 480, gravity = 0, size = 0.055, solid = false } = {}) {
    for (let i = 0; i < count; i++) {
      const a = angle + (hash(i * 3.1 + this.t) - 0.5) * spread;
      const v = w * speed * (0.35 + 0.65 * hash(i * 7.7 + this.t));
      this.grain({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, gravity: gravity * w, drag: 3, life: life * (0.6 + 0.6 * hash(i * 5)),
        r0: w * size, r1: w * 0.01, color: Array.isArray(color) ? color[i % color.length] : i % 4 ? color : pale(color, 0.7), add: !solid,
      });
    }
  }

  /** Étincelles qui montent. @param {Spot} spot @param {number} count @param {string} color @param {{ span?: number, height?: number }} [options] */
  rise({ x, y, w }, count, color, { span = 700, height = 1 } = {}) {
    for (let i = 0; i < count; i++) {
      this.grain({
        x: x + (hash(i * 2.3 + this.t) - 0.5) * w * 0.9, y: y + w * (0.45 - 0.35 * hash(i * 9)), vy: -w * height * (0.6 + 0.7 * hash(i * 4)),
        drag: 0.7, delay: span * i / count, life: 650 + 350 * hash(i * 6), r0: w * 0.055, r1: w * 0.012, color: i % 3 ? color : pale(color, 0.6),
      });
    }
  }

  /** @param {number} x @param {number} y @param {number} w @param {number} count */
  dust(x, y, w, count) {
    for (let i = 0; i < count; i++) {
      const a = TAU * (i + hash(this.t + i)) / count;
      const v = w * (0.5 + 0.7 * hash(i + this.t * 3));
      this.grain({
        x: x + Math.cos(a) * w * 0.4, y: y + Math.sin(a) * w * 0.32, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.75, drag: 4,
        life: 420 + 260 * hash(i * 7), r0: w * 0.07, r1: w * 0.2, alpha: 0.4, color: '#b9a78a', add: false,
      });
    }
  }

  /** @param {Spot} spot @param {number} count @param {string} color @param {{ life?: number, alpha?: number, rise?: number }} [options] */
  cloud({ x, y, w }, count, color, { life = 1100, alpha = 0.45, rise = 0.15 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = TAU * hash(i * 5.3 + this.t);
      const d = w * 0.9 * Math.sqrt(hash(i * 2.9));
      this.grain({
        x: x + Math.cos(a) * d * 0.5, y: y + Math.sin(a) * d * 0.5, vx: Math.cos(a) * d * 0.9, vy: Math.sin(a) * d * 0.9 - w * rise,
        drag: 2, delay: 160 * hash(i), life: life * (0.7 + 0.5 * hash(i * 8)), r0: w * 0.18, r1: w * 0.5, alpha, color: i % 3 ? color : pale(color, 0.25), add: false,
      });
    }
  }

  /** Lueurs aspirées vers un point. @param {Spot} spot @param {number} count @param {string} color @param {number} span */
  gather({ x, y, w }, count, color, span) {
    this.effect(span + 350, (ctx, _k, age) => {
      for (let i = 0; i < count; i++) {
        const k = (age - span * i / count) / 350;
        if (k < 0 || k > 1) continue;
        const a = TAU * hash(i * 3.7) + k;
        const d = w * 1.5 * (1 - k * k);
        this.pen.light(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, w * 0.1 * (0.5 + k * 0.5), color, Math.min(1, k * 3));
      }
    });
  }

  /** Croissant de lame. @param {number} x @param {number} y @param {number} w @param {number} angle @param {string} color @param {number} life @param {number} [delay] */
  slash(x, y, w, angle, color, life, delay = 0) {
    this.effect(life, (ctx, k) => {
      const radius = w * 0.62;
      const p = easeOut(k);
      const from = -1.6 + p * 1.1;
      const to = -1.6 + p * 2.9;
      ctx.translate(x, y);
      ctx.rotate(angle + 0.9);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1 - k * k;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, 0, radius, from, to);
      ctx.arc(w * 0.1, w * 0.05, radius * (0.72 + 0.27 * k), to, from, true);
      ctx.closePath();
      ctx.fill();
    }, { delay });
  }

  /** @param {number} x @param {number} y @param {number} w @param {string} color @param {number} angle */
  claw(x, y, w, color, angle) {
    this.effect(420, (ctx, k) => {
      const half = w * 0.75;
      const p = easeOut(k * 1.6);
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1 - k * k;
      for (const i of [-1, 0, 1]) {
        const y0 = i * w * 0.24;
        ctx.fillStyle = i ? color : pale(color, 0.5);
        ctx.beginPath();
        ctx.moveTo(-half, y0);
        ctx.quadraticCurveTo(0, y0 - w * 0.16, -half + 2 * half * p, y0);
        ctx.quadraticCurveTo(0, y0 - w * 0.02, -half, y0);
        ctx.fill();
      }
    });
  }

  /** Tache au sol : une teinte opaque, qui se voit aussi sur un sol sombre. @param {number} x @param {number} y @param {number} radius @param {string} color @param {number} grow @param {import('./fx.js').UndoneOnToken} [mark] le coup qui l'a laissée */
  stain(x, y, radius, color, grow, mark) {
    if (this.stains.length >= MAX_STAINS) this.stains.shift();
    this.stains.push({ x, y: y + radius * 0.12, radius, color, t0: this.t, grow, seed: hash(this.t) * 50, place: this.place, life: this.layer.reduced ? REDUCED_LIFE * 2 : STAIN_LIFE, mark });
  }

  /** Le MJ a annulé ce coup (contrat §9.8) : sa tache s'efface, et les PV rendus ne passent pas pour un soin. @param {import('./fx.js').UndoneOnToken} undone */
  undo(undone) {
    const index = lastMarkIndex(this.stains, undone);
    if (index >= 0) this.stains.splice(index, 1);
    const actor = this.actors.get(undone.tokenId);
    if (actor) actor.undoneAt = this.t;
  }

  /** L'âme d'un pion s'élève : son portrait VIVANT, jamais le portrait barré de la mort. @param {Actor} actor @param {Token} living @param {string} [color] */
  soul(actor, living, color = '#a8c8ff') {
    if (this.layer.reduced) return;
    const { x, y, w } = actor.spot;
    // Le portrait seul : ni PV, ni badge, une âme n'a plus d'état.
    const portrait = this.paint({ ...living, hp: null, markers: [], elevation: 0, copyNumber: null }, false);
    this.effect(1300, (ctx, k) => {
      const shrink = 1 - 0.35 * k;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55 * Math.sin(Math.PI * Math.min(1, k * 1.1));
      ctx.translate(x + Math.sin(k * 7) * w * 0.08, y - w * 1.1 * k);
      ctx.scale(shrink * 0.8, shrink * 1.1);
      ctx.drawImage(this.pen.glow(color), -w * 0.6, -w * 0.6, w * 1.2, w * 1.2);
      ctx.drawImage(portrait.canvas, -portrait.side / 2, -portrait.side / 2, portrait.side, portrait.side);
    });
  }

  /** @param {Actor} actor @param {{ ux: number, uy: number }} dir @param {number} force @param {number} [life] */
  recoil(actor, dir, force, life = 360) {
    this.motion(actor, 'hit', life, { ux: dir.ux, uy: dir.uy, force });
  }

  // ── Enchaînement ─────────────────────────────────────────────────────────────────────────────

  /**
   * Réserve les pions d'un effet : il attend celui d'avant, une seconde réelle au plus, puis le recouvre.
   * Deux pions différents jouent en même temps.
   * @param {Actor[]} actors @param {number} length @param {() => void} run @returns {number} début de l'effet
   */
  queue(actors, length, run) {
    const start = Math.min(this.t + MAX_WAIT, Math.max(this.t, ...actors.map((a) => a.busyUntil)));
    for (const actor of actors) actor.busyUntil = start + length;
    this.within(this.placeOf(...actors), () => {
      if (start <= this.t) run();
      else this.later(start - this.t, run);
    });
    return start;
  }

  // ── Une image ────────────────────────────────────────────────────────────────────────────────

  /**
   * Compare les pions vus à ceux de l'image d'avant, et lance ce qui en découle.
   * @param {{ token: Token, shade: 'dimmed'|'forced'|undefined }[]} entries
   * @param {readonly Token[]} everyone tous les pions du plateau : dit seulement POURQUOI un pion manque
   */
  observe(entries, everyone) {
    const seen = new Set(entries.map((e) => e.token.id));
    if (!this.fresh) {
      for (const actor of [...this.actors.values()]) {
        if (seen.has(actor.id)) continue;
        if (this.dying(actor, everyone)) seen.add(actor.id);
        else this.vanish(actor, entries, everyone);
      }
    }
    for (const id of this.actors.keys()) {
      if (!seen.has(id)) {
        this.actors.delete(id);
        this.sprites.delete(id);
      }
    }
    for (const { token, shade } of entries) {
      const actor = this.actors.get(token.id);
      if (actor) {
        actor.shade = shade;
        if (actor.token !== token) {
          const previous = actor.token;
          actor.token = token;
          this.change(actor, previous);
        }
        continue;
      }
      const markers = mergedMarkers(token).markers;
      /** @type {Actor} */
      const added = {
        id: token.id, token, shade, shown: this.fresh, spot: this.spotOf(token), cell: { ...token.cell },
        since: new Map(markers.map((id) => [id, -Infinity])), motions: new Map(), busyUntil: 0, old: null,
        lift: { from: restLift(token), t0: -Infinity }, deathAt: -Infinity, deathEnd: -Infinity,
      };
      this.actors.set(token.id, added);
      this.ghosts = this.ghosts.filter((g) => g.id !== token.id);
    }
  }

  /**
   * Le pion a quitté la table pendant sa mort : il reste à l'écran jusqu'au bout. Seulement s'il est
   * retiré pour de bon ; caché, sorti de la vue ou changé d'étage, il part tout de suite.
   * @param {Actor} actor @param {readonly Token[]} everyone
   */
  dying(actor, everyone) {
    if (!actor.shown || this.layer.reduced || everyone.some((t) => t.id === actor.id)) return false;
    // Mort et retrait arrivés entre deux images : la mort n'a pas encore été jouée.
    const pending = this.inbox.filter((e) => e.tokenId === actor.id);
    if (pending.length) {
      this.inbox = this.inbox.filter((e) => e.tokenId !== actor.id);
      for (const event of pending) if (this.layer.now - event.at < EVENT_LIFE_MS) event.run();
      if (this.t < actor.deathEnd && !actor.token.dead) {
        actor.old = { token: actor.token, until: this.t + MAX_WAIT };
        actor.token = { ...actor.token, dead: true };
      }
    }
    return this.t < actor.deathEnd;
  }

  /**
   * Un pion que la table voyait n'est plus dessiné. L'effet se joue à sa dernière place, et `sees` le
   * tait si cette place n'est plus vue.
   * @param {Actor} actor @param {{ token: Token }[]} entries @param {readonly Token[]} everyone
   */
  vanish(actor, entries, everyone) {
    const sprite = this.sprites.get(actor.id);
    if (!actor.shown || !sprite) return;
    const ref = actor.token.link?.ref;
    const mounted = ref ? entries.find((e) => e.token.rider?.ref === ref && !this.actors.get(e.token.id)?.token.rider) : null;
    const now = everyone.find((t) => t.id === actor.id);
    /** @type {Ghost['kind']} */
    const kind = mounted ? 'mount' : now && !now.hidden && now.levelId !== this.level.id ? 'floor' : 'dissolve';
    const reduced = this.layer.reduced;
    if (kind === 'mount' && reduced) return;
    const { x, y, w } = actor.spot;
    this.within(this.placeOf(actor), () => {
      this.ghosts.push({
        kind, id: actor.id, token: actor.token, sprite, spot: actor.spot, place: /** @type {Place} */ (this.place), t0: this.t,
        life: reduced ? REDUCED_LIFE : { mount: SADDLE, floor: FLOOR_CHANGE, dissolve: DISSOLVE, saddle: SADDLE }[kind], shade: Boolean(actor.shade),
      });
      if (kind === 'dissolve') this.embers(actor);
      if (kind === 'floor') {
        this.rune(x, y, w * 0.8, '#9fd8ff', 1200);
        for (let i = 0; i < 3; i++) {
          this.effect(700, (ctx, k) => {
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = Math.sin(Math.PI * k);
            ctx.strokeStyle = '#9fd8ff';
            ctx.lineWidth = this.cellPx * 0.05;
            ctx.beginPath();
            ctx.ellipse(x, y - k * w * 1.4, w * 0.55, w * 0.2, 0, 0, TAU);
            ctx.stroke();
          }, { delay: 200 + i * 180 });
        }
      }
    });
  }

  /** Braises d'un pion qui se défait. @param {Actor} actor */
  embers(actor) {
    const { x, y, w } = actor.spot;
    const tint = tintOf(actor.token);
    this.rune(x, y, w * 0.6, tint, DISSOLVE);
    for (let i = 0; i < 34; i++) {
      this.grain({
        x: x + (hash(i + this.t) - 0.5) * w * 0.8, y: y + w * (0.4 - 0.8 * i / 34), vx: (hash(i * 11) - 0.5) * w * 0.7, vy: -w * (0.5 + hash(i * 13)),
        drag: 0.6, delay: DISSOLVE * 0.8 * i / 34, life: 700 + 500 * hash(i * 17), r0: w * 0.055, r1: w * 0.01, color: i % 4 ? pale(tint, 0.35) : '#ffffff',
      });
    }
  }

  // ── Gestes attendus du MJ (contrat §9.4) ─────────────────────────────────────────────────────

  /** Le sort dit QUI se téléporte ; où, c'est le MJ qui le dira en déplaçant le pion. @param {Actor} actor */
  expectBlink(actor) {
    if (this.layer.reduced) return;
    // Après un premier saut, le pion dessiné n'a plus de `move` : le trajet déjà caché tient lieu de départ.
    const from = this.blinks.get(actor.id)?.hidden ?? actor.token.move?.startedAt;
    this.blinks.set(actor.id, { until: this.layer.now + GESTURE_WAIT_MS, from, still: new WeakMap() });
  }

  /** @param {string} color */
  expectSummon(color) {
    this.summoning = { until: this.layer.now + GESTURE_WAIT_MS, color };
  }

  /**
   * Le trajet d'un pion téléporté n'est pas montré : il se défait à sa dernière place et arrive à la nouvelle.
   * @param {Token} token @returns {Token} le pion à dessiner
   */
  blinked(token) {
    const blink = this.blinks.get(token.id);
    if (!blink) return token;
    const started = token.move?.startedAt;
    if (started === undefined || started === blink.from) {
      if (this.layer.now > blink.until) this.blinks.delete(token.id);
      return token;
    }
    if (blink.hidden !== started) {
      // Trop tard, ou déjà un second trajet : il se montre comme un autre.
      if (blink.hidden !== undefined || started > blink.until) {
        this.blinks.delete(token.id);
        return token;
      }
      const actor = this.actors.get(token.id);
      const sprite = this.sprites.get(token.id);
      if (actor?.shown && sprite) {
        const { spot } = actor;
        this.within(this.placeOf(actor), () => {
          this.ghosts.push({ kind: 'dissolve', id: `${actor.id}:blink`, token: actor.token, sprite, spot, place: /** @type {Place} */ (this.place), t0: this.t, life: DISSOLVE, shade: Boolean(actor.shade) });
          this.embers(actor);
        });
        actor.shown = false;
      }
      blink.hidden = started;
    }
    let still = blink.still.get(token);
    if (!still) blink.still.set(token, still = { ...token, move: undefined });
    return still;
  }

  /** Première image où un pion est dessiné. @param {Actor} actor */
  enter(actor) {
    // La case était déjà sous les yeux de la table : le pion y ARRIVE. Sinon la table le découvre, et un
    // fondu suffit — un combat qui avance ne fait pas naître une colonne de lumière par porte ouverte.
    const known = this.cellSeen(actor.cell, this.previousMask);
    const walking = tokenPosition(actor.token, this.layer.now, playerMoveStepMs).active;
    if (this.layer.reduced || !known || walking || actor.shade) {
      this.motion(actor, 'reveal', this.layer.reduced ? REDUCED_LIFE : REVEAL);
      return;
    }
    this.within(this.placeOf(actor), () => {
      const { x, y, w } = actor.spot;
      const summoned = this.summoning && this.summoning.until > this.layer.now && actor.token.kind !== 'pc' && !this.blinks.has(actor.id) ? this.summoning.color : null;
      const tint = summoned ?? tintOf(actor.token);
      if (summoned) {
        this.summoning = null;
        this.gather(actor.spot, 24, summoned, 500);
        this.rise(actor.spot, 26, summoned, { height: 1.6 });
        this.quake(0.06, 400);
      }
      this.motion(actor, 'appear', APPEAR);
      actor.busyUntil = this.t + APPEAR;
      this.rune(x, y, w * 0.6, tint, APPEAR);
      this.effect(APPEAR, (ctx, k) => {
        const width = w * 0.63 * (1 - k * 0.6);
        this.pen.light(ctx, x, y - w * 0.6, width, pale(tint), 0.85 * Math.sin(Math.PI * k), w * 1.5);
      });
    });
  }

  /** Un pion déjà vu a changé. @param {Actor} actor @param {Token} before */
  change(actor, before) {
    const token = actor.token;
    const spot = this.spotOf(token);
    if (token.move && token.move.startedAt !== before.move?.startedAt) this.depart(actor);

    if (!before.rider && token.rider) this.saddle(actor, before, spot);
    else if (displayImageUrl(before) !== displayImageUrl(token) && (before.formImageUrl || token.formImageUrl)) this.shift(actor, before);

    if (restLift(before) !== restLift(token)) {
      actor.lift = { from: restLift(before), t0: this.t };
      if (restLift(token) > 0) {
        this.within(this.placeOf(actor), () => {
          this.ring(spot.x, spot.y, spot.w * 0.4, spot.w, '#bfe8ff');
          this.dust(spot.x, spot.y, spot.w, 14);
        });
      }
    }

    if (!before.dead && token.dead) this.fall(actor, before);
    else if (before.dead && !token.dead) this.revive(actor, before);
    else if (token.kind === 'pc' && before.hp && token.hp && before.hp.max === token.hp.max) {
      // ⛔ Seulement les PJ : la table ne connaît pas les PV d'un PNJ, un effet les trahirait.
      const gained = token.hp.current - before.hp.current;
      if (gained > 0) this.queue([actor], 600, () => { if (this.t - (actor.undoneAt ?? -Infinity) > UNDO_GRACE) this.heal(actor, gained); });
      if (token.hp.current <= 0 && before.hp.current > 0) this.motion(actor, 'zero', 1200);
    }

    const markers = mergedMarkers(token).markers;
    for (const id of markers) {
      if (actor.since.has(id)) continue;
      actor.since.set(id, this.layer.reduced ? -Infinity : this.t);
      if (!token.dead) this.within(this.placeOf(actor), () => this.stateEntry(actor, id));
    }
    for (const id of actor.since.keys()) if (!markers.includes(/** @type {any} */ (id))) actor.since.delete(id);

    if (!before.emitsLight && token.emitsLight) {
      this.within(this.placeOf(actor), () => this.kindle(() => actor.spot, /** @type {any} */ (token.emitsLight)));
    }
  }

  /** Départ d'un trajet : ondes ou poussière sous les pas, puis pose sur un cercle de lumière. @param {Actor} actor */
  depart(actor) {
    const { token } = actor;
    const move = token.move;
    if (!move || this.layer.reduced || !tokenPosition(token, this.layer.now, playerMoveStepMs).active) return;
    const path = Array.isArray(move.path) && move.path.length > 1 ? move.path : [move.from, move.to];
    const step = playerMoveStepMs(path.length - 1) * PLAYER_FX_PACE;
    const elapsed = Math.max(0, this.layer.now - move.startedAt) * PLAYER_FX_PACE;
    const gait = this.gaitOf(token);
    const tint = tintOf(token);
    actor.busyUntil = Math.max(actor.busyUntil, this.t + step * (path.length - 1) - elapsed);
    for (let i = 1; i < path.length; i++) {
      const last = i === path.length - 1;
      const { x, y, w } = this.spotAt({ cellX: path[i].a, cellY: path[i].b }, sizeOf(token));
      const place = { parts: [{ cell: { ...path[i] }, sizeCells: sizeOf(token) }] };
      this.within(place, () => this.later(i * step - elapsed, () => {
        if (this.actors.get(actor.id) !== actor || actor.token.move?.startedAt !== move.startedAt) return;
        if (last) {
          this.motion(actor, 'land', 220);
          this.rune(x, y, w * 0.6, tint, 520);
        } else if (gait === 'walk') {
          this.ring(x, y + w * 0.1, w * 0.38, w * 0.6, tint, 420, 0.04, true);
        } else if (gait !== 'fly') {
          this.dust(x, y + w * 0.3, w * 0.8, 7);
          if (gait === 'run') this.speedLines(x, y, w, path[i - 1], path[i]);
        }
      }));
    }
  }

  /** @param {number} x @param {number} y @param {number} w @param {Cell} from @param {Cell} to */
  speedLines(x, y, w, from, to) {
    const a = this.spotAt({ cellX: from.a, cellY: from.b }, 1);
    const b = this.spotAt({ cellX: to.a, cellY: to.b }, 1);
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    this.effect(260, (ctx, k) => {
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.globalAlpha = 0.6 * (1 - k);
      ctx.fillStyle = '#cfe0ff';
      for (const j of [-1, 0, 1]) ctx.fillRect(-w * (0.8 + k), j * w * 0.25, w * 0.8, this.cellPx * 0.03);
    });
  }

  /** Marche, course (au-delà de `speedCells`), galop ou vol. @param {Token} token @returns {'walk'|'run'|'gallop'|'fly'} */
  gaitOf(token) {
    if (restLift(token) > 0) return 'fly';
    if (token.rider || token.mounted) return 'gallop';
    const steps = (token.move?.path?.length ?? 1) - 1;
    return token.speedCells > 0 && steps > token.speedCells ? 'run' : 'walk';
  }

  /** Le cavalier saute en selle, puis le pion fusionné prend la place. @param {Actor} actor @param {Token} before @param {Spot} to */
  saddle(actor, before, to) {
    const sprite = this.sprites.get(actor.id);
    if (this.layer.reduced || !sprite || !actor.shown) return;
    this.sprites.delete(actor.id);
    this.within(this.placeOf(actor), () => {
      this.ghosts.push({ kind: 'saddle', id: actor.id, token: before, sprite, spot: actor.spot, to, place: /** @type {Place} */ (this.place), t0: this.t, life: SADDLE, shade: Boolean(actor.shade) });
      actor.busyUntil = this.t + SADDLE;
      this.later(SADDLE, () => {
        this.motion(actor, 'land', 420);
        this.flash(to.x, to.y, to.w * 0.7, '#ffd98a');
        this.ring(to.x, to.y, to.w * 0.4, to.w * 0.85, '#ffd98a', 600);
        this.dust(to.x, to.y + to.w * 0.2, to.w, 18);
      });
    });
  }

  /** Changement de forme : le portrait se retourne dans un éclat. @param {Actor} actor @param {Token} before */
  shift(actor, before) {
    if (this.layer.reduced) return;
    actor.old = { token: before, until: this.t + MAX_WAIT };
    this.within(this.placeOf(actor), () => {
      const { x, y, w } = actor.spot;
      const tint = tintOf(actor.token);
      this.rune(x, y, w * 0.85, tint, 1500);
      this.gather(actor.spot, 24, tint, 300);
      this.motion(actor, 'flip', MAX_WAIT * 2);
      this.later(MAX_WAIT, () => {
        this.flash(x, y, w * 1.2, tint);
        this.burst(x, y, w, 24, tint);
      });
    });
  }

  // ── Attaques et blessures ────────────────────────────────────────────────────────────────────

  /** @param {Cell} cell @returns {Actor|null} */
  actorAt(cell) {
    for (const actor of this.actors.values()) {
      if (this.grid.cellsOccupied(actor.token.cell, sizeOf(actor.token)).some((c) => c.a === cell.a && c.b === cell.b)) return actor;
    }
    return null;
  }

  /**
   * `weapon`, `move`, `mishap`, `defence`, `impale`, `grave`, `others` : précisions facultatives du contrat §9.3. Absentes ou inconnues, le coup garde
   * son rendu d'origine.
   * @param {{ from: Cell, to: Cell, outcome: string, damage?: number, weapon?: string, element?: string, move?: string, mishap?: string, defence?: string, impale?: boolean, grave?: boolean, others?: { cell: Cell, damage?: number, defence?: string }[] }} op
   */
  attack(op) {
    const attacker = this.actorAt(op.from);
    const target = this.actorAt(op.to);
    // Un des deux pions n'est pas dessiné à la table : montrer l'autre bout du coup le trahirait.
    if (!attacker || !target || attacker === target || !this.sees(this.placeOf(attacker, target))) return;
    this.queue([attacker, target], 600, () => {
      const a = attacker.spot;
      const b = target.spot;
      const distance = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const dir = { ux: (b.x - a.x) / distance, uy: (b.y - a.y) / distance };
      const angle = Math.atan2(dir.uy, dir.ux);
      const line = { a, b, ...dir, angle, distance };
      const critical = op.outcome === 'critical';
      const touched = critical || op.outcome === 'hit';
      // Une maladresse prend la place du coup manqué ; un coup porté malgré elle se joue aussi.
      const mishap = playMishap(this, op.mishap, attacker, line);
      // Rien ne part d'une arme enrayée.
      if (op.mishap === 'jam') {
        jammed(this, attacker, line);
        return;
      }
      if (op.mishap === 'melt') meltWeapon(this, attacker, line, touched);
      if ((mishap || op.mishap === 'melt') && !touched) return;
      const arm = armOf(op.weapon) ?? gunOf(op.weapon) ?? mythosArmOf(op.weapon);
      const close = !arm || arm.close === true;
      const charging = op.move === 'charge';
      const sweeping = op.move === 'sweep';
      // L'abri arrête le tir manqué ; un tir qui porte passe par-dessus.
      const cover = op.defence === 'cover' ? raiseCover(this, target, line) : null;
      const shot = { scene: this, attacker, target, line, end: cover && op.outcome === 'miss' ? cover : endOf(line, op.outcome), element: op.element };
      if (close) {
        const reach = charging ? 0.6 : { miss: 0.3, parried: 0.4 }[op.outcome] ?? 0.45;
        if (sweeping) sweep(this, attacker);
        else if (!mishap) this.motion(attacker, 'lunge', 460, { ...dir, force: Math.min(distance * reach, a.w * (charging ? 1.3 : 0.9)) });
        if (charging) chargeIn(shot);
        // Les deux pions sont loin : un trait de lumière dit qui vise qui.
        if (distance > (a.w + b.w) / 2 + this.cellPx * 1.5) this.streak(a, b, tintOf(attacker.token));
      }
      arm?.launch(shot);
      const damage = Number.isFinite(op.damage) ? Number(op.damage) : null;
      const impact = arm?.impact ?? 200;
      this.later(impact, () => {
        arm?.end?.(shot);
        switch (op.outcome) {
          case 'critical':
          case 'hit':
            if (playDefence(this, op.defence, target, dir) && !damage && !critical) {
              if (op.defence === 'field') this.label(target, '0', '#bfeaff', 0.8);
              break;
            }
            if (damage === 0 && !critical) {
              this.absorb(target, dir);
              break;
            }
            this.strike(attacker, target, dir, angle, critical, damage, { blade: !arm && !sweeping, push: arm?.push });
            arm?.land?.(shot);
            if (close || BODY_WEAPONS.includes(op.weapon ?? '')) elementalTouch(this, target.spot, op.element);
            if (charging) chargeHit(shot);
            if (op.impale === true) impale(this, line, !arm);
            if (op.grave === true) gravelyWounded(this, target);
            break;
          case 'miss':
            if (cover) hitCover(this, cover, angle);
            if (!arm) this.slash(b.x - dir.ux * b.w * 0.45, b.y - dir.uy * b.w * 0.45 - b.w * 0.2, b.w * 0.9, angle, '#b8c2d6', 420);
            this.label(target, 'Manqué', '#c6ccd8');
            break;
          case 'parried':
            if (!playDefence(this, op.defence, target, dir)) this.parry(target, dir);
            break;
          case 'dodged':
            this.motion(target, 'dodge', 420, { ux: -dir.uy, uy: dir.ux });
            this.label(target, 'Esquive', '#5ad66f');
            break;
        }
      });
      this.strikeOthers(attacker, target, op.others, impact, arm?.splash && ((spot) => arm.splash?.(shot, spot)));
    });
  }

  /**
   * Un pouvoir (contrat §9.4 à §9.7 et §9.9) : sort, prière, Trait de créature, point ou action. Muet si son auteur n'est pas dessiné, ou si aucune de ses cibles ne l'est : le montrer dirait
   * qu'il y a quelqu'un là où la table ne voit rien.
   * @param {{ from: Cell, targets?: { cell: Cell, damage?: number }[], area?: { cell: Cell, radiusCells: number }, kind?: string, outcome?: string, wrath?: boolean, trait?: string, point?: string, action?: string, [field: string]: any }} op
   */
  power(op) {
    const caster = this.actorAt(op.from);
    if (!caster || !this.sees(this.placeOf(caster))) return;
    const aimed = Array.isArray(op.targets) ? op.targets : [];
    const seen = new Set();
    const victims = aimed.flatMap((row) => {
      const actor = row?.cell ? this.actorAt(row.cell) : null;
      if (!actor || seen.has(actor) || !this.sees(this.placeOf(caster, actor))) return [];
      seen.add(actor);
      return [{ actor, damage: Number.isFinite(row.damage) ? Number(row.damage) : null }];
    });
    const cell = op.area?.cell;
    /** @type {Place|null} */
    const place = cell ? { parts: [...this.placeOf(caster).parts, { cell, sizeCells: 1 }] } : null;
    const area = cell && place && this.sees(place)
      ? { ...this.spotAt({ cellX: cell.a, cellY: cell.b }, 1), radius: this.cellPx * Math.max(0.5, Number(op.area?.radiusCells) || 0), place } : null;
    if (aimed.length && !victims.length && !area) return;
    this.queue([caster, ...victims.map((v) => v.actor)], 600, () => {
      this.within(this.placeOf(caster), () => {
        switch (op.kind) {
          case 'prayer': playPrayer(this, caster, victims, op); break;
          case 'trait': if (!playPower(this, caster, victims, op) && !playMythosPower(this, caster, victims, op) && !playWarpTrait(this, caster, op)) playTrait(this, caster, victims, op); break;
          case 'point': if (!playFate(this, caster, op) && !playSanity(this, caster, op) && !playDestiny(this, caster, op)) playPoint(this, caster, victims, op); break;
          case 'action':
            if (op.action === 'reload' && !op.progress) reloadMagazine(this, caster);
            else if (!playDeed(this, caster, op) && !playSupport(this, caster, victims, op)) playAction(this, caster, victims, op);
            break;
          default: if (!playConcentration(this, caster, op) && !playMythosSpell(this, caster, victims, area, op) && !playTradition(this, caster, victims, area, op)) playPsychic(this, caster, victims, area, op);
        }
      });
    });
  }

  /**
   * Les autres pions pris dans le même coup, chacun à sa place : celui que la table ne voit pas ne montre rien.
   * @param {Actor} attacker @param {Actor} target @param {{ cell: Cell, damage?: number, defence?: string }[]|undefined} others
   * @param {number} impact @param {((spot: Spot) => void)} [splash] ce que l'arme montre sur chacun, depuis la cible
   */
  strikeOthers(attacker, target, others, impact, splash) {
    if (!Array.isArray(others)) return;
    others.forEach((other, i) => {
      const actor = other?.cell ? this.actorAt(other.cell) : null;
      if (!actor || actor === attacker || actor === target) return;
      if (splash) this.within(this.placeOf(attacker, target, actor), () => this.later(impact + i * 60, () => splash(actor.spot)));
      this.within(this.placeOf(attacker, actor), () => this.later(impact + i * 60, () => {
        const { x, y, w } = actor.spot;
        const dx = x - attacker.spot.x;
        const dy = y - attacker.spot.y;
        const d = Math.hypot(dx, dy) || 1;
        if (!playDefence(this, other.defence, actor, { ux: dx / d, uy: dy / d }) || other.damage) {
          this.recoil(actor, { ux: dx / d, uy: dy / d }, 0.2);
          this.burst(x, y, w, 10, '#ffc46b');
        }
        if (Number.isFinite(other.damage)) this.label(actor, String(other.damage), '#ffe2a0');
      }));
    });
  }

  /**
   * Projectile : `head(ctx, x, y, angle, k)` peint la tête, dans un contexte déjà sauvegardé.
   * @param {{ x: number, y: number }} a @param {{ x: number, y: number }} b @param {number} life @param {string|string[]} color
   * @param {((ctx: Ctx, x: number, y: number, angle: number, k: number) => void)|null} head
   * @param {{ curve?: number, trail?: number, delay?: number }} [options] `curve` : flèche de l'arc, en part de la distance
   */
  shoot(a, b, life, color, head, { curve = 0, trail = 0.12, delay = 0 } = {}) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const at = (/** @type {number} */ k) => {
      const bend = Math.sin(Math.PI * k) * curve;
      return { x: a.x + dx * k - dy * bend, y: a.y + dy * k + dx * bend };
    };
    this.effect(life, (ctx, k) => {
      const here = at(k);
      const next = at(Math.min(1, k + 0.02));
      const angle = k > 0.97 ? Math.atan2(dy, dx) : Math.atan2(next.y - here.y, next.x - here.x);
      for (let i = trail ? 12 : 0; i > 0; i--) {
        const past = k - i * 0.022;
        if (past < 0) continue;
        const p = at(past);
        this.pen.light(ctx, p.x, p.y, this.cellPx * trail * (1.5 - i * 0.08), Array.isArray(color) ? color[i % color.length] : color, 0.5 * (1 - i / 13));
      }
      head?.(ctx, here.x, here.y, angle, k);
    }, { delay });
  }

  /** @param {Actor} attacker @param {Actor} target @param {{ ux: number, uy: number }} dir @param {number} angle @param {boolean} critical @param {number|null} damage @param {{ blade?: boolean, push?: number }} [look] `blade` faux : l'arme a son propre impact */
  strike(attacker, target, dir, angle, critical, damage, { blade = true, push = 0.16 } = {}) {
    const { x, y, w } = target.spot;
    const tint = tintOf(attacker.token);
    this.recoil(target, dir, critical ? 0.3 : push, critical ? 460 : 340);
    if (blade) this.slash(x, y, w * (critical ? 1.35 : 1), angle, tint, critical ? 330 : 240);
    if (critical) {
      if (blade) this.slash(x, y, w * 1.35, angle + 1.5, '#ff6a5a', 330, 70);
      this.quake(0.09, 300);
    }
    this.burst(x, y, w, critical ? 26 : 12, tint, { angle, spread: 2.2, speed: 4, gravity: 3, life: 430 });
    if (damage !== null && damage > 0) this.label(target, String(damage), critical ? '#ff5b4d' : '#ffe2a0', critical ? 1.5 : 1);
    else if (this.layer.reduced) this.label(target, 'Touché', '#ffe2a0');
  }

  /** @param {Actor} target @param {{ ux: number, uy: number }} dir */
  absorb(target, dir) {
    const { x, y, w } = target.spot;
    this.recoil(target, dir, 0.07);
    this.ring(x, y, w * 0.5, w * 0.7, '#b9c4d6', 520, 0.05);
    this.flash(x, y, w * 0.5, '#b9c4d6', 260);
    this.burst(x, y, w, 12, '#dfe8f4', { gravity: 3 });
    this.label(target, '0', '#c6ccd8', 0.8);
  }

  /** @param {Actor} target @param {{ ux: number, uy: number }} dir */
  parry(target, dir) {
    const { w } = target.spot;
    const x = target.spot.x - dir.ux * w * 0.45;
    const y = target.spot.y - dir.uy * w * 0.45;
    this.flash(x, y, w * 0.6, '#dff0ff', 260);
    this.burst(x, y, w, 26, ['#ffffff', '#ffd98a'], { speed: 3, gravity: 3 });
    this.effect(360, (ctx, k) => {
      const half = this.cellPx * 0.3;
      ctx.globalAlpha = 1 - k * k;
      ctx.strokeStyle = '#eef6ff';
      ctx.lineWidth = this.cellPx * 0.06;
      ctx.beginPath();
      ctx.moveTo(x - half, y - half);
      ctx.lineTo(x + half, y + half);
      ctx.moveTo(x - half, y + half);
      ctx.lineTo(x + half, y - half);
      ctx.stroke();
    });
    this.recoil(target, dir, 0.05, 220);
    this.label(target, 'Paré', '#dff0ff');
  }

  /** @param {Spot} a @param {Spot} b @param {string} color */
  streak(a, b, color) {
    this.effect(200, (ctx, k) => {
      for (let i = 6; i >= 0; i--) {
        const at = k - i * 0.05;
        if (at < 0) continue;
        this.pen.light(ctx, a.x + (b.x - a.x) * at, a.y + (b.y - a.y) * at, this.cellPx * 0.2 * (1 - i * 0.1), i ? color : '#ffffff', 0.9 * (1 - i / 7));
      }
    });
  }

  /** @param {Actor} actor @param {number} lost @param {number} max */
  wound(actor, lost, max) {
    const { x, y, w } = actor.spot;
    const heavy = woundIntensity(lost, max) === 'heavy';
    /** @type {import('./fx.js').UndoneOnToken} */
    const mark = { tokenId: actor.id, of: 'wound', hpLost: lost };
    if (!actor.motions.has('hit')) this.recoil(actor, { ux: 1, uy: 0 }, heavy ? 0.26 : 0.1, heavy ? 460 : 300);
    if (heavy) {
      this.stain(x + w * 0.15, y + w * 0.1, w * 0.95, BLOOD[1], 700, mark);
      this.burst(x, y, w, 32, BLOOD, { solid: true, speed: 3.2, gravity: 2, size: 0.07 });
      this.quake(0.09);
    } else {
      this.stain(x, y + w * 0.25, w * 0.5, BLOOD[1], 500, mark);
      this.burst(x, y, w, 10, '#d0202a', { solid: true, speed: 2, gravity: 2 });
    }
  }

  /** @param {Actor} actor @param {number} gained */
  heal(actor, gained) {
    const { x, y, w } = actor.spot;
    const color = '#6fe89a';
    this.rune(x, y, w * 0.7, color, 1200);
    this.rise(actor.spot, 30, color, { height: 1.2 });
    this.effect(900, (ctx, k) => {
      const alpha = Math.sin(Math.PI * k);
      this.pen.light(ctx, x, y, w * 0.9, color, 0.55 * alpha);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#eafff0';
      for (let i = 0; i < 4; i++) {
        const cx = x + (hash(i * 3) - 0.5) * w * 0.9;
        const cy = y + w * 0.3 - w * (0.7 + 0.3 * hash(i)) * k;
        const s = w * 0.07;
        ctx.fillRect(cx - s * 1.5, cy - s / 2, s * 3, s);
        ctx.fillRect(cx - s / 2, cy - s * 1.5, s, s * 3);
      }
    });
    this.label(actor, `+${gained}`, color);
  }

  // ── Mort et retour ───────────────────────────────────────────────────────────────────────────

  /** Le pion vient de passer « mort ». @param {Actor} actor @param {Token} before */
  fall(actor, before) {
    if (this.layer.reduced) return;
    if (this.t - actor.deathAt > 3000 * PLAYER_FX_PACE) {
      actor.old = { token: before, until: this.t + MAX_WAIT };
      this.motion(actor, 'die', 900);
      actor.deathEnd = this.t + DEATH_LIFE;
      // L'outil MJ envoie d'ordinaire la cause juste avant ou juste après ; sinon, une mort sobre.
      this.within(this.placeOf(actor), () => this.later(DEATH_GRACE, () => {
        if (this.t - actor.deathAt > 3000 * PLAYER_FX_PACE && actor.token.dead) {
          actor.deathAt = this.t;
          actor.deathEnd = this.t + DEATH_LIFE;
          this.soul(actor, before);
        }
      }));
    }
  }

  /** @param {Actor} actor @param {string} cause */
  death(actor, cause) {
    const living = actor.token.dead ? actor.old?.token ?? { ...actor.token, dead: false } : actor.token;
    actor.deathAt = this.t;
    if (!actor.token.dead) this.motion(actor, 'die', 900);
    actor.deathEnd = DEATH_LIFE + this.queue([actor], 900, () => {
      const { x, y, w } = actor.spot;
      const color = { fire: '#3a2a22', magic: '#5a3a9a', poison: '#5f8a24', banished: '#5a2a7a', explosion: '#241818' }[cause] ?? BLOOD[1];
      this.stain(x, y, w * (cause === 'dismemberment' ? 1.25 : 0.95), color, 1500, { tokenId: actor.id, of: 'death' });
      switch (cause) {
        case 'fire':
          this.effect(1700, (ctx, k, age) => {
            const alpha = Math.min(1, k * 6) * (1 - smooth((k - 0.6) / 0.4));
            this.pen.light(ctx, x, y, w * 1.25, '#ff6a1f', 0.55 * alpha);
            this.pen.flame(ctx, x, y, w * 0.98, alpha, age, 0);
            this.pen.flame(ctx, x, y, w * 0.8, alpha * 0.8, age, 1);
          });
          this.rise(actor.spot, 40, '#ff7a2a', { height: 1.5, span: 1200 });
          this.cloud(actor.spot, 10, '#241e22', { alpha: 0.5, life: 1600, rise: 0.6 });
          // Toute mort libère une âme (David, 23/12/2026) ; ici, une fois les flammes ouvertes, sinon elles la cachent.
          this.later(950, () => this.soul(actor, living));
          break;
        case 'banished':
          rift(this, actor.spot);
          this.later(700, () => this.soul(actor, living, '#e07aff'));
          break;
        case 'magic':
          this.gather(actor.spot, 26, '#b58aff', 500);
          this.soul(actor, living, '#b58aff');
          this.later(520, () => {
            this.flash(x, y, w * 1.4, '#b58aff', 500);
            this.ring(x, y, 0, w * 1.5, '#b58aff', 620, 0.1);
            this.burst(x, y, w, 30, ['#b58aff', '#ffffff'], { speed: 3 });
          });
          break;
        case 'poison':
          this.cloud(actor.spot, 22, '#5da82a', { life: 1700, rise: 0.4 });
          this.rise(actor.spot, 18, '#9be04a', { height: 0.7 });
          this.later(500, () => this.soul(actor, living));
          break;
        case 'decapitation':
          this.effect(520, (ctx, k) => {
            const half = w * 1.2 * easeOut(k * 4);
            const thickness = w * 0.05 * (1 - k);
            ctx.globalAlpha = 1 - k;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.moveTo(x - half, y - w * 0.12);
            ctx.lineTo(x, y - w * 0.12 - thickness);
            ctx.lineTo(x + half, y - w * 0.12);
            ctx.lineTo(x, y - w * 0.12 + thickness);
            ctx.fill();
          });
          this.later(260, () => {
            this.burst(x, y - w * 0.2, w, 34, BLOOD, { solid: true, angle: -Math.PI / 2, spread: 1.4, speed: 4, gravity: 5, size: 0.07 });
            this.soul(actor, living);
          });
          break;
        case 'explosion':
          explode(this, actor, () => this.soul(actor, living));
          break;
        case 'dismemberment':
          this.claw(x, y, w * 1.2, '#ff4a3a', 0.7);
          this.claw(x, y, w * 1.1, '#ffffff', 2.2);
          this.quake(0.14, 420);
          this.burst(x, y, w, 48, [...BLOOD, '#c0141d'], { solid: true, speed: 4.4, gravity: 3, size: 0.085, life: 640 });
          this.soul(actor, living);
          break;
        default:
          this.burst(x, y, w, 26, BLOOD, { solid: true, speed: 2.6, gravity: 2 });
          this.soul(actor, living);
      }
    });
  }

  /** @param {Actor} actor @param {Token} before */
  revive(actor, before) {
    actor.deathAt = -Infinity;
    actor.deathEnd = -Infinity;
    if (this.layer.reduced) return;
    actor.old = { token: before, until: this.t + MAX_WAIT };
    this.within(this.placeOf(actor), () => {
      const { x, y, w } = actor.spot;
      const color = '#ffe9a8';
      this.rune(x, y, w * 0.9, color, 1500);
      this.rise(actor.spot, 30, color, { height: 1.6 });
      this.effect(1300, (ctx, k) => this.pen.light(ctx, x, y - w * 0.5, w * 0.5, '#fff3c8', Math.sin(Math.PI * k), w * 1.6));
      this.later(MAX_WAIT, () => {
        this.motion(actor, 'land', 320);
        this.flash(x, y, w, color);
      });
    });
  }

  // ── États, tour, portes, lumières ────────────────────────────────────────────────────────────

  /** Mourant : le noir se resserre, trois battements s'affichent, puis tout se tait. @param {Spot} spot */
  heartbeats({ x, y, w }) {
    this.stain(x, y + w * 0.2, w * 0.8, '#7a0b10', 1600);
    this.effect(2500, (ctx, k) => {
      const alpha = Math.min(1, k * 5) * (1 - smooth((k - 0.8) / 0.2));
      const beat = Math.max(0, Math.sin(k * TAU * 3)) ** 6;
      this.pen.light(ctx, x, y, w * (0.7 + 0.4 * beat), '#ff5a3a', (0.35 + 0.6 * beat) * alpha);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#ffa090';
      ctx.lineWidth = w * 0.035;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i <= 90 && i / 90 <= k * 1.15; i++) {
        const d = (i / 30) % 1;
        const jump = d > 0.42 && d < 0.6 ? Math.sin((d - 0.42) / 0.18 * TAU) * w * 0.3 : 0;
        ctx.lineTo(x + (i / 90 - 0.5) * w * 2.8, y - w * 0.95 - jump);
      }
      ctx.stroke();
    });
    // Un anneau sombre, clair au centre : le pion reste lisible.
    this.effect(2500, (ctx, k) => {
      ctx.globalAlpha = 0.6 * Math.min(1, k * 5) * (1 - smooth((k - 0.8) / 0.2));
      const veil = ctx.createRadialGradient(x, y, w * 0.7, x, y, w * 2.8);
      veil.addColorStop(0, '#06030a00');
      veil.addColorStop(0.6, '#06030a');
      veil.addColorStop(1, '#06030a00');
      ctx.fillStyle = veil;
      ctx.fillRect(x - w * 2.8, y - w * 2.8, w * 5.6, w * 5.6);
    }, { under: true });
  }

  /** Ce que l'arrivée d'un état projette autour du pion ; la marque elle-même est dans `arcaneStates.js`. @param {Actor} actor @param {string} id */
  stateEntry(actor, id) {
    const { x, y, w } = actor.spot;
    switch (id) {
      case 'prone': this.later(230, () => { this.dust(x, y + w * 0.15, w * 1.1, 18); this.quake(0.05, 200); }); break;
      case 'stunned': this.flash(x, y - w * 0.3, w * 0.7, '#ffe25a'); break;
      case 'bleeding': this.burst(x, y + w * 0.3, w, 14, ['#b0121a', '#7a0b10'], { angle: Math.PI / 2, spread: 1.6, speed: 1.6, gravity: 2, solid: true }); break;
      case 'surprised': this.motion(actor, 'land', 300); break;
      case 'entangled': this.burst(x, y, w, 12, '#b89a62', { solid: true }); break;
      case 'ablaze': this.flash(x, y, w, '#ff6a1f'); this.rise(actor.spot, 26, '#ff8a2a', { height: 1.4 }); break;
      case 'broken': this.burst(x, y, w, 18, ['#dfe8ff', '#8fa0c0'], { solid: true, speed: 2 }); this.quake(0.04, 180); break;
      case 'poisoned': this.cloud(actor.spot, 10, '#5da82a', { alpha: 0.4 }); break;
      case 'tainted': this.cloud(actor.spot, 10, '#6a5a1c', { rise: -0.1 }); break;
      case 'terror': this.quake(0.07, 500); break;
      case 'incapacitated': this.motion(actor, 'land', 320); break;
      case 'overloaded': this.later(180, () => { this.dust(x, y + w * 0.3, w, 14); this.quake(0.06, 220); }); break;
      case 'dying': this.heartbeats(actor.spot); break;
      case 'frenzy': this.ring(x, y, w * 0.4, w * 1.3, '#ff1f2a', 520, 0.1); this.burst(x, y, w, 20, '#ff3a2a', { speed: 2.2 }); break;
    }
  }

  /** @param {string|null} tokenId */
  observeTurn(tokenId) {
    if (tokenId === this.turnTokenId) return;
    this.turnTokenId = tokenId;
    const actor = tokenId ? this.actors.get(tokenId) : null;
    if (this.fresh || !actor) return;
    this.within(this.placeOf(actor), () => {
      const { x, y, w } = actor.spot;
      this.rune(x, y, w * 0.9, '#ffe08a', 1100);
      this.ring(x, y, w * 0.5, w * 1.5, '#ffe08a', 700);
      this.motion(actor, 'land', 300);
    });
  }

  /** Portes qui s'ouvrent et lampes qui s'allument, là où la table regarde. */
  observeLevel() {
    const doors = new Map((this.level.portals ?? []).map((p) => [p.id, p.state === 'open']));
    for (const portal of this.fresh ? [] : this.level.portals ?? []) {
      if (portal.state === 'open' && this.doors.get(portal.id) === false) this.openDoor(portal);
    }
    this.doors = doors;
    const lamps = new Map((this.level.lights ?? []).map((l) => [l.id, l.on !== false]));
    for (const lamp of this.fresh ? [] : this.level.lights ?? []) {
      if (lamp.on === false || this.lamps.get(lamp.id) !== false) continue;
      const at = this.grid.mapFromGeometryPoint(lamp.at);
      const spot = { x: at.x, y: at.y, w: this.cellPx };
      const cell = this.grid.cellFromPoint(at);
      if (cell) this.within({ parts: [{ cell, sizeCells: 1 }] }, () => this.kindle(() => spot, lamp));
    }
    this.lamps = lamps;
  }

  /** @param {() => Spot} spotOf @param {{ range: number, color: string }} light */
  kindle(spotOf, light) {
    const color = hex6(light.color);
    const radius = this.cellPx * Math.min(2.4, Math.max(0.8, light.range || 0));
    this.effect(1500, (ctx, k, age) => {
      const { x, y } = spotOf();
      const flicker = 1 + 0.06 * Math.sin(age / 45) * (1 - k);
      this.pen.light(ctx, x, y, radius * flicker * (0.35 + 0.65 * smooth(age / 500)), color, 0.4 * smooth(age / 300) * (1 - smooth((k - 0.5) * 2)));
    });
  }

  /** @param {import('../../core/types.js').Portal} portal */
  openDoor(portal) {
    const a = this.grid.mapFromGeometryPoint(portal.a);
    const b = this.grid.mapFromGeometryPoint(portal.b);
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (!(length > 0)) return;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const nx = -(b.y - a.y) / length * this.cellPx * 0.4;
    const ny = (b.x - a.x) / length * this.cellPx * 0.4;
    // Le côté que la table voyait AVANT l'ouverture : la porte ne dit rien de l'autre.
    const side = [1, -1].map((s) => this.grid.cellFromPoint({ x: mid.x + nx * s, y: mid.y + ny * s }))
      .find((cell) => cell !== null && this.cellSeen(cell, this.previousMask));
    if (!side) return;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const thickness = this.cellPx * 0.14;
    this.within({ parts: [{ cell: side, sizeCells: 1 }] }, () => {
      this.effect(1000, (ctx, k, age) => {
        ctx.globalAlpha = 1 - smooth((k - 0.7) / 0.3);
        ctx.translate(a.x, a.y);
        ctx.rotate(angle - 1.45 * smooth((age - 100) / 600));
        ctx.fillStyle = '#7a4c28';
        ctx.fillRect(0, -thickness / 2, length, thickness);
        ctx.fillStyle = '#2e2a30';
        for (const at of [0.2, 0.75]) ctx.fillRect(length * at, -thickness * 0.65, length * 0.07, thickness * 1.3);
      });
      this.later(150, () => this.dust(mid.x, mid.y, this.cellPx, 14));
    });
  }

  // ── Peinture ─────────────────────────────────────────────────────────────────────────────────

  /**
   * Un pion complet, peint par la VRAIE couche des pions dans une toile à part : replis d'image, badges et
   * cerclages compris.
   * @param {Token} token @param {boolean} selected @returns {Sprite}
   */
  paint(token, selected) {
    const { zoom, resolution } = this.layer;
    const position = { cellX: 2, cellY: 2 };
    const spot = this.spotAt(position, sizeOf(token));
    const side = spot.w * 1.25 + 56 / zoom;
    const scale = Math.min(zoom * resolution, MAX_SPRITE_PX / side);
    const canvas = this.pen.canvas(side * scale);
    const ctx = /** @type {Ctx} */ (canvas.getContext('2d'));
    ctx.scale(scale, scale);
    ctx.translate(side / 2 - spot.x, side / 2 - spot.y);
    this.layer.tokensLayer._drawToken(ctx, this.grid, token, position, selected, {
      activeLevelId: this.level.id, isPlayerView: true, role: 'players', zoom, resolution,
    });
    return { key: '', scale: zoom * resolution, version: this.layer.version, canvas, side, w: spot.w, white: null };
  }

  /** Repeint seulement si l'aspect change, ou quand un pincement est fini. @param {string} id @param {Token} token @param {boolean} selected */
  sprite(id, token, selected) {
    const key = `${selected}|${this.layer.aspect(token)}`;
    const known = this.sprites.get(id);
    const scale = this.layer.zoom * this.layer.resolution;
    if (known && known.key === key && known.version === this.layer.version && (known.scale === scale || !this.layer.zoomSettled())) return known;
    const sprite = this.paint(token, selected);
    sprite.key = key;
    this.sprites.set(id, sprite);
    return sprite;
  }

  /** @param {Sprite} sprite */
  whiteOf(sprite) {
    if (!sprite.white) {
      const { width, height } = sprite.canvas;
      sprite.white = this.pen.canvas(width, height);
      const ctx = /** @type {Ctx} */ (sprite.white.getContext('2d'));
      ctx.drawImage(sprite.canvas, 0, 0);
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
    }
    return sprite.white;
  }

  /** @param {Actor} actor @param {MotionKind} kind @returns {(Motion & { k: number })|null} */
  motionOf(actor, kind) {
    const motion = actor.motions.get(kind);
    return motion ? { ...motion, k: clamp((this.t - motion.t0) / motion.life) } : null;
  }

  /** @returns {Pose} */
  restPose() {
    return { dx: 0, dy: 0, lift: 0, rotation: 0, scaleX: 1, scaleY: 1, scale: 1, flash: 0, walk: 0, headingX: 0, halo: 1, grounded: false, alpha: 1 };
  }

  /** @param {Actor} actor @param {number} w @returns {Pose} */
  poseOf(actor, w) {
    const pose = this.restPose();
    const { token } = actor;
    const settled = smooth((this.t - actor.lift.t0) / ZONE_OPENING);
    pose.lift = this.layer.reduced ? restLift(token) : actor.lift.from + (restLift(token) - actor.lift.from) * settled;
    if (token.dead) return this.applyMotions(pose, actor, w);
    if (!this.layer.reduced) this.walkPose(pose, token);
    statePose(pose, mergedMarkers(token).markers, (id) => this.t - (actor.since.get(id) ?? -Infinity), w);
    if (token.kind === 'pc' && token.hp && token.hp.current <= 0) {
      const zero = this.motionOf(actor, 'zero');
      pose.halo = zero ? 0.5 + 0.5 * Math.sign(Math.sin(zero.k * 20)) * (1 - zero.k) : 0.25;
      pose.grounded = !zero;
    }
    return this.applyMotions(pose, actor, w);
  }

  /** @param {Pose} pose @param {Token} token */
  walkPose(pose, token) {
    const move = token.move;
    if (!move || !tokenPosition(token, this.layer.now, playerMoveStepMs).active) return;
    const path = Array.isArray(move.path) && move.path.length > 1 ? move.path : [move.from, move.to];
    const stepMs = playerMoveStepMs(path.length - 1);
    const elapsed = Math.max(0, this.layer.now - move.startedAt);
    const age = elapsed * PLAYER_FX_PACE;
    const total = stepMs * (path.length - 1) * PLAYER_FX_PACE;
    pose.walk = Math.min(smooth(age / 130), smooth((total - age) / 110));
    const step = Math.min(path.length - 2, Math.floor(elapsed / stepMs));
    const from = this.spotAt({ cellX: path[step].a, cellY: path[step].b }, 1);
    const to = this.spotAt({ cellX: path[step + 1].a, cellY: path[step + 1].b }, 1);
    pose.headingX = clamp((to.x - from.x) / this.cellPx, -1, 1);
    const phase = (elapsed / stepMs) % 1;
    const gait = this.gaitOf(token);
    if (gait === 'walk') {
      const contact = Math.max(0, 1 - Math.min(phase, 1 - phase) * 6);
      pose.lift += 0.24 * Math.sin(Math.PI * phase);
      pose.scaleX += 0.07 * contact;
      pose.scaleY -= 0.09 * contact;
    } else {
      pose.lift += 0.1 * pose.walk;
      if (gait === 'gallop') {
        pose.lift += 0.28 * Math.abs(Math.sin(Math.PI * phase));
        pose.rotation += Math.sin(TAU * phase) * 0.09;
      }
    }
  }

  /** @param {Pose} pose @param {Actor} actor @param {number} w */
  applyMotions(pose, actor, w) {
    const land = this.motionOf(actor, 'land');
    if (land) {
      const squash = Math.sin(Math.PI * land.k) * (1 - land.k);
      pose.scaleX += 0.14 * squash;
      pose.scaleY -= 0.16 * squash;
    }
    const lunge = this.motionOf(actor, 'lunge');
    if (lunge) {
      const { k } = lunge;
      const reach = k < 0.25 ? -0.25 * smooth(k / 0.25) : k < 0.45 ? -0.25 + 1.25 * easeOut((k - 0.25) / 0.2) : 1 - smooth((k - 0.45) / 0.55);
      pose.dx += lunge.ux * lunge.force * reach;
      pose.dy += lunge.uy * lunge.force * reach;
      pose.lift += 0.12 * Math.max(0, reach);
      pose.rotation += lunge.ux * 0.16 * reach;
    }
    const hit = this.motionOf(actor, 'hit');
    if (hit) {
      const push = Math.sin(Math.PI * Math.sqrt(hit.k)) * (1 - hit.k) * hit.force;
      pose.dx += hit.ux * w * push * 1.6;
      pose.dy += hit.uy * w * push * 1.6;
      pose.rotation += (hit.ux || 0.6) * push * 1.4;
      pose.flash = clamp(1 - hit.k * 3.2);
    }
    const dodge = this.motionOf(actor, 'dodge');
    if (dodge) {
      const swing = Math.sin(Math.PI * dodge.k);
      pose.dx += dodge.ux * w * 0.45 * swing;
      pose.dy += dodge.uy * w * 0.45 * swing;
      pose.rotation += 0.25 * swing * (dodge.ux || 1);
    }
    for (const kind of ARM_MOTIONS) {
      const motion = this.motionOf(actor, kind);
      if (motion) armPose(pose, kind, motion, w);
    }
    const flip = this.motionOf(actor, 'flip');
    if (flip) {
      pose.scaleX *= Math.max(0.05, Math.abs(Math.cos(flip.k * Math.PI * 3)));
      pose.lift += 0.25 * Math.sin(Math.PI * flip.k);
    }
    return pose;
  }

  /**
   * Un pion flottant : ombre, halo, traînée, sprite.
   * @param {Ctx} ctx @param {Token} token @param {Sprite} sprite @param {Spot} spot @param {Pose} pose
   * @param {{ alpha: number, dissolve: number|null, trail?: Actor, shade: boolean, floating?: number }} look `dissolve` : 0 entier, 1 défait
   */
  drawBody(ctx, token, sprite, spot, pose, { alpha, dissolve, trail, shade, floating = 1 }) {
    const { w } = spot;
    const x = spot.x + pose.dx;
    const y = spot.y + pose.dy;
    const visible = alpha * (shade ? OBSCURED_TOKEN_ALPHA : 1);
    const solid = visible * (dissolve === null ? 1 : 1 - smooth((dissolve - 0.4) / 0.6));
    const height = ((token.dead || pose.grounded ? 0 : FLOAT * floating) + pose.lift) * this.cellPx;
    const tint = token.dead ? '#6b7178' : tintOf(token);

    ctx.save();
    ctx.globalAlpha = clamp(0.8 * solid / (1 + pose.lift));
    ctx.drawImage(this.pen.glow('#000000', 0.45), x - w * 0.54, y - w * 0.42, w * 1.12, w * 1.04);
    ctx.restore();
    if (!token.dead) this.pen.light(ctx, x, y + w * 0.06, w * 0.82, tint, 0.8 * solid * pose.halo);
    if (token.kind === 'pc' && token.hp && token.hp.current <= 0 && !token.dead) this.pen.light(ctx, x, y, w * 0.9, '#ff1e28', 0.75 * solid);

    if (trail && pose.walk > 0 && trail.token.move) {
      for (let i = 7; i > 0; i--) {
        const past = Math.max(trail.token.move.startedAt, this.layer.now - i * 32 / PLAYER_FX_PACE);
        const position = tokenPosition(trail.token, past, playerMoveStepMs);
        // La traînée d'un PNJ ne remonte pas dans le noir d'où il vient.
        if (!this.showsAt(trail, position)) continue;
        const at = this.spotAt(position, sizeOf(trail.token));
        const size = w * (1 - i * 0.05);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.34 * (1 - i / 8) * visible * pose.walk;
        ctx.drawImage(this.pen.glow(pale(tint, 0.35), 0.3), at.x - size / 2, at.y - height - size / 2, size, size);
        if (i % 2) ctx.drawImage(sprite.canvas, at.x - sprite.side / 2, at.y - height - sprite.side / 2, sprite.side, sprite.side);
        ctx.restore();
      }
    }

    // Une bête de deux cases et son sprite d'une case (fusion en cours) gardent chacun leur taille.
    const fit = w / sprite.w;
    ctx.save();
    ctx.translate(x, y - height);
    ctx.rotate(pose.rotation);
    ctx.scale(pose.scaleX * 0.95 * pose.scale * fit, pose.scaleY * 0.95 * pose.scale * fit);
    if (pose.walk > 0) ctx.transform(1, 0, -pose.headingX * 0.13 * pose.walk, 1, 0, 0);
    ctx.globalAlpha = clamp(visible);
    const { side } = sprite;
    if (dissolve === null) {
      ctx.drawImage(sprite.canvas, -side / 2, -side / 2, side, side);
      if (pose.flash > 0) {
        ctx.globalAlpha = clamp(visible * pose.flash);
        ctx.drawImage(this.whiteOf(sprite), -side / 2, -side / 2, side, side);
      }
    } else {
      this.drawTiles(ctx, sprite, dissolve, visible, pale(tint, 0.35));
    }
    ctx.restore();
    return { x, y: y - height, w: w * 0.95, visible };
  }

  /** Le portrait en tuiles, qui se détachent du bas vers le haut. @param {Ctx} ctx @param {Sprite} sprite @param {number} progress @param {number} alpha @param {string} color */
  drawTiles(ctx, sprite, progress, alpha, color) {
    // Une foule qui disparaît d'un coup se découpe plus gros : le coût reste celui de quelques pions.
    const n = this.ghosts.length > 3 ? 6 : 12;
    const source = sprite.canvas.width / n;
    const tile = sprite.side / n;
    const { side, w } = sprite;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = clamp((progress - (1 - j / n) * 0.45 - hash(i * 31 + j * 17) * 0.18) / 0.37);
        if (k >= 1) continue;
        const e = k * k;
        const size = tile * (1 - 0.75 * e) * 1.03;
        const x = (i + 0.5) * tile - side / 2 + (hash(i + j * 9) - 0.5) * w * 0.7 * e;
        const y = (j + 0.5) * tile - side / 2 - w * (0.35 + 0.6 * hash(i * 5 + j)) * e;
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = alpha * (1 - e);
        ctx.drawImage(sprite.canvas, i * source, j * source, source, source, x - size / 2, y - size / 2, size, size);
        // Les tuiles du bord sont vides : sans portrait dessous, une braise dessinerait un carré.
        if (k > 0.05 && Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2) * tile < w * 0.5) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = alpha * 0.5 * Math.sin(Math.PI * k);
          ctx.drawImage(this.pen.glow(color), x - size, y - size, size * 2, size * 2);
        }
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /** @param {Ctx} ctx @param {Actor} actor @param {boolean} selected */
  drawActor(ctx, actor, selected) {
    const token = actor.old ? actor.old.token : actor.token;
    // Le sprite suit l'aspect ; la place, elle, est toujours celle du pion d'aujourd'hui.
    const sprite = this.sprite(actor.id, token, selected);
    const pose = this.poseOf(actor, actor.spot.w);
    const appear = this.motionOf(actor, 'appear');
    const reveal = this.motionOf(actor, 'reveal');
    const die = this.motionOf(actor, 'die');
    if (actor.id === this.turnTokenId) this.drawTurn(ctx, actor.spot);
    const at = this.drawBody(ctx, token, sprite, actor.spot, pose, {
      alpha: (reveal ? smooth(reveal.k) : 1) * pose.alpha,
      dissolve: appear ? 1 - appear.k : null,
      trail: actor,
      shade: Boolean(actor.shade),
      floating: die ? 1 - smooth(die.k) : 1,
    });
    if (token.dead || (appear && appear.k < 0.7)) return;
    const { markers } = mergedMarkers(token);
    if (!markers.length) return;
    ctx.save();
    ctx.globalAlpha = at.visible;
    drawStates(this.pen, ctx, markers, (id) => this.t - (actor.since.get(id) ?? -Infinity), at);
    ctx.restore();
  }

  /** Anneau fixe du pion qui joue. @param {Ctx} ctx @param {Spot} spot */
  drawTurn(ctx, { x, y, w }) {
    this.pen.light(ctx, x, y, w * 0.95, '#ffcf5a', 0.6);
    ctx.save();
    ctx.strokeStyle = '#ffe9b0';
    ctx.lineWidth = this.cellPx * 0.05;
    ctx.beginPath();
    ctx.arc(x, y, w * 0.66, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  /** @param {Ctx} ctx @param {Ghost} ghost */
  drawGhost(ctx, ghost) {
    const k = clamp((this.t - ghost.t0) / ghost.life);
    const pose = this.restPose();
    let alpha = 1;
    /** @type {number|null} */
    let dissolve = null;
    if (this.layer.reduced) {
      alpha = 1 - k;
    } else if (ghost.kind === 'dissolve') {
      dissolve = k;
    } else if (ghost.kind === 'floor') {
      const up = smooth((k - 0.24) / 0.76);
      pose.lift = 1.3 * up;
      pose.scale = 1 - 0.55 * up;
      pose.halo = 1 - up;
      alpha = 1 - up;
    } else if (ghost.kind === 'saddle' && ghost.to) {
      const jump = smooth(k);
      const arc = Math.sin(Math.PI * jump);
      pose.dx = (ghost.to.x - ghost.spot.x) * jump;
      pose.dy = (ghost.to.y - ghost.spot.y) * jump;
      pose.lift = 1.1 * arc;
      pose.scale = 1 + 0.25 * arc;
      pose.rotation = 0.25 * arc;
    }
    this.drawBody(ctx, ghost.token, ghost.sprite, ghost.spot, pose, { alpha, dissolve, shade: ghost.shade });
  }

  /** @param {Ctx} ctx @param {Stain} stain */
  drawStain(ctx, { x, y, radius, color, t0, grow, seed, life }) {
    const age = this.t - t0;
    const spread = easeOut(age / grow);
    if (spread <= 0) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = 0.92 * (1 - (age / life) ** 2);
    for (const [part, fill] of /** @type {[number, string][]} */ ([[1, mixHex(color, '#000000', 0.6)], [0.93, color]])) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = TAU * i / 40;
        const d = radius * spread * part * (0.82 + 0.13 * Math.sin(a * 3 + seed) + 0.09 * Math.sin(a * 7 + seed * 2));
        ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d * 0.88);
      }
      for (let i = 0; i < 12; i++) {
        const a = TAU * hash(i + seed);
        const d = radius * (0.95 + 0.5 * hash(i * 3 + seed)) * spread;
        const size = radius * (0.03 + 0.07 * hash(i * 7)) * part;
        ctx.moveTo(Math.cos(a) * d + size, Math.sin(a) * d * 0.88);
        ctx.arc(Math.cos(a) * d, Math.sin(a) * d * 0.88, size, 0, TAU);
      }
      ctx.fill();
    }
    ctx.restore();
  }

  /** @param {Ctx} ctx @param {boolean} under */
  drawEffects(ctx, under) {
    for (const effect of this.effects) {
      if (effect.under !== under || this.t < effect.t0 || !this.sees(effect.place)) continue;
      ctx.save();
      effect.draw(ctx, clamp((this.t - effect.t0) / effect.life), this.t - effect.t0);
      ctx.restore();
    }
  }

  /** Position calculée depuis l'âge, jamais accumulée. @param {Ctx} ctx */
  drawGrains(ctx) {
    ctx.save();
    for (const g of this.grains) {
      const age = this.t - g.t0 - g.delay;
      if (age < 0 || !this.sees(g.place)) continue;
      const k = age / g.life;
      const s = age / 1000;
      const travel = g.drag ? (1 - Math.exp(-g.drag * s)) / g.drag : s;
      const radius = g.r0 + (g.r1 - g.r0) * easeOut(k);
      ctx.globalCompositeOperation = g.add ? 'lighter' : 'source-over';
      ctx.globalAlpha = g.alpha * (1 - k * k);
      ctx.drawImage(this.pen.glow(g.color), g.x + g.vx * travel - radius, g.y + g.vy * travel + g.gravity * s * s / 2 - radius, radius * 2, radius * 2);
    }
    ctx.restore();
  }

  /** @param {Ctx} ctx */
  drawLabels(ctx) {
    for (const l of this.labels) {
      if (!this.sees(l.place)) continue;
      const age = this.t - l.t0;
      const pop = this.layer.reduced ? 1 : overshoot(age / 220);
      ctx.save();
      ctx.translate(l.x, l.y - l.size * 0.55 * (this.layer.reduced ? 1 : easeOut(age / 900)) - l.rank * this.cellPx * 0.6);
      ctx.scale(pop, pop);
      ctx.globalAlpha = smooth((LABEL_LIFE - age) / 200);
      ctx.font = `800 ${l.size * (l.text.length > 3 ? 0.34 : 0.62)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = l.size * 0.1;
      ctx.strokeStyle = 'rgba(20,8,14,.9)';
      ctx.strokeText(l.text, 0, 0);
      ctx.fillStyle = l.color;
      ctx.fillText(l.text, 0, 0);
      ctx.restore();
    }
  }

  /** Lance ce qui est dû, oublie ce qui est fini. */
  advance() {
    const { t } = this;
    const due = this.tasks.filter((task) => task.at <= t).sort((a, b) => a.at - b.at);
    this.tasks = this.tasks.filter((task) => task.at > t);
    for (const task of due) if (t - task.at < LATE) this.within(task.place, task.run);
    this.grains = this.grains.filter((g) => t - g.t0 < g.delay + g.life);
    this.effects = this.effects.filter((e) => t - e.t0 < e.life);
    this.labels = this.labels.filter((l) => t - l.t0 < LABEL_LIFE);
    this.stains = this.stains.filter((s) => t - s.t0 < s.life);
    this.ghosts = this.ghosts.filter((g) => t - g.t0 < g.life);
    if (this.shake && t - this.shake.t0 >= this.shake.life) this.shake = null;
    for (const actor of this.actors.values()) {
      for (const [kind, motion] of actor.motions) if (t - motion.t0 >= motion.life) actor.motions.delete(kind);
      if (actor.old && t >= actor.old.until) actor.old = null;
    }
  }

  /** Reste-t-il quelque chose qui bouge ? Une tache qui sèche n'en fait pas partie. */
  busy() {
    const { t } = this;
    if (this.tasks.length || this.inbox.length || this.grains.length || this.effects.length || this.ghosts.length || this.shake) return true;
    // Un chiffre posé ne bouge plus : entre son arrivée et son fondu, l'image reste la même.
    if (this.labels.some((l) => t - l.t0 < 900 || t - l.t0 > LABEL_LIFE - 200)) return true;
    if (this.stains.some((s) => t - s.t0 < s.grow)) return true;
    for (const start of this.zones.values()) if (t - start < ZONE_OPENING) return true;
    for (const actor of this.actors.values()) {
      if (actor.motions.size || actor.old || t - actor.lift.t0 < ZONE_OPENING) return true;
      for (const since of actor.since.values()) if (t - since < 900) return true;
    }
    return false;
  }

  /** Délai réel avant la prochaine image utile quand rien ne bouge, ou `null`. @returns {number|null} */
  nextWake() {
    /** @type {number[]} */
    const waits = this.labels.map((l) => (LABEL_LIFE - 200 - (this.t - l.t0)) / PLAYER_FX_PACE);
    if (this.stains.length) waits.push(1000);
    // Un mort retiré attend, immobile, la fin de sa mort : l'image d'après le défait.
    for (const actor of this.actors.values()) if (this.t < actor.deathEnd) waits.push((actor.deathEnd - this.t) / PLAYER_FX_PACE);
    return waits.length ? Math.max(16, Math.min(...waits)) : null;
  }
}

/** Couche « Arcane » : remplace, sur la vue joueurs, `TokensLayer.render` et `FxLayer`. */
export class ArcaneLayer {
  /**
   * @param {{
   *   tokensLayer: TokensLayer,
   *   requestRender?: () => void,
   *   canvasFactory?: (width: number, height: number) => HTMLCanvasElement,
   *   loadImage?: (url: string) => import('./arcaneStates.js').FxImage,
   * }} options
   */
  constructor({ tokensLayer, requestRender = () => {}, canvasFactory, loadImage }) {
    this.tokensLayer = tokensLayer;
    this.requestRender = requestRender;
    this.pen = new ArcanePen({ canvasFactory, loadImage, invalidate: requestRender });
    /** @type {Map<string, ArcaneScene>} */
    this.scenes = new Map();
    this.frame = 0;
    this.now = 0;
    /** @type {number|null} */
    this.origin = null;
    this.t = 0;
    this.zoom = 1;
    this.resolution = 1;
    this.zoomChangedAt = -Infinity;
    this.reduced = false;
    this.version = 0;
    this.resetPending = false;
    /** @type {WeakMap<Token, string>} */
    this.aspects = new WeakMap();
    /** @type {ReturnType<typeof setTimeout>|null} */
    this.timer = null;
    this.wakeAt = Infinity;
  }

  /** Une image de pion ou de badge vient d'arriver : les pions sont à repeindre. */
  refreshSprites() {
    this.version++;
  }

  /**
   * La prochaine image servira de référence : rien de ce qui a changé d'ici là ne se joue. À appeler au
   * chargement, à la reprise du réseau et au rejeu.
   */
  reset() {
    this.resetPending = true;
  }

  /** @param {Token} token */
  aspect(token) {
    let aspect = this.aspects.get(token);
    if (aspect === undefined) this.aspects.set(token, aspect = aspectOf(token));
    return aspect;
  }

  zoomSettled() {
    return this.now - this.zoomChangedAt >= ZOOM_SETTLE_MS;
  }

  /** Une fois par image, avant tout étage. @param {{ now: number, zoom: number, resolution: number, reducedMotion?: boolean }} options */
  beginFrame({ now, zoom, resolution, reducedMotion = false }) {
    this.origin ??= now;
    this.frame++;
    this.now = now;
    this.t = (now - this.origin) * PLAYER_FX_PACE;
    if (zoom !== this.zoom || resolution !== this.resolution) this.zoomChangedAt = this.frame === 1 ? -Infinity : now;
    this.zoom = zoom > 0 ? zoom : 1;
    this.resolution = resolution > 0 ? resolution : 1;
    this.reduced = reducedMotion;
    if (this.resetPending) {
      this.scenes.clear();
      this.resetPending = false;
    }
    for (const [id, scene] of this.scenes) {
      // Un étage que l'écran ne montre plus est oublié : y revenir ne joue rien.
      if (scene.frame < this.frame - 1) this.scenes.delete(id);
    }
  }

  /** @param {Level} level @param {GridAdapter} grid @returns {ArcaneScene} */
  sceneOf(level, grid) {
    let scene = this.scenes.get(level.id);
    if (!scene) this.scenes.set(level.id, scene = new ArcaneScene(this, grid, level));
    scene.grid = grid;
    scene.level = level;
    if (scene.frame !== this.frame) {
      scene.frame = this.frame;
      scene.cellPx = grid.cellBounds({ cellX: 0, cellY: 0 }, 1).width;
    }
    return scene;
  }

  /**
   * Effet de blessure ou de mort (contrat §9). Joué à la prochaine image, si l'étage est affiché et le pion dessiné.
   * @param {NonNullable<ReturnType<typeof import('./fx.js').parseFx>>} fx @param {{ tokenId: string, levelId: string, now: number }} target
   */
  playFx(fx, { tokenId, levelId, now }) {
    const scene = this.scenes.get(levelId);
    if (!scene) return;
    scene.inbox.push({
      at: now,
      tokenId,
      run: () => {
        const actor = scene.actors.get(tokenId);
        if (!actor || !scene.sees(scene.placeOf(actor))) return;
        if (fx.kind === 'death') scene.death(actor, fx.cause);
        else scene.queue([actor], 300, () => scene.wound(actor, fx.hpLost, fx.maxHp));
      },
    });
  }

  /** Coup annulé par le MJ (contrat §9.8) : la trace peut être sur un étage que le pion a quitté. @param {import('./fx.js').UndoneOnToken} undone */
  undoFx(undone) {
    for (const scene of this.scenes.values()) scene.undo(undone);
  }

  /** Pouvoir (contrat §9.4 à §9.7), `fx` d'un genre de `POWER_KINDS`. Un message malformé ne joue rien. @param {any} op @param {{ now: number }} context */
  playPower(op, { now }) {
    if (!op || !Number.isFinite(op.from?.a) || !Number.isFinite(op.from?.b)) return;
    const scene = this.scenes.get(op.levelId);
    // `tokenId` : l'auteur peut être retiré dans la foulée (scission) ; son effet se joue avant qu'il parte.
    if (scene) scene.inbox.push({ at: now, tokenId: scene.actorAt(op.from)?.id, run: () => scene.power(op) });
  }

  /** Attaque (contrat §9.3). Un message malformé ne joue rien. @param {any} op @param {{ now: number }} context */
  playAttack(op, { now }) {
    const ok = (/** @type {any} */ c) => Boolean(c) && Number.isFinite(c.a) && Number.isFinite(c.b);
    if (!op || !ok(op.from) || !ok(op.to) || typeof op.outcome !== 'string') return;
    const scene = this.scenes.get(op.levelId);
    if (scene) scene.inbox.push({ at: now, run: () => scene.attack(op) });
  }

  /**
   * Pions et effets d'un étage, sous le fog.
   * @param {Ctx} ctx @param {GridAdapter} grid @param {Level} level @param {Token[]} tokens
   * @param {import('./tokens.js').SelectionOption|string|null} selection
   * @param {RenderOptions & { everyone?: readonly Token[], turnTokenId?: string|null, context?: string }} options
   *   `context` : ce qui, en changeant, fait une autre vue du même étage (toit, rang dans la pile)
   * @returns {{ renderedTokenIds: string[], moving: boolean, animationActive: boolean }}
   */
  render(ctx, grid, level, tokens, selection, options) {
    const scene = this.sceneOf(level, grid);
    const key = options.context ?? '';
    const blind = options.visionPublished === false;
    if (scene.key !== key || (scene.blind && !blind)) scene.fresh = true;
    scene.key = key;
    scene.blind = blind;
    scene.mask = options.visibleCanvas ? getOrExtractMaskAlpha(options.visibleCanvas, level.widthCells, level.heightCells) : null;
    if (scene.fresh) scene.clear();

    const entries = this.tokensLayer.visibleEntries(grid, tokens, options)
      .map((entry) => (scene.blinks.size ? { ...entry, token: scene.blinked(entry.token) } : entry));
    scene.observe(entries, options.everyone ?? tokens);
    scene.observeTurn(options.turnTokenId ?? null);
    scene.observeLevel();
    const inbox = scene.inbox;
    scene.inbox = [];
    for (const event of inbox) if (this.now - event.at < EVENT_LIFE_MS) event.run();
    scene.advance();

    const selectedId = selectedIdOf(selection);
    let moving = false;
    /** @type {Actor[]} */
    const drawn = [];
    for (const { token } of entries) {
      const actor = /** @type {Actor} */ (scene.actors.get(token.id));
      const position = tokenPosition(token, this.now, playerMoveStepMs);
      moving ||= position.active;
      if (scene.ghosts.some((g) => g.kind === 'saddle' && g.id === token.id)) continue;
      const cell = { a: Math.round(position.cellX), b: Math.round(position.cellY) };
      // Un PNJ qui vient du noir n'est dessiné qu'une fois sous les yeux de la table : son point de
      // départ ne se devine pas. Un pion des joueurs, lui, est toujours montré.
      if (position.active && !scene.showsAt(actor, position)) {
        actor.shown = false;
        continue;
      }
      actor.spot = scene.spotAt(position, sizeOf(token));
      actor.cell = cell;
      if (!actor.shown && !scene.fresh) scene.enter(actor);
      actor.shown = true;
      drawn.push(actor);
    }
    // Retirés pendant leur mort : toujours là, à leur dernière place, tant que la table la voit.
    for (const actor of scene.actors.values()) {
      if (!entries.some((e) => e.token.id === actor.id) && scene.sees(scene.placeOf(actor))) drawn.push(actor);
    }
    // Les morts dessous, ceux qui marchent dessus, puis du haut vers le bas de l'écran.
    drawn.sort((a, b) => Number(Boolean(b.token.dead)) - Number(Boolean(a.token.dead)) ||
      a.spot.y + a.spot.w / 2 - (b.spot.y + b.spot.w / 2));

    ctx.save();
    if (scene.shake) {
      const k = 1 - (this.t - scene.shake.t0) / scene.shake.life;
      const force = scene.shake.force * k * k;
      ctx.translate(Math.sin(this.t * 0.11) * force, Math.cos(this.t * 0.143) * force);
    }
    for (const stain of scene.stains) if (scene.sees(stain.place)) scene.drawStain(ctx, stain);
    scene.drawEffects(ctx, true);
    for (const ghost of scene.ghosts) if (ghost.kind === 'mount' && scene.sees(ghost.place)) scene.drawGhost(ctx, ghost);
    for (const actor of drawn) scene.drawActor(ctx, actor, actor.id === selectedId);
    for (const ghost of scene.ghosts) if (ghost.kind !== 'mount' && scene.sees(ghost.place)) scene.drawGhost(ctx, ghost);
    scene.drawEffects(ctx, false);
    scene.drawGrains(ctx);
    ctx.restore();

    scene.fresh = false;
    scene.previousMask = scene.mask;
    const animationActive = moving || scene.busy();
    if (!animationActive) this.wake(scene.nextWake());
    if (!this.zoomSettled()) this.wake(ZOOM_SETTLE_MS);
    return { renderedTokenIds: drawn.map((a) => a.id), moving, animationActive };
  }

  /** Mots et chiffres, au-dessus du fog pour rester lisibles ; leur case doit être vue. @param {Ctx} ctx @param {Level} level */
  renderLabels(ctx, level) {
    this.scenes.get(level.id)?.drawLabels(ctx);
  }

  /** Une seule image différée à la fois : la plus proche. @param {number|null} delay */
  wake(delay) {
    if (delay === null || (this.timer && this.wakeAt <= this.now + delay)) return;
    if (this.timer) clearTimeout(this.timer);
    this.wakeAt = this.now + delay;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.requestRender();
    }, delay);
  }

  /**
   * Habillage des zones montrées à la table : elles s'ouvrent une fois, puis restent fixes.
   * @param {Level} level @param {GridAdapter} grid @param {readonly Template[]} templates
   * @returns {import('./templates.js').ZoneStyle}
   */
  zoneStyle(level, grid, templates) {
    const scene = this.sceneOf(level, grid);
    const shown = templates.filter((z) => z.levelId === level.id && z.visibleToPlayers);
    const ids = new Set(shown.map((z) => z.id));
    for (const id of scene.zones.keys()) if (!ids.has(id)) scene.zones.delete(id);
    for (const zone of shown) {
      if (scene.zones.has(zone.id)) continue;
      const still = scene.fresh || this.reduced;
      scene.zones.set(zone.id, still ? -Infinity : this.t);
      if (still || zone.shape !== 'circle' || zone.attachedTo || zone.obscures) continue;
      const radius = zone.radiusCells * scene.cellPx;
      scene.within(null, () => scene.later(620, () => {
        if (scene.zones.has(zone.id)) scene.ring(zone.origin.x, zone.origin.y, radius * 0.9, radius * 1.1, hex6(zone.color), 420, 0.07, true);
      }));
    }
    return {
      opening: (zone) => smooth((this.t - (scene.zones.get(zone.id) ?? -Infinity)) / ZONE_OPENING),
      circle: (ctx, zone, radius, cellPx) => {
        if (radius <= 1) return;
        if (zone.obscures) this.drawInk(ctx, zone, radius, cellPx, (this.t - (scene.zones.get(zone.id) ?? -Infinity)) / ZONE_OPENING);
        else drawCircle(ctx, zone, radius, cellPx);
      },
    };
  }

  /** Ténèbres : de l'encre qui s'ouvre. @param {Ctx} ctx @param {Template} zone @param {number} radius @param {number} cellPx @param {number} progress */
  drawInk(ctx, zone, radius, cellPx, progress) {
    const wobble = 1 - clamp(progress);
    ctx.beginPath();
    for (let i = 0; i <= 90; i++) {
      const a = TAU * i / 90;
      // Le bord ondule vers l'intérieur : l'encre ne couvre jamais plus que la zone.
      const d = radius * (0.98 - wobble * 0.12 * (1 + Math.sin(a * 7)) + 0.015 * Math.sin(a * 11));
      ctx.lineTo(zone.origin.x + Math.cos(a) * d, zone.origin.y + Math.sin(a) * d);
    }
    ctx.closePath();
    ctx.globalAlpha = zone.obscures === 'total' ? 0.93 : 0.55;
    ctx.fillStyle = '#07040d';
    ctx.fill();
    ctx.globalAlpha = 0.8;
    ctx.strokeStyle = '#6a4a9a';
    ctx.lineWidth = cellPx * 0.03;
    ctx.stroke();
  }

  /**
   * Repère « regarde ici » : trois ondes et une flèche.
   * @returns {{ durationMs: number, paint: (ctx: Ctx, at: { x: number, y: number }, progress: number, zoom: number) => void }}
   */
  pingStyle() {
    return {
      durationMs: Math.round(1500 / PLAYER_FX_PACE),
      paint: (ctx, { x, y }, progress, zoom) => {
        const age = progress * 1500;
        // Taille d'écran fixe, comme le repère d'origine : lisible aussi de très loin.
        const unit = 44 / zoom;
        const alpha = 1 - smooth((progress - 0.8) / 0.2);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = PING_LIGHT;
        for (let i = 0; i < (this.reduced ? 1 : 3); i++) {
          const k = this.reduced ? 0.5 : (age - i * 280) / 900;
          if (k <= 0 || k >= 1) continue;
          ctx.globalAlpha = (1 - k) * 0.9;
          ctx.lineWidth = unit * 0.08;
          ctx.beginPath();
          ctx.arc(x, y, unit * 1.2 * easeOut(k), 0, TAU);
          ctx.stroke();
        }
        ctx.restore();
        this.pen.light(ctx, x, y, unit * 0.4, PING_LIGHT, alpha);
        const bounce = this.reduced ? 0 : 0.16 * Math.abs(Math.sin(progress * 11));
        this.pen.shape(ctx, 'fleche', x, y - unit * (0.6 + bounce), unit * 0.5, '#e4f4ff', alpha, Math.PI);
      },
    };
  }

  destroy() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.scenes.clear();
  }
}

/** Couleur du repère à l'écran des joueurs. */
export const PING_LIGHT = '#9fd8ff';

/** Aura et gabarit rond : bord de runes, fixe. @param {Ctx} ctx @param {Template} zone @param {number} radius @param {number} cellPx */
function drawCircle(ctx, zone, radius, cellPx) {
  const { x, y } = zone.origin;
  const color = hex6(zone.color);
  const fill = ctx.createRadialGradient(x, y, 0, x, y, radius);
  fill.addColorStop(0, `${color}18`);
  fill.addColorStop(0.8, `${color}40`);
  fill.addColorStop(1, `${color}78`);
  ctx.save();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = pale(color, 0.3);
  // La découpe des murs mange la moitié extérieure du trait : on trace juste en dedans.
  for (const [ratio, width] of [[0.99, 0.035], [0.93, 0.014]]) {
    ctx.lineWidth = cellPx * width;
    ctx.beginPath();
    ctx.arc(x, y, radius * ratio, 0, TAU);
    ctx.stroke();
  }
  ctx.fillStyle = pale(color, 0.55);
  ctx.beginPath();
  for (let i = 0; i < 28; i++) {
    const a = TAU * i / 28;
    const half = cellPx * (i % 4 ? 0.042 : 0.085);
    const cx = x + Math.cos(a) * radius * 0.96;
    const cy = y + Math.sin(a) * radius * 0.96;
    ctx.moveTo(cx + half, cy);
    ctx.lineTo(cx, cy + half);
    ctx.lineTo(cx - half, cy);
    ctx.lineTo(cx, cy - half);
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
}
