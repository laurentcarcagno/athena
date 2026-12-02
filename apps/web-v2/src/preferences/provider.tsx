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
import { api, setCoreLocale, type Locale } from '@athena/web-core';
import { LocaleProvider } from '../i18n';
import { useSession } from '../session/session';
import { loadAccountSettings, readPreferences, type AccountSettings } from './account';
import { applyContext } from './apply';
import {
  contextOf,
  preferenceBodyOf,
  resolveSetting,
  type AccountPreferences,
  type Context,
  type OrganizationAppearance,
  type PreferencePatch,
  type Setting,
} from './model';
import { readStored, writeStored } from './storage';

/**
 * Apparence et langue de l'application : préférences du compte, thème par défaut et thèmes autorisés de l'organisation, mode
 * système, densité (plan, L08).
 *
 * - Avant la réponse du compte, c'est le dernier réglage connu (`readStored`), déjà posé sur la racine par `theme-boot.js` : aucun
 *   flash au démarrage.
 * - Un changement (réglage, mode système) se pose sur la racine sans rechargement ; les composants ne bougent pas, seules les
 *   variables CSS changent.
 * - `override` est un réglage de page, jamais enregistré : la galerie s'en sert pour montrer chaque contexte.
 * - `save` enregistre un patch sur le compte (`PUT /v1/me/preferences`, écran Profil L70) : la réponse du compte
 *   devient le réglage de la personne, appliqué sans rechargement.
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
  /** Les préférences du compte telles que lues, `null` tant qu'elles ne sont pas connues (ou refusées, B-04). */
  preferences: AccountPreferences | null;
  /** L'apparence de l'organisation (thème par défaut, thèmes autorisés), `null` si inconnue. */
  appearance: OrganizationAppearance | null;
  /** Vrai si la lecture des préférences a échoué par une panne (5xx, réseau) : le compte n'a rien dit. */
  preferencesOutage: boolean;
  /** Vrai si la lecture de l'apparence de l'organisation a échoué par une panne. */
  appearanceOutage: boolean;
  /**
   * Enregistre un patch de préférences sur le compte (`PUT /v1/me/preferences`, écran Profil L70) : la réponse
   * du serveur devient le réglage de la personne. Lève si l'enregistrement échoue (422/403/panne) : l'appelant dit l'erreur.
   */
  save: (patch: PreferencePatch) => Promise<void>;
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

  // Enregistrement sur le compte (écran Profil, L70) : le corps reprend le schéma strict de l'API ; la réponse du
  // serveur (les préférences complètes) devient le réglage connu, donc effectif, sans rechargement.
  const save = useCallback(async (patch: PreferencePatch) => {
    const body = preferenceBodyOf(patch);
    if (body === null) throw new Error('Aucun réglage à enregistrer.');
    const raw = await api<unknown>('PUT', '/v1/me/preferences', body);
    const preferences = readPreferences(raw);
    if (!preferences) throw new Error('Réponse du compte illisible.');
    setLoaded((current) => ({
      preferences,
      appearance: current?.appearance ?? null,
      outage: current?.appearanceOutage ?? false,
      preferencesOutage: false,
      appearanceOutage: current?.appearanceOutage ?? false,
    }));
  }, []);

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
      preferences: answered ? loaded.preferences : null,
      appearance: lookKnown ? loaded.appearance : null,
      preferencesOutage: loaded?.preferencesOutage ?? false,
      appearanceOutage: loaded?.appearanceOutage ?? false,
      save,
    }),
    [setting, context, patch, override, clearOverride, ready, loaded, answered, lookKnown, save],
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
