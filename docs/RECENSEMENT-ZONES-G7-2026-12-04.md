# Recensement des zones attachées à un pion (G-7) — 04/12/2026

> Annexe de `docs/CADRAGE-G7-G8-2026-12-04.md`. Quarante éléments de jeu tirés des livres, chacun
> avec son livre, sa page et une citation de 25 mots au plus. **Rien d'inventé** : un rayon ou une
> durée que le texte ne donne pas reste « — ».

## Comment il a été fait, et qui a fait quoi

1. **Texte des livres** (Claude) : 42 PDF passés par `pdftotext`, une marque par page. Warhammer 4e :
   livre de base FR et EN, les 17 suppléments de `Règles/`. Cthulhu 7e : Gardien, Investigateur,
   Malleus Monstrorum, Codex, Aventures effroyables. Imperium Maledictum : les sept livres de
   `01 - Livres`. L'Ombre du Seigneur Démon : livre de base, Victimes, Secrets, Atlas 1 et 2,
   Compagnon, Philosophie occulte, Arcanes, les trois scénarios et l'écran.
2. **Exploration demandée à Neon** (orchestrateur Antigravity) : trois passages, **aucun
   livrable**. Le premier rendait « succès » sans rien faire ; le second a lancé cinq
   sous-agents qui ont tous échoué faute d'outil de recherche (commandes refusées) ; le troisième,
   commandes autorisées en bac à sable, n'a rien rendu en 30 minutes. Reprise par Claude.
3. **Recherche** (Claude, script) : motifs « autour de vous / de lui », « centré sur », « se
   déplace avec », « moves with », « around you », « aura », « dans un rayon de »… sur les 42
   livres, 968 lignes candidates, puis **lecture de la page entière** de chaque candidat retenu.
   Liste croisée, pour Warhammer, avec les sorts « Portée : Vous / Cible : ZdE » de la base de
   l'outil MJ (`Magie.csv`, 28 sorts).
4. **Contre-vérification de fidélité** (Claude, script) : chaque citation est recherchée dans le
   texte de **sa** page du PDF (apostrophes, espaces et césures normalisées), et le folio imprimé
   est lu en pied de page. 40 sur 40 trouvées ; une citation altérée d'un mot est bien refusée
   (mutation vue rouge).

⚠ **Limite assumée** : une recherche par mots-clés, pas une lecture intégrale. Un élément décrit
sans aucun de ces mots peut manquer. Les bestiaires de Warhammer 4e (traits Peur, Terreur) ne
donnent **aucun rayon** et n'entrent donc pas ici. Les zones **instantanées** centrées sur une
créature (une explosion autour d'elle) n'ont pas besoin de suivre : un gabarit ponctuel suffit, et
elles sont écartées.

## Ce que disent les quarante cas

- **Le suivi est explicite dans 21 cas** (« se déplace avec vous », « moves with you ») : presque
  tous dans L'Ombre du Seigneur Démon, plus Starshine, Hush et Encalminé pour Warhammer, et la
  règle « Your Zone » d'Imperium.
- **13 cas sont « centrés sur » le porteur sans dire s'ils suivent** (auras de créatures,
  Frisson du givre, blizzards de Cthulhu). Warhammer 4e ajoute toute une famille plus floue encore :
  les sorts « Portée : Vous, Cible : ZdE » avec une durée (Bouclier anti-flèches, Dôme, Protection
  de Phâ, Ironie du Destin, Sang de la Terre…), dont le texte ne dit **ni** centré **ni** suivi.
- **Trois familles d'effet** sur la carte :
  - **Lumière portée** (9 cas) : tout ce qui « illumine une zone de N m autour de lui ».
  - **Ténèbres qui cachent** (9 cas, dont 4 qui rendent les pions invisibles) : Ténèbres, Rassembler
    les ombres, Icône des ténèbres, Nightshroud, les blizzards.
  - **Zone d'effet qui suit** (le reste) : dégâts dans la zone (Chant des perdus, Présence
    fatale, Cthugha), effet à l'entrée (Chant de séduction, Rod of Corruption), bonus ou malus
    dans la zone.
- **Le « feu au contact »** existe sous deux formes : Corps enflammé (OSD, dégâts à l'attaquant à
  moins de 1 m, plus une lumière de 5 m) et, sans aucune zone, Body of Fire et Bouclier céruléen
  (Warhammer), où l'effet tient au pion seul.
