// @ts-check

import { TokensLayer, tokenPosition, TOKEN_MOVE_STEP_MS } from '../layers/tokens.js';
import { linkedTint, mixHex } from '../medallion.js';

/**
 * Moteur de la page de démonstration (`demo.html`), repris du catalogue Arcane validé par David le
 * 23/12/2026. Il joue des effets À LA DEMANDE, là où `layers/arcane.js` les déduit de ce que la table voit.
 *
 * ⛔ **Hors du jeu** : aucune vue ne l'importe, il ne lit ni store ni réseau.
 *
 * Chaque pion est peint UNE fois par la vraie `TokensLayer` dans une toile, puis cette toile est déplacée,
 * inclinée ou découpée. Aucune image n'est demandée quand rien ne bouge.
 *
 * @typedef {CanvasRenderingContext2D} Ctx
 * @typedef {import('../../core/types.js').Cell} Cell
 * @typedef {import('../../core/types.js').Level} Level
 * @typedef {import('../../core/types.js').Token & { absent?: boolean, bonds?: boolean }} Pion
 * @typedef {{ x: number, y: number, w: number }} Lieu centre et diamètre, en pixels carte
 * @typedef {{ dx: number, dy: number, leve: number, rot: number, sx: number, sy: number, blanc: number, marche: number, dir: number, part: number|null, vient: number|null, meurt: number|null, sol?: boolean, ech?: number, alpha?: number, halo?: number }} Pose
 * @typedef {{ ux?: number, uy?: number, n?: number, f?: number }} Elan
 * @typedef {{ id: string, type: string, t0: number, duree: number } & Elan} Anim
 * @typedef {{ x: number, y: number, vx: number, vy: number, g: number, frein: number, retard: number, vie: number, r0: number, r1: number, o: number, c: string, melange: GlobalCompositeOperation, t0: number }} Grain
 * @typedef {{ genre: 'onde'|'rune'|'colonne'|'taille'|'texte', x: number, y: number, w: number, t0: number, vie: number, c: string, a?: number, texte?: string, de?: string }} Marque
 * @typedef {{ cle: string, c: HTMLCanvasElement, cote: number, blanc: HTMLCanvasElement|null }} Sprite
 * @typedef {(g: Ctx, k: number, age: number) => void} Dessin
 */

export const TAU = Math.PI * 2;
/** @param {number} v @param {number} [a] @param {number} [b] */
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** @param {number} t */
export const lisse = (t) => { const u = clamp(t); return u * u * (3 - 2 * u); };
/** @param {number} t */
export const sortie = (t) => 1 - (1 - clamp(t)) ** 3;
/** @param {number} t */
export const rebond = (t) => { const u = clamp(t); return Math.max(0, 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2); };
/** @param {number} n */
export const hasard = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

const PART = 1150;
const VIENT = 950;

/** @param {number} w @param {number} [h] */
function toile(w, h = w) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}
/** @param {HTMLCanvasElement} c */
const pinceau = (c) => /** @type {Ctx} */ (c.getContext('2d'));

/** @param {string} couleur @param {number} dur */
function peintHalo(couleur, dur) {
  const c = toile(128);
  const x = pinceau(c);
  const g = x.createRadialGradient(64, 64, 64 * dur, 64, 64, 64);
  g.addColorStop(0, couleur + 'ff');
  g.addColorStop(0.5, couleur + '80');
  g.addColorStop(1, couleur + '00');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return c;
}

