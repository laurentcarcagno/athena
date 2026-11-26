import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { Client, Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { TOKEN_VERIFIER } from '../auth/auth.guard';
import { TokenVerifier } from '../auth/token-verifier';
import { migrate } from '../db/migrate';
import { OpenApiController } from '../openapi/openapi.controller';
import { PG_POOL } from './core.module';
import { bugTemplate } from './templates';

function adminUrl(): string | undefined {
  if (process.env['ATHENA_TEST_ADMIN_URL']) return process.env['ATHENA_TEST_ADMIN_URL'];
  try {
    const env = readFileSync(join(__dirname, '../../../../deploy/dev/.env'), 'utf8');
    const password = /^POSTGRES_PASSWORD=(.+)$/m.exec(env)?.[1];
    if (password) return `postgres://athena:${encodeURIComponent(password.trim())}@127.0.0.1:5432/postgres`;
  } catch { /* pas de .env de dev */ }
  return undefined;
}
const ADMIN = adminUrl();
const reachable =
  ADMIN !== undefined &&
  spawnSync(process.execPath, ['-e', "const {Client}=require('pg');const c=new Client({connectionString:process.env.PROBE_URL,connectionTimeoutMillis:1500});c.connect().then(()=>c.end()).then(()=>process.exit(0),()=>process.exit(1))"],
    { env: { ...process.env, PROBE_URL: ADMIN }, cwd: join(__dirname, '../..'), timeout: 5000 }).status === 0;
if (!reachable && process.env['CI']) throw new Error('PostgreSQL requis en CI');
const suite = reachable ? describe : describe.skip;

const DB = `athena_test_lockhttp_${process.pid.toString(36)}`;
const APP_USER = `athena_app_lockhttp_${process.pid.toString(36)}`;
const ISSUER = 'http://kc.test/realms/athena';
const withDb = (database: string, user?: string, password?: string) => {
  const url = new URL(ADMIN!);
  url.pathname = `/${database}`;
  if (user) { url.username = user; url.password = password ?? ''; }
  return url.toString();
};

suite('API REST : verrou d’édition d’un ticket', () => {
  let app: NestFastifyApplication;
  let pool: Pool;
  let ownerPool: Pool;
  let signFor: (sub: string, name: string, roles: string[]) => Promise<string>;

  const as = (sub: string, roles: string[] = ['athena-team-member']) => signFor(sub, `Nom de ${sub}`, roles);
  const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, jwt?: string, payload?: unknown) =>
    app.inject({ method, url, ...(jwt ? { headers: { authorization: `Bearer ${jwt}` } } : {}), ...(payload !== undefined ? { payload: payload as object } : {}) });
  const LOCK = '/v1/projects/ARI/artifacts/ARI-BUG-0001/lock';

  beforeAll(async () => {
    const root = new Client({ connectionString: ADMIN });
    await root.connect();
    await root.query(`drop database if exists ${DB} with (force)`);
    await root.query(`create database ${DB}`);
    await root.end();
    await migrate(withDb(DB));
    ownerPool = new Pool({ connectionString: withDb(DB) });
    await ownerPool.query(`drop role if exists ${APP_USER}`).catch(() => undefined);
    await ownerPool.query(`create role ${APP_USER} login password 'http-test-only' nosuperuser nobypassrls in role athena_app`);
    await ownerPool.query("insert into organization (key, name) values ('demo', 'Démo')");
    pool = new Pool({ connectionString: withDb(DB, APP_USER, 'http-test-only') });

    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = { ...(await exportJWK(publicKey)), alg: 'RS256', kid: 'k1', use: 'sig' };
    signFor = (sub, name, roles) => new SignJWT({ preferred_username: sub, name, realm_access: { roles }, groups: ['/org-demo'] })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(ISSUER).setAudience('athena-api').setSubject(sub).setIssuedAt().setExpirationTime('5m').sign(privateKey);

    process.env['KEYCLOAK_ISSUER'] = ISSUER;
    process.env['DATABASE_URL'] = withDb(DB, APP_USER, 'http-test-only');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TOKEN_VERIFIER).useValue(new TokenVerifier(ISSUER, 'athena-api', createLocalJWKSet({ keys: [jwk] })))
      .overrideProvider(PG_POOL).useValue(pool)
      .compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    const admin = await as('sub-admin', ['athena-admin', 'athena-team-member']);
    expect((await call('POST', '/v1/projects', admin, { key: 'ARI', name: 'Ariane' })).statusCode).toBe(201);
    const { projectKey, ...spec } = bugTemplate('ARI');
    void projectKey;
    expect((await call('POST', '/v1/projects/ARI/trackers', admin, spec)).statusCode).toBe(201);
    expect((await call('POST', '/v1/projects/ARI/trackers/BUG/artifacts', admin, { values: { title: 'Cible', severity: 'majeure' } })).statusCode).toBe(201);
    expect((await call('POST', '/v1/projects/ARI/trackers/BUG/artifacts', admin, { values: { title: 'Autre cible', severity: 'majeure' } })).statusCode).toBe(201);
    expect((await call('POST', '/v1/projects/ARI/link-types', admin, { key: 'verifies', outwardLabel: 'vérifie', inwardLabel: 'vérifié par' })).statusCode).toBe(201);
    // le chef de projet du projet (rôle manager) ; l'autre chef de projet n'est pas responsable de ARI
    for (const sub of ['sub-pm', 'sub-pm-other']) await call('GET', '/v1/projects', await as(sub, ['athena-pm', 'athena-team-member']));
    await ownerPool.query("insert into project_member (organization_id, project_id, subject, role, added_by) select organization_id, id, 'sub-pm', 'manager', 'test' from project where key = 'ARI'");
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await pool?.end();
    await ownerPool?.end();
    const root = new Client({ connectionString: ADMIN });
    await root.connect();
    await root.query(`drop database if exists ${DB} with (force)`);
    await root.query(`drop role if exists ${APP_USER}`);
    await root.end();
  });

  it('refuse sans jeton et sans rôle d’écriture', async () => {
    expect((await call('GET', LOCK)).statusCode).toBe(401);
    expect((await call('PUT', LOCK)).statusCode).toBe(401);
    // le directeur lit tout et ne modifie rien : il ne prend pas de verrou, il peut lire celui d'un autre
    const director = await as('sub-director', ['athena-director']);
    expect((await call('PUT', LOCK, director)).statusCode).toBe(403);
    expect((await call('DELETE', LOCK, director)).statusCode).toBe(403);
    expect((await call('GET', LOCK, director)).statusCode).toBe(200);
    expect((await call('PUT', LOCK, await as('sub-nobody', []))).statusCode).toBe(403);
  });

  it('prend, lit et renouvelle ; une autre personne est refusée en 423 avec le titulaire dans le corps', async () => {
    const alice = await as('sub-alice');
    const bob = await as('sub-bob');
    expect((await call('GET', LOCK, alice)).json()).toEqual({ lock: null });
    const taken = await call('PUT', LOCK, alice);
    expect(taken.statusCode).toBe(200);
    expect(taken.json().lock).toMatchObject({ holder: 'sub-alice', holderName: 'Nom de sub-alice', mine: true });
    expect((await call('PUT', LOCK, alice)).json().lock.since).toBe(taken.json().lock.since); // renouvelé, même prise
    const read = await call('GET', LOCK, bob);
    expect(read.json().lock).toMatchObject({ holder: 'sub-alice', mine: false });
    const refused = await call('PUT', LOCK, bob);
    expect(refused.statusCode).toBe(423);
    expect(refused.json()).toMatchObject({
      error: 'locked', message: 'Le ticket ARI-BUG-0001 est en cours de modification par Nom de sub-alice.', details: [],
      lock: { key: 'ARI-BUG-0001', holder: 'sub-alice', holderName: 'Nom de sub-alice' },
    });
    expect(Object.keys(refused.json().lock).sort()).toEqual(['expiresAt', 'holder', 'holderName', 'key', 'since']);
  });

  it('refuse toute écriture du ticket sous le verrou d’autrui (champs, transition, lien, rétablissement), et laisse lire et commenter', async () => {
    const alice = await as('sub-alice');
    const bob = await as('sub-bob');
    const url = '/v1/projects/ARI/artifacts/ARI-BUG-0001';
    for (const [method, path, payload] of [
      ['PATCH', url, { values: { title: 'Pris par Bob' }, version: 1 }],
      ['POST', `${url}/transitions`, { name: 'Rouvrir', version: 1 }],
      ['POST', `${url}/links`, { to: 'ARI-BUG-0002', type: 'verifies' }],
      ['POST', `${url}/restore`, { version: 1, expectedVersion: 1 }],
    ] as const) {
      const response = await call(method, path, bob, payload);
      expect(response.statusCode, `${method} ${path}`).toBe(423);
      expect(response.json().lock.holder).toBe('sub-alice');
    }
    expect((await call('GET', url, bob)).statusCode).toBe(200);
    expect((await call('POST', `${url}/comments`, bob, { body: 'Je passe après toi.' })).statusCode).toBe(201);
    // la même écriture, par le titulaire : acceptée
    const written = await call('PATCH', url, alice, { values: { title: 'Pris par Alice' }, version: 1 });
    expect(written.statusCode).toBe(200);
    expect(written.json().values.title).toBe('Pris par Alice');
    // le contrôle de version reste le filet : version périmée pour le titulaire = 409
    expect((await call('PATCH', url, alice, { values: { title: 'x' }, version: 1 })).statusCode).toBe(409);
  });

  it('rendre : 204 et idempotent ; le verrou d’une autre personne ne se rend pas (423)', async () => {
    const alice = await as('sub-alice');
    const bob = await as('sub-bob');
    expect((await call('DELETE', LOCK, bob)).statusCode).toBe(423);
    expect((await call('DELETE', LOCK, alice)).statusCode).toBe(204);
    expect((await call('DELETE', LOCK, alice)).statusCode).toBe(204);
    expect((await call('GET', LOCK, bob)).json()).toEqual({ lock: null });
    expect((await call('PATCH', '/v1/projects/ARI/artifacts/ARI-BUG-0001', bob, { values: { title: 'Libre' }, version: 2 })).statusCode).toBe(200);
  });

  it('reprise forcée : chef du projet et administrateur seulement ; l’audit garde qui a repris à qui', async () => {
    const takeover = `${LOCK}/takeover`;
    expect((await call('PUT', LOCK, await as('sub-alice'))).statusCode).toBe(200);
    expect((await call('POST', takeover)).statusCode).toBe(401);
    expect((await call('POST', takeover, await as('sub-bob'))).statusCode).toBe(403); // simple membre
    const notManager = await call('POST', takeover, await as('sub-pm-other', ['athena-pm', 'athena-team-member']));
    expect(notManager.statusCode).toBe(403); // chef de projet, mais pas de ARI
    expect((await call('GET', LOCK, await as('sub-bob'))).json().lock.holder).toBe('sub-alice'); // rien n'a bougé
    const byManager = await call('POST', takeover, await as('sub-pm', ['athena-pm', 'athena-team-member']));
    expect(byManager.statusCode).toBe(200);
    expect(byManager.json()).toMatchObject({ previousHolder: 'sub-alice', lock: { holder: 'sub-pm', mine: true } });
    const byAdmin = await call('POST', takeover, await as('sub-admin', ['athena-admin', 'athena-team-member']));
    expect(byAdmin.statusCode).toBe(200);
    expect(byAdmin.json()).toMatchObject({ previousHolder: 'sub-pm', lock: { holder: 'sub-admin' } });
    expect((await call('PATCH', '/v1/projects/ARI/artifacts/ARI-BUG-0001', await as('sub-alice'), { values: { title: 'Perdu' }, version: 3 })).statusCode).toBe(423);
    const audit = await ownerPool.query("select actor, detail from audit_log where action = 'artifact.lock.takeover' order by seq");
    expect(audit.rows.map((r) => [r.actor, r.detail.previousHolder])).toEqual([['sub-pm', 'sub-alice'], ['sub-admin', 'sub-pm']]);
  });

  it('un ticket inconnu est introuvable', async () => {
    expect((await call('PUT', '/v1/projects/ARI/artifacts/ARI-BUG-9999/lock', await as('sub-alice'))).statusCode).toBe(404);
    expect((await call('GET', '/v1/projects/NOPE/artifacts/ARI-BUG-0001/lock', await as('sub-alice'))).statusCode).toBe(404);
  });

  it('le contrat OpenAPI décrit les quatre opérations et leurs rôles', () => {
    const spec = app.get(OpenApiController).spec() as { paths: Record<string, Record<string, { operationId: string; ['x-athena-roles']?: string[] }>> };
    const ops = Object.entries(spec.paths).filter(([path]) => path.endsWith('/lock') || path.endsWith('/lock/takeover'))
      .flatMap(([path, verbs]) => Object.entries(verbs).map(([verb, op]) => `${verb.toUpperCase()} ${path} ${op.operationId} ${(op['x-athena-roles'] ?? []).join(',')}`)).sort();
    expect(ops).toEqual([
      'DELETE /v1/projects/{project}/artifacts/{key}/lock TicketLock_release athena-team-member,athena-admin',
      'GET /v1/projects/{project}/artifacts/{key}/lock TicketLock_get athena-team-member,athena-admin',
      'POST /v1/projects/{project}/artifacts/{key}/lock/takeover TicketLock_takeover athena-admin,athena-pm',
      'PUT /v1/projects/{project}/artifacts/{key}/lock TicketLock_acquire athena-team-member,athena-admin',
    ]);
  });
});
