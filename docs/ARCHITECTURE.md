# ARCHITECTURE — manifeste de fichiers & interfaces

> **Document normatif et fermé.** Aucun fichier ne doit être créé s'il n'est pas listé ici.
> Un besoin non couvert se signale, il ne s'improvise pas.
>
> À lire après `docs/STACK.md` et `docs/CONVENTIONS.md`.

---

## 1. Arborescence

Les fichiers marqués `[1a]` `[1b]` `[2]` `[3]` `[4]` indiquent le lot qui les crée.
Ceux marqués `[stub]` existent dès le lot 1a mais ne contiennent qu'une interface ou une
implémentation qui lève.

```
rpg-map-display/                  racine du dépôt — les deux postes de développement
│                                      l'ont sur des lettres de lecteur différentes, et
│                                      tout ce qui suit est relatif à cette racine
│
├─ index.html                     [1b] page d'accueil : choix MJ / joueurs et saisie de la
│                                      session. Aucun module chargé, donc AUCUNE import map
├─ gm.html                        [1a] vue MJ. Import map créée en T-03b (domicile unique
│                                      des versions), reste de la page construit en T-22
├─ player.html                    [1a] vue joueurs — URL autonome, zéro UI. Import map
│                                      IDENTIQUE à gm.html (T-23)
├─ demo.html                      [Démo] démonstration des effets Arcane pour les joueurs (demande de
│                                      David, 23/12/2026). Publiée mais liée depuis AUCUNE page.
│                                      ⛔ Ni session, ni Firebase, ni donnée de campagne. Import map
│                                      IDENTIQUE à gm.html
├─ attributions.html               [R1] attribution des assets tiers et statut de publication
│                                      des cartes ; liée depuis l'accueil et la vue MJ
├─ firebase-config.js            [1b] configuration Firebase Web publique. Script CLASSIQUE,
│                                      pas un module : chargé par gm/player/diag AVANT les
│                                      modules différés. Ne s'applique pas sous navigateur
│                                      piloté (navigator.webdriver)
├─ jsconfig.json                  [1a] checkJs strict, noEmit
├─ package.json                   [1a] scripts Node uniquement
├─ diag.html                      [1a] diagnostic matériel — limites GPU, fps, thermique,
│                                      coût du store, latence Firebase. Hors application :
│                                      ni vue MJ, ni vue joueurs. Import map IDENTIQUE
├─ outil-cartes.cmd               [L]  lanceur Windows de l'outil de cartes, prévu pour le
│                                      double-clic : démarre le serveur et ouvre la page.
│                                      CRLF et ASCII pur imposés (cf. .gitattributes)
├─ prepare.html                   [L]  outil LOCAL de préparation des cartes. Hors
│                                      application, et inerte sans scripts/prepare-server.mjs
│                                      — elle le détecte et le dit. Import map IDENTIQUE bien
│                                      qu'inutile ici : check-deps l'exige de toute page de la
│                                      racine chargeant un module
├─ playwright.config.mjs          [1a] tests navigateur : testMatch *.spec.mjs, webServer
├─ pnpm-workspace.yaml            [1a] allowBuilds deterministes pour pnpm
├─ .gitattributes                 [1a] * text=auto eol=lf
├─ .gitignore                     [1a]
├─ .nojekyll                      [1a] désactive Jekyll sur GitHub Pages : le site est du
│                                      statique pur, rien n'est à transformer
│
├─ css/
│   ├─ demo.css                   [Démo] page de démonstration, pensée d'abord pour le téléphone
│   ├─ gm.css                     [1a] vue MJ
│   └─ player.css                 [1a] Zero-UI, overscroll/touch-action
│
├─ js/
│   ├─ core/
│   │   ├─ types.js               [1a] tous les @typedef partagés — AUCUN code exécutable
│   │   ├─ constants.js           [1a] FOG_MASK_PX_PER_CELL, seuils, limites
│   │   ├─ cellKey.js             [1a] cellKey, parseCellKey, edgeKey
│   │   ├─ drawing.js            [G-8] simplification d'un trait du MJ (CellPoint, lecture de
│   │   │                              géométrie) sous le plafond de points : jamais refusé
│   │   ├─ donnees-communes.js    [L]  ⚙ COPIE de la source unique du dépôt de l'outil MJ
│   │   │                                 (js/data/donnees-communes.js) : espèces et constantes
│   │   │                                 de liaison. Ne pas modifier ici : recopier par
│   │   │                                 tools/recopier-donnees-communes.mjs de l'outil MJ
│   │   ├─ effets-communs.js      [L]  ⚙ COPIE de la liste des effets montrés sur la carte, commune
│   │   │                                 aux quatre jeux (js/data/effets-communs.js de l'outil MJ) :
│   │   │                                 identifiants et noms. Ne pas modifier ici :
│   │   │                                 tools/recopier-donnees-communes.mjs de l'outil MJ
│   │   ├─ token-images.js        [L]  ⚙ COPIE de la table des images de la bibliothèque
│   │   │                                 (js/data/token-images.js de l'outil MJ) : chemins sous
│   │   │                                 maps/tokens/ et profils associés. Ne pas modifier ici :
│   │   │                                 tools/recopier-donnees-communes.mjs de l'outil MJ
│   │   ├─ version.js             [1a] ⚙ GÉNÉRÉ par scripts/stamp-version.mjs
│   │   ├─ schema.js              [1a] fabriques + validation du document de campagne
│   │   └─ accesPacks.js          [L3] accès réservé aux packs externes (QUESTIONS I-6) :
│   │                                 origines des packs déclarés, jeton ajouté AU CHARGEMENT
│   │                                 des seules URL de ces origines (jamais à l'URL persistée),
│   │                                 un seul nouvel essai à jeton frais. Pur, sans Firebase :
│   │                                 le jeton lui est injecté
│   │
│   ├─ grid/
│   │   ├─ GridAdapter.js         [1a] interface documentée (JSDoc) — aucune implémentation
│   │   ├─ SquareGrid.js          [1a] implémentation carrée
│   │   ├─ HexGrid.js             [4]  implémentation hexagonale
│   │   └─ index.js               [1a] gridFor(level) → GridAdapter
│   │
│   ├─ transport/
│   │   ├─ Transport.js           [1a] interface documentée
│   │   ├─ FirebaseTransport.js   [1a] SEUL fichier autorisé à importer firebase/*
│   │   └─ LocalSocketTransport.js [stub] lève « non implémenté » jusqu'au besoin réel
│   │
│   ├─ state/
│   │   ├─ store.js               [1a, R2-01] source de vérité + signal de changement + snapshot de rendu partagé
│   │   ├─ selection.js           [1a] pion sélectionné, cases atteignables courantes
│   │   ├─ movePlan.js             [Retour session] moteur pur des étapes cumulatives et validation
│   │   └─ presence.js            [1a] clients connectés + détection d'écart de build
│   │
│   ├─ import/
│   │   ├─ uvtt.js                [1a] parsing UVTT pur (aucune I/O, aucun DOM)
│   │   ├─ catalog.js             [2]  chargeur et validateur de catalogue pur
│   │   ├─ tokenCatalog.js        [1b] chargeur et validateur du catalogue de pions, pur
│   │   ├─ imageCalibrate.js      [1a] image simple → grille (source B)
│   │   ├─ gridPitch.js           [4]  topologie de la grille PEINTE, par autocorrélation d'un
│   │                                  profil d'encre. Le format UVTT ne déclare jamais
│   │                                  l'hexagone (ANALYSE-DD2VTT-GRILLES §4.3) : une carte hex
│   │                                  s'importait donc en carré, en silence, contre l'exigence
│   │                                  d'universalité. Pur, sans DOM ni I/O — il reçoit des
│   │                                  pixels, il rend un verdict. ⚠ Il AVERTIT et ne corrige
│   │                                  rien : l'adaptateur hexagonal est le lot 4.
│   │   ├─ ambianceImage.js       [Z]  ambiance PROPOSÉE d'après la luminance de l'image.
│   │   │                              ⛔ Existe parce que le bloc `environment` de Dungeon
│   │   │                              Alchemist est CONSTANT — `baked_lighting: true`,
│   │   │                              `ambient_light: ffffffff` — de jour comme de nuit et
│   │   │                              quel que soit le mode d'export. L'image, elle, sait :
│   │   │                              12,6 de luminance moyenne la nuit contre 64 le jour.
│   │   │                              ⚠ Il PROPOSE, le MJ tranche. Pur, sans DOM ni I/O —
│   │   │                              il reçoit des pixels, comme gridPitch.js
│   │   └─ blockedEdges.js        [2]  segments UVTT → Set<edgeKey>, par croisement
│                                      centre-à-centre. Porte une MÉMOÏSATION par étage,
│                                      indexée sur levelId + empreinte géométrique : c'est
│                                      déterministe et sans I/O, donc compatible avec la
│                                      pureté exigée de import/* — ne pas la lire comme une
│                                      violation (cf. TRANCHE-L01 §5)
│   │
│   ├─ movement/
│   │   ├─ reachable.js           [1a] Dijkstra pondéré → Map<cellKey, coût>
│   │   └─ path.js                [1a] chaîne de prédécesseurs → chemin de cases
│   │
│   ├─ vision/
│   │   ├─ sweep.js               [2]  visibilité 2D → polygone
│   │   ├─ fog.js                 [2]  masque raster, OR, encodage PNG
│   │   └─ lightField.js          [Z]  champ lumineux à 8 px/case : compose les sources en
│   │                                  additif plafonné, occluses par leur polygone de sweep.
│   │                                  ⚠ AUCUN DOM, et ne connaît pas la grille — centres et
│   │                                  rayons lui arrivent en pixels carte, comme à fog.js.
│   │                                  La signature de cache vit dans la couche, comme celle
│   │                                  du fog vit dans fogLayer.js. Coût mesuré par M2 :
│   │                                  1,80 ms pour 93 sources sur Tab S9 FE.
│   │                                  ⭐ Compose aussi, sur le même polygone, un HALO sur un
│   │                                  second canvas (sans ambiante) — ⛔ jamais mêlé au
│   │                                  champ, qui nourrit la vision (02/10/2026)
│   │
│   ├─ render/
│   │   ├─ stage.js               [1a] contexte Canvas 2D + ordre des couches
│   │   ├─ camera.js              [1a] SEUL fichier convertissant carte ⇄ écran
│   │   ├─ frame.js               [1a] boucle à la demande (coalescence rAF)
│   │   ├─ medallion.js           [P2] médaillon des pions liés (contrat de liaison §11,
│   │   │                              étude E1 variante B) : choix du cerclage par camp,
│   │   │                              teinte du PJ, géométrie dans la case, repli sous 36 px,
│   │   │                              et cache des toiles hors écran (teintes et gris
│   │   │                              calculés une fois, jamais à chaque image)
│   │   ├─ probe.js               [N]  sonde passive : mesure la première image après inactivité
│   │   ├─ statusBadges.js        [2]  paliers d'affichage des marqueurs, mise en page de la
│   │   │                              rangée, cache de rastérisation des 14 icônes. Séparé de
│   │   │                              `tokens.js` parce que le choix du palier et la
│   │   │                              troncature sont de l'arithmétique pure, donc
│   │   │                              vérifiables sous node:test — cf. TRANCHE-L09 §5.1
│   │   ├─ videoBackdrop.js       [W]  fond animé : pilote un <video> posé SOUS le canvas.
│   │   │                              ⚠ SEUL fichier de render/ qui touche au DOM hors
│   │   │                              canvas, et c'est le point : la vidéo est décodée par
│   │   │                              le compositeur, jamais par drawImage, donc le rendu
│   │   │                              reste à la demande — cf. CHANTIER-W §2

│   │   ├─ demo/                  ⛔ demo.html SEULE : la carte ne charge rien de ce dossier
│   │   │   ├─ scene.js           [Démo] moteur de scène : pions flottants, déplacements, particules, repos
│   │   │   ├─ atelier.js         [Démo] briques d'effets, signatures des vents, des dieux et des souffles
│   │   │   └─ catalogue.js       [Démo] les 117 effets, une fiche chacun
│   │   └─ layers/
│   │       ├─ background.js      [1a] image de fond, vignette G-2 locale et pack externe (L2)
│   │       ├─ gridLayer.js       [1a] délègue le tracé à GridAdapter.renderGrid
│   │       ├─ drawings.js       [G-8] traits à main levée du MJ, rang 3b : sur le décor éclairé,
│   │       │                          SOUS tout le reste et donc sous le fog (cadrage G-8 §2.2)
│   │       ├─ light.js           [Z]  champ lumineux agrandi et mélangé sur le décor.
│   │                                  ⚠ SOUS les pions, décision du mainteneur du
│   │                                  26/08/2026 : la lisibilité des pions à trois écrans
│   │                                  a été validée en séance, la teinter la remettrait
│   │                                  en jeu. Lit le champ de vision/lightField.js.
│   │                                  Ordre : multiply, désaturation, puis le HALO des lampes
│   │                                  allumées en screen — de nuit seulement, réduit à
│   │                                  la zone vue côté joueurs (02/10/2026)
│   │       ├─ walls.js           [2]  tracé des murs de l'étage (vue MJ seule)
│   │       ├─ portals.js         [2]  indicateur d'état des trois états
│   │       ├─ links.js           [3]  marqueurs de liaisons MJ/joueurs
│   │       ├─ moveZone.js        [1a] cases atteignables — NON interactif
│   │       ├─ movePlan.js        [Retour session] trajet préparé, arrivée et capacité restante
│   │       ├─ tokens.js          [1a] pions, badges élévation/marqueurs
│   │       ├─ fx.js              [L4] effets de blessure, de mort et d'attaque du contrat §9 —
│   │                                  ⚠ éphémères, ne lisent PAS l'état de campagne pour décider
│   │                                  quoi jouer, jamais persistés ; âge compté depuis la réception
│   │                                  LOCALE ; sur les pions, SOUS le fog
│   │                                  (vue MJ depuis le rendu Arcane ; `parseFx` sert aux deux vues)
│   │       ├─ arcane.js          [Arcane] pions flottants et effets de la vue JOUEURS (23/12/2026) —
│   │                                  ⛔ vue joueurs SEULE, présentation seule : ni store, ni réseau ;
│   │                                  rien ne se dessine hors des cases vues ; aucune image au repos
│   │       ├─ arcaneArms.js      [Arcane] lots 2A et 2D, liste commune : ce que chaque famille d'arme et chaque attaque naturelle montre (contrat §9.3), charge, balayage, maladresse, Traits de créature (§9.6), actions sans coup porté et jauge de recharge (§9.9)
│   │       ├─ arcaneDoom.js      [Arcane] lot 4, liste commune : folie, corruption et destinée de L’Ombre (contrat §9.7), concentration (§9.4), Traits de créature, piétinement et « se cabrer » compris (§9.6), action épique, abri, mort explosive
│   │       ├─ arcaneGuns.js      [Arcane] lot 3, liste commune : armes modernes et futuristes, lames énergétiques, champs de force et boucliers, arme enrayée, recharge sans jauge (contrat §9.3 et §9.9)
│   │       ├─ arcaneMagic.js     [Arcane] lots 2B, 2C et 2E : domaines, formes et issues d'un sort (contrat §9.4), prières (§9.5), points (§9.7)
│   │       ├─ arcaneMythos.js    [Arcane] lot 5, liste commune : arme de Yith, empalement, blessure grave et arme qui fond de Cthulhu (contrat §9.3), magie du Mythe (§9.4), bourrasque, métamorphose et assaut mental (§9.6), Santé mentale et folies (§9.7)
│   │       ├─ arcaneStates.js    [Arcane] pinceaux partagés et marques des 26 états d’arcane.js
│   │       ├─ arcaneTraditions.js [Arcane] lot 4, liste commune : les 32 traditions de magie de L’Ombre (contrat §9.4)
│   │       ├─ arcaneWarp.js      [Arcane] lot 3, liste commune : disciplines psychiques, phénomènes et périls du Warp (§9.4), possession et mutation (§9.6), pièce du Destin (§9.7), aide, soins et rites (§9.9)
│   │       ├─ fogLayer.js        [2]  masque + trois états de rendu
│   │       ├─ templates.js       [2]  gabarits de zone d'effet
│   │       ├─ engagements.js     [L5] traits d'engagement du contrat de liaison §10, et halo
│   │                                  du pion actif (mj.turn, 21/11/2026) —
│   │                                  ⛔ vue MJ SEULE, jamais publiés ; reçus de l'outil MJ
│   │       ├─ measure.js         [4]  mesure de distance au geste (MJ local)
│   │       ├─ pings.js           [4]  marqueur « regarde ici », transitoire — ⚠ ne lit
│   │                                  PAS le store : un ping est un geste, pas une donnée,
│   │                                  et son âge se compte depuis la réception LOCALE
│   │       └─ lightMarkers.js  [C-2] marqueurs des lampes, ALLUMÉES et ÉTEINTES —
│   │                              ⛔ vue MJ SEULE, décision du mainteneur du 10/09/2026 :
│   │                              un marqueur côté joueurs dirait « il y a quelque chose
│   │                              ici » dans une pièce noire. Écart assumé au patron des
│   │                              portes, qu'une porte fermée n'a pas besoin de dessiner
│   │                              puisque le décor la montre : une lampe éteinte, si.
│   │
│   ├─ input/
│   │   ├─ pointer.js             [1a] pointerdown/move/up → intentions abstraites
│   │   ├─ gestures.js            [1a] pan, pinch, tap, appui long
│   │   ├─ portalHit.js           [2]  désignation d'une porte sous le tap (MJ et joueurs)
│   │   ├─ templateHit.js         [2]  désignation d'un gabarit sous le tap (MJ et joueurs)
│   │   ├─ drawingHit.js         [G-8] désignation d'un trait sous la gomme — ⛔ MJ SEUL
│   │   ├─ tokenHit.js            [O]  désignation d'un pion sous le tap et glisser (MJ et joueurs)
│   │   └─ lightHit.js          [C-2] désignation d une lampe sous le tap — ⛔ MJ SEUL,
│   │                              les joueurs ne basculent pas une lampe (décision du 10/09/2026)
│   │
│   ├─ ui/
│   │   ├─ networkDiagnostics.js [Tablette] incidents de session et transmission différée au MJ
│   │   ├─ versionBadge.js        [1a] affichage MJ (permanent) / joueurs (transitoire) + mise à jour forcée + recherche de mise à jour (vue MJ)
│   │   ├─ gm/
│   │   │   ├─ panel.js           [1a] panneau latéral (conteneur)
│   │   │   ├─ importPanel.js     [1a] import UVTT + image, calibration
│   │   │   ├─ tokenMaker.js      [1a] générateur de pions (recadrage canvas)
│   │   │   ├─ sceneLibrary.js    [2]  bibliothèque de cartes (packs externes, lot L2)
│   │   │   ├─ tokenLibrary.js    [1b] bibliothèque de pions
│   │   │   ├─ imageShare.js     [C-13] partage d'image : fichier local réduit au format TV, aperçu, fermeture
│   │   │   ├─ fogTools.js        [2]  pinceaux révéler/masquer, reset
│   │   │   ├─ wallEditor.js      [2]  éditeur minimal de murs
│   │   │   ├─ linkEditor.js      [3]  pose, association et suppression de liaisons
│   │   │   ├─ templateTools.js   [2]  gabarits de zone d'effet (choix forme/rayon, armement, effacement)
│   │   │   ├─ drawingTools.js   [G-8] palette « Dessin » : crayon, couleur, épaisseur, gomme, Tout effacer
│   │   │   └─ levelSelector.js   [3]  sélecteur d'étage MJ
│   │   └─ player/
│   │       ├─ bootstrap.js       [1a] montage de la vue joueurs
│   │       ├─ gameHelp.js        [Tablette] guide et exercice fictif, hors du store de la partie
│   │       ├─ imageShareOverlay.js [C-13] image partagée en plein écran, croix qui la ferme pour tous
│   │       ├─ levelSelector.js   [3]  sélecteur d'étage joueurs
│   │       ├─ turnStrip.js       [Frise initiative] bandeau d'initiative en haut de la tablette :
│   │       │                          lecture seule, `pointer-events: none`, seule interface permanente
│   │       │                          de la vue joueurs (amendement du 06/12/2026) ; portraits via le
│   │       │                          code de rendu des pions (`displayImageUrl`, `CAMP_FILL`, `campInitials`)
│   │       └─ selectionStrip.js [C-9] bande de sélection, bord droit, tant qu'un pion est
│   │                                  sélectionné : encart du pion, monter / descendre, badges
│   │                                  d'état et leur nom ; consultation en lecture seule d'un
│   │                                  pion vu (21/11/2026) — 5e dérogation de CONVENTIONS.md §8 n°2
│   │
│   └─ app/
│       ├─ movePlanning.js        [Retour session] contrôleur commun et aperçus éphémères
│       ├─ mjLink.js              [Liaison] messages de l'outil MJ Warhammer → opérations sur la
│       │                          campagne (docs/CONTRAT-LIAISON-OUTIL-MJ.md)
│       ├─ turnOrder.js           [Frise initiative] fonctions pures de la frise d'initiative
│       │                          (cadrage 06/12/2026) : lecture de `mj.turn { order?, round? }`,
│       │                          filtrage côté MJ (`hidden`, non posé, vision courante sur le masque
│       │                          de l'étage PROPRE du pion — amendement UX-15, aucun test d'« étage
│       │                          affiché »), frise affichable côté tablette (étage affiché), validation
│       │                          et payload du `turn.select` étendu (D3a)
│       ├─ runtimeConfig.js       [1a] résolution de la configuration Firebase Web publique
│       ├─ session.js             [1a] authentification et connexion d'une page
│       ├─ stackView.js           [C] pile d'étages empilés commune aux deux vues : couches de toit et de
│       │                          découpe, lumière et brouillard par étage, occlusion (22/12/2026)
│       ├─ networkEvents.js       [1a] application idempotente des NetEvent au store
│       ├─ gm.js                  [1a] point d'entrée vue MJ
│       ├─ player.js              [1a] point d'entrée vue joueurs (+ verrous mobiles, bouton plein écran)
│       ├─ demo.js                [Démo] point d'entrée de demo.html : combat libre et catalogue d'effets
│       ├─ diag.js                [1a] point d'entrée de diag.html (mesures matérielles)
│       ├─ endurance.js           [R2] protocole passif : décodage post-inactivité et journal
│       │                              manuel cast/endurance, sans sondage ni minuterie
│       ├─ sondeLatence.js       [—]  sonde de latence à charger DEPUIS LA CONSOLE de la vue
│                                     MJ : `import('./js/app/sondeLatence.js')`. Aucun module
│                                     ne l'importe, elle ne coûte rien tant qu'on ne la
│                                     réclame pas. Mode d'emploi : `docs/SONDE-LATENCE.md`,
│                                     dont un test vérifie qu'il ne diverge pas de ce fichier
│       └─ prepare.js             [L]  point d'entrée de prepare.html. Ne parle qu'à l'API
│                                      locale : il ne décode ni ne rééchantillonne aucune
│                                      image, le pipeline n'ayant qu'une implantation, en Node
│
├─ scripts/
│   ├─ import-uvtt.mjs            [1a] CLI Node : .uvtt → maps/ + document de scène
│   ├─ prepare-maps.mjs           [2]  CLI Node : scanne maps/*.uvtt, génère catalog.json
│   ├─ prepare-pack.mjs           [L4, J] CLI Node : prépare un pack HORS DÉPÔT depuis son manifeste
│   │                                      (images plates à échelle déclarée OU scènes .uvtt multi-étages,
│   │                                      variantes ZIP/WebM, découpes alpha, chemins opaques stables, catalogue clair)
│   ├─ prepare-pions.mjs          [I-7] CLI Node : pack de pions HORS DÉPÔT depuis le dossier de
│                                      travail maps/tokens/ (chemins opaques, vignettes) ; --envoyer
│                                      lance rclone, refusé s'il manque une image demandée (CA23)
│   ├─ publication-packs.mjs      [I-8] choisir les cartes en ligne : état d'un pack (préparé sur le
│                                      poste, présent dans le bucket), plan d'envoi et de retrait,
│                                      catalogue publié réduit aux cartes en ligne, application par
│                                      rclone (retrait refusé sans confirmation). Importé par
│                                      prepare-server.mjs
│   ├─ resample.mjs               [1a] rééchantillonnage d'image (Node)
│   ├─ extract-poster.mjs         [W]  première image d'un fond animé, encodée en WebP par la
│                                      chaîne de resample.mjs ; importé par prepare-maps
│   ├─ videoProbe.mjs             [W]  dimensions d'un fond animé sans décodage, pour prévenir
│                                      au-delà du décodeur matériel ; importé par prepare-maps
│   ├─ install-status-icons.mjs   [2]  installe les 14 icônes d'états depuis game-icons.net ;
│                                      sa table fait autorité sur le vocabulaire de token.markers
│   ├─ make-fixture.mjs           [1a] génère les fixtures de test
│   ├─ stamp-version.mjs          [1a] écrit js/core/version.js
│   ├─ serve.mjs                  [1a] serveur statique sans dépendance (tests + dev local, montage
│   │                                      lecture seule optionnel `--mount /prefixe=dossier`).
│   │                                      N'écrit JAMAIS : c'est le serveur des tests Playwright,
│   │                                      lui ajouter une surface d'écriture l'ajouterait aux tests
│   ├─ prepare-server.mjs         [L]  serveur LOCAL de l'outil de cartes (127.0.0.1 seul) :
│                                      sert prepare.html et expose l'API qui appelle
│                                      prepareMap(). Distinct de serve.mjs à dessein
│   ├─ check-deps.mjs             [1a] vérifie la cohérence import map/devDependencies à chaque
│   │                                  porte, et la disponibilité CDN/versions lors du contrôle
│   │                                  hebdomadaire séparé
│   ├─ index-symboles.mjs         [Index] index des symboles calculé à chaque appel (choix du mainteneur,
│   │                                  21/12/2026) : définition fichier:ligne et utilisateurs de chaque
│   │                                  fonction, classe ou export, pour qu'un agent trouve le code sans
│   │                                  parcourir les fichiers. Même script que tools/index-symboles.mjs de
│   │                                  l'outil MJ ; ne lit jamais maps/, n'écrit rien sans chemin explicite
│   └─ build-site.mjs             [R1] paquet GitHub Pages déterministe dans `_site`, par
│                                      liste blanche ; ne bundle ni ne transforme le runtime
│
├─ worker/
│   └─ cartes.mjs                 [L3] Worker Cloudflare devant le bucket R2 des packs
│                                      (QUESTIONS I-6) : jeton Firebase vérifié par WebCrypto,
│                                      liste blanche d'uid hors dépôt, Range, CORS, cache sans
│                                      jeton. Hors du site publié ; étapes de déploiement en tête
├─ fixtures/                      [1a] cf. docs/FIXTURES.md — dont scenes/, exports/,
│                                      videos/ [C-12] : copies figées dont les tests vivent
├─ maps/                          [1a] images traitées, commitées. ⛔ Le POOL du mainteneur :
│                                      aucun test ne le lit (FIXTURES.md §2bis)
│   ├─ catalog-sources.json       [L1] registre des packs de cartes : le dépôt et les packs
│                                      externes (QUESTIONS-EN-ATTENTE I) ; champ `pions` [I-7] : pack
│                                      de pions sur R2 (identifiant du hachage, dossier du bucket)
│   ├─ packs-locaux.json          [I-8] HORS DE GIT, sur le poste : chemins des manifestes de packs
│                                      que l'onglet « Publication » de l'outil de cartes propose
│   └─ tokens/catalog.json        [I-7] seul fichier versionné de maps/tokens/ : les images y sont
│                                      un dossier de travail hors de git, servies depuis R2
├─ assets/
│   ├─ icons/status/              [2]  les 23 icônes d'états, une par valeur de
│   │                                  `token.markers`. Le nom de fichier EST l'identifiant.
│   │                                  Provenance, licence et normalisation : SOURCES.md du
│   │                                  dossier. Contenu clos — cf. CdC §12 Q7
│   ├─ fx/                        [L4] sept WebP des effets (gerbe, flaque, feu, flammes ×2, magie,
│   │                                  poison), générés avec Magnific, variantes choisies par le MJ. Provenance :
│   │                                  SOURCES.md du dossier. Contenu clos
│   ├─ medaillons/                [P2] huit cerclages fins WebP 256 px (bronze, étain à laurier,
│   │                                  fer à pointes, plus cinq cerclages `pj-<nom>` : elysia,
│   │                                  hellaya, wren, caelel, bhelgi, choisis par la `color` du
│   │                                  PJ) des pions liés, générés avec Magnific (E1, 06/11). Provenance : SOURCES.md du dossier. Contenu clos
│   ├─ demo/                      [Démo] images de demo.html : portraits WebP 320 px des cinq héros et des
│   │                                  monstres, et la salle. Copies réduites : la page ne dépend ni
│   │                                  de R2 ni de la bibliothèque de pions
│   └─ icons/mounted.svg        [C-9] tête de cheval du pion monté — game-icons.net
│                                      `delapouite/horse-head`, CC BY 3.0, crédit dans
│                                      attributions.html. Mêmes normalisations que les icônes
│                                      d'états, mais HORS de status/ : elle n'est pas un
│                                      marqueur, et ce dossier-là est clos
├─ tests/                         [1a] deux familles, deux exécuteurs :
│   ├─ movePlanning.spec.mjs      [Retour session] préparation visible, vision inchangée avant validation, annulation et invalidation
│   ├─ movePlan.test.mjs          [Retour session] étapes, coûts cumulatifs et revalidation
│   ├─ movePlanning.test.mjs      [Retour session] contrôleur, ordre présence/aperçus et validation unique
│   ├─ tourDeJeu.test.mjs         [Tour de jeu] état de tour, budget retranché, bridage manipulation, réducteurs turn.*, boutons de porte et liaison
│   ├─ tourDeJeu.spec.mjs         [Tour de jeu] scénarios e2e portes par bouton, liaisons par bouton, mouvement interrompu, annulation du tour et brouillard cumulatif
│   ├─ turnOrder.test.mjs         [Frise initiative] fonctions pures (filtrage MJ, affichage tablette), validation du réducteur `turn.select` étendu, intégration mjLink
│   ├─ friseInitiative.spec.mjs   [Frise initiative] e2e MJ + tablette : bandeau, légende et cartouches dans l'ordre, « ? » pour un masqué, hors vision (vrai prédicat de `gm.js`) ou sur un autre étage que celui affiché par la tablette ; sans `order`, pas de bandeau
│   ├─ pointImpact.spec.mjs       [Liaison v3] point d'impact d'un sort de zone (contrat de liaison §10.1, amendement n° 10) : bandeau, aperçu, map.impact, abandons
│   ├─ memoireCases.test.mjs      [Liaison v3] mémoire des cases (contrat de liaison §7, amendement n° 11) : retrait, repose, case prise, étage supprimé, borne, PJ, monture, enregistrement et schéma
│   ├─ memoireCases.spec.mjs      [Liaison v3] mémoire des cases : fin de rencontre puis annulation, avec et sans rechargement de la page MJ, tablette cohérente
│   ├─ contratLiaison.test.mjs    [Liaison v3] tests de contrat avec l'outil MJ (02/12/2026) : le récepteur traite chaque message exemple de l'outil MJ, avec l'effet attendu, et tout ce qu'émet la carte passe la validation de forme
│   ├─ contratLiaisonExemples.mjs [Liaison v3] ⚙ COPIE des messages exemples du contrat de liaison et de leur validation de
│   │                                  forme (tests/fixtures/liaison-carte-exemples.mjs de l'outil MJ, source unique). Ne pas
│   │                                  modifier ici : tools/recopier-donnees-communes.mjs de l'outil MJ
│   ├─ workerCartes.test.mjs      [L3] Worker des packs hors réseau : paire RSA de test, faux bucket
│   ├─ accesPacks.test.mjs        [L3] jeton au chargement, filtre d'origine, un seul nouvel essai
│   ├─ accesPacks.spec.mjs        [L3] e2e : jeton sur les requêtes du pack, URL nue dans le store
│   ├─ preparePack.test.mjs       [L4, J] préparation de pack : refus sans échelle, chemins opaques, scène relative, .uvtt multi-étages et variantes
│   ├─ levelVariants.test.mjs     [J] variantes visuelles à la volée : schéma, store, Firestore v3, réducteur `level.variant`, rendu sans flash noir et repli sur erreur
│   ├─ levelVariants.spec.mjs     [J] e2e MJ + tablette : bascule rapide fixe ↔ WebM, média en échec, tablette rejoignant après bascule, zéro UI joueurs et non-débordement MJ
│   ├─ stackedLevels.test.mjs     [J-2] étages empilés : schéma (`stackOverLevelId`/`cutoutImageUrl`), résolution de pile, store D6-B, Firestore v3, masque alpha et découpe du fog
│   ├─ stackedLevels.spec.mjs     [J-2] e2e MJ + tablette : recette décisive fog empilé + D7-A, interaction directe D6-B sur étage inférieur visible, occultation sous étage supérieur, variantes empilées et repli 404
│   ├─ pionsR2.test.mjs           [I-7] pions sur R2 : chemin opaque, jeton au chargement, repli sans jeton, registre
│   ├─ preparePions.test.mjs      [I-7] pack de pions : chemins opaques de la carte, vignettes, passes incrémentales
│   ├─ publicationPacks.test.mjs  [I-8] cartes en ligne : plan, ordre envoi → catalogue → retrait, retrait sans confirmation refusé
│   ├─ preparePublication.spec.mjs [I-8] onglet « Publication » de l'outil : cases, jauge, confirmation du retrait
│   ├─ arcane.test.mjs            [Arcane] rendu joueurs : rien de caché révélé, repos sans image, rythme, enchaînements, reprise sans effet
│   ├─ demo.spec.mjs              [Démo] e2e téléphone : aucun appel hors du site, chaque effet se joue et revient au repos, combat au doigt
│   ├─ drawings.test.mjs         [G-8] dessin du MJ : simplification, schéma, store, drawing.*, aller-retour Firestore, gomme
│   ├─ drawings.spec.mjs         [G-8] e2e MJ + tablette : publié au relâcher, caché par le fog, gomme, Tout effacer, F5
│   ├─ marqueursOmbre.test.mjs    [O0] sept marqueurs de L'Ombre du Seigneur Démon (afflictions du livre de base p. 41-42) : ids, libellés, catégories, icônes et exemples du contrat §5
│   ├─ indexSymboles.test.mjs     [Index] index des symboles sur un dépôt factice : définitions, imports multilignes, alias, export * suivi, espace de noms, maps/ ignoré
│   ├─ versionBadge.test.mjs      [Mise à jour] lecture du build publié sans cache et comparaison au build local
│   ├─ versionBadge.spec.mjs      [Mise à jour] bouton du pied du panneau MJ : aucune, disponible puis rechargement réel, hors connexion
│                                      *.test.mjs → node:test (logique pure)
│                                      *.spec.mjs → Playwright (navigateur, vrai Canvas)
│                                      mountStage.mjs, mountTransport.mjs → sondes chargées
│                                      dans la page, typées comme le reste du dépôt
└─ docs/
    ├─ images/                    captures d'écran du README (vue joueurs, vue MJ), jamais
    │                              publiées sur le site
    ├─ CAHIER-DES-CHARGES.md      spécification fonctionnelle (source de vérité du « quoi »)
    ├─ archive/                   documents terminés (chantiers, tranches, briefs, plans, passations) :
    │                              ils gardent le « pourquoi », ne décrivent plus l'état actuel
    ├─ CONTRAT-LIAISON-OUTIL-MJ.md contrat de liaison avec l'outil MJ Warhammer (copie identique
    │                              dans ce dépôt-là) ; sa validation vaut les amendements de son §11
    ├─ STACK.md                   versions & idiomes
    ├─ CONVENTIONS.md             conventions & interdictions
    ├─ ARCHITECTURE.md            ce document
    ├─ FIXTURES.md                jeux de données de test
    ├─ MAPS-UVTT.md               mode d'emploi simple pour préparer et publier les cartes
    ├─ PLAN-STABILISATION-CANVAS.md plan détaillé de remise à plat Canvas, persistance
    │                              et synchronisation
    ├─ PLAN-LOT2.md               [2] découpage du lot 2 en tranches, décisions arrêtées
    │                              (portes à trois états, autorité vision/fog) et amendements
    │                              du CdC à faire
    ├─ PLAN-CORRECTIFS-AUDIT-2209.md plan de reprise hiérarchisé des correctifs issus de
    │                              l'audit du 22/09/2026, coché au fil des commits
    ├─ AUDIT-FONCTIONNEL-2026-11-08.md audit fonctionnel du 08/11/2026 : 15 constats (A1 à
    │                              A15) reproduits par des tests, et l'ordre de traitement
    ├─ FEUILLE-DE-ROUTE-COMPLEMENTAIRE.md
    │                              travaux transverses issus de l'audit du 07/08/2026 :
    │                              fiabilité, exploitation, performance et préparation 1.0
    ├─ PROTOCOLE-ENDURANCE.md     [R2] procédure reproductible tablette : décodage froid,
    │                                  essai cast 45 min et session 4 h
    ├─ RAPPORT-ENDURANCE.md       [R2] relevé manuel remplissable des observations physiques
    ├─ CHANTIER-L-OUTIL-CARTES.md [L] outil local de préparation : la règle « une seule
    │                              implantation du pipeline », et pourquoi on compare avec des
    │                              réglages mais publie avec les constantes
    ├─ TRANCHE-L09-MARQUEURS.md   [2] brief de la 9e tranche : marqueurs d'état. Trois paliers
    │                              d'affichage sur le diamètre du pion à l'écran — jamais sur le
    │                              zoom. Contient la mesure qui montre les garde-fous de badge
    │                              actuels écrits dans le mauvais espace
    ├─ TRANCHE-L02-SWEEP-VISIBILITE.md [2] brief de la 2e tranche : polygone de visibilité,
    │                              et la mesure du critère 13. Le tri par portée n'est pas une
    │                              optimisation, c'est ce qui rend la tranche faisable
    ├─ AUDIT-UX-MJ.md             audit d'ergonomie du panneau MJ du 16/08/2026, dépouillé et
    │                              tranché le jour même : plan de travail des passes
    │                              d'ergonomie, et surtout le POURQUOI de chaque décision, y
    │                              compris des options écartées. L'avancement, lui, se coche
    │                              dans ETAT.md
    ├─ CADRAGE-SYNCHRO-CONFORT-AIDE-JOUEURS-2026-11-21.md cadrage des suites tablette :
    │                              synchronisation, confort de jeu et aide visuelle
    ├─ PASSATION-AUDIT-H-2026-11-27.md passation du chantier de l'audit externe du 26/11/2026
    │                              (H-1 à H-15) ; le registre fait foi dans QUESTIONS-EN-ATTENTE.md
    ├─ RECETTE-TABLE-2026-11-27.md recette à faire sur le vrai matériel de ce qui est en
    │                              ligne au 27/11/2026
    ├─ Fiche-Interface-MJ-2026-11-27.pdf fiche imprimable du panneau MJ : piloter la carte
    │                              en séance
    ├─ CADRAGE-G7-G8-2026-12-04.md cadrage des zones attachées à un pion (G-7) et du dessin
    │                              à main levée du MJ (G-8) ; au backlog, rien de codé
    ├─ RECENSEMENT-ZONES-G7-2026-12-04.md les 40 cas de zones attachées tirés des livres,
    │                              livre, page et citation
    ├─ PASSATION-G7-2026-12-07.md passation de G-7 : lot 1 fait (branche), lot 2 (ténèbres)
    │                              à faire, publication des deux lots ensemble
    ├─ CADRAGE-VARIANTES-ET-CZEPEKU-2026-12-15.md cadrage arbitré (D1 à D7) des variantes à la volée,
    │                              du multi-étages empilé et du pack Czepeku Fantasy
    └─ ETAT.md                    avancement, reprise, corrections du plan
```

