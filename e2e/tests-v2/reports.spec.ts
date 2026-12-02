import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubReports,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Rapports du projet — rapport Avancement (L47, motif M-Analyse) : `/p/:p/rapports/:r` livré pour `avancement`
 * (indicateurs, vélocité, flux cumulé avec sa période `?jours=`, qualité), les autres rapports montrent la note
 * de non-livraison. Les graphiques sont en SVG maison (arbitrage D-43), avec légende nommée et vue tableau.
 *
 * En mode `stub`, l'API est simulée (`stubReports`, lectures consignées) ; en mode `live`, la page est lue contre
 * la vraie pile et comparée aux réponses de l'API (`…/kpis`, `…/dashboard`, `…/velocity`, `…/flow`, `…/quality`).
 */

const RAPPORTS = `${BASE}p/ARI/rapports`;
const AVANCEMENT = `${RAPPORTS}/avancement`;

test.describe('Rapports — Avancement : API simulée (L47)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('le rapport Avancement rend ses quatre sections depuis les lectures consignées — CSP propre, zéro appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubReports(page);
    await page.goto(AVANCEMENT);
    await expectStart(page);

    // h1 + navigation des huit rapports du contrat, Avancement courant
    await expect(page.getByRole('heading', { level: 1, name: 'Rapports' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Rapports du projet' });
    await expect(nav.getByRole('link', { name: 'Avancement' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(nav.getByRole('link', { name: 'Traçabilité' })).toHaveAttribute(
      'href',
      /\/p\/ARI\/rapports\/tracabilite$/,
    );

    // les cinq lectures du rapport, avec la période par défaut du flux (30 jours)
    for (const got of [
      'GET /v1/projects/ARI/kpis',
      'GET /v1/projects/ARI/dashboard',
      'GET /v1/projects/ARI/velocity?last=10',
      'GET /v1/projects/ARI/flow?days=30',
      'GET /v1/projects/ARI/quality',
    ])
      expect(sim.gets, got).toContain(got);

    // indicateurs : tuiles de la répartition et KPI du projet
    const indicateurs = page.getByRole('heading', { level: 2, name: 'Indicateurs' });
    await expect(indicateurs).toBeVisible();
    await expect(page.locator('.ath-reports__tile-value', { hasText: '692' })).toBeVisible();
    await expect(page.getByText('37 %')).toBeVisible();
    await expect(page.getByText('Santé : À surveiller')).toBeVisible();

    // vélocité : SVG image décrite, barres titrées, légende nommée, prévision
    const velocite = page.getByRole('img', {
      name: 'Vélocité : moyenne de 42 points réalisés par sprint clos',
    });
    await expect(velocite).toBeVisible();
    // les barres portent leur valeur en `<title>` (infobulle native), la légende et la prévision sont nommées
    await expect(
      page.locator('.ath-reports__svg title', { hasText: 'Sprint 14 : 50 engagé, 46 réalisé' }),
    ).toHaveCount(1);
    await expect(page.getByText('moyenne 42')).toBeVisible();
    await expect(page.getByText('Prévision (3 derniers sprints) : 44 points')).toBeVisible();

    // flux cumulé : aires empilées, axe des dates, légende ; la période se règle dans l'adresse
    const flux = page.getByRole('img', {
      name: 'Flux cumulé au dernier jour : 392 à faire, 300 en cours, 412 terminés',
    });
    await expect(flux).toBeVisible();
    await expect(page.locator('.ath-reports__swatch--done')).toBeVisible();
    await page.locator('.ath-reports__select .ath-select__button').click();
    await page.getByRole('option', { name: '90 jours' }).click();
    await expect(page).toHaveURL(/[?&]jours=90/);
    await expect.poll(() => sim.gets).toContain('GET /v1/projects/ARI/flow?days=90');

    // qualité : couverture, gate, faits
    await expect(page.getByRole('heading', { level: 2, name: 'Qualité' })).toBeVisible();
    await expect(page.getByText('82.5 %')).toBeVisible();
    await expect(page.getByText('Objectif atteint')).toBeVisible();
    await expect(page.getByText('16:00 h')).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('un rapport du contrat pas encore livré (finances, module ppm.finance) montre la note de non-livraison', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    // « finances » a le module d’organisation ppm.finance (actif en stub) : le garde de route laisse passer,
    // l’écran montre la note de non-livraison
    await page.goto(`${RAPPORTS}/finances`);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 2, name: 'Finances' })).toBeVisible();
    await expect(
      page.getByText(/Ce rapport arrive dans un prochain lot/, { exact: false }),
    ).toBeVisible();
    // plus de v1 : aucun lien « Ouvrir dans l'interface actuelle » (retiré en L72)
    await expect(
      page.getByRole('link', { name: 'Ouvrir dans l’interface actuelle' }),
    ).toHaveCount(0);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('l’adresse nue `/p/:p/rapports` mène au rapport Avancement', async ({ page }) => {
    await stubApi(page);
    await page.goto(RAPPORTS);
    await expect(page).toHaveURL(`${AVANCEMENT}`);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Rapports' })).toBeVisible();
  });
});

test.describe('Rapports — Avancement : API réelle (L47)', () => {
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
    const kpis = (await (await page.request.get('/v1/projects/ARI/kpis', { headers })).json()) as {
      project: { name: string };
      progress: { percent: number; done: number; total: number };
      health: { state: string };
    };
    const dash = (await (
      await page.request.get('/v1/projects/ARI/dashboard', { headers })
    ).json()) as { byCategory: { todo: number; in_progress: number; done: number } };
    const velocity = (await (
      await page.request.get('/v1/projects/ARI/velocity?last=10', { headers })
    ).json()) as {
      sprints: { sprint: string; committed: number; completed: number }[];
      average: number;
    };
    const flow = (await (
      await page.request.get('/v1/projects/ARI/flow?days=30', { headers })
    ).json()) as { date: string; todo: number; in_progress: number; done: number }[];
    const quality = (await (
      await page.request.get('/v1/projects/ARI/quality', { headers })
    ).json()) as { connected: boolean; measures: { coverage: number | null; gate: string } | null };

    await page.goto(AVANCEMENT);
    await expectStart(page);
    // les quatre sections nommées sont là
    await expect(page.getByRole('heading', { level: 2, name: 'Indicateurs' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Vélocité' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Flux cumulé' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Qualité' })).toBeVisible();
    // indicateurs : l’avancement lu dans les KPI de la vraie pile
    await expect(page.getByText(`${kpis.progress.percent} %`).first()).toBeVisible();
    // tuiles : la répartition courante de `…/dashboard`
    const open = dash.byCategory.todo + dash.byCategory.in_progress;
    await expect(
      page.locator('.ath-reports__tile-value', { hasText: String(open) }).first(),
    ).toBeVisible();
    // vélocité : la moyenne de l’API, ou l’état vide nommé si aucun sprint clos
    const bars = velocity.sprints.filter((s) => s.committed > 0 || s.completed > 0);
    if (bars.length > 0) {
      await expect(
        page.getByRole('img', {
          name: `Vélocité : moyenne de ${velocity.average} points réalisés par sprint clos`,
        }),
      ).toBeVisible();
    } else {
      await expect(page.getByText(/Aucun sprint clos pour le moment/)).toBeVisible();
    }
    // flux cumulé : le résumé du dernier jour de `…/flow?days=30`
    const last = flow[flow.length - 1];
    if (last) {
      await expect(
        page.getByRole('img', {
          name: `Flux cumulé au dernier jour : ${last.todo} à faire, ${last.in_progress} en cours, ${last.done} terminés`,
        }),
      ).toBeVisible();
    }
    // la période dans l’adresse relit `…/flow?days=90`
    await page.locator('.ath-reports__select .ath-select__button').click();
    await page.getByRole('option', { name: '90 jours' }).click();
    await expect(page).toHaveURL(/[?&]jours=90/);
    await page.waitForResponse(
      (r) => r.url().includes('/v1/projects/ARI/flow?days=90') && r.request().method() === 'GET',
    );
    // qualité : connectée ou non, la section le dit
    if (quality.connected && quality.measures) {
      await expect(
        page.getByText(quality.measures.coverage === null ? '–' : `${quality.measures.coverage} %`),
      ).toBeVisible();
    } else {
      await expect(page.getByText(/Aucune mesure qualité reliée/)).toBeVisible();
    }

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
