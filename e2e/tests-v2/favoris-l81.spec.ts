import { expect, test, type Route } from '@playwright/test';
import {
  BASE,
  STUB,
  atStep,
  expectStart,
  login,
  stubApi,
  stubOverview,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Favoris et récents (L81, phase L) : l’étoile « Favori » de la vue d’ensemble du projet (`PUT /v1/me/pins/favorite`) et la
 * visite enregistrée à l’ouverture du projet (`POST /v1/me/pins/visit`) ; le rail relit `GET /v1/me/pins` et montre le favori.
 * En mode `stub`, un petit magasin tient les favoris ; en mode `live`, l’étoile est posée puis retirée sur la vraie pile.
 */

test.describe('Favoris L81 : API simulée', () => {
  test.skip(!STUB, 'Mode live : plus bas.');

  test('ouvrir un projet enregistre une visite ; l’étoile le met en favori, le rail le montre ; CSP propre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubOverview(page);
    const writes: string[] = [];
    const favorites: Record<string, unknown>[] = [];
    const recents: Record<string, unknown>[] = [];
    await page.route('**/v1/me/pins', (route: Route) => json(route, { favorites, recents }));
    await page.route('**/v1/me/pins/visit', (route: Route) => {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      writes.push(`POST visit ${JSON.stringify(body)}`);
      recents.splice(0, recents.length, { id: 'r1', ...body, favorite: false });
      return route.fulfill({ status: 204 });
    });
    await page.route('**/v1/me/pins/favorite', (route: Route) => {
      const { favorite, ...entry } = route.request().postDataJSON() as Record<string, unknown>;
      writes.push(`PUT favorite ${JSON.stringify({ ...entry, favorite })}`);
      favorites.splice(
        0,
        favorites.length,
        ...(favorite ? [{ id: 'f1', ...entry, favorite: true }] : []),
      );
      if (favorite) recents.splice(0, recents.length);
      return route.fulfill({ status: 204 });
    });

    await page.goto(`${BASE}p/ARI`);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Ariane' })).toBeVisible();
    await expect
      .poll(() => writes)
      .toEqual(['POST visit {"kind":"project","project":"ARI","ref":"ARI","label":"Ariane"}']);
    const rail = page.getByRole('navigation').first();
    await expect(rail.getByRole('link', { name: /Ariane/ })).toBeVisible();

    const star = page.getByRole('button', { name: 'Favori : projet ARI' });
    await expect(star).toHaveAttribute('aria-pressed', 'false');
    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('« Ariane » ajouté aux favoris.')).toBeVisible();
    await atStep(page, 'favori-projet');
    expect(writes.at(-1)).toBe(
      'PUT favorite {"kind":"project","project":"ARI","ref":"ARI","label":"Ariane","favorite":true}',
    );
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Favoris L81 : pile réelle', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('l’étoile du projet ARI se pose puis se retire, relue par l’API', async ({ page }) => {
    await login(page, `${BASE}p/ARI`);
    await expectStart(page);
    const star = page.getByRole('button', { name: 'Favori : projet ARI' });
    const read = async () =>
      (
        (await (await page.request.get('/v1/me/pins')).json()) as {
          favorites: { ref: string; kind: string }[];
        }
      ).favorites.some((p) => p.kind === 'project' && p.ref === 'ARI');
    const before = await read();
    await star.click();
    await expect.poll(read).toBe(!before);
    await star.click();
    await expect.poll(read).toBe(before);
  });
});

function json(route: Route, body: unknown) {
  return route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
}
