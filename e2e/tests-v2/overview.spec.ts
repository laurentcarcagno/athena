import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubOverview,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Vue d'ensemble du projet (L41, maquette Main) : `/p/:p` rend l'en-tête du projet (clé, nom, santé), la méta (dates
 * prévues, sponsor, membres, modules actifs, description), la note de statut (météo, écriture par le chef de projet),
 * le bento — quatre cartes KPI, avancement par tracker, activité récente, « à traiter par moi », jalons à venir — puis le
 * moteur de tableaux de bord du projet (L35).
 *
 * En mode `stub`, l'API est simulée dans le navigateur (`stubOverview`, écriture de note consignée) ; en mode `live`, la
 * page est lue contre la vraie pile et une note de statut est écrite par l'interface, relue par l'API, puis la page est
 * relue (la dernière note fait foi).
 */

const OVERVIEW = `${BASE}p/ARI`;

test.describe('Vue d’ensemble du projet : API simulée (L41)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('en-tête, méta, note de statut, bento complet, moteur dessous — CSP propre, aucun appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubOverview(page);
    await page.goto(OVERVIEW);
    await expectStart(page);

    // en-tête : clé + nom du projet + santé
    await expect(page.getByRole('heading', { level: 1, name: 'Ariane' })).toBeVisible();
    await expect(page.locator('#content .ath-key', { hasText: 'ARI' }).first()).toBeVisible();
    await expect(page.getByText('Santé : À surveiller')).toBeVisible();
    // méta : dates, sponsor, membres, modules actifs, description
    await expect(page.getByText(/^Dates prévues : du .+ au .+$/)).toBeVisible();
    await expect(page.getByText(/Sponsor : Bruno/)).toBeVisible();
    await expect(page.getByText(/18 membres/)).toBeVisible();
    await expect(page.getByText(/Modules actifs :/)).toBeVisible();
    await expect(page.getByText(/Logiciel de vol du satellite d’observation\./)).toBeVisible();
    // note de statut : axes en pastilles + commentaire
    await expect(page.getByText('Délai : OK')).toBeVisible();
    await expect(page.getByText('Périmètre : Attention')).toBeVisible();
    await expect(page.getByText('CDR en bonne voie.')).toBeVisible();
    // bento : 4 KPI
    await expect(
      page.locator('.ath-card__kpi-label', { hasText: 'Avancement' }).first(),
    ).toBeVisible();
    await expect(page.locator('.ath-card__kpi-value', { hasText: '37 %' }).first()).toBeVisible();
    await expect(page.locator('.ath-card__kpi-label', { hasText: 'En retard' })).toBeVisible();
    await expect(
      page.locator('.ath-card__kpi-label', { hasText: 'Tickets bloqués' }),
    ).toBeVisible();
    await expect(page.getByText(/V2\.0 · J-/)).toBeVisible();
    // avancement par tracker : deux lignes avec barres empilées et compteurs
    const trackers = page.locator('.ath-overview__card', { hasText: 'Avancement par tracker' });
    await expect(trackers.getByRole('link', { name: 'Exigences logicielles' })).toBeVisible();
    await expect(trackers.getByRole('link', { name: 'Anomalies' })).toBeVisible();
    await expect(trackers.getByText('156 ouverts sur 412')).toBeVisible();
    // activité récente
    await expect(
      page.getByText(/Alice a passé ARI-SYS-0012 de « En cours » à « Validé »/),
    ).toBeVisible();
    await expect(page.getByText(/Bruno a ouvert ARI-SPR-0057/)).toBeVisible();
    // à traiter par moi
    await expect(
      page.getByRole('link', {
        name: /Ouvrir ARI-REQ-0042 : Délai de reprise après reset watchdog/,
      }),
    ).toBeVisible();
    // jalons
    await expect(page.locator('.ath-overview__milestone-name', { hasText: 'V2.0' })).toBeVisible();
    // le moteur de tableaux de bord est monté dessous (sa barre d'outils « Organiser »)
    await expect(page.locator('.ath-dashboard__organize').first()).toBeVisible();
    expect(sim.gets.some((g) => g === 'GET /v1/projects/ARI/kpis')).toBe(true);
    expect(sim.gets.some((g) => g === 'GET /v1/projects/ARI/overview')).toBe(true);
    expect(sim.gets.some((g) => g.startsWith('GET /v1/projects/ARI/search'))).toBe(true);

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('le chef de projet écrit une note de statut : POST consigné, toast, la note devient la dernière', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubOverview(page);
    await page.goto(OVERVIEW);
    await expectStart(page);
    await page.getByRole('button', { name: 'Écrire une note de statut' }).click();
    const dialog = page.getByRole('dialog', { name: 'Nouvelle note de statut' });
    // axe « Risque » passé à « Critique »
    await dialog.getByRole('button', { name: /Risque/ }).click();
    await page.getByRole('option', { name: 'Critique' }).click();
    await dialog.getByLabel('Commentaire').fill('Risque de dérive du banc.');
    await dialog.getByRole('button', { name: 'Publier la note' }).click();
    await expect(page.getByText('Note de statut publiée.')).toBeVisible();
    expect(
      sim.writes.some(
        (w) =>
          w.method === 'POST' &&
          w.url.includes('/v1/projects/ARI/status-notes') &&
          (w.body as { risk: string }).risk === 'critical' &&
          (w.body as { comment: string }).comment === 'Risque de dérive du banc.',
      ),
    ).toBe(true);
    // la liste est relue : la nouvelle note fait foi (première affichée)
    await expect(page.getByText('Risque : Critique')).toBeVisible();
    await expect(page.getByText('Risque de dérive du banc.')).toBeVisible();
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Vue d’ensemble du projet : live (L41)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('la page est lue contre la vraie pile ; une note de statut écrite par l’interface est relue par l’API', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };

    await page.goto(OVERVIEW);
    await expectStart(page);
    // en-tête : le nom du projet vient des KPI de la vraie pile
    await expect(page.getByRole('heading', { level: 1, name: 'Ariane' })).toBeVisible();
    // le bento rend ses sections (états éventuellement vides selon l’amorçage, mais nommés)
    await expect(page.getByRole('heading', { name: 'Avancement par tracker' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Activité récente' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /À traiter par moi/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Jalons à venir' })).toBeVisible();
    // le moteur de tableaux de bord est dessous (sa barre d'outils « Organiser »)
    await expect(page.locator('.ath-dashboard__organize').first()).toBeVisible();

    // note de statut écrite par l'interface (admin), relue par l'API
    const before = (await (
      await page.request.get('/v1/projects/ARI/status-notes?limit=20', { headers })
    ).json()) as unknown[];
    const comment = `Note e2e L41 ${Date.now()}`;
    await page.getByRole('button', { name: 'Écrire une note de statut' }).click();
    const dialog = page.getByRole('dialog', { name: 'Nouvelle note de statut' });
    await dialog.getByLabel('Commentaire').fill(comment);
    await dialog.getByRole('button', { name: 'Publier la note' }).click();
    await expect(page.getByText('Note de statut publiée.')).toBeVisible();
    const after = (await (
      await page.request.get('/v1/projects/ARI/status-notes?limit=20', { headers })
    ).json()) as {
      id: string;
      comment: string;
    }[];
    const made = after.find((n) => n.comment === comment);
    expect(after.length, `notes avant ${before.length}, après ${after.length}`).toBe(
      before.length + 1,
    );
    expect(made, 'note écrite retrouvée par GET status-notes').toBeTruthy();
    // la page relue affiche la dernière note (celle qui fait foi)
    await page.reload();
    await expectStart(page);
    await expect(page.getByText(made!.comment)).toBeVisible();

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
