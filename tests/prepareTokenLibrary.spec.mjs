// @ts-check
//
// V-03 — le formulaire de pion de l'outil écrit-il vraiment ce qu'il affiche ?
//
// Écrit le 9 août 2026 après une revue par mutation. L'éditeur de pions avait gagné les champs
// `id`, `visionBright`, `visionDim` et `maxHp`, et 660 lignes de changement n'apportaient aucun
// test : forcer `visionDim: 0, hp: null` sur tout pion généré laissait les 330
// tests unitaires et les 8 scénarios de pion au vert.
//
// ⚠ Ce n'est pas un défaut théorique. Sur un étage sombre, un pion à `visionDim: 0` ne contribue
// **rien** à l'union de vision : le PJ n'éclairerait plus rien à table, et la bibliothèque
// distribuerait le défaut à chaque réinstanciation.
//
// La leçon est déjà consignée dans `ETAT.md` : le bouton « Copier l'entrée JSON » est devenu
// inopérant en silence parce qu'aucun test ne l'exerçait. Un formulaire sans test est un
// formulaire dont personne ne saura qu'il a cessé de remplir un champ.
//
// ⛔ Le test est hermétique et n'écrit **rien** dans `maps/` : il intercepte `/api/tokens/save`
// et vérifie la charge utile. Écrire pour de vrai ferait muter le dépôt à chaque exécution, ce
// que la suite s'interdit depuis que la préparation de cartes a été sortie de `maps/`.

import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Réponse minimale de `/api/sources` : elle ne sert qu'à faire apparaître l'outil. */
const SOURCES = {
  defaults: { targetPxPerCell: 140, maxTexturePx: 8192, quality: 90 },
  sources: [
    {
      file: 'fixture.dd2vtt',
      name: 'Fixture',
      bytes: 100,
      cellsX: 10,
      cellsY: 8,
      densiteSource: 64,
      sourceWidth: 640,
      sourceHeight: 512,
      walls: 0,
      portals: 0,
      lights: 0,
      declares: { walls: 0, portals: 0, lights: 0 },
      bakedLighting: false,
      warnings: [],
    },
  ],
  illisibles: [],
};

