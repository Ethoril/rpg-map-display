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

/** Fondu d'apparition et de disparition du bandeau (ms). */
const DUREE_FONDU_BANDEAU = 250;
/** Glissement FLIP d'un cartouche gardé (passage de tour, réordonnancement) (ms). */
const DUREE_GLISSEMENT = 230;
/** Entrée d'un combattant : fondu + grossissement (ms). */
const DUREE_ENTREE = 250;
/** Fondu de la légende « Tour de X » (ms). */
const DUREE_LEGENDE = 150;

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
 * ## Ne reconstruit que sur changement, et garde ses nœuds
 *
 * Appelé à chaque notification du store, y compris pendant l'animation d'un déplacement : une
 * signature évite tout travail à l'identique. Les cartouches sont gardés **par clé** (`tokenId` ;
 * les « ? » appariés par rang dans `order`, jamais animés entre eux). Un changement cosmétique
 * (nom, image, liseré) met le nœud à jour en place, sans animation.
 *
 * ## Animations (décision du MJ, 10/12/2026) — transform et opacity seulement
 *
 * - bandeau : fondu d'apparition et de disparition (250 ms, puis `display: none`) sur l'opacité
 *   du conteneur — jamais son `transform`, qui porte le centrage ;
 * - passage de tour et réordonnancement : glissement FLIP (WAAPI) des cartouches gardés ; la
 *   taille 64 → 84 px de l'actif saute net ;
 * - légende : fondu 150 ms ; entrée d'un combattant : fondu + échelle .8 → 1 ; sortie : aucune
 *   animation propre, le nœud est retiré aussitôt et le trou se referme par FLIP ;
 * - nouveau round : rien de spécial. Aucun appel à `requestRender` : c'est du DOM.
 *
 * Garde « pas d'animation » : premier rendu, rendu après masquage, `document.hidden`,
 * `prefers-reduced-motion`, et changement id ↔ `null` seul (étage local, vision).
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

  /** Clé du séparateur de round dans les mesures FLIP. */
  const CLE_SEPARATEUR = '\u0000round';

  /** Cartouches gardés, par clé (`tokenId`, ou `?#rang`). */
  const noeuds = /** @type {Map<string, HTMLElement>} */ (new Map());
  /** Dernière fiche (JSON) posée sur chaque cartouche : le cosmétique se compare ici. */
  const fiches = /** @type {Map<string, string>} */ (new Map());
  /** Animations lancées par ce module et encore en cours (finies avant toute nouvelle mesure). */
  const enCours = /** @type {Set<Animation>} */ (new Set());
  /** @type {HTMLElement|null} */
  let legendeEl = null;
  /** @type {HTMLElement|null} */
  let separateurEl = null;
  const ligneEl = document.createElement('div');
  ligneEl.className = 'player-turn-cards';

  /** Une frise est actuellement peinte (hors fondu de sortie terminé). */
  let affiche = false;
  /** Fondu de sortie en cours. */
  /** @type {Animation|null} */
  let fonduSortie = null;
  /** Premier appel d'`update` (création) : un bandeau déjà là à l'arrivée ne s'anime pas. */
  let premierAppel = true;
  /** Structure du dernier rendu. */
  let clesPrecedentes = /** @type {string[]} */ ([]);
  /** @type {number|null} */
  let actifPrecedent = null;
  /** @type {number|null} */
  let roundPrecedent = null;

  const mouvementReduit = () =>
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const peutAnimer = () => !document.hidden && !mouvementReduit() && typeof container.animate === 'function';

  /**
   * @param {HTMLElement} el
   * @param {Keyframe[]} images
   * @param {KeyframeAnimationOptions} reglages
   */
  function jouer(el, images, reglages) {
    const a = el.animate(images, reglages);
    enCours.add(a);
    const fin = () => enCours.delete(a);
    a.addEventListener('finish', fin);
    a.addEventListener('cancel', fin);
    return a;
  }

  /** Mène à leur état final les animations en cours : la prochaine mesure part d'un layout vrai. */
  function terminerEnCours() {
    for (const a of Array.from(enCours)) a.finish();
    enCours.clear();
  }

  function annulerEnCours() {
    for (const a of Array.from(enCours)) a.cancel();
    enCours.clear();
  }

  /** Retire tout, sans animation : l'état « pas de frise ». */
  function effacer() {
    annulerEnCours();
    container.style.display = 'none';
    delete container.dataset.signature;
    container.replaceChildren();
    ligneEl.replaceChildren();
    noeuds.clear();
    fiches.clear();
    legendeEl = null;
    separateurEl = null;
    clesPrecedentes = [];
    actifPrecedent = null;
    roundPrecedent = null;
    affiche = false;
  }

  function retirerFrise() {
    if (fonduSortie || !affiche) return;
    if (!peutAnimer()) {
      effacer();
      return;
    }
    terminerEnCours();
    const a = container.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: DUREE_FONDU_BANDEAU,
      easing: 'linear',
      fill: 'forwards',
    });
    fonduSortie = a;
    const fin = () => {
      if (fonduSortie !== a) return;
      fonduSortie = null;
      a.cancel();
      effacer();
    };
    a.addEventListener('finish', fin);
    // Filet : un onglet masqué ne fait pas avancer la ligne de temps.
    setTimeout(fin, DUREE_FONDU_BANDEAU + 100);
  }

  /**
   * Pose (ou remet) le contenu d'un cartouche : classes, liseré, portrait. En place : le nœud reste.
   * @param {HTMLElement} carte
   * @param {Token|null} token
   */
  function remplirCartouche(carte, token) {
    const portrait = document.createElement('div');
    portrait.className = 'player-turn-portrait';
    carte.classList.toggle('player-turn-card-unknown', !token);
    if (!token) {
      delete carte.dataset.tokenId;
      carte.style.borderColor = '';
      portrait.textContent = '?';
      carte.replaceChildren(portrait);
      return;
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
    carte.replaceChildren(portrait);
  }

  /**
   * Met les enfants de `parent` dans l'ordre voulu en ne déplaçant que le nécessaire.
   * @param {HTMLElement} parent
   * @param {HTMLElement[]} voulus
   */
  function ranger(parent, voulus) {
    voulus.forEach((el, i) => {
      if (parent.children[i] !== el) parent.insertBefore(el, parent.children[i] ?? null);
    });
    while (parent.children.length > voulus.length) parent.lastElementChild?.remove();
  }

  /** @param {string} cle */
  const estInconnu = (cle) => cle.startsWith('?#');

  function update() {
    const frise = options.getFrise();
    if (!frise || frise.order.length === 0) {
      retirerFrise();
      premierAppel = false;
      return;
    }
    // Une frise qui revient pendant le fondu de sortie : on annule et on rebâtit.
    if (fonduSortie) {
      const a = fonduSortie;
      fonduSortie = null;
      a.cancel();
      effacer();
    }
    const tokens = options.getTokens();
    const parId = new Map(tokens.map((t) => [t.id, t]));
    const { order, activeIndex } = frise;
    const rang = activeIndex === null ? 0 : activeIndex;
    const round = frise.round ?? null;
    const tokenDe = (/** @type {string|null} */ id) => (id === null ? null : parId.get(id) ?? null);
    const ficheDe = (/** @type {Token|null} */ t) =>
      t
        ? { id: t.id, label: t.label, image: displayImageUrl(t).trim(), camp: t.camp ?? null, liseré: tokenRingColor(t) }
        : null;
    const legende = activeIndex === null ? null : (ficheDe(tokenDe(order[activeIndex]))?.label || '?');
    const haut = options.getTopInset?.() ?? 0;
    container.style.display = 'flex';
    container.style.top = `${haut}px`;
    const signature = JSON.stringify([order.map((id) => ficheDe(tokenDe(id))), activeIndex, round]);
    if (affiche && container.dataset.signature === signature) return;

    // Clés : `tokenId`, ou `?#rang` pour les inconnus (appariés par rang, jamais entre eux).
    let rangInconnu = 0;
    const vues = new Set();
    const cles = order.map((id) => {
      const t = tokenDe(id);
      let cle = t ? t.id : `?#${rangInconnu++}`;
      while (vues.has(cle)) cle += '~';
      vues.add(cle);
      return cle;
    });
    const jetons = order.map(tokenDe);

    // Garde « pas d'animation ».
    const premierAffichage = !affiche;
    const idNullSeul =
      !premierAffichage &&
      cles.length === clesPrecedentes.length &&
      activeIndex === actifPrecedent &&
      round === roundPrecedent &&
      cles.some((c, i) => c !== clesPrecedentes[i]) &&
      cles.every((c, i) => c === clesPrecedentes[i] || estInconnu(c) || estInconnu(clesPrecedentes[i]));
    const animer = peutAnimer() && !premierAffichage && noeuds.size > 0 && !idNullSeul;

    // Annulation : les animations en cours finissent avant toute mesure.
    terminerEnCours();

    /** @type {Map<string, number>} */
    const avant = new Map();
    if (animer) {
      for (const [cle, el] of noeuds) avant.set(cle, el.getBoundingClientRect().left);
      if (separateurEl) avant.set(CLE_SEPARATEUR, separateurEl.getBoundingClientRect().left);
    }

    // Sortants : retirés aussitôt (jamais comptés par un sélecteur), le trou se referme par FLIP.
    const voulues = new Set(cles);
    for (const [cle, el] of Array.from(noeuds)) {
      if (voulues.has(cle)) continue;
      el.remove();
      noeuds.delete(cle);
      fiches.delete(cle);
    }

    // L'actif en tête, puis les suivants, puis (après un séparateur) les rangs déjà passés.
    const indices = [...order.keys()];
    const affichage = [...indices.slice(rang), ...indices.slice(0, rang)];
    /** @type {HTMLElement[]} */
    const entrants = [];
    /** @type {HTMLElement[]} */
    const liste = [];
    for (const [pos, i] of affichage.entries()) {
      if (pos === order.length - rang && rang > 0) {
        separateurEl ??= Object.assign(document.createElement('div'), { className: 'player-turn-round' });
        separateurEl.textContent = frise.round !== undefined ? `Round ${frise.round + 1}` : '↻';
        liste.push(separateurEl);
      }
      const cle = cles[i];
      const ficheJson = JSON.stringify(ficheDe(jetons[i]));
      let el = noeuds.get(cle);
      if (!el) {
        el = document.createElement('div');
        el.className = 'player-turn-card';
        noeuds.set(cle, el);
        entrants.push(el);
        remplirCartouche(el, jetons[i]);
        fiches.set(cle, ficheJson);
      } else if (fiches.get(cle) !== ficheJson) {
        remplirCartouche(el, jetons[i]);
        fiches.set(cle, ficheJson);
      }
      el.classList.toggle('player-turn-card-active', activeIndex !== null && pos === 0);
      liste.push(el);
    }
    if (rang === 0) {
      separateurEl?.remove();
      separateurEl = null;
    }

    // Légende : nœud gardé, texte mis à jour, fondu 150 ms quand elle change.
    if (legende !== null) {
      const texte = `Tour de ${legende}`;
      if (!legendeEl) {
        legendeEl = Object.assign(document.createElement('div'), { className: 'player-turn-caption', textContent: texte });
      } else if (legendeEl.textContent !== texte) {
        legendeEl.textContent = texte;
        if (animer) jouer(legendeEl, [{ opacity: 0 }, { opacity: 1 }], { duration: DUREE_LEGENDE, easing: 'ease-out' });
      }
    } else {
      legendeEl?.remove();
      legendeEl = null;
    }

    ranger(ligneEl, liste);
    ranger(container, legendeEl ? [legendeEl, ligneEl] : [ligneEl]);

    if (animer) {
      // FLIP : translation horizontale seule ; la taille de l'actif saute net.
      /** @type {Array<[string, HTMLElement]>} */
      const gardes = [...noeuds.entries()];
      if (separateurEl) gardes.push([CLE_SEPARATEUR, separateurEl]);
      for (const [cle, el] of gardes) {
        const x0 = avant.get(cle);
        if (x0 === undefined) continue;
        const dx = x0 - el.getBoundingClientRect().left;
        if (Math.abs(dx) < 0.5) continue;
        jouer(el, [{ transform: `translate(${dx}px, 0)` }, { transform: 'none' }], {
          duration: DUREE_GLISSEMENT,
          easing: 'ease-out',
        });
      }
      for (const el of entrants) {
        jouer(
          el,
          [
            { opacity: 0, transform: 'scale(0.8)' },
            { opacity: getComputedStyle(el).opacity, transform: 'scale(1)' },
          ],
          { duration: DUREE_ENTREE, easing: 'ease-out' }
        );
      }
    }
    if (premierAffichage && !premierAppel && peutAnimer()) {
      jouer(container, [{ opacity: 0 }, { opacity: 1 }], { duration: DUREE_FONDU_BANDEAU, easing: 'linear' });
    }

    container.dataset.signature = signature;
    clesPrecedentes = cles;
    actifPrecedent = activeIndex;
    roundPrecedent = round;
    affiche = true;
    premierAppel = false;
  }

  update();

  return {
    update,
    destroy: () => {
      fonduSortie = null;
      effacer();
    },
  };
}
