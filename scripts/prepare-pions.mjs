// @ts-check
/**
 * Préparation et envoi de la bibliothèque de pions vers R2 (QUESTIONS-EN-ATTENTE I-7).
 *
 * ```
 * node scripts/prepare-pions.mjs <sortie> [--envoyer]
 * ```
 *
 * `maps/tokens/` reste sur le poste du mainteneur comme **dossier de travail**, hors de git (choix
 * du 08/12/2026) : l'outil de préparation continue d'y écrire. Ce script en fait le pack de pions :
 * pour chaque image `maps/tokens/<chemin>`, `<sortie>/<opaque><extension>` (copie à l'identique) et
 * `<sortie>/<opaque>.thumb.webp` (vignette de `LARGEUR_VIGNETTE_PX`, pour les bibliothèques de la
 * carte et de l'outil MJ). `<opaque>` est `opaqueId(<id du pack>, <chemin>)`, la règle des packs de
 * cartes, que la carte recalcule au chargement (`js/core/accesPacks.js`, `idOpaquePion`) : aucun
 * index à tenir, le nom clair reste dans les campagnes et le contrat de liaison.
 *
 * L'identifiant du pack et le dossier du bucket viennent du registre (`maps/catalog-sources.json`,
 * champ `pions`) : le script ne peut pas écrire sous un autre chemin que celui que la carte lira.
 *
 * Seuls les fichiers nouveaux ou plus récents que leur sortie sont réécrits. `--envoyer` lance
 * ensuite `rclone copy <sortie> <remote>:<bucket>/<dossier>` : rclone n'envoie que ce qui a changé.
 * ⛔ Rien n'est jamais supprimé, ni dans `<sortie>` ni dans le bucket : un fichier orphelin est
 * signalé, c'est au mainteneur d'en décider.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { opaqueId } from './prepare-pack.mjs';
import { resample, imageDimensions } from './resample.mjs';
import { isTokenLibraryPath } from '../js/core/schema.js';
import { validateCatalogSources } from '../js/import/catalog.js';
import { TOKEN_IMAGES } from '../js/core/token-images.js';

const __filename = fileURLToPath(import.meta.url);
const rootDir = path.resolve(path.dirname(__filename), '..');

/** Largeur des vignettes, en px : nette à 48 px sur un écran à densité 2, quelques Ko. */
export const LARGEUR_VIGNETTE_PX = 128;
/** Remote rclone et bucket du mainteneur (configurés sur son poste, jamais de clé ici). */
export const REMOTE_RCLONE = 'r2';
export const BUCKET = 'depot-cartes-rpg-display';
const EXTENSIONS = new Set(['.webp', '.png', '.jpg', '.jpeg', '.gif']);

/**
 * Pack de pions du registre : son identifiant et le dossier du bucket tiré de `baseUrl`.
 *
 * @param {string} cheminRegistre
 * @returns {{ id: string, baseUrl: string, dossier: string }}
 */
export function packDuRegistre(cheminRegistre) {
  const registre = validateCatalogSources(JSON.parse(fs.readFileSync(cheminRegistre, 'utf8')));
  if (!registre.pions) throw new Error(`Aucun pack de pions valide dans ${cheminRegistre} (champ « pions »).`);
  const dossier = new URL(registre.pions.baseUrl).pathname.replace(/^\/+|\/+$/g, '');
  if (!dossier) throw new Error('Le pack de pions doit vivre dans un dossier du bucket, pas à sa racine.');
  return { ...registre.pions, dossier };
}

/**
 * Images de la bibliothèque : chemins relatifs à `maps/tokens/`, séparateurs `/`, triés.
 *
 * @param {string} source dossier `maps/tokens/`
 * @returns {{ images: string[], refus: string[] }}
 */
export function listerImages(source) {
  /** @type {string[]} */
  const images = [];
  /** @type {string[]} */
  const refus = [];
  /** @param {string} dossier @param {string} rel */
  const parcourir = (dossier, rel) => {
    for (const entree of fs.readdirSync(dossier, { withFileTypes: true })) {
      const relEntree = rel ? `${rel}/${entree.name}` : entree.name;
      if (entree.isDirectory()) parcourir(path.join(dossier, entree.name), relEntree);
      else if (EXTENSIONS.has(path.extname(entree.name).toLowerCase())) {
        // Un nom que le contrat §6 refuse ne pourrait jamais être demandé : on le signale.
        if (isTokenLibraryPath(`maps/tokens/${relEntree}`)) images.push(relEntree);
        else refus.push(relEntree);
      }
    }
  };
  parcourir(source, '');
  return { images: images.sort(), refus: refus.sort() };
}

