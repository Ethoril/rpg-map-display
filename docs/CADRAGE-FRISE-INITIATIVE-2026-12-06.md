# Cadrage frise d'initiative sur la tablette des joueurs — 06/12/2026

> **Statut : cadré, rien n'est codé, contrat non modifié.**
> ✅ **Tranché le 06/12/2026** par le mainteneur (cartes de décision) : **D1 a, D3 a, D4 b, D5 b,
> D6 a, D7 a**. D2 retenue en option (a) par le coordinateur du projet (point technique). D3 a :
> on étend `turn.select`, aucun événement nouveau ; comme pour G-7 et G-8, l'extension s'inscrit
> au §7 du cahier des charges **au premier lot**, avec le code, pour que le CdC ne décrive pas un
> protocole qui n'existe pas encore.
> Demande du mainteneur (David, 06/12/2026, verbatim) : ⭐ « il faut prévoir la
> possbilité d'un cartouche avec un ? quand c'est au tour d'un pnj/ennemi que les joueurs ne
> voient pas ».

## 1. Le besoin

### 1.1 Ce qui existe aujourd'hui

L'outil MJ calcule l'ordre du tour et n'envoie à la carte que `mj.turn { ref }` — la `ref` du
participant actif, `null` hors tour ou si l'actif n'est pas dans la scène (révision du
21/11/2026). La carte cerne ce pion d'un halo **sur l'écran MJ seulement**, jamais sur la
tablette, et republie le tour vers la tablette par `turn.select { tokenId, spentCells? }`
(amendement du CdC du 22/11/2026) : la tablette sait ainsi quel PJ est manipulable, mais
**n'affiche rien**. Aucun ordre de tour ne traverse la liaison aujourd'hui : pas de liste, pas de
rang, pas de frise.

### 1.2 Ce que les joueurs vivent à la table

La tablette est un appareil partagé, posé sur la table et casté vers la TV. Quand le tour passe
à un PNJ ou un ennemi, les joueurs ne voient aucune transition : le halo existe côté MJ, la
tablette reste muette. Ils ne savent ni qui agit, ni où en est l'ordre du combat.

### 1.3 La forme visée

Une **frise de portraits dans l'ordre du tour**, le combattant actif surligné, avec une légende
« Tour de X ». Inspiration : la capture envoyée par le mainteneur le 06/12/2026, cartes portrait
alignées, l'actif à gauche, « Tour de PERCEVAL… » au-dessus. Un portrait par participant, pas de
fiche, pas de règle. La capture montre aussi une **jauge latérale** sur chaque carte : elle n'est
pas retenue ici ; si elle revient, elle suivra la visibilité déjà en place sur les pions (chiffres
de PV pour les PJ, état de santé pour les autres, contrat §4).

### 1.4 La demande du mainteneur

Verbatim (06/12/2026) : « il faut prévoir la possbilité d'un cartouche avec un ? quand c'est au
tour d'un pnj/ennemi que les joueurs ne voient pas ». La frise doit donc annoncer le tour d'un
invisible **sans le révéler** : un cartouche « ? » à la place du portrait, légende « Tour de ? »
(voir D4). C'est le point de départ de ce cadrage ; tout le reste en découle.

## 2. Ce qui est déjà réglé par les règles du projet

Aucune décision à prendre ici : ces points sont posés par le contrat de liaison, le CdC et
CLAUDE.md, et s'imposent à la frise telle quelle.

- **L'outil MJ envoie l'ordre, la carte filtre ce que les joueurs voient.** Règle du contrat :
  l'outil décide ce qu'est un pion, la carte décide où il est et ce qui est vu. Un champ ou un
  message optionnel additif est un changement compatible, la version du protocole reste **3**
  (précédents : `mj.turn` le 21/11/2026, `fx.attack` le 27/11/2026). Seul un changement de
  protocole (comme `map.turnReset` → v2) ferait monter la version.
- **La carte est publiée avant l'outil.** Un champ que l'ancien outil n'envoie pas est ignoré
  sans casse : la frise côté carte peut donc être livrée la première.
- **Un jeu qui ne fournit pas l'ordre n'envoie rien, et aucune frise n'apparaît.** `order`
  absent = pas de frise, pas d'affichage résiduel (D2).
- **Les participants morts suivent ce que l'outil envoie.** S'il les inclut dans `order`, la
  frise les montre ; s'il les retire, ils disparaissent. La carte ne tranche pas la mort.
- **Rien ne se déplace dans le dos de personne** (règle 4 de CLAUDE.md) : la frise est un
  affichage, elle ne déplace aucun pion, ne change aucun étage, ne touche aucune position.
