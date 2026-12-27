// @ts-check
// Rendu Arcane de la vue joueurs (docs/CADRAGE-RENDU-ARCANE-2026-12-23.md, critères 2 à 8).
// ⚠ On juge ce qui est PEINT (place, opacité, texte), jamais un drapeau interne : un contexte factice
// relève chaque dessin dans le repère de la carte.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ArcaneLayer } from '../js/render/layers/arcane.js';
import { TRADITIONS } from '../js/render/layers/arcaneTraditions.js';
import { BREATHS, armPose } from '../js/render/layers/arcaneArms.js';
import { GODS } from '../js/render/layers/arcaneMagic.js';
import { TokensLayer, TOKEN_MOVE_STEP_MS, PLAYER_DAMAGE_MS, playerMoveStepMs } from '../js/render/layers/tokens.js';
import { createLevel, createToken } from '../js/core/schema.js';
import { EFFETS_COMMUNS } from '../js/core/effets-communs.js';
import { FOG_MASK_PX_PER_CELL } from '../js/core/constants.js';
import { gridFor } from '../js/grid/index.js';

/** @typedef {{ op: string, x: number, y: number, alpha: number, text?: string, taille?: number, sprite?: boolean }} Trait */

/** @type {any} */ (globalThis).Path2D ??= class {};

/** Contexte qui suit ses transformations et relève les dessins. @param {Trait[]} traits */
function contexte(traits) {
  let m = [1, 0, 0, 1, 0, 0];
  /** @type {any[]} */
  const pile = [];
  const place = (/** @type {number} */ x, /** @type {number} */ y) => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
  const fois = (/** @type {number[]} */ n) => {
    const [a, b, c, d, e, f] = m;
    m = [a * n[0] + c * n[1], b * n[0] + d * n[1], a * n[2] + c * n[3], b * n[2] + d * n[3], a * n[4] + c * n[5] + e, b * n[4] + d * n[5] + f];
  };
  /** @type {any} */
  const ctx = {
    globalAlpha: 1, globalCompositeOperation: 'source-over', dernier: { x: 0, y: 0 },
    save() { pile.push([m, ctx.globalAlpha, ctx.globalCompositeOperation]); },
    restore() { [m, ctx.globalAlpha, ctx.globalCompositeOperation] = pile.pop(); },
    translate(/** @type {number} */ x, /** @type {number} */ y) { fois([1, 0, 0, 1, x, y]); },
    scale(/** @type {number} */ x, /** @type {number} */ y) { fois([x, 0, 0, y, 0, 0]); },
    rotate(/** @type {number} */ r) { fois([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]); },
    transform(/** @type {number[]} */ ...n) { fois(n); },
    moveTo(/** @type {number} */ x, /** @type {number} */ y) { ctx.dernier = place(x, y); },
    lineTo(/** @type {number} */ x, /** @type {number} */ y) { ctx.dernier = place(x, y); },
    arc(/** @type {number} */ x, /** @type {number} */ y) { ctx.dernier = place(x, y); },
    ellipse(/** @type {number} */ x, /** @type {number} */ y) { ctx.dernier = place(x, y); },
    fill() { traits.push({ op: 'fill', ...ctx.dernier, alpha: ctx.globalAlpha }); },
    stroke() { traits.push({ op: 'stroke', ...ctx.dernier, alpha: ctx.globalAlpha }); },
    fillText(/** @type {string} */ text, /** @type {number} */ x, /** @type {number} */ y) { traits.push({ op: 'text', ...place(x, y), alpha: ctx.globalAlpha, text }); },
    drawImage(/** @type {any} */ image, /** @type {number[]} */ ...r) {
      const [x, y, w, h] = r.length === 8 ? r.slice(4) : r;
      traits.push({ op: 'image', ...place(x + (w ?? 0) / 2, y + (h ?? 0) / 2), alpha: ctx.globalAlpha, taille: w, sprite: image.width !== 128 });
    },
    createRadialGradient: () => ({ addColorStop() {} }),
    createLinearGradient: () => ({ addColorStop() {} }),
    measureText: () => ({ width: 10 }),
  };
  for (const nom of ['beginPath', 'closePath', 'clip', 'fillRect', 'strokeText', 'quadraticCurveTo', 'rect', 'roundRect', 'setLineDash']) ctx[nom] ??= () => {};
  return ctx;
}

const NIVEAU = createLevel({ id: 'l', name: 'Salle', widthCells: 12, heightCells: 4 });
const GRILLE = gridFor(NIVEAU);
const PAS = GRILLE.cellBounds({ cellX: 0, cellY: 0 }, 1).width;
const milieu = (/** @type {number} */ a, /** @type {number} */ b) => GRILLE.cellCenter({ a, b });

/** Masque où seules les colonnes `de` à `a` sont vues. @param {number} de @param {number} a */
function masque(de, a) {
  const width = NIVEAU.widthCells * FOG_MASK_PX_PER_CELL;
  const height = NIVEAU.heightCells * FOG_MASK_PX_PER_CELL;
  const alpha = new Uint8Array(width * height);
  for (let i = 0; i < alpha.length; i++) if (i % width >= de * FOG_MASK_PX_PER_CELL && i % width < (a + 1) * FOG_MASK_PX_PER_CELL) alpha[i] = 255;
  return { width, height, maskWidth: width, maskHeight: height, maskAlpha: alpha };
}

/** @param {string} id @param {number} a @param {number} b @param {any} [plus] @returns {any} */
const pion = (id, a, b, plus = {}) => Object.freeze({
  ...createToken({ id, levelId: 'l', cell: { a, b }, label: id, kind: 'npc', hp: { current: 10, max: 12 }, speedCells: 4 }), borderColor: '#c0392b', ...plus,
});
/** @param {any} p @param {[number, number][]} cases @param {number} startedAt */
const marche = (p, cases, startedAt) => {
  const path = cases.map(([a, b]) => ({ a, b }));
  return Object.freeze({ ...p, cell: path[path.length - 1], move: { from: path[0], to: path[path.length - 1], path, startedAt } });
};

function banc() {
  /** @type {any[]} */
  const toiles = [];
  const fabrique = (/** @type {number} */ width, /** @type {number} */ height) => {
    const toile = { width, height, getContext: () => contexte([]) };
    if (width !== 128) toiles.push(toile);
    return /** @type {any} */ (toile);
  };
  const tokensLayer = new TokensLayer({ canvasFactory: fabrique, medallionImageFactory: null });
  const arcane = new ArcaneLayer({ tokensLayer, canvasFactory: fabrique, loadImage: () => /** @type {any} */ ({ complete: true, naturalWidth: 64, width: 64 }) });
  /** @param {any[]} pions @param {number} now @param {any} [o] */
  const image = (pions, now, o = {}) => {
    /** @type {Trait[]} */
    const traits = [];
    const ctx = contexte(traits);
    arcane.beginFrame({ now, zoom: o.zoom ?? 1, resolution: 1, reducedMotion: o.reduit });
    const rendu = arcane.render(ctx, GRILLE, o.niveau ?? NIVEAU, pions, null, {
      role: 'players', activeLevelId: 'l', activeLevelWidthCells: 12, activeLevelHeightCells: 4, now, zoom: o.zoom ?? 1, resolution: 1,
      visibleCanvas: o.masque ?? masque(0, 11), visionPublished: true, everyone: o.tous ?? pions, turnTokenId: o.tour ?? null,
    });
    arcane.renderLabels(ctx, NIVEAU);
    return { traits, ...rendu, textes: traits.filter((t) => t.op === 'text').map((t) => t.text) };
  };
  /** Joue jusqu'à `fin`, image par image. @param {any[]} pions @param {number} debut @param {number} fin @param {any} [o] */
  const film = (pions, debut, fin, o = {}) => {
    const images = [];
    for (let now = debut; now <= fin; now += 20) images.push({ now, ...image(pions, now, o) });
    return images;
  };
  return { arcane, image, film, toiles };
}

const sprites = (/** @type {{ traits: Trait[] }} */ i) => i.traits.filter((t) => t.sprite);

test('au chargement rien ne se joue, et au repos deux images à une minute d’écart sont identiques', () => {
  const { image } = banc();
  const pions = [pion('pj', 2, 1, { kind: 'pc' }), pion('gob', 4, 1, { markers: ['stunned', 'ablaze', 'terror', 'poisoned'] }), pion('mort', 6, 1, { dead: true })];
  const premiere = image(pions, 1000, { tour: 'pj' });
  assert.equal(premiere.animationActive, false);
  const plusTard = image(pions, 61_000, { tour: 'pj' });
  assert.equal(plusTard.animationActive, false);
  assert.deepEqual(plusTard.traits, premiere.traits);
});

