// @ts-check

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BackgroundLayer,
  PYRAMID_RESIDENT_LIMIT,
  PYRAMID_SCALES,
  choosePyramidLevel,
  decodedImageMemory,
  pyramidScaleFor,
  stackImageRequests,
  thumbUrlForLevel,
} from '../js/render/layers/background.js';

/**
 * Contexte Canvas réduit à ce que `render` en fait, et qui **retient la source** de chaque
 * `drawImage`. C'est ce qui permet de distinguer « a peint la carte pleine taille » de « a peint la
 * doublure » de « n'a rien peint » — trois cas que le compte d'appels seul confond, et dont la
 * confusion laissait le chemin froid sans aucune couverture.
 */
function createMockCtx() {
  /** @type {any[]} */
  const sources = [];
  return {
    sources,
    save() {},
    restore() {},
    fillRect() {},
    fillText() {},
    fillStyle: '',
    font: '',
    textAlign: '',
    textBaseline: '',
    /** @param {any} source */
    drawImage(source) {
      sources.push(source);
    },
  };
}

/**
 * Objet-image contrôlable : `decode()` ne se résout que quand le test le décide, ce qui est le seul
 * moyen d'observer l'état pendant qu'un décodage est en vol.
 *
 * @param {{ hasDecode?: boolean }} [options]
 */
function createMockImage(options = {}) {
  const hasDecode = options.hasDecode ?? true;
  /** @type {(value?: any) => void} */
  let resolveDecode = () => {};
  /** @type {(reason?: any) => void} */
  let rejectDecode = () => {};
  const decodePromise = new Promise((res, rej) => {
    resolveDecode = res;
    rejectDecode = rej;
  });
  decodePromise.catch(() => {});

  const img = {
    src: '',
    naturalWidth: 2000,
    naturalHeight: 2000,
    width: 2000,
    height: 2000,
    /** @type {any} */
    onload: null,
    /** @type {any} */
    onerror: null,
    decodeCalls: 0,
    decode: hasDecode
      ? () => {
          img.decodeCalls++;
          return decodePromise;
        }
      : undefined,
    resolveDecode: () => resolveDecode(),
    rejectDecode: () => rejectDecode(new Error('decode a échoué')),
  };
  return img;
}

/** Laisse passer les micro-tâches et les `setTimeout(0)` en vol. */
const laisserFilerLesPromesses = () => new Promise((r) => setTimeout(r, 5));

/**
 * Monte une couche dont l'horloge est pilotée par le test, image chargée.
 *
 * @param {string} url
 * @param {{ hasDecode?: boolean, depart?: number }} [options]
 */
async function monter(url, options = {}) {
  const img = createMockImage(options);
  let invalidations = 0;
  let temps = options.depart ?? 10_000;
  const layer = new BackgroundLayer({
    invalidate: () => invalidations++,
    imageFactory: () => /** @type {any} */ (img),
    clock: () => temps,
  });
  const chargement = layer.load(url);
  img.onload?.();
  await chargement;
  return {
    layer,
    img,
    invalidations: () => invalidations,
    avancer: (/** @type {number} */ ms) => {
      temps += ms;
    },
    maintenant: () => temps,
  };
}

test('BackgroundLayer — la première peinture après onload est FROIDE', async () => {
  // `onload` dit que l'image est chargée, pas que ses pixels sont décodés. La mesure du chantier N a
  // chiffré cette confusion : 484 ms sur la première frame qui peint réellement la carte. Déclarer
  // l'image chaude au chargement conserverait ce gel intact — et la version précédente de ce test
  // l'épinglait comme si c'était le comportement voulu.
  const { layer, img } = await monter('/froid-au-chargement.jpg');
  const ctx = createMockCtx();

  layer.render(/** @type {any} */ (ctx), 1000, 1000);

  assert.deepEqual(ctx.sources, [], 'aucune peinture pleine taille avant un décodage');
  assert.equal(img.decodeCalls, 1, 'un décodage est lancé');
});

test('BackgroundLayer — froide aussi quand la page vient de démarrer (horloge proche de zéro)', async () => {
  // `performance.now()` est monotone et vaut quelques centaines de millisecondes juste après le
  // chargement de la page. Une sentinelle « jamais décodée » à 0 rendait donc `now - decodedAt`
  // inférieur au seuil pendant les quatre premières secondes de vie de l'onglet : une carte ouverte
  // tôt était présumée chaude et repayait les 484 ms, de façon non déterministe puisque cela dépend
  // de la vitesse de démarrage. C'est le piège que ce test épingle.
  const { layer, img } = await monter('/page-fraichement-demarree.jpg', { depart: 120 });
  const ctx = createMockCtx();

  layer.render(/** @type {any} */ (ctx), 1000, 1000);

  assert.deepEqual(ctx.sources, [], 'froide malgré une horloge à 120 ms');
  assert.equal(img.decodeCalls, 1);
});

test('BackgroundLayer — la résolution du décodage rend chaud, et le temps qui passe rend froid', async () => {
  const { layer, img, avancer } = await monter('/regle-de-chaleur.jpg');
  const ctx = createMockCtx();

  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  img.resolveDecode();
  await laisserFilerLesPromesses();

  // Chaud sans que l'horloge ait bougé : c'est la résolution qui fait foi, pas le temps.
  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  assert.deepEqual(ctx.sources, [img], 'la carte pleine taille est peinte');

  // Encore chaud juste sous le seuil.
  avancer(3999);
  ctx.sources.length = 0;
  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  assert.deepEqual(ctx.sources, [img]);
  assert.equal(img.decodeCalls, 1);

  // Chaque peinture pleine taille repousse l'échéance : trois frames à 3999 ms d'écart restent
  // chaudes. C'est ce qui garantit qu'en interaction continue la doublure n'apparaît jamais.
  avancer(3999);
  ctx.sources.length = 0;
  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  assert.deepEqual(ctx.sources, [img]);
  assert.equal(img.decodeCalls, 1);

  // Froid au-delà du seuil, sans nouvelle peinture entre-temps.
  avancer(4001);
  ctx.sources.length = 0;
  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  assert.deepEqual(ctx.sources, [], 'rien de pleine taille sur un état froid');
  assert.equal(img.decodeCalls, 2, 'un second décodage est lancé');
});

test('BackgroundLayer — un décodage plus long que le seuil ne relance pas de décodage (pas de boucle)', async () => {
  // ⭐ Le test qui garde la terminaison. Avec l'horloge de la frame froide capturée dans le `then`,
  // un décodage de 4,5 s — 245 Mio sur la tablette, ce n'est pas une hypothèse d'école — laissait
  // l'état froid à la frame suivante, qui relançait un décodage, qui invalidait, indéfiniment :
  // 60 fps à vide et carte définitivement floue.
  const { layer, img, avancer, invalidations } = await monter('/decodage-lent.jpg');
  const ctx = createMockCtx();

  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  assert.equal(img.decodeCalls, 1);

  // Le décodage prend 4,5 s de temps réel, donc plus que le seuil de chaleur.
  avancer(4500);
  img.resolveDecode();
  await laisserFilerLesPromesses();
  const invalidationsApresDecodage = invalidations();

  ctx.sources.length = 0;
  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  assert.deepEqual(ctx.sources, [img], 'la frame suivante peint net');
  assert.equal(img.decodeCalls, 1, 'et ne relance pas de décodage');

  ctx.sources.length = 0;
  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  assert.equal(img.decodeCalls, 1);
  assert.equal(invalidations(), invalidationsApresDecodage, 'aucune invalidation en chaîne');
});

