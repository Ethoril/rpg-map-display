// @ts-check
// Lot L4 : préparation d'un pack hors dépôt. Fixture dédiée (fixtures/images), jamais maps/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { preparePack, opaqueId, echellePour, nomClair, dossierClair } from '../scripts/prepare-pack.mjs';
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
