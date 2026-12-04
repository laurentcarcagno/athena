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
  stubCapacity,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Charge et Capacité (L59, phase I, motifs M-Temps et M-Synthèse) : `/charge` (module `ppm.portfolios`, rôles
 * admin, pm, pmo, director, manager) liste les équipes (`GET /v1/teams`) et rend la charge de l'équipe choisie
 * dans l'adresse (`?equipe=`, `GET /v1/teams/:key/load` : ouverts, en retard, reste à faire, projets, paliers
 * nommés) ; `/capacite` (tous comptes connectés, `ppm.capacity` toujours actif, D-07) a deux onglets dans
 * l'adresse — `?onglet=capacite` (défaut : `GET /v1/capacity?from&to&granularity[&team]` fenêtre et filtres dans
 * l'adresse, carte de chaleur personne × période, graphique SVG maison capacité contre charge (D-43), goulots,
 * disponibilités et absences de la personne choisie `?personne=`, allocations en ETP du projet `?projet=`) et
 * `?onglet=equipes` (réservé au pilotage derrière `ppm.portfolios` : liste, fiche, membres, écritures admin/pmo).
 *
 * En mode `stub`, l'API est simulée (`stubCapacity`, lectures et écritures consignées) ; en mode `live`, les
 * pages sont lues contre la vraie pile (amorçage API : équipe créée avec son manager, absence, disponibilité et
 * allocation) et comparées aux réponses de l'API.
 */

const CHARGE = `${BASE}charge`;
const CAPACITE = `${BASE}capacite`;

