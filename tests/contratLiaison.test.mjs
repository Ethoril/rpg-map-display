// @ts-check
// Tests de contrat de la liaison avec l'outil MJ Warhammer (docs/CONTRAT-LIAISON-OUTIL-MJ.md, version 3) : un décalage
// entre émetteur et récepteur doit se voir ici, aux tests unitaires, pas à la table. Le jeu de messages exemples et sa
// validation de forme viennent du dépôt de l'outil MJ : tests/contratLiaisonExemples.mjs en est une copie identique,
// écrite par `node tools/recopier-donnees-communes.mjs` (dépôt de l'outil MJ) — ne jamais la modifier ici. Côté carte :
// - le récepteur (`startMjLink`, vrai store) traite chaque exemple du sens outil → carte, sans exception ni
//   `console.error`, avec l'effet attendu de cet exemple ;
// - ce qu'émet la carte (`map.*`, `mount.accepted`, `mount.refused`) est conforme, chaque type au moins une fois.
// Le pendant côté outil MJ : tests/unit/chapeau/liaison-carte-contrat.test.mjs de ce dépôt-là.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../js/state/store.js';
import { createCampaign, createLevel, createToken } from '../js/core/schema.js';
import { startMjLink, planMjMessage, parseAura, POWER_FX, MJ_LINK_VERSION, IMPACT_LABEL_MAX } from '../js/app/mjLink.js';
import { STATUS_MARKER_IDS, HEALTH_STATE_IDS } from '../js/core/constants.js';
import { FX_DEATH_CAUSES } from '../js/render/layers/fx.js';
import {
  EXEMPLES, TYPES_OUTIL_VERS_CARTE, TYPES_CARTE_VERS_OUTIL, VERSION_LIAISON, MARQUEURS, CAUSES_MORT, ISSUES_ATTAQUE, PRECISIONS_ATTAQUE, PRECISIONS_SORT, PRECISIONS_PRIERE, PRECISIONS_TRAIT, PRECISIONS_POINT, PRECISIONS_ACTION, SANTES,
  LABEL_IMPACT_MAX, LABEL_AURA_MAX, NATURES_AURA, OBSCURITES_AURA, validerMessage,
} from './contratLiaisonExemples.mjs';

const rdc = createLevel({ id: 'rdc', widthCells: 12, heightCells: 12 });

/**
 * Pion lié à l'outil MJ.
 * @param {string} id @param {string} ref @param {Record<string, any>} champs
 * @returns {any}
 */
const lie = (id, ref, champs) => ({ ...createToken({ id, levelId: 'rdc', ...champs }), link: { source: 'outil-mj', ref } });

/**
 * Plateau des exemples : Renaut (pj:c1) et l'Orc (p:o) au contact, le Destrier (p:h, 2 cases) à l'écart, le Profond (p:k)
 * d'un jeu sans taille ni portée. Variante `monte` : Renaut sur son Destrier, la monture hors plateau (§8.1).
 * @param {{ monte?: boolean }} [options]
 * @returns {any}
 */
function campagne({ monte = false } = {}) {
  const destrier = lie('h', 'p:h', { cell: { a: 6, b: 6 }, kind: 'pc', label: 'Destrier', sizeCells: 2, speedCells: 8, hp: { current: 20, max: 22 } });
  const renaut = monte
    ? lie('u', 'pj:c1', { cell: { a: 6, b: 6 }, kind: 'pc', label: 'Renaut', sizeCells: 2, speedCells: 8, hp: { current: 12, max: 12 }, mounted: true,
      rider: { ref: 'p:h', label: 'Destrier', imageUrl: null, hp: { current: 20, max: 22 }, health: 'wounded', markers: [], markerLevels: {} } })
    : lie('u', 'pj:c1', { cell: { a: 2, b: 2 }, kind: 'pc', label: 'Renaut', speedCells: 4, hp: { current: 12, max: 12 } });
  const tokens = [
    renaut,
    lie('o', 'p:o', { cell: { a: 3, b: 2 }, label: 'Orc', speedCells: 4, hp: { current: 10, max: 10 } }),
    lie('k', 'p:k', { cell: { a: 9, b: 9 }, label: 'Profond', speedCells: 5, visionDim: 3, hp: { current: 9, max: 9 } }),
  ];
  return monte ? { ...createCampaign({ levels: [rdc], tokens }), reserve: [destrier] } : createCampaign({ levels: [rdc], tokens: [...tokens, destrier] });
}

/** Faux BroadcastChannel : garde une copie de chaque message émis par la carte. */
class FakeChannel {
  /** @type {any[]} */ static envoyes = [];
  /** @type {FakeChannel|null} */ static dernier = null;
  /** @type {((event: { data: any }) => void)|null} */ onmessage = null;
  constructor() { FakeChannel.dernier = this; }
  /** @param {any} message */ postMessage(message) { FakeChannel.envoyes.push(structuredClone(message)); }
  close() {}
}

