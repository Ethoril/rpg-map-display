// @ts-check
// Tests de la frise d'initiative — étape 1 « Données » (cadrage du 06/12/2026, D2a/D3a/D4b/D5b,
// amendement UX-15) : fonctions pures du module js/app/turnOrder.js (filtrage côté MJ,
// affichage côté tablette), validation du réducteur `turn.select` étendu, et intégration mjLink.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createCampaign, createLevel, createToken } from '../js/core/schema.js';
import * as store from '../js/state/store.js';
import { applyNetworkEvent } from '../js/app/networkEvents.js';
import { startMjLink, MJ_LINK_VERSION, MJ_LINK_TIMEOUT_MS } from '../js/app/mjLink.js';
import {
  parseMjTurnPayload,
  resolveTurnRef,
  filterTurnOrderForPlayers,
  turnOrderForDisplay,
  parseTurnSelectFrise,
  turnSelectPayload,
} from '../js/app/turnOrder.js';

/** @typedef {import('../js/core/types.js').Token} Token */
/** @typedef {import('../js/core/types.js').Campaign} Campaign */
/** @typedef {import('../js/core/types.js').Cell} Cell */

/** @param {string} ref @returns {{ source: 'outil-mj', ref: string }} */
const lien = (ref) => ({ source: 'outil-mj', ref });

/**
 * Campagne à deux étages : PJ posé (pj-a), PJ sur l'autre étage (pj-b), orc 2×2 sur rdc (p:o),
 * orc sur et1 (p:o2), PNJ masqué (p:h), PNJ en réserve (p:r), cavalier monté (pj:c, monture
 * fusionnée p:monture en réserve).
 * @returns {{ campaign: Campaign }}
 */
function fabriquerCampagne() {
  const rdc = createLevel({ id: 'rdc', name: 'RDC', widthCells: 12, heightCells: 10 });
  const et1 = createLevel({ id: 'et1', name: 'Étage 1', widthCells: 12, heightCells: 10 });
  /** @type {Token[]} */
  const tokens = [
    { ...createToken({ id: 'pj-a', levelId: 'rdc', cell: { a: 2, b: 2 }, kind: 'pc', label: 'A', speedCells: 4, playerMovable: true }), link: lien('pj:a') },
    { ...createToken({ id: 'pj-b', levelId: 'et1', cell: { a: 1, b: 1 }, kind: 'pc', label: 'B', speedCells: 4 }), link: lien('pj:b') },
    { ...createToken({ id: 'orc', levelId: 'rdc', cell: { a: 5, b: 5 }, kind: 'npc', sizeCells: 2, label: 'Orc' }), link: lien('p:o') },
    { ...createToken({ id: 'orc2', levelId: 'et1', cell: { a: 4, b: 4 }, kind: 'npc', label: 'Orc2' }), link: lien('p:o2') },
    { ...createToken({ id: 'cache', levelId: 'rdc', cell: { a: 7, b: 7 }, kind: 'npc', hidden: true, label: 'Caché' }), link: lien('p:h') },
    {
      ...createToken({ id: 'cav', levelId: 'rdc', cell: { a: 3, b: 3 }, kind: 'pc', label: 'Cav', mounted: true }),
      link: lien('pj:c'),
      rider: { ref: 'p:monture', label: 'Monture', imageUrl: null, hp: null, health: 'unharmed', markers: [], markerLevels: {} },
    },
  ];
  /** @type {Token[]} */
  const reserve = [
    { ...createToken({ id: 'reserve', levelId: 'rdc', cell: { a: 0, b: 0 }, kind: 'npc', label: 'Reserve' }), link: lien('p:r') },
    { ...createToken({ id: 'monture', levelId: 'rdc', cell: { a: 0, b: 0 }, kind: 'npc', label: 'Monture' }), link: lien('p:monture') },
  ];
  const campaign = createCampaign({ levels: [rdc, et1], tokens, reserve });
  return { campaign };
}

/**
 * Prédicat de vision « case visible des PJ » de test : visible si `"levelId:a,b"` est dans
 * `vus`. Enregistre les appels pour vérifier que le masque interrogé est celui de l'étage
 * PROPRE du pion.
 * @param {Set<string>} vus
 */
