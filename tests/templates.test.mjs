// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { createCampaign, createLevel, validateCampaign } from '../js/core/schema.js';
import { findHitTemplate } from '../js/input/templateHit.js';
import { gridFor } from '../js/grid/index.js';
import { extractBlockedSegments } from '../js/import/blockedEdges.js';
import { sweep } from '../js/vision/sweep.js';
import * as store from '../js/state/store.js';
import { applyNetworkEvent } from '../js/app/networkEvents.js';

test('Occlusion par les murs (L-10) : manoir-rdc à l\'origine {x: 4410, y: 4410}, sweep produit un polygone découpé par les obstacles', () => {
  const scenePath = path.resolve('fixtures/scenes/manoir-rdc.scene.json');
  assert.equal(fs.existsSync(scenePath), true, 'Fichier de scène manoir-rdc.scene.json requis');

  const campaignData = JSON.parse(fs.readFileSync(scenePath, 'utf8'));
  const level = createLevel(campaignData.levels[0]);
  const grid = gridFor(level);
  // (31 + 0.5) * 140 = 4410
  const origin = { x: 4410, y: 4410 };
  const radiusPx = 4 * level.pxPerCell; // 560 px

  const segments = extractBlockedSegments(level, grid);
  assert.ok(segments.length > 0, 'La scène doit comporter des segments d\'obstacles');

  const sweepPoly = sweep(origin, segments, radiusPx);
  assert.ok(Array.isArray(sweepPoly) && sweepPoly.length >= 3, 'Le sweep doit produire un polygone valide');

  // Sans obstacle, un cercle aurait ses sommets à distance exacte du rayon.
  // Avec obstacles (murs), certains sommets sont à distance nettement inférieure au rayon (occultation).
  const hasShortVertex = sweepPoly.some((pt) => {
    const dist = Math.hypot(pt.x - origin.x, pt.y - origin.y);
    return dist < radiusPx - 5;
  });
  assert.equal(hasShortVertex, true, 'Un mur doit arrêter la visibilité du sweep en deçà du rayon maximum');
});

test('Store placeTemplate, moveTemplate et clearTemplates (idempotence, déplacement, pivot, isolation)', () => {
  store.resetStore();
  const lvl1 = createLevel({ id: 'lvl1', name: 'Étage 1' });
  const lvl2 = createLevel({ id: 'lvl2', name: 'Étage 2' });
  const campaign = createCampaign({ levels: [lvl1, lvl2] });
  store.loadCampaign(campaign);

  const t1 = {
    id: 'tpl-1',
    levelId: 'lvl1',
    shape: /** @type {const} */ ('circle'),
    origin: { x: 350, y: 350 },
    radiusCells: 3,
    directionDeg: 0,
    widthCells: 1,
    color: '#ef4444',
    visibleToPlayers: true,
  };

  let notifCount = 0;
  const unsub = store.subscribe(() => {
    notifCount++;
  });

  // Placement d'un premier gabarit
  store.placeTemplate(t1);
  const state1 = store.getState();
  assert.equal(state1.campaign?.templates.length, 1);
  assert.equal(state1.campaign?.templates[0].id, 'tpl-1');
  assert.deepEqual(state1.campaign?.templates[0].origin, { x: 350, y: 350 });

  // Reposer le même id remplace l'existant sans le dupliquer
  const t1Modified = { ...t1, radiusCells: 5 };
  store.placeTemplate(t1Modified);
  const state2 = store.getState();
  assert.equal(state2.campaign?.templates.length, 1);
  assert.equal(state2.campaign?.templates[0].radiusCells, 5);

  // Déplacement et rotation via moveTemplate
  store.moveTemplate('tpl-1', { x: 400, y: 450 }, 90);
  const stateMove = store.getState();
  assert.deepEqual(stateMove.campaign?.templates[0].origin, { x: 400, y: 450 });
  assert.equal(stateMove.campaign?.templates[0].directionDeg, 90);

  // Ajouter un gabarit sur l'étage 2
  const t2 = {
    id: 'tpl-2',
    levelId: 'lvl2',
    shape: /** @type {const} */ ('cone'),
    origin: { x: 1400, y: 1400 },
    radiusCells: 2,
    directionDeg: 180,
    widthCells: 1,
    color: '#3b82f6',
    visibleToPlayers: false,
  };
  store.placeTemplate(t2);
  assert.equal(store.getState().campaign?.templates.length, 2);

  // Effacer uniquement l'étage 1 laisse l'étage 2 intact
  store.clearTemplates('lvl1');
  const state3 = store.getState();
  assert.equal(state3.campaign?.templates.length, 1);
  assert.equal(state3.campaign?.templates[0].id, 'tpl-2');

  // Effacer un étage inconnu lève une erreur
  assert.throws(() => store.clearTemplates('lvl-inconnu'), /Étage inconnu/);

  unsub();
});

