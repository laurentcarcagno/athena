import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  BASE,
  ORIGIN,
  STUB,
  expectStart,
  login,
  stubApi,
  stubCharge,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Rapport Charge (L52, motif M-Analyse, sans module) : `/p/:p/rapports/charge` — allocations du projet
 * (`GET …/allocations`, en ETP), planifié contre consommé sur six mois (`GET …/planned-vs-consumed`, barres
 * groupées SVG maison, tableau par personne) et finances du projet selon les rôles (`GET /v1/finance/projects/:p`,
 * module `ppm.finance` : 404 dit « module inactif », 403 « réservé » ; coût du temps passé pour la finance seule).
 *
 * En mode `stub`, l'API est simulée (`stubCharge`, lectures consignées) ; en mode `live`, la page est lue contre
 * la vraie pile (amorçage API : allocation, temps passé, catégorie + budget + réel, module `ppm.finance` allumé)
 * et comparée aux réponses de l'API.
 */

const CHARGE = `${BASE}p/ARI/rapports/charge`;

test.describe('Rapports — Charge : API simulée (L52)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('allocations, planifié/consommé et finances (rôle admin) rendus depuis les lectures consignées — CSP propre, zéro appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubCharge(page);
    await page.goto(CHARGE);
    await expectStart(page);

    // navigation des huit rapports, Charge courant
    const nav = page.getByRole('navigation', { name: 'Rapports du projet' });
    await expect(nav.getByRole('link', { name: 'Charge' })).toHaveAttribute('aria-current', 'page');

    // les lectures du rapport, consignées (la fenêtre du planifié/consommé est posée dans la requête)
    await expect.poll(() => sim.gets).toContain('GET /v1/projects/ARI/allocations');
    await expect
      .poll(() =>
        sim.gets.some((g) =>
          /^GET \/v1\/projects\/ARI\/planned-vs-consumed\?from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}&granularity=month$/.test(
            g,
          ),
        ),
      )
      .toBe(true);
    await expect.poll(() => sim.gets).toContain('GET /v1/finance/projects/ARI');
    await expect.poll(() => sim.gets).toContain('GET /v1/finance/projects/ARI/time-cost');

    // allocations : deux lignes (personne, équipe·rôle), total ETP
    const allocations = page.getByRole('table', { name: 'Allocations du projet · ARI' });
    await expect(allocations).toBeVisible();
    await expect(page.getByText('2 allocations · 2,5 ETP au total')).toBeVisible();
    // la personne est nommée par les membres du projet, jamais par son identifiant de compte (L86)
    await expect(
      allocations.getByRole('cell', { name: 'Ada Lovelace', exact: true }),
    ).toBeVisible();
    await expect(allocations.getByRole('cell', { name: 'ada.dev', exact: true })).toHaveCount(0);
    await expect(
      allocations.getByRole('cell', { name: 'Équipe plateforme · Développeur' }),
    ).toBeVisible();
    await expect(allocations.getByRole('cell', { name: '0,5 ETP' })).toBeVisible();
    await expect(allocations.getByRole('cell', { name: '2 ETP' })).toBeVisible();

    // planifié/consommé : graphique SVG décrit, six barres titrées, légende nommée, tableau par personne
    const chart = page.getByRole('img', { name: /Planifié contre consommé sur six mois/ });
    await expect(chart).toBeVisible();
    await expect(page.locator('.ath-reports__svg title')).toHaveCount(6);
    const legend = page.locator('.ath-reports__legend');
    await expect(legend).toContainText('Planifié');
    await expect(legend).toContainText('Consommé');
    const byPerson = page.getByRole('table', { name: 'Temps consommé par personne · ARI' });
    await expect(byPerson).toBeVisible();
    await expect(byPerson.getByRole('cell', { name: 'Ada' })).toBeVisible();
    await expect(byPerson.getByRole('cell', { name: '272:00' })).toBeVisible();

    // finances : alerte de dépassement nommée, tableau par catégorie avec totaux, coût du temps passé
    const finances = page.getByRole('table', { name: 'Finances du projet · ARI' });
    await expect(finances).toBeVisible();
    await expect(page.getByText('Réel au-delà du budget')).toBeVisible();
    await expect(finances.getByRole('cell', { name: 'dev', exact: true })).toBeVisible();
    await expect(finances.getByRole('cell', { name: 'licences', exact: true })).toBeVisible();
    await expect(finances.getByRole('row', { name: /Total/ })).toContainText('110');
    await expect(page.getByText(/Coût du temps passé :/)).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('un rôle sans les finances (team-member) ne voit pas la section et n’appelle pas /v1/finance', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    // la session simulée devient un simple membre d’équipe (la dernière route posée gagne)
    await page.route('**/auth/session', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          authenticated: true,
          csrf: 'csrf-simule',
          user: {
            id: 'u9',
            username: 'user.dev',
            name: 'User Dev',
            email: null,
            roles: ['athena-team-member'],
            groups: [],
          },
        }),
      }),
    );
    await stubCharge(page);
    await page.goto(CHARGE);
    await expectStart(page);
    await expect(
      page.getByRole('heading', { level: 2, name: 'Allocations du projet' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Planifié contre consommé' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Finances du projet' })).toHaveCount(
      0,
    );
    expect(unexpected.some((u) => u.includes('/v1/finance/'))).toBe(false);
  });

  test('module ppm.finance inactif : la section finances dit « module inactif », sans erreur', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    // interrupteur éteint (la dernière route posée gagne)
    await page.route('**/v1/features', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ 'ppm.finance': false }),
      }),
    );
    await stubCharge(page);
    await page.goto(CHARGE);
    await expectStart(page);
    await expect(page.getByRole('heading', { level: 2, name: 'Finances du projet' })).toBeVisible();
    await expect(
      page.getByText(/Le module Finances est inactif pour cette organisation/),
    ).toBeVisible();
    expect(unexpected.some((u) => u.includes('/v1/finance/'))).toBe(false);
  });
});