test('la marche bondit case par case, au pas des joueurs, puis tout s’arrête', () => {
  const { image, film } = banc();
  const depart = pion('pj', 1, 2, { kind: 'pc' });
  image([depart], 1000);
  const enRoute = marche(depart, [[1, 2], [2, 2], [3, 2], [4, 2]], 1000);
  const pas = playerMoveStepMs(3);
  assert.ok(pas > TOKEN_MOVE_STEP_MS, 'la table voit marcher plus lentement que le MJ');
  const corps = (/** @type {number} */ now) => { const s = sprites(image([enRoute], now)); return s[s.length - 1]; };
  const auSol = corps(1000 + pas);
  const enLAir = corps(1000 + pas * 1.5);
  const auSolEncore = corps(1000 + pas * 2);
  assert.ok(Math.abs(auSol.x - milieu(2, 2).x) < PAS * 0.05);
  assert.ok(Math.abs(enLAir.x - (milieu(2, 2).x + milieu(3, 2).x) / 2) < PAS * 0.05);
  assert.ok(auSol.y - enLAir.y > PAS * 0.2 && auSolEncore.y - enLAir.y > PAS * 0.2, 'un bond entre deux cases');
  const suite = film([enRoute], 1000 + pas * 2, 9000);
  const fin = suite[suite.length - 1];
  assert.equal(fin.animationActive, false);
  assert.ok(Math.abs(sprites(fin)[0].x - milieu(4, 2).x) < 1);
});

test('une longue marche ne retient pas la table', () => {
  assert.ok(playerMoveStepMs(16) * 16 <= 4500);
  assert.equal(playerMoveStepMs(60), TOKEN_MOVE_STEP_MS);
});

test('un pion qui sort de la vue se défait à sa dernière place, sans rien trahir de son chemin', () => {
  const { image, film } = banc();
  const vue = masque(0, 5);
  const gob = pion('gob', 3, 1);
  image([gob], 1000, { masque: vue });
  const parti = marche(gob, [[3, 1], [4, 1], [5, 1], [6, 1], [7, 1], [8, 1]], 1020);
  const images = film([parti], 1020, 6000, { masque: vue });
  assert.ok(sprites(images[10]).length > 20, 'le portrait se défait en tuiles');
  for (const { traits } of images) {
    for (const t of traits) assert.ok(Math.abs(t.x - milieu(3, 1).x) < PAS * 1.3, `dessin à ${t.x}, vers la fuite`);
  }
  assert.equal(images[images.length - 1].animationActive, false);
  assert.deepEqual(images[images.length - 1].traits, []);
});

test('mis en caché : se défait si la case est encore vue, disparaît sans un trait si elle ne l’est plus', () => {
  const vu = banc();
  const gob = pion('gob', 3, 1);
  const cache = Object.freeze({ ...gob, hidden: true });
  vu.image([gob], 1000);
  assert.ok(vu.film([cache], 1020, 1400)[10].traits.length > 0);

  const perdu = banc();
  perdu.image([gob], 1000);
  for (const { traits } of perdu.film([cache], 1020, 4000, { masque: masque(6, 11) })) assert.deepEqual(traits, []);
});

test('un PNJ qui vient du noir n’est dessiné qu’une fois dans la vue', () => {
  const { image, film } = banc();
  const vue = masque(0, 4);
  image([], 1000, { masque: vue });
  const images = film([marche(pion('gob', 8, 1), [[8, 1], [7, 1], [6, 1], [5, 1], [4, 1], [3, 1]], 1020)], 1020, 6000, { masque: vue });
  for (const { traits } of images) for (const t of traits) assert.ok(t.x < GRILLE.cellBounds({ cellX: 5, cellY: 1 }, 1).x + PAS * 0.6, `dessin à ${t.x}, dans le noir`);
  assert.ok(sprites(images[images.length - 1]).length === 1, 'il finit par être montré');
});

test('attaque : jouée entre deux pions vus, muette si la table ne dessine pas l’un des deux', () => {
  const pj = pion('pj', 2, 1, { kind: 'pc' });
  const coup = { from: { a: 2, b: 1 }, to: { a: 3, b: 1 }, levelId: 'l', outcome: 'critical', damage: 7 };
  const vu = banc();
  const deux = [pj, pion('gob', 3, 1)];
  vu.image(deux, 1000);
  vu.arcane.playAttack(coup, { now: 1000 });
  assert.ok(vu.film(deux, 1000, 2000).some((i) => i.textes.includes('7')));

  for (const [nom, cible, options] of /** @type {[string, any, any][]} */ ([
    ['caché', pion('gob', 3, 1, { hidden: true }), {}],
    ['hors de vue', pion('gob', 9, 1), { masque: masque(0, 5) }],
  ])) {
    const muet = banc();
    const pions = [pj, cible];
    const repos = muet.image(pions, 1000, options);
    muet.arcane.playAttack({ ...coup, to: cible.cell }, { now: 1000 });
    muet.arcane.playFx({ kind: 'death', cause: 'fire' }, { tokenId: 'gob', levelId: 'l', now: 1000 });
    for (const i of muet.film(pions, 1000, 2500, options)) assert.deepEqual(i.traits, repos.traits, nom);
  }
});

const ARMES = ['arrow', 'powder', 'thrown', 'bomb', 'net', 'brawl', 'sling', 'blowpipe', 'whip', 'scatter', 'repeater', 'volley', 'cannon', 'ballista', 'catapult', 'flamethrower',
  'claws', 'bite', 'horns', 'tail', 'chill', 'engulf'];
/** Joue une attaque de `pj` (2,1) sur `gob` (7,1), et rend le film. @param {any} plus @param {any} [options] @param {any[]} [autres] */
function coupDe(plus, options = {}, autres = []) {
  const b = banc();
  const pions = [pion('pj', 2, 1, { kind: 'pc' }), pion('gob', 7, 1), ...autres];
  b.image(pions, 1000, options);
  b.arcane.playAttack({ from: { a: 2, b: 1 }, to: { a: 7, b: 1 }, levelId: 'l', outcome: 'hit', damage: 5, ...plus }, { now: 1000 });
  return b.film(pions, 1000, 9000, options);
}

test('chaque arme a son dessin, porte en moins d’une seconde et revient au repos', () => {
  const dessins = new Set([JSON.stringify(coupDe({})[25].traits)]);
  for (const weapon of ARMES) {
    const film = coupDe({ weapon });
    dessins.add(JSON.stringify(film[25].traits));
    const impact = film.find((i) => i.textes.includes('5'));
    assert.ok(impact && impact.now - 1000 <= 1000, `${weapon} : chiffre à ${impact && impact.now - 1000} ms, le sang part à 1000`);
    assert.equal(film[film.length - 1].animationActive, false, weapon);
    assert.equal(film.filter((i) => i.textes.length > 1).length, 0, `${weapon} : un seul chiffre`);
  }
  assert.equal(dessins.size, ARMES.length + 1, 'autant d’images que d’armes');
  assert.deepEqual(coupDe({ weapon: 'Arc long', move: 'x', mishap: 'x' }).map((i) => i.traits), coupDe({}).map((i) => i.traits), 'famille inconnue : le rendu d’origine');
});

test('un tir manqué finit à côté de la cible, jamais dessus', () => {
  const tete = (/** @type {string} */ outcome) => {
    const image = coupDe({ weapon: 'arrow', outcome }).filter((i) => !i.textes.length && i.traits.some((t) => t.op === 'fill' && t.x > milieu(6, 1).x)).pop();
    return /** @type {Trait} */ (image?.traits.find((t) => t.op === 'fill' && t.x > milieu(6, 1).x));
  };
  assert.ok(Math.abs(tete('hit').y - milieu(7, 1).y) < PAS * 0.15);
  assert.ok(Math.abs(tete('miss').y - milieu(7, 1).y) > PAS * 0.4);
});

test('maladresse : l’attaquant la porte, la cible ne montre rien', () => {
  for (const [mishap, mot] of [['fumble', 'Maladresse'], ['explosion', 'Explosion']]) {
    const film = coupDe({ outcome: 'miss', weapon: 'powder', mishap });
    const mots = film.flatMap((i) => i.traits.filter((t) => t.op === 'text'));
    assert.deepEqual([...new Set(mots.map((t) => t.text))], [mot]);
    assert.ok(mots.every((t) => Math.abs(t.x - milieu(2, 1).x) < PAS * 0.2));
    assert.equal(film[film.length - 1].animationActive, false);
  }
  const malgre = coupDe({ mishap: 'fumble' }).flatMap((i) => i.textes);
  assert.ok(malgre.includes('5') && malgre.includes('Maladresse'), 'un coup porté malgré la maladresse garde ses dégâts');
});

test('autres cibles d’un même coup : chacune son chiffre, et rien pour celle que la table ne voit pas', () => {
  const autres = [pion('a', 6, 2), pion('b', 10, 2)];
  const others = [{ cell: { a: 6, b: 2 }, damage: 3 }, { cell: { a: 10, b: 2 }, damage: 4 }];
  const tout = coupDe({ move: 'sweep', others }, {}, autres).flatMap((i) => i.textes);
  assert.deepEqual([...new Set(tout)].sort(), ['3', '4', '5']);
  const vue = { masque: masque(0, 8) };
  const film = coupDe({ move: 'sweep', others }, vue, autres);
  assert.deepEqual([...new Set(film.flatMap((i) => i.textes))].sort(), ['3', '5']);
  const sans = coupDe({ move: 'sweep', others: others.slice(0, 1) }, vue, autres);
  assert.deepEqual(film.map((i) => i.traits), sans.map((i) => i.traits), 'aucun trait ne trahit la cible non vue');
});

