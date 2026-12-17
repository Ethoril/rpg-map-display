// @ts-check
// Lot L4 : préparation d'un pack hors dépôt. Fixture dédiée (fixtures/images), jamais maps/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  preparePack,
  opaqueId,
  echellePour,
  nomClair,
  dossierClair,
  classifyPackUvtts,
  isCutoutFileName,
  stripPackAssetPrefix,
  matchSuffixToGroup,
  promoteGroundFloorUnderRoofs,
  mergeRoofVariantsIntoBase,
} from '../scripts/prepare-pack.mjs';
import { validateCampaign } from '../js/core/schema.js';
import { validateCatalog } from '../js/import/catalog.js';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE = path.join(racine, 'fixtures', 'images', 'seconde-image.webp'); // 1400×1120

/** @returns {{ source: string, output: string }} */
function dossiers() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-'));
  const source = path.join(base, 'source');
  fs.mkdirSync(path.join(source, 'Combat_Arenas'), { recursive: true });
  fs.copyFileSync(FIXTURE, path.join(source, 'Combat_Arenas', 'RT-Battlemap (1).webp'));
  fs.copyFileSync(FIXTURE, path.join(source, 'RT-Chapel.webp'));
  return { source, output: path.join(base, 'sortie') };
}

test('échelle : déclarée, exacte, jamais devinée', () => {
  assert.deepEqual(echellePour({ '1400x1120': 140 }, 1400, 1120), { pxPerCell: 140, widthCells: 10, heightCells: 8 });
  assert.deepEqual(echellePour(70, 1400, 1120), { pxPerCell: 70, widthCells: 20, heightCells: 16 });
  assert.ok('refus' in echellePour({ '1920x1080': 60 }, 1400, 1120), 'taille non déclarée');
  assert.ok('refus' in echellePour(80, 1920, 1080), '1080 / 80 = 13,5 : demi-case refusée');
});

test('chemin opaque stable, distinct par pack et par source', () => {
  assert.equal(opaqueId('p', 'a/b.webp'), opaqueId('p', 'a/b.webp'));
  assert.notEqual(opaqueId('p', 'a/b.webp'), opaqueId('q', 'a/b.webp'));
  assert.notEqual(opaqueId('p', 'a/b.webp'), opaqueId('p', 'a/c.webp'));
  assert.match(opaqueId('p', 'x'), /^[0-9a-f]{24}$/);
  assert.equal(nomClair('RT-Battlemap (1)', 'RT-'), 'Battlemap (1)');
  assert.equal(dossierClair('Vaisseau_et_Lieux'), 'Vaisseau et Lieux');
});

test('pack sans échelle pour une taille : refus, rien écrit', async () => {
  const { source, output } = dossiers();
  await assert.rejects(
    preparePack({ id: 'essai', name: 'Essai', source, output, pxPerCell: { '1920x1080': 60 } }),
    /aucune échelle déclarée pour 1400x1120/
  );
  assert.equal(fs.existsSync(output), false);
  await assert.rejects(
    // @ts-expect-error manifeste sans échelle
    preparePack({ id: 'essai', name: 'Essai', source, output }),
    /pxPerCell déclaré obligatoire/
  );
});