test('BackgroundLayer — deux rendus froids consécutifs ne lancent qu’un seul décodage', async () => {
  const { layer, img, invalidations } = await monter('/idempotence.jpg');
  const ctx = createMockCtx();

  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  assert.equal(img.decodeCalls, 1);
  const avant = invalidations();

  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  assert.equal(img.decodeCalls, 1, 'le décodage en vol garde la place');
  assert.equal(invalidations(), avant);
});

test('BackgroundLayer — un décodage en échec ne rend pas l’image chaude et n’est pas retenté', async () => {
  // Marquer chaud sur échec ferait repeindre en pleine taille et en synchrone à la frame suivante :
  // le gel reviendrait par le chemin d'erreur. Rester froid sans renoncer, à l'inverse, relancerait
  // un décodage à chaque frame. Il faut donc renoncer explicitement à `decode()` pour cette image.
  const { layer, img, invalidations, avancer } = await monter('/decodage-en-echec.jpg');
  const ctx = createMockCtx();

  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  img.rejectDecode();
  await laisserFilerLesPromesses();
  const apresEchec = invalidations();

  ctx.sources.length = 0;
  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  layer.render(/** @type {any} */ (ctx), 1000, 1000);

  assert.equal(img.decodeCalls, 1, 'aucun nouvel essai de décodage');
  assert.equal(invalidations(), apresEchec, 'aucune invalidation en chaîne');
  assert.equal(ctx.sources.length, 2, 'on repasse au comportement d’avant le chantier, borné');

  // ⭐ C'est **au-delà du seuil** que le renoncement se distingue d'un simple « marqué chaud » :
  // une chaleur datée redeviendrait froide après 4 s et relancerait un décodage à chaque nouvelle
  // pause, indéfiniment, sur une image dont on sait que `decode()` échoue.
  avancer(10_000);
  ctx.sources.length = 0;
  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  assert.equal(img.decodeCalls, 1, 'toujours aucun nouvel essai, même après le seuil');
  assert.deepEqual(ctx.sources, [img], 'et la carte reste peinte');
});

test('BackgroundLayer — sans `decode()`, un seul renoncement et aucune boucle', async () => {
  const { layer, img, invalidations } = await monter('/sans-decode.jpg', { hasDecode: false });
  const ctx = createMockCtx();
  const apresChargement = invalidations();

  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  assert.equal(invalidations(), apresChargement + 1, 'une invalidation pour le renoncement');

  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  assert.equal(invalidations(), apresChargement + 1, 'et une seule');
  assert.equal(ctx.sources.length, 2, 'les frames suivantes peignent, faute de mieux');
  assert.equal(img.decodeCalls, 0);
});

test('BackgroundLayer — le chemin froid peint la DOUBLURE, pas la carte pleine taille', async () => {
  // `createImageBitmap` n'existe pas sous Node : sans ce leurre, la doublure reste nulle, le chemin
  // froid ne peint rien, et aucun test ne peut distinguer « a peint la doublure » de « n'a rien
  // peint ». C'est le seul comportement que l'utilisateur verra, il doit être gardé.
  const doublure = { doublure: true, close() {} };
  const original = /** @type {any} */ (globalThis).createImageBitmap;
  const originalFetch = globalThis.fetch;
  /** @type {any} */ (globalThis).createImageBitmap = async () => doublure;
  // Octets servis sur-le-champ (O2) : sans ce leurre, le `fetch` de Node échoue sur une URL
  // relative, en un temps qu'on ne maîtrise pas, et le test dépendrait du repli.
  globalThis.fetch = /** @type {any} */ (async () => ({ ok: true, status: 200, blob: async () => ({}) }));
  try {
    const { layer, img } = await monter('/avec-doublure.jpg');
    await laisserFilerLesPromesses();
    const ctx = createMockCtx();

    layer.render(/** @type {any} */ (ctx), 1000, 1000);
    assert.deepEqual(ctx.sources, [doublure], 'la doublure est peinte sur le chemin froid');

    img.resolveDecode();
    await laisserFilerLesPromesses();
    ctx.sources.length = 0;
    layer.render(/** @type {any} */ (ctx), 1000, 1000);
    assert.deepEqual(ctx.sources, [img], 'et la carte nette une fois le décodage résolu');
  } finally {
    /** @type {any} */ (globalThis).createImageBitmap = original;
    globalThis.fetch = originalFetch;
  }
});

// ── O2 (audit du 17/12/2026, C5) : la doublure ne décode plus l'image sur le fil principal ────
//
// `createImageBitmap(<img>, { resize })` décode l'image pleine taille DANS `onload`, sur le fil
// principal : 219 ms par image de 30 Mpx sur PC. Depuis les octets, le décodage se fait hors fil.

/**
 * Installe des leurres de `fetch` et `createImageBitmap` qui notent ce qu'ils reçoivent.
 * @param {{ fetchEchoue?: boolean, statut?: number }} [options]
 */
function espionnerDoublure(options = {}) {
  const octets = { octets: true };
  const doublure = { doublure: true, close() {} };
  /** @type {string[]} */
  const urlsLues = [];
  /** @type {{ source: any, options: any }[]} */
  const appels = [];
  const original = /** @type {any} */ (globalThis).createImageBitmap;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = /** @type {any} */ (async (/** @type {string} */ url) => {
    urlsLues.push(url);
    if (options.fetchEchoue) throw new TypeError('Failed to fetch (CORS)');
    const statut = options.statut ?? 200;
    return { ok: statut >= 200 && statut < 300, status: statut, blob: async () => octets };
  });
  /** @type {any} */ (globalThis).createImageBitmap = async (/** @type {any} */ source, /** @type {any} */ opts) => {
    appels.push({ source, options: opts });
    return doublure;
  };
  return {
    octets,
    doublure,
    urlsLues,
    appels,
    restaurer() {
      /** @type {any} */ (globalThis).createImageBitmap = original;
      globalThis.fetch = originalFetch;
    },
  };
}

// ── O4 (audit du 17/12/2026, C7) : préchargement de la pile ─────────────────────────────────
//
// Lot 2 : sur le chemin des octets, la doublure est le niveau ⅛ de la pyramide (tests « Lot 2 » en
// fin de fichier). Ce test garde le **chemin de repli** — octets illisibles —, où la doublure se
// tire encore de l'élément et attend le premier décodage d'une image préchargée.

