import { expect, test, type Page } from '@playwright/test';
import {
  BASE,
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
 * Noms des personnes à la place des identifiants de compte (L86, D-79) : la liste du tracker nomme le responsable d'un ticket
 * par les membres du projet et l'annuaire de l'organisation, colonnes comme regroupement, et n'écrit jamais un identifiant de
 * compte (texte ni nom accessible). En mode `stub`, la recherche rend des identifiants et les deux lectures les nomment ; en
 * mode `live`, la liste du tracker BUG d'ARI est lue sur la pile réelle.
 */

const MEMBER = 'd668eeb1-805d-453a-ad95-e0bb408aa7df';
const OUTSIDER = '237ba648-3cfa-4a59-8b5d-4fdb4109c7a4';
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

/** Le texte de la page et les noms accessibles, titres et textes de remplacement : là où un identifiant ne doit jamais paraître. */
const shown = (page: Page) =>
  page.evaluate(() =>
    [
      document.querySelector('main')?.innerText ?? '',
      ...[...document.querySelectorAll('main [aria-label], main [title], main img[alt]')].map((e) =>
        [e.getAttribute('aria-label'), e.getAttribute('title'), e.getAttribute('alt')]
          .filter(Boolean)
          .join(' '),
      ),
    ].join('\n'),
  );

test.describe('Noms des personnes L86 : API simulée', () => {
  test.skip(!STUB, 'Mode live : plus bas.');

  test('la colonne « Responsable » et son regroupement nomment la personne (membre du projet, annuaire), sans identifiant de compte', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubTrackerView(page);
    const [first, second] = sim.hits as Array<{ values: Record<string, unknown> }>;
    first!.values = { ...first!.values, assignee: MEMBER };
    second!.values = { ...second!.values, assignee: OUTSIDER };
    await page.route(/\/v1\/projects\/ARI\/members$/, (route) =>
      route.fulfill({
        json: [{ subject: MEMBER, username: 'remi.d', displayName: 'Rémi Dupuis', role: 'member' }],
      }),
    );
    // l'administrateur lit l'annuaire de l'organisation : la personne hors du projet y est nommée
    await page.route(/\/v1\/users$/, (route) =>
      route.fulfill({
        json: [
          { subject: OUTSIDER, username: 'zoe.d', displayName: 'Zoé Durand', email: null },
          { subject: MEMBER, username: 'remi.d', displayName: 'R. Dupuis', email: null },
        ],
      }),
    );

    await page.goto(`${BASE}p/ARI/t/SRS/tableau`);
    await expectStart(page);
    const grid = page.getByRole('grid', { name: 'Exigences logicielles' });
    // le nom du projet l'emporte sur celui de l'annuaire
    await expect(grid.getByText('Rémi Dupuis', { exact: true })).toBeVisible();
    await expect(grid.getByText('Zoé Durand', { exact: true })).toBeVisible();
    expect(await shown(page)).not.toMatch(UUID);
    await atStep(page, 'tracker-noms-des-personnes');

    // regroupement par responsable : les titres de groupe sont des noms
    await page.goto(`${BASE}p/ARI/t/SRS/tableau?groupe=assignee`);
    const grouped = page.getByRole('treegrid', { name: 'Exigences logicielles' });
    await expect(grouped.getByRole('row', { name: /Rémi Dupuis, 1 lignes/ })).toBeVisible();
    await expect(grouped.getByRole('row', { name: /Zoé Durand, 1 lignes/ })).toBeVisible();
    expect(await shown(page)).not.toMatch(UUID);

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Noms des personnes L86 : pile réelle', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('la liste du tracker BUG d’ARI et ses membres n’affichent aucun identifiant de compte', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await login(page, BASE);
    for (const path of ['p/ARI/t/BUG/tableau', 'p/ARI/parametres/membres']) {
      await page.goto(`${BASE}${path}`);
      await expectStart(page);
      await expect(page.getByRole('grid').first()).toBeVisible();
      // les noms arrivent après la liste : on attend qu'aucun identifiant ne reste
      await expect.poll(async () => UUID.test(await shown(page))).toBe(false);
    }
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
