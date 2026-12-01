import { useMemo, useState } from 'react';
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
import { readableOf } from '../settings/use-settings';
import {
  diffSharedField,
  optionsListOf,
  sharedFieldBodyOf,
  type SharedFieldView,
} from '../settings/tracker-fields-model';
import {
  COVERAGE_DIRECTIONS,
  TRACKER_VIEWS,
  emptyCoverageRuleDraft,
  emptyLinkTypeDraft,
  emptyTrackerTypeDraft,
  linkTypeBodyOf,
  linkTypeDraftOf,
  coverageRuleBodyOf,
  coverageRuleDraftOf,
  trackerTypeBodyOf,
  trackerTypeDraftOf,
  type CoverageRuleDraft,
  type LinkTypeDraft,
  type TrackerTypeDraft,
  SHARED_FIELD_KEY_RE,
  type CoverageRuleView,
  type LinkTypeView,
  type TrackerTypeView,
} from './l67-model';
import {
  useCoverageRules,
  useCoverageRuleWrites,
  useFieldTypes,
  useLinkTypes,
  useLinkTypeWrites,
  useOrgSharedFields,
  useOrgSharedFieldWrites,
  useTrackerTypes,
  useTrackerTypeWrites,
} from './use-l67-admin';
import {
  ImpactPreview,
  RemoveDialog,
  SectionShell,
  dialogFooter,
  originLabelOf,
  useL67Common,
} from './l67-shared';

/**
 * Les quatre sections de configuration de l'organisation livrées en L67 (`/admin/:s`, phase J) : types de
 * tracker (`/admin/types-de-tracker`), types de lien (`/admin/types-de-lien`), règles de couverture
 * (`/admin/regles-de-couverture`) et champs partagés de l'organisation (`/admin/champs-partages`).
 *
 * Chaque section liste la ressource (`GET /v1/…`, tableau motif M-Liste, clés en police à chasse fixe) et offre
 * créer / modifier / supprimer (réservé à `athena-admin` côté serveur). Règle de la phase J : chaque fenêtre
 * affiche l'aperçu d'impact calculé côté client **avant** le bouton « Valider » (B-19, B-23) ; les 409/422 de
 * l'API (clé prise, type utilisé, liens portés, seuil d'alerte supérieur à l'objectif…) sont dits tels quels.
 */

// ————————————————————————————————————————————————————————————————————————————
// Types de tracker (`/admin/types-de-tracker`)

export function TypesDeTrackerView() {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.typesDeTracker;
  const types = useTrackerTypes();
  const writes = useTrackerTypeWrites(types.reload);
  const fieldTypes = useFieldTypes();

  const [createOpen, setCreateOpen] = useState(false);
  const [editFor, setEditFor] = useState<TrackerTypeView | null>(null);
  const [removeFor, setRemoveFor] = useState<TrackerTypeView | null>(null);

  const list = types.state.status === 'ready' ? types.state.value : null;
  const knownTypes = fieldTypes.state.status === 'ready' ? fieldTypes.state.value : [];

  const columns = useMemo<TableColumn<TrackerTypeView>[]>(
    () => [
      {
        id: 'key',
        header: T.table.key,
        accessor: (r) => r.key,
        cell: (r) => <span className="ath-admin__mono">{r.key}</span>,
      },
      { id: 'name', header: T.table.name, accessor: (r) => r.name },
      {
        id: 'category',
        header: T.table.category,
        accessor: (r) => (T.categories as Record<string, string>)[r.category] ?? r.category,
        cell: (r) => (T.categories as Record<string, string>)[r.category] ?? r.category,
      },
      {
        id: 'views',
        header: T.table.views,
        accessor: (r) =>
          r.defaultViews.map((v) => (T.viewsList as Record<string, string>)[v] ?? v).join(', '),
      },
      { id: 'fields', header: T.table.fields, accessor: (r) => r.baseFields.length, width: 'xs' },
      {
        id: 'origin',
        header: T.table.origin,
        accessor: (r) => originLabelOf(r.builtin, r.modified, C.tags),
        cell: (r) => originLabelOf(r.builtin, r.modified, C.tags),
        width: 'sm',
      },
      {
        id: 'actions',
        header: T.table.actions,
        accessor: (r) => r.key,
        width: 'xs',
        sortable: false,
        cell: (r) => (
          <span
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
            }}
          >
            <MenuButton
              iconOnly
              icon="more"
              variant="ghost"
              size="sm"
              label={`${C.edit} / ${r.builtin && r.modified ? C.reset : C.remove} ${r.key}`}
              menuLabel={`${C.edit} / ${r.builtin && r.modified ? C.reset : C.remove} ${r.key}`}
              items={[
                { id: 'edit', label: C.editLabel(r.key) },
                {
                  id: 'remove',
                  label: r.builtin && r.modified ? C.resetLabel(r.key) : C.removeLabel(r.key),
                },
              ]}
              onAction={(a) => {
                if (a === 'edit') setEditFor(r);
                else setRemoveFor(r);
              }}
            />
          </span>
        ),
      },
    ],
    [T, C, setEditFor, setRemoveFor],
  );

  const messages: TableMessages = C.tableMessages;

  return (
    <SectionShell
      titleId="ath-admin-l67-types-title"
      title={T.title}
      intro={T.intro}
      state={types.state}
      reload={types.reload}
      loadingLabel={C.loading}
      errorTitle={C.loadErrorTitle}
      retryLabel={C.retry}
    >
      <div className="ath-admin__toolbar">
        <Button variant="primary" size="sm" onPress={() => setCreateOpen(true)}>
          {T.add}
        </Button>
        {list !== null ? <span className="ath-admin__muted">{T.count(list.length)}</span> : null}
      </div>
      {list === null || list.length === 0 ? (
        <p className="ath-admin__muted">{T.empty}</p>
      ) : (
        <Table
          label={T.table.tableLabel}
          columns={columns}
          rows={list}
          getRowId={(r) => r.key}
          getRowLabel={(r) => r.name}
          messages={messages}
        />
      )}
      <TypeDialog
        open={createOpen}
        editing={null}
        knownTypes={knownTypes}
        existingKeys={list?.map((x) => x.key) ?? []}
        onClose={() => setCreateOpen(false)}
        onSubmit={(body) => writes.create(body)}
        toast={(key) => notify({ message: C.created(key) })}
      />
      <TypeDialog
        open={editFor !== null}
        editing={editFor}
        knownTypes={knownTypes}
        existingKeys={[]}
        onClose={() => setEditFor(null)}
        onSubmit={(body) => writes.update(editFor!.key, body)}
        toast={(key) => notify({ message: C.updated(key) })}
      />
      <RemoveTypeDialog field={removeFor} onClose={() => setRemoveFor(null)} writes={writes} />
    </SectionShell>
  );
}

