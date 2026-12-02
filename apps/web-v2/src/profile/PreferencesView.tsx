import { useEffect, useMemo, useState } from 'react';
import { AriaLink, IconButton, Select, Skeleton } from '@athena/ui-v2';
import { useT } from '../i18n';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { notify } from '../shell/toasts';
import { pinTarget, type Pin } from '../shell/rail-model';
import { usePreferences } from '../preferences/provider';
import { MODE_SETTINGS, isTheme, type ModeSetting } from '../preferences/model';
import type { Density, ThemeId } from '@athena/tokens-v2';
import type { Locale } from '@athena/web-core';
import {
  canWriteProfile,
  favoriteIdsOf,
  moveId,
  themeChoicesOf,
  type HomeChoice,
} from './profile-model';
import type { PreferencePatch } from '../preferences/model';
import { readableOf, useFavorites } from './use-profile';
import './profile.css';

/**
 * L'onglet « Préférences » de `/profil` (lot L70) : famille de thème (limitée aux thèmes autorisés de
 * l'organisation), mode, densité, langue, page d'accueil — chacun enregistré sur le compte
 * (`PUT /v1/me/preferences` via le fournisseur d'apparence) — et l'ordre des favoris du rail
 * (`PUT /v1/me/pins/order`). Sans droit d'écriture (directeur, B-05 ; compte « finance » seul, B-04), les
 * commandes sont inactives et une note le dit.
 */
export function PreferencesView({ enabled }: { enabled: boolean }) {
  const t = useT();
  const P = t.profile.preferences;
  const shell = useShell();
  const prefs = usePreferences();
  const canWrite = canWriteProfile(shell.roles);
  const readOnly = !canWrite && hasAny(shell.roles, ['director']);

  const apply = async (patch: PreferencePatch) => {
    try {
      await prefs.save(patch);
      notify({ message: t.profile.saved });
    } catch (error) {
      notify({ message: t.profile.saveFailed(readableOf(error)) });
    }
  };

  if (!enabled) return <p className="ath-profile__muted">{t.profile.unavailable}</p>;
  if (prefs.account === 'loading') return <Skeleton label={t.profile.tabs.preferences} lines={6} />;

  const themeOptions = themeChoicesOf(prefs.appearance).map((id) => ({
    id,
    label: t.appearance.themes[id] ?? id,
  }));
  const defaultTheme = prefs.appearance?.defaultTheme ?? '';

  return (
    <div className="ath-profile__block">
      {!canWrite ? (
        <p className="ath-profile__muted">
          {readOnly ? t.profile.readOnly : t.profile.unavailable}
        </p>
      ) : null}
      <section className="ath-profile__section" aria-labelledby="ath-profile-appearance">
        <h2 className="ath-profile__title" id="ath-profile-appearance">
          {P.appearance.title}
        </h2>
        <div className="ath-profile__fields">
          <Select
            label={P.appearance.theme}
            options={themeOptions}
            value={prefs.setting.family}
            isDisabled={!canWrite}
            onChange={(v) => void apply({ family: v as ThemeId })}
          />
          {defaultTheme !== '' ? (
            <p className="ath-profile__muted">
              {isTheme(defaultTheme)
                ? P.appearance.themeDefault(t.appearance.themes[defaultTheme] ?? defaultTheme)
                : P.appearance.themeUnknownDefault}
            </p>
          ) : null}
          <Select
            label={P.appearance.mode}
            options={MODE_SETTINGS.map((m) => ({ id: m, label: t.appearance.modes[m] }))}
            value={prefs.setting.mode}
            isDisabled={!canWrite}
            onChange={(v) => void apply({ theme: v as ModeSetting })}
          />
          <Select
            label={P.appearance.density}
            options={(['normal', 'compact'] as const).map((d) => ({
              id: d,
              label: t.appearance.densities[d],
            }))}
            value={prefs.setting.density}
            isDisabled={!canWrite}
            onChange={(v) => void apply({ density: v as Density })}
          />
        </div>
      </section>
      <section className="ath-profile__section" aria-labelledby="ath-profile-language">
        <h2 className="ath-profile__title" id="ath-profile-language">
          {P.language.title}
        </h2>
        <div className="ath-profile__fields">
          <Select
            label={P.language.label}
            options={(
              [
                { id: 'fr', label: t.appearance.languages.fr, lang: 'fr' },
                { id: 'en', label: t.appearance.languages.en, lang: 'en' },
              ] as const
            ).map((o) => ({ id: o.id, label: o.label, lang: o.lang }))}
            value={prefs.setting.locale}
            isDisabled={!canWrite}
            onChange={(v) => void apply({ locale: v as Locale })}
          />
        </div>
      </section>
      <section className="ath-profile__section" aria-labelledby="ath-profile-home">
        <h2 className="ath-profile__title" id="ath-profile-home">
          {P.home.title}
        </h2>
        <div className="ath-profile__fields">
          <Select
            label={P.home.label}
            options={[
              { id: 'default', label: P.home.choices.default },
              { id: 'work', label: P.home.choices.work },
              { id: 'projects', label: P.home.choices.projects },
            ]}
            value={prefs.home ?? 'default'}
            isDisabled={!canWrite}
            onChange={(v) => void apply({ home: v === 'default' ? null : (v as HomeChoice) })}
          />
        </div>
      </section>
      <FavoritesBlock canWrite={canWrite} />
    </div>
  );
}