test('V-03 — les champs du formulaire arrivent intacts dans l’entrée de bibliothèque', async ({
  page,
}) => {
  /** @type {any} */
  let charge = null;

  await page.route('**/api/sources', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(SOURCES) })
  );
  await page.route('**/api/tokens', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ tokens: [], errors: [] }),
    })
  );
  // La bibliothèque de cartes est interrogée au démarrage comme celle des pions : sans cette
  // route, l'outil resterait masqué et les assertions suivantes n'auraient plus de sujet.
  await page.route('**/api/maps', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ maps: [] }) })
  );
  // La section des liaisons interroge une scène au démarrage. Sans cette route elle échouerait
  // dans le journal — sans conséquence ici, mais un journal en erreur masque les vrais messages.
  await page.route('**/api/scene?*', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ id: 'fixture', levels: [], links: [] }),
    })
  );

  await page.route('**/api/tokens/save', (route) => {
    charge = route.request().postDataJSON();
    return route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        imageUrl: 'maps/tokens/sonde-vision.webp',
        tokens: [
          {
            id: charge?.entry?.id,
            name: charge?.entry?.name,
            imageUrl: 'maps/tokens/sonde-vision.webp',
            kind: charge?.entry?.kind,
            sizeCells: charge?.entry?.sizeCells,
            speedCells: charge?.entry?.speedCells,
            visionDim: charge?.entry?.visionDim,
            emitsLight: null,
            borderColor: charge?.entry?.borderColor,
            maxHp: charge?.entry?.maxHp,
          },
        ],
      }),
    });
  });

  await page.goto('/prepare.html');
  await expect(page.locator('#outil')).not.toHaveClass(/cache/);
  // Le fabricant vit dans l'atelier Pions : un champ caché ne se remplit pas.
  await page.click('#onglet-pions');

  // Une vraie image de pion (copie figée de goblin.webp, I-7 : maps/tokens/ est hors de git) plutôt qu'un pixel inventé : le générateur la décode, la recadre et
  // la réencode réellement. Une fixture d'un seul pixel « vérifierait » un redimensionnement qui
  // n'a jamais eu lieu — c'est l'erreur déjà corrigée sur les fixtures de cartes.
  await page.setInputFiles('#token-file-input', {
    name: 'goblin.webp',
    mimeType: 'image/webp',
    buffer: fs.readFileSync(path.join(rootDir, 'fixtures/images/pion-goblin.webp')),
  });

  // Le bouton reste désarmé tant qu'aucune image n'est chargée : son activation est le signal
  // que le décodage a abouti, et il évite d'attendre une durée choisie au hasard.
  await expect(page.locator('#btn-generate-token')).toBeEnabled();

  await page.fill('#token-id', 'sonde-vision');
  await page.fill('#token-label', 'Sonde de vision');
  await page.selectOption('#token-kind', 'pc');
  await page.fill('#token-size-cells', '1');
  await page.fill('#token-speed-cells', '4');
  await page.fill('#token-vision-dim', '12');
  await page.fill('#token-max-hp', '23');
  // Saisi avec des espaces en trop : il doit partir normalisé, sinon il ferait un second dossier.
  await page.fill('#token-folder', '  Sondes   de test ');

  await page.click('#btn-generate-token');

  await expect.poll(() => charge, { timeout: 5000 }).not.toBeNull();

  // ⭐ Le cœur du test : des valeurs **distinctes des défauts** du formulaire (10 pour la
  // vision, 3 pour la vitesse). Réutiliser les défauts laisserait passer un champ ignoré.
  //
  // ⛔ La « Vision claire » a été retirée du formulaire ET du modèle le 26/08/2026
  // (chantier Z) : le moteur n'a jamais lu qu'un seul rayon, et il n'y en aura qu'un. Le
  // champ restant dit désormais ce qu'il est — la portée DANS LE NOIR.
  expect(charge.entry.visionDim).toBe(12);
  expect(charge.entry.maxHp).toBe(23);
  expect(charge.entry.speedCells).toBe(4);
  expect(charge.entry.kind).toBe('pc');
  expect(charge.entry.id).toBe('sonde-vision');
  expect(charge.entry.name).toBe('Sonde de vision');
  expect(charge.entry.folder).toBe('Sondes de test');

  // L'image part bien avec l'entrée, et sous le plafond de bibliothèque de 256 Kio — celui de la
  // campagne, à 24 Kio, ne s'applique pas à un fichier posé sur disque et référencé par URL.
  expect(charge.imageDataUrl.startsWith('data:image/webp')).toBe(true);
  expect(charge.imageDataUrl.length).toBeLessThanOrEqual(256 * 1024);

  // Et la bibliothèque affichée se rafraîchit avec ce que le serveur a répondu : sans cela, le
  // mainteneur ne saurait pas si son enregistrement a abouti.
  await expect(page.locator('#tokens-liste')).toContainText('Sonde de vision');

  // C-11 — le pion enregistré quitte le formulaire : un second clic ne doit pas le réécrire en
  // croyant en créer un autre. Le dossier reste, pour enchaîner une série au même endroit.
  await expect(page.locator('#token-id')).toHaveValue('');
  await expect(page.locator('#token-label')).toHaveValue('Pion');
  await expect(page.locator('#btn-generate-token')).toBeDisabled();
  await expect(page.locator('#fabrique-titre')).toHaveText('Nouveau pion');
  await expect(page.locator('#token-folder')).toHaveValue('  Sondes   de test ');
  await expect(page.locator('#btn-nouveau-pion')).toBeEnabled();
});

// ─────────────────────────────────────────────────────────────────────────────────────────────
// V-02 — l'identifiant de scène envoyé au serveur est-il le bon ?
//
// Trouvé au premier vrai clic sur « Créer la liaison », le 9 août 2026 : le bouton se grisait et
// rien ne se passait. `POST /api/scene/links` répondait **400 — Identifiant de scène manquant**.
//
// ⭐ La cause tient à une confusion de document. `GET /api/scene` renvoie le document de scène tel
// quel, c'est-à-dire une **campagne**, dont les clés racine sont `schemaVersion`, `campaignId`,
// `name`, `levels`, `links`, `tokens`, `templates` et `settings`. **Il n'existe pas de champ
// `id`**, et `campaignId` vaut `campaign-<sceneId>` : ni l'un ni l'autre n'est la clé attendue par
// le serveur, qui écrit `maps/<sceneId>.links.json`.
//
// ⚠ Le mécanisme des liaisons était pourtant couvert : un test unitaire prouve que `prepareMaps`
// fusionne `maps/<id>.links.json` dans la scène produite. Mais **rien ne couvrait l'aller-retour
// navigateur → serveur**, et c'est exactement là que le défaut vivait. Un maillon prouvé de chaque
// côté d'une soudure non testée.
// ─────────────────────────────────────────────────────────────────────────────────────────────

