// @ts-check
// Liaison outil MJ Warhammer, étape C (docs/CONTRAT-LIAISON-OUTIL-MJ.md §3, §4, §11) : champs du pion lié,
// source de vision, pas de ×2 monté pour un pion lié. Un pion ordinaire ne change pas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCampaign, createLevel, createToken, validateCampaign, isVisionSource, isLinkedToken } from '../js/core/schema.js';
import { movementRulesFor } from '../js/state/selection.js';

/**
 * @param {string} type
 * @param {any} payload
 */
const msg = (type, payload) => ({ v: 3, type, seq: 1, at: 0, from: 'outil-mj', payload });
const link = { source: /** @type {'outil-mj'} */ ('outil-mj'), ref: 'p:g1' };
const level = createLevel({ id: 'rdc', widthCells: 12, heightCells: 12 });
/** @param {any} token */
const errorsOf = (token) => validateCampaign(createCampaign({ levels: [level], tokens: [token] }));
/** @param {object} patch */
const linked = (patch = {}) => ({ ...createToken({ id: 'g1', levelId: 'rdc', cell: { a: 2, b: 2 } }), link, ...patch });

test('un pion lié complet se valide ; un pion ordinaire aussi, sans aucun champ de liaison', () => {
  assert.deepEqual(errorsOf(linked({ runCells: 8, bondCells: 16, visionSource: false, markerLevels: { stunned: 3 }, dead: true, deathCause: 'fire', camp: 'ennemi' })), []);
  const ordinaire = createToken({ id: 'o', levelId: 'rdc', cell: { a: 1, b: 1 } });
  assert.deepEqual(errorsOf(ordinaire), []);
  assert.equal(isLinkedToken(ordinaire), false);
  assert.equal(isLinkedToken(linked()), true);
});

test('les champs de liaison mal formés sont refusés', () => {
  for (const patch of [
    { link: { source: 'autre', ref: 'x' } }, { link: { source: 'outil-mj', ref: '' } }, { runCells: -1 }, { runCells: 2.5 }, { bondCells: -1 }, { bondCells: 2.5 }, { bondCells: '16' },
    { visionSource: 'oui' }, { markerLevels: { stunned: 1 } }, { markerLevels: { inconnu: 2 } }, { dead: 1 },
    { deathCause: 'chute' }, { camp: 'pirate' }
  ]) assert.equal(errorsOf(linked(patch)).length, 1, JSON.stringify(patch));
});

test('source de vision : visionSource explicite, sinon kind pc', () => {
  assert.equal(isVisionSource({ kind: 'pc' }), true);
  assert.equal(isVisionSource({ kind: 'npc' }), false);
  assert.equal(isVisionSource({ kind: 'pc', visionSource: false }), false, 'monture d’un PJ : pc sans vision');
  assert.equal(isVisionSource({ kind: 'npc', visionSource: true }), true);
});

test('monté : ×2 pour un pion ordinaire, portée de l’outil MJ telle quelle pour un pion lié', () => {
  const base = createToken({ id: 'c', levelId: 'rdc', cell: { a: 2, b: 2 }, speedCells: 7, mounted: true });
  assert.equal(movementRulesFor(base, level).budget, 14);
  assert.equal(movementRulesFor({ ...base, link }, level).budget, 7);
  assert.equal(movementRulesFor({ ...base, link, mounted: false }, level).budget, 7);
});

test('store : un pion lié accepte image et champs de liaison, un pion ordinaire les refuse sans muter', async () => {
  const { loadCampaign, updateToken, getCampaign } = await import('../js/state/store.js');
  const ordinaire = createToken({ id: 'o', levelId: 'rdc', cell: { a: 1, b: 1 } });
  loadCampaign(createCampaign({ levels: [level], tokens: [linked(), ordinaire] }));
  const image = 'data:image/webp;base64,UklGRg==';
  updateToken('g1', { imageUrl: image, runCells: 8, markerLevels: { stunned: 2 }, dead: true, deathCause: 'blood', camp: 'ennemi', visionSource: false });
  const g1 = getCampaign()?.tokens.find((t) => t.id === 'g1');
  assert.equal(g1?.imageUrl, image);
  assert.equal(g1?.deathCause, 'blood');
  for (const patch of [{ imageUrl: image }, { runCells: 8 }, { dead: true }]) {
    assert.throws(() => updateToken('o', patch), /champ non autorisé/, JSON.stringify(patch));
  }
  assert.throws(() => updateToken('g1', { link: { source: 'outil-mj', ref: 'autre' } }), /champ non autorisé/);
  assert.throws(() => updateToken('g1', { mounted: true }), /champ non autorisé/);
  assert.equal(getCampaign()?.tokens.find((t) => t.id === 'o')?.dead, undefined);
});

test('mjLink : PNJ inconnu en réserve, PJ inconnu en attente de liaison, PJ jamais retiré', async () => {
  const { planMjMessage } = await import('../js/app/mjLink.js');
  const campaign = createCampaign({ levels: [level], tokens: [] });
  const gob = { ref: 'p:g9', label: 'Gobelin 2', camp: 'ennemi', kind: 'npc', visionSource: false, imageUrl: null, sizeCells: 1, speedCells: 4, runCells: 8, visionDim: 1, hp: { current: 8, max: 8 }, health: 'unharmed', markers: [], markerLevels: {}, dead: false };
  const [add] = planMjMessage(campaign, msg('token.add', gob));
  assert.equal(add.op, 'reserveAdd');
  assert.deepEqual(add.token.link, { source: 'outil-mj', ref: 'p:g9' });
  assert.equal('imageUrl' in add.token, false, 'imageUrl nulle : rien n’est écrit');
  assert.deepEqual(planMjMessage(campaign, msg('token.state', { ...gob, ref: 'pj:c9', kind: 'pc' })).map((o) => o.op), ['awaitBinding']);
  assert.deepEqual(planMjMessage(campaign, msg('token.remove', { ref: 'pj:c9' })), []);
  assert.deepEqual(planMjMessage(campaign, { ...msg('token.add', gob), v: 1 }), [], 'autre version ignorée');
  assert.deepEqual(planMjMessage(campaign, { ...msg('token.add', gob), from: 'map' }), [], 'ses propres messages ignorés');
});

test('mjLink : pion lié trouvé → patch des seuls champs changés, bascule monté, retrait ; instantané nettoie les PNJ disparus', async () => {
  const { planMjMessage } = await import('../js/app/mjLink.js');
  const g1 = linked({ label: 'Gobelin 2', hp: { current: 8, max: 8 }, speedCells: 4 });
  const pj = { ...createToken({ id: 'u', levelId: 'rdc', cell: { a: 5, b: 5 }, kind: 'pc' }), link: { ...link, ref: 'pj:c9' } };
  const campaign = createCampaign({ levels: [level], tokens: [g1, pj] });
  const ops = planMjMessage(campaign, msg('token.state', { ref: 'p:g1', label: 'Gobelin 2', hp: { current: 3, max: 8 }, speedCells: 4, mounted: true }));
  assert.deepEqual(ops, [{ op: 'update', tokenId: 'g1', patch: { hp: { current: 3, max: 8 } } }, { op: 'mounted', tokenId: 'g1', mounted: true }]);
  // Mémoire des cases (contrat §7, révision du 24/11) : le retrait d'un pion du plateau emporte sa place.
  const place = { ref: 'p:g1', levelId: 'rdc', cell: { a: 2, b: 2 }, hidden: false };
  assert.deepEqual(planMjMessage(campaign, msg('token.remove', { ref: 'p:g1' })), [{ op: 'remove', tokenId: 'g1', where: 'board', place }]);
  const snap = planMjMessage(campaign, msg('mj.snapshot', { tokens: [{ ref: 'pj:c9', label: 'Ulrika' }] }));
  assert.deepEqual(snap, [{ op: 'update', tokenId: 'u', patch: { label: 'Ulrika' } }, { op: 'remove', tokenId: 'g1', where: 'board', place }]);
});

test('mjLink : bondCells (Bond) conservé, absent = état d’avant, invalide ignoré', async () => {
  const { planMjMessage } = await import('../js/app/mjLink.js');
  const campaign = createCampaign({ levels: [level], tokens: [linked({ speedCells: 4, runCells: 8 })] });
  const base = { ref: 'p:g1', label: linked().label, speedCells: 4, runCells: 8 };
  assert.deepEqual(planMjMessage(campaign, msg('token.state', { ...base, bondCells: 16 })), [{ op: 'update', tokenId: 'g1', patch: { bondCells: 16 } }]);
  assert.deepEqual(planMjMessage(campaign, msg('token.state', { ...base, bondCells: 0 })), [{ op: 'update', tokenId: 'g1', patch: { bondCells: 0 } }]);
  assert.deepEqual(planMjMessage(campaign, msg('token.state', base)), [], 'sans le champ : rien ne change');
  for (const bad of [-1, 2.5, '16', NaN]) assert.deepEqual(planMjMessage(campaign, msg('token.state', { ...base, bondCells: bad })), [], `invalide sur un pion sans Bond : rien ne change : ${bad}`);
  // Cavalier descendu : le pion avait un Bond, l'état suivant n'en porte pas -> il le perd (contrat §4).
  const avecBond = createCampaign({ levels: [level], tokens: [linked({ speedCells: 4, runCells: 8, bondCells: 16 })] });
  const retire = [{ op: 'update', tokenId: 'g1', patch: { bondCells: null } }];
  assert.deepEqual(planMjMessage(avecBond, msg('token.state', base)), retire, 'absent = plus de Bond');
  for (const bad of [-1, 2.5, '16', NaN]) assert.deepEqual(planMjMessage(avecBond, msg('token.state', { ...base, bondCells: bad })), retire, `invalide = plus de Bond : ${bad}`);
  assert.deepEqual(planMjMessage(avecBond, msg('token.state', { ...base, bondCells: 16 })), [], 'inchangé');
  const store = await import('../js/state/store.js');
  store.loadCampaign(avecBond);
  store.updateToken('g1', /** @type {any} */ ({ bondCells: null }));
  assert.equal(store.getCampaign()?.tokens[0].bondCells, undefined, 'le store efface le champ');
  const [add] = planMjMessage(createCampaign({ levels: [level], tokens: [] }), msg('token.add', { ...base, ref: 'p:g8', camp: 'ennemi', kind: 'npc', bondCells: 16 }));
  assert.equal(/** @type {any} */ (add).token.bondCells, 16);
});

test('store : addTokenToReserve range un pion lié hors plateau, refuse un doublon', async () => {
  const { loadCampaign, addTokenToReserve, getCampaign } = await import('../js/state/store.js');
  loadCampaign(createCampaign({ levels: [level], tokens: [] }));
  addTokenToReserve(linked({ id: 'r1' }));
  assert.deepEqual(getCampaign()?.reserve?.map((t) => t.id), ['r1']);
  assert.equal(getCampaign()?.tokens.length, 0);
  assert.throws(() => addTokenToReserve(linked({ id: 'r1' })), /déjà présent/);
  assert.throws(() => addTokenToReserve(linked({ id: 'r2', runCells: -1 })), /runCells/);
  assert.throws(() => addTokenToReserve(linked({ id: 'r3', bondCells: -1 })), /bondCells/);
  assert.deepEqual(getCampaign()?.reserve?.map((t) => t.id), ['r1'], 'refus sans mutation');
});

test('mjLink : exécution — réserve locale, plateau republié vers la tablette', async () => {
  const { planMjMessage, executeMjOperations } = await import('../js/app/mjLink.js');
  const store = await import('../js/state/store.js');
  const pose = linked({ id: 'g1' });
  store.loadCampaign(createCampaign({ levels: [level], tokens: [pose] }));
  /** @type {[string, any][]} */
  const published = [];
  let n = 0;
  const deps = { store, publish: (/** @type {string} */ type, /** @type {any} */ payload) => { published.push([type, payload]); }, createToken, newTokenId: () => `lie-${++n}`, trace: { levelId: 'rdc', cell: { a: 0, b: 0 } } };
  const run = (/** @type {string} */ type, /** @type {any} */ payload) => executeMjOperations(planMjMessage(/** @type {any} */ (store.getCampaign()), msg(type, payload)), deps);
  const gob = { ref: 'p:g9', label: 'Gobelin 3', camp: 'ennemi', kind: 'npc', visionSource: false, imageUrl: null, sizeCells: 1, speedCells: 4, runCells: 8, visionDim: 1, hp: { current: 8, max: 8 }, health: 'unharmed', markers: [], markerLevels: {}, dead: false };

  run('token.add', gob);
  assert.deepEqual(store.getCampaign()?.reserve?.map((t) => [t.id, t.label, t.link?.ref]), [['lie-1', 'Gobelin 3', 'p:g9']]);
  run('token.state', { ...gob, hp: { current: 2, max: 8 }, health: 'critical', mounted: true });
  assert.equal(store.getCampaign()?.reserve?.[0].health, 'critical');
  assert.equal(store.getCampaign()?.reserve?.[0].mounted, true);
  assert.deepEqual(published, [], 'rien ne part vers la tablette tant que le pion est en réserve');

  run('token.state', { ref: 'p:g1', hp: { current: 1, max: 20 }, dead: true, deathCause: 'fire' });
  assert.deepEqual(published, [['token.update', { tokenId: 'g1', patch: { hp: { current: 1, max: 20 }, dead: true, deathCause: 'fire' } }]]);
  run('token.remove', { ref: 'p:g1' });
  run('token.remove', { ref: 'p:g9' });
  assert.deepEqual(published.at(-1), ['token.delete', { tokenId: 'g1' }]);
  assert.equal(store.getCampaign()?.tokens.length, 0);
  assert.equal(store.getCampaign()?.reserve?.length, 0);
  assert.deepEqual(run('token.state', { ...gob, ref: 'pj:c9', label: 'Ulrika' }).awaiting, [{ ref: 'pj:c9', label: 'Ulrika' }]);
});

test('store : setTokenLink lie et délie un pion posé ; un même ref ne lie qu’un pion', async () => {
  const store = await import('../js/state/store.js');
  const { applyNetworkEvent } = await import('../js/app/networkEvents.js');
  const a = createToken({ id: 'a', levelId: 'rdc', cell: { a: 1, b: 1 }, kind: 'pc' });
  const b = createToken({ id: 'b', levelId: 'rdc', cell: { a: 3, b: 3 }, kind: 'pc' });
  store.loadCampaign(createCampaign({ levels: [level], tokens: [a, b] }));
  store.setTokenLink('a', 'pj:c9');
  assert.deepEqual(store.getCampaign()?.tokens.find((t) => t.id === 'a')?.link, { source: 'outil-mj', ref: 'pj:c9' });
  assert.throws(() => store.setTokenLink('b', 'pj:c9'), /déjà lié/);
  store.setTokenLink('a', null);
  assert.equal(store.getCampaign()?.tokens.find((t) => t.id === 'a')?.link, undefined);
  store.setTokenLink('b', 'pj:c9');
  assert.equal(store.getCampaign()?.tokens.find((t) => t.id === 'b')?.link?.ref, 'pj:c9');
  // Réseau : état absolu ; sans ref, le pion est délié ; un rejeu ne mute rien.
  /** @param {any} payload */
  const ev = (payload) => applyNetworkEvent({ type: 'token.link', payload, at: 0, by: 'gm' });
  assert.equal(ev({ tokenId: 'b' }), true);
  assert.equal(store.getCampaign()?.tokens.find((t) => t.id === 'b')?.link, undefined);
  assert.equal(ev({ tokenId: 'a', ref: 'pj:c9' }), true);
  assert.equal(ev({ tokenId: 'a', ref: 'pj:c9' }), false, 'rejeu sans mutation');
  assert.equal(ev({ tokenId: 'a', ref: 7 }), false, 'payload malformé');
});

/** Faux BroadcastChannel : garde les messages émis, l'outil MJ « parle » par `deliver`. */
class FakeChannel {
  /** @type {any[]} */ static sent = [];
  /** @type {FakeChannel|null} */ static last = null;
  /** @type {((event: { data: any }) => void)|null} */ onmessage = null;
  constructor() { FakeChannel.last = this; }
  /** @param {any} message */ postMessage(message) { FakeChannel.sent.push(message); }
  close() {}
  /** @param {any} message */ deliver(message) { this.onmessage?.({ data: message }); }
}

/**
 * @param {{ campaign: () => any }} options
 */
const openLink = async ({ campaign }) => {
  const { startMjLink } = await import('../js/app/mjLink.js');
  FakeChannel.sent = [];
  /** @type {[string, string|null][]} */ const links = [];
  /** @type {[string, any][]} */ const published = [];
  let clock = 1000;
  const link = startMjLink({
    store: /** @type {any} */ ({ getCampaign: campaign, setTokenLink: (/** @type {string} */ id, /** @type {string|null} */ ref) => links.push([id, ref]) }),
    publish: (/** @type {string} */ type, /** @type {any} */ payload) => published.push([type, payload]),
    createToken,
    activeLevelId: () => null,
    sessionId: 's1',
    Channel: /** @type {any} */ (FakeChannel),
    now: () => clock,
  });
  assert.ok(link);
  const channel = /** @type {FakeChannel} */ (FakeChannel.last);
  /** @param {string} type */
  const count = (type) => FakeChannel.sent.filter((m) => m.type === type).length;
  return { link, channel, count, links, published, advance: (/** @type {number} */ ms) => { clock += ms; } };
};

