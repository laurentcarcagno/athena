import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ArtifactService } from '../core/artifact.service';
import { Db, type Actor } from '../core/db';
import { DomainError } from '../core/errors';
import { FieldTypeRegistry } from '../core/field-types';
import { LinkService } from '../core/link.service';
import { TrackerService } from '../core/tracker.service';
import { createTestDb, pgUp, type TestDb } from '../testing/harness';
import { BoardService } from './board.service';
import { SprintService } from './sprint.service';

const suite = pgUp ? describe : describe.skip;
const admin: Actor = { id: 'u-admin', roles: ['athena-team-member', 'athena-admin'] };
const user: Actor = { id: 'u1', roles: ['athena-team-member'] };

async function code(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(() => null, (e: unknown) => e);
  return error instanceof DomainError ? `${error.code}:${error.message} ${error.details.join(' ')}` : `autre:${(error as Error)?.message}`;
}

suite('boards et sprints (intégration)', () => {
  let testDb: TestDb;
  let artifacts: ArtifactService;
  let boards: BoardService;
  let sprints: SprintService;
  const org = crypto.randomUUID();
  const dayOffset = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    testDb = await createTestDb('athena_test_agile');
    const db = new Db(testDb.pool);
    const registry = new FieldTypeRegistry();
    const trackers = new TrackerService(db, registry);
    artifacts = new ArtifactService(db, trackers, registry);
    boards = new BoardService(db, trackers, artifacts);
    sprints = new SprintService(db);
    await db.tx(org, (c) => c.query('insert into organization (id, key, name) values ($1,$2,$2)', [org, 'agile']));
    await trackers.createProject(org, 'ARI', 'Ariane', admin);
    await trackers.createTracker(org, {
      projectKey: 'ARI', key: 'STORY', name: 'Stories',
      fields: [
        { key: 'title', label: 'Titre', type: 'text', required: true, semanticRole: 'title' },
        { key: 'assignee', label: 'Responsable', type: 'user', semanticRole: 'assignee' },
        { key: 'points', label: 'Points', type: 'number', semanticRole: 'estimate' },
        { key: 'prio', label: 'Urgence', type: 'select', config: { options: ['basse', 'haute'] }, semanticRole: 'priority' },
        { key: 'due', label: 'Échéance', type: 'date', semanticRole: 'due_date' },
      ],
      statuses: [
        { key: 'todo', name: 'À faire', category: 'todo' },
        { key: 'doing', name: 'En cours', category: 'in_progress' },
        { key: 'review', name: 'En revue', category: 'in_progress' },
        { key: 'done', name: 'Terminé', category: 'done' },
      ],
      transitions: [
        { name: 'Démarrer', from: 'todo', to: 'doing' },
        { name: 'Revue', from: 'doing', to: 'review' },
        { name: 'Terminer', from: 'review', to: 'done', conditions: [{ type: 'role', roles: ['athena-admin'] }] },
        { name: 'Reprendre', from: null, to: 'todo' },
      ],
    }, admin);
    for (const [title, points] of [['A', 5], ['B', 3], ['C', 2], ['D', 8]] as const) {
      await artifacts.create(org, 'ARI', 'STORY', { title, points, assignee: 'u1' }, admin);
    }
    await boards.create(org, 'ARI', {
      key: 'kanban', name: 'Kanban', trackerKeys: ['STORY'],
      columns: [
        { name: 'À faire', statuses: ['todo'] },
        { name: 'En cours', statuses: ['doing'], wipLimit: 2 },
        { name: 'Revue', statuses: ['review'] },
        { name: 'Terminé', statuses: ['done'] },
      ],
    }, admin);
  });
  afterAll(async () => { await testDb?.drop(); });

  it('valide la définition du board', async () => {
    const base = { key: 'b2', name: 'x', trackerKeys: ['STORY'] };
    expect(await code(boards.create(org, 'ARI', { ...base, columns: [{ name: 'a', statuses: ['todo'] }, { name: 'b', statuses: ['todo'] }] }, admin))).toMatch(/validation.*deux colonnes/);
    expect(await code(boards.create(org, 'ARI', { ...base, columns: [{ name: 'a', statuses: ['inconnu'] }] }, admin))).toMatch(/validation.*inconnus/);
    expect(await code(boards.create(org, 'ARI', { ...base, columns: [{ name: 'a', statuses: ['todo'], wipLimit: 0 }] }, admin))).toMatch(/WIP/);
  });

  it('affiche les cartes par colonne avec titre et responsable', async () => {
    const view = await boards.view(org, 'ARI', 'kanban');
    expect(view.columns.map((c) => c.count)).toEqual([4, 0, 0, 0]);
    expect(view.trackers).toEqual(['STORY']);
    expect(view.columns.map((c) => c.creatable)).toEqual([true, false, false, false]); // seule « À faire » porte le statut initial
    expect(view.columns[0]!.cards[0]).toMatchObject({ key: 'ARI-STORY-0001', title: 'A', assignee: 'u1', status: 'todo' });
  });

  it('masque titre et responsable à lecture restreinte aux lecteurs sans le rôle', async () => {
    await testDb.exec("update field_definition set read_roles = '{hr}' where key = 'assignee'");
    const dev = await boards.view(org, 'ARI', 'kanban', ['athena-team-member']);
    expect(dev.columns[0]!.cards[0]).toMatchObject({ title: 'A', assignee: null });
    const hr = await boards.view(org, 'ARI', 'kanban', ['athena-team-member', 'hr']);
    expect(hr.columns[0]!.cards[0]).toMatchObject({ assignee: 'u1' });
    expect((await boards.view(org, 'ARI', 'kanban', ['athena-admin'])).columns[0]!.cards[0]).toMatchObject({ assignee: 'u1' });
    await testDb.exec("update field_definition set read_roles = '{hr}' where key = 'title'");
    expect((await boards.view(org, 'ARI', 'kanban', ['athena-team-member'])).columns[0]!.cards[0]).toMatchObject({ title: 'ARI-STORY-0001' });
    await testDb.exec("update field_definition set read_roles = null where key in ('title', 'assignee')");
  });

  it('enrichit la carte : type, priorité, échéance, responsable lisible, blocage par un ticket non terminé (T-0114)', async () => {
    await new Db(testDb.pool).tx(org, (c) => c.query("insert into user_account (organization_id, subject, username, display_name, email) values ($1, 'u1', 'ulysse', 'Ulysse Dev', null)", [org]));
    const a3 = await artifacts.get(org, 'ARI', 'ARI-STORY-0003');
    await artifacts.update(org, 'ARI', 'ARI-STORY-0003', { prio: 'haute', due: '2026-12-01' }, a3.version, admin);
    await new LinkService(new Db(testDb.pool)).link(org, 'ARI', 'ARI-STORY-0004', 'ARI-STORY-0003', 'blocks', admin);
    const cards = (await boards.view(org, 'ARI', 'kanban', ['athena-team-member'])).columns[0]!.cards;
    expect(cards.find((c) => c.key === 'ARI-STORY-0003')).toMatchObject({
      trackerName: 'Stories', assigneeName: 'Ulysse Dev', priority: 'haute', priorityLabel: 'Urgence', due: '2026-12-01', blocked: true,
    });
    expect(cards.find((c) => c.key === 'ARI-STORY-0004')).toMatchObject({ priority: null, due: null, blocked: false }); // il bloque, il n'est pas bloqué
  });

  it('enrichit la carte (L31) : points, bloqueur nommé, lien suspect, merge request et branche avec pipeline ; colonne : statuts et teinte', async () => {
    const db = new Db(testDb.pool);
    // merge request et branche liées à ARI-STORY-0002 (webhooks GitLab -> table code_ref)
    await db.tx(org, (c) => c.query(
      `insert into code_ref (organization_id, artifact_id, kind, ref, title, url, state, pipeline)
       select $1::uuid, a.id, 'branch', 'feature/ari-story-0002', 'branche', '', '', 'success' from artifact a where a.key = 'ARI-STORY-0002'
       union all
       select $1::uuid, a.id, 'mr', '412', 'MR de démonstration', '', 'opened', 'failed' from artifact a where a.key = 'ARI-STORY-0002'`,
      [org],
    ));
    // lien suspect entrant sur ARI-STORY-0002 (un champ a changé côté source, lien non revu) — type « relates », pas « blocks »
    await db.tx(org, (c) => c.query(
      `with ty as (insert into link_type (organization_id, project_id, key, outward_label, inward_label) values ($1::uuid, null, 'relates', 'lié à', 'lié à') returning id)
       insert into artifact_link (organization_id, from_artifact_id, to_artifact_id, link_type_id, suspect)
       select $1::uuid, f.id, t.id, ty.id, true from artifact f, artifact t, ty
       where f.key = 'ARI-STORY-0004' and t.key = 'ARI-STORY-0002'`,
      [org],
    ));
    const view = await boards.view(org, 'ARI', 'kanban', ['athena-team-member']);
    // la colonne porte ses statuts et la teinte du premier statut coloré
    expect(view.columns[0]).toMatchObject({ name: 'À faire', statuses: ['todo'], wipLimit: null, color: null });
    const cards = view.columns[0]!.cards;
    const c2 = cards.find((c) => c.key === 'ARI-STORY-0002')!;
    expect(c2).toMatchObject({
      estimate: '3', estimateLabel: 'Points', blocked: false, blockedBy: null,
      suspect: true, mr: { ref: '412', state: 'opened', pipeline: 'failed' },
      branch: { ref: 'feature/ari-story-0002', pipeline: 'success' },
    });
    // la carte bloquée nomme son bloqueur (ARI-STORY-0004 bloque ARI-STORY-0003, posés dans le test précédent)
    const c3 = cards.find((c) => c.key === 'ARI-STORY-0003')!;
    expect(c3.blocked).toBe(true);
    expect(c3.blockedBy).toBe('ARI-STORY-0004');
    expect(c3.suspect).toBe(false);
    expect(c3.mr).toBeNull();
    // nettoyage pour ne pas polluer les autres tests
    await db.tx(org, (c) => c.query(
      `delete from artifact_link where suspect and to_artifact_id = (select id from artifact where key = 'ARI-STORY-0002')`,
    ));
    await db.tx(org, (c) => c.query(`delete from code_ref where artifact_id = (select id from artifact where key = 'ARI-STORY-0002')`));
  });

  it('déplace une carte via les transitions du workflow et applique la limite WIP', async () => {
    const m1 = await boards.moveCard(org, 'ARI', 'kanban', 'ARI-STORY-0001', 'En cours', 1, user);
    expect(m1.status).toBe('doing');
    await boards.moveCard(org, 'ARI', 'kanban', 'ARI-STORY-0002', 'En cours', 1, user);
    expect(await code(boards.moveCard(org, 'ARI', 'kanban', 'ARI-STORY-0003', 'En cours', 1, user))).toMatch(/conflict.*WIP/);
    expect(await code(boards.moveCard(org, 'ARI', 'kanban', 'ARI-STORY-0003', 'Terminé', 1, user))).toMatch(/conflict.*Aucune transition/);
    expect((await boards.moveCard(org, 'ARI', 'kanban', 'ARI-STORY-0001', 'En cours', 2, user)).status).toBe('doing'); // déjà dans la colonne : sans effet
    const view = await boards.view(org, 'ARI', 'kanban');
    expect(view.columns.map((c) => c.count)).toEqual([2, 2, 0, 0]);
    expect(view.columns[1]!.overLimit).toBe(false);
  });

  it('respecte les conditions de rôle du workflow au déplacement', async () => {
    await boards.moveCard(org, 'ARI', 'kanban', 'ARI-STORY-0001', 'Revue', 2, user);
    expect(await code(boards.moveCard(org, 'ARI', 'kanban', 'ARI-STORY-0001', 'Terminé', 3, user))).toMatch(/forbidden/);
    expect((await boards.moveCard(org, 'ARI', 'kanban', 'ARI-STORY-0001', 'Terminé', 3, admin)).status).toBe('done');
    expect(await code(boards.moveCard(org, 'ARI', 'kanban', 'ARI-STORY-0001', 'Inconnue', 4, admin))).toMatch(/not_found/);
  });

  it('gère le cycle de vie du sprint et refuse les conflits', async () => {
    const id = await sprints.create(org, 'ARI', { name: 'Sprint 1', goal: 'MVP', startsOn: dayOffset(-3), endsOn: dayOffset(3) }, admin);
    expect(await code(sprints.start(org, id, admin))).toMatch(/validation.*vide/);
    for (const k of ['ARI-STORY-0001', 'ARI-STORY-0002', 'ARI-STORY-0003']) await sprints.addItem(org, id, k, 'ARI', admin);
    const other = await sprints.create(org, 'ARI', { name: 'Sprint 2', startsOn: dayOffset(4), endsOn: dayOffset(10) }, admin);
    expect(await code(sprints.addItem(org, other, 'ARI-STORY-0002', 'ARI', admin))).toMatch(/conflict.*déjà dans le sprint « Sprint 1 »/);
    await sprints.start(org, id, admin);
    expect(await code(sprints.start(org, other, admin).then(() => sprints.start(org, other, admin)))).toMatch(/conflict|validation/);
    const view = await sprints.get(org, id);
    expect(view).toMatchObject({ state: 'active', totalPoints: 10, donePoints: 5 });
  });

  it('reconstitue le burndown depuis les révisions antidatées', async () => {
    const [sprint] = (await testDb.pool.query('select 1')).rows; // pool applicatif sans org : aucune donnée visible
    void sprint;
    const id = (await new Db(testDb.pool).tx(org, (c) => c.query("select id from sprint where name = 'Sprint 1'"))).rows[0].id as string;
    // Antidate : créations il y a 3 jours, ARI-STORY-0001 terminé il y a 1 jour.
    await testDb.exec("update artifact_revision set created_at = now() - interval '3 days'");
    await testDb.exec(
      "update artifact_revision r set created_at = now() - interval '1 day' from artifact a where a.id = r.artifact_id and a.key = 'ARI-STORY-0001' and (r.snapshot ->> 'status') = 'done'",
    );
    const points = await sprints.burndown(org, id);
    expect(points.length).toBeGreaterThanOrEqual(5);
    expect(points[0]).toMatchObject({ date: dayOffset(-3), remaining: 10, ideal: 10 });
    const doneDay = points.find((p) => p.date === dayOffset(-1))!;
    expect(doneDay.remaining).toBe(5);
    expect(points.find((p) => p.date === dayOffset(-2))!.remaining).toBeGreaterThanOrEqual(5);
    expect(points[points.length - 1]!.ideal).toBeLessThan(points[0]!.ideal);
  });

  it('clôt le sprint : le terminé reste, le reste retourne au backlog', async () => {
    const id = (await new Db(testDb.pool).tx(org, (c) => c.query("select id from sprint where name = 'Sprint 1'"))).rows[0].id as string;
    const result = await sprints.close(org, id, admin);
    expect(result).toEqual({ completed: 1, returned: ['ARI-STORY-0002', 'ARI-STORY-0003'] });
    expect(await code(sprints.close(org, id, admin))).toMatch(/conflict/);
    const other = (await new Db(testDb.pool).tx(org, (c) => c.query("select id from sprint where name = 'Sprint 2'"))).rows[0].id as string;
    await sprints.addItem(org, other, 'ARI-STORY-0002', 'ARI', admin); // à nouveau disponible
  });

  it('donne le sprint non clos d’un ticket (en-tête de la fiche), sinon null', async () => {
    expect(await sprints.ofItem(org, 'ARI', 'ARI-STORY-0002')).toMatchObject({ name: 'Sprint 2', state: 'planned' });
    expect(await sprints.ofItem(org, 'ARI', 'ARI-STORY-0001')).toBeNull(); // seulement dans « Sprint 1 », clos
    expect(await code(sprints.ofItem(org, 'ARI', 'ARI-STORY-9999'))).toMatch(/not_found|introuvable|Artefact/i);
  });

  it('expose le board d’un tracker (clé ~TRACKER) : une colonne par statut, sans stockage, déplacement par workflow', async () => {
    const view = await boards.view(org, 'ARI', '~STORY');
    expect(view).toMatchObject({ key: '~STORY', name: 'Stories', unmapped: 0 });
    expect(view.columns.map((c) => c.name)).toEqual(['À faire', 'En cours', 'En revue', 'Terminé']);
    expect(view.columns.every((c) => c.wipLimit === null && !c.overLimit)).toBe(true);
    expect(view.columns.reduce((n, c) => n + c.count, 0)).toBe(4); // les quatre stories, tous statuts confondus
    const todo = view.columns[0]!.cards[0]!;
    const moved = await boards.moveCard(org, 'ARI', '~STORY', todo.key, 'En cours', todo.version, user);
    expect(moved.status).toBe('doing');
    expect((await boards.view(org, 'ARI', '~STORY')).columns[1]!.cards.map((c) => c.key)).toContain(todo.key);
    expect(await code(boards.moveCard(org, 'ARI', '~STORY', todo.key, 'Terminé', moved.version, user))).toMatch(/conflict.*Aucune transition/);
    expect(await code(boards.view(org, 'ARI', '~NOPE'))).toMatch(/not_found/);
    expect((await boards.list(org, 'ARI')).map((b) => b.key)).toEqual(['kanban']); // le board virtuel n'est pas listé
  });
});
