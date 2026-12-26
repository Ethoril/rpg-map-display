// @ts-check

/**
 * Taille maximale de texture de secours (en pixels) si la limite WebGL du GPU ne peut être interrogée.
 * Garantit la compatibilité sur les appareils mobiles et tablettes modestes.
 *
 * **Ce n'est pas le plafond de préparation des cartes**, qui vaut
 * `MAX_PREPARED_TEXTURE_PX` dans `scripts/resample.mjs` et se mesure sur le parc réel.
 * Les deux ont divergé volontairement : celui-ci est une hypothèse prudente là où on
 * ne sait pas, celui-là un budget assumé là où on a mesuré. Ne pas les réunifier.
 */
export const MAX_TEXTURE_FALLBACK = 4096;

/**
 * Plafond du ratio de résolution de rendu (devicePixelRatio cap).
 * Limite la consommation mémoire et la charge GPU sur les écrans ultra-haute densité.
 */
export const RENDER_RESOLUTION_CAP = 1.5;

/**
 * Durée minimale du maintien d'appui (en millisecondes) avant d'initier un glisser (drag).
 * Permet de distinguer un tap rapide d'une intention de déplacement de pion ou de carte.
 */
export const DRAG_HOLD_MS = 150;

/**
 * Durée d'affichage d'un ping, en millisecondes (CdC §5.5, « marqueur animé ~2 s »).
 *
 * ⛔ **Comptée depuis la réception LOCALE, jamais depuis l'horodatage de l'émetteur.** Le
 * `Date.now()` du poste MJ est une horloge étrangère pour la tablette, et celle de ce projet a
 * été mesurée **5,3 s en avance** : un ping de 2 s jugé sur cet écart serait déjà expiré à
 * l'arrivée et **n'apparaîtrait jamais** là où il sert. Contrairement à l'animation d'un pion, un
 * ping n'a aucun état persistant à reconstituer, donc rien n'exige qu'il soit déterministe entre
 * postes — chacun l'affiche 2 s depuis sa propre réception, et la différence est inobservable.
 */
export const PING_DURATION_MS = 2000;

/**
 * Plafond du chemin envoyé dans un aperçu temporaire RTDB. Ne borne pas les règles de
 * déplacement : un aperçu trop volumineux est refusé explicitement, jamais tronqué.
 */
export const MOVE_PREVIEW_MAX_PATH_CELLS = 4096;

/** Fenêtre du double tap joueurs, en millisecondes ; taps de déplacement immédiats. */
export const DOUBLE_TAP_MS = 300;
/** Tolérance entre deux taps, en pixels écran indépendants du zoom. */
export const DOUBLE_TAP_DISTANCE_PX = 32;
/** Remplissage de portée renforcé pour la projection, à valider sur le matériel de jeu. */
export const MOVE_ZONE_FILL_ALPHA = 0.55;
/** Contour opaque de chaque case accessible, en pixels écran. */
export const MOVE_ZONE_OUTLINE_PX = 2.5;


/**
 * Clé de `sessionStorage` mémorisant le code de session du MJ.
 *
 * Cette mémorisation est **voulue** : elle fait qu'un F5 accidentel reprend la même session,
 * ce que le CdC §7 qualifie de scénario nominal. Mais `sessionStorage` survit à la
 * restauration d'onglets des navigateurs, si bien qu'une session peut coller après un
 * redémarrage complet — d'où le besoin d'un geste explicite pour la quitter.
 *
 * Domicile unique de la clé : elle est lue par `app/gm.js` et effacée par `ui/gm/panel.js`.
 */
export const GM_SESSION_STORAGE_KEY = 'rpg-gm-session-id';

/**
 * Plafond de la portée de vision des pions en cases.
 *
 * ⚠ **Il borne DEUX choses, pas une** — c'est ce qui rend son réglage moins anodin qu'il n'en a
 * l'air : la portée nocturne propre d'un PJ (`visionDim`), **et** le rayon du balayage de ligne
 * de vue en zone éclairée (`fogLayer.js`, `maxRangePx`). C'est donc l'horizon de vue absolu d'un
 * personnage, de nuit comme en plein jour. Il plafonne aussi le rayon d'une lumière
 * (`vision/lightField.js`).
 *
 * ⭐ **Passé de 20 à 40 le 21/09/2026, décision du mainteneur** : « on avait mis à 20 pour des
 * histoires de performance qui ne sont pas vraiment un sujet pour finir ». À 1,5 m la case, 20
 * cases arrêtaient la vue à 30 m — court pour du combat en extérieur, où la carte est dégagée et
 * où rien ne justifie que l'horizon tombe si près.
 *
 * ⚠ **Le coût ne se paie que si on s'en sert.** Le balayage de vision coûte en nombre de segments,
 * pas en rayon : l'élargir ne change presque rien tant qu'aucun pion ni aucune lampe ne dépasse
 * 20. En revanche le champ lumineux coûte en surface, donc une lampe réglée à 40 coûte QUATRE
 * FOIS une lampe réglée à 20. ⛔ Aucune mesure n'a été prise sur la tablette à ce nouveau
 * plafond : la référence connue est 5,62 ms par image pour 300 ms de budget (26/08/2026), donc la
 * marge est large, mais elle n'est pas vérifiée pour ce cas.
 */
export const VISION_MAX_RANGE_CELLS = 40;

/**
 * Ténèbres partielles (G-7, lot 2) : portée, en cases, du regard qui traverse une zone `partial`.
 * En deçà, la zone se traverse ; au-delà, elle arrête le regard comme une zone `total`. Choix du
 * mainteneur du 07/12/2026 (« portée réduite ») ; la valeur, ni le cadrage ni les livres recensés
 * ne la donnent : voir `docs/QUESTIONS-EN-ATTENTE.md`.
 */
export const PARTIAL_OBSCURE_SIGHT_CELLS = 2;

/**
 * Côtés du polygone qui remplace le cercle de ténèbres dans le balayage de vision (G-7, lot 2).
 * Polygone INSCRIT (voir `obscuringRingSegments`).
 */
export const OBSCURE_RING_SIDES = 24;

