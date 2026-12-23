// @ts-check

/**
 * Couple opaque. Carré : (colonne, ligne). **Hexagone : décalé `odd-r` (colonne, rangée).**
 *
 * ⛔ **Corrigé le 12/08/2026, et c'était une erreur de MA documentation.** Cette ligne disait
 * « Hexagone : axial (q, r) ». L'axial est juste pour le **calcul** — distance, voisines — mais faux
 * pour le **stockage** sur une carte rectangulaire, parce que le décalage d'une demi-case par rangée
 * s'y **accumule**. Mesuré sur l'implémentation qui suivait fidèlement cette ligne : un étage
 * hexagonal de 12 × 12 voyait sa case (0, 11) décalée de **6 cases** vers la droite, **5 cases
 * débordaient hors de l'image**, et un tiers de la hauteur restait vide. Sur 65 × 71 : **34,5 cases
 * hors image, 153 % de la largeur**. C'est exactement le mode de panne dont
 * `ANALYSE-DD2VTT-GRILLES` §4.3 prévenait — « un hexagone techniquement correct et toujours
 * désaligné ».
 *
 * **Donc : `a` = colonne, `b` = rangée, en décalé `odd-r`** — les rangées impaires décalées d'une
 * demi-case, sans accumulation. `widthCells` × `heightCells` retrouve son sens de rectangle, et
 * l'énumération d'un étage redevient un rectangle.
 *
 * ⭐ L'axial reste **interne à `HexGrid`** : conversion décalé → cubique en entrée des calculs de
 * distance et de voisinage, retour en décalé en sortie. Rien de tout cela ne franchit le contrat de
 * `GridAdapter`, qui ne connaît que `Cell`.
 *
 * @typedef {{ a: number, b: number }} Cell
 */

/** @typedef {{ cellX: number, cellY: number }} CellPoint */

/** @typedef {{ screenX: number, screenY: number }} ScreenPoint */

/** @typedef {'square'|'hex'} GridType */

/** @typedef {'flat'|'pointy'} HexOrientation */

/**
 * Pixels de l'image de fond.
 * @typedef {{ x: number, y: number }} MapPoint
 */

/**
 * Segment de géométrie en coordonnées carte (pixels).
 * @typedef {{ p1: MapPoint, p2: MapPoint }} Segment
 */

/**
 * @typedef {Object} GridConfig
 * @property {GridType} type
 * @property {HexOrientation} [hexOrientation]
 * @property {number} offsetX
 * @property {number} offsetY
 * @property {number} [hexShiftX] Décalage horizontal du réseau hexagonal par rapport à la
 *   géométrie d'étage, en pixels carte ; absent vaut 0 (amendement D-11, `docs/CONVENTIONS.md` §1)
 * @property {string} [color]
 * @property {number} [opacity]
 * @property {boolean} [visible]
 */

/**
 * Surcouche animée en boucle (eau, feu, brume, torches). Positionnée en unités de case
 * comme tout le reste du modèle — jamais en pixels.
 * @typedef {Object} AnimatedOverlay
 * @property {string} url
 * @property {CellPoint} at coin haut-gauche
 * @property {number} widthCells
 * @property {number} heightCells
 * @property {number} fps
 */

/**
 * @typedef {Object} Portal
 * @property {string} id
 * @property {CellPoint} a
 * @property {CellPoint} b
 * @property {'open' | 'closed' | 'locked'} state
 * @property {boolean} [closed] HÉRITAGE — lu par la normalisation, jamais écrit.
 * @property {boolean} freestanding
 */

/**
 * @typedef {Object} Light
 * @property {string} id
 * @property {CellPoint} at
 * @property {number} range
 * @property {number} intensity Intensité normalisée entre 0 et 1
 * @property {string} color
 * @property {boolean} shadows
 * @property {boolean} on Allumée (`true`) ou éteinte (`false`) — **deux états seulement**,
 *   décision du mainteneur du 10/09/2026 (amendement C-2). Une lampe déclarée par un UVTT est
 *   éteinte à l'import (décision du 02/10/2026), et son absence dans une scène déjà sur disque
 *   vaut allumée : voir
 *   `normalizeLevel` dans `js/core/schema.js`, même précédent que `Portal.state`.
 */

