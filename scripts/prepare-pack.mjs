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
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import {
  createCampaign,
  createLevel,
  validateCampaign,
  normalizeCampaign,
  areLevelsStackCompatible,
} from '../js/core/schema.js';
import { validateCatalog } from '../js/import/catalog.js';
import { parseUvtt } from '../js/import/uvtt.js';
import { ambianceProposee } from '../js/import/ambianceImage.js';
import { resample, imageDimensions, MAX_PREPARED_TEXTURE_PX, WEBP_QUALITY } from './resample.mjs';
import { THUMB_WIDTH_PX, IMAGE_EXTENSIONS } from './prepare-maps.mjs';
import { videoWarnings } from './videoProbe.mjs';
import { extractPoster } from './extract-poster.mjs';

const __filename = fileURLToPath(import.meta.url);

/** Longueur du chemin opaque, en caractères hexadécimaux (96 bits). */
export const OPAQUE_LENGTH = 24;

/**
 * @typedef {object} ImagesPackManifest
 * @property {string} id
 * @property {string} name
 * @property {'images'} [mode]
 * @property {string} source
 * @property {string} output
 * @property {number | Record<string, number>} pxPerCell Obligatoire en mode `'images'` (I-3)
 * @property {string} [retirerPrefixe]
 * @property {number} [quality] Qualité WebP 1..100 (défaut `WEBP_QUALITY` = 90)
 */

/**
 * @typedef {object} UvttPackManifest
 * @property {string} id
 * @property {string} name
 * @property {'uvtt-packs'} mode Mode `.uvtt` multi-étages + `.zip` + `.webm` (J-3)
 * @property {string} source
 * @property {string} output
 * @property {number} [quality] Qualité WebP 1..100 (défaut `WEBP_QUALITY` = 90 ; D2 : test à l'aveugle q80 vs q90)
 * @property {string[]} [only] Limite la préparation aux sous-dossiers nommés
 * @property {boolean} [ambianceDepuisImage] Propose l'ambiante depuis la luminance de l'image lorsque l'exportateur écrit un `ambient_light` constant (ex. Roll20/Czepeku) ; toujours tracé au rapport
 * @property {boolean} [includeZipVariants] Inclut toutes les variantes visuelles des archives `.zip` (défaut `true`, D5-A)
 * @property {boolean} [emitStructuralUvttAsScenes] Émet les `.uvtt` structurels alternatifs (ex. `fortified.uvtt`) comme scènes autonomes (défaut `true`)
 * @property {boolean} [clampOutOfBoundsLights] Si `true`, borne explicitement les lumières hors-cadre avec avertissement au rapport ; `false` par défaut (refus bruyant)
 * @property {string} [linksDir] Dossier source conservant les `<slug>.links.json` hors de `output` (survit aux régénérations)
 * @property {Record<string, import('../js/core/types.js').Link[]>} [links] Liaisons par slug de carte
 * @property {boolean} [skipExisting] Si `true`, ne ré-encode pas un `.webp` / `.thumb.webp` / `.webm` déjà présent dans `output`
 */

/** @typedef {ImagesPackManifest | UvttPackManifest} PackManifest */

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
 * @param {ImagesPackManifest['pxPerCell']} declaree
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
  const mode = m.mode ?? 'images';
  if (mode !== 'images' && mode !== 'uvtt-packs') {
    erreurs.push(`manifeste : mode invalide « ${mode} » ('images' ou 'uvtt-packs' attendu)`);
  }
  if (mode === 'images') {
    const px = m.pxPerCell;
    const tableOk =
      px && typeof px === 'object' && !Array.isArray(px) && Object.keys(px).length > 0 &&
      Object.entries(px).every(([k, v]) => /^\d+x\d+$/.test(k) && Number.isInteger(v) && v > 0);
    if (!(Number.isInteger(px) && px > 0) && !tableOk) {
      erreurs.push('manifeste : pxPerCell déclaré obligatoire (entier, ou table « largeurxhauteur » → entier)');
    }
  }
  if (m.retirerPrefixe !== undefined && typeof m.retirerPrefixe !== 'string') {
    erreurs.push('manifeste : retirerPrefixe doit être une chaîne');
  }
  if (m.quality !== undefined && (!Number.isInteger(m.quality) || m.quality < 1 || m.quality > 100)) {
    erreurs.push('manifeste : quality doit être un entier entre 1 et 100');
  }
  if (m.only !== undefined && (!Array.isArray(m.only) || !m.only.every((/** @type {any} */ s) => typeof s === 'string' && s.trim() !== ''))) {
    erreurs.push('manifeste : only doit être un tableau de noms de sous-dossiers');
  }
  for (const boolField of ['ambianceDepuisImage', 'includeZipVariants', 'emitStructuralUvttAsScenes', 'clampOutOfBoundsLights', 'skipExisting']) {
    if (m[boolField] !== undefined && typeof m[boolField] !== 'boolean') {
      erreurs.push(`manifeste : ${boolField} doit être un booléen`);
    }
  }
  if (m.linksDir !== undefined && (typeof m.linksDir !== 'string' || m.linksDir.trim() === '')) {
    erreurs.push('manifeste : linksDir doit être une chaîne non vide');
  }
  return erreurs;
}

// ── Lecture ZIP sans dépendance ni fichier temporaire sur C: (node:zlib + fs) ────────────────

/**
 * @typedef {{ name: string, method: number, compressedSize: number, uncompressedSize: number, localHeaderOffset: number }} ZipEntryInfo
 */

/**
 * Lit l'index du répertoire central d'une archive `.zip` sans charger le fichier entier en mémoire.
 * Gère Store (0), Deflate (8) et les champs étendus ZIP64 (0x0001).
 *
 * @param {string} zipPath
 * @returns {ZipEntryInfo[]}
 */
