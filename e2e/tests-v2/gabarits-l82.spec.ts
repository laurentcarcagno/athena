import { expect, test, type Route } from '@playwright/test';
import {
  BASE,
  STUB,
  atStep,
  expectStart,
  login,
  stubApi,
  stubDashboard,
  stubSearch,
  stubTemplates,
  stubTicketMeta,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Gabarits de tableau de bord (L82, phase L) : l'éditeur d'un gabarit d'organisation dans l'administration (`GET …/:clé`,
 * catalogue `GET …/catalog?type=&roles=`, aperçu des changements, `PUT …/:clé`) et les gabarits proposés de Mon travail
 * (`GET /v1/me/dashboard/templates`, aperçu du mode, `POST …/:clé/apply`). En mode `stub`, les écritures sont consignées ;
 * en mode `live`, les gabarits proposés sont lus contre la vraie pile, sans écriture.
 */

const SECTION = `${BASE}admin/gabarits-de-tableau-de-bord`;

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

test.describe('Gabarits L82 : API simulée', () => {
  test.skip(!STUB, 'Mode live : plus bas.');

  test('éditeur : renommer, ajouter une carte du catalogue, aperçu, PUT consigné ; CSP propre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubTemplates(page);
    await page.route(/\/v1\/dashboard-templates\/catalog\?/, (route) =>
      json(route, {
        kinds: [
          { kind: 'mentions', size: 'S' },
          { kind: 'activity', size: 'M' },
        ],
      }),
    );
    await page.route(/\/v1\/dashboard-templates\/mon-gabarit$/, (route) => {
      const request = route.request();
      if (request.method() !== 'PUT') return route.fallback();
      const body = request.postDataJSON() as Record<string, unknown>;
      sim.writes.push({ method: 'PUT', url: new URL(request.url()).pathname, body });
      return json(route, {
        key: 'mon-gabarit',
        builtin: false,
        hidden: false,
        derivedFrom: null,
        ...body,
      });
    });
    await page.goto(SECTION);
    await expectStart(page);
    const table = page.getByRole('grid', { name: /Gabarits/ });
    await table.getByRole('button', { name: 'Actions du gabarit Mon gabarit' }).click();
    await page.getByRole('menuitem', { name: 'Modifier Mon gabarit' }).click();
    const dialog = page.getByRole('dialog', { name: 'Modifier le gabarit Mon gabarit' });
    await expect(dialog.getByText('Aucun changement pour l’instant.')).toBeVisible();
    await dialog.getByRole('textbox', { name: 'Nom', exact: true }).fill('Pilotage');
    const tab = dialog.getByRole('group', { name: 'Onglet 1 : Principal' });
    await tab.getByRole('button', { name: /Carte à ajouter à l’onglet Principal/ }).click();
    await page.getByRole('option', { name: 'Mentions' }).click();
    await tab.getByRole('button', { name: 'Ajouter la carte' }).click();
    await expect(tab.getByRole('list', { name: 'Cartes de l’onglet Principal' })).toContainText(
      'Mentions',
    );
    const preview = dialog.getByRole('status');
    await expect(preview).toContainText('Valider enregistre 2 changements');
    await expect(preview).toContainText('Nom : Mon gabarit → Pilotage');
    await expect(preview).toContainText('Principal : 1 carte ajoutée');
    await atStep(page, 'gabarit-editeur');
    expect(sim.writes).toEqual([]);
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect(dialog).toBeHidden();
    expect(sim.writes).toEqual([
      {
        method: 'PUT',
        url: '/v1/dashboard-templates/mon-gabarit',
        body: {
          type: 'home',
          name: 'Pilotage',
          description: '',
          roles: ['athena-pm'],
          natures: [],
          projectRoles: [],
          tabs: [{ name: 'Principal', widgets: [{ kind: 'mentions', size: 'S' }] }],
        },
      },
    ]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('Mon travail : gabarits proposés, aperçu, « Remplacer », POST consigné', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubTicketMeta(page);
    await stubDashboard(page);
    await stubSearch(page);
    const writes: string[] = [];
    await page.route(/\/v1\/me\/dashboard\/templates(\?.*)?$/, (route) =>
      json(route, {
        templates: [
          {
            key: 'qa-suivi',
            name: 'Suivi qualité',
            description: 'Revues et non-conformités',
            tabs: [
              { name: 'Qualité', widgets: [{ kind: 'mentions' }, { kind: 'activity' }] },
              { name: 'Revues', widgets: [{ kind: 'approvals' }] },
            ],
          },
        ],
      }),
    );
    await page.route(/\/v1\/me\/dashboard\/templates\/[^/]+\/apply(\?.*)?$/, (route) => {
      writes.push(`POST ${new URL(route.request().url()).pathname} ${route.request().postData()}`);
      return json(route, {
        mode: 'replace',
        tabs: [
          { id: '', title: 'Qualité' },
          { id: 'revues', title: 'Revues' },
        ],
        truncated: 0,
      });
    });
    await page.goto(BASE);
    await expectStart(page);
    await page.getByRole('button', { name: 'Gabarits proposés' }).click();
    const dialog = page.getByRole('dialog', { name: 'Gabarits proposés' });
    await dialog
      .getByRole('radio', { name: 'Suivi qualité · 2 onglets, 3 cartes' })
      .check({ force: true });
    await expect(dialog.getByRole('status')).toContainText('s’ajoutent après les vôtres');
    await dialog
      .getByRole('radio', { name: 'Remplacer tout mon tableau de bord' })
      .check({ force: true });
    await expect(dialog.getByRole('status')).toContainText(
      'sont remplacés par les 2 onglets de « Suivi qualité »',
    );
    await atStep(page, 'gabarits-proposes');
    expect(writes).toEqual([]);
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Gabarit « Suivi qualité » appliqué.')).toBeVisible();
    expect(writes).toEqual(['POST /v1/me/dashboard/templates/qa-suivi/apply {"mode":"replace"}']);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Gabarits L82 : pile réelle', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('les gabarits proposés de Mon travail sont ceux de l’API', async ({ page }) => {
    const csp = await watchCsp(page);
    await login(page, BASE);
    await expectStart(page);
    const proposed = (await (await page.request.get('/v1/me/dashboard/templates')).json()) as {
      templates: { name: string }[];
    };
    await page.getByRole('button', { name: 'Gabarits proposés' }).click();
    const dialog = page.getByRole('dialog', { name: 'Gabarits proposés' });
    if (proposed.templates.length === 0)
      await expect(dialog.getByText(/Aucun gabarit n’est proposé/)).toBeVisible();
    else await expect(dialog.getByRole('radio')).toHaveCount(proposed.templates.length + 2);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
  });
});
