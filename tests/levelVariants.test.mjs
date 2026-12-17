// @ts-check
// Amendement J-1 (15/12/2026) : variantes visuelles à la volée (schéma, store, Firestore v3,
// réducteur réseau `level.variant`, résolution d'URLs de packs, rendu sans flash noir et repli).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCampaign,
  createLevel,
  createToken,
  validateCampaign,
  normalizeLevel,
  ambianceKeyOf,
  planAmbiance,
  overlayImageUrlFor,
  roofImageUrlFor,
  roofMaskUrlFor,
  stackUnderRoofs,
} from '../js/core/schema.js';
import * as store from '../js/state/store.js';
import { applyNetworkEvent } from '../js/app/networkEvents.js';
import {
  splitSnapshotForFirestoreV3,
  planFirestoreV3Write,
  joinSnapshotFromFirestoreV3,
} from '../js/transport/FirebaseTransport.js';
import { resolveCatalogUrls } from '../js/import/catalog.js';
import { resoudreUrlsScene } from '../js/ui/gm/sceneLibrary.js';
import { BackgroundLayer } from '../js/render/layers/background.js';
import { VideoBackdrop } from '../js/render/videoBackdrop.js';

/** @param {Partial<import('../js/core/types.js').Level>} [overrides] */
function makeVariantLevel(overrides = {}) {
  return createLevel({
    id: 'village-ext',
    name: 'Extérieur',
    imageUrl: 'maps/generated/ext-day.webp',
    videoUrl: null,
    widthCells: 12,
    heightCells: 10,
    pxPerCell: 140,
    ambient: { level: 1, baked: false },
    variants: [
      {
        id: 'original-day',
        label: 'Original (Jour)',
        imageUrl: 'maps/generated/ext-day.webp',
        videoUrl: null,
      },
      {
        id: 'night',
        label: 'Nuit',
        imageUrl: 'maps/generated/ext-night.webp',
        videoUrl: null,
      },
      {
        id: 'day-webm',
        label: 'Jour (animé)',
        imageUrl: 'maps/generated/ext-day.webp',
        videoUrl: 'maps/generated/ext-day.webm',
      },
    ],
    activeVariantId: 'original-day',
    ...overrides,
  });
}

// ── 1. Schéma & normalisation ────────────────────────────────────────────────────────────────

test('J-1 schéma : étage sans variants reste valide (100 % rétrocompatible)', () => {
  const c = createCampaign({ levels: [createLevel({ id: 'l1', imageUrl: 'maps/minimal.webp' })] });
  assert.deepEqual(validateCampaign(c), []);
});

test('J-1 schéma : variants valides (fixe, WebM, cutoutImageUrl) et refus des formes invalides', () => {
  const okLevel = makeVariantLevel({
    variants: [
      { id: 'orig', label: 'Original', imageUrl: 'a.webp', videoUrl: null, cutoutImageUrl: 'a-cut.webp' },
      { id: 'anim', label: 'Animé', imageUrl: 'a.webp', videoUrl: 'a.webm' },
    ],
    activeVariantId: 'orig',
    imageUrl: 'a.webp',
  });
  assert.deepEqual(validateCampaign(createCampaign({ levels: [okLevel] })), []);

  // activeVariantId inconnu → refusé
  assert.ok(
    validateCampaign(createCampaign({ levels: [makeVariantLevel({ activeVariantId: 'inexistante' })] })).some((e) =>
      e.includes('activeVariantId')
    )
  );

  // Doublon d'id → refusé
  assert.ok(
    validateCampaign(
      createCampaign({
        levels: [
          makeVariantLevel({
            variants: [
              { id: 'dup', label: 'A', imageUrl: 'a.webp' },
              { id: 'dup', label: 'B', imageUrl: 'b.webp' },
            ],
            activeVariantId: 'dup',
          }),
        ],
      })
    ).some((e) => e.includes('dupliqué'))
  );

  // URL non persistable (data:, blob:, http:) → refusée sur imageUrl, videoUrl, cutoutImageUrl
  for (const mauvaise of ['data:image/png;base64,AA', 'blob:https://x/1', 'http://x.test/a.webp']) {
    assert.ok(
      validateCampaign(
        createCampaign({
          levels: [
            makeVariantLevel({
              variants: [{ id: 'v', label: 'V', imageUrl: mauvaise }],
              activeVariantId: 'v',
            }),
          ],
        })
      ).length > 0,
      `imageUrl ${mauvaise} doit être refusée`
    );
    assert.ok(
      validateCampaign(
        createCampaign({
          levels: [
            makeVariantLevel({
              variants: [{ id: 'v', label: 'V', imageUrl: 'ok.webp', videoUrl: mauvaise }],
              activeVariantId: 'v',
            }),
          ],
        })
      ).length > 0,
      `videoUrl ${mauvaise} doit être refusée`
    );
    assert.ok(
      validateCampaign(
        createCampaign({
          levels: [
            makeVariantLevel({
              variants: [{ id: 'v', label: 'V', imageUrl: 'ok.webp', cutoutImageUrl: mauvaise }],
              activeVariantId: 'v',
            }),
          ],
        })
      ).length > 0,
      `cutoutImageUrl ${mauvaise} doit être refusée`
    );
  }
});

