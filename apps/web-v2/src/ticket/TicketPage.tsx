import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { EmptyState, ErrorState, ForbiddenState, IconButton, Skeleton } from '@athena/ui-v2';
import { coreMessages } from '@athena/web-core';
import { useT } from '../i18n';
import { useNeighbors } from '../shell/drawer/sequence';
import { useTicket } from '../shell/drawer/ticket-data';
import { projectOf } from '../shell/drawer/ticket-param';
import { TicketView } from './TicketView';
import { searchWithTab, tabOfSearch } from './tabs';

/**
 * La fiche d'un ticket en page complète (`/p/:p/a/:clé`) : lit le ticket et son tracker, dit pourquoi elle est vide (introuvable,
 * interdit, panne) et montre `TicketView` en mode page. « Précédent » et « suivant » suivent l'ordre de la dernière liste ouverte
 * (le même que celui du tiroir) ; sans liste, ils n'apparaissent pas.
 */
export function TicketPage() {
  const t = useT();
  const { p = '', cle = '' } = useParams();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const { state, reload } = useTicket(cle);
  const { previous, next } = useNeighbors(cle);

  const go = (key: string | null) => {
    if (key === null) return;
    const project = projectOf(key);
    if (project !== null)
      navigate(`/p/${encodeURIComponent(project)}/a/${encodeURIComponent(key)}`, { replace: true });
  };

  // Un ticket d'un autre projet que celui de l'adresse n'est pas dans ce projet : introuvable (même réponse que le serveur).
  const here = projectOf(cle) === p;

  let body;
  if (!here || state.status === 'missing') {
    body = (
      <EmptyState
        icon="file"
        title={t.ticket.page.missing.title}
        message={t.ticket.page.missing.message(cle)}
        action={{ label: t.ticket.page.missing.back, href: '/' }}
        headingLevel={2}
      />
    );
  } else if (state.status === 'loading') {
    body = <Skeleton label={t.ticket.loading} lines={6} />;
  } else if (state.status === 'forbidden') {
    body = (
      <ForbiddenState
        title={t.shell.ticketDrawer.forbidden.title}
        message={t.shell.ticketDrawer.forbidden.message(cle)}
        whoLabel={t.shell.refused.who}
        whoCanAct={[
          coreMessages().roleNames['athena-pm'],
          coreMessages().roleNames['athena-admin'],
        ]}
        headingLevel={2}
      />
    );
  } else if (state.status === 'error') {
    body = (
      <ErrorState
        title={t.shell.ticketDrawer.readError.title}
        message={t.shell.ticketDrawer.readError.message}
        retry={{ label: t.shell.ticketDrawer.readError.retry, onPress: reload }}
        headingLevel={2}
      />
    );
  } else {
    body = (
      <>
        {previous !== null || next !== null ? (
          <div className="ath-ticket__toolbar">
            <IconButton
              icon="arrow-up"
              label={t.ticket.actions.previous}
              isDisabled={previous === null}
              onPress={() => go(previous)}
            />
            <IconButton
              icon="arrow-down"
              label={t.ticket.actions.next}
              isDisabled={next === null}
              onPress={() => go(next)}
            />
          </div>
        ) : null}
        <TicketView
          key={state.artifact.key}
          project={p}
          artifact={state.artifact}
          tracker={state.tracker}
          mode="page"
          onOpen={(href) => navigate(href)}
          tab={tabOfSearch(search)}
          onTab={(next) =>
            navigate({ pathname, search: searchWithTab(search, next) }, { replace: true })
          }
        />
      </>
    );
  }
  const ready = here && state.status === 'ready';
  return (
    <div className="ath-page ath-page--ticket">
      {ready ? null : <h1 className="ath-page__title">{t.shell.screens.ticket}</h1>}
      {body}
    </div>
  );
}
