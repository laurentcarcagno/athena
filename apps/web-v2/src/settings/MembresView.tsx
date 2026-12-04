import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Button,
  ErrorState,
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
import { notify } from '../shell/toasts';
import { usePeopleNames } from '../shell/people-names';
import { readableOf, useMembers, useMemberWrites, useUsers } from './use-settings';
import {
  labelOf,
  memberBodyOf,
  MEMBER_ROLES,
  type MemberRole,
  type MemberView,
  type UserView,
} from './settings-model';

/**
 * La section Membres de `/p/:p/parametres/membres` (lot L62) : la liste des membres du projet et de leur rôle
 * (`GET /v1/projects/:p/members`, lisible par tous les rôles du projet) et, pour `admin` et `pm`, l'ajout
 * (`PUT …/members/{subject}`, compte choisi dans `GET /v1/users`), le changement de rôle et le retrait
 * (`DELETE …/members/{subject}`).
 *
 * Règle de la phase J : chaque modification affiche l'aperçu d'impact (calculé depuis les lectures de l'API,
 * B-19) dans la fenêtre **avant** le bouton « Valider ».
 */
export function MembresView({ project, canWrite }: { project: string; canWrite: boolean }) {
  const t = useT();
  const M = t.settings.membres;
  const members = useMembers(project, true);
  const users = useUsers(canWrite);
  const writes = useMemberWrites(project, members.reload);
  // « Ajouté par » : le nom de la personne, jamais son identifiant de compte
  const people = usePeopleNames(project);

  const [addOpen, setAddOpen] = useState(false);
  const [roleFor, setRoleFor] = useState<MemberView | null>(null);
  const [removeFor, setRemoveFor] = useState<MemberView | null>(null);

  const list = members.state.status === 'ready' ? members.state.value : null;
  const userList = users.state.status === 'ready' ? users.state.value : [];

  const columns = useMemo<TableColumn<MemberView>[]>(
    () => [
      {
        id: 'person',
        header: M.table.person,
        accessor: (row) => `${row.displayName} ${row.username}`,
        cell: (row) => (
          <span className="ath-settings__person">
            <strong>{row.displayName}</strong>
            <span className="ath-settings__mono">{row.username}</span>
          </span>
        ),
      },
      { id: 'email', header: M.table.email, accessor: (row) => row.email ?? '' },
      {
        id: 'role',
        header: M.table.role,
        accessor: (row) => M.roles[row.role],
        cell: (row) => (
          <span className={`ath-settings__role ath-settings__role--${row.role}`}>
            {M.roles[row.role]}
          </span>
        ),
      },
      {
        id: 'addedBy',
        header: M.table.addedBy,
        accessor: (row) => people.nameOf(row.addedBy),
        width: 'md',
      },
      ...(canWrite
        ? [
            {
              id: 'actions',
              header: M.table.actions,
              accessor: (row: MemberView) => row.subject,
              width: 'xs' as const,
              sortable: false,
              cell: (row: MemberView) => (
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
                    label={M.actions.menu(row.displayName)}
                    menuLabel={M.actions.menu(row.displayName)}
                    items={[
                      { id: 'role', label: M.actions.changeRole },
                      { id: 'remove', label: M.actions.remove, tone: 'danger' },
                    ]}
                    onAction={(action) => {
                      if (action === 'role') setRoleFor(row);
                      else if (action === 'remove') setRemoveFor(row);
                    }}
                  />
                </span>
              ),
            },
          ]
        : []),
    ],
    [M, canWrite, people.nameOf],
  );

  const messages: TableMessages = M.table.messages;

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-membres-title">
      <div className="ath-settings__head">
        <h2 className="ath-settings__section-title" id="ath-settings-membres-title">
          {M.title}
        </h2>
        {canWrite ? (
          <Button variant="primary" onPress={() => setAddOpen(true)}>
            {M.add}
          </Button>
        ) : null}
      </div>
      <p className="ath-page__lead">{M.intro(project)}</p>
      {members.state.status === 'loading' ? (
        <Skeleton label={M.loading} lines={4} />
      ) : members.state.status === 'error' ? (
        <ErrorState
          title={M.loadError.title}
          retry={{ label: M.loadError.retry, onPress: members.reload }}
          headingLevel={3}
        />
      ) : list === null || list.length === 0 ? (
        <p className="ath-settings__empty">{M.empty}</p>
      ) : (
        <Table
          label={M.table.label}
          columns={columns}
          rows={list}
          getRowId={(row) => row.subject}
          getRowLabel={(row) => row.displayName}
          messages={messages}
        />
      )}
      {canWrite ? (
        <>
          <AddMemberDialog
            open={addOpen}
            onOpenChange={setAddOpen}
            project={project}
            users={userList}
            inProject={list?.map((m) => m.subject) ?? []}
            onSaved={(name) => notify({ message: M.notifications.added(name) })}
            writes={writes}
          />
          <ChangeRoleDialog
            member={roleFor}
            onClose={() => setRoleFor(null)}
            project={project}
            onSaved={(name) => notify({ message: M.notifications.roleChanged(name) })}
            writes={writes}
          />
          <RemoveMemberDialog
            member={removeFor}
            onClose={() => setRemoveFor(null)}
            project={project}
            onSaved={(name) => notify({ message: M.notifications.removed(name) })}
            writes={writes}
          />
        </>
      ) : null}
    </section>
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

/** `PUT …/members/{subject}` : ajout d'un membre, compte choisi dans `GET /v1/users`, avec aperçu d'impact. */
function AddMemberDialog({
  open,
  onOpenChange,
  project,
  users,
  inProject,
  onSaved,
  writes,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  project: string;
  users: readonly UserView[];
  inProject: readonly string[];
  onSaved: (name: string) => void;
  writes: ReturnType<typeof useMemberWrites>;
}) {
  const t = useT();
  const M = t.settings.membres;
  const D = M.dialogs.add;
  const [form, setForm] = useState({ subject: '', role: 'member' as string });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const options: SelectOption[] = users
    .filter((u) => !inProject.includes(u.subject))
    .map((u) => ({ id: u.subject, label: labelOf(u) }));
  const chosen = users.find((u) => u.subject === form.subject) ?? null;
  const role = memberBodyOf(form.role)?.role ?? null;

  const submit = async () => {
    if (chosen === null || role === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.set(chosen.subject, role);
      onOpenChange(false);
      setForm({ subject: '', role: 'member' });
      onSaved(chosen.displayName);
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
            isDisabled={chosen === null || role === null}
            onPress={() => void submit()}
          >
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <Select
          label={D.person}
          placeholder={D.personPlaceholder}
          options={options}
          value={form.subject}
          onChange={(v) => setForm((f) => ({ ...f, subject: v }))}
        />
        <Select
          label={D.role}
          options={MEMBER_ROLES.map((r) => ({ id: r, label: M.roles[r as MemberRole] }))}
          value={form.role}
          onChange={(v) => setForm((f) => ({ ...f, role: v }))}
        />
        <ImpactPreview title={M.impact.title}>
          {chosen !== null && role !== null ? (
            <>
              <p>{M.impact.add(chosen.displayName, M.roles[role], project)}</p>
              <p className="ath-settings__impact-note">
                {role === 'manager' ? M.impact.manager : M.impact.member}
              </p>
            </>
          ) : (
            <p className="ath-settings__impact-note">{M.impact.pending}</p>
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

/** `PUT …/members/{subject}` : changement de rôle, avec aperçu d'impact. */
function ChangeRoleDialog({
  member,
  onClose,
  project,
  onSaved,
  writes,
}: {
  member: MemberView | null;
  onClose: () => void;
  project: string;
  onSaved: (name: string) => void;
  writes: ReturnType<typeof useMemberWrites>;
}) {
  const t = useT();
  const M = t.settings.membres;
  const D = M.dialogs.role;
  const [role, setRole] = useState<string>('member');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const open = member !== null;
  const next = memberBodyOf(role)?.role ?? null;

  // Le rôle proposé à l'ouverture est le rôle courant du membre.
  useEffect(() => {
    if (member !== null) setRole(member.role);
  }, [member]);

  const submit = async () => {
    if (member === null || next === null) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.set(member.subject, next);
      onClose();
      onSaved(member.displayName);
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
      title={member !== null ? D.title(member.displayName) : D.title('')}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={next === null || (member !== null && next === member.role)}
            onPress={() => void submit()}
          >
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        {member !== null ? (
          <Select
            label={D.role}
            options={MEMBER_ROLES.map((r) => ({ id: r, label: M.roles[r as MemberRole] }))}
            value={role}
            onChange={(v) => setRole(v)}
          />
        ) : null}
        {member !== null ? (
          <ImpactPreview title={M.impact.title}>
            {next !== null && next !== member.role ? (
              <>
                <p>
                  {M.impact.role(member.displayName, M.roles[member.role], M.roles[next], project)}
                </p>
                <p className="ath-settings__impact-note">
                  {next === 'manager' ? M.impact.manager : M.impact.member}
                </p>
              </>
            ) : (
              <p className="ath-settings__impact-note">{M.impact.none}</p>
            )}
          </ImpactPreview>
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

/** `DELETE …/members/{subject}` : retrait d'un membre, confirmation avec aperçu d'impact. */
function RemoveMemberDialog({
  member,
  onClose,
  project,
  onSaved,
  writes,
}: {
  member: MemberView | null;
  onClose: () => void;
  project: string;
  onSaved: (name: string) => void;
  writes: ReturnType<typeof useMemberWrites>;
}) {
  const t = useT();
  const M = t.settings.membres;
  const D = M.dialogs.remove;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    if (member === null) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.remove(member.subject);
      onClose();
      onSaved(member.displayName);
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={member !== null}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
          setFailure(null);
        }
      }}
      role="alertdialog"
      size="sm"
      title={member !== null ? D.title(member.displayName) : D.title('')}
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
      {member !== null ? (
        <ImpactPreview title={M.impact.title}>
          <p>{M.impact.remove(member.displayName, project)}</p>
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
