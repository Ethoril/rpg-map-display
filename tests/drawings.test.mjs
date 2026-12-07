// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';

import { createCampaign, createLevel, validateCampaign } from '../js/core/schema.js';
import { DRAWING_MAX_POINTS, DRAWINGS_MAX_PER_LEVEL } from '../js/core/constants.js';
import { simplifyStroke } from '../js/core/drawing.js';
import { splitSnapshotForFirestoreV3, joinSnapshotFromFirestoreV3 } from '../js/transport/FirebaseTransport.js';
import { gridFor } from '../js/grid/index.js';
import * as store from '../js/state/store.js';
import { applyNetworkEvent } from '../js/app/networkEvents.js';

/**
 * G-8 — dessin à main levée du MJ (cadrage `docs/CADRAGE-G7-G8-2026-12-04.md` §2, arbitrages du
 * 04/12/2026 : publié au relâcher, gardé par étage, effacé trait par trait ; `drawing.add`,
 * `drawing.remove`, `drawing.clear`).
 *
 * Un trait : `Drawing { id, levelId, points: CellPoint[], color, width }`. Les points sont en
 * coordonnées de cellule, **lecture de géométrie** (`CONVENTIONS.md` §1, amendement D-11 : un trait
 * appartient à l'image, comme un mur) ; `width` est en cases. Rien en pixels dans le document.
 *
 * Fixtures autonomes : aucune carte de `maps/` n'est lue.
 */

/** @typedef {import('../js/core/types.js').CellPoint} CellPoint */

/**
 * @param {string} id @param {string} levelId @param {CellPoint[]} [points]
 * @returns {any}
 */
function trait(id, levelId = 'rdc', points = [{ cellX: 1, cellY: 1 }, { cellX: 4, cellY: 1 }, { cellX: 4, cellY: 3 }]) {
  return { id, levelId, points, color: '#ef4444', width: 0.15 };
}

function campagne() {
  return createCampaign({
    levels: [
      createLevel({ id: 'rdc', name: 'Salle', pxPerCell: 100, widthCells: 12, heightCells: 10 }),
      createLevel({ id: 'cave', name: 'Cave', order: 1, pxPerCell: 100, widthCells: 12, heightCells: 10 }),
    ],
  });
}

function charger() {
  store.resetStore();
  store.loadCampaign(campagne());
}

/** @returns {any[]} */
const traits = () => store.getCampaign()?.drawings ?? [];

/**
 * Distance d'un point au segment [a, b], en cases.
 * @param {CellPoint} p @param {CellPoint} a @param {CellPoint} b
 */
function distanceSegment(p, a, b) {
  const dx = b.cellX - a.cellX;
  const dy = b.cellY - a.cellY;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.cellX - a.cellX) * dx + (p.cellY - a.cellY) * dy) / l2));
  return Math.hypot(p.cellX - (a.cellX + t * dx), p.cellY - (a.cellY + t * dy));
}

/** @param {CellPoint} p @param {CellPoint[]} poly */
function distancePolyligne(p, poly) {
  let min = Infinity;
  for (let i = 1; i < poly.length; i++) min = Math.min(min, distanceSegment(p, poly[i - 1], poly[i]));
  return min;
}

// ── Simplification (cadrage §2.2 « taille bornée » ; §2.4 « simplifié, jamais refusé ») ─────────

test('G-8 simplification : un cercle de 1000 points tombe sous le plafond en restant fidèle', () => {
  /** @type {CellPoint[]} */
  const cercle = [];
  for (let i = 0; i <= 1000; i++) {
    const t = (i / 1000) * Math.PI * 2;
    cercle.push({ cellX: 6 + 5 * Math.cos(t), cellY: 5 + 5 * Math.sin(t) });
  }
  const s = simplifyStroke(cercle);
  assert.ok(s.length >= 8, `un cercle ne se réduit pas à ${s.length} points`);
  assert.ok(s.length <= DRAWING_MAX_POINTS, `${s.length} points, plafond ${DRAWING_MAX_POINTS}`);
  assert.deepEqual(s[0], { cellX: 11, cellY: 5 }, 'le premier point est gardé');
  assert.deepEqual(s.at(-1), { cellX: 11, cellY: 5 }, 'le dernier point est gardé');
  const ecart = Math.max(...cercle.map((p) => distancePolyligne(p, s)));
  assert.ok(ecart <= 0.1, `le trait simplifié s'écarte de ${ecart.toFixed(3)} case du tracé`);
});

