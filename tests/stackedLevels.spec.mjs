// @ts-check
import zlib from 'node:zlib';
import { test, expect } from '@playwright/test';
import { installBrowserTransport, waitForApp } from './browserTestTransport.mjs';

/**
 * Lot 2 — Chantier C : Multi-étages empilés (décisions D6-B & D7-A, cadrage §4 & §6).
 *
 * Scénarios vérifiés sur vrai Canvas 2D + synchronisation 2 pages (MJ + Tablette) :
 * 1. Recette décisive vue joueurs (`player.html`) avec brouillard actif + D7-A :
 *    - Cour `L0` visible (jamais noircie par le fog `L1`), avec léger voile / désaturation D7-A ;
 *    - Étage actif `L1` en pleine couleur dans la pièce explorée ;
 *    - Pièce non explorée de `L1` + ennemi non vu sur `L1` strictement noirs `(0, 0, 0)` ;
 *    - Recoin non vu de `L0` + ennemi non vu sur `L0` strictement noirs `(0, 0, 0)` (zéro fuite de silhouette D7-A) ;
 *    - Allié `L0` visible dans la cour ; pion `L0` sous l'emprise opaque de `L1` masqué ;
 *    - Zéro UI ajoutée sur `player.html`.
 * 2. Interaction directe D6-B sur `player.html` + synchro `gm.html` :
 *    - Tap sur pion `L0` visible : sélectionne sans basculer `activeLevelId` (Règle 4) ;
 *    - Tap au-dessus du pion `L0` occulté sous `L1` : ne le sélectionne jamais ;
 *    - Déplacement préparé + confirmé sur `L0` : traverse une zone où seul `L1` a un mur,
 *      synchronise `token.move` au MJ et révèle le fog de trajet sur `L0` même si le MJ regarde `L1`.
 * 3. Interaction directe D6-B sur `gm.html` + synchro `player.html` :
 *    - Glisser-déposer d'un pion `L0` visible depuis `L1` sans basculer d'étage ;
 *    - Glisser au-dessus d'un pion `L0` occulté sous `L1` ne le saisit jamais.
 * 4. Voile d'altitude D7-A côté MJ (`gm.html`) : la cour `L0` vue sous `L1` est assombrie et désaturée.
 * 5. Bascule de variante (`level.variant`) sur étage empilé + repli propre si découpe 404.
 */

// ── Fabrique PNG RGBA minimale en mémoire (zéro dépendance externe) ──────────────────────────

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** @param {Buffer} buf */
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** @param {string} type @param {Buffer} data */
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/**
 * Construit un PNG RGBA exact `width × height`.
 * @param {number} width
 * @param {number} height
 * @param {(x: number, y: number) => [number, number, number, number]} pixelFn
 * @returns {Buffer}
 */
function makeRgbaPng(width, height, pixelFn) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filtre None
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixelFn(x, y);
      const off = rowStart + 1 + x * 4;
      raw[off] = r;
      raw[off + 1] = g;
      raw[off + 2] = b;
      raw[off + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8 bits/canal
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// Images 100×80 (ratio exact 10×8 cases) :
// Bâtiment L1 : x ∈ [30..70) (cases 3..6), y ∈ [10..70) (cases 1..6)
const inBuilding = (/** @type {number} */ x, /** @type {number} */ y) =>
  x >= 30 && x < 70 && y >= 10 && y < 70;

const PNG_L0_COURTYARD = makeRgbaPng(100, 80, () => [40, 210, 50, 255]); // vert vif
const PNG_L1_CUTOUT_DAY = makeRgbaPng(100, 80, (x, y) =>
  inBuilding(x, y) ? [220, 120, 40, 255] : [0, 0, 0, 0]
); // terre cuite opaque + cour transparente
const PNG_L1_CUTOUT_NIGHT = makeRgbaPng(100, 80, (x, y) =>
  inBuilding(x, y) ? [60, 95, 225, 255] : [0, 0, 0, 0]
); // bleu nuit opaque + cour transparente
const PNG_L1_FULL_FALLBACK = makeRgbaPng(100, 80, () => [185, 50, 185, 255]); // magenta plein cadre
const PNG_L0_HIVER = makeRgbaPng(100, 80, () => [200, 200, 200, 255]); // habillage « toits » gris neutre
// J-13 : une annexe d'un seul niveau (cases 8..9 × 1..2) en plus du bâtiment de L1.
const inAnnexe = (/** @type {number} */ x, /** @type {number} */ y) => x >= 80 && y >= 10 && y < 30;
const PNG_L0_EMPRISE = makeRgbaPng(100, 80, (x, y) =>
  inBuilding(x, y) || inAnnexe(x, y) ? [10, 10, 10, 255] : [0, 0, 0, 0]
); // emprise des bâtiments du RDC
const PNG_L0_TOITS = makeRgbaPng(100, 80, (x, y) =>
  inBuilding(x, y) || inAnnexe(x, y) ? [235, 215, 30, 255] : [40, 210, 50, 255]
); // toits jaunes, cour verte
const PNG_L0_TOITS_HIVER = makeRgbaPng(100, 80, (x, y) =>
  inBuilding(x, y) || inAnnexe(x, y) ? [250, 250, 250, 255] : [200, 200, 200, 255]
); // toits enneigés
const PNG_L2_CUTOUT = makeRgbaPng(100, 80, (x, y) =>
  x >= 30 && x < 50 && y >= 10 && y < 70 ? [150, 60, 200, 255] : [0, 0, 0, 0]
); // étage 2 : la moitié Ouest du bâtiment, violette

/** @param {import('@playwright/test').BrowserContext} context */
async function installerRoutesEmpilees(context) {
  await context.route('**/maps/generated/stack-l0.png', (route) =>
    route.fulfill({ body: PNG_L0_COURTYARD, contentType: 'image/png' })
  );
  await context.route('**/maps/generated/stack-l1-cutout-day.png', (route) =>
    route.fulfill({ body: PNG_L1_CUTOUT_DAY, contentType: 'image/png' })
  );
  await context.route('**/maps/generated/stack-l1-cutout-night.png', (route) =>
    route.fulfill({ body: PNG_L1_CUTOUT_NIGHT, contentType: 'image/png' })
  );
  await context.route('**/maps/generated/stack-l1-full.png', (route) =>
    route.fulfill({ body: PNG_L1_FULL_FALLBACK, contentType: 'image/png' })
  );
  await context.route('**/maps/generated/stack-l0-hiver.png', (route) =>
    route.fulfill({ body: PNG_L0_HIVER, contentType: 'image/png' })
  );
  for (const [nom, png] of /** @type {[string, Buffer][]} */ ([
    ['stack-l0-emprise.png', PNG_L0_EMPRISE],
    ['stack-l0-toits.png', PNG_L0_TOITS],
    ['stack-l0-toits-hiver.png', PNG_L0_TOITS_HIVER],
    ['stack-l2-cutout.png', PNG_L2_CUTOUT],
  ])) {
    await context.route(`**/maps/generated/${nom}`, (route) => route.fulfill({ body: png, contentType: 'image/png' }));
  }
  await context.route('**/maps/generated/stack-l0-toits-404.png', (route) => route.fulfill({ status: 404 }));
  await context.route('**/maps/generated/stack-l1-cutout-404.png', (route) =>
    route.fulfill({ status: 404 })
  );
  await context.route('**/maps/generated/*.thumb.webp', (route) => route.fulfill({ status: 404 }));
}

/** @param {{ activeLevelId?: string, brokenCutout?: boolean }} [opts] */
function makeStackedSnapshot(opts = {}) {
  const activeLevelId = opts.activeLevelId ?? 'etage-l1';
  const brokenCutout = opts.brokenCutout ?? false;
  const l0 = {
    id: 'ext-l0',
    name: 'Cour extérieure',
    order: 0,
    imageUrl: 'maps/generated/stack-l0.png',
    videoUrl: null,
    animatedOverlays: [],
    pxPerCell: 100,
    widthCells: 10,
    heightCells: 8,
    grid: { type: 'square', offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.05, visible: true },
    terrainCost: null,
    walls: [
      // Niche en (0, 3) ouverte à l'Est : invisible depuis (1, 1) et (1, 5), visible en passant par (1, 3)
      [{ cellX: 0, cellY: 3 }, { cellX: 1, cellY: 3 }],
      [{ cellX: 0, cellY: 4 }, { cellX: 1, cellY: 4 }],
      // Recoin fermé en bas à gauche (0..2, 6..7) abritant un ennemi non vu en (1, 7)
      [{ cellX: 0, cellY: 6 }, { cellX: 3, cellY: 6 }, { cellX: 3, cellY: 8 }],
    ],
    portals: [],
    lights: [],
    ambient: { level: 1, baked: false },
  };
  const l1 = {
    id: 'etage-l1',
    name: 'Étage 1 (découpé)',
    order: 1,
    imageUrl: 'maps/generated/stack-l1-full.png',
    videoUrl: null,
    cutoutImageUrl: brokenCutout
      ? 'maps/generated/stack-l1-cutout-404.png'
      : 'maps/generated/stack-l1-cutout-day.png',
    stackOverLevelId: 'ext-l0',
    activeVariantId: brokenCutout ? 'broken' : 'day',
    variants: [
      {
        id: 'day',
        label: 'Jour',
        imageUrl: 'maps/generated/stack-l1-full.png',
        videoUrl: null,
        cutoutImageUrl: 'maps/generated/stack-l1-cutout-day.png',
      },
      {
        id: 'night',
        label: 'Nuit',
        imageUrl: 'maps/generated/stack-l1-full.png',
        videoUrl: null,
        cutoutImageUrl: 'maps/generated/stack-l1-cutout-night.png',
      },
      ...(brokenCutout
        ? [
            {
              id: 'broken',
              label: 'Découpe absente',
              imageUrl: 'maps/generated/stack-l1-full.png',
              videoUrl: null,
              cutoutImageUrl: 'maps/generated/stack-l1-cutout-404.png',
            },
          ]
        : []),
    ],
    animatedOverlays: [],
    pxPerCell: 100,
    widthCells: 10,
    heightCells: 8,
    grid: { type: 'square', offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.05, visible: true },
    terrainCost: null,
    walls: [
      // Mur sur L1 uniquement en x=2 (ne doit PAS bloquer le déplacement de pj-cour sur L0 !)
      [{ cellX: 2, cellY: 0 }, { cellX: 2, cellY: 8 }],
      // Pièce Est de L1 (x=5..7, y=1..7) totalement cloisonnée : non explorée et non vue depuis (3, 3)
      [
        { cellX: 5, cellY: 1 },
        { cellX: 7, cellY: 1 },
        { cellX: 7, cellY: 7 },
        { cellX: 5, cellY: 7 },
        { cellX: 5, cellY: 1 },
      ],
    ],
    portals: [],
    lights: [],
    ambient: { level: 1, baked: false },
  };
  return {
    campaign: {
      schemaVersion: 2,
      campaignId: 'c-stacked-lot2',
      name: 'Pilote Empilement',
      levels: [l0, l1],
      links: [],
      tokens: [
        // Allié PJ dans la cour L0 (visible, déplaçable en D6-B)
        {
          id: 'pj-cour',
          levelId: 'ext-l0',
          cell: { a: 1, b: 1 },
          sizeCells: 1,
          kind: 'pc',
          imageUrl: '',
          borderColor: '#ff00ff',
          label: 'Lyra',
          hidden: false,
          visionDim: 4,
          emitsLight: null,
          speedCells: 6,
          playerMovable: true,
          locked: false,
          elevation: 0,
          markers: [],
          hp: { current: 12, max: 12 },
          health: 'unharmed',
          mounted: false,
        },
        // Pion L0 dans la vision de pj-cour mais SOUS le plancher opaque de L1 (x=4, y=4)
        {
          id: 'pnj-sous-plancher',
          levelId: 'ext-l0',
          cell: { a: 4, b: 4 },
          sizeCells: 1,
          kind: 'npc',
          imageUrl: '',
          borderColor: '#00ffff',
          label: 'Mule',
          hidden: false,
          visionDim: 0,
          emitsLight: null,
          speedCells: 4,
          playerMovable: true,
          locked: false,
          elevation: 0,
          markers: [],
          hp: { current: 8, max: 8 },
          health: 'unharmed',
          mounted: false,
        },
        // Ennemi non vu sur L0, caché derrière le mur y=6 en (1, 7)
        {
          id: 'ennemi-l0',
          levelId: 'ext-l0',
          cell: { a: 1, b: 7 },
          sizeCells: 1,
          kind: 'npc',
          imageUrl: '',
          borderColor: '#00ffff',
          label: 'Guetteur',
          hidden: false,
          visionDim: 0,
          emitsLight: null,
          speedCells: 4,
          playerMovable: false,
          locked: false,
          elevation: 0,
          markers: [],
          hp: { current: 6, max: 6 },
          health: 'unharmed',
          mounted: false,
        },
        // PJ sur l'étage L1 dans la pièce Ouest explorée/visible (3, 3)
        {
          id: 'pj-etage',
          levelId: 'etage-l1',
          cell: { a: 3, b: 3 },
          sizeCells: 1,
          kind: 'pc',
          imageUrl: '',
          borderColor: '#ffff00',
          label: 'Aldric',
          hidden: false,
          visionDim: 4,
          emitsLight: null,
          speedCells: 5,
          playerMovable: true,
          locked: false,
          elevation: 0,
          markers: [],
          hp: { current: 15, max: 15 },
          health: 'unharmed',
          mounted: false,
        },
        // Ennemi non vu dans la pièce Est non explorée de L1 (6, 3)
        {
          id: 'ennemi-l1',
          levelId: 'etage-l1',
          cell: { a: 6, b: 3 },
          sizeCells: 1,
          kind: 'npc',
          imageUrl: '',
          borderColor: '#00ffff',
          label: 'Ombre',
          hidden: false,
          visionDim: 0,
          emitsLight: null,
          speedCells: 4,
          playerMovable: false,
          locked: false,
          elevation: 0,
          markers: [],
          hp: { current: 10, max: 10 },
          health: 'unharmed',
          mounted: false,
        },
      ],
      templates: [],
      settings: {},
    },
    activeLevelId,
    selectedTokenId: null,
  };
}

/**
 * Pile à trois étages avec toits (J-13) : RDC habillé (jour / hiver / toit absent), étage 1 et
 * étage 2 découpés, un PNJ du RDC sous le toit de l'annexe et un PJ à l'étage 2.
 * @param {string} activeLevelId
 */
function makeToitsSnapshot(activeLevelId) {
  const snap = makeStackedSnapshot({ activeLevelId });
  const [l0, l1] = /** @type {any[]} */ (snap.campaign.levels);
  l0.activeVariantId = 'jour';
  l0.variants = [
    {
      id: 'jour', label: 'Jour', imageUrl: 'maps/generated/stack-l0.png', videoUrl: null, moment: 'day',
      cutoutImageUrl: 'maps/generated/stack-l0-emprise.png', roofImageUrl: 'maps/generated/stack-l0-toits.png',
    },
    { id: 'hiver', label: 'Hiver', imageUrl: 'maps/generated/stack-l0-toits-hiver.png', videoUrl: null, roofImageUrl: 'maps/generated/stack-l0-toits-hiver.png' },
    { id: 'casse', label: 'Toit absent', imageUrl: 'maps/generated/stack-l0.png', videoUrl: null, roofImageUrl: 'maps/generated/stack-l0-toits-404.png' },
  ];
  // Une porte du RDC dans l'annexe (sous le toit) et une dans la cour.
  l0.portals = [
    { id: 'porte-annexe', a: { cellX: 8, cellY: 2 }, b: { cellX: 9, cellY: 2 }, state: 'closed', freestanding: false },
    { id: 'porte-cour', a: { cellX: 7, cellY: 5 }, b: { cellX: 7, cellY: 6 }, state: 'closed', freestanding: false },
  ];
  /** @type {any[]} */ (snap.campaign.levels).push({
    ...l1,
    id: 'etage-l2',
    name: 'Étage 2 (découpé)',
    order: 2,
    cutoutImageUrl: 'maps/generated/stack-l2-cutout.png',
    stackOverLevelId: 'etage-l1',
    activeVariantId: undefined,
    variants: undefined,
    walls: [],
  });
  /** @type {any[]} */ (snap.campaign.tokens).push({
    ...snap.campaign.tokens.find((/** @type {any} */ t) => t.id === 'pnj-sous-plancher'),
    id: 'pnj-annexe',
    cell: { a: 8, b: 1 },
    label: 'Annexe',
  });
  // Un PJ à l'étage 2, pour que l'étage soit vu.
  /** @type {any[]} */ (snap.campaign.tokens).push({
    ...snap.campaign.tokens.find((/** @type {any} */ t) => t.id === 'pj-etage'),
    id: 'pj-etage2',
    levelId: 'etage-l2',
    cell: { a: 3, b: 5 },
  });
  return snap;
}

/**
 * Convertit le centre d'une case (cellX + 0.5, cellY + 0.5) en coordonnées viewport CSS + pixels canvas.
 * @param {import('@playwright/test').Page} page
 * @param {number} a
 * @param {number} b
 */
async function cellCoords(page, a, b) {
  return page.evaluate(({ a, b }) => {
    const app = /** @type {any} */ (window).__RPG_APP__;
    const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('board'));
    const rect = canvas.getBoundingClientRect();
    const mapX = (a + 0.5) * 100;
    const mapY = (b + 0.5) * 100;
    const screen = app.camera.mapToScreen({ x: mapX, y: mapY });
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    const px = Math.round(screen.screenX * scaleX);
    const py = Math.round(screen.screenY * scaleY);
    return {
      clientX: rect.left + screen.screenX,
      clientY: rect.top + screen.screenY,
      px,
      py,
    };
  }, { a, b });
}