/**
 * Ouvre la liaison sur une campagne chargée dans le vrai store. `recevoir` livre un message de l'outil MJ comme le canal,
 * horloge juste après son `at` (un effet n'est pas périmé), et rend les `console.error` émis pendant le traitement.
 * @param {any} depart
 */
function ouvrir(depart) {
  store.loadCampaign(depart);
  FakeChannel.envoyes = [];
  const envoyes = FakeChannel.envoyes;
  /** @type {[string, any][]} */ const publies = [];
  /** @type {[any, string][]} */ const effets = [];
  /** @type {any[]} */ const attaques = [];
  /** @type {[string, any][]} */ const poses = [];
  /** @type {any[]} */ const annules = [];
  /** @type {(string|number)[]} */ const cerclesAnnules = [];
  let horloge = 1_000;
  const lien = startMjLink({
    store: /** @type {any} */ (store),
    publish: (type, payload) => { publies.push([type, payload]); },
    createToken,
    playFx: (effet, tokenId) => { effets.push([effet, tokenId]); },
    playAttack: (op) => { attaques.push(op); },
    undoFx: (undone) => { annules.push(undone); },
    onImpactUndone: (queryId) => { cerclesAnnules.push(queryId); },
    activeLevelId: () => 'rdc',
    sessionId: 's1',
    onRiderToPlace: (tokenId, autour) => { poses.push([tokenId, autour]); },
    Channel: /** @type {any} */ (FakeChannel),
    now: () => horloge,
  });
  assert.ok(lien);
  const canal = /** @type {FakeChannel} */ (FakeChannel.dernier);
  /**
   * @param {any} message
   * @returns {string[]} les console.error émis
   */
  const recevoir = (message) => {
    horloge = Math.max(horloge, Number(message.at) || 0) + 100;
    /** @type {string[]} */ const erreurs = [];
    const origine = console.error;
    console.error = (/** @type {any[]} */ ...args) => { erreurs.push(args.map(String).join(' ')); };
    try { canal.onmessage?.({ data: structuredClone(message) }); } finally { console.error = origine; }
    return erreurs;
  };
  /** Pion du plateau qui porte cette `ref` (lui-même ou monture fusionnée). @param {string} ref @returns {any} */
  const pion = (ref) => store.getCampaign()?.tokens.find((t) => t.link?.ref === ref) ?? null;
  /** @param {string} ref @returns {any} */
  const enReserve = (ref) => (store.getCampaign()?.reserve ?? []).find((t) => t.link?.ref === ref) ?? null;
  /** @param {string} type */
  const emis = (type) => envoyes.filter((m) => m.type === type);
  return { lien, envoyes, publies, effets, attaques, poses, annules, cerclesAnnules, recevoir, pion, enReserve, emis, avancer: (/** @type {number} */ ms) => { horloge += ms; } };
}

/** @typedef {ReturnType<typeof ouvrir>} Carte */

/** Gabarits de la campagne, réduits à ce que le contrat fixe (§10.2). @returns {any[]} */
const gabarits = () => (store.getCampaign()?.templates ?? []).map((g) => ({
  id: g.id, shape: g.shape, radiusCells: g.radiusCells, attachedTo: g.attachedTo ?? null, obscures: g.obscures ?? null,
}));

/** @param {string} nom @returns {any} message de l'exemple */
function exemple(nom) {
  const trouve = EXEMPLES.find((e) => e.nom === nom);
  assert.ok(trouve, `exemple inconnu : ${nom}`);
  return trouve.message;
}

// --- Le jeu d'exemples, vu de la carte -------------------------------------------------------------------------------

test('jeu d’exemples : même version, mêmes marqueurs, causes, santés et libellé que la carte ; chaque exemple conforme', () => {
  assert.equal(VERSION_LIAISON, MJ_LINK_VERSION);
  assert.deepEqual([...MARQUEURS].sort(), [...STATUS_MARKER_IDS].sort());
  assert.deepEqual([...CAUSES_MORT], [...FX_DEATH_CAUSES]);
  assert.deepEqual([...SANTES], [...HEALTH_STATE_IDS]);
  assert.equal(LABEL_IMPACT_MAX, IMPACT_LABEL_MAX);
  assert.equal(LABEL_AURA_MAX, IMPACT_LABEL_MAX);
  for (const { nom, message } of EXEMPLES) assert.deepEqual(validerMessage(message), [], nom);
});

test('mj.aura : la carte reconnaît chaque nature et chaque obscurité du contrat', () => {
  const { payload } = exemple('mj.aura : ténèbres partielles');
  for (const kind of NATURES_AURA) assert.equal(parseAura({ ...payload, kind })?.kind, kind);
  for (const obscures of OBSCURITES_AURA) assert.equal(parseAura({ ...payload, obscures })?.obscures, obscures);
});

test('fx.attack : la carte reconnaît chaque précision du contrat', () => {
  const message = exemple('fx.attack : coup qui porte, dégâts chiffrés');
  for (const [champ, valeurs] of Object.entries(PRECISIONS_ATTAQUE)) {
    for (const valeur of valeurs) {
      const [op] = /** @type {any[]} */ (planMjMessage(campagne(), { ...message, payload: { ...message.payload, [champ]: valeur } }));
      assert.equal(op[champ], valeur);
    }
  }
});

