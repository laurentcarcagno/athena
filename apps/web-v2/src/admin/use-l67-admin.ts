import { useCallback, useEffect, useState } from 'react';
import { api } from '@athena/web-core';
import { readOptions, type Option } from '../create/create-model';
import { readableOf } from '../settings/use-settings';
import {
  readFieldTypes,
  readSharedFields,
  type SharedFieldView,
} from '../settings/tracker-fields-model';
import {
  readCoverageRules,
  readExportYaml,
  readImportResult,
  readLinkTypes,
  readProjectTemplates,
  readResolvedTemplate,
  readTemplateStatus,
  readTemplateVersions,
  readTrackerTemplates,
  readTrackerTypes,
  readUpgradeReport,
  type CoverageRuleView,
  type LinkTypeView,
  type ProjectTemplateView,
  type ResolvedTemplateView,
  type TemplateStatusView,
  type TemplateVersionView,
  type TrackerTemplateView,
  type TrackerTypeView,
  type UpgradeReportView,
} from './l67-model';

/**
 * Les lectures et écritures des six sections d'organisation de l'Administration livrées en L67 (`/admin/:s`,
 * phase J) : types de tracker, gabarits de tracker, gabarits de projet versionnés, types de lien, règles de
 * couverture et champs partagés de l'organisation. Toutes les écritures sont réservées au rôle `athena-admin`
 * côté serveur (`@Roles('athena-admin')`) ; la route `/admin` le garantit déjà.
 *
 * Règle de la phase J : chaque écriture est précédée, côté interface, de l'aperçu d'impact rendu dans la fenêtre
 * avant le bouton « Valider » — calculé côté client depuis les lectures (B-19, B-23), sauf la montée de version
 * d'un projet dont l'API fournit le rapport (`POST …/template/upgrade-preview`).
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
// Types de tracker (`/v1/tracker-types`)

/** Les types de tracker (`GET /v1/tracker-types`). */
export function useTrackerTypes(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/tracker-types', readTrackerTypes, run, on);
  return { state, reload };
}

/** Les écritures sur les types de tracker (réservées à `athena-admin` côté serveur). */
export function useTrackerTypeWrites(reload: () => void) {
  const create = useCallback(
    async (body: Record<string, unknown>): Promise<string> => {
      const raw = await api<unknown>('POST', '/v1/tracker-types', body);
      reload();
      return typeof raw === 'object' &&
        raw !== null &&
        typeof (raw as { key?: unknown }).key === 'string'
        ? (raw as { key: string }).key
        : (body['key'] as string);
    },
    [reload],
  );
  const update = useCallback(
    async (key: string, body: Record<string, unknown>): Promise<void> => {
      await api<void>('PUT', `/v1/tracker-types/${enc(key)}`, body);
      reload();
    },
    [reload],
  );
  const remove = useCallback(
    async (key: string): Promise<void> => {
      await api<void>('DELETE', `/v1/tracker-types/${enc(key)}`);
      reload();
    },
    [reload],
  );
  return { create, update, remove };
}

// ————————————————————————————————————————————————————————————————————————————
// Gabarits de tracker (`/v1/tracker-templates`)

/** Les gabarits de tracker (`GET /v1/tracker-templates`, admin et pm). */
export function useTrackerTemplates(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/tracker-templates', readTrackerTemplates, run, on);
  return { state, reload };
}

/** Les écritures sur les gabarits de tracker (réservées à `athena-admin` côté serveur). */
export function useTrackerTemplateWrites(reload: () => void) {
  const create = useCallback(
    async (body: Record<string, unknown>): Promise<string> => {
      const raw = await api<unknown>('POST', '/v1/tracker-templates', body);
      reload();
      return typeof raw === 'object' &&
        raw !== null &&
        typeof (raw as { key?: unknown }).key === 'string'
        ? (raw as { key: string }).key
        : (body['key'] as string);
    },
    [reload],
  );
  const update = useCallback(
    async (key: string, body: Record<string, unknown>): Promise<void> => {
      await api<void>('PUT', `/v1/tracker-templates/${enc(key)}`, body);
      reload();
    },
    [reload],
  );
  const remove = useCallback(
    async (key: string): Promise<void> => {
      await api<void>('DELETE', `/v1/tracker-templates/${enc(key)}`);
      reload();
    },
    [reload],
  );
  return { create, update, remove };
}

/** Les trackers d'un projet (`GET /v1/projects/:p/trackers`), pour reprendre un tracker en gabarit. */
export function useProjectTrackers(project: string | null, on = true) {
  const [run, reload] = useRunner();
  const path = project === null ? '' : `/v1/projects/${enc(project)}/trackers`;
  const state = useLoad(path, readOptions, run, on && project !== null);
  return { state, reload };
}

