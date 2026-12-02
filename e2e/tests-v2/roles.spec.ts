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

/**
 * Lectures du rail (L17), sur les comptes réels : la forme des réponses que la coque lit (`data.ts`) et le sort des rôles de B-04 et
 * B-05. Le projet `ARI` et son tracker `BUG` viennent de `global-setup.mjs`.
 */
test.describe('L17 : lectures du rail', () => {
  const read = async (request: APIRequestContext, token: string, path: string) =>
    request.fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });

  test('administrateur : modules, trackers et favoris ont la forme lue par la coque', async ({ request }) => {
    const token = await tokenOf(request, 'admin.dev', 'dev-only-admin');
    const modules = await read(request, token, '/v1/projects/ARI/modules');
    expect(modules.status()).toBe(200);
    const body = (await modules.json()) as { modules: string[] };
    expect(body.modules).toEqual(expect.arrayContaining(['overview', 'trackers', 'planning', 'activity', 'members']));
    const trackers = await read(request, token, '/v1/projects/ARI/trackers');
    expect(trackers.status()).toBe(200);
    const rows = (await trackers.json()) as { key: string; name: string; category: string | null }[];
    expect(rows.find((r) => r.key === 'BUG')).toMatchObject({ key: 'BUG', name: 'Bugs' });
    const pins = await read(request, token, '/v1/me/pins');
    expect(pins.status()).toBe(200);
    const lists = (await pins.json()) as { favorites: unknown[]; recents: unknown[] };
    expect(Array.isArray(lists.favorites) && Array.isArray(lists.recents)).toBe(true);
  });

  test('un projet inexistant, ou dont on n’est pas membre, répond 404 : la coque dit « Projet introuvable », pas une panne', async ({ request }) => {
    const token = await tokenOf(request, 'pm.dev', 'dev-only-pm');
    expect((await read(request, token, '/v1/projects/NOPE/modules')).status()).toBe(404);
    // `pm.dev` n'est pas membre de `ARI` : même réponse, l'API ne distingue pas les deux cas
    expect((await read(request, token, '/v1/projects/ARI/modules')).status()).toBe(404);
  });

  test('finance seul n’ouvre aucun projet (B-04) ; le directeur lit modules, trackers et favoris (B-05)', async ({ request }) => {
    const finance = await tokenOf(request, 'finance.dev', 'dev-only-finance');
    expect((await read(request, finance, '/v1/projects/ARI/modules')).status()).toBe(403);
    expect((await read(request, finance, '/v1/projects/ARI/trackers')).status()).toBe(403);
    const director = await tokenOf(request, 'director.dev', 'dev-only-director');
    for (const path of ['/v1/projects/ARI/modules', '/v1/projects/ARI/trackers', '/v1/me/pins'])
      expect(await statusOf(request, director, 'GET', path), path).toBe(200);
  });
});

/**
 * La cloche (L18) lit `GET /v1/me/notifications` et ouvre `GET /v1/me/events` : relevé, par compte réel, de qui y a droit. La coque
 * n'affiche la cloche qu'aux rôles qui lisent les données des projets ; un refus (403) la retire, il n'est pas une panne.
 */
test.describe('L18 : notifications et flux en direct', () => {
  const ACCOUNTS: [string, string][] = [
    ['admin.dev', 'dev-only-admin'],
    ['pm.dev', 'dev-only-pm'],
    ['qa.dev', 'dev-only-qa'],
    ['manager.dev', 'dev-only-manager'],
    ['pmo.dev', 'dev-only-pmo'],
    ['director.dev', 'dev-only-director'],
  ];
  test('tous les comptes de projet lisent leurs notifications : la forme est celle que lit la cloche', async ({ request }) => {
    for (const [user, password] of ACCOUNTS) {
      const token = await tokenOf(request, user, password);
      const response = await request.fetch(`${API}/v1/me/notifications?limit=20`, { headers: { Authorization: `Bearer ${token}` } });
      expect(response.status(), user).toBe(200);
      const body = (await response.json()) as { unread: unknown; items: unknown };
      expect(typeof body.unread, user).toBe('number');
      expect(Array.isArray(body.items), user).toBe(true);
    }
  });

  test('un compte finance seul est refusé (la coque ne lui montre pas de cloche) ', async ({ request }) => {
    const token = await tokenOf(request, 'finance.dev', 'dev-only-finance');
    expect(await statusOf(request, token, 'GET', '/v1/me/notifications?limit=20')).toBe(403);
    expect(await statusOf(request, token, 'GET', '/v1/me/events')).toBe(403);
  });
});
