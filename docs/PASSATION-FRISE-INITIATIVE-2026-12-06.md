# Passation — frise d'initiative — 06/12/2026, 19 h 30

Cadrage : `docs/CADRAGE-FRISE-INITIATIVE-2026-12-06.md` (décisions D1 à D7 tranchées par David le
06/12/2026, plus l'option E ci-dessous). Rien n'est poussé ; aucun feu vert de publication.

> ✅ **Reprise close le 06/12/2026 au soir** : étape 2 vérifiée (mutations du prédicat de vision et de l'étage affiché vues rouges, test 5 ajouté), `verify` vert, fusionnée dans `claude/project-thread-l6d8wt`. Reste : feu vert de David, numéro de version de l'outil, publication carte puis outil.

## État

| Morceau | Où | Commits | Vérifié |
|---|---|---|---|
| Cadrage | `E:\rpg-map-display-frise`, branche `claude/project-thread-l6d8wt` | 262b6cb → ed212e8 | relu |
| Carte, étape 1 (données) | `E:\rpg-map-display-team-frise`, branche `team/frise-carte` (partie de ed212e8) | a51972b | typecheck vert, 963 unitaires verts ; 7 mutations des fonctions pures et 2 du câblage vues rouges |
| Contrat recopié dans la carte | même branche | 9bb0db3 | copie identique de celle de l'outil |
| Carte, étape 2 (bandeau, CdC, Playwright) | même worktree | **en cours** chez le compte Team, brief `C:\Users\arnot\AppData\Local\Temp\team-frise\etape2.md`, sortie dans `...\team-frise\e2\` | **non vérifié** |
| Outil (order et round dans `mj.turn`, 3 jeux, contrat) | `E:\Outil-MJ-team-frise`, branche locale `team/frise-outil` | 6463f400 | 5 mutations vues rouges ; suite 8187/8187 et 524/525 — le seul rouge est la copie du contrat dans `E:\rpg-map-display` (main), attendu tant que la carte n'est pas fusionnée |

**Option E** (décidée par Claude dans le cadre de D5 b) : la carte MJ ne connaît pas l'étage
affiché par la tablette (amendement UX-15) ; elle filtre masqué, réserve et vision courante sur
l'étage propre du pion, et la tablette met « ? » sur un pion non PJ d'un autre étage
(`turnOrderForDisplay`).

## Reste à faire

1. Lire le rapport de l'étape 2 (`...\team-frise\e2\`), relire le diff, muter l'effet :
   notamment le câblage du prédicat de vision de `gm.js` (`isCellVisible: isTurnCellVisible`),
   que les unitaires ne couvrent pas (mutation W3 restée verte) — le test Playwright (3) de
   l'étape 2 doit le couvrir.
2. `pnpm run verify` sur `team/frise-carte` (si OOM, les cinq étapes une à une).
3. Fusionner `team/frise-carte` dans `claude/project-thread-l6d8wt`, mettre à jour la table
   « Suite produit » de `docs/ETAT.md`.
4. Outil : `node tools/bump-version.mjs X.Y.Z` et notes de version à la main (README,
   `docs/SUIVI_EVOLUTION.md`) — numéro à demander à David.
5. Rapport à David, feu vert, puis publication : **carte d'abord**, outil ensuite.

## Points ouverts

- La dernière session Mistral a ouvert une connexion vers 2a06:98c1:3200::90 (Cloudflare,
  processus python de Vibe), hors de l'adresse résolue d'api.mistral.ai. Probablement un autre
  service de Mistral, mais pas prouvé : **plus aucune délégation Mistral avant l'accord de David**.
- Le compte Team se lance par `scratchpad\run-claude-team.ps1` (copie de `deleguer-pro` sur
  `~/.claude-team`) ; David a ajouté la règle de permission le 06/12/2026.

## Reprise

```
git -C E:\rpg-map-display-team-frise log --oneline -6
```