test('O4 (repli) — une image préchargée sert l’affichage sans nouvelle requête, et ne prend pas les doublures des images affichées', async () => {
  const espion = espionnerDoublure({ fetchEchoue: true });
  /** @type {any[]} */
  const images = [];
  const layer = new BackgroundLayer({
    imageFactory: () => {
      const img = createMockImage();
      images.push(img);
      return /** @type {any} */ (img);
    },
    clock: () => 10_000,
  });
  /** @param {string} url */
  const image = (url) => images.find((i) => i.src === url);
  /** Repli : l'élément ne reçoit son URL qu'après le refus des octets. @param {string} url */
  const attendreImage = async (url) => {
    for (let i = 0; i < 400 && !image(url); i++) await laisserFilerLesPromesses();
    assert.ok(image(url), `${url} : l’élément n’a jamais reçu son URL`);
    return image(url);
  };
  try {
    // Deux cartes affichées, chacune avec sa doublure (le budget est de deux).
    for (const url of ['/o4-affichee-a.jpg', '/o4-affichee-b.jpg']) {
      const chargement = layer.load(url);
      (await attendreImage(url)).onload();
      await chargement;
    }
    await laisserFilerLesPromesses();
    const doublures = espion.appels.length;
    assert.equal(doublures, 2);

    // Préchargement de trois étages qu'on n'affiche pas.
    const fin = layer.prefetch([
      { url: '/o4-etage-1.jpg' },
      { url: '/o4-etage-2.jpg', crossOrigin: 'anonymous' },
      { url: '/o4-etage-3.jpg', crossOrigin: 'anonymous' },
    ]);
    for (const url of ['/o4-etage-1.jpg', '/o4-etage-2.jpg', '/o4-etage-3.jpg']) {
      (await attendreImage(url)).onload();
    }
    await fin;
    await laisserFilerLesPromesses();
    assert.equal(espion.appels.length, doublures, 'aucune doublure pour une image qu’on n’affiche pas');
    assert.equal(images.length, 5);

    // Les images affichées gardent leur doublure : une pause de plus de 4 s repeindra la doublure,
    // pas le fond neutre. (On repasse par `load` pour relire l'état sans rien recharger.)
    const autre = new BackgroundLayer({ imageFactory: () => { throw new Error('aucune image ne doit être créée'); }, clock: () => 10_000 });
    for (const url of ['/o4-affichee-a.jpg', '/o4-affichee-b.jpg']) {
      await autre.load(url);
      const ctx = createMockCtx();
      autre.render(/** @type {any} */ (ctx), 1000, 1000);
      assert.deepEqual(ctx.sources, [espion.doublure], `${url} : doublure conservée`);
    }

    // L'affichage d'un étage préchargé : aucune image créée, prête sur-le-champ.
    const etage = new BackgroundLayer({ imageFactory: () => { throw new Error('aucune requête au changement d’étage'); }, clock: () => 10_000 });
    await etage.load('/o4-etage-2.jpg', { crossOrigin: 'anonymous' });
    assert.equal(etage.status, 'ready');
    assert.equal(etage.image, image('/o4-etage-2.jpg'));
    await laisserFilerLesPromesses();
    // Sa doublure attend la fin du premier décodage : jamais deux décodages pleine taille de front.
    assert.equal(espion.appels.length, doublures, 'pas de doublure pendant le premier décodage');
    etage.render(/** @type {any} */ (createMockCtx()), 1000, 1000);
    assert.equal(image('/o4-etage-2.jpg').decodeCalls, 1);
    image('/o4-etage-2.jpg').resolveDecode();
    await laisserFilerLesPromesses();
    assert.equal(espion.appels.length, doublures + 1, 'puis elle se fabrique, une fois');
    assert.equal(espion.appels.at(-1)?.source, image('/o4-etage-2.jpg'), 'repli : depuis l’élément, sans relire les octets');
    await layer.prefetch([]);
  } finally {
    espion.restaurer();
  }
});

test('O4 — stackImageRequests : toute la pile de l’étage, au-dessus comme au-dessous, et rien d’autre', () => {
  const grid = { type: 'square', offsetX: 0, offsetY: 0 };
  const geo = { pxPerCell: 100, widthCells: 10, heightCells: 8, grid };
  const campaign = /** @type {any} */ ({
    levels: [
      {
        id: 'rdc', order: 0, ...geo, imageUrl: 'p/rdc-hiver.webp', activeVariantId: 'hiver',
        variants: [
          { id: 'jour', imageUrl: 'p/rdc.webp', cutoutImageUrl: 'p/rdc-emprise.webp', roofImageUrl: 'p/toits.webp' },
          { id: 'hiver', imageUrl: 'p/rdc-hiver.webp', overlayImageUrl: 'p/rdc-dedans.webp', roofImageUrl: 'p/toits-hiver.webp' },
        ],
      },
      { id: 'e1', order: 1, ...geo, imageUrl: 'p/e1-plein.webp', cutoutImageUrl: 'p/e1.webp', stackOverLevelId: 'rdc' },
      { id: 'e2', order: 2, ...geo, imageUrl: 'p/e2-plein.webp', cutoutImageUrl: 'p/e2.webp', stackOverLevelId: 'e1' },
      { id: 'cave', order: -1, ...geo, imageUrl: 'p/cave.webp' },
    ],
  });
  const attendu = [
    { url: 'p/rdc-hiver.webp' },
    { url: 'p/rdc-dedans.webp', crossOrigin: 'anonymous' },
    { url: 'p/toits-hiver.webp' },
    // Lot 2 : l'emprise ne sert qu'au test d'occlusion, jamais tracée — aucune pyramide gardée.
    { url: 'p/rdc-emprise.webp', crossOrigin: 'anonymous', alphaMask: true, maskOnly: true },
    { url: 'p/e1.webp', crossOrigin: 'anonymous', alphaMask: true },
    { url: 'p/e2.webp', crossOrigin: 'anonymous', alphaMask: true },
  ];
  // La même liste, que la table soit au RDC ou au 2e : c'est la pile qui compte, pas l'étage.
  assert.deepEqual(stackImageRequests(campaign, 'rdc'), attendu);
  assert.deepEqual(stackImageRequests(campaign, 'e2'), attendu);
  // Une autre pile (la cave, seule) ne charge que la sienne.
  assert.deepEqual(stackImageRequests(campaign, 'cave'), [{ url: 'p/cave.webp' }]);
  assert.deepEqual(stackImageRequests(null, 'rdc'), []);

  // Hiver du pilote : l'emprise est AUSSI la superposition, tracée — elle n'est plus « masque seul ».
  const hiver = structuredClone(campaign);
  hiver.levels[0].variants[1].overlayImageUrl = 'p/rdc-emprise.webp';
  const emprise = stackImageRequests(hiver, 'rdc').find((r) => r.url === 'p/rdc-emprise.webp');
  assert.deepEqual(emprise, { url: 'p/rdc-emprise.webp', crossOrigin: 'anonymous', alphaMask: true });
});

test('BackgroundLayer — au-delà de deux doublures, les plus anciennes sont fermées', async () => {
  // Une doublure de 1024 px fait ~3,9 Mio hors tas, que le ramasse-miettes ne rend pas de lui-même.
  // Huit entrées de cache en retiendraient ~31 Mio, contre les 8 Mio du critère 5 du chantier P.
  /** @type {{ nom: string, ferme: boolean }[]} */
  const doublures = [];
  const original = /** @type {any} */ (globalThis).createImageBitmap;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = /** @type {any} */ (async () => ({ ok: true, status: 200, blob: async () => ({}) }));

  try {
    for (let i = 0; i < 4; i++) {
      const suivi = { nom: `d${i}`, ferme: false };
      doublures.push(suivi);
      /** @type {any} */ (globalThis).createImageBitmap = async () => ({
        close() {
          suivi.ferme = true;
        },
      });
      await monter(`/budget-doublures-${i}.jpg`);
      await laisserFilerLesPromesses();
    }

    assert.deepEqual(
      doublures.map((d) => d.ferme),
      [true, true, false, false],
      'seules les deux dernières doublures survivent'
    );
  } finally {
    /** @type {any} */ (globalThis).createImageBitmap = original;
    globalThis.fetch = originalFetch;
  }
});

test('BackgroundLayer — une entrée évincée du cache ne devient pas « présumée chaude »', async () => {
  // Le cache ne garde que huit entrées. L'entrée de l'image affichée peut donc en sortir alors que
  // l'instance tient encore son image : présumer chaud faute d'entrée ramènerait le gel de 490 ms
  // sans que rien ne le signale.
  const { layer, img, avancer } = await monter('/evincee.jpg');
  const ctx = createMockCtx();

  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  img.resolveDecode();
  await laisserFilerLesPromesses();
  ctx.sources.length = 0;
  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  assert.deepEqual(ctx.sources, [img], 'chaud avant éviction');

  // Neuf autres cartes chargées par une autre instance : le cache est partagé, l'entrée sort.
  for (let i = 0; i < 9; i++) {
    await monter(`/pousse-hors-du-cache-${i}.jpg`);
  }

  avancer(10_000);
  ctx.sources.length = 0;
  layer.render(/** @type {any} */ (ctx), 1000, 1000);
  assert.deepEqual(ctx.sources, [], 'froid, et non présumé chaud');
  assert.equal(img.decodeCalls, 2, 'un décodage est lancé pour retrouver la chaleur');
});