test('UX-05 : store.removeTemplate retire le gabarit désigné, et lui seul', () => {
  store.resetStore();
  const lvl1 = createLevel({ id: 'lvl1', name: 'Étage 1' });
  const campaign = createCampaign({ levels: [lvl1] });
  store.loadCampaign(campaign);

  /** @param {string} id */
  const gabarit = (id) => ({
    id,
    levelId: 'lvl1',
    shape: /** @type {const} */ ('circle'),
    origin: { x: 350, y: 350 },
    radiusCells: 3,
    directionDeg: 0,
    widthCells: 1,
    color: '#ef4444',
    visibleToPlayers: true,
  });

  // ⚠ Trois gabarits, et on retire celui du MILIEU : avec un seul, un code qui retirerait
  // `templates[0]` au lieu du désigné passerait au vert. C'est la faute que ce test défend.
  store.placeTemplate(gabarit('tpl-a'));
  store.placeTemplate(gabarit('tpl-b'));
  store.placeTemplate(gabarit('tpl-c'));

  let notifs = 0;
  const unsub = store.subscribe(() => {
    notifs++;
  });

  assert.equal(store.removeTemplate('tpl-b'), true);
  assert.deepEqual(
    store.getState().campaign?.templates.map((t) => t.id),
    ['tpl-a', 'tpl-c'],
    'seul le gabarit désigné doit partir'
  );
  assert.equal(notifs, 1, 'un retrait effectif notifie une fois');

  // Absence idempotente et silencieuse, sur le modèle de `removeLink` : ni erreur, ni
  // notification. C'est ce qui rend le rejeu de `template.remove` inoffensif.
  assert.equal(store.removeTemplate('tpl-b'), false);
  assert.equal(store.getState().campaign?.templates.length, 2);
  assert.equal(notifs, 1, 'une absence ne doit pas notifier');

  assert.throws(() => store.removeTemplate(''), /Identifiant de gabarit requis/);

  unsub();
});

test('UX-05 : événement réseau template.remove — validé, idempotent au rejeu, malformé refusé', () => {
  store.resetStore();
  const level = createLevel({ id: 'lvl1' });
  store.loadCampaign(createCampaign({ levels: [level] }));

  const template = {
    id: 'tpl-net-remove',
    levelId: 'lvl1',
    shape: /** @type {const} */ ('cone'),
    origin: { x: 700, y: 700 },
    radiusCells: 3,
    directionDeg: 0,
    widthCells: 1,
    color: '#10b981',
    visibleToPlayers: true,
  };
  const autre = { ...template, id: 'tpl-net-garde', origin: { x: 100, y: 100 } };
  store.placeTemplate(template);
  store.placeTemplate(autre);

  /** @param {object} payload */
  const remove = (payload) =>
    applyNetworkEvent({ type: 'template.remove', payload, at: Date.now(), by: 'gm' });

  assert.equal(remove({ templateId: 'tpl-net-remove' }), true);
  assert.deepEqual(
    store.getState().campaign?.templates.map((t) => t.id),
    ['tpl-net-garde'],
    'le voisin du gabarit retiré doit rester'
  );

  // Rejeu : même état, aucun jet. Un réducteur qui lèverait ici emporterait tous les
  // événements suivants du lot (`CONVENTIONS.md` §4 et §6).
  assert.equal(remove({ templateId: 'tpl-net-remove' }), false);
  assert.equal(store.getState().campaign?.templates.length, 1);

  assert.equal(remove({ templateId: 42 }), false);
  assert.equal(remove({}), false);
  assert.equal(store.getState().campaign?.templates.length, 1);
});

test('Schema : validateCampaign valide les origin MapPoint et refuse les gabarits malformés (L-10)', () => {
  const level = createLevel({ id: 'lvl1' });
  const campaign = createCampaign({ levels: [level] });

  // 1. shape inconnue
  const c1 = {
    ...campaign,
    templates: [
      {
        id: 'tpl-bad-shape',
        levelId: 'lvl1',
        shape: 'triangle',
        origin: { x: 100, y: 100 },
        radiusCells: 2,
        directionDeg: 0,
        visibleToPlayers: true,
        color: '#ef4444',
      },
    ],
  };
  const err1 = validateCampaign(c1);
  assert.equal(err1.some((e) => e.includes('tpl-bad-shape') && e.includes('shape invalide')), true);

  // 2. origin invalide (pas un MapPoint avec x et y finis)
  const c2 = {
    ...campaign,
    templates: [
      {
        id: 'tpl-bad-origin',
        levelId: 'lvl1',
        shape: 'circle',
        origin: { a: 1, b: 2 }, // Ancienne forme non migrée
        radiusCells: 2,
        directionDeg: 0,
        visibleToPlayers: true,
        color: '#ef4444',
      },
    ],
  };
  const err2 = validateCampaign(c2);
  assert.equal(err2.some((e) => e.includes('tpl-bad-origin') && e.includes('origin invalide')), true);

  // 3. radiusCells nul ou négatif
  const c3 = {
    ...campaign,
    templates: [
      {
        id: 'tpl-neg-radius',
        levelId: 'lvl1',
        shape: 'circle',
        origin: { x: 100, y: 100 },
        radiusCells: -3,
        directionDeg: 0,
        visibleToPlayers: true,
        color: '#ef4444',
      },
    ],
  };
  const err3 = validateCampaign(c3);
  assert.equal(err3.some((e) => e.includes('tpl-neg-radius') && e.includes('radiusCells invalide')), true);

  // 4. directionDeg invalide
  const c4 = {
    ...campaign,
    templates: [
      {
        id: 'tpl-bad-dir',
        levelId: 'lvl1',
        shape: 'cone',
        origin: { x: 100, y: 100 },
        radiusCells: 2,
        directionDeg: 'nord',
        visibleToPlayers: true,
        color: '#ef4444',
      },
    ],
  };
  const err4 = validateCampaign(c4);
  assert.equal(err4.some((e) => e.includes('tpl-bad-dir') && e.includes('directionDeg invalide')), true);
});

