// @ts-check

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    FirebaseTransport,
    assertNoNestedArrays,
    assertNoTransientAssetUrls,
    decideSharedImageClose,
    decodeEventFromRtdb,
    decodeSnapshotFromFirestore,
    encodeEventForRtdb,
    encodedJsonByteLength,
    encodeSnapshotForFirestore,
    EVENT_RETENTION_CLIENT_STALE_AFTER_MS,
    FIRESTORE_SNAPSHOT_MAX_BYTES,
    FIRESTORE_SNAPSHOT_WARNING_BYTES,
    getAcknowledgedEventFrontier,
    isRetentionLeaseStale,
    isValidSharedImage,
    isValidMovePreview,
    decideMovePreviewClear,
    measureFirestoreSnapshot,
    normalizeExplicitSessionIds,
    RETENTION_LEASE_SUSPECT_AFTER_MS,
} from '../js/transport/FirebaseTransport.js';
import { LocalSocketTransport } from '../js/transport/LocalSocketTransport.js';
import { createCampaign, TOKEN_IMAGE_MAX_BYTES } from '../js/core/schema.js';
import {
    checkBuildMismatch,
    listBuildMismatches,
    listOtherGmClients,
    clearPresence,
    getPresenceList,
    setPresenceMap,
} from '../js/state/presence.js';

const validConfig = {
    apiKey: 'mock-key',
    authDomain: 'mock.firebaseapp.com',
    databaseURL: 'https://mock.firebaseio.com',
    projectId: 'mock-project',
    appId: 'mock-app',
};

test('la rétention ne franchit que le plus petit curseur confirmé de tous les clients actifs', () => {
    const now = 10_000_000;
    const status = getAcknowledgedEventFrontier(
        {
            mj: { at: now - 1_000, eventCursor: '-key-020' },
            table: { at: now - 2_000, eventCursor: '-key-017' },
            disparu: { at: now - EVENT_RETENTION_CLIENT_STALE_AFTER_MS - 1, eventCursor: '-key-001' },
        },
        now,
        {
            mj: { at: now - 1_000 },
            table: { at: now - 2_000 },
        }
    );

    assert.deepEqual(status, {
        frontier: '-key-017',
        activeClientIds: ['mj', 'table'],
        blocked: false,
    });
});

test('une présence legacy active sans curseur de rétention bloque toute suppression', () => {
    const now = 10_000_000;
    const blocked = getAcknowledgedEventFrontier(
        { nouveau: { at: now, eventCursor: '-key-020' } },
        now,
        {
            nouveau: { at: now },
            ancienClient: { at: now - 1_000 },
        }
    );
    assert.equal(blocked.frontier, null);
    assert.equal(blocked.blocked, true, 'zéro suppression tant que l’ancien client peut recevoir un delta');

    const staleLegacy = getAcknowledgedEventFrontier(
        { nouveau: { at: now, eventCursor: '-key-020' } },
        now,
        { ancienClient: { at: now - EVENT_RETENTION_CLIENT_STALE_AFTER_MS - 1 } }
    );
    assert.equal(staleLegacy.frontier, '-key-020');
    assert.equal(staleLegacy.blocked, false);
});

test('le client soupçonne son bail périmé AVANT que le purgeur ne le sorte de la barrière', () => {
    // L'asymétrie est le cœur du correctif : le purgeur juge sur l'horodatage SERVEUR, le
    // client ne peut dater que la confirmation qu'il reçoit, donc plus tard. À seuils égaux, il
    // existe une fenêtre où la purge a lieu pendant que le client se croit frais.
    assert.ok(
        RETENTION_LEASE_SUSPECT_AFTER_MS < EVENT_RETENTION_CLIENT_STALE_AFTER_MS,
        'le seuil client doit rester STRICTEMENT inférieur au seuil serveur'
    );

    const now = 10_000_000;
    assert.equal(isRetentionLeaseStale(now, now), false, 'un bail à l’instant est frais');
    assert.equal(isRetentionLeaseStale(now - 59_000, now), false, '59 s reste sous le seuil');
    assert.equal(isRetentionLeaseStale(now - 61_000, now), true, '61 s dépasse le seuil');
    // 0 signifie « jamais confirmé par le serveur » : c'est vieux, jamais frais. C'est ce qui
    // fait retenter un canal qui n'a pas su s'ouvrir, au lieu de le croire à jour deux minutes.
    assert.equal(isRetentionLeaseStale(0, now), true, 'un bail jamais confirmé est périmé');
    // Une horloge locale reculée donne un âge négatif : conservateur, donc jamais périmé.
    assert.equal(isRetentionLeaseStale(now + 60_000, now), false, 'une date future ne périme rien');
});