/** @param {string} sortie @param {string} source */
function aJour(sortie, source) {
  return fs.existsSync(sortie) && fs.statSync(sortie).mtimeMs >= fs.statSync(source).mtimeMs;
}

/**
 * Prépare le pack de pions dans `sortie`.
 *
 * @param {{ source: string, sortie: string, idPack: string }} options
 * @returns {Promise<{ ecrits: number, inchanges: number, refus: string[], orphelins: string[] }>}
 */
export async function preparerPions({ source, sortie, idPack }) {
  const { images, refus } = listerImages(source);
  /** @type {Map<string, string>} */
  const parOpaque = new Map();
  for (const rel of images) {
    const id = opaqueId(idPack, rel);
    const deja = parOpaque.get(id);
    if (deja) throw new Error(`« ${rel} » et « ${deja} » donnent le même chemin opaque`);
    parOpaque.set(id, rel);
  }
  fs.mkdirSync(sortie, { recursive: true });
  let ecrits = 0;
  let inchanges = 0;
  /** @type {Set<string>} */
  const attendus = new Set();
  for (const [id, rel] of parOpaque) {
    const plein = path.join(source, ...rel.split('/'));
    const image = path.join(sortie, `${id}${path.extname(rel).toLowerCase()}`);
    const vignette = path.join(sortie, `${id}.thumb.webp`);
    attendus.add(path.basename(image)).add(path.basename(vignette));
    if (aJour(image, plein) && aJour(vignette, plein)) {
      inchanges++;
      continue;
    }
    fs.copyFileSync(plein, image);
    const { width } = await imageDimensions(plein);
    await resample(plein, Math.min(LARGEUR_VIGNETTE_PX, width), { sourcePxPerCell: width, outputPath: vignette });
    ecrits++;
  }
  const orphelins = fs.readdirSync(sortie).filter((f) => !attendus.has(f)).sort();
  return { ecrits, inchanges, refus, orphelins };
}

/**
 * Images que la carte peut demander (table de l'outil MJ et catalogue de pions, CA23) et qui
 * manquent au dossier de travail : chacune serait un pion sans image à la table.
 *
 * @param {string} source dossier `maps/tokens/`
 * @param {string} cheminCatalogue `maps/tokens/catalog.json`
 * @returns {string[]} chemins `maps/tokens/…`
 */
export function imagesManquantes(source, cheminCatalogue) {
  const catalogue = JSON.parse(fs.readFileSync(cheminCatalogue, 'utf8'));
  const demandees = new Set([
    ...TOKEN_IMAGES.map((e) => e.path),
    .../** @type {{ imageUrl?: string }[]} */ (catalogue.tokens ?? [])
      .map((t) => t.imageUrl)
      .filter((u) => typeof u === 'string' && isTokenLibraryPath(u)),
  ]);
  return [...demandees]
    .filter((c) => !fs.existsSync(path.join(source, ...c.slice('maps/tokens/'.length).split('/'))))
    .sort();
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const [sortie, drapeau] = process.argv.slice(2);
  if (!sortie || (drapeau && drapeau !== '--envoyer')) {
    console.error('Usage : node scripts/prepare-pions.mjs <sortie> [--envoyer]');
    process.exit(2);
  }
  const pack = packDuRegistre(path.join(rootDir, 'maps', 'catalog-sources.json'));
  const bilan = await preparerPions({ source: path.join(rootDir, 'maps', 'tokens'), sortie, idPack: pack.id });
  console.log(`Pack « ${pack.id} » : ${bilan.ecrits} image(s) écrite(s), ${bilan.inchanges} inchangée(s).`);
  for (const r of bilan.refus) console.warn(`⚠ nom refusé par le contrat §6, ignoré : ${r}`);
  for (const o of bilan.orphelins) console.warn(`⚠ orphelin dans la sortie (rien supprimé) : ${o}`);
  const source = path.join(rootDir, 'maps', 'tokens');
  const manquantes = imagesManquantes(source, path.join(source, 'catalog.json'));
  for (const m of manquantes) console.error(`✗ image demandée par la table ou le catalogue, absente : ${m}`);
  if (drapeau === '--envoyer') {
    if (manquantes.length > 0) {
      console.error(`Envoi refusé : ${manquantes.length} image(s) manquante(s) (CA23).`);
      process.exit(1);
    }
    const destination = `${REMOTE_RCLONE}:${BUCKET}/${pack.dossier}`;
    console.log(`Envoi vers ${destination}…`);
    const r = spawnSync('rclone', ['copy', sortie, destination, '--progress'], { stdio: 'inherit' });
    process.exit(r.status ?? 1);
  }
}
