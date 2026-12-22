// @ts-check
// Lot 2 — Chantier C (Multi-étages empilés, décisions D6-B & D7-A) :
// schéma (`stackOverLevelId`, `cutoutImageUrl`), résolution de pile, store (portée D6-B,
// suppression, remplacement, variantes), Firestore v3, résolution d'URLs de packs,
// masque alpha de découpe, découpe du fog (`destination-in`) et frise d'initiative.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCampaign,
  createLevel,
  createToken,
  validateCampaign,
  normalizeLevel,
  areLevelsStackCompatible,
  resolveLevelStack,
} from '../js/core/schema.js';
import { cellKey } from '../js/core/cellKey.js';
import * as store from '../js/state/store.js';
import {
  splitSnapshotForFirestoreV3,
  joinSnapshotFromFirestoreV3,
} from '../js/transport/FirebaseTransport.js';
import { resoudreUrlsScene } from '../js/ui/gm/sceneLibrary.js';
import {
  BackgroundLayer,
  computeAlignedImageRect,
  isPointInCutoutImage,
} from '../js/render/layers/background.js';
import { FogLayer } from '../js/render/layers/fogLayer.js';
import { gridFor } from '../js/grid/index.js';
import { turnOrderForDisplay } from '../js/app/turnOrder.js';
import { createStackView } from '../js/app/stackView.js';
import { LightLayer } from '../js/render/layers/light.js';

/**
 * Construit une pile standard L0 → L1 → L2 parfaitement alignée.
 * @param {{ withL2?: boolean }} [opts]
 */
function makeAlignedStack(opts = {}) {
  const base = {
    widthCells: 10,
    heightCells: 8,
    pxPerCell: 140,
    grid: /** @type {const} */ ({
      type: 'square',
      offsetX: 0,
      offsetY: 0,
      color: '#000000',
      opacity: 0.25,
      visible: true,
    }),
    ambient: { level: 1, baked: false },
  };
  const l0 = createLevel({
    ...base,
    id: 'l0-ext',
    name: 'Extérieur',
    order: 0,
    imageUrl: 'maps/generated/l0.webp',
  });
  const l1 = createLevel({
    ...base,
    id: 'l1-etage1',
    name: 'Étage 1',
    order: 1,
    imageUrl: 'maps/generated/l1-full.webp',
    cutoutImageUrl: 'maps/generated/l1-cutout.webp',
    stackOverLevelId: 'l0-ext',
    activeVariantId: 'day',
    variants: [
      {
        id: 'day',
        label: 'Jour',
        imageUrl: 'maps/generated/l1-full.webp',
        videoUrl: null,
        cutoutImageUrl: 'maps/generated/l1-cutout.webp',
      },
      {
        id: 'night',
        label: 'Nuit',
        imageUrl: 'maps/generated/l1-night-full.webp',
        videoUrl: null,
        cutoutImageUrl: 'maps/generated/l1-night-cutout.webp',
      },
      {
        id: 'no-cutout',
        label: 'Sans découpe',
        imageUrl: 'maps/generated/l1-rain-full.webp',
        videoUrl: null,
        cutoutImageUrl: null,
      },
    ],
  });
  const levels = [l0, l1];
  if (opts.withL2) {
    const l2 = createLevel({
      ...base,
      id: 'l2-etage2',
      name: 'Étage 2',
      order: 2,
      imageUrl: 'maps/generated/l2-full.webp',
      cutoutImageUrl: 'maps/generated/l2-cutout.webp',
      stackOverLevelId: 'l1-etage1',
    });
    levels.push(l2);
  }
  return { l0, l1, l2: levels[2] ?? null, levels };
}

// ── 1. Schéma, validation & normalisation ────────────────────────────────────────────────────

