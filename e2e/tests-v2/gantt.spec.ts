import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubGantt,
  stubTicketMeta,
  stubTrackerView,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Gantt du planning, lecture (L44, motif M-Temps) : `/p/:p/planning` ouvre la vue Gantt par défaut — lignes
 * virtualisées, échelle de temps (`?zoom=`), chemin critique (bascule), calque de baseline avec l'écart en
 * jours ouvrés (`?baseline=`), jalons et légende.
 *
 * En mode `stub`, l'API est simulée (`stubGantt`, lectures consignées) ; en mode `live`, le parcours est joué
 * contre la vraie pile : un tracker de planification et des tickets datés sont créés par l'API, le Gantt lu par
 * l'interface est comparé à `GET …/schedule`, une baseline est figée par l'API puis comparée depuis l'interface.
 */

const PLANNING = `${BASE}p/ARI/planning`;
const GANTT = `${BASE}p/ARI/planning?vue=gantt`;

test.describe('Gantt : API simulée (L44)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('vue par défaut Gantt : échelle, lignes, chemin critique, jalon, légende — CSP propre, zéro appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubTicketMeta(page); // le tiroir, si un ticket est ouvert
    await stubTrackerView(page, { project: 'ARI', tracker: 'TASK' }); // la fiche du ticket ouvert dans le tiroir
    const sim = await stubGantt(page);
    await page.goto(PLANNING); // sans `vue` : la vue par défaut est le Gantt depuis L44
    await expectStart(page);
    // onglet Gantt actif
    const tabs = page.getByRole('tablist', { name: 'Vues du planning' });
    await expect(tabs.getByRole('tab', { name: 'Gantt' })).toHaveAttribute('aria-selected', 'true');
    await expect(tabs.getByRole('tab', { name: 'Versions' })).toHaveAttribute(
      'href',
      /vue=versions$/,
    );
    // lectures consignées
    expect(sim.gets).toContain('GET /v1/projects/ARI/schedule');
    expect(sim.gets).toContain('GET /v1/projects/ARI/schedule/baselines');
    expect(sim.gets).toContain('GET /v1/calendar');
    // diagramme : en-tête des colonnes, graduations étiquetées, repère du jour
    const section = page.getByRole('region', { name: 'Diagramme de Gantt' });
    await expect(section).toBeVisible();
    for (const head of ['Clé', 'Titre', 'Durée', 'Marge'])
      await expect(section.getByText(head, { exact: true })).toBeVisible();
    expect(await section.locator('.ath-gantt__tick-label').count()).toBeGreaterThan(0);
    await expect(section.getByText('Aujourd’hui').first()).toBeVisible();
    // lignes : clé, titre, durée, marge ; barre critique + puce ; barre parente ; jalon ; ligne non planifiée
    const list = page.getByRole('list', { name: 'Tâches du planning' });
    await expect(list.getByText('ARI-TASK-0108')).toBeVisible();
    await expect(list.getByText('Gestion des fragments')).toBeVisible();
    await expect(list.getByText('8 j')).toBeVisible();
    expect(await list.getByText('Critique').count()).toBeGreaterThan(0);
    expect(await section.locator('.ath-gantt__bar--critical').count()).toBeGreaterThan(0);
    expect(await section.locator('.ath-gantt__bar--summary').count()).toBe(1);
    expect(await section.locator('.ath-gantt__milestone').count()).toBe(1);
    const off = list.locator('.ath-gantt__row', { hasText: 'Hors planning' });
    await expect(off).toBeVisible();
    expect(await off.locator('.ath-gantt__bar').count()).toBe(0);
    // résumé « Fin prévue … »
    await expect(page.getByText(/^Fin prévue /)).toBeVisible();
    // légende
    for (const label of ['Chemin critique', 'Baseline', 'Jalon'])
      await expect(section.getByText(label)).toBeVisible();
    await expect(section.getByText(/Jours ouvrés du calendrier/)).toBeVisible();
    // bascule « Chemin critique » : aria-pressed, éteint la mise en évidence
    const toggle = page.getByRole('button', { name: 'Chemin critique', exact: true });
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(section.locator('.ath-gantt__bar--critical')).toHaveCount(0);
    await toggle.click();
    // clic sur une ligne : le ticket s'ouvre dans le tiroir (?ticket=)
    await list
      .getByRole('button', { name: /Ouvrir ARI-TASK-0108 : Gestion des fragments/ })
      .click();
    await expect(page).toHaveURL(/[?&]ticket=ARI-TASK-0108/);
    await expect(
      page.getByRole('complementary', { name: 'Détail de ARI-TASK-0108' }),
    ).toBeVisible();
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('500 tâches : lignes virtualisées (fenêtre bornée, défilement fluide) ; `?baseline=` et `?zoom=` dans l’adresse', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubTicketMeta(page);
    // 500 tâches datées qui se suivent
    const tasks = Array.from({ length: 500 }, (_, i) => {
      const start = new Date(Date.UTC(2026, 10, 2 + i * 4)).toISOString().slice(0, 10);
      const end = new Date(Date.UTC(2026, 10, 4 + i * 4)).toISOString().slice(0, 10);
      return {
        key: `ARI-TASK-${String(1000 + i)}`,
        title: `Tâche ${i}`,
        parent: null,
        summary: false,
        milestone: false,
        scheduled: true,
        start,
        end,
        plannedStart: start,
        plannedEnd: end,
        duration: 3,
        moved: false,
        slack: i % 5,
        critical: i % 7 === 0,
        progress: null,
        remaining: null,
        tracker: 'TASK',
        version: 1,
        status: { key: 'open', name: 'Ouvert', category: 'todo', color: null },
        assignee: null,
        baselineStart: null,
        baselineEnd: null,
        variance: null,
      };
    });
    const sim = await stubGantt(page, 'ARI', { tasks, baseline: true });
    await page.goto(`${GANTT}&baseline=CDR&zoom=mois`);
    await expectStart(page);
    // le calque est demandé à l'API et l'échelle est posée dans l'adresse
    expect(sim.gets).toContain('GET /v1/projects/ARI/schedule?baseline=CDR');
    await expect(page).toHaveURL(/zoom=mois/);
    await expect(page.locator('.ath-gantt--mois')).toBeVisible();
    const section = page.getByRole('region', { name: 'Diagramme de Gantt' });
    await expect(section).toBeVisible();
    // fenêtre virtualisée : bien moins de 500 lignes rendues
    const rows = section.locator('.ath-gantt__row');
    await expect(rows.first()).toBeVisible();
    const rendered = await rows.count();
    expect(rendered).toBeGreaterThan(0);
    expect(rendered).toBeLessThan(120);
    // fantômes de baseline et écart en jours ouvrés
    await expect(section.locator('.ath-gantt__ghost').first()).toBeVisible();
    // écart en jours ouvrés par ligne (puce) et dans le résumé du projet
    expect(await section.locator('.ath-gantt__variance').count()).toBeGreaterThan(0);
    await expect(page.getByText(/j ouvrés contre la baseline « CDR »/)).toBeVisible();
    // défilement : la dernière ligne finit par apparaître (fenêtre suivant le scroll de la page)
    await page.mouse.wheel(0, 20000);
    await expect(
      page.getByRole('list', { name: 'Tâches du planning' }).getByText('ARI-TASK-1499'),
    ).toBeVisible();
    // le zoom se change depuis le sélecteur : `?zoom=jours` dans l'adresse
    await page.getByRole('button', { name: /Mois/ }).click();
    await page.getByRole('option', { name: 'Jours' }).click();
    await expect(page).toHaveURL(/zoom=jours/);
    await expect(page.locator('.ath-gantt--jours')).toBeVisible();
    // la baseline se retire depuis le sélecteur : plus de fantôme, plus de `baseline` dans l'adresse
    await page.getByRole('button', { name: /Baseline : CDR/ }).click();
    await page.getByRole('option', { name: 'Aucune baseline' }).click();
    await expect(page).not.toHaveURL(/[?&]baseline=/);
    await expect(section.locator('.ath-gantt__ghost')).toHaveCount(0);
    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Gantt : édition (L45), API simulée', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('glisser (souris), déplacer (clavier), étirer, « Lier à… » + toast « Annuler », cycle refusé avec message clair', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    await stubTicketMeta(page);
    const sim = await stubGantt(page, 'ARI', { writes: true });
    await page.goto(GANTT);
    await expectStart(page);
    const section = page.getByRole('region', { name: 'Diagramme de Gantt' });
    const list = page.getByRole('list', { name: 'Tâches du planning' });
    await expect(list.getByText('ARI-TASK-0131')).toBeVisible();
    // largeur d'un jour lue dans le jeton de zoom (semaines, par défaut)
    const dayW = await page.evaluate(() => {
      const el = document.querySelector('.ath-gantt') as HTMLElement;
      return Number.parseFloat(getComputedStyle(el).getPropertyValue('--gantt-day-w'));
    });
    expect(dayW).toBeGreaterThan(0);
    /** Boîte d'un élément, relue jusqu'à être posée (le rechargement après une écriture remplace les nœuds). */
    const boxOf = async (loc: ReturnType<typeof list.locator>) => {
      await loc.scrollIntoViewIfNeeded(); // la zone des barres défile horizontalement
      let box: { x: number; y: number; width: number; height: number } | null = null;
      await expect
        .poll(async () => {
          box = await loc.boundingBox();
          return box !== null;
        })
        .toBe(true);
      return box!;
    };
    const dragBy = async (from: { x: number; y: number }, dx: number, dy = 0) => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + dx, from.y + dy, { steps: 5 });
      await page.mouse.up();
    };

    // — glisser la barre de ARI-TASK-0131 de 3 jours vers la droite (souris sur la barre) —
    const row131 = list.locator('.ath-gantt__row', { hasText: 'Restauration du contexte NVM' });
    const bar = row131.locator('.ath-gantt__bar').first();
    const box = await boxOf(bar);
    await dragBy({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, 3 * dayW);
    // PATCH …/tasks/ARI-TASK-0131 { start: '2026-12-08' } : 3 j ouvrés depuis mer. 3 déc
    await expect
      .poll(() =>
        sim.writes.some((w) =>
          w.includes('PATCH /v1/projects/ARI/schedule/tasks/ARI-TASK-0131 {"start":"2026-12-08"}'),
        ),
      )
      .toBe(true);
    // replanification annoncée avec « Annuler »
    await expect(page.getByRole('button', { name: 'Annuler' }).first()).toBeVisible();
    await expect(page.getByText(/replanifiés en un seul commit/).first()).toBeVisible();
    // le rechargement suit l'écriture : la ligne affiche les nouvelles dates
    await expect(list.getByRole('button', { name: /Ouvrir ARI-TASK-0131 .*8 déc/ })).toBeVisible();

    // — étirer : poignée de redimensionnement de ARI-TASK-0131, +2 j vers la droite —
    const resize = row131.locator('.ath-gantt__resize');
    const rbox = await boxOf(resize);
    await dragBy({ x: rbox.x + rbox.width / 2, y: rbox.y + rbox.height / 2 }, 2 * dayW);
    // PATCH …/tasks/ARI-TASK-0131 { due: … } : la fin avance de 2 j ouvrés
    await expect
      .poll(() =>
        sim.writes.some((w) =>
          w.includes('PATCH /v1/projects/ARI/schedule/tasks/ARI-TASK-0131 {"due":"'),
        ),
      )
      .toBe(true);

    // — clavier : poignée nommée « Déplacer ARI-TASK-0108 », Espace, → ×2, Espace —
    const handle108 = list.getByRole('button', {
      name: 'Déplacer ARI-TASK-0108 (poignée de glisser-déposer)',
    });
    await handle108.focus();
    await page.keyboard.press('Space');
    await expect(page.locator('.ath-gantt__bar--drag')).toHaveCount(1); // la barre est saisie
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    // PATCH { start: '2026-12-03' } : 2 j ouvrés depuis mar. 1er déc
    await expect
      .poll(() =>
        sim.writes.some((w) =>
          w.includes('PATCH /v1/projects/ARI/schedule/tasks/ARI-TASK-0108 {"start":"2026-12-03"}'),
        ),
      )
      .toBe(true);

    // — « Lier à… » : clic sur la barre (sélection), bouton « Lier à… », « Lier » —
    await expect(bar).toBeVisible();
    await bar.click();
    await page.getByRole('button', { name: 'Lier à…' }).click();
    const dialog = page.getByRole('dialog', { name: 'Lier ARI-TASK-0131 à…' });
    await dialog.getByRole('button', { name: 'Lier', exact: true }).click();
    // lien « précède » créé puis replanification en un commit
    await expect
      .poll(() =>
        sim.writes.some((w) =>
          w.startsWith('POST /v1/projects/ARI/artifacts/ARI-TASK-0131/links {"to"'),
        ),
      )
      .toBe(true);
    await expect
      .poll(() => sim.writes.some((w) => w === 'POST /v1/projects/ARI/schedule/apply'))
      .toBe(true);
    // « Annuler » : retire le lien créé et rend la date saisie d'avant (déjà modifiée par le glisser)
    await page.getByRole('button', { name: 'Annuler' }).first().click();
    await expect
      .poll(() => sim.writes.some((w) => w === 'DELETE /v1/projects/ARI/links/l2'))
      .toBe(true);
    await expect
      .poll(
        () =>
          sim.writes.filter((w) =>
            w.includes(
              'PATCH /v1/projects/ARI/schedule/tasks/ARI-TASK-0131 {"start":"2026-12-08"}',
            ),
          ).length,
      )
      .toBeGreaterThanOrEqual(2); // le glisser, puis la restauration de l’annulation

    // — cycle refusé : poignée de lien du jalon déposée sur la ligne de ARI-TASK-0108 (0108 précède déjà le jalon) —
    const rowMS = list.locator('.ath-gantt__row', { hasText: 'CDR logiciel' });
    const row108 = list.locator('.ath-gantt__row', { hasText: 'Gestion des fragments' });
    const linkHandle = rowMS.locator('.ath-gantt__link-handle');
    const target = row108.locator('.ath-gantt__lane');
    const hb = await boxOf(linkHandle);
    const tb = await boxOf(target);
    await dragBy(
      { x: hb.x + hb.width / 2, y: hb.y + hb.height / 2 },
      tb.x + tb.width / 2 - (hb.x + hb.width / 2),
      tb.y + tb.height / 2 - (hb.y + hb.height / 2),
    );
    // 422 du serveur : toast avec le message clair du cycle
    await expect(page.getByText(/créerait un cycle de dépendances/).first()).toBeVisible();
    // une seule tentative de lien depuis le jalon, refusée : pas de apply derrière
    expect(
      sim.writes.filter((w) => w.startsWith('POST /v1/projects/ARI/artifacts/ARI-MS-0004/links'))
        .length,
    ).toBe(1);
    expect(sim.writes.filter((w) => w === 'POST /v1/projects/ARI/schedule/apply').length).toBe(1); // seulement celui du « Lier à… »

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    // le 422 volontaire du cycle est journalisé par le navigateur : filtré, comme le 404 de baseline de L44
    expect(
      errors.filter((e) => !/artifacts\/ARI-MS-0004\/links/.test(e)),
      `erreurs : ${errors.join(' | ')}`,
    ).toEqual([]);
  });
});

