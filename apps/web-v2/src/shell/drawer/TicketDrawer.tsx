import { useEffect, useRef, type ReactNode } from 'react';
import {
  DockedDrawer,
  EmptyState,
  ErrorState,
  ForbiddenState,
  IconButton,
  KeyChip,
  Skeleton,
} from '@athena/ui-v2';
import { coreMessages } from '@athena/web-core';
import { useT } from '../../i18n';
import { useShortcut, useShortcutAria, useShortcutLabel } from '../keys/registry';
import { TicketView } from '../../ticket/TicketView';
import type { TicketTab } from '../../ticket/tabs';
import { useNeighbors } from './sequence';
import { useTicket, type TicketState } from './ticket-data';
import { pageOf, projectOf } from './ticket-param';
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
 * Le corps est la fiche du ticket (`ticket/TicketView`, mode tiroir), la même que la page complète : en-tête, transitions, champs
 * modifiables sur place, onglets Liens et Tests (L25 ; Code, Temps, Discussion, Historique, Approbation : L26 à L28). L'onglet ouvert est
 * dans l'adresse (`?onglet=`), à côté de `?ticket=`.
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
  /** L'onglet de la fiche (`?onglet=`) et son changement ; sans eux, la fiche garde l'onglet en mémoire. */
  tab?: TicketTab;
  onTab?: (tab: TicketTab) => void;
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
  tab,
  onTab,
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
      body = (
        <TicketView
          // une autre clé repart d'un éditeur neuf : aucune saisie ne passe d'un ticket à l'autre
          key={state.artifact.key}
          project={projectOf(state.artifact.key) ?? ''}
          artifact={state.artifact}
          tracker={state.tracker}
          mode="drawer"
          onOpen={onOpenPage}
          {...(tab !== undefined ? { tab } : {})}
          {...(onTab ? { onTab } : {})}
        />
      );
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
