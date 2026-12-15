// @ts-check
import { isPersistableAssetUrl } from '../core/schema.js';

/**
 * @typedef {import('../core/types.js').Campaign} Campaign
 * @typedef {import('../core/types.js').SceneLibraryEntry} SceneLibraryEntry
 */

/**
 * @typedef {object} CatalogMap
 * @property {string} id - Identifiant unique et stable
 * @property {string} name - Nom affiché de la carte
 * @property {string} sourceUrl - URL relative du fichier UVTT source
 * @property {string} sceneUrl - URL relative du JSON de scène
 * @property {string} imageUrl - URL relative de l'image (WebP, PNG, etc.)
 * @property {string} [thumbUrl] - URL relative de la vignette du premier étage, 320 px de large.
 *   **Optionnel** : les catalogues publiés avant la tranche C-1 n'en portent pas.
 * @property {string} [folder] - Dossier d'affichage de la carte dans la bibliothèque.
 *   **Optionnel** : absent ou null, la carte n'est dans aucun dossier (même normalisation
 *   que `tokenCatalog.js`).
 * @property {SceneLibraryEntry[]} [levels] - Un descriptif par étage de la scène, dans l'ordre
 *   d'empilement. **Optionnel** : les catalogues publiés avant la tranche C-1 n'en portent pas.
 * @property {string} sourceHash - Hash SHA256 de la source : "sha256-xxx"
 * @property {number} levelCount - Nombre d'étages dans cette scène
 * @property {object} features
 * @property {number} features.walls - Nombre de murs/polylignes
 * @property {number} features.portals - Nombre de portails
 * @property {number} features.lights - Nombre de lumières
 * @property {boolean} features.bakedLighting - Éclairage cuit activé
 * @property {boolean} [features.animated] - Au moins un étage a un fond animé.
 *   Optionnel : absent dans les catalogues publiés avant son introduction, ce qui vaut `false`.
 */

/**
 * @typedef {object} Catalog
 * @property {number} version - Version du format du catalogue
 * @property {boolean} [relativeToCatalog] - Si `true`, les chemins relatifs du catalogue et de
 *   ses scènes s'entendent relativement au dossier du catalogue (pack autonome produit par
 *   `prepare-pack.mjs`), y compris lorsqu'il est monté en relatif sur le même hôte (D4-A).
 *   Absent ou `false` pour le catalogue du dépôt (`maps/catalog.json`, chemins relatifs au site).
 * @property {CatalogMap[]} maps - Liste des cartes disponibles
 */

/**
 * @typedef {object} CatalogSourcePack
 * @property {string} id - Identifiant unique et stable du pack
 * @property {string} name - Nom affiché du pack (sélecteur de la bibliothèque)
 * @property {string} catalogUrl - URL du catalogue du pack : relative au site (dépôt)
 *   ou https absolue (pack externe)
 * @property {string} kind - Type de pack ; seul « maps » est pris en charge pour l'instant
 */

/**
 * @typedef {object} CatalogSources
 * @property {number} version - Version du format du registre
 * @property {CatalogSourcePack[]} packs - Packs déclarés, dans l'ordre du registre
 */

/**
 * @typedef {object} CatalogSourcesValidation
 * @property {CatalogSourcePack[]} packs - Packs valides, dans l'ordre ; les invalides sont exclus
 * @property {{ id: string, baseUrl: string }|null} pions - Pack de pions sur R2 (I-7) : son
 *   identifiant, qui entre dans le hachage des chemins opaques, et l'URL `https:` de son dossier,
 *   terminée par `/` ; `null` s'il est absent ou invalide (les pions restent alors ceux du dépôt)
 * @property {string[]} errors - Erreurs en français, une par entrée refusée
 */

/**
 * Valide un objet de catalogue.
 * Retourne un tableau d'erreurs (vide = valide).
 *
 * @param {unknown} obj
 * @returns {string[]}
 */