test('une lease joining bloque la purge même si un curseur a déjà été observé', () => {
    const now = 10_000_000;
    const joining = getAcknowledgedEventFrontier(
        {
            mj: { state: 'active', at: now, eventCursor: '-key-020' },
            nouveau: { state: 'joining', at: now, eventCursor: '-key-021' },
        },
        now,
        { mj: { at: now }, nouveau: { at: now } }
    );

    assert.equal(joining.frontier, null);
    assert.equal(joining.blocked, true);
    assert.deepEqual(joining.activeClientIds, ['mj', 'nouveau']);
});

test('l’outillage de ménage exige des sessions explicites et reste borné', () => {
    assert.deepEqual(normalizeExplicitSessionIds(['ancienne-a', 'ancienne-b']), ['ancienne-a', 'ancienne-b']);
    assert.throws(() => normalizeExplicitSessionIds([]), /au moins un identifiant/i);
    assert.throws(() => normalizeExplicitSessionIds(['doublon', 'doublon']), /distincts/i);
    assert.throws(
        () => normalizeExplicitSessionIds(Array.from({ length: 21 }, (_, i) => `s-${i}`)),
        /limitée/i
    );
});

test('FirebaseTransport exige une configuration valide à la construction', () => {
    // Config absente
    const invalidConfigNull = /** @type {any} */ (null);
    assert.throws(() => new FirebaseTransport(invalidConfigNull), /Configuration Firebase absente/);

    const invalidConfigStr = /** @type {any} */ ('invalide');
    assert.throws(() => new FirebaseTransport(invalidConfigStr), /Configuration Firebase absente/);

    // Config incomplète
    const configIncomplete = /** @type {any} */ ({
        apiKey: 'key',
        authDomain: 'domain',
        databaseURL: 'url',
        // projectId manquant
        appId: 'app',
    });
    assert.throws(() => new FirebaseTransport(configIncomplete), /champ projectId manquant/);
});

test('FirebaseTransport valide les arguments de connect et le statut de connexion', async () => {
    const transport = new FirebaseTransport(validConfig);

    // Tentatives d'opérations avant connect. `publish` ne lève plus : elle rend `{ok:false}`
    // comme pour tout autre échec (E-9).
    transport.onError(() => {});
    const horsLigne = await transport.publish({ type: 'token.move', payload: {}, at: Date.now(), by: 'gm' });
    if (horsLigne.ok) assert.fail('publier hors connexion doit rendre ok:false');
    assert.match(horsLigne.error.message, /Transport non connecté/);
    await assert.rejects(async () => await transport.snapshot(), /Transport non connecté/);
    await assert.rejects(async () => await transport.saveSnapshot({}), /Transport non connecté/);

    // Arguments invalides pour connect
    const emptySession = /** @type {any} */ ('');
    await assert.rejects(async () => await transport.connect(emptySession, 'gm'), /sessionId manquant/);

    const invalidRole = /** @type {any} */ ('admin');
    await assert.rejects(async () => await transport.connect('session-1', invalidRole), /role invalide/);
});

test('la garde transport refuse blob: et les images embarquées non bornées, à toute profondeur', async () => {
    const transport = new FirebaseTransport(validConfig);
    const circular = /** @type {any} */ ({ imageUrl: 'https://assets.example/map.webp' });
    circular.self = circular;
    assert.doesNotThrow(() => assertNoTransientAssetUrls(circular));

    // `blob:` est refusé sans condition : il est lié au document qui l'a créé et ne
    // survit ni au rechargement ni au voyage vers un autre navigateur.
    assert.throws(
        () => assertNoTransientAssetUrls({ nested: ['BLOB:https://example.invalid/id'] }),
        /BLOB:|blob:/i
    );

    // Une image embarquée BORNÉE passe la garde. C'est l'amendement délibéré qui permet
    // à un pion de naître en séance : elle porte ses octets, donc elle survit, et son
    // plafond protège le document Firestore.
    assert.doesNotThrow(
        () => assertNoTransientAssetUrls({ tokens: [{ imageUrl: 'data:image/webp;base64,AAAA' }] })
    );

    // Non bornée : refusée, et la garde nomme la taille et le chemin.
    const enorme = `data:image/png;base64,${'A'.repeat(TOKEN_IMAGE_MAX_BYTES)}`;
    assert.throws(
        () => assertNoTransientAssetUrls({ levels: [{ tokens: [{ imageUrl: enorme }] }] }),
        /image embarquée non bornée.*levels.*tokens.*imageUrl/s
    );

    // Un format hors liste reste refusé même court : `data:` n'est pas un blanc-seing.
    assert.throws(
        () => assertNoTransientAssetUrls({ imageUrl: 'data:text/html;base64,AAAA' }),
        /image embarquée non bornée/
    );

    // La garde est bien placée sur les deux frontières, avant tout appel SDK.
    transport._db = /** @type {any} */ ({});
    transport._sessionId = 'session-test';
    transport.onError(() => {});
    const refus = await transport.publish({
        type: 'level.add',
        payload: { level: { imageUrl: enorme } },
        at: Date.now(),
        by: 'gm',
    });
    // La garde ne lève plus : elle rend `{ok:false}` comme tout autre échec de publication,
    // pour que le contrat de `publish` n'ait qu'un seul visage (E-9).
    if (refus.ok) assert.fail('la garde d’image non bornée aurait dû refuser la publication');
    assert.match(refus.error.message, /image embarquée non bornée/);
    await assert.rejects(
        transport.saveSnapshot({ tokens: [{ imageUrl: 'blob:https://example.invalid/id' }] }),
        /URL transitoire interdite/
    );
});

