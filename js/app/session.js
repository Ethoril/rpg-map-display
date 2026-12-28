// @ts-check

import { resolveFirebaseConfig } from './runtimeConfig.js';
import { mountNetworkDiagnostics } from '../ui/networkDiagnostics.js';
import { creerResolveurUrl, originesDesPacks } from '../core/accesPacks.js';
import { validateCatalogSources } from '../import/catalog.js';

/** @typedef {import('../transport/Transport.js').Transport} Transport */
/** @typedef {import('../core/accesPacks.js').ResolveurUrl} ResolveurUrl */
/** @typedef {import('../transport/FirebaseTransport.js').FirebaseTransport} FirebaseTransport */

/**
 * Alphabet des codes de session : 30 caractères, sans `0`, `1`, `I`, `L`, `O` ni `U`.
 *
 * L'exclusion n'est pas cosmétique. Le code voyage **oralement ou à la main** du bandeau MJ
 * vers le clavier de la tablette : `0`/`O` et `1`/`I`/`L` confondus produisent une session
 * différente, donc un plateau vide sans le moindre message d'erreur. `U` part avec eux pour
 * éviter les mots formés par hasard.
 */
const ALPHABET_SESSION = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const LONGUEUR_CODE = 5;

/**
 * Engendre un code de session court, lisible et saisissable sur une tablette.
 *
 * 30^5 ≈ 24 millions de combinaisons : la collision est sans objet à l'échelle d'une table
 * de jeu, et une collision ne coûterait de toute façon qu'un code à régénérer.
 *
 * @returns {string} 5 caractères de `ALPHABET_SESSION`
 */
export function createSessionCode() {
  const tailles = ALPHABET_SESSION.length;
  // 240 = 8 × 30 : rejeter au-delà supprime le biais de modulo, 256 n'étant pas
  // divisible par 30.
  const PLAFOND = Math.floor(256 / tailles) * tailles;
  let code = '';

  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    while (code.length < LONGUEUR_CODE) {
      const octets = new Uint8Array(LONGUEUR_CODE);
      crypto.getRandomValues(octets);
      for (const octet of octets) {
        if (code.length >= LONGUEUR_CODE) break;
        if (octet >= PLAFOND) continue;
        code += ALPHABET_SESSION[octet % tailles];
      }
    }
    return code;
  }

  for (let i = 0; i < LONGUEUR_CODE; i++) {
    code += ALPHABET_SESSION[Math.floor(Math.random() * tailles)];
  }
  return code;
}

/**
 * Normalise un identifiant de session **uniquement** s'il a la forme d'un code court.
 *
 * La casse est ainsi pardonnée à la saisie — `a7k2m` rejoint bien `A7K2M`. Mais tout ce qui
 * n'a pas exactement la forme d'un code passe **inchangé** : les sessions engendrées avant
 * ce changement sont des UUID, et les mettre en majuscules les ferait pointer vers un
 * document Firestore inexistant, donc vers un plateau vide.
 *
 * @param {string|null|undefined} brut
 * @returns {string} l'identifiant à utiliser, normalisé le cas échéant
 */
export function normalizeSessionId(brut) {
  if (!brut) return '';
  const candidat = brut.trim();
  if (candidat.length !== LONGUEUR_CODE) return candidat;
  const majuscules = candidat.toUpperCase();
  const conforme = [...majuscules].every((c) => ALPHABET_SESSION.includes(c));
  return conforme ? majuscules : candidat;
}

/**
 * Indicate clairement le mode réseau. Côté joueurs, le badge n'est visible que pour un état
 * cassé ou local ; côté MJ il reste discret et permanent.
 *
 * @param {'gm'|'players'} role
 * @param {string} [sessionId]
 * @returns {{element: HTMLElement, update: (status: 'local'|'auth'|'connecting'|'connected'|'warning'|'error'|'offline'|'reload', detail?: unknown) => void,
 *   notify: (message: string, durationMs?: number) => void,
 *   diagnostics: ReturnType<typeof mountNetworkDiagnostics>, bindTransport: (transport: Transport|null) => void, remove: () => void}}
 */