> `firebase-config.js` a été **ajouté après la première mise en service de Firebase**. La
> configuration devait auparavant être collée dans `diag.html` sur chaque appareil **et**
> chaque origine, `localStorage` étant cloisonné par les deux — et l'oubli était silencieux,
> « Mode local » laissant l'application fonctionner sans synchronisation. Ces cinq champs sont
> publics par nature : la protection d'un projet Firebase vient de ses règles de sécurité, pas
> de la confidentialité de sa configuration Web. Le fichier n'est **pas** un module, pour être
> exécuté avant les modules différés ; il est donc hors de la table du §2, qui ne régit que
> `js/`. Il ne s'applique pas sous `navigator.webdriver` : sans cette garde, les tests e2e qui
> n'injectent pas de transport attendraient une connexion Google au lieu de rester en mode
> local (`app/session.js:196-201`).

> `index.html` et `gm.html` ont été **redistribués au chantier J**. `index.html` était la vue
> MJ : il fallait donc connaître deux URL distinctes et retenir laquelle ouvrir. La racine
> devient une page d'accueil qui aiguille vers l'un des deux rôles et porte la saisie de la
> session, et la vue MJ prend `gm.html`. Le rôle de chaque page reste unique — la séparation
> qui vaut déjà pour `player.html` et `diag.html`. Conséquence sur `check-deps.mjs` : la page
> de référence de l'import map devient `gm.html`, et une page de la racine ne chargeant aucun
> module est exemptée de la comparaison, n'ayant aucune version dont dériver.

