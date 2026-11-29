/**
 * Réponses simulées de la vue d'ensemble du projet (`/p/:p`, L41), pour les tests des écrans qui la montent : le moteur de
 * tableaux de bord (`DashboardBoard.test.tsx`, `WidgetContent.test.tsx`) et l'écran lui-même. À appeler dans le `fetch`
 * simulé avant le repli 404.
 */

export const OVERVIEW_KPIS = {
  project: {
    key: 'ARI',
    name: 'Ariane',
    createdAt: '2026-01-05T09:00:00.000Z',
    members: 18,
    managers: ['pm.dev'],
  },
  progress: { total: 1104, done: 412, inProgress: 300, todo: 392, percent: 37 },
  late: 6,
  blocked: 3,
  dueSoon: 9,
  open: 692,
  workload: [{ assignee: 'ada', count: 12 }],
  velocity: { average: 42, forecast: 45, sprints: 3 },
  sprint: null,
  health: { state: 'attention', reasons: ['3 tickets bloqués'] },
};

export const OVERVIEW_META = {
  plannedStart: '2026-01-12',
  plannedEnd: '2026-03-03',
  sponsorSubject: 'u2',
  sponsorName: 'Bruno',
  description: 'Logiciel de vol du satellite d’observation.',
  capacityGranularity: null,
  updatedAt: null,
};

export const OVERVIEW_TRACKERS = {
  trackers: [
    {
      key: 'SYS',
      name: 'Exigences logicielles',
      typeKey: 'requirement',
      category: 'engineering',
      artifacts: 412,
      mine: 2,
      lastActivity: '2026-11-28T10:00:00.000Z',
      statuses: [
        // lint-v2-disable-next-line no-color-literal : fixture d'API, « color » est le champ de teinte de statut de l'API, pas une couleur CSS
        { key: 'done', name: 'Validé', category: 'done', color: 'green', count: 256 },
        // lint-v2-disable-next-line no-color-literal : idem, champ `color` de l'API
        { key: 'doing', name: 'En cours', category: 'in_progress', color: 'blue', count: 58 },
        { key: 'todo', name: 'À faire', category: 'todo', color: null, count: 98 },
      ],
    },
  ],
};

export const OVERVIEW_ACTIVITY = {
  items: [
    {
      id: 'e1',
      kind: 'transition',
      at: '2026-11-28T10:00:00.000Z',
      key: 'ARI-SYS-0012',
      tracker: 'SYS',
      actor: 'ada',
      actorName: 'Ada',
      fields: [],
      from: 'En cours',
      to: 'Validé',
    },
  ],
  next: null,
  people: [{ subject: 'ada', name: 'Ada' }],
};

export const OVERVIEW_RELEASES = [
  {
    id: 'r1',
    name: 'V2.0',
    startsOn: '2026-11-01',
    endsOn: '2027-01-22',
    state: 'planned',
    items: 41,
    doneItems: 18,
    totalPoints: 120,
    donePoints: 55,
    progress: 0.46,
  },
];

export const OVERVIEW_NOTES = [
  {
    id: 'n1',
    writtenAt: '2026-11-27T16:00:00.000Z',
    author: 'pm.dev',
    authorName: 'Pierre',
    schedule: 'ok',
    scope: 'attention',
    risk: 'ok',
    resources: null,
    cost: null,
    comment: 'CDR en bonne voie.',
  },
];

export const OVERVIEW_MINE = {
  total: 2,
  hits: [
    {
      key: 'ARI-REQ-0042',
      project: 'ARI',
      tracker: 'SYS',
      title: 'Délai de reprise après reset watchdog',
      status: 'review',
      statusName: 'En revue',
      statusColor: 'yellow',
      category: 'in_progress',
      values: {},
      version: 2,
      updatedAt: '2026-11-28T09:00:00.000Z',
    },
  ],
};

/** La réponse simulée de la vue d'ensemble pour `url`, ou `null` si l'URL n'en fait pas partie. */
export function overviewResponse(url: string, method = 'GET'): Response | null {
  if (!url.startsWith('/v1/projects/')) return null;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  if (/\/meta(\?|$)/.test(url)) return json(OVERVIEW_META);
  if (/\/status-notes(\?|$)/.test(url)) {
    if (method === 'POST') return json(OVERVIEW_NOTES[0], 201);
    return json(OVERVIEW_NOTES);
  }
  if (/\/kpis(\?|$)/.test(url)) return json(OVERVIEW_KPIS);
  if (/\/overview(\?|$)/.test(url)) return json(OVERVIEW_TRACKERS);
  if (/\/activity(\?|$)/.test(url)) return json(OVERVIEW_ACTIVITY);
  if (/\/roadmap(\?|$)/.test(url)) return json(OVERVIEW_RELEASES);
  if (/\/search(\?|$)/.test(url)) return json(OVERVIEW_MINE);
  return null;
}