- **Variantes hors du modèle** : une traînée de cases laissées derrière soi (séraphin), une
  lumière que seuls quelques-uns voient (Antilumière), des zones attachées à un **objet** ou un
  **navire** plutôt qu'à une créature (Ténèbres sur un objet, Hush, Rod of Corruption, Encalminé).
- **Unités** : mètres partout sauf Imperium, qui raisonne en **Zones abstraites** (cible « Your
  Zone »). ⚠ Le livre de base FR de Warhammer définit la ZdE comme un **diamètre** (p. 239) alors
  que les sorts écrivent « ZdE (X) mètres » : la conversion en rayon de cases revient à l'outil MJ.

## Les cas

### Warhammer 4e

| Id | Élément | Livre, page | Suivi | Rayon | Durée | Famille | Citation |
|---|---|---|---|---|---|---|---|
| WH4-01 | Frisson du givre (miracle d’Ulric) (miracle) | Livre de base (FR), p. 227 (PDF 229) | centré, mouvement non dit | (Sociabilité) mètres | (Bonus de Sociabilité) Rounds | Zone | « tous ceux qui se trouvent dans un rayon de (Sociabilité) mètres de vous perdent -1 Avantage au début de chaque Round »<br>Le rayon est mesuré depuis le prêtre à chaque début de Round ; le texte ne dit pas « se déplace ». |
| WH4-02 | Encalminé (miracle de Manann) (miracle) | Livre de base (FR), p. 222 (PDF 224) | explicite | Bonus d’Initiative en mètres | 1 heure | Zone | « si le navire est propulsé par un autre moyen, tel que des rames, la zone de calme se déplace avec lui »<br>Zone attachée à un navire, pas à une créature. |
| WH4-03 | Starshine (Azyr) (sort) | Winds of Magic (EN), p. 101 (PDF 101) | explicite | AoE (Willpower yards) | Willpower Bonus minutes | Lumière + Zone | « The starlit area moves with you for the duration. »<br>Dissipe les ténèbres normales et magiques et révèle les créatures invisibles ou cachées. |
| WH4-04 | Hush (Ulgu) (sort) | Winds of Magic (EN), PDF p. 111 (pas de folio) | explicite | AoE (Willpower Bonus yards) | Willpower Bonus minutes | Zone | « You create a sound dampening aura of Ulgu which moves with the target. »<br>La cible peut être un objet, qu’on ramasse ensuite : la zone suit alors son porteur. |
| WH4-05 | Rod of Corruption (Lord Skrolk) (objet) | Lustria (EN), p. 63 (PDF 63) | centré, mouvement non dit | 3 yards | — | Zone | « Any creature who comes within 3 yards of a Character bearing the Rod of Corruption enters an area filled with pestilential miasma. »<br>Aura d’un objet porté ; rester plus de 3 Rounds expose à une maladie. |
| WH4-06 | Silence (sort d’Arcane révisé) (sort) | Winds of Magic (EN), p. 27 (PDF 27) | centré, mouvement non dit | AoE (Willpower Bonus Yards) | Willpower Bonus minutes | Zone | « You create a zone around you through which no noise can travel. »<br>« Autour de vous », mais le texte ne dit pas si la zone suit. |
| WH4-07 | Bouclier anti-flèches (sort d’Arcane) (sort) | Livre de base (FR), p. 243 (PDF 245) | ni centré ni suivi dits | ZdE (Bonus de Force Mentale) mètres | (Bonus de Force Mentale) Rounds | Zone | « Tous les projectiles constitués de matière organique, comme des flèches en bois, sont automatiquement détruits s’ils entrent dans la Zone d’Effet »<br>Portée « Vous » et ZdE : même cas que Dôme, Protection de Phâ, Ironie du Destin, Sang de la Terre. Le livre ne dit ni « centré » ni « suit ». |
| WH4-08 | Vol du Destin (Ghur) (sort) | Livre de base (FR), p. 246 (PDF 248) | zone déplacée à part | ZdE (Bonus de Force Mentale) mètres | (Bonus de Force Mentale) Rounds | Ténèbres + Zone | « Pour votre Action, vous pouvez effectuer un Test d’Emprise sur les animaux Accessible (+20) pour déplacer la volée sur une autre cible à portée. »<br>Zone mobile qu’on déplace par une Action, non attachée : les gabarits déplaçables existants la couvrent déjà. |
| WH4-09 | Body of Fire (Aqshy) (sort) | Winds of Magic (EN), p. 134 (PDF 134) | aucune zone | — | Toughness Bonus minutes | Porteur seul | « Targets attempting to grab or grapple you suffer 8 + SL Damage »<br>Dégâts au contact sans zone sur la carte : l’effet tient au pion lui-même. Même cas que Bouclier céruléen (livre de base FR p. 246). |
| WH4-R1 | Règle : la Zone d’Effet est un diamètre (règle) | Livre de base (FR), p. 239 (PDF 241) | règle | — | — | — | « Les Sorts marqués ZdE (Zone d’Effet) affectent tous les individus à l’intérieur de ce diamètre. »<br>⚠ Le livre FR parle de diamètre là où la plupart des sorts écrivent « ZdE (X) mètres ». La carte prend un rayon : la conversion revient à l’outil MJ. |

