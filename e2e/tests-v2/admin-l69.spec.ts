import { expect, test } from '@playwright/test';
import {
  BASE,
  STUB,
  expectStart,
  login,
  stubApi,
  stubL66Settings,
  stubL69Admin,
  stubL69Settings,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Administration, troisième partie (L69, phase J — dernier lot de la phase) : les quatre dernières sections de
 * `/admin/:s` — plugins avec les types de champ (`/admin/plugins`), webhooks avec livraisons et rejeu
 * (`/admin/webhooks`), état de la plateforme (`/admin/etat-de-la-plateforme`), RGPD (`/admin/rgpd`) — et, côté
 * Paramètres du projet, la source entrante de la section Intégrations et la section Import Jira/Tuleap
 * (`/p/:p/parametres/import`) avec son rapport. Règle de la phase J : aperçu d'impact avant « Valider »
 * (calculé côté client, B-25 ; pour l'import, la simulation `dryRun` de l'API).
 *
 * En mode `stub`, l'API est simulée (`stubL69Admin`, `stubL69Settings`) et les écritures consignées ; en mode
 * `live`, les sections sont lues contre la vraie pile et un import Jira est simulé (`dryRun`, sans écriture).
 */

const PLUGINS = `${BASE}admin/plugins`;
const WEBHOOKS = `${BASE}admin/webhooks`;
const ETAT = `${BASE}admin/etat-de-la-plateforme`;
const RGPD = `${BASE}admin/rgpd`;
const INTEGRATIONS = `${BASE}p/ARI/parametres/integrations`;
const IMPORT = `${BASE}p/ARI/parametres/import`;

const PACKAGE = JSON.stringify({
  package: {
    manifest: {
      id: 'com.exemple.couleurs',
      name: 'Couleurs',
      version: '1.3.0',
      athena: '1.0',
      publisher: 'exemple',
      permissions: ['storage', 'artifacts:read'],
      contributes: {
        fieldTypes: ['hex-color'],
        hooks: ['artifact.created'],
        actions: [],
        widgets: [],
        connectors: [],
      },
    },
    code: 'athena.registerFieldType("hex-color", v)',
    signature: 'c2ln',
  },
});

const MAPPING = JSON.stringify({
  action: 'create',
  tracker: 'BUG',
  values: { title: '{{$.issue.title}}', external: { from: '$.issue.key' } },
  idempotencyKey: '$.id',
});

const CONFIG_JIRA = JSON.stringify({
  trackerByType: { Bug: 'BUG' },
  defaultTracker: 'BUG',
  statusMap: { 'To Do': 'idea' },
  fieldMap: { Summary: 'title' },
});

const CSV = 'Issue key,Issue Type,Status,Summary\nARI-1,Bug,To Do,Premier bug\n';

test.describe('Administration L69 : API simulée', () => {
  test.skip(!STUB, 'Mode live : la même chose est essayée contre la vraie pile plus bas.');

  test('plugins : liste + types de champ, installation avec aperçu d’impact avant Valider (POST consigné) — CSP propre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL69Admin(page);
    await page.goto(PLUGINS);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Administration' })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Sections de l’administration' });
    await expect(nav.getByRole('link', { name: 'Plugins', current: 'page' })).toBeVisible();
    const table = page.getByRole('grid', { name: 'Plugins installés' });
    await expect(table).toBeVisible();
    await expect(table.getByText('Couleurs').first()).toBeVisible();
    await expect(table.getByText('com.exemple.couleurs', { exact: true }).first()).toBeVisible();
    // types de champ : natifs et « · plugin »
    await expect(page.getByText('hex-color')).toBeVisible();
    await expect(page.getByText('· plugin', { exact: true })).toBeVisible();
    expect(calls.gets).toContain('GET /v1/plugins');
    expect(calls.gets).toContain('GET /v1/field-types');

    // installation : aperçu d'impact avant « Installer »
    await page.getByRole('button', { name: 'Installer un plugin' }).click();
    const dialog = page.getByRole('dialog', { name: 'Installer un plugin ?' });
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await dialog.getByLabel('Paquet du plugin (JSON signé)').fill(PACKAGE);
    await dialog.getByRole('checkbox', { name: /stockage/ }).check({ force: true });
    await expect(
      dialog.getByText(/Couleurs \(com\.exemple\.couleurs\) — 1\.3\.0, exemple/),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Installer' }).click();
    await expect(page.getByText(/est installé\./)).toBeVisible();
    const post = calls.writes.find((w) => w.method === 'POST' && w.url === '/v1/plugins');
    expect((post?.body as { granted: string[] }).granted).toEqual(['storage']);

    // désactivation : aperçu avant « Désactiver », POST …/:id/disable consigné
    const row = table.getByRole('row', { name: /com\.exemple\.couleurs/ });
    await row.getByRole('switch', { name: 'Désactiver le plugin Couleurs' }).click({ force: true });
    const toggle = page.getByRole('alertdialog', { name: 'Désactiver le plugin Couleurs ?' });
    await expect(toggle.getByText('Aperçu d’impact')).toBeVisible();
    await expect(toggle.getByText(/échec fermé/)).toBeVisible();
    await toggle.getByRole('button', { name: 'Désactiver' }).click();
    await expect(
      calls.writes.some(
        (w) => w.method === 'POST' && w.url === '/v1/plugins/com.exemple.couleurs/disable',
      ),
    ).toBe(true);

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('webhooks : liste, création avec aperçu + secret affiché une seule fois, livraisons et rejeu (POST consignés)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL69Admin(page);
    await page.goto(WEBHOOKS);
    await expectStart(page);
    const table = page.getByRole('grid', { name: 'Abonnements webhooks' });
    await expect(table).toBeVisible();
    await expect(table.getByText('https://hooks.example/athena').first()).toBeVisible();
    await expect(table.getByText('artifact.*').first()).toBeVisible();
    expect(calls.gets).toContain('GET /v1/webhooks');

    // création : aperçu avant « Créer », puis secret affiché une seule fois
    await page.getByRole('button', { name: 'Créer un webhook' }).click();
    const dialog = page.getByRole('dialog', { name: 'Créer un webhook ?' });
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await dialog.getByLabel('Adresse HTTPS').fill('https://hooks2.example/athena');
    await dialog
      .getByLabel('Types d’événements (séparés par des virgules)')
      .fill('artifact.created, comment.created');
    await dialog.getByRole('button', { name: 'Créer' }).click();
    const post = calls.writes.find((w) => w.method === 'POST' && w.url === '/v1/webhooks');
    expect(post?.body).toEqual({
      url: 'https://hooks2.example/athena',
      eventTypes: ['artifact.created', 'comment.created'],
    });
    const secretDialog = page.getByRole('dialog', { name: 'Webhook créé' });
    await expect(secretDialog.getByText('whsec_stub')).toBeVisible();
    await expect(secretDialog.getByText(/une seule fois/)).toBeVisible();
    await secretDialog.getByRole('button', { name: 'Fermer' }).last().click();

    // livraisons du premier abonnement, puis rejeu avec aperçu
    await table
      .getByRole('button', { name: /Livraisons de https:\/\/hooks\.example\/athena/ })
      .click();
    const deliveriesTable = page.getByRole('grid', { name: 'Livraisons du webhook' });
    await expect(deliveriesTable).toBeVisible();
    await expect(deliveriesTable.getByText('artifact.created')).toBeVisible();
    await expect(deliveriesTable.getByText('En échec')).toBeVisible();
    expect(calls.gets).toContain('GET /v1/webhooks/w1/deliveries');
    const row = deliveriesTable.getByRole('row', { name: /artifact\.created/ });
    await row.getByRole('button', { name: 'Rejouer' }).click();
    const replay = page.getByRole('alertdialog', { name: 'Rejouer cette livraison ?' });
    await expect(replay.getByText('Aperçu d’impact')).toBeVisible();
    await expect(replay.getByText(/repass.*en attente/)).toBeVisible();
    await replay.getByRole('button', { name: 'Rejouer' }).click();
    await expect(
      calls.writes.some(
        (w) => w.method === 'POST' && w.url === '/v1/webhooks/deliveries/d1/replay',
      ),
    ).toBe(true);

    expect(errors).toEqual([]);
    expect(unexpected).toEqual([]);
  });

  test('état de la plateforme : compteurs et santé en lecture seule (GET consigné, aucune écriture)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL69Admin(page);
    await page.goto(ETAT);
    await expectStart(page);
    await expect(
      page.getByRole('heading', { level: 2, name: 'État de la plateforme' }),
    ).toBeVisible();
    await expect(page.getByText('Échecs à traiter')).toBeVisible();
    await expect(page.getByText(/2 événements en attente/)).toBeVisible();
    await expect(page.getByText(/1 livraison définitivement en échec/)).toBeVisible();
    await expect(page.getByText(/2 jetons expirent/)).toBeVisible();
    expect(calls.gets).toContain('GET /v1/admin/platform-status');
    expect(calls.writes).toEqual([]);
    expect(errors).toEqual([]);
    expect(unexpected).toEqual([]);
  });

  test('RGPD : export (lien) et suppression d’un compte avec mot de confirmation + aperçu (POST consigné)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL69Admin(page);
    await page.goto(RGPD);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 2, name: 'RGPD' })).toBeVisible();
    expect(calls.gets).toContain('GET /v1/users');

    await page.getByLabel('Compte concerné').click();
    await page.getByRole('option', { name: 'Jean Dupont (jean.dupont)' }).click();
    const exportLink = page.getByRole('link', { name: 'Exporter les données du compte' });
    await expect(exportLink).toHaveAttribute('href', '/v1/admin/users/sub-1/data-export');

    await page.getByRole('button', { name: 'Supprimer le compte' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Supprimer le compte de Jean Dupont ?' });
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await expect(dialog.getByText(/pseudonymisé/)).toBeVisible();
    await expect(dialog.getByText('effacer')).toBeVisible();
    // Valider inactif tant que le mot de confirmation ne correspond pas
    await expect(dialog.getByRole('button', { name: 'Supprimer définitivement' })).toBeDisabled();
    await dialog.getByLabel('Confirmation').fill('effacer');
    await dialog.getByRole('button', { name: 'Supprimer définitivement' }).click();
    const post = calls.writes.find(
      (w) => w.method === 'POST' && w.url === '/v1/admin/users/sub-1/erase',
    );
    expect(post?.body).toEqual({ confirm: 'effacer' });
    const result = page.getByRole('dialog', { name: 'Compte supprimé' });
    await expect(result.getByText(/effacé-abc123/)).toBeVisible();
    await expect(result.getByText(/1 jeton révoqué/)).toBeVisible();

    expect(errors).toEqual([]);
    expect(unexpected).toEqual([]);
  });

  test('Paramètres du projet, Intégrations : source entrante avec aperçu, adresse + secret affichés une seule fois (POST consigné)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubL66Settings(page);
    const calls = await stubL69Settings(page);
    await page.goto(INTEGRATIONS);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 3, name: 'Sources entrantes' })).toBeVisible();
    await page.getByRole('button', { name: 'Créer une source entrante' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Créer une source entrante ?' });
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await dialog.getByLabel('Nom de la source').fill('github-issues');
    await dialog.getByLabel('Mappage (JSON)').fill(MAPPING);
    await expect(dialog.getByText(/\/hooks\/in\/source\/<org>\/ARI\/github-issues/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Créer' }).click();
    const post = calls.writes.find(
      (w) => w.method === 'POST' && w.url === '/v1/projects/ARI/inbound-sources',
    );
    expect((post?.body as { name: string }).name).toBe('github-issues');
    const created = page.getByRole('alertdialog', { name: 'Source entrante créée' });
    await expect(created.getByText(/hooks\/in\/source\/org\/ARI\/github-issues/)).toBeVisible();
    await expect(created.getByText('inb_stub')).toBeVisible();
    expect(errors).toEqual([]);
    expect(unexpected).toEqual([]);
  });

  test('Paramètres du projet, Import : simulation (dryRun, aperçu) puis import appliqué — deux POST consignés, rapports affichés', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const calls = await stubL69Settings(page);
    await page.goto(IMPORT);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 2, name: 'Import' })).toBeVisible();
    await page.getByLabel('Contenu à importer').fill(CSV);
    await page.getByLabel('Configuration (JSON)').fill(CONFIG_JIRA);

    // simulation : POST dryRun=true consigné, rapport « Simulation » affiché
    await page.getByRole('button', { name: 'Simuler' }).click();
    await expect(page.getByText('Simulation (rien n’a été écrit)')).toBeVisible();
    await expect(page.getByText('1 ligne lue', { exact: true })).toBeVisible();
    const sim = calls.writes.find((w) => w.url === '/v1/projects/ARI/import');
    expect((sim?.body as { dryRun: boolean }).dryRun).toBe(true);

    // import appliqué : la fenêtre rappelle la simulation avant « Importer », POST dryRun=false
    await page.getByRole('button', { name: 'Importer' }).click();
    const dialog = page.getByRole('alertdialog', { name: 'Importer pour de vrai ?' });
    await expect(dialog.getByText('Aperçu d’impact')).toBeVisible();
    await expect(dialog.getByText(/rapport exact de l’import/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Importer' }).click();
    await expect(page.getByText('Import appliqué')).toBeVisible();
    await expect(page.getByText('1 ticket créé', { exact: true })).toBeVisible();
    expect(
      calls.writes.filter(
        (w) =>
          w.url === '/v1/projects/ARI/import' && (w.body as { dryRun: boolean }).dryRun === false,
      ).length,
    ).toBe(1);

    expect(errors).toEqual([]);
    expect(unexpected).toEqual([]);
  });
});