test('mjLink : écho du battement — un onglet caché répond au ping de l’outil MJ, sans boucle', async () => {
  const { link, channel, count, advance } = await openLink({ campaign: () => null });
  link.tick();
  assert.equal(count('map.ping'), 1);
  advance(1000);
  channel.deliver(msg('mj.ping', {}));
  assert.equal(count('map.ping'), 1, 'battu il y a 1 s : pas d’écho');
  advance(60_000); // minuteries ralenties : aucun tick pendant une minute
  channel.deliver(msg('mj.ping', {}));
  assert.equal(count('map.ping'), 2, 'écho au battement reçu');
  channel.deliver(msg('mj.ping', {}));
  assert.equal(count('map.ping'), 2, 'pas d’écho de l’écho');
});

test('mjLink : message reçu sans campagne → map.hello réémis dès qu’une campagne est chargée', async () => {
  /** @type {any} */
  let campaign = null;
  const { link, channel, count } = await openLink({ campaign: () => campaign });
  assert.equal(count('map.hello'), 1, 'hello d’ouverture');
  channel.deliver(msg('mj.snapshot', { tokens: [] }));
  link.tick();
  assert.equal(count('map.hello'), 1, 'toujours sans campagne : rien');
  campaign = createCampaign({ levels: [level], tokens: [] });
  link.tick();
  assert.equal(count('map.hello'), 2, 'campagne chargée : état redemandé');
  link.tick();
  assert.equal(count('map.hello'), 2, 'une seule fois');
});

test('mjLink : un simple battement sans campagne ne redemande pas l’état', async () => {
  /** @type {any} */
  let campaign = null;
  const { link, channel, count } = await openLink({ campaign: () => campaign });
  channel.deliver(msg('mj.ping', {}));
  campaign = createCampaign({ levels: [level], tokens: [] });
  link.tick();
  assert.equal(count('map.hello'), 1);
});

test('mjLink : après 21 secondes de silence, le premier battement redemande l’état et les placements une fois', async () => {
  const reserve = linked({ id: 'reserve', link: { source: 'outil-mj', ref: 'p:reserve' } });
  const campaign = { ...createCampaign({ levels: [level], tokens: [linked()] }), reserve: [reserve] };
  const { link, channel, count, advance, published } = await openLink({ campaign: () => campaign });
  const states = { tokens: [{ ref: 'p:g1' }, { ref: 'p:reserve' }] };
  channel.deliver(msg('mj.snapshot', states));
  assert.equal(count('map.placed'), 1);
  advance(21_000);
  channel.deliver(msg('mj.ping', {}));
  channel.deliver(msg('mj.ping', {}));
  assert.equal(count('map.hello'), 2);
  channel.deliver(msg('mj.snapshot', states));
  assert.equal(link.status().status, 'connected');
  const placements = FakeChannel.sent.filter((message) => message.type === 'map.placed');
  assert.deepEqual(placements.map(({ payload }) => payload.ref), ['p:g1', 'p:g1']);
  assert.equal(published.filter(([type]) => type === 'fx').length, 0);
});

test('rendu « mort » (contrat §7) : portrait désaturé et croix sur un pion lié mort, rien sur un vivant', async () => {
  const { TokensLayer } = await import('../js/render/layers/tokens.js');
  const { SquareGrid } = await import('../js/grid/SquareGrid.js');
  /** Ctx enregistreur : fusions utilisées pour peindre, segments tracés. */
  const recorder = () => {
    /** @type {string[]} */ const fills = [];
    let segments = 0;
    const ctx = /** @type {any} */ ({
      save() {}, restore() {}, beginPath() {}, closePath() {}, arc() {}, ellipse() {}, clip() {},
      fill() {}, stroke() {}, strokeRect() {}, drawImage() {}, fillText() {}, measureText: () => ({ width: 10 }),
      moveTo() {}, lineTo() { segments += 1; },
      fillRect() { fills.push(ctx.globalCompositeOperation); },
      fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, globalCompositeOperation: 'source-over',
      font: '', textAlign: 'center', textBaseline: 'middle',
    });
    return { ctx, fills, segments: () => segments };
  };
  const grid = new SquareGrid(createLevel({ id: 'rdc', pxPerCell: 100, widthCells: 6, heightCells: 6 }));
  const draw = (/** @type {object} */ patch) => {
    const rec = recorder();
    new TokensLayer().render(rec.ctx, grid, [linked(patch)], null, { activeLevelId: 'rdc' });
    return rec;
  };
  const dead = draw({ dead: true, deathCause: 'poison' });
  assert.ok(dead.fills.includes('saturation'), 'portrait désaturé');
  assert.equal(dead.ctx.globalCompositeOperation, 'source-over', 'fusion rendue au dessin suivant');
  const alive = draw({ dead: false });
  assert.ok(!alive.fills.includes('saturation'));
  assert.equal(dead.segments() - alive.segments(), 2, 'deux branches de croix');
});

test('badge d’état : niveau affiché dès 2 pour un état cumulable, rien à 1', async () => {
  const { drawStatusBadges } = await import('../js/render/statusBadges.js');
  /** @param {any} token */
  const texts = (token) => {
    /** @type {string[]} */ const out = [];
    const ctx = /** @type {any} */ ({
      save() {}, restore() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, drawImage() {},
      fillText(/** @type {string} */ text) { out.push(text); },
      fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'center', textBaseline: 'middle',
    });
    drawStatusBadges(ctx, token, { x: 0, y: 0 }, { widthMap: 140, zoom: 1, iconCache: /** @type {any} */ ({ getRasterCanvas: () => null }) });
    return out;
  };
  assert.deepEqual(texts(linked({ markers: ['stunned', 'bleeding'], markerLevels: { stunned: 3, bleeding: 1 } })), ['3']);
  assert.deepEqual(texts(linked({ markers: ['stunned'] })), [], 'pion sans niveaux : aucun chiffre');
});

test('mjLink : liste des PJ reçue (mj.roster), liaison durable d’un pion puis état redemandé', async () => {
  const { link, channel, count, links, published } = await openLink({ campaign: () => null });
  assert.deepEqual(link.roster(), []);
  channel.deliver(msg('mj.roster', { characters: [{ ref: 'pj:c9', label: 'Ulrika' }, { ref: 'p:g1', label: 'Gobelin' }, { label: 'sans ref' }] }));
  assert.deepEqual(link.roster(), [{ ref: 'pj:c9', label: 'Ulrika' }], 'seuls les PJ bien formés');
  const hellos = count('map.hello');
  link.bind('t1', 'pj:c9');
  assert.deepEqual(links, [['t1', 'pj:c9']]);
  assert.deepEqual(published, [['token.link', { tokenId: 't1', ref: 'pj:c9' }]], 'la tablette apprend la liaison');
  assert.equal(count('map.hello'), hellos + 1, 'état du PJ redemandé à l’outil MJ');
  link.bind('t1', null);
  assert.deepEqual(published.at(-1), ['token.link', { tokenId: 't1' }], 'déliaison : sans ref');
});

test('marqueurs Exténué et Souillé (contrat §5, Q7 rouverte) : acceptés par la validation, libellés et icône présents', async () => {
  const { STATUS_MARKER_LABEL_FR, STATUS_MARKER_CATEGORY, STATUS_MARKER_IDS } = await import('../js/core/constants.js');
  const { existsSync } = await import('node:fs');
  assert.deepEqual(errorsOf(linked({ markers: ['fatigued', 'tainted'], markerLevels: { fatigued: 2 } })), []);
  assert.equal(STATUS_MARKER_LABEL_FR.fatigued, 'Exténué');
  assert.equal(STATUS_MARKER_LABEL_FR.tainted, 'Souillé');
  for (const id of STATUS_MARKER_IDS) {
    assert.ok(STATUS_MARKER_CATEGORY[id], `catégorie de ${id}`);
    assert.ok(existsSync(new URL(`../assets/icons/status/${id}.svg`, import.meta.url)), `icône de ${id}`);
  }
});

test('L1b : statut et PJ en attente exposés à l’indicateur, abonnés prévenus à chaque changement', async () => {
  let campaign = createCampaign({ levels: [level], tokens: [] });
  const { link, channel, advance } = await openLink({ campaign: () => campaign });
  assert.deepEqual(link.status(), { status: 'disconnected', awaiting: [] });
  let calls = 0;
  const off = link.subscribe(() => { calls += 1; });
  channel.deliver(msg('mj.ping', {}));
  assert.equal(link.status().status, 'connected');
  assert.equal(calls, 1);
  channel.deliver(msg('token.state', { ref: 'pj:c1', label: 'Gunnar', camp: 'pj', kind: 'pc', markers: [], markerLevels: {} }));
  assert.deepEqual(link.status().awaiting, [{ ref: 'pj:c1', label: 'Gunnar' }]);
  assert.equal(calls, 2, 'nouvelle attente : abonné prévenu');
  channel.deliver(msg('token.state', { ref: 'pj:c1', label: 'Gunnar', camp: 'pj', kind: 'pc', markers: [], markerLevels: {} }));
  assert.equal(calls, 2, 'même attente : rien de plus');
  link.bind('t1', 'pj:c1');
  assert.deepEqual(link.status().awaiting, []);
  assert.equal(calls, 3, 'liaison faite : abonné prévenu');
  advance(20_000);
  link.tick();
  assert.equal(link.status().status, 'disconnected');
  assert.equal(calls, 4);
  channel.deliver({ ...msg('mj.ping', {}), v: 99 });
  assert.equal(link.status().status, 'version-mismatch');
  off();
  channel.deliver(msg('mj.ping', {}));
  assert.equal(calls, 5, 'désabonné : plus prévenu');
});

test('L2 : pion sans image — disque à la couleur du camp, initiales du nom ; sans camp, rendu d’avant', async () => {
  const { TokensLayer, CAMP_FILL, campInitials } = await import('../js/render/layers/tokens.js');
  const { SquareGrid } = await import('../js/grid/SquareGrid.js');
  const { TOKEN_BORDER_PALETTE } = await import('../js/core/constants.js');
  const grid = new SquareGrid(createLevel({ id: 'rdc', pxPerCell: 100, widthCells: 6, heightCells: 6 }));
  const draw = (/** @type {object} */ patch) => {
    /** @type {string[]} */ const fills = [];
    /** @type {string[]} */ const texts = [];
    const ctx = /** @type {any} */ ({
      save() {}, restore() {}, beginPath() {}, closePath() {}, arc() {}, ellipse() {}, clip() {},
      fill() {}, stroke() {}, strokeRect() {}, drawImage() {}, measureText: () => ({ width: 10 }), moveTo() {}, lineTo() {},
      fillText(/** @type {string} */ t) { texts.push(t); },
      fillRect() { fills.push(ctx.fillStyle); },
      fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, globalCompositeOperation: 'source-over',
      font: '', textAlign: 'center', textBaseline: 'middle',
    });
    new TokensLayer().render(ctx, grid, [linked({ imageUrl: undefined, ...patch })], null, { activeLevelId: 'rdc' });
    return { fills, texts };
  };
  const palette = new Set(TOKEN_BORDER_PALETTE.map((e) => e.color));
  /** @type {Record<string, string>} */ const expected = { pj: '#34507f', allie: '#3f6e4a', ennemi: '#a8402f', neutre: '#6b7178' };
  for (const camp of ['pj', 'allie', 'ennemi', 'neutre']) {
    const { fills, texts } = draw({ camp, label: 'Gobelin Noir' });
    assert.equal(fills[0], expected[camp], camp);
    assert.ok(palette.has(CAMP_FILL[camp]), `${camp} : teinte de la palette de bordures`);
    assert.deepEqual(texts, ['GN']);
  }
  assert.deepEqual(draw({ camp: 'ennemi', label: 'Gobelin' }).texts, ['G'], 'un mot : une lettre');
  assert.deepEqual(draw({ camp: 'ennemi', label: 'Gobelin des Marais' }).texts, ['GD'], 'trois mots : deux lettres');
  const sansCamp = draw({ camp: undefined, label: 'Gobelin Noir' });
  assert.equal(sansCamp.fills[0], '#555d68', 'sans camp : gris d’avant');
  assert.deepEqual(sansCamp.texts, ['G'], 'sans camp : lettre unique d’avant');
  assert.equal(campInitials('   '), '?');
  assert.equal(campInitials('Elysia (test)'), 'ET');
  assert.equal(campInitials('Gobelin Coureur'), 'GC');
  assert.equal(campInitials('(?)'), '?');
  // Initiales blanches lisibles : contraste WCAG ≥ 4,5 sur chaque teinte.
  const lum = (/** @type {string} */ h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const [camp, color] of Object.entries(CAMP_FILL)) assert.ok(1.05 / (lum(color) + 0.05) >= 4.5, `contraste ${camp}`);
});

// ── Montures (contrat §8, L3-MD) ─────────────────────────────────────────────────────────────
const montureEtat = { ref: 'p:m1', label: 'Destrier noir', imageUrl: null, hp: { current: 9, max: 12 }, health: /** @type {const} */ ('wounded'), markers: ['bleeding'], markerLevels: { bleeding: 2 } };
const cavalierEtat = (/** @type {object} */ patch = {}) => ({ ref: 'pj:c9', label: 'Ulrika Brandt', camp: 'pj', kind: 'pc', visionSource: true, imageUrl: null, sizeCells: 1, speedCells: 4, runCells: 8, visionDim: 1, hp: { current: 10, max: 14 }, health: 'unharmed', markers: ['stunned'], markerLevels: {}, dead: false, deathCause: null, mounted: false, rider: null, ...patch });
/** Cavalier en (2,2), monture 2×2 en (3,2) : adjacents. */
const sceneMontee = (/** @type {{ a: number, b: number }} */ cellMonture = { a: 3, b: 2 }) => createCampaign({
  levels: [level],
  tokens: [
    { ...createToken({ id: 'cav', levelId: 'rdc', cell: { a: 2, b: 2 }, kind: 'pc', label: 'Ulrika Brandt' }), link: { ...link, ref: 'pj:c9' }, camp: /** @type {const} */ ('pj') },
    { ...createToken({ id: 'mon', levelId: 'rdc', cell: cellMonture, kind: 'pc', sizeCells: 2, label: 'Destrier noir' }), link: { ...link, ref: 'p:m1' }, camp: /** @type {const} */ ('pj') },
  ],
});

test('schéma : rider bien formé accepté, null accepté, mal formé refusé', () => {
  assert.deepEqual(errorsOf(linked({ rider: montureEtat })), []);
  assert.deepEqual(errorsOf(linked({ rider: null })), []);
  for (const rider of [{ ...montureEtat, ref: '' }, { ...montureEtat, health: 'mort' }, { ...montureEtat, markers: ['inconnu'] }, { ...montureEtat, hp: { current: 'x', max: 2 } }, { ...montureEtat, imageUrl: 'blob:x' }, 'cheval']) {
    assert.equal(errorsOf(linked({ rider })).length, 1, JSON.stringify(rider));
  }
});

test('grille : adjacence des emprises (diagonale comprise, recouvrement exclu, pion 2×2)', async () => {
  const { footprintsAdjacent } = await import('../js/grid/index.js');
  const at = (/** @type {number} */ a, /** @type {number} */ b, size = 1) => ({ cell: { a, b }, sizeCells: size });
  assert.equal(footprintsAdjacent(level, at(2, 2), at(3, 3)), true, 'diagonale');
  assert.equal(footprintsAdjacent(level, at(2, 2), at(4, 2)), false, 'deux cases');
  assert.equal(footprintsAdjacent(level, at(3, 2), at(3, 2, 2)), false, 'recouvrement');
  assert.equal(footprintsAdjacent(level, at(5, 2), at(3, 2, 2)), true, 'contre le flanc droit d un 2×2');
  assert.equal(footprintsAdjacent(level, at(6, 2), at(3, 2, 2)), false);
});

test('mjLink : mount.request — accord si adjacents, refus not-adjacent sinon, accord sans vérification si un pion n est pas posé', async () => {
  const { answerMountRequest } = await import('../js/app/mjLink.js');
  const req = { riderRef: 'pj:c9', mountRef: 'p:m1' };
  assert.deepEqual(answerMountRequest(sceneMontee(), req), { type: 'mount.accepted', payload: req });
  assert.deepEqual(answerMountRequest(sceneMontee({ a: 6, b: 6 }), req), { type: 'mount.refused', payload: { ...req, reason: 'not-adjacent' } });
  const sansMonture = sceneMontee();
  sansMonture.reserve = sansMonture.tokens.splice(1, 1);
  assert.deepEqual(answerMountRequest(sansMonture, req), { type: 'mount.accepted', payload: req });
  assert.equal(answerMountRequest(sceneMontee(), { riderRef: 'pj:c9' }), null);
});

test('mjLink : canal — mount.request reçoit sa réponse sur le canal', async () => {
  const campagne = sceneMontee({ a: 6, b: 6 });
  const { channel } = await openLink({ campaign: () => campagne });
  channel.deliver(msg('mount.request', { riderRef: 'pj:c9', mountRef: 'p:m1' }));
  const reponse = FakeChannel.sent.find((m) => m.type.startsWith('mount.'));
  assert.deepEqual([reponse?.type, reponse?.payload], ['mount.refused', { riderRef: 'pj:c9', mountRef: 'p:m1', reason: 'not-adjacent' }]);
  assert.equal(reponse?.from, 'map');
});

