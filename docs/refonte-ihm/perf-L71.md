# Mesures de performance — lot L71 (prompt § 10)

Critères du prompt § 10 : liste de 10 000 tickets en moins de 1 s, mise à jour d'un ticket p95 < 300 ms perçu,
recherche p95 < 500 ms, Gantt fluide à 500 lignes, chunk ECharts chargé à la demande.

Mesures jouées le 2026-12-02 en mode `stub` (API simulée dans le navigateur, zéro service, `E2E_V2_MODE=stub`,
port 3100, `vite preview` sert `apps/web-v2/dist`), en série (`--workers=1`), sans aucun appel réseau externe.

## Résultats

| Critère § 10 | Mesure | Résultat | Budget | Verdict |
|---|---|---|---|---|
| recherche p95 < 500 ms | p95 affiché en pied de l'écran Recherche (mesuré côté client sur les 50 derniers appels ; 6 requêtes stub jouées), `e2e/tests-v2/perf-l71.spec.ts` | **p95 = 138 ms** | < 500 ms | OK |
| mise à jour d'un ticket p95 < 300 ms perçu | édition optimiste du titre en place sur la fiche : saisie → `PATCH …/artifacts/ARI-BUG-0001` envoyé | **80 ms** | < 300 ms | OK |
| Gantt fluide à 500 lignes | 500 tâches stub : fenêtre virtualisée + défilement jusqu'à la dernière ligne (`ARI-TASK-1499`) | **19 lignes montées** sur 500, rendu initial 1 057 ms, défilement jusqu'à la fin **165 ms** | fenêtre bornée (< 120 lignes), défilement < 5 s | OK |
| liste de 10 000 tickets < 1 s | `pnpm --filter @athena/web-v2 perf:table` — Chromium 140.0.7339.186, mode développement de React (plus lent que la production), 3 mesures, la pire compte | **affichage 215 ms** (213 / 210 / 215), 21 lignes montées, défilement jusqu'à la fin 82 ms, tri « Titre » 139 ms | < 1 000 ms | OK |
| chunk ECharts chargé à la demande | test unitaire `apps/web-v2/src/chart-bundle.test.ts` : le paquet d'entrée de production ne contient aucun marqueur d'ECharts | **3 tests passés** (suite web-v2) | hors paquet initial | OK |

Détail des consoles e2e (`perf-l71.spec.ts`, suite stub complète du 2026-12-02) :

```
L71 perf recherche : p95 affiché = 138 ms (dernier appel et p95 sur 6 requêtes stub)
L71 perf édition ticket : saisie → PATCH envoyé en 80 ms (optimiste, perçu < 300 ms)
L71 perf Gantt : rendu initial 1057 ms, 19 lignes montées sur 500, défilement jusqu'à la fin en 165 ms
```

## Contexte des contrôles rejoués en série (sans réseau externe)

- `node tools/check-external-urls.mjs --dist` : **« Aucune URL externe »** (paquets construits de la v2 compris).
- `lint-v2` (jetons) : **320 fichiers, aucun constat** ; `prettier --check` vert sur tous les fichiers touchés du lot
  (les 2 warnings pré-existants hors lot `gantt-test-stub.ts` et `DependancesView.tsx` sont laissés tels quels) ;
  `tsc -p tsconfig.json` (typecheck) propre ; `pnpm --filter "@athena/web-v2..." build` vert — `dist/` conforme à la
  CSP de production (11 fichiers, `check-dist`).
- vitest web-v2 complet (`vitest run --max-workers=1`) : **141 fichiers, 1 867 tests, 1 866 passés, 1 échec**, durée
  381,56 s — seul échec : le flake connu Galerie « dates » (`src/gallery/Gallery.test.tsx`, calqué sur la date du jour,
  hors lot). Dont `inventory.test.ts` (7 tests — inventaire **362/362**), `contract.test.ts` (29 tests) et
  `chart-bundle.test.ts` (3 tests) verts.
- e2e stub complet (`E2E_V2_MODE=stub E2E_V2_PORT=3100 playwright test -c playwright.v2.stub.config.ts --workers=1`,
  `vite preview` sur 3100) : **300 tests, 219 passés, 80 ignorés (live), 1 échec**, 9,4 min — seul échec : le flake
  connu `dashboard.spec.ts:111` « Organiser » (timeout sous charge, hors lot). Les 7 tests du lot passent :
  `axe-l71.spec.ts` 4/4 (4 contextes × 20 écrans, **0 violation axe**) et `perf-l71.spec.ts` 3/3.
- audit axe (`axe-l71.spec.ts`, axe-core 4.10, tags WCAG 2.0–2.2 A/AA) : **4 contextes (encre × clair, encre × sombre,
  encre-contraste × clair, encre-contraste × sombre — les « 3 thèmes × 2 modes » du plan, Q5) × 20 écrans principaux
  de `docs/ui-v2/urls.md`, zéro violation**, 4 tests passés en 1,4 min. Les violations trouvées au premier passage
  ont été corrigées dans le lot (ci-dessous).
- références visuelles (`visuel-v2.spec.ts`, `VISUEL_V2=1`) : **96 captures** (12 écrans × 4 contextes × 2 largeurs
  1440×940 et 390×844) dans `docs/refonte-ihm/captures/L71/`, 4 tests passés en 1,0 min — à relire par l'utilisateur à
  l'arrêt de fin de lot.

## Correctifs d'accessibilité issus de l'audit axe (commits du lot)

- `target-size` (WCAG 2.5.8, cible ≥ 24 px) : boutons de facettes de la Recherche (`min-block-size:
  var(--ath-size-target-fine)`), liens de projets de la carte de chaleur Charge/Capacité (idem), poignées Gantt
  d'étirement et de lien portées à 24×24 et maintenues dans la lane (`clamp`), la poignée de lien étant décalée d'une
  cible entière à droite de celle d'étirement pour ne plus se chevaucher.
- `color-contrast` : étiquettes `small` des cellules de la carte de chaleur — l'`opacity: 0.85` abaissait le contraste
  sous 4,5:1 (4,48 et 3,83 mesurés) ; retirée, le couple fg/bg des jetons d'état passe à 6,07:1 et 5,09:1.
- `aria-required-children` / `aria-required-parent` : les 4 matrices `role="table"` (rapports Risques, portefeuille
  Risques, Traçabilité, Conformité) avaient leurs `columnheader`/`rowheader`/`cell` directement sous la table ;
  enveloppées dans des `role="row"` (`display: contents`, la grille CSS est inchangée). L'`aria-label` par case de la
  matrice risques était déjà en place (i18n fr/en, test unitaire) — l'essai au lecteur d'écran (NVDA/VoiceOver) reste
  à la charge de l'utilisateur (aucun lecteur d'écran installé ici), comme les essais de L16.
