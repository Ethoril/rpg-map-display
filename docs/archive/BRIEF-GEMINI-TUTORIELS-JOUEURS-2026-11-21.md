# Brief pour Gemini sur les tutoriels de la vue joueurs

Étends l’**Aide de jeu** de RPG Map Display avec les fiches ci-dessous. Le MJ a validé la première fiche, **Déplacer mon personnage**. Elle fixe le modèle pédagogique et visuel. Le bouton permanent **?**, nommé **Aide de jeu**, reste à côté du plein écran. Le guide doit permettre à quelqu’un qui découvre l’application de reconnaître un geste sur la TV, puis de le refaire au doigt sur la tablette.

Le point de référence est `2dfa6f3`, publié en `0.1.0+526`. Vérifie le `HEAD` de ta copie avant de commencer et conserve les changements déjà présents. Travaille sur l’extension du guide dans Map Display. Remets l’implémentation et les preuves de recette à Codex pour la contre-revue avant publication.

## Usage à la table

Une seule tablette physique porte la vue joueurs. La TV peut recopier son écran. Plusieurs postes MJ peuvent être connectés simultanément, notamment pendant les essais sur PC et Mac. Les cadrages des postes sont indépendants. Dans les exemples, **la tablette** désigne l’écran que l’on touche, **la table** désigne les personnes qui jouent et **le MJ** désigne la personne qui pilote la partie. La TV sert à regarder.

Emploie le tutoiement dans les légendes. Chaque étape nomme un geste réalisable et rend son résultat observable. Le joueur doit pouvoir revenir à la partie depuis n’importe quelle étape, même en cours de démonstration ou d’exercice. Donne les prérequis là où ils changent le geste, par exemple le PJ désélectionné pour lancer un ping ou le cavalier à pied pour franchir l’escalier.

## Sommaire et parcours

À l’ouverture du **?**, affiche les fiches par intention. **Déplacer mon personnage** figure en tête et s’ouvre d’un tap. Une fois dans la fiche, conserve la composition du tutoriel validé. Le bouton **Toutes les fiches** ramène au sommaire. **Revenir à la partie** ferme le guide et rend le focus au **?**. La touche Échap conserve ce rôle. Le sommaire doit rester lisible en une ou deux colonnes selon la largeur, avec des intitulés entiers et sans carrousel horizontal.

| Groupe | Fiches dans l’ordre |
| --- | --- |
| Se déplacer | Déplacer mon personnage · Corriger mon trajet · Cadrer et zoomer · Voir ou rejoindre un étage |
| Lire la carte | Consulter un pion et ses états · Montrer un point ou retrouver un ping · Ouvrir ou fermer une porte |
| Interagir | Monter ou descendre de cheval · Orienter ou déplacer un gabarit · Fermer une image partagée |
| Accéder à la table | Rejoindre la table · Passer en plein écran |

Dans chaque fiche, affiche le titre, une scène à gauche et les étapes à droite en paysage. En largeur réduite, place la scène au-dessus des étapes. Les boutons d’étape fonctionnent à tout moment et affichent une image stable avec sa légende. **Rejouer la démonstration** repart de la première étape et s’arrête sur le résultat final. Une pression sur une étape, **À toi d’essayer**, un changement de fiche ou la fermeture interrompt immédiatement la lecture en cours. L’exercice part d’une scène initiale explicite. Après réussite, il reste possible de recommencer.

## Apparence et gestes