export function createNetworkStatus(role, sessionId = '') {
  const element = document.createElement('div');
  element.id = `network-status-${role}`;
  element.style.cssText =
    'position:fixed;z-index:900;left:8px;bottom:8px;padding:5px 8px;border-radius:4px;' +
    'font:12px system-ui,sans-serif;pointer-events:none;background:#222;color:#ddd';
  document.body.appendChild(element);
  const diagnostics = mountNetworkDiagnostics(role, sessionId);
  /** @type {Array<() => void>} */
  const unbind = [];
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let finAvis;
  /** Rend le badge à l'état réseau que l'avis passager recouvrait. */
  let restaurer = () => { element.style.display = 'none'; };

  return {
    element,
    diagnostics,
    /**
     * Avis passager (trajet annulé, aperçu non synchronisé) : il s'efface seul et rend le badge à
     * l'état réseau, qui n'a pas changé. Une coupure, une erreur ou une connexion requise passe avant.
     */
    notify(message, durationMs = 5000) {
      if (['offline', 'error', 'auth', 'reload'].includes(element.dataset.status ?? '')) return;
      clearTimeout(finAvis);
      element.textContent = message;
      element.style.background = '#775510';
      element.style.display = 'block';
      finAvis = setTimeout(() => restaurer(), durationMs);
    },
    update(status, detail) {
      // Connexion revenue après l'échéance : cette page reste en local jusqu'à son rechargement, quoi
      // qu'annonce ensuite la connexion. Si le navigateur ne recharge pas, le badge doit le dire (recette du 27/12/2026, E6).
      if (element.dataset.status === 'reload') return;
      // L'échéance de démarrage peut passer pendant que Google attend une connexion : ce n'est pas
      // le réseau qui manque, et « Reconnexion en cours » ferait attendre au lieu de cliquer.
      if (status === 'offline' && element.dataset.status === 'auth') return;
      if (status === 'error') diagnostics.capture(detail);
      clearTimeout(finAvis);
      const messages = {
        local: 'Mode local — Firebase non configuré',
        auth: 'Connexion Google requise',
        connecting: 'Connexion Firebase…',
        connected: 'Firebase connecté',
        warning: `Attention persistance — ${/** @type {any} */ (detail)?.message || detail || 'snapshot proche de la limite Firestore'}`,
        error: `Erreur réseau — ${/** @type {any} */ (detail)?.message || detail || 'inconnue'}`,
        // C4 (D-10) : la partie de ce poste s'affiche, mais rien ne part ni n'arrive.
        offline: 'Hors ligne — rien n’est partagé. Reconnexion en cours…',
        reload: 'Connexion revenue, mais rien n’est partagé : rechargez la page',
      };
      const sessionSuffix = role === 'gm' && sessionId ? ` · session ${sessionId}` : '';
      element.dataset.status = status;
      element.dataset.sessionId = sessionId;
      restaurer = () => {
        element.textContent = `${messages[status]}${sessionSuffix}`;
        element.style.background =
          status === 'error' || status === 'offline' || status === 'reload' ? '#8b1e1e' : status === 'warning' ? '#775510' : status === 'connected' ? '#174f2a' : '#3d3520';
        element.style.display =
          role === 'players' && status === 'connected' ? 'none' : 'block';
      };
      restaurer();
    },
    bindTransport(transport) {
      if (!transport) return;
      const onError = transport.onError?.((error) => this.update('error', error));
      if (onError) unbind.push(onError);
      const onConnectivity = transport.onConnectivity?.((connected) => {
        this.update(connected ? 'connected' : 'offline');
        if (connected) {
          diagnostics.recovered('rtdb', 'Connexion');
          void diagnostics.flush();
        } else {
          diagnostics.failed('rtdb', 'Connexion');
        }
      });
      if (onConnectivity) unbind.push(onConnectivity);
      if (role === 'players' && transport.saveTabletDiagnostics) {
        diagnostics.setSender((incidents) => transport.saveTabletDiagnostics?.(incidents) ?? Promise.resolve());
      }
      const watch = role === 'gm' ? transport.watchTabletDiagnostics?.(diagnostics.setTabletIncidents) : undefined;
      if (watch) unbind.push(watch);
    },
    remove() {
      clearTimeout(finAvis);
      for (const cleanup of unbind) cleanup();
      diagnostics.destroy();
      element.remove();
    },
  };
}

