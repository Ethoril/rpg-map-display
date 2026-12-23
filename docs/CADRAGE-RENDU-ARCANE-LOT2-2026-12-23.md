# Cadrage et passation : rendu « Arcane », lot 2 (23/12/2026)

> **Reprise** : tout est écrit dans les deux dépôts, branche `claude/project-thread-x3pbxm`. Il reste la mise en ligne,
> sur accord de David, **carte d'abord**, puis outil 4.16.0. Lire « Clôture » en fin de fichier : elle l'emporte sur ce
> qui précède, gardé pour l'historique. Lot 1 : `docs/CADRAGE-RENDU-ARCANE-2026-12-23.md`.

## Demande

David, 23/12 à 23 h 48 : « lance le dev total attends pas mes tests réels. Si il y a des soucis soit ils sont
structurels et on les réglera pour tout, soit ils sont sur des anims spécifiques et de toute façon faudra passer
sur chaque ». Les 68 effets du catalogue qui demandent une information de plus de l'outil MJ, dans les deux
dépôts, sans attendre l'essai sur la tablette. La mise en ligne garde sa règle : `main` seulement avec son
accord. Son message lance le développement ; il ne dit rien de la publication.

Déjà tranché, à ne pas redemander : style Arcane, rythme ample (0,42), dégâts 4 s, effets validés un par un,
Résilience retirée, âme à toutes les morts. **En attente** : montrer ou non un point de Corruption gagné
(carte de décision posée à David dans le fil « Coder les effets Arcane dans la carte », le 23/12).

## Critères d'acceptation

Les dix critères du lot 1 restent valables. En plus :

1. **Compatible dans les deux sens.** Que des champs et messages facultatifs : une carte ancienne les ignore, un
   outil ancien garde le rendu du lot 1 (trait de lumière à distance, élan au corps à corps). La version du
   contrat reste 3.
2. **L'outil décide, la carte montre.** L'outil envoie une famille visuelle prise dans une liste fermée, jamais
   un nom de sort ou d'arme à interpréter. Une valeur inconnue donne le rendu du lot 1, sans erreur.
3. **Une information absente reste absente.** Famille non trouvée dans les données : champ omis, rien d'inventé.
4. **Aucune fuite.** Un effet à deux pions exige que les deux soient vus, retesté à chaque image. Un effet à
   plusieurs cibles ne montre que les cibles vues, et rien du tout si son auteur ne l'est pas.
5. **Seulement à l'application.** Jamais à l'aperçu, ni à l'annulation, au rétablissement ou au rejeu.
6. **Un seul coup, un seul effet.** Le chiffre des dégâts et la blessure du lot 1 ne se jouent pas deux fois.
7. **L'écran du MJ ne change pas.**

## Messages proposés

Noms de messages de la liaison, à inscrire dans les **deux copies** du contrat (§9.3 à §9.6) :

| Message | Contenu | Sert à |
|---|---|---|
| `fx.attack` étendu | `+ weapon?`, `+ move?`, `+ mishap?`, `+ sweepRefs?` ; `outcome` inchangé | 2A |
| `fx.spell` | `{ casterRef, targetRefs?, templateId?, domain, form, outcome }` | 2B |
| `fx.prayer` | `{ casterRef, targetRefs?, god, kind }` | 2C |
| `fx.trait` | `{ ref, targetRefs?, trait }` | 2D |
| `fx.point` | `{ ref, kind }` | 2E |

Sur le réseau vers la tablette (cahier des charges §7), **ne pas créer de nom d'événement** : `attack` et `fx`
existent et suffisent (`fx` gagne des `kind`, avec des cases résolues par la carte, jamais de `ref`). Un nouveau
nom au §7 demanderait l'accord de David. La maladresse passe par `mishap`, pas par `outcome` : le contrat
§9.3 refuse `fumble` comme issue. Ajouter `mishap` revient sur cette phrase, que David a dépassée en gardant
les effets « Maladresse » et « Arme à poudre qui explose » : corriger le texte et le lui dire.

