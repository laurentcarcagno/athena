import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { setCoreLocale, type Locale } from '@athena/web-core';
import { LocaleProvider } from '../i18n';
import { useSession } from '../session/session';
import { loadAccountSettings, type AccountSettings } from './account';
import { applyContext } from './apply';
import { contextOf, resolveSetting, type Context, type Setting } from './model';
import { readStored, writeStored } from './storage';

/**
 * Apparence et langue de l'application : préférences du compte, thème par défaut et thèmes autorisés de l'organisation, mode
 * système, densité (plan, L08).
 *
 * - Avant la réponse du compte, c'est le dernier réglage connu (`readStored`), déjà posé sur la racine par `theme-boot.js` : aucun
 *   flash au démarrage.
 * - Un changement (réglage, mode système) se pose sur la racine sans rechargement ; les composants ne bougent pas, seules les
 *   variables CSS changent.
 * - `override` est un réglage de page, jamais enregistré : la galerie s'en sert pour montrer chaque contexte. L'enregistrement sur
 *   le compte (écran Profil) viendra avec cet écran.
 */

export interface PreferencesValue {
  /** Réglage effectif : celui de la personne, surchargé par `override`. */
  setting: Setting;
  /** Contexte posé sur la racine (le mode système est résolu). */
  context: Context;
  locale: Locale;
  /** Vrai quand un réglage de page masque celui de la personne. */
  overridden: boolean;
  override: (patch: Partial<Setting>) => void;
  clearOverride: () => void;
  /** `loading` : le compte n'a pas encore répondu ; `none` : pas de session (galerie, écran de connexion). */
  account: 'none' | 'loading' | 'ready';
  /**
   * La préférence « accueil » (`work`, `projects`, aucune) : `null` tant que le compte n'a pas répondu, en panne de lecture,
   * ou refusée au rôle (B-04). Servie à Mon travail pour l'arrivée sur `/` depuis l'extérieur (L38, `urls.md` « Accueil »).
   */
  home: 'work' | 'projects' | null;
}

const PreferencesContext = createContext<PreferencesValue | null>(null);

const DARK = '(prefers-color-scheme: dark)';

function subscribeSystem(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function')
    return () => undefined;
  const query = window.matchMedia(DARK);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}
const systemDarkNow = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(DARK).matches
    : false;

const browserLanguages = (): readonly string[] =>
  typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language]);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const { state } = useSession();
  const [stored] = useState(readStored);
  const [loaded, setLoaded] = useState<AccountSettings | null>(null);
  const [patch, setPatch] = useState<Partial<Setting> | null>(null);
  const systemDark = useSyncExternalStore(subscribeSystem, systemDarkNow, () => false);

  const ready = state.status === 'ready';
  useEffect(() => {
    if (!ready) {
      setLoaded(null);
      return;
    }
    let live = true;
    void loadAccountSettings().then((settings) => {
      if (live) setLoaded(settings);
    });
    return () => {
      live = false;
    };
  }, [ready]);

  // Le compte a répondu : ses valeurs l'emportent, même si l'une des deux réponses est un refus du rôle. En panne (5xx, réseau), il
  // n'a rien dit : on garde le dernier réglage connu, comme avant la réponse, et on ne le réécrit pas.
  const answered = loaded !== null && !loaded.preferencesOutage;
  const lookKnown = loaded !== null && !loaded.appearanceOutage;
  const personal = useMemo(
    () =>
      resolveSetting({
        preferences: answered ? loaded.preferences : null,
        appearance: lookKnown ? loaded.appearance : null,
        stored: answered ? null : stored,
        languages: browserLanguages(),
      }),
    [answered, lookKnown, loaded, stored],
  );
  const setting = useMemo<Setting>(() => ({ ...personal, ...patch }), [personal, patch]);
  const context = useMemo(() => contextOf(setting, systemDark), [setting, systemDark]);

  // Avant la peinture : le changement de thème ne montre jamais l'ancien aspect sur un nouveau rendu.
  useLayoutEffect(() => {
    applyContext(document.documentElement, context, setting.locale);
    setCoreLocale(setting.locale);
  }, [context, setting.locale]);

  // Dernier réglage connu : seulement celui de la personne, jamais une surcharge de page.
  useEffect(() => {
    if (answered) writeStored(personal);
  }, [answered, personal]);

  const override = useCallback(
    (next: Partial<Setting>) => setPatch((p) => ({ ...p, ...next })),
    [],
  );
  const clearOverride = useCallback(() => setPatch(null), []);

  const value = useMemo<PreferencesValue>(
    () => ({
      setting,
      context,
      locale: setting.locale,
      overridden: patch !== null,
      override,
      clearOverride,
      account: !ready ? 'none' : loaded ? 'ready' : 'loading',
      home: answered ? (loaded.preferences?.home ?? null) : null,
    }),
    [setting, context, patch, override, clearOverride, ready, loaded, answered],
  );

  return (
    <PreferencesContext.Provider value={value}>
      <LocaleProvider locale={setting.locale}>{children}</LocaleProvider>
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesValue {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error('usePreferences doit être appelé sous un PreferencesProvider.');
  return value;
}