test('fx.spell : la carte reconnaît chaque valeur du contrat, et n’en connaît pas d’autre', () => {
  const message = exemple('fx.spell : projectile magique');
  for (const [champ, valeurs] of Object.entries(PRECISIONS_SORT)) {
    for (const valeur of valeurs) {
      const [op] = /** @type {any[]} */ (planMjMessage(campagne(), { ...message, payload: { ...message.payload, [champ]: valeur } }));
      assert.equal(op[champ], valeur);
    }
  }
  assert.deepEqual(POWER_FX['fx.spell'].fields, PRECISIONS_SORT);
});

test('fx.spell : cavalier et monture fusionnés font une seule cible, au chiffre du cavalier', () => {
  const message = exemple('fx.spell : projectile magique');
  const cibles = (/** @type {any[]} */ targets) => /** @type {any} */ (planMjMessage(campagne({ monte: true }), { ...message, payload: { ...message.payload, casterRef: 'p:o', targets } })[0]).targets;
  const cell = { a: 6, b: 6 };
  assert.deepEqual(cibles([{ ref: 'p:h', damage: 2 }, { ref: 'pj:c1', damage: 9 }]), [{ cell, damage: 9 }]);
  assert.deepEqual(cibles([{ ref: 'p:h', damage: 2 }]), [{ cell, damage: 2 }], 'monture seule');
});

test('fx.prayer, fx.trait, fx.point, fx.action : la carte connaît exactement les valeurs du contrat', () => {
  for (const [type, nom, precisions] of /** @type {[string, string, Record<string, readonly any[]>][]} */ ([['fx.prayer', 'fx.prayer : bénédiction', PRECISIONS_PRIERE],
    ['fx.trait', 'fx.trait : régénération', PRECISIONS_TRAIT], ['fx.point', 'fx.point : ralliement', PRECISIONS_POINT], ['fx.action', 'fx.action : visée', PRECISIONS_ACTION]])) {
    assert.deepEqual(POWER_FX[type].fields, precisions, type);
    const message = exemple(nom);
    for (const [champ, valeurs] of Object.entries(precisions)) {
      for (const valeur of valeurs) {
        const [op] = /** @type {any[]} */ (planMjMessage(campagne(), { ...message, payload: { ...message.payload, [champ]: valeur } }));
        assert.equal(op[champ], valeur);
      }
    }
  }
});

test('fx.action : une jauge de recharge qui ne tient pas debout est lâchée, l’action part ; aucune autre action n’en porte', () => {
  const message = exemple('fx.action : Test de recharge');
  const jauge = (/** @type {any} */ plus) => /** @type {any} */ (planMjMessage(campagne(), { ...message, payload: { ...message.payload, ...plus } })[0]);
  assert.deepEqual(jauge({}).progress, { before: 2, gain: 1, total: 4 });
  assert.deepEqual(jauge({ progress: { before: 0, gain: 4, total: 4, ref: 'pj:c1' } }).progress, { before: 0, gain: 4, total: 4 }, 'rien d’autre ne passe');
  for (const progress of [null, 'x', { before: 3, gain: 2, total: 4 }, { before: -1, gain: 1, total: 4 }, { before: 0, gain: -1, total: 4 }, { before: 0, gain: 0, total: 0 }, { before: 0.5, gain: 1, total: 4 }, { before: 0, gain: 1 }]) {
    const op = jauge({ progress });
    assert.deepEqual([op.action, 'progress' in op], ['reload', false], JSON.stringify(progress));
  }
  assert.equal('progress' in jauge({ action: 'aim' }), false);
});

test('fx.attack : la carte reconnaît chacune des cinq issues du contrat', () => {
  const plateau = campagne();
  const message = exemple('fx.attack : coup qui porte, dégâts chiffrés');
  for (const outcome of ISSUES_ATTAQUE) {
    const ops = planMjMessage(plateau, { ...message, payload: { ...message.payload, outcome } });
    assert.deepEqual(ops.map((op) => op.op), ['attack'], outcome);
  }
});

