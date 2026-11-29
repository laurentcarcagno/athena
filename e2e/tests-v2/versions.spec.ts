import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubTicketMeta,
  stubVersions,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Versions et roadmap du planning (L43, motif M-Temps) : `/p/:p/planning?vue=versions` rend la frise datée des
 * versions (repère du jour), la liste des versions et le détail de la version sélectionnée — contenu, ajout et
 * retrait d'un ticket, publication avec aperçu des notes, notes de version rendues et exportées.
 *
 * En mode `stub`, l'API est simulée (`stubVersions`, écritures consignées) ; en mode `live`, le parcours est joué
 * contre la vraie pile : une version est créée par l'API, un ticket créé par l'API y est ajouté puis retiré depuis
 * l'interface, chaque écriture est relue par l'API, puis la version est publiée depuis l'interface.
 */

const VERSIONS = `${BASE}p/ARI/planning?vue=versions`;

test.describe('Versions : API simulée (L43)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('frise, liste, détail de la version planifiée, ajout, retrait, publication et notes — CSP propre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubTicketMeta(page); // le tiroir, si un ticket est ouvert
    const sim = await stubVersions(page);
    await page.goto(VERSIONS);
    await expectStart(page);
    // en-tête + onglets du planning + entrée du rail « Planning » visible (écran livré)
    await expect(
      page.locator('main#content').getByRole('heading', { level: 1, name: 'Planning' }),
    ).toBeVisible();
    const tabs = page.getByRole('tablist', { name: 'Vues du planning' });
    await expect(tabs.getByRole('tab', { name: 'Versions' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(tabs.getByRole('tab', { name: 'Gantt' })).toHaveAttribute(
      'href',
      /planning\?vue=gantt$/,
    );
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Planning' }),
    ).toBeVisible();
    // frise lue et tracée : deux barres, repère du jour
    expect(sim.gets).toContain('GET /v1/projects/ARI/roadmap');
    const frise = page.getByRole('group', { name: /Frise de 2 versions/ });
    await expect(frise).toBeVisible();
    await expect(frise.locator('.ath-planning__frise-bar')).toHaveCount(2);
    await expect(frise.getByText('Aujourd’hui')).toBeVisible();
    // liste des versions : états et avancement
    const list = page.getByRole('region', { name: 'Versions du projet' });
    await expect(list.getByText('V1.0')).toBeVisible();
    await expect(list.getByText('Publiée')).toBeVisible();
    await expect(list.getByText('Planifiée')).toBeVisible();
    await expect(list.getByText('1/2 tickets · 2/10 pts')).toBeVisible();
    // détail de la première version non publiée (V2.0) ; la sélection explicite pose `version` dans l'adresse
    const detail = page.getByRole('region', { name: 'Version « V2.0 »' });
    await expect(detail).toBeVisible();
    expect(sim.gets).toContain('GET /v1/projects/ARI/releases/rel-2/items');
    expect(sim.gets).toContain('GET /v1/projects/ARI/releases/rel-2/notes');
    await expect(
      detail.locator('.ath-planning__item-row', { hasText: 'ARI-TASK-0011' }),
    ).toBeVisible();
    // notes de version rendues en Markdown
    await expect(detail.getByRole('heading', { name: 'Notes de version — V2.0' })).toBeVisible();

    // — ajout d'un ticket par sa clé : POST …/items { artifact } consigné —
    await detail.getByLabel('Clé du ticket').fill('ARI-TASK-0042');
    await detail.getByRole('button', { name: 'Ajouter à la version' }).click();
    await expect
      .poll(
        () =>
          sim.writes.filter(
            (w) => w.url === '/v1/projects/ARI/releases/rel-2/items' && w.method === 'POST',
          ).length,
      )
      .toBe(1);
    expect(sim.writes.find((w) => w.url === '/v1/projects/ARI/releases/rel-2/items')?.body).toEqual(
      { artifact: 'ARI-TASK-0042' },
    );
    await expect(page.getByText('ARI-TASK-0042 a rejoint la version « V2.0 ».')).toBeVisible();

    // — retrait d'un ticket depuis la ligne : DELETE consigné —
    await detail
      .locator('.ath-planning__item-row', { hasText: 'ARI-TASK-0011' })
      .getByRole('button', { name: 'Actions de ARI-TASK-0011' })
      .click();
    await page.getByRole('menuitem', { name: 'Retirer ARI-TASK-0011 de la version' }).click();
    await expect
      .poll(
        () =>
          sim.writes.filter(
            (w) =>
              w.method === 'DELETE' &&
              w.url === '/v1/projects/ARI/releases/rel-2/items/ARI-TASK-0011',
          ).length,
      )
      .toBe(1);

    // — publication avec aperçu des notes : POST …/publish consigné —
    await detail.getByRole('button', { name: 'Publier…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Publier « V2.0 »' });
    await expect(dialog.getByRole('heading', { name: 'Notes de version — V2.0' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Publier la version' }).click();
    await expect
      .poll(
        () =>
          sim.writes.filter(
            (w) => w.method === 'POST' && w.url === '/v1/projects/ARI/releases/rel-2/publish',
          ).length,
      )
      .toBe(1);
    await expect(page.getByText('La version « V2.0 » est publiée.')).toBeVisible();

    // — création d'une version : modale, POST …/releases consigné —
    await page.getByRole('button', { name: 'Créer une version' }).first().click();
    const create = page.getByRole('dialog', { name: 'Nouvelle version' });
    await create.getByLabel('Nom').fill('V3.0');
    const starts = create.getByRole('group', { name: 'Début' });
    await starts.getByRole('spinbutton').first().click();
    await page.keyboard.type('01022027');
    const ends = create.getByRole('group', { name: 'Fin' });
    await ends.getByRole('spinbutton').first().click();
    await page.keyboard.type('22032027');
    await create.getByRole('button', { name: 'Créer la version' }).click();
    await expect
      .poll(
        () =>
          sim.writes.filter((w) => w.method === 'POST' && w.url === '/v1/projects/ARI/releases')
            .length,
      )
      .toBe(1);
    expect(sim.writes.find((w) => w.url === '/v1/projects/ARI/releases')?.body).toEqual({
      name: 'V3.0',
      startsOn: '2027-02-01',
      endsOn: '2027-03-22',
    });
    await expect(page.getByText('La version « V3.0 » est créée.')).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('sélection d’une version publiée depuis la frise : détail en lecture seule (pas d’ajout ni de retrait)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubVersions(page);
    await page.goto(`${VERSIONS}&version=rel-1`);
    await expectStart(page);
    const detail = page.getByRole('region', { name: 'Version « V1.0 »' });
    await expect(detail).toBeVisible();
    await expect(detail.getByText('Cette version est publiée.')).toBeVisible();
    await expect(detail.getByLabel('Clé du ticket')).toHaveCount(0);
    // la barre de la frise est un bouton au clavier : Entrée sélectionne
    const bar = page.locator('.ath-planning__frise-bar', { hasText: 'V2.0' });
    await bar.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/version=rel-2/);
    await expect(page.getByRole('region', { name: 'Version « V2.0 »' })).toBeVisible();
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Versions : API réelle (L43)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('créer, alimenter, retirer puis publier une version depuis l’interface, relu par l’API sur ARI', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    const stamp = Date.now();
    // un ticket créé par l'API dans le tracker BUG d'ARI (aucun changement de type : tout artefact du projet convient)
    const made = await page.request.post('/v1/projects/ARI/trackers/BUG/artifacts', {
      data: { values: { title: `Bug version L43 ${stamp}`, severity: 'mineure' } },
      headers,
    });
    expect(made.ok(), `POST artifacts : ${made.status()} ${await made.text()}`).toBeTruthy();
    const bug = ((await made.json()) as { key: string }).key;
    // une version créée par l'API
    const rel = await page.request.post('/v1/projects/ARI/releases', {
      data: { name: `V-L43-${stamp}`, startsOn: '2026-11-24', endsOn: '2027-01-30' },
      headers,
    });
    expect(rel.ok(), `POST releases : ${rel.status()} ${await rel.text()}`).toBeTruthy();
    const releaseId = ((await rel.json()) as { id: string }).id;

    await page.goto(VERSIONS);
    await expectStart(page);
    // la version apparaît dans la liste et la frise
    const list = page.getByRole('region', { name: 'Versions du projet' });
    await expect(list.getByText(`V-L43-${stamp}`)).toBeVisible();
    await expect(
      page
        .getByRole('group', { name: /Frise de/ })
        .locator('.ath-planning__frise-bar', { hasText: `V-L43-${stamp}` }),
    ).toBeVisible();

    // on la sélectionne et on y ajoute le ticket par sa clé depuis l'interface
    await list.getByRole('button', { name: `Sélectionner la version « V-L43-${stamp} »` }).click();
    await expect(page).toHaveURL(new RegExp(`version=${releaseId}`));
    const detail = page.getByRole('region', { name: `Version « V-L43-${stamp} »` });
    await expect(detail).toBeVisible();
    await detail.getByLabel('Clé du ticket').fill(bug);
    await detail.getByRole('button', { name: 'Ajouter à la version' }).click();
    await expect
      .poll(async () => {
        const items = (await (
          await page.request.get(`/v1/projects/ARI/releases/${releaseId}/items`)
        ).json()) as { key: string }[];
        return items.some((i) => i.key === bug);
      })
      .toBe(true);

    // notes de version lues et rendues (le titre porte le nom de la version)
    await expect(
      detail.getByRole('heading', { name: `Notes de version — V-L43-${stamp}` }),
    ).toBeVisible();

    // retrait depuis l'interface, relu par l'API
    await detail
      .locator('.ath-planning__item-row', { hasText: bug })
      .getByRole('button', { name: `Actions de ${bug}` })
      .click();
    await page.getByRole('menuitem', { name: `Retirer ${bug} de la version` }).click();
    await expect
      .poll(async () => {
        const items = (await (
          await page.request.get(`/v1/projects/ARI/releases/${releaseId}/items`)
        ).json()) as { key: string }[];
        return items.some((i) => i.key === bug);
      })
      .toBe(false);

    // on remet le ticket, puis on publie depuis l'interface, relu par la roadmap
    await detail.getByLabel('Clé du ticket').fill(bug);
    await detail.getByRole('button', { name: 'Ajouter à la version' }).click();
    await expect
      .poll(async () => {
        const items = (await (
          await page.request.get(`/v1/projects/ARI/releases/${releaseId}/items`)
        ).json()) as { key: string }[];
        return items.some((i) => i.key === bug);
      })
      .toBe(true);
    await detail.getByRole('button', { name: 'Publier…' }).click();
    const dialog = page.getByRole('dialog', { name: `Publier « V-L43-${stamp} »` });
    await dialog.getByRole('button', { name: 'Publier la version' }).click();
    await expect
      .poll(async () => {
        const roadmap = (await (await page.request.get('/v1/projects/ARI/roadmap')).json()) as {
          id: string;
          state: string;
        }[];
        return roadmap.find((r) => r.id === releaseId)?.state;
      })
      .toBe('released');
    // après publication, plus d'ajout ni de retrait : le formulaire a disparu
    await expect(detail.getByLabel('Clé du ticket')).toHaveCount(0);
    await expect(detail.getByText('Cette version est publiée.')).toBeVisible();
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