test('Lot 2 schéma : pile valide, refus URLs non persistables, cible inconnue, auto-référence et cycles', () => {
  const { l0, l1, l2, levels } = makeAlignedStack({ withL2: true });
  assert.deepEqual(validateCampaign(createCampaign({ levels })), []);

  // cutoutImageUrl non persistable → refusée
  for (const mauvaise of ['data:image/png;base64,AA', 'blob:https://x/1', 'http://x.test/cut.webp']) {
    const errs = validateCampaign(
      createCampaign({ levels: [l0, { ...l1, cutoutImageUrl: mauvaise }] })
    );
    assert.ok(
      errs.some((e) => e.includes('cutoutImageUrl')),
      `cutoutImageUrl=${mauvaise} doit être refusée`
    );
  }

  // stackOverLevelId vers un étage inexistant → refusé
  assert.ok(
    validateCampaign(
      createCampaign({ levels: [l0, { ...l1, stackOverLevelId: 'fantome' }] })
    ).some((e) => e.includes('inconnu'))
  );

  // Auto-référence → refusée
  assert.ok(
    validateCampaign(
      createCampaign({ levels: [{ ...l0, stackOverLevelId: l0.id }] })
    ).some((e) => e.includes('lui-même'))
  );

  // Cycle à 2 étages (A → B → A) → refusé
  assert.ok(
    validateCampaign(
      createCampaign({
        levels: [
          { ...l0, cutoutImageUrl: 'a.webp', stackOverLevelId: l1.id },
          { ...l1, stackOverLevelId: l0.id },
        ],
      })
    ).some((e) => e.includes('cycle'))
  );

  // Cycle à 3 étages (L0 → L2 → L1 → L0) → refusé
  assert.ok(
    validateCampaign(
      createCampaign({
        levels: [
          { ...l0, cutoutImageUrl: 'a.webp', stackOverLevelId: /** @type {any} */ (l2).id },
          l1,
          /** @type {any} */ (l2),
        ],
      })
    ).some((e) => e.includes('cycle'))
  );
});

test('Lot 2 normalizeLevel : projette cutoutImageUrl depuis la variante active (rétrocompat Lot 1)', () => {
  const raw = createLevel({
    id: 'etage-lot1',
    imageUrl: 'full.webp',
    activeVariantId: 'orig',
    variants: [
      { id: 'orig', label: 'Orig', imageUrl: 'full.webp', videoUrl: null, cutoutImageUrl: 'cut.webp' },
    ],
  });
  delete raw.cutoutImageUrl;
  normalizeLevel(raw);
  assert.equal(raw.cutoutImageUrl, 'cut.webp');
});

// ── 2. Compatibilité & résolution de pile ────────────────────────────────────────────────────

test('Lot 2 resolveLevelStack : chaîne L0→L1→L2, arrêt sur découpe absente, grille divergente ou cycle', () => {
  const { l0, l1, l2, levels } = makeAlignedStack({ withL2: true });
  const c = createCampaign({ levels });

  assert.deepEqual(
    resolveLevelStack(c, 'l2-etage2').map((l) => l.id),
    ['l0-ext', 'l1-etage1', 'l2-etage2']
  );
  assert.deepEqual(
    resolveLevelStack(c, 'l1-etage1').map((l) => l.id),
    ['l0-ext', 'l1-etage1']
  );
  assert.deepEqual(
    resolveLevelStack(c, 'l0-ext').map((l) => l.id),
    ['l0-ext']
  );

  // Sans cutoutImageUrl sur l'étage actif → repli sur [l1]
  const cNoCutout = createCampaign({
    levels: [l0, { ...l1, cutoutImageUrl: null }],
  });
  assert.deepEqual(
    resolveLevelStack(cNoCutout, 'l1-etage1').map((l) => l.id),
    ['l1-etage1']
  );

  // Grilles incompatibles : chaque critère géométrique bloque l'empilement
  assert.equal(areLevelsStackCompatible(l1, l0), true);
  assert.equal(areLevelsStackCompatible({ ...l1, pxPerCell: 70 }, l0), false);
  assert.equal(areLevelsStackCompatible({ ...l1, widthCells: 12 }, l0), false);
  assert.equal(areLevelsStackCompatible({ ...l1, heightCells: 9 }, l0), false);
  assert.equal(
    areLevelsStackCompatible({ ...l1, grid: { ...l1.grid, offsetX: 12 } }, l0),
    false
  );
  assert.equal(
    areLevelsStackCompatible({ ...l1, grid: { ...l1.grid, type: 'hex' } }, l0),
    false
  );
  const cMismatch = createCampaign({ levels: [l0, { ...l1, widthCells: 12 }] });
  assert.deepEqual(
    resolveLevelStack(cMismatch, 'l1-etage1').map((l) => l.id),
    ['l1-etage1'],
    'une grille incompatible ne s’empile jamais silencieusement'
  );

  // Cycle non validé en entrée → termine sans boucle infinie
  const cCycle = createCampaign({
    levels: [
      { ...l0, cutoutImageUrl: 'l0-cut.webp', stackOverLevelId: l1.id },
      { ...l1, stackOverLevelId: l0.id },
    ],
  });
  const stackCycle = resolveLevelStack(cCycle, 'l1-etage1');
  assert.equal(stackCycle.length, 2);
});

