import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Button,
  Checkbox,
  ErrorState,
  KeyChip,
  Modal,
  Select,
  Skeleton,
  StatePill,
  Table,
  TextField,
  type SelectOption,
  type TableColumn,
} from '@athena/ui-v2';
import { api, ApiError, type Locale } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { formatDay } from '../ticket/format';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { notify } from '../shell/toasts';
import {
  compareQueryOf,
  HEALTH_TONE,
  paramOf,
  retentionBodyOf,
  snapshotIdOf,
  snapshotTakeBodyOf,
  visibleChangesOf,
  withParam,
  type SnapshotChange,
  type SnapshotComparison,
  type SnapshotDetail,
  type SnapshotLine,
  type SnapshotView,
} from './portfolio-model';
import {
  PILOTAGE_ROLES,
  WRITE_ROLES,
  usePpmRetention,
  useSnapshot,
  useSnapshotCompare,
  useSnapshots,
} from './use-portfolio';

const enc = encodeURIComponent;

/** Erreur lisible d'une écriture : le message serveur s'il est nommé, sinon l'exception. */
const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/** « 12 nov. 2026, 09:00 » pour un instant ISO. */
const dateTimeOf = (iso: string, locale: Locale): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

/** Le libellé d'un instantané pour un sélecteur : « 12 nov., 09:00 · Revue · label ». */
const snapshotOptionLabel = (s: SnapshotView, locale: Locale, kinds: Record<string, string>) =>
  `${dateTimeOf(s.takenAt, locale)} · ${kinds[s.kind] ?? s.kind}${s.label ? ` · ${s.label}` : ''}`;

/**
 * La section Instantanés du portefeuille (`/portefeuilles/:clé/instantanes`, L55, maquette « Portefeuille » — le
 * bouton « Figer un instantané ») : la liste des instantanés (`GET …/snapshots`), l'ouverture d'un instantané figé
 * dans l'adresse (`?id=…`, `GET …/snapshots/:id`), la comparaison de deux instantanés (`?a=…&b=…`,
 * `GET …/snapshots/compare`), la prise d'un instantané manuel (`POST …/snapshots`, admin et pmo) et la rétention
 * propre au portefeuille (`PUT …/snapshot-retention`, admin et pmo, préremplie du réglage de l'organisation lu par
 * `GET /v1/ppm-settings`). Lectures réservées aux rôles de pilotage.
 */