export function validateCatalog(obj) {
  /** @type {string[]} */
  const errors = [];

  if (!obj || typeof obj !== 'object') {
    errors.push('Catalogue : un objet est attendu');
    return errors;
  }

  /** @type {any} */
  const cat = obj;

  if (!('version' in cat)) {
    errors.push('Catalogue : version manquante');
  } else if (typeof cat.version !== 'number' || cat.version < 1) {
    errors.push('Catalogue : version invalide ou non supportée');
  }

  if (cat.relativeToCatalog !== undefined && typeof cat.relativeToCatalog !== 'boolean') {
    errors.push('Catalogue : relativeToCatalog doit être un booléen');
  }

  if (!Array.isArray(cat.maps)) {
    errors.push('Catalogue : maps doit être un tableau');
    return errors;
  }

  const ids = new Set();
  for (let i = 0; i < cat.maps.length; i++) {
    const map = cat.maps[i];
    const prefix = `Catalogue[maps[${i}]]`;

    if (!map || typeof map !== 'object') {
      errors.push(`${prefix} : objet attendu`);
      continue;
    }

    const id = map.id;
    if (!id || typeof id !== 'string') {
      errors.push(`${prefix} : id manquant ou invalide`);
    } else if (ids.has(id)) {
      errors.push(`${prefix} : id dupliqué "${id}"`);
    } else {
      ids.add(id);
    }

    if (!map.name || typeof map.name !== 'string') {
      errors.push(`${prefix} : name manquant`);
    }

    // Même idée que `tokenCatalog.js` : `folder` est facultatif (absent ou null = sans
    // dossier) ; présent, il doit être une chaîne — tout autre type est refusé.
    if (map.folder !== undefined && map.folder !== null && typeof map.folder !== 'string') {
      errors.push(`${prefix} : folder doit être une chaîne, absent ou null`);
    }

    /** @param {string} field */
    const checkUrl = (field) => {
      const url = map[field];
      if (!url) {
        errors.push(`${prefix} : ${field} manquant`);
        return false;
      }
      const urls = Array.isArray(url) ? url : [url];
      if (urls.length === 0) {
        errors.push(`${prefix} : ${field} ne doit pas être vide`);
        return false;
      }
      for (const u of urls) {
        if (typeof u !== 'string' || !u) {
          errors.push(`${prefix} : ${field} contient une valeur non-chaîne ou vide`);
          return false;
        }
        if (u.startsWith('data:')) {
          errors.push(`${prefix} : ${field} ne doit pas être une data: URL`);
          return false;
        }
        if (u.startsWith('blob:')) {
          errors.push(`${prefix} : ${field} ne doit pas être une blob: URL`);
          return false;
        }
        // Contrat de persistance (I-5/I-6) : seules une URL https absolue et une URL
        // relative au site sont persistables — `http:`, `//…`, `javascript:`, `file:`…
        // sont refusés.
        if (!isPersistableAssetUrl(u)) {
          errors.push(`${prefix} : ${field} n'est pas une URL persistable : ${u}`);
          return false;
        }
      }
      return true;
    };

    checkUrl('sourceUrl');
    checkUrl('sceneUrl');
    checkUrl('imageUrl');

    // ⚠ La vignette est **optionnelle en lecture** : un catalogue publié avant qu'elle
    // n'existe est parfaitement valide, et le refuser rendrait illisible tout ce qui a été
    // publié jusqu'ici. Présente, elle est tenue au même contrat que les autres URL.
    if (map.thumbUrl !== undefined && map.thumbUrl !== null) {
      checkUrl('thumbUrl');
    }

    // Même règle que `thumbUrl` juste au-dessus : un catalogue publié avant la tranche C-1
    // n'a pas de `levels`, et son absence ne doit jamais valoir refus.
    if (map.levels !== undefined && map.levels !== null) {
      if (!Array.isArray(map.levels)) {
        errors.push(`${prefix} : levels doit être un tableau`);
      } else {
        for (let j = 0; j < map.levels.length; j++) {
          const level = map.levels[j];
          const levelPrefix = `${prefix}.levels[${j}]`;
          if (!level || typeof level !== 'object') {
            errors.push(`${levelPrefix} : objet attendu`);
            continue;
          }
          if (!level.levelId || typeof level.levelId !== 'string') {
            errors.push(`${levelPrefix} : levelId manquant ou invalide`);
          }
          if (!level.name || typeof level.name !== 'string') {
            errors.push(`${levelPrefix} : name manquant`);
          }
          if (!level.thumbUrl || typeof level.thumbUrl !== 'string') {
            errors.push(`${levelPrefix} : thumbUrl manquant ou invalide`);
          } else if (level.thumbUrl.startsWith('data:') || level.thumbUrl.startsWith('blob:')) {
            errors.push(`${levelPrefix} : thumbUrl ne doit pas être une data: ou blob: URL`);
          } else if (!isPersistableAssetUrl(level.thumbUrl)) {
            errors.push(`${levelPrefix} : thumbUrl n'est pas une URL persistable : ${level.thumbUrl}`);
          }
          if (level.gridType !== 'square' && level.gridType !== 'hex') {
            errors.push(`${levelPrefix} : gridType invalide`);
          }
          if (level.source !== 'uvtt' && level.source !== 'image') {
            errors.push(`${levelPrefix} : source invalide`);
          }
          if (typeof level.updatedAt !== 'number' || !Number.isFinite(level.updatedAt)) {
            errors.push(`${levelPrefix} : updatedAt invalide`);
          }
          // G-3 : `features` est facultatif — absent dans les catalogues publiés avant G-3,
          // et cette absence reste valide — mais quand il est là il est tenu au contrat :
          // un objet dont walls, portals et lights sont trois entiers non négatifs.
          if (level.features !== undefined && level.features !== null) {
            const feat = level.features;
            const compteValide = (/** @type {unknown} */ v) =>
              typeof v === 'number' && Number.isInteger(v) && v >= 0;
            if (
              !feat ||
              typeof feat !== 'object' ||
              !compteValide(feat.walls) ||
              !compteValide(feat.portals) ||
              !compteValide(feat.lights)
            ) {
              errors.push(
                `${levelPrefix} : features doit être un objet dont walls, portals et lights sont des entiers non négatifs`
              );
            }
          }
        }
      }
    }

    if (map.sourceHash) {
      const hashes = Array.isArray(map.sourceHash) ? map.sourceHash : [map.sourceHash];
      if (hashes.length === 0 || hashes.some((/** @type {any} */ h) => typeof h !== 'string' || !h)) {
        errors.push(`${prefix} : sourceHash invalide`);
      }
    }

    if (typeof map.levelCount !== 'number' || map.levelCount < 1) {
      errors.push(`${prefix} : levelCount invalide`);
    }

    if (!map.features || typeof map.features !== 'object') {
      errors.push(`${prefix} : features manquant`);
    } else {
      const feat = map.features;
      if (typeof feat.walls !== 'number' || feat.walls < 0) {
        errors.push(`${prefix}.features : walls invalide`);
      }
      if (typeof feat.portals !== 'number' || feat.portals < 0) {
        errors.push(`${prefix}.features : portals invalide`);
      }
      if (typeof feat.lights !== 'number' || feat.lights < 0) {
        errors.push(`${prefix}.features : lights invalide`);
      }
      if (typeof feat.bakedLighting !== 'boolean') {
        errors.push(`${prefix}.features : bakedLighting invalide`);
      }
      // `animated` est optionnel : les catalogues publiés avant son introduction n'en ont pas,
      // et leur absence vaut `false`. On ne contrôle donc le type que s'il est présent.
      if (feat.animated !== undefined && typeof feat.animated !== 'boolean') {
        errors.push(`${prefix}.features : animated invalide`);
      }
    }
  }

  return errors;
}