test('J-9 ambiance commune : moment validé, clé d’ambiance, plan appliqué à tous les étages qui l’ont', () => {
  /** @param {string} id @param {string} prefix @param {boolean} [avecNuit] */
  const etage = (id, prefix, avecNuit = true) =>
    makeVariantLevel({
      id,
      imageUrl: `${prefix}-day.webp`,
      variants: [
        { id: `${prefix}-day`, label: 'Jour', imageUrl: `${prefix}-day.webp`, videoUrl: null, moment: 'day' },
        ...(avecNuit ? [{ id: 'night', label: 'Nuit', imageUrl: `${prefix}-night.webp`, videoUrl: null, moment: /** @type {const} */ ('night') }] : []),
        { id: 'day-webm', label: 'Jour (animé)', imageUrl: `${prefix}-day.webp`, videoUrl: `${prefix}-day.webm`, moment: 'day' },
        { id: 'winter', label: 'Hiver', imageUrl: `${prefix}-winter.webp`, videoUrl: null },
      ],
      activeVariantId: `${prefix}-day`,
    });
  const rdc = etage('rdc', 'r');
  const e2 = etage('e2', 'a');
  const e3 = etage('e3', 'b', false);
  const c = createCampaign({ levels: [rdc, e2, e3] });
  assert.deepEqual(validateCampaign(c), []);

  // Champ facultatif : absent = habillage ; une valeur hors jour/nuit est refusée.
  const mauvais = makeVariantLevel({
    variants: [{ id: 'x', label: 'X', imageUrl: 'maps/generated/ext-day.webp', videoUrl: null, moment: /** @type {any} */ ('midi') }],
    activeVariantId: 'x',
  });
  assert.ok(validateCampaign(createCampaign({ levels: [mauvais] })).some((e) => e.includes('moment')));

  assert.equal(ambianceKeyOf(rdc.variants?.[0]), 'day');
  assert.equal(ambianceKeyOf(rdc.variants?.[2]), 'day-anim', 'une variante animée a sa propre ambiance');
  assert.equal(ambianceKeyOf(rdc.variants?.[3]), null, 'un habillage n’a pas d’ambiance');

  // Nuit : RDC et étage 2 basculent ; l'étage 3 qui n'a pas de nuit garde la sienne.
  assert.deepEqual(planAmbiance(c, 'night'), [
    { levelId: 'rdc', variantId: 'night' },
    { levelId: 'e2', variantId: 'night' },
  ]);
  // Jour : rien à faire là où le jour est déjà actif ; un habillage est remplacé (règle provisoire).
  c.levels[1].activeVariantId = 'winter';
  assert.deepEqual(planAmbiance(c, 'day'), [{ levelId: 'e2', variantId: 'a-day' }]);
  assert.deepEqual(planAmbiance(c, 'night-anim'), [], 'ambiance absente partout : aucun changement');
});

