import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { STUB } from './support';

/**
 * Verrou d'édition d'un ticket (L24b, D-39, B-15) sur la vraie pile : API, PostgreSQL et Keycloak de développement, trois sessions réelles
 * (`user.dev`, `pm.dev`, `admin.dev`). Le test dit ce que la v2 (L24c) trouvera : prise, refus nommant le titulaire, écritures refusées
 * de toute source, rendu, reprise forcée, expiration, et les événements `lock` du flux en direct reçus par une troisième session.
 * Le ticket de départ (`ARI-BUG-0001`) n'est jamais modifié : la seule écriture du titulaire redonne la valeur qu'il a déjà.
 */
test.skip(STUB, 'Mode stub : ni Keycloak ni API.');

const API = 'http://127.0.0.1:3001';
const TICKET = '/v1/projects/ARI/artifacts/ARI-BUG-0001';

async function login(request: APIRequestContext, username: string, password: string): Promise<{ token: string; subject: string }> {
  const response = await request.post('http://localhost:8080/realms/athena/protocol/openid-connect/token', {
    form: { grant_type: 'password', client_id: 'athena-dev-cli', username, password },
  });
  expect(response.ok(), `jeton de ${username}`).toBe(true);
  const token = ((await response.json()) as { access_token: string }).access_token;
  return { token, subject: JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString('utf8')).sub as string };
}

/** Écoute le flux en direct d'une session (SSE) et garde les événements `lock` reçus. */
function watchLocks(token: string): { events: Array<Record<string, unknown>>; close: () => void; ready: Promise<void> } {
  const events: Array<Record<string, unknown>> = [];
  const controller = new AbortController();
  let opened!: () => void;
  const ready = new Promise<void>((r) => { opened = r; });
  void (async () => {
    const response = await fetch(`${API}/v1/me/events`, { headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' }, signal: controller.signal });
    opened();
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      for (let end = buffer.indexOf('\n\n'); end >= 0; end = buffer.indexOf('\n\n')) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (/^event: lock$/m.test(block)) events.push(JSON.parse(/^data: (.*)$/m.exec(block)![1]!) as Record<string, unknown>);
      }
    }
  })().catch(() => undefined);
  return { events, close: () => controller.abort(), ready };
}

/** Connexion du propriétaire de la base de test (hors RLS) : sert seulement à antidater l'échéance d'un verrou, sans attendre cinq minutes. */
async function ownerQuery(sql: string, params: unknown[]): Promise<void> {
  const require = createRequire(join(process.cwd(), '../apps/api/package.json'));
  const { Client } = require('pg') as typeof import('pg');
  const password = /^POSTGRES_PASSWORD=(.+)$/m.exec(readFileSync('../deploy/dev/.env', 'utf8'))![1]!.trim();
  const client = new Client({ connectionString: `postgres://athena:${encodeURIComponent(password)}@127.0.0.1:5432/athena_e2e` });
  await client.connect();
  try { await client.query(sql, params); } finally { await client.end(); }
}