test('UX-06 : widthCells — absent vaut 1 sans erreur, invalide refusé en nommant le gabarit', () => {
  const level = createLevel({ id: 'lvl1' });
  const campaign = createCampaign({ levels: [level] });

  /** @param {object} extra */
  const avecGabarit = (extra) => ({
    ...campaign,
    templates: [
      {
        id: 'tpl-largeur',
        levelId: 'lvl1',
        shape: 'line',
        origin: { x: 100, y: 100 },
        radiusCells: 4,
        directionDeg: 0,
        color: '#ef4444',
        visibleToPlayers: true,
        ...extra,
      },
    ],
  });

  // ⛔ Critère 5 : une campagne enregistrée AVANT UX-06 ne porte pas le champ. La rejeter
  // serait une régression plus chère que la forme ajoutée.
  assert.deepEqual(validateCampaign(avecGabarit({})), [], 'un gabarit sans widthCells doit se valider');
  assert.deepEqual(validateCampaign(avecGabarit({ widthCells: 3 })), []);
  // ⚠ `null` est l'idiome d'absence du reste du schéma (`terrainCost`, `videoUrl`,
  // `emitsLight`). Le refuser rejetterait en bloc une campagne qu'un producteur écrirait ainsi.
  assert.deepEqual(
    validateCampaign(avecGabarit({ widthCells: null })),
    [],
    'un widthCells null vaut absence, donc 1, et ne doit pas faire échouer la campagne'
  );

  // Critère 6 : zéro, négatif, fractionnaire — refusés, et le message nomme le gabarit.
  for (const mauvais of [0, -2, 1.5, '3', Number.NaN]) {
    const errs = validateCampaign(avecGabarit({ widthCells: mauvais }));
    assert.equal(
      errs.some((e) => e.includes('tpl-largeur') && e.includes('widthCells invalide')),
      true,
      `widthCells ${JSON.stringify(mauvais)} doit être refusé en nommant le gabarit`
    );
  }
});

test('UX-06 : findHitTemplate désigne une ligne — poignée, corps, et la largeur compte', () => {
  const level = createLevel({ id: 'lvl1', pxPerCell: 140 });
  /** @param {number} widthCells */
  const ligne = (widthCells) => ({
    id: 'tpl-ligne',
    levelId: 'lvl1',
    shape: /** @type {const} */ ('line'),
    origin: { x: 700, y: 700 },
    radiusCells: 4, // 560 px vers l'Est
    directionDeg: 0,
    widthCells,
    color: '#ef4444',
    visibleToPlayers: true,
  });

  // Poignée d'origine : déplacement, comme la pointe du cône.
  const surLaPoignee = findHitTemplate(level, [ligne(1)], { x: 700, y: 700 }, 1, 140, false);
  assert.equal(surLaPoignee?.mode, 'move');

  // Corps : pivot.
  const surLeCorps = findHitTemplate(level, [ligne(1)], { x: 1100, y: 700 }, 1, 140, false);
  assert.equal(surLeCorps?.mode, 'rotate');

  // Au-delà de la longueur : rien. 700 + 560 = 1260.
  assert.equal(findHitTemplate(level, [ligne(1)], { x: 1300, y: 700 }, 1, 140, false), null);

  // ⭐ La largeur compte, et c'est ce qui distingue la ligne du segment : à 100 px de l'axe, le
  // point est DEHORS pour une largeur de 1 case (±70 px) et DEDANS pour 3 cases (±210 px).
  assert.equal(
    findHitTemplate(level, [ligne(1)], { x: 1000, y: 800 }, 1, 140, false),
    null,
    'largeur 1 : un point à 100 px de l\'axe est hors de la ligne'
  );
  assert.equal(
    findHitTemplate(level, [ligne(3)], { x: 1000, y: 800 }, 1, 140, false)?.mode,
    'rotate',
    'largeur 3 : le même point est dans la ligne'
  );

  // Une ligne pivotée : le test se fait dans le repère de l'axe, pas en coordonnées carte.
  const versLeSud = { ...ligne(1), directionDeg: 90 };
  assert.equal(findHitTemplate(level, [versLeSud], { x: 700, y: 1100 }, 1, 140, false)?.mode, 'rotate');
  assert.equal(findHitTemplate(level, [versLeSud], { x: 1100, y: 700 }, 1, 140, false), null);
});