test('les dégâts restent affichés quatre secondes, puis plus rien n’est demandé', () => {
  const { arcane, image, film } = banc();
  const pions = [pion('pj', 2, 1, { kind: 'pc' }), pion('gob', 3, 1)];
  image(pions, 1000);
  arcane.playAttack({ from: { a: 2, b: 1 }, to: { a: 3, b: 1 }, levelId: 'l', outcome: 'hit', damage: 7 }, { now: 1000 });
  const images = film(pions, 1000, 8000);
  const avec = images.filter((i) => i.textes.includes('7'));
  const duree = avec[avec.length - 1].now - avec[0].now;
  assert.ok(Math.abs(duree - PLAYER_DAMAGE_MS) <= 60, `${duree} ms`);
  // Le chiffre posé ne coûte rien : aucune image n'est réclamée pendant qu'il se lit.
  assert.equal(images.find((i) => i.now === 4500)?.animationActive, false);
  assert.equal(images[images.length - 1].animationActive, false);
  arcane.destroy();
});

test('trois coups d’affilée sur un pion se suivent sans attendre plus d’une seconde', () => {
  const { arcane, image, film } = banc();
  const pions = [pion('pj', 2, 1, { kind: 'pc' }), pion('gob', 3, 1)];
  image(pions, 1000);
  for (const damage of [4, 5, 6]) arcane.playAttack({ from: { a: 2, b: 1 }, to: { a: 3, b: 1 }, levelId: 'l', outcome: 'hit', damage }, { now: 1000 });
  const images = film(pions, 1000, 4000);
  const debut = (/** @type {string} */ n) => images.find((i) => i.textes.includes(n))?.now ?? Infinity;
  assert.ok(debut('5') > debut('4') + 500, 'le deuxième attend le premier');
  assert.ok(debut('6') - debut('4') <= 1040, 'le troisième n’attend pas plus d’une seconde');
  assert.ok(images.every((i) => i.textes.filter((t) => /^[456]$/.test(t ?? '')).length <= 2), 'l’ancien chiffre cède la place');
  arcane.destroy();
});

