# TRANCHE L-09 — marqueurs d'état

> Neuvième et dernière tranche **écrite** du Lot 2 du CdC §11. Découpage : `PLAN-LOT2.md` §4.
> Ne dépend d'aucune autre tranche : ni du fog, ni des murs, ni des gabarits.
>
> Elle adresse le **critère 4** — « les marqueurs d'un pion sont lisibles sur les trois
> écrans ». La tranche ne pouvait pas le cocher à la livraison du code : « lisible sur les
> trois écrans » se constate sur les trois écrans. **Clôture du 07/08/2026 :** cette lisibilité
> est confirmée par le mainteneur et le critère 4 est validé.
>
> Spécification de référence : CdC §5.2 (`markers`) et §12 Q7, **tranchée le 04/08/2026**. Le
> vocabulaire est clos : quatorze valeurs, listées dans
> `assets/icons/status/SOURCES.md`, qui fait autorité.

---

## 1. Ce qui a été mesuré avant d'écrire ce brief

Huit briefs sur huit ont été corrigés par une mesure faite **avant** la première ligne de
code. Celle-ci en corrige trois, dont **un défaut du code déjà livré**.

### 1.1 Un seuil exprimé en zoom serait faux, et « carte entière » vaut toujours 33 px

`_drawToken` travaille en espace **carte** — `grid.mapFromCellPoint()` — et
`camera.applyToContext` applique `ctx.scale(zoom, zoom)` (`camera.js:93`). Une grandeur
écrite dans cette couche est donc multipliée par le zoom avant d'atteindre l'œil.

Le zoom n'est pas pour autant un réglage libre : il est contraint par le besoin de voir la
carte. Mesuré sur le profil réel de la Tab S9 FE (48 × 45 cases), pour une largeur logique de
1600 px, avec les six `pxPerCell` réellement commités dans `maps/` :

| `pxPerCell` | largeur carte | zoom « carte entière » | pion d'une case à l'écran |
|---|---|---|---|
| 140 | 6720 px | 0,24× | **33,3 px** |
| 115,4 | 5538 px | 0,29× | **33,3 px** |
| 85,3 | 4096 px | 0,39× | **33,3 px** |
| 64 | 3072 px | 0,52× | **33,3 px** |
| 57,7 | 2769 px | 0,58× | **33,3 px** |
| 42,7 | 2048 px | 0,78× | **33,3 px** |

**La dernière colonne est constante, et ce n'est pas une coïncidence** : le produit
`pxPerCell × zoom` ne dépend que du nombre de cases affichées, jamais de la résolution de
l'image. Deux conséquences, et elles commandent toute la tranche :

1. **Le seuil s'exprime en pixels écran, une seule valeur, valable pour toutes les cartes.**
   Un seuil en zoom aurait exigé une valeur par carte, et se serait faussé au prochain
   rééchantillonnage.
2. **Un pion d'une case ne fait que 33 px quand on voit la carte entière.** C'est l'état
   normal de la vue joueurs sur la tablette, pas un cas limite. Une icône n'y tient pas :
   le palier dégradé n'est donc pas une précaution, c'est le mode le plus fréquent.

Et le seuil ne peut pas non plus s'écrire en zoom parce que `sizeCells` existe :

| | bascule vers les icônes |
|---|---|
| pion d'une case, `pxPerCell` 140 | zoom **0,38×** |
| pion de trois cases, `pxPerCell` 140 | zoom **0,13×** |

Le même seuil en zoom ferait basculer l'ogre et le gobelin au même instant, alors que l'ogre
offre neuf fois la surface. **Le seuil porte sur le diamètre du pion à l'écran**, calculé
pion par pion.

### 1.2 Les garde-fous actuels sont écrits dans le mauvais espace — défaut déjà livré

`tokens.js:332` borne le rayon d'un marqueur par `Math.max(3, Math.min(6, width * 0.05))`, et
`tokens.js:312` le badge d'élévation par `Math.max(8, Math.min(14, width * 0.12))`. Ces bornes
sont en pixels **carte**. Rendues à l'écran, pour un pion d'une case en `pxPerCell` 140 :

| zoom | pion à l'écran | rayon du marqueur | rayon de l'élévation |
|---|---|---|---|
| 0,10× | 14 px | **0,6 px** | 1,4 px |
| 0,24× (carte entière) | 33 px | 1,4 px | **3,4 px** |
| 1,00× | 140 px | 6,0 px | 14,0 px |
| 5,00× | 700 px | **30,0 px** | 70,0 px |

