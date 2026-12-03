import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import {
  BASE,
  stubApi,
  stubBacklog,
  stubBoard,
  stubSearch,
  stubTicketMeta,
  stubTrackerView,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Contrat d'URL (`docs/ui-v2/urls.md`) dans un vrai navigateur, sous les en-têtes de production : chaque adresse profonde du document
 * est servie par le serveur (repli vers `index.html`) et répond par un écran, jamais « Page introuvable » ; chaque ancienne adresse
 * aboutit à sa destination. Le test jsdom (`urls.test.tsx`) joue le routeur à fond ; celui-ci ajoute le serveur, la CSP et la console.
 * L'API est simulée : aucun service requis.
 */
const text = readFileSync('../docs/ui-v2/urls.md', 'utf8');

/** Les lignes d'un tableau Markdown dont l'en-tête commence par `header`. */
function rowsOf(header: string): string[][] {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(header));
  if (start < 0) throw new Error(`urls.md : tableau « ${header} » introuvable`);
  const rows: string[][] = [];
  for (let i = start + 2; i < lines.length && lines[i]!.startsWith('|'); i++)
    rows.push(
      lines[i]!.replace(/^\||\|$/g, '')
        .split('|')
        .map((cell) => cell.trim().replace(/^`|`$/g, '')),
    );
  return rows;
}

const SAMPLE: Record<string, string> = {
  p: 'ARI',
  clé: 'ARI-REQ-0042',
  tracker: 'SRS',
  vue: 'tableau',
  r: 'avancement',
  s: 'general',
  board: 'principal',
  doc: 'd1',
  id: '7',
};
const sample = (path: string): string => {
  const section = path.startsWith('/admin/')
    ? 'modules'
    : path.startsWith('/portefeuilles/')
      ? 'jalons'
      : path.includes('/parametres/:s/:tracker')
        ? 'trackers'
        : 'general';
  return path.replace(/:([\p{L}]+)/gu, (_, name: string) =>
    name === 's' ? section : (SAMPLE[name] ?? name),
  );
};

const routes = rowsOf('| Adresse | Statut').map((row) => sample(row[0]!));
const redirects = rowsOf('| Ancienne adresse').map((row) => ({
  from: sample(row[0]!),
  to: sample(row[1]!),
}));

test.describe('urls.md', () => {
  test('le document donne les routes et les redirections à essayer', () => {
    expect(routes.length).toBeGreaterThan(30);
    expect(redirects.length).toBeGreaterThanOrEqual(18);
  });

  test('chaque route du contrat est servie et affiche un écran, sans erreur ni violation de CSP', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    // la fiche ticket est livrée (L23) : elle lit le ticket de l'adresse et son tracker
    await stubTicketMeta(page);
    // la vue du tracker est livrée (L29) : définition, compteurs, types, filtres et recherche du projet
    await stubTrackerView(page);
    // l'écran Board est livré (L31) : liste et vue des boards du projet
    await stubBoard(page);
    // l'écran Recherche est livré (L34) : recherche globale, facettes, recherches enregistrées, périmètre
    await stubSearch(page);
    // les écrans Backlog et Page du sprint sont livrés (L42) : backlog, sprints, burndown
    await stubBacklog(page);
    await page.route(/\/v1\/projects\/ARI\/artifacts\/[^/]+$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'a1',
          key: 'ARI-REQ-0042',
          trackerKey: 'SRS',
          status: 'open',
          version: 1,
          values: { title: 'Un ticket' },
        }),
      }),
    );
    await page.route(/\/v1\/projects\/ARI\/trackers\/SRS$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          key: 'SRS',
          name: 'Exigences',
          fields: [],
          statuses: [{ id: 's1', key: 'open', name: 'Ouvert', category: 'todo', color: 'blue' }],
          transitions: [],
        }),
      }),
    );
    // l'écran Paramètres du tracker est livré (L63) : administrateurs délégués, types de champ, champs partagés
    await page.route(/\/v1\/projects\/ARI\/trackers\/SRS\/admins$/, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
    await page.route(/\/v1\/field-types$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          'checkbox',
          'date',
          'multiselect',
          'number',
          'richtext',
          'select',
          'text',
          'user',
        ]),
      }),
    );
    await page.route(/\/v1\/projects\/ARI\/shared-fields$/, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
    const failures: string[] = [];
    for (const route of routes) {
      const response = await page.goto(`${BASE}${route.replace(/^\//, '')}`);
      if (!response || response.status() >= 400)
        failures.push(`${route} : réponse ${response?.status()}`);
      const title = page.locator('main#content').getByRole('heading', { level: 1 });
      await expect(title, route).toBeVisible();
      if ((await title.textContent()) === 'Page introuvable')
        failures.push(`${route} : page introuvable`);
    }
    expect(failures).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('chaque ancienne adresse aboutit à sa destination, requête conservée', async ({ page }) => {
    await stubApi(page);
    const failures: string[] = [];
    for (const { from, to } of redirects) {
      await page.goto(`${BASE}${from.replace(/^\//, '')}${from.includes('?') ? '&' : '?'}x=1`);
      const [path = '', query = ''] = to.split('?');
      const expected = new URLSearchParams(query);
      expected.set('x', '1');
      // une destination peut ouvrir une fenêtre à l'arrivée (`?creer=1`, L74) : la page dessous sort alors de l'arbre d'accessibilité
      await expect(
        page
          .locator('main#content')
          .getByRole('heading', { level: 1 })
          .or(page.getByRole('dialog')),
      ).toBeVisible();
      const url = new URL(page.url());
      const got = url.pathname.replace(/\/$/, '');
      if (got !== `${BASE}${path.replace(/^\//, '')}`.replace(/\/$/, ''))
        failures.push(`${from} : ${url.pathname} au lieu de ${path}`);
      for (const [key, value] of expected)
        if (url.searchParams.get(key) !== value) failures.push(`${from} : ${key} perdu`);
    }
    expect(failures).toEqual([]);
  });
});