/** La fenêtre de création / modification d'un type de tracker, aperçu d'impact avant « Valider ». */
function TypeDialog({
  open,
  editing,
  knownTypes,
  existingKeys,
  onClose,
  onSubmit,
  toast,
}: {
  open: boolean;
  editing: TrackerTypeView | null;
  knownTypes: string[];
  existingKeys: string[];
  onClose: () => void;
  onSubmit: (body: Record<string, unknown>) => Promise<unknown>;
  toast: (key: string) => void;
}) {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.typesDeTracker;
  const D = T.dialog;
  const isCreate = editing === null;
  const [draft, setDraft] = useState<TrackerTypeDraft>(emptyTrackerTypeDraft());
  const [field, setField] = useState({ key: '', label: '', type: 'text' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  // réinitialise le brouillon à l'ouverture
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (open && openedFor !== (editing?.key ?? '__create__')) {
    setOpenedFor(editing?.key ?? '__create__');
    setDraft(editing !== null ? trackerTypeDraftOf(editing) : emptyTrackerTypeDraft());
    setField({ key: '', label: '', type: 'text' });
    setFailure(null);
  }

  const body = trackerTypeBodyOf(draft, isCreate, existingKeys);
  const impact =
    body === null ? null : { views: draft.defaultViews.length, fields: draft.baseFields.length };
  const fieldInvalid =
    field.key.trim() === '' ||
    field.label.trim() === '' ||
    draft.baseFields.some((f) => f.key === field.key.trim());

  const submit = async () => {
    if (body === null) {
      setFailure(C.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await onSubmit(body);
      onClose();
      toast((body['key'] as string) ?? editing?.key ?? '');
    } catch (error) {
      setFailure(C.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="md"
      title={isCreate ? D.createTitle : D.editTitle(editing!.key)}
      closeLabel={C.cancel}
      footer={(close) => dialogFooter(close, pending, body === null, C, () => void submit())}
    >
      <div className="ath-form">
        {isCreate ? (
          <TextField
            label={D.key}
            hint={D.keyHint}
            mono
            value={draft.key}
            maxLength={40}
            onChange={(key) => setDraft((d) => ({ ...d, key }))}
          />
        ) : (
          <TextField label={D.key} mono value={draft.key} isReadOnly />
        )}
        <TextField
          label={D.name}
          value={draft.name}
          maxLength={200}
          onChange={(name) => setDraft((d) => ({ ...d, name }))}
        />
        <TextField
          label={D.description}
          value={draft.description}
          maxLength={2000}
          onChange={(description) => setDraft((d) => ({ ...d, description }))}
        />
        <Select
          label={D.category}
          options={Object.entries(T.categories).map(([id, label]) => ({ id, label }))}
          value={draft.category}
          onChange={(category) => setDraft((d) => ({ ...d, category }))}
        />
        <fieldset className="ath-admin__choices">
          <legend>{D.views}</legend>
          {TRACKER_VIEWS.map((v) => (
            <Checkbox
              key={v}
              isSelected={draft.defaultViews.includes(v)}
              onChange={(selected) =>
                setDraft((d) => ({
                  ...d,
                  defaultViews: selected
                    ? [...d.defaultViews, v]
                    : d.defaultViews.filter((x) => x !== v),
                }))
              }
            >
              {T.viewsList[v] ?? v}
            </Checkbox>
          ))}
        </fieldset>
        <fieldset className="ath-admin__choices">
          <legend>{D.baseFields}</legend>
          {draft.baseFields.map((f) => (
            <div className="ath-admin__toolbar" key={f.key}>
              <span className="ath-admin__mono">{f.key}</span>
              <span>{f.label}</span>
              <span className="ath-admin__mono">{f.type}</span>
              {f.required ? <span className="ath-admin__muted">{D.fieldRequired}</span> : null}
              <Button
                variant="ghost"
                size="sm"
                aria-label={D.removeField(f.key)}
                onPress={() =>
                  setDraft((d) => ({
                    ...d,
                    baseFields: d.baseFields.filter((x) => x.key !== f.key),
                  }))
                }
              >
                {C.remove}
              </Button>
            </div>
          ))}
          <div className="ath-admin__toolbar">
            <TextField
              label={D.fieldKey}
              mono
              value={field.key}
              maxLength={40}
              onChange={(key) => setField((f) => ({ ...f, key }))}
            />
            <TextField
              label={D.fieldLabel}
              value={field.label}
              maxLength={100}
              onChange={(label) => setField((f) => ({ ...f, label }))}
            />
            <Select
              label={D.fieldType}
              options={knownTypes.map((x) => ({ id: x, label: x }))}
              value={field.type}
              onChange={(type) => setField((f) => ({ ...f, type }))}
            />
            <Button
              variant="secondary"
              size="sm"
              isDisabled={fieldInvalid}
              onPress={() =>
                setDraft((d) => ({
                  ...d,
                  baseFields: [
                    ...d.baseFields,
                    {
                      key: field.key.trim(),
                      label: field.label.trim(),
                      type: field.type,
                      required: false,
                    },
                  ],
                }))
              }
            >
              {D.addField}
            </Button>
          </div>
        </fieldset>
        <ImpactPreview title={C.impactTitle}>
          {body !== null && impact !== null ? (
            <>
              <p>
                {isCreate
                  ? T.impact.create(
                      draft.key.trim(),
                      draft.name.trim(),
                      impact.views,
                      impact.fields,
                    )
                  : T.impact.update(draft.key.trim(), impact.views, impact.fields)}
              </p>
              <p className="ath-admin__impact-note">{T.impact.note}</p>
              <p className="ath-admin__impact-note">{C.impactClientNote}</p>
            </>
          ) : (
            <p className="ath-admin__impact-note">{C.impactPending}</p>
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

/** `DELETE /v1/tracker-types/:key` : suppression d'un type d'organisation, ou rétablissement d'un type livré. */
function RemoveTypeDialog({
  field,
  onClose,
  writes,
}: {
  field: TrackerTypeView | null;
  onClose: () => void;
  writes: ReturnType<typeof useTrackerTypeWrites>;
}) {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.typesDeTracker;
  const D = T.removeDialog;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    if (field === null) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.remove(field.key);
      onClose();
      notify({ message: field.builtin ? C.resetDone(field.key) : C.removed(field.key) });
    } catch (error) {
      setFailure(C.removeFailed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const builtin = field?.builtin === true && field.modified;
  return (
    <RemoveDialog
      open={field !== null}
      title={field !== null ? D.title(field.key, builtin) : ''}
      impact={
        field !== null ? (
          <ImpactPreview title={C.impactTitle}>
            <p>{T.impact.remove(field.key, builtin)}</p>
            <p className="ath-admin__impact-note">{T.impact.note}</p>
          </ImpactPreview>
        ) : (
          <span />
        )
      }
      pending={pending}
      failure={failure}
      cancelLabel={C.cancel}
      confirmLabel={C.removeConfirm}
      removingLabel={C.removing}
      onClose={onClose}
      onConfirm={() => void submit()}
    />
  );
}

// ————————————————————————————————————————————————————————————————————————————
// Types de lien (`/admin/types-de-lien`)

export function TypesDeLienView() {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.typesDeLien;
  const linkTypes = useLinkTypes();
  const writes = useLinkTypeWrites(linkTypes.reload);
  const trackerTypes = useTrackerTypes();

  const [createOpen, setCreateOpen] = useState(false);
  const [editFor, setEditFor] = useState<LinkTypeView | null>(null);
  const [removeFor, setRemoveFor] = useState<LinkTypeView | null>(null);

  const list = linkTypes.state.status === 'ready' ? linkTypes.state.value : null;
  const types = trackerTypes.state.status === 'ready' ? trackerTypes.state.value : [];

  const columns = useMemo<TableColumn<LinkTypeView>[]>(
    () => [
      {
        id: 'key',
        header: T.table.key,
        accessor: (r) => r.key,
        cell: (r) => <span className="ath-admin__mono">{r.key}</span>,
      },
      { id: 'outward', header: T.table.outward, accessor: (r) => r.outwardLabel },
      { id: 'inward', header: T.table.inward, accessor: (r) => r.inwardLabel },
      {
        id: 'pairs',
        header: T.table.pairs,
        accessor: (r) =>
          r.pairs.length === 0
            ? T.flags.anyPair
            : r.pairs.map((p) => `${p.from} → ${p.to}`).join(' ; '),
        cell: (r) => (
          <span className="ath-admin__mono">
            {r.pairs.length === 0
              ? T.flags.anyPair
              : r.pairs.map((p) => `${p.from} → ${p.to}`).join(' ; ')}
          </span>
        ),
      },
      {
        id: 'flags',
        header: T.table.flags,
        accessor: (r) =>
          [
            r.hierarchical ? T.flags.hierarchical : '',
            r.propagatesSuspect ? '' : T.flags.propagatesSuspect,
            r.ordered ? T.flags.ordered : '',
          ]
            .filter(Boolean)
            .join(', '),
        cell: (r) =>
          [r.hierarchical ? T.flags.hierarchical : '', r.ordered ? T.flags.ordered : '']
            .filter(Boolean)
            .join(', ') || '—',
        width: 'sm',
      },
      {
        id: 'origin',
        header: T.table.origin,
        accessor: (r) => originLabelOf(r.builtin, r.modified, C.tags),
        cell: (r) => originLabelOf(r.builtin, r.modified, C.tags),
        width: 'sm',
      },
      {
        id: 'actions',
        header: T.table.actions,
        accessor: (r) => r.key,
        width: 'xs',
        sortable: false,
        cell: (r) => (
          <span
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
            }}
          >
            <MenuButton
              iconOnly
              icon="more"
              variant="ghost"
              size="sm"
              label={`${C.edit} / ${r.builtin && r.modified ? C.reset : C.remove} ${r.key}`}
              menuLabel={`${C.edit} / ${r.builtin && r.modified ? C.reset : C.remove} ${r.key}`}
              items={[
                { id: 'edit', label: C.editLabel(r.key) },
                {
                  id: 'remove',
                  label: r.builtin && r.modified ? C.resetLabel(r.key) : C.removeLabel(r.key),
                },
              ]}
              onAction={(a) => {
                if (a === 'edit') setEditFor(r);
                else setRemoveFor(r);
              }}
            />
          </span>
        ),
      },
    ],
    [T, C],
  );

  const messages: TableMessages = C.tableMessages;

  return (
    <SectionShell
      titleId="ath-admin-l67-linktypes-title"
      title={T.title}
      intro={T.intro}
      state={linkTypes.state}
      reload={linkTypes.reload}
      loadingLabel={C.loading}
      errorTitle={C.loadErrorTitle}
      retryLabel={C.retry}
    >
      <div className="ath-admin__toolbar">
        <Button variant="primary" size="sm" onPress={() => setCreateOpen(true)}>
          {T.add}
        </Button>
        {list !== null ? <span className="ath-admin__muted">{T.count(list.length)}</span> : null}
      </div>
      {list === null || list.length === 0 ? (
        <p className="ath-admin__muted">{T.empty}</p>
      ) : (
        <Table
          label={T.table.tableLabel}
          columns={columns}
          rows={list}
          getRowId={(r) => r.key}
          getRowLabel={(r) => r.key}
          messages={messages}
        />
      )}
      <LinkTypeDialog
        open={createOpen}
        editing={null}
        trackerTypes={types}
        existingKeys={list?.map((x) => x.key) ?? []}
        onClose={() => setCreateOpen(false)}
        onSubmit={(body) => writes.create(body)}
        toast={(key) => notify({ message: C.created(key) })}
      />
      <LinkTypeDialog
        open={editFor !== null}
        editing={editFor}
        trackerTypes={types}
        existingKeys={[]}
        onClose={() => setEditFor(null)}
        onSubmit={(body) => writes.update(editFor!.key, body)}
        toast={(key) => notify({ message: C.updated(key) })}
      />
      <RemoveLinkTypeDialog field={removeFor} onClose={() => setRemoveFor(null)} writes={writes} />
    </SectionShell>
  );
}

/** La fenêtre de création / modification d'un type de lien, aperçu d'impact avant « Valider ». */
function LinkTypeDialog({
  open,
  editing,
  trackerTypes,
  existingKeys,
  onClose,
  onSubmit,
  toast,
}: {
  open: boolean;
  editing: LinkTypeView | null;
  trackerTypes: TrackerTypeView[];
  existingKeys: string[];
  onClose: () => void;
  onSubmit: (body: Record<string, unknown>) => Promise<unknown>;
  toast: (key: string) => void;
}) {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.typesDeLien;
  const D = T.dialog;
  const isCreate = editing === null;
  const [draft, setDraft] = useState<LinkTypeDraft>(emptyLinkTypeDraft());
  const [pair, setPair] = useState({ from: '', to: '' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (open && openedFor !== (editing?.key ?? '__create__')) {
    setOpenedFor(editing?.key ?? '__create__');
    setDraft(editing !== null ? linkTypeDraftOf(editing) : emptyLinkTypeDraft());
    setPair({ from: '', to: '' });
    setFailure(null);
  }

  const body = linkTypeBodyOf(draft, isCreate, existingKeys);
  const pairInvalid =
    pair.from === '' ||
    pair.to === '' ||
    draft.pairs.some((p) => p.from === pair.from && p.to === pair.to);
  const typeOptions = trackerTypes.map((x) => ({ id: x.key, label: `${x.name} (${x.key})` }));

  const submit = async () => {
    if (body === null) {
      setFailure(C.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await onSubmit(body);
      onClose();
      toast((body['key'] as string) ?? editing?.key ?? '');
    } catch (error) {
      setFailure(C.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="md"
      title={isCreate ? D.createTitle : D.editTitle(editing!.key)}
      closeLabel={C.cancel}
      footer={(close) => dialogFooter(close, pending, body === null, C, () => void submit())}
    >
      <div className="ath-form">
        {isCreate ? (
          <TextField
            label={D.key}
            hint={D.keyHint}
            mono
            value={draft.key}
            maxLength={40}
            onChange={(key) => setDraft((d) => ({ ...d, key }))}
          />
        ) : (
          <TextField label={D.key} mono value={draft.key} isReadOnly />
        )}
        <div className="ath-admin__toolbar">
          <TextField
            label={D.outward}
            value={draft.outwardLabel}
            maxLength={100}
            onChange={(outwardLabel) => setDraft((d) => ({ ...d, outwardLabel }))}
          />
          <TextField
            label={D.inward}
            value={draft.inwardLabel}
            maxLength={100}
            onChange={(inwardLabel) => setDraft((d) => ({ ...d, inwardLabel }))}
          />
        </div>
        <Checkbox
          isSelected={draft.hierarchical}
          onChange={(hierarchical) => setDraft((d) => ({ ...d, hierarchical }))}
        >
          {D.hierarchical}
        </Checkbox>
        <Checkbox
          isSelected={draft.propagatesSuspect}
          onChange={(propagatesSuspect) => setDraft((d) => ({ ...d, propagatesSuspect }))}
        >
          {D.propagatesSuspect}
        </Checkbox>
        <Checkbox
          isSelected={draft.ordered}
          onChange={(ordered) => setDraft((d) => ({ ...d, ordered }))}
        >
          {D.ordered}
        </Checkbox>
        <fieldset className="ath-admin__choices">
          <legend>{D.pairs}</legend>
          <p className="ath-admin__muted">{D.pairsHelp}</p>
          {draft.pairs.map((p) => (
            <div className="ath-admin__toolbar" key={`${p.from}>${p.to}`}>
              <span className="ath-admin__mono">
                {p.from} → {p.to}
              </span>
              <Button
                variant="ghost"
                size="sm"
                aria-label={D.removePair(`${p.from} → ${p.to}`)}
                onPress={() =>
                  setDraft((d) => ({
                    ...d,
                    pairs: d.pairs.filter((x) => !(x.from === p.from && x.to === p.to)),
                  }))
                }
              >
                {C.remove}
              </Button>
            </div>
          ))}
          <div className="ath-admin__toolbar">
            <Select
              label={D.fromType}
              options={[{ id: '', label: '' }, ...typeOptions]}
              value={pair.from}
              onChange={(from) => setPair((p) => ({ ...p, from }))}
            />
            <Select
              label={D.toType}
              options={[{ id: '', label: '' }, ...typeOptions]}
              value={pair.to}
              onChange={(to) => setPair((p) => ({ ...p, to }))}
            />
            <Button
              variant="secondary"
              size="sm"
              isDisabled={pairInvalid}
              onPress={() => {
                setDraft((d) => ({ ...d, pairs: [...d.pairs, { from: pair.from, to: pair.to }] }));
                setPair({ from: '', to: '' });
              }}
            >
              {D.addPair}
            </Button>
          </div>
        </fieldset>
        <ImpactPreview title={C.impactTitle}>
          {body !== null ? (
            <>
              <p>
                {isCreate
                  ? T.impact.create(
                      draft.key.trim(),
                      draft.outwardLabel.trim(),
                      draft.inwardLabel.trim(),
                      draft.pairs.length,
                    )
                  : T.impact.update(
                      draft.key.trim(),
                      draft.outwardLabel.trim(),
                      draft.inwardLabel.trim(),
                      draft.pairs.length,
                    )}
              </p>
              <p className="ath-admin__impact-note">{T.impact.note}</p>
              <p className="ath-admin__impact-note">{C.impactClientNote}</p>
            </>
          ) : (
            <p className="ath-admin__impact-note">{C.impactPending}</p>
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

/** `DELETE /v1/link-types/:key` : suppression d'un type d'organisation, ou rétablissement d'un type livré. */
function RemoveLinkTypeDialog({
  field,
  onClose,
  writes,
}: {
  field: LinkTypeView | null;
  onClose: () => void;
  writes: ReturnType<typeof useLinkTypeWrites>;
}) {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.typesDeLien;
  const D = T.removeDialog;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    if (field === null) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.remove(field.key);
      onClose();
      notify({ message: field.builtin ? C.resetDone(field.key) : C.removed(field.key) });
    } catch (error) {
      setFailure(C.removeFailed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const builtin = field?.builtin === true && field.modified;
  return (
    <RemoveDialog
      open={field !== null}
      title={field !== null ? D.title(field.key, builtin) : ''}
      impact={
        field !== null ? (
          <ImpactPreview title={C.impactTitle}>
            <p>{T.impact.remove(field.key, builtin)}</p>
            <p className="ath-admin__impact-note">{T.impact.note}</p>
          </ImpactPreview>
        ) : (
          <span />
        )
      }
      pending={pending}
      failure={failure}
      cancelLabel={C.cancel}
      confirmLabel={C.removeConfirm}
      removingLabel={C.removing}
      onClose={onClose}
      onConfirm={() => void submit()}
    />
  );
}

// ————————————————————————————————————————————————————————————————————————————
// Règles de couverture (`/admin/regles-de-couverture`)

export function ReglesDeCouvertureView() {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.reglesDeCouverture;
  const rules = useCoverageRules();
  const writes = useCoverageRuleWrites(rules.reload);
  const linkTypes = useLinkTypes();

  const [createOpen, setCreateOpen] = useState(false);
  const [editFor, setEditFor] = useState<CoverageRuleView | null>(null);
  const [removeFor, setRemoveFor] = useState<CoverageRuleView | null>(null);

  const list = rules.state.status === 'ready' ? rules.state.value : null;
  const links = linkTypes.state.status === 'ready' ? linkTypes.state.value : [];

  const columns = useMemo<TableColumn<CoverageRuleView>[]>(
    () => [
      {
        id: 'key',
        header: T.table.key,
        accessor: (r) => r.key,
        cell: (r) => <span className="ath-admin__mono">{r.key}</span>,
      },
      { id: 'name', header: T.table.name, accessor: (r) => r.name },
      {
        id: 'from',
        header: T.table.fromTracker,
        accessor: (r) => r.fromTracker,
        cell: (r) => <span className="ath-admin__mono">{r.fromTracker}</span>,
      },
      {
        id: 'link',
        header: T.table.linkType,
        accessor: (r) => r.linkType,
        cell: (r) => <span className="ath-admin__mono">{r.linkType}</span>,
      },
      {
        id: 'direction',
        header: T.table.direction,
        accessor: (r) => (T.directions as Record<string, string>)[r.direction] ?? r.direction,
        cell: (r) => (T.directions as Record<string, string>)[r.direction] ?? r.direction,
        width: 'sm',
      },
      { id: 'min', header: T.table.minCount, accessor: (r) => r.minCount, width: 'xs' },
      {
        id: 'threshold',
        header: T.table.threshold,
        accessor: (r) =>
          `${r.threshold.target} %${r.threshold.warning !== null ? ` / ${r.threshold.warning} %` : ''}`,
        width: 'sm',
      },
      {
        id: 'actions',
        header: T.table.actions,
        accessor: (r) => r.key,
        width: 'xs',
        sortable: false,
        cell: (r) => (
          <span
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
            }}
          >
            <MenuButton
              iconOnly
              icon="more"
              variant="ghost"
              size="sm"
              label={`${C.edit} / ${C.remove} ${r.key}`}
              menuLabel={`${C.edit} / ${C.remove} ${r.key}`}
              items={[
                { id: 'edit', label: C.editLabel(r.key) },
                { id: 'remove', label: C.removeLabel(r.key) },
              ]}
              onAction={(a) => {
                if (a === 'edit') setEditFor(r);
                else setRemoveFor(r);
              }}
            />
          </span>
        ),
      },
    ],
    [T, C],
  );

  const messages: TableMessages = C.tableMessages;

  return (
    <SectionShell
      titleId="ath-admin-l67-coverage-title"
      title={T.title}
      intro={T.intro}
      state={rules.state}
      reload={rules.reload}
      loadingLabel={C.loading}
      errorTitle={C.loadErrorTitle}
      retryLabel={C.retry}
    >
      <div className="ath-admin__toolbar">
        <Button variant="primary" size="sm" onPress={() => setCreateOpen(true)}>
          {T.add}
        </Button>
        {list !== null ? <span className="ath-admin__muted">{T.count(list.length)}</span> : null}
      </div>
      {list === null || list.length === 0 ? (
        <p className="ath-admin__muted">{T.empty}</p>
      ) : (
        <Table
          label={T.table.tableLabel}
          columns={columns}
          rows={list}
          getRowId={(r) => r.key}
          getRowLabel={(r) => r.name}
          messages={messages}
        />
      )}
      <CoverageDialog
        open={createOpen}
        editing={null}
        linkTypes={links}
        existingKeys={list?.map((x) => x.key) ?? []}
        onClose={() => setCreateOpen(false)}
        onSubmit={(body) => writes.create(body)}
        toast={(key) => notify({ message: C.created(key) })}
      />
      <CoverageDialog
        open={editFor !== null}
        editing={editFor}
        linkTypes={links}
        existingKeys={[]}
        onClose={() => setEditFor(null)}
        onSubmit={(body) => writes.update(editFor!.key, body)}
        toast={(key) => notify({ message: C.updated(key) })}
      />
      <RemoveRuleDialog field={removeFor} onClose={() => setRemoveFor(null)} writes={writes} />
    </SectionShell>
  );
}

/** La fenêtre de création / modification d'une règle de couverture, aperçu d'impact avant « Valider ». */
function CoverageDialog({
  open,
  editing,
  linkTypes,
  existingKeys,
  onClose,
  onSubmit,
  toast,
}: {
  open: boolean;
  editing: CoverageRuleView | null;
  linkTypes: LinkTypeView[];
  existingKeys: string[];
  onClose: () => void;
  onSubmit: (body: Record<string, unknown>) => Promise<unknown>;
  toast: (key: string) => void;
}) {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.reglesDeCouverture;
  const D = T.dialog;
  const isCreate = editing === null;
  const [draft, setDraft] = useState<CoverageRuleDraft>(emptyCoverageRuleDraft());
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (open && openedFor !== (editing?.key ?? '__create__')) {
    setOpenedFor(editing?.key ?? '__create__');
    setDraft(editing !== null ? coverageRuleDraftOf(editing) : emptyCoverageRuleDraft());
    setFailure(null);
  }

  const body = coverageRuleBodyOf(draft, isCreate, existingKeys);
  const minCount = Number(draft.minCount.trim()) || 1;
  const target = Number(draft.target.trim()) || 100;

  const submit = async () => {
    if (body === null) {
      setFailure(C.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await onSubmit(body);
      onClose();
      toast((body['key'] as string) ?? editing?.key ?? '');
    } catch (error) {
      setFailure(C.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="md"
      title={isCreate ? D.createTitle : D.editTitle(editing!.key)}
      closeLabel={C.cancel}
      footer={(close) => dialogFooter(close, pending, body === null, C, () => void submit())}
    >
      <div className="ath-form">
        {isCreate ? (
          <TextField
            label={D.key}
            hint={D.keyHint}
            mono
            value={draft.key}
            maxLength={40}
            onChange={(key) => setDraft((d) => ({ ...d, key }))}
          />
        ) : (
          <TextField label={D.key} mono value={draft.key} isReadOnly />
        )}
        <TextField
          label={D.name}
          value={draft.name}
          maxLength={200}
          onChange={(name) => setDraft((d) => ({ ...d, name }))}
        />
        <div className="ath-admin__toolbar">
          <TextField
            label={D.fromTracker}
            mono
            value={draft.fromTracker}
            maxLength={10}
            onChange={(fromTracker) =>
              setDraft((d) => ({ ...d, fromTracker: fromTracker.toUpperCase() }))
            }
          />
          <Select
            label={D.linkType}
            options={[
              { id: '', label: D.linkNone },
              ...linkTypes.map((x) => ({ id: x.key, label: `${x.outwardLabel} (${x.key})` })),
            ]}
            value={draft.linkType}
            onChange={(linkType) => setDraft((d) => ({ ...d, linkType }))}
          />
          <Select
            label={D.direction}
            options={COVERAGE_DIRECTIONS.map((x) => ({ id: x, label: T.directions[x] ?? x }))}
            value={draft.direction}
            onChange={(direction) => setDraft((d) => ({ ...d, direction }))}
          />
        </div>
        <div className="ath-admin__toolbar">
          <TextField
            label={D.minCount}
            mono
            value={draft.minCount}
            maxLength={3}
            onChange={(minCount) => setDraft((d) => ({ ...d, minCount }))}
          />
          <TextField
            label={D.target}
            mono
            value={draft.target}
            maxLength={3}
            onChange={(target) => setDraft((d) => ({ ...d, target }))}
          />
          <TextField
            label={D.warning}
            hint={D.warningHint}
            mono
            value={draft.warning}
            maxLength={3}
            onChange={(warning) => setDraft((d) => ({ ...d, warning }))}
          />
        </div>
        <TextField
          label={D.statuses}
          mono
          value={draft.statuses}
          onChange={(statuses) => setDraft((d) => ({ ...d, statuses }))}
        />
        <ImpactPreview title={C.impactTitle}>
          {body !== null ? (
            <>
              <p>
                {isCreate
                  ? T.impact.create(
                      draft.key.trim(),
                      draft.fromTracker.trim(),
                      draft.linkType.trim(),
                      minCount,
                      target,
                    )
                  : T.impact.update(
                      draft.key.trim(),
                      draft.fromTracker.trim(),
                      draft.linkType.trim(),
                      minCount,
                      target,
                    )}
              </p>
              <p className="ath-admin__impact-note">{T.impact.note}</p>
              <p className="ath-admin__impact-note">{C.impactClientNote}</p>
            </>
          ) : (
            <p className="ath-admin__impact-note">{C.impactPending}</p>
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

/** `DELETE /v1/coverage-rules/:key` : suppression d'une règle de l'organisation. */
function RemoveRuleDialog({
  field,
  onClose,
  writes,
}: {
  field: CoverageRuleView | null;
  onClose: () => void;
  writes: ReturnType<typeof useCoverageRuleWrites>;
}) {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.reglesDeCouverture;
  const D = T.removeDialog;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    if (field === null) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.remove(field.key);
      onClose();
      notify({ message: C.removed(field.key) });
    } catch (error) {
      setFailure(C.removeFailed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <RemoveDialog
      open={field !== null}
      title={field !== null ? D.title(field.key) : ''}
      impact={
        field !== null ? (
          <ImpactPreview title={C.impactTitle}>
            <p>{T.impact.remove(field.key)}</p>
            <p className="ath-admin__impact-note">{T.impact.note}</p>
          </ImpactPreview>
        ) : (
          <span />
        )
      }
      pending={pending}
      failure={failure}
      cancelLabel={C.cancel}
      confirmLabel={C.removeConfirm}
      removingLabel={C.removing}
      onClose={onClose}
      onConfirm={() => void submit()}
    />
  );
}

// ————————————————————————————————————————————————————————————————————————————
// Champs partagés de l'organisation (`/admin/champs-partages`)

export function ChampsPartagesOrgView() {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.champsPartages;
  const shared = useOrgSharedFields();
  const writes = useOrgSharedFieldWrites(shared.reload);
  const types = useFieldTypes();

  const [createOpen, setCreateOpen] = useState(false);
  const [editFor, setEditFor] = useState<SharedFieldView | null>(null);
  const [removeFor, setRemoveFor] = useState<SharedFieldView | null>(null);

  const list =
    shared.state.status === 'ready'
      ? shared.state.value.filter((f) => f.scope === 'organization')
      : null;
  const fieldTypes = types.state.status === 'ready' ? types.state.value : [];

  const columns = useMemo<TableColumn<SharedFieldView>[]>(
    () => [
      {
        id: 'key',
        header: T.table.key,
        accessor: (r) => r.key,
        cell: (r) => <span className="ath-admin__mono">{r.key}</span>,
      },
      { id: 'label', header: T.table.label, accessor: (r) => r.label },
      {
        id: 'type',
        header: T.table.type,
        accessor: (r) => r.type,
        cell: (r) => <span className="ath-admin__mono">{r.type}</span>,
      },
      {
        id: 'values',
        header: T.table.values,
        accessor: (r) =>
          Array.isArray(r.config['options']) ? (r.config['options'] as string[]).join(', ') : '—',
      },
      {
        id: 'actions',
        header: T.table.actions,
        accessor: (r) => r.key,
        width: 'xs',
        sortable: false,
        cell: (r) => (
          <span
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
            }}
          >
            <MenuButton
              iconOnly
              icon="more"
              variant="ghost"
              size="sm"
              label={`${C.edit} / ${C.remove} ${r.key}`}
              menuLabel={`${C.edit} / ${C.remove} ${r.key}`}
              items={[
                { id: 'edit', label: C.editLabel(r.key) },
                { id: 'remove', label: C.removeLabel(r.key) },
              ]}
              onAction={(a) => {
                if (a === 'edit') setEditFor(r);
                else setRemoveFor(r);
              }}
            />
          </span>
        ),
      },
    ],
    [T, C],
  );

  const messages: TableMessages = C.tableMessages;

  return (
    <SectionShell
      titleId="ath-admin-l67-shared-title"
      title={T.title}
      intro={T.intro}
      state={shared.state}
      reload={shared.reload}
      loadingLabel={C.loading}
      errorTitle={C.loadErrorTitle}
      retryLabel={C.retry}
    >
      <div className="ath-admin__toolbar">
        <Button variant="primary" size="sm" onPress={() => setCreateOpen(true)}>
          {T.add}
        </Button>
        {list !== null ? <span className="ath-admin__muted">{T.count(list.length)}</span> : null}
      </div>
      {list === null || list.length === 0 ? (
        <p className="ath-admin__muted">{T.empty}</p>
      ) : (
        <Table
          label={T.table.tableLabel}
          columns={columns}
          rows={list}
          getRowId={(r) => r.key}
          getRowLabel={(r) => r.label}
          messages={messages}
        />
      )}
      <SharedFieldDialog
        open={createOpen}
        editing={null}
        knownTypes={fieldTypes}
        existingKeys={list?.map((x) => x.key) ?? []}
        onClose={() => setCreateOpen(false)}
        onSubmit={(key, body) => writes.upsert(key, body)}
        toast={(key) => notify({ message: C.created(key) })}
      />
      <SharedFieldDialog
        open={editFor !== null}
        editing={editFor}
        knownTypes={fieldTypes}
        existingKeys={[]}
        onClose={() => setEditFor(null)}
        onSubmit={(key, body) => writes.upsert(key, body)}
        toast={(key) => notify({ message: C.updated(key) })}
      />
      <RemoveSharedDialog field={removeFor} onClose={() => setRemoveFor(null)} writes={writes} />
    </SectionShell>
  );
}

/** La fenêtre de création / modification d'un champ partagé de l'organisation, aperçu d'impact avant « Valider ». */
function SharedFieldDialog({
  open,
  editing,
  knownTypes,
  existingKeys,
  onClose,
  onSubmit,
  toast,
}: {
  open: boolean;
  editing: SharedFieldView | null;
  knownTypes: string[];
  existingKeys: string[];
  onClose: () => void;
  onSubmit: (
    key: string,
    body: { label: string; type: string; config: Record<string, unknown> },
  ) => Promise<void>;
  toast: (key: string) => void;
}) {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.champsPartages;
  const D = T.dialog;
  const isCreate = editing === null;
  const [key, setKey] = useState('');
  const [form, setForm] = useState({ label: '', type: 'text', options: '' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (open && openedFor !== (editing?.key ?? '__create__')) {
    setOpenedFor(editing?.key ?? '__create__');
    setKey(editing?.key ?? '');
    setForm({
      label: editing?.label ?? '',
      type: editing?.type ?? 'text',
      options: Array.isArray(editing?.config['options'])
        ? (editing!.config['options'] as string[]).join(', ')
        : '',
    });
    setFailure(null);
  }

  const keyValid = isCreate
    ? SHARED_FIELD_KEY_RE.test(key.trim()) && !existingKeys.includes(key.trim())
    : true;
  const body = keyValid ? sharedFieldBodyOf(form, knownTypes) : null;
  const diff = body === null ? null : diffSharedField(editing, form, key.trim());
  const changed =
    diff !== null &&
    (diff.label !== null ||
      diff.type !== null ||
      optionsListOf(form.options).join(',') !==
        (Array.isArray(editing?.config['options'])
          ? (editing!.config['options'] as string[]).join(',')
          : ''));

  const submit = async () => {
    if (body === null || !keyValid) {
      setFailure(C.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await onSubmit(key.trim(), body);
      onClose();
      toast(key.trim());
    } catch (error) {
      setFailure(C.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="sm"
      title={isCreate ? D.createTitle : D.editTitle(editing!.key)}
      closeLabel={C.cancel}
      footer={(close) =>
        dialogFooter(close, pending, body === null || !keyValid, C, () => void submit())
      }
    >
      <div className="ath-form">
        {isCreate ? (
          <TextField
            label={D.key}
            hint={D.keyHint}
            mono
            value={key}
            maxLength={40}
            onChange={setKey}
          />
        ) : (
          <TextField label={D.key} mono value={key} isReadOnly />
        )}
        <TextField
          label={D.label}
          value={form.label}
          maxLength={100}
          onChange={(label) => setForm((f) => ({ ...f, label }))}
        />
        <Select
          label={D.type}
          options={knownTypes.map((x) => ({ id: x, label: x }))}
          value={form.type}
          onChange={(type) => setForm((f) => ({ ...f, type }))}
        />
        <TextField
          label={D.options}
          hint={D.optionsHint}
          value={form.options}
          onChange={(options) => setForm((f) => ({ ...f, options }))}
        />
        <ImpactPreview title={C.impactTitle}>
          {body !== null ? (
            <>
              {isCreate ? (
                <p>{T.impact.create(key.trim(), form.label.trim(), form.type.trim())}</p>
              ) : changed && diff !== null ? (
                <>
                  {diff.label !== null ? (
                    <p>{T.impact.changeLabel(diff.label.from, diff.label.to)}</p>
                  ) : null}
                  {diff.type !== null ? (
                    <p>{T.impact.changeType(diff.type.from, diff.type.to)}</p>
                  ) : null}
                  {optionsListOf(form.options).length > 0 ? (
                    <p>{T.impact.changeOptions(optionsListOf(form.options).join(', '))}</p>
                  ) : null}
                </>
              ) : (
                <p className="ath-admin__impact-note">{C.impactNone}</p>
              )}
              <p className="ath-admin__impact-note">{T.impact.note}</p>
              <p className="ath-admin__impact-note">{C.impactClientNote}</p>
            </>
          ) : (
            <p className="ath-admin__impact-note">{C.impactPending}</p>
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

/** `DELETE /v1/shared-fields/:key` : suppression d'un champ partagé de l'organisation. */
function RemoveSharedDialog({
  field,
  onClose,
  writes,
}: {
  field: SharedFieldView | null;
  onClose: () => void;
  writes: ReturnType<typeof useOrgSharedFieldWrites>;
}) {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.champsPartages;
  const D = T.removeDialog;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    if (field === null) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.remove(field.key);
      onClose();
      notify({ message: C.removed(field.key) });
    } catch (error) {
      setFailure(C.removeFailed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <RemoveDialog
      open={field !== null}
      title={field !== null ? D.title(field.key) : ''}
      impact={
        field !== null ? (
          <ImpactPreview title={C.impactTitle}>
            <p>{T.impact.remove(field.key)}</p>
            <p className="ath-admin__impact-note">{T.impact.note}</p>
          </ImpactPreview>
        ) : (
          <span />
        )
      }
      pending={pending}
      failure={failure}
      cancelLabel={C.cancel}
      confirmLabel={C.removeConfirm}
      removingLabel={C.removing}
      onClose={onClose}
      onConfirm={() => void submit()}
    />
  );
}
