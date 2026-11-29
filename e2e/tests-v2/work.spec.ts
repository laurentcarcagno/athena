import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubDashboard,
  stubTicketMeta,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Mon travail (L38, maquette MonTravail) : les sections fixes sous la grille du tableau de bord — feuille de temps
 * hebdomadaire (saisie au clavier en h:mm, soumission via `Worklog_add`/`Worklog_remove`), liens suspects qui me
 * concernent (`suspect() AND assignee = currentUser()`) — l'action « Approuver » de la carte À approuver
 * (`ItemApproval_decide`), et la préférence « accueil » (`home = projects` ouvre `/projets` à l'arrivée sur `/`).
 *
 * En mode `stub`, l'API est simulée dans le navigateur et les écritures consignées ; en mode `live`, la préférence est
 * écrite par l'API réelle puis restaurée.
 */

const HOME = `${BASE}`;

/** Les cinq jours ouvrés de la semaine courante (UTC), comme `weekDaysOf` de l'application. */
function weekDays(): string[] {
  const now = new Date();
  const mondayOffset = (now.getUTCDay() + 6) % 7;
  const monday =
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - mondayOffset * 86_400_000;
  return Array.from({ length: 5 }, (_, i) =>
    new Date(monday + i * 86_400_000).toISOString().slice(0, 10),
  );
}

const dayLong = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', { weekday: 'long' }).format(new Date(`${iso}T12:00:00Z`));

const HITS = {
  total: 2,
  hits: [
    {
      key: 'ARI-TSK-0108',
      project: 'ARI',
      tracker: 'TSK',
      title: 'Gestion des fragments',
      status: 'review',
      statusName: 'En revue',
      statusColor: 'yellow',
      category: 'doing',
      values: {},
      version: 1,
      updatedAt: '2026-11-23T10:00:00.000Z',
    },
    {
      key: 'ARI-REQ-0042',
      project: 'ARI',
      tracker: 'REQ',
      title: 'Revue de l’exigence',
      status: 'open',
      statusName: 'Ouvert',
      statusColor: 'blue',
      category: 'todo',
      values: {},
      version: 2,
      updatedAt: '2026-11-24T10:00:00.000Z',
    },
  ],
};

interface WorkCalls {
  writes: { method: string; url: string; body: unknown }[];
  gets: string[];
}

/**
 * Pose les lectures de Mon travail au-dessus de `stubApi` (la dernière route posée gagne) : mes tickets, le worklog de
 * chacun (une saisie le premier jour pour TSK-0108), les liens suspects (total 2), une approbation en attente, et consigne
 * les écritures (worklog, décision d'approbation).
 */
async function stubWork(page: import('@playwright/test').Page, days: string[]): Promise<WorkCalls> {
  const calls: WorkCalls = { writes: [], gets: [] };
  const json = (route: import('@playwright/test').Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route(/\/v1\/search\?.*$/, (route) => {
    const url = new URL(route.request().url());
    calls.gets.push(`${route.request().method()} ${url.pathname}${url.search}`);
    const q = url.searchParams.get('q') ?? '';
    if (q.includes('suspect()')) return json(route, { total: 2, hits: [] });
    return json(route, HITS);
  });
  await page.route(/\/v1\/projects\/ARI\/artifacts\/ARI-TSK-0108\/worklog$/, (route) => {
    if (route.request().method() === 'GET')
      return json(route, {
        rows: [
          {
            id: 'w1',
            ticket: 'ARI-TSK-0108',
            subject: 'u1',
            person: 'Admin Dev',
            day: days[0],
            minutes: 240,
            comment: '',
          },
          {
            id: 'w2',
            ticket: 'ARI-TSK-0108',
            subject: 'u2',
            person: 'Autre',
            day: days[0],
            minutes: 60,
            comment: '',
          },
        ],
        totalMinutes: 300,
      });
    calls.writes.push({
      method: route.request().method(),
      url: route.request().url(),
      body: route.request().postDataJSON(),
    });
    return json(route, { id: 'w-new', ticket: 'ARI-TSK-0108' }, 201);
  });
  await page.route(/\/v1\/projects\/ARI\/artifacts\/ARI-REQ-0042\/worklog$/, (route) =>
    route.request().method() === 'GET'
      ? json(route, { rows: [], totalMinutes: 0 })
      : (calls.writes.push({
          method: 'POST',
          url: route.request().url(),
          body: route.request().postDataJSON(),
        }),
        json(route, { id: 'w-new-2' }, 201)),
  );
  await page.route(/\/v1\/projects\/ARI\/worklog\/[^/]+$/, (route) => {
    calls.writes.push({ method: 'DELETE', url: route.request().url(), body: null });
    return route.fulfill({ status: 204 });
  });
  await page.route('**/v1/me/approvals', (route) =>
    json(route, {
      items: [{ project: 'ARI', key: 'ARI-BUG-0009', tracker: 'BUG', step: 'Revue QA' }],
    }),
  );
  await page.route(/\/v1\/projects\/ARI\/artifacts\/ARI-BUG-0009\/approval\/decision$/, (route) => {
    calls.writes.push({
      method: route.request().method(),
      url: route.request().url(),
      body: route.request().postDataJSON(),
    });
    return json(route, { state: 'approved' });
  });
  return calls;
}

test.describe('Mon travail : sections fixes et actions (L38), API simulée', () => {
  test.skip(!STUB, 'Mode live : la même chose est essayée contre la vraie pile plus bas.');

  test('feuille de temps (grille, h:mm au clavier, soumission consignée), liens suspects, « Approuver » de la carte À approuver (CSP propre)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubTicketMeta(page);
    await stubDashboard(page);
    const days = weekDays();
    const calls = await stubWork(page, days);
    await page.goto(HOME);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Mon travail' })).toBeVisible();

    // — feuille de temps —
    const sheet = page.locator('.ath-work__section', { hasText: 'Ma feuille de temps' });
    await expect(
      sheet.getByRole('heading', { level: 2, name: 'Ma feuille de temps' }),
    ).toBeVisible();
    // en-tête : semaine + journée de 7 h 48 (ppm-settings)
    await expect(sheet.getByText(/Semaine du .*· journée de 7 h 48/)).toBeVisible();
    const table = sheet.getByRole('table', { name: 'Feuille de temps de la semaine' });
    const rows = table.getByRole('row');
    await expect(rows).toHaveCount(4); // en-tête + 2 tickets + total du jour
    // la saisie de u1 seule : lundi TSK-0108 = 4:00 (pas les 60 min de u2)
    const mondayTsk = table.getByRole('textbox', { name: `${dayLong(days[0])} ARI-TSK-0108` });
    await expect(mondayTsk).toHaveValue('4:00');
    await expect(
      table
        .getByRole('row', { name: /ARI-TSK-0108/ })
        .locator('[role="cell"]')
        .last(),
    ).toHaveText('4:00');

    // saisie au clavier en h:mm : lundi TSK-0108 passe à 6:00 ; flèche droite vers mardi
    await mondayTsk.fill('6:00');
    await mondayTsk.press('ArrowRight');
    const tuesdayTsk = table.getByRole('textbox', { name: `${dayLong(days[1])} ARI-TSK-0108` });
    await expect(tuesdayTsk).toBeFocused();
    // case vide de REQ-0042 lundi : saisie 2:00
    await table.getByRole('textbox', { name: `${dayLong(days[0])} ARI-REQ-0042` }).fill('2:00');

    // soumission : bouton « Soumettre » activé, écritures consignées (POST 6:00 = 360 min, DELETE w1, POST 2:00 = 120 min)
    const submit = sheet.getByRole('button', { name: 'Soumettre' });
    await expect(submit).toBeEnabled();
    await submit.click();
    await expect.poll(() => calls.writes.filter((w) => w.method === 'POST').length).toBe(2);
    const posts = calls.writes.filter((w) => w.method === 'POST');
    expect(posts.map((w) => w.url)).toEqual([
      `${ORIGIN}/v1/projects/ARI/artifacts/ARI-TSK-0108/worklog`,
      `${ORIGIN}/v1/projects/ARI/artifacts/ARI-REQ-0042/worklog`,
    ]);
    expect(posts[0]!.body).toEqual({ day: days[0], minutes: 360, comment: '' });
    expect(posts[1]!.body).toEqual({ day: days[0], minutes: 120, comment: '' });
    expect(calls.writes.filter((w) => w.method === 'DELETE').map((w) => w.url)).toEqual([
      `${ORIGIN}/v1/projects/ARI/worklog/w1`,
    ]);
    await expect(page.getByText(/Feuille de temps soumise/)).toBeVisible();

    // — liens suspects —
    const suspects = page.locator('.ath-work__section', {
      hasText: 'Liens suspects qui me concernent',
    });
    const review = suspects.getByRole('link', { name: 'Voir les liens suspects de mes tickets' });
    await expect(review).toBeVisible();
    await expect(review).toContainText('2 liens suspects sur mes tickets');
    expect(review).toHaveAttribute(
      'href',
      `${BASE}recherche?atql=${encodeURIComponent('suspect() AND assignee = currentUser()')}`,
    );

    // — carte « À approuver » : action « Approuver » (POST consigné) —
    const approvals = page.locator('.ath-dashboard__card', { hasText: 'À approuver' });
    await expect(approvals).toBeVisible();
    const approve = approvals.getByRole('button', { name: 'Approuver ARI-BUG-0009' });
    await approve.click();
    await expect
      .poll(() => calls.writes.some((w) => w.url.endsWith('/approval/decision')))
      .toBe(true);
    const decision = calls.writes.find((w) => w.url.endsWith('/approval/decision'))!;
    expect(decision.method).toBe('POST');
    expect(decision.body).toEqual({ decision: 'approved', comment: '' });
    await expect(page.getByText('ARI-BUG-0009 approuvé.')).toBeVisible();

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('accueil : préférence « projects » — l’arrivée sur /v2/ ouvre /v2/projets (entrée remplacée), le clic rail « Mon travail » reste sur /v2/', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    await stubTicketMeta(page);
    await stubDashboard(page);
    await stubWork(page, weekDays());
    // préférence « accueil » = projects
    await page.route('**/v1/me/preferences', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ home: 'projects' }),
      }),
    );
    await page.goto(HOME);
    await expectStart(page);
    // arrivée depuis l'extérieur sur la racine : /projets, en remplaçant l'entrée de l'historique
    await expect(page).toHaveURL(`${BASE}projets`);
    // un clic sur « Mon travail » dans le rail ouvre toujours `/` (D-04) : pas de re-redirection
    await page
      .getByRole('navigation', { name: 'Navigation principale' })
      .getByRole('link', { name: 'Mon travail', exact: true })
      .click();
    await expect(page).toHaveURL(/\/v2\/?$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Mon travail' })).toBeVisible();
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('accueil : sans préférence « projects », l’arrivée sur /v2/ reste sur Mon travail', async ({
    page,
  }) => {
    await stubApi(page);
    await stubTicketMeta(page);
    await stubDashboard(page);
    await stubWork(page, weekDays());
    await page.goto(HOME);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Mon travail' })).toBeVisible();
    await expect(page).toHaveURL(/\/v2\/?$/);
  });
});

test.describe('Mon travail (L38) : live', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('sections rendues contre la vraie pile, et préférence « accueil » écrite par l’API puis restaurée', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Mon travail' })).toBeVisible();
    // les sections fixes sont rendues (feuille de temps avec la journée lue, liens suspects)
    const sheet = page.locator('.ath-work__section', { hasText: 'Ma feuille de temps' });
    await expect(
      sheet.getByRole('heading', { level: 2, name: 'Ma feuille de temps' }),
    ).toBeVisible();
    await expect(sheet.getByText(/Semaine du .*· journée de/)).toBeVisible();
    // la grille est rendue, ou l'état vide nommé quand aucun ticket ouvert ne m'est assigné (compte de dev)
    await expect(
      sheet
        .getByRole('table', { name: 'Feuille de temps de la semaine' })
        .or(sheet.getByText('Aucun ticket ouvert à imputer cette semaine.')),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Liens suspects qui me concernent' }),
    ).toBeVisible();

    // la préférence « accueil » écrite par l'API fait ouvrir /projets à l'arrivée sur /v2/
    // (nouvelle page : document frais, navigation « navigate » — un rechargement de la même adresse ne redirige pas).
    // L'écriture passe par `page.request` : il faut le jeton CSRF de la session BFF (comme le fait le navigateur).
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const csrfHeaders = { 'X-CSRF-Token': session.csrf };
    await page.request.put('/v1/me/preferences', {
      data: { home: 'projects' },
      headers: csrfHeaders,
    });
    const page2 = await page.context().newPage();
    await page2.goto(BASE);
    await expect(page2).toHaveURL(`${BASE}projets`);
    await page2.close();
    // restaurée : l'arrivée suivante reste sur Mon travail
    await page.request.put('/v1/me/preferences', { data: { home: null }, headers: csrfHeaders });
    const page3 = await page.context().newPage();
    await page3.goto(BASE);
    await expectStart(page3);
    await expect(page3.getByRole('heading', { level: 1, name: 'Mon travail' })).toBeVisible();
    await page3.close();
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
