import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  ErrorState,
  Modal,
  Skeleton,
  StatePill,
  Table,
  TextArea,
  TextField,
  type TableColumn,
} from '@athena/ui-v2';
import { api, ApiError } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { formatDay } from '../ticket/format';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { notify } from '../shell/toasts';
import { reviewCreateBodyOf, type ReviewView } from './portfolio-model';
import { PILOTAGE_ROLES, WRITE_ROLES, useReviews } from './use-portfolio';

const enc = encodeURIComponent;

/** Erreur lisible d'une écriture : le message serveur s'il est nommé, sinon l'exception. */
const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/** La date du jour au format `AAAA-MM-JJ` (la date de tenue proposée par défaut). */
const todayOf = (): string => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/**
 * La section Revues du portefeuille (`/portefeuilles/:clé/revues`, L55, maquette « Portefeuille » — le bouton
 * « Préparer la revue ») : la liste des revues (`GET …/reviews`, de la plus récente à la plus ancienne) et la
 * préparation d'une revue (`POST …/reviews`, admin et pmo) qui ouvre son dossier `/portefeuilles/:clé/revues/:id`.
 * Lectures réservées aux rôles de pilotage.
 */
export function RevuesView({ clé, name }: { clé: string; name?: string }) {
  const t = useT();
  const V = t.portfolio.revues;
  const locale = useLocale();
  const shell = useShell();
  const navigate = useNavigate();
  const canRead = hasAny(shell.roles, PILOTAGE_ROLES);
  const canWrite = hasAny(shell.roles, WRITE_ROLES);
  const reviews = useReviews(clé, canRead);
  const data = reviews.state.status === 'ready' ? reviews.state.value : null;
  const [dialogOpen, setDialogOpen] = useState(false);

  const columns = useMemo<TableColumn<ReviewView>[]>(
    () => [
      {
        id: 'heldOn',
        header: V.table.columns.heldOn,
        accessor: (r) => r.heldOn,
        width: 'md',
        cell: (r) => (r.heldOn ? formatDay(r.heldOn, locale) : V.table.none),
      },
      {
        id: 'state',
        header: V.table.columns.state,
        accessor: (r) => V.table.states[r.state],
        width: 'sm',
        cell: (r) => (
          <StatePill
            state={r.state === 'held' ? 'validated' : 'in-progress'}
            label={V.table.states[r.state]}
          />
        ),
      },
      {
        id: 'summary',
        header: V.table.columns.summary,
        accessor: (r) => r.summary,
        width: 'grow',
        cell: (r) => <span className="ath-portfolio__cell-text">{r.summary || V.table.none}</span>,
      },
      {
        id: 'createdBy',
        header: V.table.columns.createdBy,
        accessor: (r) => r.createdBy,
        width: 'md',
        cell: (r) => r.createdBy,
      },
      {
        id: 'dossier',
        header: V.table.columns.dossier,
        accessor: (r) => V.table.openDossier,
        width: 'md',
        cell: (r) => V.table.openDossier,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés et langue seuls
    [V, locale],
  );

  return (
    <div className="ath-portfolio__revues">
      <div className="ath-portfolio__head">
        {data !== null ? (
          <p className="ath-portfolio__subtitle">{V.subtitle(data.length)}</p>
        ) : null}
        <div className="ath-portfolio__filters">
          {canWrite ? (
            <Button size="sm" variant="primary" onPress={() => setDialogOpen(true)}>
              {V.prepare}
            </Button>
          ) : null}
        </div>
      </div>
      {reviews.state.status === 'loading' ? (
        <Skeleton label={V.loading} lines={5} />
      ) : reviews.state.status === 'error' ? (
        <ErrorState
          title={V.loadError.title}
          retry={{ label: V.loadError.retry, onPress: reviews.reload }}
          headingLevel={3}
        />
      ) : !canRead || data === null ? (
        <p className="ath-portfolio__panel-note">{V.reserved}</p>
      ) : (
        <div className="ath-portfolio__table-frame">
          <Table
            label={V.table.label(name || clé)}
            columns={columns}
            rows={data}
            getRowId={(r) => r.id}
            getRowLabel={(r) => V.table.rowLabel(r.id)}
            messages={V.table.messages}
            variant="rich"
            onRowOpen={(r) => navigate(`/portefeuilles/${enc(clé)}/revues/${enc(r.id)}`)}
            empty={<p>{V.empty}</p>}
          />
        </div>
      )}
      <ReviewDialog
        clé={clé}
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onCreated={(review) => {
          notify({ message: t.portfolio.actions.reviewPrepared });
          navigate(`/portefeuilles/${enc(clé)}/revues/${enc(review.id)}`);
        }}
      />
    </div>
  );
}

/**
 * La modale « Préparer la revue » (admin, pmo) : `POST /v1/portfolios/:clé/reviews` avec la date de tenue et un
 * compte rendu facultatif — la création fige aussi un instantané « revue » côté serveur ; `onCreated` ouvre le dossier.
 * Utilisée par la section Revues et par le bouton « Préparer la revue » de la section Santé (maquette).
 */
export function ReviewDialog({
  clé,
  open,
  onClose,
  onCreated,
}: {
  clé: string;
  open: boolean;
  onClose: () => void;
  onCreated: (review: ReviewView) => void;
}) {
  const t = useT();
  const D = t.portfolio.revues.dialog;
  const [heldOn, setHeldOn] = useState('');
  const [summary, setSummary] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  // La date proposée à l'ouverture : aujourd'hui.
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (open && !opened) {
      setHeldOn(todayOf());
      setOpened(true);
    }
    if (!open) setOpened(false);
  }, [open, opened]);

  const submit = async () => {
    const body = reviewCreateBodyOf(heldOn, summary);
    if (body === null) {
      setFailure(D.heldOnInvalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const review = await api<ReviewView>('POST', `/v1/portfolios/${enc(clé)}/reviews`, body);
      setHeldOn('');
      setSummary('');
      onClose();
      onCreated(review);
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
          label={D.heldOn}
          mono
          value={heldOn}
          placeholder={D.heldOnPlaceholder}
          maxLength={10}
          autoFocus
          onChange={(next) => {
            setHeldOn(next);
            if (failure !== null) setFailure(null);
          }}
        />
        <TextArea
          label={D.summary}
          hint={D.summaryHint}
          value={summary}
          maxLength={4000}
          rows={5}
          onChange={setSummary}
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
