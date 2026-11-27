import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  api,
  errorMessage,
  useStreamEvent,
  useTicketChanges,
  type Artifact,
  type TrackerDefinition,
} from '@athena/web-core';
import { projectOf } from '../shell/drawer/ticket-param';
import {
  entriesOf,
  neighborOf,
  parseCitations,
  parseLinks,
  type DocCitation,
  type LinkEntry,
  type LinkRow,
  type NeighborState,
} from './links-model';

const enc = encodeURIComponent;

/** Combien d'autres tickets se lisent en même temps (un ticket relié = une lecture ; le serveur limite la cadence). */
const PARALLEL_READS = 6;

/** Lit les éléments par lots de `PARALLEL_READS` et rend chaque résultat dès qu'il arrive. */
async function eachLimited<T>(
  items: readonly T[],
  work: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++] as T;
      await work(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL_READS, items.length) }, worker));
}

type TrackerReads = Map<string, Promise<TrackerDefinition | null>>;

/** Un ticket relié : le ticket, puis la définition de son tracker (une fois par tracker) pour nommer son statut et son type. */
async function readNeighbor(key: string, trackers: TrackerReads): Promise<NeighborState> {
  const project = projectOf(key);
  if (project === null) return 'unreadable';
  try {
    const artifact = await api<Artifact>(
      'GET',
      `/v1/projects/${enc(project)}/artifacts/${enc(key)}`,
    );
    const id = `${project}/${artifact.trackerKey}`;
    let definition = trackers.get(id);
    if (!definition) {
      definition = api<TrackerDefinition>(
        'GET',
        `/v1/projects/${enc(project)}/trackers/${enc(artifact.trackerKey)}`,
      ).catch(() => null);
      trackers.set(id, definition);
    }
    return neighborOf(artifact, await definition);
  } catch {
    return 'unreadable';
  }
}

export type LinksLoad =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; rows: LinkRow[] };

export interface TicketLinks {
  load: LinksLoad;
  /** Les liens avec ce qu'on sait de l'autre ticket (vide tant que les liens ne sont pas lus). */
  entries: LinkEntry[];
  /** Tous les tickets reliés sont lus (ou illisibles) : les décomptes qui en dépendent (Tests) sont définitifs. */
  settled: boolean;
  reload: () => void;
}

/**
 * Les liens d'un ticket (`Core_listLinks`) et, pour chacun, l'autre ticket (titre, statut, type de tracker). Les liens s'affichent dès
 * qu'ils sont lus ; les tickets reliés se complètent un à un. Relu quand le flux repart (`resync`), quand un ticket relié change (flux
 * `ticket`) et sur `reload` (après un ajout, un retrait ou un acquittement).
 */
export function useTicketLinks(project: string, ticketKey: string): TicketLinks {
  const [run, setRun] = useState(0);
  const [load, setLoad] = useState<LinksLoad>({ status: 'loading' });
  const [neighbors, setNeighbors] = useState<Record<string, NeighborState>>({});
  const [settled, setSettled] = useState(false);
  const trackers = useRef<TrackerReads>(new Map());
  const known = useRef<Set<string>>(new Set());

  useEffect(() => {
    let live = true;
    trackers.current = new Map();
    setSettled(false);
    void (async () => {
      let rows: LinkRow[];
      try {
        rows = parseLinks(
          await api<unknown>(
            'GET',
            `/v1/projects/${enc(project)}/artifacts/${enc(ticketKey)}/links`,
          ),
        );
      } catch (error) {
        if (live) setLoad({ status: 'error', message: errorMessage(error) });
        return;
      }
      if (!live) return;
      setLoad({ status: 'ready', rows });
      const keys = [...new Set(rows.flatMap((row) => (row.other === null ? [] : [row.other])))];
      known.current = new Set(keys);
      // les tickets qui ne sont plus reliés sortent de la liste ; les autres gardent leur ligne le temps d'être relus
      setNeighbors((current) =>
        Object.fromEntries(Object.entries(current).filter(([k]) => keys.includes(k))),
      );
      await eachLimited(keys, async (key) => {
        const neighbor = await readNeighbor(key, trackers.current);
        if (live) setNeighbors((current) => ({ ...current, [key]: neighbor }));
      });
      if (live) setSettled(true);
    })();
    return () => {
      live = false;
    };
  }, [project, ticketKey, run]);

  // Un changement de l'un des tickets reliés relit les liens (statut, titre, suspicion propagée). Les modifications de ce ticket n'y
  // changent rien : la fiche les connaît déjà, et un lien devient suspect quand l'autre côté change.
  const reload = useCallback(() => setRun((n) => n + 1), []);
  useTicketChanges(project, (change) => {
    if (known.current.has(change.key)) reload();
  });
  useStreamEvent('resync', reload);

  const entries = useMemo(
    () => (load.status === 'ready' ? entriesOf(load.rows, neighbors) : []),
    [load, neighbors],
  );
  return { load, entries, settled: load.status === 'ready' && settled, reload };
}

export type CitationsLoad =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; citations: DocCitation[] };

export interface TicketCitations {
  load: CitationsLoad;
  reload: () => void;
}

/** Les citations de documents du ticket (`Integrations_docLinks`) : le bandeau « Citation suspecte » et la section de l'onglet Liens. */
export function useTicketCitations(project: string, ticketKey: string): TicketCitations {
  const [run, setRun] = useState(0);
  const [load, setLoad] = useState<CitationsLoad>({ status: 'loading' });
  useEffect(() => {
    let live = true;
    api<unknown>('GET', `/v1/projects/${enc(project)}/artifacts/${enc(ticketKey)}/doc-links`).then(
      (raw) => live && setLoad({ status: 'ready', citations: parseCitations(raw) }),
      () => live && setLoad({ status: 'error' }),
    );
    return () => {
      live = false;
    };
  }, [project, ticketKey, run]);
  const reload = useCallback(() => setRun((n) => n + 1), []);
  useStreamEvent('resync', reload);
  return { load, reload };
}
