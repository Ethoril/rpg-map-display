# Recette à la table — 27/11/2026

Tout ce qui est en ligne sur `main` et que **personne n'a encore vu sur le vrai matériel** :
les quinze défauts de l'audit du 26/11, corrigés hier, et le point d'impact en deux temps,
livré aujourd'hui. Ordre par **risque décroissant** : si tu t'arrêtes en route, tu auras
éprouvé le plus fragile.

Chaque épreuve dit le **geste exact**, **ce que tu dois voir**, et **ce qui serait un défaut**.
Si tu vois la colonne « défaut », note-le et passe à la suivante : ne cherche pas la cause à
la table.

## Résultats de la passe locale des 27 et 28 novembre

**Sept épreuves conformes en local. L’épreuve 4 contenait une attente contraire à la décision H-9.**
Les cases ci-dessous restent disponibles pour la passe sur le Mac et la Galaxy Tab S9 FE castée vers la TV.

La carte (`main`, `891c298`) et l’outil MJ (`main`, `2f4adfa`) ont tourné sous Chromium sur Windows,
dans trois onglets d’un même navigateur. Les épreuves 1 à 5 se sont enchaînées sur la même session
de test, avec le rechargement prévu à l’épreuve 4. L’outil MJ a utilisé sa vraie liaison avec la carte.
Entre la carte MJ et la vue joueurs, le transport de test du projet a relayé les événements en local.

| Épreuve | Observation |
|---|---|
| 1 · Brouillard | Après le remplacement de l’image, puis après le passage carré → hexagone, l’étage A est passé de 900 cases explorées à 0 dans la vue joueurs. B a gardé exactement les mêmes 11 cases dans les deux essais. Le MJ a changé d’étage pendant une confirmation retardée de 800 ms. |
| 2 · Point d’impact | Pour **Purification**, rayon réglé à 2, l’outil MJ a attendu pendant la pose, le deuxième clic et le glisser. Le cercle côté joueurs a bougé au relâchement et s’est centré sur la case. Entrée a précoché **Gor 1 et Gor 2** dans le panneau du sort. Le cercle validé est resté. Échap et la fermeture du panneau ont chacun retiré le cercle en cours. Sur le mauvais étage, le bandeau a nommé « Petite salle » et le clic n’a rien posé. |
| 3 · Blessure | Gor 1 était dans une zone explorée et sombre, hors de vue du PJ. Une perte de 1 PV dans l’outil MJ a dessiné la gerbe côté MJ uniquement. Le passage en ambiance **Jour** a rendu le pion et la tache visibles côté joueurs, environ une seconde après la blessure. |
| 4 · Cadrage | Après F5, le petit étage a retrouvé son cadrage MJ. La vue joueurs a également retrouvé son propre cadrage après F5. Au retour sur le grand étage, le MJ a obtenu la vue d’ensemble (zoom 0,281 après un réglage manuel à 0,337). L’instruction de l’épreuve a été corrigée conformément à la décision du 26/11. |
| 5 · Cavalier | Après la mise en selle dans l’outil MJ, la carte a fusionné le cavalier et le cheval. À 70 px par case et au zoom minimum de 0,10, le cavalier était encore dessiné. Son déplacement a modifié l’image et le masque de vision. |
| 6 · Étage en double | Le second ajout de « Carte_Combat _Ferme_isolée » depuis la bibliothèque a été refusé avec le nom de l’étage. La comparaison avant/après a retrouvé la même campagne, y compris le pion témoin, et le même masque de brouillard. |
| 7 · Guide | Les fiches 4 (« Voir ou rejoindre un étage ») et 8 (« Monter ou descendre de cheval ») ont été exercées dans le guide. Sur le plateau, les essais ont aussi vérifié le bouton cheval, l’absence du bouton d’escalier en selle et le franchissement à pied. Le toucher au doigt sur la Galaxy reste à éprouver. |
| 8 · Panneau MJ | Une taille de pion hors limites est revenue de 4 à 1 après Entrée et après Tab. « Emmener la table » a affiché l’envoi en cours, puis le nom de l’étage publié ou l’erreur selon le résultat. Sans transport, il a affiché « Mode local — aucune table connectée ». |

En complément du parcours entre les trois onglets, **32 tests navigateur et 10 tests unitaires ciblés**
ont réussi. Restent à observer en séance la liaison réseau entre appareils, les gestes au doigt et
l’image effectivement projetée sur la TV.

---

## Préparation (5 minutes, avant les joueurs)

- [ ] **Mac** : `gm.html` dans un onglet, l'**outil MJ dans un autre onglet du même
      navigateur** (la liaison passe par le navigateur, pas par le réseau — deux navigateurs
      différents ne se parlent pas).
- [ ] L'indicateur de liaison du panneau MJ dit **connectée**. Sinon, recharge l'onglet de
      l'outil MJ : c'est lui qui dit bonjour.