function predicatVu(vus) {
  /** @type {[string, number, number][]} */
  const appels = [];
  /** @param {string} levelId @param {Cell} cell */
  const f = (levelId, cell) => {
    appels.push([levelId, cell.a, cell.b]);
    return vus.has(`${levelId}:${cell.a},${cell.b}`);
  };
  return { f, appels };
}

beforeEach(() => {
  store.resetStore();
});

// ── parseMjTurnPayload : lecture de `mj.turn { ref, order?, round? }` ──────────────────────────

test('parseMjTurnPayload : ref seule ; order/round retenus seulement s’ils sont valides', () => {
  assert.deepEqual(parseMjTurnPayload({ ref: 'pj:a' }), { ref: 'pj:a', order: undefined, round: undefined });
  assert.deepEqual(
    parseMjTurnPayload({ ref: 'p:o', order: ['pj:a', 'p:o'], round: 2 }),
    { ref: 'p:o', order: ['pj:a', 'p:o'], round: 2 }
  );
  // `order` tableau vide, élément non texte, `round` < 1 ou non entier, ref non texte : ignorés.
  assert.deepEqual(parseMjTurnPayload({ ref: null, order: [], round: 0 }), { ref: null, order: undefined, round: undefined });
  assert.deepEqual(parseMjTurnPayload({ ref: 42, order: ['a', 7], round: 2.5 }), { ref: null, order: undefined, round: undefined });
  assert.deepEqual(parseMjTurnPayload({}), { ref: null, order: undefined, round: undefined });
  assert.deepEqual(parseMjTurnPayload(null), { ref: null, order: undefined, round: undefined });
});

// ── resolveTurnRef : link.ref, rider.ref (monture fusionnée), réserve ──────────────────────────

test('resolveTurnRef : link.ref sur le plateau, rider.ref du pion monté, réserve, ref sans pion', () => {
  const { campaign } = fabriquerCampagne();
  assert.deepEqual(resolveTurnRef(campaign, 'pj:a'), { token: campaign.tokens[0], posed: true });
  // La ref de la monture fusionnée résout le pion MONTÉ (contrat §8.1).
  assert.deepEqual(resolveTurnRef(campaign, 'p:monture'), { token: campaign.tokens[5], posed: true });
  assert.deepEqual(resolveTurnRef(campaign, 'p:r'), { token: (campaign.reserve ?? [])[0], posed: false });
  assert.equal(resolveTurnRef(campaign, 'p:inexistant'), null);
});

// ── filterTurnOrderForPlayers : le filtrage côté MJ (amendement UX-15) ─────────────────────────

test('filterTurnOrderForPlayers : un PJ a toujours son tokenId, même sur un autre étage ou monté', () => {
  const { campaign } = fabriquerCampagne();
  const vu = predicatVu(new Set()); // rien de visible : un PJ n'a pas besoin de vision
  const frise = filterTurnOrderForPlayers({
    order: ['pj:a', 'pj:b', 'p:monture'],
    activeRef: 'pj:a',
    campaign,
    isCellVisible: vu.f,
  });
  assert.deepEqual(frise, { order: ['pj-a', 'pj-b', 'cav'], activeIndex: 0 });
});

test('filterTurnOrderForPlayers : non-PJ masqué, en réserve ou ref sans pion → null (cartouche « ? »)', () => {
  const { campaign } = fabriquerCampagne();
  const toutVu = predicatVu(new Set(['rdc:0,0', 'rdc:7,7']));
  const frise = filterTurnOrderForPlayers({
    order: ['p:h', 'p:r', 'p:inexistant'],
    activeRef: 'p:h',
    campaign,
    isCellVisible: toutVu.f,
  });
  assert.deepEqual(frise, { order: [null, null, null], activeIndex: 0 });
});

test('filterTurnOrderForPlayers : la vision est testée sur le masque de l’étage PROPRE du pion, emprise comprise', () => {
  const { campaign } = fabriquerCampagne();
  // Orc 2×2 en (5,5) sur rdc : emprise (5,5) (6,5) (5,6) (6,6) — UNE case visible suffit.
  const vu = predicatVu(new Set(['rdc:6,6']));
  const frise = filterTurnOrderForPlayers({
    order: ['p:o', 'p:o2'],
    activeRef: 'p:o',
    campaign,
    isCellVisible: vu.f,
  });
  assert.deepEqual(frise.order, ['orc', null], 'orc2 est sur et1 : aucune case de son emprise n’y est vue');
  assert.equal(frise.activeIndex, 0);
  // Le prédicat a reçu l'étage PROPRE de chaque pion — jamais un « étage affiché ».
  assert.ok(vu.appels.some(([levelId]) => levelId === 'rdc'));
  assert.ok(vu.appels.some(([levelId]) => levelId === 'et1'));
  assert.ok(vu.appels.every(([levelId]) => levelId === 'rdc' || levelId === 'et1'));
});