test('J-11 superposition : champs validés, intérieur de nuit si l’ambiance des autres étages est la nuit', () => {
  const rdc = makeVariantLevel({
    id: 'rdc',
    imageUrl: 'r-day.webp',
    variants: [
      { id: 'r-day', label: 'Jour', imageUrl: 'r-day.webp', videoUrl: null, moment: 'day' },
      { id: 'hiver', label: 'Hiver', imageUrl: 'h.webp', videoUrl: null, overlayImageUrl: 'int-j.webp', overlayNightImageUrl: 'int-n.webp' },
      { id: 'sombre', label: 'Sombre', imageUrl: 's.webp', videoUrl: null, overlayImageUrl: 'int-s.webp' },
    ],
    activeVariantId: 'hiver',
  });
  const etage = makeVariantLevel({
    id: 'e2',
    imageUrl: 'e-day.webp',
    variants: [
      { id: 'e-day', label: 'Jour', imageUrl: 'e-day.webp', videoUrl: null, moment: 'day' },
      { id: 'night', label: 'Nuit', imageUrl: 'e-night.webp', videoUrl: null, moment: 'night' },
    ],
    activeVariantId: 'e-day',
  });
  const c = createCampaign({ levels: [rdc, etage] });
  assert.deepEqual(validateCampaign(c), []);
  assert.equal(overlayImageUrlFor(rdc, c), 'int-j.webp', 'ambiance de jour ailleurs : intérieur de jour');
  etage.activeVariantId = 'night';
  assert.equal(overlayImageUrlFor(rdc, c), 'int-n.webp', 'ambiance de nuit ailleurs : intérieur de nuit');
  rdc.activeVariantId = 'sombre';
  assert.equal(overlayImageUrlFor(rdc, c), 'int-s.webp', 'intérieur propre à l’habillage, quelle que soit l’ambiance');
  rdc.activeVariantId = 'r-day';
  assert.equal(overlayImageUrlFor(rdc, c), null, 'variante sans superposition');
  rdc.activeVariantId = 'hiver';
  assert.equal(overlayImageUrlFor(rdc, createCampaign({ levels: [rdc] })), 'int-j.webp', 'étage seul : jour');

  const mauvais = makeVariantLevel({
    variants: [{ id: 'x', label: 'X', imageUrl: 'maps/generated/ext-day.webp', videoUrl: null, overlayImageUrl: 'data:image/png;base64,AA' }],
    activeVariantId: 'x',
  });
  assert.ok(validateCampaign(createCampaign({ levels: [mauvais] })).some((e) => e.includes('overlayImageUrl')));
});

test('J-13 toits : champ validé, toit de la variante active, emprise de la découpe, pile réduite', () => {
  const rdc = makeVariantLevel({
    id: 'rdc',
    imageUrl: 'r-day.webp',
    variants: [
      { id: 'r-day', label: 'Jour', imageUrl: 'r-day.webp', videoUrl: null, moment: 'day', cutoutImageUrl: 'tile-j.webp', roofImageUrl: 'toits-j.webp' },
      { id: 'hiver', label: 'Hiver', imageUrl: 'hiver.webp', videoUrl: null, roofImageUrl: 'hiver.webp' },
      { id: 'sans', label: 'Sans toit', imageUrl: 's.webp', videoUrl: null },
    ],
    activeVariantId: 'r-day',
  });
  assert.deepEqual(validateCampaign(createCampaign({ levels: [rdc] })), []);
  assert.equal(roofImageUrlFor(rdc), 'toits-j.webp');
  rdc.activeVariantId = 'hiver';
  assert.equal(roofImageUrlFor(rdc), 'hiver.webp', 'le toit suit l’habillage');
  assert.equal(roofMaskUrlFor(rdc), 'tile-j.webp', 'emprise : la découpe déclarée, quel que soit l’habillage');
  rdc.activeVariantId = 'sans';
  assert.equal(roofImageUrlFor(rdc), null, 'sans champ : pas de toits, rien deviné');
  assert.equal(roofImageUrlFor(null), null);
  assert.deepEqual(stackUnderRoofs(['b', 'e2', 'e3']), ['b', 'e3'], 'les étages intermédiaires passent sous les toits');
  assert.deepEqual(stackUnderRoofs(['b', 'e2']), ['b', 'e2']);
  assert.deepEqual(stackUnderRoofs(['b']), ['b']);
  const mauvais = makeVariantLevel({
    variants: [{ id: 'x', label: 'X', imageUrl: 'maps/generated/ext-day.webp', videoUrl: null, roofImageUrl: 'javascript:alert(1)' }],
    activeVariantId: 'x',
  });
  assert.ok(validateCampaign(createCampaign({ levels: [mauvais] })).some((e) => e.includes('roofImageUrl')));
});

