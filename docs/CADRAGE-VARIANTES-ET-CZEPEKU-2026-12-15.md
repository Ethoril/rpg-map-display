# Cadrage — Variantes à la volée, Multi-étages empilés & pack Czepeku Fantasy

**Date** : 15 décembre 2026 (v2 — amendé après contre-revue croisée et vérifications code)  
**Statut** : Arbitré le 15 décembre 2026 (D1 à D7 tranchés — voir `docs/QUESTIONS-EN-ATTENTE.md` §J) ; **Lot 1 en cours**.  
**Documents de référence** : `CLAUDE.md`, `docs/CONVENTIONS.md`, `docs/ARCHITECTURE.md`, `docs/CAHIER-DES-CHARGES.md` §7, `docs/QUESTIONS-EN-ATTENTE.md` (section I), `docs/CADRAGE-CATALOGUE-EXTERNE-2026-12-07.md`.

---

## 1. Contexte et données mesurées

L'archive complète **Czepeku Fantasy Maps** a été récupérée et auditée sur `G:\maps\czepeku_fantasy\` (`audit.mjs` : 0 erreur, 422/422 packs intacts).

| Actif dans `G:\maps\czepeku_fantasy\` | Volume mesuré | Détails clés |
|---|---|---|
| Packs de cartes | **422** | 13 sans `.uvtt` ; **83** multi-étages / multi-stades : **70** partagent exactement les mêmes `map_size`, `map_origin` et `pixels_per_grid` (candidats à l'empilement, cadrage visuel à vérifier à la préparation), **13** ont des grilles différentes ; **10** paires sœurs (`*-interior`) |
| Archives Gridless `.zip` | **54,55 Go** (**9 320** fichiers image) | ⚠ 19 packs contiennent des `.png` (356 fichiers) : la majorité sont de vraies cartes (vaisseaux/trains/cartes complètes sans `.jpeg`), et **5 packs** (`heart-of-the-village`, `riverside-mill`, `arcane-clocktower`, `fortress-prison`, `lakeside-respite` — **22 fichiers**) fournissent déjà des **découpes d'étages transparentes natives** (`*_Tile.png`, `*_Transparent.png`, `*_No_Bg.png`, même résolution que la carte complète) |
| Fichiers Roll20 `.uvtt` (v0.3) | **1 144** (**6,10 Go** base64 ≈ 4,51 Go WebP) | Répartition : 13 (0), 61 (1), 113 (2), 136 (3), 61 (4), 23 (5), 15 (6) ; **2** UVTT amont avec 2 lumières hors-cadre (`riverwood-toll-castle/interior-day.uvtt`, `antlion-canyon/bandit-camp-day.uvtt`) |
| Fonds animés `WebM HD` | **150** (**0,41 Go**) sur **70** cartes | Tous validés par `videoProbe.mjs` (0 avertissement, sous le plafond VP9 5.2 de 8,91 Mpx) |
| **Total brut archivé sur `G:`** | **61,07 Go** | `C:` préservé (> 14 Go libres) |

### Chiffrage stockage Cloudflare R2 (`cartes.ethoril.party`)

> [!IMPORTANT]
> Le palier gratuit Cloudflare R2 (**10 Go-mois**) plafonne le **stockage total cumulé**, pas le débit d'upload mensuel (upload et egress gratuits). Avec la mise à jour tarifaire Cloudflare R2 annoncée pour 2027 (**0,0185 \$ / Go-mois** en R2 Standard au lieu de 0,015 \$, effectif au 1er janv. 2027 pour les nouveaux comptes / 15 mars 2027 pour les comptes existants), seul le **volume total stocké** détermine la facture mensuelle.

Estimations calibrées sur un ratio empirique mesuré WebP/JPEG = **0,77** (sur 8 packs réels) + **0,41 Go** pour les 150 WebM HD (en supposant les 10 Go-mois gratuits disponibles) :

| Scénario embarqué | Niveaux / médias | Taille estimée (WebP + WebM) | Coût R2 mensuel (tarif 2027) |
|---|---|---|---|
| **S1 — Primaires seules** (1 par carte) | 422 + 150 WebM | **~2,26 Go** | **0 €/mois** |
| **S2 — Primaires + vrais étages** | ~557 étages + 150 WebM | **~2,67 Go** | **0 €/mois** |
| **S3 — Tous les UVTT (étages + variantes structurelles)** | 1 157 + 150 WebM | **~5,01 Go** | **0 €/mois** (tient dans les 10 Go gratuits) |
| **S4 — Intégralité des 9 320 variantes (WebP q80)** | 9 320 + 150 WebM | **~27,7 Go** | **~0,33 \$/mois** |
| **S5 — Intégralité des 9 320 variantes (WebP q90, défaut `resample.mjs`)** | 9 320 + 150 WebM | **~42,4 Go** | **~0,60 \$/mois** |

**Stratégie retenue** : valider d'abord sur un **pilote réel de 1 carte (`heart-of-the-village`)** sur PC MJ + **Galaxy Tab S9 FE** (y compris test à l'aveugle **q80 vs q90** sur tablette et TV), puis tout préparer en local sur `G:` avant de décider quoi pousser sur R2.

---

## 2. Chantier A — Pipeline local sur `G:` (pilote, multi-étages, liaisons, parcours tablette)

### 2.1 Format de sortie et script de préparation

Aujourd'hui, `scripts/prepare-pack.mjs` (lot L4) ne gère que des images plates sans géométrie (`walls: []`, `portals: []`, `lights: []`, `levelCount: 1`, `animated: false`). À l'inverse, `scripts/prepare-maps.mjs` gère `.uvtt`, multi-étages (`rangEtageDepuisNom`), posters WebM (`scripts/extract-poster.mjs`), vérification vidéo (`scripts/videoProbe.mjs`) et rééchantillonnage (`scripts/resample.mjs`), mais écrit dans `maps/` du dépôt.

**Objectif** : produire un pack autonome dans `G:\maps_dist\czepeku_fantasy\` au **format exact des packs externes** (`catalog.json`, `.scene.json`, `.webp`, `.thumb.webp`, `.webm`, chemins opaques 24 hex — I-5), directement testable en local puis poussable sur R2 via `rclone`.

### 2.2 Groupement multi-étages, variantes et garde-fous

Exemple pilote — `heart-of-the-village` :
- **3 vrais étages** (`levels[]`) : `interior-floor-01-day` (**rez-de-chaussée**, base de la pile : cour comprise, toits retirés, portes extérieures), `interior-floor-02-day`, `interior-floor-03-day`. La vue `original-day` (village avec ses toits) **n'est pas un étage** : elle et ses habillages sont des variantes `toits-…` du rez-de-chaussée (arbitrage J-8 du 15/12/2026, `QUESTIONS-EN-ATTENTE.md` §J).
- **Variantes animées** par étage : `original-day-HD.webm`, `original-night-HD.webm`, `interior-floor-01-day-HD.webm`, etc.
- **Variantes visuelles ZIP** (Jour/Nuit/Pluie/Hiver/Feu/Massacre…) rattachées par préfixe normalisé ; les découpes transparentes (`*_Tile.png`, `*_Transparent.png`, `*_No_Bg.png`) ne sont **pas** mélangées aux variantes plein cadre mais rattachées comme `cutoutImageUrl` pour le mode empilé (Chantier C).
- **10 paires de packs sœurs** (`shoguns-castle` + `shoguns-castle-interior`, etc.) regroupables via le manifeste source du pack (`G:\maps\czepeku_fantasy\_manifest.json`).

**Garde-fous normatifs (`CLAUDE.md`, `CONVENTIONS.md`, `I-3`)** :
1. **13 cartes sans `.uvtt`** : jamais d'échelle devinée en silence ; pré-remplissage depuis le nom du ZIP (`33x46`) soumis à validation explicite dans le manifeste (I-3).
2. **2 UVTT avec lumières hors-cadre** : option explicite de filtrage/bornage tracée dans le rapport de build, jamais silencieuse.
3. **Budget disque** : aucun fichier temporaire sur `C:` (travail dans `G:\maps_dist\_tmp\`).

### 2.3 Liaisons inter-étages (`links[]`) et survie aux régénérations

> [!WARNING]
> Les `.uvtt` v0.3 ne contiennent aucune donnée d'escalier. De plus, l'éditeur de liaisons actuel (`scripts/prepare-server.mjs:613`) écrit uniquement dans `maps/<sceneId>.links.json` du dépôt.

- **Règle retenue** : les liaisons restent **posées à la main** (uniquement sur les cartes jouées) et leurs coordonnées sont **conservées dans le manifeste source du pack** (sur `G:`, ex. `_links/<pack>.json` ou `_manifest.json`) afin de survivre à toute régénération de `G:\maps_dist\`.
- Pas d'injection automatique silencieuse (un `Link` est une case entière `Cell { a, b }` : deviner risquerait de téléporter un pion dans un mur).

### 2.4 Pièges du test local sur PC et tablette (Tab S9 FE)

Trois verrous vérifiés dans le dépôt :
1. **`isPersistableAssetUrl()` (`js/core/schema.js:718-735`) refuse `http://...`** : seules les URLs `https://...` et les chemins relatifs au site sont acceptés.
2. **`resolveCatalogUrls()` (`js/import/catalog.js:283,467`) et `resoudreUrlsScene()` (`js/ui/gm/sceneLibrary.js:195,249`)** ne résolvent les chemins relatifs contre le catalogue/scène que si leur URL commence par `https://`.
3. **`scripts/prepare-server.mjs:792` n'écoute que sur `127.0.0.1`** : suffisant pour vérifier le pack sur le PC, **inaccessible depuis la Galaxy Tab S9 FE**.

