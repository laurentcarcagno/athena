import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubL65Settings,
  stubL66Settings,
  stubSettings,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Paramètres du projet : membres et accès (L62, phase J — premier lot de paramètres/administration) :
 * `/p/:p/parametres/:s` livré avec ses sections Membres (`/p/:p/parametres/membres`) et Accès
 * (`/p/:p/parametres/acces`) ; le marquage de contrôle export d'un ticket est dans l'en-tête de la fiche
 * (essayé ici en live, et dans `ticket.spec.ts` en stub). Lot L65 : Boards, Automatisations, Baselines et
 * Approbations (`/p/:p/parametres/boards|automatisations|baselines|approbations`). Lot L66 : Intégrations
 * (`/p/:p/parametres/integrations`) — GitLab, dépôts, source d'historique, reconstruction depuis Git,
 * migration des clés.
 *
 * Règle de la phase J : chaque modification (membre, liste d'ayants droit, ayants droit du contrôle export,
 * marquage, board, règle, baseline, exigence d'approbation, décision, dépôt, branchement de webhook,
 * reconstruction, migration des clés) affiche l'aperçu d'impact dans la fenêtre avant le bouton « Valider » —
 * calculé depuis les lectures de l'API, celle-ci n'ayant pas d'opération d'aperçu pour ces ressources
 * (B-19, D-57, B-21, B-22).
 *
 * En mode `stub`, l'API est simulée (`stubSettings`, `stubL65Settings`, `stubL66Settings`, lectures et écritures
 * consignées) ; en mode `live`, les pages sont lues contre la vraie pile et comparées aux réponses de l'API
 * (amorçage `e2el62`, nettoyage en fin de test ; en live ARI, `POST …/baselines` renvoie 503 « Historique
 * GitLab non configuré » — état dit, hors lot, suivi depuis L32 ; idem `GET …/code-repos` 503 « GitLab non
 * configuré » et `POST …/rebuild` / `…/history/migrate-keys` 503, hors lot).
 */

const MEMBRES = `${BASE}p/ARI/parametres/membres`;
const ACCES = `${BASE}p/ARI/parametres/acces`;
const CODE = `${BASE}p/ARI/parametres/code`;
const BOARDS = `${BASE}p/ARI/parametres/boards`;
const AUTOMATISATIONS = `${BASE}p/ARI/parametres/automatisations`;
const BASELINES = `${BASE}p/ARI/parametres/baselines`;
const APPROBATIONS = `${BASE}p/ARI/parametres/approbations`;
const INTEGRATIONS = `${BASE}p/ARI/parametres/integrations`;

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
    await expect(sectionNav.getByRole('link', { name: 'Membres' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(sectionNav.getByRole('link', { name: 'Accès' })).toBeVisible();

    // la liste des membres et de leur rôle
    await expect.poll(() => sim.gets).toContain('GET /v1/projects/ARI/members');
    const table = page.getByRole('grid', { name: 'Membres du projet' });
    await expect(table).toBeVisible();
    // « Ajouté par » nomme la personne (Admin Dev a ajouté User Dev), jamais son identifiant de compte (L86)
    await expect(table.getByText('Admin Dev', { exact: true })).toHaveCount(2);
    await expect(table.getByText('User Dev')).toBeVisible();
    await expect(table.getByRole('gridcell', { name: 'Responsable', exact: true })).toBeVisible();
    await expect(table.getByRole('gridcell', { name: 'Membre', exact: true })).toBeVisible();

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
    const row = table.getByRole('row').filter({ hasText: 'BUG' });
    await row.getByRole('button', { name: 'Actions de BUG' }).click();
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
    const row2 = table.getByRole('row').filter({ hasText: 'BUG' });
    await row2.getByRole('button', { name: 'Actions de BUG' }).click();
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

  test('une section du contrat non livrée (Code) affiche la note de non-livraison sans lire les membres ni les accès', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    const sim = await stubSettings(page);
    await page.goto(CODE);
    await expectStart(page);
    await expect(
      page.getByText('Cette section arrive dans un prochain lot de la nouvelle interface.'),
    ).toBeVisible();
    await expect(
      page
        .getByRole('navigation', { name: 'Sections des paramètres du projet' })
        .getByRole('link', {
          name: 'Code',
        }),
    ).toHaveAttribute('aria-current', 'page');
    expect(sim.gets.some((g) => g.includes('/members') || g.includes('access-lists'))).toBe(false);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });
});

// — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — —
test.describe('Paramètres du projet : API simulée (L65 — boards, automatisations, baselines, approbations)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('section Boards : liste des boards, création avec aperçu d’impact avant validation (POST consigné)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubSettings(page);
    const l65 = await stubL65Settings(page);
    await page.goto(BOARDS);
    await expectStart(page);

    await expect.poll(() => l65.gets).toContain('GET /v1/projects/ARI/boards');
    const table = page.getByRole('grid', { name: 'Boards du projet ARI' });
    await expect(table).toBeVisible();
    await expect(table.getByText('kanban', { exact: true })).toBeVisible();
    await expect(table.getByRole('link', { name: 'Ouvrir' })).toBeVisible();

    // création : aperçu d'impact avant validation, POST consigné, liste relue
    await page.getByRole('button', { name: 'Créer un board' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await page.getByRole('textbox', { name: 'Clé' }).fill('suivi');
    await page.getByRole('textbox', { name: 'Nom', exact: true }).fill('Suivi hebdo');
    await dialog.getByText('Bugs (BUG)').click();
    await page
      .getByRole('textbox', { name: 'Colonnes' })
      .fill('À faire=open\nEn cours=in_progress|3\nFait=done');
    await expect(dialog).toContainText(
      'Le board « Suivi hebdo » (suivi) sera créé avec 3 colonnes sur 1 tracker',
    );
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => l65.writes).toContain('POST /v1/projects/ARI/boards');
    await expect(table.getByText('suivi', { exact: true })).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(sim.writes).toEqual([]);
  });

  test('section Automatisations : liste, création depuis un modèle (POST consigné), désactivation avec aperçu (POST consigné), exécutions (GET consigné)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const l65 = await stubL65Settings(page);
    await page.goto(AUTOMATISATIONS);
    await expectStart(page);

    await expect.poll(() => l65.gets).toContain('GET /v1/projects/ARI/automations');
    const table = page.getByRole('grid', { name: 'Automatisations du projet ARI' });
    await expect(table).toBeVisible();
    await expect(table.getByText('Bug bloquant signalé')).toBeVisible();
    await expect(table.getByText('Active')).toBeVisible();
    await expect(table.getByText('En pause')).toBeVisible();
    await expect(table.getByText('severity = bloquante')).toBeVisible();

    // création depuis le 2e modèle : aperçu d'impact avant validation, POST consigné
    await page
      .getByRole('button', { name: 'Utiliser le modèle : Vérification à planifier' })
      .click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await expect(dialog).toContainText('sera créée active et exécutera 1 action');
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => l65.writes).toContain('POST /v1/projects/ARI/automations');
    await expect(table.getByText('Vérification à planifier')).toBeVisible();

    // désactivation de la règle active : aperçu avant validation, POST consigné
    const row = table.getByRole('row', { name: /Bug bloquant signalé/ });
    await row.getByRole('button', { name: 'Actions — Bug bloquant signalé' }).click();
    await page.getByRole('menuitem', { name: 'Désactiver' }).click();
    const alert = page.getByRole('alertdialog', { name: 'Bug bloquant signalé' });
    await expect(alert.getByText('Aperçu d’impact')).toBeVisible();
    await expect(alert).toContainText('sera désactivée : elle n’exécutera plus aucune action');
    await alert.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => l65.writes).toContain('POST /v1/automations/r1/disable');

    // historique des exécutions
    await row.getByRole('button', { name: 'Actions — Bug bloquant signalé' }).click();
    await page.getByRole('menuitem', { name: 'Exécutions' }).click();
    const runs = page.getByRole('dialog', { name: 'Exécutions de « Bug bloquant signalé »' });
    await expect(runs.getByText('ARI-BUG-0001')).toBeVisible();
    await expect.poll(() => l65.gets).toContain('GET /v1/automations/r1/runs');

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('section Baselines : liste, comparaison (GET consigné), export CSV (téléchargement), création avec aperçu (POST consigné)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const l65 = await stubL65Settings(page);
    await page.goto(BASELINES);
    await expectStart(page);

    await expect.poll(() => l65.gets).toContain('GET /v1/projects/ARI/baselines');
    const table = page.getByRole('grid', { name: 'Baselines du projet ARI' });
    await expect(table).toBeVisible();
    await expect(table.getByText('v2.0')).toBeVisible();
    await expect(table.getByText('v1.0')).toBeVisible();
    await expect(table.getByText('abcdef12')).toBeVisible();

    // comparaison par défaut (v1.0 → v2.0)
    await page.getByRole('button', { name: 'Comparer' }).click();
    await expect(page.getByText('v1.0 → v2.0 : 6 différences.')).toBeVisible();
    await expect
      .poll(() => l65.gets)
      .toContain('GET /v1/projects/ARI/baselines-diff?from=v1.0&to=v2.0');
    await expect(page.getByText('ARI-BUG-0007')).toBeVisible();
    await expect(page.getByText('URD-12')).toBeVisible();

    // export CSV : GET consigné et téléchargement nommé
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Exporter en CSV' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('baselines-ARI-v1.0-v2.0.csv');
    await expect
      .poll(() => l65.gets)
      .toContain('GET /v1/projects/ARI/baselines-diff/export?from=v1.0&to=v2.0');

    // création avec aperçu d'impact avant validation, POST consigné
    await page.getByRole('button', { name: 'Figer une baseline' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await page.getByRole('textbox', { name: 'Nom', exact: true }).fill('e2e-v3');
    await expect(dialog).toContainText('La baseline « e2e-v3 » figera l’état courant du projet');
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => l65.writes).toContain('POST /v1/projects/ARI/baselines');
    await expect(table.getByText('e2e-v3', { exact: true })).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('section Approbations : liste et états, exigence avec aperçu (PUT consigné), décision du rôle qa (POST consigné)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    // session admin + qa : la décision est réservée au rôle assurance qualité étatique
    await page.route('**/auth/session', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          authenticated: true,
          csrf: 'csrf-simule',
          user: {
            id: 'u1',
            username: 'admin.dev',
            name: 'Admin Dev',
            email: null,
            roles: ['athena-admin', 'athena-qa'],
            groups: [],
          },
        }),
      }),
    );
    const l65 = await stubL65Settings(page);
    await page.goto(APPROBATIONS);
    await expectStart(page);

    await expect.poll(() => l65.gets).toContain('GET /v1/projects/ARI/approvals');
    const table = page.getByRole('grid', { name: 'Approbations du projet ARI' });
    await expect(table).toBeVisible();
    await expect(table.getByText('V2.0')).toBeVisible();
    await expect(table.getByText('En attente')).toBeVisible();
    await expect(table.getByText('Non requise')).toBeVisible();
    await expect(table.getByText(/Approuvée par Qa Dev/)).toBeVisible();

    // lever l'exigence sur le jalon V2.0 : aperçu avant validation, PUT consigné
    await page.getByRole('button', { name: 'Ne plus exiger V2.0' }).click();
    const alert = page.getByRole('alertdialog', { name: 'Ne plus exiger l’approbation de V2.0 ?' });
    await expect(alert.getByText('Aperçu d’impact')).toBeVisible();
    await expect(alert).toContainText('ne sera plus exigée pour Jalon « V2.0 »');
    await alert.getByRole('button', { name: 'Valider' }).click();
    await expect
      .poll(() => l65.writes)
      .toContain('PUT /v1/projects/ARI/approvals/release/V2.0/required');

    // décision d'approbation (rôle qa) : aperçu avant validation, POST consigné
    await page.getByRole('button', { name: 'Approuver v1.0' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Approuver v1.0' });
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await expect(dialog).toContainText('décision « approuvée » sur Baseline « v1.0 »');
    await page.getByRole('textbox', { name: 'Commentaire (facultatif)' }).fill('revu');
    await dialog.getByRole('button', { name: 'Approuver' }).click();
    await expect
      .poll(() => l65.writes)
      .toContain('POST /v1/projects/ARI/approvals/baseline/v1.0/decision');

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

// — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — —
test.describe('Paramètres du projet : API simulée (L66 — intégrations)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('section Intégrations : dépôts (liste, ajout avec aperçu, POST consigné), branchements GitLab et source d’historique (adresse + secret affichés une seule fois, POST consignés)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const l66 = await stubL66Settings(page);
    await page.goto(INTEGRATIONS);
    await expectStart(page);

    // entrée courante de la navigation de section
    const sectionNav = page.getByRole('navigation', { name: 'Sections des paramètres du projet' });
    await expect(sectionNav.getByRole('link', { name: 'Intégrations' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // dépôts : liste lue, ajout avec aperçu d'impact avant validation, POST consigné, liste relue
    await expect.poll(() => l66.gets).toContain('GET /v1/projects/ARI/code-repos');
    const table = page.getByRole('grid', {
      name: 'Dépôts de code reliés au projet ARI',
    });
    await expect(table).toBeVisible();
    await expect(table.getByText('groupe/ariane', { exact: true })).toBeVisible();
    await expect(table.getByText('groupe/ariane-docs', { exact: true })).toBeVisible();
    await expect(table.getByText('release')).toBeVisible();

    await page.getByRole('button', { name: 'Ajouter un dépôt' }).click();
    const addDialog = page.getByRole('dialog', { name: 'Ajouter un dépôt' });
    await expect(addDialog.getByText('Aperçu d’impact')).toBeVisible();
    await page.getByRole('textbox', { name: 'Chemin du dépôt GitLab' }).fill('groupe/ariane-tools');
    await page.getByRole('textbox', { name: 'Branche par défaut' }).fill('develop');
    await expect(addDialog).toContainText(
      'Le dépôt GitLab « groupe/ariane-tools » (branche par défaut « develop ») sera relié au projet',
    );
    await addDialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => l66.writes).toContain('POST /v1/projects/ARI/code-repos');
    await expect(table.getByText('groupe/ariane-tools', { exact: true })).toBeVisible();

    // branchement GitLab : aperçu, POST consigné, adresse absolue et secret affichés une seule fois
    await page.getByRole('button', { name: 'Relier GitLab' }).click();
    const gitlabDialog = page.getByRole('alertdialog', { name: 'Relier GitLab' });
    await expect(gitlabDialog.getByText('Aperçu d’impact')).toBeVisible();
    await expect(gitlabDialog).toContainText('Un nouveau secret de webhook GitLab sera créé');
    await gitlabDialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => l66.writes).toContain('POST /v1/projects/ARI/integrations/gitlab');
    await expect(gitlabDialog).toContainText('/hooks/in/gitlab/demo/ARI');
    await expect(
      gitlabDialog.getByText('glhook_simule0123456789abcdef0123456789abcdef'),
    ).toBeVisible();
    await expect(gitlabDialog).toContainText('affiché qu’une seule fois');
    await gitlabDialog.getByRole('button', { name: 'Fermer' }).click();

    // source d'historique : idem
    await page.getByRole('button', { name: 'Définir la source d’historique' }).click();
    const historyDialog = page.getByRole('alertdialog', {
      name: 'Relier la source d’historique',
    });
    await expect(historyDialog.getByText('Aperçu d’impact')).toBeVisible();
    await historyDialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => l66.writes).toContain('POST /v1/projects/ARI/integrations/history');
    await expect(historyDialog).toContainText('/hooks/in/history/demo/ARI');
    await expect(
      historyDialog.getByText('glhook_hist0123456789abcdef0123456789abcdef'),
    ).toBeVisible();
    await historyDialog.getByRole('button', { name: 'Fermer' }).click();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('section Intégrations : reconstruction depuis Git et migration des clés, aperçu d’impact avant validation (POST consignés, résultats affichés)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const l66 = await stubL66Settings(page);
    await page.goto(INTEGRATIONS);
    await expectStart(page);
    await expect.poll(() => l66.gets).toContain('GET /v1/projects/ARI/code-repos');

    // reconstruction : aperçu avant validation, POST consigné, résultat affiché
    await page.getByRole('button', { name: 'Reconstruire depuis Git' }).click();
    const rebuildDialog = page.getByRole('alertdialog', {
      name: 'Reconstruire le projet depuis Git ?',
    });
    await expect(rebuildDialog.getByText('Aperçu d’impact')).toBeVisible();
    await expect(rebuildDialog).toContainText(
      'Le projet ARI sera reconstruit depuis le dépôt d’historique Git',
    );
    await rebuildDialog.getByRole('button', { name: 'Reconstruire' }).click();
    await expect.poll(() => l66.writes).toContain('POST /v1/projects/ARI/rebuild');
    await expect(rebuildDialog).toContainText('Reconstruit depuis Git : 2 trackers, 5 tickets.');
    await rebuildDialog.getByRole('button', { name: 'Fermer' }).click();

    // migration des clés : aperçu, POST consigné, résultat avec commit tronqué
    await page.getByRole('button', { name: 'Migrer les clés' }).click();
    const migrateDialog = page.getByRole('alertdialog', {
      name: 'Migrer les clés de l’historique ?',
    });
    await expect(migrateDialog.getByText('Aperçu d’impact')).toBeVisible();
    await expect(migrateDialog).toContainText(
      'ancien format de clé seront renommés en un seul commit',
    );
    await migrateDialog.getByRole('button', { name: 'Migrer' }).click();
    await expect.poll(() => l66.writes).toContain('POST /v1/projects/ARI/history/migrate-keys');
    await expect(migrateDialog).toContainText(
      'Migration des clés : 3 fichiers renommés, 1 supprimé, commit abc1234d.',
    );
    await migrateDialog.getByRole('button', { name: 'Fermer' }).click();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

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
      const row = table.getByRole('row').filter({ hasText: 'pm.dev' });
      await row.getByRole('button', { name: 'Actions de Chef Projet' }).click();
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
      const bugRow = grid.getByRole('row').filter({ hasText: 'BUG' });
      await bugRow.getByRole('button', { name: 'Actions de BUG' }).click();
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
      const bugRow2 = grid.getByRole('row').filter({ hasText: 'BUG' });
      await bugRow2.getByRole('button', { name: 'Actions de BUG' }).click();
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

test.describe('Paramètres du projet : live sur 3100 (L65)', () => {
  test.skip(STUB, 'Mode stub : le parcours simulé est joué plus haut.');

  test('boards, automatisations, baselines (503 dit) et approbations contre la vraie pile — comparés aux réponses de l’API, exigence d’approbation posée puis rendue', async ({
    page,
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

    const getJson = async (path: string) =>
      (await (await page.request.get(path, { headers })).json()) as unknown;

    try {
      // — section Boards : la page rend la même liste que l'API —
      const apiBoards = (await getJson('/v1/projects/ARI/boards')) as {
        key: string;
        name: string;
      }[];
      await page.goto(BOARDS);
      await expectStart(page);
      const boardTable = page.getByRole('grid', { name: 'Boards du projet ARI' });
      if (apiBoards.length === 0) {
        await expect(page.getByText('Aucun board configuré pour le moment.')).toBeVisible();
      } else {
        await expect(boardTable).toBeVisible();
        for (const b of apiBoards) await expect(boardTable.getByText(b.key)).toBeVisible();
      }

      // — section Automatisations : la page rend les mêmes règles que l'API —
      const apiRules = (await getJson('/v1/projects/ARI/automations')) as {
        id: string;
        name: string;
        enabled: boolean;
      }[];
      await page.goto(AUTOMATISATIONS);
      await expectStart(page);
      const ruleTable = page.getByRole('grid', { name: 'Automatisations du projet ARI' });
      if (apiRules.length === 0) {
        await expect(page.getByText('Aucune automatisation pour le moment.')).toBeVisible();
      } else {
        await expect(ruleTable).toBeVisible();
        for (const r of apiRules) await expect(ruleTable.getByText(r.name)).toBeVisible();
        // l'historique des exécutions de la première règle est lu par la page
        await ruleTable
          .getByRole('row', {
            name: new RegExp(apiRules[0]!.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
          })
          .getByRole('button', { name: `Actions — ${apiRules[0]!.name}` })
          .click();
        await page.getByRole('menuitem', { name: 'Exécutions' }).click();
        const runs = page.getByRole('dialog', { name: `Exécutions de « ${apiRules[0]!.name} »` });
        const apiRuns = (await getJson(`/v1/automations/${apiRules[0]!.id}/runs`)) as {
          artifactKey: string;
        }[];
        if (apiRuns.length === 0)
          await expect(
            runs.getByText('Aucune exécution enregistrée pour le moment.'),
          ).toBeVisible();
        else for (const r of apiRuns) await expect(runs.getByText(r.artifactKey)).toBeVisible();
        await runs.getByRole('button', { name: 'Fermer' }).click();
      }

      // — section Baselines : en live ARI, pas de dépôt GitLab → 503, dit tel quel par la page —
      const baselinesStatus = (
        await page.request.get('/v1/projects/ARI/baselines', { headers })
      ).status();
      await page.goto(BASELINES);
      await expectStart(page);
      if (baselinesStatus === 503) {
        await expect(page.getByText('Les baselines n’ont pas pu être lues.')).toBeVisible();
        await expect(page.getByText(/Historique GitLab non configuré/)).toBeVisible();
        await expect(
          page.getByText(
            'L’historique GitLab n’est pas configuré : la lecture et la création des baselines sont indisponibles ici.',
          ),
        ).toBeVisible();
      } else {
        const apiBaselines = (await getJson('/v1/projects/ARI/baselines')) as { name: string }[];
        const baselineTable = page.getByRole('grid', { name: 'Baselines du projet ARI' });
        await expect(baselineTable).toBeVisible();
        for (const b of apiBaselines) await expect(baselineTable.getByText(b.name)).toBeVisible();
      }

      // — section Approbations : la page rend les mêmes objets que l'API ; exigence posée depuis la page, vérifiée à l'API, puis rendue —
      const apiApprovals = (await getJson('/v1/projects/ARI/approvals')) as {
        type: string;
        ref: string;
        requiresApproval: boolean;
        state: string;
      }[];
      await page.goto(APPROBATIONS);
      await expectStart(page);
      const approvalTable = page.getByRole('grid', { name: 'Approbations du projet ARI' });
      if (apiApprovals.length === 0) {
        await expect(page.getByText('Aucun jalon ni baseline.')).toBeVisible();
      } else {
        await expect(approvalTable).toBeVisible();
        for (const a of apiApprovals) await expect(approvalTable.getByText(a.ref)).toBeVisible();
        // exigence sur le premier objet, depuis la page (aperçu d'impact avant validation), vérifiée à l'API
        const target = apiApprovals.find((a) => !a.requiresApproval) ?? apiApprovals[0]!;
        const want = !target.requiresApproval;
        await page
          .getByRole('button', {
            name: `${want ? 'Exiger l’approbation' : 'Ne plus exiger'} ${target.ref}`,
          })
          .click();
        const alert = page.getByRole('alertdialog');
        await expect(alert.getByText('Aperçu d’impact')).toBeVisible();
        await alert.getByRole('button', { name: 'Valider' }).click();
        await expect
          .poll(async () => {
            const list = (await getJson('/v1/projects/ARI/approvals')) as {
              type: string;
              ref: string;
              requiresApproval: boolean;
            }[];
            return list.find((a) => a.type === target.type && a.ref === target.ref)
              ?.requiresApproval;
          })
          .toBe(want);
        // rendu à l'état de départ
        await page.request.put(
          `/v1/projects/ARI/approvals/${target.type}/${encodeURIComponent(target.ref)}/required`,
          { data: { required: target.requiresApproval }, headers },
        );
      }
    } finally {
      // rien à nettoyer : aucune écriture persistante hors l'exigence rendue ci-dessus
    }

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    // le 503 connu de GET …/baselines en live ARI (pas de dépôt GitLab, hors lot, suivi depuis L32) est journalisé par le navigateur : filtré
    expect(
      errors.filter((e) => !/503/.test(e) || !e.includes('/baselines')),
      `erreurs : ${errors.join(' | ')}`,
    ).toEqual([]);
  });
});

test.describe('Paramètres du projet : live sur 3100 (L66 — intégrations)', () => {
  test.skip(STUB, 'Mode stub : le parcours simulé est joué plus haut.');

  test('section Intégrations contre la vraie pile : dépôts (503 « GitLab non configuré » dit tel quel en live ARI, hors lot), branchement GitLab (adresse + secret), reconstruction et migration des clés (503 dites, hors lot)', async ({
    page,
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

    // — dépôts : la page rend la même liste que l'API, ou dit la 503 tel quel (live ARI : pas de GitLab) —
    const reposStatus = (
      await page.request.get('/v1/projects/ARI/code-repos', { headers })
    ).status();
    await page.goto(INTEGRATIONS);
    await expectStart(page);
    if (reposStatus === 503) {
      await expect(page.getByText('Les dépôts n’ont pas pu être lus.')).toBeVisible();
      await expect(page.getByText(/GitLab non configuré/)).toBeVisible();
      await expect(
        page.getByText(
          'GitLab n’est pas configuré : la lecture et l’ajout de dépôts sont indisponibles ici.',
        ),
      ).toBeVisible();
    } else {
      const apiRepos = (await (
        await page.request.get('/v1/projects/ARI/code-repos', { headers })
      ).json()) as { path: string; defaultBranch: string }[];
      const table = page.getByRole('grid', { name: 'Dépôts de code reliés au projet ARI' });
      if (apiRepos.length === 0) {
        await expect(page.getByText('Aucun dépôt relié pour le moment.')).toBeVisible();
      } else {
        await expect(table).toBeVisible();
        for (const r of apiRepos)
          await expect(table.getByText(r.path, { exact: true })).toBeVisible();
      }
    }

    // — branchement GitLab : aperçu d'impact avant validation, POST vérifié à l'API, adresse + secret affichés une seule fois —
    await page.getByRole('button', { name: 'Relier GitLab' }).click();
    const gitlabDialog = page.getByRole('alertdialog', { name: 'Relier GitLab' });
    await expect(gitlabDialog.getByText('Aperçu d’impact')).toBeVisible();
    await expect(gitlabDialog).toContainText('Un nouveau secret de webhook GitLab sera créé');
    const gitlabPostPromise = page.waitForResponse(
      (r) =>
        r.request().method() === 'POST' && r.url().includes('/v1/projects/ARI/integrations/gitlab'),
    );
    await gitlabDialog.getByRole('button', { name: 'Valider' }).click();
    const gitlabPost = await gitlabPostPromise;
    if (gitlabPost.ok()) {
      // OpenBao branché : adresse absolue et secret affichés une seule fois
      const hook = (await gitlabPost.json()) as { path: string; secret: string };
      expect(hook.path).toBe('/hooks/in/gitlab/demo/ARI');
      expect(hook.secret).toMatch(/^glhook_[0-9a-f]{64}$/);
      await expect(gitlabDialog).toContainText(hook.path);
      await expect(gitlabDialog.getByText(hook.secret)).toBeVisible();
      await expect(gitlabDialog).toContainText('affiché qu’une seule fois');
      await gitlabDialog.getByRole('button', { name: 'Fermer' }).click();
    } else {
      // API lancée sans OpenBao (apiEnv) : le refus est dit tel quel dans la fenêtre
      const body = (await gitlabPost.json()) as { message?: string };
      expect(gitlabPost.status()).toBe(500);
      await expect(gitlabDialog).toContainText(
        `Le branchement a été refusé : ${body.message ?? ''}`,
      );
      await gitlabDialog.getByLabel('Annuler').click();
    }

    // — reconstruction depuis Git : en live ARI, 503 « Historique GitLab non configuré », dit tel quel (hors lot, suivi depuis L32) —
    await page.getByRole('button', { name: 'Reconstruire depuis Git' }).click();
    const rebuildDialog = page.getByRole('alertdialog', {
      name: 'Reconstruire le projet depuis Git ?',
    });
    await expect(rebuildDialog.getByText('Aperçu d’impact')).toBeVisible();
    const rebuildPostPromise = page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().includes('/v1/projects/ARI/rebuild'),
    );
    await rebuildDialog.getByRole('button', { name: 'Reconstruire' }).click();
    const rebuildPost = await rebuildPostPromise;
    expect(rebuildPost.status()).toBe(503);
    await expect(rebuildDialog).toContainText(
      'La reconstruction a été refusée : Historique GitLab non configuré.',
    );
    await rebuildDialog.getByLabel('Annuler').click();

    // — migration des clés : idem (503, hors lot) —
    await page.getByRole('button', { name: 'Migrer les clés' }).click();
    const migrateDialog = page.getByRole('alertdialog', {
      name: 'Migrer les clés de l’historique ?',
    });
    await expect(migrateDialog.getByText('Aperçu d’impact')).toBeVisible();
    const migratePostPromise = page.waitForResponse(
      (r) =>
        r.request().method() === 'POST' &&
        r.url().includes('/v1/projects/ARI/history/migrate-keys'),
    );
    await migrateDialog.getByRole('button', { name: 'Migrer' }).click();
    const migratePost = await migratePostPromise;
    expect(migratePost.status()).toBe(503);
    await expect(migrateDialog).toContainText(
      'La migration a été refusée : Historique GitLab non configuré.',
    );
    await migrateDialog.getByLabel('Annuler').click();

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    // les erreurs connues de cet environnement live sont journalisées par le navigateur : filtrées —
    // 503 « GitLab non configuré » / « Historique GitLab non configuré » (pas de dépôt GitLab sur ARI :
    // /code-repos, /rebuild, /history/migrate-keys — hors lot, suivi depuis L32) et 500 « OpenBao non configuré »
    // sur /integrations/gitlab|history (l'API de test est lancée sans OPENBAO_ADDR, apiEnv)
    expect(
      errors.filter(
        (e) =>
          (!/503/.test(e) || !/(code-repos|rebuild|migrate-keys)/.test(e)) &&
          (!/500/.test(e) || !/integrations\/(gitlab|history)/.test(e)),
      ),
      `erreurs : ${errors.join(' | ')}`,
    ).toEqual([]);
  });
});
