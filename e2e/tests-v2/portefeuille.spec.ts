import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubPortfolio,
  stubPortfolios,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Portefeuilles et page de portefeuille, phase I (L53, maquette « Portefeuille ») : `/portefeuilles` (liste,
 * `GET /v1/portfolios/summary`) et `/portefeuilles/:clé` (section Santé : tableau de santé `GET …/health` avec
 * santé forcée et note, tendance comparée à l’instantané précédent `GET …/trend`, filtres « tous » / « à risque »
 * en `?sante=risque`, alertes `GET …/alerts` et risques majeurs `GET …/risks`, réservés aux rôles de pilotage).
 *
 * En mode `stub`, l’API est simulée (`stubPortfolios`/`stubPortfolio`, lectures consignées) ; en mode `live`, la
 * page est lue contre la vraie pile (amorçage API : portefeuille créé, projet ARI rattaché avec santé forcée et
 * note) et comparée aux réponses de l’API.
 */

const LIST = `${BASE}portefeuilles`;
const PAGE = `${BASE}portefeuilles/obs`;

test.describe('Portefeuilles et Portefeuille — Santé : API simulée (L53)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('la liste `/portefeuilles` rend les deux portefeuilles simulés avec santé et avancement — CSP propre, zéro appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubPortfolios(page);
    await page.goto(LIST);
    await expectStart(page);

    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/summary');

    // entrée du rail visible (écran livré, module ppm.portfolios actif par défaut en stub)
    const rail = page.getByRole('navigation', { name: 'Navigation principale' });
    await expect(rail.getByRole('link', { name: 'Portefeuilles' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    const table = page.getByRole('table', { name: 'Portefeuilles' });
    await expect(table).toBeVisible();
    await expect(table.getByRole('row')).toHaveCount(3); // en-tête + 2
    const obs = table.getByRole('link', { name: 'Observation' });
    await expect(obs).toBeVisible();
    await expect(obs).toHaveAttribute('href', '/v2/portefeuilles/obs');
    await expect(table.getByRole('row', { name: /obs/ }).getByText('5')).toBeVisible();
    await expect(
      table.getByRole('row', { name: /spatial/ }).getByRole('link', { name: 'Spatial' }),
    ).toBeVisible();
    // répartition santé : pastilles nommées avec compte
    await expect(table.getByRole('row', { name: /obs/ }).getByText('À surveiller')).toBeVisible();
    await expect(table.getByRole('row', { name: /obs/ }).getByText('En difficulté')).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('la page `/portefeuilles/obs` rend santé forcée avec note, tendance, filtres, alertes et risques majeurs — lectures consignées', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubPortfolio(page);
    await page.goto(PAGE);
    await expectStart(page);

    // h1 = nom du portefeuille, fil d’Ariane Portefeuilles > obs
    await expect(page.getByRole('heading', { level: 1, name: /Observation/ })).toBeVisible();
    const crumbs = page.getByRole('navigation', { name: 'Fil d’Ariane' });
    await expect(crumbs.getByRole('link', { name: 'Portefeuilles' })).toBeVisible();

    // les lectures de la section Santé, consignées
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs');
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/health');
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/trend');
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/alerts');
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/risks');

    // navigation des 16 sections, Santé courante
    const nav = page.getByRole('navigation', { name: 'Sections du portefeuille' });
    await expect(nav.getByRole('link', { name: 'Santé' })).toHaveAttribute('aria-current', 'page');
    await expect(nav.getByRole('link')).toHaveCount(16);

    // sous-titre : 5 projets, comparé à l’instantané de la revue
    await expect(page.getByText(/5 projets · comparé à l’instantané de la revue du/)).toBeVisible();

    // tableau de santé : cinq lignes, santé forcée avec note, tendance, prochaine revue, risques majeurs
    const grid = page.getByRole('grid', { name: /Projets du portefeuille Observation/ });
    await expect(grid.getByRole('row')).toHaveCount(6);
    const sat1 = grid.getByRole('row', { name: /SAT1/ });
    await expect(sat1.getByText('À surveiller', { exact: true })).toBeVisible();
    await expect(sat1.getByText(/forcée · calculée : Nominal/)).toBeVisible();
    await expect(
      sat1.getByText('Forcée « à surveiller » par le PMO après la revue CDR'),
    ).toBeVisible();
    await expect(sat1.getByText('était Nominal')).toBeVisible();
    await expect(sat1.getByText(/CDR ·/)).toBeVisible();
    await expect(sat1.getByText('1 majeur')).toBeVisible();
    const cry1 = grid.getByRole('row', { name: /CRY1/ });
    await expect(cry1.getByText('En difficulté', { exact: true })).toBeVisible();
    await expect(cry1.getByText('était À surveiller', { exact: true })).toBeVisible();
    const sol1 = grid.getByRole('row', { name: /SOL1/ });
    await expect(sol1.getByText('= stable', { exact: true })).toBeVisible();
    await expect(sol1.getByText('aucun', { exact: true })).toBeVisible();
    const bsp1 = grid.getByRole('row', { name: /BSP1/ });
    await expect(bsp1.getByText('était À surveiller', { exact: true })).toBeVisible();

    // filtres dans l’adresse : « À risque » pose ?sante=risque et ne garde que SAT1 et CRY1
    const group = page.getByRole('group', { name: 'Filtrer les projets' });
    await page.getByRole('button', { name: 'À risque' }).click();
    await expect(page).toHaveURL(/\?sante=risque$/);
    await expect(page.getByRole('button', { name: 'À risque' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(grid.getByRole('row')).toHaveCount(3);
    await expect(page.getByText(/2 à risque sur 5/)).toBeVisible();
    await expect(grid.getByRole('row', { name: /SOL1/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Tous les projets' }).click();
    await expect(grid.getByRole('row')).toHaveCount(6);

    // panneau Alertes : les trois alertes nommées
    const alerts = page.getByRole('region', { name: 'Alertes' });
    await expect(alerts.getByText(/CRY1 : revue prévue le .* en retard de 24 j/)).toBeVisible();
    await expect(alerts.getByText(/SAT1 : réel au-delà du budget de/)).toBeVisible();
    await expect(alerts.getByText(/Équipe bord à 118 %/)).toBeVisible();

    // panneau Risques majeurs : les majeurs (20, 16, 12) en liens vers les fiches, le modéré (9) exclu
    const risks = page.getByRole('region', { name: 'Risques majeurs' });
    const link = risks.getByRole('link', { name: 'CRY1-RSK-0004' });
    await expect(link).toHaveAttribute('href', '/v2/p/CRY1/a/CRY1-RSK-0004');
    await expect(risks.getByText(/criticité 20 \(4 × 5\)/)).toBeVisible();
    await expect(risks.getByText('critique', { exact: true })).toBeVisible();
    await expect(risks.getByText('élevé', { exact: true })).toHaveCount(2);
    await expect(
      risks.getByRole('link', { name: /Registre des risques du portefeuille/ }),
    ).toBeVisible();
    await expect(risks.getByText('SAT1-RSK-0009')).toHaveCount(0);

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('une valeur `?sante=` illisible retombe sur « tous les projets »', async ({ page }) => {
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    await page.goto(`${PAGE}?sante=bogus`);
    await expectStart(page);
    const grid = page.getByRole('grid', { name: /Projets du portefeuille/ });
    await expect(grid.getByRole('row')).toHaveCount(6);
    await expect(page.getByRole('button', { name: 'Tous les projets' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(unexpected).toEqual([]);
  });

  test('un rôle finance seul ne lit ni alertes ni risques : panneaux « réservés », zéro appel à ces lectures', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    const sim = await stubPortfolio(page);
    // la session simulée devient un compte finance seul (la dernière route posée gagne)
    await page.route('**/auth/session', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          authenticated: true,
          csrf: 'csrf-simule',
          user: {
            id: 'u8',
            username: 'finance.dev',
            name: 'Finance Dev',
            email: null,
            roles: ['athena-finance'],
            groups: [],
          },
        }),
      }),
    );
    await page.goto(PAGE);
    await expectStart(page);
    // le tableau de santé est lu (la finance lit la santé), les panneaux réservés sont dits
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/health');
    await expect(page.getByText(/Réservé aux rôles de pilotage/)).toHaveCount(2);
    expect(sim.gets).not.toContain('GET /v1/portfolios/obs/alerts');
    expect(sim.gets).not.toContain('GET /v1/portfolios/obs/risks');
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('une section connue pas encore livrée affiche la note, une adresse inconnue est une page introuvable', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    // la roadmap est livrée en L54, risques/actions/alertes/décisions en L56 (gouvernance.spec.ts),
    // dépendances/objectifs/scoring/scénarios/valeur acquise en L57 (prioritization.spec.ts) :
    // on prend une section encore hors lot
    await page.goto(`${BASE}portefeuilles/obs/demandes`);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 2, name: 'Demandes' })).toBeVisible();
    await expect(page.getByText(/arrive dans un prochain lot/)).toBeVisible();
    await page.goto(`${BASE}portefeuilles/obs/zzz`);
    await expect(page.getByRole('heading', { level: 1, name: 'Page introuvable' })).toBeVisible();
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });
});

test.describe('Portefeuilles et Portefeuille — Santé : API réelle (L53)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  const KEY = 'l53-e2e';

  // Nettoyage de l’amorçage quoi qu’il arrive : le portefeuille est supprimé (ses instantanés avec).
  test.afterEach(async ({ page }) => {
    if (STUB) return;
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    await page.request.delete(`/v1/portfolios/${KEY}`, { headers }).catch(() => undefined);
  });

  test('la page est lue contre la vraie pile et comparée aux réponses de l’API', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as {
      csrf: string;
    };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };

    // Amorçage par l’API (admin.dev) : portefeuille créé, projet ARI rattaché avec santé forcée et note.
    const created = await page.request.post('/v1/portfolios', {
      data: { key: KEY, name: 'L53 e2e' },
      headers,
    });
    expect([200, 201, 409], `POST /v1/portfolios : ${created.status()}`).toContain(
      created.status(),
    );
    const set = await page.request.put(`/v1/portfolios/${KEY}/projects/ARI`, {
      data: { health: 'attention', note: 'amorçage L53 : santé forcée avec note' },
      headers,
    });
    expect(set.ok(), `PUT …/projects/ARI : ${set.status()} ${await set.text()}`).toBeTruthy();

    // les références de l’API réelle
    const summary = (await (
      await page.request.get(`/v1/portfolios/${KEY}`, { headers })
    ).json()) as {
      portfolio: { key: string; name: string };
      projects: { key: string; health: string; overridden: boolean; note: string }[];
    };
    const health = (await (
      await page.request.get(`/v1/portfolios/${KEY}/health`, { headers })
    ).json()) as {
      rows: {
        key: string;
        health: string;
        computedHealth: string;
        overridden: boolean;
        note: string;
        phase: string | null;
        nextReview: string | null;
      }[];
      totals: { projects: number };
      hiddenByState: number;
    };
    const alerts = (await (
      await page.request.get(`/v1/portfolios/${KEY}/alerts`, { headers })
    ).json()) as {
      alerts: { kind: string; project: string | null; team: string | null; value: number }[];
    };
    const risks = (await (
      await page.request.get(`/v1/portfolios/${KEY}/risks`, { headers })
    ).json()) as {
      top: {
        key: string;
        project: string;
        probability: number;
        impact: number;
        criticality: number;
      }[];
      total: number;
    };
    const list = (await (await page.request.get('/v1/portfolios/summary', { headers })).json()) as {
      portfolio: { key: string; name: string };
      totals: { projects: number; byHealth: Record<string, number> };
    }[];

    // la liste contient le portefeuille amorcé, menant à sa page
    await page.goto(LIST);
    await expectStart(page);
    const table = page.getByRole('table', { name: 'Portefeuilles' });
    const row = table.getByRole('row', { name: new RegExp(KEY) });
    await expect(row.getByRole('link', { name: 'L53 e2e' })).toHaveAttribute(
      'href',
      `/v2/portefeuilles/${KEY}`,
    );
    const mine = list.find((s) => s.portfolio.key === KEY);
    expect(mine?.totals.projects).toBe(health.totals.projects);

    // la page : h1, tableau comparé à l’API
    await page.goto(`${BASE}portefeuilles/${KEY}`);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: /L53 e2e/ })).toBeVisible();
    await expect(page.getByText(new RegExp(`${health.totals.projects} projet`))).toBeVisible();
    const grid = page.getByRole('grid', { name: /Projets du portefeuille L53 e2e/ });
    await expect(grid.getByRole('row')).toHaveCount(health.rows.length + 1);
    for (const r of health.rows) {
      const line = grid.getByRole('row', { name: new RegExp(r.key) });
      await expect(line).toBeVisible();
      if (r.overridden) {
        await expect(line.locator('.ath-portfolio__forced')).toBeVisible();
        await expect(line.getByText('amorçage L53 : santé forcée avec note')).toBeVisible();
      }
    }

    // alertes : chaque alerte de l’API est rendue (panneau nommé)
    const alertsPanel = page.getByRole('region', { name: 'Alertes' });
    if (alerts.alerts.length === 0)
      await expect(alertsPanel.getByText('Aucune alerte pour le moment.')).toBeVisible();
    for (const a of alerts.alerts)
      await expect(
        alertsPanel.getByText(
          new RegExp(`${a.project ?? a.team ?? ''}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
        ),
      ).toBeVisible();

    // risques majeurs : le top de l’API à partir de la criticité 10 est rendu en liens
    const risksPanel = page.getByRole('region', { name: 'Risques majeurs' });
    const majors = risks.top.filter((r) => r.criticality >= 10);
    if (majors.length === 0)
      await expect(risksPanel.getByText(/Aucun risque majeur/)).toBeVisible();
    for (const m of majors)
      await expect(risksPanel.getByRole('link', { name: m.key })).toHaveAttribute(
        'href',
        `/v2/p/${m.project}/a/${m.key}`,
      );

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('un compte finance seul voit le tableau de santé mais pas les alertes ni les risques (réservé)', async ({
    page,
    request,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    // amorçage par jeton (admin.dev, direct grant) : un portefeuille avec le projet ARI en santé forcée
    const tokenResponse = await request.post(
      'http://localhost:8080/realms/athena/protocol/openid-connect/token',
      {
        form: {
          grant_type: 'password',
          client_id: 'athena-dev-cli',
          username: 'admin.dev',
          password: 'dev-only-admin',
        },
      },
    );
    const token = ((await tokenResponse.json()) as { access_token: string }).access_token;
    const bearer = { Authorization: `Bearer ${token}` };
    const KEY2 = 'l53-fin';
    await request.post('http://127.0.0.1:3001/v1/portfolios', {
      headers: bearer,
      data: { key: KEY2, name: 'L53 finance' },
    });
    const set = await request.put(`http://127.0.0.1:3001/v1/portfolios/${KEY2}/projects/ARI`, {
      headers: bearer,
      data: { health: 'attention', note: 'amorçage L53 finance' },
    });
    expect(set.ok(), `PUT …/projects/ARI : ${set.status()}`).toBeTruthy();

    await login(page, BASE, 'finance.dev', 'dev-only-finance');
    await page.goto(`${BASE}portefeuilles/${KEY2}`);
    await expectStart(page);
    // le tableau de santé est lu et rendu, la santé forcée et sa note aussi
    const grid = page.getByRole('grid', { name: /Projets du portefeuille L53 finance/ });
    await expect(grid.getByRole('row', { name: /ARI/ })).toBeVisible();
    await expect(
      grid.getByRole('row', { name: /ARI/ }).locator('.ath-portfolio__forced'),
    ).toBeVisible();
    await expect(grid.getByText('amorçage L53 finance')).toBeVisible();
    // panneaux réservés, dits en toutes lettres ; l’API aurait répondu 403 de toute façon
    await expect(page.getByText(/Réservé aux rôles de pilotage/)).toHaveCount(2);

    // nettoyage
    await request.delete(`http://127.0.0.1:3001/v1/portfolios/${KEY2}`, { headers: bearer });
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    // B-04 : un compte finance seul se voit refuser les lectures de base de la coque (403 tolérés par la coque)
    const refusCoque = ['/v1/appearance', '/v1/me/preferences', '/v1/me/events'];
    expect(
      errors.filter((e) => !refusCoque.some((p) => e.includes(`403 (Forbidden) (${ORIGIN}${p})`))),
      `erreurs : ${errors.join(' | ')}`,
    ).toEqual([]);
  });
});