test('mjLink : fusion puis séparation — un seul pion monté sur la case de la monture, monture conservée hors plateau, tablette convergente', async () => {
  const { planMjMessage, executeMjOperations } = await import('../js/app/mjLink.js');
  const store = await import('../js/state/store.js');
  const { applyNetworkEvent } = await import('../js/app/networkEvents.js');
  const depart = sceneMontee();
  store.loadCampaign(structuredClone(depart));
  /** @type {[string, any][]} */
  const published = [];
  /** @type {any[]} */
  const poses = [];
  const deps = { store, publish: (/** @type {string} */ type, /** @type {any} */ payload) => { published.push([type, payload]); }, createToken, newTokenId: () => 'x', trace: { levelId: 'rdc', cell: { a: 0, b: 0 } }, onRiderToPlace: (/** @type {string} */ id, /** @type {any} */ around) => poses.push([id, around]) };
  const run = (/** @type {string} */ type, /** @type {any} */ payload) => executeMjOperations(planMjMessage(/** @type {any} */ (store.getCampaign()), msg(type, payload)), deps);
  const pion = (/** @type {string} */ id) => store.getCampaign()?.tokens.find((t) => t.id === id);
  const enReserve = (/** @type {string} */ id) => store.getCampaign()?.reserve?.find((t) => t.id === id);

  // Remonte : token.state du cavalier monté (contrat §8.1).
  const monte = cavalierEtat({ sizeCells: 2, speedCells: 8, runCells: 16, mounted: true, rider: montureEtat });
  run('token.state', monte);
  assert.deepEqual(pion('cav')?.cell, { a: 3, b: 2 }, 'le cavalier prend la case de la monture');
  assert.equal(pion('cav')?.sizeCells, 2);
  assert.equal(pion('cav')?.mounted, true);
  assert.deepEqual(pion('cav')?.rider, montureEtat);
  assert.equal(pion('mon'), undefined, 'la monture sort du plateau');
  assert.equal(enReserve('mon')?.label, 'Destrier noir', '… conservée, pas supprimée');
  assert.deepEqual(published.map(([t]) => t), ['token.reserve', 'token.move', 'token.update', 'token.mounted']);
  assert.deepEqual(run('token.state', monte).awaiting, [], 'rejeu');
  assert.equal(published.length, 4, 'rejeu : rien ne bouge ni ne part');

  // Démontage : mount.split puis token.state du cavalier à pied.
  run('mount.split', { riderRef: 'pj:c9', mountRef: 'p:m1' });
  assert.deepEqual(pion('mon')?.cell, { a: 3, b: 2 }, 'la monture reste sur la case');
  // Décision du MJ (06/11) : le cavalier reste sur le plateau, sur la case libre adjacente la plus proche.
  assert.deepEqual(pion('cav')?.cell, { a: 2, b: 2 }, 'posé contre sa monture, à la plus proche case libre (ordre a puis b)');
  assert.equal(pion('cav')?.mounted, false);
  assert.equal(pion('cav')?.rider, null);
  assert.equal(pion('cav')?.sizeCells, 1);
  assert.equal(enReserve('cav'), undefined, 'plus en réserve');
  assert.deepEqual(poses, [], 'aucune pose armée : rien à faire pour le MJ');
  run('token.state', cavalierEtat());
  assert.equal(pion('cav')?.sizeCells, 1);
  run('mount.split', { riderRef: 'pj:c9', mountRef: 'p:m1' });
  assert.equal(poses.length, 0, 'séparation rejouée sans effet');
  const finalMj = store.getCampaign();

  // Tablette : la campagne de départ, puis tout ce qui a été publié, dans l'ordre.
  store.loadCampaign(structuredClone(depart));
  for (const [type, payload] of published) applyNetworkEvent({ type, payload: structuredClone(payload), at: 0, by: 'gm' });
  const resume = (/** @type {any} */ c) => c.tokens.map((/** @type {any} */ t) => JSON.stringify([t.id, t.cell, t.sizeCells, t.mounted === true, t.rider ?? null, t.hp, t.markers])).sort();
  assert.deepEqual(resume(store.getCampaign()), resume(finalMj));
  assert.deepEqual(resume(finalMj).length, 2);
});

test('mjLink : séparation sans aucune case libre adjacente — le cavalier retourne en réserve, pose armée comme avant', async () => {
  const { planMjMessage, executeMjOperations } = await import('../js/app/mjLink.js');
  const store = await import('../js/state/store.js');
  const petit = createLevel({ id: 'rdc', widthCells: 2, heightCells: 2 });
  const camp = createCampaign({ levels: [petit], tokens: [
    { ...createToken({ id: 'cav', levelId: 'rdc', cell: { a: 0, b: 0 }, kind: 'pc', sizeCells: 2, label: 'Ulrika Brandt' }), link: { ...link, ref: 'pj:c9' }, camp: /** @type {const} */ ('pj'), mounted: true, rider: /** @type {any} */ (montureEtat) },
  ] });
  camp.reserve = [{ ...createToken({ id: 'mon', levelId: 'rdc', cell: { a: 0, b: 0 }, kind: 'pc', sizeCells: 2, label: 'Destrier noir' }), link: { ...link, ref: 'p:m1' }, camp: /** @type {const} */ ('pj') }];
  store.loadCampaign(camp);
  /** @type {any[]} */
  const poses = [];
  const deps = { store, publish: () => {}, createToken, newTokenId: () => 'x', trace: { levelId: 'rdc', cell: { a: 0, b: 0 } }, onRiderToPlace: (/** @type {string} */ id, /** @type {any} */ around) => poses.push([id, around]) };
  executeMjOperations(planMjMessage(/** @type {any} */ (store.getCampaign()), msg('mount.split', { riderRef: 'pj:c9', mountRef: 'p:m1' })), deps);
  assert.equal(store.getCampaign()?.tokens.some((t) => t.id === 'cav'), false);
  assert.equal(store.getCampaign()?.reserve?.some((t) => t.id === 'cav'), true, 'en réserve');
  assert.equal(store.getCampaign()?.tokens.find((t) => t.id === 'mon')?.cell.a, 0, 'la monture est revenue sur le plateau');
  assert.equal(poses.length, 1, 'pose armée');
});

test('mjLink : séparation déduite du token.state seul (sans mount.split) ; rien si la paire n est pas fusionnée', async () => {
  const { planMjMessage } = await import('../js/app/mjLink.js');
  const fusionne = sceneMontee();
  fusionne.reserve = fusionne.tokens.splice(1, 1);
  Object.assign(fusionne.tokens[0], { mounted: true, rider: montureEtat, cell: { a: 3, b: 2 }, sizeCells: 2 });
  assert.deepEqual(planMjMessage(fusionne, msg('token.state', cavalierEtat())).slice(0, 1), [{ op: 'split', riderTokenId: 'cav', mountTokenId: 'mon' }]);
  assert.deepEqual(planMjMessage(fusionne, msg('mount.split', { riderRef: 'pj:c9', mountRef: 'p:m1' })), [{ op: 'split', riderTokenId: 'cav', mountTokenId: 'mon' }]);
  assert.deepEqual(planMjMessage(sceneMontee(), msg('mount.split', { riderRef: 'pj:c9', mountRef: 'p:m1' })), [], 'pas fusionné : rien');
  const aPied = planMjMessage(sceneMontee(), msg('token.state', cavalierEtat()));
  assert.equal(aPied.some((o) => o.op === 'update' && 'rider' in o.patch), false, 'rider nul sur un pion sans monture : rien à republier');
});

test('rendu : liseré du pion lié à la teinte du camp ou du PJ, jamais le choix à la main (lot P2) ; badges du pion monté réunis', async () => {
  const { tokenRingColor, mergedMarkers, CAMP_FILL } = await import('../js/render/layers/tokens.js');
  const base = createToken({ id: 'r', levelId: 'rdc', cell: { a: 0, b: 0 } });
  assert.equal(base.borderColor, '#00ff00');
  assert.equal(tokenRingColor({ ...base, link, camp: 'ennemi' }), CAMP_FILL.ennemi);
  assert.equal(tokenRingColor({ ...base, link, camp: 'ennemi', borderColor: '#123456' }), CAMP_FILL.ennemi, 'choix à la main abandonné');
  assert.equal(tokenRingColor({ ...base, link, camp: 'pj', color: '#B3262E' }), '#b3262e', 'couleur du PJ');
  assert.equal(tokenRingColor({ ...base, link, camp: 'pj', color: null }), CAMP_FILL.pj, 'PJ sans couleur : camp');
  assert.equal(tokenRingColor({ ...base, link, camp: 'allie', color: '#b3262e' }), '#b3262e', 'monture d’un PJ : couleur du cavalier');
  assert.equal(tokenRingColor({ ...base, link, camp: 'allie', color: null }), CAMP_FILL.allie, 'sans couleur : camp');
  assert.equal(tokenRingColor({ ...base, borderColor: '#123456' }), '#123456', 'pion ordinaire : choix à la main');
  assert.equal(tokenRingColor(base), '#00ff00', 'pion ordinaire inchangé');
  assert.equal(tokenRingColor({ ...base, link }), '#00ff00', 'lié sans camp');
  const fusion = { ...base, markers: /** @type {any[]} */ (['stunned', 'bleeding']), markerLevels: { bleeding: 3 }, rider: { ...montureEtat, markers: /** @type {any[]} */ (['bleeding', 'prone']), markerLevels: { bleeding: 2, prone: 2 } } };
  assert.deepEqual(mergedMarkers(fusion), { markers: ['stunned', 'bleeding', 'prone'], markerLevels: { bleeding: 3, prone: 2 } });
  assert.deepEqual(mergedMarkers(base).markers, []);
});

// ── Couleur propre d'un PJ (contrat §4, lot P2) ───────────────────────────────────────────────
test('P2 : color d’un PJ validée, posée par token.state, retirée par null, jamais republiée pour rien', async () => {
  const { planMjMessage } = await import('../js/app/mjLink.js');
  const { loadCampaign, updateToken, getCampaign } = await import('../js/state/store.js');
  assert.deepEqual(errorsOf(linked({ camp: 'pj', color: '#b3262e' })), []);
  assert.deepEqual(errorsOf(linked({ camp: 'pj', color: null })), []);
  for (const color of ['rouge', '#b3262', '#b3262e00', 12]) assert.equal(errorsOf(linked({ color })).length, 1, String(color));
  const pj = { ...createToken({ id: 'ely', levelId: 'rdc', cell: { a: 2, b: 2 }, kind: 'pc', label: 'Elysia' }), link: { ...link, ref: 'pj:c1' }, camp: /** @type {const} */ ('pj') };
  const campaign = createCampaign({ levels: [level], tokens: [pj] });
  const etat = /** @type {any} */ ({ ref: 'pj:c1', label: 'Elysia', camp: 'pj', kind: 'pc', color: '#b3262e' });
  assert.deepEqual(planMjMessage(campaign, msg('token.state', etat)), [{ op: 'update', tokenId: 'ely', patch: { color: '#b3262e' } }]);
  assert.deepEqual(planMjMessage(campaign, msg('token.state', { ...etat, color: null })), [], 'null sur un pion sans couleur : rien');
  assert.deepEqual(planMjMessage(campaign, msg('token.state', { ref: 'pj:c1', label: 'Elysia' })), [], 'absent : rien');
  loadCampaign(campaign);
  updateToken('ely', { color: '#b3262e' });
  assert.equal(getCampaign()?.tokens[0].color, '#b3262e');
  assert.deepEqual(planMjMessage(/** @type {any} */ (getCampaign()), msg('token.state', { ...etat, color: null })), [{ op: 'update', tokenId: 'ely', patch: { color: null } }]);
  assert.throws(() => updateToken('ely', { color: 'rouge' }));
  const ordinaire = createToken({ id: 'o', levelId: 'rdc', cell: { a: 5, b: 5 } });
  loadCampaign(createCampaign({ levels: [level], tokens: [ordinaire] }));
  assert.throws(() => updateToken('o', { color: '#b3262e' }), /champ non autorisé/, 'pion ordinaire : pas de couleur de liaison');
});

// ── Pion monté : cohérence pion/panneau, réserve (recette 06/11) ──────────────────────────────
test('pion monté : les marqueurs du cavalier passent avant ceux de la monture, qui sont désignés', async () => {
  const { mountOnlyMarkers } = await import('../js/render/layers/tokens.js');
  const { filterAndSortMarkers } = await import('../js/render/statusBadges.js');
  const base = createToken({ id: 'r', levelId: 'rdc', cell: { a: 0, b: 0 } });
  const fusion = { ...base, markers: /** @type {any[]} */ (['stunned']), rider: { ...montureEtat, markers: /** @type {any[]} */ (['prone', 'stunned']), markerLevels: {} } };
  assert.deepEqual(mountOnlyMarkers(fusion), ['prone'], 'seul prone est propre à la monture');
  assert.deepEqual(mountOnlyMarkers(base), []);
  // Canoniquement `prone` précèderait `stunned` ; la propriété de la monture le repousse après.
  const canonique = filterAndSortMarkers(['stunned', 'prone'], 2).visibleMarkers;
  const ordre = filterAndSortMarkers(['stunned', 'prone'], 2, ['prone']).visibleMarkers;
  assert.deepEqual(ordre, ['stunned', 'prone']);
  const un = filterAndSortMarkers(['stunned', 'prone'], 2, ['stunned']);
  assert.equal(un.visibleMarkers[0], 'prone', 'si c’est stunned qui est à la monture, il passe en dernier');
  assert.ok(canonique.length === 2);
  // Débordement : le cavalier garde la place, la monture part dans « +N ».
  const deborde = filterAndSortMarkers(['bleeding', 'stunned', 'prone'], 2, ['prone', 'bleeding']);
  assert.deepEqual(deborde, { visibleMarkers: ['stunned'], overflowCount: 2 });
});

test('pion monté : la réserve ne montre plus la monture rangée par la fusion, ni le panneau ne perd un combattant', async () => {
  const { visibleReserve, combatantsOf } = await import('../js/state/selection.js');
  const cav = { ...createToken({ id: 'cav', levelId: 'rdc', cell: { a: 0, b: 0 }, label: 'Elysia' }), link: /** @type {const} */ ({ source: 'outil-mj', ref: 'pj:c9' }), mounted: true, markers: /** @type {any[]} */ (['stunned']), rider: { ...montureEtat, label: 'Gobelin Coureur', markers: /** @type {any[]} */ (['prone']), markerLevels: {} } };
  const mon = { ...createToken({ id: 'mon', levelId: 'rdc', cell: { a: 0, b: 0 }, label: 'Gobelin Coureur' }), link: /** @type {const} */ ({ source: 'outil-mj', ref: montureEtat.ref }) };
  const autre = { ...createToken({ id: 'x', levelId: 'rdc', cell: { a: 0, b: 0 }, label: 'Autre' }), link: /** @type {const} */ ({ source: 'outil-mj', ref: 'p:zzz' }) };
  assert.deepEqual(visibleReserve([cav], [mon, autre]).map((t) => t.id), ['x']);
  assert.deepEqual(visibleReserve([{ ...cav, mounted: false }], [mon, autre]).map((t) => t.id), ['mon', 'x'], 'descendu : la monture est à poser');
  assert.deepEqual(visibleReserve([], [cav, mon]).map((t) => t.id), ['cav'], 'cavalier monté lui-même en réserve');
  const sections = combatantsOf(cav);
  assert.deepEqual(sections.map((c) => [c.role, c.label, c.markers]), [['cavalier', 'Elysia', ['stunned']], ['monture', 'Gobelin Coureur', ['prone']]]);
  assert.equal(combatantsOf({ ...cav, rider: null }).length, 1);
});

// ── Rapport d'analyse de l'outil MJ du 08/11 : MAP-02, MAP-06 ─────────────────────────────────

test('MAP-02 : blessure puis mort de la monture fusionnée jouent l’effet sur le pion du cavalier', async () => {
  const { planMjMessage } = await import('../js/app/mjLink.js');
  const campaign = createCampaign({
    levels: [level],
    tokens: [{ ...createToken({ id: 'cav', levelId: 'rdc', cell: { a: 3, b: 2 }, kind: 'pc', sizeCells: 2, label: 'Ulrika Brandt' }), link: { ...link, ref: 'pj:c9' }, camp: /** @type {const} */ ('pj'), mounted: true, rider: /** @type {any} */ (montureEtat) }],
  });
  const [blessure] = planMjMessage(campaign, msg('fx.wound', { ref: 'p:m1', hpLost: 3, maxHp: 12, target: 'self' }));
  assert.equal(blessure?.op, 'fx', 'la blessure de la monture se joue');
  assert.equal(/** @type {any} */ (blessure).tokenId, 'cav', 'sur le pion du cavalier');
  const [mort] = planMjMessage(campaign, msg('fx.death', { ref: 'p:m1', cause: 'blood' }));
  assert.equal(mort?.op, 'fx', 'la mort de la monture se joue');
  assert.equal(/** @type {any} */ (mort).tokenId, 'cav');
  assert.deepEqual(planMjMessage(campaign, msg('fx.wound', { ref: 'p:inconnu', hpLost: 3, maxHp: 12 })), [], 'ref inconnu : rien');
});