> `import/tokenCatalog.js` a été **ajouté au chantier I**. Le premier brief logeait le
> chargement et la validation du catalogue de pions dans `ui/gm/tokenLibrary.js`, au motif
> que ce document est fermé. C'était privilégier la lettre du manifeste sur sa raison
> d'être : une validation qui touche le DOM n'est testable qu'au navigateur, et surtout
> elle est **inutilisable depuis Node**. Or les couches pures sont déjà le substrat partagé
> entre le navigateur et les CLI — `import/uvtt.js` est importé par `scripts/import-uvtt.mjs`
> **et** `scripts/prepare-maps.mjs`, aux côtés de `core/schema.js` et `core/constants.js`.
> Enfermer la validation dans `ui/*` interdisait donc une vérification CI du catalogue
> commité et tout futur `prepare-tokens.mjs`. Aucune règle du §2 n'est touchée : `import/*`
> n'importe que `core/*`, et `ui/*` peut déjà importer `import/*`.

---

## 2. Règles d'importation

C'est **le mécanisme d'application** des abstractions. Chaque règle est vérifiable
mécaniquement (§4).

| Module | Peut importer | Ne doit JAMAIS importer |
|---|---|---|
| `core/*` | rien (sauf `core/*`) | tout le reste |
| `grid/*` | `core/*`, `movement/*` | `render/*`, `state/*`, `transport/*`, `ui/*` |
| `transport/*` | `core/*` | `render/*`, `grid/*`, `ui/*` |
| `state/*` | `core/*`, `grid/*`, `import/*`, `movement/*` | `render/*`, `ui/*`, `transport/*` |
| `import/*` | `core/*`, `grid/*` | `render/*`, `ui/*`, `transport/*`, `state/*` |
| `movement/*` | `core/*`, `grid/*` | tout le reste |
| `vision/*` | `core/*` | `grid/*`, `render/*`, `ui/*`, `state/*` |
| `render/*` | `core/*`, `grid/*`, `state/*`, `vision/*`, `input/*` | `transport/*`, `ui/*`, `import/*` |
| `input/*` | `core/*` | `render/*`, `state/*` |
| `ui/*` | tout sauf `transport/*` en direct | `firebase/*` |
| `app/*` | tout | — |