test('filterTurnOrderForPlayers : aucune case de l’emprise visible → null ; round repris ; activeRef absent de order → null', () => {
  const { campaign } = fabriquerCampagne();
  const rienVu = predicatVu(new Set());
  const frise = filterTurnOrderForPlayers({
    order: ['p:o', 'pj:a'],
    activeRef: 'p:absent',
    round: 3,
    campaign,
    isCellVisible: rienVu.f,
  });
  assert.deepEqual(frise, { order: [null, 'pj-a'], activeIndex: null, round: 3 });
});

// ── turnOrderForDisplay : la frise affichable côté tablette (amendement UX-15) ────────────────

test('turnOrderForDisplay : non-PJ sur un étage non affiché → null ; l’actif dans ce cas lit « Tour de ? »', () => {
  const { campaign } = fabriquerCampagne();
  const frise = { order: ['orc', 'orc2', 'pj-b'], activeIndex: 1, round: 2 };
  const aff = turnOrderForDisplay({ frise, tokens: campaign.tokens, displayedLevelId: 'rdc' });
  assert.deepEqual(aff, { order: ['orc', null, 'pj-b'], activeIndex: 1, round: 2 });
  assert.equal(aff?.order[aff.activeIndex], null, 'légende « Tour de ? » quand l’actif est sur un autre étage');
  // PJ sur un autre étage : toujours affiché.
  const aff2 = turnOrderForDisplay({ frise: { order: ['orc2', 'orc'], activeIndex: 1 }, tokens: campaign.tokens, displayedLevelId: 'rdc' });
  assert.deepEqual(aff2, { order: [null, 'orc'], activeIndex: 1 });
});

test('turnOrderForDisplay : frise null → null ; tokenId inconnu → null ; null et round conservés', () => {
  const { campaign } = fabriquerCampagne();
  assert.equal(turnOrderForDisplay({ frise: null, tokens: campaign.tokens, displayedLevelId: 'rdc' }), null);
  const aff = turnOrderForDisplay({
    frise: { order: [null, 'inconnu', 'orc'], activeIndex: 0, round: 5 },
    tokens: campaign.tokens,
    displayedLevelId: 'et1',
  });
  assert.deepEqual(aff, { order: [null, null, null], activeIndex: 0, round: 5 }, 'orc est sur rdc, non affiché sur et1');
});

// ── parseTurnSelectFrise : validation du `turn.select` étendu (réducteur) ──────────────────────

test('parseTurnSelectFrise : order absent = frise effacée ; champs valides retenus', () => {
  assert.deepEqual(parseTurnSelectFrise({}), { ok: true, frise: null });
  assert.deepEqual(parseTurnSelectFrise({ tokenId: 'x', spentCells: 2 }), { ok: true, frise: null });
  assert.deepEqual(
    parseTurnSelectFrise({ order: ['a', null], activeIndex: 1, round: 4 }),
    { ok: true, frise: { order: ['a', null], activeIndex: 1, round: 4 } }
  );
  assert.deepEqual(parseTurnSelectFrise({ order: ['a'] }), { ok: true, frise: { order: ['a'], activeIndex: null } });
  assert.deepEqual(parseTurnSelectFrise({ order: ['a'], activeIndex: null }), { ok: true, frise: { order: ['a'], activeIndex: null } });
});

