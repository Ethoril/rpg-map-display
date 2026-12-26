# Cahier des Charges v2 : VTT Minimaliste & Hybride

> Révision du CdC initial après arbitrage. Les décisions tranchées sont en §2 et ne sont
> plus rediscutées. Schéma de données en §6, protocole en §7, lots et critères en §11.

---

## 1. Principe directeur

Le projet existe parce que **Owlbear Rodeo et Foundry VTT sont trop complexes et pas
intuitifs** en usage réel à table. Ce n'est pas un préambule : c'est le critère
d'arbitrage de toute décision fonctionnelle ultérieure.

**Règle de conception :** toute fonctionnalité ajoutée doit être utilisable sans
apprentissage par un joueur qui découvre la tablette en cours de partie. Si un ajout
demande une explication, il est soit à repenser au geste, soit à réserver à la vue MJ,
soit à retirer.

Corollaire opérationnel : la vue joueurs n'a **aucun menu**. Toute interaction joueur
est un geste direct sur la carte.

**Pourquoi construire plutôt qu'adopter.** L'argument n'est pas la fonctionnalité — Foundry
en a davantage et en aura toujours davantage. C'est que chaque écran d'outillage MJ est
arbitré au fil de l'usage, par la personne qui s'en sert. Un outil dont on a décidé
soi-même chaque contrôle ne peut pas devenir opaque à son utilisateur. C'est la
justification du projet, et c'est aussi pourquoi l'outillage MJ (§5.7) doit être conçu
progressivement et non spécifié d'un bloc à l'avance.

---

## 2. Décisions arbitrées

| Sujet | Décision |
|---|---|
| Écran tiers | La **tablette caste son écran** vers la TV. Duplication, pas vue indépendante. Le Mac ne stream jamais. |
| Vision joueurs | **Union de tous les pions PJ.** Pas de sélection, pas de vue par personnage. |
| Fog de guerre | **Persistant.** Les zones explorées restent mémorisées, par étage. |
| Déplacement joueurs | **Tap pion → préparation des étapes → second tap sur l’arrivée pour valider**. Clic hors zone : annuler le trajet, puis désélectionner. Aucun drag tactile. Amendement du 04/10/2026. |
| Déplacement MJ | **Drag libre** à la souris, sans contrainte d'atteignabilité. Seuil de ~150 ms pour distinguer tap et drag. |
| Conflit de saisie | Sans prise continue, **dernière écriture gagne**. Plus de préemption à gérer. |
| Multi-étage | **Scènes indépendantes reliées par points de liaison.** Pas de superposition alignée. |
| Nœud autoritaire | **Le Mac (poste MJ).** Il calcule vision + fog et publie les résultats. |
| Hébergement | GitHub Pages (app statique) + Firebase RTDB (temps réel) + Firestore (scènes). Images de carte dans le dépôt ; les gros packs sur un stockage objet externe en HTTPS (amendement du 07/12/2026, §4). |
| Cible de perf | **30 fps stables** sur la tablette, pas 60 fps crête. |
| Modèle de confiance | **Assumé et documenté** (§4bis). Aucun filtrage côté données. |
| Sources de cartes | UVTT **et** image simple avec calibration manuelle de grille. |

### Non-objectifs assumés

- Pas de visibilité inter-étages (ni trémie, ni balcon surplombant).
- Pas de fiches de personnage, jets de dés, chat, ni calcul d'initiative : l'ordre se calcule
  dans l'outil MJ, la carte ne fait que l'afficher.

