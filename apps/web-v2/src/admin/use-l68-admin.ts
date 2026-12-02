import { useCallback, useEffect, useState } from 'react';
import { api, setFeatures, upload } from '@athena/web-core';
import { readableOf } from '../settings/use-settings';
import {
  readAppearance,
  readBrand,
  readCalendar,
  readFeatures,
  readLifecycle,
  readPpmSettings,
  type AppearanceView,
  type BrandEntry,
  type BrandKind,
  type CalendarView,
  type FeaturesView,
  type LifecycleConfigView,
  type PpmSettingsView,
} from './l68-model';

/**
 * Les lectures et écritures des cinq sections de l'Administration livrées en L68 (`/admin/:s`, phase J) :
 * modules (`/v1/features`), calendrier ouvré (`/v1/calendar`), apparence et icône de marque
 * (`/v1/appearance`, `/v1/brand`), cycle de vie (`/v1/lifecycle`) et réglages PPM (`/v1/ppm-settings`).
 * Toutes les écritures sont réservées au rôle `athena-admin` côté serveur ; la route `/admin` le garantit déjà.
 *
 * Règle de la phase J : chaque écriture est précédée, côté interface, de l'aperçu d'impact calculé côté
 * client depuis les lectures et le formulaire, rendu dans la fenêtre avant « Valider » (B-19, B-24).
 */

export type Load<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: T };

const LOADING: Load<never> = { status: 'loading' };

const enc = encodeURIComponent;

/** `GET …` avec état chargement/erreur/prêt et rechargement. */
function useLoad<T>(path: string, read: (raw: unknown) => T, run: number, on = true): Load<T> {
  const [state, setState] = useState<Load<T>>(LOADING);
  useEffect(() => {
    if (!on) return;
    let live = true;
    setState(LOADING);
    api<unknown>('GET', path)
      .then((raw) => {
        if (live) setState({ status: 'ready', value: read(raw) });
      })
      .catch((error: unknown) => {
        if (live) setState({ status: 'error', message: readableOf(error) });
      });
    return () => {
      live = false;
    };
  }, [path, run, on]); // `read` est une fonction pure, stable
  return state;
}

function useRunner(): [number, () => void] {
  const [run, setRun] = useState(0);
  return [run, useCallback(() => setRun((n) => n + 1), [])];
}

// ————————————————————————————————————————————————————————————————————————————
// Modules (`/v1/features`, `/v1/admin/features/:key`)

/** Les interrupteurs de l'organisation (`GET /v1/features`). */
export function useFeatures(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/features', readFeatures, run, on);
  return { state, reload };
}

/**
 * L'écriture d'un interrupteur (`PUT /v1/admin/features/:key`, réservé à `athena-admin`) : la carte lue en
 * réponse est reposée dans la coque (`setFeatures`) pour que le rail se mette à jour sans rechargement.
 */
export function useFeatureWrites(reload: () => void) {
  const set = useCallback(
    async (key: string, enabled: boolean): Promise<FeaturesView> => {
      const next = await api<FeaturesView>('PUT', `/v1/admin/features/${enc(key)}`, { enabled });
      setFeatures(next && typeof next === 'object' ? next : null);
      reload();
      return next;
    },
    [reload],
  );
  return { set };
}

// ————————————————————————————————————————————————————————————————————————————
// Calendrier ouvré (`/v1/calendar`, `/v1/admin/calendar`)

export function useCalendar(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/calendar', readCalendar, run, on);
  return { state, reload };
}

/** `PUT /v1/admin/calendar` (réservé à `athena-admin`) : renvoie le calendrier relu. */
export function useCalendarWrites(reload: () => void) {
  const put = useCallback(
    async (body: Record<string, unknown>): Promise<CalendarView> => {
      const raw = await api<unknown>('PUT', '/v1/admin/calendar', body);
      reload();
      return readCalendar(raw);
    },
    [reload],
  );
  return { put };
}

