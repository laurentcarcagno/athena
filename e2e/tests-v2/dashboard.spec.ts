import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubDashboard,
  stubSearch,
  stubTicketMeta,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Le moteur de tableaux de bord (L35) : `/` (Mon travail, maquette MonTravail) et `/p/ARI` (Vue d'ensemble, maquette
 * Main). Grille de 12 colonnes, onglets `?tab=` (8 au plus par portée), mode « Organiser » (glisser-déposer au clavier
 * sur la poignée, largeur dans le menu de la carte, catalogue du rôle, retrait, PUT explicite), et lien de chaque
 * carte vers sa recherche source.
 *
 * En mode `stub`, l'API est simulée dans le navigateur (`stubDashboard`) ; en mode `live`, la disposition est écrite
 * par l'interface puis relue par l'API (`GET /v1/me/dashboard`), et un onglet est créé puis supprimé par l'interface.
 */

const HOME = `${BASE}`;
const OVERVIEW = `${BASE}p/ARI`;

/** Les cartes rendues, avec la position lue dans la propriété locale posée en style. */
async function cards(page: import('@playwright/test').Page) {
  return page.locator('.ath-dashboard__card').evaluateAll((els) =>
    els.map((el) => ({
      title: (el.querySelector('.ath-card__title') as HTMLElement)?.textContent ?? '',
      style: el.getAttribute('style') ?? '',
      link: el.querySelector('a.ath-card__link')?.getAttribute('href') ?? '',
    })),
  );
}

