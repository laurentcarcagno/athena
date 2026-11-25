import { useEffect, useRef, type ReactNode } from 'react';
import {
  DockedDrawer,
  EmptyState,
  ErrorState,
  ForbiddenState,
  IconButton,
  KeyChip,
  Skeleton,
  STATUS_TONES,
  StatusPill,
  type StatusTone,
} from '@athena/ui-v2';
import { coreMessages, type Artifact, type TrackerDefinition } from '@athena/web-core';
import { useT } from '../../i18n';
import { useShortcut, useShortcutAria, useShortcutLabel } from '../keys/registry';
import { useNeighbors } from './sequence';
import { useTicket, type TicketState } from './ticket-data';
import { pageOf } from './ticket-param';
import { useDrawerWidth } from './width';
import './ticket-drawer.css';

/**
 * Le tiroir de détail d'un ticket, fixé à côté de la liste (planche Tracker) : la clé et la version, « précédent », « suivant »,
 * « ouvrir en pleine page » et Fermer en tête, le ticket en dessous. Il ne vit que par l'adresse (`?ticket=`) : `Shell` le monte quand
 * elle nomme un ticket, et ses boutons et touches ne font que changer l'adresse.
 *
 * Touches : `J` suivant, `K` précédent (dans l'ordre de la liste, `sequence.tsx`), `Entrée` la page complète, `Échap` ferme. Elles sont
 * déclarées au registre tant que le tiroir est monté, et chaque info-bulle écrit sa touche.
 *
 * Le corps est un résumé (titre, statut, tracker) : les champs, les liens et les onglets de la fiche arrivent avec la fiche ticket
 * (L23 à L28), qui remplit ce même corps et celui de la page.
 */
export interface TicketDrawerProps {
  /** La clé du ticket ouvert (déjà validée par `ticketOf`). */
  ticket: string;
  /** Ouvre un autre ticket dans le tiroir (précédent, suivant) : l'adresse est remplacée, l'historique ne grossit pas. */
  onShow: (key: string) => void;
  /** Ouvre la page complète du ticket. */
  onOpenPage: (href: string) => void;
  /** Ferme le tiroir : la requête perd `ticket`. */
  onClose: () => void;
}

const isTone = (value: unknown): value is StatusTone =>
  typeof value === 'string' && (STATUS_TONES as readonly string[]).includes(value);

function titleOf(artifact: Artifact): string {
  const title = artifact.values['title'];
  return typeof title === 'string' ? title.trim() : '';
}

function Summary({ artifact, tracker }: { artifact: Artifact; tracker: TrackerDefinition | null }) {
  const t = useT().shell.ticketDrawer;
  const status = tracker?.statuses.find((s) => s.key === artifact.status);
  const title = titleOf(artifact);
  return (
    <div className="ath-ticket">
      <h2 className={title ? 'ath-ticket__title' : 'ath-ticket__title ath-ticket__title--empty'}>
        {title || t.untitled}
      </h2>
      <dl className="ath-ticket__facts">
        <dt>{t.status}</dt>
        <dd>
          <StatusPill
            tone={isTone(status?.color) ? status.color : 'gray'}
            label={status?.name ?? artifact.status}
          />
        </dd>
        <dt>{t.tracker}</dt>
        <dd>{tracker?.name ?? artifact.trackerKey}</dd>
      </dl>
    </div>
  );
}

/** Le tiroir d'un ticket de l'application : il lit le ticket et l'ordre de la liste, et les montre par `TicketDrawerView`. */
export function TicketDrawer(props: TicketDrawerProps) {
  const { state, reload } = useTicket(props.ticket);
  const { previous, next } = useNeighbors(props.ticket);
  return (
    <TicketDrawerView {...props} state={state} reload={reload} previous={previous} next={next} />
  );
}

export interface TicketDrawerViewProps extends TicketDrawerProps {
  state: TicketState;
  reload: () => void;
  previous: string | null;
  next: string | null;
}