> **Amendement du 06/12/2026 — la carte affiche l'ordre du tour, elle ne le calcule pas.** Le
> non-objectif « ni initiative » devient « ni calcul d'initiative » (décision D1 a du
> mainteneur, `docs/CADRAGE-FRISE-INITIATIVE-2026-12-06.md`). L'outil MJ envoie l'ordre dans
> `mj.turn { ref, order?, round? }` ; la carte le filtre et l'affiche sur la tablette en bandeau
> (voir l'amendement du même jour au §7). Aucun tri, aucun jet, aucun rejeu côté carte.
- Pas de moteur de règles autour des points de vie : ni calcul de dégâts, ni journal de
  blessures, ni dérivation automatique d'un état de santé depuis un compteur. Le compteur
  lui-même, en revanche, existe depuis le 06/08/2026 — voir l'encadré sous cette liste.
- Pas de snapshot ni de restauration de positions.
- Un groupe séparé sur deux étages ne peut être observé que d'un étage à la fois.

> **Amendement du 06/08/2026 — les points de vie entrent, et l'interdiction se scinde.**
> Cette liste portait « Pas de points de vie. Si le besoin apparaît, la version 10 % est un
> unique état *blessé / à terre* via `markers`, jamais une barre. » Le mainteneur a tranché
> l'inverse ; ce qui suit est la borne exacte de l'ajout (`archive/CHANTIER-Q-POINTS-DE-VIE.md`).
>
> **Ce qui existe** — trois briques, et pas une de plus :
> - un **compteur `courant/max`** saisi à la main par le MJ. C'est le chiffre qu'il tenait
>   déjà sur son bloc-notes, affiché là où il sert. Les joueurs voient celui d'un PJ,
>   **jamais** celui d'un PNJ ;
> - un **anneau proportionnel sur les PJ seulement**, dont la longueur suit `current/max` et
>   dont la couleur est fixe ;
> - un **anneau d'état sur les PNJ**, tour complet, à trois crans **manuels** — Indemne,
>   Blessé, Mal en point — dont la couleur varie et que rien ne calcule.
>
> Chez le PJ la longueur parle et la couleur se tait ; chez le PNJ l'inverse. C'est ce qui
> empêche de confondre un PJ à plein et un PNJ à l'agonie, qui tracent tous deux un tour
> complet.
>
> **Ce qui est levé.** Pour un PJ, l'anneau proportionnel **est** une barre de points de vie :
> l'interdiction n°4 de `CONVENTIONS.md` tombe donc pour les PJ, et il faut l'écrire ainsi
> plutôt que jouer sur les mots. Ce qui rend la levée sans conséquence : elle ne divulgue rien
> qu'un joueur ne lise déjà sur son propre pion.
>
> **Ce qui reste interdit, sans exception** : toute barre, jauge ou anneau proportionnel **sur
> un PNJ** ; **toute dérivation automatique de l'état annoncé depuis le compteur** — c'est ce
> qui permet de laisser un boss à 12/140 annoncé « Indemne », et c'est toute la raison d'être
> du champ ; toute dérivation d'un marqueur depuis les PV ; tout calcul de dégâts, tout journal
> de blessures.
>
> La « version 10 % » que ce paragraphe autorisait est d'ailleurs livrée telle quelle : l'état
> annoncé des PNJ est bien un **état**, en trois crans plutôt qu'un, et non une jauge.

### Grille : carré et hexagone, par étage

Le format UVTT **n'a aucun champ de topologie de grille** et documente `map_size` « in
squares » : l'hexagone ne peut pas être porté par un `.uvtt`, et les cartes exportées par
Dungeondraft / DungeonFog / Arkenforge sont dessinées sur un pas carré.

**Les deux topologies sont supportées, et le choix est libre carte par carte.**
`grid.type` est une propriété **par étage** (§6) :

- **Défaut déduit à l'import** : un étage venant d'un UVTT naît en `square`.
- **Surchargeable par le MJ à tout moment**, sans restriction technique.

Rien dans le code ne contraint la combinaison : `GridAdapter` (§5.3bis) ignore la
provenance de la carte. Le seul effet d'un hexagone sur une carte dessinée en carré est
visuel — embrasures hors arêtes, angles de murs en biais, carrelage désaligné. Certaines
cartes l'absorbent très bien (grottes organiques, extérieurs sans carrelage visible),
d'autres non (couloirs dallés). **C'est un jugement au cas par cas, laissé au MJ.**

---

## 3. Matériel cible

| Poste | Matériel | Rôle |
|---|---|---|
| MJ | Mac | Contrôle total, **nœud autoritaire** (vision, fog, persistance) |
| Joueurs | **Samsung Galaxy Tab S9 FE 10,9"** — Exynos 1380, Mali-G68 MP5, 1920×1200 (16:10), 90 Hz, 6-8 Go | Vue joueurs, source du cast |
| Affichage | TV via Google Cast (mirroring) | Duplication passive de la tablette |

### Contraintes dérivées du matériel

**GPU milieu de gamme + encodage cast simultané.** La tablette rend *et* encode *et*
transmet. Le cast plafonne de fait autour de 30 fps avec 150-400 ms de latence, quelle
que soit la fluidité locale. D'où la cible 30 fps et le déport des calculs lourds.

**Résolution de rendu plafonnée** — levier de perf principal :

```js
new Application({ resolution: Math.min(devicePixelRatio, 1.5), autoDensity: true })
```

Rend ~1440×900 au lieu de 1920×1200 : ~44 % de fill-rate en moins, invisible après
ré-encodage cast vers 1080p.

**Limite de texture à mesurer avant de fixer la résolution des cartes.** À exécuter sur
la tablette :

```js
const gl = document.createElement('canvas').getContext('webgl2');
console.log(gl.getParameter(gl.MAX_TEXTURE_SIZE));
```

- 8192 → cartes jusqu'à ~200 px/case
- 4096 → plafond à ~140 px/case, ou découpage en tuiles

**Ratio 16:10 sur TV 16:9** → ~10 % de hauteur perdue en bandes noires. La vue joueurs
ne fait aucune hypothèse de mise en page : caméra en unités monde, `resize` observé.

**Alimentation et veille.** Mirroring + WebGL sur 4 h : tablette branchée en
permanence, et Wake Lock obligatoire (sinon l'écran s'éteint et le cast tombe).

**Secure context sur le LAN.** Le Wake Lock et l'installation PWA exigent un contexte
sécurisé. Plutôt qu'un certificat : `chrome://flags` → « Insecure origins treated as
secure » → ajouter l'origine du Mac. Manip unique sur la tablette.

**Zero-UI sur Chrome Android** (ce qui suffit, sans les contournements iOS) :
`overscroll-behavior: none`, `touch-action: none`, `user-select: none`,
`screen.orientation.lock('landscape')`, Fullscreen API ou PWA `display: fullscreen`.

---

## 4. Architecture & hébergement

```
   ┌──────────────┐   deltas    ┌─────────────────┐   deltas    ┌──────────────┐
   │  MAC  (MJ)   │◄───────────►│  Firebase RTDB  │◄───────────►│  TAB S9 FE   │
   │  autoritaire │             │  (canal live)   │             │ vue joueurs  │
   └──────┬───────┘             └─────────────────┘             └──────┬───────┘
          │                                                            │
          │ publie vision + fog                              Google Cast (mirroring)
          │                                                            ▼
          │  ┌──────────────────┐    ┌───────────────┐            ┌─────────┐
          └─►│ Firestore        │    │ GitHub Pages  │◄───────────│   TV    │
             │ scènes, liaisons │    │ app + images  │  assets    └─────────┘
             └──────────────────┘    └───────────────┘
```

### Répartition des responsabilités

| Composant | Responsabilité | Coût |
|---|---|---|
| GitHub Pages | App statique + **images de carte traitées** du dépôt (commit) | Gratuit |
| Stockage objet externe (Cloudflare R2) | **Packs de cartes hors dépôt**, servis en HTTPS statique sur un sous-domaine du mainteneur (amendement du 07/12/2026, `QUESTIONS-EN-ATTENTE.md` I) | Gratuit sous 10 Go |
| Firebase RTDB | Canal temps réel : positions, portes, caméra, pings | Gratuit |
| Firestore | Documents de scène durables, liaisons, masques de fog | Gratuit |
| Mac (client MJ) | Import UVTT, sweep de visibilité, rasterisation du fog, persistance | — |
| Tablette | Rendu + gestes + rendu optimiste local pendant ses propres drags | — |

### Trois règles d'hébergement à ne pas enfreindre

**1. Pas de Firebase Storage.** Depuis le 3 février 2026, un projet doit être lié au
plan Blaze (carte bancaire requise) pour créer ou conserver un bucket, indépendamment du
volume. Les images de carte sont des assets statiques préparés à l'avance → **commit
dans le dépôt Pages**, servi par le CDN GitHub. À 140 px/case une carte fait 2-6 Mo,
très en-dessous des limites (100 Mo/fichier, ~1 Go/dépôt).

> **Amendement du 07/12/2026 — packs de cartes hors dépôt** (`QUESTIONS-EN-ATTENTE.md` I).
> Un corpus de plusieurs Go ne tient plus dans ce plafond. Les cartes déjà dans le dépôt y
> restent ; les **nouveaux gros packs** vont sur un **stockage objet externe (Cloudflare R2)**,
> servi en HTTPS statique avec CORS, sur un **sous-domaine du mainteneur**. Le client n'y fait
> que des `GET` (`fetch`, `<img>`, `<video>`) : aucun SDK, aucune dépendance runtime nouvelle.
> La **liste des packs vit dans le dépôt** ; chaque pack porte son propre catalogue, chargé à la
> demande. L'application démarre et le catalogue du dépôt reste utilisable si l'hébergeur est
> injoignable. La porte n'y fait aucun appel réseau. Les identifiants d'écriture restent sur le
> poste du mainteneur. La règle 1 tient toujours : pas de Firebase Storage.

**2. RTDB pour le live — préférable, plus indispensable.** Le modèle de déplacement
discret (§5.3) supprime toute écriture haute fréquence : une séance fait quelques
centaines de commits, pas des dizaines de milliers. Le quota Firestore (20 000
écritures/jour) n'est donc plus un risque. RTDB reste le bon choix pour la latence, le
fanout et la présence, mais c'est désormais un choix libre et non une contrainte.

> Corollaire à respecter : pendant un drag MJ, **ne rien publier** avant le `pointerup`.
> Seule la position stabilisée part sur le réseau. C'est ce qui garantit qu'aucun chemin
> de code n'écrit à haute fréquence.

**3. Jamais d'image sur la socket.** Ni base64, ni tuile. Uniquement des URLs.

## 4bis. Modèle de confiance — assumé

**Décision : assumé, sans filtrage.** Le client joueur reçoit l'intégralité du document de
scène et s'abstient d'afficher ce qui est masqué (PNJ `hidden`, liaisons `gmOnly`, zones
non explorées). Un joueur qui ouvre les devtools de Chrome peut donc tout voir.

C'est acceptable ici, et pour des raisons précises :

- La tablette est un **appareil partagé posé sur la table**, sous le regard du MJ.
- Le public est une table entre amis, pas un environnement adversarial.
- L'alternative — séparer les documents Firestore et écrire des règles de lecture par
  rôle — impose une structure de données en double et une complexité de synchronisation
  disproportionnée par rapport au risque réel.

**Conséquences à respecter malgré tout :**

- Ne jamais placer dans le document de scène quoi que ce soit qui ne doive *jamais* fuiter
  (notes de campagne, révélations d'intrigue). Les notes MJ, si elles arrivent un jour,
  vont dans un document séparé que le rôle joueurs ne lit pas.
- Le masque de fog diffusé aux joueurs est le masque **exploré**, pas la carte complète —
  il n'y a donc rien à révéler de ce côté.
- Cette décision est à revoir si l'outil sort du cadre d'une table physique unique (jeu à
  distance, joueurs sur leurs propres appareils).

### Abstraction de transport (obligatoire dès le lot 1)

Toute la synchro passe derrière une interface unique :

```js
interface Transport {
  connect(sessionId, role)          // role: 'gm' | 'players'
  publish(event)                    // {type, payload}
  subscribe(handler)                // handler(event)
  snapshot()                        // état complet, pour (re)connexion
  disconnect()
}
```

Deux implémentations : `FirebaseTransport` (défaut) et `LocalSocketTransport` (shim
Node + Socket.io sur le Mac, ~80 lignes). L'hébergement devient un choix d'exécution.
Bascule en mode LAN à latence nulle et sans internet si le Wi-Fi de la table déçoit —
sans refactor.

### URL joueur autonome (option de repli du cast)

La vue joueurs est une URL indépendante : `…/player?session=<id>`. Si le mirroring déçoit
(latence, netteté du texte, coupures), on ouvre cette URL sur n'importe quel navigateur côté TV
et on récupère un rendu natif 60 fps.

> **Amendement D-6 (23/09/2026)** : ⛔ **aucun suivi de caméra**, dans aucun sens. Chaque écran
> déplace et zoome sa vue indépendamment. Le paramètre `camera=follow` et l'événement
> `view.change` sont supprimés — le code faisait d'ailleurs l'inverse de ce que ce paragraphe
> décrivait (la tablette suivait le MJ).
Option conservée gratuitement, non utilisée par défaut.

---

## 5. Spécifications fonctionnelles

### 5.1 Import & cartes — deux sources

Import réalisé **sur le Mac uniquement** (voir pipeline §8). Produit : une image
rééchantillonnée + un document de scène. La tablette ne parse jamais de fichier source.

**Source A — UVTT / DD2VTT / DF2VTT** (donjons)

- Extraction image de fond, grille (`pixels_per_grid`, `map_origin`), murs
  (`line_of_sight`, `objects_line_of_sight`), portails, lumières, ambiance.
- Grille déduite automatiquement, type `square` par défaut.

**Source B — Image simple + calibration manuelle** (JPG/PNG/WebP)

Indispensable : une large part des cartes existantes ne sont pas des UVTT (Patreon,
scans, cartes de livres). Techniquement **plus simple** que l'UVTT — aucune géométrie à
parser.

- Assistant de calibration : le MJ étire un rectangle sur N×M cases visibles de la carte,
  l'outil en déduit `pxPerCell` et l'offset. Réglage fin au clavier.
- Choix du type de grille à la calibration (carré ou hexagone, §2).
- Pas de murs ni de lumières → l'étage démarre **sans lignes de vue**, avec un fog
  entièrement peint à la main par le MJ (§5.4). C'est un palier pleinement jouable.
- Les murs peuvent être ajoutés ensuite à la main via l'éditeur du §5.7.

**Commun aux deux sources :** grille ajustable (opacité, couleur, affichage on/off).
Le snap n'est plus une option — le modèle de déplacement discret (§5.3bis) rend les
positions toujours exactement sur case.

### 5.2 Étages & liaisons

Chaque étage est une **scène autonome** : sa propre image, sa propre grille, ses propres
murs / portails / lumières, son propre masque de fog. Aucun alignement géométrique.

Une liaison est une paire de coordonnées (escalier, ascenseur, échelle, trappe,
passage). La case de liaison est une destination atteignable comme une autre. Le personnage
doit d’abord s’y déplacer réellement ; un nouveau tap sur ce personnage sélectionné demande
le franchissement, qui change son `levelId` et sa position vers l’autre extrémité. Cette
description reflète le geste actuel en deux temps. Le chantier du 04/10/2026 conserve ce
fonctionnement : l’annulation d’un trajet préparé passe par un clic hors zone, pas par le pion.

**Sélecteur d'étage** (vue joueurs et vue MJ) :
- Un badge par étage = nombre de pions PJ présents.
- Bascule automatique quand la majorité du groupe change d'étage, avec un cadenas pour
  figer la vue.
- MJ uniquement : glisser un pion **sur** le sélecteur le déplace vers cet étage.
- Les marqueurs de liaison sont discrets côté joueurs (l'escalier est déjà dessiné sur
  la carte), et explicites côté MJ. Une liaison peut être `gmOnly`.

### 5.3 Pions

**Générateur intégré** (vue MJ) : import PNG/JPG/WebP par drag & drop ou sélecteur,
recadrage circulaire ou carré avec zoom et déplacement de l'image dans le cadre, choix
PJ / PNJ, couleur de bordure.

**Droits :** les pions PJ sont manipulables sur la tablette ; les PNJ uniquement par le
MJ. Les PNJ ont un état Visible / Masqué (préparation d'embuscades).

**Attributs obligatoires dès le lot 1** — les rajouter ensuite est un refactor :
- `levelId` — appartenance à un étage
- `sizeCells` — 1, 2, 3… (indispensable dès le premier ogre)
- `visionBright` / `visionDim` — rayon de vision par pion (vision dans le noir)
- `emitsLight` — le pion « Torche » du CdC initial en dépend
- `speedCells` — allocation de déplacement, pour les cases atteignables
- `playerMovable`, `locked` — droits de manipulation par pion
- `elevation` — altitude numérique (vol, escalade, fosse). Simple badge affiché sur le
  pion, sans aucune incidence sur la géométrie ni sur la vision.
- `hp` / `health` — points de vie (Chantier Q, 06/08/2026). `hp` porte `{ current, max }` ou `null`. `health` porte l'état annoncé d'un PNJ (`unharmed`, `wounded`, `critical`).
- `markers` — tableau d'identifiants d'états. **Le jeu de marqueurs est clos depuis le
  04/08/2026** : quatorze valeurs, dont `poisoned`, `prone` et `unconscious`, énumérées par
  `assets/icons/status/SOURCES.md`, qui fait autorité. Le nom de fichier de l'icône **est**
  l'identifiant, et le schéma refuse tout le reste. Voir §12 Q7 et
  `TRANCHE-L09-MARQUEURS.md`.
  > La rédaction initiale citait « concentré » en exemple. **Il n'est pas des quatorze** :
  > l'arbitrage de la liste, promis « après une séance réelle », a été rendu sur les états que
  > le mainteneur voit effectivement à sa table, et la concentration n'en fait pas partie. Un
  > quinzième état rouvrirait Q7, ce n'est donc pas une omission à réparer au fil de l'eau.
  >
  > Un marqueur reste **un affichage et rien d'autre** : aucun n'altère la vision, le
  > déplacement ou un gabarit. Le jeu reste dans la tête du MJ.
- `mounted` — **à cheval** (chantier C-9, décision du mainteneur du 01/10/2026). Booléen, absent
  = à pied. Ce n'est **pas** un quinzième marqueur, et pour deux raisons : le jeu de marqueurs est
  clos (Q7), et un marqueur n'altère jamais le déplacement — or celui-ci le change. Ses règles sont
  au §5.3bis, « Pion monté ». Une tête de cheval occupe le **dernier** emplacement de la rangée de
  badges, en bas à droite du pion ; les marqueurs n'y ont plus que deux places, et le compteur
  « +N » prend le relais au-delà. Comme le badge d'élévation, elle disparaît sur un pion trop petit
  à l'écran (paliers des points de la rangée de marqueurs).

- **Pion lié à l'outil MJ Warhammer** (amendement du 04/11/2026, `docs/CONTRAT-LIAISON-OUTIL-MJ.md`).
  Champs optionnels, absents sur un pion ordinaire, qui ne change donc pas : `link`
  (`{ source: 'outil-mj', ref }`), `runCells` (Course, second palier), `visionSource` (absent =
  `kind === 'pc'` ; la monture d'un PJ est `pc` sans révéler le brouillard), `markerLevels`
  (niveau ≥ 2 d'un marqueur), `dead`, `deathCause`, `camp`. Sur un pion lié, l'outil MJ fait foi
  pour l'identité et les caractéristiques ; Map Display garde position, étage, élévation, caché,
  lumière et verrou. Monté, un pion lié n'a **pas** le ×2 du §5.3bis : l'outil MJ envoie déjà la
  portée de la monture.
  **Amendement du 22/11/2026 (tour de jeu, `TJ-5`)** : lorsqu'un tour actif (`mj.turn` →
  `turn.select`) est en cours en session liée, seul le PJ dont c'est le tour est manipulable sur
  la tablette ; les autres PJ liés s'ouvrent en consultation lecture seule (§5.3bis). Un PJ sans
  `link` n'est jamais bridé par le tour, et la vue MJ ignore ce bridage.

### 5.3bis Modèle de déplacement — style jeu de plateau

Décision structurante, reprise de l'implémentation `shadowrunbank` (`reachableCells` /
`moveTokenToCell`) où elle a déjà remplacé le drag tactile avec succès.

**Vue joueurs (tactile) — aucun drag.**
1. Tap sur un pion PJ → sélection (anneau visible) + affichage des **cases atteignables**.
2. Tap sur une case atteignable → arrivée préparée, chemin visible sur les postes du même étage et portée restante recalculée. D’autres cases prolongent le trajet.
3. Second tap sur la dernière arrivée → validation du trajet complet, mouvement et désélection.
4. Tap sur le fond hors zone → annulation du trajet en conservant la sélection ; un second clic au même endroit désélectionne. Sans préparation, le premier clic hors zone désélectionne.
5. Aucun drag de pion. Les gestes existants de pan et de gabarits sont conservés.

Amendement du 04/10/2026 : le [cahier des charges du retour de session](CAHIER-DES-CHARGES-RETOUR-SESSION-2026-10-04.md)
fixe les cas limites, le compteur restant et le partage éphémère des préparations. Une préparation
ne modifie ni la position réelle, ni le champ de vision du pion, ni le brouillard exploré, ni
l’instantané de campagne. La vision reste calculée depuis la position réelle jusqu’à validation ;
elle suit ensuite le déplacement exécuté selon les règles existantes.

**Bande de sélection** (chantier C-9, demandée par le mainteneur le 01/10/2026). Tant qu'un pion
est sélectionné — donc tant que sa zone est affichée —, une bande verticale apparaît sur le **bord
droit** de l'écran, et disparaît avec la sélection. De haut en bas :

- le bouton **monter / descendre** : une tête de cheval quand le pion est à pied, la même **barrée**
  quand il est monté, pour dire « quitter le cheval » ;
- les **badges d'état** du pion, un par marqueur, sans plafond. Un appui sur un badge affiche son
  **nom** quelques secondes.

C'est la cinquième dérogation à la vue joueurs sans interface (`CONVENTIONS.md` §8, interdiction
n°2) : son contenu est fixé là, et un bouton de plus s'y décide comme toute dérogation. Elle ne
s'ouvre que sur un pion que la tablette a le droit de déplacer, puisque c'est le seul qu'elle sache
sélectionner.

> **Amendement du 21/11/2026 — l'encart du pion, et la consultation** (demande du mainteneur après
> un combat réel : « toucher un ennemi n'ouvre rien »). En tête de bande, au-dessus du bouton
> cheval, un **encart** : portrait (à défaut, disque du camp et initiales), nom, vitalité. Toucher,
> sans sélection active, un pion que la tablette ne déplace pas — PNJ, ennemi, neutre, PJ bridé —
> l'ouvre en **consultation**, en lecture seule : l'encart et les badges, **sans aucun bouton**,
> sans zone ni préparation, rien de publié. Tout autre tap la referme.
>
> - ⛔ **Rien de secret.** Vitalité d'un PJ : ses PV, déjà sur son anneau. De tout autre pion : son
>   état à trois crans (Indemne, Blessé, Mal en point), déjà sur son anneau — **jamais ses PV**.
>   Tous les états, ceux des ennemis compris (contrat de liaison §4).
> - ⛔ **Seulement ce que la table voit** : un pion caché, hors de la vision publiée ou sur un autre
>   étage ne s'ouvre pas, et l'encart se ferme dès qu'il cesse d'être vu ; il ne se rouvre pas seul.
> - La consultation est un état **local** de la tablette, jamais publié ni persisté.
>
> **Amendement du 24/11/2026 — le portrait s'agrandit au toucher** (décision du mainteneur : « les
> joueurs doivent pouvoir avoir une plus grosse version de l'image »). Le portrait de l'encart est
> **carré** (140 px) : les images de pions sont carrées, seul le rendu sur la carte les détoure en
> rond. Un portrait de 300 px dans la bande a été essayé puis écarté : il cachait un quart de la
> carte, et les appuis qui tombaient dessus ne l'atteignaient plus. Toucher le portrait d'un pion
> qui a une image ouvre donc un **aperçu en grand** à gauche de la bande, overlay transitoire
> refermé par un second toucher, par un changement de pion ou d'image, ou avec la bande. Il ne
> publie rien et ne change ni la sélection ni la consultation ; en consultation, il reste le seul
> élément tapable de la bande. Un pion sans image (initiales) n'a pas d'aperçu.

> **Amendement du 22/11/2026 — Tour de jeu, boutons contextuels et annulation (`TJ-1` à `TJ-7`)**
> (demande du mainteneur après la séance réelle du 21/11/2026).
>
> - **Bouton de liaison (`TJ-1`)** : un bouton dessiné au-dessus de tout PJ manipulable posé sur
>   une extrémité franchissable par les joueurs (hors liaison `gmOnly`, hors entrée B d'un sens
>   unique, hors pion monté) porte le libellé de la liaison (« Prendre l'escalier », « Passer la
>   trappe », …). Son tap déclenche `link.traverse`. Retaper la case du pion ne franchit plus de
>   liaison côté joueurs (la vue MJ conserve son re-tap). Un pion monté n'a pas de bouton : la
>   mention non tapable « Descendre de cheval » (ou « Demander au MJ de vous faire descendre de
>   cheval ») reste affichée.
> - **Bouton de porte (`TJ-2` à `TJ-5`)** : tout PJ visible adjacent à une porte non
>   verrouillée fait apparaître un bouton carré de 44 px écran (« Ouvrir » / « Fermer ») posé sur
>   la case **de l'autre côté** du segment, dans le rang `feedback` (au-dessus du brouillard,
>   visible même si l'autre côté n'est pas exploré). Deux PJ de part et d'autre fusionnent en un
>   seul bouton déporté d'un demi-bouton. Hors tour actif, le bouton reste affiché **grisé** et
>   sans effet. Toucher directement la porte ne la bascule plus côté joueurs ; la vue MJ conserve
>   son toucher direct (`findHitPortal`).
> - **Silence dès la sélection (`TJ-8`)** : aucun bouton de porte ni de liaison n'est
>   dessiné ni cliquable pendant une préparation de mouvement ou une animation de déplacement.
> - **Budget cumulé du tour (`TJ-6`)** : les déplacements marchés (`reportMove`, tablette comme
>   préparation MJ) retranchent les cases parcourues du budget total **et** du palier de Marche
>   (plancher 0), permettant d'interrompre un trajet pour ouvrir une porte puis de reprendre avec
>   le reste du mouvement. Le compteur repart à 0 au changement de tour ; le glisser libre du MJ
>   ne consomme rien. L'état du tour est un état de session non persisté.
> - **Couronne de Bond (`TJ-9`)** : le palier Bond (Charge, Saut, Sprint) recule des cases déjà
>   parcourues dans le tour, comme le budget et la Marche — l'anneau hachuré démarre donc là où la
>   zone s'arrête, et disparaît quand le mouvement est entièrement consommé.
> - **Bouton d'annulation du mouvement du tour (`TJ-7`)** : bouton 44 × 44 px en haut à droite
>   (`top: 12px`, `right: 116px`, voisin de l'aide de jeu et du plein écran), présent dans le DOM
>   uniquement lorsque le tour actif désigne un PJ manipulable de la tablette avec au moins une
>   case parcourue (`spentCells > 0`). Il replace le pion sur sa case et son étage de début de tour
>   (sans basculer d'écran, refusé sans publication si la case de départ est occupée), remet
>   `spentCells` à 0, publie `turn.undo` et disparaît. Le brouillard exploré ne régresse jamais et
>   une porte ouverte pendant le tour reste ouverte.

**Vue MJ (souris) — le même parcours par clics est disponible ; drag conservé**, sans contrainte d'atteignabilité pour le glisser, avec seuil de
~150 ms pour distinguer tap et drag. Le MJ garde ainsi le placement libre hors grille
quand il en a besoin.

**Cases atteignables :** Dijkstra pondéré respectant le masque d'arêtes bloquées. Portée =
`token.speedCells`, **valeur propre à chaque personnage**, éditable dans le créateur de
pions. Restriction active pour les déplacements préparés ; le glisser libre du MJ demeure sans contrainte de portée.

- **Grille carrée** : coût octile (orthogonal 1, diagonale ≈ 1,5), corner-cutting interdit.
- **Grille hexagonale** : coût uniforme 1, 6 voisins. Ni diagonale, ni octile, ni
  anti-corner-cutting — l'implémentation est **plus simple** qu'en carré.

Le Dijkstra étant déjà pondéré, un **terrain difficile** (`terrainCost` par case, §6) est
un ajout quasi gratuit. Hors périmètre pour l'instant, mais la porte reste ouverte.

#### Pion monté (chantier C-9, 01/10/2026)

Décision du mainteneur. Un pion **monté** (`token.mounted === true`, §5.3) :

- a un budget de **`2 × speedCells`** (`MOUNTED_SPEED_MULTIPLIER`). La vitesse saisie reste la
  vitesse **à pied** : un pion à 6 garde 6 dans l'éditeur, sa zone passe à 12 ;
- ne franchit **aucun portail, quel que soit son état** — ouvert, fermé ou verrouillé, portes
  doubles comprises. « Un cheval ne passe pas les portes » : aucune exception de largeur, le MJ
  gardant le glisser libre pour une porte cochère ;
- ⛔ la règle vaut pour la zone **et** pour le chemin animé, qui lisent **la même fonction**
  (`movementRulesFor`). Le chemin d'un coup joué à la tablette est recalculé à part ; s'il ignorait
  la règle, le plus court passerait par une porte ouverte que la zone avait refusée, et le
  brouillard se révélerait derrière elle (§5.4, révélation le long du chemin) ;
- ne prend **aucune liaison** depuis la tablette (§5.2) : on descend de cheval pour changer
  d'étage. Aucun bouton de liaison n'est proposé tant qu'il est monté (amendement du 22/11/2026) ;
- comme toute restriction de déplacement, rien de cela ne contraint le **MJ**, dont le glisser
  reste libre.

Monter ou descendre ne déplace **rien** : la zone d'un pion sélectionné se recalcule, c'est tout.
La bascule se fait côté MJ dans la barre de vitalité, côté joueurs dans la bande de sélection
(plus haut, « Vue joueurs »), et circule par `token.mounted` (§7, amendement C-9).

**Abstraction de grille (obligatoire dès le lot 1)**, même logique que `Transport` :

```js
interface GridAdapter {
  cellFromPoint(px, py)        pointFromCell(cell)
  neighbors(cell)              distance(a, b)
  edgesOf(cell)                cellsOccupied(cell, sizeCells)
  cellsInRange(cell, budget, blockedEdges)
  renderGrid(ctx, viewport)
}
```

`SquareGrid` au lot 1, `HexGrid` au lot 4 comme implémentation ajoutée — pas un refactor,
**à condition de tenir les quatre règles ci-dessous**.

#### Ce qui est indifférent à la topologie de grille

Tout ce qui est coûteux dans le projet, en fait — c'est ce qui rend le support des deux
topologies bon marché :

| Composant | Dépend de la grille ? |
|---|---|
| Sweep de visibilité | **Non** — opère sur des segments, produit un polygone |
| Masque de fog | **Non** — raster en espace pixel |
| Murs, portails, lumières | **Non** — géométrie vectorielle UVTT |
| Protocole réseau, persistance | **Non** — si les coordonnées sont opaques (règle 1) |
| Multi-étage, liaisons | **Non** |

#### Les quatre règles de discipline (lot 1)

1. Une coordonnée de case est un **couple opaque** `{a, b}`, jamais `{col, row}`. Le
   protocole (§7) et la persistance (§10) n'ont alors jamais à changer.
2. Rien ne suppose 4 ni 8 voisins — toujours passer par `neighbors()`.
3. `distance()` n'est jamais Chebyshev ni octile en dur.
4. **Aucun module hors de l'adaptateur ne fait d'arithmétique `pxPerCell`.**

> La règle 4 est la plus facile à enfreindre et la plus coûteuse. Elle est vérifiable
> mécaniquement : un grep de `pxPerCell` hors du fichier de l'adaptateur doit revenir
> vide. **À transformer en test.**

#### Les trois seuls points de fuite réels

1. **`sizeCells > 1`** — seule vraie décision de conception. Bloc n×n évident en carré ;
   pas de forme canonique en hexagone. D'où `cellsOccupied()` dans l'interface. Convention
   à trancher (§12, question 6).
2. **Masque d'arêtes bloquées** — calcul identique, nombre d'arêtes différent. Et c'est
   le **carré** le plus pénible : la diagonale exige que les deux arêtes orthogonales
   adjacentes soient libres. L'hexagone n'a pas ce cas.
3. **Outil d'alignement** — l'hexagone ajoute `hexOrientation` (pointe en haut / à plat)
   en plus de l'offset.

**Pont UVTT → grille (à faire à l'import).** `reachableCells` raisonne en arêtes de
grille bloquées ; l'UVTT fournit des segments arbitraires. Pour chaque paire de cases
adjacentes, tester si le segment joignant leurs centres croise un mur ou un portail
fermé → **masque d'arêtes bloquées précalculé et mis en cache**. Invalidation limitée aux
arêtes voisines d'une porte lors d'un `portal.toggle`. Le même masque sert au pathfinding
et au blocage de passage.

**Révélation du fog le long du chemin.** Recalculer le sweep sur **chaque case du chemin
validé** et cumuler dans le masque — sinon un pion qui traverse un couloir laisse ce
couloir inexploré. Le chemin est déjà fourni par la chaîne de prédécesseurs du Dijkstra.
Quelques millisecondes, une fois au commit.

**Conséquences architecturales** (elles allègent les §4, §7 et §9) :

| Ce que le modèle discret supprime | Pourquoi |
|---|---|
| Throttling, coalescence rAF, canal haute fréquence | Un déplacement = **un** événement |
| Rendu optimiste + réconciliation | Plus de retour continu à prédire |
| Verrou de saisie, préemption, snap-back | Pas de prise continue → pas de contention |
| Vision calculée obligatoirement sur le Mac | Un sweep par déplacement (2-5 ms) tient sur la tablette |
| Sensibilité à la latence du cast | Tap + tween court : le retard TV est imperceptible |
| Hystérésis de snap, coordonnées flottantes | Positions **toujours entières** |

**Ce que le modèle coûte :** placement libre hors grille (réservé au MJ via drag), et le
déplacement simultané de plusieurs pions au multi-touch — abandonné, jamais réaliste.

### 5.4 Vision, fog, portes, lumière

**Vision dynamique.** Union des champs de vision de tous les pions PJ de l'étage
affiché, obstruée par les murs et les portes fermées.

**Plafond de vision : 20 cases**, quelle que soit la lumière. Arrêté le 31/07/2026, et il
faut savoir ce qu'il est : **une borne technique, pas une règle de jeu.** Le sweep teste
tous les segments *à portée* sans savoir d'avance lesquels seront masqués — mesuré, 1338
segments traités pour 284 réellement visibles. Sans borne, un pion en zone éclairée
(`ambient.level = 1`) coûterait 347 ms pour six pions au lieu de 2 ms. Le jour où les rayons
seront accélérés (`ETAT.md`, « piste d'accélération »), ce plafond redeviendra un pur choix
de jeu. 20 cases couvrent très largement l'usage, et se paient encore sans effort.

**Fog persistant.** Masque raster mono-canal par étage, à **8 px par case** — une carte
de 40×30 cases fait 320×240 px, soit ~76 Ko brut et ~5 Ko en PNG. Le Mac y applique un
OR à chaque recalcul et le persiste. À 5 Ko, diffusion du masque entier plutôt que
gestion de rectangles sales.

**Trois états de rendu joueurs** — la distinction est critique :

| État | Décor | Pions |
|---|---|---|
| Non exploré | noir opaque | masqués |
| Exploré, hors vision | grisé / désaturé | **masqués** |
| Visible | pleine couleur | affichés |

> Piège classique : afficher les pions en zone explorée-hors-vision permet aux joueurs
> de suivre les PNJ à travers les murs. Les pions ne s'affichent **que** en vision courante.

**Outils fog MJ :** tout révéler, tout masquer, pinceau révéler, pinceau masquer, par
étage, avec undo.

**Portes.** Les portails UVTT deviennent des objets interactifs Ouvert / Fermé (bloque
vision et passage). Hitbox élargie à au moins une demi-case autour du segment : un
segment de 2 points est une cible minuscule au doigt. Règle explicite de désambiguïsation
entre « tap sur porte » et « tap sur le vide ».

**Lumière.** Curseur de luminosité ambiante globale, sources fixes importées de l'UVTT,
sources portées par les pions (`emitsLight`).

### 5.5 Outils de table (pas du confort)

- **Mesure de distance** — ~~au geste : appui long + glisser~~ **par bouton armé, amendé le
  12/08/2026.** Priorité abaissée : les cases atteignables (§5.3bis) répondent déjà à « est-ce que
  j'y arrive ? ». Reste utile pour les portées de tir, d'un point arbitraire à un autre.

  *Pourquoi l'écart au geste initialement prévu.* L'appui long et le glisser se disputent déjà le
  doigt dans `js/input/pointer.js`, et la mesure de séance du 11/08/2026 a chiffré la marge : le p95
  d'un tap réel est à **139,2 ms** contre `DRAG_HOLD_MS = 150`, soit **10,8 ms**. Ajouter un
  troisième geste dans cette zone pour un critère de priorité abaissée serait mal employer le seul
  endroit du code où une erreur se paie à chaque geste de la séance.

  Le chantier X a ouvert la voie sûre : un **bouton armé dans la barre de séance MJ**, hors des
  onglets, sur le modèle du ping. Armer, cliquer deux points, lire la distance, se désarmer. La mesure reste affichée jusqu'à Échap ou à la mesure suivante (arbitré le 01/10/2026). Il
  hérite de l'exclusivité mutuelle des outils et du désarmement au changement d'onglet, déjà
  éprouvés. ⭐ **Le Zero-UI n'est pas violé** : la contrainte porte sur la vue joueurs et sur la
  carte, pas sur le panneau MJ — qui est un poste clavier-souris et porte déjà dix onglets.

  *Amendé le 01/10/2026 (C-10, refonte de la vue MJ).* Les dix onglets sont devenus trois zones :
  un **rail d'outils** à gauche (Ping, Mesure, lampes, et quatre boutons de palette : Fog, Gabarits,
  Murs, Liaisons), la carte au centre, un **inspecteur** à droite (Pions, Handouts en Jouer —
  Handouts devenu Image, le partage d'image du §5.8, par C-13 ; Cartes, Image, Grille en
  Préparer ; le diagnostic UVTT est un volet repliable de Cartes). ⭐ Une
  **palette** posée sur la carte est l'ancien onglet et en garde les règles : en ouvrir ou en
  fermer une désarme l'outil, comme un changement d'onglet ; la bascule Jouer/Préparer ne désarme
  jamais. Un outil armé se signale par un liseré de laiton autour de la carte et une puce de rappel.
  Aucun raccourci clavier ajouté : Échap et P seulement.

  ⛔ La distance vient de **`grid.distance(a, b)`**, jamais d'un calcul en dur (interdiction n°7).
  C'est ce qui la fera fonctionner en hexagone sans une ligne de plus.
- **Ping** — ~~deux doigts tap~~, marqueur animé ~2 s, **visible sur les trois postes**.
  **Amendé le 04/10/2026 : émission MJ par bouton armé et émission joueurs par double tap sans sélection active.**

  Le double tap joueurs fonctionne partout sur la carte, pion et porte compris. Sans sélection,
  le tap simple est différé le temps de distinguer les deux gestes ; un double tap consomme
  l’action simple et ne sélectionne pas de pion ni ne bascule de porte. Avec un personnage
  sélectionné, les clics de déplacement, annulation et désélection sont immédiats et ne pinguent
  pas. L’affichage reste sur tous les postes du même étage, sans persistance ni rejeu.

  *Bouton armé plutôt que double-clic, et pas seulement par facilité.* Sur la vue MJ un clic a déjà
  des effets — sélectionner un pion, désigner une destination. Un double-clic les déclencherait au
  premier clic, ou imposerait de **retarder chaque clic simple** de la fenêtre de double-clic pour
  lever l'ambiguïté : ~250 ms ajoutés à toute l'interface MJ pour un geste occasionnel. Le bouton
  armé n'a aucun de ces défauts et **réutilise l'exclusivité mutuelle des outils MJ** ainsi que le
  désarmement au changement d'onglet, déjà éprouvés (`gmToolDisarmGeste`). Il est **toujours
  visible, hors des onglets** : c'est un geste de séance, pas un outil de préparation.

  ⛔ *Le piège de conception, tranché ici parce qu'il est contre-intuitif.* Le marqueur s'anime
  depuis **l'instant de réception local**, et **non** depuis l'horodatage de l'émetteur — donc
  **pas** comme l'animation des pions. Motif : `Date.now()` de l'émetteur est une horloge
  étrangère, et la tablette de ce projet a été mesurée **5,3 s en avance**. Un ping de 2 s calculé
  sur cet écart serait déjà expiré à l'arrivée : il **n'apparaîtrait jamais** sur le poste qui
  compte le plus. Un pion a besoin de déterminisme entre postes — un joueur qui rejoint doit le
  voir au bon endroit ; un ping n'a **aucun état persistant**, donc chacun peut l'afficher 2 s à
  partir de sa propre réception sans que la différence soit observable.
- **Undo MJ** — une révélation de fog ou une suppression de pion accidentelles sont
  irréversibles sinon. Rendu quasi gratuit par les commandes discrètes (§5.3bis).

> **Écarté explicitement :** snapshot nommé et restauration de positions. Jugé sans usage
> réel à table.

**Version visible & détection de désynchronisation.** Trois surfaces à vérifier et aucune
étape de build pour invalider les caches : sans indicateur, on perd du temps de test à se
demander si le code exécuté est le bon. Chaque client publie son numéro de build dans sa
présence ; la vue MJ signale tout écart par une bannière nommant les deux builds. Spécifié
en détail dans `STACK.md` §5bis — c'est le seul élément d'interface toléré en vue joueurs,
sous forme d'overlay transitoire non interactif.

### 5.6 Vue MJ

Panneau latéral : import (§5.1), sélecteur d'étages, créateur de pions, outils fog,
lumière ambiante, bibliothèques (§5.7). Visualisation en semi-transparence de tout ce qui
est masqué aux joueurs (PNJ cachés, zones non explorées, liaisons `gmOnly`).

### 5.7 Outillage MJ & bibliothèques

> Section délibérément **conçue progressivement** (cf. §1) : les écrans se raffinent à
> l'usage. Ce qui suit fixe le périmètre et les structures de données, pas l'ergonomie
> définitive.

**Bibliothèque de scènes.** Liste des étages/cartes de la campagne avec vignettes,
recherche par nom, et action « charger sur la table ». Sans elle, gérer vingt cartes sur
une campagne est ingérable — c'est précisément le point où les VTT existants deviennent
pesants.

**Bibliothèque de pions.** Persistance de ce que produit le générateur (§5.3) : les PNJ
récurrents sont recadrés une fois, pas à chaque séance. Métadonnées conservées :
`sizeCells`, `speedCells`, vision, couleur de bordure. Instancier depuis la bibliothèque
crée un pion pré-réglé.

**Éditeur minimal de murs.** Ajouter, déplacer, supprimer un segment de mur ou un portail
sur un étage. Deux usages :
- Réparer un export UVTT incomplet — les exports Dungeondraft manquent régulièrement des
  cloisons, ce qui rend un import inutilisable sans cet outil.
- Doter un étage importé en **image simple** (§5.1, source B) de lignes de vue.

Toute modification invalide les arêtes de grille concernées dans le masque bloqué
(§5.3bis).

*Note (Tranche L-07)* : Déplacer un mur est reporté (exigerait un mode de glisser dans `js/input/`). L'édition de portails attend deux noms d'événements — `portal.add` et `portal.remove` — qui n'existent pas au §7 et ne s'inventent pas sans décision du mainteneur.

### 5.8 Partage d'image

Le MJ choisit une image (portrait, lettre, rune, plan trouvé) ; elle s'affiche **en plein
écran sur la vue joueurs** jusqu'à fermeture par le MJ. Ne touche ni la carte, ni les
pions, ni le fog.

Meilleur rapport valeur/effort du cahier des charges : quelques dizaines de lignes, un
seul événement réseau, et un usage constant sur une table hybride équipée d'un grand
écran.

> **Amendement C-13 (01/10/2026) — « Partage d'image » remplace entièrement les handouts.**
> Décision du mainteneur. L'usage est de montrer en grand aux joueurs, à la volée, l'image d'un
> monstre. Le nom dans l'interface est **« Partage d'image »** (onglet « Image » du mode Jouer).
>
> - **Plus d'URL, plus de bibliothèque.** Le MJ clique « Choisir une image… », qui ouvre le
>   sélecteur de fichier de son poste. L'image est réduite **côté MJ** au format TV — plus grand
>   côté ramené à 1920 px, jamais agrandie, encodée en WebP sous 1 500 000 caractères — puis
>   affichée en surimpression plein écran sur la vue joueurs. Choisir une nouvelle image
>   **remplace** la précédente.
> - ⛔ **Rien n'est sauvegardé** : ni dépôt, ni campagne, ni Firestore, ni localStorage. L'image
>   **transite** par le nœud d'état RTDB `session/{sid}/sharedImage` (§6) le temps de l'affichage,
>   et ce nœud est **effacé** à la fermeture. Ce n'est **pas** un événement du §7 : c'est l'état de
>   session partagé que l'amendement du 03/08 au §6 réservait à une décision — celle-ci.
> - **Les joueurs ferment avec une croix** sur l'overlay, seul contrôle de la vue joueurs pendant
>   l'affichage (le Zero-UI tolère un overlay transitoire, rien d'autre). L'image se ferme **pour
>   tous**, et le MJ le voit : son aperçu disparaît, une ligne dit « Fermée par les joueurs. ». Le
>   MJ peut aussi fermer depuis son panneau. Une fermeture n'efface le nœud **que s'il porte encore
>   l'image fermée** : une croix tardive n'emporte jamais une image plus récente.
> - Un **F5** de la tablette fait revenir l'image tant qu'elle n'est pas fermée ; une fois fermée,
>   elle ne revient jamais.
> - Pendant l'affichage, l'overlay capte les gestes : pas de pan de carte dessous.
>
> Les champs `activeHandout` (instantané, localStorage) et `handoutLibrary` (campagne) n'existent
> plus. Un document qui les porte encore se charge sans erreur ; ils sont ignorés, et
> `handoutLibrary` est retiré par la normalisation.

### 5.9 Gabarits de zone d'effet

Cercle, cône, ligne, placés par le MJ (ou par un joueur si autorisé) et **surlignant les
cases affectées**.

S'appuie entièrement sur des briques déjà spécifiées : énumération de cases via
`GridAdapter`, et occlusion par les segments de murs et portes fermées.

> **Amendement L-08 (04/08/2026)** : L'occlusion se calcule au sweep (`vision/sweep.js`), et non par le masque d'arêtes bloquées §5.3bis (mesuré : 3 cases d'écart en moyenne, 11 dans le pire cas sur `manoir-rdc`). Le cône et la ligne sont reportés car ils demandent un geste d'orientation. Les cases affectées calculées par le MJ transitent avec `template.place` et ne sont pas recalculées par la tablette.
>
> **Amendement L-10 (05/08/2026)** : La forme réelle déplaçable et pivotable (cercle et cône à 60°) remplace le surlignage des cases. Plus d'énumération de cases. Découpe stricte par les murs au `ctx.clip()` sur le polygone de sweep. `origin` passe en `MapPoint` carte et la pointe du cône est l'ancre fixe des rotations. Les joueurs peuvent manipuler les gabarits libres marqués `visibleToPlayers`.

Règle le principal arbitrage verbal pénible à table — « est-ce que le gobelin est dans la
boule de feu ? » — en le rendant visible de tous sur l'écran partagé.

---

## 6. Modèle de données

### Document de campagne (Firestore, ou fichier JSON en mode local)

```js
{
  schemaVersion: 2,
  campaignId: 'string',
  name: 'string',

  levels: [{
    id: 'rdc',
    name: 'Rez-de-chaussée',
    order: 0,
    imageUrl: 'maps/manoir-rdc.webp',   // relatif au dépôt Pages
    videoUrl: null,                     // optionnel : fond animé (WebM/VP9 ou MP4/H.264)
    animatedOverlays: [],               // [{ url, at: CellPoint, widthCells, heightCells, fps }]
                                        // préféré à videoUrl (§9)
    pxPerCell: 140,                     // après rééchantillonnage
    widthCells: 40, heightCells: 30,
    grid:    { type: 'square'|'hex',    // défaut 'square' à l'import UVTT, surchargeable
               hexOrientation: 'flat'|'pointy',
               offsetX: 0, offsetY: 0,
               color: '#000000', opacity: 0.25, visible: true },
    terrainCost: null,                  // optionnel : Record<cellKey, coût> (défaut 1)
    walls:   [ [CellPoint, CellPoint, …], … ],   // polylignes
    portals: [{ id, a: CellPoint, b: CellPoint, state: 'closed', freestanding: false }],
                                        // state: 'open'|'closed'|'locked' (§7, amendement 03/08)
    lights:  [{ id, at: CellPoint, range, intensity, color, shadows: true }],
    ambient: { level: 1.0, baked: false }   // `color` retiré le 17/08/2026 — voir ci-dessous
  }],

  links: [{
    id, kind: 'stairs'|'elevator'|'ladder'|'hatch'|'passage',
    label: 'Escalier nord',
    a: { levelId: 'rdc', at: { cellX: 12, cellY: 7 } },
    b: { levelId: 'et1', at: { cellX: 3,  cellY: 19 } },
    bidirectional: true, gmOnly: false
  }],

  tokens: [{
    id, levelId, x, y,                  // ENTIERS : index de case (modèle discret §5.3bis)
    sizeCells: 1,
    kind: 'pc'|'npc',
    imageUrl, borderColor, label,
    hidden: false,                      // PNJ masqué aux joueurs
    visionBright: 6, visionDim: 12,     // en cases, 0 = aucune vision
    emitsLight: null,                   // ou { range, intensity, color }
    lightAura,                          // facultatif, pion lié : { auraId, set, before } — lumière posée par une
                                        // aura de l'outil MJ (G-7 lot 3) ; `before` = lumière d'avant ou null ;
                                        // persisté, jamais publié vers la tablette ; mal formé = lu comme absent
    speedCells: 6,                      // portée des cases atteignables
    playerMovable: true, locked: false,
    elevation: 0,                       // badge affiché, sans effet géométrique
    markers: [],                        // ['poisoned', 'prone', …] — jeu clos à 26 marqueurs
    mounted: false,                     // à cheval : budget ×2, aucun portail ni liaison (§5.3bis, C-9)
    hp: null,                           // ou { current: 14, max: 28 } (Chantier Q)
    health: 'unharmed'                  // 'unharmed'|'wounded'|'critical' (PNJ uniquement)
  }],

  templates: [{                         // gabarits de zone d'effet (§5.9)
    id, levelId, shape: 'circle'|'cone'|'line',
    origin: {a, b}, radiusCells, directionDeg, widthCells,
    color, visibleToPlayers: true,
    attachedTo,                         // facultatif : id du pion porteur (G-7, cercle seul)
    obscures                            // facultatif : 'partial'|'total', ténèbres (G-7 lot 2, cercle seul)
  }],

  drawings: [{                          // facultatif, absent = vide : traits à main levée du MJ (G-8)
    id, levelId,
    points: [{cellX, cellY}],           // 2 à 100 points, lecture de GÉOMÉTRIE (CONVENTIONS §1, D-11)
    color: '#ef4444', width: 0.15       // épaisseur en cases, ]0, 1] ; 50 traits au plus par étage
  }],

  settings: { ambientLevel: 1.0 }
}
```

> **Amendement du 03/08/2026 — une porte a trois états, et un seul champ pour les porter.**
> `closed: boolean` devient `state: 'open'|'closed'|'locked'`. Une porte **fermée** s'ouvre par
> les joueurs ; une porte **verrouillée** doit être déverrouillée par le MJ avant qu'ils
> puissent l'ouvrir (§7, règle d'autorisation par transition).
>
> **Un champ unique plutôt qu'un `locked` à côté de `closed`** : la seconde forme rend
> représentable `{closed: false, locked: true}`, qui ne veut rien dire. Un état unique rend
> l'état illégal **impossible à écrire**, ce qui vaut mieux qu'un contrôle qui l'attrape.
>
> **Les 182 portails déjà commités** — 40 dans `manoir-rdc`, 141 dans `testbig150`, 1 dans
> `minimal`, tous au format booléen — sont **normalisés à la lecture, jamais refusés** :
> `closed: true → 'closed'`, `closed: false → 'open'` (83 portails dans ce second cas). C'est le
> traitement retenu au chantier G pour les couleurs ARGB, et pour la même raison : refuser
> reproduirait la « disparition après F5 » qu'`ETAT.md` documente comme cause historique d'une
> perte de campagne. `closed` reste toléré en lecture, n'est plus jamais écrit, et n'est plus lu
> après normalisation.
>
> Pour le calcul des arêtes bloquées comme pour le sweep, `closed` et `locked` sont
> **indiscernables** : les deux bloquent passage et vision. Seules l'interface et l'autorisation
> les distinguent. Détail dans `docs/TRANCHE-L05-PORTES.md` §4.

### Bibliothèques (documents séparés, §5.7)

```js
// tokenLibrary
[{ id, name, imageUrl, kind, sizeCells, speedCells,
   visionBright, visionDim, emitsLight, borderColor,
   maxHp }]        // number|null — PV maximum du gabarit (Chantier Q, 06/08/2026).
                   // Absent toléré et normalisé à `null` : ce fichier s'édite à la main.
                   // Un scalaire, pas un objet : un gabarit n'a pas de « courant ».
                   // La projection pose le pion à plein — `{ current: maxHp, max: maxHp }`.

// sceneLibrary — index de navigation, dérivé des levels
[{ levelId, name, thumbUrl, gridType, source: 'uvtt'|'image', updatedAt }]
```

**Convention d'unités — source du bug n°1.** Toutes les coordonnées du modèle
(`walls`, `portals`, `lights`, `tokens`, `links`) sont en **unités de case**, jamais en
pixels. La conversion en pixels se fait au dernier moment, au rendu, via `pxPerCell`.
C'est aussi la convention de l'UVTT, ce qui évite une double conversion.

Deux formes distinctes, **non interchangeables par construction** (cf. `CONVENTIONS.md` §1) :

- `Cell` = `{a, b}` — index de case **entier**. Position d'un pion, origine d'un gabarit.
- `CellPoint` = `{cellX, cellY}` — unité de case **fractionnaire**. Géométrie importée :
  murs, portails, lumières, extrémités de liaison. Un portail se pose en
  `{cellX: 4.5, cellY: 2}`, ce n'est pas un index de case.

Les noms de propriétés diffèrent délibérément de ceux de `MapPoint` (`{x, y}`, pixels) :
le typage étant structurel, c'est la seule façon de rendre le mélange **impossible à
compiler** plutôt que simplement déconseillé.

### Canal temps réel (RTDB)

```
/session/{sid}/events             → flux d'événements en append (§7), tous domaines confondus
/session/{sid}/presence/{cid}     → { role, at, build, label }
/session/{sid}/retentionClients/{cid} → { state: joining|active, eventCursor?, at } barrière et accusé de réception éphémères
/session/{sid}/sharedImage        → { id, dataUrl, width, height, at } image partagée (§5.8, C-13), absente hors affichage
```

Plus, hors RTDB, un unique document Firestore `campaigns/{sid}` portant **toute** la campagne,
réécrit par `saveSnapshot` à chaque mutation.

> **Amendement du 03/08/2026 — ce tableau décrivait une disposition qui n'a jamais été
> construite.** Il listait sept chemins par domaine — `/tokens`, `/portals`, `/view`,
> `/vision`, `/fog`, `/pings`, `/presence`. Vérifié dans `js/transport/FirebaseTransport.js` :
> **trois existent**, `session/{sid}/events`, `session/{sid}/presence/{cid}` et le curseur
> éphémère `session/{sid}/retentionClients/{cid}` ; le premier porte tout le trafic de jeu.
>
> **Ce n'est pas une dérive, c'est une simplification qui a bien tourné.** Un flux d'événements
> unique donne l'ordre total et le rejeu gratuitement, là où sept branches par domaine
> auraient demandé de réconcilier sept horloges. Le modèle discret du §5.3bis, qui supprime
> toute écriture haute fréquence, a retiré la seule raison qu'il y avait de séparer `/tokens`
> et `/view` du reste.
>
> **Conséquence à ne pas manquer : l'état de jeu ne vit pas dans un espace de session.** Il
> vit dans la campagne, et les événements en portent les transitions — c'est vrai de la
> position d'un pion depuis le lot 1a, et c'est ce qui rend la persistance d'une porte ouverte
> gratuite (`TRANCHE-L05-PORTES.md` §5.1). Un futur besoin d'état de session partagé se
> décide, il ne se déduit pas de ce tableau.

> **Amendement du 01/08/2026 — `/vision` porte un masque, plus un polygone.** Ce qui suit
> décrit la **représentation** de la charge, qui reste exacte ; l'amendement du 03/08 ci-dessus
> corrige seulement l'endroit — les deux masques voyagent dans les événements `vision.update`
> et `fog.update` du flux `/events`, non sur des chemins dédiés. Mesuré avant
> d'écrire la tranche L-04 : l'union des champs de vision de six PJ pèse **38 à 180 Kio** de
> JSON en polygones sur la géométrie publiée, contre **11,7 Kio** pour le même contenu en
> masque raster. Le polygone était intenable sur le fil, et il aurait de surcroît obligé les
> tablettes à rasteriser — donc à calculer, ce que le §4 leur interdit. `/vision` et `/fog`
> portent désormais la **même** représentation : un PNG mono-canal à 8 px par case, en base64
> brut. Ils gardent des cycles de vie distincts — `/fog` est cumulatif et persisté, `/vision`
> est éphémère et se recalcule au redémarrage.
>
> **La charge est stockée en base64 brut, sans préfixe `data:`.** Avec le préfixe, elle
> tomberait sous `assertNoTransientAssetUrls`, qui refuse toute chaîne `data:` au-delà de
> `TOKEN_IMAGE_MAX_BYTES` (24 Kio) sur **chaque** événement. Sans lui, plus rien ne la borne :
> `vision/fog.js` porte donc son propre plafond, `FOG_MAX_ENCODED_BYTES`. Voir
> `archive/TRANCHE-L04-FOG-PERSISTANT.md` §6.

---

## 7. Protocole de synchronisation

### Événements

| Type | Émetteur | Fréquence |
|---|---|---|
| `token.move` | MJ, joueurs | **ponctuel** — `{id, from, to, path, startedAt}`, plus `refus: 'occupied'` quand le MJ renvoie un pion de la table à sa case d'origine (arbitrage D-10, 23/09/2026) |
| `token.levelChange` | MJ, joueurs (liaison) | ponctuel |
| `token.create` / `update` / `delete` | MJ | ponctuel |
| `portal.toggle` | MJ, joueurs si autorisé | ponctuel — `{levelId, portalId, state}`, état **absolu** |
| `level.select` | MJ, tablette | ponctuel |
| `level.grid` | MJ | ponctuel — `{ levelId, grid, widthCells?, heightCells? }`, voir l amendement C-16 |
| `vision.update` | **Mac seul** | après chaque mouvement, throttlé |
| `fog.update` | **Mac seul** | throttlé 1 Hz ou à la révélation |
| `vision.request` | tablette | ponctuel — **sans payload** depuis l'amendement C-8 |
| `fog.reset` / `fog.paint` | MJ | non émis (réservés — `fog.update` porte le PNG complet, L-06) |
| `ping` | **MJ et joueurs** (amendé le 04/10/2026, §5.5) | ponctuel — `{levelId, mapPos}` ; **pas d'horodatage d'émetteur exploité au rendu**, chaque poste anime depuis sa réception |
| `fx` | **MJ seul** | ponctuel, **éphémère** — `{ tokenId, kind: 'wound', hpLost, maxHp }` ou `{ tokenId, kind: 'death', cause }`, ou, depuis le 23/12/2026 et pour la vue joueurs, `{ kind: 'spell', levelId, from: Cell, targets?: [{ cell, damage? }], area?: { cell, radiusCells }, domain?, form?, outcome?, mishap? }` (sort de l'outil MJ, contrat §9.4 ; de même, depuis le 24/12/2026, `kind: 'prayer'` (`god?`, `rite?`, `outcome?`, `wrath?`), `kind: 'trait'` (`trait`) et `kind: 'point'` (`point`), §9.5 à §9.7, et, depuis le 26/12/2026, `kind: 'action'` (`action`, `facing?`, `progress?: { before, gain, total }` pour une recharge), §9.9 : des cases, jamais de `ref`, listes fermées ; rien si le lanceur ou toutes ses cibles ne sont pas vus), ou, depuis le 26/12/2026, `{ kind: 'undo', tokenId, of: 'wound'\|'death', hpLost? }` (coup annulé dans l'outil MJ : sa tache s'efface, contrat §9.8). Hors du réducteur, **jamais rejoué, jamais persisté**, et **non émis pour un pion caché**. Détail des causes et des cas au §9 de `docs/CONTRAT-LIAISON-OUTIL-MJ.md` |
| `attack` | **MJ seul** | ponctuel, **éphémère** — `{ from: Cell, to: Cell, levelId, outcome: 'hit'\|'miss'\|'critical'\|'parried'\|'dodged', damage?, weapon?, element?, move?, mishap?, defence?, others?: [{ cell, damage?, defence? }] }` (les précisions depuis le 23/12/2026, `defence` depuis le 26/12/2026, listes fermées du contrat §9.3, pour la vue joueurs). Hors du réducteur, **jamais rejoué, jamais persisté**, comme `fx`. ⛔ **Les DEUX extrémités doivent être vues**, sinon rien n'est dessiné : une arrivée en clair donnerait la direction d'un auteur non vu, et c'est une fuite, pas un acte explicite comme le `ping`. ⚠ **Émis depuis le 27/11/2026** par la liaison, à la réception d'un `fx.attack` (contrat §9.3) : la carte résout les deux `ref` en cases et republie, rien si une extrémité est cachée. **Dessiné depuis le même jour** : un trait droit de l'attaquant à la cible, une couleur par issue, le chiffre des dégâts près de la cible, 700 ms, les deux extrémités retestées à chaque image. ⚠ **Rendu provisoire** demandé tel quel : le vocabulaire visuel des cinq issues n'est pas arbitré et s'éprouve à la table (contrat §11 point 12) |
| `ambient.set` | MJ | throttlé |
| ~~`handout.show` / `handout.hide`~~ | — | **retirés par C-13** : le partage d'image n'est pas un événement, c'est le nœud d'état `session/{sid}/sharedImage` (§5.8, §6). Un ancien `handout.*` reçu est ignoré comme tout type inconnu |
| `template.place` / `remove` / `clear` | MJ | ponctuel |
| `drawing.add` | **MJ seul** | ponctuel — `{ drawing }`, idempotent par `id`, publié **au relâcher** du trait, jamais pendant (G-8, voir l'amendement ci-dessous) |
| `drawing.remove` | **MJ seul** | ponctuel — `{ drawingId }`, gomme ; rejeu inoffensif |
| `drawing.clear` | **MJ seul** | ponctuel — `{ levelId }`, « Tout effacer » de l'étage affiché |
| `token.markers` / `token.elevation` | MJ | ponctuel |
| `token.link` | MJ | ponctuel — `{ tokenId, ref? }`, état **absolu** ; sans `ref` le pion est délié ; seul écrivain de `link` sur un pion posé (liaison durable d'un PJ, `docs/CONTRAT-LIAISON-OUTIL-MJ.md` §3) |
| `token.mounted` | MJ, **joueurs** | ponctuel — `{ tokenId, mounted }`, état **absolu**, seul écrivain de `mounted`, voir l'amendement C-9 |
| `token.reserve` | MJ | ponctuel — `{ tokenId }`, voir l amendement UX-14 |
| `level.replace` | MJ | ponctuel — `{ levelId, patch }`, voir l amendement UX-13 |
| `wall.add` / `wall.remove` | MJ | ponctuel — invalide le masque d'arêtes |
| `scene.load` | MJ | ponctuel — déclenche un snapshot complet |
| `level.show` | **MJ seul** | ponctuel — `{ levelId }`, voir l amendement UX-15 |
| `level.delete` | **MJ seul** | ponctuel — `{ levelId }`, voir l amendement UX-16 |
| `level.variant` | **MJ seul** | ponctuel — `{ levelId, variantId }`, visuel pur (`imageUrl`, `videoUrl`, `activeVariantId`, sans `ambient`), état **absolu**, voir l'amendement J-1 |
| `light.toggle` | **MJ seul** | ponctuel — `{ levelId, lightId, on }`, état **absolu**, voir l amendement C-2 |
| `light.place` | **MJ seul** | ponctuel — `{ levelId, light }`, idempotent par identifiant, voir l amendement C-2 |
| `light.move` | **MJ seul** | ponctuel — `{ levelId, lightId, at }`, position **absolue**, émis par le glisser depuis la tranche 3 (11/09/2026), voir l amendement C-2 |
| `light.delete` | **MJ seul** | ponctuel — `{ levelId, lightId }`, voir l amendement C-2 |
| `turn.select` | **MJ seul** | ponctuel — `{ tokenId: string\|null, spentCells?: number, order?: (string\|null)[], activeIndex?: number\|null, round?: number }`, état de session non persisté, voir les amendements du 22/11/2026 et du 06/12/2026 |
| `turn.undo` | **joueurs** | ponctuel — `{ tokenId: string }`, sans case de départ (le MJ relit la sienne), voir l'amendement du 22/11/2026 |

> **Arbitrage du 27/11/2026 — `attack`, et pourquoi la défense y est visible.** Le mainteneur a
> demandé un événement d'attaque, puis tranché son nom et ses issues le même jour : `attack`, cinq
> valeurs d'`outcome` (`hit`, `miss`, `critical`, `parried`, `dodged`). ⭐ Le choix de cinq plutôt
> que trois est délibéré : la table doit voir **pourquoi** un coup n'a pas porté, pas seulement
> qu'il a manqué. ⛔ Cela ne fait pas circuler de règle pour autant — la vue joueurs ne connaît ni
> seuil, ni défense, ni dégâts calculés : l'outil MJ résout et la carte montre, et c'est toujours
> la frontière du contrat de liaison.
>
> ⚠ `from` **et** `to` doivent être visibles pour que quoi que ce soit se dessine. Le mécanisme
> existe déjà : le filtre de visibilité de la couche `fx` a été construit le même jour (H-4) pour
> accepter une **liste** de parties, précisément parce qu'un trajet a deux extrémités.
>
> ⛔ **Rien n'émet ni ne consomme `attack` aujourd'hui.** Deux amendements restent à demander au
> mainteneur avant le code : le §9 du contrat de liaison (partagé avec l'outil MJ, c'est lui qui
> l'émettra) et `ARCHITECTURE.md:176`, qui déclare `fx.js` « effets de blessure et de mort » —
> manifeste fermé. La version du protocole reste **3** : un événement ajouté que l'ancien récepteur
> ignore ne casse rien, même cas que `turn.select` le 22/11.

> **Régularisation du 27/11/2026 — `fx` figurait dans le code et dans le contrat, pas ici.**
> L'événement d'effet circule depuis le lot L4 (05/11/2026) : il est dans `LIVE_ONLY_EVENTS`
> (`js/transport/FirebaseTransport.js`), publié par `js/app/mjLink.js` et consommé par les deux
> vues, et il est spécifié au §9 du contrat de liaison. Mais ce §7 — la liste **normative** des
> événements réseau du projet — ne le mentionnait nulle part. Omission relevée par l'audit externe
> du 26/11/2026 (H-15), corrigée ci-dessus sans rien changer au comportement.
>
> ⚠ Ce n'était pas qu'une omission d'archiviste : un **événement d'attaque** est à l'arbitrage, et
> on ne peut pas ajouter une entrée à une liste qui ne contient pas déjà celle d'à cöté — le nouvel
> événement y serait le seul effet nommé, et la liste mentirait dans l'autre sens.

> **Amendement du 22/11/2026 — Tour de jeu (`turn.select` et `turn.undo`, `TJ-5` à `TJ-7`).** Le
> tour actif reçu de l'outil MJ (`mj.turn`) reste **non persisté** (absent de l'instantané
> Firestore), mais est republié vers la tablette par `turn.select { tokenId, spentCells? }` au
> changement de tour, après chaque déplacement marché (`reportMove`), après une annulation et à
> l'arrivée d'une présence joueurs. Le même `tokenId` ne remet jamais `spentCells` à zéro.
> `turn.undo { tokenId }` annule le mouvement cumulé du tour courant : il ne transmet pas la case
> de départ, chaque poste contrôlant l'occupation de sa propre case de départ mémorisée
> (`findMoveConflict`) avant de replacer le pion (case et étage, sans basculer d'écran) et de
> remettre `spentCells` à 0. Malformé ou sur un pion inconnu, les deux événements sont refusés
> bruyamment (`console.error`) ; leur rejeu est inoffensif.

> **Amendement du 06/12/2026 — Frise d'initiative (`turn.select` étendu, D3 a).** `turn.select`
> porte en plus, quand l'outil MJ a envoyé un `order`, `order?: (string|null)[]` (un `tokenId`
> par rang, `null` = cartouche « ? » à son rang, D4 b), `activeIndex?: number|null` (rang actif,
> nécessaire puisque plusieurs `null` peuvent coexister) et `round?: number` (entier ≥ 1).
> `tokenId` et `spentCells` gardent exactement leur sens ; aucun événement nouveau. État de
> session, jamais persisté. Un `turn.select` sans `order` efface la frise ; `order` malformé,
> `activeIndex` hors bornes ou `round` invalide sont refusés bruyamment (`console.error`).
> La carte MJ republie quand le résultat filtré change (signature), y compris quand la vision
> courante change, jamais dans la boucle de rendu.
>
> ⭐ **Répartition du filtrage (option E, amendement UX-15 respecté).** L'étage affiché est un
> choix **local** de chaque tablette ; la carte MJ ne le connaît pas et ne le teste jamais. Le
> « ? » d'étage (pion non PJ sur un autre étage que celui affiché) est donc **décidé par la
> tablette** (`turnOrderForDisplay`). Tout le reste du filtrage — masqué, réserve ou `ref` sans
> pion, vision courante testée sur l'étage **propre** du pion — est fait par la carte MJ
> (`filterTurnOrderForPlayers`). Un PJ figure toujours dans la frise.
>
> **Bandeau sur la tablette — amendement de la règle « aucune interface hors overlay
> transitoire » (D7 a).** Pour ce seul bandeau : une barre fine en haut de la vue joueurs, visible
> **tant qu'une frise est reçue** (aucune frise, aucun bandeau), au-dessus du brouillard, en
> **lecture seule** (`pointer-events: none` : aucun geste, aucun tap à effet, un doigt qui glisse
> dessus reste un pan de carte). Contenu : légende « Tour de X » (X = nom du pion actif, « ? »
> si son rang est `null`, aucune légende sans `activeIndex`), puis les cartouches, l'actif en
> tête à gauche, les rangs déjà passés après un séparateur de round (« Round N », numéro du round qui commence ; « ↻ » si l'outil n'envoie pas de numéro). Portrait : `formImageUrl`
> sinon `imageUrl`, sinon disque de camp et initiales (D6 a) ; cartouche `null` : « ? » sur
> fond neutre. Toute autre interface permanente reste interdite sur la vue joueurs.

> **Amendement C-16 (02/10/2026) — changer de pavage ne touche jamais à la carte.** `level.grid` porte, en plus de `{ levelId, grid }`, les dimensions `widthCells` et `heightCells` recalculées par le MJ depuis l'image au pas de la nouvelle grille, la hauteur arrondie au-dessus pour que la grille couvre toute l'image. Les deux champs sont **optionnels** : un `level.grid` qui ne les porte pas (couleur, opacité, visibilité) laisse les dimensions intactes. Quand les dimensions changent, le MJ range en réserve, par autant de `token.reserve` distincts, les pions que la nouvelle grille ne contient plus. Le brouillard de l'étage est réinitialisé. Arbitrage : C-16 de `QUESTIONS-EN-ATTENTE.md`. ⚠ **Complété par D-11 (02/10/2026)** : quand le **pavage** change, chaque pion, extrémité d'escalier et case de coût de terrain passe sur la case de la nouvelle grille qui contient le centre de l'ancienne ; le réseau hexagonal est décalé d'un quart de case par rapport à la géométrie, qui se lit toujours en carré (`CONVENTIONS.md`). La conversion est **déterministe** : chaque poste l'applique lui-même à la réception de `level.grid`, depuis son propre état, comme le rangement en réserve — aucun événement supplémentaire.

> **Amendement L-08 (04/08/2026)** : `template.place` porte `{ template: Template, cells: string[] }` (idempotent, un `id` existant remplace). `template.move` n'est pas émis (`template.place` au même `id` déplace). `template.clear` porte `{ levelId: string }` et efface les gabarits de l'étage.

> **Amendement UX-05 (17/08/2026)** : `template.remove` porte `{ templateId: string }` et retire **un** gabarit. Il est demandé par le mainteneur et n'est donc pas une invention de la couche réseau (`CONVENTIONS.md` §4). Son absence rendait `template.clear` seul retrait possible : retirer le cône d'un sort résolu effaçait aussi la zone de ténèbres posée deux tours plus tôt. Rejeu inoffensif — un gabarit déjà retiré rend `false` sans lever. `template.move` **est** émis depuis L-10 malgré l'amendement ci-dessus, par le glisser de gabarit ; il ne porte que l'origine et la direction.

> **Amendement G-7, lot 1 (07/12/2026) — zones attachées à un pion.** Arbitrages du 04/12/2026,
> `docs/CADRAGE-G7-G8-2026-12-04.md` §3 : **aucun nom d'événement nouveau**. `template.place` porte
> `{ template: Template }` et le `Template` (§6) gagne un champ **facultatif** `attachedTo: string`,
> l'identifiant du pion porteur, **cercle seul**. Absent ou `null`, le gabarit se comporte comme
> avant ; les données existantes ne le portent pas et ne sont pas réécrites. Présent, `origin` et
> `levelId` ne sont qu'une trace : chaque poste dessine la zone centrée sur la position **dessinée**
> du pion (animation comprise), sur l'étage du pion. **Le déplacement du pion ne publie aucun
> `template.*`** — son `token.move` suffit. Attacher, détacher = republier le gabarit par
> `template.place` ; détacher fige la zone où elle se dessine. Une zone attachée ne se saisit pas
> (ni MJ ni joueurs) et `template.move` sur elle est refusé. `token.delete` emporte, sur chaque
> poste, les zones attachées au pion ; le geste MJ « mettre en réserve » publie un `template.remove`
> par zone (la fusion de monture, qui range un pion le temps d'un geste, les garde : elles
> l'attendent sans se dessiner). `template.clear` et `level.delete` lisent l'étage **du pion**.
> Vue joueurs : la zone ne se dessine que si son pion se dessine (non caché, dans la vision publiée).
> Le champ `obscures` (ténèbres) viendra au lot 2, avec son propre amendement.

> **Amendement G-7, lot 2 (07/12/2026) — ténèbres.** Même règle : **aucun nom d'événement nouveau**.
> Le `Template` (§6) gagne un champ **facultatif** `obscures: 'partial' | 'total'`, **cercle seul**
> (choix du mainteneur du 07/12/2026) ; absent ou `null`, rien ne change. Le MJ le choisit à la pose
> et le change sur un gabarit posé : chaque fois, `template.place` republie le gabarit entier. Un
> pion est **dans** la zone quand **toutes** les cases de son emprise y sont (centre de case dans le
> cercle). Une zone « MJ seul » (`visibleToPlayers: false`) ou portée par un pion caché par le MJ ne
> cache rien (ni pion ni vision) : rien dans le dos de la table. **Vue joueurs** : la zone se dessine ;
> celle d'un porteur caché DANS son nuage, seulement si la table en voit les abords (une case juste
> hors du cercle), jamais un cercle qui suit un pion hors de vue ; un pion entièrement dans une zone `total` n'est pas dessiné ni touchable,
> **sauf un pion que les joueurs déplacent** (`playerMovable`), dessiné estompé même hors de la
> vision ; dans une zone `partial`, il est estompé et suit la vision comme les autres. **Vision du
> Mac** : pour une source **hors** de la zone, `total` arrête le regard au bord du cercle ; `partial`
> aussi, sauf jusqu'à **2 cases** de la source (`PARTIAL_OBSCURE_SIGHT_CELLS`). Une source **dans**
> la zone : le **porteur** (`attachedTo`) voit normalement ; tout autre pion entièrement dans une zone
> `total` perd la vision, entièrement dans une zone `partial` ne voit qu'à 2 cases. La lumière n'est
> pas touchée. Coût sur la tablette : à mesurer à la table avant de cocher (`tests/mesures/`).

> **Amendement G-7, lot 3 (23/12/2026) — auras déclarées par l'outil MJ.** **Aucun événement nouveau** :
> la carte lit `mj.aura`, `mj.auraEnd` et le champ `auras` de `mj.snapshot` (contrat de liaison §10.2)
> et ne publie que des `template.place`, `template.remove` et `token.update` déjà connus. Une aura
> `zone` ou `darkness` est un gabarit cercle d'identifiant `aura:<auraId>`, attaché au pion (posé libre
> au centre du pion si `fixed`) ; une aura `light` règle `emitsLight` du pion. Le `Token` (§6) gagne
> un champ **facultatif** `lightAura: { auraId, set, before }` (pion lié seulement) : `set` est la
> lumière que l'aura a posée, `before` celle d'avant (`null` si aucune), rendue à la fin **seulement si
> `emitsLight` vaut encore `set`** — une torche changée ou éteinte par le MJ pendant l'aura n'est ni
> écrasée ni rallumée. Le champ est persisté pour survivre au F5, n'est jamais publié vers la
> tablette (elle ne reçoit que `emitsLight`), et un champ mal formé est écarté à la lecture sans
> rejeter la campagne. **Rien dans le dos du MJ** : une aura qu'il a effacée ou détachée n'est pas
> remise tant que le pion reste sur le plateau ; un rejeu identique ne publie rien ; un contenu
> changé met à jour rayon et ténèbres en gardant l'attache, la couleur et la visibilité réglées par
> le MJ ; un gabarit `aura:` retrouvé après un F5 est adopté tel quel. Le gabarit d'une aura suit
> le porteur quand la monture fusionne ou se sépare (§7 de la liaison). Plusieurs auras de lumière sur
> un pion : la plus grande éclaire, et la suivante prend le relais à la fin. La liste des gabarits
> du panneau MJ nomme l'aura au lieu de « Cercle » ; la tablette n'a rien de nouveau.

> **Amendement G-8 (07/12/2026) — dessin à main levée du MJ.** Trois noms nouveaux, tranchés par le
> mainteneur le 04/12/2026 (`docs/CADRAGE-G7-G8-2026-12-04.md` §3) : `drawing.add`, `drawing.remove`,
> `drawing.clear`, **MJ seul**. Un trait est publié **au relâcher**, jamais pendant le tracé (règle de
> tout geste du MJ) ; il est rangé **par étage** dans `Campaign.drawings` (§6, facultatif) et persisté
> dans `state/current` comme les gabarits ; un F5 le retrouve. Ses points sont des `CellPoint` en
> **lecture de géométrie** (un trait appartient à l'image, comme un mur : changer de pavage ne le
> déplace pas). **Taille bornée** : un tracé est simplifié à 100 points au plus (jamais refusé) ;
> 50 traits au plus par étage, au-delà le MJ est prévenu et rien n'est publié. Le calque `drawings`
> est au rang 3b (ARCHITECTURE §5), sur le décor éclairé et **sous le fog** : c'est l'ordre des calques
> qui cache un trait dans une zone non révélée, sans condition d'affichage. Gomme : un trait à la fois ;
> « Tout effacer » : l'étage affiché, sans confirmation, comme les gabarits. La tablette n'a aucun outil
> de dessin. Retirer un étage emporte ses traits. Pas de liaison avec l'outil MJ.

> **Amendement UX-15 (07/09/2026) — `level.show`, le geste qui emmène la table.** UX-10 a découplé
> l'étage affiché des joueurs de celui du MJ : `level.select` est **ignoré par la tablette**, et le
> sélecteur des joueurs (UX-12) n'offre que les étages **connus** — « un étage inconnu est ABSENT,
> pas grisé ». Une carte fraîchement chargée n'ayant aucun brouillard révélé, la table n'avait donc
> **aucun moyen d'y aller** et le MJ **aucun moyen de l'y emmener**, alors que la décision du
> 16/08/2026 le supposait explicitement (« ils y viendront par un escalier, ou parce que le MJ les y
> emmène avec la barre d'étage »). Constaté en séance le 07/09/2026, et tranché le même jour : le
> mainteneur veut **une action explicite**, pas un couplage restauré.
>
> `level.show` porte `{ levelId }` et fait cela, et **rien d'autre** :
>
> - ⛔ **appliqué par la tablette, ignoré par le MJ** — exactement le miroir de `level.select`, que
>   la tablette ignore. Les deux filtres vivent dans l'application, avant le réducteur, parce que le
>   réducteur est partagé par les deux vues ;
> - il **ne déplace aucun pion**, ne change pas l'étage du MJ, ne recadre aucune vue ;
> - l'étage affiché des joueurs reste un **point de vue local**, retenu en stockage local et absent
>   du document de campagne : l'événement est une **commande ponctuelle**, pas de l'état persisté ;
> - ⚠ le MJ n'apprend **pas** où la table se trouve. L'étage affiché des joueurs ne circule pas, donc
>   la barre ne peut annoncer que ce qu'elle a **publié**, jamais ce que la tablette montre.

> **Amendement UX-16 (10/09/2026) — `level.delete`, retirer un étage.** `store.addLevel` existait
> depuis toujours **sans jumeau** : aucun `removeLevel`, aucun événement, aucun bouton. Le seul
> moyen de se débarrasser d'un étage était `scene.load`, qui remplace la campagne entière — donc
> jette aussi les pions posés, le brouillard travaillé et la position de tout le monde. Deux imports
> ratés laissaient deux étages morts dans la campagne, **pour toujours**, et dans le sélecteur que
> le MJ ouvre à chaque changement de niveau. ⚠ Le défaut s'est aggravé de son propre succès : UX-01
> a rendu l'ajout facile, et UX-15 a donné le geste qui emmène la table.
>
> `level.delete` porte `{ levelId }` et **emporte ce que l'étage portait** : ses pions, son masque
> exploré, et **toute liaison dont une extrémité vivait dessus** — une liaison pendante serait un
> piège silencieux. Décision du mainteneur du 10/09 : un bouton dans la barre d'étage, avec
> confirmation, utilisable **en séance**. ⛔ La variante « les pions partent en réserve » est
> écartée explicitement.
>
> - **Geste destructeur et sans annulation** : la confirmation dit ce qui va être perdu, en nombre.
> - ⛔ **Le dernier étage ne se retire pas.** Une campagne sans aucun étage n'a pas de vue ; c'est le
>   miroir de la règle d'`addLevel`, qui ne sélectionne que s'il n'y avait pas d'étage actif —
>   l'initialisation, le seul cas où quelqu'un doit bien être choisi.
> - ⚠ **C'est le seul endroit où quelque chose bouge sans que personne l'ait demandé**, et
>   l'exception est assumée : si l'étage retiré était celui qu'un écran affichait, cet écran retombe
>   sur un autre étage — le sien n'existe plus. La règle générale (« rien ne se déplace dans le dos
>   de personne ») n'est pas levée : c'est le geste explicite du MJ, confirmé, qui autorise ce
>   déplacement-là.
> - **Rejeu inoffensif** : un étage déjà retiré rend `false` sans lever, comme `token.reserve`.

> **Amendement C-8 (10/09/2026) — `vision.request` réclame TOUT, pas un étage.** Une tablette
> neuve — ou dont le cache vient d'être vidé, ce qui est arrivé le 09/09 pour le correctif du
> canal — n'a ni carte mémoire ni stockage local : elle ne connaît donc AUCUN étage exploré, pas
> seulement celui affiché. La demande cesse de porter `levelId` — un champ que plus personne ne
> lit mentirait à chaque relecture, la même règle qui a fait retirer `visionBright`,
> `ambient.color` et `settings.ambientLevel`. `vision.request` signifie désormais « je n'ai rien,
> envoie tout ce que tu as » : le MJ y répond en recalculant la vision (`scheduleVisionResend`,
> inchangé) **et** en republiant le masque exploré de **chaque étage qu'il détient**
> (`exploredFogMap`), pas seulement ceux qui portent un PJ — sans quoi un étage exploré puis
> quitté ne serait jamais rediffusé, faute de signature qui bouge. Décision du mainteneur du
> 10/09/2026 (`QUESTIONS-EN-ATTENTE.md` C-8).

> **Amendement C-2 (10/09/2026) — les lampes deviennent cliquables, et un éditeur les pose.**
> Quatre décisions du mainteneur : **deux états** seulement (allumée ou éteinte, pas de troisième
> à la manière des portes) ; **l'éditeur fait partie du chantier** et c'en est le cœur, sans quoi
> les cartes sans source déclarée — `ferme-isolee`, `marais-hex_16x16`, **0 lumière** — restent
> inéclairables ; **le MJ seul** bascule une lampe, contrairement aux portes que les joueurs
> ouvrent ; et **les marqueurs ne se dessinent que sur son écran**.
>
> ⭐ **Quatre noms, et UN SEUL ÉCRIVAIN PAR CHAMP** — c'est la règle qui les rend sûrs. J'avais
> proposé deux événements au motif que « deux chemins vers un même état final finissent par ne
> plus se rejoindre » (amendement UX-14) ; le mainteneur a retenu quatre noms le 10/09/2026, et
> le risque se contient ainsi :
>
> - ⛔ `light.place` et `light.move` **ne touchent JAMAIS l'état allumé/éteint** : sur une lampe
>   qui existe déjà, le réducteur **conserve** son `on` courant et n'écrit que la géométrie ;
> - ⛔ `light.toggle` est **le seul** à écrire `on`, et il porte l'état **absolu**, comme
>   `portal.toggle` — jamais « inverse-le », qui divergerait au rejeu.
>
> Un champ, un écrivain : aucun divorce possible entre deux chemins.
>
> ⚠ **Le modèle gagne un champ** : `Light.on`, booléen. Une lampe déclarée par un UVTT est
> **éteinte** à l'import depuis la décision du mainteneur du 02/10/2026 — le format n'a aucun
> champ d'état, et l'export Dungeon Alchemist « lumières dans le VTT » rend une image de nuit sans
> le halo : le MJ allume à la table ce dont il a besoin. Son absence dans une scène déjà sur disque
> vaut **allumée** — une campagne existante ne se refuse jamais, elle se normalise (précédent
> `visionBright` et `ambient.color`).
>
> ⚠ **Rejeu inoffensif partout** : une lampe déjà supprimée rend `false` sans lever, et une bascule
> à l'état déjà atteint ne change rien — même profil que `token.reserve` et `portal.toggle`.

> **Amendement C-2 bis (02/10/2026) — une lampe allumée AJOUTE sa lueur.** Référence : l'export
> Dungeon Alchemist « lumières dans le VTT seulement », une image de nuit où aucune lueur n'est
> peinte. Le champ lumineux ne faisant que multiplier le décor, une lampe allumée y restait
> invisible. Huit décisions du mainteneur :
>
> 1. **Un halo, à part.** `LightField` remplit un second canvas dans la même boucle que le champ,
>    sur le **même polygone de sweep** — l'occlusion vient gratuitement, sans second balayage.
>    Aucune ambiante n'y entre, et ⛔ il n'est **jamais mêlé au champ**, qui nourrit la vision et
>    les stencils. Il suit `field.revision`, sans signature nouvelle ; sans aucune lampe allumée
>    — le cas par défaut, une lampe importée arrivant éteinte — aucune passe n'est faite.
> 2. **Application en `screen`**, qui ne brûle jamais en blanc, **après** le `multiply` et la
>    désaturation pour que la couleur survive. Décroissance douce (`intensité × (1 − t)²`, un
>    cœur franc qui s'éteint à 0 à la portée) ; l'opacité est `LIGHT_GLOW_GAIN`
>    (`core/constants.js`), réglage d'œil à confirmer à la table.
> 3. **La nuit seulement** : à ambiante pleine (« Jour »), aucun halo — l'invariant qui n'y
>    balaie aucune source reste intact. Il s'applique dès que l'ambiante est sous 1.
> 4. **Pleine force** des deux côtés, sans l'atténuation de moitié du MJ ; en « Préparer », le
>    MJ ne voit aucun éclairage, halo compris.
> 5. **Les torches des pions** luisent aussi, du même rendu et de leur couleur.
> 6. **Côté joueurs, le halo est réduit à la zone VUE à l'instant** : une lampe allumée dans une
>    pièce explorée mais hors de vue ne laisse rien filtrer. Le MJ voit tous les halos.
> 7. **Sur fond animé**, le halo se pose aussi — `screen` sur des pixels transparents est une
>    approximation acceptée — et n'ajoute rien d'opaque hors de lui.
> 8. **L'intensité garde ses écarts** : à l'import UVTT, chaque intensité est rapportée à la plus
>    forte de la carte (qui vaut 1) au lieu d'être rognée à 1 — le schéma reste en 0..1, aucun
>    événement ni validation ne change. Sans valeur positive à quoi rapporter, chaque lampe
>    vaut 1. L'opacité du halo suit l'intensité.

> **Amendement UX-13 (18/08/2026)** : `level.replace` porte `{ levelId, patch }` et remplace le contenu d'un étage existant sur place (`imageUrl`, dimensions, pas de grille, géométrie vidée). Contrairement à `level.add`, il ne crée pas d'étage et s'applique immédiatement pour quiconque affichait déjà cet étage. Les pions de l'étage sont déplacés en réserve via autant d'événements `token.reserve` distincts, et le brouillard de l'étage est réinitialisé.

> **Amendement C-9 (01/10/2026) — `token.mounted`, le pion monté.** Décision du mainteneur : un
> pion est **à pied** ou **monté** (§5.3, §5.3bis). `token.mounted` porte `{ tokenId, mounted }`, et
> fait cela, et rien d'autre :
>
> - ⭐ **un seul écrivain** : `mounted` n'est **pas** dans la liste blanche de `token.update`. C'est
>   la règle de l'amendement C-2, pour la même raison : deux chemins vers un même champ finissent
>   par ne plus se rejoindre ;
> - **état absolu**, jamais « inverse-le », donc **rejeu inoffensif** : un pion déjà dans l'état visé
>   rend `false` sans muter — même profil que `light.toggle` ;
> - émis par le **MJ** (barre de vitalité) **et par les joueurs** (bande de sélection, §5.3bis).
>   L'autorisation se fait à l'émission, comme pour les portes : la tablette ne sélectionne que les
>   PJ qu'elle a le droit de déplacer, et ne bascule donc que ceux-là ;
> - il ne déplace **aucun** pion et ne change l'étage de personne.
>
> ⚠ **Le modèle gagne un champ** : `Token.mounted`, booléen. Son absence dans une campagne déjà sur
> disque vaut **à pied** — une campagne existante ne se refuse jamais, elle se normalise
> (précédents `health` et `Light.on`).

> **Amendement J-1 (15/12/2026) — `level.variant`, variantes visuelles à la volée.** Arbitré par le
> mainteneur (D1 de `docs/CADRAGE-VARIANTES-ET-CZEPEKU-2026-12-15.md`, section J de
> `docs/QUESTIONS-EN-ATTENTE.md`). `level.variant` porte `{ levelId, variantId }` et change
> uniquement l'habillage visuel d'un étage existant (`imageUrl`, `videoUrl`, `activeVariantId`),
> sans effet sur le jeu :
>
> - **visuel pur** : pions, brouillard exploré, vision courante, murs, portes, lumières, gabarits,
>   traits MJ, liaisons et caméra restent intacts. **`ambient` est exclu de la V1** — changer
>   `ambient` depuis une bascule visuelle modifierait la vision des joueurs dans leur dos ;
> - **état absolu, idempotent** : rejouer `{ levelId, variantId }` sur un étage portant déjà cette
>   variante rend `false` sans muter. Émis par le **MJ seul**, appliqué par les deux vues, et
>   persisté dans le document d'étage Firestore v3 (`campaigns/{sid}/levels/{levelId}`) pour
>   qu'une tablette rejoignant plus tard retrouve la variante active ;
> - **origine explicite** : lorsqu'un étage porte `variants[]`, sa variante d'origine y figure
>   explicitement (ex. entrée 0), permettant le retour à l'état initial sans cas spécial.
>
> ⚠ **Le modèle gagne deux champs optionnels** sur `Level` : `variants?: LevelVariant[]` et
> `activeVariantId?: string | null`. Leur absence dans une campagne existante reste valide et
> rétrocompatible : rien n'est réécrit si un étage ne déclare pas de variantes.

> **Amendement J-9 (15/12/2026) — ambiance commune, décor par étage.** Arbitré par le mainteneur
> (section J de `docs/QUESTIONS-EN-ATTENTE.md`). Le jour et la nuit ne sont plus des variantes
> d'un seul étage mais une **ambiance commune** :
>
> - **champ facultatif `LevelVariant.moment`** : `'day'` ou `'night'`, lu dans le nom du fichier
>   source (`-day`, `-night`), jamais deviné ; absent = **habillage** propre à l'étage (hiver,
>   inondation, vue toits…). Une variante avec `moment` et `videoUrl` forme l'ambiance animée
>   correspondante. Absent d'une campagne existante, il se lit comme vide, sans réécriture ;
> - **côté MJ**, un sélecteur « Ambiance » applique le moment choisi à **tous les étages** qui en
>   ont une variante ; un étage qui ne l'a pas garde la sienne. Le sélecteur « Variante » ne montre
>   plus que les habillages de l'étage affiché. Aucune UI côté joueurs ;
> - **réseau inchangé** : un `level.variant` par étage concerné, aucun nouvel événement, contrat
>   de liaison inchangé ;
> - **combinaison habillage + ambiance** (tranchée le 15/12/2026, J-10) : choisir une ambiance
>   remplace l'habillage par la variante de ce moment ; choisir un habillage ne touche que
>   l'étage affiché. Règle isolée dans `variantForAmbiance` (`js/core/schema.js`).
> - **intérieurs ouverts** (J-11, 17/12/2026) : une variante peut porter `overlayImageUrl` (et
>   `overlayNightImageUrl`), image à canal alpha posée sur le fond quand l'étage est la base de
>   la pile — la découpe du RDC sur un habillage « toits ». Facultatifs (absents = aucune
>   superposition), URL persistables, purement visuels ; la version de nuit est prise quand
>   l'ambiance des autres étages est la nuit ; une découpe introuvable laisse l'habillage seul.
> - **toits** (J-13, 17/12/2026) : une variante de la base d'une pile peut porter `roofImageUrl`,
>   sa vue toits alignée. Quand la table est à un étage supérieur, la base se peint avec cette
>   image et seul l'étage actif est posé dessus ; les pions de la base sous l'emprise de ses
>   bâtiments (alpha de sa découpe) sont cachés et insaisissables. Facultatif (absent ou 404 = pile
>   entière comme avant), URL persistable, purement visuel.

### Règles

**Concurrence : dernière écriture gagne.** Le modèle discret (§5.3bis) supprime la prise
continue, donc la contention. Si le MJ déplace un pion pendant qu'un joueur l'a
sélectionné, la sélection du joueur devient simplement périmée : son prochain tap se
valide contre la position fraîche. Aucun verrou, aucun snap-back, aucun `grab_revoked`.

**Animation déterministe, sans état streamé.** Pattern repris de `anim.js` : publier
`{from, to, path, startedAt}` et laisser chaque client calculer la position comme
fonction pure de `(Date.now() - startedAt)`. Les trois écrans animent en phase sans
qu'aucune position intermédiaire ne transite. Même principe pour les PNJ en ronde et le
vacillement des torches : **aucune synchro nécessaire**.

**Aucune écriture haute fréquence.** Pendant un drag MJ, rien n'est publié avant le
`pointerup`. C'est la règle qui rend le choix RTDB/Firestore libre (§4).

**Reconnexion.** À chaque `connect`, le client reçoit un **snapshot complet** avant tout
delta. Pas de reprise sur deltas seuls. Une session doit survivre à un F5 accidentel sur
la tablette en cours de partie — c'est le scénario nominal, pas le cas limite.

**`portal.toggle` porte l'état cible, malgré son nom** (amendement du 03/08/2026). Le nom vient
de ce document et `CONVENTIONS.md` §4 interdit d'en inventer un autre. Mais avec les trois états
du §6, « basculer » n'a plus de sens — basculer depuis `locked` mènerait où ? Le payload porte
donc `{levelId, portalId, state}`, valeur absolue, ce qu'exige aussi l'idempotence. `levelId` y
figure et ne se déduit pas de l'étage affiché : le MJ et la tablette peuvent regarder deux
étages différents.

**L'autorisation porte sur la transition, pas sur l'acteur.** « MJ, joueurs si autorisé »
suffisait à deux états ; à trois, la règle est plus fine :

| Transition | MJ | Joueurs |
|---|---|---|
| `closed` ↔ `open` | oui | **oui** |
| `locked` → `closed` | oui | non |
| `closed`/`open` → `locked` | oui | non |

Elle s'applique **à l'émission**, là où l'intention naît, jamais à l'application d'un événement
reçu : un client qui refuserait d'appliquer un verrouillage émis par le MJ divergerait de la
table, en silence. Et **c'est une règle de jeu, pas une frontière de sécurité** — elle est
appliquée côté client, et un `by: 'players'` n'est pas une preuve d'identité. La vraie frontière
reste la liste blanche d'adresses des règles Firebase (`ETAT.md`).

---

## 8. Pipeline d'import UVTT (Mac)

```
.uvtt / .dd2vtt
   │
   ├─ 1. Parse JSON
   ├─ 2. Décoder `image` (base64) → PNG
   ├─ 3. Rééchantillonner à pxPerCell cible (≤ MAX_TEXTURE_SIZE) → WebP
   ├─ 4. Écrire dans maps/ du dépôt Pages
   ├─ 5. Convertir la géométrie (voir pièges) → document de scène
   └─ 6. Publier le document dans Firestore
```

### Pièges de format à traiter explicitement

**Coordonnées en unités de case.** `line_of_sight`, `objects_line_of_sight`, `portals`
et `lights` sont exprimés en **cases**, pas en pixels. Le bug n°1 des imports maison est
d'oublier la conversion via `resolution.pixels_per_grid`. Le modèle §6 conservant les
unités de case, la conversion n'a lieu qu'au rendu.

**Pas de champ « offset de grille ».** L'alignement vient de `resolution.map_origin`
(en unités de case). Ne pas chercher un champ d'offset qui n'existe pas.

**`environment.baked_lighting`.** Si vrai, l'éclairage est **déjà cuit dans l'image**.
Appliquer le curseur jour/nuit par-dessus double l'effet et donne un rendu sale. À
détecter à l'import et à signaler dans l'UI MJ.

**Grille carrée uniquement.** Le format ne décrit que des grilles carrées. Une option
« basculer en hexagone » produirait une grille désalignée avec le dessin de la carte →
retirée du périmètre (§2, non-objectifs).

**Ne pas simplifier avec Ramer-Douglas-Peucker.** RDP *déplace* la géométrie sous un
seuil : sur un donjon, il décale les murs de quelques pixels et casse l'alignement avec
les portails (une porte est un segment posé exactement dans l'ouverture d'un mur) → fuites
de lumière dans les angles. Si déduplication souhaitée : fusion de segments
**exactement colinéaires et contigus** uniquement, sans déplacement de point.

---

## 9. Rendu & performance

**Stack.** Canvas 2D natif pour le rendu. Vanilla JS pour la logique et l'UI, cohérent
avec l'existant. Le moteur tiers précédemment essayé a été retiré après échec d'intégration.

**Boucle de rendu à la demande** (pattern repris de `anim.js`) : la boucle rAF
**s'arrête complètement** quand rien n'est animé, et ne redémarre qu'à un déplacement,
une bascule de porte ou une ronde de PNJ en cours. Sur une tablette qui encode déjà un
flux cast, ne pas rendre à 90 Hz sur un plateau immobile est un gain thermique et
batterie majeur sur 4 h. **Exigence, pas optimisation optionnelle.**

### Fonds animés — faisables, mais ils annulent l'exigence ci-dessus

Une future vidéo de fond devra utiliser un élément `<video>` comme source de `drawImage`.
WebM/VP9 ou MP4/H.264 sont requis pour le décodage matériel de l'Exynos ; jamais de
GIF/APNG/WebP animé à la taille d'une carte. Autoplay Chrome Android : `muted` +
`playsinline` requis. Cette capacité reste hors du lot stabilisé et exige une mesure dédiée.

Deux coûts réels :

1. **Rendu continu pendant 4 h** + décodage vidéo + encodage cast = trois charges
   continues simultanées sur un Mali-G68. C'est le risque principal.
2. **Plafond de résolution** : les cartes animées se distribuent en 1080p/1440p, jamais en
   8k. Nettement moins définies qu'une statique, et ça se paie au zoom.

**Approche recommandée — hybride.** Fond statique en pleine résolution + petites
`animatedOverlays` en boucle (eau, feu, brume, torches), qui est tout ce qu'animent les
cartes du commerce. Netteté conservée partout, frames dépensées seulement là où ça bouge,
et pilotage par le pattern d'animation déterministe (§7) donc **zéro synchro**.

`videoUrl` reste supporté en opt-in explicite par étage.

> **Corrigé le 11/08/2026 — la phrase précédente disait « avec avertissement UI que l'étage
> désactive le rendu à la demande », et c'était faux.** Elle supposait que la vidéo passerait
> par `drawImage`, ce qui aurait effectivement imposé une boucle continue. L'implantation
> retenue pose un `<video>` **sous** le canvas (`js/render/videoBackdrop.js`) : le compositeur
> du navigateur la décode sur son propre fil, `requestAnimationFrame` ne la voit jamais, et le
> rendu à la demande est intégralement conservé. Le coût n°1 listé ci-dessus — « rendu continu
> + décodage + encodage cast = trois charges » — se réduit donc à deux.
>
> Ce qui reste vrai et non mesuré : le décodage d'un flux de 12 Mpx sur Mali-G68, sa
> consommation mémoire, et la batterie sur 4 h. Voir le spike dans `ETAT.md`.

**Ce qui coûte cher, dans l'ordre :**

1. **L'image de fond**, pas les murs. C'est là que se joue la tenue sur Mali-G68.
   → rééchantillonnage à l'import, jamais de plein format.
2. **La rasterisation du fog** le long d'un chemin. Une fois au commit, pas par frame.
3. **Le sweep de visibilité.** Devenu marginal grâce au modèle discret : un sweep par
   déplacement (× le nombre de cases du chemin), jamais par frame.

**Optimisations retenues :**
- Index spatial (grille uniforme ou quadtree) sur les segments : ne tester que ceux dans
  le rayon utile.
- Union des polygones de vision rendue en **un seul masque Canvas hors écran**, pas en
  passes multiples.
- Résolution de rendu plafonnée à 1.5 (§3).
- Textures de pions en atlas.

**Budget cible, à valider sur la tablette réelle :** 30 fps stables avec 500 segments de
murs, 8 sources de lumière, 6 pions PJ porteurs de vision, pendant 4 h sans throttling
thermique bloquant.

### Ce que la mesure du 31/07/2026 a établi

Relevé sur la **tablette cible**, section 6 de `diag.html`, à la livraison de la tranche
L-02. Trois conclusions, dont deux invalident la formulation d'origine.

**1. « 500 segments » mesurait la mauvaise grandeur.** Le coût ne dépend pas du nombre de
segments de la carte, mais du nombre de segments **à portée de vision** — soit environ
`densité locale × π × portée²`. Une carte de 200 × 200 cases à densité réelle donne le même
nombre de segments à portée qu'une carte de 65 × 71 : **le coût du sweep est indépendant de
la taille de la carte.** Une plaine immense coûte moins qu'une petite pièce meublée.

**2. La portée est le seul levier qui compte.** Le coût varie comme le carré du nombre de
segments à portée, lequel varie comme le carré de la portée : **doubler la portée multiplie
le coût par environ seize.** À portée 15, le corpus réel passe avec un ordre de grandeur de
marge ; c'est bien au-delà des besoins.

**3. Aucune limite n'est à imposer**, ni de portée, ni de dimension de carte. Le seul terme
croissant avec la surface est le tri par portée, linéaire et négligeable — de l'ordre de
0,1 ms pour 12 800 segments, contre plusieurs millisecondes pour le sweep lui-même.

**La non-régression est tenue en intégration continue**, sans tablette, par le test « le tri
par portée est interne » de `tests/sweep.test.mjs` : il compte les segments évalués au lieu
de chronométrer, et un test de mutation confirme qu'il rougit quand le tri disparaît. C'est
ce test, et non un seuil dans ce document, qui protège réellement la performance.

> **Ce que cette mesure ne couvre pas**, et qui reste ouvert : le rendu du polygone, la
> rastérisation du fog (lot 2, tranche L-04), et les 150 à 400 ms ajoutées par le cast (§3).
> Le budget de 4 h sans throttling thermique reste lui aussi à vérifier.

---

## 10. Persistance

| Donnée | Support | Fréquence |
|---|---|---|
| Documents de scène | Firestore | à l'édition |
| Masques de fog | RTDB, événements `fog.update` + LocalStorage **par poste** (PNG base64 **mono-canal**, ~12 Ko/étage) | throttlé 1 Hz |
| Positions de pions | RTDB (autoritatif live) + snapshot Firestore | snapshot throttlé |
| Images de carte | Dépôt GitHub Pages | à l'import |
| Repli hors-ligne | LocalStorage | continu |

> **Amendement du 01/08/2026 — le masque pèse ~12 Ko, pas ~5 Ko.** L'estimation d'origine
> n'avait jamais été mesurée. Relevé sur la géométrie publiée (`testbig150`, 65 × 71 cases,
> masque 8 px/case presque plein) : **11,7 Kio** de base64 en PNG **mono-canal**, encodé en
> 6 ms. Un canvas ne sachant produire que du RGBA, `toDataURL` en donnerait 26,8 Kio — d'où
> l'encodeur mono-canal écrit à la main dans `vision/fog.js`, que le manifeste prévoyait déjà.
> L'ordre de grandeur reste sans danger : 1 Hz, et loin du plafond que le projet s'est donné.

> **Amendement du 03/08/2026 — le fog n'atteint pas Firestore.** La ligne annonçait « Firestore,
> throttlé et en fin de séance ». Vérifié dans le code : le masque ne va **pas** dans le document
> de campagne, seul contenu Firestore du projet (`campaigns/{sid}`). Il voyage en événements
> `fog.update` sur la RTDB, et chaque poste le conserve dans son propre `localStorage`, clé
> `rpg_fog_{sessionId}_{levelId}`.
>
> **Ce que cela change pour le critère 9**, « le fog survit à un redémarrage complet » : il y
> survit **par poste**, et non par le serveur. Le MJ retrouve le sien dans son stockage local ;
> un poste au stockage vide, ou une tablette qui rejoint en cours de séance, ne reçoit rien
> jusqu'à la première publication — que le MJ émet de toute façon au démarrage, `syncVision`
> étant appelée à l'initialisation. Le critère tient donc, mais par republication et non par
> lecture d'un état serveur. Vider le stockage du **Mac** perd le fog exploré de la séance :
> c'est le seul poste dont la copie fasse autorité.
>
> Le plafond qui protège la charge n'est pas celui de Firestore mais `FOG_MAX_ENCODED_BYTES`
> (50 Kio), porté par `vision/fog.js` — la charge étant en base64 brut, elle échappe à
> `assertNoTransientAssetUrls`. Voir `CONVENTIONS.md` §3.

`schemaVersion` dans chaque document, avec migration explicite. Le format va changer
entre les lots — prévoir le chemin de migration dès le lot 1.

---

## 11. Lots & critères d'acceptation

> **Décompte au 12/08/2026 : 37 critères acquis sur 41.** Lot 1a 11/11, lot 1b 4/4, lot 2 13/13,
> **lot 3 6/6 — fermé**, lot 4 **2/6**, **spike vidéo 1/1 — fermé**.
>
> Trois acquis le 12/08 : le **ping** du lot 4 (chantier X) ; le **critère 1 du lot 3**, qui n'était
> pas ouvert pour une raison technique mais parce que je l'avais mal lu — voir la note sous ce
> critère ; et le **spike vidéo**, dont le volet cast est validé sur confirmation du mainteneur.
>
> **Les quatre restants sont tous dans le lot 4** : trois critères hexagonaux et la mesure au geste.
> Tous sont du développement.
>
> ⚠ **Ce §11 fait foi sur le décompte, et les cases de ce document en sont la seule preuve.** Un
> résumé qui annonce un autre nombre est à corriger sur celui-ci, jamais l'inverse. La règle qui a
> manqué jusqu'ici : **un critère n'appartient qu'à une seule liste** — une mesure suivie par la
> feuille de route complémentaire ou par le §12 ne se recompte pas dans un lot.

### Lot 1a — Le plateau (première séance jouable)

Import UVTT **et** image simple avec calibration (§5.1), `GridAdapter` + `SquareGrid`,
générateur de pions, déplacement plateau avec cases atteignables, les trois vues,
`Transport`, persistance.

**Le modèle de données du §6 est implémenté en entier dès ce lot** — `levelId`,
`sizeCells`, `visionBright`/`visionDim`, `emitsLight`, `speedCells`, `elevation`,
`markers` — même si certains champs ne sont pas encore exploités. Les ajouter plus tard
est un refactor transverse.

Critères :
- [x] Une carte UVTT s'importe et s'affiche alignée sur sa grille sur les trois postes.
- [x] Un JPG quelconque se calibre en moins d'une minute et devient jouable.
- [x] Tap pion → tap destination déplace le pion ; le Mac l'affiche en < 300 ms.
- [x] Le drag à un doigt sur la tablette pan la carte et ne déplace **jamais** un pion.
- [x] Les cases atteignables respectent `speedCells`, propre à chaque pion.
- [x] Un F5 sur la tablette en cours de partie restaure l'état complet en < 3 s.
- [x] La vue joueurs n'affiche aucun élément d'UI.
- [x] Le cast vers la TV tient 30 fps pendant une animation de déplacement — validé le 05/08/2026, première séance réelle.
- [x] La boucle rAF est à l'arrêt mesurable quand le plateau est immobile.
- [x] Un pion `sizeCells: 2` occupe 2×2 cases et ses coordonnées restent entières.
- [x] Un grep de `pxPerCell` hors du fichier `GridAdapter` revient vide (test automatisé).

> **Lot 1a fermé à 11/11 le 08/08/2026, par réconciliation.** Aucune de ces cases n'était cochée
> alors que les onze critères étaient acquis, le dernier — les 30 fps sous cast — depuis le
> 05/08/2026.
>
> ⚠ **Deux mesures matérielles restent ouvertes, et elles n'appartiennent pas à ce lot.** La tenue
> thermique sur la durée est **R2-06** de la feuille de route complémentaire ; la limite de texture
> réelle de la dalle est la **question ouverte n°1 du §12**. `ETAT.md` les comptait dans le lot 1a,
> d'où un « 10 sur 11 » qui nommait pourtant deux points ouverts — un décompte impossible.
> Un critère n'appartient qu'à une seule liste.

> **Jouer une vraie séance sur le lot 1a avant d'écrire le lot 1b.** Le passage du drag au
> déplacement plateau est né d'un test réel, pas d'une spécification — c'est la boucle à
> conserver. Plusieurs options des lots suivants se hiérarchiseront d'elles-mêmes, et
> certaines disparaîtront.

### Lot 1b — La prépa MJ

Bibliothèque de scènes, bibliothèque de pions (§5.7), révélation d'image (§5.8, remplacée par le partage d'image de C-13), badge
d'élévation.

C'est ce qui fait passer l'outil d'« une carte » à « une campagne », et c'est le terrain
où les VTT existants deviennent pesants — donc celui à affiner à l'usage plutôt qu'à
spécifier d'avance (§1).

Critères :
- [x] Vingt cartes se parcourent et se chargent sur la table sans quitter la vue MJ.
- [x] Un PNJ récurrent est recadré une seule fois et réinstancié pré-réglé.
- [x] Une image révélée s'affiche en plein écran chez les joueurs en < 500 ms, et sa
      fermeture rend la carte intacte.
- [x] L'élévation d'un pion est lisible sur les trois écrans — validé le 05/08/2026.

> **Lot 1b fermé à 4/4 le 08/08/2026, par réconciliation.** Les quatre critères étaient acquis
> depuis le chantier M et la séance du 5 août ; aucune case ne l'indiquait. Le deuxième critère est
> celui que le chantier M a réellement fermé : la bibliothèque de pions ne persistait pas ce que le
> générateur produisait, alors que `ETAT.md` l'annonçait complète.

### Lot 2 — Lignes de vue, portes & tactique

Sweep de visibilité, union des PJ, portes interactives, fog persistant avec ses trois
états de rendu et les outils MJ. Plus, parce qu'ils dépendent tous de la géométrie de
murs : **éditeur minimal de murs** (§5.7), **gabarits de zone d'effet** (§5.9),
**marqueurs d'état** (§5.3).

Critères :
- [x] Un segment de mur manquant s'ajoute à la main et corrige immédiatement la vision.
- [x] Un étage importé en image simple reçoit des murs et gagne des lignes de vue.
- [x] Un gabarit (cercle ou cône) dessine la forme réelle affectée **en respectant les murs** (découpe par les murs obligatoire).
- [x] Les marqueurs d'un pion sont lisibles sur les trois écrans.
- [x] Les zones hors vision sont masquées côté joueurs, pas côté MJ.
- [x] Une zone explorée puis quittée reste grisée, et **aucun pion n'y est visible**.
- [x] Traverser un couloir d'un bout à l'autre révèle **tout le couloir**, pas seulement l'arrivée.
- [x] Les cases atteignables s'arrêtent aux murs et aux portes fermées, sans corner-cutting.
- [x] Le fog survit à un redémarrage complet de la session.
- [x] Ouvrir une porte étend la vision des deux côtés en < 300 ms et rouvre les arêtes de passage.
- [x] Une porte est ouvrable au doigt du premier coup sur la tablette.
- [x] Aucune fuite de lumière dans les angles de murs.
- [x] **Coût de la vision mesuré sur la tablette cible** — voir §9, « Ce que la mesure du
      31/07/2026 a établi ». Le critère n'est plus un seuil à franchir mais une mesure
      consignée : le coût est gouverné par la **densité locale de murs et la portée de
      vision**, jamais par la taille de la carte. Aucune limite de dimension n'est requise.

> **Lot 2 fermé à 13/13 le 07/08/2026.** Le mainteneur confirme sur le dispositif réel la
> lisibilité des marqueurs sur les trois écrans, la réponse des portes sous 300 ms et leur
> ouverture tactile du premier coup. Les dix autres critères étaient déjà acquis par le code,
> les tests et les mesures consignées dans `ETAT.md`.

### Lot 3 — Étages & lumière

Sélecteur d'étage avec badges de présence, liaisons ponctuelles, téléportation au drop,
bascule auto avec cadenas, lumières portées, ambiante et cycle jour/nuit.

Critères :
- [x] Trois étages importés indépendamment, sans alignement manuel. **Coché le 12/08/2026, et il
      était satisfait depuis un moment.** `maps/test_village_complet_00/01/02.dd2vtt` sont trois
      exports réels de ~9 Mo, importés séparément, assemblés en une campagne à trois étages par
      `maps/scenes.json`. Constat : **tous les `grid.offsetX/offsetY` valent 0** — aucun alignement
      manuel —, deux liaisons inter-étages fonctionnent, et chaque niveau porte sa propre géométrie
      (200, 37 et 16 murs).

      ⛔ **« Importés indépendamment » veut dire les uns des autres, pas de provenances
      indépendantes.** J'ai lu la seconde chose et inventé une exigence qui n'est pas écrite : trois
      étages d'un même bâtiment viennent naturellement d'un même export, et c'est le cas normal, pas
      une triche. Le critère demande que l'outil n'exige aucun lien entre les fichiers ni aucun
      recalage à la main — ce qui est le cas.
- [x] Taper une case d'escalier téléporte le pion et bascule la vue de la tablette.
- [x] Le fog de chaque étage est indépendant et persistant.
- [x] Le cadenas empêche la bascule auto quand le groupe est séparé.
- [x] Un pion « Torche » éclaire et son déplacement met la vision à jour. ⚠ **Coché sur le moteur, inatteignable en séance jusqu'au 07/09/2026** : `Token.emitsLight` était lu de bout en bout et validé par une torche synthétique, mais `js/ui/gm/tokenMaker.js` codait `emitsLight: null` en dur et aucune interface ne l'écrivait. Le panneau MJ porte désormais une case « Porte une torche » et sa portée sur le pion sélectionné.
- [x] Une carte `baked_lighting: true` est signalée et n'est pas double-éclairée.

> **Lot 3 porté à 5/6 le 07/08/2026.** Le parcours complet, le fog et le cadenas sont réunis dans
> un scénario multi-pages ; l'éditeur de liaisons rend ce parcours préparatoire utilisable sans
> JSON. Les lumières partagent le sweep borné du lot 2 et `baked_lighting` force une ambiance pleine
> signalée au MJ. Le premier critère reste ouvert : la persistance v3 et la fixture synthétique à
> trois étages ne remplacent pas l'import de trois cartes réelles autorisées.

### Lot 4 — Grille hexagonale & confort de table

`HexGrid` comme seconde implémentation de `GridAdapter`, étages construits à la main.
Mesure au geste, ping, undo MJ, réglages fins.

Critères :
- [x] Un étage `grid.type: 'hex'` coexiste avec des étages carrés importés d'UVTT. ✅ **Coché sur lecture du mainteneur le 10/09/2026** (A-3).
- [x] Le hit-test pixel→hexagone sélectionne la bonne case au doigt du premier coup. ✅ **Constaté à la tablette par le mainteneur le 10/09/2026** (A-2) — l'exactitude géométrique était déjà prouvée sur 16 287 points balayés, le geste manquait.
- [x] Les cases atteignables en hexagone sont à coût uniforme 1 et respectent les murs. ✅ **Coché sur lecture du mainteneur le 10/09/2026** (A-3). ⚠ Le rendu de cette zone était faux jusqu'au 09/09 — damier de rectangles, voir C-5 — et se peint désormais en vrais hexagones.
- [x] Mesurer une distance sans quitter le Zero-UI. ✅ **Coché sur lecture du mainteneur le 10/09/2026** (A-3).
- [x] Un ping est visible sur les trois postes en < 500 ms. **Livré le 12/08/2026, chantier X**
      (`archive/CHANTIER-X-PING.md`). Émission MJ par bouton armé, affichage sur les trois postes,
      horodatage réhorodaté à la réception. ⚠ Le budget est éprouvé sur transport local : les
      500 ms réels restent à constater à la table.
- [x] Undo restaure l'état fog précédent.

### Spike à planifier tôt (lot 2 ou 3, avant de concevoir autour)

- [x] Un fond `videoUrl` 1080p tient-il 30 fps **avec le cast actif pendant 45 min**
      sans throttling bloquant sur la Tab S9 FE ? Si non, `animatedOverlays` uniquement.
      **✅ Oui, validé le 12/08/2026.** Le fond animé est constaté fluide sur la tablette le 11/08 —
      4200 × 2850 VP9, décodage matériel confirmé, cadence nominale à 29,9 i/s pour un fichier à
      30 i/s, zoom et dézoom compris. Le volet cast est validé le 12/08 sur confirmation du
      mainteneur : ses essais Mac + tablette + cast n'ont montré aucune difficulté. `videoUrl` est
      donc retenu, et `animatedOverlays` n'a pas à le remplacer.

---

## 12. Questions ouvertes

1. ~~**Limite de texture réelle** de la Tab S9 FE (§3)~~ **Tranchée le 12/08/2026 : 8192, et le
   plafond y reste.** `gl.MAX_TEXTURE_SIZE` a été mesuré à 8192 sur la Tab S9 FE, et
   `MAX_PREPARED_TEXTURE_PX` vaut cette valeur exacte.

   ⚠ Le point qui a laissé la question ouverte était l'absence de marge : `testbig150` est préparée à
   7499 × 8192, soit **245 Mio de RGBA décodés**. Il est tranché par l'usage — la carte se prépare,
   se sert et se joue, et la campagne de diagnostics du 11/08/2026 n'a signalé **aucun problème de
   performance**. Le coût de décodage, lui, est déjà couvert par la doublure 1024 px du chantier P.

   ⛔ Ne pas réduire le plafond « par prudence » : ce serait rendre toutes les grandes cartes moins
   nettes contre un risque qui ne s'est jamais manifesté, sur un parc d'un seul appareil dont la
   limite est connue. Si un appareil au plafond plus bas rejoint le parc un jour, c'est **là** qu'il
   faudra trancher, et sur sa mesure.
2. ~~**Latence Firebase mesurée** à table~~ **Tranchée le 07/08/2026 : on reste sur Firebase,
   `LocalSocketTransport` n'est pas activé.** Décision prise **sciemment sans** la mesure que ce §12
   réclamait. Le détail est dans `ETAT.md`, « Décision n°2 du §12 » ; l'essentiel est que le seuil de
   250 ms n'était pas le maillon dominant — le cast ajoute sa propre latence, bien supérieure.

   ⚠ Cette décision n'était consignée que dans `ETAT.md` jusqu'au 12/08/2026, alors que **c'est ce
   §12 qui fait foi**. Elle a donc figuré comme « ouverte » pendant cinq jours sans l'être.
3. ~~**Portes ouvrables par les joueurs** ou MJ uniquement ?~~ **Tranchée le 03/08/2026 : les
   deux, avec une règle par transition.** Les joueurs ouvrent et ferment (`closed` ↔ `open`) ;
   verrouiller et déverrouiller sont réservés au MJ. Voir §7 et `TRANCHE-L05-PORTES.md` §6.3.
4. ~~**Ambiance globale ou par étage ?**~~ **Tranchée le 12/08/2026 : par étage, et le champ global
   est supprimé.** Le §6 la plaçait déjà par étage et l'argument tenait — une cave sombre sous un rez
   éclairé.

   ⭐ **L'implémentation avait en réalité déjà répondu, et la question restait ouverte par
   inadvertance.** Le curseur d'ambiance du panneau MJ publie `level.ambient`, `fogLayer` lit
   `level.ambient`, et `isAmbientLit` en dérive la portée de vision — ambiante active, chaque PJ voit
   jusqu'au plafond technique ; ambiante nulle, sa portée nocturne seule.

   ⛔ **`settings.ambientLevel` n'était relu par aucun rendu ni aucune vision** : écrit par le défaut
   du schéma, jamais lu. Il est retiré de `js/core/schema.js` et de `js/core/types.js`, et des 39
   fixtures de test qui le renseignaient. Un réglage qu'on peut écrire sans effet finit par piéger
   quelqu'un qui croit le régler. `CampaignSettings` reste comme conteneur vide : **ne rien y remettre
   sans un lecteur en face.**

   > **Amendement UX-07 (17/08/2026) — le curseur devient une bascule, et `ambient.color` tombe.**
   > Le curseur offrait 21 positions de 0 à 1 par pas de 0,05, et `fogLayer` n'en lisait qu'une
   > chose : `baked || level > 0`. **0,05 et 1,00 étaient rigoureusement indistinguables** ; le seul
   > cran qui changeait quoi que ce soit était le passage par zéro. Le panneau MJ porte désormais
   > deux boutons, ☀ Jour et 🌙 Nuit, qui écrivent exactement 1 ou 0.
   >
   > ⛔ **La pénombre graduée est écartée**, et pas seulement reportée : c'est le seul chemin de
   > l'audit d'ergonomie où une erreur ferait voir aux joueurs ce qu'ils ne devraient pas voir, et
   > personne n'a réclamé la nuance en séance.
   >
   > **`ambient.color` est supprimé** — même profil que `settings.ambientLevel` ci-dessus :
   > importé depuis l'UVTT, validé, persisté, et **lu par aucun rendu**. Il n'attendait que la
   > pénombre graduée. ⚠ **La lecture reste tolérante** : un `ambient.color` présent dans une
   > campagne enregistrée est ignoré sans erreur, et un `level` fractionnaire s'y charge et vaut
   > « jour ». Un import qui rejetterait une campagne existante serait une régression bien plus
   > chère que le défaut corrigé.
5. ~~**D'où viennent les cartes hexagonales ?**~~ **Tranchée le 12/08/2026 : image calibrée, plus
   l'étage vierge.** Un étage hexagonal se crée soit sur une **image de fond calibrée à la main**,
   comme au lot 1a — le MJ règle la largeur **plat-à-plat**, l'application en déduit le pas de rangée
   par la convention du §4.3 —, soit **vierge**, ce qui est le même chemin sans image, les murs
   étant tracés avec l'éditeur du lot 2.

   ⛔ **L'import UVTT hexagonal est écarté, et pour une raison plus forte que la difficulté : il est
   mal posé.** Aucun outil ne déclare sa topologie, et la géométrie de murs d'un export DD2VTT
   hexagonal est exprimée dans la métrique **carrée** (`ANALYSE-DD2VTT-GRILLES.md` §4.3, vérifié sur
   deux corpus, le MJ ayant explicitement tenté de forcer l'export). La relire en hexagone
   déplacerait **chaque** mur, avec une dérive croissante — deux rangées sur quatorze. Aucune
   quantité de code ne répare une information absente du fichier.

   ⭐ Ce que la chaîne peut faire, en revanche, et qui existe déjà : `js/import/gridPitch.js` détecte
   un réseau hexagonal **peint** par autocorrélation du profil d'encre. Aujourd'hui il avertit ; il
   devrait désormais **proposer** la calibration hexagonale, ce qui sert l'exigence d'universalité
   de l'import — ne jamais rien écarter en silence — au lieu de la contredire.
6. ~~**Forme des grandes créatures en hexagone** (`sizeCells > 1`)~~ **Tranchée le 12/08/2026 : la
   rosette centrée, soit 1, 7 puis 19 cases.** `sizeCells` s'y lit comme un **rayon d'anneau** : 1
   couvre l'hexagone seul, 2 couvre l'hexagone et ses six voisines, 3 ajoute la couronne suivante.

   Le motif de la décision n'est pas l'élégance du nombre, c'est que **la rosette est la seule forme
   dont le centre reste un centre d'hexagone.** Tout le modèle existant survit donc sans retouche :
   la sélection, la case de destination, l'origine du champ de vision et le hit-test continuent de
   désigner *une* case. Une grappe centrée sur un sommet serait tactiquement plus fine — 2 vaudrait
   3 cases — mais briserait « un pion occupe une case », donc quatre mécanismes déjà livrés et
   éprouvés.

   ⚠ **Le défaut assumé : la granularité est grossière.** Il n'existe aucun équivalent hexagonal du
   2×2 carré ; une créature passe de 1 à 7 cases d'un coup. C'est une propriété du pavage
   hexagonal, pas un manque d'imagination — et c'est précisément pourquoi aucune convention ne
   s'est établie ailleurs. Si l'usage à la table montre que le saut est intenable, le repli écrit
   est le **visuel seul** : occuper une case et déborder graphiquement, au prix de `sizeCells`
   signifiant deux choses selon le type de grille.
7. ~~**Jeu de marqueurs d'état** (§5.3) : liste et icônes à définir.~~ **Tranchée le
   04/08/2026 : quatorze états, liste close.** À terre, assourdi, aveuglé, brisé, empêtré,
   empoisonné, en flammes, hémorragique, inconscient, sonné, surpris, frénésie, peur, terreur.
   Les identifiants et leurs icônes sont dans `assets/icons/status/SOURCES.md`, qui fait
   autorité ; le nom de fichier est l'identifiant. Voir `TRANCHE-L09-MARQUEURS.md`.
   **Rouverte le 04/11/2026** par le contrat de liaison avec l'outil MJ (§11.5) : + exténué
   (`fatigued`) et souillé (`tainted`), seize états ; niveau d'un état cumulable en chiffre sur
   le badge, dès 2 (`markerLevels`, pion lié). Le 04/12/2026, sept marqueurs sont ajoutés pour
   L'Ombre du Seigneur Démon (afflictions du livre de base p. 41-42) : affaibli (`weakened`),
   charmé (`charmed`), contraint (`compelled`), malade (`diseased`), ralenti (`slowed`),
   stupéfait (`dazed`), vulnérable (`defenseless`), vingt-trois états ; icônes choisies par le
   mainteneur le 04/12/2026. Le 26/12/2026, trois de plus pour Imperium Maledictum : mourant
   (`dying`), neutralisé (`incapacitated`), surchargé (`overloaded`), vingt-six états ; icônes
   proposées, à confirmer par le mainteneur.
   > La question demandait d'attendre « une séance réelle ». Elle a été tranchée avant, par le
   > mainteneur, sur les états qu'il voit à sa table — ce qui était l'objet de l'attente. Ce
   > que la séance dira encore : l'**ordre de troncature** quand un pion porte plus de trois
   > marqueurs, et le **seuil de 14 px** au-delà duquel une icône vaut mieux qu'un point
   > coloré. Deux constantes, pas deux décisions de conception.
   >
   > ⚠ **Le chantier Q ne rouvre pas cette question, et le vocabulaire reste à quatorze.** Ses
   > trois états de santé — `unharmed`, `wounded`, `critical` — vivent dans un **champ séparé**,
   > `health`, et non dans `markers`. La raison est structurelle : les quatorze marqueurs sont un
   > **ensemble** — indépendants, cumulables, sans hiérarchie —, quand les trois états de santé
   > s'**excluent** mutuellement. Les loger dans `markers` demanderait une logique d'exclusion
   > dans un champ dont toute la validation suppose l'inverse. Ne pas lire « 14 + 3 = 17 » :
   > ce sont deux vocabulaires clos, portés par deux champs, et un quinzième **marqueur**
   > rouvrirait Q7 exactement comme avant.
8. ~~**Gabarits manipulables par les joueurs ?**~~ **Tranchée le 04/08/2026 : MJ seul au lot 2** (Voir `archive/TRANCHE-L08-GABARITS.md` §10). **Rouverte et amendée le 05/08/2026 (L-10)** : Les joueurs manipulent (déplacer, pivoter) les gabarits visibles (`visibleToPlayers`), avec autorisation à l'émission. La pose, l'effacement et le réglage restent réservés au MJ. Voir `archive/TRANCHE-L10-GABARITS-LIBRES.md`.
9. ~~**Une lumière vue révèle-t-elle tout ce qu'elle éclaire, ou seulement ce que le PJ voit ?**~~
   ✅ **SANS OBJET depuis la tranche Z-05, le 26/08/2026 — et ce n'est pas « tranchée ».**

   Le code qui portait la question a été **retiré**. Jusque-là, chaque lumière produisait un
   polygone de vision dès qu'un PJ avait une ligne de vue jusqu'à son **centre** (`vuParUnPJ`),
   et c'est de ce test sur le centre que venait l'approximation : voir la lampe révélait tout
   son halo.

   En mode tactique, la décomposition est autre, et plus simple : **le champ lumineux** est une
   propriété de la carte, composé sans aucun observateur (`js/vision/lightField.js`) ; **la
   vision** est le sweep du PJ, découpé par le niveau de lumière atteint ; **la révélation** est
   leur intersection. La révélation exige donc la ligne de vue du PJ **vers chaque point**, plus
   jusqu'au seul centre de la source — le halo derrière un angle n'est plus révélé, et
   l'approximation n'a plus de support pour exister.

   ⭐ Une lampe éclaire qu'on la regarde ou non. Voir `docs/archive/CHANTIER-Z-ECLAIRAGE-REEL.md` §4.6.
   ⚠ Consigné ici le 09/09/2026 : la question était restée ouverte dans ce document quinze jours
   après que son objet avait disparu du code.

> **Amendement UX-14 (18/08/2026) — la réserve de pions.** `token.reserve` porte `{ tokenId }` et
> range un pion **hors du plateau**, avec son état entier : ses PV, ses marqueurs, son élévation et
> son nom voyagent avec lui. Rejeu inoffensif — un pion déjà rangé rend `false` sans lever.
>
> ⛔ **Aucun `token.unreserve`, et c'est délibéré** : ressortir un pion, c'est le **poser**, donc
> `token.add`, qui existe déjà, porte le pion entier et est idempotent par identifiant. Deux
> chemins vers un même état final finissent par ne plus se rejoindre. Le réducteur de `token.add`
> retire donc le pion de la réserve quand l'identifiant y figure, dans la même transaction.
>
> **Forme retenue** (décision du mainteneur du 18/08) : une collection séparée
> `campaign.reserve: Token[]`, et **non** un `levelId` nul. L'invariant « un pion est toujours
> quelque part » reste vrai pour `tokens`, et surtout **aucun balayage de pions ne change** — la
> vision, la lumière, `computeReachable` et `blockedEdges` lisent `tokens`. Qu'un pion rangé
> éclaire une pièce devient structurellement impossible, au lieu d'être une garde à ne pas oublier
> dans cinq fichiers.
>
> ⚠ `reserve` est **optionnel** : les campagnes enregistrées avant cette tranche ne le portent pas,
> et leur absence vaut réserve vide. Les pions y conservent `levelId` et `cell` comme **trace de
> provenance**, non comme position : le schéma ne les valide donc ni contre les étages existants ni
> contre les bornes de la carte. Le jeu d'identifiants, lui, est **commun aux deux collections** —
> c'est ce qui interdit qu'un pion soit à la fois posé et rangé.
