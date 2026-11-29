/**
 * Réponses simulées des versions et de la roadmap (`/p/:p/planning?vue=versions`, L43), pour les tests des écrans
 * qui les montent. À appeler dans le `fetch` simulé avant le repli 404.
 */

export const ROADMAP = [
  {
    id: 'rel-1',
    name: 'V1.0',
    startsOn: '2026-11-02',
    endsOn: '2026-11-28',
    state: 'released',
    items: 2,
    doneItems: 2,
    totalPoints: 5,
    donePoints: 5,
    progress: 1,
  },
  {
    id: 'rel-2',
    name: 'V2.0',
    startsOn: '2026-12-01',
    endsOn: '2027-01-22',
    state: 'planned',
    items: 2,
    doneItems: 1,
    totalPoints: 10,
    donePoints: 2,
    progress: 0.2,
  },
];

export const RELEASE_ITEMS = [
  { key: 'ARI-TASK-0010', statusName: 'Fini', done: true, title: 'Nettoyer le dépôt', points: 2 },
  {
    key: 'ARI-TASK-0011',
    statusName: 'En cours',
    done: false,
    title: 'Revoir le parsing',
    points: 8,
  },
];

export const RELEASE_NOTES = {
  markdown:
    '# Notes de version — V2.0\n\nPériode : 2026-12-01 → 2027-01-22 · état : planned\n\n## Tâches\n\n- ARI-TASK-0010 — Nettoyer le dépôt\n- ARI-TASK-0011 — Revoir le parsing _(En cours)_\n',
};

/**
 * Répond aux lectures et écritures des versions du projet ARI ; `null` si l'URL n'est pas connue. Les écritures
 * (création, ajout, retrait, publication) sont consignées dans `writes` avec leur corps.
 */
export function versionsResponse(
  url: string,
  method: string,
  body: unknown,
  writes: { method: string; url: string; body: unknown }[],
): { status: number; body: unknown } | null {
  const write = (status: number, response: unknown) => {
    writes.push({ method, url, body });
    return { status, body: response };
  };
  if (url === '/v1/projects/ARI/roadmap' && method === 'GET') return { status: 200, body: ROADMAP };
  if (url === '/v1/projects/ARI/releases' && method === 'POST')
    return write(200, { id: 'rel-new' });
  if (url === '/v1/projects/ARI/releases/rel-2/items' && method === 'GET')
    return { status: 200, body: RELEASE_ITEMS };
  if (url === '/v1/projects/ARI/releases/rel-2/items' && method === 'POST')
    return write(204, undefined);
  if (/^\/v1\/projects\/ARI\/releases\/[^/]+\/items\/[^/]+$/.test(url) && method === 'DELETE')
    return write(204, undefined);
  if (/^\/v1\/projects\/ARI\/releases\/[^/]+\/publish$/.test(url) && method === 'POST')
    return write(204, undefined);
  if (/^\/v1\/projects\/ARI\/releases\/[^/]+\/notes$/.test(url) && method === 'GET')
    return { status: 200, body: RELEASE_NOTES };
  return null;
}