const SCENE_ID = 'village-test';

/** Document de scène **réaliste** : une campagne, donc sans champ `id`. */
const SCENE = {
  schemaVersion: 2,
  campaignId: `campaign-${SCENE_ID}`,
  name: 'Village de test',
  levels: [
    {
      id: 'rdc',
      name: 'Rez-de-chaussée',
      order: 0,
      imageUrl: 'maps/tokens/goblin.webp',
      pxPerCell: 10,
      widthCells: 100,
      heightCells: 100,
      grid: { type: 'square', offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: true },
      walls: [],
      portals: [],
      lights: [],
      ambient: { level: 1, baked: false },
    },
    {
      id: 'etage',
      name: 'Étage',
      order: 1,
      imageUrl: 'maps/tokens/goblin.webp',
      pxPerCell: 10,
      widthCells: 100,
      heightCells: 100,
      grid: { type: 'square', offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.25, visible: true },
      walls: [],
      portals: [],
      lights: [],
      ambient: { level: 1, baked: false },
    },
  ],
  links: [],
  tokens: [],
  templates: [],
  settings: {},
};

test('V-02 — la liaison enregistrée porte l’identifiant de scène du catalogue', async ({ page }) => {
  /** @type {any} */
  let charge = null;

  await page.route('**/api/sources', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(SOURCES) })
  );
  await page.route('**/api/tokens', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ tokens: [], errors: [] }),
    })
  );
  // La bibliothèque de cartes est interrogée au démarrage comme celle des pions : sans cette
  // route, l'outil resterait masqué et les assertions suivantes n'auraient plus de sujet.
  await page.route('**/api/maps', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ maps: [] }) })
  );
  await page.route('**/maps/catalog.json', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ maps: [{ id: SCENE_ID, name: 'Village de test' }] }),
    })
  );
  await page.route('**/api/scene?*', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(SCENE) })
  );
  await page.route('**/api/scene/links', (route) => {
    charge = route.request().postDataJSON();
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });

  await page.goto('/prepare.html');
  await expect(page.locator('#outil')).not.toHaveClass(/cache/);
  await page.click('#onglet-liaisons');

  // La scène du catalogue est sélectionnée et ses deux étages remontent dans l'éditeur.
  await expect(page.locator('#link-scene-select')).toHaveValue(SCENE_ID);
  await expect(page.locator('#link-level-select option')).toHaveCount(2);

  // Extrémité A : armer, puis désigner une case sur la carte. Un clic sans déplacement — même
  // position pour la pression et le relèvement — sinon le geste est interprété comme un glisser.
  await page.click('#link-pick-a');
  const viewport = page.locator('#prep-map-viewport');
  const boite = await viewport.boundingBox();
  if (!boite) throw new Error('Vue de carte absente');
  const cx = boite.x + boite.width / 2;
  const cy = boite.y + boite.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.up();

  // ⭐ Extrémité B : **le même geste**, sur l'autre étage. Le bouton d'étage emmène la vue, la
  // tape pose la case — et il n'existe plus aucun second endroit où l'étage d'arrivée pourrait
  // être choisi différemment de celui qu'on regarde.
  await page.click('#link-level-choices button[data-level-id="etage"]');
  const bx = cx + 60;
  const by = cy + 30;
  await page.mouse.move(bx, by);
  // La case lue sous le curseur est celle que la tape va poser : si les deux divergeaient, le
  // mainteneur viserait une case et en enregistrerait une autre.
  const luSousLeCurseur = (await page.locator('#prep-map-cell-info').innerText()).replace('Case : ', '').split(',').map((n) => Number(n.trim()));
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator('#link-b-state')).toContainText(`case ${luSousLeCurseur[0]}, ${luSousLeCurseur[1]}`);
  await page.fill('#link-label', 'Escalier nord');

  await expect(page.locator('#link-create')).toBeEnabled();
  await page.click('#link-create');

  await expect.poll(() => charge, { timeout: 5000 }).not.toBeNull();

  // ⭐ Le cœur du test. Avant correctif, `sceneId` partait `undefined` : le serveur refusait, et
  // un message de succès aurait annoncé `maps/undefined.links.json`.
  expect(charge.sceneId).toBe(SCENE_ID);
  expect(charge.sceneId).not.toBe(SCENE.campaignId);
  expect(Array.isArray(charge.links)).toBe(true);
  expect(charge.links).toHaveLength(1);
  expect(charge.links[0].a.levelId).toBe('rdc');
  expect(charge.links[0].b.levelId).toBe('etage');

  // ⚠ Une extrémité de liaison porte un `CellPoint` — `{ cellX, cellY }` — et non une `Cell`
  // `{ a, b }`. La vue de carte rend une `Cell` ; c'est `setEndpoint` qui convertit. Les deux
  // formes se ressemblent assez pour qu'une confusion passe inaperçue jusqu'à ce qu'un pion
  // téléporté atterrisse ailleurs, d'où l'assertion sur la forme des deux extrémités.
  expect(charge.links[0].b.at).toEqual({ cellX: luSousLeCurseur[0], cellY: luSousLeCurseur[1] });
  expect(Object.keys(charge.links[0].a.at).sort()).toEqual(['cellX', 'cellY']);
});