test.describe('mobile (390 px)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('la barre basse remplace le bouton de menu et le champ de la barre haute ; « Chercher » ouvre la palette, « Menu » le rail', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    await stubApi(page);
    await page.goto(`${BASE}p/ARI/planning?vue=gantt`);
    const bar = page.getByRole('navigation', { name: 'Navigation mobile' });
    await expect(bar).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ouvrir le menu' })).toBeHidden();
    await expect(page.locator('.ath-search')).toBeHidden();
    // cibles de 44 px au moins
    for (const button of await bar.getByRole('button').all()) {
      const box = (await button.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
    // aucun défilement horizontal
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await bar.getByRole('button', { name: 'Chercher' }).click();
    await expect(page.getByRole('dialog', { name: 'Palette de commandes' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await bar.getByRole('button', { name: 'Menu' }).click();
    await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
  });

  test('« Menu » de la barre basse ouvre le rail, Échap le ferme et rend le focus à « Menu » ; « Chercher » dit qu’elle est ouverte', async ({
    page,
  }) => {
    await stubApi(page);
    await page.goto(BASE);
    const bar = page.getByRole('navigation', { name: 'Navigation mobile' });
    const menu = bar.getByRole('button', { name: 'Menu' });
    await menu.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Menu' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Replier/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(menu).toBeFocused();
    // Une fenêtre modale masque le reste aux technologies d'assistance : l'attribut se lit par la classe, pas par le rôle.
    const search = page.locator('.ath-bottom-bar__item', { hasText: 'Chercher' });
    await expect(search).toHaveAttribute('aria-expanded', 'false');
    await search.click();
    await expect(page.getByRole('dialog', { name: 'Palette de commandes' })).toBeVisible();
    await expect(search).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(search).toHaveAttribute('aria-expanded', 'false');
  });

  test('au large, la barre basse n’existe pas', async ({ page }) => {
    await stubApi(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(BASE);
    await expect(page.getByRole('navigation', { name: 'Navigation mobile' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Ouvrir le menu' })).toBeHidden();
  });

  test('hors ligne : un bandeau dit que les données sont celles du dernier chargement, le contenu reste ; au retour un toast', async ({
    page,
    context,
  }) => {
    await stubApi(page);
    await page.goto(BASE);
    await expect(page.locator('main#content').getByRole('heading', { level: 1 })).toBeVisible();
    await context.setOffline(true);
    const banner = page.locator('.ath-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(/Vous êtes hors ligne depuis \d\d:\d\d\./);
    await expect(page.locator('main#content').getByRole('heading', { level: 1 })).toBeVisible();
    await context.setOffline(false);
    await expect(banner).toBeHidden();
    await expect(page.getByText('Connexion rétablie.')).toBeVisible();
  });
});
