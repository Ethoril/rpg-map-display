// @ts-check
import { poserImageAvecJeton, RESOLVEUR_NEUTRE } from '../../core/accesPacks.js';
import { displayImageUrl } from '../../core/schema.js';
import { CAMP_FILL, campInitials, tokenRingColor } from '../../render/layers/tokens.js';

/** @typedef {import('../../core/types.js').Token} Token */
/** @typedef {import('../../state/store.js').TurnOrder} TurnFrise */

/**
 * Options du bandeau d'initiative de la vue joueurs (cadrage du 06/12/2026, D7a).
 *
 * @typedef {Object} TurnStripOptions
 * @property {() => TurnFrise | null} getFrise Frise DÉJÀ rendue affichable (`turnOrderForDisplay`,
 *   étage affiché par la tablette compris) ; `null` = pas de frise, bandeau absent
 * @property {() => Token[]} getTokens Pions que la tablette connaît (plateau et réserve)
 * @property {import('../../core/accesPacks.js').ResolveurUrl} [resolveUrl] URL de chargement des images (pions de la bibliothèque sur R2, I-7)
 * @property {() => number} [getTopInset] Hauteur à laisser libre en haut (barre d'étages visible)
 */

/**
 * Bandeau fin en haut de la tablette : légende « Tour de X », puis les cartouches dans l'ordre,
 * l'actif en tête à gauche, puis les rangs qui le précèdent (début du round suivant).
 *
 * ## Amendement de la règle « aucune interface hors overlay transitoire » (06/12/2026)
 *
 * Ce bandeau, et lui seul, est une interface permanente de la vue joueurs, tant qu'une frise
 * est reçue. Il est en **lecture seule** : `pointer-events: none` (css/player.css), aucun
 * gestionnaire d'événement, donc un doigt qui le survole reste un geste de la carte.
 *
 * ## Portrait (D6a) — le code de rendu des pions est réutilisé, pas dupliqué
 *
 * `displayImageUrl` (`formImageUrl` si posée, sinon `imageUrl`), `CAMP_FILL`, `campInitials` et
 * `tokenRingColor` (liseré du cartouche = liseré du pion, couleur propre d'un PJ lié comprise ;
 * l'actif garde l'or, css/player.css) viennent de la couche des pions. Les images passent par le
 * même résolveur que la couche des pions (`resolveUrl`) : la frise montre ce que la carte montre. Un cartouche `null` est un « ? » sur fond neutre : il ne
 * porte ni nom, ni image, ni camp (rien à fuir).
 *
 * ## Ne reconstruit que sur changement
 *
 * Appelé à chaque notification du store, y compris pendant l'animation d'un déplacement : une
 * signature évite de reconstruire (et de recharger les images) à chaque appel.
 *
 * @param {HTMLElement} container
 * @param {TurnStripOptions} options
 */
export function createTurnStrip(container, options) {
  if (!container) {
    throw new Error('createTurnStrip : conteneur HTML requis');
  }
  container.setAttribute('role', 'status');
  container.setAttribute('aria-label', 'Ordre du tour');
  container.setAttribute('aria-live', 'polite');

  /**
   * @param {Token|null} token
   * @param {boolean} actif
   * @returns {HTMLElement}
   */
  function creerCartouche(token, actif) {
    const carte = document.createElement('div');
    carte.className = 'player-turn-card';
    if (actif) carte.classList.add('player-turn-card-active');
    const portrait = document.createElement('div');
    portrait.className = 'player-turn-portrait';
    if (!token) {
      carte.classList.add('player-turn-card-unknown');
      portrait.textContent = '?';
      carte.appendChild(portrait);
      return carte;
    }
    carte.dataset.tokenId = token.id;
    carte.style.borderColor = tokenRingColor(token);
    const image = displayImageUrl(token).trim();
    const initiales = () => {
      portrait.replaceChildren();
      portrait.style.background = (token.camp && CAMP_FILL[token.camp]) || '#555d68';
      portrait.textContent = campInitials(token.label);
    };
    if (image) {
      const img = document.createElement('img');
      poserImageAvecJeton(img, image, options.resolveUrl ?? RESOLVEUR_NEUTRE);
      img.alt = token.label || '';
      img.draggable = false;
      img.addEventListener('error', initiales, { once: true });
      portrait.appendChild(img);
    } else {
      initiales();
    }
    carte.appendChild(portrait);
    return carte;
  }

  function update() {
    const frise = options.getFrise();
    if (!frise || frise.order.length === 0) {
      container.style.display = 'none';
      delete container.dataset.signature;
      container.replaceChildren();
      return;
    }
    const tokens = options.getTokens();
    const parId = new Map(tokens.map((t) => [t.id, t]));
    const { order, activeIndex } = frise;
    const rang = activeIndex === null ? 0 : activeIndex;
    const fiche = (/** @type {string|null} */ id) => {
      const t = id === null ? null : parId.get(id) ?? null;
      return t
        ? { id: t.id, label: t.label, image: displayImageUrl(t).trim(), camp: t.camp ?? null, liseré: tokenRingColor(t) }
        : null;
    };
    const legende = activeIndex === null ? null : (fiche(order[activeIndex])?.label || '?');
    const haut = options.getTopInset?.() ?? 0;
    const signature = JSON.stringify([order.map(fiche), activeIndex, frise.round ?? null, haut]);
    container.style.display = 'flex';
    container.style.top = `${haut}px`;
    if (container.dataset.signature === signature) return;
    container.dataset.signature = signature;

    // L'actif en tête, puis les suivants, puis (après un séparateur) les rangs déjà passés.
    const suite = order.slice(rang).map((id, i) => ({ id, actif: activeIndex !== null && i === 0 }));
    const passes = order.slice(0, rang).map((id) => ({ id, actif: false }));

    /** @type {HTMLElement[]} */
    const enfants = [];
    if (legende !== null) {
      const l = document.createElement('div');
      l.className = 'player-turn-caption';
      l.textContent = `Tour de ${legende}`;
      enfants.push(l);
    }
    const ligne = document.createElement('div');
    ligne.className = 'player-turn-cards';
    for (const { id, actif } of suite) ligne.appendChild(creerCartouche(id === null ? null : parId.get(id) ?? null, actif));
    if (passes.length > 0) {
      const sep = document.createElement('div');
      sep.className = 'player-turn-round';
      sep.textContent = frise.round !== undefined ? `Round ${frise.round + 1}` : '↻';
      ligne.appendChild(sep);
      for (const { id } of passes) ligne.appendChild(creerCartouche(id === null ? null : parId.get(id) ?? null, false));
    }
    enfants.push(ligne);
    container.replaceChildren(...enfants);
  }

  update();

  return {
    update,
    destroy: () => {
      container.style.display = 'none';
      container.replaceChildren();
    },
  };
}
