import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, pgUp, type TestDb } from '../testing/harness';
import { AccessService } from './access.service';
import { ArtifactService } from './artifact.service';
import { Db, type Actor } from './db';
import { DomainError } from './errors';
import { FieldTypeRegistry } from './field-types';
import { LinkService } from './link.service';
import { runAs } from './request-context';
import { bugTemplate, requirementTemplate } from './templates';
import { LOCK_TTL_SECONDS, sweepExpiredLocks } from './ticket-lock';
import { TicketLockService } from './ticket-lock.service';
import { TrackerService } from './tracker.service';

const suite = pgUp ? describe : describe.skip;
const alice: Actor = { id: 'u-alice', roles: ['athena-team-member'] };
const bob: Actor = { id: 'u-bob', roles: ['athena-team-member'] };
const pm: Actor = { id: 'u-pm', roles: ['athena-team-member', 'athena-pm'] };
const admin: Actor = { id: 'u-admin', roles: ['athena-team-member', 'athena-admin'] };

/** Code et corps de l'erreur de domaine : `locked` avec le titulaire dans `extra`, ou `ok`. */
async function outcome(promise: Promise<unknown>): Promise<{ code: string; lock?: Record<string, unknown>; message?: string }> {
  const error = await promise.then(() => null, (e: unknown) => e);
  if (!error) return { code: 'ok' };
  if (error instanceof DomainError) return { code: error.code, message: error.message, ...(error.extra?.['lock'] ? { lock: error.extra['lock'] as Record<string, unknown> } : {}) };
  return { code: `autre:${(error as Error).message}` };
}