- [ ] **Tablette** : `player.html`, même code de session, castée vers la TV.
- [ ] Une campagne de test avec, sous la main : **deux étages**, au moins **un PJ lié** et
      **deux PNJ liés**, une **pièce sombre jamais visitée**, et une **carte de rechange** à
      importer (épreuve 1).

⚠ Les épreuves 1 à 5 se jouent toutes sur la même session : ne la recharge qu'où c'est demandé.

---

## 1. Le brouillard change de carte ou de pavage (H-2, H-14) — risque le plus élevé

Le défaut d'hier : remplacer la carte d'un étage effaçait le brouillard **du mauvais étage**.
Deux portes y menaient, le remplacement de carte et le changement de pavage.

- [ ] Explore une partie de l'**étage A** avec les joueurs (du brouillard levé, visible sur la TV).
- [ ] Explore aussi une partie de l'**étage B**.
- [ ] Reviens sur l'**étage A** et **remplace sa carte** par une autre image.
- [ ] ⭐ **Pendant que la confirmation réseau tourne, passe sur l'étage B.**

**Tu dois voir** : l'étage B garde **tout** son brouillard levé. Seul l'étage A, celui dont tu as
changé la carte, repart à zéro.
**Défaut** : l'étage B a perdu son exploration, en tout ou en partie.

- [ ] Recommence avec un **changement de pavage** (carré ↔ hexagone) sur l'étage A, en passant
      sur B pendant la confirmation. Même attente.

---

## 2. Le point d'impact en deux temps (livré aujourd'hui) — le plus neuf

⭐ **Ce qui a changé** : le clic ne répond plus à l'outil MJ. Il **pose** le gabarit sur la table,
tu le déplaces autant que tu veux, et c'est **Entrée** (ou le bouton **« Valider · Entrée »**) qui
envoie les cibles.

⚠ **Le bandeau de l'outil MJ dit encore « Clique une case sur la carte… »** — son texte n'a pas
suivi, c'est l'autre dépôt. Ce n'est pas un défaut de la carte.

- [ ] Dans l'outil MJ, ouvre un **sort de zone** avec un rayon, et clique **« Choisir sur la carte »**.
- [ ] **Sur l'écran MJ** : un bandeau « Point d'impact : *nom du sort* · rayon N cases — clique une
      case ; Échap annule », et un cercle rouge qui **suit ton pointeur**.
- [ ] **Sur la TV** : rien du tout. Ni bandeau, ni cercle.
      **Défaut** : les joueurs voient quelque chose avant ton premier clic.
- [ ] **Clique une case.**

**Tu dois voir** : le cercle **apparaît sur la TV**, à l'endroit cliqué. Le bandeau de l'écran MJ
passe à « déplace le cercle ; Entrée valide, Échap annule », et un bouton **« Valider · Entrée »**
apparaît. L'outil MJ, lui, **attend toujours** : aucune cible n'est cochée.
**Défaut** : les cibles sont déjà cochées dans l'outil MJ, ou le mode s'est rangé tout seul.

- [ ] **Clique une autre case.** Le cercle s'y déplace, la TV suit, l'outil MJ attend toujours.
- [ ] **Attrape le cercle et fais-le glisser** (appuie dessus et déplace). Il suit ton doigt, et au
      relâchement il **se range sur le centre d'une case**.
      **Défaut** : il reste entre deux cases.
      ⚠ Pendant le glisser, la TV ne bouge pas : elle ne suit qu'au relâchement. C'est voulu.
- [ ] Place-le pour qu'il **prenne deux pions et en laisse un dehors**, puis appuie sur **Entrée**.

**Tu dois voir** : dans l'outil MJ, **exactement les deux pions** pris par le cercle sont précochés,
le troisième non. Le cercle **reste** sur la table. Le bandeau de l'écran MJ disparaît.
**Défaut** : les cibles correspondent à une **position précédente** du cercle — c'est le défaut
que toute cette livraison vise.

- [ ] Relance un sort, pose le cercle, puis appuie sur **Échap**.
      **Tu dois voir** : le cercle **disparaît de la TV**, et l'outil MJ revient au choix manuel.
      **Défaut** : un cercle rouge reste sur la table après un sort abandonné.
- [ ] Relance un sort, pose le cercle, puis **ferme le panneau du sort dans l'outil MJ**.
      Même attente : le cercle quitte la table, sans rien cocher.
- [ ] Refais-en un avec le **lanceur sur l'autre étage** : le bandeau doit te dire quel étage
      afficher pour viser, et un clic sur le mauvais étage ne doit rien poser.

🔎 **Un cas connu, pas un défaut** : si tu fais **F5 pendant un visé**, la demande est perdue mais
le cercle reste — c'est un gabarit ordinaire, efface-le à la main.

---

## 3. Un effet ne révèle pas ce que les joueurs ne voient pas (H-4)

Le défaut d'hier : la gerbe de sang d'un PNJ blessé se dessinait sur la tablette même dans une
pièce explorée mais **non éclairée**, alors que le pion, lui, était bien masqué.