- **Lecture seule sur la tablette** : aucun geste, aucun tap à effet, sauf si une décision de
  §3 en décide autrement. La règle Zero-UI de la vue joueurs n'admet qu'un overlay transitoire
  (CLAUDE.md, CdC) — D7 discute précisément de cet endroit.

## 3. Décisions à trancher

Chaque décision liste ses options, la **recommandée en premier** et marquée « (recommandé) »,
avec une ligne de conséquence par option. Le choix retenu est noté en tête de chaque décision.

### D1 — Le non-objectif « ni initiative » du CdC

✅ **Tranché le 06/12/2026 : (a).** Le CdC sera amendé au premier lot.

Le CdC (ligne 51) liste « ni initiative » parmi les non-objectifs. La frise ne calcule rien :
elle affiche ce que l'outil envoie.

- **(a) (recommandé)** Amender le CdC en « l'ordre se calcule dans l'outil MJ, la carte ne fait
  que l'afficher ». — Conséquence : le non-objectif devient « ni calcul d'initiative », la
  frise entre dans le périmètre sans aucun calcul côté carte.
- **(b)** Garder le CdC tel quel et abandonner l'idée. — Conséquence : aucune frise, la demande
  du 06/12/2026 reste sans réponse.

### D2 — Le message outil → carte

✅ **Retenu le 06/12/2026 : (a)**, par le coordinateur (point technique).

Aujourd'hui, seul `mj.turn { ref }` existe (révision du 21/11/2026).

- **(a) (recommandé)** Étendre `mj.turn` avec `order?: string[]` (les `ref` dans l'ordre du
  tour) et `round?: number`, envoyés **ensemble** de sorte que l'actif et l'ordre ne se
  contredisent jamais ; la version du protocole reste **3** (ajout compatible). — Conséquence :
  un seul message porte tout le tour, y compris dans l'instantané, et il n'existe aucune fenêtre
  où l'ordre et l'actif divergent.
- **(b)** Nouveau message séparé `mj.turnOrder { refs, round }`, version **3**. — Conséquence :
  deux messages à ordonner côté carte, avec un état transitoire possible où l'ordre affiché et
  l'actif surligné ne correspondent pas.
- **(c)** Changement versionné v4. — Conséquence : rien ne le rend nécessaire, aucun récepteur
  existant ne casse à ignorer un champ optionnel ; option à écarter.

### D3 — La republication vers la tablette (le nom est une décision du mainteneur)

✅ **Tranché le 06/12/2026 : (a)**, confirmé par le mainteneur.

CLAUDE.md est formel : un nom d'événement inscrit au §7 du CdC est une décision du mainteneur.

- **(a) (recommandé)** Étendre `turn.select` : `turn.select { tokenId, spentCells?, order?:
  string[] }`, les `tokenId` étant déjà **filtrés** par la carte (les invisibles remplacés par
  le cartouche « ? », voir D4/D5) ; aucun événement nouveau. — Conséquence : la tablette lit un
  seul événement de tour, la liste §7 du CdC ne grossit pas.
- **(b)** Nouvel événement `turn.order { order: string[] }`. — Conséquence : nom à arbitrer puis
  à inscrire au §7, et deux événements à tenir cohérents côté tablette.

### D4 — Ce que les joueurs voient d'un PNJ/ennemi non vu (le « ? » de David)

✅ **Tranché le 06/12/2026 : (b)**, contre la recommandation : le « ? » reste **toujours à son
rang**. Le mainteneur accepte que la frise révèle le nombre d'invisibles et leur rang.

- **(a) (recommandé)** Absent de la frise hors de son tour ; pendant son tour, un cartouche
  « ? » occupe la place active et la légende lit « Tour de ? ». — Conséquence : les joueurs
  savent qu'un invisible agit, sans savoir qui ni combien ; répond exactement à la demande du
  06/12/2026.
- **(b)** Toujours montré « ? » à sa place dans l'ordre. — Conséquence : révèle le nombre
  d'invisibles et leur rang dans l'ordre, une information que le MJ ne souhaite peut-être pas
  donner.
- **(c)** Jamais montré, la frise reste figée sur le combattant précédent. — Conséquence :
  c'est le statu quo implicite, écarté par la demande du 06/12/2026 ; noté pour mémoire.

### D5 — Définition de « non vu »

✅ **Tranché le 06/12/2026 : (b)**, contre la recommandation : masqué, en réserve, sur un autre
étage **ou hors de la vision des PJ** (brouillard).

Ne concerne que les pions **non PJ** (`kind: 'npc'`) : un PJ figure toujours dans la frise, même
sur un autre étage ou en réserve, puisque les joueurs savent où est leur personnage. Une monture
fusionnée (§8.1 du contrat) se trouve par `rider.ref` : son `ref` n'est pas « non posé » tant que
le pion monté est sur la table, et elle prend le portrait du pion monté.

