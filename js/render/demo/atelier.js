// @ts-check

import { mixHex } from '../medallion.js';
import { Scene, clamp, lisse, sortie, rebond, hasard, TAU } from './scene.js';

/**
 * Vocabulaire d'effets de la page de démonstration : briques, signatures de magie et marques des états.
 * Repris tel quel du catalogue Arcane validé par David le 23/12/2026 — d'où des dessins denses, une ligne
 * par figure : ils se relisent à l'écran, pas dans le texte.
 *
 * @typedef {import('./scene.js').Ctx} Ctx
 * @typedef {import('./scene.js').Pion} Pion
 * @typedef {import('./scene.js').Lieu} Lieu
 * @typedef {Pion['markers'][number]} Etat
 * @typedef {keyof typeof DESSINS} NomDessin
 * @typedef {{ nom: string, c: string, f?: string, arc?: string[], d?: NomDessin }} Signature
 */

/** @param {string} c @param {number} [t] */
const clair = (c, t = 0.4) => mixHex(c, '#ffffff', t);
/** @param {string} c @param {number} [t] */
const sombre = (c, t = 0.5) => mixHex(c, '#000000', t);

/** Dessins simples, sur une trame de 24 × 24. */
export const DESSINS = {
  marteau: 'M2 4l3-2h14l3 2v6l-3 2h-5l1 11H9l1-11H5l-3-2z',
  loup: 'M4 2l4 5h8l4-5v10l-4 4-4 6-4-6-4-4zM8 10l3 2-3 1zM16 10l-3 2 3 1z',
  trident: 'M11 23V14H8c-3 0-5-2-5-5V3h2v6c0 2 1 3 3 3h3V1h2v11h3c2 0 3-1 3-3V3h2v6c0 3-2 5-5 5h-3v9z',
  portail: 'M3 23V9c0-10 18-10 18 0v14h-5V10c0-4-8-4-8 0v13z',
  soleil: 'M12 7a5 5 0 1 0 .01 0zM11 0h2v5h-2zM11 19h2v5h-2zM0 11h5v2H0zM19 11h5v2h-5zM3 4l1-1 4 4-1 1zM20 3l1 1-4 4-1-1zM3 20l4-4 1 1-4 4zM21 20l-1 1-4-4 1-1z',
  egide: 'M12 1l9 3v8c0 5-4 9-9 11-5-2-9-6-9-11V4zM12 6l-5 2v4c0 3 2 5 5 7 3-2 5-4 5-7V8z',
  ble: 'M11 24V2h2v22zM12 8C7 8 6 5 6 2c4 0 6 3 6 6zM12 8c5 0 6-3 6-6-4 0-6 3-6 6zM12 15c-5 0-6-3-6-6 4 0 6 3 6 6zM12 15c5 0 6-3 6-6-4 0-6 3-6 6zM12 22c-5 0-6-3-6-6 4 0 6 3 6 6zM12 22c5 0 6-3 6-6-4 0-6 3-6 6z',
  coeur: 'M12 22C4 15 2 11 2 8a5 5 0 0 1 10-2 5 5 0 0 1 10 2c0 3-2 7-10 14z',
  bois: 'M11 23v-8C5 15 3 10 3 2h2c0 4 1 6 3 7V3h2v7h4V3h2v6c2-1 3-3 3-7h2c0 8-2 13-8 13v8z',
  balance: 'M11 2h2v3h8v2h-2l3 8c-1 4-7 4-8 0l3-8h-4v13h4v2H7v-2h4V7H7l3 8c-1 4-7 4-8 0l3-8H3V5h8z',
  piece: 'M12 1a11 11 0 1 0 .01 0zM12 4a8 8 0 1 1-.01 0zM8 8h8v8H8z',
  croix: 'M4 2l8 8 8-8 2 2-8 8 8 8-2 2-8-8-8 8-2-2 8-8-8-8z',
  aileron: 'M2 21c7-3 9-9 10-19 6 6 8 12 7 19z',
  crane: 'M12 1a10 10 0 0 0-10 10c0 3 1 5 4 7v5h3v-3h1.500v3h3v-3H15v3h3v-5c3-2 4-4 4-7A10 10 0 0 0 12 1zM8 9a2.500 2.500 0 1 0 .01 0zM16 9a2.500 2.500 0 1 0 .01 0zM12 14l1.500 3h-3z',
  poing: 'M4 8c0-3 3-4 4-2 1-3 4-3 4 0 1-3 4-3 4 0 1-2 4-1 4 2v8c0 4-3 6-7 6H9c-3 0-5-3-5-6zM8 8v5M12 7v6M16 8v5',
  eclair: 'M14 0L4 14h7l-3 10L20 9h-8z',
  oeil: 'M0 12C5 4 19 4 24 12 19 20 5 20 0 12zM12 7a5 5 0 1 0 .01 0z',
  chaine: 'M7 2a5 5 0 0 1 5 5v3H9V7a2 2 0 0 0-4 0v4a2 2 0 0 0 4 0h3a5 5 0 0 1-10 0V7a5 5 0 0 1 5-5zM17 22a5 5 0 0 1-5-5v-3h3v3a2 2 0 0 0 4 0v-4a2 2 0 0 0-4 0h-3a5 5 0 0 1 10 0v4a5 5 0 0 1-5 5z',
  fleche: 'M12 1l9 10h-6v12H9V11H3z',
  feuille: 'M12 23c-9-6-9-15 0-22 9 7 9 16 0 22zM11.500 5v15h1V5z',
  plume: 'M4 22C5 10 11 3 21 2c0 9-6 15-14 16l-2 4z',
};
/** @type {Map<string, Path2D>} */
const TRACES = new Map();
/** @param {NomDessin} n */
const trace = (n) => { let p = TRACES.get(n); if (!p) TRACES.set(n, p = new Path2D(DESSINS[n])); return p; };

/** Signatures de magie. `c` : couleur ; `f` : forme du projectile et de l'impact. @type {Record<string, Signature>} */
export const VENTS = {
  aqshy: { nom: 'Aqshy, le Feu', c: '#ff6a1f', f: 'feu' },
  azyr: { nom: 'Azyr, les Cieux', c: '#4d8dff', f: 'eclair' },
  chamon: { nom: 'Chamon, le Métal', c: '#f0b82e', f: 'eclats' },
  ghur: { nom: 'Ghur, la Bête', c: '#c9782c', f: 'griffes' },
  ghyran: { nom: 'Ghyran, la Vie', c: '#35c46a', f: 'lianes' },
  hysh: { nom: 'Hysh, la Lumière', c: '#fff3c4', f: 'rayon' },
  shyish: { nom: 'Shyish, la Mort', c: '#9a4be0', f: 'faux' },
  ulgu: { nom: 'Ulgu, l’Ombre', c: '#8f97ab', f: 'fumee' },
  mineure: { nom: 'Magie mineure et d’arcane', c: '#8fb4ff', f: 'orbe' },
  haute: { nom: 'Haute Magie', c: '#ffffff', f: 'prisme', arc: ['#ff6a1f', '#f0b82e', '#35c46a', '#4d8dff', '#9a4be0', '#fff3c4'] },
  sorcellerie: { nom: 'Sorcellerie', c: '#b0307a', f: 'maudit' },
  naturelle: { nom: 'Magie naturelle', c: '#a9c24a', f: 'feuilles' },
  necromancie: { nom: 'Nécromancie', c: '#5fe0a8', f: 'crane' },
  demonologie: { nom: 'Démonologie', c: '#e03434', f: 'octogramme' },
  nurgle: { nom: 'Nurgle', c: '#a4b332', f: 'mouches' },
  slaanesh: { nom: 'Slaanesh', c: '#f070c4', f: 'rubans' },
  tzeentch: { nom: 'Tzeentch', c: '#38a8ff', f: 'prisme', arc: ['#38a8ff', '#ff58c8', '#8a5bff', '#38ffd8'] },
  waaagh: { nom: 'Waaagh !', c: '#6fdc2c', f: 'poing' },
  gueule: { nom: 'Grande Gueule', c: '#d0522c', f: 'gueule' },
  mer: { nom: 'Mathlann, la Mer', c: '#2fc0c8', f: 'vague' },
  elfique: { nom: 'Magie elfique', c: '#a8ecff', f: 'etoile' },
};

