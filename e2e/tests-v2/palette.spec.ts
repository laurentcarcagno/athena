import { expect, test, type Page, type Route } from '@playwright/test';
import { BASE, STUB, expectStart, stubApi, stubTicketMeta, watchCsp, watchErrors } from './support';

/**
 * Palette de commandes branchée (L19), sous les en-têtes de production : l'API est simulée dans le navigateur. Critère du lot : une clé de
 * ticket est trouvée en moins de 3 s, du premier caractère tapé à la ligne affichée (chronométré ici).
 */
const KEY = 'SAT1-REQ-0042';
const LIMIT_MS = 3000;

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const HIT = {
  key: KEY,
  project: 'SAT1',
  tracker: 'SRS',
  title: 'Délai de reprise après reset watchdog',
  status: 'review',
  statusName: 'En revue',
  category: 'doing',
  values: {},
  version: 3,
  updatedAt: '2026-11-24T10:00:00.000Z',
};

/** La recherche, les projets, le ticket et son tracker ; les requêtes de recherche sont consignées. */
async function stubPalette(page: Page): Promise<string[]> {
  await stubTicketMeta(page);
  const searches: string[] = [];
  await page.route(/\/v1\/projects$/, (route) => json(route, [{ key: 'SAT1', name: 'Logiciel de vol' }]));
  await page.route(/\/v1\/search\?/, (route) => {
    searches.push(decodeURIComponent(new URL(route.request().url()).searchParams.get('q') ?? ''));
    return json(route, { total: 1, hits: [HIT] });
  });
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+$/, (route) =>
    json(route, { id: 'a1', key: KEY, trackerKey: 'SRS', status: 'review', version: 3, values: {} }),
  );
  await page.route(/\/v1\/projects\/SAT1\/trackers\/SRS$/, (route) =>
    json(route, {
      key: 'SRS',
      name: 'Exigences logicielles',
      fields: [],
      statuses: [
        { id: 's1', key: 'review', name: 'En revue', category: 'doing' },
        { id: 's2', key: 'validated', name: 'Validée', category: 'done' },
      ],
      transitions: [{ id: 't1', name: 'Valider', fromStatusId: 's1', toStatusId: 's2' }],
    }),
  );
  return searches;
}

/** La ligne du ticket (l'action de transition porte la même clé dans son texte). */
const ticketRow = (page: Page) => page.locator('[role="option"][data-value^="ticket:"]');

test.describe('palette de commandes', () => {
  test('une clé de ticket est trouvée en moins de 3 s, sans violation de CSP ni erreur de console', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    const searches = await stubPalette(page);
    await page.goto(BASE);
    await expectStart(page);
    await page.keyboard.press('Control+k');
    const field = page.getByRole('combobox');
    await expect(field).toBeFocused();
    const start = Date.now();
    await field.pressSequentially(KEY);
    const row = ticketRow(page);
    await expect(row).toBeVisible({ timeout: LIMIT_MS });
    const elapsed = Date.now() - start;
    expect(elapsed, `clé trouvée en ${elapsed} ms`).toBeLessThan(LIMIT_MS);
    // la clé tapée en entier est la première ligne : Entrée l'ouvre
    await expect(page.getByRole('option').first()).toContainText(KEY);
    expect(searches.at(-1)).toContain(`key ~ "${KEY}"`);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('une clé tapée sans ses zéros (req-42) trouve la même ligne, surlignée', async ({ page }) => {
    await stubApi(page);
    const searches = await stubPalette(page);
    await page.goto(BASE);
    await expectStart(page);
    await page.keyboard.press('Control+k');
    const start = Date.now();
    await page.getByRole('combobox').pressSequentially('req-42');
    await expect(ticketRow(page)).toBeVisible({ timeout: LIMIT_MS });
    expect(Date.now() - start).toBeLessThan(LIMIT_MS);
    expect(searches.at(-1)).toContain('key ~ "req-0042"');
    await expect(page.locator('.ath-command__key mark')).toHaveText('REQ-0042');
  });

  test('Entrée ouvre la fiche du ticket par le routeur, la palette se ferme', async ({ page }) => {
    await stubApi(page);
    await stubPalette(page);
    await page.goto(BASE);
    await expectStart(page);
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox').pressSequentially(KEY);
    await expect(page.getByRole('option').first()).toContainText(KEY);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`${BASE}p/SAT1/a/${KEY}`);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('main#content').getByRole('heading', { level: 1, name: 'Sans titre' })).toBeVisible();
  });

  test('l’action « Passer à » écrit la transition avec la version lue', async ({ page }) => {
    await stubApi(page);
    await stubPalette(page);
    let posted: unknown;
    await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+\/transitions$/, (route) => {
      posted = route.request().postDataJSON();
      return json(route, { ...HIT, status: 'validated' });
    });
    await page.goto(BASE);
    await expectStart(page);
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox').pressSequentially(KEY);
    await page.getByRole('option', { name: /Passer SAT1-REQ-0042 à « Validée »/ }).click();
    await expect.poll(() => posted).toEqual({ name: 'Valider', version: 3 });
    await expect(page.getByText('SAT1-REQ-0042 est passé à « Validée ».')).toBeVisible();
  });

  test('à 390 px, la palette tient dans la fenêtre sans défilement horizontal', async ({ page }) => {
    await stubApi(page);
    await stubPalette(page);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(BASE);
    // à 390 px la palette s'ouvre par « Chercher » de la barre basse (le champ de la barre haute n'existe plus)
    await page.getByRole('navigation', { name: 'Navigation mobile' }).getByRole('button', { name: 'Chercher' }).click();
    // l'invite du champ vide tient dans la place que la puce de portée lui laisse (Chromium ne met pas de points de suspension au focus)
    const placeholder = await page.getByRole('combobox').evaluate((el: HTMLInputElement) => {
      const probe = document.createElement('span');
      const style = getComputedStyle(el);
      probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${style.font};letter-spacing:${style.letterSpacing}`;
      probe.textContent = el.placeholder;
      document.body.append(probe);
      const need = probe.getBoundingClientRect().width;
      probe.remove();
      return { need, room: el.clientWidth };
    });
    expect(placeholder.need, `invite de ${placeholder.need} px dans ${placeholder.room} px`).toBeLessThanOrEqual(placeholder.room);
    await page.getByRole('combobox').pressSequentially(KEY);
    await expect(ticketRow(page)).toBeVisible({ timeout: LIMIT_MS });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe('palette de commandes : API réelle', () => {
  test.skip(STUB, 'Mode stub : la recherche réelle demande l’API, la base et Keycloak.');

  test('un ticket de la base de développement est trouvé par sa clé en moins de 3 s, puis sans ses zéros et par son titre', async ({ page }) => {
    const { login } = await import('./support');
    await login(page, BASE);
    await expectStart(page);
    await page.keyboard.press('Control+k');
    const field = page.getByRole('combobox');
    const row = page.getByRole('option', { name: /ARI-BUG-0001/ });
    const timed: string[] = [];
    for (const typed of ['ARI-BUG-0001', 'bug-1', 'Crash au démarrage']) {
      await field.fill('');
      const start = Date.now();
      await field.pressSequentially(typed);
      await expect(row.first()).toBeVisible({ timeout: LIMIT_MS });
      const elapsed = Date.now() - start;
      timed.push(`${typed} : ${elapsed} ms`);
      expect(elapsed, `« ${typed} » trouvé en ${elapsed} ms`).toBeLessThan(LIMIT_MS);
    }
    test.info().annotations.push({ type: 'durées', description: timed.join(' ; ') });
    console.log(`palette réelle : ${timed.join(' ; ')}`);
  });
});
