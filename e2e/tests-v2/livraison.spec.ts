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
  stubLivraison,
  watchCsp,
  watchErrors,
} from './support';

/**
 * Rapport Livraison (L51, motif M-Analyse, module `code`) : `/p/:p/rapports/livraison` — dépôts GitLab reliés
 * (`GET …/code-repos`, 503 « GitLab non configuré » dit « indisponible »), dernières exécutions des pipelines
 * (`GET …/pipelines`), indicateurs DORA (`GET …/dora?days=…&incident=…`, fenêtre `?jours=` et tracker
 * d’incidents `?incident=` dans l’adresse, rendus en tableau comme la v1) et rétroportages du projet (balayage
 * borné des tickets puis `GET …/artifacts/:key/backports`).
 *
 * En mode `stub`, l'API est simulée (`stubLivraison`, lectures consignées) ; en mode `live`, la page est lue
 * contre la vraie pile et comparée aux réponses de l'API (`…/code-repos`, `…/pipelines`, `…/dora`, la recherche
 * de balayage et les `…/backports`).
 */

const LIVRAISON = `${BASE}p/ARI/rapports/livraison`;

test.describe('Rapports — Livraison : API simulée (L51)', () => {
  test.skip(!STUB, 'Mode live : le même parcours est joué contre la vraie pile plus bas.');

  test('dépôts, pipelines, DORA (période et incidents dans l’adresse) et rétroportages — CSP propre, zéro appel imprévu', async ({
    page,
  }) => {
    const csp = await watchCsp(page);
    const errors = watchErrors(page);
    const unexpected = await stubApi(page);
    const sim = await stubLivraison(page);
    await page.goto(LIVRAISON);
    await expectStart(page);

    // navigation des huit rapports, Livraison courant
    const nav = page.getByRole('navigation', { name: 'Rapports du projet' });
    await expect(nav.getByRole('link', { name: 'Livraison' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // les lectures du rapport, consignées
    for (const got of [
      'GET /v1/projects/ARI/code-repos',
      'GET /v1/projects/ARI/pipelines',
      'GET /v1/projects/ARI/dora?days=30',
      'GET /v1/projects/ARI/trackers',
      `GET /v1/projects/ARI/search?q=${encodeURIComponent('ORDER BY updated DESC')}&limit=50&offset=0`,
      'GET /v1/projects/ARI/artifacts/ARI-REQ-0002/backports',
      'GET /v1/projects/ARI/artifacts/ARI-BUG-0007/backports',
    ])
      await expect.poll(() => sim.gets, got).toContain(got);

    // dépôts : deux lignes, branche par défaut
    const repos = page.getByRole('table', { name: 'Dépôts de code · ARI' });
    await expect(repos).toBeVisible();
    await expect(repos.getByRole('cell', { name: 'ariane/ariane', exact: true })).toBeVisible();
    await expect(repos.getByRole('cell', { name: 'ariane/ariane-doc', exact: true })).toBeVisible();
    await expect(repos.getByRole('cell', { name: 'master', exact: true })).toBeVisible();
    await expect(page.getByText('2 dépôts reliés')).toBeVisible();

    // pipelines : taux global, trois exécutions avec pastilles nommées et lien GitLab
    await expect(page.getByText(/Taux de succès : 50 %/)).toBeVisible();
    const pipelines = page.getByRole('table', { name: /Dernières exécutions · ariane\/ariane/ });
    await expect(pipelines).toBeVisible();
    await expect(pipelines.getByRole('row')).toHaveCount(4); // en-tête + 3
    await expect(pipelines.getByText('Succès', { exact: true })).toBeVisible();
    await expect(pipelines.getByText('Échec', { exact: true })).toBeVisible();
    await expect(pipelines.getByText('En cours', { exact: true })).toBeVisible();
    await expect(pipelines.getByRole('link', { name: 'Exécution #11 sur main' })).toHaveAttribute(
      'href',
      'https://gitlab.example/ariane/ariane/-/pipelines/11',
    );

    // DORA : fenêtre de 30 jours, cinq indicateurs écrits en tableau, MTTR non mesuré sans tracker d'incidents
    const dora = page.getByRole('table', { name: 'Indicateurs DORA · ARI' });
    await expect(dora).toBeVisible();
    await expect(page.getByText('Fenêtre : 30 jours')).toBeVisible();
    await expect(dora.getByRole('row', { name: /Déploiements en production/ })).toContainText('6');
    await expect(dora.getByRole('row', { name: /Fréquence de déploiement/ })).toContainText(
      '0.2 / jour',
    );
    await expect(dora.getByRole('row', { name: /Délai de livraison médian/ })).toContainText(
      '26.5 h',
    );
    await expect(dora.getByRole('row', { name: /Taux d’échec des changements/ })).toContainText(
      '17 %',
    );
    await expect(dora.getByRole('row', { name: /Temps de rétablissement/ })).toContainText(
      'non mesuré',
    );

    // la période se règle dans l'adresse et relance la lecture DORA
    await page.locator('.ath-reports__select .ath-select__button').first().click();
    await page.getByRole('option', { name: '90 jours' }).click();
    await expect(page).toHaveURL(/[?&]jours=90/);
    await expect.poll(() => sim.gets).toContain('GET /v1/projects/ARI/dora?days=90');
    await expect(page.getByText('Fenêtre : 90 jours')).toBeVisible();

    // le tracker d'incidents se règle dans l'adresse et mesure le MTTR
    await page.locator('.ath-reports__select .ath-select__button').nth(1).click();
    await page.getByRole('option', { name: 'Incidents (INC)' }).click();
    await expect(page).toHaveURL(/[?&]incident=INC/);
    await expect.poll(() => sim.gets).toContain('GET /v1/projects/ARI/dora?days=90&incident=INC');
    await expect(dora.getByRole('row', { name: /Temps de rétablissement/ })).toContainText('4.5 h');

    // rétroportages : 3 lignes, en attente d'abord, ticket en lien vers la fiche, MR nommée
    const backports = page.getByRole('table', { name: 'Rétroportages · ARI' });
    await expect(backports).toBeVisible();
    await expect(page.getByText('3 rétroportages dont 2 en attente')).toBeVisible();
    await expect(backports.getByRole('row')).toHaveCount(4); // en-tête + 3
    await expect(backports.getByRole('link', { name: 'ARI-REQ-0002' }).first()).toHaveAttribute(
      'href',
      '/v2/p/ARI/a/ARI-REQ-0002',
    );
    await expect(backports.getByText('En attente', { exact: true })).toHaveCount(2);
    await expect(backports.getByText('Fait', { exact: true })).toBeVisible();
    await expect(backports.getByText('!42', { exact: true })).toBeVisible();

    expect(unexpected, `appels d’API imprévus : ${unexpected.join(' | ')}`).toEqual([]);
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(errors, `erreurs : ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('Rapports — Livraison : API réelle (L51)', () => {
  test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

  // Nettoyage de l'amorçage quoi qu'il arrive (le module `code` retombe inactif sur ARI pour les specs suivantes)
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
      await db.query(
        `delete from code_repo where project_id = (select id from project where key = 'ARI')
           and gitlab_path = 'ariane/ariane'`,
      );
      await db.query(
        `delete from backport where artifact_id in (select a.id from artifact a join project p on p.id = a.project_id where p.key = 'ARI') and branch = 'release/1.2'`,
      );
      await db.query(
        `delete from code_ref where artifact_id in (select a.id from artifact a join project p on p.id = a.project_id where p.key = 'ARI') and kind = 'mr' and ref = '7'`,
      );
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
    const session = (await (await page.request.get('/auth/session')).json()) as { csrf: string };
    const headers = { 'X-CSRF-Token': session.csrf, Origin: ORIGIN };

    // Amorçage : le module `code` s'active dès qu'une ligne `code_repo` existe pour le projet (ARI n'en a pas dans la
    // base de démo, et l'API e2e n'a pas GitLab branché pour en créer une par POST). On pose une ligne `code_repo`, une
    // référence `code_ref` déployée en production (pour DORA) et un rétroportage sur un ticket ARI, directement en base.
    const require = createRequire(resolve('../apps/api/package.json'));
    const { Client } = require('pg') as typeof import('pg');
    const devEnv = readFileSync('../deploy/dev/.env', 'utf8');
    const password = /^POSTGRES_PASSWORD=(.+)$/m.exec(devEnv)![1]!.trim();
    const withDb = async <T>(run: (db: import('pg').Client) => Promise<T>): Promise<T> => {
      const db = new Client({
        connectionString: `postgres://athena:${encodeURIComponent(password)}@127.0.0.1:5432/athena_e2e`,
      });
      await db.connect();
      try {
        return await run(db);
      } finally {
        await db.end();
      }
    };
    const seeded = await withDb(async (db) => {
      const project = (await db.query("select id, organization_id from project where key = 'ARI'"))
        .rows[0] as { id: string; organization_id: string };
      const artifact = (
        await db.query(
          'select a.id, a.key from artifact a where a.project_id = $1 order by a.created_at limit 1',
          [project.id],
        )
      ).rows[0] as { id: string; key: string };
      await db.query(
        'insert into code_repo (organization_id, project_id, gitlab_path, default_branch) values ($1, $2, $3, $4) on conflict do nothing',
        [project.organization_id, project.id, 'ariane/ariane', 'main'],
      );
      await db.query(
        `insert into code_ref (organization_id, artifact_id, kind, ref, title, url, state, environment, created_at, deployed_at)
         values ($1, $2, 'mr', '7', 'Livraison de ' || $3, 'https://gitlab.example/ariane/ariane/-/merge_requests/7', 'merged', 'production', now() - interval '2 days', now() - interval '1 day')
         on conflict do nothing`,
        [project.organization_id, artifact.id, artifact.key],
      );
      await db.query(
        "insert into backport (organization_id, artifact_id, branch, state) values ($1, $2, 'release/1.2', 'pending') on conflict do nothing",
        [project.organization_id, artifact.id],
      );
      // le ticket amorcé passe en tête du balayage des rétroportages (`ORDER BY updated DESC`)
      await db.query('update artifact set updated_at = now() where id = $1', [artifact.id]);
      return { project, artifact };
    });

    // les références de l'API réelle
    const reposResponse = await page.request.get('/v1/projects/ARI/code-repos', { headers });
    const repos =
      reposResponse.status() === 200
        ? ((await reposResponse.json()) as { path: string; defaultBranch: string }[])
        : null;
    const pipelines = (await (
      await page.request.get('/v1/projects/ARI/pipelines', { headers })
    ).json()) as {
      configured: boolean;
      successRate: number | null;
      repos: { repo: string; runs: { id: number; state: string; ref: string }[] }[];
    };
    const dora = (await (
      await page.request.get('/v1/projects/ARI/dora?days=30', { headers })
    ).json()) as {
      windowDays: number;
      deployments: number;
      deploymentFrequency: number | null;
      leadTimeHours: number | null;
      changeFailureRate: number | null;
      mttrHours: number | null;
    };
    const trackers = (await (
      await page.request.get('/v1/projects/ARI/trackers', { headers })
    ).json()) as { key: string; name: string }[];
    const scan = (await (
      await page.request.get(
        `/v1/projects/ARI/search?q=${encodeURIComponent('ORDER BY updated DESC')}&limit=50&offset=0`,
        { headers },
      )
    ).json()) as { hits: { key: string }[] };
    const expectedBackports: { key: string; branch: string; state: string }[] = [];
    for (const hit of scan.hits.slice(0, 50)) {
      const backports = (await (
        await page.request.get(`/v1/projects/ARI/artifacts/${hit.key}/backports`, { headers })
      ).json()) as { branch: string; state: string }[];
      for (const bp of backports) expectedBackports.push({ key: hit.key, ...bp });
    }

    await page.goto(LIVRAISON);
    await expectStart(page);

    // dépôts : la liste de l'API, ou l'état « indisponible » dit quand l'API répond 503 (GitLab non configuré, hors lot)
    await expect(page.getByRole('heading', { level: 2, name: 'Dépôts de code' })).toBeVisible();
    if (repos === null) {
      // la section Pipelines affiche le même état « non configuré » : on prend la première occurrence
      await expect(page.getByText(/GitLab n’est pas configuré/).first()).toBeVisible();
    } else if (repos.length === 0) {
      await expect(page.getByText(/Aucun dépôt de code relié/)).toBeVisible();
    } else {
      const table = page.getByRole('table', { name: 'Dépôts de code · ARI' });
      await expect(table.getByRole('row')).toHaveCount(repos.length + 1);
      for (const repo of repos.slice(0, 10)) await expect(table.getByText(repo.path)).toBeVisible();
    }

    // pipelines : la configuration de l'API ; par dépôt, les exécutions rendues
    await expect(page.getByRole('heading', { level: 2, name: 'Pipelines' })).toBeVisible();
    if (!pipelines.configured) {
      await expect(page.getByText(/GitLab n’est pas configuré/).first()).toBeVisible();
    } else if (pipelines.repos.length === 0) {
      await expect(page.getByText(/Aucun dépôt de code relié/)).toBeVisible();
    } else {
      for (const repo of pipelines.repos) {
        const table = page.getByRole('table', {
          name: new RegExp(`Dernières exécutions · ${repo.repo}`),
        });
        await expect(table).toBeVisible();
        await expect(table.getByRole('row')).toHaveCount(repo.runs.length + 1);
      }
    }

    // DORA : fenêtre et valeurs comparées à l'API (30 jours)
    const doraTable = page.getByRole('table', { name: 'Indicateurs DORA · ARI' });
    await expect(doraTable).toBeVisible();
    await expect(
      page.getByText(`Fenêtre : ${dora.windowDays} jour${dora.windowDays > 1 ? 's' : ''}`),
    ).toBeVisible();
    if (dora.deployments === 0) {
      await expect(page.getByText(/Aucun déploiement en production sur la fenêtre/)).toBeVisible();
    } else {
      await expect(
        doraTable.getByRole('row', { name: /Déploiements en production/ }),
      ).toContainText(String(dora.deployments));
      if (dora.deploymentFrequency !== null)
        await expect(
          doraTable.getByRole('row', { name: /Fréquence de déploiement/ }),
        ).toContainText(String(dora.deploymentFrequency));
      if (dora.leadTimeHours !== null)
        await expect(
          doraTable.getByRole('row', { name: /Délai de livraison médian/ }),
        ).toContainText(`${dora.leadTimeHours} h`);
      if (dora.changeFailureRate !== null)
        await expect(
          doraTable.getByRole('row', { name: /Taux d’échec des changements/ }),
        ).toContainText(`${Math.round(dora.changeFailureRate * 100)} %`);
      await expect(doraTable.getByRole('row', { name: /Temps de rétablissement/ })).toContainText(
        dora.mttrHours === null ? 'non mesuré' : `${dora.mttrHours} h`,
      );
    }

    // la période se règle dans l'adresse et relit l'API
    const dora90 = (await (
      await page.request.get('/v1/projects/ARI/dora?days=90', { headers })
    ).json()) as typeof dora;
    await page.locator('.ath-reports__select .ath-select__button').first().click();
    await page.getByRole('option', { name: '90 jours' }).click();
    await expect(page).toHaveURL(/[?&]jours=90/);
    await expect(
      page.getByText(`Fenêtre : ${dora90.windowDays} jour${dora90.windowDays > 1 ? 's' : ''}`),
    ).toBeVisible();

    // le tracker d'incidents se règle dans l'adresse (premier tracker de l'API) et relit l'API
    if (trackers.length > 0) {
      const incident = trackers[0]!.key;
      const doraIncident = (await (
        await page.request.get(`/v1/projects/ARI/dora?days=90&incident=${incident}`, { headers })
      ).json()) as typeof dora;
      await page.locator('.ath-reports__select .ath-select__button').nth(1).click();
      await page.getByRole('option', { name: `${trackers[0]!.name} (${incident})` }).click();
      await expect(page).toHaveURL(/[?&]incident=/);
      await expect(doraTable.getByRole('row', { name: /Temps de rétablissement/ })).toContainText(
        doraIncident.mttrHours === null ? 'non mesuré' : `${doraIncident.mttrHours} h`,
      );
    }

    // rétroportages : les lignes de l'API (balayage borné), ou l'état vide dit — le rétroportage amorcé est rendu
    await expect(page.getByRole('heading', { level: 2, name: 'Rétroportages' })).toBeVisible();
    expect(
      expectedBackports.some((b) => b.key === seeded.artifact.key && b.branch === 'release/1.2'),
      'le rétroportage amorcé est dans le balayage de l’API',
    ).toBe(true);
    if (expectedBackports.length === 0) {
      await expect(page.getByText(/Aucun rétroportage planifié/)).toBeVisible();
    } else {
      const backports = page.getByRole('table', { name: 'Rétroportages · ARI' });
      await expect(backports.getByRole('row')).toHaveCount(expectedBackports.length + 1);
      for (const bp of expectedBackports.slice(0, 10))
        await expect(backports.getByRole('link', { name: bp.key }).first()).toBeVisible();
    }

    // GitLab non configuré dans l'infrastructure de développement : le 503 de `code-repos` est journalisé par le
    // navigateur, filtré comme dans clavier.spec.ts (hors lot)
    const attendues = errors.filter((e) => !e.includes('503') || !e.includes('/code-repos'));
    expect(csp, `violations de CSP : ${csp.join(' | ')}`).toEqual([]);
    expect(attendues, `erreurs : ${attendues.join(' | ')}`).toEqual([]);
  });
});
