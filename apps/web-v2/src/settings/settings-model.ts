import { PROJECT_ROLES, type Role } from '../shell/roles';

/**
 * Le modèle de l'écran Paramètres du projet (`/p/:p/parametres/:s`, lot L62, phase J) : fonctions pures, sans
 * rendu ni appel d'API.
 *
 * Les sections sont celles du contrat `urls.md` (« Sections des écrans », Paramètres du projet) : `membres`,
 * `acces` (L62), `trackers` et `champs-partages` (L63), `boards`, `automatisations`, `baselines`, `approbations`
 * (L65), `integrations` (L66, plus la source entrante L69) et `import` (L69, Jira/Tuleap avec rapport) sont
 * livrées ; les autres montrent la note de non-livraison. Les rôles de lecture sont ceux du
 * contrat ; l'écriture des membres et de l'accès est réservée à `admin` et `pm` (comme l'API : `Member_set`,
 * `Member_remove` demandent en plus d'être responsable du projet, ce que le serveur vérifie).
 *
 * Le contrat de l'API figée (tags Member et Access) :
 * - `GET /v1/projects/{project}/members` → `MemberView[]` ; `PUT …/members/{subject}` `{ role }` → la liste à jour ;
 *   `DELETE …/members/{subject}` → 204 ;
 * - `GET /v1/users` → `UserView[]` (comptes connus de l'organisation, pour choisir une personne) ;
 * - `GET /v1/projects/{project}/access-lists` → `AccessListView[]` ; `PUT …/access-lists` `{ tracker?, members[] }` ;
 *   `DELETE …/access-lists?tracker=…` → 204 ;
 * - `GET /v1/projects/{project}/export-control` → `{ members, marked }` ; `PUT …/export-control` `{ members[] }` ;
 * - `PUT /v1/projects/{project}/artifacts/{key}/marking` `{ exportControl }` → `{ key, exportControl, version }`.
 *
 * Règle de la phase J : toute modification de configuration affiche un aperçu d'impact **avant** validation. L'API
 * n'a pas d'opération d'aperçu pour les membres, les listes d'ayants droit, le contrôle export ni le marquage
 * (B-19 ; seules `Core_fieldImpact`, `ProjectTemplate_preview` et `DashboardTemplate_preview` existent) : l'aperçu
 * est calculé ici depuis les lectures de l'API (`diffSubjects`, compte de tickets marqués) et rendu dans la
 * fenêtre avant le bouton « Valider » (D-57).
 */

// ————————————————————————————————————————————————————————————————————————————
// Sections de l'écran (`urls.md`, « Sections des écrans », Paramètres du projet)

export type SettingsGroupId = 'projet' | 'trackers' | 'integrations';

export interface SettingsSection {
  /** Segment d'adresse (`/p/:p/parametres/:s`). */
  segment: string;
  group: SettingsGroupId;
  /** Livrée (L62 : `membres` et `acces`) : seule une section livrée a un contenu. */
  delivered: boolean;
  /** Rôles qui ouvrent la section (`urls.md`) ; la navigation ne montre pas les autres. */
  readRoles: readonly Role[];
  /** Rôles qui écrivent dans la section (comme l'API). */
  writeRoles: readonly Role[];
}

const ALL: readonly Role[] = PROJECT_ROLES;

/** Les 15 sections du contrat, groupées pour la navigation verticale. */
export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  {
    segment: 'general',
    group: 'projet',
    delivered: false,
    readRoles: ALL,
    writeRoles: ['admin', 'pm'],
  },
  {
    segment: 'membres',
    group: 'projet',
    delivered: true,
    readRoles: ALL,
    writeRoles: ['admin', 'pm'],
  },
  {
    segment: 'acces',
    group: 'projet',
    delivered: true,
    readRoles: ['admin', 'pm'],
    writeRoles: ['admin', 'pm'],
  },
  {
    segment: 'gabarit',
    group: 'projet',
    delivered: false,
    readRoles: ALL,
    writeRoles: ['admin', 'pm'],
  },
  {
    segment: 'approbations',
    group: 'projet',
    delivered: true,
    readRoles: ALL,
    writeRoles: ['admin', 'pm'],
  },
  {
    segment: 'trackers',
    group: 'trackers',
    delivered: true,
    readRoles: ['admin', 'pm'],
    writeRoles: ['admin', 'pm'],
  },
  {
    segment: 'boards',
    group: 'trackers',
    delivered: true,
    readRoles: ['admin', 'pm'],
    writeRoles: ['admin', 'pm'],
  },
  {
    segment: 'champs-partages',
    group: 'trackers',
    delivered: true,
    readRoles: ALL,
    writeRoles: ['admin', 'pm'],
  },
  {
    segment: 'types-de-lien',
    group: 'trackers',
    delivered: false,
    readRoles: ALL,
    writeRoles: ['admin', 'pm'],
  },
  {
    segment: 'regles-de-couverture',
    group: 'trackers',
    delivered: false,
    readRoles: ['admin'],
    writeRoles: ['admin'],
  },
  {
    segment: 'baselines',
    group: 'trackers',
    delivered: true,
    readRoles: ALL,
    writeRoles: ['admin', 'pm'],
  },
  {
    segment: 'automatisations',
    group: 'integrations',
    delivered: true,
    readRoles: ALL,
    writeRoles: ['admin', 'pm'],
  },
  {
    segment: 'integrations',
    group: 'integrations',
    delivered: true,
    readRoles: ['admin', 'pm', 'pmo', 'manager', 'qa', 'team-member'],
    writeRoles: ['admin'],
  },
  {
    segment: 'code',
    group: 'integrations',
    delivered: false,
    readRoles: ALL,
    writeRoles: ['admin', 'pm'],
  },
  {
    segment: 'import',
    group: 'integrations',
    delivered: true,
    readRoles: ['admin'],
    writeRoles: ['admin'],
  },
];

