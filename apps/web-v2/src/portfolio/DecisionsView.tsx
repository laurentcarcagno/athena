import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Button,
  ErrorState,
  IconButton,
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
import { useLocale, useT } from '../i18n';
import { euroOf } from '../dashboard/widget-model';
import { formatDay } from '../ticket/format';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { notify } from '../shell/toasts';
import {
  DECISION_KINDS,
  decisionCreateBodyOf,
  decisionsQueryOf,
  isApplicableDecision,
  paramOf,
  withParam,
  type DecisionKind,
  type PortfolioDecision,
} from './portfolio-model';
import { PILOTAGE_ROLES, useDecisions, useHealthTable, WRITE_ROLES } from './use-portfolio';

const enc = encodeURIComponent;

/** Erreur lisible d'une écriture : le message serveur s'il est nommé, sinon l'exception. */
const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/** Les rôles qui appliquent un avenant de budget (`POST …/decisions/:id/apply` : admin, pmo, finance). */
const APPLY_ROLES = ['admin', 'pmo', 'finance'] as const;

/** La teinte d'une sorte de décision (le libellé nommé porte le sens). */
const KIND_TONE: Record<DecisionKind, SemanticState> = {
  continue: 'validated',
  suspend: 'at-risk',
  stop: 'blocking',
  close: 'in-progress',
  change: 'suspect',
};

/**
 * La section Décisions du portefeuille (`/portefeuilles/:clé/decisions`, L56) : le journal des décisions lu par
 * `GET /v1/portfolios/:clé/decisions[?project=…&kind=…]` — filtres dans l'adresse (`?projet=`, `?sorte=`) — du
 * plus récent au plus ancien : décidée le, projet (ligne ouvrant le projet), sorte en pastille nommée, motif avec
 * ses conditions, échéance, écart de coût et de délai, transition proposée (jamais appliquée par la décision),
 * décidée par, et l'application. « Enregistrer une décision » (admin, pmo) : modale `POST …/decisions` ;
 * « Appliquer l'avenant » (admin, pmo, finance) sur un changement chiffré non encore appliqué : modale de
 * confirmation puis `POST …/decisions/:id/apply` (une seule fois, 409 dit dans la modale). Lecture réservée aux
 * rôles de pilotage.
 */
