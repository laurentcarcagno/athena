import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  api,
  currentUser,
  useStreamEvent,
  useTicketChanges,
  type Hit,
  type SearchResult,
} from '@athena/web-core';
import { parseWorklog } from '../ticket/time-model';
import { usePreferences } from '../preferences/provider';
import { useSession } from '../session/session';
import { BASENAME } from '../router';
import {
  MY_TICKETS_QUERY,
  SUSPECT_QUERY,
  SHEET_TICKET_LIMIT,
  homeRedirectTarget,
  myEntriesOf,
  projectOfHit,
  readPpmSettings,
  readSearchTotal,
  weekDaysOf,
  type CellChange,
  type Sheet,
  type SheetEntry,
  type SheetRow,
} from './work-model';

const enc = encodeURIComponent;

export type WorkLoad<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; value: T };

/** Exécute une lecture et la rejoue quand un ticket change (SSE) ou quand le flux repart (`resync`). */
function useWorkData<T>(
  path: string,
  read: (raw: unknown) => T | null,
): { state: WorkLoad<T>; reload: () => void } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<WorkLoad<T>>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    api<unknown>('GET', path)
      .then((raw) => {
        if (!live) return;
        const value = read(raw);
        setState(
          value === null
            ? { status: 'error', message: 'forme illisible' }
            : { status: 'ready', value },
        );
      })
      .catch((error: unknown) => {
        if (live)
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          });
      });
    return () => {
      live = false;
    };
  }, [path, run]); // eslint-disable-line react-hooks/exhaustive-deps -- `read` est stable (module)
  const reload = useCallback(() => setRun((n) => n + 1), []);
  useTicketChanges(undefined, reload);
  useStreamEvent('resync', reload);
  return { state, reload };
}

/** `GET /v1/ppm-settings` : la durée de la journée ouvrée, affichée dans l'en-tête de la feuille. */
export function useWorkdayMinutes(): { state: WorkLoad<{ workdayMinutes: number }> } {
  return useWorkData('/v1/ppm-settings', readPpmSettings);
}

/** Le nombre de liens suspects sur mes tickets (`GET /v1/search?q=suspect() AND assignee = currentUser()`, total seulement). */
export function useSuspectCount(): { state: WorkLoad<number>; reload: () => void } {
  return useWorkData(`/v1/search?q=${enc(SUSPECT_QUERY)}&limit=1&offset=0`, readSearchTotal);
}

/**
 * La feuille de temps hebdomadaire : mes tickets ouverts (`GET /v1/search?q=assignee = currentUser() AND category != done`),
 * puis le temps passé de chacun (`Worklog_forTicket`), réduit à mes saisies. `reload` relit tout.
 */
export function useWorkSheet(): { state: WorkLoad<Sheet>; reload: () => void } {
  const [run, setRun] = useState(0);
  const [state, setState] = useState<WorkLoad<Sheet>>({ status: 'loading' });
  const { state: session } = useSession();
  const sessionReady = session.status === 'ready';
  useEffect(() => {
    if (!sessionReady) return undefined; // la coque bloque avant la session ; on attend l'identifiant de la personne
    let live = true;
    setState({ status: 'loading' });
    const days = weekDaysOf(Date.now());
    const me = currentUser()?.id;
    api<SearchResult>(
      'GET',
      `/v1/search?q=${enc(MY_TICKETS_QUERY)}&limit=${SHEET_TICKET_LIMIT}&offset=0`,
    )
      .then(async (result) => {
        const hits = (result?.hits ?? []) as Hit[];
        const rows = await Promise.all(
          hits.map(async (hit): Promise<SheetRow> => {
            const project = projectOfHit(hit);
            let entries: SheetEntry[] = [];
            try {
              const raw = await api<unknown>(
                'GET',
                `/v1/projects/${enc(project)}/artifacts/${enc(hit.key)}/worklog`,
              );
              entries = myEntriesOf(parseWorklog(raw).rows, me);
            } catch {
              // ticket illisible : la ligne reste, sans saisies (l'écriture dira si elle est refusée)
            }
            return {
              project,
              key: hit.key,
              title: typeof hit.title === 'string' ? hit.title : '',
              entries,
            };
          }),
        );
        if (live) setState({ status: 'ready', value: { rows, days } });
      })
      .catch((error: unknown) => {
        if (live)
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          });
      });
    return () => {
      live = false;
    };
  }, [run, sessionReady]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  useTicketChanges(undefined, reload);
  useStreamEvent('resync', reload);
  return { state, reload };
}

/**
 * Soumet la feuille : pour chaque case modifiée, retire mes saisies du jour (`Worklog_remove`) puis écrit la nouvelle durée
 * (`Worklog_add`) quand la case n'est pas vide. L'API n'a pas de soumission de semaine ni de mise à jour de saisie : la
 * soumission est ce lot d'écritures (une saisie remplacée est retirée puis réécrite).
 */
export async function submitSheetChanges(changes: readonly CellChange[]): Promise<void> {
  for (const change of changes) {
    for (const id of change.removeIds)
      await api('DELETE', `/v1/projects/${enc(change.project)}/worklog/${enc(id)}`);
    if (change.minutes !== null && change.minutes > 0)
      await api(
        'POST',
        `/v1/projects/${enc(change.project)}/artifacts/${enc(change.key)}/worklog`,
        { day: change.day, minutes: change.minutes, comment: '' },
      );
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Accueil : redirection d'après la préférence « home »

/** La redirection d'accueil ne s'évalue qu'une fois par document (marqueur sur `window`, globale au document). */
const HOME_CHECKED = '__athenaHomeRedirectChecked';

/** Remet le marqueur de redirection d'accueil (tests : chaque test a son propre document logique). */
export function resetHomeRedirectCheck(): void {
  delete (window as unknown as Record<string, unknown>)[HOME_CHECKED];
}

/**
 * Redirige une arrivée sur `/` depuis l'extérieur vers `/projets` quand la préférence « accueil » vaut `projects`
 * (`urls.md`, « Accueil » ; relevé L22) : l'entrée d'historique est remplacée. L'adresse du document au chargement est lue
 * dans l'entrée de navigation (`PerformanceNavigationTiming.name`) : un document chargé ailleurs (puis un clic sur
 * « Mon travail » dans le rail — navigation interne, D-04) n'est jamais redirigé, et un rechargement non plus.
 */
export function useHomeRedirect(): void {
  const { home, account } = usePreferences();
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    const seen = window as unknown as Record<string, unknown>;
    if (seen[HOME_CHECKED] || account !== 'ready' || location.pathname !== '/') return;
    seen[HOME_CHECKED] = true;
    const entries = performance.getEntriesByType?.('navigation') as
      | PerformanceNavigationTiming[]
      | undefined;
    const entry = entries?.[0];
    const initialPath = entry ? new URL(entry.name).pathname : window.location.pathname;
    const navType = entry?.type ?? 'navigate';
    const target = homeRedirectTarget({ initialPath, basename: BASENAME, navType, home });
    if (target) navigate(target, { replace: true });
  }, [account, home, location.pathname, navigate]);
}
