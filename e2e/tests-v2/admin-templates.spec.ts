import { expect, test } from '@playwright/test';
import {
  BASE,
  STUB,
  expectStart,
  login,
  stubApi,
  stubTemplates,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Administration, Gabarits de tableau de bord (L40) : `/admin/gabarits-de-tableau-de-bord` — liste dense (motif
 * M-Liste) des gabarits filtrée dans l'adresse (`?type=`, `?q=`, `?masque=1`), actions Créer / Dupliquer / Masquer /
 * Supprimer, aperçu « voir comme » (`?apercu=`, motif M-Bento, `POST …/preview`), et onglet « Par défaut »
 * (`?onglet=defauts`, matrice type × rôle, `PUT/DELETE …/defaults/:type/:role`).
 *
 * En mode `stub`, l'API est simulée dans le navigateur (`stubTemplates`) et les écritures consignées ; en mode
 * `live`, la copie, le défaut et le masquage sont écrits par l'interface contre la vraie pile, relus par l'API,
 * puis retirés.
 */

const SECTION = `${BASE}admin/gabarits-de-tableau-de-bord`;

/** Ouvre le menu d'une ligne : survol d'abord (l'info-bulle du bouton), clic, et un second clic si besoin. */
async function openRowMenu(
  page: import('@playwright/test').Page,
  btn: import('@playwright/test').Locator,
) {
  await btn.hover();
  await page.waitForTimeout(600);
  await btn.click();
  const menu = page.getByRole('menu');
  if (!(await menu.count())) await btn.click();
  await expect(menu).toBeVisible();
}

test.describe('Administration, gabarits de tableau de bord : API simulée (L40)', () => {
  test.skip(!STUB, 'Mode live : la même chose est essayée contre la vraie pile plus bas.');

  test('liste, filtres, aperçu (POST consigné), créer, dupliquer, masquer, défauts (PUT/DELETE consignés) — CSP propre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubTemplates(page);
    await page.goto(SECTION);
    await expectStart(page);
    // l'écran Administration est livré (L40) : h1, entrée du rail, navigation de section
    await expect(page.getByRole('heading', { level: 1, name: 'Administration' })).toBeVisible();
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Administration' }),
    ).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Sections de l’administration' });
    await expect(
      nav.getByRole('link', { name: 'Gabarits de tableau de bord', current: 'page' }),
    ).toBeVisible();
    await expect(nav.getByRole('link')).toHaveCount(16);

    // liste dense (M-Liste) : les gabarits simulés, l'état masqué, le pied
    const table = page.getByRole('grid', { name: 'Gabarits de tableaux de bord' });
    await expect(table).toBeVisible();
    await expect(
      table.locator('.ath-admin__name').getByText('Essentiel', { exact: true }),
    ).toBeVisible();
    await expect(table.locator('.ath-admin__name').getByText('PMO', { exact: true })).toBeVisible();
    await expect(
      table.locator('.ath-admin__name').filter({ hasText: /^Mon gabarit/ }),
    ).toBeVisible();
    await expect(table.getByText('Masqué')).toBeVisible();
    await expect(page.getByText('3 gabarits sur 3')).toBeVisible();
    expect(calls.gets).toContain('GET /v1/dashboard-templates');

    // filtre `?type=home` + `?q=pmo` : puce et une seule ligne
    await page.goto(`${SECTION}?type=home&q=pmo`);
    await expect(table.locator('.ath-admin__name').getByText('PMO', { exact: true })).toBeVisible();
    await expect(
      table.locator('.ath-admin__name').getByText('Essentiel', { exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText('Type : Mon travail')).toBeVisible();
    await expect(page.getByText('Recherche : pmo')).toBeVisible();

    // une ligne s'ouvre en aperçu : `?apercu=` + POST …/preview consigné, cartes M-Bento rendues
    await page.goto(`${SECTION}?apercu=home-essentiel`);
    await expect(page.getByRole('heading', { name: 'Aperçu de « Essentiel »' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Mes tickets' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'À approuver' })).toBeVisible();
    expect(
      calls.writes.some(
        (w) =>
          w.method === 'POST' && w.url.includes('/v1/dashboard-templates/home-essentiel/preview'),
      ),
    ).toBe(true);

    // retour à la liste, puis « Nouveau gabarit » : POST consigné
    await page.getByRole('button', { name: 'Fermer l’aperçu de Essentiel' }).click();
    await expect(table).toBeVisible();
    await page.getByRole('button', { name: 'Nouveau gabarit' }).click();
    const create = page.getByRole('dialog', { name: 'Créer un gabarit' });
    await create.getByLabel('Nom').fill('Gabarit de test');
    await create.getByText('Chef de projet').click();
    await create.getByRole('button', { name: 'Créer' }).click();
    await expect(page.getByText('Gabarit « Gabarit de test » créé.')).toBeVisible();
    const post = calls.writes.find(
      (w) => w.method === 'POST' && w.url.endsWith('/v1/dashboard-templates'),
    );
    expect(post?.body).toMatchObject({
      type: 'home',
      name: 'Gabarit de test',
      roles: ['athena-pm'],
      natures: [],
      projectRoles: [],
      tabs: [{ name: 'Principal', widgets: [] }],
    });

    // dupliquer un gabarit livré : POST …/duplicate consigné
    const row = table.getByRole('row', { name: /Essentiel/ });
    await openRowMenu(page, row.getByRole('button', { name: 'Actions du gabarit Essentiel' }));
    await page.getByRole('menuitem', { name: 'Dupliquer Essentiel' }).click();
    const dup = page.getByRole('dialog', { name: 'Dupliquer le gabarit' });
    await dup.getByRole('button', { name: 'Dupliquer' }).click();
    await expect(page.getByText('créé par copie.')).toBeVisible();
    expect(
      calls.writes.some(
        (w) =>
          w.method === 'POST' && w.url.includes('/v1/dashboard-templates/home-essentiel/duplicate'),
      ),
    ).toBe(true);

    // réafficher un gabarit livré masqué : PUT …/hidden consigné
    const rowPmo = table.getByRole('row', { name: /PMO/ });
    await openRowMenu(page, rowPmo.getByRole('button', { name: 'Actions du gabarit PMO' }));
    await page.getByRole('menuitem', { name: 'Réafficher PMO' }).click();
    await expect(
      calls.writes.some(
        (w) =>
          w.method === 'PUT' &&
          w.url.includes('/v1/dashboard-templates/home-pmo/hidden') &&
          (w.body as { hidden: boolean }).hidden === false,
      ),
    ).toBe(true);

    // onglet « Par défaut » : matrice type × rôle, PUT …/defaults et DELETE consignés
    await page.goto(`${SECTION}?onglet=defauts`);
    const grid = page.getByRole('treegrid', { name: 'Gabarits par défaut par type et par rôle' });
    await expect(grid).toBeVisible();
    // le défaut posé au départ (home × membre d'équipe = Essentiel)
    await expect(grid.getByText('Essentiel', { exact: true })).toBeVisible();
    // poser un défaut pour home × chef de projet
    const rows = await grid.getByRole('row').all();
    const texts = await Promise.all(rows.map((r) => r.textContent()));
    const groupAt = texts.findIndex((t) => (t ?? '').includes('Mon travail'));
    const rowPm =
      rows[
        texts.findIndex(
          (t, i) => i > groupAt && i < groupAt + 9 && (t ?? '').includes('Chef de projet'),
        )
      ]!;
    await rowPm.getByRole('button', { name: /Choisir un gabarit/ }).click();
    await page.getByRole('option', { name: 'Mon gabarit (mon-gabarit)' }).click();
    await expect(
      calls.writes.some(
        (w) =>
          w.method === 'PUT' &&
          w.url.includes('/v1/dashboard-templates/defaults/home/athena-pm') &&
          (w.body as { template: string }).template === 'mon-gabarit',
      ),
    ).toBe(true);
    // retirer le défaut posé au départ
    await page
      .getByRole('button', { name: 'Retirer le défaut Mon travail pour Membre d’équipe' })
      .click();
    await expect(
      calls.writes.some(
        (w) =>
          w.method === 'DELETE' &&
          w.url.includes('/v1/dashboard-templates/defaults/home/athena-team-member'),
      ),
    ).toBe(true);

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });
});

test.describe('Administration, gabarits de tableau de bord (L40) : live', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('liste lue contre la vraie pile (23 gabarits livrés) ; aperçu résolu ; copie écrite par l’interface, relue par l’API, supprimée ; défaut posé puis retiré', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, SECTION);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Administration' })).toBeVisible();
    const table = page.getByRole('grid', { name: 'Gabarits de tableaux de bord' });
    await expect(table).toBeVisible();
    // les gabarits livrés sont servis par l'API (23 au total)
    await expect(
      table.locator('.ath-admin__name').getByText('Essentiel', { exact: true }),
    ).toBeVisible();
    await expect(table.locator('.ath-admin__name').getByText('PMO', { exact: true })).toBeVisible();
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf };
    const listed = (await (
      await page.request.get('/v1/dashboard-templates', { headers })
    ).json()) as {
      templates: { key: string; builtin: boolean; hidden: boolean }[];
      defaults: { type: string; role: string; templateKey: string }[];
    };
    expect(listed.templates.filter((t) => t.builtin)).toHaveLength(23);
    expect(listed.defaults).toEqual([]);

    // aperçu « voir comme » d'un gabarit livré de Mon travail : résolu par l'API, cartes rendues
    await page.goto(`${SECTION}?apercu=home-essentiel`);
    await expect(page.getByRole('heading', { name: 'Aperçu de « Essentiel »' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Mes tickets' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'À approuver' })).toBeVisible();

    // dupliquer « Essentiel » par l'interface, relu par l'API, puis supprimé par l'interface
    await page.goto(SECTION);
    const row = table.getByRole('row', { name: /Essentiel/ });
    await openRowMenu(page, row.getByRole('button', { name: 'Actions du gabarit Essentiel' }));
    await page.getByRole('menuitem', { name: 'Dupliquer Essentiel' }).click();
    const dup = page.getByRole('dialog', { name: 'Dupliquer le gabarit' });
    await dup.getByLabel('Nom de la copie').fill('Copie e2e L40');
    await dup.getByRole('button', { name: 'Dupliquer' }).click();
    await expect(page.getByText('Gabarit « Copie e2e L40 » créé par copie.')).toBeVisible();
    const after = (await (
      await page.request.get('/v1/dashboard-templates', { headers })
    ).json()) as typeof listed;
    const copy = after.templates.find(
      (t) => !t.builtin && t.name === 'Copie e2e L40' && t.derivedFrom === 'home-essentiel',
    );
    expect(
      copy,
      `copie relue par l'API : ${JSON.stringify(after.templates.filter((t) => !t.builtin))}`,
    ).toBeTruthy();
    await openRowMenu(
      page,
      table
        .getByRole('row', { name: /Copie e2e L40/ })
        .getByRole('button', { name: 'Actions du gabarit Copie e2e L40' }),
    );
    await page.getByRole('menuitem', { name: 'Supprimer Copie e2e L40' }).click();
    const confirm = page.getByRole('alertdialog', { name: 'Supprimer Copie e2e L40 ?' });
    await confirm.getByRole('button', { name: 'Supprimer' }).click();
    await expect(page.getByText('Gabarit « Copie e2e L40 » supprimé.')).toBeVisible();
    const afterDelete = (await (
      await page.request.get('/v1/dashboard-templates', { headers })
    ).json()) as typeof listed;
    expect(afterDelete.templates.some((t) => t.key === copy!.key)).toBe(false);

    // onglet « Par défaut » : poser home × membre d'équipe = Essentiel par l'interface, relu, puis retiré
    await page.goto(`${SECTION}?onglet=defauts`);
    const grid = page.getByRole('treegrid', { name: 'Gabarits par défaut par type et par rôle' });
    await expect(grid).toBeVisible();
    // ligne « Mon travail × Membre d’équipe » : déclencheur ciblé par son nom complet (handle frais, la matrice peut
    // se re-rendre après le chargement), liste attendue explicitement, et un second appui si besoin
    const trigger = grid.getByRole('button', {
      name: 'Choisir un gabarit… Choisir le gabarit par défaut Mon travail pour Membre d’équipe',
    });
    await expect(trigger).toBeVisible();
    await trigger.click();
    const listbox = page.getByRole('listbox');
    if (!(await listbox.isVisible().catch(() => false))) {
      await trigger.click();
    }
    await expect(listbox).toBeVisible();
    await listbox.getByRole('option', { name: 'Essentiel (home-essentiel)' }).click();
    await expect(page.getByText('est le défaut Mon travail pour Membre d’équipe.')).toBeVisible();
    const withDefault = (await (
      await page.request.get('/v1/dashboard-templates', { headers })
    ).json()) as typeof listed;
    expect(withDefault.defaults).toContainEqual({
      type: 'home',
      role: 'athena-team-member',
      templateKey: 'home-essentiel',
    });
    await page
      .getByRole('button', { name: 'Retirer le défaut Mon travail pour Membre d’équipe' })
      .click();
    const cleared = (await (
      await page.request.get('/v1/dashboard-templates', { headers })
    ).json()) as typeof listed;
    expect(cleared.defaults).toEqual([]);

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