**Rapport entre les deux extrêmes : cinquante.** Un garde-fou « jamais moins de 3 px, jamais
plus de 6 » énonce une intention d'écran ; écrit en espace carte, il ne borne rien. À la vue
« carte entière » — la vue normale — le badge d'élévation fait 3,4 px de rayon **avec un
texte dedans** : `+2` y est illisible. Ce n'est pas une régression de cette tranche, c'est un
défaut du chantier K que la mesure met au jour.

**Décision, et c'est une extension délibérée du périmètre : le badge d'élévation adopte la
même géométrie que les marqueurs.** Sans cela le même pion porterait deux règles de taille
contradictoires, et la deuxième serait fausse. Le coût est d'une division ; le laisser en
place, c'est garantir la divergence.

### 1.2bis Les valeurs du badge d'élévation, calculées — et un seuil bas qui manquait

> **Correction du 05/08/2026, et l'erreur est de ce brief.** Une première rédaction de ces
> attentes annonçait « `badgeRadiusScreen` vaut 14 » à tous les zooms, **sans l'avoir calculé**.
> C'est faux, et le coût a été réel : l'implémentation a été écrite pour satisfaire ce nombre,
> ce qui l'a forcée à retirer le zoom de la formule — `clamp(8, 14, 0,12 × largeurCarte)` au
> lieu de `clamp(8, 14, 0,12 × D)`. Un critère d'acceptation ne se réécrit jamais pour coller
> au code ; mais l'inverse est aussi vrai, et c'est celui-ci qui s'est produit.

La règle est `rayonÉcran = clamp(8, 14, 0,12 × D)`, où `D = largeurCarte × zoom`. Calculé :

| `largeurCarte` | zoom | `D` | rayon écran | diamètre du badge, en % du pion |
|---|---|---|---|---|
| 140 | 0,10× | 14,0 px | 8,000 px | **114 %** — plus gros que le pion |
| 140 | 0,24× | 33,6 px | 8,000 px | 48 % |
| 140 | 0,50× | 70,0 px | 8,400 px | 24 % |
| 140 | 1,00× | 140,0 px | 14,000 px | 20 % |
| 420 | 0,24× | 100,8 px | 12,096 px | 24 % |
| 420 | 1,00× | 420,0 px | 14,000 px | 7 % |

**Le plafond de 14 ne mord qu'à partir de `zoom ≥ 0,833`** pour un pion d'une case — d'où
l'erreur : à la vue « carte entière » c'est le **plancher** qui joue, pas le plafond.

Et la première ligne du tableau ouvre un trou que ce brief n'avait pas vu : un badge qui porte
un **nombre** a une taille minimale absolue de lisibilité, environ 8 px de rayon pour une
police de 9. En dessous d'un pion de deux fois ce diamètre, le badge et le pion ne peuvent plus
coexister. **Le badge d'élévation ne se dessine donc pas quand `D < 40 px`** — seuil choisi,
non dérivé : 40 px laisse le pion lisible sous un badge de 16. Cela lui donne la dégradation
que les marqueurs ont déjà, et c'est cohérent : à cette échelle les marqueurs sont eux aussi
réduits à des points de catégorie ou à un point unique. Le MJ qui a besoin de l'altitude zoome.

### 1.3 Le nombre de badges qui tiennent est invariant au zoom — donc c'est un choix

Si le badge est proportionnel au pion, le nombre qui tient sur sa largeur ne dépend plus du
zoom du tout :

| diamètre du badge | nombre qui tient (espacement 1,1) |
|---|---|
| 34 % du pion | 2 |
| 30 % | 3 |
| **26 %** | **3** |
| 22 % | 4 |
| 18 % | 5 |

**C'est donc un plafond de conception, pas une conséquence du zoom.** Il faut le choisir. Le
choix retenu est **26 % et trois badges** : descendre à 22 % pour en gagner un quatrième
repousse l'apparition des icônes de 54 à 64 px de diamètre de pion, c'est-à-dire retarde le
palier lisible pour afficher davantage d'illisible.

---

## 2. Les trois paliers

Un seul critère, le **diamètre du pion à l'écran** `D = sizeCells × pxPerCell × zoom`, calculé
pour chaque pion.

