# Cadrage et passation : rendu « Arcane », lot 2 (23/12/2026)

> **Reprise** : `git fetch origin claude/project-thread-99gd8p && git checkout claude/project-thread-99gd8p`
> (carte, à jour de `main` `642b564`), puis coder le lot 2A. **Aucun code du lot 2 n'est écrit.** Outil MJ :
> partir de `main` (4.15.1, `22e39e4`). Le lot 1, ses critères et ses points de branchement sont dans
> `docs/CADRAGE-RENDU-ARCANE-2026-12-23.md`, à lire d'abord.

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