> **Amendement D-7 (23/09/2026)** : la table rattrape deux dépendances réelles, saines et sans
> effet sur les règles portantes. `render/* → vision/*, input/*` : le rendu dessine les polygones
> de vision et la poignée d'un gabarit à la taille de sa zone de tap. `grid/* → movement/*` :
> `cellsInRange`, dans le contrat de `GridAdapter`, délègue son Dijkstra à `movement/reachable.js`.
> Le test d'architecture n°6 vérifie désormais une liste d'autorisations complète.

> `state/* → import/*` a été **ajouté à T-13**. La table interdisait au consommateur désigné
> d'atteindre `computeBlockedEdges`, dont T-08 gèle pourtant la signature « pour que
> `cellsInRange` la consomme dès le départ » : contrat infaisable, donc défaut du plan.
> `import/*` est de la logique pure (aucune I/O, aucun DOM, par contrat de T-10), et au lot 2
> les arêtes bloquées deviendront un **état vivant** — une porte qui s'ouvre les change en
> cours de partie. Elles appartiennent donc au store, avec un cache par étage, et non à une
> couche d'import appelée une fois. Aucune des trois règles portantes n'est touchée.

> **Retour de session (04/10/2026).** `state/movePlan.js` réutilise `computeReachable` et
> `reconstructPath` pour que le coût des étapes et la zone restante viennent du même Dijkstra.
> Cette dépendance ne fait entrer ni rendu ni transport dans l'état.

