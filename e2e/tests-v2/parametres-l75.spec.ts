import { expect, test, type Page, type Route } from '@playwright/test';
import { BASE, STUB, atStep, expectStart, login, stubApi, watchCsp, watchErrors } from './support';

/**
 * Informations du projet, dates des phases, cycle de vie (L75, phase L) : Paramètres du projet, sections Général
 * (`GET/PATCH /v1/projects/:p/meta`) et Gabarit (`GET …/template`, `PUT …/template/phases/:phase`) ; vue d'ensemble,
 * « Changer l'état » (`GET …/lifecycle`, `POST …/lifecycle/transition`). Chaque écriture passe par un aperçu
 * d'impact avant « Valider ».
 *
 * En mode `stub`, l'API est simulée et les écritures consignées ; en mode `live`, les écrans sont lus contre la vraie
 * pile, sans écriture.
 */

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

type Write = { method: string; url: string; body: unknown };

/** Méta, comptes, gabarit et cycle de vie du projet ARI, écritures consignées (après `stubApi`). */
async function stubL75(page: Page): Promise<Write[]> {
  const writes: Write[] = [];
  const record = (route: Route) => {
    const request = route.request();
    writes.push({
      method: request.method(),
      url: new URL(request.url()).pathname,
      body: request.postDataJSON() as unknown,
    });
  };
  let meta: Record<string, unknown> = {
    plannedStart: '2026-01-05',
    plannedEnd: '2026-12-18',
    sponsorSubject: 'u3',
    sponsorName: 'Chef Projet',
    description: 'Refonte du portail.',
    capacityGranularity: 'week',
    updatedAt: '2026-11-02T10:00:00.000Z',
  };
  await page.route(/\/v1\/users$/, (route) =>
    json(route, [
      { subject: 'u1', username: 'admin.dev', displayName: 'Admin Dev', email: null },
      { subject: 'u3', username: 'pm.dev', displayName: 'Chef Projet', email: null },
    ]),
  );
  await page.route(/\/v1\/projects\/ARI\/meta$/, (route) => {
    if (route.request().method() === 'PATCH') {
      record(route);
      meta = { ...meta, ...(route.request().postDataJSON() as object) };
    }
    return json(route, meta);
  });
  await page.route(/\/v1\/projects\/ARI\/template$/, (route) =>
    json(route, {
      templateKey: 'cycle-v',
      version: '2.1.0',
      latest: '2.1.0',
      upgradable: false,
      criticality: null,
      phase: 'conception',
      phaseCheck: null,
      phases: [
        {
          key: 'cadrage',
          name: 'Cadrage',
          review: 'revue-cadrage',
          offTemplate: false,
          record: {
            plannedStart: '2026-01-05',
            plannedEnd: '2026-02-27',
            reviewPlannedOn: '2026-02-26',
            reviewHeldOn: '2026-02-26',
            decision: 'go',
          },
        },
        {
          key: 'conception',
          name: 'Conception',
          review: '',
          offTemplate: false,
          record: { plannedStart: '2026-03-02', plannedEnd: null },
        },
      ],
      phaseHistory: [],
    }),
  );
  await page.route(/\/v1\/projects\/ARI\/template\/phases\/[^/]+$/, (route) => {
    record(route);
    return json(route, {});
  });
  await page.route(/\/v1\/projects\/ARI\/lifecycle$/, (route) =>
    json(route, {
      state: { key: 'development', name: 'Développement', category: 'active' },
      next: [
        {
          to: 'suspended',
          name: 'Suspendu',
          category: 'suspended',
          permitted: true,
          reasonRequired: false,
        },
        {
          to: 'cancelled',
          name: 'Annulé',
          category: 'cancelled',
          permitted: true,
          reasonRequired: true,
        },
      ],
      history: [],
    }),
  );
  await page.route(/\/v1\/projects\/ARI\/lifecycle\/transition$/, (route) => {
    record(route);
    return json(route, {
      state: { key: 'suspended', name: 'Suspendu', category: 'suspended' },
      next: [],
      history: [],
    });
  });
  return writes;
}

