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
  fs.writeFileSync(path.join(packDir, 'basement-day.uvtt'), makeUvtt());
  fs.writeFileSync(path.join(packDir, 'fortified.uvtt'), makeUvtt());
  fs.copyFileSync(
    path.join(racine, 'fixtures', 'videos', 'diag-court.webm'),
    path.join(packDir, 'original-day-HD.webm')
  );
  fs.writeFileSync(
    path.join(packDir, 'Demo_Village_10x8_Gridless.zip'),
    buildMinimalZip([
      { name: 'GL_DemoVillage_Original_Day.webp', data: imgBuf },
      { name: 'GL_DemoVillage_Original_Night.webp', data: imgBuf },
      { name: 'GL_DemoVillage_Rain.webp', data: imgBuf },
      { name: 'GL_DemoVillage_Interior_Floor_01_Day_Tile.png', data: imgBuf },
      { name: 'GL_DemoVillage_Interior_Floor_01_Night.webp', data: imgBuf },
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
        a: { levelId: 'original-day', at: { cellX: 2, cellY: 2 } },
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
  assert.equal(principale.levelCount, 3);
  assert.equal(principale.features.animated, true);
  assert.equal(principale.levels.length, 3);

  // Aucun nom clair dans les fichiers générés (I-5)
  for (const f of fs.readdirSync(output)) {
    assert.doesNotMatch(f, /Demo|Village|Rain|Night|Fortified|Tile/i);
  }

  const scene = JSON.parse(fs.readFileSync(path.join(output, principale.sceneUrl), 'utf-8'));
  assert.deepEqual(validateCampaign(scene), []);
  assert.equal(scene.links.length, 1, 'les liaisons manuelles survivent à la préparation');

  const ext = scene.levels.find((/** @type {any} */ l) => l.id === 'original-day');
  assert.ok(ext);
  assert.equal(ext.id, 'original-day');
  assert.equal(ext.stackOverLevelId, undefined, 'le rez-de-chaussée ne s’empile sur rien');
  assert.equal(ext.ambient.level, 1, 'ambianceDepuisImage propose Jour sur l’image claire');
  assert.equal(ext.activeVariantId, 'original-day');
  assert.deepEqual(
    ext.variants.map((/** @type {any} */ v) => v.id),
    ['original-day', 'night', 'rain', 'day-webm'],
    'origine en entrée 0, pas de doublon de Original_Day, WebM attaché'
  );
  assert.equal(ext.variants[3].imageUrl, ext.variants[0].imageUrl, 'le WebM réutilise l’image fixe correspondante en poster');
  assert.match(ext.variants[3].videoUrl, /^[0-9a-f]{24}\.webm$/);

  const floor1 = scene.levels.find((/** @type {any} */ l) => l.id === 'interior-floor-01-day');
  assert.ok(floor1);
  assert.equal(floor1.id, 'interior-floor-01-day');
  assert.deepEqual(
    floor1.variants.map((/** @type {any} */ v) => v.id),
    ['interior-floor-01-day', 'night'],
    'la découpe _Tile.png n’est JAMAIS mélangée aux variantes plein cadre'
  );
  assert.match(floor1.variants[0].cutoutImageUrl, /^[0-9a-f]{24}\.webp$/, 'la découpe est attachée comme cutoutImageUrl');
  assert.equal(floor1.cutoutImageUrl, floor1.variants[0].cutoutImageUrl, 'cutoutImageUrl projeté sur l’étage (Lot 2)');
  assert.equal(floor1.stackOverLevelId, 'original-day', 'l’étage 1 s’empile au-dessus du rez-de-chaussée (Lot 2)');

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
