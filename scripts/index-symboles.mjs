// @ts-check
// Index des symboles du dépôt : où chaque fonction, classe ou export est défini, et qui l'utilise.
// Calculé à chaque appel depuis l'arbre de travail (jamais périmé), sans dépendance.
//
//   node scripts/index-symboles.mjs <nom>               définition(s) et utilisateurs d'un symbole
//   node scripts/index-symboles.mjs --fichier <chemin>   symboles d'un fichier et fichiers qui l'importent
//   node scripts/index-symboles.mjs --ecrire [sortie]    index complet, une ligne par symbole (sans sortie : à l'écran)
//
// Même script que tools/index-symboles.mjs de l'outil MJ, aux dossiers ignorés près. N'écrit rien dans
// le dépôt sans chemin explicite. Ne lit jamais maps/ (le pool du mainteneur).
//
// Couvre : export function/class/const/let/var/default, export { … } (avec ou sans from), export * from,
// fonctions, classes et fonctions fléchées de premier niveau non exportées (genre « local »).
// Utilisateurs : import nommé, par défaut ou espace de noms (ns.nom), suivis à travers les réexportations ;
// pour chaque fichier utilisateur, la ligne de l'import puis les lignes où le nom apparaît.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, relative, posix } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const IGNORES = new Set(['node_modules', '.git', '.pnpm-store', '.claude', 'maps', '_site', 'test-results', 'playwright-report']);
const ID = '[A-Za-z_$][\\w$]*';
const MAX_LIGNES = 8;