test.describe('Informations, phases et cycle de vie L75 : API simulée', () => {
  test.skip(!STUB, 'Mode live : les écrans sont lus contre la vraie pile plus bas.');

  test('Général : description et granularité, aperçu puis PATCH des seuls champs changés ; CSP propre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const writes = await stubL75(page);
    await page.goto(`${BASE}p/ARI/parametres/general`);
    await expectStart(page);
    const description = page.getByRole('textbox', { name: 'Description' });
    await expect(description).toHaveValue('Refonte du portail.');
    await description.fill('Portail client.');
    await page.getByRole('button', { name: /Granularité de la capacité/ }).click();
    await page.getByRole('option', { name: 'Mois' }).click();
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    const dialog = page.getByRole('dialog', { name: 'Enregistrer les informations du projet' });
    await expect(
      dialog.getByText('Description : Refonte du portail. → Portail client.'),
    ).toBeVisible();
    await expect(dialog.getByText('Granularité de la capacité : Semaine → Mois')).toBeVisible();
    await atStep(page, 'parametres-general');
    expect(writes).toHaveLength(0);
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]).toEqual({
      method: 'PATCH',
      url: '/v1/projects/ARI/meta',
      body: { description: 'Portail client.', capacityGranularity: 'month' },
    });
    await expect(page.getByText('Informations du projet enregistrées.')).toBeVisible();
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('Gabarit : phases et dates ; la fin prévue d’une phase change, aperçu historisé, PUT consigné', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    const writes = await stubL75(page);
    await page.goto(`${BASE}p/ARI/parametres/gabarit`);
    await expectStart(page);
    const table = page.getByRole('table', { name: 'Phases du projet ARI' });
    await expect(table.getByRole('row')).toHaveCount(3);
    await expect(table.getByText('phase courante')).toBeVisible();
    await table.getByRole('button', { name: 'Modifier les dates de la phase Cadrage' }).click();
    const dialog = page.getByRole('dialog', { name: 'Dates de la phase Cadrage' });
    await expect(dialog.getByRole('button', { name: 'Valider' })).toBeDisabled();
    await dialog.getByRole('group', { name: 'Fin prévue' }).getByRole('spinbutton').first().click();
    await page.keyboard.type('06032026');
    await expect(dialog.getByText(/entre dans l’historique des phases/)).toBeVisible();
    await atStep(page, 'parametres-gabarit-phase');
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]).toEqual({
      method: 'PUT',
      url: '/v1/projects/ARI/template/phases/cadrage',
      body: { plannedEnd: '2026-03-06' },
    });
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('vue d’ensemble : « Changer l’état », cibles permises, aperçu puis POST de la transition', async ({
    page,
  }) => {
    await stubApi(page);
    const writes = await stubL75(page);
    await page.goto(`${BASE}p/ARI`);
    await expectStart(page);
    await expect(page.getByText('Cycle de vie : Développement')).toBeVisible();
    await page.getByRole('button', { name: 'Changer l’état' }).click();
    const dialog = page.getByRole('dialog', { name: 'Changer l’état du projet ARI' });
    await expect(
      dialog.getByText('Le projet ARI passe de « Développement » à « Suspendu ».'),
    ).toBeVisible();
    await dialog.getByRole('textbox', { name: 'Motif' }).fill('Attente du financement');
    await atStep(page, 'vue-ensemble-changer-etat');
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]).toEqual({
      method: 'POST',
      url: '/v1/projects/ARI/lifecycle/transition',
      body: { to: 'suspended', reason: 'Attente du financement' },
    });
    await expect(page.getByText('Le projet ARI est passé à l’état « Suspendu ».')).toBeVisible();
  });
});

test.describe('Informations, phases et cycle de vie L75 : pile réelle', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('les sections Général et Gabarit se lisent ; la vue d’ensemble écrit l’état du cycle de vie', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, `${BASE}p/ARI/parametres/general`);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 2, name: 'Général' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Enregistrer' })).toBeVisible();
    await page.goto(`${BASE}p/ARI/parametres/gabarit`);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 2, name: 'Gabarit' })).toBeVisible();
    await page.goto(`${BASE}p/ARI`);
    await expectStart(page);
    await expect(page.getByText(/^Cycle de vie : /)).toBeVisible();
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