### Imperium Maledictum

| Id | Élément | Livre, page | Suivi | Rayon | Durée | Famille | Citation |
|---|---|---|---|---|---|---|---|
| IM-R1 | Règle : cible « Your Zone » (règle) | Core Rulebook (EN), p. 166 (PDF 166) | règle | — | — | — | « the effect applies to the Zone you are currently in and moves with you if its effect has a duration longer than instant »<br>Imperium raisonne en Zones abstraites, pas en mètres : la taille d’une Zone en cases est à décider. |
| IM-01 | Nightshroud (pouvoir psychique) (pouvoir psychique) | Core Rulebook (EN), p. 183 (PDF 183) | explicite | Your Zone | Sustained | Ténèbres | « Until the start of your next turn, your Zone becomes Heavily Obscured. »<br>Suit le psyker par la règle IM-R1. Le psyker et ses alliés voient au travers. |

### L’Ombre du Seigneur Démon

| Id | Élément | Livre, page | Suivi | Rayon | Durée | Famille | Citation |
|---|---|---|---|---|---|---|---|
| OSD-01 | Éclat sanctifié (Maître paladin) (talent) | L’Ombre du Seigneur Démon (livre de base), p. 72 (PDF 74) | explicite | deux fois votre Puissance en mètres | 1 min | Lumière + Zone | « Cette lumière se déplace avec vous et reste centrée sur le point choisi dans votre espace. »<br>Démons, diables, fées, esprits et morts-vivants affaiblis tant qu’ils restent dans la lumière. |
| OSD-02 | Éclat intérieur (Astromancien) (talent) | L’Ombre du Seigneur Démon (livre de base), p. 80 (PDF 82) | explicite | votre Puissance en mètres | 1 min | Lumière | « Cette lumière se déplace avec vous, en restant centrée sur le point désigné, et dure 1 min »<br>Aura aveuglante (niveau 10) : test de Force à 1 m quand on l’active. |
| OSD-03 | Ténèbres (sort d’Ombre) (sort) | L’Ombre du Seigneur Démon (livre de base), p. 137 (PDF 139) | explicite | 5 m | 1 min | Ténèbres | « Si vous lancez ce sort sur un objet que vous touchez, la zone de ténèbres se déplace avec lui. »<br>Ténèbres qui bloquent toute vision non magique ; suspendues si l’objet est couvert. |
| OSD-04 | Source de vie (sort de Vie) (sort) | L’Ombre du Seigneur Démon (livre de base), p. 150 (PDF 152) | explicite | 2 m | 1 min | Zone | « Des énergies curatives se répandent dans la zone d’effet qui se déplace avec vous pendant la durée du sort. » |
| OSD-05 | Festivité démentielle (sort de Féérie) (sort) | Secrets du Seigneur Démon, p. 45 (PDF 47) | explicite | 1,5 m | 1 min | Zone | « Une odeur de vin emplit une sphère de 1,5 m de rayon centrée sur vous et se déplace avec vous » |
| OSD-06 | Présence fatale (Entropiste) (talent) | Compagnon du Seigneur Démon, p. 25 (PDF 27) | explicite | rang du sort plus 1 (mètres) | 1 round | Zone | « Le champ dure 1 round et il se déplace avec vous »<br>+1d6 dégâts à toute créature vivante de la sphère qui subit des dégâts. |
| OSD-07 | Coup pour coup (sort d’Ordre) (sort) | Compagnon du Seigneur Démon, p. 94 (PDF 96) | explicite | 3 m | 1 min | Zone | « La zone d’effet se déplace avec vous en restant centrée sur un point dans l’espace que vous occupez. » |
| OSD-08 | Disque de vent (sort de l’Air) (sort) | Philosophie occulte, p. 13 (PDF 15) | explicite | — | 1 min | Porteur seul | « Un mince disque de vent tourbillonne autour de vous, se déplaçant avec vous pendant toute la durée du sort. »<br>Pas de rayon : l’effet porte sur le lanceur (Défense). |
| OSD-09 | Nuée de projectiles (sort Arcanique) (sort) | Philosophie occulte, p. 26 (PDF 28) | explicite | votre espace | 1 h | Ténèbres | « Elles se déplacent avec vous et obscurcissent partiellement votre espace. »<br>Obscurcissement limité à l’espace du porteur (son emprise). |
| OSD-10 | Chant de séduction (sort de Chant) (sort) | Philosophie occulte, p. 30 (PDF 32) | explicite | 20 m | Concentration, jusqu’à 1 min | Zone | « Si vous vous déplacez, la zone se déplace avec vous et reste centrée sur un point de votre espace. »<br>Test de Volonté pour toute créature présente au lancer ou qui entre. |
| OSD-11 | Chœur céleste (sort de Chant) (sort) | Philosophie occulte, p. 31 (PDF 33) | explicite | 20 m | Concentration, jusqu’à 1 h | Lumière + Zone | « tandis que la lumière du soleil remplit la zone, se déplaçant avec vous et restant centrée sur un point de votre espace » |
| OSD-12 | Antilumière (sort de Démence) (sort) | Philosophie occulte, p. 43 (PDF 45) | explicite | 10 m | 1 h | Lumière | « Cette zone se déplace avec vous et reste centrée sur vous. »<br>⚠ Lumière perçue seulement par le lanceur et jusqu’à dix créatures désignées : une zone que tous ne voient pas. |
| OSD-13 | Couleurs dérangeantes (sort de Démence) (sort) | Philosophie occulte, p. 44 (PDF 46) | explicite | 3 m | 1 min | Lumière | « Chacune émet donc de la lumière dans un rayon de 3 m pendant la durée du sort. La lumière se déplace avec les cibles. »<br>Jusqu’à trois zones à la fois, attachées aux cibles et non au lanceur. |
| OSD-14 | Chant des perdus (sort de Démence) (sort) | Philosophie occulte, p. 45 (PDF 47) | explicite | 5 m | Concentration, jusqu’à 1 min | Zone | « remplissant la zone d’un vacarme démentiel qui se déplace avec vous et reste centré sur un point de votre espace »<br>2d6 dégâts et 1d3 Folie au lancer et à chaque concentration. |
| OSD-15 | Linceul funéraire (sort de Nécromancie) (sort) | Philosophie occulte, p. 85 (PDF 87) | centré, mouvement non dit | votre espace ; cri à 3 m | 1 min | Ténèbres + Zone | « Des ombres apparaissent et se rassemblent autour de vous, vous obscurcissant partiellement pour la durée du sort. »<br>Cri strident : test de Volonté à 3 m autour du lanceur, une fois par round. |
| OSD-16 | Esprits protégés (sort de Télépathie) (sort) | Philosophie occulte, p. 112 (PDF 114) | explicite | 5 m | 10 min | Zone | « La zone se déplace avec vous, en restant centrée sur un point de votre espace. » |
| OSD-17 | Plier l’espace (sort de Téléportation) (sort) | Philosophie occulte, p. 114 (PDF 116) | explicite | 10 m | 1 min | Zone | « La zone se déplace avec vous, tout en restant centrée sur un point de votre espace. » |
| OSD-18 | Icône des ténèbres (Dégénéré) (talent) | Philosophie occulte, p. 174 (PDF 176) | centré, mouvement non dit | votre espace | rang du sort + 1 rounds | Ténèbres | « les ténèbres tourbillonnent autour de vous et vous obscurcissent fortement pendant un nombre de rounds égal au rang du sort + 1 »<br>Le porteur voit normalement à travers. |
| OSD-19 | Rassembler les ombres (Ombre) (talent) | Philosophie occulte, p. 184 (PDF 186) | explicite | votre espace | 1 + rang du sort rounds | Ténèbres | « les ténèbres se rassemblent autour de vous et se déplacent avec vous pendant un nombre de rounds »<br>Obscurcit totalement l’espace du porteur, sauf vision véritable. |
| OSD-20 | Corps enflammé (Tison) (talent) | Philosophie occulte, p. 186 (PDF 188) | centré, mouvement non dit | lumière 5 m ; dégâts à 1 m | Puissance rounds | Lumière | « des flammes enveloppent votre corps pendant un nombre de rounds égal à votre valeur de Puissance »<br>Le cas « feu au contact » : un attaquant de mêlée à moins de 1 m qui touche subit 1d6 dégâts (2d6 au niveau 10). |
| OSD-21 | Forme ardente (génie des flammes) (trait de créature) | L’Ombre du Seigneur Démon (livre de base), p. 235 (PDF 237) | centré, mouvement non dit | 10 m | — | Lumière | « il flamboie légèrement et illumine une zone de 10 m autour de lui. » |
| OSD-22 | Aura enflammée (éfrit) (trait de créature) | Secrets du Seigneur Démon, p. 127 (PDF 129) | centré, mouvement non dit | 10 m | — | Lumière | « Un éfrit brûle d’un vif éclat et illumine une zone de 10 m autour de lui. »<br>Même trait chez le séraphin (même livre, page PDF 132). |
| OSD-23 | Traînée de feu (séraphin) (trait de créature) | Secrets du Seigneur Démon, p. 130 (PDF 132) | traînée | cases quittées | jusqu’à la fin du round | Ténèbres + Zone | « il noie chaque espace de 2 m qu’il quitte dans un torrent de feu qui perdure jusqu’à la fin du round. »<br>Pas une zone qui suit : des cases laissées derrière soi. Variante à part. |
| OSD-24 | Nuée de mouches (zéboul) (trait de créature) | Secrets du Seigneur Démon, p. 132 (PDF 134) | centré, mouvement non dit | 2 m | 1 round | Ténèbres | « Un essaim de mouches jaillit des parties intimes du zéboul et se répand sur 2 m tout autour de lui. »<br>Zone partiellement obscurcie ; le texte ne dit pas si elle suit pendant ce round. |