/**
 * Éclairage ambiant d'un étage.
 *
 * ⛔ **Portait `color`, retiré le 17/08/2026 (UX-07).** Il était importé, validé, persisté, et
 * **lu par aucun rendu** : il n'attendait que la pénombre graduée, qui est écartée. Même profil
 * que `settings.ambientLevel`, supprimé à la question §12 q.4 du cahier des charges.
 *
 * ⚠ Les campagnes enregistrées en portent un. La lecture doit continuer de les accepter : un
 * `color` présent est **ignoré**, jamais refusé — un import qui rejetterait une campagne
 * existante serait une régression bien plus chère que le défaut corrigé.
 *
 * `level` reste un nombre de 0 à 1 **en lecture** pour cette raison ; l'interface, elle,
 * n'écrit plus que 0 ou 1, parce que `fogLayer` ne distingue que `baked || level > 0`.
 *
 * @typedef {Object} AmbientLight
 * @property {number} level
 * @property {boolean} baked
 */

/**
 * Variante visuelle d'un étage (amendement J-1, 15/12/2026).
 *
 * Habillage pur (`imageUrl`, `videoUrl`) sans effet sur les murs, portails, lumières,
 * `ambient`, pions, brouillard ni vision. La variante d'origine figure explicitement dans
 * `Level.variants[]` pour garantir le retour à l'état initial sans cas spécial.
 *
 * @typedef {Object} LevelVariant
 * @property {string} id Identifiant stable dans l'étage (ex. "original-day", "night", "day-webm")
 * @property {string} label Libellé clair affiché au MJ (ex. "Original (Jour)", "Nuit", "Jour (animé)")
 * @property {string} imageUrl Image fixe ou poster du fond animé (URL persistable)
 * @property {string|null} [videoUrl] Fond animé WebM optionnel ; `null` ou absent = variante fixe
 * @property {string|null} [cutoutImageUrl] Optionnel (Chantier C) : découpe WebP alpha pour l'empilement
 * @property {'day'|'night'} [moment] Optionnel (J-9) : moment de la journée que montre la variante.
 *   Une variante qui en porte un relève de l'ambiance commune (jour / nuit, animée si `videoUrl`) ;
 *   absent = habillage propre à l'étage (hiver, inondation…). Jamais deviné.
 * @property {string|null} [overlayImageUrl] Optionnel (J-11) : image à canal alpha posée par-dessus
 *   le fond quand l'étage est la base de la pile — l'intérieur du rez-de-chaussée sur un habillage
 *   « toits », pour jouer le RDC dans cet habillage. Absent = aucune superposition.
 * @property {string|null} [overlayNightImageUrl] Optionnel (J-11) : variante de nuit de
 *   `overlayImageUrl`, posée à sa place quand l'ambiance commune est la nuit.
 * @property {string|null} [roofImageUrl] Optionnel (J-13) : vue « toits » alignée de cette variante,
 *   peinte à la place du fond quand l'étage est la base d'une pile et que la table est à un étage
 *   supérieur. Absent = pas de toits, la pile s'affiche entière comme avant.
 */

/**
 * @typedef {Object} Level
 * @property {string} id
 * @property {string} name
 * @property {number} order
 * @property {string} imageUrl
 * @property {string|null} videoUrl
 * @property {string|null} [cutoutImageUrl] Découpe WebP/PNG avec canal alpha pour le rendu empilé
 *   (Chantier C / Lot 2). Absent ou `null` = étage plein cadre, jamais empilé de façon transparente.
 * @property {string|null} [stackOverLevelId] Identifiant de l'étage immédiatement inférieur sur
 *   lequel cet étage s'empile (Chantier C / Lot 2). Absent ou `null` = étage de base.
 * @property {LevelVariant[]} [variants] Variantes visuelles de l'étage (amendement J-1). Absent = aucune variante.
 * @property {string|null} [activeVariantId] Identifiant de la variante actuellement projetée dans `imageUrl` / `videoUrl` / `cutoutImageUrl`.
 * @property {AnimatedOverlay[]} animatedOverlays
 * @property {number} pxPerCell
 * @property {number} widthCells
 * @property {number} heightCells
 * @property {GridConfig} grid
 * @property {Record<string, number>|null} terrainCost
 * @property {CellPoint[][]} walls
 * @property {Portal[]} portals
 * @property {Light[]} lights
 * @property {AmbientLight} ambient
 */

