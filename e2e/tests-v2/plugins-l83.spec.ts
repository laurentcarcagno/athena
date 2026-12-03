import { expect, test, type Page, type Route } from '@playwright/test';
import {
  BASE,
  STUB,
  atStep,
  expectStart,
  login,
  stubApi,
  stubDashboard,
  stubL66Settings,
  stubSearch,
  stubTicketMeta,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Extensions des plugins (L83, phase L) : les cartes des plugins sous le tableau de bord de Mon travail (`GET /v1/widgets`,
 * puis `GET /v1/plugins/:id/widgets/:nom` par carte, modèle rendu par l'interface), l'« Action de plugin » de la fiche ticket
 * (`POST /v1/plugins/:id/actions/:nom`) et « Appeler un connecteur » dans les Intégrations du projet
 * (`POST /v1/projects/:p/plugins/:id/connectors/:nom`). En mode `stub`, les écritures sont consignées ; en mode `live`, la
 * liste des cartes est lue et les deux fenêtres s'ouvrent, sans écriture.
 */

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const WIDGETS = [{ plugin: 'com.ex.qualite', name: 'defauts', title: 'Qualité · défauts' }];

/** Une carte déclarée, son modèle `table` ; lectures consignées. */
async function stubPluginCards(page: Page): Promise<string[]> {
  const gets: string[] = [];
  await page.route('**/v1/widgets', (route) => json(route, WIDGETS));
  await page.route(/\/v1\/plugins\/com\.ex\.qualite\/widgets\/defauts(\?.*)?$/, (route) => {
    const url = new URL(route.request().url());
    gets.push(`GET ${url.pathname}${url.search}`);
    return json(route, {
      model: {
        title: 'Défauts ouverts',
        columns: ['Clé', 'Gravité'],
        rows: [['ARI-BUG-0001', 'majeure']],
      },
    });
  });
  return gets;
}

/** La fiche `ARI-BUG-0001` en lecture : tracker BUG minimal et ticket en version 3. */
async function stubBugTicket(page: Page): Promise<void> {
  await stubTicketMeta(page);
  await page.route(/\/v1\/projects\/ARI\/trackers\/BUG$/, (route) =>
    json(route, {
      key: 'BUG',
      name: 'Anomalies',
      typeKey: 'bug',
      fields: [
        {
          id: '1',
          key: 'title',
          label: 'Titre',
          type: 'text',
          config: {},
          required: true,
          semanticRole: 'title',
        },
      ],
      statuses: [{ id: 's0', key: 'open', name: 'Ouvert', category: 'todo', color: 'blue' }],
      transitions: [],
    }),
  );
  await page.route(/\/v1\/projects\/ARI\/artifacts\/ARI-BUG-0001$/, (route) =>
    json(route, {
      id: 'a1',
      key: 'ARI-BUG-0001',
      trackerKey: 'BUG',
      status: 'open',
      version: 3,
      values: { title: 'Crash au démarrage' },
    }),
  );
}

test.describe('Plugins L83 : API simulée', () => {
  test.skip(!STUB, 'Mode live : plus bas.');

  test('Mon travail : la carte du plugin est lue et rendue en tableau ; CSP propre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubTicketMeta(page);
    await stubDashboard(page);
    await stubSearch(page);
    const gets = await stubPluginCards(page);
    await page.goto(BASE);
    await expectStart(page);
    const section = page.getByRole('region', { name: 'Cartes des plugins' });
    const table = section.getByRole('table', { name: 'Défauts ouverts' });
    await expect(table.getByRole('cell', { name: 'ARI-BUG-0001' })).toBeVisible();
    await expect(section.getByText('Plugin com.ex.qualite')).toBeVisible();
    await atStep(page, 'plugins-cartes');
    expect(gets).toEqual(['GET /v1/plugins/com.ex.qualite/widgets/defauts']);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('fiche : « Action de plugin », aperçu, POST { key, version } consigné, résultat rendu', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubBugTicket(page);
    await stubPluginCards(page);
    const writes: string[] = [];
    await page.route(/\/v1\/plugins\/com\.ex\.qualite\/actions\/relancer$/, (route) => {
      writes.push(`POST ${new URL(route.request().url()).pathname} ${route.request().postData()}`);
      return json(route, { result: { statut: 'relancé', tickets: 1 } });
    });
    await page.goto(`${BASE}p/ARI/a/ARI-BUG-0001`);
    await expectStart(page);
    await page.getByRole('button', { name: 'Action de plugin' }).click();
    const dialog = page.getByRole('dialog', { name: 'Action de plugin sur ARI-BUG-0001' });
    await expect(
      dialog.getByText('Plugins qui déclarent une carte : com.ex.qualite.'),
    ).toBeVisible();
    await dialog.getByLabel('Identifiant du plugin').fill('com.ex.qualite');
    await dialog.getByLabel('Nom de l’action').fill('relancer');
    await expect(dialog.getByRole('status')).toHaveText(
      'L’action « relancer » du plugin com.ex.qualite reçoit la clé ARI-BUG-0001 et la version 3, jamais les valeurs du ticket.',
    );
    await atStep(page, 'plugin-action');
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect(dialog.getByText('relancé')).toBeVisible();
    expect(writes).toEqual([
      'POST /v1/plugins/com.ex.qualite/actions/relancer {"key":"ARI-BUG-0001","version":3}',
    ]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('Intégrations : « Appeler un connecteur », JSON contrôlé, POST { payload } consigné, tickets créés liés', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubL66Settings(page);
    await stubPluginCards(page);
    const writes: string[] = [];
    await page.route(
      /\/v1\/projects\/ARI\/plugins\/com\.ex\.qualite\/connectors\/import$/,
      (route) => {
        writes.push(
          `POST ${new URL(route.request().url()).pathname} ${route.request().postData()}`,
        );
        return json(route, { created: ['ARI-BUG-0101', 'ARI-BUG-0102'] });
      },
    );
    await page.goto(`${BASE}p/ARI/parametres/integrations`);
    await expectStart(page);
    await expect(
      page.getByRole('heading', { level: 3, name: 'Connecteurs de plugins' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Appeler un connecteur' }).click();
    const dialog = page.getByRole('dialog', { name: 'Appeler un connecteur' });
    await dialog.getByLabel('Identifiant du plugin').fill('com.ex.qualite');
    await dialog.getByLabel('Nom du connecteur').fill('import');
    const payload = dialog.getByLabel('Charge externe (JSON)');
    await payload.fill('{"items": [');
    await expect(dialog.getByText('Ce n’est pas un JSON valide.')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Valider' })).toBeDisabled();
    await payload.fill('{"items": [1, 2]}');
    await expect(dialog.getByRole('status')).toContainText('sont créés dans ARI');
    await atStep(page, 'plugin-connecteur');
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect(dialog.getByRole('link', { name: 'ARI-BUG-0101' })).toHaveAttribute(
      'href',
      '/p/ARI/a/ARI-BUG-0101',
    );
    expect(writes).toEqual([
      'POST /v1/projects/ARI/plugins/com.ex.qualite/connectors/import {"payload":{"items":[1,2]}}',
    ]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Plugins L83 : pile réelle', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('la liste des cartes se lit ; les fenêtres d’action et de connecteur s’ouvrent, sans écriture', async ({
    page,
  }) => {
    await login(page, `${BASE}p/ARI/parametres/integrations`);
    await expectStart(page);
    const widgets = await page.request.get('/v1/widgets');
    expect(widgets.status()).toBe(200);
    expect(Array.isArray(await widgets.json())).toBe(true);
    await page.getByRole('button', { name: 'Appeler un connecteur' }).click();
    const connector = page.getByRole('dialog', { name: 'Appeler un connecteur' });
    await expect(connector.getByLabel('Charge externe (JSON)')).toBeVisible();
    await connector.getByRole('button', { name: 'Annuler' }).click();
    await page.goto(`${BASE}p/ARI/a/ARI-BUG-0001`);
    await expectStart(page);
    await page.getByRole('button', { name: 'Action de plugin' }).click();
    await expect(
      page.getByRole('dialog', { name: 'Action de plugin sur ARI-BUG-0001' }),
    ).toBeVisible();
  });
});