test('les murs traversent Firestore enrobés, et reviennent identiques', () => {
    const walls = [
        [{ cellX: 0, cellY: 0 }, { cellX: 1, cellY: 0 }],
        [{ cellX: 1, cellY: 0 }, { cellX: 1.5, cellY: 2 }],
    ];
    const snapshot = {
        campaign: {
            schemaVersion: 2,
            levels: [
                { id: 'rdc', walls, portals: [], lights: [] },
                { id: 'etage', walls: [] },
            ],
            tokens: [{ id: 'pion-1', markers: ['poison'] }],
        },
        activeLevelId: 'rdc',
    };
    const original = structuredClone(snapshot);

    const encode = encodeSnapshotForFirestore(snapshot);

    // Ce que Firestore reçoit : plus aucun tableau dans un tableau.
    assert.deepEqual(encode.campaign.levels[0].walls, [
        { points: walls[0] },
        { points: walls[1] },
    ]);
    assert.deepEqual(encode.campaign.levels[1].walls, []);
    assert.doesNotThrow(() => assertNoNestedArrays(encode, 'snapshot'));

    // Un tableau de chaînes dans un objet reste licite : ne pas enrober au-delà du besoin.
    assert.deepEqual(encode.campaign.tokens[0].markers, ['poison']);

    // L'instantané de l'appelant n'est pas muté : ce sont les objets vivants du store.
    assert.deepEqual(snapshot, original);

    // Aller-retour complet, et tolérance à la forme native d'un document antérieur.
    assert.deepEqual(decodeSnapshotFromFirestore(encode), original);
    assert.deepEqual(decodeSnapshotFromFirestore(structuredClone(original)), original);

    // Campagne nue, sans enveloppe : les deux formes acceptées par restoreFromSnapshot.
    const nue = encodeSnapshotForFirestore({ levels: [{ id: 'rdc', walls }] });
    assert.deepEqual(nue.levels[0].walls, [{ points: walls[0] }, { points: walls[1] }]);
    assert.deepEqual(decodeSnapshotFromFirestore(nue), { levels: [{ id: 'rdc', walls }] });
});

test('la garde Firestore nomme le chemin du tableau imbriqué', () => {
    const circulaire = /** @type {any} */ ({ levels: [{ id: 'rdc' }] });
    circulaire.self = circulaire;
    assert.doesNotThrow(() => assertNoNestedArrays(circulaire));

    assert.throws(
        () => assertNoNestedArrays({ campaign: { levels: [{ walls: [[{ cellX: 0, cellY: 0 }]] }] } }),
        /tableau imbriqué.*campaign.*levels.*\[0\].*walls.*\[0\]/
    );
    assert.throws(() => assertNoNestedArrays([[1]], 'payload'), /^Error: payload contient/);
});

test('le diagnostic de sauvegarde mesure les documents v3 séparément', () => {
    const transport = new FirebaseTransport(validConfig);
    transport._sessionId = 'session-distribuee';
    const snapshot = {
        campaign: {
            campaignId: 'distribuee', name: 'Campagne distribuée', links: [], settings: {}, templates: [],
            levels: [
                { id: 'niveau-a', notes: 'a'.repeat(450 * 1024) },
                { id: 'niveau-b', notes: 'b'.repeat(450 * 1024) },
            ],
            tokens: [],
        },
        activeLevelId: 'niveau-a', selectedTokenId: null, activeHandout: null,
    };

    assert.equal(measureFirestoreSnapshot(snapshot).severity, 'error', 'le document v2 global dépasserait le plafond');
    const diagnostic = transport.getSnapshotSizeDiagnostic(snapshot);
    assert.equal(diagnostic.severity, 'ok', 'chaque document v3 reste sous son plafond propre');
    assert.equal(diagnostic.documents.length, 4, 'parent, deux étages et état global');
    assert.match(diagnostic.message, /Snapshot Firestore v3 : 4 documents/);
});