- Reprends le `<dialog>` et le traitement sombre de la fiche validée. La fenêtre plafonne actuellement à 940 px, avec marges de 16 px et coins à 14 px. Conserve le titre, l’en-tête de retour visible lors du défilement et la scène centrale. Utilise la répartition paysage d’environ 1,6 pour 1 et le passage en colonne unique autour de 640 px comme références du CSS existant.
- Garde la police système, les surfaces bleu ardoise (`#151e26`, `#242f39`) et le texte clair (`#f4eee2`). Réserve l’ambre (`#ffbf47`) au trajet, à l’étape active ou à l’action principale. Reprends le vert de la Marche, le **jaune hachuré** de la Course et le pointillé du trajet. Une légende ou une forme doit permettre de reconnaître chaque état indépendamment de sa couleur. Le jaune du focus garde un contour distinct.
- Fais ressembler les scènes d’aide à la vraie carte dans leurs détails utiles. Reprends les symboles des liaisons, le cheval barré quand le pion est monté, la forme réelle des poignées de gabarit, le style du ping et la croix de l’image partagée. Utilise des scènes fictives simples et les ressources visuelles du dépôt quand elles conviennent. Une seule information visuelle principale par étape. Des pions nommés **Ariane** et **Garde** suffisent à la démo.
- Dessine le contact avec l’anneau clair déjà utilisé dans la fiche validée. Un anneau marque un tap, deux contacts successifs au même point signalent le double tap, un anneau immobile signale l’appui maintenu et deux anneaux simultanés matérialisent le pincement. Pour un glisser, montre le départ, la direction et le point final sans cacher l’objet avec l’indicateur. Garde ces superpositions transparentes aux entrées de l’exercice.
- Donne aux boutons du sommaire et aux commandes une cible d’au moins 44 × 44 px. Dans un exercice à carte étroite, garde des cibles lisibles et suffisamment espacées, quitte à resserrer la scène autour du geste. Vérifie les textes français, les noms de pions longs, la lisibilité sur un fond clair ou sombre et la position des cartouches près d’un bord.
- Garde la cadence actuelle de l’ordre de 1,8 s par étape comme point de départ. Laisse davantage de temps aux étapes avec appui maintenu, pincement ou lecture de résultat si la scène l’exige. Utilise des transitions courtes pour les changements d’état et un déplacement animé seulement quand le mouvement enseigne quelque chose. En `prefers-reduced-motion`, montre les mêmes états successifs sans déplacement animé indispensable. Les légendes restent utilisables manuellement à tout moment.
- Conserve le focus visible et la navigation clavier du dialogue. Annonce les légendes et les résultats utiles de l’exercice sans annoncer chaque pixel d’un glisser. Pour les gestes complexes, propose une commande clavier équivalente clairement identifiée comme aide à l’exercice. Le geste tactile démontré et évalué reste celui de la partie.

## Cloisonnement de la partie et des exercices

Monte un seul guide dans la vue joueurs. Donne à chaque démonstration et exercice sa propre scène fictive, son propre état et ses propres minuteries. Les coordonnées, l’emprise des pions et la portée peuvent utiliser les fonctions pures du projet, comme le fait déjà la fiche validée. L’exercice de cadrage manipule sa caméra locale. Les exercices de connexion et de plein écran simulent l’interface dans le dialogue. Ils gardent l’URL de la partie, ses identifiants, son état d’écran et sa connexion intacts.

Toute interaction avec l’exercice reste dans le dialogue. Le déplacement, la porte, le ping, l’étage, la monture, le gabarit et la fermeture d’image de démonstration agissent sur les objets fictifs. Garde les modules d’aide indépendants des mutations du store, du `PointerInput` déjà attaché à la carte réelle, du transport de partie, de Firebase et des préférences persistantes. Les scènes fictives et leurs actions ne demandent aucun accès réseau. Les sources et événements de la vraie partie continuent leur travail de fond pendant l’ouverture du guide.

Le retour révèle l’état **courant** de la partie. Un trajet toujours valide et le cadrage de jeu restent disponibles. Si la vraie vision, l’étage ou la position d’un PJ a changé pendant l’aide, les règles existantes continuent de s’appliquer et le guide rend l’état obtenu. Revenir au jeu ne restaure aucun ancien instantané. Même règle pour une image partagée ouverte, remplacée ou fermée par le MJ pendant la lecture.

Au changement de fiche, à l’interruption d’un geste ou à la fermeture, libère les minuteries, captures de pointeur et abonnements de l’exercice. Le retour au sommaire ne reprend pas une démonstration interrompue. Une nouvelle ouverture part d’une interface utilisable et d’une scène initiale propre.

## Déplacer mon personnage

Garde le comportement, les légendes et l’exercice de la version validée. La séquence à préserver montre d’abord le PJ sélectionné et les cases accessibles, puis un trajet préparé avec « Retoucher ici pour déplacer », puis le pion arrivé à la case choisie. Le pion reste au départ entre les deux touches d’arrivée. La couleur, le placement de la légende et le rythme de cette fiche servent de référence aux autres.