/**
 * Lit le pixel RGBA du canvas au centre d'une case (ou à un décalage relatif en cases).
 * @param {import('@playwright/test').Page} page
 * @param {number} cellX
 * @param {number} cellY
 */
async function readCellPixel(page, cellX, cellY) {
  return page.evaluate(({ cellX, cellY }) => {
    const app = /** @type {any} */ (window).__RPG_APP__;
    const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('board'));
    const rect = canvas.getBoundingClientRect();
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    const screen = app.camera.mapToScreen({ x: cellX * 100, y: cellY * 100 });
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    const px = Math.max(0, Math.min(canvas.width - 1, Math.round(screen.screenX * scaleX)));
    const py = Math.max(0, Math.min(canvas.height - 1, Math.round(screen.screenY * scaleY)));
    const [r, g, b, a] = ctx.getImageData(px, py, 1, 1).data;
    return { r, g, b, a };
  }, { cellX, cellY });
}

/**
 * Lit l'échantillon de couleur maximal (sur un petit carré 15×15 autour du centre de la case)
 * pour détecter la présence d'un pion ou confirmer son absence totale.
 * @param {import('@playwright/test').Page} page
 * @param {number} a
 * @param {number} b
 */
async function sampleCellBox(page, a, b) {
  return page.evaluate(({ a, b }) => {
    const app = /** @type {any} */ (window).__RPG_APP__;
    const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('board'));
    const rect = canvas.getBoundingClientRect();
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    const tl = app.camera.mapToScreen({ x: (a + 0.05) * 100, y: (b + 0.05) * 100 });
    const br = app.camera.mapToScreen({ x: (a + 0.95) * 100, y: (b + 0.95) * 100 });
    const x0 = Math.max(0, Math.round(tl.screenX * scaleX));
    const y0 = Math.max(0, Math.round(tl.screenY * scaleY));
    const x1 = Math.min(canvas.width, Math.round(br.screenX * scaleX));
    const y1 = Math.min(canvas.height, Math.round(br.screenY * scaleY));
    const w = Math.max(1, x1 - x0);
    const h = Math.max(1, y1 - y0);
    const data = ctx.getImageData(x0, y0, w, h).data;
    let maxR = 0;
    let maxG = 0;
    let maxB = 0;
    let magentaPixels = 0;
    let cyanPixels = 0;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const bl = data[i + 2];
      if (r > maxR) maxR = r;
      if (g > maxG) maxG = g;
      if (bl > maxB) maxB = bl;
      if (r > 110 && bl > 110 && g < 110) magentaPixels++;
      if (g > 130 && bl > 130 && r < 100) cyanPixels++;
    }
    return { maxR, maxG, maxB, magentaPixels, cyanPixels };
  }, { a, b });
}

/** Attend que les masques de vision de L0 et L1 soient bien reçus et décodés sur `player.html`. */
async function waitForStackedVision(/** @type {import('@playwright/test').Page} */ player) {
  await expect
    .poll(
      () =>
        player.evaluate(async () => {
          const store = await import('../js/state/store.js');
          const app = /** @type {any} */ (window).__RPG_APP__;
          const camp = store.getCampaign();
          const l0 = camp?.levels.find((l) => l.id === 'ext-l0');
          const l1 = camp?.levels.find((l) => l.id === 'etage-l1');
          return Boolean(
            l0 &&
              l1 &&
              app.getPlayerVisibleCanvas(l0) &&
              app.getPlayerVisibleCanvas(l1)
          );
        }),
      { timeout: 10000 }
    )
    .toBe(true);
}

