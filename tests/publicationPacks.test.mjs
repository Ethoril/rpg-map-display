// @ts-check
// I-8 : choisir les cartes en ligne. L'état du bucket est la sélection ; un plan envoie, publie le
// catalogue réduit, puis retire — dans cet ordre — et un retrait sans confirmation ne fait rien.
// rclone est simulé : la porte reste hermétique.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  lirePacksLocaux,
  fichiersEnLigne,
  cartesDuPack,
  planPublication,
  catalogueReduit,
  appliquerPlan,
  dossierDuCatalogue,
  SUFFIXES_CARTE,
} from '../scripts/publication-packs.mjs';

const DOSSIER = '147e65965dc15407ccd449d4';

/** Poste simulé : un registre, un manifeste, un pack préparé de trois cartes. */
function poste() {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'publication-'));
  const output = path.join(racine, 'dist');
  fs.mkdirSync(output);
  const maps = ['a', 'b', 'c'].map((id) => ({ id, name: `Carte ${id}`, folder: id === 'c' ? 'Vaisseau' : undefined }));
  fs.writeFileSync(path.join(output, 'catalog.json'), JSON.stringify({ version: 1, maps }));
  for (const { id } of maps) {
    for (const s of SUFFIXES_CARTE) fs.writeFileSync(path.join(output, `${id}${s}`), 'x'.repeat(id === 'a' ? 100 : 10));
  }
  const manifeste = path.join(racine, 'pack.json');
  fs.writeFileSync(manifeste, JSON.stringify({ id: 'rt', name: 'RT', source: racine, output, pxPerCell: 60 }));
  const registre = path.join(racine, 'catalog-sources.json');
  fs.writeFileSync(
    registre,
    JSON.stringify({
      version: 1,
      packs: [
        { id: 'local', name: 'Dépôt', catalogUrl: 'maps/catalog.json', kind: 'maps' },
        { id: 'rt', name: 'Rogue Trader', catalogUrl: `https://cartes.example/${DOSSIER}/catalog.json`, kind: 'maps' },
      ],
    })
  );
  const locaux = path.join(racine, 'packs-locaux.json');
  fs.writeFileSync(locaux, JSON.stringify({ manifestes: [manifeste] }));
  return { racine, output, manifeste, registre, locaux };
}

/**
 * rclone simulé : un bucket en mémoire, et le journal des appels.
 *
 * @param {Set<string>} bucket noms de fichiers du dossier du pack
 * @param {{ echoue?: string }} [o] sous-commande qui échoue
 */
function fauxRclone(bucket, o = {}) {
  /** @type {{ args: string[], entree?: string, catalogue?: any }[]} */
  const appels = [];
  /** @type {import('../scripts/publication-packs.mjs').Rclone} */
  const rclone = async (args, options = {}) => {
    /** @type {{ args: string[], entree?: string, catalogue?: any }} */
    const appel = { args, entree: options.entree };
    appels.push(appel);
    if (o.echoue === args[0]) return { code: 1, stdout: '', stderr: 'panne simulée' };
    const lignes = (options.entree ?? '').split('\n').filter(Boolean);
    if (args[0] === 'lsf') return { code: 0, stdout: [...bucket].join('\n') + '\n', stderr: '' };
    if (args[0] === 'copy') for (const f of lignes) bucket.add(f);
    if (args[0] === 'delete') for (const f of lignes) bucket.delete(f);
    if (args[0] === 'copyto') {
      appel.catalogue = JSON.parse(fs.readFileSync(args[1], 'utf8'));
      bucket.add('catalog.json');
    }
    return { code: 0, stdout: '', stderr: '' };
  };
  return { rclone, appels };
}

const enLigne = (/** @type {string[]} */ ids) => new Set(ids.flatMap((id) => SUFFIXES_CARTE.map((s) => `${id}${s}`)));

test('PUB-1 packs du poste : dossier du bucket tiré du registre, fichier absent = aucun pack', () => {
  const p = poste();
  const { packs, erreurs } = lirePacksLocaux(p.locaux, p.registre);
  assert.deepEqual(erreurs, []);
  assert.equal(packs.length, 1);
  assert.equal(packs[0].dossier, DOSSIER);
  assert.equal(packs[0].name, 'Rogue Trader');
  assert.deepEqual(lirePacksLocaux(path.join(p.racine, 'absent.json'), p.registre), { packs: [], erreurs: [] });
  assert.throws(() => dossierDuCatalogue('https://cartes.example/catalog.json'));
});

test('PUB-2 un pack hors registre est rapporté, jamais publié sous un dossier deviné', () => {
  const p = poste();
  fs.writeFileSync(p.manifeste, JSON.stringify({ id: 'inconnu', name: 'X', source: p.racine, output: p.output, pxPerCell: 60 }));
  const { packs, erreurs } = lirePacksLocaux(p.locaux, p.registre);
  assert.equal(packs.length, 0);
  assert.match(erreurs[0], /absent du registre/);
});

test('PUB-3 présence en ligne lue sur l’image, poids des trois fichiers du poste', async () => {
  const p = poste();
  const pack = lirePacksLocaux(p.locaux, p.registre).packs[0];
  const { rclone } = fauxRclone(new Set(['a.webp', 'a.thumb.webp', 'a.scene.json', 'robots.txt']));
  const cartes = cartesDuPack(pack, await fichiersEnLigne(rclone, pack.dossier));
  assert.deepEqual(
    cartes.map((c) => [c.id, c.enLigne, c.octets, c.folder]),
    [['a', true, 300, null], ['b', false, 30, null], ['c', false, 30, 'Vaisseau']]
  );
});

