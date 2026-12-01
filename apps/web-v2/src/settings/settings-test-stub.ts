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

/** `GET /v1/projects/ARI/trackers` simulé (L63) : le tracker SRS et son compte de tickets. */
export const TRACKERS_RESPONSE = [
  {
    key: 'SRS',
    name: 'Exigences logicielles',
    description: null,
    typeKey: 'bug',
    artifacts: 2,
    category: 'development',
  },
];

/** `GET /v1/projects/ARI/trackers/SRS` simulé (L63) : la définition du tracker et ses champs. */
export const TRACKER_DEF_RESPONSE = {
  key: 'SRS',
  name: 'Exigences logicielles',
  typeKey: 'bug',
  historyMode: 'direct',
  layout: null,
  fields: [
    {
      id: '1',
      key: 'title',
      label: 'Titre',
      type: 'text',
      config: {},
      required: true,
      isContent: true,
      semanticRole: 'title',
      readRoles: null,
      writeRoles: null,
    },
    {
      id: '2',
      key: 'severity',
      label: 'Sévérité',
      type: 'select',
      config: { options: ['mineure', 'majeure'] },
      required: false,
      isContent: true,
      semanticRole: null,
      readRoles: null,
      writeRoles: ['athena-qa'],
    },
    {
      id: '3',
      key: 'assignee',
      label: 'Responsable',
      type: 'user',
      config: {},
      required: false,
      isContent: false,
      semanticRole: 'assignee',
      readRoles: ['athena-pm'],
      writeRoles: null,
    },
  ],
  statuses: [
    { id: 's1', key: 'open', name: 'Ouvert', category: 'todo', color: null, position: 0 },
    {
      id: 's2',
      key: 'review',
      name: 'En revue',
      category: 'in_progress',
      color: null,
      position: 1,
    },
  ],
  transitions: [{ id: 't1', name: 'Mettre en revue', fromStatusId: 's1', toStatusId: 's2' }],
};

/** `GET /v1/field-types` simulé (L63) : les noms des types de champ, triés. */
export const FIELD_TYPES_RESPONSE = [
  'checkbox',
  'date',
  'multiselect',
  'number',
  'richtext',
  'select',
  'text',
  'user',
];

/** `GET /v1/projects/ARI/shared-fields` simulé (L63) : un champ du projet, un de l’organisation. */
export const SHARED_FIELDS_RESPONSE = [
  {
    key: 'severity',
    label: 'Sévérité commune',
    type: 'select',
    config: { options: ['mineure', 'majeure', 'critique'] },
    scope: 'project',
  },
  { key: 'site', label: 'Site', type: 'text', config: {}, scope: 'organization' },
];

/** `GET …/trackers/SRS/fields/severity/impact` simulé (L63) : aperçu d’impact de l’API. */
export const FIELD_IMPACT_RESPONSE = {
  artifacts: 2,
  withValue: 1,
  withoutValue: 1,
  isTitle: false,
  canRemoveWithoutPurge: false,
  canBecomeRequired: false,
};

/** `GET …/trackers/SRS/admins` simulé (L63). */
export const TRACKER_ADMINS_RESPONSE = [
  { subject: 'u9', name: 'Autre Personne', grantedAt: '2026-11-20T10:00:00.000Z' },
];

/** `GET /v1/tracker-types` simulé (L64) : un type livré, un type de l'organisation. */
export const TRACKER_TYPES_RESPONSE = [
  {
    key: 'bug',
    name: 'Bug',
    description: 'Défaut logiciel',
    category: 'development',
    builtin: true,
    modified: false,
  },
  {
    key: 'exigence',
    name: 'Exigence',
    description: 'Exigence du client',
    category: 'development',
    builtin: false,
    modified: true,
  },
];

/** `GET /v1/projects/ARI/boards` simulé (L65) : un board configuré sur le tracker BUG. */
export const BOARDS_RESPONSE = [{ key: 'kanban', name: 'Kanban', trackerKeys: ['BUG'] }];

/** `GET /v1/projects/ARI/automations` simulé (L65) : une règle active, une en pause. */
export const RULES_RESPONSE = [
  {
    id: 'r1',
    name: 'Bug bloquant signalé',
    enabled: true,
    trigger: 'artifact.created',
    condition: 'severity = bloquante',
    actions: [{ type: 'comment', body: 'Bug bloquant : prise en charge prioritaire demandée.' }],
  },
  {
    id: 'r2',
    name: 'Relance des tickets bloqués',
    enabled: false,
    trigger: 'schedule',
    condition: 'status = blocked',
    actions: [{ type: 'comment', body: 'Toujours bloqué : à traiter au prochain point d’équipe.' }],
  },
];