/**
 * @param {'gm'|'players'} role
 * @param {HTMLElement|null} host
 * @param {FirebaseTransport} transport
 */
async function requestGoogleSignIn(role, host, transport) {
  if (typeof document === 'undefined') {
    throw new Error('Authentification Google impossible hors navigateur');
  }

  const overlay = document.createElement('div');
  overlay.className = `firebase-login firebase-login-${role}`;
  overlay.setAttribute('role', 'status');

  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Se connecter avec Google';
  if (role === 'players') {
    overlay.style.cssText = 'position:fixed;inset:0;z-index:1000;display:grid;place-items:center;background:#000;color:#fff';
    button.style.cssText = 'padding:12px 18px;font:inherit;cursor:pointer';
  } else {
    // Vue MJ : une carte posée sur le plateau (`gm.css`), qui laisse préparer la partie sans se connecter.
    const title = document.createElement('strong');
    title.textContent = 'Connexion requise';
    const text = document.createElement('p');
    text.textContent = 'Tant que vous n’êtes pas connecté, rien n’est partagé avec les joueurs.';
    button.className = 'gm-btn--primary';
    overlay.append(title, text);
  }
  overlay.appendChild(button);
  (host || document.body).appendChild(overlay);

  try {
    await new Promise((resolve, reject) => {
      button.addEventListener(
        'click',
        () => {
          button.disabled = true;
          button.textContent = 'Connexion…';
          transport.signInWithGoogle().then(resolve, reject);
        },
        { once: true }
      );
    });
  } finally {
    overlay.remove();
  }
}

/**
 * Charge Firebase seulement après avoir établi qu'une configuration est disponible.
 *
 * Les pages MJ et joueurs gardent une import map vers le CDN pour le chemin Firebase, mais
 * l'importer statiquement ici faisait tout de même résoudre ses quatre modules dès le
 * démarrage local. Cette frontière laisse le mode local utilisable sans réseau, tout en
 * gardant `FirebaseTransport` comme unique propriétaire des imports `firebase/*`.
 *
 * @param {Record<string, any>} config
 * @returns {Promise<FirebaseTransport>}
 */
async function createFirebaseTransport(config) {
  const { FirebaseTransport } = await import('../transport/FirebaseTransport.js');
  return new FirebaseTransport(config);
}

/**
 * Écran de fin pour un MJ congédié par un autre poste.
 *
 * Il n'est pas décoratif. Une session MJ congédiée cesse de recevoir et de publier : sans
 * cet écran, l'appareil se contente de ne plus rien faire, ce qui se lit comme un plantage ou
 * comme un réseau tombé — et le MJ le rechargerait, donc reprendrait la main, donc annulerait
 * l'éviction qu'il vient de subir. Le message doit dire **qui a agi** et **quoi faire**.
 *
 * L'écran est bloquant à dessein : `inset:0` et un fond opaque couvrent la carte, parce que
 * la vue affichée derrière est désormais un état figé qui ne reçoit plus les mutations.
 *
 * @param {{ sessionId?: string, label?: string, onReconnect?: () => void }} [options]
 * @returns {{ element: HTMLElement, remove: () => void }|null}
 */
