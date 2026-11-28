import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubDocs,
  watchCsp,
  watchErrors,
} from './support';

/**
 * L'écran Documents StrictDoc (L33) : `/p/:p/documents` (index, motif M-Liste : recherche, documents groupés par source,
 * couverture par source, actions d'administration sync/writeback réservées à l'administrateur) et
 * `/p/:p/documents/:doc` (motif M-Fiche : plan en arbre, nœud sélectionné par l'ancre `#UID`, citations).
 *
 * En mode `stub`, l'API est simulée dans le navigateur (`stubDocs`) ; en mode `live`, une source `urd` est indexée par
 * l'API sur le projet ARI, un bug est lié à l'exigence URD-1, puis la page est relue par l'interface et les citations
 * sont relues par l'API.
 */

const INDEX = `${BASE}p/ARI/documents`;
const DOC = `${BASE}p/ARI/documents/urd.docs-urd`;

test.describe('Documents : API simulée (L33)', () => {
  test.skip(!STUB, 'Mode live : la même chose est essayée contre la vraie pile plus bas.');

  test('index : documents groupés par source, couverture, recherche, actions admin (sync, writeback)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubDocs(page);
    await page.goto(INDEX);
    await expectStart(page);
    // deux documents, groupés par source (srs puis urd)
    await expect(page.getByRole('link', { name: 'Exigences utilisateur' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Exigences logicielles' })).toBeVisible();
    await expect(page.getByText('docs/urd.sdoc')).toBeVisible();
    await expect(page.getByText('a1b2c3d4')).toBeVisible();
    // couverture par source : anneau 50 % pour urd, dépliage avec exigence sans ticket et ticket sans exigence
    const urd = page.locator('section[aria-label="urd"]');
    await expect(urd.getByText('50 %')).toBeVisible();
    await urd.getByRole('button', { name: 'Couverture' }).click();
    await expect(urd.getByText('URD-2')).toBeVisible();
    const orphan = urd.getByRole('link', { name: 'ARI-BUG-0001' });
    await expect(orphan).toBeVisible();
    expect(await orphan.getAttribute('href')).toBe('/v2/p/ARI/a/ARI-BUG-0001');
    // recherche par UID : un résultat menant au document ancré
    await page.getByRole('searchbox', { name: 'UID ou texte' }).fill('URD-1');
    await page.getByRole('button', { name: 'Rechercher', exact: true }).click();
    const hit = page.getByRole('link', { name: /URD-1/ });
    await expect(hit).toBeVisible();
    expect(await hit.getAttribute('href')).toBe('/v2/p/ARI/documents/urd.docs-urd#URD-1');
    expect(sim.searches).toContain('URD-1');
    // admin (admin.dev) : synchroniser la source urd par la modale, écriture consignée
    await page.getByRole('button', { name: 'Synchroniser la source…' }).nth(1).click();
    const dialog = page.getByRole('dialog', { name: 'Synchroniser la source urd' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Dépôt (chemin GitLab)').fill('group/docs');
    await dialog.getByRole('button', { name: 'Synchroniser', exact: true }).click();
    await expect
      .poll(
        () =>
          sim.writes.filter((w) => w.method === 'POST' && w.url.endsWith('/docs/urd/sync')).length,
      )
      .toBe(1);
    expect(sim.writes.find((w) => w.url.endsWith('/docs/urd/sync'))?.body).toEqual({
      repo: 'group/docs',
      ref: 'main',
    });
    await expect(page.getByText(/Source synchronisée : 1 fichier, 4 nœuds indexés/)).toBeVisible();
    // réécriture (writeback) : merge request ouverte, lien rendu
    await page.getByRole('button', { name: 'Réécrire dans la source…' }).first().click();
    const wb = page.getByRole('dialog', { name: 'Réécrire dans la source srs' });
    await wb.getByLabel('Dépôt (chemin GitLab)').fill('group/docs');
    await wb.getByRole('button', { name: 'Réécrire dans la source', exact: true }).click();
    await expect
      .poll(() => sim.writes.filter((w) => w.url.endsWith('/docs/srs/writeback')).length)
      .toBe(1);
    await expect(page.getByText(/Merge request !7 ouverte/)).toBeVisible();
    expect(csp).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('page d’un document : plan en arbre, sélection par ancre, citations, recherche limitée au document', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubDocs(page);
    await page.goto(DOC);
    await expectStart(page);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Exigences utilisateur' }),
    ).toBeVisible();
    const tree = page.getByRole('tree', { name: 'Plan du document' });
    await expect(tree).toBeVisible();
    // niveaux ARIA : section puis trois nœuds de profondeur 2
    const items = tree.getByRole('treeitem');
    await expect(items.nth(0)).toHaveAttribute('aria-level', '1');
    await expect(items.nth(1)).toHaveAttribute('aria-level', '2');
    await expect(items.nth(1)).toHaveAttribute('aria-setsize', '3');
    await expect(tree.getByText('URD-1')).toBeVisible();
    await expect(tree.getByText('2 citations')).toBeVisible();
    // contenu en lecture
    await expect(page.getByText('L’utilisateur doit pouvoir se connecter.')).toBeVisible();
    // sélection du nœud par clic : ancre #URD-1, fiche (parents), aria-current sur l'article
    await tree.getByRole('treeitem', { name: /URD-1/ }).click();
    await expect(page).toHaveURL(/#URD-1$/);
    const fiche = page.getByRole('complementary', { name: 'URD-1' });
    await expect(fiche).toBeVisible();
    await expect(fiche.getByText('Sections parentes')).toBeVisible();
    await expect(page.locator('#URD-1')).toHaveAttribute('aria-current', 'true');
    // citations de l'exigence : tickets liés, statut, lien suspect nommé
    await page.getByRole('button', { name: '2 citations' }).click();
    const region = page.getByRole('region', { name: 'Tickets citant URD-1' });
    await expect(region).toBeVisible();
    const ticket = region.getByRole('link', { name: /ARI-BUG-0001/ });
    await expect(ticket).toBeVisible();
    expect(await ticket.getAttribute('href')).toBe('/v2/p/ARI/a/ARI-BUG-0001');
    await expect(region.getByText('Lien suspect')).toBeVisible();
    // recherche limitée au document (?doc=)
    await page.getByRole('searchbox', { name: /UID ou texte/ }).fill('URD-1');
    await page.getByRole('button', { name: 'Rechercher', exact: true }).click();
    await expect(page.getByRole('link', { name: /URD-1/ }).first()).toBeVisible();
    expect(sim.searches.some((s) => s === 'URD-1 (doc=urd.docs-urd)')).toBe(true);
    expect(csp).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Documents : API réelle (L33)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  const URD = `[DOCUMENT]\r
TITLE: Exigences utilisateur\r
\r
[[SECTION]]\r
TITLE: Connexion\r
\r
[REQUIREMENT]\r
UID: URD-1\r
TITLE: Authentification\r
STATEMENT: >>>\r
L'utilisateur doit pouvoir se connecter.\r
<<<\r
\r
[REQUIREMENT]\r
UID: URD-2\r
TITLE: Journalisation\r
STATEMENT: >>>\r
Chaque connexion est journalisée.\r
<<<\r
\r
[[/SECTION]]\r
`;

  test('source indexée par l’API, bug lié à URD-1, page lue par l’interface, citations relues par l’API', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    // indexe la source urd (admin) : le module documents devient actif
    const indexed = await page.request.post('/v1/projects/ARI/docs/urd/index', {
      data: { files: [{ path: 'docs/urd.sdoc', content: URD }], gitSha: 'a1b2c3d4e5f6a7b8' },
      headers,
    });
    expect(indexed.ok(), `POST index : ${indexed.status()} ${await indexed.text()}`).toBeTruthy();
    // lie le bug seed ARI-BUG-0001 à l'exigence URD-1
    const linked = await page.request.post('/v1/projects/ARI/artifacts/ARI-BUG-0001/doc-links', {
      data: { source: 'urd', uid: 'URD-1' },
      headers,
    });
    expect(linked.ok(), `POST doc-links : ${linked.status()} ${await linked.text()}`).toBeTruthy();

    await page.goto(INDEX);
    await expectStart(page);
    // le document indexé est listé, avec sa source et son SHA
    const row = page.getByRole('link', { name: 'Exigences utilisateur' });
    await expect(row).toBeVisible();
    await expect(page.getByText('a1b2c3d4')).toBeVisible();
    // couverture par source : 1 exigence couverte sur 2
    await page.getByRole('button', { name: 'Couverture' }).nth(1).click(); // groupe urd (srs d'abord)
    await expect(page.getByText('1 sur 2 exigences couvertes')).toBeVisible();

    // page du document : plan, nœud sélectionné par ancre, citations relues par l'API
    await page.goto(`${DOC}#URD-1`);
    await expectStart(page);
    const tree = page.getByRole('tree', { name: 'Plan du document' });
    await expect(tree.getByText('URD-1')).toBeVisible();
    await expect(tree.getByText('URD-2')).toBeVisible();
    await expect(page.locator('#URD-1')).toHaveAttribute('aria-current', 'true');
    await page.getByRole('button', { name: /1 citation/ }).click();
    const region = page.getByRole('region', { name: 'Tickets citant URD-1' });
    await expect(region.getByRole('link', { name: /ARI-BUG-0001/ })).toBeVisible();
    // relu par l'API : le lien documentaire existe bien, de ARI-BUG-0001 vers URD-1
    const relu = await page.request.get('/v1/projects/ARI/artifacts/ARI-BUG-0001/doc-links');
    expect((await relu.json()) as unknown[]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ uid: 'URD-1', source: 'urd', suspect: false }),
      ]),
    );
    // recherche dans le document
    await page.getByRole('searchbox', { name: /UID ou texte/ }).fill('authentification');
    await page.getByRole('button', { name: 'Rechercher', exact: true }).click();
    await expect(page.getByRole('link', { name: /URD-1/ }).first()).toBeVisible();
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
