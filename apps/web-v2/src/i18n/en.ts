import type { Dictionary } from './fr';

/** English dictionary of the v2. Same keys as the French one: the type enforces it, `dictionary.test.ts` checks it at run time. */
export const en: Dictionary = {
  app: {
    name: 'Athena',
  },
  session: {
    loading: 'Loading your session',
    redirecting: 'Signing in. You are being redirected to the sign-in page.',
    unavailable: 'Could not connect to Athena',
    unavailableHint: 'Check your network, then try again.',
    rateLimited: (seconds: number) =>
      `Too many requests. Try again in ${seconds} ${seconds > 1 ? 'seconds' : 'second'}.`,
    retry: 'Try again',
  },
  start: {
    title: 'New Athena interface',
    signedInAs: (name: string) => `Signed in as ${name}.`,
    body: 'The screens of this interface arrive batch by batch. Your theme, density and language are already applied.',
    backToCurrent: 'Back to the current interface',
  },
  appearance: {
    theme: 'Theme',
    themes: {
      encre: 'Ink',
      'encre-contraste': 'Ink, high contrast',
    },
    mode: 'Mode',
    modes: {
      system: 'System',
      light: 'Light',
      dark: 'Dark',
    },
    density: 'Density',
    densities: {
      normal: 'Normal',
      compact: 'Compact',
    },
    language: 'Language',
    languages: {
      fr: 'Français',
      en: 'English',
    },
  },
};
