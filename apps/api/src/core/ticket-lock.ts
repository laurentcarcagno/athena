import type { PoolClient } from 'pg';
import type { Actor } from './db';
import { DomainError } from './errors';

/**
 * Verrou d'édition d'un ticket (lot L24b, D-39). Le premier qui modifie un ticket en prend le verrou ; tant qu'il est tenu, toute écriture d'une autre
 * personne sur ce ticket est refusée par le serveur, quelle que soit sa source. Ce module porte les règles que tous les chemins d'écriture partagent :
 * la durée, la forme du refus et le contrôle `guardTicketWrite`, appelé dans la transaction de chaque écriture couverte. Le service (prise, rendu, reprise)
 * est dans `ticket-lock.service.ts`.
 */

/** Expiration sans renouvellement : cinq minutes (décision de l'utilisateur, 2026-11-26). */
export const LOCK_TTL_SECONDS = 300;

export interface LockView {
  /** Identifiant de compte du titulaire. */
  holder: string;
  /** Nom affiché du titulaire (l'identifiant quand le compte est inconnu). */
  holderName: string;
  /** Instant de la prise (il ne bouge pas aux renouvellements). */
  since: string;
  /** Instant d'expiration si rien ne renouvelle le verrou. */
  expiresAt: string;
  /** Vrai quand la personne qui lit est le titulaire. */
  mine: boolean;
}

/** Ce que le refus (HTTP 423) dit du verrou : jamais de valeur de champ, seulement qui tient le ticket. */
export interface LockInfo { key: string; holder: string; holderName: string; since: string; expiresAt: string }

export function lockedError(info: LockInfo): DomainError {
  return new DomainError(`Le ticket ${info.key} est en cours de modification par ${info.holderName}.`, 'locked', [], { lock: info });
}

/** Ce que le refus dit à un système externe (webhook entrant, route publique) : le ticket et l'échéance, jamais l'identifiant ni le nom de la personne. */
export interface PublicLockInfo { key: string; expiresAt: string }

/** Version publique d'un refus `locked` : sans titulaire (l'expéditeur n'est pas une personne du projet), pour qu'il sache seulement quand renvoyer. */
export function publicLockedError(error: DomainError): DomainError {
  const lock = error.extra?.['lock'] as LockInfo | undefined;
  if (!lock) return error;
  return new DomainError(`Le ticket ${lock.key} est en cours de modification.`, 'locked', [], { lock: { key: lock.key, expiresAt: lock.expiresAt } satisfies PublicLockInfo });
}

interface ActiveRow { holder: string; holder_name: string; since: Date; expires_at: Date }

/** Verrou non échu d'un ticket, avec le nom affiché du titulaire (aucune ligne : pas de verrou, ou verrou échu). */
export async function activeLock(c: PoolClient, artifactId: string): Promise<ActiveRow | undefined> {
  return (await c.query(
    `select l.holder, coalesce(u.display_name, l.holder) as holder_name, l.since, l.expires_at
       from artifact_lock l left join user_account u on u.organization_id = l.organization_id and u.subject = l.holder
      where l.artifact_id = $1 and l.expires_at > now()`, [artifactId])).rows[0] as ActiveRow | undefined;
}

export const toLockView = (row: ActiveRow, viewer: string): LockView => ({
  holder: row.holder, holderName: row.holder_name, since: row.since.toISOString(), expiresAt: row.expires_at.toISOString(), mine: row.holder === viewer,
});

/**
 * Contrôle d'une écriture sur un ticket existant, dans la transaction de l'écriture. Refuse (`locked`, 423) quand une autre personne tient un verrou non échu ;
 * quand le titulaire écrit, le verrou est renouvelé (cinq minutes de plus). Sans verrou, l'écriture passe et ne prend aucun verrou : seule la prise explicite
 * (`PUT …/lock`) en pose un, et le contrôle de version reste le filet de toute écriture.
 *
 * La ligne du ticket est verrouillée en lecture partagée avant le contrôle : une prise concurrente (qui la verrouille en écriture) attend la fin de
 * cette écriture, ou la fait attendre, donc aucune écriture ne passe entre la prise et son contrôle. Sans effet quand l'appelant tient déjà `for update`.
 */
export async function guardTicketWrite(c: PoolClient, artifactId: string, key: string, actor: Actor): Promise<void> {
  await c.query('select 1 from artifact where id = $1 for share', [artifactId]);
  const lock = await activeLock(c, artifactId);
  if (!lock) return;
  if (lock.holder !== actor.id) throw lockedError({ key, holder: lock.holder, holderName: lock.holder_name, since: lock.since.toISOString(), expiresAt: lock.expires_at.toISOString() });
  await c.query(
    'update artifact_lock set renewed_at = now(), expires_at = now() + make_interval(secs => $2) where artifact_id = $1',
    [artifactId, LOCK_TTL_SECONDS]);
}

/**
 * Supprime les verrous échus et écrit leur événement `expired` (une ligne par verrou, donc une seule fois même si plusieurs appelants balaient en même
 * temps). Retire aussi les événements de plus de vingt-quatre heures. À appeler en contexte système (le balayage ne dépend pas des droits de qui l'appelle).
 */
export async function sweepExpiredLocks(c: PoolClient): Promise<number> {
  const expired = (await c.query(
    `with gone as (delete from artifact_lock where expires_at <= now() returning artifact_id, organization_id, project_id, holder, since, expires_at)
     insert into artifact_lock_event (organization_id, artifact_id, project_id, type, holder, since, expires_at)
     select organization_id, artifact_id, project_id, 'expired', holder, since, expires_at from gone`)).rowCount ?? 0;
  await purgeOldLockEvents(c);
  return expired;
}

/**
 * Retire les événements de verrou de plus de vingt-quatre heures (ils n'alimentent que le flux en direct). Appelé par le balayage du flux et par toute
 * écriture d'un événement (prise, rendu, expiration, reprise), pour que la purge ne dépende pas d'un flux ouvert. Dans le contexte d'une organisation,
 * seules ses lignes sont visibles (RLS) ; le balayage, en contexte système, purge toutes les organisations.
 */
export async function purgeOldLockEvents(c: PoolClient): Promise<void> {
  await c.query("delete from artifact_lock_event where created_at < now() - interval '24 hours'");
}
