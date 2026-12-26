// @ts-check

import { createLevel, createToken } from '../core/schema.js';
import { gridFor } from '../grid/index.js';
import { Camera } from '../render/camera.js';
import { GridLayer } from '../render/layers/gridLayer.js';
import { PLAYER_DAMAGE_MS, PLAYER_FX_PACE } from '../render/layers/tokens.js';
import { mixHex } from '../render/medallion.js';
import { Atelier } from '../render/demo/atelier.js';
import { CHOIX, FAMILLES } from '../render/demo/catalogue.js';

/**
 * Page de démonstration des effets pour les joueurs (`demo.html`, demande de David du 23/12/2026).
 *
 * ⛔ **Fermée sur elle-même** : ni store, ni transport, ni session. Rien n'est lu de la campagne, rien n'est
 * enregistré. Les noms et portraits des cinq héros sont écrits ici ; les chiffres sont pour l'exemple.
 *
 * @typedef {import('../render/demo/scene.js').Pion} Pion
 * @typedef {import('../render/demo/catalogue.js').Effet} Effet
 * @typedef {import('../core/types.js').Cell} Cell
 * @typedef {{ id: string, nom: string, d: string, teinte?: string, delai: number, joue: (degats: number) => void, mort: string[] }} Action
 */

/** Couleur de chaque héros : elle choisit aussi son cerclage (`PJ_FRAMES`). */
const HEROS = [
  { id: 'elysia', nom: 'Elysia', couleur: '#b3262e' },
  { id: 'hellaya', nom: 'Hellaya', couleur: '#2e9e6e' },
  { id: 'wren', nom: 'Wren', couleur: '#e8846a' },
  { id: 'caelel', nom: 'Caelel', couleur: '#2a4fa8' },
  { id: 'bhelgi', nom: 'Bhelgi', couleur: '#6fb4e6' },
];
/** Monstres du combat libre, par vague : image, case, taille, points de vie. @type {[string, number, number, number, number][][]} */
const VAGUES = [
  [['gobelin', 8, 3, 1, 12], ['squelette', 10, 2, 1, 14], ['gor', 12, 3, 1, 18]],
  [['demon', 8, 2, 1, 18], ['horreur', 10, 3, 1, 16], ['nurgle', 12, 2, 1, 22]],
  [['troll', 9, 2, 2, 38], ['loup', 12, 3, 1, 14]],
  [['araignee', 8, 2, 2, 30], ['banshee', 12, 3, 1, 18]],
  [['dragon', 10, 1, 2, 48]],
];
const PV = 14;
const COMBAT = 'combat';
const MONSTRES = ['gobelin', 'gor', 'squelette', 'loup', 'troll', 'demon', 'horreur', 'nurgle', 'araignee', 'banshee', 'dragon', 'enfant', 'cheval'];
/** Noms courts des familles, pour les onglets. @type {Record<string, string>} */
const ONGLETS = { deplacements: 'Bouger', attaques: 'Attaquer', blessures: 'Blessures', etats: 'États', magies: 'Magie', sorts: 'Sorts', prieres: 'Prières', creatures: 'Monstres', zones: 'Zones', combat: 'Moments forts' };

/** @template {HTMLElement} [T=HTMLElement] @param {string} id @returns {T} */
const el = (id) => /** @type {T} */ (document.getElementById(id));
/** @param {string} image */
const adresse = (image) => `assets/demo/${image}.webp`;

const etage = createLevel({ id: 'salle', name: 'Salle', widthCells: 17, heightCells: 11, grid: { type: 'square', offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.22, visible: true } });
const grid = gridFor(etage);
const quadrillage = new GridLayer();
const grandEcran = matchMedia('(min-width: 700px) and (min-height: 481px)');
const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- scène ----
const toile = /** @type {HTMLCanvasElement} */ (el('scene'));
const ctx = /** @type {CanvasRenderingContext2D} */ (toile.getContext('2d'));
const camera = new Camera();
const scene = new Atelier({ grid, etage, invalide: () => demande() });
scene.calme = calme;
scene.dureeTexte = PLAYER_DAMAGE_MS * PLAYER_FX_PACE;
let res = 1;
let boucle = 0;
let dernier = 0;
let horloge = 0;
/** Les contrôles font avancer l'horloge eux-mêmes. */
let manuel = false;
/** Sol et grille, peints une seule fois par taille d'écran. @type {HTMLCanvasElement|null} */
let decor = null;
const sol = new Image();
sol.onload = () => { decor = null; demande(); };
sol.src = adresse('salle');