/**
 * Plafond de la charge base64 d'un masque de fog encodé, avant publication au réseau.
 *
 * **Budget assumé, mesuré le 01/08/2026** avec l'encodeur du projet dans Chromium, sur
 * des masques à 90 % explorés — le pire cas, le bord étant alors le plus découpé :
 *
 * | Étage | Masque 8 px/case | Charge base64 |
 * |---|---|---|
 * | `testbig150`, 65 × 71 — la plus grande du dépôt | 520 × 568 | **13,4 Kio** |
 * | hypothétique 100 × 100 | 800 × 800 | 18,7 Kio |
 * | 130 × 142, quatre fois la surface de `testbig150` | 1040 × 1136 | 25,7 Kio |
 *
 * La charge croît **moins vite que la surface** — quadrupler la carte ne double même pas
 * la charge, deflate absorbant le reste. Ce plafond laisse donc près du double de marge
 * au-delà de la plus grande carte imaginée, tout en restant loin du plafond Firestore de
 * 1 Mio.
 *
 * **Pourquoi une borne explicite ici.** La charge est stockée en base64 **brut**, sans
 * préfixe `data:`, faute de quoi `assertNoTransientAssetUrls` la refuserait à 24 Kio.
 * Elle échappe donc à cette garde — et ce projet a déjà perdu une campagne sur une
 * charge non bornée (`ETAT.md`). C'est `vision/fog.js` qui porte la borne à sa place.
 *
 * Comparé à une longueur de chaîne base64, donc légèrement plus strict que le nombre
 * d'octets du PNG : conservateur, ce qui est le bon sens pour un plafond.
 */
export const FOG_MAX_ENCODED_BYTES = 51200;

/**
 * Résolution du masque raster de fog : 8 × 8 pixels de masque par case carte.
 *
 * Compromis entre finesse du bord révélé et taille de la charge publiée — c'est le facteur
 * qui gouverne `FOG_MAX_ENCODED_BYTES` juste au-dessus, dont le tableau donne les charges
 * mesurées à cette résolution. Changer l'un oblige à remesurer l'autre.
 *
 * ⚠ **Domicile unique, et il l'est redevenu le 03/08/2026.** Une constante `FOG_PX_PER_CELL`
 * de même valeur existait depuis le lot 1a et n'était plus importée par personne, tandis que
 * la documentation normative — `CONVENTIONS.md` §3, `ARCHITECTURE.md` §1 — ne nommait qu'elle.
 * Le code lisait donc une constante non documentée et les documents en réglaient une morte :
 * le premier ajustement de résolution aurait été écrit au mauvais endroit et n'aurait rien
 * produit. Ne pas réintroduire l'ancien nom.
 */
export const FOG_MASK_PX_PER_CELL = 8;

/**
 * Opacités du voile de fog dans la **vue MJ**, par état de la case.
 *
 * La vue MJ est une carte de travail : le MJ doit *savoir* qu'une zone n'est pas
 * découverte sans cesser de la lire. Les deux valeurs se règlent donc **ensemble**.
 * Baisser la seule opacité du non-exploré vers celle de l'exploré rendrait les deux
 * états indiscernables — l'information « ils n'ont pas encore vu ça » disparaîtrait
 * au moment même où on croit la rendre plus lisible. Garder un écart net entre les
 * trois états (non exploré, exploré hors vision, vu) est la contrainte, pas le
 * niveau absolu de l'un d'eux.
 *
 * « Vu maintenant » vaut 0 : aucun voile, et donc aucune constante.
 */
export const FOG_VEIL_GM_UNEXPLORED = 0.5;
export const FOG_VEIL_GM_EXPLORED = 0.25;

/**
 * Opacités du voile dans la **vue joueurs**.
 *
 * Contrairement aux précédentes, celles-ci ne se règlent pas au goût : l'opacité pleine
 * du non-exploré est ce qui masque **mécaniquement** les pions qui s'y trouvent, la
 * couche de fog étant dessinée au-dessus des pions (L-04 §7). L'abaisser laisserait
 * transparaître un PNJ embusqué dans une zone que les joueurs n'ont jamais vue.
 */
export const FOG_VEIL_PLAYER_UNEXPLORED = 1;
export const FOG_VEIL_PLAYER_EXPLORED = 0.5;

/**
 * Atténuation de l'assombrissement lumineux dans la **vue MJ** — chantier Z, 26/08/2026.
 *
 * ⭐ **Ce n'est pas un nombre choisi au goût : c'est le rapport que le fog applique déjà.**
 * `FOG_VEIL_GM_UNEXPLORED` vaut la moitié de `FOG_VEIL_PLAYER_UNEXPLORED` (0,5 contre 1), et
 * `FOG_VEIL_GM_EXPLORED` la moitié de `FOG_VEIL_PLAYER_EXPLORED` (0,25 contre 0,5). Le MJ est
 * assombri **deux fois moins** que la table, dans les deux états, depuis L-04. La lumière
 * reprend ce rapport plutôt que d'en inventer un second.
 *
 * **Pourquoi il en faut un.** Mesuré le 26/08 : sur `manoir-rdc` — ambiante nulle, zéro source
 * déclarée — le champ est vide, donc la modulation est noire, donc la carte disparaît. La vue
 * MJ étant sous le fog, le mainteneur perdrait le décor que le voile partiel lui laisse voir
 * **pour mener la partie**. Décision du mainteneur : « atténué comme le voile de fog ».
 *
 * ⚠ La vue joueurs, elle, n'est pas atténuée : c'est ce que la table doit voir.
 */
export const LIGHT_GM_DARKNESS_RATIO = 0.5;

/**
 * Plancher de luminosité pour une zone VUE mais NON ÉCLAIRÉE — décision du mainteneur du
 * 07/09/2026 : « une zone vue sans lumière doit être rendue en niveaux de gris, c'est pas mal
 * pour montrer le côté vision nocturne ».
 *
 * Sans lui, `LightLayer` peignait cette zone en noir opaque : le brouillard révèle honnêtement
 * la portée nocturne d'un PJ (`visionDim`, Terme 2 de la règle tactique — voir `vision/fog.js`)
 * mais la modulation, elle, y était vide, donc le décor y disparaissait entièrement.
 *
 * ⭐ **Ce n'est pas une mesure, c'est un jugement d'œil** — réglable en ce seul endroit.
 * ✅ **Validé à la table le 09/09/2026** : « le gris est parfait ». ⛔ Ne pas le retoucher sans
 * un nouveau verdict d'œil du mainteneur.
 */
export const LIGHT_NIGHT_VISION_FLOOR = 0.35;

