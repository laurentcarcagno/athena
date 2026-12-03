import { useEffect, useRef, useState } from 'react';
import {
  Button,
  ButtonLink,
  KeyChip,
  LinkGraph,
  Modal,
  Skeleton,
  StatePill,
  StatusPill,
  type GraphLink,
  type GraphStatus,
} from '@athena/ui-v2';
import { ApiError, api, errorMessage, type LockInfo } from '@athena/web-core';
import { useT } from '../i18n';
import { ticketPath } from '../shell/bar/palette-model';
import { projectOf } from '../shell/drawer/ticket-param';
import { notify } from '../shell/toasts';
import { sideOf, type DocCitation, type LinkEntry } from './links-model';
import { CitationDialog } from './CitationDialog';
import { CitationList, type Acknowledge } from './SuspectBanner';
import type { TicketCitations, TicketLinks } from './use-ticket-links';

/**
 * L'onglet Liens d'un ticket : le mini-graphe (le ticket au centre, l'amont à gauche, l'aval à droite), la liste des liens avec leur état
 * et leurs actions (acquitter un lien suspect, retirer un lien), puis les citations de documents. Ajouter un lien se fait par « Lier »,
 * dans l'en-tête de la fiche (touche `L`).
 *
 * Droits : `canWrite` est vrai pour les rôles d'écriture quand personne d'autre ne tient le verrou d'édition ; sinon la liste se lit
 * seulement. Un `423` du serveur dit qu'un ticket est tenu par quelqu'un d'autre. Le serveur contrôle le ticket **source** du lien : pour un
 * lien sortant c'est le ticket affiché (le verrou est remonté à la fiche, `onLocked`, qui passe en lecture seule) ; pour un lien entrant c'est
 * l'autre ticket (le refus est dit sous la liste, la fiche affichée n'est pas verrouillée).
 */
export interface LinksTabProps {
  project: string;
  /** Clé du ticket affiché, son titre et son statut : le centre du mini-graphe. */
  ticket: { key: string; title: string; status: GraphStatus };
  links: TicketLinks;
  citations: TicketCitations;
  /** L'acquittement des citations (le même que celui du bandeau de la fiche). */
  acknowledge: Acknowledge;
  canWrite: boolean;
  onLocked: (info: LockInfo) => void;
  /** Met le focus sur l'onglet ouvert (nommé) : la cible quand la liste disparaît après une écriture. */
  onFocusTab: () => void;
}

const enc = encodeURIComponent;