function cadre() {
  const { width, height } = toile.getBoundingClientRect();
  if (!width || !height) return;
  res = Math.min(2, devicePixelRatio || 1);
  toile.width = Math.round(width * res);
  toile.height = Math.round(height * res);
  const carte = grid.mapExtent();
  const vue = grid.cellBounds({ cellX: 0, cellY: 0 }, 1).width;
  // Toute la scène d'un effet tient dans 7,6 cases sur 4,3, autour du centre de l'action.
  // Un pion seul se regarde de plus près.
  const large = dePres() ? 5.2 : 7.6;
  // Sur un grand écran, c'est la hauteur qui manque : le combat occupe les rangées 1 à 7, et rien ne doit
  // être coupé. Le téléphone garde son cadrage, validé par David.
  const combatEntier = grandEcran.matches && onglet === COMBAT;
  const haut = combatEntier ? 8 : grandEcran.matches && !dePres() ? 5.4 : 4.3;
  const zoom = Math.max(width / carte.width, height / carte.height, Math.min(width / (large * vue), height / (haut * vue)));
  camera.setViewport(width, height);
  camera.setZoom(zoom);
  const centre = grid.mapFromCellPoint({ cellX: 10.5, cellY: combatEntier ? 4.4 : 5 });
  /** @param {number} v @param {number} visible @param {number} total */
  const borne = (v, visible, total) => Math.max(visible / 2, Math.min(total - visible / 2, v));
  camera.setPan(borne(centre.x, width / zoom, carte.width), borne(centre.y, height / zoom, carte.height));
  decor = null;
  demande();
}
/** @param {CanvasRenderingContext2D} c */
function pose(c) { c.setTransform(res, 0, 0, res, 0, 0); camera.applyToContext(c); }
function dessine() {
  if (!decor) {
    decor = document.createElement('canvas');
    decor.width = toile.width;
    decor.height = toile.height;
    const d = /** @type {CanvasRenderingContext2D} */ (decor.getContext('2d'));
    d.fillStyle = '#17101c';
    d.fillRect(0, 0, decor.width, decor.height);
    pose(d);
    const { width, height } = grid.mapExtent();
    if (sol.naturalWidth) d.drawImage(sol, 0, 0, width, height);
    quadrillage.render(d, grid);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(decor, 0, 0);
  pose(ctx);
  return scene.rendre(ctx, horloge, camera.zoom, res);
}
function demande() { if (!boucle && !manuel) boucle = requestAnimationFrame(image); }
/** @param {number} t */
function image(t) {
  boucle = 0;
  horloge += (dernier ? Math.min(50, t - dernier) : 16) * PLAYER_FX_PACE;
  if (dessine()) { dernier = t; demande(); } else dernier = 0;
}

// ---- pions ----
/** @param {string} id @param {number} rang @param {Cell} cell @param {Partial<Pion>} [plus] @returns {Pion} */
function heros(id, rang, cell, plus) {
  const h = HEROS[rang % HEROS.length];
  return createToken({ id, levelId: etage.id, cell, kind: 'pc', label: h.nom, imageUrl: adresse(h.id), color: h.couleur, camp: 'pj', hp: { current: PV, max: PV }, link: { source: 'outil-mj', ref: id }, ...plus });
}
/** @param {string} id @param {string} nom @param {Cell} cell @param {Partial<Pion>} [plus] @returns {Pion} */
function monstre(id, nom, cell, plus) {
  return createToken({ id, levelId: etage.id, cell, kind: 'npc', label: nom, imageUrl: adresse(nom), camp: 'ennemi', hp: { current: 40, max: 40 }, link: { source: 'outil-mj', ref: id }, ...plus });
}

// ---- un effet du catalogue ----
let choisi = 0;
let onglet = COMBAT;
/** @type {Effet} */
let effet = FAMILLES[0].e[0];
/** @type {Record<import('../render/demo/catalogue.js').Choix, string>} */
const memoire = { vent: 'aqshy', dieu: 'sigmar', souffle: 'feu' };
const TOUS = FAMILLES.flatMap((f) => f.e.map((e) => ({ famille: f.id, e })));
/** L'effet se joue-t-il sur un pion seul, qui ne va nulle part ? */
const dePres = () => ['f-etats', 'f-blessures', 'f-combat'].includes(onglet) && effet.cast.length === 1;

function joueEffet() {
  const e = effet;
  scene.vide();
  cadre();
  let rang = choisi;
  scene.pions = e.cast.map(([id, image, a, b, plus]) => (image === 'pj' ? heros(id, rang++, { a, b }, plus) : monstre(id, image, { a, b }, plus)));
  const cle = e.choix ? memoire[e.choix] : '';
  const signature = e.choix ? CHOIX[e.choix][cle] : { nom: '', c: '#ffffff' };
  // Un court temps d'arrêt : l'œil trouve les pions avant que l'effet parte.
  scene.dans(120, () => { e.joue(scene, signature, cle); });
}

// ---- combat libre ----
let vague = 0;
/** Un coup se joue jusqu'au bout avant le suivant ; une touche faite entre-temps est gardée. */
let enCours = false;
/** @type {(() => void)|null} */
let ensuite = null;
/** @param {string} id */
const effetDe = (id) => /** @type {Effet} */ (TOUS.find((x) => x.e.id === id)?.e);
/** @param {number} min @param {number} max */
const tire = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

/** @param {string} id @param {number} delai @returns {Action} */
const tir = (id, delai) => {
  const e = effetDe(id);
  return { id, nom: e.nom, d: e.d, delai, mort: ['mort-sang'], joue: () => { e.joue(scene, { nom: '', c: '#ffffff' }, ''); } };
};
/** @type {Action[]} */
const ARMES = [
  { id: 'lame', nom: 'Arme au poing', d: 'Le héros s’approche et frappe : touché, critique, paré, esquivé…', delai: 560, mort: ['mort-sang', 'mort-tete', 'mort-demembre'], joue: (degats) => {
    const sort = Math.random();
    if (sort < 0.5) scene.attaque(scene.C, scene.B, 'hit', degats);
    else if (sort < 0.68) scene.attaque(scene.C, scene.B, 'critical', degats * 2);
    else effetDe(sort < 0.79 ? 'pare' : sort < 0.9 ? 'esquive' : 'manque').joue(scene, { nom: '', c: '#ffffff' }, '');
  } },
  tir('fleche', 560),
  tir('poudre', 520),
  tir('lancer', 760),
];
/** @type {Record<string, string>} */
const MORTS = { aqshy: 'mort-feu', nurgle: 'mort-poison', demonologie: 'mort-feu', ghur: 'mort-sang', chamon: 'mort-sang', gueule: 'mort-sang' };
/** @type {Action[]} */
const SORTS = Object.entries(CHOIX.vent).map(([cle, L]) => ({
  id: `sort-${cle}`, nom: L.nom, d: effetDe(`vent-${cle}`).d, teinte: L.c, delai: 1150, mort: [MORTS[cle] ?? 'mort-magie'],
  joue: (degats) => { const b = scene.B; scene.sort(L, scene.A, b, () => { scene.texte(b, String(degats), '#ffe2a0', 1.2); scene.perd(b, degats); }); },
}));
let action = ARMES[0];

/** @param {Pion} p */
const estHeros = (p) => p.kind === 'pc';
/** @param {Pion} p */
const debout = (p) => !p.dead && !p.absent;
/** @param {Pion} p @param {Cell} c */
const couvre = (p, c) => c.a >= p.cell.a && c.a < p.cell.a + p.sizeCells && c.b >= p.cell.b && c.b < p.cell.b + p.sizeCells;
/** Écart en cases entre une case et l'emprise d'un pion. @param {Pion} p @param {Cell} c */
const ecart = (p, c) => Math.max(p.cell.a - c.a, c.a - (p.cell.a + p.sizeCells - 1), p.cell.b - c.b, c.b - (p.cell.b + p.sizeCells - 1), 0);

/** Plus court trajet qui contourne les pions. @param {Pion} p @param {(c: Cell) => boolean} arrive @returns {Cell[]|null} */
function chemin(p, arrive) {
  const autres = scene.pions.filter((x) => x !== p && debout(x));
  const depart = { ...p.cell };
  /** @type {Map<string, Cell|null>} */
  const venu = new Map([[`${depart.a},${depart.b}`, null]]);
  const file = [depart];
  for (let c = file.shift(); c; c = file.shift()) {
    if (arrive(c)) {
      /** @type {Cell[]} */
      const trajet = [];
      for (let x = /** @type {Cell|null|undefined} */ (c); x; x = venu.get(`${x.a},${x.b}`)) trajet.unshift(x);
      return trajet;
    }
    // Droit d'abord : à longueur égale, le trajet évite les zigzags.
    for (const [da, db] of [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]]) {
      const n = { a: c.a + da, b: c.b + db };
      const cle = `${n.a},${n.b}`;
      if (venu.has(cle) || n.a < 0 || n.b < 0 || n.a >= etage.widthCells || n.b >= etage.heightCells || autres.some((x) => couvre(x, n))) continue;
      venu.set(cle, c);
      file.push(n);
    }
  }
  return null;
}
/** @param {Pion} p @param {Cell[]|null} trajet @returns {number} */
function marche(p, trajet) {
  if (!trajet || trajet.length < 2) return 0;
  p.bonds = true;
  return scene.deplace(p, trajet[trajet.length - 1], trajet);
}