/**
 * Gain de saturation du champ amplifié consommé par le stencil de DÉSATURATION — décision du
 * mainteneur du 10/09/2026, en séance : « avec un pion PJ qui est dans le noir, quand j'ajoute
 * une lumière ça modifie bien son champ de vision, ce qui est cool. Mais il continue à voir en
 * niveaux de gris alors que dans le champ de la lumière il devrait voir en couleur. »
 *
 * ⛔ **Le défaut mesuré.** `LightField.compose` peint chaque source en dégradé radial LINÉAIRE
 * (alpha = intensité au centre, 0 au bord), et jusqu'ici le stencil rongeait son alpha par ce
 * champ BRUT en `destination-out` — donc proportionnellement à lui. Le gris résiduel valait
 * `1 − alpha` :
 *
 * | position dans le halo | alpha du champ | gris résiduel (avant) |
 * |---|---|---|
 * | centre | 1,00 | 0 % — couleur pleine |
 * | mi-rayon | 0,50 | **50 %** |
 * | trois quarts | 0,25 | **75 %** |
 *
 * La plus grande partie d'un halo restait donc grise — c'était écrit au §9.3 du chantier Z
 * comme un choix voulu (« la désaturation s'estompe quand la lumière monte »), et l'usage l'a
 * démenti.
 *
 * ⭐ **Ce que ce gain corrige : la nature sépare la clarté de la vision des couleurs.** La
 * clarté du décor reste progressive (`LIGHT_NIGHT_VISION_FLOOR` ci-dessus, INCHANGÉ), mais la
 * vision des couleurs a un SEUIL — vision scotopique contre photopique. Le champ amplifié est
 * le champ dessiné `LIGHT_COLOR_VISION_GAIN` fois sur lui-même en `lighter`, ce qui sature vite
 * son alpha vers 1 : `alpha' = min(1, GAIN × alpha)`.
 *
 * À `GAIN = 4` :
 *
 * | position dans le halo | alpha du champ | alpha amplifié | gris résiduel (après) |
 * |---|---|---|---|
 * | centre | 1,00 | 1,00 | 0 % |
 * | mi-rayon | 0,50 | 1,00 (saturé) | **0 %** — couleur pleine |
 * | trois quarts | 0,25 | 1,00 (saturé) | **0 %** — couleur pleine |
 * | frange extérieure (>75 %) | <0,25 | <1,00 | dégradé, jusqu'à 100 % au bord |
 *
 * La couleur revient dès un quart de l'intensité crête, et il ne reste un dégradé que dans le
 * dernier quart du rayon — exactement le seuil demandé.
 *
 * ⚠ **Ce n'est pas une mesure, c'est l'hypothèse du mainteneur** — à confirmer ou ajuster à
 * l'œil, comme `LIGHT_NIGHT_VISION_FLOOR`. Sert UNIQUEMENT à ronger le stencil de désaturation
 * (`LightLayer._construireStencilCouleur`) — le plancher de luminosité continue de suivre le
 * champ réel, non amplifié.
 */
export const LIGHT_COLOR_VISION_GAIN = 4;

/**
 * Opacité du HALO d'une lampe allumée, appliqué en `screen` sur le décor — décision du
 * mainteneur du 02/10/2026.
 *
 * ⭐ **Pourquoi un halo.** L'export Dungeon Alchemist « lumières dans le VTT » rend une image de
 * nuit SANS lueur peinte : le champ lumineux, qui ne fait que multiplier le décor, n'y montrait
 * rien d'une lampe allumée. Le halo (`LightField.glowCanvas`, profil `intensité × (1 − t)²`)
 * ajoute la couleur de la source par-dessus, APRÈS le `multiply` et la désaturation pour que
 * cette couleur survive.
 *
 * ⭐ **`screen`, jamais `lighter`** : `1 − (1 − décor)(1 − halo)` ne dépasse jamais le blanc et
 * s'amortit sur un décor déjà clair, là où l'additif brûlerait le cœur en aplat blanc. À 0,85 et
 * à intensité 1, une lampe orangée (`#ffa54f`) porte au centre un pixel noir à
 * ≈ (217, 140, 67) — nettement vue — et n’en apporte plus que le quart à mi-portée.
 *
 * ⚠ **Ce n'est pas une mesure, c'est un jugement d'œil** — à confirmer à la table, comme
 * `LIGHT_NIGHT_VISION_FLOOR`. Le halo ne touche JAMAIS le champ qui nourrit la vision.
 */
export const LIGHT_GLOW_GAIN = 0.85;

/**
 * Les quatorze marqueurs d'état — **liste close**, CdC §12 Q7 tranchée le 04/08/2026.
 *
 * L'assertion de constance posée sur le littéral ci-dessous n'est pas décorative : elle fait
 * de ce tableau une union de littéraux, dont `StatusMarker` est dérivé. `Object.freeze([...])`
 * élargirait à `string` et viderait l'union de son sens — mesuré sur TypeScript 5.9.3. Ne pas
 * la retirer, et ne pas non plus écrire cette assertion dans un commentaire de documentation :
 * elle y serait lue comme une annotation de déclaration, et `const` n'est pas un type.
 *
 * **L'ordre est celui de la troncature**, du plus décisif au moins décisif : ce qui change ce
 * qu'un personnage peut faire ce tour-ci passe devant ce qui lui coûte des points de vie.
 * C'est un arbitrage de jeu, à confirmer après une séance qui verra cinq marqueurs sur un
 * pion (`TRANCHE-L09-MARQUEURS.md` §3). L'ordre alphabétique masquerait `unconscious`
 * derrière `deafened`, ce qui serait absurde à la table.
 */
export const STATUS_MARKER_IDS = /** @type {const} */ ([
  'dying',
  'unconscious',
  'incapacitated',
  'prone',
  'stunned',
  'entangled',
  'terror',
  'fear',
  'blinded',
  'deafened',
  'broken',
  'frenzy',
  'fatigued',
  'ablaze',
  'bleeding',
  'poisoned',
  'tainted',
  'surprised',
  'weakened',
  'charmed',
  'compelled',
  'diseased',
  'slowed',
  'dazed',
  'defenseless',
  'overloaded',
]);

/** @typedef {typeof STATUS_MARKER_IDS[number]} StatusMarker */
/** @typedef {'damage'|'control'|'senses'|'mind'} StatusCategory */

/**
 * Catégorie de chaque état. Sert au palier intermédiaire, où quatre points dédoublonnés
 * remplacent les icônes : « blessé **et** entravé », sans prétendre dire lequel.
 *
 * @type {Record<StatusMarker, StatusCategory>}
 */