test('J-1 normalizeLevel : déduit activeVariantId si absent, sans masquer une valeur explicite invalide', () => {
  const sansActif = makeVariantLevel({ activeVariantId: undefined });
  normalizeLevel(sansActif);
  assert.equal(sansActif.activeVariantId, 'original-day');

  const invalide = makeVariantLevel({ activeVariantId: 'introuvable' });
  normalizeLevel(invalide);
  assert.equal(invalide.activeVariantId, 'introuvable', 'une valeur explicite invalide reste visible pour validateCampaign');
});

// ── 2. Store : visuel pur, idempotence, préservation intégrale ───────────────────────────────

test('J-1 store.setLevelVariant : bascule fixe ↔ WebM, idempotent, préserve pions/fog/vision/ambient/murs', () => {
  store.setSessionId(`test-variants-${Date.now()}`);
  const level = makeVariantLevel({
    walls: [[{ cellX: 1, cellY: 1 }, { cellX: 4, cellY: 1 }]],
    portals: [{ id: 'p1', a: { cellX: 2, cellY: 1 }, b: { cellX: 3, cellY: 1 }, state: 'open', freestanding: false }],
    lights: [{ id: 'l1', at: { cellX: 3, cellY: 3 }, range: 5, intensity: 0.8, color: '#ffaa00', shadows: true, on: true }],
    ambient: { level: 0, baked: false },
  });
  const token = createToken({ id: 'hero', levelId: level.id, cell: { a: 4, b: 5 }, hp: { current: 11, max: 15 } });
  store.loadCampaign(createCampaign({ levels: [level], tokens: [token] }));
  store.setSessionFog(level.id, 'FAKE_FOG_PNG');
  store.setSessionVision(level.id, 'FAKE_VISION_PNG');

  let notifications = 0;
  const unsub = store.subscribe(() => {
    notifications++;
  });
  try {
    // 1. Bascule fixe → Nuit
    assert.equal(store.setLevelVariant(level.id, 'night'), true);
    assert.equal(notifications, 1);
    let actif = store.getActiveLevel();
    assert.equal(actif?.activeVariantId, 'night');
    assert.equal(actif?.imageUrl, 'maps/generated/ext-night.webp');
    assert.equal(actif?.videoUrl, null);

    // 2. Idempotence : même variante → false, 0 notification
    assert.equal(store.setLevelVariant(level.id, 'night'), false);
    assert.equal(notifications, 1);

    // 3. Bascule fixe → WebM
    assert.equal(store.setLevelVariant(level.id, 'day-webm'), true);
    actif = store.getActiveLevel();
    assert.equal(actif?.activeVariantId, 'day-webm');
    assert.equal(actif?.imageUrl, 'maps/generated/ext-day.webp');
    assert.equal(actif?.videoUrl, 'maps/generated/ext-day.webm');

    // 4. Retour à la variante d'origine
    assert.equal(store.setLevelVariant(level.id, 'original-day'), true);
    actif = store.getActiveLevel();
    assert.equal(actif?.activeVariantId, 'original-day');
    assert.equal(actif?.imageUrl, 'maps/generated/ext-day.webp');
    assert.equal(actif?.videoUrl, null);

    // 5. Préservation stricte : ambient (0!), murs, portes, lumières, pions, fog, vision intacts
    assert.deepEqual(actif?.ambient, { level: 0, baked: false }, 'ambient ne doit JAMAIS changer en V1');
    assert.equal(actif?.walls.length, 1);
    assert.equal(actif?.portals[0].state, 'open');
    assert.equal(actif?.lights[0].on, true);
    assert.deepEqual(store.getCampaign()?.tokens[0].cell, { a: 4, b: 5 });
    assert.equal(store.getSessionFog(level.id), 'FAKE_FOG_PNG');
    assert.equal(store.getSessionVision(level.id), 'FAKE_VISION_PNG');

    // 6. Refus bruyant sur variante ou étage inconnu, sans corrompre le store
    assert.throws(() => store.setLevelVariant(level.id, 'fantome'), /Variante inconnue/);
    assert.throws(() => store.setLevelVariant('etage-absent', 'night'), /Étage inconnu/);
    assert.equal(store.getActiveLevel()?.activeVariantId, 'original-day');
  } finally {
    unsub();
  }
});

