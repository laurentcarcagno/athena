import { useCallback, useEffect, useState } from 'react';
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
}

/**
 * Le fil de discussion d'un ticket (onglet Discussion) : commentaires (`Core_comments`) et pièces jointes (`Attachment_list`), lus
 * ensemble. Relu quand le flux annonce un événement de commentaire ou de pièce jointe sur ce ticket (`comment.created`,
 * `attachment.added`… passent par le flux `ticket`), quand le flux repart (`resync`) et sur `reload` (après une écriture locale).
 */
export function useTicketDiscussion(project: string, ticketKey: string): TicketDiscussion {
  const [run, setRun] = useState(0);
  const [comments, setComments] = useState<DiscussionLoad<Comment>>({ status: 'loading' });
  const [attachments, setAttachments] = useState<DiscussionLoad<Attachment>>({ status: 'loading' });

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
  // Un commentaire ou une pièce jointe ajouté ailleurs (autre onglet, autre personne) relit le fil de ce ticket.
  useTicketChanges(project, (change) => {
    if (change.key === ticketKey && /^(comment|attachment)\./.test(change.event)) reload();
  });
  useStreamEvent('resync', reload);

  return { comments, attachments, reload };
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
