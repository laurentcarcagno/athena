import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Button,
  ErrorState,
  KeyChip,
  Modal,
  Select,
  Skeleton,
  Table,
  TextField,
  type SelectOption,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { api, ApiError } from '@athena/web-core';
import { useT } from '../i18n';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { notify } from '../shell/toasts';
import {
  objectiveCreateBodyOf,
  objectiveLinkBodyOf,
  type ObjectiveLinkView,
} from './portfolio-model';
import {
  PILOTAGE_ROLES,
  useHealthTable,
  useObjectiveFlow,
  WRITE_ROLES,
  useDemandModule,
} from './use-portfolio';

const enc = encodeURIComponent;

const readableOf = (error: unknown): string =>
  error instanceof ApiError
    ? error.readable
    : error instanceof Error
      ? error.message
      : String(error);

/**
 * La section Objectifs du portefeuille (`/portefeuilles/:clé/objectifs`, L57, module `ppm.demand`) : le flux
 * lu par `GET /v1/portfolios/:clé/objectives` — les objectifs de l'organisation (clé en `KeyChip` + nom), le
 * tableau des rattachements (objectif, projet en lien vers `/p/:projet`, poids) et les projets du portefeuille
 * sans objectif. « Créer un objectif » (`POST /v1/objectives`) et « Rattacher un projet »
 * (`POST …/objectives/:key/projects`, sélecteurs alimentés par le flux et le tableau de santé) : admin, pmo.
 * Lecture réservée aux rôles de pilotage ; module inactif : la note du module.
 */
