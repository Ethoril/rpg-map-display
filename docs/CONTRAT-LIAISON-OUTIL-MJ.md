# Contrat de liaison Outil MJ Warhammer ↔ RPG Map Display

Version du contrat : **3** (23/11/2026 ; version 2 du 22/11/2026, version 1 du 04/11/2026). Statut : version 1 implémentée et publiée des deux côtés (06/11/2026) ; versions 2 et 3 à publier des deux côtés le même jour.
Révision du 08/11/2026 : précisions au §10 (remise à zéro des pions posés à chaque instantané, liste d'engagements vide). Elle décrit un comportement existant, sans rien changer aux messages : la version du protocole (`MAP_LINK_VERSION` = `MJ_LINK_VERSION` = 1) ne bouge pas.
Révision du 11/11/2026 : `campaignName` retiré de `map.hello` (§2.3). Aucun côté ne l'a jamais envoyé ni lu : le texte rejoint le comportement existant, la version du protocole ne bouge pas.
Révision du 16/11/2026 : l'image d'un PJ choisie dans l'outil MJ part vers la carte comme celle d'un PNJ (`imageUrl` non nul dans `token.state`) ; sans image choisie, `imageUrl: null` et la carte garde la sienne (§6). Changement compatible : la version du protocole ne bouge pas.
Révision du 21/11/2026 : nouveau message `mj.turn { ref }`, le participant actif, que la carte cerne **sur l'écran MJ seulement** (§10). Ajout compatible : une carte qui ne le connaît pas l'ignore, un jeu qui ne fournit pas le tour ne l'envoie pas ; la version du protocole ne bouge pas.
Révision du 13/11/2026 : `imageUrl` (et `rider.imageUrl`) admet aussi un chemin relatif sous `maps/tokens/` (bibliothèque d'images de Map Display) ; nouveau champ `formImageUrl` de `token.state` (§4, §6). Ajouts compatibles, comme `color` et `deathCause` : la version du protocole ne bouge pas.
Révision du 22/11/2026 : nouveau message carte → outil `map.turnReset { ref }`, émis à chaque annulation du mouvement du tour ; l'outil MJ rend l'Action du Tour dépensée par une Course signalée et remet à zéro le déplacement du Tour (§10). **Changement de protocole** : la version passe à **2** (`MAP_LINK_VERSION` = `MJ_LINK_VERSION` = `LIAISON_CARTE.version` = 2, §2.3) ; aucun autre message ni champ ne change.
Révision du 23/11/2026 : **point d'impact** d'un sort de zone choisi d'un clic sur l'écran MJ de la carte : nouveaux messages outil → carte `mj.impactQuery { queryId, label, radiusCells, casterRef }` et `mj.impactCancel { queryId }`, carte → outil `map.impact { queryId, levelId, cell, refs }` ou `map.impact { queryId, cancelled: true }` (§10.1). **Changement de protocole** : la version passe à **3** (`LIAISON_CARTE.version` = 3, §2.3) ; aucun autre message ni champ ne change.
Révision du 24/11/2026 : la carte **se souvient** de la case d'un pion lié retiré par `token.remove` et l'y repose s'il revient par `token.add` avec le même `ref` (§7). Comportement de la carte seule : aucun message ni champ ne change, la version du protocole reste **3**.
Révision du 27/11/2026 : nouveau message `fx.attack { attackerRef, targetRef, outcome, damage? }`, l'issue d'une attaque montrée sur la carte (§9.3). **Ajout compatible** : une carte qui ne le connaît pas l'ignore, un jeu qui ne le fournit pas ne l'envoie pas ; la version du protocole reste **3**. Arbitré par le mainteneur le même jour, nom et cinq issues comprises.
Révision du 27/11/2026 : le point d'impact se vise en **deux temps** — le clic du MJ **pose** le cercle sur la table, visible des joueurs, qu'il replace autant qu'il veut, et c'est une **validation** qui envoie l'unique `map.impact` (§10.1). Demandée par le mainteneur le même jour. **Comportement de la carte seule** : aucun message ni champ ne change, l'outil MJ attend la même réponse — simplement plus tard — et la version du protocole reste **3**.
Révision du 04/12/2026 : le texte rejoint le code des deux côtés, sans rien changer aux messages ni aux champs, la version du protocole reste **3** : démontage, le cavalier est posé par la carte sur la case libre adjacente (§8.2, décision du MJ à la recette du 06/11/2026) ; `null` admis pour `sizeCells`, `speedCells`, `runCells` et `visionDim`, émis par L'Appel de Cthulhu et Imperium Maledictum (§4) ; `damage: 0` de `fx.attack` (§9.3) ; Imperium Maledictum et L'Appel de Cthulhu émettent `fx.attack` (outil MJ 4.3.3).
Révision du 04/12/2026 : sept marqueurs ajoutés pour L'Ombre du Seigneur Démon (§5), ajout compatible, la version reste 3.
Révision du 06/12/2026 : `mj.turn` gagne deux champs facultatifs, `order` et `round` (§10) : `order` est la liste des `ref` des participants **dans l'ordre du tour**, y compris ceux qui seraient masqués ou non posés sur la carte (c'est la carte qui filtre ce que voient les joueurs) ; `round` est le numéro du round (entier ≥ 1) quand le jeu le connaît. La carte les republie vers la tablette dans `turn.select` étendu `{ tokenId, spentCells?, order?, activeIndex?, round? }`, où un `null` marque un cartouche « ? » pour un pion non PJ masqué, non posé, sur un autre étage ou hors de la vision des PJ. **Ajout compatible** : une carte qui ne connaît pas ces champs les ignore, un jeu qui ne fournit pas l'ordre n'envoie pas `order` (la carte n'affiche alors aucune frise) ; la version du protocole reste **3**.
Révision du 08/12/2026 : les images de la bibliothèque (`maps/tokens/…`) quittent le dépôt de la carte pour un bucket R2 derrière le Worker `cartes.ethoril.party` (QUESTIONS-EN-ATTENTE I-7 de la carte). Le **chemin clair ne change pas** (§6) : la carte le traduit au chargement en chemin opaque, avec le jeton Firebase ; l'outil MJ fait de même pour ses vignettes (`js/core/token-library-remote.js`), avec le jeton de son propre projet, que le Worker accepte pour un compte inscrit. Sans jeton, chacun garde l'adresse locale. Aucun message ni champ ne change, la version du protocole reste **3**.
Révision du 23/12/2026 : auras déclarées dans l'outil MJ et dessinées autour du pion (§10.2) : deux messages, `mj.aura` et `mj.auraEnd`, et un champ facultatif `auras` dans `mj.snapshot`. **Ajout compatible** : une carte qui ne les connaît pas les ignore, un outil qui n'envoie pas `auras` ne fait rien retirer ; la version du protocole reste **3**.
Révision du 23/12/2026 : un ennemi à 0 Blessure retiré du combat sans mort confirmée part en `token.state { dead: true }`, `fx.death` puis `token.remove` (§7) ; la vue joueurs de la carte joue la mort en entier avant de retirer le pion. Aucun message ni champ nouveau, la version reste **3**.
Révision du 23/12/2026 : rendu « Arcane » des joueurs, lot 2. `fx.attack` gagne quatre champs facultatifs, `weapon`, `move`, `mishap` et `others` (§9.3) : ce que la tablette montre de l'arme, du mouvement et de la maladresse. **Ajout compatible** : une carte qui ne les connaît pas les ignore, une valeur inconnue est lâchée sans refuser le coup ; la version reste **3**.
Révision du 23/12/2026 : nouveau message `fx.spell`, un sort montré à la table (§9.4). **Ajout compatible** : une carte qui ne le connaît pas l'ignore ; la version reste **3**.
Révision du 24/12/2026 : `fx.prayer`, `fx.trait` et `fx.point` (§9.5 à §9.7), attaques naturelles et `element` dans `fx.attack` (§9.3), cause de mort `banished` (§9.2). **Ajouts compatibles** : une carte qui ne les connaît pas les ignore ; la version reste **3**.
Révision du 26/12/2026 : nouveau message `fx.undo` (§9.8) : une annulation du MJ efface le sang du coup et le cercle du sort de zone (§10.1). **Ajout compatible** : une carte qui ne le connaît pas l'ignore ; la version reste **3**.
Révision du 26/12/2026 : les listes fermées des §9.2 à §9.7 (issues, armes, causes de mort, domaines, formes, dieux, Traits, points) ont une **source unique**, `js/data/effets-communs.js` de l'outil MJ, que la carte lit dans sa copie `js/core/effets-communs.js` (§9). Aucun message, champ ni valeur ne change ; la version reste **3**.
Révision du 26/12/2026 : effets d'Imperium Maledictum, lot 3 de la liste commune. Nouvelles valeurs de `weapon`, `mishap: jam` et champ `defence` (§9.3) ; disciplines psychiques, `push`, `phenomenon`, `peril`, formes `sustain` et `purge` (§9.4) ; Traits, points et actions (§9.6, §9.7, §9.9) ; trois marqueurs (§5). **Ajouts compatibles** : une carte plus ancienne lâche une valeur inconnue ; la version reste **3**.
Révision du 27/12/2026 : effets de L'Ombre du Seigneur Démon, lot 4 de la liste commune. Cause de mort `explosion` (§9.2) ; `defence: cover`, `element` admis sur un coup de mêlée (§9.3) ; traditions de magie, formes `concentrate` et `concentrate-broken` (§9.4) ; Traits, points et actions (§9.6, §9.7, §9.9). **Ajouts compatibles** : une carte plus ancienne lâche une valeur inconnue ; la version reste **3**.
Révision du 27/12/2026 : effets de L'Appel de Cthulhu, lot 5 et dernier de la liste commune. `weapon: yith`, `mishap: melt`, champs `impale` et `grave` (§9.3) ; domaine `mythos` (§9.4) ; trois Traits (§9.6) ; Santé mentale et folies (§9.7). **Ajouts compatibles** : une carte plus ancienne lâche une valeur ou un champ inconnu ; la version reste **3**.
Copie identique dans les deux dépôts :
- `Outil MJ Warhammer/docs/CONTRAT_LIAISON_MAP_DISPLAY.md` ;
- `rpg-map-display/docs/CONTRAT-LIAISON-OUTIL-MJ.md`.

Toute modification se fait dans les deux copies et incrémente la version. Les deux outils vérifient la version à la connexion (§2.3).

**Valeur du document.** La validation de ce contrat par le mainteneur vaut feu vert pour chaque amendement de Map Display listé au §11 : manifeste, champs de pion, événements du §7, réouverture de Q7. Un amendement absent de cette liste reste soumis à la règle « se signale, ne s'improvise pas ».

---

## 1. Principe

Pendant un combat joué avec l'outil MJ, l'outil MJ est la **source de vérité** de ce qu'est un pion : image, nom, PV, états, taille, portées, monté ou à pied, mort.

Map Display reste la source de vérité de **où il est et ce qui se voit** : case, trajet, étage, élévation, caché, lumière portée, verrou.

Sans outil MJ, Map Display fonctionne exactement comme aujourd'hui : pions du fabricant et du catalogue, réglages manuels, ×2 monté.

| Champ du pion | Propriétaire pour un pion lié | Remarque |
|---|---|---|
| `imageUrl`, `formImageUrl`*, `label`, `kind`, `sizeCells`, `speedCells`, `runCells`*, `visionDim`, `visionSource`*, `hp`, `health`, `markers`, `markerLevels`*, `mounted`, `rider`*, `dead`*, `camp`* | **Outil MJ** | Contrôles grisés dans Map Display, panneau MJ et tablette, avec la mention « géré par l'outil MJ ». |
| `cell`, `move`, `levelId`, `elevation`, `hidden`, `emitsLight`, `locked`, `playerMovable`, `borderColor` | **Map Display** | L'outil MJ ne les écrit jamais. Une aura de lumière (§10.2) demande une lumière ; c'est la carte qui règle `emitsLight` et qui rend ensuite la lumière d'avant. |
| `link`* | Map Display, à la liaison | Voir §3. |

\* nouveau champ, voir §11.

## 2. Transport

### 2.1 Canal

`BroadcastChannel('wfrp-map-link')`, ouvert entre l'onglet **outil MJ** et l'onglet **gm.html** de Map Display, dans le même navigateur.

BroadcastChannel exige la même origine :
- **Production** : `https://ethoril.github.io/Outil-MJ-Warhammer/` et `https://ethoril.github.io/rpg-map-display/` sont de la même origine.
- **Local** : un seul serveur local sert les deux dépôts sous ces mêmes chemins, par exemple `http://localhost:8770/Outil-MJ-Warhammer/` et `http://localhost:8770/rpg-map-display/`. Deux ports différents ne fonctionnent pas.

La tablette n'écoute jamais le canal. Elle reçoit tout par le transport Firebase existant, republié par l'onglet MJ, qui reste le nœud autoritaire.

### 2.2 Enveloppe

```js
{ v: 3, type: 'token.state', seq: 42, at: 1730700000000, from: 'outil-mj' | 'map', payload: {…} }
```

- `seq` croît de 1 à chaque message, pour chaque émetteur.
- Les messages d'état sont **absolus et rejouables** : le dernier reçu fait foi.
- Les messages d'effet (`fx.*`) sont éphémères et ne sont jamais rejoués.
- Un message dont la version `v` est inconnue est ignoré. Les deux outils affichent alors « versions de liaison différentes ».

### 2.3 Appairage et resynchronisation

Le MJ est le seul utilisateur. **L'onglet gm.html ouvert fait foi.**

1. À l'ouverture et à chaque rechargement, la carte émet `map.hello { v, sessionId }`.
2. L'outil MJ répond `mj.snapshot`, l'état complet de tous les pions liés (§4). Il émet aussi `mj.hello` à son propre démarrage, et la carte répond par un `map.hello`.
3. Les deux côtés affichent un indicateur « carte connectée » ou « outil MJ connecté ». Un battement toutes les 5 s (`*.ping`) détecte la fermeture de l'autre onglet. Après 15 s sans battement, l'indicateur passe à « déconnecté ». Un onglet caché voit ses minuteries ralenties par le navigateur (une par minute après 5 min) : chaque côté **répond au battement reçu par le sien** s'il n'a pas battu depuis 4 s. L'onglet visible entretient ainsi la liaison, sans boucle (amendement du 05/11, constaté en recette).
   - Si la carte reçoit un message alors qu'aucune campagne n'est chargée, elle réémet `map.hello` dès qu'une campagne l'est, pour recevoir l'instantané (amendement du 05/11).
4. Rien n'est rejoué à la reconnexion, sauf l'état. Les effets manqués sont perdus, et c'est voulu.
5. **Version.** La version de la liaison est **3** depuis la révision du 23/11/2026 (`LIAISON_CARTE.version`, donnée commune recopiée dans les deux dépôts). La version 2 (22/11/2026) a ajouté au protocole de la version 1 un seul message, `map.turnReset { ref }` (§10) ; la version 3 ajoute le point d'impact : `mj.impactQuery`, `mj.impactCancel` et `map.impact` (§10.1) ; tout le reste est inchangé. Chaque côté écrit sa version dans le champ `v` de chaque enveloppe, `map.hello` et `mj.hello` compris, et ignore un message d'une autre version : l'indicateur passe à « versions de liaison différentes » et rien n'est échangé. L'outil MJ et la carte se publient donc ensemble.

## 3. Identité et liaison

Nouveau champ de pion `link` :

```js
link: { source: 'outil-mj', ref: 'pj:<persistentCharacterId>' | 'p:<participantId>' } | null
```

- **PJ** : la liaison est **durable**, attachée au personnage persistant et non à une rencontre. Le pion PJ existant sur la carte est lié une fois pour toutes.
  - Le MJ lie le pion depuis le panneau MJ de Map Display (« Lier à un PJ de l'outil MJ »). Il choisit dans la liste des PJ que l'outil MJ envoie (`mj.roster`).
    - `mj.roster { characters: [{ ref: 'pj:<id>', label }] }`, trié par nom, part avec chaque `mj.snapshot` et à chaque changement de la liste (05/11).
    - La carte publie `token.link { tokenId, ref? }` vers la tablette, puis réémet `map.hello` pour recevoir l'état du PJ.
  - Le lien vaut aussi **hors combat** : PV, états, monté et mort restent pilotés par l'outil MJ en exploration. L'outil MJ lit alors le personnage persistant (réserve).
- **PNJ, créatures, alliés, participants improvisés** : liaison par rencontre (`p:<participantId>`). Map Display crée le pion à la réception de `token.add`.
- **Montures des PJ** : liaison par rencontre (`p:<participantId>`) comme les autres participants. Leur `kind` est `pc` (§4).

## 4. État d'un pion lié : `token.state`

Payload :

```js
{
  ref, label, camp: 'pj'|'allie'|'ennemi'|'neutre',
  kind: 'pc'|'npc', visionSource: boolean,
  imageUrl: string|null,            // data: ≤ 24 Kio, ou chemin relatif sous maps/tokens/, ou null (§6)
  formImageUrl: string|null,        // chemin relatif sous maps/tokens/ ; null efface (§6) ; toujours envoyé (13/11/2026)
  color: string|null,               // PJ et monture d'un PJ : '#rrggbb' ; null sinon (06/11, lot P2)
  sizeCells, speedCells, runCells,
  bondCells?: number,               // optionnel (traits-calculs, D16) : porteur de Bond seulement ; absent = pas de Bond
  visionDim,
  hp: { current, max }, health: 'unharmed'|'wounded'|'critical',
  markers: StatusMarker[], markerLevels: { [marker]: number },
  mounted: boolean, rider: RiderOverlay|null,   // §8
  dead: boolean, deathCause: DeathCause|null    // §9
}
```

Les champs se calculent ainsi côté outil MJ :

| Champ | Règle |
|---|---|
| `label` | `participant.name` tel quel (« Gobelin 2 »). Le `copyNumber` de Map Display n'est pas utilisé. |
| `kind` | `pc` pour un PJ **et pour la monture d'un PJ** ; `npc` pour tout le reste. |
| `visionSource` | `true` pour un PJ seulement. Une monture de PJ ne révèle pas le brouillard. |
| `sizeCells` | Taille (`creatureSizeOf`) : Petite 1, Moyenne 1, Grande 2, Énorme 3, Monstrueuse 4. Un cavalier monté prend la taille de sa monture. |
| Échelle | Une seule grille, deux conversions faites par l'outil MJ (les yards valent des mètres). **Déplacements et armes à distance : 1 case = 2 m**, y compris les sorts et talents qui modifient un Mouvement. **Sorts, prières et effets de talents (portées, zones) : 1 m = 1 case**, donc « Bonus de FM mètres » = BFM cases. Seule exception : la vision (`visionDim`, ci-dessous), comptée à 2 m par case. |
| `speedCells` / `runCells` | Marche et Course **effectives**, en cases : Marche = M×2 m, donc M cases ; Course = M×4 m, donc 2M cases. Elles tiennent compte des Traits de déplacement, des états (Enchevêtré = 0…) et du reste, via `creature-movement.js`. Un cavalier monté reçoit les portées de sa monture. Map Display n'applique **pas** son ×2 monté à un pion lié. |
| `bondCells` | **Optionnel**, entier ≥ 0, présent seulement pour un porteur du Trait Bond : le double de la Course effective (`runCells`), en cases, portée de Charge, de Saut et de Sprint (V5 p.357). **Absent = pas de Bond.** `speedCells` et `runCells` ne changent pas (la poursuite les lit). Un cavalier monté reçoit le `bondCells` de sa monture, jamais le sien. Une carte qui ne connaît pas ce champ l'ignore. |
| `visionDim` | 1 case par défaut ; **10 cases** avec Vision nocturne (20 m) ; **20 cases** avec Vision dans le noir ou Infravision. Les sens sont détectés par `creature-senses.js`. |
| `null` (autres jeux) | `sizeCells`, `speedCells`, `runCells` et `visionDim` peuvent valoir `null` : la valeur n'est pas connue du jeu, et la carte **garde celle du pion** (portée saisie à la main, taille et vision de la carte). L'Appel de Cthulhu envoie les quatre à `null` (ni taille de pion, ni vision, Mouvement non converti en cases) ; Imperium Maledictum, qui se joue par Zones, envoie `speedCells`, `runCells` et `visionDim` à `null` (la Vitesse n'est pas convertie en cases), et `sizeCells` d'après la Taille, `null` si elle est inconnue. Warhammer n'envoie `null` que pour `speedCells` et `runCells`, quand le Mouvement du participant est inconnu. |
| `hp` | `hp` et `maxHp` du participant. Si `maxHp` vaut `null` (PJ persistant), il est recalculé depuis la fiche avant l'envoi. Jamais `null` sur un pion lié. |
| `health` | `unharmed` si PV = max ; `critical` si PV ≤ ¼ du max ou PV = 0 ; `wounded` sinon. |
| `markers` | Table du §5. `markerLevels` porte le niveau de chaque marqueur, dès 2. |
| `dead` | `extensions.v5.dead`. |
| `color` | `tokenColor` du profil, `#rrggbb` en minuscules, **pour un PJ ou la monture d'un PJ** ; une monture sans couleur propre prend celle de son cavalier (décision du MJ du 06/11). `null` dans tous les autres cas, et quand le profil n'en a pas : la carte efface alors la teinte (monture démontée). Toute `color` reçue teinte un cerclage bronze ; `null` rend le cerclage et la teinte du camp. |

Affichage côté Map Display, sans changement sauf ce qui est indiqué :
- les chiffres de PV sont visibles des joueurs pour `kind: 'pc'`, donc aussi pour les montures des PJ ;
- les autres pions montrent leur santé ;
- tous les états sont visibles des joueurs, y compris ceux des ennemis ;
- un niveau ≥ 2 s'affiche en chiffre dans le coin du badge.

## 5. États → marqueurs

Les états de l'outil MJ sont reconnus par leur clé repliée (sans accents, en minuscules).

| Outil MJ | Marqueur |
|---|---|
| À terre | `prone` |
| Sonné | `stunned` |
| Inconscient | `unconscious` |
| Aveuglé | `blinded` |
| Assourdi | `deafened` |
| Hémorragique | `bleeding` |
| Surpris | `surprised` |
| Enchevêtré / Empêtré | `entangled` |
| Enflammé | `ablaze` |
| Brisé | `broken` |
| Empoisonné | `poisoned` |
| **Exténué** | `fatigued` (**nouveau**) |
| **Souillé** | `tainted` (**nouveau**) |
| Peur (test raté, en cours) | `fear` |
| Terreur (en cours) | `terror` |
| Frénésie active | `frenzy` |
| Affaibli (L'Ombre) | `weakened` (**nouveau**) |
| Charmé (L'Ombre) | `charmed` (**nouveau**) |
| Contraint (L'Ombre) | `compelled` (**nouveau**) |
| Malade (L'Ombre) | `diseased` (**nouveau**) |
| Ralenti (L'Ombre) | `slowed` (**nouveau**) |
| Stupéfait (L'Ombre) | `dazed` (**nouveau**) |
| Vulnérable (L'Ombre) | `defenseless` (**nouveau**) |
| Neutralisé (Imperium) | `incapacitated` (**nouveau**, 26/12/2026) |
| Surchargé (Imperium) | `overloaded` (**nouveau**, 26/12/2026) |
| Mourant (Imperium) | `dying` (**nouveau**, 26/12/2026) : à la place de `unconscious`, sans les « z » du sommeil |

Les états de talents, de sorts ou d'origine maison, ainsi que « Blessé », **ne partent pas** vers la carte : la santé couvre déjà la blessure.

## 6. Images

- **Chemin d'image de bibliothèque** : `imageUrl`, `rider.imageUrl` et `formImageUrl` peuvent désigner une image de la bibliothèque de Map Display par un **chemin relatif**. Un chemin valide commence par `maps/tokens/`, puis ne contient que des caractères `A-Z a-z 0-9 . _ - /` (ni `%`, ni `\`, ni espace, ni accent), sans segment vide, `.` ou `..` ni suite `..`, finit par une extension d'image (`.webp`, `.png`, `.jpg`, `.jpeg`, `.gif`) et compte 200 caractères au plus. Il ne pèse ni dans le plafond de 24 Kio ni dans le cumul de 512 Kio, seule la référence étant stockée. Une image introuvable n'empêche pas l'affichage du pion, qui apparaît sans image (disque de camp).
- **PNJ et créatures** : nouveau champ image sur le **profil** de l'outil MJ. À l'import, l'image est recadrée en rond et réduite à **24 Kio au plus**, au format `data:` (WebP ou JPEG), ce qui respecte les plafonds de Map Display (24 Kio par image, 512 Kio au total). Toutes les copies d'un profil partagent cette image.
- **PJ** : l'image se choisit sur le profil de l'outil MJ, comme pour un PNJ (import ou bibliothèque). Si une image y est choisie, elle part dans `imageUrl` et **l'emporte** sur celle de la carte, y compris sur le pion monté, où elle sert de médaillon du cavalier (§8.1). Si aucune n'est choisie, l'outil envoie `imageUrl: null` (« ne pas toucher ») et le pion garde l'image choisie dans Map Display. Si le MJ **retire** ensuite l'image choisie dans l'outil, l'outil renvoie `null` et la carte garde la **dernière image affichée** : elle ne restaure pas l'image qu'avait le pion avant (révision du 16/11/2026).
- **`formImageUrl`** (Forme bestiale, Transformation de Kadon) : image affichée **à la place** de `imageUrl` tant qu'elle est posée, sans jamais l'écraser. L'outil MJ l'envoie **toujours** dans `token.state` : une chaîne valide la pose, `null` l'efface (le pion retrouve son `imageUrl` : l'image choisie dans l'outil pour un PJ, sinon celle qu'il tient de la carte). Une clé absente (outil plus ancien) ne change rien. Il ne concerne que le pion lui-même : sur un pion monté (§8.1), l'image de la monture (`rider.imageUrl`) reste celle de la monture. Une valeur invalide est ignorée par la carte, sans rejeter la campagne.
- **Sans image** : Map Display dessine un disque à la couleur du `camp`, avec les initiales du `label`.
- `imageUrl` devient modifiable sur un pion lié (amendement de `ALLOWED_TOKEN_PATCH_KEYS`), sans recréer le pion.

## 7. Cycle de vie

| Moment | Outil MJ | Carte |
|---|---|---|
| Lancement d'une rencontre | `token.add` pour chaque participant non PJ | Pion créé **dans la réserve**. Le MJ le pose case par case. Les pions PJ déjà liés passent en combat sans bouger. |
| Ajout d'un participant en cours de combat | `token.add` | Réserve. |
| Changement d'état, de PV, de taille… | `token.state` | Mise à jour. |
| Passage au banc (Hors combat) | `token.state` (inchangé côté carte) | **Rien ne bouge.** |
| Mort | `token.state { dead: true, deathCause }` + `fx.death` | Le pion **reste** sur sa case, avec le rendu « mort » (désaturé, croix discrète). |
| Ennemi à 0 Blessure retiré du combat, mort non confirmée | `token.state { dead: true, deathCause: 'blood' }`, `fx.death`, puis `token.remove { ref }` | L'écran des joueurs joue la mort jusqu'au bout, puis le pion se défait. Ni pour un allié (`camp: 'pj'`), ni à la fin de la rencontre. |
| Fin de la rencontre, ou participant retiré | `token.remove { ref }` pour chaque `ref` non PJ disparu de la scène | Les pions PJ restent, liés. **Tous les autres pions liés de la rencontre sont retirés**, y compris les morts et les montures de PJ démontées. |

L'outil MJ déduit ce cycle de vie de ses instantanés successifs (`js/core/map-link.js`) : un `ref` qui apparaît part en `token.add`, un `ref` qui change en `token.state`, un `ref` non PJ qui disparaît en `token.remove`. Un `ref` PJ (`pj:…`) n'est jamais retiré.

**Mémoire des cases (révision du 24/11/2026).** Quand un pion lié non PJ est retiré (`token.remove`, fin de rencontre, participant retiré), la carte retient sa dernière place : étage, case et pion caché ou non. Si un `token.add` arrive plus tard avec le même `ref` (annulation de la fin de combat dans l'outil MJ, combat recommencé, participant remis en jeu), le pion est reposé à cette place au lieu d'aller dans la réserve, à condition que l'étage existe encore et que la case soit libre selon les règles de pose de la carte ; sinon il va dans la réserve, comme avant, et la place retenue est oubliée (elle ne déplacera jamais le pion plus tard à l'insu du MJ). La mémoire est enregistrée avec la campagne (elle survit à un rechargement) et bornée ; un `ref` reposé en est effacé. Les PJ ne sont jamais retirés, donc jamais concernés. Une monture fusionnée retirée avec son cavalier reprend la case du pion du cavalier ; la fusion suit ensuite les messages habituels (§8).

## 8. Montures

Sur la carte, la paire cavalier-monture s'affiche **en un seul pion** quand le cavalier est monté, et en **deux pions** quand il est à pied. C'est le même contrat que `mountedStateForMap` (`js/core/mounts.js`).

### 8.1 Pion monté

- Il garde l'identité (`ref`) du cavalier, prend la case de la monture et la taille (`sizeCells`) de la monture.
- Le pion de la monture sort du plateau tant que la paire est fusionnée. Il est conservé hors plateau, sans être supprimé.
- Image : celle de la **monture**, avec un **médaillon** du portrait du cavalier.
- `rider` (RiderOverlay) : `{ ref: <ref de la monture>, label, imageUrl, hp, health, markers, markerLevels }` (`imageUrl` : `data:` ≤ 24 Kio, chemin de bibliothèque ou `null`, §6).
  - Le pion porte **deux anneaux** : l'extérieur pour la monture, l'intérieur pour le cavalier.
  - Les badges d'états réunissent ceux des deux.
  - Une blessure de l'un ou de l'autre déclenche la gerbe de sang sur ce pion.
- Portées : celles de la monture (§4). Le ×2 de Map Display est désactivé.
- Les portails restent **tous bloqués** pour un pion monté (règle actuelle de Map Display).

### 8.2 Bascules

La bascule ne se fait **que depuis l'outil MJ**. Les boutons « monté » de Map Display, sur le panneau MJ et sur la tablette, sont grisés sur un pion lié.

**Démontage** (volontaire, chute, ou monture tuée) :
1. L'outil MJ envoie `mount.split { riderRef, mountRef }`.
2. La monture **reste sur la case** du pion fusionné.
3. La carte pose le cavalier, à pied, sur une **case libre adjacente** à la monture, la plus proche d’abord (décision du MJ à la recette du 06/11/2026). S'il n'y en a aucune, il attend en réserve et passe en **pose armée** : le MJ touche une case adjacente libre.
4. Si la monture est morte, elle reste sur sa case avec le rendu « mort ».

**Remonte** :
1. L'outil MJ envoie d'abord `mount.request { riderRef, mountRef }`.
2. Si les deux pions sont posés, la carte vérifie qu'ils sont **adjacents** :
   - si oui, elle répond `mount.accepted`, puis fusionne le pion sur la case de la monture à la réception de `token.state` ;
   - sinon, elle répond `mount.refused { reason: 'not-adjacent' }`. L'outil MJ n'applique pas la bascule et affiche « Rapprochez le cavalier de sa monture sur la carte ».
3. Si la carte est déconnectée, ou si un des pions n'est pas posé, l'outil MJ applique la bascule sans vérification.

## 9. Effets de blessure, de mort et d'attaque

Les effets sont des événements **éphémères**, joués sur l'écran MJ et sur la tablette. La carte les republie vers la tablette par son transport, sans les persister. **Un pion caché (`hidden`) ne joue aucun effet sur la tablette.**

**Source des valeurs.** Les valeurs admises aux §9.2 à §9.7 et au §9.9 s'écrivent dans `js/data/effets-communs.js` (outil MJ), commun aux quatre jeux ; `node tools/recopier-donnees-communes.mjs` en écrit la copie dans la carte. Un effet nouveau s'ajoute dans cette liste, dans ce chapitre, dans les messages exemples et dans le rendu de la carte ; les tests des deux dépôts signalent ce qui manque. Dans l'outil, chaque jeu rattache ses armes, actions, Traits et pouvoirs à un effet, ou écrit pourquoi il n'y en a pas (`js/core/rattachement-effets.js`).

### 9.1 Blessure

`fx.wound { ref, hpLost, maxHp, target: 'self'|'mount' }`.

- Elle est émise à **chaque baisse de PV**, quelle qu'en soit la source : coup, critique, état ou sort.
- Exception : prendre ou quitter une forme (Forme bestiale, Transformation de Kadon) n'est pas une blessure. Les PV passent aux Blessures de la forme, ou reviennent à celles d'origine moins les dégâts déjà subis sous la forme (déjà saignés) : pas de `fx.wound`. Une blessure reçue sous la forme en émet une comme toute autre.
- L'intensité de la gerbe dépend de `hpLost / maxHp` : petite gerbe sous ¼ du max, grosse gerbe au-delà.
- Après l'effet, une **tache de sang au sol** reste sur la case et s'estompe en 1 à 2 minutes. Elle n'est pas persistée : un rechargement l'efface.

### 9.2 Mort

`fx.death { ref, cause }`, avec `DeathCause` = `'blood' | 'fire' | 'magic' | 'poison' | 'decapitation' | 'dismemberment' | 'banished' | 'explosion'`.

| Cause | Animation | Déduite côté outil MJ de… |
|---|---|---|
| `blood` (par défaut) | Effondrement et flaque qui s'étend | Coup ou critique ordinaire, Hémorragique |
| `fire` | Calcination, cendres | Enflammé, sort de feu |
| `magic` | Dissipation lumineuse | Sort sans élément identifié |
| `poison` | Affaissement verdâtre, sans sang | Empoisonné, poison, maladie |
| `decapitation` | Décapitation | Résultat de critique mortel de ce type |
| `dismemberment` | Démembrement | Résultat de critique mortel de ce type |
| `banished` | Une faille aspire le pion et se referme | Trait Instable tombé à 0 Blessure |
| `explosion` | Le pion éclate en boule de feu, sur la tablette ; l'écran MJ garde le sang | L'Ombre du Seigneur Démon : créature dont la fiche dit qu'elle explose à sa mort |

Après l'animation, le rendu durable est le même pour toutes les causes : pion désaturé et croix discrète (§7). La correspondance exacte entre résultats de critiques et `decapitation` ou `dismemberment` se fixe au lot 4, à partir de `js/core/criticals.js`.

### 9.3 Attaque

`fx.attack { attackerRef, targetRef, outcome, damage?, weapon?, element?, move?, mishap?, defence?, others? }`, avec `outcome` = `'hit' | 'miss' | 'critical' | 'parried' | 'dodged'`.

⭐ **Arbitré par le mainteneur le 27/11/2026**, nom et issues comprises. C'est l'outil MJ qui résout ;
la carte ne connaît ni seuil, ni défense, ni dégâts calculés, et se contente de montrer l'issue qu'on
lui donne. La frontière du §1 ne bouge pas.

| `outcome` | Ce que la carte montre |
|---|---|
| `hit` | Le coup porte |
| `miss` | Le coup manque, sans raison montrée |
| `critical` | Le coup porte et c'est un critique |
| `parried` | La cible a paré |
| `dodged` | La cible a esquivé |

- ⭐ **Cinq issues, et non trois** : le mainteneur a voulu que la table voie **pourquoi** un coup n'a
  pas porté, et pas seulement qu'il a manqué. ⚠ Il a retenu cette option en connaissant son prix,
  qui lui a été dit : cinq à six dessins à concevoir et à éprouver à la table, et une frontière qui
  se rapproche d'une règle montrée plutôt que d'un simple effet.
- ⛔ **Pas de `fumble` dans `outcome`.** Un coup qui se retourne contre son auteur reste un `miss` (ou
  l'issue qu'il a eue) ; depuis le 23/12/2026, c'est `mishap` qui le montre, le mainteneur ayant gardé les
  effets « Maladresse » et « Arme à poudre qui explose » du catalogue Arcane.
- **Précisions facultatives** (révision du 23/12/2026), pour la vue joueurs seule ; l'écran MJ garde son
  trait. L'outil décide de la famille, la carte ne déduit rien d'un nom d'arme. Champ omis quand les données
  ne le disent pas ; valeur inconnue lâchée sans refuser le coup.

| Champ | Valeurs | Côté outil Warhammer |
|---|---|---|
| `weapon` | `arrow`, `powder`, `thrown`, `bomb`, `net`, `brawl` | groupe de l'arme : Arc et Arbalète ; Poudre noire et armes à distance qui ont ce mot-clé ; Lancer ; Explosifs ; Entraves et filet ; Bagarre et empoignade |
| `weapon` (suite) | `breath`, `gaze`, `web`, `vomit`, `howl`, `tentacles` | attaque naturelle : Souffle, Regard pétrifiant, Toile, Vomissement, Hurlement fantomatique, Tentacules |
| `weapon` (révision du 26/12/2026) | `sling`, `blowpipe`, `whip`, `scatter`, `repeater`, `volley`, `cannon`, `ballista`, `catapult`, `flamethrower` | Fronde ; Sarbacane ; fouet, et Langue préhensile ; Atout Dispersion ; Atout À répétition ou Salve, sans puis avec poudre ; engins de siège et armes embarquées à poudre ; balistes ; catapultes ; lance-feu à malepierre |
| `weapon` (créatures, même révision) | `claws`, `bite`, `horns`, `tail`, `chill`, `engulf` | partie du corps que nomme l'attaque : Griffes, Morsure, Cornes, Attaque caudale ; Étreinte glaciale ; touche d'une créature au Trait Engloutissement sur une cible pas plus grande |
| `weapon` (Imperium, même révision) | `laser`, `bolter`, `slugs`, `burst`, `sniper`, `plasma`, `overcharge`, `melta`, `flamer`, `needles`, `graviton`, `shuriken`, `pulse`, `arc`, `phosphor`, `radium`, `rocket`, `volkite`, `chain`, `power`, `force`, `shock` | famille ou spécialisation de l'arme dans Imperium Maledictum ; `burst` : arme à balles en Rafale ou en Tir rapide ; `overcharge` : plasma surchargé |
| `weapon` (Cthulhu, 27/12/2026) | `yith` | arme à foudre de Yith : arc bleu, la cible reste blanche un instant puis fume. Les autres armes du jeu reprennent une valeur ci-dessus |
| `element` | `fire`, `cold`, `poison`, `corrosion`, `lightning`, `smoke` | nature d'un Souffle ; absente : souffle sans couleur propre. Depuis le 27/12/2026, aussi celle d'un coup de mêlée ou d'une attaque naturelle qui porte (lame ardente, dague empoisonnée) ; sans effet sur un tir |
| `move` | `charge`, `sweep` | attaque en charge ; Talent Tourbillon |
| `mishap` | `fumble`, `explosion`, `jam`, `melt` | maladresse de l'attaquant ; incident qui détruit l'arme ; arme enrayée, le coup ne part pas (L'Ombre et Cthulhu, montrée par le MJ) ; arme de Yith qui fond entre les mains du tireur (Cthulhu, montrée par le MJ) : après le tir s'il porte, seule sinon |
| `defence` | `field`, `field-overload`, `field-flash`, `shield-broken`, `cover` | ce que la cible oppose au coup : champ de force qui tient, qui surcharge et s'éteint, éclair du champ de conversion, bouclier détruit ; abri (L'Ombre, Cthulhu) : un muret, qui arrête un tir manqué |
| `impale` (27/12/2026) | `true` | Cthulhu : coup qui porte et empale. Une lame traverse la cible ; un tir ou une attaque naturelle ne montre que la gerbe |
| `grave` (27/12/2026) | `true` | Cthulhu : le coup cause une blessure grave. Ni `impale` ni `grave` ne se jouent sur un coup qui ne blesse pas |
| `others` | `[{ ref, damage?, defence? }]`, 12 au plus | les autres pions touchés par le même coup : toutes les cibles d'une attaque de zone |

- `others` : la carte écarte un `ref` inconnu, non posé, caché ou d'un autre étage, et ne republie que des
  cases. La tablette ne montre une de ces cibles que si elle la voit, et rien si elle ne voit pas l'attaquant.
- `damage` est **optionnel** : l'outil MJ décide s'il le chiffre. Absent, la carte ne chiffre rien. `damage: 0` (un coup qui porte sans blessure, par exemple arrêté par l'armure) est valide ; la carte ne chiffre alors rien non plus.
- Un `ref` inconnu, un message malformé ou un autre émetteur ne produisent **rien**, comme pour
  `fx.wound` et `fx.death`.
- ⛔ **Les DEUX extrémités doivent être actuellement visibles** pour que la tablette dessine quoi que
  ce soit — et pas seulement « non `hidden` ». Une arrivée qui tombe en clair donnerait la direction
  d'un attaquant que les joueurs ne voient pas : c'est une **fuite**, pas un acte explicite comme le
  `ping`. Le test est refait à chaque image, comme pour les autres effets depuis le 27/11 (H-4).
  L'écran MJ, lui, voit toujours tout.
- ⚠ **Sur le réseau, l'événement s'appelle `attack`, pas `fx.attack`**, et il porte des **cases** :
  `{ from: Cell, to: Cell, levelId, outcome, damage?, weapon?, element?, move?, mishap?, defence?, impale?, grave?, others?: [{ cell, damage?, defence? }] }` (CdC §7). Ce n'est pas une incohérence —
  `fx.wound` et `fx.death` deviennent eux aussi un unique `fx` en sortant vers la tablette, et le
  réseau ne transporte jamais de `ref` de l'outil MJ. La carte résout les deux `ref` en cases avant
  de republier.
- ⚠ **Où en est le code (27/11/2026).** Map Display **consomme** `fx.attack` et **republie** l'événement
  réseau `attack` du CdC §7 : les deux `ref` résolus en cases, étage commun exigé, rien si une
  extrémité est cachée, message périmé ignoré comme `fx.wound`. Elle la **dessine** depuis le même
  jour : un trait droit de l'attaquant à la cible, une couleur par issue, le chiffre des dégâts près
  de la cible, 700 ms. ⚠ **Rendu provisoire**, demandé tel quel par le mainteneur : le **vocabulaire
  visuel** des cinq issues reste à arbitrer et s'éprouve à la table (§11 point 12) — changer une
  couleur ne casse aucun test, c'est voulu. Aucun fichier neuf n'a été nécessaire.
- ⚠ **Où en est le code (30/11/2026).** L'outil MJ **émet** `fx.attack` depuis sa version 4.3.0
  (`612cbc65`), pour **Warhammer seulement** : Imperium Maledictum et Cthulhu partagent ce protocole
  mais ne l'émettent pas encore, et les attaques **magiques** (`applyCasting`) non plus. La chaîne
  est donc entière de bout en bout pour une attaque Warhammer ordinaire. ⏳ **Rien n'a encore été vu
  à la table** : ni le trait, ni le vocabulaire visuel des cinq issues.
- ⚠ **Où en est le code (04/12/2026).** Depuis la version 4.3.3 de l'outil MJ, **Imperium Maledictum** et
  **L'Appel de Cthulhu** émettent aussi `fx.attack`, une fois par attaque résolue, avant le `token.state`
  du même coup. Imperium : coup critique → `critical`, touché → `hit`, test opposé de Mêlée gagné par la
  cible ou attaque annulée par un bouclier → `parried`, esquive réussie → `dodged`, sinon `miss` ; une
  balle perdue (option p. 314) part vers la victime. Cthulhu : réussite critique (01) → `critical`,
  touché → `hit`, esquive gagnante → `dodged`, sinon `miss` ; quand la cible **rend les coups** et
  l'emporte, le trait part de la cible vers l'attaquant qu'elle touche (`hit`, jamais `critical` : la riposte fait des dégâts ordinaires). `damage` = Blessures
  subies (Imperium) ou PV perdus (Cthulhu). Les attaques magiques et psychiques n'émettent toujours rien, ni les
  attaques de véhicules d'Imperium (un véhicule n'a pas de pion sur la carte).

### 9.4 Sort

`fx.spell { casterRef, outcome, domain?, form?, mishap?, push?, phenomenon?, peril?, targets?, impactId? }`, envoyé une fois, quand le sort (ou la
focalisation) est **appliqué** : jamais à l'aperçu, à l'annulation ni au rétablissement. Vue joueurs seule, l'écran MJ
ne montre rien de plus.

| Champ | Valeurs | Sens |
|---|---|---|
| `outcome` | `cast`, `failed`, `dispelled` | le sort part ; il échoue ; il est dissipé |
| `domain` | `petty`, `fire`, `heavens`, `metal`, `beasts`, `life`, `light`, `death`, `shadow`, `high`, `sea`, `elven`, `witchcraft`, `hedgecraft`, `necromancy`, `daemonology`, `nurgle`, `slaanesh`, `tzeentch`, `waaagh`, `maw`, `psychic`, `biomancy`, `divination`, `pyromancy`, `telekinesis`, `telepathy` (disciplines psychiques) ; `mythos` (Cthulhu, 27/12/2026 : volutes verdâtres, montré par le MJ) ; traditions de L'Ombre : voir sous la table | couleur et dessin ; absent ou inconnu : magie mineure |
| `form` | `channel`, `missile`, `area`, `wall`, `vortex`, `ward`, `boon`, `curse`, `heal`, `teleport`, `summon`, `sustain` (pouvoir maintenu), `purge` (le psyker évacue la charge Warp), `concentrate` et `concentrate-broken` (L'Ombre : concentration tenue, rompue) | ce que fait le sort ; absent ou inconnu : simple éclat vers chaque cible |
| `mishap` | `minor`, `major` | incident magique, montré sur le lanceur, quelle que soit l'issue |
| `push` | `true` | Poussée : le psyker force son pouvoir |
| `phenomenon` | `frost`, `banshee`, `blood-tears`, `breath-leech`, `omen`, `reflection`, `upward-fall`, `deep-cold`, `memory-worm`, `paranoia`, `rot`, `gloom`, `echoes` | phénomène psychique, un par ligne de la table ; sans `domain` ni `form`, il se joue seul |
| `peril` | `surge`, `warplight`, `backlash`, `locked-in`, `shockwave`, `blood-rain`, `timeslip`, `emergence`, `cataclysm`, `daemonhost`, `eye-of-terror` | péril du Warp ; `surge` : les résultats sans dessin propre |
| `targets` | `[{ ref, damage? }]`, 24 au plus | pions visés ; `damage` seulement pour un sort qui blesse |
| `impactId` | le `queryId` d'un point d'impact (§10.1) | la carte y retrouve la case et le rayon qu'elle a répondus |

- Traditions de L'Ombre du Seigneur Démon (révision du 27/12/2026), sans `form`, chacune a son dessin : `air`, `alteration`, `arcana`, `song`,
  `chaos`, `battle`, `destruction`, `foresight` (Divination), `enchantment`, `illusion`, `forbidden` (Interdit), `conjuration` (Invocation), `hex`
  (Malédiction), `protection`, `runes`, `technomancy`, `mindspeech` (Télépathie), `teleportation`, `time`, `earth`, `theurgy`, `transformation`,
  `vitality` (Vie), `alchemy`, `soul`, `convocation`, `madness` (Démence), `faerie`, `order`, `spiritualism`, `levitation` (Télékinésie), `blood`. Les onze
  autres reprennent un domaine existant. `illusion`, `conjuration`, `teleportation` et `convocation` se jouent sur le lanceur seul : leurs cibles ne réagissent pas.
- L'outil décide de tout ce qui se montre ; la carte ne déduit rien d'un nom de sort. Champ omis quand les données ne
  le disent pas, valeur inconnue lâchée sans refuser le message.
- La carte écarte une cible inconnue, non posée, cachée ou d'un autre étage. Lanceur non posé ou caché, ou aucune
  cible montrable d'un sort qui en vise : **rien** ne part. La tablette reteste à chaque image que le lanceur et la
  cible sont vus.
- Cavalier et monture fusionnés (§8), touchés tous les deux : une seule cible, avec le `damage` du cavalier.
- `impactId` : seul le **dernier** point validé compte, et seulement sur l'étage du lanceur.
- `teleport` et `summon` : la carte montre le départ, puis attend le geste du MJ, 60 secondes au plus. Le prochain
  trajet du pion se fait alors sans être vu ; le prochain PNJ qui arrive sort du cercle.
- Un phénomène ou un péril touche les pions **que la table voit** autour du psyker : la carte les trouve seule, l'outil n'envoie pas de `targets`
  pour lui. Elle ne déplace, ne retire et ne pose aucun pion.
- Sur le réseau : `fx { kind: 'spell', levelId, from: Cell, targets?: [{ cell, damage? }], area?: { cell, radiusCells },
  domain?, form?, outcome?, mishap?, push?, phenomenon?, peril? }` (CdC §7), jamais de `ref`.

### 9.5 Prières (révision du 24/12/2026)

`fx.prayer { casterRef, outcome, god?, rite?, wrath?, targets? }`, envoyé une fois, quand la prière est **appliquée**. Mêmes règles
de visibilité, de `targets` et de réseau que `fx.spell` (§9.4), avec `fx { kind: 'prayer', … }`.

| Champ | Valeurs | Sens |
|---|---|---|
| `outcome` | `granted`, `unanswered` | exaucée ; sans réponse |
| `god` | `sigmar`, `ulric`, `shallya`, `morr`, `manann`, `myrmidia`, `rhya`, `taal`, `verena`, `ranald`, `handrich`, `solkan`, `stromfels`, `mathlann` | couleur de la lumière ; absent ou inconnu : lumière dorée |
| `rite` | `blessing`, `miracle` | absent : dessin de la bénédiction |
| `wrath` | `true` | Courroux divin sur le lanceur, quelle que soit l'issue |

Aucun symbole sacré n'est dessiné tant qu'un livre n'en donne pas la source.

### 9.6 Traits de créature (révision du 24/12/2026)

`fx.trait { ref, trait, targets? }`, avec `trait` : `venom` (`targets` : la victime empoisonnée) et `drain` (Soif de sang : le vampire se soigne, `targets` : sa
dernière proie, omise si elle n'est pas connue), depuis le 26/12/2026 ; `regeneration`, `corrosive` (`targets` : les pions éclaboussés), `split` (la
créature se scinde ; son retrait et l'arrivée des deux autres suivent par `token.remove` et `token.add`), `phoenix` (elle renaît).
Depuis la même date, pour Imperium Maledictum : `mutation`, `possession` et `exorcism` (`ref` : le possédé), `reveal` (une créature déjà posée se révèle)
et `vanish` (elle se fond dans l'ombre ; le MJ retire ensuite le pion lui-même).
Depuis le 27/12/2026, pour L'Ombre du Seigneur Démon : `sunburn` (le soleil la brûle), `void-step` (Pas du Vide), `manifest`, `unseen` (invisibilité), `intangible`,
`trample` (`targets` : ceux qu'elle piétine ; aussi « Se cabrer » de Warhammer) et `swallow` (`targets` : la proie avalée).
Le même jour, pour L'Appel de Cthulhu : `gust` (bourrasque, `targets` : ceux qu'elle bouscule), `shapeshift` (métamorphose ; le MJ change ensuite le portrait) et `mind-assault`
(`targets` : la victime). Le pion revient toujours entier à sa case. Pas de `damage` : les Blessures arrivent par `fx.wound`. Réseau : `fx { kind: 'trait', … }`. Les attaques naturelles passent par
`fx.attack` (§9.3), qui dit aussi si elles portent.

### 9.7 Points (révision du 24/12/2026)

`fx.point { ref, point, targets? }`, avec `point` : `fortune` et `fate` (un point dépensé), `momentum` et `momentum-lost` (Élan gagné,
perdu), `rally` (`targets` : les alliés ralliés), `corruption` (gagnée par un PJ ; jamais envoyée
pour un PNJ), `destiny` et `destiny-burnt` (26/12/2026 : point de Destin dépensé ou brûlé hors de Warhammer, une pièce au lieu de la
comète à deux queues). Depuis le 27/12/2026, pour L'Ombre du Seigneur Démon : `madness` (Folie gagnée) et les douze résultats de la table de démence
(`madness-death`, `madness-catatonia`, `madness-self-harm`, `madness-horror`, `madness-disgust`, `madness-visions`, `madness-violence`, `madness-panic`,
`madness-confusion`, `madness-rage`, `madness-resolve`, `madness-revelation`) ; `blight` (Corruption gagnée) et `dark-mark` (Marque des ténèbres), pour un
PJ seulement ; `doom-death`, `doom-dying`, `doom-recovered` (issue du jet de destinée). Le même jour, pour un
investigateur de L'Appel de Cthulhu : `sanity` (Santé mentale perdue), `sanity-major` (5 points ou plus d'un coup), `insanity-temporary`,
`insanity-indefinite` et `insanity-permanent` (folie temporaire, persistante, permanente ; elle remplace alors la perte). Aucun chiffre ne part. Réseau : `fx { kind: 'point', … }`.

### 9.8 Annulation (révision du 26/12/2026)

`fx.undo { wounds?: [{ ref, hpLost }], deaths?: [ref], impactId? }`, envoyé une fois quand le MJ **annule** une commande dans l'outil
MJ, avant les `token.*` qui rétablissent l'état. Un champ vide est omis ; un message vide ne part pas.

| Champ | Sens | Effet sur la carte |
|---|---|---|
| `wounds` | les PV rendus à chaque pion | la dernière tache laissée sur ce pion par une blessure de **ce même `hpLost`** s'efface |
| `deaths` | les pions revenus en vie | la flaque de leur dernière mort s'efface |
| `impactId` | le `queryId` du point d'impact (§10.1) du sort annulé | le cercle validé pour cette demande quitte la table, s'il y est encore |

- Une annulation n'émet ni `fx.wound` ni `fx.death` : défaire un soin ne fait pas saigner.
- La tablette ne montre pas comme un soin les PV rendus par une annulation.
- La carte ignore une trace qu'elle n'a pas ou plus. Sa mémoire des traces et des cercles se perd à son rechargement.
- Rétablir rejoue la blessure comme un coup ordinaire, sans reposer le cercle.
- Réseau : `fx { kind: 'undo', tokenId, of: 'wound'|'death', hpLost? }` par trace, sauf pour un pion caché ; le cercle part par `template.remove`.

### 9.9 Actions sans coup porté (révision du 26/12/2026)

`fx.action { ref, action, targets?, facing?, progress? }`, envoyé une fois, quand l'action est **appliquée** ; jamais à l'annulation ni au
rétablissement. Mêmes règles de visibilité et de `targets` que `fx.spell` (§9.4), sans `damage`. Ajout compatible : la version reste 3, une carte plus
ancienne ignore le message.

| `action` | Moment, côté outil Warhammer | Précisions |
|---|---|---|
| `aim` | Visée déclarée | `targets` : la cible visée |
| `reload` | Test de recharge, réussi ou raté | `progress: { before, gain, total }` : DR déjà cumulés, gain de ce Test, total demandé ; entiers, `before + gain ≤ total`. Absent ou malformé : pas de jauge, des cartouches se rangent dans le chargeur (Imperium) |
| `cover` | la position « À couvert » est donnée à un combattant | |
| `pavise` | seconde Action de mise en place du Pavois | `facing` : `north`, `south`, `east`, `west`, côté protégé |
| `guard` | Action défensive | |
| `disengage` | Désengagement réussi | `targets` : les adversaires quittés |
| `flee` | Fuite, d'un combattant Brisé ou non | |
| `intimidate` | Test d'Intimidation, réussi ou raté | `targets` : ceux qui gagnent Peur |
| `aid` | Imperium : aide à un allié | `targets` : l'allié aidé |
| `initiative` | Imperium : prise d'initiative | |
| `first-aid` | premiers soins (Imperium), mourant stabilisé (L'Ombre) | `targets` : le blessé |
| `rite` | Imperium : rite binaire | `targets` : le bénéficiaire, s'il est connu |
| `epic` | L'Ombre : action épique d'une créature | |
| `reload-bolt` | L'Ombre : arbalète rechargée | sans jauge |
| `noosphere` | Imperium : connexion à la Noosphère, duel noosphérique | `targets` : les autres participants reliés |

⛔ **La carte ne déplace aucun pion** : un désengagement ou une fuite se dessine sur place, le MJ bouge le pion. Réseau :
`fx { kind: 'action', levelId, from: Cell, action, targets?: [{ cell }], facing?, progress? }`, jamais de `ref`.

## 10. Retours de la carte vers l'outil MJ

| Message | Payload | Effet dans l'outil MJ |
|---|---|---|
| `map.placed` / `map.unplaced` | `{ ref, levelId }` | Indicateur « posé » sur le participant, et liste « à poser ». |
| `map.adjacency` | `{ pairs: [[refA, refB], …] }` (camps opposés seulement : PJ et alliés contre ennemis, un neutre n'est engagé avec personne ; pions morts exclus) : liste **complète** du plateau, envoyée à chaque fin de déplacement | **Suggestion** d'engagement, jamais automatique : le MJ accepte ou ignore. |
| `map.distance` | Réponse à `mj.distanceQuery { fromRef, toRef, queryId }` : `{ queryId, cells }` (la carte ne connaît pas les mètres ; diagonale = 1,5 case, voir §14 ; distance entre les cases les plus proches des deux emprises ; `cells: null` si un des pions n'est pas posé ou s'ils sont sur des étages différents, l'outil MJ laisse alors la saisie au MJ) | Portée préremplie : l'outil MJ convertit les cases selon le §4 (×2 m pour un tir, 1 m par case pour un sort, une prière ou un talent). |
| `map.ran` | `{ ref }` quand un pion lié termine un déplacement dont le trajet dépasse sa Marche (`speedCells`), donc a couru, une fois par déplacement | Le participant a utilisé son Action du Tour pour courir. Jamais envoyé pour un déplacement à la Marche ni pour un pion non lié. |
| `map.turnReset` | `{ ref }` à chaque annulation du mouvement du tour d'un pion lié (le pion revient à sa case et à son étage de début de tour), que l'annulation vienne de la tablette ou de l'écran MJ, une fois par annulation ; toujours émis par l'onglet gm.html (révision du 22/11/2026, version 2) | Si `ref` est le participant actif, pendant son Tour : l'outil MJ rend l'Action du Tour **si une Course signalée par la carte** (`map.ran`) l'a dépensée et que rien d'autre ne l'a dépensée depuis, remet à zéro le déplacement du Tour et retire la proposition de Course encore ouverte ; une seule commande annulable. Sans effet si `ref` n'est pas l'actif ou hors combat ; idempotent : un second `map.turnReset` ne rend rien de plus. Jamais envoyé pour un pion non lié. |

À chaque `mj.snapshot` reçu, Map Display remet à zéro ce qu'elle a annoncé, puis renvoie un `map.placed` pour chaque pion réellement posé. L'outil MJ vide donc sa liste des pions posés quand il envoie un instantané (réponse à `map.hello`) et quand la liaison passe à « déconnectée » : la liste se remplit aussitôt avec les placements exacts, sans indicateur « posé » périmé.

L'outil MJ envoie aussi `mj.engagements { pairs }`, à chaque changement et à chaque instantané, même avec `pairs: []` quand il n'y a aucun engagement, pour que la carte efface les traits périmés. Map Display les affiche en traits fins **sur l'écran MJ seulement**, jamais sur la tablette.

L'outil MJ envoie aussi `mj.turn { ref }` (révision du 21/11/2026) : la `ref` du pion du participant actif, `null` hors tour ou si l'actif n'est pas dans la scène. Il part à chaque changement de tour et **toujours** dans l'instantané. Map Display cerne ce pion d'un halo **sur l'écran MJ seulement**, jamais sur la tablette ; une monture fusionnée (§8.1) se trouve par `rider.ref`. Le tour n'est pas persisté, **republié vers la tablette** (`turn.select`, révision du 22/11/2026 — **à reporter dans la copie du dépôt outil MJ**).

**Ordre du tour et round (révision du 06/12/2026, ajout compatible).** `mj.turn` gagne deux champs facultatifs, partis **dans le même message** que `ref` : `order`, la liste des `ref` des participants **dans l'ordre du tour** — y compris ceux qui seraient masqués ou non posés sur la carte, c'est la carte qui filtre ce que voient les joueurs — et `round`, le numéro du round (entier ≥ 1) quand le jeu le connaît. Le message part à chaque changement de l'un des trois (`ref`, `order` ou `round`) et **toujours** dans l'instantané. Un jeu qui ne fournit pas l'ordre n'envoie pas `order` : la carte n'affiche alors aucune frise. Une carte plus ancienne ignore ces deux champs. La carte les **republie vers la tablette** dans `turn.select` étendu `{ tokenId, spentCells?, order?, activeIndex?, round? }`, où un `null` de `order` marque un cartouche « ? » pour un pion non PJ masqué, non posé, sur un autre étage ou hors de la vision des PJ.

### 10.1 Point d'impact d'un sort de zone (version 3, révisions du 23/11/2026 et du 27/11/2026)

Le MJ lance un sort de zone dans l'outil MJ et vise son point d'impact sur la carte. ⭐ **Le visé se fait en deux temps** (révision du 27/11/2026) : le clic du MJ **pose** le gabarit du sort sur la table, où les joueurs le voient, et ne répond rien ; le MJ le replace autant qu'il veut ; une **validation** envoie l'unique réponse. La carte renvoie alors la case retenue et les pions liés pris dans le rayon ; l'outil MJ les précoche comme cibles et le MJ peut en décocher.

⛔ Ce que ce choix coûte, et qui est assumé : les joueurs voient le MJ chercher son centre, donc l'intention du sort avant qu'il ne soit résolu. C'est le but — la table doit pouvoir dire « ça prend aussi le pilier » avant les dés, pas après.

| Message | Sens | Payload | Effet |
|---|---|---|---|
| `mj.impactQuery` | outil → carte | `{ queryId, label, radiusCells, casterRef }` : `queryId` texte ou nombre, unique par demande ; `label` court (nom du sort, 40 caractères au plus) ; `radiusCells` nombre ≥ 0, rayon en cases selon l'échelle des sorts (§4 : 1 m = 1 case), surpuissance comprise ; `casterRef` `ref` du lanceur ou `null` | L'écran MJ passe en mode « point d'impact » : bandeau « Point d'impact : `label` · rayon N cases — clique une case ; Échap annule », aperçu du cercle sous le pointeur. Étage : celui du lanceur s'il est posé (`casterRef`, monture fusionnée par `rider.ref`), sinon l'étage affiché. Une nouvelle demande remplace la précédente, qui reçoit `map.impact { queryId, cancelled: true }` et dont le cercle quitte la table. Tant que rien n'est posé, la tablette n'en voit rien : ni bandeau, ni aperçu. |
| `map.impact` | carte → outil | Validation : `{ queryId, levelId, cell, refs }` ; `cell` est la case du centre du gabarit **au moment de la validation** (et non celle du premier clic), dans les coordonnées entières de la carte, **opaque pour l'outil MJ** (il ne l'interprète pas) ; `refs` liste sans doublon des `ref` des pions liés de cet étage dont l'emprise a au moins une case à une distance ≤ `radiusCells` de cette case (géométrie du §14 D4, comme `map.distance`), pions cachés et morts compris, calculée à la validation elle aussi ; une monture fusionnée donne sa `ref` et `rider.ref`. Abandon (Échap, ou demande remplacée) : `{ queryId, cancelled: true }`. Une seule réponse par demande, toujours émise par l'onglet gm.html. ⚠ **L'outil MJ attend donc plus longtemps qu'en version 3 initiale** : le temps que le MJ soit satisfait de son cercle. Rien ne borne ce délai, et l'absence de réponse n'est pas une panne | L'outil MJ ignore un `queryId` qu'il n'attend plus. Sinon il précoche comme cibles du sort les participants **actifs** de la rencontre dont la `ref` figure dans `refs` (les autres `ref` sont ignorées), garde tout décochable, et note le point d'impact ; `refs: []` = sort sur une case sans personne. `cancelled` : l'outil MJ revient au choix manuel des cibles. |
| `mj.impactCancel` | outil → carte | `{ queryId }` | L'outil MJ n'attend plus (panneau du sort fermé, autre sort, résolution effacée) : la carte quitte le mode « point d'impact » sans répondre, et le cercle en cours de visé quitte la table. Sans effet si `queryId` n'est pas la demande en cours. |

**Le gabarit, du premier clic à la validation.** Le cercle posé est un **gabarit cercle ordinaire** (calque `templates`), centré sur la case, du rayon demandé, `visibleToPlayers` vrai dès la pose. Il se replace d'un clic sur une autre case ou au glisser, et **s'accroche au centre de la case** au relâchement : un point d'impact désigne une case, et ce que les joueurs voient ne doit pas diverger de la case répondue. Comme pour tout geste du MJ, rien n'est publié pendant le glisser avant le relâchement. Les gestes de validation et d'abandon de l'écran MJ : **Entrée** ou le bouton « Valider · Entrée » du bandeau valident ; **Échap** ou « Ranger » abandonnent.

⛔ **Un abandon retire le cercle de la table**, chez le MJ comme sur la tablette : Échap, demande remplacée, `mj.impactCancel`, déconnexion. Un cercle rouge laissé après un sort abandonné ferait croire à un sort lancé. Après une **validation**, au contraire, le gabarit reste et le MJ l'efface comme tout gabarit ; annuler le sort dans l'outil MJ le retire aussi (§9.8).

Rien n'est persisté **par la liaison**, rien n'est rejoué, rien ne passe dans l'instantané : à la déconnexion, une demande en cours est perdue des deux côtés, l'outil MJ revient au choix manuel et la carte quitte le mode. ⚠ Le gabarit, lui, est un gabarit ordinaire, donc persisté comme les autres : un F5 du MJ pendant un visé perd la demande et **laisse le cercle** sur la table, que le MJ efface à la main. Un pion non lié n'est jamais dans `refs`.

### 10.2 Auras autour d'un pion (révision du 23/12/2026, ajout compatible)

Le MJ déclare une aura sur un participant dans l'outil MJ ; la carte la dessine autour de son pion. L'outil MJ décide de ce qu'est l'aura (nom, rayon, nature, durée) ; la carte décide d'où elle est et de ce qui s'en voit. La carte ne compte pas les rounds : c'est l'outil MJ qui annonce la fin.

| Message | Sens | Payload | Effet |
|---|---|---|---|
| `mj.aura` | outil → carte | `{ auraId, ref, label, radiusCells, kind, obscures?, fixed? }` : `auraId` texte non vide, unique et stable pour cette aura ; `ref` du participant ; `label` 40 caractères au plus ; `radiusCells` nombre > 0, **rayon** en cases à l'échelle des sorts (§4 : 1 m = 1 case) ; `kind` = `'zone' \| 'light' \| 'darkness'` ; `obscures` = `'partial' \| 'total'`, lu pour `darkness` seulement, `total` par défaut ; `fixed: true` = l'aura reste où elle a été déclarée, absent = elle suit le pion (sans effet pour `light`, toujours portée) | Pose l'aura. Idempotent par `auraId` : le même message rejoué ne change rien, un contenu différent met l'aura à jour. |
| `mj.auraEnd` | outil → carte | `{ auraId }` | Retire ce que la carte a posé pour `auraId`. Sans effet si l'aura est inconnue. |
| `mj.snapshot` | outil → carte | gagne `auras`, facultatif : la liste **complète** des auras en cours, chacune comme le payload de `mj.aura` | La carte pose celles qui manquent et retire celles qui n'y sont plus (finies pendant que la carte était fermée). Champ absent (outil plus ancien) : aucune aura n'est touchée. |

- **`zone` et `darkness`** : un gabarit cercle d'identifiant `aura:<auraId>`, attaché au pion (G-7, `attachedTo`), ou posé libre au centre du pion si `fixed`. `darkness` lui donne `obscures`. Il voyage vers la tablette par `template.place` et `template.remove`, sans événement réseau nouveau, et se voit selon les règles des zones attachées : pion caché, aura cachée. Une aura `fixed` déclarée sur un pion caché est posée invisible des joueurs.
- **`light`** : la carte règle `emitsLight` sur le pion et retient la lumière d'avant (torche ou rien), qu'elle rend à la fin. Si le MJ a changé la lumière du pion entre-temps, elle reste comme il l'a mise. Plusieurs auras de lumière sur un même pion : la plus grande éclaire ; une torche qui porte plus loin n’est pas réduite.
- **Pion pas encore posé** : l'aura attend, et se dessine quand le MJ pose le pion. Une monture fusionnée (§8.1) se trouve par `rider.ref` : son aura entoure le pion du cavalier.
- **Le MJ garde la main sur la carte** : une aura qu'il y efface ou y détache n'est pas remise dans son dos tant que la liaison dure. Après un rechargement de la carte, l'instantané fait foi : une aura effacée mais toujours en cours dans l'outil MJ revient.
- **Déconnexion** : les auras restent dessinées ; l'instantané suivant remet tout d'accord.
- Un message malformé ne produit rien.

## 11. Amendements de Map Display couverts par ce contrat

1. **Manifeste** (`ARCHITECTURE.md` §1) :
   - module de liaison côté app MJ, par exemple `js/app/mjLink.js` ;
   - rendu des effets : `js/render/layers/fx.js` (calque `fx`, entre `tokens` et `fog`) et les images `assets/fx/*.webp` (lot L4, 05/11) ;
   - icônes `fatigued` et `tainted` ;
   - copie de ce contrat dans `docs/`.
2. **Type `Token`** : `link`, `runCells`, `visionSource`, `markerLevels`, `rider`, `dead`, `deathCause`, `camp`, `formImageUrl` (13/11/2026), avec leur validation dans `schema.js` et leur normalisation.
3. **`ALLOWED_TOKEN_PATCH_KEYS`** : `imageUrl` devient modifiable pour un pion lié ; `mounted` reste à écrivain unique (`setTokenMounted`), désormais appelé par la liaison.
4. **Vision** : la source de vision devient `visionSource`. Pour un pion non lié, elle vaut par défaut `kind === 'pc'`, donc sans changement de comportement.
5. **Q7 rouverte** : ajout de `fatigued` (Exténué) et `tainted` (Souillé) aux marqueurs, avec leurs libellés, catégories et icônes ; chiffre de niveau sur le badge.
6. **Rendu** :
   - deux anneaux et médaillon pour le pion monté ;
   - médaillon des pions liés (lot P2, 06/11, étude E1 variante B) : personnage sur fond émaillé dans un cerclage, fenêtre à 69 % et dans la case ; PJ et monture d'un PJ en bronze teinté de `color` (à défaut, teinte du camp), allié étain à laurier, ennemi fer à pointes, neutre bronze ; mort en cerclage gris ; sous 36 px à l'écran, repli sur le disque simple. Le liseré choisi à la main (`borderColor`) ne compte plus sur un pion lié. Images `assets/medaillons/*.webp`, module `js/render/medallion.js` ;
   - disque de camp avec initiales pour un pion sans image ;
   - rendu « mort » ;
   - second palier (Course) dans la zone de trajet préparé : la Marche en aplat, la Course en anneau extérieur hachuré à bordure pointillée ; au-delà de la Marche le trajet change de style et l'étiquette « Course : Action utilisée » s'affiche à l'arrivée, sur les deux écrans ; le budget d'un pion lié va jusqu'à `runCells` ;
   - effets `fx.*` et tache de sang ;
   - traits d'engagement sur l'écran MJ seulement.
7. **Événements réseau** (CdC §7) : republication vers la tablette des états liés et des effets éphémères, et fusion et séparation des pions de monture.
8. **Verrous d'interface** : sur un pion lié, les contrôles des champs détenus par l'outil MJ sont grisés, sur le panneau MJ comme sur la tablette.
9. **Pose armée** du cavalier au démontage, et contrôle d'adjacence à la remonte.
10. **Point d'impact** (version 3, révisions du 23/11/2026 et du 27/11/2026, §10.1) : mode « point d'impact » de l'écran MJ (bandeau, aperçu du cercle, clic qui pose le gabarit, replacement au clic et au glisser accroché à la case, bouton « Valider · Entrée » du bandeau, Entrée, Échap), réponse `map.impact` à la validation, retrait du gabarit à l'abandon ; les fichiers neufs qu'il exige (module, tests) entrent au manifeste.
11. **Mémoire des cases** (révision du 24/11/2026, §7) : la carte retient la place d'un pion lié retiré et l'y repose s'il revient avec le même `ref` ; champ de campagne et fichiers neufs éventuels au manifeste.
12. **Attaque** (révision du 27/11/2026, §9.3) : la ligne de `fx.js` au manifeste devient « effets de blessure, de mort et d'attaque » ; nouvel événement `attack` au CdC §7 ; les dessins des cinq issues et les fichiers neufs qu'ils exigent (images, module, tests) entrent au manifeste. ⛔ Le **vocabulaire visuel** des cinq issues n'est pas arbitré : il s'éprouve à la table.

## 12. Changements côté outil MJ

- Module de liaison qui écoute `Bus.on('combat')`, relit le store, calcule les `token.state` qui ont changé et les émet. Il gère aussi l'appairage, le battement et l'instantané complet.
- Champ image sur le profil, avec import, recadrage et compression à 24 Kio au plus.
- Calcul des portées effectives en cases, de `visionDim`, de `health` et du `maxHp` des PJ persistants.
- Détection des blessures (baisse de PV) et de la cause de mort.
- Montures : `mount.request`, `mount.split`, et le message « rapprochez… ».
- Interface :
  - indicateur « carte connectée » ;
  - indicateur « posé » et liste « à poser » ;
  - suggestions d'engagement ;
  - distance préremplie ;
  - liste des PJ (`mj.roster`) pour la liaison durable ;
  - point d'impact d'un sort de zone choisi sur la carte (§10.1, version 3).

## 13. Ordre de construction

1. **Socle** : transport, appairage, resynchronisation, identité et liaison des PJ, `token.add` et `token.state` (PV, santé, états, niveaux, taille, portées, vision, mort sans animation), cycle de vie (§7), verrous.
2. **Images** : champ du profil, compression, disque de camp et initiales.
3. **Montures** : fusion et séparation, deux anneaux, médaillon, pose armée, adjacence.
4. **Effets** : gerbe, tache, six morts, déduction des causes.
5. **Retours de la carte** : posé et à poser, adjacences, distance, traits d'engagement.

## 14. Points laissés ouverts (à trancher au lot concerné)

- **Mesure des distances** (lot 5) : **tranché le 05/11 (D4)**. On reprend la géométrie de Map Display (`SquareGrid.distance`, coût octile) : orthogonale 1 case, diagonale 1,5 case, comme la règle de mesure et la zone de déplacement. `cells` peut donc valoir une demi-case (3 cases en diagonale = 4,5 cases = 9 m pour un tir, 4,5 m pour un sort). En hexagone, la distance hexagonale. Adjacence (`map.adjacency`, montures) : les 8 cases voisines, diagonales comprises.
- **Machine de jeu** : Map Display se joue côté MJ sur le Mac. L'outil MJ doit être ouvert **dans le même navigateur de la même machine**.
- **Interface d'import d'image** (lot 2) : emplacement dans l'éditeur de profil, et possibilité d'importer en masse pour le bestiaire.
