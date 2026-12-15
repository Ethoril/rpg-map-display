// @ts-check
import { gridFor } from '../grid/index.js';
import { isLinkedToken } from '../core/schema.js';

/** @typedef {import('../core/types.js').Campaign} Campaign */
/** @typedef {import('../core/types.js').Token} Token */
/** @typedef {import('../core/types.js').Cell} Cell */
/** @typedef {import('../state/store.js').TurnOrder} TurnFrise */

/**
 * Fonctions pures de la frise d'initiative (cadrage du 06/12/2026, D2a/D3a/D4b/D5b) : lecture
 * des champs optionnels de `mj.turn`, filtrage de l'`order` côté carte MJ, rendu affichable
 * côté tablette, validation du `turn.select` étendu et construction de son payload.
 *
 * Amendement UX-15 (06/12/2026) : la carte MJ ne connaît PAS l'étage affiché par la tablette
 * (CdC §UX-15, `js/app/player.js` sélecteur local). La répartition est donc :
 * - côté MJ (`filterTurnOrderForPlayers`) : filtre seulement `hidden`, non posé (réserve ou
 *   `ref` sans pion) et vision courante testée sur le masque de vision de l'étage PROPRE du
 *   pion — jamais sur un « étage affiché » ;
 * - côté tablette (`turnOrderForDisplay`) : remplace par `null` tout `tokenId` d'un pion non
 *   PJ dont le `levelId` diffère de l'étage affiché par la tablette.
 */

/**
 * Lit les champs optionnels de `mj.turn { ref, order?, round? }` (D2a) : `order` n'est retenu
 * que si c'est un tableau non vide de `ref` texte, `round` que si c'est un entier ≥ 1 — sinon
 * le champ est ignoré, jamais refusé (ajout compatible, la version du protocole reste 3).
 * `order` absent = pas de frise.
 *
 * @param {any} payload
 * @returns {{ ref: string|null, order: string[]|undefined, round: number|undefined }}
 */
export function parseMjTurnPayload(payload) {
  const p = payload && typeof payload === 'object' ? /** @type {Record<string, any>} */ (payload) : {};
  const ref = typeof p.ref === 'string' && p.ref.length > 0 ? p.ref : null;
  /** @type {string[]|undefined} */
  let order;
  if (
    Array.isArray(p.order) &&
    p.order.length > 0 &&
    p.order.every((/** @type {any} */ r) => typeof r === 'string' && r.length > 0)
  ) {
    order = /** @type {string[]} */ (p.order.slice());
  }
  const round = Number.isInteger(p.round) && /** @type {number} */ (p.round) >= 1 ? /** @type {number} */ (p.round) : undefined;
  return { ref, order, round };
}

/**
 * Résout une `ref` de l'outil MJ en pion : d'abord par `link.ref` sur le plateau, puis par
 * `rider.ref` (monture fusionnée : elle prend alors le pion monté), puis en réserve. Une
 * `ref` sans pion ne résout rien.
 *
 * @param {Campaign} campaign
 * @param {string} ref
 * @returns {{ token: Token, posed: boolean }|null}
 */
export function resolveTurnRef(campaign, ref) {
  const board =
    campaign.tokens.find((t) => isLinkedToken(t) && t.link?.ref === ref) ??
    campaign.tokens.find((t) => isLinkedToken(t) && t.rider?.ref === ref);
  if (board) return { token: board, posed: true };
  const reserve = (campaign.reserve ?? []).find(
    (t) => isLinkedToken(t) && (t.link?.ref === ref || t.rider?.ref === ref)
  );
  return reserve ? { token: reserve, posed: false } : null;
}

/**
 * Filtre l'`order` reçu de l'outil MJ pour la tablette et le rend en `tokenId` (D3a/D4b/D5b) :
 *
 * - un `ref` se résout par `link.ref`, ou par `rider.ref` pour une monture fusionnée (elle
 *   prend alors le pion monté) ;
 * - pion PJ (`kind: 'pc'`) : toujours son `tokenId`, même en réserve ou sur un autre étage ;
 * - pion non PJ : `null` (cartouche « ? ») s'il est `hidden`, non posé (réserve ou `ref`
 *   sans pion), ou si **aucune** case de son emprise n'est visible des PJ dans le masque de
 *   vision courante — testé par le prédicat injecté sur l'étage PROPRE du pion, jamais sur un
 *   « étage affiché » que la carte MJ ne connaît pas (amendement UX-15) ;
 * - sinon son `tokenId`.
 *
 * `activeIndex` = rang de `activeRef` dans `order`, `null` s'il est absent. Coordonnées :
 * seules des `Cell {a,b}` et les conversions de `js/grid/*` sont utilisées.
 *
 * @param {{
 *   order: string[],
 *   activeRef: string|null,
 *   round?: number,
 *   campaign: Campaign,
 *   isCellVisible: (levelId: string, cell: Cell) => boolean,
 * }} options
 * @returns {TurnFrise}
 */