/**
 * Pixels qui s'écartent de la couleur médiane dans une bande de 40 × 16 px autour d'un point de
 * carte : un repère (mur, porte) tracé là. `vertical` : bande haute et étroite, pour un trait vertical.
 * @param {import('@playwright/test').Page} page
 * @param {number} mx
 * @param {number} my
 * @param {boolean} [vertical]
 */
async function compterTraits(page, mx, my, vertical = true) {
  return page.evaluate(({ mx, my, vertical }) => {
    const app = /** @type {any} */ (window).__RPG_APP__;
    const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('board'));
    const rect = canvas.getBoundingClientRect();
    const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    const sc = app.camera.mapToScreen({ x: mx, y: my });
    const k = canvas.width / Math.max(1, rect.width);
    const [w, h] = vertical ? [40, 16] : [16, 40];
    const d = ctx.getImageData(Math.round(sc.screenX * k) - w / 2, Math.round(sc.screenY * k) - h / 2, w, h).data;
    /** @type {number[][]} */
    const px = [];
    for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]]);
    const med = [0, 1, 2].map((c) => px.map((p) => p[c]).sort((a, b) => a - b)[px.length >> 1]);
    return px.filter((p) => Math.abs(p[0] - med[0]) + Math.abs(p[1] - med[1]) + Math.abs(p[2] - med[2]) > 60).length;
  }, { mx, my, vertical });
}

/** Force une frame synchrone sur une page après changement visuel. */
async function flushFrame(/** @type {import('@playwright/test').Page} */ page) {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        /** @type {any} */ (window).__RPG_APP__.frameLoop.requestFrame();
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      })
  );
}

