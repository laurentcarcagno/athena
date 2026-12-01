import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Button,
  MenuButton,
  Modal,
  Select,
  StatusPill,
  Table,
  TextField,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { readableOf } from './use-settings';
import {
  EMPTY_ADD_STATUS,
  HUES,
  STATUS_CATEGORIES,
  addStatusBodyOf,
  diffStatusPatch,
  patchFormOf,
  patchStatusBodyOf,
  toneOfStatus,
  transitionsOfStatus,
  type AddStatusForm,
  type PatchStatusForm,
  type StatusView,
  type TransitionView,
} from './tracker-config-model';
import { useStatusWrites } from './use-tracker-settings';

/**
 * La section Statuts de `/p/:p/parametres/trackers/:tracker` (lot L64, phase J) : la liste des statuts du tracker
 * (clé, nom, catégorie, teinte, transitions entrantes/sortantes) et, pour l'administrateur du tracker, l'ajout
 * (`POST …/statuses`) et la modification (`PATCH …/statuses/:key` — la clé est immuable et il n'existe pas de
 * suppression, B-20).
 *
 * Règle de la phase J : chaque fenêtre affiche l'aperçu d'impact calculé côté client **avant** le bouton
 * « Valider » (l'API n'a pas d'opération d'aperçu pour les statuts, B-19).
 */
export function StatutsView({
  project,
  tracker,
  statuses,
  transitions,
  artifacts,
  reload,
  canWrite,
}: {
  project: string;
  tracker: string;
  statuses: readonly StatusView[];
  transitions: readonly TransitionView[];
  artifacts: number;
  reload: () => void;
  canWrite: boolean;
}) {
  const t = useT();
  const C = t.settings.tracker.statuts;
  const writes = useStatusWrites(project, tracker, reload);

  const [addOpen, setAddOpen] = useState(false);
  const [editFor, setEditFor] = useState<StatusView | null>(null);

  const columns = useMemo<TableColumn<StatusView>[]>(
    () => [
      {
        id: 'key',
        header: C.table.key,
        accessor: (row) => row.key,
        cell: (row) => <span className="ath-settings__mono">{row.key}</span>,
      },
      { id: 'name', header: C.table.name, accessor: (row) => row.name },
      {
        id: 'category',
        header: C.table.category,
        accessor: (row) => t.settings.tracker.statutCategories[row.category],
        cell: (row) => t.settings.tracker.statutCategories[row.category],
      },
      {
        id: 'color',
        header: C.table.color,
        accessor: (row) => colorLabelOf(row, C.colorDefault, t.settings.tracker.hues),
        cell: (row) => (
          <StatusPill
            appearance="dot"
            tone={toneOfStatus(row)}
            label={colorLabelOf(row, C.colorDefault, t.settings.tracker.hues)}
          />
        ),
      },
      {
        id: 'transitions',
        header: C.table.transitions,
        accessor: (row) => {
          const { incoming, outgoing } = transitionsOfStatus(transitions, row.key);
          return C.table.transitionsCell(incoming, outgoing);
        },
        width: 'sm',
      },
      ...(canWrite
        ? [
            {
              id: 'actions',
              header: C.table.actions,
              accessor: (row: StatusView) => row.key,
              width: 'xs' as const,
              sortable: false,
              cell: (row: StatusView) => (
                <span
                  onClick={(event) => event.stopPropagation()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
                  }}
                >
                  <MenuButton
                    iconOnly
                    icon="more"
                    variant="ghost"
                    size="sm"
                    label={C.actions.menu(row.key)}
                    menuLabel={C.actions.menu(row.key)}
                    items={[{ id: 'edit', label: C.actions.edit }]}
                    onAction={(action) => {
                      if (action === 'edit') setEditFor(row);
                    }}
                  />
                </span>
              ),
            },
          ]
        : []),
    ],
    [C, canWrite, transitions, t.settings.tracker.hues, t.settings.tracker.statutCategories],
  );

  const messages: TableMessages = C.table.messages;

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-statuts-title">
      <div className="ath-settings__head">
        <h2 className="ath-settings__section-title" id="ath-settings-statuts-title">
          {C.title}
        </h2>
        {canWrite ? (
          <Button variant="primary" onPress={() => setAddOpen(true)}>
            {C.add}
          </Button>
        ) : null}
      </div>
      <p className="ath-page__lead">{C.intro(tracker)}</p>
      {statuses.length === 0 ? (
        <p className="ath-settings__empty">{C.empty}</p>
      ) : (
        <Table
          label={C.table.tableLabel(tracker)}
          columns={columns}
          rows={statuses as StatusView[]}
          getRowId={(row) => row.key}
          getRowLabel={(row) => row.name}
          messages={messages}
        />
      )}
      {canWrite ? (
        <>
          <AddStatusDialog
            open={addOpen}
            onOpenChange={setAddOpen}
            tracker={tracker}
            statuses={statuses}
            artifacts={artifacts}
            writes={writes}
          />
          <EditStatusDialog
            status={editFor}
            onClose={() => setEditFor(null)}
            transitions={transitions}
            artifacts={artifacts}
            writes={writes}
          />
        </>
      ) : null}
    </section>
  );
}