test('fx.undo : seul le coup annulé s’efface, une fois ; un pion caché ne se trahit pas ; une trace inconnue ne fait rien', (t) => {
  const carte = ouvrir(campagne());
  t.after(() => carte.lien.close());
  const annulation = exemple('fx.undo : coup annulé');
  // Même heure que l'annulation : une blessure plus vieille que le délai de déconnexion n'est plus jouée.
  const blessure = { ...exemple('fx.wound : blessure'), at: annulation.at };
  const blesser = (/** @type {number} */ hpLost) => carte.recevoir({ ...blessure, payload: { ...blessure.payload, hpLost } });
  const annuler = (/** @type {any} */ payload) => { carte.annules.length = 0; assert.deepEqual(carte.recevoir({ ...annulation, payload }), []); return carte.annules.map((row) => row.hpLost ?? row.of); };
  assert.deepEqual(annuler({ wounds: [{ ref: 'p:o', hpLost: 4 }] }), [], 'rien n’a été joué');
  blesser(4); blesser(2);
  assert.deepEqual(annuler({ wounds: [{ ref: 'p:o', hpLost: 5 }] }), [], 'un soin d’un autre montant n’est pas ce coup');
  assert.deepEqual(annuler({ wounds: [{ ref: 'p:o', hpLost: 4 }] }), [4]);
  assert.deepEqual(annuler({ wounds: [{ ref: 'p:o', hpLost: 4 }] }), [], 'déjà effacé');
  assert.deepEqual(annuler({ deaths: ['p:o'], wounds: 'x' }), [], 'pas de mort jouée, blessures malformées');
  store.updateToken('o', { hidden: true });
  blesser(3);
  carte.publies.length = 0;
  assert.deepEqual(annuler({ wounds: [{ ref: 'p:o', hpLost: 3 }] }), [3], 'l’écran MJ efface');
  assert.deepEqual(carte.publies.filter(([type]) => type === 'fx'), [], 'rien vers la tablette');
});

// --- Récepteur de la carte : chaque exemple du sens outil → carte ---------------------------------------------------

/**
 * Effet attendu de chaque exemple de l'outil MJ (clé : nom de l'exemple). `monte` : plateau où Renaut est en selle ;
 * `avant` : messages livrés d'abord (état de départ de l'exemple).
 * @type {Record<string, { monte?: boolean, avant?: string[], effet: (carte: Carte, payload: any) => void }>}
 */