**Recette.** Depuis le sommaire, ouvrir la première fiche, parcourir les trois images, rejouer la démo, sélectionner le pion d’essai, choisir une arrivée et confirmer. Répéter sur la vraie carte avec un trajet préparé avant d’ouvrir le guide. À la fermeture, retrouver le même trajet et le même cadrage s’ils sont toujours valides.

## Corriger mon trajet

Cette fiche enseigne l’utilité du bouton **Retirer la dernière étape** et le distingue visuellement de la case de retour. Prends une ligne de quatre cases adjacentes A, B, C et D dans un décor dégagé. A est la position réelle du PJ. B et C forment les deux étapes déjà choisies. Pour montrer la Course, prends un pion lié avec 2 cases de Marche et 6 de budget total. Le trajet A → B → C coûte 2, le retrait de C ramène le coût à 1, puis A → B → D coûte 3. Le cartouche donne respectivement 4, 5 et 3 de portée restante.

| Étape | Scène à représenter | Légende proposée |
| --- | --- | --- |
| Trajet préparé | Le pion reste en A. Le trajet passe par B et se termine en C. Contour en ambre autour de C, portée restante près de l’arrivée. Le bouton de retour jouxte B avec sa propre cible. | « Deux étapes sont prêtes. Tu peux encore corriger la dernière. » |
| Retirer l’étape | Un doigt touche le bouton, à côté de B. Le trajet se raccourcit et le cartouche revient en B. La portée remonte. | « Touche la flèche de retour pour retirer la dernière étape. » |
| Ajouter une nouvelle étape | Un doigt touche D. Le trajet part toujours de A, passe par B et va vers D. Si la Course est nécessaire, l’étiquette « Course : Action utilisée » apparaît. | « Choisis une autre arrivée, puis retouche-la pour déplacer ton pion. » |

**Exercice.** Démarre avec A → B → C. Le joueur retire C en touchant le bouton, choisit D et valide en retouchant D. Propose un second essai où il touche **la case B** alors qu’il se trouve en préparation sur C. La scène prolonge le trajet jusqu’à B, avec un coût supplémentaire, pour illustrer l’aller-retour volontaire. La case et le bouton doivent rester atteignables au doigt à faible zoom.

**À vérifier.** Le bouton raccourcit le trajet, restaure la portée correspondante et disparaît quand toutes les étapes ont été retirées. La case d’arrivée se confirme toujours au second tap sur cette case. Un tap hors de la zone atteignable peut annuler la préparation entière. La Marche reste en aplat et la Course se lit en hachures jaunes. [Références](../../js/app/player.js) · [Préparation et retrait](../../js/state/movePlan.js) · [Rendu de la zone](../../js/render/layers/moveZone.js)

## Cadrer et zoomer

Utilise une carte plus grande que son cadre d’affichage. Place un repère, comme un puits, près d’un bord. Dessine un cadre de carte stable pour que l’on voie le décor bouger sous les contacts. L’exemple doit permettre de distinguer visuellement le mouvement de la carte, l’agrandissement et le déplacement d’un pion.

| Étape | Scène à représenter | Légende proposée |
| --- | --- | --- |
| Glisser | Sur une portion libre de carte, un anneau suit un doigt en mouvement. Le décor et les pions se déplacent ensemble dans le cadre. | « Pose un doigt sur la carte et fais-la glisser. » |
| Agrandir | Deux anneaux s’écartent autour du repère. Il grossit en restant près du point entre les doigts. | « Écarte deux doigts pour agrandir autour du point que tu regardes. » |
| Réduire | Les anneaux se rapprochent. Le cadre montre une portion plus large de la même carte. | « Rapproche les doigts pour voir plus de carte. » |

**Exercice.** Glisser jusqu’à afficher le puits, agrandir pour mieux le voir puis réduire. L’exercice reconnaît le geste et son effet sur la caméra fictive. Une simple pression ne suffit pas. Si un doigt reste après le pincement, il peut continuer le glisser depuis sa position.

**À vérifier.** Le pivot du pincement suit les deux doigts, le pion reste à sa case et le zoom ne saute pas quand il ne reste qu’un doigt. La commande de retour garde la caméra réelle au cadrage qu’elle avait avant l’ouverture, sous réserve d’un changement de scène réel prévu par l’application. La fiche utilise une zone libre pour préserver le geste spécifique des gabarits. [Routage tactile](../../js/input/pointer.js) · [Caméra de la tablette](../../js/app/player.js)

