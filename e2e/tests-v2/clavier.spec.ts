import { expect, test, type Page, type Route } from '@playwright/test';
import { BASE, STUB, expectStart, login, stubApi, stubTicketMeta, watchCsp, watchErrors } from './support';

/**
 * Tiroir de détail et clavier (L20), sous les en-têtes de production : l'API est simulée dans le navigateur. Le tiroir vit dans l'adresse
 * (`?ticket=`), `Ctrl Entrée` de la palette l'ouvre, `Échap` le ferme, `?` ouvre l'aide-mémoire et les raccourcis se désactivent ou se
 * remappent (WCAG 2.1.4).
 */
const KEY = 'SAT1-REQ-0042';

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

async function stubTickets(page: Page): Promise<void> {
  await stubTicketMeta(page);
  await page.route(/\/v1\/projects$/, (route) => json(route, [{ key: 'SAT1', name: 'Logiciel de vol' }]));
  await page.route(/\/v1\/search\?/, (route) => json(route, { total: 1, hits: [HIT] }));
  await page.route(/\/v1\/projects\/SAT1\/artifacts\/[^/]+$/, (route) =>
    json(route, {
      id: 'a1',
      key: decodeURIComponent(route.request().url().split('/').pop() ?? KEY),
      trackerKey: 'SRS',
      status: 'review',
      version: 4,
      values: { title: 'Délai de reprise après reset watchdog' },
    }),
  );
  await page.route(/\/v1\/projects\/SAT1\/trackers\/SRS$/, (route) =>
    json(route, {
      key: 'SRS',
      name: 'Exigences logicielles',
      fields: [],
      statuses: [{ id: 's1', key: 'review', name: 'En revue', category: 'doing', color: 'yellow' }],
      transitions: [],
    }),
  );
}

const drawer = (page: Page) => page.getByRole('complementary', { name: `Détail de ${KEY}` });

