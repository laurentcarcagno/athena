/**
 * Le modèle des écrans Charge et Capacité (`/charge`, `/capacite`, lot L59, phase I, motifs M-Temps et
 * M-Synthèse) : fonctions pures, sans rendu ni appel d'API. Lectures : `GET /v1/teams`, `GET /v1/teams/{key}`,
 * `GET /v1/teams/{key}/load` (charge des équipes), `GET /v1/capacity?from&to&granularity&team` (capacité par
 * personne et par équipe, disponibilités et absences déduites), `GET/POST/DELETE /v1/capacity/availability`,
 * `GET/POST/DELETE /v1/capacity/absences`, `GET /v1/users`, `GET /v1/projects` et
 * `GET/POST/DELETE /v1/projects/{p}/allocations` (allocations en ETP, parsées par `reports/charge-model`, L52).
 * Les écritures des équipes (`POST/PATCH/DELETE /v1/teams…`, `PUT/DELETE …/members/{subject}`) sont réservées
 * à admin et pmo, comme l'API.
 */

import { parseDuration } from '@athena/web-core';
import { paramOf, withParam } from '../portfolio/portfolio-model';

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const bool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TEAM_KEY = /^[a-z0-9][a-z0-9-]{1,29}$/;
const PROJECT_KEY = /^[A-Z][A-Z0-9]{1,9}$/;

export { paramOf, withParam };

// — Équipes (`GET /v1/teams`, `GET /v1/teams/{key}`) ————————————————————————————

export type TeamRole = 'manager' | 'member';
const TEAM_ROLES: readonly string[] = ['manager', 'member'];

/** Une équipe de la liste : clé, nom, description, nombre de membres et managers (noms d'affichage). */
export interface TeamView {
  key: string;
  name: string;
  description: string;
  members: number;
  managers: string[];
}

/** Lit la liste des équipes ; `null` si la forme est illisible. */
export function parseTeams(raw: unknown): TeamView[] | null {
  if (!Array.isArray(raw)) return null;
  const out: TeamView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const key = str(row['key']);
    const name = str(row['name']);
    if (!key || !name) continue;
    const members = num(row['members']);
    out.push({
      key,
      name,
      description: str(row['description']) ?? '',
      members: members ?? 0,
      managers: Array.isArray(row['managers'])
        ? row['managers'].filter((m): m is string => typeof m === 'string' && m !== '')
        : [],
    });
  }
  return out;
}

/** Un membre de la fiche d'une équipe. */
export interface TeamMember {
  subject: string;
  name: string;
  role: TeamRole;
}

/** La fiche d'une équipe : clé, nom, description et membres. */
export interface TeamDetail {
  key: string;
  name: string;
  description: string;
  members: TeamMember[];
}

/** Lit la fiche d'une équipe ; `null` si la forme est illisible. */
export function parseTeamDetail(raw: unknown): TeamDetail | null {
  if (!isRecord(raw)) return null;
  const key = str(raw['key']);
  const name = str(raw['name']);
  if (!key || !name) return null;
  const members: TeamMember[] = [];
  if (Array.isArray(raw['members']))
    for (const row of raw['members']) {
      if (!isRecord(row)) continue;
      const subject = str(row['subject']);
      const role = str(row['role']);
      if (!subject || !role || !TEAM_ROLES.includes(role)) continue;
      members.push({ subject, name: str(row['name']) ?? subject, role: role as TeamRole });
    }
  return { key, name, description: str(raw['description']) ?? '', members };
}

/** Le corps de `POST /v1/teams` / `PATCH /v1/teams/{key}` ; `null` si la clé ou le nom est invalide. */
export function teamBodyOf(form: { key: string; name: string; description?: string }): {
  key: string;
  name: string;
  description: string;
} | null {
  const key = form.key.trim().toLowerCase();
  const name = form.name.trim();
  if (!TEAM_KEY.test(key) || name === '') return null;
  return { key, name, description: (form.description ?? '').trim() };
}

/** Le corps de `PUT /v1/teams/{key}/members/{subject}`. */
export function memberBodyOf(role: string): { role: TeamRole } | null {
  return TEAM_ROLES.includes(role) ? { role: role as TeamRole } : null;
}

// — Charge d'une équipe (`GET /v1/teams/{key}/load`) ———————————————————————————

