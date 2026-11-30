import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubPortfolio,
  stubRoadmap,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Portefeuille, sections Roadmap, Gates et Jalons (L54, maquettes « Planning » et « Portefeuille » de
 * `design/`) : `/portefeuilles/:clé/roadmap` (frise SVG, vue Projets, vue Jalons ; `?vue=`, `?baseline=`,
 * `?clos=1` — lecture `GET /v1/portfolios/:clé/roadmap[?includeClosed=1][&baseline=…]`), `/portefeuilles/:clé/gates`
 * (tableau de passage, `GET …/gates`) et `/portefeuilles/:clé/jalons` (analyse de tendance des jalons, MTA ;
 * `?projet=` — `GET …/milestone-trend/:projet`). Toutes ces lectures sont réservées aux rôles de pilotage
 * (admin, pm, pmo, director).
 *
 * En mode `stub`, l'API est simulée (`stubPortfolio` + `stubRoadmap`, lectures consignées) ; en mode `live`, la
 * page est lue contre la vraie pile (amorçage API : gabarit publié, projet créé dessus, rattaché au portefeuille,
 * dates de phase modifiées deux fois pour l'historique MTA) et comparée aux réponses de l'API.
 */

const PAGE = `${BASE}portefeuilles/obs`;

test.describe('Portefeuille — Roadmap, Gates, Jalons : API simulée (L54)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('la section Roadmap rend la frise, les vues dans l’adresse, la baseline et les clos — lectures consignées, CSP propre, zéro appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubRoadmap(page);
    await page.goto(`${PAGE}/roadmap`);
    await expectStart(page);

    // lecture de la roadmap consignée, section courante dans la navigation verticale
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/roadmap');
    const nav = page.getByRole('navigation', { name: 'Sections du portefeuille' });
    await expect(nav.getByRole('link', { name: 'Feuille de route' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // sous-titre : 3 projets, 1 exclu (clos ou archivés)
    await expect(page.getByText(/3 projets · 1 exclu \(clos ou archivés\)/)).toBeVisible();

    // la frise : 3 couloirs, barres, fantôme de baseline, fins calculées, chevrons, losanges, versions
    const frise = page.getByRole('img', { name: /Frise de la roadmap consolidée, 3 projets/ });
    await expect(frise).toBeVisible();
    await expect(frise.locator('.ath-portfolio__lane-key')).toHaveCount(3);
    await expect(frise.locator('.ath-portfolio__bar')).toHaveCount(2); // SAT1 et CRY1 datés
    await expect(frise.locator('.ath-portfolio__ghost')).toHaveCount(1); // baseline de SAT1
    await expect(frise.locator('.ath-portfolio__calc')).toHaveCount(2); // fins calculées au-delà (SAT1, CRY1)
    await expect(frise.locator('.ath-portfolio__phase')).toHaveCount(3); // PDR, CDR, SRR (hors gabarit exclu)
    await expect(frise.locator('.ath-portfolio__review')).toHaveCount(3);
    await expect(frise.locator('.ath-portfolio__release')).toHaveCount(2); // V1.4 + V2.0 banc

    // « Inclure les projets clos » : ?clos=1 dans l'adresse, relecture avec includeClosed=1, 4 couloirs
    await page.getByRole('button', { name: 'Inclure les projets clos' }).click();
    await expect(page).toHaveURL(/[?&]clos=1/);
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/roadmap?includeClosed=1');
    await expect(page.getByText('4 projets')).toBeVisible();
    await expect(
      page.getByRole('img', { name: /4 projets/ }).locator('.ath-portfolio__lane-key'),
    ).toHaveCount(4);

    // la baseline se choisit dans l'adresse : ?baseline=Avant+gel, relecture avec le paramètre
    await page.getByRole('button', { name: 'Baseline' }).click();
    await page.getByRole('option', { name: 'Avant gel' }).click();
    await expect(page).toHaveURL(/[?&]baseline=Avant\+gel/);
    await expect
      .poll(() =>
        sim.gets.some((g) => g.includes('includeClosed=1') && g.includes('baseline=Avant+gel')),
      )
      .toBe(true);

    // vue « Projets » (lien d'onglet, les autres paramètres sont conservés) : tableau comparatif au réel
    await page.getByRole('tab', { name: 'Projets' }).click();
    await expect(page).toHaveURL(/[?&]vue=projets/);
    const grid = page.getByRole('grid', { name: /Projets de la roadmap du portefeuille/ });
    await expect(grid.getByRole('row')).toHaveCount(5); // en-tête + 4 projets (clos inclus)
    const sat1 = grid.getByRole('row', { name: /SAT1/ });
    await expect(sat1.getByText(/Avant gel ·/)).toBeVisible(); // baseline demandée rendue
    await expect(sat1.getByText('+9 j ouvrés')).toBeVisible(); // écart de la baseline demandée
    await expect(sat1.getByText('CDR', { exact: true })).toBeVisible(); // phase en cours
    const sol1 = grid.getByRole('row', { name: /SOL1/ });
    expect(await sol1.locator('text=non planifié').count()).toBeGreaterThan(0); // couloir « non planifié »

    // vue « Jalons » : les jalons consolidés (revues + versions), prévu/réalisé/écart
    await page.getByRole('tab', { name: 'Jalons' }).click();
    await expect(page).toHaveURL(/[?&]vue=jalons/);
    const jalons = page.getByRole('grid', { name: /Jalons consolidés du portefeuille/ });
    await expect(jalons.getByRole('row')).toHaveCount(6); // en-tête + 5 jalons
    await expect(jalons.getByText('PDR')).toBeVisible();
    await expect(jalons.getByText('V2.0 banc')).toBeVisible();
    await expect(jalons.getByText('tenue en retard')).toBeVisible(); // PDR tenue après sa date prévue
    await expect(jalons.getByText('à l’heure')).toBeVisible(); // V1.4 livrée à la date prévue

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('la section Gates rend le tableau de passage : gate en cours, revues, décision, critères, passage', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubRoadmap(page);
    await page.goto(`${PAGE}/gates`);
    await expectStart(page);

    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/gates');
    await expect(page.getByText(/2 projets à gabarit/)).toBeVisible();
    const grid = page.getByRole('grid', { name: /Tableau de passage des gates du portefeuille/ });
    await expect(grid.getByRole('row')).toHaveCount(3); // en-tête + 2 gates
    const sat1 = grid.getByRole('row', { name: /SAT1/ });
    await expect(sat1.getByText('CDR (revue CDR)')).toBeVisible();
    await expect(sat1.getByText('3 sur 5 remplis · 1 à confirmer · 1 restante auto')).toBeVisible();
    await expect(sat1.getByText('Critères restants')).toBeVisible();
    const cry1 = grid.getByRole('row', { name: /CRY1/ });
    await expect(cry1.getByText('Go')).toBeVisible(); // décision en pastille nommée
    await expect(cry1.getByText('4 sur 4 remplis')).toBeVisible();
    await expect(cry1.getByText('Prêt à passer')).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('la section Jalons rend le graphe MTA du premier projet ; `?projet=` choisit le projet', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubRoadmap(page);
    await page.goto(`${PAGE}/jalons`);
    await expectStart(page);

    // la liste des projets vient de la roadmap, la tendance du premier projet (SAT1)
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/roadmap');
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/milestone-trend/SAT1');
    const chart = page.getByRole('img', { name: /Tendance des jalons de SAT1/ });
    await expect(chart).toBeVisible();
    await expect(chart.locator('.ath-portfolio__mta-line')).toHaveCount(2); // fin prévue + revue prévue
    await expect(chart.locator('.ath-portfolio__mta-point')).toHaveCount(5); // 3 + 2 points
    const legend = page.getByRole('list', { name: 'Séries de la tendance des jalons' });
    await expect(legend.getByText('cdr · Fin prévue : glisse de 14 j')).toBeVisible();
    await expect(legend.getByText('cdr · Revue prévue : stable')).toBeVisible();

    // un autre projet dans l'adresse : relecture, état vide dit (pas d'historique)
    await page.goto(`${PAGE}/jalons?projet=CRY1`);
    await expectStart(page);
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/milestone-trend/CRY1');
    await expect(
      page.getByText('Aucun changement de date prévue enregistré pour ce projet.'),
    ).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('un rôle finance seul voit les trois sections « réservées » sans appeler ces lectures', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    const simP = await stubPortfolio(page);
    const sim = await stubRoadmap(page);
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
    await page.goto(`${PAGE}/roadmap`);
    await expectStart(page);
    await expect(page.getByText(/Réservé aux rôles de pilotage/)).toBeVisible();
    await page.goto(`${PAGE}/gates`);
    await expectStart(page);
    await expect(page.getByText(/Réservé aux rôles de pilotage/)).toBeVisible();
    await page.goto(`${PAGE}/jalons`);
    await expectStart(page);
    await expect(page.getByText(/Réservé aux rôles de pilotage/)).toBeVisible();
    // l'en-tête du portefeuille reste lu, mais aucune des lectures réservées n'est faite
    await expect.poll(() => simP.gets).toContain('GET /v1/portfolios/obs');
    expect([...simP.gets, ...sim.gets].some((g) => g.includes('/roadmap'))).toBe(false);
    expect(sim.gets).not.toContain('GET /v1/portfolios/obs/gates');
    expect(sim.gets.some((g) => g.includes('/milestone-trend/'))).toBe(false);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });
});

test.describe('Portefeuille — Roadmap, Gates, Jalons : API réelle (L54)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  const KEY = 'l54-e2e';
  const TPL = 'l54-tpl';
  const PROJECT = 'L54P';

  // Nettoyage de l'amorçage quoi qu'il arrive : le portefeuille, le projet et le gabarit sont supprimés.
  test.afterEach(async ({ page }) => {
    if (STUB) return;
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    await page.request.delete(`/v1/portfolios/${KEY}`, { headers }).catch(() => undefined);
    await page.request.delete(`/v1/projects/${PROJECT}`, { headers }).catch(() => undefined);
    await page.request.delete(`/v1/project-templates/${TPL}`, { headers }).catch(() => undefined);
  });

  test('roadmap, gates et MTA sont lus contre la vraie pile et comparés aux réponses de l’API', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };

    // Amorçage par l'API (admin.dev) : gabarit publié avec deux phases et deux revues, projet créé dessus,
    // portefeuille créé et projet rattaché, dates de la phase courante modifiées deux fois (historique MTA).
    // Nettoyage d'abord, pour rendre le test rejouable sans recréer la base (amorçage idempotent).
    await page.request.delete(`/v1/portfolios/${KEY}`, { headers }).catch(() => undefined);
    await page.request.delete(`/v1/projects/${PROJECT}`, { headers }).catch(() => undefined);
    await page.request.delete(`/v1/project-templates/${TPL}`, { headers }).catch(() => undefined);
    const tpl = await page.request.post('/v1/project-templates', {
      data: {
        key: TPL,
        name: 'Gabarit L54',
        trackers: [],
        normative: {
          reviews: [
            { key: 'pdr', name: 'PDR' },
            { key: 'cdr', name: 'CDR' },
          ],
          phases: [
            { key: 'pdr', name: 'PDR', review: 'pdr' },
            { key: 'cdr', name: 'CDR', review: 'cdr' },
          ],
        },
      },
      headers,
    });
    expect([200, 201, 409], `POST /v1/project-templates : ${tpl.status()}`).toContain(tpl.status());
    const pub = await page.request.post(`/v1/project-templates/${TPL}/publish`, {
      data: { version: '1.0' },
      headers,
    });
    // 409 : le gabarit existait déjà (rejeu dans la même base) et la version 1.0 est déjà publiée
    expect([200, 201, 409], `POST …/publish : ${pub.status()} ${await pub.text()}`).toContain(
      pub.status(),
    );
    const proj = await page.request.post('/v1/projects', {
      data: { key: PROJECT, name: 'Projet L54', template: TPL, templateVersion: '1.0' },
      headers,
    });
    expect([200, 201, 409], `POST /v1/projects : ${proj.status()}`).toContain(proj.status());
    const created = await page.request.post('/v1/portfolios', {
      data: { key: KEY, name: 'L54 e2e' },
      headers,
    });
    expect([200, 201, 409], `POST /v1/portfolios : ${created.status()}`).toContain(
      created.status(),
    );
    const set = await page.request.put(`/v1/portfolios/${KEY}/projects/${PROJECT}`, {
      data: {},
      headers,
    });
    expect(
      set.ok(),
      `PUT …/projects/${PROJECT} : ${set.status()} ${await set.text()}`,
    ).toBeTruthy();
    // deux changements de dates prévues sur la phase courante → historique MTA
    for (const end of ['2027-03-31', '2027-04-14']) {
      const dates = await page.request.put(`/v1/projects/${PROJECT}/template/phases/pdr`, {
        data: { plannedStart: '2026-10-01', plannedEnd: end, reviewPlannedOn: end },
        headers,
      });
      expect(
        dates.ok(),
        `PUT …/template/phases/pdr : ${dates.status()} ${await dates.text()}`,
      ).toBeTruthy();
    }

    // Les références de l'API réelle
    const roadmap = (await (
      await page.request.get(`/v1/portfolios/${KEY}/roadmap`, { headers })
    ).json()) as {
      projects: { key: string; phases: { key: string; current: boolean }[] }[];
      baselines: string[];
      hiddenByState: number;
    };
    const gates = (await (
      await page.request.get(`/v1/portfolios/${KEY}/gates`, { headers })
    ).json()) as {
      rows: {
        project: string;
        phaseName: string;
        review: string;
        criteria: { total: number; met: number };
      }[];
    };
    const trend = (await (
      await page.request.get(`/v1/portfolios/${KEY}/milestone-trend/${PROJECT}`, { headers })
    ).json()) as {
      series: { phase: string; field: string; points: { at: string; planned: string }[] }[];
    };
    expect(roadmap.projects.map((p) => p.key)).toContain(PROJECT);
    expect(gates.rows.map((r) => r.project)).toContain(PROJECT);
    expect(trend.series.length).toBeGreaterThan(0);

    // Section Roadmap, vue frise : un couloir par projet de l'API, sous-titre au compte de l'API
    await page.goto(`${BASE}portefeuilles/${KEY}/roadmap`);
    await expectStart(page);
    const n = roadmap.projects.length;
    await expect(page.getByText(new RegExp(`${n} projet${n > 1 ? 's' : ''}`))).toBeVisible();
    const frise = page.getByRole('img', {
      name: new RegExp(`Frise de la roadmap consolidée, ${n} projet`),
    });
    await expect(frise.locator('.ath-portfolio__lane-key')).toHaveCount(n);
    await expect(frise.locator('.ath-portfolio__lane-key')).toContainText(PROJECT);
    // la phase courante du projet a une date prévue : son chevron et son losange de revue sont tracés
    await expect(frise.locator('.ath-portfolio__phase').first()).toBeVisible();

    // Vue Projets : une ligne par projet de l'API, clé du projet amorcé visible
    await page.goto(`${BASE}portefeuilles/${KEY}/roadmap?vue=projets`);
    await expectStart(page);
    const grid = page.getByRole('grid', { name: /Projets de la roadmap du portefeuille/ });
    await expect(grid.getByRole('row')).toHaveCount(n + 1);
    await expect(grid.getByRole('row', { name: new RegExp(PROJECT) })).toBeVisible();

    // Section Gates : une ligne par gate de l'API, la gate du projet amorcé nommée
    await page.goto(`${BASE}portefeuilles/${KEY}/gates`);
    await expectStart(page);
    const gatesGrid = page.getByRole('grid', {
      name: /Tableau de passage des gates du portefeuille/,
    });
    await expect(gatesGrid.getByRole('row')).toHaveCount(gates.rows.length + 1);
    const row = gates.rows.find((r) => r.project === PROJECT)!;
    const line = gatesGrid.getByRole('row', { name: new RegExp(PROJECT) });
    await expect(
      line.getByText(`${row.phaseName} (revue ${row.review.toUpperCase()})`),
    ).toBeVisible();
    await expect(
      line.getByText(new RegExp(`${row.criteria.met} sur ${row.criteria.total} remplis`)),
    ).toBeVisible();

    // Section Jalons (MTA) : les séries de l'API, points tracés, glissement de la phase pdr
    await page.goto(`${BASE}portefeuilles/${KEY}/jalons?projet=${PROJECT}`);
    await expectStart(page);
    const chart = page.getByRole('img', { name: new RegExp(`Tendance des jalons de ${PROJECT}`) });
    await expect(chart).toBeVisible();
    const points = trend.series.reduce((sum, s) => sum + s.points.length, 0);
    await expect(chart.locator('.ath-portfolio__mta-point')).toHaveCount(points);
    await expect(chart.locator('.ath-portfolio__mta-line')).toHaveCount(trend.series.length);
    const legend = page.getByRole('list', { name: 'Séries de la tendance des jalons' });
    const slip = trend.series.find((s) => s.points.length >= 2);
    if (slip !== undefined) {
      const days = Math.round(
        (Date.parse(`${slip.points[slip.points.length - 1]!.planned}T00:00:00Z`) -
          Date.parse(`${slip.points[0]!.planned}T00:00:00Z`)) /
          86_400_000,
      );
      // plusieurs séries peuvent glisser du même nombre de jours : on prend la première
      await expect(
        legend.getByText(new RegExp(`${slip.phase} · .+ : glisse de ${days} j`)).first(),
      ).toBeVisible();
    }

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