test('PUB-4 plan : envois, retraits, poids, refus d’une carte inconnue', () => {
  const cartes = [
    { id: 'a', name: 'A', folder: null, octets: 300, enLigne: true },
    { id: 'b', name: 'B', folder: null, octets: 30, enLigne: false },
    { id: 'c', name: 'C', folder: null, octets: 30, enLigne: true },
  ];
  const plan = planPublication(cartes, ['b', 'c']);
  assert.deepEqual(plan.envois, ['b']);
  assert.deepEqual(plan.retraits, ['a']);
  assert.equal(plan.octetsEnvoyes, 30);
  assert.equal(plan.octetsRetires, 300);
  assert.deepEqual(plan.enLigneApres, ['b', 'c']);
  assert.throws(() => planPublication(cartes, ['z']), /inconnue/);
});

test('PUB-5 appliquer : envoi, puis catalogue réduit aux cartes en ligne, puis retrait', async () => {
  const p = poste();
  const pack = lirePacksLocaux(p.locaux, p.registre).packs[0];
  const bucket = enLigne(['a']);
  const { rclone, appels } = fauxRclone(bucket);
  const cartes = cartesDuPack(pack, await fichiersEnLigne(rclone, pack.dossier));
  const plan = planPublication(cartes, ['b', 'c']);
  await appliquerPlan({ pack, plan, confirmeRetrait: true, rclone });

  const ordre = appels.map((a) => a.args[0]);
  assert.deepEqual(ordre, ['lsf', 'copy', 'copyto', 'delete']);
  assert.ok(appels[1].args.includes(`r2:depot-cartes-rpg-display/${DOSSIER}`));
  assert.deepEqual(appels[1].entree?.split('\n').filter(Boolean).sort(), [...enLigne(['b', 'c'])].sort());
  assert.deepEqual(appels[2].catalogue.maps.map((/** @type {any} */ m) => m.id), ['b', 'c']);
  assert.equal(appels[2].args[2], `r2:depot-cartes-rpg-display/${DOSSIER}/catalog.json`);
  assert.deepEqual(appels[3].entree?.split('\n').filter(Boolean).sort(), [...enLigne(['a'])].sort());
  assert.deepEqual([...bucket].sort(), [...enLigne(['b', 'c']), 'catalog.json'].sort());
  // Le poste garde tout.
  for (const id of ['a', 'b', 'c']) for (const s of SUFFIXES_CARTE) assert.ok(fs.existsSync(path.join(p.output, `${id}${s}`)));
});

test('PUB-6 retrait sans confirmation : refusé avant la moindre commande', async () => {
  const p = poste();
  const pack = lirePacksLocaux(p.locaux, p.registre).packs[0];
  const bucket = enLigne(['a', 'b']);
  const { rclone, appels } = fauxRclone(bucket);
  const plan = planPublication(cartesDuPack(pack, bucket), ['b', 'c']);
  await assert.rejects(appliquerPlan({ pack, plan, confirmeRetrait: false, rclone }), /non confirmé/);
  assert.equal(appels.length, 0);
  assert.deepEqual([...bucket].sort(), [...enLigne(['a', 'b'])].sort());
});

test('PUB-7 envoi en échec : ni catalogue ni retrait', async () => {
  const p = poste();
  const pack = lirePacksLocaux(p.locaux, p.registre).packs[0];
  const bucket = enLigne(['a']);
  const { rclone, appels } = fauxRclone(bucket, { echoue: 'copy' });
  const plan = planPublication(cartesDuPack(pack, bucket), ['b']);
  await assert.rejects(appliquerPlan({ pack, plan, confirmeRetrait: true, rclone }), /Envoi interrompu/);
  assert.deepEqual(appels.map((a) => a.args[0]), ['copy']);
  assert.ok(bucket.has('a.webp'));
});

test('PUB-8 recocher une carte la remet sous le même nom de fichier', async () => {
  const p = poste();
  const pack = lirePacksLocaux(p.locaux, p.registre).packs[0];
  const bucket = enLigne(['a']);
  const { rclone } = fauxRclone(bucket);
  await appliquerPlan({ pack, plan: planPublication(cartesDuPack(pack, bucket), []), confirmeRetrait: true, rclone });
  assert.ok(!bucket.has('a.webp'));
  await appliquerPlan({ pack, plan: planPublication(cartesDuPack(pack, bucket), ['a']), confirmeRetrait: false, rclone });
  assert.ok(bucket.has('a.webp') && bucket.has('a.scene.json'));
});

test('PUB-9 catalogue réduit : ordre et champs du catalogue préparé conservés', () => {
  const cat = { version: 1, maps: [{ id: 'a', x: 1 }, { id: 'b', x: 2 }, { id: 'c', x: 3 }] };
  assert.deepEqual(catalogueReduit(cat, ['c', 'a']), { version: 1, maps: [{ id: 'a', x: 1 }, { id: 'c', x: 3 }] });
});

test('PUB-10 pack jamais envoyé (rclone : dossier introuvable, code 3) = rien en ligne ; autre échec remonté', async () => {
  /** @type {(code: number) => import('../scripts/publication-packs.mjs').Rclone} */
  const rc = (code) => async () => ({ code, stdout: '', stderr: 'directory not found' });
  assert.deepEqual([...(await fichiersEnLigne(rc(3), DOSSIER))], []);
  await assert.rejects(fichiersEnLigne(rc(1), DOSSIER), /lsf a échoué/);
});