test('MAP-06 : deathCause null efface la cause d’un pion relevé, jusqu’à la tablette ; jamais republié pour rien', async () => {
  const { planMjMessage } = await import('../js/app/mjLink.js');
  const { loadCampaign, updateToken, getCampaign } = await import('../js/state/store.js');
  const pnj = linked({ label: 'Gobelin', camp: 'ennemi', dead: true, deathCause: 'fire' });
  loadCampaign(createCampaign({ levels: [level], tokens: [pnj] }));
  const etat = /** @type {any} */ ({ ref: 'p:g1', label: 'Gobelin', dead: false, deathCause: null });
  const ops = planMjMessage(/** @type {any} */ (getCampaign()), msg('token.state', etat));
  assert.deepEqual(ops, [{ op: 'update', tokenId: 'g1', patch: { dead: false, deathCause: null } }]);
  // Le patch passe par le JSON du réseau avant d'atteindre la tablette.
  updateToken('g1', JSON.parse(JSON.stringify(/** @type {any} */ (ops[0]).patch)));
  assert.equal(getCampaign()?.tokens[0].dead, false);
  assert.equal('deathCause' in /** @type {any} */ (getCampaign()?.tokens[0]), false, 'la cause est retirée');
  assert.deepEqual(planMjMessage(/** @type {any} */ (getCampaign()), msg('token.state', etat)), [], 'déjà sans cause : rien à republier');
});

test('MAP-06 : un pion neuf annoncé avec deathCause null entre en réserve, sans cause', async () => {
  const { planMjMessage } = await import('../js/app/mjLink.js');
  const { loadCampaign, getCampaign, addTokenToReserve } = await import('../js/state/store.js');
  loadCampaign(createCampaign({ levels: [level], tokens: [] }));
  const [add] = planMjMessage(/** @type {any} */ (getCampaign()), msg('token.add', { ref: 'p:g7', label: 'Garde', camp: 'ennemi', kind: 'npc', dead: false, deathCause: null }));
  assert.equal(add?.op, 'reserveAdd');
  assert.equal('deathCause' in /** @type {any} */ (add).token, false, 'aucune cause nulle dans le pion créé');
  addTokenToReserve({ ...createToken({ id: 'g7', levelId: 'rdc', cell: { a: 0, b: 0 } }), .../** @type {any} */ (add).token });
  assert.equal(getCampaign()?.reserve?.length, 1, 'la réserve l’accepte');
});

// ── Images de la bibliothèque (maps/tokens/) : chemin relatif et formImageUrl (chantier images des pions) ──
const CHEMIN_LOUP = 'maps/tokens/bestiaire/loup.webp';
const CHEMIN_DESTRIER = 'maps/tokens/destriers/destrier.webp';

test('images des pions : un chemin relatif sous maps/tokens/ donne un pion valide et ne pèse pas dans le cumul embarqué (CA5)', async () => {
  const { planMjMessage } = await import('../js/app/mjLink.js');
  const { addTokenToReserve, loadCampaign, getCampaign } = await import('../js/state/store.js');
  const { TOKEN_IMAGE_TOTAL_MAX_BYTES, TOKEN_IMAGE_MAX_BYTES } = await import('../js/core/schema.js');
  assert.deepEqual(errorsOf(linked({ imageUrl: CHEMIN_LOUP })), []);
  assert.deepEqual(errorsOf(linked({ imageUrl: CHEMIN_LOUP, rider: { ref: 'p:m1', label: 'Destrier', imageUrl: CHEMIN_DESTRIER, hp: null, health: 'unharmed', markers: [], markerLevels: {} } })), []);
  // Un token.add dont imageUrl (et rider.imageUrl) est un chemin : le pion de la réserve est valide.
  const etat = { ref: 'p:g9', label: 'Loup', camp: 'ennemi', kind: 'npc', imageUrl: CHEMIN_LOUP, mounted: true,
    rider: { ref: 'p:m9', label: 'Destrier', imageUrl: CHEMIN_DESTRIER, hp: null, health: 'unharmed', markers: [], markerLevels: {} } };
  loadCampaign(createCampaign({ levels: [level], tokens: [] }));
  const [add] = planMjMessage(/** @type {any} */ (getCampaign()), msg('token.add', etat));
  assert.equal(add?.op, 'reserveAdd');
  assert.equal(/** @type {any} */ (add).token.imageUrl, CHEMIN_LOUP);
  assert.equal(/** @type {any} */ (add).token.rider.imageUrl, CHEMIN_DESTRIER);
  addTokenToReserve({ ...createToken({ id: 'g9', levelId: 'rdc', cell: { a: 0, b: 0 } }), .../** @type {any} */ (add).token });
  assert.equal(getCampaign()?.reserve?.[0].imageUrl, CHEMIN_LOUP);
  // Cumul : 22 images de 24 Kio dépassent les 512 Kio ; les mêmes pions avec un chemin n'y comptent pour rien.
  const data = `data:image/webp;base64,${'A'.repeat(TOKEN_IMAGE_MAX_BYTES - 'data:image/webp;base64,'.length)}`;
  const pions = (/** @type {(i: number) => string} */ image) => Array.from({ length: 22 }, (_, i) => createToken({ id: `p${i}`, levelId: 'rdc', cell: { a: i % 12, b: Math.floor(i / 12) }, imageUrl: image(i) }));
  assert.ok(22 * TOKEN_IMAGE_MAX_BYTES > TOKEN_IMAGE_TOTAL_MAX_BYTES);
  assert.equal(validateCampaign(createCampaign({ levels: [level], tokens: pions(() => data) })).length, 1, 'embarquées : cumul dépassé');
  assert.deepEqual(validateCampaign(createCampaign({ levels: [level], tokens: pions((i) => `maps/tokens/bestiaire/creature-${i}.webp`) })), [], 'par chemin : cumul inchangé');
  const mixte = [...pions((i) => `maps/tokens/bestiaire/creature-${i}.webp`).slice(0, 10), ...pions(() => data).slice(10, 21)];
  assert.deepEqual(validateCampaign(createCampaign({ levels: [level], tokens: mixte })), [], '11 embarquées + 10 chemins : seules les embarquées comptent');
});

test('images des pions : une image de bibliothèque introuvable laisse le pion affiché, sans image (CA24)', async () => {
  const { TokensLayer } = await import('../js/render/layers/tokens.js');
  const { SquareGrid } = await import('../js/grid/SquareGrid.js');
  const grid = new SquareGrid(createLevel({ id: 'rdc', pxPerCell: 100, widthCells: 6, heightCells: 6 }));
  /** @type {string[]} */ const demandees = [];
  const imageFactory = () => {
    const image = /** @type {any} */ ({ onload: null, onerror: null, _src: '' });
    Object.defineProperty(image, 'src', { set(v) { image._src = v; demandees.push(v); queueMicrotask(() => image.onerror?.(new Event('error'))); }, get() { return image._src; } });
    return image;
  };
  const layer = new TokensLayer({ imageFactory });
  /** @type {string[]} */ const textes = [];
  /** @type {string[]} */ const fonds = [];
  const ctx = /** @type {any} */ ({
    save() {}, restore() {}, beginPath() {}, closePath() {}, arc() {}, ellipse() {}, clip() {},
    fill() {}, stroke() {}, strokeRect() {}, drawImage() {}, measureText: () => ({ width: 10 }), moveTo() {}, lineTo() {},
    fillText(/** @type {string} */ t) { textes.push(t); }, fillRect() { fonds.push(ctx.fillStyle); },
    fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, globalCompositeOperation: 'source-over',
    font: '', textAlign: 'center', textBaseline: 'middle',
  });
  const pion = linked({ imageUrl: CHEMIN_LOUP, camp: 'ennemi', label: 'Loup gris' });
  assert.doesNotThrow(() => layer.render(ctx, grid, [pion], null, { activeLevelId: 'rdc' }));
  await layer.imageCache.get(CHEMIN_LOUP)?.promise;
  assert.deepEqual(demandees, [CHEMIN_LOUP], 'le chemin relatif est demandé tel quel');
  assert.equal(layer.imageStatus(CHEMIN_LOUP), 'error');
  textes.length = 0;
  assert.doesNotThrow(() => layer.render(ctx, grid, [pion], null, { activeLevelId: 'rdc' }));
  assert.deepEqual(textes, ['LG'], 'le pion reste dessiné, avec ses initiales');
  assert.ok(fonds.includes('#5f2530'), 'fond d’image en erreur');
});

test('images des pions : displayImageUrl — formImageUrl valide sinon imageUrl, valeur invalide lue comme absente', async () => {
  const { displayImageUrl, isTokenLibraryPath } = await import('../js/core/schema.js');
  assert.equal(displayImageUrl({ imageUrl: 'a.webp', formImageUrl: CHEMIN_LOUP, link }), CHEMIN_LOUP);
  assert.equal(displayImageUrl({ imageUrl: 'a.webp' }), 'a.webp');
  assert.equal(displayImageUrl({ imageUrl: 'a.webp', formImageUrl: null, link }), 'a.webp');
  assert.equal(displayImageUrl({ imageUrl: '' }), '');
  for (const faux of ['data:image/webp;base64,AAAA', 'https://x.test/maps/tokens/a.webp', '/maps/tokens/a.webp', 'maps/tokens/../a.webp',
    'maps/autre/a.webp', 'maps/tokens/a.txt', 'maps/tokens/a.svg', 'maps/tokens/', '', 42, `maps/tokens/${'x'.repeat(200)}.webp`]) {
    assert.equal(isTokenLibraryPath(faux), false, String(faux));
    assert.equal(displayImageUrl({ imageUrl: 'a.webp', link, formImageUrl: /** @type {any} */ (faux) }), 'a.webp', `invalide : ${String(faux).slice(0, 40)}`);
  }
  for (const bon of [CHEMIN_LOUP, 'maps/tokens/a.PNG', 'maps/tokens/ennemis/orques/orque-noir.jpg', 'maps/tokens/a.jpeg', 'maps/tokens/a.gif', `maps/tokens/${'x'.repeat(200 - 'maps/tokens/.webp'.length)}.webp`]) {
    assert.equal(isTokenLibraryPath(bon), true, bon);
  }
});

test('images des pions : formImageUrl au schéma — chemin valide accepté, absent accepté, invalide écarté sans rejeter la campagne', () => {
  assert.deepEqual(errorsOf(linked({ formImageUrl: CHEMIN_LOUP })), []);
  assert.deepEqual(errorsOf(linked({ formImageUrl: null })), []);
  assert.deepEqual(errorsOf(linked()), [], 'campagne d’avant : aucun champ, aucune migration');
  assert.deepEqual(errorsOf(createToken({ id: 'o', levelId: 'rdc', cell: { a: 1, b: 1 } })), []);
  for (const faux of ['data:image/webp;base64,AAAA', 'https://x.test/a.webp', 'maps/tokens/../a.webp', 12, '']) {
    assert.deepEqual(errorsOf(linked({ formImageUrl: faux })), [], `invalide écarté : ${String(faux)}`);
  }
});

test('images des pions : mjLink — formImageUrl posé, effacé par null, inchangé si la clé est absente ; imageUrl jamais écrasé', async () => {
  const { planMjMessage } = await import('../js/app/mjLink.js');
  const { loadCampaign, updateToken, getCampaign } = await import('../js/state/store.js');
  const pj = { ...createToken({ id: 'ely', levelId: 'rdc', cell: { a: 2, b: 2 }, kind: 'pc', label: 'Elysia', imageUrl: 'maps/tokens/pj/elysia.webp' }), link: { ...link, ref: 'pj:c1' }, camp: /** @type {const} */ ('pj') };
  const etat = (/** @type {object} */ patch = {}) => /** @type {any} */ ({ ref: 'pj:c1', label: 'Elysia', camp: 'pj', kind: 'pc', imageUrl: null, ...patch });
  const campagne = createCampaign({ levels: [level], tokens: [pj] });
  assert.deepEqual(planMjMessage(campagne, msg('token.state', etat({ formImageUrl: CHEMIN_LOUP }))), [{ op: 'update', tokenId: 'ely', patch: { formImageUrl: CHEMIN_LOUP } }]);
  assert.deepEqual(planMjMessage(campagne, msg('token.state', etat({ formImageUrl: null }))), [], 'null sur un pion sans forme : rien');
  assert.deepEqual(planMjMessage(campagne, msg('token.state', etat())), [], 'clé absente : rien');
  // imageUrl de l'outil n'écrase pas formImageUrl, et formImageUrl n'écrase pas imageUrl.
  const [op] = planMjMessage(campagne, msg('token.state', etat({ formImageUrl: CHEMIN_LOUP, imageUrl: CHEMIN_DESTRIER })));
  assert.deepEqual(/** @type {any} */ (op).patch, { imageUrl: CHEMIN_DESTRIER, formImageUrl: CHEMIN_LOUP });
  // Valeur invalide : ignorée, le pion ne change pas.
  for (const faux of ['data:image/webp;base64,AAAA', 'https://x.test/a.webp', 'maps/tokens/../a.webp', 7]) {
    assert.deepEqual(planMjMessage(campagne, msg('token.state', etat({ formImageUrl: faux }))), [], `invalide : ${String(faux)}`);
  }
  // Le patch voyage par le JSON du réseau puis par le store : posé, puis effacé par null.
  loadCampaign(campagne);
  updateToken('ely', JSON.parse(JSON.stringify({ formImageUrl: CHEMIN_LOUP })));
  const apres = /** @type {any} */ (getCampaign()).tokens[0];
  assert.equal(apres.formImageUrl, CHEMIN_LOUP);
  assert.equal(apres.imageUrl, 'maps/tokens/pj/elysia.webp', 'l’image du PJ est intacte');
  assert.deepEqual(planMjMessage(/** @type {any} */ (getCampaign()), msg('token.state', etat({ formImageUrl: CHEMIN_LOUP }))), [], 'déjà posé : rien à republier');
  const [efface] = planMjMessage(/** @type {any} */ (getCampaign()), msg('token.state', etat({ formImageUrl: null })));
  assert.deepEqual(/** @type {any} */ (efface), { op: 'update', tokenId: 'ely', patch: { formImageUrl: null } });
  updateToken('ely', JSON.parse(JSON.stringify(/** @type {any} */ (efface).patch)));
  assert.equal('formImageUrl' in /** @type {any} */ (getCampaign()).tokens[0], false, 'le champ est retiré');
  assert.equal(/** @type {any} */ (getCampaign()).tokens[0].imageUrl, 'maps/tokens/pj/elysia.webp');
  // Une valeur invalide poussée jusqu'au store est écartée, la campagne n'est pas rejetée.
  updateToken('ely', { formImageUrl: /** @type {any} */ ('data:image/webp;base64,AAAA') });
  assert.equal('formImageUrl' in /** @type {any} */ (getCampaign()).tokens[0], false);
  // Un pion ordinaire ne reçoit pas ce champ.
  const ordinaire = createToken({ id: 'o', levelId: 'rdc', cell: { a: 5, b: 5 } });
  loadCampaign(createCampaign({ levels: [level], tokens: [ordinaire] }));
  assert.throws(() => updateToken('o', { formImageUrl: CHEMIN_LOUP }), /champ non autorisé/);
  // Un pion neuf annoncé avec formImageUrl l'a ; avec null, il ne porte aucun champ.
  loadCampaign(createCampaign({ levels: [level], tokens: [] }));
  const nouveau = (/** @type {any} */ formImageUrl) => /** @type {any} */ (planMjMessage(/** @type {any} */ (getCampaign()), msg('token.add', { ref: 'p:g8', label: 'Garde', camp: 'ennemi', kind: 'npc', formImageUrl })).at(0)).token;
  assert.equal(nouveau(CHEMIN_LOUP).formImageUrl, CHEMIN_LOUP);
  assert.equal('formImageUrl' in nouveau(null), false);
});

test('images des pions : le pion dessine formImageUrl ?? imageUrl, la monture garde rider.imageUrl (CA17, CA18)', async () => {
  const { TokensLayer } = await import('../js/render/layers/tokens.js');
  const { SquareGrid } = await import('../js/grid/SquareGrid.js');
  const grid = new SquareGrid(createLevel({ id: 'rdc', pxPerCell: 100, widthCells: 6, heightCells: 6 }));
  const demandees = (/** @type {object} */ patch) => {
    /** @type {string[]} */ const urls = [];
    const imageFactory = () => {
      const image = /** @type {any} */ ({ onload: null, onerror: null, _src: '' });
      Object.defineProperty(image, 'src', { set(v) { image._src = v; urls.push(v); }, get() { return image._src; } });
      return image;
    };
    const ctx = /** @type {any} */ ({
      save() {}, restore() {}, beginPath() {}, closePath() {}, arc() {}, ellipse() {}, clip() {},
      fill() {}, stroke() {}, strokeRect() {}, drawImage() {}, measureText: () => ({ width: 10 }), moveTo() {}, lineTo() {}, fillText() {}, fillRect() {},
      fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, globalCompositeOperation: 'source-over', font: '', textAlign: 'center', textBaseline: 'middle',
    });
    new TokensLayer({ imageFactory }).render(ctx, grid, [linked({ imageUrl: 'maps/tokens/pj/elysia.webp', ...patch })], null, { activeLevelId: 'rdc' });
    return urls;
  };
  assert.deepEqual(demandees({}), ['maps/tokens/pj/elysia.webp'], 'sans forme : l’image du pion');
  assert.deepEqual(demandees({ formImageUrl: CHEMIN_LOUP }), [CHEMIN_LOUP], 'sous forme : l’image de la forme');
  assert.deepEqual(demandees({ formImageUrl: null }), ['maps/tokens/pj/elysia.webp'], 'forme effacée : l’image d’avant');
  assert.deepEqual(demandees({ formImageUrl: 'https://x.test/a.webp' }), ['maps/tokens/pj/elysia.webp'], 'forme invalide : lue comme absente');
  const monte = { rider: { ref: 'p:m1', label: 'Destrier', imageUrl: CHEMIN_DESTRIER, hp: null, health: /** @type {const} */ ('unharmed'), markers: [], markerLevels: {} }, mounted: true };
  assert.deepEqual(demandees(monte).sort(), [CHEMIN_DESTRIER, 'maps/tokens/pj/elysia.webp'].sort(), 'monté : monture en fond, cavalier en médaillon');
  assert.deepEqual(demandees({ ...monte, formImageUrl: CHEMIN_LOUP }).sort(), [CHEMIN_DESTRIER, CHEMIN_LOUP].sort(), 'monté sous forme : le médaillon change, la monture non');
});