test('J-1 replaceLevelMap nettoie les anciennes variantes si le patch n’en fournit pas', () => {
  const level = makeVariantLevel();
  store.loadCampaign(createCampaign({ levels: [level] }));
  store.replaceLevelMap(level.id, { imageUrl: 'maps/nouvelle.webp', widthCells: 8, heightCells: 8, pxPerCell: 100 });
  const actif = store.getActiveLevel();
  assert.equal(actif?.variants, undefined);
  assert.equal(actif?.activeVariantId, undefined);
});

// ── 3. Réducteur réseau `level.variant` ──────────────────────────────────────────────────────

test('J-1 networkEvents : level.variant applique, est idempotent et refuse proprement les payloads invalides', () => {
  const level = makeVariantLevel();
  store.loadCampaign(createCampaign({ levels: [level] }));

  assert.equal(
    applyNetworkEvent({
      type: 'level.variant',
      payload: { levelId: level.id, variantId: 'day-webm' },
      at: Date.now(),
      by: 'gm',
    }),
    true
  );
  assert.equal(store.getActiveLevel()?.activeVariantId, 'day-webm');
  assert.equal(store.getActiveLevel()?.videoUrl, 'maps/generated/ext-day.webm');

  // Rejeu idempotent → false
  assert.equal(
    applyNetworkEvent({
      type: 'level.variant',
      payload: { levelId: level.id, variantId: 'day-webm' },
      at: Date.now(),
      by: 'gm',
    }),
    false
  );

  // Payloads invalides journalisés et ignorés, état préservé
  const origError = console.error;
  /** @type {string[]} */
  const erreurs = [];
  console.error = (...args) => erreurs.push(args.join(' '));
  try {
    assert.equal(applyNetworkEvent({ type: 'level.variant', payload: { levelId: level.id }, at: 1, by: 'gm' }), false);
    assert.equal(
      applyNetworkEvent({ type: 'level.variant', payload: { levelId: 'inconnu', variantId: 'night' }, at: 1, by: 'gm' }),
      false
    );
    assert.equal(
      applyNetworkEvent({ type: 'level.variant', payload: { levelId: level.id, variantId: 'inconnue' }, at: 1, by: 'gm' }),
      false
    );
  } finally {
    console.error = origError;
  }
  assert.equal(erreurs.length, 3);
  assert.equal(store.getActiveLevel()?.activeVariantId, 'day-webm');
});

// ── 4. Aller-retour Firestore v3 (tablette rejoignant après bascule) ─────────────────────────

