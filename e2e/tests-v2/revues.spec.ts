import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubPortfolio,
  stubRevues,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Portefeuille, sections Instantanés et Revues et dossier de revue imprimable (L55, maquette « Portefeuille » de
 * `design/` — boutons « Figer un instantané / Préparer la revue / Exporter en PDF ») : `/portefeuilles/:clé/instantanes`
 * (liste `GET …/snapshots`, détail `?id=` — `GET …/snapshots/:id`, comparaison `?a=&b=` —
 * `GET …/snapshots/compare`, prise `POST …/snapshots`, rétention `PUT …/snapshot-retention`), `/portefeuilles/:clé/revues`
 * (liste `GET …/reviews`, création `POST …/reviews`) et `/portefeuilles/:clé/revues/:id` (dossier `GET …/reviews/:id`,
 * impression par le navigateur, marquage en tête, tenue `PATCH …/reviews/:id`). Lectures réservées aux rôles de
 * pilotage (admin, pm, pmo, director) ; écritures réservées à admin et pmo.
 *
 * En mode `stub`, l'API est simulée (`stubPortfolio` + `stubRevues`, lectures et écritures consignées, session avec
 * un niveau de protection pour le marquage) ; en mode `live`, la page est lue contre la vraie pile (amorçage API :
 * portefeuille créé, projet rattaché, santé forcée entre deux instantanés pour la comparaison, revue créée) et
 * comparée aux réponses de l'API.
 */

const PAGE = `${BASE}portefeuilles/obs`;
const SNAP_REVIEW = '11111111-1111-4111-8111-111111111111';
const SNAP_MANUAL = '22222222-2222-4222-8222-222222222222';
const SNAP_TAKEN = '44444444-4444-4444-8444-444444444444';
const REVIEW_HELD = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const REVIEW_DRAFT = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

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