/** @param {string} racine @param {string} [dossier] @returns {string[]} chemins relatifs posix, triés */
function listerFichiers(racine, dossier = '') {
  const sortie = [];
  const entrees = readdirSync(join(racine, dossier), { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const e of entrees) {
    const rel = dossier ? `${dossier}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (!IGNORES.has(e.name)) sortie.push(...listerFichiers(racine, rel));
    } else if (/\.m?js$/.test(e.name)) {
      sortie.push(rel);
    }
  }
  return sortie;
}

/** @type {Map<string, (pos: number) => number>} */
const numeroteurs = new Map();

/** Position → numéro de ligne (mémorisé par texte). @param {string} texte */
function numeroteur(texte) {
  const deja = numeroteurs.get(texte);
  if (deja) return deja;
  const debuts = [0];
  for (let i = 0; i < texte.length; i++) if (texte.charCodeAt(i) === 10) debuts.push(i + 1);
  /** @param {number} pos */
  const f = (pos) => {
    let bas = 0;
    let haut = debuts.length - 1;
    while (bas < haut) {
      const m = (bas + haut + 1) >> 1;
      if (debuts[m] <= pos) bas = m; else haut = m - 1;
    }
    return bas + 1;
  };
  numeroteurs.set(texte, f);
  return f;
}

// Identifiant isolé : ni partie d'un autre nom, ni propriété (a.nom) ; la décomposition (...nom) compte.
const AVANT = '(?<![\\w$])(?<!(?:^|[^.])\\.)';

/**
 * Lignes où l'identifiant apparaît, hors lignes [debut, fin] (l'instruction d'import ou la définition).
 * @param {string} texte @param {string} nom @param {number} debut @param {number} [fin]
 */
function lignesOu(texte, nom, debut, fin = debut) {
  const re = new RegExp(`${AVANT}${nom.replace(/\$/g, '\\$')}(?![\\w$])`, 'g');
  return lignesDe(texte, re, debut, fin);
}

/** @param {string} texte @param {RegExp} re @param {number} debut @param {number} fin */
function lignesDe(texte, re, debut, fin) {
  const ligne = numeroteur(texte);
  const vues = new Set();
  for (const m of texte.matchAll(re)) {
    const l = ligne(m.index);
    if (l < debut || l > fin) vues.add(l);
  }
  return [...vues];
}

/** @param {string} depuis fichier importateur @param {string} spec @param {Set<string>} connus */
function resoudre(depuis, spec, connus) {
  if (!spec.startsWith('.')) return null;
  const base = posix.normalize(posix.join(posix.dirname(depuis), spec));
  for (const c of [base, `${base}.js`, `${base}.mjs`, `${base}/index.js`]) if (connus.has(c)) return c;
  return null;
}

/**
 * Analyse d'un fichier : définitions, importations, réexportations.
 * @param {string} fichier @param {string} texte
 */
function analyser(fichier, texte) {
  const ligne = numeroteur(texte);
  /** @type {Map<string, {nom:string, ligne:number, genre:string}>} */
  const defs = new Map();
  /** @param {string} nom @param {number} l @param {string} genre */
  const ajouter = (nom, l, genre) => { if (!defs.has(nom)) defs.set(nom, { nom, ligne: l, genre }); };

  for (const m of texte.matchAll(new RegExp(`^export\\s+(default\\s+)?(async\\s+)?function\\s*\\*?\\s*(${ID})?`, 'gm'))) {
    ajouter(m[1] ? 'default' : m[3], ligne(m.index), `export ${m[1] ? 'default ' : ''}${m[2] ? 'async ' : ''}function${m[1] && m[3] ? ` ${m[3]}` : ''}`);
  }
  for (const m of texte.matchAll(new RegExp(`^export\\s+(default\\s+)?class\\s+(${ID})?`, 'gm'))) {
    ajouter(m[1] ? 'default' : m[2], ligne(m.index), `export ${m[1] ? 'default ' : ''}class${m[1] && m[2] ? ` ${m[2]}` : ''}`);
  }
  for (const m of texte.matchAll(new RegExp(`^export\\s+(const|let|var)\\s+(${ID})`, 'gm'))) {
    ajouter(m[2], ligne(m.index), `export ${m[1]}`);
  }
  for (const m of texte.matchAll(/^export\s+default\s+(?!(async\s+)?function|class\b)/gm)) {
    ajouter('default', ligne(m.index), 'export default');
  }
  for (const m of texte.matchAll(new RegExp(`^(async\\s+)?function\\s*\\*?\\s*(${ID})`, 'gm'))) {
    ajouter(m[2], ligne(m.index), 'local function');
  }
  for (const m of texte.matchAll(new RegExp(`^class\\s+(${ID})`, 'gm'))) {
    ajouter(m[1], ligne(m.index), 'local class');
  }
  for (const m of texte.matchAll(new RegExp(`^(?:const|let)\\s+(${ID})\\s*=\\s*(?:async\\s*)?(?:\\([^)]*\\)|${ID})\\s*=>`, 'gm'))) {
    ajouter(m[1], ligne(m.index), 'local fléchée');
  }

  /** @type {{spec:string, ligne:number, fin:number, noms:{importe:string, local:string}[], ns:string|null, reexport:boolean}[]} */
  const imports = [];
  /** @type {string[]} */
  const etoiles = [];
  /** @param {string} corps */
  const lireAccolades = (corps) => corps.split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
    const [a, b] = s.split(/\s+as\s+/);
    return { importe: a.trim(), local: (b || a).trim() };
  });

  for (const m of texte.matchAll(/^export\s*\{([^}]*)\}\s*(?:from\s*['"]([^'"]+)['"])?/gm)) {
    const l = ligne(m.index);
    const noms = lireAccolades(m[1]);
    if (m[2]) {
      imports.push({ spec: m[2], ligne: l, fin: ligne(m.index + m[0].length), noms, ns: null, reexport: true });
      for (const n of noms) ajouter(n.local, l, `réexport depuis ${m[2]}`);
    } else {
      for (const n of noms) {
        const d = defs.get(n.importe);
        if (n.local === n.importe && d && d.genre.startsWith('local')) d.genre = d.genre.replace('local', 'export');
        else ajouter(n.local, l, n.local === n.importe ? 'export' : `export (alias de ${n.importe})`);
      }
    }
  }
  for (const m of texte.matchAll(/^export\s*\*\s*(?:as\s+([\w$]+)\s*)?from\s*['"]([^'"]+)['"]/gm)) {
    if (m[1]) {
      ajouter(m[1], ligne(m.index), `réexport * depuis ${m[2]}`);
      imports.push({ spec: m[2], ligne: ligne(m.index), fin: ligne(m.index), noms: [], ns: null, reexport: true });
    } else {
      etoiles.push(m[2]);
      imports.push({ spec: m[2], ligne: ligne(m.index), fin: ligne(m.index), noms: [], ns: null, reexport: true });
    }
  }
  // Formes collées comprises : « import{a}from'./x.js';import{b}from'./y.js' ».
  for (const m of texte.matchAll(/(?:^|;)[ \t]*import(?=[\s{*])\s*([^;'"]*?)\s*from\s*['"]([^'"]+)['"]/gm)) {
    const clause = m[1];
    /** @type {{importe:string, local:string}[]} */
    const noms = [];
    /** @type {string|null} */
    let ns = null;
    const acc = clause.match(/\{([^}]*)\}/);
    if (acc) noms.push(...lireAccolades(acc[1]));
    const etoile = clause.match(/\*\s*as\s+([\w$]+)/);
    if (etoile) ns = etoile[1];
    const defaut = clause.replace(/\{[^}]*\}/, '').replace(/\*\s*as\s+[\w$]+/, '').replace(/,/g, ' ').trim();
    if (defaut) noms.push({ importe: 'default', local: defaut });
    imports.push({ spec: m[2], ligne: ligne(m.index), fin: ligne(m.index + m[0].length), noms, ns, reexport: false });
  }
  for (const m of texte.matchAll(/^import\s*['"]([^'"]+)['"]/gm)) {
    imports.push({ spec: m[1], ligne: ligne(m.index), fin: ligne(m.index), noms: [], ns: null, reexport: false });
  }
  for (const m of texte.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    imports.push({ spec: m[1], ligne: ligne(m.index), fin: ligne(m.index), noms: [], ns: null, reexport: false });
  }
  return { fichier, defs, imports, etoiles };
}

/**
 * Construit l'index complet d'un dépôt.
 * @param {string} racine
 */
export function construireIndex(racine) {
  numeroteurs.clear();
  const fichiers = listerFichiers(racine);
  const connus = new Set(fichiers);
  /** @type {Map<string, string>} */
  const textes = new Map();
  /** @type {Map<string, ReturnType<typeof analyser>>} */
  const analyses = new Map();
  for (const f of fichiers) {
    const t = readFileSync(join(racine, f), 'utf8');
    textes.set(f, t);
    analyses.set(f, analyser(f, t));
  }

  /**
   * Fichier qui définit vraiment `nom` exporté par `fichier` (suit export * from).
   * @param {string|null} fichier @param {string} nom @param {Set<string>} [vus]
   * @returns {string|null}
   */
  const localiser = (fichier, nom, vus = new Set()) => {
    if (!fichier || vus.has(fichier)) return null;
    vus.add(fichier);
    const a = analyses.get(fichier);
    if (!a) return null;
    if (a.defs.has(nom)) return fichier;
    for (const spec of a.etoiles) {
      const r = localiser(resoudre(fichier, spec, connus), nom, vus);
      if (r) return r;
    }
    return null;
  };

  /** @type {Map<string, {fichier:string, ligneImport:number, lignes:number[]}[]>} clé `fichier#nom` */
  const usages = new Map();
  /** @type {Map<string, {fichier:string, ligne:number}[]>} */
  const importateurs = new Map();
  /** @param {string} cible @param {string} nom @param {{fichier:string, ligneImport:number, lignes:number[]}} u */
  const noter = (cible, nom, u) => {
    const cle = `${cible}#${nom}`;
    const liste = usages.get(cle) ?? [];
    liste.push(u);
    usages.set(cle, liste);
  };

  for (const a of analyses.values()) {
    const texte = textes.get(a.fichier) ?? '';
    for (const imp of a.imports) {
      const cible = resoudre(a.fichier, imp.spec, connus);
      if (!cible) continue;
      const venus = importateurs.get(cible) ?? [];
      venus.push({ fichier: a.fichier, ligne: imp.ligne });
      importateurs.set(cible, venus);
      for (const n of imp.noms) {
        const ou = localiser(cible, n.importe) || cible;
        const lignes = imp.reexport ? [] : lignesOu(texte, n.local, imp.ligne, imp.fin);
        noter(ou, n.importe, { fichier: a.fichier, ligneImport: imp.ligne, lignes });
      }
      if (imp.ns) {
        /** @type {Map<string, number[]>} */
        const parNom = new Map();
        const ligne = numeroteur(texte);
        for (const m of texte.matchAll(new RegExp(`${AVANT}${imp.ns.replace(/\$/g, '\\$')}\\.(${ID})`, 'g'))) {
          const vues = parNom.get(m[1]) ?? [];
          const l = ligne(m.index);
          if ((l < imp.ligne || l > imp.fin) && !vues.includes(l)) vues.push(l);
          parNom.set(m[1], vues);
        }
        for (const [nom, lignes] of parNom) {
          noter(localiser(cible, nom) || cible, nom, { fichier: a.fichier, ligneImport: imp.ligne, lignes });
        }
      }
    }
  }

  /** @type {{nom:string, fichier:string, ligne:number, genre:string, interne:number[], utilisateurs:{fichier:string, ligneImport:number, lignes:number[]}[]}[]} */
  const symboles = [];
  for (const a of analyses.values()) {
    for (const d of a.defs.values()) {
      const interne = d.nom === 'default' ? [] : lignesOu(textes.get(a.fichier) ?? '', d.nom, d.ligne);
      const utilisateurs = (usages.get(`${a.fichier}#${d.nom}`) || [])
        .sort((x, y) => (x.fichier < y.fichier ? -1 : x.fichier > y.fichier ? 1 : x.ligneImport - y.ligneImport));
      symboles.push({ nom: d.nom, fichier: a.fichier, ligne: d.ligne, genre: d.genre, interne, utilisateurs });
    }
  }
  symboles.sort((x, y) => (x.nom < y.nom ? -1 : x.nom > y.nom ? 1 : x.fichier < y.fichier ? -1 : x.fichier > y.fichier ? 1 : x.ligne - y.ligne));
  for (const liste of importateurs.values()) liste.sort((x, y) => (x.fichier < y.fichier ? -1 : x.fichier > y.fichier ? 1 : x.ligne - y.ligne));
  return { fichiers, symboles, importateurs };
}

/** @param {number[]} lignes */
function abreger(lignes) {
  if (!lignes.length) return '';
  const vues = lignes.slice(0, MAX_LIGNES).join(', ');
  return ` → l. ${vues}${lignes.length > MAX_LIGNES ? ` (+${lignes.length - MAX_LIGNES})` : ''}`;
}

/**
 * Réponse texte pour un nom de symbole.
 * @param {ReturnType<typeof construireIndex>} index @param {string} nom
 */
export function decrireSymbole(index, nom) {
  const trouves = index.symboles.filter((s) => s.nom === nom);
  if (!trouves.length) {
    const bas = nom.toLowerCase();
    const proches = [...new Set(index.symboles.filter((s) => s.nom.toLowerCase().includes(bas)).map((s) => s.nom))];
    if (!proches.length) return { code: 1, texte: `Aucun symbole « ${nom} ».` };
    return {
      code: 1,
      texte: `Aucun symbole « ${nom} ». Noms proches : ${proches.slice(0, 20).join(', ')}${proches.length > 20 ? ` (+${proches.length - 20})` : ''}`,
    };
  }
  const sortie = [];
  for (const s of trouves) {
    sortie.push(`${s.nom}  ${s.fichier}:${s.ligne}  ${s.genre}`);
    if (s.interne.length) sortie.push(`  même fichier${abreger(s.interne)}`);
    if (!s.utilisateurs.length) sortie.push('  aucun import ailleurs');
    for (const u of s.utilisateurs) sortie.push(`  ${u.fichier}:${u.ligneImport}${abreger(u.lignes)}`);
  }
  return { code: 0, texte: sortie.join('\n') };
}

/**
 * Réponse texte pour un fichier.
 * @param {ReturnType<typeof construireIndex>} index @param {string} chemin
 */
export function decrireFichier(index, chemin) {
  const f = chemin.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!index.fichiers.includes(f)) return { code: 1, texte: `Fichier inconnu de l'index : ${f}` };
  const sortie = [f];
  for (const s of index.symboles.filter((x) => x.fichier === f).sort((x, y) => x.ligne - y.ligne)) {
    sortie.push(`  ${s.ligne}  ${s.nom}  ${s.genre}  (${s.utilisateurs.length} fichier(s) utilisateur(s))`);
  }
  const imp = index.importateurs.get(f) || [];
  sortie.push(imp.length ? 'importé par :' : 'importé par aucun fichier');
  for (const i of imp) sortie.push(`  ${i.fichier}:${i.ligne}`);
  return { code: 0, texte: sortie.join('\n') };
}