| Palier | Condition | Emplacements | Diamètre d'un badge |
|---|---|---|---|
| **Icônes** | `D × 0,26 ≥ 14 px`, soit `D ≥ 54 px` | **3, jamais 4** (§3) | `D × 0,26` |
| **Points de catégorie** | `D ≥ 20 px` | **4**, un par catégorie présente, dédoublonnés | `D × 0,22` |
| **Point unique** | `D < 20 px` | 1 | `D × 0,22`, plancher 3 px |

**Les deux ratios sont différents, et ce n'est pas une négligence.** Une rangée de `n`
emplacements de ratio `r` espacés de 1,1 occupe `r × (1,1n − 0,1)` fois le diamètre. Calculé :

| | 3 emplacements | 4 emplacements |
|---|---|---|
| ratio 0,26 | 0,832 D — tient | **1,118 D — déborde** |
| ratio 0,22 | 0,704 D — tient | 0,946 D — tient |

Le palier des points a besoin de **quatre** emplacements, puisqu'il y a quatre catégories : il
lui faut donc 0,22. Le palier des icônes n'en a besoin que de trois et peut se payer 0,26,
c'est-à-dire une icône plus grande — ce qui est exactement ce qu'on veut là où l'on dessine un
glyphe et non une pastille de couleur. Au bas de son palier, à `D = 20 px`, un point fait
4,4 px et les quatre occupent 18,9 px.

Vérifié sur la plage réelle, `pxPerCell` 140 :

| zoom | pion 1 case | pion 3 cases | palier 1 case | palier 3 cases |
|---|---|---|---|---|
| 0,10× | 14 px | 42 px | point unique | points de catégorie |
| 0,24× | 34 px | 101 px | points de catégorie | icônes |
| 0,40× | 56 px | 168 px | icônes | icônes |
| 1,00× | 140 px | 420 px | icônes | icônes |

**Le palier intermédiaire porte de l'information, et c'est son intérêt.** Quatre points de
catégorie dédoublonnés disent « il est blessé *et* entravé » sans prétendre dire lequel — un
pion empoisonné, en flammes et hémorragique n'affiche qu'un seul point rouge, parce que la
place disponible ne permet pas d'en dire plus honnêtement. Les couleurs sont celles déjà
arrêtées par `archive/PROMPTS-ICONES-ETATS.md` :

| Catégorie | Couleur | États |
|---|---|---|
| `damage` | `#ef4444` rouge | `ablaze`, `bleeding`, `poisoned` |
| `control` | `#facc15` jaune | `prone`, `entangled`, `stunned`, `surprised` |
| `senses` | `#64748b` bleu-gris | `blinded`, `deafened`, `unconscious` |
| `mind` | `#a855f7` violet | `broken`, `fear`, `terror`, `frenzy` |

**Les deux premières valeurs ne sont pas libres, et le jaune n'est pas le choix évident.**

`#ef4444` est **déjà** l'indicateur d'état des portails (`portals.js:53`) et la couleur par
défaut d'un gabarit (`templateTools.js:35`). La collision est assumée : rouge = dégâts vaut
plus qu'une unicité de teinte, et un portail est un trait fin sur une frontière de case quand
un badge est un disque plein posé sur un pion — l'œil ne les confond pas.

`control` en revanche **ne prend pas l'orange**, qui serait le choix spontané : `#f97316` est
la couleur des **murs** (`walls.js:38`). Un point orange sur un pion et un mur orange se
scannent ensemble sur l'écran de cast. Le jaune `#facc15` est retenu parce qu'il est **déjà la
couleur des points de marqueurs aujourd'hui** (`tokens.js:334`) : c'est une continuité pour
l'œil du mainteneur, pas une couleur de plus.

> Arbitrage du mainteneur, 04/08/2026. Ne pas « harmoniser » `control` vers l'orange plus
> tard : ce serait revenir à la collision qu'on vient d'éviter.

### 2.1 La règle qui rend tout cela vrai

> **Toute grandeur de badge s'écrit en pixels écran, puis se divise par le zoom.**

`sizeMap = sizeScreen / zoom`. Rien d'autre ne doit être écrit en dur dans cette couche.
C'est la règle qui manque au code actuel (§1.2), et la seule à retenir de ce brief si l'on
n'en retient qu'une.

