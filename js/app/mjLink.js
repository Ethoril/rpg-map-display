// @ts-check
/**
 * Liaison outil MJ Warhammer, côté carte (docs/CONTRAT-LIAISON-OUTIL-MJ.md §2-§7).
 *
 * Partie pure : traduit un message de l'outil MJ en **opérations** sur la campagne, sans rien
 * exécuter. L'exécution (store, puis `transport.publish` vers la tablette) et le canal
 * BroadcastChannel viennent par-dessus ; les garder séparés laisse tester la traduction sans
 * navigateur ni Firebase.
 *
 * Un pion lié se retrouve par `link.ref`, sur le plateau comme en réserve. Un `ref` PNJ inconnu
 * crée un pion **en réserve** (contrat §7 : le MJ le pose) ; un `ref` PJ inconnu ne crée rien, il
 * attend la liaison durable faite par le MJ (contrat §3).
 */
import { isLinkedToken, isTokenLibraryPath } from '../core/schema.js';
import { movementRulesFor } from '../state/selection.js';
import { ranStartIndex } from '../state/movePlan.js';
import { movementStepCost } from '../movement/reachable.js';
import { parseFx } from '../render/layers/fx.js';
import { distanceBetweenFootprints, footprintsAdjacent, gridFor } from '../grid/index.js';
import { attachedTemplateOrigin } from '../render/layers/templates.js';
import { AURA_TEMPLATE_PREFIX, AURA_ZONE_COLOR, AURA_DARKNESS_COLOR, TOKEN_TORCH_DEFAULT, VISION_MAX_RANGE_CELLS } from '../core/constants.js';
import { LIAISON_CARTE } from '../core/donnees-communes.js';
import { parseMjTurnPayload, filterTurnOrderForPlayers, turnSelectPayload } from './turnOrder.js';

/** @typedef {import('../core/types.js').Token} Token */
/** @typedef {import('../core/types.js').Campaign} Campaign */
/** @typedef {import('../core/types.js').LinkedPlace} LinkedPlace */
/** @typedef {import('../core/types.js').Cell} Cell */
/** @typedef {import('./turnOrder.js').TurnFrise} TurnFrise */
/**
 * Issue d'une attaque, arbitrée par l'outil MJ (contrat §9.3) : cinq issues, et non trois ;
 * `fumble` n'en est pas une, il se lit comme un `miss` côté outil MJ.
 * @typedef {'hit'|'miss'|'critical'|'parried'|'dodged'} AttackOutcome
 */

/**
 * État d'un pion lié tel que l'outil MJ l'envoie (contrat §4).
 * @typedef {Object} MjTokenState
 * @property {string} ref
 * @property {string} label
 * @property {'pj'|'allie'|'ennemi'|'neutre'} camp
 * @property {'pc'|'npc'} kind
 * @property {boolean} visionSource
 * @property {string|null} imageUrl `data:` ≤ 24 Kio, chemin relatif sous `maps/tokens/`, ou `null` (ne pas toucher)
 * @property {string|null} [formImageUrl] Image de Forme bestiale : chemin sous `maps/tokens/`, `null` l'efface, clé absente = inchangé (contrat §4, §6)
 * @property {string|null} [color] PJ seulement : couleur propre, `#rrggbb` (contrat §4, lot P2)
 * @property {number} sizeCells
 * @property {number|null} speedCells
 * @property {number|null} runCells
 * @property {number} [bondCells] Portée de Bond en cases (2 × runCells) ; absent ou invalide = pas de Bond
 * @property {number} visionDim
 * @property {{ current: number, max: number }} hp
 * @property {'unharmed'|'wounded'|'critical'} health
 * @property {string[]} markers
 * @property {Record<string, number>} markerLevels
 * @property {boolean} dead
 * @property {string|null} [deathCause]
 * @property {boolean} [mounted]
 * @property {import('../core/types.js').RiderOverlay|null} [rider] monture fusionnée (contrat §8.1)
 */

/**
 * `place` d'un `reserveAdd` : la case retenue du même `ref` (mémoire des cases, contrat §7), où le
 * poser ; celui d'un `remove` : la case à retenir, pour un pion qui quitte le plateau.
 * @typedef {{ op: 'reserveAdd', ref: string, token: Record<string, any>, place?: LinkedPlace }
 *   | { op: 'update', tokenId: string, patch: Record<string, any> }
 *   | { op: 'mounted', tokenId: string, mounted: boolean }
 *   | { op: 'remove', tokenId: string, where: 'board'|'reserve', place?: LinkedPlace }
 *   | { op: 'awaitBinding', ref: string, label: string }
 *   | { op: 'fx', ref: string, tokenId: string, hidden: boolean, fx: NonNullable<ReturnType<typeof parseFx>> }
 *   | { op: 'attack', from: Cell, to: Cell, levelId: string, outcome: AttackOutcome, hidden: boolean, damage?: number } & AttackDetails
 *   | ({ op: 'power', hidden: boolean } & PowerFx)
 *   | { op: 'merge', riderTokenId: string, mountTokenId: string }
 *   | { op: 'split', riderTokenId: string, mountTokenId: string }
 *   | { op: 'impactQuery', query: ImpactQuery }
 *   | { op: 'impactCancel', queryId: string|number }
 *   | { op: 'undoFx', undone: UndoneFx[], impactId: string|number|null }} MjLinkOperation
 */

/**
 * Blessure ou mort annulée par le MJ dans son outil (`fx.undo`, contrat §9.8).
 * @typedef {{ ref: string, of: 'wound', hpLost: number }|{ ref: string, of: 'death', hpLost?: undefined }} UndoneFx
 */

/**
 * Demande de point d'impact d'un sort de zone (`mj.impactQuery`, contrat §10.1, version 3).
 * `casterLevelId` : étage du lanceur s'il est posé, sinon `null` (l'écran MJ prend l'étage affiché).
 * @typedef {{ queryId: string|number, label: string, radiusCells: number, casterRef: string|null, casterLevelId: string|null }} ImpactQuery
 */

/**
 * Demande de point d'impact en cours, l'étage résolu.
 * @typedef {{ queryId: string|number, label: string, radiusCells: number, levelId: string }} PendingImpact
 */

/** Longueur maximale du `label` d'un `mj.impactQuery` (contrat §10.1). */
export const IMPACT_LABEL_MAX = 40;

/** Champs que l'outil MJ écrit sur un pion lié (contrat §1). */
const OWNED_KEYS = /** @type {const} */ ([
  'label', 'kind', 'camp', 'visionSource', 'sizeCells', 'speedCells', 'runCells', 'visionDim',
  'hp', 'health', 'markers', 'markerLevels', 'dead', 'deathCause', 'imageUrl',
]);

/**
 * Patch des champs détenus par l'outil MJ. Une valeur absente ou nulle ne touche pas le pion :
 * `imageUrl: null` laisse l'image d'un PJ, `speedCells: null` (Mouvement inconnu) garde la portée
 * saisie sur la carte.
 *
 * @param {MjTokenState} state
 * @returns {Record<string, any>}
 */
export function patchFromState(state) {
  /** @type {Record<string, any>} */
  const patch = {};
  for (const key of OWNED_KEYS) {
    const value = /** @type {any} */ (state)[key];
    if (value !== null && value !== undefined) patch[key] = value;
  }
  // La monture fusionnée (contrat §8.1) : `null` y a un sens, la fusion est défaite.
  // Bond (contrat §4) : champ facultatif, entier >= 0 ; absent ou invalide = pas de Bond (cavalier descendu) :
  // `null` retire le champ du pion (le store l'efface), comme `deathCause: null`.
  patch.bondCells = Number.isInteger(state.bondCells) && /** @type {number} */ (state.bondCells) >= 0 ? state.bondCells : null;
  if (state.rider !== undefined) patch.rider = state.rider;
  // La couleur d'un PJ (contrat §4) : `null` aussi, le MJ l'a retirée du profil.
  if (state.color !== undefined) patch.color = state.color;
  // Image de forme (contrat §4, §6) : `null` y a un sens (la forme est quittée), une clé absente non (outil
  // plus ancien). Une valeur invalide est ignorée, le pion ne change pas. `imageUrl` n'est jamais touché.
  if (state.formImageUrl === null || isTokenLibraryPath(state.formImageUrl)) patch.formImageUrl = state.formImageUrl;
  // MAP-06 (08/11) : `deathCause: null` aussi — un pion relevé ne garde pas l'ancienne cause.
  // Le store retire le champ (`updateToken`), le schéma ne connaissant pas de cause nulle.
  if (state.deathCause === null) patch.deathCause = null;
  return patch;
}

/**
 * Pion lié d'un `ref`, sur le plateau ou en réserve.
 *
 * @param {Campaign} campaign
 * @param {string} ref
 * @returns {{ token: Token, where: 'board'|'reserve' }|null}
 */
export function findLinkedToken(campaign, ref) {
  const board = campaign.tokens.find((t) => isLinkedToken(t) && t.link?.ref === ref);
  if (board) return { token: board, where: 'board' };
  const reserved = (campaign.reserve || []).find((t) => isLinkedToken(t) && t.link?.ref === ref);
  return reserved ? { token: reserved, where: 'reserve' } : null;
}

/**
 * Ne garde du patch que ce qui change, pour ne rien republier pour rien.
 *
 * @param {Token} token
 * @param {Record<string, any>} patch
 * @returns {Record<string, any>}
 */
function changedOnly(token, patch) {
  return Object.fromEntries(
    Object.entries(patch).filter(([key, value]) => JSON.stringify(/** @type {any} */ (token)[key] ?? (key === 'rider' || key === 'color' || key === 'deathCause' || key === 'formImageUrl' || key === 'bondCells' ? null : undefined)) !== JSON.stringify(value))
  );
}

/**
 * Retrait d'un pion lié non PJ (contrat §7). Un pion du plateau retient sa place (étage, case, caché
 * ou non) pour que `token.add` du même `ref` la lui rende ; un pion de la réserve n'est nulle part,
 * il ne retient rien.
 *
 * @param {Token} token
 * @param {'board'|'reserve'} where
 * @returns {MjLinkOperation}
 */
function removeOperation(token, where) {
  const ref = token.link?.ref;
  if (where !== 'board' || !ref) return { op: 'remove', tokenId: token.id, where };
  return { op: 'remove', tokenId: token.id, where, place: { ref, levelId: token.levelId, cell: { a: token.cell.a, b: token.cell.b }, hidden: token.hidden === true } };
}

/**
 * Opérations d'un état de pion (`token.add`, `token.state`, ou ligne d'un instantané).
 *
 * @param {Campaign} campaign
 * @param {MjTokenState} state
 * @returns {MjLinkOperation[]}
 */