export function readZipIndex(zipPath) {
  const fd = fs.openSync(zipPath, 'r');
  try {
    const fileSize = fs.fstatSync(fd).size;
    // EOCD occupe au moins 22 octets + commentaire de 65535 octets max.
    const tailSize = Math.min(fileSize, 65557);
    const tail = Buffer.alloc(tailSize);
    fs.readSync(fd, tail, 0, tailSize, fileSize - tailSize);

    let eocdPos = -1;
    for (let i = tailSize - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) {
        eocdPos = i;
        break;
      }
    }
    if (eocdPos < 0) throw new Error(`Archive ZIP invalide (EOCD introuvable) : ${zipPath}`);

    let cdSize = tail.readUInt32LE(eocdPos + 12);
    let cdOffset = tail.readUInt32LE(eocdPos + 16);
    if (cdOffset === 0xffffffff || cdSize === 0xffffffff) {
      // ZIP64 End of Central Directory Locator (20 octets juste avant EOCD)
      const locPos = eocdPos - 20;
      if (locPos < 0 || tail.readUInt32LE(locPos) !== 0x07064b50) {
        throw new Error(`Archive ZIP64 incomplète : ${zipPath}`);
      }
      const z64Offset = Number(tail.readBigUInt64LE(locPos + 8));
      const z64 = Buffer.alloc(56);
      fs.readSync(fd, z64, 0, 56, z64Offset);
      if (z64.readUInt32LE(0) !== 0x06064b50) {
        throw new Error(`En-tête ZIP64 invalide : ${zipPath}`);
      }
      cdSize = Number(z64.readBigUInt64LE(40));
      cdOffset = Number(z64.readBigUInt64LE(48));
    }

    const cdBuf = Buffer.alloc(cdSize);
    fs.readSync(fd, cdBuf, 0, cdSize, cdOffset);

    /** @type {ZipEntryInfo[]} */
    const entries = [];
    let pos = 0;
    while (pos + 46 <= cdBuf.length) {
      if (cdBuf.readUInt32LE(pos) !== 0x02014b50) break;
      const method = cdBuf.readUInt16LE(pos + 10);
      let compressedSize = cdBuf.readUInt32LE(pos + 20);
      let uncompressedSize = cdBuf.readUInt32LE(pos + 24);
      const nameLen = cdBuf.readUInt16LE(pos + 28);
      const extraLen = cdBuf.readUInt16LE(pos + 30);
      const commentLen = cdBuf.readUInt16LE(pos + 32);
      let localHeaderOffset = cdBuf.readUInt32LE(pos + 42);
      const name = cdBuf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');

      // Extra field ZIP64 (0x0001) si un champ est à 0xFFFFFFFF
      if (
        compressedSize === 0xffffffff ||
        uncompressedSize === 0xffffffff ||
        localHeaderOffset === 0xffffffff
      ) {
        let ep = pos + 46 + nameLen;
        const epEnd = ep + extraLen;
        while (ep + 4 <= epEnd) {
          const tag = cdBuf.readUInt16LE(ep);
          const sz = cdBuf.readUInt16LE(ep + 2);
          ep += 4;
          if (tag === 0x0001) {
            let zp = ep;
            if (uncompressedSize === 0xffffffff && zp + 8 <= ep + sz) {
              uncompressedSize = Number(cdBuf.readBigUInt64LE(zp));
              zp += 8;
            }
            if (compressedSize === 0xffffffff && zp + 8 <= ep + sz) {
              compressedSize = Number(cdBuf.readBigUInt64LE(zp));
              zp += 8;
            }
            if (localHeaderOffset === 0xffffffff && zp + 8 <= ep + sz) {
              localHeaderOffset = Number(cdBuf.readBigUInt64LE(zp));
            }
            break;
          }
          ep += sz;
        }
      }

      if (!name.endsWith('/') && uncompressedSize > 0) {
        entries.push({ name, method, compressedSize, uncompressedSize, localHeaderOffset });
      }
      pos += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Extrait une entrée unique d'une archive `.zip` directement en mémoire (`Buffer`).
 *
 * @param {string} zipPath
 * @param {ZipEntryInfo} entry
 * @returns {Buffer}
 */
export function readZipEntry(zipPath, entry) {
  const fd = fs.openSync(zipPath, 'r');
  try {
    const lh = Buffer.alloc(30);
    fs.readSync(fd, lh, 0, 30, entry.localHeaderOffset);
    if (lh.readUInt32LE(0) !== 0x04034b50) {
      throw new Error(`En-tête local ZIP invalide pour « ${entry.name} »`);
    }
    const nameLen = lh.readUInt16LE(26);
    const extraLen = lh.readUInt16LE(28);
    const dataOffset = entry.localHeaderOffset + 30 + nameLen + extraLen;
    const raw = Buffer.alloc(entry.compressedSize);
    fs.readSync(fd, raw, 0, entry.compressedSize, dataOffset);
    if (entry.method === 0) return raw;
    if (entry.method === 8) return zlib.inflateRawSync(raw);
    throw new Error(`Méthode de compression ZIP non supportée (${entry.method}) pour « ${entry.name} »`);
  } finally {
    fs.closeSync(fd);
  }
}

// ── Classification des fichiers d'un pack .uvtt (étages, variantes, découpes, WebM) ──────────

/**
 * Un fichier d'archive ZIP est-il une découpe transparente d'étage (Chantier C) plutôt qu'une
 * variante plein cadre ?
 *
 * @param {string} fileName
 * @returns {boolean}
 */
export function isCutoutFileName(fileName) {
  const base = path.posix.basename(fileName);
  return /(?:^|[_-])(?:tile|transparent|no[_-]?bg)\.(?:png|webp)$/i.test(base);
}

/**
 * Normalise une chaîne en jetons minuscules ASCII pour apparier les noms de fichiers ZIP / WebM / UVTT.
 *
 * @param {string} text
 * @returns {string}
 */
function slugTokens(text) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Transforme un slug anglais/mixte en libellé clair lisible dans le panneau MJ.
 *
 * @param {string} raw
 * @returns {string}
 */
export function humanizeLabel(raw) {
  const tokens = slugTokens(raw).split('-').filter(Boolean);
  if (tokens.length === 0) return raw;
  return tokens
    .map((t) => {
      if (t === 'hd') return 'HD';
      if (/^\d+$/.test(t)) return String(Number(t));
      return t[0].toUpperCase() + t.slice(1);
    })
    .join(' ');
}

/**
 * Rang d'empilement d'un étage à partir du nom de son `.uvtt`, ou `null` s'il ne s'agit pas d'un
 * étage reconnu (variante structurelle comme `fortified` ou `natural-day`).
 *
 * @param {string} stem nom du `.uvtt` sans extension
 * @returns {{ rank: number, groupKey: string, isFloor: boolean, isPrimary: boolean }}
 */
export function floorInfoFromUvttStem(stem) {
  const slug = slugTokens(stem);
  // Retirer un éventuel suffixe d'éclairage de base (`-day`, `-night`) pour obtenir la clé d'étage.
  const withoutTime = slug.replace(/-(?:day|night|dawn|dusk)$/, '');

  const floorMatch = /(?:^|-)floor-0*(\d+)$/.exec(withoutTime) || /(?:^|-)level-0*(\d+)$/.exec(withoutTime);
  if (floorMatch) {
    const n = Number(floorMatch[1]);
    return { rank: n, groupKey: withoutTime, isFloor: true, isPrimary: false };
  }
  const interiorMatch = /^interior(?:-(.*))?$/.exec(withoutTime);
  if (interiorMatch) {
    return { rank: 1, groupKey: withoutTime, isFloor: true, isPrimary: false };
  }
  if (/^(?:basement|cellar|crypt|underground|sublevel|sous-sol|cave)(?:-|$)/.test(withoutTime)) {
    const sub = /0*(\d+)$/.exec(withoutTime);
    return { rank: -(sub ? Number(sub[1]) : 1), groupKey: withoutTime, isFloor: true, isPrimary: false };
  }
  if (/^(?:roof|rooftop|attic|top|upper|toit|grenier)(?:-|$)/.test(withoutTime)) {
    return { rank: 90, groupKey: withoutTime, isFloor: true, isPrimary: false };
  }
  if (/^(?:original|exterior|outside|ground|rdc)(?:-|$)/.test(withoutTime)) {
    return { rank: 0, groupKey: withoutTime, isFloor: true, isPrimary: true };
  }
  return { rank: 0, groupKey: withoutTime, isFloor: false, isPrimary: false };
}

/**
 * Classe les fichiers `.uvtt` d'un dossier de pack en :
 * - `primaryFloors` : étages de la scène principale, triés du bas vers le haut (`order: 0..N-1`)
 * - `structuralAlternates` : `.uvtt` structurels alternatifs (ex. `fortified.uvtt`, `natural-day.uvtt`)
 *
 * @param {string[]} uvttFileNames noms de fichiers `.uvtt` (sans chemin)
 * @returns {{ primaryFloors: { file: string, stem: string, groupKey: string, rank: number }[], structuralAlternates: { file: string, stem: string, groupKey: string }[] }}
 */
export function classifyPackUvtts(uvttFileNames) {
  const items = uvttFileNames
    .slice()
    .sort()
    .map((file) => {
      const stem = file.replace(/\.[^.]+$/, '');
      const info = floorInfoFromUvttStem(stem);
      return { file, stem, ...info };
    });

  if (items.length <= 1) {
    return {
      primaryFloors: items.map((x) => ({ file: x.file, stem: x.stem, groupKey: x.groupKey, rank: 0 })),
      structuralAlternates: [],
    };
  }

  const hasExplicitPrimary = items.some((x) => x.isPrimary);
  const floors = items.filter((x) => x.isFloor);
  if (floors.length === 0) {
    // Aucun marqueur d'étage : le premier (préférence `*-day`) est la scène principale, les autres des variantes structurelles.
    const dayFirst = items.find((x) => /-day$/i.test(x.stem)) ?? items[0];
    return {
      primaryFloors: [{ file: dayFirst.file, stem: dayFirst.stem, groupKey: dayFirst.groupKey, rank: 0 }],
      structuralAlternates: items
        .filter((x) => x.file !== dayFirst.file)
        .map((x) => ({ file: x.file, stem: x.stem, groupKey: x.groupKey })),
    };
  }

  // Si un dossier a `interior-floor-01` sans `original-*`, promouvoir le premier non-étage éventuel ou garder les étages seuls.
  const selectedFloors = [...floors];
  if (!hasExplicitPrimary) {
    const nonFloorDay = items.find((x) => !x.isFloor && /-day$/i.test(x.stem));
    if (nonFloorDay) selectedFloors.unshift({ ...nonFloorDay, rank: 0, isPrimary: true });
  }
  const floorFiles = new Set(selectedFloors.map((x) => x.file));
  selectedFloors.sort((a, b) => a.rank - b.rank || a.stem.localeCompare(b.stem));

  // Dédupliquer sur un même `groupKey` (ex. `original-day.uvtt` + `original-night.uvtt` : garder `-day` en primaire, l'autre en alternatif/variante).
  /** @type {{ file: string, stem: string, groupKey: string, rank: number }[]} */
  const primaryFloors = [];
  /** @type {Set<string>} */
  const seenGroups = new Set();
  const preferredOrder = selectedFloors.slice().sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    const aDay = /-day$/i.test(a.stem) ? 0 : 1;
    const bDay = /-day$/i.test(b.stem) ? 0 : 1;
    return aDay - bDay || a.stem.localeCompare(b.stem);
  });
  for (const item of preferredOrder) {
    if (!seenGroups.has(item.groupKey)) {
      seenGroups.add(item.groupKey);
      primaryFloors.push({ file: item.file, stem: item.stem, groupKey: item.groupKey, rank: item.rank });
    } else {
      floorFiles.delete(item.file);
    }
  }

  const structuralAlternates = items
    .filter((x) => !floorFiles.has(x.file))
    .map((x) => ({ file: x.file, stem: x.stem, groupKey: x.groupKey }));

  return { primaryFloors, structuralAlternates };
}

