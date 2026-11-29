import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { BASE, STUB, expectStart, stubApi, watchCsp, watchErrors } from './support';

/**
 * Barre haute de la v2 (L18), sous les en-têtes de production, API simulée : le champ qui ouvre la palette, Ctrl K, la cloche et ses
 * non lues, le chronomètre et son enregistrement, le menu du profil. Les lectures sur les comptes réels sont dans `roles.spec.ts`.
 */
test.skip(!STUB, 'Mode stub seulement : l’API est simulée dans le navigateur.');

const NOTES = {
  unread: 2,
  items: [
    {
      id: 'n1',
      event: 'comment',
      project: 'ARI',
      key: 'ARI-1',
      actor: 'bob',
      actorName: 'Bob',
      read: false,
      createdAt: new Date(Date.now() - 12 * 60_000).toISOString(),
    },
    {
      id: 'n2',
      event: 'mention',
      project: 'ARI',
      key: 'ARI-2',
      actor: 'cy',
      actorName: 'Cy',
      read: false,
      createdAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
    },
  ],
};

/** Notifications simulées ; les écritures sont consignées. */
async function stubNotes(page: Page): Promise<unknown[]> {
  const writes: unknown[] = [];
  await page.route(/\/v1\/me\/notifications(\?.*)?$/, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(NOTES) }),
  );
  await page.route('**/v1/me/notifications/read', (route) => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"updated":2}' });
  });
  return writes;
}