## Découpage

Chaque lot : contrat, carte, tests, puis outil, tests. Une demande de fusion par dépôt et par lot. **Carte
publiée avant l'outil.** Les lots sont indépendants après 2A, qui pose le moule.

| Lot | Effets | Nombre |
|---|---|---|
| **2A Armes** | flèche et carreau, poudre noire, arme lancée, bombe, filet et fouet, bagarre et empoignade, charge, balayage, maladresse, arme qui explose | 10 |
| **2B Magie** | 21 signatures (8 Vents, mineure, haute, mer, elfique, sorcellerie, naturelle, nécromancie, démonologie, Nurgle, Slaanesh, Tzeentch, Waaagh, Gueule) ; 15 formes (focalisation, projectile, zone, mur, vortex, bouclier, bénéfice, malédiction, soin, téléportation, invocation, dissipé, raté, incident mineur, incident majeur) | 36 |
| **2C Prières** | bénédiction, miracle, courroux divin, prière sans réponse | 4 |
| **2D Créatures** | souffle, regard pétrifiant, toile, vomissement, hurlement, régénération, sang corrosif, scission, démon renvoyé, éthéré, phénix, tentacules | 12 |
| **2E Points** | Chance, Destin, Élan gagné, Élan perdu, ralliement, Corruption | 6 |

2B est le plus gros : le couper en deux demandes, signatures et projectile d'abord, autres formes ensuite.

## Où brancher

### Carte

- `js/app/mjLink.js` : `planAttack` et `planMjMessage` (lecture, liste fermée, cases, étage commun, `hidden`) ;
  exécution des opérations `fx` et `attack` plus bas dans le même fichier.
- `js/app/player.js` : arrivée de `fx` et `attack` (chercher `arcaneLayer.playFx`). `recovered` est ignoré.
- `js/render/layers/arcane.js` (1 886 lignes) : `playFx`, `playAttack`, `attack`, `queue`, `within`, `streak`. Les
  effets du lot 2 vont dans des **fichiers neufs**, à inscrire dans `ARCHITECTURE.md` §1 et à signaler à David :
  `js/render/layers/arcaneArms.js` (2A, 2D) et `js/render/layers/arcaneMagic.js` (2B, 2C, 2E).
- Dessins : `/mnt/project-files/catalogue-arcane/` (`effets.js` : `VENTS`, `DIEUX`, `SOUFFLES` ; `elements.js` : une
  fiche par effet, champ `joue`). La démo publiée (`js/render/demo/`) a son propre moteur, dérivé du catalogue :
  une retouche d'effet demandée par David se fait dans la carte, la démo et le catalogue.
- Une mort retirée attend `DEATH_LIFE` : un effet qui tue doit laisser la mort finir.

### Outil MJ

- `js/core/map-link-protocol.js` : `attack()` est le modèle d'un envoi (résout les `ref`, refuse hors contrat). Le
  protocole est commun aux quatre jeux ; la traduction Warhammer va dans `js/core/map-link.js`
  (`attackEffectOf`).
- Armes : le Store émet `resolution:applied` une fois par résolution appliquée (`store.js`, chercher
  `resolution:applied`), avant `combat`. La résolution porte l'action et l'arme (groupe, Atouts), la charge
  (`charging`, `context.charged`) et la maladresse (`combatFailure`).
