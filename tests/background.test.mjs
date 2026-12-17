// @ts-check

import test from 'node:test';
import assert from 'node:assert/strict';
import { BackgroundLayer, stackImageRequests, thumbUrlForLevel } from '../js/render/layers/background.js';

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

test('O2 — la doublure se fabrique depuis les octets, jamais depuis l’élément <img>', async () => {
  const espion = espionnerDoublure();
  try {
    const { layer, img } = await monter('/o2-depuis-les-octets.jpg');
    await laisserFilerLesPromesses();

    assert.deepEqual(espion.urlsLues, ['/o2-depuis-les-octets.jpg'], 'les octets de la même URL sont relus');
    assert.equal(espion.appels.length, 1, 'une seule doublure');
    assert.notEqual(espion.appels[0].source, img, 'jamais l’élément <img> : ce serait un décodage sur le fil principal');
    assert.equal(espion.appels[0].source, espion.octets, 'les octets');
    assert.deepEqual(espion.appels[0].options, { resizeWidth: 1024, resizeHeight: 1024 });

    // Et c'est bien elle que le chemin froid peint.
    const ctx = createMockCtx();
    layer.render(/** @type {any} */ (ctx), 1000, 1000);
    assert.deepEqual(ctx.sources, [espion.doublure]);
  } finally {
    espion.restaurer();
  }
});

test('O2 — octets illisibles (CORS, refus) : repli sur le chemin d’avant, la doublure existe quand même', async () => {
  for (const options of [{ fetchEchoue: true }, { statut: 403 }]) {
    const espion = espionnerDoublure(options);
    try {
      const { layer, img } = await monter(`/o2-repli-${options.statut ?? 'cors'}.jpg`);
      await laisserFilerLesPromesses();

      assert.equal(espion.appels.length, 1, JSON.stringify(options));
      assert.equal(espion.appels[0].source, img, 'repli : l’élément, comme avant');
      const ctx = createMockCtx();
      layer.render(/** @type {any} */ (ctx), 1000, 1000);
      assert.deepEqual(ctx.sources, [espion.doublure], 'le chemin froid a toujours sa doublure');
    } finally {
      espion.restaurer();
    }
  }
});

// ── O4 (audit du 17/12/2026, C7) : préchargement de la pile ─────────────────────────────────

test('O4 — une image préchargée sert l’affichage sans nouvelle requête, et ne prend pas les doublures des images affichées', async () => {
  const espion = espionnerDoublure();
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
  try {
    // Deux cartes affichées, chacune avec sa doublure (le budget est de deux).
    for (const url of ['/o4-affichee-a.jpg', '/o4-affichee-b.jpg']) {
      const chargement = layer.load(url);
      image(url).onload();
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
      while (!image(url)) await laisserFilerLesPromesses();
      image(url).onload();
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
    assert.equal(espion.appels.at(-1)?.source, espion.octets, 'depuis les octets');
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
    { url: 'p/rdc-emprise.webp', crossOrigin: 'anonymous', alphaMask: true },
    { url: 'p/e1.webp', crossOrigin: 'anonymous', alphaMask: true },
    { url: 'p/e2.webp', crossOrigin: 'anonymous', alphaMask: true },
  ];
  // La même liste, que la table soit au RDC ou au 2e : c'est la pile qui compte, pas l'étage.
  assert.deepEqual(stackImageRequests(campaign, 'rdc'), attendu);
  assert.deepEqual(stackImageRequests(campaign, 'e2'), attendu);
  // Une autre pile (la cave, seule) ne charge que la sienne.
  assert.deepEqual(stackImageRequests(campaign, 'cave'), [{ url: 'p/cave.webp' }]);
  assert.deepEqual(stackImageRequests(null, 'rdc'), []);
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