/**
 * Moment de la journée (J-9) lu dans une clé de variante Czepeku : `day` ou `night` exactement,
 * rien d'autre n'est deviné (`dawn`, `rain`… restent des habillages).
 *
 * @param {string} key
 * @returns {{ moment?: 'day'|'night' }}
 */
export function momentFromVariantKey(key) {
  return key === 'day' || key === 'night' ? { moment: key } : {};
}

/**
 * Géométrie déclarée d'un `.uvtt` (taille, origine, résolution), pour comparer deux étages.
 *
 * @param {string} rawJson contenu du `.uvtt`
 * @returns {{ sizeX: number, sizeY: number, originX: number, originY: number, ppg: number } | null}
 */
export function readUvttResolution(rawJson) {
  let r;
  try {
    r = JSON.parse(rawJson)?.resolution;
  } catch {
    return null;
  }
  if (!r || !r.map_size) return null;
  const n = (/** @type {any} */ v) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
  return {
    sizeX: n(r.map_size.x),
    sizeY: n(r.map_size.y),
    originX: r.map_origin ? n(r.map_origin.x) : 0,
    originY: r.map_origin ? n(r.map_origin.y) : 0,
    ppg: n(r.pixels_per_grid),
  };
}

/**
 * Arbitrage du 15/12/2026 (ordre des étages Czepeku) : quand un `interior-floor-01` couvre
 * exactement la même carte que la vue `original` (même taille, même origine, même résolution),
 * c'est le vrai rez-de-chaussée — la vue `original` n'est que le même village vu avec ses toits.
 * Le rez-de-chaussée devient alors la base de la pile (rang 0) et la vue toits sort de la pile
 * (elle deviendra une variante visuelle de la base). Si la géométrie diffère, ou si l'un des deux
 * manque, rien n'est deviné : l'ordre reste inchangé.
 *
 * @template {{ file: string, stem: string, groupKey: string, rank: number }} F
 * @param {F[]} primaryFloors étages triés du bas vers le haut (`classifyPackUvtts`)
 * @param {(file: string) => ReturnType<typeof readUvttResolution>} resolutionOf
 * @returns {{ floors: F[], roof: F | null, base: F | null }}
 */