/** Le tiroir, sans lecture : ce qu'il montre est donné (la galerie de la coque l'essaie avec des tickets d'essai). */
export function TicketDrawerView({
  ticket,
  state,
  reload,
  previous,
  next,
  onShow,
  onOpenPage,
  onClose,
}: TicketDrawerViewProps) {
  const t = useT().shell.ticketDrawer;
  const panel = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useDrawerWidth();
  const page = pageOf(ticket);

  // Le focus entre dans le tiroir quand il s'ouvre (pas quand il passe d'un ticket à l'autre), et revient à ce qui l'avait quand il
  // se ferme : l'élément d'avant, sinon la zone de la page.
  const before = useRef<Element | null>(null);
  useEffect(() => {
    before.current = document.activeElement;
    panel.current?.focus({ preventScroll: true });
    return () => {
      const back = before.current;
      if (back instanceof HTMLElement && back.isConnected && back !== document.body) back.focus();
      else document.getElementById('content')?.focus({ preventScroll: true });
    };
  }, []);

  useShortcut('next', () => next && onShow(next), next !== null);
  useShortcut('previous', () => previous && onShow(previous), previous !== null);
  useShortcut('open', () => page && onOpenPage(page), page !== null);
  useShortcut('close', onClose);

  const nextKey = useShortcutLabel('next');
  const previousKey = useShortcutLabel('previous');
  const nextAria = useShortcutAria('next');
  const previousAria = useShortcutAria('previous');
  const keys = useT().shell.keys.fixedKeys;
  const whoLabel = useT().shell.refused.who;

  let body: ReactNode;
  switch (state.status) {
    case 'loading':
      body = <Skeleton label={t.loading} lines={4} />;
      break;
    case 'ready':
      body = <Summary artifact={state.artifact} tracker={state.tracker} />;
      break;
    case 'missing':
      body = (
        <EmptyState
          compact
          icon="file"
          title={t.missing.title}
          message={t.missing.message(ticket)}
          action={{ label: t.missing.close, onPress: onClose }}
        />
      );
      break;
    case 'forbidden':
      body = (
        <ForbiddenState
          compact
          title={t.forbidden.title}
          message={t.forbidden.message(ticket)}
          whoLabel={whoLabel}
          whoCanAct={[
            coreMessages().roleNames['athena-pm'],
            coreMessages().roleNames['athena-admin'],
          ]}
        />
      );
      break;
    case 'error':
      body = (
        <ErrorState
          compact
          title={t.readError.title}
          message={t.readError.message}
          retry={{ label: t.readError.retry, onPress: reload }}
        />
      );
      break;
  }

  return (
    <DockedDrawer
      ref={panel}
      closeLabel={t.close}
      closeShortcut={keys.close}
      closeKeyShortcuts="Escape"
      resizeLabel={t.resize}
      {...(width !== undefined ? { width } : {})}
      onWidthChange={setWidth}
      onClose={onClose}
      header={
        <>
          <KeyChip>{ticket}</KeyChip>
          {state.status === 'ready' ? (
            <span className="ath-ticket__version">{t.version(state.artifact.version)}</span>
          ) : null}
        </>
      }
      actions={
        <>
          <IconButton
            icon="arrow-up"
            label={t.previous}
            isDisabled={previous === null}
            onPress={() => previous && onShow(previous)}
            {...(previousKey
              ? { shortcut: previousKey, keyShortcuts: previousAria ?? previousKey }
              : {})}
          />
          <IconButton
            icon="arrow-down"
            label={t.next}
            isDisabled={next === null}
            onPress={() => next && onShow(next)}
            {...(nextKey ? { shortcut: nextKey, keyShortcuts: nextAria ?? nextKey } : {})}
          />
          <IconButton
            icon="maximize"
            label={t.openPage}
            isDisabled={page === null}
            onPress={() => page && onOpenPage(page)}
            shortcut={keys.open}
            keyShortcuts="Enter"
          />
        </>
      }
    >
      {body}
    </DockedDrawer>
  );
}