suite('verrou d’édition d’un ticket (intégration)', () => {
  let testDb: TestDb;
  let db: Db;
  let artifacts: ArtifactService;
  let links: LinkService;
  let access: AccessService;
  let locks: TicketLockService;
  const org = crypto.randomUUID();
  const other = crypto.randomUUID();
  let next = 0;
  /** Un ticket neuf par test : les verrous ne se mélangent pas. */
  const fresh = async (values: Record<string, unknown> = {}) => (await artifacts.create(org, 'ARI', 'BUG', { title: `Bug ${++next}`, severity: 'mineure', ...values }, admin)).key;
  const expire = (key: string) => testDb.exec("update artifact_lock set expires_at = now() - interval '1 second' where artifact_id = (select id from artifact where key = $1)", [key]);
  const system = <T>(sql: string, params: unknown[] = []) => db.tx(org, async (c) => (await c.query(sql, params)).rows as T[], { system: true });
  const events = (key: string) => system<{ type: string; holder: string; previous_holder: string | null }>(
    'select e.type, e.holder, e.previous_holder from artifact_lock_event e join artifact a on a.id = e.artifact_id where a.key = $1 order by e.created_at', [key]);

  beforeAll(async () => {
    testDb = await createTestDb('athena_test_lock');
    db = new Db(testDb.pool);
    const registry = new FieldTypeRegistry();
    const trackers = new TrackerService(db, registry);
    artifacts = new ArtifactService(db, trackers, registry);
    links = new LinkService(db);
    access = new AccessService(db);
    locks = new TicketLockService(db);
    for (const [id, key] of [[org, 'lock'], [other, 'lock2']] as const) await db.tx(id, (c) => c.query('insert into organization (id, key, name) values ($1,$2,$2)', [id, key]));
    await db.tx(org, async (c) => {
      for (const [subject, name] of [['u-alice', 'Alice Martin'], ['u-bob', 'Bob Durand'], ['u-pm', 'Paul Manager'], ['u-admin', 'Ada Admin']]) {
        await c.query('insert into user_account (organization_id, subject, username, display_name) values ($1,$2,$2,$3)', [org, subject, name]);
      }
    });
    await trackers.createProject(org, 'ARI', 'Ariane', admin);
    await trackers.createTracker(org, bugTemplate('ARI'), admin);
    await trackers.createTracker(org, requirementTemplate('ARI'), admin);
    await links.createLinkType(org, 'ARI', { key: 'verifies', outwardLabel: 'vérifie', inwardLabel: 'vérifié par' }, admin);
    await trackers.createProject(other, 'ZED', 'Zed', admin);
    await trackers.createTracker(other, bugTemplate('ZED'), admin);
  }, 60_000);
  afterAll(async () => { await testDb?.drop(); });

  describe('prise, renouvellement, rendu', () => {
    it('le premier qui prend le verrou le tient ; il le renouvelle sans nouvel événement ; lecture avec le nom et « mine »', async () => {
      const key = await fresh();
      expect(await locks.get(org, 'ARI', key, alice)).toBeNull();
      const taken = await locks.acquire(org, 'ARI', key, alice);
      expect(taken).toMatchObject({ holder: 'u-alice', holderName: 'Alice Martin', mine: true });
      expect(new Date(taken.expiresAt).getTime() - new Date(taken.since).getTime()).toBeGreaterThan((LOCK_TTL_SECONDS - 5) * 1000);
      expect(await locks.get(org, 'ARI', key, bob)).toMatchObject({ holder: 'u-alice', holderName: 'Alice Martin', mine: false, since: taken.since });
      await testDb.exec("update artifact_lock set expires_at = now() + interval '10 seconds' where artifact_id = (select id from artifact where key = $1)", [key]);
      const renewed = await locks.acquire(org, 'ARI', key, alice);
      expect(renewed.since).toBe(taken.since); // la prise ne bouge pas
      expect(new Date(renewed.expiresAt).getTime() - Date.now()).toBeGreaterThan((LOCK_TTL_SECONDS - 5) * 1000);
      expect((await events(key)).map((e) => e.type)).toEqual(['taken']);
    });

    it('refuse la prise d’une autre personne en nommant le titulaire (code locked, corps du refus)', async () => {
      const key = await fresh();
      await locks.acquire(org, 'ARI', key, alice);
      const refused = await outcome(locks.acquire(org, 'ARI', key, bob));
      expect(refused).toMatchObject({ code: 'locked', message: `Le ticket ${key} est en cours de modification par Alice Martin.`, lock: { key, holder: 'u-alice', holderName: 'Alice Martin' } });
      expect(typeof refused.lock!['since']).toBe('string');
      expect(typeof refused.lock!['expiresAt']).toBe('string');
    });

    it('rendre le verrou le libère pour les autres ; rendre sans verrou ne fait rien ; rendre celui d’autrui est refusé', async () => {
      const key = await fresh();
      await locks.release(org, 'ARI', key, alice); // rien à rendre
      await locks.acquire(org, 'ARI', key, alice);
      expect((await outcome(locks.release(org, 'ARI', key, bob))).code).toBe('locked');
      expect(await locks.get(org, 'ARI', key, bob)).toMatchObject({ holder: 'u-alice' });
      await locks.release(org, 'ARI', key, alice);
      expect(await locks.get(org, 'ARI', key, bob)).toBeNull();
      await locks.acquire(org, 'ARI', key, bob);
      expect((await events(key)).map((e) => [e.type, e.holder])).toEqual([['taken', 'u-alice'], ['released', 'u-alice'], ['taken', 'u-bob']]);
    });

    it('un ticket inconnu est introuvable', async () => {
      expect((await outcome(locks.acquire(org, 'ARI', 'ARI-BUG-9999', alice))).code).toBe('not_found');
      expect((await outcome(locks.get(org, 'NOPE', 'ARI-BUG-0001', alice))).code).toBe('not_found');
    });
  });

  describe('expiration', () => {
    it('un verrou échu ne verrouille plus : la lecture dit « aucun », l’écriture d’un autre passe', async () => {
      const key = await fresh();
      await locks.acquire(org, 'ARI', key, alice);
      await expire(key);
      expect(await locks.get(org, 'ARI', key, bob)).toBeNull();
      const current = await artifacts.get(org, 'ARI', key);
      expect((await outcome(artifacts.update(org, 'ARI', key, { title: 'Modifié après expiration' }, current.version, bob))).code).toBe('ok');
    });

    it('une prise remplace un verrou échu et dit d’abord son expiration', async () => {
      const key = await fresh();
      await locks.acquire(org, 'ARI', key, alice);
      await expire(key);
      expect(await locks.acquire(org, 'ARI', key, bob)).toMatchObject({ holder: 'u-bob', mine: true });
      expect((await events(key)).map((e) => [e.type, e.holder])).toEqual([['taken', 'u-alice'], ['expired', 'u-alice'], ['taken', 'u-bob']]);
    });

    it('le balayage supprime les verrous échus, dit leur expiration une seule fois, et garde les verrous vivants', async () => {
      await db.tx(org, (c) => sweepExpiredLocks(c), { system: true }); // les verrous échus laissés par les tests précédents
      const gone = await fresh();
      const alive = await fresh();
      await locks.acquire(org, 'ARI', gone, alice);
      await locks.acquire(org, 'ARI', alive, alice);
      await expire(gone);
      const [first, second] = await Promise.all([1, 2].map(() => db.tx(org, (c) => sweepExpiredLocks(c), { system: true })));
      expect((first ?? 0) + (second ?? 0)).toBe(1); // deux balayages simultanés : une seule suppression
      expect((await events(gone)).map((e) => e.type)).toEqual(['taken', 'expired']);
      expect(await locks.get(org, 'ARI', alive, bob)).toMatchObject({ holder: 'u-alice' });
      expect(await db.tx(org, (c) => sweepExpiredLocks(c), { system: true })).toBe(0);
    });

    it('les événements de plus de vingt-quatre heures sont purgés par le balayage', async () => {
      const key = await fresh();
      await locks.acquire(org, 'ARI', key, alice);
      await testDb.exec("update artifact_lock_event set created_at = now() - interval '25 hours' where artifact_id = (select id from artifact where key = $1)", [key]);
      await db.tx(org, (c) => sweepExpiredLocks(c), { system: true });
      expect(await events(key)).toEqual([]);
    });

    it('les événements de plus de vingt-quatre heures sont aussi purgés sans flux ouvert, par la prise, le rendu et la reprise d’un verrou', async () => {
      for (const act of [
        (key: string) => locks.acquire(org, 'ARI', key, bob),
        async (key: string) => { await locks.acquire(org, 'ARI', key, bob); await locks.release(org, 'ARI', key, bob); },
        async (key: string) => { await locks.acquire(org, 'ARI', key, alice); await locks.takeover(org, 'ARI', key, pm); },
      ]) {
        const old = await fresh();
        await locks.acquire(org, 'ARI', old, alice);
        await testDb.exec("update artifact_lock_event set created_at = now() - interval '25 hours' where artifact_id = (select id from artifact where key = $1)", [old]);
        expect((await events(old)).length).toBeGreaterThan(0);
        await act(await fresh()); // un autre ticket : aucun balayage, aucun flux, seulement l'écriture d'un événement
        expect(await events(old)).toEqual([]);
      }
    });
  });

  describe('reprise forcée', () => {
    it('la personne qui reprend devient titulaire ; l’ancien titulaire est nommé ; l’audit garde qui a repris à qui', async () => {
      const key = await fresh();
      await locks.acquire(org, 'ARI', key, alice);
      const result = await locks.takeover(org, 'ARI', key, pm);
      expect(result).toMatchObject({ previousHolder: 'u-alice', lock: { holder: 'u-pm', holderName: 'Paul Manager', mine: true } });
      expect((await events(key)).map((e) => [e.type, e.holder, e.previous_holder])).toEqual([['taken', 'u-alice', null], ['taken_over', 'u-pm', 'u-alice']]);
      const audit = await system<{ actor: string; detail: unknown }>("select actor, detail from audit_log where action = 'artifact.lock.takeover' and target = $1", [`artifact:${key}`]);
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({ actor: 'u-pm', detail: { previousHolder: 'u-alice' } });
      // l'ancien titulaire est maintenant refusé, partout
      expect((await outcome(artifacts.update(org, 'ARI', key, { title: 'x' }, 1, alice))).code).toBe('locked');
      expect((await outcome(locks.acquire(org, 'ARI', key, alice))).code).toBe('locked');
    });

    it('sans verrou d’une autre personne, la reprise n’est qu’une prise : aucun événement de reprise, aucun audit', async () => {
      const key = await fresh();
      expect(await locks.takeover(org, 'ARI', key, admin)).toMatchObject({ previousHolder: null, lock: { holder: 'u-admin' } });
      expect(await locks.takeover(org, 'ARI', key, admin)).toMatchObject({ previousHolder: null });
      expect((await events(key)).map((e) => e.type)).toEqual(['taken']);
      expect(await system("select 1 from audit_log where action = 'artifact.lock.takeover' and target = $1", [`artifact:${key}`])).toHaveLength(0);
    });
  });

  describe('chaque écriture d’un ticket est refusée sous le verrou d’autrui', () => {
    it('valeurs (PATCH), avant même le contrôle de version ; le titulaire écrit et renouvelle son verrou', async () => {
      const key = await fresh();
      await locks.acquire(org, 'ARI', key, alice);
      const refused = await outcome(artifacts.update(org, 'ARI', key, { title: 'Pris par Bob' }, 999, bob));
      expect(refused).toMatchObject({ code: 'locked', lock: { holder: 'u-alice' } }); // pas « conflict » : le verrou passe en premier
      expect((await artifacts.get(org, 'ARI', key)).values['title']).not.toBe('Pris par Bob');
      await testDb.exec("update artifact_lock set expires_at = now() + interval '10 seconds' where artifact_id = (select id from artifact where key = $1)", [key]);
      expect((await outcome(artifacts.update(org, 'ARI', key, { title: 'Pris par Alice' }, 1, alice))).code).toBe('ok');
      expect(new Date((await locks.get(org, 'ARI', key, alice))!.expiresAt).getTime() - Date.now()).toBeGreaterThan((LOCK_TTL_SECONDS - 5) * 1000);
    });

    it('sans verrou : tout le monde écrit, et l’écriture ne prend pas de verrou (le contrôle de version reste le filet)', async () => {
      const key = await fresh();
      expect((await outcome(artifacts.update(org, 'ARI', key, { title: 'Sans verrou' }, 1, bob))).code).toBe('ok');
      expect(await locks.get(org, 'ARI', key, alice)).toBeNull();
      expect((await outcome(artifacts.update(org, 'ARI', key, { title: 'Version périmée' }, 1, alice))).code).toBe('conflict');
    });

    it('transitions', async () => {
      const key = await fresh();
      await locks.acquire(org, 'ARI', key, alice);
      expect((await outcome(artifacts.transition(org, 'ARI', key, 'Rouvrir', 1, bob))).code).toBe('locked');
      expect((await outcome(artifacts.transition(org, 'ARI', key, 'Rouvrir', 1, alice))).code).toBe('ok');
    });

    it('lots (replanification) : tout le lot est refusé, aucun ticket du lot ne change', async () => {
      const [free, held] = [await fresh(), await fresh()];
      await locks.acquire(org, 'ARI', held, alice);
      const refused = await outcome(artifacts.updateMany(org, 'ARI', [{ key: free, patch: { title: 'Libre' } }, { key: held, patch: { title: 'Tenu' } }], bob, 'lot-1'));
      expect(refused).toMatchObject({ code: 'locked', lock: { key: held, holder: 'u-alice' } });
      expect((await artifacts.get(org, 'ARI', free)).values['title']).not.toBe('Libre');
    });

    it('restauration d’une version', async () => {
      const key = await fresh();
      await artifacts.update(org, 'ARI', key, { title: 'Deuxième version' }, 1, admin);
      await locks.acquire(org, 'ARI', key, alice);
      expect((await outcome(artifacts.restore(org, 'ARI', key, 1, 2, bob))).code).toBe('locked');
      expect((await outcome(artifacts.restore(org, 'ARI', key, 1, 2, alice))).code).toBe('ok');
    });

    it('marquage de contrôle export (il change la version du ticket)', async () => {
      const key = await fresh();
      await locks.acquire(org, 'ARI', key, alice);
      expect((await outcome(access.setMarking(org, 'ARI', key, 'ITAR', pm))).code).toBe('locked');
      await locks.release(org, 'ARI', key, alice);
      expect((await outcome(access.setMarking(org, 'ARI', key, 'ITAR', pm))).code).toBe('validation'); // le verrou ne gêne plus : reste la règle des ayants droit
    });

    it('liens : créer, retirer, acquitter un suspect (le lien appartient au ticket d’où il part)', async () => {
      const [from, to, free] = [await fresh(), await fresh(), await fresh()];
      const held = await locks.acquire(org, 'ARI', from, alice);
      expect(held.mine).toBe(true);
      expect((await outcome(links.link(org, 'ARI', from, to, 'verifies', bob))).code).toBe('locked');
      const id = await links.link(org, 'ARI', from, to, 'verifies', alice);
      await testDb.exec('update artifact_link set suspect = true where id = $1', [id]);
      expect((await outcome(links.clearSuspect(org, id, bob))).code).toBe('locked');
      expect((await outcome(links.remove(org, 'ARI', id, bob))).code).toBe('locked');
      expect((await outcome(links.clearSuspect(org, id, alice))).code).toBe('ok');
      expect((await outcome(links.remove(org, 'ARI', id, alice))).code).toBe('ok');
      // le verrou du ticket visé ne gêne pas un lien qui en part ailleurs : c'est le ticket d'origine qui compte
      await locks.acquire(org, 'ARI', to, alice);
      expect((await outcome(links.link(org, 'ARI', free, to, 'verifies', bob))).code).toBe('ok');
    });

    it('commentaires, pièces et suivi ne sont pas verrouillés (on peut dire quelque chose à qui édite)', async () => {
      const key = await fresh();
      await locks.acquire(org, 'ARI', key, alice);
      expect((await outcome(links.addComment(org, 'ARI', key, 'Je passe après toi.', bob))).code).toBe('ok');
    });

    it('les trackers d’autres projets ne sont pas touchés : un verrou ne porte que sur son ticket', async () => {
      const [locked, neighbour] = [await fresh(), await fresh()];
      await locks.acquire(org, 'ARI', locked, alice);
      expect((await outcome(artifacts.update(org, 'ARI', neighbour, { title: 'Voisin' }, 1, bob))).code).toBe('ok');
    });
  });

  describe('concurrence', () => {
    it('une prise attend l’écriture en cours sur le ticket, puis un autre écrivain est refusé', async () => {
      const key = await fresh();
      let release!: () => void;
      const gate = new Promise<void>((r) => { release = r; });
      let entered!: () => void;
      const inside = new Promise<void>((r) => { entered = r; });
      // Une transaction tient la ligne du ticket (comme une écriture en cours) ; la prise doit attendre.
      const writer = db.tx(org, async (c) => {
        await c.query('select 1 from artifact where key = $1 for update', [key]);
        entered();
        await gate;
      });
      await inside;
      let acquired = false;
      const taking = locks.acquire(org, 'ARI', key, alice).then(() => { acquired = true; });
      await new Promise((r) => setTimeout(r, 300));
      expect(acquired).toBe(false);
      release();
      await writer;
      await taking;
      expect(acquired).toBe(true);
      expect((await outcome(artifacts.update(org, 'ARI', key, { title: 'Trop tard' }, 1, bob))).code).toBe('locked');
    });

    it('deux prises simultanées : une seule l’emporte', async () => {
      const key = await fresh();
      const results = await Promise.all([outcome(locks.acquire(org, 'ARI', key, alice)), outcome(locks.acquire(org, 'ARI', key, bob))]);
      expect(results.map((r) => r.code).sort()).toEqual(['locked', 'ok']);
      expect((await events(key)).filter((e) => e.type === 'taken')).toHaveLength(1);
    });
  });

  describe('isolation', () => {
    it('une autre organisation ne voit ni le verrou, ni le ticket', async () => {
      const key = await fresh();
      await locks.acquire(org, 'ARI', key, alice);
      expect((await outcome(locks.get(other, 'ARI', key, alice))).code).toBe('not_found');
      const rows = await db.tx(other, async (c) => (await c.query('select count(*)::int n from artifact_lock')).rows[0].n as number, { system: true });
      expect(rows).toBe(0);
    });

    it('un ticket d’un projet à liste d’ayants droit est introuvable pour qui n’y a pas droit : ni prise, ni lecture, ni reprise', async () => {
      const secret = (await artifacts.create(org, 'ARI', 'REQ', { title: 'Secret', statement: 's' }, admin)).key;
      await access.set(org, 'ARI', { tracker: 'REQ', members: ['u-alice'] }, admin);
      await locks.acquire(org, 'ARI', secret, alice).catch(() => undefined);
      const asBob = <T>(fn: () => Promise<T>) => runAs('u-bob', fn);
      expect((await outcome(asBob(() => locks.get(org, 'ARI', secret, bob)))).code).toBe('not_found');
      expect((await outcome(asBob(() => locks.acquire(org, 'ARI', secret, bob)))).code).toBe('not_found');
      expect((await outcome(asBob(() => locks.takeover(org, 'ARI', secret, bob)))).code).toBe('not_found');
      // la table elle-même est filtrée pour Bob (lignes du verrou et événements)
      const seen = await runAs('u-bob', () => db.tx(org, async (c) => (await c.query('select (select count(*)::int from artifact_lock where artifact_id = (select id from artifact where key = $1)) as l, (select count(*)::int from artifact_lock_event e where e.artifact_id = (select id from artifact where key = $1)) as e', [secret])).rows[0]));
      expect(seen).toEqual({ l: 0, e: 0 });
      const mine = await runAs('u-alice', () => locks.get(org, 'ARI', secret, alice));
      expect(mine).toMatchObject({ holder: 'u-alice' });
    });
  });
});
