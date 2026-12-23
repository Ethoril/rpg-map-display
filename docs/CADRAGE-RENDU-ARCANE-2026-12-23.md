# Cadrage et passation : rendu « Arcane » de la vue joueurs (23/12/2026)

> **État au 23/12/2026** : **lot 1 en ligne** (`93d0f64`, accord de David) ; l'essai sur la tablette reste à
> faire. Le lot 2 reste à cadrer.

## Demande et choix de David

- 23/12 : un rendu « un peu jeu vidéo » **côté joueurs** : effets de déplacement en fausse 3D, pions en
  relief, effet quand un pion disparaît. Le backlog continue en parallèle.
- Style retenu : **Arcane** (le pion flotte sur une lumière à sa couleur, file avec une traînée, se défait en
  braises).
- Catalogue de référence : <https://claude.ai/artifact/7NDBd6iMbRcx7x8Dpa1Hw7>. Source : fichiers du projet,
  `/mnt/project-files/catalogue-arcane/` (`rendu.js` moteur, `effets.js` briques et états, `elements.js` une
  fiche par effet). C'est un prototype : reprendre les dessins, pas l'organisation du code.
- Avis de David sur les 118 éléments (lus le 23/12 à 14 h 27 UTC) : **112 gardés, 5 à modifier, 1 à retirer**.

| Élément | Remarque de David | Repris dans le catalogue |
|---|---|---|
| Marche | « de petits bonds pour marquer chaque case traversée » | un bond par case, onde au sol |
| Monter en selle | plus de pastille « monté » | saut en selle, puis le pion fusionné existant (contrat §8.1) |
| Mort violente, Décapitation | l'âme sans la croix blanche, partout | âme prise sur le pion **vivant** |
| Porte | attention au rai de lumière dans l'obscurité, sinon l'oublier | rai supprimé |
| Résilience | plus utilisée | retirée (la V5 ne l'a plus, décision du 04/11/2026) |
| Bénédiction (gardée) | symboles divins non vérifiés par David | à vérifier dans les livres avant le lot 2 |

- Remarque globale : **tout est trop rapide**, les dégâts doivent rester plus longtemps. Le catalogue a un
  réglage « Rythme » (vif 1, posé 0,6, ample 0,42, facteurs de vitesse) et « Dégâts affichés » (2, 3, 4 s).
  **Choix de David (23/12) : ample (0,42) partout, dégâts affichés 4 s** ; ses cinq reprises sont validées.
  Constantes : `PLAYER_FX_PACE` et `PLAYER_DAMAGE_MS` dans `js/render/layers/tokens.js`.

## Lot 1 : ce que la carte sait déjà (49 effets du catalogue, moins ceux du lot 2)

### Critères d'acceptation

1. **Vue joueurs seule.** L'écran du MJ garde son rendu actuel, au pixel près.
2. **Présentation seule.** Aucun effet ne change `token.cell`, n'écrit dans le store ni ne publie sur le
   réseau. Les gestes, le fog et la zone de déplacement lisent la vraie case.
3. **Rien ne bouge au repos.** Une fois l'effet fini, `animationActive` redevient faux et plus aucune image
   n'est demandée. Un état (Sonné, Enflammé…) a une entrée animée puis une marque **fixe**.
4. **Aucune fuite.** Un effet n'est dessiné que sur une case actuellement visible (même filtre que `fx.js`,
   H-4). La disparition se joue à la dernière place **vue par la table**, jamais à la case d'arrivée. Un
   pion mis en caché, passé en ténèbres totales ou sorti de la vision ne laisse ni braise ni traînée qui
   indique où il est allé.
5. **Aucun effet au chargement, au rechargement, au changement d'étage, au rejeu réseau (`recovered`) ni au
   chargement d'une scène.** Le premier rendu d'un étage prend une photo de référence, sans jouer.
6. **Un seul réglage de rythme**, au même endroit que `TOKEN_MOVE_STEP_MS` ; durée des chiffres à part.
7. **Enchaînements.** Les effets d'un même pion se suivent ; au-delà d'un effet en attente, le retard se
   rattrape (effets raccourcis, puis anciens chiffres remplacés). Deux pions différents jouent en même
   temps. L'état affiché (PV, mort, case) n'attend jamais la fin d'un effet plus d'une seconde.
8. **`prefers-reduced-motion`** : ni bond, ni secousse, ni particule ; fondus brefs seulement.
9. **Une image déjà en ligne qui échoue** (portrait, cerclage) garde ses replis actuels.
10. Coût mesuré sur la tablette avec `player.html?probe=1` avant de cocher la performance (David, à la table).

### Contenu

- Pion flottant, ombre, halo ; marche par bonds, course, vol, apparition, disparition, montée en selle, galop,
  début de tour (une pulsation puis un anneau fixe), porte, repère du MJ.