test('pack préparé : catalogue clair, fichiers opaques, scène relative, copie à l’identique', async () => {
  const { source, output } = dossiers();
  const manifeste = { id: 'essai', name: 'Essai', source, output, pxPerCell: { '1400x1120': 140 }, retirerPrefixe: 'RT-' };
  const r = await preparePack(manifeste);

  const catalogue = JSON.parse(fs.readFileSync(r.catalogPath, 'utf-8'));
  assert.deepEqual(validateCatalog(catalogue), []);
  const idBattle = opaqueId('essai', 'Combat_Arenas/RT-Battlemap (1).webp');
  const battle = catalogue.maps.find((/** @type {any} */ m) => m.id === idBattle);
  assert.ok(battle, 'entrée au chemin opaque attendu');
  assert.equal(battle.name, 'Battlemap (1)');
  assert.equal(battle.folder, 'Combat Arenas');
  assert.equal(battle.sceneUrl, `${idBattle}.scene.json`);
  assert.equal(battle.thumbUrl, `${idBattle}.thumb.webp`);
  const chapel = catalogue.maps.find((/** @type {any} */ m) => m.name === 'Chapel');
  assert.equal(chapel.folder, undefined, 'racine : aucun dossier');

  // Aucun nom clair dans les fichiers du pack, hors du contenu du catalogue.
  for (const f of fs.readdirSync(output)) assert.doesNotMatch(f, /Battlemap|Chapel|RT-/);

  // Copie à l'identique (≤ 8192 px, déjà en WebP).
  assert.deepEqual(fs.readFileSync(path.join(output, `${idBattle}.webp`)), fs.readFileSync(FIXTURE));
  assert.ok(fs.statSync(path.join(output, `${idBattle}.thumb.webp`)).size > 0);

  const scene = JSON.parse(fs.readFileSync(path.join(output, `${idBattle}.scene.json`), 'utf-8'));
  assert.deepEqual(validateCampaign(scene), []);
  const level = scene.levels[0];
  assert.equal(level.imageUrl, `${idBattle}.webp`, 'chemin relatif à la scène');
  assert.equal(level.pxPerCell, 140);
  assert.equal(level.widthCells, 10);
  assert.equal(level.heightCells, 8);

  // Stabilité : une seconde préparation donne les mêmes chemins, et un intrus n'est pas effacé.
  fs.writeFileSync(path.join(output, 'intrus.txt'), 'x');
  const r2 = await preparePack(manifeste);
  assert.deepEqual(r2.cartes.map((c) => c.id), r.cartes.map((c) => c.id));
  assert.deepEqual(r2.orphelins, ['intrus.txt']);
  assert.ok(fs.existsSync(path.join(output, 'intrus.txt')));
});

// ── J-3 / D3-A : mode uvtt-packs (multi-étages, variantes ZIP, découpes alpha, WebM, liaisons) ──

/**
 * Fabrique une archive ZIP minimale (méthode Store = 0) pour les tests hors dépendance.
 * @param {{ name: string, data: Buffer }[]} entries
 * @returns {Buffer}
 */
function buildMinimalZip(entries) {
  /** @type {Buffer[]} */
  const locals = [];
  /** @type {Buffer[]} */
  const centrals = [];
  let offset = 0;
  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 8); // Store
    local.writeUInt32LE(e.data.length, 18);
    local.writeUInt32LE(e.data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);
    locals.push(local, e.data);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 10); // Store
    central.writeUInt32LE(e.data.length, 20);
    central.writeUInt32LE(e.data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);
    centrals.push(central);
    offset += local.length + e.data.length;
  }
  const cdSize = centrals.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, eocd]);
}

test('J-3 classification UVTT, découpes alpha et appariement de variantes ZIP/WebM', () => {
  const classed = classifyPackUvtts([
    'fortified.uvtt',
    'interior-floor-03-day.uvtt',
    'interior-floor-01-day.uvtt',
    'natural-day.uvtt',
    'original-day.uvtt',
    'interior-floor-02-day.uvtt',
  ]);
  assert.deepEqual(
    classed.primaryFloors.map((f) => f.stem),
    ['original-day', 'interior-floor-01-day', 'interior-floor-02-day', 'interior-floor-03-day']
  );
  assert.deepEqual(
    classed.structuralAlternates.map((a) => a.stem),
    ['fortified', 'natural-day']
  );

  assert.equal(isCutoutFileName('GL_HeartOfTheVillage_Interior_Floor_01_Day_Tile.png'), true);
  assert.equal(isCutoutFileName('GL_Mill_Floor_02_Transparent.png'), true);
  assert.equal(isCutoutFileName('GL_Tower_Upper_No_Bg.png'), true);
  assert.equal(isCutoutFileName('GL_HeartOfTheVillage_Interior_Floor_01_Day.jpeg'), false);

  assert.equal(stripPackAssetPrefix('GL_HeartOfTheVillage_Rain.jpeg', 'heart-of-the-village'), 'rain');
  assert.equal(
    stripPackAssetPrefix('GL_HeartOfTheVillage_Interior_Floor_01_Night.jpeg', 'heart-of-the-village'),
    'interior-floor-01-night'
  );
  const groups = [
    { groupKey: 'original', isDefault: true },
    { groupKey: 'interior-floor-01', isDefault: false },
    { groupKey: 'fortified', isDefault: false },
  ];
  assert.deepEqual(matchSuffixToGroup('rain', groups), { groupKey: 'original', variantKey: 'rain' });
  assert.deepEqual(matchSuffixToGroup('interior-floor-01-night', groups), {
    groupKey: 'interior-floor-01',
    variantKey: 'night',
  });
  assert.deepEqual(matchSuffixToGroup('fortified', groups), { groupKey: 'fortified', variantKey: 'fortified' });
});