export class Scene {
  /** @param {{ grid: import('../../grid/GridAdapter.js').GridAdapter, etage: Level, invalide: () => void }} options */
  constructor({ grid, etage, invalide }) {
    this.grid = grid;
    this.etage = etage;
    this.invalide = invalide;
    this.version = 0;
    this.couche = new TokensLayer({ invalidate: () => { this.version++; invalide(); } });
    /** @type {Pion[]} */
    this.pions = [];
    /** Rôles tenus par un autre pion que celui du même nom (combat libre). @type {Record<string, string>} */
    this.roles = {};
    /** @type {string|null} */
    this.selection = null;
    this.t = 0;
    this.zoom = 1;
    this.res = 1;
    this.pas = 1;
    /** Durée d'affichage des chiffres et des mots, dans le temps de la scène. */
    this.dureeTexte = 1150;
    /** Mouvement réduit demandé par le système : l'écran ne tremble pas. */
    this.calme = false;
    /** @type {Map<string, Sprite>} */
    this.sprites = new Map();
    /** @type {Map<string, HTMLCanvasElement>} */
    this.halos = new Map();
    /** @type {Map<string, HTMLImageElement>} */
    this.images = new Map();
    /** @type {Grain[]} */
    this.grains = [];
    /** @type {Marque[]} */
    this.marques = [];
    /** @type {{ a: number, fn: () => void }[]} */
    this.file = [];
    /** @type {{ t0: number, vie: number, f: number }|null} */
    this.secousse = null;
    /** @type {Map<string, Anim>} */
    this.anims = new Map();
    /** @type {{ t0: number, vie: number, d: Dessin, sous: boolean }[]} */
    this.fxs = [];
    /** Ce qui reste affiché une fois l'effet fini : sous les pions, puis dessus. @type {((g: Ctx) => void)[]} */
    this.fixes = [];
    /** @type {((g: Ctx) => void)[]} */
    this.dessus = [];
    /** Déformations propres à un effet, par pion. @type {Map<string, (o: Pose, w: number) => void>} */
    this.poseLibre = new Map();
    /** Début de chaque état, par pion et état. @type {Map<string, number>} */
    this.depuis = new Map();
  }

  vide() {
    this.file = [];
    this.anims.clear();
    this.grains = [];
    this.marques = [];
    this.fxs = [];
    this.secousse = null;
    this.selection = null;
    this.depuis = new Map();
    this.poseLibre = new Map();
    this.fixes = [];
    this.dessus = [];
    this.roles = {};
    this.sprites.clear();
  }

  /** Quelque chose se joue-t-il encore, chiffres affichés et étincelles mis à part ? */
  get occupe() {
    return this.file.length > 0 || this.anims.size > 0 || this.fxs.length > 0 || this.pions.some((p) => this.enMouvement(p));
  }

  /** @param {Pion} p */
  teinte(p) { return linkedTint(p) ?? '#8a8f98'; }
  /** @param {string} c @param {number} [dur] */
  halo(c, dur = 0) {
    const k = c + dur;
    let h = this.halos.get(k);
    if (!h) this.halos.set(k, h = peintHalo(c, dur));
    return h;
  }

  /** Le pion peint par la vraie couche, une seule fois tant que son aspect ne change pas. @param {Pion} p @returns {Sprite} */
  sprite(p) {
    const ech = this.zoom * this.res;
    const cle = JSON.stringify([this.version, ech, p.dead, p.hp, p.health, this.selection === p.id, p.imageUrl, p.sizeCells, p.rider?.ref]);
    let s = this.sprites.get(p.id);
    if (!s || s.cle !== cle) {
      const w = this.grid.cellBounds({ cellX: 0, cellY: 0 }, p.sizeCells).width;
      const cote = w * 1.25 + 56 / this.zoom; // marge pour la pastille de PV, à taille d'écran fixe
      const c = toile(cote * ech);
      const x = pinceau(c);
      const pos = { cellX: 2, cellY: 2 };
      const b = this.grid.cellBounds(pos, p.sizeCells);
      x.scale(ech, ech);
      x.translate(cote / 2 - (b.x + b.width / 2), cote / 2 - (b.y + b.height / 2));
      // Les états sont peints par la scène, en grand : pas de badge en double.
      this.couche._drawToken(x, this.grid, { ...p, markers: [] }, pos, this.selection === p.id,
        { activeLevelId: this.etage.id, isPlayerView: true, zoom: this.zoom, resolution: this.res });
      s = { cle, c, cote, blanc: null };
      this.sprites.set(p.id, s);
    }
    return s;
  }
  /** Silhouette blanche, pour l'éclair d'un coup reçu. @param {Pion} p */
  spriteBlanc(p) {
    const s = this.sprite(p);
    if (!s.blanc) {
      s.blanc = toile(s.c.width);
      const x = pinceau(s.blanc);
      x.drawImage(s.c, 0, 0);
      x.globalCompositeOperation = 'source-atop';
      x.fillStyle = '#fff';
      x.fillRect(0, 0, s.c.width, s.c.width);
    }
    return s.blanc;
  }