/** @typedef {'stairs'|'elevator'|'ladder'|'hatch'|'passage'} LinkKind */

/**
 * @typedef {Object} LinkEndpoint
 * @property {string} levelId
 * @property {CellPoint} at
 */

/**
 * @typedef {Object} Link
 * @property {string} id
 * @property {LinkKind} kind
 * @property {string} label
 * @property {LinkEndpoint} a
 * @property {LinkEndpoint} b
 * @property {boolean} bidirectional
 * @property {boolean} gmOnly
 */

/**
 * @typedef {Object} TokenMove
 * @property {Cell} from
 * @property {Cell} to
 * @property {Cell[]} path
 * @property {number} startedAt
 */

/**
 * @typedef {Object} Token
 * @property {string} id
 * @property {string} levelId
 * @property {Cell} cell position — TOUJOURS entière
 * @property {number} sizeCells
 * @property {'pc'|'npc'} kind
 * @property {string} imageUrl URL publiée (relative ou HTTPS) **ou** image `data:` embarquée
 *   bornée — seul champ d'asset qui l'autorise. Validé par `isTokenImageUrl`, plafonné par
 *   `TOKEN_IMAGE_MAX_BYTES` et, cumulé, par `TOKEN_IMAGE_TOTAL_MAX_BYTES`. Voir
 *   `docs/ETAT.md` § « Persistance et assets ».
 * @property {string} borderColor
 * @property {string} label
 * @property {boolean} hidden
 * @property {number} visionDim Portée de vision DANS LE NOIR, en cases.
 *
 * ⛔ **Portait aussi `visionBright`, retiré le 26/08/2026 (chantier Z, §4.1).** Le moteur n'a
 * jamais lu qu'un seul rayon, et la décision du mainteneur est qu'il n'y en aura qu'un : dans une
 * zone non éclairée un PJ voit jusqu'à `visionDim`, dans une zone éclairée jusqu'à sa ligne de
 * vue. Même profil que `settings.ambientLevel` (§12 q.4) et `ambient.color` (UX-07) — un champ que
 * personne ne lit ment à chaque relecture.
 *
 * ⚠ **Les campagnes et catalogues enregistrés en portent un.** La lecture doit continuer de
 * l'accepter : un `visionBright` présent est **ignoré**, jamais refusé. Refuser une campagne
 * existante serait une régression bien plus chère que le défaut corrigé.
 * @property {{ range: number, intensity: number, color: string }|null} emitsLight
 * @property {number} speedCells
 * @property {boolean} playerMovable
 * @property {boolean} locked
 * @property {number} elevation
 * @property {import('./constants.js').StatusMarker[]} markers
 * @property {{ current: number, max: number }|null} hp
 * @property {'unharmed'|'wounded'|'critical'} health
 * @property {boolean} [mounted] À cheval (chantier C-9, 01/10/2026). Monté, le pion voit son budget de
 *   déplacement doublé et ne franchit, depuis la tablette, aucun portail quel que soit son état, ni
 *   aucune liaison. Absent = à pied. Seul écrivain : `token.mounted` → `store.setTokenMounted`.
 * @property {string} [libraryId] Entrée de bibliothèque dont le pion est un exemplaire (C-15). Absent
 *   pour un pion fabriqué à la main : il ne se numérote pas.
 * @property {number|null} [copyNumber] Numéro d'exemplaire, affiché sur le pion et vu des joueurs
 *   (C-15). Donné à partir du deuxième exemplaire posé ; jamais réattribué.
 * @property {TokenMove} [move]
 * @property {{ source: 'outil-mj', ref: string }} [link] Pion piloté par l'outil MJ Warhammer
 *   (docs/CONTRAT-LIAISON-OUTIL-MJ.md §3). Absent = pion ordinaire, comportement inchangé.
 * @property {number} [runCells] Course en cases (contrat §4), second palier après `speedCells`.
 * @property {number} [bondCells] Portée de Charge, Saut et Sprint en cases (Trait Bond, contrat §4), 2 × `runCells`.
 *   Absent = pas de Bond. Stocké seulement : aucun palier de déplacement n'en découle.
 * @property {boolean} [visionSource] Révèle le brouillard. Absent = `kind === 'pc'` (contrat §4 :
 *   la monture d'un PJ est `pc` sans être source de vision). Lire par `isVisionSource`.
 * @property {Record<string, number>} [markerLevels] Niveau d'un marqueur, à partir de 2 (contrat §4).
 * @property {boolean} [dead] Mort, le pion reste sur sa case (contrat §7).
 * @property {'blood'|'fire'|'magic'|'poison'|'decapitation'|'dismemberment'} [deathCause]
 * @property {'pj'|'allie'|'ennemi'|'neutre'} [camp] Camp de l'outil MJ (disque sans image, contrat §6).
 * @property {string|null} [color] Couleur propre d'un PJ lié, `#rrggbb` (contrat §4) : teinte de son
 *   cerclage (lot P2). Absent ou `null` = teinte du camp.
 * @property {string|null} [formImageUrl] Image de Forme bestiale (contrat §4, §6) : chemin relatif sous
 *   `maps/tokens/`, **jamais** `data:`. Détenu par l'outil MJ, affiché à la place de `imageUrl` sans
 *   l'écraser ; `null` l'efface. Une valeur invalide est lue comme absente. Lire par `displayImageUrl`.
 * @property {LightAura|null} [lightAura] Lumière posée par une aura de l'outil MJ (contrat §10.2, G-7 lot 3) :
 *   ce que l'aura a écrit dans `emitsLight` (`set`) et la lumière d'avant (`before`), rendue à la fin si
 *   `emitsLight` vaut encore `set`. Détenu par la liaison, persisté pour survivre au F5, jamais publié
 *   vers la tablette. Absent ou `null` = aucune aura de lumière ; mal formé = lu comme absent.
 * @property {RiderOverlay|null} [rider] Pion lié **monté** (contrat §8.1) : la monture fusionnée
 *   dans le pion du cavalier, qui garde son `ref`. Absent ou `null` = pas de fusion.
 */

