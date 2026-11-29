import { useCallback, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AriaLink,
  Button,
  EmptyState,
  ErrorState,
  KeyChip,
  MenuButton,
  Skeleton,
  StatePill,
  StatusPill,
  type MenuEntry,
} from '@athena/ui-v2';
import { ApiError, api, useProjectManager } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { useSession } from '../session/session';
import { searchWith } from '../shell/drawer/ticket-param';
import { useTicketSequence } from '../shell/drawer/sequence';
import { notify } from '../shell/toasts';
import { formatDay } from '../ticket/format';
import {
  SPRINT_STATE_PILL,
  sprintTicketTone,
  type BurndownPoint,
  type SprintRow,
  type SprintView,
} from './backlog-model';
import { useBurndown, useSprint, useSprints } from './use-backlog';
import { BurndownChart } from './BurndownChart';
import { CloseSprintDialog } from './SprintDialogs';
import './backlog.css';

const enc = encodeURIComponent;

const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/**
 * Page du sprint (`/p/:p/sprints/:id`, lot L42, motifs M-Liste et M-Colonnes) : en-tête (nom, état, dates, objectif,
 * points terminés), le burndown (`GET …/sprints/:id/burndown`, courbes « Reste à faire » et « Idéal »), et la liste
 * des tickets du sprint dans l'ordre du backlog (tiroir `?ticket=`, J/K), retirable du sprint par le responsable du
 * projet. « Démarrer » (planifié) et « Clôturer… » (actif, avec report) mènent les transitions. La page se relit en
 * direct (SSE).
 */
export function SprintPage() {
  const { p = '', id = '' } = useParams();
  const t = useT();
  const S = t.backlog.sprintPage;
  const sprint = useSprint(p, id);
  const sprints = useSprints(p);
  const burndown = useBurndown(p, id);

  if (sprint.state.status === 'loading' || sprints.state.status === 'loading')
    return (
      <div className="ath-page">
        <h1 className="ath-page__title">{t.shell.screens.sprint}</h1>
        <Skeleton label={S.loading} lines={6} />
      </div>
    );
  if (sprint.state.status === 'notFound')
    return (
      <div className="ath-page">
        <h1 className="ath-page__title">{t.shell.screens.sprint}</h1>
        <EmptyState
          icon="search"
          title={S.notFound.title}
          message={S.notFound.message(id)}
          action={{ label: S.notFound.back, href: `/p/${enc(p)}/backlog` }}
          headingLevel={2}
        />
      </div>
    );
  if (sprint.state.status !== 'ready' || sprints.state.status !== 'ready')
    return (
      <div className="ath-page">
        <h1 className="ath-page__title">{t.shell.screens.sprint}</h1>
        <ErrorState
          title={S.loadError.title}
          retry={{ label: S.loadError.retry, onPress: sprint.reload }}
          headingLevel={2}
        />
      </div>
    );
  return (
    <SprintReady
      key={`${p}/${id}`}
      project={p}
      sprintId={id}
      view={sprint.state.value}
      sprints={sprints.state.value}
      burndown={burndown.state.status === 'ready' ? burndown.state.value : []}
      reloadSprint={sprint.reload}
      reloadSprints={sprints.reload}
      reloadBurndown={burndown.reload}
    />
  );
}