test.describe('Rapports — Charge : API réelle (L52)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  // Nettoyage de l’amorçage quoi qu’il arrive : module éteint, catégorie, budget, réel, allocation et temps saisis.
  test.afterEach(async () => {
    if (STUB) return;
    const require = createRequire(resolve('../apps/api/package.json'));
    const { Client } = require('pg') as typeof import('pg');
    const devEnv = readFileSync('../deploy/dev/.env', 'utf8');
    const password = /^POSTGRES_PASSWORD=(.+)$/m.exec(devEnv)![1]!.trim();
    const db = new Client({
      connectionString: `postgres://athena:${encodeURIComponent(password)}@127.0.0.1:5432/athena_e2e`,
    });
    await db.connect();
    try {
      const project = (await db.query("select id, organization_id from project where key = 'ARI'"))
        .rows[0] as { id: string; organization_id: string };
      await db.query('delete from allocation where project_id = $1', [project.id]);
      await db.query('delete from worklog where project_id = $1', [project.id]);
      await db.query('delete from budget_line where project_id = $1', [project.id]);
      await db.query('delete from actual_cost where project_id = $1', [project.id]);
      await db.query('delete from expense_category where organization_id = $1 and key = $2', [
        project.organization_id,
        'dev',
      ]);
    } finally {
      await db.end();
    }
  });

  test('la page est lue contre la vraie pile et comparée aux réponses de l’API', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    await login(page, BASE);
    const session = (await (await page.request.get('/auth/session')).json()) as {
      csrf: string;
      user: { id: string };
    };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };
    const me = session.user.id;

    // Amorçage par l’API (admin.dev) : module ppm.finance allumé, une catégorie, un budget, un réel,
    // une allocation nominative et une saisie de temps sur le ticket amorcé.
    const feat = await page.request.put('/v1/admin/features/ppm.finance', {
      data: { enabled: true },
      headers,
    });
    expect(feat.ok(), `PUT feature ppm.finance : ${feat.status()}`).toBeTruthy();
    const cat = await page.request.put('/v1/finance/categories', {
      data: { key: 'dev', name: 'Développement', kind: 'internal' },
      headers,
    });
    expect(cat.ok(), `PUT catégorie : ${cat.status()}`).toBeTruthy();
    const budget = await page.request.post('/v1/finance/budget', {
      data: {
        project: 'ARI',
        category: 'dev',
        kind: 'initial',
        amount: 100000,
        reason: 'amorçage L52',
      },
      headers,
    });
    expect(budget.ok(), `POST budget : ${budget.status()}`).toBeTruthy();
    const month = new Date().toISOString().slice(0, 7);
    const actual = await page.request.post('/v1/finance/actuals', {
      data: { project: 'ARI', category: 'dev', period: month, amount: 12000 },
      headers,
    });
    expect(actual.ok(), `POST réel : ${actual.status()}`).toBeTruthy();
    const from = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
    const alloc = await page.request.post('/v1/projects/ARI/allocations', {
      data: { project: 'ARI', subject: me, from, fte: 0.5 },
      headers,
    });
    expect(alloc.ok(), `POST allocation : ${alloc.status()} ${await alloc.text()}`).toBeTruthy();
    const scan = (await (
      await page.request.get(
        `/v1/projects/ARI/search?q=${encodeURIComponent('ORDER BY updated DESC')}&limit=10&offset=0`,
        { headers },
      )
    ).json()) as { hits: { key: string }[] };
    const ticket = scan.hits[0]?.key;
    expect(ticket, 'un ticket amorcé').toBeTruthy();
    const worklog = await page.request.post(`/v1/projects/ARI/artifacts/${ticket}/worklog`, {
      data: { day: new Date().toISOString().slice(0, 10), minutes: 480, comment: 'amorçage L52' },
      headers,
    });
    expect(worklog.ok(), `POST worklog : ${worklog.status()} ${await worklog.text()}`).toBeTruthy();

    // les références de l’API réelle
    const allocations = (await (
      await page.request.get('/v1/projects/ARI/allocations', { headers })
    ).json()) as {
      subject: string | null;
      team: string | null;
      roleLabel: string | null;
      fte: number;
    }[];
    const now = new Date();
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const wFrom = iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1)));
    const wTo = iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 4, 0)));
    const pvc = (await (
      await page.request.get(
        `/v1/projects/ARI/planned-vs-consumed?from=${wFrom}&to=${wTo}&granularity=month`,
        { headers },
      )
    ).json()) as {
      periods: { key: string; plannedMinutes: number; consumedMinutes: number }[];
      byPerson: { subject: string; name: string; consumedMinutes: number }[];
    };
    const finance = (await (
      await page.request.get('/v1/finance/projects/ARI', { headers })
    ).json()) as {
      lines: { category: string; budget: number; actual: number; eac: number }[];
      totals: { budget: number; actual: number; eac: number };
      alerts: { kind: string; category: string | null; excess: number }[];
    };
    const timeCost = (await (
      await page.request.get('/v1/finance/projects/ARI/time-cost', { headers })
    ).json()) as { cost: number; minutes: number; unpricedMinutes: number };

    await page.goto(CHARGE);
    await expectStart(page);

    // allocations : la ligne amorcée est rendue, avec son ETP
    const allocTable = page.getByRole('table', { name: 'Allocations du projet · ARI' });
    await expect(allocTable).toBeVisible();
    await expect(allocTable.getByRole('row')).toHaveCount(allocations.length + 1);
    await expect(allocTable.getByRole('cell', { name: me, exact: true })).toBeVisible();
    await expect(allocTable.getByRole('cell', { name: '0,5 ETP' })).toBeVisible();

    // planifié/consommé : le graphique est décrit avec les totaux de l’API, le tableau par personne aussi
    const plannedTotal = pvc.periods.reduce((n, p) => n + p.plannedMinutes, 0);
    const consumedTotal = pvc.periods.reduce((n, p) => n + p.consumedMinutes, 0);
    const hm = (m: number) =>
      `${Math.floor(m / 60)}:${String(Math.round(m % 60)).padStart(2, '0')}`;
    const chart = page.getByRole('img', {
      name: `Planifié contre consommé sur six mois : ${hm(plannedTotal)} planifié, ${hm(consumedTotal)} consommé`,
    });
    await expect(chart).toBeVisible();
    if (pvc.byPerson.length > 0) {
      const byPerson = page.getByRole('table', { name: 'Temps consommé par personne · ARI' });
      await expect(byPerson).toBeVisible();
      await expect(
        byPerson.getByRole('cell', { name: pvc.byPerson[0]!.name, exact: true }),
      ).toBeVisible();
    }

    // finances : lignes et totaux comparés à l’API ; l’alerte amorcée est nommée
    const finances = page.getByRole('table', { name: 'Finances du projet · ARI' });
    await expect(finances).toBeVisible();
    for (const line of finance.lines)
      await expect(finances.getByRole('cell', { name: line.category, exact: true })).toBeVisible();
    const totalRow = finances.getByRole('row', { name: /Total/ });
    await expect(totalRow).toContainText(String(finance.totals.budget).slice(0, 3));
    for (const alert of finance.alerts) {
      await expect(
        page.getByText(
          alert.kind === 'exceeded' ? 'Réel au-delà du budget' : 'EAC au-delà du budget',
        ),
      ).toBeVisible();
    }
    await expect(
      page.getByText(new RegExp(`Coût du temps passé :.*${hm(timeCost.minutes)}`)),
    ).toBeVisible();

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