test('J-1 Firestore v3 : variants et activeVariantId survivent au split/join et ne réécrivent que l’étage touché', () => {
  const lvl1 = makeVariantLevel({ id: 'ext' });
  const lvl2 = createLevel({ id: 'etage-1', name: 'Étage 1', order: 1, imageUrl: 'e1.webp' });
  const camp1 = createCampaign({ levels: [lvl1, lvl2] });
  const snap1 = { campaign: camp1, activeLevelId: 'ext', selectedTokenId: null };

  const v3_1 = splitSnapshotForFirestoreV3(snap1, 'sess-j1', 1);
  const plan1 = planFirestoreV3Write(null, v3_1);
  assert.equal(plan1.levels.length, 2);

  // Bascule de variante sur lvl1 uniquement
  store.loadCampaign(camp1);
  store.setLevelVariant('ext', 'day-webm');
  const snap2 = { campaign: store.getCampaign(), activeLevelId: 'ext', selectedTokenId: null };
  const v3_2 = splitSnapshotForFirestoreV3(snap2, 'sess-j1', 2);
  const plan2 = planFirestoreV3Write(plan1.parent, v3_2);

  // Seul l'étage `ext` doit être réécrit dans Firestore v3 !
  assert.deepEqual(
    plan2.levels.map((l) => l.id),
    ['ext']
  );

  // Une tablette qui rejoint relit `ext` à la révision 2 et `etage-1` à la révision 1.
  const mergedLevels = [
    plan2.levels[0],
    plan1.levels.find((l) => l.id === 'etage-1'),
  ].filter(Boolean);
  const joined = joinSnapshotFromFirestoreV3(plan2.parent, /** @type {any} */ (mergedLevels), [], v3_2.state);
  const extRelu = joined.campaign.levels.find((/** @type {any} */ l) => l.id === 'ext');
  assert.equal(extRelu.activeVariantId, 'day-webm');
  assert.equal(extRelu.imageUrl, 'maps/generated/ext-day.webp');
  assert.equal(extRelu.videoUrl, 'maps/generated/ext-day.webm');
  assert.equal(extRelu.variants.length, 3);
});

// ── 5. Résolution d'URLs de variantes (pack HTTPS R2 + pack autonome relatif D4-A) ───────────

test('J-1 resoudreUrlsScene : résout variants[].imageUrl, videoUrl et cutoutImageUrl (HTTPS et relatif autonome)', () => {
  const sceneHttps = {
    levels: [
      {
        imageUrl: 'aaa.webp',
        videoUrl: null,
        variants: [
          {
            id: 'orig',
            label: 'Original',
            imageUrl: 'aaa.webp',
            videoUrl: null,
            cutoutImageUrl: 'cut.webp',
            overlayImageUrl: 'int-jour.webp',
            overlayNightImageUrl: 'int-nuit.webp',
          },
          { id: 'anim', label: 'Animé', imageUrl: 'bbb.webp', videoUrl: 'bbb.webm' },
        ],
      },
    ],
  };
  resoudreUrlsScene(sceneHttps, 'https://cartes.ethoril.party/p1/s1.scene.json');
  assert.equal(sceneHttps.levels[0].imageUrl, 'https://cartes.ethoril.party/p1/aaa.webp');
  assert.equal(sceneHttps.levels[0].variants[0].imageUrl, 'https://cartes.ethoril.party/p1/aaa.webp');
  assert.equal(sceneHttps.levels[0].variants[0].cutoutImageUrl, 'https://cartes.ethoril.party/p1/cut.webp');
  assert.equal(sceneHttps.levels[0].variants[1].videoUrl, 'https://cartes.ethoril.party/p1/bbb.webm');
  assert.equal(sceneHttps.levels[0].variants[0].overlayImageUrl, 'https://cartes.ethoril.party/p1/int-jour.webp');
  assert.equal(sceneHttps.levels[0].variants[0].overlayNightImageUrl, 'https://cartes.ethoril.party/p1/int-nuit.webp');

  // Pack autonome monté localement en LAN (D4-A) : chemins résolus en relatif au site (jamais http://)
  const catRel = resolveCatalogUrls(
    {
      version: 1,
      relativeToCatalog: true,
      maps: [
        {
          id: 'm1',
          name: 'Village',
          sourceUrl: 'aaa.webp',
          sceneUrl: 's1.scene.json',
          imageUrl: 'aaa.webp',
          thumbUrl: 'aaa.thumb.webp',
          levels: [{ levelId: 'l1', name: 'Ext', thumbUrl: 'aaa.thumb.webp', gridType: 'square', source: 'uvtt', updatedAt: 1 }],
          sourceHash: 'sha256-x',
          levelCount: 1,
          features: { walls: 0, portals: 0, lights: 0, bakedLighting: false },
        },
      ],
    },
    'packs/pilote-a/catalog.json'
  );
  assert.equal(catRel.maps[0].sceneUrl, 'packs/pilote-a/s1.scene.json');
  assert.equal(catRel.maps[0].imageUrl, 'packs/pilote-a/aaa.webp');
  assert.equal(catRel.maps[0].levels[0].thumbUrl, 'packs/pilote-a/aaa.thumb.webp');

  const sceneRel = {
    levels: [
      {
        imageUrl: 'aaa.webp',
        videoUrl: null,
        variants: [{ id: 'anim', label: 'Animé', imageUrl: 'bbb.webp', videoUrl: 'bbb.webm' }],
      },
    ],
  };
  resoudreUrlsScene(sceneRel, catRel.maps[0].sceneUrl, { relativeToCatalog: true });
  assert.equal(sceneRel.levels[0].imageUrl, 'packs/pilote-a/aaa.webp');
  assert.equal(sceneRel.levels[0].variants[0].imageUrl, 'packs/pilote-a/bbb.webp');
  assert.equal(sceneRel.levels[0].variants[0].videoUrl, 'packs/pilote-a/bbb.webm');
});

