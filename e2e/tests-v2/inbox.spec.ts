import { expect, test } from '@playwright/test';
import {
  BASE,
  STUB,
  expectStart,
  login,
  stubApi,
  stubInbox,
  stubTicketMeta,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Boîte de réception (L39, motif M-Liste) : `/notifications` — liste dense des notifications, filtres par type (`?type=`)
 * et par non lues (`?etat=nonlues`), tri par date (`?tri=`), marquage lu/non lu (`POST /v1/me/notifications/read`),
 * « Tout marquer comme lu », tiroir `?ticket=` avec `J`/`K` ; onglet Abonnements (`?onglet=abonnements`) — abonnements du
 * projet (`?projet=`), ajout (`POST /v1/projects/:p/subscriptions`) et retrait (`DELETE /v1/subscriptions/:id`).
 * L'archivage n'existe pas dans l'API (B-06) : pas d'action « Archiver ».
 *
 * En mode `stub`, l'API est simulée dans le navigateur (`stubInbox`) et les écritures consignées ; en mode `live`,
 * l'abonnement est écrit par l'interface contre la vraie pile, relu par l'API, puis retiré.
 */

const INBOX = `${BASE}notifications`;

test.describe('Boîte de réception : API simulée (L39)', () => {
  test.skip(!STUB, 'Mode live : la même chose est essayée contre la vraie pile plus bas.');

  test('liste, filtres `?type=`/`?etat=nonlues`, tri `?tri=`, lecture (POST consigné), tiroir `?ticket=` au clavier (CSP propre)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubTicketMeta(page);
    // le tiroir lit le ticket ouvert (fiche, verrou, historique…) et la définition de son tracker
    for (const key of ['ARI-BUG-0001', 'ARI-REQ-0042'])
      await page.route(new RegExp(`\\/v1\\/projects\\/ARI\\/artifacts\\/${key}$`), (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: key,
            key,
            trackerKey: key.split('-')[1],
            status: 'open',
            version: 1,
            values: { title: `Titre de ${key}` },
          }),
        }),
      );
    for (const tracker of ['BUG', 'REQ'])
      await page.route(new RegExp(`\\/v1\\/projects\\/ARI\\/trackers\\/${tracker}$`), (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            key: tracker,
            name: tracker,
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
            statuses: [{ id: 's1', key: 'open', name: 'Ouvert', category: 'todo', color: 'blue' }],
            transitions: [],
          }),
        }),
      );
    const calls = await stubInbox(page);
    await page.goto(INBOX);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Boîte de réception' })).toBeVisible();
    // l'entrée du rail est visible (écran livré L39)
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Boîte de réception' }),
    ).toBeVisible();

    // liste dense : 3 lignes, compteur de non lues, lecture avec limit=200
    const grid = page.getByRole('grid', { name: 'Notifications' });
    await expect(grid.getByRole('row', { name: /Mention/ })).toBeVisible();
    await expect(grid.getByRole('row', { name: /Transition/ })).toBeVisible();
    await expect(grid.getByRole('row', { name: /Météo/ })).toBeVisible();
    expect(calls.gets).toContain('GET /v1/me/notifications?limit=200');
    await expect(page.getByText('3 notifications · 2 non lues')).toBeVisible();

    // filtre par type : « + Filtre » → « Mention » pose `?type=mention` et interroge avec `event=mention`
    await page.getByRole('button', { name: 'Ajouter un filtre' }).click();
    const menu = page.getByRole('dialog', { name: 'Ajouter un filtre' });
    await menu.getByRole('button', { name: 'Mention' }).click();
    await expect(page).toHaveURL(/\/v2\/notifications\?type=mention$/);
    await expect
      .poll(() => calls.gets.some((g) => g === 'GET /v1/me/notifications?limit=200&event=mention'))
      .toBe(true);
    // la puce retire le filtre
    await page.getByRole('button', { name: 'Retirer le filtre Type : Mention' }).click();
    await expect(page).toHaveURL(/\/v2\/notifications$/);
    // filtre « Non lues » : `?etat=nonlues` et `unread=1`
    await page.getByRole('button', { name: 'Ajouter un filtre' }).click();
    await page
      .getByRole('dialog', { name: 'Ajouter un filtre' })
      .getByRole('button', { name: 'Non lues' })
      .click();
    await expect(page).toHaveURL(/\/v2\/notifications\?etat=nonlues$/);
    await expect
      .poll(() => calls.gets.some((g) => g === 'GET /v1/me/notifications?limit=200&unread=1'))
      .toBe(true);
    await page.getByRole('button', { name: 'Retirer le filtre Non lues' }).click();

    // tri : l'en-tête « Reçue » pose `?tri=date` (croissant), un second clic revient au défaut
    await page.getByRole('columnheader', { name: 'Reçue' }).click();
    await expect(page).toHaveURL(/\/v2\/notifications\?tri=date$/);
    await page.getByRole('columnheader', { name: 'Reçue' }).click();
    await expect(page).toHaveURL(/\/v2\/notifications$/);

    // marquage d'une ligne comme lue : POST consigné + toast
    await grid.getByRole('button', { name: 'Marquer comme lu' }).first().click();
    await expect
      .poll(() =>
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url.includes('/v1/me/notifications/read') &&
            Array.isArray((w.body as { ids?: string[] }).ids) &&
            (w.body as { read?: boolean }).read === true,
        ),
      )
      .toBe(true);
    await expect(page.getByText('Notification marquée comme lue.')).toBeVisible();
    // « Tout marquer comme lu » : POST `all: true`
    await page.getByRole('button', { name: 'Tout marquer comme lu' }).click();
    await expect
      .poll(() =>
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url.includes('/v1/me/notifications/read') &&
            (w.body as { all?: boolean }).all === true,
        ),
      )
      .toBe(true);

    // navigation au clavier : `J` descend dans la liste, `Entrée` ouvre le tiroir du ticket de la ligne visée
    await grid.locator('[data-ath-pos]').first().focus();
    await page.keyboard.press('j');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/ticket=ARI-(BUG-0001|REQ-0042)/);
    const opened = /ticket=(ARI-[A-Z]+-\d+)/.exec(page.url())![1]!;
    await expect(page.getByRole('complementary', { name: `Détail de ${opened}` })).toBeVisible();

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('onglet Abonnements (`?onglet=abonnements`) : liste du projet, ajout (POST consigné), retrait (DELETE consigné)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubInbox(page);
    await page.goto(`${INBOX}?onglet=abonnements`);
    await expectStart(page);
    await expect(page.getByRole('tab', { name: 'Abonnements', selected: true })).toBeVisible();
    // le projet ARI est lu, puis ses abonnements
    await expect(page).toHaveURL(/onglet=abonnements/);
    await expect
      .poll(() => calls.gets.some((g) => g === 'GET /v1/projects/ARI/subscriptions'))
      .toBe(true);
    const list = page.getByRole('list', { name: 'Abonnements sur ce projet' });
    await expect(list.getByText('ARI-BUG-0001')).toBeVisible();
    await expect(list.locator('.ath-key').filter({ hasText: /^BUG$/ })).toBeVisible();
    // ajout d'un abonnement au tracker REQ : POST consigné
    await page.getByLabel('Référence suivie').fill('REQ');
    await page.getByRole('button', { name: 'S’abonner', exact: true }).click();
    await expect
      .poll(() =>
        calls.writes.some(
          (w) =>
            w.method === 'POST' &&
            w.url.endsWith('/v1/projects/ARI/subscriptions') &&
            JSON.stringify(w.body) === JSON.stringify({ scope: 'tracker', ref: 'REQ' }),
        ),
      )
      .toBe(true);
    await expect(page.getByText('Abonnement ajouté : REQ.')).toBeVisible();
    // retrait du premier abonnement : DELETE consigné + toast
    await page.getByRole('button', { name: 'Retirer l’abonnement ARI-BUG-0001' }).click();
    await expect
      .poll(() =>
        calls.writes.some((w) => w.method === 'DELETE' && w.url.endsWith('/v1/subscriptions/s1')),
      )
      .toBe(true);
    await expect(page.getByText('Abonnement retiré : ARI-BUG-0001.')).toBeVisible();
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });
});

