// @ts-check
/**
 * Préparation d'un pack de cartes **hors dépôt** (lot L4, QUESTIONS-EN-ATTENTE I-3 et I-5).
 *
 * ```
 * node scripts/prepare-pack.mjs <manifeste-du-pack.json>
 * ```
 *
 * Le manifeste vit hors dépôt, à côté du pack. Forme :
 *
 * ```json
 * {
 *   "id": "wh40k-rogue-trader",
 *   "name": "Rogue Trader",
 *   "source": "F:/maps/warhammer_40k/Battlemaps/Rogue_Trader",
 *   "output": "F:/maps_dist/wh40k/rogue-trader",
 *   "pxPerCell": { "1920x1080": 60, "2880x1620": 90 },
 *   "retirerPrefixe": "RT-"
 * }
 * ```
 *
 * `pxPerCell` est un nombre (tout le pack) ou une table « largeur×hauteur » → px par case.
 * ⛔ **Aucune valeur par défaut** (I-3) : une image dont la taille n'a pas d'échelle déclarée, ou
 * dont l'échelle ne divise pas exactement les deux côtés, fait refuser le pack entier avant le
 * moindre octet écrit. Une échelle devinée produit une carte fausse sans le dire.
 *
 * Sortie, dans `output` : `catalog.json` (noms clairs et `folder`) et, pour chaque image,
 * `<opaque>.webp`, `<opaque>.thumb.webp` et `<opaque>.scene.json`. Les chemins de la scène sont
 * relatifs à la scène, ceux du catalogue relatifs au catalogue : le pack se pose tel quel sous
 * n'importe quel préfixe du bucket.
 *
 * Chemin opaque (I-5) : hachage de l'identifiant du pack et du chemin relatif de la source. Même
 * source → même chemin d'une préparation à l'autre, rien à deviner depuis le nom clair.
 *
 * ⛔ Rien n'est jamais supprimé dans `output` : un fichier qui ne correspond plus à aucune source
 * est signalé au rapport, c'est au mainteneur d'en décider.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createCampaign, createLevel, validateCampaign } from '../js/core/schema.js';
import { validateCatalog } from '../js/import/catalog.js';
import { resample, imageDimensions, MAX_PREPARED_TEXTURE_PX } from './resample.mjs';
import { THUMB_WIDTH_PX, IMAGE_EXTENSIONS } from './prepare-maps.mjs';

const __filename = fileURLToPath(import.meta.url);

/** Longueur du chemin opaque, en caractères hexadécimaux (96 bits). */
export const OPAQUE_LENGTH = 24;

/**
 * @typedef {object} PackManifest
 * @property {string} id
 * @property {string} name
 * @property {string} source
 * @property {string} output
 * @property {number | Record<string, number>} pxPerCell
 * @property {string} [retirerPrefixe]
 */

/**
 * Chemin opaque et stable d'une source.
 *
 * @param {string} packId
 * @param {string} relPath chemin relatif à `source`, séparateurs `/`
 * @returns {string}
 */
export function opaqueId(packId, relPath) {
  return crypto.createHash('sha256').update(`${packId}\n${relPath}`).digest('hex').slice(0, OPAQUE_LENGTH);
}

/**
 * Nom clair d'une carte, tiré de son nom de fichier.
 *
 * @param {string} baseName nom sans extension
 * @param {string} [prefixe] préfixe à retirer s'il est présent
 * @returns {string}
 */