/** @type {Record<string, Signature>} */
export const DIEUX = {
  sigmar: { nom: 'Sigmar', c: '#ffcf4a', d: 'marteau' }, ulric: { nom: 'Ulric', c: '#bfe4ff', d: 'loup' },
  shallya: { nom: 'Shallya', c: '#ffffff', d: 'coeur' }, morr: { nom: 'Morr', c: '#8d7bd8', d: 'portail' },
  manann: { nom: 'Manann', c: '#2fa8c8', d: 'trident' }, myrmidia: { nom: 'Myrmidia', c: '#ff8a3c', d: 'egide' },
  rhya: { nom: 'Rhya', c: '#d8c23c', d: 'ble' }, taal: { nom: 'Taal', c: '#4fae5a', d: 'bois' },
  verena: { nom: 'Verena', c: '#dfe6f2', d: 'balance' }, ranald: { nom: 'Ranald', c: '#c9a0ff', d: 'croix' },
  handrich: { nom: 'Handrich', c: '#e8b33a', d: 'piece' }, solkan: { nom: 'Solkan', c: '#ffe07a', d: 'soleil' },
  stromfels: { nom: 'Stromfels', c: '#3c7f9c', d: 'aileron' }, mathlann: { nom: 'Mathlann', c: '#58d8d0', d: 'trident' },
};

/** @type {Record<string, Signature>} */
export const SOUFFLES = {
  feu: { nom: 'Feu', c: '#ff6a1f' }, froid: { nom: 'Froid', c: '#a8e4ff' }, poison: { nom: 'Poison', c: '#8fc93a' },
  corrosion: { nom: 'Corrosion', c: '#d8e04a' }, foudre: { nom: 'Foudre', c: '#6fa0ff' }, fumee: { nom: 'Fumée', c: '#9a95a5' },
};

export class Atelier extends Scene {
  /** Rôles des scènes : l'attaquant à distance, la cible, l'attaquant au contact, la grande créature. */
  get A() { return this.pion('mage'); }
  get B() { return this.pion('gobelin'); }
  get C() { return this.pion('naine'); }
  get T() { return this.pion('troll'); }

  /** Un coup au contact et son issue. @param {Pion} a @param {Pion} b @param {'hit'|'critical'|'dodged'} issue @param {number} [degats] */
  attaque(a, b, issue, degats = issue === 'critical' ? 11 : 5) {
    const A = this.centre(a), B = this.centre(b), n = Math.hypot(B.x - A.x, B.y - A.y) || 1;
    const ux = (B.x - A.x) / n, uy = (B.y - A.y) / n, an = Math.atan2(uy, ux);
    this.elan(a, b);
    if (issue === 'dodged') {
      this.dans(110, () => this.anime(b.id, 'esquive', 420, { ux: -uy, uy: ux }));
      this.dans(210, () => this.texte(b, 'Esquive', '#5ad66f'));
      return;
    }
    this.dans(200, () => {
      const crit = issue === 'critical', c = this.teinte(a);
      this.anime(b.id, 'touche', crit ? 460 : 340, { ux, uy, f: crit ? 0.3 : 0.16 });
      this.marques.push({ genre: 'taille', x: B.x, y: B.y, w: B.w * (crit ? 1.35 : 1), t0: this.t, vie: crit ? 330 : 240, a: an, c });
      if (crit) this.marques.push({ genre: 'taille', x: B.x, y: B.y, w: B.w * 1.35, t0: this.t + 70, vie: 330, a: an + 1.5, c: '#ff6a5a' });
      this.etincelles(B, crit ? 26 : 12, ux, uy, c);
      this.texte(b, String(degats), crit ? '#ff5b4d' : '#ffe2a0', crit ? 1.5 : 1);
      this.flaque(B.x, B.y + B.w * 0.2, B.w * (crit ? 0.8 : 0.45), '#a5121b', 600);
      if (crit) this.secoue(0.09, 300);
      this.perd(b, degats);
    });
  }
  /** @param {Pion} p @param {number} n */
  perd(p, n) {
    if (!p.hp) return;
    const current = Math.max(0, p.hp.current - n);
    p.hp = { ...p.hp, current };
    this.invalide();
  }

