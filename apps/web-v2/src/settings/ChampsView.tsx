import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Button,
  Checkbox,
  MenuButton,
  Modal,
  Select,
  Table,
  TextField,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { readableOf } from './use-settings';
import {
  EMPTY_ADD_FIELD,
  addFieldBodyOf,
  clientImpactOf,
  diffFieldPatch,
  isListType,
  updateFieldBodyOf,
  type AddFieldForm,
  type TrackerField,
  type UpdateFieldForm,
} from './tracker-fields-model';
import {
  useFieldImpact,
  useFieldTypes,
  useFieldWrites,
  useSharedFields,
  useTrackers,
} from './use-tracker-settings';

/**
 * La section Champs de `/p/:p/parametres/trackers/:tracker` (lot L63, phase J) : la liste des champs du tracker
 * (lus dans sa définition) et, pour l'administrateur du tracker, l'ajout (`POST …/fields`, au besoin depuis un
 * champ partagé de la bibliothèque), la modification (`PATCH …/fields/:f`) et la suppression
 * (`DELETE …/fields/:f?purge=true`).
 *
 * Règle de la phase J : chaque fenêtre affiche l'aperçu d'impact **avant** le bouton « Valider » — celui de l'API
 * (`GET …/fields/:f/impact`, lisible par l'administrateur) quand l'acteur est administrateur, calculé côté client
 * depuis les lectures sinon (B-19, D-58).
 */
export function ChampsView({
  project,
  tracker,
  fields,
  reload,
  isAdmin,
  canWrite,
}: {
  project: string;
  tracker: string;
  fields: readonly TrackerField[];
  reload: () => void;
  isAdmin: boolean;
  canWrite: boolean;
}) {
  const t = useT();
  const C = t.settings.tracker.champs;
  const trackers = useTrackers(project);
  const types = useFieldTypes(canWrite);
  const shared = useSharedFields(project, canWrite);
  const writes = useFieldWrites(project, tracker, reload);

  const [addOpen, setAddOpen] = useState(false);
  const [editFor, setEditFor] = useState<TrackerField | null>(null);
  const [removeFor, setRemoveFor] = useState<TrackerField | null>(null);

  const artifacts =
    trackers.state.status === 'ready'
      ? (trackers.state.value.find((x) => x.key === tracker)?.artifacts ?? 0)
      : 0;
  const fieldTypes = types.state.status === 'ready' ? types.state.value : [];
  const sharedList = shared.state.status === 'ready' ? shared.state.value : [];

  const columns = useMemo<TableColumn<TrackerField>[]>(
    () => [
      {
        id: 'key',
        header: C.table.key,
        accessor: (row) => row.key,
        cell: (row) => <span className="ath-settings__mono">{row.key}</span>,
      },
      { id: 'label', header: C.table.label, accessor: (row) => row.label },
      {
        id: 'type',
        header: C.table.type,
        accessor: (row) => row.type,
        cell: (row) => <span className="ath-settings__mono">{row.type}</span>,
      },
      {
        id: 'required',
        header: C.table.required,
        accessor: (row) => (row.required ? C.yes : C.no),
        cell: (row) => (row.required ? C.yes : C.no),
        width: 'xs',
      },
      {
        id: 'content',
        header: C.table.content,
        accessor: (row) => (row.isContent ? C.yes : C.no),
        cell: (row) => (row.isContent ? C.yes : C.no),
        width: 'xs',
      },
      {
        id: 'semanticRole',
        header: C.table.semanticRole,
        accessor: (row) => row.semanticRole ?? '',
        cell: (row) =>
          row.semanticRole !== null ? (
            <span className="ath-settings__mono">{row.semanticRole}</span>
          ) : (
            <span className="ath-settings__muted">—</span>
          ),
      },
      {
        id: 'roles',
        header: C.table.roles,
        accessor: (row) => rolesTextOf(row, C),
        cell: (row) => <span className="ath-settings__mono">{rolesTextOf(row, C)}</span>,
      },
      ...(canWrite
        ? [
            {
              id: 'actions',
              header: C.table.actions,
              accessor: (row: TrackerField) => row.key,
              width: 'xs' as const,
              sortable: false,
              cell: (row: TrackerField) => (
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
                    items={[
                      { id: 'edit', label: C.actions.edit },
                      ...(row.semanticRole === 'title'
                        ? []
                        : [{ id: 'remove', label: C.actions.remove, tone: 'danger' as const }]),
                    ]}
                    onAction={(action) => {
                      if (action === 'edit') setEditFor(row);
                      else if (action === 'remove') setRemoveFor(row);
                    }}
                  />
                </span>
              ),
            },
          ]
        : []),
    ],
    [C, canWrite],
  );

  const messages: TableMessages = C.table.messages;

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-champs-title">
      <div className="ath-settings__head">
        <h2 className="ath-settings__section-title" id="ath-settings-champs-title">
          {C.title}
        </h2>
        {canWrite ? (
          <Button variant="primary" onPress={() => setAddOpen(true)}>
            {C.add}
          </Button>
        ) : null}
      </div>
      <p className="ath-page__lead">{C.intro(tracker)}</p>
      {fields.length === 0 ? (
        <p className="ath-settings__empty">{C.empty}</p>
      ) : (
        <Table
          label={C.table.tableLabel(tracker)}
          columns={columns}
          rows={fields as TrackerField[]}
          getRowId={(row) => row.key}
          getRowLabel={(row) => row.label}
          messages={messages}
        />
      )}
      {canWrite ? (
        <>
          <AddFieldDialog
            open={addOpen}
            onOpenChange={setAddOpen}
            project={project}
            tracker={tracker}
            fields={fields}
            artifacts={artifacts}
            fieldTypes={fieldTypes}
            shared={sharedList}
            writes={writes}
          />
          <EditFieldDialog
            field={editFor}
            onClose={() => setEditFor(null)}
            project={project}
            tracker={tracker}
            artifacts={artifacts}
            isAdmin={isAdmin}
            writes={writes}
          />
          <RemoveFieldDialog
            field={removeFor}
            onClose={() => setRemoveFor(null)}
            project={project}
            tracker={tracker}
            artifacts={artifacts}
            isAdmin={isAdmin}
            writes={writes}
          />
        </>
      ) : null}
    </section>
  );
}