test.describe('barre haute', () => {
  test('est complète, sans violation de CSP, erreur de console ni appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubNotes(page);
    await page.goto(`${BASE}p/ARI/trackers`);
    await expectStart(page);
    const bar = page.locator('header.ath-shell__bar');
    await expect(bar.getByRole('navigation', { name: 'Fil d’Ariane' })).toContainText('ARI');
    await expect(bar.getByRole('button', { name: /Rechercher ou agir/ })).toBeVisible();
    await expect(bar.getByRole('button', { name: /Créer/ })).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Notifications, 2 non lues' })).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Menu du profil de Admin Dev' })).toBeVisible();
    // le chronomètre n'existe que s'il a été démarré
    await expect(bar.getByRole('button', { name: /Chronomètre/ })).toHaveCount(0);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
  });

  test('le champ et Ctrl K ouvrent la palette ; Échap la ferme et rend le focus', async ({
    page,
  }) => {
    await stubApi(page);
    await page.goto(BASE);
    const field = page.getByRole('button', { name: /Rechercher ou agir/ });
    await field.click();
    await expect(page.getByRole('dialog', { name: 'Palette de commandes' })).toBeVisible();
    await expect(page.getByRole('combobox')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(field).toBeFocused();
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog', { name: 'Palette de commandes' })).toBeVisible();
  });

  test('la cloche montre les non lues, « Tout marquer comme lu » écrit sur l’API', async ({
    page,
  }) => {
    await stubApi(page);
    const writes = await stubNotes(page);
    await page.goto(BASE);
    await page.getByRole('button', { name: 'Notifications, 2 non lues' }).click();
    const panel = page.getByRole('dialog', { name: 'Notifications' });
    await expect(panel.getByText('Bob a commenté ARI-1')).toBeVisible();
    await panel.getByRole('button', { name: 'Tout marquer comme lu' }).click();
    await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible();
    expect(writes).toEqual([{ all: true, read: true }]);
  });

  test('Créer ouvre la fenêtre de création contextuelle (L30) ; le menu du profil offre la déconnexion', async ({
    page,
  }) => {
    await stubApi(page);
    await page.goto(BASE);
    await page.getByRole('button', { name: /Créer/ }).click();
    await expect(page.getByRole('dialog', { name: 'Créer un ticket' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Menu du profil de Admin Dev' }).click();
    await expect(page.getByRole('menuitem', { name: 'Se déconnecter' })).toBeVisible();
  });

  test('un chronomètre démarré est montré, se met en pause, et « Terminer » enregistre le temps puis le retire', async ({
    page,
  }) => {
    await stubApi(page);
    const posts: unknown[] = [];
    await page.route(/\/v1\/projects\/ARI\/artifacts\/ARI-1\/worklog$/, (route) => {
      posts.push(route.request().postDataJSON());
      return route.fulfill({ status: 201, contentType: 'application/json', body: '{"id":"w1"}' });
    });
    await page.addInitScript(() => {
      const now = new Date();
      const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      if (!localStorage.getItem('athena.v2.timer.admin.dev'))
        localStorage.setItem(
          'athena.v2.timer.admin.dev',
          JSON.stringify({
            project: 'ARI',
            ticket: 'ARI-1',
            day,
            elapsedMs: 0,
            startedAt: Date.now() - 95 * 60_000,
          }),
        );
    });
    await page.goto(BASE);
    const pill = page.getByRole('button', {
      name: 'Chronomètre en cours sur ARI-1, mettre en pause',
    });
    await expect(pill).toBeVisible();
    await pill.click();
    await expect(
      page.getByRole('button', { name: 'Chronomètre en pause sur ARI-1, reprendre' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Terminer le chronomètre' }).click();
    const dialog = page.getByRole('dialog', { name: 'Enregistrer le temps passé' });
    await expect(dialog.getByRole('textbox', { name: 'Durée' })).toHaveValue(/^1 h 3[5-6]$/);
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByText(/enregistré sur ARI-1/)).toBeVisible();
    expect(posts).toHaveLength(1);
    expect((posts[0] as { minutes: number }).minutes).toBeGreaterThanOrEqual(95);
    await expect(page.getByRole('button', { name: /Chronomètre/ })).toHaveCount(0);
  });

  test('sous 820 px, la barre tient dans la fenêtre : « + » garde son nom, « Chercher » est dans la barre basse, aucun défilement horizontal', async ({
    page,
  }) => {
    await stubApi(page);
    await stubNotes(page);
    // avec un chronomètre en cours : c'est le cas où la barre manque le plus de place
    await page.addInitScript(() => {
      localStorage.setItem(
        'athena.v2.timer.admin.dev',
        JSON.stringify({
          project: 'ARI',
          ticket: 'ARI-1',
          day: '2026-11-24',
          elapsedMs: 0,
          startedAt: Date.now() - 60_000,
        }),
      );
    });
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(`${BASE}p/ARI/trackers`);
    // sous 1024 px le rail est en superposition : `expectStart` (qui attend le rail) ne s'applique pas
    await expect(page.locator('main#content').getByRole('heading', { level: 1 })).toBeVisible();
    // la loupe de la barre haute fait doublon avec « Chercher » de la barre basse : elle n'existe plus
    await expect(page.getByRole('button', { name: /Rechercher ou agir/ })).toBeHidden();
    await expect(
      page
        .getByRole('navigation', { name: 'Navigation mobile' })
        .getByRole('button', { name: 'Chercher' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Créer/ })).toBeVisible();
    // la page courante se lit toujours : le fil d'Ariane a sa rangée sous les contrôles
    const crumbs = page.getByRole('navigation', { name: 'Fil d’Ariane' });
    await expect(crumbs).toBeVisible();
    await expect(crumbs).toContainText('Trackers');
    await expect(page.getByRole('button', { name: /Chronomètre en cours/ })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const bar = await page
      .locator('header.ath-shell__bar')
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(bar).toBeLessThanOrEqual(0);
  });
});

/**
 * Le fil d'Ariane doit rester entier et ne jamais passer sous le champ (revue L18). Dans le paquet de production aucun écran n'est
 * livré : le fil n'a ni racine ni sélecteur. On le mesure donc dans la galerie de la coque (`/v2/_coque`, développement), où tout est
 * livré, servie par un serveur Vite lancé pour ces tests, avec un chronomètre en cours et des noms longs (tracker « Exigences
 * logicielles »).
 */
test.describe('fil d’Ariane mesuré dans Chromium', () => {
  let server: { close: () => Promise<void> } | undefined;
  let galerie = '';

  test.beforeAll(async () => {
    const app = resolve('../apps/web-v2');
    // Vite en ESM : on charge son entrée `dist/node/index.js`, pas l'entrée CommonJS (dépréciée) que `resolve('vite')` donnerait.
    const root = dirname(createRequire(join(app, 'package.json')).resolve('vite/package.json'));
    const vite = (await import(pathToFileURL(join(root, 'dist', 'node', 'index.js')).href)) as {
      createServer: (o: unknown) => Promise<{
        listen: () => Promise<unknown>;
        close: () => Promise<void>;
        resolvedUrls: { local: string[] };
        config: { base: string };
      }>;
    };
    const { createServer } = vite;
    const created = await createServer({
      root: app,
      server: { port: 0, host: '127.0.0.1' },
      logLevel: 'error',
    });
    await created.listen();
    server = created;
    galerie = `${new URL(created.resolvedUrls.local[0]!).origin}${created.config.base.replace(/\/$/, '')}/_coque`;
  });
  test.afterAll(async () => {
    await server?.close();
  });

  /** Mesures de la barre : segments coupés, invite du champ, recouvrement du fil et du champ, page courante visible, rectangles. */
  const probe = (page: Page) =>
    page.evaluate(() => {
      const crumbs = document.querySelector('.ath-topbar__crumbs')!;
      const texts = [...crumbs.querySelectorAll<HTMLElement>('.ath-breadcrumbs__text')];
      const search = document.querySelector<HTMLElement>('.ath-search')!;
      const label = document.querySelector<HTMLElement>('.ath-search__label')!;
      const list = crumbs.querySelector('ol')!.getBoundingClientRect();
      const current = crumbs.querySelector<HTMLElement>('[aria-current="page"]')!;
      const box = current.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      const root = getComputedStyle(document.documentElement);
      const ring =
        parseFloat(root.getPropertyValue('--ath-focus-width')) +
        parseFloat(root.getPropertyValue('--ath-focus-offset'));
      const rects = [...crumbs.querySelectorAll<HTMLElement>('.ath-breadcrumbs__item')].map(
        (li) => {
          const r = li.getBoundingClientRect();
          const text = li.querySelector<HTMLElement>('.ath-breadcrumbs__text');
          return {
            text: li.textContent?.trim() ?? '',
            left: r.left,
            right: r.right,
            width: r.width,
            textWidth: text?.getBoundingClientRect().width ?? 0,
          };
        },
      );
      // l'anneau de focus d'un chevron de sélection est tracé hors du bouton : il ne doit pas toucher la page courante
      const rings = [
        ...crumbs.querySelectorAll<HTMLElement>('button.ath-breadcrumbs__trigger[aria-label]'),
      ].map((b) => b.getBoundingClientRect().right + ring);
      return {
        items: rects.map((r) => r.text),
        rects,
        // le texte est coupé quand sa largeur réelle (plage du texte, sans arrondi) dépasse celle de sa boîte : `scrollWidth` arrondit
        cut: texts
          .filter((t) => {
            const range = document.createRange();
            range.selectNodeContents(t);
            return range.getBoundingClientRect().width > t.getBoundingClientRect().width + 0.01;
          })
          .map((t) => t.textContent),
        // l'invite est coupée quand la largeur réelle de son texte (plage, sans arrondi) dépasse celle de sa boîte
        searchCut: (() => {
          const range = document.createRange();
          range.selectNodeContents(label);
          return range.getBoundingClientRect().width > label.getBoundingClientRect().width + 0.01;
        })(),
        // de la place que le champ peut encore céder : tant qu'elle existe, le fil ne doit rien perdre
        searchSlack:
          search.getBoundingClientRect().width -
          (parseFloat(getComputedStyle(search).minWidth) || 0),
        gap: Math.round(search.getBoundingClientRect().left - list.right),
        currentVisible: !!hit && current.contains(hit),
        currentText: current.textContent?.trim(),
        currentLeft: box.left,
        ringsRight: rings,
      };
    });

  /** Attend que la mise en page soit stable : deux mesures successives identiques (la mesure du fil se rejoue après le rendu). */
  const settled = async (page: Page) => {
    let last = '';
    await expect
      .poll(
        async () => {
          const now = JSON.stringify(await probe(page));
          const same = now === last;
          last = now;
          return same;
        },
        { timeout: 5000, intervals: [100] },
      )
      .toBe(true);
  };

  const open = async (page: Page, width: number, ecran: string, chrono = true) => {
    await page.route('**/auth/session', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '{"authenticated":false}',
      }),
    );
    await page.setViewportSize({ width, height: 900 });
    await page.goto(
      `${galerie}?${chrono ? 'chrono=1&' : ''}cloche=0&ecran=${encodeURIComponent(ecran)}`,
    );
    await page.locator('.ath-topbar__crumbs .ath-breadcrumbs__item').first().waitFor();
    await settled(page);
  };

  test('à 1440 px, tous les segments et l’invite du champ sont entiers', async ({ page }) => {
    await open(page, 1440, '/p/SAT1/t/SRS/tableau');
    const m = await probe(page);
    expect(m.items[0]).toBe('Projets');
    expect(m.cut, `segments coupés : ${m.cut.join(' | ')}`).toEqual([]);
    expect(m.searchCut).toBe(false);
    expect(m.currentText).toBe('Tableau');
  });

  for (const width of [1440, 1280, 1100]) {
    test(`à ${width} px, le fil reste à gauche du champ et la page courante est visible`, async ({
      page,
    }) => {
      await open(page, width, '/p/SAT1/t/SRS/tableau');
      const m = await probe(page);
      expect(m.gap, `bord droit du fil et champ : ${m.gap} px`).toBeGreaterThanOrEqual(0);
      expect(m.currentVisible).toBe(true);
      expect(m.currentText).toBe('Tableau');
      expect(m.searchCut).toBe(false);
    });
  }

  test('sous 1440 px la racine s’efface avant tout raccourcissement du fil', async ({ page }) => {
    await open(page, 1280, '/p/SAT1/t/SRS/tableau');
    const m = await probe(page);
    expect(m.items[0]).not.toBe('Projets');
    expect(m.items[0]).toContain('SAT1');
  });

  test('après une navigation côté client puis une réduction de la fenêtre, la racine s’efface et rien ne passe sous le champ', async ({
    page,
  }) => {
    await open(page, 1440, '/p/SAT1/t/SRS/tableau');
    expect((await probe(page)).items[0]).toBe('Projets');
    // navigation interne : le routeur change d'adresse (la galerie lit `ecran` dans la requête) sans recharger la page
    await page.evaluate(
      (to) => {
        history.pushState({}, '', to);
        dispatchEvent(new PopStateEvent('popstate'));
      },
      `${galerie}?chrono=1&cloche=0&ecran=${encodeURIComponent('/p/SAT1/t/SRS/board')}`,
    );
    await expect(page.locator('.ath-topbar__crumbs [aria-current="page"]')).toHaveText('Board');
    expect((await probe(page)).items[0]).toBe('Projets');
    await page.setViewportSize({ width: 1100, height: 900 });
    await settled(page);
    const m = await probe(page);
    expect(m.items[0]).not.toBe('Projets');
    expect(m.gap).toBeGreaterThanOrEqual(0);
    expect(m.currentVisible).toBe(true);
  });

  for (const width of [1440, 1280, 1200, 1150, 1100]) {
    test(`à ${width} px sur une vue board : aucun segment à 0 px, aucun recouvrement, aucun anneau sur la page courante`, async ({
      page,
    }) => {
      await open(page, width, '/p/SAT1/t/SRS/board');
      const m = await probe(page);
      expect(m.currentText).toBe('Board');
      expect(m.currentVisible).toBe(true);
      expect(m.gap).toBeGreaterThanOrEqual(0);
      // chaque segment parent affiché garde une largeur (texte compris) : plus de segment tombé à 0 px
      for (const r of m.rects.slice(0, -1)) {
        expect(r.width, `segment « ${r.text} »`).toBeGreaterThan(0);
        expect(r.textWidth, `texte de « ${r.text} »`).toBeGreaterThan(0);
      }
      // deux segments voisins ne se recouvrent pas
      for (let i = 1; i < m.rects.length; i++)
        expect(
          m.rects[i - 1]!.right,
          `« ${m.rects[i - 1]!.text} » et « ${m.rects[i]!.text} »`,
        ).toBeLessThanOrEqual(m.rects[i]!.left + 0.5);
      // l'anneau de focus d'un chevron s'arrête avant la page courante
      for (const edge of m.ringsRight) expect(edge).toBeLessThanOrEqual(m.currentLeft + 0.5);
    });
  }

  // Revue 5e correction L18 : entre 1264 et 1300 px avec chronomètre le fil et le champ rétrécissaient ensemble, « Exigences logicielles »
  // perdait 0,1 à 0,5 px et se coupait alors que le champ avait encore de la marge. Le champ cède d'abord : tant qu'il peut céder, le fil
  // ne perd rien. Balayage au pas de 2 px, sur `board` et `tableau`.
  for (const vue of ['board', 'tableau']) {
    test(`avec chronomètre, ${vue} de 1250 à 1320 px : tant que le champ a de la marge, aucun segment ni l'invite ne sont coupés`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await open(page, 1250, `/p/SAT1/t/SRS/${vue}`);
      for (let width = 1250; width <= 1320; width += 2) {
        await page.setViewportSize({ width, height: 900 });
        await settled(page);
        const m = await probe(page);
        if (m.searchSlack > 0.5) {
          expect(
            m.cut,
            `à ${width} px : segments coupés ${m.cut.join(' | ')} (le champ pouvait encore céder ${m.searchSlack} px)`,
          ).toEqual([]);
          expect(m.searchCut, `à ${width} px : invite coupée`).toBe(false);
        }
        expect(m.gap, `à ${width} px : fil sous le champ`).toBeGreaterThanOrEqual(0);
      }
    });
  }

  // Sans chronomètre le champ cède moins de place : entre 1100 et 1130 px la racine se coupait au lieu de s'effacer.
  for (const vue of ['board', 'tableau']) {
    for (const width of [1100, 1105, 1110, 1120, 1125, 1130]) {
      test(`sans chronomètre, ${vue} à ${width} px : la racine est effacée ou entière, jamais coupée`, async ({
        page,
      }) => {
        await open(page, width, `/p/SAT1/t/SRS/${vue}`, false);
        const m = await probe(page);
        if (m.items[0] === 'Projets')
          expect(m.cut, `segments coupés : ${m.cut.join(' | ')}`).not.toContain('Projets');
        else expect(m.items).not.toContain('Projets');
        expect(m.gap).toBeGreaterThanOrEqual(0);
        expect(m.currentVisible).toBe(true);
        for (let i = 1; i < m.rects.length; i++)
          expect(
            m.rects[i - 1]!.right,
            `« ${m.rects[i - 1]!.text} » et « ${m.rects[i]!.text} »`,
          ).toBeLessThanOrEqual(m.rects[i]!.left + 0.5);
      });
    }
  }
});