test('G-8 simplification : un zigzag serré de 1000 points passe aussi sous le plafond, jamais refusé', () => {
  /** @type {CellPoint[]} */
  const zigzag = [];
  for (let i = 0; i < 1000; i++) zigzag.push({ cellX: i * 0.01, cellY: i % 2 === 0 ? 0 : 1 });
  const s = simplifyStroke(zigzag);
  assert.ok(s.length >= 2 && s.length <= DRAWING_MAX_POINTS, `${s.length} points`);
  assert.deepEqual(s[0], { cellX: 0, cellY: 0 });
  assert.deepEqual(s.at(-1), { cellX: 9.99, cellY: 1 });
});

test('G-8 simplification : un tracé court et anguleux garde ses angles ; doublons ôtés ; deux décimales', () => {
  const s = simplifyStroke([
    { cellX: 1.123456, cellY: 1 },
    { cellX: 1.123456, cellY: 1 },
    { cellX: 4, cellY: 1 },
    { cellX: 4, cellY: 3.987654 },
  ]);
  assert.deepEqual(s, [{ cellX: 1.12, cellY: 1 }, { cellX: 4, cellY: 1 }, { cellX: 4, cellY: 3.99 }]);
});

test('G-8 simplification : moins de deux points distincts ne font pas un trait', () => {
  assert.deepEqual(simplifyStroke([]), []);
  assert.deepEqual(simplifyStroke([{ cellX: 2, cellY: 2 }]), []);
  assert.deepEqual(simplifyStroke([{ cellX: 2, cellY: 2 }, { cellX: 2.001, cellY: 2 }]), [], 'confondus après arrondi');
});

// ── Schéma ────────────────────────────────────────────────────────────────────────────────

test('G-8 schéma : une campagne sans `drawings` reste valide (champ facultatif absent = vide)', () => {
  const c = campagne();
  assert.equal('drawings' in c, false, 'createCampaign n’ajoute pas de clé vide');
  assert.deepEqual(validateCampaign(c), []);
});

test('G-8 schéma : un trait valide passe, chaque défaut est nommé', () => {
  const ok = /** @type {any} */ (campagne());
  ok.drawings = [trait('t1'), trait('t2', 'cave')];
  assert.deepEqual(validateCampaign(ok), []);

  /** @type {Array<[string, (d: any) => void, RegExp]>} */
  const defauts = [
    ['étage inconnu', (d) => { d.levelId = 'grenier'; }, /levelId/],
    ['un seul point', (d) => { d.points = [{ cellX: 1, cellY: 1 }]; }, /points/],
    ['trop de points', (d) => { d.points = Array.from({ length: DRAWING_MAX_POINTS + 1 }, (_, i) => ({ cellX: i * 0.05, cellY: 0 })); }, /points/],
    ['point non fini', (d) => { d.points[1] = { cellX: NaN, cellY: 1 }; }, /points/],
    ['point en Cell', (d) => { d.points[1] = { a: 1, b: 1 }; }, /points/],
    ['couleur', (d) => { d.color = 'rouge'; }, /color/],
    ['épaisseur nulle', (d) => { d.width = 0; }, /width/],
    ['épaisseur > 1 case', (d) => { d.width = 1.5; }, /width/],
    ['id vide', (d) => { d.id = ''; }, /id/],
  ];
  for (const [nom, casser, motif] of defauts) {
    const c = /** @type {any} */ (campagne());
    const d = trait('t1');
    casser(d);
    c.drawings = [d];
    const erreurs = validateCampaign(c);
    assert.ok(erreurs.some((e) => motif.test(e)), `${nom} : erreurs ${JSON.stringify(erreurs)}`);
  }
});

test('G-8 schéma : plafond de traits PAR ÉTAGE', () => {
  const c = /** @type {any} */ (campagne());
  c.drawings = [
    ...Array.from({ length: DRAWINGS_MAX_PER_LEVEL }, (_, i) => trait(`r${i}`, 'rdc')),
    ...Array.from({ length: DRAWINGS_MAX_PER_LEVEL }, (_, i) => trait(`c${i}`, 'cave')),
  ];
  assert.deepEqual(validateCampaign(c), [], 'le plafond est par étage, pas par campagne');
  c.drawings.push(trait('un-de-trop', 'rdc'));
  assert.ok(validateCampaign(c).some((e) => /rdc/.test(e)), 'le dépassement nomme l’étage');
});