export function showEvictionOverlay(options = {}) {
  if (typeof document === 'undefined') return null;

  const existing = document.getElementById('gm-evicted');
  if (existing) return { element: existing, remove: () => existing.remove() };

  const overlay = document.createElement('div');
  overlay.id = 'gm-evicted';
  overlay.setAttribute('role', 'alertdialog');
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:1100;display:grid;place-items:center;text-align:center;' +
    'background:#12161c;color:#e7ebf2;font:15px/1.6 system-ui,sans-serif;padding:24px';

  const inner = document.createElement('div');
  inner.style.cssText = 'max-width:44ch;display:grid;gap:14px;justify-items:center';
  const title = document.createElement('strong');
  title.style.fontSize = '19px';
  title.textContent = 'Session MJ reprise ailleurs';

  const description = document.createElement('p');
  description.style.cssText = 'margin:0;color:#a8b3c4';
  description.textContent =
    'Un autre poste MJ a demandé la déconnexion des sessions concurrentes' +
    (options.label ? ` depuis « ${options.label} »` : '') +
    `. Cet écran ne reçoit plus la partie${options.sessionId ? ` ${options.sessionId}` : ''}` +
    ' et ne publie plus rien.';

  const advice = document.createElement('p');
  advice.style.cssText = 'margin:0;color:#8b97aa;font-size:13px';
  advice.textContent =
    "Reprendre la main ici déconnectera l'autre poste à son tour : à ne faire que si c'est bien celui-ci qui doit mener.";

  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'gm-evicted-reconnect';
  button.textContent = 'Reprendre la main sur cet écran';
  button.style.cssText =
    'padding:11px 16px;font:inherit;cursor:pointer;background:#2b3442;color:#e7ebf2;' +
    'border:1px solid #46536a;border-radius:6px';
  button.addEventListener('click', () => {
    overlay.remove();
    if (options.onReconnect) options.onReconnect();
    else window.location.reload();
  });

  inner.append(title, description, advice, button);
  overlay.appendChild(inner);
  document.body.appendChild(overlay);

  return { element: overlay, remove: () => overlay.remove() };
}

/**
 * Délai au-delà duquel une resynchro de réveil est abandonnée par l'appelant.
 *
 * ⛔ Une promesse d'écriture ou de lecture réseau ne se résout qu'à l'acquittement serveur et
 * ne rejette PAS hors connexion. Or la resynchro se déclenche au retour au premier plan,
 * exactement quand le réseau se rétablit à peine : sans borne, la page attendrait pour
 * toujours et ne réclamerait jamais la vision au MJ.
 */
export const RESYNC_DEADLINE_MS = 10_000;

/**
 * Échéance de la connexion au démarrage (audit du 22/09, C4 ; arbitrage D-10).
 *
 * ⛔ Hors ligne — le site en cache, le Wi-Fi coupé —, \`onDisconnect().remove()\` ne rejette jamais :
 * le SDK met l'opération en file et attend le réseau. La page restait figée sur « Connexion
 * Firebase… », plateau vide, pour toujours.
 */
export const CONNEXION_DEADLINE_MS = 10_000;

/**
 * Drapeau `sessionStorage` « ce MJ a modifié la partie hors ligne, la table ne l'a pas » (D-10 :
 * il fait autorité et POUSSE son état au prochain démarrage en ligne). Une clé par session de jeu.
 *
 * ⛔ Recette du 25/12/2026, A10 : levé dès la modification, baissé seulement après une sauvegarde
 * partagée. Posé au rechargement et consommé à la lecture, il se perdait quand le MJ quittait la
 * page ou redémarrait une seconde fois hors ligne : ses pions restaient absents chez les joueurs.
 *
 * @param {string} sessionId
 */
const cleNonPartage = (sessionId) => `rpg_reprise_hors_ligne_${sessionId}`;

/** @param {string} sessionId @returns {boolean} */
export function lireNonPartage(sessionId) {
  try {
    return sessionStorage.getItem(cleNonPartage(sessionId)) === 'pousser';
  } catch {
    return false; // Sans sessionStorage, le démarrage relit l'état partagé : le cas prudent.
  }
}

/** @param {string} sessionId @param {boolean} nonPartage */
export function noterNonPartage(sessionId, nonPartage) {
  try {
    if (nonPartage) sessionStorage.setItem(cleNonPartage(sessionId), 'pousser');
    else sessionStorage.removeItem(cleNonPartage(sessionId));
  } catch {
    // Voir `lireNonPartage`.
  }
}

const CLE_CONNEXION_TARDIVE = 'rpg_connexion_tardive';

/** Recharge la page parce que la connexion a abouti APRÈS l'échéance. */
export function rechargerApresConnexionTardive() {
  try {
    sessionStorage.setItem(CLE_CONNEXION_TARDIVE, '1');
  } catch {
    // Le démarrage suivant gardera l'échéance ordinaire.
  }
  location.reload();
}

/**
 * Échéance de ce démarrage, triplée juste après une connexion tardive : une liaison régulièrement
 * un peu plus lente que l'échéance rechargeait sinon la page sans fin, toujours « hors ligne »
 * (recette du 25/12/2026, A6).
 *
 * @param {number} [deadlineMs]
 * @returns {number}
 */
