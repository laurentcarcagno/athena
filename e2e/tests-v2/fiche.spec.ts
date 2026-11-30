import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubOverview,
  stubSheet,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Fiche projet imprimable (L52) : `/p/:p/fiche`, action « Fiche imprimable » de l’en-tête de la vue d’ensemble.
 * Une page — santé et état, météo (dernière note), phases et revues, risques principaux — imprimée par le
 * navigateur en A4 (« Imprimer », `window.print()` ; la coque est masquée à l’impression), avec le marquage de
 * l’instance en tête de la feuille. Lectures : `…/kpis`, `…/meta`, `…/status-notes?limit=1`, `…/lifecycle`,
 * `…/template`, `…/search?q=type = risk ORDER BY criticality DESC`.
 *
 * En mode `stub`, l’API est simulée (`stubSheet`, lectures consignées, session avec un niveau de protection) ;
 * en mode `live`, la page est lue contre la vraie pile et comparée aux réponses de l’API.
 */

const FICHE = `${BASE}p/ARI/fiche`;
const OVERVIEW = `${BASE}p/ARI`;

/** Re-pose la session simulée avec un niveau de protection (la dernière route posée gagne). */
async function stubSessionWithMarking(page: import('@playwright/test').Page, marking: string) {
  await page.route('**/auth/session', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        authenticated: true,
        csrf: 'csrf-simule',
        protectionLevel: marking,
        user: {
          id: 'u1',
          username: 'admin.dev',
          name: 'Admin Dev',
          email: null,
          roles: ['athena-admin'],
          groups: [],
        },
      }),
    }),
  );
}

test.describe('Fiche projet imprimable : API simulée (L52)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('l’action de la vue d’ensemble mène à la fiche, qui rend ses quatre sections et le marquage — CSP propre, zéro appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubOverview(page);
    const sim = await stubSheet(page);
    await stubSessionWithMarking(page, 'Diffusion restreinte');

    // action de l’en-tête de la vue d’ensemble
    await page.goto(OVERVIEW);
    await expectStart(page);
    await page.getByRole('link', { name: 'Fiche imprimable' }).click();
    await expect(page).toHaveURL(new RegExp(`${FICHE}$`));
    await expectStart(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Fiche projet imprimable' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Retour à la vue d’ensemble' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Imprimer la fiche' })).toBeVisible();

    // les lectures de la fiche, consignées
    for (const got of [
      'GET /v1/projects/ARI/kpis',
      'GET /v1/projects/ARI/meta',
      'GET /v1/projects/ARI/status-notes?limit=1',
      'GET /v1/projects/ARI/lifecycle',
      'GET /v1/projects/ARI/template',
    ])
      await expect.poll(() => sim.gets).toContain(got);
    await expect
      .poll(() =>
        sim.gets.some((g) => g.startsWith('GET /v1/projects/ARI/search?q=') && g.includes('risk')),
      )
      .toBe(true);

    // le marquage de l’instance est en tête de la feuille
    const sheet = page.getByLabel('Fiche projet ARI, une page');
    await expect(
      sheet.locator('.ath-marking__text', { hasText: 'Diffusion restreinte' }),
    ).toBeVisible();

    // santé et état : pastille nommée, état du cycle, chiffres clés, dates, sponsor, chef
    await expect(page.getByText('Santé : À surveiller')).toBeVisible();
    await expect(page.getByText(/État : Développement/)).toBeVisible();
    await expect(page.getByText('37 %')).toBeVisible();
    await expect(page.getByText(/Sponsor : Bruno/)).toBeVisible();
    await expect(page.getByText(/Chef de projet : pm\.dev/)).toBeVisible();

    // météo : axes nommés, commentaire, auteur
    await expect(page.getByText('Périmètre : Attention')).toBeVisible();
    await expect(page.getByText('CDR en bonne voie.')).toBeVisible();
    await expect(page.getByText(/écrite par Pierre le/)).toBeVisible();

    // phases : la phase courante marquée, revue prévue écrite
    const phases = page.locator('.ath-sheet__phases');
    await expect(phases.getByText('Conception')).toBeVisible();
    const current = phases.locator('li[aria-current="step"]');
    await expect(current).toHaveCount(1);
    await expect(current).toContainText('Revue prévue le');

    // risques principaux : les deux ouverts notés en liens, le fermé absent
    const rsk = page.getByRole('link', { name: 'Ouvrir le ticket ARI-RSK-0003' });
    await expect(rsk).toHaveAttribute('href', '/v2/p/ARI/a/ARI-RSK-0003');
    await expect(page.locator('.ath-sheet__risks li', { hasText: 'criticité 20' })).toHaveCount(1);
    await expect(page.getByText('ARI-RSK-0002')).toHaveCount(0);

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('sans niveau de protection dans la session, aucun marquage n’est rendu sur la feuille', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    await stubSheet(page);
    await page.goto(FICHE);
    await expectStart(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Fiche projet imprimable' }),
    ).toBeVisible();
    await expect(page.locator('.ath-sheet__marking')).toHaveCount(0);
    expect(unexpected).toEqual([]);
  });
});