- [ ] Mets un PNJ lié dans une **pièce déjà explorée mais actuellement sombre** (aucun PJ dedans,
      pas de lumière).
- [ ] Vérifie d'abord sur la TV que **le pion n'est pas visible**.
- [ ] Blesse-le dans l'outil MJ.

**Tu dois voir** : sur l'écran MJ, la gerbe. Sur la TV, **rien du tout**.
**Défaut** : une tache ou une gerbe apparaît sur la TV à l'endroit du PNJ.

- [ ] ⭐ **Dans les 90 secondes**, fais entrer les joueurs ou éclaire la pièce.
      **Tu dois voir** : la **tache de sang apparaît** sur la TV. Entrer dans une salle où il y a du
      sang est une information de jeu, pas une fuite — le test est refait à chaque image.
      **Défaut** : la tache reste invisible alors que la pièce est maintenant éclairée.

---

## 4. Le cadrage après un rechargement (H-9)

Le défaut d'hier : après un F5, la caméra reprenait le cadrage **d'un autre étage**.

⚠ **Au tout premier F5 après cette version, le cadrage est recalculé d'office** : la clé a changé
de nom et l'ancien cadrage n'a pas d'estampille. **C'est voulu, ce n'est pas un défaut.** Fais donc
un premier F5 « pour rien », puis commence l'épreuve.

- [ ] Va sur un **grand étage**, cadre-le à ta main (pan et zoom).
- [ ] Va sur un **petit étage**, cadre-le aussi.
- [ ] **F5** sur l'écran MJ.
      **Tu dois voir** : le cadrage **du petit étage**, celui que tu regardais.
- [ ] Repasse sur le grand étage. La caméra recentre la vue d’ensemble de cet étage.
      Chaque écran mémorise son dernier cadrage pour le rechargement. [Décision H-9, arbitrage C et premier addendum](QUESTIONS-EN-ATTENTE.md)
- [ ] **F5 sur la tablette** : elle retrouve **son** cadrage, qui n'est pas le tien.
      **Défaut** : la tablette adopte le cadrage du Mac, ou l'inverse.

---

## 5. Un pion monté au zoom minimum (H-5)

Le défaut d'hier : un cavalier sur sa monture, en dézoomant au maximum, levait une erreur et
**arrêtait tout le rendu**.

- [ ] Monte un pion sur une monture (pions fusionnés).
- [ ] **Dézoome au maximum**, de préférence sur une carte à faible pas.

**Tu dois voir** : la carte continue de vivre — les pions bougent, le brouillard répond.
**Défaut** : l'image se fige. C'est le symptôme : plus rien ne se redessine.

---

## 6. Ajouter un étage déjà présent (H-3)

Le défaut d'hier : « Ajouter comme étage » **écrasait un étage joué** portant le même identifiant.

- [ ] Depuis la bibliothèque, ajoute comme étage une carte **déjà présente** dans la campagne.

**Tu dois voir** : un refus qui **nomme** l'étage en cause, et **rien n'a bougé** — l'étage existant
est intact, ses pions et son brouillard aussi.
**Défaut** : l'étage existant est remplacé, ou le refus ne dit pas lequel.

---

## 7. Le guide des joueurs (H-7)

Le défaut d'hier : le guide enseignait **deux gestes abolis** le 22/11.

- [ ] Sur la **tablette**, ouvre le guide et va aux **fiches 4 et 8**.

**Tu dois voir** : seulement des gestes qui marchent vraiment. Essaie chacun au doigt, sur la vraie
tablette, dans la foulée.
**Défaut** : une fiche décrit un geste qui ne produit rien.

---

## 8. Deux retours du panneau MJ (H-8, H-10)

- [ ] Saisis une **valeur invalide** dans un champ du panneau MJ (une largeur négative, par exemple)
      et valide.
      **Tu dois voir** : le champ **réaffiche la valeur enregistrée**, pas ta saisie refusée.
- [ ] Clique **« Emmener la table »**.
      **Tu dois voir** : « Envoi… », puis « publié : [nom de l’étage] » si l’envoi aboutit,
      ou le motif du refus. Sans transport, le bouton indique « Mode local — aucune table connectée ».
      Sur la TV, vérifie aussi que l’étage publié s’affiche.

---

## Ce qui n'est PAS éprouvable aujourd'hui

⛔ **L'attaque** (`attack`, les cinq issues `hit` / `miss` / `critical` / `parried` / `dodged`).
Le rendu est en ligne et testé de bout en bout en automatique, mais **l'outil MJ n'émet pas encore
`fx.attack`** dans la version locale `2f4adfa`.

Le §9.3 du contrat a été répliqué dans l’outil MJ au commit `2f4adfa`. L’émission de
`fx.attack` côté outil MJ reste à implémenter. Les couleurs des cinq issues restent provisoires.

---

## Si quelque chose cloche

Note juste **le numéro de l'épreuve** et ce que tu as vu. Ne cherche pas la cause à la table, et ne
recharge pas : l'état dans lequel le défaut s'est produit vaut mieux qu'un écran propre.