export function echeanceDeConnexion(deadlineMs = CONNEXION_DEADLINE_MS) {
  try {
    if (sessionStorage.getItem(CLE_CONNEXION_TARDIVE) === null) return deadlineMs;
    sessionStorage.removeItem(CLE_CONNEXION_TARDIVE);
    return deadlineMs * 3;
  } catch {
    return deadlineMs;
  }
}

/**
 * Résolveur d'URL d'une page, MJ ou joueurs (QUESTIONS-EN-ATTENTE I-6, lot L3).
 *
 * Les origines des packs viennent du registre du dépôt (`maps/catalog-sources.json`), lu à la
 * première URL `https:` ; un registre illisible n'en donne aucune, donc aucun jeton **pour cette
 * demande-là** : la suivante le relit. Le jeton vient
 * du transport **une fois la connexion établie** : une carte de pack demandée pendant la connexion
 * attend son jeton au lieu de partir sans. Transport absent ou sans `getAccessToken` (mode local,
 * tests) : pas de jeton, et le Worker refusera.
 *
 * @param {Promise<Transport|null>} transportPret
 * @param {{ sourcesUrl?: string, fetchImpl?: typeof fetch }} [options]
 * @returns {ResolveurUrl}
 */
export function creerResolveurDePage(transportPret, options = {}) {
  const sourcesUrl = options.sourcesUrl ?? 'maps/catalog-sources.json';
  /** @type {Promise<import('../import/catalog.js').CatalogSourcesValidation>|null} */
  let registre = null;
  // Un seul aller-retour pour les deux usages (origines des packs, pack de pions). Un échec n'est
  // jamais gardé : une coupure d'un instant priverait la page de jeton jusqu'au F5 (C1-5a).
  const lireRegistre = () => {
    if (registre) return registre;
    const lecture = (async () => {
      const reponse = await (options.fetchImpl ?? globalThis.fetch)(sourcesUrl, { cache: 'no-cache' });
      if (!reponse.ok) throw new Error(`Registre des packs illisible (${reponse.status})`);
      return validateCatalogSources(await reponse.json());
    })();
    registre = lecture;
    lecture.catch(() => {
      if (registre === lecture) registre = null;
    });
    return lecture;
  };
  return creerResolveurUrl({
    origines: async () => originesDesPacks((await lireRegistre()).packs),
    pions: async () => (await lireRegistre()).pions,
    jeton: async (frais) => {
      const transport = await transportPret;
      return transport?.getAccessToken ? transport.getAccessToken(frais) : null;
    },
  });
}

/**
 * Attend la connexion au plus \`deadlineMs\`. Distingue l'ÉCHÉANCE, où la tentative continue sa
 * route et peut encore aboutir, d'un ÉCHEC, qui ne réessaiera pas.
 *
 * @param {Promise<Transport|null>} tentative
 * @param {number} [deadlineMs]
 * @returns {Promise<{transport: Transport|null, delaiDepasse: boolean}>}
 */
export function attendreConnexion(tentative, deadlineMs = CONNEXION_DEADLINE_MS) {
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let minuterie;
  const echeance = new Promise((ok) => {
    minuterie = setTimeout(() => ok({ transport: null, delaiDepasse: true }), deadlineMs);
  });
  const issue = tentative.then(
    (transport) => ({ transport, delaiDepasse: false }),
    // Un SDK injoignable (A13) n'est pas un échec définitif : la page démarre hors ligne, comme
    // à l'échéance, et `connectSession` la rechargera au retour du CDN.
    (error) => ({ transport: null, delaiDepasse: /** @type {any} */ (error)?.connexionEnAttente === true })
  );
  return /** @type {Promise<{transport: Transport|null, delaiDepasse: boolean}>} */ (
    Promise.race([issue, echeance]).finally(() => clearTimeout(minuterie))
  );
}

/**
 * Course entre un travail réseau et une échéance. L'échec de l'échéance rejette ; le travail,
 * lui, continue sa vie — s'il aboutit plus tard, son effet reste bon, simplement en retard.
 *
 * @template T
 * @param {Promise<T>} travail
 * @param {string} libelle ce qui a dépassé l'échéance, pour le bandeau réseau
 * @param {number} [deadlineMs]
 * @returns {Promise<T>}
 */
