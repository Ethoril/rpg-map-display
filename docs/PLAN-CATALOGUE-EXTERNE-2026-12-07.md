# Plan — catalogue de cartes hors dépôt (07/12/2026)

> Arbitrages : `QUESTIONS-EN-ATTENTE.md` section I (I-1 à I-7). Cadrage : `CADRAGE-CATALOGUE-EXTERNE-2026-12-07.md`.
> Ce plan découpe la **tranche 1 (appli)** et le **pilote Rogue Trader**. Les scènes d'ambiance (I-4)
> et les pions (I-7) viennent après, chacun avec son plan.
>
> Branche : `claude/cartes-externes-r2`. Porte : `pnpm run verify`, verte à chaque lot, chaque test
> vu rouge par mutation de l'effet (`/muter`). ⛔ Aucun appel réseau vers `cartes.ethoril.party`,
> Cloudflare ou Google dans la porte : fixtures locales, `page.route()`, jeton forgé avec une clé de test.

## Ce que voit le MJ à la fin

Dans la bibliothèque de cartes, un sélecteur propose « Cartes du dépôt » et les packs déclarés. Il
choisit « WH40K — Rogue Trader » : le catalogue du pack se charge à ce moment-là, rangé en dossiers,
cherchable par nom sans accents. Il importe une carte : elle s'affiche sur son poste et sur la
tablette, la vignette floue d'abord. Un appareil non connecté, ou connecté avec un compte hors de la
liste blanche, ne reçoit rien du bucket. Sans réseau, l'application démarre et les cartes du dépôt
restent utilisables ; le pack indisponible le dit dans le panneau.

## Lot L1 — Socle des catalogues (sans interface)

**Fichiers** : `js/import/catalog.js`, `scripts/build-site.mjs`, `tests/sitePackage.test.mjs`,
`maps/catalog-sources.json` (nouveau, à inscrire au manifeste §1 et à `SITE_MANIFEST.generatedFiles`),
tests unitaires du catalogue.

**Critères d'acceptation**
1. `maps/catalog-sources.json` (`version: 1`, `packs: [{ id, name, catalogUrl, kind: "maps" }]`) est
   lu et validé ; le pack `local` y figure ; une entrée invalide est refusée avec un message, sans
   faire tomber les autres.
2. Une entrée de catalogue accepte un champ facultatif `folder` (même normalisation que
   `tokenCatalog.js`) ; absent, il se lit comme vide.
3. Les URL d'un catalogue sont validées par `isPersistableAssetUrl()`.
4. Pour un catalogue chargé depuis une URL `https://` externe, chaque chemin relatif est résolu contre
   l'URL du catalogue (`new URL(chemin, catalogUrl)`) ; le catalogue local garde ses chemins relatifs
   au site (jamais d'origine figée).
5. **I-5** : le nom affiché vient du champ `name` de l'entrée, jamais du chemin ; un chemin opaque
   (`a3f9…/b71c….webp`) s'affiche sous son nom clair.
6. `publishedMapAssets()` ignore les URL `https://` comme `publishedTokenAssets()` ; la garde anti-`..`
   et l'existence des fichiers locaux restent exigées (mutation : retirer la garde → rouge).

## Lot L2 — Bibliothèque MJ

**Fichiers** : `js/ui/gm/sceneLibrary.js`, `js/render/layers/background.js` (G-2), tests unitaires et
e2e avec un pack simulé par `page.route()`.

**Critères d'acceptation**
1. Sélecteur de pack ; le catalogue d'un pack externe ne se télécharge qu'à sa sélection.
2. Recherche par nom insensible aux accents et à la casse (même `plier()` que `tokenLibrary.js`).
3. Dossiers repliables (`folder`) et affichage progressif (lots de vignettes, « Afficher plus »),
   vignettes en `loading="lazy"`.
4. Pack injoignable (404, délai) : message dans le panneau, le pack local reste utilisable, aucun
   blocage du panneau (critère R0-03).
5. Une scène externe est résolue contre sa `sceneUrl` avant la garde `sceneImageUrl !== imageUrl` et
   avant `validateCampaign()` ; l'URL persistée est l'URL `https://` nue.
6. **G-2 étendue** : `thumbUrlForLevel()` donne la vignette d'une carte externe préparée
   (`<base>.webp` → `<base>.thumb.webp`) ; 404 = repli neutre, comme aujourd'hui.
7. Largeur du panneau tenue à 1024 et 1280 px (`gmPanelOverflow`).

## Lot L3 — Accès réservé (I-6)

**Fichiers** : le code du Worker (un fichier, emplacement à inscrire au manifeste §1 avant
création), ses tests unitaires ; un résolveur d'URL injecté dans `background.js`,
`videoBackdrop.js` et les vignettes de `sceneLibrary.js` (le rendu ne connaît pas Firebase : même
patron que l'option `loadImage` de `fx.js`) ; `FirebaseTransport.js` pour fournir le jeton.

**Critères d'acceptation**
1. Worker : sert l'objet du bucket si et seulement si le jeton Firebase est valide (signature RS256,
   `aud` et `iss` du projet, non expiré) **et** son `uid` est dans la liste blanche lue dans sa
   configuration ; sinon 401/403 sans corps utile. Testé hors réseau avec une paire de clés de test.
2. Le Worker retire le paramètre du jeton de la clé de cache, transmet `Range` (vidéo) et répond
   aux pré-vols CORS des origines autorisées.
3. Côté appli, le jeton est ajouté **au chargement** des seules URL du domaine des packs, jamais à
   l'URL persistée (Firestore, catalogue, liaison) ; vérifié par un test qui lit ce qui est écrit.
4. Jeton expiré : nouveau jeton et rechargement, sans écran noir ni boucle.
5. Hors domaine des packs (cartes du dépôt, pions) : URL inchangée, mutation → rouge.

## Lot L4 — Pilote Rogue Trader

**Fichiers** : un script de préparation de pack externe (`scripts/`, à inscrire au manifeste), son
test ; tout le reste vit hors dépôt (`F:\maps_dist\…`, bucket).

**Critères d'acceptation**
1. Échelle **déclarée** par le manifeste du pack (I-3), affichée dans le rapport ; pack sans échelle
   déclarée = refus, jamais de valeur par défaut.
2. `.webp` déjà conforme (≤ 8192 px) copié tel quel ; sinon `resample()` ; vignette 320 px produite.
3. Chemins opaques (I-5) stables d'une préparation à l'autre (même source → même chemin), nom clair
   et `folder` dans le catalogue du pack.
4. Envoi par `rclone` (remote `r2`, configuré par le mainteneur sur son poste), déploiement du
   Worker et liste blanche : par le mainteneur ou avec son accord, guidés pas à pas.
5. Essai à la table : import d'une carte Rogue Trader sur le poste MJ, affichage sur la tablette.

## Ordre et délégation

L1 → L2 → L3 → L4. L1 et L2 sont mécaniques une fois les critères posés ; L3 touche à la sécurité
et se confie à un modèle fort, avec contre-vérification indépendante. Chaque lot délégué passe la
contre-vérification avant fusion sur la branche. Publication (push sur `main`) seulement après le
pilote et le feu vert du mainteneur.