test.describe('tiroir de détail', () => {
  test('l’adresse ouvre le tiroir, Échap le ferme et la requête garde le reste, sans violation de CSP', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    await stubTickets(page);
    await page.goto(`${BASE}projets?tri=-key&ticket=${KEY}`);
    await expectStart(page);
    await expect(drawer(page)).toBeVisible();
    // au bureau, la page reste utilisable à côté du tiroir
    expect(await page.locator('main#content').getAttribute('inert')).toBeNull();
    await expect(drawer(page).getByRole('heading', { level: 2, name: 'Délai de reprise après reset watchdog' })).toBeVisible();
    await expect(drawer(page).getByText('En revue')).toBeVisible();
    // la page reste là et utilisable : le tiroir est à côté, il ne la recouvre pas
    await expect(page.locator('main#content').getByRole('heading', { level: 1 })).toBeVisible();
    const main = await page.locator('main#content').boundingBox();
    const aside = await drawer(page).boundingBox();
    expect(main && aside && main.x + main.width <= aside.x + 1).toBe(true);
    await page.keyboard.press('Escape');
    await expect(drawer(page)).toHaveCount(0);
    expect(new URL(page.url()).search).toBe('?tri=-key');
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('Ctrl Entrée dans la palette ouvre le ticket dans le tiroir, sur la page où l’on est', async ({ page }) => {
    await stubApi(page);
    await stubTickets(page);
    await page.goto(`${BASE}projets`);
    await expectStart(page);
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox').pressSequentially(KEY);
    await expect(page.getByRole('option').first()).toContainText(KEY);
    await expect(page.getByText('ouvrir dans le tiroir')).toBeVisible();
    await page.keyboard.press('Control+Enter');
    await expect(drawer(page)).toBeVisible();
    await expect(page).toHaveURL(`${BASE}projets?ticket=${KEY}`);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // le focus est dans le tiroir, Échap le ferme, le focus quitte le tiroir
    await expect(drawer(page).locator('.ath-drawer')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(drawer(page)).toHaveCount(0);
  });

  test('« Ouvrir en pleine page » et Entrée mènent à la fiche du contrat, Retour ferme', async ({ page }) => {
    await stubApi(page);
    await stubTickets(page);
    await page.goto(`${BASE}projets`);
    await expectStart(page);
    await page.evaluate((key) => {
      history.pushState({}, '', `${location.pathname}?ticket=${key}`);
      dispatchEvent(new PopStateEvent('popstate'));
    }, KEY);
    await expect(drawer(page)).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`${BASE}p/SAT1/a/${KEY}`);
    await expect(drawer(page)).toHaveCount(0);
    await page.goBack();
    await expect(drawer(page)).toBeVisible();
    await page.goBack();
    await expect(drawer(page)).toHaveCount(0);
  });

  for (const width of [1440, 390]) {
    test(`à ${width} px, le focus d’un lien de la page lui revient à la fermeture du tiroir (Échap)`, async ({ page }) => {
      await stubApi(page);
      await stubTickets(page);
      await page.setViewportSize({ width, height: 900 });
      // écran livré avec des liens dans la page (la v1 étant retirée en L72, le squelette n'a plus de lien)
      await page.goto(`${BASE}p/SAT1`);
      // à 390 px le rail est une superposition : on attend la page, pas le rail
      await expect(page.locator('main#content').getByRole('heading', { level: 1 })).toBeVisible();
      const origin = page.locator('main#content').getByRole('link').first();
      await origin.focus();
      await expect(origin).toBeFocused();
      await page.evaluate((key) => {
        history.pushState({}, '', `${location.pathname}?ticket=${key}`);
        dispatchEvent(new PopStateEvent('popstate'));
      }, KEY);
      await expect(drawer(page)).toBeVisible();
      // sous 1024 px la page est inerte et le lien d'évitement mène au tiroir ; au-dessus il mène à la page
      const skip = page.getByRole('link', { name: 'Aller au contenu' });
      await expect(skip).toHaveAttribute('href', width < 1024 ? '#detail' : '#content');
      await page.keyboard.press('Escape');
      await expect(drawer(page)).toHaveCount(0);
      expect(await page.locator('main#content').getAttribute('inert')).toBeNull();
      await expect(origin).toBeFocused();
    });
  }

  test('à 390 px, le tiroir recouvre la page sans défilement horizontal', async ({ page }) => {
    await stubApi(page);
    await stubTickets(page);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(`${BASE}projets?ticket=${KEY}`);
    await expect(drawer(page)).toBeVisible();
    const box = await drawer(page).boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 390 + 1).toBe(true);
    // le tiroir recouvre la page : elle est inerte, le focus ne passe pas dessous ; elle se libère avec le tiroir
    await expect(page.locator('main#content')).toHaveAttribute('inert', '');
    await drawer(page).getByRole('button', { name: 'Fermer' }).focus();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => document.activeElement?.closest('main#content') !== null)).toBe(false);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBe(0);
    await drawer(page).getByRole('button', { name: 'Fermer' }).click();
    await expect(drawer(page)).toHaveCount(0);
    expect(await page.locator('main#content').getAttribute('inert')).toBeNull();
  });
});