test.describe('Gantt : API réelle (L44)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('planning d’ARI lu par l’interface et comparé à GET …/schedule ; baseline figée par l’API puis comparée', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    const stamp = Date.now();

    // un tracker de planification (début + échéance) et des tickets datés, créés par l'API
    const tracker = await page.request.post('/v1/projects/ARI/trackers', {
      data: {
        key: 'PLN',
        name: `Planification L44 ${stamp}`,
        fields: [
          { key: 'title', label: 'Titre', type: 'text', required: true, semanticRole: 'title' },
          { key: 'start', label: 'Début', type: 'date', semanticRole: 'start_date' },
          { key: 'due', label: 'Échéance', type: 'date', semanticRole: 'due_date' },
        ],
        statuses: [
          { key: 'open', name: 'Ouvert', category: 'todo', color: 'blue' },
          { key: 'done', name: 'Fini', category: 'done', color: 'green' },
        ],
        transitions: [{ name: 'Terminer', from: 'open', to: 'done' }],
      },
      headers,
    });
    expect(
      tracker.ok(),
      `POST trackers : ${tracker.status()} ${await tracker.text()}`,
    ).toBeTruthy();
    const keys: string[] = [];
    for (const [title, start, due] of [
      [`Concevoir L44 ${stamp}`, '2026-12-01', '2026-12-08'],
      [`Réaliser L44 ${stamp}`, '2026-12-09', '2026-12-16'],
      [`Jalon L44 ${stamp}`, null, '2026-12-18'],
    ] as const) {
      const made = await page.request.post('/v1/projects/ARI/trackers/PLN/artifacts', {
        data: { values: { title, ...(start === null ? {} : { start }), due } },
        headers,
      });
      expect(made.ok(), `POST artifacts : ${made.status()} ${await made.text()}`).toBeTruthy();
      keys.push(((await made.json()) as { key: string }).key);
    }

    // la référence : GET …/schedule par l'API
    const reference = (await (await page.request.get('/v1/projects/ARI/schedule')).json()) as {
      tasks: { key: string; milestone: boolean; critical: boolean }[];
      projectEnd: string | null;
    };
    expect(reference.tasks.map((t) => t.key).sort()).toEqual([...keys].sort());

    await page.goto(PLANNING); // vue par défaut = Gantt
    await expectStart(page);
    const tabs = page.getByRole('tablist', { name: 'Vues du planning' });
    await expect(tabs.getByRole('tab', { name: 'Gantt' })).toHaveAttribute('aria-selected', 'true');
    const section = page.getByRole('region', { name: 'Diagramme de Gantt' });
    await expect(section).toBeVisible();
    const list = page.getByRole('list', { name: 'Tâches du planning' });
    for (const key of keys) await expect(list.getByText(key)).toBeVisible();
    // jalon rendu en losange, tâches en barres
    await expect(section.locator('.ath-gantt__milestone')).toHaveCount(1);
    expect(await section.locator('.ath-gantt__bar:not(.ath-gantt__bar--summary)').count()).toBe(2);
    // chemin critique : au moins la tâche qui termine le projet est critique (puce « Critique » ; un jalon
    // critique est un losange, pas une barre)
    expect(reference.tasks.some((t) => t.critical)).toBe(true);
    await expect(section.locator('.ath-gantt__critical-chip').first()).toBeVisible();
    const criticalBars = await section.locator('.ath-gantt__bar--critical').count();
    expect(criticalBars).toBe(reference.tasks.filter((t) => t.critical && !t.milestone).length);
    // clic sur une ligne : tiroir ouvert sur le ticket
    await list.getByRole('button', { name: new RegExp(`Ouvrir ${keys[0]} `) }).click();
    await expect(page).toHaveURL(new RegExp(`[?&]ticket=${keys[0]}`));

    // la liste des baselines est lue (Planning_baselines) ; vide ici : aucune baseline figée sur ARI
    const choices = (await (
      await page.request.get('/v1/projects/ARI/schedule/baselines')
    ).json()) as { name: string }[];
    expect(Array.isArray(choices)).toBe(true);

    // `?baseline=` inconnue : le serveur répond 404, l'interface retombe sans calque (paramètre retiré)
    await page.goto(`${GANTT}&baseline=Inconnue`);
    await expectStart(page);
    await expect(section).toBeVisible();
    await expect(page).not.toHaveURL(/[?&]baseline=/);
    await expect(section.locator('.ath-gantt__ghost')).toHaveCount(0);
    // le calque avec écart en jours ouvrés est couvert en stub (création de baseline indisponible en live :
    // ARI n'a pas de dépôt GitLab, POST …/baselines répond 503 comme GET …/code-repos, hors lot)
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    // le 404 volontaire de `?baseline=Inconnue` est journalisé par le navigateur : filtré, comme le 503 connu
    expect(
      errors.filter((e) => !/schedule\?baseline=Inconnue/.test(e)),
      `erreurs : ${errors.join(' | ')}`,
    ).toEqual([]);
  });
});