/** Le libellé de la teinte affichée : celle choisie, sinon « teinte de la catégorie ». */
function colorLabelOf(
  status: Pick<StatusView, 'color'>,
  colorDefault: string,
  hues: Record<string, string>,
): string {
  return status.color !== null ? (hues[status.color] ?? status.color) : colorDefault;
}

/** Le bloc « Aperçu d'impact » affiché dans une fenêtre avant validation (règle de la phase J, D-58). */
export function ImpactPreview({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="ath-settings__impact">
      <p className="ath-settings__impact-title">{title}</p>
      <div className="ath-settings__impact-body">{children}</div>
    </div>
  );
}

/** Les options du sélecteur de teinte : « teinte de la catégorie » puis les 12 teintes nommées. */
function hueOptions(colorDefault: string, hues: Record<string, string>) {
  return [
    { id: '', label: colorDefault },
    ...HUES.map((hue) => ({ id: hue, label: hues[hue] ?? hue })),
  ];
}

const categoryOptions = (categories: Record<string, string>) =>
  STATUS_CATEGORIES.map((category) => ({ id: category, label: categories[category] ?? category }));

/** `POST …/statuses` : ajout d'un statut, avec aperçu d'impact calculé côté client avant validation. */
function AddStatusDialog({
  open,
  onOpenChange,
  tracker,
  statuses,
  artifacts,
  writes,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  tracker: string;
  statuses: readonly StatusView[];
  artifacts: number;
  writes: ReturnType<typeof useStatusWrites>;
}) {
  const t = useT();
  const C = t.settings.tracker.statuts;
  const D = C.dialogs.add;
  const [form, setForm] = useState<AddStatusForm>(EMPTY_ADD_STATUS);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const body = addStatusBodyOf(
    form,
    statuses.map((s) => s.key),
  );
  const colorLabel =
    form.color !== null ? (t.settings.tracker.hues[form.color] ?? form.color) : C.colorDefault;
  const categoryLabel = t.settings.tracker.statutCategories[form.category] ?? form.category;

  const submit = async () => {
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.add(body);
      onOpenChange(false);
      setForm(EMPTY_ADD_STATUS);
      notify({ message: C.notifications.added(form.key.trim()) });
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
          maxLength={100}
          onChange={(name) => setForm((f) => ({ ...f, name }))}
        />
        <Select
          label={D.category}
          options={categoryOptions(t.settings.tracker.statutCategories)}
          value={form.category}
          onChange={(category) =>
            setForm((f) => ({ ...f, category: category as AddStatusForm['category'] }))
          }
        />
        <Select
          label={D.color}
          options={hueOptions(C.colorDefault, t.settings.tracker.hues)}
          value={form.color ?? ''}
          onChange={(color) =>
            setForm((f) => ({
              ...f,
              color: color === '' ? null : (color as AddStatusForm['color']),
            }))
          }
        />
        <ImpactPreview title={C.impact.title}>
          {body !== null ? (
            <>
              <p>
                {C.impact.add(
                  form.key.trim(),
                  form.name.trim(),
                  categoryLabel,
                  colorLabel,
                  tracker,
                  artifacts,
                )}
              </p>
              <p className="ath-settings__impact-note">{C.impact.artifacts(artifacts)}</p>
              <p className="ath-settings__impact-note">{C.impact.clientNote}</p>
            </>
          ) : (
            <p className="ath-settings__impact-note">{D.invalid}</p>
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

/** `PATCH …/statuses/{status}` : modification du nom, de la catégorie ou de la teinte (clé immuable). */
function EditStatusDialog({
  status,
  onClose,
  transitions,
  artifacts,
  writes,
}: {
  status: StatusView | null;
  onClose: () => void;
  transitions: readonly TransitionView[];
  artifacts: number;
  writes: ReturnType<typeof useStatusWrites>;
}) {
  const t = useT();
  const C = t.settings.tracker.statuts;
  const D = C.dialogs.edit;
  const [form, setForm] = useState<PatchStatusForm>({
    name: '',
    category: 'todo',
    color: null,
  });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const open = status !== null;

  // Le formulaire est prérempli du statut à l'ouverture.
  useEffect(() => {
    if (status !== null) setForm(patchFormOf(status));
  }, [status]);

  const body = status === null ? null : patchStatusBodyOf(status, form);
  const diff = status === null ? null : diffStatusPatch(status, form);
  const hasChange =
    diff !== null && (diff.name !== null || diff.category !== null || diff.color !== null);
  const usage = status === null ? null : transitionsOfStatus(transitions, status.key);
  const colorLabel =
    form.color !== null ? (t.settings.tracker.hues[form.color] ?? form.color) : C.colorDefault;

  const submit = async () => {
    if (status === null || body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.patch(status.key, body);
      onClose();
      notify({ message: C.notifications.updated(status.key) });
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
      title={status !== null ? D.title(status.key) : D.title('')}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={status === null || body === null || !hasChange}
            onPress={() => void submit()}
          >
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        {status !== null ? (
          <>
            <p className="ath-settings__muted">{D.immutable}</p>
            <TextField
              label={D.name}
              value={form.name}
              maxLength={100}
              onChange={(name) => setForm((f) => ({ ...f, name }))}
            />
            <Select
              label={D.category}
              options={categoryOptions(t.settings.tracker.statutCategories)}
              value={form.category}
              onChange={(category) =>
                setForm((f) => ({ ...f, category: category as PatchStatusForm['category'] }))
              }
            />
            <Select
              label={D.color}
              options={hueOptions(C.colorDefault, t.settings.tracker.hues)}
              value={form.color ?? ''}
              onChange={(color) =>
                setForm((f) => ({
                  ...f,
                  color: color === '' ? null : (color as PatchStatusForm['color']),
                }))
              }
            />
            <ImpactPreview title={C.impact.title}>
              {diff !== null && hasChange ? (
                <>
                  {diff.name !== null ? (
                    <p>{C.impact.changeName(diff.name.from, diff.name.to)}</p>
                  ) : null}
                  {diff.category !== null ? (
                    <p>
                      {C.impact.changeCategory(
                        t.settings.tracker.statutCategories[diff.category.from] ??
                          diff.category.from,
                        t.settings.tracker.statutCategories[diff.category.to] ?? diff.category.to,
                      )}
                    </p>
                  ) : null}
                  {diff.color !== null ? (
                    <p>
                      {diff.color.to !== null
                        ? C.impact.changeColorOn(
                            t.settings.tracker.hues[diff.color.to] ?? diff.color.to,
                          )
                        : C.impact.changeColorOff}
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="ath-settings__impact-note">{C.impact.none}</p>
              )}
              {usage !== null ? (
                <p className="ath-settings__impact-note">
                  {C.impact.usage(usage.incoming, usage.outgoing)}
                </p>
              ) : null}
              <p className="ath-settings__impact-note">{C.impact.artifacts(artifacts)}</p>
              <p className="ath-settings__impact-note">{C.impact.keysImmutable}</p>
              <p className="ath-settings__impact-note">{C.impact.noRemove}</p>
              <p className="ath-settings__impact-note">{C.impact.clientNote}</p>
            </ImpactPreview>
          </>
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
