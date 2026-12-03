import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Button,
  ErrorState,
  IconButton,
  KeyChip,
  Skeleton,
  Table,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { euroOf } from '../dashboard/widget-model';
import { formatDay } from '../ticket/format';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import {
  scenarioIdOf,
  withParam,
  type PropagationImpact,
  type ScenarioEvaluationView,
  type ScenarioListView,
} from './portfolio-model';
import {
  PILOTAGE_ROLES,
  useScenarioEvaluate,
  useScenarios,
  useDemandModule,
} from './use-portfolio';
import { MANAGE_ROLES } from './use-portfolio-admin';
import { ScenarioCreateDialog } from './ScenarioCreateDialog';

const enc = encodeURIComponent;

/**
 * La section Scénarios du portefeuille (`/portefeuilles/:clé/scenarios`, L57, module `ppm.demand`) : les
 * scénarios « et si » **en lecture seule** — la liste (`GET …/scenarios`) et l'évaluation d'un scénario ouvert
 * dans l'adresse (`?id=…` → `GET …/scenarios/:id/evaluate`) : ses changements, la propagation des glissements
 * (impacts), la charge des équipes avant/après, et le budget avant/après. Rien n'est écrit dans le plan officiel
 * (la création `POST …/scenarios` reste hors lot). Lecture réservée aux rôles de pilotage. En L80, « Créer un
 * scénario » (admin, pmo) ouvre la fenêtre de création, puis l'évaluation du scénario créé.
 */