test.describe('Lot 2 — Multi-étages empilés (Chantier C, D6-B & D7-A)', () => {
  test('recette décisive vue joueurs avec brouillard actif + voile d’altitude D7-A + zéro UI', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await installerRoutesEmpilees(context);
    const sessionId = `stack-recette-${Date.now()}`;
    const snap = makeStackedSnapshot({ activeLevelId: 'etage-l1' });

    const player = await context.newPage();
    const gm = await context.newPage();
    /** @type {string[]} */
    const erreurs = [];
    gm.on('pageerror', (e) => erreurs.push(`gm: ${e.message}`));
    player.on('pageerror', (e) => erreurs.push(`player: ${e.message}`));

    await installBrowserTransport(player, sessionId, snap);
    await installBrowserTransport(gm, sessionId, snap);
    await Promise.all([
      player.goto(`/player.html?session=${sessionId}`),
      gm.goto(`/gm.html?session=${sessionId}`),
    ]);
    await Promise.all([waitForApp(player), waitForApp(gm)]);
    await waitForStackedVision(player);

    // Attendre que la découpe L1 soit peinte (pixel intérieur pièce visible (4, 2) = terre cuite vive)
    await expect
      .poll(async () => {
        await flushFrame(player);
        return readCellPixel(player, 4.5, 2.5);
      }, { timeout: 10000 })
      .toMatchObject({ r: expect.any(Number) });
    await expect
      .poll(async () => {
        await flushFrame(player);
        const p = await readCellPixel(player, 4.5, 2.5);
        return p.r > 180 && p.g > 90 && p.b < 70;
      }, { timeout: 10000 })
      .toBe(true);

    // 1. Cour extérieure L0 en (2, 1) : JAMAIS noircie par le fog de L1 !
    const courStacked = await readCellPixel(player, 2.5, 1.5);
    expect(courStacked.g).toBeGreaterThan(90);
    expect(courStacked.g - courStacked.r).toBeGreaterThan(40);

    // 2. Allié L0 dans la cour (1, 1) : visible et dessiné (anneau magenta détectable)
    const allyBox = await sampleCellBox(player, 1, 1);
    expect(allyBox.magentaPixels).toBeGreaterThan(5);

    // 3. Pion L0 sous le plancher opaque de L1 en (4, 4) : masqué par L1 (terre cuite, 0 pixel cyan)
    const underFloorPixel = await readCellPixel(player, 4.5, 4.5);
    expect(underFloorPixel.r).toBeGreaterThan(180);
    expect(underFloorPixel.b).toBeLessThan(70);
    const underFloorBox = await sampleCellBox(player, 4, 4);
    expect(underFloorBox.cyanPixels).toBe(0);

    // 4. Pièce Est non explorée de L1 + ennemi non vu en (6, 3) : strictement noir (0, 0, 0)
    const unseenL1Box = await sampleCellBox(player, 6, 3);
    expect(unseenL1Box.maxR).toBe(0);
    expect(unseenL1Box.maxG).toBe(0);
    expect(unseenL1Box.maxB).toBe(0);

    // 5. Ennemi non vu sur L0 derrière le mur en (1, 7) : strictement noir (0, 0, 0)
    //    Vérifie aussi que le voile d'altitude D7-A ne lève jamais le noir pur des zones non explorées.
    const unseenL0Box = await sampleCellBox(player, 1, 7);
    expect(unseenL0Box.maxR).toBe(0);
    expect(unseenL0Box.maxG).toBe(0);
    expect(unseenL0Box.maxB).toBe(0);

    // 6. Voile / désaturation d'altitude D7-A : comparer la cour L0 vue empilée sous L1 vs vue directe sur L0
    await player.evaluate(async () => {
      const store = await import('../js/state/store.js');
      store.selectLevel('ext-l0');
    });
    await expect
      .poll(async () => {
        await flushFrame(player);
        const p = await readCellPixel(player, 2.5, 1.5);
        return p.g;
      }, { timeout: 8000 })
      .toBeGreaterThan(190);
    const courDirect = await readCellPixel(player, 2.5, 1.5);

    const chromaDirect = Math.max(courDirect.r, courDirect.g, courDirect.b) - Math.min(courDirect.r, courDirect.g, courDirect.b);
    const chromaStacked = Math.max(courStacked.r, courStacked.g, courStacked.b) - Math.min(courStacked.r, courStacked.g, courStacked.b);
    // D7-A doit réellement atténuer la luminance ET la saturation de l'étage inférieur
    expect(courStacked.g).toBeLessThan(courDirect.g - 35);
    expect(chromaStacked).toBeLessThan(chromaDirect - 40);

    // 7. Zéro UI ajoutée sur player.html
    await expect(player.locator('#gm-variant-select')).toHaveCount(0);
    await expect(player.locator('.gm-panel')).toHaveCount(0);
    expect(erreurs).toEqual([]);
    await context.close();
  });

  test('D6-B sur player.html : sélection & déplacement direct d’un pion L0 visible, rejet sous L1, et fog de trajet L0 chez le MJ', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await installerRoutesEmpilees(context);
    const sessionId = `stack-d6b-player-${Date.now()}`;
    const snap = makeStackedSnapshot({ activeLevelId: 'etage-l1' });

    const player = await context.newPage();
    const gm = await context.newPage();
    /** @type {string[]} */
    const erreurs = [];
    gm.on('pageerror', (e) => erreurs.push(`gm: ${e.message}`));
    player.on('pageerror', (e) => erreurs.push(`player: ${e.message}`));

    await installBrowserTransport(player, sessionId, snap);
    await installBrowserTransport(gm, sessionId, snap);
    await Promise.all([
      player.goto(`/player.html?session=${sessionId}`),
      gm.goto(`/gm.html?session=${sessionId}`),
    ]);
    await Promise.all([waitForApp(player), waitForApp(gm)]);
    await waitForStackedVision(player);

    // Attendre que la découpe L1 soit peinte et prête pour le hit-test alpha
    await expect
      .poll(async () => {
        await flushFrame(player);
        const p = await readCellPixel(player, 4.5, 2.5);
        return p.r > 180 && p.b < 70;
      }, { timeout: 10000 })
      .toBe(true);

    // Vérifier que la niche (0, 3) sur L0 n'est PAS encore explorée côté MJ avant le déplacement
    const nicheAvant = await gm.evaluate(async () => {
      const store = await import('../js/state/store.js');
      const { decodeFogPng, isCellVisibleInMask, getOrExtractMaskAlpha } = await import('../js/vision/fog.js');
      const png = store.getSessionFog('ext-l0');
      if (!png) return false;
      const canvas = await decodeFogPng(png, 10, 8);
      const alpha = getOrExtractMaskAlpha(canvas, 10, 8);
      return Boolean(alpha && isCellVisibleInMask({ a: 0, b: 3 }, alpha, 10, 8, 'square'));
    });
    expect(nicheAvant).toBe(false);

    // 1. Tap sur la case (4, 4) occupée par pnj-sous-plancher SUR L0 (occulté par L1) → AUCUNE sélection !
    const underCoords = await cellCoords(player, 4, 4);
    await player.mouse.click(underCoords.clientX, underCoords.clientY);
    const selAfterUnder = await player.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return { selected: store.getRenderSnapshot().selectedToken?.id ?? null, level: store.getActiveLevel()?.id };
    });
    expect(selAfterUnder).toEqual({ selected: null, level: 'etage-l1' });

    // 2. Tap sur pj-cour en (1, 1) (visible dans la cour L0) → sélectionne sans changer d'étage (Règle 4)
    const pjCoords = await cellCoords(player, 1, 1);
    await player.mouse.click(pjCoords.clientX, pjCoords.clientY);
    await expect
      .poll(() =>
        player.evaluate(async () => {
          const store = await import('../js/state/store.js');
          return {
            selected: store.getRenderSnapshot().selectedToken?.id ?? null,
            level: store.getActiveLevel()?.id,
          };
        })
      )
      .toEqual({ selected: 'pj-cour', level: 'etage-l1' });

    // 3. Tap sur une case opaque de L1 en (4, 2) alors que pj-cour (L0) est sélectionné → désélectionne, ne déplace PAS sous le plafond !
    const opaqueL1Coords = await cellCoords(player, 4, 2);
    await player.mouse.click(opaqueL1Coords.clientX, opaqueL1Coords.clientY);
    await expect
      .poll(() =>
        player.evaluate(async () => {
          const store = await import('../js/state/store.js');
          const tok = store.getCampaign()?.tokens.find((t) => t.id === 'pj-cour');
          return { selected: store.getRenderSnapshot().selectedToken?.id ?? null, cell: tok?.cell };
        })
      )
      .toEqual({ selected: null, cell: { a: 1, b: 1 } });

    // 4. Re-sélectionner pj-cour (1, 1), puis 2 taps sur (1, 5) (marche dans la cour L0 en passant par (1, 3)!)
    await player.mouse.click(pjCoords.clientX, pjCoords.clientY);
    const destCoords = await cellCoords(player, 1, 5);
    await player.mouse.click(destCoords.clientX, destCoords.clientY); // 1er tap : préparation
    await player.mouse.click(destCoords.clientX, destCoords.clientY); // 2e tap : validation

    // pj-cour arrive en (1, 5) sur les DEUX pages, sans basculer d'étage actif
    await expect
      .poll(() =>
        gm.evaluate(async () => {
          const store = await import('../js/state/store.js');
          const tok = store.getCampaign()?.tokens.find((t) => t.id === 'pj-cour');
          return { cell: tok?.cell, levelId: tok?.levelId, gmActive: store.getActiveLevel()?.id };
        })
      )
      .toEqual({ cell: { a: 1, b: 5 }, levelId: 'ext-l0', gmActive: 'etage-l1' });

    expect(
      await player.evaluate(async () => (await import('../js/state/store.js')).getActiveLevel()?.id)
    ).toBe('etage-l1');

    // 5. Effet décisif sur le brouillard de trajet L0 : la niche (0, 3), visible uniquement depuis l'étape
    //    intermédiaire (1, 3), DOIT maintenant être explorée dans le masque de L0 publié par le MJ !
    await expect
      .poll(
        () =>
          gm.evaluate(async () => {
            const store = await import('../js/state/store.js');
            const { decodeFogPng, isCellVisibleInMask, getOrExtractMaskAlpha } = await import('../js/vision/fog.js');
            const png = store.getSessionFog('ext-l0');
            if (!png) return false;
            const canvas = await decodeFogPng(png, 10, 8);
            const alpha = getOrExtractMaskAlpha(canvas, 10, 8);
            return Boolean(alpha && isCellVisibleInMask({ a: 0, b: 3 }, alpha, 10, 8, 'square'));
          }),
        { timeout: 6000 }
      )
      .toBe(true);

    // 6. Vérifier aussi qu'un mur présent UNIQUEMENT sur L1 (en x=2) n'empêche pas pj-cour d'aller en (2, 5) sur L0
    const pos15 = await cellCoords(player, 1, 5);
    const pos25 = await cellCoords(player, 2, 5);
    await player.mouse.click(pos15.clientX, pos15.clientY);
    await player.mouse.click(pos25.clientX, pos25.clientY);
    await player.mouse.click(pos25.clientX, pos25.clientY);
    await expect
      .poll(() =>
        gm.evaluate(async () => {
          const store = await import('../js/state/store.js');
          return store.getCampaign()?.tokens.find((t) => t.id === 'pj-cour')?.cell;
        })
      )
      .toEqual({ a: 2, b: 5 });

    expect(erreurs).toEqual([]);
    await context.close();
  });

  test('D6-B sur gm.html : glisser-déposer direct d’un pion L0 visible, rejet du pion L0 occulté sous L1', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await installerRoutesEmpilees(context);
    const sessionId = `stack-d6b-gm-${Date.now()}`;
    const snap = makeStackedSnapshot({ activeLevelId: 'etage-l1' });

    const player = await context.newPage();
    const gm = await context.newPage();
    /** @type {string[]} */
    const erreurs = [];
    gm.on('pageerror', (e) => erreurs.push(`gm: ${e.message}`));
    player.on('pageerror', (e) => erreurs.push(`player: ${e.message}`));

    await installBrowserTransport(player, sessionId, snap);
    await installBrowserTransport(gm, sessionId, snap);
    await Promise.all([
      player.goto(`/player.html?session=${sessionId}`),
      gm.goto(`/gm.html?session=${sessionId}`),
    ]);
    await Promise.all([waitForApp(player), waitForApp(gm)]);

    await expect
      .poll(async () => {
        await flushFrame(gm);
        const p = await readCellPixel(gm, 4.5, 2.5);
        return p.r > 150 && p.b < 90;
      }, { timeout: 10000 })
      .toBe(true);

    // 1. Tenter de saisir et glisser pnj-sous-plancher en (4, 4) (occulté par L1) → doit rester en (4, 4) !
    const fromUnder = await cellCoords(gm, 4, 4);
    const toUnder = await cellCoords(gm, 3, 4);
    await gm.mouse.move(fromUnder.clientX, fromUnder.clientY);
    await gm.mouse.down();
    await gm.mouse.move(toUnder.clientX, toUnder.clientY, { steps: 6 });
    await gm.mouse.up();

    const muleCell = await gm.evaluate(async () => {
      const store = await import('../js/state/store.js');
      return store.getCampaign()?.tokens.find((t) => t.id === 'pnj-sous-plancher')?.cell;
    });
    expect(muleCell).toEqual({ a: 4, b: 4 });

    // 2. Glisser-déposer pj-cour (visible dans la cour L0) de (1, 1) vers (2, 2) sans quitter etage-l1
    const fromCour = await cellCoords(gm, 1, 1);
    const toCour = await cellCoords(gm, 2, 2);
    await gm.mouse.move(fromCour.clientX, fromCour.clientY);
    await gm.mouse.down();
    await gm.mouse.move(toCour.clientX, toCour.clientY, { steps: 8 });
    await gm.mouse.up();

    await expect
      .poll(() =>
        player.evaluate(async () => {
          const store = await import('../js/state/store.js');
          const tok = store.getCampaign()?.tokens.find((t) => t.id === 'pj-cour');
          return { cell: tok?.cell, levelId: tok?.levelId };
        })
      )
      .toEqual({ cell: { a: 2, b: 2 }, levelId: 'ext-l0' });

    expect(
      await gm.evaluate(async () => (await import('../js/state/store.js')).getActiveLevel()?.id)
    ).toBe('etage-l1');
    expect(erreurs).toEqual([]);
    await context.close();
  });

  test('J-14 murs côté MJ : sur un étage empilé, ses murs ne se tracent que sur sa découpe', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await installerRoutesEmpilees(context);
    const sessionId = `stack-murs-${Date.now()}`;
    const snap = makeStackedSnapshot({ activeLevelId: 'etage-l1' });
    const gm = await context.newPage();
    /** @type {string[]} */
    const erreurs = [];
    gm.on('pageerror', (e) => erreurs.push(e.message));
    await installBrowserTransport(gm, sessionId, snap);
    await gm.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(gm);
    await expect
      .poll(async () => {
        await flushFrame(gm);
        const p = await readCellPixel(gm, 4.5, 2.5);
        return p.r > 150 && p.b < 90;
      }, { timeout: 10000 })
      .toBe(true);
    await flushFrame(gm);
    // Le mur x = 2 de L1 court dans la cour, hors de la découpe : plus de trait.
    expect(await compterTraits(gm, 200, 450), 'mur de L1 hors découpe').toBe(0);
    // Le mur x = 5 de L1 (pièce Est) est sur la découpe : toujours tracé.
    expect(await compterTraits(gm, 500, 400), 'mur de L1 sur la découpe').toBeGreaterThan(10);
    // Affichage seulement : la donnée ne change pas.
    expect(
      await gm.evaluate(async () => (await import('../js/state/store.js')).getCampaign()?.levels.find((l) => l.id === 'etage-l1')?.walls.length)
    ).toBe(2);
    expect(erreurs).toEqual([]);
    await context.close();
  });

  // Audit du 21/12/2026, C1-6 : murs et portes se dessinent dans la géométrie carrée (D-11) ; en
  // hexagones, les tester dans le réseau de cases efface un mur de la découpe.
  test('C1-6 murs côté MJ en hexagones : le mur est testé là où il est dessiné', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await installerRoutesEmpilees(context);
    const sessionId = `stack-murs-hexa-${Date.now()}`;
    const snap = makeStackedSnapshot({ activeLevelId: 'etage-l1' });
    for (const level of snap.campaign.levels) level.grid = { ...level.grid, type: 'hex' };
    const l1 = snap.campaign.levels.find((/** @type {any} */ l) => l.id === 'etage-l1');
    if (!l1) throw new Error('étage L1 absent');
    // Ce mur se dessine à y = 83 px, contre la façade nord de la découpe (y = 100) : il se trace.
    // Dans le réseau de cases, il tomberait vers y = 72, hors de portée de la découpe.
    // Il déborde à l'est du bâtiment, où rien d'autre que lui ne change la couleur.
    l1.walls = [[{ cellX: 4, cellY: 0.83 }, { cellX: 9, cellY: 0.83 }]];
    const gm = await context.newPage();
    await installBrowserTransport(gm, sessionId, snap);
    await gm.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(gm);
    await expect
      .poll(async () => {
        await flushFrame(gm);
        return compterTraits(gm, 820, 83, false);
      }, { timeout: 5000 })
      .toBeGreaterThan(10);
    await context.close();
  });

  // Contre-vérification du 22/12/2026 : le même défaut sur les portes, qui n'avait pas son test.
  test('C1-6 portes côté MJ en hexagones : la porte est testée sous le toit là où elle est dessinée', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await installerRoutesEmpilees(context);
    const sessionId = `stack-portes-hexa-${Date.now()}`;
    const snap = makeToitsSnapshot('etage-l2');
    for (const level of snap.campaign.levels) level.grid = { ...level.grid, type: 'hex' };
    const l0 = /** @type {any} */ (snap.campaign.levels.find((/** @type {any} */ l) => l.id === 'ext-l0'));
    // La première se dessine à y = 650 px, dans la cour, au sud du toit (qui finit à y = 606) ; dans le
    // réseau de cases elle tomberait à y = 563, sous le toit, et disparaîtrait. La seconde est dessous.
    l0.portals = [
      { id: 'porte-cour', a: { cellX: 4, cellY: 6.5 }, b: { cellX: 5, cellY: 6.5 }, state: 'closed', freestanding: false },
      { id: 'porte-toit', a: { cellX: 5.5, cellY: 4 }, b: { cellX: 6.5, cellY: 4 }, state: 'closed', freestanding: false },
    ];
    const gm = await context.newPage();
    await installBrowserTransport(gm, sessionId, snap);
    await gm.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(gm);
    /** Tirets rouges d'une porte fermée : l'ombre qu'elle porte ferait aussi un contraste, pas du rouge. */
    const traitsDePorte = (/** @type {number} */ mx, /** @type {number} */ my) =>
      gm.evaluate(({ mx, my }) => {
        const app = /** @type {any} */ (window).__RPG_APP__;
        const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('board'));
        const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
        const sc = app.camera.mapToScreen({ x: mx, y: my });
        const k = canvas.width / Math.max(1, canvas.getBoundingClientRect().width);
        const d = ctx.getImageData(Math.round(sc.screenX * k) - 15, Math.round(sc.screenY * k) - 8, 30, 16).data;
        let rouges = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] > d[i + 1] + 25 && d[i] > d[i + 2] + 25) rouges += 1;
        return rouges > 5;
      }, { mx, my });
    await expect
      .poll(async () => {
        await flushFrame(gm);
        return { cour: await traitsDePorte(425, 650), toit: await traitsDePorte(575, 400) };
      }, { timeout: 5000 })
      .toEqual({ cour: true, toit: false });
    await context.close();
  });

  test('voile d’altitude D7-A sur gm.html : la cour L0 vue sous L1 est assombrie et désaturée', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await installerRoutesEmpilees(context);
    const sessionId = `stack-voile-gm-${Date.now()}`;
    const snap = makeStackedSnapshot({ activeLevelId: 'etage-l1' });

    const gm = await context.newPage();
    /** @type {string[]} */
    const erreurs = [];
    gm.on('pageerror', (e) => erreurs.push(`gm: ${e.message}`));
    await installBrowserTransport(gm, sessionId, snap);
    await gm.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(gm);

    // Attendre que la découpe L1 soit peinte côté MJ (pièce visible (4, 2) = terre cuite).
    await expect
      .poll(async () => {
        await flushFrame(gm);
        const p = await readCellPixel(gm, 4.5, 2.5);
        return p.r > 150 && p.b < 90;
      }, { timeout: 10000 })
      .toBe(true);
    const courStacked = await readCellPixel(gm, 2.5, 1.5);

    // Même cour vue directement sur L0 (aucun étage au-dessus, donc aucun voile).
    await gm.evaluate(async () => {
      const store = await import('../js/state/store.js');
      store.selectLevel('ext-l0');
    });
    await expect
      .poll(async () => {
        await flushFrame(gm);
        return (await gm.evaluate(async () => (await import('../js/state/store.js')).getActiveLevel()?.id));
      }, { timeout: 8000 })
      .toBe('ext-l0');
    await flushFrame(gm);
    const courDirect = await readCellPixel(gm, 2.5, 1.5);

    const chroma = (/** @type {{r:number,g:number,b:number}} */ p) =>
      Math.max(p.r, p.g, p.b) - Math.min(p.r, p.g, p.b);
    // Mesuré : cour empilée g≈152, chroma≈91 ; cour directe g≈210, chroma≈170.
    expect(courStacked.g).toBeLessThan(courDirect.g - 35);
    expect(chroma(courStacked)).toBeLessThan(chroma(courDirect) - 40);
    expect(erreurs).toEqual([]);
    await context.close();
  });

  test('J-11 habillage intérieurs ouverts : la découpe du RDC est posée sur l’habillage, suit la nuit, et un 404 laisse l’habillage seul', async ({
    browser,
  }) => {
    const snap = makeStackedSnapshot({ activeLevelId: 'ext-l0' });
    const [l0, l1] = /** @type {any[]} */ (snap.campaign.levels);
    l0.activeVariantId = 'jour';
    l0.variants = [
      { id: 'jour', label: 'Jour', imageUrl: 'maps/generated/stack-l0.png', videoUrl: null, moment: 'day' },
      {
        id: 'hiver',
        label: 'Hiver',
        imageUrl: 'maps/generated/stack-l0-hiver.png',
        videoUrl: null,
        overlayImageUrl: 'maps/generated/stack-l1-cutout-day.png',
        overlayNightImageUrl: 'maps/generated/stack-l1-cutout-night.png',
      },
      {
        id: 'hiver-404',
        label: 'Hiver (découpe absente)',
        imageUrl: 'maps/generated/stack-l0-hiver.png',
        videoUrl: null,
        overlayImageUrl: 'maps/generated/stack-l1-cutout-404.png',
      },
    ];
    l1.variants[0].moment = 'day';
    l1.variants[1].moment = 'night';

    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await installerRoutesEmpilees(context);
    const sessionId = `stack-ouvert-${Date.now()}`;
    const gm = await context.newPage();
    const player = await context.newPage();
    /** @type {string[]} */
    const erreurs = [];
    gm.on('pageerror', (e) => erreurs.push(`gm: ${e.message}`));
    player.on('pageerror', (e) => erreurs.push(`player: ${e.message}`));
    await installBrowserTransport(gm, sessionId, snap);
    await installBrowserTransport(player, sessionId, snap);
    await Promise.all([gm.goto(`/gm.html?session=${sessionId}`), player.goto(`/player.html?session=${sessionId}`)]);
    await Promise.all([waitForApp(gm), waitForApp(player)]);

    /** Écart rouge − bleu au centre du bâtiment (case 4, 2) et hors bâtiment (case 8, 2), vue MJ. */
    const mesurer = async () => {
      await flushFrame(gm);
      const dedans = await readCellPixel(gm, 4.5, 2.5);
      const dehors = await readCellPixel(gm, 8.5, 2.5);
      return { dedans: dedans.r - dedans.b, dehors: dehors.r - dehors.b, dehorsVert: dehors.g - dehors.r };
    };
    const actives = (/** @type {import('@playwright/test').Page} */ page) =>
      page.evaluate(async () =>
        (await import('../js/state/store.js')).getCampaign()?.levels.map((l) => l.activeVariantId ?? null)
      );

    // 1. Habillage « Hiver », ambiance de jour ailleurs : intérieur de jour (terre cuite) posé dessus.
    await gm.selectOption('#gm-variant-select', 'hiver');
    await expect.poll(() => actives(player), { timeout: 8000 }).toEqual(['hiver', 'day']);
    await expect.poll(async () => (await mesurer()).dedans, { timeout: 8000 }).toBeGreaterThan(80);
    expect(Math.abs((await mesurer()).dehors), 'hors bâtiment : l’habillage seul').toBeLessThan(20);
    // Même chose sur la tablette (la case est dans le champ de vision de l'allié de la cour).
    await expect
      .poll(async () => {
        await flushFrame(player);
        const p = await readCellPixel(player, 4.5, 2.5);
        return p.r - p.b;
      }, { timeout: 8000 })
      .toBeGreaterThan(60);

    // 2. Ambiance Nuit : l'étage 1 passe en nuit, le RDC sans nuit garde son habillage,
    //    et l'intérieur posé devient celui de la nuit (bleu).
    await gm.selectOption('#gm-ambiance-select', 'night');
    await expect.poll(() => actives(player), { timeout: 8000 }).toEqual(['hiver', 'night']);
    await expect.poll(async () => (await mesurer()).dedans, { timeout: 8000 }).toBeLessThan(-80);

    // 3. Découpe introuvable : l'habillage s'affiche seul, sans écran noir ni erreur.
    await gm.selectOption('#gm-variant-select', 'hiver-404');
    await expect.poll(async () => Math.abs((await mesurer()).dedans), { timeout: 8000 }).toBeLessThan(20);
    const gris = await readCellPixel(gm, 4.5, 2.5);
    expect(gris.g, 'pas d’écran noir').toBeGreaterThan(60);
    await expect
      .poll(async () => {
        await flushFrame(player);
        const p = await readCellPixel(player, 4.5, 2.5);
        return { ecart: Math.abs(p.r - p.b) < 20, clair: p.g > 60 };
      }, { timeout: 8000 })
      .toEqual({ ecart: true, clair: true });

    await expect(player.locator('#gm-ambiance-select')).toHaveCount(0);
    expect(erreurs).toEqual([]);
    await context.close();
  });

  test('J-13 toits : au 2e étage, la base passe en vue toits, l’étage intermédiaire disparaît, les pions sous un toit sont cachés et insaisissables, le toit suit l’habillage, un 404 rend la pile entière', async ({
    browser,
  }) => {
    const snap = makeToitsSnapshot('etage-l2');

    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await installerRoutesEmpilees(context);
    const sessionId = `stack-toits-${Date.now()}`;
    const gm = await context.newPage();
    const player = await context.newPage();
    /** @type {string[]} */
    const erreurs = [];
    gm.on('pageerror', (e) => erreurs.push(`gm: ${e.message}`));
    player.on('pageerror', (e) => erreurs.push(`player: ${e.message}`));
    await installBrowserTransport(gm, sessionId, snap);
    await installBrowserTransport(player, sessionId, snap);
    await Promise.all([gm.goto(`/gm.html?session=${sessionId}`), player.goto(`/player.html?session=${sessionId}`)]);
    await Promise.all([waitForApp(gm), waitForApp(player)]);

    /** Couleur dominante d'un point : toit jaune, neige, terre cuite de L1, violet de L2, cour verte. */
    const lire = async (/** @type {import('@playwright/test').Page} */ page, /** @type {number} */ x, /** @type {number} */ y) => {
      await flushFrame(page);
      const p = await readCellPixel(page, x, y);
      if (p.b > p.g && p.r > p.g + 40) return 'violet';
      if (p.r > 150 && p.g > 150 && p.b < 110 && Math.abs(p.r - p.g) < 70) return 'toit';
      if (p.r > 150 && p.g > 150 && p.b > 150) return 'neige';
      // Terre cuite, aussi sous le voile d'altitude D7-A (assombrie) quand L1 est sous l'étage actif.
      if (p.r > p.g * 1.3 && p.r > p.b * 2 && p.r > 50) return 'terre-cuite';
      if (p.g > p.r + 40) return 'cour';
      return `?${p.r},${p.g},${p.b}`;
    };
    const vue = async (/** @type {import('@playwright/test').Page} */ page) => ({
      etage2: await lire(page, 3.5, 2.5),
      batimentSansEtage2: await lire(page, 5.5, 2.5),
      annexe: await lire(page, 9.5, 2.5),
      cour: await lire(page, 1.5, 4.5),
    });
    const attendu = { etage2: 'violet', batimentSansEtage2: 'toit', annexe: 'toit', cour: 'cour' };

    // 1. Au 2e étage : l'étage 2 ouvert, le reste des bâtiments sous les toits, la cour visible.
    await expect.poll(() => vue(gm), { timeout: 10000 }).toEqual(attendu);
    await expect.poll(() => vue(player), { timeout: 10000 }).toEqual(attendu);

    // 2. Pion du RDC sous le toit de l'annexe : caché (0 pixel cyan) et insaisissable ; pion de la cour visible.
    for (const page of [gm, player]) {
      await flushFrame(page);
      expect((await sampleCellBox(page, 8, 1)).cyanPixels, `pion sous le toit caché (${page === gm ? 'MJ' : 'joueurs'})`).toBe(0);
      expect((await sampleCellBox(page, 1, 1)).magentaPixels, 'pion de la cour visible').toBeGreaterThan(5);
    }
    // Côté MJ, les repères de porte du RDC ne se tracent pas sur les toits ; ceux de la cour, si.
    /** Pixels qui s'écartent de la couleur médiane autour d'un point de carte (un repère dessiné). */
    const traits = (/** @type {number} */ mx, /** @type {number} */ my) =>
      gm.evaluate(({ mx, my }) => {
        const app = /** @type {any} */ (window).__RPG_APP__;
        const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('board'));
        const rect = canvas.getBoundingClientRect();
        const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
        const sc = app.camera.mapToScreen({ x: mx, y: my });
        const k = canvas.width / Math.max(1, rect.width);
        const x0 = Math.round(sc.screenX * k) - 8;
        const y0 = Math.round(sc.screenY * k) - 20;
        const d = ctx.getImageData(x0, y0, 16, 40).data;
        /** @type {number[][]} */
        const px = [];
        for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]]);
        const med = [0, 1, 2].map((c) => px.map((p) => p[c]).sort((a, b) => a - b)[px.length >> 1]);
        return px.filter((p) => Math.abs(p[0] - med[0]) + Math.abs(p[1] - med[1]) + Math.abs(p[2] - med[2]) > 60).length;
      }, { mx, my });
    await flushFrame(gm);
    expect(await traits(825, 200), 'porte du RDC sous le toit : aucun repère').toBe(0);
    expect(await traits(700, 550), 'porte du RDC dans la cour : repère tracé').toBeGreaterThan(10);

    const sousToit = await cellCoords(gm, 8, 1);
    const ailleurs = await cellCoords(gm, 7, 3);
    await gm.mouse.move(sousToit.clientX, sousToit.clientY);
    await gm.mouse.down();
    await gm.mouse.move(ailleurs.clientX, ailleurs.clientY, { steps: 6 });
    await gm.mouse.up();
    expect(
      await gm.evaluate(async () =>
        (await import('../js/state/store.js')).getCampaign()?.tokens.find((t) => t.id === 'pnj-annexe')?.cell
      )
    ).toEqual({ a: 8, b: 1 });

    // 3. Le toit suit l'habillage du RDC (côté MJ, la variante de la base ne passe que par le store).
    await gm.evaluate(async () => (await import('../js/state/store.js')).setLevelVariant('ext-l0', 'hiver'));
    await expect.poll(async () => (await vue(gm)).annexe, { timeout: 8000 }).toBe('neige');

    // 4. Toit introuvable : la pile s'affiche entière, l'étage 1 réapparaît, pas d'écran noir.
    await gm.evaluate(async () => (await import('../js/state/store.js')).setLevelVariant('ext-l0', 'casse'));
    await expect
      .poll(async () => ({ batiment: (await vue(gm)).batimentSansEtage2, annexe: (await vue(gm)).annexe }), { timeout: 8000 })
      .toEqual({ batiment: 'terre-cuite', annexe: 'cour' });

    expect(erreurs).toEqual([]);
    await context.close();
  });

  test('variante à la volée sur étage empilé + repli propre plein cadre si découpe 404', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await installerRoutesEmpilees(context);
    const sessionId = `stack-variant-${Date.now()}`;
    const snap = makeStackedSnapshot({ activeLevelId: 'etage-l1', brokenCutout: true });

    const player = await context.newPage();
    const gm = await context.newPage();
    /** @type {string[]} */
    const erreurs = [];
    gm.on('pageerror', (e) => erreurs.push(`gm: ${e.message}`));
    player.on('pageerror', (e) => erreurs.push(`player: ${e.message}`));

    await installBrowserTransport(player, sessionId, snap);
    await installBrowserTransport(gm, sessionId, snap);
    await Promise.all([
      player.goto(`/player.html?session=${sessionId}`),
      gm.goto(`/gm.html?session=${sessionId}`),
    ]);
    await Promise.all([waitForApp(player), waitForApp(gm)]);
    await waitForStackedVision(player);

    // 1. Découpe initiale en 404 → repli automatique vers l'image plein cadre L1 (magenta visible en (4, 2))
    await expect
      .poll(async () => {
        await flushFrame(player);
        const p = await readCellPixel(player, 4.5, 2.5);
        return p.r > 150 && p.b > 150 && p.g < 90;
      }, { timeout: 10000 })
      .toBe(true);

    // 2. Basculer vers la variante Jour (découpe valide) → l'empilement se rétablit !
    //    Intérieur L1 = terre cuite, cour L0 en (2, 1) = vert visible
    await gm.selectOption('#gm-variant-select', 'day');
    await expect
      .poll(async () => {
        await flushFrame(player);
        const inside = await readCellPixel(player, 4.5, 2.5);
        const cour = await readCellPixel(player, 2.5, 1.5);
        return inside.r > 180 && inside.b < 70 && cour.g > 90 && cour.g - cour.r > 40;
      }, { timeout: 10000 })
      .toBe(true);

    // 3. Basculer vers la variante Nuit (découpe Nuit bleue) → intérieur L1 vire au bleu, cour L0 reste verte !
    await gm.selectOption('#gm-variant-select', 'night');
    await expect
      .poll(async () => {
        await flushFrame(player);
        const inside = await readCellPixel(player, 4.5, 2.5);
        const cour = await readCellPixel(player, 2.5, 1.5);
        return inside.b > 170 && inside.r < 110 && cour.g > 90 && cour.g - cour.r > 40;
      }, { timeout: 10000 })
      .toBe(true);

    expect(erreurs).toEqual([]);
    await context.close();
  });

  // ── Lot 1 des lenteurs de rendu (audit du 17/12/2026) : O2, O3, O4 ─────────────────────────

  test('O3 masque alpha hors fil : identique au chemin synchrone (±1 px de bord), sans jamais tracer l’image pleine taille sur le fil principal', async ({
    browser,
  }) => {
    // Fixture dédiée, plus grande que le masque (512 px) pour que la réduction compte : une ellipse
    // et un rectangle opaques, et une rampe d'alpha qui franchit le seuil d'occlusion. Rouge nul
    // partout : un masque lu sur le mauvais canal serait vide.
    const W = 1500;
    const H = 1000;
    const png = makeRgbaPng(W, H, (x, y) => {
      const ellipse = ((x - 500) / 350) ** 2 + ((y - 500) / 300) ** 2 <= 1;
      const rectangle = x >= 950 && x < 1400 && y >= 100 && y < 400;
      if (ellipse || rectangle) return [0, 120, 200, 255];
      if (x >= 950 && x < 1450 && y >= 550 && y < 900) return [0, 120, 200, Math.round(((x - 950) / 500) * 255)];
      return [0, 0, 0, 0];
    });
    const context = await browser.newContext();
    await context.route('**/maps/generated/o3-masque.png', (route) => route.fulfill({ body: png, contentType: 'image/png' }));
    const page = await context.newPage();
    await page.goto('/');
    const r = await page.evaluate(async () => {
      const bg = await import('../js/render/layers/background.js');
      const { STACK_CUTOUT_ALPHA_THRESHOLD: seuil } = await import('../js/core/constants.js');
      const url = 'maps/generated/o3-masque.png';
      const charger = () =>
        new Promise((ok, ko) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => ok(img);
          img.onerror = ko;
          img.src = url;
        });
      const a = /** @type {HTMLImageElement} */ (await charger());
      const synchrone = bg.extractCutoutAlphaMask(a);

      // Espions : ce que la préparation hors fil trace et décode sur le fil principal.
      /** @type {string[]} */
      const traces = [];
      /** @type {string[]} */
      const decodages = [];
      const drawImage = CanvasRenderingContext2D.prototype.drawImage;
      const createImageBitmapNatif = window.createImageBitmap;
      /** @this {CanvasRenderingContext2D} @param {any} source @param {any[]} reste */
      CanvasRenderingContext2D.prototype.drawImage = function (source, ...reste) {
        traces.push(source instanceof HTMLImageElement ? 'img' : `${source?.constructor?.name}:${source?.width}x${source?.height}`);
        return /** @type {any} */ (drawImage).call(this, source, ...reste);
      };
      /** @param {any} source @param {any[]} reste */
      const espion = (source, ...reste) => {
        decodages.push(source instanceof HTMLImageElement ? 'img' : source instanceof Blob ? 'blob' : String(source?.constructor?.name));
        return /** @type {any} */ (createImageBitmapNatif)(source, ...reste);
      };
      window.createImageBitmap = /** @type {any} */ (espion);
      let horsFil;
      /** @type {HTMLImageElement|null} */
      let b = null;
      try {
        // Lot 2 : l'image chargée par une couche — un seul téléchargement, d'où sort le niveau
        // de pyramide qui porte le masque.
        const couche = new bg.BackgroundLayer({});
        await couche.load(url, { crossOrigin: 'anonymous' });
        b = couche.image;
        horsFil = b ? await bg.prepareCutoutAlphaMask(b) : null;
      } finally {
        CanvasRenderingContext2D.prototype.drawImage = drawImage;
        window.createImageBitmap = createImageBitmapNatif;
      }
      if (!synchrone || !horsFil) return { synchrone: Boolean(synchrone), horsFil: Boolean(horsFil) };

      // Comparaison au seuil d'occlusion : un écart n'est toléré que sur un bord (un voisin à 1 px
      // du masque synchrone a déjà la valeur du masque hors fil).
      const { width, height } = synchrone;
      const dedans = (/** @type {Uint8Array} */ m, /** @type {number} */ x, /** @type {number} */ y) => m[y * width + x] >= seuil;
      let ecarts = 0;
      let horsBord = 0;
      let opaques = 0;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const h = dedans(horsFil.alpha, x, y);
          if (h) opaques++;
          if (h === dedans(synchrone.alpha, x, y)) continue;
          ecarts++;
          let bord = false;
          for (let dy = -1; dy <= 1 && !bord; dy++) {
            for (let dx = -1; dx <= 1 && !bord; dx++) {
              const nx = x + dx;
              const ny = y + dy;
              if (nx >= 0 && ny >= 0 && nx < width && ny < height && dedans(synchrone.alpha, nx, ny) === h) bord = true;
            }
          }
          if (!bord) horsBord++;
        }
      }
      return {
        synchrone: true,
        horsFil: true,
        tailles: [synchrone.width, synchrone.height, horsFil.width, horsFil.height],
        ecarts,
        horsBord,
        opaques,
        total: width * height,
        traces,
        decodages,
        // Le masque préparé est celui que lit désormais le test d'occlusion de cette image.
        servi: bg.extractCutoutAlphaMask(b) === horsFil,
      };
    });

    expect(r.synchrone && r.horsFil, JSON.stringify(r)).toBe(true);
    console.log(`O3 : ${r.ecarts} écarts au seuil sur ${r.total} pixels de masque, ${r.horsBord} hors bord`);
    expect(r.tailles).toEqual([512, 341, 512, 341]);
    // Hors fil : les octets décodés et réduits par `createImageBitmap(blob)` au plus petit niveau
    // qui couvre le masque (½ de 1500 × 1000 : 750 × 500), seul ce niveau tracé — jamais l'élément
    // <img> pleine taille, et une seule lecture des octets.
    expect(r.decodages).toEqual(['blob']);
    expect(r.traces).toEqual(['ImageBitmap:750x500']);
    expect(r.servi).toBe(true);
    // Le même masque, au bord près.
    expect(r.horsBord, `${r.ecarts} écarts, dont hors bord`).toBe(0);
    expect(Number(r.opaques) / Number(r.total)).toBeGreaterThan(0.25);
    expect(Number(r.ecarts) / Number(r.total)).toBeLessThan(0.02);
    await context.close();
  });

  test('O4 + O3 + O2 premier changement d’étage : aucune image demandée, pion sous un toit caché dès la première image même sans masque hors fil, doublures jamais tirées de l’élément <img>', async ({
    browser,
  }) => {
    const snap = makeToitsSnapshot('ext-l0');
    // Un PJ du RDC dans la cour, à côté de l'annexe : le PNJ sous son toit est dans sa vision.
    // Seul le toit le cache donc — pas le brouillard.
    /** @type {any[]} */ (snap.campaign.tokens).push({
      ...snap.campaign.tokens.find((/** @type {any} */ t) => t.id === 'pj-cour'),
      id: 'pj-voisin-annexe',
      cell: { a: 7, b: 1 },
    });

    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await installerRoutesEmpilees(context);
    // ⛔ Le masque hors fil de l'emprise ne sera JAMAIS prêt : ses octets (`fetch`) sont refusés.
    // Lot 2 : l'élément <img> la charge alors lui-même (repli), sans pyramide ni masque préparé.
    // C'est le cas que le chemin synchrone doit couvrir.
    await context.route('**/maps/generated/stack-l0-emprise.png', (route) =>
      route.request().resourceType() === 'fetch' ? route.abort() : route.fallback()
    );
    // O2 en vrai navigateur : la source de chaque `createImageBitmap`.
    await context.addInitScript(() => {
      const natif = window.createImageBitmap;
      /** @type {string[]} */
      const sources = [];
      /** @type {any} */ (window).__sourcesBitmap = sources;
      /** @param {any} source @param {any[]} reste */
      const espion = (source, ...reste) => {
        sources.push(source instanceof HTMLImageElement ? 'img' : source instanceof Blob ? 'blob' : String(source?.constructor?.name));
        return /** @type {any} */ (natif)(source, ...reste);
      };
      window.createImageBitmap = /** @type {any} */ (espion);
    });
    const sessionId = `stack-o4-${Date.now()}`;
    const gm = await context.newPage();
    const player = await context.newPage();
    /** @type {string[]} */
    const erreurs = [];
    /** @type {Map<import('@playwright/test').Page, { url: string, type: string, fin: string }[]>} */
    const requetes = new Map();
    for (const [page, nom] of /** @type {[import('@playwright/test').Page, string][]} */ ([[gm, 'gm'], [player, 'player']])) {
      page.on('pageerror', (e) => erreurs.push(`${nom}: ${e.message}`));
      /** @type {{ url: string, type: string, fin: string }[]} */
      const journal = [];
      requetes.set(page, journal);
      page.on('request', (q) => {
        if (q.url().includes('/maps/generated/')) journal.push({ url: q.url().split('/').pop() ?? '', type: q.resourceType(), fin: '' });
      });
      const finir = (/** @type {import('@playwright/test').Request} */ q, /** @type {string} */ fin) => {
        const e = journal.find((j) => j.fin === '' && q.url().endsWith(`/${j.url}`) && j.type === q.resourceType());
        if (e) e.fin = fin;
      };
      page.on('requestfinished', (q) => finir(q, 'ok'));
      page.on('requestfailed', (q) => finir(q, 'echec'));
    }
    await installBrowserTransport(gm, sessionId, snap);
    await installBrowserTransport(player, sessionId, snap);
    await Promise.all([gm.goto(`/gm.html?session=${sessionId}`), player.goto(`/player.html?session=${sessionId}`)]);
    await Promise.all([waitForApp(gm), waitForApp(player)]);

    // 1. Au RDC, la pile entière se précharge : toits, emprise, découpes des étages 1 et 2. Lot 2 :
    //    une lecture des octets par image ; l'emprise, refusée, repasse par l'élément.
    const pile = ['stack-l0-toits.png', 'stack-l0-emprise.png', 'stack-l1-cutout-day.png', 'stack-l2-cutout.png'];
    for (const page of [gm, player]) {
      await expect
        .poll(() => {
          const journal = requetes.get(page) ?? [];
          return pile.filter((u) => journal.some((j) => j.url === u && j.fin === 'ok'));
        }, { timeout: 10000 })
        .toEqual(pile);
      // Les octets de l'emprise ont bien été demandés, et refusés ; l'élément l'a chargée.
      await expect
        .poll(() => {
          const journal = (requetes.get(page) ?? []).filter((j) => j.url === 'stack-l0-emprise.png');
          return journal.map((j) => `${j.type}:${j.fin}`);
        }, { timeout: 10000 })
        .toEqual(['fetch:echec', 'image:ok']);
    }

    // 2. Chaque image peinte après la bascule est relevée : pixels cyan du PNJ sous le toit de
    //    l'annexe, et couleur de l'annexe.
    for (const page of [gm, player]) {
      await page.evaluate(() => {
        const w = /** @type {any} */ (window);
        const app = w.__RPG_APP__;
        const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('board'));
        const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
        w.__apresBascule = [];
        w.__basculee = false;
        app.frameLoop.addListener(() => {
          if (!w.__basculee) return;
          const rect = canvas.getBoundingClientRect();
          const k = canvas.width / Math.max(1, rect.width);
          const tl = app.camera.mapToScreen({ x: 805, y: 105 });
          const br = app.camera.mapToScreen({ x: 895, y: 195 });
          const x0 = Math.max(0, Math.round(tl.screenX * k));
          const y0 = Math.max(0, Math.round(tl.screenY * k));
          const d = ctx.getImageData(x0, y0, Math.max(1, Math.round(br.screenX * k) - x0), Math.max(1, Math.round(br.screenY * k) - y0)).data;
          let cyan = 0;
          for (let i = 0; i < d.length; i += 4) if (d[i + 1] > 130 && d[i + 2] > 130 && d[i] < 100) cyan++;
          const p = app.camera.mapToScreen({ x: 950, y: 250 });
          const [r, g, b] = ctx.getImageData(Math.round(p.screenX * k), Math.round(p.screenY * k), 1, 1).data;
          w.__apresBascule.push({ cyan, annexe: [r, g, b] });
        });
      });
    }
    for (const page of [gm, player]) {
      const journal = requetes.get(page) ?? [];
      journal.length = 0;
    }

    // 3. Premier passage au 2e étage, des deux côtés.
    for (const page of [gm, player]) {
      await page.evaluate(async () => {
        const store = await import('../js/state/store.js');
        /** @type {any} */ (window).__basculee = true;
        store.selectLevel('etage-l2');
      });
    }
    const vueToits = async (/** @type {import('@playwright/test').Page} */ page) => {
      await flushFrame(page);
      const p = await readCellPixel(page, 9.5, 2.5);
      const q = await readCellPixel(page, 3.5, 2.5);
      return { annexeToit: p.r > 150 && p.g > 150 && p.b < 110, etage2Violet: q.b > q.g && q.r > q.g + 40 };
    };
    for (const page of [gm, player]) {
      await expect.poll(() => vueToits(page), { timeout: 10000 }).toEqual({ annexeToit: true, etage2Violet: true });
    }

    for (const [page, nom] of /** @type {[import('@playwright/test').Page, string][]} */ ([[gm, 'MJ'], [player, 'joueurs']])) {
      // O4 : rien n'a été demandé au réseau pour peindre le 2e étage — aucun type de requête.
      expect(requetes.get(page) ?? [], `${nom} : requêtes au changement d’étage`).toEqual([]);
      // O3 : sous le toit, le PNJ n'apparaît sur AUCUNE image, dès la première — le masque hors fil
      // n'existe pas, c'est le chemin synchrone qui le cache.
      const releves = await page.evaluate(() => /** @type {any} */ (window).__apresBascule);
      expect(releves.length, `${nom} : images relevées`).toBeGreaterThan(0);
      const premiere = releves[0].annexe;
      expect(premiere[1] > premiere[0] + 40, `${nom} : la première image est déjà en vue toits, pas la cour (${premiere})`).toBe(false);
      expect(releves.map((/** @type {any} */ x) => x.cyan), `${nom} : pixels du PNJ sous le toit, image par image`).toEqual(releves.map(() => 0));
      // O2 : aucune doublure n'a été tirée d'un élément <img> — pas même celle de l'emprise en
      // repli, qui n'est jamais tracée (lot 2).
      const sources = await page.evaluate(() => /** @type {any} */ (window).__sourcesBitmap);
      expect(sources, `${nom} : sources de createImageBitmap`).not.toContain('img');
      expect(sources, `${nom} : sources de createImageBitmap`).toContain('blob');
    }
    expect(erreurs).toEqual([]);
    await context.close();
  });

  // ── Lot 2 des lenteurs de rendu : pyramide d'ImageBitmap, un seul téléchargement ────────────

  test('Lot 2 — un seul téléchargement par image de la pile, tous types de requête confondus, et jamais l’élément <img> tracé', async ({
    browser,
  }) => {
    const snap = makeToitsSnapshot('ext-l0');
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await installerRoutesEmpilees(context);
    await context.addInitScript(espionnerTracesCarte);
    const sessionId = `stack-lot2-requetes-${Date.now()}`;
    const gm = await context.newPage();
    const player = await context.newPage();
    /** @type {string[]} */
    const erreurs = [];
    /** @type {Map<import('@playwright/test').Page, Map<string, string[]>>} */
    const requetes = new Map();
    for (const [page, nom] of /** @type {[import('@playwright/test').Page, string][]} */ ([[gm, 'gm'], [player, 'player']])) {
      page.on('pageerror', (e) => erreurs.push(`${nom}: ${e.message}`));
      /** @type {Map<string, string[]>} */
      const parUrl = new Map();
      requetes.set(page, parUrl);
      // Toute requête vers une image de carte, quel que soit son type (fetch, image, autre).
      await page.route('**/maps/generated/*.png', (route) => {
        const url = route.request().url().split('/').pop() ?? '';
        parUrl.set(url, [...(parUrl.get(url) ?? []), route.request().resourceType()]);
        return route.fallback();
      });
    }
    await installBrowserTransport(gm, sessionId, snap);
    await installBrowserTransport(player, sessionId, snap);
    await Promise.all([gm.goto(`/gm.html?session=${sessionId}`), player.goto(`/player.html?session=${sessionId}`)]);
    await Promise.all([waitForApp(gm), waitForApp(player)]);

    const pile = ['stack-l0.png', 'stack-l0-toits.png', 'stack-l0-emprise.png', 'stack-l1-cutout-day.png', 'stack-l2-cutout.png'];
    // Ouverture, puis premier passage à chaque étage, des deux côtés.
    for (const niveau of ['ext-l0', 'etage-l2', 'etage-l1', 'ext-l0', 'etage-l2']) {
      for (const page of [gm, player]) {
        const depuis = await page.evaluate(async (id) => {
          const store = await import('../js/state/store.js');
          const n = /** @type {any} */ (window).__tracesCarte.length;
          store.selectLevel(id);
          return n;
        }, niveau);
        // Cet étage est peint par la pyramide — fond ET découpe — avant de passer au suivant.
        await expect
          .poll(async () => {
            await flushFrame(page);
            return page.evaluate(
              (n) => new Set(/** @type {any} */ (window).__tracesCarte.slice(n).filter((/** @type {any} */ t) => t.kind === 'bitmap').map((/** @type {any} */ t) => t.toile)).size,
              depuis
            );
          }, { timeout: 10000 })
          .toBeGreaterThanOrEqual(niveau === 'ext-l0' ? 1 : 2);
      }
    }
    for (const page of [gm, player]) {
      await expect
        .poll(() => pile.filter((u) => (requetes.get(page)?.get(u)?.length ?? 0) > 0), { timeout: 10000 })
        .toEqual(pile);
    }

    for (const [page, nom] of /** @type {[import('@playwright/test').Page, string][]} */ ([[gm, 'MJ'], [player, 'joueurs']])) {
      const parUrl = requetes.get(page) ?? new Map();
      for (const [url, types] of parUrl) {
        expect(types, `${nom} : ${url} demandée une fois, et par ses octets`).toEqual(['fetch']);
      }
      const traces = await page.evaluate(() => /** @type {any} */ (window).__tracesCarte);
      expect(traces.filter((/** @type {any} */ t) => t.kind === 'img'), `${nom} : élément <img> tracé`).toEqual([]);
    }
    expect(erreurs).toEqual([]);
    await context.close();
  });

  test('Lot 2 — à chaque zoom, le plus petit niveau de la pyramide qui couvre l’écran ; pleine taille au-delà de 1:1 ; jamais l’élément <img>', async ({
    browser,
  }) => {
    // Fixture dédiée, assez grande pour que les niveaux diffèrent : damier de 2400 × 1920 sur une
    // carte de 1000 × 800 px carte.
    const W = 2400;
    const H = 1920;
    const png = makeRgbaPng(W, H, (x, y) => (((x >> 6) + (y >> 6)) % 2 ? [200, 120, 40, 255] : [40, 90, 200, 255]));
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await context.route('**/maps/generated/lot2-grande.png', (route) => route.fulfill({ body: png, contentType: 'image/png' }));
    await context.addInitScript(espionnerTracesCarte);
    const snap = snapshotUnNiveau('maps/generated/lot2-grande.png');
    const sessionId = `lot2-zoom-${Date.now()}`;
    const gm = await context.newPage();
    const player = await context.newPage();
    /** @type {string[]} */
    const erreurs = [];
    for (const page of [gm, player]) page.on('pageerror', (e) => erreurs.push(e.message));
    await installBrowserTransport(gm, sessionId, snap);
    await installBrowserTransport(player, sessionId, snap);
    await Promise.all([gm.goto(`/gm.html?session=${sessionId}`), player.goto(`/player.html?session=${sessionId}`)]);
    await Promise.all([waitForApp(gm), waitForApp(player)]);

    for (const [page, nom] of /** @type {[import('@playwright/test').Page, string][]} */ ([[gm, 'MJ'], [player, 'joueurs']])) {
      // Les quatre niveaux décodés : l'image affichée les reçoit tous.
      await expect
        .poll(async () => {
          await flushFrame(page);
          return page.evaluate(async () => (await import('../js/render/layers/background.js')).decodedImageMemory().bitmaps);
        }, { timeout: 15000 })
        .toBeGreaterThanOrEqual(4);
      /** @type {{ zoom: number, need: number, w: number, attendu: number }[]} */
      const releves = [];
      for (const zoom of [0.2, 0.6, 1.2, 3]) {
        await page.evaluate((z) => /** @type {any} */ (window).__RPG_APP__.camera.setZoom(z), zoom);
        await flushFrame(page);
        const t = await page.evaluate(() => /** @type {any} */ (window).__tracesCarte.at(-1));
        expect(t.kind, `${nom} ×${zoom} : un ImageBitmap`).toBe('bitmap');
        const need = (t.k * t.dw) / W;
        const echelle = need > 0.5 ? 1 : [0.125, 0.25, 0.5].find((s) => s >= need * (1 - 1e-6)) ?? 1;
        releves.push({ zoom, need, w: t.w, attendu: Math.round(W * echelle) });
      }
      console.log(`Lot 2 ${nom} : ${JSON.stringify(releves)}`);
      for (const r of releves) {
        expect(r.w, `${nom} ×${r.zoom} (échelle écran ${r.need.toFixed(3)}) : le plus petit niveau qui couvre`).toBe(r.attendu);
        expect(r.w >= r.need * W * 0.99 || r.w === W, `${nom} ×${r.zoom} : net`).toBe(true);
      }
      expect(releves.some((r) => r.need > 1 && r.w === W), `${nom} : au-delà de 1:1, la pleine taille`).toBe(true);
      expect(new Set(releves.map((r) => r.w)).size, `${nom} : plusieurs niveaux servis`).toBeGreaterThanOrEqual(3);
      const traces = await page.evaluate(() => /** @type {any} */ (window).__tracesCarte);
      expect(traces.filter((/** @type {any} */ t) => t.kind === 'img'), `${nom} : élément <img> tracé`).toEqual([]);
    }
    expect(erreurs).toEqual([]);
    await context.close();
  });

  test('Lot 2 — octets refusés (CORS, pack sans en-tête) : repli sur l’élément <img>, la carte s’affiche comme avant', async ({ browser }) => {
    const png = makeRgbaPng(200, 160, () => [200, 120, 40, 255]);
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    /** @type {string[]} */
    const types = [];
    await context.route('**/maps/generated/lot2-repli.png', (route) => {
      types.push(route.request().resourceType());
      return route.request().resourceType() === 'fetch' ? route.abort() : route.fulfill({ body: png, contentType: 'image/png' });
    });
    await context.addInitScript(espionnerTracesCarte);
    const snap = snapshotUnNiveau('maps/generated/lot2-repli.png');
    const sessionId = `lot2-repli-${Date.now()}`;
    // Vue MJ : sans pion, la vue joueurs est toute sous le brouillard et ne montre aucun pixel de carte.
    const gm = await context.newPage();
    /** @type {string[]} */
    const erreurs = [];
    gm.on('pageerror', (e) => erreurs.push(e.message));
    await installBrowserTransport(gm, sessionId, snap);
    await gm.goto(`/gm.html?session=${sessionId}`);
    await waitForApp(gm);

    // La carte orange est peinte, par l'élément lui-même (chemin d'avant), une fois décodée.
    await expect
      .poll(async () => {
        await flushFrame(gm);
        const p = await readCellPixel(gm, 5.5, 4.5);
        // Orange (200, 120, 40) sous le voile de brouillard du MJ, qui en garde à peu près la moitié.
        return p.r > 80 && p.g > 0.4 * p.r && p.g < 0.8 * p.r && p.b < 0.5 * p.g;
      }, { timeout: 10000 })
      .toBe(true);
    const traces = await gm.evaluate(() => /** @type {any} */ (window).__tracesCarte);
    expect(traces.some((/** @type {any} */ t) => t.kind === 'img' && t.src.endsWith('/maps/generated/lot2-repli.png')), 'l’élément tracé').toBe(true);
    expect(types, 'les octets refusés, puis l’élément').toEqual(['fetch', 'image']);
    expect(erreurs).toEqual([]);
    await context.close();
  });
});