test('Événements réseau template.place et template.move dans networkEvents.js', () => {
  store.resetStore();
  const level = createLevel({ id: 'lvl1' });
  const campaign = createCampaign({ levels: [level] });
  store.loadCampaign(campaign);

  // Payload valide template.place (sans champ cells)
  const template = {
    id: 'tpl-net-1',
    levelId: 'lvl1',
    shape: /** @type {const} */ ('cone'),
    origin: { x: 700, y: 700 },
    radiusCells: 3,
    directionDeg: 0,
    widthCells: 1,
    color: '#10b981',
    visibleToPlayers: true,
  };

  const res1 = applyNetworkEvent({
    type: 'template.place',
    payload: { template },
    at: Date.now(),
    by: 'gm',
  });
  assert.equal(res1, true);
  assert.equal(store.getState().campaign?.templates.length, 1);

  // Événement template.move
  const resMove = applyNetworkEvent({
    type: 'template.move',
    payload: { templateId: 'tpl-net-1', origin: { x: 800, y: 850 }, directionDeg: 45 },
    at: Date.now(),
    by: 'players',
  });
  assert.equal(resMove, true);
  const tplMoved = store.getState().campaign?.templates[0];
  assert.deepEqual(tplMoved?.origin, { x: 800, y: 850 });
  assert.equal(tplMoved?.directionDeg, 45);

  // Payload malformé refusé
  const res2 = applyNetworkEvent({
    type: 'template.move',
    payload: { templateId: 'tpl-net-1', origin: null },
    at: Date.now(),
    by: 'players',
  });
  assert.equal(res2, false);

  // Effacement valide template.clear
  const resClear = applyNetworkEvent({
    type: 'template.clear',
    payload: { levelId: 'lvl1' },
    at: Date.now(),
    by: 'gm',
  });
  assert.equal(resClear, true);
  assert.equal(store.getState().campaign?.templates.length, 0);
});

test('Vérification d\'isolation (L-10) : aucun résidu d\'énumération de cases dans templates.js', () => {
  const codeTemplates = fs.readFileSync('js/render/layers/templates.js', 'utf8');

  assert.equal(codeTemplates.includes('computeTemplateCells'), false, 'templates.js ne doit plus exporter ni utiliser computeTemplateCells');
  assert.equal(codeTemplates.includes('getSessionTemplateCells'), false, 'templates.js ne doit plus lire getSessionTemplateCells');
});

// E6 (audit du 22/09/2026) — la poignée se dessinait avec le zoom du CONTEXTE, qui inclut la
// résolution de la scène (1,5 sur la tablette), alors que le hit-test reçoit le zoom de la
// caméra : la poignée était 1,5 fois plus petite que la zone qui réagit au doigt.
test('E6 : la poignée dessinée a le rayon de la zone de tap, résolution de la scène comprise', async () => {
  const { TemplatesLayer } = await import('../js/render/layers/templates.js');
  const { getTemplateHandleRadiusMap } = await import('../js/input/templateHit.js');
  const level = createLevel({ id: 'e6', widthCells: 10, heightCells: 10, pxPerCell: 100 });
  const grid = gridFor(level);
  const cone = {
    id: 'c', levelId: 'e6', shape: /** @type {const} */ ('cone'), origin: { x: 300, y: 300 },
    radiusCells: 3, directionDeg: 0, color: '#ff0000', visibleToPlayers: true,
  };
  /** @type {number[]} */
  const rayons = [];
  const resolution = 1.5;
  const zoomCamera = 2;
  const noop = () => {};
  const ctx = /** @type {any} */ ({
    getTransform: () => ({ a: resolution * zoomCamera, b: 0 }),
    save: noop, restore: noop, beginPath: noop, moveTo: noop, lineTo: noop, closePath: noop,
    fill: noop, stroke: noop, clip: noop, rect: noop, setLineDash: noop,
    arc: (/** @type {number} */ _x, /** @type {number} */ _y, /** @type {number} */ r) => { rayons.push(r); },
  });
  new TemplatesLayer().render(ctx, grid, level, [cone], true, zoomCamera);
  const attendu = getTemplateHandleRadiusMap(3 * 100, zoomCamera);
  assert.ok(rayons.some((r) => Math.abs(r - attendu) < 1e-9), `poignée ${rayons.join(', ')} ≠ zone de tap ${attendu}`);
});

// G3 (audit du 22/09/2026) — chaque image relançait un sweep par gabarit, pan compris. Deux
// rendus identiques n'en font plus qu'un ; déplacer un gabarit ou muter l'étage en refont un.
test('G3 : le sweep d’un gabarit n’est refait que si sa pose ou l’étage change', async () => {
  const { TemplatesLayer } = await import('../js/render/layers/templates.js');
  let balayages = 0;
  const couche = new TemplatesLayer({
    sweep: (/** @type {any} */ o, /** @type {any} */ seg, /** @type {number} */ r) => { balayages++; return sweep(o, seg, r); },
  });
  const noop = () => {};
  const ctx = /** @type {any} */ ({
    getTransform: () => ({ a: 1, b: 0 }), save: noop, restore: noop, beginPath: noop, moveTo: noop,
    lineTo: noop, closePath: noop, fill: noop, stroke: noop, clip: noop, rect: noop, arc: noop, setLineDash: noop,
  });
  const level = createLevel({
    id: 'g3', widthCells: 10, heightCells: 10, pxPerCell: 100,
    walls: [[{ cellX: 5, cellY: 0 }, { cellX: 5, cellY: 10 }]],
  });
  const grid = gridFor(level);
  const cercle = { id: 't', levelId: 'g3', shape: /** @type {const} */ ('circle'), origin: { x: 300, y: 300 },
    radiusCells: 2, directionDeg: 0, color: '#ff0000', visibleToPlayers: true };

  couche.render(ctx, grid, level, [cercle], false, 1);
  couche.render(ctx, gridFor(level), level, [cercle], false, 2); // pan/zoom : même pose
  assert.equal(balayages, 1, 'un pan ne refait pas le sweep');

  couche.render(ctx, grid, level, [{ ...cercle, origin: { x: 320, y: 300 } }], false, 1);
  assert.equal(balayages, 2, 'déplacer le gabarit le refait');

  const mute = createLevel({ ...level, walls: [] });
  couche.render(ctx, gridFor(mute), mute, [{ ...cercle, origin: { x: 320, y: 300 } }], false, 1);
  assert.equal(balayages, 3, 'muter l’étage le refait');
});

