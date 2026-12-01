import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubSettings,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Paramètres du projet : membres et accès (L62, phase J — premier lot de paramètres/administration) :
 * `/p/:p/parametres/:s` livré avec ses sections Membres (`/p/:p/parametres/membres`) et Accès
 * (`/p/:p/parametres/acces`) ; le marquage de contrôle export d'un ticket est dans l'en-tête de la fiche
 * (essayé ici en live, et dans `ticket.spec.ts` en stub).
 *
 * Règle de la phase J : chaque modification (membre, liste d'ayants droit, ayants droit du contrôle export,
 * marquage) affiche l'aperçu d'impact dans la fenêtre avant le bouton « Valider » — calculé depuis les
 * lectures de l'API, celle-ci n'ayant pas d'opération d'aperçu pour ces ressources (B-19, D-57).
 *
 * En mode `stub`, l'API est simulée (`stubSettings`, lectures et écritures consignées) ; en mode `live`, les
 * pages sont lues contre la vraie pile et comparées aux réponses de l'API (amorçage `e2el62`, nettoyage en fin
 * de test).
 */

const MEMBRES = `${BASE}p/ARI/parametres/membres`;
const ACCES = `${BASE}p/ARI/parametres/acces`;
const GENERAL = `${BASE}p/ARI/parametres/general`;