## Voir ou rejoindre un étage

Enseigne deux intentions dans la même fiche, sous deux séquences clairement titrées **Regarder un étage** et **Prendre l’escalier**. Reprends la forme de vrais onglets et le symbole de liaison. Fais varier la disposition des deux niveaux fictifs pour que le changement de vue soit reconnaissable immédiatement.

| Étape | Scène à représenter | Légende proposée |
| --- | --- | --- |
| Regarder un étage | Onglets « Rez-de-chaussée » et « Étage ». Un doigt touche « Étage ». L’onglet actif et le plan changent. Le pion qui était au rez-de-chaussée y reste. | « Touche un onglet pour regarder un autre étage connu. » |
| Aller jusqu’à l’escalier | Le PJ à pied avance jusqu’à la case d’une liaison visible, avec la préparation et la validation ordinaires. | « Amène ton personnage à pied sur la case de l’escalier. » |
| Franchir | Le PJ est à nouveau sélectionné sur sa case, l’invite « Retaper pour prendre l’escalier » est visible. Un tap sur la case fait franchir le PJ. Le rez-de-chaussée reste affiché. | « Sélectionne ton pion sur l’escalier, puis retouche sa case pour franchir. » |
| Voir l’arrivée | Le doigt touche l’onglet de destination quand l’étage figure dans la barre. Le PJ apparaît sur sa case d’arrivée. | « Choisis l’étage d’arrivée pour retrouver ton personnage. » |

**Exercice.** D’abord regarder l’étage puis revenir en bas sans déplacer le pion. Ensuite sélectionner le PJ à pied, le placer sur l’escalier, le resélectionner, franchir et choisir l’onglet d’arrivée. Pour une version compacte, l’exercice peut débuter avec le PJ déjà posé sur l’escalier, et la démonstration conserve l’approche complète.

**À vérifier.** Seuls les étages connus apparaissent selon l’état de la partie. La barre peut être absente quand un seul étage est connu. Le tap sur un onglet change la vue locale. Le franchissement change l’étage du pion. La caméra ne suit pas automatiquement. Si le cavalier est monté, renvoie vers **Monter ou descendre de cheval**. [Onglets joueurs](../../js/ui/player/levelSelector.js) · [Franchissement](../../js/ui/player/bootstrap.js) · [Invites de liaison](../../js/render/layers/links.js)

## Consulter un pion et ses états

Dans la carte fictive, place **Ariane** et un **Garde** côte à côte. Donne au garde un état de vitalité et un badge identifiable, par exemple « Blessé » et « À terre ». Affiche l’encart à côté de la carte dans l’emplacement habituel. Pour la scène d’appui maintenu, prépare une arrivée d’Ariane qui donnerait une autre distance au garde. La distance affichée doit rester celle depuis sa position réelle.

| Étape | Scène à représenter | Légende proposée |
| --- | --- | --- |
| Consulter sans sélection | Sans PJ sélectionné, un tap sur le garde visible ouvre son portrait, son nom, « Blessé » et son badge. | « Touche le garde visible pour ouvrir son encart. » |
| Lire un badge | Un tap sur le badge affiche son nom à gauche de la bande pendant quelques secondes. | « Touche un badge pour lire le nom de l’état. » |
| Consulter pendant un trajet | Ariane est sélectionnée et une arrivée est préparée. Un doigt reste posé sur le garde. L’encart du garde apparaît pendant l’appui avec « À 1 case d’Ariane ». | « Garde le doigt sur l’adversaire pour lire son encart et sa distance. » |
| Relâcher | Le garde disparaît de la bande, Ariane retrouve son encart et la même arrivée reste en place. | « Relâche le doigt pour retrouver ton personnage et son trajet. » |

**Exercice.** Sans sélection, consulter le garde et lire son badge. Puis sélectionner Ariane, préparer une case et consulter le garde par un véritable appui maintenu. L’exercice n’annonce la réussite du dernier geste qu’après apparition de l’encart pendant l’appui et rétablissement du PJ au relâchement.