// ── 3. Store : variantes, suppression, remplacement et portée D6-B ───────────────────────────

test('Lot 2 store : setLevelVariant projette cutoutImageUrl, removeLevel nettoie stackOverLevelId, replaceLevelMap réinitialise', () => {
  store.setSessionId(`test-stack-store-${Date.now()}`);
  const { l0, l1 } = makeAlignedStack();
  store.loadCampaign(createCampaign({ levels: [l0, l1] }));
  store.selectLevel('l1-etage1');

  // Bascule vers Nuit → projette la découpe Nuit ; idempotent
  assert.equal(store.setLevelVariant('l1-etage1', 'night'), true);
  assert.equal(store.getActiveLevel()?.cutoutImageUrl, 'maps/generated/l1-night-cutout.webp');
  assert.equal(store.setLevelVariant('l1-etage1', 'night'), false);

  // Bascule vers variante sans découpe → cutoutImageUrl devient null
  assert.equal(store.setLevelVariant('l1-etage1', 'no-cutout'), true);
  assert.equal(store.getActiveLevel()?.cutoutImageUrl, null);

  // Retour vers Jour → retrouve la découpe Jour
  assert.equal(store.setLevelVariant('l1-etage1', 'day'), true);
  assert.equal(store.getActiveLevel()?.cutoutImageUrl, 'maps/generated/l1-cutout.webp');

  // replaceLevelMap sans cutoutImageUrl / stackOverLevelId efface les anciens champs d'empilement
  store.replaceLevelMap('l1-etage1', {
    imageUrl: 'maps/generated/nouvelle.webp',
    pxPerCell: 140,
    widthCells: 10,
    heightCells: 8,
    walls: [],
    portals: [],
    lights: [],
  });
  const replaced = store.getCampaign()?.levels.find((l) => l.id === 'l1-etage1');
  assert.equal(replaced?.cutoutImageUrl, undefined);
  assert.equal(replaced?.stackOverLevelId, undefined);

  // removeLevel sur l'étage support retire tout stackOverLevelId orphelin
  const stack2 = makeAlignedStack({ withL2: true });
  store.loadCampaign(createCampaign({ levels: stack2.levels }));
  store.selectLevel('l2-etage2');
  assert.equal(store.removeLevel('l1-etage1'), true);
  const afterRemove = store.getCampaign()?.levels.find((l) => l.id === 'l2-etage2');
  assert.equal(afterRemove?.stackOverLevelId, undefined);
  assert.deepEqual(validateCampaign(/** @type {any} */ (store.getCampaign())), []);
});

