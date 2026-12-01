import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Button,
  Checkbox,
  MenuButton,
  Modal,
  Select,
  Table,
  TextArea,
  TextField,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { api } from '@athena/web-core';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { readableOf } from '../settings/use-settings';
import { useProjects } from '../inbox/use-inbox';
import {
  emptyProjectTemplateDraft,
  emptyTrackerTemplateDraft,
  nextVersionOf,
  projectTemplateCreateBodyOf,
  projectTemplateUpdateBodyOf,
  publishBodyOf,
  trackerTemplateCreateBodyOf,
  trackerTemplateUpdateBodyOf,
  type ProjectTemplateDraft,
  type ProjectTemplateView,
  type ResolvedTemplateView,
  type TemplateTrackerView,
  type TemplateVersionView,
  type TrackerTemplateDraft,
  type TrackerTemplateView,
  type UpgradeReportView,
} from './l67-model';
import {
  useProjectTrackers,
  useProjectTemplates,
  useProjectTemplateOps,
  useTemplateStatus,
  useTemplateUpgrade,
  useTrackerTemplates,
  useTrackerTemplateWrites,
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
 * Les deux sections de gabarits livrées en L67 (`/admin/:s`, phase J) : gabarits de tracker
 * (`/admin/gabarits-de-tracker`) et gabarits de projet versionnés (`/admin/gabarits-de-projet`) — publication
 * (`POST …/:key/publish`), export YAML (`GET …/:key/export`), import YAML (`POST …/import`), aperçu de la
 * version résolue (`GET …/:key/resolved`) et montée de version d'un projet rattaché
 * (`GET/POST /v1/projects/:p/template…`, `?projet=` dans l'adresse).
 *
 * Règle de la phase J : aperçu d'impact avant « Valider » dans chaque fenêtre — calculé côté client pour les
 * écritures CRUD (B-19, B-23), fourni par l'API pour la montée de version (`…/upgrade-preview` affiché avant
 * « Appliquer »).
 */

// ————————————————————————————————————————————————————————————————————————————
// Gabarits de tracker (`/admin/gabarits-de-tracker`)

export function GabaritsDeTrackerView() {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.gabaritsDeTracker;
  const templates = useTrackerTemplates();
  const writes = useTrackerTemplateWrites(templates.reload);
  const projects = useProjects(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [editFor, setEditFor] = useState<TrackerTemplateView | null>(null);
  const [removeFor, setRemoveFor] = useState<TrackerTemplateView | null>(null);

  const list = templates.state.status === 'ready' ? templates.state.value : null;
  const projectOptions = projects.state.status === 'ready' ? projects.state.value : [];

  const columns = useMemo<TableColumn<TrackerTemplateView>[]>(
    () => [
      {
        id: 'key',
        header: T.table.key,
        accessor: (r) => r.key,
        cell: (r) => <span className="ath-admin__mono">{r.key}</span>,
      },
      { id: 'name', header: T.table.name, accessor: (r) => r.name },
      {
        id: 'tracker',
        header: T.table.tracker,
        accessor: (r) => r.tracker?.key ?? '—',
        cell: (r) => <span className="ath-admin__mono">{r.tracker?.key ?? '—'}</span>,
      },
      {
        id: 'fields',
        header: T.table.fields,
        accessor: (r) => r.tracker?.fields.length ?? 0,
        width: 'xs',
      },
      {
        id: 'statuses',
        header: T.table.statuses,
        accessor: (r) => r.tracker?.statuses.length ?? 0,
        width: 'xs',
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
      titleId="ath-admin-l67-ttitle"
      title={T.title}
      intro={T.intro}
      state={templates.state}
      reload={templates.reload}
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
      <TrackerTemplateDialog
        open={createOpen}
        editing={null}
        projectOptions={projectOptions}
        existingKeys={list?.map((x) => x.key) ?? []}
        onClose={() => setCreateOpen(false)}
        onSubmit={(body) => writes.create(body)}
        toast={(key) => notify({ message: C.created(key) })}
      />
      <TrackerTemplateDialog
        open={editFor !== null}
        editing={editFor}
        projectOptions={projectOptions}
        existingKeys={[]}
        onClose={() => setEditFor(null)}
        onSubmit={async (body, editingKey) => {
          // si un autre tracker de projet est choisi, le charger en entier (`GET …/trackers/:t`) pour le renvoyer
          const fromTracker = (body as { fromTracker?: { project: string; tracker: string } })
            .fromTracker;
          if (fromTracker !== undefined) {
            const def = await api<unknown>(
              'GET',
              `/v1/projects/${encodeURIComponent(fromTracker.project)}/trackers/${encodeURIComponent(fromTracker.tracker)}`,
            );
            const {
              key: _k,
              name,
              ...rest
            } = def as Record<string, unknown> & { key: string; name: string };
            const tracker = { key: _k, name, ...rest };
            const upd = trackerTemplateUpdateBodyOf(
              (body as { name: string }).name,
              (body as { description?: string }).description ?? '',
              tracker as unknown as TemplateTrackerView,
            );
            if (upd === null) throw new Error('Tracker illisible');
            await writes.update(editingKey!, upd);
            return;
          }
          await writes.update(editingKey!, body);
        }}
        toast={(key) => notify({ message: C.updated(key) })}
      />
      <RemoveTrackerTemplateDialog
        field={removeFor}
        onClose={() => setRemoveFor(null)}
        writes={writes}
      />
    </SectionShell>
  );
}

/** La fenêtre de création / modification d'un gabarit de tracker, aperçu d'impact avant « Valider ». */
function TrackerTemplateDialog({
  open,
  editing,
  projectOptions,
  existingKeys,
  onClose,
  onSubmit,
  toast,
}: {
  open: boolean;
  editing: TrackerTemplateView | null;
  projectOptions: Array<{ key: string; name: string }>;
  existingKeys: string[];
  onClose: () => void;
  onSubmit: (body: Record<string, unknown>, editingKey?: string) => Promise<unknown>;
  toast: (key: string) => void;
}) {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.gabaritsDeTracker;
  const D = T.dialog;
  const isCreate = editing === null;
  const [draft, setDraft] = useState<TrackerTemplateDraft>(emptyTrackerTemplateDraft());
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const trackers = useProjectTrackers(draft.fromProject === '' ? null : draft.fromProject, open);
  const trackerOptions = trackers.state.status === 'ready' ? trackers.state.value : [];

  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (open && openedFor !== (editing?.key ?? '__create__')) {
    setOpenedFor(editing?.key ?? '__create__');
    setDraft(
      editing !== null
        ? {
            key: editing.key,
            name: editing.name,
            description: editing.description,
            fromProject: '',
            fromTracker: '',
          }
        : emptyTrackerTemplateDraft(),
    );
    setFailure(null);
  }

  // en modification, un choix de tracker remplace le tracker repris ; sinon le tracker actuel est renvoyé tel quel
  const body = isCreate
    ? trackerTemplateCreateBodyOf(draft, existingKeys)
    : draft.fromTracker !== ''
      ? trackerTemplateUpdateBodyOf(draft.name, draft.description, null) === null
        ? null
        : {
            name: draft.name,
            ...(draft.description.trim() !== '' ? { description: draft.description.trim() } : {}),
            fromTracker: { project: draft.fromProject, tracker: draft.fromTracker },
          }
      : trackerTemplateUpdateBodyOf(draft.name, draft.description, editing?.tracker ?? null);
  const impactTracker = isCreate ? draft.fromTracker.trim() : (editing?.tracker?.key ?? '');

  const submit = async () => {
    if (body === null) {
      setFailure(C.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await onSubmit(body, editing?.key);
      onClose();
      toast(isCreate ? (body as { key: string }).key : (editing?.key ?? ''));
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
          label={D.project}
          options={[
            { id: '', label: D.projectNone },
            ...projectOptions.map((p) => ({ id: p.key, label: `${p.name} (${p.key})` })),
          ]}
          value={draft.fromProject}
          onChange={(fromProject) => setDraft((d) => ({ ...d, fromProject, fromTracker: '' }))}
        />
        <Select
          label={D.tracker}
          options={[
            { id: '', label: D.trackerNone },
            ...trackerOptions.map((x) => ({ id: x.key, label: `${x.name} (${x.key})` })),
          ]}
          value={draft.fromTracker}
          onChange={(fromTracker) => setDraft((d) => ({ ...d, fromTracker }))}
        />
        <p className="ath-admin__muted">
          {isCreate ? D.source : editing?.tracker ? `${D.source} : ${editing.tracker.key}` : ''}
        </p>
        <ImpactPreview title={C.impactTitle}>
          {body !== null ? (
            <>
              <p>
                {isCreate
                  ? T.impact.create(draft.key.trim(), impactTracker)
                  : T.impact.update(
                      draft.key.trim(),
                      draft.fromTracker !== '' ? draft.fromTracker.trim() : '',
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

/** `DELETE /v1/tracker-templates/:key` : suppression, ou rétablissement d'un gabarit livré modifié. */
function RemoveTrackerTemplateDialog({
  field,
  onClose,
  writes,
}: {
  field: TrackerTemplateView | null;
  onClose: () => void;
  writes: ReturnType<typeof useTrackerTemplateWrites>;
}) {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.gabaritsDeTracker;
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
// Gabarits de projet versionnés (`/admin/gabarits-de-projet`)

export function GabaritsDeProjetView() {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.gabaritsDeProjet;
  const [params, setParams] = useSearchParams();
  const templates = useProjectTemplates();
  const ops = useProjectTemplateOps(templates.reload);
  const trackerTemplates = useTrackerTemplates();

  const [createOpen, setCreateOpen] = useState(false);
  const [editFor, setEditFor] = useState<ProjectTemplateView | null>(null);
  const [removeFor, setRemoveFor] = useState<ProjectTemplateView | null>(null);
  const [publishFor, setPublishFor] = useState<ProjectTemplateView | null>(null);
  const [versionsFor, setVersionsFor] = useState<ProjectTemplateView | null>(null);
  const [resolvedFor, setResolvedFor] = useState<ProjectTemplateView | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const list = templates.state.status === 'ready' ? templates.state.value : null;
  const tts = trackerTemplates.state.status === 'ready' ? trackerTemplates.state.value : [];

  const columns = useMemo<TableColumn<ProjectTemplateView>[]>(
    () => [
      {
        id: 'key',
        header: T.table.key,
        accessor: (r) => r.key,
        cell: (r) => <span className="ath-admin__mono">{r.key}</span>,
      },
      { id: 'name', header: T.table.name, accessor: (r) => r.name },
      { id: 'trackers', header: T.table.trackers, accessor: (r) => r.trackers.length, width: 'xs' },
      {
        id: 'version',
        header: T.table.version,
        accessor: (r) => r.version ?? '—',
        cell: (r) => <span className="ath-admin__mono">{r.version ?? '—'}</span>,
        width: 'sm',
      },
      {
        id: 'status',
        header: T.table.status,
        accessor: (r) => (r.status === 'published' ? C.tags.published : C.tags.draft),
        cell: (r) => (r.status === 'published' ? C.tags.published : C.tags.draft),
        width: 'sm',
      },
      { id: 'versions', header: T.table.versions, accessor: (r) => r.versions.length, width: 'xs' },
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
              label={`${T.title} ${r.key}`}
              menuLabel={`${T.title} ${r.key}`}
              items={[
                { id: 'edit', label: T.menu.edit },
                { id: 'publish', label: T.menu.publish },
                { id: 'versions', label: T.menu.versions },
                { id: 'resolved', label: T.menu.resolved },
                { id: 'export', label: T.menu.export },
                { id: 'upgrade', label: T.menu.upgrade },
                { id: 'remove', label: r.builtin && r.modified ? T.menu.reset : T.menu.remove },
              ]}
              onAction={(a) => {
                if (a === 'edit') setEditFor(r);
                else if (a === 'publish') setPublishFor(r);
                else if (a === 'versions') setVersionsFor(r);
                else if (a === 'resolved') setResolvedFor(r);
                else if (a === 'export') void exportOne(r);
                else if (a === 'upgrade')
                  setParams(
                    (prev) => {
                      const next = new URLSearchParams(prev);
                      next.set('projet', '');
                      return next;
                    },
                    { replace: true },
                  );
                else setRemoveFor(r);
              }}
            />
          </span>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ops` et `t` stables pour la langue courante
    [T, C, ops, templates.state],
  );

  const messages: TableMessages = C.tableMessages;

  const exportOne = async (tpl: ProjectTemplateView) => {
    try {
      const out = await ops.exportYaml(tpl.key);
      const blob = new Blob([out.yaml], { type: 'text/yaml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${tpl.key}.yaml`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      notify({ message: T.export.downloaded(tpl.key) });
    } catch (error) {
      notify({ message: T.export.failed(readableOf(error)) });
    }
  };

  return (
    <SectionShell
      titleId="ath-admin-l67-ptitle"
      title={T.title}
      intro={T.intro}
      state={templates.state}
      reload={templates.reload}
      loadingLabel={C.loading}
      errorTitle={C.loadErrorTitle}
      retryLabel={C.retry}
    >
      <div className="ath-admin__toolbar">
        <Button variant="primary" size="sm" onPress={() => setCreateOpen(true)}>
          {T.add}
        </Button>
        <Button variant="secondary" size="sm" onPress={() => setImportOpen(true)}>
          {T.importButton}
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
      <UpgradePanel initialProject={params.get('projet') ?? ''} />
      <ProjectTemplateDialog
        open={createOpen}
        editing={null}
        trackerTemplates={tts}
        existingKeys={list?.map((x) => x.key) ?? []}
        onClose={() => setCreateOpen(false)}
        onSubmit={(body) => ops.create(body)}
        toast={(key) => notify({ message: C.created(key) })}
      />
      <ProjectTemplateDialog
        open={editFor !== null}
        editing={editFor}
        trackerTemplates={tts}
        existingKeys={[]}
        onClose={() => setEditFor(null)}
        onSubmit={(body) => ops.update(editFor!.key, body)}
        toast={(key) => notify({ message: C.updated(key) })}
      />
      <PublishDialog field={publishFor} onClose={() => setPublishFor(null)} ops={ops} />
      <VersionsDialog field={versionsFor} onClose={() => setVersionsFor(null)} ops={ops} />
      <ResolvedDialog field={resolvedFor} onClose={() => setResolvedFor(null)} ops={ops} />
      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} ops={ops} />
      <RemoveProjectTemplateDialog field={removeFor} onClose={() => setRemoveFor(null)} ops={ops} />
    </SectionShell>
  );
}

/** La fenêtre de création / modification du brouillon d'un gabarit de projet, aperçu avant « Valider ». */
function ProjectTemplateDialog({
  open,
  editing,
  trackerTemplates,
  existingKeys,
  onClose,
  onSubmit,
  toast,
}: {
  open: boolean;
  editing: ProjectTemplateView | null;
  trackerTemplates: TrackerTemplateView[];
  existingKeys: string[];
  onClose: () => void;
  onSubmit: (body: Record<string, unknown>) => Promise<unknown>;
  toast: (key: string) => void;
}) {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.gabaritsDeProjet;
  const D = T.dialog;
  const isCreate = editing === null;
  const [draft, setDraft] = useState<ProjectTemplateDraft>(emptyProjectTemplateDraft());
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (open && openedFor !== (editing?.key ?? '__create__')) {
    setOpenedFor(editing?.key ?? '__create__');
    if (editing !== null) {
      const managed = new Set(
        trackerTemplates.map((x) => x.tracker?.key).filter((k): k is string => !!k),
      );
      setDraft({
        key: editing.key,
        name: editing.name,
        description: editing.description,
        trackerTemplates: trackerTemplates
          .filter(
            (x) => x.tracker !== null && editing.trackers.some((tr) => tr.key === x.tracker!.key),
          )
          .map((x) => x.key),
      });
      setName(editing.name);
      setDescription(editing.description);
      void managed;
    } else {
      setDraft(emptyProjectTemplateDraft());
      setName('');
      setDescription('');
    }
    setFailure(null);
  }

  const toggle = (key: string, selected: boolean) =>
    setDraft((d) => ({
      ...d,
      trackerTemplates: selected
        ? [...d.trackerTemplates, key]
        : d.trackerTemplates.filter((k) => k !== key),
    }));

  const body = isCreate
    ? projectTemplateCreateBodyOf({ ...draft, name }, existingKeys)
    : projectTemplateUpdateBodyOf(
        name,
        description,
        newTrackersOf(editing, trackerTemplates, draft.trackerTemplates),
      );
  const impactAdded =
    isCreate || editing === null
      ? []
      : draft.trackerTemplates.filter(
          (k) =>
            !editing.trackers.some(
              (tr) => trackerTemplates.find((x) => x.key === k)?.tracker?.key === tr.key,
            ),
        );
  const impactRemoved =
    isCreate || editing === null
      ? []
      : editing.trackers
          .filter(
            (tr) =>
              !draft.trackerTemplates.some(
                (k) => trackerTemplates.find((x) => x.key === k)?.tracker?.key === tr.key,
              ),
          )
          .map((tr) => tr.key);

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
      toast(isCreate ? (body as { key: string }).key : (editing?.key ?? ''));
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
        <TextField label={D.name} value={name} maxLength={200} onChange={setName} />
        <TextField
          label={D.description}
          value={description}
          maxLength={2000}
          onChange={setDescription}
        />
        <fieldset className="ath-admin__choices">
          <legend>{D.fromTemplates}</legend>
          {trackerTemplates.length === 0 ? (
            <p className="ath-admin__muted">{D.none}</p>
          ) : (
            trackerTemplates.map((tt) => (
              <Checkbox
                key={tt.key}
                isSelected={draft.trackerTemplates.includes(tt.key)}
                onChange={(selected) => toggle(tt.key, selected)}
              >
                {tt.name} ({tt.tracker?.key ?? tt.key})
              </Checkbox>
            ))
          )}
        </fieldset>
        <ImpactPreview title={C.impactTitle}>
          {body !== null ? (
            <>
              {isCreate ? (
                <p>{T.impact.create(draft.key.trim(), draft.trackerTemplates.join(', '))}</p>
              ) : (
                <p>
                  {T.impact.update(draft.key, impactAdded.join(', '), impactRemoved.join(', '))}
                </p>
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

/** Les trackers du brouillon après modification : ceux hors gabarits conservés, plus ceux des gabarits cochés. */
function newTrackersOf(
  editing: ProjectTemplateView | null,
  trackerTemplates: TrackerTemplateView[],
  selected: string[],
): TemplateTrackerView[] {
  if (editing === null) return [];
  const selectedTrackers = trackerTemplates
    .filter((x) => selected.includes(x.key) && x.tracker !== null)
    .map((x) => x.tracker!);
  const selectedKeys = new Set(selectedTrackers.map((x) => x.key));
  const kept = editing.trackers.filter(
    (tr) => !trackerTemplates.some((x) => x.tracker?.key === tr.key),
  );
  const out = [...kept, ...selectedTrackers];
  return out.filter(
    (tr, i) => !selectedKeys.has(tr.key) || out.findIndex((x) => x.key === tr.key) === i,
  );
}

/** `POST …/:key/publish` : publie une version immuable, aperçu avant « Valider ». */
function PublishDialog({
  field,
  onClose,
  ops,
}: {
  field: ProjectTemplateView | null;
  onClose: () => void;
  ops: ReturnType<typeof useProjectTemplateOps>;
}) {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.gabaritsDeProjet;
  const P = T.publish;
  const [version, setVersion] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const body = field !== null ? publishBodyOf(version) : null;
  const next = field !== null ? nextVersionOf(field.versions) : '';

  const submit = async () => {
    if (field === null || body === null) return;
    setPending(true);
    setFailure(null);
    try {
      const out = await ops.publish(field.key, body);
      onClose();
      notify({ message: P.published(field.key, out.version) });
    } catch (error) {
      setFailure(C.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={field !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="sm"
      title={field !== null ? P.title(field.key) : ''}
      closeLabel={C.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {C.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={body === null}
            onPress={() => void submit()}
          >
            {pending ? P.publishing : P.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <TextField
          label={P.version}
          hint={P.versionHint}
          mono
          value={version}
          maxLength={10}
          onChange={setVersion}
        />
        <ImpactPreview title={C.impactTitle}>
          {field !== null && body !== null ? (
            <>
              <p>{T.impact.publish(field.key, version.trim() === '' ? next : version.trim())}</p>
              <p className="ath-admin__impact-note">{P.next(next)}</p>
              <p className="ath-admin__impact-note">{T.impact.note}</p>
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

/** `GET …/:key/versions` : les versions publiées d'un gabarit. */
function VersionsDialog({
  field,
  onClose,
  ops,
}: {
  field: ProjectTemplateView | null;
  onClose: () => void;
  ops: ReturnType<typeof useProjectTemplateOps>;
}) {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.gabaritsDeProjet;
  const V = T.versions;
  const [state, setState] = useState<{
    status: 'loading' | 'error' | 'ready';
    versions: TemplateVersionView[];
    message?: string;
  }>({ status: 'loading', versions: [] });

  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  if (field !== null && loadedFor !== field.key) {
    setLoadedFor(field.key);
    setState({ status: 'loading', versions: [] });
    ops
      .versions(field.key)
      .then((versions) => setState({ status: 'ready', versions }))
      .catch((error: unknown) =>
        setState({ status: 'error', versions: [], message: readableOf(error) }),
      );
  }

  return (
    <Modal
      isOpen={field !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="sm"
      title={field !== null ? V.title(field.key) : ''}
      closeLabel={V.close}
      footer={(close) => (
        <Button variant="secondary" onPress={close}>
          {V.close}
        </Button>
      )}
    >
      {state.status === 'loading' ? (
        <p className="ath-admin__muted">{C.loading}</p>
      ) : state.status === 'error' ? (
        <p className="ath-form__error" role="alert">
          {state.message}
        </p>
      ) : state.versions.length === 0 ? (
        <p className="ath-admin__muted">{V.empty}</p>
      ) : (
        <Table
          label={field !== null ? V.title(field.key) : ''}
          columns={[
            {
              id: 'version',
              header: V.version,
              accessor: (r: TemplateVersionView) => r.version,
              cell: (r) => <span className="ath-admin__mono">{r.version}</span>,
            },
            { id: 'by', header: V.by, accessor: (r: TemplateVersionView) => r.publishedBy },
            { id: 'at', header: V.at, accessor: (r: TemplateVersionView) => r.publishedAt },
          ]}
          rows={state.versions}
          getRowId={(r) => r.version}
          getRowLabel={(r) => r.version}
          messages={C.tableMessages}
        />
      )}
    </Modal>
  );
}

/** `GET …/:key/resolved` : l'aperçu de la version résolue (héritage appliqué) d'un gabarit. */
function ResolvedDialog({
  field,
  onClose,
  ops,
}: {
  field: ProjectTemplateView | null;
  onClose: () => void;
  ops: ReturnType<typeof useProjectTemplateOps>;
}) {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.gabaritsDeProjet;
  const R = T.resolved;
  const [state, setState] = useState<{
    status: 'loading' | 'error' | 'ready';
    view: ResolvedTemplateView | null;
    message?: string;
  }>({ status: 'loading', view: null });

  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  if (field !== null && loadedFor !== field.key) {
    setLoadedFor(field.key);
    setState({ status: 'loading', view: null });
    ops
      .resolved(field.key)
      .then((view) => setState({ status: 'ready', view }))
      .catch((error: unknown) =>
        setState({ status: 'error', view: null, message: readableOf(error) }),
      );
  }

  return (
    <Modal
      isOpen={field !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="md"
      title={field !== null ? R.title(field.key) : ''}
      closeLabel={R.close}
      footer={(close) => (
        <Button variant="secondary" onPress={close}>
          {R.close}
        </Button>
      )}
    >
      <p className="ath-admin__muted">{R.intro}</p>
      {state.status === 'loading' ? (
        <p className="ath-admin__muted">{C.loading}</p>
      ) : state.status === 'error' ? (
        <p className="ath-form__error" role="alert">
          {state.message}
        </p>
      ) : state.view !== null ? (
        <>
          {state.view.parent !== null ? (
            <p>{R.parent(state.view.parent.key, state.view.parent.version)}</p>
          ) : (
            <p className="ath-admin__muted">{R.noParent}</p>
          )}
          <fieldset className="ath-admin__choices">
            <legend>{R.trackers}</legend>
            {state.view.trackers.map((tr) => (
              <div key={tr.key}>
                <span className="ath-admin__mono">{tr.key}</span> {tr.name}
              </div>
            ))}
          </fieldset>
        </>
      ) : null}
    </Modal>
  );
}

/** `POST /v1/project-templates/import` : importe un YAML, aperçu (taille) avant « Valider ». */
function ImportDialog({
  open,
  onClose,
  ops,
}: {
  open: boolean;
  onClose: () => void;
  ops: ReturnType<typeof useProjectTemplateOps>;
}) {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.gabaritsDeProjet;
  const I = T.import;
  const [yaml, setYaml] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const valid = yaml.trim().length >= 1 && yaml.length <= 2_000_000;

  const submit = async () => {
    if (!valid) {
      setFailure(C.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const out = await ops.importYaml(yaml);
      onClose();
      setYaml('');
      notify({ message: I.done(out.key, out.created) });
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
      title={I.title}
      closeLabel={C.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {C.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={!valid}
            onPress={() => void submit()}
          >
            {pending ? I.importing : I.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <TextArea label={I.yaml} hint={I.hint} mono value={yaml} rows={12} onChange={setYaml} />
        <ImpactPreview title={C.impactTitle}>
          {valid ? (
            <>
              <p>{I.impact(yaml)}</p>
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

/** `DELETE /v1/project-templates/:key` : suppression, ou rétablissement d'un gabarit livré modifié. */
function RemoveProjectTemplateDialog({
  field,
  onClose,
  ops,
}: {
  field: ProjectTemplateView | null;
  onClose: () => void;
  ops: ReturnType<typeof useProjectTemplateOps>;
}) {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.gabaritsDeProjet;
  const D = T.removeDialog;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    if (field === null) return;
    setPending(true);
    setFailure(null);
    try {
      await ops.remove(field.key);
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

/** La montée de version d'un projet rattaché à un gabarit (`?projet=`), aperçu d'impact (API) avant application. */
function UpgradePanel({ initialProject }: { initialProject: string }) {
  const t = useT();
  const C = useL67Common();
  const T = t.admin.l67.gabaritsDeProjet;
  const U = T.upgrade;
  const [params, setParams] = useSearchParams();
  const projects = useProjects(true);
  const project = params.get('projet') ?? initialProject;
  const status = useTemplateStatus(project === '' ? null : project, project !== '');
  const upgrade = useTemplateUpgrade();

  const [report, setReport] = useState<UpgradeReportView | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const projectOptions = projects.state.status === 'ready' ? projects.state.value : [];
  const st = status.state.status === 'ready' ? status.state.value : null;

  if (project === '' && initialProject !== '') {
    // conserve le paramètre d'adresse comme source initiale
  }

  const preview = async () => {
    if (project === '') return;
    setPending(true);
    setFailure(null);
    try {
      setReport(await upgrade.preview(project));
    } catch (error) {
      setFailure(readableOf(error));
      setReport(null);
    } finally {
      setPending(false);
    }
  };

  const apply = async () => {
    if (project === '' || report === null) return;
    setPending(true);
    setFailure(null);
    try {
      const out = await upgrade.apply(project);
      setReport(null);
      status.reload();
      notify({ message: U.applied(out.to) });
    } catch (error) {
      setFailure(readableOf(error));
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="ath-admin__panel" aria-labelledby="ath-admin-l67-upgrade-title">
      <h3 className="ath-admin__subsection" id="ath-admin-l67-upgrade-title">
        {U.title}
      </h3>
      <Select
        label={U.project}
        options={[
          { id: '', label: U.projectNone },
          ...projectOptions.map((p) => ({ id: p.key, label: `${p.name} (${p.key})` })),
        ]}
        value={project}
        onChange={(value) =>
          setParams(
            (prev) => {
              const next = new URLSearchParams(prev);
              if (value === '') next.delete('projet');
              else next.set('projet', value);
              return next;
            },
            { replace: true },
          )
        }
      />
      {project === '' ? null : status.state.status === 'loading' ? (
        <p className="ath-admin__muted">{C.loading}</p>
      ) : status.state.status === 'error' ? (
        <p className="ath-form__error" role="alert">
          {status.state.message}
        </p>
      ) : st === null || st.templateKey === null ? (
        <p className="ath-admin__muted">{U.none}</p>
      ) : (
        <div className="ath-admin__toolbar">
          <p>{U.current(st.templateKey, st.version)}</p>
          {st.latest !== null ? <p>{U.latest(st.latest)}</p> : null}
          {st.driftTotal > 0 ? <p className="ath-admin__muted">{U.drift(st.driftTotal)}</p> : null}
          {st.upgradable ? (
            <Button
              variant="primary"
              size="sm"
              isPending={pending && report === null}
              onPress={() => void preview()}
            >
              {U.preview}
            </Button>
          ) : (
            <p className="ath-admin__muted">{U.upToDate}</p>
          )}
        </div>
      )}
      {failure !== null ? (
        <p className="ath-form__error" role="alert">
          {failure}
        </p>
      ) : null}
      <Modal
        isOpen={report !== null}
        onOpenChange={(next) => {
          if (!next) {
            setReport(null);
            setFailure(null);
          }
        }}
        size="md"
        title={report !== null ? U.reportTitle(report.from ?? '—', report.to) : ''}
        closeLabel={C.cancel}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {C.cancel}
            </Button>
            <Button
              variant="danger"
              isPending={pending}
              isDisabled={report !== null && report.blockers.length > 0}
              onPress={() => void apply()}
            >
              {pending ? U.applying : U.apply}
            </Button>
          </>
        )}
      >
        {report !== null ? (
          <div className="ath-admin__stack">
            <p>{U.summary(report.changedTrackers, report.itemsConcerned)}</p>
            {report.blockers.length > 0 ? (
              <div role="alert">
                <h4 className="ath-admin__subsection">{U.blockers}</h4>
                <ul className="ath-admin__impact-list">
                  {report.blockers.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {report.warnings.length > 0 ? (
              <>
                <h4 className="ath-admin__subsection">{U.warnings}</h4>
                <ul className="ath-admin__impact-list">
                  {report.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {report.trackers
              .filter((x) => x.action !== 'unchanged')
              .map((tr) => (
                <div key={tr.key}>
                  <span className="ath-admin__mono">{tr.key}</span> ({tr.action})
                  <ul className="ath-admin__impact-list">
                    {tr.fieldsAdded.length > 0 ? (
                      <li className="ath-admin__mono">{tr.fieldsAdded.join(', ')}</li>
                    ) : null}
                    {tr.statusesAdded.length > 0 ? (
                      <li className="ath-admin__mono">{tr.statusesAdded.join(', ')}</li>
                    ) : null}
                    {tr.statusesRemoved.map((s) => (
                      <li key={s.key} className="ath-admin__mono">
                        {s.key} ({s.items})
                      </li>
                    ))}
                    {tr.transitionsAdded.length > 0 ? (
                      <li className="ath-admin__mono">{tr.transitionsAdded.join(', ')}</li>
                    ) : null}
                  </ul>
                </div>
              ))}
            {report.rulesAdded.length > 0 ? (
              <p>{U.rulesAdded(report.rulesAdded.join(', '))}</p>
            ) : null}
            {report.rulesUpdated.length > 0 ? (
              <p>{U.rulesUpdated(report.rulesUpdated.join(', '))}</p>
            ) : null}
            {report.rulesRetired.length > 0 ? (
              <p>{U.rulesRetired(report.rulesRetired.join(', '))}</p>
            ) : null}
            {report.phasesAdded.length > 0 ? (
              <p>{U.phasesAdded(report.phasesAdded.join(', '))}</p>
            ) : null}
            {report.phasesRemoved.length > 0 ? (
              <p>{U.phasesRemoved(report.phasesRemoved.join(', '))}</p>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