**À vérifier.** Le pion adverse est visible dans la vision courante. Sa vitalité de PNJ est exprimée par son état, sans chiffres de PV ni contrôle de monture. La distance part de la case occupée la plus proche du PJ à celle du pion consulté, y compris pour un grand pion ou en hexagone. Le geste ne change aucune étape. Glissement, second doigt ou interruption ferment la consultation et rendent leur priorité aux gestes habituels. [Bande de sélection](../../js/ui/player/selectionStrip.js) · [Visibilité](../../js/app/player.js) · [Calcul des distances](../../js/grid/index.js)

## Montrer un point ou retrouver un ping

Montre trois états distincts du même langage visuel. Le joueur peut produire un ping quand aucun PJ n’est sélectionné. Le MJ peut envoyer un ping qui apparaît dans le cadre ou qui donne une direction au bord de l’écran si le point est hors cadre sur l’étage affiché.

| Étape | Scène à représenter | Légende proposée |
| --- | --- | --- |
| Montrer un point | Deux contacts rapides au même endroit sur une case libre. Un point jaune et ses ondes apparaissent, sans zoom de la carte. Vérifie qu’aucun pion n’est sélectionné dans la scène. | « Sans pion sélectionné, touche deux fois le même point pour le signaler à la table. » |
| Lire la direction | Le cadre reste fixe. Un ping du MJ vise un point à droite du cadre. Une flèche jaune pointe vers la droite au bord de l’écran. | « La flèche indique où le MJ a pointé, au-delà de l’écran. » |
| Retrouver le point | Un doigt fait glisser le décor vers la gauche. Le point entre dans le cadre. La flèche cède la place au point et aux ondes. | « Si la flèche pointe à droite, fais glisser la carte vers la gauche pour retrouver le point. » |

**Exercice.** Faire un double tap local sur le repère, puis suivre un ping fictif du MJ vers une autre portion de la même carte. L’exercice peut recréer le signal s’il expire avant le glisser. Dans la démonstration pas à pas, figer les images rend le résultat lisible après la courte durée réelle du ping.

**À vérifier.** Un tap seul et deux taps espacés ne produisent pas le ping de l’exercice. Un double tap sur l’arrivée d’un trajet déjà préparé n’est pas le geste de ping. La flèche de hors-cadre représente un **ping du MJ sur l’étage affiché** et respecte sa durée. Elle ne recentre pas la caméra et ne change pas d’étage. [Constantes du ping](../../js/core/constants.js) · [Rendu](../../js/render/layers/pings.js) · [Scénarios navigateur](../../tests/ping.spec.mjs)

## Ouvrir ou fermer une porte

Prends un mur avec un seul passage visible. Utilise les deux aspects de seuil prévus dans la carte. Le contact se fait sur la porte. L’illustration laisse la pénombre avant la porte et montre l’espace utile qui devient visible après ouverture lorsqu’il y a effectivement une source de vision et un éclairage adaptés.

| Étape | Scène à représenter | Légende proposée |
| --- | --- | --- |
| Porte fermée | Le seuil se lit sur le segment entre deux pièces. Un doigt touche le milieu du passage. | « Touche la porte fermée pour l’ouvrir. » |
| Porte ouverte | Le passage change d’aspect. Sur le décor d’exemple, une partie de la pièce voisine devient visible. | « Le passage est ouvert. » |
| Refermer | Le doigt touche de nouveau le seuil ouvert. La porte reprend son aspect fermé. Un petit exemple stable peut montrer le cadenas et l’impossibilité de l’ouvrir depuis la tablette. | « Retouche la porte pour la refermer. Si elle est verrouillée, demande au MJ. » |

**Exercice.** Ouvrir le passage puis le refermer. Au second essai, toucher une porte verrouillée et constater que son état reste verrouillé. Une touche sur un pion ou plus loin sur le mur ne confirme pas l’action d’ouverture.

**À vérifier.** Un tap par action. Aucun pion ne traverse automatiquement la porte. L’exemple du cadenas n’invente ni bouton de déverrouillage ni promesse de retour rouge. La réapparition de décor dépend des conditions de la scène. [Gestes de la porte](../../js/ui/player/bootstrap.js) · [États visuels](../../js/render/layers/portals.js) · [Scénarios navigateur](../../tests/portals.spec.mjs)

## Monter ou descendre de cheval

Utilise deux courts exemples, **Monture à la tablette** et **Monture gérée par le MJ**. Appuie le geste sur le vrai bouton de la bande droite. Reproduis l’icône de cheval et son état barré quand l’action disponible est de descendre. L’étape de descente doit servir au franchissement vu dans la fiche des étages.

