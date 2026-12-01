import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Button,
  ErrorState,
  KeyChip,
  MenuButton,
  Modal,
  Select,
  Skeleton,
  Table,
  type SelectOption,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useT } from '../i18n';
import { useShell } from '../shell/shell-context';
import { notify } from '../shell/toasts';
import {
  readableOf,
  useAccessLists,
  useAccessWrites,
  useExportControl,
  useUsers,
} from './use-settings';
import {
  accessListBodyOf,
  diffSubjects,
  exportMembersBodyOf,
  labelOf,
  subjectsOf,
  type AccessListView,
  type AccessMember,
  type UserView,
} from './settings-model';

/** La portée éditée : la liste du projet, celle d'un tracker, ou les ayants droit du contrôle export. */
type Scope = { kind: 'project' } | { kind: 'tracker'; tracker: string } | { kind: 'export' };

interface ScopeRow {
  scope: Scope;
  trackerLabel: string | null;
  list: AccessListView | null;
}

/**
 * La section Accès de `/p/:p/parametres/acces` (lot L62, réservée à `admin` et `pm` comme l'API) : les listes
 * d'ayants droit du projet et de chaque tracker (`GET/PUT/DELETE …/access-lists`) et le contrôle export
 * (`GET/PUT …/export-control` : ayants droit du marquage et nombre de tickets marqués).
 *
 * Règle de la phase J : chaque modification affiche l'aperçu d'impact — les personnes ajoutées et retirées,
 * calculées depuis `GET …/access-lists` (B-19) — dans la fenêtre **avant** le bouton « Valider ».
 */