test('images des pions : délier un pion sous Forme bestiale efface formImageUrl ; un pion non lié le lit comme absent', async () => {
  const { loadCampaign, getCampaign, updateToken, setTokenLink } = await import('../js/state/store.js');
  const { displayImageUrl } = await import('../js/core/schema.js');
  const pj = { ...createToken({ id: 'ely', levelId: 'rdc', cell: { a: 2, b: 2 }, imageUrl: 'maps/tokens/pj/elysia.webp' }), link: { ...link, ref: 'pj:c1' } };
  loadCampaign(createCampaign({ levels: [level], tokens: [pj] }));
  updateToken('ely', { formImageUrl: CHEMIN_LOUP });
  assert.equal(displayImageUrl(/** @type {any} */ (getCampaign()).tokens[0]), CHEMIN_LOUP);
  setTokenLink('ely', null);
  const delie = /** @type {any} */ (getCampaign()).tokens[0];
  assert.equal('formImageUrl' in delie, false, 'le champ est retiré');
  assert.equal(displayImageUrl(delie), 'maps/tokens/pj/elysia.webp');
  // Une campagne chargée avec ce champ sur un pion non lié : lu comme absent, sans rejet ni réécriture.
  const ordinaire = { ...createToken({ id: 'o', levelId: 'rdc', cell: { a: 5, b: 5 }, imageUrl: 'a.webp' }), formImageUrl: CHEMIN_LOUP };
  assert.deepEqual(errorsOf(ordinaire), []);
  assert.equal(displayImageUrl(ordinaire), 'a.webp');
  assert.equal(displayImageUrl({ ...ordinaire, link }), CHEMIN_LOUP, 'lié : la forme s’affiche');
});

test('images des pions : règle du chemin de bibliothèque — jeu de caractères strict, pas d’échappement, pas de segment vide', async () => {
  const { isTokenLibraryPath } = await import('../js/core/schema.js');
  for (const faux of [
    'maps/tokens/%2e%2e/%2e%2e/x.webp', 'maps/tokens/a%20b.webp', 'maps/tokens/a\\b.webp', 'maps/tokens//x.webp', 'maps/tokens/a//x.webp',
    'maps/tokens/./x.webp', 'maps/tokens/a/../x.webp', 'maps/tokens/a..b.webp', 'maps/tokens/x.avif', 'maps/tokens/x.svg',
    'maps/tokens/a b.webp', 'maps/tokens/é.webp', 'maps/tokens/a?v=1.webp', 'maps/tokens/a#b.webp', 'maps/tokens/.webp', 'maps/tokens/a/',
    'Maps/tokens/x.webp', '/maps/tokens/x.webp', 'maps/tokens/x.webp ', 'maps/tokens/x\n.webp',
  ]) assert.equal(isTokenLibraryPath(faux), false, JSON.stringify(faux));
  for (const bon of ['maps/tokens/x.webp', 'maps/tokens/ennemis/orques/orque_noir-2.v1.PNG', 'maps/tokens/bestiaire/forme-bestiale/loup-bete.webp', 'maps/tokens/a.jpeg']) {
    assert.equal(isTokenLibraryPath(bon), true, bon);
  }
});

test('image d’un PJ (décision du 16/11/2026) : imageUrl non nul appliqué au pion pc lié, null ne touche à rien, retrait de l’image : la dernière image reste', async () => {
  const { planMjMessage } = await import('../js/app/mjLink.js');
  const { loadCampaign, updateToken, getCampaign } = await import('../js/state/store.js');
  const pj = { ...createToken({ id: 'ely', levelId: 'rdc', cell: { a: 2, b: 2 }, kind: 'pc', label: 'Elysia', imageUrl: CHEMIN_LOUP }), link: { ...link, ref: 'pj:c1' }, camp: /** @type {const} */ ('pj') };
  const etat = (/** @type {any} */ imageUrl) => /** @type {any} */ ({ ref: 'pj:c1', label: 'Elysia', camp: 'pj', kind: 'pc', imageUrl });
  loadCampaign(createCampaign({ levels: [level], tokens: [pj] }));
  const jeton = () => /** @type {any} */ (getCampaign()).tokens[0];
  // CA-A2 : l'image choisie dans l'outil est appliquée, par le chemin réel (message, JSON du réseau, store).
  const [pose] = planMjMessage(/** @type {any} */ (getCampaign()), msg('token.state', etat(CHEMIN_DESTRIER)));
  assert.deepEqual(/** @type {any} */ (pose), { op: 'update', tokenId: 'ely', patch: { imageUrl: CHEMIN_DESTRIER } });
  updateToken('ely', JSON.parse(JSON.stringify(/** @type {any} */ (pose).patch)));
  assert.equal(jeton().imageUrl, CHEMIN_DESTRIER);
  // Déjà posée : rien à republier.
  assert.deepEqual(planMjMessage(/** @type {any} */ (getCampaign()), msg('token.state', etat(CHEMIN_DESTRIER))), []);
  // CA-A3 et CA-A7 : null ne touche à rien, la carte garde la dernière image affichée.
  assert.deepEqual(planMjMessage(/** @type {any} */ (getCampaign()), msg('token.state', etat(null))), []);
  assert.equal(jeton().imageUrl, CHEMIN_DESTRIER);
});

test('store : bondCells null efface aussi le champ d’un pion lié resté en réserve (Bond retiré hors plateau)', async () => {
  const store = await import('../js/state/store.js');
  store.loadCampaign(createCampaign({ levels: [level], tokens: [] }));
  store.addTokenToReserve(linked({ id: 'r9', runCells: 8, bondCells: 16 }));
  assert.equal(store.updateReserveToken('r9', { bondCells: null }), true);
  assert.equal(store.getCampaign()?.reserve?.[0].bondCells, undefined, 'le champ est effacé, pas mis à null');
});

test('mjLink : après fusion puis séparation, le cavalier est DESSINÉ sur sa case, pas sur celle de la monture (trace du MJ, 18/11)', async () => {
  const { planMjMessage, executeMjOperations } = await import('../js/app/mjLink.js');
  const store = await import('../js/state/store.js');
  const { HexGrid } = await import('../js/grid/HexGrid.js');
  const { TokensLayer } = await import('../js/render/layers/tokens.js');
  const hexLevel = createLevel({ id: 'rdc', widthCells: 12, heightCells: 8, grid: { type: 'hex', offsetX: 0, offsetY: 0 } });
  const camp = createCampaign({ levels: [hexLevel], tokens: [
    { ...createToken({ id: 'cav', levelId: 'rdc', cell: { a: 4, b: 4 }, kind: 'pc', label: 'Ulrika Brandt' }), link: { ...link, ref: 'pj:c9' }, camp: /** @type {const} */ ('pj') },
    { ...createToken({ id: 'mon', levelId: 'rdc', cell: { a: 5, b: 4 }, kind: 'pc', label: 'Poney' }), link: { ...link, ref: 'p:m1' }, camp: /** @type {const} */ ('pj') },
  ] });
  store.loadCampaign(camp);
  const deps = { store, publish: () => {}, createToken, newTokenId: () => 'x', trace: { levelId: 'rdc', cell: { a: 0, b: 0 } } };
  const run = (/** @type {string} */ type, /** @type {any} */ payload) => executeMjOperations(planMjMessage(/** @type {any} */ (store.getCampaign()), msg(type, payload)), deps);
  run('token.state', cavalierEtat({ mounted: true, rider: montureEtat }));
  run('mount.split', { riderRef: 'pj:c9', mountRef: 'p:m1' });

  const grid = new HexGrid(hexLevel);
  const cavalier = store.getCampaign()?.tokens.find((t) => t.id === 'cav');
  assert.ok(cavalier);
  assert.notDeepEqual(cavalier?.cell, { a: 5, b: 4 }, 'le cavalier n’est pas sur la case de la monture');
  /** @type {Array<{x: number, y: number, w: number, h: number}>} */
  const rects = [];
  const ctx = /** @type {any} */ (new Proxy({ fillRect: (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h) => rects.push({ x, y, w, h }), measureText: () => ({ width: 10 }) }, {
    get: (cible, cle) => (cle in cible ? /** @type {any} */ (cible)[cle] : () => {}),
    set: () => true,
  }));
  // L'animation du `token.move` de la fusion est finie depuis longtemps : le rendu lit alors `move.to`.
  new TokensLayer().render(ctx, grid, [/** @type {any} */ (cavalier)], null, { activeLevelId: 'rdc', now: Date.now() + 60_000 });
  const attendu = grid.pointFromCell(/** @type {any} */ (cavalier).cell);
  assert.ok(rects.length >= 1);
  const centre = { x: rects[0].x + rects[0].w / 2, y: rects[0].y + rects[0].h / 2 };
  assert.ok(Math.hypot(centre.x - attendu.x, centre.y - attendu.y) < 1e-6,
    `dessiné en (${centre.x.toFixed(0)}, ${centre.y.toFixed(0)}), sa case est en (${attendu.x.toFixed(0)}, ${attendu.y.toFixed(0)})`);
});

// --- Point d'impact d'un sort de zone (contrat §10.1, version 3, révision du 23/11/2026) ---

/**
 * Campagne de deux étages pour `impactRefs` : `rdc` 12 × 12 (carré ou hexagone) et `haut`.
 * @param {any[]} tokens
 * @param {'square'|'hex'} [type]
 */
const impactCampaign = (tokens, type = 'square') => createCampaign({
  levels: [
    createLevel({ id: 'rdc', widthCells: 12, heightCells: 12, ...(type === 'hex' ? { grid: /** @type {any} */ ({ type: 'hex', offsetX: 0, offsetY: 0 }) } : {}) }),
    createLevel({ id: 'haut', widthCells: 12, heightCells: 12 }),
  ],
  tokens,
});
/** @param {string} id @param {string} ref @param {{ a: number, b: number }} cell @param {object} [patch] */
const lie = (id, ref, cell, patch = {}) => ({ ...createToken({ id, levelId: 'rdc', cell }), link: { source: /** @type {const} */ ('outil-mj'), ref }, ...patch });

test('impactRefs : case vide → aucune ref ; rayon 0 → la case seule', async () => {
  const { impactRefs } = await import('../js/app/mjLink.js');
  const camp = impactCampaign([lie('g1', 'p:g1', { a: 6, b: 5 })]);
  assert.deepEqual(impactRefs(camp, 'rdc', { a: 2, b: 2 }, 2), []);
  assert.deepEqual(impactRefs(camp, 'rdc', { a: 6, b: 5 }, 0), ['p:g1'], 'rayon 0 : le pion sur la case');
  assert.deepEqual(impactRefs(camp, 'rdc', { a: 5, b: 5 }, 0), [], 'rayon 0 : la case voisine n’y est pas');
});

test('impactRefs : coût octile en carré — juste dans le rayon, juste dehors', async () => {
  const { impactRefs } = await import('../js/app/mjLink.js');
  // Depuis (2,2) : (5,2) à 3 ; (4,4) à 2 diagonales = 3 ; (5,3) à 2 + 1,5 = 3,5 ; (6,2) à 4.
  const camp = impactCampaign([
    lie('a', 'p:a', { a: 5, b: 2 }), lie('b', 'p:b', { a: 4, b: 4 }), lie('c', 'p:c', { a: 5, b: 3 }), lie('d', 'p:d', { a: 6, b: 2 }),
  ]);
  assert.deepEqual(impactRefs(camp, 'rdc', { a: 2, b: 2 }, 3), ['p:a', 'p:b']);
  assert.deepEqual(impactRefs(camp, 'rdc', { a: 2, b: 2 }, 3.5), ['p:a', 'p:b', 'p:c']);
});

test('impactRefs : grille hexagonale — distance hexagonale de l’étage', async () => {
  const { impactRefs } = await import('../js/app/mjLink.js');
  const { gridFor } = await import('../js/grid/index.js');
  const camp = impactCampaign([lie('a', 'p:a', { a: 5, b: 4 }), lie('b', 'p:b', { a: 8, b: 4 })], 'hex');
  const grid = gridFor(camp.levels[0]);
  assert.equal(grid.distance({ a: 5, b: 2 }, { a: 5, b: 4 }), 2);
  assert.ok(grid.distance({ a: 5, b: 2 }, { a: 8, b: 4 }) > 2);
  assert.deepEqual(impactRefs(camp, 'rdc', { a: 5, b: 2 }, 2), ['p:a']);
});

test('impactRefs : grand pion pris par une seule case de son emprise', async () => {
  const { impactRefs } = await import('../js/app/mjLink.js');
  // Ogre 2×2 en (4,4) : emprise (4..5, 4..5). Depuis (2,4), sa case la plus proche (4,4) est à 2.
  const camp = impactCampaign([lie('ogre', 'p:ogre', { a: 4, b: 4 }, { sizeCells: 2 })]);
  assert.deepEqual(impactRefs(camp, 'rdc', { a: 2, b: 4 }, 2), ['p:ogre']);
  assert.deepEqual(impactRefs(camp, 'rdc', { a: 1, b: 4 }, 2), []);
  assert.deepEqual(impactRefs(camp, 'rdc', { a: 7, b: 5 }, 2), ['p:ogre'], 'par la case (5,5) de l’emprise');
});

test('impactRefs : autre étage et pion non lié exclus ; cachés et morts inclus ; monture fusionnée sans doublon', async () => {
  const { impactRefs } = await import('../js/app/mjLink.js');
  const rider = { ref: 'p:cheval', label: 'Cheval', imageUrl: null, hp: null, health: 'unharmed', markers: [], markerLevels: {} };
  const camp = impactCampaign([
    lie('haut', 'p:haut', { a: 3, b: 3 }, { levelId: 'haut' }),
    createToken({ id: 'libre', levelId: 'rdc', cell: { a: 3, b: 3 } }),
    lie('cache', 'p:cache', { a: 3, b: 4 }, { hidden: true }),
    lie('mort', 'p:mort', { a: 4, b: 3 }, { dead: true }),
    lie('cav', 'pj:cav', { a: 2, b: 3 }, { mounted: true, rider }),
    lie('cav2', 'pj:cav', { a: 2, b: 2 }),
  ]);
  const refs = impactRefs(camp, 'rdc', { a: 3, b: 3 }, 1);
  assert.deepEqual([...refs].sort(), ['p:cache', 'p:cheval', 'p:mort', 'pj:cav']);
  assert.equal(new Set(refs).size, refs.length, 'sans doublon');
  assert.deepEqual(impactRefs(camp, 'haut', { a: 3, b: 3 }, 1), ['p:haut']);
});

test('planMjMessage : mj.impactQuery et mj.impactCancel acceptés en version 3, ignorés en version 2', async () => {
  const { planMjMessage } = await import('../js/app/mjLink.js');
  const camp = impactCampaign([lie('cav', 'pj:cav', { a: 2, b: 3 }, { levelId: 'haut' })]);
  const query = { queryId: 'q1', label: 'Boule de feu', radiusCells: 3, casterRef: 'pj:cav' };
  assert.deepEqual(planMjMessage(camp, msg('mj.impactQuery', query)), [
    { op: 'impactQuery', query: { queryId: 'q1', label: 'Boule de feu', radiusCells: 3, casterRef: 'pj:cav', casterLevelId: 'haut' } },
  ]);
  assert.deepEqual(planMjMessage(camp, msg('mj.impactQuery', { ...query, queryId: 7, casterRef: null })), [
    { op: 'impactQuery', query: { queryId: 7, label: 'Boule de feu', radiusCells: 3, casterRef: null, casterLevelId: null } },
  ], 'sans lanceur posé : l’écran MJ prend l’étage affiché');
  assert.deepEqual(planMjMessage(camp, msg('mj.impactCancel', { queryId: 'q1' })), [{ op: 'impactCancel', queryId: 'q1' }]);
  assert.deepEqual(planMjMessage(camp, { ...msg('mj.impactQuery', query), v: 2 }), [], 'version 2 ignorée');
  assert.deepEqual(planMjMessage(camp, { ...msg('mj.impactCancel', { queryId: 'q1' }), v: 2 }), [], 'version 2 ignorée');
  assert.deepEqual(planMjMessage(camp, msg('mj.impactQuery', { ...query, radiusCells: -1 })), [], 'rayon négatif refusé');
  assert.deepEqual(planMjMessage(camp, msg('mj.impactQuery', { ...query, queryId: undefined })), [], 'queryId requis');
  const long = planMjMessage(camp, msg('mj.impactQuery', { ...query, label: 'x'.repeat(60) }));
  assert.equal(/** @type {any} */ (long[0]).query.label.length, 40, 'label borné à 40 caractères');
});