/** La charge d'une personne : tickets ouverts, en retard, reste à faire et répartition par projet. */
export interface MemberLoad {
  subject: string;
  name: string;
  role: TeamRole;
  open: number;
  late: number;
  remaining: number;
  byProject: Array<{ project: string; open: number }>;
}

export interface TeamLoad {
  team: { key: string; name: string };
  members: MemberLoad[];
  totals: { open: number; late: number; remaining: number };
  average: number;
}

/** Lit la charge d'une équipe ; `null` si la forme est illisible. */
export function parseTeamLoad(raw: unknown): TeamLoad | null {
  if (!isRecord(raw) || !isRecord(raw['team'])) return null;
  const key = str(raw['team']['key']);
  const name = str(raw['team']['name']);
  if (!key || !name) return null;
  const members: MemberLoad[] = [];
  if (Array.isArray(raw['members']))
    for (const row of raw['members']) {
      if (!isRecord(row)) continue;
      const subject = str(row['subject']);
      const role = str(row['role']);
      const open = num(row['open']);
      const late = num(row['late']);
      const remaining = num(row['remaining']);
      if (
        !subject ||
        !role ||
        !TEAM_ROLES.includes(role) ||
        open === null ||
        late === null ||
        remaining === null
      )
        continue;
      const byProject: MemberLoad['byProject'] = [];
      if (Array.isArray(row['byProject']))
        for (const p of row['byProject']) {
          if (!isRecord(p)) continue;
          const project = str(p['project']);
          const count = num(p['open']);
          if (project && count !== null) byProject.push({ project, open: count });
        }
      members.push({
        subject,
        name: str(row['name']) ?? subject,
        role: role as TeamRole,
        open,
        late,
        remaining,
        byProject,
      });
    }
  const totals = isRecord(raw['totals'])
    ? {
        open: num(raw['totals']['open']) ?? 0,
        late: num(raw['totals']['late']) ?? 0,
        remaining: num(raw['totals']['remaining']) ?? 0,
      }
    : { open: 0, late: 0, remaining: 0 };
  return { team: { key, name }, members, totals, average: num(raw['average']) ?? 0 };
}

/** Le palier de charge d'une personne par rapport à la moyenne de l'équipe (règle de la v1 : au moins 1,5 fois la moyenne et 3 tickets = élevée). */
export function loadLevelOf(open: number, average: number): 'high' | 'normal' | 'none' {
  return open === 0 ? 'none' : open >= 3 && open >= average * 1.5 ? 'high' : 'normal';
}

// — Capacité (`GET /v1/capacity`) ———————————————————————————————————————————————

export type LoadLevel = 'free' | 'normal' | 'tight' | 'overload';
const LOAD_LEVELS: readonly string[] = ['free', 'normal', 'tight', 'overload'];

export interface CapacityPeriod {
  key: string;
  from: string;
  to: string;
}

export interface PersonCell {
  period: string;
  capacityMinutes: number;
  loadMinutes: number;
  level: LoadLevel;
  projects: Array<{ project: string; minutes: number }>;
}

export interface PersonCapacity {
  subject: string;
  name: string;
  teams: string[];
  cells: PersonCell[];
}

export interface TeamCell {
  period: string;
  capacityMinutes: number;
  nominativeMinutes: number;
  genericMinutes: number;
  freeMinutes: number;
  level: LoadLevel;
}

export interface TeamCapacityRow {
  team: string;
  name: string;
  cells: TeamCell[];
  /** Besoins génériques par rôle (« 0,5 ETP de thermicien ») : minutes par période. */
  needs: Array<{ roleLabel: string; minutes: number[] }>;
}

export interface Bottleneck {
  team: string;
  name: string;
  period: string;
  saturationPercent: number;
  projects: Array<{ project: string; minutes: number }>;
}

export interface CapacityView {
  granularity: 'week' | 'month';
  overloadPercent: number;
  workdayMinutes: number;
  periods: CapacityPeriod[];
  people: PersonCapacity[];
  teams: TeamCapacityRow[];
  bottlenecks: Bottleneck[];
}

const readLevel = (v: unknown): LoadLevel =>
  LOAD_LEVELS.includes(String(v)) ? (v as LoadLevel) : 'normal';

