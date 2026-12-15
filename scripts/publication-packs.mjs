// @ts-check
/**
 * Choisir les cartes en ligne (QUESTIONS-EN-ATTENTE I-8, tranché le 15/12/2026).
 *
 * Le bucket R2 n'a pas de plafond, mais le mainteneur décide à la volée quelles cartes y vont ;
 * le reste dort sur son poste. **L'état du bucket est la sélection** : une carte est « en ligne »
 * si son image y est. Aucun fichier d'état à tenir, donc rien qui dérive entre deux machines.
 *
 * Les packs du poste sont déclarés dans `maps/packs-locaux.json` (hors de git) :
 *
 * ```json
 * { "manifestes": ["F:/maps_dist/wh40k/rogue-trader.json"] }
 * ```
 *
 * Chaque manifeste est celui de `prepare-pack.mjs` ; son `output` contient le pack préparé
 * complet (`catalog.json` de toutes les cartes, et pour chacune `.webp`, `.thumb.webp`,
 * `.scene.json`). Seul un pack inscrit au registre (`maps/catalog-sources.json`, même `id`) est
 * publiable : le dossier du bucket vient de son `catalogUrl`, jamais d'une saisie.
 *
 * Application d'un plan, dans cet ordre :
 * 1. envoi des fichiers des cartes cochées (`rclone copy --files-from`) ;
 * 2. envoi du `catalog.json` réduit aux cartes en ligne après le plan ;
 * 3. retrait des fichiers des cartes décochées (`rclone delete --files-from`).
 * Le catalogue ne nomme donc jamais une image absente. ⛔ Un retrait exige `confirmeRetrait`.
 * ⛔ Rien n'est jamais supprimé sur le poste.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { validateCatalogSources } from '../js/import/catalog.js';
import { REMOTE_RCLONE, BUCKET } from './prepare-pions.mjs';

/** Volume gratuit de R2, en octets (10 Go). Au-delà, le stockage se paie, il n'est pas bloqué. */
export const LIMITE_GRATUITE_OCTETS = 10 * 1000 ** 3;

/** Les trois fichiers d'une carte de pack, suffixes de son identifiant opaque. */
export const SUFFIXES_CARTE = ['.webp', '.thumb.webp', '.scene.json'];

/**
 * @typedef {(args: string[], options?: { entree?: string }) => Promise<{ code: number, stdout: string, stderr: string }>} Rclone
 *
 * @typedef {object} CartePack
 * @property {string} id
 * @property {string} name
 * @property {string | null} folder
 * @property {number} octets somme des trois fichiers préparés
 * @property {boolean} enLigne image présente dans le bucket
 *
 * @typedef {object} PackLocal
 * @property {string} id
 * @property {string} name
 * @property {string} output dossier du pack préparé sur le poste
 * @property {string} dossier dossier du bucket
 * @property {any} catalogue catalogue complet préparé
 *
 * @typedef {object} PlanPublication
 * @property {string[]} envois identifiants à envoyer
 * @property {string[]} retraits identifiants à retirer
 * @property {number} octetsEnvoyes
 * @property {number} octetsRetires
 * @property {string[]} enLigneApres identifiants en ligne une fois le plan appliqué
 */

/**
 * Lance rclone pour de vrai. `entree` est écrite sur son entrée standard (`--files-from -`).
 *
 * @type {Rclone}
 */
export function rcloneReel(args, options = {}) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    /** @type {import('node:child_process').ChildProcess} */
    let p;
    try {
      p = spawn('rclone', args, { stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (err) {
      resolve({ code: -1, stdout: '', stderr: err instanceof Error ? err.message : String(err) });
      return;
    }
    p.stdout?.on('data', (d) => (stdout += d));
    p.stderr?.on('data', (d) => (stderr += d));
    p.on('error', (err) => resolve({ code: -1, stdout, stderr: stderr + err.message }));
    p.on('close', (code) => resolve({ code: code ?? -1, stdout, stderr }));
    p.stdin?.end(options.entree ?? '');
  });
}

/**
 * Dossier du bucket d'un pack, tiré de l'adresse de son catalogue au registre.
 *
 * @param {string} catalogUrl
 * @returns {string}
 */
export function dossierDuCatalogue(catalogUrl) {
  const chemin = new URL(catalogUrl).pathname.replace(/^\/+/, '');
  const i = chemin.lastIndexOf('/');
  if (i <= 0 || chemin.slice(i + 1) !== 'catalog.json') {
    throw new Error(`Adresse de catalogue hors règle (dossier/catalog.json attendu) : ${catalogUrl}`);
  }
  return chemin.slice(0, i);
}