test.describe('Portefeuille — Instantanés, Revues et dossier imprimable : API simulée (L55)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('la section Instantanés rend la liste, le détail `?id=`, la comparaison `?a=&b=` et la prise — lectures et écritures consignées, CSP propre, zéro appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubRevues(page);
    await page.goto(`${PAGE}/instantanes`);
    await expectStart(page);

    // liste consignées : 3 instantanés, sortes et libellés rendus
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/snapshots');
    await expect(page.getByText('3 instantanés')).toBeVisible();
    const grid = page.getByRole('grid', { name: /Instantanés du portefeuille Observation/ });
    await expect(grid.getByRole('row')).toHaveCount(4); // en-tête + 3
    await expect(grid.getByText('Revue', { exact: true })).toBeVisible();
    await expect(grid.getByText('Manuel', { exact: true })).toBeVisible();
    await expect(grid.getByText('Hebdomadaire', { exact: true })).toBeVisible();
    await expect(grid.getByText('2026-W48')).toBeVisible();
    await expect(grid.getByText('Avant comité')).toBeVisible();

    // détail dans l’adresse : `?id=` relit `…/snapshots/:id`, lignes figées et totaux
    await page.goto(`${PAGE}/instantanes?id=${SNAP_REVIEW}`);
    await expectStart(page);
    await expect.poll(() => sim.gets).toContain(`GET /v1/portfolios/obs/snapshots/${SNAP_REVIEW}`);
    const detail = page.getByRole('grid', {
      name: /Projets figés dans l’instantané du portefeuille/,
    });
    await expect(detail.getByRole('row')).toHaveCount(6); // en-tête + 5 lignes
    await expect(page.getByText(/5 projets ·/)).toBeVisible();
    await expect(page.getByText(/avancement 72 %/)).toBeVisible();
    await expect(detail.getByText('À surveiller')).toBeVisible(); // SAT1 forcée
    await expect(detail.getByText('En difficulté')).toBeVisible(); // CRY1

    // comparaison dans l’adresse : `?a=&b=` relit `…/snapshots/compare`, écarts rendus (inchangés exclus)
    await page.goto(`${PAGE}/instantanes?a=${SNAP_MANUAL}&b=${SNAP_REVIEW}`);
    await expectStart(page);
    await expect
      .poll(() =>
        sim.gets.includes(
          `GET /v1/portfolios/obs/snapshots/compare?a=${SNAP_MANUAL}&b=${SNAP_REVIEW}`,
        ),
      )
      .toBe(true);
    const cmp = page.getByRole('grid', { name: 'Écarts entre deux instantanés' });
    await expect(cmp.getByRole('row')).toHaveCount(4); // en-tête + SAT1 + CRY1 + BSP1 (SOL1 inchangé exclu)
    const sat1 = cmp.getByRole('row', { name: /SAT1/ });
    await expect(sat1.getByText('Nominal → À surveiller')).toBeVisible();
    await expect(sat1.locator('text=/30 juin 2027/')).toBeVisible(); // fin prévue de → à
    const bsp1 = cmp.getByRole('row', { name: /BSP1/ });
    await expect(bsp1.getByText('retiré')).toBeVisible();
    await expect(cmp.getByText('SOL1')).toHaveCount(0);

    // « Figer un instantané » (admin) : POST consigné, navigation vers l’instantané créé
    await page.goto(`${PAGE}/instantanes`);
    await expectStart(page);
    await page.getByRole('button', { name: 'Figer un instantané' }).click();
    await expect.poll(() => sim.writes).toContain('POST /v1/portfolios/obs/snapshots');
    await expect(page).toHaveURL(new RegExp(`instantanes\\?id=${SNAP_TAKEN}$`));

    // la rétention se règle en modale (préremplie du réglage de l’organisation), PUT consigné
    await page.goto(`${PAGE}/instantanes`);
    await expectStart(page);
    await page.getByRole('button', { name: 'Rétention…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Rétention des instantanés' });
    await expect(dialog.getByLabel('Semaines (périodiques et manuels)')).toHaveValue('12');
    await expect(dialog.getByLabel('Mois (instantanés de revue)')).toHaveValue('120');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect.poll(() => sim.writes).toContain('PUT /v1/portfolios/obs/snapshot-retention');

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('la section Revues rend la liste, « Préparer la revue » poste et ouvre le dossier ; le dossier s’imprime avec le marquage', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubPortfolio(page);
    const sim = await stubRevues(page);
    await stubSessionWithMarking(page, 'Diffusion restreinte');

    // liste des revues
    await page.goto(`${PAGE}/revues`);
    await expectStart(page);
    await expect.poll(() => sim.gets).toContain('GET /v1/portfolios/obs/reviews');
    await expect(page.getByText('2 revues')).toBeVisible();
    const grid = page.getByRole('grid', { name: /Revues du portefeuille Observation/ });
    await expect(grid.getByRole('row')).toHaveCount(3); // en-tête + 2
    await expect(grid.getByText('Tenue', { exact: true })).toBeVisible();
    await expect(grid.getByText('Brouillon', { exact: true })).toBeVisible();
    await expect(grid.getByText('CDR tenue : go avec réserves sur SAT1.')).toBeVisible();

    // « Préparer la revue » : modale, POST consigné, navigation vers le dossier créé
    await page.getByRole('button', { name: 'Préparer la revue' }).click();
    const dialog = page.getByRole('dialog', { name: 'Préparer une revue' });
    await dialog.getByLabel('Date de tenue (AAAA-MM-JJ)').fill('2027-01-15');
    await dialog.getByLabel('Compte rendu (facultatif)').fill('CR saisi');
    await dialog.getByRole('button', { name: 'Préparer la revue' }).click();
    await expect.poll(() => sim.writes).toContain('POST /v1/portfolios/obs/reviews');
    await expect(page).toHaveURL(new RegExp(`revues/${REVIEW_DRAFT}$`));
    await expectStart(page);

    // le dossier : lecture consignées, compte rendu, tuiles, tableau figé, projet en difficulté, marquage, PDF
    await expect.poll(() => sim.gets).toContain(`GET /v1/portfolios/obs/reviews/${REVIEW_DRAFT}`);
    const article = page.getByLabel(/Dossier de revue du portefeuille Observation/);
    await expect(article).toBeVisible();
    await expect(
      article.locator('.ath-marking__text', { hasText: 'Diffusion restreinte' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Exporter en PDF' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Retour aux revues' })).toHaveAttribute(
      'href',
      '/v2/portefeuilles/obs/revues',
    );
    await expect(article.getByText('Brouillon')).toBeVisible();
    await expect(article.getByText(/Préparée par Pierre/)).toBeVisible();
    await expect(
      article.getByRole('table', { name: /Tableau de santé figé/ }).getByRole('row'),
    ).toHaveCount(6);
    await expect(article.getByText(/Projet en difficulté : CRY1/)).toBeVisible();
    // le brouillon se marque comme tenue : PATCH consigné
    await page.getByRole('button', { name: 'Marquer comme tenue' }).click();
    await expect
      .poll(() => sim.writes)
      .toContain(`PATCH /v1/portfolios/obs/reviews/${REVIEW_DRAFT}`);

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('un rôle finance seul voit les sections « réservées » sans appeler ces lectures', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    const simP = await stubPortfolio(page);
    const sim = await stubRevues(page);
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
    await page.goto(`${PAGE}/instantanes`);
    await expectStart(page);
    await expect(page.getByText(/Réservé aux rôles de pilotage/)).toBeVisible();
    await page.goto(`${PAGE}/revues`);
    await expectStart(page);
    await expect(page.getByText(/Réservé aux rôles de pilotage/)).toBeVisible();
    await page.goto(`${PAGE}/revues/${REVIEW_HELD}`);
    await expectStart(page);
    await expect(page.getByText(/Réservé aux rôles de pilotage/)).toBeVisible();
    await expect.poll(() => simP.gets).toContain('GET /v1/portfolios/obs');
    expect(sim.gets.some((g) => g.includes('/snapshots'))).toBe(false);
    expect(sim.gets.some((g) => g.includes('/reviews'))).toBe(false);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });
});

