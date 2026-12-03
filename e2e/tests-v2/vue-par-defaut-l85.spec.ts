import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  atStep,
  expectStart,
  login,
  stubApi,
  stubTrackerView,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Vue par défaut d'un tracker (L85, `SavedFilter_setDefault`) : sur la liste du tracker, un chef de projet ou un administrateur
 * fait d'une vue enregistrée partagée la vue par défaut, ou la lui retire (`PATCH /v1/projects/:p/filters/:id { isDefault }`),
 * après un aperçu qui nomme la vue remplacée. En mode `stub`, les écritures sont consignées ; en mode `live`, une vue partagée
 * posée par l'API devient la vue par défaut du tracker BUG d'ARI par l'interface, puis tout est remis en état.
 */

const VIEW = `${BASE}p/ARI/t/SRS/tableau`;

const view = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  query: 'severity = majeure',
  owner: 'u1',
  shared: true,
  trackerKey: 'SRS',
  view: 'tableau',
  columns: null,
  isDefault: false,
  ...extra,
});

test.describe('Vue par défaut L85 : API simulée', () => {
  test.skip(!STUB, 'Mode live : plus bas.');

  test('définir puis retirer la vue par défaut : aperçu, PATCH consigné, marque « par défaut » dans la liste des vues', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubTrackerView(page);
    sim.filters.push(
      view('f1', 'Ouvertes', { query: 'status = "open"', isDefault: true }),
      view('f2', 'Mes majeures'),
      view('f3', 'Brouillon perso', { shared: false }),
    );
    await page.goto(`${VIEW}?filtre=f2`);
    await expectStart(page);
    await page.getByRole('button', { name: 'Définir par défaut' }).click();
    const dialog = page.getByRole('dialog', {
      name: 'Faire de « Mes majeures » la vue par défaut',
    });
    await expect(dialog.getByRole('status')).toHaveText(
      '« Mes majeures » s’ouvrira par défaut pour tout le projet sur le tracker SRS, à la place de « Ouvertes ».',
    );
    await atStep(page, 'tracker-vue-par-defaut');
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Retirer le défaut' })).toBeVisible();
    // retirer : l'aperçu dit que la liste s'ouvrira sans filtre
    await page.getByRole('button', { name: 'Retirer le défaut' }).click();
    const unset = page.getByRole('dialog', {
      name: 'Retirer « Mes majeures » comme vue par défaut',
    });
    await expect(unset.getByRole('status')).toHaveText(
      'Le tracker SRS n’aura plus de vue par défaut : sa liste s’ouvrira sans filtre.',
    );
    await unset.getByRole('button', { name: 'Valider' }).click();
    await expect(page.getByRole('button', { name: 'Définir par défaut' })).toBeVisible();
    expect(
      sim.writes.map((w) => `${w.method} ${new URL(w.url).pathname} ${JSON.stringify(w.body)}`),
    ).toEqual([
      'PATCH /v1/projects/ARI/filters/f2 {"isDefault":true}',
      'PATCH /v1/projects/ARI/filters/f2 {"isDefault":false}',
    ]);
    // une vue privée ne peut pas devenir la vue par défaut (l'API veut une vue partagée) : aucune action
    await page.goto(`${VIEW}?filtre=f3`);
    await expect(page.getByRole('button', { name: 'Supprimer la vue' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Définir par défaut' })).toHaveCount(0);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Vue par défaut L85 : pile réelle', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('une vue partagée devient la vue par défaut du tracker BUG par l’interface, relue par l’API, puis tout est remis en état', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    const read = async () =>
      (await (await page.request.get('/v1/projects/ARI/filters?tracker=BUG')).json()) as {
        id: string;
        isDefault: boolean;
      }[];
    // la vue par défaut d'avant, remise à la fin
    const before = (await read()).find((f) => f.isDefault)?.id ?? null;
    const name = `Défaut L85 ${Date.now()}`;
    const created = await page.request.post('/v1/projects/ARI/filters', {
      data: { name, query: 'severity = "majeure"', trackerKey: 'BUG', shared: true },
      headers,
    });
    expect(created.ok()).toBeTruthy();
    const filter = (await created.json()) as { id: string };
    try {
      await page.goto(`${BASE}p/ARI/t/BUG/tableau?filtre=${filter.id}`);
      await expectStart(page);
      await page.getByRole('button', { name: 'Définir par défaut' }).click();
      await page
        .getByRole('dialog', { name: `Faire de « ${name} » la vue par défaut` })
        .getByRole('button', { name: 'Valider' })
        .click();
      await expect(page.getByRole('button', { name: 'Retirer le défaut' })).toBeVisible();
      await expect
        .poll(async () => (await read()).find((f) => f.isDefault)?.id ?? null)
        .toBe(filter.id);
      expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    } finally {
      await page.request.delete(`/v1/projects/ARI/filters/${filter.id}`, { headers });
      if (before)
        await page.request.patch(`/v1/projects/ARI/filters/${before}`, {
          data: { isDefault: true },
          headers,
        });
    }
  });
});
