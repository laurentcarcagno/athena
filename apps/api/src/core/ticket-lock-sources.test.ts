import { stringify } from 'yaml';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SearchService } from '../atql/search.service';
import { AutomationService } from '../automation/automation.service';
import { GitCodeService } from '../gitcode/gitcode.service';
import type { GitLabClient } from '../history/gitlab-client';
import { ReverseSync } from '../history/reverse-sync';
import { InboundService } from '../inbound/inbound.service';
import { ScheduleService } from '../planning/schedule.service';
import { createTestDb, pgUp, type TestDb } from '../testing/harness';
import { sign } from '../webhooks/signing';
import type { SecretStore } from '../webhooks/webhook.service';
import { ArtifactService } from './artifact.service';
import { CalendarService } from './calendar.service';
import { Db, type Actor } from './db';
import { DomainError } from './errors';
import { FieldTypeRegistry } from './field-types';
import { LinkService } from './link.service';
import { bugTemplate } from './templates';
import { TicketLockService } from './ticket-lock.service';
import { TrackerService, type TrackerSpec } from './tracker.service';

const suite = pgUp ? describe : describe.skip;
const admin: Actor = { id: 'sub-admin', roles: ['athena-team-member', 'athena-admin'] };
const alice: Actor = { id: 'sub-alice', roles: ['athena-team-member'] };
const pm: Actor = { id: 'sub-pm', roles: ['athena-team-member', 'athena-pm'] };

class MemorySecrets implements SecretStore {
  readonly data = new Map<string, Record<string, string>>();
  async put(path: string, d: Record<string, string>) { this.data.set(path, d); }
  async get(path: string) { return this.data.get(path) ?? null; }
}

const taskSpec = (project: string): TrackerSpec => ({
  projectKey: project, key: 'TSK', name: 'Tâches', typeKey: 'task',
  fields: [
    { key: 'title', label: 'Titre', type: 'text', required: true, semanticRole: 'title' },
    { key: 'start', label: 'Début', type: 'date', semanticRole: 'start_date', isContent: false },
    { key: 'due', label: 'Échéance', type: 'date', semanticRole: 'due_date', isContent: false },
    { key: 'progress', label: 'Avancement', type: 'number', semanticRole: 'progress', isContent: false },
  ],
  statuses: [{ key: 'todo', name: 'À faire', category: 'todo' }], transitions: [{ name: 'Rouvrir', from: null, to: 'todo' }],
});

/**
 * Les sources d'écriture qui n'ont pas de personne devant elles (webhook entrant, automatisation, événement GitLab, commit direct dans Git, replanification) :
 * toutes passent par `ArtifactService` et sont donc refusées sous le verrou d'une autre personne ; chacune dit le refus à sa façon, sans perdre l'événement
 * quand l'expéditeur peut le renvoyer (D-39).
 */
