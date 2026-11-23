import { expect, test, type APIRequestContext } from '@playwright/test';
import { STUB } from './support';

/**
 * Comptes réels du realm de développement : relevé des écarts de rôles notés dans `docs/ui-v2/besoins-api.md` (B-04 : finance seul,
 * B-05 : directeur). Ces tests décrivent l'API **telle qu'elle est**. Ils échouent le jour où elle change : c'est le signal pour mettre
 * à jour `besoins-api.md` et le filtrage du rail (lot L12), pas un défaut à corriger ici.
 */
test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

const API = 'http://127.0.0.1:3001';

async function tokenOf(request: APIRequestContext, username: string, password: string): Promise<string> {
  const response = await request.post('http://localhost:8080/realms/athena/protocol/openid-connect/token', {
    form: { grant_type: 'password', client_id: 'athena-dev-cli', username, password },
  });
  expect(response.ok(), `jeton de ${username}`).toBe(true);
  return ((await response.json()) as { access_token: string }).access_token;
}

const statusOf = async (request: APIRequestContext, token: string, method: 'GET' | 'PUT', path: string, data?: unknown) =>
  (await request.fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${token}` }, data })).status();

/** Lectures de la coque (B-04) : `Feature_list`, `Appearance_get`, `Preference_get`, `Pin_list`, `Notify_list`, `Notify_stream`, `Core_listProjects`… */
const SHELL_READS = [
  '/v1/features',
  '/v1/appearance',
  '/v1/me/preferences',
  '/v1/me/pins',
  '/v1/me/notifications',
  '/v1/me/events',
  '/v1/projects',
  '/v1/calendar',
  '/v1/lifecycle',
  '/v1/ppm-settings',
];

test.describe('B-04 : rôle finance seul (finance.dev)', () => {
  test('les services de la coque répondent 403, les écrans de finance répondent', async ({ request }) => {
    const token = await tokenOf(request, 'finance.dev', 'dev-only-finance');
    const refused: string[] = [];
    for (const path of SHELL_READS) if ((await statusOf(request, token, 'GET', path)) !== 403) refused.push(path);
    expect(refused, 'lectures de la coque non refusées (B-04 a peut-être été réglé : mettre à jour besoins-api.md)').toEqual([]);
    // le rôle ouvre les écrans de finance : 200, ou 404 quand le module `ppm.finance` n'est pas activé dans la base de test (jamais 401 ni 403)
    expect([200, 404]).toContain(await statusOf(request, token, 'GET', '/v1/finance/categories'));
  });
});

test.describe('B-05 : directeur (director.dev)', () => {
  test('lit ses préférences et le catalogue de la coque, n’écrit pas ses préférences', async ({ request }) => {
    const token = await tokenOf(request, 'director.dev', 'dev-only-director');
    for (const path of ['/v1/features', '/v1/me/preferences', '/v1/appearance']) expect(await statusOf(request, token, 'GET', path), path).toBe(200);
    expect(await statusOf(request, token, 'PUT', '/v1/me/preferences', {})).toBe(403);
    expect(await statusOf(request, token, 'PUT', '/v1/me/pins/favorite', {})).toBe(403);
  });
});

test.describe('D-06 : chef de projet (pm.dev)', () => {
  test('porte `athena-pm` et `athena-team-member` : il lit ses préférences et ses notifications', async ({ request }) => {
    const token = await tokenOf(request, 'pm.dev', 'dev-only-pm');
    const claims = JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString('utf8')) as {
      realm_access?: { roles?: string[] };
    };
    expect(claims.realm_access?.roles).toEqual(expect.arrayContaining(['athena-pm', 'athena-team-member']));
    for (const path of ['/v1/features', '/v1/me/preferences', '/v1/me/notifications']) expect(await statusOf(request, token, 'GET', path), path).toBe(200);
  });
});