test('Lot 2 D6-B store : sélectionner ou déplacer un pion de L0 alors que activeLevelId=L1 calcule sa portée contre les murs de L0, pas L1', () => {
  store.setSessionId(`test-stack-d6b-${Date.now()}`);
  const { l0, l1 } = makeAlignedStack();
  // Sur L1, un mur enferme totalement la case (1, 1) (impossible d'atteindre (2, 1))
  l1.walls = [
    [
      { cellX: 2, cellY: 0 },
      { cellX: 2, cellY: 4 },
    ],
  ];
  // Sur L0, la cour est ouverte vers (2, 1), mais un mur bloque vers le bas (1, 2)
  l0.walls = [
    [
      { cellX: 0, cellY: 2 },
      { cellX: 4, cellY: 2 },
    ],
  ];
  const pjCour = createToken({
    id: 'pj-cour',
    levelId: 'l0-ext',
    cell: { a: 1, b: 1 },
    speedCells: 3,
  });
  store.loadCampaign(createCampaign({ levels: [l0, l1], tokens: [pjCour] }));
  store.selectLevel('l1-etage1');

  // Sélection directe du pion sur L0 sans changer d'étage actif (Règle 4)
  store.setSelection('pj-cour');
  assert.equal(store.getActiveLevel()?.id, 'l1-etage1', 'activeLevelId ne bascule jamais (Règle 4)');
  let reachable = store.getRenderSnapshot().reachableCells;
  assert.ok(
    reachable.has(cellKey({ a: 2, b: 1 })),
    'le mur de L1 en x=2 ne doit PAS bloquer un pion de L0'
  );
  assert.equal(
    reachable.has(cellKey({ a: 1, b: 2 })),
    false,
    'le mur propre de L0 en y=2 DOIT bloquer le pion de L0'
  );

  // Déplacement du pion sur L0 : la portée recalculée continue d'utiliser L0
  store.moveTokenToCell('pj-cour', { a: 2, b: 1 });
  assert.equal(store.getActiveLevel()?.id, 'l1-etage1');
  reachable = store.getRenderSnapshot().reachableCells;
  assert.ok(reachable.has(cellKey({ a: 3, b: 1 })));
  assert.equal(reachable.has(cellKey({ a: 2, b: 2 })), false);
});

// ── 4. Persistance Firestore v3 & résolution d'URLs de packs ─────────────────────────────────

test('Lot 2 Firestore v3 & resoudreUrlsScene : cutoutImageUrl et stackOverLevelId survivent au round-trip et aux URLs relatives', () => {
  const { levels } = makeAlignedStack({ withL2: true });
  const campaign = createCampaign({ levels });
  const snapshot = {
    campaign,
    activeLevelId: 'l2-etage2',
    selectedTokenId: null,
  };
  const split = splitSnapshotForFirestoreV3(snapshot, 'sess-lot2', 1);
  const restored = joinSnapshotFromFirestoreV3(
    split.parent,
    /** @type {any} */ (split.levels),
    /** @type {any} */ (split.tokens),
    split.state
  );
  assert.ok(restored);
  const r1 = restored.campaign.levels.find((/** @type {any} */ l) => l.id === 'l1-etage1');
  const r2 = restored.campaign.levels.find((/** @type {any} */ l) => l.id === 'l2-etage2');
  assert.equal(r1?.cutoutImageUrl, 'maps/generated/l1-cutout.webp');
  assert.equal(r1?.stackOverLevelId, 'l0-ext');
  assert.equal(r2?.cutoutImageUrl, 'maps/generated/l2-cutout.webp');
  assert.equal(r2?.stackOverLevelId, 'l1-etage1');

  // Résolution d'URLs sur pack distant HTTPS et pack LAN relatif
  const sceneRel = createCampaign({
    levels: [
      createLevel({
        id: 'l0',
        imageUrl: 'aaa.webp',
      }),
      createLevel({
        id: 'l1',
        imageUrl: 'bbb.webp',
        cutoutImageUrl: 'bbb-cut.webp',
        stackOverLevelId: 'l0',
        activeVariantId: 'orig',
        variants: [{ id: 'orig', label: 'Orig', imageUrl: 'bbb.webp', cutoutImageUrl: 'bbb-cut.webp' }],
      }),
    ],
  });
  const resolueR2 = structuredClone(sceneRel);
  resoudreUrlsScene(resolueR2, 'https://cartes.exemple.dev/czepeku/scene.scene.json');
  assert.equal(resolueR2.levels[1].cutoutImageUrl, 'https://cartes.exemple.dev/czepeku/bbb-cut.webp');
  assert.equal(
    resolueR2.levels[1].variants?.[0].cutoutImageUrl,
    'https://cartes.exemple.dev/czepeku/bbb-cut.webp'
  );

  const resolueLan = structuredClone(sceneRel);
  resoudreUrlsScene(resolueLan, 'packs/lot_a/scene.scene.json', { relativeToCatalog: true });
  assert.equal(resolueLan.levels[1].cutoutImageUrl, 'packs/lot_a/bbb-cut.webp');
});