test('parseTurnSelectFrise : payload malformé signalé, jamais appliqué', () => {
  assert.equal(parseTurnSelectFrise({ order: 'a' }).ok, false);
  assert.equal(parseTurnSelectFrise({ order: ['a', 3] }).ok, false);
  assert.equal(parseTurnSelectFrise({ order: ['a', ''] }).ok, false);
  assert.equal(parseTurnSelectFrise({ order: ['a'], activeIndex: 1 }).ok, false);
  assert.equal(parseTurnSelectFrise({ order: ['a'], activeIndex: -1 }).ok, false);
  assert.equal(parseTurnSelectFrise({ order: ['a'], activeIndex: 0.5 }).ok, false);
  assert.equal(parseTurnSelectFrise({ order: ['a'], activeIndex: 'x' }).ok, false);
  assert.equal(parseTurnSelectFrise({ activeIndex: 0 }).ok, false, 'activeIndex sans order');
  assert.equal(parseTurnSelectFrise({ round: 2 }).ok, false, 'round sans order');
  assert.equal(parseTurnSelectFrise({ order: ['a'], round: 0 }).ok, false);
  assert.equal(parseTurnSelectFrise({ order: ['a'], round: 2.5 }).ok, false);
});

// ── turnSelectPayload : forme du message publié vers la tablette ───────────────────────────────

test('turnSelectPayload : tokenId/spentCells seuls sans frise — aucune clé order ajoutée', () => {
  assert.deepEqual(turnSelectPayload({ tokenId: 'a', spentCells: 2 }, null), { tokenId: 'a', spentCells: 2 });
  assert.deepEqual(turnSelectPayload(null, null), { tokenId: null });
  assert.deepEqual(
    turnSelectPayload({ tokenId: 'a', spentCells: 0 }, { order: ['a', null], activeIndex: 0 }),
    { tokenId: 'a', spentCells: 0, order: ['a', null], activeIndex: 0 }
  );
  assert.deepEqual(
    turnSelectPayload(null, { order: [null], activeIndex: 0, round: 1 }),
    { tokenId: null, order: [null], activeIndex: 0, round: 1 }
  );
});

// ── Réducteur `turn.select` étendu (networkEvents.js) ──────────────────────────────────────────

test('réducteur turn.select étendu : order/activeIndex/round validés, enregistrés, rejeu inoffensif', () => {
  const { campaign } = fabriquerCampagne();
  store.loadCampaign(campaign);
  const payload = { tokenId: 'pj-a', spentCells: 0, order: ['pj-a', 'orc', null], activeIndex: 0, round: 2 };
  assert.equal(applyNetworkEvent({ type: 'turn.select', payload, at: Date.now(), by: 'gm' }), true);
  assert.deepEqual(store.getTurnOrder(), { order: ['pj-a', 'orc', null], activeIndex: 0, round: 2 });
  assert.equal(store.getTurn()?.tokenId, 'pj-a');
  assert.equal(applyNetworkEvent({ type: 'turn.select', payload, at: Date.now(), by: 'gm' }), false, 'rejeu inoffensif');
  assert.deepEqual(store.getTurnOrder(), { order: ['pj-a', 'orc', null], activeIndex: 0, round: 2 });
});

test('réducteur turn.select : un payload sans order efface la frise, le tour est conservé', () => {
  const { campaign } = fabriquerCampagne();
  store.loadCampaign(campaign);
  applyNetworkEvent({
    type: 'turn.select',
    payload: { tokenId: 'pj-a', spentCells: 1, order: ['pj-a', 'orc'], activeIndex: 1 },
    at: Date.now(),
    by: 'gm',
  });
  assert.ok(store.getTurnOrder());
  assert.equal(
    applyNetworkEvent({ type: 'turn.select', payload: { tokenId: 'pj-a' }, at: Date.now(), by: 'gm' }),
    true,
    'la frise a changé'
  );
  assert.equal(store.getTurnOrder(), null, 'frise effacée');
  assert.equal(store.getTurn()?.tokenId, 'pj-a');
  assert.equal(store.getTurn()?.spentCells, 1, 'le tour n’est pas remis à zéro');
});

