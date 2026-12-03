# Passation — chantier de l'audit externe du 26/11/2026

> Écrit le 27/11/2026 à la fin du chantier, pour une fenêtre au contexte neuf.
> ⛔ **À lire après `CLAUDE.md` et la table « Suite produit » de `docs/ETAT.md`**, qui restent la
> vérité du projet. Ce document ne couvre que ce chantier-ci et ce qu'il laisse derrière lui.

## 1. Ce qui est fait, et où c'est

L'audit (`docs/Rapport-audit-RPG-Map-Display-2026-11-26.pdf`, modèle tiers « astra », inachevé)
relevait 13 défauts sur le commit `12c0732`. ⭐ **Les 13 ont été revérifiés un par un et aucun n'a
été pris en défaut** — premier audit externe de ce dépôt dans ce cas. La planification en a ajouté
deux : **H-14** (jumeau de H-2) et **H-15** (`fx` absent du §7 du cahier des charges).

Les 15 sont corrigés et fusionnés sur `main`. Le registre complet — chaque constat, comment il a
été vérifié, le site exact, le correctif — est la **section H de `docs/QUESTIONS-EN-ATTENTE.md`**,
avec ses deux addenda. C'est là qu'il faut aller, pas ici.

| # | Sujet | Branche du lot |
|---|---|---|
| H-1 | réserve et mémoire des cases perdues à l'aller-retour Firestore v3 (+ **garde structurel** fermant la classe) | `glm/firestore-v3` |
| H-2, H-14 | brouillard effacé sur le mauvais étage, par deux portes (remplacement de carte, changement de pavage) | `glm/h2-fog` |
| H-3 | « Ajouter comme étage » écrasait un étage joué ; + l'étage publié était le JSON brut | `glm/h3-scene` |
| H-4, H-6, H-11 | effet qui révèle un PNJ hors de vue ; ancre calculée avec la mauvaise grille ; refus de destination court-circuité | `claude/lot7-fx` |
| H-5 | pion monté au zoom minimum : `IndexSizeError`, rendu arrêté | `glm/h5-cavalier` |
| H-7 | le guide enseignait deux gestes abolis le 22/11 | `agy/guide-joueurs` |
| H-8, H-10 | champ refusé qui garde la valeur saisie ; « Emmener la table » annonçant un faux succès | `agy/panneau-mj` |
| H-9 | cadrage caméra du mauvais étage après F5 | directement sur `main` |
| H-13, H-15 | deux périmées documentaires ; `fx` inscrit au §7 | directement sur `main` |

⛔ **H-12 n'est pas un défaut** : c'est un comptage d'opérations sur la grille hexagonale, et
l'interdiction n°14 tient — aucun verdict de performance sans mesure sur la tablette.

