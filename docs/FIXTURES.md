# FIXTURES — jeux de données de test

> Objectif : rendre les pièges du format UVTT **détectables par test** plutôt que
> découvrables en séance. Le piège des unités de case, en particulier, ne se voit pas à la
> lecture du code — seulement sur une donnée dont on connaît la réponse attendue.

---

## 1. Réserve à lire d'abord

Les fixtures décrites ici sont **synthétiques** : générées par script, donc reproductibles
et versionnables sans commiter de gros binaires.

**Elles ne remplacent pas un vrai export.** Un `.uvtt` produit par Dungeondraft contient des
irrégularités qu'aucune fixture synthétique ne reproduit : polylignes de murs ouvertes ou
dégénérées, portails à cheval sur deux cloisons, `map_origin` non entier, cloisons
manquantes, listes de lumières vides, variantes de casse dans les clés.

> ⛔ **Révisé le 01/10/2026** : l'export versionné de référence vit désormais dans
> `fixtures/exports/`, et non plus dans `maps/` — le pool du mainteneur, qui l'a supprimé. Voir
> §2bis. Le paragraphe ci-dessous garde l'histoire du garde-fou, qui reste valable.

**Le parsing réel est désormais validé partout, y compris en CI — corrigé le 06/08/2026.**
`tests/realUvtt.test.mjs` parse à chaque `test:unit` les exports réels **versionnés** de `maps/`,
soit `manoir-rdc.uvtt` et `testbig150.dd2vtt`. Coût mesuré : environ 260 ms pour 27 Mo, sur les
deux.

⭐ **Ce paragraphe disait l'inverse pendant dix jours, et il avait raison de le dire.** Le test ne
regardait que `fixtures/real/`, un dossier **ignoré par git** — les cartes peuvent être sous licence
tierce. Il s'ignorait donc sur tout dépôt fraîchement cloné et en intégration continue : la
garantie ne tenait que sur la machine où un export avait été déposé à la main le 28/07/2026. La
phrase « tant qu'il s'ignore, le parsing UVTT n'est validé qu'en théorie » était donc vraie, écrite
noir sur blanc, et personne ne l'a lue comme une alarme. Le dépôt versionnait pourtant de vrais
exports dans `maps/` : le test regardait au seul endroit où rien ne l'est.

`fixtures/real/` reste lu **en plus**, pour les exports privés que le mainteneur veut éprouver sans
les publier. Y déposer un fichier ajoute une fixture, ne remplace rien.

⛔ **Un `skip` n'est pas un échec, et c'est ce qui a permis au trou de durer.** Un second test,
qui ne s'ignore jamais, affirme qu'au moins un export versionné a été trouvé : si la découverte se
casse — extensions renommées, dossier déplacé, exports retirés de `maps/` —, la porte devient
**rouge** au lieu de redevenir silencieusement inoffensive. Ne pas retirer ce garde-fou en le
prenant pour une redondance.

Ce qu'il vérifie, au-delà du simple « ça ne lève pas » : les coordonnées de murs restent dans
les bornes de `map_size` (une conversion accidentelle en pixels donnerait des valeurs cent fois
plus grandes), chaque portail conserve ses deux extrémités et son état, et l'ensemble constitue
une campagne acceptée par `validateCampaign`.

**Profil de l'export de référence**, relevé pour dimensionner les mesures de `diag.html` :

| Grandeur | Valeur |
|---|---|
| Dimensions | 48 × 45 cases, 140 px/case (6720 × 6300 px) |
| Murs | 124 polylignes de 2 points, toutes à coordonnées entières |
| Portails | 37, tous `closed` |
| Lumières | **0** — la liste vide annoncée ci-dessus |
| `grid_type` | **absent** — d'où le carré par défaut de T-10 |
| `environment` | `baked_lighting: false`, `ambient_light: "00000000"` (RGBA 8 chiffres, non exploité au lot 1a) |

`fixtures/real/` est dans `.gitignore` si les cartes sont sous licence ; sinon commité.

**Corpus déposé le 29/07/2026 au soir.** Le dossier contient 13 exports Dungeondraft réels
en `.dd2vtt` (~97 Mo), les douze du corpus d'analyse plus un export de référence à 150 ppg.
`realUvtt.test.mjs` les parse tous : le test s'exécute donc réellement, et non plus en
s'auto-ignorant. Trois points à connaître :

- **Ces fichiers ne sont pas reconstituables** — le mainteneur ne peut pas les ré-exporter.
  Ne pas les supprimer en nettoyant. Ils ne sont pas suivis par git, donc aucune
  récupération n'est possible.
- Ils sont en `.dd2vtt`, pas en `.uvtt`. Le test reconnaît les trois extensions du format
  via `isSupportedSource()` (`scripts/prepare-maps.mjs`), source unique de cette décision.