/** `GET /v1/automations/r1/runs` simulé (L65). */
export const RULE_RUNS_RESPONSE = [
  { artifactKey: 'ARI-BUG-0001', status: 'ok', detail: '', at: '2026-11-20T10:00:00.000Z' },
  {
    artifactKey: 'ARI-BUG-0002',
    status: 'skipped',
    detail: 'condition non remplie',
    at: '2026-11-20T11:00:00.000Z',
  },
];

/** `GET /v1/projects/ARI/baselines` simulé (L65) : deux baselines. */
export const BASELINES_RESPONSE = [
  {
    name: 'v2.0',
    gitTag: 'refs/tags/v2.0',
    gitSha: 'abcdef1234567890',
    docShas: { urd: 'sha1111111' },
    createdBy: 'u1',
    createdAt: '2026-11-20T10:00:00.000Z',
  },
  {
    name: 'v1.0',
    gitTag: 'refs/tags/v1.0',
    gitSha: '1234567890abcdef',
    docShas: { urd: 'sha0000000' },
    createdBy: 'u1',
    createdAt: '2026-10-01T09:00:00.000Z',
  },
];

/** `GET /v1/projects/ARI/baselines-diff?from=v1.0&to=v2.0` simulé (L65). */
export const BASELINE_DIFF_RESPONSE = {
  created: ['ARI-BUG-0007'],
  modified: ['ARI-BUG-0001'],
  deleted: [],
  trackers: ['BUG'],
  docs: [
    {
      source: 'urd',
      from: 'sha0000000',
      to: 'sha1111111',
      added: [{ uid: 'URD-12', title: 'Authentification forte' }],
      modified: [],
      removed: [{ uid: 'URD-03', title: 'Ancien login' }],
    },
  ],
};

/** `GET /v1/projects/ARI/baselines-diff/export?from=v1.0&to=v2.0` simulé (L65). */
export const BASELINE_EXPORT_RESPONSE = {
  filename: 'baselines-ARI-v1.0-v2.0.csv',
  csv: '﻿kind,change,key,title\nitem,added,ARI-BUG-0007,\n',
};

/** `GET /v1/projects/ARI/code-repos` simulé (L66) : deux dépôts reliés. */
export const CODE_REPOS_RESPONSE = [
  { path: 'groupe/ariane', defaultBranch: 'main' },
  { path: 'groupe/ariane-docs', defaultBranch: 'release' },
];

/** `POST /v1/projects/ARI/integrations/gitlab` simulé (L66) : adresse du webhook et secret. */
export const GITLAB_HOOK_RESPONSE = {
  path: '/hooks/in/gitlab/demo/ARI',
  secret: 'glhook_simule0123456789abcdef0123456789abcdef',
};

/** `POST /v1/projects/ARI/integrations/history` simulé (L66). */
export const HISTORY_HOOK_RESPONSE = {
  path: '/hooks/in/history/demo/ARI',
  secret: 'glhook_hist0123456789abcdef0123456789abcdef',
};

/** `POST /v1/projects/ARI/rebuild` simulé (L66). */
export const REBUILD_RESPONSE = { trackers: 2, artifacts: 5 };

/** `POST /v1/projects/ARI/history/migrate-keys` simulé (L66). */
export const MIGRATE_KEYS_RESPONSE = { moved: 3, removed: 1, commit: 'abc1234def5678' };

/** `GET /v1/projects/ARI/approvals` simulé (L65) : un jalon exigé en attente, une baseline non requise. */
export const APPROVALS_RESPONSE = [
  {
    type: 'release',
    ref: 'V2.0',
    id: 'rel-1',
    requiresApproval: true,
    state: 'pending',
    decisions: [],
  },
  {
    type: 'baseline',
    ref: 'v1.0',
    id: 'base-1',
    requiresApproval: false,
    state: 'not_required',
    decisions: [
      {
        approver: 'u9',
        approverName: 'Qa Dev',
        decision: 'approved',
        comment: 'vu',
        decidedAt: '2026-11-21T08:00:00.000Z',
      },
    ],
  },
];
