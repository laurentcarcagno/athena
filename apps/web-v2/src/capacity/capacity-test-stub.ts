/**
 * Réponses simulées des écrans Charge et Capacité (`/charge`, `/capacite`, lot L59), pour les tests qui les
 * montent : liste des équipes (`GET /v1/teams`), fiche (`GET /v1/teams/:key`), charge (`…/load`), vue de
 * capacité (`GET /v1/capacity`), disponibilités (`…/availability`), absences (`…/absences`), comptes
 * (`GET /v1/users`) et allocations (`GET /v1/projects/:p/allocations`). À appeler dans le `fetch` simulé
 * avant le repli 404.
 */

/** `GET /v1/teams` simulé : deux équipes. */
export const TEAMS_RESPONSE = [
  {
    key: 'plateforme',
    name: 'Plateforme',
    description: 'Équipe plateforme',
    members: 3,
    managers: ['Pierre'],
  },
  { key: 'segment-sol', name: 'Segment sol', description: '', members: 1, managers: [] },
];

/** `GET /v1/teams/plateforme` simulé : fiche et membres. */
export const TEAM_DETAIL_RESPONSE = {
  key: 'plateforme',
  name: 'Plateforme',
  description: 'Équipe plateforme',
  members: [
    { subject: 'u1', name: 'Pierre', role: 'manager' },
    { subject: 'u2', name: 'Ada', role: 'member' },
  ],
};

/** `GET /v1/teams/plateforme/load` simulé : charge par personne. */
export const TEAM_LOAD_RESPONSE = {
  team: { key: 'plateforme', name: 'Plateforme' },
  members: [
    {
      subject: 'u2',
      name: 'Ada',
      role: 'member',
      open: 9,
      late: 2,
      remaining: 21,
      byProject: [
        { project: 'ARI', open: 6 },
        { project: 'NOVA', open: 3 },
      ],
    },
    {
      subject: 'u1',
      name: 'Pierre',
      role: 'manager',
      open: 3,
      late: 0,
      remaining: 5,
      byProject: [{ project: 'ARI', open: 3 }],
    },
  ],
  totals: { open: 12, late: 2, remaining: 26 },
  average: 6,
};

/** `GET /v1/capacity?from=2026-01-01&to=2026-02-29&granularity=month` simulé : deux personnes, une équipe, un goulot. */
export const CAPACITY_VIEW_RESPONSE = {
  granularity: 'month',
  overloadPercent: 110,
  workdayMinutes: 468,
  periods: [
    { key: '2026-01', from: '2026-01-01', to: '2026-01-31' },
    { key: '2026-02', from: '2026-02-01', to: '2026-02-28' },
  ],
  people: [
    {
      subject: 'u1',
      name: 'Pierre',
      teams: ['plateforme'],
      cells: [
        {
          period: '2026-01',
          capacityMinutes: 9360,
          loadMinutes: 4680,
          level: 'normal',
          projects: [{ project: 'ARI', minutes: 4680 }],
        },
        {
          period: '2026-02',
          capacityMinutes: 9360,
          loadMinutes: 4680,
          level: 'normal',
          projects: [{ project: 'ARI', minutes: 4680 }],
        },
      ],
    },
    {
      subject: 'u2',
      name: 'Ada',
      teams: ['plateforme'],
      cells: [
        {
          period: '2026-01',
          capacityMinutes: 9360,
          loadMinutes: 2808,
          level: 'free',
          projects: [{ project: 'ARI', minutes: 2808 }],
        },
        {
          period: '2026-02',
          capacityMinutes: 9360,
          loadMinutes: 10296,
          level: 'tight',
          projects: [{ project: 'ARI', minutes: 10296 }],
        },
      ],
    },
  ],
  teams: [
    {
      team: 'plateforme',
      name: 'Plateforme',
      cells: [
        {
          period: '2026-01',
          capacityMinutes: 18720,
          nominativeMinutes: 7488,
          genericMinutes: 0,
          freeMinutes: 11232,
          level: 'free',
        },
        {
          period: '2026-02',
          capacityMinutes: 18720,
          nominativeMinutes: 10296,
          genericMinutes: 4680,
          freeMinutes: 3744,
          level: 'tight',
        },
      ],
      needs: [{ roleLabel: 'Développeur', minutes: [0, 4680] }],
    },
  ],
  bottlenecks: [
    {
      team: 'plateforme',
      name: 'Plateforme',
      period: '2026-02',
      saturationPercent: 80,
      projects: [
        { project: 'ARI', minutes: 10296 },
        { project: 'NOVA', minutes: 4680 },
      ],
    },
  ],
};

/** `GET /v1/capacity/availability?subject=u1` simulé. */
export const AVAILABILITIES_RESPONSE = [
  { id: 'av1', subject: 'u1', from: '2026-02-01', to: null, ratio: 0.8, workdayMinutes: 432 },
];

/** `GET /v1/capacity/absences?subject=u1` simulé. */
export const ABSENCES_RESPONSE = [
  { id: 'ab1', subject: 'u1', from: '2026-03-02', to: '2026-03-06', halfDay: false, kind: 'leave' },
];

/** `GET /v1/users` simulé : deux comptes. */
export const USERS_RESPONSE = [
  { subject: 'u1', username: 'pm.dev', displayName: 'Pierre' },
  { subject: 'u2', username: 'ada.dev', displayName: 'Ada' },
];

/** `GET /v1/projects` simulé (liste du fil d’Ariane aussi). */
export const PROJECTS_RESPONSE = [
  { key: 'ARI', name: 'Ariane' },
  { key: 'NOVA', name: 'Nova' },
];

/** `GET /v1/projects/ARI/allocations` simulé : une nominative, un besoin générique. */
export const ALLOCATIONS_RESPONSE = [
  {
    id: 'a1',
    project: 'ARI',
    subject: 'u2',
    team: null,
    roleLabel: null,
    from: '2026-01-05',
    to: null,
    fte: 0.5,
  },
  {
    id: 'a2',
    project: 'ARI',
    subject: null,
    team: 'plateforme',
    roleLabel: 'Développeur',
    from: '2026-02-01',
    to: '2026-06-30',
    fte: 2,
  },
];