**Trois règles portantes, à ne jamais assouplir :**

1. **`vision/*` n'importe pas `grid/*`.** La visibilité opère sur des segments et produit
   un polygone : elle ignore totalement la topologie de grille. C'est ce qui rend
   l'hexagone bon marché.
2. **Seul `transport/FirebaseTransport.js` importe `firebase/*`.** Le reste du code ne
   connaît que l'interface. C'est ce qui rend le mode LAN possible sans refactor.
3. **Seul `grid/*` fait de l'arithmétique `pxPerCell`, seul `render/camera.js` convertit
   vers l'écran.**

---

## 3. Interfaces — à écrire en premier, avant toute implémentation

Ces trois fichiers constituent le contrat. Ils sont créés et validés **avant** que quoi que
ce soit ne les implémente.

### `js/core/types.js`

Aucun code exécutable, uniquement des `@typedef`. Reprend le schéma du cahier des charges
§6 sans le réinterpréter.

```js
// @ts-check

/** Couple opaque, ENTIER. Carré : (colonne, ligne). Hexagone : axial (q, r). @typedef {{a:number,b:number}} Cell */
/** Unité de case, FRACTIONNAIRE. Géométrie UVTT. @typedef {{cellX:number,cellY:number}} CellPoint */
/** Pixels de l'image de fond. @typedef {{x:number,y:number}} MapPoint */
/** Pixels du canvas. @typedef {{screenX:number,screenY:number}} ScreenPoint */
/** @typedef {'square'|'hex'} GridType */

// Noms de propriétés distincts à dessein : le typage étant structurel, c'est la seule
// façon de rendre un mélange d'unités impossible à compiler. Cf. CONVENTIONS.md §1.

/**
 * @typedef {Object} Token
 * @property {string} id
 * @property {string} levelId
 * @property {Cell} cell          position — TOUJOURS entière
 * @property {number} sizeCells
 * @property {'pc'|'npc'} kind
 * @property {string} imageUrl     URL publiée OU image data: bornée (seul champ d'asset qui l'autorise)
 * @property {string} borderColor
 * @property {string} label
 * @property {boolean} hidden
 * @property {number} visionBright
 * @property {number} visionDim
 * @property {{range:number,intensity:number,color:string}|null} emitsLight
 * @property {number} speedCells
 * @property {boolean} playerMovable
 * @property {boolean} locked
 * @property {number} elevation
 * @property {string[]} markers
 */

/** @typedef {Object} Level  … cf. cahier des charges §6 */
/** @typedef {Object} Campaign … */
/** @typedef {{type:string,payload:object,at:number,by:'gm'|'players'}} NetEvent */
```