// ── G-2 (arbitré le 03/12/2026) : la vignette floue plutôt que du noir ──────────────────────
//
// ⭐ Tant que le fond n'est pas peignable — chargement, ou image froide sans doublure —, la vue
// joueurs peint la vignette de 320 px, floue. Jamais pour un fond animé ; un échec de la vignette
// ou du fond = le comportement d'avant (fond neutre).


/** Contexte qui retient la source ET le filtre actif de chaque `drawImage`. */
function createFilterCtx() {
  /** @type {{ source: any, filter: string }[]} */
  const draws = [];
  const ctx = {
    draws,
    filter: 'none',
    save() {},
    restore() {},
    fillRect() {},
    fillText() {},
    fillStyle: '',
    font: '',
    textAlign: '',
    textBaseline: '',
    /** @param {any} source */
    drawImage(source) {
      draws.push({ source, filter: ctx.filter });
    },
  };
  return ctx;
}

/** Couche dont chaque image fabriquée est retrouvable par son URL. */
function monterAvecVignette() {
  /** @type {any[]} */
  const images = [];
  let temps = 10_000;
  const layer = new BackgroundLayer({
    imageFactory: () => {
      const img = createMockImage();
      images.push(img);
      return /** @type {any} */ (img);
    },
    clock: () => temps,
  });
  return {
    layer,
    image: (/** @type {string} */ url) => images.find((i) => i.src === url),
    avancer: (/** @type {number} */ ms) => { temps += ms; },
  };
}

test('G-2 thumbUrlForLevel — la convention de la préparation, et elle seule', () => {
  assert.equal(
    thumbUrlForLevel({ id: 'manoir-rdc', imageUrl: 'maps/generated/manoir-rdc.webp', videoUrl: null }),
    'maps/generated/manoir-rdc.thumb.webp'
  );
  assert.equal(
    thumbUrlForLevel({ id: 'Sable Arène', imageUrl: 'maps/generated/Sable Arène.webp' }),
    'maps/generated/Sable Arène.thumb.webp'
  );
  // Fond animé : jamais de vignette.
  assert.equal(thumbUrlForLevel({ id: 'a', imageUrl: 'maps/generated/a.webp', videoUrl: 'maps/generated/a.webm' }), null);
  // Hors convention : image importée, autre nom, autre dossier, rien.
  for (const imageUrl of ['maps/generated/b.webp', 'maps/a.webp', 'https://x/maps/generated/a.webp', 'data:image/webp;base64,AA', '', null]) {
    assert.equal(thumbUrlForLevel({ id: 'a', imageUrl }), null, String(imageUrl));
  }
});

