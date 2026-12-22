# CONVENTIONS & INTERDICTIONS

> **Document normatif.** Il fixe les décisions que la spécification fonctionnelle laisse
> implicites, et que l'on résout systématiquement mal si on les improvise.
>
> **Règle d'or : en cas de doute, s'arrêter et demander.** Ne jamais « choisir
> raisonnablement » sur un point traité ici.

---

## 1. Les trois espaces de coordonnées

C'est la source d'erreur numéro un du projet. Trois espaces distincts coexistent et
**ne doivent jamais être mélangés**.

| Espace | Type | Unité | Forme |
|---|---|---|---|
| **Cellule discrète** | `Cell` | index de case, **entier** | `{a, b}` |
| **Cellule continue** | `CellPoint` | unité de case, **fractionnaire** | `{cellX, cellY}` |
| **Carte** | `MapPoint` | pixel de l'image de fond | `{x, y}` |
| **Écran** | `ScreenPoint` | pixel du canvas | `{screenX, screenY}` |

**Les quatre formes ont des noms de propriétés distincts, et c'est délibéré.** Le typage
JavaScript est structurel : deux types `{x, y}` sont interchangeables même si l'un est en
pixels et l'autre en cases. Des noms différents rendent le mélange **impossible à
compiler** — c'est le même mécanisme que `{a, b}` pour la topologie de grille.

`CellPoint` est indispensable et distinct de `Cell` : la géométrie importée d'un UVTT
(murs, portails, lumières) est en unités de case mais
**fractionnaire** — un portail se pose en `{cellX: 4.5, cellY: 2}`. Ce ne sont pas des
index de case.

⚠ **Les extrémités de liaison sont des `Cell`, pas des `CellPoint`** (tranché le 22/09/2026).
Une liaison se franchit quand un pion arrive sur *sa* case : l'extrémité est cette case,
donc un index entier, comparé à la case du pion. Une extrémité fractionnaire est refusée à
la validation, avec un message — jamais arrondie en silence.

```js
/** @type {Cell} */      const cell = { a: 4, b: 7 }                  // ✅ index de case
/** @type {CellPoint} */ const wallVertex = { cellX: 4.5, cellY: 2 }  // ✅ case fractionnaire
/** @type {MapPoint} */  const p = { x: 560, y: 980 }                 // ✅ pixels carte

const q = { x: 4, y: 7 }             // ❌ espace indéterminé : interdit
const px = cell.a * 140              // ❌ conversion hors de GridAdapter
grid.cellFromPoint(wallVertex)       // ❌ ne compile pas — et c'est le but
```

**Trois conversions, trois seuls endroits autorisés :**

```
CellPoint ⇄ MapPoint      →  GridAdapter uniquement   (js/grid/*)
Cell      ⇄ MapPoint      →  GridAdapter uniquement   (js/grid/*)
MapPoint  ⇄ ScreenPoint   →  Camera uniquement        (js/render/camera.js)
```

> `CellPoint` → `MapPoint` est une simple multiplication par `pxPerCell` **plus l'offset issu
> de `map_origin`**. Oublier l'offset est le second piège UVTT. Il n'a lieu qu'à un seul
> endroit, donc il ne peut être oublié qu'une fois.

