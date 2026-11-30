import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Button,
  ErrorState,
  KeyChip,
  Modal,
  Skeleton,
  StatePill,
  Table,
  TextArea,
  TextField,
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
  convertBodyOf,
  parseRequestDecision,
  refuseBodyOf,
  type RankedRequestView,
} from './portfolio-model';
import { WRITE_ROLES, useDemandes, useDemandModule } from './use-portfolio';

const enc = encodeURIComponent;

const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/** La teinte d'une demande : convertie, refusée, ou ouverte. */
const stateToneOf = (r: RankedRequestView): SemanticState => {
  if (r.converted === 'converted') return 'validated';
  if (r.converted === 'refused') return 'blocking';
  return 'in-progress';
};

/**
 * La section Demandes du portefeuille (`/portefeuilles/:clé/demandes`, L58, module `ppm.demand`) : la liste
 * des demandes lue par `GET /v1/portfolios/:clé/ranking` (dernière version du modèle — la version se règle
 * dans la section Scoring), avec pour chacune son projet, son score et son état (ouverte, convertie,
 * refusée, « décidée en N j »). **« Convertir en projet »** (modale `POST /v1/requests/:ticket/convert` : clé
 * et nom du projet, gabarit facultatif — la demande reste liée au projet créé) et **« Refuser »** (modale
 * `POST /v1/requests/:ticket/refuse`, motif obligatoire) sur les demandes ouvertes : admin, pmo, comme
 * l'API. Réservé à admin et pmo (`urls.md`) ; module inactif : la note du module.
 */