export function withDeadline(travail, libelle, deadlineMs = RESYNC_DEADLINE_MS) {
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let minuterie;
  const echeance = /** @type {Promise<never>} */ (
    new Promise((_, reject) => {
      minuterie = setTimeout(
        () => reject(new Error(`${libelle} : pas de réponse du réseau après ${deadlineMs} ms`)),
        deadlineMs
      );
    })
  );
  return Promise.race([travail, echeance]).finally(() => clearTimeout(minuterie));
}

/**
 * Sauvegarde différée de l'instantané, **une seule écriture en vol à la fois** (audit du
 * 08/11, A15).
 *
 * Chaque mutation reprogramme l'écriture (délai glissant). Quand le délai échoit alors qu'une
 * écriture est encore en vol, on ne lance pas la suivante à côté : on note qu'il en faut une,
 * et elle part à la fin de la précédente, avec l'état **capturé à ce moment-là**.
 *
 * ⛔ Lancer les écritures sans attendre la précédente laissait une capture ancienne arriver
 * après une récente : la révision Firestore ordonne les transactions validées, pas les
 * mutations qui ont produit les captures. L'écran restait sur le dernier coup, le document
 * revenait au précédent.
 *
 * `capture` rend `null` pour renoncer à cette écriture (D-5 : la tablette se tait en présence
 * d'un MJ). La présence se lit donc au départ de l'écriture, pas à sa programmation.
 *
 * @param {{
 *   capture: () => object|null,
 *   save: (snapshot: object) => Promise<void>|void,
 *   onError: (error: unknown) => void,
 *   delayMs?: number,
 * }} options
 * @returns {{ schedule: () => void, stop: () => void }}
 */
export function createSnapshotSaver({ capture, save, onError, delayMs = 250 }) {
  /** @type {ReturnType<typeof setTimeout>|null} */
  let minuterie = null;
  /** @type {Promise<void>|null} */
  let enVol = null;
  let aRefaire = false;
  let arrete = false;

  const ecrire = () => {
    if (arrete) return;
    if (enVol) {
      aRefaire = true;
      return;
    }
    let instantane;
    try {
      instantane = capture();
    } catch (error) {
      onError(error);
      return;
    }
    if (instantane === null) return;
    const courant = Promise.resolve()
      .then(() => save(instantane))
      .catch(onError)
      .finally(() => {
        enVol = null;
        if (aRefaire) {
          aRefaire = false;
          ecrire();
        }
      });
    enVol = courant;
  };

  return {
    schedule() {
      if (arrete) return;
      if (minuterie !== null) clearTimeout(minuterie);
      minuterie = setTimeout(() => {
        minuterie = null;
        ecrire();
      }, delayMs);
    },
    // Un poste congédié ou une page fermée n'a plus autorité : plus rien ne part, pas même
    // l'écriture qui attendait la fin de celle en vol.
    stop() {
      arrete = true;
      aRefaire = false;
      if (minuterie !== null) clearTimeout(minuterie);
      minuterie = null;
    },
  };
}

/**
 * Réessai d'une reprise ÉCHOUÉE (audit du 22/09, C5), commun aux deux vues : un seul réessai en
 * attente à la fois, délai doublé à chaque échec, de 2 s à 30 s. `reset` ramène le délai à 2 s
 * après une reprise aboutie ; `stop` à la fermeture de la page : plus rien ne part.
 *
 * @param {() => void} run
 * @returns {{ schedule: () => void, reset: () => void, stop: () => void }}
 */
export function createResumeRetry(run) {
  /** @type {ReturnType<typeof setTimeout>|null} */
  let minuterie = null;
  let delai = 2000;
  let arrete = false;
  return {
    schedule() {
      if (arrete || minuterie !== null) return;
      minuterie = setTimeout(() => {
        minuterie = null;
        run();
      }, delai);
      delai = Math.min(30_000, delai * 2);
    },
    reset() {
      delai = 2000;
    },
    stop() {
      arrete = true;
      if (minuterie !== null) clearTimeout(minuterie);
      minuterie = null;
    },
  };
}

