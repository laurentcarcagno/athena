import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubGouvernance,
  stubPortfolio,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Portefeuille, sections Risques, Actions, Alertes et Décisions (L56, maquette « Portefeuille » de `design/`) :
 * `/portefeuilles/:clé/risques` (matrice 5 × 5 consolidée + registre des dix plus critiques, `GET …/risks`),
 * `/portefeuilles/:clé/actions` (suivi par projet + retards, `GET …/actions`), `/portefeuilles/:clé/alertes`
 * (centre d'alertes, `GET …/alerts`) et `/portefeuilles/:clé/decisions` (journal `GET …/decisions[?project=&kind=]`,
 * filtres `?projet=`/`?sorte=` dans l'adresse, « Enregistrer une décision » `POST …/decisions` admin/pmo,
 * « Appliquer l'avenant » `POST …/decisions/:id/apply` admin/pmo/finance). Lectures réservées aux rôles de pilotage
 * (admin, pm, pmo, director).
 *
 * En mode `stub`, l'API est simulée (`stubPortfolio` + `stubGouvernance`, lectures et écritures consignées) ; en
 * mode `live`, les sections sont lues contre la vraie pile (amorçage API : portefeuille créé, projet ARI rattaché,
 * une décision créée puis appliquée par l'interface) et comparées aux réponses de l'API.
 */

const PAGE = `${BASE}portefeuilles/obs`;

test.describe('Portefeuille — Risques, Actions, Alertes, Décisions : API simulée (L56)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('la section Risques rend la matrice 5 × 5 consolidée et le registre — lecture consignée, CSP propre, zéro appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubPortfolio(page);
    await page.goto(`${PAGE}/risques`);
    await expectStart(page);

    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/risks');
    const nav = page.getByRole('navigation', { name: 'Sections du portefeuille' });
    await expect(nav.getByRole('link', { name: 'Risques' })).toHaveAttribute('aria-current', 'page');

    // sous-titre : 4 risques ouverts notés, 3 majeurs (criticité 10 ou plus)
    await expect(page.getByText(/4 risques ouverts notés · 3 majeurs/)).toBeVisible();
    // la matrice : grille role="table", 25 cases, score écrit, aria-label nommé par case
    const matrix = page.getByRole('table', { name: 'Matrice des risques, probabilité fois impact' });
    await expect(matrix).toBeVisible();
    await expect(matrix.getByRole('cell')).toHaveCount(25);
    await expect(matrix.getByLabel(/Probabilité 4, impact 5, score 20/)).toBeVisible();
    // le registre des dix plus critiques : 4 lignes, clé en lien vers la fiche du risque
    const grid = page.getByRole('grid', { name: /Dix risques les plus critiques/ });
    await expect(grid.getByRole('row')).toHaveCount(5);
    await expect(grid.getByRole('link', { name: 'CRY1-RSK-0004' })).toHaveAttribute(
      'href',
      '/v2/p/CRY1/a/CRY1-RSK-0004',
    );
    await expect(grid.getByText(/criticité 20 \(4 × 5\)/)).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('la section Actions rend le suivi par projet et les retards — lecture consignée', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubGouvernance(page);
    await page.goto(`${PAGE}/actions`);
    await expectStart(page);

    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/actions');
    const nav = page.getByRole('navigation', { name: 'Sections du portefeuille' });
    await expect(nav.getByRole('link', { name: 'Actions' })).toHaveAttribute('aria-current', 'page');

    await expect(page.getByText(/9 ouvertes · 3 en retard · 24 closes/)).toBeVisible();
    const summary = page.getByRole('grid', { name: /Actions du portefeuille Observation, par projet/ });
    await expect(summary.getByRole('row')).toHaveCount(4); // en-tête + 3 projets
    const overdue = page.getByRole('grid', { name: /Actions en retard du portefeuille Observation/ });
    await expect(overdue.getByRole('row')).toHaveCount(4); // en-tête + 3 retards
    await expect(overdue.getByRole('link', { name: 'CRY1-ACT-0007' })).toHaveAttribute(
      'href',
      '/v2/p/CRY1/a/CRY1-ACT-0007',
    );
    await expect(overdue.getByText('Léa')).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('la section Alertes rend le centre d’alertes calculé — lecture consignée', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubPortfolio(page);
    await page.goto(`${PAGE}/alertes`);
    await expectStart(page);

    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/alerts');
    const nav = page.getByRole('navigation', { name: 'Sections du portefeuille' });
    await expect(nav.getByRole('link', { name: 'Alertes' })).toHaveAttribute('aria-current', 'page');

    await expect(page.getByText('3 alertes actives')).toBeVisible();
    const panel = page.getByRole('region', { name: 'Centre d’alertes' });
    await expect(panel.getByText(/CRY1 : revue prévue le .* en retard de 24 j/)).toBeVisible();
    await expect(panel.getByText(/SAT1 : réel au-delà du budget de/)).toBeVisible();
    await expect(panel.getByText(/Équipe bord à 118 %/)).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('la section Décisions rend le journal, filtre dans l’adresse, enregistre et applique — lectures et écritures consignées', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubGouvernance(page);
    await page.goto(`${PAGE}/decisions`);
    await expectStart(page);

    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/decisions');
    const nav = page.getByRole('navigation', { name: 'Sections du portefeuille' });
    await expect(nav.getByRole('link', { name: 'Décisions' })).toHaveAttribute('aria-current', 'page');

    await expect(page.getByText('2 décisions')).toBeVisible();
    const grid = page.getByRole('grid', { name: /Décisions du portefeuille Observation/ });
    await expect(grid.getByRole('row')).toHaveCount(3); // en-tête + 2
    await expect(grid.getByText('Changement chiffré')).toBeVisible();
    await expect(grid.getByText('Suspendre')).toBeVisible();
    await expect(grid.getByText('Avenant pour recaler le fournisseur crypto')).toBeVisible();
    await expect(grid.getByText(/proposée : en pause/)).toBeVisible();

    // filtre `?sorte=suspend` dans l'adresse → relecture avec kind=suspend, une seule ligne
    await page.getByRole('button', { name: 'Sorte', exact: false }).click();
    await page.getByRole('option', { name: 'Suspendre' }).click();
    await expect(page).toHaveURL(/\?sorte=suspend$/);
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/decisions?kind=suspend');
    await expect(grid.getByRole('row')).toHaveCount(2);
    await page.getByRole('button', { name: 'Sorte', exact: false }).click();
    await page.getByRole('option', { name: 'Toutes les sortes' }).click();
    await expect(grid.getByRole('row')).toHaveCount(3);

    // « Enregistrer une décision » (admin en stub) : changement chiffré avec catégorie, POST consigné
    await page.getByRole('button', { name: 'Enregistrer une décision' }).click();
    const dialog = page.getByRole('dialog', { name: 'Enregistrer une décision' });
    await dialog.getByRole('button', { name: 'Sorte', exact: false }).click();
    await page.getByRole('option', { name: 'Changement chiffré' }).click();
    await dialog.getByLabel('Motif (obligatoire)').fill('Avenant saisi en e2e');
    await dialog.getByLabel(/Écart de coût/).fill('12000');
    await dialog.getByLabel('Catégorie budgétaire').fill('opex');
    await dialog.getByRole('button', { name: 'Enregistrer la décision' }).click();
    await expect.poll(() => sim.writes).toContain('POST /v1/portfolios/obs/decisions');
    await expect(page.getByText('Décision enregistrée.')).toBeVisible();

    // « Appliquer l’avenant » sur le changement chiffré simulé : modale de confirmation, POST consigné
    await expect(grid.getByRole('row')).toHaveCount(3);
    await grid.getByRole('button', { name: 'Appliquer l’avenant' }).click();
    const apply = page.getByRole('dialog', { name: 'Appliquer l’avenant de budget' });
    await apply.getByRole('button', { name: 'Appliquer l’avenant' }).click();
    await expect
      .poll(() => sim.writes)
      .toContain('POST /v1/portfolios/obs/decisions/cccccccc-cccc-4ccc-8ccc-cccccccccccc/apply');
    await expect(page.getByText('Avenant appliqué au budget.')).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('un rôle finance seul ne lit aucune des quatre sections : notes « réservées », zéro appel à ces lectures', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubGouvernance(page);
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
    for (const section of ['risques', 'actions', 'alertes', 'decisions']) {
      await page.goto(`${PAGE}/${section}`);
      await expectStart(page);
      await expect(page.getByText(/Réservé aux rôles de pilotage/)).toBeVisible();
    }
    expect(sim.gets).not.toContain('GET /v1/portfolios/obs/risks');
    expect(sim.gets).not.toContain('GET /v1/portfolios/obs/actions');
    expect(sim.gets).not.toContain('GET /v1/portfolios/obs/alerts');
    expect(sim.gets.some((g) => g.startsWith('GET /v1/portfolios/obs/decisions'))).toBe(false);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });
});

test.describe('Portefeuille — Risques, Actions, Alertes, Décisions : API réelle (L56)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  const KEY = 'l56-e2e';

  // Nettoyage de l’amorçage quoi qu’il arrive : le portefeuille est supprimé (ses décisions avec).
  test.afterEach(async ({ page }) => {
    if (STUB) return;
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    await page.request.delete(`/v1/portfolios/${KEY}`, { headers }).catch(() => undefined);
  });

  test('les quatre sections sont lues contre la vraie pile et comparées aux réponses de l’API ; une décision est créée puis appliquée par l’interface', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };

    // Amorçage par l’API (admin.dev) : portefeuille créé, projet ARI rattaché.
    await page.request.delete(`/v1/portfolios/${KEY}`, { headers }).catch(() => undefined);
    const created = await page.request.post('/v1/portfolios', {
      data: { key: KEY, name: 'L56 e2e' },
      headers,
    });
    expect([200, 201, 409], `POST /v1/portfolios : ${created.status()}`).toContain(created.status());
    const set = await page.request.put(`/v1/portfolios/${KEY}/projects/ARI`, {
      data: {},
      headers,
    });
    expect(set.ok(), `PUT …/projects/ARI : ${set.status()} ${await set.text()}`).toBeTruthy();
    // Pour l'application de l'avenant : module ppm.finance allumé et une catégorie de dépense existante
    // (budget_line a une clé étrangère vers expense_category), comme charge.spec.ts.
    const feat = await page.request.put('/v1/admin/features/ppm.finance', {
      data: { enabled: true },
      headers,
    });
    expect(feat.ok(), `PUT feature ppm.finance : ${feat.status()}`).toBeTruthy();
    const cat = await page.request.put('/v1/finance/categories', {
      data: { key: 'dev', name: 'Développement', kind: 'internal' },
      headers,
    });
    expect(cat.ok(), `PUT catégorie : ${cat.status()}`).toBeTruthy();

    // les références de l’API réelle
    const risks = (await (
      await page.request.get(`/v1/portfolios/${KEY}/risks`, { headers })
    ).json()) as { cells: unknown[]; top: { key: string; project: string; criticality: number }[]; total: number };
    const actions = (await (
      await page.request.get(`/v1/portfolios/${KEY}/actions`, { headers })
    ).json()) as { projects: { project: string }[]; overdue: { key: string; project: string }[] };
    const alerts = (await (
      await page.request.get(`/v1/portfolios/${KEY}/alerts`, { headers })
    ).json()) as { alerts: { kind: string; project: string | null; team: string | null }[] };
    const decisions = (await (
      await page.request.get(`/v1/portfolios/${KEY}/decisions`, { headers })
    ).json()) as { id: string; project: string; kind: string; appliedAt: string | null }[];

    // section Risques : la matrice et le registre rendent les compteurs de l’API
    await page.goto(`${BASE}portefeuilles/${KEY}/risques`);
    await expectStart(page);
    const matrix = page.getByRole('table', { name: 'Matrice des risques, probabilité fois impact' });
    if (risks.total === 0) {
      await expect(page.getByText('Aucun risque ouvert noté pour le moment.')).toBeVisible();
    } else {
      await expect(matrix).toBeVisible();
      await expect(matrix.getByRole('cell')).toHaveCount(25);
      const grid = page.getByRole('grid', { name: /Dix risques les plus critiques/ });
      await expect(grid.getByRole('row')).toHaveCount(risks.top.length + 1);
      for (const r of risks.top)
        await expect(grid.getByRole('link', { name: r.key })).toHaveAttribute(
          'href',
          `/v2/p/${r.project}/a/${r.key}`,
        );
    }

    // section Actions : les deux tableaux rendent les lignes de l’API (ou leurs états vides)
    await page.goto(`${BASE}portefeuilles/${KEY}/actions`);
    await expectStart(page);
    const summary = page.getByRole('grid', { name: new RegExp(`Actions du portefeuille L56 e2e, par projet`) });
    await expect(summary.getByRole('row')).toHaveCount(actions.projects.length + 1);
    const overdue = page.getByRole('grid', { name: /Actions en retard du portefeuille L56 e2e/ });
    await expect(overdue.getByRole('row')).toHaveCount(actions.overdue.length + 1);
    for (const o of actions.overdue)
      await expect(overdue.getByRole('link', { name: o.key })).toHaveAttribute(
        'href',
        `/v2/p/${o.project}/a/${o.key}`,
      );

    // section Alertes : chaque alerte de l’API est rendue (ou l’état vide)
    await page.goto(`${BASE}portefeuilles/${KEY}/alertes`);
    await expectStart(page);
    if (alerts.alerts.length === 0)
      await expect(page.getByText(/Aucune alerte pour le moment/)).toBeVisible();
    else {
      await expect(page.getByText(new RegExp(`${alerts.alerts.length} alertes? actives?`))).toBeVisible();
      const panel = page.getByRole('region', { name: 'Centre d’alertes' });
      for (const a of alerts.alerts)
        await expect(
          panel.getByText(
            new RegExp(`${(a.project ?? a.team ?? '')}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
          ),
        ).toBeVisible();
    }

    // section Décisions : le journal rend les décisions de l’API, puis une décision est créée et appliquée par l’interface
    await page.goto(`${BASE}portefeuilles/${KEY}/decisions`);
    await expectStart(page);
    const grid = page.getByRole('grid', { name: /Décisions du portefeuille L56 e2e/ });
    await expect(grid.getByRole('row')).toHaveCount(decisions.length + 1);
    await page.getByRole('button', { name: 'Enregistrer une décision' }).click();
    const dialog = page.getByRole('dialog', { name: 'Enregistrer une décision' });
    await dialog.getByRole('button', { name: 'Sorte', exact: false }).click();
    await page.getByRole('option', { name: 'Changement chiffré' }).click();
    await dialog.getByLabel('Motif (obligatoire)').fill('Avenant e2e L56');
    await dialog.getByLabel(/Écart de coût/).fill('5000');
    await dialog.getByLabel('Catégorie budgétaire').fill('dev');
    await dialog.getByRole('button', { name: 'Enregistrer la décision' }).click();
    await expect(page.getByText('Décision enregistrée.')).toBeVisible();
    const after = (await (
      await page.request.get(`/v1/portfolios/${KEY}/decisions`, { headers })
    ).json()) as { id: string; kind: string; appliedAt: string | null }[];
    const mine = after.find((d) => d.kind === 'change' && d.appliedAt === null);
    expect(mine, 'décision créée par l’interface').toBeTruthy();
    await expect(grid.getByRole('row')).toHaveCount(after.length + 1);
    // application de l’avenant par l’interface, puis vérifiée à l’API
    await grid.getByRole('button', { name: 'Appliquer l’avenant' }).first().click();
    const apply = page.getByRole('dialog', { name: 'Appliquer l’avenant de budget' });
    await apply.getByRole('button', { name: 'Appliquer l’avenant' }).click();
    await expect(page.getByText('Avenant appliqué au budget.')).toBeVisible();
    await expect
      .poll(async () => {
        const list = (await (
          await page.request.get(`/v1/portfolios/${KEY}/decisions`, { headers })
        ).json()) as { id: string; appliedAt: string | null }[];
        return list.find((d) => d.id === mine!.id)?.appliedAt ?? null;
      })
      .not.toBeNull();

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