export function LinksTab({
  project,
  ticket,
  links,
  citations,
  acknowledge,
  canWrite,
  onLocked,
  onFocusTab,
}: LinksTabProps) {
  const t = useT().ticket;
  const L = t.linksTab;
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [removing, setRemoving] = useState<LinkEntry | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  /** Une écriture sur un lien : un `423` dit que le ticket est tenu par quelqu'un d'autre ; le reste est dit sous la liste. */
  const write = async (
    id: string,
    send: () => Promise<unknown>,
    done: () => string,
    failed: (message: string) => string,
    /** Le focus doit suivre la relecture des liens (la ligne change ou disparaît). */
    refocus = false,
  ): Promise<boolean> => {
    if (busy !== null) return false;
    setBusy(id);
    setFailure(null);
    try {
      await send();
      notify({ message: done() });
      if (refocus) wantFocus.current = true;
      links.reload();
      return true;
    } catch (error) {
      closing.current = false;
      if (error instanceof ApiError && error.status === 423 && error.lock) {
        // Le serveur contrôle le verrou du ticket source : seul un verrou de CE ticket met la fiche en lecture seule.
        if (error.lock.key === ticket.key) {
          // la fiche le dit déjà (bannière « En cours de modification par… ») : pas de message de plus sous la liste
          onLocked(error.lock);
          setFailure(null);
        } else setFailure(L.otherLocked(error.lock.key, error.lock.holderName));
        return false;
      }
      setFailure(failed(error instanceof ApiError ? error.readable : errorMessage(error)));
      return false;
    } finally {
      setBusy(null);
    }
  };

  /**
   * Après un acquittement ou un retrait la ligne change ou disparaît, mais la liste n'est remplacée qu'au retour de la relecture des liens
   * (`links.reload()` ne repasse pas en chargement) : le focus attend donc ce retour. La demande est gardée dans `wantFocus`, traitée par
   * l'effet ci-dessous quand `links.load` change : la liste (nommée) si elle reste, sinon l'onglet ouvert (nommé), jamais `body`.
   */
  const wantFocus = useRef(false);
  const closing = useRef(false);
  useEffect(() => {
    if (!wantFocus.current) return;
    wantFocus.current = false;
    // Le focus n'est repris que s'il se serait perdu : sur `body` (le bouton a disparu) ou encore dans l'onglet (la ligne a changé). Si la
    // personne est passée ailleurs pendant la relecture (un champ, la barre haute, une fenêtre), on ne le lui prend pas.
    const active = document.activeElement;
    // la fenêtre de confirmation du retrait, qui se ferme, a pu garder le focus : il retourne au bouton qui disparaît
    const leaving =
      closing.current && active !== null && active.closest('[role="alertdialog"]') !== null;
    closing.current = false;
    const lost =
      active === null ||
      active === document.body ||
      root.current?.contains(active) === true ||
      leaving;
    if (!lost) return;
    if (list.current) list.current.focus();
    else onFocusTab();
    // la demande se traite à chaque nouvelle lecture des liens ; `onFocusTab` est recréée à chaque rendu de la fiche
  }, [links.load]);

  const clear = async (entry: LinkEntry) => {
    const done = await write(
      entry.row.id,
      () => api('POST', `/v1/projects/${enc(project)}/links/${enc(entry.row.id)}/clear-suspect`),
      () => L.cleared(entry.row.other ?? ''),
      L.clearFailed,
      true,
    );
    return done;
  };
  const remove = (entry: LinkEntry) =>
    write(
      entry.row.id,
      () => api('DELETE', `/v1/projects/${enc(project)}/links/${enc(entry.row.id)}`),
      () => L.removed(ticket.key, entry.row.label, entry.row.other ?? ''),
      L.removeFailed,
      true,
    );

  const { load, entries } = links;
  if (load.status === 'loading') return <Skeleton label={L.loading} lines={3} />;
  if (load.status === 'error')
    return (
      <div role="alert" className="ath-ticket__notice ath-ticket__notice--error">
        <p>{L.failed(load.message)}</p>
        <Button variant="secondary" size="sm" onPress={links.reload}>
          {L.retry}
        </Button>
      </div>
    );

  const graphLinks: GraphLink[] = entries.flatMap((entry) => {
    const { row, neighbor } = entry;
    if (row.other === null || neighbor === undefined || neighbor === 'unreadable') return [];
    const project_ = projectOf(row.other);
    return [
      {
        id: row.id,
        key: row.other,
        title: neighbor.title,
        href: project_ === null ? '#' : ticketPath(project_, row.other),
        side: sideOf(row),
        relation: row.label,
        status: { label: neighbor.statusName, tone: neighbor.tone },
        suspect: row.suspect,
      },
    ];
  });
  const anySuspect = entries.some((entry) => entry.row.suspect);
  const message = (text: string) => <p className="ath-ticket__hint">{text}</p>;

  return (
    <div ref={root} className="ath-links">
      {entries.length === 0 ? (
        message(canWrite ? L.emptyWrite : L.empty)
      ) : (
        <>
          {graphLinks.length > 0 ? (
            <LinkGraph
              center={{ key: ticket.key, title: ticket.title, status: ticket.status }}
              links={graphLinks}
              messages={{
                label: L.graphLabel(ticket.key),
                upstream: L.upstream,
                downstream: L.downstream,
                suspect: L.suspect,
                current: L.current,
                more: L.more,
              }}
            />
          ) : null}
          {anySuspect ? message(L.suspectHint) : null}
          <ul ref={list} tabIndex={-1} className="ath-links__list" aria-label={L.listLabel}>
            {entries.map((entry) => (
              <LinkItem
                key={entry.row.id}
                entry={entry}
                ticket={ticket.key}
                canWrite={canWrite}
                busy={busy === entry.row.id}
                onClear={() => void clear(entry)}
                onRemove={() => setRemoving(entry)}
              />
            ))}
          </ul>
        </>
      )}
      {failure ? (
        <p role="alert" className="ath-ticket__field-error">
          {failure}
        </p>
      ) : null}
      <Citations
        project={project}
        ticket={ticket.key}
        citations={citations}
        acknowledge={acknowledge}
        canWrite={canWrite}
      />
      <Modal
        role="alertdialog"
        size="sm"
        title={removing ? L.removeTitle(removing.row.other ?? '') : ''}
        closeLabel={L.close}
        isOpen={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {L.removeCancel}
            </Button>
            <Button
              variant="danger"
              onPress={() => {
                const target = removing;
                // la fenêtre se ferme tout de suite (elle rend le focus au bouton « Retirer », encore là) ; le focus suit la relecture
                closing.current = true;
                close();
                if (target) void remove(target);
              }}
            >
              {L.removeConfirm}
            </Button>
          </>
        )}
      >
        <p>
          {removing ? L.removeText(ticket.key, removing.row.label, removing.row.other ?? '') : ''}
        </p>
      </Modal>
    </div>
  );
}