/** L'ordre des favoris du rail : monter/descendre enregistre aussitôt (`PUT /v1/me/pins/order`). */
function FavoritesBlock({ canWrite }: { canWrite: boolean }) {
  const t = useT();
  const P = t.profile.preferences.favorites;
  const favs = useFavorites(true);
  const [order, setOrder] = useState<readonly string[] | null>(null);
  const [pending, setPending] = useState(false);

  // Ne resynchronise l'ordre local que si la liste sous-jacente a changé (mêmes identifiants) : un rechargement
  // identique ne doit pas annuler un déplacement local en cours.
  useEffect(() => {
    const state = favs.state;
    if (state.status !== 'ready') return;
    setOrder((current) => {
      const ids = favoriteIdsOf(state.value);
      const same =
        current !== null &&
        current.length === ids.length &&
        ids.every((id) => current.includes(id));
      return same ? current : ids;
    });
  }, [favs.state]);

  const byId = useMemo(() => {
    const map = new Map<string, Pin>();
    if (favs.state.status === 'ready') for (const pin of favs.state.value) map.set(pin.id, pin);
    return map;
  }, [favs.state]);

  const move = async (id: string, delta: -1 | 1) => {
    if (!order || pending) return;
    const next = moveId(order, id, delta);
    if (next.join() === order.join()) return; // bout de liste : rien à faire
    setOrder(next);
    setPending(true);
    try {
      await favs.saveOrder(next);
      notify({ message: P.moved });
    } catch (error) {
      setOrder(order);
      notify({ message: t.profile.saveFailed(readableOf(error)) });
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="ath-profile__section" aria-labelledby="ath-profile-favorites">
      <h2 className="ath-profile__title" id="ath-profile-favorites">
        {P.title}
      </h2>
      <p className="ath-profile__muted">{P.hint}</p>
      {favs.state.status === 'loading' ? (
        <Skeleton label={P.title} lines={3} />
      ) : favs.state.status === 'unavailable' ? (
        <p className="ath-profile__muted">{t.profile.unavailable}</p>
      ) : favs.state.status === 'error' ? (
        <p className="ath-profile__muted">{favs.state.message}</p>
      ) : order === null || order.length === 0 ? (
        <p className="ath-profile__muted">{P.empty}</p>
      ) : (
        <ol className="ath-profile__favs">
          {order.map((id, at) => {
            const pin = byId.get(id);
            if (!pin) return null;
            return (
              <li className="ath-profile__fav" key={id}>
                <AriaLink className="ath-profile__fav-link" href={pinTarget(pin).href}>
                  {pin.label}
                </AriaLink>
                <span className="ath-profile__mono">{pin.project}</span>
                <span className="ath-profile__fav-actions">
                  <IconButton
                    icon="arrow-up"
                    label={P.up}
                    isDisabled={!canWrite || at === 0 || pending}
                    onPress={() => void move(id, -1)}
                  />
                  <IconButton
                    icon="arrow-down"
                    label={P.down}
                    isDisabled={!canWrite || at === order.length - 1 || pending}
                    onPress={() => void move(id, 1)}
                  />
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