### `js/grid/GridAdapter.js`

Interface pure. Aucune implémentation dans ce fichier.

```js
// @ts-check
/** @typedef {import('../core/types.js').Cell} Cell */
/** @typedef {import('../core/types.js').MapPoint} MapPoint */

/**
 * Abstraction de topologie de grille. SEUL endroit du projet autorisé à connaître
 * `pxPerCell` et la géométrie des cases.
 *
 * @typedef {Object} GridAdapter
 *
 * @property {GridType} type
 *
 * @property {(p: MapPoint) => Cell|null} cellFromPoint
 *   Pixels carte → cellule. `null` hors carte. En hexagone : arrondi cubique.
 *
 * @property {(cell: Cell) => MapPoint} pointFromCell
 *   Cellule → CENTRE de la case, en pixels carte.
 *
 * @property {(cp: CellPoint) => MapPoint} mapFromCellPoint
 *   Unité de case fractionnaire → pixels carte. Applique `pxPerCell` ET l'offset issu de
 *   `map_origin`. Sert au rendu des murs, portails et lumières importés.
 *
 * @property {(p: MapPoint) => CellPoint} cellPointFromMap
 *   Réciproque. Sert à l'éditeur de murs du lot 2.
 *
 * @property {(cell: Cell) => Cell[]} neighbors
 *   Voisines adjacentes. 8 en carré (diagonales incluses), 6 en hexagone.
 *
 * @property {(a: Cell, b: Cell) => number} distance
 *   Distance en cases. Octile en carré, uniforme en hexagone.
 *
 * @property {(cell: Cell) => Array<[Cell, Cell]>} edgesOf
 *   Paires (cell, voisine) définissant les arêtes franchissables de la case.
 *
 * @property {(cell: Cell, sizeCells: number) => Cell[]} cellsOccupied
 *   Cases couvertes par un pion. Bloc n×n en carré. Convention hexagonale à trancher.
 *
 * @property {(from: Cell, budget: number, blockedEdges: Set<string>,
 *             terrainCost?: Map<string,number>) => Map<string, number>} cellsInRange
 *   Dijkstra pondéré. Clé = cellKey, valeur = coût cumulé. Interdit le corner-cutting en
 *   carré : une diagonale exige les deux arêtes orthogonales adjacentes libres.
 *
 * @property {(context: CanvasRenderingContext2D) => void} renderGrid
 *   Trace le quadrillage sur le contexte déjà transformé par la caméra.
 */
export {}
```

