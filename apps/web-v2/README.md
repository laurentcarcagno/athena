# @athena/web-v2

Interface d'Athena (v2, seule depuis le retrait de la v1 en L72) : application Vite et React 18, servie à la racine `/` (base Vite par défaut `/` ; `ATHENA_BASE` peut encore la servir sous un préfixe). Les écrans arrivent à partir du lot L12 ; ce lot livre l'application qui démarre, avec ses thèmes, ses langues et la galerie des jetons. Décisions : `docs/ui-v2/decisions.md`, D-15.

## Commandes

| Commande                                  | Effet                                                                                                                         |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `pnpm --filter @athena/web-v2 dev`        | Serveur de développement sur `http://127.0.0.1:3000/` ; `/auth`, `/v1` et `/healthz` sont relayés vers `ATHENA_API`.          |
| `pnpm --filter @athena/web-v2 build`      | Contrôle des types, `vite build`, puis `scripts/check-dist.mjs` (CSP de production, galerie absente, aucune adresse externe). |
| `pnpm --filter @athena/web-v2 test`       | Tests (Vitest) : préférences, langues, galerie, session, contrat des documents de cadrage, garde d'indépendance.              |
| `pnpm --filter @athena/web-v2 lint`       | Prettier puis lint-v2 (aucun littéral de couleur ou de taille hors des jetons).                                               |
| `pnpm --filter @athena/web-v2 perf:table` | Mesure Chromium de 10 000 lignes du tableau virtualisé (échoue au-delà de 1 000 ms).                                          |
| `pnpm --filter @athena/web-v2 captures`   | Captures de la galerie par thème, mode et largeur dans `docs/refonte-ihm/captures/L08/` (Playwright, résolu depuis `e2e`).    |

## Organisation

| Dossier ou fichier     | Contenu                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| `src/preferences/`     | Thème, mode, densité et langue : modèle pur, lecture du compte, dernier réglage gardé, fournisseur React.     |
| `public/theme-boot.js` | Pose le contexte sur `<html>` avant le premier rendu (aucun flash). Comparé à `model.ts` par `boot.test.ts`.  |
| `src/i18n/`            | Dictionnaires français et anglais, parité imposée par le type, tests de vocabulaire et de texte en dur.       |
| `src/session/`         | Session du BFF et garde d'accès (renvoi vers l'identification, panne, 429).                                   |
| `src/gallery/`         | Galerie `/_galerie`, en développement seulement : absente de `dist/`.                                         |
| `src/base.css`         | Repères communs : focus, cibles de 44 px au doigt, styles provisoires des écrans de démarrage.                |
| `src/*.test.ts`        | Contrat des documents de `docs/ui-v2/` (adresses, parcours, besoins d'API), inventaire, garde d'indépendance. |

## Règles

- Aucune valeur de couleur, de taille ou de durée écrite hors des jetons : lint-v2 le refuse.
- L'application n'importe ni `apps/web`, ni `packages/ui*` (hors `@athena/ui-v2`), ni le moteur de thèmes de la v1 : `src/guard.test.ts`.
- Une personne anonyme est renvoyée vers l'identification avec l'adresse complète, préfixe compris.