/**
 * Attend que le SDK Firebase redevienne joignable (A13) : une requête de sonde, sans cache, sur
 * l'adresse que l'import map donne à `firebase/app` — aucune URL écrite ici (test d'architecture
 * n°7). Retentée de 2 s à 30 s, et aussitôt au retour du réseau (`online`).
 *
 * @returns {Promise<void>}
 */
async function attendreSdkJoignable() {
  /** @type {string|null} */
  let adresse = null;
  try {
    adresse = /** @type {any} */ (import.meta).resolve?.('firebase/app') ?? null;
  } catch {
    adresse = null;
  }
  if (!adresse) {
    // Sans résolution par l'import map, le seul indice est le retour du réseau. ⛔ Jamais sur
    // minuterie : recharger une page dont le CDN reste muet la ferait boucler.
    await new Promise((ok) => globalThis.addEventListener?.('online', () => ok(undefined), { once: true }));
    return;
  }
  let delai = 2000;
  for (;;) {
    await new Promise((ok) => {
      const fin = () => {
        clearTimeout(minuterie);
        globalThis.removeEventListener?.('online', fin);
        ok(undefined);
      };
      const minuterie = setTimeout(fin, delai);
      globalThis.addEventListener?.('online', fin);
    });
    delai = Math.min(30_000, delai * 2);
    try {
      await fetch(adresse, { mode: 'no-cors', cache: 'no-store' });
      return;
    } catch {
      // Toujours injoignable : on attend le tour suivant.
    }
  }
}

/**
 * Construit et connecte le transport d'une page. Un transport injecté sert aux tests et au
 * mode LAN ; Firebase est utilisé sinon lorsque sa configuration publique est disponible.
 *
 * @param {{
 *   injectedTransport?: Transport|null,
 *   firebaseConfig?: Record<string, any>|null,
 *   sessionId: string,
 *   role: 'gm'|'players',
 *   loginHost?: HTMLElement|null,
 *   onStatus?: (status: 'local'|'auth'|'connecting'|'connected'|'error', detail?: unknown) => void,
 *   onSdkRetabli?: () => void
 * }} options
 * @returns {Promise<Transport|null>}
 */
export async function connectSession(options) {
  const {
    injectedTransport = null,
    firebaseConfig = null,
    sessionId,
    role,
    loginHost = null,
    onStatus = () => {},
    onSdkRetabli = () => location.reload(),
  } = options;

  if (injectedTransport) {
    onStatus('connecting');
    await injectedTransport.connect(sessionId, role);
    onStatus('connected');
    return injectedTransport;
  }

  const config = resolveFirebaseConfig(firebaseConfig);
  if (!config) {
    onStatus('local', new Error('Configuration Firebase absente'));
    return null;
  }

  /** @type {FirebaseTransport} */
  let transport;
  try {
    transport = await createFirebaseTransport(config);
  } catch (error) {
    // ⛔ Audit du 08/11, A13 : le SDK n'a pas pu être chargé (CDN injoignable). Ce n'est pas un
    // refus d'authentification, c'est une connexion EN ATTENTE : on le dit (« hors ligne »), et
    // la tentative ne se conclut pas — passé l'échéance, la page démarre en local comme pour
    // toute connexion lente (C4), mais sans attendre l'échéance : `attendreConnexion` lit
    // `connexionEnAttente`, et la page affiche « hors ligne » comme à l'échéance. ⚠ Chromium garde
    // l'échec d'un `import()` en cache : le retenter ne réussit jamais. On sonde donc le CDN, et
    // quand il répond, `onSdkRetabli` recharge la page, exactement comme une connexion tardive.
    void attendreSdkJoignable().then(onSdkRetabli);
    throw Object.assign(new Error('SDK Firebase injoignable : démarrage local, reprise au retour du réseau'), {
      connexionEnAttente: true,
      cause: error,
    });
  }
  transport.onError((error) => onStatus('error', error));

  try {
    const user = await transport.currentUser();
    if (!user) {
      onStatus('auth');
      await requestGoogleSignIn(role, loginHost, transport);
    }
    onStatus('connecting');
    await transport.connect(sessionId, role);
    onStatus('connected');
    return transport;
  } catch (error) {
    onStatus('error', error);
    throw error;
  }
}
