import { useMemo, useState } from 'react';
import {
  Button,
  ButtonLink,
  Checkbox,
  ErrorState,
  Modal,
  Skeleton,
  Table,
  TextArea,
  TextField,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { readableOf } from './use-settings';
import { useTrackers } from './use-tracker-settings';
import { useBoardWrites, useBoards } from './use-l65-settings';
import {
  boardBodyOf,
  boardImpactOf,
  parseColumns,
  type BoardDraft,
  type BoardRow,
} from './l65-model';
import { ImpactPreview } from './StatutsView';

const enc = encodeURIComponent;

/**
 * La section Boards de `/p/:p/parametres/boards` (lot L65, phase J) : les boards configurés du projet
 * (`GET …/boards`, clé en mono, trackers) avec « Ouvrir » vers `/p/:p/board/:key`, et la création d'un board
 * (`POST …/boards` : clé, nom, trackers, colonnes « nom=statuts|limite »). L'API ne prévoit ni modification ni
 * suppression de board. Règle de la phase J : la fenêtre de création affiche l'aperçu d'impact calculé côté
 * client **avant** le bouton « Valider » (B-19, B-21).
 */
export function BoardsView({ project, canWrite }: { project: string; canWrite: boolean }) {
  const t = useT();
  const B = t.settings.boards;
  const boards = useBoards(project);
  const trackers = useTrackers(project);
  const writes = useBoardWrites(project, boards.reload);
  const [addOpen, setAddOpen] = useState(false);

  const columns = useMemo<TableColumn<BoardRow>[]>(
    () => [
      {
        id: 'key',
        header: B.table.key,
        accessor: (row) => row.key,
        cell: (row) => <span className="ath-settings__mono">{row.key}</span>,
      },
      { id: 'name', header: B.table.name, accessor: (row) => row.name },
      {
        id: 'trackers',
        header: B.table.trackers,
        accessor: (row) => row.trackerKeys.join(', '),
        cell: (row) => (
          <span className="ath-settings__mono">{row.trackerKeys.join(', ') || '—'}</span>
        ),
      },
      {
        id: 'actions',
        header: B.table.actions,
        accessor: (row) => row.key,
        width: 'sm',
        sortable: false,
        cell: (row) => (
          <ButtonLink
            href={`/p/${enc(project)}/board/${enc(row.key)}`}
            variant="secondary"
            size="sm"
          >
            {B.open}
          </ButtonLink>
        ),
      },
    ],
    [B, project],
  );

  const messages: TableMessages = B.table.messages;
  const list = boards.state.status === 'ready' ? boards.state.value : null;
  const trackerRows = trackers.state.status === 'ready' ? trackers.state.value : [];

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-boards-title">
      <div className="ath-settings__head">
        <h2 className="ath-settings__section-title" id="ath-settings-boards-title">
          {B.title}
        </h2>
        {canWrite ? (
          <Button variant="primary" onPress={() => setAddOpen(true)}>
            {B.add}
          </Button>
        ) : null}
      </div>
      <p className="ath-page__lead">{B.intro(project)}</p>
      {boards.state.status === 'loading' ? (
        <Skeleton label={B.loading} lines={4} />
      ) : boards.state.status === 'error' ? (
        <ErrorState
          title={B.loadError.title}
          message={boards.state.message}
          retry={{ label: B.loadError.retry, onPress: boards.reload }}
          headingLevel={3}
        />
      ) : list === null || list.length === 0 ? (
        <p className="ath-settings__empty">{B.empty}</p>
      ) : (
        <Table
          label={B.table.tableLabel(project)}
          columns={columns}
          rows={list}
          getRowId={(row) => row.key}
          getRowLabel={(row) => row.name}
          messages={messages}
        />
      )}
      <p className="ath-settings__muted">{B.noDelete}</p>
      {canWrite ? (
        <CreateBoardDialog
          open={addOpen}
          onOpenChange={setAddOpen}
          project={project}
          trackers={trackerRows}
          writes={writes}
        />
      ) : null}
    </section>
  );
}

/** `POST …/boards` : création d'un board, aperçu d'impact avant validation. */
function CreateBoardDialog({
  open,
  onOpenChange,
  trackers,
  writes,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  project: string;
  trackers: readonly { key: string; name: string }[];
  writes: ReturnType<typeof useBoardWrites>;
}) {
  const t = useT();
  const B = t.settings.boards;
  const D = B.dialogs.add;
  const [form, setForm] = useState<BoardDraft & { columnsRaw: string }>({
    key: '',
    name: '',
    trackerKeys: [],
    columns: [],
    columnsRaw: '',
  });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const draft: BoardDraft = useMemo(
    () => ({ ...form, columns: parseColumns(form.columnsRaw) }),
    [form],
  );
  const body = boardBodyOf(draft);
  const impact = boardImpactOf(draft);

  const submit = async () => {
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.create(draft);
      onOpenChange(false);
      setForm({ key: '', name: '', trackerKeys: [], columns: [], columnsRaw: '' });
      notify({ message: B.notifications.created(body.name) });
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
          onOpenChange(false);
          setFailure(null);
        }
      }}
      size="md"
      title={D.title}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={body === null}
            onPress={() => void submit()}
          >
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <div className="ath-settings__row2">
          <TextField
            label={D.key}
            mono
            value={form.key}
            hint={D.keyHint}
            onChange={(key) => setForm((f) => ({ ...f, key }))}
          />
          <TextField
            label={D.name}
            value={form.name}
            maxLength={200}
            onChange={(name) => setForm((f) => ({ ...f, name }))}
          />
        </div>
        <fieldset className="ath-settings__choices">
          <legend>{D.trackers}</legend>
          {trackers.length === 0 ? (
            <p className="ath-settings__muted">{D.trackersHint}</p>
          ) : (
            trackers.map((tracker) => (
              <Checkbox
                key={tracker.key}
                isSelected={form.trackerKeys.includes(tracker.key)}
                onChange={(selected) =>
                  setForm((f) => ({
                    ...f,
                    trackerKeys: selected
                      ? [...f.trackerKeys, tracker.key]
                      : f.trackerKeys.filter((k) => k !== tracker.key),
                  }))
                }
              >
                {tracker.name} ({tracker.key})
              </Checkbox>
            ))
          )}
        </fieldset>
        <TextArea
          label={D.columns}
          hint={D.columnsHint}
          mono
          rows={4}
          value={form.columnsRaw}
          onChange={(columnsRaw) => setForm((f) => ({ ...f, columnsRaw }))}
        />
        <ImpactPreview title={B.impact.title}>
          {impact !== null ? (
            <>
              <p>
                {B.impact.create(impact.name, impact.key, impact.trackerCount, impact.columnCount)}
              </p>
              <ul className="ath-settings__impact-list">
                {impact.columns.map((column) => (
                  <li key={column.name}>
                    {B.impact.column(
                      column.name,
                      column.statuses.join(', ') || '—',
                      column.wipLimit !== undefined ? String(column.wipLimit) : '',
                    )}
                  </li>
                ))}
              </ul>
              <p className="ath-settings__impact-note">{B.impact.note}</p>
              <p className="ath-settings__impact-note">{B.impact.clientNote}</p>
            </>
          ) : (
            <p className="ath-settings__impact-note">{B.impact.pending}</p>
          )}
        </ImpactPreview>
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
