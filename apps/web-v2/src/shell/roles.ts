/**
 * Rôles de la v2 : les noms courts de `docs/ui-v2/urls.md` et de l'inventaire. Keycloak les porte préfixés (`athena-admin`,
 * `athena-team-member`) ; la session les rend tels quels. Un rôle inconnu est ignoré : il n'ouvre rien.
 */
export const ROLES = [
  'admin',
  'pm',
  'pmo',
  'director',
  'manager',
  'qa',
  'finance',
  'team-member',
] as const;
export type Role = (typeof ROLES)[number];

export const isRole = (value: string): value is Role =>
  (ROLES as readonly string[]).includes(value);

/** Les rôles d'une session : `athena-pm` devient `pm`. Un chef de projet a aussi `athena-team-member` (D-06), la session le dit. */
export function rolesOf(raw: readonly string[]): ReadonlySet<Role> {
  const roles = new Set<Role>();
  for (const name of raw) {
    const short = name.startsWith('athena-') ? name.slice('athena-'.length) : name;
    if (isRole(short)) roles.add(short);
  }
  return roles;
}

/** Les sept rôles qui lisent les données des projets : tous sauf `finance`, qui n'ouvre aucun projet (B-04). */
export const PROJECT_ROLES: readonly Role[] = [
  'admin',
  'pm',
  'pmo',
  'director',
  'manager',
  'qa',
  'team-member',
];

/**
 * Les rôles qui lisent les interrupteurs de l'organisation (`Feature_list`). Un compte `finance` seul ne le peut pas (B-04) : pour lui,
 * les modules ne sont pas connus et ses entrées de module sont montrées sans avoir pu être vérifiées (voir `rail-model.ts`).
 */
export const canReadFeatures = (roles: ReadonlySet<Role>): boolean =>
  PROJECT_ROLES.some((role) => roles.has(role));

export const hasAny = (roles: ReadonlySet<Role>, allowed: readonly Role[]): boolean =>
  allowed.some((role) => roles.has(role));