export const STATUS_MARKER_CATEGORY = {
  dying: 'damage',
  unconscious: 'senses',
  incapacitated: 'control',
  prone: 'control',
  stunned: 'control',
  entangled: 'control',
  terror: 'mind',
  fear: 'mind',
  blinded: 'senses',
  deafened: 'senses',
  broken: 'mind',
  frenzy: 'mind',
  fatigued: 'control',
  ablaze: 'damage',
  bleeding: 'damage',
  poisoned: 'damage',
  tainted: 'damage',
  surprised: 'control',
  weakened: 'control',
  charmed: 'mind',
  compelled: 'mind',
  diseased: 'damage',
  slowed: 'control',
  dazed: 'control',
  defenseless: 'control',
  overloaded: 'control',
};

/**
 * Couleur de chaque catégorie. **Deux de ces valeurs ne sont pas libres.**
 *
 * `#ef4444` est déjà l'indicateur d'état des portails (`portals.js`) et la couleur par défaut
 * d'un gabarit : collision assumée, rouge = dégâts vaut plus qu'une unicité de teinte, et un
 * trait fin ne se confond pas avec un disque plein posé sur un pion.
 *
 * ⚠ `control` ne prend **pas** l'orange `#f97316`, qui est la couleur des murs
 * (`walls.js:38`) — un point orange sur un pion et un mur orange se scannent ensemble sur
 * l'écran de cast. Le jaune `#facc15` est déjà celui des points de marqueurs. Ne pas
 * « harmoniser » vers l'orange plus tard : ce serait revenir à la collision évitée.
 *
 * @type {Record<StatusCategory, string>}
 */
export const STATUS_MARKER_CATEGORY_COLORS = {
  damage: '#ef4444',
  control: '#facc15',
  senses: '#64748b',
  mind: '#a855f7',
};

/**
 * Libellés français, pour le sélecteur du panneau MJ et la bande de sélection de la tablette
 * (C-9), qui les affiche à l'appui sur un badge.
 *
 * Table distincte des deux précédentes, et c'est délibéré : les réunir obligerait le schéma
 * à importer des libellés d'interface (`CONVENTIONS.md` §7, identifiants en anglais).
 *
 * @type {Record<StatusMarker, string>}
 */
export const STATUS_MARKER_LABEL_FR = {
  dying: 'Mourant',
  unconscious: 'Inconscient',
  incapacitated: 'Neutralisé',
  prone: 'À terre',
  stunned: 'Sonné',
  entangled: 'Empêtré',
  terror: 'Terreur',
  fear: 'Peur',
  blinded: 'Aveuglé',
  deafened: 'Assourdi',
  broken: 'Brisé',
  frenzy: 'Frénésie',
  fatigued: 'Exténué',
  ablaze: 'En flammes',
  bleeding: 'Hémorragique',
  poisoned: 'Empoisonné',
  tainted: 'Souillé',
  surprised: 'Surpris',
  weakened: 'Affaibli',
  charmed: 'Charmé',
  compelled: 'Contraint',
  diseased: 'Malade',
  slowed: 'Ralenti',
  dazed: 'Stupéfait',
  defenseless: 'Vulnérable',
  overloaded: 'Surchargé',
};

/**
 * Identifiants clos des 3 états de santé d'un PNJ (Chantier Q §3.2).
 * @type {('unharmed'|'wounded'|'critical')[]}
 */
export const HEALTH_STATE_IDS = ['unharmed', 'wounded', 'critical'];

/**
 * Libellés français des états de santé pour l'inspecteur MJ uniquement (Chantier Q §3.2).
 * Table distincte des identifiants (CONVENTIONS §7).
 * @type {Record<'unharmed'|'wounded'|'critical', string>}
 */
export const HEALTH_STATE_LABEL_FR = {
  unharmed: 'Indemne',
  wounded: 'Blessé',
  critical: 'Mal en point',
};

/**
 * Taille et géométrie du compteur chiffré au coin haut-gauche (Chantier Q §5.5).
 * **Toutes les grandeurs sont en pixels ÉCRAN** (divisées par le zoom au dessin).
 *
 * ⚠ Ne dépend NI du zoom NI du diamètre du pion (arbitrage 1).
 * ⚠ Ne possède aucun seuil de disparition au dézoom (arbitrage 1 & §5.5).
 */
export const TOKEN_HP_BADGE_FONT_SIZE_PX = 11;
export const TOKEN_HP_BADGE_PADDING_X_PX = 4;
export const TOKEN_HP_BADGE_HEIGHT_PX = 16;

/**
 * Où le cartouche de PV touche le pion, en part de la largeur du pion : son coin bas-droit se pose
 * là où la diagonale du coin haut-gauche croise le portrait rond — (1 − 1/√2) / 2 ≈ 0,146 — un peu
 * en dedans, pour qu'il morde le bord au lieu de flotter à côté (01/10/2026).
 */
export const TOKEN_HP_BADGE_INSET_RATIO = 0.18;

/**
 * Pastille du numéro d'exemplaire (C-15), en pixels ÉCRAN comme le cartouche de PV : lisible sur la
 * TV quel que soit le zoom, sans seuil de disparition — les joueurs en ont besoin pour suivre « le 2 ».
 */
export const TOKEN_COPY_BADGE_RADIUS_PX = 10;
export const TOKEN_COPY_BADGE_FONT_SIZE_PX = 12;


/**
 * Géométrie des badges. **Toutes ces valeurs sont en pixels ÉCRAN**, jamais en pixels carte :
 * la couche de rendu travaille en espace carte et le zoom est appliqué par-dessus, donc une
 * grandeur absolue s'écrit ici en pixels écran puis se divise par le zoom au dessin. Un
 * garde-fou écrit dans le mauvais espace ne borne rien — c'était le défaut du chantier K, qui
 * variait d'un facteur 50 sur la plage de zoom.
 *
 * Les deux ratios diffèrent parce que les deux paliers n'ont pas le même nombre
 * d'emplacements. Une rangée de `n` badges de ratio `r` espacés de 1,1 occupe
 * `r × (1,1n − 0,1)` fois le diamètre du pion : à 0,26 quatre emplacements débordent
 * (1,118 D) quand trois tiennent (0,832 D) ; le palier des points en exige quatre — une
 * catégorie chacun — d'où 0,22, qui tient en 0,946 D.
 */
export const BADGE_DIAMETER_RATIO = 0.26;
export const BADGE_DOT_DIAMETER_RATIO = 0.22;

