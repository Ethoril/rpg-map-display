# Suite tablette — synchronisation, confort de jeu et aide visuelle

Le [premier chantier tactile](archive/PLAN-UX-TABLETTE-2026-11-21.md) a déjà été transmis. Ce document cadre trois suites possibles. Les deux défauts de synchronisation ci-dessous ont été reproduits en local. La cause des encadrés rouges aperçus pendant la partie du 20 novembre reste inconnue. Les choix d’interface sont des propositions pour la prochaine instance.

**Configuration réelle de la table.** Plusieurs postes MJ peuvent être connectés simultanément, notamment pendant les essais sur PC et Mac. Une seule tablette physique utilise la vue joueurs à la fois. La diffusion sur la TV recopie l’écran de cette tablette.

## 1. Savoir ce qui s’est interrompu et retrouver un état cohérent

| Situation | Travail proposé | Essai décisif |
|---|---|---|
| Un encadré rouge apparaît puis disparaît pendant que la partie continue. Sur la tablette, un échec Firestore et un échec RTDB peuvent produire le même « Connexion impossible ». | Sur le poste MJ, garder la dernière alerte horodatée avec le poste qui l’a constatée, l’opération et son résultat. Distinguer la liaison entre onglets, les échanges avec la tablette et la sauvegarde Firestore. Si la tablette seule rencontre l’erreur, conserver le diagnostic sur cet appareil jusqu’à ce qu’il puisse être transmis. | Faire échouer séparément un envoi RTDB et une sauvegarde Firestore. Le MJ peut encore identifier l’incident après disparition du bandeau. « Sauvegarde rétablie » exige une sauvegarde réussie. |
| Après une interruption simulée de 21 s, la liaison redevient verte mais l’outil MJ classe un pion posé parmi ceux « À poser ». | Au retour d’une liaison interrompue, refaire une fois l’échange de l’état complet et des placements. | Suspendre puis reprendre les échanges en laissant les onglets ouverts. Un pion posé reste posé, un pion en réserve reste à poser et les effets de combat passés ne sont pas rejoués. |
| Une tablette rejoint après la publication d’un mouvement en RTDB et avant sa sauvegarde dans Firestore. Elle peut rester sur l’ancienne case. | Raccorder la lecture de la sauvegarde à la reprise des événements. Évaluer un repère durable identifiant le dernier événement intégré et vérifier que la purge conserve tout ce qui doit encore être repris. | Retarder la sauvegarde, déplacer un pion, connecter la tablette puis libérer l’écriture. Tablette, MJ et Firestore convergent sur la nouvelle case sans autre geste. Rejouer au réveil et vérifier qu’un mouvement déjà intégré ne s’anime pas deux fois. |

Points d’entrée dans Map Display : `js/ui/versionBadge.js`, `js/app/session.js`, `js/app/mjLink.js` et `js/transport/FirebaseTransport.js`. Côté outil MJ : `js/core/map-link-protocol.js`. La recette Firebase peut tourner sur les émulateurs avec une campagne fictive.

## 2. Faciliter trois décisions courantes en jeu

1. **« À combien de cases est cet adversaire ? »** Dans l’encart de consultation par appui maintenu, indiquer par exemple « À 4,5 cases d’Elysia ». Partir de la position réelle du PJ sélectionné, même si un trajet est préparé. Reprendre la mesure déjà utilisée par la liaison MJ entre les cases les plus proches des deux pions. Vérifier sur un grand pion et sur grille hexagonale. C’est le premier essai recommandé, car le joueur obtient la réponse avec un geste déjà prévu.
2. **« Où le MJ vient-il de pointer ? »** Si le ping est sur l’étage affiché mais hors du cadrage, montrer une flèche au bord de l’écran pendant sa durée. Garder le zoom et la caméra sous la main des joueurs. Vérifier qu’en faisant glisser la carte vers le point, la flèche cède la place au ping et que la TV permet d’en lire la direction.
3. **« J’ai raté ma dernière étape. »** Permettre de retirer la dernière étape du trajet préparé, puis recalculer la portée et actualiser l’aperçu partagé. Essayer d’abord un repère de retour sur l’avant-dernier point choisi. Le cas à départager au doigt est celui d’un aller-retour volontaire sur cette même case. Conserver le tap sur l’arrivée pour valider et le tap hors zone pour tout annuler.

## 3. Ouvrir un guide visuel depuis la carte

**Proposition.** Un petit bouton **?**, nommé « Aide de jeu », ouvre le guide sur demande. Essayer un pictogramme discret près du plein écran avec une cible tactile de 44 × 44 px. Vérifier sa place avec plusieurs onglets d’étage et une image partagée. Ce bouton permanent constitue une nouvelle exception à consigner dans les conventions si le MJ retient la proposition.

Le guide s’ouvre sur des entrées formulées comme des intentions de joueur. « Déplacer mon personnage » peut être choisi immédiatement. Le sommaire complet couvre aussi rejoindre la table et passer en plein écran, cadrer et zoomer, consulter un pion et ses états, faire un ping, ouvrir une porte, changer d’étage, monter ou descendre de cheval, manipuler un gabarit et fermer une image partagée. Chaque fiche présente le geste **et son résultat à l’écran**, avec une courte légende et une démonstration que l’on peut rejouer. Des images par étapes permettent aussi de suivre la démonstration à son rythme.

**Première fiche à essayer sur la TV**

| Image | Ce que voit le joueur | Légende |
|---|---|---|
| 1 | Un doigt touche le portrait sur la carte. Les cases accessibles apparaissent. | « Touche ton personnage. » |
| 2 | Le doigt touche une case. Le chemin se dessine et le pion reste au départ. | « Choisis ton arrivée. » |
| 3 | Le doigt retouche cette case, sur laquelle figure l’invite habituelle. Le pion parcourt le trajet. | « Retouche ici pour déplacer. » |

**« À toi d’essayer »** propose de refaire le geste sur une petite carte fictive. L’exercice reste local. Un bouton **« Revenir à la partie »** est accessible à chaque étape. Pendant la consultation, la vraie partie continue de recevoir les actions du MJ. À la fermeture, les joueurs retrouvent leur cadrage et, si elle est toujours valide, leur préparation. L’aide apparaît aussi sur la TV quand la tablette diffuse son écran.

**Ordre proposé.** Tester la première fiche avec un joueur qui découvre l’app : peut-il préparer, puis valider un déplacement de lui-même après la démonstration ? Compléter ensuite les fiches à partir des gestes effectivement livrés, y compris ceux du premier chantier une fois vérifiés.