| Étape | Scène à représenter | Légende proposée |
| --- | --- | --- |
| Monter | Le PJ autonome est sélectionné à pied. Un doigt touche **Monter à cheval**. Le pion gagne l’indicateur de monture et la portée de l’exemple s’actualise. | « Sélectionne ton personnage, puis touche le cheval pour monter. » |
| Descendre | Le bouton affiche l’action **Descendre de cheval**. À l’escalier, l’invite demande de descendre. Après le tap sur le bouton, l’invite propre au passage revient. | « Touche le cheval barré pour descendre, par exemple avant l’escalier. » |
| Monture liée | Le cheval de la bande reste visible et grisé. Sur l’escalier, le texte indique « Demander au MJ de vous faire descendre de cheval ». Une étape suivante montre le résultat d’une descente décidée par le MJ. | « Si l’outil MJ gère la monture, demande au MJ de te faire descendre. » |

**Exercice.** Monter le PJ autonome puis descendre sur la case d’un escalier. L’exemple lié peut illustrer un état en lecture seule avec une avance de démonstration **Le MJ fait descendre le personnage**, en dehors de la carte fictive. Les commandes du joueur restent fidèles à la vraie bande.

**À vérifier.** Le libellé décrit l’action possible et le contraste permet de lire le bouton grisé. Aucun bouton de monture fonctionnel pour un pion lié. Le changement de portée se lit sans annoncer une règle universelle de doublement. À pied, l’invite de franchissement revient et le tap sur la case devient utilisable. [Bande de sélection](../../js/ui/player/selectionStrip.js) · [Invites à cheval](../../js/render/layers/links.js) · [Scénarios navigateur](../../tests/mountedToken.spec.mjs)

## Orienter ou déplacer un gabarit

Le MJ a déjà posé un gabarit visible par la table. Montre un cercle puis un cône ou une ligne. Trace le centre ou la pointe avec la même poignée que sur la carte. Utilise un arrêt sur image pendant le glisser, puis l’état final au relâchement. Une pointe sur une grille dégagée et un corps suffisamment large rendent la différence lisible.

| Étape | Scène à représenter | Légende proposée |
| --- | --- | --- |
| Déplacer un cercle | Le doigt part dans le disque et glisse. Le disque et son centre se déplacent ensemble. | « Fais glisser l’intérieur du cercle pour le déplacer. » |
| Déplacer un cône ou une ligne | Le doigt part de la poignée d’origine. Le gabarit se translate en gardant sa direction. | « Saisis la pointe ou la poignée de départ pour déplacer le gabarit. » |
| Pivoter | Le doigt part du corps du cône ou de la ligne. La forme pivote autour de son origine, qui reste au même endroit. | « Glisse depuis le corps du gabarit pour le faire pivoter. » |
| Poser | Le doigt se relève, la pose finale reste affichée. Une interruption dans l’exercice peut montrer le retour à la pose précédente. | « Relâche pour poser le gabarit à l’endroit choisi. » |

**Exercice.** Déplacer le cercle jusqu’à un repère, puis orienter un cône vers un second repère. Si l’exercice inclut la ligne, accepter la même distinction origine et corps. Valide le déplacement et la rotation par leurs effets sur l’origine et la direction, dans une petite tolérance adaptée au doigt. L’aperçu peut bouger pendant le geste, puis l’exercice confirme au relâchement. Un événement d’annulation ou un second doigt remet la pose précédente.

**À vérifier.** Le glisser hors gabarit déplace la carte dans l’exemple de cadrage. Ici, le cercle se translate, la pointe se translate et le corps oriente. Un tap immobile ne déplace pas l’objet. La fiche enseigne la manipulation d’un objet visible déjà posé, prise en charge côté joueurs. [Détection et calcul de pose](../../js/input/templateHit.js) · [Routage joueurs](../../js/ui/player/bootstrap.js) · [Scénarios navigateur](../../tests/templates.spec.mjs)

## Fermer une image partagée

Représente dans la scène une image fictive qui couvre la carte. La croix est en haut à droite, près de l’aide et du plein écran, avec une cible large et un espacement visible. Une carte miniature en arrière-plan sert de témoin du retour au même cadrage. Utilise une illustration fictive neutre, par exemple un emblème dessiné sur un parchemin, avec un contraste suffisant pour distinguer le contrôle.

