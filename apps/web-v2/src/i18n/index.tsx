import { createContext, useContext, type ReactNode } from 'react';
import type { Locale } from '@athena/web-core';
import { en } from './en';
import { fr, type Dictionary } from './fr';

export type { Dictionary };
export const DICTIONARIES: Record<Locale, Dictionary> = { fr, en };

const LocaleContext = createContext<Locale>('fr');

/** Langue de l'interface pour tout le sous-arbre. Posée par le fournisseur de préférences ; le français sans fournisseur. */
export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export const useLocale = (): Locale => useContext(LocaleContext);

/** Dictionnaire de la langue courante : `const t = useT(); t.start.title`. */
export const useT = (): Dictionary => DICTIONARIES[useLocale()];
