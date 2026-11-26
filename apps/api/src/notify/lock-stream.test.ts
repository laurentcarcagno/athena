import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AccessService } from '../core/access.service';
import { ArtifactService } from '../core/artifact.service';
import { Db, type Actor } from '../core/db';
import { FieldTypeRegistry } from '../core/field-types';
import { bugTemplate } from '../core/templates';
import { TicketLockService } from '../core/ticket-lock.service';
import { TrackerService } from '../core/tracker.service';
import { createTestDb, pgUp, type TestDb } from '../testing/harness';
import { EventStreamService, type StreamEvent } from './event-stream';

const suite = pgUp ? describe : describe.skip;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const admin: Actor = { id: 'u-admin', roles: ['athena-team-member', 'athena-admin'] };
const alice: Actor = { id: 'u-alice', roles: ['athena-team-member'] };
const bob: Actor = { id: 'u-bob', roles: ['athena-team-member'] };
const pm: Actor = { id: 'u-pm', roles: ['athena-team-member', 'athena-pm'] };

suite('flux temps réel : verrous d’édition des tickets (D-39)', () => {
  let testDb: TestDb;
  let db: Db;
  let artifacts: ArtifactService;
  let locks: TicketLockService;
  const org = crypto.randomUUID();
  const stream = (_subject: string) => new EventStreamService(db, { intervalMs: 40, heartbeatMs: 60_000, lockSweepMs: 50 });
  const key = async () => (await artifacts.create(org, 'LCK', 'BUG', { title: 'Cible', severity: 'mineure' }, admin)).key;
  /** Ouvre le flux de `subject`, laisse passer un cycle (le curseur se pose), exécute `act`, puis rend les événements `lock` reçus. */
  async function observe(subject: string, act: () => Promise<void>, settleMs = 350): Promise<StreamEvent[]> {
    const got: StreamEvent[] = [];
    const sub = stream(subject).stream(org, subject).subscribe((e) => got.push(e));
    await wait(150);
    await act();
    await wait(settleMs);
    sub.unsubscribe();
    return got.filter((e) => e.type === 'lock');
  }

  beforeAll(async () => {
    testDb = await createTestDb('athena_test_lockstream');
    db = new Db(testDb.pool);
    const registry = new FieldTypeRegistry();
    const trackers = new TrackerService(db, registry);
    artifacts = new ArtifactService(db, trackers, registry);
    locks = new TicketLockService(db);
    await db.tx(org, async (c) => {
      await c.query("insert into organization (id, key, name) values ($1,'lck','lck')", [org]);
      for (const [subject, name] of [['u-alice', 'Alice Martin'], ['u-bob', 'Bob Durand'], ['u-pm', 'Paul Manager'], ['u-admin', 'Ada Admin']]) {
        await c.query('insert into user_account (organization_id, subject, username, display_name) values ($1,$2,$2,$3)', [org, subject, name]);
      }
    });
    await trackers.createProject(org, 'LCK', 'Verrous', admin);
    await trackers.createTracker(org, bugTemplate('LCK'), admin);
    await trackers.createTracker(org, { ...bugTemplate('LCK', 'SEC'), name: 'Secrets' }, admin);
  }, 60_000);
  afterAll(async () => { await testDb?.drop(); });

  it('dit la prise et le rendu : clé, projet, titulaire nommé, depuis quand, jusqu’à quand ; jamais de valeur de champ', async () => {
    const k = await key();
    const got = await observe('u-bob', async () => { await locks.acquire(org, 'LCK', k, alice); await locks.release(org, 'LCK', k, alice); });
    expect(got.map((e) => e.data['event'])).toEqual(['taken', 'released']);
    expect(got[0]!.data).toMatchObject({ key: k, project: 'LCK', holder: 'u-alice', holderName: 'Alice Martin' });
    expect(typeof got[0]!.data['since']).toBe('string');
    expect(typeof got[0]!.data['expiresAt']).toBe('string');
    expect(JSON.stringify(got)).not.toContain('Cible'); // le titre du ticket n'est jamais diffusé
  });

  it('dit la reprise de force en nommant l’ancien titulaire', async () => {
    const k = await key();
    await locks.acquire(org, 'LCK', k, alice);
    const got = await observe('u-bob', async () => { await locks.takeover(org, 'LCK', k, pm); });
    expect(got).toHaveLength(1);
    expect(got[0]!.data).toMatchObject({ event: 'taken_over', key: k, holder: 'u-pm', holderName: 'Paul Manager', previousHolder: 'u-alice', previousHolderName: 'Alice Martin' });
  });

  it('dit l’expiration d’un verrou resté sans renouvellement, une seule fois, sans passage du worker', async () => {
    const k = await key();
    await locks.acquire(org, 'LCK', k, alice);
    const got = await observe('u-bob', async () => {
      await testDb.exec("update artifact_lock set expires_at = now() - interval '1 second' where artifact_id = (select id from artifact where key = $1)", [k]);
    }, 500);
    expect(got.map((e) => e.data['event'])).toEqual(['expired']);
    expect(got[0]!.data).toMatchObject({ key: k, holder: 'u-alice', holderName: 'Alice Martin' });
    expect(await locks.get(org, 'LCK', k, bob)).toBeNull();
  });

  it('n’émet pas ce qui a eu lieu avant l’ouverture du flux', async () => {
    const k = await key();
    await locks.acquire(org, 'LCK', k, alice);
    await wait(30);
    const got = await observe('u-bob', async () => undefined, 300);
    expect(got).toEqual([]);
  });

  it('ne dit rien d’un ticket que la personne n’a pas le droit de lire (liste d’ayants droit), et le dit à qui y a droit', async () => {
    const secret = (await artifacts.create(org, 'LCK', 'SEC', { title: 'Secret', severity: 'mineure' }, admin)).key;
    await new AccessService(db).set(org, 'LCK', { tracker: 'SEC', members: ['u-alice', 'u-pm'] }, admin);
    const seen: Record<string, StreamEvent[]> = { 'u-bob': [], 'u-pm': [] };
    const subs = Object.keys(seen).map((who) => stream(who).stream(org, who).subscribe((e) => { if (e.type === 'lock') seen[who]!.push(e); }));
    await wait(150);
    await locks.acquire(org, 'LCK', secret, alice);
    await wait(400);
    for (const sub of subs) sub.unsubscribe();
    expect(seen['u-bob']).toEqual([]);
    expect(seen['u-pm']!.map((e) => e.data['key'])).toEqual([secret]);
  });
});