// ─────────────────────────────────────────────────────────────────────────────────────────────
// C-11 — après « Éditer », on doit pouvoir repartir d'un pion neuf.
//
// Signalé par le mainteneur le 01/10/2026 : une fois un pion ouvert, rien ne permettait d'en
// créer un autre. L'identifiant restait celui du pion édité, et enregistrer l'écrasait.

test('C-11 — « Nouveau pion » vide le formulaire du pion édité, identifiant compris', async ({
  page,
}) => {
  await page.route('**/api/sources', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(SOURCES) })
  );
  await page.route('**/api/tokens', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        tokens: [
          {
            id: 'elysia',
            name: 'Elysia',
            imageUrl: 'maps/tokens/goblin.webp',
            kind: 'pc',
            sizeCells: 1,
            speedCells: 5,
            visionDim: 12,
            emitsLight: null,
            borderColor: '#3366ff',
            maxHp: 14,
            folder: 'Joueurs',
          },
          {
            id: 'ogre',
            name: 'Ogre',
            imageUrl: 'maps/tokens/goblin.webp',
            kind: 'npc',
            sizeCells: 2,
            speedCells: 3,
            visionDim: 1,
            emitsLight: null,
            borderColor: '#aa3300',
            maxHp: 40,
          },
        ],
        errors: [],
      }),
    })
  );
  await page.route('**/api/maps', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ maps: [] }) })
  );

  await page.goto('/prepare.html#pions');
  await expect(page.locator('#outil')).not.toHaveClass(/cache/);
  await expect(page.locator('#btn-nouveau-pion')).toBeEnabled();

  // Rangement : le pion sans dossier à découvert, l'autre dans son dossier, proposé à la saisie.
  await expect(page.locator('.pions-dossier[data-folder="Joueurs"]')).toContainText('Elysia');
  await expect(page.locator('.pions-dossier')).toHaveCount(1);
  await expect(page.locator('#token-folders option')).toHaveAttribute('value', 'Joueurs');

  await page.locator('.pion', { hasText: 'Elysia' }).locator('button', { hasText: 'Éditer' }).click();
  await expect(page.locator('#token-folder')).toHaveValue('Joueurs');
  await expect(page.locator('#fabrique-titre')).toContainText('Modifier « Elysia »');
  await expect(page.locator('#token-id')).toHaveValue('elysia');
  await expect(page.locator('#btn-generate-token')).toHaveText('Mettre à jour le pion');

  await page.click('#btn-nouveau-pion');
  await expect(page.locator('#fabrique-titre')).toHaveText('Nouveau pion');
  await expect(page.locator('#token-id')).toHaveValue('');
  await expect(page.locator('#token-folder')).toHaveValue('');
  await expect(page.locator('#token-vision-dim')).toHaveValue('1');
  await expect(page.locator('#btn-generate-token')).toHaveText('Générer & enregistrer pion');
  await expect(page.locator('#btn-nouveau-pion')).toBeEnabled();
});
