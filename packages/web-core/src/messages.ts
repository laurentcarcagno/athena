/**
 * Messages que la logique partagée produit elle-même : erreurs de l'API, session expirée, limite de débit, noms des rôles.
 * Reprise du vocabulaire métier et des messages d'erreur de l'ancienne interface (`errors` et `steer.roleNames`) ; les textes
 * d'écran restent dans le dictionnaire de `apps/web-v2`. Le français et l'anglais ont les mêmes clés (imposé par le type).
 */
export type Locale = 'fr' | 'en';

export const ROLE_KEYS = [
  'athena-admin',
  'athena-pm',
  'athena-manager',
  'athena-pmo',
  'athena-director',
  'athena-finance',
  'athena-qa',
  'athena-team-member',
] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export interface CoreMessages {
  /** Réponse 401 : la session a expiré. */
  sessionExpired: string;
  /** Réponse 429 sans message du serveur. */
  tooManyRequests: string;
  /** Réponse en erreur sans message du serveur. */
  error: string;
  /** Erreur qui n'est pas une erreur d'API (réseau, code). */
  generic: string;
  authUnavailable: string;
  busyTitle: string;
  busyBody: (seconds: number) => string;
  retryNow: string;
  /** Nom de chaque rôle de l'identité, tel qu'on l'affiche sous le nom de la personne. */
  roleNames: Record<RoleKey, string>;
}

const fr: CoreMessages = {
  sessionExpired: 'Session expirée.',
  tooManyRequests: 'Trop de requêtes.',
  error: 'Erreur.',
  generic: 'Une erreur est survenue. Réessayez.',
  authUnavailable: 'Authentification indisponible.',
  busyTitle: 'Athena est très sollicité.',
  busyBody: (s) => `Votre session est intacte ; nouvel essai automatique dans ${s} s.`,
  retryNow: 'Réessayer maintenant',
  roleNames: {
    'athena-admin': 'Administrateur',
    'athena-pm': 'Chef de projet',
    'athena-manager': 'Manager',
    'athena-pmo': 'PMO',
    'athena-director': 'Directeur',
    'athena-finance': 'Finance',
    'athena-qa': 'Assurance qualité',
    'athena-team-member': 'Membre d’équipe',
  },
};

const en: CoreMessages = {
  sessionExpired: 'Session expired.',
  tooManyRequests: 'Too many requests.',
  error: 'Error.',
  generic: 'An error occurred. Try again.',
  authUnavailable: 'Authentication unavailable.',
  busyTitle: 'Athena is very busy.',
  busyBody: (s) => `Your session is intact; retrying automatically in ${s} s.`,
  retryNow: 'Retry now',
  roleNames: {
    'athena-admin': 'Administrator',
    'athena-pm': 'Project manager',
    'athena-manager': 'Manager',
    'athena-pmo': 'PMO',
    'athena-director': 'Director',
    'athena-finance': 'Finance',
    'athena-qa': 'Quality assurance',
    'athena-team-member': 'Team member',
  },
};

export const CORE_MESSAGES: Record<Locale, CoreMessages> = { fr, en };

let locale: Locale = 'fr';

/** Langue des messages produits par la logique partagée (l'application la pose au démarrage et à chaque changement). */
export const setCoreLocale = (next: Locale): void => {
  locale = next;
};
export const getCoreLocale = (): Locale => locale;
export const coreMessages = (): CoreMessages => CORE_MESSAGES[locale];
