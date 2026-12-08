// @ts-check
// Garde-fou de publication des images de pions (chantier « images des pions », CA23) : chaque image que l'outil MJ
// peut envoyer (table copiée de l'outil) et chaque image du catalogue de pions doit exister dans le dépôt.
// I-7 (08/12/2026) : les images vivent sur R2 et `maps/tokens/` n'est plus qu'un dossier de travail hors de git,
// présent sur le poste du mainteneur seulement. Les deux tests d'existence y tournent ; sur un checkout sans ce
// dossier (la CI), ils sont sautés, et c'est `scripts/prepare-pions.mjs --envoyer` qui refuse d'envoyer un pack
// auquel manque une image demandée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TOKEN_IMAGES } from '../js/core/token-images.js';
import { isTokenLibraryPath } from '../js/core/schema.js';

const racine = fileURLToPath(new URL('../', import.meta.url));
/** @param {string} chemin */
const existe = (chemin) => existsSync(racine + chemin);
/** Dossier de travail présent ? Une seule image suffit à le dire (le catalogue, lui, est versionné). */
const dossierDeTravail = existsSync(`${racine}maps/tokens/goblin.webp`);
const sansDossier = dossierDeTravail ? false : 'maps/tokens/ absent (hors de git, I-7) : vérifié par prepare-pions';

test('table des images : chemins valides au contrat, sans doublon', () => {
  assert.ok(TOKEN_IMAGES.length > 0);
  const chemins = TOKEN_IMAGES.map((e) => e.path);
  assert.deepEqual(chemins.filter((c) => !isTokenLibraryPath(c)), [], 'chemin hors contrat §6');
  assert.equal(new Set(chemins).size, chemins.length, 'chemin en double');
});

test('CA23 : chaque image de la table existe dans le dossier de travail', { skip: sansDossier }, () => {
  const absentes = TOKEN_IMAGES.map((e) => e.path).filter((c) => !existe(c));
  assert.deepEqual(absentes, [], `${absentes.length} image(s) de la table absente(s) du dépôt (à versionner par le MJ avant publication)`);
});

test('CA23 : chaque imageUrl de maps/tokens/catalog.json existe dans le dossier de travail', { skip: sansDossier }, () => {
  const catalogue = JSON.parse(readFileSync(`${racine}maps/tokens/catalog.json`, 'utf8'));
  const chemins = /** @type {{ imageUrl: string }[]} */ (catalogue.tokens).map((t) => t.imageUrl);
  assert.ok(chemins.length > 0);
  const absentes = chemins.filter((c) => !existe(c));
  assert.deepEqual(absentes, [], `${absentes.length} image(s) du catalogue absente(s) du dépôt (à versionner par le MJ avant publication)`);
});

test('publication (I-7) : pack de pions déclaré → aucune image de pion publiée, le registre publié le porte', async () => {
  const { publishedTokenAssets, pionsSurR2 } = await import('../scripts/build-site.mjs');
  assert.equal(pionsSurR2(), true, 'le registre du dépôt déclare le pack de pions');
  assert.deepEqual(publishedTokenAssets(), []);
});