export function DecisionsView({ clé, name }: { clé: string; name?: string }) {
  const t = useT();
  const D = t.portfolio.decisions;
  const locale = useLocale();
  const shell = useShell();
  const location = useLocation();
  const navigate = useNavigate();
  const canRead = hasAny(shell.roles, PILOTAGE_ROLES);
  const canWrite = hasAny(shell.roles, WRITE_ROLES);
  const canApply = hasAny(shell.roles, APPLY_ROLES);
  // La liste des projets du portefeuille vient du tableau de santé (lecture ouverte à tous les rôles du contrat).
  const health = useHealthTable(canRead ? clé : '');
  const projects = health.state.status === 'ready' ? health.state.value.rows : [];
  const query = decisionsQueryOf(location.search);
  const decisions = useDecisions(clé, canRead, query);
  const data = decisions.state.status === 'ready' ? decisions.state.value : null;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [applyTarget, setApplyTarget] = useState<PortfolioDecision | null>(null);
  const day = (iso: string) => formatDay(iso, locale);

  const setParam = (name: string, value: string | null) =>
    navigate(`${location.pathname}${withParam(location.search, name, value)}`, { replace: true });

  const projectOptions: SelectOption[] = useMemo(
    () => projects.map((r) => ({ id: r.key, label: `${r.key} — ${r.name}` })),
    [projects],
  );
  const kindOptions: SelectOption[] = useMemo(
    () => [
      { id: '', label: D.filters.kind.all },
      ...DECISION_KINDS.map((k) => ({ id: k, label: D.kinds[k] })),
    ],
    [D],
  );

  const columns = useMemo<TableColumn<PortfolioDecision>[]>(
    () => [
      {
        id: 'decidedAt',
        header: D.table.columns.decidedAt,
        accessor: (r) => r.decidedAt,
        width: 'sm',
        cell: (r) => (r.decidedAt !== '' ? day(r.decidedAt.slice(0, 10)) : D.table.none),
      },
      {
        id: 'project',
        header: D.table.columns.project,
        accessor: (r) => r.project,
        width: 'xs',
        cell: (r) => (
          <KeyChip variant="boxed" size="sm">
            {r.project}
          </KeyChip>
        ),
      },
      {
        id: 'kind',
        header: D.table.columns.kind,
        accessor: (r) => D.kinds[r.kind],
        width: 'sm',
        cell: (r) => <StatePill state={KIND_TONE[r.kind]} label={D.kinds[r.kind]} />,
      },
      {
        id: 'rationale',
        header: D.table.columns.rationale,
        accessor: (r) => r.rationale,
        width: 'grow',
        fullText: (r) =>
          [
            r.rationale,
            r.conditions !== '' ? D.table.conditions(r.conditions) : '',
            r.dueOn !== null ? D.table.due(day(r.dueOn)) : '',
            r.costDelta !== null ? D.table.cost(euroOf(r.costDelta, locale)) : '',
            r.scheduleDeltaDays !== null ? D.table.days(r.scheduleDeltaDays) : '',
            r.owner !== null ? r.owner : '',
          ]
            .filter(Boolean)
            .join(' · '),
        // une seule ligne dans la cellule (la ligne virtualisée a une hauteur fixe) : le détail complet
        // est dans `fullText` (lu par le lecteur d'écran et montré dans l'info-bulle de la cellule)
        cell: (r) => (
          <span className="ath-portfolio__cell-text">
            {[
              r.rationale,
              r.conditions !== '' ? D.table.conditions(r.conditions) : '',
              r.dueOn !== null ? D.table.due(day(r.dueOn)) : '',
              r.costDelta !== null ? D.table.cost(euroOf(r.costDelta, locale)) : '',
              r.scheduleDeltaDays !== null ? D.table.days(r.scheduleDeltaDays) : '',
              r.owner !== null ? r.owner : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        ),
      },
      {
        id: 'proposal',
        header: D.table.columns.proposal,
        accessor: (r) =>
          r.proposedState !== null
            ? (D.proposedStates[r.proposedState as keyof typeof D.proposedStates] ??
              r.proposedState)
            : '',
        width: 'sm',
        cell: (r) =>
          r.proposedState !== null ? (
            <span className="ath-portfolio__note">
              {D.proposedStates[r.proposedState as keyof typeof D.proposedStates] ??
                r.proposedState}
            </span>
          ) : (
            D.table.none
          ),
      },
      {
        id: 'decidedBy',
        header: D.table.columns.decidedBy,
        accessor: (r) => r.decidedBy,
        width: 'sm',
        cell: (r) => r.decidedBy,
      },
      {
        id: 'application',
        header: D.table.columns.application,
        accessor: (r) =>
          r.appliedAt !== null ? r.appliedAt : isApplicableDecision(r) ? 'apply' : '',
        // icône « Appliquer l’avenant » avec son libellé en nom accessible et info-bulle
        width: 'sm',
        cell: (r) =>
          r.appliedAt !== null ? (
            <span className="ath-portfolio__note">
              {D.table.appliedOn(day(r.appliedAt.slice(0, 10)))}
            </span>
          ) : isApplicableDecision(r) && canApply ? (
            // comme la boîte de réception : le clic sur l'action de la ligne n'ouvre pas la ligne
            <span
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
              }}
            >
              <IconButton
                icon="check"
                size="sm"
                variant="secondary"
                label={D.table.apply}
                onPress={() => setApplyTarget(r)}
              />
            </span>
          ) : (
            D.table.notApplicable
          ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés, langue et droits seuls
    [D, locale, canApply],
  );
  const messages: TableMessages = D.table.messages;

  return (
    <div className="ath-portfolio__decisions">
      <div className="ath-portfolio__head">
        {data !== null ? (
          <p className="ath-portfolio__subtitle">{D.subtitle(data.length)}</p>
        ) : null}
        <div className="ath-portfolio__filters" role="group" aria-label={D.filters.label}>
          <Select
            label={D.filters.project.label}
            className="ath-portfolio__select"
            options={[{ id: '', label: D.filters.project.all }, ...projectOptions]}
            value={paramOf(location.search, 'projet') ?? ''}
            onChange={(id) => setParam('projet', id === '' ? null : id)}
            placeholder={D.filters.project.empty}
          />
          <Select
            label={D.filters.kind.label}
            className="ath-portfolio__select"
            options={kindOptions}
            value={paramOf(location.search, 'sorte') ?? ''}
            onChange={(id) => setParam('sorte', id === '' ? null : id)}
          />
          {canWrite ? (
            <Button size="sm" variant="primary" onPress={() => setDialogOpen(true)}>
              {D.create}
            </Button>
          ) : null}
        </div>
      </div>
      {decisions.state.status === 'loading' ? (
        <Skeleton label={D.loading} lines={5} />
      ) : decisions.state.status === 'error' ? (
        <ErrorState
          title={D.loadError.title}
          retry={{ label: D.loadError.retry, onPress: decisions.reload }}
          headingLevel={3}
        />
      ) : !canRead || data === null ? (
        <p className="ath-portfolio__panel-note">{D.reserved}</p>
      ) : (
        <div className="ath-portfolio__table-frame">
          <Table
            label={D.table.label(name || clé)}
            columns={columns}
            rows={data}
            getRowId={(r) => r.id}
            getRowLabel={(r) => D.table.rowLabel(r.id)}
            messages={messages}
            variant="rich"
            onRowOpen={(r) => navigate(`/p/${enc(r.project)}`)}
            empty={<p>{D.table.empty}</p>}
          />
        </div>
      )}
      {canWrite ? (
        <DecisionDialog
          clé={clé}
          projects={projectOptions}
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          onCreated={() => {
            notify({ message: D.created });
            decisions.reload();
          }}
        />
      ) : null}
      <ApplyDialog
        clé={clé}
        decision={applyTarget}
        onClose={() => setApplyTarget(null)}
        onApplied={() => {
          notify({ message: D.applied });
          decisions.reload();
        }}
      />
    </div>
  );
}

/**
 * La modale « Enregistrer une décision » (admin, pmo) : `POST /v1/portfolios/:clé/decisions`. Les champs
 * chiffrés (écart de coût, catégorie budgétaire, écart de délai) n'apparaissent que pour un changement chiffré,
 * comme la v1 ; le motif est obligatoire. `reviewId` n'est pas proposé (facultatif dans l'API).
 */
function DecisionDialog({
  clé,
  projects,
  open,
  onClose,
  onCreated,
}: {
  clé: string;
  projects: SelectOption[];
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const t = useT();
  const D = t.portfolio.decisions.dialog;
  const K = t.portfolio.decisions.kinds;
  const [form, setForm] = useState({
    project: '',
    kind: 'continue',
    rationale: '',
    conditions: '',
    owner: '',
    dueOn: '',
    costDelta: '',
    scheduleDeltaDays: '',
    budgetCategory: '',
  });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (open && !opened) {
      setForm({
        project: projects[0]?.id ?? '',
        kind: 'continue',
        rationale: '',
        conditions: '',
        owner: '',
        dueOn: '',
        costDelta: '',
        scheduleDeltaDays: '',
        budgetCategory: '',
      });
      setOpened(true);
    }
    if (!open) setOpened(false);
  }, [open, opened, projects]);

  const set = (patch: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...patch }));
    if (failure !== null) setFailure(null);
  };

  const submit = async () => {
    if (
      form.kind === 'change' &&
      form.costDelta.trim() !== '' &&
      form.budgetCategory.trim() === ''
    ) {
      setFailure(D.categoryRequired);
      return;
    }
    const body = decisionCreateBodyOf(form);
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api<PortfolioDecision>('POST', `/v1/portfolios/${enc(clé)}/decisions`, body);
      onClose();
      onCreated();
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const kindOptions: SelectOption[] = DECISION_KINDS.map((k) => ({ id: k, label: K[k] }));
  const isChange = form.kind === 'change';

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
        <Select
          label={D.project}
          options={projects}
          value={form.project}
          onChange={(id) => set({ project: id })}
          placeholder={t.portfolio.decisions.filters.project.empty}
        />
        <Select
          label={D.kind}
          options={kindOptions}
          value={form.kind}
          onChange={(id) => set({ kind: id })}
        />
        <TextArea
          label={D.rationale}
          hint={D.rationaleHint}
          value={form.rationale}
          maxLength={2000}
          rows={4}
          onChange={(v) => set({ rationale: v })}
        />
        <TextArea
          label={D.conditions}
          hint={D.conditionsHint}
          value={form.conditions}
          maxLength={2000}
          rows={3}
          onChange={(v) => set({ conditions: v })}
        />
        <TextField
          label={D.owner}
          value={form.owner}
          maxLength={200}
          onChange={(v) => set({ owner: v })}
        />
        <TextField
          label={D.dueOn}
          mono
          value={form.dueOn}
          placeholder={D.dueOnPlaceholder}
          maxLength={10}
          onChange={(v) => set({ dueOn: v })}
        />
        {isChange ? (
          <>
            <TextField
              label={D.costDelta}
              hint={D.costDeltaHint}
              mono
              value={form.costDelta}
              onChange={(v) => set({ costDelta: v })}
            />
            <TextField
              label={D.budgetCategory}
              hint={D.budgetCategoryHint}
              mono
              value={form.budgetCategory}
              maxLength={30}
              onChange={(v) => set({ budgetCategory: v })}
            />
            <TextField
              label={D.scheduleDeltaDays}
              mono
              value={form.scheduleDeltaDays}
              onChange={(v) => set({ scheduleDeltaDays: v })}
            />
          </>
        ) : null}
        {['suspend', 'stop', 'close'].includes(form.kind) ? (
          <p className="ath-form__hint">{D.proposalNote}</p>
        ) : null}
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/**
 * La modale de confirmation « Appliquer l'avenant » (admin, pmo, finance) : `POST …/decisions/:id/apply` —
 * applique le changement chiffré en avenant de budget, une seule fois (une décision déjà appliquée renvoie 409,
 * dit ici).
 */
function ApplyDialog({
  clé,
  decision,
  onClose,
  onApplied,
}: {
  clé: string;
  decision: PortfolioDecision | null;
  onClose: () => void;
  onApplied: () => void;
}) {
  const t = useT();
  const D = t.portfolio.decisions.applyDialog;
  const locale = useLocale();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const open = decision !== null;

  const submit = async () => {
    if (decision === null) return;
    setPending(true);
    setFailure(null);
    try {
      await api<PortfolioDecision>(
        'POST',
        `/v1/portfolios/${enc(clé)}/decisions/${enc(decision.id)}/apply`,
        {},
      );
      onClose();
      onApplied();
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
        decision !== null
          ? `${D.description} ${decision.project} · ${decision.rationale}` +
            (decision.costDelta !== null ? ` · ${euroOf(decision.costDelta, locale)}` : '')
          : D.description
      }
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? D.applying : D.confirm}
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