const RECEPTION_CARTE = {
  'mj.hello : démarrage de l’outil MJ': {
    effet: (c) => assert.equal(c.emis('map.hello').length, 2, 'map.hello à l’ouverture, puis en réponse'),
  },
  'mj.ping : battement': {
    effet: (c) => {
      assert.equal(c.lien.status().status, 'connected');
      assert.equal(c.emis('map.ping').length, 1, 'écho du battement');
    },
  },
  'mj.snapshot : instantané de la scène': {
    effet: (c, p) => {
      assert.equal(c.pion('p:k'), null, 'PNJ absent de l’instantané : retiré');
      assert.deepEqual(c.pion('p:o')?.hp, { current: 10, max: 10 });
      assert.equal(c.pion('pj:c1')?.color, '#aa3322');
      // Placements redits (§10) : le retrait du Profond, dans le même message, peut d'abord l'annoncer posé puis retiré.
      const retires = new Set(c.emis('map.unplaced').map((m) => m.payload.ref));
      const poses = c.emis('map.placed').map((m) => m.payload.ref).filter((ref) => !retires.has(ref));
      assert.deepEqual(poses.sort(), p.tokens.map((/** @type {any} */ t) => t.ref).sort(), 'placements redits');
    },
  },
  'mj.snapshot : instantané avec une aura en cours': {
    effet: () => assert.deepEqual(gabarits(), [{ id: 'aura:aura-1', shape: 'circle', radiusCells: 3, attachedTo: null, obscures: null }]),
  },
  'mj.snapshot : instantané sans aura en cours': {
    avant: ['mj.aura : zone qui suit son porteur'],
    effet: () => assert.deepEqual(gabarits(), [], 'aura finie pendant que la carte était fermée'),
  },
  'mj.aura : zone qui suit son porteur': {
    effet: (c) => {
      assert.deepEqual(gabarits(), [{ id: 'aura:aura-1', shape: 'circle', radiusCells: 20, attachedTo: 'o', obscures: null }]);
      assert.ok(c.publies.some(([type]) => type === 'template.place'), 'publié vers la tablette');
    },
  },
  'mj.aura : zone laissée sur place': {
    effet: () => assert.deepEqual(gabarits(), [{ id: 'aura:aura-2', shape: 'circle', radiusCells: 2.5, attachedTo: null, obscures: null }]),
  },
  'mj.aura : lumière': {
    effet: (c) => {
      assert.equal(c.pion('pj:c1').emitsLight?.range, 6);
      assert.equal(c.pion('pj:c1').lightAura?.auraId, 'aura-3', 'lumière d’avant retenue');
      assert.deepEqual(gabarits(), [], 'pas de gabarit pour une lumière');
    },
  },
  'mj.aura : ténèbres partielles': {
    effet: () => assert.deepEqual(gabarits(), [{ id: 'aura:aura-4', shape: 'circle', radiusCells: 1, attachedTo: 'u', obscures: 'partial' }]),
  },
  'mj.auraEnd : l’aura est finie': {
    avant: ['mj.aura : zone qui suit son porteur'],
    effet: (c) => {
      assert.deepEqual(gabarits(), []);
      assert.ok(c.publies.some(([type]) => type === 'template.remove'), 'retiré aussi de la tablette');
    },
  },
  'mj.roster : liste des PJ': { effet: (c, p) => assert.deepEqual(c.lien.roster(), p.characters) },
  'mj.engagements : une paire engagée': { effet: (c, p) => assert.deepEqual(c.lien.engagements(), p.pairs) },
  'mj.engagements : aucun engagement': {
    avant: ['mj.engagements : une paire engagée'],
    effet: (c) => assert.deepEqual(c.lien.engagements(), [], 'traits périmés effacés'),
  },
  'mj.turn : participant actif': {
    effet: (c) => {
      assert.equal(c.lien.activeTurn(), 'pj:c1');
      assert.equal(store.getTurn()?.tokenId, 'u');
      // Frise (ajout du 06/12/2026) : l'ordre des `ref` devient celui des pions ; ce plateau d'exemple n'a pas de vision calculée.
      assert.deepEqual(c.publies.filter(([type]) => type === 'turn.select').at(-1), ['turn.select', { tokenId: 'u', spentCells: 0, order: ['u', 'o', 'h'], activeIndex: 0, round: 1 }]);
    },
  },
  'mj.turn : ordre du tour, acteur hors scène': {
    effet: (c) => {
      assert.equal(c.lien.activeTurn(), null);
      assert.equal(store.getTurn(), null, 'aucun pion entouré');
      // `p:g` n'est pas sur la carte : il reste à son rang, en `null` (cartouche « ? »).
      assert.deepEqual(c.publies.filter(([type]) => type === 'turn.select').at(-1), ['turn.select', { tokenId: null, order: ['o', null], activeIndex: null, round: 2 }]);
    },
  },
  'mj.turn : hors tour': {
    avant: ['mj.turn : participant actif'],
    effet: (c) => {
      assert.equal(c.lien.activeTurn(), null);
      assert.equal(store.getTurn(), null);
      assert.deepEqual(c.publies.filter(([type]) => type === 'turn.select').at(-1), ['turn.select', { tokenId: null }]);
    },
  },
  'token.add : PNJ qui entre en scène': {
    effet: (c) => {
      const gnoblar = c.enReserve('p:g');
      assert.ok(gnoblar, 'pion créé dans la réserve');
      assert.equal(gnoblar.label, 'Gnoblar sauteur');
      assert.equal(gnoblar.bondCells, 12);
      assert.deepEqual(gnoblar.markers, ['prone']);
      assert.equal(c.pion('p:g'), null, 'pas sur le plateau');
    },
  },
  'token.state : PNJ blessé et sonné': {
    effet: (c) => {
      const orc = c.pion('p:o');
      assert.deepEqual(orc.hp, { current: 6, max: 10 });
      assert.equal(orc.health, 'wounded');
      assert.deepEqual(orc.markers, ['stunned', 'prone']);
      assert.deepEqual(orc.markerLevels, { stunned: 2 });
      assert.ok(c.publies.some(([type, payload]) => type === 'token.update' && payload.tokenId === 'o'), 'republié vers la tablette');
    },
  },
  'token.state : créature de L’Ombre affaiblie et vulnérable': {
    effet: (c) => {
      const orc = c.pion('p:o');
      assert.deepEqual(orc.hp, { current: 4, max: 10 });
      assert.equal(orc.health, 'critical');
      assert.deepEqual(orc.markers, ['weakened', 'defenseless']);
      assert.deepEqual(orc.markerLevels, {});
      assert.ok(c.publies.some(([type, payload]) => type === 'token.update' && payload.tokenId === 'o'), 'republié vers la tablette');
    },
  },
  'token.state : PJ monté sur son destrier': {
    effet: (c) => {
      const renaut = c.pion('pj:c1');
      assert.equal(renaut.mounted, true);
      assert.equal(renaut.rider?.ref, 'p:h');
      assert.equal(renaut.sizeCells, 2);
      assert.deepEqual(renaut.cell, { a: 6, b: 6 }, 'sur la case de la monture');
      assert.equal(c.pion('p:h'), null, 'la monture sort du plateau');
      assert.ok(c.enReserve('p:h'), 'conservée hors plateau');
    },
  },
  'token.state : PJ en Forme bestiale': {
    effet: (c) => {
      assert.equal(c.pion('pj:c1').formImageUrl, 'maps/tokens/loup.webp');
      assert.deepEqual(c.pion('pj:c1').hp, { current: 9, max: 12 });
    },
  },
  'token.state : PNJ mort par le feu': {
    effet: (c) => {
      const orc = c.pion('p:o');
      assert.equal(orc.dead, true);
      assert.equal(orc.deathCause, 'fire');
      assert.deepEqual(orc.cell, { a: 3, b: 2 }, 'reste sur sa case');
    },
  },
  'token.state : jeu sans taille, portée ni vision': {
    effet: (c) => {
      const profond = c.pion('p:k');
      assert.deepEqual(profond.hp, { current: 4, max: 9 });
      assert.deepEqual([profond.sizeCells, profond.speedCells, profond.visionDim], [1, 5, 3], 'null : la carte garde ses valeurs');
    },
  },
  'token.remove : PNJ retiré de la scène': {
    effet: (c) => {
      assert.equal(c.pion('p:o'), null);
      assert.ok((store.getCampaign()?.removedLinkedPlaces ?? []).some((place) => place.ref === 'p:o' && place.cell.a === 3 && place.cell.b === 2), 'case retenue');
      assert.ok(c.publies.some(([type, payload]) => type === 'token.delete' && payload.tokenId === 'o'));
    },
  },
  'fx.wound : blessure': {
    effet: (c) => {
      assert.deepEqual(c.effets, [[{ kind: 'wound', hpLost: 4, maxHp: 10 }, 'o']]);
      assert.ok(c.publies.some(([type]) => type === 'fx'), 'republié vers la tablette');
    },
  },
  'fx.death : mort par le feu': { effet: (c) => assert.deepEqual(c.effets, [[{ kind: 'death', cause: 'fire' }, 'o']]) },
  'fx.attack : coup qui porte, dégâts chiffrés': {
    effet: (c) => {
      assert.deepEqual(c.attaques, [{ op: 'attack', from: { a: 2, b: 2 }, to: { a: 3, b: 2 }, levelId: 'rdc', outcome: 'hit', hidden: false, damage: 4 }]);
      assert.deepEqual(c.publies.filter(([type]) => type === 'attack'), [['attack', { from: { a: 2, b: 2 }, to: { a: 3, b: 2 }, levelId: 'rdc', outcome: 'hit', damage: 4 }]]);
    },
  },
  'fx.attack : coup paré, sans dégâts': {
    effet: (c) => assert.deepEqual(c.attaques, [{ op: 'attack', from: { a: 3, b: 2 }, to: { a: 2, b: 2 }, levelId: 'rdc', outcome: 'parried', hidden: false }]),
  },
  'fx.attack : tourbillon, deux cibles': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'attack').map(([, p]) => [p.move, p.others]), [['sweep', [{ cell: c.pion('p:h')?.cell, damage: 2 }]]]),
  },
  'fx.attack : arme à poudre qui explose': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'attack').map(([, p]) => [p.weapon, p.mishap, p.others]), [['powder', 'explosion', undefined]]),
  },
  'fx.spell : projectile magique': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'),
      [['fx', { kind: 'spell', levelId: 'rdc', from: { a: 2, b: 2 }, domain: 'fire', form: 'missile', outcome: 'cast', targets: [{ cell: { a: 3, b: 2 }, damage: 6 }] }]]),
  },
  'fx.spell : focalisation, incident mineur': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'),
      [['fx', { kind: 'spell', levelId: 'rdc', from: { a: 2, b: 2 }, form: 'channel', outcome: 'cast', mishap: 'minor' }]]),
  },
  'fx.attack : souffle de feu': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'attack').map(([, p]) => [p.weapon, p.element, p.damage]), [['breath', 'fire', 9]]),
  },
  'fx.prayer : bénédiction': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'),
      [['fx', { kind: 'prayer', levelId: 'rdc', from: { a: 2, b: 2 }, outcome: 'granted', god: 'sigmar', rite: 'blessing', targets: [{ cell: { a: 3, b: 2 } }] }]]),
  },
  'fx.prayer : sans réponse, courroux': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'),
      [['fx', { kind: 'prayer', levelId: 'rdc', from: { a: 2, b: 2 }, outcome: 'unanswered', god: 'ulric', rite: 'miracle', wrath: true }]]),
  },
  'fx.trait : régénération': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'), [['fx', { kind: 'trait', levelId: 'rdc', from: { a: 3, b: 2 }, trait: 'regeneration' }]]),
  },
  'fx.point : ralliement': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'),
      [['fx', { kind: 'point', levelId: 'rdc', from: { a: 2, b: 2 }, point: 'rally', targets: [{ cell: { a: 3, b: 2 } }] }]]),
  },
  'fx.action : Test de recharge': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'),
      [['fx', { kind: 'action', levelId: 'rdc', from: { a: 2, b: 2 }, action: 'reload', progress: { before: 2, gain: 1, total: 4 } }]]),
  },
  'fx.action : visée': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'),
      [['fx', { kind: 'action', levelId: 'rdc', from: { a: 2, b: 2 }, action: 'aim', targets: [{ cell: { a: 3, b: 2 } }] }]]),
  },
  'fx.attack : lance-flammes, trois cibles, un champ de force': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'attack').map(([, p]) => [p.weapon, p.damage, p.others]),
      [['flamer', 5, [{ cell: { a: 6, b: 6 }, damage: 3 }, { cell: { a: 9, b: 9 }, defence: 'field' }]]]),
  },
  'fx.spell : télékinésie poussée, péril du Warp': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'),
      [['fx', { kind: 'spell', levelId: 'rdc', from: { a: 2, b: 2 }, outcome: 'cast', domain: 'telekinesis', push: true, peril: 'shockwave', targets: [{ cell: { a: 3, b: 2 }, damage: 4 }] }]]),
  },
  'fx.spell : purge du Warp, phénomène psychique': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'),
      [['fx', { kind: 'spell', levelId: 'rdc', from: { a: 2, b: 2 }, outcome: 'cast', form: 'purge', phenomenon: 'frost' }]]),
  },
  'fx.point : Destin brûlé': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'), [['fx', { kind: 'point', levelId: 'rdc', from: { a: 2, b: 2 }, point: 'destiny-burnt' }]]),
  },
  'fx.action : premiers soins': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'),
      [['fx', { kind: 'action', levelId: 'rdc', from: { a: 2, b: 2 }, action: 'first-aid', targets: [{ cell: { a: 3, b: 2 } }] }]]),
  },
  'fx.attack : tir arrêté par un abri': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'attack'),
      [['attack', { from: { a: 2, b: 2 }, to: { a: 3, b: 2 }, levelId: 'rdc', outcome: 'miss', weapon: 'arrow', defence: 'cover' }]]),
  },
  'fx.spell : tradition des Runes': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'),
      [['fx', { kind: 'spell', levelId: 'rdc', from: { a: 2, b: 2 }, outcome: 'cast', domain: 'runes', targets: [{ cell: { a: 3, b: 2 } }] }]]),
  },
  'fx.spell : concentration rompue': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'),
      [['fx', { kind: 'spell', levelId: 'rdc', from: { a: 2, b: 2 }, outcome: 'cast', domain: 'air', form: 'concentrate-broken' }]]),
  },
  'fx.trait : piétinement': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'),
      [['fx', { kind: 'trait', levelId: 'rdc', from: { a: 3, b: 2 }, trait: 'trample', targets: [{ cell: { a: 2, b: 2 } }] }]]),
  },
  'fx.point : démence, panique': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'),
      [['fx', { kind: 'point', levelId: 'rdc', from: { a: 2, b: 2 }, point: 'madness-panic' }]]),
  },
  'fx.attack : tir de Yith, empalement et blessure grave': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'attack'),
      [['attack', { from: { a: 2, b: 2 }, to: { a: 3, b: 2 }, levelId: 'rdc', outcome: 'hit', damage: 9, weapon: 'yith', impale: true, grave: true }]]),
  },
  'fx.spell : magie du Mythe': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'),
      [['fx', { kind: 'spell', levelId: 'rdc', from: { a: 2, b: 2 }, outcome: 'cast', domain: 'mythos', targets: [{ cell: { a: 3, b: 2 } }] }]]),
  },
  'fx.trait : assaut mental': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'),
      [['fx', { kind: 'trait', levelId: 'rdc', from: { a: 3, b: 2 }, trait: 'mind-assault', targets: [{ cell: { a: 2, b: 2 } }] }]]),
  },
  'fx.point : folie permanente': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'),
      [['fx', { kind: 'point', levelId: 'rdc', from: { a: 2, b: 2 }, point: 'insanity-permanent' }]]),
  },
  'fx.action : pavois planté au nord': {
    effet: (c) => assert.deepEqual(c.publies.filter(([type]) => type === 'fx'), [['fx', { kind: 'action', levelId: 'rdc', from: { a: 3, b: 2 }, action: 'pavise', facing: 'north' }]]),
  },
  'fx.undo : coup annulé': {
    avant: ['fx.wound : blessure'],
    effet: (c) => {
      assert.deepEqual(c.annules, [{ tokenId: 'o', of: 'wound', hpLost: 4 }]);
      assert.deepEqual(c.publies.filter(([type]) => type === 'fx').at(-1), ['fx', { kind: 'undo', tokenId: 'o', of: 'wound', hpLost: 4 }]);
    },
  },
  'fx.undo : mort et sort de zone annulés': {
    avant: ['fx.death : mort par le feu'],
    effet: (c) => {
      assert.deepEqual(c.annules, [{ tokenId: 'o', of: 'death' }]);
      assert.deepEqual(c.cerclesAnnules, ['iq-1']);
    },
  },
  'mount.request : demande de remonte': {
    effet: (c) => assert.deepEqual(c.emis('mount.refused').map((m) => m.payload), [{ riderRef: 'pj:c1', mountRef: 'p:h', reason: 'not-adjacent' }],
      'cavalier et monture posés sans se toucher'),
  },
  'mount.split : démontage': {
    monte: true,
    effet: (c) => {
      assert.deepEqual(c.pion('p:h')?.cell, { a: 6, b: 6 }, 'la monture reste sur la case du pion fusionné');
      // Décision du MJ (recette du 06/11, splitMount) : le cavalier, à pied, va sur la case libre adjacente la plus
      // proche ; la pose armée du contrat §8.2 ne sert plus que faute de case libre.
      const renaut = c.pion('pj:c1');
      assert.deepEqual([renaut?.mounted, renaut?.rider, renaut?.sizeCells, renaut?.cell], [false, null, 1, { a: 5, b: 6 }]);
      assert.deepEqual(c.poses, [], 'une case libre : pas de pose armée');
    },
  },
  'mj.distanceQuery : distance entre deux pions': {
    effet: (c) => assert.deepEqual(c.emis('map.distance').map((m) => m.payload), [{ queryId: 'dq-1', cells: 1 }]),
  },
  'mj.impactQuery : point d’impact d’un sort de zone': {
    effet: (c) => assert.deepEqual(c.lien.impact(), { queryId: 'iq-1', label: 'Boule de feu', radiusCells: 3, levelId: 'rdc' }),
  },
  'mj.impactCancel : l’outil n’attend plus': {
    avant: ['mj.impactQuery : point d’impact d’un sort de zone'],
    effet: (c) => {
      assert.equal(c.lien.impact(), null, 'mode « point d’impact » quitté');
      assert.equal(c.emis('map.impact').length, 0, 'sans réponse');
    },
  },
};