/**
 * Résout un chemin relatif contre un fichier de référence relatif au site, en conservant un
 * chemin **relatif** (jamais `http://...`, qui serait refusé par `isPersistableAssetUrl`).
 * Une URL déjà absolue (`https://...`) est laissée intacte.
 *
 * @param {string} valeur
 * @param {string} referenceRelative ex. `packs/pilote/catalog.json`
 * @returns {string}
 */
export function resolveRelativeAssetPath(valeur, referenceRelative) {
  if (!valeur || /^https:\/\//i.test(valeur)) return valeur;
  const base = new URL(referenceRelative, 'https://rpg-map.invalid/');
  const resolu = new URL(valeur, base);
  if (resolu.origin !== 'https://rpg-map.invalid') return valeur;
  return resolu.pathname.replace(/^\/+/, '') + resolu.search + resolu.hash;
}

/**
 * Copie profonde d'un catalogue dont on résout les URL relatives contre `catalogUrl`.
 *
 * Deux cas :
 * 1. Catalogue chargé depuis une URL **https absolue** (pack externe R2, lot L1) : chaque chemin
 *    relatif (`sourceUrl`, `sceneUrl`, `imageUrl`, `thumbUrl`, `levels[].thumbUrl`) devient
 *    `new URL(chemin, catalogUrl).href`.
 * 2. Catalogue autonome monté en relatif sur le même hôte (`catalog.relativeToCatalog === true`,
 *    D4-A, ex. `packs/pilote/catalog.json`) : chaque chemin relatif est préfixé par le dossier
 *    du catalogue, tout en restant relatif au site (persistable sans `http://`).
 *
 * Pour le catalogue du dépôt (`maps/catalog.json`, sans `relativeToCatalog`), la copie est rendue
 * inchangée : ses chemins sont déjà relatifs au site (`maps/generated/…`).
 *
 * Pure : le catalogue reçu n'est jamais muté, une copie neuve est rendue.
 *
 * @param {any} catalog - catalogue à copier
 * @param {string} catalogUrl - URL de chargement du catalogue
 * @returns {any} copie neuve du catalogue
 */
export function resolveCatalogUrls(catalog, catalogUrl) {
  const copie = structuredClone(catalog);

  /** @type {(valeur: any) => any} */
  let resoudre;
  if (/^https:\/\//i.test(catalogUrl)) {
    /** @type {URL} */
    let base;
    try {
      base = new URL(catalogUrl);
    } catch {
      return copie;
    }
    if (base.protocol !== 'https:') return copie;
    resoudre = (valeur) =>
      typeof valeur === 'string' && valeur !== '' ? new URL(valeur, base).href : valeur;
  } else if (copie?.relativeToCatalog === true && typeof catalogUrl === 'string' && catalogUrl !== '') {
    resoudre = (valeur) =>
      typeof valeur === 'string' && valeur !== '' ? resolveRelativeAssetPath(valeur, catalogUrl) : valeur;
  } else {
    return copie;
  }

  for (const map of copie.maps ?? []) {
    if (!map || typeof map !== 'object') continue;
    map.sourceUrl = Array.isArray(map.sourceUrl) ? map.sourceUrl.map(resoudre) : resoudre(map.sourceUrl);
    map.sceneUrl = resoudre(map.sceneUrl);
    map.imageUrl = resoudre(map.imageUrl);
    map.thumbUrl = resoudre(map.thumbUrl);
    for (const niveau of map.levels ?? []) {
      if (niveau && typeof niveau === 'object') niveau.thumbUrl = resoudre(niveau.thumbUrl);
    }
  }
  return copie;
}

/**
 * Valide le registre des packs de catalogues (`maps/catalog-sources.json`).
 *
 * Une entrée invalide est écartée avec un message en français et ne fait pas tomber
 * les autres ; les valides sont rendues dans l'ordre, copiées.
 *
 * @param {unknown} obj
 * @returns {CatalogSourcesValidation}
 */
export function validateCatalogSources(obj) {
  /** @type {string[]} */
  const errors = [];
  /** @type {CatalogSourcePack[]} */
  const packs = [];

  /** @type {{ id: string, baseUrl: string }|null} */
  let pions = null;

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    errors.push('Registre des packs : un objet est attendu');
    return { packs, pions, errors };
  }

  /** @type {any} */
  const registre = obj;

  if (typeof registre.version !== 'number' || registre.version < 1) {
    errors.push('Registre des packs : version manquante, invalide ou non supportée');
  }

  // Pack de pions (I-7) : facultatif, absent = pions du dépôt. Une URL hors `https:` ou sans `/`
  // final se signale au lieu de produire des chemins faux.
  if (registre.pions !== undefined) {
    const p = registre.pions;
    if (
      p && typeof p === 'object' && typeof p.id === 'string' && /^[a-z0-9-]+$/.test(p.id) &&
      typeof p.baseUrl === 'string' && /^https:\/\/[^/?#]+\/[^?#]*\/$/i.test(p.baseUrl)
    ) {
      pions = { id: p.id, baseUrl: p.baseUrl };
    } else {
      errors.push('Registre des packs : pions invalide (id en minuscules, baseUrl https terminée par « / »)');
    }
  }

  if (!Array.isArray(registre.packs)) {
    errors.push('Registre des packs : packs doit être un tableau');
    return { packs, pions, errors };
  }

  const ids = new Set();
  for (let i = 0; i < registre.packs.length; i++) {
    const pack = registre.packs[i];
    const prefix = `Registre[packs[${i}]]`;

    if (!pack || typeof pack !== 'object') {
      errors.push(`${prefix} : objet attendu`);
      continue;
    }
    if (!pack.id || typeof pack.id !== 'string') {
      errors.push(`${prefix} : id manquant ou invalide`);
      continue;
    }
    if (ids.has(pack.id)) {
      errors.push(`${prefix} : id dupliqué « ${pack.id} »`);
      continue;
    }
    if (!pack.name || typeof pack.name !== 'string') {
      errors.push(`${prefix} (« ${pack.id} ») : name manquant ou invalide`);
      continue;
    }
    if (!pack.catalogUrl || typeof pack.catalogUrl !== 'string' || !isPersistableAssetUrl(pack.catalogUrl)) {
      errors.push(`${prefix} (« ${pack.id} ») : catalogUrl manquant ou non persistable`);
      continue;
    }
    if (pack.kind !== 'maps') {
      // Les autres kinds (scènes d'ambiance I-4, pions I-7) arrivent après : on les
      // signale plutôt que de les ignorer silencieusement.
      errors.push(`${prefix} (« ${pack.id} ») : kind « ${String(pack.kind)} » non supporté, seul « maps » l'est`);
      continue;
    }

    ids.add(pack.id);
    packs.push({ id: pack.id, name: pack.name, catalogUrl: pack.catalogUrl, kind: pack.kind });
  }

  return { packs, pions, errors };
}

/**
 * Charge un catalogue depuis une URL.
 * L'URL est relative au document courant (resolveUrl gère /rpg-map-display/).
 *
 * @param {string} catalogUrl - URL relative du catalogue
 * @param {string} [baseUrl=window.location.href] - URL de base pour résolution
 * @param {(url: string, init?: RequestInit) => Promise<Response>} [fetchImpl] - `fetch` à
 *   employer ; la bibliothèque MJ y passe celui qui ajoute le jeton d'un pack externe au
 *   chargement (lot L3). Il reçoit l'URL **nue** : c'est elle qui sert de base aux chemins.
 * @returns {Promise<Catalog>}
 * @throws {Error} Si l'URL est invalide, le chargement échoue, ou le catalogue est invalide
 */
export async function loadCatalog(catalogUrl, baseUrl = globalThis.location?.href, fetchImpl = (url, init) => fetch(url, init)) {
  if (!catalogUrl || typeof catalogUrl !== 'string') {
    throw new Error('loadCatalog: catalogUrl est requis');
  }

  // Résoudre l'URL relative
  let resolvedUrl = catalogUrl;
  if (baseUrl && typeof baseUrl === 'string' && !catalogUrl.startsWith('http')) {
    // Si l'URL est relative, la résoudre par rapport à baseUrl
    try {
      const base = new URL(baseUrl);
      resolvedUrl = new URL(catalogUrl, base).href;
    } catch (err) {
      throw new Error(
        `loadCatalog: Impossible de résoudre ${catalogUrl} par rapport à ${baseUrl}`
      );
    }
  }

  let response;
  try {
    response = await fetchImpl(resolvedUrl, { cache: 'no-cache' });
  } catch (err) {
    throw new Error(
      `loadCatalog: Erreur réseau en chargeant ${resolvedUrl}: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (!response.ok) {
    throw new Error(
      `loadCatalog: ${response.status} ${response.statusText} en chargeant ${resolvedUrl}`
    );
  }

  let data;
  try {
    data = await response.json();
  } catch (err) {
    throw new Error(
      `loadCatalog: JSON invalide depuis ${resolvedUrl}: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const errors = validateCatalog(data);
  if (errors.length > 0) {
    throw new Error(`loadCatalog: Catalogue invalide:\n${errors.join('\n')}`);
  }

  // ⛔ Exception au « relatif au site » ci-dessous : un catalogue chargé depuis une URL
  // https absolue (pack externe) voit ses chemins relatifs résolus contre l'URL de son
  // propre catalogue — c'est l'URL https nue du pack qui est alors persistée. Le
  // catalogue local du dépôt garde ses chemins relatifs au site.
  // ⛔ Le test porte sur l'URL DONNÉE, pas sur `resolvedUrl` : sur Pages, la page est en https
  // et le catalogue local relatif y devient https une fois résolu — ses chemins étaient alors
  // résolus une seconde fois contre lui (`maps/maps/generated/…`, régression du 08/12/2026).
  if (/^https:\/\//i.test(catalogUrl)) {
    return resolveCatalogUrls(data, resolvedUrl);
  }
  if (data.relativeToCatalog === true) {
    return resolveCatalogUrls(data, catalogUrl);
  }

  return data;
}

/*
 * Pas de resolveMapUrl() ici, volontairement.
 *
 * Les URLs du catalogue **local** sont relatives au site (plan §4). Le navigateur les
 * résout déjà par rapport au document courant, ce qui couvre nativement le cas
 * d'un site servi sous un sous-chemin (`/rpg-map-display/`) : `fetch()` comme
 * `img.src` acceptent le relatif.
 *
 * Les transformer en URL absolue serait activement nuisible : une URL
 * `http://…` est refusée par `isPersistableAssetUrl()` et une URL `https://…`
 * figerait l'origine dans le document persisté et synchronisé.
 *
 * ⛔ **Exception (lot L1, catalogue externe)** : un catalogue chargé depuis une URL
 * `https://` absolue — un pack hors dépôt — est résolu par `resolveCatalogUrls()`
 * contre l'URL de son propre catalogue, au chargement. C'est alors l'URL https nue
 * du pack qui circule et se persiste, jamais une origine figée du site. Le catalogue
 * local, lui, garde toujours ses chemins relatifs au site.
 */