/**
 * Script d'init : relève chaque `drawImage` d'une carte — `ImageBitmap` ou élément `<img>` — sur la
 * toile `#board` ET sur le tampon des étages empilés (même taille qu'elle), avec la largeur de la
 * source, la largeur tracée et l'échelle de la transformation. Les petites toiles de travail
 * (masques d'occlusion, vision, brouillard) ne sont pas relevées.
 */
function espionnerTracesCarte() {
  const natif = CanvasRenderingContext2D.prototype.drawImage;
  /** @type {any[]} */
  const traces = [];
  /** @type {any} */ (window).__tracesCarte = traces;
  /** @this {CanvasRenderingContext2D} @param {any} source @param {any[]} reste */
  CanvasRenderingContext2D.prototype.drawImage = function (source, ...reste) {
    const carte = source instanceof ImageBitmap || source instanceof HTMLImageElement;
    const board = /** @type {HTMLCanvasElement|null} */ (document.getElementById('board'));
    const toile = this.canvas === board ? 'board' : board && this.canvas.width === board.width && this.canvas.height === board.height ? 'tampon' : '';
    if (carte && reste.length >= 4 && toile) {
      const t = this.getTransform();
      traces.push({
        toile,
        kind: source instanceof ImageBitmap ? 'bitmap' : 'img',
        w: source instanceof HTMLImageElement ? source.naturalWidth : source.width,
        dw: reste[2],
        k: Math.hypot(t.a, t.b),
        src: source instanceof HTMLImageElement ? source.src : '',
      });
    }
    return /** @type {any} */ (natif).call(this, source, ...reste);
  };
}

/**
 * Séance à un seul étage de 10 × 8 cases de 100 px, fond `imageUrl`, sans pion.
 * @param {string} imageUrl
 */
function snapshotUnNiveau(imageUrl) {
  return {
    campaign: {
      schemaVersion: 2,
      campaignId: 'c-lot2-pyramide',
      name: 'Lot 2 pyramide',
      levels: [
        {
          id: 'rdc', name: 'RDC', order: 0, imageUrl, videoUrl: null,
          animatedOverlays: [], pxPerCell: 100, widthCells: 10, heightCells: 8,
          grid: { type: 'square', offsetX: 0, offsetY: 0, color: '#000000', opacity: 0.05, visible: true },
          terrainCost: null, walls: [], portals: [], lights: [], ambient: { level: 1, baked: false },
        },
      ],
      links: [],
      tokens: [],
      templates: [],
      settings: {},
    },
    activeLevelId: 'rdc',
    selectedTokenId: null,
    activeHandout: null,
  };
}
