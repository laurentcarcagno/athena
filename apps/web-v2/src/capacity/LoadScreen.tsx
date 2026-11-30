import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ButtonLink,
  ErrorState,
  Select,
  Skeleton,
  StatePill,
  Table,
  type SelectOption,
  type TableColumn,
} from '@athena/ui-v2';
import { useT } from '../i18n';
import { useTeams, useTeamLoad } from './use-capacity';
import { equipeOf, loadLevelOf, withParam, type MemberLoad, type TeamLoad } from './capacity-model';
import './capacity.css';

/**
 * L'écran Charge (`/charge`, lot L59, phase I, motif M-Temps ; garde de route existante : module
 * `ppm.portfolios`, rôles admin, pm, pmo, director, manager) : la charge des équipes — tickets ouverts, en
 * retard et reste à faire de chaque membre (`GET /v1/teams` puis `GET /v1/teams/:equipe/load`). L'équipe se
 * choisit dans l'adresse (`?equipe=`) ; sans `?equipe=`, la première équipe de la liste est posée dans
 * l'adresse (remplacement d'entrée). Lien vers la page Capacité. Lectures rejouées sur SSE (`ticket`, `resync`).
 */
export function LoadScreen() {
  const t = useT();
  const C = t.charge;
  const { search, pathname } = useLocation();
  const navigate = useNavigate();
  const teams = useTeams();
  const list = teams.state.status === 'ready' ? teams.state.value : null;
  const equipe = equipeOf(search) ?? list?.[0]?.key ?? null;

  // Sans `?equipe=` dans l'adresse, la première équipe de la liste y est posée (une seule fois).
  useEffect(() => {
    if (list !== null && list.length > 0 && equipeOf(search) === null && list[0] !== undefined)
      navigate(`${pathname}${withParam(search, 'equipe', list[0].key)}`, { replace: true });
  }, [list, search, pathname, navigate]);

  const load = useTeamLoad(equipe);

  const teamOptions: SelectOption[] = (list ?? []).map((team) => ({
    id: team.key,
    label: team.name,
  }));

  return (
    <div className="ath-page ath-charge">
      <h1 className="ath-page__title">{t.shell.screens.load}</h1>
      <p className="ath-page__lead">{C.lead}</p>
      <div className="ath-page__actions">
        <ButtonLink href="/capacite" variant="secondary">
          {C.toCapacity}
        </ButtonLink>
      </div>
      {teams.state.status === 'loading' ? (
        <Skeleton label={C.loading} lines={4} />
      ) : teams.state.status === 'error' ? (
        <ErrorState
          title={C.loadError.title}
          retry={{ label: C.loadError.retry, onPress: teams.reload }}
          headingLevel={2}
        />
      ) : list === null || list.length === 0 ? (
        <p className="ath-capacity__empty">
          {C.empty} {C.emptyHint}
        </p>
      ) : (
        <section className="ath-capacity__section" aria-label={C.teamSelect.label}>
          <Select
            label={C.teamSelect.label}
            className="ath-capacity__select"
            options={teamOptions}
            value={equipe ?? ''}
            onChange={(v) =>
              navigate(`${pathname}${withParam(search, 'equipe', v === '' ? null : v)}`)
            }
          />
          {equipe !== null ? <TeamLoadSection key={equipe} equipe={equipe} load={load} /> : null}
        </section>
      )}
    </div>
  );
}

/** La charge d'une équipe : `GET /v1/teams/:equipe/load`, tableau par personne avec le palier nommé. */
function TeamLoadSection({
  equipe,
  load,
}: {
  equipe: string;
  load: ReturnType<typeof useTeamLoad>;
}) {
  const t = useT();
  const C = t.charge.load;
  const data = load.state.status === 'ready' ? load.state.value : null;

  const columns: TableColumn<MemberLoad>[] = [
    {
      id: 'person',
      header: C.table.columns.person,
      accessor: (m) => m.name,
      cell: (m) => (
        <span className="ath-capacity__person">
          {m.name}
          <StatePill
            state={m.role === 'manager' ? 'in-progress' : 'validated'}
            label={C.roles[m.role]}
          />
        </span>
      ),
      fullText: (m) => `${m.name} (${C.roles[m.role]})`,
    },
    {
      id: 'open',
      header: C.table.columns.open,
      accessor: (m) => m.open,
      kind: 'number',
      width: 'sm',
      cell: (m) => {
        const level = loadLevelOf(m.open, data?.average ?? 0);
        return (
          <span className="ath-capacity__person">
            {m.open}
            {level === 'high' ? (
              <StatePill state="blocking" label={C.levels.high} />
            ) : level === 'normal' ? (
              <StatePill state="in-progress" label={C.levels.normal} />
            ) : (
              <span className="ath-capacity__muted">{C.levels.none}</span>
            )}
          </span>
        );
      },
    },
    {
      id: 'late',
      header: C.table.columns.late,
      accessor: (m) => m.late,
      kind: 'number',
      width: 'sm',
      cell: (m) =>
        m.late > 0 ? <StatePill state="at-risk" label={String(m.late)} /> : <span>0</span>,
    },
    {
      id: 'remaining',
      header: C.table.columns.remaining,
      accessor: (m) => m.remaining,
      kind: 'number',
      width: 'sm',
      cell: (m) => m.remaining,
    },
    {
      id: 'projects',
      header: C.table.columns.projects,
      accessor: (m) => m.byProject.map((p) => `${p.project} (${p.open})`).join(', '),
      cell: (m) =>
        m.byProject.length === 0 ? (
          <span className="ath-capacity__muted">—</span>
        ) : (
          <span className="ath-capacity__projects">
            {m.byProject.map((p) => (
              <Link
                key={p.project}
                className="ath-capacity__project-link"
                to={`/p/${encodeURIComponent(p.project)}`}
              >
                {p.project} ({p.open})
              </Link>
            ))}
          </span>
        ),
      fullText: (m) => m.byProject.map((p) => `${p.project} (${p.open})`).join(', '),
    },
  ];

  return (
    <div className="ath-capacity__block">
      <div className="ath-capacity__head">
        <h2 className="ath-capacity__title">{data ? C.title(data.team.name) : equipe}</h2>
        {data !== null ? (
          <p className="ath-capacity__subtitle">
            {C.subtitle(
              data.members.length,
              data.totals.open,
              data.totals.late,
              data.totals.remaining,
            )}{' '}
            · {C.average(data.average)}
          </p>
        ) : null}
      </div>
      {load.state.status === 'loading' ? (
        <Skeleton label={C.loading} lines={5} />
      ) : load.state.status === 'error' ? (
        <ErrorState
          title={C.loadError.title}
          retry={{ label: C.loadError.retry, onPress: load.reload }}
          headingLevel={3}
        />
      ) : data === null || data.members.length === 0 ? (
        <p className="ath-capacity__empty">{C.empty}</p>
      ) : (
        <Table
          label={C.table.label(data.team.key)}
          columns={columns}
          rows={data.members}
          getRowId={(m) => m.subject}
          getRowLabel={(m) => m.name}
          messages={C.table.messages}
        />
      )}
    </div>
  );
}

/** La charge d'une équipe relue depuis `TeamLoad` (type relu pour les tests). */
export type { TeamLoad };