// ————————————————————————————————————————————————————————————————————————————
// Apparence (`/v1/appearance`, `/v1/admin/appearance`)

export function useAppearance(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/appearance', readAppearance, run, on);
  return { state, reload };
}

/** `PUT /v1/admin/appearance` (réservé à `athena-admin`) : thème par défaut et thèmes autorisés. */
export function useAppearanceWrites(reload: () => void) {
  const put = useCallback(
    async (body: Record<string, unknown>): Promise<AppearanceView> => {
      const raw = await api<unknown>('PUT', '/v1/admin/appearance', body);
      reload();
      return readAppearance(raw);
    },
    [reload],
  );
  return { put };
}

// ————————————————————————————————————————————————————————————————————————————
// Icône de marque (`/v1/brand`, `/v1/admin/brand/:theme/:kind`)

export function useBrand(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/brand', readBrand, run, on);
  return { state, reload };
}

/** Les écritures de l'icône de marque (réservées à `athena-admin`). */
export function useBrandWrites(reload: () => void) {
  /** `PUT /v1/admin/brand/:theme/:kind` : l'image part en octets bruts (`application/octet-stream`). */
  const uploadBrand = useCallback(
    async (theme: string, kind: BrandKind, file: File): Promise<BrandEntry> => {
      const raw = await upload<unknown>(
        `/v1/admin/brand/${enc(theme)}/${enc(kind)}`,
        file,
        'PUT',
      );
      reload();
      return readBrand([raw])[0] ?? {
        theme,
        kind,
        contentType: file.type,
        size: file.size,
        updatedAt: new Date().toISOString(),
      };
    },
    [reload],
  );
  /** `DELETE /v1/admin/brand/:theme/:kind` → 204 : retour à l'icône livrée du thème. */
  const remove = useCallback(
    async (theme: string, kind: BrandKind): Promise<void> => {
      await api<void>('DELETE', `/v1/admin/brand/${enc(theme)}/${enc(kind)}`);
      reload();
    },
    [reload],
  );
  return { uploadBrand, remove };
}

// ————————————————————————————————————————————————————————————————————————————
// Cycle de vie (`/v1/lifecycle`, `/v1/admin/lifecycle`, `DELETE /v1/admin/lifecycle`)

export function useLifecycle(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/lifecycle', readLifecycle, run, on);
  return { state, reload };
}

/** Les écritures du cycle de vie (réservées à `athena-admin`). */
export function useLifecycleWrites(reload: () => void) {
  /** `PUT /v1/admin/lifecycle` : remplace toute la configuration. */
  const put = useCallback(
    async (body: Record<string, unknown>): Promise<LifecycleConfigView> => {
      const raw = await api<unknown>('PUT', '/v1/admin/lifecycle', body);
      reload();
      return readLifecycle(raw);
    },
    [reload],
  );
  /** `DELETE /v1/admin/lifecycle` : rétablit la configuration d'origine. */
  const reset = useCallback(async (): Promise<LifecycleConfigView> => {
    const raw = await api<unknown>('DELETE', '/v1/admin/lifecycle');
    reload();
    return readLifecycle(raw);
  }, [reload]);
  return { put, reset };
}

// ————————————————————————————————————————————————————————————————————————————
// Réglages PPM (`/v1/ppm-settings`, `/v1/admin/ppm-settings`)

export function usePpmSettings(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/ppm-settings', readPpmSettings, run, on);
  return { state, reload };
}

/** `PUT /v1/admin/ppm-settings` (correctif partiel, réservé à `athena-admin`). */
export function usePpmSettingsWrites(reload: () => void) {
  const put = useCallback(
    async (body: Record<string, unknown>): Promise<PpmSettingsView> => {
      const raw = await api<unknown>('PUT', '/v1/admin/ppm-settings', body);
      reload();
      return readPpmSettings(raw);
    },
    [reload],
  );
  return { put };
}
