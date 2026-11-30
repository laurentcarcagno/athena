import { useMemo } from 'react';
import { api } from '@athena/web-core';
import { useReportData } from './use-reports';
import { downloadTextFile } from './tracabilite-model';
import {
  parseConformity,
  parseImportReport,
  parseTailoring,
  parseTemplateStatus,
  type AdvanceInput,
  type Conformity,
  type ImportReport,
  type TailoringInput,
  type TailoringView,
  type TemplateStatus,
} from './conformite-model';

const enc = encodeURIComponent;

/**
 * Les lectures du rapport Conformité (`/p/:p/rapports/conformite`, L49) : conformité par clause et catégorie
 * (`GET …/conformity[?category=…]`), tailoring posé (`GET …/tailoring`) et gabarit appliqué avec ses phases,
 * critères et gate (`GET …/template`). Chaque lecture est rejouée quand un ticket du projet change (SSE `ticket`)
 * ou quand le flux repart (`resync`), comme les autres rapports (L47/L48).
 */

/** `GET /v1/projects/:p/conformity[?category=…]` : taux de conformité par clause et par catégorie. `category` nul : la catégorie du projet. */
export function useConformity(p: string, category: string | null) {
  const path = useMemo(
    () => `/v1/projects/${enc(p)}/conformity${category ? `?category=${enc(category)}` : ''}`,
    [p, category],
  );
  return useReportData<Conformity | null>(path, null, parseConformity, p);
}

/** `GET /v1/projects/:p/tailoring` : les décisions de tailoring posées (clause × catégorie). */
export function useTailoring(p: string) {
  return useReportData<TailoringView[]>(`/v1/projects/${enc(p)}/tailoring`, [], parseTailoring, p);
}

/** `GET /v1/projects/:p/template` : phases datées, critères et gate du gabarit appliqué au projet. */
export function useTemplateStatus(p: string) {
  return useReportData<TemplateStatus | null>(
    `/v1/projects/${enc(p)}/template`,
    null,
    parseTemplateStatus,
    p,
  );
}

// — Écritures ——————————————————————————————————————————————————————————————————

/** `POST /v1/projects/:p/clauses/import` : importe les clauses d'un CSV ; rend le rapport ligne par ligne. */
export async function importClauses(
  p: string,
  input: { csv: string; standard?: string; tracker?: string },
): Promise<ImportReport> {
  const raw = await api<unknown>('POST', `/v1/projects/${enc(p)}/clauses/import`, {
    csv: input.csv,
    ...(input.standard ? { standard: input.standard } : {}),
    ...(input.tracker ? { tracker: input.tracker } : {}),
  });
  const report = parseImportReport(raw);
  if (!report) throw new Error('rapport d’import illisible');
  return report;
}

/** `PUT /v1/projects/:p/tailoring` : pose un tailoring (non applicable / modifié) avec sa justification. */
export async function setTailoring(p: string, input: TailoringInput): Promise<void> {
  await api('PUT', `/v1/projects/${enc(p)}/tailoring`, input);
}

/** `DELETE /v1/projects/:p/tailoring/:category/:clause` : retire un tailoring (la clause redevient applicable). */
export async function clearTailoring(p: string, category: string, clause: string): Promise<void> {
  await api(
    'DELETE',
    `/v1/projects/${enc(p)}/tailoring/${category === '*' ? '_all' : enc(category)}/${enc(clause)}`,
  );
}

/** `PUT /v1/projects/:p/template/phase/criteria` : confirme ou annule un critère manuel du passage en cours. */
export async function checkCriterion(
  p: string,
  input: { stage: 'exit' | 'entry'; label: string; checked: boolean; note?: string },
): Promise<void> {
  await api('PUT', `/v1/projects/${enc(p)}/template/phase/criteria`, input);
}

/** `POST /v1/projects/:p/template/phase/advance` : passe la gate avec la décision nominative. */
export async function advancePhase(
  p: string,
  input: AdvanceInput,
): Promise<{ from: string; to: string }> {
  const raw = await api<unknown>('POST', `/v1/projects/${enc(p)}/template/phase/advance`, {
    ...(input.decision ? { decision: input.decision } : {}),
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    ...(input.heldOn ? { heldOn: input.heldOn } : {}),
  });
  if (
    !raw ||
    typeof raw !== 'object' ||
    typeof (raw as Record<string, unknown>)['from'] !== 'string' ||
    typeof (raw as Record<string, unknown>)['to'] !== 'string'
  )
    throw new Error('réponse de passage de phase illisible');
  return raw as { from: string; to: string };
}

/**
 * `GET /v1/projects/:p/conformity/export[?category=…]` : le CSV marqué de la conformité, téléchargé par le
 * navigateur sous le nom rendu par l'API.
 */
export async function exportConformityCsv(p: string, category: string | null): Promise<string> {
  const raw = await api<unknown>(
    'GET',
    `/v1/projects/${enc(p)}/conformity/export${category ? `?category=${enc(category)}` : ''}`,
  );
  const filename =
    raw &&
    typeof raw === 'object' &&
    typeof (raw as Record<string, unknown>)['filename'] === 'string'
      ? ((raw as Record<string, unknown>)['filename'] as string)
      : `conformite-${p.toLowerCase()}.csv`;
  const csv =
    raw && typeof raw === 'object' && typeof (raw as Record<string, unknown>)['csv'] === 'string'
      ? ((raw as Record<string, unknown>)['csv'] as string)
      : '';
  downloadTextFile(filename, csv, 'text/csv');
  return filename;
}