/** La section de `:s` ; `null` pour une section inconnue (page introuvable, comme les rapports). */
export function sectionOf(segment: string): SettingsSection | null {
  return SETTINGS_SECTIONS.find((s) => s.segment === segment) ?? null;
}

// ————————————————————————————————————————————————————————————————————————————
// Membres du projet (tag Member)

/** Les rôles d'un membre dans le projet (`MemberBody` : `manager` = responsable, `member`). */
export const MEMBER_ROLES = ['manager', 'member'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];
export const isMemberRole = (value: unknown): value is MemberRole =>
  typeof value === 'string' && (MEMBER_ROLES as readonly string[]).includes(value);

/** Un membre du projet, tel que `GET /v1/projects/{project}/members` le rend (`MemberView`). */
export interface MemberView {
  subject: string;
  username: string;
  displayName: string;
  email: string | null;
  role: MemberRole;
  addedBy: string;
}

/** Un compte connu de l'organisation (`GET /v1/users`, `UserView`). */
export interface UserView {
  subject: string;
  username: string;
  displayName: string;
  email: string | null;
}

/** Le corps de `PUT /v1/projects/{project}/members/{subject}` ; `null` si le rôle est invalide. */
export function memberBodyOf(role: string): { role: MemberRole } | null {
  return isMemberRole(role) ? { role } : null;
}

// ————————————————————————————————————————————————————————————————————————————
// Listes d'ayants droit et contrôle export (tag Access)

/** Clé de tracker de l'API (`AccessListInput.tracker`). */
export const TRACKER_KEY = /^[A-Z][A-Z0-9]{1,9}$/;

/** Une personne d'une liste (`AccessListView.members[]` / `export-control`). */
export interface AccessMember {
  subject: string;
  username: string;
  displayName: string;
}

/** Une liste d'ayants droit (`AccessListView`) : du projet, ou d'un tracker quand `tracker` est posé. */
export interface AccessListView {
  scope: 'project' | 'tracker';
  tracker: string | null;
  members: AccessMember[];
}

/** Le contrôle export du projet (`GET …/export-control`) : ayants droit du marquage et tickets marqués. */
export interface ExportControlView {
  members: AccessMember[];
  /** Nombre de tickets du projet marqués sous contrôle export. */
  marked: number;
}

/** Les niveaux de contrôle export (`EXPORT_CONTROLS` de l'API ; `null` = démarquer). */
export const EXPORT_CONTROLS = ['ITAR', 'EAR', 'dual_use'] as const;
export type ExportControl = (typeof EXPORT_CONTROLS)[number];
export const isExportControl = (value: unknown): value is ExportControl =>
  typeof value === 'string' && (EXPORT_CONTROLS as readonly string[]).includes(value);

/**
 * Le corps de `PUT /v1/projects/{project}/access-lists` (`AccessListInput`) : `tracker` absent ou nul pour la
 * liste du projet ; `members` au moins un (sinon supprimer la liste), 500 au plus, sans doublon.
 */
export function accessListBodyOf(
  tracker: string | null,
  members: readonly string[],
): { tracker: string | null; members: string[] } | null {
  const clean = [...new Set(members.map((m) => m.trim()).filter((m) => m !== ''))];
  if (clean.length < 1 || clean.length > 500) return null;
  if (tracker !== null && !TRACKER_KEY.test(tracker)) return null;
  return { tracker, members: clean };
}

/** Le corps de `PUT /v1/projects/{project}/export-control` (`ExportMembersInput`) : 500 au plus, vide accepté. */
export function exportMembersBodyOf(members: readonly string[]): { members: string[] } | null {
  const clean = [...new Set(members.map((m) => m.trim()).filter((m) => m !== ''))];
  if (clean.length > 500) return null;
  return { members: clean };
}