test('deux sessions concurrentes : prise, refus, lecture seule, libération, reprise forcée, expiration', async ({ request }) => {
  test.setTimeout(120_000);
  const user = await login(request, 'user.dev', 'dev-only-user');
  const pm = await login(request, 'pm.dev', 'dev-only-pm');
  const admin = await login(request, 'admin.dev', 'dev-only-admin');
  const call = (who: { token: string }, method: 'GET' | 'PUT' | 'PATCH' | 'POST' | 'DELETE', path: string, data?: unknown) =>
    request.fetch(`${API}${path}`, { method, headers: { Authorization: `Bearer ${who.token}` }, ...(data !== undefined ? { data } : {}) });
  const holder = async (who: { token: string }) => ((await (await call(who, 'GET', `${TICKET}/lock`)).json()) as { lock: { holder: string; mine: boolean } | null }).lock;

  // Une troisième session (le directeur du projet n'est pas nécessaire : l'administrateur écoute) reçoit les événements en direct.
  const watcher = watchLocks(admin.token);
  await watcher.ready;
  await new Promise((r) => setTimeout(r, 3_500)); // un passage de lecture du flux : le curseur est posé, seuls les événements suivants comptent
  try {
    await test.step('un ticket libre : personne ne le tient', async () => {
      await call(user, 'DELETE', `${TICKET}/lock`);
      expect(await holder(admin)).toBeNull();
    });

    const current = (await (await call(user, 'GET', TICKET)).json()) as { version: number; values: Record<string, unknown> };

    await test.step('user.dev prend le verrou ; admin.dev est refusé en 423 qui nomme user.dev, en lecture comme en écriture', async () => {
      const taken = await call(user, 'PUT', `${TICKET}/lock`);
      expect(taken.status()).toBe(200);
      expect(((await taken.json()) as { lock: { holder: string; mine: boolean } }).lock).toMatchObject({ holder: user.subject, mine: true });
      expect(await holder(admin)).toMatchObject({ holder: user.subject, mine: false });

      const refusedTake = await call(admin, 'PUT', `${TICKET}/lock`);
      expect(refusedTake.status()).toBe(423);
      expect(await refusedTake.json()).toMatchObject({ error: 'locked', lock: { key: 'ARI-BUG-0001', holder: user.subject } });

      const patch = { values: { severity: current.values['severity'] }, version: current.version };
      const refusedWrite = await call(admin, 'PATCH', TICKET, patch);
      expect(refusedWrite.status()).toBe(423);
      expect(((await refusedWrite.json()) as { message: string }).message).toContain('en cours de modification par');
      for (const [path, body] of [[`${TICKET}/transitions`, { name: 'Terminer', version: current.version }], [`${TICKET}/links`, { to: 'ARI-BUG-0001', type: 'blocks' }]] as const) {
        expect((await call(admin, 'POST', path, body)).status(), path).toBe(423);
      }
      expect((await call(admin, 'GET', TICKET)).status()).toBe(200); // lecture ouverte
      expect((await call(admin, 'POST', `${TICKET}/comments`, { body: 'Passage de l’administrateur pendant l’édition.' })).status()).toBe(201); // et on peut parler à qui édite
      expect((await call(user, 'PATCH', TICKET, patch)).status()).toBe(200); // le titulaire écrit (même valeur : le ticket ne change pas)
    });

    await test.step('user.dev rend le verrou : admin.dev peut le prendre, puis le rend', async () => {
      expect((await call(admin, 'DELETE', `${TICKET}/lock`)).status()).toBe(423); // le verrou d'un autre ne se rend pas
      expect((await call(user, 'DELETE', `${TICKET}/lock`)).status()).toBe(204);
      expect((await call(user, 'DELETE', `${TICKET}/lock`)).status()).toBe(204); // rendre deux fois ne fait rien de plus
      expect(await holder(admin)).toBeNull();
      expect((await call(admin, 'PUT', `${TICKET}/lock`)).status()).toBe(200);
      expect((await call(user, 'DELETE', `${TICKET}/lock`)).status()).toBe(423); // le verrou d'un autre ne se rend pas
      expect((await call(admin, 'DELETE', `${TICKET}/lock`)).status()).toBe(204);
    });

    await test.step('reprise forcée : réservée au chef du projet et à l’administrateur, et journalisée', async () => {
      expect((await call(user, 'PUT', `${TICKET}/lock`)).status()).toBe(200);
      expect((await call(user, 'POST', `${TICKET}/lock/takeover`)).status()).toBe(403); // simple membre
      expect((await call(pm, 'POST', `${TICKET}/lock/takeover`)).status()).toBe(403); // chef de projet, mais pas du projet ARI
      expect((await call(admin, 'PUT', `/v1/projects/ARI/members/${pm.subject}`, { role: 'manager' })).status()).toBeLessThan(300);
      const byPm = await call(pm, 'POST', `${TICKET}/lock/takeover`);
      expect(byPm.status()).toBe(200);
      expect(await byPm.json()).toMatchObject({ previousHolder: user.subject, lock: { holder: pm.subject, mine: true } });
      expect((await call(user, 'PATCH', TICKET, { values: { severity: current.values['severity'] }, version: current.version })).status()).toBe(423); // l'ancien titulaire est refusé
      const byAdmin = await call(admin, 'POST', `${TICKET}/lock/takeover`);
      expect(byAdmin.status()).toBe(200);
      expect(await byAdmin.json()).toMatchObject({ previousHolder: pm.subject, lock: { holder: admin.subject } });
      await call(admin, 'DELETE', `/v1/projects/ARI/members/${pm.subject}`); // l'état de départ est rétabli
    });

    await test.step('expiration : un verrou non renouvelé ne verrouille plus', async () => {
      await call(admin, 'DELETE', `${TICKET}/lock`);
      expect((await call(user, 'PUT', `${TICKET}/lock`)).status()).toBe(200);
      await ownerQuery("update artifact_lock set expires_at = now() - interval '1 second' where artifact_id = (select id from artifact where key = $1)", ['ARI-BUG-0001']);
      expect(await holder(admin)).toBeNull(); // dit « aucun » dès l'échéance
      expect((await call(admin, 'PATCH', TICKET, { values: { severity: current.values['severity'] }, version: current.version })).status()).toBe(200);
    });

    await test.step('le flux en direct a dit chaque changement, dans l’ordre', async () => {
      await expect.poll(() => watcher.events.map((e) => e['event']).join(','), { timeout: 20_000, intervals: [500] })
        .toBe('taken,released,taken,released,taken,taken_over,taken_over,released,taken,expired');
      const takeovers = watcher.events.filter((e) => e['event'] === 'taken_over');
      expect(takeovers[0]).toMatchObject({ key: 'ARI-BUG-0001', project: 'ARI', holder: pm.subject, previousHolder: user.subject });
      expect(takeovers[1]).toMatchObject({ holder: admin.subject, previousHolder: pm.subject });
      expect(watcher.events.at(-1)).toMatchObject({ event: 'expired', holder: user.subject });
      expect(JSON.stringify(watcher.events)).not.toMatch(/Crash au démarrage/); // jamais de valeur de champ dans le flux
    });
  } finally {
    watcher.close();
    await call(user, 'DELETE', `${TICKET}/lock`).catch(() => undefined);
    await call(admin, 'DELETE', `${TICKET}/lock`).catch(() => undefined);
  }
});