/**
 * Lit les packs du poste. Fichier absent = aucun pack (le cas d'une machine sans cartes).
 * Un manifeste illisible, absent du registre ou sans pack préparé est rapporté, pas ignoré.
 *
 * @param {string} cheminPacksLocaux
 * @param {string} cheminRegistre
 * @returns {{ packs: PackLocal[], erreurs: string[] }}
 */
export function lirePacksLocaux(cheminPacksLocaux, cheminRegistre) {
  /** @type {PackLocal[]} */
  const packs = [];
  /** @type {string[]} */
  const erreurs = [];
  if (!fs.existsSync(cheminPacksLocaux)) return { packs, erreurs };

  /** @type {any} */
  let config;
  try {
    config = JSON.parse(fs.readFileSync(cheminPacksLocaux, 'utf8'));
  } catch (err) {
    return { packs, erreurs: [`${path.basename(cheminPacksLocaux)} illisible : ${err instanceof Error ? err.message : err}`] };
  }
  const manifestes = Array.isArray(config?.manifestes) ? config.manifestes : [];
  const registre = validateCatalogSources(JSON.parse(fs.readFileSync(cheminRegistre, 'utf8')));

  for (const chemin of manifestes) {
    try {
      const m = JSON.parse(fs.readFileSync(String(chemin), 'utf8'));
      const inscrit = registre.packs.find((p) => p.id === m?.id);
      if (!inscrit) throw new Error(`pack « ${m?.id} » absent du registre maps/catalog-sources.json`);
      if (!/^https:/i.test(inscrit.catalogUrl)) throw new Error(`pack « ${m.id} » : catalogue hors du bucket`);
      const cheminCatalogue = path.join(String(m.output ?? ''), 'catalog.json');
      if (!fs.existsSync(cheminCatalogue)) {
        throw new Error(`pack « ${m.id} » pas encore préparé (node scripts/prepare-pack.mjs ${chemin})`);
      }
      packs.push({
        id: m.id,
        name: inscrit.name,
        output: m.output,
        dossier: dossierDuCatalogue(inscrit.catalogUrl),
        catalogue: JSON.parse(fs.readFileSync(cheminCatalogue, 'utf8')),
      });
    } catch (err) {
      erreurs.push(`${chemin} : ${err instanceof Error ? err.message : err}`);
    }
  }
  return { packs, erreurs };
}

/**
 * Noms des fichiers présents dans le dossier du bucket d'un pack.
 *
 * @param {Rclone} rclone
 * @param {string} dossier
 * @returns {Promise<Set<string>>}
 */