/**
 * Mémoire d'une aura de lumière (`Token.lightAura`).
 *
 * @typedef {Object} LightAura
 * @property {string} auraId aura qui éclaire
 * @property {{ range: number, intensity: number, color: string }} set lumière posée par l'aura
 * @property {{ range: number, intensity: number, color: string }|null} before lumière d'avant, ou `null`
 */

/**
 * La monture portée par le pion fusionné de son cavalier (contrat §8.1). Malgré son nom, ce sont
 * les données **de la monture** : son image fait le fond du pion, ses PV l'anneau extérieur.
 *
 * @typedef {Object} RiderOverlay
 * @property {string} ref `ref` de la monture
 * @property {string} label
 * @property {string|null} imageUrl
 * @property {{ current: number, max: number }|null} hp
 * @property {'unharmed'|'wounded'|'critical'} health
 * @property {import('./constants.js').StatusMarker[]} markers
 * @property {Record<string, number>} markerLevels
 */

/**
 * Trait à main levée du MJ (G-8). `points` est en **lecture de géométrie** (`CONVENTIONS.md` §1,
 * amendement D-11) : un trait appartient à l'image, comme un mur. Rien en pixels dans le document.
 *
 * @typedef {Object} Drawing
 * @property {string} id
 * @property {string} levelId
 * @property {CellPoint[]} points De 2 à `DRAWING_MAX_POINTS`
 * @property {string} color `#RRGGBB`
 * @property {number} width Épaisseur en cases, dans `]0, DRAWING_WIDTH_MAX_CELLS]`
 */

/** @typedef {'circle'|'cone'|'line'} TemplateShape */