// ── 5. BackgroundLayer transparent + masque alpha O(1) ───────────────────────────────────────

test('Lot 2 BackgroundLayer : mode transparent sans fond neutre et hit-test alpha isPointInCutoutImage', () => {
  const fills = /** @type {string[]} */ ([]);
  const drawn = /** @type {any[]} */ ([]);
  const fakeCtx = /** @type {any} */ ({
    save() {},
    restore() {},
    set fillStyle(/** @type {any} */ v) {
      fills.push(String(v));
    },
    fillRect() {},
    drawImage(/** @type {any} */ img) {
      drawn.push(img);
    },
  });

  const fakeImg = /** @type {any} */ ({ width: 100, height: 80, naturalWidth: 100, naturalHeight: 80 });
  const bg = new BackgroundLayer({ clock: () => 1000 });
  bg.setImage(fakeImg, 'cutout.webp');
  bg.render(fakeCtx, 1400, 1120, { transparent: true });
  assert.equal(fills.length, 0, 'en mode transparent, aucun fond neutre #34383f n’est peint');
  assert.equal(bg.getPaintedImage(), fakeImg);
  assert.equal(bg.getReadyImage(), fakeImg);

  // Masque alpha synthétique 10×8 : opaque uniquement dans le bâtiment x ∈ [3..6], y ∈ [2..5]
  const syntheticCutout = { width: 10, height: 8, naturalWidth: 10, naturalHeight: 8 };
  const alphaFactory = (/** @type {number} */ w, /** @type {number} */ h) => ({
    width: w,
    height: h,
    getContext() {
      return {
        clearRect() {},
        drawImage() {},
        getImageData() {
          const data = new Uint8ClampedArray(w * h * 4);
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const inside = x >= 3 && x <= 6 && y >= 2 && y <= 5;
              data[(y * w + x) * 4 + 3] = inside ? 255 : 0;
            }
          }
          return { data };
        },
      };
    },
  });

  // Carte 1400×1120 (10×8 cases de 140 px) :
  // case (4, 3) → centre (630, 490) → opaque (bâtiment L1)
  assert.equal(
    isPointInCutoutImage(syntheticCutout, { x: 630, y: 490 }, 1400, 1120, { canvasFactory: alphaFactory }),
    true
  );
  // case (1, 1) → centre (210, 210) → transparent (cour L0)
  assert.equal(
    isPointInCutoutImage(syntheticCutout, { x: 210, y: 210 }, 1400, 1120, { canvasFactory: alphaFactory }),
    false
  );
  // hors carte → false
  assert.equal(
    isPointInCutoutImage(syntheticCutout, { x: -10, y: 500 }, 1400, 1120, { canvasFactory: alphaFactory }),
    false
  );
  // computeAlignedImageRect garde un aspect-fit centré
  const aligned = computeAlignedImageRect(syntheticCutout, 1400, 1120);
  assert.deepEqual(aligned, { drawX: 0, drawY: 0, drawWidth: 1400, drawHeight: 1120 });
});

// ── 6. FogLayer : découpe destination-in, absence de bandes hors maskRect et cache ───────────