const actif = () => scene.pion(HEROS[choisi].id);

function combat() {
  scene.vide();
  cadre();
  enCours = false;
  ensuite = null;
  vague = 0;
  scene.pions = HEROS.map((h, i) => heros(h.id, i, { a: 8 + i, b: 7 }));
  scene.selection = HEROS[choisi].id;
  arriveVague();
}
function arriveVague() {
  const arrivants = VAGUES[vague % VAGUES.length].map(([nom, a, b, taille, pv], i) =>
    monstre(`m${vague}-${i}`, nom, { a, b }, { sizeCells: taille, hp: { current: pv, max: pv }, absent: true }));
  // Un héros a pu s'avancer sur la place d'un monstre : il recule d'abord, à vue.
  for (const h of scene.pions.filter(estHeros)) {
    if (arrivants.some((m) => couvre(m, h.cell))) marche(h, chemin(h, (c) => !arrivants.some((m) => couvre(m, c))));
  }
  scene.pions.push(...arrivants);
  arrivants.forEach((m, i) => scene.dans(150 + i * 160, () => scene.vient(m)));
}
function libre() {
  enCours = false;
  const f = ensuite;
  ensuite = null;
  f?.();
}
/** @param {() => void} f */
function quandLibre(f) { if (enCours) ensuite = f; else f(); }