export function nomClair(baseName, prefixe) {
  const sansPrefixe = prefixe && baseName.startsWith(prefixe) ? baseName.slice(prefixe.length) : baseName;
  return sansPrefixe.replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Dossier d'affichage : le chemin relatif du dossier source, `_` lus comme des espaces.
 *
 * @param {string} relDir chemin relatif du dossier, séparateurs `/`, '' à la racine
 * @returns {string | null}
 */
export function dossierClair(relDir) {
  if (!relDir) return null;
  return relDir
    .split('/')
    .map((s) => s.replace(/_+/g, ' ').trim())
    .join(' / ');
}

/**
 * Échelle déclarée pour une image, ou un motif de refus.
 *
 * @param {PackManifest['pxPerCell']} declaree
 * @param {number} width
 * @param {number} height
 * @returns {{ pxPerCell: number, widthCells: number, heightCells: number } | { refus: string }}
 */
export function echellePour(declaree, width, height) {
  const cle = `${width}x${height}`;
  const px = typeof declaree === 'number' ? declaree : declaree?.[cle];
  if (px === undefined) return { refus: `aucune échelle déclarée pour ${cle}` };
  if (!Number.isInteger(px) || px <= 0) return { refus: `échelle invalide pour ${cle} : ${px}` };
  if (width % px !== 0 || height % px !== 0) {
    return {
      refus: `${px} px par case ne divise pas exactement ${cle} (${width / px} × ${height / px} cases)`,
    };
  }
  return { pxPerCell: px, widthCells: width / px, heightCells: height / px };
}

/**
 * Valide la forme du manifeste.
 *
 * @param {any} m
 * @returns {string[]}
 */
export function validatePackManifest(m) {
  /** @type {string[]} */
  const erreurs = [];
  if (!m || typeof m !== 'object') return ['manifeste : objet attendu'];
  for (const champ of ['id', 'name', 'source', 'output']) {
    if (typeof m[champ] !== 'string' || m[champ].trim() === '') erreurs.push(`manifeste : ${champ} manquant`);
  }
  if (typeof m.id === 'string' && !/^[a-z0-9][a-z0-9-]*$/.test(m.id)) {
    erreurs.push('manifeste : id en minuscules, chiffres et tirets');
  }
  const px = m.pxPerCell;
  const tableOk =
    px && typeof px === 'object' && !Array.isArray(px) && Object.keys(px).length > 0 &&
    Object.entries(px).every(([k, v]) => /^\d+x\d+$/.test(k) && Number.isInteger(v) && v > 0);
  if (!(Number.isInteger(px) && px > 0) && !tableOk) {
    erreurs.push('manifeste : pxPerCell déclaré obligatoire (entier, ou table « largeurxhauteur » → entier)');
  }
  if (m.retirerPrefixe !== undefined && typeof m.retirerPrefixe !== 'string') {
    erreurs.push('manifeste : retirerPrefixe doit être une chaîne');
  }
  return erreurs;
}

/**
 * Liste les images d'un dossier, récursivement, en chemins relatifs `/` triés.
 *
 * @param {string} racine
 * @returns {string[]}
 */
function listerImages(racine) {
  /** @type {string[]} */
  const out = [];
  /** @param {string} dir */
  const parcourir = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const plein = path.join(dir, e.name);
      if (e.isDirectory()) parcourir(plein);
      else if (IMAGE_EXTENSIONS.includes(path.extname(e.name).toLowerCase())) {
        out.push(path.relative(racine, plein).split(path.sep).join('/'));
      }
    }
  };
  parcourir(racine);
  return out.sort();
}

/**
 * Écrit un JSON par `.tmp` puis `rename`.
 *
 * @param {string} filePath
 * @param {unknown} data
 */
