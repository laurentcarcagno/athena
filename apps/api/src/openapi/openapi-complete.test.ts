import 'reflect-metadata';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { OpenApiController } from './openapi.controller';

const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

describe('contrat OpenAPI exhaustif', () => {
  let app: NestFastifyApplication;
  let spec: { paths: Record<string, Record<string, { operationId: string; responses: Record<string, { content?: { 'application/json': { schema: { $ref: string } } } }> }>>; components: { schemas: Record<string, { required: string[]; properties: { lock: { required: string[]; properties: Record<string, unknown> } } }> } };
  beforeAll(async () => {
    process.env['DATABASE_URL'] = 'postgres://app:unused@127.0.0.1:1/none';
    process.env['KEYCLOAK_ISSUER'] = 'http://kc.test/realms/athena';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    await app.init();
    spec = app.get(OpenApiController).spec() as never;
  }, 60_000);
  afterAll(async () => { await app?.close(); });

  it('décrit les routes de tous les contrôleurs de l’application (PPM, notifications, jetons, RGPD, webhooks…)', () => {
    const ids = new Set(Object.values(spec.paths).flatMap((p) => Object.values(p).map((o) => o.operationId)));
    for (const expected of ['Pat_create', 'Privacy_exportMine', 'Notify_list', 'Prioritization_ranking', 'Finance_project', 'Capacity_view', 'Metrics_scrape']) {
      expect([...ids].some((id) => id === expected), `${expected} absent du contrat`).toBe(true);
    }
    expect(Object.keys(spec.paths).length).toBeGreaterThan(150);
  });

  it('chaque classe *Controller du code source est décrite dans le contrat (aucune route oubliée)', () => {
    const files = walk(join(__dirname, '..')).filter((f) => f.endsWith('.controller.ts'));
    const described = new Set(Object.values(spec.paths).flatMap((p) => Object.values(p).map((o) => o.operationId.split('_')[0])));
    const missing: string[] = [];
    for (const file of files) {
      for (const m of readFileSync(file, 'utf8').matchAll(/export class (\w+)Controller\b/g)) if (!described.has(m[1]!)) missing.push(`${m[1]}Controller (${file.split(/[\/]/).slice(-2).join('/')})`);
    }
    expect(missing).toEqual([]);
  });

  it('documente le refus 423 (verrou d’édition d’un ticket, D-39) sur les routes du verrou et sur chaque écriture couverte, avec le corps qui nomme le titulaire', () => {
    const withLocked = Object.entries(spec.paths).flatMap(([path, ops]) => Object.entries(ops).filter(([, op]) => op.responses['423']).map(([method, op]) => `${method.toUpperCase()} ${path} ${op.responses['423']!.content!['application/json'].schema.$ref.split('/').pop()}`)).sort();
    expect(withLocked).toEqual([
      'PATCH /v1/projects/{project}/artifacts/{key} Locked',
      'PATCH /v1/projects/{project}/schedule/links/{id} Locked',
      'PATCH /v1/projects/{project}/schedule/tasks/{key} Locked',
      'POST /hooks/in/source/{org}/{project}/{name} LockedPublic',
      'POST /v1/projects/{project}/artifacts/{key}/links Locked',
      'POST /v1/projects/{project}/artifacts/{key}/lock/takeover Locked',
      'POST /v1/projects/{project}/artifacts/{key}/restore Locked',
      'POST /v1/projects/{project}/artifacts/{key}/transitions Locked',
      'POST /v1/projects/{project}/boards/{board}/cards/{key}/move Locked',
      'POST /v1/projects/{project}/links/{id}/clear-suspect Locked',
      'POST /v1/projects/{project}/schedule/apply Locked',
      'PUT /v1/projects/{project}/artifacts/{key}/lock Locked',
      'PUT /v1/projects/{project}/artifacts/{key}/marking Locked',
      'DELETE /v1/projects/{project}/artifacts/{key}/lock Locked',
      'DELETE /v1/projects/{project}/links/{id} Locked',
    ].sort());
    // le webhook entrant dit aussi le 409 d'un événement déjà en cours de traitement
    expect(spec.paths['/hooks/in/source/{org}/{project}/{name}']!['post']!.responses['409']).toMatchObject({ description: expect.stringContaining('en cours de traitement') });
    // la lecture du verrou ne peut pas être refusée
    expect(spec.paths['/v1/projects/{project}/artifacts/{key}/lock']!['get']!.responses['423']).toBeUndefined();
    const { Locked, LockedPublic } = spec.components.schemas;
    expect(Locked!.required).toEqual(['error', 'message', 'details', 'lock']);
    expect(Locked!.properties.lock.required).toEqual(['key', 'holder', 'holderName', 'since', 'expiresAt']);
    expect(LockedPublic!.properties.lock.required).toEqual(['key', 'expiresAt']);
    expect(Object.keys(LockedPublic!.properties.lock.properties)).toEqual(['key', 'expiresAt']);
  });
});