export function planTokenState(campaign, state) {
  const found = findLinkedToken(campaign, state.ref);
  if (!found) {
    if (state.ref.startsWith('pj:')) return [{ op: 'awaitBinding', ref: state.ref, label: state.label }];
    // `deathCause: null` n'a de sens que sur un pion existant (MAP-06) : un pion neuf n'a pas de cause.
    const { rider, deathCause, formImageUrl, bondCells, ...fields } = patchFromState(state);
    if (bondCells !== null) fields.bondCells = bondCells;
    if (deathCause) fields.deathCause = deathCause;
    if (formImageUrl) fields.formImageUrl = formImageUrl;
    // Mémoire des cases (contrat §7) : un `ref` retiré plus tôt revient là où il était, si la pose le permet.
    const place = (campaign.removedLinkedPlaces ?? []).find((p) => p.ref === state.ref);
    return [{ op: 'reserveAdd', ref: state.ref, token: { ...fields, ...(rider ? { rider } : {}), link: { source: 'outil-mj', ref: state.ref }, mounted: state.mounted === true }, ...(place ? { place } : {}) }];
  }
  /** @type {MjLinkOperation[]} */
  const ops = [];
  // Montures (contrat §8) : fusion quand le cavalier passe monté et que sa monture est sur le
  // plateau ; séparation quand il descend alors que sa monture attend hors plateau. Avant le patch,
  // qui donne au pion fusionné la taille de la monture une fois sur sa case.
  const mergeWith = state.mounted === true && state.rider?.ref ? findLinkedToken(campaign, state.rider.ref) : null;
  if (mergeWith?.where === 'board') ops.push({ op: 'merge', riderTokenId: found.token.id, mountTokenId: mergeWith.token.id });
  const splitFrom = state.mounted === false ? planSplit(campaign, found, found.token.rider?.ref) : null;
  if (splitFrom) ops.push(splitFrom);
  const patch = changedOnly(found.token, patchFromState(state));
  if (Object.keys(patch).length) ops.push({ op: 'update', tokenId: found.token.id, patch });
  if (typeof state.mounted === 'boolean' && state.mounted !== (found.token.mounted === true)) {
    ops.push({ op: 'mounted', tokenId: found.token.id, mounted: state.mounted });
  }
  return ops;
}

/**
 * Séparation d'un pion fusionné (contrat §8.2) : seulement si le cavalier est monté sur le plateau
 * et sa monture hors plateau. Sinon rien, ce qui rend `mount.split` et le `token.state` qui le
 * suit rejouables dans n'importe quel ordre.
 *
 * @param {Campaign} campaign
 * @param {{ token: Token, where: 'board'|'reserve' }|null} rider
 * @param {string|null|undefined} mountRef
 * @returns {MjLinkOperation|null}
 */
function planSplit(campaign, rider, mountRef) {
  if (!rider || rider.where !== 'board' || rider.token.mounted !== true || typeof mountRef !== 'string') return null;
  const mount = findLinkedToken(campaign, mountRef);
  return mount?.where === 'reserve' ? { op: 'split', riderTokenId: rider.token.id, mountTokenId: mount.token.id } : null;
}

/**
 * Réponse à `mount.request { riderRef, mountRef }` (contrat §8.2) : refus `not-adjacent` quand les
 * deux pions sont posés sans se toucher, accord sinon. Un pion absent du plateau ne se vérifie pas.
 *
 * @param {Campaign} campaign
 * @param {any} payload
 * @returns {{ type: 'mount.accepted'|'mount.refused', payload: { riderRef: string, mountRef: string, reason?: 'not-adjacent' } }|null}
 */
export function answerMountRequest(campaign, payload) {
  const riderRef = payload?.riderRef;
  const mountRef = payload?.mountRef;
  if (typeof riderRef !== 'string' || typeof mountRef !== 'string') return null;
  const rider = findLinkedToken(campaign, riderRef);
  const mount = findLinkedToken(campaign, mountRef);
  const accepted = { type: /** @type {const} */ ('mount.accepted'), payload: { riderRef, mountRef } };
  if (rider?.where !== 'board' || mount?.where !== 'board') return accepted;
  const level = campaign.levels.find((l) => l.id === mount.token.levelId);
  const adjacent = rider.token.levelId === mount.token.levelId && level !== undefined && footprintsAdjacent(level, rider.token, mount.token);
  return adjacent ? accepted : { type: 'mount.refused', payload: { riderRef, mountRef, reason: 'not-adjacent' } };
}

/**
 * Pions liés posés, `ref` → étage (contrat §10, `map.placed`). La réserve n'est pas posée.
 *
 * @param {Campaign} campaign
 * @returns {Map<string, string>}
 */
export function placedLinkedRefs(campaign) {
  /** @type {Map<string, string>} */
  const placed = new Map();
  for (const token of campaign.tokens) {
    if (isLinkedToken(token) && token.link) placed.set(token.link.ref, token.levelId);
  }
  return placed;
}

/**
 * Côté d'un camp de l'outil MJ : PJ et alliés d'un bord, ennemis de l'autre, neutres d'aucun.
 * @param {Token['camp']} camp @returns {'groupe'|'ennemis'|null}
 */
function campSide(camp) {
  if (camp === 'pj' || camp === 'allie') return 'groupe';
  return camp === 'ennemi' ? 'ennemis' : null;
}

/**
 * Paires de pions liés adjacents de camps opposés (contrat §10, `map.adjacency`) : emprises
 * comprises, 8 voisines en carré (§14, D4), même étage. Un mort ne s'engage plus. Paires et
 * membres triés, pour un message stable.
 *
 * @param {Campaign} campaign
 * @returns {[string, string][]}
 */
export function adjacencyPairs(campaign) {
  const linked = campaign.tokens.filter((t) => isLinkedToken(t) && t.link && t.dead !== true && campSide(t.camp) !== null);
  /** @type {[string, string][]} */
  const pairs = [];
  for (let i = 0; i < linked.length; i++) {
    for (let j = i + 1; j < linked.length; j++) {
      const first = linked[i];
      const second = linked[j];
      if (first.levelId !== second.levelId || campSide(first.camp) === campSide(second.camp)) continue;
      const level = campaign.levels.find((l) => l.id === first.levelId);
      if (!level || !footprintsAdjacent(level, first, second)) continue;
      const refs = /** @type {[string, string]} */ ([/** @type {any} */ (first.link).ref, /** @type {any} */ (second.link).ref].sort());
      pairs.push(refs);
    }
  }
  /** @param {string} x @param {string} y */
  const ordinal = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
  return pairs.sort((p, q) => ordinal(p[0], q[0]) || ordinal(p[1], q[1]));
}

/**
 * Réponse à `mj.distanceQuery { fromRef, toRef, queryId }` (contrat §10, §14 D4) : la plus courte
 * `grid.distance` entre une case de chaque emprise, en cases (diagonale 1,5 en carré). `cells`
 * vaut `null` quand un pion n'est pas posé ou que les deux sont sur des étages différents : la
 * carte ne sait pas répondre, mais elle répond, pour que l'outil MJ n'attende pas.
 *
 * @param {Campaign} campaign
 * @param {any} payload
 * @returns {{ queryId: string|number, cells: number|null }|null}
 */
export function answerDistanceQuery(campaign, payload) {
  const { fromRef, toRef, queryId } = payload ?? {};
  if (typeof fromRef !== 'string' || typeof toRef !== 'string' || (typeof queryId !== 'string' && typeof queryId !== 'number')) return null;
  /** @param {string} ref */
  const placed = (ref) => campaign.tokens.find((t) => isLinkedToken(t) && (t.link?.ref === ref || t.rider?.ref === ref)) ?? null;
  const from = placed(fromRef);
  const to = placed(toRef);
  const level = from ? campaign.levels.find((l) => l.id === from.levelId) : undefined;
  if (!from || !to || !level || from.levelId !== to.levelId) return { queryId, cells: null };
  return { queryId, cells: distanceBetweenFootprints(level, from, to) };
}

/** @param {unknown} queryId @returns {queryId is string|number} */
const isQueryId = (queryId) => typeof queryId === 'string' || (typeof queryId === 'number' && Number.isFinite(queryId));

/**
 * Lecture d'un `mj.impactQuery` (contrat §10.1) : `queryId` texte ou nombre, `radiusCells` nombre
 * ≥ 0, `label` borné à 40 caractères, `casterRef` ou `null`. L'étage du lanceur est celui de son
 * pion posé, monture fusionnée comprise (`rider.ref`), comme pour `answerDistanceQuery`.
 *
 * @param {Campaign} campaign
 * @param {any} payload
 * @returns {ImpactQuery|null}
 */
export function parseImpactQuery(campaign, payload) {
  const { queryId, label, radiusCells, casterRef } = payload ?? {};
  if (!isQueryId(queryId) || typeof radiusCells !== 'number' || !Number.isFinite(radiusCells) || radiusCells < 0) return null;
  const ref = typeof casterRef === 'string' && casterRef ? casterRef : null;
  const caster = ref ? campaign.tokens.find((t) => isLinkedToken(t) && (t.link?.ref === ref || t.rider?.ref === ref)) : null;
  return {
    queryId,
    label: (typeof label === 'string' ? label : '').slice(0, IMPACT_LABEL_MAX),
    radiusCells,
    casterRef: ref,
    casterLevelId: caster ? caster.levelId : null,
  };
}

/**
 * `refs` d'un point d'impact (contrat §10.1, `map.impact`) : les pions liés posés sur l'étage dont
 * l'emprise a au moins une case à une `grid.distance` ≤ `radiusCells` de la case visée — même
 * géométrie que `map.distance` (§14 D4 : octile en carré, hexagonale en hexagone). Cachés et morts
 * compris ; une monture fusionnée donne sa `ref` et `rider.ref`. Sans doublon, dans l'ordre du
 * plateau. Un pion non lié n'y est jamais.
 *
 * @param {Campaign} campaign
 * @param {string} levelId
 * @param {import('../core/types.js').Cell} cell
 * @param {number} radiusCells
 * @returns {string[]}
 */
export function impactRefs(campaign, levelId, cell, radiusCells) {
  const level = campaign.levels.find((l) => l.id === levelId);
  if (!level) return [];
  /** @type {Set<string>} */
  const refs = new Set();
  const target = { cell: { a: cell.a, b: cell.b }, sizeCells: 1 };
  for (const token of campaign.tokens) {
    if (!isLinkedToken(token) || !token.link || token.levelId !== levelId) continue;
    if (distanceBetweenFootprints(level, target, token) > radiusCells) continue;
    refs.add(token.link.ref);
    if (token.rider?.ref) refs.add(token.rider.ref);
  }
  return [...refs];
}

/**
 * Paires `mj.engagements` valides : deux `ref` textuels distincts.
 * @param {any} payload @returns {[string, string][]}
 */