- **La magie n'émet rien aujourd'hui.** `applyCasting`, `applyChannelling`, `applyMiscast` et `applyDispelCasting`
  (`store.js`) ne passent pas par `resolution:applied` : il faut un événement de bus émis au même moment (après
  l'enregistrement, avant `combat`), vérifié pour l'annulation. Même recherche à faire pour les prières
  (`v5-divine-engine.js`, `v5-divine-store.js`), les traits (`trait-effects.js`, `creature-magic-traits.js`), la scission
  (`store/api-death-effects.js`), l'Élan (`momentumAfterChange`) et la Corruption (`applyCorruptionExposure`).
- Le domaine d'un sort est dans son contrat (`contract.domain`, `v5-spell-contracts.js`). La **forme** ne l'est pas :
  la déduire des effets déclarés (`effects.summon`, zone, dégâts…), et omettre `form` quand rien ne la donne.

Non vérifié, à lire avant de coder : le groupe d'arme exact disponible dans la résolution, le chemin de
l'empoignade, ce que les traits de créature déclenchent vraiment (certains ne sont peut-être que des
rappels, donc sans moment à montrer), et le lien entre un sort de zone et son gabarit posé.

## À vérifier dans les livres (2C)

Les symboles des dieux du catalogue (`DIEUX` dans `effets.js`) sont des propositions de Claude. Chaque symbole
doit venir d'un livre, page citée. Sans source : une lumière à la couleur du dieu, sans symbole, et le dire à
David. Aucun livre n'est dans les dépôts : passer par les fichiers du projet ou le PC de David.

## Vérification