test('ordre Czepeku (15/12) : le RDC aligné devient la base, rien deviné si la géométrie diffère', () => {
  const floors = [
    { file: 'original-day.uvtt', stem: 'original-day', groupKey: 'original', rank: 0 },
    { file: 'interior-floor-01-day.uvtt', stem: 'interior-floor-01-day', groupKey: 'interior-floor-01', rank: 1 },
    { file: 'interior-floor-02-day.uvtt', stem: 'interior-floor-02-day', groupKey: 'interior-floor-02', rank: 2 },
  ];
  const res = { sizeX: 33, sizeY: 46, originX: 0, originY: 0, ppg: 140 };
  const promu = promoteGroundFloorUnderRoofs(floors, () => res);
  assert.equal(promu.roof?.groupKey, 'original');
  assert.deepEqual(promu.floors.map((f) => [f.groupKey, f.rank]), [['interior-floor-01', 0], ['interior-floor-02', 2]]);

  for (const k of /** @type {const} */ (['sizeX', 'sizeY', 'originX', 'originY', 'ppg'])) {
    const autre = promoteGroundFloorUnderRoofs(floors, (file) =>
      file.startsWith('interior-floor-01') ? { ...res, [k]: res[k] + 1 } : res
    );
    assert.equal(autre.roof, null, `géométrie différente (${k}) : ordre inchangé`);
    assert.equal(autre.floors, floors);
  }
  assert.equal(promoteGroundFloorUnderRoofs(floors, () => null).roof, null, 'géométrie illisible : ordre inchangé');
  assert.equal(promoteGroundFloorUnderRoofs(floors.slice(1), () => res).roof, null, 'sans vue toits : ordre inchangé');

  /** @type {any} */
  const base = { id: 'f1', imageUrl: 'a.webp', videoUrl: null, variants: [{ id: 'f1', label: 'O', imageUrl: 'a.webp', videoUrl: null }, { id: 'night', label: 'N', imageUrl: 'b.webp', videoUrl: null }], activeVariantId: 'f1' };
  /** @type {any} */
  const toit = { id: 'o', imageUrl: 'c.webp', videoUrl: null, variants: [{ id: 'o', label: 'O', imageUrl: 'c.webp', videoUrl: null, cutoutImageUrl: 'x.webp' }, { id: 'night', label: 'N', imageUrl: 'd.webp', videoUrl: null }] };
  mergeRoofVariantsIntoBase(base, toit);
  assert.deepEqual(base.variants.map((/** @type {any} */ v) => v.id), ['f1', 'night', 'toits-o', 'toits-night']);
  assert.equal(base.variants[2].cutoutImageUrl, undefined);
  assert.equal(base.activeVariantId, 'f1');

  // J-11 : un habillage fixe gagne sa version intérieurs ouverts ; le moment et la vidéo, non.
  /** @type {any} */
  const rdc = { id: 'r', imageUrl: 'r.webp', videoUrl: null, variants: [{ id: 'r', label: 'R', imageUrl: 'r.webp', videoUrl: null, moment: 'day' }], activeVariantId: 'r' };
  /** @type {any} */
  const vue = {
    id: 'o', imageUrl: 'o.webp', videoUrl: null,
    variants: [
      { id: 'o', label: 'O', imageUrl: 'o.webp', videoUrl: null, moment: 'day' },
      { id: 'dark', label: 'Dark', imageUrl: 'dk.webp', videoUrl: null },
      { id: 'winter', label: 'Winter', imageUrl: 'w.webp', videoUrl: null },
      { id: 'day-webm', label: 'Day (animé)', imageUrl: 'o.webp', videoUrl: 'o.webm', moment: 'day' },
    ],
  };
  const avertissements = mergeRoofVariantsIntoBase(rdc, vue, new Map([['day', 'tj.webp'], ['night', 'tn.webp'], ['dark', 'td.webp']]));
  assert.deepEqual(avertissements, []);
  assert.deepEqual(
    rdc.variants.map((/** @type {any} */ v) => [v.id, v.label, v.overlayImageUrl ?? null, v.overlayNightImageUrl ?? null]),
    [
      ['r', 'R', null, null],
      ['dark', 'Dark', 'td.webp', null],
      ['winter', 'Winter', 'tj.webp', 'tn.webp'],
      ['toits-o', 'O — toits fermés', null, null],
      ['toits-dark', 'Dark — toits fermés', null, null],
      ['toits-winter', 'Winter — toits fermés', null, null],
      ['toits-day-webm', 'Day (animé) — toits fermés', null, null],
    ]
  );
  // J-13 : le toit de chaque variante de la base. Jour (moment day) → vue toits du jour ;
  // habillages ouverts et fermés → leur propre image ; l'animé des toits garde son poster.
  assert.deepEqual(
    rdc.variants.map((/** @type {any} */ v) => [v.id, v.roofImageUrl ?? null]),
    [
      ['r', 'o.webp'],
      ['dark', 'dk.webp'],
      ['winter', 'w.webp'],
      ['toits-o', 'o.webp'],
      ['toits-dark', 'dk.webp'],
      ['toits-winter', 'w.webp'],
      ['toits-day-webm', 'o.webp'],
    ]
  );
  const ouvert = rdc.variants.find((/** @type {any} */ v) => v.id === 'winter');
  assert.equal(ouvert.imageUrl, 'w.webp', 'la version ouverte garde l’image de l’habillage');
  assert.equal(ouvert.moment, undefined, 'un habillage reste sans moment (J-10)');

  // Sans découpe de jour : rien deviné, pas de version ouverte, et c'est dit.
  /** @type {any} */
  const rdc2 = { id: 'r', imageUrl: 'r.webp', videoUrl: null };
  const avert2 = mergeRoofVariantsIntoBase(rdc2, vue, new Map());
  assert.equal(rdc2.variants.some((/** @type {any} */ v) => v.overlayImageUrl), false);
  assert.equal(avert2.length, 2, 'dark et winter signalés');
});

