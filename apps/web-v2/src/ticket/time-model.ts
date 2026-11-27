import type { Field } from '@athena/web-core';
import { canReadField } from './model';

/**
 * Le temps d'un ticket : le temps passé (`Worklog_forTicket`, en minutes entières, une personne, un jour) et les deux nombres que la
 * fiche porte elle-même, l'estimé et le reste (champs de rôle sémantique `estimate` et `remaining`). Fonctions pures.
 */

export interface WorklogEntry {
  id: string;
  /** Identifiant de compte de la personne qui a travaillé. */
  subject: string;
  person: string;
  /** Jour travaillé, `AAAA-MM-JJ`. */
  day: string;
  minutes: number;
  comment: string;
}

export interface Worklog {
  rows: WorklogEntry[];
  totalMinutes: number;
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

export function parseWorklog(raw: unknown): Worklog {
  const body =
    typeof raw === 'object' && raw !== null
      ? (raw as { rows?: unknown })
      : ({} as { rows?: unknown });
  const rows = (Array.isArray(body.rows) ? body.rows : []).flatMap((item): WorklogEntry[] => {
    if (typeof item !== 'object' || item === null) return [];
    const row = item as Record<string, unknown>;
    const minutes = row.minutes;
    if (typeof row.id !== 'string' || row.id === '') return [];
    if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 0) return [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text(row.day))) return [];
    return [
      {
        id: row.id,
        subject: text(row.subject),
        person: text(row.person) || text(row.subject),
        day: text(row.day),
        minutes,
        comment: text(row.comment),
      },
    ];
  });
  // le total est celui des lignes lues : il ne peut pas dire autre chose que ce qui est listé
  return { rows, totalMinutes: rows.reduce((sum, row) => sum + row.minutes, 0) };
}

export interface PersonTotal {
  subject: string;
  person: string;
  minutes: number;
}

/** Le temps passé par personne, de la plus chargée à la moins chargée (à égalité, par nom). */
export function totalsByPerson(rows: readonly WorklogEntry[]): PersonTotal[] {
  const totals = new Map<string, PersonTotal>();
  for (const row of rows) {
    const current = totals.get(row.subject);
    if (current) current.minutes += row.minutes;
    else
      totals.set(row.subject, { subject: row.subject, person: row.person, minutes: row.minutes });
  }
  return [...totals.values()].sort(
    (a, b) => b.minutes - a.minutes || a.person.localeCompare(b.person, 'fr'),
  );
}

/** Les saisies que cette personne peut retirer : les siennes, ou toutes pour l'administrateur (règle du serveur). */
export const canRemoveEntry = (
  entry: Pick<WorklogEntry, 'subject'>,
  userId: string,
  roles: readonly string[],
): boolean => entry.subject === userId || roles.includes('athena-admin');

export interface FigureField {
  /** Libellé du champ du tracker (« Points », « Reste à faire (jours) ») : il porte l'unité, que l'API ne donne pas ailleurs. */
  label: string;
  /** Valeur lue dans la fiche ; `null` quand le champ est vide ou n'est pas un nombre. */
  value: number | null;
}

/**
 * Le nombre d'un champ de rôle sémantique (`estimate`, `remaining`) : `undefined` quand le tracker n'a pas ce champ ou que la personne ne
 * peut pas le lire. L'API ne donne pas l'unité de l'estimé (des points dans les gabarits agiles, des jours ailleurs) : on affiche le
 * nombre tel qu'il est écrit, avec le libellé du champ.
 */
export function figureOf(
  fields: readonly Pick<Field, 'key' | 'label' | 'semanticRole' | 'readRoles'>[],
  values: Record<string, unknown>,
  role: 'estimate' | 'remaining',
  roles: readonly string[],
): FigureField | undefined {
  const field = fields.find((f) => f.semanticRole === role);
  if (!field) return undefined;
  if (!canReadField(field, roles)) return undefined;
  const raw = values[field.key];
  const value =
    typeof raw === 'number' && Number.isFinite(raw)
      ? raw
      : typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw))
        ? Number(raw)
        : null;
  return { label: field.label, value };
}