function ecrireJsonAtomique(filePath, data) {
  const temp = `${filePath}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(data, null, 2), 'utf-8');
  try {
    fs.renameSync(temp, filePath);
  } catch (err) {
    fs.rmSync(temp, { force: true });
    throw err;
  }
}

/**
 * Prépare le pack décrit par le manifeste.
 *
 * @param {PackManifest} manifest
 * @returns {Promise<{ catalogPath: string, cartes: { id: string, name: string, folder: string | null, pxPerCell: number, widthCells: number, heightCells: number, copie: boolean }[], orphelins: string[], warnings: string[] }>}
 */
export async function preparePack(manifest) {
  const erreursManifeste = validatePackManifest(manifest);
  if (erreursManifeste.length > 0) throw new Error(erreursManifeste.join('\n'));
  if (!fs.existsSync(manifest.source)) throw new Error(`Dossier source introuvable : ${manifest.source}`);

  const sources = listerImages(manifest.source);
  if (sources.length === 0) throw new Error(`Aucune image dans ${manifest.source}`);

  // ── Plan complet AVANT toute écriture : un refus ne laisse rien derrière lui.
  /** @type {string[]} */
  const refus = [];
  /** @type {Map<string, string>} */
  const vus = new Map();
  const plan = [];
  for (const rel of sources) {
    const plein = path.join(manifest.source, ...rel.split('/'));
    const { width, height } = await imageDimensions(plein);
    const echelle = echellePour(manifest.pxPerCell, width, height);
    if ('refus' in echelle) {
      refus.push(`« ${rel} » : ${echelle.refus}`);
      continue;
    }
    const id = opaqueId(manifest.id, rel);
    const deja = vus.get(id);
    if (deja) {
      refus.push(`« ${rel} » et « ${deja} » donnent le même chemin opaque`);
      continue;
    }
    vus.set(id, rel);
    const relDir = path.posix.dirname(rel);
    const baseName = path.posix.basename(rel, path.posix.extname(rel));
    plan.push({
      rel,
      plein,
      id,
      width,
      height,
      ...echelle,
      name: nomClair(baseName, manifest.retirerPrefixe),
      folder: dossierClair(relDir === '.' ? '' : relDir),
    });
  }
  if (refus.length > 0) {
    throw new Error(
      `Pack « ${manifest.name} » refusé, rien n'a été écrit :\n  ${refus.join('\n  ')}\n` +
        '  Remède : déclarer l’échelle de chaque taille d’image dans pxPerCell du manifeste.'
    );
  }

  fs.mkdirSync(manifest.output, { recursive: true });
  /** @type {string[]} */
  const warnings = [];
  const cartes = [];
  const maps = [];
  for (const c of plan) {
    const webp = path.join(manifest.output, `${c.id}.webp`);
    const copie =
      path.extname(c.rel).toLowerCase() === '.webp' && Math.max(c.width, c.height) <= MAX_PREPARED_TEXTURE_PX;
    let pxPerCell = c.pxPerCell;
    let largeur = c.width;
    if (copie) {
      fs.copyFileSync(c.plein, webp);
    } else {
      const r = await resample(c.plein, c.pxPerCell, {
        sourcePxPerCell: c.pxPerCell,
        widthCells: c.widthCells,
        heightCells: c.heightCells,
        outputPath: webp,
      });
      pxPerCell = r.pxPerCell;
      largeur = r.width;
      warnings.push(...r.warnings.map((w) => `« ${c.name} » : ${w}`));
    }
    await resample(webp, THUMB_WIDTH_PX, {
      sourcePxPerCell: largeur,
      outputPath: path.join(manifest.output, `${c.id}.thumb.webp`),
    });

    const level = createLevel({
      id: c.id,
      name: c.name,
      order: 0,
      imageUrl: `${c.id}.webp`,
      pxPerCell,
      widthCells: c.widthCells,
      heightCells: c.heightCells,
      grid: { type: 'square', offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: true },
      walls: [],
      portals: [],
      lights: [],
      ambient: { level: 1, baked: false },
    });
    const campaign = createCampaign({ campaignId: `campaign-${c.id}`, name: c.name, levels: [level] });
    const erreurs = validateCampaign(campaign);
    if (erreurs.length > 0) throw new Error(`Scène « ${c.name} » invalide : ${erreurs.join('; ')}`);
    ecrireJsonAtomique(path.join(manifest.output, `${c.id}.scene.json`), campaign);

    const hash = crypto.createHash('sha256').update(fs.readFileSync(c.plein)).digest('hex');
    maps.push({
      id: c.id,
      name: c.name,
      ...(c.folder ? { folder: c.folder } : {}),
      sourceUrl: `${c.id}.webp`,
      sceneUrl: `${c.id}.scene.json`,
      imageUrl: `${c.id}.webp`,
      thumbUrl: `${c.id}.thumb.webp`,
      sourceHash: `sha256-${hash}`,
      levelCount: 1,
      features: { walls: 0, portals: 0, lights: 0, bakedLighting: false, animated: false },
    });
    cartes.push({
      id: c.id,
      name: c.name,
      folder: c.folder,
      pxPerCell,
      widthCells: c.widthCells,
      heightCells: c.heightCells,
      copie,
    });
  }

  const catalog = { version: 1, maps };
  const erreursCatalogue = validateCatalog(catalog);
  if (erreursCatalogue.length > 0) throw new Error(`Catalogue invalide :\n${erreursCatalogue.join('\n')}`);
  const catalogPath = path.join(manifest.output, 'catalog.json');
  ecrireJsonAtomique(catalogPath, catalog);

  const attendus = new Set(['catalog.json']);
  for (const c of plan) for (const s of ['.webp', '.thumb.webp', '.scene.json']) attendus.add(`${c.id}${s}`);
  const orphelins = fs.readdirSync(manifest.output).filter((f) => !attendus.has(f)).sort();

  return { catalogPath, cartes, orphelins, warnings };
}

// CLI
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const cheminManifeste = process.argv[2];
  if (!cheminManifeste) {
    console.error('Usage : node scripts/prepare-pack.mjs <manifeste-du-pack.json>');
    process.exit(2);
  }
  /** @type {PackManifest} */
  const manifest = JSON.parse(fs.readFileSync(cheminManifeste, 'utf-8'));
  preparePack(manifest)
    .then((r) => {
      console.log(`\n✓ Pack « ${manifest.name} » : ${r.cartes.length} carte(s) → ${r.catalogPath}`);
      for (const c of r.cartes) {
        console.log(
          `  ${c.id}  ${c.folder ? `${c.folder} / ` : ''}${c.name}  ` +
            `${c.widthCells}×${c.heightCells} cases à ${c.pxPerCell} px (échelle déclarée)` +
            `${c.copie ? '' : ', rééchantillonnée'}`
        );
      }
      if (r.orphelins.length > 0) {
        console.log(`\nFichiers sans source, laissés en place (${r.orphelins.length}) :`);
        for (const f of r.orphelins) console.log(`  ${f}`);
      }
      if (r.warnings.length > 0) {
        console.log('\nAvertissements :');
        for (const w of r.warnings) console.log(` - ${w}`);
      }
    })
    .catch((err) => {
      console.error(`\n✗ ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    });
}