suite('verrou d’édition : écritures venues d’ailleurs que de l’interface (intégration)', () => {
  let testDb: TestDb;
  let db: Db;
  let artifacts: ArtifactService;
  let links: LinkService;
  let locks: TicketLockService;
  let inbound: InboundService;
  let automation: AutomationService;
  let gitCode: GitCodeService;
  let schedule: ScheduleService;
  const org = crypto.randomUUID();
  const secrets = new MemorySecrets();
  const secretOf = (name: string) => [...secrets.data.entries()].find(([p]) => p.endsWith(`/${name}`))![1]['secret']!;
  const send = (name: string, body: unknown, idempotency?: string) => {
    const raw = JSON.stringify(body);
    return inbound.handle(org, 'ARI', name, raw, sign(secretOf(name), raw), idempotency);
  };
  const thrown = async (promise: Promise<unknown>) => { const e = await promise.then(() => null, (x: unknown) => x); return e instanceof DomainError ? e : null; };
  let n = 0;
  const fresh = async (values: Record<string, unknown> = {}) => (await artifacts.create(org, 'ARI', 'BUG', { title: `Bug ${++n}`, severity: 'mineure', assignee: 'sub-dev', ...values }, admin)).key;

  beforeAll(async () => {
    testDb = await createTestDb('athena_test_lock_sources');
    db = new Db(testDb.pool);
    const registry = new FieldTypeRegistry();
    const trackers = new TrackerService(db, registry);
    artifacts = new ArtifactService(db, trackers, registry);
    links = new LinkService(db);
    locks = new TicketLockService(db);
    inbound = new InboundService(db, artifacts, links, secrets);
    automation = new AutomationService(db, artifacts, links, new SearchService(db));
    gitCode = new GitCodeService(db, artifacts);
    const calendar = new CalendarService(db);
    schedule = new ScheduleService(db, artifacts, calendar);
    await db.tx(org, async (c) => {
      await c.query("insert into organization (id, key, name) values ($1,'lks','lks')", [org]);
      await c.query(`insert into user_account (organization_id, subject, username, display_name, email) values
        ($1,'sub-alice','alice','Alice Martin','alice@example.test'), ($1,'sub-bob','bob','Bob Durand','bob@example.test'),
        ($1,'sub-dev','dev','Dev Local','dev@example.test'), ($1,'sub-pm','pm','Paul Manager','pm@example.test')`, [org]);
    });
    await trackers.createProject(org, 'ARI', 'Ariane', admin);
    await trackers.createTracker(org, bugTemplate('ARI'), admin);
    await trackers.createProject(org, 'NOVA', 'Nova', admin);
    await trackers.createTracker(org, taskSpec('NOVA'), admin);
    await calendar.put(org, { workDays: [1, 2, 3, 4, 5], holidays: [] }, admin);
  }, 60_000);
  afterAll(async () => { await testDb?.drop(); });

  describe('webhook entrant', () => {
    it('refuse en 423 une mise à jour et une transition d’un ticket verrouillé, rend la clé d’idempotence pour que le renvoi passe, laisse passer un commentaire', async () => {
      const key = await fresh();
      await inbound.createSource(org, 'ARI', 'maj', { action: 'update', key: '$.bug', idempotencyKey: '$.id', values: { severity: 'majeure' } }, admin);
      await inbound.createSource(org, 'ARI', 'flux', { action: 'transition', key: '$.bug', name: 'Rouvrir' }, admin);
      await inbound.createSource(org, 'ARI', 'note', { action: 'comment', key: '$.bug', body: 'Vu par le robot' }, admin);
      await locks.acquire(org, 'ARI', key, alice);

      const refused = await thrown(send('maj', { id: 'evt-1', bug: key }));
      // le webhook est public : le refus donne le ticket et l'échéance, ni l'identifiant ni le nom du titulaire
      expect(refused).toMatchObject({ code: 'locked', extra: { lock: { key, expiresAt: expect.any(String) } } });
      expect(Object.keys((refused!.extra as { lock: object }).lock).sort()).toEqual(['expiresAt', 'key']);
      expect(JSON.stringify([refused!.message, refused!.extra])).not.toMatch(/alice|sub-alice/i);
      expect((await thrown(send('flux', { bug: key })))?.code).toBe('locked');
      await expect(send('note', { bug: key })).resolves.toMatchObject({ action: 'comment' });
      expect((await artifacts.get(org, 'ARI', key)).values['severity']).toBe('mineure');

      await locks.release(org, 'ARI', key, alice);
      // même événement renvoyé : il n'est pas pris pour un doublon, il est appliqué
      await expect(send('maj', { id: 'evt-1', bug: key })).resolves.toEqual({ duplicate: false, action: 'update', key });
      expect((await artifacts.get(org, 'ARI', key)).values['severity']).toBe('majeure');
      await expect(send('maj', { id: 'evt-1', bug: key })).resolves.toMatchObject({ duplicate: true }); // et là, c'est bien un doublon
    });

    it('un second envoi du même événement pendant l’application du premier n’est pas un doublon : 409 tant que le premier est en cours, et l’événement n’est pas perdu quand le premier échoue', async () => {
      const key = await fresh();
      await inbound.createSource(org, 'ARI', 'conc', { action: 'update', key: '$.bug', idempotencyKey: '$.id', values: { severity: 'majeure' } }, admin);
      await locks.acquire(org, 'ARI', key, alice);
      let open!: () => void;
      const gate = new Promise<void>((resolve) => { open = resolve; });
      const slowArtifacts = Object.create(artifacts, { update: { value: async (...args: Parameters<ArtifactService['update']>) => { await gate; return artifacts.update(...args); } } }) as ArtifactService;
      const slow = new InboundService(db, slowArtifacts, links, secrets);
      const raw = JSON.stringify({ id: 'evt-conc', bug: key });
      const first = slow.handle(org, 'ARI', 'conc', raw, sign(secretOf('conc'), raw), undefined).then(() => null, (e: unknown) => e);
      const state = async () => (await db.tx(org, (c) => c.query("select state from inbound_event where idempotency_key = 'evt-conc'"))).rows[0]?.state as string | undefined;
      for (let i = 0; i < 100 && (await state()) !== 'pending'; i++) await new Promise((r) => setTimeout(r, 20));
      expect(await state()).toBe('pending');

      // le premier est encore en cours : le second n'est ni appliqué ni pris pour un doublon
      expect((await thrown(send('conc', { id: 'evt-conc', bug: key })))?.code).toBe('conflict');

      open();
      expect(await first).toMatchObject({ code: 'locked' }); // le premier échoue sur le verrou d'Alice et rend sa clé
      expect(await state()).toBeUndefined();
      await locks.release(org, 'ARI', key, alice);
      await expect(send('conc', { id: 'evt-conc', bug: key })).resolves.toEqual({ duplicate: false, action: 'update', key }); // l'événement n'est pas perdu
      expect(await state()).toBe('done');
      await expect(send('conc', { id: 'evt-conc', bug: key })).resolves.toMatchObject({ duplicate: true });
    });

    it('un traitement plus long qu’une minute, repris par un second : le premier ne marque pas faite la réservation du second', async () => {
      const key = await fresh();
      await inbound.createSource(org, 'ARI', 'long', { action: 'update', key: '$.bug', idempotencyKey: '$.id', values: { severity: 'majeure' } }, admin);
      const gates: Array<() => void> = [];
      const slowService = () => {
        const wait = new Promise<void>((resolve) => { gates.push(resolve); });
        const slowArtifacts = Object.create(artifacts, { get: { value: async (...args: Parameters<ArtifactService['get']>) => { await wait; return artifacts.get(...args); } } }) as ArtifactService;
        return new InboundService(db, slowArtifacts, links, secrets);
      };
      const raw = JSON.stringify({ id: 'evt-long', bug: key });
      const handle = (service: InboundService) => service.handle(org, 'ARI', 'long', raw, sign(secretOf('long'), raw), undefined);
      const state = async () => (await db.tx(org, (c) => c.query("select state, claim from inbound_event where idempotency_key = 'evt-long'"))).rows[0] as { state: string; claim: string } | undefined;
      const first = handle(slowService()).then((r) => r, (e: unknown) => e);
      for (let i = 0; i < 100 && (await state())?.state !== 'pending'; i++) await new Promise((r) => setTimeout(r, 20));
      const firstClaim = (await state())!.claim;
      expect(firstClaim).toBeTruthy();
      // plus d'une minute : le second reprend la réservation sous son propre jeton
      await testDb.exec("update inbound_event set received_at = now() - interval '2 minutes' where idempotency_key = 'evt-long'");
      const second = handle(slowService()).then((r) => r, (e: unknown) => e);
      for (let i = 0; i < 100 && (await state())?.claim === firstClaim; i++) await new Promise((r) => setTimeout(r, 20));
      const secondClaim = (await state())!.claim;
      expect(secondClaim).not.toBe(firstClaim);
      // le premier finit : il n'a plus la réservation, il ne la marque pas faite
      gates[0]!();
      expect(await first).toMatchObject({ duplicate: false });
      expect(await state()).toMatchObject({ state: 'pending', claim: secondClaim });
      // le second finit : c'est lui qui la marque faite
      gates[1]!();
      expect(await second).toMatchObject({ duplicate: false });
      expect(await state()).toMatchObject({ state: 'done', claim: secondClaim });
    });

    it('une réservation restée « en cours » depuis plus d’une minute (traitement interrompu) est reprise', async () => {
      const key = await fresh();
      await inbound.createSource(org, 'ARI', 'perime', { action: 'update', key: '$.bug', idempotencyKey: '$.id', values: { severity: 'majeure' } }, admin);
      const source = (await db.tx(org, (c) => c.query("select id from inbound_source where name = 'perime'"))).rows[0].id as string;
      await testDb.exec(`insert into inbound_event (organization_id, source_id, idempotency_key, state, received_at) values ('${org}', '${source}', 'evt-vieux', 'pending', now() - interval '2 minutes')`);
      await expect(send('perime', { id: 'evt-vieux', bug: key })).resolves.toEqual({ duplicate: false, action: 'update', key });
    });

    it('une réservation d’avant la migration 098 (sans jeton) se marque faite et se rend ; celle d’un autre jeton n’est touchée ni par l’un ni par l’autre', async () => {
      await inbound.createSource(org, 'ARI', 'ancien', { action: 'update', key: '$.bug', idempotencyKey: '$.id', values: { severity: 'majeure' } }, admin);
      const source = (await db.tx(org, (c) => c.query("select id from inbound_source where name = 'ancien'"))).rows[0].id as string;
      const state = async (k: string) => (await db.tx(org, (c) => c.query('select state from inbound_event where idempotency_key = $1', [k]))).rows[0]?.state as string | undefined;
      await testDb.exec(`insert into inbound_event (organization_id, source_id, idempotency_key, state) values ('${org}', '${source}', 'evt-sans-jeton', 'pending')`);
      const reserved = inbound as unknown as {
        settle: (o: string, s: string, k: string, claim: string) => Promise<void>;
        release: (o: string, s: string, k: string, claim: string) => Promise<void>;
      };
      await reserved.settle(org, source, 'evt-sans-jeton', 'jeton-quelconque');
      expect(await state('evt-sans-jeton')).toBe('done');
      // le rendu de la clé (branche « ticket verrouillé ») suit la même règle : sans jeton, il est permis ; avec un autre jeton, il ne l'est pas
      await testDb.exec(`insert into inbound_event (organization_id, source_id, idempotency_key, state) values ('${org}', '${source}', 'evt-sans-jeton-2', 'pending')`);
      await reserved.release(org, source, 'evt-sans-jeton-2', 'jeton-quelconque');
      expect(await state('evt-sans-jeton-2')).toBeUndefined();
      await testDb.exec(`insert into inbound_event (organization_id, source_id, idempotency_key, state, claim) values ('${org}', '${source}', 'evt-autre-jeton', 'pending', 'jeton-du-second')`);
      await reserved.release(org, source, 'evt-autre-jeton', 'jeton-du-premier');
      expect(await state('evt-autre-jeton')).toBe('pending');
      await reserved.settle(org, source, 'evt-autre-jeton', 'jeton-du-premier');
      expect(await state('evt-autre-jeton')).toBe('pending');
    });
  });

  describe('automatisation', () => {
    it('l’action est refusée sous le verrou d’une personne : l’exécution est « échouée » avec le titulaire nommé, le ticket n’a pas bougé', async () => {
      const rule = await automation.createRule(org, 'ARI', { name: 'Gravité majeure', trigger: 'artifact.created', condition: 'title ~ "Auto"', actions: [{ type: 'update', values: { severity: 'majeure' } }] }, admin);
      const key = await fresh({ title: 'Auto sous verrou' });
      await locks.acquire(org, 'ARI', key, alice);
      for (let i = 0; i < 4; i++) await automation.process(org);
      const runs = (await automation.runs(org, rule)).filter((r) => r.status !== 'skipped'); // les tickets créés avant la règle sont écartés par sa condition
      expect(runs).toHaveLength(1);
      expect(runs[0]).toMatchObject({ status: 'failed' });
      expect(runs[0]!.detail).toContain('Alice Martin');
      expect((await artifacts.get(org, 'ARI', key)).values['severity']).toBe('mineure');
    });
  });

  describe('événements GitLab (commit, merge request)', () => {
    it('le lien vers le commit est posé, la transition automatique est « bloquée » et dit pourquoi', async () => {
      const key = await fresh();
      await locks.acquire(org, 'ARI', key, alice);
      const results = await gitCode.handle(org, 'ARI', { object_kind: 'push', ref: 'refs/heads/main', commits: [{ id: 'f'.repeat(40), message: `Corrige\n\nRefs ${key}`, url: 'http://git/c/f', author: { email: 'dev@example.test' } }] });
      expect(results[0]).toEqual({ key, outcome: 'linked' });
      expect(results[1]).toMatchObject({ key, outcome: 'blocked' });
      expect(results[1]!.detail).toContain('Alice Martin');
      expect((await artifacts.get(org, 'ARI', key)).status).toBe('open');
    });
  });

  describe('commit direct dans le dépôt d’historique (synchronisation inverse)', () => {
    it('l’import est rejeté sous le verrou d’une autre personne (Git est rétabli), accepté quand l’auteur tient le verrou ou quand il est libre', async () => {
      const key = await fresh({ title: 'Édité en Git' });
      await testDb.exec('update outbox_event set history_synced_at = now() where history_synced_at is null');
      const corrections: string[] = [];
      const gitlab = {
        ensureRepository: async () => 1,
        fileContent: async () => stringify({ values: { title: 'Titre venu de Git', severity: 'majeure', assignee: 'sub-dev' } }),
        commit: async (_repo: number, c: { message: string }) => { corrections.push(c.message); return 'sha'; },
      } as unknown as GitLabClient;
      const reverse = new ReverseSync(testDb.pool, gitlab, 'root', artifacts);
      const push = (id: string, email: string) => ({ commits: [{ id: id.repeat(40), message: 'Édition manuelle', author: { email }, modified: [`trackers/ARI/artifacts/${key}.yaml`] }] });

      await locks.acquire(org, 'ARI', key, alice);
      const [rejected] = await reverse.handlePush(org, 'ARI', push('1', 'bob@example.test'));
      expect(rejected).toMatchObject({ outcome: 'rejected' });
      expect(rejected!.reason).toContain('Alice Martin');
      expect(corrections.some((m) => m.includes('rejeté'))).toBe(true); // Git est ramené à l'état d'Athena, comme pour tout import rejeté
      expect((await artifacts.get(org, 'ARI', key)).values['title']).toBe('Édité en Git');

      const [byHolder] = await reverse.handlePush(org, 'ARI', push('2', 'alice@example.test')); // l'auteur est le titulaire du verrou
      expect(byHolder).toMatchObject({ outcome: 'imported' });
      expect((await artifacts.get(org, 'ARI', key)).values['title']).toBe('Titre venu de Git');
    });
  });

  describe('planification', () => {
    const task = (title: string, start: string | null, due: string) => artifacts.create(org, 'NOVA', 'TSK', { title, ...(start ? { start } : {}), due }, admin);

    it('la replanification d’un projet est refusée en bloc quand un des tickets à déplacer est verrouillé ; le titulaire, lui, la lance', async () => {
      const a = await task('A', '2026-11-09', '2026-11-10');
      const b = await task('B', '2026-11-10', '2026-11-10'); // saisie trop tôt : la replanification la déplace
      await links.link(org, 'NOVA', a.key, b.key, 'precedes', admin);
      await locks.acquire(org, 'NOVA', b.key, alice);
      const refused = await thrown(schedule.apply(org, 'NOVA', pm));
      expect(refused).toMatchObject({ code: 'locked', extra: { lock: { key: b.key, holder: 'sub-alice' } } });
      expect((await artifacts.get(org, 'NOVA', b.key)).values['start']).toBe('2026-11-10');
      expect((await schedule.apply(org, 'NOVA', alice)).moved).toBeGreaterThan(0);
      expect((await artifacts.get(org, 'NOVA', b.key)).values['start']).not.toBe('2026-11-10');
    });

    it('le décalage d’un lien appartient au ticket d’où il part', async () => {
      const a = await task('C', '2026-12-01', '2026-12-01');
      const b = await task('D', '2026-12-03', '2026-12-03');
      const link = await links.link(org, 'NOVA', a.key, b.key, 'precedes', admin);
      await locks.acquire(org, 'NOVA', a.key, alice);
      expect((await thrown(schedule.setLag(org, 'NOVA', link, 1, pm)))?.code).toBe('locked');
      expect(await thrown(schedule.setLag(org, 'NOVA', link, 1, alice))).toBeNull();
    });
  });
});
