import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api } from '@athena/web-core';
import type { Pin } from '../shell/rail-model';
import { readPins } from '../shell/data';
import {
  digestBodyOf,
  orderBodyOf,
  patBodyOf,
  prefBodyOf,
  readDigest,
  readNotifyPrefs,
  readPatCreated,
  readPats,
  type DigestForm,
  type DigestSettings,
  type NotifyEvent,
  type PatForm,
  type PatView,
} from './profile-model';

/**
 * Les lectures et écritures de l'écran Profil (`/profil`, lot L70) : préférences de notification par événement
 * (`GET/PUT /v1/me/notification-prefs[/{event}]`), résumé par courriel (`GET/PUT /v1/me/notification-digest`),
 * jetons d'accès personnels (`GET/POST /v1/me/tokens`, `DELETE /v1/me/tokens/{id}`) et favoris
 * (`GET /v1/me/pins`, `PUT /v1/me/pins/order`). Les préférences d'apparence passent par le fournisseur
 * (`usePreferences().save`). Un refus du rôle (403/404 : compte `finance` seul, B-04) vaut « indisponible » :
 * pas de panne, pas de « Réessayer ».
 */

export type ProfileLoad<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  /** Le rôle n'a pas le droit de lire (403/404, B-04) : la section est indisponible, pas en panne. */
  | { status: 'unavailable' }
  | { status: 'ready'; value: T };

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export const readableOf = (error: unknown): string =>
  error instanceof ApiError ? error.readable : messageOf(error);

const isRefused = (error: unknown): boolean =>
  error instanceof ApiError && (error.status === 403 || error.status === 404);

/** Charge une lecture `GET` en une fois ; `enabled` faux ne charge rien et rend « indisponible ». */
function useLoad<T>(
  enabled: boolean,
  path: string,
  parse: (raw: unknown) => T | null,
): { state: ProfileLoad<T>; reload: () => void } {
  const [state, setState] = useState<ProfileLoad<T>>(() =>
    enabled ? { status: 'loading' } : { status: 'unavailable' },
  );
  const generation = useRef(0);
  const load = useCallback(() => {
    if (!enabled) return;
    const mine = ++generation.current;
    setState({ status: 'loading' });
    api<unknown>('GET', path).then(
      (raw) => {
        if (mine !== generation.current) return;
        const value = parse(raw);
        setState(
          value === null
            ? { status: 'error', message: 'réponse illisible' }
            : { status: 'ready', value },
        );
      },
      (error: unknown) => {
        if (mine !== generation.current) return;
        setState(
          isRefused(error)
            ? { status: 'unavailable' }
            : { status: 'error', message: messageOf(error) },
        );
      },
    );
  }, [enabled, path]);
  useEffect(() => {
    if (!enabled) {
      setState({ status: 'unavailable' });
      return undefined;
    }
    load();
    return () => {
      generation.current++;
    };
  }, [enabled, load]);
  return { state, reload: load };
}

// — Notifications par événement ———————————————————————————————————————————————

export function useNotifyPrefs(enabled: boolean): {
  state: ProfileLoad<Record<NotifyEvent, boolean>>;
  reload: () => void;
  setPref: (event: NotifyEvent, value: boolean) => Promise<void>;
} {
  const { state, reload } = useLoad<Record<NotifyEvent, boolean>>(
    enabled,
    '/v1/me/notification-prefs',
    readNotifyPrefs,
  );
  const setPref = useCallback(async (event: NotifyEvent, value: boolean) => {
    await api('PUT', `/v1/me/notification-prefs/${event}`, prefBodyOf(value));
  }, []);
  return { state, reload, setPref };
}

// — Résumé par courriel ————————————————————————————————————————————————————————

export function useDigest(enabled: boolean): {
  state: ProfileLoad<DigestSettings>;
  reload: () => void;
  save: (form: DigestForm) => Promise<void>;
} {
  const { state, reload } = useLoad<DigestSettings>(
    enabled,
    '/v1/me/notification-digest',
    readDigest,
  );
  const save = useCallback(async (form: DigestForm) => {
    const body = digestBodyOf(form);
    if (!body) throw new Error('Formulaire invalide.');
    await api('PUT', '/v1/me/notification-digest', body);
  }, []);
  return { state, reload, save };
}

// — Jetons d'accès personnels ——————————————————————————————————————————————————

export function usePats(enabled: boolean): {
  state: ProfileLoad<PatView[]>;
  reload: () => void;
  create: (form: PatForm) => Promise<{ token: string; view: PatView }>;
  revoke: (id: string) => Promise<void>;
} {
  const { state, reload } = useLoad<PatView[]>(enabled, '/v1/me/tokens', readPats);
  const create = useCallback(async (form: PatForm) => {
    const body = patBodyOf(form);
    if (!body) throw new Error('Formulaire invalide.');
    const created = readPatCreated(await api<unknown>('POST', '/v1/me/tokens', body));
    if (!created) throw new Error('Réponse du compte illisible.');
    return created;
  }, []);
  const revoke = useCallback(async (id: string) => {
    await api('DELETE', `/v1/me/tokens/${encodeURIComponent(id)}`);
  }, []);
  return { state, reload, create, revoke };
}

// — Favoris (ordre) ————————————————————————————————————————————————————————————

export function useFavorites(enabled: boolean): {
  state: ProfileLoad<Pin[]>;
  reload: () => void;
  saveOrder: (ids: readonly string[]) => Promise<void>;
} {
  const { state, reload } = useLoad<Pin[]>(
    enabled,
    '/v1/me/pins',
    (raw) => readPins(raw).favorites,
  );
  const saveOrder = useCallback(async (ids: readonly string[]) => {
    const body = orderBodyOf(ids);
    if (!body) throw new Error('Ordre invalide.');
    await api('PUT', '/v1/me/pins/order', body);
  }, []);
  return { state, reload, saveOrder };
}