Par lot : test rouge d'abord, mutation de l'effet, planche d'images regardée pour chaque effet, coût mesuré
contre le lot précédent (même méthode que le tableau du lot 1). Carte : série locale de `CLAUDE.md`, puis porte
GitHub. Outil : les deux suites unitaires (la suite `.test.js` prend plus de cinq minutes en fil cloud : la lancer en
arrière-plan vers un fichier). Dans un fil cloud, Playwright demande une configuration temporaire avec
`executablePath: '/opt/pw-browsers/chromium'`, et cinq tests navigateur y étaient rouges sans lien avec le rendu
(l'un a depuis été corrigé) : la porte GitHub tranche.

## État après 2A

**Écrit et poussé, non fusionné** : carte `9dcb97a` et `cc1485b` (base `642b564`), outil `4ecc037` (base `22e39e4`).
Aucune demande de fusion ouverte. Un fil cloud n'a qu'une branche par dépôt : une seule demande par dépôt, avec
des commits par lot, au lieu d'une demande par lot. À dire à David.

| Vérification de 2A | Résultat |
|---|---|
| Carte, tests ciblés (arcane, liaison, contrat, architecture), sur `cc1485b` | 157 réussis, 0 échec |
| Carte, `pnpm run typecheck`, sur `cc1485b` | vert |
| Outil, `liaison-carte-attaque` et `liaison-carte-contrat` | 39 réussis, 0 échec |
| Mutations | carte 6 rouges sur 7 (la septième visait une garde inutile, retirée) ; outil 4 sur 4 |
| Planches d'images des dix effets | regardées, tous reviennent au repos ; la bagarre n'a pas été regardée de nouveau depuis le retrait de son croissant de lame |
| **Pas fait** | suites complètes, `check-deps`, `test:unit`, `test:gestes`, Playwright, coût contre le lot 1, contre-vérification indépendante |

### Le moule posé par 2A

- `js/render/layers/arcaneArms.js` : familles `arrow`, `powder`, `thrown`, `bomb`, `net`, `brawl`. `blast(scene, x, y,
  rayon, couleur)` sert aussi à la magie. `ArcaneScene` est exportée par `arcane.js` et porte les briques (`shoot`,
  `rune`, `burst`, `ring`, `gather`, `rise`, `cloud`, `claw`, `quake`, `motion`, `label`, `sees`…).
- **Horloge** : un effet compte en unités (temps réel × 0,42). La blessure reçue avec le coup joue au plus tard à
  420 unités : **tout impact arrive à 400 au plus** (`IMPACT_LIMIT`). Les sorts de la démo touchent vers 750 à 900
  (330 de rune, puis le vol) : il faut les resserrer.
- `mjLink.js` : `planAttack`, `placedByRef`, listes `ATTACK_*`. Le filtre des messages périmés
  (`fx.wound|fx.death|fx.attack`) est à étendre aux nouveaux `fx.*`.
- Champs réels de `fx.attack` : `weapon`, `move`, `mishap`, `others: [{ ref, damage }]` (et non `sweepRefs`).
- `tests/contratLiaisonExemples.mjs` (carte) et `tests/fixtures/liaison-carte-exemples.mjs` (outil) restent
  identiques, comme les deux copies du contrat : comparer avec `cmp`.
- Outils d'atelier, dans les fichiers du projet, `outils-arcane/` : `run.cjs` et `page.html` (planche d'images, qui
  signale un effet qui ne s'arrête pas), `2a.cjs` (scénarios), `muter.py` (mutation puis restauration). Chemins
  `/tmp/planche` à recréer.

### 2B : ce qui est lu, rien n'est écrit

- **Dessins** : `js/render/demo/atelier.js`, `sort()` = les signatures, `VENTS` et `DESSINS` à côté (déjà typés) ;
  `js/render/demo/catalogue.js`, groupe `sorts` = les formes. `SHAPES` (`arcaneStates.js`) n'a que crâne, œil et
  flèche : y ajouter feuille et poing.
- **Moment, côté outil** : le chemin principal est `applySpellExecution` (`store.js`, vers 5836), par `magicCommand`.
  S'y ajoutent `applyChannelling` (5040), `applyCasting` (5051, sort sans contrat), `applyMiscast` (5061),
  `applyDispelCasting` (5218) et `applyDispelPersistent`. Seul `applyResolution` passe `onCommitted` à
  `executeCommand` : le faire suivre aussi par le chemin magique et émettre par exemple `magic:applied`, donc avant
  `combat`. `js/main.js:2355` montre le branchement. Vérifier qu'annuler et rétablir n'émettent rien.
- **Domaine** (`contract.domain`) : `fire` Aqshy, `heavens` Azyr, `metal` Chamon, `beasts` Ghur, `life` Ghyran, `light`
  Hysh, `death` Shyish, `shadow` Ulgu, `petty` et `arcane` mineure, `high` haute, `hedgecraft` naturelle, `witchcraft`
  sorcellerie, `mathlann` mer, `elven-arcane`, `elven-petty`, `vaul` et `hoeth` elfique, `little-waaagh` et
  `big-waaagh` Waaagh, `maw` Gueule ; `daemonology`, `necromancy`, `nurgle`, `slaanesh`, `tzeentch` à l'identique.
- **Forme**, déduite de `contract.effects` : `magic-missile` ou `missile` projectile ; `aoe` zone ; `vortex` ou
  `isVortex` vortex ; `ward` ou `armor` bouclier ; `healing` soin ; `summon` ou `summonProfile` invocation ;
  `specialState.teleport` téléportation ; `specialState.firewall` mur ; traits et modificateurs, bénéfice ou
  malédiction selon le camp ; sinon `form` omis.
- **Issue** : champs `spellSuccess`, `dispelled`, `castFailed`, `miscast` (table mineure ou majeure) du résultat.

### Fin du chantier

Suites complètes des deux dépôts, coût mesuré, `docs/ETAT.md` (table « Suite produit »), `docs/SUIVI_EVOLUTION.md` et
version de l'outil, contre-vérification indépendante, puis les deux demandes de fusion. `main` attend l'accord de
David. À lui signaler : fichiers ajoutés au manifeste, `mishap` au contrat, une demande par dépôt, symboles des
dieux sans source.

## État après 2B, carte

**Écrit et poussé, non fusionné** : carte `9fde509` ; outil inchangé depuis `4ecc037`. Aucune demande de fusion ouverte.

| Vérification | Résultat |
|---|---|
| Carte : arcane, liaison, contrat, architecture | 167 réussis, 0 échec |
| Carte : `pnpm run typecheck` | vert |
| Mutations (`outils-arcane/mutations-2b-carte.json`) | 9 rouges sur 10. La verte : dans `spell()`, retirer `sees` sur la cible ne change rien au test. Garde conservée, sans preuve qu'elle serve |
| Planches | les 36 effets regardés et conformes au catalogue. Téléportation (arrivée) et invocation (arrivée du PNJ) : testées, **jamais regardées à l'image** |
| **Pas fait** | suites complètes, `check-deps`, `test:unit`, `test:gestes`, Playwright, coût contre le lot 1, contre-vérification |

### Ce que 2B a posé dans la carte

- `mjLink.js` : table `POWER_FX`, une ligne par message (`fx.spell` aujourd'hui) avec ses listes fermées ; `planPower` fait
  le reste. Ajouter `fx.prayer`, `fx.trait`, `fx.point` = une ligne chacun, un `case` dans `planMjMessage`, le genre dans le
  typedef `PowerFx`, une branche dans `player.js` (`p.kind === 'spell'`), une section du contrat, un exemple.
  ⚠ `kind` est le genre réseau : ne pas nommer ainsi un champ de message (prendre `rite` pour les prières, `point` pour 2E).
- `arcaneMagic.js` exporte `lightning`, `burn`, `bind`, `boon`, `curse`, `bubble`, réutilisables par 2C à 2E.
- Téléportation et invocation attendent le geste du MJ sur la carte, 60 s au plus. L'outil ne connaît pas la case.
- `area` n'explose que si une cible porte `damage` : n'envoyer `damage` que pour un sort qui blesse.
- Dessins de 2C à 2E : `js/render/demo/catalogue.js` (prières, créatures, combat), `atelier.js` (`DIEUX`, `SOUFFLES`, `DESSINS`).

### 2B côté outil : à faire

1. Recopier le contrat et les exemples (`cp docs/CONTRAT-LIAISON-OUTIL-MJ.md` vers `docs/CONTRAT_LIAISON_MAP_DISPLAY.md`,
   `tests/contratLiaisonExemples.mjs` vers `tests/fixtures/liaison-carte-exemples.mjs`). Pas committé côté outil exprès : le test
   « producteurs Warhammer » de `tests/unit/chapeau/liaison-carte-contrat.test.mjs` devient rouge tant que `fx.spell` n'est pas émis.
   C'est le test rouge de départ.
2. Un crochet unique, dans `committed()` de `executeCommand` (`store.js`, appelé juste avant les bus `reserve` et `combat`) : émettre
   un événement de bus avec le type de commande, l'état avant et après, et un détail fourni par la commande. Pas pour
   `import-replace` ni `restore-point`. `magicCommand` (vers 1730) ne transmet pas d'options à `executeCommand` : le lui faire faire.
   `undo` et `redo` sont des fonctions séparées : prouver par un test qu'elles n'émettent rien.
3. Traduction Warhammer dans un module neuf (par exemple `js/core/map-link-effects.js`), envoi dans `map-link-protocol.js` sur le
   modèle de `attack()`, branchement vers `js/main.js:2355`. Test modèle : `tests/unit/combat/liaison-carte-attaque.test.mjs`.
4. Points d'entrée : `applySpellExecution`, `applyChannelling`, `applyCasting`, `applyDispelCasting`, `applyDispelPersistent`. Dégâts d'une
   cible = PV avant moins PV après. Point d'impact : `js/ui/workspace-view.js` (vers 2697) a `draft.magicImpact`
   (`status: 'placed'`, `queryId`) ; le passer en `impactId`.
5. Correspondance des domaines et des formes : voir « 2B : ce qui est lu » plus haut (`mathlann` → `sea`, `vaul`, `hoeth` et
   `elven-*` → `elven`, `*-waaagh` → `waaagh`, `arcane` → `petty`).

### Pistes lues pour la suite (à vérifier avant de coder)

- **2C** : `applyDivineExecution` (`js/core/store/api-divine.js:98`), courroux dans le reçu (`wrath`), dieu dans `contract.deity`, bénédiction
  ou miracle dans `contract.type`. Même crochet que 2B.
- **2D** : Traits d'attaque naturelle dans `js/core/creature-combat.js` (`breath`, `web`, `vomit`, `howl`, `gaze`, `tentacles`), plan repris par
  `resolution.js` (`naturalPlanOf`) : passer par la résolution d'attaque. Régénération : commande `regeneration` (`store.js`, vers 4274).
  Scission : `creature-split` (`store/api-death-effects.js:126`). Sang corrosif et Instable : `trait-effects.js`. Éthéré et phénix : aucun
  moment trouvé pour l'instant.
- **2E** : ralliement `rally-allies-v5`, Corruption `corruption-exposure-v5`, Chance `set-fortune-v5`, Destin `set-fate-v5`, Élan par
  différence avant et après (`hasMomentum`). Une correction manuelle du MJ (`set-…`) n'est pas un gain joué : à trancher.
  Corruption : attendre la réponse de David.

### À dire à David à la clôture

`arcaneArms.js` et `arcaneMagic.js` ajoutés au manifeste ; `mishap` ajouté au contrat ; une demande de fusion par dépôt et non par
lot ; téléportation et invocation jouées au geste suivant du MJ ; mur montré seulement avec un point d'impact ou une cible ;
symboles des dieux sans source.

## Clôture (24/12/2026)

**67 effets sur 68.** Manque l'Éthéré : aucun moment ne le déclenche dans l'outil.

Côté outil, un seul point d'entrée : le Store émet `command:applied` (type, faits, états d'avant et d'après) à chaque commande ;
`js/core/map-link-effects.js` en tire sorts, prières, Traits et points. Annuler, rétablir, importer ou relire les fiches ne montre rien.

### Choix faits en codant, à éprouver à la table

- Attaques naturelles (souffle, regard, toile, vomissement, hurlement, tentacules) : par `fx.attack`, qui dit aussi si elles portent.
- Une saisie du MJ qui retire un seul point de Chance ou de Destin est montrée comme une dépense ; un autre écart est une correction.
- Téléportation : jouée au prochain déplacement du pion. Invocation : le **premier** PNJ qui arrive ensuite, dans la minute.
- Mur : montré seulement avec un point d'impact ou une cible.
- Prières : lumière à la couleur du dieu, sans symbole. Les couleurs viennent du catalogue validé, pas d'un livre.
- Cavalier et monture touchés par le même sort : un seul chiffre, celui du cavalier.
- Corruption : dessinée côté carte ; l'envoi attend David (`pointEffectsOf`, dans l'outil).

### Vérification

| Contrôle | Résultat |
|---|---|
| Relecture du code des deux dépôts | 6 défauts trouvés et corrigés, chacun avec son test (second saut de téléportation, bénédiction visible sur une case perdue de vue, PNJ pris pour des invoqués, conflit de fiche montré comme une dépense, mort jouée sur une scission, chiffre du cavalier perdu) |
| Mutations | toutes rouges, sauf une garde redondante conservée (`sees` sur le lanceur, `power()`) |
| Planches d'images | tous les effets regardés, tous reviennent au repos |
| Carte, en local | types, dépendances, tests unitaires, gestes et specs du sujet ; la porte GitHub tranche |
| Fluidité sur la tablette | **non mesurée** |

Coût sur un poste sans carte graphique, 12 pions, 2000 × 1200 (dessin complet par image, `outils-arcane/cout.cjs`) :

| Situation | Médiane | 95e centile |
|---|---|---|
| Repos | 4,3 ms | 4,8 ms |
| Lot 1, coup critique | 4,4 ms | 6,5 ms |
| Lot 1, mort | 4,7 ms | 5,3 ms |
| Lot 2, effet médian | 5,0 ms | 6,0 ms |
| Lot 2, le plus lourd (phénix ; miracle en médiane) | 7,7 ms | 10,0 ms |

Ces chiffres comparent, ils ne prédisent pas la tablette.