test('la mort s’affiche en moins d’une seconde, même derrière un coup', () => {
  const { arcane, image, film } = banc();
  const vivant = pion('gob', 3, 1);
  const pj = pion('pj', 2, 1, { kind: 'pc' });
  image([pj, vivant], 1000);
  arcane.playAttack({ from: { a: 2, b: 1 }, to: { a: 3, b: 1 }, levelId: 'l', outcome: 'hit', damage: 7 }, { now: 1000 });
  const mort = Object.freeze({ ...vivant, dead: true });
  arcane.playFx({ kind: 'death', cause: 'blood' }, { tokenId: 'gob', levelId: 'l', now: 1000 });
  film([pj, mort], 1000, 2020);
  assert.match(arcane.scenes.get('l')?.sprites.get('gob')?.key ?? '', new RegExp(JSON.stringify(arcane.aspect(mort)).slice(1, -1).replace(/\\"/g, '"').replace(/[[\]{}()*+?.\\^$|]/g, '\\$&')));
  arcane.destroy();
});

test('toute mort libère une âme : le portrait du vivant s’élève au-dessus du corps', () => {
  for (const cause of /** @type {const} */ (['blood', 'fire', 'magic', 'poison', 'decapitation', 'dismemberment', 'explosion'])) {
    const { arcane, image, film } = banc();
    const vivant = pion('gob', 3, 1);
    image([vivant], 1000);
    arcane.playFx({ kind: 'death', cause }, { tokenId: 'gob', levelId: 'l', now: 1000 });
    const corps = milieu(3, 1);
    // Un portrait peint, translucide, à plus d'une demi-case au-dessus du corps.
    const hauteurs = film([Object.freeze({ ...vivant, dead: true })], 1000, 7000).flatMap((i) => i.traits
      .filter((t) => t.op === 'image' && t.sprite && t.alpha > 0.1 && t.alpha < 0.6 && Math.abs(t.x - corps.x) < PAS * 0.2 && t.y < corps.y - PAS * 0.5).map((t) => t.y));
    assert.ok(hauteurs.length > 5, `aucune âme pour ${cause}`);
    arcane.destroy();
  }
});

test('un mort que le MJ retire aussitôt joue sa mort jusqu’au bout, puis se défait', () => {
  const vivant = pion('gob', 3, 1);
  const mort = Object.freeze({ ...vivant, dead: true });
  const chez = milieu(3, 1);
  const portraits = (/** @type {{ traits: Trait[] }} */ i) => sprites(i).filter((t) => Math.abs(t.x - chez.x) < PAS * 0.2);
  // Retiré une demi-seconde après la mort, ou dans la même salve de messages, sans image entre les deux.
  for (const [nom, vuMort] of /** @type {[string, boolean][]} */ ([['après', true], ['même salve', false]])) {
    const { arcane, image, film } = banc();
    image([vivant], 1000);
    arcane.playFx({ kind: 'death', cause: 'blood' }, { tokenId: 'gob', levelId: 'l', now: 1000 });
    if (vuMort) film([mort], 1000, 1500);
    const images = film([], vuMort ? 1520 : 1000, 16_000);
    const a = (/** @type {number} */ now) => /** @type {any} */ (images.find((i) => i.now === now));
    assert.equal(portraits(a(5200)).length, 1, `${nom} : le corps est entier pendant la mort`);
    assert.ok(images.some((i) => i.now > 5000 && sprites(i).length > 20), `${nom} : puis il se défait en tuiles`);
    const fin = images[images.length - 1];
    assert.equal(fin.animationActive, false, nom);
    assert.equal(sprites(fin).length, 0, nom);
    arcane.destroy();
  }
});

test('un mort retiré ne s’attarde ni hors de vue, ni s’il est caché, ni si sa mort est finie', () => {
  const vivant = pion('gob', 3, 1);
  const mort = Object.freeze({ ...vivant, dead: true });
  const tuer = () => {
    const b = banc();
    b.image([vivant], 1000);
    b.arcane.playFx({ kind: 'death', cause: 'blood' }, { tokenId: 'gob', levelId: 'l', now: 1000 });
    b.film([mort], 1000, 1500);
    return b;
  };
  const noir = tuer();
  for (const { traits } of noir.film([], 1520, 6000, { masque: masque(6, 11) })) assert.deepEqual(traits, []);
  const cache = tuer();
  assert.ok(sprites(cache.film([Object.freeze({ ...mort, hidden: true })], 1520, 2520)[50]).length > 20, 'caché par le MJ : se défait tout de suite');
  const fini = tuer();
  fini.film([mort], 1520, 12_000);
  assert.ok(sprites(fini.film([], 12_020, 13_020)[50]).length > 20, 'mort finie : se défait tout de suite');
  for (const b of [noir, cache, fini]) b.arcane.destroy();
});

test('reprise du réseau, retour sur un étage, toit : l’image suivante sert de référence', () => {
  const avant = [pion('gob', 3, 1)];
  const apres = [pion('gob', 6, 1, { markers: ['ablaze'] }), pion('orc', 2, 1)];
  const reprise = banc();
  reprise.image(avant, 1000);
  reprise.arcane.reset();
  assert.equal(reprise.image(apres, 1020).animationActive, false);

  const etage = banc();
  etage.image(avant, 1000);
  etage.arcane.beginFrame({ now: 1010, zoom: 1, resolution: 1 }); // une image où cet étage n'est pas montré
  etage.arcane.beginFrame({ now: 1015, zoom: 1, resolution: 1 });
  assert.equal(etage.image(apres, 1020).animationActive, false);
});

test('les PV d’un PNJ ne se devinent pas ; ceux d’un PJ se voient remonter', () => {
  for (const [kind, attendu] of /** @type {[string, boolean][]} */ ([['pc', true], ['npc', false]])) {
    const { image, film, arcane } = banc();
    image([pion('x', 3, 1, { kind, hp: { current: 2, max: 12 } })], 1000);
    const images = film([pion('x', 3, 1, { kind, hp: { current: 8, max: 12 } })], 1020, 1600);
    assert.equal(images.some((i) => i.textes.includes('+6')), attendu, kind);
    assert.equal(images.some((i) => i.animationActive), attendu, kind);
    arcane.destroy();
  }
});

test('mouvement réduit : ni bond, ni particule, ni secousse ; le chiffre reste', () => {
  const { arcane, image, film } = banc();
  const o = { reduit: true };
  const pj = pion('pj', 1, 1, { kind: 'pc' });
  const gob = pion('gob', 4, 1);
  image([pj, gob], 1000, o);
  const enRoute = marche(pj, [[1, 1], [2, 1], [3, 1]], 1000);
  const route = film([enRoute, gob], 1000, 1700, o);
  const hauteurs = new Set(route.map((i) => Math.round(sprites(i)[0].y)));
  assert.equal(hauteurs.size, 1, 'il glisse');
  image([enRoute, gob], 3000, o);
  const repos = image([enRoute, gob], 3020, o);
  arcane.playAttack({ from: { a: 3, b: 1 }, to: { a: 4, b: 1 }, levelId: 'l', outcome: 'critical', damage: 9 }, { now: 3020 });
  const coup = film([enRoute, gob], 3040, 4000, o);
  assert.ok(coup.some((i) => i.textes.includes('9')));
  for (const i of coup) assert.deepEqual(i.traits.filter((t) => t.text !== '9'), repos.traits);
  arcane.destroy();
});

test('un état entre en scène puis se fige ; un état sans marque garde son seul badge', () => {
  const { image, film } = banc();
  image([pion('gob', 3, 1)], 1000);
  const sonne = [pion('gob', 3, 1, { markers: ['stunned'] })];
  const images = film(sonne, 1020, 5000);
  assert.ok(images[5].animationActive);
  const fin = images[images.length - 1];
  assert.equal(fin.animationActive, false);
  const tous = ['prone', 'unconscious', 'deafened', 'bleeding', 'surprised', 'ablaze', 'poisoned', 'fatigued', 'tainted', 'terror', 'frenzy'];
  const charge = [pion('gob', 3, 1, { markers: tous })];
  const poses = film(charge, 5020, 9000);
  assert.deepEqual(poses[poses.length - 1].traits, image(charge, 30_000).traits, 'les marques posées ne lisent plus le temps');
  const nu = banc().image([pion('gob', 3, 1)], 1000).traits.length;
  assert.ok(fin.traits.length > nu, 'les étoiles restent');
  assert.equal(banc().image([pion('gob', 3, 1, { markers: ['etat-inconnu'] })], 1000).traits.length, nu);
});

test('un pincement étire les pions déjà peints et ne les repeint qu’une fois fini', () => {
  const { image, toiles, arcane } = banc();
  const pions = [pion('a', 2, 1), pion('b', 4, 1)];
  image(pions, 1000);
  image(pions, 1500);
  const avant = toiles.length;
  for (let i = 1; i <= 30; i++) image(pions, 1500 + i * 16, { zoom: 1 + i / 30 });
  assert.equal(toiles.length, avant, 'aucun repeint pendant le geste');
  image(pions, 2300, { zoom: 2 });
  assert.equal(toiles.length, avant + 2, 'un repeint par pion après');
  arcane.destroy();
});

test('une porte s’ouvre à l’écran seulement si la table en voyait un côté', () => {
  const porte = (/** @type {string} */ state) => createLevel({ ...NIVEAU, portals: [/** @type {any} */ ({ id: 'p', a: { cellX: 6, cellY: 1 }, b: { cellX: 6, cellY: 2 }, state, freestanding: false })] });
  for (const [vue, attendu] of /** @type {[any, boolean][]} */ ([[masque(0, 5), true], [masque(0, 2), false]])) {
    const { image } = banc();
    image([], 1000, { niveau: porte('closed'), masque: vue });
    assert.equal(image([], 1020, { niveau: porte('open'), masque: vue }).animationActive, attendu);
  }
});

// ── Sorts (contrat §9.4) ───────────────────────────────────────────────────────────────────────

const DOMAINES = Object.keys(EFFETS_COMMUNS['fx.spell'].domain);
const FORMES = Object.keys(EFFETS_COMMUNS['fx.spell'].form);
/** Joue un sort de `pj` (2,1), par défaut sur `gob` (7,1), et rend le film. @param {any} plus @param {any} [options] @param {any[]} [autres] */
function sortDe(plus, options = {}, autres = []) {
  const b = banc();
  const pions = [pion('pj', 2, 1, { kind: 'pc' }), pion('gob', 7, 1), ...autres];
  b.image(pions, 1000, options);
  b.arcane.playPower({ kind: 'spell', from: { a: 2, b: 1 }, levelId: 'l', outcome: 'cast', targets: [{ cell: { a: 7, b: 1 } }], ...plus }, { now: 1000 });
  return b.film(pions, 1000, 9000, options);
}
const trait = (/** @type {any[]} */ film) => JSON.stringify(film.map((i) => i.traits));

test('chaque domaine et chaque forme ont leur dessin, et reviennent au repos', () => {
  const area = { cell: { a: 7, b: 2 }, radiusCells: 1 };
  const films = [
    ...DOMAINES.map((domain) => [domain, sortDe({ domain, form: 'missile', targets: [{ cell: { a: 7, b: 1 }, damage: 5 }] })]),
    ...FORMES.map((form) => [form, sortDe({ form, area })]),
    ['sans forme', sortDe({ area })], ['raté', sortDe({ outcome: 'failed' })], ['dissipé', sortDe({ outcome: 'dispelled' })],
    ['mineur', sortDe({ mishap: 'minor' })], ['majeur', sortDe({ mishap: 'major' })],
  ];
  for (const [nom, film] of /** @type {[string, any[]][]} */ (films)) assert.equal(film[film.length - 1].animationActive, false, nom);
  // Les couleurs échappent au relevé : Haute magie et Tzeentch partagent un dessin, au nombre de rayons près.
  const vus = new Map();
  for (const [nom, film] of films) {
    const dessin = trait(/** @type {any[]} */ (film));
    assert.equal(vus.get(dessin), undefined, `${nom} : même dessin que`);
    vus.set(dessin, nom);
  }
  assert.equal(trait(sortDe({ domain: 'Aqshy', form: 'toString' })), trait(sortDe({})), 'valeur inconnue : le rendu neutre');
});

test('un sort qui blesse porte en moins d’une seconde, un seul chiffre par cible', () => {
  for (const domain of DOMAINES) {
    const film = sortDe({ domain, form: 'missile', targets: [{ cell: { a: 7, b: 1 }, damage: 5 }] });
    const impact = film.find((i) => i.textes.includes('5'));
    assert.ok(impact && impact.now - 1000 <= 1000, `${domain} : chiffre à ${impact && impact.now - 1000} ms`);
    assert.ok(film.every((i) => i.textes.filter((t) => t === '5').length <= 1), domain);
  }
});

test('sort : rien si le lanceur ou toutes ses cibles ne sont pas vus, et rien ne trahit une cible non vue', () => {
  const repos = trait(banc().film([pion('pj', 2, 1, { kind: 'pc' }), pion('gob', 7, 1)], 1000, 9000, { masque: masque(0, 4) }));
  const area = { cell: { a: 7, b: 1 }, radiusCells: 1 };
  for (const form of [undefined, ...FORMES]) {
    assert.equal(trait(sortDe({ form, area, mishap: 'major' }, { masque: masque(0, 4) })), repos, `cible non vue, ${form}`);
    assert.equal(trait(sortDe({ form, area }, { masque: masque(5, 11) })), trait(banc().film([pion('pj', 2, 1, { kind: 'pc' }), pion('gob', 7, 1)], 1000, 9000, { masque: masque(5, 11) })), `lanceur non vu, ${form}`);
    const autres = [pion('b', 10, 2)];
    const vue = { masque: masque(0, 8) };
    const targets = [{ cell: { a: 7, b: 1 }, damage: 5 }, { cell: { a: 10, b: 2 }, damage: 4 }];
    assert.equal(trait(sortDe({ form, targets }, vue, autres)), trait(sortDe({ form, targets: targets.slice(0, 1) }, vue, autres)), `seconde cible non vue, ${form}`);
  }
});

/** Position des portraits de `id` pendant le trajet du MJ, après un sort. @param {any} op @param {any} [options] */
function trajetApres(op, options = {}) {
  const b = banc();
  const pj = pion('pj', 2, 1, { kind: 'pc' });
  b.image([pj], 1000, options);
  if (op) b.arcane.playPower({ kind: 'spell', from: { a: 2, b: 1 }, levelId: 'l', outcome: 'cast', targets: [{ cell: { a: 2, b: 1 } }], ...op }, { now: 1000 });
  b.film([pj], 1000, 4000, options);
  const parti = marche(pj, [[2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [7, 1], [8, 1]], 4000);
  const film = b.film([parti], 4000, 12000, options);
  // Les braises du départ débordent un peu de la case : on ne suit que le portrait.
  const portraits = (/** @type {any[]} */ images) => images.flatMap(sprites).filter((t) => (t.taille ?? 0) > PAS * 0.5);
  const milieux = portraits(film).filter((t) => t.x > milieu(3, 1).x && t.x < milieu(7, 1).x);
  return { milieux, film, encore: (relance = false) => {
    if (relance) {
      b.arcane.playPower({ kind: 'spell', from: { a: 8, b: 1 }, levelId: 'l', outcome: 'cast', targets: [{ cell: { a: 8, b: 1 } }], ...op }, { now: 12000 });
      b.film([parti], 12000, 13000, options);
    }
    const retour = marche(parti, [[8, 1], [7, 1], [6, 1], [5, 1], [4, 1]], 13000);
    return portraits(b.film([retour], 13000, 20000, options)).filter((t) => t.x > milieu(5, 1).x && t.x < milieu(7, 1).x);
  } };
}

test('téléportation : le trajet suivant du MJ n’est pas montré, celui d’après l’est', () => {
  assert.ok(trajetApres(null).milieux.length > 0, 'témoin : un trajet ordinaire se voit');
  const saut = trajetApres({ form: 'teleport' });
  assert.deepEqual(saut.milieux, []);
  const fin = sprites(saut.film[saut.film.length - 1]);
  assert.ok(fin.some((t) => Math.abs(t.x - milieu(8, 1).x) < PAS * 0.2), 'le pion est arrivé');
  assert.equal(saut.film[saut.film.length - 1].animationActive, false);
  assert.ok(saut.encore().length > 0, 'un seul trajet caché');
  const deux = trajetApres({ form: 'teleport' });
  assert.deepEqual(deux.encore(true), [], 'un second sort cache le trajet suivant');
});

test('invocation : le PNJ qui arrive ensuite sort du cercle, un PJ non', () => {
  const arrivee = (/** @type {string} */ kind, /** @type {any} */ op) => {
    const b = banc();
    const pj = pion('pj', 2, 1, { kind: 'pc' });
    b.image([pj], 1000);
    if (op) b.arcane.playPower({ kind: 'spell', from: { a: 2, b: 1 }, levelId: 'l', outcome: 'cast', ...op }, { now: 1000 });
    b.film([pj], 1000, 8000);
    return b.film([pj, pion('x', 7, 1, { kind })], 8020, 10000).reduce((n, i) => n + i.traits.length, 0);
  };
  assert.ok(arrivee('npc', { form: 'summon' }) > arrivee('npc', null));
  assert.equal(arrivee('pc', { form: 'summon' }), arrivee('pc', null));
  // Le suivant n'est pas un invoqué : le montrer comme tel tromperait la table.
  const suivant = (/** @type {any} */ op) => {
    const b = banc();
    const pj = pion('pj', 2, 1, { kind: 'pc' });
    b.image([pj], 1000);
    if (op) b.arcane.playPower({ kind: 'spell', from: { a: 2, b: 1 }, levelId: 'l', outcome: 'cast', ...op }, { now: 1000 });
    b.film([pj], 1000, 8000);
    b.film([pj, pion('x', 7, 1)], 8020, 16000);
    return b.film([pj, pion('x', 7, 1), pion('y', 5, 1)], 16020, 18000).reduce((n, i) => n + i.traits.length, 0);
  };
  assert.equal(suivant({ form: 'summon' }), suivant(null));
});

// ── Prières, Traits de créature, points, attaques naturelles (contrat §9.3, §9.5 à §9.7) ───────

const POUVOIRS = [
  ...['blessing', 'miracle'].map((rite) => ({ kind: 'prayer', outcome: 'granted', god: 'sigmar', rite })),
  { kind: 'prayer', outcome: 'unanswered', god: 'morr' }, { kind: 'prayer', outcome: 'unanswered', wrath: true }, { kind: 'prayer', outcome: 'granted', rite: 'blessing', wrath: true },
  ...Object.keys(EFFETS_COMMUNS['fx.trait'].trait).map((trait) => ({ kind: 'trait', trait })),
  ...Object.keys(EFFETS_COMMUNS['fx.point'].point).map((point) => ({ kind: 'point', point })),
  ...Object.keys(EFFETS_COMMUNS['fx.action'].action).map((action) => ({ kind: 'action', action, progress: { before: 1, gain: 2, total: 4 } })),
];
/** Joue un pouvoir de `pj` (2,1), par défaut vers `gob` (7,1). @param {any} op @param {any} [options] */
function pouvoirDe(op, options = {}) {
  const b = banc();
  const pions = [pion('pj', 2, 1, { kind: 'pc' }), pion('gob', 7, 1)];
  b.image(pions, 1000, options);
  if (op) b.arcane.playPower({ from: { a: 2, b: 1 }, levelId: 'l', targets: [{ cell: { a: 7, b: 1 } }], ...op }, { now: 1000 });
  return b.film(pions, 1000, 9000, options);
}

test('chaque prière, Trait, point et action a son dessin, et revient au repos', () => {
  const films = POUVOIRS.map((op) => [JSON.stringify(op), pouvoirDe(op)]);
  for (const [nom, film] of /** @type {[string, any[]][]} */ (films)) assert.equal(film[film.length - 1].animationActive, false, nom);
  assert.equal(new Set([trait(pouvoirDe(null)), ...films.map(([, film]) => trait(/** @type {any[]} */ (film)))]).size, films.length + 1, 'autant de dessins que d’effets');
  assert.equal(trait(pouvoirDe({ kind: 'point', point: 'toString' })), trait(pouvoirDe(null)), 'point inconnu : rien');
  assert.equal(trait(pouvoirDe({ kind: 'trait' })), trait(pouvoirDe(null)), 'trait absent : rien');
});

test('prière, Trait, point et action : rien si l’auteur ou toutes les cibles ne sont pas vus', () => {
  for (const op of POUVOIRS) {
    for (const masqueVu of [masque(0, 4), masque(5, 11)]) {
      assert.equal(trait(pouvoirDe(op, { masque: masqueVu })), trait(pouvoirDe(null, { masque: masqueVu })), JSON.stringify(op));
    }
  }
});

test('un pouvoir s’éteint sur une cible que la table cesse de voir', () => {
  for (const op of [{ kind: 'prayer', outcome: 'granted', rite: 'blessing' }, { kind: 'prayer', outcome: 'granted', rite: 'miracle' }, { kind: 'trait', trait: 'corrosive' }, { kind: 'point', point: 'rally' },
    { kind: 'trait', trait: 'venom' }, { kind: 'trait', trait: 'drain' }, { kind: 'action', action: 'aim' }, { kind: 'action', action: 'intimidate' },
    { kind: 'trait', trait: 'gust' }, { kind: 'trait', trait: 'mind-assault' }]) {
    const jouer = (/** @type {any} */ joue) => {
      const b = banc();
      const pions = [pion('pj', 2, 1, { kind: 'pc' }), pion('gob', 7, 1)];
      b.image(pions, 1000);
      if (joue) b.arcane.playPower({ from: { a: 2, b: 1 }, levelId: 'l', targets: [{ cell: { a: 7, b: 1 } }], ...joue }, { now: 1000 });
      const vu = b.film(pions, 1000, 1500);
      return { vu, cache: b.film(pions, 1520, 9000, { masque: masque(0, 4) }) };
    };
    // Rien ne reste dessiné sur la case perdue de vue (l'onde et l'ombre partent du lanceur, elles).
    const chez = (/** @type {any[]} */ film) => film.flatMap((i) => i.traits).filter((/** @type {any} */ t) => Math.hypot(t.x - milieu(7, 1).x, t.y - milieu(7, 1).y) < PAS * 0.6).length;
    assert.equal(chez(jouer(op).cache), chez(jouer(null).cache), JSON.stringify(op));
  }
});

test('chaque attaque naturelle a son dessin, porte à temps et revient au repos', () => {
  const NATURELLES = ['breath', 'gaze', 'web', 'vomit', 'howl', 'tentacles'];
  const jouer = (/** @type {any} */ plus) => {
    const b = banc();
    const pions = [pion('pj', 2, 1, { kind: 'pc' }), pion('gob', 5, 1)];
    b.image(pions, 1000);
    b.arcane.playAttack({ from: { a: 5, b: 1 }, to: { a: 2, b: 1 }, levelId: 'l', outcome: 'hit', damage: 7, ...plus }, { now: 1000 });
    return b.film(pions, 1000, 9000);
  };
  const films = [jouer({}), ...NATURELLES.map((weapon) => jouer({ weapon })), jouer({ weapon: 'breath', element: 'lightning' })];
  for (const film of films) {
    assert.equal(film[film.length - 1].animationActive, false);
    const impact = film.find((i) => i.textes.includes('7'));
    assert.ok(impact && impact.now - 1000 <= 1000, `chiffre à ${impact && impact.now - 1000} ms`);
  }
  assert.equal(new Set(films.map(trait)).size, films.length);
  const lignes = (/** @type {any[]} */ film) => film.reduce((n, i) => n + i.traits.filter((/** @type {any} */ t) => t.op === 'stroke').length, 0);
  assert.ok(lignes(jouer({ weapon: 'breath', element: 'lightning' })) > lignes(jouer({ weapon: 'breath', element: 'fire' })), 'la foudre a ses éclairs');
});

test('liste commune : chaque arme, geste, incident et rite a son dessin, chaque souffle et chaque dieu sa couleur', () => {
  const coup = (/** @type {any} */ plus) => trait(coupDe(plus));
  const { weapon, element, move, mishap } = EFFETS_COMMUNS['fx.attack'];
  const { god, rite } = EFFETS_COMMUNS['fx.prayer'];
  /** @type {[string, string[]][]} */
  const familles = [
    ['armes et gestes', [coup({}), ...Object.keys(weapon).map((id) => coup({ weapon: id })), ...Object.keys(move).map((id) => coup({ move: id }))]],
    ['incidents', [coup({ outcome: 'miss' }), ...Object.keys(mishap).map((id) => coup({ outcome: 'miss', mishap: id }))]],
    ['rites', Object.keys(rite).map((id) => trait(pouvoirDe({ kind: 'prayer', outcome: 'granted', god: 'sigmar', rite: id })))],
  ];
  for (const [nom, films] of familles) assert.equal(new Set(films).size, films.length, nom);
  assert.deepEqual(Object.keys(GODS).sort(), Object.keys(god).sort());
  assert.deepEqual(Object.keys(BREATHS).sort(), Object.keys(element).sort());
});

test('lot 3 : chaque phénomène, péril, défense et la Poussée ont leur dessin, et reviennent au repos', () => {
  const { phenomenon, peril } = EFFETS_COMMUNS['fx.spell'];
  const films = [
    ...Object.keys(phenomenon).map((id) => [id, sortDe({ phenomenon: id, targets: undefined })]),
    ...Object.keys(peril).map((id) => [id, sortDe({ peril: id, targets: undefined })]),
    ['poussée', sortDe({ domain: 'psychic', push: true })], ['sans poussée', sortDe({ domain: 'psychic' })], ['nié', sortDe({ domain: 'psychic', outcome: 'dispelled' })],
    ...[undefined, ...Object.keys(EFFETS_COMMUNS['fx.attack'].defence)].map((defence) => [`défense ${defence}`, coupDe({ outcome: 'hit', defence, damage: undefined })]),
    ['parade', coupDe({ outcome: 'parried', damage: undefined })],
  ];
  for (const [nom, film] of /** @type {[string, any[]][]} */ (films)) assert.equal(film[film.length - 1].animationActive, false, nom);
  const vus = new Map();
  for (const [nom, film] of films) {
    const dessin = trait(/** @type {any[]} */ (film));
    assert.equal(vus.get(dessin), undefined, `${nom} : même dessin que`);
    vus.set(dessin, nom);
  }
  const mots = (/** @type {any[]} */ film) => [...new Set(film.flatMap((i) => i.textes))];
  assert.deepEqual(mots(sortDe({ domain: 'telepathy', outcome: 'dispelled' })), ['Nié']);
  assert.deepEqual(mots(coupDe({ outcome: 'hit', defence: 'field', damage: undefined })), ['0'], 'le champ arrête tout');
  assert.ok(mots(coupDe({ outcome: 'hit', defence: 'field-overload', damage: 3 })).includes('3'), 'un champ qui n’arrête pas tout laisse passer les dégâts');
});

test('phénomène et péril : le pion que la table ne voit pas ne change rien à l’image', () => {
  const vue = { masque: masque(0, 4) };
  for (const [champ, ids] of Object.entries({ phenomenon: Object.keys(EFFETS_COMMUNS['fx.spell'].phenomenon), peril: Object.keys(EFFETS_COMMUNS['fx.spell'].peril) })) {
    for (const id of ids) {
      const jouer = (/** @type {any[]} */ autres) => trait(sortDe({ [champ]: id, targets: undefined }, vue, autres));
      assert.equal(jouer([pion('b', 5, 2)]), jouer([]), id);
    }
  }
  // Témoin : un pion vu, lui, réagit.
  assert.notEqual(trait(sortDe({ phenomenon: 'echoes', targets: undefined }, vue, [pion('b', 3, 2)])), trait(sortDe({ phenomenon: 'echoes', targets: undefined }, vue)));
});

test('arc électrique : l’éclair saute sur le voisin touché, jamais sur un pion non vu', () => {
  const jouer = (/** @type {string|undefined} */ weapon, /** @type {any} */ vue) => {
    const b = banc();
    const pions = [pion('pj', 2, 1, { kind: 'pc' }), pion('gob', 5, 1), pion('c', 7, 2)];
    b.image(pions, 1000, vue);
    b.arcane.playAttack({ from: { a: 2, b: 1 }, to: { a: 5, b: 1 }, levelId: 'l', outcome: 'hit', damage: 7, weapon, others: [{ cell: { a: 7, b: 2 }, damage: 4 }] }, { now: 1000 });
    return b.film(pions, 1000, 6000, vue);
  };
  const chez = (/** @type {any[]} */ film) => film.flatMap((i) => i.traits).filter((/** @type {any} */ t) => t.op === 'stroke' && Math.hypot(t.x - milieu(7, 2).x, t.y - milieu(7, 2).y) < PAS * 0.8).length;
  assert.ok(chez(jouer('arc', {})) > chez(jouer('slugs', {})) + 5);
  assert.equal(chez(jouer('arc', { masque: masque(0, 5) })), 0);
});

test('Mourant : pas de « z », le pion garde une marque au repos ; Neutralisé et Surchargé aussi', () => {
  const nu = banc().image([pion('gob', 3, 1)], 1000).traits.length;
  for (const id of ['dying', 'incapacitated', 'overloaded']) {
    const b = banc();
    b.image([pion('gob', 3, 1)], 1000);
    const film = b.film([pion('gob', 3, 1, { markers: [id] })], 1020, 8000);
    const fin = film[film.length - 1];
    assert.equal(fin.animationActive, false, id);
    assert.ok(fin.traits.length > nu, id);
    assert.ok(film.every((i) => !i.textes.includes('z')), id);
  }
});

/** Le portrait d'un pion image par image, cherché de son côté de la table : `gauche` l'auteur, sinon la cible. @param {any[]} film @param {boolean} gauche */
const portraits = (film, gauche) => film.map((i) => i.traits.find((/** @type {any} */ t) => t.sprite && t.alpha > 0.9 && (t.x < milieu(4, 1).x) === gauche));

test('recharge : une case par DR demandé, celles du Test tombent, prête elle s’illumine, ratée elle ne bouge pas', () => {
  const jauge = (/** @type {any} */ progress) => pouvoirDe({ kind: 'action', action: 'reload', targets: undefined, progress });
  // Les cases pleines sont peintes au-dessus des cases vides : on compte les remplissages posés sur la jauge.
  const pleins = (/** @type {any[]} */ film, /** @type {number} */ ms) => film.find((i) => i.now >= 1000 + ms).traits.filter((/** @type {any} */ t) => t.op === 'fill').length;
  const avant = pleins(jauge({ before: 2, gain: 0, total: 4 }), 600);
  assert.equal(avant, 1 + 4 + 2, 'cadre, quatre cases, deux pleines');
  assert.equal(pleins(jauge({ before: 2, gain: 0, total: 4 }), 3000), avant, 'raté : rien de plus');
  assert.equal(pleins(jauge({ before: 2, gain: 1, total: 4 }), 3000), avant + 1);
  assert.equal(pleins(jauge({ before: 3, gain: 2, total: 9 }), 3000), 1 + 9 + 5);
  const cercles = (/** @type {any} */ progress) => jauge(progress).flatMap((i) => i.traits).filter((/** @type {any} */ t) => t.op === 'stroke').length;
  assert.ok(cercles({ before: 3, gain: 1, total: 4 }) > cercles({ before: 2, gain: 1, total: 4 }), 'prête : l’onde de fin');
  assert.notEqual(trait(jauge(undefined)), trait(pouvoirDe(null)), 'sans jauge : les cartouches se rangent');
  const enorme = jauge({ before: 0, gain: 1, total: 1e9 });
  assert.ok(Math.max(...enorme.map((i) => i.traits.length)) < 80 && !enorme[enorme.length - 1].animationActive, 'un total absurde reste borné');
});

test('recharge en mouvement réduit : le compte s’écrit au lieu de s’animer', () => {
  const film = pouvoirDe({ kind: 'action', action: 'reload', targets: undefined, progress: { before: 2, gain: 1, total: 4 } }, { reduit: true });
  assert.deepEqual([...new Set(film.flatMap((i) => i.textes))], ['3/4']);
});

test('pavois : planté du côté qu’il protège', () => {
  const ou = (/** @type {string} */ facing) => {
    const bouclier = /** @type {any} */ (pouvoirDe({ kind: 'action', action: 'pavise', facing, targets: undefined }).find((i) => i.now >= 2500)?.traits.filter((/** @type {any} */ t) => t.op === 'fill').at(-1));
    return [Math.sign(Math.round((bouclier.x - milieu(2, 1).x) / PAS * 2)), Math.sign(Math.round((bouclier.y - milieu(2, 1).y) / PAS * 2))];
  };
  assert.deepEqual(['north', 'south', 'east', 'west'].map(ou), [[0, -1], [0, 1], [1, 0], [-1, 0]]);
});

test('actions, cornes et engloutissement : le pion bouge sur place et revient exactement à sa case', () => {
  /** @type {[string, any[], boolean][]} */
  const cas = [...['cover', 'guard', 'disengage', 'flee', 'intimidate'].map((action) => /** @type {[string, any[], boolean]} */ ([action, pouvoirDe({ kind: 'action', action }), true])),
    ['intimidate, la cible', pouvoirDe({ kind: 'action', action: 'intimidate' }), false],
    ...['horns', 'engulf', 'tail'].map((weapon) => /** @type {[string, any[], boolean]} */ ([weapon, coupDe({ weapon }), false]))];
  for (const [nom, film, gauche] of cas) {
    const suite = portraits(film, gauche).filter(Boolean);
    const repos = suite[0];
    // L'échelle d'une pose passe par la matrice du faux contexte : la place suffit à dire que le pion réagit.
    assert.ok(suite.some((t) => Math.hypot(t.x - repos.x, t.y - repos.y) > PAS * (gauche ? 0.02 : 0.1)), `${nom} : le pion réagit, au-delà de la secousse de l’écran`);
    const fin = suite[suite.length - 1];
    assert.deepEqual([fin?.x, fin?.y, fin?.taille], [repos.x, repos.y, repos.taille], `${nom} : rendu à sa case`);
  }
  assert.ok(portraits(coupDe({ weapon: 'engulf' }), false).some((t) => !t), 'la cible engloutie passe chez la créature');
});

test('chaque pose d’arme et d’action part du repos et y revient', () => {
  const repos = () => ({ dx: 0, dy: 0, lift: 0, rotation: 0, scaleX: 1, scaleY: 1, scale: 1, flash: 0, walk: 0, headingX: 0, halo: 1, grounded: false, alpha: 1 });
  const pose = (/** @type {any} */ kind, /** @type {number} */ k) => { const p = repos(); armPose(p, kind, { k, ux: 1, uy: 0, force: 3 }, 1); return p; };
  const ecart = (/** @type {any} */ p) => Math.max(...Object.entries(repos()).filter(([, v]) => typeof v === 'number').map(([c, v]) => Math.abs(p[c] - Number(v))));
  for (const kind of ['tossed', 'swallowed', 'crouch', 'sway', 'loom', 'cower', 'crushed', 'levitate', 'warped', 'shiver', 'sink', 'swell']) {
    assert.ok(ecart(pose(kind, 0)) < 1e-9 && ecart(pose(kind, 1)) < 1e-9, kind);
    assert.ok(ecart(pose(kind, 0.4)) > 0.02, `${kind} : il se voit`);
  }
});

test('engins de siège : l’explosion et les fissures tombent à côté quand le coup manque', () => {
  for (const weapon of ['cannon', 'catapult', 'ballista']) {
    const apres = /** @type {any} */ (coupDe({ weapon, outcome: 'miss' }).find((i) => i.now >= 2600));
    const traces = apres.traits.filter((/** @type {any} */ t) => t.op === 'stroke' && t.x > milieu(5, 1).x);
    assert.ok(traces.length > 0, weapon);
    assert.ok(traces.every((/** @type {any} */ t) => t.y > milieu(7, 1).y + PAS * 0.2), `${weapon} : ${traces.map((/** @type {any} */ t) => (t.y - milieu(7, 1).y) / PAS)}`);
  }
});

test('scission : le corps se déchire même si la liaison retire le pion dans la foulée ; démon renvoyé : une mort à part', () => {
  const suite = (/** @type {boolean} */ joue) => {
    const b = banc();
    b.image([pion('gob', 5, 1), pion('pj', 2, 1, { kind: 'pc' })], 1000);
    if (joue) b.arcane.playPower({ kind: 'trait', trait: 'split', from: { a: 5, b: 1 }, levelId: 'l' }, { now: 1000 });
    return trait(b.film([pion('pj', 2, 1, { kind: 'pc' })], 1000, 6000));
  };
  assert.ok(suite(true) !== suite(false), 'le corps se déchire');
  const mort = (/** @type {import('../js/render/layers/fx.js').DeathCause} */ cause) => {
    const b = banc();
    b.image([pion('gob', 5, 1)], 1000);
    b.arcane.playFx({ kind: 'death', cause }, { tokenId: 'gob', levelId: 'l', now: 1000 });
    const film = b.film([pion('gob', 5, 1, { dead: true })], 1000, 9000);
    return { film: trait(film), faille: film.some((i) => i.traits.some((/** @type {any} */ t) => t.op === 'stroke')) };
  };
  assert.deepEqual([mort('banished').faille, mort('poison').faille], [true, false], 'la faille s’ouvre');
  for (const cause of /** @type {const} */ (['blood', 'magic'])) assert.ok(mort('banished').film !== mort(cause).film, cause);
});

test('coup annulé par le MJ : la tache quitte la table, et les PV rendus ne passent pas pour un soin', () => {
  const plein = pion('pj', 5, 1, { kind: 'pc', hp: { current: 12, max: 12 } });
  const blesse = pion('pj', 5, 1, { kind: 'pc', hp: { current: 3, max: 12 } });
  const suite = (/** @type {boolean} */ annule) => {
    const b = banc();
    const propre = b.image([plein], 1000).traits.length;
    b.arcane.playFx({ kind: 'wound', hpLost: 9, maxHp: 12 }, { tokenId: 'pj', levelId: 'l', now: 1000 });
    b.film([blesse], 1000, 9000);
    const tache = b.image([blesse], 9020).traits.length;
    if (annule) b.arcane.undoFx({ tokenId: 'pj', of: 'wound', hpLost: 9 });
    const film = b.film([plein], 9040, 16_000);
    return { propre, tache, fin: film[film.length - 1].traits.length, soin: film.some((i) => i.textes.includes('+9')) };
  };
  const annule = suite(true);
  assert.ok(annule.tache > annule.propre, 'le coup a laissé une tache');
  assert.equal(annule.fin, annule.propre, 'la table est comme avant le coup');
  assert.equal(annule.soin, false);
  const soigne = suite(false);
  assert.ok(soigne.fin > soigne.propre, 'un vrai soin laisse la tache');
  assert.equal(soigne.soin, true);
});

// ── Lot 4 : L'Ombre du Seigneur Démon ──────────────────────────────────────────────────────────

const TRADITIONS_OMBRE = Object.keys(TRADITIONS);
/** Ce qui se dessine autour d'une case, corps du pion compris. @param {any[]} film @param {number} a @param {number} b */
const autour = (film, a, b) => film.map((i) => i.traits.filter((/** @type {any} */ t) => Math.hypot(t.x - milieu(a, b).x, t.y - milieu(a, b).y) < PAS * 1.2)
  .map((/** @type {any} */ t) => [t.op, Math.round(t.x), Math.round(t.y), Math.round(t.alpha * 100)]));

test('lot 4 : chaque tradition a son dessin sans forme, sur sa cible comme sur le lanceur seul', () => {
  for (const targets of [[{ cell: { a: 7, b: 1 } }], undefined]) {
    const vus = new Map([[trait(sortDe({ targets })), 'sans tradition']]);
    for (const domain of TRADITIONS_OMBRE) {
      const film = sortDe({ domain, targets });
      assert.equal(film[film.length - 1].animationActive, false, domain);
      assert.equal(vus.get(trait(film)), undefined, domain);
      vus.set(trait(film), domain);
    }
  }
});

test('lot 4 : illusion, invocation, téléportation et convocation ne font pas réagir la cible ; les autres, si', () => {
  const calme = JSON.stringify(autour(banc().film([pion('pj', 2, 1, { kind: 'pc' }), pion('gob', 9, 1)], 1000, 9000), 9, 1));
  const chez = (/** @type {string} */ domain) => {
    const b = banc();
    const pions = [pion('pj', 2, 1, { kind: 'pc' }), pion('gob', 9, 1)];
    b.image(pions, 1000);
    b.arcane.playPower({ kind: 'spell', from: { a: 2, b: 1 }, levelId: 'l', outcome: 'cast', domain, targets: [{ cell: { a: 9, b: 1 } }] }, { now: 1000 });
    return JSON.stringify(autour(b.film(pions, 1000, 9000), 9, 1));
  };
  for (const domain of TRADITIONS_OMBRE) assert.equal(chez(domain) === calme, TRADITIONS[domain].self === true, domain);
  assert.deepEqual(TRADITIONS_OMBRE.filter((id) => TRADITIONS[id].self), ['illusion', 'conjuration', 'teleportation', 'convocation']);
  const pions = [pion('b', 10, 2)];
  for (const domain of ['illusion', 'conjuration', 'teleportation', 'convocation']) {
    const targets = [{ cell: { a: 7, b: 1 } }, { cell: { a: 10, b: 2 } }];
    assert.equal(trait(sortDe({ domain, targets }, undefined, pions)), trait(sortDe({ domain, targets: undefined }, undefined, pions)), `${domain} : un seul dessin, quel que soit le nombre de cibles`);
  }
});

test('lot 4 : une cible que la table ne voit pas ne laisse aucune trace d’une tradition', () => {
  const vue = { masque: masque(0, 8) };
  const targets = [{ cell: { a: 7, b: 1 } }, { cell: { a: 10, b: 2 } }];
  for (const domain of TRADITIONS_OMBRE) {
    assert.equal(trait(sortDe({ domain, targets }, vue, [pion('b', 10, 2)])), trait(sortDe({ domain, targets: targets.slice(0, 1) }, vue, [pion('b', 10, 2)])), domain);
  }
});

test('lot 4 : chaque affliction de L’Ombre laisse sa marque, différente des autres, et se fige', () => {
  const nu = banc().image([pion('gob', 3, 1)], 1000).traits;
  const marques = new Set();
  for (const id of ['weakened', 'charmed', 'compelled', 'diseased', 'slowed', 'dazed', 'defenseless']) {
    const b = banc();
    b.image([pion('gob', 3, 1)], 1000);
    const pose = [pion('gob', 3, 1, { markers: [id] })];
    const film = b.film(pose, 1020, 7000);
    const fin = film[film.length - 1];
    assert.ok(film[5].animationActive && !fin.animationActive, id);
    assert.ok(fin.traits.length > nu.length, id);
    assert.deepEqual(fin.traits, b.image(pose, 60_000).traits, `${id} : plus rien ne bouge`);
    marques.add(JSON.stringify(fin.traits));
  }
  assert.equal(marques.size, 7);
});

test('lot 4 : l’abri arrête le tir manqué devant la cible ; sans abri, la flèche passe à côté d’elle', () => {
  const passe = (/** @type {any} */ plus) => coupDe({ weapon: 'arrow', outcome: 'miss', damage: undefined, ...plus }).slice(0, 60)
    .flatMap((i) => i.traits).filter((/** @type {any} */ t) => !t.sprite && t.op !== 'text' && Math.hypot(t.x - milieu(7, 1).x, t.y - milieu(7, 1).y - PAS * 0.55) < PAS * 0.25).length;
  assert.ok(passe({}) > 0, 'elle passe');
  assert.equal(passe({ defence: 'cover' }), 0, 'arrêtée au muret');
  assert.ok(coupDe({ weapon: 'arrow', defence: 'cover' }).some((i) => i.textes.includes('5')), 'un tir qui porte garde ses dégâts');
});

test('lot 4 : un coup de mêlée porte son élément, une morsure aussi ; un tir non', () => {
  for (const weapon of [undefined, 'bite', 'tail']) {
    const films = [undefined, 'fire', 'poison', 'corrosion'].map((element) => trait(coupDe({ weapon, element })));
    assert.ok(new Set(films).size >= 3, String(weapon));
  }
  assert.equal(trait(coupDe({ weapon: 'arrow', element: 'fire' })), trait(coupDe({ weapon: 'arrow' })));
  assert.equal(trait(coupDe({ outcome: 'miss', element: 'fire' })), trait(coupDe({ outcome: 'miss' })), 'un coup manqué ne brûle pas');
});

test('lot 4 : la mort explosive éclate en boule de feu', () => {
  const mort = (/** @type {any} */ cause) => {
    const b = banc();
    b.image([pion('gob', 3, 1)], 1000);
    b.arcane.playFx({ kind: 'death', cause }, { tokenId: 'gob', levelId: 'l', now: 1000 });
    return b.film([Object.freeze({ ...pion('gob', 3, 1), dead: true })], 1000, 9000);
  };
  const flammes = (/** @type {any[]} */ film) => Math.max(...film.map((i) => i.traits.filter((/** @type {any} */ t) => t.op === 'image' && t.alpha > 0 && Math.hypot(t.x - milieu(3, 1).x, t.y - milieu(3, 1).y) > PAS * 0.45).length));
  assert.ok(flammes(mort('explosion')) > flammes(mort('blood')) + 10);
});

test('lot 4 : Pas du Vide et invisibilité rendent le pion entier à sa case', () => {
  for (const op of ['void-step', 'unseen', 'intangible', 'manifest', 'swallow'].map((t) => ({ kind: 'trait', trait: t }))) {
    const film = pouvoirDe(op);
    const corps = (/** @type {any} */ i) => i.traits.filter((/** @type {any} */ t) => t.sprite && t.alpha > 0.9).map((/** @type {any} */ t) => Math.round(t.x));
    assert.deepEqual(corps(film[film.length - 1]).sort(), [Math.round(milieu(2, 1).x), Math.round(milieu(7, 1).x)].sort(), op.trait);
    assert.ok(film.some((i) => corps(i).length < 2), `${op.trait} : il s’efface un instant`);
  }
});

// ── Lot 5 : L'Appel de Cthulhu ─────────────────────────────────────────────────────────────────

test('lot 5 : empalement et blessure grave s’ajoutent au coup qui blesse, et à lui seul', () => {
  const base = { outcome: 'hit', damage: 9 };
  const films = [coupDe(base), coupDe({ ...base, impale: true }), coupDe({ ...base, grave: true }), coupDe({ ...base, impale: true, grave: true })];
  assert.equal(new Set(films.map(trait)).size, 4);
  for (const film of films) assert.equal(film[film.length - 1].animationActive, false);
  for (const plus of [{ outcome: 'miss', damage: undefined }, { outcome: 'dodged', damage: undefined }, { outcome: 'hit', damage: 0 }]) {
    assert.equal(trait(coupDe({ ...plus, impale: true, grave: true })), trait(coupDe(plus)), JSON.stringify(plus));
  }
  // Une balle ne laisse pas de lame dans le corps : l'empalement d'un tir trace moins que celui d'une lame.
  const ajout = (/** @type {any} */ plus) => coupDe({ ...base, ...plus, impale: true }).flatMap((i) => i.traits).length - coupDe({ ...base, ...plus }).flatMap((i) => i.traits).length;
  assert.ok(ajout({}) > ajout({ weapon: 'slugs' }) + 100 && ajout({ weapon: 'slugs' }) > 0);
});

test('lot 5 : l’arme de Yith fond après un tir qui porte ; seule, elle fond sans rien tirer', () => {
  const seule = coupDe({ weapon: 'yith', outcome: 'miss', damage: undefined, mishap: 'melt' });
  assert.ok(seule.every((i) => !i.textes.includes('Manqué')), 'aucun coup manqué');
  const chezLaCible = (/** @type {any[]} */ film) => film.flatMap((i) => i.traits).filter((/** @type {any} */ t) => !t.sprite && Math.hypot(t.x - milieu(7, 1).x, t.y - milieu(7, 1).y) < PAS).length;
  const calme = chezLaCible(coupDe({ weapon: 'yith', outcome: 'miss', damage: undefined, mishap: 'jam' }));
  assert.equal(chezLaCible(seule), calme, 'rien n’atteint la cible');
  const apres = coupDe({ weapon: 'yith', mishap: 'melt' });
  assert.ok(chezLaCible(apres) > calme && apres.some((i) => i.textes.includes('5')), 'le tir se joue');
  assert.notEqual(trait(apres), trait(coupDe({ weapon: 'yith' })), 'puis l’arme fond');
  assert.notEqual(trait(coupDe({ weapon: 'yith' })), trait(coupDe({ weapon: 'arc' })));
});

test('lot 5 : la magie du Mythe a son dessin, et le garde sur une cible non vue sans la trahir', () => {
  const vue = { masque: masque(0, 8) };
  const targets = [{ cell: { a: 7, b: 1 } }, { cell: { a: 10, b: 2 } }];
  assert.equal(trait(sortDe({ domain: 'mythos', targets }, vue, [pion('b', 10, 2)])), trait(sortDe({ domain: 'mythos', targets: targets.slice(0, 1) }, vue, [pion('b', 10, 2)])));
  for (const op of [{ targets: undefined }, { outcome: 'failed' }, { form: 'summon', targets: undefined }]) {
    const film = sortDe({ domain: 'mythos', ...op });
    assert.equal(film[film.length - 1].animationActive, false);
    assert.notEqual(trait(film), trait(sortDe({ domain: 'mythos' })), JSON.stringify(op));
  }
});

test('lot 5 : la Santé mentale perdue monte en degrés, sans jamais écrire de chiffre', () => {
  const degres = ['sanity', 'sanity-major', 'insanity-temporary', 'insanity-indefinite', 'insanity-permanent'].map((point) => pouvoirDe({ kind: 'point', point, targets: undefined }));
  const poids = degres.map((film) => film.reduce((n, i) => n + i.traits.length, 0));
  assert.deepEqual([...poids].sort((a, b) => a - b), poids, `du frisson à la folie permanente : ${poids}`);
  for (const film of degres) assert.ok(film.every((i) => !i.textes.length));
});

test('lot 5 : bourrasque, métamorphose et assaut mental remuent le bon pion, puis le rendent à sa case', () => {
  /** @type {[string, boolean][]} */
  const cas = [['gust', false], ['shapeshift', true], ['mind-assault', false]];
  for (const [nom, gauche] of cas) {
    const film = pouvoirDe({ kind: 'trait', trait: nom });
    const suite = portraits(film, gauche).filter(Boolean);
    // Avant la bête qui surgit et sa secousse d'écran.
    const debut = portraits(film.filter((i) => i.now < 3000), gauche).filter(Boolean);
    assert.ok(debut.some((t) => Math.abs(t.x - suite[0].x) > PAS * 0.015), `${nom} : le pion réagit`);
    const fin = suite[suite.length - 1];
    assert.deepEqual([fin?.x, fin?.y, fin?.taille], [suite[0].x, suite[0].y, suite[0].taille], nom);
  }
  const loin = { masque: masque(0, 8) };
  for (const [trait_] of cas) {
    const jouer = (/** @type {any[]} */ targets) => {
      const b = banc();
      const pions = [pion('pj', 2, 1, { kind: 'pc' }), pion('gob', 7, 1), pion('b', 10, 2)];
      b.image(pions, 1000, loin);
      b.arcane.playPower({ kind: 'trait', trait: trait_, from: { a: 2, b: 1 }, levelId: 'l', targets }, { now: 1000 });
      return trait(b.film(pions, 1000, 6000, loin));
    };
    const vu = { cell: { a: 7, b: 1 } };
    assert.equal(jouer([vu, { cell: { a: 10, b: 2 } }]), jouer([vu]), `${trait_} : la victime non vue ne laisse rien`);
  }
});
