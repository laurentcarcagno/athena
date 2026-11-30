import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubActivite,
  stubApi,
  stubRisques,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Rapports Risques et Activité (L50, motif M-Analyse) : `/p/:p/rapports/risques` — matrice 5 × 5 probabilité ×
 * impact (`GET …/risk-matrix`, 4 paliers nommés ADR-0006 § 2.4, score écrit dans chaque case) et registre
 * (`GET …/search?q=type = risk ORDER BY criticality DESC`) ; `/p/:p/rapports/activite` — flux chronologique
 * (`GET …/activity`, filtres `?t=`/`?a=`/`?k=` dans l'adresse, pagination par curseur), comme l'onglet Activité
 * de la v1 (T-0101).
 *
 * En mode `stub`, l'API est simulée (`stubRisques`, `stubActivite`, lectures consignées) ; en mode `live`, les
 * pages sont lues contre la vraie pile et comparées aux réponses de l'API (`…/risk-matrix`, `…/search?q=type =
 * risk…`, `…/activity`).
 */

const RISQUES = `${BASE}p/ARI/rapports/risques`;
const ACTIVITE = `${BASE}p/ARI/rapports/activite`;

test.describe('Rapports — Risques : API simulée (L50)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('matrice 5 × 5 (score écrit, 4 paliers nommés) et registre — CSP propre, zéro appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubRisques(page);
    await page.goto(RISQUES);
    await expectStart(page);

    // navigation des huit rapports, Risques courant
    const nav = page.getByRole('navigation', { name: 'Rapports du projet' });
    await expect(nav.getByRole('link', { name: 'Risques' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // les lectures du rapport, consignées
    for (const got of [
      'GET /v1/projects/ARI/risk-matrix',
      'GET /v1/projects/ARI/search?q=type%20%3D%20risk%20ORDER%20BY%20criticality%20DESC&limit=200&offset=0',
    ])
      await expect.poll(() => sim.gets, got).toContain(got);

    // matrice : résumé, légende des 4 paliers nommés, 25 cases avec le score écrit et le compte
    await expect(
      page.getByRole('heading', { level: 2, name: 'Matrice des risques' }),
    ).toBeVisible();
    await expect(page.getByText('3 risques ouverts notés')).toBeVisible();
    const legend = page.getByRole('list', { name: 'Légende des paliers de criticité' });
    for (const band of ['Faible', 'Modéré', 'Élevé', 'Critique'])
      await expect(legend.getByText(band)).toBeVisible();
    const table = page.getByRole('table', { name: 'Matrice des risques, probabilité fois impact' });
    await expect(table).toBeVisible();
    await expect(table.getByRole('cell')).toHaveCount(25);
    await expect(table.getByRole('columnheader', { name: 'Impact 5' })).toBeVisible();
    // case (5,5) : score 25 écrit, compte 1, palier nommé dans le libellé d’accessibilité
    await expect(
      table.locator(
        '[aria-label="Probabilité 5, impact 5, score 25, palier « Critique » : 1 risque"]',
      ),
    ).toHaveText('251');
    // case (3,3) : score 9, palier modéré
    await expect(
      table.locator(
        '[aria-label="Probabilité 3, impact 3, score 9, palier « Modéré » : 1 risque"]',
      ),
    ).toBeVisible();
    // case vide : score écrit, aucun compte
    await expect(
      table.locator(
        '[aria-label="Probabilité 1, impact 1, score 1, palier « Faible » : aucun risque"]',
      ),
    ).toHaveText('1');

    // registre : résumé des ouverts par palier, lignes du plus critique au moins, clé en lien vers la fiche
    await expect(
      page.getByRole('heading', { level: 2, name: 'Registre des risques' }),
    ).toBeVisible();
    await expect(
      page.getByText('3 risques ouverts : 2 critiques, 0 élevé, 1 modéré, 0 faible'),
    ).toBeVisible();
    const register = page.getByRole('table', { name: 'Registre des risques · ARI' });
    const rows = register.getByRole('row');
    await expect(rows).toHaveCount(5); // en-tête + 4 risques (le clos est rendu aussi)
    await expect(register.getByRole('link', { name: 'ARI-RSK-0001' })).toHaveAttribute(
      'href',
      '/v2/p/ARI/a/ARI-RSK-0001',
    );
    await expect(register.getByRole('row', { name: /ARI-RSK-0001/ })).toContainText('25');
    await expect(register.getByRole('row', { name: /ARI-RSK-0001/ })).toContainText('Critique');
    await expect(register.getByRole('row', { name: /ARI-RSK-0003/ })).toContainText('Modéré');
    await expect(register.getByRole('row', { name: /ARI-RSK-0004/ })).toContainText('Clos');
    await expect(register.getByRole('cell', { name: 'Technique' })).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Rapports — Activité : API simulée (L50)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('flux chronologique, filtres dans l’adresse, pagination par curseur — CSP propre, zéro appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubActivite(page);
    await page.goto(ACTIVITE);
    await expectStart(page);

    // navigation des huit rapports, Activité courant
    const nav = page.getByRole('navigation', { name: 'Rapports du projet' });
    await expect(nav.getByRole('link', { name: 'Activité' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // les lectures consignées : trackers (filtre) et première page du flux
    await expect.poll(() => sim.gets).toContain('GET /v1/projects/ARI/trackers');
    await expect.poll(() => sim.gets).toContain('GET /v1/projects/ARI/activity');

    // les trois filtres
    const filters = page.getByRole('search', { name: 'Filtres du flux d’activité' });
    await expect(filters).toBeVisible();

    // le flux : 4 événements, du plus récent au plus ancien, phrases et tickets en lien
    const table = page.getByRole('table', { name: 'Flux d’activité · ARI' });
    await expect(table).toBeVisible();
    await expect(table.getByRole('row')).toHaveCount(5); // en-tête + 4
    await expect(table.getByRole('row', { name: /ARI-RSK-0001/ })).toContainText(
      'a créé le ticket',
    );
    await expect(table.getByRole('row', { name: /ARI-REQ-0002/ }).first()).toContainText(
      'a fait passer de',
    );
    await expect(table.getByRole('row', { name: /ARI-BUG-0007/ })).toContainText('a modifié');
    await expect(table.getByRole('row', { name: /ARI-BUG-0007/ })).toContainText('title');
    await expect(table.getByRole('row', { name: /ARI-REQ-0002/ }).first()).toContainText('Bob');
    await expect(
      table.getByRole('link', { name: 'Ticket ARI-RSK-0001 du tracker RSK' }),
    ).toHaveAttribute('href', '/v2/p/ARI/a/ARI-RSK-0001');

    // filtre type « Transitions » : posé dans l’adresse, le flux est relu filtré
    await page.getByRole('button', { name: 'Type d’événement' }).click();
    await page.getByRole('option', { name: 'Transitions' }).click();
    await expect(page).toHaveURL(/\?k=transition$/);
    await expect.poll(() => sim.gets).toContain('GET /v1/projects/ARI/activity?kind=transition');
    await expect(table.getByRole('row')).toHaveCount(2); // en-tête + la seule transition
    await expect(table.getByRole('row', { name: /ARI-REQ-0002/ })).toContainText('open');
    await expect(table.getByRole('row', { name: /ARI-REQ-0002/ })).toContainText('in_progress');

    // retour à « Tous » puis pagination par curseur
    await page.getByRole('button', { name: 'Type d’événement' }).click();
    await page.getByRole('option', { name: 'Tous' }).click();
    await expect(page).toHaveURL(`${ACTIVITE}`);
    await expect
      .poll(() => sim.gets.filter((g) => g === 'GET /v1/projects/ARI/activity').length)
      .toBeGreaterThanOrEqual(2);
    await page.getByRole('button', { name: 'Voir les événements plus anciens' }).click();
    await expect
      .poll(() => sim.gets)
      .toContain('GET /v1/projects/ARI/activity?before=2026-11-29T10%3A00%3A00.000Z%7Ce4');
    await expect(table.getByRole('row')).toHaveCount(6); // la seconde page est ajoutée
    await expect(
      page.getByRole('button', { name: 'Voir les événements plus anciens' }),
    ).toBeHidden();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Rapports — Risques : API réelle (L50)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('la page est lue contre la vraie pile et comparée aux réponses de l’API', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };

    // les références de l'API réelle
    const matrix = (await (
      await page.request.get('/v1/projects/ARI/risk-matrix', { headers })
    ).json()) as {
      cells: { probability: number; impact: number; count: number }[];
      top: { key: string; probability: number; impact: number; criticality: number }[];
      total: number;
    };
    const search = (await (
      await page.request.get(
        `/v1/projects/ARI/search?q=${encodeURIComponent('type = risk ORDER BY criticality DESC')}&limit=200&offset=0`,
        { headers },
      )
    ).json()) as { total: number; hits: { key: string; risk?: { criticality: number | null } }[] };

    await page.goto(RISQUES);
    await expectStart(page);

    // matrice : le résumé reflète le total de l’API ; les 25 cases avec leur score quand il y a des risques notés,
    // l’état vide dit sinon (la démo ARI n’a pas forcément de risque noté)
    await expect(
      page.getByRole('heading', { level: 2, name: 'Matrice des risques' }),
    ).toBeVisible();
    if (matrix.total > 0) {
      const table = page.getByRole('table', {
        name: 'Matrice des risques, probabilité fois impact',
      });
      await expect(table).toBeVisible();
      await expect(table.getByRole('cell')).toHaveCount(25);
      await expect(
        page.getByText(
          `${matrix.total} risque${matrix.total > 1 ? 's' : ''} ouvert${matrix.total > 1 ? 's' : ''} noté${matrix.total > 1 ? 's' : ''}`,
        ),
      ).toBeVisible();
      // chaque case peuplée de l’API porte son compte dans son libellé d’accessibilité
      for (const cell of matrix.cells.filter((c) => c.count > 0)) {
        const score = cell.probability * cell.impact;
        await expect(
          table.locator(
            `[aria-label^="Probabilité ${cell.probability}, impact ${cell.impact}, score ${score}, palier"][aria-label$="${cell.count} risque${cell.count > 1 ? 's' : ''}"]`,
          ),
        ).toBeVisible();
      }
    } else {
      await expect(page.getByText(/Aucun risque ouvert noté pour le moment/)).toBeVisible();
    }

    // registre : chaque risque de l’API est rendu, clé en lien
    await expect(
      page.getByRole('heading', { level: 2, name: 'Registre des risques' }),
    ).toBeVisible();
    const register = page.getByRole('table', { name: 'Registre des risques · ARI' });
    if (search.hits.length > 0) {
      await expect(register.getByRole('row')).toHaveCount(search.hits.length + 1);
      for (const hit of search.hits.slice(0, 10))
        await expect(register.getByRole('link', { name: hit.key })).toBeVisible();
    } else {
      await expect(page.getByText(/Aucun risque dans ce projet/)).toBeVisible();
    }

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Rapports — Activité : API réelle (L50)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('la page est lue contre la vraie pile et comparée à la première page de l’API', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };

    // la première page de l'API (30 événements par défaut)
    const feed = (await (
      await page.request.get('/v1/projects/ARI/activity', { headers })
    ).json()) as {
      items: { id: string; kind: string; key: string; actorName: string }[];
      next: string | null;
      people: { subject: string; name: string }[];
    };
    const trackers = (await (
      await page.request.get('/v1/projects/ARI/trackers', { headers })
    ).json()) as { key: string; name: string }[];

    await page.goto(ACTIVITE);
    await expectStart(page);

    // filtres : les trackers de l'API sont proposés
    await expect(page.getByRole('search', { name: 'Filtres du flux d’activité' })).toBeVisible();
    await page.getByRole('button', { name: 'Tracker' }).click();
    for (const tr of trackers.slice(0, 5))
      await expect(page.getByRole('option', { name: `${tr.name} (${tr.key})` })).toBeVisible();
    await page.keyboard.press('Escape');

    // le flux : les événements de la première page de l'API, clés en lien
    const table = page.getByRole('table', { name: 'Flux d’activité · ARI' });
    if (feed.items.length > 0) {
      await expect(table).toBeVisible();
      await expect(table.getByRole('row')).toHaveCount(feed.items.length + 1);
      for (const item of feed.items.slice(0, 10))
        await expect(table.getByRole('link', { name: new RegExp(item.key) }).first()).toBeVisible();
      // la pagination n’est proposée que si l’API rend un curseur
      if (feed.next === null)
        await expect(
          page.getByRole('button', { name: 'Voir les événements plus anciens' }),
        ).toBeHidden();
      else
        await expect(
          page.getByRole('button', { name: 'Voir les événements plus anciens' }),
        ).toBeVisible();
    } else {
      await expect(page.getByText(/Aucune activité pour ces filtres/)).toBeVisible();
    }

    // filtre par type : l’adresse porte ?k= et la lecture est filtrée (comparaison à l’API filtrée)
    const kind = 'transition';
    const filtered = (await (
      await page.request.get(`/v1/projects/ARI/activity?kind=${kind}`, { headers })
    ).json()) as typeof feed;
    await page.getByRole('button', { name: 'Type d’événement' }).click();
    await page.getByRole('option', { name: 'Transitions' }).click();
    await expect(page).toHaveURL(/\?k=transition$/);
    if (filtered.items.length > 0) {
      await expect(table.getByRole('row')).toHaveCount(filtered.items.length + 1);
      for (const item of filtered.items.slice(0, 5))
        await expect(table.getByRole('link', { name: new RegExp(item.key) }).first()).toBeVisible();
    } else {
      await expect(page.getByText(/Aucune activité pour ces filtres/)).toBeVisible();
    }

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