La couche ignore aujourd'hui le zoom : `RenderOptions` de `tokens.js` ne le porte pas. Il faut
donc l'y ajouter et le fournir depuis les **deux** points d'entrée qui rendent cette couche :
`gm.js` et `player.js`.

> **Correction du 04/08 au soir : `diag.js` n'est PAS concerné**, contrairement à ce que ce
> brief affirmait d'abord. Il applique bien `camera.applyToContext` (`diag.js:172`), ce qui
> rendait la déduction tentante, mais il **n'utilise pas la couche `tokens.js`** : il trace ses
> propres disques au contexte (`diag.js:192-200`) pour mesurer un profil de charge. Y chercher
> un appel à `tokensLayer.render()` serait chercher ce qui n'existe pas.

⚠ **`zoom` n'est pas `resolution`.** `gm.js:421` applique `ctx.scale(stage.resolution, …)`
*avant* la caméra, avec `RENDER_RESOLUTION_CAP = 1,5`. La résolution ne change pas la taille
perçue, elle ajoute des pixels physiques : elle n'entre donc **pas** dans le calcul du palier,
mais **elle entre dans la clé du cache de rastérisation** (§4), faute de quoi les icônes
seraient floues sur un écran dense.

---

## 3. Trois emplacements, et l'ordre qui décide qui tombe

> **Correction du 05/08/2026.** Ce brief a d'abord écrit « jusqu'à trois icônes, **puis** un
> pastillon `+N` ». C'est arithmétiquement impossible : cela fait **quatre** emplacements, et
> quatre emplacements à 0,26 occupent 1,118 fois le diamètre du pion (§2). Le plan
> d'implémentation avait fidèlement repris la contradiction — `BADGE_MAX_ICONS = 3` **plus** un
> `overflowCount` à dessiner.

**La rangée compte trois emplacements, jamais quatre, et le compte occupe le troisième.**

| Marqueurs portés | Ce qui s'affiche |
|---|---|
| 1 à 3 | 1 à 3 icônes |
| 4 et plus | **2 icônes + `+N`**, où `N` = nombre de marqueurs non montrés |

Un pion portant cinq marqueurs affiche donc deux icônes et `+3`. C'est moins d'information
qu'espéré, et c'est le prix d'une icône lisible : élargir la rangée à quatre emplacements
imposerait de retomber à 0,22, donc des glyphes de 11,9 px au bas du palier au lieu de 14 —
sous le seuil de lisibilité qui définit ce palier. La liste complète se lit dans le panneau MJ
(§5.5), qui est là pour ça.

Reste à dire **lesquelles** tombent, et la réponse ne peut pas être « les premières du
document » : cette liste est alphabétique, et tronquer alphabétiquement masquerait
`unconscious` derrière `assourdi`. Absurde à la table.

**Les badges se dessinent toujours dans un ordre canonique, jamais dans l'ordre d'insertion**
— sinon la rangée se réorganise sous l'œil du MJ à chaque ajout. Cet ordre canonique est aussi
l'ordre de troncature. Proposition, du plus décisif au moins décisif :

```
unconscious, prone, stunned, entangled, terror, fear, blinded,
deafened, broken, frenzy, ablaze, bleeding, poisoned, surprised
```

Le critère : **ce qui change ce qu'un personnage peut faire ce tour-ci passe devant ce qui
lui coûte des points de vie.** `surprised` ferme la liste parce qu'il dure un round et que
tout le monde à la table le sait déjà.

> ⛔ **Point de contrôle.** Cet ordre est un arbitrage de jeu, donc il appartient au
> mainteneur, pas à moi. Il est écrit ici pour ne pas bloquer l'implémentation — c'est une
> constante, le changer est une ligne — mais **il doit être confirmé ou corrigé après la
> première séance qui verra cinq marqueurs sur un pion**. Ne pas le figer dans un test
> d'acceptation autrement que par sa forme.

---

## 4. Rastérisation et cache

Un SVG passé à `drawImage` est rasterisé par le navigateur à chaque appel. Quatorze états ×
plusieurs pions × soixante images par seconde n'est pas un budget à dépenser pour un dessin
qui ne change jamais.

- **Un `HTMLImageElement` par icône**, chargé une fois depuis `assets/icons/status/<id>.svg`,
  suivant le motif de `preload()` déjà en place pour les images de pions.