- Attaque : `hit`, `critical`, `miss`, `parried`, `dodged`, et `damage: 0`.
- Blessure légère et lourde, soin (hausse des PV), 0 Blessure, six morts, retour à la vie.
- Les 16 états par leurs marqueurs ; changement de forme (`formImageUrl`).
- Aura, gabarit, lumière, ténèbres.

### Où brancher (lu dans le code le 23/12, main `59998f1`)

- `js/app/player.js` : couche `tokens` (vers la ligne 943) et couche `fx` (vers 1010), arrivée des événements
  `fx`, `attack` et `ping` (vers 1553 à 1585). `renderAll` tourne à la demande ; un étage de la pile = un appel.
- `js/render/layers/tokens.js` : `render` décide quels pions sont vus et rend `renderedTokenIds` ;
  `_drawToken` peint un pion complet et peut le peindre dans une toile hors écran (c'est ce que fait le
  catalogue : un sprite par pion, repeint seulement si son aspect change).
- `tokenPosition` est lu par `templates.js` : une zone attachée doit suivre le pion sans suivre le bond.
- `TOKEN_MOVE_STEP_MS` (160) sert aussi à `js/ui/player/bootstrap.js:51` et aux tests `fogTrajet.spec.mjs`,
  `tourDeJeu.spec.mjs`, `templates.test.mjs`. Ralentir la marche **des joueurs seulement** demande un pas
  passé en paramètre, pas une constante changée pour les deux écrans.
- Le cache des sprites doit suivre `zoom × resolution` et être borné ; repeindre pendant un pincement coûte
  cher : garder l'ancien sprite étiré jusqu'à la fin du geste.

### Points à signaler

- **Manifeste fermé** : il faut deux fichiers nouveaux, `js/render/layers/arcane.js` (moteur et effets) et
  `js/render/layers/arcaneStates.js` (marques des états), à inscrire dans `ARCHITECTURE.md` §1 dans le même
  commit. À dire à David dans le compte rendu.
- **Sang sur sol sombre** : les taches de `fx.js` sont mélangées en « multiply » et disparaissent presque sur
  un sol foncé. Le catalogue peint une tache opaque. David l'a gardée.
- Ces événements viennent aussi de Cthulhu, d'Imperium et de L'Ombre : le lot 1 les sert tous.
- Les états propres aux autres jeux (`charmed`, `compelled`, `dazed`, `defenseless`, `diseased`, `slowed`,
  `weakened`) ne sont pas au catalogue : ils gardent leur badge actuel.

### Ordre conseillé

1. Moteur, pion flottant, marche, apparition et disparition, avec les critères 1 à 6 en tests.
2. Attaques, blessures, soins, morts, enchaînements (critère 7).
3. États, puis zones, porte, montures, début de tour.

À chaque étape : test rouge d'abord, mutation de l'effet (pas du drapeau), tests ciblés. À la fin, la série
locale de `CLAUDE.md`, puis demande de fusion et porte complète sur GitHub.

### Ce qui a été codé autrement que le catalogue

- Vol au repos : le pion monte de 0,3 case au lieu de 0,55, pour rester sous le doigt qui le vise.
- Soin et « 0 Blessure » : pions des joueurs seulement, la table ne connaît pas les PV des PNJ.
- Marche : 381 ms par case, mais un trajet long est pressé pour tenir en 4,5 s (jamais plus vite que le MJ).
- Attaque à distance : un trait de lumière relie les deux pions, le corps à corps garde l'élan.
- Mort puis retrait : le pion retiré par le MJ reste dessiné jusqu'à la fin de sa mort (`DEATH_LIFE`), puis se
  défait. Caché ou hors de vue, il part tout de suite.
- Un pion découvert (porte ouverte, joueur qui avance) arrive en simple fondu : il était déjà là.

### Mesure sur un poste sans carte graphique (23/12), 12 pions, écran de la tablette

| Situation | Avant | Après |
|---|---|---|
| Au repos | aucune image calculée | aucune image calculée |
| Code JavaScript par image, médiane | 0,6 à 1,0 ms | 0,6 à 1,4 ms |
| Intervalle entre images, zoom | 26 ms | 32 à 33 ms |
| Intervalle entre images, effets et marches | 26 à 33 ms | 33 à 41 ms |

Ces intervalles sont ceux d'un dessin fait par le processeur : ils comparent, ils ne prédisent pas la
tablette. Critère 10 **ouvert** : `player.html?probe=1`, à la table.

## Lot 2 : ce qui demande une évolution de la liaison (68 effets)

Types d'armes, charge, balayage, maladresse, Chance et Destin, Vents et domaines, formes de sorts, incidents,
prières, traits de créatures, Élan, ralliement, Corruption. À cadrer après le lot 1 : champs ajoutés au
contrat (les deux copies), noms d'événements du CdC §7 à soumettre à David, carte publiée avant l'outil.
Question à lui poser alors : montrer ou non aux joueurs un point de Corruption gagné.
