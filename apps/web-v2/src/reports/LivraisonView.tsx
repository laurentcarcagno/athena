import { useMemo, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AriaLink,
  ErrorState,
  Select,
  Skeleton,
  StatePill,
  StatusPill,
  type SelectOption,
} from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { RUN_TONE } from '../dashboard/widget-model';
import { formatDateTime } from '../ticket/format';
import { FLOW_PERIODS, joursOf, withJours, type FlowPeriod } from './reports-model';
import {
  backportSummaryOf,
  incidentOf,
  withIncident,
  type DoraView,
  type PipelineRunView,
  type PipelineView,
  type ReposView,
} from './livraison-model';
import {
  useBackportRows,
  useCodeRepos,
  useDora,
  usePipelines,
  type BackportsLoad,
} from './use-livraison';
import { useTrackerOptions } from './use-tracabilite';
import type { WidgetLoad } from '../dashboard/use-widgets';

const enc = encodeURIComponent;

type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready' };

/**
 * Le rapport Livraison (`/p/:p/rapports/livraison`, L51, motif M-Analyse, module `code`) : les dépôts GitLab
 * reliés (`GET …/code-repos`, 503 dit « indisponible »), les dernières exécutions des pipelines
 * (`GET …/pipelines`), les indicateurs DORA (`GET …/dora?days=…&incident=…`, fenêtre `?jours=` et tracker
 * d'incidents `?incident=` dans l'adresse, rendus en tableau comme la v1) et les rétroportages du projet
 * (balayage borné des tickets puis `…/backports` par ticket). Lectures rejouées sur SSE (`ticket`, `resync`),
 * comme le rapport Avancement (L47).
 */
export function LivraisonView({ project }: { project: string }) {
  const t = useT();
  const { search } = useLocation();
  const navigate = useNavigate();
  const jours = joursOf(search);
  const incident = incidentOf(search);

  const repos = useCodeRepos(project);
  const pipelines = usePipelines(project);
  const dora = useDora(project, jours, incident);
  const trackers = useTrackerOptions(project);
  const backports = useBackportRows(project);

  const periodOptions: SelectOption[] = FLOW_PERIODS.map((n) => ({
    id: String(n),
    label: t.reports.livraison.dora.periodDays(n),
  }));
  const incidentOptions: SelectOption[] = useMemo(() => {
    const D = t.reports.livraison.dora;
    const base: SelectOption[] = [{ id: '', label: D.incidentNone }];
    if (trackers.state.status === 'ready')
      for (const tr of trackers.state.value)
        base.push({ id: tr.key, label: D.incidentOption(tr.name, tr.key) });
    return base;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- les libellés suivent la langue courante
  }, [trackers.state, t]);

  return (
    <div className="ath-reports__livraison">
      <ReposSection project={project} state={repos.state} reload={repos.reload} />
      <PipelinesSection state={pipelines.state} reload={pipelines.reload} />
      <DoraSection
        project={project}
        state={dora.state}
        reload={dora.reload}
        jours={jours}
        incident={incident}
        periodOptions={periodOptions}
        incidentOptions={incidentOptions}
        search={search}
        navigate={navigate}
      />
      <BackportsSection project={project} state={backports.state} reload={backports.reload} />
    </div>
  );
}

// — États communs d'une section —————————————————————————————————————————————————

/** Le corps d'une section : squelette au chargement, erreur avec « Réessayer », vide dit, sinon le contenu. */
function SectionBody({
  load,
  reload,
  skeleton,
  error,
  isEmpty,
  empty,
  children,
}: {
  load: Load;
  reload: () => void;
  skeleton: string;
  error: { title: string; retry: string };
  isEmpty: boolean;
  empty: ReactNode;
  children: ReactNode;
}) {
  if (load.status === 'loading') return <Skeleton label={skeleton} lines={5} />;
  if (load.status === 'error')
    return (
      <ErrorState compact title={error.title} retry={{ label: error.retry, onPress: reload }} />
    );
  if (isEmpty) return <p className="ath-reports__empty">{empty}</p>;
  return <>{children}</>;
}

// — Dépôts ——————————————————————————————————————————————————————————————————————

