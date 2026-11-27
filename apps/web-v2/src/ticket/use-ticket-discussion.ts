import { useCallback, useEffect, useRef, useState } from 'react';
import {
  api,
  errorMessage,
  useStreamEvent,
  useTicketChanges,
  type SearchResult,
} from '@athena/web-core';
import type { TicketSuggestion } from '@athena/ui-v2';
import { parseAttachments, parseComments, type Attachment, type Comment } from './discussion-model';

const enc = encodeURIComponent;

export type DiscussionLoad<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; rows: readonly T[] };

export interface TicketDiscussion {
  comments: DiscussionLoad<Comment>;
  attachments: DiscussionLoad<Attachment>;
  /** Relit les commentaires et les pièces jointes (après un envoi, un retrait, ou un événement du flux). */
  reload: () => void;
  /**
   * Le dernier événement `comment.*`/`attachment.*` venu du flux pour ce ticket et causé par une autre personne (les nôtres sont
   * écartés par `noteOwn`) : à annoncer dans une région `role="status"`. `null` au départ.
   */
  remote: { kind: 'comment' | 'attachment'; action: 'added' | 'removed' } | null;
  /** Dit que la prochaine écriture de ce type vient de nous : l'événement du flux qui la suit n'est pas annoncé. */
  noteOwn: (kind: 'comment' | 'attachment') => void;
}

/**
 * Fenêtre pendant laquelle un événement du flux qui suit notre propre envoi est tenu pour le nôtre (`noteOwn`) et donc pas
 * annoncé comme « d'autrui » : 10 s. Compromis documenté (revue L28) : un événement d'une autre personne arrivé juste après
 * notre envoi, dans cette fenêtre, n'est pas annoncé — la relecture du fil reste faite, seule l'annonce manque.
 */
const OWN_WINDOW_MS = 10_000;

/**
 * Le fil de discussion d'un ticket (onglet Discussion) : commentaires (`Core_comments`) et pièces jointes (`Attachment_list`), lus
 * ensemble. Relu quand le flux annonce un événement de commentaire ou de pièce jointe sur ce ticket (`comment.created`,
 * `attachment.added`… passent par le flux `ticket`), quand le flux repart (`resync`) et sur `reload` (après une écriture locale).
 */
export function useTicketDiscussion(project: string, ticketKey: string): TicketDiscussion {
  const [run, setRun] = useState(0);
  const [comments, setComments] = useState<DiscussionLoad<Comment>>({ status: 'loading' });
  const [attachments, setAttachments] = useState<DiscussionLoad<Attachment>>({ status: 'loading' });
  const [remote, setRemote] = useState<TicketDiscussion['remote']>(null);
  const ownAt = useRef<Record<string, number>>({});

  useEffect(() => {
    let live = true;
    setComments({ status: 'loading' });
    setAttachments({ status: 'loading' });
    const base = `/v1/projects/${enc(project)}/artifacts/${enc(ticketKey)}`;
    api<unknown>('GET', `${base}/comments`).then(
      (raw) => live && setComments({ status: 'ready', rows: parseComments(raw) }),
      (error: unknown) => live && setComments({ status: 'error', message: errorMessage(error) }),
    );
    api<unknown>('GET', `${base}/attachments`).then(
      (raw) => live && setAttachments({ status: 'ready', rows: parseAttachments(raw) }),
      (error: unknown) => live && setAttachments({ status: 'error', message: errorMessage(error) }),
    );
    return () => {
      live = false;
    };
  }, [project, ticketKey, run]);

  const reload = useCallback(() => setRun((n) => n + 1), []);
  const noteOwn = useCallback((kind: 'comment' | 'attachment') => {
    ownAt.current[kind] = Date.now();
  }, []);
  // Un commentaire ou une pièce jointe ajouté ailleurs (autre onglet, autre personne) relit le fil de ce ticket, et l'arrivée d'un
  // événement d'autrui est annoncée (région `status` de la fiche) : l'événement qui suit notre propre envoi est tenu pour le nôtre.
  useTicketChanges(project, (change) => {
    if (change.key !== ticketKey) return;
    const event = /^(comment|attachment)\.(created|added|removed)$/.exec(change.event);
    if (!event) return;
    reload();
    const kind = event[1] as 'comment' | 'attachment';
    if (Date.now() - (ownAt.current[kind] ?? 0) < OWN_WINDOW_MS) return;
    setRemote({ kind, action: event[2] === 'removed' ? 'removed' : 'added' });
  });
  useStreamEvent('resync', reload);

  return { comments, attachments, reload, remote, noteOwn };
}

export type Suggestions =
  | { status: 'idle' | 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; tickets: readonly TicketSuggestion[] };

/** Les tickets du projet proposés à la citation dans l'éditeur Markdown (`SAT1-…`) : les 50 derniers lus de la recherche du projet. */
export function useTicketSuggestions(project: string, needed: boolean): Suggestions {
  const [read, setRead] = useState<{ project: string; suggestions: Suggestions } | null>(null);
  useEffect(() => {
    if (!needed) return undefined;
    let live = true;
    api<SearchResult>('GET', `/v1/projects/${enc(project)}/search?q=&limit=50`).then(
      (result) =>
        live &&
        setRead({
          project,
          suggestions: {
            status: 'ready',
            tickets: (Array.isArray(result.hits) ? result.hits : [])
              .filter((hit) => typeof hit?.key === 'string' && hit.key !== '')
              .map((hit) => ({
                key: hit.key,
                title: typeof hit.title === 'string' ? hit.title : '',
              })),
          },
        }),
      () => live && setRead({ project, suggestions: { status: 'failed' } }),
    );
    return () => {
      live = false;
    };
  }, [project, needed]);
  if (!needed) return { status: 'idle' };
  return read && read.project === project ? read.suggestions : { status: 'loading' };
}