test.describe('Administration L69 : live', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('les quatre sections se lisent contre la vraie pile ; import Jira simulé (dryRun, sans écriture)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, PLUGINS);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Administration' })).toBeVisible();

    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf };
    for (const [address, title, api] of [
      [PLUGINS, 'Plugins', '/v1/plugins'],
      [WEBHOOKS, 'Webhooks', '/v1/webhooks'],
      [ETAT, 'État de la plateforme', '/v1/admin/platform-status'],
      [RGPD, 'RGPD', '/v1/users'],
    ] as const) {
      await page.goto(address);
      await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
      const body = await page.request.get(api, { headers });
      expect(body.ok(), `${api} répond`).toBe(true);
    }
    // types de champ lus par la section Plugins
    await page.goto(PLUGINS);
    await expect(page.getByRole('heading', { level: 2, name: 'Plugins' })).toBeVisible();
    const fieldTypes = (await (
      await page.request.get('/v1/field-types', { headers })
    ).json()) as string[];
    expect(fieldTypes.length).toBeGreaterThanOrEqual(8);
    await expect(page.getByRole('heading', { name: 'Types de champ' })).toBeVisible();

    // import Jira simulé depuis la page Import : dryRun, rien n'est écrit, le rapport s'affiche
    await page.goto(IMPORT);
    await expect(page.getByRole('heading', { level: 2, name: 'Import' })).toBeVisible();
    await page.getByLabel('Contenu à importer').fill(CSV);
    await page.getByLabel('Configuration (JSON)').fill(CONFIG_JIRA);
    await page.getByRole('button', { name: 'Simuler' }).click();
    await expect(page.getByText('Simulation (rien n’a été écrit)')).toBeVisible();
    await expect(page.getByText(/ligne lue/, { exact: false }).first()).toBeVisible();

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