**Parcours de recette recommandé pour le pilote sur PC + Tab S9 FE** :
- Servir **l'application ET le pack monté en lecture seule depuis la même origine** via un serveur statique lecture seule sur le réseau local (avec une session de test dédiée, sans toucher `scripts/serve.mjs` des tests Playwright ni exposer `prepare-server.mjs` qui a des routes d'écriture).
- ⚠ Si la recette passe par **Firebase Auth réel** (domaines autorisés HTTPS), garder aussi la possibilité de pousser la seule carte pilote `heart-of-the-village` (~25 Mo) sur R2 (`cartes.ethoril.party`) pour valider le parcours complet avec jeton `accesPacks.js` sur la tablette.

---

## 3. Chantier B — Variantes à la volée dans `rpg-map-display`

### 3.1 Périmètre strict de la V1 (visuel pur, sans effet de bord sur la vision)

Distinct de `level.replace` (UX-13, qui vide murs/lumières, renvoie les pions en réserve et réinitialise le fog), le changement de variante V1 préserve intégralement **pions, brouillard exploré, vision, gabarits, traits MJ, liaisons et caméra**.

> [!IMPORTANT]
> **`ambient` est volontairement EXCLU de la V1** (`js/render/layers/fogLayer.js:99-100`). Dans le moteur, `Number(level.ambient?.level) > 0` pilote le calcul de vision : changer `ambient` dans une bascule présentée comme purement visuelle pourrait soudainement révéler des cases ou faire disparaître des pions aux joueurs.

