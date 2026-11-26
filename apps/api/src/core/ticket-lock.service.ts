import type { PoolClient } from 'pg';
import { Db, type Actor } from './db';
import { notFound } from './errors';
import { activeLock, LOCK_TTL_SECONDS, lockedError, purgeOldLockEvents, toLockView, type LockView } from './ticket-lock';
import { audit } from './tracker.service';

interface Target { id: string; key: string; projectId: string }
type LockEventType = 'taken' | 'released' | 'expired' | 'taken_over';

/**
 * Prise, renouvellement, rendu, lecture et reprise forcée du verrou d'édition d'un ticket (L24b, D-39). Chaque opération verrouille d'abord la ligne du ticket
 * (`for update`), comme le font les écritures : une prise et une écriture ne se croisent jamais. Les événements vont dans `artifact_lock_event`, qui alimente
 * le flux en direct. Le droit de reprise (chef du projet, administrateur) est vérifié par l'appelant (contrôleur).
 */
export class TicketLockService {
  constructor(private readonly db: Db) {}

  /** Verrou courant d'un ticket, ou `null` (aucun verrou, ou verrou échu). */
  async get(organizationId: string, projectKey: string, key: string, viewer: Actor): Promise<LockView | null> {
    return this.db.tx(organizationId, async (c) => {
      const target = await this.target(c, projectKey, key, false);
      const row = await activeLock(c, target.id);
      return row ? toLockView(row, viewer.id) : null;
    });
  }

  /**
   * Prend le verrou, ou le renouvelle quand la personne le tient déjà (même réponse, pas de nouvel événement). Refusé (`locked`) quand une autre personne
   * le tient. Un verrou échu est remplacé, et son expiration est dite par un événement `expired` avant la prise.
   */
  async acquire(organizationId: string, projectKey: string, key: string, actor: Actor): Promise<LockView> {
    return this.db.tx(organizationId, async (c) => {
      const target = await this.target(c, projectKey, key, true);
      await this.dropExpired(c, organizationId, target);
      const current = await activeLock(c, target.id);
      if (current && current.holder !== actor.id) throw lockedError({ key: target.key, holder: current.holder, holderName: current.holder_name, since: current.since.toISOString(), expiresAt: current.expires_at.toISOString() });
      if (current) await this.renew(c, target);
      else await this.create(c, organizationId, target, actor);
      return this.mine(c, target, actor);
    });
  }

  /** Rend le verrou. Idempotent : sans verrou (ou échu), rien à rendre. Le verrou d'une autre personne ne se rend pas (reprise forcée). */
  async release(organizationId: string, projectKey: string, key: string, actor: Actor): Promise<void> {
    await this.db.tx(organizationId, async (c) => {
      const target = await this.target(c, projectKey, key, true);
      await this.dropExpired(c, organizationId, target);
      const current = await activeLock(c, target.id);
      if (!current) return;
      if (current.holder !== actor.id) throw lockedError({ key: target.key, holder: current.holder, holderName: current.holder_name, since: current.since.toISOString(), expiresAt: current.expires_at.toISOString() });
      await c.query('delete from artifact_lock where artifact_id = $1', [target.id]);
      await this.event(c, organizationId, target, 'released', actor.id, { since: current.since, expiresAt: current.expires_at });
    });
  }