// ── G-7, lot 1 : zones attachées (docs/CADRAGE-G7-G8-2026-12-04.md §1.6) ─────────────────────

/** @param {string} id @param {string} levelId @param {{a: number, b: number}} cell */
function pionG7(id, levelId, cell) {
  return {
    id, levelId, cell, sizeCells: 1, kind: /** @type {const} */ ('npc'), imageUrl: '', borderColor: '#000000',
    label: id, hidden: false, visionDim: 0, emitsLight: null, speedCells: 6, playerMovable: false,
    locked: false, elevation: 0, markers: [], hp: null, health: /** @type {const} */ ('unharmed'),
  };
}
/** @param {string} id @param {string} levelId @param {string|undefined} attachedTo */
function zoneG7(id, levelId, attachedTo) {
  return {
    id, levelId, shape: /** @type {const} */ ('circle'), origin: { x: 10, y: 10 }, radiusCells: 2,
    directionDeg: 0, color: '#ef4444', visibleToPlayers: true, ...(attachedTo ? { attachedTo } : {}),
  };
}
function campagneG7() {
  const l1 = createLevel({ id: 'g7-a', widthCells: 10, heightCells: 10, pxPerCell: 100 });
  const l2 = createLevel({ id: 'g7-b', widthCells: 10, heightCells: 10, pxPerCell: 100 });
  return createCampaign({
    levels: [l1, l2],
    tokens: [pionG7('porteur', 'g7-a', { a: 2, b: 3 }), pionG7('autre', 'g7-a', { a: 6, b: 6 })],
    templates: [zoneG7('z', 'g7-a', 'porteur'), zoneG7('z-autre', 'g7-a', 'autre'), zoneG7('libre', 'g7-a', undefined)],
  });
}

test('G-7 : schéma — attachedTo absent ou null accepté, vide ou sur un cône refusé', () => {
  const ok = campagneG7();
  assert.deepEqual(validateCampaign(ok), []);
  const nul = campagneG7();
  /** @type {any} */ (nul.templates[2]).attachedTo = null;
  assert.deepEqual(validateCampaign(nul), []);
  const vide = campagneG7();
  /** @type {any} */ (vide.templates[0]).attachedTo = '';
  assert.match(validateCampaign(vide).join(' '), /attachedTo invalide/);
  const cone = campagneG7();
  /** @type {any} */ (cone.templates[0]).shape = 'cone';
  assert.match(validateCampaign(cone).join(' '), /seul un cercle/);
});

test('G-7 : resolveAttachedTemplates recentre sur la position dessinée du pion, étage compris, et laisse le reste tel quel', async () => {
  const { resolveAttachedTemplates } = await import('../js/render/layers/templates.js');
  const c = campagneG7();
  const grid = gridFor(c.levels[0]);
  const [z, zAutre, libre] = resolveAttachedTemplates(c.templates, c.tokens, grid, 0);
  assert.deepEqual(z.origin, { x: 250, y: 350 }, 'centre de la case (2,3)');
  assert.deepEqual(zAutre.origin, { x: 650, y: 650 });
  assert.equal(libre, c.templates[2], 'un gabarit libre passe intact, même objet');

  // Le pion change d'étage et de case : la zone le suit, sans que le gabarit stocké change.
  const ailleurs = c.tokens.map((t) => (t.id === 'porteur' ? { ...t, levelId: 'g7-b', cell: { a: 7, b: 1 } } : t));
  const [z2] = resolveAttachedTemplates(c.templates, ailleurs, grid, 0);
  assert.equal(z2.levelId, 'g7-b');
  assert.deepEqual(z2.origin, { x: 750, y: 150 });

  // En cours d'animation, la zone est à mi-chemin avec le pion, pas déjà à l'arrivée.
  const { TOKEN_MOVE_STEP_MS } = await import('../js/render/layers/tokens.js');
  const enRoute = c.tokens.map((t) => (t.id === 'porteur'
    ? { ...t, cell: { a: 4, b: 3 }, move: { from: { a: 2, b: 3 }, to: { a: 4, b: 3 }, path: [{ a: 2, b: 3 }, { a: 4, b: 3 }], startedAt: 0 } }
    : t));
  const [z3] = resolveAttachedTemplates(c.templates, enRoute, grid, TOKEN_MOVE_STEP_MS / 2);
  assert.deepEqual(z3.origin, { x: 350, y: 350 });

  // Pion absent du plateau, ou refusé par la vue : la zone n'est pas rendue.
  const sansPorteur = resolveAttachedTemplates(c.templates, c.tokens.filter((t) => t.id !== 'porteur'), grid, 0);
  assert.deepEqual(sansPorteur.map((t) => t.id), ['z-autre', 'libre']);
  const cache = resolveAttachedTemplates(c.templates, c.tokens, grid, 0, (t) => t.id !== 'autre');
  assert.deepEqual(cache.map((t) => t.id), ['z', 'libre']);
});

