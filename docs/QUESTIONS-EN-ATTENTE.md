# Questions en attente — au 16 août 2026

> **À quoi sert ce document.** Rassembler, en un seul endroit, tout ce qui attend une décision du
> mainteneur ou une mesure qu'il est seul à pouvoir prendre. Il est écrit pour être dépouillé en
> **séance de choix multiples** : chaque question porte un numéro, la raison pour laquelle elle est
> ouverte, ce qui la ferme, et les options quand elles sont connues.
>
> ⚠ **Ce document n'est pas une feuille de route.** Il ne dit pas quoi faire ensuite, il dit ce qui
> n'est pas tranché. La suite du travail se lit dans `ETAT.md`, table « Suite produit ».
>
> ⛔ **Une question fermée sort d'ici et va dans le document qui fait foi** — `CAHIER-DES-CHARGES.md`
> §11/§12 pour les critères et les questions produit, `ETAT.md` pour l'avancement. Laisser une
> décision ici après l'avoir prise, c'est fabriquer une seconde source de vérité.

---

## A. Mesures qui appartiennent au mainteneur

Aucune de ces trois ne se ferme par du code. Interdiction n°14 : aucun verdict de performance sans
la tablette.

### A-1 ⛔ R2-03 — l'étape 5, sur la vraie vue joueurs

> ## ✅ FERMÉE le 10/09/2026 — l'essai est fait
>
> Le mainteneur a refait le scénario sur la vraie vue joueurs : **R2-03 est tenu**. La doublure
> 1024 px du chantier P est bien ce que la tablette peint en premier, et le plein format — 1,14 s
> à froid — ne tombe dans aucune frame. ⛔ Ne plus rouvrir sans un nouveau relevé.

**Où on en est.** L'instrument est réparé le 12/08 et le relevé tablette est fait le 13/08 :
brut **1 206,1 ms**, relecture **68,5 ms**, **net 1 137,6 ms**, doublure 1024 px **2,2 ms**.

Les trois chiffres se recoupent avec l'historique — 1 146 ms mal imputés par l'ancienne sonde,
1 118 ms d'`Image.decode()` le 11/08 — et le rapport au Mac est de **2,3×**, exactement le facteur
déjà consigné. L'instrument dit donc vrai.

**Ce qui reste.** Le seuil de 5 ms porte sur ce qui est payé **dans une frame**. Le plein format
coûte 1,14 s à froid et ne repassera jamais sous 5 ms ; c'est la raison d'être de la doublure
1024 px du chantier P, qui mesure 2,2 ms. Le critère est donc tenu **par le mécanisme de la
doublure**, à condition qu'elle soit réellement ce que la vue joueurs peint en premier.

**Ce qui ferme la question** : refaire le scénario sur la vraie vue joueurs après 2 minutes de
silence et décrire la première image. Carte immédiate → R2-03 tenu. Une seconde de gel → le plein
format tombe dans une frame quelque part, et c'est un vrai défaut.

⚠ Le mainteneur a indiqué le 13/08 que « normalement c'est ok », sans avoir encore fait l'essai.

### A-2 Le hit-test hexagonal « au doigt du premier coup »

> ## ✅ FERMÉE le 10/09/2026 — constatée à la tablette
>
> Le mainteneur a validé le geste. L'option (a) a donc tranché : le constat réel, pas un banc
> de visée. Le critère est coché au §11 du CdC, qui fait foi.

Critère du lot 4. L'arrondi cubique est **exact sur 16 287 points balayés**, mais « au doigt » est un
geste, pas un calcul. Les portes ont eu leur banc de visée — erreur p50 2,9 px, réussite 100 % dès
0,25 case ; l'hexagone n'a pas d'équivalent.

**Options** : (a) constat à la tablette sur `marais-hex_16x16` ; (b) un `tests/manuel/` sur le modèle
du banc de visée des portes ; (c) cocher sur lecture, l'exactitude géométrique étant prouvée.

### A-3 Le décompte du lot 4 — trois critères à cocher sur lecture

> ## ✅ FERMÉE le 10/09/2026 — les trois critères sont cochés
>
> Lecture faite : coexistence hex/carré, cases atteignables à coût uniforme respectant les murs,
> mesure sans quitter le Zero-UI. ⭐ **Avec A-1 et A-2, le lot 4 passe à 6/6 et le cahier des
> charges à 41/41.** Coché au §11, qui fait foi — pas ici.

`HexGrid`, `MeasureLayer` et le sélecteur de pavage sont livrés et éprouvés. Trois critères sur
quatre ne demandent plus que la lecture du mainteneur : coexistence hex/carré, cases atteignables à
coût uniforme respectant les murs, mesure de distance sans quitter le Zero-UI.

⛔ Le décompte fait foi dans le §11 du CdC, pas dans `ETAT.md`.

### A-4 ✅ M2 relevée le 26/08 — reste le volet **cast**, non bloquant

**La mesure est prise sur la Tab S9 FE : 5,62 ms par image sur l'écran réel (2303×1134), contre un
budget de 300 ms.** Le champ lumineux tient, et **WebGL n'est pas justifié**. Détail, décomposition
et conséquences : `PLAN-SUITE.md` §1, M2. La lumière n'attend donc plus une mesure, elle attend une
**décision** — voir D-1 et la phase 3 du plan.

⚠ **AJOURNÉ PAR LE MAINTENEUR le 09/09/2026** — « le cast sera traité ultérieurement ». ⛔ Ne plus le remettre en tête de liste : c'est sa décision, pas un oubli.

⚠ **Ce qui reste, et c'est mineur** : le relevé **sous cast** n'a pas pu être fait. Le précédent
existe — la section 10 avait été mesurée sous cast actif. Avec 2 % du budget consommé, le cast ne
peut raisonnablement pas renverser le verdict ; mais **aucun critère de performance ne se coche sans
le dispositif réel** (interdiction n°14). À refaire quand le cast sera disponible : même protocole,
`pnpm run serve -- --host 0.0.0.0`, `diag.html` sur la tablette, bouton **16**.

---

## B. Décisions d'interface

> ✅ **Les trois sont tranchées le 16 août 2026.** Elles ont été dépouillées avec le mainteneur dans
> le cadre de l'audit d'ergonomie du panneau MJ : **`docs/AUDIT-UX-MJ.md` fait foi** sur ce qui a
> été décidé et pourquoi. Ce qui reste ci-dessous est la **description des défauts**, conservée
> parce qu'elle est mesurée et qu'elle servira à qui les corrigera. ⛔ Ne pas y relire les options :
> elles sont périmées, le choix est fait.
>
> - **B-1 Ambiance** → bascule jour / nuit ; la pénombre graduée est écartée.
> - **B-2 onglet Image** → le faire marcher ; c'était l'onglet le plus ouvert de la séance.
> - **B-3 trois onglets à zéro** → absorbée par la décision C-1 de l'audit : deux modes de panneau,
>   « Préparer » et « Jouer ». Aucun onglet n'est supprimé.

### B-1 ✅ tranchée — Le curseur « Ambiance » est un interrupteur déguisé en variateur

**Le fait, mesuré dans le code.** Le curseur offre 21 positions de 0 à 1 par pas de 0,05. Le moteur
en lit **une seule chose**, dans `js/render/layers/fogLayer.js` :

```js
return Boolean(level?.ambient?.baked) || Number(level?.ambient?.level) > 0;
```

Ambiante non nulle → chaque PJ voit jusqu'au plafond technique dans sa ligne de vue. Ambiante nulle →
chaque PJ ne voit que sa portée propre (`visionDim`) et les zones éclairées. **0,05 et 1,00 sont
rigoureusement indistinguables.** Le seul cran qui change quoi que ce soit est le passage par zéro.

`ambient.color` est importé, validé, persisté, et **lu par aucun rendu** — même profil que
`settings.ambientLevel`, supprimé en q.4 pour cette raison.

**Options** :
- **(a) Bascule jour/nuit.** L'interface dit ce que le moteur fait. Aucune ligne de rendu à écrire.
  *Recommandé.*
- **(b) Implémenter la pénombre graduée.** Un voile proportionnel dans le chemin du fog — celui où
  une erreur fait voir aux joueurs ce qu'ils ne devraient pas.
- **(c) Garder le curseur** en marquant le seuil sur l'étiquette. Le moins de travail, et le
  mensonge subsiste.

À trancher aussi : `ambient.color` — le supprimer, ou l'implémenter avec (b).

### B-2 ✅ tranchée — L'onglet « Image » du panneau MJ : aperçu ou import ?

**Le bug rapporté** — « un fond gris quadrillé, pas l'image » — n'est pas un bug de rendu. L'onglet
Image construit l'étage **sans `imageUrl`** (`js/ui/gm/importPanel.js:392`) : l'image décodée ne sert
qu'à l'aperçu de calibration 300×180 et n'est jamais remise au moteur. Le gris est la couleur neutre
`#34383f` de `background.js`, la grille est peinte par-dessus. Le petit aperçu, lui, montre bien
l'image — c'est le piège.

`BackgroundLayer.setImage()` existe précisément pour ce cas et **n'est appelé de nulle part**. Et
`tests/gmPanel.spec.mjs:227` asserte `imageUrl === ''` : **le test certifie le bug**.

**Options** :
- **(a) Le faire afficher.** Câbler `setImage`, et empêcher `renderAll` de l'écraser — il rappelle
  `load(activeLevel.imageUrl)` à **chaque frame**, donc une image locale posée naïvement
  disparaîtrait à la frame suivante.
- **(b) Le rendre honnête.** Le panneau annonce un succès qu'il ne livre pas, ce que le critère
  d'acceptation de `PLAN-STABILISATION-CANVAS.md` interdit déjà. Reformuler comme le fait la branche
  UVTT : grille calibrée, fond vide jusqu'à publication par `maps:prepare`.
- **(c) Le fondre dans le chantier bibliothèque** (C-1) : importer une image devient la publier.

Dans tous les cas, `tests/gmPanel.spec.mjs:227` est à reprendre.

### B-3 ✅ absorbée — Trois onglets MJ ne servent pas

Relevé du 11/08 : UVTT, Liaisons et Grille à **zéro ouverture** sur la séance. La section 15 de
`diag.html` cherche explicitement ça. ⚠ Un relevé, une séance — à confirmer sur une seconde avant de
retirer quoi que ce soit de la barre.

⚠ **Ce relevé est antérieur au 13/08** : l'onglet Grille porte désormais le sélecteur de pavage, donc
sa fréquentation va changer.

---

## C. Chantiers à cadrer

Aucun n'est commencé. Chacun demande un arbitrage avant d'écrire la première ligne.

### C-1 Bibliothèque ++ — naviguer, supprimer, modifier, créer

> ## ✅ TRANCHE A LIVRÉE le 20/09/2026 (`e64d84f`) — dans l'outil de préparation
>
> Renommer une scène (en **créant** son entrée au manifeste si elle n'y figure pas), supprimer une
> carte **avec ses artefacts et sa source**, et une vignette de 320 px fabriquée à la publication.
>
> ⭐ **La source part avec le reste**, et c'est la décision qui fait tenir l'ensemble :
> `prepare-maps` scanne `maps/*`, donc une source laissée en place ferait REVENIR la scène à la
> publication suivante. Ses jumelles (`.webm`, `.mp4`, `.poster.webp`) partent pour la même raison.
>
> ⚠ Geste destructeur, donc en **deux temps** : un inventaire — chaque chemin, le total en octets —
> affiché dans la page avant toute confirmation. Et dit honnêtement à l'écran : les fichiers déjà
> commités **restent dans l'historique git**.
>
> ## ✅ TRANCHE B LIVRÉE le 21/09/2026 — le chantier C-1 est COMPLET
>
> Une vignette **par étage**, un tableau `levels` au catalogue typé `SceneLibraryEntry` — ce qui
> donne enfin son emploi au typedef de la dette E-5 —, et l'affichage dans le panneau MJ : vignette
> de la carte, et liste des étages avec leur vignette dès qu'il y en a plus d'un.
>
> ⭐ **Pourquoi jusqu'aux étages, et pas la seule vignette de carte** : « ➕ Ajouter étage » ajoute
> **tous** les étages de la scène, et rien à l'écran ne disait lesquels.
>
> ⛔ **Et la découverte qui compte : la tranche A était INVISIBLE.** Elle avait livré le code de
> fabrication, mais `maps/catalog.json` n'avait jamais été régénéré — les 8 cartes du dépôt ne
> portaient pas une seule vignette, et n'en auraient pas porté davantage après la tranche B.
> Republié le 21/09 : 10 vignettes, 344 Ko, **aucune image pleine réécrite**.
>
> ⭐ **La leçon vaut pour tout ce qui passe par `maps:prepare`** : livrer le code du pipeline ne
> livre pas les artefacts. Un chantier qui touche au pipeline n'est fini qu'une fois republié.
>
> ⚠ La republication a aussi rattrapé deux évolutions de schéma en retard : `on: true` sur les
> lumières (C-2, 10/09) et `handoutLibrary` (C-3, 20/09) n'étaient dans aucune scène publiée.
>
> ⚠ Non couvert par un test : la déduction `source: 'image'` — elle exigerait un vrai PNG, et
> `fixtures/synthetic/` n'en porte aucun que le manifeste autorise à créer.
>
> ⛔ **Reste à éprouver à la table** : le double-clic sur `outil-cartes.cmd`, un renommage suivi
> d'une publication, et une vraie suppression sur une carte dont la perte est acceptée.

> ## ✅ TRANCHÉ le 10/09/2026 — renommer, supprimer, et une vignette
>
> Les trois, et **dans l'outil de préparation** : c'est le seul qui a le droit d'écrire sur le
> disque, l'application déployée ne peut pas toucher à `maps/`.
>
> - **Renommer une scène** se fait aujourd'hui en éditant `maps/scenes.json` à la main, sans
>   interface ni validateur — un piège sans garde-fou.
> - **Supprimer une carte** doit emporter ses artefacts : aujourd'hui les orphelins sont seulement
>   **signalés**, jamais supprimés, donc ils restent sur le disque **et dans le dépôt**.
> - **Une vignette** évite d'ouvrir trois cartes pour trouver la bonne. ⚠ Le typedef
>   `SceneLibraryEntry` porte déjà un `thumbUrl` que rien ne référence (dette E-5) : c'est là qu'il
>   trouve son emploi, ou alors il faut le supprimer.
>
> ⚠ Et la dérive à corriger avant d'écrire quoi que ce soit dessus : `features.animated` est écrit
> par le générateur, **absent du typedef et du validateur** du catalogue (dette E-4).
>
> ⭐ **Ordre retenu le 20/09/2026 : C-1 passe devant C-3.** C'est le seul chantier dont tous les
> points sont tranchés — rien n'y attend plus le mainteneur.

**L'existant est asymétrique.** Les **pions** ont déjà un CRUD complet côté outil de préparation :
`/api/tokens/save`, `/api/tokens/delete`, édition par repopulation du formulaire, image bornée à
256 Kio, écriture atomique par renommage. Les **cartes** n'ont **rien** : pas de renommage, pas de
suppression, pas de vignette. Le catalogue est régénéré en bloc par `maps:prepare`, et les artefacts
orphelins sont seulement **signalés**, jamais supprimés.

**Le chantier est donc double** : côté pions, *exposer* l'existant ; côté cartes, *écrire* le CRUD.

**À trancher** :
- **Où ?** Dans l'outil de préparation (qui écrit sur disque) ou dans le panneau MJ (qui lit un
  catalogue statique) ? ⚠ L'appli déployée ne peut pas écrire dans `maps/` ; le CRUD des cartes
  suppose l'outil local. Le mainteneur ne veut pas de terminal — l'outil se lance au double-clic.
- Renommer une scène est aujourd'hui une édition à la main de `maps/scenes.json`, sans interface ni
  validateur. Le CRUD doit-il le couvrir ?
- Vignettes de scènes : le typedef `SceneLibraryEntry` (`js/core/types.js:220`) porte un `thumbUrl`
  et **n'est référencé par rien**. À implémenter ou à supprimer.
- `features.animated` est écrit par le générateur et **absent du typedef et du validateur** du
  catalogue : dérive à corriger avant d'écrire quoi que ce soit dessus.

### C-2 Lumières cliquables comme les portes

> ## ✅ CORRIGÉ le 11/09/2026 — les quatre événements de lumière étaient publiés et **jamais
> appliqués à la réception**
>
> `js/app/networkEvents.js` applique **vingt** types d'événements. Aucun des quatre de la
> lumière : ni `light.toggle`, ni `light.place`, ni `light.move`, ni `light.delete`. Le `default`
> du `switch` rend `false` **sans un mot** : ils sont jetés en silence, comme les publications
> muettes d'E-9.
>
> ⛔ **Et ce n'est pas cosmétique.** `js/app/player.js` porte ce commentaire, qui énonce la
> conception : « des sources, que la tablette a déjà toutes. Deux entrées identiques donnent deux
> champs identiques — rien à publier, rien à désynchroniser. » La tablette **recalcule son propre
> champ lumineux** depuis sa copie de `level.lights`. La prémisse « la tablette a déjà toutes les
> sources » n'est vraie que si les événements lui parviennent — et `scene.load`, seul porteur de la
> scène entière, n'est publié que par la bibliothèque, sur chargement explicite.
>
> **Conséquence** : le MJ éteint une lampe, la vision publiée rétrécit correctement (le brouillard
> est juste, il vient du MJ), **mais le halo reste allumé sur la tablette**, et en couleur. Idem
> pour une lampe posée ou supprimée en séance. Après un F5 la tablette est juste — elle relit
> Firestore — donc le défaut ne se voit qu'en cours de séance.
>
> ### ⭐ Prouvé, pas déduit
>
> Sonde node sur les modules publics, sans toucher un fichier : une campagne à une lampe allumée,
> puis `applyNetworkEvent({ type: 'light.toggle', payload: { levelId, lightId, on: false } })`.
>
> | | `light.on` | sources retenues par `collectLightSources` |
> |---|---|---|
> | avant | `true` | 1 |
> | après | `true` | 1 |
>
> La bascule ne franchit pas la frontière. ⚠ **Ce trou a traversé la relecture des tranches 1 et
> 2, la mienne comprise** : tous les tests de lumière sont **à une seule page**, côté MJ. Aucun ne
> fait franchir la frontière réseau à un événement de lumière. Un test à DEUX pages était la seule
> chose qui pouvait l'attraper.
>
> ### ⚠ Et le balayage complet, pour ne pas crier au loup
>
> 34 types d'événements sont publiés dans `js/`. Cinq ne passent pas par `applyNetworkEvent` :
>
> | type | destinataire |
> |---|---|
> | `view.change` | ✅ traité **directement** dans `js/app/player.js:786` (effet local, sans rejeu) |
> | `ping` | ✅ traité directement dans `player.js:799` et `gm.js:1032` — et le code **dit** pourquoi : « il ne passe pas par `applyNetworkEvent`, qui le laisserait tomber silencieusement » |
> | `diag.ping` | ✅ consommé par son propre abonné dans `js/app/diag.js:1560` |
> | `light.toggle` / `light.place` / `light.delete` | ⛔ **aucun destinataire, nulle part** |
>
> Les trois lumières sont donc les **seuls** types publiés que personne ne reçoit. ⭐ Et le code
> portait déjà l'avertissement, à côté du `ping` : le `default` de `applyNetworkEvent` « laisse tomber
> silencieusement ». Il était écrit, et il n'a pas servi.
>
> ### ✅ Ce qui a été fait, et ce que la porte défend désormais
>
> Les quatre `case` sont branchés dans `js/app/networkEvents.js`, sur le patron de
> `portal.toggle` et `template.remove` — les réducteurs (`setLightState`, `placeLight`,
> `moveLight`, `removeLight`) existaient tous et sont corrects, ils n'ont pas été touchés.
> L'invariant du §7 est respecté : `light.place` et `light.move` ne touchent jamais `on`,
> `light.toggle` est seul à l'écrire et il porte l'état absolu. `light.delete` est idempotent et
> ne remplit pas la console sur un rejeu.
>
> **Deux tests dans `tests/lights.test.mjs`**, et l'assertion porte sur `collectLightSources` —
> la fonction dont la couche de lumière se sert pour savoir ce qui éclaire — et non sur le seul
> drapeau `on` : un test sur le drapeau serait une étiquette, le nombre de sources retenues est
> l'effet. **Prouvé par mutation** : renommer les trois `case` ajoutés fait rougir ces deux tests
> et eux seuls (7 verts, 2 rouges).
>
> ### ⭐ La leçon, plus large que le défaut
>
> **Tous les tests de lumière étaient à UNE SEULE page, côté MJ.** Aucun ne faisait franchir la
> frontière réseau à un événement de lumière. Le défaut a donc traversé deux tranches, leur
> relecture et la mienne — non par manque d'attention, mais parce que **le corpus de tests ne
> pouvait structurellement pas le voir**.
>
> ⛔ **Pour tout chantier qui publie un événement : un test qui le fait RECEVOIR, pas seulement
> émettre.** Un chantier réseau testé d'un seul côté ne prouve que la moitié de son contrat.
>
> ⚠ Et une prémisse fausse a été corrigée en route : j'avais écrit une garde d'idempotence
> justifiée par « une lampe importée n'a pas de champ `on` ». Faux — `normalizeLevel` pose
> `on = true` au chargement. Le test qui devait défendre ce cas impossible a été refait sur le
> fait vrai : c'est **la normalisation** qui rend la garde sûre, et c'est elle qui est testée.

> ## ✅ TRANCHÉ le 10/09/2026 — quatre décisions, et le chantier est cadré
>
> - **Deux états, allumée ou éteinte.** Un clic bascule. ⛔ Pas de troisième état à la manière des
>   portes : « si un jour tu veux empêcher qu'on y touche, on l'ajoutera à ce moment-là ».
> - ⭐ **L'éditeur de lumières — poser, déplacer, supprimer une lampe — fait partie de ce
>   chantier, et c'en est le cœur.** Raison retenue : sans lui, seules les cartes que Dungeon
>   Alchemist garnit de sources sont éclairables. Sur `ferme-isolee` et `marais-hex_16x16`, qui
>   portent **0 lumière**, il n'existe aucun moyen de faire de la lumière sauf une torche portée.
> - **Les joueurs ne basculent PAS une lumière : le MJ seul.** Une lampe décide de ce que six
>   personnes voient, et l'éteindre n'est pas un geste qu'un personnage fait en marchant —
>   contrairement à une porte, que les joueurs continuent d'ouvrir eux-mêmes.
> - **Les marqueurs de lampe se dessinent sur l'écran du MJ seulement.** Une lampe éteinte n'a
>   aucun indice dans le décor : un marqueur côté joueurs dirait « il y a quelque chose ici » dans
>   une pièce noire. La couche `links` a déjà le précédent d'un rendu par rôle.
>
> ⛔ **Reste à faire AVANT la première ligne de code** : les noms d'événements entrent dans la
> table du §7 du cahier des charges — la bascule d'une lampe, et les trois gestes de l'éditeur.
> `CONVENTIONS.md` interdit d'inventer un nom d'événement.

**Ce qui aide** : les portes donnent le patron complet — modèle à états, hit-test partagé entre les
deux vues, événement réseau idempotent, mutation validée avant remplacement, et invalidation de cache
**par signature** plutôt que par appel explicite.

**Ce qui ne se recopie pas** :
- Un `Light` n'a **aucun champ d'état** aujourd'hui. Il faut le champ, sa valeur par défaut à
  l'import, sa normalisation pour les scènes déjà sur disque, et sa validation.
- Il n'existe **aucune couche de rendu des lumières**. Onze couches, aucune pour elles : les lumières
  ne contribuent aujourd'hui que des polygones au masque de fog, elles ne sont jamais dessinées. Le
  MJ ne voit pas où elles sont.