- Ne pas les utiliser comme fixtures de tests unitaires : ils pèsent de 1,6 à 9 Mo et
  ralentiraient une suite qui tient aujourd'hui sous 2 s. Pour un cas de test, copier
  `fixtures/synthetic/minimal.uvtt` sous l'extension voulue.

---

## 2. Arborescence

```
fixtures/
├─ synthetic/
│  ├─ minimal.uvtt              1 pièce, 1 porte, 1 lumière — cas nominal
│  ├─ baked-lighting.uvtt       environment.baked_lighting = true
│  ├─ offset-origin.uvtt        map_origin non nul — piège d'alignement
│  └─ no-geometry.uvtt          aucun mur, aucune lumière — équivalent image simple
├─ expected/
│  ├─ minimal.json              sortie attendue de parseUvtt()
│  ├─ baked-lighting.json
│  ├─ offset-origin.json
│  └─ no-geometry.json
├─ images/
│  ├─ checker-10x8.png          damier généré, 1 case = 1 carreau
│  ├─ seconde-image.webp        image quelconque de 3 Ko, figée (C-12) : « une autre image »
│  │                            des e2e de remplacement d'étage
│  └─ pion-goblin.webp          copie figée de maps/tokens/goblin.webp (I-7 : les images de pions
│                               sont hors de git) pour le fabricant de pions de l'outil local
├─ scenes/                      copies FIGÉES de scènes publiées (C-12, cf. §2bis)
│  ├─ catalog.json              catalogue de test : les trois scènes ci-dessous, sceneUrl
│  │                            vers ce dossier, vignettes vers maps/minimal.webp
│  ├─ manoir-rdc.scene.json     131 murs, 40 portes, 0 lumière — R-01 (1409 arêtes), R2-01,
│  │                            R3, L-10, banc des arêtes bloquées
│  ├─ testnoncuite.scene.json   29 lumières — l'autre côté de l'écart de diag §10
│  └─ testvideo-3.scene.json    étage à fond animé — débordement du panneau MJ
├─ exports/
│  └─ manoir-rdc.uvtt           vrai export Dungeondraft (4,8 Mo), figé : garde-fou de
│                               realUvtt.test.mjs et plafonds de uvtt.test.mjs
├─ videos/
│  └─ diag-court.webm           VP9 320×216, 10 s, 149 Ko, enregistrée par Chromium —
│                               servie à la place de testvideo-3.webm par diagVideo §7bis
└─ real/                        13 exports .dd2vtt réels, NON RECONSTITUABLES (cf. §1)
```

## 2bis. ⛔ Aucun test ne lit le pool `maps/`

`maps/` est le **pool du mainteneur** : il y dépose et y supprime des cartes depuis l'outil de
préparation. Le 01/10/2026, sa suppression de `manoir-rdc` a fait rougir quatre unitaires qui la
lisaient comme une fixture — pour une raison qui n'était pas un défaut. Sa consigne : « il faut
vraiment que tu arrêtes de baser des tests sur des maps du pool, parce qu'elles sont toutes
susceptibles d'être supprimées un jour ».

D'où la règle : **un test lit `fixtures/`, ou intercepte la requête** (route Playwright). Les
fichiers de `scenes/`, `exports/` et `videos/` ont été repris de l'historique git le jour même ;
ils ne sont **pas régénérés** et ne suivent plus les cartes dont ils viennent — c'est voulu, une
fixture qui bouge avec le pool n'en est pas une.

Exceptions assumées, parce qu'elles ne sont pas des cartes : `maps/minimal.json` et
`maps/minimal.webp`, fixtures historiques versionnées sous `maps/`. L'ancien `maps/tokens/goblin.webp`
n'est plus suivi par git : sa copie figée est `fixtures/images/pion-goblin.webp`.
`tests/sitePackage.test.mjs` lit aussi le vrai `maps/catalog.json`, et c'est son sujet : il vérifie
que le paquet publié contient tout ce que le catalogue publié référence.

`maps/` reste lu **en plus** par `realUvtt.test.mjs` et par le test des plafonds de `uvtt.test.mjs`,
pour éprouver ce que le pool contient ce jour-là — jamais comme garantie.

---

## 3. `scripts/make-fixture.mjs`

Génère `fixtures/synthetic/*` et `fixtures/images/*`. Node pur, cross-platform, aucune
dépendance hors de celles de `STACK.md`.

**Contrat :**

- Produit un PNG de damier **réellement encodé** (pas de base64 inventé), 10×8 cases à
  64 px/case, un carreau clair et un carreau foncé alternés. Le damier rend les erreurs
  d'alignement de grille immédiatement visibles à l'œil sur une capture.
- Encode ce PNG en base64 dans le champ `image` de chaque `.uvtt`.
- Écrit les `.uvtt` **et** les `expected/*.json` correspondants, pour qu'ils ne puissent pas
  diverger.
- Idempotent : deux exécutions produisent des fichiers identiques octet pour octet
  (aucun horodatage, aucun aléa).

**Commande :** `node scripts/make-fixture.mjs`

---

## 4. `minimal.uvtt` — cas nominal