test.describe('Boîte de réception (L39) : live', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('liste lue contre la vraie pile ; abonnement au tracker BUG écrit par l’interface, relu par l’API, retiré', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, INBOX);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Boîte de réception' })).toBeVisible();
    // la liste est lue (la grille est rendue, vide ou non)
    await expect(page.getByRole('grid', { name: 'Notifications' })).toBeVisible();

    // onglet Abonnements : le projet ARI est proposé, l'abonnement au tracker BUG est écrit par l'interface
    await page.goto(`${INBOX}?onglet=abonnements`);
    await expect(page.getByRole('tab', { name: 'Abonnements', selected: true })).toBeVisible();
    const list = page.getByRole('list', { name: 'Abonnements sur ce projet' });
    await expect(list).toBeVisible();
    await page.getByLabel('Référence suivie').fill('BUG');
    await page.getByRole('button', { name: 'S’abonner', exact: true }).click();
    await expect(page.getByText('Abonnement ajouté : BUG.')).toBeVisible();
    // relu par l'API : l'abonnement est bien enregistré pour ce compte
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf };
    const subs = (await (
      await page.request.get('/v1/projects/ARI/subscriptions', { headers })
    ).json()) as { id: string; scope: string; ref: string; label: string }[];
    const trackerSub = subs.find((s) => s.scope === 'tracker' && s.ref === 'BUG');
    expect(
      trackerSub,
      `abonnement tracker BUG relu par l'API : ${JSON.stringify(subs)}`,
    ).toBeTruthy();
    // retiré par l'interface, plus relu par l'API
    await page.getByRole('button', { name: 'Retirer l’abonnement BUG' }).click();
    await expect(page.getByText('Abonnement retiré : BUG.')).toBeVisible();
    const after = (await (
      await page.request.get('/v1/projects/ARI/subscriptions', { headers })
    ).json()) as typeof subs;
    expect(after.some((s) => s.id === trackerSub!.id)).toBe(false);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
