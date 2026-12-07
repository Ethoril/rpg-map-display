// @ts-check
/** @typedef {import('../core/types.js').NetEvent} NetEvent */
/** @typedef {import('../core/types.js').SharedImage} SharedImage */
/** @typedef {import('../core/types.js').MovePreview} MovePreview */

/**
 * Issue d'une publication. `ok: false` signifie que RIEN n'est parti sur le canal : événement
 * refusé par une garde, transport non connecté, ou écriture rejetée par le serveur. `error` porte
 * alors la cause, déjà signalée par ailleurs à la console et aux handlers `onError`.
 *
 * ⛔ La promesse rendue par `publish` SE RÉSOUT TOUJOURS — elle ne rejette jamais, et ce n'est pas
 * une négligence à « corriger ». Les appelants sont des dizaines à publier sans `await` ni
 * `.catch` : une promesse qui rejette produirait autant de rejets non rattrapés, donc du bruit
 * sans destinataire. Un résultat résolu laisse savoir celui qui veut savoir, sans rien casser
 * chez les autres.
 *
 * @typedef {{ok: true} | {ok: false, error: Error}} PublishResult
 */

/**
 * Abstraction de synchronisation. L'hébergement devient un choix d'exécution.
 *
 * @typedef {Object} Transport
 * @property {(sessionId: string, role: 'gm'|'players') => Promise<void>} connect
 * @property {(event: NetEvent) => Promise<PublishResult>} publish
 * @property {(handler: (e: NetEvent & {eventId?: string, clientId?: string}) => void) => () => void} subscribe
 * @property {() => Promise<object>} snapshot   état complet — TOUJOURS avant les deltas
 * @property {(snapshot: object) => Promise<void>} [saveSnapshot]
 * @property {() => string|null|undefined} [getSnapshotEventCursor]
 * @property {(incidents: import('../core/types.js').SyncIncident[]) => Promise<void>} [saveTabletDiagnostics]
 * @property {(handler: (incidents: unknown) => void) => () => void} [watchTabletDiagnostics]
 * @property {(event: NetEvent & {eventId?: string, clientId?: string}) => boolean} [isOwnEvent]
 * @property {(handler: (error: unknown) => void) => (() => void)|void} [onError]
 * @property {(handler: (connected: boolean) => void) => () => void} [onConnectivity] bascules
 *   de la connexion temps réel APRÈS une première connexion : `false` quand elle tombe, `true` quand
 *   elle revient. Rien au démarrage. Audit du 08/11, A9 : une coupure ne lève aucune erreur — les
 *   écritures attendent en silence —, c'est donc le seul signal qu'en a l'interface.
 * @property {() => boolean} [mayHaveMissedEvents] le canal a-t-il pu purger des événements non lus.
 *   Calcul à la demande, sans drapeau ni écouteur : un état posé par un écouteur du transport
 *   serait lu par l'application avant d'être écrit dès le deuxième réveil (ordre d'insertion DOM).
 * @property {() => Promise<void>} [resync] rouvre le canal sans changer d'identité de client.
 *   Un appel pendant une resynchro en vol rejoint celle-ci au lieu d'en lancer une seconde.
 * @property {(image: SharedImage) => Promise<PublishResult>} [shareImage] partage d'image (C-13) :
 *   écrit le nœud d'état de l'image partagée, en remplaçant la précédente. Ne rejette jamais.
 * @property {(id: string) => Promise<PublishResult>} [closeSharedImage] efface ce nœud **seulement
 *   s'il porte encore cet `id`** : une fermeture tardive n'emporte pas une image plus récente.
 * @property {(callback: (image: SharedImage|null) => void) => () => void} [subscribeSharedImage]
 *   suit le nœud, dès l'abonnement puis à chaque changement ; rend le désabonnement.
 * @property {(preview: MovePreview) => Promise<PublishResult>} [publishMovePreview]
 *   remplace l'aperçu temporaire de ce client, sans écrire dans la campagne.
 * @property {(planId: string) => Promise<PublishResult>} [clearMovePreview]
 *   retire l'aperçu courant seulement s'il appartient encore à cette préparation.
 * @property {(callback: (previews: Record<string, MovePreview>) => void) => () => void} [subscribeMovePreviews]
 *   suit les aperçus temporaires indexés par clientId ; les entrées invalides sont ignorées.
 * @property {() => string|null} [getClientId]
 * @property {(forcer?: boolean) => Promise<string|null>} [getAccessToken] jeton d'identité de
 *   l'utilisateur connecté, pour les packs externes (I-6, lot L3) ; `forcer` en exige un neuf.
 *   `null` sans utilisateur. Ne rejette jamais.
 * @property {() => void} disconnect
 */
export {}