- ⛔ Une porte fermée **ne se dessine pas**, le décor la montre déjà. Une lumière éteinte n'a aucun
  indice dans le dessin : vos cercles rouge/vert doivent être peints **dans les deux états**. C'est
  un écart assumé au patron des portes.
- Le champ doit entrer dans la **signature de vision** de `fogLayer`, sans quoi la bascule ne change
  rien à l'écran — le cache court-circuite.

**À trancher** :
- État **booléen** (allumée/éteinte) ou **à trois valeurs** comme les portes ?
- Cercles visibles **côté joueurs aussi**, ou MJ seulement ? Un marqueur rouge/vert sur la vue
  joueurs révèle une information de MJ. La couche `links` a déjà le précédent d'un rendu par rôle.
- Les **torches portées par les pions** sont un second système de lumière (`Token.emitsLight`). Si le
  MJ clique une lumière fixe, il voudra cliquer une torche — or ce chemin passe aujourd'hui par la
  sélection du pion, pas par un hit-test de lumière.
- Les joueurs peuvent-ils éteindre une lumière ? Les portes, oui, sauf le verrouillage.
- ⛔ Le nom de l'événement doit entrer dans la table du §7 du CdC **avant** d'être implémenté :
  `CONVENTIONS.md` interdit d'inventer un nom d'événement.

### C-3 Handouts — envoi de fichier et bibliothèque de session

> ## ✅ TRANCHE A LIVRÉE le 20/09/2026 (`b762f15`)
>
> `handoutLibrary` sur la campagne (absente sur les campagnes enregistrées = vide, jamais un
> refus), un identifiant enfin **stable**, une seule image affichée à la fois, et l'avertissement
> de taille sans plafond dur. **Aucun nom d'événement réseau nouveau** : `handout.show` et
> `handout.hide` suffisent, rien à inscrire au §7.
>
> ⛔ **Révéler sans campagne reste possible** — capacité du chantier H que la première version avait
> supprimée sans le vouloir. Le statut dit alors, tant que l'image est à l'écran, qu'elle n'est pas
> enregistrée.
>
> ⚠ `HANDOUT_SLOW_LOAD_MS = 2000` est un **jugement**, pas une mesure : à éprouver à la table.
> `HANDOUT_LARGE_DIMENSION_PX = 4096` est dérivé du plafond de texture.

> ## ✅ TRANCHÉ le 10/09/2026 — ⛔ le projet n'héberge AUCUNE image de séance
>
> Le mainteneur a ajouté une exigence qui décide tout : **les images de séance pèsent plusieurs
> mégaoctets et doivent pouvoir être VRAIMENT supprimées après usage**, « sinon on va avoir un truc
> très gros ».
>
> ⛔ **Le fait qui a renversé sa première réponse** : publier une image, ici, c'est la **commiter**
> — le site est construit depuis le dépôt. Or un fichier supprimé **reste dans l'historique git
> pour toujours** : la suppression ne rend pas un octet. Le dépôt porte déjà **77 Mo** d'artefacts
> de cartes publiés. « Supprimer vraiment » est donc impossible par cette route, et c'est
> exactement la raison pour laquelle les sources UVTT sont exclues de git.
>
> **Décision : on garde le lien collé, et on améliore ce qui existe** — conversion d'adresse,
> aperçu, petite bibliothèque de la séance en cours. L'image vit chez le mainteneur ; la
> supprimer, c'est la supprimer chez lui, et le dépôt ne grossit jamais.
>
> ⚠ Écartés en connaissance de cause : **Firebase Storage** (seul chemin qui offrirait envoi en
> séance *et* suppression réelle, mais un produit de plus, ses règles à écrire, un coût à
> surveiller et un amendement à `STACK.md`) ; et **la tablette qui lirait le disque du Mac par le
> réseau local** (l'adresse locale n'est pas dans les domaines autorisés Firebase — le blocage
> déjà consigné).

> ## ✅ TRANCHÉ le 20/09/2026 — les trois points qui restaient
>
> - **La bibliothèque est de la DONNÉE DE CAMPAGNE**, pas de l'état de séance : la liste survit au
>   F5 et d'une partie à l'autre. La décision du 10/09 de ne stocker que des liens collés la rend
>   quasi gratuite — quelques centaines d'octets — et le grossissement redouté ne peut pas se
>   produire par cette route.
> - **Une seule image affichée à la fois.** La bibliothèque et le choix vivent dans le panneau MJ ;
>   la vue joueurs garde son overlay transitoire et rien d'autre, conformément au Zero-UI.
> - **Aucun plafond de taille dur, mais un avertissement MJ.** ⛔ Le plafond est écarté sur un fait
>   technique, pas par confort : l'image vit derrière une URL tierce, et le navigateur ne peut pas
>   connaître son poids avant de l'avoir chargée — CORS interdit la lecture des en-têtes. Un refus
>   « au-delà de N Mo » serait donc contournable et mensonger. L'avertissement, lui, porte sur ce
>   qui s'observe vraiment : un chargement qui traîne, ou une image énorme une fois arrivée.

**L'existant est minimal.** Un `Handout` a **trois champs** : `id`, `name`, `imageUrl`. Il y a **un
seul emplacement actif**, pas de liste, pas d'historique, aucun regroupement par session ni par
campagne. L'`id` est fabriqué à chaque révélation et **n'adresse rien**.

L'image est fournie en **collant une URL**. Les `data:` sont refusés partout sauf pour les pions
(bornés à 24 Kio). La conversion Google Drive existe mais s'appuie sur des **points d'entrée non
documentés qui peuvent casser**.

> ✅ **RÉSOLU le 21/09/2026** (`1ce9674`) — et cette phrase était **à moitié fausse**. Elle
> annonçait que la conversion ne valait « ni pour les fonds de carte ni pour les images de pions » :
> ⛔ les **fonds de carte la faisaient déjà** (`js/ui/gm/importPanel.js`). Seules les **images de
> pions** prenaient l'URL brute — et un lien Drive y passait tous les contrôles, `isPersistableAssetUrl`
> l'acceptant puisque c'est du HTTPS : le pion affichait une page web, en silence.
>
> Les **trois** surfaces qui acceptent une URL collée convertissent désormais, et affichent le même
> message. ⚠ Le commentaire de `handouts.js` portait la même affirmation périmée — il avait survécu
> à sa propre extension.
>
> ⭐ **Troisième affirmation de portée prise en défaut le même jour**, après E-6 et D-4 : « ceci ne
> vaut que pour X » ne se vérifie jamais tout seul, et vieillit mal.

⭐ **Le vrai manque est un chemin d'envoi de fichier.** `maps/tokens/` en a un ; il n'existe aucun
équivalent pour les handouts. C'est exactement pourquoi le mainteneur colle encore des liens Drive.

⛔ **Répondu le 20/09/2026 — voir le verdict en tête de section.** La liste est conservée pour la
trace du raisonnement, pas comme une question ouverte.

**Ce qui était à trancher** :
- Où vivent les fichiers ? Un `maps/handouts/` avec un `/api/handouts/save` sur le modèle des pions,
  ou un stockage Firebase ? ⚠ Le premier suppose l'outil local ; le second sort de « zéro build » et
  demande une décision de coût.
- « Bibliothèque **spécifique à une session** » : le handout est aujourd'hui de l'**état de session**,
  pas de la donnée de campagne. Une bibliothèque par session la rendrait persistante — est-ce
  toujours de l'état de session, ou de la donnée de campagne ?
- Plafond de taille ? Il n'y en a aucun aujourd'hui : un JPEG de 20 Mo en HTTPS passe toutes les
  vérifications.
- Plusieurs handouts affichables à la fois, ou toujours un seul ?

### C-4 Un skill de projet pour les passes UI/UX

> ## ✅ SANS OBJET pour moitié, le 10/09/2026 — et l'autre moitié attend par principe
>
> ⭐ **Le skill « revue par mutation » EXISTE** : `.claude/skills/muter/`. La question posée le
> 16/08 — « en écrire un, les deux, ou aucun » — est donc déjà répondue pour ce candidat-là, et ce
> document ne l'avait pas vu.
>
> **Le skill d'ergonomie, lui, n'est pas écrit, et c'est délibéré** : la conclusion du 16/08 tient
> — il s'écrira **en aval** d'une passe réussie, pour figer ce qui a marché, pas en amont pour la
> guider. ⛔ Ne pas le rouvrir avant qu'une passe d'ergonomie ait effectivement réussi.

**Réponse à la question posée** : aucun skill dédié à l'UI/UX n'est installé ici. Ce qui existe est
`artifact-design`, qui porte sur des pages web publiées, et `dataviz`, qui porte sur les graphiques —
ni l'un ni l'autre ne fait une passe d'ergonomie sur une application.

Mais un skill n'est qu'un fichier : `.claude/skills/<nom>/SKILL.md`, dans le dépôt ou dans
`~/.claude/skills/`. Ce dépôt n'en a **aucun** aujourd'hui. En écrire un aurait de la valeur
précisément parce qu'il porterait les contraintes **de ce projet**, qu'aucun skill générique ne
connaît : le Zero-UI côté joueurs, l'exclusivité mutuelle des outils MJ et leur désarmement au
changement d'onglet, le refus du terminal, la tablette et sa lisibilité à trois écrans, le
débordement du panneau MJ à 1024 px.

⭐ **Second candidat, indépendant** : un skill `revue-mutation` qui porterait le protocole de revue —
muter le code et exiger le rouge, vérifier que le patch touche du code et non une JSDoc, ne jamais
lire un nom de test comme une preuve. Ce savoir-faire a attrapé une vingtaine de faux verts ; il vit
aujourd'hui dans la mémoire de l'assistant et dans `docs/`, pas dans un outil invocable.

**À trancher** : en écrire un, les deux, ou aucun.

> ⚠ **Une moitié de la question est répondue le 16/08/2026.** Le mainteneur a demandé s'il existait
> un skill à *récupérer* pour une passe UX. Réponse vérifiée : **non**. Les skills ne se téléchargent
> pas en session — ils se chargent de `.claude/skills/`, de `~/.claude/skills/` ou d'un plugin — et
> **aucun plugin officiel Anthropic ne porte sur la revue d'ergonomie ou d'accessibilité d'une
> interface**. Les marketplaces existent (`/plugin marketplace add anthropics/claude-plugins-official`
> puis `/plugin install <nom>@<marketplace>`) mais n'offrent rien sur ce sujet.
>
> ⭐ Et l'audit du 16/08 a montré que le skill n'était pas le besoin : ce qui manquait n'était pas
> une méthode, c'étaient **trois faits d'usage** que seul le mainteneur détient (voir le tableau en
> tête de `AUDIT-UX-MJ.md`). Si un skill s'écrit un jour, ce sera **en aval** d'une passe réussie,
> pour figer ce qui a marché — pas en amont pour la guider.

### C-5 ⛔ `mapFromCellPoint` ne veut pas dire la même chose selon le pavage — les pions sont faux en hexagonal

> ## ✅ TRANCHÉ le 10/09/2026 — l'hexagone s'aligne sur le COIN
>
> Le mainteneur a d'abord objecté, et l'objection était juste : « je ne comprends pas pourquoi on
> ne peut pas considérer que la position est le centre. Je ne construirai jamais manuellement des
> murs sur une carte hexa, et la plupart du temps je mettrai des hexagones sur des cartes sans mur,
> c'est pour du combat dans la nature. »
>
> **Réponse mesurée, qui a emporté la décision :**
>
> - on ne peut pas décréter « le centre » parce que la fonction est un **contrat partagé** et que
>   le carré doit garder le coin : les fichiers UVTT donnent murs, portes et lampes sur des
>   coordonnées de **coin**. Déclarer les entiers « centres » décalerait d'une demi-case les 131
>   murs et 40 portes du manoir et les 253 murs du village ;
> - ⭐ mais sur ses cartes hexagonales l'ambiguïté n'est consommée que par **une seule chose** :
>   l'**ancre du masque de brouillard et de lumière**. Mesuré sur `marais-hex_16x16` —
>   `mapFromCellPoint(0,0)` rend **(70, 70)** quand le coin réel de la case vaut **(0, −11)**, soit
>   **70 px à droite et 81 px en bas**. Sur le manoir carré, écart nul. Et ces cartes portent bien
>   **0 mur, 0 portail, 0 lumière**, exactement comme il le disait.
>
> Le chantier est donc **petit pour son corpus** : aligner `HexGrid` sur le coin, plus des tests. ⚠
> Aucun test ne défend aujourd'hui cette géométrie : il en faut avant d'y toucher.

**Trouvé le 16/08/2026** par la relecture du chantier des liaisons, hors de son périmètre. Ce n'est
pas une dette dormante : c'est un **défaut actif**, dès qu'une carte hexagonale porte un pion.

Le contrat `GridAdapter.js` dit « unité de case fractionnaire → pixels carte » sans dire *quel* point
de la case. Les deux implantations ont répondu différemment :

- `SquareGrid.mapFromCellPoint` rend le **coin** : `offset + cellX * pxPerCell` ;
- `HexGrid.mapFromCellPoint` rend le **centre** : `offset + px * (cellX + 0.5*(ligne&1) + 0.5)`,
  c'est-à-dire la formule de `pointFromCell` à l'entier près.

`TokensLayer._drawToken` calcule sa boîte par deux appels — coin haut-gauche et coin bas-droit — ce
qui n'est juste que pour la première convention. Vérifié par le calcul, `pxPerCell` 140, pion 1×1 :

| ligne | largeur dessinée | attendu |
|---|---|---|
| paire | `1,5 × px` = **210 px** | 140 |
| impaire | `0,5 × px` = **70 px** | 140 |

La hauteur est fausse aussi : `√3/2 × px` = 121,2 px au lieu des 161,7 px d'un hexagone pointe en
haut. Le centre dessiné est décalé de 105 px en ligne paire, 35 px en ligne impaire.

**Pourquoi ce n'est pas corrigé tout de suite** : le choix de convention ne concerne pas que les
pions. `mapFromCellPoint` sert aussi au rendu des murs, portails et lumières importés — voir son
commentaire dans `GridAdapter.js` — et l'import UVTT donne ses coordonnées en unités de case
fractionnaires depuis le **coin**. Changer `HexGrid` pour rendre le coin est probablement la bonne
réponse, mais elle traverse `portals.js`, `walls.js`, `blockedEdges.js` et l'import. C'est un
chantier, pas un correctif d'une ligne.

> ⭐ **Mise à jour du 09/09/2026 — la moitié VISIBLE est fermée, la convention reste ouverte.** Le
> mainteneur a vu le défaut en séance sur une carte hexagonale : la zone de déplacement affichait
> « une alternance en damier de rectangles rouges et transparents ». C'était bien ce piège —
> `js/render/layers/moveZone.js` fabriquait la case par différence de deux `mapFromCellPoint`, donc
> 1,5 case en rangée paire et 0,5 en impaire.
>
> Le contrat porte désormais `cellPath(ctx, cell)` : chaque grille trace le contour de sa case — un
> carré pour `SquareGrid`, le vrai hexagone pour `HexGrid`, dont `renderGrid` partage maintenant
> l'unique écriture de cette géométrie. La zone se peint en un seul chemin, ce qui supprime aussi
> les coutures d'alpha entre cases voisines.
>
> ⛔ **Et `cellBounds` n'était PAS la réponse ici** : remplir la boîte englobante d'un hexagone
> déborde par ses coins, en territoire de la voisine **diagonale** — donc annoncerait au joueur des
> cases hors de portée. Épinglé par une sonde à 60 % du segment vers ce centre voisin. ⚠ Le centre
> exact de la voisine, lui, ne peut **mathématiquement pas** attraper ce défaut : la boîte d'un
> hexagone pointe-en-haut est taillée exactement à son emprise et s'arrête pile sur l'arête
> partagée en rangée égale. Une assertion posée là serait restée verte sous mutation.
>
> ⚠ **Ce qui reste ouvert est la convention elle-même** — `mapFromCellPoint` rendant le centre en
> hexagonal et le coin en carré — et ses quatre consommateurs : murs, portails, lumières, import.
> Le rendu des pions (`cellBounds`, G-1) et celui de la zone de déplacement (`cellPath`) sont
> désormais à l'abri ; le reste ne l'est pas.

**Ce qui ferme la question** : trancher la convention dans `GridAdapter.js` — coin, et pas centre —
puis aligner `HexGrid` et vérifier les quatre consommateurs. ⚠ Aucun test ne défend aujourd'hui la
géométrie d'un pion hexagonal ; il en faudra un avant de toucher quoi que ce soit.

### C-6 ⛔ Deux fonctions de désignation en désaccord — avec deux PJ empilés, c'est le mauvais qui franchit

