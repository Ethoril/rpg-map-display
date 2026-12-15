// @ts-check

import * as store from '../state/store.js';
import { parseTurnSelectFrise } from './turnOrder.js';

/** @typedef {import('../core/types.js').NetEvent} NetEvent */
/** @typedef {import('./turnOrder.js').TurnFrise} TurnFrise */

/** Les événements de traversée sont petits mais non commutatifs : mémoriser un
 * nombre borné d'identifiants évite qu'un rejeu ne fasse redescendre un pion. */
const SEEN_LINK_TRAVERSE_EVENT_IDS_LIMIT = 256;
const seenLinkTraverseEventIds = new Set();
/** @type {string[]} */
const seenLinkTraverseEventIdsOrder = [];

/** @param {string} eventId */
function rememberLinkTraverseEventId(eventId) {
  if (seenLinkTraverseEventIds.has(eventId)) return;
  seenLinkTraverseEventIds.add(eventId);
  seenLinkTraverseEventIdsOrder.push(eventId);
  if (seenLinkTraverseEventIdsOrder.length > SEEN_LINK_TRAVERSE_EVENT_IDS_LIMIT) {
    const expired = seenLinkTraverseEventIdsOrder.shift();
    if (expired) seenLinkTraverseEventIds.delete(expired);
  }
}

/**
 * `turn.select` reçu avant l'arrivée de son pion (pion posé depuis la réserve pendant son Tour : le
 * MJ publie le Tour, déclenché par la mutation du store, avant le `token.add` de la pose).
 * La frise du même événement est retenue avec : elle ne s'applique que si le pion arrive.
 * @type {{ tokenId: string, spentCells: number, frise: TurnFrise|null } | null}
 */
let tourEnAttente = null;

/**
 * Applique le `turn.select` retenu si `tokenId` est le pion qu'il attendait : le Tour démarre alors
 * sur la case de pose, comme chez le MJ, et la frise retenue est enregistrée.
 * @param {string} tokenId
 */