export function InstantanesView({ clé, name }: { clé: string; name?: string }) {
  const t = useT();
  const I = t.portfolio.instantanes;
  const locale = useLocale();
  const shell = useShell();
  const location = useLocation();
  const navigate = useNavigate();
  const canRead = hasAny(shell.roles, PILOTAGE_ROLES);
  const canWrite = hasAny(shell.roles, WRITE_ROLES);

  const list = useSnapshots(clé, canRead);
  const snapshots = list.state.status === 'ready' ? (list.state.value ?? []) : [];
  const id = snapshotIdOf(location.search);
  const detail = useSnapshot(clé, canRead, id ?? '');
  const detailValue = detail.state.status === 'ready' ? detail.state.value : null;
  const compareQuery = compareQueryOf(location.search);
  const compare = useSnapshotCompare(clé, canRead, compareQuery);

  const [taking, setTaking] = useState(false);
  const [label, setLabel] = useState('');
  const [retentionOpen, setRetentionOpen] = useState(false);

  const setParam = (paramName: string, value: string | null) =>
    navigate(`${location.pathname}${withParam(location.search, paramName, value)}`, {
      replace: true,
    });

  const take = async () => {
    setTaking(true);
    try {
      const created = await api<SnapshotView>(
        'POST',
        `/v1/portfolios/${enc(clé)}/snapshots`,
        snapshotTakeBodyOf(label),
      );
      notify({ message: t.portfolio.actions.snapshotTaken });
      setLabel('');
      list.reload();
      navigate(`${location.pathname}${withParam('', 'id', created.id)}`);
    } catch (error) {
      notify({ message: t.portfolio.actions.failed(readableOf(error)) });
    } finally {
      setTaking(false);
    }
  };

  const kindLabel = (kind: SnapshotView['kind']) => I.table.kinds[kind] ?? kind;

  const columns = useMemo<TableColumn<SnapshotView>[]>(
    () => [
      {
        id: 'takenAt',
        header: I.table.columns.takenAt,
        accessor: (s) => s.takenAt,
        width: 'md',
        cell: (s) => dateTimeOf(s.takenAt, locale),
      },
      {
        id: 'kind',
        header: I.table.columns.kind,
        accessor: (s) => kindLabel(s.kind),
        width: 'sm',
        cell: (s) => kindLabel(s.kind),
      },
      {
        id: 'label',
        header: I.table.columns.label,
        accessor: (s) => s.label,
        width: 'grow',
        cell: (s) => s.label || I.table.none,
      },
      {
        id: 'period',
        header: I.table.columns.period,
        accessor: (s) => s.period ?? '',
        width: 'sm',
        cell: (s) => s.period ?? I.table.none,
      },
      {
        id: 'projects',
        header: I.table.columns.projects,
        accessor: (s) => s.projects,
        kind: 'number',
        width: 'xs',
        cell: (s) => s.projects,
      },
      {
        id: 'takenBy',
        header: I.table.columns.takenBy,
        accessor: (s) => s.takenBy,
        width: 'md',
        cell: (s) => s.takenBy,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés et langue seuls
    [I, locale],
  );

  const options: SelectOption[] = useMemo(
    () =>
      snapshots.map((s) => ({ id: s.id, label: snapshotOptionLabel(s, locale, I.table.kinds) })),
    [snapshots, locale, I],
  );

  return (
    <div className="ath-portfolio__instantanes">
      <div className="ath-portfolio__head">
        {list.state.status === 'ready' && list.state.value !== null ? (
          <p className="ath-portfolio__subtitle">{I.subtitle(snapshots.length)}</p>
        ) : null}
        <div className="ath-portfolio__filters">
          {canWrite ? (
            <>
              <TextField
                label={I.takeLabel}
                hideLabel
                placeholder={I.takeLabel}
                className="ath-portfolio__take-label"
                value={label}
                maxLength={200}
                onChange={setLabel}
              />
              <Button size="sm" variant="secondary" isPending={taking} onPress={() => void take()}>
                {taking ? I.taking : I.take}
              </Button>
              <Button size="sm" variant="secondary" onPress={() => setRetentionOpen(true)}>
                {I.retention.button}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {list.state.status === 'loading' || (id !== null && detail.state.status === 'loading') ? (
        <Skeleton label={I.loading} lines={6} />
      ) : list.state.status === 'error' ? (
        <ErrorState
          title={I.loadError.title}
          retry={{ label: I.loadError.retry, onPress: list.reload }}
          headingLevel={3}
        />
      ) : !canRead || list.state.value === null ? (
        <p className="ath-portfolio__panel-note">{I.reserved}</p>
      ) : id !== null ? (
        detail.state.status === 'error' ? (
          <ErrorState
            title={I.loadError.title}
            retry={{ label: I.loadError.retry, onPress: detail.reload }}
            headingLevel={3}
          />
        ) : detailValue === null ? (
          <p className="ath-portfolio__panel-note">{I.reserved}</p>
        ) : (
          <SnapshotDetailView
            clé={clé}
            name={name}
            detail={detailValue}
            onBack={() => setParam('id', null)}
            locale={locale}
          />
        )
      ) : (
        <>
          <div className="ath-portfolio__table-frame">
            <Table
              label={I.table.label(name || clé)}
              columns={columns}
              rows={snapshots}
              getRowId={(s) => s.id}
              getRowLabel={(s) => I.table.rowLabel(s.id)}
              messages={I.table.messages}
              variant="rich"
              onRowOpen={(s) => setParam('id', s.id)}
              empty={<p>{I.table.empty}</p>}
            />
          </div>
          <section className="ath-portfolio__panel" aria-labelledby="ath-portfolio-compare">
            <h2 className="ath-portfolio__panel-title" id="ath-portfolio-compare">
              {I.compare.label}
            </h2>
            <div className="ath-portfolio__compare">
              <Select
                label={I.compare.from}
                className="ath-portfolio__select"
                options={options}
                value={paramOf(location.search, 'a') ?? ''}
                placeholder={I.compare.placeholder}
                onChange={(value) => setParam('a', value === '' ? null : value)}
              />
              <Select
                label={I.compare.to}
                className="ath-portfolio__select"
                options={options}
                value={paramOf(location.search, 'b') ?? ''}
                placeholder={I.compare.placeholder}
                onChange={(value) => setParam('b', value === '' ? null : value)}
              />
            </div>
            {compareQuery !== null ? (
              compare.state.status === 'loading' ? (
                <Skeleton label={I.compare.loading} lines={3} />
              ) : compare.state.status === 'error' ? (
                <ErrorState
                  compact
                  title={I.compare.loadError.title}
                  retry={{ label: I.compare.loadError.retry, onPress: compare.reload }}
                />
              ) : compare.state.value === null ? (
                <p className="ath-portfolio__panel-note">{I.reserved}</p>
              ) : (
                <CompareTable comparison={compare.state.value} locale={locale} />
              )
            ) : (
              <p className="ath-portfolio__panel-note">{I.compare.same}</p>
            )}
          </section>
        </>
      )}

      <RetentionDialog clé={clé} open={retentionOpen} onClose={() => setRetentionOpen(false)} />
    </div>
  );
}

/** Un instantané figé (`?id=…`) : ses totaux et son tableau de lignes, en lecture seule. */
function SnapshotDetailView({
  clé,
  name,
  detail,
  onBack,
  locale,
}: {
  clé: string;
  name: string | undefined;
  detail: SnapshotDetail;
  onBack: () => void;
  locale: Locale;
}) {
  const t = useT();
  const I = t.portfolio.instantanes;
  const S = t.portfolio.sante.table;
  const navigate = useNavigate();
  const day = (iso: string) => formatDay(iso, locale);
  const healthText = [
    `${detail.totals.byHealth.ok} ${S.healthStates.ok}`,
    `${detail.totals.byHealth.attention} ${S.healthStates.attention}`,
    `${detail.totals.byHealth.critical} ${S.healthStates.critical}`,
  ].join(' · ');
  const columns = useMemo<TableColumn<SnapshotLine>[]>(
    () => [
      {
        id: 'project',
        header: I.detail.table.columns.project,
        accessor: (l) => l.name,
        fullText: (l) => `${l.key} ${l.name}`,
        width: 'grow',
        cell: (l) => (
          <span className="ath-portfolio__cell-inline">
            <KeyChip variant="boxed" size="sm">
              {l.key}
            </KeyChip>
            <span className="ath-portfolio__cell-text">{l.name}</span>
          </span>
        ),
      },
      {
        id: 'health',
        header: I.detail.table.columns.health,
        accessor: (l) => l.health,
        width: 'grow',
        fullText: (l) =>
          `${S.healthStates[l.health]}${l.overridden ? ` (${I.detail.table.forced})` : ''}`,
        cell: (l) => (
          <span className="ath-portfolio__pill-row">
            <StatePill state={HEALTH_TONE[l.health]} label={S.healthStates[l.health]} />
            {l.overridden ? (
              <span className="ath-portfolio__forced">{I.detail.table.forced}</span>
            ) : null}
          </span>
        ),
      },
      {
        id: 'phase',
        header: I.detail.table.columns.phase,
        accessor: (l) => l.phase ?? '',
        width: 'xs',
        cell: (l) => l.phase ?? I.detail.table.none,
      },
      {
        id: 'plannedEnd',
        header: I.detail.table.columns.plannedEnd,
        accessor: (l) => l.plannedEnd ?? '',
        width: 'md',
        cell: (l) => (l.plannedEnd !== null ? day(l.plannedEnd) : I.detail.table.none),
      },
      {
        id: 'nextReview',
        header: I.detail.table.columns.nextReview,
        accessor: (l) => l.nextReview ?? '',
        width: 'md',
        cell: (l) => (l.nextReview !== null ? day(l.nextReview) : I.detail.table.none),
      },
      {
        id: 'progress',
        header: I.detail.table.columns.progress,
        accessor: (l) => l.progress,
        kind: 'number',
        width: 'xs',
        cell: (l) => `${l.progress} %`,
      },
      {
        id: 'late',
        header: I.detail.table.columns.late,
        accessor: (l) => l.late,
        kind: 'number',
        width: 'xs',
        cell: (l) => l.late,
      },
      {
        id: 'blocked',
        header: I.detail.table.columns.blocked,
        accessor: (l) => l.blocked,
        kind: 'number',
        width: 'xs',
        cell: (l) => l.blocked,
      },
      {
        id: 'maxRisk',
        header: I.detail.table.columns.maxRisk,
        accessor: (l) => l.maxRisk ?? -1,
        kind: 'number',
        width: 'xs',
        cell: (l) => l.maxRisk ?? I.detail.table.none,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés et langue seuls
    [I, S, locale],
  );
  return (
    <div className="ath-portfolio__snapshot">
      <div className="ath-portfolio__head">
        <p className="ath-portfolio__subtitle">
          {I.detail.takenAt(dateTimeOf(detail.takenAt, locale), detail.takenBy)}
          {detail.label ? ` · ${detail.label}` : ''}
        </p>
        <div className="ath-portfolio__filters">
          <Button size="sm" variant="secondary" onPress={onBack}>
            {I.backToList}
          </Button>
        </div>
      </div>
      <p className="ath-portfolio__subtitle">
        {I.detail.totals(
          detail.totals.projects,
          healthText,
          detail.totals.late,
          detail.totals.blocked,
          detail.totals.progress,
        )}
      </p>
      <div className="ath-portfolio__table-frame">
        <Table
          label={I.detail.table.label(name || clé)}
          columns={columns}
          rows={detail.lines}
          getRowId={(l) => l.key}
          getRowLabel={(l) => I.detail.table.rowLabel(l.key)}
          messages={I.detail.table.messages}
          variant="rich"
          onRowOpen={(l) => navigate(`/p/${enc(l.key)}`)}
          empty={<p>{I.detail.table.empty}</p>}
        />
      </div>
    </div>
  );
}

/** La comparaison de deux instantanés : le tableau des écarts (projets inchangés écartés). */
function CompareTable({ comparison, locale }: { comparison: SnapshotComparison; locale: Locale }) {
  const t = useT();
  const I = t.portfolio.instantanes;
  const S = t.portfolio.sante.table;
  const navigate = useNavigate();
  const day = (iso: string) => formatDay(iso, locale);
  const changes = visibleChangesOf(comparison.changes);
  const arrow = (from: string | null, to: string | null) =>
    from === to
      ? (from ?? I.compare.table.none)
      : I.compare.table.arrow(from ?? I.compare.table.none, to ?? I.compare.table.none);
  const healthArrow = (from: string | null, to: string | null) =>
    arrow(
      from !== null ? (S.healthStates[from as keyof typeof S.healthStates] ?? from) : null,
      to !== null ? (S.healthStates[to as keyof typeof S.healthStates] ?? to) : null,
    );
  const columns = useMemo<TableColumn<SnapshotChange>[]>(
    () => [
      {
        id: 'project',
        header: I.compare.table.columns.project,
        accessor: (c) => c.name,
        fullText: (c) => `${c.key} ${c.name}`,
        width: 'grow',
        cell: (c) => (
          <span className="ath-portfolio__cell-inline">
            <KeyChip variant="boxed" size="sm">
              {c.key}
            </KeyChip>
            <span className="ath-portfolio__cell-text">{c.name}</span>
          </span>
        ),
      },
      {
        id: 'change',
        header: I.compare.table.columns.change,
        accessor: (c) => I.compare.table.changes[c.change],
        width: 'sm',
        cell: (c) => (
          <StatePill
            state={
              c.change === 'added'
                ? 'validated'
                : c.change === 'removed'
                  ? 'blocking'
                  : c.change === 'changed'
                    ? 'at-risk'
                    : 'in-progress'
            }
            label={I.compare.table.changes[c.change]}
          />
        ),
      },
      {
        id: 'health',
        header: I.compare.table.columns.health,
        accessor: (c) => `${c.health.from ?? ''}→${c.health.to ?? ''}`,
        width: 'md',
        cell: (c) => healthArrow(c.health.from, c.health.to),
      },
      {
        id: 'phase',
        header: I.compare.table.columns.phase,
        accessor: (c) => `${c.phase.from ?? ''}→${c.phase.to ?? ''}`,
        width: 'sm',
        cell: (c) => arrow(c.phase.from, c.phase.to),
      },
      {
        id: 'plannedEnd',
        header: I.compare.table.columns.plannedEnd,
        accessor: (c) => `${c.plannedEnd.from ?? ''}→${c.plannedEnd.to ?? ''}`,
        width: 'md',
        cell: (c) =>
          arrow(
            c.plannedEnd.from !== null ? day(c.plannedEnd.from) : null,
            c.plannedEnd.to !== null ? day(c.plannedEnd.to) : null,
          ),
      },
      {
        id: 'late',
        header: I.compare.table.columns.late,
        accessor: (c) => c.late.to ?? -1,
        kind: 'number',
        width: 'xs',
        cell: (c) =>
          arrow(
            c.late.from !== null ? String(c.late.from) : null,
            c.late.to !== null ? String(c.late.to) : null,
          ),
      },
      {
        id: 'progress',
        header: I.compare.table.columns.progress,
        accessor: (c) => c.progress.to ?? -1,
        kind: 'number',
        width: 'xs',
        cell: (c) =>
          arrow(
            c.progress.from !== null ? `${c.progress.from} %` : null,
            c.progress.to !== null ? `${c.progress.to} %` : null,
          ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés et langue seuls
    [I, S, locale],
  );
  return (
    <>
      <p className="ath-portfolio__subtitle">
        {I.compare.caption(
          dateTimeOf(comparison.from.takenAt, locale),
          dateTimeOf(comparison.to.takenAt, locale),
        )}
      </p>
      {changes.length === 0 ? (
        <p className="ath-portfolio__panel-note">{I.compare.empty}</p>
      ) : (
        <div className="ath-portfolio__table-frame">
          <Table
            label={I.compare.table.label}
            columns={columns}
            rows={changes}
            getRowId={(c) => c.key}
            getRowLabel={(c) => I.compare.table.rowLabel(c.key)}
            messages={I.compare.table.messages}
            variant="rich"
            onRowOpen={(c) => navigate(`/p/${enc(c.key)}`)}
            empty={<p>{I.compare.table.empty}</p>}
          />
        </div>
      )}
    </>
  );
}

/** La modale de rétention (admin, pmo) : `PUT /v1/portfolios/:clé/snapshot-retention`, préremplie du réglage de l'organisation. */
function RetentionDialog({
  clé,
  open,
  onClose,
}: {
  clé: string;
  open: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const R = t.portfolio.instantanes.retention;
  const settings = usePpmRetention();
  const org = settings.state.status === 'ready' ? settings.state.value : null;
  const [weeks, setWeeks] = useState<string>('');
  const [weeksNever, setWeeksNever] = useState(false);
  const [months, setMonths] = useState<string>('');
  const [monthsNever, setMonthsNever] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [prefilled, setPrefilled] = useState(false);

  // Préremplissage à l'ouverture (réglage de l'organisation lu par `GET /v1/ppm-settings`).
  useEffect(() => {
    if (open && org !== null && !prefilled) {
      setWeeks(org.weeks !== null ? String(org.weeks) : '');
      setWeeksNever(org.weeks === null);
      setMonths(org.reviewMonths !== null ? String(org.reviewMonths) : '');
      setMonthsNever(org.reviewMonths === null);
      setPrefilled(true);
    }
    if (!open) setPrefilled(false);
  }, [open, org, prefilled]);

  const submit = async () => {
    // « Jamais » coché → null ; sinon la saisie doit être un entier (les bornes sont validées par `retentionBodyOf`).
    const parse = (text: string, never: boolean): number | null | 'invalid' => {
      if (never) return null;
      const trimmed = text.trim();
      if (trimmed === '') return 'invalid';
      const n = Number(trimmed);
      return Number.isFinite(n) ? n : 'invalid';
    };
    const weeksValue = parse(weeks, weeksNever);
    const monthsValue = parse(months, monthsNever);
    const body =
      weeksValue === 'invalid' || monthsValue === 'invalid'
        ? null
        : retentionBodyOf(weeksValue, monthsValue);
    if (body === null) {
      setFailure(R.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api<unknown>('PUT', `/v1/portfolios/${enc(clé)}/snapshot-retention`, body);
      notify({ message: R.saved });
      onClose();
    } catch (error) {
      setFailure(R.failed(readableOf(error)));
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
      title={R.title}
      description={R.description}
      closeLabel={R.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {R.cancel}
          </Button>
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? R.saving : R.save}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        {org !== null ? (
          <p className="ath-form__hint">
            {R.orgHint(
              org.weeks !== null ? String(org.weeks) : R.never.toLowerCase(),
              org.reviewMonths !== null ? String(org.reviewMonths) : R.never.toLowerCase(),
            )}
          </p>
        ) : null}
        <TextField
          label={R.weeks}
          type="number"
          value={weeks}
          isDisabled={weeksNever}
          onChange={setWeeks}
        />
        <Checkbox isSelected={weeksNever} onChange={setWeeksNever}>
          {R.never}
        </Checkbox>
        <TextField
          label={R.reviewMonths}
          type="number"
          value={months}
          isDisabled={monthsNever}
          onChange={setMonths}
        />
        <Checkbox isSelected={monthsNever} onChange={setMonthsNever}>
          {R.never}
        </Checkbox>
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