test.describe('raccourcis clavier', () => {
  test('N fait ce que fait « Créer », mais pas dans un champ de saisie', async ({ page }) => {
    await stubApi(page);
    await page.goto(BASE);
    await expectStart(page);
    const create = page.getByRole('button', { name: 'Créer', exact: true });
    await expect(create).toHaveAttribute('aria-keyshortcuts', 'N');
    await page.keyboard.press('n');
    // la fenêtre de création contextuelle (L30) s'ouvre
    await expect(page.getByRole('dialog', { name: 'Créer un ticket' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+k');
    const field = page.getByRole('combobox');
    await field.pressSequentially('nnn');
    await expect(field).toHaveValue('nnn');
    await expect(page.getByRole('dialog', { name: 'Créer un ticket' })).toHaveCount(0);
  });

  test('« ? » ouvre l’aide-mémoire : désactiver les raccourcis ou en remapper un, et le réglage est gardé', async ({ page }) => {
    await stubApi(page);
    await page.goto(BASE);
    await expectStart(page);
    await page.keyboard.press('?');
    const sheet = page.getByRole('dialog', { name: 'Raccourcis clavier' });
    await expect(sheet).toBeVisible();
    // « Créer » prend la touche Q
    await sheet.getByRole('button', { name: 'Modifier la touche : Créer' }).click();
    await page.keyboard.press('q');
    await expect(sheet.getByText('La touche de « Créer » est maintenant Q.')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Créer', exact: true })).toHaveAttribute('aria-keyshortcuts', 'Q');
    // la touche d'origine n'agit plus, la nouvelle agit, et le réglage survit au rechargement
    await page.keyboard.press('n');
    await expect(page.getByRole('dialog', { name: 'Créer un ticket' })).toHaveCount(0);
    await page.reload();
    await expectStart(page);
    await page.keyboard.press('q');
    await expect(page.getByRole('dialog', { name: 'Créer un ticket' })).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Créer un ticket' })).toHaveCount(0);
    // tout éteindre par le menu du profil : plus de touche affichée, plus de « ? »
    await page.getByRole('button', { name: /Menu du profil/ }).click();
    await page.getByRole('menuitem', { name: 'Raccourcis clavier' }).click();
    await page.getByRole('dialog', { name: 'Raccourcis clavier' }).getByText('Raccourcis à une touche', { exact: true }).click();
    await page.keyboard.press('Escape');
    const button = page.getByRole('button', { name: 'Créer', exact: true });
    await expect(button).not.toHaveAttribute('aria-keyshortcuts', /.+/);
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

/**
 * Le tiroir contre la vraie pile (API, Keycloak, base de développement) : c'est le premier écran qui affiche un vrai ticket. Le ticket
 * `ARI-BUG-0001` est celui de `global-setup.mjs` (titre « Crash au démarrage », statut « Ouvert » de teinte `blue`).
 */
test.describe('tiroir de détail : API réelle', () => {
  test.skip(STUB, 'Mode stub : le ticket réel demande l’API, la base et Keycloak.');
  const REAL = 'ARI-BUG-0001';
  const realDrawer = (page: Page, key = REAL) => page.getByRole('complementary', { name: `Détail de ${key}` });

  test('un ticket lisible : titre (values.title), version, statut nommé par le tracker et sa teinte, sans violation de CSP', async ({ page }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, `${BASE}projets?ticket=${REAL}`);
    await expectStart(page);
    const aside = realDrawer(page);
    await expect(aside).toBeVisible();
    await expect(aside.getByRole('heading', { level: 2, name: 'Crash au démarrage' })).toBeVisible();
    // la définition du tracker nomme le statut et sa teinte (`statuses[].color` ∈ STATUS_TONES) ; le tracker porte son nom
    const pill = aside.locator('.ath-pill', { hasText: 'Ouvert' });
    await expect(pill).toBeVisible();
    await expect(pill).toHaveClass(/ath-pill--blue/);
    // l'en-tête de la fiche dit le tracker et la version (le tracker n'a pas de type : son nom tient lieu de type)
    await expect(aside.getByText(/Bugs · version 1/)).toBeVisible();
    // la même lecture, faite par l'API : le titre vient bien de `values.title`
    const artifact = await page.evaluate(async (key) => (await fetch(`/v1/projects/ARI/artifacts/${key}`, { credentials: 'include' })).json(), REAL) as {
      values: { title: string };
    };
    expect(artifact.values.title).toBe('Crash au démarrage');
    await page.keyboard.press('Escape');
    await expect(aside).toHaveCount(0);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    // GitLab n'est pas configuré dans l'infrastructure de développement : l'API répond 503 « unavailable » sur `code-repos`
    // (contrat prévu, lu comme « indisponible » par la fiche) ; le navigateur consigne cette réponse réseau en erreur de console.
    const attendues = errors.filter((e) => !e.includes('503') || !e.includes('/code-repos'));
    expect(attendues, `erreurs : ${attendues.join(' | ')}`).toEqual([]);
  });

  test('un ticket qui n’existe pas : « Ticket introuvable » (404), distinct de la lecture interdite', async ({ page }) => {
    await login(page, `${BASE}projets?ticket=ARI-BUG-9999`);
    const aside = realDrawer(page, 'ARI-BUG-9999');
    await expect(aside.getByText('Ticket introuvable')).toBeVisible();
    await expect(aside.getByText('Lecture interdite')).toHaveCount(0);
    await aside.getByRole('button', { name: 'Fermer le tiroir' }).click();
    await expect(aside).toHaveCount(0);
  });

  test('un ticket refusé (compte `finance` seul) : « Lecture interdite » (403), avec qui peut donner l’accès', async ({ page }) => {
    await login(page, `${BASE}finances?ticket=${REAL}`, 'finance.dev', 'dev-only-finance');
    const aside = realDrawer(page);
    await expect(aside.getByText('Lecture interdite')).toBeVisible();
    await expect(aside.getByText('Ticket introuvable')).toHaveCount(0);
    await expect(aside.getByText('Chef de projet')).toBeVisible();
    await expect(aside.getByText('Administrateur')).toBeVisible();
  });
});