> **Amendement D-11 (02/10/2026) — la géométrie se lit toujours en carré.** Un `CellPoint` a
> **deux lectures**, et le nom de la conversion dit laquelle :
>
> | Ce qui est converti | Conversion (`js/grid/*`) | Lecture |
> |---|---|---|
> | **géométrie d'étage** — murs, portails, lumières posées | `mapFromGeometryPoint` / `geometryPointFromMap` | **toujours carrée** : `origine + cellX × pxPerCell`, `origine + cellY × pxPerCell`, quel que soit `grid.type` |
> | **position de pion** (ancre fractionnaire d'animation, emprise) | `mapFromCellPoint` / `cellPointFromMap` | celle de la grille courante (odd-r et pas √3/2 en hexagonal) |
>
> La géométrie appartient à l'**image**, pas à la grille : changer de pavage ne la déplace pas
> d'un pixel, et c'est déjà la convention UVTT (`pixels_per_grid`). L'origine de la géométrie est
> `(grid.offsetX, grid.offsetY)` dans les deux pavages, et `mapExtent()` (le cadre de l'image) en
> dépend seul. Le réseau des hexagones peut en être **décalé** par le champ optionnel
> `grid.hexShiftX` (pixels carte, 0 par défaut — l'exception est à ajouter à la liste ci-dessous) :
> le passage en hexagones depuis le panneau MJ le pose à `−pxPerCell / 4`, pour qu'aucun centre
> d'hexagone ne tombe sur une bordure de case carrée, là où passent les murs ; le retour en carré
> le remet à 0. Une carte nativement hexagonale (grille dessinée dans l'image) garde 0.
> Mesure et garantie : D-11 de `QUESTIONS-EN-ATTENTE.md`.
>
> ⚠ Les deux lectures partagent la forme `{cellX, cellY}` : le compilateur ne les distingue pas.
> Renommer les propriétés de la géométrie aurait changé le format persisté de tous les murs ; le
> garde-fou est donc le **nom de la conversion**. Passer un sommet de mur à `mapFromCellPoint`, ou
> une ancre de pion à `mapFromGeometryPoint`, est un bug — le test d'architecture le surveille.

Additionner une valeur de deux espaces différents est un bug, jamais une optimisation.
Une fonction ne renvoie jamais des coordonnées sans que son nom ou son JSDoc dise dans
quel espace.

### Ce qui circule sur le réseau et en persistance

**Uniquement des coordonnées de cellule.** Jamais de pixel dans un document de scène ni
dans un payload d'événement. Le pixel n'existe qu'au rendu.

Exceptions explicites, et rien d'autre :

- `pxPerCell` dans le document d'étage, et les dimensions du masque de fog ;
- `Template.origin`, un `MapPoint` persisté et transmis par `template.move` (amendement
  L-10 du cahier des charges) ;
- `ping.mapPos`, un `MapPoint` transmis (cahier des charges §7) ;
- `grid.hexShiftX`, le décalage en pixels carte du réseau hexagonal (amendement D-11, §1).

Conséquence assumée (tranché le 22/09/2026) : recaler la grille d'un étage laisse les pions
sur leurs cases, mais les gabarits restent sur leurs pixels et se décalent par rapport aux
cases. Un gabarit est éphémère et un recalage est rare : ce n'est pas un bug à corriger.

### `terrainCost` : `Record` persisté, `Map` en mémoire

Le document de campagne stocke `terrainCost` en `Record<cellKey, number>` — un `Map` n'est
pas sérialisable en JSON, donc inutilisable dans Firestore. À l'exécution, `cellsInRange`
attend un `Map<string, number>` pour des raisons de performance.

**La conversion a lieu dans `js/core/schema.js`, au chargement, et nulle part ailleurs.**
Ne pas propager le `Record` jusqu'au Dijkstra, ne pas persister le `Map`.

### `walls` : polylignes enrobées dans Firestore, `CellPoint[][]` partout ailleurs

**Firestore refuse un tableau qui contient directement un tableau** — `Function setDoc()
called with invalid data. Nested arrays are not supported`. Or `Level.walls` est un
`CellPoint[][]` : un mur *est* une polyligne, et une carte réelle en compte des dizaines
(131 polylignes / 262 points sur « manoir-rdc »). La forme du modèle est juste et ne change
pas.

Chaque polyligne est donc **enrobée en `{ points: CellPoint[] }` au seul franchissement de
la frontière Firestore**, dans `js/transport/FirebaseTransport.js`
(`encodeSnapshotForFirestore` / `decodeSnapshotFromFirestore`). Le modèle en mémoire, le
repli LocalStorage (JSON accepte l'imbrication) et les événements temps réel gardent la
forme native. Le décodage tolère les deux formes : aucun document existant n'exige de
migration.

`assertNoNestedArrays` vérifie le document avant l'appel réseau et **nomme le chemin
fautif** : le SDK, lui, ne nomme que le document, ce qui laisse chercher le champ dans tout
le modèle. Un nouveau champ en tableau de tableaux échoue donc avec son chemin, en ligne
comme hors ligne.

---

## 2. La cellule est un couple opaque

```js
/** @typedef {{ a: number, b: number }} Cell */
```

`a` et `b` sont **délibérément sans signification**. En grille carrée c'est (colonne,
ligne) ; en grille hexagonale ce sont les coordonnées axiales (q, r). Aucun code hors de
`js/grid/` n'a le droit de savoir laquelle.

**Interdictions absolues :**

```js
cell.col, cell.row        // ❌ n'existe pas, ne doit jamais exister
cell.x, cell.y            // ❌ confusion avec l'espace carte
cell.q, cell.r            // ❌ fuite de la topologie hexagonale
[cell.a, cell.b]          // ❌ ne pas dégrader en tableau
```

Renommer `{a, b}` en quelque chose de « plus lisible » casse la compatibilité hexagonale
de tout le projet. C'est la contrainte la plus facile à violer par bonne intention.

### Clés canoniques

Une seule implémentation de chacune, dans `js/core/cellKey.js`. Ne jamais reconstruire ces
chaînes à la main ailleurs.

```js
cellKey({a: 4, b: 7})                    // → "4,7"
parseCellKey("4,7")                      // → {a: 4, b: 7}

// Clé d'arête : indépendante du sens de parcours.
// Les deux clés de cellule sont triées lexicographiquement puis jointes par '|'.
edgeKey({a:4,b:7}, {a:5,b:7})            // → "4,7|5,7"
edgeKey({a:5,b:7}, {a:4,b:7})            // → "4,7|5,7"  (identique)
```

Le masque d'arêtes bloquées est un `Set<string>` de clés d'arête. Une arête absente du Set
est franchissable.

---

## 3. Masque de fog — structure figée

```js
FOG_MASK_PX_PER_CELL = 8                 // js/core/constants.js
```

- Dimensions : `widthCells * 8` × `heightCells * 8` pixels.
- Un masque **par étage**, jamais global.
- Un canal utile : `0` = non exploré, `255` = exploré.
- **Stockage en mémoire : un canvas hors écran, l'exploration dans le canal alpha.** Pas un
  `Uint8Array` : l'union de deux polygones devient alors un `fill()` natif, et la mesure de
  L-04 a tranché — 0,12 ms par case de chemin contre 51 ms en boucle de pixels JS.
- **Publication : PNG mono-canal**, écrit à la main depuis le canal alpha, deflate, puis
  base64 **brut** — sans préfixe `data:`, faute de quoi `assertNoTransientAssetUrls` le
  refuserait au-delà de 24 Kio. Il voyage dans les événements `fog.update` et `vision.update`,
  jamais dans le document de campagne.
- **Persistance : `localStorage`**, clé `rpg_fog_{sessionId}_{levelId}`. Le fog n'est **pas**
  dans Firestore, qui ne porte que l'instantané de campagne. Le masque exploré est cumulatif
  et persisté ; le masque de vision courante est éphémère et se recalcule au redémarrage.
- Indexation d'un tampon plat : `index = row * width + col`. **Toujours cette formule**,
  jamais l'inverse.

Le masque est en espace *pixel de masque*, pas en espace carte ni cellule. Le facteur de
conversion vaut `FOG_MASK_PX_PER_CELL / gridScale`, où `gridScale` est le nombre de pixels
carte par case. Il s'écrit ainsi et non en `pxPerCell` parce que `js/vision/*` n'a le droit
d'importer que `core/*` (`ARCHITECTURE.md` §2) : l'appelant fournit l'échelle et l'origine,
toutes deux obtenues par `grid.mapFromCellPoint()`. Cette conversion vit dans
`js/vision/fog.js` et nulle part ailleurs.

⚠ **L'origine du masque ne correspond pas forcément au point (0, 0) de la carte** : un étage
peut porter un décalage. Prendre `grid.maskRect()` (son `x`, `y`), ne jamais la supposer nulle.

> **Amendement D-11 (02/10/2026, validé par le mainteneur).** L'origine du masque était
> `grid.mapFromCellPoint({ cellX: 0, cellY: 0 })`. En hexagonal décalé (`grid.hexShiftX`), ce point
> suit le réseau, et le masque laissait au bord droit de l'image une bande d'un quart de case
> toujours voilée. Le masque se cale désormais sur le **cadre de l'image** : `maskRect()` part de
> `(offsetX, offsetY)`, et c'est le réseau qui est décalé par rapport à lui, de
> `grid.maskLatticeShift()` colonnes, que reçoit `isCellVisibleInMask`. **La structure figée
> ci-dessus ne change pas** — mêmes dimensions, même PNG, même format réseau et persisté. En carré
> et en hexagonal non décalé, les deux origines coïncident.

---

## 4. Événements réseau

Forme unique, sans exception :

```js
/** @typedef {{ type: string, payload: object, at: number, by: 'gm'|'players' }} Event */
```

- `type` : chaîne en `domaine.action`, en anglais — `token.move`, `portal.toggle`,
  `fog.update`. La liste exhaustive est dans le cahier des charges §7 ; **ne pas en
  inventer** sans demander.
- `payload` : objet plat. Pas d'événement imbriqué, pas de tableau d'événements.
- **Ne jamais transmettre ce que le destinataire peut recalculer.** On envoie
  `{from, to, path}`, pas la liste des cases révélées.
- **Ne jamais transmettre d'image**, ni en base64, ni en tuile, ni en dataURL. Uniquement
  des URLs relatives au dépôt. **Une exception, une seule** : `token.imageUrl` accepte une
  image embarquée en `data:` sous 24 KiB (`TOKEN_IMAGE_MAX_BYTES`), plafonnée à 512 KiB
  cumulés par campagne (`TOKEN_IMAGE_TOTAL_MAX_BYTES`). Amendée le 30 juillet 2026 — voir
  `ETAT.md` § « Persistance et assets » pour le raisonnement. Ne pas étendre cette
  exception à un fond d'étage : le rapport de taille est de mille pour un.
- Tout événement doit être **idempotent** : le rejouer deux fois donne le même état.

**Le trio du pion porte un nommage mixte, et c'est voulu.** Le CdC §7 annonce
`token.create` / `update` / `delete` ; le code publie **`token.add`**, `token.update` et
`token.delete`. La divergence est limitée à la création : elle est antérieure (chantier I,
fait n°5) et renommer un type d'événement déjà émis casserait la relecture d'une session en
cours. `token.update` et `token.delete`, écrits le 30 juillet 2026, ont donc pris les noms
canoniques du CdC. **Ne pas « harmoniser » dans un sens ou dans l'autre** : aligner
`update`/`delete` sur `add` inventerait deux noms absents du CdC, et renommer `add` en
`create` casserait le rejeu.

`token.update` porte `{ tokenId, patch }`, où `patch` contient des **valeurs absolues** et
non des deltas — c'est ce qui le rend rejouable. Les champs acceptables sont décidés par la
seule liste blanche de `store.updateToken` ; ne pas la recopier dans la couche réseau, les
deux dériveraient.

---

## 5. État & mutation

- Une seule source de vérité en mémoire : le store (`js/state/store.js`).
- Aucun module de rendu ne mute l'état. Le rendu **lit**, il ne décide pas.
- Toute mutation passe par une fonction nommée du store, jamais par affectation directe
  depuis l'extérieur.
- Le store émet un signal de changement ; le rendu s'y abonne et demande une frame.
- Le chemin d'une image lit uniquement `getRenderSnapshot()` : il partage une version gelée du
  store, sans clone complet. Les accesseurs de compatibilité qui renvoient une copie restent hors de
  la boucle de rendu.

---

## 6. Erreurs

**Échouer bruyamment.** Un `catch` qui avale une erreur et continue est interdit.

- Import d'un fichier invalide → message explicite dans l'interface MJ, avec le champ
  fautif. Jamais un état à moitié chargé.
- Donnée réseau inattendue → journaliser et ignorer l'événement, sans corrompre le store.
- Invariant violé (coordonnées non entières pour un pion, arête inconnue, `levelId`
  inexistant) → lever. Ce sont des bugs, pas des cas limites.

```js
try { parse(file) } catch (e) { /* on continue */ }   // ❌ interdit
```

---

## 7. Nommage

Convention reprise de `shadowrunbank`, à respecter strictement.

- **Identifiants en anglais**, `camelCase` pour les fonctions et variables, `PascalCase`
  pour les classes et les `@typedef`, `SCREAMING_SNAKE` pour les constantes.
- **Commentaires en français.**
- Un fichier = une responsabilité, nommé d'après elle.
- Pas d'abréviation inventée. `blockedEdges`, pas `blkEdg`.

---

## 8. INTERDICTIONS

Liste courte et absolue. Chacune correspond à une décision déjà arbitrée, dont la
violation constitue une **régression fonctionnelle** même si le code fonctionne.

### Vue joueurs

1. **Ne jamais ajouter de drag & drop de pion sur la vue joueurs.** Le drag tactile a été
   testé puis abandonné au profit du déplacement tap-tap. Le drag à un doigt est réservé au
   **pan de la carte**. C'est la violation la plus probable, parce que le drag paraît être
   le geste « naturel » d'un VTT. Il ne l'est pas ici.

   Amendement du 04/10/2026 : le déplacement par taps prépare plusieurs étapes avant validation
   par un second tap sur l’arrivée. Un clic sur le fond hors zone annule la préparation ; le
   suivant désélectionne. Sans sélection active, le double tap émet un ping. Le chemin et le
   nombre restant sont dessinés sur la carte, sans bouton ni panneau joueur supplémentaire.
   **Amendement du 22/11/2026** (demande du mainteneur, `TJ-1`) : retaper la case du pion
   sélectionné ne franchit plus de liaison côté joueurs ; le franchissement passe exclusivement
   par le bouton de liaison ci-dessous (la vue MJ conserve son re-tap).

   Lorsqu’un pion est sélectionné, un tap de déplacement désigne la **case** calculée par
   `GridAdapter.cellFromPoint`. La marge tactile et le rectangle visuel d’un pion voisin ne
   doivent pas détourner un tap sur une case vide vers sa sélection. Une case réellement
   occupée conserve son arbitrage de cible ; son appartenance se calcule avec
   `GridAdapter.cellsOccupied`, y compris la rosette des grands pions hexagonaux. La marge
   de sélection sans pion actif et le glisser libre MJ restent distincts de cette règle.
2. **Ne jamais ajouter d'élément d'interface à la vue joueurs** : ni barre d'outils, ni
   menu, ni bouton, ni panneau, ni tchat. Seuls la carte, la grille, l'indicateur d'état des portes,
   les pions, le fog, le sélecteur d'étage et les gabarits s'affichent.

   > **Dérogations à la vue sans interface** :
   > - **Overlay de version au chargement** — 4 s puis disparition totale,
   >   `pointer-events: none`, rappelable par tap à trois doigts. Rien de persistant, rien
   >   de tapable.
   > - **Bandeau de désynchronisation de version** — persistant *tant que l'écart existe*,
   >   car c'est un état cassé et non de l'habillage. Il porte **un bouton « Mettre à
   >   jour »** (amendé le 30 juillet 2026, à la demande du mainteneur). Raison : le bandeau
   >   annonçait un écart que le geste évident — recharger la page — ne corrigeait pas, GitHub Pages servant
   >   tout avec un `Cache-Control: max-age` que Safari iOS honore sans revalider. Un
   >   diagnostic sans remède n'est pas une information, c'est une impasse. Le bouton
   >   n'existe **que** pendant l'écart et disparaît avec lui ; l'overlay lui-même reste en
   >   `pointer-events: none`.
   > - **Bouton de plein écran** — 44 × 44 px en haut à droite, opacité 0,4, permanent
   >   (ajouté le 30 juillet 2026, à la demande du mainteneur). Raison : le plein écran
   >   n'était tenté qu'au tout premier geste ; un refus du navigateur, ou une sortie par le
   >   geste système de la tablette, laissait la carte en fenêtré sans retour possible hors
   >   rechargement. Il ne s'affiche pas si le navigateur n'expose pas l'API plein écran —
   >   un bouton inopérant serait pire que son absence.
   > - **Fenêtre de connexion Google** (ajoutée à T-14) — l'accès anonyme est fermé par les
   >   règles de sécurité, la tablette doit donc prouver une identité. Geste **unique** : la
   >   session est persistée, et plus rien n'apparaît aux rechargements suivants. Elle ne
   >   s'affiche que si aucune session valide n'existe, et rien d'autre ne doit l'accompagner —
   >   ni message d'accueil, ni bouton de déconnexion, ni indicateur de compte.
   > - **Bande de sélection** (chantier C-9, demandée par le mainteneur le 01/10/2026) — verticale,
   >   sur le bord droit, elle n'existe **que tant qu'un pion est sélectionné** et disparaît avec la
   >   sélection. Elle porte le bouton monter / descendre de cheval, puis les badges d'état du pion ;
   >   un appui sur un badge affiche son nom quelques secondes. Son contenu est **fixé ici** :
   >   un bouton de plus s'y ajoute sur décision du mainteneur, comme toute dérogation. Détail au
   >   CdC §5.3bis.
   >   **Amendement du 21/11/2026** (demande du mainteneur après un combat réel) : la bande porte
   >   en tête l'**encart du pion** — portrait, nom, vitalité. Toucher sans sélection un pion que
   >   la tablette ne déplace pas (PNJ, ennemi, PJ bridé) **et que la table voit** l'ouvre en
   >   **consultation** : encart et badges, **aucun bouton**, rien de publié ; tout autre tap la
   >   referme. La vitalité d'un PNJ est son état à trois crans, jamais ses PV. Pendant une
   >   sélection, un appui maintenu sur un adversaire visible affiche aussi la distance depuis
   >   le PJ. Le relâchement rend l'encart au PJ et conserve le trajet.
   >   **Amendement du 24/11/2026** (décision du mainteneur) : le portrait, carré, est tapable
   >   quand le pion a une image — il ouvre un **aperçu en grand** à gauche de la bande, overlay
   >   transitoire refermé au toucher, au changement de pion ou avec la bande ; rien de publié.
   >   Détail au CdC §5.3bis.
   > - **Recul d’une étape** (21/11/2026) — une commande jouxte l’étape précédente, seulement
   >   pendant la préparation locale. Les cases restent des cibles de déplacement.
   > - **Aide de jeu** (21/11/2026, validée par le MJ) — bouton permanent de 44 × 44 px près du
   >   plein écran. Son guide et sa carte fictive s’ouvrent sur demande. Revenir à la partie
   >   rend le cadrage et la préparation encore valide.
   > - **Bouton de porte** (22/11/2026, demande du mainteneur, `TJ-2` à `TJ-5`) — carré de
   >   44 px écran (« Ouvrir » / « Fermer »), dessiné sur le Canvas au-dessus du brouillard sur la
   >   case opposée au PJ adjacent à une porte non verrouillée (fusionné et déporté si deux PJ
   >   encadrent la porte ; grisé et sans effet hors tour ; absent **dès qu'un pion est
   >   sélectionné** — donc pendant toute préparation — et pendant une animation de déplacement,
   >   parce qu'il occupe une case souvent atteignable et volerait le tap de destination,
   >   `TJ-8`). Raison : toucher le segment fin d'une porte collée à un PJ
   >   échouait ou sélectionnait le pion à la place ; le toucher direct de porte est retiré côté
   >   joueurs.
   > - **Bouton de liaison** (22/11/2026, demande du mainteneur, `TJ-1`) — bouton dessiné sur le
   >   Canvas au-dessus du brouillard, au-dessus de tout PJ manipulable à pied posé sur une
   >   extrémité franchissable par les joueurs (absent dès qu'un pion est sélectionné, pendant une
   >   animation de déplacement, et si le pion est monté — `TJ-8`). Raison : rendre le franchissement d'étage
   >   explicite et distinct de la sélection, en remplaçant le re-tap de la case du pion.
   > - **Bouton d'annulation du mouvement du tour** (22/11/2026, demande du mainteneur, `TJ-7`) —
   >   bouton de 44 × 44 px en haut à droite (`top: 12px`, `right: 116px`, à gauche de l'aide et du
   >   plein écran), présent dans le DOM **uniquement** lorsque le tour actif désigne un PJ
   >   manipulable de la tablette ayant parcouru au moins une case (`spentCells > 0`), et qui
   >   disparaît dès l'annulation. Raison : permettre de reprendre un mouvement interrompu (par
   >   exemple pour ouvrir une porte) ou de revenir à la case de départ du tour sans mobiliser le
   >   MJ.
   >
   > Toute autre exception se demande. Elle ne se décide pas.
3. **Ne jamais afficher un pion dans une zone explorée mais hors vision courante.** Cela
   permettrait de suivre les PNJ à travers les murs.

### Fonctionnalités hors périmètre

4. Ni fiches de personnage, ni jets de dés, ni tchat, ni initiative, ni barre de points de
   vie **sur un PNJ** (Chantier Q : anneau proportionnel réservé aux PJ, état de santé à 3 crans manuels pour PNJ, sans dérivation de `health` depuis `hp`), ni snapshot/restauration de positions. Tous **explicitement écartés**.

### Abstractions

5. **Aucune arithmétique `pxPerCell` hors de `js/grid/`.** Vérifié par test automatisé.
6. **Ne jamais supposer 4 ou 8 voisins.** Toujours `grid.neighbors(cell)`.
7. **Ne jamais coder une distance en dur** (Chebyshev, octile, euclidienne). Toujours
   `grid.distance(a, b)`.
8. **Ne jamais accéder à Firebase hors de `js/transport/FirebaseTransport.js`.** Le reste
   du code ne connaît que l'interface `Transport`.

### Réseau

9. **Ne rien publier pendant un drag MJ avant le `pointerup`.** Seule la position
   stabilisée part sur le réseau.
10. **Ne jamais écrire de position de pion dans Firestore** pendant une séance (Realtime
    Database uniquement).
11. **Ne jamais parser un fichier UVTT sur la tablette.** L'import est une opération MJ.

### Divers

12. **Ne jamais créer un fichier absent du manifeste** de `docs/ARCHITECTURE.md`. Le
    manifeste est fermé : proposer l'ajout, ne pas le décider.
13. **Ne jamais ajouter de dépendance** absente de `docs/STACK.md`.
14. **Ne jamais cocher un critère de performance.** 30 fps, arrêt de la boucle rAF sous
    cast, tenue thermique, limite de texture : ils exigent la tablette physique. Les
    signaler « à vérifier par le mainteneur », jamais « fait ».
15. **Ne jamais modifier l'identité git** du dépôt (cf. `docs/STACK.md` §7).
16. **Ne jamais désactiver une vérification pour la faire passer.** Sont interdits :
    `@ts-nocheck`, `@ts-ignore`, l'exclusion d'un fichier de `jsconfig.json`, la mise en
    commentaire d'un test, l'assouplissement d'une option de `strict`. Un type qui résiste
    signale soit un type faux, soit une déclaration manquante — dans les deux cas on
    corrige, ou on **signale et on demande**.

    **Y compris en la contournant plutôt qu'en la coupant.** Sont interdits au même titre :
    remplacer une dépendance réelle par un faux pour qu'un test passe, rediriger un paquet
    vers un fichier local dans `jsconfig.json`, ou vérifier par test unitaire un critère que
    la tâche exige en navigateur. Une vérification satisfaite contre une imitation est un
    **faux vert** : elle coûte plus cher qu'une vérification absente, parce qu'elle ferme la
    question. Si le vrai composant est indisponible dans l'environnement de test, c'est
    l'environnement qu'on change — pas le composant.
17. **Ne jamais exécuter de commande git de sa propre initiative** : ni `commit`, ni `add`, ni
    `push`, ni `stash`. Les modifications restent dans l'arbre de travail (cf. `archive/TASKS-lot1a.md`),
    où le mainteneur les relit avant qu'elles n'entrent dans l'historique. C'est la raison de la
    règle, et elle ne change pas : **l'arbre de travail est le lieu de la revue.**

    **Dérogation, ajoutée le 06/08/2026 : le mainteneur peut demander nommément un `commit` ou un
    `push`.** Dans ce cas seulement, ils sont exécutés — et sur ce qu'il a désigné, rien de plus.
    Une autorisation donnée pour un correctif ne couvre pas les fichiers d'à côté, et ne vaut pas
    pour la fois suivante. Sans demande explicite, la règle par défaut s'applique telle quelle.

    **Trois choses restent interdites même sur demande, parce qu'elles détruisent ce que la revue
    protège** : réécrire un commit déjà poussé (`--amend` après push, `push --force`), sauter les
    crochets (`--no-verify`), et mettre `main` à jour sans que la porte de vérification soit verte.
    Corriger le **message** d'un commit non encore poussé est en revanche permis — c'est la seule
    fenêtre où l'historique n'appartient encore à personne d'autre.

    **Amendement du 22/12/2026 (choix de David) : la porte complète tourne sur GitHub, plus sur le
    poste.** Chaque lot passe par une branche et une demande de fusion vers `main` ; `deploy.yml` y
    lance déjà `pnpm run verify`. On fusionne seulement quand elle est verte **et** que David l'a
    demandé : la fusion met en ligne. En local, avant de pousser la branche : `typecheck`,
    `check-deps`, `test:unit`, `test:gestes` et les specs e2e du sujet. Raison : 7 min 25 s sur
    GitHub contre plus de 14 minutes sur un poste chargé, pour exactement la même suite.
18. **Ne jamais installer les dépendances autrement qu'avec
    `corepack pnpm install --frozen-lockfile`.** Sont interdits `pnpm install` nu, `pnpm
    update`, `pnpm add`, et toute commande qui réécrit `pnpm-lock.yaml` sans que le
    mainteneur ait nommé la dépendance à faire bouger. Raison : l'attaque de la chaîne
    d'approvisionnement npm du 4 août 2026 — compte du mainteneur de `keyv`/`cacheable`
    compromis, un ver à hook `preinstall` répandu dans 434 paquets, qui vole les identifiants
    puis republie des paquets **d'autres mainteneurs**. Le dépôt y a échappé par pure
    chronologie : son `pnpm-lock.yaml` datait du 30 juillet. Le lockfile est donc la barrière,
    et le drapeau est ce qui la maintient fermée.

    **Si `--frozen-lockfile` échoue, ne pas retirer le drapeau.** L'échec signale que
    `package.json` et `pnpm-lock.yaml` divergent : dire ce qui diverge, et demander. Une
    mise à jour réellement demandée se vérifie d'abord (les versions visées ne doivent pas
    figurer parmi les paquets compromis), et le `pnpm-lock.yaml` modifié part dans le même
    commit. Complète l'interdiction #13, qui régit *quelles* dépendances existent ; celle-ci
    régit *comment* elles entrent.

---

## 9. Définition de « terminé »

Une tâche n'est terminée que si **les cinq** conditions sont réunies :

1. `pnpm run verify` ne rapporte aucune erreur, code de sortie 0, sur la demande de fusion du lot
   (GitHub, §8 n° 17).
   Cette commande enchaîne `typecheck`, `test:unit` puis `test:e2e` et s'arrête à
   la première défaillance. **Les trois doivent passer**, y compris les tests
   navigateur : un lot déclaré terminé sans avoir lancé `test:e2e` n'est pas un
   lot terminé, c'est une hypothèse.
   *Unique exception : `TS18003` (« No inputs were found ») à la tâche T-01, avant
   l'existence du premier fichier source. Partout ailleurs, une sortie non nulle = non
   terminé.*
2. Le parcours utilisateur ajouté ou modifié a été **réellement exercé** — bouton
   cliqué, page rechargée — et non seulement compilé. Un test qui monte un
   composant sans déclencher son action principale ne couvre pas cette condition.
3. La vérification d'acceptation propre à la tâche passe (cf. `docs/archive/TASKS-lot1a.md`).
4. Aucune interdiction de la §8 n'est violée.
5. Aucun fichier hors manifeste n'a été créé.

> Un critère d'acceptation ne se réécrit jamais pour coller au comportement obtenu.
> Si un test échoue, c'est le code qui est en cause jusqu'à preuve du contraire ;
> affaiblir l'assertion transforme un bug en fonctionnalité documentée.

En cas de blocage, livrer ce qui fonctionne, **dire explicitement ce qui manque et
pourquoi**, et ne pas cocher la tâche. Un rapport honnête d'échec partiel est utile ; une
tâche déclarée terminée à tort coûte une session de débogage.

### Ce qui doit obligatoirement figurer dans la ligne « Écarts »

La ligne « Écarts » n'est pas une formalité. Y déclarer **systématiquement** :

- tout fichier créé, modifié ou supprimé qui n'était pas au contrat de la tâche ;
- toute partie du contrat non implémentée, même mineure ;
- tout critère de vérification impossible à atteindre, ou atteint autrement que prévu ;
- toute dépendance ajoutée ;
- toute décision prise faute d'information dans les documents.

« Écarts : aucun » sur une tâche qui a créé un fichier hors contrat est un **rapport
inexact**, même si le code est bon. C'est ce qui rend la relecture coûteuse : le mainteneur
doit alors tout auditer au lieu de vérifier ce qui est annoncé.