test('réducteur turn.select : frise malformée refusée bruyamment, store inchangé', () => {
  const { campaign } = fabriquerCampagne();
  store.loadCampaign(campaign);
  const valide = { tokenId: 'pj-a', order: ['pj-a', 'orc'], activeIndex: 1, round: 2 };
  applyNetworkEvent({ type: 'turn.select', payload: valide, at: Date.now(), by: 'gm' });
  /** @type {string[]} */
  const errors = [];
  const origError = console.error;
  console.error = (...args) => errors.push(args.join(' '));
  try {
    /** @type {any[]} */
    const cas = [
      { tokenId: 'pj-a', order: ['pj-a', 42] },
      { tokenId: 'pj-a', order: 'pj-a' },
      { tokenId: 'pj-a', order: ['pj-a'], activeIndex: 5 },
      { tokenId: 'pj-a', order: ['pj-a'], activeIndex: 1.5 },
      { tokenId: 'pj-a', activeIndex: 0 },
      { tokenId: 'pj-a', order: ['pj-a'], round: 0 },
      { tokenId: 'pj-a', order: ['pj-a'], round: 'x' },
    ];
    for (const payload of cas) {
      assert.equal(applyNetworkEvent({ type: 'turn.select', payload, at: Date.now(), by: 'gm' }), false, JSON.stringify(payload));
    }
    assert.equal(errors.length, cas.length, 'chaque refus journalise sur console.error');
    assert.deepEqual(store.getTurnOrder(), { order: ['pj-a', 'orc'], activeIndex: 1, round: 2 }, 'frise inchangée');
    assert.equal(store.getTurn()?.tokenId, 'pj-a');
  } finally {
    console.error = origError;
  }
});

test('réducteur turn.select : tokenId null AVEC order garde la frise (actif non posé, CA4ter)', () => {
  const { campaign } = fabriquerCampagne();
  store.loadCampaign(campaign);
  assert.equal(
    applyNetworkEvent({
      type: 'turn.select',
      payload: { tokenId: null, order: [null, 'pj-a'], activeIndex: 0 },
      at: Date.now(),
      by: 'gm',
    }),
    true
  );
  assert.equal(store.getTurn(), null);
  assert.deepEqual(store.getTurnOrder(), { order: [null, 'pj-a'], activeIndex: 0 });
});

test('réducteur turn.select retenu (pion posé pendant son tour) : la frise arrive avec le pion', () => {
  const rdc = createLevel({ id: 'rdc', name: 'RDC', widthCells: 12, heightCells: 10 });
  const pjR = { ...createToken({ id: 'pj-r', levelId: 'rdc', cell: { a: 0, b: 0 }, kind: 'pc', speedCells: 4 }), link: lien('pj:r') };
  store.loadCampaign(createCampaign({ levels: [rdc], tokens: [], reserve: [pjR] }));
  const origError = console.error;
  console.error = () => {};
  try {
    assert.equal(
      applyNetworkEvent({
        type: 'turn.select',
        payload: { tokenId: 'pj-r', spentCells: 0, order: ['pj-r', 'pj-a'], activeIndex: 0 },
        at: Date.now(),
        by: 'gm',
      }),
      false,
      'pion inconnu : refusé bruyamment et retenu'
    );
    assert.equal(store.getTurn(), null);
    assert.equal(store.getTurnOrder(), null);
    assert.equal(
      applyNetworkEvent({ type: 'token.add', payload: { token: { ...pjR, cell: { a: 3, b: 4 } } }, at: Date.now(), by: 'gm' }),
      true
    );
    assert.equal(store.getTurn()?.tokenId, 'pj-r');
    assert.deepEqual(store.getTurn()?.startCell, { a: 3, b: 4 });
    assert.deepEqual(store.getTurnOrder(), { order: ['pj-r', 'pj-a'], activeIndex: 0 }, 'frise appliquée à l’arrivée du pion');
  } finally {
    console.error = origError;
  }
});

// ── Intégration mjLink : réception de `mj.turn` étendu, filtrage, republication ────────────────

