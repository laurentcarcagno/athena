import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubSearch,
  stubTicketMeta,
  watchCsp,
  watchErrors,
} from './support';

/**
 * L'écran Recherche (L34) : `/recherche` (toute l'organisation, motif M-Liste : texte libre, ATQL avec auto-complétion,
 * facettes, recherches enregistrées, liste dense, p95 en pied) et `/p/:p/recherche` (préfiltrée par le projet).
 *
 * En mode `stub`, l'API est simulée dans le navigateur (`stubSearch`) ; en mode `live`, un ticket est créé par l'API sur ARI,
 * retrouvé par la recherche de l'interface (texte libre puis ATQL), une recherche est enregistrée par l'interface et relue
 * par l'API, et le p95 affiché est inférieur à 500 ms.
 */

const SEARCH = `${BASE}recherche`;
const PROJECT_SEARCH = `${BASE}p/ARI/recherche`;

test.describe('Recherche : API simulée (L34)', () => {
  test.skip(!STUB, 'Mode live : la même chose est essayée contre la vraie pile plus bas.');

  test('recherche globale : entrée du rail, texte libre en `?q=`, facettes, p95, tiroir (CSP propre)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    // le tiroir lit le ticket ouvert (fiche, verrou, historique…)
    await stubTicketMeta(page);
    await page.route(/\/v1\/projects\/ARI\/artifacts\/ARI-BUG-0001$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'a1',
          key: 'ARI-BUG-0001',
          trackerKey: 'BUG',
          status: 'open',
          version: 3,
          values: { title: 'Crash au démarrage' },
        }),
      }),
    );
    const sim = await stubSearch(page);
    await page.goto(SEARCH);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Recherche' })).toBeVisible();
    // l'entrée du rail est visible (écran livré)
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Recherche' }),
    ).toBeVisible();
    // la recherche part à vide, les résultats mêlent les projets
    await expect(page.getByRole('row', { name: /ARI-BUG-0001/ })).toBeVisible();
    await expect(page.getByText('Crash au démarrage')).toBeVisible();
    await expect(page.getByText('NOVA-TSK-0007')).toBeVisible();
    expect(sim.queries).toContain('');
    // facettes lues, p95 affiché en pied
    await expect(page.getByRole('button', { name: /Filtrer sur « Ouvert »/ })).toBeVisible();
    expect(sim.facetCalls.some((q) => q.includes('field=status'))).toBe(true);
    await expect(page.getByText(/p95 \d+ ms/)).toBeVisible();
    // texte libre : `?q=` et requête composée (clé, titre, plein texte)
    await page.getByRole('textbox', { name: 'Recherche en texte libre' }).fill('watchdog');
    await page.locator('main#content').getByRole('button', { name: 'Rechercher' }).click();
    await expect(page).toHaveURL(/\/v2\/recherche\?q=watchdog$/);
    await expect
      .poll(() =>
        sim.queries.some((q) => q.includes('text ~ "watchdog"') && q.includes('key ~ "watchdog"')),
      )
      .toBe(true);
    // une facette pose la clause dans `?atql=`
    await page.getByRole('button', { name: /Filtrer sur « Ouvert »/ }).click();
    await expect(page).toHaveURL(/atql=.+status/);
    await expect.poll(() => sim.queries.some((q) => q.includes('status = open'))).toBe(true);
    // une ligne ouvre le tiroir
    await page
      .getByRole('grid', { name: 'Résultats de la recherche' })
      .getByText('ARI-BUG-0001')
      .click();
    await expect(page).toHaveURL(/ticket=ARI-BUG-0001/);
    await expect(page.getByRole('complementary', { name: 'Détail de ARI-BUG-0001' })).toBeVisible();
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('ATQL : auto-complétion au clavier, erreur 422 avec position, recherche enregistrée (POST/DELETE consignés)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubSearch(page);
    await page.goto(`${SEARCH}?atql=`);
    await expectStart(page);
    // auto-complétion : « sta » propose « État », Entrée insère `status`
    const input = page.getByRole('textbox', { name: 'Requête ATQL' });
    await input.click();
    await input.fill('sta');
    const listbox = page.getByRole('listbox');
    await expect(listbox.getByRole('option', { name: /Utiliser « État »/ })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(input).toHaveValue('status');
    // soumission en `?atql=`
    await page.locator('main#content').getByRole('button', { name: 'Rechercher' }).click();
    await expect(page).toHaveURL(/\/v2\/recherche\?atql=status$/);
    // requête invalide : alerte avec le message du serveur et la position
    await input.fill('status =');
    await page.locator('main#content').getByRole('button', { name: 'Rechercher' }).click();
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Valeur attendue (position 8)');
    // recherche enregistrée appliquée par `?filtre=` (requête éclatée en atql + tri)
    await page.goto(`${SEARCH}?filtre=s1`);
    await expect(page).toHaveURL(/atql=status.*tri=-updated/);
    await expect
      .poll(() =>
        sim.urls.some(
          (u) =>
            decodeURIComponent(u).includes('status = "open" ORDER BY updated desc') &&
            u.includes('project=ARI'),
        ),
      )
      .toBe(true);
    // enregistrer la recherche courante : POST consigné, `?filtre=` posé
    await page.getByRole('button', { name: 'Enregistrer la recherche' }).click();
    const dialog = page.getByRole('dialog', { name: 'Enregistrer la recherche' });
    await dialog.getByLabel('Nom de la recherche').fill('Ma recherche L34');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect
      .poll(() => sim.writes.some((w) => w.method === 'POST' && w.url.endsWith('/v1/searches')))
      .toBe(true);
    expect(sim.writes.find((w) => w.url.endsWith('/v1/searches'))?.body).toMatchObject({
      name: 'Ma recherche L34',
    });
    await expect(page).toHaveURL(/filtre=s2/);
    // supprimer : DELETE consigné, `?filtre=` retiré
    await page.getByRole('button', { name: 'Supprimer la recherche' }).click();
    await page
      .getByRole('alertdialog', { name: /Supprimer la recherche/ })
      .getByRole('button', { name: 'Supprimer la recherche' })
      .click();
    await expect
      .poll(() =>
        sim.writes.some((w) => w.method === 'DELETE' && /\/v1\/searches\/s\d+$/.test(w.url)),
      )
      .toBe(true);
    await expect(page).not.toHaveURL(/filtre=/);
    // la requête invalide envoyée volontairement (422) est une erreur de console attendue du navigateur
    const attendues = errors.filter((e) => !e.includes('422') || !e.includes('/v1/search'));
    expect(attendues, `erreurs : ${attendues.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('recherche du projet : préfiltrée par Core_search, facettes bornées au projet', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    const sim = await stubSearch(page, { project: 'ARI' });
    await page.goto(PROJECT_SEARCH);
    await expectStart(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Recherche du projet' }),
    ).toBeVisible();
    await expect(page.getByRole('row', { name: /ARI-BUG-0001/ })).toBeVisible();
    await expect(page.getByText('Crash au démarrage')).toBeVisible();
    await expect.poll(() => sim.queries.some((q) => q.startsWith('[ARI] '))).toBe(true);
    await expect.poll(() => sim.facetCalls.some((q) => q.includes('project=ARI'))).toBe(true);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });
});

test.describe('Recherche : live (L34)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('un ticket créé par l’API est retrouvé par l’interface (texte libre puis ATQL), recherche enregistrée relue par l’API, p95 < 500 ms', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    // crée un ticket par l'API sur ARI/BUG
    const stamp = Date.now();
    const created = await page.request.post('/v1/projects/ARI/trackers/BUG/artifacts', {
      data: { values: { title: `L34 recherche watchdog ${stamp}` } },
      headers,
    });
    expect(
      created.ok(),
      `POST artifacts : ${created.status()} ${await created.text()}`,
    ).toBeTruthy();
    const artifact = (await created.json()) as { key: string };

    // recherche globale en texte libre
    await page.goto(SEARCH);
    await expectStart(page);
    await page.getByRole('textbox', { name: 'Recherche en texte libre' }).fill(`watchdog ${stamp}`);
    await page.locator('main#content').getByRole('button', { name: 'Rechercher' }).click();
    await expect(page).toHaveURL(/q=watchdog/);
    await expect(page.getByText(artifact.key)).toBeVisible();
    // p95 affiché < 500 ms (critère du lot)
    const perf = page.getByText(/p95 (\d+) ms/);
    await expect(perf).toBeVisible();
    const p95 = Number(/p95 (\d+) ms/.exec(await perf.textContent())?.[1]);
    expect(p95, `p95 ${p95} ms`).toBeLessThan(500);

    // la même recherche en ATQL, avec auto-complétion
    await page.goto(`${SEARCH}?atql=`);
    const input = page.getByRole('textbox', { name: 'Requête ATQL' });
    await input.click();
    await input.fill('key ~');
    await expect(page.getByRole('listbox')).toBeVisible();
    await input.fill(`key ~ "${artifact.key}"`);
    await page.locator('main#content').getByRole('button', { name: 'Rechercher' }).click();
    await expect(page.getByText(artifact.key)).toBeVisible();

    // recherche du projet : le ticket y est, préfiltré
    await page.goto(PROJECT_SEARCH);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Recherche du projet' }),
    ).toBeVisible();
    await page.getByRole('textbox', { name: 'Recherche en texte libre' }).fill(`watchdog ${stamp}`);
    await page.locator('main#content').getByRole('button', { name: 'Rechercher' }).click();
    await expect(page.getByText(artifact.key)).toBeVisible();

    // enregistrer la recherche courante, relue par l'API
    await page.getByRole('button', { name: 'Enregistrer la recherche' }).click();
    const dialog = page.getByRole('dialog', { name: 'Enregistrer la recherche' });
    const name = `L34 live ${stamp}`;
    await dialog.getByLabel('Nom de la recherche').fill(name);
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page).toHaveURL(/filtre=/);
    const listed = await page.request.get('/v1/searches');
    expect((await listed.json()) as unknown[]).toEqual(
      expect.arrayContaining([expect.objectContaining({ name, projects: ['ARI'] })]),
    );
    // la ligne du ticket s'ouvre dans le tiroir
    await page.getByText(artifact.key).click();
    await expect(page).toHaveURL(new RegExp(`ticket=${artifact.key.replace('-', '\\-')}`));
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