Une pièce de 6×4 cases dans une carte de 10×8, une porte sur le mur nord, une lumière au
centre.

```json
{
  "format": 0.3,
  "resolution": {
    "map_origin": { "x": 0, "y": 0 },
    "map_size":   { "x": 10, "y": 8 },
    "pixels_per_grid": 64
  },
  "line_of_sight": [
    [ {"x":2,"y":2}, {"x":8,"y":2}, {"x":8,"y":6}, {"x":2,"y":6}, {"x":2,"y":2} ]
  ],
  "objects_line_of_sight": [],
  "portals": [
    {
      "position": { "x": 5, "y": 2 },
      "bounds": [ {"x":4.5,"y":2}, {"x":5.5,"y":2} ],
      "rotation": 0, "closed": true, "freestanding": false
    }
  ],
  "environment": { "baked_lighting": false, "ambient_light": "ffffffff" },
  "lights": [
    { "position": {"x":5,"y":4}, "range": 3, "intensity": 1,
      "color": "ffffffff", "shadows": true }
  ],
  "image": "<PNG base64 — damier 640×512>"
}
```

### Ce que `expected/minimal.json` doit vérifier

C'est ici que se joue la valeur de la fixture. Les assertions portent sur les **pièges**,
pas sur la recopie des champs.

| Assertion | Pourquoi c'est le piège |
|---|---|
| `level.walls[0][1]` vaut `{a:8, b:2}` — **pas** `{a:512, b:128}` | Les coordonnées UVTT sont en **unités de case**. Toute multiplication par `pixels_per_grid` à l'import est le bug n°1. |
| `level.pxPerCell === 64` | Vient de `pixels_per_grid`, seul champ en pixels. |
| `level.widthCells === 10`, `heightCells === 8` | `map_size` est en cases. |
| `level.grid.type === 'square'` | Le format n'a **aucun** champ de topologie. Défaut imposé. |
| `level.portals[0].closed === true` | État initial préservé. |
| `level.ambient.baked === false` | Lu depuis `environment.baked_lighting`. |
| `level.lights[0].range === 3` | En cases, pas en pixels. |
| Aucune propriété `x`/`y` sur une cellule | `CONVENTIONS.md` §2 — les cellules sont `{a,b}`. |

---

## 5. `baked-lighting.uvtt`

Identique à `minimal`, avec `environment.baked_lighting: true`.

**Attendu :** `level.ambient.baked === true`, et `parseUvtt` retourne un avertissement
exploitable par l'interface MJ. Sans cette détection, le curseur jour/nuit se cumule à
l'éclairage déjà cuit dans l'image et le rendu est sale.

---

## 6. `offset-origin.uvtt` — le piège d'alignement

`map_origin: { x: 1.5, y: 0.5 }`, le reste identique à `minimal`.

**Attendu :** l'offset de grille dérive de `map_origin` et **non** d'un champ d'offset —
lequel n'existe pas dans le format. Une case de coordonnée `{a:0,b:0}` ne tombe donc pas
sur le pixel `(0,0)` de l'image.

**Assertion clé :** `grid.pointFromCell({a:0,b:0})` retourne le centre attendu compte tenu
de l'origine décalée. Un import qui ignore `map_origin` passe `minimal` et échoue ici — c'est
précisément la raison d'être de cette fixture.

---

## 7. `no-geometry.uvtt`

`line_of_sight: []`, `portals: []`, `lights: []`.

**Attendu :** import réussi produisant un étage jouable **sans** lignes de vue. C'est le cas
équivalent à la source B (image simple calibrée, §5.1 du cahier des charges) et un palier
volontairement valide — pas une erreur à rejeter.

---

## 8. Fixture de grille pour le test de calibration

`calibrateFromRect` se teste sans image, sur des nombres seuls :

| Entrée | Sortie attendue |
|---|---|
| `rectPx: {w:700}`, `cellsWide: 5` | `pxPerCell === 140` |
| rectangle démarrant à `x:30` avec `pxPerCell:140` | `offsetX === 30` |
| `imageSize: {w:1400,h:1120}`, `pxPerCell:140` | `widthCells === 10`, `heightCells === 8` |

Le damier `checker-10x8.png` sert au contrôle visuel : après calibration, chaque carreau
doit coïncider exactement avec une case. Un décalage d'un demi-carreau se voit
immédiatement sur une capture Playwright, là où aucune assertion numérique ne l'aurait
signalé.

---

## 9. Ce que les fixtures ne couvrent pas

À vérifier à la main, faute de pouvoir être automatisé ici :

- Tenue à 30 fps sous cast actif sur la Tab S9 FE.
- `MAX_TEXTURE_SIZE` réel de la tablette.
- Comportement thermique sur 45 minutes.
- Latence Firebase réelle depuis le réseau de la table.
- Lisibilité à distance sur la TV.

Ces points appartiennent au mainteneur. Aucun test, et aucun modèle, ne peut les cocher.