  /**
   * Reprise forcée : la personne qui reprend devient titulaire, l'ancien titulaire perd le verrou (événement `taken_over` qui le nomme) et l'audit
   * garde qui a repris à qui. Sans verrou d'une autre personne, c'est une prise ordinaire (rien n'est repris, rien n'est journalisé).
   */
  async takeover(organizationId: string, projectKey: string, key: string, actor: Actor): Promise<{ lock: LockView; previousHolder: string | null }> {
    return this.db.tx(organizationId, async (c) => {
      const target = await this.target(c, projectKey, key, true);
      await this.dropExpired(c, organizationId, target);
      const current = await activeLock(c, target.id);
      if (!current || current.holder === actor.id) {
        if (current) await this.renew(c, target);
        else await this.create(c, organizationId, target, actor);
        return { lock: await this.mine(c, target, actor), previousHolder: null };
      }
      await c.query(
        `update artifact_lock set holder = $2, since = now(), renewed_at = now(), expires_at = now() + make_interval(secs => $3) where artifact_id = $1`,
        [target.id, actor.id, LOCK_TTL_SECONDS]);
      await this.event(c, organizationId, target, 'taken_over', actor.id, { previousHolder: current.holder });
      await audit(c, organizationId, actor, 'artifact.lock.takeover', `artifact:${target.key}`, { previousHolder: current.holder, since: current.since.toISOString() });
      return { lock: await this.mine(c, target, actor), previousHolder: current.holder };
    });
  }

  private async create(c: PoolClient, organizationId: string, target: Target, actor: Actor): Promise<void> {
    await c.query(
      `insert into artifact_lock (artifact_id, organization_id, project_id, holder, expires_at) values ($1,$2,$3,$4, now() + make_interval(secs => $5))`,
      [target.id, organizationId, target.projectId, actor.id, LOCK_TTL_SECONDS]);
    await this.event(c, organizationId, target, 'taken', actor.id);
  }

  private async renew(c: PoolClient, target: Target): Promise<void> {
    await c.query('update artifact_lock set renewed_at = now(), expires_at = now() + make_interval(secs => $2) where artifact_id = $1', [target.id, LOCK_TTL_SECONDS]);
  }

  private async mine(c: PoolClient, target: Target, actor: Actor): Promise<LockView> {
    return toLockView((await activeLock(c, target.id))!, actor.id);
  }

  /** Ligne du ticket (verrouillée `for update` quand une écriture de verrou suit). Un ticket illisible pour la personne est introuvable, comme partout. */
  private async target(c: PoolClient, projectKey: string, key: string, lock: boolean): Promise<Target> {
    const row = (await c.query(
      `select a.id, a.key, a.project_id from artifact a join project p on p.id = a.project_id
        where p.key = $1 and a.id = resolve_artifact(p.id, $2) ${lock ? 'for update of a' : ''}`, [projectKey, key])).rows[0];
    if (!row) throw notFound(`Ticket ${key}`);
    return { id: row.id as string, key: row.key as string, projectId: row.project_id as string };
  }

  /** Remplace un verrou échu : il disparaît, et son expiration est dite (une seule fois, la ligne est supprimée). */
  private async dropExpired(c: PoolClient, organizationId: string, target: Target): Promise<void> {
    const gone = (await c.query('delete from artifact_lock where artifact_id = $1 and expires_at <= now() returning holder, since, expires_at', [target.id])).rows[0];
    if (gone) await this.event(c, organizationId, target, 'expired', gone.holder as string, { since: gone.since as Date, expiresAt: gone.expires_at as Date });
  }

  private async event(c: PoolClient, organizationId: string, target: Target, type: LockEventType, holder: string, extra: { previousHolder?: string; since?: Date; expiresAt?: Date } = {}): Promise<void> {
    // `since` et `expires_at` : ceux du verrou concerné (pour une prise, ceux de la ligne qui vient d'être écrite).
    const row = type === 'taken' || type === 'taken_over'
      ? (await c.query('select since, expires_at from artifact_lock where artifact_id = $1', [target.id])).rows[0] as { since: Date; expires_at: Date }
      : { since: extra.since ?? null, expires_at: extra.expiresAt ?? null };
    await c.query(
      `insert into artifact_lock_event (organization_id, artifact_id, project_id, type, holder, previous_holder, since, expires_at) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [organizationId, target.id, target.projectId, type, holder, extra.previousHolder ?? null, row.since, row.expires_at]);
    await purgeOldLockEvents(c); // la purge ne dépend pas d'un flux ouvert : chaque changement de verrou retire les événements de plus de 24 h
  }
}