// ————————————————————————————————————————————————————————————————————————————
// Gabarits de projet versionnés (`/v1/project-templates`)

/** Les gabarits de projet (`GET /v1/project-templates`). */
export function useProjectTemplates(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/project-templates', readProjectTemplates, run, on);
  return { state, reload };
}

/** Les écritures et opérations de versioning des gabarits de projet (réservées à `athena-admin` côté serveur). */
export function useProjectTemplateOps(reload: () => void) {
  const create = useCallback(
    async (body: Record<string, unknown>): Promise<{ key: string; trackers: string[] }> => {
      const raw = await api<unknown>('POST', '/v1/project-templates', body);
      reload();
      if (raw && typeof raw === 'object' && typeof (raw as { key?: unknown }).key === 'string')
        return {
          key: (raw as { key: string }).key,
          trackers: Array.isArray((raw as { trackers?: unknown }).trackers)
            ? ((raw as { trackers: unknown[] }).trackers as string[])
            : [],
        };
      return { key: body['key'] as string, trackers: [] };
    },
    [reload],
  );
  const update = useCallback(
    async (key: string, body: Record<string, unknown>): Promise<void> => {
      await api<void>('PUT', `/v1/project-templates/${enc(key)}`, body);
      reload();
    },
    [reload],
  );
  const remove = useCallback(
    async (key: string): Promise<void> => {
      await api<void>('DELETE', `/v1/project-templates/${enc(key)}`);
      reload();
    },
    [reload],
  );
  /** `POST …/:key/publish` : fige une version immuable (sans numéro, la suivante). */
  const publish = useCallback(
    async (key: string, body: { version?: string }): Promise<{ key: string; version: string }> => {
      const raw = await api<unknown>('POST', `/v1/project-templates/${enc(key)}/publish`, body);
      reload();
      const version =
        raw && typeof raw === 'object' && typeof (raw as { version?: unknown }).version === 'string'
          ? (raw as { version: string }).version
          : (body.version ?? '');
      return { key, version };
    },
    [reload],
  );
  /** `GET …/:key/versions` : les versions publiées. */
  const versions = useCallback(
    async (key: string): Promise<TemplateVersionView[]> =>
      readTemplateVersions(await api<unknown>('GET', `/v1/project-templates/${enc(key)}/versions`)),
    [],
  );
  /** `GET …/:key/resolved` : le gabarit résolu (héritage appliqué), aperçu avant publication. */
  const resolved = useCallback(async (key: string): Promise<ResolvedTemplateView> => {
    const raw = await api<unknown>('GET', `/v1/project-templates/${enc(key)}/resolved`);
    const view = readResolvedTemplate(raw);
    if (view === null) throw new Error('Réponse illisible');
    return view;
  }, []);
  /** `GET …/:key/export` : le YAML d'export (téléchargé en blob côté vue). */
  const exportYaml = useCallback(async (key: string): Promise<{ key: string; yaml: string }> => {
    const raw = await api<unknown>('GET', `/v1/project-templates/${enc(key)}/export`);
    const view = readExportYaml(raw);
    if (view === null) throw new Error('Réponse illisible');
    return view;
  }, []);
  /** `POST …/import` : importe un fichier YAML (crée ou remplace le brouillon de même clé). */
  const importYaml = useCallback(
    async (yaml: string): Promise<{ key: string; created: boolean }> => {
      const raw = await api<unknown>('POST', '/v1/project-templates/import', { yaml });
      reload();
      const view = readImportResult(raw);
      if (view === null) throw new Error('Réponse illisible');
      return view;
    },
    [reload],
  );
  return { create, update, remove, publish, versions, resolved, exportYaml, importYaml };
}

// ————————————————————————————————————————————————————————————————————————————
// Montée de version du gabarit d'un projet (`/v1/projects/:p/template…`)

/** L'état du gabarit d'un projet (`GET /v1/projects/:p/template`). */
export function useTemplateStatus(project: string | null, on = true) {
  const [run, reload] = useRunner();
  const path = project === null ? '' : `/v1/projects/${enc(project)}/template`;
  const state = useLoad(path, readTemplateStatus, run, on && project !== null);
  return { state, reload };
}

