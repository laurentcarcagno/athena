import { useEffect, useState } from 'react';
import { api } from '@athena/web-core';
import type { PortfolioCreateBody, PortfolioPatch, ProjectBody } from './portfolio-admin-model';

const enc = encodeURIComponent;

/** Les rôles qui créent, modifient et suppriment un portefeuille (`Portfolio_create`, `_update`, `_remove`). */
export const MANAGE_ROLES = ['admin', 'pmo'] as const;
/** Les rôles qui rattachent, règlent et retirent un projet (`Portfolio_setProject`, `_removeProject`). */
export const PROJECT_ROLES = ['admin', 'pmo', 'pm'] as const;

export interface ProjectOption {
  key: string;
  name: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export function readProjectOptions(raw: unknown): ProjectOption[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((row) =>
      isRecord(row) && typeof row['key'] === 'string' && row['key'] !== ''
        ? [{ key: row['key'], name: typeof row['name'] === 'string' ? row['name'] : row['key'] }]
        : [],
    )
    .sort((a, b) => a.key.localeCompare(b.key));
}

export type OptionsLoad =
  | { status: 'idle' | 'loading' | 'error' }
  | { status: 'ready'; projects: ProjectOption[] };

/** Les projets de l'organisation (`GET /v1/projects`), lus quand la fenêtre de rattachement s'ouvre. */
export function useProjectOptions(on: boolean): OptionsLoad {
  const [load, setLoad] = useState<OptionsLoad>({ status: 'idle' });
  useEffect(() => {
    if (!on) return undefined;
    let live = true;
    setLoad({ status: 'loading' });
    api<unknown>('GET', '/v1/projects').then(
      (raw) => live && setLoad({ status: 'ready', projects: readProjectOptions(raw) }),
      () => live && setLoad({ status: 'error' }),
    );
    return () => {
      live = false;
    };
  }, [on]);
  return load;
}

export const createPortfolio = (body: PortfolioCreateBody) =>
  api<unknown>('POST', '/v1/portfolios', body);

export const updatePortfolio = (key: string, patch: PortfolioPatch) =>
  api<unknown>('PATCH', `/v1/portfolios/${enc(key)}`, patch);

export const removePortfolio = (key: string) =>
  api<unknown>('DELETE', `/v1/portfolios/${enc(key)}`);

export const setPortfolioProject = (key: string, project: string, body: ProjectBody) =>
  api<unknown>('PUT', `/v1/portfolios/${enc(key)}/projects/${enc(project)}`, body);

export const removePortfolioProject = (key: string, project: string) =>
  api<unknown>('DELETE', `/v1/portfolios/${enc(key)}/projects/${enc(project)}`);