const readProjects = (v: unknown): Array<{ project: string; minutes: number }> =>
  Array.isArray(v)
    ? v
        .filter(isRecord)
        .map((p) => ({ project: str(p['project']) ?? '', minutes: num(p['minutes']) ?? 0 }))
        .filter((p) => p.project !== '')
    : [];

/** Lit la vue de capacité ; `null` si la forme est illisible. */
export function parseCapacityView(raw: unknown): CapacityView | null {
  if (
    !isRecord(raw) ||
    !Array.isArray(raw['periods']) ||
    !Array.isArray(raw['people']) ||
    !Array.isArray(raw['teams'])
  )
    return null;
  const granularity = raw['granularity'] === 'week' ? 'week' : 'month';
  const periods: CapacityPeriod[] = raw['periods'].filter(isRecord).map((p) => ({
    key: str(p['key']) ?? '',
    from: str(p['from']) ?? '',
    to: str(p['to']) ?? '',
  }));
  const people: PersonCapacity[] = raw['people']
    .filter(isRecord)
    .map((p) => {
      const subject = str(p['subject']);
      if (!subject) return null;
      const cells: PersonCell[] = Array.isArray(p['cells'])
        ? p['cells'].filter(isRecord).map((c) => ({
            period: str(c['period']) ?? '',
            capacityMinutes: num(c['capacityMinutes']) ?? 0,
            loadMinutes: num(c['loadMinutes']) ?? 0,
            level: readLevel(c['level']),
            projects: readProjects(c['projects']),
          }))
        : [];
      return {
        subject,
        name: str(p['name']) ?? subject,
        teams: Array.isArray(p['teams'])
          ? p['teams'].filter((t): t is string => typeof t === 'string' && t !== '')
          : [],
        cells,
      };
    })
    .filter((p): p is PersonCapacity => p !== null);
  const teams: TeamCapacityRow[] = raw['teams']
    .filter(isRecord)
    .map((t) => {
      const team = str(t['team']);
      if (!team) return null;
      const cells: TeamCell[] = Array.isArray(t['cells'])
        ? t['cells'].filter(isRecord).map((c) => ({
            period: str(c['period']) ?? '',
            capacityMinutes: num(c['capacityMinutes']) ?? 0,
            nominativeMinutes: num(c['nominativeMinutes']) ?? 0,
            genericMinutes: num(c['genericMinutes']) ?? 0,
            freeMinutes: num(c['freeMinutes']) ?? 0,
            level: readLevel(c['level']),
          }))
        : [];
      const needs: TeamCapacityRow['needs'] = Array.isArray(t['needs'])
        ? t['needs'].filter(isRecord).map((n) => ({
            roleLabel: str(n['roleLabel']) ?? '',
            minutes: Array.isArray(n['minutes'])
              ? n['minutes'].map((m) => (typeof m === 'number' && Number.isFinite(m) ? m : 0))
              : [],
          }))
        : [];
      return { team, name: str(t['name']) ?? team, cells, needs };
    })
    .filter((t): t is TeamCapacityRow => t !== null);
  const bottlenecks: Bottleneck[] = Array.isArray(raw['bottlenecks'])
    ? raw['bottlenecks'].filter(isRecord).map((b) => ({
        team: str(b['team']) ?? '',
        name: str(b['name']) ?? '',
        period: str(b['period']) ?? '',
        saturationPercent: num(b['saturationPercent']) ?? 0,
        projects: readProjects(b['projects']),
      }))
    : [];
  return {
    granularity,
    overloadPercent: num(raw['overloadPercent']) ?? 110,
    workdayMinutes: num(raw['workdayMinutes']) ?? 0,
    periods,
    people,
    teams,
    bottlenecks,
  };
}

/** La charge totale d'une cellule d'équipe : nominative + besoins génériques. */
export const teamLoadOf = (cell: TeamCell): number => cell.nominativeMinutes + cell.genericMinutes;

/** Le pourcentage de charge d'une cellule : « 83 % » dans la langue, « ∞ » si la capacité est nulle et la charge non. */
export function percentOf(load: number, capacity: number, locale: string): string {
  if (capacity > 0)
    return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(
      load / capacity,
    );
  return load > 0
    ? '∞'
    : new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(0);
}