- **Un canvas hors écran par (id, taille)**, rempli une fois puis réutilisé. La taille est
  celle du **pixel physique** : `round(badgeScreenPx × resolution / 2) × 2`, arrondie au pas
  de 2 px pour ne pas rastériser à chaque cran de pinch.
- **Mesuré** : sur toute la plage de zoom et pour `sizeCells` de 1 à 3, dix tailles distinctes
  apparaissent en deçà de 64 px — 14, 16, 18, 22, 28, 30, 32, 36, 44, 54. Soit 140 entrées au
  pire théorique, alors que l'usage réel n'expose que trois à cinq états simultanés.
  **Plafond LRU à 128**, du même ordre que `TOKEN_IMAGE_CACHE_LIMIT` qui vaut 64.
- **La recoloration est une substitution de chaîne unique.** Les quatorze fichiers ont été
  normalisés pour ne porter qu'un seul `fill`, vérifié fichier par fichier avant écriture
  (`SOURCES.md`). Pas de parsing XML, pas de filtre canvas.

**Une icône qui ne charge pas se dégrade en point de catégorie, et se journalise une fois par
identifiant.** `CONVENTIONS.md` §6 impose d'échouer bruyamment, mais lever dans la boucle de
rendu tuerait une image sur soixante et rendrait la table injouable ; c'est le motif déjà
retenu pour les images de pions en erreur. Ne pas avaler l'erreur en silence pour autant : un
fichier manquant est un bug de déploiement, pas un cas limite.

---

## 5. Ce qu'il faut écrire

### 5.1 Amendement du manifeste

Un fichier nouveau, `js/render/statusBadges.js`, à ajouter à `ARCHITECTURE.md` §1.

**Pourquoi pas dans `tokens.js`**, que le manifeste crédite déjà des « badges
élévation/marqueurs » : parce que le choix du palier, la mise en page de la rangée et la
troncature sont de l'**arithmétique pure**, donc vérifiables sous `node:test` sans navigateur,
tandis que `tokens.js` ne l'est pas. Y enfermer ces fonctions rendrait la seule partie
testable de la tranche non testable. C'est le raisonnement déjà tenu pour
`import/tokenCatalog.js` au chantier I, et il est ici plus fort : la géométrie est
précisément ce qu'un test doit fixer, puisque c'est ce que la mesure du §1.2 a trouvé faux.

Le module ne touche pas au DOM au chargement — le canvas hors écran se crée à la demande,
pas au niveau du module, **ni dans le constructeur du cache** — sans quoi il redeviendrait
inimportable depuis Node et la justification ci-dessus tomberait. Le test `node:test` ne doit
pas instancier le cache. Règles du §2 respectées : `render/*` peut importer `core/*`.

**La fonction de dessin prend un objet d'options, pas une liste de paramètres positionnels.**
Une signature `(ctx, token, position, widthMap, heightMap, zoom, resolution)` aligne quatre
nombres nus, dont la paire `zoom` / `resolution` que toute cette tranche existe pour ne pas
confondre (§2.1). C'est exactement le danger que `CONVENTIONS.md` §1 traite pour les
coordonnées : deux nombres de même type et de sens différents doivent être nommés au point
d'appel.

### 5.2 Les constantes