test('saveSnapshot refuse un tableau imbriqué et accepte des murs de carte réelle', async () => {
    const transport = new FirebaseTransport(validConfig);
    transport._sessionId = 'session-murs';

    // La garde est placée avant toute écriture, donc observable sans Firestore : un champ
    // que Firestore refuserait est refusé ici, avec son chemin.
    await assert.rejects(
        transport.saveSnapshot({ campaign: { levels: [{ id: 'rdc', walls: [[[1]]] }] } }),
        /tableau imbriqué.*walls/
    );

    // Un instantané de carte ordinaire, lui, franchit la garde : c'est précisément le cas
    // qui échouait — « Nested arrays are not supported » à la pose d'une carte.
    const walls = [[{ cellX: 0, cellY: 0 }, { cellX: 2, cellY: 0 }]];
    await transport.saveSnapshot({
        campaign: {
            campaignId: 'test-murs', name: 'Test murs', links: [], settings: {}, templates: [],
            levels: [{ id: 'rdc', walls }], tokens: [],
        },
        activeLevelId: 'rdc', selectedTokenId: null, activeHandout: null,
    });
});

test('la mesure Firestore compte les octets UTF-8 réellement encodés après adaptation des murs', () => {
    const snapshot = {
        campaign: {
            levels: [{ id: 'étage-😀', walls: [[{ cellX: 0, cellY: 0 }, { cellX: 1, cellY: 0 }]] }],
        },
    };
    const encoded = encodeSnapshotForFirestore(snapshot);
    const measurement = measureFirestoreSnapshot(snapshot);

    // La référence est l'encodage UTF-8 du document EXACT livré au SDK, non la longueur JS.
    assert.equal(measurement.encodedJsonBytes, Buffer.byteLength(JSON.stringify(encoded), 'utf8'));
    assert.equal(encodedJsonByteLength(encoded), measurement.encodedJsonBytes);
    assert.ok(measurement.conservativeBytes >= measurement.encodedJsonBytes);
    assert.deepEqual(measurement.documentFirestore, encoded);
});

test('la garde de taille avertit avant 1 Mio et refuse un document v3 surdimensionné avant le SDK', async () => {
    const warning = measureFirestoreSnapshot({ payload: 'a'.repeat(700 * 1024) });
    assert.equal(warning.severity, 'warning');
    assert.ok(warning.conservativeBytes >= FIRESTORE_SNAPSHOT_WARNING_BYTES);
    assert.ok(warning.conservativeBytes <= FIRESTORE_SNAPSHOT_MAX_BYTES);

    const transport = new FirebaseTransport(validConfig);
    transport._sessionId = 'session-trop-grande';
    transport.onError(() => {});
    // Une fausse instance rendrait `doc()` invalide si la garde atteignait le SDK. Le message
    // de plafond prouve donc que le refus survient avant setDoc, sans réseau Firebase.
    transport._firestore = /** @type {any} */ ({});
    await assert.rejects(
        transport.saveSnapshot({
            campaign: createCampaign({ name: 'a'.repeat(850 * 1024) }),
            activeLevelId: 'rdc',
            selectedTokenId: null,
            activeHandout: null,
        }),
        /Document Firestore v3 refusé avant écriture.*plafond/s
    );
});

/**
 * Prépare un transport publiable sans réseau : seul `_pushEvent` touche le SDK, et c'est lui
 * que chaque test ci-dessous remplace pour décider de l'issue de l'écriture.
 *
 * @returns {FirebaseTransport}
 */
function transportPubliable() {
    const transport = new FirebaseTransport(validConfig);
    transport._db = /** @type {any} */ ({});
    transport._sessionId = 'session-publication';
    transport._clientId = 'client-publication';
    transport._role = 'gm';
    // Sans handler, `_reportError` relance l'erreur hors pile et tue le processus de test.
    transport.onError(() => {});
    return transport;
}

/** @type {import('../js/core/types.js').NetEvent} */
const EVENEMENT_TEST = { type: 'token.move', payload: { id: 'pion-1' }, at: 1_700_000_000_000, by: 'gm' };

test('publish rend {ok:true} quand l’écriture aboutit, et l’enveloppe part vraiment', async () => {
    const transport = transportPubliable();
    /** @type {any[]} */
    const ecrits = [];
    transport._pushEvent = async (complet) => {
        ecrits.push(complet);
    };

    const resultat = await transport.publish(EVENEMENT_TEST);

    assert.deepEqual(resultat, { ok: true });
    // L'issue annoncée n'a de valeur que si elle correspond à une écriture réelle.
    assert.equal(ecrits.length, 1);
    assert.equal(ecrits[0].type, 'token.move');
    assert.equal(ecrits[0].clientId, 'client-publication');
});