function SprintReady({
  project,
  sprintId,
  view,
  sprints,
  burndown,
  reloadSprint,
  reloadSprints,
  reloadBurndown,
}: {
  project: string;
  sprintId: string;
  view: SprintView;
  sprints: SprintRow[];
  burndown: BurndownPoint[];
  reloadSprint: () => void;
  reloadSprints: () => void;
  reloadBurndown: () => void;
}) {
  const t = useT();
  const S = t.backlog.sprintPage;
  const B = t.backlog;
  const locale = useLocale();
  const navigate = useNavigate();
  const { search } = useLocation();
  const session = useSession();
  const canManage = useProjectManager(
    project,
    session.state.status === 'ready' ? session.state.session : undefined,
  );
  const [closeOpen, setCloseOpen] = useState(false);

  const reloadAll = useCallback(() => {
    reloadSprint();
    reloadSprints();
    reloadBurndown();
  }, [reloadSprint, reloadSprints, reloadBurndown]);

  useTicketSequence(view.items.map((i) => i.key));
  const openTicket = (key: string) => navigate({ search: searchWith(search, key) });

  const start = useCallback(async () => {
    try {
      await api('POST', `/v1/projects/${enc(project)}/sprints/${enc(sprintId)}/start`);
      notify({ message: B.sprints.startDone(view.name) });
    } catch (error) {
      notify({ message: B.sprints.startFailed(readableOf(error)) });
    }
    reloadAll();
  }, [project, sprintId, view.name, B, reloadAll]);

  const remove = useCallback(
    async (key: string) => {
      try {
        await api(
          'DELETE',
          `/v1/projects/${enc(project)}/sprints/${enc(sprintId)}/items/${enc(key)}`,
        );
        notify({ message: B.remove.done(key) });
      } catch (error) {
        notify({ message: B.remove.failed(readableOf(error)) });
      }
      reloadAll();
    },
    [project, sprintId, B, reloadAll],
  );

  const day = (iso: string) => formatDay(iso, locale);

  const row = sprints.find((s) => s.id === sprintId) ?? null;

  return (
    <div className="ath-page ath-backlog">
      <header className="ath-backlog__head">
        <div className="ath-backlog__title-row">
          <AriaLink className="ath-backlog__back" href={`/p/${enc(project)}/backlog`}>
            {S.back}
          </AriaLink>
          <h1 className="ath-page__title">{view.name}</h1>
          <StatePill state={SPRINT_STATE_PILL[view.state]} label={S.state[view.state]} />
        </div>
        <div className="ath-backlog__actions">
          {canManage && view.state === 'planned' ? (
            <Button variant="primary" size="sm" onPress={() => void start()}>
              {S.start}
            </Button>
          ) : null}
          {canManage && view.state === 'active' ? (
            <Button variant="secondary" size="sm" onPress={() => setCloseOpen(true)}>
              {S.close}
            </Button>
          ) : null}
        </div>
      </header>

      <section className="ath-backlog__meta" aria-label={S.goal}>
        <p className="ath-backlog__goal">{view.goal !== '' ? view.goal : S.noGoal}</p>
        <p className="ath-backlog__dates">
          {S.dates(view.startsOn ? day(view.startsOn) : '', view.endsOn ? day(view.endsOn) : '')}
        </p>
        <p className="ath-backlog__points">{S.points(view.donePoints, view.totalPoints)}</p>
      </section>

      <section className="ath-backlog__burndown" aria-labelledby="ath-backlog-burndown-title">
        <h2 id="ath-backlog-burndown-title" className="ath-backlog__section-title">
          {S.burndown}
        </h2>
        <BurndownChart points={burndown} />
      </section>

      <section className="ath-backlog__tickets" aria-labelledby="ath-backlog-tickets-title">
        <h2 id="ath-backlog-tickets-title" className="ath-backlog__section-title">
          {S.tickets}
        </h2>
        {view.items.length === 0 ? (
          <p className="ath-backlog__column-empty">{S.emptyTickets}</p>
        ) : (
          <ul className="ath-backlog__ticket-list">
            {view.items.map((ticket) => (
              <li key={ticket.key} className="ath-backlog__ticket-row">
                <KeyChip variant="plain" quiet size="sm">
                  {ticket.key}
                </KeyChip>
                <Button
                  variant="ghost"
                  size="sm"
                  className="ath-backlog-card__title"
                  onPress={() => openTicket(ticket.key)}
                  aria-label={B.card.open(ticket.key, ticket.title)}
                >
                  {ticket.title}
                </Button>
                <StatusPill tone={sprintTicketTone(ticket.done)} label={ticket.statusName} />
                {ticket.points > 0 ? (
                  <span className="ath-backlog__chip">{B.card.points(ticket.points)}</span>
                ) : null}
                {canManage && view.state !== 'closed' ? (
                  <MenuButton
                    iconOnly
                    icon="more"
                    variant="ghost"
                    size="sm"
                    className="ath-backlog-card__menu"
                    label={B.card.menu(ticket.key)}
                    menuLabel={B.card.menu(ticket.key)}
                    items={[{ id: 'remove', label: S.remove(ticket.key) } satisfies MenuEntry]}
                    onAction={() => void remove(ticket.key)}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {row && closeOpen ? (
        <CloseSprintDialog
          project={project}
          sprint={row}
          sprints={sprints}
          open={closeOpen}
          onClose={() => setCloseOpen(false)}
          onClosed={reloadAll}
        />
      ) : null}
    </div>
  );
}