Dans `js/core/constants.js`, source unique partagée par le schéma, le rendu et l'interface :
`STATUS_MARKER_IDS` (les quatorze, dans l'ordre canonique du §3),
`STATUS_MARKER_CATEGORY`, `STATUS_MARKER_LABEL_FR`, puis `BADGE_DIAMETER_RATIO = 0.26`,
**`BADGE_DOT_DIAMETER_RATIO = 0.22`**, `BADGE_ICON_MIN_PX = 14`, `BADGE_DOT_MIN_TOKEN_PX = 20`,
**`BADGE_DOT_MIN_PX = 3`**, `BADGE_ROW_SLOTS = 3`, `BADGE_RASTER_STEP_PX = 2`,
`STATUS_ICON_CACHE_LIMIT = 128`.

> **`BADGE_ROW_SLOTS = 3` remplace `BADGE_MAX_ICONS = 3`**, et le renommage porte la
> correction du §3 : trois **emplacements**, dont le dernier devient le compte en cas de
> débordement. Nommer la constante « max icônes » invitait précisément à dessiner un quatrième
> badge à côté des trois.

Trois tables et non une : la catégorie sert au rendu, le libellé à l'interface MJ, et l'ordre
au rendu comme à la troncature. Les réunir en un objet unique obligerait le schéma à importer
des libellés d'interface.

### 5.2bis `markers` devient une union typée — arbitrage du 04/08/2026

`types.js:142` déclare `@property {string[]} markers`. Le vocabulaire étant clos, le type doit
l'être aussi : une faute de frappe se fait attraper par `typecheck`, à la compilation, et non
par le schéma à l'exécution.

**La liste ne s'écrit qu'une fois.** Mesuré sur la version de TypeScript du dépôt (5.9.3,
`checkJs` et `strict`), deux idiomes testés, **un seul fonctionne** :

```js
// constants.js — ✅ l'union est réelle
export const STATUS_MARKER_IDS = /** @type {const} */ ([ 'unconscious', 'prone', /* … */ ]);

// ❌ Object.freeze([...]) élargit à `string` : l'union serait vide de sens
```

```js
// types.js — dérivé, jamais recopié
/** @typedef {typeof STATUS_MARKER_IDS[number]} StatusMarker */
/** @property {StatusMarker[]} markers */
```

Vérifié par sonde, les deux comportements attendus :

| Écrit | Résultat |
|---|---|
| `/** @type {StatusMarker} */ const x = 'poisonned'` | **TS2322** — refusé |
| passer un `string[]` là où un `StatusMarker[]` est attendu | **TS2345** — refusé |

**Aucun cast n'est nécessaire, et il ne faut en écrire aucun.** La frontière JSON est déjà non
typée : `normalizeCampaign` ne fait pas passer les pions par `createToken`, un instantané
persisté arrive donc en `any` et le typage n'y prétend rien — c'est le **schéma** qui garde
cette frontière, à l'exécution, et c'est son rôle (§5.3).

La seule frontière réellement typée est le **DOM** : les cases à cocher rendent des `string`,
et la deuxième ligne du tableau ci-dessus montre qu'un `string[]` sera refusé. Il faut donc un
**garde de type**, `isStatusMarker(value)`, dans `core/schema.js` aux côtés de
`isValidHexColor` et `isTokenImageUrl`.

> **Un garde, pas un cast, et un seul pour les deux usages** : le même `isStatusMarker` sert à
> la validation du schéma (§5.3) et au filtrage des cases à cocher (§5.5). Écrire
> `/** @type {StatusMarker[]} */ (values)` dans `panel.js` ferait taire le compilateur sans
> rien vérifier — c'est un faux vert au sens de l'interdiction n°16, et ça viderait l'union de
> son intérêt à l'endroit précis où elle sert.

### 5.3 La validation

`core/schema.js:758` ne vérifie aujourd'hui que `Array.isArray(token.markers)`. Le
vocabulaire étant clos, il doit **rejeter toute valeur hors des quatorze**, et nommer la
fautive — c'est la seule chose qui empêchera un `"poisonned"` de traverser silencieusement
jusqu'au rendu, où il se manifesterait par une icône absente.

Rejeter aussi les **doublons** : `["prone","prone"]` dessinerait deux fois le même badge et
consommerait une des trois places.

### 5.4 La liste blanche du store

`store.updateToken` refuse `markers` par une liste blanche explicite, et le commentaire de
`store.js:724` en donne la raison : « tranche L-09, dont le jeu de valeurs n'est pas arrêté
(CdC Q7) ». **La raison a disparu le 04/08/2026** : ajouter `markers` à
`ALLOWED_TOKEN_PATCH_KEYS`, et retirer la ligne du commentaire — laisser une justification
périmée en place est le meilleur moyen qu'elle soit rouverte plus tard par erreur.

### 5.5 L'interface MJ

`js/ui/gm/panel.js` porte déjà l'édition du pion sélectionné et `applyTokenPatch()`, qui mute
puis publie. Le sélecteur de marqueurs y prend place : quatorze cases à cocher libellées en
français, `change` et non `input` pour la raison déjà écrite pour l'élévation, et
`applyTokenPatch({ markers: [...] })`.

**Rien côté joueurs.** L'interdiction n°2 ferme la vue joueurs, et poser un état est un
arbitrage de MJ. Les badges s'y **affichent**, ils ne s'y modifient pas.

Le panneau MJ est aussi la réponse au plafond de trois : c'est là que la liste complète se lit
quand un pion porte cinq états.

### 5.6 Les événements — aucun nouveau

`token.update` porte déjà `{ tokenId, patch }` en valeurs absolues, ce qui le rend rejouable
et idempotent. Un tableau de marqueurs **est** une valeur absolue. Il n'y a donc **ni
événement à créer, ni amendement du CdC §7** — et il ne faut pas en inventer un : la liste du
§7 est fermée (`CONVENTIONS.md` §4).

---

## 6. Ce qui n'est PAS dans cette tranche

- **Aucune règle de jeu.** Un marqueur est un affichage. `prone` ne modifie ni la vision, ni
  `speedCells`, ni l'atteignabilité, ni un gabarit. Le CdC §5.2 est explicite — « le jeu
  reste dans la tête du MJ » — et l'interdiction n°4 écarte toute mécanique chiffrée.
- **Aucune durée, aucun décompte de tours.** Ni initiative ni compteur : hors périmètre.
- **Aucun quinzième état.** La liste est close. En ajouter un, c'est rouvrir Q7.
- **Aucune icône redessinée.** Les quatorze sont posées et commitées.
- **Aucun écran « à propos ».** L'attribution CC BY 3.0 n'est due qu'à la diffusion, qui
  n'est pas prévue (`SOURCES.md`).
- **Pas de placement des badges sur le pourtour du pion.** Une rangée en bas, comme
  aujourd'hui. L'arc aurait fait tenir davantage de badges, pour un calcul de position par
  badge et par pion à chaque image, et le §1.3 montre que le plafond utile est de trois.

---

## 7. Amendements requis

| Document | Amendement |
|---|---|
| `ARCHITECTURE.md` §1 | **déjà fait** au commit `3e57ef9` — `js/render/statusBadges.js [2]` et `assets/icons/status/` sont portés. Ne pas redéclarer |
| `types.js` | `markers` passe de `string[]` à `StatusMarker[]`, union dérivée de `STATUS_MARKER_IDS` (§5.2bis) |
| `CAHIER-DES-CHARGES.md` §5.2 | **déjà fait** (`3e57ef9`) — jeu de marqueurs nommé clos, `SOURCES.md` cité, « concentré » retiré des exemples |
| `CAHIER-DES-CHARGES.md` §12 | **déjà fait** (`3e57ef9`) — Q7 barrée, tranchée le 04/08/2026 |
| `PLAN-LOT2.md` §7 | **déjà fait** (`3e57ef9`) |
| `ETAT.md` | **fait** : L-09 est livrée et le critère 4, resté ouvert à la livraison du code, est confirmé sur les trois écrans le 07/08/2026 |

> ⚠ **Quatre de ces six lignes sont déjà commitées.** Elles restent au tableau parce qu'un
> brief doit dire l'état complet de ce qu'il exige, mais les refaire produirait une entrée de
> manifeste en double et un second paragraphe Q7. C'est l'erreur qu'a faite le premier plan
> d'implémentation : il a lu ce tableau comme une liste de travaux, pas comme un état.

---

## 8. Critères d'acceptation

1. **Le badge garde la même taille à l'écran** quand le zoom change. Deux zooms, un facteur
   trois entre eux, taille mesurée en pixels écran : identique à 1 px près. **C'est le critère
   central** — c'est exactement ce que le code actuel ne fait pas (§1.2).
2. **Le palier suit le diamètre du pion, pas le zoom.** À un zoom donné, un pion de trois
   cases affiche ses icônes quand un pion d'une case en est encore aux points.
3. Un pion portant cinq marqueurs affiche **deux icônes et `+3`**, les deux étant les
   premières de l'ordre canonique — trois emplacements au total, dont le dernier porte le
   compte. Un pion en portant exactement trois affiche **trois icônes et aucun compte**.
   La rangée ne dépasse jamais 0,832 fois la largeur du pion.
4. Un pion portant `ablaze`, `bleeding` et `poisoned` au palier intermédiaire affiche **un
   seul** point rouge, pas trois.
5. Le badge d'élévation garde lui aussi sa taille à l'écran. Attentes **absolues**, écrites en
   dur dans le test et non dérivées du code (§1.2bis) : `(140, 0,24×)` → **8**,
   `(140, 1×)` → **14**, `(420, 0,24×)` → **12,096**, `(420, 1×)` → **14**. Un test qui ne
   compare que `rayonCarte × zoom` à `rayonÉcran` vérifie une identité entre deux sorties de
   la même fonction : il attrape l'absence de division, pas une valeur fausse.
   Et le badge ne se dessine pas sous `D = 40 px`.

5bis. **Le test de rendu doit distinguer l'icône de son repli.** Le repli dessine un disque de
   couleur **au même centre** que l'icône, et le fond de carte est opaque : une assertion du
   type « le pixel au centre du badge a `alpha = 255` » est donc vraie partout, y compris si
   `drawStatusBadges` ne dessine **rien du tout** — mesuré le 05/08/2026, une version qui
   retournait immédiatement passait les cinq tests e2e. Le prédicat doit porter sur la
   **couleur** : l'icône est blanche sur disque sombre, le repli est la couleur de catégorie
   (`#facc15` pour `prone`). Assertion utile : le pixel du centre **n'est pas** la couleur de
   catégorie.

5ter. **L'invalidation au chargement de l'icône doit être vérifiée par ce même test**, et c'est
   sa raison d'être : après le chargement, le badge doit passer du repli à l'icône **sans
   aucune interaction avec la page**. Sans ce prédicat, retirer l'appel à `invalidate()` ne
   fait rougir aucun test — mesuré, la mutation survit.
6. `markers: ["poisonned"]` est **refusé** par le schéma, avec la valeur fautive dans le
   message. `["prone","prone"]` également.
7. Le MJ cochant un état voit le badge apparaître sur les trois vues ; le rechargement le
   conserve.
8. La vue joueurs n'a gagné **aucun** élément d'interface.
9. `pnpm run verify` sort à 0.

   > **Correction du 04/08 au soir : `pnpm run test:manuel` n'est PAS requis par cette
   > tranche**, contrairement à ce que ce brief exigeait d'abord. Le projet `manuel` existe
   > pour les **gestes tactiles de la vue joueurs**, sortis de la porte le 04/08. Or L-09
   > n'ajoute aucun geste : le sélecteur est une case à cocher du panneau MJ, donc un clic
   > souris, que Playwright couvre entièrement. L'exiger aurait été demander une vérification
   > qui ne vérifie rien de cette tranche — et une vérification hors sujet est le début d'un
   > faux vert.
   >
   > Elle redeviendrait requise si les badges touchaient le chemin du geste de la vue joueurs,
   > ce qui n'est pas le cas : ils se dessinent, ils ne se tapent pas.

**À la livraison de la tranche, le critère 4 du CdC ne se cochait pas ici.** « Lisibles sur les
trois écrans » exigeait la tablette et l'écran de cast. La table a depuis confirmé cette
lisibilité le 07/08/2026 ; le seuil de 14 px devient une valeur validée à préserver.

---

## 9. Tests attendus

**Sous `node:test`, sans navigateur** — c'est ce qui justifie le module séparé :

- le choix du palier aux trois frontières et de part et d'autre, pour `sizeCells` 1 et 3 ;
- la troncature à trois et le `+N`, ordre canonique respecté ;
- le dédoublonnage par catégorie, dont le cas des trois `damage` ;
- la mise en page d'une rangée de 1, 2, 3 badges : aucun ne dépasse la largeur du pion ;
- l'invariance de la taille écran : `sizeMap(z) × z` constant, pour z de 0,1 à 5 ;
- le schéma : valeur inconnue, doublon, tableau vide, casse différente.

**Sous Playwright** : le rendu effectif d'une icône, la case à cocher du panneau MJ jusqu'au
badge dessiné, et la mesure de taille écran à deux zooms du critère 1.

> ⚠ Ne pas remplacer l'icône par un faux dans le test de rendu. `CONVENTIONS.md` §8-16 :
> une vérification satisfaite contre une imitation est un faux vert, et le sujet même du test
> est ici la rastérisation d'un vrai SVG.

---

## 10. Ce qu'il restera quand cette tranche sera livrée

**À la livraison, tout le lot 2 était écrit et trois critères restaient réservés au dispositif
réel. Ils sont fermés le 07/08/2026 :** le 10 sous le seuil de 300 ms, le 11 au premier geste
tactile et le 4 par jugement de lisibilité sur les trois écrans. Le lot 2 atteint 13/13.

Deux questions que seule la table tranchera, à rouvrir ce jour-là et pas avant : l'**ordre
canonique** du §3, dont la troncature dépend, et le **seuil de 14 px**, qui décide à partir de
quand une icône vaut mieux qu'un point.