> ## ✅ TRANCHÉ le 10/09/2026 — ⛔ une case, un pion, POUR TOUS LES PIONS
>
> Le mainteneur écarte la correction que je recommandais (mettre les deux fonctions de désignation
> d'accord) et **supprime la cause à la racine** : l'empilement devient impossible, et pas
> seulement entre personnages joueurs — **entre tous les pions, joueurs comme PNJ**. Une règle
> unique, facile à retenir et à expliquer à la table.
>
> ⚠ **Trois points à trancher au moment d'écrire, et qui ne le sont pas :**
>
> - **Les campagnes déjà enregistrées** qui contiennent un empilement seraient refusées au
>   chargement. Les normaliser à la lecture — déplacer le second pion, ou l'envoyer en réserve — ou
>   refuser franchement ? ⛔ Refuser une campagne existante est une régression bien plus chère que
>   le défaut corrigé : c'est la règle qui a déjà été appliquée à `visionBright` et à
>   `ambient.color`.
> - **Les pions de plus d'une case.** Un pion 2×2 occupe une rosette de cases (`cellsOccupied`) :
>   la règle porte-t-elle sur la case d'ancrage ou sur toute l'emprise ? La seconde est la seule
>   cohérente avec ce que la table voit.
> - **Le test « deux PJ empilés »** de `tests/multiLevelJourney.spec.mjs` fige le comportement
>   actuel : il devra bouger avec le correctif.

**Trouvé le 16/08/2026** par la relecture du chantier de l'invite de franchissement. Défaut
antérieur au chantier, mais rendu visible par lui : il se manifeste maintenant sur un escalier.

Deux fonctions désignent « le pion sur cette case » et ne répondent pas la même chose :

- `findHitToken` (`js/input/tokenHit.js`) départage par **identifiant croissant** ;
- `exactTokenAtCell` (`js/input/tokenHit.js`) rend **le premier du tableau**.

Rien n'interdit deux PJ sur la même case — `moveTokenToCell` n'empêche pas l'empilement. Avec
`tokens = [PC_zeta, PC_alpha]`, tous deux sur l'escalier :

1. le joueur tape : `findHitToken` sélectionne **alpha** (identifiant le plus petit), l'invite
   s'allume pour alpha ;
2. il retape : `exactTokenAtCell` rend **zeta**, la sélection saute silencieusement sur zeta et
   l'invite reste allumée — rien à l'écran ne signale le changement ;
3. il retape : c'est **zeta** qui monte à l'étage.

Le joueur lit « Retaper pour prendre l'escalier », retape, et c'est le personnage d'un autre qui
part. `PC_alpha` ne peut jamais franchir. ⛔ **Aucun ordre de branches ne répare ce cas** : l'ordre
inverse rendrait simplement zeta insélectionnable. C'est le désaccord entre les deux fonctions qui
le crée.

**Ce qui ferme la question** : leur donner le même départage — le plus simple étant de faire rendre
à `exactTokenAtCell` le même pion que `findHitToken` à distance nulle, c'est-à-dire l'identifiant le
plus petit plutôt que l'ordre du tableau. ⚠ `exactTokenAtCell` sert aussi au refus « case occupée » ;
vérifier les deux appelants. Le comportement actuel est figé par le test « deux PJ empilés » de
`tests/multiLevelJourney.spec.mjs`, qui devra bouger avec le correctif.

**Pourquoi ce n'est pas corrigé tout de suite** : il faut deux PJ exactement sur la même case, ce
qui ne s'est jamais produit en séance, et le correctif touche un départage dont dépendent la
désignation et le refus de destination — deux chemins que le chantier O a déjà réglés finement.

### C-7 ⛔ On peut ajouter un étage, on ne peut pas en retirer — et UX-01 va rendre l'ajout facile

> ## ✅ TRANCHÉ le 10/09/2026 — un bouton dans la barre d'étage, avec confirmation
>
> Le MJ choisit l'étage, confirme, et l'étage disparaît **avec ce qu'il portait** : ses pions, son
> brouillard, ses liaisons vers les autres étages. Utilisable **en séance**, juste après un import
> raté — c'est le cas qui motive le chantier.
>
> ⚠ **Geste destructeur et sans annulation** : la confirmation doit dire ce qui va être perdu.
> ⛔ La variante « les pions partent en réserve » a été écartée explicitement.
>
> ⛔ **Reste à faire AVANT la première ligne** : le nom d'événement entre dans la table du §7 du
> cahier des charges. ⚠ Et il faut décider ce qu'il advient d'une liaison dont **l'autre** extrémité
> vivait sur l'étage supprimé — la laisser pendante serait un piège silencieux.

**Trouvé le 16/08/2026** en relisant le plan d'implémentation de UX-01. Ce n'est pas un défaut de ce
plan : c'est une conséquence de son succès.

**Le fait, vérifié.** `js/state/store.js` expose `addLevel` et **aucun `removeLevel`**. Il n'existe
ni événement `level.delete`, ni `level.remove`, ni aucun bouton de suppression d'étage dans le
panneau MJ. Le seul moyen de se débarrasser d'un étage est `scene.load`, qui **remplace la campagne
entière** — donc jette aussi les pions posés, le brouillard travaillé et la position de tout le
monde.

**Pourquoi ça devient un problème maintenant.** Jusqu'ici l'onglet Image ne publiait rien : ajouter
un étage en séance ne se produisait pas. UX-01 en fait un geste courant, et `store.addLevel`
**sélectionne** l'étage qu'il ajoute, donc chaque import bascule la table dessus. Deux imports ratés
— une mauvaise adresse, une mauvaise calibration — laissent deux étages morts dans la campagne, pour
toujours, et dans le sélecteur d'étage que le MJ ouvre à chaque changement de niveau.

## ✅ Ce que le mainteneur a tranché le 16/08/2026

**1. Deux gestes, au choix à l'import.** L'onglet Image propose « remplacer l'étage courant » ou
« ajouter un étage ». Les deux besoins sont réels : recaler une carte ratée, et monter un bâtiment à
plusieurs niveaux. ⚠ La branche « ajouter » implique donc quand même d'écrire la suppression
d'étage, qui n'existe pas.

**2. ⭐ Aucun pion ne se place tout seul sur une carte qui vient d'arriver.** Mot pour mot : « si
j'importe une nouvelle carte en milieu de séance, les pions ne doivent pas être automatiquement
placés dessus, ce sera à moi de le faire manuellement ».

C'est un **principe**, pas la réponse à un cas particulier. Il décide d'avance tous les cas de ce
genre : rien ne bouge dans le dos du MJ, sur un plateau que six personnes regardent.

**3. Et le principe se décline différemment selon le geste** — précision du mainteneur le même jour,
qui va plus loin que ce que j'avais compris :

| Geste | Les pions | La carte, côté joueurs |
|---|---|---|
| **Remplacer** l'étage courant | ⭐ **retournent « en réserve »** — ils quittent le plateau, le MJ les repose ensuite | **immédiatement affichée**, quitte à être toute noire tant qu'aucun pion n'y porte de ligne de vue |
| **Ajouter** un étage | **ne bougent pas** : ils restent exactement où ils sont, sur leur étage | ⭐ **pas affichée** — la tablette ne bascule pas. Elle y viendra quand les joueurs iront, par un escalier ou parce que le MJ les y emmène |

⭐ La ligne « ajouter » a une conséquence immédiate et **elle est déjà partie en développement** :
`store.addLevel` sélectionne l'étage qu'il ajoute, donc la table basculait sur la nouvelle carte à
la seconde où le MJ validait. La règle retenue est qu'`addLevel` ne sélectionne que **s'il n'y avait
pas d'étage actif** — l'initialisation d'une campagne, le seul cas où quelqu'un doit bien être
choisi. Voir UX-01 dans `archive/BRIEF-GEMINI-UX-MJ.md`.

### ⛔ « La réserve » n'existe pas, et c'est le cœur du chantier

Un `Token` porte aujourd'hui un `levelId` **et** une `cell`, tous deux obligatoires et validés : un
pion est **toujours quelque part**. Il n'y a aucun endroit où poser un pion qui n'est sur aucune
carte.

C'est donc une notion neuve, et elle traverse le schéma, la validation, la persistance, le réseau et
le panneau MJ. Questions ouvertes, à trancher avant d'écrire :

- **Comment se représente un pion en réserve ?** Un `levelId` nul — qui casse un invariant partout —
  ou une collection séparée dans la campagne, qui en préserve un mais duplique la forme du pion ?
- **Qui la voit ?** La réserve est-elle un fait de jeu partagé, ou un tiroir du seul poste MJ ? ⚠ Si
  elle est partagée, elle transite par le réseau et la persistance ; si elle est locale, elle ne
  survit pas à un F5 du MJ, et les pions seraient perdus.
- **Le fog et la vision** : un pion en réserve n'émet ni vision ni lumière, et ne doit compter dans
  aucun calcul. À vérifier partout où les pions sont balayés — `js/vision/`, `computeReachable`,
  `blockedEdges`.

⚠ **Ne pas confondre la réserve avec la bibliothèque de pions.** La bibliothèque tient des
**modèles** dont on instancie des copies ; la réserve tient **ces instances-là**, celles qui étaient
sur le plateau, avec leurs PV, leurs marqueurs et leur histoire.

⭐ **La réserve rend le placement au doigt indispensable**, et il est déjà briefé : UX-08 fait poser
un pion là où le MJ tape, au lieu de la case (0,0) où ils apparaissent aujourd'hui. Le mainteneur l'a
redemandé de lui-même le 16/08 — « à l'usage je ne suis pas satisfait des pions qui apparaissent
automatiquement tout en haut à gauche, je veux pouvoir choisir exactement où ils apparaissent ». Les
deux besoins sont le même geste : **sortir un pion de la réserve, c'est le poser quelque part.**

### La règle sur les débordements reste, et elle découle du principe

`assertValidCampaign` **borne les pions aux dimensions de leur étage**. Sur la branche « ajouter »,
où les pions ne bougent pas, la question ne se pose pas. Sur la branche « remplacer », la réserve la
dissout : les pions ont quitté le plateau, aucun ne peut déborder.

⛔ Elle ressurgira le jour où quelqu'un voudra « garder les pions en place en remplaçant la carte ».
La réponse est alors **refuser et nommer les pions qui débordent** — jamais les ramener au bord, ce
qui serait le placement automatique que le principe interdit.

## Ce qui reste à trancher

- **Où vit la suppression d'un étage ?** Panneau MJ en séance, ou seulement outil de préparation
  comme le reste du CRUD des cartes (voir C-1, qui porte la même question pour les scènes) ?
- **Que devient ce qui vit sur l'étage supprimé** — pions, murs, portes, masques de fog indexés par
  étage ? ⚠ Les **liaisons** sont le cas dur : `validateLinks` exige deux étages existants et
  distincts, donc supprimer un étage peut rendre la campagne invalide, avec la même conséquence que
  ci-dessus — plus aucune mutation ne passe.

⛔ **Hors périmètre de UX-01** — ne pas l'y ajouter. Le brief Gemini traite une tâche à la fois, et
ce qui reste demande encore les deux arbitrages ci-dessus.

### C-8 ⭐ Découpler les étages : chacun circule chez soi, les joueurs ne voient que ce qu'ils connaissent

> ## ✅ LARGEMENT LIVRÉ, et le reste est tranché le 10/09/2026
>
> Les trois points de « ce qui est voulu » sont faits : **UX-10** a découplé les deux vues,
> **UX-12** a donné aux joueurs leur propre sélecteur limité aux étages **connus** — dérivé du
> masque exploré, sans champ ni événement nouveau, exactement comme ce document l'avait prévu — et
> **UX-15** (`level.show`, 09/09) a donné au MJ le geste explicite qui manquait pour les y emmener.
>
> ⛔ **Ce qui restait est le piège annoncé ici même, et il est confirmé** : `getSessionFog` lit une
> carte mémoire puis **le stockage local du client**. Une tablette neuve — ou dont le cache vient
> d'être vidé, ce qui est arrivé le 09/09 pour le correctif du canal — ne connaît donc que les
> étages que le MJ republie, c'est-à-dire ceux qui portent un PJ. Les joueurs perdent l'accès à des
> niveaux qu'ils ont bel et bien explorés, sans que rien à l'écran ne le leur dise.
>
> **Décision : à la connexion, la tablette réclame les masques explorés de TOUS les étages**, pas
> du seul étage affiché — une fois, au branchement. ⚠ `requestVisionResend` ne demande aujourd'hui
> que `{ levelId: étage actif }` : c'est cette demande qui doit s'élargir.

**Demandé le 16/08/2026, et jamais consigné jusque-là** — le mainteneur : « c'est un truc qu'on
devait faire évoluer à l'avenir ça par contre, on a dû oublier de le consigner ».

## L'état actuel, et pourquoi il gêne

La vue joueurs **suit l'étage actif du MJ**. Il n'y a qu'un seul étage courant pour toute la table,
et c'est le MJ qui le tient. Conséquence : il ne peut pas aller regarder un autre niveau — vérifier
une carte, préparer la suite — sans y emmener les six personnes qui le regardent.

## Ce qui est voulu

1. **Les joueurs ont leur propre sélecteur d'étage**, d'une autre forme que celui du MJ. Référence
   donnée : le projet `E:\Projet_shadowrun`, dont la forme est à reprendre.
2. **MJ et joueurs circulent indépendamment.** Aucun des deux ne fait basculer l'autre.
3. ⭐ **Les joueurs ne peuvent choisir qu'un étage « connu » d'eux** — c'est-à-dire un étage sur
   lequel un pion PJ **a obtenu** une ligne de vue. Précision du mainteneur le 16/08, et elle change
   tout : c'est du **passé**, pas du présent. « Un joueur visite un étage puis le quitte. La map de
   cet étage doit rester sélectionnable du côté des joueurs. Simplement ils n'ont plus de ligne de
   vue active dessus, donc ce sera dans le brouillard de guerre. Les zones préalablement explorées
   visibles mais sans ligne de vue active. »

### ⭐ Conséquence : « connu » existe déjà, et ne demande aucun champ nouveau

C'est **exactement** la définition du masque **exploré** que le fog persiste par étage depuis L-04,
avec ses trois rendus — actuellement visible, exploré mais hors vision, jamais vu. Un étage est
« connu » si son masque exploré existe et n'est pas vide.

⇒ Ni champ de schéma, ni événement réseau, ni migration. La liste des étages offerts aux joueurs se
**dérive** d'un état déjà calculé, déjà persisté et déjà transmis. Et l'affichage d'un étage connu
mais quitté est correct **par construction** : le fog sait déjà peindre « exploré sans vision ».

### ⚠ Le piège qui vient avec, et il faut le traiter dans ce chantier

`requestVisionResend`, dans `js/app/player.js`, réclame la vision **du seul étage actif** :
`payload: { levelId: store.getActiveLevel()?.id ?? null }`.

Or la liste des étages connus est, elle, une propriété de **tous** les étages. Après un F5 de la
tablette — ou après la resynchro au réveil livrée le 16/08 — la vue joueurs risque de ne récupérer
le masque que d'un seul étage, et **sa liste d'étages connus s'effondrerait à un**. Les joueurs
perdraient l'accès à des niveaux qu'ils ont bel et bien explorés.

### ✅ Vérifié le 16/08 — un F5 ne perd rien, une tablette neuve perd tout

Le masque **exploré** est persisté **par étage** dans le stockage local, sous
`rpg_fog_<sessionId>_<levelId>`, et `getSessionFog` retombe sur le stockage quand sa carte mémoire
est vide (`js/state/store.js:1356-1367`). Le poste joueurs écrit ce masque à chaque événement de
fog reçu. Donc :

- **F5 sur la même tablette** → tous les masques déjà reçus reviennent du stockage local. La liste
  des étages connus est intacte. ✅ Aucun travail.
- **Tablette neuve, navigation privée, stockage vidé** → aucun masque local. Le seul apport est
  `requestVisionResend`, qui ne réclame que **l'étage actif**. Le sélecteur n'y offrirait donc que
  les étages dont un masque est arrivé depuis la connexion.

⛔ **Ce second cas ne sera PAS traité, et ce n'est pas un oubli.** Décision du mainteneur le
16/08/2026 : « il est totalement inutile de traiter ce cas spécifique ». Le F5 — le cas courant —
est déjà couvert par la persistance locale ; une tablette entièrement neuve en pleine partie est
jugée trop rare pour son coût. ⚠ Ne pas rouvrir sans que le cas se soit **réellement produit** en
séance. Le numéro UX-11 du brief est laissé en place comme pierre tombale, avec sa raison.

## ✅ Ce que la convention autorise déjà, contre toute attente

⛔ L'interdiction n°2 de `CONVENTIONS.md` — « ne jamais ajouter d'élément d'interface à la vue
joueurs » — **liste explicitement le sélecteur d'étage parmi ce qui a le droit de s'afficher** :
« Seuls la carte, la grille, l'indicateur d'état des portes, les pions, le fog, **le sélecteur
d'étage** et les gabarits s'affichent. »

Il n'y a donc **aucune dérogation à demander** : la convention l'avait prévu, il n'a jamais été
construit. C'est le seul élément du Zero-UI joueurs qui existe sur le papier et pas à l'écran.

## La forme de référence, relevée dans `E:\Projet_shadowrun`

Composant réel : `js/editor.js:318-352` (`renderTabs`), styles `css/style.css:439-455` et
`:1203-1214`, ancrage `index.html:113`. HTML/CSS/JS sans framework, DOM construit impérativement —
même famille technique que ce projet-ci.

- **Barre horizontale d'onglets** au-dessus de la carte, un bouton par étage portant son nom.
- **Au repos** : fond transparent, bordure d'un pixel en couleur primaire, texte en majuscules,
  `padding: 8px 16px`.
- **Actif** : fond plein en couleur primaire, texte foncé, gras.
- **En mode joueur** : la barre devient défilable horizontalement, sans retour à la ligne, avec une
  **cible tactile d'au moins 44 px de haut** — seule concession tactile du composant.
- Un re-clic sur l'onglet déjà actif ouvre les propriétés de l'étage plutôt que d'en changer. ⚠ Sans
  objet ici : la vue joueurs n'a pas d'inspecteur, et n'en aura pas.
- Changer d'étage y **vide la sélection courante** et désarme l'outil actif.

⛔ **Une chose à ne PAS copier : l'accessibilité.** Le composant de référence n'a aucun `role`, aucun
`aria-*`, aucune gestion des flèches — ce sont des `<button>` natifs et rien de plus. La barre
d'onglets MJ de ce projet-ci est conforme depuis R0-04 ; le sélecteur joueurs doit l'être aussi. On
reprend la **forme**, pas le retard.

## ⭐ Le fait qui contredit l'hypothèse de départ : le projet de référence MASQUE, il ne verrouille pas

J'avais supposé que « les joueurs ne peuvent sélectionner qu'un étage connu » voulait dire une
entrée **présente mais grisée**. Ce n'est pas ce que fait la référence, et c'est vérifié :

- **côté MJ**, tous les étages sont listés ; ceux que les joueurs n'ont pas découverts portent une
  bordure en pointillés et `opacity: 0.65`, mais restent **cliquables normalement** — c'est un
  simple rappel visuel (`store.js:1483` côté MJ, `style.css:453`) ;
- **côté joueur**, les étages non révélés sont **retirés de la liste** (`store.js:1479-1483`,
  `isEffectivelyRevealed`). Pas d'onglet grisé, pas de cadenas : **l'entrée n'existe pas dans le
  DOM**.

⭐ **Et c'est probablement le bon comportement, pour une raison que la forme grisée aurait ratée** :
un onglet « Étage 3 » verrouillé apprend aux joueurs qu'il **existe** un troisième étage. C'est une
fuite d'information exactement de la même famille que celles que le fog existe pour empêcher.

⇒ **Recommandation : filtrer à la source, comme la référence.** Si le mainteneur veut malgré tout
un état « visible mais verrouillé », ce n'est pas une copie — c'est une invention, et elle se paie
en information donnée à la table.

## Ce qu'il faut concevoir

- **La notion d'« étage connu ».** ⭐ Elle existe peut-être déjà sous un autre nom : le fog persiste
  un masque **exploré par étage** (`getSessionFog(levelId)`). « Connu » pourrait se lire comme « un
  masque exploré existe et n'est pas vide pour cet étage » — à vérifier avant d'inventer un champ.
  ⚠ Si un champ neuf est nécessaire, il traverse le schéma, la persistance et le réseau.
- **Où vit l'étage actif des joueurs ?** Aujourd'hui `activeLevelId` est unique dans le store. En
  découpler deux demande soit un second champ, soit un état local à la vue joueurs qui ne voyage
  pas. ⚠ La seconde forme est probablement la bonne — c'est un point de vue, pas un fait de jeu —
  mais elle interagit avec la restauration après F5 et avec la resynchro au réveil.
- **Que devient le suivi automatique du MJ ?** Le cadenas 🔒 suspend déjà la bascule automatique
  quand un pion change d'étage. Si les vues se découplent, ce cadenas change de sens : à relire
  avant d'écrire, pas après.
- **Et le franchissement d'une liaison ?** ⭐ La précision du 16/08 le résout presque seule. La vue
  joueurs est **partagée par toute la table sur une seule tablette** — « le joueur » n'existe pas
  individuellement dans ce produit —, donc faire suivre l'écran au pion qui monte emmènerait la
  table entière et abandonnerait les personnages restés en bas.

  ⇒ **Proposition, à confirmer** : personne ne bascule automatiquement. Le franchissement rend
  simplement l'étage d'arrivée **connu**, donc offert dans le sélecteur, et la table décide d'y
  aller ou non. Le pion qui est monté cesse d'apparaître sur l'étage affiché, ce qui est vrai et
  lisible. C'est la même règle que pour l'ajout d'un étage — **rien ne se déplace dans le dos de
  personne** —, et elle vaut alors pour tout le produit.

⛔ **Hors périmètre du brief UX en cours** — ne pas l'y glisser.

### C-9 ✅ Le pion monté — demande du mainteneur, 01/10/2026

> ## ✅ TRANCHÉ le 01/10/2026, en séance de choix multiples
>
> Un pion est **à pied** (comportement d'avant, inchangé) ou **monté**. Le détail qui fait foi est au
> CdC §5.3, §5.3bis « Pion monté » et « Bande de sélection », §6 et §7 (amendement C-9) ; ce qui
> suit ne fait que tracer les choix.
>
> - **Modèle** : un champ `mounted`, booléen, absent = à pied. Pas un quinzième marqueur (Q7 est
>   clos, et un marqueur n'altère jamais le déplacement).
> - **Monté** : budget de déplacement **× 2** ; **aucun portail** franchi, quel que soit son état,
>   portes doubles comprises et sans exception de largeur ; **aucune liaison** depuis la tablette.
>   Le MJ garde son glisser libre.
> - **Icône** : tête de cheval de game-icons.net, CC BY 3.0, dans `assets/icons/mounted.svg` (hors de
>   `status/`). ⚠ Le dessin de Delapouite a été préféré à celui de Lorc **par Claude** : sa crinière
>   pleine reste lisible à 16 px, là où les rayures de Lorc deviennent du bruit. À revoir à la table
>   si besoin, le changer ne coûte qu'un fichier.
> - **Coin bas-droit** : le cheval prend le dernier emplacement de la rangée de badges ; les
>   marqueurs n'ont plus que deux places, puis le compteur « +N ».
> - **Bascule** : le MJ par un bouton de la barre de vitalité ; les joueurs par la **bande de
>   sélection**, verticale, sur le **bord droit**, qui n'existe que tant qu'un pion est sélectionné.
>   En haut le bouton monter / descendre (cheval, ou cheval barré), puis les badges d'état du pion ;
>   un appui sur un badge donne son nom. C'est la 5e dérogation de `CONVENTIONS.md` §8 n°2.
> - **Réseau** : un événement dédié, `token.mounted { tokenId, mounted }`, état absolu, émis par le
>   MJ et les joueurs ; `mounted` reste hors de la liste blanche de `token.update`.
> - **Fichier** : la bande vit dans `js/ui/player/selectionStrip.js`.

### C-10 Refonte de la vue MJ — demande du mainteneur, 01/10/2026

Le constat du mainteneur : la vue MJ est « parfaitement fonctionnelle mais très inesthétique et
relativement peu pratique ». L'étude, avec ses quatre maquettes, est sur le canevas « Refonte de la
vue MJ » (artifact privé du mainteneur). Ce qu'elle a relevé : environ 280 px de bandeaux avant le
premier réglage utile ; des outils qui s'arment à deux endroits (barre « Séance » et onglets) ; une
fiche de pion de 13 champs dans 360 px, affichée même sans pion ; environ 550 styles écrits en ligne,
aucune variable CSS, six couleurs d'accent.

La proposition : **trois zones**. À gauche, un rail d'outils ; les réglages de l'outil armé
s'affichent dans une barre posée sur la carte, entourée d'un liseré doré tant qu'un clic va agir. En
haut, une barre fine : code de table, étages (l'œil marque celui que voient les joueurs), jour/nuit,
Jouer/Préparer. À droite, un inspecteur qui suit la sélection : la scène quand rien n'est choisi, la
fiche du pion sinon. Un seul accent, le doré, réservé à ce qui est actif.

> ## ✅ TRANCHÉ le 01/10/2026, en séance de choix multiples
>
> - **Révision de C-1 (audit UX)** : Fog, Gabarits, Murs et Liaisons cessent d'être des onglets et
>   deviennent des **outils du rail**, réglés depuis la barre posée sur la carte. **Aucune fonction
>   n'est retirée.** Les onglets restants sont Pions et Handouts en Jouer, puis Cartes, Importer,
>   Pions et Grille en Préparer. Les deux modes, et la bascule en un geste sans rien perdre,
>   demeurent.
> - **Diagnostic d'import UVTT** : ce n'est plus un onglet, c'est un lien discret dans Préparer ›
>   Cartes.
> - **Polices** : celles du système seulement. Aucun fichier ni aucune dépendance ajoutés.
> - **Raccourcis** : **aucun nouveau**. On garde Échap et P ; le rail se pilote à la souris.
>
> ✅ **Livré le 01/10/2026** en trois tranches (5d039af, 392f9bb, 99004ca), sans aucun fichier
> ajouté : `panel.js` héberge le rail et les palettes. Détail et points à éprouver à la table :
> `ETAT.md`, « Suite produit ».
>
> ⭐ **Appliqué sans nouvel arbitrage**, parce que le CdC le tranchait déjà : une palette est
> l'ancien onglet, donc l'ouvrir, la fermer ou en changer désarme l'outil, comme le « désarmement au
> changement d'onglet » du §5.5. Un clic d'onglet de l'inspecteur désarme toujours aussi.


### C-11 Refonte de l'outil de préparation — demande du mainteneur, 01/10/2026

Le constat : « on dirait un outil de 1986 ». Une page claire, en six sections empilées, où la même
carte paraissait deux fois (sélecteur de source, puis bibliothèque) et où le journal vivait sous le
pli.

> ## ✅ TRANCHÉ le 01/10/2026, en séance de choix multiples
>
> - **Structure** : trois ateliers — Cartes, Liaisons, Pions — sous une barre du haut, au lieu d'une
>   page à faire défiler.
> - **Cartes** : la liste des sources et la bibliothèque fusionnent en une seule liste ; la fiche de
>   la carte choisie porte faits, comparaison de réglages, renommer et supprimer.
> - **Journal** : une barre d'état fixe, dépliable, plutôt que des notifications qui s'effacent.
>
> ✅ **Livré le 01/10/2026** sans fichier ajouté. Détail : `ETAT.md`, « Suite produit ».
>
> ⭐ **Appliqué sans nouvel arbitrage** : le thème et les polices de C-10, par cohérence ; le
> renommage et la suppression gardent leurs boîtes de dialogue natives, éprouvées par les e2e.

> ## ✅ TRANCHÉ le 01/10/2026, second temps — pions
>
> - **Forme carrée retirée** du fabricant de pions, dans l'outil comme dans la vue MJ : un pion est
>   toujours rond. « Je ne vois pas de raisons qui me pousserait à l'utiliser. »
> - **Bouton « Nouveau pion »** : après « Éditer », rien ne permettait de repartir d'un pion neuf.
> - **Dossiers de pions**, sur un seul niveau : champ optionnel `folder` des entrées de
>   `maps/tokens/catalog.json` (absent = sans dossier). Dans la vue MJ, un volet repliable par
>   dossier, replié par défaut, et une **recherche par nom** qui traverse les dossiers ; dans
>   l'outil, les mêmes volets, dépliés par défaut. Pas de renommage de dossier en bloc.
> - **Bordure parmi seize couleurs** sourdes (`TOKEN_BORDER_PALETTE`), « pas flashy », au lieu du
>   sélecteur complet — fabricant et fiche de pion. ⭐ Appliqué sans nouvel arbitrage, par la règle
>   n°4 : une bordure hors palette déjà posée n'est jamais remplacée, elle paraît en dix-septième
>   pastille tant qu'elle est celle du pion.

### C-13 Le handout devient le « partage d'image » — demande du mainteneur, 01/10/2026

« J'ai envie de complètement changer le fonctionnement du handout » : plus d'URL, plus de
bibliothèque ; un simple outil pour montrer en grand l'image d'un monstre.

> ## ✅ TRANCHÉ le 01/10/2026, en séance de choix multiples
>
> - **Nom** : « Partage d'image ». Le MJ choisit un fichier **local** ; il s'affiche en
>   surimpression sur la vue joueurs, qui le ferment par **une croix**.
> - **Rien n'est sauvegardé** : l'image, réduite au format TV (1920 px au plus grand côté, WebP),
>   **transite** par la RTDB le temps de l'affichage et y est **effacée** à la fermeture. Ni git, ni
>   campagne, ni Firestore, ni localStorage.
> - **La croix ferme pour tous et le MJ le voit** (« Fermée par les joueurs. ») ; le MJ peut aussi
>   fermer.
> - **Un F5 de la tablette fait revenir l'image** tant qu'elle n'est pas fermée ; fermée, jamais.
>
> ⭐ **Appliqué sans nouvel arbitrage**, et dit au mainteneur : un **nœud d'état**
> `session/{id}/sharedImage` plutôt que deux événements `image.show` / `image.hide` — les
> événements sont purgés dès accusé, un F5 ne les retrouverait pas. La fermeture est une
> transaction qui n'efface que l'image qu'on ferme (`decideSharedImageClose`). L'ancien handout
> (bibliothèque, `activeHandout`, `handout.*`) est retiré ; un document qui en porte encore les
> champs se charge sans erreur.
>
> ⏳ **À éprouver sur le vrai Firebase et la tablette** : les e2e passent par le transport de test.

### C-16 Changer de pavage ne touche jamais à la carte — demande du mainteneur, 02/10/2026

« L'outil doit poser les hexagones de la taille voulue, et s'il y a plus d'hexagones qu'il n'y
aurait eu de cases, c'est totalement ok. Mais la carte ne doit jamais changer. »

**Le constat.** Le sélecteur de pavage du panneau MJ ne changeait que `grid.type` : 50 × 50 cases
carrées devenaient 50 × 50 hexagones, soit 6 062 px de haut au lieu de 7 000. Le fond, posé en
« contain » sur `mapExtent()`, rapetissait de 13 % et laissait deux bandes grises que la grille
couvrait (Barrage — Ulric). ⚠ Deux cartes publiées par l'outil de préparation ont le même défaut :
`ferme-isolee` (28 rangées au lieu de 29) et `marais-hex_16x16` (16 au lieu de 19).

> ## ✅ TRANCHÉ le 02/10/2026, en séance de choix multiples
>
> - **L'image est la vérité.** Changer de pavage recalcule le nombre de cases depuis l'image, au
>   pas de la nouvelle grille ; la carte n'est jamais réduite ni déplacée.
> - **`level.grid` est élargi** : il porte en plus `widthCells` et `heightCells` (amendement C-16
>   du §7 du cahier des charges). Pas de nouvel événement.
> - ~~**Pions : même case, sinon réserve.**~~ ⚠ **Remplacé par D-11 le 02/10** : le pion va sur la
>   case qui contient le centre de l'ancienne (l'arbitrage avait été rendu sur une description
>   fausse). Ceux qui ne trouvent pas de case partent en réserve (`token.reserve`). **Le brouillard
>   de l'étage est réinitialisé**, son masque étant calé sur l'ancien pavage.
>
> ⭐ **Appliqué sans nouvel arbitrage** : la largeur de l'image vaut `widthCells × pxPerCell` dans
> les deux pavages (`mapExtent().width` ne dépend pas du type) ; elle ne change donc jamais. Seule
> la hauteur est recalculée — **arrondie au-dessus**, pour que la grille couvre toute l'image et que
> le « contain » rende une échelle de 1 exactement. La proportion vient des dimensions naturelles
> de l'image ; sans image, de l'étendue courante. Les deux cartes hexagonales publiées sont
> corrigées, et l'outil de préparation calcule désormais la hauteur au pas hexagonal.

### C-15 Exemplaires numérotés — demande du mainteneur, 01/10/2026

« Quand j'instancie plusieurs exemplaires d'un même pion, je voudrais que l'outil leur attribue un
numéro […] visible par les joueurs, eux aussi en auront besoin. »

> ## ✅ TRANCHÉ le 01/10/2026, en séance de choix multiples
>
> - **À partir du deuxième** : un exemplaire seul n'a pas de numéro ; poser le deuxième fait du
>   premier le 1 et du nouveau le 2.
> - **Jamais réattribué** : le suivant prend le dernier numéro donné + 1, même si celui qui le
>   portait a été retiré.
> - **Pastille en bas à gauche** du pion, vue de tous ; le nom devient « Gobelin 2 ».
>
> ⭐ **Appliqué sans nouvel arbitrage** : la provenance `token.libraryId` et le numéro
> `token.copyNumber` sont des champs optionnels du pion ; le dernier numéro donné vit dans
> `campaign.settings.copyCounters` — le conteneur réservé aux réglages de campagne qui sont lus.
> Les exemplaires en réserve comptent. Un pion renommé par le MJ garde son nom (seule sa pastille
> porte le numéro). Le premier exemplaire reçoit son numéro par un `token.update`, événement
> existant. ⚠ Avec trois marqueurs d'état, la pastille chevauche le premier : elle est dessinée
> par-dessus.

### C-14 Les barres d'état autour des pions sont retirées — demande du mainteneur, 01/10/2026

« Je ne suis toujours pas satisfait de la représentation des points de vie autour des pions » :

> ## ✅ TRANCHÉ le 01/10/2026 — provisoire, à rouvrir
>
> - **Plus aucune barre d'état autour des pions** : ni la châsse du Chantier R (bande, arc de PV des
>   PJ, anneau d'état des PNJ, encoches), ni l'anneau fin de repli du Chantier Q. Le portrait
>   reprend tout le rayon du pion.
> - **Seuls les cartouches chiffrés restent**, avec la règle de visibilité inchangée : ceux des PJ
>   sont vus par les joueurs, ceux des PNJ par le MJ seul.
> - Les cartouches sont **rapprochés** : leur coin bas-droit se pose sur le bord du portrait
>   (`TOKEN_HP_BADGE_INSET_RATIO`), au lieu de flotter hors de la case.
>
> ✅ **Classé le 15/11/2026** par le mainteneur : le sujet ne sera pas rouvert, les cartouches chiffrés suffisent. (Le 01/10 : « on reviendra sur ces questions un jour, quand j'aurai eu une meilleure idée ».)
> `js/render/tokenSocket.js` et les anneaux de `statusBadges.js` restent en place, dormants, avec
> leurs tests. ⚠ L'état « Indemne / Blessé / Mal en point » des PNJ se règle toujours dans la fiche
> mais ne se voit plus nulle part sur la carte.

### C-12 Les tests quittent le pool `maps/` — consigne du mainteneur, 01/10/2026

Sa suppression de `manoir-rdc` depuis l'outil a fait rougir quatre unitaires : « il faut vraiment
que tu arrêtes de baser des tests sur des maps du pool, parce qu'elles sont toutes susceptibles
d'être supprimées un jour ».

> ## ✅ TRANCHÉ le 01/10/2026, en séance de choix multiples
>
> - Les scènes dont les tests vivent sont **figées dans `fixtures/scenes/`**, avec un catalogue de
>   test que les e2e servent à la place du vrai.
> - La vidéo de `diag.html` §7bis est remplacée, dans le test, par une **petite vidéo figée**
>   (`fixtures/videos/diag-court.webm`).
> - Le garde-fou « au moins un vrai export versionné » se reporte sur **`fixtures/exports/`**.
>
> Règle et inventaire : `FIXTURES.md` §2bis.

---

## D. Décisions produit encore ouvertes

### D-1 ✅ §12 q.9 — SANS OBJET depuis Z-05, et ce n'est pas « tranchée »

⛔ **Cette entrée décrivait une approximation qui n'existe plus.** Jusqu'au 26/08/2026, chaque
lumière produisait un polygone de vision dès qu'un PJ avait une ligne de vue jusqu'à son **centre**
(`vuParUnPJ`) : voir la lampe révélait tout son halo. La tranche Z-05 a **retiré ce code**. Une
lumière n'est plus un œil : elle éclaire — `js/vision/lightField.js` la compose sans aucun
observateur — et c'est la ligne de vue du PJ **vers chaque point** qui décide de ce qui est vu.

Le halo derrière un angle n'est donc plus révélé, et l'approximation n'a plus de support. ⭐ La
question ne se ferme pas par un arbitrage : **elle disparaît avec le code qui la portait.** Voir
`docs/archive/CHANTIER-Z-ECLAIRAGE-REEL.md` §4.6, et le §12 du cahier des charges, qui fait foi.

⚠ Consigné le 09/09/2026 — le journal du 27/08 relevait déjà que ce document ne le reflétait pas.


### D-2 Le vrai nom dans l'historique public

> ## ✅ TRANCHÉ le 20/09/2026 — on laisse l'historique tel quel
>
> ⛔ **Décision du mainteneur.** Le fait qui a pesé : réécrire ne garantit pas l'effacement. GitHub
> garde les anciens objets accessibles par leur empreinte tant qu'un nettoyage n'a pas été demandé
> à son support, et tout clone ou fork existant les conserve. Le bénéfice serait partiel pour un
> coût certain — tous les SHA changent, et les deux machines doivent recôner. ⛔ Ne pas rouvrir de
> ma propre initiative.

L'identité git est corrigée pour l'avenir. ⚠ Le vrai nom du mainteneur reste dans l'historique public
de trois dépôts. Réécrire l'historique est une décision qui lui appartient, et elle n'a pas été prise.

### D-3 Vision dans le noir — la table de référence

> ## ✅ FERMÉE le 21/09/2026 — les deux points ont leur verdict, et ils sont APPLIQUÉS
>
> **1. Le défaut passe de 12 à 1 case** (`js/core/schema.js`). « Mets le défaut à 1 » : un pion créé
> sans valeur explicite voit désormais une case dans le noir — juste de quoi ne pas être aveugle.
> À 12, tout PJ y voyait à 18 m quelle que soit sa race, et les lampes du chantier C-2 ne
> servaient plus à grand-chose. ⚠ Ne déplace rien dans les campagnes existantes : leurs pions
> portent une valeur explicite.
>
> **2. Le plafond passe de 20 à 40 cases** (`js/core/constants.js`). « On avait mis à 20 pour des
> histoires de performance qui ne sont pas vraiment un sujet pour finir. » ⚠ Il borne **deux**
> choses : la portée nocturne **et** le rayon du balayage de ligne de vue en zone éclairée. C'était
> donc un horizon de vue absolu de 30 m, de nuit comme en plein jour — court pour du combat en
> extérieur. Il plafonne aussi le rayon d'une lumière.
>
> ⛔ **Aucune mesure n'a été prise sur la tablette à ce nouveau plafond**, et la décision a été
> prise sans. Le raisonnement qui la rend peu risquée : le balayage de vision coûte en **nombre de
> segments**, pas en rayon, donc l'élargir ne change presque rien tant que rien ne dépasse 20 ; en
> revanche le champ lumineux coûte en **surface**, donc une lampe réglée à 40 coûtera quatre fois
> une lampe réglée à 20. La référence connue est 5,62 ms par image pour 300 ms de budget
> (26/08/2026) : la marge est large, mais elle n'est pas vérifiée pour ce cas.
>
> ### ⭐ Un troisième défaut, trouvé en appliquant les deux premiers
>
> **Deux défauts se contredisaient, et ce n'était pas celui que j'avais signalé qui comptait.**
> `createToken` posait 12, mais le formulaire du générateur de pions — celui que le mainteneur
> utilise réellement — posait **10** (`js/ui/gm/tokenMaker.js`), en quatre endroits.
>
> ⛔ Et surtout : `Math.max(0, parseInt(v, 10) || 10)` **avalait le zéro**. Un pion qu'on voulait
> aveugle dans le noir ressortait à 10 cases, en silence — précisément le réglage que la décision
> ci-dessus rend utile. Corrigé, avec son test. Le `max` du champ est passé de 60 à 40, pour que
> le formulaire cesse de proposer une valeur que le moteur rogne.
>
> ⚠ **Ce qui reste, et qui n'a pas été demandé** : au-delà de 40, le rognage est toujours
> SILENCIEUX côté moteur. Le formulaire ne peut plus l'atteindre, mais un import ou une édition
> directe le peut.

> ## ✅ TRANCHÉ le 20/09/2026 — je propose une table, le mainteneur l'ajuste à la table
>
> Le champ est `visionDim` (`js/core/types.js:170`) : **portée de vision DANS LE NOIR, en cases**.
> Le lot 3 étant fermé, plus rien n'interdit de régler un PJ.
>
> ### La table proposée — ⏳ EN ATTENTE de l'ajustement du mainteneur
>
> | Profil | `visionDim` | Équivalent usuel |
> |---|---|---|
> | Humain, et tout PNJ sans capacité nocturne | **0** | ne voit rien hors des zones éclairées |
> | Vision nocturne courte | **6** | 30 pieds / 9 m |
> | Vision nocturne standard — nain, elfe, demi-elfe | **12** | 60 pieds / 18 m |
> | Vision nocturne étendue — drow, duergar, créature des profondeurs | **20** | 120 pieds en voudrait 24 ⛔ |
>
> ### ⚠ Deux faits relevés en l'écrivant, et qui demandent son verdict
>
> **1. Le plafond est à 20 cases et il rogne EN SILENCE.**
> `VISION_MAX_RANGE_CELLS = 20` (`js/core/constants.js:60`), appliqué par
> `Math.min(token.visionDim ?? 0, VISION_MAX_RANGE_CELLS)` (`js/app/gm.js:551`). Un pion réglé à
> 24 voit donc comme un pion réglé à 20, sans un mot. Soit on relève le plafond, soit la table
> s'arrête à 20 — mais la dernière ligne ci-dessus ne peut pas rester ambiguë.
>
> **2. Le défaut du schéma contredit la première ligne de la table.**
> `createToken` pose `visionDim: overrides.visionDim ?? 12` (`js/core/schema.js:571`) : **tout**
> pion créé sans valeur explicite voit à 12 cases dans le noir, y compris un PNJ humain qui,
> d'après la table, devrait être à 0. ⭐ C'est le point qui change quelque chose à la table de jeu,
> pas la table elle-même. Trois issues possibles, à trancher : garder 12 par commodité, passer le
> défaut à 0 et régler les races nocturnes une par une, ou faire dépendre le défaut de `kind`
> (PJ / PNJ). ⛔ Je n'ai rien changé : modifier ce défaut déplacerait la vision de tous les pions
> des campagnes existantes, et « rien ne se déplace dans le dos de personne ».

Le besoin d'une table est confirmé et le champ existe depuis le lot 1a. ⚠ Ne pas régler un PJ à 0
avant le lot 3.

### D-4 `tests/manuel` — rapatriement à décider

> ## ✅ TRANCHÉ le 20/09/2026, puis RÉSOLU SANS TRAVAIL le même jour — c'était déjà fait
>
> L'arbitrage retenu était : rapatrier dans `verify` les scénarios qui rendent un **jugement**,
> laisser dehors ceux qui prennent une **mesure**. En ouvrant `tests/manuel` pour faire le tri, le
> tri s'est révélé **sans objet**.
>
> ⛔ **Le fait, vérifié le 20/09/2026** : `test:manuel` et `test:gestes` sont **la même commande**
> — `playwright test --project=manuel` (`package.json:20-21`) — et `verify` lance déjà
> `test:gestes` (`package.json:11`). Le projet `manuel` de `playwright.config.mjs:59-61` ne
> contient qu'un fichier, `tests/manuel/gmToolDisarmGeste.spec.mjs`, soit **3 tests**, et ils
> passent donc à chaque porte.
>
> **Ce qui reste hors porte est `tests/mesures/`**, exclu du projet `chromium`
> (`playwright.config.mjs:55`) et lancé par son propre projet. ⭐ Et c'est **conforme à la règle**,
> pas un oubli : une mesure dépend de la machine, donc elle serait instable, donc désactivée un
> jour. Elle n'a rien à faire dans un jugement reproductible.
>
> ⚠ **Ce qui a produit la confusion est un alias en double** : deux scripts `package.json` portant
> le même contenu sous deux noms, dont l'un — `test:manuel` — laissait croire à un territoire non
> couvert. L'alias est conservé (habitude du mainteneur), mais `CLAUDE.md` a été corrigé le même
> jour : il affirmait que `verify` ne couvre pas le geste réel, ce qui est **faux depuis que
> `test:gestes` est entré dans la porte**.

`verify` ne couvre pas le geste réel ; `pnpm run test:manuel` existe pour ça. La cause est corrigée
depuis le 04/08, mais le rapatriement des scénarios dans la porte n'est pas décidé.

---

### D-5 ✅ Qui a le droit d'écrire l'instantané de campagne ? (audit du 22/09, A5)

> ## ✅ TRANCHÉ le 23/09/2026 — la tablette n'écrit l'instantané que si aucun MJ n'est présent
>
> Décision du mainteneur (option 3). La présence RTDB dit si un poste MJ est actif ; tant qu'il
> l'est, lui seul persiste. Un coup joué pendant son F5 reste sauvé par la tablette, et une
> tablette réveillée ne peut plus écraser l'état du MJ.

**Le fait.** La tablette réécrit toute la campagne dans Firestore 250 ms après chaque mutation
locale (`player.js`, `scheduleSnapshot`), comme le MJ. Le dernier qui écrit le document entier
gagne. Le CdC §3 fait pourtant du MJ le nœud autoritaire de la persistance.

**Pourquoi on ne la retire pas d'office.** À sa connexion, un poste n'écoute que les événements
*postérieurs* (`startAfter` sur la dernière clé) et reprend l'état depuis l'instantané. Un coup
joué sur la tablette pendant que le Mac recharge n'existe donc **que** dans l'instantané que la
tablette a écrit. Couper cette écriture perdrait ce coup côté MJ.

**Ce qui est déjà corrigé** (règle 4, sans décision) : au F5 et au réveil, le MJ garde son propre
étage, mémorisé localement comme celui de la table. L'`activeLevelId` du document ne le déplace
plus.

**Les options :**
1. **Laisser tel quel.** Le risque reste un écrasement par un état périmé de la tablette, par
   exemple une tablette réveillée qui écrit avant la fin de sa resynchro.
2. **Le MJ seul écrit, et rejoue l'historique à sa connexion** au lieu de partir de la dernière
   clé. C'est plus juste, mais cela touche le protocole de rétention (voir C1 du plan d'audit).
3. **La tablette n'écrit que tant qu'aucun MJ n'est présent**, ce que la présence RTDB sait dire.

### D-6 ✅ `view.change` : le CdC dit « tablette », le code fait émettre le MJ (audit du 22/09, B6)

> ## ✅ TRANCHÉ le 23/09/2026 — le suivi de caméra est SUPPRIMÉ
>
> Décision du mainteneur : **chaque écran déplace et zoome sa vue indépendamment, toujours.** Le
> MJ ne publie plus son cadrage, le mode `?camera=follow` disparaît, et `view.change` sort du §7
> du cahier des charges comme du code. La vision et le fog ne sont pas concernés : ils n'ont
> jamais dépendu du cadrage.

**Le fait.** CdC §7 : `view.change`, émetteur **tablette**, 10 Hz. Le code, depuis le lot 1b, fait
l'inverse : le **MJ** publie sa caméra à chaque pan et chaque zoom, et une tablette ouverte en
`?camera=follow` la suit. Aucune tablette ne publie la sienne.

**Déjà corrigé, sans décision** : la publication du MJ est limitée à 10 Hz, la fréquence du CdC.

**Les options :**
1. **Amender le CdC** : c'est le MJ qui émet, pour le mode « la table suit le MJ ».
2. **Suivre le CdC** : la tablette émet, et le MJ peut voir ce que voit la table. Il faut alors
   décider ce que le MJ en fait.
3. **Les deux sens.**

### D-7 ✅ Trois écarts entre `ARCHITECTURE.md` et le code réel (audit du 22/09, D3-D5, H1)

> ## ✅ TRANCHÉ le 23/09/2026 — le document s'aligne sur le code, sauf un script retiré
>
> Décisions du mainteneur :
> 1. et 2. **La table §2 est amendée** : `render/* → vision/*, input/*` et `grid/* → movement/*`.
>    Le test d'architecture passe en liste d'autorisations complète.
> 3. **Les trois scripts en usage sont inscrits au §1** ; `measure-firestore-snapshots.mjs` est
>    retiré (sa mesure est consignée dans l'ADR-012, git garde le script).
> 4. **`gridPitch.js` et `importPanel.js` sont inscrits au §4.1**, famille « définition du repère ».

Les tests d'architecture sont désormais assez stricts pour les voir. Chacun est toléré par une
liste d'attente **explicite** dans `tests/architecture.test.mjs`, qui ne doit que rétrécir.

1. **Table §2 : `render/*` importe `vision/*`** (`fogLayer`, `light`, `templates`, `tokens`) **et
   `input/templateHit.js`**, que la table ne liste pas. Faut-il amender la table (c'est l'usage
   réel, et il est sain : le rendu consomme la géométrie de vision), ou déplacer du code ?
   `render/*` reste vérifié par ses interdits en attendant.
2. **Table §2 : `grid/*` importe `movement/reachable.js`** (H1). `cellsInRange` fait partie du
   contrat de `GridAdapter` mais délègue à `movement/`. Les options : amender la table, ou sortir
   `cellsInRange` du contrat pour que les appelants passent par `movement/` directement.
3. **Manifeste §1** : quatre scripts sont absents.
   - Trois sont en usage : `extract-poster.mjs` et `videoProbe.mjs`, importés par `prepare-maps` ;
     `install-status-icons.mjs`, lu par un test.
   - `measure-firestore-snapshots.mjs` est une mesure ponctuelle de l'ADR-012.
   Faut-il les inscrire ou les retirer ?
4. **§4.1** : les exceptions à `pxPerCell` du test comptent `import/gridPitch.js` et
   `ui/gm/importPanel.js`, qui calibrent sans convertir de position. Le document ne les cite pas.

### D-8 ✅ Un grand pion hexagonal peut-il déborder de la carte ? (audit du 22/09, E7)

> ## ✅ TRANCHÉ le 23/09/2026 — seul l'ancrage doit être dans la carte
>
> Décision du mainteneur (option 1). En hexagonal, la rosette est rognée aux bords, comme
> `HexGrid.cellsOccupied` le fait déjà : un grand pion peut se poser en lisière, des deux côtés.

**Le fait.** `schema.js` vérifie les bornes d'un pion **en carré** : `cell.a + sizeCells ≤
widthCells`, avec l'ancrage au coin haut-gauche. En hexagonal, l'emprise est une rosette
**centrée** sur l'ancrage, et `HexGrid.cellsOccupied` la **rogne** déjà aux bords.

**Conséquence actuelle.** Le traitement est asymétrique :
- un pion de taille 2 en colonne 0 est accepté, et sa rosette déborde à gauche ;
- le même pion en dernière colonne est refusé, alors que son débordement à droite est identique.

**Les options :**
1. **Seul l'ancrage doit être dans la carte**, et la rosette est rognée comme le fait déjà la
   grille. Un grand pion peut alors se poser en lisière.
2. **Toute la rosette doit tenir dans la carte**, des deux côtés.

`core/` ne connaît pas la grille : dans les deux cas, la règle s'écrira dans `schema.js` pour le
seul pavage hexagonal.

### D-9 ✅ Règles Firebase : compte technique sans `email_verified` (audit du 22/09, H6)

> ## ✅ TRANCHÉ le 23/09/2026 — on laisse tel quel
>
> Décision du mainteneur. Le risque suppose que le compte technique soit supprimé, puis recréé par
> un tiers alors que l'inscription par e-mail reste ouverte. ⛔ Ne pas rouvrir de ma propre
> initiative.

### D-10 ✅ Trois arbitrages réseau (audit du 22/09, C3, C4, C7)

> ## ✅ TRANCHÉ le 23/09/2026
>
> - **C3 — deux coups vers la même case** : **le MJ arbitre**. Il garde son coup et renvoie au pion
>   de la table sa case précédente par un `token.move` ordinaire. La tablette recule son pion et
>   affiche le retour « case occupée ».
> - **C4 — démarrage hors ligne** : **local, puis reprise**. Après une échéance, la dernière
>   partie de ce poste s'affiche avec un bandeau « hors ligne — rien n'est partagé » ; la
>   connexion continue d'être tentée, et quand elle aboutit l'état partagé est relu et le bandeau
>   s'efface.
> - **C7 — écritures Firestore** : **n'écrire que ce qui change**. Empreinte par document ; le
>   format et la transaction de révision de l'ADR-012 restent intacts.

### D-11 ✅ La géométrie se lit en carré, quel que soit le pavage — cahier des charges, 02/10/2026

> ## ✅ TRANCHÉ, en séance de choix multiples — ⛔ non implémenté
>
> - **Oui, la géométrie d'étage se lit toujours en carré** : amendement de `CONVENTIONS.md` à
>   écrire avec le chantier. Rouvre et remplace l'ancien arbitrage « pas d'hexagones sur une
>   carte à murs » (C-5).
> - **Escaliers et coût de terrain : la case de la nouvelle grille qui contient le centre de
>   l'ancienne.** Deux cases de terrain sur la même case → le coût le plus élevé. Un escalier dont
>   la case d'arrivée est déjà prise par un autre escalier est **signalé au MJ**.
> - **La mesure des couloirs passe AVANT et conditionne** : si l'essentiel des couloirs verticaux
>   d'une case devient infranchissable, le chiffre revient au mainteneur avant toute ligne de code.
>
> **Mesure faite le 02/10 (avant tout code, comme tranché).** Script hors dépôt : connexité des
> cases portes ouvertes et fermées, carré contre hexagonal, géométrie lue en carré. Cinq cartes
> (manoir, ruelle, testnoncuite, testnoncuitenuit, testvideo). **Aucune pièce coupée, aucun
> passage à travers un mur ni une porte fermée, nulle part.** Seul défaut : un centre d'hexagone
> posé **exactement** sur un mur est isolé. Le cas arrive aux rangées impaires dès que les murs
> sont parfaitement sur les bordures (manoir : 142 hexagones isolés, deux couloirs verticaux d'une
> case coupés) ; les exports imprécis (murs à 3–11 px des bordures) y échappent par chance.
>
> - ✅ **Décalage d'un quart de case, toujours** (tranché le 02/10) : au passage en hexagones, le
>   réseau hexagonal est décalé de `pxPerCell / 4` par rapport au quadrillage de la géométrie.
>   Chaque centre est alors à 35 px (à 140 px/case) de toute bordure verticale ; aucun ne tombe
>   exactement sur une bordure horizontale (pas de rangée 70√3, irrationnel) ; les couloirs d'une
>   case restent franchissables dans les deux sens. Mesuré : **0 défaut sur les cinq cartes**.
>   Limite : un mur en diagonale, ou à plus de 35 px d'une bordure, sort de la garantie. Le fond se
>   cale sur le cadre de l'image, plus sur l'étendue de la grille.
> - ✅ **Les pions suivent la règle des escaliers** (tranché le 02/10, **corrige C-16**) : la case
>   de la nouvelle grille qui contient le centre de l'ancienne. Deux pions sur la même case → le
>   second en réserve, MJ prévenu. ⚠ C-16 avait été tranché « même case » sur une description
>   fausse (« une demi-case de décalage ») : à numéro de case égal, un pion en rangée 40 remonte de
>   plus de 5 cases à l'écran.

**Le besoin.** Pouvoir mettre une grille hexagonale **pour les déplacements** sur une carte qui
porte murs, portes, escaliers et lumières — typiquement une carte UVTT importée en carré.

**Le défaut actuel.** Murs, portes et lumières sont stockés en `CellPoint` et lus par la grille
courante (`mapFromCellPoint`). En hexagonal, cette lecture porte le décalage odd-r d'une demi-case,
**discontinu** entre deux rangées, et le pas vertical √3/2 : un mur droit sur l'image n'y est pas
exprimable, et changer de pavage déplace toute la géométrie par rapport à l'image (signalé à la
livraison de C-16).

**La proposition.** La géométrie d'étage se lit **toujours en carré** : `x = offsetX + cellX ×
pxPerCell`, `y = offsetY + cellY × pxPerCell`, quel que soit `grid.type`. Seuls les pions, le
brouillard, le coût de terrain et les extrémités d'escalier suivent la grille. On reste en
coordonnées de case (règle réseau et persistance intacte), c'est déjà la convention UVTT
(`pixels_per_grid`), et avec C-16 changer de pavage ne déplace plus rien.

**Périmètre (à confirmer par une cartographie fraîche avant d'écrire) :**
- une conversion « géométrie ⇄ pixels carte » dans `js/grid/` — ⚠ amendement de
  `CONVENTIONS.md` (espaces de coordonnées), **normatif, au mainteneur** ;
- ses consommateurs, une dizaine : `import/blockedEdges.js` (extraction des segments et seaux),
  `render/layers/walls.js`, `portals.js`, `light.js`, `fogLayer.js` (segments de vision),
  `input/portalHit.js`, `input/lightHit.js`, `ui/gm/wallEditor.js` (accrochage), la pose de lumière
  dans `app/gm.js` ;
- les tests qui figent aujourd'hui la géométrie odd-r — à réécrire, **en mutant chacun** ;
- au changement de pavage (complément de C-16) : extrémités d'escalier (`campaign.links`, lues
  comme des cases entières) et `terrainCost` (indexé `"a,b"`) à convertir — **règle à trancher**,
  proposition : l'hexagone qui contient l'ancien centre de la case ;
- aucune migration : les cartes hexagonales publiées portent 0 mur, 0 porte, 0 lumière.

**Comportements attendus, carte à murs passée en hexagones :**
- murs, portes, lumières, gabarits restent au pixel près ; ouvrir/fermer une porte inchangé (hit-test
  en pixels, MJ comme joueurs) ;
- déplacement : passer d'un hexagone à son voisin est interdit si le segment centre-à-centre croise
  un mur ou une porte fermée (mécanisme L-01 actuel) ; un hexagone coupé par un mur compte du côté
  de son centre ; les grands pions (rosette) sont plus encombrants qu'en carré ;
- vision et lumière : champ calculé en pixels, identique au carré ; brouillard découvert par
  hexagone entier selon son centre, donc **bordure en dents de scie** contre un mur ;
- escalier : franchissement inchangé (le PJ retape son pion sur l'hexagone de l'escalier) ;
- éditeur de murs : accrochage aux coins du quadrillage carré, invisible sous les hexagones ;
  l'accrochage aux sommets hexagonaux est un chantier à part.

**⚠ Ce que le chantier ne règle pas — à MESURER en premier.** Un couloir **vertical** d'une case
(140 px) : les rangées impaires, décalées d'une demi-case, ont leur centre **sur** le mur ; le
couloir peut devenir infranchissable ou se parcourir en zigzag. Les couloirs horizontaux
n'ont pas ce défaut (rangées espacées de 121 px < 140). Mesure proposée, ~30 min : sur une carte à
murs réelle (fixture dédiée, ⛔ jamais une carte de `maps/`), compter les paires de cases voisines
franchissables en carré dont la liaison hexagonale est perdue. Si l'essentiel des couloirs
casse, le chantier reste juste, mais l'usage « hexagones en donjon » restera décevant.

**Estimation.** Moyen : une séance d'autonomie, un peu plus que C-16. Le volume tient aux tests et
aux mutations, pas aux algorithmes (vision, lumière et blocage calculent déjà en pixels).

**À trancher à la reprise :** (1) l'amendement de `CONVENTIONS.md` ; (2) la règle de conversion
des escaliers et du coût de terrain ; (3) lancer la mesure des couloirs avant ou avec le chantier.

### D-12 ✅ De nuit, l'exploré non éclairé montre son décor — 03/10/2026

**Constat de table.** Étage réglé sur Nuit : le pinceau « Révéler » marchait côté MJ, la tablette
restait noire. Le fog arrivait bien ; mais la vue joueurs, toujours éclairée et sans atténuation,
peignait en noir toute zone explorée qu'aucune lumière n'atteint.

**✅ TRANCHÉ.** L'exploré (révélé au pinceau ou déjà vu) reçoit de nuit le même plancher gris que
la vision nocturne (`LIGHT_NIGHT_VISION_FLOOR`), sous son voile d'exploré : c'est le comportement
de jour. ⛔ **Le décor seulement** : un pion n'apparaît côté joueurs que dans le masque VISIBLE
(`tokens.js`) — un ennemi dans une zone explorée hors de vue reste caché. Le halo des lampes reste
lui aussi réduit au visible. Implémenté dans `light.js` (`_construireMasqueVu` : visible ∪ exploré).

### D-13 Czepeku Architect : une image déjà éclairée qui s'annonce noire — 19/11/2026

**Constat.** « Les Armes du Templier » (RDC et 1er étage), importée le 19/11/2026, vient de
`architect.czepeku.com`. Les deux exports portent `lights: []`, `baked_lighting: false` et
`ambient_light: "00000000"` — alors que les foyers, les chandelles et leurs flaques de lumière sont
**peints dans l'image**. Le mainteneur ne peut pas ré-exporter autrement : chez cette source
l'éclairage est forcément cuit, et aucune lumière n'est exportable.

**Ce que fait l'import, et c'est la règle en vigueur.** `ambianceProposee` tient toute valeur
déclarée ≠ 1 pour délibérée et refuse de la contredire par une mesure d'image. Cette règle est née
d'un défaut réel, le 27/08/2026 : `manoir-rdc`, un donjon annoncé noir, était repassé en plein jour
par une devinette sur son image. Les deux étages arrivent donc en **Nuit**, ambiante 0, sans aucune
source : à la table, les joueurs ne verraient que la portée de vision de leurs pions, sur un décor
qui a pourtant l'air allumé.

**Pourquoi ça ne se règle pas par une meilleure détection.** Un export Czepeku et un donjon
volontairement noir sont **indiscernables dans le fichier** : mêmes `lights: []`, même ambiante 0,
et dans les deux cas une image globalement sombre — la luminance moyenne des Armes du Templier est
celle d'une scène de nuit, puisque c'en est une. L'UVTT ne porte aucun champ qui nomme le logiciel
d'origine. Toute règle automatique trancherait donc à l'aveugle, et rejouerait le défaut du 27/08
dans l'autre sens.

**La question, et elle est produit.** Deux réponses tenables :

1. **Ne rien changer.** Deux clics sur « Jour », un par étage, au premier chargement de la carte —
   le réglage vit ensuite dans la campagne. C'est l'état actuel, et c'est peut-être suffisant.
2. **Choisir l'ambiance de départ à la préparation**, dans l'atelier Cartes : une bascule par étage,
   écrite dans le document de scène. Ce n'est plus une devinette mais une déclaration du mainteneur,
   faite une fois pour toutes au moment où il regarde l'image. ⛔ Touche le document de scène et
   l'outil de préparation : rien ne démarre sans arbitrage.

⚠ Ce qui est **hors** de la question : contredire l'ambiante déclarée par une mesure d'image. Cette
porte-là est fermée depuis le 27/08 et D-13 ne la rouvre pas.

## E. Dettes techniques consignées, non corrigées

Aucune n'est un défaut actif. Toutes sont des pièges pour qui viendra après.

| # | Dette | Où | Pourquoi elle est laissée |
|---|---|---|---|
| E-1 | `cellPointFromMap(pointFromCell(c))` n'est **pas** un aller-retour exact en hexagonal : erreur jusqu'à **une demi-case** quand l'erreur sur `cellY` fait basculer le plancher et change la parité | `js/grid/HexGrid.js` | Ne casse pas `computeBlockedEdges`, qui n'évalue que des points réels. Mais les tolérances à `1e-9` du fichier n'absorberaient jamais 0,5 : tout futur code qui supposerait cet aller-retour exact casserait en silence  ⚠ **Mesure du 10/09/2026, au passage de la convention au coin (C-5) : la dette n'est PAS fermee et sa frequence DOUBLE** — sur 1 600 cases entieres a 140 px/case, l'aller-retour sort de la tolerance dans **80 cas avant, 160 apres**, meme pire ecart d'une demi-case. Meme cause (la parite derivee d'un `Math.floor` flottant), victimes differentes : retirer le centrage change simplement quelles valeurs tombent juste sous l'entier. ⛔ Aucun appelant de production n'en depend — les points reels ne sont pas des images exactes de `mapFromCellPoint` — mais tout futur code qui supposerait cet aller-retour exact casserait en silence, deux fois plus souvent qu'avant.|
| E-2 | La clé d'arête `min * cellCount + max` dépasse 2⁵³ au-delà de ~9 741 × 9 741 cases | `js/import/blockedEdges.js` | `allCells()` allouerait 10⁸ objets bien avant. Aucun test ne défend la borne |
| E-3 | Une mutation reste verte : faire juger le verdict R2-03 par un second appel `resumeDecodageFroid(brut, 0)` tout en affichant le net correct | `js/app/diag.js` | Aucun scénario de navigateur ne peut la distinguer, les deux durées d'un Chromium sans charge tombant du même côté du seuil. Ce n'est pas une régression plausible |
| E-4 | ✅ **CORRIGÉE le 20/09/2026** (`2485d39`) — le typedef et le validateur de `js/import/catalog.js` connaissent `features.animated`, **optionnel en lecture** : un catalogue publié avant son introduction reste valide, son absence valant `false`. Délibérément moins strict que `bakedLighting`, parce que refuser une campagne existante coûterait plus cher que la dette. `features.animated` écrit par le générateur, absent du typedef et du validateur du catalogue | `js/import/catalog.js` | À corriger avant d'écrire un CRUD de cartes (C-1) |
| E-5 | ✅ **CORRIGÉE le 20/09/2026** (`e64d84f`) — `thumbUrl` est fabriqué à la publication (`maps/generated/<levelId>.thumb.webp`, 320 px), publié au catalogue, affiché dans l'outil de préparation, emporté par la suppression et signalé comme orphelin. ✅ **Pleinement honorée le 21/09/2026 par la tranche B** : le typedef type désormais le tableau `levels` du catalogue, et le panneau MJ affiche les vignettes. Il n'est plus un vestige. ✅ **TRANCHÉ le 20/09/2026 — à IMPLÉMENTER dans C-1**, pas à supprimer : le `thumbUrl` porte la vignette de la bibliothèque de cartes. Le typedef `SceneLibraryEntry` n'est référencé par rien | `js/core/types.js:220` | Vestige d'une conception antérieure. À implémenter avec C-1 ou à supprimer |
| E-6 | ✅ **DÉJÀ CORRIGÉE le 17/08/2026 par UX-07** (`840d68c`) — cette ligne était **périmée**, et elle a été soumise au mainteneur le 20/09 comme une décision ouverte. Il a répondu « à supprimer » : c'est ce qui avait été fait un mois plus tôt. ⛔ Le champ n'est plus ni écrit par l'import, ni validé, ni normalisé, ni persisté ; il est **toléré en lecture** sur les campagnes enregistrées, jamais refusé. Vérifié le 20/09 : aucune occurrence de `ambient.color` dans `js/` hors commentaires | `js/core/types.js:92`, `js/core/schema.js:932`, `js/import/uvtt.js:422` | ⭐ **La leçon est sur le document, pas sur le code** : une dette reste inscrite après sa correction si le correctif ne vient pas la rayer. Avant de soumettre une ligne de ce tableau à un arbitrage, la vérifier dans le code |
| E-7 | ✅ **CORRIGÉE le 20/09/2026** (`2485d39`) — `computeBlockedEdges` lève désormais, en nommant l'argument manquant, sur le modèle de R-04a déjà présent vingt lignes plus bas. ⭐ Sans risque, vérifié : les **deux** seuls appelants garantissent des arguments non nuls, `gridFor()` levant au lieu de rendre `null`. ⛔ `extractBlockedSegments`, la fonction sœur qui rend `[]`, n'est PAS touchée — ses appelants sont plus nombreux et moins bien cernés. ✅ **TRANCHÉ le 20/09/2026 — rendre l'échec BRUYANT.** ⚠ Relever d'abord **tous** les appelants qui passent `null` pendant le chargement et distinguer ce cas légitime de l'erreur, sous peine de fabriquer un plantage au démarrage. `if (!level \|\| !grid) return new Set()` — un adaptateur nul rend « aucun mur ne bloque », en silence | `js/import/blockedEdges.js:253` | Même forme que le défaut corrigé en R-04a, mais changer le comportement peut casser des appelants qui passent `null` pendant le chargement |
| E-8 | La marge de `DRAG_HOLD_MS` n'est que de **10,8 ms** — appui p95 mesuré à 139,2 ms pour un seuil à 150 | `js/core/constants.js` | C'est ce chiffre qu'il faudra reprendre si la zone morte 150–500 ms est un jour découplée |
| E-9 | ✅ **CORRIGÉE le 20/09/2026** (`99c28fa`) — `publish()` rend une `Promise<PublishResult>` qui **ne rejette jamais** (46 appelants publient sans `await` : un rejet leur fabriquerait 46 rejets non rattrapés), le badge réseau MJ reçoit `onError`, et **deux** écrans cessent d'annoncer un succès qu'ils ignorent. ⭐ Le second — `importPanel` — n'était pas au périmètre : son `catch` était le seul filet du `throw` supprimé, et c'est le panneau d'où viennent précisément les URL `blob:`/`data:` que la garde refuse. Sans lui, la dette se corrigeait à un endroit en se recréant au pire. ✅ **TRANCHÉ le 20/09/2026 — LES DEUX** : `publish()` rend une promesse **et** le panneau MJ gagne une surface d'erreur. Une publication RTDB qui échoue est **invisible** : `publish()` est en « tire et oublie » (`.catch(_reportError)`), **aucun appelant n’enregistre `onError`** — l’erreur part en `console.error` puis en `throw` hors pile — et la bibliothèque de scènes annonce « ✓ chargée » sans attendre la résolution | `js/transport/FirebaseTransport.js:1447`, `js/ui/gm/sceneLibrary.js:132` | C’est ce qui a laissé le défaut du canal (corrigé le 07/09/2026) passer inaperçu plusieurs séances. Le corriger demande soit un `publish` qui rende une promesse — il traverse `Transport.js`, `LocalSocketTransport` et le harnais de test — soit un `onError` branché sur une surface d’erreur du panneau MJ. **À trancher** |
| E-10 | Le filtre qui fait **ignorer** `level.show` au MJ reste vert sous mutation : le bouton publie toujours l étage actif du MJ, et `level.select` synchronise déjà les postes MJ entre eux — un second MJ est donc toujours déjà sur cet étage | `js/app/gm.js` | Garde **défensif**, pas un trou de couverture : il tient si un émetteur publie un jour un autre étage. Même profil qu E-3. ⛔ Ne pas le retirer au motif qu il est vert sous mutation |
| E-11 | ✅ **CORRIGÉE le 11/09/2026 — une échelle PAR AXE.** Le masque de brouillard était isotrope alors que la grille hexagonale ne l'est pas : `reveal`, `paintDisc` et `composeVisible` projetaient les deux axes avec une **échelle unique**, alors que les rangées hexagonales ne sont espacées que de **√3/2 case** | `js/vision/fog.js`, `js/vision/lightField.js` | ⛔ **Elle n'était PAS dormante, et je l'avais classée telle.** Cette entrée disait « sans effet sur les cartes carrées, qui sont tout le corpus de jeu réel » — le mainteneur l'a rencontrée **le soir même** sur `marais-hex_16x16` : un personnage laissé dans le noir y voyait **en couleur** au lieu des niveaux de gris. Le raisonnement était juste sur le corpus et faux sur l'usage — il venait précisément de commencer à jouer en hexagonal |
| E-12 | ✅ **CORRIGÉE le 20/09/2026** (`463ddc3`, puis `ebab9fd`) — d'abord aux deux sites, puis **à la racine** : la formule vit désormais dans `GridAdapter.mapExtent()`. Voir E-13. ✅ **TRANCHÉ le 20/09/2026 — à corriger MAINTENANT**, avec son propre test à rangées impaires. ⚠ **Trouvée en corrigeant E-11, non corrigée à ce jour.** La largeur de carte sur laquelle le masque est réétiré vient de `mapFromCellPoint({ cellX: widthCells, cellY: heightCells })`, et ce point **porte le décalage odd-r** `0,5 × (rangée & 1)`. Sur une carte hexagonale à nombre de rangées **impair**, la largeur sort donc d'une demi-case trop grande et tout le masque est étiré horizontalement | `js/render/layers/fogLayer.js:475`, `js/render/layers/light.js:710` | **Mesuré** sur 16 colonnes à 140 px/case : 15 rangées → largeur 2 310 px au lieu de 2 240, soit +3,13 %, donc **0,47 case** de dérive à la colonne 15 ; 16 rangées → **exactement zéro**. ⛔ Le cas du mainteneur n'est PAS touché : `marais-hex_16x16` a 16 rangées, un nombre pair. Et aucune carte carrée ne l'est, le décalage odd-r y étant nul. Le correctif tient en une ligne par site — dériver la largeur de `widthCells × échelleX` plutôt que d'un coin — mais il demande son propre test à rangées impaires, et je ne l'ai pas ouvert la nuit où E-11 est passée |

> ### ⭐ E-11 — ce que la mesure a montré, et pourquoi le symptôme était la COULEUR
>
> Le contenu n'occupait que **86,6 %** de la hauteur du masque, donc tout remontait quand la
> couche réétirait ce masque sur la carte. Relevé sur sa carte exacte, 16×16 à 140 px/case :
>
> | rangée | écart entre le pion et la zone peinte |
> |---|---|
> | 0 | 0,07 case |
> | 4 | 0,53 case |
> | 8 | **1,00 case** |
> | 15 | **1,81 case** |
>
> Le personnage se tenait donc **hors** de la zone désaturée, peinte une à deux cases plus haut.
> ⚠ Et ce n'est pas propre au gris : le **voile de brouillard** et le **champ lumineux** sortent du
> même masque, donc ils étaient décalés d'autant. Sur un marais de nuit sans mur, un voile décalé
> d'une case ne saute pas aux yeux ; le gris, lui, l'a révélé.
>
> ⭐ **Et la cible était déjà écrite ailleurs dans le code** : `isCellVisibleInMask` — la fonction dont
> la vue joueurs se sert pour décider si un pion est dessiné — place la case (a,b) au pixel
> ((a+0,5)×8, (b+0,5)×8). Le masque est donc un espace de cases **uniforme**, et c'est exactement
> ce que la projection par axe rétablit.
>
> ⚠ **Conséquence assumée** : un disque tracé en pixels carte devient une **ellipse** en espace
> masque dès que les deux échelles diffèrent, ce que `ctx.arc()` ne sait pas produire. Les disques
> sont donc approximés par un polygone de 32 sommets projeté sommet par sommet. Sur une grille
> carrée le polygone redonne un cercle — **inscrit**, donc rentrant de `1 − cos(π/32)` = 0,48 %
> du rayon, soit 0,04 px de masque pour un pinceau d'une case et 0,19 px pour cinq. C'est sous
> le pixel, donc sans effet visible ; ⛔ mais ce n'est pas « pas un pixel ne bouge », et la
> première rédaction de cette entrée l'affirmait.
>
> ⚠ **Et les masques déjà ENREGISTRÉS pour un étage hexagonal** ont été écrits avec l'ancienne
> échelle : ils resteront décalés jusqu'à ce que la zone soit réexplorée. Les dimensions du PNG ne
> changent pas, donc rien ne se refuse au chargement — c'est un résidu, pas une panne. ⛔ Aucune
> carte carrée n'est concernée.
>
> **Prouvé par mutation** : rétablir l'échelle unique sur les trois sites fait rougir le test
> hexagonal **et lui seul** — le test de non-régression carrée reste vert. Les deux moitiés de la
> promesse sont donc défendues.

---
| E-13 | ✅ **CORRIGÉE le 20/09/2026** (`ebab9fd`) — et elle était **plus grave que décrite ici**. Le coin bas-droit ne servait pas qu'au cadrage : il étirait aussi `backgroundLayer.render`, donc **l'image de décor elle-même**, et plaçait la vidéo de fond. Sur une carte hexagonale à rangées impaires, les murs dessinés ne tombaient donc pas sur les arêtes de la grille — un défaut d'ALIGNEMENT, pas de cadrage. ⭐ Corrigée à la racine : `GridAdapter.mapExtent()` remplace la formule aux **six** sites. C'est sa duplication qui avait permis de n'en corriger que deux avec E-12. ⚠ **Trouvée le 20/09/2026 en cartographiant E-12, même famille.** Le **cadrage caméra** dérive lui aussi les dimensions de la carte d'un coin qui porte le décalage odd-r : `fitActiveLevel` centre le pan sur `bottomRight / 2` et règle le zoom sur `bottomRight`, tous deux issus de `mapFromCellPoint({ cellX: widthCells, cellY: heightCells })` | `js/app/gm.js:663`, `js/app/gm.js:693`, `js/app/player.js:462`, `js/app/player.js:492` | Sur une carte hexagonale à nombre de rangées **impair**, le cadrage d'ouverture est 3,13 % trop large et le centre décalé d'un quart de case. ⛔ **Sans effet sur une grille carrée ni sur un nombre de rangées pair** — même démonstration que E-12. Le correctif est le même : dériver de `origine + nbCases × échelle` par axe. ⚠ Tenu HORS du correctif E-12 délibérément : E-12 touche le rendu du masque, celui-ci touche la caméra, et mélanger les deux aurait élargi le rayon d'explosion d'un correctif à une ligne |
| E-14 | ✅ **CORRIGÉE le 21/09/2026** (`871c911`) — `main({ outDir })` sur le modèle de `prepareMaps({ mapsDir })`, et le test écrit dans un dossier temporaire. ⭐ La preuve n'est pas un test vert : `git status --porcelain` est vide de tout fichier de `maps/` après la **porte complète**, et la mutation qui fait ignorer `outDir` écrit réellement une sonde dans le dépôt. ⚠ **Trouvée le 20/09/2026, et PRÉ-EXISTANTE.** Un test unitaire écrit dans le dépôt : `tests/importResample.test.mjs` appelle `importUvttMain()`, c'est-à-dire le **vrai script d'import**, qui écrit `maps/minimal.json` et `maps/minimal.webp` | `tests/importResample.test.mjs:67`, `scripts/import-uvtt.mjs:74` | ⭐ **C'est une pratique établie, pas un accident** : `maps/minimal.json` a été recommité à chaque évolution du schéma de campagne — portes à trois états, réserve, lampes — et il l'a encore été ce jour-là pour `handoutLibrary`. Le défaut n'est donc pas le contenu, qui est juste et validé par `validateCampaign`, mais le **mécanisme** : la porte laisse l'arbre de travail sale, et un `git status` après `verify` ne veut plus rien dire. ⛔ **Aucune urgence et aucun risque de perte** — la sortie est déterministe et versionnée. À reprendre en faisant écrire le test dans un dossier temporaire, comme `tests/prepare-maps.test.mjs` sait déjà le faire |
| E-15 | ⚠ **Ouverte et refermée le 21/09/2026, consignée pour la forme qu'elle avait.** L'importeur UVTT rognait les portées de lumière à **20 EN DUR**, sans lien avec `VISION_MAX_RANGE_CELLS` | `js/import/uvtt.js:369` | ⭐ Invisible tant que les deux valeurs coïncidaient. Le jour où le mainteneur a porté le plafond du moteur à 40 (D-3), le moteur a su rendre un halo de 40 cases mais **aucune carte importée ne pouvait en déclarer un** — or c'est de là que vient la quasi-totalité des lumières du projet. L'avertissement annonçait même « portée 0..20 » à côté d'un moteur qui acceptait 40. ✅ Aligné le jour même, avec un test qui défend **l'accord entre les deux**, pas une valeur. ⛔ Aucune carte du dépôt n'a changé : vérifié par republication, aucune portée réelle ne dépassait 20. ⭐ **La leçon : une constante recopiée en dur ne se voit pas tant qu'elle est juste.** Après tout changement d'une borne, chercher ses jumelles littérales |

## F. Leçons de méthode, pour ne pas les repayer

- ⛔ **`verify` vert en local ne vaut pas vert en CI.** Le 13/08, l'option « Hexagonale (pointe en
  haut) » a fait déborder le panneau MJ de 15 px sur le runner Linux, dont les fontes sont plus
  larges, et passait sur le poste du mainteneur. Un test de mise en page dépend des fontes de la
  machine : la contrainte doit être **structurelle** (`width: 100%; min-width: 0`) et non
  cosmétique — raccourcir le libellé n'aurait protégé que jusqu'au prochain libellé.
- ⛔ **Ne jamais mettre de backticks dans un commentaire situé à l'intérieur d'un template literal.**
  La chaîne se termine là, et l'application ne démarre plus. Le symptôme est un `waitForApp` qui
  expire, pas une erreur de syntaxe lisible.
- ⛔ **Toute exécution de `test:unit` recopie `js/` dans `_site/`** — `tests/sitePackage.test.mjs`
  appelle `buildSite()`. Muter un fichier, lancer la suite, puis restaurer `js/` laisse la mutation
  **figée dans `_site/`**, que `.gitignore` masque.
- ⭐ **Une revue adversariale par sous-agent trouve ce qu'une relecture rate.** Le 13/08, deux agents
  ont sorti un bug réel déjà déclaré correct et dix mutations survivantes dans des tests neufs.
- ⚠ **Un message de commit qui cache son contenu coûte un aller-retour complet.** G-01 avait été
  livrée dans un commit intitulé `docs(...)` qui transportait trois fichiers de code : le travail a
  été réclamé deux fois par écrit alors qu'il était fait.
- ⛔ **Le harnais e2e est FIDÈLE là où le vrai canal est LOSSY.** Le 07/09/2026, `scene.load` et
  `token.add` n’arrivaient **jamais** à la tablette en prod : Realtime Database ne stocke ni `null`,
  ni tableau vide, ni objet vide — la clé disparaît de ce qui est écrit — et le payload amputé était
  refusé par le réducteur (« `tokens` doit être un tableau »), la table restant sur la carte
  précédente. Or `tests/browserTestTransport.mjs` est un `BroadcastChannel` à clone structuré, donc
  **fidèle** : les 206 e2e étaient verts, y compris un cas écrit exprès avec la vraie carte du
  village. **Un vert e2e ne dit rien du chemin `FirebaseTransport`**, que rien n’exerce ; le seul
  garde-fou possible est un test unitaire qui **modélise** la perte — `tests/transport.test.mjs`.

---

## G. Idées venues de la veille — test de Project Nat20 du 03/11/2026

> **Provenance.** Séance d'observation de Project Nat20 (`https://project-nat20.com/`), VTT 3D
> commercial dans le navigateur, menée depuis le poste Windows à la demande du mainteneur ; compte
> rendu reçu le 03/11/2026 (`TEST-NAT20-2026-11-03.md`, **hors dépôt** — le manifeste est fermé,
> donc son contenu utile est recopié ici). Cadre qu'il avait fixé : **s'inspirer, jamais copier**,
> l'outil reste strictement privé ; observation **par l'usage** (gestes, rendu, requêtes), aucun
> décorticage de bundle ; compte gratuit créé par lui, cartes importées par lui.
>
> ⛔ **Rien dans cette section n'est tranché, et aucune ligne n'autorise un chantier.**
>
> **Ce que le test n'a PAS pu établir** : la vue joueur (il faudrait un second compte invité), la
> fluidité (navigateur en arrière-plan, `rAF` bridé à ~1 image/s : le chiffre ne vaut rien), et
> surtout **les lumières** — les deux `.uvtt` disponibles sur ce poste en portent **zéro**.
>
> ⛔ **Écarté d'emblée**, parce que le CdC l'exclut ou que c'est hors besoin : dés 3D, fiches, tchat,
> musique, calendrier, droits délégués par joueur, carte du monde et voyages animés, filtrage du
> brouillard côté serveur (sans objet : personne n'inspecte la tablette castée).
>
> ⛔ **Contre-exemple relevé, à ne pas imiter** : chez eux, activer les ombres envoie un `PATCH`
> **puis recharge toute la scène** — `lobby`, scène, permissions, trois catégories d'assets, et la
> liste des cartes redemandée **quatre fois** pendant un import. Notre modèle d'événements par delta
> est plus économe. Et leur rendu est **Babylon.js / WebGL2** à cartes d'ombres GPU : rien n'y
> ressemble à un polygone de visibilité, et rien ne se transpose à un canvas 2D sans build
> (`STACK.md`).
>
> ⚠ **État laissé chez eux** : page de test avec le fond `manoir-rdc`, ombres allumées, obscurité
> « nuit noire » ; les deux cartes restent dans la bibliothèque du compte.

### G-1 ⭐ Le plafond d'intensité des lumières UVTT — la seule qui touche le rendu à la table

**Ce qu'on fait aujourd'hui, vérifié dans le code** : `js/import/uvtt.js:382-411` relève l'intensité
la plus forte de la carte et divise toutes les autres par elle — la plus forte **vaut donc 1**.
C'est le point 8 du CdC (~l.1008) : « l'intensité garde ses écarts », choix fait contre le rognage
à 1 parce que Dungeon Alchemist écrit `intensity: 6.0`, sur une échelle indéterminée.

**Ce qu'ils ont constaté** : leur journal du 1er novembre ramène la plus forte à **30 %**, les
autres en proportion, parce que les cartes Dungeon Alchemist « paraissaient délavées ».

**Pourquoi c'est ouvert chez nous** : c'est exactement le même geste, avec un plafond différent, et
nous n'avons jamais regardé une carte DA éclairée sur le vidéoprojecteur. La recette matérielle
*contraste du vidéoprojecteur sur fonds clairs et sombres* est encore ouverte dans `ETAT.md`.

**Ce qui la ferme** : un export Dungeon Alchemist **qui a des lumières**, comparé à plafond 1 et à
plafond 0,3, **sur le vrai vidéoprojecteur**. ⛔ Aucun critère de rendu ne se coche sans le matériel.
⚠ Le changement est petit en code (un facteur) mais **normatif** : il réécrit le point 8 du CdC, et
l'opacité du halo suit l'intensité, donc il déplace aussi le rendu des lampes et des torches.

### G-2 La vignette d'abord à l'arrivée de la tablette

**L'idée** : l'écran casté affiche la vignette tout de suite, la carte complète ensuite, au lieu de
rester noir pendant le décodage. Chez eux, la table s'ouvre « en vignette d'abord ».

⭐ **Le compte rendu se trompe sur le coût** : il annonce « sortie supplémentaire de `maps:prepare`
→ manifeste fermé ». **Les vignettes existent déjà** — `prepareThumb` écrit
`maps/generated/<levelId>.thumb.webp` à 320 px (`scripts/prepare-maps.mjs:1035`, `:1717`), le
catalogue les publie (`thumbUrl`), l'outil de préparation et la bibliothèque MJ les affichent.
**Aucun fichier nouveau, aucun amendement du manifeste.**

**Ce qui reste réellement ouvert** : la vue joueurs **ne lit jamais** `thumbUrl` — aucune occurrence
dans `js/app/player.js`. La question se réduit donc à peindre cette vignette pendant le décodage du
fond, ce que le chantier N chiffre à ~490 ms sur Mac et **1 118 ms sur tablette**. ⚠ Deux points à
trancher avec : le cas du **fond animé**, et le fait qu'une vignette étirée est un rendu faux
pendant une seconde — ce qui est peut-être préférable à du noir, mais c'est un choix d'affichage,
pas une évidence.

### G-3 Le bilan géométrique « N murs, N portes, N lumières »

**Pourquoi** : repérer d'emblée une carte importée sans géométrie. `ETAT.md` (~l.148) garde la trace
d'une mesure de lumière faussée précisément parce que le balayage « rabat sur une liste de murs
**vide** » — 2,65 ms sans murs contre 45,5 ms avec 1 338 murs, un facteur 17 pris pour un résultat.

⭐ **Déjà là pour l'essentiel, vérifié** : la fiche de carte de la bibliothèque MJ affiche
« N murs · N portes · N lumières » (`js/ui/gm/sceneLibrary.js:304-306`), et le catalogue porte
`features.{walls,portals,lights}`. Ce qui manque est donc étroit : le compte est **par carte**, pas
**par étage** (la préparation agrège), et la ligne de confirmation au chargement ne dit que les murs
et les portes (`sceneLibrary.js:172`). Petit, affichage MJ seul, aucun événement.

### G-4 Masquer les repères de portes et de lumières côté MJ, sans changer leur effet

**Pourquoi** : sur `manoir-rdc`, **40 pastilles de porte** chargent la vue au point qu'eux-mêmes ont
ajouté l'option. Chez eux, décocher « Montrer les portes et les lumières » masque les pastilles et
les icônes ; l'effet reste entier.

**Vérifié** : rien de tel n'existe chez nous. Réglage **local** au poste MJ, aucun événement réseau,
aucune incidence joueurs. Petit.

### G-5 ❌ ABANDONNÉ, hors périmètre (03/12/2026) — garder la géométrie par fond, et savoir la reprendre du fichier

> ❌ **Abandonné le 03/12/2026 par le mainteneur : « C'est jamais, il faut complètement le sortir du scope ».** Ce n'est pas un report. ⛔ Ne plus le reproposer. Le texte ci-dessous ne reste que pour l'histoire.

**Aujourd'hui** : l'amendement UX-13 (CdC ~l.1014) dit que `level.replace` remplace le contenu d'un
étage **« géométrie vidée »**, met les pions en réserve et réinitialise le brouillard.

**Chez eux** : chaque fond garde ses murs, portes, lumières et réglages — changer de fond les range,
y revenir les rend — et un bouton « Reprendre murs, portes et lumières de la carte » rejoue le
fichier en préservant les retouches faites à la main.

⛔ **Arrêt et question au mainteneur** : cela amende le contrat d'un événement du §7. ⚠ À noter pour
l'arbitrage : l'esprit de la règle 4 (« rien ne se déplace dans le dos de personne ») **plaide pour**
leur comportement — remplacer un fond ne devrait pas détruire une heure de retouche de murs — mais
la règle ne tranche pas la forme, et la mise en réserve des pions, elle, est délibérée. Grande.

### G-6 L'ordre des étages déduit du nom des fichiers

**Chez eux** : chaque niveau est une page, et l'ordre d'empilement se déduit du nom des fichiers
(cave, rdc, first, 2e… ou des numéros).

**Chez nous, vérifié** : l'ordre vient de la recette — `lvlSpec.order`, à défaut l'**index de
déclaration** (`scripts/prepare-maps.mjs:1186`, tri l.1703). Mais le vocabulaire existe déjà à
moitié : la préparation sait humaniser `manoir-rdc` en `Manoir — RDC` et connaît `rdc`, `r1`, `sud`
(~l.353). ⚠ Si l'heuristique est retenue, elle **se dit** dans les avertissements : le fichier porte
déjà la règle « une suggestion silencieuse est un ordre déguisé » (~l.524). Petit, outil de
préparation seulement.

### G-7 📋 Zones attachées à un pion — cadrée le 04/12/2026, au backlog après L'Ombre du Seigneur Démon

> **Cadrée** : `docs/CADRAGE-G7-G8-2026-12-04.md` §1, et recensement de 40 cas tirés des livres
> (Warhammer 4e, Cthulhu 7e, Imperium Maledictum, L'Ombre du Seigneur Démon), livre, page et
> citation à l'appui : `docs/RECENSEMENT-ZONES-G7-2026-12-04.md`. Mécanique générique : un gabarit
> cercle qui porte l'identifiant d'un pion. ⛔ Rien de codé.
>
> ✅ **TRANCHÉ le 04/12/2026** (cadrage §3) : `template.place` étendu (`attachedTo`, `obscures`),
> aucun nom nouveau ; zone centrée sans mouvement dit : choix du MJ à la pose, « fixe » par
> défaut ; trois lots (carte seule, ténèbres, liaison `mj.aura` en version 3).
>
> ✅ **TRANCHÉ le 07/12/2026** (lot 2, ténèbres, cartes de décision) : un pion est « dans » la zone
> s'il y est **entièrement** ; ténèbres sur le **cercle seul** ; `partial` **réduit la vision du Mac**
> à **2 cases** à travers la zone ; dans des ténèbres totales, le **porteur voit normalement** et tout
> autre pion qui y entre **perd la vision** ; un pion que les joueurs déplacent reste **dessiné
> estompé** dans des ténèbres totales (les autres disparaissent).


Cercle ou carré qui suit le pion, et qui peut cacher les pions à l'intérieur. Utile en combat.
Nouvel objet réseau, donc nouvel événement au §7 : ⛔ ne rien démarrer, et le nom de l'événement est
précisément le genre de décision qui s'arrête. Grande, à discuter.

### G-8 📋 Dessin à main levée du MJ, caché par le brouillard — cadrée le 04/12/2026, au backlog après L'Ombre du Seigneur Démon

> **Cadrée** : `docs/CADRAGE-G7-G8-2026-12-04.md` §2. ⛔ Rien de codé.
>
> ✅ **TRANCHÉ le 04/12/2026** (cadrage §3) : trait publié au relâcher, gardé par étage, effacé
> trait par trait ; `drawing.add`, `drawing.remove`, `drawing.clear`.
>
> 🟡 **Fait et vérifié le 07/12/2026, non publié** (branche `claude/project-thread-jdvu0g`) : voir la ligne G-8 de la table « Suite produit » d'`ETAT.md`. Choix de détail faits sans arbitrage, à confirmer à la table : rang 3b du calque, plafonds (100 points, 50 traits par étage), couleurs et épaisseurs, « Tout effacer » sans confirmation comme les gabarits.


Visible en direct côté joueurs, masqué par le brouillard comme le reste du décor. Cohérent avec une
vue joueurs passive (rien à manipuler du côté tablette). Nouvel événement §7 : même arrêt que G-7.
Moyenne.

### G-9 ⚠ Ce que le compte rendu n'a pas retenu, et qui touche un chantier déjà ouvert

Leur sélecteur d'import accepte **`png`, `jpg`, `webp`** autant que `.dd2vtt`, `.df2vtt`, `.uvtt`,
et leur mode « Tracer et modifier les murs » (sommet par sommet, Ctrl+glisser, Ctrl+Z) permet
d'armer à la main une image nue. **Inférence, pas observation** : le test n'a pas exercé ce chemin.

Pourquoi c'est noté : chez nous, l'outil de préparation **n'avale que de l'UVTT**, et les 152 packs
du mainteneur sont des **images**. Un éditeur de murs existe déjà (`js/ui/gm/wallEditor.js`). Le
chantier « exploiter les cartes images » est ouvert et rien n'y est décidé ; cette observation dit
seulement qu'un outil commercial tient ce chemin pour praticable. ⛔ Elle ne vaut ni cadrage, ni
autorisation, et la licence des cartes reste le domaine du mainteneur.

### Ce que ces neuf lignes attendent

1. **G-1 d'abord**, parce que c'est la seule qui change ce qu'on voit à la table — et elle demande
   un export DA avec lumières **et** le vidéoprojecteur.
2. **G-3, G-4, G-6** sont petites, sans événement réseau ni fichier nouveau : un oui suffit, chacune
   est un chantier court vérifiable par mutation.
3. **G-2** est plus petite qu'annoncée (aucun manifeste touché) mais demande deux choix d'affichage.
4. **G-7, G-8** touchent le §7 du CdC : ⛔ arrêt, rien ne se démarre sans arbitrage. (G-5 : abandonné le 03/12/2026, hors périmètre.)

> ## ✅ TRANCHÉ le 03/12/2026 — arbitrages du mainteneur sur G-1 à G-8 et D-3
>
> - **G-1** : le plafond reste à 1 (la plus forte lumière vaut 1, point 8 du CdC inchangé).
> - **G-2** : oui. La vue joueurs peint la vignette (`thumbUrl`) pendant le décodage du fond, floue plutôt que du noir ; rien pour un fond animé.
> - **G-3** : oui (compte murs / portes / lumières par étage, lumières ajoutées à la ligne de confirmation).
> - **G-4** : oui (case locale au poste MJ pour masquer les repères de portes et de lumières, effet inchangé).
> - **G-5** : ❌ abandonné, hors périmètre (03/12/2026, précisé le soir même : « jamais », pas un report). Ne plus le reproposer.
> - **G-6** : oui (ordre des étages déduit du nom des fichiers, dit dans les avertissements).
> - **G-7**, **G-8** : plus tard (aucun événement §7 créé).
>   📋 **Cadrées le 04/12/2026**, au backlog, **après L'Ombre du Seigneur Démon** : `docs/CADRAGE-G7-G8-2026-12-04.md`. Toujours aucun événement §7 créé.
> - **D-3** : laissé tel quel (rognage silencieux au-delà de 40 cases accepté).
>
> 🚚 **Livré le 03/12/2026** sur la branche `claude/project-thread-b8vp9c` : G-2, G-3, G-4 et G-6 (détail dans la table « Suite produit » de `ETAT.md`), fusionnées sur `main` le 03/12/2026 (`2eb0507`).

---

## TJ. Tour de jeu, portes et liaisons côté joueurs

> Arbitré par le mainteneur le 22/11/2026 (sept sélecteurs). Spécification : `docs/CADRAGE-TOUR-DE-JEU-2026-11-22.md`. Plan : `docs/archive/PLAN-TOUR-DE-JEU-2026-11-22.md`. Les deux noms d'événements réseau arrêtés pour le §7 du cahier des charges sont `turn.select` (MJ → tablette, `{ tokenId: string|null, spentCells?: number }`) et `turn.undo` (tablette → MJ, `{ tokenId: string }`).

### TJ-1 ✅ TRANCHÉ le 22/11/2026 — Prise d'une liaison par un bouton

**Une liaison se prend par un bouton**, jamais automatiquement en fin de mouvement. Une case d'escalier est aussi une case marchable : on s'y poste, on la traverse, on y finit un tour faute de cases. Basculer d'étage sans l'avoir demandé est exactement ce qu'interdit la règle 4 du projet.

### TJ-2 ✅ TRANCHÉ le 22/11/2026 — Ouverture de porte par bouton d'adjacence

**Une porte s'ouvre par un bouton d'adjacence**, posé de l'autre côté de la porte par rapport au PJ. Le toucher de la porte elle-même disparaît de la vue joueurs.

### TJ-3 ✅ TRANCHÉ le 22/11/2026 — Deux PJ de part et d'autre de la même porte

**Deux PJ de part et d'autre de la même porte : un seul bouton**, légèrement déporté.

### TJ-4 ✅ TRANCHÉ le 22/11/2026 — Porte verrouillée

**Porte verrouillée : aucun bouton.** L'indicateur d'état le dit déjà, et un bouton grisé voudrait dire deux choses différentes.

### TJ-5 ✅ TRANCHÉ le 22/11/2026 — Bridage de la tablette par le tour actif

**En session liée avec un tour actif, seul le pion actif se déplace** depuis la tablette ; les boutons de porte des autres PJ sont **grisés**. `ref` à `null` ou liaison déconnectée : la table retrouve sa liberté entière.

### TJ-6 ✅ TRANCHÉ le 22/11/2026 — Glisser libre du MJ et consommation du mouvement

**Le glisser libre du MJ ne consomme pas le mouvement du tour.** Seul un trajet marché le consomme.

### TJ-7 ✅ TRANCHÉ le 22/11/2026 — Annulation du mouvement du tour

**L'annulation rend tout le mouvement du tour**, et n'existe qu'en session liée. Événements réseau arrêtés (§7) : `turn.select` et `turn.undo`.

### TJ-8 ✅ TRANCHÉ le 22/11/2026 — Seuil du silence des boutons

**Les boutons de porte et de liaison disparaissent dès qu'un pion est sélectionné**, et pas seulement à partir de la première étape préparée. Le bouton de porte occupe une case voisine, souvent atteignable : sélection active, il volerait le tap de destination juste derrière la porte ouverte. Conséquence acceptée à la table : on ouvre une porte sans rien de sélectionné, et après être descendu de cheval (qui exige la sélection) il faut taper ailleurs avant que le bouton d'escalier n'apparaisse.

### TJ-9 ✅ TRANCHÉ le 22/11/2026 — Couronne de Bond et mouvement déjà parcouru

**La couronne de Bond (Charge, Saut, Sprint) recule des cases déjà parcourues**, comme le budget et la Marche. Sans cela l'anneau hachuré partait toujours du budget entier alors que la zone s'arrêtait à `budget − n` : il restait un trou entre les deux, et l'anneau promettait des cases que le budget refusait. Mouvement entièrement consommé : plus d'anneau.


---

## H. Défauts relevés par l'audit externe du 26 novembre 2026

> **Source.** `docs/Rapport-audit-RPG-Map-Display-2026-11-26.pdf`, rendu par un modèle tiers
> (« astra ») sur le commit `12c0732` de `main`, en lecture seule et sans modifier le dépôt.
> ⚠ **Audit inachevé** : le mainteneur l'a soumis en l'état. Deux documents l'accompagnent, hors
> dépôt à l'origine et déposés dans `docs/` : la passation
> (`RPG-Map-Display-Passation-2026-11-26.txt`) et une étude de conception
> (`RPG-Map-Display-Combats-et-lisibilite-2026-11-26.pdf`), **non dépouillée ici**.
>
> ⭐ **Les treize constats ont été revérifiés un par un contre le code de `12c0732`**, dans un arbre
> jetable, avant d'être consignés. Deux sont **reproduits par script**, les autres confirmés par
> lecture du code ou par le calcul. ⛔ Aucun n'a été pris en défaut — c'est le premier audit externe
> de ce dépôt dans ce cas ; celui du 18/08 annonçait deux défauts pour un seul réel.
>
> ⚠ **Ce ne sont pas des dettes dormantes** (section E, dont le chapeau dit « aucune n'est un défaut
> actif »). Ce sont des **défauts actifs**. Ce qui attend le mainteneur n'est donc pas « est-ce
> vrai », c'est **l'ordre de correction** et les trois points marqués ⚖, qui demandent un arbitrage
> produit avant d'être codés.

### Les treize constats

| # | Défaut | Vérifié par | Où | Correctif |
|---|---|---|---|---|
| H-1 | ⛔ **La réserve du MJ et la mémoire des cases ne survivent pas à l'aller-retour Firestore v3.** Le document parent écrit dix champs (`schemaVersion`, `revision`, `campaignId`, `name`, `links`, `settings`, `levelIds`, `tokenIds`, `activeLevelId`, `selectedTokenId`) et le document `state/current` deux (`revision`, `templates`). Ni `campaign.reserve` ni `campaign.removedLinkedPlaces` n'y figurent, et la relecture reconstruit la campagne par **liste explicite de champs**, donc sans eux. Au démarrage en ligne, l'instantané serveur prime et s'enregistre localement : la réserve préparée est perdue, et avec elle la mémoire des cases livrée le 24/11 (`63a6a9e`) | **script** — aller-retour `split`→`join` : un garde en réserve et une place retenue avant, **les deux absents** après | `js/transport/FirebaseTransport.js:709` (écriture), `:903` (relecture) | Porter les deux champs dans `state/current`, avec un test d'aller-retour. ⚠ Une campagne écrite avant le correctif ne les a pas : les lire **absents = vides**, jamais les refuser — même règle que `removedLinkedPlaces` au schéma |
| H-2 | ⛔ **Remplacer une carte efface le brouillard du mauvais étage.** `onClearFog()` est appelé **après** l'`await` de publication, et `clearFog()` relit `getActiveLevelId()` **au moment de l'appel** au lieu de l'`activeLevelId` capturé avant. Si le MJ change d'étage pendant la confirmation réseau, A garde son exploration périmée et B perd la sienne. Le message de succès ne dit rien | lecture | `js/ui/gm/importPanel.js:620` → `js/ui/gm/fogTools.js:237` | Remettre à zéro le brouillard de A **dès le remplacement local**, en passant son identifiant explicitement. Le commentaire du site dit déjà l'intention (« le brouillard doit suivre l'état d'ici ») ; c'est le placement qui la trahit |
| H-3 | ⛔ **« Ajouter comme étage » écrase un étage déjà joué.** En mode `add`, `store.addLevel(level)` est appelé par étage **sans aucune garde d'identifiant**, alors qu'`addLevel` remplace en place à identifiant égal. Les scènes préparées ont un identifiant fixe : rajouter « Les Armes du Templier » (2 étages, 24 et 21 portes) rejoue les deux étages à neuf, portes refermées, campagne toujours à deux étages. Le chemin d'aperçu UVTT, lui, a cette garde depuis l'audit du 22/09 (A6). **Et l'application est partielle** : la boucle mute le store avant toute publication, donc un étage refusé par `assertValidCampaign` laisse le précédent posé en local, annonce un échec, et n'envoie rien à la table | lecture | `js/ui/gm/sceneLibrary.js:112` ; garde absente, cf. `js/ui/gm/importPanel.js:288` qui l'a | ⚖ Annoncer les doublons **avant** de muter, valider tout le lot d'abord, et réserver le remplacement à un choix explicite. Voir ⚖ A ci-dessous |
| H-4 | ⛔ **Un effet de blessure ou de mort révèle un PNJ hors de vue.** `shouldPlayFx` ne regarde que le drapeau `hidden` posé à la main par le MJ — **jamais la visibilité réelle** du pion pour la table. Dans une pièce explorée mais sans vision courante, la couche des pions masque correctement le PNJ ; l'effet, lui, se dessine à sa position | lecture | `js/render/layers/fx.js:211` | ⚖ Appliquer à l'effet la règle de visibilité du pion. Voir ⚖ B ci-dessous pour la trace persistante |
| H-5 | ⛔ **Un pion monté au zoom minimum interrompt l'image en cours.** L'anneau intérieur du cavalier a pour rayon `largeurCase/2 − 9/zoom`, négatif dès que `zoom < 18/largeurCase`. ⭐ **Le zoom minimum vaut exactement 0,10** (`camera.js:25`) : pour une carte à 140 px/case le seuil est 0,1286, donc la borne basse du zoom est **dans** la zone de panne, pas à côté. `ctx.ellipse` lève alors `IndexSizeError` — la spécification l'impose sur un rayon négatif — et le rendu s'arrête | calcul (70 − 15 = 55 ; 55 − 45 = 10 ; 10 − 30 = **−20**) | `js/render/layers/tokens.js:503` | Borner le rayon et, sous une taille minimale, dessiner une silhouette simplifiée. Tester **les deux extrêmes** de zoom, pas seulement le repos |
| H-6 | ⛔ **Une blessure peut apparaître sur la mauvaise case.** L'ancre d'un effet est calculée au premier rendu **avec la grille de l'étage affiché**, alors que le pion visé peut être sur un autre étage. L'ancre est ensuite figée. Reçue pendant que A (100 px/case) est à l'écran, une blessure sur la case (2, 2) de B (140 px/case) s'ancre en (250, 250) ; elle se dessine là après bascule sur B, au lieu de (350, 350) | **script** — valeurs reproduites au pixel | `js/render/layers/fx.js:337` | Garder l'étage et la **case** de la cible, et ne calculer la position qu'avec la grille de cet étage-là |
| H-7 | ⛔ **Le guide enseigne deux gestes abolis le 22/11.** L'aide de jeu apprend « sélectionne ton pion sur l'escalier, puis retouche sa case pour franchir » et « touche directement le seuil de la porte » — or TJ-2 a supprimé le toucher direct de porte côté joueurs et TJ-1 remplacé le re-tap par un bouton, **absents dès qu'un pion est sélectionné** (TJ-8). ⚠ Le guide simule son propre plateau : ses tests valident donc sa version périmée, et restent verts | lecture | `js/ui/player/gameHelp.js:1343`, `:1559`, `:1585`, `:2476`, `:2528` | Faire jouer au guide **la même interaction** que le plateau, puis exiger un geste identique dans les deux parcours. ⛔ C'est le guide qui a tort : TJ-1, TJ-2 et TJ-8 sont tranchés |
| H-8 | **Un champ refusé continue d'afficher la valeur saisie.** `applyTokenPatch` rappelle bien l'interface à l'état du store après un refus, mais la remise à jour est gardée par `if (document.activeElement !== control)` — garde légitime contre l'écrasement d'une frappe en cours. Sur **Entrée**, `change` part alors que le champ a encore le focus : la remise est sautée, et la fiche montre 4 pendant que le jeu tient 1. Même mécanisme pour un nom remplacé par une espace | lecture pour **Entrée** ; ⚠ la variante **Tab** du rapport n'est pas confirmée par lecture (elle dépend de l'ordre focus/`change` du navigateur) et demande une reproduction | `js/ui/gm/panel.js:1995`, la garde ; `:2027`, l'intention écrite juste au-dessus | Rétablir la valeur enregistrée **à côté de l'explication**, ou lever la garde pour le seul champ qui vient d'être refusé |
| H-9 | **Après F5, le bon étage peut s'ouvrir avec le cadrage du précédent.** Le cadrage est enregistré sous `rpg_camera_<session>`, **sans identifiant d'étage**, et `fitActiveLevel` saute son recadrage une fois au retour (`restoredCamera`). Un grand étage quitté, un étage 6 × 6 au retour : le pan et le zoom du premier s'appliquent au second, qui peut sortir du champ. Aucun bornage ne rattrape | lecture | `js/app/gm.js:1030` (relecture), `:729` (saut du recadrage) | Associer le cadrage à la campagne, à l'étage **et** à la vue, puis recadrer si ces informations ne correspondent plus. Voir ⚖ C ci-dessous |
| H-10 | **« Emmener la table » annonce un succès après un échec.** `onShowLevel` appelle `transport?.publish(...)` **sans attendre le résultat**, et `publish` ne rejette jamais (E-9) : le `try/catch` du composant ne rattrape rien et « publié : Cave » s'affiche quoi qu'il arrive. ⛔ C'est exactement la règle E-9 que le reste du dépôt applique — « chargé et publié » ne doit jamais s'afficher si rien n'est parti | lecture | `js/ui/gm/panel.js:2572` ; statut posé en `js/ui/gm/levelSelector.js:99` | Afficher « Envoi… », puis le résultat réel de l'envoi. ⭐ Le long commentaire du site a raison sur le fond (ne pas prétendre savoir ce que la table montre) : il ne couvre pas le fait de dire « publié » quand rien n'est publié |
| H-11 | ⛔ **Le refus de destination n'est jamais dessiné pendant une animation.** `animationActive ||= moveZoneLayer.renderDestinationFeedback(...)` : `||=` court-circuite, donc la fonction **n'est pas appelée du tout** quand une couche précédente s'anime — et un refus arrive précisément là. ⚠ **Sur les deux vues**, pas seulement la tablette. Le rapport rangeait ce point en encadré, comme un confort à fiabiliser ; c'en est un défaut à part entière | lecture | `js/app/player.js:735` et `js/app/gm.js:870` — les **deux seuls** sites où l'appel est l'opérande droite d'un `||=` | Calculer le rendu, **puis** accumuler. ⚠ Distinguer aussi « occupée » de « refusée » par la forme, pour que la réponse se lise de loin |
| H-12 | **La grille hexagonale est le premier candidat à mesurer.** Sur 65 × 71 cases, `renderGrid` parcourt 4 615 hexagones, soit **27 690 sommets et 55 380 appels trigonométriques par image**, hors écran compris ; la grille carrée équivalente trace **138 segments**. ⛔ Ce n'est **pas** un défaut : c'est un comptage d'opérations, et l'interdiction n°14 tient — aucun verdict de performance sans la tablette. Le rendu est à la demande, donc le coût n'est payé qu'au redessin | calcul, code lu | `js/grid/HexGrid.js:407` contre `js/grid/SquareGrid.js:300` | Essayer un tracé réutilisable par étage, puis un découpage au champ visible. **Mesurer avant d'optimiser** — relève de la section A |
| H-13 | **Le README annonce deux catalogues publiés vides.** Il dit que `pnpm run build:site` publie des catalogues de cartes et de portraits vides tant que la liste blanche par carte n'est pas complétée. ⛔ **Cette liste blanche n'existe plus** (`build-site.mjs:68` : « Le catalogue préparé part en entier »), et le paquet construit sur cette version contient **12 entrées de cartes et 21 de pions**. Un diagnostic lancé sur cette phrase chercherait des ressources manquantes qui ne manquent pas | comptage sur les deux catalogues | `README.md:84`, et la docstring restée périmée en `scripts/build-site.mjs:234` | Rayer la phrase et la docstring. Documentation seulement |

### Les trois points qui demandent un arbitrage

> #### ✅ A — TRANCHÉ le 26/11/2026 : refuser et le dire (H-3)
>
> Le correctif technique était clair : valider tout le lot avant de muter quoi que ce soit. Restait
> ce qu'on **propose au MJ** quand un identifiant d'étage existe déjà. Trois options lui ont été
> soumises — refuser, offrir conserver/dupliquer/remplacer par collision, ou dupliquer d'office.
>
> **Décision : refuser, sans rien muter, et nommer l'étage déjà présent**, en renvoyant vers
> « Remplacer l'étage courant » (onglet Image). ⭐ C'est déjà, mot pour mot, ce que fait le chemin
> d'aperçu UVTT depuis l'audit du 22/09 (A6) : une seule porte d'entrée, un seul comportement.
> ⛔ « Dupliquer » est écarté : il supposerait un identifiant dérivé stable, que le dépôt ne sait
> fabriquer nulle part aujourd'hui.

> #### ✅ B — TRANCHÉ le 26/11/2026 : la trace suit la vision, à chaque image (H-4)
>
> Appliquer la visibilité du pion à l'effet règle la gerbe, qui dure moins d'une seconde. La
> **tache de sang persiste 90 s** (`FX_STAIN_FADE_MS`), d'où la question.
>
> **Décision : l'effet et sa tache ne sont dessinés que sur les cases actuellement visibles**, le
> test étant refait **à chaque image** et non une seule fois à la réception. Invisible au moment du
> coup, la tache apparaît donc si les joueurs éclairent la pièce dans les 90 s — entrer dans une
> salle où il y a du sang est une information de jeu, pas une fuite. ⭐ Aucun mécanisme nouveau :
> c'est `isCellVisibleInMask`, déjà la règle de la couche des pions.
>
> ⚠ **Ne pas croire que déplacer le calque suffit.** `fx` est **déjà rangé sous le fog** dans
> `js/render/stage.js`, avec un commentaire qui dit exactement cette intention. Ce qui a changé,
> c'est D-12 (03/10/2026) : l'exploré non éclairé **montre son décor**, donc le voile n'y est plus
> opaque et l'effet transparaît. Le filtre doit être dans la couche, pas dans l'ordre des calques.

> #### ✅ C — TRANCHÉ le 26/11/2026 : recadrer seulement si l'étage diffère (H-9)
>
> Recadrer d'office sur le nouvel étage est le comportement le plus simple, mais c'est un écran
> qui bouge tout seul. La règle 4 — « rien ne se déplace dans le dos de personne » — vise les
> déplacements **provoqués par un tiers** ; ici il s'agit du retour d'un F5 sur son propre poste,
> où le cadrage précédent ne veut plus rien dire.
>
> **Décision : enregistrer le cadrage avec la campagne, l'étage et la vue.** Au retour sur le même
> étage, rien ne bouge ; sur un autre, `fitActiveLevel` reprend son travail normal. L'écran ne se
> déplace donc tout seul que lorsque le cadrage mémorisé ne désigne plus rien.

> #### État de la porte au moment de l'audit
>
> `pnpm run test:unit` relancé sur `12c0732` le 26/11 : **881 tests, 878 verts, 0 rouge,
> 3 ignorés**. Le rapport annonce 875 réussis ; l'écart de trois est `realUvtt.test.mjs`, qui
> s'auto-ignore sur le poste Windows, `fixtures/real/` étant gitignoré. ⛔ Aucun de ces treize
> défauts n'est couvert par un test aujourd'hui — c'est la mesure la plus parlante du lot.

### Addendum du 26/11/2026 — ce que la planification a trouvé en plus

> Le plan de correction a été établi par un orchestrateur externe (Antigravity, orchestrateur neon)
> sur ce même commit, puis **revérifié site par site**. Il a relevé quatre écarts que le tableau
> ci-dessus ne portait pas. Les quatre sont confirmés dans le code.

| # | Ce qui s'ajoute | Vérifié | Où |
|---|---|---|---|
| **H-14** | ⛔ **Jumeau de H-2 dans le changement de pavage.** `updateGridTypeFromUI` appelle `fogTools?.clearFog()` **après** son `await transport.publish(...)`, sans identifiant d'étage, sous un commentaire qui dit la même intention qu'en H-2 (« le brouillard suit l'état d'ici, publié ou non »). Même défaut, même cause, autre porte d'entrée | lecture | `js/ui/gm/panel.js:1405` |
| **H-2 est plus large que décrit** | Corriger `importPanel.js` ne suffit pas : **quatre maillons** doivent porter l'identifiant d'étage. `panel.js:1053` ne le passe pas à `clearFog`, `fogTools.js:244` ne le passe pas à `scheduleFogPublish`, et le rappel de `gm.js:1631` **relit `store.getActiveLevel()`** quoi qu'on lui donne. Un correctif au seul premier site publierait encore le `fog.update` sur le mauvais étage | lecture | `js/ui/gm/importPanel.js:620`, `js/ui/gm/panel.js:1053`, `js/ui/gm/fogTools.js:244`, `js/app/gm.js:1631` |
| **H-3 cache une seconde divergence** | En mode « ajouter », la boucle de publication parcourt **`sceneData.levels`** — le JSON brut relu du fichier — alors que le store a reçu `normalizedData.levels`. Le MJ et la table ne reçoivent donc pas le même objet : tout ce que `normalizeCampaign` corrige (couleurs héritées, champs manquants) part normalisé d'un côté et brut de l'autre | lecture | `js/ui/gm/sceneLibrary.js:146` |
| **H-7 porte sur trois fiches, pas deux** | `STAIRS_PROMPT = 'Retaper pour prendre l'escalier'` est aussi employé par la **fiche 8** (« Monter ou descendre de cheval », lignes 2694 et 2767), qui apprend à retaper la case d'Ariane **en la gardant sélectionnée** — contraire à TJ-1 et à TJ-8 | lecture | `js/ui/player/gameHelp.js:87`, `:2694`, `:2767` |
| **H-5 déborde du cavalier** | `imageRadius` lui-même (`largeurCase/2 − 1,5/zoom`) devient négatif au zoom minimum dès que la carte descend **sous 30 px/case**, pion monté ou non. Et `_drawRiderMedallion` pose un `lineWidth` de 3/zoom, soit 30 px carte à 0,10, sur un médaillon de rayon 29,4 | calcul | `js/render/layers/tokens.js:417`, `:676` |

> #### ⛔ Un point qui reste au mainteneur, et à lui seul
>
> Le README porte une **seconde** mention périmée, lignes 146 à 148 : « les cartes et portraits
> présents dans le dépôt ne portent pas de provenance ou d'autorisation de diffusion vérifiable ;
> ils sont donc exclus du paquet GitHub Pages ». Or `scripts/build-site.mjs:73` pose
> `DIFFUSION_ASSUMEE_PAR_LE_MAINTENEUR = true` et publie tout.
>
> ⚠ Ce n'est pas la même chose que H-13. H-13 est une phrase sur un mécanisme disparu. Celle-ci
> énonce une **position sur les droits des cartes**, que le code contredit. ⛔ La licence des cartes
> est le domaine du mainteneur : aucun modèle ne réécrit ce paragraphe. Il est sorti du lot de
> correction documentaire et attend son mot.

> #### Décisions de planification prises sans le déranger
>
> L'orchestrateur a soulevé cinq points ; aucun ne demandait son arbitrage, et ils sont réglés ici
> pour que les briefs soient complets :
>
> - **Formes du retour de destination** (H-11) : la silhouette pour la case occupée et la croix
>   pour le refus, contour clair doublé de sombre — c'est la proposition de la page 4 du rapport.
>   ✅ **Livré le 03/12/2026** (`moveZone.js`), à éprouver à la table.
> - **« Emmener la table » sans transport** (H-10) : afficher « Mode local — aucune table
>   connectée », et ne pas désactiver le bouton : jouer hors ligne est un usage légitime.
> - **Le jumeau H-14** est corrigé dans le même lot que H-2 : même cause, et les séparer rouvrirait
>   la seconde porte aussitôt la première fermée.
> - **La fiche 8 entre dans le lot H-7**, pour la même raison.
> - **Un seul cadrage par vue** (H-9), comparé au couple campagne + étage au retour — pas un
>   dictionnaire de cadrages par étage, que la décision C n'appelle pas.

### Second addendum du 27/11/2026 — ce que l'étude de conception change au plan

> L'étude de conception annexée (`docs/RPG-Map-Display-Combats-et-lisibilite-2026-11-26.pdf`) a été
> dépouillée dans une autre session et quatre arbitrages ont été rendus dessus. Ses conclusions ont
> été **revérifiées ici site par site** : les huit affirmations de structure qu'elle avance sont
> exactes. Deux d'entre elles touchent directement le plan de correction.

#### H-15 — ⛔ L'événement `fx` circule sur le réseau sans exister au cahier des charges

`fx` est dans `LIVE_ONLY_EVENTS` (`js/transport/FirebaseTransport.js:48`), publié par
`js/app/mjLink.js:515` et consommé par les deux vues. Il est spécifié au **§9 du contrat de
liaison**. Mais `docs/CAHIER-DES-CHARGES.md` ne le mentionne **nulle part** — zéro occurrence,
alors que son §7 est la liste normative des événements réseau du projet.

⚠ **Ce n'est pas qu'une omission d'archiviste.** Le mainteneur a demandé le 27/11 d'ouvrir
l'arbitrage sur un **événement d'attaque** (auteur, cible, issue à montrer). On ne peut pas
ajouter une entrée à une liste qui ne contient pas déjà celle d'à côté : le §7 doit d'abord
accueillir `fx`, sinon le nouvel événement y serait le seul effet nommé et la liste mentirait
dans l'autre sens.

**Correctif :** inscrire `fx` au §7 avec sa charge utile réelle (`{ tokenId, kind, … }`), en
renvoyant au §9 du contrat pour le détail. Documentation seule, aucun code.

#### H-11 remonte en tête de file, et ce n'est pas négociable

Le refus de destination n'est pas dessiné pendant qu'un calque s'anime. **Aujourd'hui seuls les
déplacements animent** : la fenêtre aveugle est étroite. Chaque effet visuel ajouté — et l'étude en
propose cinq — lève le même drapeau et l'élargit d'autant. ⛔ H-11 se corrige donc **avant** toute
animation nouvelle, et il quitte la dernière vague pour rejoindre la première.

#### Deux contraintes à écrire dans les briefs, plutôt qu'à rattraper plus tard

- **Le filtre de visibilité de H-4 doit accepter plusieurs pions dès sa conception.** L'arbitrage
  du 27/11 sur les projectiles — « aucun effet quand l'auteur n'est pas vu » — porte sur un trajet
  à deux extrémités : un trait dont l'arrivée tombe en clair donnerait la direction d'un ennemi non
  vu. ⚠ C'est une fuite, pas un acte explicite comme le ping. Le garde actuel ne regarde qu'un
  pion ; le construire à un seul aujourd'hui obligerait à le rouvrir demain.
- **`ARCHITECTURE.md:176` déclare `fx.js` « effets de blessure et de mort ».** Tout effet d'attaque
  ou de projectile change cette ligne du manifeste, et le manifeste est fermé : l'amendement se
  demande, il ne s'improvise pas.

#### Ce qui n'entre PAS dans le chantier de correction

L'ombre permanente sous les pions (arbitrage n° 3) change l'allure de **tous** les pions sur les
**trois** écrans. ⛔ `shadowBlur` n'existe nulle part dans le dépôt : c'est une convention neuve,
pas un correctif. Elle relève d'un chantier d'esthétique à éprouver à la table, pas de la
réparation de treize défauts. Même rangement pour le vocabulaire visuel (arbitrage n° 1) et la
piste d'ambiance.

### ✅ TRANCHÉ le 27/11/2026 — l'événement d'attaque : `attack`, cinq issues

> Demandé par le mainteneur le 27/11/2026, et tranché par lui le même jour : **`attack`**, avec
> **cinq** issues. L'entrée est désormais au §7 du cahier des charges, marquée **non émise** —
> aucun code ne la publie encore.
>
> ⭐ Le préalable était `fx`, inscrit au §7 le même jour (H-15) : on pouvait donc ajouter une
> entrée à côté d'une liste qui ne mentait plus par omission.
>
> ⛔ **Deux choses restent à demander avant qu'une ligne de code soit écrite**, et elles sont
> listées en bas de cette question : l'amendement du §9 du contrat de liaison, partagé avec
> l'outil MJ, et celui d'`ARCHITECTURE.md:176`, qui est le manifeste fermé.

#### Ce que le besoin impose, et qui n'est pas discutable

- **Aucune règle de jeu ne circule.** La vue joueurs ne connaît ni toucher, ni défense, ni dégâts
  calculés : l'outil MJ résout, la carte montre. C'est la frontière du contrat de liaison depuis le
  lot L4, et l'événement d'attaque ne la déplace pas.
- **Deux extrémités, donc deux visibilités.** L'arbitrage du 27/11 sur les projectiles dit
  « aucun effet quand l'auteur n'est pas vu ». Un trait dont l'arrivée tombe en clair donnerait la
  direction d'un ennemi non vu : c'est une fuite, pas un acte explicite comme le ping. Le filtre de
  H-4 a été construit pour accepter plusieurs parties exactement pour cela (`target.parts`), et il
  exige aujourd'hui que **toutes** soient vues. ⚠ Cette règle du « toutes » est provisoire : c'est
  la lecture conservatrice, pas un arbitrage.
- **Éphémère, jamais rejoué, jamais persisté.** Comme `fx` : dans `LIVE_ONLY_EVENTS`, hors du
  réducteur, absent de l'instantané.

#### La proposition

| Point | Proposition | Pourquoi |
|---|---|---|
| **Nom** | `attack` | ✅ **TRANCHÉ le 27/11/2026** par le mainteneur. `fx.attack` serait cohérent avec `fx.wound` / `fx.death` du §9 *côté outil MJ*, mais sur le réseau ces deux-là deviennent un seul `fx` : un second nom en `fx.*` sur le réseau n'existerait pas. `attack` reste donc le candidat, à côté de `fx` et de `ping`. |
| **Charge utile** | `{ from: Cell, to: Cell, levelId: string, outcome: 'hit'\|'miss'\|'critical'\|'parried'\|'dodged', damage?: number }` | Des coordonnées de **cellule**, jamais de pixels (règle 3 et CONVENTIONS §4). `levelId` parce qu'un effet n'a de sens que sur son étage, leçon de H-6. |
| **`outcome`** | **cinq** valeurs | ✅ **TRANCHÉ le 27/11/2026.** `hit`, `miss`, `critical`, `parried`, `dodged`. Le mainteneur a choisi de rendre la **défense visible** : la table voit POURQUOI le coup n'a pas porté, et pas seulement qu'il a manqué. ⚠ Il a retenu cette option en connaissant son prix, qui lui a été dit : cinq à six dessins à concevoir et à éprouver, et une frontière qui se rapproche d'une règle montrée plutôt que d'un simple effet. ⛔ L'échec critique (`fumble`) n'en fait **pas** partie : un coup qui se retourne contre son auteur se lira comme un `miss`, et l'outil MJ en garde le détail dans sa fiche. |
| **`damage`** | optionnel | Le MJ décide s'il le montre. Absent, la carte ne chiffre rien. |
| **Visibilité** | `from` **et** `to` doivent être vues | La conséquence directe de l'arbitrage du 27/11, et le mécanisme existe déjà. |
| **Version du protocole** | **inchangée, version 3** | ⭐ Un événement AJOUTÉ que l'ancien récepteur ignore ne casse rien : il tombe dans la branche par défaut, exactement comme `turn.select` ajouté le 22/11 sans changer la version. ⛔ Ce serait une version 4 si une charge utile existante changeait de forme. |

#### ⛔ Ce que cela entraîne ailleurs, et qui doit être demandé

`docs/ARCHITECTURE.md:176` déclare `js/render/layers/fx.js` « effets de blessure et de mort ». Tout
effet d'attaque ou de projectile change cette ligne du **manifeste fermé** : l'amendement se
demande, il ne s'improvise pas. Et le §9 du contrat de liaison est partagé avec l'outil MJ : son
amendement doit passer par le mainteneur, pas de dépôt à dépôt.

---

## I. Catalogue de cartes hors du dépôt

> Cadrage : `docs/CADRAGE-CATALOGUE-EXTERNE-2026-12-07.md` (rédigé avec Gemini, relu par Claude le
> 07/12/2026). Pourquoi : GitHub Pages plafonne vers 1 Go, `maps/` en pèse déjà 271 Mo, et le pack
> Warhammer 40K du mainteneur fait 2,27 Go (1 108 cartes tactiques sans grille, 1 583 scènes
> d'ambiance).

> ## ✅ TRANCHÉ le 07/12/2026 — arbitrages du mainteneur (quatre sélecteurs)
>
> - **I-1 Hébergement (D1, D3 du cadrage)** : les nouveaux packs de cartes vont sur un stockage
>   objet externe, **Cloudflare R2**, servi en HTTPS statique avec CORS. Les cartes déjà dans le
>   dépôt y restent (filet hors ligne, démonstration, tests) ; `maps/tokens/` ne bouge pas.
>   **Pilote : le pack Rogue Trader (35 cartes)**, avant tout autre pack. Le CdC §4 et `STACK.md` §2
>   sont amendés en conséquence le même jour. Firebase Storage reste hors périmètre.
> - **I-2 Adresse (D2)** : un **sous-domaine appartenant au mainteneur**, pas l'adresse `r2.dev`,
>   pour que les campagnes enregistrées survivent à un changement d'hébergeur.
> - **I-3 Échelle des cartes sans grille (D6)** : **déclarée par le mainteneur pour chaque pack**
>   (pixels par case), et le rapport de préparation l'affiche. La règle de `buildDecorLevel()` reste
>   la même pour une image isolée : ⛔ jamais de valeur devinée en silence.
> - **I-4 Scènes d'ambiance « Theatre of the Mind » (D8)** : **lot séparé, plus tard.** Il touche
>   l'image partagée (§7 du CdC) : ⛔ arrêt et arbitrage à part avant d'y toucher.
>
> - **I-5 Chemins opaques (ajouté le 07/12/2026)** : dans le bucket, chaque fichier de pack prend un
>   **chemin impossible à deviner** (identifiant aléatoire ou hachage) ; son **nom clair** reste celui
>   que montrent l'outil et la bibliothèque, par la correspondance tenue dans le catalogue du pack.
>   ⚠ Cela arrête la découverte au hasard (l'adresse `cartes.ethoril.party` est publique, le bucket ne
>   se liste pas), pas un lecteur du dépôt public : la liste des packs y mène à leurs catalogues.
>   Zone durcie le même jour par le mainteneur (TLS 1.2, HTTPS forcé, HSTS, DNSSEC), `robots.txt`
>   « Disallow: / » à la racine du bucket.
>
> - **I-6 Lecture réservée aux postes connectés (ajouté le 07/12/2026)** : un **Worker Cloudflare**
>   sert le bucket et **vérifie le jeton Firebase** (ID token, RS256, clés publiques de Google, projet
>   `rpg-map-display`, expiration) avant chaque fichier. Le MJ et la tablette sont connectés
>   (précision du mainteneur). Côté chat, le même jour : cache long et limite de débit sur
>   `cartes.ethoril.party`. Ce qui en découle, à respecter dans le lot :
>   - ⛔ **L'accès public direct du bucket est coupé** (domaine personnalisé retiré du bucket et
>     porté par le Worker, `r2.dev` fermé) ; sinon le Worker se contourne.
>   - ⛔ **Un jeton valide ne suffit pas** : n'importe quel compte Google peut s'identifier sur le
>     projet. Le Worker n'accepte que les `uid` d'une **liste blanche** tenue dans sa configuration
>     chez Cloudflare, jamais dans le dépôt.
>   - **Transport du jeton** : `<img>` et `<video>` n'envoient pas d'en-tête. Retenu par défaut, sauf
>     avis contraire : le jeton est ajouté **au moment du chargement** en paramètre d'URL, retiré par le
>     Worker de la clé de cache ; l'URL **persistée** (Firestore, catalogue) reste nue. Le cookie est
>     écarté (cookie tiers entre `github.io` et `ethoril.party`, bloqué par Safari). Jeton expiré
>     (1 h) : rechargement avec un jeton frais, sans écran noir.
>   - Le code du Worker est un fichier de plus : il s'inscrit au manifeste avant d'exister. La porte
>     le teste hors réseau (jeton forgé avec une clé de test), sans appel à Cloudflare ni à Google.
>   - Le déploiement du Worker et sa liste blanche se font par le mainteneur ou avec son accord.
>
> - **I-7 Bibliothèque de pions sur R2 (ajouté le 07/12/2026)** — ✅ **TRANCHÉ le 08/12/2026** : lot lancé ; l'outil MJ garde ses vignettes, servies depuis R2 avec le jeton de son propre projet Firebase, que le Worker accepte pour un uid inscrit (1A) ; `maps/tokens/` reste le dossier de travail du poste du mainteneur, hors de git, et `scripts/prepare-pions.mjs --envoyer` envoie les nouveautés (2A). Historique git non purgé. Rappel du cadrage : **lot suivant, après validation du
>   pilote des cartes**. Même mécanique : chemins opaques (I-5), noms clairs dans l'outil, Worker avec
>   connexion (I-6). Ce qui revient à I-1 (« `maps/tokens/` ne bouge pas ») pour ce lot-là. À savoir :
>   - `maps/tokens/` **est suivi par git** (1 030 fichiers, 202 Mo au 07/12/2026) : le lot le retire du
>     dépôt, il ne l'y ajoute pas. Il est **partagé avec l'outil MJ** (`js/core/token-images.js`, test
>     CA23, `mjLink.js`) : évolution des deux côtés, la carte publiée avant l'outil, contrat de liaison
>     à relire.
>   - **Charge** : une carte avec 20 pions fait environ 20 requêtes par appareil à froid, puis rien
>     tant que le cache du navigateur tient. ⚠ La **bibliothèque de pions** du panneau MJ, si elle
>     affiche ses vignettes d'un bloc, en ferait des centaines : chargement paresseux et vignettes
>     légères obligatoires, et la limite de débit (100 requêtes en 10 s par IP, MJ et tablette sur la
>     même IP) à vérifier contre ce cas-là.
>
> - **I-8 Choisir les cartes en ligne (ajouté et ✅ TRANCHÉ le 15/12/2026)** : le bucket n'a pas de
>   plafond (au-delà de 10 Go gratuits, ~0,015 $/Go/mois, payés par le mainteneur), mais le mainteneur
>   choisit **à la volée** quelles cartes y vont ; le reste dort sur son poste (pas de copie Google
>   Drive pour l'instant). Arbitrage : **onglet « Publication » de l'outil de cartes local** (pas la
>   carte en ligne : aucune écriture ouverte dans le Worker). Ce qui en découle :
>   - L'état du bucket **est** la sélection : la case est cochée si la carte y est. Aucun fichier
>     d'état à tenir, donc rien qui dérive entre le Mac et le poste Windows.
>   - Les packs du poste sont déclarés dans `maps/packs-locaux.json` (hors de git : des chemins du
>     poste) qui liste les manifestes de `prepare-pack.mjs` ; seul un pack inscrit au registre
>     (`maps/catalog-sources.json`, même `id`) est publiable, son dossier du bucket en vient.
>   - « Appliquer » : envoi des cartes cochées, puis le `catalog.json` du pack réduit aux cartes en
>     ligne, puis retrait des décochées. ⛔ Un retrait exige une confirmation qui liste les cartes et
>     le poids libéré. ⛔ Rien n'est jamais supprimé sur le poste. rclone reste la seule voie
>     d'écriture (remote `r2` du poste), aucune clé dans le dépôt.
>   - Les chemins opaques étant stables (I-5), recocher une carte la remet à la même adresse : une
>     campagne qui l'utilisait la retrouve. Entre-temps, le MJ lit « retirée du stockage » au lieu
>     d'un cadre vide (rien ne change dans son dos).
>   - Cadrage : fichier du projet `cadrages/selecteur-cartes-r2-2026-12-15.md` (8 critères).
>
> **Précisions de la relecture, retenues avec ces arbitrages :**
> - La **liste des packs vit dans le dépôt** (`maps/catalog-sources.json` ou équivalent), pas dans
>   un `packs.json` distant modifiable sans commit : ce qui n'est pas poussé n'existe pas, et la
>   porte doit voir la liste.
> - Tout fichier nouveau sous `js/` ou `scripts/` (script de préparation de pack, registre) **est
>   inscrit au manifeste d'`ARCHITECTURE.md` §1 avant d'exister**.
> - La porte reste **hermétique** : aucun appel réseau vers l'hébergeur, packs simulés par fixtures
>   locales et `page.route()`.
> - D4 (un catalogue par pack, chargé à la demande), D5 (vignette floue G-2 étendue aux cartes
>   externes) et D7 (reprise contrôlée des `.webp` déjà conformes) suivent la recommandation du
>   cadrage ; une forme qui toucherait le schéma de `Level` ou le §7 se redemande.
>
> **Ce qui attend le mainteneur avant le pilote** : créer le compte Cloudflare R2 et choisir le
> sous-domaine. Les identifiants d'écriture restent sur son poste, jamais dans le dépôt.

---

## J. Variantes à la volée, Multi-étages empilés & pack Czepeku Fantasy

> Cadrage : `docs/CADRAGE-VARIANTES-ET-CZEPEKU-2026-12-15.md` (v2). Archive brute auditée sur
> `G:\maps\czepeku_fantasy\` (422/422 packs, 61,07 Go).

> ## ✅ TRANCHÉ le 15/12/2026 — arbitrages du mainteneur (D1 à D7)
>
> - **J-1 / D1 — Événement réseau (`CAHIER-DES-CHARGES.md` §7)** : **oui**, inscrire
>   `level.variant` (`{ levelId, variantId }`, **MJ seul**, visuel pur sans `ambient`, idempotent).
>   La variante d'origine figure explicitement dans `level.variants[]` ; la variante active est
>   projetée dans `level.imageUrl` / `level.videoUrl` et identifiée par `level.activeVariantId`.
> - **J-2 / D2 — Qualité WebP du pack (`q80` vs `q90`)** : **mesurer à l'aveugle en Lot 1** sur
>   le pilote `heart-of-the-village` (généré en `q80` et `q90`, tranché sur Galaxy Tab S9 FE et TV)
>   avant le traitement batch des 422 packs.
> - **J-3 / D3 — Script de préparation de pack** : **option A** — étendre `scripts/prepare-pack.mjs`
>   (format manifeste unifié pour tous les packs externes : images plates, `.uvtt`, multi-étages,
>   variantes visuelles ZIP, découpes alpha, WebM HD). Manifeste fermé `ARCHITECTURE.md` §1
>   inchangé côté `js/` et `scripts/`.
> - **J-4 / D4 — Parcours de recette locale PC + Tab S9 FE** : **option A puis B** — serveur
>   statique lecture seule LAN (même origine appli + pack monté depuis `G:`) pour itérer vite, puis
>   push du seul pilote `heart-of-the-village` (~25 Mo) sur R2 pour valider Firebase Auth +
>   `accesPacks.js`.
> - **J-5 / D5 — Sélection des variantes sur `G:`** : **option A** — générer toutes les variantes
>   ZIP + WebM + découpes localement sur `G:`, puis filtrer au moment du push R2.
> - **J-6 / D6 — Interaction avec les pions des étages inférieurs en mode empilé (Chantier C / Lot 2)** :
>   **option B** — sélection et déplacement **directs** des pions des étages inférieurs depuis la
>   vue empilée (plutôt que lecture visuelle seule).
> - **J-7 / D7 — Différenciation visuelle des étages inférieurs (Chantier C / Lot 2)** :
>   **option A** — léger voile / désaturation sur les étages inférieurs (`< actif`) pour lire
>   l'altitude d'un coup d'œil sur TV et tablette.
>
> ## ✅ TRANCHÉ le 15/12/2026 au soir — après le test en réseau local (tablette + TV)
>
> - **J-2 / D2 — Qualité WebP** : **q80**. Petits ralentissements sur la tablette, aucun défaut de
>   qualité visible ; q90 ralentit davantage pour un écart à peine perceptible.
> - **J-8 — Ordre des étages Czepeku** : quand `interior-floor-01` couvre exactement la même carte
>   que `original` (même taille, même origine, même résolution), c'est **le vrai rez-de-chaussée**
>   (cour comprise, toits retirés, portes extérieures) : il devient **la base de la pile**, les
>   étages 02, 03… s'empilent au-dessus. La vue `original` (toits) **n'est plus un étage** : elle
>   et ses habillages deviennent des **variantes visuelles du rez-de-chaussée** (identifiants
>   `toits-…`, murs et portes du rez-de-chaussée inchangés). Géométrie différente : rien n'est
>   deviné, l'ordre précédent est conservé. Les sous-sols restent hors pile.
> - **J-9 — Jour/nuit** : **ambiance commune, décor par étage** — le moment (jour / nuit, animé)
>   devient un réglage unique appliqué à toute la pile ; les autres variantes (hiver, inondation…)
>   restent propres à chaque étage.
> - **J-10 — Habillage puis ambiance** (ex. pluie puis nuit) : **la nuit remplace la pluie**.
>   Choisir une ambiance met chaque étage dans sa version jour ou nuit ; l'habillage est retiré,
>   le MJ le remet s'il le veut. Simple et prévisible.
> - **J-11 — Jouer le rez-de-chaussée dans un habillage** (tranché le 17/12/2026) :
>   **superposer à l'affichage**. Chaque habillage du RDC existe deux fois : « <Habillage> »
>   (l'image de l'habillage, la découpe du RDC posée par-dessus : intérieurs ouverts) et
>   « <Habillage> — toits fermés » (l'image seule). L'intérieur posé est celui propre à
>   l'habillage si la source en a un (sombre, massacre), sinon celui du jour, ou de la nuit quand
>   l'ambiance des autres étages est la nuit. Aucune image ajoutée ; murs, portes et lumières du
>   RDC inchangés ; découpe introuvable = habillage seul. Champs facultatifs
>   `LevelVariant.overlayImageUrl` / `overlayNightImageUrl`, choix isolé dans
>   `overlayImageUrlFor` (`js/core/schema.js`).

> ## ✅ TRAITÉ le 18/12/2026 — lenteurs constatées sur la pile empilée
>
> **Mesuré puis corrigé, publié le 18/12** (voir `ETAT.md`, « Performance de la pile empilée ») : la
> piste 1 était la bonne — décodages des images 30 Mpx (zoom : décodage synchrone par palier ;
> changement d'étage : masques par `getImageData` et doublure sur le fil principal, piste 5 réfutée
> pour le changement d'étage). Pistes 2 et 3 : négligeables à chaud (< 1 ms par image). Piste 4 :
> préchargement fait. Solution retenue par le mainteneur après essai : images décodées gardées en
> mémoire (~600 Mio), tenues par la tablette. Texte d'origine ci-dessous.
>
> ### Constat d'origine (17/12/2026)
>
> **Constaté par le mainteneur à la table, 17/12/2026**, sur *Heart of the Village* (pilote Lot A,
> qualité 80, 3 étages empilés — RDC, étages 2 et 3 — plus la superposition J-11 des intérieurs
> sur un habillage, soit 4 couches d'image) :
> - **côté MJ, sur un PC puissant** : ça « lague », avec des **gels pendant le zoom / dézoom** ;
> - **côté tablette (Tab S9 FE)** : **temps de chargement d'image quand on change d'étage** dans
>   le sélecteur, puis **retards et gels pendant les zooms**.
>
> **Aucune mesure n'est faite, aucun critère n'est coché.** Les pistes ci-dessous sont des
> hypothèses lues dans le code, à départager par la mesure (`tests/mesures/`, hors porte) :
> 1. **Taille des images** : chaque couche fait 33 × 46 cases à 140 px, soit 4 620 × 6 440 px
>    (29,8 Mpx, ~119 Mio décodée en RGBA). La pile avec superposition en garde jusqu'à 4 en
>    mémoire (~480 Mio) ; sur tablette c'est le terrain du redécodage déjà mesuré au chantier N
>    (fond seul : ~1,1 s). Fichiers webp q80 : 1,8 Mo (découpe RDC) à 5,9 Mo (habillage hiver).
> 2. **Recomposition de toute la pile à chaque image** pendant le zoom (`js/app/player.js` ~880,
>    `js/app/gm.js` ~1150) : pour chaque étage découpé, effacement du tampon `stackScratch` à la
>    taille du viewport, `drawImage` pleine taille de la découpe, grille en `source-atop`,
>    lumière et fog de l'étage, puis composition sur la scène ; plus le voile D7-A côté MJ. Le
>    coût croît avec le nombre d'étages au-dessus de la base, sans cache entre deux images.
> 3. **Superposition J-11** : un `drawImage` pleine taille de plus sur la base à chaque image.
> 4. **Images des autres étages non préchargées** : seules les couches de la pile courante sont
>    chargées (`backgroundLayer.load`, `getCutoutLayer(...).load`) ; changer d'étage déclenche le
>    téléchargement et le décodage (chemin « froid » de `BackgroundLayer`, `image.decode()`), d'où
>    l'attente constatée au changement d'étage.
> 5. `extractCutoutAlphaMask` n'est **pas** un suspect du zoom : le masque est extrait une fois au
>    premier tap puis mis en cache (`background.js` ~222) — à confirmer par la mesure seulement
>    si le premier tap après un changement d'étage gèle.
> 6. **Mise à jour du 17/12 (J-13)** : au-dessus du RDC, la pile ne dessine plus que la base (en
>    vue toits, sans la superposition J-11) et l'étage actif ; les étages intermédiaires ne sont
>    plus recomposés. Au 3ᵉ, on passe de 3 couches (+ superposition) à 2 : la charge **baisse**.
>    Une image de toits et l'emprise du RDC s'ajoutent en mémoire. Non mesuré.

> ## ✅ TRANCHÉ le 17/12/2026 — J-12 : vision des pions des étages supérieurs
>
> Constat : la vue joueurs empile l'étage actif et ceux du dessous seulement ; depuis le RDC, la
> vision d'un pion de l'étage 2 ou 3 n'apparaît pas (l'inverse fonctionne). Cas de table : un PJ
> dehors et un PJ au 3ᵉ. **Décision du mainteneur : garder comme c'est** (un étage affiché à la
> fois, avec ceux du dessous ; le MJ bascule avec « Emmener la table », chaque étage garde son
> exploré). Afficher automatiquement l'étage occupé, ou superposer la vision des étages du dessus,
> a été jugé « très compliqué à gérer et source d'erreurs ». La vision plongeante reste au Lot 5.

> ## ✅ TRANCHÉ le 17/12/2026 — J-13 : des toits sur les étages inférieurs
>
> Constat du mainteneur : au 3ᵉ, on voyait encore le 2ᵉ autour, sans comprendre qu'il était plus
> bas. **Décision : remettre les toits.** Dès que la table est au-dessus du RDC, la base se peint
> en **vue toits** et seul l'étage actif est posé dessus ; les étages intermédiaires disparaissent
> sous leurs toits. Le toit suit l'état du RDC : l'image de l'habillage quand un habillage est
> choisi, sinon la vue toits du moment (jour / nuit, le poster pour l'animé). Les pions du RDC
> sous un toit sont cachés et insaisissables (règle D6-B), ceux de la cour restent visibles. Le fog
> du RDC s'applique aux toits comme au reste de l'extérieur (accepté). Champ facultatif
> `LevelVariant.roofImageUrl`, posé par `prepare-pack.mjs` à partir des vrais fichiers ; absent
> ou introuvable (404) : la pile s'affiche entière, comme avant. Aucun événement réseau nouveau.

> ## ✅ TRANCHÉ le 17/12/2026 — J-14 : murs de l'étage actif côté MJ
>
> Constat : au 3ᵉ de *Heart of the Village*, des traits orange couraient sur les toits de tout le
> village — les 133 murs que le fichier Czepeku de l'étage 3 répartit partout. **Décision du
> mainteneur (option A) : côté MJ, un étage empilé ne trace ses murs que sur sa découpe** (un
> segment est gardé si un de ses côtés touche l'étage, pour garder les murs de bord). Affichage
> seul : la vision et le déplacement lisent toujours tous les murs, les données ne changent pas.
> Les repères de porte du RDC sous un toit ne se tracent pas non plus (J-13).
