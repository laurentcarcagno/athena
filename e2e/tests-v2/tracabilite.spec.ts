import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubTracabilite,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Rapport Traçabilité (L48, motif M-Analyse) : `/p/:p/rapports/tracabilite` — score de couverture et règles de
 * l'organisation et du projet avec leur taux (`GET …/coverage`), matrice entre deux trackers dont une cellule vide
 * crée un lien (`GET …/matrix` + `POST …/artifacts/:key/links`), liens suspects avec acquittement groupé
 * (`GET …/search?q=suspect()` + `POST …/links/:id/clear-suspect`) et export CSV.
 *
 * En mode `stub`, l'API est simulée (`stubTracabilite`, lectures et écritures consignées) ; en mode `live`, la page
 * est lue contre la vraie pile et comparée aux réponses de l'API (`…/coverage`, `…/matrix`, `…/search?q=suspect()`).
 */

const TRACABILITE = `${BASE}p/ARI/rapports/tracabilite`;

test.describe('Rapports — Traçabilité : API simulée (L48)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('score, règles, matrice (cellule vide = créer un lien), suspects (acquitter groupé), export — CSP propre, zéro appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubTracabilite(page);
    await page.goto(TRACABILITE);
    await expectStart(page);

    // navigation des huit rapports, Traçabilité courant
    const nav = page.getByRole('navigation', { name: 'Rapports du projet' });
    await expect(nav.getByRole('link', { name: 'Traçabilité' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // les lectures du rapport, consignées
    for (const got of [
      'GET /v1/projects/ARI/coverage',
      'GET /v1/projects/ARI/trackers',
      'GET /v1/projects/ARI/link-types',
      'GET /v1/projects/ARI/search?q=suspect()&limit=200',
      'GET /v1/projects/ARI/artifacts/ARI-REQ-0002/links',
    ])
      await expect.poll(() => sim.gets, got).toContain(got);
    expect(
      sim.gets.some(
        (g) =>
          g.startsWith('GET /v1/projects/ARI/matrix?') &&
          g.includes('rows=REQ') &&
          g.includes('cols=TST') &&
          g.includes('type=verifies'),
      ),
    ).toBe(true);

    // score de couverture : anneau nommé 67 %, règle avec son taux et sa portée
    await expect(page.getByRole('meter', { name: 'Score de couverture' })).toBeVisible();
    await expect(page.getByText('67 %').first()).toBeVisible();
    await expect(
      page.getByText('Toute exigence validée est vérifiée par au moins un test'),
    ).toBeVisible();
    await expect(page.getByText('Organisation')).toBeVisible();
    await expect(page.getByRole('link', { name: '1 en défaut' })).toHaveAttribute(
      'href',
      /\/p\/ARI\/recherche\?atql=/,
    );

    // matrice REQ × TST « vérifie » : en-têtes, cases lien / suspect, ligne non couverte dite
    const table = page.getByRole('table', { name: 'Matrice de traçabilité, lien « vérifie »' });
    await expect(table).toBeVisible();
    await expect(table.getByRole('columnheader', { name: 'ARI-TST-0001' })).toBeVisible();
    await expect(table.getByRole('rowheader', { name: /ARI-REQ-0003/ })).toBeVisible();
    await expect(table.getByText('non couvert')).toBeVisible();
    await expect(
      page.locator('[aria-label="Lien entre ARI-REQ-0001 et ARI-TST-0001"]'),
    ).toBeVisible();
    await expect(
      page.locator('[aria-label="Lien suspect entre ARI-REQ-0002 et ARI-TST-0002"]'),
    ).toBeVisible();

    // une cellule vide crée le lien (POST …/artifacts/ARI-REQ-0003/links), puis la matrice est relue
    await page
      .getByRole('button', { name: 'Créer un lien entre ARI-REQ-0003 et ARI-TST-0001' })
      .click();
    await expect
      .poll(() => sim.posts)
      .toContainEqual({
        url: 'POST /v1/projects/ARI/artifacts/ARI-REQ-0003/links',
        body: { to: 'ARI-TST-0001', type: 'verifies' },
      });
    await expect
      .poll(() => sim.gets.filter((g) => g.startsWith('GET /v1/projects/ARI/matrix?')).length)
      .toBeGreaterThanOrEqual(2);

    // liens suspects : la case est présélectionnée, « Acquitter 1 lien » poste clear-suspect
    const box = page.getByRole('checkbox', { name: /ARI-REQ-0002 vérifie ARI-TST-0002/ });
    await expect(box).toBeChecked();
    await page.getByRole('button', { name: 'Acquitter 1 lien' }).click();
    await expect
      .poll(() => sim.posts)
      .toContainEqual({ url: 'POST /v1/projects/ARI/links/l-suspect/clear-suspect', body: null });

    // export CSV : le bouton télécharge `tracabilite-ari.csv`
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Exporter pour la CDR' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('tracabilite-ari.csv');

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Rapports — Traçabilité : API réelle (L48)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('la page est lue contre la vraie pile et comparée aux réponses de l’API', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };

    // matérialise le type « verifies » (un type livré ne s’écrit en base qu’à son premier usage,
    // `resolveLinkType`) : un lien créé puis retiré entre deux bugs, sans effet durable
    const bugs = (await (
      await page.request.get(
        `/v1/projects/ARI/search?q=${encodeURIComponent('tracker = BUG')}&limit=10`,
        {
          headers,
        },
      )
    ).json()) as { hits: { key: string }[] };
    const from = bugs.hits[0]?.key;
    let to = bugs.hits[1]?.key;
    if (!to) {
      const created = (await (
        await page.request.post('/v1/projects/ARI/trackers/BUG/artifacts', {
          headers,
          data: { values: { title: 'Bug de amorçage traçabilité' } },
        })
      ).json()) as { key: string };
      to = created.key;
    }
    if (from && to) {
      const link = (await (
        await page.request.post(`/v1/projects/ARI/artifacts/${from}/links`, {
          headers,
          data: { to, type: 'verifies' },
        })
      ).json()) as { id: string };
      await page.request.delete(`/v1/projects/ARI/links/${link.id}`, { headers });
    }

    // les références de l'API réelle, avec la même matrice par défaut que la vue (premier tracker en lignes,
    // premier autre en colonnes, type « vérifie »)
    const coverage = (await (
      await page.request.get('/v1/projects/ARI/coverage', { headers })
    ).json()) as { name: string; rate: number | null }[];
    const trackers = (await (
      await page.request.get('/v1/projects/ARI/trackers', { headers })
    ).json()) as { key: string; name: string }[];
    const rowsKey = trackers[0]?.key ?? '';
    const colsKey = (trackers.find((t) => t.key !== rowsKey) ?? trackers[0])?.key ?? '';
    const suspects = (await (
      await page.request.get('/v1/projects/ARI/search?q=suspect()&limit=200', { headers })
    ).json()) as { total: number };
    const matrix = (await (
      await page.request.get(
        `/v1/projects/ARI/matrix?rows=${rowsKey}&cols=${colsKey}&type=verifies&offset=0&rowOffset=0`,
        { headers },
      )
    ).json()) as {
      totalRows: number;
      totalCols: number;
      uncoveredRows: number;
      rows: { key: string }[];
    };

    await page.goto(TRACABILITE);
    await expectStart(page);

    // section score : chaque règle de l’API avec son taux, ou l’état vide dit
    await expect(
      page.getByRole('heading', { level: 2, name: 'Score de couverture' }),
    ).toBeVisible();
    if (coverage.length > 0) {
      for (const rule of coverage) {
        await expect(page.getByText(rule.name)).toBeVisible();
        if (rule.rate !== null)
          await expect(page.getByText(`${rule.rate} %`).first()).toBeVisible();
      }
    } else {
      await expect(page.getByText(/Aucune règle de couverture ne s’applique/)).toBeVisible();
    }

    // matrice comparée à l’API : titre, résumé et les premières lignes rendues
    await expect(
      page.getByRole('heading', { level: 2, name: `Matrice ${rowsKey} × ${colsKey}` }),
    ).toBeVisible();
    const table = page.getByRole('table', { name: /Matrice de traçabilité/ });
    await expect(table).toBeVisible();
    await expect(
      page.getByText(new RegExp(`${matrix.totalRows - matrix.uncoveredRows} ligne`)),
    ).toBeVisible();
    for (const row of matrix.rows.slice(0, 5))
      await expect(table.getByRole('rowheader', { name: new RegExp(row.key) })).toBeVisible();

    // liens suspects : le total de la recherche `suspect()` est reflété (état vide dit s’il est nul)
    await expect(page.getByRole('heading', { level: 2, name: 'Liens suspects' })).toBeVisible();
    if (suspects.total === 0)
      await expect(page.getByText(/Aucun lien suspect pour le moment/)).toBeVisible();

    // export présent
    await expect(page.getByRole('button', { name: 'Exporter pour la CDR' })).toBeVisible();

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