export async function fichiersEnLigne(rclone, dossier) {
  const r = await rclone(['lsf', '--files-only', `${REMOTE_RCLONE}:${BUCKET}/${dossier}`]);
  // Code 3 de rclone = dossier introuvable : un pack jamais envoyé, donc rien en ligne.
  if (r.code === 3) return new Set();
  if (r.code !== 0) throw new Error(`rclone lsf a échoué : ${r.stderr.trim() || `code ${r.code}`}`);
  return new Set(r.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
}

/**
 * Poids total du bucket, en octets.
 *
 * @param {Rclone} rclone
 * @returns {Promise<number>}
 */
export async function poidsBucket(rclone) {
  const r = await rclone(['size', '--json', `${REMOTE_RCLONE}:${BUCKET}`]);
  if (r.code !== 0) throw new Error(`rclone size a échoué : ${r.stderr.trim() || `code ${r.code}`}`);
  const octets = Number(JSON.parse(r.stdout)?.bytes);
  if (!Number.isFinite(octets)) throw new Error('rclone size : poids illisible');
  return octets;
}

/**
 * Cartes d'un pack préparé, avec leur poids sur le poste et leur présence en ligne.
 *
 * @param {PackLocal} pack
 * @param {Set<string>} enLigne fichiers présents dans le dossier du bucket
 * @returns {CartePack[]}
 */
export function cartesDuPack(pack, enLigne) {
  const maps = Array.isArray(pack.catalogue?.maps) ? pack.catalogue.maps : [];
  return maps.map((/** @type {any} */ m) => {
    let octets = 0;
    for (const s of SUFFIXES_CARTE) {
      try {
        octets += fs.statSync(path.join(pack.output, `${m.id}${s}`)).size;
      } catch {
        /* fichier absent du poste : compté 0, l'envoi le signalera */
      }
    }
    return {
      id: String(m.id),
      name: String(m.name ?? m.id),
      folder: typeof m.folder === 'string' && m.folder ? m.folder : null,
      octets,
      enLigne: enLigne.has(`${m.id}.webp`),
    };
  });
}

/**
 * Plan pour passer de l'état en ligne à la sélection voulue. Un identifiant inconnu du pack est
 * refusé : la page ne peut pas faire envoyer ou retirer ce qu'elle n'a pas montré.
 *
 * @param {CartePack[]} cartes
 * @param {Iterable<string>} voulues
 * @returns {PlanPublication}
 */
export function planPublication(cartes, voulues) {
  const parId = new Map(cartes.map((c) => [c.id, c]));
  const veut = new Set(voulues);
  for (const id of veut) if (!parId.has(id)) throw new Error(`Carte inconnue du pack : ${id}`);
  const envois = cartes.filter((c) => veut.has(c.id) && !c.enLigne).map((c) => c.id);
  const retraits = cartes.filter((c) => !veut.has(c.id) && c.enLigne).map((c) => c.id);
  const somme = (/** @type {string[]} */ ids) => ids.reduce((t, id) => t + (parId.get(id)?.octets ?? 0), 0);
  return {
    envois,
    retraits,
    octetsEnvoyes: somme(envois),
    octetsRetires: somme(retraits),
    enLigneApres: cartes.filter((c) => veut.has(c.id)).map((c) => c.id),
  };
}

/**
 * Catalogue publié : le catalogue préparé, réduit aux cartes en ligne, dans son ordre.
 *
 * @param {any} catalogue
 * @param {Iterable<string>} ids
 * @returns {any}
 */
export function catalogueReduit(catalogue, ids) {
  const garde = new Set(ids);
  return { ...catalogue, maps: (catalogue?.maps ?? []).filter((/** @type {any} */ m) => garde.has(m.id)) };
}

/**
 * Applique un plan. Ordre : envois, catalogue, retraits (voir l'en-tête).
 *
 * @param {{ pack: PackLocal, plan: PlanPublication, confirmeRetrait: boolean, rclone: Rclone }} p
 * @returns {Promise<{ envoyees: number, retirees: number }>}
 */
export async function appliquerPlan({ pack, plan, confirmeRetrait, rclone }) {
  if (plan.retraits.length > 0 && confirmeRetrait !== true) {
    throw new Error(`Retrait de ${plan.retraits.length} carte(s) non confirmé : rien n'a été fait.`);
  }
  const destination = `${REMOTE_RCLONE}:${BUCKET}/${pack.dossier}`;
  const liste = (/** @type {string[]} */ ids) => ids.flatMap((id) => SUFFIXES_CARTE.map((s) => `${id}${s}`)).join('\n') + '\n';

  if (plan.envois.length > 0) {
    const manquants = plan.envois
      .flatMap((id) => SUFFIXES_CARTE.map((s) => `${id}${s}`))
      .filter((f) => !fs.existsSync(path.join(pack.output, f)));
    if (manquants.length > 0) {
      throw new Error(`Envoi refusé, fichiers absents du poste : ${manquants.join(', ')}`);
    }
    const r = await rclone(['copy', pack.output, destination, '--files-from', '-'], { entree: liste(plan.envois) });
    if (r.code !== 0) throw new Error(`Envoi interrompu, rien d'autre n'a été fait : ${r.stderr.trim() || `code ${r.code}`}`);
  }

  const dossierTemp = fs.mkdtempSync(path.join(os.tmpdir(), 'publication-'));
  try {
    const cheminCatalogue = path.join(dossierTemp, 'catalog.json');
    fs.writeFileSync(cheminCatalogue, JSON.stringify(catalogueReduit(pack.catalogue, plan.enLigneApres), null, 2));
    const r = await rclone(['copyto', cheminCatalogue, `${destination}/catalog.json`]);
    if (r.code !== 0) {
      throw new Error(`Catalogue non envoyé, aucun retrait fait : ${r.stderr.trim() || `code ${r.code}`}`);
    }
  } finally {
    fs.rmSync(dossierTemp, { recursive: true, force: true });
  }

  if (plan.retraits.length > 0) {
    const r = await rclone(['delete', destination, '--files-from', '-'], { entree: liste(plan.retraits) });
    if (r.code !== 0) throw new Error(`Retrait interrompu (catalogue déjà à jour) : ${r.stderr.trim() || `code ${r.code}`}`);
  }
  return { envoyees: plan.envois.length, retirees: plan.retraits.length };
}
