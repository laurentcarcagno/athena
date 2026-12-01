import { expect, test } from '@playwright/test';
import { BASE, expectStart, stubApi, stubTrackerView, watchCsp, watchErrors } from './support';

/**
 * Coque de la v2 (L17), sous les en-têtes de production : l'API est simulée dans le navigateur, aucun service n'est requis.
 * Ces parcours couvrent ce que jsdom ne montre pas : le routeur sous `/v2/`, le repli retrouvé au rechargement, la superposition du
 * rail sous 1024 px, la CSP.
 */
test.describe('coque', () => {
  test('une route du contrat sans écran livré montre son squelette sous la coque, sans violation de CSP ni appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    // la vue d'ensemble étant livrée (L35), le fil d'Ariane lit la liste des projets (route par défaut de `stubApi`) ;
    // les paramètres du projet étant livrés (L62), on visite une route encore en squelette (les paramètres du
    // tracker, comme Shell.test.tsx) pour voir le squelette
    await page.goto(`${BASE}p/ARI/parametres/trackers/SRS`);
    await expectStart(page);
    await expect(
      page
        .locator('main#content')
        .getByRole('heading', { level: 1, name: 'Paramètres du tracker' }),
    ).toBeVisible();
    // écrans livrés : la marque et les entrées « Mon travail » (L35), « Boîte de réception » (L39), « Recherche » (L34),
    // « Portefeuilles » (L53, module ppm.portfolios actif par défaut en stub), « Charge » (L59, même module),
    // « Capacité » (L59, aucun module), « Finances » (L60, module ppm.finance actif par défaut en stub),
    // « Vue d'ensemble » (L35), « Backlog » (L42),
    // « Planning » (L43), « Trackers » (L29), « Board » (L31), « Documents » (L33), « Rapports » (L47),
    // « Paramètres » (L62) et « Administration » (L40, compte admin.dev simulé) ; le projet simulé
    // n'a pas de tracker, pas de groupe sous l'entrée ; l'emplacement des plugins est là, vide
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Boîte de réception' }),
    ).toHaveCount(1);
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Recherche' }),
    ).toHaveCount(1);
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Portefeuilles' }),
    ).toHaveCount(1);
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Charge' }),
    ).toHaveCount(1);
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Capacité' }),
    ).toHaveCount(1);
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Finances' }),
    ).toHaveCount(1);
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Backlog' }),
    ).toHaveCount(1);
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Trackers' }),
    ).toHaveCount(1);
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Board' }),
    ).toHaveCount(1);
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Planning' }),
    ).toHaveCount(1);
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation principale' })
        .getByRole('link', { name: 'Rapports' }),
    ).toHaveCount(1);
    await expect(
      page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link'),
    ).toHaveCount(16);
    await expect(page.locator('[data-slot="menuItem"]')).toHaveCount(1);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('les anciennes adresses mènent à leur destination, requête conservée', async ({ page }) => {
    await stubApi(page);
    await stubTrackerView(page);
    await page.goto(`${BASE}p/ARI/membres?x=1`);
    await expect(page).toHaveURL(`${BASE}p/ARI/parametres/membres?x=1`);
    await page.goto(`${BASE}p/ARI/t/SRS/inconnu?filtre=a`);
    await expect(page).toHaveURL(`${BASE}p/ARI/t/SRS/tableau?filtre=a`);
  });

  test('une adresse inconnue est une page introuvable, qui ramène à Mon travail par le routeur', async ({
    page,
  }) => {
    await stubApi(page);
    await page.goto(`${BASE}rien-ici`);
    await expect(page.getByRole('heading', { level: 1, name: 'Page introuvable' })).toBeVisible();
    await page.getByRole('link', { name: 'Revenir à Mon travail' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Mon travail' })).toBeVisible();
    expect(new URL(page.url()).pathname).toMatch(/^\/v2\/?$/);
  });

  test('le repli du rail est retrouvé après un rechargement', async ({ page }) => {
    await stubApi(page);
    await page.goto(BASE);
    await page.getByRole('button', { name: 'Replier le menu' }).click();
    await expect(page.locator('.ath-shell')).toHaveAttribute('data-rail', 'collapsed');
    await page.reload();
    await expect(page.locator('.ath-shell')).toHaveAttribute('data-rail', 'collapsed');
    await expect(page.getByRole('button', { name: 'Déplier le menu' })).toBeVisible();
  });

  test('sous 1024 px, le rail passe en superposition : le menu l’ouvre, Échap le ferme et rend le focus', async ({
    page,
  }) => {
    await stubApi(page);
    // Entre 820 et 1024 px : le rail est en superposition, le bouton de menu est dans la barre haute. Sous 820 px la barre basse le
    // remplace (`urls.spec.ts`, mobile).
    await page.setViewportSize({ width: 900, height: 700 });
    await page.goto(BASE);
    const menu = page.getByRole('button', { name: 'Ouvrir le menu' });
    await expect(menu).toBeVisible();
    // le rail en ligne n'existe plus
    await expect(page.locator('.ath-shell__rail')).toBeHidden();
    await menu.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Menu' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Replier/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(menu).toBeFocused();
  });

  test('au bureau, le bouton de menu est caché et le rail est en ligne', async ({ page }) => {
    await stubApi(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(BASE);
    await expect(page.locator('.ath-shell__rail')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ouvrir le menu' })).toBeHidden();
  });

  test('le lien d’évitement n’apparaît qu’au clavier et mène à la zone de la page', async ({
    page,
  }) => {
    await stubApi(page);
    await page.goto(BASE);
    await expectStart(page);
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Aller au contenu' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page.locator('main#content')).toBeFocused();
  });
});
