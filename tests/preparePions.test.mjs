// @ts-check
// I-7 : pack de pions préparé hors dépôt depuis le dossier de travail `maps/tokens/`. Chemins opaques
// identiques à ceux que la carte recalcule, vignette à côté, rien de réécrit ni de supprimé à tort.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { preparerPions, imagesManquantes, packDuRegistre, LARGEUR_VIGNETTE_PX } from '../scripts/prepare-pions.mjs';
import { imageDimensions } from '../scripts/resample.mjs';
import { idOpaquePion } from '../js/core/accesPacks.js';

const IMAGE = path.resolve('fixtures/images/seconde-image.webp');

function dossiers() {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'pions-'));
  const source = path.join(racine, 'tokens');
  fs.mkdirSync(path.join(source, 'pnj'), { recursive: true });
  fs.copyFileSync(IMAGE, path.join(source, 'loup.webp'));
  fs.copyFileSync(IMAGE, path.join(source, 'pnj', 'ida.webp'));
  fs.copyFileSync(IMAGE, path.join(source, 'nom accentué é.webp'));
  return { source, sortie: path.join(racine, 'sortie') };
}

test('PP-1 sortie : chemins opaques de la carte, vignette, nom hors contrat signalé', async () => {
  const { source, sortie } = dossiers();
  const bilan = await preparerPions({ source, sortie, idPack: 'pions' });
  assert.equal(bilan.ecrits, 2);
  assert.deepEqual(bilan.refus, ['nom accentué é.webp']);
  for (const rel of ['loup.webp', 'pnj/ida.webp']) {
    const id = await idOpaquePion('pions', rel);
    assert.ok(fs.existsSync(path.join(sortie, `${id}.webp`)), rel);
    const { width } = await imageDimensions(path.join(sortie, `${id}.thumb.webp`));
    assert.ok(width <= LARGEUR_VIGNETTE_PX, `vignette de ${width} px`);
  }
  assert.deepEqual(bilan.orphelins, []);
});

test('PP-2 seconde passe : rien de réécrit ; une source modifiée l’est seule ; orphelin signalé, jamais supprimé', async () => {
  const { source, sortie } = dossiers();
  await preparerPions({ source, sortie, idPack: 'pions' });
  assert.equal((await preparerPions({ source, sortie, idPack: 'pions' })).ecrits, 0);
  const plusTard = new Date(Date.now() + 60_000);
  fs.utimesSync(path.join(source, 'loup.webp'), plusTard, plusTard);
  fs.writeFileSync(path.join(sortie, 'ancien.webp'), 'x');
  const bilan = await preparerPions({ source, sortie, idPack: 'pions' });
  assert.equal(bilan.ecrits, 1);
  assert.deepEqual(bilan.orphelins, ['ancien.webp']);
  assert.ok(fs.existsSync(path.join(sortie, 'ancien.webp')));
});

test('PP-3 images demandées par la table ou le catalogue et absentes du dossier de travail', () => {
  const { source } = dossiers();
  const catalogue = path.join(source, 'catalog.json');
  fs.writeFileSync(catalogue, JSON.stringify({ version: 1, tokens: [{ imageUrl: 'maps/tokens/loup.webp' }, { imageUrl: 'maps/tokens/absent.webp' }] }));
  const manquantes = imagesManquantes(source, catalogue);
  assert.ok(manquantes.includes('maps/tokens/absent.webp'));
  assert.ok(!manquantes.includes('maps/tokens/loup.webp'));
});

test('PP-4 le pack vient du registre du dépôt : identifiant et dossier du bucket', () => {
  const pack = packDuRegistre(path.resolve('maps/catalog-sources.json'));
  assert.equal(pack.id, 'pions');
  assert.match(pack.dossier, /^[0-9a-f]{24}$/);
});