test('G-7 : store — suppression du pion emporte sa zone ; réserve la garde ; déplacer à la main est refusé', () => {
  store.resetStore();
  store.loadCampaign(campagneG7());
  assert.throws(() => store.moveTemplate('z', { x: 1, y: 1 }), /attaché à un pion/);
  store.moveTemplate('libre', { x: 1, y: 1 });

  // Réserve : la zone attend son pion (fusion de monture) ; seul le geste MJ l'emporte.
  assert.equal(store.reserveToken('autre'), true);
  assert.deepEqual(store.getState().campaign?.templates.map((t) => t.id), ['z', 'z-autre', 'libre']);
  assert.deepEqual(store.removeTemplatesAttachedTo('autre'), ['z-autre']);
  assert.deepEqual(store.removeTemplatesAttachedTo('autre'), [], 'rejeu sans effet');

  store.removeToken('porteur');
  assert.deepEqual(store.getState().campaign?.templates.map((t) => t.id), ['libre']);
});

test('G-7 : effacer un étage et retirer un étage suivent l’étage du PION, pas la trace', () => {
  // Le porteur est monté en g7-b ; la trace de sa zone dit encore g7-a.
  const monte = () => {
    const c = campagneG7();
    c.tokens[0] = { ...c.tokens[0], levelId: 'g7-b', cell: { a: 1, b: 1 } };
    return c;
  };
  store.resetStore();
  store.loadCampaign(monte());
  store.clearTemplates('g7-a');
  assert.deepEqual(store.getState().campaign?.templates.map((t) => t.id), ['z'], 'la zone du pion parti survit');
  store.clearTemplates('g7-b');
  assert.deepEqual(store.getState().campaign?.templates.map((t) => t.id), [], 'effacée avec l’étage de son pion');

  store.loadCampaign(monte());
  assert.equal(store.removeLevel('g7-a'), true);
  assert.deepEqual(store.getState().campaign?.templates.map((t) => [t.id, t.levelId]), [['z', 'g7-b']]);
});

test('G-7 : une zone attachée ne se saisit pas — le tap va au pion qu’elle recouvre', () => {
  const c = campagneG7();
  const resolu = [{ ...c.templates[0], origin: { x: 250, y: 350 } }];
  assert.equal(findHitTemplate(c.levels[0], resolu, { x: 250, y: 350 }, 1, 100, false), null);
  assert.equal(findHitTemplate(c.levels[0], resolu, { x: 250, y: 350 }, 1, 100, true), null);
});

test('G-7 : un pion retiré de la réserve par l’outil MJ emporte sa zone, et le retrait est publié', async () => {
  const { executeMjOperations } = await import('../js/app/mjLink.js');
  store.resetStore();
  store.loadCampaign(campagneG7());
  assert.equal(store.reserveToken('autre'), true, 'rangé (fusion) : sa zone l’attend');
  /** @type {{type: string, payload: any}[]} */
  const publies = [];
  executeMjOperations(/** @type {any} */ ([{ op: 'remove', where: 'reserve', tokenId: 'autre' }]),
    /** @type {any} */ ({ store, publish: (/** @type {string} */ type, /** @type {any} */ payload) => publies.push({ type, payload }) }));
  assert.deepEqual(store.getState().campaign?.templates.map((t) => t.id), ['z', 'libre']);
  assert.deepEqual(publies, [{ type: 'template.remove', payload: { templateId: 'z-autre' } }]);
});

// ── G-7, lot 2 : ténèbres (cadrage §1.2 ; choix du mainteneur du 07/12/2026) ──────────────────

/** @param {{x: number, y: number}} p @param {{x: number, y: number}[]} poly */
function dansPolygone(p, poly) {
  let dedans = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) dedans = !dedans;
  }
  return dedans;
}
/** @param {{x: number, y: number}} p @param {{x: number, y: number}[][]} polys */
const vuPar = (p, polys) => polys.some((poly) => dansPolygone(p, poly));

/** @param {string} id @param {{a: number, b: number}} cell @param {Record<string, any>} [extra] */
function pjG7(id, cell, extra = {}) {
  return { ...pionG7(id, 'nuit', cell), kind: /** @type {const} */ ('pc'), playerMovable: true, ...extra };
}
/** @param {'partial'|'total'} obscures @param {Record<string, any>} [extra] */
function tenebres(obscures, extra = {}) {
  return {
    id: `t-${obscures}`, levelId: 'nuit', shape: /** @type {const} */ ('circle'), origin: { x: 1050, y: 550 },
    radiusCells: 2, directionDeg: 0, color: '#000000', visibleToPlayers: true, obscures, ...extra,
  };
}
async function visionG7(/** @type {any[]} */ tokens, /** @type {any[]} */ templates) {
  const { FogLayer } = await import('../js/render/layers/fogLayer.js');
  const { obscuringZones } = await import('../js/render/layers/templates.js');
  const level = createLevel({ id: 'nuit', widthCells: 20, heightCells: 10, pxPerCell: 100 });
  const grid = gridFor(level);
  const couche = new FogLayer({ createOffscreenCanvas: () => /** @type {any} */ ({ getContext: () => null }) });
  couche.updateVision(grid, level, tokens, { segments: [], obscuringZones: obscuringZones(templates, tokens, grid, 'nuit') });
  return { los: couche.getLosPolygons(), near: couche.getNearPolygons() };
}