### `js/transport/Transport.js`

```js
// @ts-check
/** @typedef {import('../core/types.js').NetEvent} NetEvent */

/**
 * Abstraction de synchronisation. L'hébergement devient un choix d'exécution.
 *
 * @typedef {Object} Transport
 * @property {(sessionId: string, role: 'gm'|'players') => Promise<void>} connect
 * @property {(event: NetEvent) => void} publish
 * @property {(handler: (e: NetEvent) => void) => () => void} subscribe  retourne un désabonnement
 * @property {() => Promise<object>} snapshot   état complet — TOUJOURS avant les deltas
 * @property {() => void} disconnect
 */
export {}
```

Le partage des trajets préparés utilise le nœud temporaire RTDB
`session/{sessionId}/movePreviews/{clientId}`. `publishMovePreview` remplace l'aperçu courant,
`clearMovePreview(planId)` le retire sous condition et `subscribeMovePreviews` renvoie un
dictionnaire indexé par propriétaire. `onDisconnect` retire les entrées orphelines ; ce canal
n'entre ni dans les événements de campagne ni dans l'instantané Firestore.

> **Amendements de T-14.** Trois membres s'ajoutent à l'implémentation Firebase, hors du
> contrat minimal ci-dessus :
> - `saveSnapshot(campaignData)` — persistance du document de campagne. T-24 en dépend.
> - `onError(handler)` — abonnement aux échecs **asynchrones**. `publish` ne rend rien par
>   contrat (l'appelant n'attend pas le réseau, l'animation est déterministe côté client) ;
>   sans ce canal, une écriture refusée serait invisible et l'écran ne suivrait pas, sans le
>   moindre indice. En l'absence d'abonné, l'erreur est relancée hors pile pour rester visible.
> - `purgeEvents()` — geste de fin de séance pour la session courante : il se refuse si un autre
>   consommateur actif est encore protégé.
> - `inspectSessions(sessionIds)` et `purgeSessionEvents(sessionId, options)` — ménage borné des
>   anciennes sessions. Les identifiants sont obligatoirement explicites (20 au plus), la purge
>   est un *dry-run* par défaut et exige `{ confirm: true, dryRun: false }` après inspection.
>   Il n'y a volontairement pas de liste globale : les règles RTDB autorisent les descendants
>   `session/$sessionId`, pas la lecture de `/session`. Une énumération globale exige donc une
>   règle et un outil d'administration distincts ; l'interface Web ne feint pas de la fournir.
>
> **Rétention des événements.** `FirebaseTransport` garde son bail `joining` jusqu'à la lecture
> de l'instantané et des mutations RTDB entre son `eventCursor` et l'ouverture du canal. Le
> repère est capturé avec la campagne et écrit dans la même transaction Firestore. Les mutations
> rattrapées s'appliquent sans animation historique. Pings, effets et vision restent des signaux
> directs. Un ancien instantané sans repère reprend selon la borne historique d'ouverture.
> Le bail devient ensuite `active`, daté par `serverTimestamp()` et retiré par `onDisconnect`.
> Une purge automatique est bornée par le plus petit curseur actif et par le dernier repère
> Firestore confirmé. Le temps serveur ne sert qu'à écarter les traces périmées.
> La purge manuelle garde aussi les mutations non sauvegardées lorsque le repère existe.
> Une `presence` active sans curseur homologue — notamment une ancienne version cliente — bloque
> intégralement le ménage. Cela privilégie une file qui reste trop longue à une suppression
> douteuse.
>
> **Incidents.** Le poste MJ peut consulter la dernière erreur de chaque canal avec le poste,
> l’opération et l’heure. La tablette conserve ses incidents localement puis les transmet par
> `session/{sessionId}/tabletDiagnostics` au retour de RTDB. Une confirmation de connexion ne
> clôt pas un incident d’écriture Firestore.
> Plusieurs postes MJ peuvent être connectés durant les essais sur PC et Mac. La table utilise
> une seule tablette physique à la fois, d’où le nœud de diagnostic de la tablette par session.
>
> **L'authentification n'est PAS dans l'interface**, à dessein : elle est propre à Firebase
> (un transport LAN n'a pas de compte Google). `FirebaseTransport` expose `signInWithGoogle()`,
> `signInWithPassword()` et `currentUser()` ; c'est `app/*` qui décide *quand* demander une
> identité. `connect()` **lève** si aucune n'est établie — l'accès anonyme est fermé par les
> règles de sécurité. Cf. `ETAT.md` §7.

---

## 4. Tests de conformité architecturale

Ces tests ne vérifient pas des fonctionnalités, ils **empêchent l'architecture de se
dégrader**. Ils sont écrits au lot 1a et ne doivent jamais être désactivés. Ce sont des tests
`node:test` (`tests/architecture.test.mjs`) : ils lisent des fichiers, aucun navigateur.

`tests/architecture.test.mjs` :

1. **Application case ⇄ pixel confinée** — hors de `js/grid/`, aucun fichier ne convertit
   une case en position pixel ni l'inverse. Occurrences de `pxPerCell` attendues et
   autorisées :
   - sa *déclaration* de champ dans `js/core/types.js` et sa valeur par défaut dans
     `js/core/schema.js` ;
   - la **définition du repère** dans `js/import/imageCalibrate.js` et `js/import/uvtt.js` :
     calibrer, c'est diviser une distance en pixels par un nombre de cases, puis convertir
     `map_origin` (unités de case) en `offsetX`/`offsetY` (pixels). C'est le seul endroit où
     une quantité en cases devient légitimement une quantité en pixels, parce qu'elle
     *constitue* le repère que `GridAdapter` appliquera ensuite ;
   - l'**application** dans `js/grid/*` — positionner quoi que ce soit passe par là ;
   - la **mesure d'un pas** dans `js/import/gridPitch.js` et la **suggestion de calibrage** dans
     `js/ui/gm/importPanel.js` : même famille que la définition du repère — ils divisent une
     taille en pixels par une densité, et ne convertissent aucune position (D-7, 23/09/2026).

   Le test cible l'application à des positions, pas la mention du nom. Ne jamais renommer le
   champ pour faire passer le test.

   > Formulation corrigée après coup : la version initiale n'autorisait que deux exceptions,
   > ce qui rendait le test infaisable sur les livrables de T-10 et T-12 — tous deux au
   > contrat. Défaut du plan, cf. `ETAT.md` §4.
2. **Firebase confiné** — aucun `import … 'firebase/…'` hors de
   `js/transport/FirebaseTransport.js`.
3. **Pas de coordonnées nommées** — aucune occurrence de `.col`, `.row`, `.q`, `.r` sur un
   objet cellule dans tout `js/`.
4. **`vision/` indépendant de la grille** — aucun import de `grid/` dans `js/vision/`.
5. **Manifeste respecté** — tout fichier de `js/` figure dans ce document.
6. **Règles d'importation** — le tableau §2 est vérifié fichier par fichier.
7. **Versions centralisées** — aucun numéro de version ni URL de CDN dans un `.js`.
8. **`js/core/types.js` sans code exécutable** — aucune `class`, aucune `function`, aucun
   `export` autre que `export {}`. Ajouté après coup : rien ne surveillait mécaniquement
   cette règle, et elle a déjà sauté lors d'une ancienne tentative de moteur tiers.
   Un faux exporté depuis le fichier de types est doublement nuisible — il rend la
   vérification verte et le typage aveugle.

Un échec de l'un de ces tests **bloque la tâche**, même si la fonctionnalité marche.

---

## 5. Ordre des couches de rendu

Du fond vers la surface. Ordre figé : il détermine la lisibilité à table.

⚠ **Les deux vues n'ont pas la même pile**, et c'est voulu.

| # | Vue MJ (`js/app/gm.js`) | Vue joueurs (`js/app/player.js`) |
|---|---|---|
| 1 | `background` image de fond (ou vidéo) | `background` |
| 2 | `grid` quadrillage | `grid` |
| 3 | **`light` champ lumineux** ← n'éclaire QUE le décor | **`light`** |
| 3b | `drawings` traits du MJ (G-8) ← **sous le fog** | `drawings` |
| 4 | `walls` murs de l'étage | — ⛔ **jamais côté joueurs** |
| 5 | `portals` état des trois états de porte | `portals` |
| 6 | `links` marqueurs de liaisons | `links` |
| 7 | `moveZone` cases atteignables — non interactif | `moveZone` |
| 8 | `templates` gabarits de zone d'effet | `templates` |
| 9 | `tokens` pions + badges | `tokens` |
| 9b | `fx` effets de blessure et de mort — éphémères, **sous le fog** | `fx` |
| 10 | `fog` masque de fog ← **au-dessus des pions** | `fog` |
| 11 | — | `feedback` ⚠ **au-dessus du fog**, voir ci-dessous |
| 12 | `lightMarkers` marqueurs des lampes — ⛔ MJ seul | — ⛔ **jamais côté joueurs** |
| 13 | `measure` mesure de distance — MJ local | — |
| 14 | `pings` marqueur « regarde ici », transitoire | `pings` |
| 15 | (DOM) overlays : révélation d'image, sélecteur d'étage | (DOM) |

⚠ **`feedback` n'est pas un fichier de couche** et n'a donc rien à faire au §1 : c'est un **créneau**
du rendu joueurs qui rappelle deux méthodes secondaires de couches déjà montées —
`moveZoneLayer.renderDestinationFeedback` et `linksLayer.renderPrompt`. Il est **au-dessus du fog
délibérément** : l'invite de franchissement s'écrit dans la case du *voisin*, que rien ne garantit
explorée.

> ⚠ **Cette section n'énumérait que 7 rangs jusqu'au 26/08/2026**, en une seule liste pour les deux
> vues : `walls`, `portals`, `links`, `measure`, `pings` et `feedback` manquaient, alors que les cinq
> premiers sont au manifeste §1 depuis les lots 2 à 4. L'ordre relatif de ce qui y figurait était
> juste — c'était une **omission**, pas une erreur d'ordre. Rétabli en lisant les deux piles
> réellement montées, `gm.js` et `player.js`.

⛔ **La source de vérité de cet ordre est `CANVAS_LAYER_ORDER` dans `js/render/stage.js`**, pas le
point d'appel : `renderLayerStack` parcourt cette liste et **jamais** les clés qu'on lui passe. Une
couche branchée dans `gm.js` mais absente de la liste n'est jamais appelée, **en silence** — payé le
26/08/2026 avec `light`, que ni le typage ni la porte n'ont vu. Le test d'architecture n°9 le garde
désormais.

`fogLayer` **au-dessus** de `tokens` : c'est ce qui garantit mécaniquement l'interdiction
n°3 des conventions — un pion en zone non visible est masqué par le fog, pas par une
condition d'affichage qu'on peut oublier.

`light` **sous tout ce qui doit rester lisible** — décision du mainteneur du 26/08/2026. Le champ
lumineux se pose juste au-dessus du décor (fond + quadrillage) et **sous** les murs, les portes, les
liaisons, les gabarits et les pions. La raison est la même pour tous : leur lisibilité à trois écrans
a été validée en séance, et les teinter la remettrait en jeu — les quatorze marqueurs d'état et les
badges d'élévation ont coûté une campagne de jugement à eux seuls (chantier Q). ⚠ Le quadrillage,
lui, **est** éclairé : une pièce noire n'a pas à montrer une grille en pleine lumière.

---

## 6. Vue joueurs — contraintes de montage

`player.html` est autonome et paramétrable par l'URL :

```
player.html?session=<id>
```

Caméra locale libre, toujours : aucun suivi de caméra (D-6, 23/09/2026).

CSS obligatoire dans `player.css` :

```css
html, body { overscroll-behavior: none; overflow: hidden; margin: 0; }
canvas     { touch-action: none; display: block; }
*          { user-select: none; -webkit-user-select: none; }
```

Et au montage : `screen.orientation.lock('landscape')` (échec toléré), Wake Lock si le
contexte est sécurisé, plein écran ou PWA `display: fullscreen`.