test('G-2 — pendant le chargement du fond, la vignette est peinte, FLOUE', async () => {
  const { layer, image } = monterAvecVignette();
  void layer.load('maps/generated/a.webp');
  layer.loadPreview('maps/generated/a.thumb.webp');
  image('maps/generated/a.thumb.webp').onload?.();
  await laisserFilerLesPromesses();

  const ctx = createFilterCtx();
  layer.render(/** @type {any} */ (ctx), 1000, 1000, { role: 'players' });
  assert.equal(ctx.draws.length, 1);
  assert.equal(ctx.draws[0].source, image('maps/generated/a.thumb.webp'));
  assert.match(ctx.draws[0].filter, /blur\(/, 'la vignette est floutée');

  // Fond animé (suppressed) : rien, pas même la vignette.
  const ctx2 = createFilterCtx();
  layer.render(/** @type {any} */ (ctx2), 1000, 1000, { role: 'players', suppressed: true });
  assert.equal(ctx2.draws.length, 0);
});

test('G-2 — fond chargé mais froid et sans doublure : la vignette, jamais la pleine taille ; chaud : la carte seule', async () => {
  const { layer, image } = monterAvecVignette();
  const chargement = layer.load('maps/generated/froid.webp');
  layer.loadPreview('maps/generated/froid.thumb.webp');
  image('maps/generated/froid.thumb.webp').onload?.();
  image('maps/generated/froid.webp').onload?.();
  await chargement;

  const froid = createFilterCtx();
  layer.render(/** @type {any} */ (froid), 1000, 1000, { role: 'players' });
  assert.deepEqual(froid.draws.map((d) => d.source), [image('maps/generated/froid.thumb.webp')]);

  image('maps/generated/froid.webp').resolveDecode();
  await laisserFilerLesPromesses();
  const chaud = createFilterCtx();
  layer.render(/** @type {any} */ (chaud), 1000, 1000, { role: 'players' });
  assert.deepEqual(chaud.draws.map((d) => d.source), [image('maps/generated/froid.webp')], 'la carte, sans vignette dessous ni dessus');
  assert.equal(chaud.draws[0].filter, 'none', 'et la carte n’est pas floutée');
});

test('G-2 — vignette en échec, fond en échec, ou vignette retirée : le comportement d’avant', async () => {
  const { layer, image } = monterAvecVignette();
  void layer.load('maps/generated/echec.webp');
  layer.loadPreview('maps/generated/a.thumb.webp');
  image('maps/generated/a.thumb.webp').onerror?.(new Error('404'));
  await laisserFilerLesPromesses();
  const ctx = createFilterCtx();
  layer.render(/** @type {any} */ (ctx), 1000, 1000, { role: 'players' });
  assert.equal(ctx.draws.length, 0, 'vignette introuvable : fond neutre seul');

  // Vignette chargée, puis retirée (étage animé, ou hors convention) : plus rien.
  const b = monterAvecVignette();
  void b.layer.load('maps/generated/b.webp');
  b.layer.loadPreview('maps/generated/b.thumb.webp');
  b.image('maps/generated/b.thumb.webp').onload?.();
  b.layer.loadPreview(null);
  const ctxB = createFilterCtx();
  b.layer.render(/** @type {any} */ (ctxB), 1000, 1000, { role: 'players' });
  assert.equal(ctxB.draws.length, 0, 'vignette retirée : rien');

  // Fond en échec : la vignette ne fait pas croire à une carte.
  const c = monterAvecVignette();
  const chargement = c.layer.load('maps/generated/c.webp');
  c.layer.loadPreview('maps/generated/c.thumb.webp');
  c.image('maps/generated/c.thumb.webp').onload?.();
  c.image('maps/generated/c.webp').onerror?.(new Error('404'));
  await chargement.catch(() => {});
  await laisserFilerLesPromesses();
  const ctxC = createFilterCtx();
  c.layer.render(/** @type {any} */ (ctxC), 1000, 1000, { role: 'players' });
  assert.equal(ctxC.draws.length, 0, 'fond en échec : pas de vignette');
});

test('G-2 — une vignette qui arrive APRÈS demande une image, et redemander la même ne refabrique rien', async () => {
  /** @type {any[]} */
  const images = [];
  let invalidations = 0;
  const layer = new BackgroundLayer({
    invalidate: () => invalidations++,
    imageFactory: () => {
      const img = createMockImage();
      images.push(img);
      return /** @type {any} */ (img);
    },
  });
  void layer.load('maps/generated/a.webp');
  layer.loadPreview('maps/generated/a.thumb.webp');
  layer.loadPreview('maps/generated/a.thumb.webp');
  assert.equal(images.filter((i) => i.src === 'maps/generated/a.thumb.webp').length, 1, 'une seule image de vignette');
  const avant = invalidations;
  images.find((i) => i.src === 'maps/generated/a.thumb.webp').onload?.();
  assert.ok(invalidations > avant, 'la vignette prête redemande une image');
});

// ── Lot 2 des lenteurs de rendu (« solution 2 » de l'audit, pAF/pABF) ──────────────────────
//
// Une image = un téléchargement ; ses octets nourrissent l'élément `<img>` (URL `blob:`) et une
// pyramide d'`ImageBitmap` ⅛, ¼, ½ et pleine taille décodée hors fil. Le tracé prend le plus petit
// niveau qui couvre l'échelle écran, jamais l'élément. Ces tests viennent EN DERNIER : ils laissent
// des entrées décodées dans le cache partagé du module.

/**
 * Banc du chemin des octets. `fetch` sert un vrai `Blob` (dont Node fait une URL `blob:`),
 * `createImageBitmap` rend un bitmap factice aux dimensions demandées et note chaque appel avec
 * l'URL dont viennent les octets, l'élément `<img>` se charge dès qu'on lui donne une source.
 * `retenir` : chaque décodage attend que le test le libère.
 *
 * @param {{
 *   largeur?: number,
 *   hauteur?: number,
 *   fetchRefuse?: (url: string) => boolean,
 *   statut?: number,
 *   imageRefuse?: (src: string) => boolean,
 *   retenir?: boolean
 * }} [options]
 */
function bancOctets(options = {}) {
  const largeur = options.largeur ?? 4000;
  const hauteur = options.hauteur ?? 2000;
  /** @type {string[]} */
  const requetes = [];
  /** @type {WeakMap<object, string>} */
  const urlDe = new WeakMap();
  /** @type {{ source: any, options: any, url: string|undefined, bitmap: any }[]} */
  const decodages = [];
  /** @type {Array<() => void>} */
  const enAttente = [];
  /** @type {any[]} */
  const images = [];
  let enVol = 0;
  let maxEnVol = 0;
  const originalFetch = globalThis.fetch;
  const originalCib = /** @type {any} */ (globalThis).createImageBitmap;
  globalThis.fetch = /** @type {any} */ (async (/** @type {string} */ url) => {
    requetes.push(String(url));
    if (options.fetchRefuse?.(String(url))) throw new TypeError('Failed to fetch (CORS)');
    const statut = options.statut ?? 200;
    const blob = new Blob([String(url)]);
    urlDe.set(blob, String(url));
    return { ok: statut >= 200 && statut < 300, status: statut, blob: async () => blob };
  });
  /** @type {any} */ (globalThis).createImageBitmap = async (/** @type {any} */ source, /** @type {any} */ opts) => {
    const appel = { source, options: opts, url: urlDe.get(source), bitmap: /** @type {any} */ (null) };
    decodages.push(appel);
    enVol++;
    maxEnVol = Math.max(maxEnVol, enVol);
    if (options.retenir) await new Promise((r) => enAttente.push(() => r(undefined)));
    else await new Promise((r) => setTimeout(r, 0));
    enVol--;
    const bitmap = {
      width: opts?.resizeWidth ?? largeur,
      height: opts?.resizeHeight ?? hauteur,
      closed: false,
      close() {
        bitmap.closed = true;
      },
    };
    appel.bitmap = bitmap;
    // Un niveau dérivé d'un autre niveau vient des mêmes octets.
    if (appel.url) urlDe.set(bitmap, appel.url);
    return bitmap;
  };
  const imageFactory = () => {
    let src = '';
    const img = {
      naturalWidth: largeur,
      naturalHeight: hauteur,
      width: largeur,
      height: hauteur,
      crossOrigin: '',
      /** @type {any} */
      onload: null,
      /** @type {any} */
      onerror: null,
      decodeCalls: 0,
      decode() {
        img.decodeCalls++;
        return new Promise(() => {});
      },
      get src() {
        return src;
      },
      set src(value) {
        src = value;
        setTimeout(() => {
          if (options.imageRefuse?.(value)) img.onerror?.(new Error('image refusée'));
          else img.onload?.();
        }, 0);
      },
    };
    images.push(img);
    return /** @type {any} */ (img);
  };
  return {
    requetes,
    decodages,
    images,
    imageFactory,
    get maxEnVol() {
      return maxEnVol;
    },
    /** Libère le plus ancien décodage retenu ; faux s'il n'y en a pas. */
    liberer() {
      const suivant = enAttente.shift();
      if (!suivant) return false;
      suivant();
      return true;
    },
    /** Laisse passer chargements et décodages jusqu'au calme (rien de neuf pendant 5 tours). */
    async toutFiler() {
      let calme = 0;
      let dernier = '';
      for (let i = 0; i < 2000 && calme < 5; i++) {
        await new Promise((r) => setTimeout(r, 0));
        const etat = `${decodages.length}/${enVol}/${images.length}/${requetes.length}`;
        calme = etat === dernier ? calme + 1 : 0;
        dernier = etat;
      }
    },
    /** @param {string} url */
    bitmapsDe(url) {
      return decodages.filter((d) => d.url === url).map((d) => d.bitmap);
    },
    restaurer() {
      globalThis.fetch = originalFetch;
      /** @type {any} */ (globalThis).createImageBitmap = originalCib;
    },
  };
}

/** Contexte dont la transformation porte un zoom `k` (résolution × caméra). @param {number} k */
function ctxZoom(k) {
  return Object.assign(createMockCtx(), { getTransform: () => ({ a: k, b: 0 }) });
}

test('Lot 2 — choix du niveau : le plus petit qui couvre l’échelle écran ; pleine taille au-delà de ½ et de 1:1 ; niveau manquant', () => {
  assert.deepEqual([...PYRAMID_SCALES], [0.125, 0.25, 0.5, 1]);
  /** @type {[number, number][]} */
  const cas = [
    [0.05, 0.125], [0.125, 0.125], [0.13, 0.25], [0.25, 0.25], [0.25 * (1 + 1e-9), 0.25],
    [0.3, 0.5], [0.5, 0.5], [0.51, 1], [1, 1], [1.5, 1], [3, 1],
    [0, 1], [-1, 1], [Number.NaN, 1], [Number.POSITIVE_INFINITY, 1],
  ];
  for (const [need, scale] of cas) assert.equal(pyramidScaleFor(need), scale, `échelle écran ${need}`);

  const tous = [0.125, 0.25, 0.5, 1];
  assert.deepEqual(choosePyramidLevel(tous, 0.3), { scale: 0.5, sharp: true });
  assert.deepEqual(choosePyramidLevel(tous, 0.6), { scale: 1, sharp: true }, 'au-delà de ½ : pleine taille');
  assert.deepEqual(choosePyramidLevel(tous, 1.5), { scale: 1, sharp: true }, 'au-delà de 1:1 (toile joueurs ×1,5) : pleine taille');
  assert.deepEqual(choosePyramidLevel([0.125, 0.25, 1], 0.3), { scale: 1, sharp: true }, 'niveau manquant : le plus petit plus grand, net');
  assert.deepEqual(choosePyramidLevel([0.125, 0.25], 0.3), { scale: 0.25, sharp: false }, 'sinon le plus grand plus petit, flou');
  assert.deepEqual(choosePyramidLevel([0.125], 1.5), { scale: 0.125, sharp: false });
  assert.deepEqual(choosePyramidLevel([1], 0.05), { scale: 1, sharp: true });
  assert.equal(choosePyramidLevel([], 0.3), null);
});

test('Lot 2 — un seul téléchargement : l’élément <img> et la pyramide naissent des mêmes octets, et l’élément n’est jamais tracé', async () => {
  const banc = bancOctets();
  try {
    const url = '/lot2-un-telechargement.webp';
    const layer = new BackgroundLayer({ imageFactory: banc.imageFactory, clock: () => 10_000 });
    await layer.load(url);
    assert.deepEqual(banc.requetes, [url], 'une requête, une seule');
    const img = banc.images[0];
    assert.match(img.src, /^blob:/, 'l’élément est nourri par les octets, sans requête');

    const avant = decodedImageMemory();
    // Carte de 1000 × 500 px carte pour une image de 4000 × 2000 : échelle écran ¼.
    const ctx = ctxZoom(1);
    layer.render(/** @type {any} */ (ctx), 1000, 500);
    await banc.toutFiler();

    assert.equal(banc.decodages.length, 4);
    for (const d of banc.decodages) {
      assert.notEqual(d.source, img, 'jamais tiré de l’élément');
      assert.equal(d.url, url, 'tiré des octets, ou d’un niveau tiré des octets');
    }
    // Recettes : le redimensionnement se paie sur le fil principal (95 ms pour un ½ `medium` de
    // 30 Mpx sur PC, 970 ms à ×6) ; ½ en `low`, ¼ dérivé du ½, ⅛ en `medium`, pleine taille brute.
    const [demi, huitieme, quart, plein] = banc.decodages;
    assert.ok(demi.source instanceof Blob);
    assert.deepEqual(demi.options, { resizeWidth: 2000, resizeHeight: 1000, resizeQuality: 'low' }, 'le ¼ qui presse passe par le ½, en low');
    assert.ok(huitieme.source instanceof Blob);
    assert.deepEqual(huitieme.options, { resizeWidth: 500, resizeHeight: 250, resizeQuality: 'medium' }, 'la doublure ⅛ en medium : en low, elle crénelle');
    assert.equal(quart.source, demi.bitmap, 'le ¼ dérivé du ½, sans second décodage des octets');
    assert.deepEqual(quart.options, { resizeWidth: 1000, resizeHeight: 500, resizeQuality: 'low' });
    assert.ok(plein.source instanceof Blob);
    assert.equal(plein.options, undefined, 'pleine taille : aucun redimensionnement');
    assert.equal(banc.decodages.filter((d) => d.source instanceof Blob).length, 3, 'trois décodages des octets, pas quatre');
    assert.equal(banc.maxEnVol, 1, 'un décodage à la fois');

    ctx.sources.length = 0;
    layer.render(/** @type {any} */ (ctx), 1000, 500);
    assert.equal(ctx.sources.length, 1);
    assert.equal(ctx.sources[0].width, 1000, 'le niveau ¼');
    assert.ok(!ctx.sources.includes(img), 'jamais l’élément');
    assert.equal(img.decodeCalls, 0, 'aucun decode() : plus de second décodage (C6)');
    assert.equal(banc.requetes.length, 1, 'toujours une seule requête');

    // La mémoire que lit la sonde : largeur × hauteur × 4 des bitmaps vivants.
    const apres = decodedImageMemory();
    assert.equal(apres.bitmaps - avant.bitmaps, 4);
    assert.equal(apres.bytes - avant.bytes, 4 * (500 * 250 + 1000 * 500 + 2000 * 1000 + 4000 * 2000));
    assert.equal(apres.residentLimit, PYRAMID_RESIDENT_LIMIT);
    assert.ok(apres.compressedBytes >= url.length, 'les octets compressés retenus sont comptés');
  } finally {
    banc.restaurer();
  }
});

test('Lot 2 — au zoom, le plus petit niveau qui couvre l’écran ; pleine taille au-delà de ½ et de 1:1 ; jamais l’élément', async () => {
  const banc = bancOctets();
  try {
    const layer = new BackgroundLayer({ imageFactory: banc.imageFactory, clock: () => 10_000 });
    await layer.load('/lot2-zoom.webp');
    layer.render(/** @type {any} */ (ctxZoom(1)), 1000, 500);
    await banc.toutFiler();
    const img = banc.images[0];
    // Image de 4000 px tracée sur 1000 px carte : échelle écran = zoom / 4.
    for (const [k, attendu] of [[0.4, 500], [1, 1000], [1.9, 2000], [2.5, 4000], [6, 4000]]) {
      const ctx = ctxZoom(k);
      layer.render(/** @type {any} */ (ctx), 1000, 500);
      assert.equal(ctx.sources.length, 1, `zoom ×${k}`);
      assert.notEqual(ctx.sources[0], img, `zoom ×${k} : jamais l’élément`);
      assert.equal(ctx.sources[0].width, attendu, `zoom ×${k} : échelle écran ${k / 4}`);
      assert.ok(ctx.sources[0].width >= 1000 * k || ctx.sources[0].width === 4000, `zoom ×${k} : net`);
    }
    assert.equal(img.decodeCalls, 0);
    assert.equal(banc.decodages.length, 4, 'zoomer ne redécode rien');
  } finally {
    banc.restaurer();
  }
});

test('Lot 2 / O4 — un étage préchargé s’affiche sans requête ni décodage ; avant son niveau net, sa doublure ⅛, jamais l’élément', async () => {
  const banc = bancOctets({ retenir: true });
  try {
    const url = '/lot2-etage-precharge.webp';
    const prechargeur = new BackgroundLayer({ imageFactory: banc.imageFactory, clock: () => 10_000 });
    await prechargeur.prefetch([{ url, crossOrigin: 'anonymous', alphaMask: false }]);
    await banc.toutFiler();
    assert.equal(banc.decodages.length, 1, 'un seul décodage en vol');
    assert.equal(banc.decodages[0].options.resizeWidth, 500, 'la doublure ⅛ d’abord');
    banc.liberer();
    await banc.toutFiler();

    // Changement d'étage pendant que le niveau ½ (d'où sortira le ¼) se décode encore.
    const etage = new BackgroundLayer({
      imageFactory: () => {
        throw new Error('aucune requête au changement d’étage');
      },
      clock: () => 10_000,
    });
    await etage.load(url, { crossOrigin: 'anonymous' });
    assert.equal(etage.status, 'ready');
    const ctx = ctxZoom(1);
    etage.render(/** @type {any} */ (ctx), 1000, 500);
    assert.equal(ctx.sources.length, 1, 'jamais le fond neutre seul');
    assert.equal(ctx.sources[0].width, 500, 'la doublure ⅛, floue mais tout de suite');
    assert.notEqual(ctx.sources[0], banc.images[0]);

    while (banc.liberer()) await banc.toutFiler();
    const net = ctxZoom(1);
    etage.render(/** @type {any} */ (net), 1000, 500);
    assert.equal(net.sources[0].width, 1000, 'puis le niveau net');
    assert.equal(banc.requetes.length, 1);
    assert.equal(banc.decodages.length, 4, 'chaque niveau une fois : aucun second décodage');
    assert.equal(banc.images[0].decodeCalls, 0);
    await prechargeur.prefetch([]);
  } finally {
    banc.restaurer();
  }
});

test('Lot 2 — l’emprise des toits (maskOnly) ne garde aucun niveau : un seul petit décodage pour son masque, fermé sitôt lu', async () => {
  // Dimensions du pilote : 4620 × 6440, masque 367 × 512, que le niveau ⅛ (578 × 805) couvre.
  const banc = bancOctets({ largeur: 4620, hauteur: 6440 });
  try {
    const url = '/lot2-emprise.webp';
    const layer = new BackgroundLayer({ imageFactory: banc.imageFactory, clock: () => 10_000 });
    const avant = decodedImageMemory();
    await layer.prefetch([{ url, crossOrigin: 'anonymous', alphaMask: true, maskOnly: true }]);
    await banc.toutFiler();
    const siens = banc.decodages.filter((d) => d.url === url);
    assert.equal(siens.length, 1, 'un seul décodage : celui du masque');
    assert.deepEqual(siens[0].options, { resizeWidth: 578, resizeHeight: 805, resizeQuality: 'medium' }, 'au niveau ⅛');
    assert.ok(siens[0].bitmap.closed, 'fermé sitôt lu');
    assert.equal(decodedImageMemory().bitmaps, avant.bitmaps, 'rien ne reste en mémoire');

    // Hiver : la même image est aussi la superposition, tracée — elle garde alors sa pyramide.
    const superposition = new BackgroundLayer({ imageFactory: banc.imageFactory, clock: () => 10_000 });
    await superposition.load(url, { crossOrigin: 'anonymous' });
    superposition.render(/** @type {any} */ (ctxZoom(1)), 1000, 1000, { transparent: true });
    await banc.toutFiler();
    const ctx = ctxZoom(1);
    superposition.render(/** @type {any} */ (ctx), 1000, 1000, { transparent: true });
    assert.equal(ctx.sources.length, 1);
    assert.equal(ctx.sources[0].closed, false, 'tracée : son niveau est gardé');
    assert.equal(banc.requetes.length, 1, 'sans nouvelle requête');
    await layer.prefetch([]);
  } finally {
    banc.restaurer();
  }
});

test('Lot 2 — changement de variante : les images qui quittent la pile préchargée ont tous leurs niveaux fermés', async () => {
  const banc = bancOctets();
  try {
    const layer = new BackgroundLayer({ imageFactory: banc.imageFactory, clock: () => 10_000 });
    await layer.prefetch([{ url: '/lot2-jour.webp' }, { url: '/lot2-commune.webp' }]);
    await banc.toutFiler();
    const jour = banc.bitmapsDe('/lot2-jour.webp');
    const commune = banc.bitmapsDe('/lot2-commune.webp');
    assert.equal(jour.length, 4, 'la pile préchargée est décodée en entier');
    assert.equal(commune.length, 4);

    await layer.prefetch([{ url: '/lot2-hiver.webp' }, { url: '/lot2-commune.webp' }]);
    await banc.toutFiler();
    assert.ok(jour.every((b) => b.closed), 'la variante quittée ne garde rien');
    assert.ok(commune.every((b) => !b.closed), 'l’image commune aux deux variantes reste');
    assert.equal(banc.requetes.filter((u) => u === '/lot2-commune.webp').length, 1, 'et n’est pas retéléchargée');
    await layer.prefetch([]);
  } finally {
    banc.restaurer();
  }
});

test('Lot 2 — octets illisibles (CORS, 403) : repli complet sur l’élément <img>, comme avant ; et « Charger » retente (E-1)', async () => {
  for (const options of [{ fetchRefuse: () => true }, { statut: 403 }]) {
    const banc = bancOctets(options);
    try {
      const url = `/lot2-repli-${options.statut ?? 'cors'}.webp`;
      const layer = new BackgroundLayer({ imageFactory: banc.imageFactory, clock: () => 10_000 });
      await layer.load(url);
      const img = banc.images.at(-1);
      assert.equal(img.src, url, 'l’élément charge l’URL lui-même');
      assert.deepEqual(banc.requetes, [url], 'les octets n’ont été demandés qu’une fois');
      await banc.toutFiler();
      assert.equal(banc.decodages.length, 1, 'la seule doublure de repli');
      assert.equal(banc.decodages[0].source, img, 'tirée de l’élément, comme avant');

      const ctx = ctxZoom(1);
      layer.render(/** @type {any} */ (ctx), 1000, 500);
      assert.deepEqual(ctx.sources, [banc.decodages[0].bitmap], 'chemin froid : la doublure');
      assert.equal(img.decodeCalls, 1, 'et le décodage d’avant');
      await banc.toutFiler();
      assert.equal(banc.decodages.length, 1, 'aucune pyramide sur le repli');
      assert.deepEqual(banc.requetes, [url], 'ni nouvelle lecture des octets');
    } finally {
      banc.restaurer();
    }
  }

  // E-1 : tout refusé, l'erreur est dite ; « Charger » retente, et le chemin des octets revient.
  let refuse = true;
  const banc = bancOctets({ fetchRefuse: () => refuse, imageRefuse: () => refuse });
  try {
    const url = '/lot2-e1.webp';
    /** @type {string[]} */
    const erreurs = [];
    const layer = new BackgroundLayer({ imageFactory: banc.imageFactory, clock: () => 10_000, onError: (u) => erreurs.push(u) });
    await layer.load(url);
    assert.equal(layer.status, 'error');
    assert.deepEqual(erreurs, [url]);

    refuse = false;
    layer.clearFailures();
    await layer.load(url);
    assert.equal(layer.status, 'ready');
    assert.match(banc.images.at(-1).src, /^blob:/, 'au nouvel essai, le chemin des octets');
    assert.deepEqual(banc.requetes, [url, url], 'une lecture des octets par essai');
  } finally {
    banc.restaurer();
  }
});

test('Lot 2 — plafond de 4 images en grande résolution : la 5e affichée passe par le chemin d’avant ; une image qu’on n’affiche plus rend sa place, niveaux fermés', async () => {
  assert.equal(PYRAMID_RESIDENT_LIMIT, 4);
  const banc = bancOctets();
  try {
    const urls = ['a', 'b', 'c', 'd', 'e'].map((n) => `/lot2-plafond-${n}.webp`);
    /** @type {BackgroundLayer[]} */
    const couches = [];
    for (const url of urls) {
      const layer = new BackgroundLayer({ imageFactory: banc.imageFactory, clock: () => 10_000 });
      await layer.load(url);
      couches.push(layer);
    }
    const ctxs = couches.map(() => ctxZoom(1));
    /** Une image d'animation : ces couches tracées ensemble, dans cet ordre. @param {number[]} ordre */
    const tracer = (ordre) =>
      ordre.forEach((i) => {
        ctxs[i].sources.length = 0;
        couches[i].render(/** @type {any} */ (ctxs[i]), 1000, 500);
      });
    /** Grands niveaux (¼, ½, pleine taille) d'une image. @param {number} i */
    const grands = (i) => banc.bitmapsDe(urls[i]).filter((b) => b.width > 500);
    const A_D = [0, 1, 2, 3];
    const E = 4;

    // a, b, c, d affichées : les quatre places.
    tracer(A_D);
    await banc.toutFiler();
    tracer(A_D);
    await banc.toutFiler();
    assert.equal(decodedImageMemory().residentImages, 4);

    // e s'ajoute, tracée la PREMIÈRE de l'image : à ce moment, a–d ne sont pas encore retracées.
    // Leur prendre une place, ce serait flouter une image affichée — d'où la pompe différée.
    tracer([E, ...A_D]);
    await banc.toutFiler();
    tracer([E, ...A_D]);
    await banc.toutFiler();
    assert.equal(decodedImageMemory().residentImages, 4, 'quatre images en grande résolution, pas cinq');
    for (const i of A_D) {
      assert.ok(grands(i).every((b) => !b.closed), `${urls[i]} : rien de fermé`);
      assert.equal(ctxs[i].sources[0].width, 1000, `${urls[i]} : son niveau ¼`);
    }
    // e n'a pas de place : chemin d'avant, sa doublure ⅛ le temps du décodage.
    assert.equal(ctxs[E].sources.length, 1);
    assert.equal(ctxs[E].sources[0].width, 500);
    assert.equal(banc.images[E].decodeCalls, 1, 'e : le décodage d’avant');

    // e tracée la DERNIÈRE, donc la plus récente : une image affichée ne prend jamais la place
    // d'une autre image affichée, sinon elles se la disputeraient à chaque image.
    tracer([...A_D, E]);
    await banc.toutFiler();
    tracer([...A_D, E]);
    await banc.toutFiler();
    for (const i of A_D) assert.ok(grands(i).every((b) => !b.closed), `${urls[i]} : toujours rien de fermé`);
    assert.equal(ctxs[E].sources[0].width, 500);

    // d n'est plus affichée : sa place va à e, ses grands niveaux sont fermés, sa doublure reste.
    tracer([0, 1, 2, E]);
    await banc.toutFiler();
    assert.ok(grands(3).length > 0 && grands(3).every((b) => b.closed), 'd : ¼, ½ et pleine taille fermés');
    assert.ok(banc.bitmapsDe(urls[3]).filter((b) => b.width === 500).every((b) => !b.closed), 'd : la doublure reste');
    tracer([0, 1, 2, E]);
    assert.equal(ctxs[E].sources[0].width, 1000, 'e : sur la pyramide, net');
    assert.equal(decodedImageMemory().residentImages, 4);
  } finally {
    banc.restaurer();
  }
});

test('Lot 2 — une image sortie du cache et de la pile a tous ses niveaux fermés : aucune fuite au changement de scène', async () => {
  const banc = bancOctets();
  try {
    const url = '/lot2-scene-quittee.webp';
    const layer = new BackgroundLayer({ imageFactory: banc.imageFactory, clock: () => 10_000 });
    await layer.load(url);
    layer.render(/** @type {any} */ (ctxZoom(1)), 1000, 500);
    await banc.toutFiler();
    const siens = banc.bitmapsDe(url);
    assert.equal(siens.length, 4);

    // Autre scène : huit autres cartes, le cache de huit entrées se renouvelle.
    for (let i = 0; i < 8; i++) await layer.load(`/lot2-autre-scene-${i}.webp`);
    await banc.toutFiler();
    assert.ok(siens.every((b) => b.closed), 'les quatre niveaux sont fermés');
    const memoire = decodedImageMemory();
    assert.equal(memoire.bitmaps, 0, 'plus aucun bitmap vivant : rien d’affiché, rien de préchargé');
    assert.equal(memoire.bytes, 0);
    assert.equal(memoire.residentImages, 0);
  } finally {
    banc.restaurer();
  }
});

/**
 * Récepteur des envois à l'avance, commun aux tests : le module ne crée sa petite toile qu'une fois
 * et la garde, donc un leurre propre à chaque test ne verrait rien après le premier.
 * @type {(image: any, args: number[]) => void}
 */
let recevoirEnvoi = () => {};
const documentLeurre = () => ({
  hidden: false,
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => ({
      drawImage: (/** @type {any} */ image, /** @type {number[]} */ ...args) => recevoirEnvoi(image, args),
    }),
  }),
});

