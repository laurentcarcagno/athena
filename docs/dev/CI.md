# Chaîne d'intégration et de sécurité (plan § 13.2)

Pipeline GitLab : `.gitlab-ci.yml`. Étapes : `verify`, `security`, `package`, `recette`, `nightly`.

| Job | Quand | Contrôle | Bloquant |
|---|---|---|---|
| `verify` | toujours | lint, types, tests (PostgreSQL de service), build, hors `@athena/e2e` et `@athena/sdk` (provisoire, voir plus bas) | oui |
| `e2e-v2` | toujours | interface (v2, seule depuis L72, servie à la racine `/`) : `check-external-urls --dist`, puis e2e complet en mode `stub` sous les en-têtes CSP de production (`vite preview` à la racine, sans Keycloak ni base) | oui |
| `commit-authors` | merge request | auteur et committer uniques (§ 13.4) | oui |
| `commit-signatures` | merge request | chaque commit est signé par une clé de `tools/allowed_signers` (SSH) ou du trousseau (GPG) | oui |
| `secrets` | toujours | gitleaks sur le dépôt et l'historique | oui |
| `audit` | toujours | `pnpm audit --audit-level=high` | oui |
| `sast-semgrep` | toujours | règles `p/typescript`, `p/nodejs`, `p/jwt` et `tools/semgrep/athena.yml` (SQL concaténé, `eval`, `child_process`, JWT non vérifié, `fetch` non protégé) | oui |
| `sca-osv` | toujours | osv-scanner sur `pnpm-lock.yaml` | oui |
| `sbom-licences` | toujours | SBOM CycloneDX (`sbom.cdx.json`) et contrôle des licences (`tools/check-licenses.mjs`) | oui |
| `iac-trivy` | toujours | Trivy sur Dockerfile, chart Helm et déploiement VM | oui (HIGH, CRITICAL) |
| `images` | étiquette | construction (kaniko) des images `api` et `web` | oui |
| `images-scan-sign` | étiquette | Trivy sur les images, signature cosign, attestation de provenance (SLSA) | oui |
| `dast-zap` | étiquette, si `RECETTE_URL` | OWASP ZAP (baseline) sur la recette | rapport |
| `contract-schemathesis` | étiquette, si `RECETTE_URL` et `RECETTE_TOKEN` | contrat OpenAPI : pas d'erreur serveur, conformité des réponses | oui |
| `charge-k6` | planification nocturne | `tools/k6/athena.js` : liste, recherche, création, rafale de webhooks ; seuils du plan | oui |

Interface (v2, seule depuis le retrait de la v1 en L72 ; voir D-16 de `docs/ui-v2/decisions.md`) : `pnpm --filter @athena/e2e test:v2:stub` rejoue la suite e2e complète en mode `stub` sous la CSP de production, sans infrastructure (c'est le job `e2e-v2`) ; `pnpm --filter @athena/e2e test:v2` ajoute les parcours réels (connexion Keycloak, flux de notifications, rôles) et exige l'infra de `deploy/dev/` démarrée. `node tools/check-external-urls.mjs --dist` contrôle aussi les paquets construits.

**Mesure provisoire, à revoir plus tard (décision de l'utilisateur, L09).** `pnpm check` inclut `@athena/e2e#test` (Keycloak, MinIO et base complète requis) et `@athena/sdk#test` (en échec avant la refonte) : il ne passait pas sur le seul service PostgreSQL du job. Le job `verify` exécute donc `pnpm check --filter='!@athena/e2e' --filter='!@athena/sdk'`. Les deux paquets ne sont pas modifiés et ne sont plus contrôlés en CI : depuis L72, `@athena/e2e` n'a plus de script `test` par défaut (l'ancienne suite v1 est supprimée) et tourne sur le poste de développement (`test:v2`, `test:v2:stub`) ; pour la CI, par le job `e2e-v2` ; `@athena/sdk` reste à réparer. À retirer du filtre quand l'infra ou le test sera prête.

Le fuzzing des analyseurs (ATQL, mappeurs de webhooks entrants, import YAML des tickets, lecteur `.sdoc`) est dans la suite de tests (`apps/api/src/security/fuzz.test.ts`) : il tourne dans `verify`.

## Variables de projet à définir

| Variable | Usage |
|---|---|
| `RECETTE_URL` | URL de l'environnement de recette (DAST, contrat, charge) |
| `RECETTE_TOKEN` | jeton d'accès personnel en écriture d'un compte de recette (profil, « Jetons d'accès personnels ») |
| `COSIGN_PRIVATE_KEY`, `COSIGN_PASSWORD` | clé de signature des images (variables masquées et protégées) |
| `K6_PROJECT`, `K6_TRACKER`, `K6_HOOK_PATH`, `K6_HOOK_SECRET` | cibles de la charge nocturne |

## Planification

Créer dans GitLab (CI/CD, planifications) une exécution quotidienne à 2 h pour `charge-k6`. Les analyses de recette (ZAP, Schemathesis) s'exécutent à chaque étiquette de version.

## Limites

Ces jobs n'ont pas pu être exécutés depuis le poste de développement (pas de GitLab Runner, ni de recette) : leur syntaxe est validée (YAML, scripts), et `check-licenses.mjs`, `check-commit-signatures.sh` et `tools/k6/athena.js` ont été essayés localement. Le premier pipeline sur l'instance GitLab de l'organisation servira de recette de la chaîne.