test('mjLink : canal — une demande, une seule réponse ; remplacée → cancelled ; mj.impactCancel → rien', async () => {
  const camp = impactCampaign([lie('g1', 'p:g1', { a: 4, b: 3 }), lie('cav', 'pj:cav', { a: 2, b: 3 })]);
  const { link, channel } = await openLink({ campaign: () => camp });
  /** @type {any[]} */ const armed = [];
  link.subscribeImpact((/** @type {any} */ q) => armed.push(q));
  const impacts = () => FakeChannel.sent.filter((m) => m.type === 'map.impact').map((m) => m.payload);

  channel.deliver(msg('mj.impactQuery', { queryId: 'q1', label: 'Boule de feu', radiusCells: 1, casterRef: 'pj:cav' }));
  assert.equal(link.impact()?.queryId, 'q1');
  assert.equal(link.impact()?.levelId, 'rdc');
  assert.deepEqual(armed.map((q) => q?.queryId ?? null), ['q1']);
  const answer = link.answerImpact({ a: 3, b: 3 });
  assert.deepEqual(answer?.refs, ['p:g1', 'pj:cav']);
  assert.deepEqual(impacts(), [{ queryId: 'q1', levelId: 'rdc', cell: { a: 3, b: 3 }, refs: ['p:g1', 'pj:cav'] }]);
  assert.equal(link.answerImpact({ a: 3, b: 3 }), null, 'une seule réponse par demande');
  assert.equal(link.cancelImpact(), false);
  assert.equal(impacts().length, 1);

  channel.deliver(msg('mj.impactQuery', { queryId: 'q2', label: 'A', radiusCells: 1, casterRef: null }));
  channel.deliver(msg('mj.impactQuery', { queryId: 'q3', label: 'B', radiusCells: 2, casterRef: null }));
  assert.deepEqual(impacts().slice(1), [{ queryId: 'q2', cancelled: true }], 'la demande remplacée est annulée');
  channel.deliver(msg('mj.impactCancel', { queryId: 'q2' }));
  assert.equal(link.impact()?.queryId, 'q3', 'impactCancel d’une autre demande : sans effet');
  channel.deliver(msg('mj.impactCancel', { queryId: 'q3' }));
  assert.equal(link.impact(), null);
  assert.equal(armed.at(-1), null, 'l’écran MJ quitte le mode');
  assert.equal(impacts().length, 2, 'mj.impactCancel : aucune réponse');

  channel.deliver(msg('mj.impactQuery', { queryId: 'q4', label: 'C', radiusCells: 0, casterRef: null }));
  assert.equal(link.cancelImpact(), true);
  assert.deepEqual(impacts().at(-1), { queryId: 'q4', cancelled: true });
  assert.equal(link.cancelImpact(), false, 'une seule réponse');
  assert.equal(impacts().length, 3);
});

// ── Attaque (contrat §9.3, arbitrage du mainteneur du 27/11/2026) ──────────────────────────────
//
// `fx.attack { attackerRef, targetRef, outcome, damage? }` entre par la liaison et ressort vers la
// tablette en `attack { from, to, levelId, outcome, damage? }` (CdC §7) : des CASES, jamais de `ref`
// de l'outil MJ, jamais de pixels. Même transformation que `fx.wound` / `fx.death` → `fx`.

const niveauHaut = createLevel({ id: 'haut', widthCells: 12, heightCells: 12 });
/** @param {any[]} tokens */
const campagneAttaque = (tokens) => createCampaign({ levels: [level, niveauHaut], tokens });
const ATTACK_OUTCOMES = ['hit', 'miss', 'critical', 'parried', 'dodged'];

test('fx.attack : deux ref posés sur le même étage → une op attack portant les deux cases', async () => {
  const { planMjMessage } = await import('../js/app/mjLink.js');
  const campaign = campagneAttaque([
    lie('ulrika', 'pj:ulrika', { a: 2, b: 3 }),
    lie('gobelin', 'p:g9', { a: 5, b: 3 }),
  ]);
  const attaque = (/** @type {any} */ payload) => planMjMessage(campaign, msg('fx.attack', payload));

  assert.deepEqual(attaque({ attackerRef: 'pj:ulrika', targetRef: 'p:g9', outcome: 'hit' }), [
    { op: 'attack', from: { a: 2, b: 3 }, to: { a: 5, b: 3 }, levelId: 'rdc', outcome: 'hit', hidden: false },
  ], 'from = la case de l’attaquant, to = celle de la cible');

  // Les CINQ issues sont acceptées : la table doit voir pourquoi un coup n'a pas porté.
  for (const outcome of ATTACK_OUTCOMES) {
    const [op] = attaque({ attackerRef: 'pj:ulrika', targetRef: 'p:g9', outcome });
    assert.equal(/** @type {any} */ (op)?.outcome, outcome, `issue ${outcome} acceptée`);
  }

  // `damage` est optionnel : absent, la carte ne chiffre rien — et le champ n'existe pas.
  const [sansDegats] = attaque({ attackerRef: 'pj:ulrika', targetRef: 'p:g9', outcome: 'hit' });
  assert.ok(!('damage' in /** @type {any} */ (sansDegats)), 'pas de damage inventé');
  const [avecDegats] = attaque({ attackerRef: 'pj:ulrika', targetRef: 'p:g9', outcome: 'critical', damage: 7 });
  assert.equal(/** @type {any} */ (avecDegats).damage, 7);

  // ⛔ Un chiffre aberrant n'escamote PAS l'attaque : l'issue est ce qui compte, le nombre est un
  // ornement. On le laisse tomber, on ne refuse pas le coup.
  for (const damage of [0, -3, Number.NaN, '7', null]) {
    const [op] = attaque({ attackerRef: 'pj:ulrika', targetRef: 'p:g9', outcome: 'hit', damage });
    assert.equal(/** @type {any} */ (op)?.op, 'attack', `damage ${String(damage)} : l’attaque reste montrée`);
    assert.ok(!('damage' in /** @type {any} */ (op)), `damage ${String(damage)} : non chiffré`);
  }
});

test('fx.attack : monture fusionnée — la ref de la monture désigne le pion du cavalier', async () => {
  const { planMjMessage } = await import('../js/app/mjLink.js');
  const campaign = campagneAttaque([
    lie('cav', 'pj:c9', { a: 3, b: 2 }, { sizeCells: 2, mounted: true, rider: /** @type {any} */ ({ ref: 'p:m1', label: 'Destrier', imageUrl: null }) }),
    lie('gobelin', 'p:g9', { a: 7, b: 2 }),
  ]);
  assert.deepEqual(planMjMessage(campaign, msg('fx.attack', { attackerRef: 'p:m1', targetRef: 'p:g9', outcome: 'hit' })), [
    { op: 'attack', from: { a: 3, b: 2 }, to: { a: 7, b: 2 }, levelId: 'rdc', outcome: 'hit', hidden: false },
  ]);
});

test('fx.attack : issue inconnue, ref inconnu, non posé, étages différents ou payload malformé ne produisent rien', async () => {
  const { planMjMessage } = await import('../js/app/mjLink.js');
  const enReserve = lie('reserve', 'p:res', { a: 0, b: 0 });
  const campaign = {
    ...campagneAttaque([
      lie('ulrika', 'pj:ulrika', { a: 2, b: 3 }),
      lie('gobelin', 'p:g9', { a: 5, b: 3 }),
      lie('haut', 'p:haut', { a: 4, b: 4 }, { levelId: 'haut' }),
      { ...createToken({ id: 'libre', levelId: 'rdc', cell: { a: 6, b: 6 } }) },
    ]),
    reserve: [enReserve],
  };
  const rien = (/** @type {any} */ payload, /** @type {string} */ pourquoi) =>
    assert.deepEqual(planMjMessage(/** @type {any} */ (campaign), msg('fx.attack', payload)), [], pourquoi);

  rien({ attackerRef: 'pj:ulrika', targetRef: 'p:g9', outcome: 'fumble' }, 'fumble n’est pas une issue : il se lit comme un miss, côté outil MJ');
  rien({ attackerRef: 'pj:ulrika', targetRef: 'p:g9', outcome: 'HIT' }, 'issue sensible à la casse');
  rien({ attackerRef: 'pj:ulrika', targetRef: 'p:g9' }, 'issue absente');
  rien({ attackerRef: 'pj:ulrika', targetRef: 'p:inconnu', outcome: 'hit' }, 'cible inconnue');
  rien({ attackerRef: 'p:inconnu', targetRef: 'p:g9', outcome: 'hit' }, 'attaquant inconnu');
  rien({ attackerRef: 'pj:ulrika', targetRef: 'p:res', outcome: 'hit' }, 'une cible en réserve n’est pas sur le plateau');
  rien({ attackerRef: 'pj:ulrika', targetRef: 'p:haut', outcome: 'hit' }, 'étages différents : un trajet n’a pas de sens');
  rien({ attackerRef: 'pj:ulrika', targetRef: 'pj:ulrika', outcome: 'hit' }, 'attaquant et cible confondus');
  rien({ attackerRef: 'pj:ulrika', outcome: 'hit' }, 'cible absente');
  rien(null, 'payload absent');
});

test('fx.attack : précisions reprises des seules listes fermées ; un pion caché ou d’ailleurs n’entre pas dans `others`', async () => {
  const { planMjMessage } = await import('../js/app/mjLink.js');
  const campaign = campagneAttaque([
    lie('ulrika', 'pj:ulrika', { a: 2, b: 3 }), lie('g9', 'p:g9', { a: 5, b: 3 }), lie('vu', 'p:vu', { a: 5, b: 4 }),
    lie('emb', 'p:emb', { a: 6, b: 4 }, { hidden: true }), lie('haut', 'p:haut', { a: 1, b: 1 }, { levelId: 'haut' }),
  ]);
  const attaque = (/** @type {any} */ plus) => /** @type {any} */ (planMjMessage(campaign, msg('fx.attack', { attackerRef: 'pj:ulrika', targetRef: 'p:g9', outcome: 'hit', ...plus }))[0]);
  const nu = attaque({});
  for (const plus of [{ weapon: 'Arc' }, { weapon: 3 }, { move: 'toString' }, { mishap: true }, { others: 'p:vu' }, { others: [null, {}, { ref: 'p:inconnu' }] }]) {
    assert.deepEqual(attaque(plus), nu, `${JSON.stringify(plus)} : le coup reste, la précision tombe`);
  }
  const op = attaque({ weapon: 'bomb', others: ['p:vu', 'p:emb', 'p:haut', 'pj:ulrika', 'p:g9'].map((ref) => ({ ref, damage: 3 })) });
  assert.equal(op.weapon, 'bomb');
  assert.deepEqual(op.others, [{ cell: { a: 5, b: 4 }, damage: 3 }]);
});

test('fx.attack : une extrémité cachée ne part pas vers la tablette, l’écran MJ la joue quand même', async () => {
  const { planMjMessage, executeMjOperations } = await import('../js/app/mjLink.js');
  const storeModule = await import('../js/state/store.js');
  /** @type {[string, any][]} */ const published = [];
  /** @type {any[]} */ const joues = [];
  const deps = {
    store: storeModule,
    publish: (/** @type {string} */ type, /** @type {any} */ payload) => { published.push([type, payload]); },
    createToken,
    newTokenId: () => 'x',
    trace: { levelId: 'rdc', cell: { a: 0, b: 0 } },
    playAttack: (/** @type {any} */ op) => joues.push(op),
  };
  const campaign = campagneAttaque([
    lie('ulrika', 'pj:ulrika', { a: 2, b: 3 }),
    lie('gobelin', 'p:g9', { a: 5, b: 3 }),
    lie('embusque', 'p:emb', { a: 9, b: 3 }, { hidden: true }),
  ]);
  storeModule.loadCampaign(campaign);
  const run = (/** @type {any} */ payload) => executeMjOperations(planMjMessage(campaign, msg('fx.attack', payload)), /** @type {any} */ (deps));

  run({ attackerRef: 'pj:ulrika', targetRef: 'p:g9', outcome: 'parried', damage: 0 });
  assert.deepEqual(published, [['attack', { from: { a: 2, b: 3 }, to: { a: 5, b: 3 }, levelId: 'rdc', outcome: 'parried' }]],
    'la tablette reçoit des cases, jamais de ref ; damage 0 n’est pas chiffré');
  assert.equal(joues.length, 1, 'l’écran MJ joue l’attaque');

  run({ attackerRef: 'p:emb', targetRef: 'p:g9', outcome: 'hit' });
  assert.equal(published.length, 1, 'attaquant caché : rien ne part vers la tablette');
  assert.equal(joues.length, 2, 'l’écran MJ voit toujours tout (contrat §9)');
  run({ attackerRef: 'pj:ulrika', targetRef: 'p:emb', outcome: 'hit' });
  assert.equal(published.length, 1, 'cible cachée : rien ne part vers la tablette');
  assert.equal(joues.length, 3);

  // Rien n'est persisté ni rejoué : une attaque ne laisse aucune trace dans la campagne.
  assert.deepEqual(storeModule.getCampaign()?.tokens.map((t) => t.cell), campaign.tokens.map((t) => t.cell));
});

test('fx.attack : un message périmé est ignoré, comme fx.wound et fx.death', async () => {
  const campaign = campagneAttaque([
    lie('ulrika', 'pj:ulrika', { a: 2, b: 3 }),
    lie('gobelin', 'p:g9', { a: 5, b: 3 }),
  ]);
  const { channel, published } = await openLink({ campaign: () => campaign });
  const attaque = msg('fx.attack', { attackerRef: 'pj:ulrika', targetRef: 'p:g9', outcome: 'hit' });

  channel.deliver(attaque);
  assert.equal(published.filter(([type]) => type === 'attack').length, 1, 'message frais : republié');
  // 30 s de retard : l'attaque a eu lieu il y a trop longtemps pour être montrée maintenant.
  channel.deliver({ ...attaque, at: -30_000 });
  assert.equal(published.filter(([type]) => type === 'attack').length, 1, 'message périmé : ignoré');
});

// ── Sort (contrat §9.4) ────────────────────────────────────────────────────────────────────────

test('fx.spell : cases seulement, valeurs hors liste lâchées, cible cachée ou d’ailleurs écartée', async () => {
  const { planMjMessage, executeMjOperations } = await import('../js/app/mjLink.js');
  const campaign = campagneAttaque([
    lie('mage', 'pj:mage', { a: 2, b: 3 }), lie('g9', 'p:g9', { a: 5, b: 3 }), lie('emb', 'p:emb', { a: 6, b: 4 }, { hidden: true }),
    lie('haut', 'p:haut', { a: 1, b: 1 }, { levelId: 'haut' }),
  ]);
  /** Ce que la tablette reçoit. @param {any} payload */
  const recu = (payload) => {
    /** @type {any[]} */ const publies = [];
    executeMjOperations(planMjMessage(campaign, msg('fx.spell', { casterRef: 'pj:mage', outcome: 'cast', ...payload })),
      /** @type {any} */ ({ publish: (/** @type {string} */ type, /** @type {any} */ p) => publies.push([type, p]) }));
    return publies;
  };
  const nu = { kind: 'spell', levelId: 'rdc', from: { a: 2, b: 3 }, outcome: 'cast' };
  assert.deepEqual(recu({}), [['fx', nu]]);
  assert.deepEqual(recu({ domain: 'Aqshy', form: 'toString', mishap: true, impactId: 'q9' }), [['fx', nu]], 'hors liste : le sort reste, la précision tombe');
  assert.deepEqual(recu({ domain: 'fire', targets: ['p:g9', 'p:emb', 'p:haut', 'p:inconnu'].map((ref) => ({ ref, damage: 3 })) }),
    [['fx', { ...nu, domain: 'fire', targets: [{ cell: { a: 5, b: 3 }, damage: 3 }] }]]);
  assert.deepEqual(recu({ targets: [{ ref: 'p:emb' }] }), [], 'seule cible cachée : rien ne part');
  assert.deepEqual(recu({ casterRef: 'p:emb', targets: [{ ref: 'p:g9' }] }), [], 'lanceur caché : rien ne part');
  assert.deepEqual(recu({ casterRef: 'p:inconnu' }), []);
});

test('fx.spell : le point validé par le MJ donne la case et le rayon ; un autre identifiant ou un message périmé, rien', async () => {
  const campaign = campagneAttaque([lie('mage', 'pj:mage', { a: 2, b: 3 })]);
  const { channel, published, link } = await openLink({ campaign: () => campaign });
  channel.deliver(msg('mj.impactQuery', { queryId: 'q1', label: 'Zone', radiusCells: 2, casterRef: 'pj:mage' }));
  assert.ok(link.answerImpact({ a: 6, b: 5 }));
  const recus = () => published.filter(([type]) => type === 'fx').map(([, p]) => p.area);
  const sort = (/** @type {string} */ impactId) => msg('fx.spell', { casterRef: 'pj:mage', outcome: 'cast', form: 'area', impactId });
  channel.deliver(sort('q1'));
  channel.deliver(sort('q0'));
  assert.deepEqual(recus(), [{ cell: { a: 6, b: 5 }, radiusCells: 2 }, undefined]);
  channel.deliver({ ...sort('q1'), at: -30_000 });
  assert.equal(recus().length, 2, 'message périmé : ignoré');
});

// ── Auras déclarées par l'outil MJ (contrat §10.2, G-7 lot 3) ──────────────────────────────────
//
// Vrai store, canal factice : on regarde les gabarits du store, les messages publiés vers la tablette
// et `emitsLight` des pions — jamais un drapeau interne de la liaison.

