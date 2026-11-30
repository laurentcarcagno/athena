import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Button,
  ErrorState,
  IconButton,
  KeyChip,
  Modal,
  Skeleton,
  StatePill,
  Table,
  TextField,
  type SelectOption,
  type SemanticState,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { api, ApiError } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { formatDay } from '../ticket/format';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { notify } from '../shell/toasts';
import {
  dependencyCellOf,
  dependencyCreateBodyOf,
  parsePropagation,
  propagateBodyOf,
  type DependencyGraphView,
  type DependencyLinkView,
  type PropagationView,
} from './portfolio-model';
import { PILOTAGE_ROLES, useDependencies, WRITE_ROLES } from './use-portfolio';

const enc = encodeURIComponent;

/** Erreur lisible d'une écriture : le message serveur s'il est nommé, sinon l'exception. */
const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/** La teinte d'une marge : violée (négative) ou critique (nulle) en « blocking », sinon sans pastille. */
const slackToneOf = (slack: number | null): SemanticState | null =>
  slack !== null && slack <= 0 ? 'blocking' : null;

/**
 * La section Dépendances du portefeuille (`/portefeuilles/:clé/dependances`, L57, motif M-Synthèse) : le graphe
 * lu par `GET /v1/portfolios/:clé/dependencies` — la **matrice prédécesseur × successeur**, puis les **liens**
 * (prédécesseur et successeur en `KeyChip` vers leurs fiches, décalage, marge en jours ouvrés avec la pastille
 * « critique »/« violée » quand la marge est consommée). « Ajouter une dépendance » et « Supprimer » (admin, pmo :
 * `POST /v1/dependencies`, `DELETE /v1/dependencies/:id`, modale de confirmation) ; **« Propager un retard »**
 * (tous les rôles de pilotage) : modale `POST /v1/dependencies/propagate` qui calcule en lecture seule et affiche
 * l'aperçu des impacts (rien n'est écrit dans les plannings). Module toujours actif. Lecture réservée aux rôles
 * de pilotage.
 */
