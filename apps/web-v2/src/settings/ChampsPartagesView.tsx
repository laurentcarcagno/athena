import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Button,
  ErrorState,
  MenuButton,
  Modal,
  Select,
  Skeleton,
  Table,
  TextField,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { readableOf } from './use-settings';
import {
  diffSharedField,
  isListType,
  optionsListOf,
  sharedFieldBodyOf,
  type SharedFieldForm,
  type SharedFieldView,
} from './tracker-fields-model';
import { useFieldTypes, useSharedFields, useSharedFieldWrites } from './use-tracker-settings';

/**
 * La section Champs partagés de `/p/:p/parametres/champs-partages` (lot L63, phase J) : la bibliothèque de champs
 * types du projet (`GET /v1/projects/:p/shared-fields`, qui rend aussi ceux de l'organisation — un champ de projet
 * masque celui de l'organisation de même clé) et, pour admin/pm (responsable du projet, ce que le serveur
 * vérifie), la création, la modification (`PUT …/shared-fields/:key`) et la suppression
 * (`DELETE …/shared-fields/:key`) des champs **du projet** ; ceux de l'organisation se changent dans
 * l'Administration.
 *
 * Règle de la phase J : chaque fenêtre affiche l'aperçu d'impact **avant** le bouton « Valider », calculé côté
 * client depuis les lectures — l'API n'a pas d'opération d'aperçu pour les champs partagés (B-19, D-58). La copie
 * faite dans un tracker à l'ajout d'un champ est indépendante : rien ne change dans les trackers existants.
 */