test('G-7 lot 2 : schéma — obscures absent, null, partial ou total accepté ; autre valeur ou cône refusés', () => {
  const c = campagneG7();
  /** @type {any} */ (c.templates[2]).obscures = 'total';
  /** @type {any} */ (c.templates[0]).obscures = null;
  /** @type {any} */ (c.templates[1]).obscures = 'partial';
  assert.deepEqual(validateCampaign(c), []);
  const faux = campagneG7();
  /** @type {any} */ (faux.templates[2]).obscures = 'opaque';
  assert.match(validateCampaign(faux).join(' '), /obscures invalide/);
  const cone = campagneG7();
  Object.assign(/** @type {any} */ (cone.templates[2]), { shape: 'cone', obscures: 'total' });
  assert.match(validateCampaign(cone).join(' '), /seul un cercle peut porter des ténèbres/);
});

test('G-7 lot 2 : un pion est dans les ténèbres s’il y est ENTIÈREMENT ; totale l’emporte ; zone attachée suit la case du pion', async () => {
  const { obscuringZones, tokenObscurity } = await import('../js/render/layers/templates.js');
  const level = createLevel({ id: 'nuit', widthCells: 20, heightCells: 10, pxPerCell: 100 });
  const grid = gridFor(level);
  const zones = obscuringZones([tenebres('total'), { ...tenebres('partial'), id: 'p', origin: { x: 1550, y: 550 } }, { ...tenebres('total'), id: 'cone', shape: 'cone' }], [], grid, 'nuit');
  assert.deepEqual(zones.map((z) => z.id), ['t-total', 'p'], 'le cône ne porte pas de ténèbres');
  assert.equal(tokenObscurity(pionG7('a', 'nuit', { a: 10, b: 5 }), zones, grid), 'total');
  assert.equal(tokenObscurity(pionG7('b', 'nuit', { a: 15, b: 5 }), zones, grid), 'partial');
  assert.equal(tokenObscurity(pionG7('c', 'nuit', { a: 3, b: 3 }), zones, grid), null);
  // Grand pion (2×2) dont une case dépasse : vu (choix « entièrement dedans »).
  assert.equal(tokenObscurity({ ...pionG7('g', 'nuit', { a: 11, b: 6 }), sizeCells: 2 }, zones, grid), null);
  assert.equal(tokenObscurity({ ...pionG7('g', 'nuit', { a: 9, b: 4 }), sizeCells: 2 }, zones, grid), 'total');

  const porteur = pionG7('mage', 'nuit', { a: 3, b: 3 });
  const [z] = obscuringZones([tenebres('total', { attachedTo: 'mage' })], [porteur], grid, 'nuit');
  assert.deepEqual(z.center, { x: 350, y: 350 });
  assert.equal(z.porteur, 'mage');
  assert.deepEqual(obscuringZones([tenebres('total', { attachedTo: 'mage' })], [porteur], grid, 'autre'), []);
});

test('G-7 lot 2 : vision — les ténèbres totales arrêtent le regard venu de l’extérieur', async () => {
  const pj = pjG7('pj', { a: 5, b: 5 });
  const sans = await visionG7([pj], []);
  assert.ok(vuPar({ x: 1450, y: 550 }, sans.los), 'témoin : sans ténèbres, on voit au-delà');
  const avec = await visionG7([pj], [tenebres('total')]);
  assert.ok(!vuPar({ x: 1050, y: 550 }, avec.los), 'le cœur du nuage n’est pas vu');
  assert.ok(!vuPar({ x: 1450, y: 550 }, avec.los), 'ce qui est derrière non plus');
  assert.ok(vuPar({ x: 550, y: 250 }, avec.los), 'le reste de la vue est intact');
});

test('G-7 lot 2 : vision — le porteur voit normalement, un autre pion entré dans des ténèbres totales est aveugle', async () => {
  const mage = pjG7('mage', { a: 10, b: 5 });
  const voit = await visionG7([mage], [tenebres('total', { attachedTo: 'mage' })]);
  assert.ok(vuPar({ x: 1450, y: 550 }, voit.los), 'le porteur voit à travers ses propres ténèbres');
  const aveugle = await visionG7([{ ...mage, id: 'intrus' }], [tenebres('total')]);
  assert.equal(aveugle.los.length + aveugle.near.length, 0, 'l’intrus ne voit plus rien');
  const deux = await visionG7([mage, pjG7('intrus', { a: 11, b: 5 })], [tenebres('total', { attachedTo: 'mage' })]);
  assert.equal(deux.los.length, 1, 'seul le porteur garde un regard');
});

test('G-7 lot 2 : vision — les ténèbres partielles se traversent sur 2 cases, pas au-delà', async () => {
  const pj = pjG7('pj', { a: 7, b: 5 });
  const partielle = await visionG7([pj], [tenebres('partial')]);
  assert.ok(vuPar({ x: 920, y: 550 }, partielle.los), 'à 1,7 case, dans la zone : vu');
  assert.ok(!vuPar({ x: 1050, y: 550 }, partielle.los), 'à 3 cases, dans la zone : pas vu');
  assert.ok(!vuPar({ x: 1450, y: 550 }, partielle.los), 'derrière la zone : pas vu');
  const totale = await visionG7([pj], [tenebres('total')]);
  assert.ok(!vuPar({ x: 920, y: 550 }, totale.los), 'témoin : la totale ne se traverse pas du tout');
  // Dedans sans en être le porteur : regard réduit à 2 cases.
  const dedans = await visionG7([pjG7('pj', { a: 10, b: 5 })], [tenebres('partial')]);
  assert.ok(vuPar({ x: 1240, y: 550 }, dedans.los));
  assert.ok(!vuPar({ x: 1450, y: 550 }, dedans.los));
});

