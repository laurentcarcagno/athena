/**
 * Réponses simulées de l'écran Paramètres du projet (`/p/:p/parametres/:s`, lot L62), pour les tests qui le
 * montent : membres (`GET /v1/projects/:p/members`), comptes (`GET /v1/users`), listes d'ayants droit
 * (`GET/PUT/DELETE …/access-lists`), contrôle export (`GET/PUT …/export-control`) et marquage d'un ticket
 * (`PUT …/artifacts/:key/marking`). À appeler dans le `fetch` simulé avant le repli 404.
 */

/** `GET /v1/projects/ARI/members` simulé. */
export const MEMBERS_RESPONSE = [
  {
    subject: 'u1',
    username: 'admin.dev',
    displayName: 'Admin Dev',
    email: 'admin.dev@example.test',
    role: 'manager',
    addedBy: 'seed',
  },
  {
    subject: 'u2',
    username: 'user.dev',
    displayName: 'User Dev',
    email: null,
    role: 'member',
    addedBy: 'u1',
  },
];

/** `GET /v1/users` simulé. */
export const USERS_RESPONSE = [
  {
    subject: 'u1',
    username: 'admin.dev',
    displayName: 'Admin Dev',
    email: 'admin.dev@example.test',
  },
  { subject: 'u2', username: 'user.dev', displayName: 'User Dev', email: null },
  { subject: 'u3', username: 'pm.dev', displayName: 'Chef Projet', email: null },
];

/** `GET /v1/projects/ARI/access-lists` simulé : une liste propre au tracker BUG. */
export const ACCESS_LISTS_RESPONSE = [
  {
    scope: 'tracker',
    tracker: 'BUG',
    members: [{ subject: 'u1', username: 'admin.dev', displayName: 'Admin Dev' }],
  },
];

/** `GET /v1/projects/ARI/export-control` simulé : un ayant droit, deux tickets marqués. */
export const EXPORT_CONTROL_RESPONSE = {
  members: [{ subject: 'u1', username: 'admin.dev', displayName: 'Admin Dev' }],
  marked: 2,
};
