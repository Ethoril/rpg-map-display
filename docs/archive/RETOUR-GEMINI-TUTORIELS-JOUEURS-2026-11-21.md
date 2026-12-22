# Corrections des tutoriels de la vue joueurs

Reprends ton implémentation des 12 fiches sur la base `2dfa6f3` et corrige les quatre écarts ci-dessous avant le push. Le [brief initial](BRIEF-GEMINI-TUTORIELS-JOUEURS-2026-11-21.md) reste la référence pour les gestes et l’apparence. Conserve le bouton **?** visible en séance et la distinction entre Marche en aplat vert et Course en hachures jaunes.

## 1. Gabarit — valider un vrai pivot

Après avoir placé le cercle, déplace le cône par sa pointe vers le haut du plateau. On peut ainsi l’aligner avec le repère et obtenir « Bravo » alors que son angle reste à 85°. Valide l’étape quand un glisser depuis le **corps du cône** l’oriente vers le repère, avec la pointe fixe pendant le geste. Ajoute un test tactile qui reproduit la translation à 85° et vérifie que l’exercice attend encore le pivot. [Validation actuelle](../../js/ui/player/gameHelp.js#L3044)

## 2. Rejoindre la table — montrer où toucher

À l’étape **Rejoindre**, le formulaire est masqué au moment où la légende demande de toucher **Rejoindre la Table**. Montre le bouton avec le contact du doigt, puis la carte qui s’affiche. Vérifie les deux états en lecture automatique et en avançant manuellement dans la fiche. L’exercice de saisie reste une simulation locale. [Démonstration actuelle](../../js/ui/player/gameHelp.js#L3264)

## 3. Ping — permettre de reprendre l’exercice

Dans l’exercice, touche **Tester un ping d’un autre étage**, puis le bouton d’aide clavier encore affiché. Ce dernier ne répond plus. Présente le ping hors étage de façon à pouvoir reprendre la phase en cours sans tout recommencer. Vérifie que le double tap ou la recherche du ping MJ fonctionne après le retour, selon l’étape interrompue. [Changement de phase](../../js/ui/player/gameHelp.js#L2237)

## 4. Plein écran — isoler le premier tap sur l’aide

Sur une page fraîche, le premier tap sur **?** appelle `requestFullscreen`. Cela se produit aussi au premier tap dans le guide s’il a été ouvert au clavier. Ce comportement préexiste sur `2dfa6f3`. Fais ignorer au gestionnaire du premier geste le bouton d’aide et les contacts dans le dialogue. Conserve l’activation au premier geste sur la carte et la commande réelle de plein écran. Le test actuel simule `requestFullscreen` sans compter les appels. Ajoute une vérification dès le chargement pour les deux chemins d’ouverture. [Gestionnaire réel](../../js/app/player.js#L209) · [Simulation actuelle](../../tests/browserTestTransport.mjs#L137)

## Remise à Codex

Relance `pnpm run typecheck`, les tests ciblés du guide, puis `pnpm run verify`. Remets les fichiers modifiés, les résultats et une capture de l’étape **Rejoindre** corrigée à Codex pour la contre-revue avant le push. Distingue les preuves sous Chromium de l’essai au doigt sur la tablette physique et de la lecture sur la TV.