test('récepteur de la carte : un effet attendu pour chaque exemple de l’outil MJ, et chaque type couvert', () => {
  const depuisOutil = EXEMPLES.filter((e) => TYPES_OUTIL_VERS_CARTE.includes(e.message.type));
  assert.deepEqual(Object.keys(RECEPTION_CARTE).sort(), depuisOutil.map((e) => e.nom).sort());
  assert.deepEqual([...new Set(depuisOutil.map((e) => e.message.type))].sort(), [...TYPES_OUTIL_VERS_CARTE].sort());
});

test('récepteur de la carte : chaque exemple de l’outil MJ est traité sans erreur, avec l’effet attendu', async (t) => {
  for (const { nom, message } of EXEMPLES.filter((e) => TYPES_OUTIL_VERS_CARTE.includes(e.message.type))) {
    await t.test(nom, () => {
      const attendu = RECEPTION_CARTE[nom];
      const c = ouvrir(campagne({ monte: attendu.monte }));
      // Une liaison laissée ouverte reste abonnée au store partagé et s'y disputerait le tour avec la suivante.
      try {
        for (const prealable of attendu.avant ?? []) assert.deepEqual(c.recevoir(exemple(prealable)), [], `préalable ${prealable}`);
        c.effets.length = 0;
        c.attaques.length = 0;
        assert.deepEqual(c.recevoir(message), [], 'aucun console.error');
        assert.equal(c.lien.status().status, 'connected');
        attendu.effet(c, message.payload);
      } finally {
        c.lien.close();
      }
    });
  }
});