### 3.2 Modèle de données proposé (100 % rétrocompatible)

```js
/**
 * @typedef {Object} LevelVariant
 * @property {string} id              // identifiant stable dans l'étage (ex. "original-day", "night", "day-webm")
 * @property {string} label           // libellé clair affiché au MJ (ex. "Original (Jour)", "Nuit", "Jour (animé)")
 * @property {string} imageUrl        // image fixe ou poster du fond animé (URL persistable)
 * @property {string|null} [videoUrl] // fond animé WebM optionnel ; null = variante fixe
 * @property {string|null} [cutoutImageUrl] // optionnel (Chantier C) : découpe WebP alpha pour l'empilement
 */
```

Ajout sur `Level` (`js/core/types.js`, `js/core/schema.js`) :
- `variants?: LevelVariant[]` — **la variante d'origine DOIT figurer explicitement dans `variants[]`** (ex. entrée 0 « Original (Jour) »), pour garantir le retour à l'état initial sans cas spécial.
- `activeVariantId?: string | null` — identifie la variante actuellement projetée dans `level.imageUrl` / `level.videoUrl` (et `level.cutoutImageUrl` en Chantier C).

**Avantage architectural** : la variante active étant projetée dans `level.imageUrl` et `level.videoUrl`, `BackgroundLayer`, `VideoBackdrop` (repli gratuit sur poster), `thumbUrlForLevel()` et `accesPacks.js` fonctionnent quasi tels quels.

### 3.3 Impacts modules, contrat réseau et recette obligatoire

