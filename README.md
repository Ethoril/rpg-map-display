# RPG Map Display

Une carte tactique pour jouer au jeu de rôle **autour d'une vraie table**. Le meneur de jeu (MJ) pilote depuis son ordinateur ; les joueurs déplacent leurs personnages sur une tablette partagée, que l'on peut projeter sur une télévision. Chacun ne voit que ce que son groupe voit.

Tout se passe dans le navigateur, en français.

**[Essayer la démonstration des effets](https://ethoril.github.io/rpg-map-display/demo.html)** (sans compte, rien n'est enregistré) · [Nouveautés](#nouveautés) · [L'installer chez soi](#linstaller-chez-soi)

![La vue des joueurs : l'ordre du tour en haut, les personnages éclairés, le reste de la salle dans le noir](docs/images/vue-joueurs.webp)

## À quoi elle sert

Les tables virtuelles sont en général faites pour jouer à distance : une fiche, des dés et une messagerie pour chaque joueur. Ici, tout le monde est dans la même pièce. La carte ne garde que ce qui manque à une table physique :

- **Le brouillard et la vue** : les murs, les portes et l'obscurité cachent ce que les personnages ne voient pas.
- **Le mouvement** : les cases accessibles s'affichent, le chemin se prépare avant d'être validé.
- **Le spectacle** : flèches, sorts, blessures et morts se voient à l'écran.

Il n'y a volontairement ni fiche de personnage, ni lancer de dés, ni messagerie.

## Comment ça marche

Le MJ ouvre une table et reçoit un **code de cinq caractères**. On le saisit sur la tablette, et les deux écrans restent synchronisés.

### Côté joueurs

L'écran ne montre que la carte. Tout se fait au doigt :

| Geste | Effet |
|---|---|
| Toucher son personnage, puis des cases | Prépare un trajet, étape par étape |
| Retoucher l'arrivée | Valide le déplacement |
| Toucher hors de la zone | Annule le trajet |
| Double toucher, sans personnage choisi | Attire l'attention sur un point de la carte |
| Glisser | Déplace la vue, jamais un pion |

Un bouton apparaît près d'une porte ou d'un escalier. Un autre annule le mouvement du tour. Le bouton « ? » ouvre une aide illustrée.

### Côté meneur

![La vue du meneur : outils à gauche, carte complète au centre, liste des pions à droite](docs/images/vue-mj.webp)

- **Cartes** à cases carrées ou hexagonales, à un ou plusieurs étages, avec fond fixe ou animé. Elles viennent d'une image ou d'un fichier **UVTT** (format d'échange des logiciels de cartographie), qui apporte aussi murs, portes et lumières.
- **Brouillard** calculé selon la vue des personnages, à révéler ou masquer au pinceau si besoin.
- **Lumières** : jour ou nuit, lampes posées sur la carte, torches portées par les pions.
- **Pions** : bibliothèque, création à partir d'une image, points de vie, 26 marqueurs d'état, réserve pour les pions hors du plateau.
- **Outils de table** : zones d'effet (cercle, cône, ligne), mesure, dessin à main levée, signal, partage d'une image avec les joueurs.

Une règle guide l'ensemble : **rien ne se déplace dans le dos de personne**. Changer d'étage, importer une carte ou emprunter un escalier ne fait jamais basculer l'écran des autres sans un geste explicite.

### Avec l'outil MJ

La carte fonctionne seule. Elle peut aussi se relier à l'[Outil MJ](https://github.com/Ethoril/Outil-MJ-Warhammer), qui gère les règles de Warhammer, de L'Appel de Cthulhu, d'Imperium Maledictum et de L'Ombre du Seigneur Démon.

L'outil décide alors de **ce qu'est** un pion : nom, points de vie, états, portées. La carte décide d'**où il est** et de qui le voit. Attaques, sorts et ordre du tour s'affichent tout seuls sur la tablette. Les deux pages doivent être ouvertes dans le même navigateur ; l'échange est décrit dans le [contrat de liaison](docs/CONTRAT-LIAISON-OUTIL-MJ.md).

## À savoir avant de l'utiliser

- C'est un **projet personnel**, écrit pour une table précise. Il est public, mais sans assistance ni garantie de stabilité.
- Sur le site publié, **les parties sont réservées aux comptes de l'auteur**. La démonstration est ouverte à tous ; pour jouer, il faut installer sa propre copie.
- Le matériel visé est un ordinateur pour le MJ et une tablette Android d'environ onze pouces pour les joueurs. Le reste n'est pas garanti.

## Nouveautés

Le site est publié en continu, sans numéro de version.

### Décembre 2026

- **Effets visuels** : armes, sorts, prières, blessures et morts animés sur la tablette, pour les quatre jeux de l'outil MJ. Une page de démonstration permet de les essayer.
- **Ordre du tour** affiché en haut de l'écran des joueurs. Un adversaire hors de vue y reste masqué par un « ? ».
- **Auras et ténèbres** attachées à un pion, qui le suivent dans ses déplacements.
- **Dessin** à main levée par le MJ.
- **Étages empilés** et variantes d'une même carte (jour, nuit, décor).
- **Reprise hors ligne** : une partie jouée sans réseau se partage au retour de la connexion.

### Novembre 2026

- **Liaison avec l'outil MJ** : pions, états, montures et morts mis à jour automatiquement.
- **Tour de jeu** : mouvement limité au tour en cours, avec annulation ; portes et escaliers par bouton.
- **Bibliothèque d'images** de près de mille pions.
- Attaques et sorts de zone visibles sur la carte.

### Octobre 2026

- Trajets préparés étape par étape, avec validation avant de bouger.
- Vue du MJ et outil de préparation des cartes refaits.
- Partage d'image avec les joueurs, pions montés, exemplaires numérotés.

### Été 2026

- **Septembre** : lampes à allumer et à déplacer, vision dans le noir.
- **Août** : brouillard, portes, murs, zones d'effet, marqueurs d'état, étages, cases hexagonales, fonds animés, éclairage de jour et de nuit.
- **Juillet** : première version, avec cartes, pions, déplacements et synchronisation.

## L'installer chez soi

Il faut [Node.js](https://nodejs.org/) 24 et [pnpm](https://pnpm.io/). Le site lui-même est statique : aucune compilation.

```bash
git clone https://github.com/Ethoril/rpg-map-display.git
cd rpg-map-display
pnpm install
pnpm run serve
```

L'accueil s'ouvre sur <http://127.0.0.1:4173/>. Telle quelle, la copie est branchée sur le projet Firebase de l'auteur et demande son compte : il faut donc choisir l'un des deux réglages ci-dessous.

**Sur un seul appareil**, retirez la configuration de [firebase-config.js](firebase-config.js) : la carte passe en mode local, sans compte.

**Pour synchroniser deux appareils**, créez un projet [Firebase](https://firebase.google.com/) avec la connexion Google, Firestore et Realtime Database, puis :

1. remplacez la configuration de [firebase-config.js](firebase-config.js) par la vôtre ;
2. remplacez les adresses autorisées dans [firestore.rules](firestore.rules) et [database.rules.json](database.rules.json) ;
3. déployez ces règles sur votre projet.

**Pour ajouter vos cartes**, `pnpm run maps:tool` lance l'outil de préparation (sous Windows, un double-clic sur `outil-cartes.cmd` suffit). Il convertit images et fichiers UVTT, place les escaliers et fabrique les pions. Le principe est expliqué dans [docs/MAPS-UVTT.md](docs/MAPS-UVTT.md). La bibliothèque d'images de pions et certaines cartes sont hébergées à part, derrière le compte de l'auteur : une copie ne les reçoit pas.

## Sous le capot

JavaScript natif sans framework, dessin en Canvas 2D, synchronisation par Firebase. L'ordinateur du MJ fait autorité sur la vue, le brouillard et la sauvegarde.

| Dossier | Contenu |
|---|---|
| `js/grid/`, `js/movement/`, `js/vision/` | Cases, déplacements, champ de vision et brouillard |
| `js/render/` | Dessin de la carte, des pions et des effets |
| `js/ui/`, `js/input/` | Panneaux, gestes tactiles |
| `js/transport/`, `js/state/` | Synchronisation et état de la partie |
| `scripts/` | Serveur local, préparation des cartes, publication |
| `tests/` | Tests de logique et parcours dans un navigateur |

Vérifications avant une modification (l'installation du navigateur ne se fait qu'une fois) :

```bash
pnpm exec playwright install chromium
pnpm run typecheck
pnpm run test:unit
pnpm run test:e2e
```

Pour aller plus loin : [cahier des charges](docs/CAHIER-DES-CHARGES.md), [architecture](docs/ARCHITECTURE.md), [conventions](docs/CONVENTIONS.md), [choix techniques](docs/STACK.md) et [état du projet](docs/ETAT.md).

## Droits et crédits

- **Code** : aucune licence n'est déclarée. Il est lisible, mais sa réutilisation demande l'accord de l'auteur.
- **Icônes d'état** : [game-icons.net](https://game-icons.net), sous licence CC BY 3.0. Auteurs et détails dans [attributions.html](attributions.html).
- **Cartes et pions** : achetés sous licence ou créés par l'auteur, qui répond de leur diffusion ici. Ils ne sont pas libres de réutilisation.
- **Jeux cités** : projet de fan, non officiel, sans lien avec leurs éditeurs.