/** Sous 14 px de badge, un glyphe de viewBox 512 devient une tache : on passe aux points. */
export const BADGE_ICON_MIN_PX = 14;

/** Sous 20 px de pion, même quatre points ne tiennent plus : un seul point neutre. */
export const BADGE_DOT_MIN_TOKEN_PX = 20;

/** Plancher d'un point, pour qu'il reste un point et non un pixel. */
export const BADGE_DOT_MIN_PX = 3;

/**
 * Trois emplacements, **jamais quatre** — et le dernier porte le compte `+N` en cas de
 * débordement. Nommer cette constante « max icônes » invitait à dessiner un quatrième badge
 * à côté des trois, qui sortait du pion.
 */
export const BADGE_ROW_SLOTS = 3;

/** Pas d'arrondi de la rastérisation, pour ne pas re-rastériser à chaque cran de pinch. */
export const BADGE_RASTER_STEP_PX = 2;

/**
 * Plafond du cache de rastérisation. Dix tailles distinctes apparaissent sur toute la plage
 * de zoom pour des pions de 1 à 3 cases, soit 140 entrées au pire théorique ; l'usage réel
 * n'expose que trois à cinq états simultanés.
 */
export const STATUS_ICON_CACHE_LIMIT = 128;

/**
 * Icône du pion monté (chantier C-9) : la tête de cheval de game-icons.net, normalisée comme les
 * icônes d'état mais hors de `assets/icons/status/`, qui fait autorité sur les 14 marqueurs.
 */
export const MOUNTED_ICON_URL = 'assets/icons/mounted.svg';

/**
 * Durée d'affichage du nom d'un badge d'état, après un appui dans la bande de sélection de la
 * tablette (chantier C-9) — « quelques secondes », le temps de le lire à voix haute à la table.
 */
export const SELECTION_STRIP_LABEL_MS = 2500;

/** Monté, le budget de déplacement est doublé — décision du mainteneur du 01/10/2026. */
export const MOUNTED_SPEED_MULTIPLIER = 2;

/**
 * Demi-largeur de la capsule de désignation d'une porte, en cases.
 *
 * Elle valait **0,5**, soit une case entière de bande autour du segment, et c'était trop :
 * retour de table du 05/08/2026, « si un pion est sur une case adjacente aux portes, souvent
 * on ouvre/ferme la porte au lieu de sélectionner le pion ». Le déséquilibre n'était pas dans
 * cette valeur seule mais dans son rapport à l'autre : **le pion se désigne sans aucune
 * tolérance** (la case exacte), la porte avec une demi-case tout autour.
 *
 * L'arithmétique de la table le dit : à la vue « carte entière » — la vue normale de la
 * tablette — une case fait 33 px à l'écran (cf. `hardware_measurements`), donc l'ancienne
 * bande faisait 17 px quand un doigt en couvre une quarantaine. Le tap sortait de la case du
 * pion, entrait dans la bande de la porte, et la porte gagnait.
 *
 * Précision qui a failli me faire écrire un test creux : la comparaison est `dist < maxDist`,
 * **stricte**, et une porte court sur une arête de case. Viser le centre exact de la case
 * voisine — à une demi-case pile — ne déclenchait donc **déjà** rien à 0,5. La zone-piège
 * n'était pas ce centre mais tout ce qui se trouve entre lui et la porte, du côté vide : le
 * doigt qui manque le pion d'un tiers de case y tombait. C'est cette bande-là que 0,25 divise
 * en deux, et c'est ce point-là que pinne `tests/portals.test.mjs`, cas 6.
 *
 * ⚠ La contrepartie est réelle et assumée : à 0,25 la bande ne fait plus que 8 px à l'écran à
 * cette vue-là, donc **les portes deviennent plus difficiles à viser quand la carte est
 * dézoomée**. C'est le sens du « un peu réduire » demandé — un tap manqué rend désormais un
 * « rien sélectionné » plutôt qu'une porte ouverte par surprise, ce qui est le bon sens de
 * l'erreur. Si la visée devient pénible, c'est cette constante qu'il faut remonter, et elle
 * est seule : les deux vues l'importent depuis `js/input/portalHit.js`.
 *
 * ⚠ **Ce plancher en unités carte reste celui qui compte à fort zoom.** À zoom 1, il vaut 35
 * unités (0,25 case × 140 px/case) et c'est lui qui donne la capsule — le plancher écran
 * ci-dessous, ramené en unités carte par `/ zoom`, ne redevient déterminant qu'au dézoom.
 */
export const PORTAL_HIT_CELL_RATIO = 0.25;

/**
 * Plancher en pixels ÉCRAN de la capsule de désignation d'une porte — décision du mainteneur du
 * 10/09/2026, à côté de `PORTAL_HIT_CELL_RATIO` ci-dessus, qui reste le plancher en unités carte.
 *
 * **Le fait mesuré qui l'a motivé.** Vue joueurs, étage 02 du village, cadrage « étage entier » :
 * zoom 0,193. `PORTAL_HIT_CELL_RATIO` (0,25 case) y vaut **6,8 px écran** — un doigt ne fait pas
 * 6 px. Balayage complet de l'erreur de visée avec le code réel, sur `portal-5` et son PJ
 * voisin : la porte répond de **0 à 6,5 px**, puis **personne** de 6,5 à 8,5 px (un trou mort),
 * puis le pion à partir de **8,5 px** — les deux zones ne se recouvrent jamais, le mainteneur ne
 * peut viser ni l'une ni l'autre dans l'intervalle.
 *
 * 20 px : aligné sur `TOKEN_HIT_MARGIN_SCREEN_PX` (24), légèrement en-deçà pour que la porte
 * reste, à distance égale, un peu moins gourmande que le pion qu'elle départage.
 *
 * ⛔ **Pourquoi une bande constante à l'écran ne rouvre pas le danger que ce fichier interdisait
 * jusqu'ici.** Le motif d'origine reste vrai d'une conversion nue : une bande constante à l'écran
 * couvre d'autant plus de cases que la carte est dézoomée. Il est levé ici par DEUX choses,
 * aucune seule ne suffisant :
 *
 *  1. Le plafond `PORTAL_HIT_MAX_CELL_RATIO` ci-dessous empêche la capsule de déborder sans
 *     borne quand on dézoome — c'est précisément ce qu'une conversion nue n'avait pas.
 *  2. Le départage par distance entre porte et pion (`js/input/portalHit.js`,
 *     `js/input/tokenHit.js`) : une porte élargie ne gagne un tap que si elle est *réellement*
 *     plus proche que le pion candidat. Le danger que ce fichier redoutait était la priorité
 *     **inconditionnelle** de la porte sur le pion, et cette priorité n'existe plus — voir
 *     `js/ui/player/bootstrap.js` et `js/app/gm.js`.
 */