- **(a) (recommandé)** Pion `hidden`, ou non posé (réserve), ou sur un autre étage que celui
  affiché sur la tablette. — Conséquence : trois critères simples, stables pendant tout le
  tour, que la carte connaît sans aucun calcul de vision.
- **(b)** On y ajoute « hors de la vision courante des joueurs » (brouillard). — Conséquence :
  plus coûteux, l'état change en cours de tour, et cela exige le calcul de vision du Mac ;
  à vérifier si le mainteneur le veut.

### D6 — Source du portrait

✅ **Tranché le 06/12/2026 : (a).**

`token.state` porte déjà `label`, `camp`, `imageUrl` et `formImageUrl` (§4 et §6 du contrat) ;
sans image, la carte dessine un disque à la couleur du camp avec les initiales du `label`.

- **(a) (recommandé)** Le portrait de la frise est l'image du pion lui-même : `formImageUrl` si
  elle est posée, sinon `imageUrl`, sinon le disque de camp avec initiales ; aucun champ
  nouveau. — Conséquence : zéro changement de contrat pour les images, et la frise ressemble à
  ce que la carte dessine déjà.
- **(b)** Un champ portrait distinct dans le profil de l'outil MJ. — Conséquence : changement de
  contrat, travail supplémentaire dans l'outil, deux images à entretenir par pion.

### D7 — Placement et persistance sur la tablette (conflit avec la règle Zero-UI)

✅ **Tranché le 06/12/2026 : (a).** La règle « aucune interface hors overlay transitoire » sera
amendée au premier lot, pour ce seul bandeau.

La vue joueurs n'admet aucune UI hors overlay transitoire (CLAUDE.md, CdC) ; la frise
permanente en est une.

- **(a) (recommandé)** Bandeau fin en bord supérieur de la tablette, pendant un combat lié
  seulement, au-dessus du brouillard, replié quand aucun tour n'est actif — **amendement
  explicite** de la règle Zero-UI. — Conséquence : la frise reste lisible pendant tout le
  combat, et il faudra écrire cet amendement au CdC au premier lot.
- **(b)** Overlay transitoire affiché quelques secondes à chaque changement de tour, puis qui
  s'estompe. — Conséquence : reste dans la règle Zero-UI sans l'amender, mais un coup d'œil
  tardif ne voit plus de qui c'est le tour.
- **(c)** Écran MJ seulement. — Conséquence : la tablette reste muette, la demande du 06/12
  n'est pas satisfaite.

## 4. Jeux concernés

| Jeu | Source de l'ordre dans l'outil MJ | État |
|---|---|---|
| Warhammer 4e | `js/core/turn-order.js`, Initiative | ordre disponible ; frise possible dès le premier lot |
| L'Appel de Cthulhu 7e | `cthulhu/rencontre.js`, ordre par DEX recalculé à chaque round (`acteurCourant`) | idem, avec `round` |
| Imperium Maledictum | `imperium/rencontre.js`, `ordre` / `indexTour`, `acteurCourant` | idem |
| L'Ombre du Seigneur Démon | aucun module : le registre des jeux de l'outil (`js/core/jeux.js`) ne liste que warhammer, cthulhu et imperium | prévu, sans module ; la frise arrivera avec son module, rien à faire maintenant |

## 5. Ébauche de contrat (options retenues de D2 et D3)

Texte seulement : ce cadrage ne modifie pas le contrat. La ligne de révision à ajouter **dans
les deux copies identiques** (`rpg-map-display/docs/CONTRAT-LIAISON-OUTIL-MJ.md` et
`Outil MJ Warhammer/docs/CONTRAT_LIAISON_MAP_DISPLAY.md`) :

```
Révision du JJ/MM/2026 : `mj.turn` admet deux champs optionnels, `order: string[]` (les `ref`
des participants dans l'ordre du tour, y compris les pions `hidden` et non posés) et
`round?: number`, envoyés ensemble avec `ref` ; la carte les filtre avant de republier vers la
tablette dans `turn.select { tokenId, spentCells?, order?: string[] }`. Ajout compatible : une
carte qui ne connaît pas ces champs les ignore, un jeu qui ne fournit pas l'ordre n'envoie pas
`order` et aucune frise n'apparaît ; la version du protocole reste 3.
```

Règles de l'ébauche :

- `mj.turn { ref, order?, round? }` : `order` contient les `ref` **brutes** de l'outil, y compris
  les pions `hidden` et non posés ; c'est la carte qui filtre (D4/D5) avant la tablette.
