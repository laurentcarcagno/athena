/**
 * Dictionnaire français de la v2. Le dictionnaire anglais (`en.ts`) a exactement les mêmes clés : le typage l'impose
 * (`en: Dictionary`), `dictionary.test.ts` le contrôle à l'exécution. Vocabulaire : Ticket, Créer, Ajouter, Retirer, Supprimer
 * (`vocabulary.test.ts`). Une valeur qui dépend d'un nombre ou d'un nom est une fonction.
 */
export const fr = {
  app: {
    name: 'Athena',
  },
  session: {
    loading: 'Chargement de votre session',
    redirecting: 'Connexion en cours. Vous allez être redirigé vers la page d’identification.',
    unavailable: 'La connexion à Athena a échoué',
    unavailableHint: 'Vérifiez votre réseau, puis réessayez.',
    rateLimited: (seconds: number) =>
      `Trop de requêtes. Réessayez dans ${seconds} ${seconds > 1 ? 'secondes' : 'seconde'}.`,
    retry: 'Réessayer',
  },
  start: {
    title: 'Nouvelle interface d’Athena',
    signedInAs: (name: string) => `Connecté en tant que ${name}.`,
    body: 'Les écrans de cette interface arrivent lot par lot. Votre thème, votre densité et votre langue sont déjà appliqués.',
    backToCurrent: 'Revenir à l’interface actuelle',
  },
  appearance: {
    theme: 'Thème',
    themes: {
      encre: 'Encre',
      'encre-contraste': 'Encre, contraste élevé',
    },
    mode: 'Mode',
    modes: {
      system: 'Système',
      light: 'Clair',
      dark: 'Sombre',
    },
    density: 'Densité',
    densities: {
      normal: 'Normale',
      compact: 'Compacte',
    },
    language: 'Langue',
    languages: {
      fr: 'Français',
      en: 'English',
    },
  },
} as const;

/** Même forme, valeurs de type `string` (les fonctions gardent leurs paramètres). */
export type Widen<T> = {
  [K in keyof T]: T[K] extends string
    ? string
    : T[K] extends (...args: infer A) => string
      ? (...args: A) => string
      : Widen<T[K]>;
};

/** Forme du dictionnaire : mêmes clés, mêmes fonctions, valeurs de type `string`. */
export type Dictionary = Widen<typeof fr>;