export function promoteGroundFloorUnderRoofs(primaryFloors, resolutionOf) {
  const unchanged = { floors: primaryFloors, roof: null, base: null };
  const ground = primaryFloors.filter((f) => f.rank === 0);
  if (ground.length !== 1 || !/^(?:original|exterior|outside)$/.test(ground[0].groupKey)) return unchanged;
  const firstFloor = primaryFloors.find((f) => f.rank === 1 && /(?:^|-)(?:floor|level)-0*1$/.test(f.groupKey));
  if (!firstFloor) return unchanged;
  const a = resolutionOf(ground[0].file);
  const b = resolutionOf(firstFloor.file);
  if (!a || !b) return unchanged;
  const keys = /** @type {const} */ (['sizeX', 'sizeY', 'originX', 'originY', 'ppg']);
  if (keys.some((k) => !Number.isFinite(a[k]) || !(Math.abs(a[k] - b[k]) <= 1e-6))) return unchanged;
  const roof = ground[0];
  const base = { ...firstFloor, rank: 0 };
  const floors = primaryFloors.filter((f) => f !== roof).map((f) => (f === firstFloor ? base : f));
  return { floors, roof, base };
}

/**
 * Range la vue toits comme variantes purement visuelles de l'étage de base (amendement J-1 :
 * aucun mur, porte ni lumière de la vue toits n'est repris).
 *
 * Chaque variante de la vue toits existe en version « toits fermés » (l'image seule, identifiant
 * `toits-…`). Arbitrage J-11 du 17/12/2026 : chaque **habillage** fixe (sans moment ni vidéo —
 * hiver, pluie…) existe aussi en version **intérieurs ouverts** : la même image, avec par-dessus la
 * découpe du rez-de-chaussée (`overlayImageUrl`). Cette découpe est l'intérieur propre de
 * l'habillage si la source en fournit un (sombre, massacre), sinon celle du jour, doublée de celle
 * de la nuit (`overlayNightImageUrl`) quand elle existe. Sans découpe de jour, rien n'est deviné :
 * pas de version ouverte, et c'est signalé.
 *
 * @param {import('../js/core/types.js').Level} base
 * @param {import('../js/core/types.js').Level} roof
 * @param {Map<string, string>} [interiors] découpes du rez-de-chaussée par clé (`day`, `night`, `dark`…)
 * @returns {string[]} avertissements
 */
export function mergeRoofVariantsIntoBase(base, roof, interiors = new Map()) {
  /** @type {string[]} */
  const warnings = [];
  /** @param {import('../js/core/types.js').Level} l */
  const variantsOf = (l) =>
    Array.isArray(l.variants) && l.variants.length > 0
      ? l.variants
      : [{ id: l.id, label: 'Original', imageUrl: l.imageUrl, videoUrl: l.videoUrl ?? null }];
  const own = variantsOf(base);
  const ids = new Set(own.map((v) => v.id));
  /** @param {string} wanted */
  const uniqueId = (wanted) => {
    let id = wanted;
    for (let i = 2; ids.has(id); i++) id = `${wanted}-${i}`;
    ids.add(id);
    return id;
  };
  const dayInterior = interiors.get('day') ?? null;
  const nightInterior = interiors.get('night') ?? null;
  /** @type {import('../js/core/types.js').LevelVariant[]} */
  const opened = [];
  /** @type {import('../js/core/types.js').LevelVariant[]} */
  const closed = [];
  for (const v of variantsOf(roof)) {
    const isHabillage = !v.moment && !v.videoUrl;
    if (isHabillage) {
      const ownInterior = interiors.get(v.id) ?? null;
      if (ownInterior || dayInterior) {
        // Sans `moment` : un habillage, que l'ambiance remplace (J-10).
        opened.push({
          id: uniqueId(v.id),
          label: v.label,
          imageUrl: v.imageUrl,
          videoUrl: null,
          overlayImageUrl: ownInterior ?? dayInterior,
          ...(!ownInterior && nightInterior ? { overlayNightImageUrl: nightInterior } : {}),
        });
      } else {
        warnings.push(`habillage « ${v.id} » : aucune découpe de jour du rez-de-chaussée, pas de version intérieurs ouverts`);
      }
    }
    // Sans `moment` : la vue toits est un habillage du RDC, jamais choisie par l'ambiance (J-9).
    closed.push({
      id: uniqueId(`toits-${v.id}`),
      label: `${v.label} — toits fermés`,
      imageUrl: v.imageUrl,
      videoUrl: v.videoUrl ?? null,
    });
  }
  // J-13 : chaque variante de la base sait quelle vue toits peindre quand la table est à l'étage.
  // Un habillage (ouvert ou fermé) : sa propre image. Une variante jour / nuit de la base : la vue
  // toits du même moment, animée si elle existe, sinon l'image fixe de ce moment. Sinon : rien.
  /** @param {import('../js/core/types.js').LevelVariant} v */
  const keyOf = (v) => (v.moment ? `${v.moment}${v.videoUrl ? '-anim' : ''}` : null);
  const roofs = variantsOf(roof);
  const ownWithRoof = own.map((v) => {
    const key = keyOf(v);
    if (!key || !v.moment) return v;
    const match =
      roofs.find((r) => keyOf(r) === key) ?? roofs.find((r) => keyOf(r) === v.moment);
    return match ? { ...v, roofImageUrl: match.imageUrl } : v;
  });
  for (const v of [...opened, ...closed]) v.roofImageUrl = v.imageUrl;
  base.variants = [...ownWithRoof, ...opened, ...closed];
  if (!base.activeVariantId || !ids.has(base.activeVariantId)) base.activeVariantId = own[0].id;
  return warnings;
}

/**
 * Retire le préfixe `GL_<NomDeCarte>_` typique des archives Gridless Czepeku.
 *
 * @param {string} fileName
 * @param {string} packSlug
 * @returns {string} suffixe normalisé en slug (ex. `"interior-floor-01-night"` ou `"rain"`)
 */