test('Envoi à l’avance — carte au repos, les niveaux de l’image affichée partent un par un vers la carte graphique ; jamais pendant un geste, jamais ceux d’un étage préchargé', async () => {
  const banc = bancOctets();
  const documentOriginal = /** @type {any} */ (globalThis).document;
  /** @type {{ image: any, args: number[], tour: number }[]} */
  const envois = [];
  let tour = 0;
  recevoirEnvoi = (image, args) => envois.push({ image, args, tour });
  /** @type {any} */ (globalThis).document = documentLeurre();
  const horloge = setInterval(() => tour++, 5);
  const attendre = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  try {
    const layer = new BackgroundLayer({ imageFactory: banc.imageFactory, clock: () => 10_000 });
    await layer.load('/envoi-affiche.webp');
    const ctx = ctxZoom(1);
    layer.render(/** @type {any} */ (ctx), 1000, 500);
    // Geste en cours : une image dessinée toutes les 20 ms pendant 500 ms, bien plus que le repos exigé.
    const precharge = layer.prefetch([{ url: '/envoi-precharge.webp', crossOrigin: 'anonymous' }]);
    for (let i = 0; i < 25; i++) {
      layer.render(/** @type {any} */ (ctx), 1000, 500);
      await attendre(20);
    }
    await precharge;
    assert.equal(banc.bitmapsDe('/envoi-affiche.webp').length, 4, 'les quatre niveaux sont décodés');
    assert.equal(banc.bitmapsDe('/envoi-precharge.webp').length, 4, 'ceux de l’étage préchargé aussi');
    assert.equal(envois.length, 0, 'rien pendant le geste');

    await attendre(1200);
    const deja = new Set(ctx.sources);
    const attendus = banc.bitmapsDe('/envoi-affiche.webp').filter((b) => !deja.has(b));
    assert.ok(attendus.some((b) => b.width === 4000), 'la pleine taille n’a pas encore été tracée');
    assert.deepEqual(new Set(envois.map((e) => e.image)), new Set(attendus), 'les niveaux affichés jamais tracés, et eux seuls');
    assert.equal(envois.length, attendus.length, 'chacun une fois');
    assert.equal(new Set(envois.map((e) => e.tour)).size, envois.length, 'jamais deux dans la même tâche');
    for (const { args } of envois) {
      assert.equal(args.length, 8);
      assert.equal(args[2], args[6], 'à l’échelle 1 : sinon Chrome enverrait une copie réduite');
      assert.equal(args[3], args[7]);
    }

    layer.render(/** @type {any} */ (ctx), 1000, 500);
    await attendre(400);
    assert.equal(envois.length, attendus.length, 'au repos suivant, rien à renvoyer');
    await layer.prefetch([]);
  } finally {
    clearInterval(horloge);
    if (documentOriginal === undefined) delete (/** @type {any} */ (globalThis).document);
    else /** @type {any} */ (globalThis).document = documentOriginal;
    banc.restaurer();
  }
});

