// @ts-check
// Index des symboles (scripts/index-symboles.mjs) : définitions, utilisateurs, réexportations, sur un dépôt factice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { construireIndex, decrireSymbole, decrireFichier, formaterIndex } from '../scripts/index-symboles.mjs';

const FICHIERS = {
  'js/core/des.js': [
    '/** Lance un dé. */',
    'export function lancer(faces) {',
    '  return aleatoire(faces);',
    '}',
    'function aleatoire(n) { return n; }',
    'export const FACES = 10;',
    'export class Reserve {}',
    'const doubler = (x) => x * 2;',
    'export { doubler as fois2 };',
    'export default function () {}',
  ].join('\n'),
  'js/core/index.js': "export * from './des.js';\nexport { lancer as jeter } from './des.js';\n",
  'js/ui/panneau.js': [
    "import {",
    "  lancer,",
    "  FACES as F,",
    "} from '../core/des.js';",
    "import * as noyau from '../core/index.js';",
    "import principal from '../core/des.js';",
    "import './effet.js';",
    'export function afficher() {',
    '  lancer(F);',
    '  noyau.Reserve;',
    '  const r = [...F];',
    '  return principal;',
    '}',
    '// lancer cité en commentaire de la ligne 14',
  ].join('\n'),
  'js/ui/effet.js': 'export let etat = 0;\nfunction remettre() {}\nexport { remettre };\n',
  'tests/unit/des.test.mjs': "import { lancer } from '../../js/core/index.js';\nlancer(6);\n",
  'node_modules/dep/index.js': 'export function lancer() {}\n',
  'maps/pool.js': 'export function lancer() {}\n',
  '_site/js/core/des.js': 'export function lancer() {}\n',
};

function depotFactice() {
  const racine = mkdtempSync(join(tmpdir(), 'index-symboles-'));
  for (const [f, t] of Object.entries(FICHIERS)) {
    mkdirSync(join(racine, dirname(f)), { recursive: true });
    writeFileSync(join(racine, f), t);
  }
  return racine;
}

const racine = depotFactice();
const index = construireIndex(racine);
rmSync(racine, { recursive: true, force: true });
/** @param {string} nom @param {string} fichier */
const sym = (nom, fichier) => {
  const s = index.symboles.find((x) => x.nom === nom && x.fichier === fichier);
  assert.ok(s, `${nom} introuvable dans ${fichier}`);
  return s;
};

test('définitions : genres et lignes, dossiers ignorés', () => {
  assert.deepEqual(index.fichiers, ['js/core/des.js', 'js/core/index.js', 'js/ui/effet.js', 'js/ui/panneau.js', 'tests/unit/des.test.mjs']);
  assert.equal(sym('lancer', 'js/core/des.js').ligne, 2);
  assert.equal(sym('lancer', 'js/core/des.js').genre, 'export function');
  assert.equal(sym('aleatoire', 'js/core/des.js').genre, 'local function');
  assert.equal(sym('FACES', 'js/core/des.js').genre, 'export const');
  assert.equal(sym('Reserve', 'js/core/des.js').genre, 'export class');
  assert.equal(sym('doubler', 'js/core/des.js').genre, 'local fléchée');
  assert.equal(sym('fois2', 'js/core/des.js').genre, 'export (alias de doubler)');
  assert.equal(sym('default', 'js/core/des.js').genre, 'export default function');
  assert.equal(sym('jeter', 'js/core/index.js').genre, 'réexport depuis ./des.js');
  assert.equal(sym('etat', 'js/ui/effet.js').genre, 'export let');
  assert.equal(sym('remettre', 'js/ui/effet.js').genre, 'export function');
  assert.equal(sym('remettre', 'js/ui/effet.js').ligne, 2);
});

test('utilisateurs : import multiligne, alias, décomposition, réexport * suivi, espace de noms, défaut', () => {
  const lancer = sym('lancer', 'js/core/des.js');
  assert.deepEqual(lancer.utilisateurs.map((u) => `${u.fichier}:${u.ligneImport}:${u.lignes.join(',')}`), [
    'js/core/index.js:2:',
    'js/ui/panneau.js:1:9,14',
    'tests/unit/des.test.mjs:1:2',
  ]);
  assert.deepEqual(sym('FACES', 'js/core/des.js').utilisateurs.map((u) => u.lignes), [[9, 11]]);
  assert.deepEqual(sym('Reserve', 'js/core/des.js').utilisateurs.map((u) => `${u.fichier}:${u.lignes}`), ['js/ui/panneau.js:10']);
  assert.deepEqual(sym('default', 'js/core/des.js').utilisateurs.map((u) => u.lignes), [[12]]);
  assert.deepEqual(sym('aleatoire', 'js/core/des.js').interne, [3]);
});

test('importateurs d\'un fichier, y compris import de bord', () => {
  assert.deepEqual(index.importateurs.get('js/ui/effet.js'), [{ fichier: 'js/ui/panneau.js', ligne: 7 }]);
  const r = decrireFichier(index, './js/ui/effet.js');
  assert.equal(r.code, 0);
  assert.match(r.texte, /1 {2}etat {2}export let/);
  assert.match(r.texte, /importé par :\n {2}js\/ui\/panneau\.js:7/);
});

test('réponses texte : trouvé, proche, inconnu', () => {
  const r = decrireSymbole(index, 'lancer');
  assert.equal(r.code, 0);
  assert.equal(r.texte.split('\n')[0], 'lancer  js/core/des.js:2  export function');
  assert.match(r.texte, / {2}js\/ui\/panneau\.js:1 → l\. 9, 14/);
  assert.deepEqual(decrireSymbole(index, 'ance'), { code: 1, texte: 'Aucun symbole « ance ». Noms proches : lancer' });
  assert.equal(decrireSymbole(index, 'zzz').code, 1);
});

test('index complet : une ligne par symbole, trié, stable', () => {
  const lignes = formaterIndex(index).trimEnd().split('\n');
  assert.equal(lignes[0], 'nom\tdefinition\tgenre\tutilise_par');
  assert.ok(lignes.includes('lancer\tjs/core/des.js:2\texport function\tjs/core/index.js js/ui/panneau.js tests/unit/des.test.mjs'));
  assert.equal(lignes.length, 1 + index.symboles.length);
  const noms = lignes.slice(1).map((l) => l.split('\t')[0]);
  assert.deepEqual(noms, [...noms].sort());
});

test('imports collés, plusieurs par ligne : usages vus', () => {
  const r = mkdtempSync(join(tmpdir(), 'index-colles-'));
  writeFileSync(join(r, 'a.js'), 'export const un = 1;\nexport const deux = 2;\n');
  writeFileSync(join(r, 'b.js'), "import{un}from'./a.js';import{deux as d}from'./a.js';\nun + d;\n");
  const i = construireIndex(r);
  rmSync(r, { recursive: true, force: true });
  const usages = (/** @type {string} */ nom) => i.symboles.find((s) => s.nom === nom)?.utilisateurs;
  assert.deepEqual(usages('un'), [{ fichier: 'b.js', ligneImport: 1, lignes: [2] }]);
  assert.deepEqual(usages('deux'), [{ fichier: 'b.js', ligneImport: 1, lignes: [2] }]);
});
