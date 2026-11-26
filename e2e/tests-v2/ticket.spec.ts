import { expect, test, type Page, type Route } from '@playwright/test';
import { BASE, ORIGIN, STUB, expectStart, login, stubApi, watchCsp, watchErrors } from './support';

/**
 * Fiche ticket (L23), page complète et tiroir. Deux séries :
 *  - `stub` : l'API est simulée dans le navigateur, sous les en-têtes de production (aucun service requis) : en-tête, champs selon la
 *    disposition, édition en place (la requête `PATCH` porte la version lue), conflit, 390 px sans défilement horizontal, CSP et console ;
 *  - `live` : la vraie pile (API, Keycloak, base de développement) : une modification est relue par l'API, une transition change le
 *    statut, un conflit réel (une autre personne a enregistré entre-temps) garde la saisie.
 */
const KEY = 'SAT1-REQ-0042';

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const TRACKER = {
  key: 'SRS',
  name: 'Exigences logicielles',
  typeKey: 'requirement',
  fields: [
    { id: '1', key: 'title', label: 'Titre', type: 'text', config: {}, required: true, semanticRole: 'title' },
    { id: '2', key: 'description', label: 'Description', type: 'richtext', config: {}, required: false, semanticRole: null },
    { id: '3', key: 'priority', label: 'Priorité', type: 'select', config: { options: ['Basse', 'Haute'] }, required: false, semanticRole: null },
    { id: '4', key: 'due', label: 'Échéance', type: 'date', config: {}, required: false, semanticRole: null },
  ],
  layout: {
    sections: [
      { title: 'Texte', fields: [{ key: 'description', span: 3 }] },
      { title: 'Suivi', fields: [{ key: 'priority', span: 1 }, { key: 'due', span: 1 }] },
    ],
  },
  statuses: [
    { id: 's1', key: 'review', name: 'En revue', category: 'doing', color: 'yellow' },
    { id: 's2', key: 'done', name: 'Validée', category: 'done', color: 'green' },
  ],
  transitions: [{ id: 't1', name: 'Valider', fromStatusId: 's1', toStatusId: 's2' }],
};

interface Sim {
  artifact: { id: string; key: string; trackerKey: string; status: string; version: number; values: Record<string, unknown> };
  patches: { values: Record<string, unknown>; version: number }[];
  /** Quand `true`, le prochain `PATCH` répond 409 (quelqu'un a enregistré avant) et la version du serveur avance. */
  conflict: boolean;
}

/** Les routes de la fiche, posées après celles de `stubApi` (Playwright essaie la dernière en premier). */
async function stubTicket(page: Page): Promise<Sim> {
  const sim: Sim = {
    artifact: {
      id: 'a1',
      key: KEY,
      trackerKey: 'SRS',
      status: 'review',
      version: 4,
      values: { title: 'Délai de reprise après reset watchdog', description: 'Le logiciel **doit** reprendre en moins de 2 s.', priority: 'Haute', due: '2026-11-25' },
    },
    patches: [],
    conflict: false,
  };
  await page.route(/\/v1\/projects$/, (route) => json(route, [{ key: 'SAT1', name: 'Logiciel de vol' }]));
  await page.route(/\/v1\/projects\/SAT1\/trackers\/SRS$/, (route) => json(route, TRACKER));
  await page.route(/\/v1\/tracker-types$/, (route) => json(route, [{ key: 'requirement', name: 'Exigence' }]));
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/history$/, (route) =>
    json(route, [
      { version: 4, diff: {}, gitSha: null, at: new Date(Date.now() - 2 * 3600_000).toISOString(), actor: 'Laurent C.' },
      { version: 1, diff: {}, gitSha: null, at: '2026-10-01T08:00:00Z', actor: 'Chloé R.' },
    ]),
  );
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/transitions$/, (route) => {
    sim.artifact = { ...sim.artifact, status: 'done', version: sim.artifact.version + 1 };
    return json(route, sim.artifact);
  });
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+$/, (route) => {
    if (route.request().method() === 'PATCH') {
      const body = route.request().postDataJSON() as { values: Record<string, unknown>; version: number };
      sim.patches.push(body);
      if (sim.conflict) {
        sim.conflict = false;
        sim.artifact = { ...sim.artifact, version: sim.artifact.version + 1, values: { ...sim.artifact.values, priority: 'Basse' } };
        return json(route, { statusCode: 409, message: `Version attendue ${body.version}, version courante ${sim.artifact.version}.` }, 409);
      }
      sim.artifact = { ...sim.artifact, version: sim.artifact.version + 1, values: { ...sim.artifact.values, ...body.values } };
      return json(route, sim.artifact);
    }
    return json(route, sim.artifact);
  });
  return sim;
}