/** Une ligne de la liste : la relation, l'autre ticket, son statut, l'état du lien et les actions. */
function LinkItem({
  entry,
  ticket,
  canWrite,
  busy,
  onClear,
  onRemove,
}: {
  entry: LinkEntry;
  ticket: string;
  canWrite: boolean;
  busy: boolean;
  onClear: () => void;
  onRemove: () => void;
}) {
  const L = useT().ticket.linksTab;
  const { row, neighbor } = entry;
  const other = row.other;
  const owner = other === null ? null : projectOf(other);
  const details = [
    row.propagatesSuspect ? L.propagates : null,
    row.ordered && row.lagDays !== 0 ? L.lag(row.lagDays) : null,
  ].filter((part): part is string => part !== null);
  return (
    <li className="ath-links__row" data-suspect={row.suspect ? '' : undefined}>
      <span className="ath-links__relation">{row.label}</span>
      {other === null || owner === null ? (
        <span className="ath-links__restricted">{L.restricted}</span>
      ) : (
        <>
          <ButtonLink href={ticketPath(owner, other)} variant="ghost" size="sm">
            <KeyChip>{other}</KeyChip>
          </ButtonLink>
          <span className="ath-links__title">
            {neighbor === 'unreadable' ? L.unreadable : (neighbor?.title ?? '')}
          </span>
          {neighbor && neighbor !== 'unreadable' ? (
            <StatusPill tone={neighbor.tone} label={neighbor.statusName} appearance="dot" />
          ) : null}
        </>
      )}
      {row.suspect ? <StatePill state="suspect" label={L.suspect} /> : null}
      {details.length > 0 ? (
        <span className="ath-links__details">{details.join(' · ')}</span>
      ) : null}
      {canWrite ? (
        <span className="ath-links__actions">
          {row.suspect ? (
            <Button
              variant="secondary"
              size="sm"
              isPending={busy}
              aria-label={L.clearLabel(other ?? ticket)}
              onPress={onClear}
            >
              {L.clear}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            isDisabled={busy}
            aria-label={L.removeLabel(row.label, other ?? ticket)}
            onPress={onRemove}
          >
            {L.remove}
          </Button>
        </span>
      ) : null}
    </li>
  );
}

/**
 * Les citations de documents du ticket, à la suite des liens : seules les citations lues s'écrivent, une panne se dit sans bloquer
 * l'onglet. « Ajouter une citation » (L78) ouvre la fenêtre de choix d'un nœud documentaire ; sans droit d'écriture ni citation, la
 * section n'apparaît pas.
 */
function Citations({
  project,
  ticket,
  citations,
  acknowledge,
  canWrite,
}: {
  project: string;
  ticket: string;
  citations: TicketCitations;
  acknowledge: Acknowledge;
  canWrite: boolean;
}) {
  const t = useT().ticket;
  const L = t.linksTab;
  const [adding, setAdding] = useState(false);
  const { load } = citations;
  if (load.status === 'loading') return null;
  if (load.status === 'error')
    return (
      <p role="status" className="ath-ticket__hint">
        {L.citationsFailed}
      </p>
    );
  const list: DocCitation[] = load.citations;
  if (list.length === 0 && !canWrite) return null;
  return (
    <section className="ath-links__citations" aria-label={L.citationsLabel}>
      <h3 className="ath-ticket__block-title">{L.citations}</h3>
      {list.length > 0 ? (
        <CitationList citations={list} canWrite={canWrite} acknowledge={acknowledge} />
      ) : (
        <p className="ath-ticket__hint">{L.noCitation}</p>
      )}
      {canWrite ? (
        <>
          <Button variant="secondary" size="sm" onPress={() => setAdding(true)}>
            {L.addCitation}
          </Button>
          <CitationDialog
            isOpen={adding}
            onOpenChange={setAdding}
            project={project}
            ticket={ticket}
            cited={list}
            onAdded={citations.reload}
          />
        </>
      ) : null}
    </section>
  );
}