export function stripPackAssetPrefix(fileName, packSlug) {
  const base = path.posix.basename(fileName).replace(/\.[^.]+$/, '');
  const withoutCutout = base.replace(/(?:[_-])(?:tile|transparent|no[_-]?bg)$/i, '');
  const withoutHd = withoutCutout.replace(/(?:[_-])hd$/i, '');
  const withoutGl = withoutHd.replace(/^GL_/i, '');
  const slugFull = slugTokens(withoutGl);
  const compactPack = slugTokens(packSlug).replace(/-/g, '');
  // Essayer d'abord le préfixe avec tirets, puis la forme CamelCase compacte (`HeartOfTheVillage`).
  const slugPack = slugTokens(packSlug);
  if (slugFull === slugPack) return 'original';
  if (slugFull.startsWith(`${slugPack}-`)) return slugFull.slice(slugPack.length + 1);
  if (slugFull.startsWith(`${compactPack}-`)) return slugFull.slice(compactPack.length + 1);
  // Retirer un premier segment collé qui correspond exactement au nom de carte sans tirets.
  const firstDash = slugFull.indexOf('-');
  if (firstDash > 0 && slugFull.slice(0, firstDash) === compactPack) {
    return slugFull.slice(firstDash + 1);
  }
  return slugFull;
}

/**
 * Apparie un asset (image ZIP ou WebM) à l'un des groupes d'étages / scènes connus du pack.
 *
 * @param {string} suffixSlug résultat de `stripPackAssetPrefix`
 * @param {{ groupKey: string, isDefault?: boolean }[]} targets
 * @returns {{ groupKey: string, variantKey: string } | null}
 */
export function matchSuffixToGroup(suffixSlug, targets) {
  // Trier les clés les plus longues d'abord pour qu'`interior-floor-01` gagne avant `interior`.
  const sorted = targets.slice().sort((a, b) => b.groupKey.length - a.groupKey.length);
  for (const t of sorted) {
    if (suffixSlug === t.groupKey) {
      return { groupKey: t.groupKey, variantKey: t.groupKey };
    }
    if (suffixSlug.startsWith(`${t.groupKey}-`)) {
      const rest = suffixSlug.slice(t.groupKey.length + 1);
      return { groupKey: t.groupKey, variantKey: rest || t.groupKey };
    }
  }
  const fallback = targets.find((t) => t.isDefault);
  if (fallback) {
    return { groupKey: fallback.groupKey, variantKey: suffixSlug };
  }
  return null;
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

  if (manifest.mode === 'uvtt-packs') {
    return prepareUvttPacks(manifest);
  }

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
        quality: manifest.quality ?? WEBP_QUALITY,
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

  const catalog = { version: 1, relativeToCatalog: true, maps };
  const erreursCatalogue = validateCatalog(catalog);
  if (erreursCatalogue.length > 0) throw new Error(`Catalogue invalide :\n${erreursCatalogue.join('\n')}`);
  const catalogPath = path.join(manifest.output, 'catalog.json');
  ecrireJsonAtomique(catalogPath, catalog);

  const attendus = new Set(['catalog.json']);
  for (const c of plan) for (const s of ['.webp', '.thumb.webp', '.scene.json']) attendus.add(`${c.id}${s}`);
  const orphelins = fs.readdirSync(manifest.output).filter((f) => !attendus.has(f)).sort();

  return { catalogPath, cartes, orphelins, warnings };
}

/**
 * Lit les liaisons manuelles persistées à côté des sources (cadrage §2.3) pour qu'elles survivent
 * à toute régénération de `output`.
 *
 * @param {UvttPackManifest} manifest
 * @param {string} slug
 * @returns {import('../js/core/types.js').Link[]}
 */
function readSourceLinks(manifest, slug) {
  if (manifest.links && Array.isArray(manifest.links[slug])) {
    return structuredClone(manifest.links[slug]);
  }
  if (manifest.linksDir) {
    const file = path.join(manifest.linksDir, `${slug}.links.json`);
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
      if (Array.isArray(parsed)) return parsed;
      if (parsed && Array.isArray(parsed.links)) return parsed.links;
    }
  }
  return [];
}

/**
 * Prépare un pack de scènes `.uvtt` multi-étages avec variantes visuelles `.zip`, découpes alpha
 * et fonds animés `.webm` (mode `'uvtt-packs'`, arbitrage D3-A et D5-A).
 *
 * @param {UvttPackManifest} manifest
 */