// ── 6. Rendu sans flash noir & repli sur erreur (BackgroundLayer + VideoBackdrop) ────────────

function createMockCtx() {
  /** @type {any[]} */
  const sources = [];
  /** @type {string[]} */
  const texts = [];
  return {
    sources,
    texts,
    filter: 'none',
    fillStyle: '',
    font: '',
    textAlign: '',
    textBaseline: '',
    save() {},
    restore() {},
    fillRect() {},
    fillText(/** @type {string} */ t) {
      texts.push(t);
    },
    drawImage(/** @type {any} */ src) {
      sources.push(src);
    },
  };
}

function createControllableImage() {
  /** @type {() => void} */
  let resDecode = () => {};
  const decodePromise = new Promise((r) => {
    resDecode = () => r(undefined);
  });
  return {
    src: '',
    naturalWidth: 1000,
    naturalHeight: 1000,
    width: 1000,
    height: 1000,
    /** @type {any} */ onload: null,
    /** @type {any} */ onerror: null,
    decode: () => decodePromise,
    resolveDecode: () => resDecode(),
  };
}

const flush = () => new Promise((r) => setTimeout(r, 5));

test('J-1 BackgroundLayer : zéro flash noir en bascule rapide et repli sur l’image précédente en cas d’erreur', async () => {
  /** @type {ReturnType<typeof createControllableImage>[]} */
  const imgs = [];
  /** @type {string[]} */
  const erreurs = [];
  let temps = 10_000;
  const layer = new BackgroundLayer({
    clock: () => temps,
    imageFactory: () => {
      const i = createControllableImage();
      imgs.push(i);
      return /** @type {any} */ (i);
    },
    onError: (url) => erreurs.push(url),
  });

  // 1. Charger variante A (chaude) sur étage `lvl-1`
  const pA = layer.load('/j1-a.webp', { contextKey: 'lvl-1' });
  const imgA = imgs.at(-1);
  assert.ok(imgA);
  imgA.onload();
  await pA;
  const ctx = createMockCtx();
  layer.render(/** @type {any} */ (ctx), 1000, 1000, { role: 'players' });
  imgA.resolveDecode();
  await flush();
  ctx.sources.length = 0;
  layer.render(/** @type {any} */ (ctx), 1000, 1000, { role: 'players' });
  assert.deepEqual(ctx.sources, [imgA], 'A peinte à chaud');

  // 2. Bascule rapide A → B (en chargement) → C (en chargement) : A reste peinte, jamais de flash vide
  void layer.load('/j1-b.webp', { contextKey: 'lvl-1' });
  ctx.sources.length = 0;
  layer.render(/** @type {any} */ (ctx), 1000, 1000, { role: 'players' });
  assert.deepEqual(ctx.sources, [imgA], 'pendant chargement de B, A reste affichée');

  const pC = layer.load('/j1-c-404.webp', { contextKey: 'lvl-1' });
  const imgC = imgs.at(-1);
  assert.ok(imgC);
  ctx.sources.length = 0;
  layer.render(/** @type {any} */ (ctx), 1000, 1000, { role: 'players' });
  assert.deepEqual(ctx.sources, [imgA], 'en bascule rapide A → B → C, A reste retenue');

  // 3. C échoue (404) : pas d'écran noir silencieux, A reste en repli et onError est appelé
  imgC.onerror(new Error('404'));
  await pC;
  assert.equal(layer.status, 'error');
  assert.deepEqual(erreurs, ['/j1-c-404.webp']);
  ctx.sources.length = 0;
  layer.render(/** @type {any} */ (ctx), 1000, 1000, { role: 'players' });
  assert.deepEqual(ctx.sources, [imgA], 'sur erreur de C, A sert de repli (zéro écran noir)');

  // 4. Retour sur A : immédiat depuis le cache, status ready
  await layer.load('/j1-a.webp', { contextKey: 'lvl-1' });
  assert.equal(layer.status, 'ready');

  // 5. Changement d'étage (`lvl-2`) : A de `lvl-1` ne doit PAS fuir derrière `lvl-2`
  void layer.load('/j1-autre-etage.webp', { contextKey: 'lvl-2' });
  ctx.sources.length = 0;
  layer.render(/** @type {any} */ (ctx), 1000, 1000, { role: 'players' });
  assert.deepEqual(ctx.sources, [], 'un autre étage ne conserve jamais l’image du précédent');
});