test.describe('Tableau de bord : API simulée (L35)', () => {
  test.skip(!STUB, 'Mode live : la même chose est essayée contre la vraie pile plus bas.');

  test('Mon travail : rail, onglets, grille posée, lien source de chaque carte, `?tab=`, CSP propre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubTicketMeta(page);
    const sim = await stubDashboard(page);
    await stubSearch(page);
    await page.goto(HOME);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Mon travail' })).toBeVisible();
    // l’entrée du rail est visible (écran livré)
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Mon travail', exact: true }),
    ).toBeVisible();
    // onglets : Principal (actif) et Préparation CDR
    const tablist = page.getByRole('tablist', { name: 'Onglets du tableau de bord' });
    await expect(tablist.getByRole('tab', { name: 'Principal', selected: true })).toBeVisible();
    await expect(tablist.getByRole('tab', { name: 'Préparation CDR' })).toBeVisible();
    // les deux cartes, posées en (0,0,7,3) et (7,0,5,3), chacune avec son lien vers sa source
    await expect(page.locator('.ath-dashboard__card')).toHaveCount(2);
    const list = await cards(page);
    expect(list[0]).toMatchObject({ title: 'Mes tickets' });
    expect(list[0]!.style).toContain('--card-x: 0');
    expect(list[0]!.style).toContain('--card-span: 7');
    expect(list[0]!.link).toBe(
      `${BASE}recherche?atql=${encodeURIComponent('assignee = currentUser() AND category != done')}`,
    );
    expect(list[1]).toMatchObject({ title: 'À approuver', link: `${BASE}notifications` });
    // lecture de la portée personnelle
    expect(sim.gets.some((g) => g === 'GET ' + `${ORIGIN}/v1/me/dashboard`)).toBe(true);
    expect(sim.gets.some((g) => g.startsWith(`GET ${ORIGIN}/v1/me/dashboard/tabs`))).toBe(true);
    // `?tab=cdr` : disposition de l'onglet nommé, posée par un clic sur l'onglet
    await page.getByRole('tab', { name: 'Préparation CDR' }).click();
    await expect(page).toHaveURL(/\/v2\?tab=cdr$/);
    await expect(page.locator('.ath-dashboard__card')).toHaveCount(1);
    expect((await cards(page))[0]).toMatchObject({ title: 'En retard' });
    expect(sim.gets.some((g) => g.includes('tab=cdr'))).toBe(true);
    // le lien « Tout voir » d'une carte de recherche mène à la recherche source (préfixe compris)
    await page.getByRole('link', { name: /Tout voir/ }).click();
    await expect(page).toHaveURL(new RegExp(`${BASE}recherche\\?atql=`));
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('Vue d’ensemble du projet : même moteur, portée `project=ARI`', async ({ page }) => {
    const unexpected = await stubApi(page);
    const sim = await stubDashboard(page);
    // le fil d'Ariane lit la liste des projets quand la vue d'ensemble est livrée
    await stubSearch(page);
    await page.goto(OVERVIEW);
    await expectStart(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Vue d’ensemble du projet' }),
    ).toBeVisible();
    await expect(page.locator('.ath-dashboard__card')).toHaveCount(2);
    expect(sim.gets.some((g) => g.includes('/v1/me/dashboard?project=ARI'))).toBe(true);
    expect(sim.gets.some((g) => g.includes('/v1/me/dashboard/tabs?project=ARI'))).toBe(true);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('« Organiser » : catalogue, ajout, déplacement au clavier (poignée), largeur, retrait, PUT consigné', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubDashboard(page);
    await page.goto(HOME);
    await expectStart(page);
    await expect(page.locator('.ath-dashboard__card')).toHaveCount(2);
    await page.getByRole('button', { name: 'Organiser' }).click();
    // catalogue du rôle lu à l'ouverture de l'édition
    const catalog = page.getByRole('complementary', { name: 'Catalogue des cartes' });
    await expect(catalog).toBeVisible();
    // ajouter « Mentions » : posée à la première place libre (0,3,4,3)
    await catalog.getByRole('button', { name: /Ajouter la carte « Mentions »/ }).click();
    await expect(page.locator('.ath-dashboard__card')).toHaveCount(3);
    expect((await cards(page)).find((c) => c.title === 'Mentions')?.style).toContain('--card-y: 3');
    // déplacer « Mes tickets » au clavier : poignée, Entrée pour saisir, flèche droite, Entrée pour poser
    const handle = page.getByRole('button', { name: /Déplacer la carte « Mes tickets »/ });
    await handle.focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await expect
      .poll(async () => (await cards(page)).find((c) => c.title === 'Mes tickets')?.style)
      .toContain('--card-x: 1');
    // largeur via le menu de la carte : « Large » passe « Mes tickets » en 8 colonnes
    const card = page.locator('.ath-dashboard__card', { hasText: 'Mes tickets' }).first();
    await card.getByRole('button', { name: /Actions sur la carte « Mes tickets »/ }).click();
    await page.getByRole('menuitem', { name: /Large · 8 colonnes/ }).click();
    await expect
      .poll(async () => (await cards(page)).find((c) => c.title === 'Mes tickets')?.style)
      .toContain('--card-span: 8');
    // retirer « À approuver »
    await page
      .locator('.ath-dashboard__card', { hasText: 'À approuver' })
      .first()
      .getByRole('button', { name: /Actions sur la carte « À approuver »/ })
      .click();
    await page.getByRole('menuitem', { name: /Retirer la carte « À approuver »/ }).click();
    await expect(page.locator('.ath-dashboard__card')).toHaveCount(2);
    // enregistrer : PUT consigné avec la position déplacée et la largeur changée
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await expect
      .poll(() => sim.writes.some((w) => w.method === 'PUT' && w.url.includes('/v1/me/dashboard')))
      .toBe(true);
    const put = sim.writes.find((w) => w.method === 'PUT')!;
    const widgets = (put.body as { widgets: { id: string; x: number; w: number }[] }).widgets;
    expect(widgets.find((w) => w.id === 'assigned')).toMatchObject({ x: 1, w: 8 });
    expect(widgets.some((w) => w.id.startsWith('mentions-'))).toBe(true);
    expect(widgets.some((w) => w.id === 'approvals')).toBe(false);
    // toast puis retour en lecture
    await expect(page.getByText('Tableau de bord enregistré.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Organiser' })).toBeVisible();
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('onglets : créer (POST consigné, `?tab=` posé), renommer (PATCH), supprimer (DELETE, retour au principal)', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    const sim = await stubDashboard(page);
    await page.goto(HOME);
    await expectStart(page);
    await expect(page.locator('.ath-dashboard__card')).toHaveCount(2);
    // créer un onglet depuis le « + » de la barre d'onglets
    await page.getByRole('button', { name: 'Ajouter un onglet' }).click();
    const dialog = page.getByRole('dialog', { name: 'Créer un onglet' });
    await dialog.getByLabel('Nom de l’onglet').fill('Équipe bord');
    await dialog.getByRole('button', { name: 'Créer' }).click();
    await expect(page).toHaveURL(/\/v2\?tab=equipe-bord$/);
    await expect
      .poll(() =>
        sim.writes.some((w) => w.method === 'POST' && w.url.includes('/v1/me/dashboard/tabs')),
      )
      .toBe(true);
    expect(sim.writes.find((w) => w.method === 'POST')?.body).toEqual({ title: 'Équipe bord' });
    // renommer l'onglet courant en édition
    await page.getByRole('button', { name: 'Organiser' }).click();
    await page.getByRole('button', { name: 'Renommer cet onglet' }).click();
    const rename = page.getByRole('dialog', { name: 'Renommer l’onglet' });
    await rename.getByLabel('Nom de l’onglet').fill('Bord v2');
    await rename.getByRole('button', { name: 'Renommer' }).click();
    await expect
      .poll(() =>
        sim.writes.some(
          (w) =>
            w.method === 'PATCH' &&
            /\/tabs\/equipe-bord/.test(w.url) &&
            (w.body as { title: string }).title === 'Bord v2',
        ),
      )
      .toBe(true);
    // supprimer l'onglet nommé : confirmation, DELETE consigné, retour à l'onglet principal
    await page.getByRole('button', { name: 'Supprimer cet onglet' }).click();
    const del = page.getByRole('alertdialog', { name: /Supprimer l’onglet/ });
    await del.getByRole('button', { name: 'Supprimer' }).click();
    await expect(page).toHaveURL(/\/v2\/?$/);
    await expect
      .poll(() =>
        sim.writes.some((w) => w.method === 'DELETE' && /\/tabs\/equipe-bord/.test(w.url)),
      )
      .toBe(true);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });
});

test.describe('Tableau de bord : live (L35)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('la disposition écrite par l’interface est relue par l’API ; un onglet créé par l’interface est retrouvé puis supprimé', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };

    // Mon travail : disposition vide par défaut, puis une carte ajoutée depuis le catalogue et enregistrée
    await page.goto(HOME);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Mon travail' })).toBeVisible();
    await expect(page.getByText('Aucune carte sur cet onglet.')).toBeVisible();
    await page.getByRole('button', { name: 'Organiser le tableau de bord' }).click();
    const catalog = page.getByRole('complementary', { name: 'Catalogue des cartes' });
    await expect(catalog).toBeVisible();
    await catalog.getByRole('button', { name: /Ajouter la carte « Mentions »/ }).click();
    await expect(page.locator('.ath-dashboard__card')).toHaveCount(1);
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByText('Tableau de bord enregistré.')).toBeVisible();
    // relue par l'API : la carte est dans la disposition
    const relu = await page.request.get('/v1/me/dashboard', { headers });
    expect(relu.ok(), `GET dashboard : ${relu.status()}`).toBeTruthy();
    const layout = (await relu.json()) as {
      widgets: { id: string; kind: string; x: number; w: number }[];
    };
    expect(layout.widgets.some((w) => w.kind === 'mentions' && w.x === 0 && w.w === 4)).toBe(true);

    // la carte mène à sa source : lien « Ouvrir » vers la boîte de réception
    await expect(
      page.locator('.ath-dashboard__card').getByRole('link', { name: /Ouvrir/ }),
    ).toHaveAttribute('href', /\/v2\/notifications$/);

    // un onglet créé par l'interface est retrouvé par l'API, puis supprimé par l'interface
    await page.getByRole('button', { name: 'Ajouter un onglet' }).click();
    const stamp = Date.now();
    const dialog = page.getByRole('dialog', { name: 'Créer un onglet' });
    await dialog.getByLabel('Nom de l’onglet').fill(`L35 live ${stamp}`);
    await dialog.getByRole('button', { name: 'Créer' }).click();
    await expect(page).toHaveURL(/tab=l35-live-/);
    const tabs = await page.request.get('/v1/me/dashboard/tabs', { headers });
    const listed = (await tabs.json()) as { tabs: { id: string; title: string | null }[] };
    const made = listed.tabs.find((t) => t.title === `L35 live ${stamp}`);
    expect(made, `onglet « L35 live ${stamp} » dans ${JSON.stringify(listed)}`).toBeTruthy();
    // la disposition de ce nouvel onglet se enregistre aussi (portée lue avec `tab=`) : onglet vide, action de l'état vide
    await page.getByRole('button', { name: 'Organiser le tableau de bord' }).click();
    await catalog.getByRole('button', { name: /Ajouter la carte « Mentions »/ }).click();
    await page.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByText('Tableau de bord enregistré.')).toBeVisible();
    const tabLayout = await page.request.get(`/v1/me/dashboard?tab=${made!.id}`, { headers });
    expect(
      ((await tabLayout.json()) as { widgets: { kind: string }[] }).widgets.some(
        (w) => w.kind === 'mentions',
      ),
    ).toBe(true);
    // supprimer l'onglet par l'interface, après confirmation (le bouton n'existe qu'en édition : rouvrir « Organiser »)
    await page.getByRole('button', { name: 'Organiser' }).click();
    await page.getByRole('button', { name: 'Supprimer cet onglet' }).click();
    await page
      .getByRole('alertdialog', { name: /Supprimer l’onglet/ })
      .getByRole('button', { name: 'Supprimer' })
      .click();
    await expect(page).toHaveURL(/\/v2\/?$/);
    const after = (await (await page.request.get('/v1/me/dashboard/tabs', { headers })).json()) as {
      tabs: { id: string }[];
    };
    expect(after.tabs.some((t) => t.id === made!.id)).toBe(false);

    // la Vue d’ensemble du projet porte le même moteur, borné au projet
    await page.goto(OVERVIEW);
    await expectStart(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Vue d’ensemble du projet' }),
    ).toBeVisible();
    const projectLayout = await page.request.get('/v1/me/dashboard?project=ARI', { headers });
    expect(projectLayout.ok()).toBe(true);

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