async function prepareUvttPacks(manifest) {
  const quality = manifest.quality ?? WEBP_QUALITY;
  const includeZip = manifest.includeZipVariants !== false;
  const emitStructural = manifest.emitStructuralUvttAsScenes !== false;
  const clampLights = manifest.clampOutOfBoundsLights === true;
  const skipExisting = manifest.skipExisting === true;

  const subdirs = fs
    .readdirSync(manifest.source, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('_'))
    .map((e) => e.name)
    .sort();
  const selectedSlugs = manifest.only ? subdirs.filter((s) => manifest.only?.includes(s)) : subdirs;
  if (manifest.only) {
    const missing = manifest.only.filter((s) => !subdirs.includes(s));
    if (missing.length > 0) {
      throw new Error(`Dossier(s) introuvable(s) dans ${manifest.source} : ${missing.join(', ')}`);
    }
  }
  if (selectedSlugs.length === 0) {
    throw new Error(`Aucun sous-dossier de carte trouvé dans ${manifest.source}`);
  }

  fs.mkdirSync(manifest.output, { recursive: true });
  /** @type {string[]} */
  const warnings = [];
  /** @type {Set<string>} */
  const attendus = new Set(['catalog.json']);
  /** @type {any[]} */
  const maps = [];
  /** @type {{ id: string, name: string, folder: string | null, pxPerCell: number, widthCells: number, heightCells: number, copie: boolean }[]} */
  const cartes = [];

  for (const slug of selectedSlugs) {
    const packDir = path.join(manifest.source, slug);
    const dirEntries = fs.readdirSync(packDir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
    const uvttFiles = dirEntries.filter((f) => /\.(?:uvtt|dd2vtt|df2vtt)$/i.test(f)).sort();
    if (uvttFiles.length === 0) {
      throw new Error(`Carte « ${slug} » : aucun fichier .uvtt (échelle non déclarée — refus I-3)`);
    }
    const webmFiles = dirEntries.filter((f) => /\.webm$/i.test(f)).sort();
    const zipFiles = includeZip ? dirEntries.filter((f) => /\.zip$/i.test(f)).sort() : [];

    const { primaryFloors, structuralAlternates } = classifyPackUvtts(uvttFiles);

    // Indexer les archives ZIP et classer images plein cadre vs découpes transparentes.
    /** @type {{ zipPath: string, entry: ZipEntryInfo, suffix: string, isCutout: boolean }[]} */
    const zipAssets = [];
    for (const zf of zipFiles) {
      const zipPath = path.join(packDir, zf);
      const entries = readZipIndex(zipPath);
      for (const entry of entries) {
        const ext = path.posix.extname(entry.name).toLowerCase();
        if (!IMAGE_EXTENSIONS.includes(ext)) continue;
        zipAssets.push({
          zipPath,
          entry,
          suffix: stripPackAssetPrefix(entry.name, slug),
          isCutout: isCutoutFileName(entry.name),
        });
      }
    }

    // Le groupe par défaut (pour les variantes non préfixées ex. `Rain`, `Night`) est le rez-de-chaussée
    // (`rank === 0`), jamais un sous-sol (`rank < 0`) qui le précède dans l'ordre vertical.
    const defaultFloorIdx = (() => {
      const groundIdx = primaryFloors.findIndex((f) => f.rank === 0);
      if (groundIdx >= 0) return groundIdx;
      const aboveIdx = primaryFloors.findIndex((f) => f.rank >= 0);
      return aboveIdx >= 0 ? aboveIdx : 0;
    })();
    const allGroups = [
      ...primaryFloors.map((f, i) => ({ groupKey: f.groupKey, isDefault: i === defaultFloorIdx })),
      ...structuralAlternates.map((a) => ({ groupKey: a.groupKey, isDefault: false })),
    ];

    /** @type {Map<string, { full: typeof zipAssets, cutouts: typeof zipAssets, webms: { file: string, variantKey: string }[] }>} */
    const assetsByGroup = new Map();
    for (const g of allGroups) assetsByGroup.set(g.groupKey, { full: [], cutouts: [], webms: [] });

    for (const asset of zipAssets) {
      const matched = matchSuffixToGroup(asset.suffix, allGroups);
      if (!matched) continue;
      const bucket = assetsByGroup.get(matched.groupKey);
      if (!bucket) continue;
      if (asset.isCutout) bucket.cutouts.push(asset);
      else bucket.full.push(asset);
    }

    for (const wf of webmFiles) {
      const suffix = stripPackAssetPrefix(wf, slug);
      const matched = matchSuffixToGroup(suffix, allGroups);
      if (!matched) continue;
      const bucket = assetsByGroup.get(matched.groupKey);
      if (!bucket) continue;
      bucket.webms.push({ file: wf, variantKey: matched.variantKey });
    }

    /**
     * Prépare un étage `.uvtt` avec ses variantes plein cadre, découpes alpha et WebM HD.
     *
     * @param {{ file: string, stem: string, groupKey: string }} spec
     * @param {number} order
     * @param {string} sceneKey
     */
    const buildLevel = async (spec, order, sceneKey) => {
      const uvttPath = path.join(packDir, spec.file);
      const rawJson = fs.readFileSync(uvttPath, 'utf-8');
      const parsed = parseUvtt(rawJson);
      for (const w of parsed.warnings) warnings.push(`« ${slug}/${spec.file} » : ${w}`);

      const level = parsed.level;
      if (clampLights) {
        for (const light of level.lights) {
          const cx = Math.min(Math.max(light.at.cellX, 0), level.widthCells);
          const cy = Math.min(Math.max(light.at.cellY, 0), level.heightCells);
          if (cx !== light.at.cellX || cy !== light.at.cellY) {
            warnings.push(
              `« ${slug}/${spec.file} » : lumière "${light.id}" hors-cadre (${light.at.cellX}, ${light.at.cellY}) bornée à (${cx}, ${cy})`
            );
            light.at = { cellX: cx, cellY: cy };
          }
        }
      }

      const levelLogical = `${sceneKey}/${spec.stem}`;
      const levelOpaque = opaqueId(manifest.id, levelLogical);
      const baseWebpName = `${levelOpaque}.webp`;
      const baseThumbName = `${levelOpaque}.thumb.webp`;
      const baseWebpPath = path.join(manifest.output, baseWebpName);
      const baseThumbPath = path.join(manifest.output, baseThumbName);
      attendus.add(baseWebpName);
      attendus.add(baseThumbName);

      const baseImgRes = await resample(parsed.imageBase64, level.pxPerCell, {
        sourcePxPerCell: level.pxPerCell,
        widthCells: level.widthCells,
        heightCells: level.heightCells,
        quality,
        outputPath: skipExisting && fs.existsSync(baseWebpPath) ? undefined : baseWebpPath,
      });
      for (const w of baseImgRes.warnings) warnings.push(`« ${slug}/${spec.file} » : ${w}`);

      if (!skipExisting || !fs.existsSync(baseThumbPath)) {
        await resample(baseWebpPath, THUMB_WIDTH_PX, {
          sourcePxPerCell: baseImgRes.width,
          quality,
          outputPath: baseThumbPath,
        });
      }

      const ambiance = ambianceProposee(
        baseImgRes.profilLuminance,
        manifest.ambianceDepuisImage ? {} : { niveauDeclare: level.ambient?.level }
      );
      level.ambient = { ...level.ambient, level: ambiance.level };
      warnings.push(`« ${slug}/${spec.stem} » : ambiance ${ambiance.level} (${ambiance.raison})`);

      const originX = level.pxPerCell > 0 ? level.grid.offsetX / level.pxPerCell : 0;
      const originY = level.pxPerCell > 0 ? level.grid.offsetY / level.pxPerCell : 0;
      level.id = spec.stem;
      const floorNum = /^interior-floor-0*(\d+)$/.exec(spec.groupKey);
      level.name = floorNum
        ? `Intérieur — Étage ${Number(floorNum[1])}`
        : spec.groupKey === 'original'
          ? 'Extérieur'
          : humanizeLabel(spec.groupKey);
      level.order = order;
      level.pxPerCell = baseImgRes.pxPerCell;
      level.grid.offsetX = originX * baseImgRes.pxPerCell;
      level.grid.offsetY = originY * baseImgRes.pxPerCell;
      level.imageUrl = baseWebpName;
      level.videoUrl = null;

      // ── Variantes de cet étage : origine explicite en entrée 0 (amendement J-1) ───────────
      const originVariantId = spec.stem;
      const originTimeSuffix = spec.stem.startsWith(`${spec.groupKey}-`)
        ? spec.stem.slice(spec.groupKey.length + 1)
        : spec.stem;
      /** @type {import('../js/core/types.js').LevelVariant[]} */
      const variants = [
        {
          id: originVariantId,
          label: `Original (${humanizeLabel(originTimeSuffix)})`,
          imageUrl: baseWebpName,
          videoUrl: null,
          ...momentFromVariantKey(originTimeSuffix),
        },
      ];
      /** @type {Map<string, import('../js/core/types.js').LevelVariant>} */
      const byVariantKey = new Map();
      byVariantKey.set(spec.stem, variants[0]);
      byVariantKey.set(originTimeSuffix, variants[0]);

      const groupAssets = assetsByGroup.get(spec.groupKey) ?? { full: [], cutouts: [], webms: [] };

      // 1. Découpes transparentes natives (`*_Tile.png`, `*_Transparent.png`, `*_No_Bg.png`) :
      //    JAMAIS mélangées aux variantes plein cadre ; préparées en WebP alpha et attachées via `cutoutImageUrl`.
      /** @type {Map<string, string>} variantKey -> cutoutWebpName */
      const cutoutsByKey = new Map();
      for (const cutout of groupAssets.cutouts) {
        const matched = matchSuffixToGroup(cutout.suffix, [{ groupKey: spec.groupKey, isDefault: true }]);
        const key = matched?.variantKey || cutout.suffix;
        const cutoutOpaque = opaqueId(manifest.id, `${levelLogical}/cutout/${cutout.entry.name}`);
        const cutoutName = `${cutoutOpaque}.webp`;
        const cutoutPath = path.join(manifest.output, cutoutName);
        attendus.add(cutoutName);
        if (!skipExisting || !fs.existsSync(cutoutPath)) {
          const buf = readZipEntry(cutout.zipPath, cutout.entry);
          await resample(buf, baseImgRes.pxPerCell, {
            sourcePxPerCell: level.pxPerCell,
            widthCells: level.widthCells,
            heightCells: level.heightCells,
            quality,
            outputPath: cutoutPath,
          });
        }
        cutoutsByKey.set(key, cutoutName);
      }

      if (cutoutsByKey.has(originTimeSuffix)) {
        const defaultCutout = cutoutsByKey.get(originTimeSuffix);
        variants[0].cutoutImageUrl = defaultCutout;
        // Chantier C (Lot 2) : projeter la découpe par défaut sur l'étage lui-même
        // (y compris lorsqu'un étage n'a qu'une seule variante).
        if (defaultCutout) {
          level.cutoutImageUrl = defaultCutout;
        }
      }

      // 2. Variantes visuelles plein cadre extraites du ZIP
      for (const imgAsset of groupAssets.full.slice().sort((a, b) => a.suffix.localeCompare(b.suffix))) {
        const matched = matchSuffixToGroup(imgAsset.suffix, [{ groupKey: spec.groupKey, isDefault: true }]);
        const varKey = matched?.variantKey || imgAsset.suffix;
        if (byVariantKey.has(varKey) || byVariantKey.has(imgAsset.suffix)) {
          // Déjà représentée par la variante d'origine du `.uvtt`.
          continue;
        }
        const varOpaque = opaqueId(manifest.id, `${levelLogical}/zip/${imgAsset.entry.name}`);
        const varWebpName = `${varOpaque}.webp`;
        const varThumbName = `${varOpaque}.thumb.webp`;
        const varWebpPath = path.join(manifest.output, varWebpName);
        const varThumbPath = path.join(manifest.output, varThumbName);
        attendus.add(varWebpName);
        attendus.add(varThumbName);

        if (!skipExisting || !fs.existsSync(varWebpPath)) {
          const buf = readZipEntry(imgAsset.zipPath, imgAsset.entry);
          const r = await resample(buf, baseImgRes.pxPerCell, {
            sourcePxPerCell: level.pxPerCell,
            widthCells: level.widthCells,
            heightCells: level.heightCells,
            quality,
            outputPath: varWebpPath,
          });
          for (const w of r.warnings) warnings.push(`« ${slug}/${imgAsset.entry.name} » : ${w}`);
        }
        if (!skipExisting || !fs.existsSync(varThumbPath)) {
          await resample(varWebpPath, THUMB_WIDTH_PX, {
            sourcePxPerCell: baseImgRes.width,
            quality,
            outputPath: varThumbPath,
          });
        }

        /** @type {import('../js/core/types.js').LevelVariant} */
        const variant = {
          id: varKey,
          label: humanizeLabel(varKey),
          imageUrl: varWebpName,
          videoUrl: null,
          ...momentFromVariantKey(varKey),
          ...(cutoutsByKey.has(varKey) ? { cutoutImageUrl: cutoutsByKey.get(varKey) } : {}),
        };
        variants.push(variant);
        byVariantKey.set(varKey, variant);
      }

      // 3. Variantes animées WebM HD : utilisent l'image fixe correspondante comme poster si elle
      //    existe, sinon extraient la première image via `extractPoster`.
      for (const webm of groupAssets.webms.slice().sort((a, b) => a.file.localeCompare(b.file))) {
        const srcWebmPath = path.join(packDir, webm.file);
        for (const w of videoWarnings(srcWebmPath)) warnings.push(`« ${slug}/${webm.file} » : ${w}`);

        const webmOpaque = opaqueId(manifest.id, `${levelLogical}/webm/${webm.file}`);
        const webmName = `${webmOpaque}.webm`;
        const webmDestPath = path.join(manifest.output, webmName);
        attendus.add(webmName);
        if (!skipExisting || !fs.existsSync(webmDestPath)) {
          fs.copyFileSync(srcWebmPath, webmDestPath);
        }

        const fixedMatch = byVariantKey.get(webm.variantKey) ?? byVariantKey.get(spec.stem);
        let posterName = fixedMatch?.imageUrl ?? baseWebpName;
        if (!fixedMatch) {
          const posterOpaque = opaqueId(manifest.id, `${levelLogical}/webm-poster/${webm.file}`);
          posterName = `${posterOpaque}.webp`;
          const posterPath = path.join(manifest.output, posterName);
          attendus.add(posterName);
          if (!skipExisting || !fs.existsSync(posterPath)) {
            await extractPoster(srcWebmPath, posterPath, {
              sourcePxPerCell: level.pxPerCell,
              targetPxPerCell: baseImgRes.pxPerCell,
            });
          }
        }

        const baseId = `${webm.variantKey}-webm`;
        let uniqueId = baseId;
        let suffixIdx = 2;
        while (variants.some((v) => v.id === uniqueId)) {
          uniqueId = `${baseId}-${suffixIdx++}`;
        }
        variants.push({
          id: uniqueId,
          label: `${humanizeLabel(webm.variantKey)} (animé)`,
          imageUrl: posterName,
          videoUrl: webmName,
          ...momentFromVariantKey(webm.variantKey),
          ...(fixedMatch?.cutoutImageUrl ? { cutoutImageUrl: fixedMatch.cutoutImageUrl } : {}),
        });
      }

      if (variants.length >= 2) {
        level.variants = variants;
        level.activeVariantId = variants[0].id;
      }

      const sourceHash = crypto.createHash('sha256').update(rawJson).digest('hex');
      return {
        level,
        cutouts: cutoutsByKey,
        thumbUrl: baseThumbName,
        sourceHash,
        updatedAt: Math.floor(fs.statSync(uvttPath).mtimeMs),
      };
    };

    /**
     * Émet une scène complète (`scene.json` + entrée de catalogue) pour un ensemble d'étages.
     *
     * @param {string} sceneKey
     * @param {string} sceneName
     * @param {string | null} folder
     * @param {{ file: string, stem: string, groupKey: string }[]} floorSpecs
     * @param {import('../js/core/types.js').Link[]} links
     * @param {{ file: string, stem: string, groupKey: string } | null} [roofSpec] vue toits rangée
     *   en variantes du rez-de-chaussée `baseStem` (arbitrage du 15/12/2026), jamais en étage
     * @param {string | null} [baseStem]
     */
    const emitScene = async (sceneKey, sceneName, folder, floorSpecs, links, roofSpec = null, baseStem = null) => {
      const built = [];
      for (let i = 0; i < floorSpecs.length; i++) {
        built.push(await buildLevel(floorSpecs[i], i, sceneKey));
      }
      const baseIdx = floorSpecs.findIndex((f) => f.stem === baseStem);
      if (roofSpec && baseIdx >= 0) {
        const roofBuilt = await buildLevel(roofSpec, baseIdx, sceneKey);
        for (const w of mergeRoofVariantsIntoBase(built[baseIdx].level, roofBuilt.level, built[baseIdx].cutouts)) {
          warnings.push(`« ${slug} » : ${w}`);
        }
        built[baseIdx].level.name = 'Rez-de-chaussée';
      }
      // Chantier C (Lot 2) : enchaîner `stackOverLevelId` sur les étages supérieurs dotés d'une
      // découpe native et partageant exactement la même géométrie que l'étage précédent (hors
      // sous-sols / caves, ni au-dessus d'eux).
      const isUndergroundGroup = (/** @type {string} */ gk) =>
        /(?:basement|cellar|cave|crypt|sewer|underground|dungeon)/i.test(gk);
      for (let i = 1; i < built.length; i++) {
        const upper = built[i].level;
        const lower = built[i - 1].level;
        if (
          !isUndergroundGroup(floorSpecs[i].groupKey) &&
          !isUndergroundGroup(floorSpecs[i - 1].groupKey) &&
          typeof upper.cutoutImageUrl === 'string' &&
          upper.cutoutImageUrl !== '' &&
          areLevelsStackCompatible(upper, lower)
        ) {
          upper.stackOverLevelId = lower.id;
        }
      }
      const sceneOpaque = opaqueId(manifest.id, `scene/${sceneKey}`);
      const sceneFileName = `${sceneOpaque}.scene.json`;
      attendus.add(sceneFileName);

      const campaign = normalizeCampaign(
        createCampaign({
          campaignId: `campaign-${sceneOpaque}`,
          name: sceneName,
          levels: built.map((b) => b.level),
          links,
        })
      );
      const errs = validateCampaign(campaign);
      if (errs.length > 0) {
        throw new Error(`Scène « ${sceneName} » invalide : ${errs.join(' ; ')}`);
      }
      ecrireJsonAtomique(path.join(manifest.output, sceneFileName), campaign);

      const totalWalls = campaign.levels.reduce((/** @type {number} */ s, /** @type {any} */ l) => s + l.walls.length, 0);
      const totalPortals = campaign.levels.reduce((/** @type {number} */ s, /** @type {any} */ l) => s + l.portals.length, 0);
      const totalLights = campaign.levels.reduce((/** @type {number} */ s, /** @type {any} */ l) => s + l.lights.length, 0);
      const bakedLighting = campaign.levels.some((/** @type {any} */ l) => Boolean(l.ambient?.baked));
      const animated = campaign.levels.some(
        (/** @type {any} */ l) =>
          l.videoUrl !== null || (Array.isArray(l.variants) && l.variants.some((/** @type {any} */ v) => Boolean(v.videoUrl)))
      );

      maps.push({
        id: sceneOpaque,
        name: sceneName,
        ...(folder ? { folder } : {}),
        sourceUrl: built[0].level.imageUrl,
        sceneUrl: sceneFileName,
        imageUrl: built[0].level.imageUrl,
        thumbUrl: built[0].thumbUrl,
        levels: built.map((b) => ({
          levelId: b.level.id,
          name: b.level.name,
          thumbUrl: b.thumbUrl,
          gridType: b.level.grid.type,
          source: /** @type {const} */ ('uvtt'),
          updatedAt: b.updatedAt,
          features: {
            walls: b.level.walls.length,
            portals: b.level.portals.length,
            lights: b.level.lights.length,
          },
        })),
        sourceHash: `sha256-${built[0].sourceHash}`,
        levelCount: built.length,
        features: { walls: totalWalls, portals: totalPortals, lights: totalLights, bakedLighting, animated },
      });
      cartes.push({
        id: sceneOpaque,
        name: sceneName,
        folder,
        pxPerCell: built[0].level.pxPerCell,
        widthCells: built[0].level.widthCells,
        heightCells: built[0].level.heightCells,
        copie: false,
      });
    };

    const primaryName = humanizeLabel(slug);
    const primaryLinks = readSourceLinks(manifest, slug);
    const { floors: sceneFloors, roof, base: groundFloor } = promoteGroundFloorUnderRoofs(primaryFloors, (file) =>
      readUvttResolution(fs.readFileSync(path.join(packDir, file), 'utf-8'))
    );
    await emitScene(slug, primaryName, null, sceneFloors, primaryLinks, roof, groundFloor?.stem ?? null);

    if (emitStructural) {
      for (const alt of structuralAlternates) {
        const altName = `${primaryName} — ${humanizeLabel(alt.groupKey)}`;
        await emitScene(`${slug}/${alt.stem}`, altName, primaryName, [alt], []);
      }
    }
  }

  const catalog = { version: 1, relativeToCatalog: true, maps };
  const erreursCatalogue = validateCatalog(catalog);
  if (erreursCatalogue.length > 0) throw new Error(`Catalogue invalide :\n${erreursCatalogue.join('\n')}`);
  const catalogPath = path.join(manifest.output, 'catalog.json');
  ecrireJsonAtomique(catalogPath, catalog);

  const orphelins = fs.readdirSync(manifest.output).filter((f) => !attendus.has(f)).sort();
  return { catalogPath, cartes, orphelins, warnings };
}

// CLI (`realpathSync` gère aussi les jonctions/liens symboliques Windows comme les worktrees).
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(__filename)) {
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
