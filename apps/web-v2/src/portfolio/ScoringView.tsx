import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Button,
  ErrorState,
  KeyChip,
  Modal,
  Select,
  Skeleton,
  StatePill,
  Table,
  TextArea,
  TextField,
  type SelectOption,
  type SemanticState,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { api, ApiError } from '@athena/web-core';
import { useT } from '../i18n';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { notify } from '../shell/toasts';
import {
  modelBodyOf,
  modelVersionsOf,
  rankingQueryOf,
  scoreBodyOf,
  versionOf,
  withParam,
  type RankedRequestView,
  type ScoringCriterionView,
  type ScoringModelView,
} from './portfolio-model';
import { PILOTAGE_ROLES, useRanking, WRITE_ROLES, useDemandModule } from './use-portfolio';

const enc = encodeURIComponent;

const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/** La teinte d'une demande : convertie, refusée, ouverte, ou incomplète (complétude sous 70 %). */
const stateToneOf = (r: RankedRequestView): SemanticState => {
  if (r.converted === 'converted') return 'validated';
  if (r.converted === 'refused') return 'blocking';
  if (r.incomplete) return 'suspect';
  return 'in-progress';
};

/**
 * La section Scoring du portefeuille (`/portefeuilles/:clé/scoring`, L57, module `ppm.demand`) : le modèle de
 * scoring versionné et le classement, lus par `GET /v1/portfolios/:clé/ranking[?version=]` — la version se lit
 * dans l'adresse (`?version=`, sélecteur des versions 1..courante). Le **modèle** (version, critères : libellé,
 * poids, échelle, direction), le **classement** (rang, demande en `KeyChip` vers sa fiche, score sur 100, complétude
 * avec « incomplète » sous 70 %, état) et un **histogramme SVG maison** des scores (D-43). « Noter une demande »
 * (`POST …/scores`, critère dans son échelle) et « Publier une nouvelle version » (`POST …/scoring-model`, une
 * ligne par critère `clé;libellé;poids;min;max;direction`) : admin, pmo. Lecture réservée aux rôles de pilotage.
 */