  // ---- ordres ----
  /** @param {string} id pion ou rôle @param {string} type @param {number} duree @param {Elan} [plus] */
  anime(id, type, duree, plus = {}) {
    const vrai = this.roles[id] ?? id;
    this.anims.set(vrai + ':' + type, { id: vrai, type, t0: this.t, duree, ...plus });
    this.invalide();
  }
  /** @param {Pion} p @param {string} type */
  anim(p, type) {
    const a = this.anims.get(p.id + ':' + type);
    return a ? { ux: 0, uy: 0, n: 0, f: 0, ...a, k: clamp((this.t - a.t0) / a.duree) } : null;
  }
  /** @param {number} ms @param {() => void} fn */
  dans(ms, fn) { this.file.push({ a: this.t + ms, fn }); this.invalide(); }
  /** @param {string} id pion ou rôle @returns {Pion} */
  pion(id) {
    const vrai = this.roles[id] ?? id;
    const p = this.pions.find((x) => x.id === vrai);
    if (!p) throw new Error(`Pion absent de la scène : ${id}`);
    return p;
  }
  /** @param {Pion} p @param {import('../../core/types.js').CellPoint|null} [c] @returns {Lieu} */
  centre(p, c = null) {
    const b = this.grid.cellBounds(c ?? tokenPosition(p, this.t), p.sizeCells);
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width };
  }
  /** @param {Pion} p */
  enMouvement(p) { return tokenPosition(p, this.t).active; }

  /** Trajet donné, ou en ligne case par case. @param {Pion} p @param {Cell} vers @param {Cell[]} [trajet] @returns {number} sa durée */
  deplace(p, vers, trajet) {
    const path = trajet ?? [{ ...p.cell }];
    let c = path[path.length - 1];
    while (c.a !== vers.a || c.b !== vers.b) {
      c = { a: c.a + Math.sign(vers.a - c.a), b: c.b + Math.sign(vers.b - c.b) };
      path.push(c);
    }
    if (path.length < 2) return 0;
    p.move = { from: { ...p.cell }, to: { ...vers }, path, startedAt: this.t };
    p.cell = { ...vers };
    const d = (path.length - 1) * TOKEN_MOVE_STEP_MS;
    this.dans(d, () => this.arrive(p));
    if (p.bonds) {
      for (let i = 1; i < path.length - 1; i++) {
        this.dans(i * TOKEN_MOVE_STEP_MS, () => {
          const q = this.centre(p, { cellX: path[i].a, cellY: path[i].b });
          this.marques.push({ genre: 'onde', x: q.x, y: q.y + q.w * 0.08, w: q.w * 0.75, t0: this.t, vie: 420, c: mixHex(this.teinte(p), '#ffffff', 0.5) });
        });
      }
    }
    return d;
  }
  /** @param {Pion} p */
  arrive(p) {
    this.anime(p.id, 'pose', 220);
    this.marques.push({ genre: 'rune', ...this.centre(p), t0: this.t, vie: 520, c: this.teinte(p) });
  }
  /** @param {Pion} p */
  part(p) {
    const lieu = this.centre(p);
    this.anime(p.id, 'part', PART);
    this.marques.push({ genre: 'rune', ...lieu, t0: this.t, vie: PART, c: this.teinte(p) });
    this.braises(lieu, 34, this.teinte(p), PART * 0.8);
    this.dans(PART, () => { p.absent = true; });
  }
  /** @param {Pion} p */
  vient(p) {
    p.absent = false;
    const lieu = this.centre(p);
    this.anime(p.id, 'vient', VIENT);
    this.marques.push({ genre: 'colonne', ...lieu, t0: this.t, vie: VIENT, c: this.teinte(p) });
    this.marques.push({ genre: 'rune', ...lieu, t0: this.t, vie: VIENT, c: this.teinte(p) });
  }

  // ---- particules : position calculée depuis leur âge, jamais accumulée ----
  /** @param {Partial<Grain> & { x: number, y: number, vie: number, r0: number, r1: number, o: number, c: string }} g */
  grain(g) { this.grains.push({ t0: this.t, vx: 0, vy: 0, retard: 0, g: 0, frein: 0, melange: 'source-over', ...g }); }
  /** @param {number} x @param {number} y @param {number} w @param {number} n */
  poussiere(x, y, w, n) {
    for (let i = 0; i < n; i++) {
      const a = TAU * (i + hasard(this.t + i)) / n;
      const v = w * (0.5 + 0.7 * hasard(i + this.t * 3));
      this.grain({ x: x + Math.cos(a) * w * 0.4, y: y + Math.sin(a) * w * 0.32, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.75, frein: 4, vie: 420 + 260 * hasard(i * 7), r0: w * 0.07, r1: w * 0.2, o: 0.4, c: '#b9a78a' });
    }
  }
  /** @param {Lieu} lieu @param {number} n @param {string} c @param {number} etale */
  braises({ x, y, w }, n, c, etale) {
    for (let i = 0; i < n; i++) {
      this.grain({ x: x + (hasard(i + this.t) - 0.5) * w * 0.8, y: y + w * (0.4 - 0.8 * i / n), vx: (hasard(i * 11) - 0.5) * w * 0.7, vy: -w * (0.5 + hasard(i * 13)), frein: 0.6, retard: etale * i / n, vie: 700 + 500 * hasard(i * 17), r0: w * 0.055, r1: w * 0.01, o: 1, c: i % 4 ? mixHex(c, '#ffffff', 0.35) : '#ffffff', melange: 'lighter' });
    }
  }
  /** @param {Lieu} lieu @param {number} n @param {number} ux @param {number} uy @param {string} c */
  etincelles({ x, y, w }, n, ux, uy, c) {
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(uy, ux) + (hasard(i + this.t) - 0.5) * 2.2;
      const v = w * (1.5 + 2.6 * hasard(i * 3));
      this.grain({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: w * 3, frein: 3, vie: 260 + 260 * hasard(i * 5), r0: w * 0.05, r1: w * 0.012, o: 1, c, melange: 'lighter' });
    }
  }

  // ---- une image ----
  /** @param {Ctx} ctx @param {number} t @param {number} zoom @param {number} res @returns {boolean} faut-il une autre image ? */
  rendre(ctx, t, zoom, res) {
    this.t = t;
    this.zoom = zoom;
    this.res = res;
    this.pas = this.grid.cellBounds({ cellX: 0, cellY: 0 }, 1).width;
    const dus = this.file.filter((f) => f.a <= t).sort((a, b) => a.a - b.a);
    this.file = this.file.filter((f) => f.a > t);
    for (const f of dus) f.fn();
    for (const [k, a] of this.anims) if (t - a.t0 >= a.duree) this.anims.delete(k);
    this.grains = this.grains.filter((g) => t - g.t0 < g.retard + g.vie);
    for (const m of this.marques) if (m.genre === 'texte') m.vie = this.dureeTexte;
    this.marques = this.marques.filter((m) => t - m.t0 < m.vie);
    this.fxs = this.fxs.filter((f) => t - f.t0 < f.vie);
    if (this.secousse && (this.calme || t - this.secousse.t0 >= this.secousse.vie)) this.secousse = null;

    ctx.save();
    if (this.secousse) {
      const k = 1 - (t - this.secousse.t0) / this.secousse.vie;
      const f = this.secousse.f * k * k;
      ctx.translate(Math.sin(t * 0.11) * f, Math.cos(t * 0.143) * f);
    }
    for (const m of this.marques) if (m.genre === 'onde' || m.genre === 'rune') this.marque(ctx, m);
    this.dessineFx(ctx, true);
    const vus = this.pions.filter((p) => !p.absent).map((p) => {
      const c = this.centre(p);
      return { p, ...c, haut: this.enMouvement(p) ? 1 : 0, bas: c.y + c.w / 2 };
    });
    vus.sort((a, b) => (a.p.dead ? -1 : 0) - (b.p.dead ? -1 : 0) || a.haut - b.haut || a.bas - b.bas);
    for (const v of vus) this.dessinePion(ctx, v.p, v.x, v.y, v.w, this.pose(v.p, v.w));
    this.dessineFx(ctx, false);
    for (const m of this.marques) if (m.genre !== 'onde' && m.genre !== 'rune') this.marque(ctx, m);
    for (const g of this.grains) this.dessineGrain(ctx, g);
    ctx.restore();
    return this.occupe || this.grains.length > 0 || this.marques.length > 0 || !!this.secousse;
  }

  /** @param {Pion} p @param {number} w @returns {Pose} */
  pose(p, w) {
    /** @type {Pose} */
    const o = { dx: 0, dy: 0, leve: 0, rot: 0, sx: 1, sy: 1, blanc: 0, marche: 0, dir: 0, part: null, vient: null, meurt: null };
    const m = p.move;
    if (m && this.enMouvement(p)) {
      const age = this.t - m.startedAt;
      const total = (m.path.length - 1) * TOKEN_MOVE_STEP_MS;
      o.marche = Math.min(lisse(age / 130), lisse((total - age) / 110));
      const i = clamp(Math.floor(age / TOKEN_MOVE_STEP_MS), 0, m.path.length - 2);
      o.dir = m.path[i + 1].a - m.path[i].a;
      if (p.bonds) {
        const f = (age / TOKEN_MOVE_STEP_MS) % 1;
        o.leve += 0.24 * Math.sin(Math.PI * f) - 0.1 * o.marche;
        const e = Math.max(0, 1 - Math.min(f, 1 - f) * 6);
        o.sx += 0.07 * e;
        o.sy -= 0.09 * e;
      }
    }
    const pose = this.anim(p, 'pose');
    if (pose) { const e = Math.sin(Math.PI * pose.k) * (1 - pose.k); o.sx += 0.14 * e; o.sy -= 0.16 * e; }
    const el = this.anim(p, 'elan');
    if (el) {
      const k = el.k < 0.25 ? -0.25 * lisse(el.k / 0.25) : el.k < 0.45 ? -0.25 + 1.25 * sortie((el.k - 0.25) / 0.2) : 1 - lisse((el.k - 0.45) / 0.55);
      o.dx += el.ux * el.n * k;
      o.dy += el.uy * el.n * k;
      o.leve += 0.12 * Math.max(0, k);
      o.rot += el.ux * 0.16 * k;
    }
    const to = this.anim(p, 'touche');
    if (to) {
      const k = Math.sin(Math.PI * Math.sqrt(to.k)) * (1 - to.k);
      o.dx += to.ux * w * to.f * k * 1.6;
      o.dy += to.uy * w * to.f * k * 1.6;
      o.rot += (to.ux || 0.6) * to.f * 1.4 * k;
      o.blanc = clamp(1 - to.k * 3.2);
    }
    const es = this.anim(p, 'esquive');
    if (es) { const k = Math.sin(Math.PI * es.k); o.dx += es.ux * w * 0.45 * k; o.dy += es.uy * w * 0.45 * k; o.rot += 0.25 * k * (es.ux || 1); }
    o.part = this.anim(p, 'part')?.k ?? null;
    o.vient = this.anim(p, 'vient')?.k ?? null;
    o.meurt = this.anim(p, 'meurt')?.k ?? null;
    return o;
  }

  /** @param {Ctx} ctx @param {number} x @param {number} y @param {number} rx @param {number} ry @param {number} o */
  ombre(ctx, x, y, rx, ry, o) {
    ctx.globalAlpha = clamp(o);
    ctx.drawImage(this.halo('#000000', 0.45), x - rx, y - ry, rx * 2, ry * 2);
    ctx.globalAlpha = 1;
  }

  /** Le pion flotte sur sa lumière, file en traînée et se défait en braises. @param {Ctx} ctx @param {Pion} p @param {number} x @param {number} y @param {number} w @param {Pose} o */
  dessinePion(ctx, p, x, y, w, o) {
    const s = this.sprite(p);
    const c = p.dead ? '#6b7178' : this.teinte(p);
    const clair = mixHex(c, '#ffffff', 0.35);
    const flotte = p.dead || o.sol ? 0 : o.meurt !== null ? 0.09 * (1 - lisse(o.meurt)) : 0.09;
    const h = (flotte + o.leve + 0.1 * o.marche) * this.pas;
    const visible = (o.alpha ?? 1) * (o.part !== null ? 1 - lisse((o.part - 0.5) / 0.5) : o.vient !== null ? lisse(o.vient * 2) : 1);
    this.ombre(ctx, x + o.dx + w * 0.02, y + o.dy + w * 0.1, w * 0.56, w * 0.52, 0.8 * visible);
    if (!p.dead) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = clamp(0.8 * visible * (o.halo ?? 1));
      ctx.drawImage(this.halo(c), x + o.dx - w * 0.82, y + o.dy - w * 0.76, w * 1.64, w * 1.64);
      ctx.restore();
    }
    if (o.marche > 0 && p.move) {
      for (let i = 7; i > 0; i--) { // Traînée : les places où le pion était vraiment.
        const q = this.centre(p, tokenPosition(p, Math.max(p.move.startedAt, this.t - i * 32)));
        const e = w * (1 - i * 0.05);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.34 * (1 - i / 8);
        ctx.drawImage(this.halo(clair, 0.3), q.x - e / 2, q.y - h - e / 2, e, e);
        if (i % 2) { ctx.globalAlpha *= 0.9; ctx.drawImage(s.c, q.x - s.cote / 2, q.y - h - s.cote / 2, s.cote, s.cote); }
        ctx.restore();
      }
    }
    ctx.save();
    ctx.translate(x + o.dx, y + o.dy - h);
    ctx.rotate(o.rot);
    ctx.scale(o.sx * 0.95 * (o.ech ?? 1), o.sy * 0.95 * (o.ech ?? 1));
    ctx.globalAlpha = clamp(o.alpha ?? 1);
    if (o.marche > 0) ctx.transform(1, 0, -o.dir * 0.13 * o.marche, 1, 0, 0);
    const defait = o.part !== null ? o.part : o.vient !== null ? 1 - o.vient : null;
    if (defait === null) {
      ctx.drawImage(s.c, -s.cote / 2, -s.cote / 2, s.cote, s.cote);
      if (o.blanc > 0) { ctx.globalAlpha *= o.blanc; ctx.drawImage(this.spriteBlanc(p), -s.cote / 2, -s.cote / 2, s.cote, s.cote); }
    } else { // Le pion est découpé en tuiles qui se détachent du bas vers le haut.
      const n = 13;
      const px = s.c.width / n;
      const cs = s.cote / n;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const k = clamp((defait - (1 - j / n) * 0.45 - hasard(i * 31 + j * 17) * 0.18) / 0.37);
          if (k >= 1) continue;
          const e = k * k;
          const t = cs * (1 - 0.75 * e) * 1.03;
          const X = (i + 0.5) * cs - s.cote / 2 + (hasard(i + j * 9) - 0.5) * w * 0.7 * e;
          const Y = (j + 0.5) * cs - s.cote / 2 - w * (0.35 + 0.6 * hasard(i * 5 + j)) * e;
          ctx.globalAlpha = 1 - e;
          ctx.drawImage(s.c, i * px, j * px, px, px, X - t / 2, Y - t / 2, t, t);
          if (k > 0.05) {
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = 0.5 * Math.sin(Math.PI * k);
            ctx.drawImage(this.halo(clair), X - t, Y - t, t * 2, t * 2);
            ctx.globalCompositeOperation = 'source-over';
          }
        }
      }
    }
    ctx.restore();
    if (defait === null || defait < 0.3) this.etats(ctx, p, x + o.dx, y + o.dy - h, w * 0.95);
  }

  /** Marques des états : `Atelier` les peint. @param {Ctx} _g @param {Pion} _p @param {number} _x @param {number} _y @param {number} _w */
  etats(_g, _p, _x, _y, _w) {}

  /** @param {Ctx} ctx @param {boolean} sous */
  dessineFx(ctx, sous) {
    for (const d of sous ? this.fixes : this.dessus) { ctx.save(); d(ctx); ctx.restore(); }
    for (const f of this.fxs) {
      if (f.sous !== sous || this.t < f.t0) continue;
      ctx.save();
      f.d(ctx, clamp((this.t - f.t0) / f.vie), this.t - f.t0);
      ctx.restore();
    }
  }

  /** @param {Ctx} ctx @param {Marque} m */
  marque(ctx, m) {
    const age = this.t - m.t0;
    if (age < 0) return;
    const k = age / m.vie;
    ctx.save();
    if (m.genre === 'onde') {
      ctx.globalAlpha = 0.6 * (1 - k);
      ctx.strokeStyle = m.c;
      ctx.lineWidth = m.w * 0.05 * (1 - k);
      ctx.beginPath();
      ctx.ellipse(m.x, m.y + m.w * 0.08, m.w * (0.5 + 0.3 * sortie(k)), m.w * (0.46 + 0.28 * sortie(k)), 0, 0, TAU);
      ctx.stroke();
    }
    if (m.genre === 'rune') {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.sin(Math.PI * Math.sqrt(k));
      ctx.translate(m.x, m.y);
      ctx.rotate(k * 1.2);
      ctx.strokeStyle = mixHex(m.c, '#ffffff', 0.4);
      const e = m.w * (0.55 + 0.18 * sortie(k));
      ctx.lineWidth = m.w * 0.018;
      for (const f of [1, 0.86]) { ctx.beginPath(); ctx.arc(0, 0, e * f, 0, TAU); ctx.stroke(); }
      for (const d of [0, Math.PI / 3]) {
        ctx.beginPath();
        for (let i = 0; i < 4; i++) { const a = d + TAU * i / 3; ctx.lineTo(Math.cos(a) * e * 0.86, Math.sin(a) * e * 0.86); }
        ctx.stroke();
      }
      for (let i = 0; i < 24; i++) {
        const a = TAU * i / 24;
        const f = i % 3 ? 0.93 : 0.99;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * e * 0.88, Math.sin(a) * e * 0.88);
        ctx.lineTo(Math.cos(a) * e * f, Math.sin(a) * e * f);
        ctx.stroke();
      }
    }
    if (m.genre === 'colonne') {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.85 * Math.sin(Math.PI * k);
      const l = m.w * 0.9 * (1 - k * 0.6);
      ctx.drawImage(this.halo(mixHex(m.c, '#ffffff', 0.4)), m.x - l * 0.7, m.y - m.w * 2.1, l * 1.4, m.w * 3);
    }
    if (m.genre === 'taille') { // Croissant de lame
      ctx.translate(m.x, m.y);
      ctx.rotate((m.a ?? 0) + 0.9);
      const e = m.w * 0.62;
      const p = sortie(k);
      const d = -1.6 + p * 1.1;
      const f = -1.6 + p * 2.9;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1 - k * k;
      ctx.fillStyle = m.c;
      ctx.beginPath();
      ctx.arc(0, 0, e, d, f);
      ctx.arc(m.w * 0.1, m.w * 0.05, e * (0.72 + 0.27 * k), f, d, true);
      ctx.closePath();
      ctx.fill();
    }
    if (m.genre === 'texte' && m.texte) {
      const e = rebond(age / 220);
      ctx.translate(m.x, m.y - m.w * 0.55 * sortie(age / 900));
      ctx.scale(e, e);
      ctx.globalAlpha = lisse((m.vie - age) / 350);
      ctx.font = `800 ${m.w * (m.texte.length > 3 ? 0.34 : 0.62)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = m.w * 0.1;
      ctx.strokeStyle = 'rgba(20,8,14,.9)';
      ctx.strokeText(m.texte, 0, 0);
      ctx.fillStyle = m.c;
      ctx.fillText(m.texte, 0, 0);
    }
    ctx.restore();
  }

  /** @param {Ctx} ctx @param {Grain} g */
  dessineGrain(ctx, g) {
    const age = this.t - g.t0 - g.retard;
    if (age < 0) return;
    const k = age / g.vie;
    const s = age / 1000;
    const d = g.frein ? (1 - Math.exp(-g.frein * s)) / g.frein : s;
    const e = Math.max(0, g.r0 + (g.r1 - g.r0) * sortie(k));
    ctx.globalCompositeOperation = g.melange;
    ctx.globalAlpha = clamp(g.o * (1 - k * k));
    ctx.drawImage(this.halo(g.c), g.x + g.vx * d - e, g.y + g.vy * d + g.g * s * s / 2 - e, e * 2, e * 2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}