test('G-7 lot 2 : la signature de vision change avec les ténèbres', async () => {
  const { buildVisionSignature } = await import('../js/render/layers/fogLayer.js');
  const { obscuringZones } = await import('../js/render/layers/templates.js');
  const level = createLevel({ id: 'nuit', widthCells: 20, heightCells: 10, pxPerCell: 100 });
  const grid = gridFor(level);
  const pj = pjG7('pj', { a: 5, b: 5 });
  const nue = buildVisionSignature(level, [pj], grid);
  const totale = buildVisionSignature(level, [pj], grid, obscuringZones([tenebres('total')], [pj], grid, 'nuit'));
  const partielle = buildVisionSignature(level, [pj], grid, obscuringZones([tenebres('partial')], [pj], grid, 'nuit'));
  assert.notEqual(nue, totale);
  assert.notEqual(totale, partielle);
});

test('G-7 lot 2 : tablette — masqué pas dessiné, forcé dessiné hors vision, estompé dessiné en transparence', async () => {
  const { TokensLayer, OBSCURED_TOKEN_ALPHA } = await import('../js/render/layers/tokens.js');
  const level = createLevel({ id: 'nuit', widthCells: 20, heightCells: 10, pxPerCell: 100 });
  const grid = gridFor(level);
  /** @type {number[]} */
  const alphas = [];
  /** @type {any} */
  const cible = { globalAlpha: 1 };
  const ctx = new Proxy(cible, {
    get: (t, k) => (k in t ? t[k] : () => new Proxy({}, { get: () => () => ({}) })),
    set: (t, k, v) => { if (k === 'globalAlpha') alphas.push(v); t[k] = v; return true; },
  });
  const tokens = [pionG7('npc', 'nuit', { a: 10, b: 5 }), pjG7('pj', { a: 11, b: 5 }), pionG7('flou', 'nuit', { a: 3, b: 3 })];
  const couche = new TokensLayer({ invalidate: () => {} });
  const masque = (/** @type {number} */ v) => new Uint8Array(20 * 8 * 10 * 8).fill(v);
  const opts = (/** @type {Uint8Array} */ m) => ({
    role: /** @type {const} */ ('players'), activeLevelId: 'nuit', activeLevelWidthCells: 20, activeLevelHeightCells: 10,
    visibleAlpha: m, visionPublished: true, now: 0,
    obscured: new Map([['npc', 'hidden'], ['pj', 'forced'], ['flou', 'dimmed']]),
  });
  const plein = couche.render(/** @type {any} */ (ctx), grid, tokens, null, /** @type {any} */ (opts(masque(255))));
  assert.deepEqual(plein.renderedTokenIds, ['pj', 'flou'], 'le pion masqué n’est pas dessiné');
  assert.ok(alphas.includes(OBSCURED_TOKEN_ALPHA), 'estompé');
  const noir = couche.render(/** @type {any} */ (ctx), grid, tokens, null, /** @type {any} */ (opts(masque(0))));
  assert.deepEqual(noir.renderedTokenIds, ['pj'], 'hors vision : seul le pion des joueurs, forcé, reste');
});

test('G-7 lot 2 (contre-vérification) : zone « MJ seul » ou porteur caché ne cachent rien ; abords du nuage ; source au ras du cercle', async () => {
  const { obscuringZones, obscuringZoneRim } = await import('../js/render/layers/templates.js');
  const level = createLevel({ id: 'nuit', widthCells: 20, heightCells: 10, pxPerCell: 100 });
  const grid = gridFor(level);
  assert.deepEqual(obscuringZones([tenebres('total', { visibleToPlayers: false })], [], grid, 'nuit'), []);
  const cache = { ...pionG7('mage', 'nuit', { a: 10, b: 5 }), hidden: true };
  assert.deepEqual(obscuringZones([tenebres('total', { attachedTo: 'mage' })], [cache], grid, 'nuit'), []);

  const [z] = obscuringZones([tenebres('total')], [], grid, 'nuit');
  const bord = obscuringZoneRim(z, grid);
  assert.ok(bord.length >= 8, 'tout le tour');
  const noms = bord.map((c) => `${c.a},${c.b}`);
  assert.ok(['7,5', '13,5', '10,2', '10,8'].every((n) => noms.includes(n)), `les quatre abords : ${noms.join(' ')}`);
  for (const c of bord) {
    const p = grid.cellCenter(c);
    const d = Math.hypot(p.x - 1050, p.y - 550);
    assert.ok(d > 200 && d <= 350, `case ${c.a},${c.b} hors des abords (${d})`);
  }

  // Source à 2,05 cases du centre : hors du cercle, l'anneau l'arrête et elle n'y est pas enfermée.
  const pres = await visionG7([pjG7('pj', { a: 12, b: 5 }, {})], [{ ...tenebres('total'), origin: { x: 1045, y: 550 } }]);
  assert.ok(vuPar({ x: 1550, y: 550 }, pres.los), 'elle voit du côté opposé au nuage');
  assert.ok(!vuPar({ x: 845, y: 550 }, pres.los), 'mais pas à travers le nuage');
});
