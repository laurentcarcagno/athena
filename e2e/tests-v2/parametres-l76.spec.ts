import { expect, test, type Page, type Route } from '@playwright/test';
import { BASE, STUB, atStep, expectStart, login, stubApi, watchCsp, watchErrors } from './support';

/**
 * Types de lien et règles de couverture du projet (L76, phase L) : Paramètres du projet, sections Types de lien
 * (`GET/POST /v1/projects/:p/link-types`) et Règles de couverture (`GET …/coverage`, `POST/PUT/DELETE
 * …/coverage-rules[/:key]`, administrateur). Chaque écriture passe par un aperçu d'impact avant « Valider ».
 *
 * En mode `stub`, l'API est simulée et les écritures consignées ; en mode `live`, les sections sont lues contre la
 * vraie pile, sans écriture.
 */

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

type Write = { method: string; url: string; body: unknown };

const rule = (key: string, scope: string, extra: Record<string, unknown> = {}) => ({
  key,
  scope,
  name: `Règle ${key}`,
  fromTracker: 'SRS',
  linkType: 'teste_par',
  direction: 'any',
  minCount: 1,
  statuses: [],
  threshold: { target: 100 },
  total: 0,
  covered: 0,
  rate: null,
  level: 'none',
  suspect: 0,
  gaps: [],
  atql: { total: '', gaps: '', suspect: '' },
  error: null,
  ...extra,
});

/** Types de lien, règles du projet et de l'organisation du projet ARI, écritures consignées (après `stubApi`). */
async function stubL76(page: Page): Promise<Write[]> {
  const writes: Write[] = [];
  const record = (route: Route) => {
    const request = route.request();
    writes.push({
      method: request.method(),
      url: new URL(request.url()).pathname,
      body: request.postData() === null ? null : (request.postDataJSON() as unknown),
    });
  };
  await page.route(/\/v1\/projects\/ARI\/link-types$/, (route) => {
    if (route.request().method() === 'POST') {
      record(route);
      return json(route, { created: true }, 201);
    }
    return json(route, [
      {
        key: 'parent',
        outwardLabel: 'est parent de',
        inwardLabel: 'est enfant de',
        hierarchical: true,
        ordered: false,
        scope: 'organization',
      },
      {
        key: 'teste_par',
        outwardLabel: 'est testé par',
        inwardLabel: 'teste',
        hierarchical: false,
        ordered: false,
        scope: 'project',
      },
    ]);
  });
  await page.route(/\/v1\/projects\/ARI\/coverage$/, (route) =>
    json(route, [
      rule('exig-testees', 'project', { threshold: { target: 90, warning: 70 } }),
      rule('risques', 'organization', { name: 'Risques couverts' }),
    ]),
  );
  await page.route(/\/v1\/coverage-rules$/, (route) =>
    json(route, [rule('risques', 'organization', { name: 'Risques couverts' })]),
  );
  await page.route(/\/v1\/projects\/ARI\/coverage-rules(\/[^/]+)?$/, (route) => {
    record(route);
    return route.request().method() === 'DELETE'
      ? route.fulfill({ status: 204 })
      : json(route, { key: 'x' });
  });
  return writes;
}

test.describe('Types de lien et règles de couverture L76 : API simulée', () => {
  test.skip(!STUB, 'Mode live : les sections sont lues contre la vraie pile plus bas.');

  test('Types de lien : portée de chaque type, création qui remplace un type de l’organisation ; CSP propre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const writes = await stubL76(page);
    await page.goto(`${BASE}p/ARI/parametres/types-de-lien`);
    await expectStart(page);
    const table = page.getByRole('table', { name: 'Types de lien du projet ARI' });
    await expect(table.getByRole('row')).toHaveCount(3);
    await page.getByRole('button', { name: 'Créer un type de lien' }).click();
    const dialog = page.getByRole('dialog', { name: 'Créer un type de lien' });
    await dialog.getByRole('textbox', { name: 'Clé' }).fill('parent');
    await dialog.getByRole('textbox', { name: 'Libellé sortant' }).fill('contient');
    await dialog.getByRole('textbox', { name: 'Libellé entrant' }).fill('fait partie de');
    await expect(
      dialog.getByText(
        'Il remplace, dans ce projet, le type parent de l’organisation (« est parent de »).',
      ),
    ).toBeVisible();
    await atStep(page, 'parametres-types-de-lien');
    expect(writes).toHaveLength(0);
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]).toEqual({
      method: 'POST',
      url: '/v1/projects/ARI/link-types',
      body: {
        key: 'parent',
        outwardLabel: 'contient',
        inwardLabel: 'fait partie de',
        hierarchical: false,
      },
    });
    await expect(page.getByText('Type de lien parent créé dans le projet ARI.')).toBeVisible();
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('Règles de couverture : modifier une règle du projet (PUT), puis la supprimer avec confirmation (DELETE)', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    const writes = await stubL76(page);
    await page.goto(`${BASE}p/ARI/parametres/regles-de-couverture`);
    await expectStart(page);
    const table = page.getByRole('table', { name: 'Règles de couverture du projet ARI' });
    await expect(table.getByText('reprise de l’organisation')).toBeVisible();
    await table.getByRole('button', { name: 'Modifier la règle exig-testees' }).click();
    const dialog = page.getByRole('dialog', { name: 'Modifier la règle exig-testees' });
    await dialog.getByRole('textbox', { name: 'Objectif (%)' }).fill('95');
    await expect(dialog.getByText(/La règle exig-testees devient/)).toBeVisible();
    await atStep(page, 'parametres-regle-couverture');
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]).toMatchObject({
      method: 'PUT',
      url: '/v1/projects/ARI/coverage-rules/exig-testees',
      body: { threshold: { target: 95, warning: 70 } },
    });
    await table.getByRole('button', { name: 'Supprimer la règle exig-testees' }).click();
    const confirm = page.getByRole('alertdialog', { name: 'Supprimer la règle exig-testees' });
    await expect(
      confirm.getByText('Aucune règle de l’organisation ne prend sa place.'),
    ).toBeVisible();
    await confirm.getByRole('button', { name: 'Supprimer' }).click();
    await expect.poll(() => writes.length).toBe(2);
    expect(writes[1]).toEqual({
      method: 'DELETE',
      url: '/v1/projects/ARI/coverage-rules/exig-testees',
      body: null,
    });
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });
});

test.describe('Types de lien et règles de couverture L76 : pile réelle', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('les deux sections se lisent ; l’administrateur voit les deux boutons de création', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, `${BASE}p/ARI/parametres/types-de-lien`);
    await expectStart(page);
    await expect(page.getByRole('table', { name: 'Types de lien du projet ARI' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Créer un type de lien' })).toBeVisible();
    await page.goto(`${BASE}p/ARI/parametres/regles-de-couverture`);
    await expectStart(page);
    await expect(
      page.getByRole('heading', { level: 2, name: 'Règles de couverture' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Créer une règle' })).toBeVisible();
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
