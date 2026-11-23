import { coreMessages } from './messages';

export type RoleKind = 'admin' | 'director' | 'manager' | 'lead' | 'user';

/**
 * Rôle principal affiché sous le nom : le plus étendu des rôles portés (administrateur, PMO, directeur, chef de projet, manager,
 * finance, assurance qualité, membre). Le rôle finance, absent de l'ancienne interface, passe avant l'assurance qualité : un compte
 * finance seul n'est pas un « membre d'équipe » (D-09).
 */
export function primaryRole(roles: readonly string[]): { label: string; kind: RoleKind } {
  const names = coreMessages().roleNames;
  if (roles.includes('athena-admin')) return { label: names['athena-admin'], kind: 'admin' };
  // Le PMO partage l'icône de pilotage du directeur ; son libellé le distingue.
  if (roles.includes('athena-pmo')) return { label: names['athena-pmo'], kind: 'director' };
  if (roles.includes('athena-director'))
    return { label: names['athena-director'], kind: 'director' };
  if (roles.includes('athena-pm')) return { label: names['athena-pm'], kind: 'manager' };
  if (roles.includes('athena-manager')) return { label: names['athena-manager'], kind: 'lead' };
  if (roles.includes('athena-finance')) return { label: names['athena-finance'], kind: 'user' };
  if (roles.includes('athena-qa')) return { label: names['athena-qa'], kind: 'user' };
  return { label: names['athena-team-member'], kind: 'user' };
}