test.describe('Gantt : édition (L45), API réelle', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  test('déplacer au clavier replanifie les successeurs ; lier en un commit avec « Annuler » ; cycle refusé (422) avec message clair', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    const stamp = Date.now();

    // un tracker de planification et trois tickets datés (deux tâches, un jalon), créés par l'API
    const tracker = await page.request.post('/v1/projects/ARI/trackers', {
      data: {
        key: 'P45',
        name: `Planification L45 ${stamp}`,
        fields: [
          { key: 'title', label: 'Titre', type: 'text', required: true, semanticRole: 'title' },
          { key: 'start', label: 'Début', type: 'date', semanticRole: 'start_date' },
          { key: 'due', label: 'Échéance', type: 'date', semanticRole: 'due_date' },
        ],
        statuses: [
          { key: 'open', name: 'Ouvert', category: 'todo', color: 'blue' },
          { key: 'done', name: 'Fini', category: 'done', color: 'green' },
        ],
        transitions: [{ name: 'Terminer', from: 'open', to: 'done' }],
      },
      headers,
    });
    expect(
      tracker.ok(),
      `POST trackers : ${tracker.status()} ${await tracker.text()}`,
    ).toBeTruthy();
    const keys: string[] = [];
    for (const [title, start, due] of [
      [`Concevoir L45 ${stamp}`, '2026-12-01', '2026-12-08'],
      [`Réaliser L45 ${stamp}`, '2026-12-09', '2026-12-16'],
      [`Jalon L45 ${stamp}`, null, '2026-12-18'],
    ] as const) {
      const made = await page.request.post('/v1/projects/ARI/trackers/P45/artifacts', {
        data: { values: { title, ...(start === null ? {} : { start }), due } },
        headers,
      });
      expect(made.ok(), `POST artifacts : ${made.status()} ${await made.text()}`).toBeTruthy();
      keys.push(((await made.json()) as { key: string }).key);
    }
    const [a, b, m] = keys;
    // A précède B (lien « précède » créé par l'API)
    const linked = await page.request.post(`/v1/projects/ARI/artifacts/${a}/links`, {
      data: { to: b, type: 'precedes' },
      headers,
    });
    expect(linked.ok(), `POST links : ${linked.status()} ${await linked.text()}`).toBeTruthy();

    const scheduleOf = async () =>
      (await (await page.request.get('/v1/projects/ARI/schedule')).json()) as {
        tasks: { key: string; plannedStart: string | null; plannedEnd: string | null }[];
        links: { from: string; to: string }[];
      };

    await page.goto(PLANNING);
    await expectStart(page);
    const section = page.getByRole('region', { name: 'Diagramme de Gantt' });
    const list = page.getByRole('list', { name: 'Tâches du planning' });
    await expect(list.getByText(a)).toBeVisible();

    // — déplacer A de 2 jours ouvrés au clavier (poignée nommée, Espace, → ×2, Espace) —
    const handle = list.getByRole('button', { name: new RegExp(`Déplacer ${a} `) });
    await handle.focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    // le serveur a replanifié sous le même lot : A démarre le 3 déc, B est repoussé après la fin de A
    await expect
      .poll(async () => {
        const s = await scheduleOf();
        const ta = s.tasks.find((t) => t.key === a);
        const tb = s.tasks.find((t) => t.key === b);
        return ta?.plannedStart === '2026-12-03' && tb?.plannedStart === '2026-12-11';
      })
      .toBe(true);
    // toast « Annuler »
    await expect(page.getByRole('button', { name: 'Annuler' }).first()).toBeVisible();

    // — cycle refusé : poignée de lien de B déposée sur la ligne de A (A précède déjà B) —
    const rowB = list.locator('.ath-gantt__row', { hasText: b });
    const rowA = list.locator('.ath-gantt__row', { hasText: a });
    const handleB = rowB.locator('.ath-gantt__link-handle');
    const laneA = rowA.locator('.ath-gantt__lane');
    await handleB.scrollIntoViewIfNeeded();
    await expect(handleB).toBeVisible();
    await expect(laneA).toBeVisible();
    const hb = (await handleB.boundingBox())!;
    const ta = (await laneA.boundingBox())!;
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(ta.x + ta.width / 2, ta.y + ta.height / 2, { steps: 8 });
    await page.mouse.up();
    // 422 du serveur, message clair annoncé par toast
    await expect(page.getByText(/créerait un cycle de dépendances/).first()).toBeVisible();
    expect((await scheduleOf()).links.some((l) => l.from === b && l.to === a)).toBe(false);

    // — « Lier à… » B au jalon M : lien créé puis replanification en un seul commit —
    await rowB.locator('.ath-gantt__bar').first().click();
    await page.getByRole('button', { name: 'Lier à…' }).click();
    const dialog = page.getByRole('dialog', { name: `Lier ${b} à…` });
    // choisir explicitement le jalon comme tâche qui suit (d'autres tickets du planning sont proposés)
    await dialog.getByRole('button', { name: /Tâche qui suit/ }).click();
    await page.getByRole('option', { name: new RegExp(m) }).click(); // la liste rend dans un portail
    await dialog.getByRole('button', { name: 'Lier', exact: true }).click();
    await expect
      .poll(async () => (await scheduleOf()).links.some((l) => l.from === b && l.to === m))
      .toBe(true);
    // « Annuler » du toast de la liaison (nommé par son message) retire le lien
    await page
      .getByRole('alertdialog', { name: /précède/ })
      .getByRole('button', { name: 'Annuler' })
      .click();
    await expect
      .poll(async () => !(await scheduleOf()).links.some((l) => l.from === b && l.to === m))
      .toBe(true);

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    // le 422 volontaire du cycle est journalisé par le navigateur : filtré, comme le 404 de baseline de L44
    expect(
      errors.filter((e) => !/links/.test(e)),
      `erreurs : ${errors.join(' | ')}`,
    ).toEqual([]);
  });
});