test.describe('Portefeuille — Instantanés, Revues et dossier imprimable : API réelle (L55)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  const KEY = 'l55-e2e';
  const PROJECT = 'ARI';

  // Nettoyage de l'amorçage quoi qu'il arrive : le portefeuille est supprimé (le projet ARI appartient au jeu de démonstration).
  test.afterEach(async ({ page }) => {
    if (STUB) return;
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    await page.request.delete(`/v1/portfolios/${KEY}`, { headers }).catch(() => undefined);
    // la santé forcée posée sur ARI est retirée (note remise à zéro)
    await page.request
      .put(`/v1/portfolios/${KEY}/projects/${PROJECT}`, { data: {}, headers })
      .catch(() => undefined);
  });

  test('instantanés, comparaison, rétention, revue et dossier sont lus contre la vraie pile et comparés aux réponses de l’API', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };

    // Amorçage par l'API (admin.dev) : portefeuille créé, projet ARI rattaché (amorçage idempotent).
    await page.request.delete(`/v1/portfolios/${KEY}`, { headers }).catch(() => undefined);
    const created = await page.request.post('/v1/portfolios', {
      data: { key: KEY, name: 'L55 e2e' },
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

    // Deux instantanés manuels, avec une santé forcée différente entre les deux (écart de comparaison).
    const snapA = (await (
      await page.request.post(`/v1/portfolios/${KEY}/snapshots`, {
        data: { kind: 'manual', label: 'Avant' },
        headers,
      })
    ).json()) as { id: string };
    const forced = await page.request.put(`/v1/portfolios/${KEY}/projects/${PROJECT}`, {
      data: { health: 'attention', note: 'Forcée pour le test L55' },
      headers,
    });
    expect(
      forced.ok(),
      `PUT santé forcée : ${forced.status()} ${await forced.text()}`,
    ).toBeTruthy();
    const snapB = (await (
      await page.request.post(`/v1/portfolios/${KEY}/snapshots`, {
        data: { kind: 'manual', label: 'Après' },
        headers,
      })
    ).json()) as { id: string };
    expect(snapA.id).not.toBe(snapB.id);
    // Rétention propre au portefeuille.
    const ret = await page.request.put(`/v1/portfolios/${KEY}/snapshot-retention`, {
      data: { weeks: 26, reviewMonths: 60 },
      headers,
    });
    expect(ret.ok(), `PUT …/snapshot-retention : ${ret.status()} ${await ret.text()}`).toBeTruthy();
    // Une revue (qui fige aussi un instantané « revue »).
    const today = new Date().toISOString().slice(0, 10);
    const review = (await (
      await page.request.post(`/v1/portfolios/${KEY}/reviews`, {
        data: { heldOn: today, summary: 'Revue L55 e2e' },
        headers,
      })
    ).json()) as { id: string; state: string; snapshotId: string };
    expect(review.id).toBeTruthy();

    // Les références de l'API réelle.
    const list = (await (
      await page.request.get(`/v1/portfolios/${KEY}/snapshots`, { headers })
    ).json()) as { id: string; label: string; kind: string }[];
    const detailB = (await (
      await page.request.get(`/v1/portfolios/${KEY}/snapshots/${snapB.id}`, { headers })
    ).json()) as { lines: { key: string; health: string }[]; totals: { projects: number } };
    const cmp = (await (
      await page.request.get(
        `/v1/portfolios/${KEY}/snapshots/compare?a=${snapA.id}&b=${snapB.id}`,
        { headers },
      )
    ).json()) as {
      changes: {
        key: string;
        change: string;
        health: { from: string | null; to: string | null };
      }[];
    };
    const reviews = (await (
      await page.request.get(`/v1/portfolios/${KEY}/reviews`, { headers })
    ).json()) as { id: string; heldOn: string; state: string }[];
    const dossier = (await (
      await page.request.get(`/v1/portfolios/${KEY}/reviews/${review.id}`, { headers })
    ).json()) as {
      review: { id: string; state: string; summary: string };
      portfolio: { key: string; name: string };
      snapshot: { lines: { key: string }[]; totals: { projects: number } };
    };
    expect(list.map((s) => s.id)).toContain(snapB.id);
    expect(cmp.changes.find((c) => c.key === PROJECT)?.health.to).toBe('attention'); // la santé forcée entre les deux
    expect(reviews.map((r) => r.id)).toContain(review.id);
    expect(dossier.review.id).toBe(review.id);

    // Section Instantanés : la liste de l'API, le détail `?id=`, la comparaison `?a=&b=`.
    await page.goto(`${BASE}portefeuilles/${KEY}/instantanes`);
    await expectStart(page);
    await expect(page.getByText(new RegExp(`${list.length} instantané`))).toBeVisible();
    const grid = page.getByRole('grid', { name: /Instantanés du portefeuille/ });
    await expect(grid.getByRole('row')).toHaveCount(list.length + 1);
    await expect(grid.getByRole('row', { name: /Après/ })).toBeVisible();

    await page.goto(`${BASE}portefeuilles/${KEY}/instantanes?id=${snapB.id}`);
    await expectStart(page);
    const detail = page.getByRole('grid', {
      name: /Projets figés dans l’instantané du portefeuille/,
    });
    await expect(detail.getByRole('row')).toHaveCount(detailB.lines.length + 1);
    await expect(page.getByText(new RegExp(`${detailB.totals.projects} projets`))).toBeVisible();

    await page.goto(`${BASE}portefeuilles/${KEY}/instantanes?a=${snapA.id}&b=${snapB.id}`);
    await expectStart(page);
    const cmpGrid = page.getByRole('grid', { name: 'Écarts entre deux instantanés' });
    const changed = cmp.changes.filter((c) => c.change !== 'same');
    await expect(cmpGrid.getByRole('row')).toHaveCount(changed.length + 1);
    const ari = cmpGrid.getByRole('row', { name: new RegExp(PROJECT) });
    await expect(ari.getByText(/→ À surveiller|→ En difficulté/)).toBeVisible(); // la santé a changé

    // Section Revues : la liste de l'API, le dossier de la revue créée, comparé à l'API.
    await page.goto(`${BASE}portefeuilles/${KEY}/revues`);
    await expectStart(page);
    const rgrid = page.getByRole('grid', { name: /Revues du portefeuille/ });
    await expect(rgrid.getByRole('row')).toHaveCount(reviews.length + 1);
    await expect(rgrid.getByRole('row', { name: /Revue L55 e2e/ })).toBeVisible(); // la revue créée

    await page.goto(`${BASE}portefeuilles/${KEY}/revues/${review.id}`);
    await expectStart(page);
    const article = page.getByLabel(
      new RegExp(`Dossier de revue du portefeuille ${dossier.portfolio.name}`),
    );
    await expect(article).toBeVisible();
    await expect(page.getByRole('button', { name: 'Exporter en PDF' })).toBeVisible();
    await expect(article.getByText(dossier.review.summary)).toBeVisible(); // le compte rendu de l'API
    await expect(
      article.getByRole('table', { name: /Tableau de santé figé/ }).getByRole('row'),
    ).toHaveCount(dossier.snapshot.lines.length + 1);
    // le marquage suit la session (vide en environnement de dev)
    const sessionFull = (await (await page.request.get('/auth/session')).json()) as {
      protectionLevel?: string;
    };
    if (sessionFull.protectionLevel)
      await expect(article.locator('.ath-marking__text')).toHaveText(sessionFull.protectionLevel);
    else await expect(page.locator('.ath-dossier__marking')).toHaveCount(0);

    // Le brouillon se marque comme tenue par l'API, puis n'est plus modifiable (409).
    const held = await page.request.patch(`/v1/portfolios/${KEY}/reviews/${review.id}`, {
      data: { state: 'held' },
      headers,
    });
    expect(held.ok(), `PATCH tenue : ${held.status()} ${await held.text()}`).toBeTruthy();
    const again = await page.request.patch(`/v1/portfolios/${KEY}/reviews/${review.id}`, {
      data: { summary: 'non' },
      headers,
    });
    expect(again.status(), 'une revue tenue n’est plus modifiable (409)').toBe(409);

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