| Couche | Fichiers impactés | Travail attendu |
|---|---|---|
| Schéma & types | `js/core/types.js`, `js/core/schema.js` | `LevelVariant`, `Level.variants?`, `Level.activeVariantId?`, validation `isPersistableAssetUrl()`, cohérence `activeVariantId ∈ variants` (ou `null`), `normalizeLevel()` rétrocompatible |
| Store | `js/state/store.js` | Mutateur dédié `setLevelVariant(levelId, variantId)` (validation avant mutation, copie gelée, préservation pions/fog/vision) |
| Réseau & CdC §7 | `docs/CAHIER-DES-CHARGES.md` §7, `js/app/networkEvents.js`, `js/app/gm.js` | Nouvel événement idempotent `level.variant` (`{ levelId, variantId }`, **MJ seul**). **Test obligatoire à 2 pages / réception réseau** (leçon C-2) |
| Catalogue externe | `js/ui/gm/sceneLibrary.js` (`resoudreUrlsScene`) | Résoudre `level.variants[].imageUrl`, `videoUrl` (et `cutoutImageUrl`) contre `sceneUrl` (URL `https://` nue, sans jeton) |
| Rendu & fluide S9 FE | `js/render/layers/background.js`, `js/render/videoBackdrop.js` | Absence de flash noir au switch, bascule fixe ↔ WebM propre, repli propre si le média de la nouvelle variante échoue |
| Interface MJ | `js/ui/gm/levelSelector.js` | Sélecteur compact « Variante » affiché **uniquement** quand l'étage actif a `>= 2` variantes. **Zéro UI côté joueurs** (`player.html`). Respect strict de `tests/gmPanelOverflow` |

