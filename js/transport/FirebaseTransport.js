// @ts-check
import { initializeApp, getApp, getApps } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  GoogleAuthProvider,
} from 'firebase/auth';
import {
  getDatabase,
  ref,
  push,
  set,
  query,
  orderByKey,
  startAfter,
  limitToLast,
  limitToFirst,
  endAt,
  get,
  onChildAdded,
  onValue,
  off,
  remove,
  runTransaction,
  update,
  onDisconnect,
  serverTimestamp,
} from 'firebase/database';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  deleteField,
  runTransaction as runFirestoreTransaction,
} from 'firebase/firestore';
import { identifiantAleatoire, isBoundedImageDataUrl, TOKEN_IMAGE_MAX_BYTES } from '../core/schema.js';
import { MOVE_PREVIEW_MAX_PATH_CELLS } from '../core/constants.js';

/** @typedef {import('../core/types.js').NetEvent} NetEvent */
/** @typedef {import('../core/types.js').SharedImage} SharedImage */
/** @typedef {import('../core/types.js').MovePreview} MovePreview */
/** @typedef {import('./Transport.js').Transport} Transport */

/** Les événements de jeu durable passent par le réducteur. Les gestes et effets se jouent en direct. */
const LIVE_ONLY_EVENTS = new Set(['ping', 'fx', 'vision.request', 'vision.update', 'fog.update', 'level.show', 'gm.evict']);
const EVENT_KEY = /^[-_A-Za-z0-9]{20}$/;

/** @param {unknown} key */
function snapshotCursor(key) {
  if (key === null || (typeof key === 'string' && EVENT_KEY.test(key))) return key;
  return undefined;
}

/** Champs sans lesquels rien ne peut fonctionner. `databaseURL` n'apparaît dans la console
 * Firebase qu'une fois la Realtime Database créée : son absence est l'oubli le plus fréquent. */
const CHAMPS_REQUIS = ['apiKey', 'authDomain', 'databaseURL', 'projectId', 'appId'];
const TRANSIENT_ASSET_URL = /^(?:data|blob):/i;
const PRESENCE_HEARTBEAT_MS = 30_000;
const MOVE_PREVIEW_ID_MAX_LENGTH = 128;

/** @param {unknown} value */
function isMovePreviewId(value) {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MOVE_PREVIEW_ID_MAX_LENGTH &&
    !/[\u0000-\u001f\u007f]/.test(value)
  );
}