export function parseEngagements(payload) {
  const pairs = Array.isArray(payload?.pairs) ? payload.pairs : [];
  return pairs
    .filter((/** @type {any} */ p) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string' && p[0] !== p[1])
    .map((/** @type {[string, string]} */ p) => /** @type {[string, string]} */ ([p[0], p[1]]));
}

/**
 * Précisions facultatives d'une attaque (contrat §9.3, révision du 23/12/2026), listes fermées : ce que la
 * tablette montre de l'arme, du mouvement et de la maladresse. Une valeur inconnue est lâchée sans refuser le coup.
 */
const ATTACK_WEAPONS = /** @type {const} */ (['arrow', 'powder', 'thrown', 'bomb', 'net', 'brawl', 'breath', 'gaze', 'web', 'vomit', 'howl', 'tentacles']);
/** Nature d'un souffle. */
const ATTACK_ELEMENTS = /** @type {const} */ (['fire', 'cold', 'poison', 'corrosion', 'lightning', 'smoke']);
const ATTACK_MOVES = /** @type {const} */ (['charge', 'sweep']);
const ATTACK_MISHAPS = /** @type {const} */ (['fumble', 'explosion']);
/** Au-delà, les autres cibles d'un même coup ne sont plus montrées. */
const ATTACK_OTHERS_MAX = 12;

/**
 * @typedef {{
 *   weapon?: typeof ATTACK_WEAPONS[number],
 *   element?: typeof ATTACK_ELEMENTS[number],
 *   move?: typeof ATTACK_MOVES[number],
 *   mishap?: typeof ATTACK_MISHAPS[number],
 *   others?: { cell: Cell, damage?: number }[],
 * }} AttackDetails
 */

/** Issues reconnues d'une attaque (contrat §9.3), sensibles à la casse. */
const ATTACK_OUTCOMES = /** @type {const} */ (['hit', 'miss', 'critical', 'parried', 'dodged']);

/**
 * Pouvoirs montrés à la table (contrat §9.4) : un message de l'outil MJ devient un `fx` du genre indiqué, avec des cases.
 * Chaque champ a sa liste fermée ; une valeur inconnue est lâchée sans refuser le message.
 * @type {Record<string, { kind: PowerFx['kind'], ref: string, fields: Record<string, readonly (string|boolean)[]> }>}
 */
export const POWER_FX = {
  'fx.spell': {
    kind: 'spell',
    ref: 'casterRef',
    fields: {
      domain: ['petty', 'fire', 'heavens', 'metal', 'beasts', 'life', 'light', 'death', 'shadow', 'high', 'sea', 'elven', 'witchcraft', 'hedgecraft',
        'necromancy', 'daemonology', 'nurgle', 'slaanesh', 'tzeentch', 'waaagh', 'maw'],
      form: ['channel', 'missile', 'area', 'wall', 'vortex', 'ward', 'boon', 'curse', 'heal', 'teleport', 'summon'],
      outcome: ['cast', 'failed', 'dispelled'],
      mishap: ['minor', 'major'],
    },
  },
  'fx.prayer': {
    kind: 'prayer',
    ref: 'casterRef',
    fields: {
      outcome: ['granted', 'unanswered'],
      god: ['sigmar', 'ulric', 'shallya', 'morr', 'manann', 'myrmidia', 'rhya', 'taal', 'verena', 'ranald', 'handrich', 'solkan', 'stromfels', 'mathlann'],
      rite: ['blessing', 'miracle'],
      wrath: [true],
    },
  },
  'fx.trait': { kind: 'trait', ref: 'ref', fields: { trait: ['regeneration', 'corrosive', 'split', 'phoenix'] } },
  'fx.point': { kind: 'point', ref: 'ref', fields: { point: ['fortune', 'fate', 'momentum', 'momentum-lost', 'rally', 'corruption'] } },
};
/** Blessures et morts retenues pour une annulation : l'historique de l'outil MJ garde 50 commandes. */
const PLAYED_FX_MAX = 200;
/** Cibles montrées d'un même pouvoir. */
const POWER_TARGETS_MAX = 24;

/**
 * @typedef {{ queryId: string|number, levelId: string, cell: Cell, radiusCells: number }} ImpactAnswered dernier point d'impact validé
 * @typedef {{
 *   kind: 'spell'|'prayer'|'trait'|'point',
 *   levelId: string, from: Cell, targets?: { cell: Cell, damage?: number }[], area?: { cell: Cell, radiusCells: number },
 *   [field: string]: any,
 * }} PowerFx
 */

/**
 * Pion lié **posé** d'une `ref` : la réserve n'est pas sur le plateau, et une monture fusionnée répond par le
 * pion du cavalier (`rider.ref`).
 * @param {Campaign} campaign @param {unknown} ref @returns {Token|null}
 */
function placedByRef(campaign, ref) {
  if (typeof ref !== 'string' || !ref) return null;
  return campaign.tokens.find((t) => isLinkedToken(t) && (t.link?.ref === ref || t.rider?.ref === ref)) ?? null;
}

/**
 * Opération d'un pouvoir (`POWER_FX`, contrat §9.4). Rien si son auteur n'est pas posé ; rien vers la tablette s'il est
 * caché, ou si toutes ses cibles le sont. Une cible inconnue, cachée ou d'un autre étage sort de la liste.
 * @param {Campaign} campaign @param {string} type @param {any} payload @param {ImpactAnswered|null} impact
 * @returns {MjLinkOperation[]}
 */
function planPower(campaign, type, payload, impact) {
  const { kind, ref, fields } = POWER_FX[type];
  const author = placedByRef(campaign, payload[ref]);
  if (!author) return [];
  const rows = (Array.isArray(payload.targets) ? payload.targets : []).slice(0, POWER_TARGETS_MAX);
  // Cavalier et monture fusionnés sont un seul pion : une seule cible, avec le chiffre du cavalier s'il est touché.
  /** @type {{ aim: any, token: Token|null }[]} */
  const pairs = rows.map((/** @type {any} */ row) => ({ aim: row, token: placedByRef(campaign, row?.ref) }));
  const targets = pairs.flatMap(({ aim, token }) => {
    if (!token || token.hidden === true || token.levelId !== author.levelId) return [];
    const same = pairs.filter((pair) => pair.token === token);
    if (aim !== (same.find((pair) => pair.aim.ref === token.link?.ref) ?? same[0]).aim) return [];
    const counted = typeof aim.damage === 'number' && Number.isFinite(aim.damage) && aim.damage >= 0;
    return [{ cell: { a: token.cell.a, b: token.cell.b }, ...(counted ? { damage: aim.damage } : {}) }];
  });
  // Le point visé sur la carte, si c'est bien celui de ce pouvoir : l'outil MJ ne connaît pas les cases.
  const area = impact && payload.impactId === impact.queryId && impact.levelId === author.levelId
    ? { cell: { a: impact.cell.a, b: impact.cell.b }, radiusCells: impact.radiusCells } : null;
  /** @type {Extract<MjLinkOperation, { op: 'power' }>} */
  const op = {
    op: 'power', kind, levelId: author.levelId, from: { a: author.cell.a, b: author.cell.b },
    hidden: author.hidden === true || (rows.length > 0 && !targets.length && !area),
  };
  for (const [field, values] of Object.entries(fields)) if (values.includes(payload[field])) op[field] = payload[field];
  if (targets.length) op.targets = targets;
  if (area) op.area = area;
  return [op];
}

/**
 * Opération d'une attaque (`fx.attack`, contrat §9.3) : les deux `ref` doivent désigner des pions
 * liés **posés** sur le plateau (une monture fusionnée répond par le pion du cavalier,
 * `rider.ref`), deux pions distincts sur le même étage. La carte ne republie que des **cases**,
 * jamais de `ref` ni de pixels : `from` et `to` sont les cases des deux pions. `damage` n'est repris
 * que s'il est un nombre fini strictement positif ; un chiffre aberrant est lâché sans refuser le
 * coup. Toute autre malformation ne produit rien.
 *
 * @param {Campaign} campaign
 * @param {any} payload
 * @returns {MjLinkOperation[]}
 */
function planAttack(campaign, payload) {
  if (!payload || typeof payload !== 'object') return [];
  const { attackerRef, targetRef, outcome, damage } = payload;
  if (!ATTACK_OUTCOMES.includes(outcome)) return [];
  if (typeof attackerRef !== 'string' || !attackerRef || typeof targetRef !== 'string' || !targetRef) return [];
  const attacker = placedByRef(campaign, attackerRef);
  const target = placedByRef(campaign, targetRef);
  if (!attacker || !target || attacker.id === target.id || attacker.levelId !== target.levelId) return [];
  /** @type {Extract<MjLinkOperation, { op: 'attack' }>} */
  const op = {
    op: 'attack',
    from: { a: attacker.cell.a, b: attacker.cell.b },
    to: { a: target.cell.a, b: target.cell.b },
    levelId: attacker.levelId,
    outcome,
    hidden: attacker.hidden === true || target.hidden === true,
  };
  if (typeof damage === 'number' && Number.isFinite(damage) && damage > 0) op.damage = damage;
  if (ATTACK_WEAPONS.includes(payload.weapon)) op.weapon = payload.weapon;
  if (ATTACK_ELEMENTS.includes(payload.element)) op.element = payload.element;
  if (ATTACK_MOVES.includes(payload.move)) op.move = payload.move;
  if (ATTACK_MISHAPS.includes(payload.mishap)) op.mishap = payload.mishap;
  // ⛔ Un pion caché n'entre jamais dans la liste : elle part telle quelle vers la tablette.
  const others = (Array.isArray(payload.others) ? payload.others : []).slice(0, ATTACK_OTHERS_MAX).flatMap((/** @type {any} */ row) => {
    const token = placedByRef(campaign, row?.ref);
    if (!token || token.hidden === true || token.levelId !== attacker.levelId || token.id === attacker.id || token.id === target.id) return [];
    const counted = typeof row.damage === 'number' && Number.isFinite(row.damage) && row.damage > 0;
    return [{ cell: { a: token.cell.a, b: token.cell.b }, ...(counted ? { damage: row.damage } : {}) }];
  });
  if (others.length) op.others = others;
  return [op];
}

/**
 * Opérations d'un message de l'outil MJ. Un message inconnu, d'une autre version ou d'un autre
 * émetteur ne produit rien.
 *
 * @param {Campaign} campaign
 * @param {any} message
 * @param {number} version version du contrat attendue
 * @param {ImpactAnswered|null} [impact] dernier point d'impact validé par le MJ
 * @returns {MjLinkOperation[]}
 */
export function planMjMessage(campaign, message, version = MJ_LINK_VERSION, impact = null) {
  if (!message || message.from !== 'outil-mj' || message.v !== version) return [];
  const payload = message.payload || {};
  switch (message.type) {
    case 'token.add':
    case 'token.state':
      return planTokenState(campaign, payload);
    case 'token.remove': {
      // Un PJ ne se retire jamais (contrat §7) ; l'outil MJ ne l'envoie pas, la carte le garantit aussi.
      if (typeof payload.ref !== 'string' || payload.ref.startsWith('pj:')) return [];
      const found = findLinkedToken(campaign, payload.ref);
      return found ? [removeOperation(found.token, found.where)] : [];
    }
    case 'fx.wound':
    case 'fx.death': {
      // Effet éphémère (contrat §9) : joué sur le pion posé, jamais rejoué ni persisté.
      const fx = parseFx(message.type === 'fx.wound' ? 'wound' : 'death', payload);
      // MAP-02 (08/11) : une monture fusionnée n'a plus de pion à elle, elle est le `rider` du pion
      // du cavalier — l'effet se joue sur lui, comme la distance (`answerDistanceQuery`).
      const token = typeof payload.ref === 'string'
        ? campaign.tokens.find((t) => isLinkedToken(t) && (t.link?.ref === payload.ref || t.rider?.ref === payload.ref))
        : null;
      return fx && token ? [{ op: 'fx', ref: payload.ref, tokenId: token.id, hidden: token.hidden === true, fx }] : [];
    }
    case 'fx.spell': case 'fx.prayer': case 'fx.trait': case 'fx.point':
      return planPower(campaign, message.type, payload, impact);
    case 'fx.attack':
      // Attaque (contrat §9.3) : effet éphémère, la carte résout les deux `ref` en cases avant de
      // republier vers la tablette, qui ne recevra jamais de `ref` de l'outil MJ.
      return planAttack(campaign, payload);
    case 'fx.undo': {
      /** @type {UndoneFx[]} */
      const undone = [];
      const isRef = (/** @type {unknown} */ ref) => typeof ref === 'string' && ref !== '';
      for (const row of Array.isArray(payload.wounds) ? payload.wounds : []) {
        if (isRef(row?.ref) && Number.isFinite(row.hpLost) && row.hpLost > 0) undone.push({ ref: row.ref, of: 'wound', hpLost: row.hpLost });
      }
      for (const ref of Array.isArray(payload.deaths) ? payload.deaths : []) if (isRef(ref)) undone.push({ ref, of: 'death' });
      const impactId = isQueryId(payload.impactId) ? payload.impactId : null;
      return undone.length || impactId !== null ? [{ op: 'undoFx', undone, impactId }] : [];
    }
    case 'mount.split': {
      if (typeof payload.riderRef !== 'string') return [];
      const split = planSplit(campaign, findLinkedToken(campaign, payload.riderRef), payload.mountRef);
      return split ? [split] : [];
    }
    case 'mj.impactQuery': {
      const query = parseImpactQuery(campaign, payload);
      return query ? [{ op: 'impactQuery', query }] : [];
    }
    case 'mj.impactCancel':
      return isQueryId(payload.queryId) ? [{ op: 'impactCancel', queryId: payload.queryId }] : [];
    case 'mj.snapshot': {
      /** @type {MjTokenState[]} */
      const tokens = Array.isArray(payload.tokens) ? payload.tokens : [];
      const refs = new Set(tokens.map((t) => t.ref));
      const ops = tokens.flatMap((state) => planTokenState(campaign, state));
      // Rencontre close pendant que la carte était fermée : ses pions PNJ liés partent.
      for (const where of /** @type {const} */ (['board', 'reserve'])) {
        const list = where === 'board' ? campaign.tokens : campaign.reserve || [];
        for (const token of list) {
          const ref = token.link?.ref;
          if (isLinkedToken(token) && ref && !ref.startsWith('pj:') && !refs.has(ref)) ops.push(removeOperation(token, where));
        }
      }
      return ops;
    }
    default:
      return [];
  }
}

/**
 * Exécute les opérations de `planMjMessage` : store, puis republication vers la tablette des seuls
 * changements du plateau. La réserve reste locale au MJ (la tablette reçoit le pion à la pose).
 * Les dépendances sont injectées : `store` (fonctions du module `state/store.js`), `publish(type,
 * payload)` du transport, `createToken` du schéma, `newTokenId()`, et `trace` (`levelId` et `cell`
 * notés sur un pion créé en réserve, qui n'y sont pas une position). Rend les `ref` PJ en attente
 * de liaison, pour la liste du panneau MJ.
 *
 * Montures (contrat §8) : la fusion range la monture (`token.reserve`) puis amène le cavalier sur
 * sa case (`token.move`, ou `token.add` s'il attendait en réserve) ; la séparation range le
 * cavalier, repose la monture sur la case du pion fusionné et confie le cavalier à `onRiderToPlace`
 * pour la pose armée. Aucun événement réseau nouveau.
 *
 * @param {MjLinkOperation[]} ops
 * @param {{
 *   store: { addTokenToReserve: Function, updateToken: Function, updateReserveToken: Function,
 *            setTokenMounted: Function, removeToken: Function, removeFromReserve: Function,
 *            rememberLinkedPlace: (place: LinkedPlace) => void, forgetLinkedPlace: (ref: string) => boolean,
 *            reserveToken?: (tokenId: string) => boolean,
 *            removeTemplatesAttachedTo?: (tokenId: string) => string[],
 *            placeTokenFromReserve?: (tokenId: string, levelId: string, cell: { a: number, b: number }, latest?: Token|null) => boolean,
 *            moveTokenToCell?: (tokenId: string, cell: { a: number, b: number }, moveData?: any) => void,
 *            getCampaign: () => Campaign|null },
 *   publish: (type: string, payload: any) => void,
 *   createToken: (overrides: any) => Token,
 *   playFx?: (fx: NonNullable<ReturnType<typeof parseFx>>, tokenId: string) => void,
 *   playAttack?: (op: Extract<MjLinkOperation, { op: 'attack' }>) => void,
 *   newTokenId: () => string,
 *   trace: { levelId: string, cell: { a: number, b: number } },
 *   onRiderToPlace?: (riderTokenId: string, around: { levelId: string, cell: { a: number, b: number }, sizeCells: number }) => void,
 *   onImpact?: (op: Extract<MjLinkOperation, { op: 'impactQuery'|'impactCancel' }>) => void,
 *   onFx?: (op: Extract<MjLinkOperation, { op: 'fx'|'undoFx' }>) => void,
 * }} deps
 * @returns {{ awaiting: { ref: string, label: string }[] }}
 */
export function executeMjOperations(ops, deps) {
  const { store, publish } = deps;
  /** @type {{ ref: string, label: string }[]} */
  const awaiting = [];
  /** @param {string} tokenId */
  const onBoard = (tokenId) => Boolean(store.getCampaign()?.tokens.some((t) => t.id === tokenId));
  for (const op of ops) {
    switch (op.op) {
      case 'reserveAdd': {
        const { link, mounted, ...fields } = op.token;
        const token = { ...deps.createToken({ ...fields, id: deps.newTokenId(), levelId: deps.trace.levelId, cell: deps.trace.cell, mounted }), link };
        store.addTokenToReserve(token);
        if (op.place) restoreRememberedPlace(deps, token, op.place);
        break;
      }
      case 'update':
        if (onBoard(op.tokenId)) {
          store.updateToken(op.tokenId, op.patch);
          publish('token.update', { tokenId: op.tokenId, patch: op.patch });
        } else {
          store.updateReserveToken(op.tokenId, op.patch);
        }
        break;
      case 'mounted':
        if (onBoard(op.tokenId)) {
          store.setTokenMounted(op.tokenId, op.mounted);
          publish('token.mounted', { tokenId: op.tokenId, mounted: op.mounted });
        } else {
          store.updateReserveToken(op.tokenId, { mounted: op.mounted });
        }
        break;
      case 'remove':
        if (op.where === 'board') {
          store.removeToken(op.tokenId);
          if (op.place) store.rememberLinkedPlace(op.place);
          publish('token.delete', { tokenId: op.tokenId });
        } else {
          // G-7 : une zone attachée attend en réserve avec son pion (fusion de monture) ; le pion
          // retiré pour de bon, elle part avec lui sur chaque poste — pas de zone orpheline.
          for (const templateId of store.removeTemplatesAttachedTo?.(op.tokenId) ?? []) {
            publish('template.remove', { templateId });
          }
          store.removeFromReserve(op.tokenId);
        }
        break;
      case 'awaitBinding':
        awaiting.push({ ref: op.ref, label: op.label });
        break;
      case 'fx':
        // L'écran MJ joue toujours l'effet ; la tablette n'en reçoit aucun pour un pion caché.
        deps.playFx?.(op.fx, op.tokenId);
        if (!op.hidden) publish('fx', { tokenId: op.tokenId, ...op.fx });
        deps.onFx?.(op);
        break;
      case 'undoFx':
        // Annulation (contrat §9.8) : ce qui a été joué se retrouve dans la mémoire de la liaison.
        deps.onFx?.(op);
        break;
      case 'attack':
        // L'écran MJ joue toujours l'attaque (contrat §9) ; la tablette ne la reçoit que quand
        // aucune des deux extrémités n'est cachée, sous forme de cases. Éphémère : rien dans le
        // store, jamais persisté ni rejoué.
        deps.playAttack?.(op);
        if (!op.hidden) {
          const { op: _op, hidden: _hidden, ...attack } = op;
          publish('attack', attack);
        }
        break;
      case 'power': {
        // Vue joueurs seule : l'écran du MJ garde son rendu (contrat §9.4).
        const { op: _op, hidden, ...fx } = op;
        if (!hidden) publish('fx', fx);
        break;
      }
      case 'merge':
        mergeMount(op, deps);
        break;
      case 'split':
        splitMount(op, deps);
        break;
      case 'impactQuery':
      case 'impactCancel':
        // Point d'impact (contrat §10.1) : rien dans la campagne, la demande vit dans la liaison.
        deps.onImpact?.(op);
        break;
    }
  }
  return { awaiting };
}

/**
 * Mémoire des cases (contrat §7, révision du 24/11/2026) : un pion lié qui revient avec le `ref` d'un
 * pion retiré est posé sur sa case d'avant, caché ou non comme il l'était, et publié par `token.add`.
 * L'étage supprimé ou la case prise (règles de pose de la carte : `placeTokenFromReserve`) le laissent
 * en réserve, comme avant. Dans les deux cas la place est oubliée : le pion est de nouveau connu de la
 * carte, et une place plus ancienne que lui ne doit pas le déplacer plus tard dans le dos du MJ.
 *
 * @param {Parameters<typeof executeMjOperations>[1]} deps
 * @param {Token} token pion fraîchement rangé en réserve
 * @param {LinkedPlace} place
 */
function restoreRememberedPlace(deps, token, place) {
  const { store, publish } = deps;
  store.forgetLinkedPlace(place.ref);
  try {
    if (!store.placeTokenFromReserve?.(token.id, place.levelId, place.cell, { ...token, hidden: place.hidden })) return;
  } catch {
    return; // étage disparu, case hors carte ou occupée : le pion attend en réserve
  }
  const posed = store.getCampaign()?.tokens.find((t) => t.id === token.id);
  if (posed) publish('token.add', { token: withoutLightAura(posed) });
}

/**
 * Le pion tel qu'il voyage vers la tablette : `lightAura` est la mémoire de la liaison (contrat §10.2),
 * la tablette ne reçoit que `emitsLight`.
 *
 * @param {Token} token
 * @returns {Omit<Token, 'lightAura'>}
 */
function withoutLightAura(token) {
  const { lightAura, ...wire } = token;
  return wire;
}

/**
 * Pose sur le plateau un pion lié de la réserve et le publie par `token.add`, qui porte le pion
 * entier : la tablette pose cet état, pas sa copie de réserve d'avant le rangement.
 *
 * @param {Parameters<typeof executeMjOperations>[1]} deps
 * @param {string} tokenId @param {string} levelId @param {{ a: number, b: number }} cell
 */
function placeLinkedFromReserve(deps, tokenId, levelId, cell) {
  const { store, publish } = deps;
  if (!store.placeTokenFromReserve?.(tokenId, levelId, cell)) return;
  const token = store.getCampaign()?.tokens.find((t) => t.id === tokenId);
  if (!token) return;
  publish('token.add', { token: withoutLightAura(token) });
}

/**
 * Fusion (contrat §8.1) : la monture sort du plateau, conservée en réserve, et le cavalier prend sa
 * case. Le `token.update` qui suit dans le même message lui donne la taille de la monture. Deux
 * étages différents : rien ne se fusionne, personne ne change d'étage dans le dos du MJ.
 *
 * @param {{ riderTokenId: string, mountTokenId: string }} op
 * @param {Parameters<typeof executeMjOperations>[1]} deps
 */
function mergeMount(op, deps) {
  const { store, publish } = deps;
  const campaign = store.getCampaign();
  const mount = campaign?.tokens.find((t) => t.id === op.mountTokenId);
  if (!campaign || !mount) return;
  const rider = campaign.tokens.find((t) => t.id === op.riderTokenId);
  if (rider && rider.levelId !== mount.levelId) return;
  const cell = { a: mount.cell.a, b: mount.cell.b };
  if (!store.reserveToken?.(mount.id)) return;
  publish('token.reserve', { tokenId: mount.id });
  if (!rider) {
    placeLinkedFromReserve(deps, op.riderTokenId, mount.levelId, cell);
    return;
  }
  const from = { a: rider.cell.a, b: rider.cell.b };
  if (from.a === cell.a && from.b === cell.b) return;
  const startedAt = Date.now();
  try {
    store.moveTokenToCell?.(rider.id, cell, { from, to: cell, path: [from, cell], startedAt });
  } catch (err) {
    // La monture reprend sa case : un refus ne doit pas la faire disparaître du plateau.
    placeLinkedFromReserve(deps, mount.id, mount.levelId, cell);
    throw err;
  }
  publish('token.move', { tokenId: rider.id, from, to: cell, path: [from, cell], startedAt });
}

/**
 * Séparation (contrat §8.2) : la monture revient sur la case du pion fusionné, le cavalier repasse
 * à pied et se pose sur la case libre adjacente la plus proche ; s'il n'y en a aucune, il attend en
 * réserve que le MJ touche une case adjacente libre (`onRiderToPlace`).
 *
 * @param {{ riderTokenId: string, mountTokenId: string }} op
 * @param {Parameters<typeof executeMjOperations>[1]} deps
 */
function splitMount(op, deps) {
  const { store, publish } = deps;
  const campaign = store.getCampaign();
  const rider = campaign?.tokens.find((t) => t.id === op.riderTokenId);
  const mount = (campaign?.reserve ?? []).find((t) => t.id === op.mountTokenId);
  if (!rider || !mount) return;
  const levelId = rider.levelId;
  const cell = { a: rider.cell.a, b: rider.cell.b };
  if (!store.reserveToken?.(rider.id)) return;
  publish('token.reserve', { tokenId: rider.id });
  placeLinkedFromReserve(deps, mount.id, levelId, cell);
  // Le cavalier reprend sa taille de pied (le `token.state` suivant la confirme) : posé avec celle de
  // la monture fusionnée, il prendrait des cases qu'il rend aussitôt.
  store.updateReserveToken(rider.id, { mounted: false, rider: null, sizeCells: 1 });
  const around = { levelId, cell, sizeCells: mount.sizeCells || 1 };
  // Décision du MJ (recette 06/11) : le cavalier reste sur le plateau, sur la case libre adjacente la
  // plus proche de sa monture. Aucune case libre : il attend en réserve, pose armée comme avant.
  if (!placeOnFreeAdjacentCell(deps, rider.id, around)) deps.onRiderToPlace?.(rider.id, around);
}

/**
 * Pose un pion de la réserve sur la case libre adjacente à une monture posée, la plus proche d'abord
 * (distance entre cases, puis `a`, puis `b` : ordre déterministe), selon la grille de l'étage
 * (carrée ou hexagonale) et la taille du pion. « Libre » = le store accepte la pose (case dans la
 * carte, non occupée) ; il rejette les autres sans rien changer.
 *
 * @param {Parameters<typeof executeMjOperations>[1]} deps
 * @param {string} tokenId
 * @param {{ levelId: string, cell: { a: number, b: number }, sizeCells: number }} around
 * @returns {boolean} true si le pion est maintenant sur le plateau
 */
function placeOnFreeAdjacentCell(deps, tokenId, around) {
  const { store } = deps;
  const campaign = store.getCampaign();
  const level = campaign?.levels.find((l) => l.id === around.levelId);
  const rider = (campaign?.reserve ?? []).find((t) => t.id === tokenId);
  if (!level || !rider) return false;
  const reach = around.sizeCells + (rider.sizeCells || 1) + 1;
  /** @type {{ a: number, b: number, d: number }[]} */
  const candidates = [];
  for (let da = -reach; da <= reach; da++) {
    for (let db = -reach; db <= reach; db++) {
      const cell = { a: around.cell.a + da, b: around.cell.b + db };
      if (footprintsAdjacent(level, { cell, sizeCells: rider.sizeCells || 1 }, around)) {
        candidates.push({ ...cell, d: Math.hypot(da, db) });
      }
    }
  }
  candidates.sort((p, q) => p.d - q.d || p.a - q.a || p.b - q.b);
  for (const { a, b } of candidates) {
    try {
      placeLinkedFromReserve(deps, tokenId, around.levelId, { a, b });
    } catch {
      continue; // case refusée : suivante
    }
    if (store.getCampaign()?.tokens.some((t) => t.id === tokenId)) return true;
  }
  return false;
}

/**
 * Aura déclarée par l'outil MJ (`mj.aura`, contrat §10.2), normalisée. `obscures` n'existe que pour
 * `darkness`.
 * @typedef {{ auraId: string, ref: string, label: string, radiusCells: number, kind: 'zone'|'light'|'darkness',
 *   obscures?: 'partial'|'total', fixed: boolean }} MjAura
 */

/**
 * Lecture d'un `mj.aura` (ou d'une ligne de `auras` d'un instantané), contrat §10.2 : `auraId`, `ref`
 * et `label` textes (`auraId` et `ref` non vides), `radiusCells` nombre fini > 0, `kind` connu.
 * `label` borné comme celui d'un point d'impact ; `obscures` lu pour `darkness` seulement, `total`
 * pour toute valeur absente ou inconnue ; `fixed` vrai seulement s'il vaut `true`. Sinon `null`.
 *
 * @param {any} payload
 * @returns {MjAura|null}
 */
export function parseAura(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const { auraId, ref, label, radiusCells, kind, obscures, fixed } = payload;
  if (typeof auraId !== 'string' || auraId === '' || typeof ref !== 'string' || ref === '' || typeof label !== 'string') return null;
  if (typeof radiusCells !== 'number' || !Number.isFinite(radiusCells) || radiusCells <= 0) return null;
  if (kind !== 'zone' && kind !== 'light' && kind !== 'darkness') return null;
  return {
    auraId, ref, label: label.slice(0, IMPACT_LABEL_MAX), radiusCells, kind,
    ...(kind === 'darkness' ? { obscures: obscures === 'partial' ? /** @type {const} */ ('partial') : /** @type {const} */ ('total') } : {}),
    fixed: fixed === true,
  };
}

/** @typedef {NonNullable<Token['emitsLight']>} TokenLight */

/** @param {TokenLight|null|undefined} a @param {TokenLight|null|undefined} b */
const sameLight = (a, b) => (!a || !b ? !a && !b : a.range === b.range && a.intensity === b.intensity && a.color === b.color);

/** Lumière qu'une aura `light` pose sur son porteur : portée bornée, intensité et teinte d'une torche. @param {MjAura} aura @returns {TokenLight} */
const lightOf = (aura) => ({ range: Math.min(aura.radiusCells, VISION_MAX_RANGE_CELLS), intensity: TOKEN_TORCH_DEFAULT.intensity, color: TOKEN_TORCH_DEFAULT.color });

/** Une aura n'assombrit pas une torche qui porte plus loin : la plus grande des deux éclaire. @param {TokenLight|null} before @param {MjAura} aura @returns {TokenLight} */
const auraLightOver = (before, aura) => (before && before.range > lightOf(aura).range ? { ...before } : lightOf(aura));

/**
 * Les auras que la carte tient en mémoire et leur effet sur la campagne (contrat §10.2). Tient
 * `auras` (ce que l'outil MJ a déclaré), `placedOn` (aura → pion sur lequel la carte l'a posée, pour ne
 * pas remettre dans le dos du MJ ce qu'il a effacé ou détaché) et `applied` (contenu déjà aligné, pour
 * ne pas défaire ses réglages à chaque notification du store). Tout est en mémoire : après un
 * rechargement, l'instantané refait la mémoire et adopte les gabarits restés dans la campagne.
 *
 * ⚠ Le store notifie à chaque mutation, y compris les nôtres : `busy` coupe la réentrance.
 *
 * @param {{ store: { getCampaign: () => Campaign|null, updateToken: Function, updateReserveToken: Function,
 *           placeTemplate?: (template: import('../core/types.js').Template) => void, removeTemplate?: (templateId: string) => boolean },
 *   publish: (type: string, payload: any) => void, now: () => number }} deps
 */
function createAuraKeeper({ store, publish, now }) {
  /** @type {Map<string, MjAura>} */
  const auras = new Map();
  /** @type {Map<string, string>} */
  const placedOn = new Map();
  /** @type {Map<string, string>} */
  const applied = new Map();
  let busy = false;
  const templateIdOf = (/** @type {string} */ auraId) => AURA_TEMPLATE_PREFIX + auraId;
  /** Porteur : le pion posé du `ref`, ou celui dont il est la monture fusionnée. @param {Campaign} campaign @param {string} ref */
  const carrierOf = (campaign, ref) =>
    campaign.tokens.find((t) => isLinkedToken(t) && t.link?.ref === ref) ??
    campaign.tokens.find((t) => isLinkedToken(t) && t.rider?.ref === ref) ?? null;
  /** @param {string} templateId */
  const dropTemplate = (templateId) => {
    // Publié seulement si le store a retiré quelque chose : un retrait d'absence ne voyage pas.
    if (store.removeTemplate?.(templateId)) publish('template.remove', { templateId });
  };
  /** @param {import('../core/types.js').Template} template */
  const putTemplate = (template) => {
    if (!store.placeTemplate) return;
    store.placeTemplate(template);
    publish('template.place', { template });
  };
  /** @param {string} tokenId */
  const findToken = (tokenId) => {
    const campaign = store.getCampaign();
    const board = campaign?.tokens.find((t) => t.id === tokenId);
    if (board) return { token: board, onBoard: true };
    const reserved = campaign?.reserve?.find((t) => t.id === tokenId);
    return reserved ? { token: reserved, onBoard: false } : null;
  };
  /**
   * Écrit sur un pion du plateau (puis `token.update { emitsLight }` vers la tablette, jamais
   * `lightAura`) ou de la réserve (local).
   * @param {string} tokenId @param {Record<string, any>} patch
   */
  const writeToken = (tokenId, patch) => {
    const found = findToken(tokenId);
    if (!found || Object.keys(patch).length === 0) return;
    if (!found.onBoard) {
      store.updateReserveToken(tokenId, patch);
      return;
    }
    store.updateToken(tokenId, patch);
    if ('emitsLight' in patch) publish('token.update', { tokenId, patch: { emitsLight: patch.emitsLight } });
  };

  /** Zone ou ténèbres : pose, alignement du contenu, changement de porteur. @param {MjAura} aura */
  const reconcileZone = (aura) => {
    const campaign = store.getCampaign();
    if (!campaign) return;
    const id = templateIdOf(aura.auraId);
    const existing = (campaign.templates ?? []).find((t) => t.id === id);
    if (aura.kind === 'light') {
      // Une aura devenue lumière ne laisse pas son ancien cercle.
      applied.delete(aura.auraId);
      placedOn.delete(aura.auraId);
      if (existing) dropTemplate(id);
      return;
    }
    const carrier = carrierOf(campaign, aura.ref);
    // Pas posé (réserve, retiré) : elle attend, et le pion reposé la retrouve.
    if (!carrier) {
      placedOn.delete(aura.auraId);
      return;
    }
    const previous = placedOn.get(aura.auraId);
    if (!existing) {
      // Déjà posée sur le plateau puis absente : le MJ l'a effacée, on ne la remet pas.
      // Son pion a disparu de la campagne (autre scène chargée) : ce n'est pas un effacement, on la pose.
      if (previous !== undefined && findToken(previous)) {
        placedOn.set(aura.auraId, carrier.id);
        return;
      }
      const level = campaign.levels.find((l) => l.id === carrier.levelId);
      if (!level) return;
      /** @type {import('../core/types.js').Template} */
      const template = {
        id,
        levelId: carrier.levelId,
        shape: 'circle',
        origin: attachedTemplateOrigin(carrier, gridFor(level), now()),
        radiusCells: aura.radiusCells,
        directionDeg: 0,
        color: aura.kind === 'darkness' ? AURA_DARKNESS_COLOR : AURA_ZONE_COLOR,
        // Une aura fixe sur un pion caché ne trahit pas sa place.
        visibleToPlayers: !(aura.fixed && carrier.hidden === true),
        ...(aura.fixed ? {} : { attachedTo: carrier.id }),
        ...(aura.kind === 'darkness' ? { obscures: aura.obscures } : {}),
      };
      putTemplate(template);
      placedOn.set(aura.auraId, carrier.id);
      applied.set(aura.auraId, `${aura.radiusCells}|${aura.kind}|${aura.obscures ?? ''}`);
      return;
    }
    const next = { ...existing };
    const signature = `${aura.radiusCells}|${aura.kind}|${aura.obscures ?? ''}`;
    // Contenu changé, ou gabarit adopté après un rechargement : rayon et ténèbres seulement.
    if (applied.get(aura.auraId) !== signature) {
      next.radiusCells = aura.radiusCells;
      if (aura.kind === 'darkness') next.obscures = aura.obscures;
      else delete next.obscures;
      applied.set(aura.auraId, signature);
    }
    // Porteur changé (monture fusionnée ou séparée) : seule une aura encore attachée à l'ancien porteur suit.
    if (existing.attachedTo && previous !== undefined && existing.attachedTo === previous && previous !== carrier.id) {
      const level = campaign.levels.find((l) => l.id === carrier.levelId);
      if (level) {
        next.attachedTo = carrier.id;
        next.levelId = carrier.levelId;
        next.origin = attachedTemplateOrigin(carrier, gridFor(level), now());
      }
    }
    placedOn.set(aura.auraId, carrier.id);
    if (JSON.stringify(next) !== JSON.stringify(existing)) putTemplate(next);
  };

  /** Rend la lumière d'avant, si le MJ n'y a pas touché. @param {string} tokenId */
  const releaseLight = (tokenId) => {
    const token = findToken(tokenId)?.token;
    const memo = token?.lightAura;
    if (!token || !memo) return;
    writeToken(tokenId, { lightAura: null, ...(sameLight(token.emitsLight, memo.set) ? { emitsLight: memo.before } : {}) });
  };

  /** @param {{ sweepIds: Set<string>, full: boolean }} scope */
  const reconcileLights = ({ sweepIds, full }) => {
    const campaign = store.getCampaign();
    if (!campaign) return;
    /** La plus grande aura de lumière par porteur (à égalité, la première déclarée). @type {Map<string, MjAura>} */
    const best = new Map();
    for (const aura of auras.values()) {
      if (aura.kind !== 'light') continue;
      const carrier = carrierOf(campaign, aura.ref);
      const current = carrier ? best.get(carrier.id) : null;
      if (carrier && (!current || aura.radiusCells > current.radiusCells)) best.set(carrier.id, aura);
    }
    for (const [tokenId, aura] of best) {
      const token = findToken(tokenId)?.token;
      if (!token) continue;
      const memo = token.lightAura;
      const set = auraLightOver(memo ? memo.before : token.emitsLight ?? null, aura);
      if (!memo) {
        writeToken(tokenId, { emitsLight: set, lightAura: { auraId: aura.auraId, set, before: token.emitsLight ?? null } });
      } else if (memo.auraId !== aura.auraId || !sameLight(memo.set, set)) {
        // Lumière encore la nôtre : on la met à jour ; changée ou éteinte par le MJ : on n'y touche pas.
        const ours = sameLight(token.emitsLight, memo.set);
        writeToken(tokenId, ours
          ? { emitsLight: set, lightAura: { auraId: aura.auraId, set, before: memo.before } }
          : (memo.auraId !== aura.auraId ? { lightAura: { ...memo, auraId: aura.auraId } } : {}));
      }
    }
    const fresh = store.getCampaign();
    for (const token of [...(fresh?.tokens ?? []), ...(fresh?.reserve ?? [])]) {
      const memo = token.lightAura;
      if (!memo || best.has(token.id)) continue;
      const aura = auras.get(memo.auraId);
      if (aura?.kind === 'light') {
        // L'aura éclaire désormais un autre pion : celui-ci rend sa lumière. Sans porteur posé, elle attend.
        const carrier = fresh ? carrierOf(fresh, aura.ref) : null;
        if (carrier && carrier.id !== token.id) releaseLight(token.id);
      } else if (aura || full || sweepIds.has(memo.auraId)) {
        releaseLight(token.id);
      }
    }
  };

  /** @param {{ sweepIds?: Set<string>, full?: boolean }} [scope] */
  const reconcileNow = ({ sweepIds = new Set(), full = false } = {}) => {
    for (const aura of auras.values()) reconcileZone(aura);
    reconcileLights({ sweepIds, full });
    if (full) {
      for (const template of store.getCampaign()?.templates ?? []) {
        if (template.id.startsWith(AURA_TEMPLATE_PREFIX) && !auras.has(template.id.slice(AURA_TEMPLATE_PREFIX.length))) dropTemplate(template.id);
      }
    }
  };
  /** @param {() => void} work */
  const guarded = (work) => {
    if (busy) return;
    busy = true;
    try {
      work();
    } catch (err) {
      console.error(`Liaison outil MJ : auras : ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      busy = false;
    }
  };

  return {
    /** @param {MjAura} aura */
    put(aura) { auras.set(aura.auraId, aura); },
    /** Fin d'une aura : son gabarit part, même détaché ou fixe ; sa lumière est rendue. @param {string} auraId */
    end(auraId) {
      guarded(() => {
        auras.delete(auraId);
        applied.delete(auraId);
        placedOn.delete(auraId);
        dropTemplate(templateIdOf(auraId));
        reconcileNow({ sweepIds: new Set([auraId]) });
      });
    },
    /** Liste complète d'un instantané : ce qui n'y est plus part, y compris les `aura:*` inconnues. @param {MjAura[]} list */
    replaceAll(list) {
      guarded(() => {
        auras.clear();
        for (const aura of list) auras.set(aura.auraId, aura);
        for (const map of [applied, placedOn]) for (const id of [...map.keys()]) if (!auras.has(id)) map.delete(id);
        reconcileNow({ full: true });
      });
    },
    reconcile() { guarded(() => reconcileNow()); },
    /** Reprise sur un changement du store : rien à faire sans aura. */
    onStoreChange() { if (auras.size > 0) guarded(() => reconcileNow()); },
    /** Nom de l'aura derrière un gabarit `aura:<id>` (liste du panneau MJ). @param {string} templateId */
    label(templateId) {
      const id = templateId.startsWith(AURA_TEMPLATE_PREFIX) ? templateId.slice(AURA_TEMPLATE_PREFIX.length) : templateId;
      return auras.get(id)?.label || 'Aura';
    },
  };
}

// Constantes du contrat lues dans la copie des données communes (source : dépôt de l'outil MJ, ne pas modifier ici).
export const MJ_LINK_CHANNEL = LIAISON_CARTE.canal;
export const MJ_LINK_VERSION = LIAISON_CARTE.version;
export const MJ_LINK_PING_MS = LIAISON_CARTE.battementMs;
export const MJ_LINK_TIMEOUT_MS = LIAISON_CARTE.delaiDeconnexionMs;
/**
 * Écho du battement (contrat §2.3) : un onglet caché voit ses minuteries ralenties à une par minute,
 * mais reçoit toujours les messages ; il répond au battement de l'outil MJ s'il n'a pas battu depuis
 * ce délai. Pas de boucle : l'écho reçu en retour tombe dans le délai.
 */
export const MJ_LINK_ECHO_MS = LIAISON_CARTE.echoMs;

/**
 * Ouvre le canal avec l'outil MJ (contrat §2) : `map.hello` à l'ouverture et sur `mj.hello`,
 * battement `map.ping`, traduction puis exécution des messages reçus. Sans BroadcastChannel
 * (navigateur ancien, test), ne fait rien et rend `null`.
 *
 * @param {{
 *   store: Parameters<typeof executeMjOperations>[1]['store'] & {
 *     setTokenLink: (tokenId: string, ref: string|null) => void,
 *     subscribe?: (listener: () => void) => () => void,
 *     getTurn?: () => Readonly<import('../core/types.js').Turn>|null,
 *     setTurn?: (tokenId: string|null, spentCells?: number) => void,
 *     addTurnSpent?: (tokenId: string, cells: number) => void,
 *     getTurnSpent?: (tokenId: string) => number,
 *     setTurnOrder?: (frise: TurnFrise|null) => boolean,
 *     placeTemplate?: (template: import('../core/types.js').Template) => void,
 *     removeTemplate?: (templateId: string) => boolean,
 *   },
 *   publish: (type: string, payload: any) => void,
 *   createToken: (overrides: any) => Token,
 *   playFx?: (fx: NonNullable<ReturnType<typeof parseFx>>, tokenId: string) => void,
 *   playAttack?: (op: Extract<MjLinkOperation, { op: 'attack' }>) => void,
 *   undoFx?: (undone: import('../render/layers/fx.js').UndoneOnToken) => void,
 *   onImpactUndone?: (queryId: string|number) => void,
 *   activeLevelId: () => string|null,
 *   sessionId: string,
 *   isCellVisible?: (levelId: string, cell: Cell) => boolean,
 *   onStatus?: (status: 'connected'|'disconnected'|'version-mismatch', awaiting: { ref: string, label: string }[]) => void,
 *   onRiderToPlace?: Parameters<typeof executeMjOperations>[1]['onRiderToPlace'],
 *   Channel?: typeof BroadcastChannel,
 *   now?: () => number,
 * }} options
 * @returns {{ tick: () => void, close: () => void, status: () => { status: 'connected'|'disconnected'|'version-mismatch', awaiting: { ref: string, label: string }[] }, subscribe: (listener: () => void) => () => void, roster: () => { ref: string, label: string }[], bind: (tokenId: string, ref: string|null) => void, reportMove: (tokenId: string, path: import('../core/types.js').Cell[]) => boolean, reportTurnReset: (tokenId: string) => boolean, engagements: () => [string, string][], activeTurn: () => string|null,
 *   auraLabel: (templateId: string) => string,
 *   impact: () => PendingImpact|null, subscribeImpact: (listener: (query: PendingImpact|null) => void) => () => void,
 *   answerImpact: (cell: import('../core/types.js').Cell) => (PendingImpact & { cell: import('../core/types.js').Cell, refs: string[] })|null, cancelImpact: () => boolean }|null}
 */
export function startMjLink(options) {
  const Channel = options.Channel ?? globalThis.BroadcastChannel;
  if (typeof Channel !== 'function') return null;
  const now = options.now ?? Date.now;
  const channel = new Channel(MJ_LINK_CHANNEL);
  let seq = 0;
  /** @type {number|null} */
  let lastSeen = null;
  let lastPing = -Infinity;
  // Message reçu sans campagne chargée : l'état est perdu, on le redemande dès qu'une campagne existe.
  let missedWithoutCampaign = false;
  /** @type {'connected'|'disconnected'|'version-mismatch'} */
  let status = 'disconnected';
  /** @type {Map<string, string>} */
  const awaiting = new Map();
  /** Liste des PJ de l'outil MJ (`mj.roster`, contrat §3), pour « Lier à un PJ de l'outil MJ ». */
  /** @type {{ ref: string, label: string }[]} */
  let roster = [];
  /** Traits d'engagement (`mj.engagements`, contrat §10) : écran MJ seul, jamais republiés. */
  /** @type {[string, string][]} */
  let engagements = [];
  /**
   * `ref` du participant actif (`mj.turn`, contrat §10, révision du 21/11/2026 ; republié vers la
   * tablette par `turn.select`, 22/11/2026). Oublié à la déconnexion : un halo figé ou une table
   * bridée sur l'ancien tour tromperait tout le monde.
   * @type {string|null}
   */
  let activeTurn = null;
  /**
   * `order` (les `ref` dans l'ordre du tour) du dernier `mj.turn` reçu, ou `null` sans frise
   * (cadrage du 06/12/2026, D2a : `order` absent = pas de frise).
   * @type {string[]|null}
   */
  let activeTurnOrder = null;
  /** `round` du dernier `mj.turn` (entier ≥ 1), ou `undefined`. @type {number|undefined} */
  let activeTurnRound = undefined;
  /** Dernier `tokenId` de tour publié vers la tablette (`turn.select`). @type {string|null} */
  let announcedTurnTokenId = null;
  /** Signature de la dernière frise filtrée publiée vers la tablette. @type {string} */
  let announcedFriseSignature = 'null';
  /** Dernière frise filtrée calculée, republiée telle quelle par `reportMove`. @type {TurnFrise|null} */
  let lastFrise = null;
  /** Dernier état « posé » annoncé à l'outil MJ (`map.placed` / `map.unplaced`), `ref` → étage. */
  /** @type {Map<string, string>} */
  let announcedPlaced = new Map();
  /** Signature des positions des pions liés : un changement est une fin de déplacement. */
  /** @type {string|null} */
  let positionsSignature = null;
  let counter = 0;
  /**
   * Point d'impact demandé par l'outil MJ (contrat §10.1), en attente du clic du MJ. Une seule
   * réponse par demande : la répondre ou l'abandonner la remet à `null`. Ni persistée, ni rejouée,
   * perdue à la déconnexion.
   * @type {PendingImpact|null}
   */
  let pendingImpact = null;
  /** @type {ImpactAnswered|null} */
  let lastImpact = null;
  /**
   * Blessures et morts jouées, de la plus ancienne à la plus récente (contrat §9.8) : une annulation retrouve la tache
   * de SON coup, même si le pion a été retiré puis reposé sous un autre identifiant. Ni persistées, ni rejouées.
   * @type {(UndoneFx & { tokenId: string, hidden: boolean })[]}
   */
  const playedFx = [];
  /** @param {Extract<MjLinkOperation, { op: 'fx'|'undoFx' }>} op */
  const onFxOperation = (op) => {
    if (op.op === 'fx') {
      const { ref, tokenId, hidden, fx } = op;
      playedFx.push(fx.kind === 'wound' ? { ref, tokenId, hidden, of: 'wound', hpLost: fx.hpLost } : { ref, tokenId, hidden, of: 'death' });
      if (playedFx.length > PLAYED_FX_MAX) playedFx.shift();
      return;
    }
    for (const row of op.undone) {
      let index = playedFx.length - 1;
      while (index >= 0 && !(playedFx[index].ref === row.ref && playedFx[index].of === row.of && playedFx[index].hpLost === row.hpLost)) index--;
      if (index < 0) continue;
      const [{ ref: _ref, hidden, ...undone }] = playedFx.splice(index, 1);
      options.undoFx?.(undone);
      if (!hidden) options.publish('fx', { kind: 'undo', ...undone });
    }
    if (op.impactId !== null) options.onImpactUndone?.(op.impactId);
  };
  /** @type {Set<(query: PendingImpact|null) => void>} */
  const impactListeners = new Set();
  const emitImpact = () => {
    const query = pendingImpact ? { ...pendingImpact } : null;
    for (const listener of impactListeners) listener(query);
  };
  /** La demande en cours est perdue (déconnexion) : l'écran MJ quitte le mode, rien n'est envoyé. */
  const dropImpact = () => {
    if (!pendingImpact) return;
    pendingImpact = null;
    emitImpact();
  };
  /** @param {Extract<MjLinkOperation, { op: 'impactQuery'|'impactCancel' }>} op */
  const onImpactOperation = (op) => {
    if (op.op === 'impactCancel') {
      if (pendingImpact?.queryId !== op.queryId) return;
      pendingImpact = null;
      emitImpact();
      return;
    }
    // Une nouvelle demande remplace la précédente, qui reçoit sa réponse d'abandon.
    if (pendingImpact) send('map.impact', { queryId: pendingImpact.queryId, cancelled: true });
    const campaign = options.store.getCampaign();
    const levelId = op.query.casterLevelId ?? options.activeLevelId() ?? campaign?.levels[0]?.id ?? '';
    pendingImpact = { queryId: op.query.queryId, label: op.query.label, radiusCells: op.query.radiusCells, levelId };
    emitImpact();
  };
  const awaitingList = () => [...awaiting].map(([ref, label]) => ({ ref, label }));
  /** @type {Set<() => void>} */
  const listeners = new Set();
  /** Prévient l'indicateur du panneau MJ (état ou liste d'attente changés). */
  const notify = () => {
    options.onStatus?.(status, awaitingList());
    for (const listener of listeners) listener();
  };
  const setStatus = (/** @type {'connected'|'disconnected'|'version-mismatch'} */ next) => {
    if (next === status) return;
    status = next;
    notify();
  };
  /** @param {string} type @param {any} [payload] */
  const send = (type, payload = {}) => channel.postMessage({ v: MJ_LINK_VERSION, type, seq: ++seq, at: now(), from: 'map', payload });
  const ping = () => {
    lastPing = now();
    send('map.ping');
  };
  const hello = () => send('map.hello', { v: MJ_LINK_VERSION, sessionId: options.sessionId });
  /** Annonce les pions liés posés, retirés ou changés d'étage depuis la dernière annonce. */
  const syncPlaced = () => {
    const campaign = options.store.getCampaign();
    if (!campaign) return;
    const placed = placedLinkedRefs(campaign);
    for (const [ref, levelId] of placed) if (announcedPlaced.get(ref) !== levelId) send('map.placed', { ref, levelId });
    for (const [ref, levelId] of announcedPlaced) if (!placed.has(ref)) send('map.unplaced', { ref, levelId });
    announcedPlaced = placed;
  };
  /** Fin de déplacement d'un pion lié (sa case, sa taille ou son étage changent) : `map.adjacency`. */
  const syncAdjacency = () => {
    const campaign = options.store.getCampaign();
    if (!campaign) return;
    const signature = JSON.stringify(campaign.tokens.filter((t) => isLinkedToken(t) && t.link)
      .map((t) => [t.link?.ref, t.levelId, t.cell.a, t.cell.b, t.sizeCells]));
    const previous = positionsSignature;
    positionsSignature = signature;
    if (previous !== null && previous !== signature) send('map.adjacency', { pairs: adjacencyPairs(campaign) });
  };
  /**
   * Payload du `turn.select` courant : `tokenId`/`spentCells` gardent leur sens, plus la
   * frise filtrée quand l'outil MJ a envoyé un `order` (D3a) — un `turn.select` sans
   * `order` efface la frise côté tablette.
   */
  const buildTurnSelectPayload = () => turnSelectPayload(options.store.getTurn?.() ?? null, lastFrise);
  /** Synchronise le tour dans le store et publie `turn.select` vers la tablette s'il change. */
  const syncTurn = () => {
    if (!options.store.setTurn) return;
    const campaign = options.store.getCampaign();
    const token = activeTurn && campaign
      ? campaign.tokens.find((t) => isLinkedToken(t) && (t.link?.ref === activeTurn || t.rider?.ref === activeTurn)) ?? null
      : null;
    const nextTokenId = token ? token.id : null;
    const current = options.store.getTurn?.() ?? null;
    if ((current?.tokenId ?? null) !== nextTokenId) {
      options.store.setTurn(nextTokenId);
    }
    // Frise filtrée pour la tablette (D4b/D5b). Amendement UX-15 : la vision courante est
    // testée par le prédicat injecté sur le masque de l'étage PROPRE de chaque pion — la
    // carte MJ ne connaît pas l'étage affiché de la tablette et ne teste aucun « étage
    // affiché ». Calculée sur mutation du store (jamais dans la boucle de rendu), donc
    // aussi quand la vision courante change : un pion qui entre ou sort de la vision fait
    // repartir `turn.select` si le filtrage a changé.
    lastFrise = activeTurnOrder && campaign
      ? filterTurnOrderForPlayers({
          order: activeTurnOrder,
          activeRef: activeTurn,
          round: activeTurnRound,
          campaign,
          // Sans prédicat injecté,rien n'est vu : un pion non PJ hors vision reste « ? ».
          isCellVisible: options.isCellVisible ?? (() => false),
        })
      : null;
    options.store.setTurnOrder?.(lastFrise);
    const friseSignature = JSON.stringify(lastFrise);
    const after = options.store.getTurn?.() ?? null;
    const afterTokenId = after ? after.tokenId : null;
    if (afterTokenId !== announcedTurnTokenId || friseSignature !== announcedFriseSignature) {
      announcedTurnTokenId = afterTokenId;
      announcedFriseSignature = friseSignature;
      options.publish('turn.select', buildTurnSelectPayload());
    }
  };
  // Auras (contrat §10.2). `executing` : pendant les opérations d'un message, le store passe par des états
  // intermédiaires (monture rangée, cavalier pas encore à jour) ; la réconciliation attend leur fin.
  const auraKeeper = createAuraKeeper({ store: options.store, publish: options.publish, now });
  let executing = false;
  const onStoreChange = () => {
    syncPlaced();
    syncAdjacency();
    syncTurn();
    if (!executing) auraKeeper.onStoreChange();
  };
  channel.onmessage = (event) => {
    const message = event?.data;
    if (!message || message.from !== 'outil-mj') return;
    if (message.v !== MJ_LINK_VERSION) {
      setStatus('version-mismatch');
      return;
    }
    // Le réveil peut livrer le premier message avant le prochain tick de déconnexion.
    const receivedAt = now();
    const resumed = lastSeen !== null && (status === 'disconnected' || receivedAt - lastSeen > MJ_LINK_TIMEOUT_MS);
    if (resumed && status === 'connected') {
      activeTurn = null;
      activeTurnOrder = null;
      activeTurnRound = undefined;
      syncTurn();
      dropImpact();
      setStatus('disconnected');
    }
    lastSeen = receivedAt;
    setStatus('connected');
    if (message.type === 'mj.hello' || (resumed && message.type !== 'mj.snapshot')) hello();
    // L'outil MJ (re)démarre ou renvoie son état : il ne sait plus ce qui est posé, on le lui redit.
    if (message.type === 'mj.hello' || message.type === 'mj.snapshot') announcedPlaced = new Map();
    if (message.type === 'mj.ping' && now() - lastPing > MJ_LINK_ECHO_MS) ping();
    if ((message.type === 'fx.wound' || message.type === 'fx.death' || message.type === 'fx.attack' || Object.hasOwn(POWER_FX, message.type)) && Number.isFinite(message.at) &&
        receivedAt - message.at > MJ_LINK_TIMEOUT_MS) return;
    if (message.type === 'mj.roster') {
      const characters = Array.isArray(message.payload?.characters) ? message.payload.characters : [];
      roster = characters.filter((/** @type {any} */ c) => typeof c?.ref === 'string' && c.ref.startsWith('pj:') && typeof c.label === 'string')
        .map((/** @type {any} */ c) => ({ ref: c.ref, label: c.label }));
      return;
    }
    if (message.type === 'mj.engagements') {
      engagements = parseEngagements(message.payload);
      notify();
      return;
    }
    if (message.type === 'mj.turn') {
      // D2a (cadrage du 06/12/2026) : `order` (tableau de `ref`) et `round` (entier ≥ 1)
      // sont lus avec `ref`, envoyés ensemble ; un champ invalide est ignoré, jamais refusé.
      const parsed = parseMjTurnPayload(message.payload);
      const orderChanged = JSON.stringify(parsed.order ?? null) !== JSON.stringify(activeTurnOrder);
      if (parsed.ref !== activeTurn || orderChanged || parsed.round !== activeTurnRound) {
        activeTurn = parsed.ref;
        activeTurnOrder = parsed.order ?? null;
        activeTurnRound = parsed.round;
        syncTurn();
        notify();
      } else {
        syncTurn();
      }
      return;
    }
    const campaign = options.store.getCampaign();
    if (!campaign) {
      if (message.type !== 'mj.ping') missedWithoutCampaign = true;
      return;
    }
    if (message.type === 'mount.request') {
      const answer = answerMountRequest(campaign, message.payload);
      if (answer) send(answer.type, answer.payload);
      return;
    }
    if (message.type === 'mj.distanceQuery') {
      const answer = answerDistanceQuery(campaign, message.payload);
      if (answer) send('map.distance', answer);
      return;
    }
    const levelId = options.activeLevelId() ?? campaign.levels[0]?.id ?? '';
    executing = true;
    try {
      const { awaiting: refs } = executeMjOperations(planMjMessage(campaign, message, MJ_LINK_VERSION, lastImpact), {
        store: options.store,
        publish: options.publish,
        createToken: options.createToken,
        playFx: options.playFx,
        playAttack: options.playAttack,
        newTokenId: () => `lie-${now().toString(36)}-${++counter}`,
        trace: { levelId, cell: { a: 0, b: 0 } },
        onRiderToPlace: options.onRiderToPlace,
        onImpact: onImpactOperation,
        onFx: onFxOperation,
      });
      let changed = false;
      for (const { ref, label } of refs) {
        if (awaiting.get(ref) !== label) changed = true;
        awaiting.set(ref, label);
      }
      if (changed) notify();
    } catch (err) {
      console.error(`Liaison outil MJ : message "${message.type}" refusé : ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      executing = false;
    }
    // Auras : la mémoire d'abord, puis la réconciliation, une fois les opérations du message exécutées.
    if (message.type === 'mj.aura') {
      const aura = parseAura(message.payload);
      if (aura) auraKeeper.put(aura);
    } else if (message.type === 'mj.auraEnd') {
      const auraId = message.payload?.auraId;
      if (typeof auraId === 'string' && auraId !== '') auraKeeper.end(auraId);
    } else if (message.type === 'mj.snapshot' && Array.isArray(message.payload?.auras)) {
      auraKeeper.replaceAll(message.payload.auras.map(parseAura).filter((/** @type {MjAura|null} */ a) => a !== null));
      syncPlaced();
      return;
    }
    auraKeeper.reconcile();
    syncPlaced();
  };
  // État de départ retenu sans rien émettre : l'outil MJ reçoit le « posé » complet à son instantané.
  const initial = options.store.getCampaign();
  if (initial) {
    announcedPlaced = placedLinkedRefs(initial);
    syncAdjacency();
  }
  const unsubscribe = options.store.subscribe?.(onStoreChange) ?? (() => {});
  hello();
  return {
    tick() {
      ping();
      if (missedWithoutCampaign && options.store.getCampaign()) {
        missedWithoutCampaign = false;
        hello();
      }
      if (status === 'connected' && lastSeen !== null && now() - lastSeen > MJ_LINK_TIMEOUT_MS) {
        activeTurn = null;
        activeTurnOrder = null;
        activeTurnRound = undefined;
        syncTurn();
        dropImpact();
        setStatus('disconnected');
      }
    },
    /** Nom d'une aura pour la liste des gabarits du panneau MJ (`aura:<id>`), « Aura » si inconnue. */
    auraLabel: (templateId) => auraKeeper.label(templateId),
    /** Point d'impact en attente du clic du MJ (contrat §10.1), ou `null`. */
    impact: () => (pendingImpact ? { ...pendingImpact } : null),
    /**
     * Prévient l'écran MJ à chaque changement de la demande : une demande à viser, ou `null` quand
     * il n'y en a plus (répondue, abandonnée, annulée par l'outil MJ ou perdue à la déconnexion).
     * @param {(query: PendingImpact|null) => void} listener @returns {() => void}
     */
    subscribeImpact(listener) {
      impactListeners.add(listener);
      return () => impactListeners.delete(listener);
    },
    /**
     * Clic du MJ sur une case de l'étage de la demande : `map.impact { queryId, levelId, cell, refs }`,
     * une seule fois. Rend la réponse (et le rayon, pour le gabarit), ou `null` sans demande en cours.
     * @param {import('../core/types.js').Cell} cell
     */
    answerImpact(cell) {
      const campaign = options.store.getCampaign();
      if (!pendingImpact || !campaign) return null;
      const query = pendingImpact;
      const target = { a: cell.a, b: cell.b };
      const refs = impactRefs(campaign, query.levelId, target, query.radiusCells);
      pendingImpact = null;
      lastImpact = { queryId: query.queryId, levelId: query.levelId, cell: target, radiusCells: query.radiusCells };
      send('map.impact', { queryId: query.queryId, levelId: query.levelId, cell: target, refs });
      emitImpact();
      return { ...query, cell: target, refs };
    },
    /**
     * Abandon par le MJ (Échap, autre outil) : `map.impact { queryId, cancelled: true }`, une seule
     * fois. @returns {boolean} true si une réponse est partie
     */
    cancelImpact() {
      if (!pendingImpact) return false;
      const { queryId } = pendingImpact;
      pendingImpact = null;
      send('map.impact', { queryId, cancelled: true });
      emitImpact();
      return true;
    },
    close() {
      unsubscribe();
      channel.close();
    },
    status: () => ({ status, awaiting: awaitingList() }),
    /** @param {() => void} listener @returns {() => void} */
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    roster: () => roster.map((entry) => ({ ...entry })),
    engagements: () => engagements.map(([a, b]) => /** @type {[string, string]} */ ([a, b])),
    activeTurn: () => activeTurn,
    /**
     * Fin de déplacement marché d'un pion : incrémente les cases parcourues du tour actif
     * (décision 6 : le glisser libre MJ n'appelle pas cette méthode) puis publie `turn.select` ;
     * si le pion est lié et que son trajet dépasse la Marche restante, prévient l'outil MJ
     * (`map.ran`, contrat §10) — une fois par déplacement.
     * @param {string} tokenId @param {import('../core/types.js').Cell[]} path @returns {boolean} true si `map.ran` est parti
     */
    reportMove(tokenId, path) {
      const campaign = options.store.getCampaign();
      const token = campaign?.tokens.find((t) => t.id === tokenId);
      const level = campaign?.levels.find((l) => l.id === token?.levelId);
      if (!token || !level || !Array.isArray(path)) return false;
      const spentBefore = options.store.getTurnSpent?.(tokenId) ?? 0;
      const rules = movementRulesFor(token, level, spentBefore);
      let pathCost = 0;
      for (let i = 1; i < path.length; i++) {
        pathCost += movementStepCost(rules.grid, path[i - 1], path[i], rules.terrainCost);
      }
      if (pathCost > 0 && options.store.addTurnSpent) {
        options.store.addTurnSpent(tokenId, pathCost);
        const turn = options.store.getTurn?.() ?? null;
        if (turn && turn.tokenId === tokenId) {
          announcedTurnTokenId = turn.tokenId;
          options.publish('turn.select', buildTurnSelectPayload());
        }
      }
      if (!isLinkedToken(token) || !token.link) return false;
      if (ranStartIndex(path, rules) < 0) return false;
      send('map.ran', { ref: token.link.ref });
      return true;
    },
    /**
     * Annulation du mouvement du tour d'un pion : prévient l'outil MJ (`map.turnReset`, contrat
     * §10, version 2) pour qu'il rende l'Action du Tour. Pion lié seulement ; à appeler une fois
     * par annulation effectivement appliquée.
     * @param {string} tokenId @returns {boolean} true si `map.turnReset` est parti
     */
    reportTurnReset(tokenId) {
      const token = options.store.getCampaign()?.tokens.find((t) => t.id === tokenId);
      if (!token || !isLinkedToken(token) || !token.link) return false;
      send('map.turnReset', { ref: token.link.ref });
      return true;
    },
    /**
     * Liaison durable d'un pion posé à un PJ (`ref`), ou déliaison (`null`) : store, tablette par
     * `token.link`, puis `map.hello` pour que l'outil MJ renvoie l'état du PJ (contrat §3).
     * @param {string} tokenId @param {string|null} ref
     */
    bind(tokenId, ref) {
      options.store.setTokenLink(tokenId, ref);
      options.publish('token.link', ref === null ? { tokenId } : { tokenId, ref });
      if (ref !== null && awaiting.delete(ref)) notify();
      hello();
    },
  };
}