test.describe('Paramètres du projet : API simulée (L62, phase J)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('section Membres : liste des membres et rôles, entrée « Paramètres » du rail, ajout avec aperçu d’impact avant validation (PUT consigné) — CSP propre, zéro appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubSettings(page);
    await page.goto(MEMBRES);
    await expectStart(page);

    // entrée de rail Paramètres (écran livré en L62), titre de l'écran, entrée courante de la navigation de section
    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    await expect(nav.getByRole('link', { name: 'Paramètres' })).toHaveCount(1);
    await expect(
      page.locator('main#content').getByRole('heading', { level: 1, name: 'Paramètres du projet' }),
    ).toBeVisible();
    const sectionNav = page.getByRole('navigation', { name: 'Sections des paramètres du projet' });
    await expect(
      sectionNav.getByRole('link', { name: 'Membres' }).getAttribute('aria-current'),
    ).toBe('page');
    await expect(sectionNav.getByRole('link', { name: 'Accès' })).toBeVisible();

    // la liste des membres et de leur rôle
    await expect.poll(() => sim.gets).toContain('GET /v1/projects/ARI/members');
    const table = page.getByRole('grid', { name: 'Membres du projet' });
    await expect(table).toBeVisible();
    await expect(table.getByText('Admin Dev')).toBeVisible();
    await expect(table.getByText('User Dev')).toBeVisible();
    await expect(table.getByRole('cell', { name: 'Responsable', exact: true })).toBeVisible();
    await expect(table.getByRole('cell', { name: 'Membre', exact: true })).toBeVisible();

    // ajout d'un membre : aperçu d'impact affiché avant validation, PUT consigné
    await page.getByRole('button', { name: 'Ajouter un membre' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await dialog.getByRole('button', { name: /Personne/ }).click();
    await page.getByRole('listbox').getByRole('option', { name: 'Chef Projet (pm.dev)' }).click();
    await dialog.getByRole('button', { name: /Rôle dans le projet/ }).click();
    await page.getByRole('listbox').getByRole('option', { name: 'Responsable' }).click();
    await expect(dialog).toContainText(
      'Chef Projet rejoint le projet ARI avec le rôle « Responsable »',
    );
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => sim.writes).toContain('PUT /v1/projects/ARI/members/u3');
    // la liste relue montre le nouveau membre
    await expect(table.getByText('Chef Projet')).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('section Accès : listes d’ayants droit (projet + tracker BUG) et contrôle export — définir, modifier, retirer une liste et les ayants droit du contrôle export (PUT/DELETE consignés), aperçu d’impact avant validation', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubSettings(page);
    await page.goto(ACCES);
    await expectStart(page);

    // les listes : le projet (droits du projet) et le tracker BUG (liste propre)
    await expect.poll(() => sim.gets).toContain('GET /v1/projects/ARI/access-lists');
    const table = page.getByRole('grid', {
      name: 'Listes d’ayants droit du projet et des trackers',
    });
    await expect(table).toBeVisible();
    await expect(table.getByText('Projet ARI')).toBeVisible();
    await expect(table.getByText('Droits du projet (rôles)')).toBeVisible();
    await expect(table.getByText('BUG')).toBeVisible();
    await expect(table.getByText('Admin Dev')).toBeVisible();
    // le contrôle export : ayants droit et tickets marqués
    await expect.poll(() => sim.gets).toContain('GET /v1/projects/ARI/export-control');
    await expect(page.getByText('2 tickets du projet marqués sous contrôle export.')).toBeVisible();

    // modifier la liste du tracker BUG : ajouter Chef Projet, aperçu d'impact, PUT consigné
    const row = table.getAllByRole('row').find((r) => r.textContent?.includes('BUG'))!;
    await page.locator(row).getByRole('button', { name: 'Actions de BUG' }).click();
    await page.getByRole('menuitem', { name: 'Modifier la liste' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await dialog.getByRole('button', { name: /Ajouter une personne/ }).click();
    await page.getByRole('listbox').getByRole('option', { name: 'Chef Projet (pm.dev)' }).click();
    await expect(dialog).toContainText('Ajoutés : Chef Projet');
    await expect(dialog).toContainText('Seuls ces ayants droit pourront lire le tracker BUG');
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => sim.writes).toContain('PUT /v1/projects/ARI/access-lists');

    // retirer la liste du tracker BUG : confirmation avec aperçu, DELETE consigné
    const row2 = table.getAllByRole('row').find((r) => r.textContent?.includes('BUG'))!;
    await page.locator(row2).getByRole('button', { name: 'Actions de BUG' }).click();
    await page.getByRole('menuitem', { name: 'Retirer la liste' }).click();
    const alert = page.getByRole('alertdialog', { name: 'Retirer la liste du tracker BUG ?' });
    await expect(alert).toContainText('La liste du tracker BUG est supprimée');
    await alert.getByRole('button', { name: 'Retirer la liste' }).click();
    await expect
      .poll(() => sim.writes)
      .toContain('DELETE /v1/projects/ARI/access-lists?tracker=BUG');

    // modifier les ayants droit du contrôle export : PUT consigné
    await page.getByRole('button', { name: 'Modifier les ayants droit' }).click();
    const exportDialog = page.getByRole('dialog', { name: 'Ayants droit du contrôle export' });
    await expect(exportDialog.getByText('Aperçu d’impact')).toBeVisible();
    await exportDialog.getByRole('button', { name: /Ajouter une personne/ }).click();
    await page.getByRole('listbox').getByRole('option', { name: 'Chef Projet (pm.dev)' }).click();
    await exportDialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => sim.writes).toContain('PUT /v1/projects/ARI/export-control');

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('une section du contrat non livrée (Général) affiche la note de non-livraison sans lire les membres ni les accès', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    const sim = await stubSettings(page);
    await page.goto(GENERAL);
    await expectStart(page);
    await expect(
      page.getByText('Cette section arrive dans un prochain lot de la nouvelle interface.'),
    ).toBeVisible();
    await expect(
      page
        .getByRole('navigation', { name: 'Sections des paramètres du projet' })
        .getByRole('link', {
          name: 'Général',
        }),
    ).toHaveAttribute('aria-current', 'page');
    expect(sim.gets.some((g) => g.includes('/members') || g.includes('access-lists'))).toBe(false);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });
});

// — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — —
// Mode live

/** Jeton direct (Keycloak) d'un compte de développement, pour amorcer la base par l'API. */
async function tokenOf(
  request: APIRequestContext,
  username: string,
  password: string,
): Promise<{ token: string; subject: string }> {
  const response = await request.post(
    'http://localhost:8080/realms/athena/protocol/openid-connect/token',
    {
      form: { grant_type: 'password', client_id: 'athena-dev-cli', username, password },
    },
  );
  expect(response.ok(), `jeton de ${username}`).toBe(true);
  const token = ((await response.json()) as { access_token: string }).access_token;
  const subject = JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString('utf8'))
    .sub as string;
  return { token, subject };
}