/** Le corps de `PUT …/artifacts/{key}/marking` (`MarkingInput`) ; `null` pour une valeur inconnue. */
export function markingBodyOf(
  value: string | null,
): { exportControl: ExportControl | null } | null {
  if (value === null) return { exportControl: null };
  return isExportControl(value) ? { exportControl: value } : null;
}

/** La réponse de `PUT …/artifacts/{key}/marking`. */
export interface MarkingView {
  key: string;
  exportControl: ExportControl | null;
  version: number;
}

// ————————————————————————————————————————————————————————————————————————————
// Aperçu d'impact (règle de la phase J, calculé depuis les lectures de l'API, B-19)

/** Les sujets ajoutés et retirés entre deux états d'une liste (`AccessListInput` consigne la même chose en audit). */
export interface ImpactDiff {
  added: string[];
  removed: string[];
}

export function diffSubjects(before: readonly string[], after: readonly string[]): ImpactDiff {
  const oldSet = new Set(before);
  const newSet = new Set(after);
  return {
    added: after.filter((s) => !oldSet.has(s)),
    removed: before.filter((s) => !newSet.has(s)),
  };
}

/** Les sujets d'une liste de membres, dans l'ordre. */
export const subjectsOf = (members: readonly { subject: string }[]): string[] =>
  members.map((m) => m.subject);

/** Le nom affiché d'une personne : « Nom (identifiant) », ou le sujet seul. */
export const labelOf = (person: { username: string; displayName: string }): string =>
  `${person.displayName} (${person.username})`;

// ————————————————————————————————————————————————————————————————————————————
// Lecture des réponses (défensive : une forme illisible vaut « vide »)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object';

const asString = (value: unknown): string => (typeof value === 'string' ? value : '');

const asNullableString = (value: unknown): string | null =>
  typeof value === 'string' ? value : null;

const readPerson = (raw: unknown): AccessMember | null => {
  if (!isRecord(raw)) return null;
  const subject = asString(raw['subject']);
  if (subject === '') return null;
  return {
    subject,
    username: asString(raw['username']) || subject,
    displayName: asString(raw['displayName']) || subject,
  };
};

/** Lit `GET /v1/projects/{project}/members` (et la réponse de `PUT …/members/{subject}`). */
export function readMembers(raw: unknown): MemberView[] {
  if (!Array.isArray(raw)) return [];
  const out: MemberView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const subject = asString(row['subject']);
    if (subject === '') continue;
    out.push({
      subject,
      username: asString(row['username']) || subject,
      displayName: asString(row['displayName']) || subject,
      email: asNullableString(row['email']),
      role: isMemberRole(row['role']) ? row['role'] : 'member',
      addedBy: asString(row['addedBy']),
    });
  }
  return out;
}

/** Lit `GET /v1/users`. */
export function readUsers(raw: unknown): UserView[] {
  if (!Array.isArray(raw)) return [];
  const out: UserView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const subject = asString(row['subject']);
    if (subject === '') continue;
    out.push({
      subject,
      username: asString(row['username']) || subject,
      displayName: asString(row['displayName']) || subject,
      email: asNullableString(row['email']),
    });
  }
  return out;
}

/** Lit `GET /v1/projects/{project}/access-lists`. */
export function readAccessLists(raw: unknown): AccessListView[] {
  if (!Array.isArray(raw)) return [];
  const out: AccessListView[] = [];
  for (const row of raw) {
    if (!isRecord(row)) continue;
    const tracker = asString(row['tracker']);
    const scope: AccessListView['scope'] =
      row['scope'] === 'tracker' || tracker !== '' ? 'tracker' : 'project';
    const members: AccessMember[] = [];
    if (Array.isArray(row['members']))
      for (const m of row['members']) {
        const person = readPerson(m);
        if (person) members.push(person);
      }
    out.push({ scope, tracker: tracker === '' ? null : tracker, members });
  }
  return out;
}

/** Lit `GET /v1/projects/{project}/export-control` : `{ members, marked }`. */
export function readExportControl(raw: unknown): ExportControlView {
  const members: AccessMember[] = [];
  if (isRecord(raw) && Array.isArray(raw['members']))
    for (const m of raw['members']) {
      const person = readPerson(m);
      if (person) members.push(person);
    }
  const marked =
    isRecord(raw) && typeof raw['marked'] === 'number' && Number.isFinite(raw['marked'])
      ? Math.max(0, raw['marked'])
      : 0;
  return { members, marked };
}

/** Lit la réponse de `PUT …/artifacts/{key}/marking`. */
export function readMarking(raw: unknown): MarkingView | null {
  if (!isRecord(raw)) return null;
  const key = asString(raw['key']);
  if (key === '') return null;
  const control = raw['exportControl'];
  return {
    key,
    exportControl: isExportControl(control) ? control : null,
    version:
      typeof raw['version'] === 'number' && Number.isFinite(raw['version']) ? raw['version'] : 0,
  };
}