function ReposSection({
  project,
  state,
  reload,
}: {
  project: string;
  state: WidgetLoad<ReposView>;
  reload: () => void;
}) {
  const t = useT();
  const R = t.reports.livraison.repos;
  const L = t.reports.livraison;
  const data = state.status === 'ready' ? state.value : null;
  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-livraison-repos">
      <div className="ath-reports__section-head">
        <h2 className="ath-reports__section-title" id="ath-reports-livraison-repos">
          {R.title}
        </h2>
        {data && !data.unavailable && data.repos.length > 0 ? (
          <span className="ath-reports__hint">{R.summary(data.repos.length)}</span>
        ) : null}
      </div>
      {state.status === 'loading' ? (
        <Skeleton label={L.loading} lines={3} />
      ) : state.status === 'error' ? (
        <ErrorState
          compact
          title={L.loadError.title}
          retry={{ label: L.loadError.retry, onPress: reload }}
        />
      ) : data === null ? null : data.unavailable ? (
        <p className="ath-reports__empty">
          {R.unavailable} {R.unavailableHint}
        </p>
      ) : data.repos.length === 0 ? (
        <p className="ath-reports__empty">
          {R.empty} {R.emptyHint}
        </p>
      ) : (
        <div className="ath-reports__table">
          <table>
            <caption>{R.tableCaption(project)}</caption>
            <thead>
              <tr>
                <th scope="col">{R.columns.path}</th>
                <th scope="col">{R.columns.defaultBranch}</th>
              </tr>
            </thead>
            <tbody>
              {data.repos.map((repo) => (
                <tr key={repo.path}>
                  <td className="ath-reports__mono">{repo.path}</td>
                  <td className="ath-reports__mono">{repo.defaultBranch}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

// — Pipelines ————————————————————————————————————————————————————————————————————

function PipelinesSection({
  state,
  reload,
}: {
  state: WidgetLoad<PipelineView>;
  reload: () => void;
}) {
  const t = useT();
  const P = t.reports.livraison.pipelines;
  const L = t.reports.livraison;
  const locale = useLocale();
  const data = state.status === 'ready' ? state.value : null;
  const runLabel = (run: PipelineRunView) =>
    P.states[run.state as keyof typeof P.states] ?? P.other(run.status || run.state);
  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-livraison-pipelines">
      <div className="ath-reports__section-head">
        <h2 className="ath-reports__section-title" id="ath-reports-livraison-pipelines">
          {P.title}
        </h2>
        {data && data.configured ? (
          <span className="ath-reports__hint">
            {P.successRate} : {data.successRate === null ? P.rateNone : `${data.successRate} %`}
            {data.running ? ` · ${P.running}` : ''}
          </span>
        ) : null}
      </div>
      {state.status === 'loading' ? (
        <Skeleton label={L.loading} lines={5} />
      ) : state.status === 'error' ? (
        <ErrorState
          compact
          title={L.loadError.title}
          retry={{ label: L.loadError.retry, onPress: reload }}
        />
      ) : data === null ? null : !data.configured ? (
        <p className="ath-reports__empty">
          {P.notConfigured} {P.notConfiguredHint}
        </p>
      ) : data.repos.length === 0 ? (
        <p className="ath-reports__empty">
          {P.noRepos} {P.noReposHint}
        </p>
      ) : (
        <div className="ath-reports__livraison-pipelines">
          {data.repos.map((repo) => (
            <div className="ath-reports__table" key={repo.repo}>
              <table>
                <caption>
                  {P.runsCaption(repo.repo)}
                  {repo.successRate !== null ? ` · ${P.successRate} ${repo.successRate} %` : ''}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{P.columns.state}</th>
                    <th scope="col">{P.columns.ref}</th>
                    <th scope="col">{P.columns.at}</th>
                    <th scope="col">{P.columns.link}</th>
                  </tr>
                </thead>
                <tbody>
                  {repo.runs.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="ath-reports__hint">
                        {P.noRuns}
                      </td>
                    </tr>
                  ) : (
                    repo.runs.map((run) => (
                      <tr key={run.id}>
                        <td>
                          <StatusPill tone={RUN_TONE[run.state] ?? 'gray'} label={runLabel(run)} />
                        </td>
                        <td className="ath-reports__mono">{run.ref}</td>
                        <td className="ath-reports__mono">
                          {run.at === '' ? '—' : formatDateTime(run.at, locale)}
                        </td>
                        <td>
                          {run.url === null ? (
                            <span className="ath-reports__hint">#{run.id}</span>
                          ) : (
                            <AriaLink
                              className="ath-reports__mono"
                              href={run.url}
                              aria-label={P.runLabel(run.id, run.ref)}
                            >
                              #{run.id}
                            </AriaLink>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// — DORA —————————————————————————————————————————————————————————————————————————

function DoraSection({
  project,
  state,
  reload,
  jours,
  incident,
  periodOptions,
  incidentOptions,
  search,
  navigate,
}: {
  project: string;
  state: WidgetLoad<DoraView>;
  reload: () => void;
  jours: FlowPeriod;
  incident: string;
  periodOptions: SelectOption[];
  incidentOptions: SelectOption[];
  search: string;
  navigate: ReturnType<typeof useNavigate>;
}) {
  const t = useT();
  const D = t.reports.livraison.dora;
  const L = t.reports.livraison;
  const data = state.status === 'ready' ? state.value : null;
  const value = (v: number | null, render: (n: number) => string) =>
    v === null ? D.notMeasured : render(v);
  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-livraison-dora">
      <div className="ath-reports__section-head">
        <h2 className="ath-reports__section-title" id="ath-reports-livraison-dora">
          {D.title}
        </h2>
        {data ? <span className="ath-reports__hint">{D.window(data.windowDays)}</span> : null}
        <Select
          label={D.period}
          hideLabel
          className="ath-reports__select"
          options={periodOptions}
          value={String(jours)}
          onChange={(id) =>
            navigate({ search: withJours(search, Number(id) as FlowPeriod) }, { replace: true })
          }
        />
        <Select
          label={D.incident}
          hideLabel
          className="ath-reports__select"
          options={incidentOptions}
          value={incident}
          onChange={(id) =>
            navigate({ search: withIncident(search, id === '' ? null : id) }, { replace: true })
          }
        />
      </div>
      <SectionBody
        load={state}
        reload={reload}
        skeleton={L.loading}
        error={L.loadError}
        isEmpty={data !== null && data.deployments === 0 && data.windowDays > 0}
        empty={
          <>
            {D.empty} {D.emptyHint}
          </>
        }
      >
        {data === null ? null : (
          <div className="ath-reports__table ath-reports__dora">
            <table>
              <caption>{D.tableCaption(project)}</caption>
              <thead>
                <tr>
                  <th scope="col">{D.columns.indicator}</th>
                  <th scope="col">{D.columns.value}</th>
                  <th scope="col">{D.columns.detail}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">{D.rows.deployments.label}</th>
                  <td className="ath-reports__mono">{data.deployments}</td>
                  <td className="ath-reports__hint">
                    {D.rows.deployments.detail(data.windowDays)}
                  </td>
                </tr>
                <tr>
                  <th scope="row">{D.rows.frequency.label}</th>
                  <td className="ath-reports__mono">
                    {value(data.deploymentFrequency, (n) => `${n} / ${D.perDay}`)}
                  </td>
                  <td className="ath-reports__hint">{D.rows.frequency.detail}</td>
                </tr>
                <tr>
                  <th scope="row">{D.rows.leadTime.label}</th>
                  <td className="ath-reports__mono">
                    {value(data.leadTimeHours, (n) => D.hours(n))}
                  </td>
                  <td className="ath-reports__hint">{D.rows.leadTime.detail}</td>
                </tr>
                <tr>
                  <th scope="row">{D.rows.failureRate.label}</th>
                  <td className="ath-reports__mono">
                    {value(data.changeFailureRate, (n) => D.percent(n))}
                  </td>
                  <td className="ath-reports__hint">{D.rows.failureRate.detail}</td>
                </tr>
                <tr>
                  <th scope="row">{D.rows.mttr.label}</th>
                  <td className="ath-reports__mono">{value(data.mttrHours, (n) => D.hours(n))}</td>
                  <td className="ath-reports__hint">
                    {incident === '' ? D.rows.mttr.detailNone : D.rows.mttr.detail(incident)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </SectionBody>
    </section>
  );
}

// — Rétroportages ————————————————————————————————————————————————————————————————

function BackportsSection({
  project,
  state,
  reload,
}: {
  project: string;
  state: BackportsLoad;
  reload: () => void;
}) {
  const t = useT();
  const B = t.reports.livraison.backports;
  const L = t.reports.livraison;
  const locale = useLocale();
  const rows = state.status === 'ready' ? state.rows : null;
  const summary = useMemo(() => (rows ? backportSummaryOf(rows) : null), [rows]);
  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-livraison-backports">
      <div className="ath-reports__section-head">
        <h2 className="ath-reports__section-title" id="ath-reports-livraison-backports">
          {B.title}
        </h2>
        {summary ? (
          <span className="ath-reports__hint">{B.summary(summary.total, summary.pending)}</span>
        ) : null}
      </div>
      <SectionBody
        load={state}
        reload={reload}
        skeleton={L.loading}
        error={L.loadError}
        isEmpty={rows !== null && rows.length === 0}
        empty={
          <>
            {B.empty} {B.emptyHint}
          </>
        }
      >
        {rows === null || rows.length === 0 ? null : (
          <div className="ath-reports__table">
            <table>
              <caption>{B.tableCaption(project)}</caption>
              <thead>
                <tr>
                  <th scope="col">{B.columns.key}</th>
                  <th scope="col">{B.columns.branch}</th>
                  <th scope="col">{B.columns.state}</th>
                  <th scope="col">{B.columns.mr}</th>
                  <th scope="col">{B.columns.doneAt}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`${row.key}:${row.branch}`}>
                    <td>
                      <Link
                        className="ath-reports__mono"
                        to={`/p/${enc(project)}/a/${enc(row.key)}`}
                      >
                        {row.key}
                      </Link>
                    </td>
                    <td className="ath-reports__mono">{row.branch}</td>
                    <td>
                      <StatePill
                        state={row.state === 'pending' ? 'at-risk' : 'validated'}
                        label={B.states[row.state]}
                      />
                    </td>
                    <td className="ath-reports__mono">
                      {row.mr === null ? '—' : B.mrLabel(row.mr)}
                    </td>
                    <td className="ath-reports__mono">
                      {row.doneAt === null ? '—' : formatDateTime(row.doneAt, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionBody>
    </section>
  );
}
