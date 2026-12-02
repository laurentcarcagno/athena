import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubConformite,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Rapport Conformité (L49, motif M-Analyse) : `/p/:p/rapports/conformite` — conformité par clause et catégorie avec
 * export CSV marqué (`GET …/conformity`, `GET …/conformity/export`), import de clauses (`POST …/clauses/import`,
 * rapport ligne par ligne), matrice de tailoring clause × catégorie (`GET …/tailoring`, `PUT …/tailoring`,
 * `DELETE …/tailoring/:category/:clause`) et phases, critères et gates du gabarit (`GET …/template`,
 * `PUT …/template/phase/criteria`, `POST …/template/phase/advance`).
 *
 * En mode `stub`, l'API est simulée (`stubConformite`, lectures et écritures consignées) ; en mode `live`, un tracker
 * NORM est créé sur ARI par l'API, deux clauses importées, un tailoring posé puis retiré, et la page est comparée
 * aux réponses de l'API.
 */

const CONFORMITE = `${BASE}p/ARI/rapports/conformite`;

test.describe('Rapports — Conformité : API simulée (L49)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('conformité + export, import de clauses, tailoring (PUT/DELETE), gate (critère + no-go) — CSP propre, zéro appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubConformite(page);
    await page.goto(CONFORMITE);
    await expectStart(page);

    // navigation des huit rapports, Conformité courant
    const nav = page.getByRole('navigation', { name: 'Rapports du projet' });
    await expect(nav.getByRole('link', { name: 'Conformité' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // les lectures du rapport, consignées
    for (const got of [
      'GET /v1/projects/ARI/conformity',
      'GET /v1/projects/ARI/tailoring',
      'GET /v1/projects/ARI/template',
    ])
      await expect.poll(() => sim.gets, got).toContain(got);

    // conformité : taux 50 %, compte des applicabilités, tableau des clauses
    await expect(page.getByText('50 %')).toBeVisible();
    await expect(
      page.getByText(/2 applicables — 1 couverte, 1 non applicable, 0 modifiée/),
    ).toBeVisible();
    const table = page.getByRole('table', { name: 'Conformité · ARI · C' });
    await expect(table.getByRole('link', { name: '5.2.1' })).toHaveAttribute(
      'href',
      /\/p\/ARI\/a\/ARI-NORM-0001$/,
    );
    await expect(table.getByText('Modifiée')).toBeVisible();
    await expect(table.getByText('Non applicable')).toBeVisible();
    await expect(table.getByRole('link', { name: 'ARI-DOC-0007' })).toBeVisible();
    await expect(table.getByText('Oui')).toBeVisible();
    expect(await table.getByText('Non').count()).toBeGreaterThan(0);

    // matrice de tailoring : en-têtes C/D, cellules nommées (M posée, N repli sur « toutes », A défaut)
    const matrix = page.getByRole('table', { name: 'Matrice de tailoring, clause par catégorie' });
    await expect(matrix.getByRole('columnheader', { name: 'C', exact: true })).toBeVisible();
    await expect(matrix.getByRole('columnheader', { name: 'D', exact: true })).toBeVisible();
    await expect(
      matrix.getByRole('button', { name: 'Décider le tailoring de 5.2.2 pour C' }),
    ).toBeVisible();

    // tailoring : la modale pose « non applicable » avec justification → PUT …/tailoring
    await matrix.getByRole('button', { name: 'Décider le tailoring de 5.2.1 pour C' }).click();
    const dialog = page.getByRole('dialog', { name: 'Tailoring de la clause 5.2.1' });
    await dialog.locator('.ath-select__button').first().click();
    await page.getByRole('option', { name: 'Non applicable', exact: true }).click();
    await dialog.getByLabel('Justification').fill('hors périmètre interne');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect
      .poll(() => sim.posts)
      .toContainEqual({
        url: 'PUT /v1/projects/ARI/tailoring',
        body: {
          clause: '5.2.1',
          category: 'C',
          applicability: 'not_applicable',
          justification: 'hors périmètre interne',
        },
      });
    // rendre applicable → DELETE …/tailoring/C/5.2.2
    await matrix.getByRole('button', { name: 'Décider le tailoring de 5.2.2 pour C' }).click();
    const dialog2 = page.getByRole('dialog', { name: 'Tailoring de la clause 5.2.2' });
    await dialog2.locator('.ath-select__button').first().click();
    await page.getByRole('option', { name: 'Applicable', exact: true }).click();
    await dialog2.getByRole('button', { name: 'Enregistrer' }).click();
    await expect
      .poll(() => sim.posts)
      .toContainEqual({ url: 'DELETE /v1/projects/ARI/tailoring/C/5.2.2', body: null });

    // import de clauses : POST …/clauses/import avec le CSV, rapport ligne par ligne
    await page.getByRole('button', { name: 'Importer des clauses' }).click();
    const importDialog = page.getByRole('dialog', { name: 'Importer des clauses' });
    await importDialog.locator('input[type="file"]').setInputFiles({
      name: 'clauses.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('référence,titre,texte\n5.2.10,Clause neuve,Texte\n'),
    });
    await importDialog.getByLabel('Norme').fill('ECSS-M-ST-10C');
    await importDialog.getByRole('button', { name: 'Importer' }).click();
    await expect
      .poll(() => sim.posts)
      .toContainEqual({
        url: 'POST /v1/projects/ARI/clauses/import',
        body: {
          csv: 'référence,titre,texte\n5.2.10,Clause neuve,Texte\n',
          standard: 'ECSS-M-ST-10C',
        },
      });
    await expect(importDialog.getByText('créée')).toBeVisible();
    await expect(importDialog.getByText('référence manquante')).toBeVisible();
    await page.keyboard.press('Escape'); // la modale reste ouverte sur le rapport, on la ferme

    // gate : confirmer le critère manuel → PUT …/phase/criteria, puis no-go avec note → POST …/phase/advance
    await page.getByRole('button', { name: 'Confirmer' }).click();
    await expect
      .poll(() => sim.posts)
      .toContainEqual({
        url: 'PUT /v1/projects/ARI/template/phase/criteria',
        body: { stage: 'exit', label: 'Revue de sécurité tenue', checked: true },
      });
    await expect(page.getByText('Toutes les exigences sont vérifiées')).toBeVisible();
    await expect(page.getByText('2 restantes')).toBeVisible();
    const form = page.locator('.ath-reports__conf-gate-form');
    await form.locator('.ath-select__button').click();
    await page.getByRole('option', { name: 'No-go', exact: true }).click();
    await form.getByLabel('Note').fill('critères non remplis');
    await page.getByRole('button', { name: 'Enregistrer le no-go' }).click();
    await expect
      .poll(() => sim.posts)
      .toContainEqual({
        url: 'POST /v1/projects/ARI/template/phase/advance',
        body: { decision: 'no_go', note: 'critères non remplis' },
      });

    // phases : frise avec décision « Go » de la phase passée, « En cours », « hors gabarit », historique dépliable
    await expect(page.getByText('En cours', { exact: true })).toBeVisible();
    await expect(page.getByText('hors gabarit', { exact: true })).toBeVisible();
    expect(await page.getByText('Go').count()).toBeGreaterThan(0);
    await expect(page.getByText('Gabarit spatial — version 1.0', { exact: false })).toBeVisible();

    // export CSV : le bouton télécharge le nom rendu par l'API
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Exporter la conformité (CSV)' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('conformite-ari-C.csv');
    await expect
      .poll(() => sim.gets.some((g) => g.startsWith('GET /v1/projects/ARI/conformity/export')))
      .toBe(true);

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Rapports — Conformité : API réelle (L49)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('la page est lue contre la vraie pile et comparée aux réponses de l’API', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };

    // un tracker NORM (le module conformity s’active dessus), puis deux clauses importées par l’API
    const tracker = await page.request.post('/v1/projects/ARI/trackers', {
      headers,
      data: {
        key: 'NORM',
        name: 'Exigences normatives',
        typeKey: 'requirement',
        fields: [
          { key: 'title', label: 'Titre', type: 'text', required: true, semanticRole: 'title' },
          {
            key: 'reference',
            label: 'Référence',
            type: 'text',
            required: true,
            config: { maxLength: 200 },
          },
          { key: 'standard', label: 'Norme', type: 'text', isContent: false },
          {
            key: 'statement',
            label: 'Texte de la clause',
            type: 'richtext',
            semanticRole: 'description',
          },
        ],
        statuses: [
          { key: 'active', name: 'En vigueur', category: 'todo' },
          { key: 'withdrawn', name: 'Retirée', category: 'done' },
        ],
        transitions: [
          { name: 'Retirer', from: 'active', to: 'withdrawn' },
          { name: 'Rétablir', from: 'withdrawn', to: 'active' },
        ],
      },
    });
    expect(
      tracker.ok(),
      `POST trackers : ${tracker.status()} ${await tracker.text()}`,
    ).toBeTruthy();
    const imported = (await (
      await page.request.post('/v1/projects/ARI/clauses/import', {
        headers,
        data: {
          csv: 'référence,titre,texte\n5.2.1,Gestion de configuration,Texte de la clause\n5.2.2,Vérification des exigences,Autre texte',
          standard: 'ECSS-M-ST-10C',
        },
      })
    ).json()) as { created: number; errors: number };
    expect(imported.created).toBe(2);
    expect(imported.errors).toBe(0);

    // un tailoring posé puis retiré (la clause redevient applicable)
    const put = await page.request.put('/v1/projects/ARI/tailoring', {
      headers,
      data: {
        clause: '5.2.1',
        category: '*',
        applicability: 'not_applicable',
        justification: 'hors périmètre e2e L49',
      },
    });
    expect(put.ok(), `PUT tailoring : ${put.status()}`).toBeTruthy();
    const del = await page.request.delete('/v1/projects/ARI/tailoring/_all/5.2.1', { headers });
    expect(del.ok(), `DELETE tailoring : ${del.status()}`).toBeTruthy();

    // les références de l'API réelle
    const conformity = (await (
      await page.request.get('/v1/projects/ARI/conformity', { headers })
    ).json()) as {
      category: string | null;
      categories: string[];
      totals: { clauses: number; rate: number | null };
      rows: { reference: string; title: string; applicability: string }[];
    };
    const tailoring = (await (
      await page.request.get('/v1/projects/ARI/tailoring', { headers })
    ).json()) as unknown[];
    const template = (await (
      await page.request.get('/v1/projects/ARI/template', { headers })
    ).json()) as { templateKey: string | null; phases?: unknown[] };

    await page.goto(CONFORMITE);
    await expectStart(page);

    // conformité : les clauses de l’API avec leur applicabilité, le taux dit (ou « non calculable »)
    await expect(page.getByRole('heading', { level: 2, name: 'Conformité' })).toBeVisible();
    for (const row of conformity.rows) {
      await expect(page.getByRole('link', { name: row.reference })).toBeVisible();
    }
    if (conformity.totals.rate !== null)
      await expect(page.getByText(`${conformity.totals.rate} %`)).toBeVisible();
    else await expect(page.getByText('—', { exact: true }).first()).toBeVisible();

    // tailoring : la matrice existe si le gabarit définit des catégories, sinon l’état vide est dit
    await expect(page.getByRole('heading', { level: 2, name: 'Tailoring' })).toBeVisible();
    if (conformity.categories.length > 0)
      await expect(
        page.getByRole('table', { name: 'Matrice de tailoring, clause par catégorie' }),
      ).toBeVisible();
    else await expect(page.getByText('Aucune clause à tailorer pour le moment.')).toBeVisible();

    // phases : sans gabarit rattaché à ARI, l’état « sans gabarit » est dit
    await expect(page.getByRole('heading', { level: 2, name: 'Phases et gates' })).toBeVisible();
    if (template.templateKey === null)
      await expect(page.getByText(/Ce projet n’est rattaché à aucun gabarit/)).toBeVisible();

    // export présent
    await expect(page.getByRole('button', { name: 'Exporter la conformité (CSV)' })).toBeVisible();
    // le module conformity est actif (le NORM tracker existe) : l’entrée est dans le rail
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Rapports' }),
    ).toBeVisible();
    void tailoring;

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