test.describe('fiche ticket : API simulée', () => {
  test.skip(!STUB, 'Mode live : la même fiche est essayée contre la vraie pile plus bas.');

  test('page complète : en-tête, champs par sections, édition en place avec la version lue, sans violation de CSP', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubTicket(page);
    await page.goto(`${BASE}p/SAT1/a/${KEY}`);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Délai de reprise après reset watchdog' })).toBeVisible();
    await expect(page.getByText(/Exigence · version 4 · modifiée il y a 2\s?h par Laurent C\. · créée par Chloé R\./)).toBeVisible();
    await expect(page.getByText('Non protégé')).toBeVisible();
    await expect(page.getByRole('button', { name: `Copier la clé ${KEY}` })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Valider/ })).toBeVisible();
    const aside = page.getByRole('complementary', { name: 'Informations du ticket' });
    await expect(aside.getByRole('heading', { level: 2, name: 'Suivi' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Description' })).toBeVisible();

    // le titre se modifie sur place : Entrée enregistre, la requête porte la version lue
    await page.getByRole('button', { name: 'Délai de reprise après reset watchdog' }).click();
    const input = page.getByRole('textbox', { name: 'Titre' });
    await input.fill('Délai de reprise (révisé)');
    await input.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Délai de reprise (révisé)');
    await expect(page.locator('.ath-ticket__save')).toHaveText(/^Enregistré à \d\d:\d\d\.$/);
    expect(sim.patches).toEqual([{ values: { title: 'Délai de reprise (révisé)' }, version: 4 }]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('conflit : la saisie est gardée, « Appliquer ma saisie » l’envoie sur la version du serveur', async ({ page }) => {
    await stubApi(page);
    const sim = await stubTicket(page);
    sim.conflict = true;
    await page.goto(`${BASE}p/SAT1/a/${KEY}`);
    await page.getByRole('button', { name: 'Délai de reprise après reset watchdog' }).click();
    const input = page.getByRole('textbox', { name: 'Titre' });
    await input.fill('Ma saisie');
    await input.press('Enter');
    const alert = page.getByRole('alert').filter({ hasText: 'Ce ticket a changé pendant que vous le modifiiez' });
    await expect(alert).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ma saisie');
    await alert.getByRole('button', { name: 'Appliquer ma saisie' }).click();
    await expect(alert).toBeHidden();
    expect(sim.patches.map((p) => p.version)).toEqual([4, 5]);
    expect(sim.patches[1]!.values).toEqual({ title: 'Ma saisie' });
  });

  test('tiroir : même fiche, titre de niveau 2 ; une transition met le statut à jour', async ({ page }) => {
    await stubApi(page);
    await stubTicket(page);
    await page.goto(`${BASE}projets?ticket=${KEY}`);
    const drawer = page.getByRole('complementary', { name: `Détail de ${KEY}` });
    await expect(drawer.getByRole('heading', { level: 2, name: 'Délai de reprise après reset watchdog' })).toBeVisible();
    await drawer.getByRole('button', { name: /^Valider/ }).click();
    await expect(drawer.getByText('Validée', { exact: true })).toBeVisible();
    await expect(drawer.getByRole('button', { name: /^Valider/ })).toHaveCount(0);
  });

  test('à 390 px : pas de défilement horizontal, la colonne des champs passe sous le contenu', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await stubApi(page);
    await stubTicket(page);
    await page.goto(`${BASE}p/SAT1/a/${KEY}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Délai de reprise après reset watchdog' })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const content = await page.getByRole('heading', { level: 2, name: 'Description' }).boundingBox();
    const info = await page.getByRole('complementary', { name: 'Informations du ticket' }).boundingBox();
    expect(info!.y).toBeGreaterThan(content!.y);
  });
});

/** Un ticket neuf dans le tracker `BUG` de la base de développement (créé par l'API, avec le jeton CSRF de la session). */
async function createBug(page: Page, title: string): Promise<string> {
  const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
  const response = await page.request.post('/v1/projects/ARI/trackers/BUG/artifacts', {
    data: { values: { title, severity: 'mineure' } },
    headers: { 'X-CSRF-Token': session.csrf, Origin: ORIGIN },
  });
  expect(response.ok(), `création : ${response.status()}`).toBe(true);
  return ((await response.json()) as { key: string }).key;
}

async function readBug(page: Page, key: string): Promise<{ status: string; version: number; values: Record<string, unknown> }> {
  return (await (await page.request.get(`/v1/projects/ARI/artifacts/${key}`)).json()) as {
    status: string;
    version: number;
    values: Record<string, unknown>;
  };
}

test.describe('fiche ticket : API réelle', () => {
  test.skip(STUB, 'Mode stub : la fiche réelle demande l’API, la base et Keycloak.');

  test('une modification est relue par l’API ; un choix, une transition et le titre passent par le serveur', async ({ page }) => {
    const csp = await watchCsp(page);
    await login(page, `${BASE}`);
    const key = await createBug(page, 'Fiche : modification en place');
    await page.goto(`${BASE}p/ARI/a/${key}`);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Fiche : modification en place' })).toBeVisible();
    await expect(page.getByText(/Bugs · version 1/)).toBeVisible();

    // titre
    await page.getByRole('button', { name: 'Fiche : modification en place' }).click();
    const input = page.getByRole('textbox', { name: 'Titre' });
    await input.fill('Fiche : titre révisé');
    await input.press('Enter');
    await expect(page.locator('.ath-ticket__save')).toHaveText(/^Enregistré à/);
    await expect.poll(async () => (await readBug(page, key)).values['title']).toBe('Fiche : titre révisé');

    // choix
    await page.getByRole('button', { name: /Sévérité/ }).click();
    await page.getByRole('option', { name: 'majeure' }).click();
    await expect.poll(async () => (await readBug(page, key)).values['severity']).toBe('majeure');
    expect((await readBug(page, key)).version).toBe(3);

    // transition : une seule offerte depuis « Ouvert », le statut change côté serveur
    const group = page.getByRole('group', { name: 'Transitions' });
    await expect(group.getByRole('button')).toHaveCount(1);
    await group.getByRole('button', { name: /^Terminer/ }).click();
    await expect(page.locator('.ath-pill', { hasText: 'Fini' })).toBeVisible();
    await expect.poll(async () => (await readBug(page, key)).status).toBe('done');
    await expect(page.getByRole('group', { name: 'Transitions' })).toHaveCount(0);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
  });

  test('conflit réel : une autre personne enregistre entre-temps, la saisie est gardée puis appliquée sur sa version', async ({ page }) => {
    await login(page, `${BASE}`);
    const key = await createBug(page, 'Fiche : conflit');
    await page.goto(`${BASE}p/ARI/a/${key}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Fiche : conflit' })).toBeVisible();
    // « l'autre personne » : même compte, par l'API, avec la version lue par la page (1)
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const other = await page.request.patch(`/v1/projects/ARI/artifacts/${key}`, {
      data: { values: { severity: 'bloquante' }, version: 1 },
      headers: { 'X-CSRF-Token': session.csrf, Origin: ORIGIN },
    });
    expect(other.ok()).toBe(true);
    await page.getByRole('button', { name: 'Fiche : conflit' }).click();
    const input = page.getByRole('textbox', { name: 'Titre' });
    await input.fill('Fiche : ma saisie');
    await input.press('Enter');
    const alert = page.getByRole('alert').filter({ hasText: 'Ce ticket a changé pendant que vous le modifiiez' });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('version 2');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fiche : ma saisie');
    await alert.getByRole('button', { name: 'Appliquer ma saisie' }).click();
    await expect(alert).toBeHidden();
    const after = await readBug(page, key);
    expect(after.values['title']).toBe('Fiche : ma saisie');
    expect(after.values['severity']).toBe('bloquante'); // la modification de l'autre personne est gardée
    expect(after.version).toBe(3);
  });

  test('Lier : type et ticket cible, le lien est écrit par l’API, la fenêtre le dit', async ({ page }) => {
    await login(page, `${BASE}`);
    const from = await createBug(page, 'Fiche : source du lien');
    const to = await createBug(page, 'Fiche : cible du lien');
    await page.goto(`${BASE}p/ARI/a/${from}`);
    await page.getByRole('button', { name: /^Lier/ }).click();
    const dialog = page.getByRole('dialog', { name: `Ajouter un lien depuis ${from}` });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('textbox', { name: 'Ticket à lier' }).fill(to);
    await expect(dialog.getByRole('status')).toContainText(to);
    await dialog.getByRole('button', { name: 'Ajouter le lien' }).click();
    await expect(dialog).toBeHidden();
    await expect
      .poll(async () => {
        const links = (await (await page.request.get(`/v1/projects/ARI/artifacts/${from}/links`)).json()) as unknown[];
        return JSON.stringify(links).includes(to);
      })
      .toBe(true);
  });

  test('le tiroir porte la même fiche, avec ses transitions', async ({ page }) => {
    await login(page, `${BASE}`);
    const key = await createBug(page, 'Fiche : tiroir');
    await page.goto(`${BASE}projets?ticket=${key}`);
    const drawer = page.getByRole('complementary', { name: `Détail de ${key}` });
    await expect(drawer.getByRole('heading', { level: 2, name: 'Fiche : tiroir' })).toBeVisible();
    await expect(drawer.getByRole('button', { name: /^Terminer/ })).toBeVisible();
  });

  test('compte `finance` seul : l’adresse de la fiche n’est pas ouverte à son rôle, et le dit', async ({ page }) => {
    await login(page, `${BASE}p/ARI/a/ARI-BUG-0001`, 'finance.dev', 'dev-only-finance');
    await expect(page.getByText('Cet écran n’est pas ouvert à votre compte')).toBeVisible();
    await expect(page.getByRole('button', { name: /Copier la clé/ })).toHaveCount(0);
  });
});