test.describe('Charge et Capacité : API simulée (L59)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('/charge liste les équipes, pose ?equipe= et rend la charge avec paliers nommés — CSP propre, zéro appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubCapacity(page);
    await page.goto(CHARGE);
    await expectStart(page);

    // entrée de rail Charge, titre de l'écran
    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    await expect(nav.getByRole('link', { name: 'Charge' })).toHaveCount(1);
    await expect(
      page.locator('main#content').getByRole('heading', { level: 1, name: 'Charge' }),
    ).toBeVisible();

    // la première équipe est posée dans l'adresse et sa charge lue
    await expect(page).toHaveURL(
      new RegExp(`${CHARGE.replace(/\//g, '\\/')}\\?equipe=plateforme$`),
    );
    await expect.poll(() => sim.gets).toContain('GET /v1/teams');
    await expect.poll(() => sim.gets).toContain('GET /v1/teams/plateforme/load');

    // tableau de charge : Ada à 9 ouverts, palier « Élevée » nommé, projets en liens
    const grid = page.getByRole('grid', { name: 'Charge des membres de l’équipe plateforme' });
    await expect(grid).toBeVisible();
    await expect(grid.getByText('Ada')).toBeVisible();
    await expect(grid.getByText('Élevée')).toBeVisible();
    await expect(grid.getByText('Normale')).toBeVisible();
    await expect(grid.getByRole('link', { name: 'ARI (6)' })).toHaveAttribute('href', '/p/ARI');
    await expect(page.getByText(/12 ouverts · 2 en retard/)).toBeVisible();
    // lien vers la page Capacité
    await expect(page.getByRole('link', { name: 'Voir la capacité' })).toHaveAttribute(
      'href',
      '/capacite',
    );

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('/charge : un rôle hors de la garde (team-member) voit « adresse refusée », sans appel aux équipes', async ({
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
    await page.goto(CHARGE);
    await expectStart(page);
    await expect(
      page.locator('main#content').getByRole('heading', { level: 1, name: 'Charge' }),
    ).toBeVisible();
    await expect(page.getByText('Cet écran n’est pas ouvert à votre compte')).toBeVisible();
    expect(unexpected.some((u) => u.includes('/v1/teams'))).toBe(false);
  });

  test('/charge : module ppm.portfolios inactif dit « module désactivé », sans appel', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    await page.route('**/v1/features', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ 'ppm.portfolios': false }),
      }),
    );
    await page.goto(CHARGE);
    await expectStart(page);
    await expect(page.getByText('Le module Portefeuilles est désactivé')).toBeVisible();
    expect(unexpected.some((u) => u.includes('/v1/teams'))).toBe(false);
  });

  test('/capacite : onglet Capacité — fenêtre dans la requête, carte de chaleur, graphique SVG, goulots, disponibilités, absences, allocations', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubCapacity(page);
    await page.goto(`${CAPACITE}?projet=ARI`);
    await expectStart(page);

    await expect(
      page.locator('main#content').getByRole('heading', { level: 1, name: 'Capacité' }),
    ).toBeVisible();
    // la vue de capacité est lue avec la fenêtre par défaut dans la requête
    await expect
      .poll(() =>
        sim.gets.some((g) =>
          /^GET \/v1\/capacity\?from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}&granularity=month$/.test(
            g,
          ),
        ),
      )
      .toBe(true);
    // carte de chaleur : Ada à 110 % sur 2026-02, palier « Tendue » nommé
    const heat = page.getByRole('table', { name: /Charge de 2 personnes sur la fenêtre/ });
    await expect(heat).toBeVisible();
    await expect(heat.getByText(/110\D?%/)).toBeVisible();
    await expect(heat.getByText('Tendue')).toBeVisible();
    // graphique SVG maison décrit, deux barres titrées, légende nommée
    const chart = page.getByRole('img', { name: /Capacité contre charge de l’équipe Plateforme/ });
    await expect(chart).toBeVisible();
    await expect(chart.locator('title')).toHaveCount(2);
    await expect(page.locator('.ath-capacity__legend')).toContainText('Capacité');
    await expect(page.locator('.ath-capacity__legend')).toContainText('Charge');
    // goulot d'étranglement avec lien projet
    const bottlenecks = page.getByRole('table', { name: /1 goulot d’étranglement/ });
    await expect(bottlenecks.getByRole('link', { name: 'ARI' })).toHaveAttribute('href', '/p/ARI');
    // disponibilités et absences de soi (u1), lues avec ?subject=
    await expect.poll(() => sim.gets).toContain('GET /v1/capacity/availability?subject=u1');
    await expect.poll(() => sim.gets).toContain('GET /v1/capacity/absences?subject=u1');
    // les légendes nomment la personne (vue de capacité), jamais son identifiant de compte (L86)
    await expect(
      page.getByRole('table', { name: 'Disponibilités déclarées de Pierre' }),
    ).toBeVisible();
    await expect(page.getByRole('table', { name: 'Absences déclarées de Pierre' })).toBeVisible();
    await expect(page.getByText('Congés')).toBeVisible();
    // allocations du projet ARI, en ETP
    await expect.poll(() => sim.gets).toContain('GET /v1/projects/ARI/allocations');
    const alloc = page.getByRole('table', { name: 'Allocations du projet ARI' });
    await expect(alloc).toBeVisible();
    await expect(page.getByText('2 allocations · 2,5 ETP au total')).toBeVisible();
    await expect(alloc.getByRole('cell', { name: 'u2', exact: true })).toBeVisible();
    await expect(
      alloc.getByRole('cell', { name: 'Équipe plateforme · Développeur', exact: true }),
    ).toBeVisible();
    await expect(alloc.getByRole('cell', { name: '0,5 ETP' })).toBeVisible();
    await expect(alloc.getByRole('cell', { name: '2 ETP' })).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('/capacite?granularite=semaine&equipe=plateforme : la requête porte week et team', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
    const sim = await stubCapacity(page);
    await page.goto(`${CAPACITE}?granularite=semaine&equipe=plateforme`);
    await expectStart(page);
    await expect
      .poll(() =>
        sim.gets.some((g) => /\/v1\/capacity\?.*granularity=week&team=plateforme$/.test(g)),
      )
      .toBe(true);
    expect(unexpected).toEqual([]);
  });

  test('/capacite?onglet=equipes : liste, fiche et membres ; admin crée une équipe (POST consigné)', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubCapacity(page);
    await page.goto(`${CAPACITE}?onglet=equipes`);
    await expectStart(page);

    // la première équipe est posée dans l'adresse, liste et fiche lues
    await expect(page).toHaveURL(new RegExp('\\?onglet=equipes&equipe=plateforme$'));
    await expect.poll(() => sim.gets).toContain('GET /v1/teams');
    await expect.poll(() => sim.gets).toContain('GET /v1/teams/plateforme');
    const grid = page.getByRole('grid', { name: 'Équipes de l’organisation' });
    await expect(grid).toBeVisible();
    await expect(grid.getByRole('button', { name: 'Plateforme' })).toBeVisible();
    await expect(grid.getByText('plateforme', { exact: true })).toBeVisible();
    const members = page.getByRole('grid', { name: 'Membres de l’équipe plateforme' });
    await expect(members.getByText('Ada')).toBeVisible();
    await expect(members.getByText('Manager')).toBeVisible();
    await expect(members.getByText('Membre')).toBeVisible();

    // création d'une équipe (admin) : POST /v1/teams consigné, clé en minuscules
    await page.getByRole('button', { name: 'Créer une équipe' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Clé').fill('Nouvelle-Equipe');
    await dialog.getByLabel('Nom').fill('Nouvelle équipe');
    await dialog.getByRole('button', { name: 'Créer' }).click();
    await expect.poll(() => sim.writes.some((w) => w.startsWith('POST /v1/teams'))).toBe(true);

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });

  test('/capacite?onglet=equipes : un simple membre d’équipe voit « réservé », sans aucun appel', async ({
    page,
  }) => {
    const unexpected = await stubApi(page);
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
    await page.goto(`${CAPACITE}?onglet=equipes`);
    await expectStart(page);
    await expect(
      page.getByText(/Cette section est réservée au pilotage de l’organisation/),
    ).toBeVisible();
    expect(unexpected.some((u) => u.includes('/v1/teams'))).toBe(false);
  });
});

