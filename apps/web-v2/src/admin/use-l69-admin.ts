import { useCallback, useEffect, useState } from 'react';
import { api } from '@athena/web-core';
import { readableOf } from '../settings/use-settings';
import {
  readDeliveries,
  readEraseResult,
  readFieldTypes,
  readPlatformStatus,
  readPluginInstalled,
  readPlugins,
  readWebhookCreated,
  readWebhooks,
  type EraseResult,
  type PluginView,
  type WebhookCreated,
  type WebhookDelivery,
  type WebhookEndpoint,
} from './l69-model';

/**
 * Les lectures et écritures des quatre sections de l'Administration livrées en L69 (`/admin/:s`, phase J,
 * dernier lot de la phase) : plugins (`/v1/plugins`), webhooks (`/v1/webhooks`, livraisons et rejeu), état de
 * la plateforme (`/v1/admin/platform-status`, lecture seule), RGPD (`/v1/admin/users/:subject/…`) et types de
 * champ (`/v1/field-types`). Toutes les écritures sont réservées au rôle `athena-admin` côté serveur ; la route
 * `/admin` le garantit déjà (D-36).
 *
 * Règle de la phase J : chaque écriture est précédée, côté interface, de l'aperçu d'impact calculé côté client
 * depuis les lectures et le formulaire, rendu dans la fenêtre avant « Valider » (B-19, B-25).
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
// Webhooks (`/v1/webhooks`, `/v1/webhooks/:id/deliveries`, `POST …/deliveries/:id/replay`)

/** Les abonnements webhooks de l'organisation (`GET /v1/webhooks`). */
export function useWebhooks(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/webhooks', readWebhooks, run, on);
  return { state, reload };
}

/** Les livraisons d'un abonnement (`GET /v1/webhooks/:id/deliveries`). */
export function useWebhookDeliveries(endpointId: string | null) {
  const [run, reload] = useRunner();
  const state = useLoad(
    `/v1/webhooks/${enc(endpointId ?? '')}/deliveries`,
    readDeliveries,
    run,
    endpointId !== null,
  );
  return { state, reload };
}

/** Les écritures des webhooks (réservées à `athena-admin`). */
export function useWebhookWrites(reload: () => void, reloadDeliveries?: () => void) {
  /** `POST /v1/webhooks` : crée l'abonnement et renvoie `{ endpoint, secret }` (secret affiché une seule fois). */
  const create = useCallback(
    async (body: Record<string, unknown>): Promise<WebhookCreated> => {
      const raw = await api<unknown>('POST', '/v1/webhooks', body);
      const created = readWebhookCreated(raw);
      if (created === null) throw new Error('Réponse illisible');
      reload();
      return created;
    },
    [reload],
  );
  /** `POST /v1/webhooks/deliveries/:id/replay` → 204 : la livraison repasse en attente. */
  const replay = useCallback(
    async (deliveryId: string): Promise<void> => {
      await api<void>('POST', `/v1/webhooks/deliveries/${enc(deliveryId)}/replay`);
      reloadDeliveries?.();
    },
    [reloadDeliveries],
  );
  return { create, replay };
}

// ————————————————————————————————————————————————————————————————————————————
// Plugins (`/v1/plugins`)

/** Les plugins installés de l'organisation (`GET /v1/plugins`). */
export function usePlugins(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/plugins', readPlugins, run, on);
  return { state, reload };
}

/** Les types de champ disponibles, natifs et fournis par les plugins actifs (`GET /v1/field-types`). */
export function useFieldTypes(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/field-types', readFieldTypes, run, on);
  return { state, reload };
}

/** Les écritures des plugins (réservées à `athena-admin`). */
export function usePluginWrites(reload: () => void) {
  /** `POST /v1/plugins` : installe un paquet signé ; renvoie `{ id, version }`. */
  const install = useCallback(
    async (body: Record<string, unknown>): Promise<{ id: string; version: string }> => {
      const raw = await api<unknown>('POST', '/v1/plugins', body);
      const installed = readPluginInstalled(raw);
      if (installed === null) throw new Error('Réponse illisible');
      reload();
      return installed;
    },
    [reload],
  );
  /** `POST /v1/plugins/:id/:state` (`enable`/`disable`) → 204. */
  const toggle = useCallback(
    async (id: string, enable: boolean): Promise<void> => {
      await api<void>('POST', `/v1/plugins/${enc(id)}/${enable ? 'enable' : 'disable'}`);
      reload();
    },
    [reload],
  );
  /** `DELETE /v1/plugins/:id?keepData=true` → 204 (désinstallation, données du plugin conservées ou non). */
  const uninstall = useCallback(
    async (id: string, keepData: boolean): Promise<void> => {
      await api<void>(
        'DELETE',
        `/v1/plugins/${enc(id)}${keepData ? '?keepData=true' : ''}`,
      );
      reload();
    },
    [reload],
  );
  return { install, toggle, uninstall };
}

// ————————————————————————————————————————————————————————————————————————————
// État de la plateforme (`/v1/admin/platform-status`, lecture seule)

/** L'état de la plateforme (`GET /v1/admin/platform-status`) : des comptes, jamais de contenu. */
export function usePlatformStatus(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/admin/platform-status', readPlatformStatus, run, on);
  return { state, reload };
}

// ————————————————————————————————————————————————————————————————————————————
// RGPD (`/v1/admin/users/:subject/data-export`, `POST …/erase`)

/** L'effacement d'un compte (`POST /v1/admin/users/:subject/erase`, confirmation renforcée, audité). */
export function useRgpdWrites() {
  const erase = useCallback(
    async (subject: string, body: { confirm: 'effacer' }): Promise<EraseResult> => {
      const raw = await api<unknown>('POST', `/v1/admin/users/${enc(subject)}/erase`, body);
      const result = readEraseResult(raw);
      if (result === null) throw new Error('Réponse illisible');
      return result;
    },
    [],
  );
  return { erase };
}

export type { WebhookEndpoint, WebhookDelivery, PluginView };