test('publish rend {ok:false, error} quand l’écriture échoue, et NE REJETTE PAS', async () => {
    const transport = transportPubliable();
    transport._pushEvent = () => Promise.reject(new Error('PERMISSION_DENIED'));

    // Le cœur du contrat : si `publish` rejetait, ce drapeau passerait à vrai et les 46 appels
    // sans `.catch` du projet fabriqueraient autant de rejets non rattrapés.
    let aRejete = false;
    const resultat = await transport.publish(EVENEMENT_TEST).catch((err) => {
        aRejete = true;
        return /** @type {any} */ ({ ok: false, error: err });
    });

    assert.equal(aRejete, false, 'publish doit se résoudre, jamais rejeter');
    if (resultat.ok) assert.fail('un échec d’écriture doit rendre ok:false');
    assert.match(resultat.error.message, /publication de "token.move".*PERMISSION_DENIED/s);
});

test('un échec de publication atteint aussi les handlers onError déjà enregistrés', async () => {
    const transport = new FirebaseTransport(validConfig);
    transport._db = /** @type {any} */ ({});
    transport._sessionId = 'session-publication';
    transport._clientId = 'client-publication';
    transport._role = 'gm';
    /** @type {unknown[]} */
    const signalees = [];
    transport.onError((err) => signalees.push(err));
    transport._pushEvent = () => Promise.reject(new Error('PERMISSION_DENIED'));

    const resultat = await transport.publish(EVENEMENT_TEST);

    if (resultat.ok) assert.fail('un échec d’écriture doit rendre ok:false');
    assert.equal(signalees.length, 1);
    assert.equal(/** @type {Error} */ (signalees[0]).message, resultat.error.message);
});

test('isOwnEvent identifie un écho sans casser les anciens NetEvent', () => {
    const transport = new FirebaseTransport(validConfig);
    transport._clientId = 'client-local';
    assert.equal(transport.isOwnEvent(/** @type {any} */ ({ clientId: 'client-local' })), true);
    assert.equal(transport.isOwnEvent(/** @type {any} */ ({ clientId: 'autre-client' })), false);
    assert.equal(transport.isOwnEvent(/** @type {any} */ ({ type: 'ancien-format' })), false);
});

/**
 * Modélise la perte que Realtime Database inflige réellement à un objet écrit : la clé
 * d'une valeur `null`, `undefined`, d'un tableau vide ou d'un objet vide DISPARAÎT du
 * document. Ce n'est pas le code de production qui porte cette règle — RTDB ne s'installe
 * pas en test — c'est ce modèle qui la porte, ici, pour l'aller-retour ci-dessous.
 *
 * @param {unknown} value
 * @returns {unknown}
 */
function modeleRtdb(value) {
    if (Array.isArray(value)) {
        return value.map(modeleRtdb).filter((entry) => entry !== undefined);
    }
    if (value && typeof value === 'object') {
        /** @type {Record<string, unknown>} */
        const reduit = {};
        for (const [cle, entree] of Object.entries(value)) {
            if (entree === null || entree === undefined) continue;
            if (Array.isArray(entree) && entree.length === 0) continue;
            const portee = modeleRtdb(entree);
            if (portee && typeof portee === 'object' && !Array.isArray(portee) && Object.keys(portee).length === 0) continue;
            reduit[cle] = portee;
        }
        return reduit;
    }
    return value;
}

test('un événement porteur de null et de conteneurs vides revient identique après la perte RTDB', () => {
    // Forme réaliste : une campagne dont les champs vides sont précisément ceux que le
    // rapport de terrain a vus disparaître (`scene.load`, `token.add`).
    const event = /** @type {any} */ ({
        type: 'scene.load',
        payload: {
            campaign: {
                tokens: [],
                reserve: [],
                templates: [],
                settings: {},
                levels: [
                    { id: 'rdc', videoUrl: null, animatedOverlays: [] },
                ],
            },
            tokenAjoute: {
                id: 'pion-1',
                emitsLight: null,
                hp: null,
                markers: [],
            },
        },
        at: 1000,
        by: 'gm',
        eventId: 'c_abc:1000:xyz',
        clientId: 'c_abc',
    });

    const encoded = encodeEventForRtdb(event);
    assert.equal(typeof encoded.payload, 'string', 'le payload doit devenir une chaîne JSON');
    // Invariant : ces cinq champs restent réels au premier niveau, non encodés.
    assert.equal(encoded.type, 'scene.load');
    assert.equal(encoded.at, 1000);
    assert.equal(encoded.by, 'gm');
    assert.equal(encoded.eventId, 'c_abc:1000:xyz');
    assert.equal(encoded.clientId, 'c_abc');

    const ampute = modeleRtdb(encoded);
    const decoded = decodeEventFromRtdb(ampute);
    assert.deepEqual(decoded, event);
});