### L’Appel de Cthulhu 7e

| Id | Élément | Livre, page | Suivi | Rayon | Durée | Famille | Citation |
|---|---|---|---|---|---|---|---|
| CoC-01 | Cthugha (incendie) (créature) | Livre du Gardien, p. 318 (PDF 320) | centré, mouvement non dit | 2D10 x20 mètres de diamètre | — | Zone | « Vaguement circulaire, la zone d’effet fait 2D10 x20 mètres de diamètre. »<br>« brûlant et incendiant tout autour de lui » ; test de CON chaque round. |
| CoC-02 | Hastur (créature) | Livre du Gardien, p. 324 (PDF 326) | centré, mouvement non dit | 20 mètres | — | Zone | « En sa présence, chaque round, trois personnes dans un rayon de 20 mètres autour de lui doivent réussir un test d’Esquive » |
| CoC-03 | Gnoph-Keh (blizzard) (créature) | Malleus Monstrorum, p. 43 (PDF 45) | centré, mouvement non dit | cent mètres | 1 point de magie par heure | Ténèbres | « Un Gnoph-Keh a le pouvoir d’invoquer un petit blizzard autour de lui, restreignant la visibilité à un maximum de trois mètres. »<br>Visibilité réduite à 3 m dans la zone : la vision des pions est bornée, pas annulée. |
| CoC-04 | Gnophkehs (blizzard) (créature) | Malleus Monstrorum, p. 158 (PDF 160) | centré, mouvement non dit | trente mètres de diamètre | — | Ténèbres | « Cette tempête subite fait rage sur une zone d’environ trente mètres de diamètre autour du Grand Ancien et restreint la visibilité à moins d’un mètre. » |