export function ScoringView({ clé, name }: { clé: string; name?: string }) {
  const t = useT();
  const S = t.portfolio.scoring;
  const shell = useShell();
  const location = useLocation();
  const navigate = useNavigate();
  const canRead = hasAny(shell.roles, PILOTAGE_ROLES);
  const canWrite = hasAny(shell.roles, WRITE_ROLES);
  const demandOn = useDemandModule();
  const query = rankingQueryOf(location.search);
  const ranking = useRanking(clé, canRead, demandOn, query);
  const data = ranking.state.status === 'ready' ? ranking.state.value : null;
  const model = data?.model ?? null;
  const version = versionOf(location.search) ?? model?.version ?? null;
  const [scoreOpen, setScoreOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);

  const setVersion = (v: string) =>
    navigate(`${location.pathname}${withParam(location.search, 'version', v === '' ? null : v)}`, {
      replace: true,
    });

  const versionOptions: SelectOption[] = useMemo(
    () =>
      model !== null
        ? modelVersionsOf(model).map((v) => ({ id: String(v), label: S.version.of(v) }))
        : [],
    [model, S],
  );

  const modelColumns = useMemo<TableColumn<ScoringCriterionView>[]>(
    () => [
      {
        id: 'label',
        header: S.model.columns.label,
        accessor: (c) => c.label,
        width: 'grow',
        cell: (c) => c.label,
      },
      {
        id: 'weight',
        header: S.model.columns.weight,
        accessor: (c) => c.weight,
        kind: 'number',
        width: 'xs',
        cell: (c) => c.weight,
      },
      {
        id: 'scale',
        header: S.model.columns.scale,
        accessor: (c) => c.scaleMin,
        width: 'sm',
        cell: (c) => S.model.scale(c.scaleMin, c.scaleMax),
      },
      {
        id: 'direction',
        header: S.model.columns.direction,
        accessor: (c) => S.model.directions[c.direction],
        width: 'md',
        cell: (c) => S.model.directions[c.direction],
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés seuls
    [S],
  );

  const rankingColumns = useMemo<TableColumn<RankedRequestView>[]>(
    () => [
      {
        id: 'rank',
        header: S.ranking.columns.rank,
        accessor: (r) => (r.score === null ? Number.MAX_SAFE_INTEGER : -r.score),
        kind: 'number',
        width: 'xs',
        cell: (r) => (r.score === null ? S.ranking.none : String(data!.requests.indexOf(r) + 1)),
      },
      {
        id: 'request',
        header: S.ranking.columns.request,
        accessor: (r) => r.key,
        width: 'grow',
        fullText: (r) => `${r.key} — ${r.title} (${r.project})`,
        cell: (r) => (
          <span className="ath-portfolio__cell-inline">
            <Link className="ath-portfolio__risk-key" to={`/p/${enc(r.project)}/a/${enc(r.key)}`}>
              <KeyChip variant="boxed" size="sm">
                {r.key}
              </KeyChip>
            </Link>
            <span className="ath-portfolio__cell-text">{r.title}</span>
          </span>
        ),
      },
      {
        id: 'score',
        header: S.ranking.columns.score,
        accessor: (r) => r.score ?? -1,
        kind: 'number',
        width: 'sm',
        fullText: (r) =>
          r.score === null
            ? S.ranking.notScored
            : `${r.score} — ${r.contributions.map((c) => `${c.criterion}: ${c.points}`).join(', ')}`,
        cell: (r) =>
          r.score === null ? (
            <span className="ath-portfolio__note">{S.ranking.notScored}</span>
          ) : (
            <b className="ath-portfolio__criteria">{r.score}</b>
          ),
      },
      {
        id: 'completeness',
        header: S.ranking.columns.completeness,
        accessor: (r) => r.completeness,
        kind: 'number',
        width: 'sm',
        cell: (r) => (
          <span className="ath-portfolio__cell-inline">
            <span className="ath-portfolio__criteria">{r.completeness} %</span>
            {r.incomplete ? <StatePill state="suspect" label={S.ranking.incomplete} /> : null}
          </span>
        ),
      },
      {
        id: 'state',
        header: S.ranking.columns.state,
        accessor: (r) => (r.converted === 'converted' ? 2 : r.converted === 'refused' ? 1 : 0),
        width: 'md',
        fullText: (r) =>
          r.converted !== null
            ? S.ranking.outcomes[r.converted] +
              (r.decisionDays !== null ? ` · ${S.ranking.decisionDays(r.decisionDays)}` : '')
            : S.ranking.open,
        cell: (r) => (
          <StatePill
            state={stateToneOf(r)}
            label={
              r.converted !== null
                ? S.ranking.outcomes[r.converted] +
                  (r.decisionDays !== null ? ` · ${S.ranking.decisionDays(r.decisionDays)}` : '')
                : S.ranking.open
            }
          />
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés et données seules
    [S, data],
  );

  return (
    <div className="ath-portfolio__scoring">
      <div className="ath-portfolio__head">
        {data !== null ? (
          <p className="ath-portfolio__subtitle">{S.subtitle(data.requests.length)}</p>
        ) : null}
        <div className="ath-portfolio__filters">
          {model !== null && version !== null ? (
            <Select
              label={S.version.label}
              className="ath-portfolio__select"
              options={versionOptions}
              value={String(version)}
              onChange={setVersion}
            />
          ) : null}
          {canWrite ? (
            <>
              {model !== null ? (
                <Button size="sm" variant="secondary" onPress={() => setScoreOpen(true)}>
                  {S.score}
                </Button>
              ) : null}
              <Button size="sm" variant="primary" onPress={() => setPublishOpen(true)}>
                {S.publish}
              </Button>
            </>
          ) : null}
        </div>
      </div>
      {ranking.state.status === 'loading' ? (
        <Skeleton label={S.loading} lines={6} />
      ) : ranking.state.status === 'error' ? (
        <ErrorState
          title={S.loadError.title}
          retry={{ label: S.loadError.retry, onPress: ranking.reload }}
          headingLevel={3}
        />
      ) : ranking.state.status === 'off' ? (
        <p className="ath-portfolio__panel-note">
          {t.portfolio.demandOff.title} {t.portfolio.demandOff.hint}
        </p>
      ) : !canRead || data === null ? (
        <p className="ath-portfolio__panel-note">{S.reserved}</p>
      ) : model === null ? (
        <p className="ath-portfolio__panel-note">{S.noModel}</p>
      ) : (
        <>
          <section className="ath-portfolio__section" aria-labelledby="ath-portfolio-scoring-model">
            <h3 className="ath-portfolio__panel-title" id="ath-portfolio-scoring-model">
              {S.model.title(model.version)}
            </h3>
            <div className="ath-portfolio__table-frame">
              <Table
                label={S.model.tableLabel(model.version)}
                columns={modelColumns}
                rows={model.criteria}
                getRowId={(c) => c.key}
                getRowLabel={(c) => S.model.rowLabel(c.key)}
                messages={S.model.messages as TableMessages}
                variant="rich"
                empty={<p>{S.model.empty}</p>}
              />
            </div>
          </section>
          <section
            className="ath-portfolio__section"
            aria-labelledby="ath-portfolio-scoring-ranking"
          >
            <div className="ath-portfolio__table-frame">
              <Table
                label={S.ranking.label(name || clé, model.version)}
                columns={rankingColumns}
                rows={data.requests}
                getRowId={(r) => r.key}
                getRowLabel={(r) => S.ranking.rowLabel(r.key)}
                messages={S.ranking.messages as TableMessages}
                variant="rich"
                onRowOpen={(r) => navigate(`/p/${enc(r.project)}/a/${enc(r.key)}`)}
                empty={<p>{data.requests.length === 0 ? S.noRequest : S.ranking.empty}</p>}
              />
            </div>
          </section>
          <ScoreBars requests={data.requests} />
        </>
      )}
      {canWrite ? (
        <>
          {model !== null ? (
            <ScoreDialog
              clé={clé}
              criteria={model.criteria}
              open={scoreOpen}
              onClose={() => setScoreOpen(false)}
              onScored={() => {
                notify({ message: S.scored });
                ranking.reload();
              }}
            />
          ) : null}
          <PublishDialog
            clé={clé}
            open={publishOpen}
            onClose={() => setPublishOpen(false)}
            onPublished={() => {
              notify({ message: S.published });
              ranking.reload();
            }}
          />
        </>
      ) : null}
    </div>
  );
}

/** L'histogramme SVG maison (D-43) des scores du classement, de 0 à 100. */
function ScoreBars({ requests }: { requests: RankedRequestView[] }) {
  const t = useT();
  const C = t.portfolio.scoring.chart;
  const scored = requests.filter((r) => r.score !== null);
  if (scored.length === 0) return null;
  const width = 560;
  const height = 190;
  const pad = 26;
  const gap = 8;
  const n = scored.length;
  const barW = Math.max(4, (width - 2 * pad - (n - 1) * gap) / n);
  const barH = (score: number) => (score / 100) * (height - 2 * pad - 14);
  return (
    <section className="ath-portfolio__section" aria-labelledby="ath-portfolio-scoring-bars">
      <h3 className="ath-portfolio__panel-title" id="ath-portfolio-scoring-bars">
        {C.title}
      </h3>
      <div className="ath-portfolio__chart">
        <svg
          className="ath-portfolio__svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={C.label}
        >
          <line
            className="ath-portfolio__grid"
            x1={pad}
            y1={height - pad}
            x2={width - pad}
            y2={height - pad}
          />
          <line
            className="ath-portfolio__grid"
            x1={pad}
            y1={pad + 14}
            x2={width - pad}
            y2={pad + 14}
          />
          <text className="ath-portfolio__axis" x={2} y={pad + 14 + 3}>
            100
          </text>
          <text className="ath-portfolio__axis" x={8} y={height - pad + 3}>
            0
          </text>
          {scored.map((r, i) => {
            const x = pad + i * (barW + gap);
            const h = barH(r.score!);
            const y = height - pad - h;
            return (
              <g key={r.key}>
                <rect
                  className="ath-portfolio__bar ath-portfolio__bar--score"
                  x={x}
                  y={y}
                  width={barW}
                  height={h}
                  rx={2}
                >
                  <title>{C.barLabel(r.key, r.score!)}</title>
                </rect>
                <text
                  className="ath-portfolio__axis"
                  x={x + barW / 2}
                  y={y - 4}
                  textAnchor="middle"
                >
                  {r.score}
                </text>
                <text
                  className="ath-portfolio__lane-key"
                  x={x + barW / 2}
                  y={height - pad + 12}
                  textAnchor="middle"
                  fontSize={9}
                >
                  {r.key}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}

/** La modale « Noter une demande » (admin, pmo) : `POST …/scores` — la valeur reste dans l'échelle du critère. */
function ScoreDialog({
  clé,
  criteria,
  open,
  onClose,
  onScored,
}: {
  clé: string;
  criteria: ScoringCriterionView[];
  open: boolean;
  onClose: () => void;
  onScored: () => void;
}) {
  const t = useT();
  const D = t.portfolio.scoring.scoreDialog;
  const [form, setForm] = useState({ ticket: '', criterion: '', value: '' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const criterionOptions: SelectOption[] = useMemo(
    () =>
      criteria.map((c) => ({
        id: c.key,
        label: `${c.label} (${c.scaleMin} … ${c.scaleMax})`,
      })),
    [criteria],
  );

  const submit = async () => {
    const body = scoreBodyOf(form, criteria);
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api<unknown>('POST', `/v1/portfolios/${enc(clé)}/scores`, body);
      onClose();
      setForm({ ticket: '', criterion: '', value: '' });
      onScored();
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
          setFailure(null);
        }
      }}
      size="sm"
      title={D.title}
      description={D.description}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <TextField
          label={D.ticket}
          mono
          value={form.ticket}
          maxLength={60}
          onChange={(v) => setForm((f) => ({ ...f, ticket: v }))}
        />
        <Select
          label={D.criterion}
          options={criterionOptions}
          value={form.criterion}
          onChange={(id) => setForm((f) => ({ ...f, criterion: id }))}
          placeholder={D.criterionEmpty}
        />
        <TextField
          label={D.value}
          mono
          value={form.value}
          onChange={(v) => setForm((f) => ({ ...f, value: v }))}
        />
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/** La modale « Publier une nouvelle version » (admin, pmo) : `POST …/scoring-model`, une ligne par critère. */
function PublishDialog({
  clé,
  open,
  onClose,
  onPublished,
}: {
  clé: string;
  open: boolean;
  onClose: () => void;
  onPublished: () => void;
}) {
  const t = useT();
  const D = t.portfolio.scoring.publishDialog;
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    const body = modelBodyOf({ text });
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api<ScoringModelView>('POST', `/v1/portfolios/${enc(clé)}/scoring-model`, body);
      onClose();
      setText('');
      onPublished();
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
          setFailure(null);
        }
      }}
      size="md"
      title={D.title}
      description={D.description}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? D.publishing : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <TextArea
          label={D.help}
          value={text}
          rows={6}
          placeholder={D.placeholder}
          onChange={(v) => setText(v)}
        />
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