/**
 * Index complet, une ligne par symbole : nom, emplacement, genre, fichiers utilisateurs.
 * @param {ReturnType<typeof construireIndex>} index
 */
export function formaterIndex(index) {
  return ['nom\tdefinition\tgenre\tutilise_par']
    .concat(index.symboles.map((s) => `${s.nom}\t${s.fichier}:${s.ligne}\t${s.genre}\t${[...new Set(s.utilisateurs.map((u) => u.fichier))].join(' ')}`))
    .join('\n') + '\n';
}

/** @param {string[]} args @returns {number} */
function principal(args) {
  const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
  if (!args.length || args[0] === '--aide') {
    console.log('Usage : node scripts/index-symboles.mjs <nom> | --fichier <chemin> | --ecrire [sortie]');
    return args.length ? 0 : 1;
  }
  const index = construireIndex(racine);
  if (args[0] === '--ecrire') {
    if (!args[1]) {
      process.stdout.write(formaterIndex(index));
      return 0;
    }
    const sortie = join(racine, args[1]);
    mkdirSync(dirname(sortie), { recursive: true });
    writeFileSync(sortie, formaterIndex(index));
    console.log(`${index.symboles.length} symboles, ${index.fichiers.length} fichiers → ${relative(racine, sortie)}`);
    return 0;
  }
  const r = args[0] === '--fichier' ? decrireFichier(index, args[1] || '') : decrireSymbole(index, args[0]);
  console.log(r.texte);
  return r.code;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  process.exitCode = principal(process.argv.slice(2));
}