test('J-3 mode uvtt-packs : multi-étages, variantes ZIP, découpes hors variantes plein cadre, WebM et liaisons préservées', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-uvtt-'));
  const source = path.join(base, 'source');
  const packDir = path.join(source, 'demo-village');
  const linksDir = path.join(base, '_links');
  const output = path.join(base, 'dist');
  fs.mkdirSync(packDir, { recursive: true });
  fs.mkdirSync(linksDir, { recursive: true });

  const imgBuf = fs.readFileSync(FIXTURE);
  const imgB64 = imgBuf.toString('base64');
  /** @param {{ walls?: any[], lights?: any[] }} [extra] */
  const makeUvtt = (extra = {}) =>
    JSON.stringify({
      format: 0.3,
      resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: 10, y: 8 }, pixels_per_grid: 140 },
      line_of_sight: extra.walls ?? [[{ x: 1, y: 1 }, { x: 4, y: 1 }]],
      portals: [],
      lights: extra.lights ?? [],
      environment: { baked_lighting: false, ambient_light: '00000000' },
      image: imgB64,
    });

  fs.writeFileSync(path.join(packDir, 'original-day.uvtt'), makeUvtt());
  fs.writeFileSync(path.join(packDir, 'interior-floor-01-day.uvtt'), makeUvtt());
  fs.writeFileSync(path.join(packDir, 'interior-floor-02-day.uvtt'), makeUvtt());
  fs.writeFileSync(path.join(packDir, 'interior-floor-03-day.uvtt'), makeUvtt());
  fs.writeFileSync(path.join(packDir, 'basement-day.uvtt'), makeUvtt());
  fs.writeFileSync(path.join(packDir, 'fortified.uvtt'), makeUvtt());
  fs.copyFileSync(
    path.join(racine, 'fixtures', 'videos', 'diag-court.webm'),
    path.join(packDir, 'original-day-HD.webm')
  );
  fs.copyFileSync(
    path.join(racine, 'fixtures', 'videos', 'diag-court.webm'),
    path.join(packDir, 'interior-floor-01-day-HD.webm')
  );
  fs.writeFileSync(
    path.join(packDir, 'Demo_Village_10x8_Gridless.zip'),
    buildMinimalZip([
      { name: 'GL_DemoVillage_Original_Day.webp', data: imgBuf },
      { name: 'GL_DemoVillage_Original_Night.webp', data: imgBuf },
      { name: 'GL_DemoVillage_Rain.webp', data: imgBuf },
      { name: 'GL_DemoVillage_Dark.webp', data: imgBuf },
      { name: 'GL_DemoVillage_Interior_Floor_01_Night_Tile.png', data: imgBuf },
      { name: 'GL_DemoVillage_Interior_Floor_01_Dark_Tile.png', data: imgBuf },
      { name: 'GL_DemoVillage_Interior_Floor_01_Day_Tile.png', data: imgBuf },
      { name: 'GL_DemoVillage_Interior_Floor_01_Night.webp', data: imgBuf },
      { name: 'GL_DemoVillage_Interior_Floor_02_Day_Tile.png', data: imgBuf },
      { name: 'GL_DemoVillage_Interior_Floor_03_Day_Tile.png', data: imgBuf },
      { name: 'GL_DemoVillage_Basement_Day_Tile.png', data: imgBuf },
    ])
  );
  fs.writeFileSync(
    path.join(linksDir, 'demo-village.links.json'),
    JSON.stringify([
      {
        id: 'escalier-1',
        kind: 'stairs',
        label: 'Auberge',
        a: { levelId: 'basement-day', at: { cellX: 2, cellY: 2 } },
        b: { levelId: 'interior-floor-01-day', at: { cellX: 2, cellY: 2 } },
        bidirectional: true,
        gmOnly: false,
      },
    ])
  );

  const r = await preparePack({
    id: 'demo-czepeku',
    name: 'Démo Czepeku',
    mode: 'uvtt-packs',
    source,
    output,
    quality: 80,
    ambianceDepuisImage: true,
    linksDir,
  });

  const catalog = JSON.parse(fs.readFileSync(r.catalogPath, 'utf-8'));
  assert.deepEqual(validateCatalog(catalog), []);
  assert.equal(catalog.relativeToCatalog, true);
  assert.equal(catalog.maps.length, 2, 'scène principale multi-étages + scène structurelle fortified');

  const principale = catalog.maps.find((/** @type {any} */ m) => m.name === 'Demo Village');
  assert.ok(principale);
  assert.equal(principale.levelCount, 4, 'sous-sol, RDC, étages 2 et 3 — la vue toits n’est plus un étage');
  assert.equal(principale.features.animated, true);
  assert.equal(principale.levels.length, 4);

  // Aucun nom clair dans les fichiers générés (I-5)
  for (const f of fs.readdirSync(output)) {
    assert.doesNotMatch(f, /Demo|Village|Rain|Night|Fortified|Tile/i);
  }

  const scene = JSON.parse(fs.readFileSync(path.join(output, principale.sceneUrl), 'utf-8'));
  assert.deepEqual(validateCampaign(scene), []);
  assert.equal(scene.links.length, 1, 'les liaisons manuelles survivent à la préparation');

  // Arbitrage du 15/12/2026 : `interior-floor-01` aligné sur `original` = vrai rez-de-chaussée ;
  // la vue toits n'est plus un étage mais des variantes visuelles de la base.
  assert.equal(scene.levels.find((/** @type {any} */ l) => l.id === 'original-day'), undefined, 'la vue toits n’est pas un étage');
  assert.deepEqual(
    scene.levels.map((/** @type {any} */ l) => l.id),
    ['basement-day', 'interior-floor-01-day', 'interior-floor-02-day', 'interior-floor-03-day']
  );
  const rdc = scene.levels.find((/** @type {any} */ l) => l.id === 'interior-floor-01-day');
  assert.ok(rdc);
  assert.equal(rdc.name, 'Rez-de-chaussée');
  assert.equal(rdc.stackOverLevelId, undefined, 'le rez-de-chaussée est la base de la pile');
  assert.equal(rdc.ambient.level, 1, 'ambianceDepuisImage propose Jour sur l’image claire');
  assert.equal(rdc.activeVariantId, 'interior-floor-01-day', 'la base s’ouvre sur sa propre image, toits retirés');
  assert.deepEqual(
    rdc.variants.map((/** @type {any} */ v) => v.id),
    [
      'interior-floor-01-day', 'night', 'day-webm',
      'dark', 'rain',
      'toits-original-day', 'toits-dark', 'toits-night', 'toits-rain', 'toits-day-webm',
    ],
    'variantes propres de la base, habillages intérieurs ouverts (J-11), puis la vue toits fermés'
  );
  // J-11 : l'intérieur posé est la découpe réelle du RDC — propre à l'habillage si elle existe.
  const pluie = rdc.variants.find((/** @type {any} */ v) => v.id === 'rain');
  const sombre = rdc.variants.find((/** @type {any} */ v) => v.id === 'dark');
  assert.equal(pluie.overlayImageUrl, rdc.variants[0].cutoutImageUrl, 'pluie : découpe de jour du RDC');
  assert.equal(pluie.overlayNightImageUrl, rdc.variants[1].cutoutImageUrl, 'pluie : découpe de nuit du RDC');
  assert.notEqual(pluie.overlayImageUrl, pluie.overlayNightImageUrl);
  assert.match(sombre.overlayImageUrl, /^[0-9a-f]{24}.webp$/);
  assert.notEqual(sombre.overlayImageUrl, pluie.overlayImageUrl, 'sombre : son propre intérieur');
  assert.equal(sombre.overlayNightImageUrl, undefined);
  assert.equal(pluie.imageUrl, rdc.variants.find((/** @type {any} */ v) => v.id === 'toits-rain').imageUrl);
  assert.equal(rdc.variants.find((/** @type {any} */ v) => v.id === 'toits-rain').label, 'Rain — toits fermés');
  // J-13 : chaque variante jour / nuit de la base reçoit la vue toits de son moment (animée → animée).
  const toitDe = (/** @type {string} */ id) => rdc.variants.find((/** @type {any} */ v) => v.id === id).roofImageUrl;
  const imageDe = (/** @type {string} */ id) => rdc.variants.find((/** @type {any} */ v) => v.id === id).imageUrl;
  assert.equal(toitDe('interior-floor-01-day'), imageDe('toits-original-day'));
  assert.equal(toitDe('night'), imageDe('toits-night'));
  assert.equal(toitDe('day-webm'), imageDe('toits-day-webm'));
  assert.equal(toitDe('rain'), imageDe('toits-rain'));
  assert.equal(toitDe('toits-rain'), imageDe('toits-rain'));
  assert.notEqual(toitDe('interior-floor-01-day'), toitDe('night'));
  for (const nom of [pluie.overlayImageUrl, pluie.overlayNightImageUrl, sombre.overlayImageUrl]) {
    assert.ok(fs.existsSync(path.join(output, nom)), `découpe ${nom} écrite`);
  }
  assert.equal(rdc.walls.length, 1, 'les murs restent ceux du rez-de-chaussée (variante purement visuelle)');
  // J-9 : moment lu dans le nom (-day, -night), jamais deviné ; la vue toits reste un habillage.
  assert.deepEqual(
    rdc.variants.map((/** @type {any} */ v) => v.moment ?? null),
    ['day', 'night', 'day', null, null, null, null, null, null, null]
  );
  const toitsWebm = rdc.variants.find((/** @type {any} */ v) => v.id === 'toits-day-webm');
  const toitsJour = rdc.variants.find((/** @type {any} */ v) => v.id === 'toits-original-day');
  assert.equal(toitsWebm.imageUrl, toitsJour.imageUrl, 'le WebM des toits réutilise l’image fixe des toits en poster');
  assert.match(toitsWebm.videoUrl, /^[0-9a-f]{24}\.webm$/);
  assert.equal(toitsJour.cutoutImageUrl, undefined, 'une variante toits ne porte aucune découpe');
  assert.match(rdc.variants[0].cutoutImageUrl, /^[0-9a-f]{24}\.webp$/, 'la découpe _Tile.png reste hors des variantes plein cadre');

  const floor2 = scene.levels.find((/** @type {any} */ l) => l.id === 'interior-floor-02-day');
  const floor3 = scene.levels.find((/** @type {any} */ l) => l.id === 'interior-floor-03-day');
  assert.equal(floor2.stackOverLevelId, 'interior-floor-01-day', 'l’étage 2 s’empile sur le rez-de-chaussée');
  assert.equal(floor3.stackOverLevelId, 'interior-floor-02-day', 'l’étage 3 s’empile sur l’étage 2');
  const basementVar = scene.levels.find((/** @type {any} */ l) => l.id === 'basement-day');
  assert.equal(basementVar.variants, undefined, 'un étage à variante unique n’a pas de liste de variantes');
  assert.equal(floor2.cutoutImageUrl, floor2.variants?.[0]?.cutoutImageUrl ?? floor2.cutoutImageUrl);
  assert.match(floor2.cutoutImageUrl, /^[0-9a-f]{24}\.webp$/);

  const basement = scene.levels.find((/** @type {any} */ l) => l.id === 'basement-day');
  assert.ok(basement);
  assert.equal(basement.stackOverLevelId, undefined, 'un sous-sol ne s’empile jamais sur l’extérieur');

  // Garde-fou lumière hors-cadre : refusée par défaut, bornée avec avertissement si explicitement demandé
  const oobDir = path.join(source, 'oob-map');
  fs.mkdirSync(oobDir, { recursive: true });
  fs.writeFileSync(
    path.join(oobDir, 'original-day.uvtt'),
    makeUvtt({
      lights: [{ position: { x: 12.5, y: 2 }, range: 4, intensity: 1, color: 'ffffaa00', shadows: true }],
    })
  );
  await assert.rejects(
    preparePack({
      id: 'demo-oob',
      name: 'OOB',
      mode: 'uvtt-packs',
      source,
      output: path.join(base, 'dist-oob'),
      only: ['oob-map'],
    }),
    /hors limites/
  );
  const rClamped = await preparePack({
    id: 'demo-oob',
    name: 'OOB',
    mode: 'uvtt-packs',
    source,
    output: path.join(base, 'dist-oob'),
    only: ['oob-map'],
    clampOutOfBoundsLights: true,
  });
  assert.ok(rClamped.warnings.some((w) => w.includes('hors-cadre')), 'le bornage est tracé au rapport');
});
