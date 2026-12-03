import { expect, test, type Page, type Route } from '@playwright/test';
import { BASE, STUB, atStep, expectStart, login, stubApi, watchCsp, watchErrors } from './support';

/**
 * Créer un tracker (L74, phase L) : Paramètres du projet, section Trackers. L'ancienne adresse `/p/:p/trackers/new`
 * mène à `/p/:p/parametres/trackers?creer=1`, qui ouvre la fenêtre ; départ d'un gabarit, d'un type ou vierge,
 * aperçu d'impact avant validation, `POST /v1/projects/:p/trackers`, puis les paramètres du tracker créé.
 *
 * En mode `stub`, l'API est simulée et la création consignée ; en mode `live`, la section est lue contre la vraie pile.
 */

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

/** Trackers du projet ARI, gabarits et types, création consignée (après `stubApi` : la dernière route posée gagne). */
async function stubTrackerCreation(
  page: Page,
): Promise<{ method: string; url: string; body: unknown }[]> {
  const writes: { method: string; url: string; body: unknown }[] = [];
  await page.route(/\/v1\/projects\/ARI\/trackers$/, (route) => {
    const request = route.request();
    if (request.method() === 'GET')
      return json(route, [
        { key: 'SRS', name: 'Exigences', typeKey: null, artifacts: 12, category: null },
      ]);
    const body = request.postDataJSON() as { key: string };
    writes.push({ method: request.method(), url: new URL(request.url()).pathname, body });
    return json(route, { id: 't9', key: body.key }, 201);
  });
  await page.route(/\/v1\/tracker-templates$/, (route) =>
    json(route, [
      {
        key: 'anomalies',
        name: 'Anomalies',
        description: '',
        builtin: true,
        modified: false,
        tracker: {
          key: 'BUG',
          name: 'Anomalies',
          typeKey: 'bug',
          fields: [{ key: 'title', label: 'Titre', type: 'text', required: true }],
          statuses: [
            { key: 'new', name: 'Nouveau', category: 'todo' },
            { key: 'closed', name: 'Clos', category: 'done' },
          ],
          transitions: [{ name: 'Clore', from: 'new', to: 'closed' }],
        },
      },
    ]),
  );
  await page.route(/\/v1\/tracker-types$/, (route) =>
    json(route, [
      {
        key: 'risk',
        name: 'Risque',
        description: '',
        category: 'management',
        defaultViews: ['tableau'],
        baseFields: [{ key: 'title', label: 'Titre', type: 'text', required: true }],
        builtin: true,
        modified: false,
      },
    ]),
  );
  return writes;
}

test.describe('Créer un tracker L74 : API simulée', () => {
  test.skip(!STUB, 'Mode live : la section est lue contre la vraie pile plus bas.');

  test('/p/ARI/trackers/new ouvre la fenêtre ; un gabarit est repris ; POST consigné ; CSP propre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    const writes = await stubTrackerCreation(page);
    // la fenêtre ouverte à l'arrivée sort la page de l'arbre d'accessibilité : `expectStart` se vérifie après sa fermeture
    await page.goto(`${BASE}p/ARI/trackers/new`);
    await expect.poll(() => new URL(page.url()).pathname).toBe('/p/ARI/parametres/trackers');
    expect(new URL(page.url()).search).toBe('?creer=1');
    const dialog = page.getByRole('dialog', { name: 'Créer un tracker' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: /Départ/ }).click();
    await page.getByRole('option', { name: 'Gabarit : Anomalies' }).click();
    await dialog.getByRole('textbox', { name: 'Clé' }).fill('bug');
    await dialog.getByRole('textbox', { name: 'Nom' }).fill('Anomalies');
    await expect(dialog.getByText('Le tracker « Anomalies » (BUG) sera créé.')).toBeVisible();
    await expect(dialog.getByText('Il sera rattaché au type de tracker bug.')).toBeVisible();
    await expect(dialog.getByText('1 transition de workflow.')).toBeVisible();
    await atStep(page, 'trackers-creer');
    // les paramètres du tracker ouvert ensuite ne sont pas simulés ici : les erreurs se relèvent avant la validation
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]?.url).toBe('/v1/projects/ARI/trackers');
    expect(writes[0]?.body).toMatchObject({
      typeKey: 'bug',
      key: 'BUG',
      name: 'Anomalies',
      statuses: [
        { key: 'new', name: 'Nouveau', category: 'todo' },
        { key: 'closed', name: 'Clos', category: 'done' },
      ],
    });
    await expect.poll(() => new URL(page.url()).pathname).toBe('/p/ARI/parametres/trackers/BUG');
  });

  test('fermer la fenêtre ouverte par ?creer=1 retire le paramètre de l’adresse', async ({
    page,
  }) => {
    await stubApi(page);
    await stubTrackerCreation(page);
    await page.goto(`${BASE}p/ARI/parametres/trackers?creer=1`);
    const dialog = page.getByRole('dialog', { name: 'Créer un tracker' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Annuler' }).last().click();
    await expect(dialog).toHaveCount(0);
    await expectStart(page);
    await expect.poll(() => new URL(page.url()).search).toBe('');
    await expect(page.getByRole('button', { name: 'Créer un tracker' })).toBeVisible();
  });
});

test.describe('Créer un tracker L74 : pile réelle', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('la section Trackers offre « Créer un tracker » et la fenêtre lit gabarits et types', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, `${BASE}p/ARI/parametres/trackers`);
    await expectStart(page);
    await page.getByRole('button', { name: 'Créer un tracker' }).click();
    const dialog = page.getByRole('dialog', { name: 'Créer un tracker' });
    await expect(dialog.getByRole('button', { name: /Départ/ })).toBeVisible();
    await dialog.getByRole('button', { name: 'Annuler' }).last().click();
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