test('decodeEventFromRtdb tolère un payload à l’ancienne forme, déjà objet', () => {
    const ancienneEntree = {
        type: 'token.move',
        payload: { tokenId: 'pion-1', cell: { a: 3, b: 4 } },
        at: 500,
        by: 'players',
        eventId: 'c_old:500:aaa',
        clientId: 'c_old',
    };
    assert.deepEqual(decodeEventFromRtdb(ancienneEntree), ancienneEntree);
});

test('decodeEventFromRtdb rend null sur un payload chaîne illisible', () => {
    assert.equal(
        decodeEventFromRtdb({ type: 'portal.toggle', payload: '{not json', at: 1, by: 'gm' }),
        null
    );
});

test('decodeEventFromRtdb rend {} quand payload est absent', () => {
    const decoded = decodeEventFromRtdb({ type: 'ping', at: 1, by: 'gm' });
    assert.deepEqual(decoded?.payload, {});
});

test('le store de présence ignore les entrées invalides, expirées et le client local', () => {
    clearPresence();
    const now = Date.now();
    setPresenceMap({
        self: { role: 'gm', at: now, build: 34, label: '0.1.0+34' },
        tablet: { role: 'players', at: now, build: 35, label: '0.1.0+35' },
        expired: { role: 'players', at: now - 120_000, build: 99, label: 'ancienne' },
        malformed: /** @type {any} */ ({ role: 'admin', at: now, build: '35', label: 'x' }),
    });

    assert.deepEqual(getPresenceList().map((presence) => presence.clientId).sort(), ['self', 'tablet']);
    assert.equal(checkBuildMismatch(34, 'self').remoteBuild, 35);
    clearPresence();
});

test('une présence datée dans le futur se périme au lieu de survivre indéfiniment', () => {
    clearPresence();
    const now = Date.now();
    // Le cas réel : `at` était écrit avec l'horloge du client. Une tablette en avance de
    // dix minutes produisait un âge négatif, la borne `now - at <= 90 s` était satisfaite,
    // et l'écran éteint continuait d'annoncer sa build — alerte d'écart inextinguible.
    setPresenceMap({
        fantome: { role: 'players', at: now + 600_000, build: 90, label: '0.1.0+90' },
        vivant: { role: 'players', at: now, build: 93, label: '0.1.0+93' },
    });

    assert.deepEqual(getPresenceList().map((presence) => presence.clientId), ['vivant']);
    clearPresence();
});

test('listBuildMismatches les rend tous, du plus en retard au plus avancé', () => {
    clearPresence();
    const now = Date.now();
    // Plusieurs écrans divergents : `checkBuildMismatch` n'en renvoyait qu'un, au gré de
    // l'ordre d'itération — d'où un numéro de build qui sautait de 91 à 90 sans raison
    // apparente, et un diagnostic qu'on ne pouvait pas suivre.
    setPresenceMap({
        self: { role: 'gm', at: now, build: 93, label: '0.1.0+93' },
        vieux: { role: 'players', at: now, build: 90, label: '0.1.0+90' },
        moins_vieux: { role: 'gm', at: now, build: 91, label: '0.1.0+91' },
        aligne: { role: 'players', at: now, build: 93, label: '0.1.0+93' },
    });

    const ecarts = listBuildMismatches(93, 'self');
    assert.deepEqual(ecarts.map((client) => client.build), [90, 91]);
    assert.deepEqual(ecarts.map((client) => client.role), ['players', 'gm']);
    clearPresence();
});

test('listOtherGmClients ne rend que les MJ concurrents, ni soi ni la table ni les périmés', () => {
    clearPresence();
    const now = Date.now();
    setPresenceMap({
        self: { role: 'gm', at: now, build: 35, label: 'portable du MJ' },
        salon: { role: 'gm', at: now - 30_000, build: 35, label: 'tablette du salon' },
        vieil_onglet: { role: 'gm', at: now - 5_000, build: 35, label: 'onglet oublié' },
        table: { role: 'players', at: now, build: 35, label: 'écran de la table' },
        ferme: { role: 'gm', at: now - 120_000, build: 35, label: 'fermé brutalement' },
    });

    const autres = listOtherGmClients('self');
    // La table n'est pas un MJ : la congédier reviendrait à éteindre l'écran des joueurs.
    // Et `ferme` a dépassé PRESENCE_STALE_AFTER_MS : compter un concurrent qui n'est plus là
    // ferait paraître le bouton cassé, puisqu'il ne se déconnecterait jamais.
    assert.deepEqual(autres.map((client) => client.clientId), ['salon', 'vieil_onglet']);

    // Sans clientId local — transport non connecté — on ne se retire pas de sa propre liste,
    // et c'est le comportement voulu : mieux vaut un bouton qui propose une éviction de trop
    // qu'un bouton qui masque un concurrent réel.
    assert.equal(listOtherGmClients().length, 3);
    clearPresence();
});