**Cas de recette obligatoires en Lot 1** :
1. **Bascule rapide** entre plusieurs variantes (dont fixe ↔ WebM) sans course de chargement ni blocage.
2. **Média qui échoue** (image ou WebM 404/corrompu) : pas d'écran noir silencieux, retour possible à la variante d'origine.
3. **Tablette qui rejoint la session *après* le changement de variante** : elle doit relire la variante active depuis le snapshot Firestore (v3 : document d'étage `campaigns/${sessionId}/levels/${levelId}`).

### 3.4 Variantes structurelles (différées — à la demande en Lot 5)

Les variantes qui modifient murs, portes, lumières ou `ambient` (`fortified`, `ruins`, etc.) sont **sorties des premiers lots** tant qu'une carte précise ne les justifie pas. Avant de les modéliser, il faudra :
1. **Arbitrer les règles de jeu** : que devient une porte déjà ouverte, une torche éteinte par le MJ ou un pion qui se retrouve dans un mur fraîchement apparu ?
2. **Mesurer un vrai document d'étage Firestore v3** : en v3 (`js/transport/FirebaseTransport.js:721-753`), le plafond de **900 Kio** (alerte 750 Kio) et `assertNoNestedArrays()` s'appliquent **sur chaque document d'étage individuellement** (`campaigns/${sessionId}/levels/${id}`), pas seulement sur un snapshot monolithique. Ne jamais dupliquer `walls` sur les variantes purement visuelles.

---

## 4. Chantier C — Vrai multi-étages empilés (vision simultanée des étages inférieurs)

**Besoin validé** : quand un étage supérieur est affiché (ex. 1er étage d'une auberge ou d'une villa), conserver la vision globale de l'extérieur et des **pions présents aux étages inférieurs**, tout en masquant naturellement ce qui se trouve *sous le plancher* du bâtiment.

### 4.1 Point critique d'architecture : le brouillard de guerre (`fogLayer.js:703-727`)

> [!CAUTION]
> **Piège vérifié dans `js/render/layers/fogLayer.js:703-727`** : aujourd'hui, `FogLayer` peint le voile non exploré (`rgba(0, 0, 0, veilUnexplored)`) sur **toute l'étendue** `maskRect()` + les bandes d'offset de l'étage. Si on le composait naïvement au-dessus d'un étage supérieur détouré `L1`, **le brouillard de `L1` noircirait toute la cour extérieure de `L0` que l'on veut justement garder visible !**

**Principe de composition obligatoire pour tout étage empilé `Li` (`i >= 1`)** :
1. **Emprise alpha de `Li`** : `Li` est composé dans un tampon hors-écran (ou avec masque d'emprise dérivé de `Li.cutoutImageUrl`) où le **brouillard, la lumière et les effets de `Li` sont découpés par l'alpha opaque de `Li.cutoutImageUrl`** (`source-atop` / `destination-in`). Hors de l'emprise du bâtiment de `Li`, l'alpha reste à `0` → la cour, les pions et le brouillard propre de `L0` transparaissent intégralement !
2. **Ordre de rendu de la pile `[L0 → L1 → … → Lk]`** :
   - `L0` : fond (fixe ou `VideoBackdrop` WebM) + traits + lumière + pions/gabarits de `L0` + brouillard propre de `L0` + **léger voile/désaturation d'altitude** (D8) si `k > 0`.
   - Pour chaque `Li` (`i = 1..k`) : composition de `Li` (`cutoutImageUrl` + traits + lumière + pions/gabarits + brouillard **masqué à l'emprise opaque de `Li`**) déposée en `source-over` par-dessus `Li-1`.
   - Résultat : `Li.cutoutImageUrl` occulte naturellement les pions de `Li-1` situés *sous le plancher*, laisse visibles les alliés dehors dans la cour, et garde cachés les ennemis hors vision !
3. **Invariants à préserver** : compatibilité stricte avec `CANVAS_LAYER_ORDER` (test `tests/architecture.test.mjs` n°9) et budget mémoire Tab S9 FE (tampons bornés, 2 à 4 étages empilés max).

**Test décisif d'acceptation côté vue joueurs (`player.html`, Lot 2)** :
Sur `heart-of-the-village` (étage 1 empilé sur l'extérieur avec sa découpe native `_Tile.png`), avec le brouillard actif :
- ✅ **L'allié dans la cour (`L0`) reste visible** (et n'est pas noirci par le fog de `L1`) ;
- ✅ **Le pion sous le plancher (`L0`, à l'intérieur du RDC) est masqué** par l'étage 1 ;
- ✅ **Un ennemi hors vision** (dans la cour hors ligne de vue ou dans une pièce non vue de `L1`) **reste strictement caché**.

### 4.2 Découpes natives d'abord, auto-détourage ensuite

1. **Lot 2 — Validation sur découpe native (`heart-of-the-village`)** : zéro incertitude sur la qualité de la découpe (`GL_HeartOfTheVillage_Interior_Floor_01_Day_Tile.png`), permet de valider 100 % du rendu empilé, du fog masqué et de la lisibilité sur Tab S9 FE.
2. **Lot 3 — Auto-détourage sur les candidats alignés (`archons-villa` en pilote)** :
   - Vérifié sur `G:` : **70 / 83** packs multi-étages ont exactement les mêmes `map_size`, `map_origin` et `pixels_per_grid` (0 écart sur les 70). **Attention** : le pipeline devra tout de même contrôler le **cadrage effectif** (taux de pixels identiques sur le pourtour > seuil minimal) avant d'activer l'empilement, pour écarter tout pack où la caméra aurait changé malgré une même grille (`js/import/uvtt.js:203`).
   - Méthode prouvée expérimentalement : diff pixel-à-pixel entre deux variantes de même éclairage (Jour/Jour) + flood-fill depuis les 4 bords + nettoyage morphologique et lissage 2 px (`archons-villa` : 74,6 % détouré au pixel près ; `abbey-prison` : 48,8 %).
   - Les **13 packs à grilles différentes** et les **sous-sols/caves** restent en mode étage isolé classique.
3. **Vision plongeante inter-étages** (un PJ à une fenêtre de `L1` qui révèle la cour `L0`) : hors V1, reportée en Lot 5 optionnel.

---

## 5. Décisions à trancher avant la première ligne de code

À présenter au mainteneur via sélecteur au démarrage du nouveau fil de dev (section `J` de `docs/QUESTIONS-EN-ATTENTE.md` si consignée) :

| ID | Décision à trancher | Options principales | Arbitrage (15/12/2026) |
|---|---|---|---|
| **D1** | **Événement réseau (`CAHIER-DES-CHARGES.md` §7)** | Ajouter `level.variant` (`{ levelId, variantId }`, MJ seul, visuel pur sans `ambient`) | ✅ **Oui** — inscrit au §7 (amendement J-1), origine incluse dans `variants[]` |
| **D2** | **Qualité WebP du pack (`q80` vs `q90`)** | Trancher après **test à l'aveugle sur Tab S9 FE et TV** sur le pilote `heart-of-the-village` (`~0,33 \$/mois` vs `~0,60 \$/mois` sur R2 2027 pour les 9 320 variantes) | ✅ **Mesurer à l'aveugle en Lot 1** avant de lancer le batch 422 packs |
| **D3** | **Script de préparation de pack** | **A.** Étendre `scripts/prepare-pack.mjs` (support `.uvtt`, multi-étages, variantes, découpes, WebM) ; **B.** Nouveau script dédié déclaré au manifeste `ARCHITECTURE.md` §1 | ✅ **A** — étendre `scripts/prepare-pack.mjs` |
| **D4** | **Parcours de recette locale PC + Tab S9 FE** | **A.** Serveur statique lecture seule LAN (même origine pour appli + pack monté depuis `G:`, session de test dédiée) ; **B.** Envoi du seul pilote `heart-of-the-village` (~25 Mo) sur R2 pour tester aussi Firebase Auth + `accesPacks.js` | ✅ **A puis B** (LAN lecture seule pour itérer vite, puis R2 sur le pilote) |
| **D5** | **Sélection des variantes à inclure sur `G:`** | **A.** Toutes les variantes du ZIP + WebM + découpes ; **B.** Sous-ensemble curaté (Jour/Nuit/Météo/Animées) | ✅ **A** sur `G:`, puis filtrage au moment du push R2 |
| **D6** | **Interaction avec les pions des étages inférieurs (Chantier C)** | **A.** Lecture visuelle seule en V1 ; **B.** Sélection & déplacement directs depuis la vue empilée | ✅ **B** — sélection et déplacement directs des pions inférieurs dès le Chantier C |
| **D7** | **Différenciation visuelle des étages inférieurs (Chantier C)** | **A.** Léger voile/désaturation sur les étages `< actif` ; **B.** Rendu identique pleine couleur | ✅ **A** — léger voile/désaturation pour lecture immédiate de l'altitude |

---

## 6. Découpage en lots (pilote réel dès le Lot 1) et amorce

### Ordre d'exécution recommandé

1. **Lot 1 — Variantes V1 (image / poster / WebM, sans `ambient`) + pilote réel `heart-of-the-village`**
   - Moteur : `LevelVariant` (avec variante d'origine incluse), `setLevelVariant`, `level.variant` au §7 CdC + `networkEvents.js`, `resoudreUrlsScene`, sélecteur MJ compact (`levelSelector.js`), tests unitaires + 2 pages (bascule rapide, média en échec, tablette rejoignant après bascule, `gmPanelOverflow`).
   - Pilote réel : préparer `heart-of-the-village` en Jour / Nuit / WebM HD (en **q80 et q90** pour test à l'aveugle) et le jouer sur **PC MJ + Tab S9 FE + TV**.
2. **Lot 2 — Multi-étages empilés sur découpe native (`heart-of-the-village`)**
   - `stackOverLevelId` + `cutoutImageUrl` dans le schéma, rendu empilé `L0..Lk` respectant `CANVAS_LAYER_ORDER`, **brouillard et lumière de `Li` découpés par l'emprise alpha de `Li`** (pour ne jamais noircir la cour de `L0`), voile d'altitude (D7-A), sélection et déplacement directs des pions inférieurs visibles, jamais sous une découpe opaque (D6-B).
   - Recette décisive sur Tab S9 FE : allié dans la cour visible + pion sous plancher caché + ennemi hors vision caché.
3. **Lot 3 — Auto-détourage pixel-diff + pilote `archons-villa`**
   - Générer la découpe WebP alpha par diff Jour/Jour + flood-fill bords + contrôle de cadrage/alignement (vérification `map_size`, `map_origin`, `pixels_per_grid` + ratio de pixels identiques en bordure). Valider sur `archons-villa` sur PC + Tab S9 FE.
4. **Lot 4 — Traitement batch des 422 packs sur `G:\maps_dist\czepeku_fantasy\`**
   - Script idempotent avec reprise sur erreur, **liaisons (`links[]`) conservées dans le manifeste source sur `G:`**, rapport d'audit complet (dont contrôle qualité des auto-détourages et les 2 UVTT OOB), puis sélection de ce qui part sur R2.
5. **Lot 5 (à la demande) — Variantes structurelles & vision plongeante**
   - Uniquement quand une carte précise le justifie : arbitrage préalable des conflits (porte déjà ouverte, lampe éteinte, pion pris dans un mur), mesure d'un document d'étage Firestore v3 réel (`900 Kio`), puis implémentation.

### Amorce prête pour le nouveau fil de développement

> « On démarre le chantier **Variantes à la volée, Multi-étages empilés & pack Czepeku Fantasy** à partir du cadrage `docs/CADRAGE-VARIANTES-ET-CZEPEKU-2026-12-15.md` (v2). Lis ce cadrage, `CLAUDE.md` et `docs/CONVENTIONS.md`, puis fais-moi arbitrer les décisions **D1 à D7** avec un sélecteur avant de lancer le **Lot 1** (variantes visuelles/WebM + pilote réel `heart-of-the-village` sur PC et Tab S9 FE). L'archive brute complète (422/422 packs, 61,07 Go) est déjà prête et auditée dans `G:\maps\czepeku_fantasy\`. »