/** La montée de version d'un projet : aperçu d'impact fourni par l'API, puis application. */
export function useTemplateUpgrade() {
  /** `POST …/template/upgrade-preview` : le rapport d'impact, sans rien modifier (règle de la phase J). */
  const preview = useCallback(
    async (project: string, version?: string): Promise<UpgradeReportView> => {
      const raw = await api<unknown>(
        'POST',
        `/v1/projects/${enc(project)}/template/upgrade-preview`,
        version === undefined ? {} : { version },
      );
      const report = readUpgradeReport(raw);
      if (report === null) throw new Error('Réponse illisible');
      return report;
    },
    [],
  );
  /** `POST …/template/upgrade` : applique la montée de version (après l'aperçu). */
  const apply = useCallback(
    async (project: string, version?: string): Promise<UpgradeReportView> => {
      const raw = await api<unknown>(
        'POST',
        `/v1/projects/${enc(project)}/template/upgrade`,
        version === undefined ? {} : { version },
      );
      const report = readUpgradeReport(raw);
      if (report === null) throw new Error('Réponse illisible');
      return report;
    },
    [],
  );
  return { preview, apply };
}

// ————————————————————————————————————————————————————————————————————————————
// Types de lien (`/v1/link-types`)

/** Les types de lien de l'organisation (`GET /v1/link-types`). */
export function useLinkTypes(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/link-types', readLinkTypes, run, on);
  return { state, reload };
}

/** Les écritures sur les types de lien (réservées à `athena-admin` côté serveur). */
export function useLinkTypeWrites(reload: () => void) {
  const create = useCallback(
    async (body: Record<string, unknown>): Promise<string> => {
      const raw = await api<unknown>('POST', '/v1/link-types', body);
      reload();
      return typeof raw === 'object' &&
        raw !== null &&
        typeof (raw as { key?: unknown }).key === 'string'
        ? (raw as { key: string }).key
        : (body['key'] as string);
    },
    [reload],
  );
  const update = useCallback(
    async (key: string, body: Record<string, unknown>): Promise<void> => {
      await api<void>('PUT', `/v1/link-types/${enc(key)}`, body);
      reload();
    },
    [reload],
  );
  const remove = useCallback(
    async (key: string): Promise<void> => {
      await api<void>('DELETE', `/v1/link-types/${enc(key)}`);
      reload();
    },
    [reload],
  );
  return { create, update, remove };
}

// ————————————————————————————————————————————————————————————————————————————
// Règles de couverture de l'organisation (`/v1/coverage-rules`)

/** Les règles de couverture de l'organisation (`GET /v1/coverage-rules`). */
export function useCoverageRules(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/coverage-rules', readCoverageRules, run, on);
  return { state, reload };
}

/** Les écritures sur les règles de couverture de l'organisation (réservées à `athena-admin` côté serveur). */
export function useCoverageRuleWrites(reload: () => void) {
  const create = useCallback(
    async (body: Record<string, unknown>): Promise<string> => {
      const raw = await api<unknown>('POST', '/v1/coverage-rules', body);
      reload();
      return typeof raw === 'object' &&
        raw !== null &&
        typeof (raw as { key?: unknown }).key === 'string'
        ? (raw as { key: string }).key
        : (body['key'] as string);
    },
    [reload],
  );
  const update = useCallback(
    async (key: string, body: Record<string, unknown>): Promise<void> => {
      await api<void>('PUT', `/v1/coverage-rules/${enc(key)}`, body);
      reload();
    },
    [reload],
  );
  const remove = useCallback(
    async (key: string): Promise<void> => {
      await api<void>('DELETE', `/v1/coverage-rules/${enc(key)}`);
      reload();
    },
    [reload],
  );
  return { create, update, remove };
}

// ————————————————————————————————————————————————————————————————————————————
// Champs partagés de l'organisation (`/v1/shared-fields`)

/** Les champs partagés de l'organisation (`GET /v1/shared-fields`). */
export function useOrgSharedFields(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/shared-fields', readSharedFields, run, on);
  return { state, reload };
}

/** Les types de champ proposés (`GET /v1/field-types`) : natifs et plugins. */
export function useFieldTypes(on = true) {
  const [run, reload] = useRunner();
  const state = useLoad('/v1/field-types', readFieldTypes, run, on);
  return { state, reload };
}

/** Les écritures sur les champs partagés de l'organisation (réservées à `athena-admin` côté serveur). */
export function useOrgSharedFieldWrites(reload: () => void) {
  const upsert = useCallback(
    async (
      key: string,
      body: { label: string; type: string; config: Record<string, unknown> },
    ): Promise<void> => {
      await api<void>('PUT', `/v1/shared-fields/${enc(key)}`, body);
      reload();
    },
    [reload],
  );
  const remove = useCallback(
    async (key: string): Promise<void> => {
      await api<void>('DELETE', `/v1/shared-fields/${enc(key)}`);
      reload();
    },
    [reload],
  );
  return { upsert, remove };
}

export type {
  CoverageRuleView,
  LinkTypeView,
  Option,
  ProjectTemplateView,
  SharedFieldView,
  TrackerTemplateView,
  TrackerTypeView,
};
