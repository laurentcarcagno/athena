import 'reflect-metadata';
import { RequestMethod } from '@nestjs/common';
import { z, type ZodType } from 'zod';
import { PUBLIC_KEY, ROLES_KEY } from '../auth/auth.guard';
import { BODY_SCHEMA_KEY, LOCKED_KEY, RAW_BODY_KEY, RESPONSES_KEY } from './body-schema';

type Ctor = new (...args: never[]) => unknown;

const VERBS: Partial<Record<number, string>> = {
  [RequestMethod.GET]: 'get', [RequestMethod.POST]: 'post', [RequestMethod.PUT]: 'put',
  [RequestMethod.PATCH]: 'patch', [RequestMethod.DELETE]: 'delete',
};

/** Corps du refus 423 (D-39). Le titulaire est nommé aux personnes du projet ; un webhook entrant (public) ne reçoit que le ticket et l'échéance. */
const LOCKED_SCHEMAS = {
  Locked: {
    type: 'object', required: ['error', 'message', 'details', 'lock'],
    description: 'Le ticket est en cours de modification par une autre personne : l’écriture n’a pas eu lieu. Se rejoue quand le verrou est rendu ou échu (`lock.expiresAt` au plus tard).',
    properties: {
      error: { const: 'locked' }, message: { type: 'string' }, details: { type: 'array', items: { type: 'string' } },
      lock: {
        type: 'object', required: ['key', 'holder', 'holderName', 'since', 'expiresAt'],
        properties: {
          key: { type: 'string', description: 'Clé du ticket.' }, holder: { type: 'string', description: 'Identifiant de compte du titulaire.' },
          holderName: { type: 'string', description: 'Nom affiché du titulaire.' }, since: { type: 'string', format: 'date-time', description: 'Instant de la prise.' },
          expiresAt: { type: 'string', format: 'date-time', description: 'Échéance si rien ne renouvelle le verrou.' },
        },
      },
    },
  },
  LockedPublic: {
    type: 'object', required: ['error', 'message', 'details', 'lock'],
    description: 'Même refus pour un système externe : ni identifiant ni nom du titulaire. L’événement peut être renvoyé ; sa clé d’idempotence n’est pas consommée.',
    properties: {
      error: { const: 'locked' }, message: { type: 'string' }, details: { type: 'array', items: { type: 'string' } },
      lock: { type: 'object', required: ['key', 'expiresAt'], properties: { key: { type: 'string' }, expiresAt: { type: 'string', format: 'date-time' } } },
    },
  },
};

const join = (...parts: string[]): string => '/' + parts.map((p) => p.replace(/^\/+|\/+$/g, '')).filter(Boolean).join('/');

/**
 * Construit le document OpenAPI 3.1 depuis les métadonnées des contrôleurs NestJS (routes, méthodes, rôles requis).
 * Les schémas de corps restent décrits dans docs/api/REFERENCE.md ; ici : le contrat de routage et d'accès.
 */
export function buildOpenApi(controllers: Ctor[], version = '0.1.0'): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const controller of controllers) {
    const prefix = String(Reflect.getMetadata('path', controller) ?? '');
    for (const name of Object.getOwnPropertyNames(controller.prototype)) {
      const handler = (controller.prototype as Record<string, unknown>)[name];
      if (typeof handler !== 'function' || name === 'constructor') continue;
      const verb = VERBS[Reflect.getMetadata('method', handler) as number];
      if (!verb) continue;
      const route = join(prefix, String(Reflect.getMetadata('path', handler) ?? ''));
      const path = route.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
      const params = [...route.matchAll(/:([A-Za-z0-9_]+)/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
      const isPublic = Reflect.getMetadata(PUBLIC_KEY, handler) === true || Reflect.getMetadata(PUBLIC_KEY, controller) === true;
      const roles = (Reflect.getMetadata(ROLES_KEY, handler) ?? Reflect.getMetadata(ROLES_KEY, controller)) as string[] | undefined;
      const takesBody = Object.keys((Reflect.getMetadata('__routeArguments__', controller, name) ?? {}) as Record<string, unknown>).some((k) => k.startsWith('3:'));
      const bodySchema = Reflect.getMetadata(BODY_SCHEMA_KEY, handler) as ZodType | undefined;
      const locked = Reflect.getMetadata(LOCKED_KEY, handler) as 'holder' | 'public' | undefined;
      const extra = (Reflect.getMetadata(RESPONSES_KEY, handler) ?? {}) as Record<string, string>;
      const status = Reflect.getMetadata('__httpCode__', handler) as number | undefined ?? (verb === 'post' ? 201 : 200);
      (paths[path] ??= {})[verb] = {
        operationId: `${controller.name.replace(/Controller$/, '')}_${name}`,
        tags: [controller.name.replace(/Controller$/, '')],
        parameters: params,
        ...(bodySchema ? { requestBody: { required: true, content: { 'application/json': { schema: z.toJSONSchema(bodySchema, { io: 'input', unrepresentable: 'any' }) } } } }
          : Reflect.getMetadata(RAW_BODY_KEY, handler) === true ? { requestBody: { required: true, content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } } }
          : takesBody ? { requestBody: { required: false, description: 'Charge JSON dont la forme est validée par le service ou fixée par l’émetteur externe (webhooks entrants).', content: { 'application/json': { schema: { type: 'object' } } } } } : {}),
        ...(isPublic ? { security: [] } : { security: [{ bearer: [] }, { session: [] }] }),
        ...(roles ? { 'x-athena-roles': roles } : {}),
        responses: { [String(status)]: { description: 'Succès' }, '401': { description: 'Non authentifié' }, '403': { description: 'Rôle insuffisant' }, '422': { description: 'Validation' },
          ...Object.fromEntries(Object.entries(extra).map(([code, description]) => [code, { description }])),
          ...(locked ? { '423': { description: locked === 'public' ? 'Ticket en cours de modification (verrou d’édition) : renvoyer l’événement plus tard' : 'Ticket en cours de modification par une autre personne (verrou d’édition)', content: { 'application/json': { schema: { $ref: `#/components/schemas/${locked === 'public' ? 'LockedPublic' : 'Locked'}` } } } } } : {}) },
      };
    }
  }
  return {
    openapi: '3.1.0',
    info: { title: 'Athena API', version, description: 'Contrat de routage et de droits. Corps et exemples : docs/api/REFERENCE.md.' },
    components: { schemas: LOCKED_SCHEMAS, securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, session: { type: 'apiKey', in: 'cookie', name: 'athena_session' } } },
    paths: Object.fromEntries(Object.entries(paths).sort(([a], [b]) => a.localeCompare(b))),
  };
}
