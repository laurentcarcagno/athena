# CLAUDE.md : Athena

Athena : suivi de projet (trackers configurables, type JIRA + Tuleap), historique dans GitLab, plugins, webhooks. Plan complet : `ATHENA_PLAN_DEVELOPPEMENT.md` (ne pas le relire en entier ; lire la section utile).

## Reprise de session (obligatoire)
1. Lire `docs/dev/STATE.md`, puis `docs/dev/tasks/<tâche en cours>/CONTEXT.md`.
2. `git status` et `git log -5`.
3. Lancer les tests ciblés de la tâche, puis annoncer un plan court.
4. En fin de session (ou vers 70 % du contexte) : état stable, commit, mise à jour de `CONTEXT.md` et `STATE.md`, prompt de reprise.

## Règles de commit (plan § 13.4)
- Auteur et committer uniques : `Laurent Carcagno <laurent.carcagno@gmail.com>`.
- Aucun `Co-Authored-By`, aucune mention d'outil dans les messages ni les descriptions de PR.
- Hooks dans `.githooks/` (activés par `core.hooksPath`). Ne jamais utiliser `--no-verify`.
- Commits conventionnels, un changement logique par commit. Ne pas pousser sans demande.

## Conception
- Interface (refonte IHM, `docs/refonte-ihm/`) : application `apps/web-v2` (React 18, Vite), servie à la racine `/` ; composants `packages/ui-v2` (React Aria Components) ; logique sans rendu `packages/web-core` ; jetons `packages/tokens-v2` (DTCG en trois niveaux : primitives, sémantiques, composants ; CSS généré sur `[data-theme][data-mode][data-density]`).
- Thèmes : `encre` et `encre-contraste` (contraste élevé), chacun en clair et en sombre ; densités normale et compacte. Un nom de thème inconnu retombe sur `encre`.
- Références : planches de `design/` et motifs du § 4 de `docs/refonte-ihm/PLAN.md` ; décisions `docs/ui-v2/decisions.md` ; choix validés en L16 `docs/refonte-ihm/L16-validation.md` ; contrat d'URL `docs/ui-v2/urls.md`. L'ancienne charte (`docs/archive/charte-v1/`) ne s'applique pas à la v2.
- Règles : un composant ne lit que des jetons sémantiques ou de composant, jamais une primitive ni un littéral de couleur, taille, espace, rayon, ombre ou durée (`lint-v2`) ; contrastes WCAG 2.2 AA, AAA pour `encre-contraste`, contrôlés par thème et par mode ; la couleur ne porte jamais seule l'information ; aucun dégradé ni verre dépoli ; polices locales Inter et JetBrains Mono (clés et identifiants en mono) ; casse de phrase, sauf en-têtes de colonne, titres de groupe et marquage en capitales (L16, point 1) ; textes FR et EN dans les dictionnaires de la v2, aucun texte en dur.
- CSP de production (`style-src 'self'`) : aucune bibliothèque qui injecte une balise `<style>` ; `style={…}` réservé aux propriétés personnalisées CSS.
- Stack : Node 22, TypeScript, NestJS, React, PostgreSQL, Redis, S3/MinIO, Keycloak (identité), OpenBao (secrets).
- Sécurité dès la conception : voir plan § 13. Aucun secret dans le dépôt.

## Infra de développement
`deploy/dev/` : `docker compose up -d` (voir son README). Secrets factices uniquement.

## Taille des tâches
Une tâche tient dans une session (≈ 5 fichiers, ≈ 400 lignes). Plus gros : découper d'abord dans `docs/dev/tasks/`.

## Changement de lot (reprise IHM)
Fin de lot : arrêt et compte rendu. Aucun lot ne s'ouvre tant que les écarts du lot précédent ne sont pas comblés (sauf écart infaisable, accepté explicitement par l'utilisateur). Détail : `docs/dev/STATE.md`.