test('LocalSocketTransport lève systématiquement "non implémenté"', async () => {
    const local = new LocalSocketTransport();

    await assert.rejects(async () => await local.connect('s1', 'gm'), /LocalSocketTransport non implémenté/);
    assert.throws(() => local.publish({ type: 'test', payload: {}, at: Date.now(), by: 'gm' }), /LocalSocketTransport non implémenté/);
    assert.throws(() => local.subscribe(() => {}), /LocalSocketTransport non implémenté/);
    await assert.rejects(async () => await local.snapshot(), /LocalSocketTransport non implémenté/);
    assert.throws(() => local.disconnect(), /LocalSocketTransport non implémenté/);
});

// A2 (audit du 22/09/2026) — le repli local du transport partage la clé `rpg_campaign_<id>`
// avec le store, qui y écrit la campagne NUE et la relit comme telle. Y écrire l'enveloppe
// rendait la copie locale illisible au F5 sans Firestore.
test('A2 : saveSnapshot écrit la campagne NUE sous rpg_campaign_, jamais l’enveloppe', async () => {
    const memoire = new Map();
    const faux = {
        getItem: (/** @type {string} */ k) => memoire.get(k) ?? null,
        setItem: (/** @type {string} */ k, /** @type {string} */ v) => { memoire.set(k, String(v)); },
        removeItem: (/** @type {string} */ k) => { memoire.delete(k); },
    };
    const avant = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { value: faux, configurable: true, writable: true });
    try {
        const transport = new FirebaseTransport(validConfig);
        transport._sessionId = 'session-a2';
        await transport.saveSnapshot({
            campaign: {
                campaignId: 'a2', name: 'A2', links: [], settings: {}, templates: [],
                levels: [{ id: 'rdc', walls: [] }], tokens: [],
            },
            activeLevelId: 'rdc', selectedTokenId: null, activeHandout: null,
        });
        const ecrit = JSON.parse(memoire.get('rpg_campaign_session-a2') ?? 'null');
        assert.ok(ecrit, 'le repli local est écrit');
        assert.ok(Array.isArray(ecrit.levels), 'la campagne nue, lisible par le store');
        assert.equal(ecrit.campaign, undefined, 'pas d’enveloppe');
    } finally {
        if (avant) Object.defineProperty(globalThis, 'localStorage', avant);
        else delete (/** @type {any} */ (globalThis)).localStorage;
    }
});

test('A2 : le repli local de snapshot() déballe une enveloppe héritée, et lit la campagne nue', async () => {
    const memoire = new Map();
    const faux = {
        getItem: (/** @type {string} */ k) => memoire.get(k) ?? null,
        setItem: (/** @type {string} */ k, /** @type {string} */ v) => { memoire.set(k, String(v)); },
        removeItem: (/** @type {string} */ k) => { memoire.delete(k); },
    };
    const avant = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { value: faux, configurable: true, writable: true });
    try {
        const campagne = { campaignId: 'a2', levels: [{ id: 'rdc' }], tokens: [] };
        for (const ecrit of [{ campaign: campagne, activeLevelId: 'rdc' }, campagne]) {
            memoire.set('rpg_campaign_session-a2', JSON.stringify(ecrit));
            const transport = new FirebaseTransport(validConfig);
            transport.onError(() => {});
            transport._sessionId = 'session-a2';
            const etat = /** @type {any} */ (await transport.snapshot());
            assert.ok(Array.isArray(etat?.campaign?.levels), 'la campagne est lue, enveloppée ou non');
        }
    } finally {
        if (avant) Object.defineProperty(globalThis, 'localStorage', avant);
        else delete (/** @type {any} */ (globalThis)).localStorage;
    }
});

