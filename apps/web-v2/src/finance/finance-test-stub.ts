/**
 * Réponses simulées de l'écran Finances (`/finances`, lots L60 et L61), pour les tests qui le montent :
 * catégories (`GET /v1/finance/categories`), taux (`GET /v1/finance/rates`), projets (`GET /v1/projects`),
 * comptes (`GET /v1/users`), finances d'un projet (`GET /v1/finance/projects/:p`), coût du temps passé
 * (`GET /v1/finance/projects/:p/time-cost`) et le compte rendu d'un import de réels
 * (`POST /v1/finance/actuals/import`). À appeler dans le `fetch` simulé avant le repli 404.
 */

/** `GET /v1/finance/categories` simulé : trois catégories. */
export const CATEGORIES_RESPONSE = [
  { key: 'dev', name: 'Développement', kind: 'internal' },
  { key: 'licences', name: 'Licences', kind: 'license' },
  { key: 'hebergement', name: 'Hébergement', kind: 'service' },
];

/** `GET /v1/finance/rates` simulé : un taux par personne et un par profil. */
export const RATES_RESPONSE = [
  { subject: 'u2', roleLabel: null, hourlyRate: 75, validFrom: '2026-01-01' },
  { subject: null, roleLabel: 'Développeur', hourlyRate: 60, validFrom: '2025-06-01' },
];

/** `GET /v1/projects` simulé. */
export const FINANCE_PROJECTS_RESPONSE = [
  { key: 'ARI', name: 'Ariane' },
  { key: 'NOVA', name: 'Nova' },
];

/** `GET /v1/users` simulé. */
export const FINANCE_USERS_RESPONSE = [
  { subject: 'u1', username: 'admin.dev', displayName: 'Admin Dev' },
  { subject: 'u2', username: 'user.dev', displayName: 'User Dev' },
];

/** `GET /v1/finance/projects/:p` simulé : deux catégories, un engagement, une alerte de dépassement. */
export const FINANCE_PROJECT_RESPONSE = {
  project: 'ARI',
  lines: [
    {
      category: 'dev',
      budget: 100000,
      committed: 60000,
      actual: 45000,
      forecast: 30000,
      eac: 75000,
      variance: 25000,
    },
    {
      category: 'licences',
      budget: 10000,
      committed: 8000,
      actual: 12000,
      forecast: 0,
      eac: 12000,
      variance: -2000,
    },
  ],
  totals: {
    budget: 110000,
    committed: 68000,
    actual: 57000,
    forecast: 30000,
    eac: 87000,
    variance: 23000,
  },
  alerts: [{ kind: 'exceeded', category: 'licences', excess: 2000 }],
  curve: [
    { period: '2026-10', actualCumulative: 45000, forecastCumulative: 75000 },
    { period: '2026-11', actualCumulative: 57000, forecastCumulative: 87000 },
  ],
};

/** `GET /v1/finance/projects/:p/time-cost` simulé : coût valorisé, minutes saisies, minutes non valorisées. */
export const TIME_COST_RESPONSE = { cost: 6375, minutes: 5100, unpricedMinutes: 480 };

/** `POST /v1/finance/actuals/import` simulé : une ligne retenue, une refusée (catégorie inconnue). */
export const IMPORT_REPORT_RESPONSE = {
  batchId: 'batch-1',
  fileName: 'reels.csv',
  rows: 2,
  imported: 1,
  rejected: [{ line: 3, reason: 'catégorie inconnue : inconnu' }],
  alreadyImported: false,
};

/**
 * Répond aux lectures et écritures de l'écran Finances ; `opts.fail` force une 500 sur l'endpoint nommé,
 * `moduleOff` fait répondre 404 (module `ppm.finance` inactif) et `forbidden` une 403. Les écritures
 * répondent 200/201 (l'import répond le compte rendu `IMPORT_REPORT_RESPONSE`).
 */
export function financeResponse(
  method: string,
  url: string,
  opts: {
    fail?: 'categories' | 'rates' | 'project' | 'projects' | 'timeCost';
    moduleOff?: boolean;
    forbidden?: boolean;
  } = {},
): Response | null {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const path = url.split('?')[0] ?? url;
  if (method === 'GET' && path === '/v1/finance/categories') {
    if (opts.fail === 'categories') return json(500, {});
    if (opts.moduleOff) return json(404, { error: 'not_found', message: 'Module inactif.' });
    if (opts.forbidden) return json(403, { error: 'forbidden', message: 'Réservé à la finance.' });
    return json(200, CATEGORIES_RESPONSE);
  }
  if (method === 'GET' && path === '/v1/finance/rates') {
    if (opts.fail === 'rates') return json(500, {});
    if (opts.moduleOff) return json(404, { error: 'not_found', message: 'Module inactif.' });
    if (opts.forbidden) return json(403, { error: 'forbidden', message: 'Réservé à la finance.' });
    return json(200, RATES_RESPONSE);
  }
  if (method === 'POST' && path === '/v1/finance/rates') return json(201, {});
  if (method === 'PUT' && path === '/v1/finance/categories') return json(200, CATEGORIES_RESPONSE);
  if (method === 'POST' && path === '/v1/finance/budget') return json(201, {});
  if (method === 'POST' && path === '/v1/finance/commitments') return json(201, {});
  if (method === 'POST' && path === '/v1/finance/actuals') return json(201, {});
  if (method === 'PUT' && path === '/v1/finance/forecasts') return json(200, {});
  if (method === 'POST' && path === '/v1/finance/actuals/import')
    return json(200, IMPORT_REPORT_RESPONSE);
  if (method === 'GET' && path === '/v1/projects') {
    if (opts.fail === 'projects') return json(500, {});
    if (opts.forbidden) return json(403, { error: 'forbidden', message: 'Lecture interdite.' });
    return json(200, FINANCE_PROJECTS_RESPONSE);
  }
  if (method === 'GET' && /^\/v1\/finance\/projects\/[^/]+$/.test(path)) {
    if (opts.fail === 'project') return json(500, {});
    if (opts.moduleOff) return json(404, { error: 'not_found', message: 'Module inactif.' });
    if (opts.forbidden) return json(403, { error: 'forbidden', message: 'Réservé à la finance.' });
    return json(200, FINANCE_PROJECT_RESPONSE);
  }
  if (method === 'GET' && /^\/v1\/finance\/projects\/[^/]+\/time-cost$/.test(path)) {
    if (opts.fail === 'timeCost') return json(500, {});
    if (opts.moduleOff) return json(404, { error: 'not_found', message: 'Module inactif.' });
    if (opts.forbidden) return json(403, { error: 'forbidden', message: 'Réservé à la finance.' });
    return json(200, TIME_COST_RESPONSE);
  }
  return null;
}