test('J-1 VideoBackdrop : un événement error tardif après bascule rapide ne corrompt pas la nouvelle variante', async () => {
  /** @type {Record<string, Array<() => void>>} */
  const ecouteurs = {};
  const video = {
    style: /** @type {Record<string, string>} */ ({}),
    readyState: 0,
    src: '',
    duration: 0,
    currentTime: 0,
    paused: false,
    ended: false,
    addEventListener(/** @type {string} */ type, /** @type {() => void} */ fn) {
      (ecouteurs[type] ??= []).push(fn);
    },
    emit(/** @type {string} */ type) {
      for (const fn of ecouteurs[type] ?? []) fn();
    },
    setAttribute() {},
    removeAttribute(/** @type {string} */ k) {
      if (k === 'src') this.src = '';
    },
    load() {},
    play() {
      return Promise.resolve();
    },
  };
  /** @type {string[]} */
  const warnings = [];
  let invalidations = 0;
  let debloquerToken = () => {};
  const backdrop = new VideoBackdrop({
    documentRef: /** @type {any} */ ({ createElement: () => video }),
    invalidate: () => {
      invalidations++;
    },
    onWarning: (m) => warnings.push(m),
    setTimer: () => 1,
    clearTimer: () => {},
    resolveUrl: (url) => {
      if (url === 'https://pack.test/b.webm') {
        return new Promise((resolve) => {
          debloquerToken = () => resolve(`${url}?t=ok`);
        });
      }
      return url;
    },
  });
  backdrop.attach(/** @type {any} */ ({ insertBefore() {}, firstChild: null }), /** @type {any} */ ({}));

  // 1. Flux A actif, puis retour en variante fixe (null) : un `error` ou `loadeddata` tardif ne fait rien
  backdrop.sync({ videoUrl: 'a.webm' });
  backdrop.sync({ videoUrl: null });
  const invAvant = invalidations;
  video.emit('loadeddata');
  assert.equal(invalidations, invAvant, 'un loadeddata tardif après passage en fixe ne réveille pas le rendu');
  video.emit('error');
  assert.deepEqual(warnings, [], 'aucun avertissement fantôme après retour en variante fixe');

  // 2. Bascule rapide A → B (jeton asynchrone en vol) : un `error` tardif d'A n'empoisonne pas B
  backdrop.sync({ videoUrl: 'a.webm' });
  video.readyState = 4;
  assert.equal(backdrop.active, true);
  backdrop.sync({ videoUrl: 'https://pack.test/b.webm' });
  assert.equal(backdrop.active, false, 'tant que le jeton de B est en vol, A ne reste pas active');
  video.emit('error'); // erreur tardive de A
  assert.equal(backdrop.failed, false, 'l’erreur tardive de A ne condamne pas B');
  assert.deepEqual(warnings, []);

  // Le jeton de B arrive enfin et B décode
  debloquerToken?.();
  await flush();
  video.readyState = 4;
  assert.equal(backdrop.active, true);
});
