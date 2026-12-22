# rpg-map-display — à lire avant d'agir

VTT minimaliste pour jeu de rôle en table physique : le MJ sur Mac (nœud autoritaire pour la
vision, le fog et la persistance), les joueurs sur une Galaxy Tab S9 FE castée vers la TV.
Rien d'autre : pas de fiches, pas de dés, pas de tchat.

## Où est la vérité

| Question | Document |
|---|---|
| Où en est le projet ? | ⭐ la **table « Suite produit »** de `docs/ETAT.md` — **pas** son chapeau, qui a déjà dérivé |
| Que faut-il construire, et pourquoi ? | `docs/CAHIER-DES-CHARGES.md` |
| Quelles décisions attendent le mainteneur ? | `docs/QUESTIONS-EN-ATTENTE.md` |
| Comment nomme-t-on et convertit-on ? | `docs/CONVENTIONS.md` — **normatif** |
| Quels fichiers ont le droit d'exister ? | `docs/ARCHITECTURE.md` — **normatif et fermé** |
| Quelles versions et quels idiomes ? | `docs/STACK.md` — **normatif** |

Ces trois documents normatifs priment sur toute habitude venue d'un autre projet.

## Trouver du code : l'index des symboles d'abord

Avant de parcourir des fichiers pour trouver une fonction, une classe ou un export (calculé à chaque
appel, donc toujours à jour, < 1 s) :

- `node scripts/index-symboles.mjs <nom>` : fichier:ligne de la définition, puis chaque fichier qui
  l'importe (ligne de l'import → lignes d'usage), tests compris. Nom inconnu : noms proches.
- `node scripts/index-symboles.mjs --fichier <chemin>` : symboles du fichier et fichiers qui l'importent.
- `node scripts/index-symboles.mjs --ecrire` : index complet à l'écran, pour un `grep`.

Ne lire ensuite que les lignes indiquées. Limites : analyse par motifs, pas par AST ; les usages sans
import (globaux) ne sont pas suivis ; `maps/` n'est jamais lu.

## Les cinq règles qui ne se discutent pas

1. **Zéro build.** Site statique, ES modules natifs, aucun bundler. JavaScript avec `// @ts-check`
   et JSDoc strict — jamais `@ts-nocheck` ni `@ts-ignore`. Aucune dépendance runtime hors Firebase
   12.16.0, épinglée.
2. **Manifeste fermé.** Aucun fichier créé s'il n'est pas listé dans `ARCHITECTURE.md` §1. Un besoin
   non couvert **se signale, il ne s'improvise pas**.
3. **Quatre espaces de coordonnées, jamais mélangés** — `Cell {a,b}`, `CellPoint {cellX,cellY}`,
   `MapPoint {x,y}`, `ScreenPoint {screenX,screenY}`. Les noms de propriétés sont distincts exprès :
   c'est ce qui rend le mélange impossible à compiler. Trois conversions, trois seuls endroits :
   `CellPoint ⇄ MapPoint` et `Cell ⇄ MapPoint` dans `js/grid/*`, `MapPoint ⇄ ScreenPoint` dans
   `js/render/camera.js`. **Aucune arithmétique `pxPerCell` ailleurs.**
4. **Rien ne se déplace dans le dos de personne.** Ajouter un étage n'emmène pas la table, importer
   une carte ne replace aucun pion, franchir un escalier ne fait basculer aucun écran. Devant un cas
   nouveau que la spec ne tranche pas, **appliquer cette règle plutôt que demander**.
5. **En cas de doute, s'arrêter et demander.** Ne jamais « choisir raisonnablement » sur un point
   traité par un document normatif.

## La porte

```bash
pnpm run verify
```

**Elle tourne sur GitHub** (choix de David du 22/12/2026) : une branche, une demande de fusion vers
`main`, et `deploy.yml` lance `verify` ; on ne fusionne qu'au vert, et sur feu vert. En local, avant de
pousser la branche : `pnpm run typecheck`, `pnpm run check-deps`, `pnpm run test:unit`,
`pnpm run test:gestes` et les specs du sujet (`docs/CONVENTIONS.md` §8 n° 17). Pendant le travail :
les tests ciblés seulement, une fois par modification ; cette série, une seule fois, à la fin.

**Ce qui entre dans la porte** : un jugement reproductible, gestes compris. **Ce qui n'y entre pas** :
une mesure (`tests/mesures/`), parce qu'elle dépend de la machine. Les invariants
d'architecture sont déjà des tests (`tests/architecture.test.mjs` : `pxPerCell` hors `GridAdapter`,
imports interdits, URL CDN, fichiers hors manifeste).

## Vérifier, jamais croire

Un compte rendu de livraison se vérifie dans l'arbre de travail. Un test vert ne prouve rien
tant qu'on n'a pas cassé le mécanisme qu'il prétend couvrir et vu le rouge : `/muter`.

⚠ **Muter l'effet, pas l'étiquette.** Un test qui relève un drapeau au lieu du comportement passe au
vert sur une panne réelle.

Contre-vérification : deux tours au plus. Ce qui reste ouvert après le second est rapporté à David,
sans troisième tour. Effort moyen par défaut ; élevé pour le moteur partagé (vision, brouillard,
grille), la synchronisation et les migrations. Tout bug détecté en passant est corrigé, sans
redemander, sauf si le corriger demande une décision qu'un document normatif réserve à David.

## Interdictions courantes

- **Vue joueurs** : pas de drag & drop de pion (un doigt qui glisse = pan de carte), aucune UI hors
  des dérogations listées dans `docs/CONVENTIONS.md` §8 n° 2. Le drag tactile a été testé
  puis **aboli** — le remettre est une régression.
- **Réseau** : rien publié pendant un drag MJ avant `pointerup` ; positions en RTDB, jamais en
  Firestore. Sur le réseau et en persistance ne circulent que des coordonnées de cellule.
- **Performance** : aucun critère de perf coché sans mesure sur le matériel physique.
- **Licence des cartes** : ⛔ le domaine du mainteneur. Jamais un blocage technique, jamais une
  raison de ne pas livrer.

## Git

Deux machines (Mac et poste Windows) synchronisées **par git seulement** : ce qui n'est pas poussé
n'existe pour aucune autre. `git fetch` puis lire **les deux sens** avant toute analyse.

Commits **sur demande**, pas spontanés — ⭐ **sauf sur un chantier déjà arbitré**, où le mainteneur
a ouvert l'autonomie le 10/09/2026 : concevoir, faire écrire, **vérifier soi-même par mutation**,
passer la porte, commiter, pousser, et lui dire ce qui est en ligne et ce qu'il lui reste à éprouver
à la table. ⛔ **On s'arrête quand on rencontre une décision que ses arbitrages ne couvrent pas** —
un nom d'événement à inscrire au §7 du cahier des charges en est le cas typique. Les arbitrages en
vigueur sont dans `docs/QUESTIONS-EN-ATTENTE.md`, marqués « ✅ TRANCHÉ ».