/**
 * @typedef {Object} Template
 * @property {string} id
 * @property {string} levelId
 * @property {TemplateShape} shape
 * @property {MapPoint} origin Position sur la carte (centre pour cercle, pointe pour cône,
 *   départ de l'axe pour la ligne)
 * @property {number} radiusCells Rayon, ou **longueur** pour la ligne
 * @property {number} directionDeg Orientation en degrés (0 = Est, sens horaire)
 * @property {number} [widthCells] Largeur de la ligne en cases. **Optionnel, et il doit le
 *   rester** : les gabarits enregistrés avant UX-06 ne le portent pas, leur absence vaut 1.
 *   Lu par le seul rendu de la ligne ; le cercle et le cône l'ignorent.
 * @property {string} color
 * @property {boolean} visibleToPlayers
 * @property {string|null} [attachedTo] Zone attachée (G-7, lot 1) : identifiant du pion porteur. Cercle
 *   seulement. Présent, `origin` et `levelId` ne sont qu'une trace — la zone se dessine centrée sur le
 *   pion, sur son étage, recalculée au rendu par chaque poste (`resolveAttachedTemplates`). Absent ou
 *   `null` = gabarit libre, comportement d'avant G-7 ; les données existantes ne le portent pas.
 * @property {'partial'|'total'|null} [obscures] Ténèbres (G-7, lot 2), cercle seulement. `total` : un
 *   pion entièrement dedans n'est pas dessiné à la tablette (sauf un pion que les joueurs déplacent,
 *   estompé) et la zone arrête le regard des sources extérieures. `partial` : pion estompé, regard
 *   réduit à `PARTIAL_OBSCURE_SIGHT_CELLS`. Absent ou `null` = gabarit ordinaire.
 */

/**
 * Réglages de campagne — **conteneur réservé, aujourd'hui vide**.
 *
 * ⛔ Portait `ambientLevel`, retiré le 12/08/2026 avec la question n°4 du §12. L'ambiance est **par
 * étage** (`Level.ambient`) : c'est celle que `fogLayer` lit, et le champ global n'était relu par
 * aucun rendu ni aucune vision. Le §6 plaçait déjà l'ambiance par étage, et l'argument tenait — une
 * cave sombre sous un rez éclairé. Ne pas remettre de champ ici sans un lecteur en face.
 *
 * @typedef {Object} CampaignSettings
 * @property {Record<string, number>} [copyCounters] Dernier numéro d'exemplaire donné, par entrée de
 *   bibliothèque (C-15). C'est lui qui garantit qu'un numéro n'est jamais réattribué, même quand
 *   l'exemplaire le plus haut a été retiré.
 */

/**
 * @typedef {Object} Campaign
 * @property {number} schemaVersion
 * @property {string} campaignId
 * @property {string} name
 * @property {Level[]} levels
 * @property {Link[]} links
 * @property {Token[]} tokens
 * @property {Token[]} [reserve] Pions **hors du plateau** (UX-14).
 *
 *   ⛔ Collection séparée, et non un `levelId` nul : l'invariant « un pion est toujours quelque
 *   part » reste vrai pour `tokens`, et **aucun balayage de pions ne change**. La vision, la
 *   lumière, `computeReachable` et `blockedEdges` parcourent `tokens` ; il est donc
 *   structurellement impossible qu'un pion rangé éclaire une pièce, au lieu d'être une garde
 *   qu'on peut oublier dans l'un des cinq endroits.
 *
 *   Les pions y conservent leur `levelId` et leur `cell` : ce n'est plus une position, c'est la
 *   trace de l'endroit d'où ils viennent. Le schéma ne les valide donc pas contre les étages.
 *
 *   ⚠ Ne pas confondre avec la **bibliothèque** de pions : celle-ci tient des *modèles* dont on
 *   instancie des copies ; la réserve tient *ces instances-là*, celles qui étaient sur le plateau,
 *   avec leurs PV, leurs marqueurs et leur histoire.
 *
 *   Optionnel dans le typedef, et il doit le rester : les campagnes enregistrées avant UX-14 ne
 *   le portent pas, et leur absence vaut réserve vide.
 * @property {LinkedPlace[]} [removedLinkedPlaces] Mémoire des cases (contrat de liaison §7, révision du
 *   24/11/2026) : la place des pions liés non PJ retirés par `token.remove`, la plus ancienne d'abord,
 *   au plus `LINKED_PLACES_MAX`. Un `token.add` du même `ref` y reprend sa case, puis l'entrée s'efface.
 *   Absente d'une campagne ancienne, où elle vaut vide : le chargement ne l'ajoute pas.
 * @property {Template[]} templates
 * @property {Drawing[]} [drawings] Traits à main levée du MJ (G-8), par étage. Facultatif : absent d'une
 *   campagne ancienne ou sans trait, il vaut vide ; le chargement ne l'ajoute pas.
 * @property {CampaignSettings} settings
 */