export function filterTurnOrderForPlayers(options) {
  const { order, activeRef, campaign, isCellVisible } = options;
  /** @type {(string|null)[]} */
  const filtered = order.map((ref) => {
    const found = resolveTurnRef(campaign, ref);
    if (!found) return null; // `ref` sans pion : non posé
    const { token, posed } = found;
    if (token.kind === 'pc') return token.id; // un PJ figure toujours, même en réserve ou sur un autre étage
    if (!posed || token.hidden) return null; // non posé (réserve) ou masqué
    const level = campaign.levels.find((l) => l.id === token.levelId) ?? null;
    if (!level) return null;
    const grid = gridFor(level);
    const vu = grid
      .cellsOccupied(token.cell, token.sizeCells || 1)
      .some((cell) => isCellVisible(token.levelId, cell));
    return vu ? token.id : null; // aucune case de l'emprise dans la vision courante de SON étage
  });
  const rang = activeRef !== null ? order.indexOf(activeRef) : -1;
  /** @type {TurnFrise} */
  const frise = { order: filtered, activeIndex: rang >= 0 ? rang : null };
  if (options.round !== undefined) frise.round = options.round;
  return frise;
}

/**
 * Rend la frise reçue AFFICHABLE sur la tablette (amendement UX-15) : tout `tokenId` d'un
 * pion non PJ dont le `levelId` diffère de l'étage affiché par la tablette est remplacé par
 * `null` (cartouche « ? »). Un PJ figure toujours, même sur un autre étage. Si l'actif est
 * dans ce cas, `order[activeIndex]` vaut `null` et la légende lit « Tour de ? ».
 *
 * @param {{
 *   frise: TurnFrise|null,
 *   tokens: Token[],
 *   displayedLevelId: string|null,
 *   isTokenDisplayed?: (token: Token) => boolean,
 * }} options
 * @returns {TurnFrise|null}
 */
export function turnOrderForDisplay(options) {
  const { frise, tokens, displayedLevelId, isTokenDisplayed } = options;
  if (!frise) return null;
  const order = frise.order.map((tokenId) => {
    if (tokenId === null) return null;
    const token = tokens.find((t) => t.id === tokenId) ?? null;
    if (!token) return null; // pion inconnu de la tablette : rien à montrer
    if (token.kind !== 'pc') {
      const visible = isTokenDisplayed ? isTokenDisplayed(token) : token.levelId === displayedLevelId;
      if (!visible) return null; // étage non affiché ou pion occulté sous un étage supérieur
    }
    return tokenId;
  });
  /** @type {TurnFrise} */
  const result = { order, activeIndex: frise.activeIndex };
  if (frise.round !== undefined) result.round = frise.round;
  return result;
}

/**
 * Valide les champs de frise d'un `turn.select` étendu (D3a) : `order` doit être un tableau
 * de `tokenId` (string non vide) ou `null`, `activeIndex` un entier dans les bornes de
 * `order` ou `null`, `round` un entier ≥ 1. `order` absent = frise effacée : un `turn.select`
 * ancien, sans `order`, ne doit rien laisser afficher. `activeIndex`/`round` sans `order`
 * sont malformés. Un payload malformé est signalé, jamais appliqué.
 *
 * @param {Record<string, any>} payload
 * @returns {{ ok: true, frise: TurnFrise|null } | { ok: false, error: string }}
 */
export function parseTurnSelectFrise(payload) {
  const hasOrder = payload.order !== undefined;
  const hasActiveIndex = payload.activeIndex !== undefined;
  const hasRound = payload.round !== undefined;
  if (!hasOrder) {
    if (hasActiveIndex || hasRound) return { ok: false, error: 'activeIndex/round sans order' };
    return { ok: true, frise: null };
  }
  const order = payload.order;
  if (!Array.isArray(order) || order.some((e) => e !== null && (typeof e !== 'string' || e.length === 0))) {
    return { ok: false, error: 'order doit être un tableau de tokenId (string non vide) ou null' };
  }
  const activeIndex = hasActiveIndex && payload.activeIndex !== null ? payload.activeIndex : null;
  if (activeIndex !== null && (!Number.isInteger(activeIndex) || activeIndex < 0 || activeIndex >= order.length)) {
    return { ok: false, error: 'activeIndex doit être un entier dans les bornes de order, ou null' };
  }
  if (hasRound && (!Number.isInteger(payload.round) || payload.round < 1)) {
    return { ok: false, error: 'round doit être un entier ≥ 1' };
  }
  /** @type {TurnFrise} */
  const frise = { order: /** @type {(string|null)[]} */ (order.slice()), activeIndex };
  if (hasRound) frise.round = payload.round;
  return { ok: true, frise };
}

/**
 * Construit le payload d'un `turn.select` étendu (D3a) : `tokenId` et `spentCells` gardent
 * exactement leur sens et leur comportement actuels ; la frise n'est ajoutée que quand elle
 * existe, de sorte qu'un `turn.select` sans `order` efface la frise côté tablette.
 *
 * @param {{ tokenId: string, spentCells: number }|null} turn
 * @param {TurnFrise|null} frise
 * @returns {{ tokenId: string|null, spentCells?: number, order?: (string|null)[], activeIndex?: number|null, round?: number }}
 */
export function turnSelectPayload(turn, frise) {
  const payload = /** @type {{ tokenId: string|null, spentCells?: number, order?: (string|null)[], activeIndex?: number|null, round?: number }} */ (
    turn ? { tokenId: turn.tokenId, spentCells: turn.spentCells } : { tokenId: null }
  );
  if (frise) {
    payload.order = frise.order;
    payload.activeIndex = frise.activeIndex;
    if (frise.round !== undefined) payload.round = frise.round;
  }
  return payload;
}