export function AccesView({ project, canWrite }: { project: string; canWrite: boolean }) {
  const t = useT();
  const A = t.settings.acces;
  const shell = useShell();
  const lists = useAccessLists(project, true);
  const exportCtl = useExportControl(project, true);
  const users = useUsers(canWrite);
  const writes = useAccessWrites(project, () => {
    lists.reload();
    exportCtl.reload();
  });

  const [editScope, setEditScope] = useState<Scope | null>(null);
  const [removeScope, setRemoveScope] = useState<Scope | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  const listValue = lists.state.status === 'ready' ? lists.state.value : null;
  const exportValue = exportCtl.state.status === 'ready' ? exportCtl.state.value : null;
  const userList = users.state.status === 'ready' ? users.state.value : [];
  const trackers = shell.project?.status === 'ready' ? shell.project.value.trackers : [];

  // Les lignes du tableau des listes : le projet, puis chaque tracker (avec sa liste quand elle existe).
  const rows = useMemo<ScopeRow[]>(() => {
    if (listValue === null) return [];
    const byTracker = new Map(
      listValue
        .filter((l) => l.scope === 'tracker' && l.tracker !== null)
        .map((l) => [l.tracker as string, l]),
    );
    const keys = [
      ...trackers.map((tr) => tr.key),
      ...[...byTracker.keys()].filter((k) => !trackers.some((tr) => tr.key === k)),
    ];
    const projectList = listValue.find((l) => l.scope === 'project') ?? null;
    return [
      { scope: { kind: 'project' }, trackerLabel: null, list: projectList },
      ...keys.map((key) => ({
        scope: { kind: 'tracker', tracker: key } as Scope,
        trackerLabel: key,
        list: byTracker.get(key) ?? null,
      })),
    ];
  }, [listValue, trackers]);

  const columns = useMemo<TableColumn<ScopeRow>[]>(
    () => [
      {
        id: 'scope',
        header: A.lists.table.scope,
        accessor: (row) => row.trackerLabel ?? project,
        cell: (row) =>
          row.trackerLabel !== null ? (
            <KeyChip variant="boxed" size="sm">
              {row.trackerLabel}
            </KeyChip>
          ) : (
            <strong>{A.lists.projectScope(project)}</strong>
          ),
      },
      {
        id: 'members',
        header: A.lists.table.members,
        accessor: (row) => (row.list?.members ?? []).map((m) => m.displayName).join(', '),
        cell: (row) =>
          row.list !== null && row.list.members.length > 0 ? (
            <span>{row.list.members.map((m) => m.displayName).join(', ')}</span>
          ) : (
            <span className="ath-settings__muted">{A.lists.projectRights}</span>
          ),
        fullText: (row) => (row.list?.members ?? []).map((m) => labelOf(m)).join(', '),
      },
      {
        id: 'count',
        header: A.lists.table.count,
        accessor: (row) => row.list?.members.length ?? 0,
        kind: 'number',
        width: 'xs',
        cell: (row) => <span>{row.list !== null ? row.list.members.length : '—'}</span>,
      },
      ...(canWrite
        ? [
            {
              id: 'actions',
              header: A.lists.table.actions,
              accessor: (row: ScopeRow) => String(row.trackerLabel ?? 'project'),
              width: 'xs' as const,
              sortable: false,
              cell: (row: ScopeRow) => (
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
                    label={A.lists.actions.menu(row.trackerLabel ?? project)}
                    menuLabel={A.lists.actions.menu(row.trackerLabel ?? project)}
                    items={[
                      {
                        id: 'edit',
                        label: row.list !== null ? A.lists.actions.edit : A.lists.actions.define,
                      },
                      ...(row.list !== null
                        ? [{ id: 'remove', label: A.lists.actions.remove, tone: 'danger' as const }]
                        : []),
                    ]}
                    onAction={(action) => {
                      if (action === 'edit') setEditScope(row.scope);
                      else if (action === 'remove') setRemoveScope(row.scope);
                    }}
                  />
                </span>
              ),
            },
          ]
        : []),
    ],
    [A, project, canWrite],
  );

  const messages: TableMessages = A.lists.table.messages;

  const loading = lists.state.status === 'loading' || exportCtl.state.status === 'loading';
  const error = lists.state.status === 'error' || exportCtl.state.status === 'error';

  return (
    <>
      <section className="ath-settings__section" aria-labelledby="ath-settings-acces-title">
        <div className="ath-settings__head">
          <h2 className="ath-settings__section-title" id="ath-settings-acces-title">
            {A.lists.title}
          </h2>
        </div>
        <p className="ath-page__lead">{A.lists.intro}</p>
        {loading ? (
          <Skeleton label={A.loading} lines={4} />
        ) : error ? (
          <ErrorState
            title={A.loadError.title}
            retry={{
              label: A.loadError.retry,
              onPress: () => {
                lists.reload();
                exportCtl.reload();
              },
            }}
            headingLevel={3}
          />
        ) : (
          <Table
            label={A.lists.table.label}
            columns={columns}
            rows={rows}
            getRowId={(row) => row.trackerLabel ?? 'project'}
            getRowLabel={(row) => row.trackerLabel ?? project}
            messages={messages}
          />
        )}
      </section>

      <section className="ath-settings__section" aria-labelledby="ath-settings-export-title">
        <div className="ath-settings__head">
          <h2 className="ath-settings__section-title" id="ath-settings-export-title">
            {A.export.title}
          </h2>
          {canWrite ? (
            <Button variant="secondary" onPress={() => setExportOpen(true)}>
              {A.export.edit}
            </Button>
          ) : null}
        </div>
        <p className="ath-page__lead">{A.export.intro}</p>
        {exportCtl.state.status === 'loading' ? (
          <Skeleton label={A.loading} lines={3} />
        ) : exportCtl.state.status === 'error' ? (
          <ErrorState
            title={A.loadError.title}
            retry={{ label: A.loadError.retry, onPress: exportCtl.reload }}
            headingLevel={3}
          />
        ) : exportValue !== null ? (
          <>
            <p className="ath-settings__marked">{A.export.marked(exportValue.marked)}</p>
            {exportValue.members.length === 0 ? (
              <p className="ath-settings__empty">{A.export.empty}</p>
            ) : (
              <ul className="ath-settings__people">
                {exportValue.members.map((m) => (
                  <li key={m.subject}>
                    <strong>{m.displayName}</strong>{' '}
                    <span className="ath-settings__mono">{m.username}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
      </section>

      {canWrite ? (
        <>
          <AccessListDialog
            scope={editScope}
            project={project}
            lists={listValue}
            exportControl={exportValue}
            users={userList}
            onClose={() => setEditScope(null)}
            onSaved={(message) => notify({ message })}
            writes={writes}
          />
          <RemoveListDialog
            scope={removeScope}
            project={project}
            onClose={() => setRemoveScope(null)}
            onSaved={(message) => notify({ message })}
            writes={writes}
          />
          <ExportMembersDialog
            open={exportOpen}
            onOpenChange={setExportOpen}
            exportControl={exportValue}
            users={userList}
            onSaved={(message) => notify({ message })}
            writes={writes}
          />
        </>
      ) : null}
    </>
  );
}

/** Le bloc « Aperçu d'impact » affiché dans une fenêtre avant validation (règle de la phase J, D-57). */
function ImpactPreview({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="ath-settings__impact">
      <p className="ath-settings__impact-title">{title}</p>
      <div className="ath-settings__impact-body">{children}</div>
    </div>
  );
}

/** L'éditeur de personnes d'une liste : les ayants droit choisis, avec ajout et retrait. */
function MembersEditor({
  selected,
  onChange,
  users,
  addLabel,
  addPlaceholder,
  removeLabel,
}: {
  selected: readonly AccessMember[];
  onChange: (subjects: string[]) => void;
  users: readonly UserView[];
  addLabel: string;
  addPlaceholder: string;
  removeLabel: (name: string) => string;
}) {
  const [toAdd, setToAdd] = useState('');
  const options: SelectOption[] = users
    .filter((u) => !selected.some((m) => m.subject === u.subject))
    .map((u) => ({ id: u.subject, label: labelOf(u) }));
  return (
    <div className="ath-form">
      <ul className="ath-settings__editor-list">
        {selected.map((m) => (
          <li key={m.subject} className="ath-settings__editor-row">
            <span>
              <strong>{m.displayName}</strong>{' '}
              <span className="ath-settings__mono">{m.username}</span>
            </span>
            <Button
              variant="ghost"
              size="sm"
              aria-label={removeLabel(m.displayName)}
              onPress={() =>
                onChange(selected.filter((x) => x.subject !== m.subject).map((x) => x.subject))
              }
            >
              {removeLabel(m.displayName)}
            </Button>
          </li>
        ))}
      </ul>
      <Select
        label={addLabel}
        placeholder={addPlaceholder}
        options={options}
        value={toAdd}
        onChange={(v) => {
          setToAdd(v);
          if (v !== '' && !selected.some((m) => m.subject === v)) {
            onChange([...selected.map((m) => m.subject), v]);
            setToAdd('');
          }
        }}
      />
    </div>
  );
}

/** `PUT …/access-lists` : définir ou modifier la liste du projet ou d'un tracker, aperçu d'impact avant validation. */
function AccessListDialog({
  scope,
  project,
  lists,
  exportControl,
  users,
  onClose,
  onSaved,
  writes,
}: {
  scope: Scope | null;
  project: string;
  lists: readonly AccessListView[] | null;
  exportControl: { members: AccessMember[]; marked: number } | null;
  users: readonly UserView[];
  onClose: () => void;
  onSaved: (message: string) => void;
  writes: ReturnType<typeof useAccessWrites>;
}) {
  const t = useT();
  const A = t.settings.acces;
  const D = A.dialogs.list;
  const open = scope !== null;
  const tracker = scope?.kind === 'tracker' ? scope.tracker : null;
  const current = useMemo<AccessMember[]>(() => {
    if (scope === null || lists === null) return [];
    if (scope.kind === 'project') return lists.find((l) => l.scope === 'project')?.members ?? [];
    if (scope.kind === 'tracker')
      return lists.find((l) => l.scope === 'tracker' && l.tracker === scope.tracker)?.members ?? [];
    return exportControl?.members ?? [];
  }, [scope, lists, exportControl]);
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  // La sélection part de la liste courante à l'ouverture.
  useEffect(() => {
    if (open) setSelected(subjectsOf(current));
  }, [open, current]);

  const known = useMemo(() => {
    const map = new Map<string, AccessMember>();
    for (const m of [
      ...current,
      ...users.map((u) => ({
        subject: u.subject,
        username: u.username,
        displayName: u.displayName,
      })),
    ])
      map.set(m.subject, m);
    return map;
  }, [current, users]);

  const selectedMembers: AccessMember[] = selected
    .map((s) => known.get(s) ?? { subject: s, username: s, displayName: s })
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr'));
  const diff = diffSubjects(subjectsOf(current), selected);
  const body =
    tracker !== null || scope?.kind === 'project' ? accessListBodyOf(tracker, selected) : null;

  const title =
    scope === null
      ? D.title('')
      : scope.kind === 'export'
        ? D.exportTitle
        : tracker !== null
          ? D.trackerTitle(tracker)
          : D.projectTitle(project);

  const submit = async () => {
    if (scope === null || body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.setList(tracker, selected);
      onClose();
      onSaved(
        tracker !== null
          ? A.notifications.listSavedTracker(tracker)
          : A.notifications.listSavedProject,
      );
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
      title={title}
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
      <MembersEditor
        selected={selectedMembers}
        onChange={setSelected}
        users={users}
        addLabel={D.addPerson}
        addPlaceholder={D.addPlaceholder}
        removeLabel={D.removePerson}
      />
      <ImpactPreview title={A.impact.title}>
        {diff.added.length > 0 ? (
          <p>{A.impact.added(diff.added.map((s) => known.get(s)?.displayName ?? s).join(', '))}</p>
        ) : null}
        {diff.removed.length > 0 ? (
          <p>
            {A.impact.removed(diff.removed.map((s) => known.get(s)?.displayName ?? s).join(', '))}
          </p>
        ) : null}
        {diff.added.length === 0 && diff.removed.length === 0 ? <p>{A.impact.none}</p> : null}
        <p className="ath-settings__impact-note">
          {tracker !== null ? A.impact.trackerNote(tracker) : A.impact.projectNote(project)}
        </p>
      </ImpactPreview>
      {body === null && selected.length === 0 ? (
        <p className="ath-form__error" role="alert">
          {D.empty}
        </p>
      ) : null}
      {failure !== null ? (
        <p className="ath-form__error" role="alert">
          {failure}
        </p>
      ) : null}
    </Modal>
  );
}

/** `DELETE …/access-lists?tracker=…` : retirer une liste, confirmation avec aperçu d'impact. */
function RemoveListDialog({
  scope,
  project,
  onClose,
  onSaved,
  writes,
}: {
  scope: Scope | null;
  project: string;
  onClose: () => void;
  onSaved: (message: string) => void;
  writes: ReturnType<typeof useAccessWrites>;
}) {
  const t = useT();
  const A = t.settings.acces;
  const D = A.dialogs.remove;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const open = scope !== null && scope.kind !== 'export';
  const tracker = scope?.kind === 'tracker' ? scope.tracker : null;

  const submit = async () => {
    if (scope === null || scope.kind === 'export') return;
    setPending(true);
    setFailure(null);
    try {
      await writes.removeList(scope.kind === 'tracker' ? scope.tracker : null);
      onClose();
      onSaved(
        tracker !== null
          ? A.notifications.listRemovedTracker(tracker)
          : A.notifications.listRemovedProject,
      );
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
      title={tracker !== null ? D.trackerTitle(tracker) : D.projectTitle(project)}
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
      <ImpactPreview title={A.impact.title}>
        <p>
          {tracker !== null ? A.impact.removeTracker(tracker) : A.impact.removeProject(project)}
        </p>
      </ImpactPreview>
      {failure !== null ? (
        <p className="ath-form__error" role="alert">
          {failure}
        </p>
      ) : null}
    </Modal>
  );
}

/** `PUT …/export-control` : modifier les ayants droit du marquage de contrôle export, aperçu d'impact avant validation. */
function ExportMembersDialog({
  open,
  onOpenChange,
  exportControl,
  users,
  onSaved,
  writes,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  exportControl: { members: AccessMember[]; marked: number } | null;
  users: readonly UserView[];
  onSaved: (message: string) => void;
  writes: ReturnType<typeof useAccessWrites>;
}) {
  const t = useT();
  const A = t.settings.acces;
  const D = A.dialogs.export;
  const current = exportControl?.members ?? [];
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (open) setSelected(subjectsOf(current));
  }, [open, current]);

  const known = useMemo(() => {
    const map = new Map<string, AccessMember>();
    for (const m of [
      ...current,
      ...users.map((u) => ({
        subject: u.subject,
        username: u.username,
        displayName: u.displayName,
      })),
    ])
      map.set(m.subject, m);
    return map;
  }, [current, users]);

  const selectedMembers: AccessMember[] = selected
    .map((s) => known.get(s) ?? { subject: s, username: s, displayName: s })
    .sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr'));
  const diff = diffSubjects(subjectsOf(current), selected);
  const marked = exportControl?.marked ?? 0;
  const body = exportMembersBodyOf(selected);

  const submit = async () => {
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.setExportMembers(selected);
      onOpenChange(false);
      onSaved(A.notifications.exportSaved);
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
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <MembersEditor
        selected={selectedMembers}
        onChange={setSelected}
        users={users}
        addLabel={D.addPerson}
        addPlaceholder={D.addPlaceholder}
        removeLabel={D.removePerson}
      />
      <ImpactPreview title={A.impact.title}>
        {diff.added.length > 0 ? (
          <p>{A.impact.added(diff.added.map((s) => known.get(s)?.displayName ?? s).join(', '))}</p>
        ) : null}
        {diff.removed.length > 0 ? (
          <p>
            {A.impact.removed(diff.removed.map((s) => known.get(s)?.displayName ?? s).join(', '))}
          </p>
        ) : null}
        {diff.added.length === 0 && diff.removed.length === 0 ? <p>{A.impact.none}</p> : null}
        <p className="ath-settings__impact-note">{A.impact.exportNote(marked)}</p>
        {selected.length === 0 && marked > 0 ? (
          <p className="ath-form__error" role="alert">
            {A.impact.exportEmpty(marked)}
          </p>
        ) : null}
      </ImpactPreview>
      {failure !== null ? (
        <p className="ath-form__error" role="alert">
          {failure}
        </p>
      ) : null}
    </Modal>
  );
}
