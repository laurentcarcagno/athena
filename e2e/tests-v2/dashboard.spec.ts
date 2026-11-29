import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubCardData,
  stubDashboard,
  stubPilotData,
  stubSearch,
  stubTicketMeta,
  stubWidgets,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Le moteur de tableaux de bord (L35) : `/` (Mon travail, maquette MonTravail) et `/p/ARI` (Vue d'ensemble, maquette
 * Main). Grille de 12 colonnes, onglets `?tab=` (8 au plus par portée), mode « Organiser » (glisser-déposer au clavier
 * sur la poignée, largeur dans le menu de la carte, catalogue du rôle, retrait, PUT explicite), et lien de chaque
 * carte vers sa recherche source.
 *
 * En mode `stub`, l'API est simulée dans le navigateur (`stubDashboard`, `stubCardData`) ; en mode `live`, la
 * disposition est écrite par l'interface puis relue par l'API (`GET /v1/me/dashboard`), un onglet est créé puis supprimé
 * par l'interface (L35), et une disposition écrite par l'API rend le contenu des cartes — liste, indicateur, anneau,
 * mentions (L36).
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

test.describe('Tableau de bord : contenu des cartes, API simulée (L36)', () => {
  test.skip(!STUB, 'Mode live : la même chose est essayée contre la vraie pile plus bas.');

  test('liste, indicateur, anneau, barres, mentions, activité : contenus rendus, chaque carte garde son groupe nommé et son lien source (CSP propre)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubTicketMeta(page);
    await stubDashboard(page);
    const data = await stubCardData(page);
    await stubWidgets(page, [
      { id: 'assigned', kind: 'search', query: 'assignee = currentUser()', x: 0, y: 0, w: 7, h: 3 },
      {
        id: 'kpi',
        kind: 'chart',
        title: 'Chiffre',
        query: 'category != done',
        form: 'count',
        field: 'status',
        x: 7,
        y: 0,
        w: 5,
        h: 3,
      },
      {
        id: 'ring',
        kind: 'chart',
        title: 'Anneau',
        query: 'category != done',
        form: 'donut',
        field: 'status',
        x: 0,
        y: 3,
        w: 6,
        h: 3,
      },
      {
        id: 'bars',
        kind: 'chart',
        title: 'Barres',
        query: '',
        form: 'bars',
        field: 'tracker',
        x: 6,
        y: 3,
        w: 6,
        h: 3,
      },
      { id: 'mentions', kind: 'mentions', x: 0, y: 6, w: 6, h: 3 },
      { id: 'activity', kind: 'activity', projects: ['ARI'], x: 6, y: 6, w: 6, h: 3 },
    ]);
    await page.goto(OVERVIEW);
    await expectStart(page);

    // liste : lignes de la recherche (clé, titre, état, échéance), lien vers le tiroir `?ticket=`
    const list = page.locator('.ath-dashboard__card', { hasText: 'Mes tickets' });
    await expect(list.getByText('Crash au démarrage')).toBeVisible();
    await expect(list.getByRole('link', { name: /Ouvrir ARI-BUG-0001/ })).toHaveAttribute(
      'href',
      /ticket=ARI-BUG-0001/,
    );
    await expect(list.getByText('Ouvert')).toBeVisible();
    await expect(list.getByText('J+')).toBeVisible(); // échéance lue dans les valeurs (2999-12-10)

    // indicateur chiffré : total en grand + précision cliquable vers la facette
    const kpi = page.locator('.ath-dashboard__card', { hasText: 'Chiffre' });
    await expect(kpi.locator('.ath-dashboard__kpi-value')).toHaveText('12');
    await expect(kpi.getByRole('link', { name: /dont 7 « Ouvert »/ })).toHaveAttribute(
      'href',
      /recherche\?atql=/,
    );

    // anneau : image nommée (total + parts) et légende dont chaque entrée mène à sa recherche
    const ring = page.locator('.ath-dashboard__card', { hasText: 'Anneau' });
    await expect(ring.getByRole('img', { name: /12 au total/ })).toBeVisible();
    const legend = ring.locator('.ath-dashboard__legend-link');
    await expect(legend).toHaveCount(2);
    await expect(legend.first()).toHaveAttribute('href', /atql=.*status/);

    // barres : une ligne par valeur du champ
    const bars = page.locator('.ath-dashboard__card', { hasText: 'Barres' });
    await expect(bars.locator('.ath-dashboard__bar-link')).toHaveCount(2);

    // mentions : ligne nommée (acteur + clé), lien vers le ticket
    const mentions = page.locator('.ath-dashboard__card', { hasText: 'Mentions' });
    await expect(
      mentions.getByRole('link', { name: 'Alice vous a mentionné sur ARI-SYS-0012' }),
    ).toHaveAttribute('href', /ticket=ARI-SYS-0012/);

    // activité du projet : phrase du fil
    const activity = page.locator('.ath-dashboard__card', { hasText: 'Activité récente' });
    await expect(activity.getByText('Alice a ouvert ARI-BUG-0001')).toBeVisible();

    // chaque carte garde son nom accessible (role="group" nommé) et son lien source obligatoire
    const all = await page.locator('.ath-dashboard__card').all();
    expect(all).toHaveLength(6);
    for (const card of all) {
      expect(await card.getAttribute('role')).toBe('group');
      await expect(card.locator('a.ath-card__link')).toBeVisible();
    }
    // lectures bornées (limit=8) et facettes du champ demandé
    expect(data.searchCalls.some((s) => s.includes('limit=8'))).toBe(true);
    expect(data.facetCalls.some((s) => s.includes('field=status'))).toBe(true);
    expect(data.facetCalls.some((s) => s.includes('field=tracker'))).toBe(true);

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });
});

