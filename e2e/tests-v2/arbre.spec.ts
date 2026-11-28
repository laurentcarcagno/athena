import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubTicketMeta,
  stubTree,
  watchCsp,
  watchErrors,
} from './support';

/**
 * La vue Arbre du tracker (L32, planche Tracker) : `/p/:p/t/:tracker/arbre` — hiérarchie parent/enfant chargée par
 * niveaux, dépliage, navigation clavier, et rattachement par glisser-déposer (dnd-kit : poignée nommée,
 * Espace/flèches/Espace/Échap) et par la fenêtre « Rattacher à… » (100 % clavier), qui écrivent par l'API des liens
 * (`POST …/artifacts/:clé/links` avec le type hiérarchique, puis `DELETE …/links/:id` de l'ancien parent).
 *
 * En mode `stub`, l'API est simulée dans le navigateur (`stubTree`) ; en mode `live`, deux bugs sont créés par l'API
 * sur le projet ARI (tracker BUG, sans type donc toutes les vues), l'un est rattaché sous l'autre par l'interface,
 * puis les liens sont relus par l'API.
 */

const VIEW = `${BASE}p/ARI/t/SRS/arbre`;
const K = (n: number) => `ARI-SRS-${String(n).padStart(4, '0')}`;

test.describe('vue Arbre : API simulée (L32)', () => {
  test.skip(!STUB, 'Mode live : la même chose est essayée contre la vraie pile plus bas.');

  test('arbre : racines, dépliage, chapitres, tiroir, rattachement au clavier (poignée dnd-kit) puis par la fenêtre', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    await stubTicketMeta(page); // le tiroir, si une ligne est ouverte
    const sim = await stubTree(page);
    await page.goto(VIEW);
    await expectStart(page);
    const tree = page.getByRole('tree', { name: 'Arbre parent/enfant du tracker' });
    await expect(tree).toBeVisible();
    // racines seules, chapitres 1 et 2
    await expect(tree.getByText(K(1), { exact: true })).toBeVisible();
    await expect(tree.getByText(K(2), { exact: true })).toBeVisible();
    await expect(tree.getByText(K(3), { exact: true })).toBeHidden();
    // dépliage au clic : enfants 1.1 et 1.2, pastille « lien suspect » sur K(4)
    await tree.getByRole('button', { name: `Déplier ${K(1)}` }).click();
    await expect(tree.getByText(K(3), { exact: true })).toBeVisible();
    await expect(tree.getByText(K(4), { exact: true })).toBeVisible();
    await expect(tree.getByText('1.1')).toBeVisible();
    await expect(tree.getByText('lien suspect')).toBeVisible();
    // une ligne s'ouvre dans le tiroir (?ticket=)
    await tree.getByRole('button', { name: `Ouvrir ${K(2)} dans le panneau de détail` }).click();
    await expect(page).toHaveURL(new RegExp(`ticket=${K(2)}`));
    await expect(page.getByRole('complementary', { name: `Détail de ${K(2)}` })).toBeVisible();
    await page.goBack();
    await expect(page).not.toHaveURL(/ticket=/);
    // — rattachement au clavier (dnd-kit) : poignée de K(4), Espace, flèche bas, Espace —
    // lignes visibles : K(1), K(3), K(4), K(2) — la cible suivante après K(4) est K(2)
    const handle = tree.getByRole('button', {
      name: `Saisir ${K(4)} pour le rattacher (poignée de glisser-déposer)`,
    });
    await expect(handle).toBeVisible();
    await handle.focus();
    await page.keyboard.press('Space');
    await expect(page.locator('.ath-tracker__tree-row--drag')).toHaveCount(1);
    await page.keyboard.press('ArrowDown');
    // la cible de dépôt survolée est la ligne suivante (K(2))
    await expect(tree.locator('[role="treeitem"]', { hasText: K(2) }).first()).toHaveClass(
      /ath-tracker__tree-row--drop/,
    );
    await page.keyboard.press('Space');
    await expect
      .poll(
        () =>
          sim.writes.filter(
            (w) => w.method === 'POST' && w.url.endsWith(`/artifacts/${K(4)}/links`),
          ).length,
      )
      .toBe(1);
    expect(
      sim.writes.find((w) => w.method === 'POST' && w.url.endsWith(`/artifacts/${K(4)}/links`))
        ?.body,
    ).toEqual({ to: K(2), type: 'refines' });
    // toast de confirmation, puis l'arbre est relu : K(4) a rejoint K(2)
    await expect(page.getByText(`${K(4)} est maintenant rattaché sous ${K(2)}.`)).toBeVisible();
    await expect(tree.getByRole('button', { name: `Déplier ${K(2)}` })).toBeVisible();
    await tree.getByRole('button', { name: `Déplier ${K(2)}` }).click();
    await expect(tree.getByText('2.1')).toBeVisible();
    // — rattachement par la fenêtre « Rattacher à… » (100 % clavier) : K(3) sous K(2), l'ancien parent l1 est supprimé —
    await tree.getByRole('button', { name: `Rattacher ${K(3)} à un autre parent` }).click();
    const dialog = page.getByRole('dialog', { name: `Rattacher ${K(3)}` });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Nouveau parent').fill('Segment');
    await dialog.getByRole('button', { name: new RegExp(K(2)) }).click();
    await dialog.getByRole('button', { name: 'Rattacher', exact: true }).click();
    await expect
      .poll(
        () => sim.writes.filter((w) => w.method === 'DELETE' && w.url.endsWith('/links/l1')).length,
      )
      .toBe(1);
    expect(
      sim.writes.find((w) => w.method === 'POST' && w.url.endsWith(`/artifacts/${K(3)}/links`))
        ?.body,
    ).toEqual({ to: K(2), type: 'refines' });
    await expect(page.getByText(`${K(3)} est maintenant rattaché sous ${K(2)}.`)).toBeVisible();
    expect(csp).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('arbre : un cycle refusé par le serveur (409) est nommé dans la fenêtre, sans suppression de l’ancien parent', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await stubApi(page);
    const sim = await stubTree(page);
    await page.goto(VIEW);
    await expectStart(page);
    const tree = page.getByRole('tree', { name: 'Arbre parent/enfant du tracker' });
    await tree.getByRole('button', { name: `Déplier ${K(1)}` }).click();
    await expect(tree.getByText(K(3), { exact: true })).toBeVisible();
    // rattacher K(1) sous son propre enfant K(3) : cycle
    await tree.getByRole('button', { name: `Rattacher ${K(1)} à un autre parent` }).click();
    const dialog = page.getByRole('dialog', { name: `Rattacher ${K(1)}` });
    await dialog.getByLabel('Nouveau parent').fill(K(3));
    await dialog.getByRole('button', { name: 'Rattacher', exact: true }).click();
    const alert = dialog.getByRole('alert');
    await expect(alert).toContainText('cycle');
    // le POST a été tenté et refusé : aucun DELETE, la fenêtre reste ouverte
    expect(sim.writes.filter((w) => w.method === 'DELETE')).toHaveLength(0);
    expect(sim.writes.filter((w) => w.method === 'POST')).toHaveLength(1);
    expect(csp).toEqual([]);
    // la seule erreur de console attendue est le 409 simulé du lien cyclique (cas testé ci-dessus)
    const attendues = errors.filter((e) => !(e.includes('409') && e.includes('/links')));
    expect(attendues, `erreurs : ${attendues.join(' | ')}`).toEqual([]);
  });
});

