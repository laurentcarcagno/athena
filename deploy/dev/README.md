# Infrastructure de développement (temporaire)

Pile locale pour développer Athena. **Jamais en production** : secrets factices, Keycloak en `start-dev`, OpenBao en mode dev (données en mémoire, rescellé à chaque redémarrage). Ports liés à `127.0.0.1`.

| Service | URL / port | Accès (dev) |
|---|---|---|
| PostgreSQL 16 | `127.0.0.1:5432`, base `athena` | utilisateur `athena`, mot de passe dans `.env` |
| Redis 7 | `127.0.0.1:6379` | sans mot de passe |
| MinIO (S3) | API `:9000`, console `:9001` | identifiants dans `.env` |
| Keycloak 26 | http://127.0.0.1:8080 , realm `athena` | admin dans `.env` ; utilisateurs `admin.dev`, `user.dev` (voir `keycloak/athena-realm.json`) |
| OpenBao | http://127.0.0.1:8200 | jeton racine dans `.env` ; KV v2 `secret/`, Transit `athena-org-default`, politique `athena-api` |

## Commandes
```
cp .env.example .env        # une seule fois
docker compose up -d
docker compose ps -a
docker compose down         # arrêt, données conservées
docker compose down -v      # arrêt et effacement des données
```

## Notes
- Le compte `admin.dev` se connecte sans TOTP (environnement de développement). En production, la MFA des administrateurs reste exigée (voir `docs/admin/INSTALLATION.md`).
- Le client `athena-web` est confidentiel avec PKCE S256 (modèle BFF).
- GitLab n'est pas démarré ici : on utilise l'instance interne existante. Un GitLab local ne serait ajouté qu'en cas de besoin de tests isolés (≥ 4 Go de mémoire).
- `.env` est ignoré par Git.

## GitLab local (besoins applicatifs)
- http://127.0.0.1:8929 (SSH `127.0.0.1:2224`), utilisateur `root`, mot de passe `GITLAB_ROOT_PASSWORD` dans `.env`.
- Sert aux tests d'intégration d'Athena (synchronisation d'historique, connecteur de code, webhooks). **Ce n'est pas le dépôt d'Athena** : son `origin` est `ssh://git@gitlab.karka.lan:2222/tools/athena.git`.
- Premier démarrage : 3 à 5 minutes. Le mot de passe doit respecter la politique de GitLab (pas de mots courants).
- Pour que GitLab appelle des webhooks locaux, activer « Autoriser les requêtes vers le réseau local » (Admin > Paramètres > Réseau) dans cette instance de test uniquement.

## Données de démonstration (`node tools/dev-start.mjs`)
- Projets ARI, NOVA (agile) et LUMEN (tableau de bord), puis, si Keycloak répond, deux équipes (`plateforme`, `segment-sol`) dont les membres portent les tickets ouverts de NOVA et LUMEN, et le portefeuille `spatial` (LUMEN en santé forcée « attention » avec note). Visibles dans « Charge des équipes » et « Portefeuilles ». Amorçage idempotent.
- Comptes : `pm.dev`, `qa.dev`, `manager.dev`, `pmo.dev`, `director.dev` (mots de passe `dev-only-<rôle>`), créés par le script.

## Interface sur un autre port que 3000

L'interface (v2, seule depuis le retrait de la v1 en L72) est servie sur 3000 et le BFF de l'API n'accepte que cette origine (`WEB_ORIGIN`). Quand un autre programme tient déjà le 3000, **ne l'arrêtez pas** : changez le port par variable d'environnement, le défaut reste 3000.

| Quoi | Variable | Effet |
|---|---|---|
| Serveur Vite (dev et `preview`), `node tools/dev-start.mjs` | `ATHENA_WEB_PORT` | port de l'interface ; `dev-start` en déduit `WEB_ORIGIN` et `CORS_ORIGIN` de l'API |
| Tests e2e (`cd e2e && pnpm test:v2`, live comme stub) | `E2E_V2_PORT` | port de `vite preview` et de Playwright ; l'API démarrée par Playwright prend cette origine pour `WEB_ORIGIN` et `CORS_ORIGIN` |
| Client Keycloak `athena-web` | `ATHENA_WEB_PORT` (import du realm) | redirections, origines web et déconnexion du realm importé ; le port 3000 reste accepté pour les autres usages |

La connexion elle-même ne redirige pas vers l'interface : le rappel OIDC est celui de l'API (`http://localhost:3001/auth/callback`), inchangé. Seules la déconnexion (redirection finale) et les origines web de Keycloak connaissent le port de l'interface.

Sur un Keycloak **déjà importé** (le cas courant, le realm n'est importé qu'une fois), ajoutez l'origine sans recréer le conteneur :
```
node deploy/dev/keycloak/set-web-port.mjs 3100
E2E_V2_PORT=3100 pnpm --dir e2e test:v2      # exemple : e2e live sur 3100
```
Pour un realm neuf : `ATHENA_WEB_PORT=3100 docker compose up -d keycloak` avant le premier import. Le script n'ajoute que l'origine demandée et lit l'administrateur factice dans `.env`.

## Thème de connexion Keycloak

Le dossier `keycloak/themes/athena` (monté dans le conteneur par `docker-compose.yml`) habille la page de connexion aux couleurs de la charte ATHENA ; le realm l'active par `loginTheme`. La feuille `login/resources/css/login.css` est générée depuis les jetons v2 (`pnpm --filter @athena/tokens-v2 login-theme`, voir `packages/tokens-v2/scripts/build-login.mjs`) : clair et sombre selon le système. Sur un Keycloak déjà importé, régler « Thème de connexion » sur `athena` dans la console d'administration (Realm settings > Themes).