test.describe('Charge et Capacité : API réelle (L59)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  // Nettoyage de l'amorçage quoi qu'il arrive : équipe, absence, disponibilité, allocation.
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
      await db.query("delete from team where key = 'e2el59'");
      await db.query(
        'delete from absence where subject in (select subject from user_account where username = $1)',
        ['admin.dev'],
      );
      await db.query(
        'delete from person_availability where subject in (select subject from user_account where username = $1)',
        ['admin.dev'],
      );
      await db.query('delete from allocation where project_id = $1', [project.id]);
      void project.organization_id;
    } finally {
      await db.end();
    }
  });

  test('les pages sont lues contre la vraie pile et comparées aux réponses de l’API', async ({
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
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const today = iso(new Date());
    const inMonth = iso(new Date(Date.now() + 10 * 86_400_000));

    // Amorçage par l'API (admin.dev) : une équipe avec son manager, une absence, une disponibilité, une allocation.
    const team = await page.request.post('/v1/teams', {
      data: { key: 'e2el59', name: 'Équipe L59', description: 'amorçage e2e' },
      headers,
    });
    expect(team.ok(), `POST équipe : ${team.status()} ${await team.text()}`).toBeTruthy();
    const member = await page.request.put(`/v1/teams/e2el59/members/${encodeURIComponent(me)}`, {
      data: { role: 'manager' },
      headers,
    });
    expect(member.ok(), `PUT membre : ${member.status()} ${await member.text()}`).toBeTruthy();
    const absence = await page.request.post('/v1/capacity/absences', {
      data: { subject: me, from: today, to: inMonth, kind: 'leave', halfDay: false },
      headers,
    });
    expect(absence.ok(), `POST absence : ${absence.status()} ${await absence.text()}`).toBeTruthy();
    const availability = await page.request.post('/v1/capacity/availability', {
      data: { subject: me, from: today, to: null, ratio: 0.8, workdayMinutes: null },
      headers,
    });
    expect(
      availability.ok(),
      `POST disponibilité : ${availability.status()} ${await availability.text()}`,
    ).toBeTruthy();
    const alloc = await page.request.post('/v1/projects/ARI/allocations', {
      data: { project: 'ARI', subject: me, from: today, to: null, fte: 0.5 },
      headers,
    });
    expect(alloc.ok(), `POST allocation : ${alloc.status()} ${await alloc.text()}`).toBeTruthy();

    // les références de l'API réelle
    const teams = (await (await page.request.get('/v1/teams', { headers })).json()) as {
      key: string;
      name: string;
    }[];
    expect(teams.some((t) => t.key === 'e2el59')).toBe(true);
    const load = (await (await page.request.get('/v1/teams/e2el59/load', { headers })).json()) as {
      members: { subject: string; name: string; open: number; late: number; remaining: number }[];
      totals: { open: number; late: number; remaining: number };
    };
    const absences = (await (
      await page.request.get(`/v1/capacity/absences?subject=${encodeURIComponent(me)}`, { headers })
    ).json()) as { id: string; from: string; to: string; kind: string | null }[];
    const allocations = (await (
      await page.request.get('/v1/projects/ARI/allocations', { headers })
    ).json()) as { subject: string | null; fte: number }[];
    const now = new Date();
    const wFrom = iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)));
    const wTo = iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 6, 0)));
    const view = (await (
      await page.request.get(`/v1/capacity?from=${wFrom}&to=${wTo}&granularity=month`, { headers })
    ).json()) as {
      people: { subject: string; name: string }[];
      periods: { key: string }[];
    };

    // /charge : l'équipe amorcée est dans la liste, sa charge comparée à l'API
    await page.goto(`${CHARGE}?equipe=e2el59`);
    await expectStart(page);
    const grid = page.getByRole('grid', { name: 'Charge des membres de l’équipe e2el59' });
    await expect(grid).toBeVisible();
    await expect(grid.getByRole('row')).toHaveCount(load.members.length + 1);
    for (const m of load.members) {
      const row = grid.getByRole('row').filter({ hasText: m.name });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(m.name);
      await expect(row).toContainText(String(m.open));
      await expect(row).toContainText(String(m.late));
      await expect(row).toContainText(String(m.remaining));
    }
    await expect(page.getByText(new RegExp(`${load.totals.open} ouvert`))).toBeVisible();

    // /capacite : la personne amorcée est dans la carte de chaleur, son absence et ses allocations sont rendues
    await page.goto(`${CAPACITE}?projet=ARI`);
    await expectStart(page);
    const heat = page.getByRole('table', { name: /Charge de \d+ personne/ });
    await expect(heat).toBeVisible();
    const meInView = view.people.find((p) => p.subject === me);
    expect(meInView, 'la personne amorcée est visible dans la vue de capacité').toBeTruthy();
    await expect(heat.getByText(meInView!.name)).toBeVisible();
    const absTable = page.getByRole('table', { name: new RegExp(`Absences déclarées de ${me}`) });
    await expect(absTable).toBeVisible();
    await expect(absTable.getByText('Congés')).toBeVisible();
    const allocTable = page.getByRole('table', { name: 'Allocations du projet ARI' });
    await expect(allocTable).toBeVisible();
    await expect(allocTable.getByRole('row')).toHaveCount(allocations.length + 1);
    await expect(allocTable.getByRole('cell', { name: '0,5 ETP' })).toBeVisible();

    // onglet Équipes : l'équipe amorcée apparaît dans la liste (admin)
    await page.goto(`${CAPACITE}?onglet=equipes&equipe=e2el59`);
    await expectStart(page);
    const teamsGrid = page.getByRole('grid', { name: 'Équipes de l’organisation' });
    await expect(teamsGrid).toBeVisible();
    await expect(teamsGrid.getByText('Équipe L59')).toBeVisible();
    const members = page.getByRole('grid', { name: 'Membres de l’équipe e2el59' });
    await expect(members.getByText('Manager')).toBeVisible();

    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});
