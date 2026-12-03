import { expect, test, type Page, type Route } from '@playwright/test';
import { BASE, STUB, atStep, expectStart, login, stubApi, watchCsp, watchErrors } from './support';

/**
 * Projets (L73, phase L) : l'écran `/projets` — la liste des projets visibles, le filtre, et « Créer un projet »
 * (administrateur) avec l'aperçu d'impact avant validation ; le projet créé s'ouvre. L'entrée « Projets » du rail
 * mène à l'écran.
 *
 * En mode `stub`, l'API est simulée et la création consignée ; en mode `live`, l'écran est lu contre la vraie pile.
 */

const PROJETS = `${BASE}projets`;

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

/** La liste des projets, les gabarits et la création, posés après `stubApi` (la dernière route posée gagne). */
async function stubProjects(page: Page): Promise<{ method: string; url: string; body: unknown }[]> {
  const writes: { method: string; url: string; body: unknown }[] = [];
  let projects = [
    { key: 'ARI', name: 'Ariane' },
    { key: 'SAT1', name: 'Logiciel de vol' },
  ];
  await page.route(/\/v1\/projects(\?.*)?$/, (route) => {
    const request = route.request();
    if (request.method() === 'GET') return json(route, projects);
    const body = request.postDataJSON() as { key: string; name: string };
    writes.push({ method: request.method(), url: new URL(request.url()).pathname, body });
    projects = [...projects, { key: body.key, name: body.name }];
    return json(
      route,
      { key: body.key, name: body.name, trackers: ['REQ'], templateVersion: '1.0' },
      201,
    );
  });
  await page.route(/\/v1\/project-templates$/, (route) =>
    json(route, [
      {
        key: 'spatial',
        name: 'Projet spatial',
        description: '',
        builtin: true,
        modified: false,
        trackers: [{ key: 'REQ' }],
        normative: {},
        parent: null,
        version: '1.0',
        status: 'published',
        versions: ['1.0'],
      },
    ]),
  );
  return writes;
}

test.describe('Projets L73 : API simulée', () => {
  test.skip(!STUB, 'Mode live : la même chose est essayée contre la vraie pile plus bas.');

  test('le rail mène à /projets ; la liste se filtre ; CSP propre', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubProjects(page);
    await page.goto(BASE);
    await expectStart(page);
    await page
      .getByRole('navigation', { name: 'Navigation principale' })
      .getByRole('link', { name: 'Projets' })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Projets' })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/projets');
    const table = page.getByRole('table', { name: 'Projets visibles' });
    await expect(table.getByRole('link', { name: 'Logiciel de vol' })).toHaveAttribute(
      'href',
      '/p/SAT1',
    );
    await atStep(page, 'projets');
    await page.getByRole('searchbox', { name: 'Filtrer les projets' }).fill('ari');
    await expect(table.getByRole('link', { name: 'Logiciel de vol' })).toHaveCount(0);
    await expect(page.getByText('1 projet sur 2')).toBeVisible();
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('créer un projet : aperçu avant validation, POST /v1/projects consigné, le projet s’ouvre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    const writes = await stubProjects(page);
    await page.goto(PROJETS);
    await expectStart(page);
    await page.getByRole('button', { name: 'Créer un projet' }).click();
    const dialog = page.getByRole('dialog', { name: 'Créer un projet' });
    await expect(dialog.getByText('Renseignez la clé et le nom')).toBeVisible();
    await dialog.getByRole('textbox', { name: 'Clé' }).fill('sat2');
    await dialog.getByRole('textbox', { name: 'Nom' }).fill('Satellite 2');
    await dialog.getByRole('button', { name: /Gabarit de projet/ }).click();
    await page.getByRole('option', { name: 'Projet spatial (spatial) · version 1.0' }).click();
    await expect(dialog.getByText('1 tracker créé : REQ.')).toBeVisible();
    await expect(
      dialog.getByText('Le projet « Satellite 2 » (SAT2) sera créé, puis ouvert.'),
    ).toBeVisible();
    await atStep(page, 'projets-creer');
    // la vue d'ensemble du projet ouvert n'est pas simulée ici : les erreurs se relèvent avant la validation
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]).toEqual({
      method: 'POST',
      url: '/v1/projects',
      body: { key: 'SAT2', name: 'Satellite 2', template: 'spatial' },
    });
    await expect.poll(() => new URL(page.url()).pathname).toBe('/p/SAT2');
  });
});

test.describe('Projets L73 : pile réelle', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('l’écran /projets est servi et liste les projets visibles', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, PROJETS);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Projets' })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Projets visibles' })).toBeVisible();
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