export function DemandesView({ clé, name }: { clé: string; name?: string }) {
  const t = useT();
  const D = t.portfolio.demandes;
  const shell = useShell();
  const navigate = useNavigate();
  const canRead = hasAny(shell.roles, WRITE_ROLES); // admin, pmo (urls.md)
  const demandOn = useDemandModule();
  const demandes = useDemandes(clé, canRead, demandOn);
  const data = demandes.state.status === 'ready' ? demandes.state.value : null;
  const requests = data?.requests ?? [];
  const open = requests.filter((r) => r.converted === null).length;
  const converted = requests.filter((r) => r.converted === 'converted').length;
  const refused = requests.filter((r) => r.converted === 'refused').length;
  const [convertFor, setConvertFor] = useState<RankedRequestView | null>(null);
  const [refuseFor, setRefuseFor] = useState<RankedRequestView | null>(null);

  const columns = useMemo<TableColumn<RankedRequestView>[]>(
    () => [
      {
        id: 'request',
        header: D.table.columns.request,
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
        id: 'project',
        header: D.table.columns.project,
        accessor: (r) => r.project,
        width: 'sm',
        cell: (r) => (
          <Link className="ath-portfolio__risk-key" to={`/p/${enc(r.project)}`}>
            <KeyChip variant="boxed" size="sm">
              {r.project}
            </KeyChip>
          </Link>
        ),
      },
      {
        id: 'score',
        header: D.table.columns.score,
        accessor: (r) => r.score ?? -1,
        kind: 'number',
        width: 'sm',
        fullText: (r) =>
          r.score === null
            ? D.table.notScored
            : `${r.score} — ${r.contributions.map((c) => `${c.criterion}: ${c.points}`).join(', ')}`,
        cell: (r) =>
          r.score === null ? (
            <span className="ath-portfolio__note">{D.table.notScored}</span>
          ) : (
            <b className="ath-portfolio__criteria">{r.score}</b>
          ),
      },
      {
        id: 'state',
        header: D.table.columns.state,
        accessor: (r) => (r.converted === 'converted' ? 2 : r.converted === 'refused' ? 1 : 0),
        width: 'md',
        fullText: (r) =>
          r.converted !== null
            ? D.table.outcomes[r.converted] +
              (r.decisionDays !== null ? ` · ${D.table.decisionDays(r.decisionDays)}` : '')
            : D.table.open,
        cell: (r) => (
          <StatePill
            state={stateToneOf(r)}
            label={
              r.converted !== null
                ? D.table.outcomes[r.converted] +
                  (r.decisionDays !== null ? ` · ${D.table.decisionDays(r.decisionDays)}` : '')
                : D.table.open
            }
          />
        ),
      },
      {
        id: 'actions',
        header: D.table.columns.actions,
        accessor: (r) => (r.converted === null ? r.key : ''),
        width: 'md',
        cell: (r) =>
          r.converted === null ? (
            <span
              className="ath-portfolio__cell-inline"
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
              }}
            >
              <Button size="sm" variant="secondary" onPress={() => setConvertFor(r)}>
                {D.convert}
              </Button>
              <Button size="sm" variant="ghost" onPress={() => setRefuseFor(r)}>
                {D.refuse}
              </Button>
            </span>
          ) : (
            D.table.none
          ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés et données seules
    [D],
  );

  return (
    <div className="ath-portfolio__demandes">
      <div className="ath-portfolio__head">
        {data !== null ? (
          <p className="ath-portfolio__subtitle">
            {D.subtitle(requests.length, open, converted, refused)}
          </p>
        ) : null}
      </div>
      {demandes.state.status === 'loading' ? (
        <Skeleton label={D.loading} lines={6} />
      ) : demandes.state.status === 'error' ? (
        <ErrorState
          title={D.loadError.title}
          retry={{ label: D.loadError.retry, onPress: demandes.reload }}
          headingLevel={3}
        />
      ) : demandes.state.status === 'off' ? (
        <p className="ath-portfolio__panel-note">
          {t.portfolio.demandOff.title} {t.portfolio.demandOff.hint}
        </p>
      ) : !canRead || data === null ? (
        <p className="ath-portfolio__panel-note">{D.reserved}</p>
      ) : (
        <section className="ath-portfolio__section" aria-labelledby="ath-portfolio-demandes">
          <div className="ath-portfolio__table-frame">
            <Table
              label={D.table.label(name || clé)}
              columns={columns}
              rows={requests}
              getRowId={(r) => r.key}
              getRowLabel={(r) => D.table.rowLabel(r.key)}
              messages={D.table.messages as TableMessages}
              variant="rich"
              onRowOpen={(r) => navigate(`/p/${enc(r.project)}/a/${enc(r.key)}`)}
              empty={<p>{D.table.empty}</p>}
            />
          </div>
        </section>
      )}
      {canRead ? (
        <>
          <ConvertDialog
            demande={convertFor}
            onClose={() => setConvertFor(null)}
            onConverted={(project) => {
              notify({ message: D.converted(project) });
              demandes.reload();
            }}
          />
          <RefuseDialog
            demande={refuseFor}
            onClose={() => setRefuseFor(null)}
            onRefused={() => {
              notify({ message: D.refused });
              demandes.reload();
            }}
          />
        </>
      ) : null}
    </div>
  );
}

/** La modale « Convertir en projet » (admin, pmo) : `POST /v1/requests/:ticket/convert`. */
function ConvertDialog({
  demande,
  onClose,
  onConverted,
}: {
  demande: RankedRequestView | null;
  onClose: () => void;
  onConverted: (project: string) => void;
}) {
  const t = useT();
  const D = t.portfolio.demandes.convertDialog;
  const [form, setForm] = useState({ project: '', name: '', template: '' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const open = demande !== null;

  const submit = async () => {
    if (demande === null) return;
    const body = convertBodyOf(form);
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const decision = parseRequestDecision(
        await api<unknown>('POST', `/v1/requests/${enc(demande.key)}/convert`, body),
      );
      onClose();
      setForm({ project: '', name: '', template: '' });
      onConverted(decision?.project ?? body.project);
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
      {...(demande !== null ? { description: D.description(demande.key) } : {})}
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
          label={D.project}
          hint={D.projectHint}
          mono
          value={form.project}
          maxLength={10}
          onChange={(v) => setForm((f) => ({ ...f, project: v }))}
        />
        <TextField
          label={D.name}
          value={form.name}
          maxLength={100}
          onChange={(v) => setForm((f) => ({ ...f, name: v }))}
        />
        <TextField
          label={D.template}
          hint={D.templateHint}
          mono
          value={form.template}
          maxLength={40}
          onChange={(v) => setForm((f) => ({ ...f, template: v }))}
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

/** La modale « Refuser » (admin, pmo) : `POST /v1/requests/:ticket/refuse`, motif obligatoire. */
function RefuseDialog({
  demande,
  onClose,
  onRefused,
}: {
  demande: RankedRequestView | null;
  onClose: () => void;
  onRefused: () => void;
}) {
  const t = useT();
  const D = t.portfolio.demandes.refuseDialog;
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const open = demande !== null;

  const submit = async () => {
    if (demande === null) return;
    const body = refuseBodyOf({ reason });
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api<unknown>('POST', `/v1/requests/${enc(demande.key)}/refuse`, body);
      onClose();
      setReason('');
      onRefused();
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
      {...(demande !== null ? { description: D.description(demande.key) } : {})}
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
        <TextArea
          label={D.reason}
          hint={D.reasonHint}
          value={reason}
          rows={4}
          maxLength={2000}
          onChange={setReason}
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
