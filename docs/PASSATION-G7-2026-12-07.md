# Passation G-7 — zones attachées — 07/12/2026

> **Mise à jour du 07/12/2026 (second fil) : le lot 2 (ténèbres) est FAIT** — commits après `1b60aa5`,
> `verify` vert, contre-vérifié ; arbitrages dans `QUESTIONS-EN-ATTENTE.md` (G-7, « TRANCHÉ le
> 07/12/2026 ») et CdC §7 « Amendement G-7, lot 2 ». **Reste** : feu vert de David pour publier les
> lots 1 et 2 sur `main` ; à la table, essai des deux lots et **mesure de coût** sur la tablette
> (`player.html?probe=1`, cartouche de la sonde, 20 pions, avec et sans zone de ténèbres posée) ;
> puis lot 3 (`mj.aura`, outil MJ). Connu et laissé : un pion qui entre en ténèbres totales disparaît
> dès le début de son animation (la règle lit la case d'arrivée). La section « Reste à faire » plus
> bas est historique.

> Fil cloud arrêté à son seuil de contexte (règle du projet : passation au premier point stable).
> Cadrage qui fait foi : `docs/CADRAGE-G7-G8-2026-12-04.md` (§1.2, §1.5, §1.6, arbitrages §3).

## État

- **Branche** : `claude/project-thread-9yw6qo` (dépôt carte), poussée. Lot 1 = commit `1b60aa5`,
  `pnpm run verify` vert (975 unitaires, 416 e2e, 4 gestes), 12 mutations vues rouges,
  contre-vérification indépendante faite (une zone orpheline trouvée et corrigée).
- **Rien n'est publié.** Choix de David (07/12, carte du chat du projet) : **publier les lots 1 et 2
  ensemble**, pas le lot 1 seul. Le lot 3 (`mj.aura`, côté outil MJ) attend l'essai à la table.
- Docs à jour : CdC §6 (champ `attachedTo`) et amendement « G-7, lot 1 » au §7 (après UX-05) ;
  ligne « G-7 lot 1 » de la table « Suite produit » d'`ETAT.md` ; chapeau du cadrage.

## Ce que fait le lot 1 (à ne pas défaire)

- `Template.attachedTo` facultatif, **cercle seul** (`js/core/schema.js`, `js/core/types.js`).
- Recentrage au rendu : `resolveAttachedTemplates` / `attachedTemplateOrigin`
  (`js/render/layers/templates.js`), sur la position **dessinée** (`tokenPosition` exporté de
  `tokens.js`). Appelé dans `gm.js` (tout) et `player.js` (seulement si `visibleALaTable`).
- Zone attachée non saisissable (`js/input/templateHit.js`) ; `store.moveTemplate` la refuse.
- Retraits : `store.removeToken` l'emporte ; `reserveToken` la garde (fusion de monture) ; le geste
  MJ « réserve » (`panel.js`) et le retrait de réserve par l'outil (`mjLink.js`) publient
  `template.remove`. `clearTemplates` / `removeLevel` recalent `levelId` sur l'étage du pion.
- UI : case « Attacher au pion touché » (fixe par défaut) et boutons Attacher / Détacher de la liste
  (`templateTools.js`, `panel.js`, `gm.js`).
- Tests : bloc « G-7 » en fin de `tests/templates.test.mjs` et de `tests/templates.spec.mjs`.

## Reste à faire : lot 2, ténèbres (cadrage §1.2 dernier point, §1.5 lot 2)

1. Champ `obscures?: 'partial' | 'total'` sur `Template` (schéma, types, CdC §6, amendement §7) ;
   absent = comportement actuel.
2. UI MJ : choisir le mode à la pose et le changer sur un gabarit posé (republier `template.place`).
3. Vue joueurs : un pion **dans** une zone `total` n'est pas dessiné, `partial` le dessine estompé ;
   la zone elle-même se dessine.
4. Vision du Mac (`js/vision/sweep.js`, `lightField.js`, `syncVisionForLevel` dans `js/app/gm.js`) :
   la zone est opaque pour les sources extérieures. ⚠ Seule partie qui touche le moteur de vision.
5. **Mesure de coût sur la tablette avant de cocher quoi que ce soit** (règle de performance) : un
   fil cloud ne peut pas la faire ; préparer la mesure (`tests/mesures/`, hors porte) et la laisser
   à David à la table.
6. Points que le cadrage ne tranche pas et qu'il faudra **soumettre à David** (carte de décision)
   plutôt que choisir : ce que voit un PJ **à l'intérieur** d'une zone `total` ; si « dans la zone »
   se juge à la case d'ancrage ou à une case quelconque de l'emprise ; si une zone `obscures` peut
   être un cône ou une ligne ; l'effet de `partial` sur la vision (aucun, ou portée réduite).

Mêmes vérifications que le lot 1 : test rouge d'abord, mutation de l'effet, `pnpm run verify`,
contre-vérification par sous-agent, puis carte « Publier les lots 1 et 2 ».

## Reprise

```bash
git fetch origin && git checkout claude/project-thread-9yw6qo && git pull
pnpm install --frozen-lockfile && pnpm run verify
```