test.describe('Tableau de bord : cartes de pilotage, API simulée (L37)', () => {
  test.skip(!STUB, 'Mode live : la même chose est essayée contre la vraie pile plus bas.');

  test('approbations, favoris, santé, trackers, finances, risques, phase, portefeuilles, plateforme : contenus rendus, compteur d’en-tête, groupe nommé et lien source (CSP propre)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubTicketMeta(page);
    await stubDashboard(page);
    await stubCardData(page);
    const pilot = await stubPilotData(page);
    await stubWidgets(page, [
      { id: 'approvals', kind: 'approvals', x: 0, y: 0, w: 4, h: 3 },
      { id: 'favorites', kind: 'favorites', x: 4, y: 0, w: 4, h: 3 },
      { id: 'recents', kind: 'recents', x: 8, y: 0, w: 4, h: 3 },
      { id: 'platform-ops', kind: 'platform-ops', x: 0, y: 3, w: 4, h: 3 },
      { id: 'health', kind: 'health', projects: ['ARI'], x: 4, y: 3, w: 4, h: 3 },
      { id: 'tracker-status', kind: 'tracker-status', projects: ['ARI'], x: 8, y: 3, w: 4, h: 3 },
      { id: 'project-finance', kind: 'project-finance', projects: ['ARI'], x: 0, y: 6, w: 4, h: 3 },
      { id: 'risk-matrix', kind: 'risk-matrix', projects: ['ARI'], x: 4, y: 6, w: 4, h: 3 },
      { id: 'phase-gate', kind: 'phase-gate', projects: ['ARI'], x: 8, y: 6, w: 4, h: 3 },
      {
        id: 'portfolio-finance',
        kind: 'portfolio-finance',
        portfolio: 'spatial',
        x: 0,
        y: 9,
        w: 4,
        h: 3,
      },
      {
        id: 'portfolio-health',
        kind: 'portfolio-health',
        portfolio: 'spatial',
        x: 4,
        y: 9,
        w: 4,
        h: 3,
      },
      {
        id: 'portfolio-gates',
        kind: 'portfolio-gates',
        portfolio: 'spatial',
        x: 8,
        y: 9,
        w: 4,
        h: 3,
      },
    ]);
    await page.goto(HOME);
    await expectStart(page);

    // approbations : ligne nommée (clé + étape), lien vers le tiroir, compteur « 1 » dans l’en-tête
    const approvals = page.locator('.ath-dashboard__card', { hasText: 'À approuver' });
    await expect(
      approvals.getByRole('link', { name: 'Ouvrir ARI-BUG-0009 : Revue QA' }),
    ).toHaveAttribute('href', /ticket=ARI-BUG-0009/);
    await expect(approvals.locator('.ath-card__count span[aria-hidden="true"]')).toHaveText('1');

    // favoris / récents : libellés posés, liens vers le projet et le ticket
    const favorites = page.locator('.ath-dashboard__card', { hasText: 'Projets favoris' });
    await expect(favorites.getByRole('link', { name: 'Ariane' })).toHaveAttribute(
      'href',
      /\/v2\/p\/ARI$/,
    );
    const recents = page.locator('.ath-dashboard__card', { hasText: 'Récents' });
    await expect(recents.getByRole('link', { name: 'Crash au démarrage' })).toHaveAttribute(
      'href',
      /\/v2\/p\/ARI\/a\/ARI-BUG-0001$/,
    );

    // état de la plateforme : lignes nommées avec compteurs
    const ops = page.locator('.ath-dashboard__card', { hasText: 'État de la plateforme' });
    await expect(ops.getByText(/3 en retard/)).toBeVisible();
    await expect(ops.getByText(/1 en échec/)).toBeVisible();
    await expect(ops.getByText(/1 désactivés sur 4/)).toBeVisible();

    // santé du projet : pastille nommée « Attention », bloqués en grand
    const health = page.locator('.ath-dashboard__card', { hasText: 'Santé du projet' });
    await expect(health.getByText('Attention')).toBeVisible();
    await expect(health.locator('.ath-dashboard__kpi-value')).toHaveText('2');

    // trackers par statut : barre nommée, compteur « 1 »
    const trackers = page.locator('.ath-dashboard__card', { hasText: 'Trackers par statut' });
    await expect(
      trackers.getByRole('img', { name: 'Anomalies : 2 à faire, 1 en cours, 2 terminés' }),
    ).toBeVisible();
    await expect(trackers.locator('.ath-card__count span[aria-hidden="true"]')).toHaveText('1');

    // finances du projet : totaux en euros, dépassement signalé
    const finance = page.locator('.ath-dashboard__card', { hasText: 'Finances du projet' });
    await expect(finance.getByText(/100\s000/)).toBeVisible();
    await expect(finance.getByText(/dépassement/)).toBeVisible();

    // matrice des risques : tableau nommé + le plus critique mène au tiroir
    const risks = page.locator('.ath-dashboard__card', { hasText: 'Risques consolidés' });
    await expect(
      risks.getByRole('table', { name: /Matrice des risques : 2 ouverts/ }),
    ).toBeVisible();
    await expect(risks.getByRole('link', { name: /ARI-RSK-0004/ })).toHaveAttribute(
      'href',
      /ticket=ARI-RSK-0004/,
    );

    // phase et prochaine revue : phase courante, critères, pas prêt
    const phase = page.locator('.ath-dashboard__card', { hasText: 'Phase et prochaine revue' });
    await expect(phase.getByText('PDR', { exact: true })).toBeVisible();
    await expect(phase.getByText(/1 sur 2 critères remplis/)).toBeVisible();
    await expect(phase.getByText('Pas prêt')).toBeVisible();

    // finances du portefeuille : une ligne par projet du portefeuille + total
    const pfinance = page.locator('.ath-dashboard__card', { hasText: 'Finances du portefeuille' });
    await expect(pfinance.getByText('ARI', { exact: true }).first()).toBeVisible();
    await expect(pfinance.getByText('LUMEN', { exact: true }).first()).toBeVisible();
    expect(pilot.calls.some((c) => c === 'GET /v1/finance/projects/ARI')).toBe(true);
    expect(pilot.calls.some((c) => c === 'GET /v1/finance/projects/LUMEN')).toBe(true);

    // santé du portefeuille : tuiles + ligne par projet
    const phealth = page.locator('.ath-dashboard__card', { hasText: 'Santé du portefeuille' });
    await expect(phealth.getByText('Lumen', { exact: true })).toBeVisible();
    await expect(phealth.getByText('55 %')).toBeVisible();

    // portes et décisions du portefeuille : revue prévue + décision en attente
    const gates = page.locator('.ath-dashboard__card', { hasText: 'Portes et décisions à venir' });
    await expect(gates.getByText(/LUMEN/)).toBeVisible();
    await expect(gates.getByText(/1 décision en attente d’application/)).toBeVisible();

    // chaque carte garde son nom accessible (role="group" nommé) et son lien source obligatoire
    const all = await page.locator('.ath-dashboard__card').all();
    expect(all.length).toBe(12);
    for (const card of all) {
      expect(await card.getAttribute('role')).toBe('group');
      await expect(card.locator('a.ath-card__link')).toBeVisible();
    }

    // lectures attendues posées, aucune autre
    expect(pilot.calls.some((c) => c === 'GET /v1/projects/ARI/kpis')).toBe(true);
    expect(pilot.calls.some((c) => c === 'GET /v1/projects/ARI/overview')).toBe(true);
    expect(pilot.calls.some((c) => c === 'GET /v1/projects/ARI/risk-matrix')).toBe(true);
    expect(pilot.calls.some((c) => c === 'GET /v1/portfolios/spatial/health')).toBe(true);
    expect(pilot.calls.some((c) => c === 'GET /v1/admin/platform-status')).toBe(true);

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });
});