/** @param {Pion} cible */
function attaque(cible) {
  const moi = actif();
  if (!debout(cible)) return;
  enCours = true;
  const auContact = action.id === 'lame';
  const approche = auContact && ecart(cible, moi.cell) > 1 ? marche(moi, chemin(moi, (c) => ecart(cible, c) === 1)) : 0;
  if (auContact && ecart(cible, moi.cell) > 1) { libre(); return; }
  const coup = action;
  scene.dans(approche ? approche + 120 : 0, () => {
    scene.roles = { mage: moi.id, naine: moi.id, gobelin: cible.id };
    coup.joue(tire(4, 9));
    scene.dans(coup.delai, () => {
      if (cible.hp && cible.hp.current <= 0) abat(moi, cible, coup);
      else if (ecart(cible, moi.cell) <= 1 && Math.random() < 0.5) riposte(cible, moi);
      else libre();
    });
  });
}
/** @param {Pion} m @param {Pion} h */
function riposte(m, h) {
  const degats = Math.min(tire(1, 4), (h.hp?.current ?? 1) - 1); // personne ne meurt dans une démo
  scene.attaque(m, h, degats > 0 && Math.random() < 0.7 ? 'hit' : 'dodged', degats);
  scene.dans(560, libre);
}
/** @param {Pion} moi @param {Pion} cible @param {Action} coup */
function abat(moi, cible, coup) {
  // L'effet de mort lit le premier pion de la scène comme l'auteur du coup.
  scene.pions = [moi, ...scene.pions.filter((p) => p !== moi)];
  effetDe(coup.mort[tire(0, coup.mort.length - 1)]).joue(scene, { nom: '', c: '#ffffff' }, '');
  if (scene.pions.some((p) => !estHeros(p) && p !== cible && debout(p))) { scene.dans(750, libre); return; }
  scene.dans(1900, () => {
    for (const p of scene.pions) if (!estHeros(p)) scene.part(p);
    scene.dans(1250, () => {
      scene.pions = scene.pions.filter(estHeros);
      scene.fixes = [];
      vague++;
      arriveVague();
      scene.dans(900, libre);
    });
  });
}
/** Rend ses forces au héros choisi. */
function soigne() {
  const h = actif();
  if (!h.hp) return;
  const gain = h.hp.max - h.hp.current;
  enCours = true;
  scene.soin(h, '#6fe89a', gain || null);
  scene.dans(400, () => { h.hp = { current: PV, max: PV }; scene.invalide(); });
  scene.dans(900, libre);
}

