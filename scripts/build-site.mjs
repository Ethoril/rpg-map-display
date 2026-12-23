// @ts-check
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOKEN_IMAGES } from '../js/core/token-images.js';
import { validateCatalogSources } from '../js/import/catalog.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const rootDir = path.resolve(__dirname, '..');
export const siteDir = path.join(rootDir, '_site');

/**
 * Seuls ces fichiers entrent dans GitHub Pages. Ce n'est pas un bundler : les modules
 * restent tels quels, avec leurs URLs relatives d'origine. Toute nouvelle surface
 * publique doit être ajoutée ici explicitement puis couverte par le test du paquet.
 */
export const SITE_MANIFEST = Object.freeze({
  rootFiles: Object.freeze([
    '.nojekyll',
    'index.html',
    'gm.html',
    'player.html',
    // Page de diagnostic matériel. Elle était publiée quand le workflow déployait le dépôt
    // entier ; la liste blanche de R1-06 l'a retirée en passant, ce qui a mis hors de
    // portée de la tablette **le seul outil conçu pour la tablette**. Or les portes qui
    // restent ouvertes — cast 45 min, endurance 4 h, latence à table — ne peuvent se
    // fermer que depuis l'appareil réel.
    'diag.html',
    'attributions.html',
    // Démonstration des effets pour les joueurs : publiée, liée depuis aucune page (23/12/2026).
    'demo.html',
    'firebase-config.js',
    // Tête de cheval du pion monté (chantier C-9). Hors de `assets/icons/status/`, qui fait
    // autorité sur les 14 marqueurs : sans cette ligne, Pages servirait une 404 sur le cheval.
    'assets/icons/mounted.svg',
  ]),
  runtimeEntryModules: Object.freeze([
    'js/app/gm.js',
    'js/app/player.js',
    'js/app/diag.js',
    'js/app/demo.js',
    // Aucun module ne l'importe : `docs/SONDE-LATENCE.md` le fait charger à la main depuis la
    // console de la vraie fenêtre MJ. Sans cette entrée, la ligne rendait une 404 sur Pages
    // (audit du 22/09, D11 — même famille que E-15).
    'js/app/sondeLatence.js',
  ]),
  directories: Object.freeze([
    Object.freeze({ source: 'css', extension: '.css' }),
    Object.freeze({ source: 'assets/icons/status', extension: '.svg' }),
    // Effets de blessure et de mort (lot L4, contrat de liaison §9) : sans cette ligne, Pages
    // servirait une 404 sur chaque image d'effet.
    Object.freeze({ source: 'assets/fx', extension: '.webp' }),
    // Cerclages des médaillons des pions liés (lot P2, dont les cinq cerclages de PJ `pj-<nom>`) : sans cette ligne, Pages servirait une
    // 404 et les pions liés resteraient au disque simple.
    Object.freeze({ source: 'assets/medaillons', extension: '.webp' }),
    // Portraits et salle de `demo.html`.
    Object.freeze({ source: 'assets/demo', extension: '.webp' }),
  ]),
  generatedFiles: Object.freeze([
    'maps/catalog.json',
    'maps/tokens/catalog.json',
    // Registre des packs de cartes (lot L1, catalogue externe) : publié comme les
    // catalogues, écrit par le build à partir du fichier du dépôt validé.
    'maps/catalog-sources.json',
  ]),
});

/**
 * Droits de diffusion des cartes et des pions : **le mainteneur s'en porte garant**.
 *
 * Déclaré le 11/08/2026, et c'est ce qui gouverne ce fichier : les cartes sont soit
 * achetées avec licence, soit produites par lui dans un logiciel qui en autorise cet
 * usage ; les pions sont quasi tous de sa propre production, le reste acquis sous
 * licence d'usage non commercial.
 *
 * Il n'y a donc **plus de liste blanche par carte**. Le catalogue préparé part en
 * entier, avec ses images, ses fonds animés et ses pions. La décision de droits est
 * prise en amont par la personne qui la détient, pas rejouée par le script de
 * construction.
 */
export const DIFFUSION_ASSUMEE_PAR_LE_MAINTENEUR = true;

/** @param {string} directory @returns {string[]} */
function listFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) => {
      const file = path.join(directory, entry.name);
      return entry.isDirectory() ? listFiles(file) : [file];
    })
    .sort();
}

/** @param {string} file */
function copyRelative(file) {
  const relative = path.relative(rootDir, file);
  const destination = path.join(siteDir, relative);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(file, destination);
}

/**
 * Énumère le graphe des modules réellement chargé par les deux pages de jeu. Les
 * imports CDN ne sont pas locaux et ne doivent donc pas entrer dans l'artefact.
 *
 * @returns {string[]} chemins relatifs au dépôt, triés
 */