function appliquerTourEnAttente(tokenId) {
  if (!tourEnAttente || tourEnAttente.tokenId !== tokenId) return;
  const { spentCells, frise } = tourEnAttente;
  tourEnAttente = null;
  store.setTurnOrder(frise);
  try {
    store.setTurn(tokenId, spentCells);
  } catch (err) {
    console.error(`Événement "turn.select" refusé : ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Applique un événement réseau au store de façon idempotente.
 * Firebase reste entièrement hors de ce module.
 *
 * @param {NetEvent & {eventId?: string, clientId?: string}} event
 * @returns {boolean} true si le store a été modifié
 */
export function applyNetworkEvent(event) {
  if (!event || typeof event !== 'object' || !event.type) return false;
  const payload = /** @type {Record<string, any>} */ (event.payload || {});
  // Lecture seule de la campagne VIVANTE, gelée en profondeur par le store, et non
  // `getCampaign()`, qui en fait un clone profond (2,5 ms sur Mac) — à chaque événement réseau,
  // pour de simples tests d'existence (audit du 22/09, G1). Ce module ne la mute jamais.
  const campaign = store.getRenderSnapshot().campaign;

  switch (event.type) {
    // Remplacement complet de la scène (U-05), pendant réseau du mode
    // « Charger » côté MJ. Le payload est un instantané **absolu** et non un
    // delta : le rejouer deux fois converge vers le même état.
    case 'scene.load': {
      // `restoreFromSnapshot` ne remplace la campagne que si `levels` est un
      // tableau ; sans cette garde, une forme aberrante passerait la validation
      // sans rien remplacer tout en effaçant la sélection.
      if (!payload.campaign || !Array.isArray(payload.campaign.levels)) return false;

      try {
        store.restoreFromSnapshot({
          campaign: payload.campaign,
          activeLevelId: payload.activeLevelId ?? null,
          selectedTokenId: payload.selectedTokenId ?? null,
        });
      } catch (err) {
        // CONVENTIONS §6 : une donnée réseau inattendue se journalise et
        // s'ignore, sans corrompre le store. `restoreFromSnapshot` valide avant
        // de muter : l'état courant, valide, est resté en place.
        console.error(
          `Événement "scene.load" refusé, état courant conservé : ${
            err instanceof Error ? err.message : String(err)
          }`
        );
        return false;
      }
      return true;
    }
    case 'level.add': {
      if (!payload.level || typeof payload.level !== 'object' || typeof payload.level.id !== 'string' || !payload.level.id) {
        console.error('Événement "level.add" refusé : payload malformé');
        return false;
      }
      try {
        store.addLevel(payload.level);
        return true;
      } catch (err) {
        console.error(
          `Événement "level.add" refusé, étage non ajouté : ${
            err instanceof Error ? err.message : String(err)
          }`
        );
        return false;
      }
    }
    case 'level.replace': {
      if (
        !payload.levelId ||
        typeof payload.levelId !== 'string' ||
        !payload.patch ||
        typeof payload.patch !== 'object' ||
        Array.isArray(payload.patch)
      ) {
        console.error('Événement "level.replace" refusé : payload malformé');
        return false;
      }
      if (!campaign?.levels.some((level) => level.id === payload.levelId)) {
        console.error(`Événement "level.replace" refusé : étage inconnu "${payload.levelId}"`);
        return false;
      }
      try {
        store.replaceLevelMap(payload.levelId, payload.patch);
        return true;
      } catch (err) {
        console.error(
          `Événement "level.replace" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
    }
    case 'level.grid': {
      if (!payload.levelId || !payload.grid) return false;
      if (!campaign?.levels.some((level) => level.id === payload.levelId)) return false;
      // ⭐ Amendement C-16 : un changement de pavage porte aussi les dimensions recalculées par
      // le MJ. Les deux champs sont optionnels — couleur, opacité et visibilité n'en portent pas
      // et laissent les dimensions intactes ; une valeur invalide est ignorée de même.
      /** @param {unknown} n */
      const dimensionValide = (n) => Number.isInteger(n) && /** @type {number} */ (n) >= 1;
      /** @type {{widthCells?: number, heightCells?: number}} */
      const dimensions = {};
      if (dimensionValide(payload.widthCells)) dimensions.widthCells = payload.widthCells;
      if (dimensionValide(payload.heightCells)) dimensions.heightCells = payload.heightCells;
      try {
        // ⭐ D-11 : la conversion des pions, escaliers et coûts de terrain est reproduite ici, par
        // la même fonction et depuis l'état local — il n'y a pas d'autre événement. Les pions
        // rangés le sont ici aussi : les `token.reserve` du MJ, qui suivent, les trouveront déjà
        // en réserve.
        store.regridLevel(payload.levelId, { grid: payload.grid, ...dimensions });
      } catch (err) {
        console.error(
          `Événement "level.grid" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      return true;
    }
    case 'level.ambient': {
      if (!payload.levelId || !payload.ambient || typeof payload.ambient !== 'object') return false;
      if (!campaign?.levels.some((level) => level.id === payload.levelId)) return false;
      try {
        store.updateLevel(payload.levelId, { ambient: payload.ambient });
      } catch (err) {
        console.error(
          `Événement "level.ambient" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      return true;
    }
    // ── Amendement J-1 (15/12/2026) : variantes visuelles à la volée ────────────────────────
    //
    // Changement d'habillage pur (imageUrl / videoUrl / activeVariantId), sans effet sur
    // `ambient`, la vision, le brouillard ni les pions. Émis par le MJ seul, appliqué par les
    // deux vues ; idempotent (`setLevelVariant` rend `false` si déjà actif).
    case 'level.variant': {
      if (
        !payload.levelId ||
        typeof payload.levelId !== 'string' ||
        !payload.variantId ||
        typeof payload.variantId !== 'string'
      ) {
        console.error('Événement "level.variant" refusé : payload malformé');
        return false;
      }
      const level = campaign?.levels.find((l) => l.id === payload.levelId);
      if (!level) {
        console.error(`Événement "level.variant" refusé : étage inconnu "${payload.levelId}"`);
        return false;
      }
      const variant = (level.variants ?? []).find((v) => v.id === payload.variantId);
      if (!variant) {
        console.error(
          `Événement "level.variant" refusé : variante inconnue "${payload.variantId}" sur l'étage "${payload.levelId}"`
        );
        return false;
      }
      try {
        return store.setLevelVariant(payload.levelId, payload.variantId);
      } catch (err) {
        console.error(
          `Événement "level.variant" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
    }
    // ── Amendement UX-16 : retirer un étage ─────────────────────────────────────────────────
    //
    // ⚠ Contrairement à `level.select`/`level.show`, cet événement est appliqué par **les deux
    // vues** : l'étage n'existe plus pour personne, donc aucun filtre en amont de ce réducteur
    // (voir `js/app/gm.js` pour `level.show`, `js/app/player.js` pour `level.select`).
    case 'level.delete': {
      if (!payload.levelId || typeof payload.levelId !== 'string') {
        console.error('Événement "level.delete" refusé : payload malformé');
        return false;
      }
      try {
        // ⭐ Le `false` du store passe tel quel : un étage déjà retiré rend `false` **sans
        // lever**, ce qui rend le rejeu inoffensif (`CONVENTIONS.md` §4).
        return store.removeLevel(payload.levelId);
      } catch (err) {
        console.error(
          `Événement "level.delete" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
    }
    // ── Lot 3, S-02 : la bascule d'étage traverse le réseau ────────────────────────────────
    //
    // Elle ne le faisait pas. `level.add` et `level.grid` existaient depuis le lot 1a, mais changer
    // l'étage actif restait purement local : la tablette n'apprenait l'étage qu'au démarrage, par
    // l'instantané. Le MJ montait à l'étage, la table restait au rez-de-chaussée, et rien ne le
    // signalait.
    //
    // ⚠ L'étage inconnu est refusé **bruyamment**. `store.selectLevel` lève sur un identifiant
    // inconnu : sans ce filtre, un événement arrivé avant l'étage qu'il désigne — l'ordre n'est pas
    // garanti sur le canal — ferait remonter une exception au travers du réducteur.
    case 'level.select': {
      if (!payload.levelId || typeof payload.levelId !== 'string') {
        console.error('Événement "level.select" refusé : payload malformé');
        return false;
      }
      if (!campaign?.levels.some((level) => level.id === payload.levelId)) {
        console.error(`Événement "level.select" refusé : étage inconnu "${payload.levelId}"`);
        return false;
      }
      store.selectLevel(payload.levelId);
      return true;
    }
    // ── UX-15 : le MJ EMMÈNE la table sur un étage ─────────────────────────────────────────
    //
    // Miroir exact de `level.select` juste au-dessus, et validé de la même façon — mais
    // l'application est inversée entre les deux vues. `level.select` est ignoré par la
    // tablette et appliqué par le MJ (son propre point de vue) ; `level.show` est appliqué
    // par la tablette et ignoré par le MJ (son propre point de vue à lui n'a pas à bouger). Les
    // deux filtres vivent en dehors de ce réducteur, avant `applyNetworkEvent` — `js/app/player.js`
    // pour `level.select`, `js/app/gm.js` pour `level.show` — parce que le réducteur est partagé
    // par les deux vues et doit rester capable d'appliquer les deux cas.
    case 'level.show': {
      if (!payload.levelId || typeof payload.levelId !== 'string') {
        console.error('Événement "level.show" refusé : payload malformé');
        return false;
      }
      if (!campaign?.levels.some((level) => level.id === payload.levelId)) {
        console.error(`Événement "level.show" refusé : étage inconnu "${payload.levelId}"`);
        return false;
      }
      store.selectLevel(payload.levelId);
      return true;
    }
    // ── Lot 3, S-03 : franchissement d'une liaison ────────────────────────────────────────
    //
    // L'événement porte le **pion et la liaison**, jamais la destination : chaque poste la
    // recalcule depuis la liaison. Transmettre la case d'arrivée laisserait un client la
    // contredire, et un pion se retrouverait à deux endroits selon l'écran qu'on regarde.
    case 'link.traverse': {
      if (
        !payload.tokenId ||
        typeof payload.tokenId !== 'string' ||
        !payload.linkId ||
        typeof payload.linkId !== 'string'
      ) {
        console.error('Événement "link.traverse" refusé : payload malformé');
        return false;
      }
      const eventId = typeof event.eventId === 'string' && event.eventId.length > 0
        ? event.eventId
        : null;
      if (eventId && seenLinkTraverseEventIds.has(eventId)) return false;
      const destination = payload.destination;
      if (
        destination !== undefined &&
        (!destination ||
          typeof destination.levelId !== 'string' ||
          !destination.cell ||
          !Number.isInteger(destination.cell.a) ||
          !Number.isInteger(destination.cell.b))
      ) {
        console.error('Événement "link.traverse" refusé : destination malformée');
        return false;
      }
      // Un nouvel onglet peut avoir obtenu un instantané déjà postérieur à
      // l'événement, puis recevoir ce delta pendant le rattrapage. Le pion est
      // alors déjà à la destination absolue : retenir l'id et converger sans
      // tenter le sens inverse de la liaison.
      const tokenAtDestination = destination && campaign?.tokens.find((token) =>
        token.id === payload.tokenId &&
        token.levelId === destination.levelId &&
        token.cell.a === destination.cell.a &&
        token.cell.b === destination.cell.b
      );
      if (tokenAtDestination) {
        if (eventId) rememberLinkTraverseEventId(eventId);
        return false;
      }
      try {
        store.traverseLink(payload.tokenId, payload.linkId, {
          // Les anciens événements sans destination restent applicables : le
          // store déduit alors la destination canonique depuis la liaison.
          expectedDestination: destination,
        });
      } catch (err) {
        // Un franchissement impossible — pion déplacé entre-temps, liaison retirée — est refusé
        // avec sa raison. Le laisser lever emporterait le réducteur et, avec lui, tous les
        // événements suivants du lot.
        console.error(
          `Événement "link.traverse" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      if (eventId) rememberLinkTraverseEventId(eventId);
      return true;
    }
    // Création absolue : si la liaison est déjà présente, le rejeu est un no-op.
    case 'link.add': {
      if (!payload.link || typeof payload.link !== 'object' || typeof payload.link.id !== 'string') {
        console.error('Événement "link.add" refusé : liaison malformée');
        return false;
      }
      if (campaign?.links.some((link) => link.id === payload.link.id)) return false;
      try {
        store.addLink(payload.link);
      } catch (err) {
        console.error(`Événement "link.add" refusé : ${err instanceof Error ? err.message : String(err)}`);
        return false;
      }
      return true;
    }
    // Supprimer une liaison déjà absente converge vers le même état sans bruit.
    case 'link.delete': {
      if (!payload.linkId || typeof payload.linkId !== 'string') {
        console.error('Événement "link.delete" refusé : identifiant manquant');
        return false;
      }
      try {
        return store.removeLink(payload.linkId);
      } catch (err) {
        console.error(`Événement "link.delete" refusé : ${err instanceof Error ? err.message : String(err)}`);
        return false;
      }
    }
    case 'token.add': {
      if (!payload.token) return false;
      if (campaign?.tokens.some((token) => token.id === payload.token.id)) return false;

      // ⭐ **Poser un pion qui vient de la réserve, c'est le SORTIR de la réserve** (UX-14). Sans
      // cette branche, un poste qui reçoit le `token.add` garderait le pion dans les deux
      // collections à la fois, et le schéma refuserait la campagne suivante — `knownTokenIds` est
      // commun aux deux.
      //
      // ⛔ Pas de `token.unreserve` : deux chemins vers un même état final finissent par ne plus
      // se rejoindre. Ici, un seul événement décrit le geste, et `placeTokenFromReserve` valide la
      // case dans la même transaction.
      if (campaign?.reserve?.some((token) => token.id === payload.token.id)) {
        try {
          // Le pion posé est celui du `token.add` : la copie de réserve de ce poste peut dater du
          // rangement (pion lié changé entre-temps par l'outil MJ, contrat de liaison §8).
          const placed = store.placeTokenFromReserve(
            payload.token.id,
            payload.token.levelId,
            payload.token.cell,
            payload.token
          );
          if (placed) appliquerTourEnAttente(payload.token.id);
          return placed;
        } catch (err) {
          console.error(
            `Événement "token.add" refusé (pion en réserve) : ${
              err instanceof Error ? err.message : String(err)
            }`
          );
          return false;
        }
      }

      store.addToken(payload.token);
      appliquerTourEnAttente(payload.token.id);
      return true;
    }
    case 'token.move': {
      if (!payload.tokenId || !payload.to) return false;
      const token = campaign?.tokens.find((token) => token.id === payload.tokenId);
      if (!token) return false;
      if (event.recovered) {
        if (token.cell.a === payload.to.a && token.cell.b === payload.to.b) return false;
        store.moveTokenToCell(payload.tokenId, payload.to);
        return true;
      }
      store.moveTokenToCell(payload.tokenId, payload.to, {
        from: payload.from,
        to: payload.to,
        path: payload.path,
        // ⛔ **L'instant de départ de l'animation est LOCAL, jamais celui de l'émetteur.**
        //
        // Ce champ ne servait qu'à une chose — `tokens.js` calcule `elapsed = now - startedAt`
        // avec le `now` du **récepteur**. Y mettre `payload.startedAt`, daté par l'horloge de
        // l'émetteur, revenait à soustraire deux horloges différentes.
        //
        // ⭐ Mesuré en séance le 7 août 2026, et c'est la cause de la « grosse latence » :
        // l'horloge de la tablette était **5,3 secondes en avance** sur celle du poste MJ.
        //   — tablette → MJ : `startedAt` dans le futur, donc `Math.max(0, now - startedAt)`
        //     restait à 0 pendant 5,3 s. Le pion demeurait affiché à sa case de DÉPART, alors
        //     que le store avait la bonne case depuis 23 ms. Une latence purement visuelle,
        //     invisible à toute mesure du réseau ou du store.
        //   — MJ → tablette : `startedAt` dans le passé, donc `elapsed` dépassait aussitôt la
        //     durée et le pion SAUTAIT à destination. Ce que le mainteneur percevait comme
        //     « quasiment instantané » était l'animation entièrement escamotée.
        //
        // L'animation est une affaire de **présentation** : chaque poste la joue à partir du
        // moment où il apprend le déplacement. Le trajet et sa durée sont dans la charge utile ;
        // l'instant absolu n'y a jamais eu sa place.
        //
        // ⚠ Ne pas « améliorer » en corrigeant par le décalage d'horloge serveur : cela ferait
        // dépendre l'animation d'une horloge distante, ne marcherait pas hors Firebase, et
        // rendrait un défaut d'affichage tributaire d'un aléa réseau.
        startedAt: Date.now(),
      });
      return true;
    }
    // `token.update` porte un patch de champs absolus, jamais un delta : le rejouer deux
    // fois converge. La liste blanche de `store.updateToken` reste seule juge des champs
    // acceptés — la reproduire ici la ferait dériver.
    case 'token.update': {
      if (!payload.tokenId || typeof payload.tokenId !== 'string') {
        console.error('Événement "token.update" refusé : tokenId manquant ou invalide');
        return false;
      }
      if (!payload.patch || typeof payload.patch !== 'object' || Array.isArray(payload.patch)) {
        console.error('Événement "token.update" refusé : patch manquant ou non objet');
        return false;
      }
      if (!campaign?.tokens.some((token) => token.id === payload.tokenId)) {
        console.error(`Événement "token.update" refusé : pion inconnu "${payload.tokenId}"`);
        return false;
      }
      try {
        store.updateToken(payload.tokenId, payload.patch);
      } catch (err) {
        console.error(
          `Événement "token.update" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      return true;
    }
    // Un pion déjà absent n'est pas une erreur : c'est l'état visé. On retourne `false`
    // parce que rien n'a changé, sans journaliser — le rejeu d'une suppression est le cas
    // nominal d'une reconnexion, pas une anomalie.
    case 'token.delete': {
      if (!payload.tokenId || typeof payload.tokenId !== 'string') {
        console.error('Événement "token.delete" refusé : tokenId manquant ou invalide');
        return false;
      }
      if (!campaign?.tokens.some((token) => token.id === payload.tokenId)) return false;
      try {
        store.removeToken(payload.tokenId);
      } catch (err) {
        console.error(
          `Événement "token.delete" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      return true;
    }
    case 'token.elevation': {
      if (!payload.tokenId || typeof payload.tokenId !== 'string' || !Number.isFinite(payload.elevation)) {
        console.error('Événement "token.elevation" refusé : payload tokenId ou elevation invalide');
        return false;
      }
      if (!campaign?.tokens.some((token) => token.id === payload.tokenId)) {
        console.error(`Événement "token.elevation" refusé : pion inconnu "${payload.tokenId}"`);
        return false;
      }
      try {
        store.updateToken(payload.tokenId, { elevation: payload.elevation });
      } catch (err) {
        console.error(
          `Événement "token.elevation" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      return true;
    }

    // ⛔ Plus de `handout.show` / `handout.hide` (C-13) : le partage d'image est un nœud d'état
    // RTDB, pas un événement. Un ancien événement encore dans le journal tombe dans `default`,
    // comme tout type inconnu, et ne touche à rien.
    case 'fog.update': {
      if (!payload.levelId || typeof payload.levelId !== 'string') return false;
      store.setSessionFog(payload.levelId, typeof payload.png === 'string' ? payload.png : null);
      return true;
    }
    case 'vision.update': {
      if (!payload.levelId || typeof payload.levelId !== 'string') return false;
      store.setSessionVision(payload.levelId, typeof payload.png === 'string' ? payload.png : null);
      return true;
    }
    case 'portal.toggle': {
      if (
        !payload.levelId || typeof payload.levelId !== 'string' ||
        !payload.portalId || typeof payload.portalId !== 'string' ||
        (payload.state !== 'open' && payload.state !== 'closed' && payload.state !== 'locked')
      ) {
        console.error('Événement "portal.toggle" refusé : payload malformé');
        return false;
      }
      const level = campaign?.levels.find((l) => l.id === payload.levelId);
      if (!level) {
        console.error(`Événement "portal.toggle" refusé : étage inconnu "${payload.levelId}"`);
        return false;
      }
      const portal = level.portals.find((p) => p.id === payload.portalId);
      if (!portal) {
        console.error(`Événement "portal.toggle" refusé : portail inconnu "${payload.portalId}"`);
        return false;
      }
      if (portal.state === payload.state) {
        return false;
      }
      try {
        store.setPortalState(payload.levelId, payload.portalId, payload.state);
      } catch (err) {
        console.error(
          `Événement "portal.toggle" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      return true;
    }
    // ⭐ **Les QUATRE événements de lampe sont reçus ici**, et il a fallu les brancher le
    // 11/09/2026 : les tranches 1 et 2 les publiaient sans que personne ne les applique, et le
    // `default` de ce `switch` les laissait tomber **en silence**. Or `js/app/player.js`
    // **recalcule son propre champ lumineux** depuis sa copie de `level.lights` — sa prémisse
    // écrite, « la tablette a déjà toutes les sources », n'est vraie que si ces événements lui
    // parviennent. Sans eux, le MJ éteignait une lampe et **le halo restait allumé sur la
    // tablette**, jusqu'au prochain F5 qui relisait Firestore.
    //
    // ⛔ Invariant du §7, à ne pas défaire ici : `light.place` et `light.move` ne touchent
    // JAMAIS `on` ; `light.toggle` est le seul à l'écrire, et il porte l'état ABSOLU.
    case 'light.move': {
      if (
        !payload.levelId || typeof payload.levelId !== 'string' ||
        !payload.lightId || typeof payload.lightId !== 'string' ||
        !payload.at || !Number.isFinite(payload.at.cellX) || !Number.isFinite(payload.at.cellY)
      ) {
        console.error('Événement "light.move" refusé : payload malformé');
        return false;
      }
      const level = campaign?.levels.find((l) => l.id === payload.levelId);
      if (!level) {
        console.error(`Événement "light.move" refusé : étage inconnu "${payload.levelId}"`);
        return false;
      }
      const light = (level.lights || []).find((li) => li.id === payload.lightId);
      if (!light) {
        console.error(`Événement "light.move" refusé : lampe inconnue "${payload.lightId}"`);
        return false;
      }
      // Position ABSOLUE, donc rejouable : une lampe déjà à cette case ne mute rien — même
      // forme d'idempotence que `portal.toggle`, qui rend `false` sur un état déjà atteint.
      if (light.at.cellX === payload.at.cellX && light.at.cellY === payload.at.cellY) {
        return false;
      }
      try {
        store.moveLight(payload.levelId, payload.lightId, payload.at);
      } catch (err) {
        console.error(
          `Événement "light.move" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      return true;
    }
    case 'light.toggle': {
      if (
        !payload.levelId || typeof payload.levelId !== 'string' ||
        !payload.lightId || typeof payload.lightId !== 'string' ||
        typeof payload.on !== 'boolean'
      ) {
        console.error('Événement "light.toggle" refusé : payload malformé');
        return false;
      }
      const level = campaign?.levels.find((l) => l.id === payload.levelId);
      if (!level) {
        console.error(`Événement "light.toggle" refusé : étage inconnu "${payload.levelId}"`);
        return false;
      }
      const light = (level.lights || []).find((li) => li.id === payload.lightId);
      if (!light) {
        console.error(`Événement "light.toggle" refusé : lampe inconnue "${payload.lightId}"`);
        return false;
      }
      // État ABSOLU, donc rejouable : une lampe déjà dans cet état ne mute rien — même forme
      // d'idempotence que `portal.toggle`.
      //
      // ⚠ Le détour par `light.on !== false` plutôt que `light.on` est **défensif, pas
      // nécessaire** : `normalizeLevel` (`js/core/schema.js`) pose déjà `on = true` quand le
      // champ manque, donc une lampe du store porte toujours un booléen. Il aligne la garde sur
      // la convention de `collectLightSources`, qui lit `on !== false` — si un jour une lampe
      // entrait sans passer par la normalisation, les deux resteraient d'accord.
      if ((light.on !== false) === payload.on) {
        return false;
      }
      try {
        store.setLightState(payload.levelId, payload.lightId, payload.on);
      } catch (err) {
        console.error(
          `Événement "light.toggle" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      return true;
    }
    case 'token.link': {
      // Liaison outil MJ (contrat §3), patron de `token.mounted` : état absolu, rejouable. Sans
      // `ref`, le pion est délié — RTDB ne stocke pas `null`, l'absence porte ce sens.
      if (!payload.tokenId || typeof payload.tokenId !== 'string' || (payload.ref !== undefined && typeof payload.ref !== 'string')) {
        console.error('Événement "token.link" refusé : payload malformé');
        return false;
      }
      const token = campaign?.tokens.find((t) => t.id === payload.tokenId);
      if (!token) {
        console.error(`Événement "token.link" refusé : pion inconnu "${payload.tokenId}"`);
        return false;
      }
      const ref = payload.ref ?? null;
      if ((token.link?.ref ?? null) === ref) return false;
      try {
        store.setTokenLink(payload.tokenId, ref);
      } catch (err) {
        console.error(`Événement "token.link" refusé : ${err instanceof Error ? err.message : String(err)}`);
        return false;
      }
      return true;
    }

    case 'token.mounted': {
      // Chantier C-9 — patron de `light.toggle`. Aucun filtre par vue : MJ et tablette
      // l'appliquent tous deux, l'autorisation se fait à l'émission (CdC §7).
      if (
        !payload.tokenId || typeof payload.tokenId !== 'string' ||
        typeof payload.mounted !== 'boolean'
      ) {
        console.error('Événement "token.mounted" refusé : payload malformé');
        return false;
      }
      const token = campaign?.tokens.find((t) => t.id === payload.tokenId);
      if (!token) {
        console.error(`Événement "token.mounted" refusé : pion inconnu "${payload.tokenId}"`);
        return false;
      }
      // État ABSOLU, donc rejouable : un pion déjà dans cet état ne mute rien.
      if ((token.mounted === true) === payload.mounted) {
        return false;
      }
      try {
        store.setTokenMounted(payload.tokenId, payload.mounted);
      } catch (err) {
        console.error(
          `Événement "token.mounted" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      return true;
    }
    case 'light.place': {
      if (
        !payload.levelId || typeof payload.levelId !== 'string' ||
        !payload.light || typeof payload.light !== 'object' ||
        !payload.light.id || typeof payload.light.id !== 'string'
      ) {
        console.error('Événement "light.place" refusé : payload malformé');
        return false;
      }
      const level = campaign?.levels.find((l) => l.id === payload.levelId);
      if (!level) {
        console.error(`Événement "light.place" refusé : étage inconnu "${payload.levelId}"`);
        return false;
      }
      // ⛔ Pas de garde d'idempotence ici, contrairement à ses voisins : `placeLight` est
      // idempotent PAR IDENTIFIANT et remplace la géométrie d'une lampe existante en
      // conservant son `on`. Court-circuiter sur « elle existe déjà » perdrait une
      // correction de portée ou de couleur.
      try {
        store.placeLight(payload.levelId, payload.light);
      } catch (err) {
        console.error(
          `Événement "light.place" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      return true;
    }
    case 'light.delete': {
      if (
        !payload.levelId || typeof payload.levelId !== 'string' ||
        !payload.lightId || typeof payload.lightId !== 'string'
      ) {
        console.error('Événement "light.delete" refusé : payload malformé');
        return false;
      }
      // ⚠ Aucun refus sur étage ou lampe inconnus : `removeLight` est **idempotent** et rend
      // `false` sans lever. Un rejeu, ou deux MJ qui suppriment la même lampe, ne doit pas
      // remplir la console d'erreurs — patron de `template.remove`.
      try {
        return store.removeLight(payload.levelId, payload.lightId);
      } catch (err) {
        console.error(
          `Événement "light.delete" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
    }
    case 'wall.add': {
      if (
        !payload.levelId || typeof payload.levelId !== 'string' ||
        !Array.isArray(payload.wall) || payload.wall.length < 2
      ) {
        console.error('Événement "wall.add" refusé : payload malformé');
        return false;
      }
      if (!campaign?.levels.some((l) => l.id === payload.levelId)) {
        console.error(`Événement "wall.add" refusé : étage inconnu "${payload.levelId}"`);
        return false;
      }
      try {
        store.addWall(payload.levelId, payload.wall);
      } catch (err) {
        console.error(
          `Événement "wall.add" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      return true;
    }
    case 'wall.remove': {
      if (
        !payload.levelId || typeof payload.levelId !== 'string' ||
        !Array.isArray(payload.wall)
      ) {
        console.error('Événement "wall.remove" refusé : payload malformé');
        return false;
      }
      if (!campaign?.levels.some((l) => l.id === payload.levelId)) {
        console.error(`Événement "wall.remove" refusé : étage inconnu "${payload.levelId}"`);
        return false;
      }
      try {
        return store.removeWall(payload.levelId, payload.wall);
      } catch (err) {
        console.error(
          `Événement "wall.remove" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
    }

    // ── UX-14 : la réserve ────────────────────────────────────────────────────────────────
    //
    // ⛔ **Un seul événement neuf, et pas deux.** Ranger un pion est une mutation qui lui est
    // propre, donc `token.reserve`. Le ressortir, en revanche, c'est le POSER : `token.add`
    // existe déjà, il porte le pion entier, et il est idempotent par identifiant. Inventer un
    // `token.unreserve` aurait donné deux chemins pour un même état final, qui auraient fini par
    // ne plus se rejoindre.
    //
    // ⚠ Le réducteur retire donc le pion de la réserve quand un `token.add` porte un
    // identifiant qui y figure : sans cela, un rejeu ou un poste en retard garderait le pion
    // dans les deux collections à la fois — l'état incohérent que le schéma refuse.
    case 'token.reserve': {
      if (!payload.tokenId || typeof payload.tokenId !== 'string') {
        console.error('Événement "token.reserve" refusé : payload malformé');
        return false;
      }
      try {
        return store.reserveToken(payload.tokenId);
      } catch (err) {
        console.error(
          `Événement "token.reserve" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
    }

    case 'template.place': {
      if (!payload.template || typeof payload.template !== 'object' || !payload.template.levelId) {
        console.error('Événement "template.place" refusé : payload malformé');
        return false;
      }
      if (!campaign?.levels.some((l) => l.id === payload.template.levelId)) {
        console.error(`Événement "template.place" refusé : étage inconnu "${payload.template.levelId}"`);
        return false;
      }
      try {
        store.placeTemplate(payload.template);
      } catch (err) {
        console.error(
          `Événement "template.place" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      return true;
    }
    case 'template.move': {
      if (
        !payload.templateId ||
        typeof payload.templateId !== 'string' ||
        !payload.origin ||
        typeof payload.origin.x !== 'number' ||
        typeof payload.origin.y !== 'number'
      ) {
        console.error('Événement "template.move" refusé : payload malformé');
        return false;
      }
      try {
        store.moveTemplate(payload.templateId, payload.origin, payload.directionDeg);
      } catch (err) {
        console.error(
          `Événement "template.move" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      return true;
    }
    case 'template.remove': {
      if (!payload.templateId || typeof payload.templateId !== 'string') {
        console.error('Événement "template.remove" refusé : payload malformé');
        return false;
      }
      try {
        // ⭐ Le `false` du store passe tel quel : un gabarit déjà retiré rend `false` **sans
        // lever**, ce qui rend le rejeu inoffensif (`CONVENTIONS.md` §4). Rendre `true` par
        // confort ferait croire à une mutation qui n'a pas eu lieu.
        return store.removeTemplate(payload.templateId);
      } catch (err) {
        console.error(
          `Événement "template.remove" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
    }
    case 'template.clear': {
      if (!payload.levelId || typeof payload.levelId !== 'string') {
        console.error('Événement "template.clear" refusé : payload malformé');
        return false;
      }
      if (!campaign?.levels.some((l) => l.id === payload.levelId)) {
        console.error(`Événement "template.clear" refusé : étage inconnu "${payload.levelId}"`);
        return false;
      }
      try {
        store.clearTemplates(payload.levelId);
      } catch (err) {
        console.error(
          `Événement "template.clear" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      return true;
    }
    // ── Dessin du MJ (G-8) : trois lignes calquées sur `template.*`, publiées au relâcher ───
    case 'drawing.add': {
      if (!payload.drawing || typeof payload.drawing !== 'object' || !payload.drawing.levelId) {
        console.error('Événement "drawing.add" refusé : payload malformé');
        return false;
      }
      if (!campaign?.levels.some((l) => l.id === payload.drawing.levelId)) {
        console.error(`Événement "drawing.add" refusé : étage inconnu "${payload.drawing.levelId}"`);
        return false;
      }
      try {
        store.addDrawing(payload.drawing);
      } catch (err) {
        console.error(
          `Événement "drawing.add" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      return true;
    }
    case 'drawing.remove': {
      if (!payload.drawingId || typeof payload.drawingId !== 'string') {
        console.error('Événement "drawing.remove" refusé : payload malformé');
        return false;
      }
      try {
        // Le `false` du store passe tel quel : un trait déjà retiré rend `false` sans lever,
        // le rejeu reste inoffensif (`CONVENTIONS.md` §4).
        return store.removeDrawing(payload.drawingId);
      } catch (err) {
        console.error(
          `Événement "drawing.remove" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
    }
    case 'drawing.clear': {
      if (!payload.levelId || typeof payload.levelId !== 'string') {
        console.error('Événement "drawing.clear" refusé : payload malformé');
        return false;
      }
      if (!campaign?.levels.some((l) => l.id === payload.levelId)) {
        console.error(`Événement "drawing.clear" refusé : étage inconnu "${payload.levelId}"`);
        return false;
      }
      try {
        store.clearDrawings(payload.levelId);
      } catch (err) {
        console.error(
          `Événement "drawing.clear" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      return true;
    }
    // ── Tour de jeu (22/11/2026) : désignation du pion actif et annulation du tour ──────────
    //
    // `turn.select` est émis par le MJ vers la tablette ; `turn.undo` part de la tablette vers
    // le MJ sans transmettre la case de départ (chaque poste relit la sienne, même raisonnement
    // que `link.traverse`). Calqué sur `level.select` : payload malformé ou identifiant inconnu
    // refusé bruyamment (`console.error`), rejeu inoffensif.
    case 'turn.select': {
      const tokenIdValid =
        payload.tokenId === null || (typeof payload.tokenId === 'string' && payload.tokenId.length > 0);
      const spentValid =
        payload.spentCells === undefined ||
        (typeof payload.spentCells === 'number' && Number.isFinite(payload.spentCells) && payload.spentCells >= 0);
      // Frise étendue (cadrage du 06/12/2026, D3a) : `order` tableau de `tokenId`/`null`,
      // `activeIndex` entier dans les bornes ou `null`, `round` entier ≥ 1. `order` absent =
      // frise effacée (un `turn.select` ancien ne doit rien laisser afficher).
      const friseParse = parseTurnSelectFrise(payload);
      if (!tokenIdValid || !spentValid) {
        console.error('Événement "turn.select" refusé : payload malformé');
        return false;
      }
      if (!friseParse.ok) {
        console.error(`Événement "turn.select" refusé : ${friseParse.error}`);
        return false;
      }
      const frise = friseParse.frise;
      if (payload.tokenId === null) {
        tourEnAttente = null;
        const friseChangee = store.setTurnOrder(frise);
        if (store.getTurn() === null) return friseChangee;
        store.setTurn(null);
        return true;
      }
      if (!campaign?.tokens.some((token) => token.id === payload.tokenId)) {
        // Pion posé PENDANT son Tour : le MJ publie `turn.select` (déclenché par la mutation du
        // store) avant le `token.add` de la pose. On le retient jusqu'à l'arrivée du pion, dont la
        // case de pose devient la case de départ du Tour, la même que chez le MJ.
        tourEnAttente = { tokenId: payload.tokenId, spentCells: payload.spentCells ?? 0, frise };
        console.error(`Événement "turn.select" refusé : pion inconnu "${payload.tokenId}"`);
        return false;
      }
      tourEnAttente = null;
      const current = store.getTurn();
      const spent = payload.spentCells;
      if (current && current.tokenId === payload.tokenId && (spent === undefined || spent <= current.spentCells)) {
        // Rejeu / réannonce du tour : la frise peut seule changer (nouvel `order`).
        return store.setTurnOrder(frise);
      }
      try {
        store.setTurn(payload.tokenId, spent ?? 0);
      } catch (err) {
        console.error(
          `Événement "turn.select" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      store.setTurnOrder(frise);
      return true;
    }
    case 'turn.undo': {
      if (!payload.tokenId || typeof payload.tokenId !== 'string') {
        console.error('Événement "turn.undo" refusé : payload malformé');
        return false;
      }
      const token = campaign?.tokens.find((t) => t.id === payload.tokenId);
      if (!token) {
        console.error(`Événement "turn.undo" refusé : pion inconnu "${payload.tokenId}"`);
        return false;
      }
      const current = store.getTurn();
      // Rejeu inoffensif : le pion est déjà revenu au départ avec son mouvement intégral.
      if (
        current &&
        current.tokenId === payload.tokenId &&
        current.spentCells === 0 &&
        token.levelId === current.startLevelId &&
        token.cell.a === current.startCell.a &&
        token.cell.b === current.startCell.b
      ) {
        return false;
      }
      try {
        store.undoTurnMove(payload.tokenId);
      } catch (err) {
        console.error(
          `Événement "turn.undo" refusé : ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
      return true;
    }

    default:
      return false;
  }
}

/**
 * Snapshot durable remis à Firestore/LocalStorage.
 *
 * @returns {{campaign: import('../core/types.js').Campaign|null, activeLevelId: string|null, selectedTokenId: string|null}}
 */
export function createSnapshotPayload() {
  const state = store.getState();
  return {
    campaign: state.campaign,
    activeLevelId: state.activeLevelId,
    selectedTokenId: state.selectedTokenId,
  };
}