export const PORTAL_HIT_SCREEN_FLOOR_PX = 20;

/**
 * Plafond de la capsule de désignation d'une porte, en fraction de case carte — compagnon de
 * `PORTAL_HIT_SCREEN_FLOOR_PX` ci-dessus, décision du mainteneur du 10/09/2026.
 *
 * Sans lui, le plancher écran grossirait sans borne au dézoom et finirait par couvrir plusieurs
 * cases. 0,75 : même plafond que `TOKEN_HIT_MAX_CELL_RATIO`, pour que porte et pion se dézooment
 * avec la même règle et qu'aucun des deux ne prenne l'avantage par une borne différente.
 */
export const PORTAL_HIT_MAX_CELL_RATIO = 0.75;

/**
 * Type de l'événement qui congédie les autres sessions MJ. Nommé ici parce qu'il est écrit à
 * deux endroits — publication et réception — et qu'une faute de frappe entre les deux ne
 * produirait aucune erreur : juste un bouton sans effet, ce qui est le pire des deux mondes.
 *
 * **L'éviction est coopérative, et ne peut pas ne pas l'être.** Personne ne coupe la connexion
 * d'un autre appareil à distance : le MJ congédié la coupe lui-même en recevant l'événement.
 * Conséquences à connaître avant de s'y fier — un onglet en veille profonde ne se congédiera
 * qu'à son réveil, et un appareil hors réseau jamais.
 *
 * ⛔ **Ne pas « améliorer » en supprimant les entrées de présence des autres.** Ça aurait l'air
 * de marcher : la liste se vide sous les yeux. Puis le heartbeat de chaque client les recrée
 * quelques secondes plus tard (`FirebaseTransport.publishPresence`), toujours connectés,
 * toujours en train de publier. Vider un affichage n'a jamais déconnecté personne.
 */
export const SESSION_EVICT_GM_EVENT = 'session.evictGm';

/**
 * Demande de rediffusion du masque de vision courante, adressée au MJ par une vue joueurs.
 *
 * Le masque de vision est un **delta**, et rien ne le rejoue : le canal borne son écoute
 * strictement après la dernière clé connue (`FirebaseTransport._subscribeLive`), et
 * l'instantané ne transporte que la campagne, l'étage actif et la sélection. Une vue joueurs
 * qui arrive — ou qui revient après que Chrome a abandonné le contexte de son onglet — n'a
 * donc aucun moyen de retrouver la vision par elle-même. Le masque **exploré**, lui, revient
 * de `localStorage` : c'est cette asymétrie qui produisait le symptôme observé le 6 août 2026,
 * « le fog revient en version explorée là où les PJ devraient voir ».
 *
 * ⛔ **Ne pas « simplifier » en persistant le masque de vision comme l'exploré.** Ça aurait
 * l'air de marcher, et c'est plus court. Mais un masque restauré depuis le disque est un
 * masque d'avant l'absence : la tablette afficherait de la vision directe là où les PJ ne
 * voient plus, jusqu'à la prochaine mise à jour. La vision est la seule chose que le MJ
 * recalcule ; elle doit venir de lui, pas d'une archive.
 */
export const VISION_REQUEST_EVENT = 'vision.request';

/**
 * Épaisseurs des indicateurs d'état de porte, **en pixels écran**.
 *
 * Elles étaient écrites en pixels **carte**, à l'intérieur du contexte que
 * `camera.applyToContext` met à l'échelle par `ctx.scale(zoom, zoom)` — donc justes à zoom 1
 * et nulle part ailleurs. Mesuré sur le rendu réel, fog révélé : à la vue « carte entière »
 * (zoom 0,238), le trait de la porte verrouillée tombait à **1 px** d'épaisseur et son
 * cadenas — le seul signe qui la distingue d'une porte fermée — ne pesait plus que **2 px**
 * d'encre, contre 4 px et 16 px à zoom 1. Le pointillé vert de la porte ouverte, lui,
 * n'atteignait plus aucun pixel saturé : `[4, 4]` en pixels carte donne des tirets de 0,95 px
 * sous une épaisseur de 0,71 px, soit une teinte et non une couleur.
 *
 * ⭐ C'est le défaut du chantier K et de L-09, à un troisième endroit : **une grandeur écrite
 * dans le mauvais espace**. La règle du projet ne change pas — toute taille d'indicateur
 * s'écrit en pixels écran, puis se divise par le zoom au moment de tracer.
 *
 * Le rayon du cadenas est en outre borné par la longueur de la porte à l'écran : sur une porte
 * courte et une carte très dézoomée, un disque de taille fixe finirait par la recouvrir
 * entièrement, ce qui ne dirait plus « verrouillée » mais « quelque chose ici ».
 */
export const PORTAL_OPEN_LINE_SCREEN_PX = 3;
export const PORTAL_OPEN_DASH_SCREEN_PX = 4;
/**
 * Porte fermée : mêmes grandeurs que la porte ouverte, en rouge.
 *
 * ⭐ Elle ne se dessinait pas du tout, au motif que « l'image de fond contient déjà la porte
 * fermée ». C'est vrai du dessin de la carte, et faux de la lecture à la table : sur une carte
 * chargée, une porte fermée se confond avec le décor et rien ne distingue « fermée » de « pas
 * une porte ». Signalé par le mainteneur après la séance du 16 août 2026.
 *
 * La géométrie est **identiquement** celle du vert : les deux états sont des jumeaux qui ne
 * diffèrent que par la couleur, et cette symétrie est ce qui les rend lisibles ensemble. Elle
 * hérite aussi de la seule chose qui compte ici — des tirets mesurés en pixels **écran**, donc
 * encore visibles à la vue « carte entière » de la tablette.
 */
export const PORTAL_CLOSED_LINE_SCREEN_PX = 3;
export const PORTAL_CLOSED_DASH_SCREEN_PX = 4;
export const PORTAL_LOCKED_LINE_SCREEN_PX = 4;
export const PORTAL_LOCK_DOT_RADIUS_SCREEN_PX = 5;
export const PORTAL_LOCK_DOT_MAX_SEGMENT_RATIO = 0.35;
export const PORTAL_LOCK_DOT_BORDER_SCREEN_PX = 1.5;