test.describe('Paramètres du projet : live sur 3100 (L62)', () => {
  test.skip(STUB, 'Mode stub : le parcours simulé est joué plus haut.');

  test('membres, listes d’ayants droit, contrôle export et marquage contre la vraie pile — comparés aux réponses de l’API, amorçage e2el62 et nettoyage', async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000);
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as {
      csrf: string;
      user: { id: string; username: string };
    };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    const me = session.user.id;

    // Amorçage idempotent : admin.dev responsable du projet ARI ; pm.dev connu de l'organisation (compte créé à sa première authentification).
    const pm = await tokenOf(request, 'pm.dev', 'dev-only-pm');
    await request.get('/v1/me', { headers: { Authorization: `Bearer ${pm.token}` } });
    const putManager = await page.request.put(
      `/v1/projects/ARI/members/${encodeURIComponent(me)}`,
      {
        data: { role: 'manager' },
        headers,
      },
    );
    expect(
      putManager.ok(),
      `PUT manager : ${putManager.status()} ${await putManager.text()}`,
    ).toBeTruthy();

    const membersApi = async () =>
      (await (await page.request.get('/v1/projects/ARI/members', { headers })).json()) as {
        subject: string;
        username: string;
        role: string;
      }[];
    const listsApi = async () =>
      (await (await page.request.get('/v1/projects/ARI/access-lists', { headers })).json()) as {
        scope: string;
        tracker: string | null;
        members: { subject: string }[];
      }[];
    const exportApi = async () =>
      (await (await page.request.get('/v1/projects/ARI/export-control', { headers })).json()) as {
        members: { subject: string }[];
        marked: number;
      };

    try {
      // — section Membres : la page rend la même liste que l'API —
      await page.goto(MEMBRES);
      await expectStart(page);
      const apiMembers = await membersApi();
      expect(apiMembers.some((m) => m.subject === me)).toBe(true);
      const table = page.getByRole('grid', { name: 'Membres du projet' });
      await expect(table).toBeVisible();
      for (const m of apiMembers) await expect(table).toContainText(m.username);

      // ajout de pm.dev comme membre depuis la page (aperçu d'impact avant validation), vérifié à l'API
      await page.getByRole('button', { name: 'Ajouter un membre' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
      await dialog.getByRole('button', { name: /Personne/ }).click();
      await page.getByRole('listbox').getByRole('option', { name: 'Chef Projet (pm.dev)' }).click();
      await dialog.getByRole('button', { name: /Rôle dans le projet/ }).click();
      await page.getByRole('listbox').getByRole('option', { name: 'Membre' }).click();
      await expect(dialog).toContainText(
        'Chef Projet rejoint le projet ARI avec le rôle « Membre »',
      );
      await dialog.getByRole('button', { name: 'Valider' }).click();
      await expect
        .poll(async () =>
          (await membersApi()).some((m) => m.subject === pm.subject && m.role === 'member'),
        )
        .toBe(true);
      await expect(table).toContainText('pm.dev');

      // retrait de pm.dev depuis la page, vérifié à l'API
      const row = table.getAllByRole('row').find((r) => r.textContent?.includes('pm.dev'))!;
      await page.locator(row).getByRole('button', { name: 'Actions de Chef Projet' }).click();
      await page.getByRole('menuitem', { name: 'Retirer du projet' }).click();
      const alert = page.getByRole('alertdialog', { name: 'Retirer Chef Projet du projet ?' });
      await expect(alert).toContainText('Chef Projet n’aura plus aucun accès au projet ARI');
      await alert.getByRole('button', { name: 'Retirer' }).click();
      await expect
        .poll(async () => (await membersApi()).some((m) => m.subject === pm.subject))
        .toBe(false);

      // — section Accès : liste d'ayants droit du tracker BUG posée depuis la page, vérifiée à l'API —
      await page.goto(ACCES);
      await expectStart(page);
      const grid = page.getByRole('grid', {
        name: 'Listes d’ayants droit du projet et des trackers',
      });
      await expect(grid).toBeVisible();
      await expect(grid.getByText('BUG')).toBeVisible();
      const bugRow = grid.getAllByRole('row').find((r) => r.textContent?.includes('BUG'))!;
      await page.locator(bugRow).getByRole('button', { name: 'Actions de BUG' }).click();
      await page.getByRole('menuitem', { name: 'Définir une liste' }).click();
      const listDialog = page.getByRole('dialog');
      await expect(listDialog.getByText('Aperçu d’impact')).toBeVisible();
      await listDialog.getByRole('button', { name: /Ajouter une personne/ }).click();
      await page
        .getByRole('listbox')
        .getByRole('option', { name: /Admin Dev \(admin\.dev\)/ })
        .click();
      await listDialog.getByRole('button', { name: 'Valider' }).click();
      await expect
        .poll(async () => {
          const lists = await listsApi();
          const bug = lists.find((l) => l.tracker === 'BUG');
          return bug !== undefined && bug.members.some((m) => m.subject === me);
        })
        .toBe(true);

      // retrait de la liste depuis la page, vérifié à l'API
      const bugRow2 = grid.getAllByRole('row').find((r) => r.textContent?.includes('BUG'))!;
      await page.locator(bugRow2).getByRole('button', { name: 'Actions de BUG' }).click();
      await page.getByRole('menuitem', { name: 'Retirer la liste' }).click();
      const removeAlert = page.getByRole('alertdialog', {
        name: 'Retirer la liste du tracker BUG ?',
      });
      await removeAlert.getByRole('button', { name: 'Retirer la liste' }).click();
      await expect
        .poll(async () => (await listsApi()).some((l) => l.tracker === 'BUG'))
        .toBe(false);

      // contrôle export : ayants droit modifiés depuis la page, vérifiés à l'API
      const beforeExport = await exportApi();
      await page.getByRole('button', { name: 'Modifier les ayants droit' }).click();
      const exportDialog = page.getByRole('dialog', { name: 'Ayants droit du contrôle export' });
      await expect(exportDialog.getByText('Aperçu d’impact')).toBeVisible();
      await exportDialog.getByRole('button', { name: /Ajouter une personne/ }).click();
      await page
        .getByRole('listbox')
        .getByRole('option', { name: /Chef Projet \(pm\.dev\)/ })
        .click();
      await exportDialog.getByRole('button', { name: 'Valider' }).click();
      await expect
        .poll(async () => (await exportApi()).members.some((m) => m.subject === pm.subject))
        .toBe(true);
      // l'état de départ est noté pour le nettoyage
      expect(beforeExport.members.length).toBeGreaterThanOrEqual(1);

      // — marquage du ticket ARI-BUG-0001 depuis l'en-tête de la fiche, vérifié à l'API —
      await page.goto(`${BASE}p/ARI/a/ARI-BUG-0001`);
      await expectStart(page);
      await expect(
        page.locator('main#content').getByRole('heading', { level: 1, name: 'Crash au démarrage' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Marquer' }).click();
      await page.getByRole('menuitem', { name: 'ITAR' }).click();
      const marking = page.getByRole('alertdialog', {
        name: 'Marquer ARI-BUG-0001 sous contrôle export',
      });
      await expect(marking.getByText('Aperçu d’impact')).toBeVisible();
      await expect(marking).toContainText('« ITAR »');
      await marking.getByRole('button', { name: 'Valider' }).click();
      await expect
        .poll(async () => {
          const artifact = (await (
            await page.request.get('/v1/projects/ARI/artifacts/ARI-BUG-0001', { headers })
          ).json()) as { exportControl: string | null };
          return artifact.exportControl;
        })
        .toBe('ITAR');
      await expect(page.locator('.ath-ticket__protection')).toHaveAttribute('data-level', 'ITAR');

      // démarquage depuis la fiche, vérifié à l'API
      await page.getByRole('button', { name: 'ITAR' }).click();
      await page.getByRole('menuitem', { name: 'Retirer le marquage' }).click();
      const unmark = page.getByRole('alertdialog', {
        name: 'Marquer ARI-BUG-0001 sous contrôle export',
      });
      await expect(unmark).toContainText('Le ticket redevient lisible selon les droits du projet');
      await unmark.getByRole('button', { name: 'Valider' }).click();
      await expect
        .poll(async () => {
          const artifact = (await (
            await page.request.get('/v1/projects/ARI/artifacts/ARI-BUG-0001', { headers })
          ).json()) as { exportControl: string | null };
          return artifact.exportControl;
        })
        .toBeNull();
    } finally {
      // nettoyage : liste BUG, ayants droit du contrôle export, membre e2el62
      await page.request.delete('/v1/projects/ARI/access-lists?tracker=BUG', { headers });
      await page.request.put('/v1/projects/ARI/export-control', {
        data: {
          members: (await exportApi()).members
            .map((m) => m.subject)
            .filter((s) => s !== pm.subject),
        },
        headers,
      });
      await page.request.delete(`/v1/projects/ARI/members/${encodeURIComponent(pm.subject)}`, {
        headers,
      });
      await page.request.put(`/v1/projects/ARI/artifacts/ARI-BUG-0001/marking`, {
        data: { exportControl: null },
        headers,
      });
    }

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