// --- Producteurs de la carte : chaque type du sens carte → outil ------------------------------------------------------

test('producteurs de la carte : chaque type du sens carte → outil est émis, et tout ce qui part est conforme au contrat', (t) => {
  const c = ouvrir(campagne()); // map.hello
  t.after(() => c.lien.close());
  c.lien.tick(); // map.ping
  c.recevoir(exemple('mj.snapshot : instantané de la scène')); // map.placed pour chaque pion posé
  c.recevoir(exemple('mj.distanceQuery : distance entre deux pions')); // map.distance mesurée
  c.recevoir(exemple('token.remove : PNJ retiré de la scène')); // map.unplaced
  c.recevoir(exemple('mj.distanceQuery : distance entre deux pions')); // map.distance non mesurable (pion retiré)
  c.recevoir(exemple('mount.request : demande de remonte')); // mount.refused (pas adjacents)
  store.moveTokenToCell('h', { a: 3, b: 2 }); // map.adjacency
  c.recevoir(exemple('mount.request : demande de remonte')); // mount.accepted
  assert.equal(c.lien.reportMove('u', [{ a: 2, b: 2 }, { a: 2, b: 3 }, { a: 2, b: 4 }, { a: 2, b: 5 }, { a: 2, b: 6 }, { a: 2, b: 7 }, { a: 2, b: 8 }]), true); // map.ran
  assert.equal(c.lien.reportTurnReset('u'), true); // map.turnReset
  c.recevoir(exemple('mj.impactQuery : point d’impact d’un sort de zone'));
  assert.ok(c.lien.answerImpact({ a: 3, b: 3 })); // map.impact validé
  const seconde = exemple('mj.impactQuery : point d’impact d’un sort de zone');
  c.recevoir({ ...seconde, payload: { ...seconde.payload, queryId: 'iq-2' } });
  assert.equal(c.lien.cancelImpact(), true); // map.impact abandonné

  const erreurs = c.envoyes.flatMap((message, i) => validerMessage(message).map((erreur) => `#${i} ${erreur}`));
  assert.deepEqual(erreurs, []);
  const emis = new Set(c.envoyes.map((m) => m.type));
  assert.deepEqual(TYPES_CARTE_VERS_OUTIL.filter((type) => !emis.has(type)), [], 'types du contrat jamais émis par la carte');
  assert.ok(c.envoyes.every((m) => TYPES_CARTE_VERS_OUTIL.includes(m.type)), 'rien d’émis hors du sens carte → outil');
  assert.deepEqual(c.emis('map.distance').map((m) => m.payload.cells), [1, null]);
  assert.deepEqual(c.emis('map.impact').map((m) => m.payload.cancelled ?? false), [false, true]);
});