/**
 * Durée du battement qui signale « cette porte est verrouillée » après un tap sans effet.
 *
 * `TRANCHE-L05-PORTES.md` §7.6 l'exigeait dès la conception — « depuis `locked`, un tap ne
 * fait rien **et le signale** » — et seule la première moitié avait été livrée : le code
 * sortait en silence. Un geste sans effet ni explication est indiscernable d'une panne, et
 * c'est ce qui a fait croire que l'état verrouillé n'était pas implémenté.
 *
 * 600 ms : assez pour être vu après que le doigt se soit relevé, assez court pour ne pas
 * survivre au geste suivant. Le battement passe par `animationActive`, donc par la boucle de
 * rendu à la demande — il ne pose aucun minuteur propre.
 */
export const PORTAL_LOCKED_FLASH_MS = 600;

/**
 * Angle d'ouverture du cône en degrés (convention D&D 5e : 60°).
 */
export const CONE_ANGLE_DEG = 60;

/**
 * Diamètre cible de la poignée de pointe / centre d'un gabarit, en pixels ÉCRAN.
 */
export const TEMPLATE_VERTEX_HANDLE_PX = 24;

/**
 * Ratio maximal du rayon de la poignée par rapport à la portée en pixels écran.
 * Évite d'engloutir le corps d'un cône de rayon 1 dézoomé.
 */
export const TEMPLATE_VERTEX_HANDLE_MAX_RATIO = 0.4;

/**
 * Tolérance de désignation des pions au doigt, en pixels ÉCRAN.
 *
 * Contrairement aux portes (`PORTAL_HIT_CELL_RATIO` qui est une grandeur en espace carte),
 * la tolérance d'un pion n'est pas une propriété de l'objet mais une compensation de l'imprécision
 * du doigt (grandeur écran).
 *
 * À la vue « carte entière » (zoom ~0.24), une case fait 33 px écran quand un doigt en couvre 40 px.
 * Une marge de 24 px écran permet de saisir facilement un pion même si le tap déborde légèrement du pion.
 *
 * Pour éviter d'attraper un pion situé 2 cases plus loin sur une carte très dézoomée, cette marge en pixels
 * est convertie en unités carte (`marginScreen / zoom`) puis plafonnée par `TOKEN_HIT_MAX_CELL_RATIO`
 * (0.75 case carte, strictement inférieur à 1 case). À la vue carte entière (33 px/case), 0.75 * 33 = 24.75 px,
 * ce qui laisse la marge de 24 px totalement active sans être restreinte artificiellement.
 */
export const TOKEN_HIT_MARGIN_SCREEN_PX = 24;
export const TOKEN_HIT_MAX_CELL_RATIO = 0.75;

/**
 * Torche par défaut, posée en séance depuis le panneau MJ sur un pion qui n'en portait pas.
 *
 * Ces valeurs ne sont pas inventées : ce sont celles de la torche synthétique de
 * `js/app/diag.js` (mesure du chantier Z sur le coût du champ lumineux), reprises ici pour
 * qu'une seule source décide de ce qu'est « une torche » par défaut — le diagnostic et
 * l'interface ne doivent pas dériver chacun de son côté.
 */
export const TOKEN_TORCH_DEFAULT = { range: 6, intensity: 1, color: '#ffdca8' };

/**
 * Auras déclarées par l'outil MJ (docs/CONTRAT-LIAISON-OUTIL-MJ.md §10.2, G-7 lot 3) : préfixe de
 * l'identifiant du gabarit (`aura:<auraId>`, ce qui le distingue de tout gabarit du MJ) et couleurs
 * de la zone (ambre) et des ténèbres (violet sombre).
 */
export const AURA_TEMPLATE_PREFIX = 'aura:';
export const AURA_ZONE_COLOR = '#f59e0b';
export const AURA_DARKNESS_COLOR = '#3b1d5e';

/**
 * Lampe par défaut, posée en séance par l'éditeur de lampes sur la case tapée (chantier C-2,
 * tranche 2) — même rôle que `TOKEN_TORCH_DEFAULT` juste au-dessus : une seule source décide de
 * ce qu'est « une lampe par défaut », pour que l'éditeur ne dérive jamais de son propre côté.
 *
 * `on: true` : une lampe qu'on vient de poser est allumée, cohérent avec la normalisation
 * d'import (`js/core/schema.js`, amendement C-2) où une lampe déclarée par un UVTT est allumée
 * par défaut. Couleur et portée reprises de `TOKEN_TORCH_DEFAULT` : même chaleur de lumière que
 * la torche synthétique du chantier Z.
 */
export const LIGHT_DEFAULT = { range: 6, intensity: 1, color: '#ffdca8', shadows: true, on: true };

/**
 * Tolérance de désignation d'une LAMPE au doigt (`js/input/lightHit.js`) — chantier C-2, tranche
 * 2, sur le motif corrigé le 10/09/2026 pour les portes juste au-dessus
 * (`PORTAL_HIT_CELL_RATIO` / `PORTAL_HIT_SCREEN_FLOOR_PX` / `PORTAL_HIT_MAX_CELL_RATIO`) :
 * `min( max(LIGHT_HIT_CELL_RATIO × échelle, LIGHT_HIT_SCREEN_FLOOR_PX / zoom), LIGHT_HIT_MAX_CELL_RATIO × échelle )`.
 *
 * **Le fait mesuré qui motive le plancher écran est le même que pour la porte** (voir
 * `PORTAL_HIT_SCREEN_FLOOR_PX` ci-dessus) : vue joueurs, cadrage « étage entier » sur une carte
 * 42×42, zoom 0,193 — une tolérance purement en unités carte y tombe à **6,8 px écran**, et un
 * doigt n'en fait pas 6.
 *
 * ⚠ Le MJ n'est pas cadré aussi large que la tablette, mais une lampe est un **point** — une
 * cible plus petite que l'arête d'une porte — donc le plancher écran y est encore plus justifié,
 * pas moins.
 */
export const LIGHT_HIT_CELL_RATIO = 0.3;
export const LIGHT_HIT_SCREEN_FLOOR_PX = 24;
export const LIGHT_HIT_MAX_CELL_RATIO = 0.75;

