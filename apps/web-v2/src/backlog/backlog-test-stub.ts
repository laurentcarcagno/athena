/**
 * Réponses simulées du backlog et des sprints (`/p/:p/backlog`, `/p/:p/sprints/:id`, L42), pour les tests des écrans qui les
 * montent : le backlog lui-même et la page du sprint. À appeler dans le `fetch` simulé avant le repli 404.
 */

export const BACKLOG_ITEMS = {
  items: [
    {
      key: 'ARI-TASK-0003',
      tracker: 'TASK',
      title: 'Préparer le banc de test',
      status: 'open',
      statusName: 'Ouvert',
      statusColor: 'blue',
      category: 'todo',
      points: 5,
      assignee: 'alice',
      version: 2,
    },
    {
      key: 'ARI-TASK-0001',
      tracker: 'TASK',
      title: 'Corriger le reset watchdog',
      status: 'doing',
      statusName: 'En cours',
      statusColor: null,
      category: 'in_progress',
      points: 3,
      assignee: null,
      version: 7,
    },
    {
      key: 'ARI-TASK-0002',
      tracker: 'TASK',
      title: 'Documenter le protocole',
      status: 'open',
      statusName: 'Ouvert',
      statusColor: 'blue',
      category: 'todo',
      points: null,
      assignee: 'bob',
      version: 1,
    },
  ],
};

export const SPRINTS = [
  {
    id: 's-active',
    name: 'Sprint 14',
    goal: 'Stabiliser le noyau',
    state: 'active',
    startsOn: '2026-11-24',
    endsOn: '2026-12-05',
  },
  {
    id: 's-next',
    name: 'Sprint 15',
    goal: '',
    state: 'planned',
    startsOn: '2026-12-08',
    endsOn: '2026-12-19',
  },
  {
    id: 's-old',
    name: 'Sprint 13',
    goal: '',
    state: 'closed',
    startsOn: '2026-11-10',
    endsOn: '2026-11-21',
  },
];

export const SPRINT_VIEW = {
  id: 's-active',
  name: 'Sprint 14',
  goal: 'Stabiliser le noyau',
  state: 'active',
  startsOn: '2026-11-24',
  endsOn: '2026-12-05',
  items: [
    {
      key: 'ARI-TASK-0010',
      status: 'done',
      statusName: 'Fini',
      done: true,
      title: 'Nettoyer le dépôt',
      points: 2,
    },
    {
      key: 'ARI-TASK-0011',
      status: 'doing',
      statusName: 'En cours',
      done: false,
      title: 'Revoir le parsing',
      points: 8,
    },
  ],
  totalPoints: 10,
  donePoints: 2,
};

export const BURNDOWN = [
  { date: '2026-11-24', remaining: 10, ideal: 10 },
  { date: '2026-11-25', remaining: 8, ideal: 8.33 },
  { date: '2026-11-26', remaining: 8, ideal: 6.67 },
];

/**
 * Répond aux lectures et écritures du backlog et des sprints du projet ARI ; `null` si l'URL n'est pas connue. Les écritures
 * (`rank`, `items`, `start`, `close`, création) sont consignées dans `writes` avec leur corps.
 */
export function backlogResponse(
  url: string,
  method: string,
  body: unknown,
  writes: { method: string; url: string; body: unknown }[],
): { status: number; body: unknown } | null {
  const write = (status: number, response: unknown) => {
    writes.push({ method, url, body });
    return { status, body: response };
  };
  if (url === '/v1/projects/ARI/backlog' && method === 'GET')
    return { status: 200, body: BACKLOG_ITEMS };
  if (url === '/v1/projects/ARI/backlog/rank' && method === 'POST')
    return write(200, BACKLOG_ITEMS);
  if (url === '/v1/projects/ARI/sprints' && method === 'GET') return { status: 200, body: SPRINTS };
  if (url === '/v1/projects/ARI/sprints' && method === 'POST') return write(200, { id: 's-new' });
  if (url === '/v1/projects/ARI/sprints/s-active' && method === 'GET')
    return { status: 200, body: SPRINT_VIEW };
  if (url === '/v1/projects/ARI/sprints/s-active/burndown' && method === 'GET')
    return { status: 200, body: BURNDOWN };
  if (url === '/v1/projects/ARI/sprints/s-active/items' && method === 'POST')
    return write(204, undefined);
  if (/^\/v1\/projects\/ARI\/sprints\/[^/]+\/items\/[^/]+$/.test(url) && method === 'DELETE')
    return write(204, undefined);
  if (/^\/v1\/projects\/ARI\/sprints\/[^/]+\/(start|close)$/.test(url) && method === 'POST')
    return write(200, { completed: 1, returned: ['ARI-TASK-0011'] });
  return null;
}