test.describe('Fiche projet imprimable : API réelle (L52)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('la fiche est atteinte depuis la vue d’ensemble et comparée aux réponses de l’API', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as {
      csrf: string;
      protectionLevel?: string;
    };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };

    // les références de l’API réelle
    const kpis = (await (await page.request.get('/v1/projects/ARI/kpis', { headers })).json()) as {
      project: { name: string; managers: string[] };
      progress: { percent: number };
      health: { state: string };
    };
    const meta = (await (await page.request.get('/v1/projects/ARI/meta', { headers })).json()) as {
      plannedStart: string | null;
      plannedEnd: string | null;
      sponsorName: string | null;
    };
    const notes = (await (
      await page.request.get('/v1/projects/ARI/status-notes?limit=1', { headers })
    ).json()) as { schedule: string; scope: string; risk: string; comment: string }[];
    const life = (await (
      await page.request.get('/v1/projects/ARI/lifecycle', { headers })
    ).json()) as { state: { name: string } };
    const risks = (await (
      await page.request.get(
        `/v1/projects/ARI/search?q=${encodeURIComponent('type = risk ORDER BY criticality DESC')}&limit=50&offset=0`,
        { headers },
      )
    ).json()) as {
      hits: { key: string; category: string; risk?: { criticality: number | null } }[];
    };

    // atteinte depuis l’action de l’en-tête de la vue d’ensemble
    await page.goto(OVERVIEW);
    await expectStart(page);
    await page.getByRole('link', { name: 'Fiche imprimable' }).click();
    await expect(page).toHaveURL(new RegExp(`${FICHE}$`));
    await expectStart(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Fiche projet imprimable' }),
    ).toBeVisible();

    // le marquage suit la session (vide en environnement de dev)
    if (session.protectionLevel) {
      await expect(
        page.getByLabel('Fiche projet ARI, une page').locator('.ath-marking__text'),
      ).toHaveText(session.protectionLevel);
    } else {
      await expect(page.locator('.ath-sheet__marking')).toHaveCount(0);
    }

    // santé et état comparés à l’API
    const states: Record<string, string> = {
      ok: 'En bonne santé',
      attention: 'À surveiller',
      critical: 'Critique',
    };
    await expect(page.getByText(`Santé : ${states[kpis.health.state]}`)).toBeVisible();
    await expect(page.getByText(new RegExp(`État : ${life.state.name}`))).toBeVisible();
    await expect(page.getByText(`${kpis.progress.percent} %`)).toBeVisible();
    if (kpis.project.managers.length > 0)
      await expect(
        page.getByText(new RegExp(`Chef de projet : ${kpis.project.managers.join(', ')}`)),
      ).toBeVisible();
    if (meta.sponsorName)
      await expect(page.getByText(new RegExp(`Sponsor : ${meta.sponsorName}`))).toBeVisible();

    // météo : la dernière note de l’API, ou l’état vide nommé
    if (notes.length > 0) {
      const levels: Record<string, string> = {
        ok: 'OK',
        attention: 'Attention',
        critical: 'Critique',
      };
      await expect(page.getByText(`Délai : ${levels[notes[0]!.schedule]}`)).toBeVisible();
      if (notes[0]!.comment) await expect(page.getByText(notes[0]!.comment)).toBeVisible();
    } else {
      await expect(page.getByText('Aucune note de statut écrite.')).toBeVisible();
    }

    // risques principaux : les ouverts notés de l’API, en liens vers leurs fiches
    const open = risks.hits
      .filter((h) => h.category !== 'done' && h.risk?.criticality != null)
      .slice(0, 5);
    if (open.length > 0) {
      for (const r of open)
        await expect(page.getByRole('link', { name: `Ouvrir le ticket ${r.key}` })).toHaveAttribute(
          'href',
          `/v2/p/ARI/a/${r.key}`,
        );
    } else {
      await expect(page.getByText('Aucun risque ouvert noté.')).toBeVisible();
    }

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