/**
 * Plafonds de l'image partagée avec les joueurs — chantier C-13, « Partage d'image ».
 *
 * `SHARED_IMAGE_MAX_PX = 1920` — le plus grand côté, après réduction côté MJ. **Dérivé, pas
 * choisi** : la TV castée affiche 1920 px de large (1080p). Au-delà, on transporterait et la
 * tablette décoderait des pixels que personne ne verra. ⛔ Jamais d'agrandissement : une image plus
 * petite part telle quelle.
 *
 * `SHARED_IMAGE_MAX_BYTES = 1_500_000` — longueur maximale du `data:` encodé, en caractères. L'image
 * transite par **un seul nœud RTDB** (`session/{id}/sharedImage`), relu en entier par chaque écran à
 * chaque F5 : un plafond bas garde ce transit court sur la liaison de la tablette, et reste très en
 * deçà des limites de la RTDB (10 Mo par chaîne). Au-delà, l'encodage baisse la qualité, puis
 * divise la taille par deux, comme pour les pions (`encodeWithinBudget` de `ui/gm/tokenMaker.js`).
 */
export const SHARED_IMAGE_MAX_PX = 1920;
export const SHARED_IMAGE_MAX_BYTES = 1_500_000;

export const TOKEN_BORDER_SCREEN_PX = 3;
export const TOKEN_SELECTION_RING_SCREEN_PX = 3;
export const TOKEN_SELECTION_OFFSET_SCREEN_PX = 4;



/**
 * Les seize couleurs de bordure de pion proposées au MJ (C-11, 01/10/2026) — des teintes sourdes,
 * « pas flashy », à la place d'un sélecteur de couleur complet. Données, pas thème : elles
 * marquent un pion sur la carte, elles ne suivent pas l'interface.
 *
 * ⚠ Une bordure hors palette reste valide (`isValidHexColor`) : les pions déjà créés gardent la
 * leur, et le sélecteur l'affiche comme « couleur actuelle » plutôt que de la remplacer.
 *
 * @type {ReadonlyArray<{ color: string, nom: string }>}
 */
export const TOKEN_BORDER_PALETTE = Object.freeze([
  { color: '#a8402f', nom: 'Rouge brique' },
  { color: '#c0673f', nom: 'Terre cuite' },
  { color: '#c9973a', nom: 'Ocre' },
  { color: '#b0a33f', nom: 'Moutarde' },
  { color: '#77863c', nom: 'Olive' },
  { color: '#6f9a6b', nom: 'Sauge' },
  { color: '#3f6e4a', nom: 'Vert forêt' },
  { color: '#3d7f7c', nom: 'Sarcelle' },
  { color: '#4f7ea8', nom: 'Bleu acier' },
  { color: '#34507f', nom: 'Bleu nuit' },
  { color: '#5a4f8f', nom: 'Indigo' },
  { color: '#7d4a7a', nom: 'Prune' },
  { color: '#b0697a', nom: 'Vieux rose' },
  { color: '#6e4f36', nom: 'Brun' },
  { color: '#6b7178', nom: 'Ardoise' },
  { color: '#d8cfbd', nom: 'Ivoire' },
]);

/** Bordure d'un pion neuf : la première de la palette. */
export const TOKEN_BORDER_DEFAULT = TOKEN_BORDER_PALETTE[0].color;

/**
 * Nombre de places retenues par `Campaign.removedLinkedPlaces` (contrat de liaison §7, révision du
 * 24/11/2026) : la case des pions liés retirés par `token.remove`, pour les reposer s'ils reviennent
 * avec le même `ref`. Pleine, l'entrée la plus ancienne sort. 200 couvre plusieurs rencontres de
 * vingt-cinq pions sans que la campagne enregistrée ne grossisse sans limite.
 */
export const LINKED_PLACES_MAX = 200;

/**
 * Plafond de points d'un trait du MJ (G-8). Le document Firestore `state/current` pèse 1 MiB au plus :
 * un trait à main levée brut compte des milliers de points. Borné à l'écriture (`simplifyStroke`) et
 * à la validation — leçon du bug F5, « le danger est le non borné ».
 */
export const DRAWING_MAX_POINTS = 100;

/**
 * Nombre de traits gardés par étage (G-8). Même raison que `DRAWING_MAX_POINTS` : le document
 * `state/current` de 1 MiB. Au plafond, un trait nouveau est refusé avec un message, jamais perdu en silence.
 */
export const DRAWINGS_MAX_PER_LEVEL = 50;

/**
 * Épaisseur maximale d'un trait, en cases (G-8) : au-delà, un trait couvrirait la carte. Même
 * principe de borne que les deux constantes précédentes.
 */
export const DRAWING_WIDTH_MAX_CELLS = 1;

/**
 * Marge de désignation d'un trait à la gomme (G-8), en pixels ÉCRAN : un doigt ou un curseur
 * attrape un trait fin quel que soit le zoom.
 */
export const DRAWING_HIT_SCREEN_PX = 20;

/**
 * Différenciation visuelle d'altitude des étages inférieurs empilés (`< actif`) — décision D7-A
 * (15/12/2026, `docs/QUESTIONS-EN-ATTENTE.md` §J-7).
 *
 * - `STACK_BELOW_DESATURATION_ALPHA` : part de désaturation (`globalCompositeOperation = 'saturation'`)
 *   appliquée aux étages inférieurs avant composition de l'étage actif ;
 * - `STACK_BELOW_VEIL_ALPHA` : léger voile ardoise (`rgba(15, 23, 42, α)`) pour lire l'altitude
 *   d'un coup d'œil sur Galaxy Tab S9 FE et TV castée sans masquer les pions ni le décor de la cour.
 *
 * ⚠ Jugement d'œil à confirmer sur matériel physique, comme `LIGHT_NIGHT_VISION_FLOOR`.
 */
export const STACK_BELOW_DESATURATION_ALPHA = 0.35;
export const STACK_BELOW_VEIL_ALPHA = 0.18;

/**
 * Seuil d'opacité (0..255) à partir duquel un pixel d'une découpe d'étage supérieur (`cutoutImageUrl`)
 * est considéré opaque et occulte donc les pions des étages inférieurs au hit-test (D6-B).
 */
export const STACK_CUTOUT_ALPHA_THRESHOLD = 128;

/**
 * Dimension maximale (en pixels) du masque d'alpha mis en cache pour tester en O(1) si un point
 * carte est recouvert par la découpe d'un étage supérieur (budget mémoire borné sur Tab S9 FE).
 */
export const STACK_CUTOUT_MASK_MAX_DIM = 512;