// Chantier C-13 — la fermeture d'une image partagée est une transaction : elle n'efface le nœud
// que s'il porte encore l'image qu'on ferme. Une croix touchée sur une image que le MJ vient de
// remplacer ne doit pas emporter la nouvelle.
test('C-13 : decideSharedImageClose efface l’image visée, et laisse une image plus récente', () => {
    const ancienne = { id: 'image-a', dataUrl: 'data:image/webp;base64,AAAA', width: 10, height: 5, at: 1 };
    const recente = { id: 'image-b', dataUrl: 'data:image/webp;base64,BBBB', width: 10, height: 5, at: 2 };

    assert.equal(decideSharedImageClose(ancienne, 'image-a'), null, 'la bonne image est effacée');
    assert.equal(decideSharedImageClose(recente, 'image-a'), undefined, 'id périmé : transaction abandonnée');
    // Nœud vide, ou cache local pas encore rempli : écrire `null` fait consulter le serveur, là où
    // un abandon terminerait la transaction sans l'avoir jamais lu.
    assert.equal(decideSharedImageClose(null, 'image-a'), null);
});

test('C-13 : isValidSharedImage n’accepte qu’une image data:image/ complète', () => {
    const bonne = { id: 'image-a', dataUrl: 'data:image/webp;base64,AAAA', width: 1920, height: 1280, at: 1 };
    assert.equal(isValidSharedImage(bonne), true);
    assert.equal(isValidSharedImage({ ...bonne, dataUrl: 'https://exemple.test/a.webp' }), false);
    assert.equal(isValidSharedImage({ ...bonne, dataUrl: 'data:text/html,<p>' }), false);
    assert.equal(isValidSharedImage({ ...bonne, id: '' }), false);
    assert.equal(isValidSharedImage({ ...bonne, width: 'large' }), false);
    assert.equal(isValidSharedImage(null), false);
});

test('aperçus de déplacement : forme bornée, cellules entières et destination cohérente', () => {
    const valide = {
        planId: 'plan.1', revision: 2, levelId: 'niveau.1', tokenId: 'pion.1',
        start: { a: 3, b: 4 }, path: [{ a: 3, b: 4 }, { a: 4, b: 4 }],
        destination: { a: 4, b: 4 }, remaining: 1.5,
    };
    assert.equal(isValidMovePreview(valide), true);
    assert.equal(isValidMovePreview({ ...valide, start: { a: 3.2, b: 4 } }), false);
    assert.equal(isValidMovePreview({ ...valide, path: [{ a: 3, b: 4 }, { a: Infinity, b: 4 }] }), false);
    assert.equal(isValidMovePreview({ ...valide, path: [{ a: 3, b: 4 }], destination: { a: 8, b: 8 } }), false);
    assert.equal(isValidMovePreview({ ...valide, path: [{ a: 3, b: 4 }, { a: 4, b: 4 }], remaining: -1 }), false);
    assert.equal(isValidMovePreview({ ...valide, path: [{ a: 3, b: 4 }, ...Array(4096).fill({ a: 3, b: 4 })] }), false);
});

test('aperçus de déplacement : une fermeture tardive respecte la nouvelle préparation', () => {
    const ancien = { planId: 'ancien', revision: 8 };
    const recent = { planId: 'recent', revision: 1 };
    assert.equal(decideMovePreviewClear(ancien, 'ancien'), null);
    assert.equal(decideMovePreviewClear(recent, 'ancien'), undefined);
    assert.equal(decideMovePreviewClear(null, 'ancien'), null, 'un cache vide force la lecture de la valeur serveur');
});

// Recette G-7/G-8 du 09/12/2026, écart E-3 : un second appui rapide sur l'arrivée valide le trajet
// pendant que l'aperçu du premier appui attend encore le réseau. La préparation est alors close :
// l'aperçu n'a plus rien à publier, et ce n'est PAS une panne. Le signaler peignait le bandeau
// rouge « Erreur réseau » sur la tablette après un déplacement réussi.
test('un aperçu de déplacement dont la préparation est close ne remonte aucune erreur réseau', async () => {
    const transport = new FirebaseTransport(validConfig);
    transport._db = /** @type {any} */ ({});
    transport._sessionId = 'session-apercu';
    transport._clientId = 'client-apercu';
    transport._role = 'players';
    /** @type {unknown[]} */
    const signalees = [];
    transport.onError((err) => signalees.push(err));
    // La validation du trajet ferme la préparation avant que l'aperçu en file ne parte.
    /** @type {any} */ (transport)._rememberClosedMovePlan('plan-1');

    const resultat = await transport.publishMovePreview({
        planId: 'plan-1', revision: 1, levelId: 'etage-1', tokenId: 'pion-1',
        start: { a: 0, b: 0 }, path: [{ a: 0, b: 0 }, { a: 1, b: 0 }], destination: { a: 1, b: 0 }, remaining: 3,
    });

    assert.equal(signalees.length, 0, 'une préparation close n’est pas une erreur réseau');
    assert.equal(resultat.ok, false, 'rien n’a été publié : le résultat ne doit pas dire le contraire');
});