test.describe('Tableau de bord : live (L35, L36, L37)', () => {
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

    // la carte mène à sa source : lien « Ouvrir » de l’en-tête vers la boîte de réception
    // (la carte Mentions affiche maintenant son contenu L36 : état vide avec sa propre action « Ouvrir »)
    await expect(
      page.locator('.ath-dashboard__card a.ath-card__link', { hasText: 'Ouvrir' }),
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

  test('contenu des cartes (L36) : une disposition écrite par l’API rend liste, indicateur, anneau et mentions contre la vraie pile', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };

    // un ticket créé par l’API, retrouvé par la carte liste
    const stamp = Date.now();
    const created = await page.request.post('/v1/projects/ARI/trackers/BUG/artifacts', {
      data: { values: { title: `L36 carte ${stamp}` } },
      headers,
    });
    expect(
      created.ok(),
      `POST artifacts : ${created.status()} ${await created.text()}`,
    ).toBeTruthy();
    const artifact = (await created.json()) as { key: string };

    // disposition écrite par l’API sur la portée du projet ARI : liste, indicateur, anneau, mentions
    const put = await page.request.put('/v1/me/dashboard?project=ARI', {
      data: {
        widgets: [
          {
            id: 'l36-liste',
            kind: 'search',
            title: 'L36 liste',
            query: `key = "${artifact.key}"`,
            projects: ['ARI'],
            x: 0,
            y: 0,
            w: 6,
            h: 3,
          },
          {
            id: 'l36-chiffre',
            kind: 'chart',
            title: 'L36 chiffre',
            query: 'tracker = "BUG"',
            form: 'count',
            field: 'status',
            projects: ['ARI'],
            x: 6,
            y: 0,
            w: 3,
            h: 3,
          },
          {
            id: 'l36-anneau',
            kind: 'chart',
            title: 'L36 anneau',
            query: 'tracker = "BUG"',
            form: 'donut',
            field: 'status',
            projects: ['ARI'],
            x: 9,
            y: 0,
            w: 3,
            h: 3,
          },
          { id: 'l36-mentions', kind: 'mentions', x: 0, y: 3, w: 6, h: 3 },
        ],
      },
      headers,
    });
    expect(put.ok(), `PUT dashboard : ${put.status()} ${await put.text()}`).toBeTruthy();

    await page.goto(OVERVIEW);
    await expectStart(page);

    // liste : le ticket créé par l’API est rendu, avec son lien vers le tiroir
    const list = page.locator('.ath-dashboard__card', { hasText: 'L36 liste' });
    await expect(list.getByText(artifact.key)).toBeVisible();
    await expect(
      list.getByRole('link', { name: new RegExp(`Ouvrir ${artifact.key}`) }),
    ).toHaveAttribute('href', new RegExp(`ticket=${artifact.key}`));

    // indicateur : le total de la recherche du projet BUG, relu par facettes
    const chiffre = page.locator('.ath-dashboard__card', { hasText: 'L36 chiffre' });
    const value = chiffre.locator('.ath-dashboard__kpi-value');
    await expect(value).toBeVisible();
    expect(Number(await value.textContent()), 'total BUG').toBeGreaterThanOrEqual(1);

    // anneau : image nommée + au moins une part (le statut du ticket créé)
    const anneau = page.locator('.ath-dashboard__card', { hasText: 'L36 anneau' });
    await expect(anneau.getByRole('img', { name: /au total/ })).toBeVisible();
    await expect(anneau.locator('.ath-dashboard__legend-link').first()).toHaveAttribute(
      'href',
      /recherche\?atql=/,
    );

    // mentions : état vide nommé (aucune mention en dev) ou une ligne — jamais une erreur
    const mentions = page.locator('.ath-dashboard__card', { hasText: 'Mentions' });
    await expect(
      mentions.locator('.ath-dashboard__feed-row, .ath-state--empty').first(),
    ).toBeVisible();

    // chaque carte garde son lien source obligatoire
    const all = await page.locator('.ath-dashboard__card').all();
    expect(all.length).toBeGreaterThanOrEqual(4);
    for (const card of all) {
      await expect(card.locator('a.ath-card__link')).toBeVisible();
    }

    // remise en état : la disposition du projet revient à celle par défaut
    const del = await page.request.delete('/v1/me/dashboard?project=ARI', { headers });
    expect(del.ok(), `DELETE dashboard : ${del.status()}`).toBeTruthy();

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('cartes de pilotage (L37) : une disposition écrite par l’API rend santé, trackers, risques, finances, phase et liste contre la vraie pile, avec le compteur d’en-tête', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };

    // la fonctionnalité ppm.finance est éteinte par défaut dans l'environnement de test : on l'allume pour ce scénario
    const feat = await page.request.put('/v1/admin/features/ppm.finance', {
      data: { enabled: true },
      headers,
    });
    expect(
      feat.ok(),
      `PUT feature ppm.finance : ${feat.status()} ${await feat.text()}`,
    ).toBeTruthy();

    // disposition écrite par l'API sur la portée du projet ARI : cartes de pilotage L37 + une liste (compteur)
    const put = await page.request.put('/v1/me/dashboard?project=ARI', {
      data: {
        widgets: [
          {
            id: 'l37-liste',
            kind: 'search',
            title: 'L37 liste',
            query: 'tracker = "BUG"',
            projects: ['ARI'],
            x: 0,
            y: 0,
            w: 6,
            h: 3,
          },
          { id: 'l37-health', kind: 'health', projects: ['ARI'], x: 6, y: 0, w: 3, h: 3 },
          { id: 'l37-trackers', kind: 'tracker-status', projects: ['ARI'], x: 9, y: 0, w: 3, h: 3 },
          { id: 'l37-risks', kind: 'risk-matrix', projects: ['ARI'], x: 0, y: 3, w: 4, h: 3 },
          { id: 'l37-finance', kind: 'project-finance', projects: ['ARI'], x: 4, y: 3, w: 4, h: 3 },
          { id: 'l37-phase', kind: 'phase-gate', projects: ['ARI'], x: 8, y: 3, w: 4, h: 3 },
        ],
      },
      headers,
    });
    expect(put.ok(), `PUT dashboard : ${put.status()} ${await put.text()}`).toBeTruthy();

    await page.goto(OVERVIEW);
    await expectStart(page);

    // liste : le compteur d’en-tête porte le total de la recherche
    const list = page.locator('.ath-dashboard__card', { hasText: 'L37 liste' });
    await expect(list.locator('.ath-card__count span[aria-hidden="true"]')).toBeVisible();
    const count = Number(
      await list.locator('.ath-card__count span[aria-hidden="true"]').textContent(),
    );
    expect(Number.isInteger(count) && count >= 0, `compteur entier : ${count}`).toBe(true);

    // santé : pastille nommée (état lisible en toutes lettres) et bloqués en grand
    const health = page.locator('.ath-dashboard__card', { hasText: 'Santé du projet' });
    await expect(health.locator('.ath-dashboard__kpi-value')).toBeVisible();
    await expect(
      health.locator('.ath-pill', { hasText: /En bonne santé|Attention|Critique/ }).first(),
    ).toBeVisible();

    // trackers par statut : au moins une barre nommée (le projet ARI a des trackers en dev)
    const trackers = page.locator('.ath-dashboard__card', { hasText: 'Trackers par statut' });
    await expect(
      trackers.locator('.ath-dashboard__tracker').first(),
      'au moins un tracker',
    ).toBeVisible();

    // risques : matrice nommée ou état vide nommé — jamais une erreur
    const risks = page.locator('.ath-dashboard__card', { hasText: 'Risques consolidés' });
    await expect(risks.locator('.ath-dashboard__matrix, .ath-state--empty').first()).toBeVisible();

    // finances : faits (budget…) ou état vide nommé
    const finance = page.locator('.ath-dashboard__card', { hasText: 'Finances du projet' });
    await expect(finance.locator('.ath-dashboard__facts, .ath-state--empty').first()).toBeVisible();

    // phase : faits ou état vide nommé (pas de gabarit en dev)
    const phase = page.locator('.ath-dashboard__card', { hasText: 'Phase et prochaine revue' });
    await expect(phase.locator('.ath-dashboard__facts, .ath-state--empty').first()).toBeVisible();

    // chaque carte garde son lien source obligatoire
    const all = await page.locator('.ath-dashboard__card').all();
    expect(all.length).toBe(6);
    for (const card of all) {
      await expect(card.locator('a.ath-card__link')).toBeVisible();
    }

    // remise en état : la disposition du projet revient à celle par défaut
    const del = await page.request.delete('/v1/me/dashboard?project=ARI', { headers });
    expect(del.ok(), `DELETE dashboard : ${del.status()}`).toBeTruthy();

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