// ── Store ─────────────────────────────────────────────────────────────────────────────────

test('G-8 store : addDrawing idempotent par id, notifie ; étage inconnu levé', () => {
  charger();
  let notifs = 0;
  const unsub = store.subscribe(() => { notifs++; });
  store.addDrawing(trait('t1'));
  assert.equal(traits().length, 1);
  assert.equal(notifs, 1);
  store.addDrawing({ ...trait('t1'), color: '#3b82f6' });
  assert.equal(traits().length, 1, 'même id : remplacé, pas dupliqué');
  assert.equal(traits()[0].color, '#3b82f6');
  assert.throws(() => store.addDrawing(trait('t2', 'grenier')));
  assert.equal(traits().length, 1, 'un refus ne laisse rien');
  unsub();
});

test('G-8 store : au plafond de l’étage, un trait NOUVEAU est refusé avec un message, l’état reste intact', () => {
  charger();
  for (let i = 0; i < DRAWINGS_MAX_PER_LEVEL; i++) store.addDrawing(trait(`t${i}`));
  assert.throws(() => store.addDrawing(trait('nouveau')), /plafond/i);
  assert.equal(traits().length, DRAWINGS_MAX_PER_LEVEL);
  store.addDrawing({ ...trait('t0'), width: 0.3 });
  assert.equal(traits().find((d) => d.id === 't0').width, 0.3, 'remplacer un trait existant reste permis');
  store.addDrawing(trait('autre-etage', 'cave'));
  assert.equal(traits().length, DRAWINGS_MAX_PER_LEVEL + 1, 'l’autre étage a son propre plafond');
});

test('G-8 store : removeDrawing rend true puis false, sans notifier une absence', () => {
  charger();
  store.addDrawing(trait('t1'));
  store.addDrawing(trait('t2'));
  let notifs = 0;
  const unsub = store.subscribe(() => { notifs++; });
  assert.equal(store.removeDrawing('t1'), true);
  assert.deepEqual(traits().map((d) => d.id), ['t2']);
  assert.equal(store.removeDrawing('t1'), false);
  assert.equal(notifs, 1);
  unsub();
});

test('G-8 store : clearDrawings vide un étage et lui seul ; removeLevel emporte ses traits', () => {
  charger();
  store.addDrawing(trait('r1'));
  store.addDrawing(trait('r2'));
  store.addDrawing(trait('c1', 'cave'));
  store.clearDrawings('rdc');
  assert.deepEqual(traits().map((d) => d.id), ['c1']);
  assert.throws(() => store.clearDrawings('grenier'));

  store.addDrawing(trait('r3'));
  store.removeLevel('cave');
  assert.deepEqual(traits().map((d) => d.id), ['r3'], 'les traits de l’étage retiré partent avec lui');
});

// ── Réseau (CdC §7, trois lignes `drawing.*`, MJ seul) ───────────────────────────────────

test('G-8 réseau : drawing.add appliqué et rejouable ; malformé ou étage inconnu refusé sans lever', () => {
  charger();
  const ev = (/** @type {string} */ type, /** @type {any} */ payload) => ({ type, payload, at: 1, by: /** @type {const} */ ('gm') });
  const erreurs = [];
  const origine = console.error;
  console.error = (/** @type {any[]} */ ...a) => { erreurs.push(a.join(' ')); };
  try {
    assert.equal(applyNetworkEvent(ev('drawing.add', { drawing: trait('t1') })), true);
    assert.equal(applyNetworkEvent(ev('drawing.add', { drawing: trait('t1') })), true);
    assert.equal(traits().length, 1, 'rejeu : un seul trait');
    assert.equal(applyNetworkEvent(ev('drawing.add', {})), false);
    assert.equal(applyNetworkEvent(ev('drawing.add', { drawing: trait('t2', 'grenier') })), false);
    assert.equal(applyNetworkEvent(ev('drawing.add', { drawing: { ...trait('t3'), points: [] } })), false);
    assert.equal(traits().length, 1);
    assert.ok(erreurs.length >= 3, 'chaque refus est journalisé');
  } finally {
    console.error = origine;
  }
});