test('Lot 2 FogLayer : découpe le voile par cutoutImage (destination-in), supprime les bandes d’offset et invalide le cache', () => {
  /** @type {{ op: string, gco?: string, img?: any, args?: number[] }[]} */
  const offOps = [];
  /** @type {{ op: string, args?: any[] }[]} */
  const mainOps = [];

  const createOffscreenCanvas = (/** @type {number} */ w, /** @type {number} */ h) => ({
    width: w,
    height: h,
    getContext() {
      const ctx = {
        globalCompositeOperation: 'source-over',
        fillStyle: '',
        save() {},
        restore() {
          ctx.globalCompositeOperation = 'source-over';
        },
        clearRect() {
          offOps.push({ op: 'clearRect' });
        },
        fillRect(/** @type {number[]} */ ...args) {
          offOps.push({ op: 'fillRect', gco: ctx.globalCompositeOperation, args });
        },
        drawImage(/** @type {any} */ img, /** @type {number[]} */ ...args) {
          offOps.push({ op: 'drawImage', gco: ctx.globalCompositeOperation, img, args });
        },
        beginPath() {},
        moveTo() {},
        lineTo() {},
        closePath() {},
        fill() {},
      };
      return ctx;
    },
  });

  const mainCtx = /** @type {any} */ ({
    save() {},
    restore() {},
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    fillRect(/** @type {number[]} */ ...args) {
      mainOps.push({ op: 'fillRect', args });
    },
    drawImage(/** @type {any} */ img, /** @type {number[]} */ ...args) {
      mainOps.push({ op: 'drawImage', args: [img, ...args] });
    },
  });

  const level = createLevel({
    id: 'l1-offset',
    widthCells: 10,
    heightCells: 8,
    pxPerCell: 140,
    grid: { type: 'square', offsetX: 20, offsetY: 10, color: '#000', opacity: 0.25, visible: true },
  });
  const grid = gridFor(level);
  const fogLayer = new FogLayer({ createOffscreenCanvas });

  const cutoutA = { width: 1420, height: 1130, naturalWidth: 1420, naturalHeight: 1130 };
  const cutoutB = { width: 1420, height: 1130, naturalWidth: 1420, naturalHeight: 1130 };

  // 1er rendu avec cutoutA : doit appliquer destination-in avec cutoutA et NE PAS peindre les bandes d'offset
  fogLayer.render(mainCtx, grid, level, [], { role: 'players', cutoutImage: cutoutA });
  const clipOpA = offOps.find((o) => o.op === 'drawImage' && o.gco === 'destination-in' && o.img === cutoutA);
  assert.ok(clipOpA, 'le brouillard empilé doit être découpé par destination-in avec cutoutImage');
  assert.equal(
    mainOps.filter((o) => o.op === 'fillRect').length,
    0,
    'avec cutoutImage, aucune bande noire ne doit être peinte autour de maskRect'
  );

  // 2e rendu avec le même cutoutA : hit de cache (0 recomposition dans offOps)
  const opsApresA = offOps.length;
  fogLayer.render(mainCtx, grid, level, [], { role: 'players', cutoutImage: cutoutA });
  assert.equal(offOps.length, opsApresA, 'même cutoutImage → cache de composition réutilisé');

  // 3e rendu avec un autre cutoutB (ex. changement de variante) : cache invalidé et recomposé
  fogLayer.render(mainCtx, grid, level, [], { role: 'players', cutoutImage: cutoutB });
  const clipOpB = offOps.find((o) => o.op === 'drawImage' && o.gco === 'destination-in' && o.img === cutoutB);
  assert.ok(clipOpB, 'un changement de cutoutImage doit invalider le cache et recouper le brouillard');

  // 4e rendu sans cutoutImage (mode plein cadre) : les bandes d'offset reviennent
  mainOps.length = 0;
  fogLayer.render(mainCtx, grid, level, [], { role: 'players', cutoutImage: null });
  assert.ok(
    mainOps.filter((o) => o.op === 'fillRect').length > 0,
    'sans cutoutImage, les bandes d’offset hors maskRect restent couvertes'
  );
});

// ── 7. Frise d'initiative avec pile empilée (D6-B) ───────────────────────────────────────────

