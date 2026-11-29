import { MAX_DAY_MINUTES, parseDuration } from '@athena/web-core';

/**
 * Le modèle de la page Mon travail (L38) : la feuille de temps hebdomadaire (saisie au clavier en h:mm, soumission) et les
 * liens suspects qui concernent la personne, plus la redirection d'accueil d'après la préférence « home ». Fonctions pures,
 * sans rendu ni appel.
 *
 * Sources (API figée) : `GET /v1/search?q=…&limit=…` (mes tickets ouverts, compte des liens suspects), `Worklog_forTicket`
 * par ticket (les saisies de la semaine), `Worklog_add` / `Worklog_remove` (soumission), `GET /v1/ppm-settings` (durée de la
 * journée), `GET /v1/me/preferences` (`home`, lu par le fournisseur de préférences).
 */

/** Jours ouvrés affichés : lundi à vendredi. */
export const SHEET_DAY_COUNT = 5;
/** Tickets proposés en lignes de la feuille : mes tickets ouverts. */
export const SHEET_TICKET_LIMIT = 12;
/** Requête de mes tickets ouverts (comme la carte « Mes tickets » par défaut). */
export const MY_TICKETS_QUERY = 'assignee = currentUser() AND category != done';
/** Requête des liens suspects qui me concernent : un lien suspect sur un ticket dont je suis responsable. */
export const SUSPECT_QUERY = 'suspect() AND assignee = currentUser()';

/** Adresse de la recherche complète des liens suspects qui me concernent (« Revoir »). */
export const suspectHrefOf = (): string => `/recherche?atql=${encodeURIComponent(SUSPECT_QUERY)}`;

// ---------------------------------------------------------------------------------------------------------------------------------
// Semaine et durées