| Étape | Scène à représenter | Légende proposée |
| --- | --- | --- |
| Voir l’image | Une image posée par le MJ recouvre la carte. La croix est nettement visible. | « Quand le MJ partage une image, elle s’affiche sur la tablette et la TV. » |
| Fermer | Le doigt touche la croix **Fermer l’image**. L’image disparaît et la carte revient. | « Touche la croix pour fermer l’image pour la table. » |

**Exercice.** Fermer l’image fictive avec sa croix. L’exercice montre ensuite la carte inchangée et permet de recommencer. Un appui au centre de l’image garde la scène ouverte. L’exercice reste capable de fonctionner si une vraie image est partagée derrière le guide.

**À vérifier.** Le bouton d’aide, la croix et le plein écran gardent des cibles distinctes. Dans la vraie partie, la fermeture par la croix est partagée. Quitter le guide ne ferme rien et rend l’image réellement en cours si elle est toujours partagée. Contrôler aussi le remplacement d’une vraie image pendant que le guide est ouvert. [Partage d’image](../../js/ui/player/imageShareOverlay.js) · [Scénarios navigateur](../../tests/imageShare.spec.mjs)

## Rejoindre la table

La scène est une reproduction simplifiée de l’accueil, reconnaissable par son titre et son panneau **Joueur**. L’étape suivante montre un exemple de code fictif, `K7M4T`, fourni sous forme de modèle lisible. La dernière image est la vue joueurs avec la carte, sans écran de connexion inventé. Une note d’étape indique que le navigateur peut demander la connexion Google autorisée lors du premier accès.

| Étape | Scène à représenter | Légende proposée |
| --- | --- | --- |
| Repérer le code | Affiche une petite référence visuelle au code transmis par le MJ, sans introduire les outils MJ. | « Prends le code de session donné par le MJ. » |
| Saisir le code | Dans la section **Joueur**, le champ **Code de session (obligatoire)** reçoit le code. | « Sur l’accueil, saisis le code dans la zone Joueur. » |
| Rejoindre | Un doigt touche **Rejoindre la Table**. La vue de la carte s’affiche dans la scène suivant ce tap. | « Touche “Rejoindre la Table”. Si une connexion Google t’est demandée, utilise le compte autorisé. » |

**Exercice.** Saisir `K7M4T` dans un vrai champ de l’exercice et utiliser son bouton de simulation. Montrer un retour bref si le champ est vide, puis une carte de démonstration quand le scénario est réussi. Autoriser la saisie clavier et le clavier virtuel, avec un libellé accessible et une taille de police de champ adaptée au mobile.

**À vérifier.** L’exercice ne recueille ni code réel ni compte et n’ouvre aucun écran externe. Le champ, le bouton et leurs intitulés restent reconnaissables sur la vraie page. La vue joueurs peut attendre la vision transmise par le MJ avant de montrer les pions. [Accueil de l’application](../../index.html) · [Connexion de session](../../js/app/session.js) · [Scénarios navigateur](../../tests/home.spec.mjs)

## Passer en plein écran

Montre un petit cadre de navigateur avec la carte dedans. Reprends les quatre coins du bouton réel. Au changement d’état, le cadre donne l’impression que la carte utilise tout l’espace disponible. Le point focal de la carte reste identifiable dans les deux images. Sur un navigateur sans commande de plein écran, la carte reste utilisable dans son cadre habituel.

| Étape | Scène à représenter | Légende proposée |
| --- | --- | --- |
| Repérer le bouton | En haut à droite, le **?** et le bouton formé de quatre coins sont distincts. Une légende ou annotation identifie **Plein écran**. | « Touche les quatre coins en haut à droite pour passer en plein écran. » |
| Voir le résultat | La carte remplit l’aperçu. Le bouton change d’icône et son libellé devient **Quitter le plein écran**. | « La carte occupe l’écran de la tablette. » |
| Revenir | Un deuxième tap sur la commande ramène le cadre de navigateur dans la démonstration. | « Retouche les quatre coins pour quitter le plein écran. » |

**Exercice.** Entrer puis sortir du plein écran fictif sur deux taps distincts. Si la fiche est consultée alors que la tablette réelle est déjà en plein écran, l’exercice peut se dérouler de bout en bout dans sa propre scène.

