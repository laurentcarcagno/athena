# Règles métier extraites de l'ancienne interface

Les fichiers de l'ancienne interface (`apps/web`, `packages/ui*`, `e2e/visuel/`, captures de `docs/user/`, etc.) sont interdits à la lecture (prompt § 1.3).
Exception : une règle métier qui n'existe que là peut être lue pour cette règle seule. Elle est notée ici, et tout le reste du fichier est ignoré.

| Fichier | Règle | Raison | Lot |
|---|---|---|---|
| `apps/web/src/App.tsx` | Routes et redirections (lecture par Grep sur `path=` et `Navigate` uniquement) | Le contrat d'URL (`docs/ui-v2/urls.md`) doit reprendre les chemins existants | L04 (prévu) |