export function ScenariosView({ clé, name }: { clé: string; name?: string }) {
  const t = useT();
  const SC = t.portfolio.scenarios;
  const shell = useShell();
  const location = useLocation();
  const navigate = useNavigate();
  const locale = useLocale();
  const canRead = hasAny(shell.roles, PILOTAGE_ROLES);
  const canCreate = hasAny(shell.roles, MANAGE_ROLES);
  const [creating, setCreating] = useState(false);
  const demandOn = useDemandModule();
  const list = useScenarios(clé, canRead, demandOn);
  const id = scenarioIdOf(location.search);
  const evaluation = useScenarioEvaluate(clé, canRead, demandOn, id ?? '');
  const data = list.state.status === 'ready' ? list.state.value : null;
  const day = (iso: string) => formatDay(iso, locale);

  const columns = useMemo<TableColumn<ScenarioListView>[]>(
    () => [
      {
        id: 'name',
        header: SC.list.columns.name,
        accessor: (s) => s.name,
        width: 'grow',
        cell: (s) => s.name,
      },
      {
        id: 'author',
        header: SC.list.columns.author,
        accessor: (s) => s.author,
        width: 'sm',
        cell: (s) => s.author,
      },
      {
        id: 'createdAt',
        header: SC.list.columns.createdAt,
        accessor: (s) => s.createdAt,
        width: 'sm',
        cell: (s) => (s.createdAt !== '' ? day(s.createdAt.slice(0, 10)) : SC.list.none),
      },
      {
        id: 'changes',
        header: SC.list.columns.changes,
        accessor: (s) => s.changeCount,
        kind: 'number',
        width: 'xs',
        cell: (s) => s.changeCount,
      },
      {
        id: 'actions',
        header: SC.list.columns.actions,
        accessor: (s) => 'evaluate',
        width: 'xs',
        cell: (s) => (
          <span
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
            }}
          >
            <IconButton
              icon="chart"
              size="sm"
              variant="secondary"
              label={SC.list.evaluate}
              onPress={() =>
                navigate(`${location.pathname}${withParam(location.search, 'id', s.id)}`)
              }
            />
          </span>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés et langue seuls
    [SC, locale, location.pathname, location.search, navigate],
  );

  const openList = () => navigate(`${location.pathname}${withParam(location.search, 'id', null)}`);

  return (
    <div className="ath-portfolio__scenarios">
      {id !== null ? (
        <EvaluationBody
          clé={clé}
          name={name}
          evaluation={evaluation.state}
          reload={evaluation.reload}
          onBack={openList}
        />
      ) : (
        <>
          {data !== null ? (
            <div className="ath-portfolio__head">
              <p className="ath-portfolio__subtitle">{SC.subtitle(data.length)}</p>
              {canCreate ? (
                <>
                  <Button size="sm" variant="primary" onPress={() => setCreating(true)}>
                    {SC.create.action}
                  </Button>
                  <ScenarioCreateDialog
                    isOpen={creating}
                    onOpenChange={setCreating}
                    portfolioKey={clé}
                    onCreated={(created) => {
                      list.reload();
                      navigate(`${location.pathname}${withParam(location.search, 'id', created)}`);
                    }}
                  />
                </>
              ) : null}
            </div>
          ) : null}
          {list.state.status === 'loading' ? (
            <Skeleton label={SC.loading} lines={5} />
          ) : list.state.status === 'error' ? (
            <ErrorState
              title={SC.loadError.title}
              retry={{ label: SC.loadError.retry, onPress: list.reload }}
              headingLevel={3}
            />
          ) : list.state.status === 'off' ? (
            <p className="ath-portfolio__panel-note">
              {t.portfolio.demandOff.title} {t.portfolio.demandOff.hint}
            </p>
          ) : !canRead || data === null ? (
            <p className="ath-portfolio__panel-note">{SC.reserved}</p>
          ) : (
            <div className="ath-portfolio__table-frame">
              <Table
                label={SC.list.label(name || clé)}
                columns={columns}
                rows={data}
                getRowId={(s) => s.id}
                getRowLabel={(s) => SC.list.rowLabel(s.id)}
                messages={SC.list.messages as TableMessages}
                variant="rich"
                onRowOpen={(s) =>
                  navigate(`${location.pathname}${withParam(location.search, 'id', s.id)}`)
                }
                empty={<p>{SC.list.empty}</p>}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Le panneau d'évaluation d'un scénario ouvert dans l'adresse (`?id=`) : changements puis effets calculés. */
function EvaluationBody({
  clé,
  name,
  evaluation,
  reload,
  onBack,
}: {
  clé: string;
  name: string | undefined;
  evaluation:
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | { status: 'off' }
    | { status: 'ready'; value: ScenarioEvaluationView | null };
  reload: () => void;
  onBack: () => void;
}) {
  const t = useT();
  const SC = t.portfolio.scenarios;
  const D = SC.detail;
  const locale = useLocale();
  const day = (iso: string) => formatDay(iso, locale);
  const data = evaluation.status === 'ready' ? evaluation.value : null;

  const impactColumns = useMemo<TableColumn<PropagationImpact>[]>(
    () => [
      {
        id: 'key',
        header: D.impacts.columns.key,
        accessor: (i) => i.key,
        width: 'md',
        cell: (i) => (
          <Link className="ath-portfolio__risk-key" to={`/p/${enc(i.project)}/a/${enc(i.key)}`}>
            <KeyChip variant="boxed" size="sm">
              {i.key}
            </KeyChip>
          </Link>
        ),
      },
      {
        id: 'project',
        header: D.impacts.columns.project,
        accessor: (i) => i.project,
        width: 'xs',
        cell: (i) => i.project,
      },
      {
        id: 'shift',
        header: D.impacts.columns.shift,
        accessor: (i) => i.shiftDays,
        kind: 'number',
        width: 'xs',
        cell: (i) => `+${i.shiftDays} j`,
      },
      {
        id: 'newStart',
        header: D.impacts.columns.newStart,
        accessor: (i) => i.newStart ?? '',
        width: 'sm',
        cell: (i) => (i.newStart !== null ? day(i.newStart) : D.impacts.none),
      },
      {
        id: 'newEnd',
        header: D.impacts.columns.newEnd,
        accessor: (i) => i.newEnd ?? '',
        width: 'sm',
        cell: (i) => (i.newEnd !== null ? day(i.newEnd) : D.impacts.none),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés et langue seuls
    [D, locale],
  );

  const changeLabel = (ch: ScenarioEvaluationView['scenario']['changes'][number]): string => {
    if (ch.kind === 'shift_ticket') return D.change.shift_ticket(ch.ticket, ch.shiftDays);
    if (ch.kind === 'allocate')
      return D.change.allocate(ch.team, ch.project, day(ch.from), day(ch.to), ch.fte);
    return D.change.budget_delta(ch.project, euroOf(ch.amount, locale));
  };

  return (
    <div className="ath-portfolio__scenarios">
      <div className="ath-portfolio__head">
        <p className="ath-portfolio__subtitle">
          <button type="button" className="ath-portfolio__back" onClick={onBack}>
            ← {D.back}
          </button>
        </p>
      </div>
      {evaluation.status === 'loading' ? (
        <Skeleton label={SC.loading} lines={5} />
      ) : evaluation.status === 'error' ? (
        <ErrorState
          title={SC.loadError.title}
          retry={{ label: SC.loadError.retry, onPress: reload }}
          headingLevel={3}
        />
      ) : evaluation.status === 'off' ? (
        <p className="ath-portfolio__panel-note">
          {t.portfolio.demandOff.title} {t.portfolio.demandOff.hint}
        </p>
      ) : data === null ? (
        <p className="ath-portfolio__panel-note">{SC.reserved}</p>
      ) : (
        <>
          <section
            className="ath-portfolio__section"
            aria-labelledby="ath-portfolio-scenario-detail"
          >
            <h3 className="ath-portfolio__panel-title" id="ath-portfolio-scenario-detail">
              {D.title(data.scenario.name)}
            </h3>
            <p className="ath-portfolio__panel-note">{D.readOnly}</p>
            <h4 className="ath-portfolio__panel-sub">{D.changesTitle}</h4>
            <ul className="ath-portfolio__alerts">
              {data.scenario.changes.map((ch, i) => (
                <li key={i} className="ath-portfolio__cell-text">
                  {changeLabel(ch)}
                </li>
              ))}
            </ul>
            {data.result.shifts.length === 0 &&
            data.result.capacity.length === 0 &&
            data.result.budget.length === 0 ? (
              <p className="ath-portfolio__panel-note">{D.empty}</p>
            ) : null}
            {data.result.shifts.length > 0 ? (
              <section aria-labelledby="ath-portfolio-scenario-shifts">
                <h4 className="ath-portfolio__panel-sub" id="ath-portfolio-scenario-shifts">
                  {D.shiftsTitle}
                </h4>
                {data.result.shifts.map((s) => (
                  <div key={s.ticket} className="ath-portfolio__panel">
                    <p className="ath-portfolio__panel-note">
                      {D.shiftLine(s.ticket, s.shiftDays)}
                    </p>
                    {s.impacts.length === 0 ? (
                      <p className="ath-portfolio__panel-note">{D.noImpact}</p>
                    ) : (
                      <div className="ath-portfolio__table-frame">
                        <Table
                          label={D.impacts.label(s.ticket)}
                          columns={impactColumns}
                          rows={s.impacts}
                          getRowId={(i) => i.key}
                          getRowLabel={(i) => D.impacts.rowLabel(i.key)}
                          messages={D.impacts.messages as TableMessages}
                          variant="rich"
                          empty={<p>{D.noImpact}</p>}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </section>
            ) : null}
            {data.result.capacity.length > 0 ? (
              <section aria-labelledby="ath-portfolio-scenario-capacity">
                <h4 className="ath-portfolio__panel-sub" id="ath-portfolio-scenario-capacity">
                  {D.capacityTitle}
                </h4>
                <ul className="ath-portfolio__alerts">
                  {data.result.capacity.flatMap((c) =>
                    c.periods.map((p) => (
                      <li
                        key={`${c.team}-${c.project}-${p.period}`}
                        className="ath-portfolio__cell-text"
                      >
                        {D.capacityLine(c.team, c.project, p.period, p.beforeLevel, p.afterLevel)}
                      </li>
                    )),
                  )}
                </ul>
              </section>
            ) : null}
            {data.result.budget.length > 0 ? (
              <section aria-labelledby="ath-portfolio-scenario-budget">
                <h4 className="ath-portfolio__panel-sub" id="ath-portfolio-scenario-budget">
                  {D.budgetTitle}
                </h4>
                <ul className="ath-portfolio__alerts">
                  {data.result.budget.map((b) => (
                    <li key={b.project} className="ath-portfolio__cell-text">
                      {D.budgetLine(
                        b.project,
                        euroOf(b.varianceBefore, locale),
                        euroOf(b.varianceAfter, locale),
                        euroOf(b.amount, locale),
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </section>
        </>
      )}
    </div>
  );
}