- `order` absent = pas de frise ; une carte plus ancienne ignore le champ, la version reste 3.
- Quand `order` est présent, `ref` désigne l'actif **même s'il n'est pas posé** (aujourd'hui
  `null` dans ce cas) : sans cela, un ennemi actif resté en réserve ne pourrait pas donner
  « Tour de ? ». Sans effet sur le halo MJ, qui ne trouve simplement aucun pion. Le `ref` de
  l'actif figure toujours dans `order` (envoi groupé, D2a).
- `turn.select { tokenId, spentCells?, order?: (string|null)[], activeIndex?: number }` (D3a) : `order` en `tokenId` déjà filtrés, un `null` à chaque rang d'un pion non
  vu (D4b : cartouche « ? » à son rang) ; `activeIndex` désigne le rang actif, nécessaire puisque
  plusieurs `null` peuvent coexister. Le champ `tokenId` garde son sens actuel (pion actif s'il est
  posé, sinon `null`) : le modèle de confiance ne filtre pas les données (CdC §4bis), seul
  l'affichage de la frise montre « ? ».
- **Visibilité mouvante (D5b).** « Hors de la vision des PJ » se calcule sur le Mac, seul nœud
  autoritaire de la vision, au moment du calcul du brouillard (sur mutation du store, jamais dans
  la boucle de rendu). Un pion qui entre dans la vision ou en sort change de cartouche **en cours
  de tour** : la carte republie alors l'ordre filtré, et seulement si le filtrage a changé. Un
  pion vu une fois puis perdu de vue redevient « ? ».
- Disposition (au lot, d'après la capture) : l'actif en tête à gauche, les suivants dans l'ordre
  du tour, puis le début du round suivant.

## 6. Critères d'acceptation du futur lot

- CA1 — pendant un combat lié Warhammer, la tablette affiche la frise dans l'ordre envoyé par
  l'outil, le combattant actif surligné, légende « Tour de X ».
- CA2 — à chaque changement de tour, la frise et la légende se mettent à jour sans rechargement.
- CA3 — un participant non PJ `hidden` ou en réserve figure dans la frise par un cartouche
  « ? » à son rang ; pendant son tour, ce cartouche est surligné et la légende lit « Tour de ? »
  (D4b).
- CA4 — même cartouche « ? » pour un pion non PJ sur un autre étage que celui affiché sur la
  tablette, ou hors de la vision des PJ (D5b) ; il devient portrait dès qu'il entre dans la
  vision, et redevient « ? » s'il en sort, sans rechargement.
- CA4bis — un PJ en réserve ou sur un autre étage figure dans la frise ; un cavalier monté y
  figure avec le portrait du pion monté, sa monture n'y prend pas de cartouche « ? ».
- CA4ter — un ennemi actif non posé donne « Tour de ? » (le `ref` de l'actif est envoyé même non
  posé quand `order` est présent).
- CA5 — le portrait vaut `formImageUrl` si posée, sinon `imageUrl`, sinon disque de camp avec
  initiales (D6a).
- CA6 — `order` absent (jeu sans ordre, ou outil plus ancien) : aucune frise, aucun affichage
  résiduel.
- CA7 — aucun tour actif (`ref: null`) : bandeau replié (D7a), rien d'affiché.
- CA8 — la frise est en lecture seule : aucun tap ne produit d'action ni de déplacement.
- CA9 — la version du protocole reste **3** des deux côtés après le lot.
- CA10 — les deux copies du contrat portent la même ligne de révision, le même jour.

## 7. Lots

1. **Lot carte d'abord** (la carte est publiée avant l'outil) : réception de `order` dans
   `mj.turn`, filtrage (D4b/D5b), republication vers la tablette par `turn.select` étendu (D3a), affichage du bandeau
   (D7a), portraits (D6a), critères CA1…CA8 ; amendements du CdC (D1, D7) et inscription de
   l'extension de `turn.select` au §7.
2. **Lot outil ensuite** : calcul et envoi de `order` / `round` par l'outil MJ pour Warhammer,
   Cthulhu et Imperium Maledictum ; L'Ombre du Seigneur Démon avec l'arrivée de son module.
3. **Contrat** : les deux copies modifiées identiquement le même jour, version 3 inchangée
   (CA9, CA10).

## 8. Hors périmètre

- ⛔ **G-7 / G-8** (zones attachées à un pion, dessin à main levée du MJ) : cadrages séparés du
  04/12/2026 (`docs/CADRAGE-G7-G8-2026-12-04.md`), à ne pas recouper ici.
- ⛔ **Calcul de l'initiative sur la carte** : l'ordre vient de l'outil MJ, jamais calculé,
  trié ni rejoué côté carte.
- ⛔ **Jets de dés et moteur de règles** : hors CdC, la carte ne connaît ni seuil, ni défense,
  ni dégâts calculés.
- ⛔ **Tout déplacement de pion déclenché par la frise** : la règle 4 de CLAUDE.md s'applique,
  la frise n'est qu'un affichage.