toile.addEventListener('click', (ev) => {
  if (onglet !== COMBAT) { arreteTour(); joueEffet(); return; }
  const cadreToile = toile.getBoundingClientRect();
  const c = grid.cellFromPoint(camera.screenToMap({ screenX: ev.clientX - cadreToile.left, screenY: ev.clientY - cadreToile.top }));
  if (!c) return;
  const touche = scene.pions.find((p) => debout(p) && couvre(p, c));
  if (touche && estHeros(touche)) choisitHeros(HEROS.findIndex((h) => h.id === touche.id));
  else if (touche) quandLibre(() => attaque(touche));
  else quandLibre(() => {
    const h = actif();
    const d = marche(h, chemin(h, (x) => x.a === c.a && x.b === c.b));
    if (d) { enCours = true; scene.dans(d, libre); }
  });
});

// ---- panneau ----
/** @param {string} texte @param {boolean} appuye @param {() => void} surClic @param {string} [teinte] */
function bouton(texte, appuye, surClic, teinte) {
  const b = document.createElement('button');
  b.type = 'button';
  b.setAttribute('aria-pressed', String(appuye));
  if (teinte) { const i = document.createElement('i'); b.style.setProperty('--teinte', teinte); b.append(i); }
  b.append(texte);
  b.addEventListener('click', surClic);
  return b;
}
/** @param {HTMLElement} groupe @param {(b: Element, i: number) => boolean} est */
function marqueChoix(groupe, est) { groupe.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(est(b, i)))); }
/** Amène l'élément choisi à la vue sans faire défiler la page. @param {HTMLElement} groupe */
function montre(groupe) { groupe.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: calme ? 'auto' : 'smooth' }); }

function peintFiche() {
  const enCombat = onglet === COMBAT;
  el('nom').textContent = enCombat ? action.nom : effet.nom;
  el('desc').textContent = enCombat ? 'Touchez un ennemi pour l’attaquer, une case pour avancer.' : effet.d;
  el('rejouer').textContent = enCombat ? 'Recommencer' : 'Rejouer';
  el('tout').hidden = enCombat;
}
function peintListe() {
  const liste = el('effets');
  if (onglet === COMBAT) {
    /** @param {string} titre @param {Node[]} boutons */
    const groupe = (titre, boutons) => { const h = document.createElement('h2'); h.textContent = titre; return [h, ...boutons]; };
    /** @param {Action} a */
    const choix = (a) => { const b = bouton(a.nom, a === action, () => { action = a; marqueChoix(liste, (x) => x === b); peintFiche(); }, a.teinte); return b; };
    const soin = bouton('Soigner le héros', false, () => quandLibre(soigne), '#6fe89a');
    soin.removeAttribute('aria-pressed');
    liste.replaceChildren(...groupe('Frapper avec', ARMES.map(choix)), ...groupe('Lancer un sort', SORTS.map(choix)), ...groupe('Se remettre', [soin]));
  } else {
    const famille = FAMILLES.find((f) => f.id === onglet.slice(2));
    liste.replaceChildren(...(famille?.e ?? []).map((e) => bouton(e.nom, e === effet, () => { arreteTour(); ouvre(e); }, e.id.startsWith('vent-') ? CHOIX.vent[e.id.slice(5)].c : undefined)));
  }
  peintChoix();
}
function peintChoix() {
  const groupe = el('choix');
  const type = onglet === COMBAT ? undefined : effet.choix;
  groupe.hidden = !type;
  if (!type) { groupe.replaceChildren(); return; }
  groupe.setAttribute('aria-label', { vent: 'Domaine de magie', dieu: 'Dieu', souffle: 'Type de souffle' }[type]);
  groupe.replaceChildren(...Object.entries(CHOIX[type]).map(([cle, L]) => bouton(L.nom, cle === memoire[type], () => {
    arreteTour();
    memoire[type] = cle;
    marqueChoix(groupe, (_, i) => Object.keys(CHOIX[type])[i] === cle);
    joueEffet();
  }, L.c)));
}
/** @param {Effet} e */
function ouvre(e) {
  effet = e;
  const famille = FAMILLES.find((f) => f.id === onglet.slice(2));
  marqueChoix(el('effets'), (_, i) => famille?.e[i] === e);
  peintChoix();
  peintFiche();
  joueEffet();
}
/** @param {string} id @param {Effet} [e] */
function changeOnglet(id, e) {
  onglet = id;
  const famille = FAMILLES.find((f) => f.id === id.slice(2));
  if (famille) effet = e ?? famille.e[0];
  marqueChoix(el('familles'), (b) => /** @type {HTMLElement} */ (b).dataset.id === id);
  montre(el('familles'));
  peintListe();
  el('liste').scrollTop = 0;
  peintFiche();
  if (famille) joueEffet(); else combat();
}
/** @param {number} i */
function choisitHeros(i) {
  choisi = i;
  const { couleur } = HEROS[i];
  document.documentElement.style.setProperty('--heros', couleur);
  document.documentElement.style.setProperty('--heros-pale', mixHex(couleur, '#ffffff', 0.55));
  marqueChoix(el('heros'), (_, k) => k === i);
  if (onglet === COMBAT) { scene.selection = HEROS[i].id; demande(); } else joueEffet();
}