/** `AAAA-MM-JJ` du jour, en UTC. */
export function todayISO(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/** Les cinq jours ouvrés (lundi à vendredi) de la semaine qui contient `nowMs`, en `AAAA-MM-JJ` (UTC). */
export function weekDaysOf(nowMs: number): string[] {
  const now = new Date(nowMs);
  const mondayOffset = (now.getUTCDay() + 6) % 7; // lundi = 0
  const monday = nowMs - mondayOffset * 86_400_000;
  return Array.from({ length: SHEET_DAY_COUNT }, (_, i) => todayISO(monday + i * 86_400_000));
}

/** « 8:36 », « 28:30 » : la durée affichée dans les cases de la feuille (h:mm, minutes sur deux chiffres). */
export function formatHM(totalMinutes: number): string {
  const total = Math.max(0, Math.round(totalMinutes));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Lit une durée saisie au clavier dans une case : « 2:00 », « 1h48 », « 45 min »… (les formes de `parseDuration`). Renvoie
 * les minutes, ou `null` si le texte n'est pas une durée valide (case vide comprise : `null` aussi, une case vide n'est pas une
 * erreur, elle vide la saisie).
 */
export function parseCell(text: string): number | null {
  if (text.trim() === '') return null;
  const minutes = parseDuration(text);
  if (minutes === null || minutes < 0 || minutes > MAX_DAY_MINUTES) return null;
  return minutes;
}

/** Vrai si le texte d'une case est non vide et illisible comme durée. */
export const isInvalidCell = (text: string): boolean =>
  text.trim() !== '' && parseCell(text) === null;

// ---------------------------------------------------------------------------------------------------------------------------------
// La feuille de temps

/** Une saisie de temps passé lue (`Worklog_forTicket`) : id, jour `AAAA-MM-JJ`, minutes. */
export interface SheetEntry {
  id: string;
  subject: string;
  day: string;
  minutes: number;
}

/** Une ligne de la feuille : un de mes tickets, avec mes saisies de la semaine. */
export interface SheetRow {
  project: string;
  key: string;
  title: string;
  entries: SheetEntry[];
}

/** La feuille : les lignes et les cinq jours de la semaine courante. */
export interface Sheet {
  rows: SheetRow[];
  days: string[];
}

/** Le projet d'un ticket lu par la recherche : le champ `project`, sinon le préfixe de la clé. */
export function projectOfHit(hit: { project?: string; key: string }): string {
  return hit.project ?? hit.key.split('-')[0] ?? '';
}

/** Les saisies de la personne dans une ligne (les autres personnes ne sont pas sur sa feuille). */
export function myEntriesOf(
  entries: readonly SheetEntry[],
  mySubject: string | undefined,
): SheetEntry[] {
  if (!mySubject) return [];
  return entries.filter((e) => e.subject === mySubject);
}

/** Les minutes d'une case : la somme de mes saisies de ce jour (plusieurs saisies par jour sont possibles). */
export function cellMinutesOf(row: SheetRow, day: string): number {
  return row.entries.filter((e) => e.day === day).reduce((sum, e) => sum + e.minutes, 0);
}

/** Le total d'une ligne sur les jours affichés. */
export function rowTotalOf(row: SheetRow, days: readonly string[]): number {
  return days.reduce((sum, day) => sum + cellMinutesOf(row, day), 0);
}

/** Le total d'un jour sur toutes les lignes. */
export function dayTotalOf(rows: readonly SheetRow[], day: string): number {
  return rows.reduce((sum, row) => sum + cellMinutesOf(row, day), 0);
}

/** Le total de la semaine. */
export function grandTotalOf(rows: readonly SheetRow[], days: readonly string[]): number {
  return days.reduce((sum, day) => sum + dayTotalOf(rows, day), 0);
}

/** Une case modifiée : les saisies à retirer, et la durée à écrire (`null` : vider la case). */
export interface CellChange {
  project: string;
  key: string;
  day: string;
  removeIds: string[];
  minutes: number | null;
}

/**
 * Les changements à soumettre : pour chaque case dont la valeur diffère de la feuille lue, les ids de mes saisies de ce jour
 * à retirer et la nouvelle durée (`null` quand la case est vidée). `draft` : texte des cases, clé `« clé ticket>|« jour »`.
 */
export function changesOf(
  sheet: Sheet,
  draft: Readonly<Record<string, string>>,
): { changes: CellChange[]; invalid: string[] } {
  const changes: CellChange[] = [];
  const invalid: string[] = [];
  for (const row of sheet.rows) {
    for (const day of sheet.days) {
      const id = `${row.key}|${day}`;
      if (!(id in draft)) continue;
      const text = draft[id] ?? '';
      if (isInvalidCell(text)) {
        invalid.push(id);
        continue;
      }
      const minutes = parseCell(text);
      const before = cellMinutesOf(row, day);
      const after = minutes ?? 0;
      // rien à changer quand la durée ne bouge pas (les saisies ont au moins 1 minute : avant = 0 ⟺ aucune saisie)
      if (after === before) continue;
      changes.push({
        project: row.project,
        key: row.key,
        day,
        removeIds: row.entries.filter((e) => e.day === day).map((e) => e.id),
        minutes,
      });
    }
  }
  return { changes, invalid };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Lectures de l'API (formes lues, pures)

/** `GET /v1/ppm-settings` : la durée de la journée ouvrée sert à l'en-tête de la feuille (« journée de 7 h 48 »). */
export function readPpmSettings(raw: unknown): { workdayMinutes: number } | null {
  if (!raw || typeof raw !== 'object') return null;
  const minutes = (raw as Record<string, unknown>)['workdayMinutes'];
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 1) return null;
  return { workdayMinutes: Math.min(MAX_DAY_MINUTES, Math.round(minutes)) };
}

/** Le total d'une recherche (`GET /v1/search`) : le nombre de résultats, ou `null` si la réponse est illisible. */
export function readSearchTotal(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object') return null;
  const total = (raw as Record<string, unknown>)['total'];
  return typeof total === 'number' && Number.isFinite(total) ? total : null;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Accueil : la préférence « projet comme accueil »

/**
 * La redirection d'arrivée : `/` ouvre `/projets` quand la préférence « accueil » vaut `projects` et que la page a été chargée
 * depuis l'extérieur (connexion, adresse sans chemin — navigation `navigate` ou `redirect`) directement sur la racine.
 * Un rechargement ou un retour arrière ne redirige pas, et un clic sur « Mon travail » dans le rail (navigation interne, la
 * page a été chargée ailleurs) ouvre toujours `/` (D-04). `initialPath` est l'adresse du document au chargement.
 */
export function homeRedirectTarget(input: {
  initialPath: string;
  basename: string;
  navType: string;
  home: string | null;
}): '/projets' | null {
  const { initialPath, basename, navType, home } = input;
  if (home !== 'projects') return null;
  if (navType !== 'navigate' && navType !== 'redirect') return null;
  const base = basename.replace(/\/+$/, '');
  const rest = base && initialPath.startsWith(base) ? initialPath.slice(base.length) : initialPath;
  if (rest !== '' && rest !== '/') return null;
  return '/projets';
}