test.describe('vue Arbre : API réelle (L32)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('deux bugs d’ARI : l’un rattaché sous l’autre par l’interface, liens relus par l’API, cycle nommé', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    const stamp = Date.now();
    // deux bugs créés par l'API (le tracker BUG d'ARI n'a pas de type : la vue arbre est proposée)
    const mk = async (title: string) => {
      const made = await page.request.post('/v1/projects/ARI/trackers/BUG/artifacts', {
        data: { values: { title, severity: 'mineure' } },
        headers,
      });
      expect(made.ok(), `POST artifacts : ${made.status()} ${await made.text()}`).toBeTruthy();
      return ((await made.json()) as { key: string }).key;
    };
    const parent = await mk(`Parent arbre L32 ${stamp}`);
    const child = await mk(`Enfant arbre L32 ${stamp}`);
    try {
      await page.goto(`${BASE}p/ARI/t/BUG/arbre`);
      await expectStart(page);
      const tree = page.getByRole('tree', { name: 'Arbre parent/enfant du tracker' });
      await expect(tree).toBeVisible();
      // les deux bugs sont des racines
      await expect(tree.getByText(parent, { exact: true })).toBeVisible();
      await expect(tree.getByText(child, { exact: true })).toBeVisible();
      // rattachement de l'enfant sous le parent par la fenêtre « Rattacher à… » (clé entière saisie)
      await tree.getByRole('button', { name: `Rattacher ${child} à un autre parent` }).click();
      const dialog = page.getByRole('dialog', { name: `Rattacher ${child}` });
      await expect(dialog).toBeVisible();
      await dialog.getByLabel('Nouveau parent').fill(parent);
      await dialog.getByRole('button', { name: 'Rattacher', exact: true }).click();
      await expect(
        page.getByText(`${child} est maintenant rattaché sous ${parent}.`),
      ).toBeVisible();
      // relu par l'API : un lien hiérarchique « raffine », sortant de l'enfant vers le parent
      await expect
        .poll(async () => {
          const read = await page.request.get(`/v1/projects/ARI/artifacts/${child}/links`);
          const rows = (await read.json()) as {
            type: string;
            direction: string;
            other: string | null;
            hierarchical: boolean;
          }[];
          return (
            rows.find((r) => r.hierarchical && r.direction === 'outward' && r.other === parent) ??
            null
          );
        })
        .toEqual(expect.objectContaining({ type: 'refines' }));
      // l'arbre relu montre l'enfant sous le parent (dépliage)
      await tree.getByRole('button', { name: `Déplier ${parent}` }).click();
      const row = tree.locator('[role="treeitem"]', { hasText: child });
      await expect(row).toBeVisible();
      await expect(row).toHaveAttribute('aria-level', '2');
      // cycle : rattacher le parent sous son enfant est refusé et nommé
      await tree.getByRole('button', { name: `Rattacher ${parent} à un autre parent` }).click();
      const dialog2 = page.getByRole('dialog', { name: `Rattacher ${parent}` });
      await dialog2.getByLabel('Nouveau parent').fill(child);
      await dialog2.getByRole('button', { name: 'Rattacher', exact: true }).click();
      await expect(dialog2.getByRole('alert')).toContainText('cycle');
      expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
      // la seule erreur de console attendue est le 409 du cycle refusé (cas testé ci-dessus)
      const attendues = errors.filter((e) => !(e.includes('409') && e.includes('/links')));
      expect(attendues, `erreurs : ${attendues.join(' | ')}`).toEqual([]);
    } finally {
      void stamp;
    }
  });
});