**Méthode appliquée à chaque lot, sans exception** : critère d'acceptation écrit par moi *avant*
(un test qui échoue sur le défaut, avec les valeurs de l'audit quand il y en avait), puis
délégation ou implémentation, puis relance indépendante de la commande d'acceptation, puis
**campagne de mutation** — environ trente mutations au total, toutes rouges. Deux lots ont été
écrits par Mistral Large (H-5, H-3) et repris par moi sur un point chacun ; le reste est de moi.

## 2. Ce qui attend le mainteneur

### 2.1 ⚖ L'événement d'attaque — nom et charge utile

Il l'a demandé le 27/11. ⛔ **Rien n'est écrit au §7 du cahier des charges ni au §9 du contrat de
liaison** : un nom d'événement réseau est le cas typique où l'autonomie s'arrête. Le préalable est
levé (`fx` est maintenant au §7). La proposition est consignée en section H de
`QUESTIONS-EN-ATTENTE.md`, en résumé :

- **Nom** : `attack`, à côté de `fx` et `ping`. (`fx.attack` serait cohérent avec le §9 côté outil
  MJ, mais sur le réseau `fx.wound` et `fx.death` deviennent un seul `fx` : un second nom en `fx.*`
  n'existerait pas sur le fil.)
- **Charge utile** : `{ from: Cell, to: Cell, levelId, outcome: 'hit'|'miss'|'critical', damage? }`
  — des coordonnées de **cellule**, jamais de pixels ; `levelId` parce qu'un effet n'a de sens que
  sur son étage (leçon de H-6).
- **Visibilité** : `from` **et** `to` doivent être vues, sinon rien. Conséquence directe de son
  arbitrage du 27/11 sur les projectiles ; le mécanisme existe déjà (`target.parts` dans `fx.js`,
  construit en liste exprès pour ça). ⚠ La règle « toutes les parties » est la lecture
  conservatrice, pas un arbitrage.
- **Version du protocole : inchangée, 3.** Un événement ajouté que l'ancien récepteur ignore ne
  casse rien — même cas que `turn.select` ajouté le 22/11. Ce serait une version 4 si une charge
  utile existante changeait de forme.
- ⛔ **Entraîne** un amendement d'`ARCHITECTURE.md:176` (`fx.js` y est déclaré « effets de blessure
  et de mort ») — manifeste fermé, l'amendement se demande. Et le §9 du contrat est **partagé avec
  l'outil MJ** : il passe par lui, pas de dépôt à dépôt.

### 2.2 ⛔ Le README, lignes 146 à 148

Elles énoncent que les cartes du dépôt « ne portent pas de provenance ou d'autorisation de
diffusion vérifiable » et sont donc exclues du paquet Pages. Or `build-site.mjs` pose
`DIFFUSION_ASSUMEE_PAR_LE_MAINTENEUR = true` et publie tout. ⛔ **La licence des cartes est son
domaine : aucun modèle ne réécrit ce paragraphe.** Il a été délibérément sorti du lot documentaire
(H-13 n'a touché que la phrase sur un *mécanisme* disparu, pas celle sur les *droits*).

### 2.3 Les formes du retour de destination (H-11)

L'audit suggérait de distinguer « occupée » de « refusée » **par la forme** (silhouette contre
croix) et non seulement par la couleur, pour que la réponse se lise de loin. **Non fait**, et
assumé : aujourd'hui les deux diffèrent par la couleur (ambre `#f59e0b` contre rose `#f43f5e`), le
défaut corrigé était le court-circuit, et juger la lisibilité d'une forme à travers une TV castée
relève de la table, pas d'un modèle. À éprouver, puis à décider.

## 3. Ce qui reste à éprouver, et par qui

Tout le chantier est **livré, pas validé** : rien n'a été vu à la table. Sur le matériel physique,
et dans cet ordre de risque décroissant :

1. **H-2/H-14** : remplacer la carte d'un étage, puis changer un pavage, en passant d'étage pendant
   la confirmation réseau. Vérifier que l'étage qu'on regarde ne perd rien.
2. **H-4** : un PNJ blessé dans une pièce explorée mais non éclairée ne doit laisser aucune trace
   sur la tablette — et la tache doit apparaître si les joueurs éclairent la pièce dans les 90 s.
3. **H-9** : F5 sur un grand étage, puis F5 sur un petit. ⚠ La clé de cadrage a changé de nom
   (`rpg_camera_<session>_gm` / `_players`) : le **premier** retour après cette version recadre
   d'office, puisque l'ancien cadrage n'a pas d'estampille. C'est voulu, ce n'est pas un défaut.
4. **H-5** : dézoomer au maximum avec un pion monté, sur une carte à faible pas si tu en as une.
5. **H-7** : refaire les fiches 4 et 8 du guide joueurs sur la tablette.
6. **H-3** : rajouter une carte déjà présente — doit refuser en la nommant, sans rien bouger.

## 4. Pièges de cet arbre de travail, qui coûteront du temps à qui les ignore

- ⛔ **Jamais deux portes Playwright en parallèle.** Le port 4173 est partagé et
  `reuseExistingServer` est actif : une suite lancée pendant une autre teste **les fichiers d'un
  autre worktree** et rend des rouges fantômes. `PW_PORT` existe pour ça, mais ne suffit pas :
  `tests/sitePackage.spec.mjs` codait le port en dur (corrigé dans ce chantier), et le test
  unitaire `F2 : scripts/serve.mjs` démarre son propre serveur et collisionne quand même.
  **Conclusion : séquentiel, port par défaut.**
- ⛔ **`pnpm run verify > log 2>&1; echo "exit $?"` rend le code de l'`echo`.** Deux portes ont été
  annoncées vertes dans cette séance alors qu'elles échouaient. Écrire `echo "VERIFY_EXIT=$?" >> log`
  **dans** le journal et le relire.
- ⚠ **`decodeFogPng` rend un CANVAS**, pas un tableau d'alpha. Le passer tel quel à
  `isCellVisibleInMask` rend « rien n'est vu » partout : il faut `getOrExtractMaskAlpha` entre les
  deux. Une sonde fausse a failli faire conclure à un défaut inexistant.
- ⚠ **Le masque exploré du MJ vit en mémoire dans `gm.js`**, pas dans le store. Pré-remplir
  `store.setSessionFog` ne le charge pas : un étage jamais visité a un masque vierge. Passer par
  « Tout révéler » (`#fog-btn-reveal-all`, palette ouverte par `#gm-rail-fog-tools`).
- ⚠ **`persistCamera` n'est appelé que par les intentions `panBy` et `pinchZoom`.** `camera.setPan`
  à la main n'écrit rien dans `localStorage`.
- ⚠ `git checkout <fichier>` est refusé par le mode auto. Pour muter : sauvegarder par `cp` dans le
  scratchpad, restaurer par `cp`. (Et un `verifier` qui mute par `git checkout` dans l'arbre partagé
  efface le travail non commité fait en parallèle.)
- ⚠ Les heredocs Bash cassent sur du texte français riche en apostrophes. Écrire le contenu dans un
  fichier, puis `cat`. Pour patcher du code accentué, repérer par **numéro de ligne** et non par
  correspondance de chaîne : une transcription à la main des apostrophes typographiques échoue, et
  une recherche tolérante aux accents décale les indices (NFD change les longueurs).

## 5. Délégation

| Canal | État |
|---|---|
| **Mistral Large** (skill `deleguer-glm`, modèle `large4`) | ✅ autorisé, **seul canal externe ouvert**, premier choix pour le codage borné |
| **Antigravity** (MCP `antigravity`, CLI `agy`) | ⛔ **arrêté jusqu'à nouvel ordre** (27/11, quota épuisé) |
| **Gemini par clé API gratuite** | ⛔ refusé (19/11, non revenu dessus) |

Retour d'expérience Mistral sur ce chantier : deux lots, ≈ 7 à 20 tours chacun, plafond affiché
2,6 USD pour le premier (réel ≈ 1/7). Les deux ont rendu un correctif minimal et juste, conforme au
brief, **et les deux avaient un angle mort** que seule la relecture a vu — dont un signalé par
Mistral lui-même dans son propre commentaire sans être corrigé. ⭐ Le brief doit nommer les sites
exacts et le test d'acceptation doit être écrit avant : c'est ce qui a marché.

## 6. État du dépôt

- Tout est sur `main`, poussé. Le détail des commits est dans l'historique ; chaque message dit le
  défaut, la cause et la décision qui l'a tranché.
- ⚠ **Fichiers non suivis laissés intacts**, délibérément : les deux PDF, la passation du 26/11, les
  quatre `docs/*-2026-11-21.md` et les trois pions de `maps/tokens/pnj/l28/`. Rien n'a été commité
  de ce qui appartient au mainteneur, et la section H référence le PDF de l'audit par son chemin :
  il n'est donc pas dans le dépôt, et cette référence ne vaut que sur son poste.
- **Worktrees de ce chantier à supprimer** (le classifieur refuse `git worktree remove` ici) :
  `E:\rpg-map-display-glm-firestore-v3`, `-glm-h5-cavalier`, `-glm-h3-scene`, `-agy-guide-joueurs`,
  `-agy-panneau-mj`, `-lot7-fx`, `-glm-h2-fog`. Ceux du 08/11 traînent encore aussi
  (`-l1b`, `-l3`, `-l4`, `-l6`, `-liaison`).