test('Lot 2 turnOrderForDisplay : PNJ visible sur L0 affiché, PNJ occulté sous L1 remplacé par null (« ? »)', () => {
  const pj = createToken({ id: 'pj', kind: 'pc', levelId: 'l1-etage1', cell: { a: 4, b: 4 } });
  const gobCour = createToken({ id: 'gob-cour', kind: 'npc', levelId: 'l0-ext', cell: { a: 1, b: 1 } });
  const gobSousPlancher = createToken({ id: 'gob-cache', kind: 'npc', levelId: 'l0-ext', cell: { a: 5, b: 4 } });
  const frise = { order: ['pj', 'gob-cour', 'gob-cache'], activeIndex: 1, round: 1 };

  const displayed = turnOrderForDisplay({
    frise,
    tokens: [pj, gobCour, gobSousPlancher],
    displayedLevelId: 'l1-etage1',
    isTokenDisplayed: (token) => token.id === 'gob-cour',
  });
  assert.deepEqual(displayed?.order, ['pj', 'gob-cour', null]);
});

// ── 8. Mécanique commune aux deux vues (`js/app/stackView.js`) ───────────────────────────────

/** @param {Partial<Parameters<typeof createStackView>[0]>} [options] */
function vueDePile(options = {}) {
  const topLightLayer = new LightLayer();
  const topFogLayer = new FogLayer();
  const vue = createStackView({
    canvas: /** @type {any} */ ({ width: 100, height: 100 }),
    topLightLayer,
    topFogLayer,
    imageLayers: [],
    invalidate: () => {},
    ...options,
  });
  return { ...vue, topLightLayer, topFogLayer };
}

test('stackView : une couche par étage inférieur, gardée d’une image à l’autre ; l’étage affiché garde la sienne', () => {
  const vue = vueDePile();
  assert.equal(vue.getLightLayerForFloor('l1', true), vue.topLightLayer);
  assert.equal(vue.getFogLayerForFloor('l1', true), vue.topFogLayer);
  const l0 = vue.getFogLayerForFloor('l0', false);
  assert.notEqual(l0, vue.topFogLayer);
  assert.equal(vue.getFogLayerForFloor('l0', false), l0);
  assert.notEqual(vue.getFogLayerForFloor('l2', false), l0);
  assert.equal(vue.getLightLayerForFloor('l0', false), vue.getLightLayerForFloor('l0', false));
  assert.equal(vue.getCutoutLayer('l1'), vue.getCutoutLayer('l1'));
});

test('stackView : une découpe en échec ou un fond animé replie la pile sur l’étage affiché ; « Charger » la retente', () => {
  const { l1, levels } = makeAlignedStack();
  const campaign = createCampaign({ levels });
  /** @type {string[]} */
  const erreurs = [];
  let oublis = 0;
  const vue = vueDePile({
    imageLayers: [{ clearFailures: () => { oublis += 1; } }],
    onCutoutError: (levelId, url) => erreurs.push(`${levelId} ${url}`),
  });
  const ids = (/** @type {any} */ level) => vue.getEffectiveStack(campaign, level).map((l) => l.id);
  assert.deepEqual(ids(l1), ['l0-ext', 'l1-etage1']);
  assert.deepEqual(ids({ ...l1, videoUrl: 'maps/generated/l1.webm' }), ['l1-etage1']);

  const decoupe = vue.getCutoutLayer('l1-etage1');
  decoupe.currentUrl = l1.cutoutImageUrl ?? null;
  decoupe.status = 'error';
  assert.deepEqual(ids(l1), ['l1-etage1']);
  decoupe.onError(String(l1.cutoutImageUrl), new Error('404'));
  assert.deepEqual(erreurs, ['l1-etage1 maps/generated/l1-cutout.webp']);

  let oubliDecoupe = 0;
  decoupe.clearFailures = () => { oubliDecoupe += 1; };
  vue.clearAllBackgroundFailures();
  assert.deepEqual([oublis, oubliDecoupe], [1, 1]);
});