export function ObjectifsView({ clé, name }: { clé: string; name?: string }) {
  const t = useT();
  const O = t.portfolio.objectifs;
  const shell = useShell();
  const navigate = useNavigate();
  const canRead = hasAny(shell.roles, PILOTAGE_ROLES);
  const canWrite = hasAny(shell.roles, WRITE_ROLES);
  const demandOn = useDemandModule();
  const flow = useObjectiveFlow(clé, canRead, demandOn);
  // La liste des projets du portefeuille vient du tableau de santé (comme le filtre des Décisions, L56).
  const health = useHealthTable(canRead ? clé : '');
  const projects = health.state.status === 'ready' ? health.state.value.rows : [];
  const data = flow.state.status === 'ready' ? flow.state.value : null;
  const [createOpen, setCreateOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  // Objectifs créés depuis l'ouverture de la section : le flux de l'API ne les renvoie que
  // une fois rattachés à un projet du portefeuille, sinon « Rattacher un projet » resterait désactivé.
  const [created, setCreated] = useState<{ key: string; name: string }[]>([]);

  const columns = useMemo<TableColumn<ObjectiveLinkView>[]>(
    () => [
      {
        id: 'objective',
        header: O.links.columns.objective,
        accessor: (l) => l.objective,
        width: 'sm',
        cell: (l) => (
          <KeyChip variant="boxed" size="sm">
            {l.objective}
          </KeyChip>
        ),
      },
      {
        id: 'project',
        header: O.links.columns.project,
        accessor: (l) => l.project,
        width: 'sm',
        cell: (l) => (
          <Link className="ath-portfolio__risk-key" to={`/p/${enc(l.project)}`}>
            <KeyChip variant="boxed" size="sm">
              {l.project}
            </KeyChip>
          </Link>
        ),
      },
      {
        id: 'weight',
        header: O.links.columns.weight,
        accessor: (l) => l.weight,
        kind: 'number',
        width: 'xs',
        cell: (l) => l.weight,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- libellés seuls
    [O],
  );

  const projectOptions: SelectOption[] = useMemo(
    () => projects.map((r) => ({ id: r.key, label: `${r.key} — ${r.name}` })),
    [projects],
  );
  const objectiveOptions: SelectOption[] = useMemo(() => {
    const all = [...created, ...(data?.objectives ?? [])];
    const seen = new Set<string>();
    return all
      .filter((o) => (seen.has(o.key) ? false : (seen.add(o.key), true)))
      .map((o) => ({ id: o.key, label: `${o.key} — ${o.name}` }));
  }, [data, created]);

  return (
    <div className="ath-portfolio__objectifs">
      <div className="ath-portfolio__head">
        {data !== null ? (
          <p className="ath-portfolio__subtitle">
            {O.subtitle(data.objectives.length, data.projects.length, data.unlinked.length)}
          </p>
        ) : null}
        {canWrite && data !== null ? (
          <div className="ath-portfolio__filters" role="group" aria-label={O.objectivesTitle}>
            <Button size="sm" variant="primary" onPress={() => setCreateOpen(true)}>
              {O.create}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onPress={() => setLinkOpen(true)}
              isDisabled={objectiveOptions.length === 0}
            >
              {O.link}
            </Button>
          </div>
        ) : null}
      </div>
      {flow.state.status === 'loading' ? (
        <Skeleton label={O.loading} lines={5} />
      ) : flow.state.status === 'error' ? (
        <ErrorState
          title={O.loadError.title}
          retry={{ label: O.loadError.retry, onPress: flow.reload }}
          headingLevel={3}
        />
      ) : flow.state.status === 'off' ? (
        <p className="ath-portfolio__panel-note">
          {t.portfolio.demandOff.title} {t.portfolio.demandOff.hint}
        </p>
      ) : !canRead || data === null ? (
        <p className="ath-portfolio__panel-note">{O.reserved}</p>
      ) : (
        <>
          {data.objectives.length > 0 ? (
            <section className="ath-portfolio__section" aria-labelledby="ath-portfolio-obj-list">
              <h3 className="ath-portfolio__panel-title" id="ath-portfolio-obj-list">
                {O.objectivesTitle}
              </h3>
              <ul className="ath-portfolio__alerts">
                {data.objectives.map((o) => (
                  <li key={o.key} className="ath-portfolio__cell-inline">
                    <KeyChip variant="boxed" size="sm">
                      {o.key}
                    </KeyChip>
                    <span>{o.name}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <div className="ath-portfolio__table-frame">
            <Table
              label={O.links.label(name || clé)}
              columns={columns}
              rows={data.links}
              getRowId={(l) => `${l.objective}>${l.project}`}
              getRowLabel={(l) => O.links.rowLabel(l.objective, l.project)}
              messages={O.links.messages as TableMessages}
              variant="rich"
              onRowOpen={(l) => navigate(`/p/${enc(l.project)}`)}
              empty={<p>{O.links.empty}</p>}
            />
          </div>
          {data.unlinked.length > 0 ? (
            <p className="ath-portfolio__panel-note">
              {O.unlinkedNote(data.unlinked.map((p) => p).join(', '))}
            </p>
          ) : null}
        </>
      )}
      {canWrite ? (
        <>
          <CreateDialog
            open={createOpen}
            onClose={() => setCreateOpen(false)}
            onCreated={(o) => {
              setCreated((c) => [...c.filter((x) => x.key !== o.key), o]);
              notify({ message: O.created });
              flow.reload();
            }}
          />
          <LinkDialog
            open={linkOpen}
            objectives={objectiveOptions}
            projects={projectOptions}
            onClose={() => setLinkOpen(false)}
            onLinked={() => {
              notify({ message: O.linked });
              flow.reload();
            }}
          />
        </>
      ) : null}
    </div>
  );
}

/** La modale « Créer un objectif » (admin, pmo) : `POST /v1/objectives` — validation client = `ObjectiveInput`. */
function CreateDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (o: { key: string; name: string }) => void;
}) {
  const t = useT();
  const D = t.portfolio.objectifs.createDialog;
  const [form, setForm] = useState({ key: '', name: '' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    const body = objectiveCreateBodyOf(form);
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api<unknown>('POST', '/v1/objectives', body);
      onClose();
      setForm({ key: '', name: '' });
      onCreated(body);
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
          label={D.key}
          hint={D.keyHint}
          mono
          value={form.key}
          maxLength={30}
          onChange={(v) => setForm((f) => ({ ...f, key: v }))}
        />
        <TextField
          label={D.name}
          value={form.name}
          maxLength={200}
          onChange={(v) => setForm((f) => ({ ...f, name: v }))}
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

/** La modale « Rattacher un projet » (admin, pmo) : `POST /v1/objectives/:key/projects` — validation client = `ObjectiveLinkInput`. */
function LinkDialog({
  open,
  objectives,
  projects,
  onClose,
  onLinked,
}: {
  open: boolean;
  objectives: SelectOption[];
  projects: SelectOption[];
  onClose: () => void;
  onLinked: () => void;
}) {
  const t = useT();
  const D = t.portfolio.objectifs.linkDialog;
  const [form, setForm] = useState({ objective: '', project: '', weight: '1' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    const body = objectiveLinkBodyOf({ project: form.project, weight: form.weight });
    if (form.objective === '' || body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api<unknown>('POST', `/v1/objectives/${enc(form.objective)}/projects`, body);
      onClose();
      setForm({ objective: '', project: '', weight: '1' });
      onLinked();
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
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? D.linking : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <Select
          label={D.objective}
          options={objectives}
          value={form.objective}
          onChange={(id) => setForm((f) => ({ ...f, objective: id }))}
          placeholder={D.objectiveEmpty}
        />
        <Select
          label={D.project}
          options={projects}
          value={form.project}
          onChange={(id) => setForm((f) => ({ ...f, project: id }))}
        />
        <TextField
          label={D.weight}
          hint={D.weightHint}
          mono
          value={form.weight}
          onChange={(v) => setForm((f) => ({ ...f, weight: v }))}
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