**À vérifier.** L’exercice laisse le plein écran réel, l’orientation, la veille et la diffusion de la TV dans leur état courant. Vérifie que l’aide et le plein écran restent distincts dans le coin, avec plusieurs onglets d’étage et une image partagée. La diffusion sur TV relève de l’appareil, même si le guide est visible dans la vidéo recopiée. [Commande de plein écran](../../js/app/player.js) · [Préséance visuelle](../../css/player.css) · [Scénarios navigateur](../../tests/player.spec.mjs)

## Réalisation et recette pour la contre-revue

Commence dans [`gameHelp.js`](../../js/ui/player/gameHelp.js) et [`player.css`](../../css/player.css). Lis les [conventions de la vue joueurs](../CONVENTIONS.md) et les entrées [d’architecture](../ARCHITECTURE.md) avant d’ajouter un module. Partage le dialogue, le sommaire et le cycle de démonstration. Garde les scénarios distincts lorsque leurs gestes ou leurs états diffèrent. Privilégie le code lisible, les ressources locales et les mécanismes natifs du navigateur. Les tutoriels décrivent les gestes existants et ne changent pas les droits de la tablette, le protocole ou les outils du MJ.

Ordre conseillé pour limiter les retouches. Mettre d’abord le sommaire et le cycle commun en place autour de la fiche validée. Implémenter ensuite les fiches de carte avec des contacts, puis les deux exercices d’interface pour la connexion et le plein écran. Rejouer la fiche validée après chaque évolution du cycle commun. Si le code et ce brief divergent sur un vrai geste, signale l’écart dans la remise plutôt que de modifier la partie pour faire correspondre la démo.

| Contrôle | Vérification attendue |
| --- | --- |
| Sommaire | Les douze fiches sont atteignables. Le déplacement apparaît en premier. Les commandes du guide sont utilisables au clavier et au doigt. |
| Démonstrations | Chaque fiche expose toutes ses étapes avec résultat visible et légende lisible. Rejouer repart du début. Sélection d’étape, changement de fiche, exercice et fermeture annulent la lecture précédente. |
| Exercices | Un geste nominal et un geste invalide sont couverts pour les pratiques sensibles. Les tests du double tap, de l’appui maintenu, du pincement et du gabarit utilisent de vrais événements tactiles Chromium, par exemple via CDP. La validation s’appuie sur les effets de l’exercice. |
| Partie en arrière-plan | Démarrer avec PJ sélectionné, trajet préparé et cadrage mesuré. Ouvrir le guide et jouer un exercice. Constater les mêmes pions, étage, cadrage, révision d’aperçu et publications imputables aux joueurs après fermeture. En parallèle, transmettre un événement valide du MJ et vérifier qu’il s’applique. Refaire le scénario si le MJ invalide volontairement le trajet ou remplace une image. |
| Permissions et bordures | Tester une consultation sans vision, le cheval lié, la porte verrouillée et le ping d’un autre étage au niveau de la fiche concernée. Vérifier qu’une invite près d’un bord, une poignée ou un onglet reste lisible. |
| Rendu | Captures du sommaire et de quelques étapes représentatives en 1024 × 768, 1280 × 720 et 1920 × 1080. Contrôler au moins une largeur étroite autour de 390 px et la préférence de mouvement réduit. Examiner une étape avec cartouche long, une phase à deux doigts et l’aide par-dessus une image partagée. |
| Retour | **Revenir à la partie** reste visible et accessible. Tester le retour au milieu d’un geste, en lecture et après réussite. Le focus revient au **?**, et les gestes de la carte redeviennent immédiatement disponibles. |

Lance `pnpm run typecheck`, les tests ciblés du guide et des gestes concernés, puis `pnpm run verify` pour la remise. Utilise une campagne fictive ou les fixtures du dépôt. Le guide se teste sans accès à Firebase de production. Signale les scénarios ignorés par l’environnement. Pour Codex, fournis la référence exacte à relire, les fichiers modifiés, les commandes et résultats des tests, les captures pertinentes et les écarts à ce brief. Distingue l’émulation Chromium de l’essai au doigt sur la tablette physique et de la lecture sur la TV. La validation finale porte sur la fidélité des gestes, l’isolation de la partie et la lisibilité des résultats.