/** Le libellé d'une période : « nov. 2026 » en mois, la clé de semaine (« 2026-W47 ») telle quelle. */
export function periodLabelOf(
  period: CapacityPeriod,
  granularity: 'week' | 'month',
  locale: string,
): string {
  if (granularity === 'month') {
    const [y, m] = period.key.split('-').map(Number);
    if (y && m && m >= 1 && m <= 12)
      return new Intl.DateTimeFormat(locale, {
        month: 'short',
        year: '2-digit',
        timeZone: 'UTC',
      }).format(new Date(Date.UTC(y, m - 1, 1)));
  }
  return period.key;
}

// — Disponibilités et absences (`/v1/capacity/availability`, `/v1/capacity/absences`) —

export interface Availability {
  id: string;
  subject: string;
  from: string;
  to: string | null;
  ratio: number;
  workdayMinutes: number | null;
}

/** Lit la liste des disponibilités ; `null` si la forme est illisible. */
export function parseAvailabilities(raw: unknown): Availability[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Availability[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const id = str(row['id']);
    const subject = str(row['subject']);
    const from = str(row['from']);
    const ratio = num(row['ratio']);
    if (!id || !subject || !from || ratio === null) continue;
    const to = str(row['to']);
    out.push({
      id,
      subject,
      from,
      to: to !== null && DAY.test(to) ? to : null,
      ratio,
      workdayMinutes: num(row['workdayMinutes']),
    });
  }
  return out;
}

export const ABSENCE_KINDS = ['leave', 'training', 'other'] as const;
export type AbsenceKind = (typeof ABSENCE_KINDS)[number];

export interface Absence {
  id: string;
  subject: string;
  from: string;
  to: string;
  halfDay: boolean;
  kind: string | null;
}

/** Lit la liste des absences ; `null` si la forme est illisible. */
export function parseAbsences(raw: unknown): Absence[] | null {
  if (!Array.isArray(raw)) return null;
  const out: Absence[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const id = str(row['id']);
    const subject = str(row['subject']);
    const from = str(row['from']);
    const to = str(row['to']);
    if (!id || !subject || !from || !to) continue;
    out.push({
      id,
      subject,
      from,
      to,
      halfDay: bool(row['halfDay']) ?? false,
      kind: str(row['kind']),
    });
  }
  return out;
}

/** Le corps de `POST /v1/capacity/availability` ; `null` si un champ est invalide. `ratioPercent` en pour cent, `workday` en « 7 h 48 » (vide = journée de l'organisation). */
export function availabilityBodyOf(form: {
  subject: string;
  from: string;
  to: string;
  ratioPercent: string;
  workday: string;
}): {
  subject: string;
  from: string;
  to: string | null;
  ratio: number;
  workdayMinutes: number | null;
} | null {
  const subject = form.subject.trim();
  if (!subject || !DAY.test(form.from)) return null;
  const to = form.to.trim();
  if (to !== '' && (!DAY.test(to) || to < form.from)) return null;
  const ratio = Number(form.ratioPercent);
  if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 100) return null;
  let workdayMinutes: number | null = null;
  if (form.workday.trim() !== '') {
    workdayMinutes = parseDuration(form.workday);
    if (workdayMinutes === null) return null;
  }
  return {
    subject,
    from: form.from,
    to: to === '' ? null : to,
    ratio: ratio / 100,
    workdayMinutes,
  };
}

/** Le corps de `POST /v1/capacity/absences` ; `null` si un champ est invalide (une demi-journée tient sur un seul jour, comme l'API). */
export function absenceBodyOf(form: {
  subject: string;
  from: string;
  to: string;
  halfDay: boolean;
  kind: string;
}): { subject: string; from: string; to: string; kind: AbsenceKind; halfDay: boolean } | null {
  const subject = form.subject.trim();
  if (!subject || !DAY.test(form.from)) return null;
  const to = form.halfDay ? form.from : form.to.trim();
  if (!DAY.test(to) || to < form.from) return null;
  if (form.halfDay && form.from !== to) return null;
  if (!ABSENCE_KINDS.includes(form.kind as AbsenceKind)) return null;
  return { subject, from: form.from, to, kind: form.kind as AbsenceKind, halfDay: form.halfDay };
}

