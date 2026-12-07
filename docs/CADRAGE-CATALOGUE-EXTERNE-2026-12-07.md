# Cadrage — Catalogue de cartes externe hors dépôt Git — 07/12/2026

> **Statut : proposition de cadrage architectural pour revue par l'architecte (Claude) et arbitrage du mainteneur.**
> Rien n'est codé, aucun contrat ni document normatif (`STACK.md`, `ARCHITECTURE.md`, `CAHIER-DES-CHARGES.md`) n'est modifié à ce stade.
>
> **Objet :** permettre à `rpg-map-display` d'exposer en permanence un catalogue riche de plusieurs centaines/milliers de cartes (plusieurs Go) accessible depuis le Mac MJ et la Galaxy Tab S9 FE, **sans alourdir le dépôt Git ni dépasser le plafond GitHub Pages**.

---

## 1. Le constat et le besoin réel

### 1.1 Ce qui se passe aujourd'hui dans la chaîne de publication

Aujourd'hui, chaque carte préparée par `scripts/prepare-maps.mjs` suit un chemin 100 % embarqué dans le dépôt :

1. Les sources brutes lourdes (`.uvtt`, `.dd2vtt`, `.df2vtt`, `.dam`, `.webm`, `.mp4`, `.poster.webp`) sont bien ignorées par `.gitignore`.
2. **En revanche**, tous les artefacts produits dans `maps/generated/` (`<id>.webp`, `<id>.thumb.webp`, `<id>.scene.json`, `<id>.webm`) ainsi que `maps/catalog.json` sont **commités dans Git**.
3. À chaque publication sur `main`, `.github/workflows/deploy.yml` fait un `actions/checkout` complet (`fetch-depth: 0`), lance `scripts/build-site.mjs` (`DIFFUSION_ASSUMEE_PAR_LE_MAINTENEUR = true`), copie **l'intégralité** des actifs de `maps/catalog.json` et `maps/tokens/` dans `_site/`, et déploie `_site/` sur **GitHub Pages**.

### 1.2 Les chiffres mesurés sur le dépôt actuel (`main` `845c70f`)

| Emplacement | Fichiers | Volume | Remarque |
|---|---:|---:|---|
| `maps/generated/` | 39 | **64,1 Mo** | Seulement **12 scènes** dans `maps/catalog.json` |
| `maps/tokens/` | 1 030 | **202,0 Mo** | Bibliothèque de pions + `js/core/token-images.js` |
| **Total `maps/` suivi par Git** | **1 076** | **270,7 Mo** | Déjà ~27 % du plafond GitHub Pages (**1 Go**) |

### 1.3 Les corpus réels qui motivent le changement

- Le corpus historique du mainteneur : **~1 774 cartes-décor** (évoqué dans `scripts/prepare-maps.mjs` ligne 21).
- Un nouveau pack prêt sur le poste Windows (`F:\maps\warhammer_40k`, 100 % `.webp` 16:9 sans grille, sans HUD, **2,27 Go** au total) :
  - **1 108 battlemaps** vue de dessus (**1,44 Go**) : Darktide 4K/6K (439) + 2K (323), Necromunda Hired Gun 4K (59) + Underhive Wars 2K (229), Rogue Trader vaisseau/arènes (35), The Ascent 2K (15), Space Hulk Deathwing 2K (8) ;
  - **1 583 scènes *Theatre of the Mind*** (**845 Mo** = 792 paires `Raw` + `Stylised` synchronisées 1:1) : vues en perspective d'ambiance, sans grille ni vocation tactique.

### 1.4 Quatre murs concrets si on reste dans le modèle actuel