test('Envoi à l’avance — pas davantage pendant un geste quand l’habillage demandé est en échec et que le précédent reste affiché', async () => {
  const banc = bancOctets({
    fetchRefuse: (url) => url.includes('absente'),
    imageRefuse: (src) => src.includes('absente'),
  });
  const documentOriginal = /** @type {any} */ (globalThis).document;
  let envois = 0;
  recevoirEnvoi = () => envois++;
  /** @type {any} */ (globalThis).document = documentLeurre();
  try {
    const layer = new BackgroundLayer({ imageFactory: banc.imageFactory, clock: () => 10_000 });
    await layer.load('/envoi-habillage.webp', { contextKey: 'rdc' });
    const ctx = ctxZoom(1);
    layer.render(/** @type {any} */ (ctx), 1000, 500);
    await banc.toutFiler();
    assert.equal(envois, 0, 'envoi armé, pas encore parti');
    await layer.load('/habillage-absent-absente.webp', { contextKey: 'rdc' }).catch(() => {});
    assert.equal(layer.status, 'error');
    for (let i = 0; i < 25; i++) {
      layer.render(/** @type {any} */ (ctx), 1000, 500);
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.ok(ctx.sources.length > 20, 'l’habillage précédent est bien resté affiché');
    assert.equal(envois, 0);
  } finally {
    if (documentOriginal === undefined) delete (/** @type {any} */ (globalThis).document);
    else /** @type {any} */ (globalThis).document = documentOriginal;
    banc.restaurer();
  }
});