test('mjLink : mj.turn avec order → turn.select étendu filtré ; changement de vision → republication ; déconnexion → frise oubliée', () => {
  const { campaign } = fabriquerCampagne();
  store.loadCampaign(campaign);
  /** @type {{ type: string, payload: any }[]} */
  const published = [];
  /** @type {any} */
  let channelInstance = null;
  let clock = 1000;
  class FakeChannel {
    constructor() {
      this.onmessage = null;
      channelInstance = this;
    }
    postMessage() {}
    close() {}
  }
  // Vision courante de test : l'orc 2×2 (5,5) est vu sur rdc.
  let vu = new Set(['rdc:5,5', 'rdc:6,5', 'rdc:5,6', 'rdc:6,6']);
  const lien = startMjLink({
    store,
    publish: (type, payload) => published.push({ type, payload }),
    createToken,
    activeLevelId: () => store.getActiveLevelId(),
    sessionId: 'sess-frise',
    isCellVisible: (levelId, cell) => vu.has(`${levelId}:${cell.a},${cell.b}`),
    Channel: /** @type {any} */ (FakeChannel),
    now: () => clock,
  });
  assert.ok(lien);
  try {
    // 1. `mj.turn` avec `order` et `round` : la frise est filtrée (masqué/réserve → null) et publiée.
    channelInstance.onmessage({
      data: {
        v: MJ_LINK_VERSION,
        from: 'outil-mj',
        type: 'mj.turn',
        payload: { ref: 'p:o', order: ['pj:a', 'p:o', 'p:h', 'p:r', 'p:monture'], round: 3 },
      },
    });
    assert.deepEqual(published.at(-1), {
      type: 'turn.select',
      payload: { tokenId: 'orc', spentCells: 0, order: ['pj-a', 'orc', null, null, 'cav'], activeIndex: 1, round: 3 },
    });
    assert.deepEqual(store.getTurnOrder(), { order: ['pj-a', 'orc', null, null, 'cav'], activeIndex: 1, round: 3 });

    // 2. L'orc sort de la vision courante + une mutation du store : la frise est recalculée et republiée.
    vu = new Set();
    store.moveTokenToCell('pj-a', { a: 2, b: 3 });
    assert.deepEqual(published.at(-1), {
      type: 'turn.select',
      payload: { tokenId: 'orc', spentCells: 0, order: ['pj-a', null, null, null, 'cav'], activeIndex: 1, round: 3 },
    });

    // 3. `mj.turn` sans order (outil plus ancien) : turn.select sans clé order, frise effacée.
    channelInstance.onmessage({
      data: { v: MJ_LINK_VERSION, from: 'outil-mj', type: 'mj.turn', payload: { ref: 'pj:a' } },
    });
    assert.deepEqual(published.at(-1), { type: 'turn.select', payload: { tokenId: 'pj-a', spentCells: 0 } });
    assert.equal(store.getTurnOrder(), null);

    // 4. Déconnexion de l'outil : frise oubliée, comme le tour.
    clock += MJ_LINK_TIMEOUT_MS + 1000;
    lien.tick();
    assert.deepEqual(published.at(-1), { type: 'turn.select', payload: { tokenId: null } });
    assert.equal(store.getTurn(), null);
    assert.equal(store.getTurnOrder(), null);
  } finally {
    lien.close();
  }
});

test('mjLink : reportMove republie turn.select AVEC la frise quand un order est présent', () => {
  const { campaign } = fabriquerCampagne();
  store.loadCampaign(campaign);
  /** @type {{ type: string, payload: any }[]} */
  const published = [];
  /** @type {any} */
  let channelInstance = null;
  class FakeChannel {
    constructor() {
      this.onmessage = null;
      channelInstance = this;
    }
    postMessage() {}
    close() {}
  }
  const vu = new Set(['rdc:5,5', 'rdc:6,5', 'rdc:5,6', 'rdc:6,6']);
  const lien = startMjLink({
    store,
    publish: (type, payload) => published.push({ type, payload }),
    createToken,
    activeLevelId: () => store.getActiveLevelId(),
    sessionId: 'sess-frise-2',
    isCellVisible: (levelId, cell) => vu.has(`${levelId}:${cell.a},${cell.b}`),
    Channel: /** @type {any} */ (FakeChannel),
    now: () => 1000,
  });
  assert.ok(lien);
  try {
    channelInstance.onmessage({
      data: {
        v: MJ_LINK_VERSION,
        from: 'outil-mj',
        type: 'mj.turn',
        payload: { ref: 'pj:a', order: ['pj:a', 'p:o'] },
      },
    });
    assert.deepEqual(published.at(-1)?.payload, {
      tokenId: 'pj-a',
      spentCells: 0,
      order: ['pj-a', 'orc'],
      activeIndex: 0,
    });
    const path = [{ a: 2, b: 2 }, { a: 3, b: 2 }, { a: 4, b: 2 }, { a: 5, b: 2 }];
    lien.reportMove('pj-a', path);
    assert.deepEqual(published.at(-1), {
      type: 'turn.select',
      payload: { tokenId: 'pj-a', spentCells: 3, order: ['pj-a', 'orc'], activeIndex: 0 },
    });
  } finally {
    lien.close();
  }
});