  /** @param {string} n */
  image(n) { let i = this.images.get(n); if (!i) { i = new Image(); i.onload = () => this.invalide(); i.src = `assets/fx/${n}.webp`; this.images.set(n, i); } return i; }
  /** @param {number} vie @param {import('./scene.js').Dessin} d @param {{ sous?: boolean, retard?: number }} [options] */
  fx(vie, d, { sous = false, retard = 0 } = {}) { this.fxs.push({ t0: this.t + retard, vie, d, sous }); this.invalide(); }
  /** @param {Ctx} ctx @param {number} x @param {number} y @param {number} r @param {string} c @param {number} [a] @param {number} [ry] */
  lueur(ctx, x, y, r, c, a = 1, ry = r) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= clamp(a); ctx.drawImage(this.halo(c), x - r, y - ry, r * 2, ry * 2); ctx.restore(); }
  /** @param {Ctx} ctx @param {number} x @param {number} y @param {number} r @param {string} c @param {number} [a] */
  voile(ctx, x, y, r, c, a = 1) { ctx.save(); ctx.globalAlpha *= clamp(a); ctx.drawImage(this.halo(c, 0.35), x - r, y - r, r * 2, r * 2); ctx.restore(); }
  /** @param {Ctx} ctx @param {NomDessin} nom @param {number} x @param {number} y @param {number} t @param {string} c @param {number} [a] @param {number} [rot] */
  dessin(ctx, nom, x, y, t, c, a = 1, rot = 0) { ctx.save(); ctx.globalAlpha *= clamp(a); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(t / 24, t / 24); ctx.translate(-12, -12); ctx.fillStyle = c; ctx.fill(trace(nom), 'evenodd'); ctx.restore(); }
  /** @param {number} [f] @param {number} [vie] */
  secoue(f = 0.08, vie = 280) { this.secousse = { t0: this.t, vie, f: this.pas * f }; }
  /** @param {Pion} p @param {string} texte @param {string} c @param {number} [gros] */
  texte(p, texte, c, gros = 1) { const B = this.centre(p); this.marques = this.marques.filter((m) => m.de !== p.id); this.marques.push({ genre: 'texte', de: p.id, x: B.x, y: B.y - B.w * 0.5, w: this.pas * gros, t0: this.t, vie: 1150, texte, c }); this.invalide(); }
  /** @param {Pion} p @param {Pion} de @param {number} [f] @param {number} [vie] */
  touche(p, de, f = 0.18, vie = 360) { const a = this.centre(de), b = this.centre(p), n = Math.hypot(b.x - a.x, b.y - a.y) || 1; this.anime(p.id, 'touche', vie, { ux: (b.x - a.x) / n, uy: (b.y - a.y) / n, f }); }
  /** @param {Pion} p @param {Pion} vers @param {number} [r] */
  elan(p, vers, r = 0.45) { const a = this.centre(p), b = this.centre(vers), n = Math.hypot(b.x - a.x, b.y - a.y) || 1; this.anime(p.id, 'elan', 460, { ux: (b.x - a.x) / n, uy: (b.y - a.y) / n, n: Math.min(n * r, a.w * 0.9) }); }

  // ---- briques ----
  /** @param {number} x @param {number} y @param {number} r @param {string} c @param {number} [vie] @param {{ d?: NomDessin|null, cote?: number, sens?: number, a?: number }} [options] */
  rune(x, y, r, c, vie = 900, { d = null, cote = 3, sens = 1, a = 1 } = {}) {
    this.fx(vie, (g, k) => {
      const o = Math.min(1, k * 5) * (1 - lisse((k - 0.65) / 0.35)) * a, R = r * (0.8 + 0.2 * sortie(k * 2)), l = this.pas * 0.022;
      this.lueur(g, x, y, R * 1.25, c, 0.45 * o);
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = o; g.translate(x, y); g.strokeStyle = clair(c); g.lineWidth = l;
      g.beginPath(); g.arc(0, 0, R, 0, TAU); g.stroke(); g.beginPath(); g.arc(0, 0, R * 0.86, 0, TAU); g.stroke();
      g.save(); g.rotate(k * 1.4 * sens);
      for (let j = 0; j < (cote === 4 ? 2 : cote === 3 ? 2 : 1); j++) { g.beginPath(); for (let i = 0; i <= cote; i++) { const q = TAU * i / cote + j * Math.PI / cote; g.lineTo(Math.cos(q) * R * 0.86, Math.sin(q) * R * 0.86); } g.stroke(); }
      for (let i = 0; i < 24; i++) { const q = TAU * i / 24, z = i % 3 ? 0.92 : 0.98; g.beginPath(); g.moveTo(Math.cos(q) * R * 0.88, Math.sin(q) * R * 0.88); g.lineTo(Math.cos(q) * R * z, Math.sin(q) * R * z); g.stroke(); }
      g.restore(); if (d) this.dessin(g, d, 0, 0, R * 0.9, clair(c), 0.8);
    }, { sous: true });
  }
  /** @param {number} x @param {number} y @param {number} r0 @param {number} r1 @param {string} c @param {number} [vie] @param {number} [ep] @param {boolean} [sous] */
  onde(x, y, r0, r1, c, vie = 480, ep = 0.07, sous = false) {
    this.fx(vie, (g, k) => { g.globalCompositeOperation = 'lighter'; g.globalAlpha = (1 - k) * 0.9; g.strokeStyle = clair(c, 0.3); g.lineWidth = this.pas * ep * (1 - k * 0.7); g.beginPath(); g.arc(x, y, r0 + (r1 - r0) * sortie(k), 0, TAU); g.stroke(); }, { sous });
  }
  /** @param {number} x @param {number} y @param {number} r @param {string} c @param {number} [vie] */
  eclat(x, y, r, c, vie = 380) { this.fx(vie, (g, k) => { this.lueur(g, x, y, r * (0.5 + 0.9 * sortie(k)), c, 1.2 * (1 - k)); this.lueur(g, x, y, r * 0.6 * (1 - k), '#ffffff', 1 - k); }); }
  /** @param {number} x @param {number} y @param {number} w @param {number} n @param {string|string[]} c @param {{ a?: number, ouvre?: number, v?: number, vie?: number, g?: number, taille?: number, normal?: boolean }} [options] */
  eventail(x, y, w, n, c, { a = 0, ouvre = TAU, v = 2.4, vie = 480, g = 0, taille = 0.055, normal = false } = {}) {
    for (let i = 0; i < n; i++) { const q = a + (hasard(i * 3.1 + this.t) - 0.5) * ouvre, s = w * v * (0.35 + 0.65 * hasard(i * 7.7 + this.t)); this.grain({ x, y, vx: Math.cos(q) * s, vy: Math.sin(q) * s, g: g * w, frein: 3, vie: vie * (0.6 + 0.6 * hasard(i * 5)), r0: w * taille, r1: w * 0.01, o: 1, c: Array.isArray(c) ? c[i % c.length] : i % 4 ? c : clair(c, 0.7), melange: normal ? 'source-over' : 'lighter' }); }
  }
  /** @param {number} x @param {number} y @param {number} w @param {number} n @param {string} c @param {{ duree?: number, h?: number, large?: number, taille?: number }} [options] */
  monte(x, y, w, n, c, { duree = 700, h = 1, large = 0.9, taille = 0.055 } = {}) {
    for (let i = 0; i < n; i++) this.grain({ x: x + (hasard(i * 2.3 + this.t) - 0.5) * w * large, y: y + w * (0.45 - 0.35 * hasard(i * 9)), vx: 0, vy: -w * h * (0.6 + 0.7 * hasard(i * 4)), frein: 0.7, retard: duree * i / n, vie: 650 + 350 * hasard(i * 6), r0: w * taille, r1: w * 0.012, o: 1, c: i % 3 ? c : clair(c, 0.6), melange: 'lighter' });
  }
  /** @param {number} x @param {number} y @param {number} w @param {number} n @param {string|string[]} c @param {number} [duree] */
  aspire(x, y, w, n, c, duree = 900) {
    this.fx(duree + 350, (g, _, age) => { for (let i = 0; i < n; i++) { const k = (age - duree * i / n) / 350; if (k < 0 || k > 1) continue; const q = TAU * hasard(i * 3.7), d = w * 1.5 * (1 - k * k); this.lueur(g, x + Math.cos(q + k) * d, y + Math.sin(q + k) * d, w * 0.1 * (0.5 + k * 0.5), Array.isArray(c) ? c[i % c.length] : c, Math.min(1, k * 3)); } });
  }
  /** @param {number} x @param {number} y @param {number} w @param {number} n @param {string} c @param {{ vie?: number, a?: number, etale?: number, monte?: number }} [options] */
  nuage(x, y, w, n, c, { vie = 1100, a = 0.45, etale = 0.9, monte = 0.15 } = {}) {
    for (let i = 0; i < n; i++) { const q = TAU * hasard(i * 5.3 + this.t), d = w * etale * Math.sqrt(hasard(i * 2.9)); this.grain({ x: x + Math.cos(q) * d * 0.5, y: y + Math.sin(q) * d * 0.5, vx: Math.cos(q) * d * 0.9, vy: Math.sin(q) * d * 0.9 - w * monte, frein: 2, retard: 160 * hasard(i), vie: vie * (0.7 + 0.5 * hasard(i * 8)), r0: w * 0.18, r1: w * 0.5, o: a, c: i % 3 ? c : clair(c, 0.25) }); }
  }
  /** @param {Ctx} ctx @param {number} x @param {number} y @param {number} r @param {number} a @param {number} age @param {number} [phase] */
  flamme(ctx, x, y, r, a, age, phase = 0) { const i = this.image(phase % 2 ? 'flammes-2' : 'flammes-1'); if (!i.naturalWidth) return; const s = r * (1 + 0.08 * Math.sin(age / 85 + phase)); ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha *= clamp(a); ctx.translate(x, y); ctx.rotate(phase * 2.1); ctx.drawImage(i, -s, -s, s * 2, s * 2); ctx.restore(); }
  /** @param {Ctx} g @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 @param {string} c @param {number} graine @param {number} [a] @param {number} [ep] */
  foudre(g, x0, y0, x1, y1, c, graine, a = 1, ep = 0.05) {
    const n = 9, dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    /** @type {[number, number][]} */
    const pts = [];
    for (let i = 0; i <= n; i++) { const e = i === 0 || i === n ? 0 : (hasard(graine * 13 + i) - 0.5) * this.pas * 0.55; pts.push([x0 + dx * i / n + nx * e, y0 + dy * i / n + ny * e]); }
    g.save(); g.globalCompositeOperation = 'lighter'; g.lineJoin = 'round'; g.lineCap = 'round';
    for (const [lw, cc, al] of /** @type {[number, string, number][]} */ ([[ep * 4, c, 0.35], [ep * 1.7, clair(c, 0.3), 0.8], [ep * 0.7, '#ffffff', 1]])) { g.globalAlpha = al * a; g.strokeStyle = cc; g.lineWidth = this.pas * lw; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); }
    g.restore();
  }
  /** Projectile : `cb(g, x, y, angle, k)` dessine la tête ; `fin` part à l'arrivée. @param {Pion|Lieu} de @param {Pion|Lieu} vers @param {number} vie @param {string|string[]} c @param {((g: Ctx, x: number, y: number, an: number, k: number) => void)|null} tete @param {((b: Lieu) => void)|null} [fin] @param {{ courbe?: number, sillage?: number, retard?: number }} [options] */
  tir(de, vers, vie, c, tete, fin, { courbe = 0, sillage = 0.12, retard = 0 } = {}) {
    const a = 'cell' in de ? this.centre(de) : de, b = 'cell' in vers ? this.centre(vers) : vers; const l = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l;
    /** @param {number} k */
    const pos = (k) => { const e = Math.sin(Math.PI * k) * courbe * l; return [a.x + (b.x - a.x) * k + nx * e, a.y + (b.y - a.y) * k + ny * e]; };
    this.fx(vie, (g, k) => {
      const [x, y] = pos(k), [x2, y2] = pos(Math.min(1, k + 0.02)), an = k > 0.97 ? Math.atan2(b.y - a.y, b.x - a.x) : Math.atan2(y2 - y, x2 - x);
      if (sillage) for (let i = 12; i > 0; i--) { const q = k - i * 0.022; if (q < 0) continue; const [u, v] = pos(q); this.lueur(g, u, v, this.pas * sillage * (1.5 - i * 0.08), Array.isArray(c) ? c[i % c.length] : c, 0.5 * (1 - i / 13)); }
      tete?.(g, x, y, an, k);
    }, { retard });
    if (fin) this.dans(vie + retard, () => fin(b));
    return vie + retard;
  }
  /** @param {Pion} p @param {string} c @param {number} [vie] @param {{ d?: NomDessin|null }} [options] */
  bouclier(p, c, vie = 1500, { d = null } = {}) {
    this.fx(vie, (g, k) => { const { x, y, w } = this.centre(p), o = Math.min(1, k * 6) * (1 - lisse((k - 0.75) / 0.25)), r = w * 0.68 * rebond(k * 5); this.lueur(g, x, y, r * 1.3, c, 0.35 * o);
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = o; g.strokeStyle = clair(c, 0.35); g.lineWidth = this.pas * 0.035; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); g.save(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.clip(); g.globalAlpha = o * 0.55; g.lineWidth = this.pas * 0.014;
      const h = this.pas * 0.17, q = (k * 3) % 1; for (let i = -7; i < 8; i++) for (let j = -5; j < 6; j++) { const cx = x + i * h * 1.5, cy = y + (j + (i & 1) / 2) * h * 1.732, e = Math.abs((cx - x + r) / (2 * r) - q); g.globalAlpha = o * (0.16 + 0.7 * Math.max(0, 1 - e * 5)); g.beginPath(); for (let s = 0; s <= 6; s++) g.lineTo(cx + Math.cos(s * TAU / 6) * h, cy + Math.sin(s * TAU / 6) * h); g.stroke(); }
      g.restore(); if (d) this.dessin(g, d, x, y - w * 0.95, w * 0.5, clair(c), o); });
  }
  /** @param {number} x @param {number} y @param {number} r @param {string} c @param {number} [vie] @param {{ sous?: boolean, a?: number }} [options] */
  zone(x, y, r, c, vie = 1800, { sous = true, a = 1 } = {}) {
    this.fx(vie, (g, k) => { const o = Math.min(1, k * 7) * (1 - lisse((k - 0.75) / 0.25)) * a, R = r * sortie(Math.min(1, k * 5)); g.globalAlpha = 0.2 * o; g.fillStyle = c; g.beginPath(); g.arc(x, y, R, 0, TAU); g.fill(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.85 * o; g.strokeStyle = clair(c, 0.3); g.lineWidth = this.pas * 0.04; g.setLineDash([this.pas * 0.35, this.pas * 0.12]); g.lineDashOffset = -k * this.pas * 1.5; g.beginPath(); g.arc(x, y, R, 0, TAU); g.stroke(); }, { sous });
  }
  /** Tache au sol qui s'étale puis reste. Peinte en clair sur sombre : le sang de la carte (multiplié) disparaît sur un sol foncé. @param {number} x @param {number} y @param {number} r @param {string} c @param {number} [duree] */
  flaque(x, y, r, c, duree = 900) {
    const t0 = this.t, g0 = hasard(t0) * 50;
    this.fx(duree, () => {}); this.fixes.push((g) => {
      const k = sortie((this.t - t0) / duree); if (k <= 0) return; g.translate(x, y + r * 0.12); g.globalAlpha = 0.92;
      /** @param {number} e @param {string} cc */
      const forme = (e, cc) => { g.fillStyle = cc; g.beginPath(); for (let i = 0; i <= 60; i++) { const q = TAU * i / 60, d = r * k * e * (0.82 + 0.13 * Math.sin(q * 3 + g0) + 0.09 * Math.sin(q * 7 + g0 * 2)); g.lineTo(Math.cos(q) * d, Math.sin(q) * d * 0.88); } g.fill(); for (let i = 0; i < 12; i++) { const q = TAU * hasard(i + g0), d = r * (0.95 + 0.5 * hasard(i * 3 + g0)) * k, z = r * (0.03 + 0.07 * hasard(i * 7)) * e; g.beginPath(); g.ellipse(Math.cos(q) * d, Math.sin(q) * d * 0.88, z * 1.4, z, q, 0, TAU); g.fill(); } };
      forme(1, sombre(c, 0.6)); forme(0.93, c); g.globalAlpha = 0.35; g.strokeStyle = clair(c, 0.6); g.lineWidth = r * 0.035; g.lineCap = 'round'; g.beginPath(); g.ellipse(0, 0, r * 0.68 * k, r * 0.6 * k, 0, 3.5, 4.5); g.stroke();
    });
  }
  /** @param {number} x @param {number} y @param {number} w @param {string} c @param {number} [a] */
  griffe(x, y, w, c, a = 0.6) { this.fx(420, (g, k) => { g.translate(x, y); g.rotate(a); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - k * k; for (const i of [-1, 0, 1]) { const L = w * 0.75, p = sortie(k * 1.6), y0 = i * w * 0.24; g.fillStyle = i ? c : clair(c, 0.5); g.beginPath(); g.moveTo(-L, y0); g.quadraticCurveTo(0, y0 - w * 0.16, -L + 2 * L * p, y0); g.quadraticCurveTo(0, y0 - w * 0.02, -L, y0); g.fill(); } }); }
  /** @param {Pion} p @param {number} [vie] @param {number} [taille] */
  feu(p, vie = 1500, taille = 1) { this.fx(vie, (g, k, age) => { const { x, y, w } = this.centre(p), o = Math.min(1, k * 6) * (1 - lisse((k - 0.6) / 0.4)); this.lueur(g, x, y, w * 1.1 * taille, '#ff6a1f', 0.55 * o); this.flamme(g, x, y, w * 0.85 * taille, o, age, 0); this.flamme(g, x, y, w * 0.7 * taille, o * 0.8, age, 1); }); }

  /** Signature d'un Vent : projectile propre, puis impact propre. @param {Signature} L @param {Pion} A @param {Pion} B @param {() => void} [apres] @returns {unknown} */
  sort(L, A, B, apres = () => {}) {
    const c = L.c, a = this.centre(A), b = this.centre(B), P = this.pas; const coup = (f = 0.18) => this.touche(B, A, f);
    // Repère couché sur l'axe du sort : ces figures étaient dessinées pour un tir horizontal.
    const O = a, sens = Math.atan2(b.y - a.y, b.x - a.x), but = { x: Math.hypot(b.x - a.x, b.y - a.y), y: 0, w: b.w };
    /** @param {Ctx} g */
    const couche = (g) => { g.translate(O.x, O.y); g.rotate(sens); return { a: { x: 0, y: 0 }, b: but }; };
    /** L'impact, puis ce que l'appelant attend. @param {() => void} f */
    const fin = (f) => () => { f(); apres(); };
    this.rune(a.x, a.y, a.w * 0.8, c, 750); this.aspire(a.x, a.y, a.w * 0.7, 14, L.arc ?? c, 260);
    const R = 330;
    switch (L.f) {
      case 'feu': return this.tir(A, B, 430, c, (g, x, y, an, k) => { this.lueur(g, x, y, P * 0.42, c); this.lueur(g, x, y, P * 0.2, '#fff2b0'); this.flamme(g, x, y, P * 0.42, 0.9, k * 900, 1); }, fin(() => { coup(); this.eclat(b.x, b.y, b.w * 1.1, c); this.onde(b.x, b.y, b.w * 0.3, b.w * 1.2, c); this.feu(B, 1300); this.eventail(b.x, b.y, b.w, 26, [c, '#ffd23c', '#ff3a10'], { g: -1 }); }), { retard: R, sillage: 0.2 });
      case 'eclair': this.fx(420, (g, k, age) => { const n = Math.floor(age / 60); const o = [1, 0.25, 1, 0.6, 0.9, 0.4, 0.2][n] ?? 0; this.foudre(g, a.x, a.y, b.x, b.y, c, n + 1, o); this.foudre(g, a.x, a.y, b.x, b.y, c, n + 40, o * 0.5, 0.025); this.lueur(g, b.x, b.y, b.w * 1.2, c, o); }, { retard: R }); this.dans(R + 60, fin(() => { coup(0.22); this.eventail(b.x, b.y, b.w, 24, [c, '#ffffff'], { v: 3.4 }); this.secoue(0.05, 220);
        this.fx(700, (g, k, age) => { for (let i = 0; i < 3; i++) { const q = TAU * hasard(i + Math.floor(age / 70)), q2 = q + 1.6; this.foudre(g, b.x + Math.cos(q) * b.w * 0.55, b.y + Math.sin(q) * b.w * 0.55, b.x + Math.cos(q2) * b.w * 0.55, b.y + Math.sin(q2) * b.w * 0.55, c, i + Math.floor(age / 70) * 3, 1 - k, 0.018); } }); })); return;
      case 'eclats': { const n = 9; for (let i = 0; i < n; i++) { const cible = { x: b.x + (hasard(i) - 0.5) * b.w * 0.7, y: b.y + (hasard(i * 3) - 0.5) * b.w * 0.7, w: b.w };
          /** @param {Ctx} g @param {number} x @param {number} y @param {number} an */
          const lame = (g, x, y, an, s = 1) => { g.save(); g.translate(x, y); g.rotate(an); const L2 = P * 0.24 * s, H = P * 0.075 * s; const gr = g.createLinearGradient(0, -H, 0, H); gr.addColorStop(0, '#fff6c8'); gr.addColorStop(0.5, c); gr.addColorStop(1, '#7a4a08'); g.fillStyle = gr; g.beginPath(); g.moveTo(L2, 0); g.lineTo(0, -H); g.lineTo(-L2, 0); g.lineTo(0, H); g.fill(); g.restore(); };
          this.tir(A, cible, 300, c, (g, x, y, an) => lame(g, x, y, an), () => { if (i % 3 === 0) coup(0.08); this.eventail(cible.x, cible.y, b.w * 0.6, 5, [c, '#ffffff'], {}); const an = Math.atan2(b.y - a.y, b.x - a.x) + (hasard(i * 5) - 0.5) * 0.6; this.fx(900, (g, k) => { g.globalAlpha = 1 - lisse((k - 0.5) * 2); lame(g, cible.x, cible.y, an, 0.9); }); }, { retard: R + i * 45, sillage: 0.05, courbe: (hasard(i * 9) - 0.5) * 0.3 }); } this.dans(R + 420, apres); return; }
      case 'griffes': return this.tir(A, B, 300, c, (g, x, y, an) => { g.translate(x, y); g.rotate(an); this.lueur(g, 0, 0, P * 0.35, c, 0.8); g.fillStyle = clair(c, 0.55); g.beginPath(); g.moveTo(P * 0.55, 0); g.lineTo(P * 0.2, -P * 0.1); g.lineTo(-P * 0.7, -P * 0.03); g.lineTo(-P * 0.7, P * 0.03); g.lineTo(P * 0.2, P * 0.1); g.fill(); }, fin(() => { coup(0.26); this.griffe(b.x, b.y, b.w, c, 0.7); this.griffe(b.x, b.y, b.w * 0.8, '#ffffff', 0.7); this.eventail(b.x, b.y, b.w, 18, c, { a: Math.atan2(b.y - a.y, b.x - a.x), ouvre: 1.8, v: 3 }); }), { retard: R, sillage: 0.08 });
      case 'lianes': this.fx(1900, (g, k, age) => { const { a, b } = couche(g); const p = sortie(age / 520), o = 1 - lisse((k - 0.75) / 0.25); g.globalAlpha = o; g.lineCap = 'round'; for (let j = -2; j <= 2; j++) { const N = 26, m = Math.floor(N * p);
        /** @param {number} i @returns {[number, number]} */
        const at = (i) => { const u = i / N, e = Math.sin(u * 9 + j * 1.7) * P * 0.13 + j * P * 0.12 * Math.sin(Math.PI * u); return [a.x + (b.x - a.x) * u * 0.96, a.y + (b.y - a.y) * u + e]; };
          g.beginPath(); for (let i = 0; i <= m; i++) g.lineTo(...at(i)); g.strokeStyle = '#0e3a1d'; g.lineWidth = P * 0.085; g.stroke(); g.strokeStyle = j % 2 ? c : '#6be08f'; g.lineWidth = P * 0.045; g.stroke();
          for (let i = 3; i < m; i += 4) { const [x, y] = at(i); this.dessin(g, 'feuille', x, y - P * 0.08, P * 0.2, i % 8 === 3 ? '#8af0a8' : c, o, (i + j) * 1.3); } } }, { sous: true, retard: R });
        this.dans(R + 480, fin(() => { coup(0.12); this.entrave(B, c, 1500); this.eventail(b.x, b.y, b.w, 16, c, {}); })); return;
      case 'rayon': this.fx(620, (g, k) => { const o = Math.min(1, k * 8) * (1 - lisse((k - 0.45) / 0.55)); g.translate(a.x, a.y); g.rotate(Math.atan2(b.y - a.y, b.x - a.x)); const L2 = Math.hypot(b.x - a.x, b.y - a.y) * sortie(k * 6); g.globalCompositeOperation = 'lighter'; for (const [h, cc, al] of /** @type {[number, string, number][]} */ ([[0.42, '#ffd97a', 0.3], [0.2, c, 0.7], [0.08, '#ffffff', 1]])) { g.globalAlpha = al * o; g.fillStyle = cc; const e = P * h * (0.7 + 0.3 * Math.sin(k * 40)); g.beginPath(); g.moveTo(0, -e * 0.25); g.lineTo(L2, -e / 2); g.lineTo(L2, e / 2); g.lineTo(0, e * 0.25); g.fill(); } this.lueur(g, L2, 0, P, c, o); }, { retard: R });
        this.dans(R + 110, fin(() => { coup(0.14); this.fx(700, (g, k) => { g.globalCompositeOperation = 'lighter'; g.translate(b.x, b.y); g.rotate(k * 0.5); g.globalAlpha = 1 - k; g.fillStyle = c; for (let i = 0; i < 12; i++) { g.rotate(TAU / 12); const l = b.w * (i % 2 ? 0.8 : 1.35) * sortie(k * 2); g.beginPath(); g.moveTo(0, -P * 0.05); g.lineTo(l, 0); g.lineTo(0, P * 0.05); g.fill(); } }); })); return;
      case 'faux': return this.tir(A, B, 480, c, (g, x, y, an, k) => { g.translate(x, y); g.rotate(k * 16); this.lueur(g, 0, 0, P * 0.55, c); g.fillStyle = clair(c, 0.55); g.beginPath(); g.arc(0, 0, P * 0.42, -2.2, 0.6); g.arc(P * 0.09, P * 0.09, P * 0.36, 0.5, -2.1, true); g.fill(); }, fin(() => { coup(); this.marques.push({ genre: 'taille', x: b.x, y: b.y, w: b.w * 1.3, t0: this.t, vie: 340, a: 0, c }); this.eclat(b.x, b.y, b.w, c); this.ame(B, c); }), { retard: R, courbe: -0.16, sillage: 0.16 });
      case 'fumee': for (let j = -1; j <= 1; j++) this.tir(A, B, 620, c, (g, x, y) => { this.voile(g, x, y, P * 0.34, '#1d1a2a', 0.8); this.lueur(g, x, y, P * 0.42, c, 0.9); this.grain({ x, y, vx: 0, vy: 0, vie: 520, r0: P * 0.2, r1: P * 0.42, o: 0.3, c: '#7a8096' }); }, j === 0 ? fin(() => { coup(0.1); this.nuage(b.x, b.y, b.w, 26, '#2b2939', { vie: 1500, a: 0.6 }); this.nuage(b.x, b.y, b.w, 8, c, { vie: 1100, a: 0.4 }); }) : null, { retard: R, courbe: j * 0.24, sillage: 0 }); return;
      case 'prisme': { const arc = L.arc ?? [c]; arc.forEach((cc, i) => this.tir(A, B, 520, cc, (g, x, y) => { this.lueur(g, x, y, P * 0.26, cc); this.lueur(g, x, y, P * 0.11, '#ffffff'); }, i === 0 ? fin(() => { coup(0.24); this.eclat(b.x, b.y, b.w * 1.4, '#ffffff'); arc.forEach((c2, j) => this.dans(j * 60, () => this.onde(b.x, b.y, b.w * 0.2, b.w * (0.9 + j * 0.15), c2, 520, 0.05))); this.eventail(b.x, b.y, b.w, 36, arc, { v: 3 }); }) : null, { retard: R, courbe: (i - (arc.length - 1) / 2) * 0.13, sillage: 0.1 })); return; }
      case 'maudit': return this.tir(A, B, 560, c, (g, x, y, an, k) => { this.voile(g, x, y, P * 0.4, '#1a0614', 0.9); this.dessin(g, 'oeil', x, y, P * 0.5, c, 1, 0); this.lueur(g, x, y, P * 0.4, c, 0.6); }, fin(() => { coup(0.1); this.malediction(B, c); }), { retard: R, courbe: 0.1 });
      case 'feuilles': for (let i = 0; i < 14; i++) this.tir(A, { x: b.x + (hasard(i) - 0.5) * b.w * 0.8, y: b.y + (hasard(i * 7) - 0.5) * b.w * 0.8, w: b.w }, 620, c, (g, x, y, an, k) => this.dessin(g, 'feuille', x, y, P * 0.24, i % 3 ? c : '#dcae4a', 1, k * 14 + i), i === 6 ? fin(() => { coup(0.12); this.onde(b.x, b.y, b.w * 0.2, b.w, c); this.eventail(b.x, b.y, b.w, 18, c, {}); }) : null, { retard: R + i * 22, courbe: (hasard(i * 5) - 0.5) * 0.7, sillage: 0 }); return;
      case 'crane': return this.tir(A, B, 640, c, (g, x, y, an, k) => { this.lueur(g, x, y, P * 0.6, c, 0.9); this.dessin(g, 'crane', x, y, P * (0.55 + 0.08 * Math.sin(k * 30)), '#e8fff4', 1, Math.sin(k * 12) * 0.2); }, fin(() => { coup(0.22); this.eclat(b.x, b.y, b.w, c); this.onde(b.x, b.y, 0, b.w * 1.3, c); this.nuage(b.x, b.y, b.w, 12, '#1f5a45', { a: 0.5 }); this.eventail(b.x, b.y, b.w, 20, c, {}); }), { retard: R, courbe: 0.12, sillage: 0.2 });
      case 'octogramme': this.rune(b.x, b.y, b.w * 1.05, c, 1600, { cote: 4, sens: -1 }); this.dans(520, fin(() => { coup(0.1); this.secoue(0.05); this.monte(b.x, b.y, b.w, 30, c, { duree: 500, h: 1.5 }); this.fx(800, (g, k, age) => { this.lueur(g, b.x, b.y - b.w * 0.5, b.w * 0.7, c, 1 - k, b.w * 1.4); this.flamme(g, b.x, b.y, b.w * 0.9, 1 - k, age, 0); }); })); return;
      case 'mouches': { this.fx(1900, (g, k) => { const u = lisse(k * 2.6), x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u, o = 1 - lisse((k - 0.8) / 0.2); this.voile(g, x, y, b.w * 0.9, sombre(c, 0.35), 0.55 * o); g.fillStyle = '#12140a'; for (let i = 0; i < 60; i++) { const q = i * 2.4 + k * 26 * (i % 2 ? 1 : -1), r = b.w * (0.15 + 0.6 * hasard(i)) * (0.8 + 0.3 * Math.sin(k * 40 + i)); g.globalAlpha = o; g.beginPath(); g.ellipse(x + Math.cos(q) * r, y + Math.sin(q * 1.3) * r * 0.9, P * 0.035, P * 0.02, q, 0, TAU); g.fill(); } }, { retard: R }); this.dans(R + 640, fin(() => { coup(0.08); this.nuage(b.x, b.y, b.w, 14, c, { a: 0.35 }); })); return; }
      case 'rubans': this.fx(1500, (g, k) => { const { a, b } = couche(g); const o = 1 - lisse((k - 0.6) / 0.4), p = lisse(k * 2.2); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round'; g.lineJoin = 'round'; for (let j = 0; j < 3; j++) { g.beginPath(); const N = 40; for (let i = 0; i <= N * p; i++) { const u = i / N; let x, y; if (u < 0.6) { const v = u / 0.6; x = a.x + (b.x - a.x) * v; y = a.y + (b.y - a.y) * v + Math.sin(v * 8 + j * 2 + k * 7) * P * 0.32 * Math.sin(Math.PI * v); } else { const q = (u - 0.6) * 24 + j * 2.1 + Math.PI; const r = b.w * 0.62; x = b.x + Math.cos(q) * r; y = b.y + Math.sin(q) * r * 0.8; } g.lineTo(x, y); } g.globalAlpha = 0.35 * o; g.strokeStyle = c; g.lineWidth = P * 0.13; g.stroke(); g.globalAlpha = o; g.strokeStyle = j ? clair(c) : '#c08bff'; g.lineWidth = P * 0.035; g.stroke(); } }, { retard: R }); this.dans(R + 480, fin(() => { coup(0.06); this.eventail(b.x, b.y, b.w, 18, [c, '#c08bff', '#ffffff'], { v: 1.6, vie: 800 }); })); return;
      case 'poing': this.fx(520, (g, k) => { const h = 1 - k * k; this.ombre(g, b.x + h * P, b.y + h * P, b.w * (0.7 + h * 0.5), b.w * (0.6 + h * 0.4), 0.7 * k); this.lueur(g, b.x, b.y - h * P * 2.2, b.w * 1.1, c, 0.7); this.dessin(g, 'poing', b.x, b.y - h * P * 2.2, b.w * (1.2 + h * 0.8), clair(c, 0.15), Math.min(1, k * 4)); const s = b.w * (1.2 + h * 0.8) / 24, X = b.x, Y = b.y - h * P * 2.2; g.globalAlpha = Math.min(1, k * 4); g.strokeStyle = sombre(c, 0.6); g.lineWidth = s; g.lineCap = 'round'; g.beginPath(); for (const i of [-4, 0, 4]) { g.moveTo(X + i * s, Y - s * 5); g.lineTo(X + i * s, Y + s * 1.5); } g.moveTo(X - s * 7, Y + s * 2.5); g.lineTo(X + s * 3, Y + s * 2.5); g.stroke(); }, { retard: R }); this.dans(R + 510, fin(() => { this.anime(B.id, 'pose', 260); this.secoue(0.13, 340); this.onde(b.x, b.y, b.w * 0.3, b.w * 1.6, c, 520, 0.12); this.poussiere(b.x, b.y, b.w * 1.2, 20); this.eventail(b.x, b.y, b.w, 26, c, { v: 3 }); this.texte(B, 'WAAAGH !', c, 1.3); })); return;
      case 'gueule': this.fx(900, (g, k) => { const f = k < 0.4 ? lisse(k / 0.4) : 1, o = Math.min(1, k * 6) * (1 - lisse((k - 0.65) / 0.35)), r = b.w * 0.78; this.lueur(g, b.x, b.y, r * 1.6, c, 0.6 * o); g.globalAlpha = o; for (const s of [-1, 1]) { g.save(); g.translate(b.x, b.y + s * r * (1.35 - f * 0.9)); g.fillStyle = '#5a1410'; g.beginPath(); g.ellipse(0, s * r * 0.32, r * 1.1, r * 0.5, 0, 0, TAU); g.fill(); g.fillStyle = '#f6ead0'; g.strokeStyle = '#6a4a30'; g.lineWidth = P * 0.012; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo((i - 0.5) * r * 0.29, s * r * 0.1); g.lineTo(i * r * 0.29, -s * r * (0.36 - Math.abs(i) * 0.05)); g.lineTo((i + 0.5) * r * 0.29, s * r * 0.1); g.fill(); g.stroke(); } g.restore(); } }, { retard: R }); this.dans(R + 350, fin(() => { this.anime(B.id, 'touche', 420, { ux: 1, uy: 0, f: 0.12 }); this.secoue(0.08); this.eventail(b.x, b.y, b.w, 22, ['#c02018', '#7a0f0c'], { normal: true, v: 2.6, g: 2 }); })); return;
      case 'vague': this.fx(1000, (g, k) => { const { a, b } = couche(g); const u = lisse(k * 1.5), o = Math.min(1, k * 7) * (1 - lisse((k - 0.6) / 0.4)), x = a.x + (b.x + b.w * 0.5 - a.x) * u, h = P * (0.5 + 0.75 * u);
        for (const [e, cc, al] of /** @type {[number, string, number][]} */ ([[1, sombre(c, 0.55), 0.75], [0.72, c, 0.8], [0.4, clair(c, 0.35), 0.75]])) { g.globalAlpha = al * o; g.fillStyle = cc; g.beginPath(); g.moveTo(x - P * 1.7 * e * u, b.y - h * 0.75 * e); g.quadraticCurveTo(x + P * 0.1, b.y - h * 1.1 * e, x + P * 0.18, b.y); g.quadraticCurveTo(x + P * 0.1, b.y + h * 1.1 * e, x - P * 1.7 * e * u, b.y + h * 0.75 * e); g.quadraticCurveTo(x - P * 0.5 * e, b.y, x - P * 1.7 * e * u, b.y - h * 0.75 * e); g.fill(); }
        g.globalAlpha = 0.9 * o; g.fillStyle = '#ffffff'; for (let i = 0; i < 26; i++) { const v = i / 12.5 - 1, r = P * (0.05 + 0.06 * hasard(i * 3 + Math.floor(k * 20))); g.beginPath(); g.arc(x + P * 0.18 - v * v * P * 0.45, b.y + v * h * 0.95, r, 0, TAU); g.fill(); } }, { sous: false, retard: R });
        this.dans(R + 560, fin(() => { coup(0.3); this.secoue(0.05); this.eventail(b.x, b.y, b.w, 34, ['#ffffff', c], { a: sens, ouvre: 2.4, v: 3.4, g: 4, normal: true }); this.onde(b.x, b.y, b.w * 0.3, b.w * 1.2, c); })); return;
      case 'etoile': for (let i = 0; i < 5; i++) this.tir(A, B, 460, c, (g, x, y, an, k) => { g.translate(x, y); g.rotate(k * 6 + i); this.lueur(g, 0, 0, P * 0.24, c); g.fillStyle = '#ffffff'; g.globalCompositeOperation = 'lighter'; g.beginPath(); for (let j = 0; j < 8; j++) { const r = P * (j % 2 ? 0.05 : 0.2); g.lineTo(Math.cos(j * TAU / 8) * r, Math.sin(j * TAU / 8) * r); } g.fill(); }, i === 4 ? fin(() => { coup(); this.onde(b.x, b.y, 0, b.w * 1.1, c); this.eclat(b.x, b.y, b.w, c); this.eventail(b.x, b.y, b.w, 20, ['#ffffff', c], {}); }) : () => this.eclat(b.x, b.y, b.w * 0.5, c, 200), { retard: R + i * 70, courbe: (i - 2) * 0.12, sillage: 0.07 }); return;
      default: return this.tir(A, B, 420, c, (g, x, y) => { this.lueur(g, x, y, P * 0.32, c); this.lueur(g, x, y, P * 0.14, '#ffffff'); }, fin(() => { coup(); this.eclat(b.x, b.y, b.w, c); this.onde(b.x, b.y, 0, b.w, c); this.eventail(b.x, b.y, b.w, 20, c, {}); }), { retard: R });
    }
  }
  /** @param {Pion} p @param {string} [c] */
  ame(p, c = '#a8c8ff') { const { x, y, w } = this.centre(p); const s = this.sprite({ ...p, id: 'ame', hp: null, dead: false }); this.fx(1300, (g, k) => { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.55 * Math.sin(Math.PI * Math.min(1, k * 1.1)); g.translate(x + Math.sin(k * 7) * w * 0.08, y - w * 1.1 * k); const e = 1 - 0.35 * k; g.scale(e * 0.8, e * 1.1); g.drawImage(this.halo(c), -w * 0.6, -w * 0.6, w * 1.2, w * 1.2); g.drawImage(s.c, -s.cote / 2, -s.cote / 2, s.cote, s.cote); }); }
  /** @param {Pion} p @param {string} c @param {number} vie */
  entrave(p, c, vie) { this.fx(vie, (g, k) => { const { x, y, w } = this.centre(p); g.globalAlpha = Math.min(1, k * 6) * (1 - lisse((k - 0.7) / 0.3)); this.liens(g, x, y, w, c, sortie(k * 5)); }); }
  /** @param {Ctx} g @param {number} x @param {number} y @param {number} w @param {string} c @param {number} [p] */
  liens(g, x, y, w, c, p = 1) { g.save(); g.lineCap = 'round'; for (let j = 0; j < 4; j++) { const q = [-0.75, 0.7, -0.1, 0.25][j], r = w * 0.5; g.beginPath(); g.save(); g.translate(x, y); g.rotate(q); g.moveTo(-r, (j - 1.5) * w * 0.12); g.quadraticCurveTo(0, (j - 1.5) * w * 0.12 + w * 0.22, -r + 2 * r * p, (j - 1.5) * w * 0.12); g.restore(); g.strokeStyle = sombre(c, 0.65); g.lineWidth = w * 0.085; g.stroke(); g.strokeStyle = c; g.lineWidth = w * 0.045; g.stroke(); } g.restore(); }
  /** @param {Pion} p @param {string} c @param {NomDessin} [d] */
  bienfait(p, c, d = 'fleche') { const { x, y, w } = this.centre(p); this.rune(x, y, w * 0.72, c, 1300); this.monte(x, y, w, 22, c); for (let i = -1; i <= 1; i++) this.fx(900, (g, k) => this.dessin(g, d, x + i * w * 0.36, y + w * 0.25 - w * 0.85 * sortie(k), w * 0.26, clair(c), Math.sin(Math.PI * k)), { retard: 130 * (i + 1) }); this.anime(p.id, 'pose', 300); }
  /** @param {Pion} p @param {string} c */
  malediction(p, c) { const { x, y, w } = this.centre(p); this.nuage(x, y, w, 14, sombre(c, 0.75), { a: 0.55, monte: -0.1 }); this.rune(x, y, w * 0.75, c, 1500, { sens: -1 }); for (let i = -1; i <= 1; i++) this.fx(1000, (g, k) => this.dessin(g, 'fleche', x + i * w * 0.36, y - w * 0.6 + w * 0.85 * lisse(k), w * 0.26, c, Math.sin(Math.PI * k), Math.PI), { retard: 140 * (i + 1) }); this.anime(p.id, 'touche', 900, { ux: 0, uy: 0, f: 0.08 }); }
  /** @param {Pion} p @param {string} [c] @param {number|null} [n] */
  soin(p, c = '#7df0a0', n = null) { const { x, y, w } = this.centre(p); this.rune(x, y, w * 0.7, c, 1200); this.monte(x, y, w, 30, c, { h: 1.2 }); this.fx(900, (g, k) => { const o = Math.sin(Math.PI * k); this.lueur(g, x, y, w * 0.9, c, 0.55 * o); for (let i = 0; i < 4; i++) { const X = x + (hasard(i * 3) - 0.5) * w * 0.9, Y = y + w * 0.3 - w * (0.7 + 0.3 * hasard(i)) * k, s = w * 0.07; g.globalAlpha = o; g.fillStyle = '#eafff0'; g.fillRect(X - s * 1.5, Y - s / 2, s * 3, s); g.fillRect(X - s / 2, Y - s * 1.5, s, s * 3); } }); if (n) this.texte(p, '+' + n, c); }

  // ---- états : une entrée animée, puis une marque fixe ----
  /** @param {Pion} p @param {Etat} id */
  met(p, id) { if (!p.markers.includes(id)) p.markers = [...p.markers, id]; this.depuis.set(p.id + id, this.t); this.fx(1100, () => {}); }
  /** @param {Pion} p @param {number} w */
  pose(p, w) {
    const o = super.pose(p, w);
    /** @param {Etat} id */
    const age = (id) => (p.markers.includes(id) ? this.t - (this.depuis.get(p.id + id) ?? -1e9) : -1);
    let a = age('prone'); if (a >= 0) { const k = rebond(a / 420); o.sol = true; o.sy *= 1 - 0.42 * k; o.rot += 0.5 * k; o.dy += w * 0.12 * k; o.halo = 0.35; }
    a = age('unconscious'); if (a >= 0) { const k = lisse(a / 700); o.sol = true; o.rot -= 0.28 * k; o.halo = 1 - k; o.dy += w * 0.05 * k; }
    a = age('fatigued'); if (a >= 0) { const k = lisse(a / 600); o.sol = true; o.sy *= 1 - 0.07 * k; o.dy += w * 0.05 * k; o.halo = 1 - 0.7 * k; }
    a = age('stunned'); if (a >= 0 && a < 900) o.rot += Math.sin(a / 60) * 0.12 * (1 - a / 900);
    a = Math.max(age('fear'), age('terror')); if (a >= 0 && a < 900) o.dx += Math.sin(a / 18) * w * 0.035 * (1 - a / 900);
    a = age('frenzy'); if (a >= 0) { o.ech = 1 + 0.06 * rebond(a / 400); if (a < 900) o.dx += Math.sin(a / 22) * w * 0.025; }
    const libre = this.poseLibre.get(p.id); if (libre) libre(o, w);
    return o;
  }
  /** @param {Ctx} g @param {Pion} p @param {number} x @param {number} y @param {number} w */
  etats(g, p, x, y, w) {
    if (!p.markers.length) return; const P = this.pas; g.save();
    for (const id of p.markers) {
      const age = this.t - (this.depuis.get(p.id + id) ?? -1e9), k = clamp(age / 900), e = sortie(k), vif = age < 900; g.save(); g.globalAlpha = Math.min(1, age / 200);
      if (id === 'stunned') for (let i = 0; i < 4; i++) { const q = TAU * i / 4 + (1 - e) * -5, X = x + Math.cos(q) * w * 0.46, Y = y - w * 0.38 + Math.sin(q) * w * 0.14; this.lueur(g, X, Y, w * 0.13, '#ffe25a', 0.8); g.fillStyle = '#fff3a8'; g.beginPath(); for (let j = 0; j < 10; j++) { const r = w * (j % 2 ? 0.032 : 0.08); g.lineTo(X + Math.cos(j * TAU / 10 - 1.57) * r, Y + Math.sin(j * TAU / 10 - 1.57) * r); } g.fill(); }
      if (id === 'unconscious') { g.fillStyle = `rgba(16,12,34,${0.62 * e})`; g.beginPath(); g.arc(x, y, w * 0.49, 0, TAU); g.fill(); g.fillStyle = '#cfd6ff'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i < 3; i++) { const z = clamp(e * 3 - i); g.globalAlpha = z; g.font = `800 ${w * (0.2 + i * 0.07)}px "Alegreya Sans",sans-serif`; g.fillText('z', x + w * (0.12 + i * 0.16), y - w * (0.12 + i * 0.17) + (1 - z) * w * 0.2); } }
      if (id === 'blinded') { g.beginPath(); g.arc(x, y, w * 0.49, 0, TAU); g.clip(); const L = w * e; g.fillStyle = '#0b0a12'; g.save(); g.translate(x, y - w * 0.1); g.rotate(-0.08); g.fillRect(-L / 2, -w * 0.09, L, w * 0.18); g.restore(); this.voile(g, x - w * 0.25, y - w * 0.1, w * 0.26, '#0b0a12', e); this.voile(g, x + w * 0.25, y - w * 0.12, w * 0.26, '#0b0a12', e); }
      if (id === 'deafened') { g.strokeStyle = '#d5dcec'; g.lineCap = 'round'; for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { g.lineWidth = w * 0.035; g.globalAlpha = (vif ? Math.sin(Math.PI * clamp(k * 2 - i * 0.2)) + 0.75 * k : 0.75) * (1 - i * 0.2); g.beginPath(); g.arc(x, y, w * (0.55 + i * 0.09), s < 0 ? Math.PI - 0.4 : -0.4, s < 0 ? Math.PI + 0.4 : 0.4); g.stroke(); } g.globalAlpha = k; g.strokeStyle = '#ff5a4a'; g.lineWidth = w * 0.05; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x + s * w * 0.55, y + w * 0.2); g.lineTo(x + s * w * 0.75, y - w * 0.2); g.stroke(); } }
      if (id === 'bleeding') { g.strokeStyle = '#b0121a'; g.lineWidth = w * 0.045; g.globalAlpha *= 0.85; g.beginPath(); g.arc(x, y, w * 0.47, 0.35, Math.PI - 0.35); g.stroke(); g.fillStyle = '#c4141d'; for (let i = 0; i < 6; i++) { const X = x + (i - 2.5) * w * 0.14, y0 = y + Math.sqrt(Math.max(0, 0.22 - ((i - 2.5) * 0.14) ** 2)) * w, L = w * (0.07 + 0.13 * hasard(i * 3)) * e; g.beginPath(); g.moveTo(X - w * 0.022, y0); g.lineTo(X - w * 0.03, y0 + L); g.arc(X, y0 + L, w * 0.034, Math.PI, 0, true); g.lineTo(X + w * 0.022, y0); g.fill(); if (vif) { const f = (k * 2 + i * 0.17) % 1; g.beginPath(); g.arc(X, y0 + L + f * w * 0.35, w * 0.03 * (1 - f), 0, TAU); g.fill(); } } }
      if (id === 'surprised') { const s = rebond(age / 300), Y = y - w * 0.62; this.lueur(g, x, Y, w * 0.4 * s, '#ffb02a', vif ? 1 - k * 0.6 : 0.4); g.translate(x, Y); g.scale(s, s); g.fillStyle = '#ffd24a'; g.strokeStyle = '#4a2200'; g.lineWidth = w * 0.03; g.beginPath(); g.moveTo(-w * 0.07, -w * 0.24); g.lineTo(w * 0.07, -w * 0.24); g.lineTo(w * 0.035, w * 0.06); g.lineTo(-w * 0.035, w * 0.06); g.closePath(); g.stroke(); g.fill(); g.beginPath(); g.arc(0, w * 0.15, w * 0.05, 0, TAU); g.stroke(); g.fill(); }
      if (id === 'entangled') this.liens(g, x, y, w, '#b89a62', e);
      if (id === 'ablaze') { this.lueur(g, x, y, w * 0.95, '#ff6a1f', 0.55); this.flamme(g, x, y - w * 0.05, w * 0.72 * e, 0.9, vif ? age : 0, 0); this.flamme(g, x, y - w * 0.05, w * 0.62 * e, 0.7, vif ? age : 0, 1); }
      if (id === 'broken') { g.beginPath(); g.arc(x, y, w * 0.49, 0, TAU); g.clip(); g.fillStyle = `rgba(190,200,225,${0.2 * e})`; g.fillRect(x - w, y - w, w * 2, w * 2); const F = [[0, 0, -0.5, -0.35], [0, 0, 0.12, -0.5], [0, 0, 0.5, -0.1], [0, 0, 0.3, 0.45], [0, 0, -0.25, 0.48], [0, 0, -0.5, 0.12], [-0.25, -0.17, -0.1, -0.5], [0.25, -0.05, 0.4, -0.4], [0.15, 0.22, 0.5, 0.25], [-0.12, 0.24, -0.45, 0.35]]; for (const [cc, lw] of /** @type {[string, number][]} */ ([['#0a0c14', 0.05], ['#eef3ff', 0.018]])) { g.strokeStyle = cc; g.lineWidth = w * lw; g.beginPath(); for (const [a, b, c, d] of F) { g.moveTo(x + a * w, y + b * w); g.lineTo(x + (a + (c - a) * e * 0.5 + 0.03) * w, y + (b + (d - b) * e * 0.5 - 0.03) * w); g.lineTo(x + (a + (c - a) * e) * w, y + (b + (d - b) * e) * w); } g.stroke(); } }
      if (id === 'poisoned') { g.save(); g.beginPath(); g.arc(x, y, w * 0.49, 0, TAU); g.clip(); g.fillStyle = `rgba(70,150,30,${0.38 * e})`; g.fillRect(x - w, y - w, w * 2, w * 2); g.restore(); for (let i = 0; i < 9; i++) { const q = i * 2.4, r = w * (0.3 + 0.24 * hasard(i)), m = vif ? ((k * 1.5 + hasard(i * 4)) % 1) : hasard(i * 4), X = x + Math.cos(q) * r, Y = y + Math.sin(q) * r - m * w * 0.2; g.globalAlpha = 0.9 * e; g.fillStyle = '#8fe04a'; g.strokeStyle = '#234a10'; g.lineWidth = w * 0.012; g.beginPath(); g.arc(X, Y, w * (0.03 + 0.045 * hasard(i * 6)), 0, TAU); g.fill(); g.stroke(); g.fillStyle = '#f0ffd8'; g.beginPath(); g.arc(X - w * 0.015, Y - w * 0.015, w * 0.012, 0, TAU); g.fill(); } }
      if (id === 'fatigued') { g.fillStyle = `rgba(60,62,80,${0.42 * e})`; g.beginPath(); g.arc(x, y, w * 0.49, 0, TAU); g.fill(); for (let i = 0; i < 3; i++) this.dessin(g, 'fleche', x + (i - 1) * w * 0.24, y - w * 0.62 + w * 0.12 * e, w * 0.17, '#b9c0d8', 0.9 * e, Math.PI); }
      if (id === 'tainted') { for (let i = 0; i < 8; i++) { const q = i * 2.1, r = w * 0.36 * hasard(i * 3) + w * 0.08; g.fillStyle = i % 2 ? '#5b4a16' : '#7a6a22'; g.globalAlpha = 0.85 * e; g.beginPath(); g.ellipse(x + Math.cos(q) * r, y + Math.sin(q) * r, w * (0.05 + 0.07 * hasard(i)) * e, w * (0.04 + 0.05 * hasard(i * 7)) * e, q, 0, TAU); g.fill(); } g.fillStyle = '#b4bc5a'; for (let i = 0; i < 6; i++) { const q = i * 1.05 + (1 - e) * 8; g.beginPath(); g.ellipse(x + Math.cos(q) * w * 0.55, y - w * 0.12 + Math.sin(q) * w * 0.42, w * 0.036, w * 0.022, q, 0, TAU); g.fill(); } }
      if (id === 'fear' || id === 'terror') { const T = id === 'terror', c = T ? '#7a1fd0' : '#6b63c8'; g.globalCompositeOperation = 'lighter'; g.globalAlpha *= 0.8; g.strokeStyle = c; g.lineWidth = w * 0.03; g.beginPath(); for (let i = 0; i <= 48; i++) { const q = TAU * i / 48, r = w * (0.55 + (i % 2 ? (T ? 0.17 : 0.08) : 0) * e); g.lineTo(x + Math.cos(q) * r, y + Math.sin(q) * r); } g.stroke(); g.globalCompositeOperation = 'source-over'; this.dessin(g, T ? 'crane' : 'oeil', x, y - w * 0.68, w * (T ? 0.46 : 0.36) * rebond(age / 350), T ? '#d8b8ff' : '#b8b4ff', 1); if (T && vif) { this.voile(g, x, y - w * 0.3, w * 1.5 * e, '#12041f', 0.7 * (1 - k)); this.dessin(g, 'crane', x, y - w * 0.4, w * 1.7 * e, '#b48aff', 0.7 * (1 - k)); } }
      if (id === 'frenzy') { g.globalCompositeOperation = 'lighter'; this.lueur(g, x, y, w * 0.9, '#ff1f2a', 0.45); g.fillStyle = '#ff3a2a'; g.globalAlpha *= 0.85; for (let i = 0; i < 14; i++) { const q = TAU * i / 14, l = w * (0.62 + 0.13 * hasard(i + (vif ? Math.floor(age / 60) : 0))) * e; g.beginPath(); g.moveTo(x + Math.cos(q - 0.1) * w * 0.49, y + Math.sin(q - 0.1) * w * 0.49); g.lineTo(x + Math.cos(q) * l, y + Math.sin(q) * l); g.lineTo(x + Math.cos(q + 0.1) * w * 0.49, y + Math.sin(q + 0.1) * w * 0.49); g.fill(); } }
      g.restore();
    }
    g.restore();
  }
}
export { clair, sombre };