/** @param {object} [patch] */
const aura = (patch = {}) => ({ auraId: 'a1', ref: 'p:g1', label: 'Cercle de feu', radiusCells: 3, kind: 'zone', ...patch });
const TORCHE = { range: 6, intensity: 1, color: '#ffdca8' };

/**
 * @param {any[]} tokens
 * @param {{ templates?: any[], reserve?: any[] }} [extra]
 */
const ouvrirAuras = async (tokens, extra = {}) => {
  const store = await import('../js/state/store.js');
  const { startMjLink } = await import('../js/app/mjLink.js');
  store.loadCampaign(createCampaign({ levels: [level], tokens, templates: extra.templates ?? [], reserve: extra.reserve ?? [] }));
  FakeChannel.sent = [];
  /** @type {[string, any][]} */ const published = [];
  const link = startMjLink({
    store: /** @type {any} */ (store),
    publish: (/** @type {string} */ type, /** @type {any} */ payload) => published.push([type, payload]),
    createToken,
    activeLevelId: () => null,
    sessionId: 's1',
    Channel: /** @type {any} */ (FakeChannel),
    now: () => 1000,
  });
  assert.ok(link);
  const channel = /** @type {FakeChannel} */ (FakeChannel.last);
  return {
    store, link, channel, published,
    templates: () => /** @type {any[]} */ (store.getCampaign()?.templates ?? []),
    template: (/** @type {string} */ id) => /** @type {any} */ (store.getCampaign()?.templates.find((t) => t.id === id)),
    token: (/** @type {string} */ id) => /** @type {any} */ ([...(store.getCampaign()?.tokens ?? []), ...(store.getCampaign()?.reserve ?? [])].find((t) => t.id === id)),
    onBoard: (/** @type {string} */ id) => Boolean(store.getCampaign()?.tokens.some((t) => t.id === id)),
    sent: (/** @type {string} */ type) => published.filter(([t]) => t === type).map(([, p]) => p),
  };
};

test('parseAura : normalise ; malformé → null ; obscures seulement pour darkness, total par défaut', async () => {
  const { parseAura, IMPACT_LABEL_MAX } = await import('../js/app/mjLink.js');
  assert.deepEqual(parseAura(aura()), { auraId: 'a1', ref: 'p:g1', label: 'Cercle de feu', radiusCells: 3, kind: 'zone', fixed: false });
  assert.equal(parseAura(aura({ label: 'x'.repeat(IMPACT_LABEL_MAX + 20) }))?.label.length, IMPACT_LABEL_MAX, 'libellé borné comme celui d’un point d’impact');
  assert.equal('obscures' in /** @type {any} */ (parseAura(aura({ obscures: 'partial' }))), false, 'zone : obscures ignoré');
  assert.equal('obscures' in /** @type {any} */ (parseAura(aura({ kind: 'light', obscures: 'partial' }))), false, 'lumière : obscures ignoré');
  assert.equal(parseAura(aura({ kind: 'darkness' }))?.obscures, 'total', 'défaut : total');
  assert.equal(parseAura(aura({ kind: 'darkness', obscures: 'partial' }))?.obscures, 'partial');
  assert.equal(parseAura(aura({ kind: 'darkness', obscures: 'bizarre' }))?.obscures, 'total', 'valeur inconnue : total');
  assert.equal(parseAura(aura({ fixed: true }))?.fixed, true);
  assert.equal(parseAura(aura({ fixed: 'oui' }))?.fixed, false, 'fixed vrai seulement s’il vaut true');
  for (const bad of [null, 'x', {}, aura({ auraId: '' }), aura({ auraId: 4 }), aura({ ref: '' }), aura({ ref: undefined }), aura({ label: undefined }),
    aura({ radiusCells: 0 }), aura({ radiusCells: -2 }), aura({ radiusCells: '3' }), aura({ radiusCells: NaN }), aura({ kind: 'feu' }), aura({ kind: undefined })]) {
    assert.equal(parseAura(bad), null, JSON.stringify(bad));
  }
});

test('aura zone : gabarit aura:<id> attaché au centre du pion, publié par template.place ; rejeu identique : rien', async () => {
  const h = await ouvrirAuras([lie('g1', 'p:g1', { a: 4, b: 3 })]);
  h.channel.deliver(msg('mj.aura', aura()));
  const { attachedTemplateOrigin } = await import('../js/render/layers/templates.js');
  const { gridFor } = await import('../js/grid/index.js');
  assert.deepEqual(h.templates(), [{
    id: 'aura:a1', levelId: 'rdc', shape: 'circle', origin: attachedTemplateOrigin(h.token('g1'), gridFor(level), 1000), radiusCells: 3,
    directionDeg: 0, color: '#f59e0b', visibleToPlayers: true, attachedTo: 'g1',
  }]);
  assert.deepEqual(h.sent('template.place'), [{ template: h.templates()[0] }], 'une seule publication, le gabarit entier');
  const avant = h.published.length;
  h.channel.deliver(msg('mj.aura', aura()));
  h.channel.deliver(msg('mj.aura', aura()));
  assert.equal(h.published.length, avant, 'rejeu identique : aucune publication');
  assert.equal(h.templates().length, 1);
  h.link.close();
});

test('aura darkness : couleur des ténèbres, obscures total par défaut ou partial ; un message malformé ne produit rien', async () => {
  const h = await ouvrirAuras([lie('g1', 'p:g1', { a: 4, b: 3 }), lie('g2', 'p:g2', { a: 8, b: 8 })]);
  h.channel.deliver(msg('mj.aura', aura({ kind: 'darkness' })));
  h.channel.deliver(msg('mj.aura', aura({ auraId: 'a2', ref: 'p:g2', kind: 'darkness', obscures: 'partial' })));
  assert.equal(h.template('aura:a1').color, '#3b1d5e');
  assert.equal(h.template('aura:a1').obscures, 'total');
  assert.equal(h.template('aura:a2').obscures, 'partial');
  const avant = h.published.length;
  h.channel.deliver(msg('mj.aura', aura({ auraId: 'a3', radiusCells: 0 })));
  h.channel.deliver(msg('mj.aura', { auraId: 'a4' }));
  assert.equal(h.templates().length, 2);
  assert.equal(h.published.length, avant);
  h.link.close();
});

test('aura fixed : posée libre au centre du pion, invisible des joueurs si le pion est caché', async () => {
  const h = await ouvrirAuras([lie('g1', 'p:g1', { a: 4, b: 3 }), lie('g2', 'p:g2', { a: 8, b: 8 }, { hidden: true })]);
  h.channel.deliver(msg('mj.aura', aura({ fixed: true })));
  h.channel.deliver(msg('mj.aura', aura({ auraId: 'a2', ref: 'p:g2', fixed: true })));
  h.channel.deliver(msg('mj.aura', aura({ auraId: 'a3', ref: 'p:g2' })));
  const { attachedTemplateOrigin } = await import('../js/render/layers/templates.js');
  const { gridFor } = await import('../js/grid/index.js');
  assert.equal('attachedTo' in h.template('aura:a1'), false, 'fixe : pas d’attache');
  assert.deepEqual(h.template('aura:a1').origin, attachedTemplateOrigin(h.token('g1'), gridFor(level), 1000));
  assert.equal(h.template('aura:a1').visibleToPlayers, true);
  assert.equal(h.template('aura:a2').visibleToPlayers, false, 'fixe sur pion caché : invisible des joueurs');
  assert.equal(h.template('aura:a3').visibleToPlayers, true, 'attachée : le rendu masque déjà la zone d’un pion caché');
  assert.equal(h.template('aura:a3').attachedTo, 'g2');
  h.link.close();
});

test('aura : contenu changé → gabarit mis à jour en gardant attache, couleur et visibilité du MJ', async () => {
  const h = await ouvrirAuras([lie('g1', 'p:g1', { a: 4, b: 3 })]);
  h.channel.deliver(msg('mj.aura', aura({ kind: 'darkness' })));
  // Le MJ détache, recolore et cache la zone, et passe ses ténèbres en partielles.
  const retouche = { ...h.template('aura:a1'), color: '#112233', visibleToPlayers: false, obscures: 'partial' };
  delete retouche.attachedTo;
  h.store.placeTemplate(retouche);
  // Rien n'a changé dans l'aura : ses réglages à lui tiennent.
  h.channel.deliver(msg('mj.aura', aura({ kind: 'darkness' })));
  assert.deepEqual(h.template('aura:a1'), retouche, 'rejeu identique : le MJ garde ses réglages (ténèbres comprises)');
  // Rayon et ténèbres changés par l'outil MJ.
  h.channel.deliver(msg('mj.aura', aura({ kind: 'darkness', radiusCells: 5, obscures: 'total' })));
  assert.deepEqual(h.template('aura:a1'), { ...retouche, radiusCells: 5, obscures: 'total' });
  assert.deepEqual(h.sent('template.place').at(-1), { template: h.template('aura:a1') });
  // Nature changée : plus de ténèbres.
  h.channel.deliver(msg('mj.aura', aura({ kind: 'zone', radiusCells: 5 })));
  assert.equal('obscures' in h.template('aura:a1'), false);
  assert.equal(h.template('aura:a1').color, '#112233');
  h.link.close();
});

test('aura : gabarit aura: déjà dans la campagne (F5) adopté tel quel — rayon et ténèbres seuls réalignés', async () => {
  const reste = { id: 'aura:a1', levelId: 'rdc', shape: 'circle', origin: { x: 77, y: 88 }, radiusCells: 2, directionDeg: 0, color: '#abcdef', visibleToPlayers: false, obscures: 'partial' };
  const h = await ouvrirAuras([lie('g1', 'p:g1', { a: 4, b: 3 })], { templates: [reste] });
  h.channel.deliver(msg('mj.snapshot', { tokens: [{ ref: 'p:g1', label: 'g1' }], auras: [aura({ kind: 'darkness', radiusCells: 4 })] }));
  assert.deepEqual(h.template('aura:a1'), { ...reste, radiusCells: 4, obscures: 'total' }, 'ni réattaché, ni recentré, ni recoloré');
  assert.equal(h.templates().length, 1);
  assert.equal(h.sent('template.place').length, 1, 'un seul gabarit republié');
  h.link.close();
});

test('aura : effacée ou détachée par le MJ, elle n’est pas remise ; pion rangé puis reposé, elle revient', async () => {
  const h = await ouvrirAuras([lie('g1', 'p:g1', { a: 4, b: 3 }), lie('g2', 'p:g2', { a: 8, b: 8 })]);
  h.channel.deliver(msg('mj.aura', aura()));
  h.channel.deliver(msg('mj.aura', aura({ auraId: 'a2', ref: 'p:g2' })));
  // Effacée à la main : ni un rejeu, ni un déplacement du pion, ni un instantané ne la remettent.
  h.store.removeTemplate('aura:a1');
  h.channel.deliver(msg('mj.aura', aura()));
  h.store.moveTokenToCell('g1', { a: 5, b: 5 });
  h.channel.deliver(msg('mj.snapshot', { tokens: [{ ref: 'p:g1', label: 'g1' }, { ref: 'p:g2', label: 'g2' }] }));
  assert.equal(h.template('aura:a1'), undefined, 'effacée par le MJ : pas remise tant que le pion reste sur le plateau');
  // Détachée à la main.
  const libre = { ...h.template('aura:a2') };
  delete libre.attachedTo;
  h.store.placeTemplate(libre);
  h.channel.deliver(msg('mj.aura', aura({ auraId: 'a2', ref: 'p:g2' })));
  h.store.moveTokenToCell('g2', { a: 9, b: 9 });
  assert.deepEqual(h.template('aura:a2'), libre, 'détachée : elle reste telle que le MJ l’a laissée');
  // Rangé (geste « mettre en réserve » : sa zone attachée part avec lui) puis reposé : l'aura revient.
  h.channel.deliver(msg('mj.aura', aura({ auraId: 'a3', ref: 'p:g1', label: 'Seconde' })));
  assert.equal(h.template('aura:a3')?.attachedTo, 'g1', 'posée normalement tant que g1 est sur le plateau');
  h.store.removeTemplatesAttachedTo('g1');
  const cellule = h.token('g1').cell;
  h.store.reserveToken('g1');
  assert.equal(h.template('aura:a3'), undefined, 'pion en réserve : elle attend');
  h.store.placeTokenFromReserve('g1', 'rdc', cellule);
  assert.equal(h.template('aura:a3')?.attachedTo, 'g1', 'pion reposé : l’aura revient');
  assert.equal(h.sent('template.place').at(-1).template.id, 'aura:a3');
  assert.equal(h.template('aura:a1')?.attachedTo, 'g1', 'celle que le MJ avait effacée revient aussi : le pion a quitté le plateau entre-temps');
  h.link.close();
});

test('aura : pion pas encore posé (réserve) → elle attend et se dessine à la pose', async () => {
  const h = await ouvrirAuras([], { reserve: [lie('g1', 'p:g1', { a: 0, b: 0 })] });
  h.channel.deliver(msg('mj.aura', aura()));
  assert.deepEqual(h.templates(), []);
  assert.equal(h.published.length, 0);
  h.store.placeTokenFromReserve('g1', 'rdc', { a: 6, b: 6 });
  assert.equal(h.template('aura:a1')?.attachedTo, 'g1');
  assert.deepEqual(h.sent('template.place').map((p) => p.template.id), ['aura:a1']);
  h.link.close();
});

test('aura : monture fusionnée → son aura passe au cavalier ; séparée → elle revient à la monture ; attache du MJ ailleurs respectée', async () => {
  const cav = { ...lie('cav', 'pj:c9', { a: 3, b: 4 }), kind: /** @type {const} */ ('pc'), camp: /** @type {const} */ ('pj') };
  const mon = lie('mon', 'p:m1', { a: 4, b: 4 });
  const h = await ouvrirAuras([cav, mon]);
  h.channel.deliver(msg('mj.aura', aura({ auraId: 'm', ref: 'p:m1' })));
  assert.equal(h.template('aura:m').attachedTo, 'mon');
  h.channel.deliver(msg('token.state', cavalierEtat({ mounted: true, rider: montureEtat })));
  assert.equal(h.onBoard('mon'), false, 'la monture a quitté le plateau');
  assert.equal(h.template('aura:m').attachedTo, 'cav', 'l’aura de la monture entoure le cavalier');
  assert.equal(h.templates().length, 1);
  assert.equal(h.sent('template.place').at(-1).template.attachedTo, 'cav');
  h.channel.deliver(msg('token.state', cavalierEtat({ mounted: false, rider: null })));
  h.channel.deliver(msg('mount.split', { riderRef: 'pj:c9', mountRef: 'p:m1' }));
  assert.equal(h.onBoard('mon'), true, 'la monture est revenue');
  assert.equal(h.template('aura:m').attachedTo, 'mon', 'séparée : l’aura reprend sa monture');
  // Détachée puis rattachée au cavalier par le MJ : la prochaine fusion ne la déplace pas (elle n'est plus à l'ancien porteur).
  h.store.placeTemplate({ ...h.template('aura:m'), attachedTo: 'cav' });
  h.channel.deliver(msg('token.state', cavalierEtat({ mounted: true, rider: montureEtat })));
  assert.equal(h.template('aura:m').attachedTo, 'cav');
  h.link.close();
});

test('mj.auraEnd : retire le gabarit même détaché ou fixe, template.remove seulement si le store a retiré ; gabarit sans préfixe jamais touché', async () => {
  const libre = { id: 'template-1', levelId: 'rdc', shape: 'circle', origin: { x: 10, y: 10 }, radiusCells: 2, directionDeg: 0, color: '#ef4444', visibleToPlayers: true };
  const h = await ouvrirAuras([lie('g1', 'p:g1', { a: 4, b: 3 })], { templates: [libre] });
  h.channel.deliver(msg('mj.aura', aura()));
  h.channel.deliver(msg('mj.aura', aura({ auraId: 'f', fixed: true })));
  const detache = { ...h.template('aura:a1') };
  delete detache.attachedTo;
  h.store.placeTemplate(detache);
  h.channel.deliver(msg('mj.auraEnd', { auraId: 'a1' }));
  h.channel.deliver(msg('mj.auraEnd', { auraId: 'f' }));
  assert.deepEqual(h.templates().map((t) => t.id), ['template-1']);
  assert.deepEqual(h.sent('template.remove'), [{ templateId: 'aura:a1' }, { templateId: 'aura:f' }]);
  h.channel.deliver(msg('mj.auraEnd', { auraId: 'a1' }));
  h.channel.deliver(msg('mj.auraEnd', { auraId: 'inconnue' }));
  h.channel.deliver(msg('mj.auraEnd', { auraId: 7 }));
  assert.equal(h.sent('template.remove').length, 2, 'aura inconnue ou déjà finie : rien publié');
  h.channel.deliver(msg('mj.auraEnd', { auraId: 'template-1' }));
  assert.equal(h.templates().length, 1, 'un gabarit sans préfixe aura: n’est jamais touché');
  // Terminée, elle ne revient pas sur un message d'un autre sujet.
  h.channel.deliver(msg('token.state', { ref: 'p:g1', label: 'Gobelin' }));
  assert.deepEqual(h.templates().map((t) => t.id), ['template-1']);
  h.link.close();
});