export function DependancesView({ clé, name }: { clé: string; name?: string }) {
  const t = useT();
  const D = t.portfolio.dependances;
  const locale = useLocale();
  const shell = useShell();
  const navigate = useNavigate();
  const canRead = hasAny(shell.roles, PILOTAGE_ROLES);
  const canWrite = hasAny(shell.roles, WRITE_ROLES);
  const graph = useDependencies(clé, canRead);
  const data = graph.state.status === 'ready' ? graph.state.value : null;
  const [addOpen, setAddOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<DependencyLinkView | null>(null);
  const [propOpen, setPropOpen] = useState(false);
  const day = (iso: string) => formatDay(iso, locale);
  const criticalCount = data?.links.filter((l) => l.critical).length ?? 0;

  const matrixColumns = useMemo<TableColumn<string>[]>(
    () => [
      {
        id: 'from',
        header: D.matrix.from,
        accessor: (p) => p,
        width: 'sm',
        cell: (p) => (
          <KeyChip variant="boxed" size="sm">
            {p}
          </KeyChip>
        ),
      },
      ...(data?.projects ?? []).map(
        (p): TableColumn<string> => ({
          id: `to-${p}`,
          header: p,
          accessor: (from) => {
            const cell = dependencyCellOf(data!, from, p);
            return cell ? cell.count * 1000 + cell.critical : -1;
          },
          kind: 'number',
          width: 'xs',
          cell: (from) => {
            const cell = dependencyCellOf(data!, from, p);
            if (from === p || cell === null)
              return <span className="ath-portfolio__note">{D.matrix.empty}</span>;
            return (
              <span className="ath-portfolio__cell-inline">
                <b className="ath-portfolio__criteria">{cell.count}</b>
                {cell.critical > 0 ? (
                  <StatePill state="blocking" label={D.matrix.critical(cell.critical)} />
                ) : null}
              </span>
            );
          },
        }),
      ),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés et graphe seuls
    [D, data],
  );

  const linkColumns = useMemo<TableColumn<DependencyLinkView>[]>(
    () => [
      {
        id: 'from',
        header: D.links.columns.from,
        accessor: (l) => l.from.key,
        width: 'md',
        cell: (l) => (
          <Link
            className="ath-portfolio__risk-key"
            to={`/p/${enc(l.from.project)}/a/${enc(l.from.key)}`}
          >
            <KeyChip variant="boxed" size="sm">
              {l.from.key}
            </KeyChip>
          </Link>
        ),
      },
      {
        id: 'to',
        header: D.links.columns.to,
        accessor: (l) => l.to.key,
        width: 'md',
        cell: (l) => (
          <Link
            className="ath-portfolio__risk-key"
            to={`/p/${enc(l.to.project)}/a/${enc(l.to.key)}`}
          >
            <KeyChip variant="boxed" size="sm">
              {l.to.key}
            </KeyChip>
          </Link>
        ),
      },
      {
        id: 'lag',
        header: D.links.columns.lag,
        accessor: (l) => l.lagDays,
        kind: 'number',
        width: 'xs',
        cell: (l) => l.lagDays,
      },
      {
        id: 'slack',
        header: D.links.columns.slack,
        accessor: (l) => l.slackDays ?? -999,
        width: 'md',
        fullText: (l) =>
          l.slackDays === null
            ? D.links.noDates
            : `${D.links.days(l.slackDays)}${l.critical ? ` · ${l.slackDays < 0 ? D.links.violated : D.links.critical}` : ''}`,
        cell: (l) => {
          if (l.slackDays === null)
            return <span className="ath-portfolio__note">{D.links.noDates}</span>;
          const tone = slackToneOf(l.slackDays);
          return (
            <span className="ath-portfolio__cell-inline">
              <span className="ath-portfolio__criteria">{D.links.days(l.slackDays)}</span>
              {tone !== null ? (
                <StatePill
                  state={tone}
                  label={l.slackDays < 0 ? D.links.violated : D.links.critical}
                />
              ) : null}
            </span>
          );
        },
      },
      {
        id: 'actions',
        header: D.links.columns.actions,
        accessor: (l) => (canWrite ? 'remove' : ''),
        width: 'xs',
        cell: (l) =>
          canWrite ? (
            <span
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
              }}
            >
              <IconButton
                icon="trash"
                size="sm"
                variant="secondary"
                label={D.links.removeLabel(l.from.key, l.to.key)}
                onPress={() => setRemoveTarget(l)}
              />
            </span>
          ) : (
            D.links.none
          ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés et droits seuls
    [D, canWrite],
  );

  return (
    <div className="ath-portfolio__dependances">
      <div className="ath-portfolio__head">
        {data !== null ? (
          <p className="ath-portfolio__subtitle">{D.subtitle(data.links.length, criticalCount)}</p>
        ) : null}
        <div className="ath-portfolio__filters">
          {canWrite ? (
            <Button size="sm" variant="primary" onPress={() => setAddOpen(true)}>
              {D.add}
            </Button>
          ) : null}
          <Button size="sm" variant="secondary" onPress={() => setPropOpen(true)}>
            {D.propagate}
          </Button>
        </div>
      </div>
      {graph.state.status === 'loading' ? (
        <Skeleton label={D.loading} lines={6} />
      ) : graph.state.status === 'error' ? (
        <ErrorState
          title={D.loadError.title}
          retry={{ label: D.loadError.retry, onPress: graph.reload }}
          headingLevel={3}
        />
      ) : !canRead || data === null ? (
        <p className="ath-portfolio__panel-note">{D.reserved}</p>
      ) : (
        <>
          {data.links.length > 0 ? (
            <section className="ath-portfolio__section" aria-labelledby="ath-portfolio-dep-matrix">
              <h3 className="ath-portfolio__panel-title" id="ath-portfolio-dep-matrix">
                {D.matrix.title}
              </h3>
              <div className="ath-portfolio__table-frame">
                <Table
                  label={D.matrix.label(data.projects.length)}
                  columns={matrixColumns}
                  rows={data.projects}
                  getRowId={(p) => p}
                  getRowLabel={(p) => p}
                  messages={D.links.messages}
                  variant="rich"
                  empty={<p>{D.links.empty}</p>}
                />
              </div>
            </section>
          ) : null}
          <section className="ath-portfolio__section" aria-labelledby="ath-portfolio-dep-links">
            <div className="ath-portfolio__table-frame">
              <Table
                label={D.links.label(name || clé)}
                columns={linkColumns}
                rows={data.links}
                getRowId={(l) => l.id}
                getRowLabel={(l) => D.links.rowLabel(l.from.key, l.to.key)}
                messages={D.links.messages as TableMessages}
                variant="rich"
                onRowOpen={(l) => navigate(`/p/${enc(l.from.project)}/a/${enc(l.from.key)}`)}
                empty={<p>{D.links.empty}</p>}
              />
            </div>
          </section>
        </>
      )}
      {canWrite ? (
        <AddDialog
          open={addOpen}
          onClose={() => setAddOpen(false)}
          onAdded={() => {
            notify({ message: D.added });
            graph.reload();
          }}
        />
      ) : null}
      <RemoveDialog
        link={removeTarget}
        onClose={() => setRemoveTarget(null)}
        onRemoved={() => {
          notify({ message: D.removed });
          graph.reload();
        }}
      />
      <PropagateDialog clé={clé} open={propOpen} onClose={() => setPropOpen(false)} />
    </div>
  );
}

/** La modale « Ajouter une dépendance » (admin, pmo) : `POST /v1/dependencies` — validation client = `DependencyInput`. */
function AddDialog({
  open,
  onClose,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: () => void;
}) {
  const t = useT();
  const D = t.portfolio.dependances.addDialog;
  const [form, setForm] = useState({ from: '', to: '', lagDays: '0' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  if (open && !opened) {
    setForm({ from: '', to: '', lagDays: '0' });
    setOpened(true);
  }
  if (!open && opened) setOpened(false);

  const submit = async () => {
    const body = dependencyCreateBodyOf(form);
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api<unknown>('POST', '/v1/dependencies', body);
      onClose();
      onAdded();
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
            {pending ? D.creating : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <TextField
          label={D.from}
          mono
          value={form.from}
          maxLength={60}
          onChange={(v) => setForm((f) => ({ ...f, from: v }))}
        />
        <TextField
          label={D.to}
          mono
          value={form.to}
          maxLength={60}
          onChange={(v) => setForm((f) => ({ ...f, to: v }))}
        />
        <TextField
          label={D.lag}
          mono
          value={form.lagDays}
          onChange={(v) => setForm((f) => ({ ...f, lagDays: v }))}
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

/** La modale de confirmation « Supprimer la dépendance » (admin, pmo) : `DELETE /v1/dependencies/:id` (204). */
function RemoveDialog({
  link,
  onClose,
  onRemoved,
}: {
  link: DependencyLinkView | null;
  onClose: () => void;
  onRemoved: () => void;
}) {
  const t = useT();
  const D = t.portfolio.dependances.removeDialog;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const open = link !== null;

  const submit = async () => {
    if (link === null) return;
    setPending(true);
    setFailure(null);
    try {
      await api<unknown>('DELETE', `/v1/dependencies/${enc(link.id)}`);
      onClose();
      onRemoved();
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
      description={
        link !== null ? D.description(link.from.key, link.to.key) : D.description('', '')
      }
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button variant="danger" isPending={pending} onPress={() => void submit()}>
            {pending ? D.removing : D.confirm}
          </Button>
        </>
      )}
    >
      {failure !== null ? (
        <p className="ath-form__error" role="alert">
          {failure}
        </p>
      ) : null}
    </Modal>
  );
}

/**
 * La modale « Propager un retard » (lecture pour tous les rôles de pilotage) : `POST /v1/dependencies/propagate`
 * calcule en lecture seule et l'aperçu des impacts est affiché dans la modale — rien n'est écrit.
 */
function PropagateDialog({
  clé,
  open,
  onClose,
}: {
  clé: string;
  open: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const D = t.portfolio.dependances.propagateDialog;
  const locale = useLocale();
  const [form, setForm] = useState({ ticket: '', shiftDays: '3' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [result, setResult] = useState<PropagationView | null>(null);
  const day = (iso: string) => formatDay(iso, locale);

  const submit = async () => {
    const body = propagateBodyOf(form);
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const raw = await api<unknown>(
        'POST',
        '/v1/dependencies/propagate',
        body,
      );
      const parsed = parsePropagation(raw);
      if (parsed === null) throw new Error('forme illisible');
      setResult(parsed);
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const impactColumns = useMemo<TableColumn<PropagationView['impacts'][number]>[]>(
    () => [
      {
        id: 'key',
        header: D.columns.key,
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
        header: D.columns.project,
        accessor: (i) => i.project,
        width: 'xs',
        cell: (i) => i.project,
      },
      {
        id: 'shift',
        header: D.columns.shift,
        accessor: (i) => i.shiftDays,
        kind: 'number',
        width: 'xs',
        cell: (i) => `+${i.shiftDays} j`,
      },
      {
        id: 'newStart',
        header: D.columns.newStart,
        accessor: (i) => i.newStart ?? '',
        width: 'sm',
        cell: (i) => (i.newStart !== null ? day(i.newStart) : D.none),
      },
      {
        id: 'newEnd',
        header: D.columns.newEnd,
        accessor: (i) => i.newEnd ?? '',
        width: 'sm',
        cell: (i) => (i.newEnd !== null ? day(i.newEnd) : D.none),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés et langue seuls
    [D, locale],
  );

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
          setFailure(null);
          setResult(null);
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
            {pending ? D.computing : D.submit}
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
        <TextField
          label={D.shift}
          mono
          value={form.shiftDays}
          onChange={(v) => setForm((f) => ({ ...f, shiftDays: v }))}
        />
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
        <p className="ath-form__hint">{D.readOnly}</p>
        {result !== null ? (
          <section aria-label={D.resultTitle(result.origin, result.shiftDays)}>
            <h3 className="ath-portfolio__panel-title">
              {D.resultTitle(result.origin, result.shiftDays)}
            </h3>
            {result.impacts.length === 0 ? (
              <p className="ath-portfolio__panel-note">{D.noImpact}</p>
            ) : (
              <div className="ath-portfolio__table-frame">
                <Table
                  label={D.tableLabel(result.origin, result.shiftDays, result.impacts.length)}
                  columns={impactColumns}
                  rows={result.impacts}
                  getRowId={(i) => i.key}
                  getRowLabel={(i) => D.rowLabel(i.key)}
                  messages={D.messages}
                  variant="rich"
                  empty={<p>{D.noImpact}</p>}
                />
              </div>
            )}
          </section>
        ) : null}
      </div>
    </Modal>
  );
}
