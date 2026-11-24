# Règles métier extraites de l'ancienne interface

Les fichiers de l'ancienne interface (`apps/web`, `packages/ui*`, `e2e/visuel/`, captures de `docs/user/`, etc.) sont interdits à la lecture (prompt § 1.3).
Exception : une règle métier qui n'existe que là peut être lue pour cette règle seule. Elle est notée ici, et tout le reste du fichier est ignoré.

| Fichier | Règle | Raison | Lot |
|---|---|---|---|
| `apps/web/src/lib/pins.tsx` | Adresse d'un favori ou d'un récent : une vue est désignée par `TRACKER:identifiant` et s'ouvre en `/p/:p/t/:tracker/tableau?v=identifiant` (la v1 écrit `?v=`, le contrat de la v2 réserve `filtre` à l'identifiant d'une recherche ou d'un filtre enregistré). Lecture limitée à la fonction `pinHref` (Grep sur `pinHref` et `?v=`) | Le rail de la v2 doit ouvrir les favoris de vue ; la forme de `ref` est celle de l'API (`apps/api/src/core/pin.test.ts`) | L17 |
| `apps/web/src/App.tsx` | Adresses des routes, cibles des redirections et modules qui gardent une route (`FeatureRoute` : `ppm.portfolios`, `ppm.finance`, `ppm.capacity`). Lecture limitée au résultat d'un Grep sur `path=` et `Navigate` : les lignes qui n'en contiennent pas (route index du projet, composant d'accueil, contenu des composants `RedirectTo*`) n'ont pas été lues | Le contrat d'URL (`docs/ui-v2/urls.md`) doit reprendre toutes les adresses et redirections existantes (prompt § 3.2) | L04 |