test('mj.snapshot : pose les auras manquantes, retire celles qui n’y sont plus et les aura:* inconnues ; sans champ auras, rien n’est touché', async () => {
  const libre = { id: 'template-1', levelId: 'rdc', shape: 'circle', origin: { x: 10, y: 10 }, radiusCells: 2, directionDeg: 0, color: '#ef4444', visibleToPlayers: true };
  const inconnue = { ...libre, id: 'aura:orpheline', color: '#f59e0b' };
  const h = await ouvrirAuras([lie('g1', 'p:g1', { a: 4, b: 3 })], { templates: [libre, inconnue] });
  const etats = [{ ref: 'p:g1', label: 'g1' }];
  h.channel.deliver(msg('mj.snapshot', { tokens: etats }));
  assert.deepEqual(h.templates().map((t) => t.id), ['template-1', 'aura:orpheline'], 'sans champ auras : aucune aura touchée');
  assert.equal(h.published.filter(([t]) => t.startsWith('template.')).length, 0);
  h.channel.deliver(msg('mj.snapshot', { tokens: etats, auras: [aura(), aura({ auraId: 'b', radiusCells: 2, kind: 'darkness' }), { auraId: 'mal' }] }));
  assert.deepEqual(h.templates().map((t) => t.id).sort(), ['aura:a1', 'aura:b', 'template-1'], 'posées ; l’orpheline balayée ; l’entrée malformée ignorée');
  assert.deepEqual(h.sent('template.remove'), [{ templateId: 'aura:orpheline' }]);
  h.channel.deliver(msg('mj.snapshot', { tokens: etats, auras: [aura()] }));
  assert.deepEqual(h.templates().map((t) => t.id).sort(), ['aura:a1', 'template-1'], 'finie pendant que la carte était fermée : retirée');
  h.channel.deliver(msg('mj.snapshot', { tokens: etats, auras: [] }));
  assert.deepEqual(h.templates().map((t) => t.id), ['template-1']);
  h.link.close();
});

test('aura light : emitsLight d’une torche réglée (portée bornée), lightAura mémorisé, seul emitsLight voyage vers la tablette', async () => {
  const { VISION_MAX_RANGE_CELLS } = await import('../js/core/constants.js');
  const h = await ouvrirAuras([lie('g1', 'p:g1', { a: 4, b: 3 })]);
  h.channel.deliver(msg('mj.aura', aura({ kind: 'light', radiusCells: 4 })));
  assert.deepEqual(h.token('g1').emitsLight, { ...TORCHE, range: 4 });
  assert.deepEqual(h.token('g1').lightAura, { auraId: 'a1', set: { ...TORCHE, range: 4 }, before: null });
  assert.deepEqual(h.templates(), [], 'une lumière ne pose aucun gabarit');
  assert.deepEqual(h.sent('token.update'), [{ tokenId: 'g1', patch: { emitsLight: { ...TORCHE, range: 4 } } }]);
  assert.equal(JSON.stringify(h.published).includes('lightAura'), false, 'lightAura ne part jamais');
  const avant = h.published.length;
  h.channel.deliver(msg('mj.aura', aura({ kind: 'light', radiusCells: 4 })));
  assert.equal(h.published.length, avant, 'rejeu identique : rien');
  h.channel.deliver(msg('mj.aura', aura({ kind: 'light', radiusCells: 500 })));
  assert.equal(h.token('g1').emitsLight.range, VISION_MAX_RANGE_CELLS, 'portée bornée');
  // Fin : la lumière d'avant revient (ici aucune).
  h.channel.deliver(msg('mj.auraEnd', { auraId: 'a1' }));
  assert.equal(h.token('g1').emitsLight, null);
  assert.equal('lightAura' in h.token('g1'), false);
  assert.deepEqual(h.sent('token.update').at(-1), { tokenId: 'g1', patch: { emitsLight: null } });
  h.link.close();
});

test('aura light : la torche d’avant est rendue à la fin ; changée ou éteinte par le MJ, elle n’est ni rallumée ni écrasée', async () => {
  const torche = { range: 1, intensity: 0.5, color: '#ff0000' };
  const h = await ouvrirAuras([lie('g1', 'p:g1', { a: 4, b: 3 }, { emitsLight: torche }), lie('g2', 'p:g2', { a: 8, b: 8 }, { emitsLight: torche }), lie('g3', 'p:g3', { a: 1, b: 8 }, { emitsLight: torche })]);
  const ids = [['a1', 'p:g1'], ['a2', 'p:g2'], ['a3', 'p:g3']];
  for (const [id, ref] of ids) h.channel.deliver(msg('mj.aura', aura({ auraId: id, ref, kind: 'light', radiusCells: 3 })));
  assert.deepEqual(h.token('g1').lightAura.before, torche);
  // g2 : le MJ éteint la lumière ; g3 : il la change.
  h.store.updateToken('g2', { emitsLight: null });
  const autre = { range: 2, intensity: 1, color: '#00ff00' };
  h.store.updateToken('g3', { emitsLight: autre });
  const avant = h.published.length;
  for (const [id, ref] of ids) h.channel.deliver(msg('mj.aura', aura({ auraId: id, ref, kind: 'light', radiusCells: 3 })));
  assert.equal(h.published.length, avant);
  assert.equal(h.token('g2').emitsLight, null, 'éteinte par le MJ : pas rallumée');
  assert.deepEqual(h.token('g3').emitsLight, autre);
  // L'outil MJ agrandit les trois auras : g1 (lumière encore la sienne) suit, g2 et g3 gardent ce que le MJ a mis.
  for (const [id, ref] of ids) h.channel.deliver(msg('mj.aura', aura({ auraId: id, ref, kind: 'light', radiusCells: 5 })));
  assert.equal(h.token('g1').emitsLight.range, 5);
  assert.equal(h.token('g2').emitsLight, null, 'éteinte par le MJ : toujours pas rallumée, même si l’aura change');
  assert.deepEqual(h.token('g3').emitsLight, autre, 'changée par le MJ : pas écrasée par l’aura qui change');
  for (const [id] of ids) h.channel.deliver(msg('mj.auraEnd', { auraId: id }));
  assert.deepEqual(h.token('g1').emitsLight, torche, 'la torche d’avant est rendue');
  assert.equal(h.token('g2').emitsLight, null, 'éteinte : elle reste éteinte');
  assert.deepEqual(h.token('g3').emitsLight, autre, 'changée : la lumière du MJ reste');
  for (const id of ['g1', 'g2', 'g3']) assert.equal('lightAura' in h.token(id), false);
  h.link.close();
});

test('aura light : plusieurs sur un pion → la plus grande éclaire, before reste celui d’origine, la suivante prend le relais', async () => {
  const torche = { range: 1, intensity: 0.5, color: '#ff0000' };
  const h = await ouvrirAuras([lie('g1', 'p:g1', { a: 4, b: 3 }, { emitsLight: torche })]);
  h.channel.deliver(msg('mj.aura', aura({ auraId: 'p', kind: 'light', radiusCells: 2 })));
  h.channel.deliver(msg('mj.aura', aura({ auraId: 'g', kind: 'light', radiusCells: 5 })));
  assert.equal(h.token('g1').emitsLight.range, 5, 'la plus grande');
  assert.deepEqual(h.token('g1').lightAura.before, torche, 'before : la lumière d’origine, pas celle de la petite aura');
  h.channel.deliver(msg('mj.aura', aura({ auraId: 'm', kind: 'light', radiusCells: 3 })));
  assert.equal(h.token('g1').emitsLight.range, 5);
  h.channel.deliver(msg('mj.auraEnd', { auraId: 'g' }));
  assert.equal(h.token('g1').emitsLight.range, 3, 'la suivante prend le relais');
  assert.deepEqual(h.token('g1').lightAura.before, torche);
  h.channel.deliver(msg('mj.auraEnd', { auraId: 'm' }));
  assert.equal(h.token('g1').emitsLight.range, 2);
  h.channel.deliver(msg('mj.auraEnd', { auraId: 'p' }));
  assert.deepEqual(h.token('g1').emitsLight, torche);
  h.link.close();
});

test('aura light : mémoire persistée (F5) — la fin rend la torche ; un instantané sans l’aura la rend aussi ; monture fusionnée → le cavalier éclaire', async () => {
  const torche = { range: 1, intensity: 0.5, color: '#ff0000' };
  const set = { range: 4, intensity: 1, color: '#ffdca8' };
  const apresF5 = () => lie('g1', 'p:g1', { a: 4, b: 3 }, { emitsLight: { ...set }, lightAura: { auraId: 'a1', set: { ...set }, before: { ...torche } } });
  const h = await ouvrirAuras([apresF5()]);
  h.channel.deliver(msg('mj.auraEnd', { auraId: 'a1' }));
  assert.deepEqual(h.token('g1').emitsLight, torche);
  h.link.close();
  const h2 = await ouvrirAuras([apresF5()]);
  h2.channel.deliver(msg('mj.snapshot', { tokens: [{ ref: 'p:g1', label: 'g1' }], auras: [] }));
  assert.deepEqual(h2.token('g1').emitsLight, torche, 'aura finie pendant que la carte était fermée');
  h2.link.close();
  const h3 = await ouvrirAuras([apresF5()]);
  h3.channel.deliver(msg('mj.snapshot', { tokens: [{ ref: 'p:g1', label: 'g1' }] }));
  assert.deepEqual(h3.token('g1').emitsLight, set, 'sans champ auras : rien n’est touché');
  h3.link.close();
  // Monture fusionnée : la lumière de la monture passe au cavalier, la monture rend la sienne.
  const cav = { ...lie('cav', 'pj:c9', { a: 3, b: 4 }), kind: /** @type {const} */ ('pc'), camp: /** @type {const} */ ('pj') };
  const mon = lie('mon', 'p:m1', { a: 4, b: 4 }, { emitsLight: torche });
  const h4 = await ouvrirAuras([cav, mon]);
  h4.channel.deliver(msg('mj.aura', aura({ auraId: 'm', ref: 'p:m1', kind: 'light', radiusCells: 4 })));
  assert.equal(h4.token('mon').emitsLight.range, 4);
  h4.channel.deliver(msg('token.state', cavalierEtat({ mounted: true, rider: montureEtat })));
  assert.equal(h4.token('cav').emitsLight.range, 4, 'le cavalier éclaire');
  assert.deepEqual(h4.token('mon').emitsLight, torche, 'la monture en réserve a retrouvé sa lumière');
  assert.equal('lightAura' in h4.token('mon'), false);
  h4.link.close();
});

test('lightAura : absent ou null = rien, mal formé écarté à la lecture sans rejeter la campagne ; store : pion lié seulement, null efface, plateau et réserve', async () => {
  const store = await import('../js/state/store.js');
  const set = { range: 4, intensity: 1, color: '#ffdca8' };
  const bon = { auraId: 'a1', set, before: null };
  assert.deepEqual(errorsOf(linked({ lightAura: bon })), []);
  assert.deepEqual(errorsOf(linked({ lightAura: null })), []);
  assert.deepEqual(errorsOf(linked({})), []);
  for (const mauvais of [{ auraId: '', set, before: null }, { auraId: 'a', set: null, before: null }, { auraId: 'a', set: { range: 'x' }, before: null }, { auraId: 'a', set, before: 3 }, 'oui', []]) {
    store.loadCampaign(createCampaign({ levels: [level], tokens: [linked({ lightAura: mauvais })], reserve: [linked({ id: 'r1', lightAura: mauvais })] }));
    assert.equal('lightAura' in /** @type {any} */ (store.getCampaign()?.tokens[0]), false, `écarté : ${JSON.stringify(mauvais)}`);
    assert.equal('lightAura' in /** @type {any} */ (store.getCampaign()?.reserve?.[0]), false, 'réserve aussi');
  }
  store.loadCampaign(createCampaign({ levels: [level], tokens: [linked({ lightAura: bon }), createToken({ id: 'o', levelId: 'rdc', cell: { a: 7, b: 7 } })], reserve: [linked({ id: 'r1', lightAura: bon })] }));
  assert.deepEqual(store.getCampaign()?.tokens[0].lightAura, bon, 'bien formé : conservé');
  assert.deepEqual(store.getCampaign()?.reserve?.[0].lightAura, bon);
  assert.throws(() => store.updateToken('o', { lightAura: bon }), /champ non autorisé/, 'pion ordinaire : refusé');
  store.updateToken('g1', { lightAura: null });
  assert.equal('lightAura' in /** @type {any} */ (store.getCampaign()?.tokens[0]), false, 'null efface le champ du plateau');
  store.updateToken('g1', { lightAura: bon });
  assert.deepEqual(store.getCampaign()?.tokens[0].lightAura, bon);
  store.updateReserveToken('r1', { lightAura: null });
  assert.equal('lightAura' in /** @type {any} */ (store.getCampaign()?.reserve?.[0]), false, 'null efface le champ de la réserve');
});

test('auraLabel : le nom de l’aura derrière aura:<id>, « Aura » si inconnue', async () => {
  const h = await ouvrirAuras([lie('g1', 'p:g1', { a: 4, b: 3 })]);
  h.channel.deliver(msg('mj.aura', aura({ label: 'Silence de Morrslieb' })));
  assert.equal(h.link.auraLabel('aura:a1'), 'Silence de Morrslieb');
  assert.equal(h.link.auraLabel('aura:inconnue'), 'Aura');
  assert.equal(h.link.auraLabel('template-1'), 'Aura');
  h.link.close();
});

test('aura : aucune campagne au moment du message → rien de retenu, l’état est redemandé', async () => {
  /** @type {any} */ let campagne = null;
  const { channel, count, link } = await openLink({ campaign: () => campagne });
  channel.deliver(msg('mj.aura', aura()));
  const hellos = count('map.hello');
  campagne = createCampaign({ levels: [level], tokens: [lie('g1', 'p:g1', { a: 4, b: 3 })] });
  link.tick();
  assert.equal(count('map.hello'), hellos + 1, 'map.hello renvoyé pour redemander l’état');
  link.close();
});

test('aura : changer de nature remplace le cercle par une lumière (et inversement) ; token.add ne porte jamais lightAura', async () => {
  const h = await ouvrirAuras([lie('g1', 'p:g1', { a: 4, b: 3 })]);
  h.channel.deliver(msg('mj.aura', aura()));
  assert.equal(h.templates().length, 1);
  h.channel.deliver(msg('mj.aura', aura({ kind: 'light' })));
  assert.deepEqual(h.templates(), [], 'plus de cercle laissé derrière');
  assert.deepEqual(h.sent('template.remove'), [{ templateId: 'aura:a1' }]);
  assert.equal(h.token('g1').emitsLight.range, 3);
  h.channel.deliver(msg('mj.aura', aura()));
  assert.equal(h.templates().length, 1, 'redevenue zone : le cercle revient');
  assert.equal(h.token('g1').emitsLight, null, 'et la lumière est rendue');
  h.link.close();
  // Séparation de monture : le cavalier, éclairé par son aura, rentre par token.add sans sa mémoire.
  const cav = { ...lie('cav', 'pj:c9', { a: 3, b: 4 }), kind: /** @type {const} */ ('pc'), camp: /** @type {const} */ ('pj') };
  const mon = lie('mon', 'p:m1', { a: 4, b: 4 });
  const h2 = await ouvrirAuras([cav, mon]);
  h2.channel.deliver(msg('mj.aura', aura({ ref: 'pj:c9', kind: 'light', radiusCells: 4 })));
  h2.channel.deliver(msg('token.state', cavalierEtat({ mounted: true, rider: montureEtat })));
  h2.channel.deliver(msg('token.state', cavalierEtat({ mounted: false, rider: null })));
  h2.channel.deliver(msg('mount.split', { riderRef: 'pj:c9', mountRef: 'p:m1' }));
  const ajouts = h2.sent('token.add');
  assert.ok(ajouts.some((p) => p.token.id === 'cav' && p.token.emitsLight?.range === 4), 'le cavalier reposé éclaire à la tablette');
  assert.ok(h2.token('cav').lightAura, 'la mémoire reste chez le MJ');
  assert.equal(JSON.stringify(h2.published).includes('lightAura'), false, 'jamais vers la tablette');
  h2.link.close();
});

test('aura light : une torche qui porte plus loin que l’aura n’est pas réduite', async () => {
  const h = await ouvrirAuras([lie('g1', 'p:g1', { a: 4, b: 3 }, { emitsLight: { ...TORCHE } })]);
  h.channel.deliver(msg('mj.aura', aura({ kind: 'light', radiusCells: 3 })));
  assert.equal(h.token('g1').emitsLight.range, 6, 'la torche de 6 cases reste');
  h.channel.deliver(msg('mj.aura', aura({ kind: 'light', radiusCells: 9 })));
  assert.equal(h.token('g1').emitsLight.range, 9, 'l’aura grandie l’emporte');
  h.channel.deliver(msg('mj.auraEnd', { auraId: 'a1' }));
  assert.deepEqual(h.token('g1').emitsLight, TORCHE, 'la torche est rendue');
  h.link.close();
});

test('aura : autre campagne chargée, même ref sur un autre pion → l’aura y est posée', async () => {
  const h = await ouvrirAuras([lie('g1', 'p:g1', { a: 4, b: 3 })]);
  h.channel.deliver(msg('mj.aura', aura()));
  h.store.loadCampaign(createCampaign({ levels: [level], tokens: [lie('autre', 'p:g1', { a: 6, b: 6 })] }));
  h.channel.deliver(msg('mj.aura', aura()));
  assert.equal(h.template('aura:a1')?.attachedTo, 'autre');
  h.link.close();
});