/** Le corps de `POST /v1/projects/{p}/allocations` ; `null` si un champ est invalide. `ftePercent` en pour cent, personne **ou** équipe + rôle. */
export function allocationBodyOf(form: {
  project: string;
  subject: string;
  team: string;
  roleLabel: string;
  from: string;
  to: string;
  ftePercent: string;
}):
  | { project: string; from: string; to: string | null; fte: number; subject: string }
  | {
      project: string;
      from: string;
      to: string | null;
      fte: number;
      team: string;
      roleLabel: string;
    }
  | null {
  const project = form.project.trim().toUpperCase();
  if (!PROJECT_KEY.test(project) || !DAY.test(form.from)) return null;
  const to = form.to.trim();
  if (to !== '' && (!DAY.test(to) || to < form.from)) return null;
  const fte = Number(form.ftePercent);
  if (!Number.isFinite(fte) || fte <= 0 || fte > 2000) return null;
  const base = { project, from: form.from, to: to === '' ? null : to, fte: fte / 100 };
  const subject = form.subject.trim();
  if (subject !== '') return { ...base, subject };
  const team = form.team.trim().toLowerCase();
  const roleLabel = form.roleLabel.trim();
  if (!TEAM_KEY.test(team) || roleLabel === '') return null;
  return { ...base, team, roleLabel };
}

// — Paramètres de l'adresse —————————————————————————————————————————————————————

/** Les onglets de la page Capacité dans l'adresse : `?onglet=capacite` (défaut) et `?onglet=equipes`. */
export const CAPACITE_ONGLETS = ['capacite', 'equipes'] as const;
export type CapaciteOnglet = (typeof CAPACITE_ONGLETS)[number];

/** L'onglet de la page Capacité lu dans l'adresse ; toute valeur illisible retombe sur l'onglet capacité. */
export function ongletOf(search: string): CapaciteOnglet {
  const value = paramOf(search, 'onglet');
  return value === 'equipes' ? 'equipes' : 'capacite';
}

/** L'équipe choisie dans l'adresse (`?equipe=`) ; `null` si absente ou vide. */
export const equipeOf = (search: string): string | null => paramOf(search, 'equipe');
/** La personne dont on lit disponibilités et absences (`?personne=`, soi par défaut) ; `null` si absente. */
export const personneOf = (search: string): string | null => paramOf(search, 'personne');
/** Le projet dont on lit les allocations (`?projet=`) ; `null` si absent. */
export const projetOf = (search: string): string | null => paramOf(search, 'projet');

/** La granularité lue dans l'adresse (`?granularite=mois|semaine`, défaut `mois`) ; l'API reçoit `month|week`. */
export function granulariteOf(search: string): 'month' | 'week' {
  return paramOf(search, 'granularite') === 'semaine' ? 'week' : 'month';
}

/** L'adresse avec `?granularite=` pour l'API (`mois` est retiré : c'est le défaut). */
export function granulariteParamOf(granularity: 'month' | 'week'): string | null {
  return granularity === 'week' ? 'semaine' : null;
}

/**
 * La fenêtre de lecture de la capacité lue dans l'adresse (`?du=AAAA-MM-JJ&au=…`) : par défaut le premier jour
 * du mois courant à la fin du cinquième mois suivant (la fenêtre de la v1), en UTC. Une date illisible ou une
 * fin avant le début retombe sur le défaut. `today` est injectable pour les tests.
 */
export function capacityWindowOf(
  search: string,
  today: Date = new Date(),
): { from: string; to: string } {
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const def = {
    from: iso(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1))),
    to: iso(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 6, 0))),
  };
  const from = paramOf(search, 'du') ?? '';
  const to = paramOf(search, 'au') ?? '';
  if (!DAY.test(from) || !DAY.test(to) || to < from) return def;
  return { from, to };
}

/** L'adresse de la lecture : `GET /v1/capacity?from=…&to=…&granularity=…[&team=…]`. */
export function capacityPathOf(input: {
  search: string;
  team?: string | null;
  today?: Date;
}): string {
  const window = capacityWindowOf(input.search, input.today);
  const q = new URLSearchParams({
    from: window.from,
    to: window.to,
    granularity: granulariteOf(input.search),
  });
  const team = input.team ?? equipeOf(input.search);
  if (team) q.set('team', team);
  return `/v1/capacity?${q}`;
}

/** L'adresse avec `?du=` posée (les autres paramètres sont conservés) ; `null` la retire. */
export const withDu = (search: string, value: string | null): string =>
  withParam(search, 'du', value);
/** L'adresse avec `?au=` posée ; `null` la retire. */
export const withAu = (search: string, value: string | null): string =>
  withParam(search, 'au', value);
