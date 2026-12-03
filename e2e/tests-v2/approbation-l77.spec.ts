import { expect, test, type Page, type Route } from '@playwright/test';
import {
  BASE,
  STUB,
  atStep,
  expectStart,
  login,
  stubApi,
  stubTrackerSettings,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Circuit d'approbation d'un tracker (L77, phase L) : Paramètres du tracker, onglet Approbation
 * (`GET/PUT /v1/projects/:p/trackers/:t/approval-flow`). Étapes ordonnées (revue ou approbation, personnes nommées
 * ou rôle assurance qualité, décisions requises), réordonnées au clavier, aperçu avant « Valider ».
 *
 * En mode `stub`, l'API est simulée et l'enregistrement consigné ; en mode `live`, l'onglet est lu contre la vraie
 * pile, sans écriture.
 */

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const APPROVAL = `${BASE}p/ARI/parametres/trackers/SRS?onglet=approbation`;

/** Le circuit du tracker SRS : deux étapes ; le PUT est consigné et rend le circuit reçu (après `stubApi`). */
async function stubFlow(page: Page): Promise<unknown[]> {
  const puts: unknown[] = [];
  let flow: unknown = {
    enabled: true,
    configured: true,
    steps: [
      {
        id: 'a',
        position: 1,
        name: 'Relecture',
        kind: 'review',
        approvers: [{ subject: 'u3', displayName: 'Chef Projet' }],
        role: null,
        minApprovals: 1,
      },
      {
        id: 'b',
        position: 2,
        name: 'Qualité',
        kind: 'approval',
        approvers: [],
        role: 'athena-qa',
        minApprovals: 1,
      },
    ],
  };
  await page.route(/\/v1\/projects\/ARI\/trackers\/SRS\/approval-flow$/, (route) => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON() as {
        enabled: boolean;
        steps: Array<{ approvers: string[] } & Record<string, unknown>>;
      };
      puts.push(body);
      flow = {
        enabled: body.enabled,
        configured: true,
        steps: body.steps.map((s, i) => ({
          ...s,
          id: `n${i}`,
          position: i + 1,
          approvers: s.approvers.map((subject) => ({ subject, displayName: subject })),
        })),
      };
    }
    return json(route, flow);
  });
  return puts;
}

test.describe('Circuit d’approbation L77 : API simulée', () => {
  test.skip(!STUB, 'Mode live : l’onglet est lu contre la vraie pile plus bas.');

  test('réordonner au clavier, aperçu qui annonce l’invalidation, PUT du circuit ; CSP propre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubTrackerSettings(page);
    const puts = await stubFlow(page);
    await page.goto(APPROVAL);
    await expectStart(page);
    const up = page.getByRole('button', { name: 'Monter l’étape 2' });
    await up.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status').filter({ hasText: 'Ordre des étapes' })).toHaveText(
      'Ordre des étapes : Qualité → Relecture',
    );
    await expect(page.getByRole('button', { name: 'Descendre l’étape 1' })).toBeFocused();
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    const dialog = page.getByRole('dialog', {
      name: 'Enregistrer le circuit d’approbation de SRS',
    });
    await expect(
      dialog.getByText(
        'Les décisions en cours sur les tickets de SRS sont invalidées : leurs circuits reprennent à la première étape.',
      ),
    ).toBeVisible();
    await atStep(page, 'tracker-circuit-approbation');
    expect(puts).toHaveLength(0);
    await dialog.getByRole('button', { name: 'Valider' }).click();
    await expect.poll(() => puts.length).toBe(1);
    expect(puts[0]).toEqual({
      enabled: true,
      steps: [
        { name: 'Qualité', kind: 'approval', approvers: [], role: 'athena-qa', minApprovals: 1 },
        { name: 'Relecture', kind: 'review', approvers: ['u3'], role: null, minApprovals: 1 },
      ],
    });
    await expect(page.getByText('Circuit d’approbation de SRS enregistré.')).toBeVisible();
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Circuit d’approbation L77 : pile réelle', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('l’onglet Approbation se lit et offre l’enregistrement à l’administrateur', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, `${BASE}p/ARI/parametres/trackers/SRS?onglet=approbation`);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 2, name: 'Approbation' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ajouter une étape' })).toBeVisible();
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