/** Les droits d'un champ en une ligne : « Lecture : … · Écriture : … », ou « Tous les rôles ». */
function rolesTextOf(
  row: TrackerField,
  C: ReturnType<typeof useT>['settings']['tracker']['champs'],
): string {
  const read = row.readRoles !== null && row.readRoles.length > 0 ? row.readRoles.join(', ') : null;
  const write =
    row.writeRoles !== null && row.writeRoles.length > 0 ? row.writeRoles.join(', ') : null;
  if (read === null && write === null) return C.rolesAll;
  return C.rolesCell(read ?? C.rolesAll, write ?? C.rolesAll);
}

/** Le bloc « Aperçu d'impact » affiché dans une fenêtre avant validation (règle de la phase J, D-58). */
function ImpactPreview({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="ath-settings__impact">
      <p className="ath-settings__impact-title">{title}</p>
      <div className="ath-settings__impact-body">{children}</div>
    </div>
  );
}

/** `POST …/fields` : ajout d'un champ, au besoin depuis un champ partagé, avec aperçu d'impact (côté client). */
function AddFieldDialog({
  open,
  onOpenChange,
  tracker,
  fields,
  artifacts,
  fieldTypes,
  shared,
  writes,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  project: string;
  tracker: string;
  fields: readonly TrackerField[];
  artifacts: number;
  fieldTypes: readonly string[];
  shared: readonly { key: string; label: string; type: string }[];
  writes: ReturnType<typeof useFieldWrites>;
}) {
  const t = useT();
  const C = t.settings.tracker.champs;
  const D = C.dialogs.add;
  const [form, setForm] = useState<AddFieldForm>(EMPTY_ADD_FIELD);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const sharedOptions = useMemo(
    () => [
      { id: '', label: D.fromScratch },
      ...shared.map((f) => ({ id: f.key, label: `${f.label} (${f.key})` })),
    ],
    [shared, D.fromScratch],
  );
  const sharedChosen = shared.find((f) => f.key === form.fromShared) ?? null;
  const body = addFieldBodyOf(
    form,
    fieldTypes,
    fields.map((f) => f.key),
  );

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
      setForm(EMPTY_ADD_FIELD);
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
        <Select
          label={D.fromShared}
          options={sharedOptions}
          value={form.fromShared}
          onChange={(v) => {
            const picked = shared.find((f) => f.key === v) ?? null;
            setForm((f) => ({
              ...f,
              fromShared: v,
              ...(picked !== null
                ? { label: f.label === '' ? picked.label : f.label, type: picked.type }
                : {}),
            }));
          }}
        />
        <TextField
          label={D.key}
          mono
          value={form.key}
          hint={D.keyHint}
          onChange={(key) => setForm((f) => ({ ...f, key }))}
        />
        <TextField
          label={D.label}
          value={form.label}
          maxLength={100}
          onChange={(label) => setForm((f) => ({ ...f, label }))}
        />
        <Select
          label={D.type}
          options={fieldTypes.map((type) => ({ id: type, label: type }))}
          value={form.type}
          onChange={(type) => setForm((f) => ({ ...f, type }))}
        />
        {isListType(form.type) ? (
          <TextField
            label={D.options}
            value={form.options}
            hint={D.optionsHint}
            onChange={(options) => setForm((f) => ({ ...f, options }))}
          />
        ) : null}
        <Checkbox
          isSelected={form.required}
          isDisabled={artifacts > 0}
          onChange={(required) => setForm((f) => ({ ...f, required }))}
        >
          {D.required}
        </Checkbox>
        {form.required && artifacts > 0 ? (
          <p className="ath-form__error" role="alert">
            {D.requiredBlocked(artifacts)}
          </p>
        ) : null}
        <Checkbox
          isSelected={form.isContent}
          onChange={(isContent) => setForm((f) => ({ ...f, isContent }))}
        >
          {D.content}
        </Checkbox>
        <TextField
          label={D.readRoles}
          mono
          value={form.readRoles}
          hint={D.rolesHint}
          onChange={(readRoles) => setForm((f) => ({ ...f, readRoles }))}
        />
        <TextField
          label={D.writeRoles}
          mono
          value={form.writeRoles}
          hint={D.rolesHint}
          onChange={(writeRoles) => setForm((f) => ({ ...f, writeRoles }))}
        />
        <ImpactPreview title={C.impact.title}>
          {body !== null ? (
            <>
              <p>
                {C.impact.add(
                  form.key.trim(),
                  form.label.trim() || sharedChosen?.label || form.key.trim(),
                  form.type || sharedChosen?.type || '',
                  tracker,
                  artifacts,
                )}
              </p>
              {form.fromShared !== '' ? (
                <p className="ath-settings__impact-note">
                  {C.impact.addFromShared(form.fromShared)}
                </p>
              ) : null}
              {form.required && artifacts > 0 ? (
                <p className="ath-settings__impact-note">{D.requiredBlocked(artifacts)}</p>
              ) : null}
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

/** `PATCH …/fields/:field` : modification d'un champ, avec aperçu d'impact (API pour l'administrateur, client sinon). */
function EditFieldDialog({
  field,
  onClose,
  project,
  tracker,
  artifacts,
  isAdmin,
  writes,
}: {
  field: TrackerField | null;
  onClose: () => void;
  project: string;
  tracker: string;
  artifacts: number;
  isAdmin: boolean;
  writes: ReturnType<typeof useFieldWrites>;
}) {
  const t = useT();
  const C = t.settings.tracker.champs;
  const D = C.dialogs.edit;
  const [form, setForm] = useState<UpdateFieldForm>({
    label: '',
    required: false,
    isContent: true,
    readRoles: '',
    writeRoles: '',
  });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const open = field !== null;
  const impact = useFieldImpact(project, tracker, field?.key ?? null, open && isAdmin);

  // Le formulaire est prérempli du champ à l'ouverture.
  useEffect(() => {
    if (field !== null)
      setForm({
        label: field.label,
        required: field.required,
        isContent: field.isContent,
        readRoles: field.readRoles?.join(', ') ?? '',
        writeRoles: field.writeRoles?.join(', ') ?? '',
      });
  }, [field]);

  const body = field === null ? null : updateFieldBodyOf(form);
  const diff = field === null ? null : diffFieldPatch(field, form);
  const apiImpact =
    impact.state.status === 'ready' && impact.state.value !== null ? impact.state.value : null;
  const clientImpact = field === null ? null : clientImpactOf(field, artifacts);
  const shown = apiImpact ?? clientImpact;

  const submit = async () => {
    if (field === null || body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.update(field.key, body);
      onClose();
      notify({ message: C.notifications.updated(field.key) });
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
      title={field !== null ? D.title(field.key) : D.title('')}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={field === null || body === null || diff === null || !hasChange(diff)}
            onPress={() => void submit()}
          >
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        {field !== null ? (
          <>
            <p className="ath-settings__muted">{D.immutable}</p>
            <TextField
              label={D.label}
              value={form.label}
              maxLength={100}
              onChange={(label) => setForm((f) => ({ ...f, label }))}
            />
            <Checkbox
              isSelected={form.required}
              onChange={(required) => setForm((f) => ({ ...f, required }))}
            >
              {D.required}
            </Checkbox>
            <Checkbox
              isSelected={form.isContent}
              onChange={(isContent) => setForm((f) => ({ ...f, isContent }))}
            >
              {D.content}
            </Checkbox>
            <TextField
              label={D.readRoles}
              mono
              value={form.readRoles}
              hint={D.rolesHint}
              onChange={(readRoles) => setForm((f) => ({ ...f, readRoles }))}
            />
            <TextField
              label={D.writeRoles}
              mono
              value={form.writeRoles}
              hint={D.rolesHint}
              onChange={(writeRoles) => setForm((f) => ({ ...f, writeRoles }))}
            />
            <ImpactPreview title={C.impact.title}>
              {diff !== null && hasChange(diff) ? (
                <>
                  {diff.label !== null ? (
                    <p>{C.impact.changeLabel(diff.label.from, diff.label.to)}</p>
                  ) : null}
                  {diff.required !== null ? (
                    <p>
                      {diff.required.to ? C.impact.changeRequiredOn : C.impact.changeRequiredOff}
                    </p>
                  ) : null}
                  {diff.isContent !== null ? (
                    <p>
                      {diff.isContent.to ? C.impact.changeContentOn : C.impact.changeContentOff}
                    </p>
                  ) : null}
                  {diff.readRoles !== null ? (
                    <p>
                      {diff.readRoles.to === null
                        ? C.impact.changeRolesCleared(C.impact.readKind)
                        : C.impact.changeRoles(
                            C.impact.readKind,
                            (diff.readRoles.to ?? []).join(', '),
                          )}
                    </p>
                  ) : null}
                  {diff.writeRoles !== null ? (
                    <p>
                      {diff.writeRoles.to === null
                        ? C.impact.changeRolesCleared(C.impact.writeKind)
                        : C.impact.changeRoles(
                            C.impact.writeKind,
                            (diff.writeRoles.to ?? []).join(', '),
                          )}
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="ath-settings__impact-note">{C.impact.none}</p>
              )}
              {shown !== null ? (
                <>
                  <p className="ath-settings__impact-note">
                    {apiImpact !== null
                      ? C.impact.apiArtifacts(shown.artifacts)
                      : C.impact.clientArtifacts(shown.artifacts)}
                  </p>
                  {apiImpact !== null ? (
                    <>
                      <p className="ath-settings__impact-note">
                        {C.impact.apiWithValue(shown.withValue)}
                      </p>
                      <p className="ath-settings__impact-note">
                        {C.impact.apiWithoutValue(shown.withoutValue)}
                      </p>
                      {diff !== null && diff.required !== null && diff.required.to ? (
                        <p className="ath-settings__impact-note">
                          {shown.canBecomeRequired
                            ? C.impact.canBecomeRequired
                            : C.impact.cannotBecomeRequired(shown.withoutValue)}
                        </p>
                      ) : null}
                    </>
                  ) : diff !== null && diff.required !== null && diff.required.to ? (
                    <p className="ath-settings__impact-note">{C.impact.clientRequiredNote}</p>
                  ) : null}
                </>
              ) : null}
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

/** `DELETE …/fields/:field?purge=true` : suppression d'un champ, confirmation avec aperçu d'impact. */
function RemoveFieldDialog({
  field,
  onClose,
  project,
  tracker,
  artifacts,
  isAdmin,
  writes,
}: {
  field: TrackerField | null;
  onClose: () => void;
  project: string;
  tracker: string;
  artifacts: number;
  isAdmin: boolean;
  writes: ReturnType<typeof useFieldWrites>;
}) {
  const t = useT();
  const C = t.settings.tracker.champs;
  const D = C.dialogs.remove;
  const [purge, setPurge] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const open = field !== null;
  const impact = useFieldImpact(project, tracker, field?.key ?? null, open && isAdmin);
  const apiImpact =
    impact.state.status === 'ready' && impact.state.value !== null ? impact.state.value : null;
  const shown = apiImpact ?? (field === null ? null : clientImpactOf(field, artifacts));

  // La purge est proposée quand l'aperçu de l'API dit que des tickets ont une valeur, ou quand l'aperçu n'est
  // pas lisible (calculé côté client) : le serveur la refuserait sans purge si l'un d'eux en a une.
  const purgeNeeded = apiImpact !== null ? !apiImpact.canRemoveWithoutPurge : true;

  useEffect(() => {
    if (field !== null) setPurge(false);
  }, [field]);

  const submit = async () => {
    if (field === null) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.remove(field.key, purge);
      onClose();
      notify({ message: C.notifications.removed(field.key, purge) });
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
      role="alertdialog"
      size="sm"
      title={field !== null ? D.title(field.key) : D.title('')}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button
            variant="danger"
            isPending={pending}
            isDisabled={field === null || field.semanticRole === 'title' || (purgeNeeded && !purge)}
            onPress={() => void submit()}
          >
            {pending ? D.removing : D.confirm}
          </Button>
        </>
      )}
    >
      {field !== null ? (
        <ImpactPreview title={C.impact.title}>
          {shown !== null ? (
            <>
              <p className="ath-settings__impact-note">
                {apiImpact !== null
                  ? C.impact.apiArtifacts(shown.artifacts)
                  : C.impact.clientArtifacts(shown.artifacts)}
              </p>
              {apiImpact !== null ? (
                <>
                  <p className="ath-settings__impact-note">
                    {C.impact.apiWithValue(shown.withValue)}
                  </p>
                  {shown.isTitle ? (
                    <p className="ath-settings__impact-note">{C.impact.isTitle}</p>
                  ) : shown.canRemoveWithoutPurge ? (
                    <p className="ath-settings__impact-note">{C.impact.canRemoveWithoutPurge}</p>
                  ) : (
                    <p className="ath-settings__impact-note">
                      {C.impact.purgeNeeded(shown.withValue)}
                    </p>
                  )}
                </>
              ) : (
                <>
                  {shown.isTitle ? (
                    <p className="ath-settings__impact-note">{C.impact.isTitle}</p>
                  ) : (
                    <p className="ath-settings__impact-note">{C.impact.clientWithValueUnknown}</p>
                  )}
                </>
              )}
            </>
          ) : null}
        </ImpactPreview>
      ) : null}
      {field !== null && purgeNeeded ? (
        <Checkbox isSelected={purge} onChange={setPurge}>
          {D.purge}
        </Checkbox>
      ) : null}
      {failure !== null ? (
        <p className="ath-form__error" role="alert">
          {failure}
        </p>
      ) : null}
    </Modal>
  );
}

/** Vrai si au moins un changement est demandé. */
function hasChange(diff: ReturnType<typeof diffFieldPatch>): boolean {
  return (
    diff.label !== null ||
    diff.required !== null ||
    diff.isContent !== null ||
    diff.readRoles !== null ||
    diff.writeRoles !== null
  );
}
