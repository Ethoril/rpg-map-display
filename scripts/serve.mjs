// @ts-check
// Serveur statique minimal pour les tests Playwright et le développement local.
// `STACK.md` §5 autorise « npx serve ou équivalent statique » : c'est l'équivalent, sans
// dépendance et sans installation à la volée. L'application reste du statique pur — ce
// serveur ne fait rien d'autre que servir des fichiers du dépôt.
//
//   node scripts/serve.mjs [--port 4173] [--root .] [--host 127.0.0.1]
//     [--mount /packs/pilote=G:\maps_dist\pilote] [--sources G:\maps_dist\sources.json]

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

/**
 * Lit une option `--nom valeur` sur la ligne de commande.
 * @param {string} name
 * @param {string} fallback
 * @returns {string}
 */
function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  const value = i !== -1 ? process.argv[i + 1] : undefined;
  return value ?? fallback;
}

/**
 * Lit toutes les occurrences répétées d'une option `--nom valeur`.
 * @param {string} name
 * @returns {string[]}
 */
function argsAll(name) {
  /** @type {string[]} */
  const out = [];
  for (let i = 2; i < process.argv.length - 1; i++) {
    if (process.argv[i] === `--${name}`) {
      out.push(process.argv[i + 1]);
      i++;
    }
  }
  return out;
}

const port = Number(arg('port', '4173'));
const root = path.resolve(repoRoot, arg('root', '.'));
const sourcesOverrideRaw = arg('sources', '');
const sourcesOverride = sourcesOverrideRaw ? path.resolve(sourcesOverrideRaw) : null;

/**
 * Montages lecture seule optionnels (`--mount /prefixe=dossier`, D4-A) : permet d'éprouver un
 * pack préparé sur `G:` depuis la même origine (PC + Tab S9 FE en LAN), sans aucune écriture.
 * @type {{ prefix: string, dir: string }[]}
 */
const mounts = argsAll('mount').map((spec) => {
  const eq = spec.indexOf('=');
  if (eq <= 0 || eq === spec.length - 1) {
    throw new Error(`Option --mount invalide « ${spec} » (attendu /prefixe=dossier)`);
  }
  let prefix = spec.slice(0, eq).replace(/\\/g, '/');
  if (!prefix.startsWith('/')) prefix = `/${prefix}`;
  if (!prefix.endsWith('/')) prefix = `${prefix}/`;
  const dir = path.resolve(spec.slice(eq + 1));
  return { prefix, dir };
});

// ⭐ **`--host 0.0.0.0` pour éprouver une branche sur la tablette, sans passer par Pages.**
//
// Le défaut reste `127.0.0.1` : servir sur toutes les interfaces expose le dépôt — cartes et
// portraits compris — à tout le réseau local, et ça ne doit jamais arriver sans l'avoir demandé.
//
// ⚠ Ce chemin existe parce que valider une tranche de rendu **exige** l'écran réel : la porte ne
// juge pas « le rendu est visuellement identique ». Fusionner sur `main` pour regarder reviendrait
// à publier avant d'avoir vu, donc à inverser l'ordre.
const host = arg('host', '127.0.0.1');

/** Types MIME utiles au projet. Un type inconnu est servi en octet-stream, jamais devine. */
const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.webp', 'image/webp'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.svg', 'image/svg+xml'],
  ['.uvtt', 'application/json; charset=utf-8'],
  // Fonds animés. Chromium accepte parfois un `application/octet-stream` pour un média,
  // par reniflage — mais « parfois » n'est pas un contrat, et la politique de cette table
  // est justement de ne rien deviner. Sans ces deux lignes, la lecture du fond animé tenait
  // à une tolérance du navigateur, non à une déclaration du serveur.
  ['.webm', 'video/webm'],
  ['.mp4', 'video/mp4'],
]);

/**
 * Sert un fichier statique en lecture seule avec prise en charge des requêtes `Range` (lecture
 * et boucle WebM sur mobile/tablette).
 *
 * @param {http.IncomingMessage} req
 * @param {http.ServerResponse} res
 * @param {string} filePath
 * @param {string} displayPath
 */
function serveFile(req, res, filePath, displayPath) {
  fs.stat(filePath, (statErr, stat) => {
    if (statErr || !stat.isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(`404 Not Found: ${displayPath}`);
      return;
    }
    const contentType = MIME.get(path.extname(filePath).toLowerCase()) ?? 'application/octet-stream';
    const rangeHeader = req.headers.range;
    if (typeof rangeHeader === 'string' && /^bytes=\d*-\d*$/i.test(rangeHeader)) {
      const [rawStart, rawEnd] = rangeHeader.replace(/^bytes=/i, '').split('-');
      const start = rawStart === '' ? 0 : Number(rawStart);
      const end = rawEnd === '' ? stat.size - 1 : Math.min(Number(rawEnd), stat.size - 1);
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= stat.size) {
        res.writeHead(416, { 'content-range': `bytes */${stat.size}` });
        res.end();
        return;
      }
      res.writeHead(206, {
        'content-type': contentType,
        'content-range': `bytes ${start}-${end}/${stat.size}`,
        'accept-ranges': 'bytes',
        'content-length': String(end - start + 1),
        'cache-control': 'no-store',
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, {
      'content-type': contentType,
      'accept-ranges': 'bytes',
      'content-length': String(stat.size),
      'cache-control': 'no-store',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('405 Method Not Allowed');
    return;
  }

  // ⛔ Dans un `try` (audit du 22/09, F2) : `GET /%E0` levait une `URIError` non rattrapée et
  // arrêtait le serveur — n'importe qui sur le réseau local, avec `--host 0.0.0.0`.
  let urlPath;
  try {
    urlPath = decodeURIComponent((req.url ?? '/').split('?')[0]);
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('400 Bad Request');
    return;
  }

  if (sourcesOverride && urlPath === '/maps/catalog-sources.json') {
    serveFile(req, res, sourcesOverride, 'maps/catalog-sources.json');
    return;
  }

  for (const mount of mounts) {
    if (urlPath.startsWith(mount.prefix)) {
      const sub = urlPath.slice(mount.prefix.length);
      const mountedPath = path.resolve(mount.dir, sub);
      if (mountedPath !== mount.dir && !mountedPath.startsWith(mount.dir + path.sep)) {
        res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('403 Forbidden');
        return;
      }
      serveFile(req, res, mountedPath, urlPath);
      return;
    }
  }

  const relative = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const filePath = path.resolve(root, relative);

  // Traversée de répertoire : refusée. Le serveur ne sort jamais de la racine servie.
  if (filePath !== root && !filePath.startsWith(root + path.sep)) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('403 Forbidden');
    return;
  }

  serveFile(req, res, filePath, relative);
});

server.listen(port, host, () => {
  console.log(`Serveur statique : http://${host === '0.0.0.0' ? '<ip-du-poste>' : host}:${port}/  (racine ${root})`);
  for (const m of mounts) {
    console.log(`  Montage lecture seule : ${m.prefix} → ${m.dir}`);
  }
  if (sourcesOverride) {
    console.log(`  Registre des packs (lecture seule) : /maps/catalog-sources.json → ${sourcesOverride}`);
  }
  if (host !== '127.0.0.1') {
    // Le dire, et pas seulement le faire : quelqu'un qui a tapé `--host` pour une manipulation
    // de cinq minutes ne doit pas laisser le dépôt ouvert au réseau tout l'après-midi sans y penser.
    console.log(`⚠ Écoute sur ${host} : le dépôt est accessible depuis tout le réseau local.`);
  }
});
