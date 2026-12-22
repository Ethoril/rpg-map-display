# Passation — catalogue de cartes hors dépôt (07/12/2026, soir)

## État

- Branche locale `claude/cartes-externes-r2`, worktree `E:\rpg-map-display-r2`, **non poussée**
  (base `origin/main` b684bd7). Porte `pnpm run verify` **verte** sur L1 à L3 réunis :
  1 036 unitaires (0 échec, 3 ignorés), 430 e2e (18 ignorés), 4 gestes.
- Décisions : `QUESTIONS-EN-ATTENTE.md` section I (I-1 à I-7). Plan : `PLAN-CATALOGUE-EXTERNE-2026-12-07.md`.
- **L1** (06b7f87, Mistral Large 4) : registre `maps/catalog-sources.json`, `validateCatalogSources`,
  `resolveCatalogUrls`, `folder`, publication sans actifs externes.
- **L2** (507d4b6, Mistral Large 4, retouches Claude) : bibliothèque MJ par packs, recherche, dossiers,
  lots de 24, scène d'un pack résolue contre son adresse, vignette G-2 externe (`<base>.thumb.webp`).
- **L3** (0a49643, 27210ac, Opus sur Team) : `worker/cartes.mjs` (jeton Firebase RS256, liste blanche
  `UID_AUTORISES`, CORS `ORIGINES`, `Range`, cache sans jeton) et `js/core/accesPacks.js` (jeton ajouté
  au chargement, seulement pour les origines des packs, jamais persisté). Relu par Claude, liste blanche
  re-mutée.
- Côté mainteneur, déjà fait : bucket R2 `depot-cartes-rpg-display`, domaine `ethoril.party`,
  sous-domaine `cartes.ethoril.party` (accès public actuel, CORS, `robots.txt`), rclone configuré
  (remote `r2`, `rclone lsf r2:depot-cartes-rpg-display` → `robots.txt`).

## Reste à faire : lot L4, pilote Rogue Trader

Critères au plan, section « Lot L4 ». En pratique :
1. Script de préparation de pack (sous `scripts/`, à inscrire au manifeste §1 avant de le créer) :
   source `F:\maps\warhammer_40k\Battlemaps\…` (pack Rogue Trader, 35 `.webp`), manifeste de pack
   avec l'échelle déclarée par le mainteneur (I-3 : **à lui demander**, en px par case), sortie hors
   dépôt (`F:\maps_dist\wh40k\rogue-trader\`) : `catalog.json` (noms clairs, `folder`), pour chaque carte
   `<opaque>.webp` (copie si ≤ 8192 px), `<opaque>.thumb.webp` (320 px), `<opaque>.scene.json` avec des
   chemins **relatifs à la scène**. Chemins opaques stables (même source → même chemin, I-5).
   `sourceUrl` d'une entrée image : le `.webp` lui-même.
2. Ajouter le pack au registre `maps/catalog-sources.json` (`catalogUrl` en https sur
   `cartes.ethoril.party`).
3. Envoi : `rclone copy F:\maps_dist\wh40k\rogue-trader r2:depot-cartes-rpg-display/<préfixe opaque>`
   (le mainteneur lance ou autorise).
4. Déploiement du Worker **par le mainteneur, guidé** : étapes en tête de `worker/cartes.mjs`
   (liaison du bucket, `UID_AUTORISES` = uid de ses comptes MJ et tablette, `ORIGINES`, route
   `cartes.ethoril.party`, retrait du domaine personnalisé du bucket, `r2.dev` fermé).
5. Essai à la table : une carte du pack sur le poste MJ puis la tablette.
6. Publication (push `main`) seulement après l'essai et le feu vert du mainteneur ; la carte avant
   l'outil MJ si l'outil change (il ne change pas pour L1-L4).

## Commande de reprise

```powershell
cd E:\rpg-map-display-r2; git log --oneline -8; node --test tests/catalogSources.test.mjs tests/thumbExterne.test.mjs tests/workerCartes.test.mjs tests/accesPacks.test.mjs
```

Worktrees de délégation à supprimer une fois la branche fusionnée (après recherche des jonctions
`node_modules`) : `E:\rpg-map-display-glm-l1`, `E:\rpg-map-display-glm-l2`, `E:\rpg-map-display-team-l3`.