test('G-8 réseau : drawing.remove puis rejeu ; drawing.clear sur l’étage seul', () => {
  charger();
  const ev = (/** @type {string} */ type, /** @type {any} */ payload) => ({ type, payload, at: 1, by: /** @type {const} */ ('gm') });
  applyNetworkEvent(ev('drawing.add', { drawing: trait('r1') }));
  applyNetworkEvent(ev('drawing.add', { drawing: trait('r2') }));
  applyNetworkEvent(ev('drawing.add', { drawing: trait('c1', 'cave') }));
  assert.equal(applyNetworkEvent(ev('drawing.remove', { drawingId: 'r1' })), true);
  assert.equal(applyNetworkEvent(ev('drawing.remove', { drawingId: 'r1' })), false, 'rejeu inoffensif');
  assert.equal(applyNetworkEvent(ev('drawing.clear', { levelId: 'rdc' })), true);
  assert.deepEqual(traits().map((d) => d.id), ['c1']);
  const origine = console.error;
  console.error = () => {};
  try {
    assert.equal(applyNetworkEvent(ev('drawing.clear', { levelId: 'grenier' })), false);
    assert.equal(applyNetworkEvent(ev('drawing.remove', {})), false);
  } finally {
    console.error = origine;
  }
});

// ── Persistance : aller-retour Firestore v3 (le piège des champs énumérés un par un) ──────

test('G-8 persistance : les traits survivent à un aller-retour Firestore v3', () => {
  const c = /** @type {any} */ (campagne());
  c.drawings = [trait('t1'), trait('c1', 'cave')];
  const avant = { campaign: c, activeLevelId: 'rdc', selectedTokenId: null };
  const v3 = splitSnapshotForFirestoreV3(avant, 'session-g8', 4242);
  const apres = joinSnapshotFromFirestoreV3(v3.parent, v3.levels, v3.tokens, v3.state);
  assert.deepEqual(apres.campaign.drawings, [trait('t1'), trait('c1', 'cave')]);
  assert.deepEqual(validateCampaign(apres.campaign), []);
});

test('G-8 persistance : un state/current d’avant G-8 se relit sans clé `drawings`, valide', () => {
  const avant = { campaign: campagne(), activeLevelId: 'rdc', selectedTokenId: null };
  const v3 = splitSnapshotForFirestoreV3(avant, 'session-g8-ancienne', 777);
  const stateAncien = { revision: v3.state.revision, templates: v3.state.templates };
  const apres = joinSnapshotFromFirestoreV3(v3.parent, v3.levels, v3.tokens, stateAncien);
  assert.equal('drawings' in apres.campaign, false, 'aucune clé vide inventée à la relecture');
  assert.deepEqual(validateCampaign(apres.campaign), []);
});

// ── Gomme (lot 2) : désignation d'un trait, MJ seul ─────────────────────────────────────────

test('G-8 gomme : le trait le plus proche sous la marge, sur l’étage affiché seulement', async () => {
  const { findHitDrawing } = await import('../js/input/drawingHit.js');
  const level = createLevel({ id: 'rdc', pxPerCell: 100, widthCells: 12, heightCells: 10, grid: { offsetX: 30, offsetY: 20 } });
  const grid = gridFor(level);
  const horizontal = trait('h', 'rdc', [{ cellX: 1, cellY: 1 }, { cellX: 6, cellY: 1 }]);
  const vertical = trait('v', 'rdc', [{ cellX: 3, cellY: 0 }, { cellX: 3, cellY: 5 }]);
  const cave = trait('c', 'cave', [{ cellX: 1, cellY: 4 }, { cellX: 6, cellY: 4 }]);
  const tous = [horizontal, vertical, cave];
  // Lecture de géométrie : x = offsetX + cellX × 100. (5, 1) → (530, 120).
  assert.equal(findHitDrawing(grid, 'rdc', tous, { x: 530, y: 128 }, 1)?.drawing.id, 'h', 'à 8 px du trait');
  assert.equal(findHitDrawing(grid, 'rdc', tous, { x: 530, y: 160 }, 1), null, 'à 40 px : rien');
  assert.equal(findHitDrawing(grid, 'rdc', tous, { x: 530, y: 160 }, 0.25)?.drawing.id, 'h', 'dézoomé, la marge écran grandit');
  assert.equal(findHitDrawing(grid, 'rdc', tous, { x: 333, y: 300 }, 1)?.drawing.id, 'v', 'le plus proche gagne');
  assert.equal(findHitDrawing(grid, 'rdc', tous, { x: 530, y: 420 }, 1), null, 'le trait de la cave n’est pas sur l’étage affiché');
});
