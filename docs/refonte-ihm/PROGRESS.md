# Refonte IHM : journal de progression

Tenu par les agents `athena-dev` à la fin de chaque lot. Le plus récent en haut.
Gabarit d'entrée :

```
## Lnn : titre (commit <sha>)
- Fait :
- Écarts au plan :
- Décisions :
- Points à vérifier :
- Tests de l'ancienne suite e2e remplacés :
```

---

## Remarques reportées
- Pour L09 (revue L01) : `tools/ui-v2/render-maquettes.mjs` — attendre les polices avec `document.fonts.load` après rendu ; repli de `launch()` limité à l'absence du navigateur et chemins Linux/macOS ; exception commentée (ou cible) dans `check-external-urls` pour `tools/ui-v2` ; script `pnpm maquettes` à la racine ; `decodeURIComponent` protégé.

## L01 : Socle du chantier (T-0277, commit 238cad5) : revue OK
- Fait :
  - `design/` (10 planches, runtime, assets, `canvas.json`) et `logo-athena.svg` versionnés ;
  - squelettes `docs/ui-v2/decisions.md` (D-01, D-02), `besoins-api.md` (B-01 clé `ui.v2`, B-02 points d'extension des plugins) et `regles-metier-extraites.md` ;
  - `tools/ui-v2/render-maquettes.mjs` : serveur local sur `design/`, Playwright, feuille Google Fonts et fichiers `woff2` remplacés par interception (Inter et JetBrains Mono locales), toute autre requête externe interrompue et signalée (sortie 1). Produit les 10 PNG `docs/refonte-ihm/maquettes/<Planche>.png` (1440x940, Fondations 1440x1000), lus et contrôlés visuellement (Main, Fondations) ;
  - dépendances racine `@fontsource/inter` et `@fontsource/jetbrains-mono` 5.1.0 (OFL-1.1).
- Écarts au plan :
  - ajout de deux `devDependencies` à la racine (`package.json`, `pnpm-lock.yaml`), non listées dans les livrables mais exigées par le constat C9 ;
  - le Chromium attendu par Playwright 1.55.1 (build 1187) n'est pas installé sur ce poste : le script se rabat sur le plus récent Chromium présent dans `ms-playwright` (ou `CHROMIUM_PATH`).
- Décisions : D-01 et D-02 dans `docs/ui-v2/decisions.md`. PNG nommés d'après le fichier de la planche (`Main.png`, `Tracker.png`, ...).
- Points à vérifier :
  - `turbo run build lint typecheck test --continue` : 25 tâches sur 27 vertes. Deux échecs sans lien avec le lot, aucun fichier de ces paquets n'étant touché :
    - `@athena/sdk#test` : `packages/sdk-ts` déclare `vitest run` sans déclarer `vitest` en dépendance, donc la commande est introuvable. `pnpm install --frozen-lockfile` ne change rien (écart préexistant) ;
    - `@athena/e2e#test` : la suite exige l'infra de développement (Keycloak, PostgreSQL, MinIO) et a été interrompue par mon délai de 500 s (code 143). Non rejouée ici ;
  - `core.hooksPath` n'est pas défini dans ce clone : les hooks `.githooks/` (dont `commit-msg`) ne tournent pas. Les commits des lots doivent donc être vérifiés à la main (auteur unique, aucun `Co-Authored-By`) ou le clone configuré (`git config core.hooksPath .githooks`). **Réglé le 2026-11-23 : `core.hooksPath = .githooks` activé par l'orchestrateur.** ;
  - sont restés non versionnés, hors périmètre du lot : `Logo-Athena.png`, `PROMPT_REFONTE_IHM_ATHENA.md`, `prompt-ppm-athena-v2.md` ;
  - `check-external-urls` vert ; il ignore `design/` et ne scanne pas `tools/` (la couverture de la v2 vient en L09).
- Tests de l'ancienne suite e2e remplacés : aucun.

---