1. **Plafond GitHub Pages (1 Go)** : impossible d'y publier 2,27 Go (ou davantage) de cartes ; le déploiement échouera.
2. **Poids Git, CI et bicéphalisme Windows / Mac** : les deux machines (poste Windows où résident les sources `F:\` et Mac utilisé en séance MJ) sont synchronisées par Git, tout comme les worktrees et la CI (`fetch-depth: 0`). Commiter des Go de binaires plomberait tous les clones, worktrees et runs CI.
3. **Passage à l'échelle de `js/ui/gm/sceneLibrary.js`** : la bibliothèque de cartes est aujourd'hui une liste plate chargée d'un bloc, sans dossiers, sans recherche et sans pagination (contrairement à `js/ui/gm/tokenLibrary.js`, qui dispose déjà de `groupByFolder` et d'une recherche sans accents depuis C-11). Avec plusieurs centaines d'entrées, le panneau MJ devient inutilisable.
4. **Hétérogénéité des médias** : les battlemaps quadrillables (étages `Level`) et les illustrations plein écran *Theatre of the Mind* (partage éphémère C-13 `imageShare`) ne relèvent pas du même geste de jeu.

---

## 2. Ce qui est DÉJÀ prêt dans le moteur (et les invariants à préserver)

### 2.1 Prédispositions déjà en place dans le code

L'architecture existante accepte déjà presque entièrement des actifs servis depuis un domaine HTTPS externe :

- **Validation d'URL (`js/core/schema.js:713-739`)** : `isPersistableAssetUrl()` accepte déjà nativement toute URL `https://…` absolue valide (pour `level.imageUrl`, `level.videoUrl`, `token.imageUrl`, `overlay.url`), tout en continuant à rejeter `http://`, `data:`, `blob:` et `file:`.
- **Validation et chargement de catalogue (`js/import/catalog.js:90-127, 232-254`)** : `validateCatalog()` accepte les URLs `https://…` pour `sceneUrl`, `imageUrl`, `thumbUrl` et `levels[].thumbUrl`. `loadCatalog()` gère déjà une `catalogUrl` commençant par `http` et fetch en `{ cache: 'no-cache' }`.
- **Bibliothèque MJ (`js/ui/gm/sceneLibrary.js:108, 279`)** : utilise `fetch(mapEntry.sceneUrl)` et `<img src="…" loading="lazy">`, tous deux compatibles avec `https://…` (sous réserve des en-têtes CORS sur les `.json`).
- **Publication sélective déjà amorcée pour les pions (`scripts/build-site.mjs:169` & `tests/sitePackage.test.mjs:126, 153`)** : `publishedTokenAssets()` et le test R1-06b **ignorent déjà les URLs `https://…`** (`if (/^(?:https?:)?\/\//i.test(url)) continue;`). Seul `publishedMapAssets()` ne le fait pas encore.
- **Rendu Canvas 2D (`js/render/layers/background.js`)** : le fond de carte n'est lu par aucun `getImageData` pendant le jeu (les seuls `getImageData` runtime vivent dans `js/vision/fog.js` sur le canvas interne du masque de fog ; hors jeu, seuls `diag.js` et `endurance.js` appellent `getImageData`). Une image de fond servie en `https://…` ne « tache » donc pas le rendu courant ; ajouter malgré tout les en-têtes CORS sur les images côté hébergeur évite tout souci avec `diag.js` ou `createImageBitmap`.

### 2.2 Règles normatives et contraintes non négociables

À respecter strictement (issues de `CLAUDE.md`, `docs/STACK.md`, `docs/ARCHITECTURE.md` et `tests/architecture.test.mjs`) :

- **Zéro build, zéro bundler, ES modules natifs**, `// @ts-check` et JSDoc strict (aucun `@ts-ignore` / `@ts-nocheck`).
- **Aucune dépendance runtime nouvelle** hors Firebase 12.16.0 : **aucun SDK S3/Cloudflare côté navigateur**. Le client ne parle que `HTTP GET` statique (`fetch`, `<img>`, `<video>`).
- **Manifeste fermé (`ARCHITECTURE.md` §1)** : tout fichier ajouté sous `js/` ou `scripts/` doit être inscrit à l'arbre du §1 (`tests/architecture.test.mjs` test 5).
- **Aucune URL externe codée en dur dans un `.js`** : le test 7 d'`architecture.test.mjs` interdit les imports/CDN en dur dans les modules JS. Les adresses des catalogues externes doivent vivre dans un fichier JSON de configuration/registre (ex. `maps/catalog-sources.json`) ou être injectées par configuration, jamais en dur dans le code.
- **Mode local hors ligne préservé (R0-03)** : si le stockage externe est injoignable ou bloqué (ou en séance sans réseau), l'application démarre sans erreur bloquante, le catalogue local du dépôt reste exploitable, et l'état du pack externe est affiché clairement dans le panneau MJ.
- **CI 100 % hermétique** : `pnpm run verify` ne doit jamais faire d'appel réseau vers l'hébergeur externe. Toute couverture unitaire et Playwright passe par des fixtures locales et `page.route()`.
- **Licences des cartes** : domaine exclusif du mainteneur (règle `CLAUDE.md`), hors périmètre technique.

---

## 3. Comparatif des options d'hébergement externe

Le cahier d'usage impose quatre critères :
1. **Accessible en permanence** depuis GitHub Pages (`https://`) sur le Mac MJ et la Tab S9 FE, **même PC Windows éteint**.
2. **Zéro Go dans Git**, synchronisation simple et incrémentale depuis `F:\` sur Windows.
3. **Compatible 100 % statique + CORS** (JSON + WebP + WebM avec support `Range` HTTP pour la vidéo).
4. **Coût nul ou négligeable** pour 3 à 20 Go de médias.

| Option | Principe | Coût / quotas | Forces | Limites / risques | Verdict |
|---|---|---|---|---|---|
| **A. Cloudflare R2** *(ou autre S3 + CDN)* | Bucket objet public servi en `https://` avec CORS. Sync incrémentale depuis `F:\` (`rclone` ou CLI S3). | **10 Go gratuits/mois**, **egress illimité 0 \$**, 10 M lectures/mois gratuites. Au-delà : ~0,015 \$/Go/mois. | Toujours en ligne (PC Windows éteint). Zéro egress (crucial pour cartes 4K/6K et `.webm`). 100 % statique, zéro verrou runtime (HTTP pur). Support `Range` natif. | Carte bancaire demandée à l'activation R2 (même en palier gratuit). Nécessite 1 règle CORS (6 lignes JSON). | **Recommandé (Option A)** |
| **B. Backblaze B2 + Cloudflare** | Bucket B2 derrière le CDN Cloudflare (Bandwidth Alliance = egress 0 \$). | 10 Go gratuits, egress gratuit via Cloudflare. | Alternative S3 crédible si refus de R2. | Deux comptes/consoles à configurer (B2 + Cloudflare DNS/Transform Rules). | Plan B viable |
| **C. Firebase Storage** | Bucket sur le projet Firebase `rpg-map-display` existant. | Plan Blaze (CB) requis. 5 Go gratuits + **1 Go/jour d'egress** (payant au-delà). | Déjà dans l'écosystème Firebase. | Quotas plus serrés (egress vite atteint avec vidéos/vignettes), URLs à token, explicitement hors périmètre dans `STACK.md` §2. | **Écarté** |
| **D. Serveur local `F:\` + tunnel HTTPS** *(Cloudflare Tunnel / Tailscale Funnel)* | Les fichiers restent uniquement sur `F:\`, exposés en HTTPS par un démon sur Windows. | **0 €**, stockage illimité. | Zéro upload. | **Ne satisfait pas « en permanence accessible »** : exige le PC Windows allumé + démon lancé à chaque séance Mac + tablette. Un simple `http://192.168.x.x` est en outre bloqué (*mixed-content* depuis Pages + refusé par `isPersistableAssetUrl`). | **Écarté comme prod** *(acceptable en bac à sable local seulement)* |
| **E. Google Drive** | Liens publics Drive (déjà partiellement contournés dans `schema.js:741-780`). | Gratuit jusqu'à 15 Go (partagés). | Zéro infra nouvelle. | Pas de CORS fiable pour `fetch()` des `.json`, rate-limit sur grilles de vignettes, URLs par ID opaque, endpoints `/thumbnail` non officiels. | **Écarté pour un catalogue** *(garder uniquement le contournement ponctuel existant)* |

---

## 4. Architecture cible proposée

L'architecture se découpe en **quatre couches indépendantes** pour rester modulaire, testable hors ligne et déployable par tranches.

### 4.1 Modèle de données : registre léger + catalogues par pack

Plutôt que de gonfler `maps/catalog.json` avec des milliers d'entrées et de tout charger au démarrage du panneau MJ :

- **Le dépôt Git** conserve :
  - `maps/catalog.json` (les cartes locales du dépôt, qui servent aussi de filet hors-ligne, de démonstration et de fixtures réelles) ;
  - un **registre léger des sources** (ex. `maps/catalog-sources.json`, quelques centaines d'octets, inclus dans `SITE_MANIFEST.generatedFiles` de `build-site.mjs`) listant le catalogue local et les packs externes :

```json
{
  "version": 1,
  "packs": [
    {
      "id": "local",
      "name": "Cartes du dépôt",
      "catalogUrl": "maps/catalog.json",
      "kind": "maps"
    },
    {
      "id": "wh40k-rogue-trader",
      "name": "WH40K — Rogue Trader",
      "catalogUrl": "https://maps.exemple.tld/wh40k/rogue-trader/catalog.json",
      "kind": "maps",
      "count": 35
    },
    {
      "id": "wh40k-darktide",
      "name": "WH40K — Darktide",
      "catalogUrl": "https://maps.exemple.tld/wh40k/darktide/catalog.json",
      "kind": "maps",
      "count": 762
    }
  ]
}
```

- **Chaque pack externe** sur le bucket R2 est **autonome** et suit le **même format `Catalog` (`version: 1`)** que `maps/catalog.json`, avec un champ facultatif `folder` (même sémantique que `TokenLibraryEntry.folder` de C-11 dans `js/import/tokenCatalog.js`) :

```text
https://maps.exemple.tld/
├── packs.json                         (optionnel : index distant auto-mis à jour sans commit Git !)
└── wh40k/
    └── rogue-trader/
        ├── catalog.json               (format Catalog v1, entrées avec champ optionnel "folder")
        └── generated/
            ├── rt-ship-bridge-1.scene.json
            ├── rt-ship-bridge-1.webp
            └── rt-ship-bridge-1.thumb.webp
```

> **Point fort :** si `maps/catalog-sources.json` dans Git pointe vers **un seul index distant** `https://maps.exemple.tld/packs.json` (en plus du pack `local`), ajouter un nouveau pack ou 500 cartes sur R2 **ne nécessite même plus de commit ni de redéploiement GitHub Pages**.

#### Résolution des URLs et pérennité des campagnes Firestore

Attention au piège documenté dans `js/import/catalog.js:284-294` :
- Pour le **pack local** (`maps/catalog.json`), les URLs doivent rester **relatives au site** (`maps/generated/foo.webp`), afin de ne jamais figer `http://127.0.0.1:4173/` ni l'origine Pages dans Firestore.
- Pour un **pack externe** chargé depuis `https://maps.exemple.tld/wh40k/rogue-trader/catalog.json` :
  - les fichiers du pack (`catalog.json` et `*.scene.json`) peuvent soit porter des chemins **relatifs à la racine du pack** (`generated/rt-ship-bridge-1.webp`) résolus au chargement contre `new URL(entryUrl, packCatalogUrl).href` → `https://maps.exemple.tld/…`, soit porter directement l'URL `https://…` canonique ;
  - **les résolutions relatives au pack ont un avantage** : elles rendent les artefacts du bucket portables (un changement de sous-domaine ne réécrit pas 1 100 `.scene.json` !), et le runtime injecte l'URL `https://…` résolue dans le `Level` chargé dans le store, qui passe `isPersistableAssetUrl()` et fonctionne immédiatement sur le Mac MJ et la Tab S9 FE via Firestore/RTDB ;
  - **recommandation domaine** : utiliser un sous-domaine contrôlé par le mainteneur (ex. `https://maps.<domaine>/…`) pointant en CNAME/Custom Domain vers R2 plutôt que l'URL brute `*.r2.dev`, afin que les campagnes déjà enregistrées dans Firestore restent valides même en cas de migration future hors de Cloudflare.

### 4.2 Impacts exacts dans le code de `rpg-map-display`

| Fichier | État actuel | Adaptation nécessaire | Risque / vigilance |
|---|---|---|---|
| `scripts/build-site.mjs` | `publishedMapAssets()` (l. 185–224) suppose que chaque URL de `maps/catalog.json` est un fichier local du dépôt. | Ignorer les URLs absolues `https://…` (même filtre que `publishedTokenAssets()` l. 169). Si un fichier `maps/catalog-sources.json` existe dans le dépôt, l'ajouter à `SITE_MANIFEST.generatedFiles`. | Garder la garde anti-`..` sur tous les chemins relatifs. |
| `tests/sitePackage.test.mjs` | L. 104–116 exige `fs.existsSync` sur chaque `sceneUrl`/`imageUrl`/`videoUrl` de `maps/catalog.json` (alors que R1-06b l. 153 et pions l. 126 filtrent déjà `https://`). | Aligner la boucle l. 104–116 pour sauter les URLs `https://` et couvrir `maps/catalog-sources.json` le cas échéant. | Ne pas relâcher la garde sur les entrées locales (les mutations doivent rester rouges). |
| `js/import/catalog.js` | `validateCatalog()` refuse `data:`/`blob:`, mais ne vérifie pas `isPersistableAssetUrl()` ni le champ `folder`. `loadCatalog()` ne résout pas les URLs d'un pack distant. | Ajouter le champ optionnel `folder` (normalisé comme dans `tokenCatalog.js`), aligner la validation d'URL sur `isPersistableAssetUrl()`, et ajouter une résolution d'URL **uniquement quand `catalogUrl` est une URL `https://` externe** (jamais sur le catalogue local). | Rétrocompatibilité totale avec les catalogues `version: 1` existants. |
| `js/ui/gm/sceneLibrary.js` | Charge un seul `maps/catalog.json`, liste plate complète, aucune recherche ni dossier ni pagination. Contrôle strict `sceneImageUrl !== mapEntry.imageUrl` (l. 127). | 1. Sélecteur de pack (local + packs externes, chargement paresseux au clic).<br>2. Recherche par nom insensible aux accents/casse (`plier()`, même logique que `tokenLibrary.js`).<br>3. Groupement par dossiers repliables (`folder`, pattern `groupByFolder` C-11) + affichage progressif (ex. 24 vignettes par lot / bouton « Afficher plus »).<br>4. Résoudre les URLs d'une scène externe contre sa `sceneUrl` avant la garde `sceneImageUrl !== mapEntry.imageUrl` et avant `validateCampaign()`.<br>5. Dégradation gracieuse si un pack externe échoue au `fetch` (pack local toujours utilisable). | Surveiller la largeur du panneau MJ (1024 px / 1280 px, `tests/gmPanelOverflow`). Ne jamais bloquer le rendu du panneau si le réseau externe met du temps ou échoue. |
| `js/render/layers/background.js` | `thumbUrlForLevel()` (G-2, l. 130–134) renvoie `null` dès que `level.imageUrl !== "maps/generated/" + level.id + ".webp"`. | Étendre `thumbUrlForLevel()` aux cartes externes (voir **D5** : dérivation `<base>.webp` → `<base>.thumb.webp` ou champ facultatif `level.thumbUrl`), pour que la Tab S9 FE bénéficie justement de la vignette floue sur les cartes distantes 4K/6K. | Échec 404 de la vignette = comportement silencieux neutre déjà garanti par G-2. |
| `js/ui/versionBadge.js` | `collectCodeUrls()` (l. 157–173) ne purge que même origine (`maps/catalog.json`). | Aucun blocage : les catalogues externes sont déjà fetchés en `{ cache: 'no-cache' }` par `loadCatalog()`. Si `maps/catalog-sources.json` existe dans le dépôt, l'ajouter aux URLs purgées. | Ne pas tenter de purger un cache cross-origin. |
| `js/core/types.js` + `js/transport/FirebaseTransport.js` + `js/ui/gm/imageShare.js` + `js/ui/player/imageShareOverlay.js` | *(Lot optionnel C-13)* `SharedImage` impose `dataUrl.startsWith('data:image/')` (plafond 1,5 Mo en RTDB). | Si on souhaite exposer les 1 583 scènes *Theatre of the Mind* (ou autres illustrations) via un catalogue externe, étendre `SharedImage` pour accepter une URL `https://…` validée par `isPersistableAssetUrl()` (au lieu de 400 Ko de base64 dans RTDB). | Lot distinct recommandé (**D8**) pour ne pas coupler le chantier Battlemaps au protocole RTDB `sharedImage`. |

### 4.3 Pipeline de préparation & synchronisation hors dépôt Git

Sur le poste qui détient les sources (PC Windows, disque `F:\`), le cycle de vie des packs externes reste **entièrement en dehors du dépôt Git** :

```text
F:\maps\warhammer_40k\Battlemaps\...          (sources brutes, hors Git)
        │
        ▼  1. Préparation locale (script Node dédié, réutilisant scripts/resample.mjs & buildDecorLevel)
F:\maps_dist\wh40k\<pack>\
  ├── catalog.json                            (avec champ "folder" dérivé des sous-dossiers)
  └── generated\
        ├── <id>.scene.json                   (chemins relatifs au pack ou https://)
        ├── <id>.webp                         (≤ 8192 px, q90 ou pass-through vérifié)
        └── <id>.thumb.webp                   (320 px, pour bibliothèque + préchargement G-2)
        │
        ▼  2. Sync incrémentale vers le bucket (rclone sync / aws s3 sync — deltas uniquement)
https://maps.exemple.tld/wh40k/<pack>/...     (CORS activé, Cache-Control différencié)
```

#### Point d'attention majeur sur `scripts/prepare-maps.mjs` (`buildDecorLevel`, l. 618–629)

`buildDecorLevel()` **refuse délibérément** toute image dont le nom ne porte pas de dimensions en cases (`_37x28`), afin de ne jamais produire une carte silencieusement désalignée.
Or, le pack WH40K comporte **1 108 battlemaps 16:9 sans grille peinte** nommées par exemple `Freightport (1).webp` (`3840×2160` ou `2560×1440`).
Ce n'est pas un conflit avec la philosophie du projet, mais un **deuxième cas d'usage à distinguer explicitement** :
- **Carte à grille peinte ou dimensions connues** : règle stricte inchangée (refus si `_WxH` absent).
- **Pack de cartes sans grille** : la densité/échelle est déclarée **explicitement par le mainteneur** dans un manifeste de pack (ex. `pack.manifest.json` à la racine du pack sur `F:\` : `{ "gridless": true, "pxPerCell": 140 }` → 3840×2160 donne 27×15 cases, 2560×1440 donne 18×10 cases), avec avertissement explicite dans le rapport de préparation — **jamais une valeur par défaut silencieuse**.

#### Second point d'attention : double compression des sources déjà `.webp`

Les 1 108 battlemaps WH40K sont **déjà en `.webp`**, entre `1920×1080` et `5760×3240` (toutes sous `MAX_PREPARED_TEXTURE_PX = 8192`).
Les repasser toutes dans `@jimp/wasm-webp` en q90 :
- prendrait plusieurs dizaines de minutes sur 1 108 fichiers 4K ;
- ré-encoderait du WebP lossy en WebP lossy (perte de netteté et parfois gonflement de taille).

Un mode **pass-through contrôlé** (vérification des dimensions ≤ `8192`, copie directe du `.webp` si conforme, génération de la seule vignette 320 px `.thumb.webp`) répond au besoin sans contourner le plafond matériel Tab S9 FE (voir **D7**).

### 4.4 Exploitation : CORS, Cache-Control et sécurité

1. **Règle CORS minimale sur le bucket R2** :
   ```json
   [
     {
       "AllowedOrigins": [
         "https://<compte>.github.io",
         "http://127.0.0.1:4173",
         "http://localhost:4173"
       ],
       "AllowedMethods": ["GET", "HEAD"],
       "AllowedHeaders": ["Range"],
       "ExposeHeaders": ["Content-Length", "Content-Range", "ETag"],
       "MaxAgeSeconds": 86400
     }
   ]
   ```
   *(Note : si la tablette teste une branche en local sur `http://192.168.x.x:4173`, `AllowedOrigins: ["*"]` en lecture seule `GET`/`HEAD` est sans risque dès lors que le bucket ne contient ni secret ni donnée privée — et évite un blocage CORS en recette LAN).*

2. **Politique de cache HTTP** :
   - Fichiers `*.json` (`packs.json`, `catalog.json`, `*.scene.json`) : `Cache-Control: no-cache` (revalidation immédiate par ETag, zéro problème de catalogue périmé sur iPad/Android).
   - Médias (`*.webp`, `*.webm`, `*.mp4`) : `Cache-Control: public, max-age=604800` (7 jours) ou `max-age=31536000, immutable` si les noms ou URLs incluent un hash court en cas de modification.

3. **Protection contre le parcours sauvage** :
   - Désactiver le listing public du bucket (accès objet par URL connue uniquement).
   - Aucune clé d'écriture dans le dépôt : les identifiants R2 (`rclone` / S3) restent strictement sur le poste Windows du mainteneur (hors Git).

---

## 5. Décisions à trancher (arbitrages pour Claude & le mainteneur)

Chaque décision place l'option recommandée en **(a)**.

### D1 — Hébergeur du stockage objet externe
- **(a) (recommandé) Cloudflare R2** (10 Go gratuits, egress illimité gratuit, API S3 standard, CB demandée à l'activation). — *Conséquence : 0 €/mois pour les corpus actuels (~3–5 Go), toujours accessible depuis Mac + Tab S9 FE PC Windows éteint, aucune dépendance propriétaire côté code client.*
- **(b) Backblaze B2 + Cloudflare**. — *Conséquence : mêmes bénéfices économiques, mais deux services à administrer.*
- **(c) Firebase Storage**. — *Conséquence : réouverture de `STACK.md` §2, plafond 1 Go/jour d'egress (risqué avec `.webm` et gros packs).*
- **(d) Serveur local sur `F:\` + tunnel HTTPS**. — *Conséquence : 0 € / illimité, mais indisponible dès que le PC Windows est éteint.*

### D2 — Stabilité des URLs externes (domaine)
- **(a) (recommandé) Sous-domaine contrôlé par le mainteneur** (ex. `https://maps.<domaine>/…` en Custom Domain R2). — *Conséquence : si l'hébergeur change un jour, les URLs déjà enregistrées dans les campagnes Firestore continuent de fonctionner après simple changement DNS.*
- **(b) URL publique par défaut `https://pub-<id>.r2.dev/…`**. — *Conséquence : zéro nom de domaine à posséder/gérer, mais URL couplée au bucket Cloudflare actuel.*

### D3 — Périmètre des médias externalisés
- **(a) (recommandé) Hybride progressif** : les cartes actuelles du dépôt (`maps/generated/`, 64 Mo) restent dans Git (filet hors-ligne, démo, tests) ; tous les **nouveaux gros packs** (WH40K, future bibliothèque de cartes-décor, grosses vidéos `.webm`) partent sur R2. Les 202 Mo de `maps/tokens/` feront l'objet d'une éventuelle tranche ultérieure (impact sur `tests/tokenImages.test.mjs` CA23 et la synchronisation avec l'outil MJ). — *Conséquence : zéro risque de régression sur l'existant, gain immédiat sur tous les futurs Go.*
- **(b) Migration totale immédiate** (cartes + pions hors du dépôt). — *Conséquence : dépôt ultra-léger (< 15 Mo), mais chantier plus large touchant l'outil MJ et `token-images.js`.*

### D4 — Découpage et découverte des packs
- **(a) (recommandé) Registre léger + 1 `catalog.json` par pack, chargé à la demande** : le dépôt porte uniquement l'adresse d'un `packs.json` distant (ou la liste des packs dans `maps/catalog-sources.json`), et `sceneLibrary.js` ne télécharge le `catalog.json` d'un pack qu'à sa sélection, avec dossiers (`folder`), recherche et affichage progressif. — *Conséquence : démarrage instantané du panneau MJ, ajout de nouveaux packs sur R2 sans toucher à Git.*
- **(b) Un seul `catalog.json` externe monolithique**. — *Conséquence : plus simple au début, mais lourd à télécharger/parser passé quelques centaines de cartes.*

### D5 — Préchargement de la vignette floue (G-2) sur cartes externes
- **(a) (recommandé) Étendre G-2 aux cartes externes** : soit par convention de suffixe (`<url-base>.webp` → `<url-base>.thumb.webp` lorsque la carte vient d'un catalogue préparé), soit par champ facultatif `thumbUrl` sur `Level`. — *Conséquence : la Tab S9 FE affiche instantanément la vignette floue pendant le chargement d'une battlemap 4K/6K distante ; en cas d'absence/404, repli neutre identique à aujourd'hui.*
- **(b) Laisser `thumbUrlForLevel()` limité à `maps/generated/`**. — *Conséquence : zéro touche à `background.js` / schéma, mais écran neutre pendant toute la durée du téléchargement de l'image 4K sur la tablette.*

### D6 — Densité / taille en cases des packs sans grille (cas des 1 108 battlemaps WH40K)
- **(a) (recommandé) Déclaration explicite par manifeste de pack** (`pack.manifest.json` hors Git ou option CLI explicite réservée aux packs sans grille, ex. `pxPerCell: 140` ou `widthCells` cible), avec avertissement consigné — jamais de valeur par défaut silencieuse dans `buildDecorLevel()`. — *Conséquence : respecte l'invariant « ne jamais deviner en silence » tout en permettant de préparer 1 108 cartes en un seul lot reproductible.*
- **(b) Renommer les fichiers sources avec `_WxH`** avant préparation. — *Conséquence : `buildDecorLevel()` reste strictement inchangé, mais impose de renommer 1 108 fichiers sur `F:\`.*

### D7 — Traitement d'image des sources déjà `.webp` ≤ `8192 px`
- **(a) (recommandé) Pass-through contrôlé** : vérifier les dimensions ≤ `MAX_PREPARED_TEXTURE_PX` (8192), copier le `.webp` tel quel s'il est conforme (sinon passer par `resample()`), et ne générer que la vignette 320 px `.thumb.webp`. — *Conséquence : préparation 10× à 20× plus rapide sur 1 108 cartes 4K et zéro dégradation par double compression lossy.*
- **(b) Ré-encodage systématique via `resample()`**. — *Conséquence : un seul producteur d'image, mais temps de traitement élevé et recompression lossy inutile.*

### D8 — Scènes *Theatre of the Mind* (1 583 illustrations WH40K) via C-13 (`imageShare`)
- **(a) (recommandé) Lot séparé (Lot 3)** : étendre `SharedImage` (RTDB `session/{id}/sharedImage`) pour accepter une `imageUrl` `https://…` (en plus de `dataUrl` `data:image/…`) et ajouter une galerie de packs `kind: "scenes"` dans le panneau Partage d'image (avec choix `Stylised` / `Raw`). — *Conséquence : affichage plein écran quasi instantané sur la tablette avec ~120 octets en RTDB au lieu de 400 Ko base64, sans ralentir le Lot 1 des battlemaps.*
- **(b) Hors périmètre** : continuer d'utiliser le bouton « Choisir une image… » de C-13 depuis le disque local (impose toutefois de copier les scènes voulues sur le Mac MJ).

---

## 6. Découpage suggéré en tranches & impacts sur la porte (`pnpm run verify`)

1. **Tranche 1 — Socle multi-catalogues côté application (zéro dépendance réseau en CI)**
   - Mise à jour `docs/ARCHITECTURE.md` §1 (si un module/script est ajouté) et `docs/STACK.md` §2 (préciser l'hébergement statique externe HTTPS autorisé pour les packs de cartes, tout en gardant Firebase Storage hors périmètre).
   - `scripts/build-site.mjs` + `tests/sitePackage.test.mjs` (tolérance `https://` dans `publishedMapAssets` + inclusion du registre de sources si local).
   - `js/import/catalog.js` (champ `folder` facultatif, validation `isPersistableAssetUrl`, résolution relative au pack distant).
   - `js/ui/gm/sceneLibrary.js` (sélecteur de pack, dossiers repliables, recherche sans accents, affichage progressif, gestion d'indisponibilité réseau).
   - `js/render/layers/background.js` (si **D5 a** retenue).
   - Tests unitaires + e2e Playwright avec `page.route()` simulant un pack distant, un 404/timeout réseau (vérification R0-03), et vérification par mutation (`/muter`).

2. **Tranche 2 — Pipeline de préparation hors dépôt + pack pilote sur R2**
   - Script de préparation de pack externe (réutilisant `scripts/resample.mjs` + génération `.thumb.webp` + `catalog.json` avec `folder` dérivé des sous-dossiers).
   - Configuration du bucket R2 (CORS + `Cache-Control`) et sync incrémentale depuis `F:\`.
   - **Pilote recommandé :** commencer par **`WH40K — Rogue Trader` (35 battlemaps, ~40 Mo)** pour éprouver bout-en-bout Mac MJ + Tab S9 FE + Firestore v3 + G-2 sur Wi-Fi réel, avant de pousser les 1 073 autres battlemaps.

3. **Tranche 3 (optionnelle) — Scènes *Theatre of the Mind* (D8) et éventuellement `maps/tokens/`**
   - Extension `SharedImage` (`https://…`) + sélecteur de scènes dans `imageShare.js`.
   - Si le dépôt grossit encore côté pions (> 202 Mo aujourd'hui), étudier la bascule de `maps/tokens/` sur le même bucket (en concertation avec l'outil MJ qui partage `token-images.js`).