// ---- visite : tous les effets à la suite ----
let tour = 0;
let depuisQuand = 0;
function arreteTour() {
  clearInterval(tour);
  tour = 0;
  el('tout').setAttribute('aria-pressed', 'false');
  el('tout').textContent = 'Tout voir';
  el('tout').removeAttribute('aria-label');
}
/** Où en est la visite : le rang de l'effet joué ; la flèche dit qu'elle reprend au début. */
function peintTour() {
  const rang = TOUS.findIndex((x) => x.e === effet) + 1;
  const suivi = document.createElement('small');
  suivi.textContent = `${rang}/${TOUS.length} ↻`;
  el('tout').replaceChildren('Arrêter', suivi);
  el('tout').setAttribute('aria-label', `Arrêter, effet ${rang} sur ${TOUS.length}, en boucle`);
}
function avanceTour() {
  if (scene.occupe || performance.now() - depuisQuand < 2600) return;
  const suivant = TOUS[(TOUS.findIndex((x) => x.e === effet) + 1) % TOUS.length];
  depuisQuand = performance.now();
  if (`f-${suivant.famille}` === onglet) ouvre(suivant.e); else changeOnglet(`f-${suivant.famille}`, suivant.e);
  peintTour();
  montre(el('effets'));
}
el('tout').addEventListener('click', () => {
  if (tour) { arreteTour(); return; }
  el('tout').setAttribute('aria-pressed', 'true');
  peintTour();
  depuisQuand = performance.now();
  tour = window.setInterval(avanceTour, 250);
});
el('rejouer').addEventListener('click', () => { if (onglet === COMBAT) combat(); else { depuisQuand = performance.now(); joueEffet(); } });

el('heros').append(...HEROS.map((h, i) => {
  const b = bouton('', false, () => choisitHeros(i));
  const portrait = new Image();
  portrait.src = adresse(h.id);
  portrait.alt = '';
  b.style.setProperty('--teinte', h.couleur);
  b.append(portrait, h.nom);
  return b;
}));
el('familles').append(...[[COMBAT, 'Combat'], ...FAMILLES.map((f) => [`f-${f.id}`, ONGLETS[f.id]])].map(([id, nom]) => {
  const b = bouton(nom, id === onglet, () => { arreteTour(); changeOnglet(id); });
  b.dataset.id = id;
  return b;
}));

new ResizeObserver(cadre).observe(toile);
cadre();
dessine();
// Portraits et textures chargés d'avance : aucun effet ne démarre sur une image manquante.
for (const nom of [...HEROS.map((h) => h.id), ...MONSTRES]) scene.sprite(monstre(`avance-${nom}`, nom, { a: 0, b: 0 }));
for (const nom of /** @type {const} */ (['flammes-1', 'flammes-2'])) scene.image(nom);
choisitHeros(0);
changeOnglet(COMBAT);

/** Prise pour les tests du navigateur : l'horloge avance à la main, une image par appel. */
Object.assign(globalThis, { demo: {
  scene, TOUS, ouvre, changeOnglet, pas: PLAYER_FX_PACE,
  /** Où toucher l'écran pour viser ce point. @param {number} cellX @param {number} cellY */
  ecran: (cellX, cellY) => camera.mapToScreen(grid.mapFromCellPoint({ cellX, cellY })),
  /** @param {number} ms */
  avance(ms) { manuel = true; cancelAnimationFrame(boucle); boucle = 0; horloge += ms; return dessine(); },
} });