export function runtimeModuleFiles() {
  const pending = [...SITE_MANIFEST.runtimeEntryModules];
  const seen = new Set();
  const importPattern = /\b(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const dynamicImportPattern = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

  while (pending.length > 0) {
    const relative = pending.pop();
    if (!relative || seen.has(relative)) continue;
    if (!relative.startsWith('js/') || path.extname(relative) !== '.js') {
      throw new Error(`Module runtime hors liste blanche : ${relative}`);
    }
    const absolute = path.join(rootDir, relative);
    if (!fs.existsSync(absolute)) throw new Error(`Module runtime introuvable : ${relative}`);
    seen.add(relative);

    const source = fs.readFileSync(absolute, 'utf8');
    for (const match of [...source.matchAll(importPattern), ...source.matchAll(dynamicImportPattern)]) {
      const specifier = match[1];
      if (!specifier.startsWith('.')) continue;
      const imported = path.posix.normalize(path.posix.join(path.posix.dirname(relative), specifier));
      pending.push(imported);
    }
  }

  return [...seen].sort();
}

/**
 * Toutes les entrées du catalogue préparé, triées par identifiant.
 *
 * Le tri ne vient pas du fichier : `maps/catalog.json` reflète l'ordre de préparation
 * du poste qui l'a produit, et le paquet doit être identique d'une machine à l'autre.
 *
 * @returns {any[]}
 */
export function publishedMapEntries() {
  const catalogPath = path.join(rootDir, 'maps', 'catalog.json');
  if (!fs.existsSync(catalogPath)) return [];
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  return [...(catalog.maps ?? [])].sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

/**
 * Toutes les entrées du catalogue de pions, triées par identifiant.
 *
 * @returns {any[]}
 */
export function publishedTokenEntries() {
  const catalogPath = path.join(rootDir, 'maps', 'tokens', 'catalog.json');
  if (!fs.existsSync(catalogPath)) return [];
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  return [...(catalog.tokens ?? [])].sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

/**
 * Indique si une URL d'actif est **externe** — servie hors du site — plutôt que
 * relative au site : `https://…`, `http://…` ou `//…`. Un chemin relatif au site,
 * même s'il contient « https » dans son nom de fichier, reste local.
 *
 * @param {string} url
 * @returns {boolean}
 */
export function estActifExterne(url) {
  return /^(?:https?:)?\/\//i.test(url);
}

/**
 * Le registre du dépôt déclare-t-il un pack de pions (I-7) ?
 *
 * @returns {boolean}
 */
export function pionsSurR2() {
  const brut = JSON.parse(fs.readFileSync(path.join(rootDir, 'maps', 'catalog-sources.json'), 'utf8'));
  return validateCatalogSources(brut).pions !== null;
}

/**
 * Images de pions à publier : celles du catalogue **et** celles de la table de la bibliothèque (copie de la
 * table de l'outil MJ, `js/core/token-images.js`). L'outil MJ en envoie le chemin dans `imageUrl` ou
 * `formImageUrl`, et Pages ne sert que la liste blanche : une image absente d'ici est une 404, donc un pion
 * sans image en production. La bibliothèque grossit : aucun nombre figé, tout vient de la table.
 *
 * ⚠ Publier le catalogue sans les images donnerait une bibliothèque pleine de cadres
 * vides — pire qu'une bibliothèque vide, parce que l'échec serait silencieux.
 *
 * @returns {string[]}
 */
export function publishedTokenAssets() {
  // I-7 : quand le registre déclare un pack de pions, les images vivent sur R2 et `maps/tokens/`
  // n'est plus qu'un dossier de travail hors de git ; le site n'en publie aucune.
  if (pionsSurR2()) return [];
  const assets = new Set();
  for (const t of publishedTokenEntries()) {
    if (!t.imageUrl) continue;
    // Les URL externes (pack hors dépôt, lot L1) ne sont ni copiées ni vérifiées :
    // elles vivent chez leur pack, le site ne fait que les référencer.
    if (estActifExterne(t.imageUrl) || t.imageUrl.startsWith('data:')) continue;
    assets.add(t.imageUrl);
  }
  for (const entree of TOKEN_IMAGES) assets.add(entree.path);
  return [...assets].sort();
}

/**
 * Fichiers d'actifs à copier pour les cartes publiées : scène, image, et fond animé.
 *
 * ⚠ La vidéo se lit dans la **scène**, pas dans l'entrée de catalogue : `videoUrl` est
 * une propriété d'étage. Une carte à plusieurs étages a donc plusieurs vidéos possibles,
 * et n'en oublier aucune est la différence entre un étage animé et un étage au fond noir.
 *
 * @returns {string[]} chemins relatifs au dépôt, triés, sans doublon
 */
export function publishedMapAssets() {
  const assets = new Set();
  for (const entry of publishedMapEntries()) {
    // ⛔ Les URL externes (pack hors dépôt, lot L1) ne sont **ni copiées ni vérifiées
    // sur le disque** : elles vivent chez leur pack, le site ne fait que les référencer.
    if (entry.sceneUrl && !estActifExterne(entry.sceneUrl)) assets.add(entry.sceneUrl);
    if (entry.imageUrl && !estActifExterne(entry.imageUrl)) assets.add(entry.imageUrl);
    // ⛔ La VIGNETTE aussi, et celle de chaque étage. Oubliées ici le 21/09/2026 : le catalogue
    // partait avec ses `thumbUrl`, les images ne partaient pas, et le panneau MJ affichait huit
    // images cassées sur un site par ailleurs vert. Un fichier référencé par le catalogue qui ne
    // serait pas publié est un défaut de cette fonction, jamais du catalogue.
    if (entry.thumbUrl && !estActifExterne(entry.thumbUrl)) assets.add(entry.thumbUrl);
    for (const niveau of entry.levels ?? []) {
      if (niveau.thumbUrl && !estActifExterne(niveau.thumbUrl)) assets.add(niveau.thumbUrl);
    }

    // La scène n'est lue sur le disque que si son URL est locale ; une scène externe
    // n'existe pas dans le dépôt et ne doit pas provoquer d'erreur de publication.
    if (entry.sceneUrl && !estActifExterne(entry.sceneUrl)) {
      const scenePath = path.join(rootDir, entry.sceneUrl);
      if (!fs.existsSync(scenePath)) {
        throw new Error(`Scène absente pour la carte publiable « ${entry.id} » : ${entry.sceneUrl}`);
      }
      const scene = JSON.parse(fs.readFileSync(scenePath, 'utf8'));
      for (const level of scene.levels ?? []) {
        if (level.imageUrl && !estActifExterne(level.imageUrl)) assets.add(level.imageUrl);
        if (level.videoUrl && !estActifExterne(level.videoUrl)) assets.add(level.videoUrl);
      }
    }
  }

  for (const relative of assets) {
    // ⛔ Un `..` dans un `imageUrl`/`videoUrl` de scène ferait copier un fichier situé
    // **hors du dépôt** dans le paquet public. Ces scènes sont produites localement, donc
    // le risque est théorique — mais c'est la porte de publication : c'est l'endroit où
    // l'on ne présume rien, et la garde coûte trois lignes.
    const absolu = path.resolve(rootDir, relative);
    if (absolu !== path.join(rootDir, relative) || !absolu.startsWith(rootDir + path.sep)) {
      throw new Error(`Actif de carte publiable hors du dépôt : ${relative}`);
    }
    if (!fs.existsSync(absolu)) {
      throw new Error(`Actif de carte publiable introuvable : ${relative}`);
    }
  }
  return [...assets].sort();
}

/** @param {string} relative @param {unknown} value */
function writeJson(relative, value) {
  const destination = path.join(siteDir, relative);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

/**
 * Construit l'artefact Pages depuis le manifeste de site.
 *
 * ⚠ Cette docstring décrivait une liste blanche par carte et des catalogues publiés vides :
 * les deux ont disparu avec `DIFFUSION_ASSUMEE_PAR_LE_MAINTENEUR` (11/08/2026, voir le
 * commentaire de cette constante ci-dessus). Le catalogue préparé part en entier. Périmée
 * relevée par l'audit du 26/11/2026 (H-13), au même titre que la phrase du README.
 *
 * @returns {string[]} chemins relatifs écrits, triés
 */
export function buildSite() {
  fs.rmSync(siteDir, { recursive: true, force: true });
  fs.mkdirSync(siteDir, { recursive: true });

  for (const relative of SITE_MANIFEST.rootFiles) {
    copyRelative(path.join(rootDir, relative));
  }

  for (const relative of runtimeModuleFiles()) {
    copyRelative(path.join(rootDir, relative));
  }

  for (const rule of SITE_MANIFEST.directories) {
    const sourceDir = path.join(rootDir, rule.source);
    for (const file of listFiles(sourceDir)) {
      if (path.extname(file) === rule.extension) copyRelative(file);
    }
  }

  writeJson('maps/catalog.json', { version: 1, maps: publishedMapEntries() });
  writeJson('maps/tokens/catalog.json', { version: 1, tokens: publishedTokenEntries() });

  // Le registre des packs part avec le site, écrit à partir du fichier du dépôt et
  // validé au passage : un registre invalide bloque la publication plutôt que de
  // livrer un sélecteur de packs cassé.
  const sourcesBrut = JSON.parse(fs.readFileSync(path.join(rootDir, 'maps', 'catalog-sources.json'), 'utf8'));
  const sources = validateCatalogSources(sourcesBrut);
  if (sources.errors.length > 0) {
    throw new Error(`maps/catalog-sources.json invalide :\n${sources.errors.join('\n')}`);
  }
  writeJson('maps/catalog-sources.json', {
    version: sourcesBrut.version,
    ...(sources.pions ? { pions: sources.pions } : {}),
    packs: sources.packs,
  });

  for (const relative of [...publishedMapAssets(), ...publishedTokenAssets()]) {
    copyRelative(path.join(rootDir, relative));
  }

  return listFiles(siteDir)
    .map((file) => path.relative(siteDir, file).replaceAll(path.sep, '/'))
    .sort();
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const files = buildSite();
  console.log(`_site prêt : ${files.length} fichiers publiables.`);
}