/** @param {unknown} value */
function isRtdbKey(value) {
  return isMovePreviewId(value) && !/[\\/.$#[\]]/.test(/** @type {string} */ (value));
}

/** @param {unknown} value */
function isMovePreviewCell(value) {
  return Boolean(
    value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Number.isSafeInteger(/** @type {any} */ (value).a) &&
      Number.isSafeInteger(/** @type {any} */ (value).b) &&
      /** @type {any} */ (value).a >= 0 &&
      /** @type {any} */ (value).b >= 0
  );
}

/** @param {unknown} value @returns {value is MovePreview} */
export function isValidMovePreview(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const preview = /** @type {any} */ (value);
  return (
    isMovePreviewId(preview.planId) &&
    Number.isSafeInteger(preview.revision) &&
    preview.revision >= 0 &&
    isMovePreviewId(preview.levelId) &&
    isMovePreviewId(preview.tokenId) &&
    isMovePreviewCell(preview.start) &&
    Array.isArray(preview.path) &&
    preview.path.length > 0 &&
    preview.path.length <= MOVE_PREVIEW_MAX_PATH_CELLS &&
    preview.path.every(isMovePreviewCell) &&
    preview.path[0].a === preview.start.a &&
    preview.path[0].b === preview.start.b &&
    isMovePreviewCell(preview.destination) &&
    preview.path.at(-1).a === preview.destination.a &&
    preview.path.at(-1).b === preview.destination.b &&
    Number.isFinite(preview.remaining) &&
    preview.remaining >= 0
  );
}

/** @param {unknown} current @param {string} planId */
export function decideMovePreviewClear(current, planId) {
  // RTDB peut appeler la transaction avec son cache local vide avant de lire le serveur. Écrire
  // null dans ce cas force une lecture serveur ; abandonner ici pourrait laisser un aperçu distant.
  if (current === null || current === undefined) return null;
  if (typeof current !== 'object' || /** @type {any} */ (current).planId !== planId) return undefined;
  return null;
}

/**
 * Plafond applicatif volontairement inférieur à la limite Firestore. La marge absorbe les
 * champs ajoutés par une évolution du schéma et toute différence de comptage du SDK.
 */
export const FIRESTORE_SNAPSHOT_MAX_BYTES = 900 * 1024;

/** À partir de ce seuil, le MJ est prévenu avant que la sauvegarde devienne impossible. */
export const FIRESTORE_SNAPSHOT_WARNING_BYTES = 750 * 1024;

/**
 * Taille UTF-8 exacte du JSON qui sera remis au SDK, après les adaptations Firestore.
 *
 * Ce n'est pas une longueur JavaScript : les accents et les caractères non BMP comptent leurs
 * octets réels. Le calcul est conservé avec l'estimation de stockage afin que les mesures de
 * campagne soient reproductibles hors ligne.
 *
 * @param {unknown} value
 * @returns {number}
 */
export function encodedJsonByteLength(value) {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

/**
 * Évalue la taille Firestore documentée d'une valeur du modèle actuel. Les types rencontrés par
 * un snapshot sont JSON : null, booléen, nombre, chaîne, tableau et objet. On majore les objets
 * de 32 octets, comme les maps Firestore, et chaque nom de champ par sa taille UTF-8 + 1.
 *
 * Ce calcul ne prétend pas reproduire le protocole interne du SDK. La garde utilise le maximum
 * de cette valeur et du JSON encodé, puis applique 10 % + 2 Kio de marge.
 *
 * @param {unknown} value
 * @returns {number}
 */
function estimateFirestoreValueBytes(value) {
  if (value === null || value === undefined) return 1;
  if (typeof value === 'boolean') return 1;
  if (typeof value === 'number') return 8;
  if (typeof value === 'string') return new TextEncoder().encode(value).byteLength + 1;
  if (value instanceof Uint8Array) return value.byteLength + 1;
  if (value instanceof Date) return 8;
  if (Array.isArray(value)) {
    return value.reduce((total, entry) => total + estimateFirestoreValueBytes(entry), 1);
  }
  if (typeof value === 'object') {
    return (
      32 +
      Object.entries(/** @type {Record<string, unknown>} */ (value)).reduce(
        (total, [name, entry]) =>
          total + new TextEncoder().encode(name).byteLength + 1 + estimateFirestoreValueBytes(entry),
        0
      )
    );
  }
  throw new Error(`Type non persistable dans le snapshot Firestore : ${typeof value}`);
}

/**
 * Taille documentée du document `campaigns/{sessionId}` : nom du document, champs et 32 octets.
 *
 * @param {object} document
 * @param {string} sessionId chemin ou identifiant réel du document
 */
function estimateFirestoreDocumentBytes(document, sessionId) {
  /** @param {string} text */
  const stringBytes = (text) => new TextEncoder().encode(text).byteLength + 1;
  const documentNameBytes = sessionId.split('/').filter(Boolean).reduce((total, segment) => total + stringBytes(segment), 16);
  const fieldsBytes = Object.entries(document).reduce(
    (total, [name, value]) => total + stringBytes(name) + estimateFirestoreValueBytes(value),
    0
  );
  return documentNameBytes + fieldsBytes + 32;
}

/** @param {number} bytes */
function formatKib(bytes) {
  return `${(bytes / 1024).toFixed(1)} Kio`;
}

/**
 * Mesure le document exactement tel qu'il sera donné à `setDoc`, puis fournit une estimation
 * prudente de sa taille persistée. À appeler sur le snapshot source : les murs sont encodés ici.
 *
 * @param {object} snapshot
 * @param {string} [sessionId] identifiant réel du document, pour compter son nom.
 * @returns {{documentFirestore: object, encodedJsonBytes: number, firestoreEstimatedBytes: number, conservativeBytes: number, severity: 'ok'|'warning'|'error', message: string}}
 */
export function measureFirestoreSnapshot(snapshot, sessionId = 'measure') {
  const documentFirestore = encodeSnapshotForFirestore(snapshot);
  assertNoNestedArrays(documentFirestore, 'snapshot');
  const encodedJsonBytes = encodedJsonByteLength(documentFirestore);
  const firestoreEstimatedBytes = estimateFirestoreDocumentBytes(documentFirestore, sessionId);
  const conservativeBytes = Math.ceil(Math.max(encodedJsonBytes, firestoreEstimatedBytes) * 1.1) + 2048;
  const severity =
    conservativeBytes > FIRESTORE_SNAPSHOT_MAX_BYTES
      ? 'error'
      : conservativeBytes >= FIRESTORE_SNAPSHOT_WARNING_BYTES
        ? 'warning'
        : 'ok';
  const message =
    severity === 'error'
      ? `Snapshot Firestore refusé avant écriture : ${formatKib(conservativeBytes)} estimés ` +
        `(JSON encodé ${formatKib(encodedJsonBytes)}), plafond applicatif ${formatKib(FIRESTORE_SNAPSHOT_MAX_BYTES)}. ` +
        'Réduis les images embarquées/fog ou migre la campagne vers le schéma v3 multi-étages.'
      : severity === 'warning'
        ? `Snapshot Firestore proche du plafond : ${formatKib(conservativeBytes)} estimés ` +
          `(JSON encodé ${formatKib(encodedJsonBytes)}) sur ${formatKib(FIRESTORE_SNAPSHOT_MAX_BYTES)}. ` +
          'Prépare une migration v3 avant d’ajouter un étage ou des images embarquées.'
        : `Snapshot Firestore : ${formatKib(conservativeBytes)} estimés ` +
          `(JSON encodé ${formatKib(encodedJsonBytes)}).`;
  return {
    documentFirestore,
    encodedJsonBytes,
    firestoreEstimatedBytes,
    conservativeBytes,
    severity,
    message,
  };
}

/**
 * Pré-vol générique d'un document v3 déjà adapté à Firestore.
 *
 * @param {object} documentFirestore
 * @param {string} documentPath
 * @returns {{encodedJsonBytes: number, firestoreEstimatedBytes: number, conservativeBytes: number, severity: 'ok'|'warning'|'error', message: string}}
 */
export function measureFirestoreDocument(documentFirestore, documentPath) {
  assertNoNestedArrays(documentFirestore, documentPath);
  const encodedJsonBytes = encodedJsonByteLength(documentFirestore);
  const firestoreEstimatedBytes = estimateFirestoreDocumentBytes(documentFirestore, documentPath);
  const conservativeBytes = Math.ceil(Math.max(encodedJsonBytes, firestoreEstimatedBytes) * 1.1) + 2048;
  const severity = conservativeBytes > FIRESTORE_SNAPSHOT_MAX_BYTES
    ? 'error'
    : conservativeBytes >= FIRESTORE_SNAPSHOT_WARNING_BYTES ? 'warning' : 'ok';
  return {
    encodedJsonBytes,
    firestoreEstimatedBytes,
    conservativeBytes,
    severity,
    message: severity === 'error'
      ? `Document Firestore v3 refusé avant écriture : ${documentPath} atteint ${formatKib(conservativeBytes)} (plafond ${formatKib(FIRESTORE_SNAPSHOT_MAX_BYTES)}).`
      : severity === 'warning'
        ? `Document Firestore v3 proche du plafond : ${documentPath} atteint ${formatKib(conservativeBytes)}.`
        : `Document Firestore v3 : ${documentPath}, ${formatKib(conservativeBytes)}.`,
  };
}
// La r\u00e9tention ne repose pas sur ces d\u00e9lais pour d\u00e9cider qu'un \u00e9v\u00e9nement est
// supprimable : les curseurs des clients sont cette preuve. Ils bornent seulement le
// travail d'entretien d'un navigateur bavard.
export const EVENT_RETENTION_BATCH_SIZE = 32;
export const EVENT_RETENTION_PUBLISH_INTERVAL = 32;
export const EVENT_RETENTION_MIN_INTERVAL_MS = 30_000;
export const EVENT_RETENTION_CLIENT_STALE_AFTER_MS = 120_000;
export const SESSION_INSPECTION_MAX = 20;

/**
 * Seuil à partir duquel un client soupçonne SON PROPRE bail d'être périmé. Volontairement
 * la moitié du seuil serveur, et jamais l'égal.
 *
 * ⛔ Ne PAS réaligner sur `EVENT_RETENTION_CLIENT_STALE_AFTER_MS`. Le purgeur compare
 * l'horodatage SERVEUR du bail ; le client, lui, ne peut dater que la confirmation qu'il
 * reçoit, donc strictement plus tard que l'écriture côté serveur. À seuils égaux il se
 * croit encore frais alors que le purgeur l'a déjà sorti de la barrière : c'est le trou de
 * la séance du 16 août 2026. L'asymétrie est le bon sens des coûts : un faux positif coûte
 * une lecture d'instantané, un faux négatif coûte une séance désynchronisée.
 *
 * Un seuil plus bas ne réintroduit PAS la régression que le test négatif interdit (relire un
 * instantané écrit 250 ms après la mutation, donc en retard sur l'état local) : un client
 * dont le bail a 60 s n'a rien appliqué depuis 60 s — il était gelé. L'instantané ne peut
 * donc pas être en retard sur son état, il ne peut qu'être en avance.
 */
export const RETENTION_LEASE_SUSPECT_AFTER_MS = EVENT_RETENTION_CLIENT_STALE_AFTER_MS / 2;

/**
 * Le bail de rétention est-il assez vieux pour que des événements aient pu être purgés sans
 * que ce client les lise ? Fonction pure, donc testable sans navigateur ni Firebase.
 *
 * `lastWriteAt` à 0 signifie « jamais confirmé par le serveur » : c'est vieux, pas frais. Une
 * date dans le futur (horloge locale reculée) reste conservatrice et ne périme rien.
 *
 * @param {number} lastWriteAt horloge LOCALE de la dernière écriture de curseur CONFIRMÉE
 * @param {number} now
 * @param {number} [suspectAfterMs]
 * @returns {boolean}
 */
export function isRetentionLeaseStale(lastWriteAt, now, suspectAfterMs = RETENTION_LEASE_SUSPECT_AFTER_MS) {
  return now - lastWriteAt > suspectAfterMs;
}

/**
 * Retourne le dernier curseur dont tous les clients encore actifs ont accus\u00e9 r\u00e9ception.
 * Une trace malform\u00e9e, sans curseur, ou dont l'horodatage serveur n'est pas exploitable
 * bloque le nettoyage : une incertitude ne doit jamais devenir une suppression.
 *
 * `serverNow` est obtenu via `.info/serverTimeOffset`, donc n'est pas une comparaison
 * entre deux horloges clientes.
 *
 * @param {Record<string, any>|null|undefined} clients
 * @param {number|null} serverNow
 * @param {Record<string, any>|null|undefined} [presences]
 * @returns {{ frontier: string|null, activeClientIds: string[], blocked: boolean }}
 */
export function getAcknowledgedEventFrontier(clients, serverNow, presences = {}) {
  if (typeof serverNow !== 'number' || !Number.isFinite(serverNow)) {
    return { frontier: null, activeClientIds: [], blocked: true };
  }
  /** @type {string[]} */
  const cursors = [];
  /** @type {string[]} */
  const activeClientIds = [];
  for (const [clientId, raw] of Object.entries(clients || {})) {
    if (!raw || typeof raw !== 'object' || typeof raw.at !== 'number') {
      return { frontier: null, activeClientIds, blocked: true };
    }
    const age = serverNow - raw.at;
    // Une date dans le futur est conservatrice : elle ne rend jamais le client p\u00e9rim\u00e9.
    if (age <= EVENT_RETENTION_CLIENT_STALE_AFTER_MS) {
      activeClientIds.push(clientId);
      // Une connexion annonce d'abord `joining`, avant même de lire le dernier événement.
      // Cette barrière ferme la course « lecture du repère → branchement de l'écoute ».
      if (raw.state === 'joining') {
        return { frontier: null, activeClientIds, blocked: true };
      }
      if (typeof raw.eventCursor !== 'string' || raw.eventCursor.length === 0) {
        return { frontier: null, activeClientIds, blocked: true };
      }
      cursors.push(raw.eventCursor);
    }
  }
  // Les versions ant\u00e9rieures publient d\u00e9j\u00e0 `presence` mais ignorent le protocole de
  // curseur. Tant qu'une de ces pr\u00e9sences est active, son absence de trace est une raison de
  // ne rien supprimer, jamais une permission de supposer qu'elle a tout re\u00e7u.
  for (const [clientId, raw] of Object.entries(presences || {})) {
    if (!raw || typeof raw !== 'object' || typeof raw.at !== 'number') {
      return { frontier: null, activeClientIds, blocked: true };
    }
    if (serverNow - raw.at <= EVENT_RETENTION_CLIENT_STALE_AFTER_MS) {
      const lease = clients?.[clientId];
      if (
        !lease ||
        typeof lease !== 'object' ||
        lease.state === 'joining' ||
        typeof lease.eventCursor !== 'string' ||
        lease.eventCursor.length === 0 ||
        typeof lease.at !== 'number' ||
        serverNow - lease.at > EVENT_RETENTION_CLIENT_STALE_AFTER_MS
      ) {
        return { frontier: null, activeClientIds, blocked: true };
      }
    }
  }
  if (cursors.length === 0) return { frontier: null, activeClientIds, blocked: false };
  cursors.sort();
  return { frontier: cursors[0], activeClientIds, blocked: false };
}

/**
 * Valide une liste explicitement fournie : le client Web ne tente jamais de lire le parent
 * global `/session`, qui demanderait une r\u00e8gle d'administration distincte.
 *
 * @param {unknown} sessionIds
 * @returns {string[]}
 */
export function normalizeExplicitSessionIds(sessionIds) {
  if (!Array.isArray(sessionIds) || sessionIds.length === 0) {
    throw new Error('Fournir au moins un identifiant de session explicite');
  }
  if (sessionIds.length > SESSION_INSPECTION_MAX) {
    throw new Error(`Inspection limit\u00e9e \u00e0 ${SESSION_INSPECTION_MAX} sessions explicites`);
  }
  const ids = sessionIds.map((id) => {
    if (typeof id !== 'string' || id.trim() === '') {
      throw new Error('Identifiant de session invalide');
    }
    return id;
  });
  if (new Set(ids).size !== ids.length) {
    throw new Error('Les identifiants de session doivent \u00eatre distincts');
  }
  return ids;
}

/**
 * Refuse récursivement les URL qui ne peuvent survivre ni à un rechargement ni à un
 * autre navigateur, et les images embarquées non bornées.
 *
 * Cette garde teste la propriété qui compte, pas le schéma d'URL. Un `blob:` est lié
 * au document qui l'a créé : il ne survit à rien, il est refusé sans condition. Un
 * `data:` porte ses octets avec lui, donc il survit — son danger est sa **taille**,
 * puisque `saveSnapshot` écrit toute la campagne dans un unique document Firestore de
 * 1 MiB. Une image embarquée bornée passe donc, une image non bornée est refusée.
 *
 * Le champ auquel une image embarquée est permise n'est **pas** décidé ici : c'est
 * `validateCampaign` qui le sait, et le store valide la campagne avant chaque mutation
 * et chaque sauvegarde. Un fond d'étage en `data:` est refusé là, avant d'atteindre le
 * réseau.
 *
 * @param {unknown} value
 * @param {string} [context]
 */
export function assertNoTransientAssetUrls(value, context = 'payload') {
  /** @type {WeakSet<object>} */
  const visited = new WeakSet();

  /**
   * @param {unknown} current
   * @param {string} path
   */
  function visit(current, path) {
    if (typeof current === 'string') {
      if (TRANSIENT_ASSET_URL.test(current) && !isBoundedImageDataUrl(current)) {
        const scheme = current.slice(0, current.indexOf(':') + 1);
        let motif;
        if (!/^data:/i.test(current)) {
          motif = `URL transitoire interdite (${scheme})`;
        } else if (current.length > TOKEN_IMAGE_MAX_BYTES) {
          motif =
            `image embarquée non bornée (${current.length} octets pour un plafond de ` +
            `${TOKEN_IMAGE_MAX_BYTES})`;
        } else {
          motif =
            'image embarquée non bornée : seuls png, jpeg, webp et gif en base64 sont acceptés';
        }
        throw new Error(`${context} contient une ${motif} au chemin ${path}`);
      }
      return;
    }
    if (!current || typeof current !== 'object') return;
    if (visited.has(current)) return;
    visited.add(current);

    if (Array.isArray(current)) {
      current.forEach((entry, index) => visit(entry, `${path}[${index}]`));
      return;
    }
    for (const [key, entry] of Object.entries(current)) {
      visit(entry, `${path}[${JSON.stringify(key)}]`);
    }
  }

  visit(value, '$');
}

/**
 * Refuse récursivement un tableau directement contenu dans un tableau : Firestore ne sait
 * pas les stocker (« Nested arrays are not supported »).
 *
 * Le SDK, lui, ne nomme que le document fautif — pas le champ. Sur un document de campagne
 * qui compte des étages, des pions et des gabarits, cela laisse chercher l'aiguille dans
 * tout le modèle. Cette garde nomme le chemin, et se déclenche avant l'appel réseau.
 *
 * @param {unknown} value
 * @param {string} [context]
 */
export function assertNoNestedArrays(value, context = 'document') {
  /** @type {WeakSet<object>} */
  const visited = new WeakSet();

  /**
   * @param {unknown} current
   * @param {string} path
   * @param {boolean} insideArray vrai si `current` est un élément direct d'un tableau
   */
  function visit(current, path, insideArray) {
    if (!current || typeof current !== 'object') return;
    if (Array.isArray(current) && insideArray) {
      throw new Error(
        `${context} contient un tableau imbriqué au chemin ${path} : Firestore le refuse. ` +
          'Enrober chaque élément dans un objet avant la persistance.'
      );
    }
    if (visited.has(current)) return;
    visited.add(current);

    if (Array.isArray(current)) {
      current.forEach((entry, index) => visit(entry, `${path}[${index}]`, true));
      return;
    }
    for (const [key, entry] of Object.entries(current)) {
      visit(entry, `${path}[${JSON.stringify(key)}]`, false);
    }
  }

  visit(value, '$', false);
}

/**
 * Transpose les polylignes de murs entre la forme du modèle et la forme Firestore.
 *
 * `Level.walls` est un `CellPoint[][]` — un mur *est* une polyligne, et une carte en compte
 * des dizaines : la forme est juste, et le modèle la garde. Mais c'est exactement le
 * tableau de tableaux que Firestore rejette. Les deux exigences se concilient par un
 * enrobage, `{ points: CellPoint[] }`, appliqué **au seul franchissement de la frontière
 * Firestore** — même discipline que `terrainCost`, persisté en `Record` et manipulé en
 * `Map` (CONVENTIONS §1).
 *
 * Le modèle en mémoire, le repli LocalStorage (JSON accepte l'imbrication) et les
 * événements temps réel conservent donc la forme native.
 *
 * @param {unknown} walls
 * @returns {unknown}
 */
function encodeWalls(walls) {
  if (!Array.isArray(walls)) return walls;
  return walls.map((polyline) => (Array.isArray(polyline) ? { points: polyline } : polyline));
}

/**
 * Inverse de `encodeWalls`. Tolère la forme native : un document écrit avant l'enrobage,
 * comme le repli LocalStorage, reste lisible sans migration.
 *
 * @param {unknown} walls
 * @returns {unknown}
 */
function decodeWalls(walls) {
  if (!Array.isArray(walls)) return walls;
  return walls.map((polyline) => {
    if (Array.isArray(polyline)) return polyline;
    const points = /** @type {any} */ (polyline)?.points;
    return Array.isArray(points) ? points : polyline;
  });
}

/**
 * Applique une conversion de murs à tous les étages, sur une copie.
 *
 * Muter l'entrée corromprait le store : `createSnapshotPayload()` remet les objets vivants
 * de l'état, pas des copies. Les deux formes d'instantané acceptées par
 * `store.restoreFromSnapshot` sont reconnues : document de campagne nu, ou enveloppe
 * `{ campaign, activeLevelId, … }`.
 *
 * @param {any} data
 * @param {(walls: unknown) => unknown} convert
 * @returns {any} copie convertie
 */
function mapLevelWalls(data, convert) {
  if (!data || typeof data !== 'object') return data;

  /**
   * @param {any} campaign
   * @returns {any}
   */
  function convertCampaign(campaign) {
    if (!campaign || !Array.isArray(campaign.levels)) return campaign;
    return {
      ...campaign,
      levels: campaign.levels.map((/** @type {any} */ level) =>
        level && typeof level === 'object' && 'walls' in level
          ? { ...level, walls: convert(level.walls) }
          : level
      ),
    };
  }

  if (Array.isArray(data.levels)) return convertCampaign(data);
  if (data.campaign && Array.isArray(data.campaign.levels)) {
    return { ...data, campaign: convertCampaign(data.campaign) };
  }
  return data;
}

/**
 * Instantané prêt pour Firestore : murs enrobés, reste inchangé.
 *
 * @param {any} snapshot
 * @returns {any}
 */
export function encodeSnapshotForFirestore(snapshot) {
  return mapLevelWalls(snapshot, encodeWalls);
}

/**
 * Instantané relu depuis Firestore, ramené à la forme du modèle.
 *
 * @param {any} data
 * @returns {any}
 */
export function decodeSnapshotFromFirestore(data) {
  return mapLevelWalls(data, decodeWalls);
}

/**
 * Encode un événement pour l'écriture RTDB. `type`, `at`, `by`, `eventId` et `clientId`
 * restent des champs réels au premier niveau — la rétention, l'acquittement et
 * `isOwnEvent` les lisent directement dans `snapshot.val()` — et seul `payload` devient une
 * chaîne JSON.
 *
 * Realtime Database ne stocke ni `null`, ni tableau vide, ni objet vide : la clé DISPARAÎT
 * purement et simplement de ce qui est écrit. Un `payload` amputé de ses champs vides fait
 * échouer `assertValidCampaign` chez l'abonné, ou lui fait rendre un instantané invalide. Un
 * `payload` sérialisé en chaîne traverse cette frontière intact.
 *
 * @param {NetEvent & { eventId?: string, clientId?: string|null }} event
 * @returns {{ type: string, at: number, by: string, eventId: string|undefined, clientId: string|null|undefined, payload: string }}
 */
export function encodeEventForRtdb(event) {
  return {
    type: event.type,
    at: event.at,
    by: event.by,
    eventId: event.eventId,
    clientId: event.clientId,
    payload: JSON.stringify(event.payload ?? {}),
  };
}

/**
 * Inverse de `encodeEventForRtdb`, tolérant : `payload` chaîne → `JSON.parse` ; `payload`
 * objet (ancienne forme, écrite avant ce correctif) → conservé tel quel ; `payload` absent →
 * `{}`. Un JSON illisible rend `null`, pour que l'appelant traite l'entrée comme invalide —
 * exactement comme il le fait déjà aujourd'hui pour une ancienne entrée sans `type`.
 *
 * @param {unknown} raw
 * @returns {(NetEvent & { eventId?: string, clientId?: string|null })|null}
 */
export function decodeEventFromRtdb(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const entry = /** @type {any} */ (raw);
  let payload = entry.payload;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch {
      return null;
    }
  } else if (payload === undefined) {
    payload = {};
  }
  return { ...entry, payload };
}

export const FIRESTORE_V3_SCHEMA_VERSION = 3;
export const FIRESTORE_BATCH_MAX_OPERATIONS = 500;

/**
 * Révision monotone du parent v3. Une transaction Firestore rejoue son callback après une
 * écriture concurrente : dériver le numéro du parent relu rend donc chaque commit observable
 * et évite les collisions de `Date.now()`.
 *
 * @param {any} parent
 * @returns {number}
 */
export function nextFirestoreV3Revision(parent) {
  if (!parent || parent.schemaVersion !== FIRESTORE_V3_SCHEMA_VERSION) return 1;
  if (!Number.isSafeInteger(parent.revision) || parent.revision < 0) {
    throw new Error('Parent Firestore v3 corrompu : révision entière requise');
  }
  if (parent.revision >= Number.MAX_SAFE_INTEGER) {
    throw new Error('Parent Firestore v3 : révision maximale atteinte');
  }
  return parent.revision + 1;
}

/**
 * Découpe un instantané applicatif en documents Firestore v3. Cette fonction pure est la
 * frontière de schéma : le parent léger ne contient jamais `levels` ni `tokens`.
 *
 * @param {any} snapshot
 * @param {string} sessionId
 * @param {number} [revision]
 * @returns {{parent: any, levels: Array<{id: string, data: any}>, tokens: Array<{id: string, data: any}>, state: any, diagnostics: Array<{path: string, severity: string, conservativeBytes: number}>}}
 */
export function splitSnapshotForFirestoreV3(snapshot, sessionId, revision = Date.now()) {
  if (!snapshot || typeof snapshot !== 'object' || !snapshot.campaign || typeof snapshot.campaign !== 'object') {
    throw new Error('Snapshot v3 invalide : campaign requis');
  }
  assertNoTransientAssetUrls(snapshot, 'snapshot');
  /** @type {any} */
  const campaign = snapshot.campaign;
  if (!Array.isArray(campaign.levels) || !Array.isArray(campaign.tokens)) {
    throw new Error('Snapshot v3 invalide : levels et tokens requis');
  }
  const levelIds = campaign.levels.map((/** @type {any} */ level) => level?.id);
  const tokenIds = campaign.tokens.map((/** @type {any} */ token) => token?.id);
  if (levelIds.some((/** @type {any} */ id) => typeof id !== 'string' || !id) || new Set(levelIds).size !== levelIds.length) {
    throw new Error('Snapshot v3 invalide : identifiants d’étage uniques requis');
  }
  if (tokenIds.some((/** @type {any} */ id) => typeof id !== 'string' || !id) || new Set(tokenIds).size !== tokenIds.length) {
    throw new Error('Snapshot v3 invalide : identifiants de pion uniques requis');
  }

  const parent = {
    schemaVersion: FIRESTORE_V3_SCHEMA_VERSION,
    revision,
    campaignId: campaign.campaignId,
    name: campaign.name,
    links: campaign.links ?? [],
    settings: campaign.settings ?? {},
    levelIds,
    tokenIds,
    activeLevelId: snapshot.activeLevelId ?? null,
    selectedTokenId: snapshot.selectedTokenId ?? null,
    ...(snapshotCursor(snapshot.eventCursor) !== undefined ? { eventCursor: snapshot.eventCursor } : {}),
  };
  const levels = campaign.levels.map((/** @type {any} */ level) => ({
    id: level.id,
    data: { revision, level: encodeSnapshotForFirestore({ levels: [level] }).levels[0] },
  }));
  const tokens = campaign.tokens.map((/** @type {any} */ { move: _animation, ...token }) => ({ id: token.id, data: { revision, token } }));
  const state = {
    revision,
    templates: campaign.templates ?? [],
    // H-1 : la réserve et la mémoire des cases vivent dans `state`, comme les gabarits — le
    // parent reste léger. Un pion de réserve est un pion : il perd son `move` transitoire ici,
    // exactement comme ceux du plateau, pour ne pas ressusciter en mouvement à la relecture.
    reserve: (campaign.reserve ?? []).map((/** @type {any} */ { move: _animation, ...token }) => token),
    removedLinkedPlaces: campaign.removedLinkedPlaces ?? [],
    // G-8 : les traits du MJ vivent dans `state`, comme les gabarits — le parent reste léger. Ils
    // sont bornés (`DRAWING_MAX_POINTS` × `DRAWINGS_MAX_PER_LEVEL`) pour tenir sous 1 MiB.
    drawings: campaign.drawings ?? [],
  };

  const documents = [
    { path: `campaigns/${sessionId}`, data: parent },
    ...levels.map((/** @type {any} */ entry) => ({ path: `campaigns/${sessionId}/levels/${entry.id}`, data: entry.data })),
    ...tokens.map((/** @type {any} */ entry) => ({ path: `campaigns/${sessionId}/tokens/${entry.id}`, data: entry.data })),
    { path: `campaigns/${sessionId}/state/current`, data: state },
  ];
  if (documents.length > FIRESTORE_BATCH_MAX_OPERATIONS) {
    throw new Error(`Snapshot v3 trop fragmenté : ${documents.length} opérations dépassent la limite de lot ${FIRESTORE_BATCH_MAX_OPERATIONS}.`);
  }
  const diagnostics = documents.map((/** @type {{path: string, data: object}} */ { path, data }) => {
    const measure = measureFirestoreDocument(data, path);
    if (measure.severity === 'error') throw new Error(measure.message);
    return { path, severity: measure.severity, conservativeBytes: measure.conservativeBytes };
  });
  return { parent, levels, tokens, state, diagnostics };
}

/**
 * Construit le parent de transition v2 → v3. Le gros champ `campaign` est volontairement
 * conservé jusqu'à ce que la révision v3 soit relue avec succès : une coupure entre le batch
 * et cette vérification laisse alors deux représentations lisibles, jamais une campagne perdue.
 *
 * @param {any} legacyV2 document v2 déjà encodé pour Firestore
 * @param {any} v3Parent métadonnées v3 autoritatives
 */
export function createFirestoreV3TransitionParent(legacyV2, v3Parent) {
  if (!legacyV2 || typeof legacyV2 !== 'object' || !v3Parent || typeof v3Parent !== 'object') {
    throw new Error('Parent de transition v3 invalide');
  }
  return {
    ...legacyV2,
    ...v3Parent,
    migration: {
      legacyV2CleanupPending: true,
      revision: v3Parent.revision,
    },
  };
}

/**
 * Empreinte 53 bits d'une chaîne (cyrb53) — déterministe, sans dépendance. Sert seulement à
 * savoir si un document a changé : une collision coûterait une écriture manquée, d'où 53 bits.
 *
 * @param {string} texte
 * @returns {string}
 */
function empreinte(texte) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < texte.length; i++) {
    const c = texte.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * Décide quels documents d'étage et de pion réécrire — audit du 22/09, C7 ; amendement de
 * l'ADR-012 du 23/09/2026 (D-10).
 *
 * ⛔ Chaque sauvegarde réécrivait TOUS les documents : 2 + un par étage + un par pion. Avec
 * 8 étages et 30 pions, un déplacement coûtait environ 40 écritures, et le forfait gratuit en
 * autorise 20 000 par jour. Désormais le parent retient, pour chaque document, l'empreinte de son
 * contenu et la RÉVISION à laquelle il a été écrit. Un document inchangé n'est pas réécrit et garde
 * sa révision ; le lecteur vérifie chaque document contre la sienne. La garde d'incohérence de
 * l'ADR-012 est intacte : un document d'une autre révision que celle annoncée est toujours refusé.
 *
 * Un parent précédent sans ces tables (sauvegarde d'avant le 23/09) fait tout réécrire une fois.
 *
 * @param {any} existingParent Parent actuellement en base, ou `null`
 * @param {{parent: any, levels: Array<{id: string, data: any}>, tokens: Array<{id: string, data: any}>}} v3
 * @returns {{parent: any, levels: Array<{id: string, data: any}>, tokens: Array<{id: string, data: any}>}}
 *   Le parent à écrire, et les SEULS documents à réécrire.
 */
export function planFirestoreV3Write(existingParent, v3) {
  const precedent =
    existingParent?.schemaVersion === FIRESTORE_V3_SCHEMA_VERSION &&
    existingParent.levelDigests && typeof existingParent.levelDigests === 'object' &&
    existingParent.tokenDigests && typeof existingParent.tokenDigests === 'object'
      ? existingParent
      : null;
  const revision = v3.parent.revision;

  /**
   * @param {Array<{id: string, data: any}>} entrees
   * @param {'level'|'token'} champ
   * @param {Record<string, any>|undefined} anciennesEmpreintes
   * @param {Record<string, any>|undefined} anciennesRevisions
   */
  const planifier = (entrees, champ, anciennesEmpreintes, anciennesRevisions) => {
    /** @type {Record<string, string>} */
    const empreintes = {};
    /** @type {Record<string, number>} */
    const revisions = {};
    /** @type {Array<{id: string, data: any}>} */
    const aEcrire = [];
    for (const entree of entrees) {
      const e = empreinte(JSON.stringify(entree.data[champ]));
      empreintes[entree.id] = e;
      const ancienne = anciennesRevisions?.[entree.id];
      if (precedent && anciennesEmpreintes?.[entree.id] === e && Number.isSafeInteger(ancienne)) {
        revisions[entree.id] = ancienne;
      } else {
        revisions[entree.id] = revision;
        aEcrire.push(entree);
      }
    }
    return { empreintes, revisions, aEcrire };
  };

  const niveaux = planifier(v3.levels, 'level', precedent?.levelDigests, precedent?.levelRevisions);
  const pions = planifier(v3.tokens, 'token', precedent?.tokenDigests, precedent?.tokenRevisions);
  return {
    parent: {
      ...v3.parent,
      levelDigests: niveaux.empreintes,
      levelRevisions: niveaux.revisions,
      tokenDigests: pions.empreintes,
      tokenRevisions: pions.revisions,
    },
    levels: niveaux.aEcrire,
    tokens: pions.aEcrire,
  };
}

/**
 * Reconstitue le modèle v2 en mémoire depuis les documents v3. Le schéma applicatif reste v2 :
 * v3 est uniquement une disposition de persistance Firestore.
 *
 * @param {any} parent
 * @param {Array<{id: string, data: any}>} levels
 * @param {Array<{id: string, data: any}>} tokens
 * @param {any} state
 */
export function joinSnapshotFromFirestoreV3(parent, levels, tokens, state) {
  if (!parent || parent.schemaVersion !== FIRESTORE_V3_SCHEMA_VERSION) {
    throw new Error('Parent Firestore v3 invalide');
  }
  const expected = Array.isArray(parent.levelIds) ? parent.levelIds : [];
  const expectedTokens = Array.isArray(parent.tokenIds) ? parent.tokenIds : [];
  if (expected.some((/** @type {any} */ id) => typeof id !== 'string') || expectedTokens.some((/** @type {any} */ id) => typeof id !== 'string')) {
    throw new Error('Snapshot v3 corrompu : listes d’identifiants invalides');
  }
  if (!state || state.revision !== parent.revision) {
    throw new Error('Snapshot v3 incohérent : état global d’une autre révision');
  }
  // Révision attendue PAR document (C7, amendement ADR-012 du 23/09/2026) ; un parent d'avant
  // cet amendement n'a pas de table, et tous ses documents portent sa révision.
  /** @param {Record<string, any>|undefined} table @param {string} id */
  const attendue = (table, id) => (table && Number.isSafeInteger(table[id]) ? table[id] : parent.revision);
  const byId = new Map(
    levels
      .filter((entry) => entry?.data?.revision === attendue(parent.levelRevisions, entry.id) && entry.data.level)
      .map((entry) => [entry.id, decodeSnapshotFromFirestore({ levels: [entry.data.level] }).levels[0]])
  );
  if (expected.some((/** @type {any} */ id) => !byId.has(id))) {
    throw new Error('Snapshot v3 incomplet : un étage référencé manque');
  }
  const tokensById = new Map(
    tokens
      .filter((entry) => entry?.data?.revision === attendue(parent.tokenRevisions, entry.id) && entry.data.token)
      .map((entry) => {
        const { move: _animation, ...token } = entry.data.token;
        return [entry.id, token];
      })
  );
  if (expectedTokens.some((/** @type {any} */ id) => !tokensById.has(id))) {
    throw new Error('Snapshot v3 incomplet : un pion référencé manque');
  }
  return {
    campaign: {
      schemaVersion: 2,
      campaignId: parent.campaignId,
      name: parent.name,
      links: parent.links ?? [],
      settings: parent.settings ?? {},
      levels: expected.map((/** @type {any} */ id) => byId.get(id)),
      tokens: expectedTokens.map((/** @type {any} */ id) => tokensById.get(id)),
      templates: state?.templates ?? [],
      // H-1 : relues depuis `state` quand elles portent du contenu. Un `state/current` écrit avant
      // ce correctif ne les porte pas, et une liste vide ne devient pas une clé : l'absence vaut
      // liste vide, la relecture reste identique à l'instantané d'origine et jamais invalide.
      ...(Array.isArray(state?.reserve) && state.reserve.length > 0 ? { reserve: state.reserve } : {}),
      ...(Array.isArray(state?.removedLinkedPlaces) && state.removedLinkedPlaces.length > 0 ? { removedLinkedPlaces: state.removedLinkedPlaces } : {}),
      // G-8 : au modèle de H-1 — relus depuis `state` quand ils portent du contenu. Un `state/current`
      // d'avant G-8 ne porte pas la clé, et une liste vide ne devient pas une clé : l'absence vaut vide.
      ...(Array.isArray(state?.drawings) && state.drawings.length > 0 ? { drawings: state.drawings } : {}),
    },
    activeLevelId: parent.activeLevelId ?? null,
    selectedTokenId: parent.selectedTokenId ?? null,
    ...(snapshotCursor(parent.eventCursor) !== undefined ? { eventCursor: parent.eventCursor } : {}),
  };
}

/**
 * Lit une révision v3 cohérente. Les lectures Firestore de sous-documents ne sont pas un
 * instantané multi-documents ; chaque partie porte donc la révision du parent et une seconde
 * tentative bornée est faite lorsqu'une sauvegarde concurrente a déplacé ce parent.
 *
 * @param {any} parentRef
 * @param {any} initialParent
 * @returns {Promise<any>}
 */
async function readFirestoreV3Snapshot(parentRef, initialParent) {
  /** @type {any} */
  let parent = initialParent;
  /** @type {unknown} */
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const levelIds = Array.isArray(parent.levelIds) ? parent.levelIds : [];
    const tokenIds = Array.isArray(parent.tokenIds) ? parent.tokenIds : [];
    if (levelIds.some((/** @type {any} */ id) => typeof id !== 'string') || tokenIds.some((/** @type {any} */ id) => typeof id !== 'string')) {
      throw new Error('Snapshot v3 corrompu : listes d’identifiants invalides');
    }
    try {
      const [levelsSnap, tokensSnap, stateSnap] = await Promise.all([
        Promise.all(levelIds.map((/** @type {any} */ id) => getDoc(doc(parentRef, 'levels', id)))),
        Promise.all(tokenIds.map((/** @type {any} */ id) => getDoc(doc(parentRef, 'tokens', id)))),
        getDoc(doc(parentRef, 'state', 'current')),
      ]);
      const joined = joinSnapshotFromFirestoreV3(
        parent,
        levelsSnap.filter((entry) => entry.exists()).map((entry) => ({ id: entry.id, data: entry.data() })),
        tokensSnap.filter((entry) => entry.exists()).map((entry) => ({ id: entry.id, data: entry.data() })),
        stateSnap.exists() ? stateSnap.data() : {}
      );
      const confirmedParent = await getDoc(parentRef);
      if (!confirmedParent.exists() || confirmedParent.data().schemaVersion !== FIRESTORE_V3_SCHEMA_VERSION || confirmedParent.data().revision !== parent.revision) {
        throw new Error('Snapshot v3 concurrencé pendant sa lecture');
      }
      return joined;
    } catch (err) {
      lastError = err;
      if (attempt === 1) break;
      const retryParent = await getDoc(parentRef);
      if (!retryParent.exists() || retryParent.data().schemaVersion !== FIRESTORE_V3_SCHEMA_VERSION) throw err;
      parent = retryParent.data();
    }
  }
  throw lastError;
}

/**
 * Forme attendue d'une image partagée (C-13), à l'écriture comme à la lecture du nœud.
 *
 * @param {any} value
 * @returns {value is SharedImage}
 */
export function isValidSharedImage(value) {
  return Boolean(
    value &&
      typeof value === 'object' &&
      typeof value.id === 'string' &&
      value.id !== '' &&
      typeof value.dataUrl === 'string' &&
      value.dataUrl.startsWith('data:image/') &&
      Number.isFinite(value.width) &&
      Number.isFinite(value.height) &&
      Number.isFinite(value.at)
  );
}

/**
 * Décision de la transaction de fermeture d'une image partagée (C-13). Fonction pure : c'est elle
 * qu'exerce le test, et `closeSharedImage` ne fait que la passer à `runTransaction`.
 *
 * - le nœud porte l'image `id` → `null`, il est effacé ;
 * - le nœud porte une **autre** image → `undefined`, la transaction est abandonnée et rien n'est
 *   écrit : une croix tardive n'emporte pas l'image que le MJ vient de partager à sa place ;
 * - le nœud est vide (ou le cache local ne le connaît pas encore) → `null`. ⚠ Pas un abandon :
 *   le SDK appelle d'abord la fonction avec sa valeur en cache, et un abandon sur un cache vide
 *   terminerait la transaction sans jamais consulter le serveur. Écrire `null` contre une valeur
 *   serveur différente fait rejouer la décision avec la vraie valeur.
 *
 * @param {any} current valeur courante du nœud
 * @param {string} id identifiant de l'image que l'on ferme
 * @returns {null|undefined}
 */
export function decideSharedImageClose(current, id) {
  if (current === null || current === undefined) return null;
  return current && typeof current === 'object' && current.id === id ? null : undefined;
}

/**
 * Transport réseau : Realtime Database pour les événements, Firestore pour le document de
 * campagne durable. **Seul fichier du projet autorisé à importer `firebase/*`.**
 *
 * L'authentification n'appartient pas à l'interface `Transport` : elle est propre à ce
 * transport-ci (un transport LAN n'a pas de compte Google). C'est `app/*` qui décide *quand*
 * demander une identité, en appelant `signInWithGoogle()` ou `signInWithPassword()` **avant**
 * `connect()`. Ce fichier fournit le geste, jamais la politique.
 *
 * @implements {Transport}
 */
export class FirebaseTransport {
  /**
   * @param {Record<string, any>} config Configuration SDK Firebase, injectée par `app/*`.
   *   Jamais lue depuis un fichier du dépôt : le dépôt est public.
   */
  constructor(config) {
    if (!config || typeof config !== 'object') {
      throw new Error('Configuration Firebase absente');
    }
    for (const champ of CHAMPS_REQUIS) {
      if (!config[champ]) {
        throw new Error(`Configuration Firebase incomplète : champ ${champ} manquant`);
      }
    }

    this._config = config;
    /** @type {import('firebase/app').FirebaseApp|null} */
    this._app = null;
    /** @type {import('firebase/auth').Auth|null} */
    this._auth = null;
    /** @type {import('firebase/database').Database|null} */
    this._db = null;
    /** @type {import('firebase/firestore').Firestore|null} */
    this._firestore = null;

    /** @type {string|null} */
    this._sessionId = null;
    /** @type {'gm'|'players'|null} */
    this._role = null;
    /** @type {string|null} */
    this._clientId = null;

    /** @type {import('firebase/database').Query|null} Requête bornée effectivement écoutée */
    this._liveQuery = null;
    /** @type {(() => void)|null} */
    this._liveUnsubscribe = null;
    /** @type {Set<(e: NetEvent) => void>} */
    this._subscribers = new Set();
    /** @type {Set<(err: unknown) => void>} */
    this._errorHandlers = new Set();
    /** @type {Set<(connected: boolean) => void>} Abonnés aux bascules de connexion (A9). */
    this._connectivityHandlers = new Set();

    /** @type {{key: string, event: NetEvent}[]} Événements reçus avant que `snapshot()` ne soit remis */
    this._eventBuffer = [];
    /** @type {string|null} Dernière clé présente à l'ouverture du canal */
    this._joinEventCursor = null;
    /** @type {string|null} Repère dans l'état effectivement remis à l'application */
    this._integratedEventCursor = null;
    /** @type {string|null} Evénements déjà intégrés par l'instantané lu */
    this._loadedSnapshotCursor = null;
    this._snapshotCursorTrusted = false;
    /** @type {'inactive'|'buffering'|'draining'|'live'} */
    this._deliveryState = 'inactive';
    /** @type {Promise<object>|null} */
    this._snapshotPromise = null;
    this._sessionEpoch = 0;

    /** @type {Set<() => void>} */
    this._presenceUnsubscribers = new Set();
    /** @type {Set<() => void>} Écoutes du nœud `sharedImage` (C-13) */
    this._sharedImageUnsubscribers = new Set();
    /** @type {Set<() => void>} Écoutes du nœud temporaire `movePreviews` */
    this._movePreviewUnsubscribers = new Set();
    /** @type {Promise<unknown>} File des écritures d'aperçu du propriétaire local */
    this._movePreviewWriteQueue = Promise.resolve();
    /** @type {(() => void)|null} Écoute de la connexion RTDB pour réarmer onDisconnect */
    this._movePreviewConnectionUnsubscribe = null;
    /** @type {boolean|null} */
    this._movePreviewWasConnected = null;
    /** @type {number} Les opérations mises en file avant une perte réseau deviennent obsolètes */
    this._movePreviewNetworkGeneration = 0;
    /** @type {Set<string>} Tombstones locaux empêchant un aperçu fermé de ressusciter */
    this._movePreviewClosedPlanIds = new Set();
    /** @type {string|null} */
    this._movePreviewActivePlanId = null;
    /** @type {import('firebase/database').DatabaseReference|null} */
    this._presenceRef = null;
    /** @type {import('firebase/database').OnDisconnect|null} */
    this._presenceOnDisconnect = null;
    /** @type {ReturnType<typeof setInterval>|null} */
    this._presenceHeartbeat = null;
    /** @type {{ role: 'gm'|'players', build: number, label: string }|null} */
    this._presencePayload = null;
    /** @type {number} Décalage horloge serveur − horloge locale, en millisecondes */
    this._serverTimeOffset = 0;
    /** @type {boolean} */
    this._serverTimeOffsetTracked = false;
    /** @type {boolean} La premi\u00e8re valeur du serveur est arriv\u00e9e. */
    this._serverTimeOffsetReady = false;
    /** @type {(() => void)|null} */
    this._presenceVisibilityCleanup = null;

    // Cette trace est distincte de la pr\u00e9sence d'interface : tout consommateur du flux,
    // y compris un outil qui ne publie pas son num\u00e9ro de build, participe \u00e0 la barri\u00e8re de
    // r\u00e9tention. Elle est supprim\u00e9e par onDisconnect et rafra\u00eechie au temps serveur.
    /** @type {import('firebase/database').DatabaseReference|null} */
    this._retentionClientRef = null;
    /** @type {import('firebase/database').OnDisconnect|null} */
    this._retentionClientOnDisconnect = null;
    /** @type {ReturnType<typeof setInterval>|null} */
    this._retentionHeartbeat = null;
    /** @type {string|null} */
    this._eventCursor = null;
    /** @type {number} */
    this._eventsSinceRetentionAttempt = 0;
    /** @type {number} */
    this._lastRetentionAttemptAt = 0;
    /** @type {Promise<number>|null} */
    this._retentionPromise = null;
    /** @type {number} Horloge LOCALE de la dernière écriture de curseur confirmée par le serveur */
    this._lastRetentionWriteAt = 0;
    /** @type {Promise<void>|null} Resynchro en vol, partagée par tous les appelants */
    this._resyncPromise = null;
  }

  // --- Authentification -----------------------------------------------------

  /**
   * Initialise l'application Firebase et l'objet `Auth`, sans se connecter à une session.
   * Idempotent.
   *
   * @returns {import('firebase/auth').Auth}
   */
  _ensureAuth() {
    if (!this._app) {
      if (getApps().length === 0) {
        this._app = initializeApp(this._config);
      } else {
        // Une seule application Firebase par page : la session persistée est indexée par nom
        // d'application, un second nom perdrait la connexion déjà établie. Deux configs
        // différentes dans la même page sont en revanche une erreur de câblage.
        const existante = getApp();
        const attendu = this._config.projectId;
        if (existante.options.projectId !== attendu) {
          throw new Error(
            `Une application Firebase du projet "${existante.options.projectId}" existe déjà ` +
              `dans cette page : impossible d'en ouvrir une seconde sur "${attendu}".`
          );
        }
        this._app = existante;
      }
    }
    if (!this._auth) {
      this._auth = getAuth(this._app);
    }
    return this._auth;
  }

  /**
   * Attend la résolution de l'état d'authentification.
   *
   * Indispensable : après un rechargement de page, le SDK restaure la session persistée de
   * façon asynchrone. Lire `auth.currentUser` immédiatement retournerait `null` alors que
   * l'utilisateur est bel et bien connecté, et déclencherait une demande de connexion à
   * chaque F5.
   *
   * @returns {Promise<import('firebase/auth').User|null>}
   */
  async currentUser() {
    const auth = this._ensureAuth();
    return new Promise((resolve) => {
      const desabonner = onAuthStateChanged(auth, (user) => {
        desabonner();
        resolve(user);
      });
    });
  }

  /**
   * Jeton d'identité (ID token) de l'utilisateur courant, pour le Worker des packs externes
   * (QUESTIONS-EN-ATTENTE I-6, lot L3). Firebase le met en cache et le renouvelle de lui-même ;
   * `forcer` en exige un neuf — c'est le nouvel essai après un 401, jamais l'appel ordinaire.
   * Sans utilisateur connecté, ou si Firebase échoue : `null`, l'URL partira sans jeton.
   *
   * @param {boolean} [forcer]
   * @returns {Promise<string|null>}
   */
  async getAccessToken(forcer = false) {
    try {
      const user = await this.currentUser();
      return user ? await user.getIdToken(forcer) : null;
    } catch {
      return null;
    }
  }

  /**
   * Connexion Google interactive (fenêtre). Réservée aux humains.
   *
   * `signInWithPopup` et non `signInWithRedirect` : le flux par redirection s'appuie sur un
   * domaine auxiliaire distinct de celui de GitHub Pages et casse de façon fuyante avec les
   * restrictions de cookies tiers de Chrome et de Safari.
   *
   * @returns {Promise<import('firebase/auth').User>}
   */
  async signInWithGoogle() {
    const auth = this._ensureAuth();
    const credential = await signInWithPopup(auth, new GoogleAuthProvider());
    return credential.user;
  }

  /**
   * Connexion par e-mail et mot de passe, sans interaction. Sert au compte technique des
   * tests automatisés : la connexion Google n'est pas scriptable, Google la refuse depuis un
   * navigateur piloté.
   *
   * @param {string} email
   * @param {string} password
   * @returns {Promise<import('firebase/auth').User>}
   */
  async signInWithPassword(email, password) {
    const auth = this._ensureAuth();
    const credential = await signInWithEmailAndPassword(auth, email, password);
    return credential.user;
  }

  // --- Signalement d'erreur -------------------------------------------------

  /**
   * Bascules de la connexion RTDB après une première connexion (audit du 08/11, A9).
   * @param {(connected: boolean) => void} handler
   * @returns {() => void}
   */
  onConnectivity(handler) {
    this._connectivityHandlers.add(handler);
    return () => {
      this._connectivityHandlers.delete(handler);
    };
  }

  /** @private @param {boolean} connected */
  _emitConnectivity(connected) {
    for (const handler of this._connectivityHandlers) {
      try {
        handler(connected);
      } catch (err) {
        console.error('Abonné de connectivité en échec :', err);
      }
    }
  }

  /**
   * S'abonne aux échecs asynchrones du transport (écriture refusée, réseau perdu).
   *
   * En l'absence de tout abonné, une erreur est **relancée hors pile** pour devenir une
   * erreur non capturée visible : un transport qui échoue en silence donne un écran qui ne
   * suit pas, sans le moindre indice (`CONVENTIONS.md` §6).
   *
   * @param {(err: unknown) => void} handler
   * @returns {() => void} désabonnement
   */
  onError(handler) {
    if (typeof handler !== 'function') {
      throw new Error('Le handler d’erreur doit être une fonction');
    }
    this._errorHandlers.add(handler);
    return () => {
      this._errorHandlers.delete(handler);
    };
  }

  /**
   * @private
   * @param {unknown} err
   * @param {string} contexte
   * @param {'rtdb'|'firestore'} [channel]
   * @param {string} [operation]
   * @returns {Error} l'erreur normalisée, telle qu'elle a été signalée
   */
  _reportError(err, contexte, channel, operation = contexte) {
    const detail =
      /** @type {any} */ (err)?.code || /** @type {any} */ (err)?.message || String(err);
    const message = `FirebaseTransport : échec ${contexte} — ${detail}`;
    const reported =
      err instanceof Error
        ? Object.assign(new Error(message, { cause: err }), {
            code: /** @type {any} */ (err).code,
          })
        : new Error(message);
    if (channel) Object.assign(reported, { syncContext: { channel, operation } });
    console.error(message, err);

    if (this._errorHandlers.size === 0) {
      setTimeout(() => {
        throw reported;
      }, 0);
      return reported;
    }
    for (const handler of this._errorHandlers) {
      try {
        handler(reported);
      } catch (interne) {
        console.error('Erreur dans un handler onError :', interne);
      }
    }
    return reported;
  }

  // --- Interface Transport --------------------------------------------------

  /**
   * Rejoint une session. Exige une identité déjà établie.
   *
   * @param {string} sessionId
   * @param {'gm'|'players'} role
   * @returns {Promise<void>}
   */
  async connect(sessionId, role) {
    if (!sessionId || typeof sessionId !== 'string') {
      throw new Error('Paramètre sessionId manquant ou invalide');
    }
    if (role !== 'gm' && role !== 'players') {
      throw new Error('Paramètre role invalide (attendu : "gm" ou "players")');
    }

    this._ensureAuth();
    const user = await this.currentUser();
    if (!user) {
      throw new Error(
        'Transport non authentifié : appeler signInWithGoogle() ou signInWithPassword() ' +
          'avant connect(). Aucun accès anonyme n\'est autorisé par les règles de sécurité.'
      );
    }

    this._stopSessionListeners();
    this._sessionEpoch += 1;
    const epoch = this._sessionEpoch;
    this._sessionId = sessionId;
    this._role = role;
    this._clientId = `c_${identifiantAleatoire()}`;
    this._db = getDatabase(/** @type {import('firebase/app').FirebaseApp} */ (this._app));
    this._firestore = getFirestore(
      /** @type {import('firebase/app').FirebaseApp} */ (this._app)
    );

    this._watchMovePreviewConnection(epoch);

    await this._openEventChannel(epoch);
  }

  /**
   * Ouvre le canal d'événements : tampon, barrière de rétention, repère de départ, écoute
   * vivante, puis activation du bail. Partagé par `connect()` et `resync()` — c'est la
   * séquence `buffering → draining → live` qui rend la reprise insensible à la course entre
   * la lecture de l'instantané et les deltas qui arrivent pendant.
   *
   * @private
   * @param {number} epoch
   * @returns {Promise<void>}
   */
  async _openEventChannel(epoch) {
    const sessionId = /** @type {string} */ (this._sessionId);
    const db = /** @type {import('firebase/database').Database} */ (this._db);

    this._deliveryState = 'buffering';
    this._snapshotPromise = null;
    this._eventBuffer = [];
    this._joinEventCursor = null;
    this._integratedEventCursor = null;
    this._loadedSnapshotCursor = null;
    this._snapshotCursorTrusted = false;
    this._eventCursor = null;
    this._eventsSinceRetentionAttempt = 0;
    this._lastRetentionAttemptAt = 0;

    // ⛔ Ne PAS redater `_lastRetentionWriteAt` ici. Tout ce qui suit peut échouer — lecture du
    // repère refusée, réseau coupé — et laisserait alors ce client sans écoute, sans bail, mais
    // avec un bail fraîchement daté : `mayHaveMissedEvents()` répondrait faux pendant tout le
    // délai de péremption, donc plus aucun retour au premier plan ne retenterait. Laisser la
    // date VIEILLE sur un canal qui n'a pas su s'ouvrir est précisément ce qui rend la reprise
    // automatique. Seules `_activateRetentionClient` et `_writeRetentionCursor` datent ce
    // champ, et uniquement sur confirmation serveur.

    const eventsRef = ref(db, `session/${sessionId}/events`);

    // La barrière `joining` doit exister AVANT la lecture du repère. Sans elle, un autre
    // client pourrait publier puis purger entre le `get()` ci-dessous et l'inscription de ce
    // client, qui manquerait alors un delta sans aucun moyen de le savoir.
    await this._startRetentionClient(epoch);

    // L'écoute reçoit les événements postérieurs à la connexion. Le rattrapage des mutations
    // antérieures partira du repère de l'instantané, une fois Firestore lu.
    /** @type {string|null} */
    let derniereCle = null;
    try {
      const queue = await get(query(eventsRef, orderByKey(), limitToLast(1)));
      queue.forEach((enfant) => {
        derniereCle = enfant.key ?? null;
        return true; // interrompt l'itération
      });
    } catch (err) {
      await this._releaseRetentionClient().catch(() => {});
      // Un canal illisible est un problème de règles ou de réseau : il ne se devine pas.
      throw new Error(
        `Impossible de lire le canal d'événements de la session "${sessionId}" : ` +
          `${/** @type {any} */ (err)?.code || err}`
      );
    }

    if (epoch !== this._sessionEpoch) {
      throw new Error('La session a changé pendant la connexion');
    }

    // Le curseur reste protégé par l'état distant `joining` jusqu'à ce que l'écoute soit
    // effectivement branchée. Les callbacks peuvent déjà le faire avancer sans lever cette
    // barrière ; seule `_activateRetentionClient()` publie l'état `active`.
    this._eventCursor = derniereCle;
    this._joinEventCursor = derniereCle;

    // Canal vide : la référence nue suffit, elle ne rejouera rien puisqu'il n'y a rien.
    // Canal non vide : on borne strictement après la dernière clé connue. Pas de sentinelle
    // `startAfter('')` — RTDB exige une clé valide et ne livre alors plus aucun enfant.
    const requeteVivante =
      derniereCle === null ? eventsRef : query(eventsRef, orderByKey(), startAfter(derniereCle));
    this._liveQuery = requeteVivante;

    this._liveUnsubscribe = onChildAdded(
      requeteVivante,
      (snapshot) => {
        if (epoch !== this._sessionEpoch) return;
        const eventKey = snapshot.key;
        if (!eventKey) return;
        const netEvent = decodeEventFromRtdb(snapshot.val());
        // M\u00eame une ancienne entr\u00e9e invalide ne doit pas bloquer toute la file. Le client
        // l'a observ\u00e9e et n'en a donc pas besoin. Les entr\u00e9es valides sont d'abord
        // tamponn\u00e9es ou livr\u00e9es, puis seulement accus\u00e9es au r\u00e9seau.
        if (!netEvent || typeof netEvent.type !== 'string') {
          this._acknowledgeEvent(eventKey, epoch);
          return;
        }
        if (this._deliveryState === 'live') {
          this._deliverEvent(eventKey, netEvent);
        } else {
          this._eventBuffer.push({ key: eventKey, event: netEvent });
        }
        this._acknowledgeEvent(eventKey, epoch);
      },
      (err) => {
        if (epoch === this._sessionEpoch) {
          this._reportError(err, `écoute des événements de la session "${sessionId}"`, 'rtdb', 'Réception des événements');
        }
      }
    );
    // Le client reste `joining` jusqu'au rattrapage : la queue antérieure peut encore lui servir.
  }

  /**
   * Le bail de rétention a-t-il péri pendant que l'onglet dormait ? Si oui, des événements
   * ont pu être purgés sans que ce client les lise : la purge supprime les clés <= frontière,
   * et `startAfter(curseur)` ne les livrera JAMAIS — elles n'existent plus. C'est le trou
   * définitif de la séance du 16 août 2026.
   *
   * ⛔ Calcul PARESSEUX, sans drapeau ni écouteur `visibilitychange` dans le transport. Une
   * version antérieure posait son propre écouteur et le REPOSAIT à chaque resynchro : le DOM
   * classe les écouteurs par ordre d'insertion, donc le transport repassait derrière celui de
   * l'application, qui lisait alors le drapeau avant qu'il soit posé. Le correctif ne
   * fonctionnait qu'une fois par chargement de page. Un calcul à la demande ne peut pas être
   * court-circuité par un ordre d'écouteurs.
   *
   * ⛔ Ne PAS non plus fonder ce constat sur « mon curseur a disparu du canal » : la frontière
   * est le MINIMUM des curseurs actifs, donc le curseur du client le plus en retard est
   * légitimement supprimé à chaque purge normale.
   *
   * @returns {boolean}
   */
  mayHaveMissedEvents() {
    return isRetentionLeaseStale(this._lastRetentionWriteAt, Date.now());
  }

  /**
   * Rouvre le canal d'événements sans changer d'identité : `clientId`, `sessionId` et `role`
   * sont conservés — c'est ce qui distingue une resynchro d'une reconnexion. La présence, elle,
   * n'est pas coupée : elle appartient au badge de version, et le `clientId` ne bouge pas.
   *
   * Après cet appel, `snapshot()` refait une vraie lecture et la séquence
   * `buffering → draining → live` se rejoue : les événements arrivés pendant la lecture sont
   * tamponnés puis remis dans l'ordre. C'est ce qui rend la reprise sans course.
   *
   * ⛔ Un second réveil pendant l'aller-retour ne doit PAS lancer une resynchro concurrente :
   * deux `_openEventChannel` s'entrelaceraient, l'incrément d'epoch ferait lever la première
   * (« Barrière de rétention perdue pendant la connexion ») en erreur affichée au joueur, un
   * `_liveUnsubscribe` serait écrasé donc une écoute `onChildAdded` fuirait. La resynchro en
   * vol est donc mémoïsée et partagée.
   *
   * @returns {Promise<void>}
   */
  resync() {
    if (this._resyncPromise) return this._resyncPromise;
    if (!this._db || !this._sessionId || !this._clientId) {
      return Promise.reject(new Error('Transport non connecté'));
    }
    this._resyncPromise = (async () => {
      if (this._liveUnsubscribe) {
        this._liveUnsubscribe();
        this._liveUnsubscribe = null;
      } else if (this._liveQuery) {
        off(this._liveQuery);
      }
      this._liveQuery = null;
      // ⛔ Ne PAS attendre ce retrait. Une promesse d'écriture RTDB ne se résout qu'à
      // l'acquittement serveur et ne rejette JAMAIS hors connexion — or ce code s'exécute
      // exactement quand le réseau se rétablit à peine. L'attendre laisserait le client sans
      // aucun écouteur indéfiniment. Le nouveau bail s'écrit de toute façon au même chemin
      // sous le même `clientId` et écrase celui-ci.
      this._releaseRetentionClient({ annulerFilet: false }).catch((err) =>
        this._reportError(err, 'retrait du curseur de rétention avant resynchro')
      );

      this._sessionEpoch += 1;
      await this._openEventChannel(this._sessionEpoch);
    })().finally(() => {
      this._resyncPromise = null;
    });
    return this._resyncPromise;
  }

  /**
   * Publie un événement sur le canal temps réel.
   *
   * Volontairement sans valeur de retour (l'interface l'impose) : l'appelant n'attend pas la
   * confirmation réseau, l'animation est déterministe côté client. Mais l'échec, lui, n'est
   * jamais avalé — il passe par `_reportError`.
   *
   * @param {NetEvent} event
   * @returns {void}
   */
  /**
   * Inscrit une barrière `joining` avant même de lire le canal. Un curseur éventuellement écrit
   * pendant cet état ne permet jamais une purge ; l'activation est une étape séparée.
   *
   * @private
   * @param {number} epoch
   * @returns {Promise<void>}
   */
  async _startRetentionClient(epoch) {
    if (!this._db || !this._sessionId || !this._clientId || epoch !== this._sessionEpoch) return;
    this._trackServerTimeOffset();
    const clientRef = ref(
      this._db,
      `session/${this._sessionId}/retentionClients/${this._clientId}`
    );
    const disconnectRegistration = onDisconnect(clientRef);
    this._retentionClientRef = clientRef;
    this._retentionClientOnDisconnect = disconnectRegistration;
    try {
      await disconnectRegistration.remove();
      await set(clientRef, { state: 'joining', at: serverTimestamp() });
    } catch (err) {
      this._retentionClientRef = null;
      this._retentionClientOnDisconnect = null;
      await disconnectRegistration.cancel().catch(() => {});
      this._reportError(err, `inscription de r\u00e9tention \"${this._sessionId}\"`);
      throw err;
    }
    if (epoch !== this._sessionEpoch) await this._releaseRetentionClient();
  }

  /**
   * L'appel intervient après `onChildAdded()`. Les opérations RTDB partent sur la même connexion
   * dans cet ordre : le serveur ne peut donc observer `active` avant l'enregistrement de l'écoute.
   *
   * @private
   * @param {number} epoch
   * @returns {Promise<void>}
   */
  async _activateRetentionClient(epoch) {
    if (!this._retentionClientRef || epoch !== this._sessionEpoch) {
      throw new Error('Barrière de rétention perdue pendant la connexion');
    }
    try {
      await update(this._retentionClientRef, {
        state: 'active',
        eventCursor: this._eventCursor,
        at: serverTimestamp(),
      });
      // Daté à la CONFIRMATION, jamais à l'émission : une écriture partie mais jamais arrivée
      // laisse le bail périmé côté serveur, et c'est cette péremption-là qui ouvre le trou.
      this._lastRetentionWriteAt = Date.now();
    } catch (err) {
      this._reportError(err, `activation de la rétention "${this._sessionId}"`);
      throw err;
    }
    // ⛔ Toujours désarmer avant d'armer : une resynchro qui rouvre le canal repasse ici, et
    // un `setInterval` posé par-dessus un autre laisse le premier battre pour toujours sur un
    // epoch mort — une minuterie fantôme par réveil.
    if (this._retentionHeartbeat) clearInterval(this._retentionHeartbeat);
    this._retentionHeartbeat = setInterval(
      () => this._writeRetentionCursor(epoch),
      PRESENCE_HEARTBEAT_MS
    );
  }

  /**
   * @private
   * @param {number} epoch
   */
  _writeRetentionCursor(epoch) {
    if (!this._retentionClientRef || epoch !== this._sessionEpoch) return;
    update(this._retentionClientRef, {
      eventCursor: this._eventCursor,
      at: serverTimestamp(),
    })
      .then(() => {
        // Voir `_activateRetentionClient` : la confirmation serveur, pas l'\u00e9mission.
        this._lastRetentionWriteAt = Date.now();
      })
      .catch((err) => this._reportError(err, 'rafra\u00eechissement du curseur de r\u00e9tention'));
  }

  /**
   * L'accus\u00e9 est \u00e9crit apr\u00e8s la mise en tampon locale : supprimer ce n\u0153ud ne peut donc
   * plus priver ce client du delta, m\u00eame tant que `snapshot()` n'est pas r\u00e9solu.
   *
   * @private
   * @param {string} eventKey
   * @param {number} epoch
   */
  _acknowledgeEvent(eventKey, epoch) {
    if (this._eventCursor && eventKey <= this._eventCursor) return;
    this._eventCursor = eventKey;
    this._writeRetentionCursor(epoch);
  }

  /**
   * D\u00e9clenche au plus une petite suppression par session, et jamais depuis une horloge
   * d'\u00e9v\u00e9nement cliente. Les erreurs sont visibles via le canal normal du transport.
   *
   * @private
   */
  _scheduleAutomaticRetention() {
    this._eventsSinceRetentionAttempt += 1;
    const now = Date.now(); // uniquement un throttle local, jamais un crit\u00e8re de suppression
    if (
      this._eventsSinceRetentionAttempt < EVENT_RETENTION_PUBLISH_INTERVAL ||
      now - this._lastRetentionAttemptAt < EVENT_RETENTION_MIN_INTERVAL_MS ||
      this._retentionPromise
    ) {
      return;
    }
    this._eventsSinceRetentionAttempt = 0;
    this._lastRetentionAttemptAt = now;
    const epoch = this._sessionEpoch;
    this._retentionPromise = this._pruneAcknowledgedEvents(epoch)
      .catch((err) => {
        this._reportError(err, 'r\u00e9tention automatique des \u00e9v\u00e9nements');
        return 0;
      })
      .finally(() => {
        this._retentionPromise = null;
      });
  }

  /**
   * @private
   * @param {number} epoch
   * @returns {Promise<number>}
   */
  async _pruneAcknowledgedEvents(epoch) {
    if (!this._db || !this._sessionId || epoch !== this._sessionEpoch || !this._serverTimeOffsetReady) {
      return 0;
    }
    // ⛔ Plus de transaction sur `session/{id}` (audit du 22/09, C1, CONFIRMÉ contre la base
    // réelle le 23/09 : six événements reçus par tous, zéro supprimé). Le rappel rendait `undefined`
    // sur un cache local vide — ce qui ANNULE la transaction avant même d'atteindre le serveur —,
    // et personne n'écoute la session entière : la purge automatique n'a jamais rien supprimé.
    // Rendre `current` à la place ferait retélécharger TOUTE la session, événements compris, à
    // chaque tentative.
    //
    // Lecture puis suppression sous deux bornes : les clients actifs ont reçu les deltas, et
    // Firestore les intègre déjà. Un client qui arrive après la lecture part de ce repère durable.
    const db = this._db;
    const sessionId = this._sessionId;
    const serverNow = Date.now() + this._serverTimeOffset;
    const [clientsSnap, presenceSnap, saved] = await Promise.all([
      get(ref(db, `session/${sessionId}/retentionClients`)),
      get(ref(db, `session/${sessionId}/presence`)),
      this._firestore ? getDocFromServer(doc(this._firestore, 'campaigns', sessionId)) : null,
    ]);
    if (epoch !== this._sessionEpoch) return 0;
    const status = getAcknowledgedEventFrontier(clientsSnap.val(), serverNow, presenceSnap.val() ?? {});
    if (status.blocked || !status.frontier) return 0;
    const durable = snapshotCursor(saved?.data()?.eventCursor);
    if (!durable) return 0;
    const frontier = status.frontier < durable ? status.frontier : durable;

    const eventsRef = ref(db, `session/${sessionId}/events`);
    const aSupprimer = await get(
      query(eventsRef, orderByKey(), endAt(frontier), limitToFirst(EVENT_RETENTION_BATCH_SIZE))
    );
    if (!aSupprimer.exists() || epoch !== this._sessionEpoch) return 0;
    /** @type {Record<string, null>} */
    const retraits = {};
    for (const key of Object.keys(aSupprimer.val())) retraits[key] = null;
    const nombre = Object.keys(retraits).length;
    if (nombre === 0) return 0;
    await update(eventsRef, retraits);
    return nombre;
  }

  /**
   * Écrit l'événement encodé dans la file de la session. Seul point de contact entre `publish`
   * et le SDK : c'est lui qu'un test remplace pour éprouver les deux issues sans réseau — d'où
   * l'absence de `@private`, qui rendrait ce remplacement inexprimable sous `@ts-check`.
   *
   * @param {NetEvent & {eventId?: string, clientId?: string|null}} complet enveloppe déjà constituée
   * @returns {Promise<unknown>}
   */
  _pushEvent(complet) {
    const db = /** @type {import('firebase/database').Database} */ (this._db);
    const eventsRef = ref(db, `session/${this._sessionId}/events`);
    return Promise.resolve(push(eventsRef, encodeEventForRtdb(complet)));
  }

  /**
   * Publie un événement sur le canal.
   *
   * ⛔ La promesse rendue NE REJETTE JAMAIS — elle se résout sur `{ok: true}` ou
   * `{ok: false, error}`. Cf. `PublishResult` dans Transport.js : les appelants publient très
   * majoritairement sans `await`, et un rejet leur fabriquerait des « unhandled rejection » que
   * personne n'attrape. Un événement refusé par une garde rend donc `{ok: false}` lui aussi, au
   * lieu de lever de façon synchrone : le contrat n'a qu'un seul visage.
   *
   * @param {NetEvent} event
   * @returns {Promise<import('./Transport.js').PublishResult>}
   */
  async publish(event) {
    const contexte = `publication de "${/** @type {any} */ (event)?.type || 'événement sans type'}"`;
    try {
      if (!event || typeof event !== 'object' || !event.type) {
        throw new Error('Événement invalide pour publication');
      }
      if (!this._db || !this._sessionId) {
        throw new Error('Transport non connecté');
      }
      assertNoTransientAssetUrls(event, `événement "${event.type}"`);

      await this._pushEvent({
        type: event.type,
        payload: event.payload || {},
        at: typeof event.at === 'number' ? event.at : Date.now(),
        by: event.by || this._role,
        eventId: `${this._clientId}:${Date.now()}:${identifiantAleatoire()}`,
        clientId: this._clientId,
      });
    } catch (err) {
      return { ok: false, error: this._reportError(err, contexte, 'rtdb') };
    }

    this._scheduleAutomaticRetention();
    return { ok: true };
  }

  /**
   * @param {(e: NetEvent) => void} handler
   * @returns {() => void} désabonnement
   */
  subscribe(handler) {
    if (typeof handler !== 'function') {
      throw new Error('Le handler de souscription doit être une fonction');
    }
    this._subscribers.add(handler);
    return () => {
      this._subscribers.delete(handler);
    };
  }

  /**
   * État complet de la campagne, **toujours remis avant le premier delta**. Les événements
   * arrivés entre `connect()` et la résolution de cette promesse ont été tamponnés : ils sont
   * remis ici, dans l'ordre, juste après l'état.
   *
   * @returns {Promise<object>}
   */
  snapshot() {
    if (!this._sessionId) {
      return Promise.reject(new Error('Transport non connecté'));
    }
    if (this._snapshotPromise) return this._snapshotPromise;

    const sessionId = this._sessionId;
    const epoch = this._sessionEpoch;
    this._snapshotPromise = (async () => {
      let etat = {};
      let remoteReadSucceeded = !this._firestore;
      let documentAbsent = false;
      if (this._firestore) {
        try {
          const docRef = doc(this._firestore, 'campaigns', sessionId);
          const docSnap = await getDocFromServer(docRef);
          if (docSnap.exists()) {
            const parent = docSnap.data();
            if (parent.schemaVersion === FIRESTORE_V3_SCHEMA_VERSION) {
              etat = await readFirestoreV3Snapshot(docRef, parent);
            } else {
              // Compatibilité v2 : la migration ne réécrit jamais un parent v2 à la lecture.
              etat = decodeSnapshotFromFirestore(parent);
            }
          } else {
            documentAbsent = true;
          }
          remoteReadSucceeded = true;
        } catch (err) {
          this._reportError(err, `lecture du snapshot "${sessionId}"`, 'firestore', 'Lecture de la sauvegarde');
        }
      }

      // Repli LocalStorage si Firestore n'a rien renvoyé ou est indisponible.
      if (!etat || Object.keys(etat).length === 0) {
        try {
          if (typeof localStorage !== 'undefined') {
            const localCamp = localStorage.getItem(`rpg_campaign_${sessionId}`);
            const localSess = localStorage.getItem(`rpg_session_${sessionId}`);
            if (localCamp) {
              const lu = JSON.parse(localCamp);
              // Une enveloppe `{campaign, …}` a longtemps été écrite ici (A2) : elle existe
              // encore chez les utilisateurs, on en extrait la campagne.
              const campObj = lu && !Array.isArray(lu.levels) && lu.campaign ? lu.campaign : lu;
              const sessObj = localSess ? JSON.parse(localSess) : {};
              etat = {
                campaign: campObj,
                activeLevelId: sessObj.activeLevelId,
                selectedTokenId: sessObj.selectedTokenId,
                // Lecture réussie, document inexistant : cette copie n'est partagée avec personne.
                // Une lecture en échec ne dit rien de tel.
                ...(documentAbsent ? { etatPartageAbsent: true } : {}),
              };
            }
          }
        } catch (err) {
          this._reportError(err, `lecture du repli local "${sessionId}"`);
        }
      }

      if (epoch !== this._sessionEpoch) {
        throw new Error('La session a changé pendant la lecture du snapshot');
      }

      const durable = snapshotCursor(/** @type {any} */ (etat).eventCursor);
      const historical = await this._readSnapshotGap(durable);
      if (epoch !== this._sessionEpoch) throw new Error('La session a changé pendant le rattrapage');
      this._loadedSnapshotCursor = durable ?? null;
      this._snapshotCursorTrusted = remoteReadSucceeded;
      this._integratedEventCursor = durable === undefined ? this._joinEventCursor : durable;
      this._eventBuffer = historical.concat(this._eventBuffer);
      if (this._liveQuery) await this._activateRetentionClient(epoch);

      // La continuation de `await snapshot()` applique l'état complet avant que ce timer
      // ne vide les deltas reçus pendant sa lecture.
      setTimeout(() => this._activateBufferedEvents(epoch), 0);
      return etat;
    })();
    // ⛔ Ne mémoïser que le succès. Un rejet mémoïsé figerait `_deliveryState` à `'buffering'`
    // pour toujours : les événements s'empileraient dans `_eventBuffer` sans jamais être
    // livrés, et tout `snapshot()` ultérieur rendrait le même rejet. Un appel suivant doit
    // pouvoir retenter.
    const enCours = this._snapshotPromise;
    enCours.catch(() => {
      // Comparaison d'identité : une resynchro a pu remplacer la promesse entre-temps.
      if (this._snapshotPromise === enCours) this._snapshotPromise = null;
    });
    return enCours;
  }

  /**
   * Recharge les mutations conservées entre la dernière sauvegarde et l'ouverture du canal.
   * Un repère absent désigne un ancien instantané dont la frontière reste inconnue.
   * @param {string|null|undefined} durable
   * @returns {Promise<{key: string, event: NetEvent}[]>}
   */
  async _readSnapshotGap(durable) {
    const tail = this._joinEventCursor;
    if (durable === undefined || !tail || (durable && durable >= tail) || !this._liveQuery) return [];
    const eventsRef = this._liveQuery.ref;
    const range = durable === null ? query(eventsRef, orderByKey(), endAt(tail))
      : query(eventsRef, orderByKey(), startAfter(durable), endAt(tail));
    const children = await get(range);
    /** @type {{key: string, event: NetEvent}[]} */
    const historical = [];
    children.forEach((child) => {
      const event = decodeEventFromRtdb(child.val());
      if (child.key && event?.type && !LIVE_ONLY_EVENTS.has(event.type)) {
        historical.push({ key: child.key, event: { ...event, recovered: true } });
      }
    });
    return historical;
  }

  /** Repère à capturer en même temps que l'état de la campagne. */
  getSnapshotEventCursor() {
    return this._snapshotCursorTrusted && (this._deliveryState === 'live' || this._deliveryState === 'draining')
      ? this._integratedEventCursor : undefined;
  }

  /**
   * Persiste le document de campagne dans Firestore et LocalStorage (repli).
   *
   * @param {object} campaignData
   * @returns {Promise<void>}
   */
  async saveSnapshot(campaignData) {
    if (!this._sessionId) {
      throw new Error('Transport non connecté');
    }
    const sessionId = this._sessionId;
    if (!campaignData || typeof campaignData !== 'object') {
      throw new Error('Snapshot invalide pour sauvegarde');
    }
    if (!Object.hasOwn(campaignData, 'eventCursor')) {
      campaignData = { ...campaignData, eventCursor: this.getSnapshotEventCursor() };
    }
    assertNoTransientAssetUrls(campaignData, 'snapshot');

    // Le diagnostic global v2 reste utile à la migration, mais il ne doit plus refuser une
    // campagne v3 répartie : ce sont les pré-vols par document de splitSnapshotForFirestoreV3
    // qui décident de chaque écriture réelle.
    measureFirestoreSnapshot(campaignData, this._sessionId);
    // Pré-vol pur avant toute construction de référence ou transaction SDK. La révision 0
    // n'est qu'un gabarit de taille ; le callback transactionnel recalcule ensuite la révision
    // monotone réelle et le plafond avec le parent courant.
    splitSnapshotForFirestoreV3(campaignData, sessionId, 0);

    // Les URL HTTP(S) persistantes sont conservées dans le repli local.
    if (typeof localStorage !== 'undefined') {
      try {
        // ⛔ La campagne NUE, jamais l'enveloppe `{campaign, activeLevelId, …}` (audit du
        // 22/09, A2) : cette clé est partagée avec `store.saveToLocalStorage`, qui y écrit la
        // campagne nue et la relit comme telle. L'enveloppe, écrite 250 ms après le store,
        // rendait la copie illisible au F5 sans Firestore — puis la faisait effacer.
        const enveloppe = /** @type {{campaign?: unknown}} */ (campaignData);
        const campagneNue = enveloppe.campaign && typeof enveloppe.campaign === 'object'
          ? enveloppe.campaign
          : campaignData;
        localStorage.setItem(`rpg_campaign_${this._sessionId}`, JSON.stringify(campagneNue));
      } catch (err) {
        this._reportError(err, `écriture du repli local "${this._sessionId}"`);
      }
    }

    // Firestore v3 répartit les étages et pions. Le parent et toutes ses parties sont écrits
    // dans la même transaction optimiste : aucune révision partielle ne devient visible.
    if (this._firestore) {
      try {
        const parentRef = doc(this._firestore, 'campaigns', sessionId);
        const written = await runFirestoreTransaction(this._firestore, async (transaction) => {
          // Toutes les lectures précèdent les écritures. Firestore rejoue le callback si le
          // parent change : les suppressions et la révision sont donc dérivées de la version
          // réellement validée, jamais d'une énumération périmée de sous-collection.
          const previousParentSnap = await transaction.get(parentRef);
          const existingParent = previousParentSnap.exists() ? previousParentSnap.data() : null;
          const previousCursor = snapshotCursor(existingParent?.eventCursor);
          const writingCursor = snapshotCursor(/** @type {any} */ (campaignData).eventCursor);
          if (previousCursor && (!writingCursor || previousCursor > writingCursor)) {
            throw new Error('Sauvegarde dépassée par un état qui intègre des événements plus récents');
          }
          const v3 = splitSnapshotForFirestoreV3(
            campaignData,
            sessionId,
            nextFirestoreV3Revision(existingParent)
          );
          const oldLevelIds = existingParent?.schemaVersion === FIRESTORE_V3_SCHEMA_VERSION
            ? existingParent.levelIds : [];
          const oldTokenIds = existingParent?.schemaVersion === FIRESTORE_V3_SCHEMA_VERSION
            ? existingParent.tokenIds : [];
          if (!Array.isArray(oldLevelIds) || !Array.isArray(oldTokenIds) ||
              oldLevelIds.some((id) => typeof id !== 'string') || oldTokenIds.some((id) => typeof id !== 'string')) {
            throw new Error('Parent Firestore v3 corrompu : listes d’identifiants invalides');
          }
          const knownLevelIds = new Set(v3.levels.map((entry) => entry.id));
          const knownTokenIds = new Set(v3.tokens.map((entry) => entry.id));
          const deletes = [
            ...oldLevelIds.filter((id) => !knownLevelIds.has(id)).map((id) => doc(parentRef, 'levels', id)),
            ...oldTokenIds.filter((id) => !knownTokenIds.has(id)).map((id) => doc(parentRef, 'tokens', id)),
          ];
          const operations = 2 + v3.levels.length + v3.tokens.length + deletes.length;
          if (operations > FIRESTORE_BATCH_MAX_OPERATIONS) {
            throw new Error(`Snapshot v3 trop fragmenté : ${operations} opérations (dont suppressions) dépassent ${FIRESTORE_BATCH_MAX_OPERATIONS}.`);
          }
          // Une sauvegarde concurrente peut avoir déjà posé le parent v3 tout en laissant le
          // secours v2 en attente de nettoyage. Il doit alors survivre aussi à cette révision.
          const mustPreserveV2 = existingParent?.campaign && typeof existingParent.campaign === 'object';
          // Seuls les documents modifiés sont réécrits (C7) ; le parent annonce la révision de chacun.
          const plan = planFirestoreV3Write(existingParent, v3);
          const parentForBatch = mustPreserveV2
            ? createFirestoreV3TransitionParent(existingParent, plan.parent)
            : plan.parent;
          const parentMeasure = measureFirestoreDocument(parentForBatch, `campaigns/${sessionId}`);
          if (parentMeasure.severity === 'error') throw new Error(parentMeasure.message);
          for (const entry of plan.levels) transaction.set(doc(parentRef, 'levels', entry.id), entry.data);
          for (const entry of plan.tokens) transaction.set(doc(parentRef, 'tokens', entry.id), entry.data);
          transaction.set(doc(parentRef, 'state', 'current'), v3.state);
          for (const entry of deletes) transaction.delete(entry);
          transaction.set(parentRef, parentForBatch);
          return { v3, mustPreserveV2 };
        });
        const v3 = written.v3;
        const mustPreserveV2 = written.mustPreserveV2;

        if (mustPreserveV2) {
          // Déletion ciblée et conditionnelle : une écriture concurrente laisse le secours v2.
          await runFirestoreTransaction(this._firestore, async (transaction) => {
            const current = await transaction.get(parentRef);
            if (!current.exists()) throw new Error('Transition v3 interrompue avant le nettoyage');
            const currentParent = current.data();
            // Une révision plus récente possède son propre nettoyage conditionnel. Ne jamais
            // supprimer son secours v2 avec la révision qui vient d'être remplacée.
            if (currentParent.schemaVersion !== FIRESTORE_V3_SCHEMA_VERSION || currentParent.revision !== v3.parent.revision) return;
            transaction.update(parentRef, {
              campaign: deleteField(),
              migration: deleteField(),
            });
          });
        }
      } catch (err) {
        this._reportError(err, `sauvegarde du snapshot "${this._sessionId}"`, 'firestore', 'Sauvegarde');
        throw err;
      }
    }
  }

  /** @param {import('../core/types.js').SyncIncident[]} incidents */
  async saveTabletDiagnostics(incidents) {
    if (!this._db || !this._sessionId || this._role !== 'players') throw new Error('Tablette déconnectée');
    await set(ref(this._db, `session/${this._sessionId}/tabletDiagnostics`), incidents);
  }

  /** @param {(incidents: unknown) => void} handler */
  watchTabletDiagnostics(handler) {
    if (!this._db || !this._sessionId || this._role !== 'gm') return () => {};
    return onValue(ref(this._db, `session/${this._sessionId}/tabletDiagnostics`), (value) => handler(value.val()));
  }

  /**
   * Diagnostic sans écriture, destiné à l'interface avant une sauvegarde planifiée.
   *
   * @param {object} campaignData
   */
  getSnapshotSizeDiagnostic(campaignData) {
    assertNoTransientAssetUrls(campaignData, 'snapshot');
    try {
      const { diagnostics } = splitSnapshotForFirestoreV3(
        campaignData,
        this._sessionId || 'measure',
        0
      );
      const warningDocuments = diagnostics.filter((entry) => entry.severity === 'warning');
      const largest = diagnostics.reduce(
        (current, entry) => entry.conservativeBytes > current.conservativeBytes ? entry : current,
        { path: '', severity: 'ok', conservativeBytes: 0 }
      );
      return {
        documents: diagnostics,
        conservativeBytes: largest.conservativeBytes,
        severity: warningDocuments.length > 0 ? 'warning' : 'ok',
        message: warningDocuments.length > 0
          ? `Snapshot Firestore v3 : ${warningDocuments.length} document(s) proche(s) du plafond ; ` +
            `le plus volumineux est ${largest.path} (${formatKib(largest.conservativeBytes)}).`
          : `Snapshot Firestore v3 : ${diagnostics.length} documents ; le plus volumineux est ` +
            `${largest.path} (${formatKib(largest.conservativeBytes)}).`,
      };
    } catch (error) {
      return {
        documents: [],
        conservativeBytes: 0,
        severity: 'error',
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Publie la présence du client local dans la session.
   *
   * @param {{ role?: 'gm'|'players', build: number, label: string }} presenceData
   * @returns {Promise<void>}
   */
  async publishPresence(presenceData) {
    if (!this._db || !this._sessionId) {
      throw new Error('Transport non connecté');
    }
    if (
      !presenceData ||
      !Number.isSafeInteger(presenceData.build) ||
      typeof presenceData.label !== 'string'
    ) {
      throw new Error('Présence invalide (build entier et label requis)');
    }
    const presenceRef = ref(this._db, `session/${this._sessionId}/presence/${this._clientId}`);
    const payload = /** @type {{ role: 'gm'|'players', build: number, label: string }} */ ({
      role: presenceData.role || this._role || 'players',
      build: presenceData.build,
      label: presenceData.label,
    });
    if (payload.role !== 'gm' && payload.role !== 'players') {
      throw new Error('Présence invalide (role attendu : "gm" ou "players")');
    }

    if (this._presenceHeartbeat) clearInterval(this._presenceHeartbeat);
    this._presenceVisibilityCleanup?.();
    this._trackServerTimeOffset();

    const disconnectRegistration = onDisconnect(presenceRef);
    try {
      // Enregistrer la suppression avant l'écriture ferme la fenêtre où un client pourrait
      // disparaître en laissant une présence fantôme.
      await disconnectRegistration.remove();
      // `at` est daté par le SERVEUR, jamais par l'horloge locale.
      //
      // Auparavant : `at: Date.now()`. La péremption se calcule chez le lecteur par
      // `Date.now() - at > 90 s` — donc en comparant deux horloges différentes. Une tablette
      // en avance de quelques minutes produisait un `at` dans le futur, un âge négatif, et
      // une présence qui **ne périmait jamais** : un écran éteint depuis des jours
      // continuait d'annoncer sa build et de déclencher une alerte d'écart insoluble.
      await set(presenceRef, { ...payload, at: serverTimestamp() });
    } catch (err) {
      this._reportError(err, 'publication de la présence');
      throw err;
    }
    this._presenceRef = presenceRef;
    this._presenceOnDisconnect = disconnectRegistration;
    this._presencePayload = payload;

    const refreshPresence = () => {
      if (!this._presenceRef || !this._presencePayload) return;
      set(this._presenceRef, { ...this._presencePayload, at: serverTimestamp() }).catch((err) =>
        this._reportError(err, 'rafraîchissement de la présence')
      );
    };

    // Un onglet en arrière-plan continue de battre : les navigateurs bornent les minuteries
    // masquées à environ une par minute, ce qui reste sous les 90 s de péremption. Un vieil
    // onglet oublié sur un appareil quelconque tenait donc la session en alerte permanente,
    // sans que personne ne regarde son écran.
    //
    // La présence décrit les écrans **en service**, pas les onglets qui existent : masqué,
    // ce client cesse de battre et se périme comme il se doit ; revenu au premier plan, il
    // se réannonce immédiatement.
    const startHeartbeat = () => {
      if (this._presenceHeartbeat) return;
      this._presenceHeartbeat = setInterval(refreshPresence, PRESENCE_HEARTBEAT_MS);
    };
    const stopHeartbeat = () => {
      if (!this._presenceHeartbeat) return;
      clearInterval(this._presenceHeartbeat);
      this._presenceHeartbeat = null;
    };
    const onVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden) {
        stopHeartbeat();
      } else {
        refreshPresence();
        startHeartbeat();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
      this._presenceVisibilityCleanup = () =>
        document.removeEventListener('visibilitychange', onVisibilityChange);
      if (document.hidden) return;
    }
    startHeartbeat();
  }

  /**
   * Suit le décalage entre l'horloge du serveur et l'horloge locale.
   *
   * Firebase expose `.info/serverTimeOffset` précisément pour cela. Il sert à reconvertir les
   * `at` datés par le serveur vers l'horloge du lecteur, de sorte que la péremption d'une
   * présence se calcule dans un seul et même référentiel.
   *
   * @private
   */
  _trackServerTimeOffset() {
    if (!this._db || this._serverTimeOffsetTracked) return;
    this._serverTimeOffsetTracked = true;
    const offsetRef = ref(this._db, '.info/serverTimeOffset');
    onValue(offsetRef, (snapshot) => {
      const value = snapshot.val();
      this._serverTimeOffset = typeof value === 'number' && Number.isFinite(value) ? value : 0;
      this._serverTimeOffsetReady = true;
    });
  }

  /**
   * S'abonne aux enregistrements de présence de la session.
   *
   * @param {(presences: Record<string, any>) => void} handler
   * @returns {() => void} Désabonnement
   */
  subscribePresence(handler) {
    if (!this._db || !this._sessionId) {
      throw new Error('Transport non connecté');
    }
    if (typeof handler !== 'function') {
      throw new Error('Le handler de présence doit être une fonction');
    }
    this._trackServerTimeOffset();
    const presenceRef = ref(this._db, `session/${this._sessionId}/presence`);
    const unsubscribe = onValue(
      presenceRef,
      (snap) => {
        const val = snap.val() || {};
        // Les `at` arrivent dans le référentiel du serveur ; on les ramène à l'horloge du
        // lecteur ici, à la frontière du transport. Au-delà, le reste du code ne connaît
        // qu'un seul temps, le sien, et `Date.now() - at` redevient un âge réel.
        /** @type {Record<string, any>} */
        const normalized = {};
        for (const [clientId, entry] of Object.entries(/** @type {object} */ (val))) {
          const raw = /** @type {any} */ (entry);
          normalized[clientId] =
            raw && typeof raw.at === 'number'
              ? { ...raw, at: raw.at - this._serverTimeOffset }
              : raw;
        }
        handler(normalized);
      },
      (err) => this._reportError(err, 'écoute de la présence')
    );
    this._presenceUnsubscribers.add(unsubscribe);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      this._presenceUnsubscribers.delete(unsubscribe);
      unsubscribe();
    };
  }

  /**
   * Partage une image avec les joueurs — chantier C-13. Écrit le nœud d'état
   * `session/{sessionId}/sharedImage`, et **remplace** l'image précédente s'il y en avait une.
   *
   * ⛔ Ni événement, ni instantané Firestore, ni `assertNoTransientAssetUrls` : l'image est un
   * `data:` **par construction**, elle transite le temps de l'affichage et rien ne l'enregistre.
   *
   * ⛔ La promesse NE REJETTE JAMAIS, comme `publish` — cf. `PublishResult` dans Transport.js.
   *
   * @param {SharedImage} image
   * @returns {Promise<import('./Transport.js').PublishResult>}
   */
  async shareImage(image) {
    try {
      if (!this._db || !this._sessionId) {
        throw new Error('Transport non connecté');
      }
      if (!isValidSharedImage(image)) {
        throw new Error('Image partagée invalide (id, dataUrl data:image/, width, height, at requis)');
      }
      await set(ref(this._db, `session/${this._sessionId}/sharedImage`), {
        id: image.id,
        dataUrl: image.dataUrl,
        width: image.width,
        height: image.height,
        at: image.at,
      });
    } catch (err) {
      return { ok: false, error: this._reportError(err, 'partage d\'image') };
    }
    return { ok: true };
  }

  /**
   * Ferme l'image partagée **si c'est encore celle-là** — chantier C-13.
   *
   * ⭐ Transaction et non `remove` : une croix touchée sur une image que le MJ vient de remplacer
   * effacerait sinon la nouvelle. La décision est `decideSharedImageClose`, pure et testée.
   *
   * ⛔ La promesse NE REJETTE JAMAIS, comme `publish`.
   *
   * @param {string} id identifiant de l'image que l'on ferme
   * @returns {Promise<import('./Transport.js').PublishResult>}
   */
  async closeSharedImage(id) {
    try {
      if (!this._db || !this._sessionId) {
        throw new Error('Transport non connecté');
      }
      if (typeof id !== 'string' || !id) {
        throw new Error('Identifiant d\'image partagée requis');
      }
      await runTransaction(ref(this._db, `session/${this._sessionId}/sharedImage`), (current) =>
        decideSharedImageClose(current, id)
      );
    } catch (err) {
      return { ok: false, error: this._reportError(err, 'fermeture de l\'image partagée') };
    }
    return { ok: true };
  }

  /**
   * Suit l'image partagée de la session — chantier C-13. Le callback reçoit l'image courante, ou
   * `null` quand il n'y en a pas ; il est rappelé à chaque partage, remplacement et fermeture, et
   * dès l'abonnement : c'est ce qui fait revenir une image ouverte après un F5.
   *
   * Une valeur de forme inattendue est rendue comme une absence, et signalée.
   *
   * @param {(image: SharedImage|null) => void} callback
   * @returns {() => void} Désabonnement
   */
  subscribeSharedImage(callback) {
    if (!this._db || !this._sessionId) {
      throw new Error('Transport non connecté');
    }
    if (typeof callback !== 'function') {
      throw new Error('Le callback d\'image partagée doit être une fonction');
    }
    const imageRef = ref(this._db, `session/${this._sessionId}/sharedImage`);
    const unsubscribe = onValue(
      imageRef,
      (snap) => {
        const val = snap.val();
        if (val === null || val === undefined) {
          callback(null);
          return;
        }
        if (!isValidSharedImage(val)) {
          console.warn('FirebaseTransport : image partagée de forme inattendue, ignorée');
          callback(null);
          return;
        }
        callback(val);
      },
      (err) => this._reportError(err, 'écoute de l\'image partagée')
    );
    this._sharedImageUnsubscribers.add(unsubscribe);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      this._sharedImageUnsubscribers.delete(unsubscribe);
      unsubscribe();
    };
  }

  /**
   * Suit l'état de connexion pour réarmer le filet serveur à chaque reconnexion. Chaque publication
   * réarme aussi onDisconnect juste avant l'écriture, ce qui ferme la course entre cet écouteur et
   * un geste immédiatement après le retour du réseau.
   * @private
   * @param {number} epoch
   */
  _watchMovePreviewConnection(epoch) {
    if (!this._db) return;
    this._movePreviewConnectionUnsubscribe?.();
    this._movePreviewWasConnected = null;
    this._movePreviewConnectionUnsubscribe = onValue(
      ref(this._db, '.info/connected'),
      (snap) => {
        if (epoch !== this._sessionEpoch) return;
        const connected = snap.val() === true;
        const wasConnected = this._movePreviewWasConnected;
        this._movePreviewWasConnected = connected;
        if (!connected) {
          if (wasConnected === true) {
            this._movePreviewNetworkGeneration += 1;
            if (this._movePreviewActivePlanId) {
              this._rememberClosedMovePlan(this._movePreviewActivePlanId);
              this._movePreviewActivePlanId = null;
            }
            this._emitConnectivity(false);
          }
          return;
        }
        if (wasConnected !== false) return;
        this._emitConnectivity(true);
        const sessionId = this._sessionId;
        const clientId = this._clientId;
        const db = this._db;
        void this._queueMovePreviewWork(async () => {
          if (epoch !== this._sessionEpoch || !db || !sessionId || !clientId ||
              db !== this._db || sessionId !== this._sessionId || clientId !== this._clientId) return;
          const previewRef = ref(db, `session/${sessionId}/movePreviews/${clientId}`);
          await onDisconnect(previewRef).remove();
          if (epoch !== this._sessionEpoch || db !== this._db ||
              sessionId !== this._sessionId || clientId !== this._clientId) return;
          // Un aperçu préparé avant la coupure n'est jamais repris après reconnexion.
          await remove(previewRef);
        }).catch((err) => this._reportError(err, 'réarmement des aperçus de déplacement'));
      },
      (err) => this._reportError(err, 'connexion des aperçus de déplacement')
    );
  }

  /** @private @template T @param {() => Promise<T>} work @returns {Promise<T>} */
  _queueMovePreviewWork(work) {
    const result = this._movePreviewWriteQueue.then(work, work);
    this._movePreviewWriteQueue = result.catch(() => {});
    return result;
  }

  /** @private @param {string} planId */
  _rememberClosedMovePlan(planId) {
    this._movePreviewClosedPlanIds.add(planId);
    if (this._movePreviewClosedPlanIds.size > 64) {
      const oldest = this._movePreviewClosedPlanIds.values().next().value;
      if (oldest) this._movePreviewClosedPlanIds.delete(oldest);
    }
  }

  /**
   * Publie/remplace l'aperçu éphémère de ce client. Les opérations du client sont sérialisées ;
   * une ancienne révision ne peut donc pas écraser la suivante. Aucun événement de campagne n'est
   * créé et aucune donnée de l'aperçu n'entre dans l'instantané.
   * @param {MovePreview} preview
   * @returns {Promise<import('./Transport.js').PublishResult>}
   */
  async publishMovePreview(preview) {
    try {
      if (!this._db || !this._sessionId || !this._clientId) throw new Error('Transport non connecté');
      if (!isValidMovePreview(preview)) throw new Error('Aperçu de déplacement invalide');
      const sessionId = this._sessionId;
      const clientId = this._clientId;
      const db = this._db;
      const epoch = this._sessionEpoch;
      const networkGeneration = this._movePreviewNetworkGeneration;
      if (this._movePreviewWasConnected === false) throw new Error('Transport RTDB hors ligne');
      const isCurrent = () => epoch === this._sessionEpoch && db === this._db && sessionId === this._sessionId &&
        clientId === this._clientId && networkGeneration === this._movePreviewNetworkGeneration &&
        !this._movePreviewClosedPlanIds.has(preview.planId);
      await this._queueMovePreviewWork(async () => {
        if (epoch !== this._sessionEpoch || sessionId !== this._sessionId || clientId !== this._clientId || !db) {
          throw new Error('La session a changé avant la publication de l’aperçu');
        }
        if (!isCurrent()) {
          throw new Error('Préparation périmée avant la publication de l’aperçu');
        }
        const previewRef = ref(db, `session/${sessionId}/movePreviews/${clientId}`);
        // La requête serveur doit être confirmée avant toute écriture ; ainsi le serveur retirera
        // ce nœud si le client disparaît brutalement.
        await onDisconnect(previewRef).remove();
        if (!isCurrent()) {
          throw new Error('Préparation périmée avant la publication de l’aperçu');
        }
        const result = await runTransaction(previewRef, (current) => {
          if (!isCurrent()) return undefined;
          if (
            current &&
            current.planId === preview.planId &&
            Number.isSafeInteger(current.revision) &&
            current.revision >= preview.revision
          ) return undefined;
          return {
            planId: preview.planId,
            revision: preview.revision,
            levelId: preview.levelId,
            tokenId: preview.tokenId,
            start: preview.start,
            path: preview.path,
            destination: preview.destination,
            remaining: preview.remaining,
          };
        });
        if (!isCurrent()) {
          throw new Error('Préparation périmée après la publication de l’aperçu');
        }
        if (!result.committed) throw new Error('Révision d’aperçu déjà dépassée');
        this._movePreviewActivePlanId = preview.planId;
      });
      return { ok: true };
    } catch (err) {
      // Préparation close entre-temps (trajet validé ou annulé) : l'aperçu n'a plus d'objet, et
      // `clearMovePreview`, en file derrière lui, retire ce qui aurait pu partir. Le signaler
      // peignait « Erreur réseau » sur la tablette après un déplacement réussi (recette G-7/G-8
      // du 09/12/2026) : le résultat dit « rien publié », les handlers d'erreur n'en savent rien.
      if (this._movePreviewClosedPlanIds.has(preview?.planId)) {
        return { ok: false, error: err instanceof Error ? err : new Error(String(err)) };
      }
      return { ok: false, error: this._reportError(err, 'publication de l’aperçu de déplacement') };
    }
  }

  /**
   * Retire l'aperçu seulement s'il appartient toujours à `planId`, afin qu'une fermeture tardive
   * ne supprime pas un trajet remplacé.
   * @param {string} planId
   * @returns {Promise<import('./Transport.js').PublishResult>}
   */
  async clearMovePreview(planId) {
    try {
      if (!this._db || !this._sessionId || !this._clientId) throw new Error('Transport non connecté');
      if (!isMovePreviewId(planId)) throw new Error('Identifiant de préparation invalide');
      const sessionId = this._sessionId;
      const clientId = this._clientId;
      const epoch = this._sessionEpoch;
      this._rememberClosedMovePlan(planId);
      await this._queueMovePreviewWork(async () => {
        if (epoch !== this._sessionEpoch || sessionId !== this._sessionId || clientId !== this._clientId || !this._db) {
          throw new Error('La session a changé avant le retrait de l’aperçu');
        }
        await runTransaction(
          ref(this._db, `session/${sessionId}/movePreviews/${clientId}`),
          (current) => decideMovePreviewClear(current, planId)
        );
        if (this._movePreviewActivePlanId === planId) this._movePreviewActivePlanId = null;
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: this._reportError(err, 'retrait de l’aperçu de déplacement') };
    }
  }

  /**
   * Abonne au dictionnaire des préparations actives, dès la première lecture puis à chaque
   * changement. Les entrées mal formées sont ignorées sans interrompre les autres clients.
   * @param {(previews: Record<string, MovePreview>) => void} callback
   * @returns {() => void}
   */
  subscribeMovePreviews(callback) {
    if (!this._db || !this._sessionId) throw new Error('Transport non connecté');
    if (typeof callback !== 'function') throw new Error('Le callback d’aperçus doit être une fonction');
    const previewsRef = ref(this._db, `session/${this._sessionId}/movePreviews`);
    const unsubscribe = onValue(
      previewsRef,
      (snap) => {
        /** @type {Record<string, MovePreview>} */
        const previews = {};
        const raw = snap.val();
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          for (const [clientId, preview] of Object.entries(raw)) {
            if (!isRtdbKey(clientId) || !isValidMovePreview(preview)) {
              console.warn('FirebaseTransport : aperçu de déplacement invalide ignoré');
              continue;
            }
            previews[clientId] = preview;
          }
        }
        callback(previews);
      },
      (err) => this._reportError(err, 'écoute des aperçus de déplacement')
    );
    this._movePreviewUnsubscribers.add(unsubscribe);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      this._movePreviewUnsubscribers.delete(unsubscribe);
      unsubscribe();
    };
  }

  /**
   * Identifiant unique du client connecté courant.
   * @returns {string|null}
   */
  getClientId() {
    return this._clientId;
  }

  /**
   * Permet à l'application d'ignorer l'écho réseau d'une mutation déjà appliquée localement.
   * Les anciens événements sans `clientId` restent compatibles et retournent `false`.
   *
   * @param {NetEvent & { clientId?: string }} event
   * @returns {boolean}
   */
  isOwnEvent(event) {
    return Boolean(this._clientId && event?.clientId === this._clientId);
  }

  /**
   * Lit un ensemble fini de sessions nommées. Il n'existe volontairement aucune variante
   * sans argument : les règles actuelles accordent l'accès sous `/session/$sessionId`, pas
   * la lecture globale de `/session` qui serait nécessaire pour énumérer toute la base.
   *
   * @param {string[]} sessionIds
   * @returns {Promise<Array<{ sessionId: string, hasEvents: boolean, latestEventKey: string|null, activeRetentionClients: string[], retentionBlocked: boolean }>>}
   */
  async inspectSessions(sessionIds) {
    if (!this._db) throw new Error('Transport non connecté');
    const db = /** @type {import('firebase/database').Database} */ (this._db);
    const ids = normalizeExplicitSessionIds(sessionIds);
    const serverNow = this._serverTimeOffsetReady ? Date.now() + this._serverTimeOffset : null;
    return Promise.all(
      ids.map(async (sessionId) => {
        const eventsRef = ref(db, `session/${sessionId}/events`);
        const [lastEvent, clients, presences] = await Promise.all([
          get(query(eventsRef, orderByKey(), limitToLast(1))),
          get(ref(db, `session/${sessionId}/retentionClients`)),
          get(ref(db, `session/${sessionId}/presence`)),
        ]);
        /** @type {string|null} */
        let latestEventKey = null;
        lastEvent.forEach((child) => {
          latestEventKey = child.key ?? null;
          return true;
        });
        const status = getAcknowledgedEventFrontier(clients.val(), serverNow, presences.val());
        return {
          sessionId,
          hasEvents: lastEvent.exists(),
          latestEventKey,
          activeRetentionClients: status.activeClientIds,
          retentionBlocked: status.blocked,
        };
      })
    );
  }

  /**
   * Purge un canal explicitement choisi, seulement après une inspection et une confirmation.
   * Le dry-run est le défaut. Une session avec un client actif n'est jamais forcée par cette
   * API ; il faut la laisser se déconnecter puis relancer l'inspection.
   *
   * @param {string} sessionId
   * @param {{ dryRun?: boolean, confirm?: boolean }} [options]
   * @returns {Promise<{ sessionId: string, dryRun: boolean, hasEvents: boolean, purged: boolean, retained?: number, activeRetentionClients: string[], retentionBlocked: boolean }>}
   */
  async purgeSessionEvents(sessionId, options = {}) {
    const [inspection] = await this.inspectSessions([sessionId]);
    const dryRun = options.dryRun !== false;
    if (inspection.retentionBlocked || inspection.activeRetentionClients.length > 0) {
      throw new Error(
        `Session "${sessionId}" encore active (${inspection.activeRetentionClients.join(', ')}) : purge refusée`
      );
    }
    if (dryRun) return { ...inspection, dryRun: true, purged: false };
    if (options.confirm !== true) {
      throw new Error('Confirmation explicite requise : passer { confirm: true, dryRun: false }');
    }

    // Le contrôle ci-dessus est informatif. La décision destructive est reprise dans une
    // transaction au niveau de la session : l'arrivée d'une lease `joining`, d'un curseur ou
    // d'une présence entre l'inspection et la suppression fait recommencer puis avorter la
    // transaction. Il n'existe ainsi aucune fenêtre check-then-delete.
    const db = /** @type {import('firebase/database').Database} */ (this._db);
    const sessionRef = ref(db, `session/${sessionId}`);
    const serverNow = this._serverTimeOffsetReady ? Date.now() + this._serverTimeOffset : null;
    let transactionStatus = {
      frontier: /** @type {string|null} */ (null),
      activeClientIds: /** @type {string[]} */ ([]),
      blocked: true,
    };
    let hadEvents = false;
    let retained = 0;
    let removed = 0;
    try {
      const saved = this._firestore ? await getDocFromServer(doc(this._firestore, 'campaigns', sessionId)) : null;
      const durable = snapshotCursor(saved?.data()?.eventCursor);
      const result = await runTransaction(
        sessionRef,
        (/** @type {any} */ current) => {
          if (!current || typeof current !== 'object') {
            transactionStatus = { frontier: null, activeClientIds: [], blocked: false };
            hadEvents = false;
            retained = 0;
            removed = 0;
            return current;
          }
          transactionStatus = getAcknowledgedEventFrontier(
            current.retentionClients,
            serverNow,
            current.presence
          );
          if (transactionStatus.blocked || transactionStatus.activeClientIds.length > 0) {
            return; // `undefined` annule la transaction sans écrire.
          }
          const events = Object.entries(current.events ?? {});
          // Les sessions historiques sans repère conservent le ménage explicite existant.
          // Avec repère, la purge garde les mutations que la prochaine reprise doit lire.
          const keep = durable === undefined ? [] : events.filter(([key, raw]) => {
            const event = decodeEventFromRtdb(raw);
            return (!durable || key > durable) && event?.type && !LIVE_ONLY_EVENTS.has(event.type);
          });
          hadEvents = events.length > 0;
          retained = keep.length;
          removed = events.length - keep.length;
          return { ...current, events: retained ? Object.fromEntries(keep) : null };
        },
        { applyLocally: false }
      );
      if (!result.committed) {
        const clients = transactionStatus.activeClientIds.join(', ');
        const detail = clients
          ? `clients actifs : ${clients}`
          : 'barrière de rétention incomplète ou horloge serveur indisponible';
        throw new Error(`Session "${sessionId}" non purgeable (${detail})`);
      }
      return {
        sessionId,
        dryRun: false,
        hasEvents: hadEvents,
        purged: removed > 0,
        retained,
        activeRetentionClients: [],
        retentionBlocked: false,
      };
    } catch (err) {
      this._reportError(err, `purge des événements "${sessionId}"`);
      throw err;
    }
  }

  /**
   * Compatibilité avec le geste de fin de séance historique. Cette variante ne peut vider
   * que la session courante et reste refusée tant qu'un autre consommateur est actif.
   *
   * @returns {Promise<void>}
   */
  async purgeEvents() {
    if (!this._sessionId || !this._clientId) throw new Error('Transport non connecté');
    const sessionId = this._sessionId;
    // Le demandeur déclare explicitement ne plus avoir besoin du flux ; les autres traces,
    // elles, restent une barrière infranchissable. Le transport cesse aussi d'écouter : un
    // consommateur vivant sans lease ne doit jamais subsister après un geste de purge.
    await this._releaseRetentionClient();
    await this._releasePresenceClient();
    this.disconnect();
    await this.purgeSessionEvents(sessionId, { dryRun: false, confirm: true });
  }

  /**
   * Retire la trace locale tout en gardant le transport connect\u00e9 pour l'inspection/purge de
   * fin de s\u00e9ance. La suppression distante pr\u00e9c\u00e8de l'annulation de onDisconnect.
   *
   * @private
   * @param {{ annulerFilet?: boolean }} [options] `annulerFilet: false` pendant une RESYNCHRO.
   *   ⛔ Audit du 22/09, C6 : la resynchro n'attend pas ce retrait, et le nouveau bail s'inscrit
   *   sur le MÊME chemin (même `clientId`). Le `cancel()` d'ici partait donc après la nouvelle
   *   inscription et l'annulait — `cancel` agit sur tout le chemin. Le client se déconnectait
   *   ensuite sans que son bail disparaisse, et ce fantôme bloquait la purge 120 s. Le filet de
   *   l'ancien bail n'a pas besoin d'être annulé : il supprime le même nœud que le nouveau.
   * @returns {Promise<void>}
   */
  async _releaseRetentionClient(options = {}) {
    const annulerFilet = options.annulerFilet !== false;
    if (this._retentionHeartbeat) {
      clearInterval(this._retentionHeartbeat);
      this._retentionHeartbeat = null;
    }
    if (!this._retentionClientRef) return;
    const clientRef = this._retentionClientRef;
    const disconnectRegistration = this._retentionClientOnDisconnect;
    this._retentionClientRef = null;
    this._retentionClientOnDisconnect = null;
    try {
      await remove(clientRef);
      if (annulerFilet) await disconnectRegistration?.cancel();
    } catch (err) {
      this._reportError(err, 'retrait du curseur de r\u00e9tention \u00e0 la d\u00e9connexion');
      throw err;
    }
  }

  /**
   * @private
   * @returns {Promise<void>}
   */
  async _releasePresenceClient() {
    if (this._presenceHeartbeat) {
      clearInterval(this._presenceHeartbeat);
      this._presenceHeartbeat = null;
    }
    this._presenceVisibilityCleanup?.();
    this._presenceVisibilityCleanup = null;
    if (!this._presenceRef) return;
    const presenceRef = this._presenceRef;
    const disconnectRegistration = this._presenceOnDisconnect;
    this._presenceRef = null;
    this._presenceOnDisconnect = null;
    this._presencePayload = null;
    try {
      await remove(presenceRef);
      await disconnectRegistration?.cancel();
    } catch (err) {
      this._reportError(err, 'retrait de la présence à la déconnexion');
      throw err;
    }
  }

  /** @returns {void} */
  disconnect() {
    this._sessionEpoch += 1;
    this._stopSessionListeners();
    this._subscribers.clear();
    this._eventBuffer = [];
    this._deliveryState = 'inactive';
    this._snapshotPromise = null;
    this._sessionId = null;
    this._role = null;
    this._clientId = null;
  }

  /**
   * Coupe les écouteurs et retire au mieux la présence de la session quittée.
   * @private
   */
  _stopSessionListeners() {
    if (this._liveUnsubscribe) {
      this._liveUnsubscribe();
      this._liveUnsubscribe = null;
    } else if (this._liveQuery) {
      off(this._liveQuery);
    }
    this._liveQuery = null;

    this._movePreviewConnectionUnsubscribe?.();
    this._movePreviewConnectionUnsubscribe = null;
    this._movePreviewWasConnected = null;
    this._movePreviewNetworkGeneration += 1;
    if (this._movePreviewActivePlanId) this._rememberClosedMovePlan(this._movePreviewActivePlanId);
    this._movePreviewActivePlanId = null;
    for (const unsubscribe of this._movePreviewUnsubscribers) unsubscribe();
    this._movePreviewUnsubscribers.clear();
    const oldDb = this._db;
    const oldSessionId = this._sessionId;
    const oldClientId = this._clientId;
    if (oldDb && oldSessionId && oldClientId) {
      void this._queueMovePreviewWork(async () => {
        await runTransaction(ref(oldDb, `session/${oldSessionId}/movePreviews/${oldClientId}`), () => null);
      }).catch((err) => this._reportError(err, 'retrait de l’aperçu à la déconnexion'));
    }

    // `disconnect()` reste synchrone par contrat. Le filet onDisconnect reste arm\u00e9 si le
    // navigateur dispara\u00eet avant que cette suppression au mieux ait atteint le serveur.
    this._releaseRetentionClient().catch((err) =>
      this._reportError(err, 'retrait du curseur de r\u00e9tention \u00e0 la d\u00e9connexion')
    );

    for (const unsubscribe of this._presenceUnsubscribers) unsubscribe();
    this._presenceUnsubscribers.clear();
    for (const unsubscribe of this._sharedImageUnsubscribers) unsubscribe();
    this._sharedImageUnsubscribers.clear();
    if (this._presenceHeartbeat) {
      clearInterval(this._presenceHeartbeat);
      this._presenceHeartbeat = null;
    }
    this._presenceVisibilityCleanup?.();
    this._presenceVisibilityCleanup = null;
    this._releasePresenceClient().catch((err) =>
      this._reportError(err, 'retrait de la présence à la déconnexion')
    );
  }

  /**
   * @private
   * @param {number} epoch
   */
  _activateBufferedEvents(epoch) {
    if (epoch !== this._sessionEpoch || this._deliveryState !== 'buffering') return;
    this._deliveryState = 'draining';
    while (this._eventBuffer.length > 0) {
      const { key, event } = /** @type {{key: string, event: NetEvent}} */ (this._eventBuffer.shift());
      this._deliverEvent(key, event);
    }
    if (this._joinEventCursor && (!this._integratedEventCursor || this._joinEventCursor > this._integratedEventCursor)) {
      this._integratedEventCursor = this._joinEventCursor;
    }
    this._deliveryState = 'live';
  }

  /** @param {string} key @param {NetEvent} event */
  _deliverEvent(key, event) {
    const alreadySaved = this._loadedSnapshotCursor && key <= this._loadedSnapshotCursor;
    if (!alreadySaved || LIVE_ONLY_EVENTS.has(event.type)) this._notifySubscribers(event);
    if (!this._integratedEventCursor || key > this._integratedEventCursor) this._integratedEventCursor = key;
  }

  /**
   * @private
   * @param {NetEvent} event
   */
  _notifySubscribers(event) {
    for (const handler of this._subscribers) {
      try {
        handler(event);
      } catch (err) {
        console.error('Erreur dans un handler de souscription :', err);
      }
    }
  }
}