export function ChampsPartagesView({ project, canWrite }: { project: string; canWrite: boolean }) {
  const t = useT();
  const CP = t.settings.champsPartages;
  const shared = useSharedFields(project, true);
  const types = useFieldTypes(canWrite);
  const writes = useSharedFieldWrites(project, shared.reload);

  const [addOpen, setAddOpen] = useState(false);
  const [editFor, setEditFor] = useState<SharedFieldView | null>(null);
  const [removeFor, setRemoveFor] = useState<SharedFieldView | null>(null);

  const list = shared.state.status === 'ready' ? shared.state.value : null;
  const fieldTypes = types.state.status === 'ready' ? types.state.value : [];

  const columns = useMemo<TableColumn<SharedFieldView>[]>(
    () => [
      {
        id: 'key',
        header: CP.table.key,
        accessor: (row) => row.key,
        cell: (row) => <span className="ath-settings__mono">{row.key}</span>,
      },
      { id: 'label', header: CP.table.label, accessor: (row) => row.label },
      {
        id: 'type',
        header: CP.table.type,
        accessor: (row) => row.type,
        cell: (row) => <span className="ath-settings__mono">{row.type}</span>,
      },
      {
        id: 'scope',
        header: CP.table.scope,
        accessor: (row) => CP.scope[row.scope],
        cell: (row) => CP.scope[row.scope],
        width: 'sm',
      },
      ...(canWrite
        ? [
            {
              id: 'actions',
              header: CP.table.actions,
              accessor: (row: SharedFieldView) => row.key,
              width: 'xs' as const,
              sortable: false,
              cell: (row: SharedFieldView) =>
                row.scope !== 'project' ? (
                  <span className="ath-settings__muted">{CP.orgReadOnly}</span>
                ) : (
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
                      label={CP.actions.menu(row.key)}
                      menuLabel={CP.actions.menu(row.key)}
                      items={[
                        { id: 'edit', label: CP.actions.edit },
                        { id: 'remove', label: CP.actions.remove, tone: 'danger' as const },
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
    [CP, canWrite],
  );

  const messages: TableMessages = CP.table.messages;

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-cp-title">
      <div className="ath-settings__head">
        <h2 className="ath-settings__section-title" id="ath-settings-cp-title">
          {CP.title}
        </h2>
        {canWrite ? (
          <Button variant="primary" onPress={() => setAddOpen(true)}>
            {CP.add}
          </Button>
        ) : null}
      </div>
      <p className="ath-page__lead">{CP.intro(project)}</p>
      {shared.state.status === 'loading' ? (
        <Skeleton label={CP.loading} lines={4} />
      ) : shared.state.status === 'error' ? (
        <ErrorState
          title={CP.loadError.title}
          retry={{ label: CP.loadError.retry, onPress: shared.reload }}
          headingLevel={3}
        />
      ) : list === null || list.length === 0 ? (
        <p className="ath-settings__empty">{CP.empty}</p>
      ) : (
        <Table
          label={CP.table.tableLabel}
          columns={columns}
          rows={list}
          getRowId={(row) => `${row.scope}:${row.key}`}
          getRowLabel={(row) => row.label}
          messages={messages}
        />
      )}
      {canWrite ? (
        <>
          <AddSharedDialog
            open={addOpen}
            onOpenChange={setAddOpen}
            project={project}
            existingKeys={list?.map((f) => f.key) ?? []}
            fieldTypes={fieldTypes}
            writes={writes}
          />
          <EditSharedDialog
            field={editFor}
            onClose={() => setEditFor(null)}
            project={project}
            fieldTypes={fieldTypes}
            writes={writes}
          />
          <RemoveSharedDialog
            field={removeFor}
            onClose={() => setRemoveFor(null)}
            project={project}
            writes={writes}
          />
        </>
      ) : null}
    </section>
  );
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

/** Champs du formulaire de champ partagé (création : la clé en plus). */
function SharedFieldsInputs({
  form,
  setForm,
  D,
  withKey,
  fieldTypes,
}: {
  form: SharedFieldForm & { key: string };
  setForm: (f: SharedFieldForm & { key: string }) => void;
  D: ReturnType<typeof useT>['settings']['champsPartages']['dialogs']['add'];
  withKey: boolean;
  fieldTypes: readonly string[];
}) {
  return (
    <>
      {withKey ? (
        <TextField
          label={D.key}
          mono
          value={form.key}
          hint={D.keyHint}
          onChange={(key) => setForm({ ...form, key })}
        />
      ) : null}
      <TextField
        label={D.label}
        value={form.label}
        maxLength={100}
        onChange={(label) => setForm({ ...form, label })}
      />
      <Select
        label={D.type}
        options={fieldTypes.map((type) => ({ id: type, label: type }))}
        value={form.type}
        onChange={(type) => setForm({ ...form, type })}
      />
      {isListType(form.type) ? (
        <TextField
          label={D.options}
          value={form.options}
          hint={D.optionsHint}
          onChange={(options) => setForm({ ...form, options })}
        />
      ) : null}
    </>
  );
}

/** `PUT …/shared-fields/:key` : création d'un champ partagé du projet, avec aperçu d'impact (côté client). */
function AddSharedDialog({
  open,
  onOpenChange,
  project,
  existingKeys,
  fieldTypes,
  writes,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  project: string;
  existingKeys: readonly string[];
  fieldTypes: readonly string[];
  writes: ReturnType<typeof useSharedFieldWrites>;
}) {
  const t = useT();
  const CP = t.settings.champsPartages;
  const D = CP.dialogs.add;
  const [form, setForm] = useState<SharedFieldForm & { key: string }>({
    key: '',
    label: '',
    type: 'text',
    options: '',
  });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const key = form.key.trim();
  const body =
    key === '' || existingKeys.includes(key) ? null : sharedFieldBodyOf(form, fieldTypes);
  const keyValid = /^[a-z][a-z0-9_]{0,39}$/.test(key) && !existingKeys.includes(key);

  const submit = async () => {
    if (body === null || !keyValid) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.put(key, body);
      onOpenChange(false);
      setForm({ key: '', label: '', type: 'text', options: '' });
      notify({ message: CP.notifications.saved(key) });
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
      size="sm"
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
            isDisabled={body === null || !keyValid}
            onPress={() => void submit()}
          >
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <SharedFieldsInputs form={form} setForm={setForm} D={D} withKey fieldTypes={fieldTypes} />
        <ImpactPreview title={CP.impact.title}>
          {body !== null && keyValid ? (
            <>
              <p>{CP.impact.create(key, body.label, body.type, project)}</p>
              <p className="ath-settings__impact-note">{CP.impact.copiesNote}</p>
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

/** `PUT …/shared-fields/:key` : modification d'un champ partagé du projet, avec aperçu d'impact (côté client). */
function EditSharedDialog({
  field,
  onClose,
  project,
  fieldTypes,
  writes,
}: {
  field: SharedFieldView | null;
  onClose: () => void;
  project: string;
  fieldTypes: readonly string[];
  writes: ReturnType<typeof useSharedFieldWrites>;
}) {
  const t = useT();
  const CP = t.settings.champsPartages;
  const D = CP.dialogs.edit;
  const [form, setForm] = useState<SharedFieldForm & { key: string }>({
    key: '',
    label: '',
    type: 'text',
    options: '',
  });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const open = field !== null;
  useEffect(() => {
    if (field !== null)
      setForm({
        key: field.key,
        label: field.label,
        type: field.type,
        options: Array.isArray(field.config['options'])
          ? (field.config['options'] as unknown[]).filter((x) => typeof x === 'string').join(', ')
          : '',
      });
  }, [field]);

  const body = field === null ? null : sharedFieldBodyOf(form, fieldTypes);
  const diff = field === null ? null : diffSharedField(field, form, field.key);
  const optionsBefore =
    field !== null && Array.isArray(field.config['options'])
      ? (field.config['options'] as unknown[]).filter((x) => typeof x === 'string')
      : [];
  const optionsChanged =
    field !== null && JSON.stringify(optionsBefore) !== JSON.stringify(optionsListOf(form.options));
  const changed = diff !== null && (diff.label !== null || diff.type !== null || optionsChanged);

  const submit = async () => {
    if (field === null || body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.put(field.key, body);
      onClose();
      notify({ message: CP.notifications.saved(field.key) });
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
            isDisabled={field === null || body === null}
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
            <SharedFieldsInputs
              form={form}
              setForm={setForm}
              D={CP.dialogs.add}
              withKey={false}
              fieldTypes={fieldTypes}
            />
            <ImpactPreview title={CP.impact.title}>
              {diff !== null && changed ? (
                <>
                  {diff.label !== null ? (
                    <p>{CP.impact.changeLabel(diff.label.from, diff.label.to)}</p>
                  ) : null}
                  {diff.type !== null ? (
                    <p>{CP.impact.changeType(diff.type.from, diff.type.to)}</p>
                  ) : null}
                  {optionsChanged ? (
                    <p>{CP.impact.changeOptions(optionsListOf(form.options).join(', '))}</p>
                  ) : null}
                  <p className="ath-settings__impact-note">{CP.impact.copiesNote}</p>
                </>
              ) : (
                <p className="ath-settings__impact-note">{CP.impact.none}</p>
              )}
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

/** `DELETE …/shared-fields/:key` : suppression d'un champ partagé du projet, confirmation avec aperçu d'impact. */
function RemoveSharedDialog({
  field,
  onClose,
  project,
  writes,
}: {
  field: SharedFieldView | null;
  onClose: () => void;
  project: string;
  writes: ReturnType<typeof useSharedFieldWrites>;
}) {
  const t = useT();
  const CP = t.settings.champsPartages;
  const D = CP.dialogs.remove;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    if (field === null) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.remove(field.key);
      onClose();
      notify({ message: CP.notifications.removed(field.key) });
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={field !== null}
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
          <Button variant="danger" isPending={pending} onPress={() => void submit()}>
            {pending ? D.removing : D.confirm}
          </Button>
        </>
      )}
    >
      {field !== null ? (
        <ImpactPreview title={CP.impact.title}>
          <p>{CP.impact.remove(field.key, project)}</p>
          <p className="ath-settings__impact-note">{CP.impact.copiesNote}</p>
        </ImpactPreview>
      ) : null}
      {failure !== null ? (
        <p className="ath-form__error" role="alert">
          {failure}
        </p>
      ) : null}
    </Modal>
  );
}