/**
 * Place retenue d'un pion lié retiré (`Campaign.removedLinkedPlaces`) : une case de l'étage `levelId`.
 *
 * @typedef {Object} LinkedPlace
 * @property {string} ref Identité de l'outil MJ (`link.ref`), jamais `pj:…`
 * @property {string} levelId
 * @property {Cell} cell
 * @property {boolean} hidden Le pion était caché
 */

/**
 * @typedef {Object} TokenLibraryEntry
 * @property {string} id
 * @property {string} name
 * @property {string} imageUrl
 * @property {'pc'|'npc'} kind
 * @property {number} sizeCells
 * @property {number} speedCells
 * @property {number} visionDim
 * @property {{ range: number, intensity: number, color: string }|null} emitsLight
 * @property {string} borderColor
 * @property {number|null} [maxHp]
 * @property {string} [folder] dossier de rangement dans la bibliothèque (C-11) — un seul niveau,
 *   absent = sans dossier. Rangement seul : il ne passe jamais dans un `Token` instancié.
 */

/**
 * @typedef {Object} SceneLibraryEntry
 * @property {string} levelId
 * @property {string} name
 * @property {string} thumbUrl
 * @property {GridType} gridType
 * @property {'uvtt'|'image'} source
 * @property {number} updatedAt
 * @property {{ walls: number, portals: number, lights: number }} [features] - Comptes de
 *   l'étage (G-3). Absent dans les catalogues publiés avant G-3 : rien n'est affiché, et la
 *   donnée n'est jamais réécrite.
 */

/**
 * Image partagée **en ce moment** avec les joueurs — chantier C-13, « Partage d'image ».
 *
 * ⛔ **Jamais enregistrée** : ni campagne, ni Firestore, ni localStorage. Elle transite par le nœud
 * d'état RTDB `session/{sessionId}/sharedImage` le temps de l'affichage, et ce nœud est effacé à la
 * fermeture. Un F5 la retrouve donc tant qu'elle est ouverte, et plus jamais ensuite.
 *
 * L'`id` désigne *ce* partage : une fermeture n'efface le nœud que s'il porte encore cet `id`, pour
 * qu'une croix tardive n'emporte pas une image plus récente.
 * @typedef {Object} SharedImage
 * @property {string} id
 * @property {string} dataUrl image réduite au format TV, `data:image/…`
 * @property {number} width largeur en pixels de l'image transmise
 * @property {number} height hauteur en pixels de l'image transmise
 * @property {number} at horodatage du partage (ms epoch)
 */

/**
 * Présence d'un client connecté.
 * @typedef {Object} Presence
 * @property {'gm'|'players'} role
 * @property {number} at
 * @property {number} build
 * @property {string} label
 */

/**
 * Aperçu temporaire de déplacement, distinct de la campagne et de son instantané.
 * Le propriétaire est la clé clientId du dictionnaire rendu par le transport.
 * @typedef {Object} MovePreview
 * @property {string} planId
 * @property {number} revision
 * @property {string} levelId
 * @property {string} tokenId
 * @property {Cell} start
 * @property {Cell[]} path
 * @property {Cell} destination
 * @property {number} remaining
 */

/**
 * Événement réseau sur le canal temps réel.
 * @typedef {Object} NetEvent
 * @property {string} type
 * @property {object} payload
 * @property {number} at
 * @property {'gm'|'players'} by
 * @property {boolean} [recovered] Mutation rattrapée après un instantané, sans animation historique
 */

/**
 * État du tour actif (session liée, non persisté).
 * @typedef {Object} Turn
 * @property {string} tokenId
 * @property {Cell} startCell
 * @property {string} startLevelId
 * @property {number} spentCells
 */

/**
 * @typedef {{channel: 'rtdb'|'firestore'|'mj-link', operation: string, failedAt: number, recoveredAt?: number}} SyncIncident
 */

// Ce fichier ne contient AUCUN code exécutable : uniquement des @typedef et l'export vide
// ci-dessous (ARCHITECTURE.md §1 et §3). Le rendu Canvas utilise les types DOM natifs.

export {}
