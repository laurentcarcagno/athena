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
- Pour L03 (revue L02) : `inventory.test.ts` — exiger que tout rôle de `x-athena-roles` soit dans `ROLE_ORDER` ; figer le nombre d'opérations en attente (ou corriger D-03) ; supprimer le test redondant et remplacer `screen.length > 10` par un contrôle de préfixe du glossaire.
- Pour L04 (revue L02) : rattacher à une entrée du rail les écrans « Versions », « Page du sprint », « Barre de vues du projet », « Vue Arbre du tracker » de l'inventaire.
- Pour L08 (revue L02) : inclure `vitest.config.ts` dans le tsconfig de `apps/web-v2` ; vérifier sur les comptes réels si `athena-pm` sans `athena-team-member` peut lire un ticket (sinon `besoins-api.md`).
- Pour L09 (revue L01) : `tools/ui-v2/render-maquettes.mjs` — attendre les polices avec `document.fonts.load` après rendu ; repli de `launch()` limité à l'absence du navigateur et chemins Linux/macOS ; exception commentée (ou cible) dans `check-external-urls` pour `tools/ui-v2` ; script `pnpm maquettes` à la racine ; `decodeURIComponent` protégé.

## L02 : Paquet `apps/web-v2` minimal et test d'inventaire (T-0278)
- Fait :
  - paquet `@athena/web-v2` sans interface : `package.json` (vitest 4.1.12, `@types/node`, mêmes versions que le reste du dépôt), `tsconfig.json`, `vitest.config.ts` ; `build` et `typecheck` = `tsc --noEmit`, `lint` provisoire (message, comme `@athena/api`), branché sur `lint-v2` en L06 ;
  - `docs/ui-v2/inventaire.md` : 143 opérations sur 358 placées, une ligne chacune (identifiant, méthode et chemin, écran ou action, rôles, droit projet, implémenté). Domaines : Tickets 21, Trackers 33, Recherche 10, Agile 28, Planning 5, Traçabilité 27, Baselines 4, Code et livraison 15 ;
  - `apps/web-v2/src/inventory.test.ts` (7 tests) : compare l'inventaire à `openapi.json` (identifiant, méthode, chemin, rôles), exige une seule place par opération, interdit « item » et « artefact », vérifie la synthèse et la liste `PENDING` (215 opérations, 16 domaines en attente, explicite dans le test et dans le fichier). Contrôle fait par mutations : ligne supprimée, rôle, chemin, mot interdit et domaine en attente retiré font échouer le test ;
  - D-03 dans `decisions.md`.
- Écarts au plan :
  - le plan liste 15 domaines pour L03 ; il en manque un : **Projets** (`Core_listProjects`, `Core_createProject`, écran `/projets`), qui ne relève d'aucun domaine du prompt. Ajouté à `PENDING` pour L03 ;
  - `Worklog_plannedVsConsumed` est laissé à « Équipes » (L03), les trois autres opérations Worklog sont dans Tickets ;
  - `ItemApproval_flow` et `ItemApproval_setFlow` (circuit d'un tracker) sont classées dans Trackers, `ItemApproval_state` et `ItemApproval_decide` dans Tickets ;
  - `Integrations_releaseNotes` est dans Agile (écran Versions), pas dans Code et livraison ; les webhooks entrants GitLab et historique (sans rôle, appel machine) sont dans Code et livraison, `receiveInbound` reste en « Automatisation » ;
  - colonne « Droit projet » ajoutée (responsable du projet, administrateur du tracker), relevée dans les contrôleurs et `member.service.ts` ; elle n'est pas dans l'OpenAPI et n'est pas contrôlée par le test (vocabulaire seulement).
- Décisions : D-03. Les rôles de l'inventaire sont les rôles effectifs (`x-athena-roles` plus l'héritage du garde d'authentification), pas la liste brute.
- Points à vérifier :
  - le garde d'authentification donne les droits de membre d'équipe à `qa`, `manager`, `pmo` et au `director` en lecture, mais pas à `pm` : les routes déclarées `athena-team-member, athena-admin` (lecture d'un ticket, commentaires, historique, pièces jointes) excluent donc un chef de projet qui n'aurait pas aussi le rôle `athena-team-member` dans Keycloak. À confirmer avec le jeu de rôles réel avant de filtrer le rail et les actions en L08 et suivants ;
  - la lecture du contrôleur et du garde d'authentification (`apps/api`) n'enfreint pas l'interdit du plan (seuls les fichiers de l'ancienne interface sont interdits) ;
  - `turbo run build` signale « no output files » pour `@athena/web-v2#build` : normal, le paquet ne produit rien avant le lot du socle Vite ;
  - `pnpm-lock.yaml` : ajout de l'importateur `apps/web-v2` seulement.
- Tests de l'ancienne suite e2e remplacés : aucun.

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
