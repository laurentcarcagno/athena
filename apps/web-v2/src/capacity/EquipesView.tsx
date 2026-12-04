import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Button,
  ErrorState,
  ForbiddenState,
  KeyChip,
  Modal,
  Select,
  Skeleton,
  StatePill,
  Table,
  TextField,
  type SelectOption,
  type TableColumn,
} from '@athena/ui-v2';
import { api, coreMessages } from '@athena/web-core';
import { useT } from '../i18n';
import { useShell } from '../shell/shell-context';
import { hasAny, type Role } from '../shell/roles';
import { moduleResolver } from '../shell/rail-model';
import { notify } from '../shell/toasts';
import { readableOf, useTeamDetail, useTeams, useUsers } from './use-capacity';
import {
  equipeOf,
  memberBodyOf,
  teamBodyOf,
  withParam,
  type TeamDetail,
  type TeamMember,
  type TeamView,
} from './capacity-model';
import './capacity.css';
import { personLabel } from '../shell/people-names';

const enc = encodeURIComponent;

/** Les rôles qui lisent la section Équipes (`urls.md` : admin, pm, pmo, director, manager), derrière `ppm.portfolios`. */
const TEAM_READ_ROLES: readonly Role[] = ['admin', 'pm', 'pmo', 'director', 'manager'];
/** Les rôles qui écrivent sur les équipes, comme l'API (`Team_create`… : admin, pmo). */
const TEAM_WRITE_ROLES: readonly Role[] = ['admin', 'pmo'];

/**
 * L'onglet « Équipes » de la page Capacité (`/capacite?onglet=equipes`, lot L59) : liste des équipes visibles
 * (`GET /v1/teams`), fiche et membres de l'équipe choisie (`?equipe=`, `GET /v1/teams/:key`), et, pour admin
 * et pmo, création, modification, suppression d'équipe (`POST/PATCH/DELETE /v1/teams`) et gestion des membres
 * (`PUT/DELETE …/members/{subject}`, sélecteur alimenté par `GET /v1/users`). Réservé au pilotage quand le
 * module `ppm.portfolios` est actif : sinon, aucun appel et un panneau « réservé » dit qui peut agir.
 */
export function EquipesView() {
  const t = useT();
  const K = t.capacity.equipes;
  const shell = useShell();
  const { search, pathname } = useLocation();
  const navigate = useNavigate();

  const moduleOn = moduleResolver(shell.features, shell.roles)('ppm.portfolios');
  const canRead = moduleOn && hasAny(shell.roles, TEAM_READ_ROLES);
  const canWrite = hasAny(shell.roles, TEAM_WRITE_ROLES);

  const teams = useTeams(canRead);
  const list = teams.state.status === 'ready' ? teams.state.value : null;
  const equipe = equipeOf(search) ?? list?.[0]?.key ?? null;

  // Sans `?equipe=` dans l'adresse, la première équipe de la liste y est posée (une seule fois).
  useEffect(() => {
    if (
      canRead &&
      list !== null &&
      list.length > 0 &&
      equipeOf(search) === null &&
      list[0] !== undefined
    )
      navigate(`${pathname}${withParam(search, 'equipe', list[0].key)}`, { replace: true });
  }, [canRead, list, search, pathname, navigate]);

  const detail = useTeamDetail(equipe, canRead);
  const users = useUsers(canWrite);

  if (shell.features.status === 'loading' && shell.readableFeatures)
    return <Skeleton label={K.loading} lines={4} />;
  if (!canRead)
    return (
      <ForbiddenState
        title={K.reserved}
        message={K.reservedWho}
        whoLabel={t.shell.refused.who}
        // Écritures des équipes : admin et PMO, comme l'API (`Team_create`… : admin, pmo) — revue L59.
        whoCanAct={[
          coreMessages().roleNames['athena-admin'] as string,
          coreMessages().roleNames['athena-pmo'] as string,
        ]}
        headingLevel={2}
      />
    );

  return (
    <div className="ath-capacity__block">
      {teams.state.status === 'loading' ? (
        <Skeleton label={K.loading} lines={4} />
      ) : teams.state.status === 'error' ? (
        <ErrorState
          title={K.loadError.title}
          retry={{ label: K.loadError.retry, onPress: teams.reload }}
          headingLevel={2}
        />
      ) : list === null || list.length === 0 ? (
        <div className="ath-capacity__empty-block">
          <p className="ath-capacity__empty">{K.empty}</p>
          {canWrite ? <CreateTeamButton onChanged={teams.reload} /> : null}
        </div>
      ) : (
        <>
          {canWrite ? (
            <div className="ath-capacity__head">
              <CreateTeamButton onChanged={teams.reload} />
            </div>
          ) : null}
          <TeamsTable
            list={list}
            equipe={equipe}
            onPick={(key) => navigate(`${pathname}${withParam(search, 'equipe', key)}`)}
          />
          {equipe !== null ? (
            <TeamDetailPanel
              key={equipe}
              equipe={equipe}
              detail={detail}
              canWrite={canWrite}
              users={users.state.status === 'ready' ? users.state.value : []}
              onChanged={() => {
                teams.reload();
                detail.reload();
              }}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

// — Liste des équipes —————————————————————————————————————————————————————————————

function TeamsTable({
  list,
  equipe,
  onPick,
}: {
  list: readonly TeamView[];
  equipe: string | null;
  onPick: (key: string) => void;
}) {
  const t = useT();
  const T = t.capacity.equipes.table;
  const columns = useMemo<TableColumn<TeamView>[]>(
    () => [
      {
        id: 'key',
        header: T.columns.key,
        accessor: (row) => row.key,
        kind: 'key',
        width: 'sm',
        cell: (row) => (
          <KeyChip variant="boxed" size="sm">
            {row.key}
          </KeyChip>
        ),
      },
      {
        id: 'name',
        header: T.columns.name,
        accessor: (row) => row.name,
        cell: (row) => (
          <button type="button" className="ath-capacity__pick" onClick={() => onPick(row.key)}>
            {row.name}
          </button>
        ),
      },
      { id: 'description', header: T.columns.description, accessor: (row) => row.description },
      {
        id: 'members',
        header: T.columns.members,
        accessor: (row) => row.members,
        kind: 'number',
        width: 'xs',
        cell: (row) => row.members,
      },
      {
        id: 'managers',
        header: T.columns.managers,
        accessor: (row) => row.managers.join(', '),
        cell: (row) => row.managers.join(', '),
      },
    ],
    [T, onPick],
  );
  return (
    <Table
      label={T.label}
      columns={columns}
      rows={list}
      getRowId={(row) => row.key}
      getRowLabel={(row) => row.name}
      activeRowId={equipe}
      onRowOpen={(row) => onPick(row.key)}
      messages={T.messages}
    />
  );
}

// — Fiche d'une équipe ————————————————————————————————————————————————————————————

function TeamDetailPanel({
  equipe,
  detail,
  canWrite,
  users,
  onChanged,
}: {
  equipe: string;
  detail: ReturnType<typeof useTeamDetail>;
  canWrite: boolean;
  users: ReadonlyArray<{ subject: string; name: string }>;
  onChanged: () => void;
}) {
  const t = useT();
  const K = t.capacity.equipes;
  const D = K.detail;
  const data = detail.state.status === 'ready' ? detail.state.value : null;

  const [editOpen, setEditOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [memberOpen, setMemberOpen] = useState(false);

  const memberColumns = useMemo<TableColumn<TeamMember>[]>(
    () => [
      { id: 'person', header: D.membersTable.columns.person, accessor: (m) => m.name },
      {
        id: 'role',
        header: D.membersTable.columns.role,
        accessor: (m) => D.roles[m.role],
        cell: (m) => (
          <StatePill
            state={m.role === 'manager' ? 'in-progress' : 'validated'}
            label={D.roles[m.role]}
          />
        ),
      },
      ...(canWrite
        ? [
            {
              id: 'actions',
              header: D.membersTable.columns.actions,
              accessor: (m: TeamMember) => m.subject,
              cell: (m: TeamMember) => (
                <RemoveMemberButton equipe={equipe} member={m} onChanged={onChanged} />
              ),
            } as TableColumn<TeamMember>,
          ]
        : []),
    ],
    [D, canWrite, equipe, onChanged],
  );

  return (
    <div className="ath-capacity__block">
      <div className="ath-capacity__head">
        <h2 className="ath-capacity__title">
          {D.title(data?.name ?? equipe)}{' '}
          <KeyChip variant="boxed" size="sm">
            {equipe}
          </KeyChip>
        </h2>
        {canWrite ? (
          <div className="ath-capacity__actions">
            <Button variant="secondary" size="sm" onPress={() => setEditOpen(true)}>
              {D.edit}
            </Button>
            <Button variant="secondary" size="sm" onPress={() => setMemberOpen(true)}>
              {D.addMember}
            </Button>
            <Button variant="danger" size="sm" onPress={() => setRemoveOpen(true)}>
              {D.remove}
            </Button>
          </div>
        ) : null}
      </div>
      {data !== null && data.description !== '' ? (
        <p className="ath-capacity__subtitle">{data.description}</p>
      ) : null}
      {detail.state.status === 'loading' ? (
        <Skeleton label={K.loading} lines={3} />
      ) : detail.state.status === 'error' ? (
        <ErrorState
          title={K.loadError.title}
          retry={{ label: K.loadError.retry, onPress: detail.reload }}
          headingLevel={3}
        />
      ) : data === null || data.members.length === 0 ? (
        <p className="ath-capacity__empty">{D.emptyMembers}</p>
      ) : (
        <>
          <h3 className="ath-capacity__subtitle">{D.membersTitle}</h3>
          <Table
            label={D.membersTable.label(data.key)}
            columns={memberColumns}
            rows={data.members}
            getRowId={(m) => m.subject}
            getRowLabel={(m) => m.name}
            messages={D.membersTable.messages}
          />
        </>
      )}
      <EditTeamDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        team={data}
        onSaved={() => {
          onChanged();
          notify({ message: K.updated });
        }}
      />
      <RemoveTeamDialog
        open={removeOpen}
        onOpenChange={setRemoveOpen}
        team={data}
        onRemoved={() => {
          onChanged();
          notify({ message: K.removed(equipe) });
        }}
      />
      <AddMemberDialog
        open={memberOpen}
        onOpenChange={setMemberOpen}
        equipe={equipe}
        users={users}
        inTeam={data?.members.map((m) => m.subject) ?? []}
        onSaved={() => {
          onChanged();
          notify({ message: K.memberAdded });
        }}
      />
    </div>
  );
}

// — Boutons et modales d'écriture (admin, pmo) ———————————————————————————————————

function CreateTeamButton({ onChanged }: { onChanged: () => void }) {
  const t = useT();
  const K = t.capacity.equipes;
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="primary" size="sm" onPress={() => setOpen(true)}>
        {K.create}
      </Button>
      <CreateTeamDialog
        open={open}
        onOpenChange={setOpen}
        onCreated={(name) => {
          onChanged();
          notify({ message: K.created(name) });
        }}
      />
    </>
  );
}

function RemoveMemberButton({
  equipe,
  member,
  onChanged,
}: {
  equipe: string;
  member: TeamMember;
  onChanged: () => void;
}) {
  const t = useT();
  const D = t.capacity.equipes.detail;
  const K = t.capacity.equipes;
  const [pending, setPending] = useState(false);
  const remove = async () => {
    setPending(true);
    try {
      // Sans confirmation : réversible (le membre se rajoute), comme la v1.
      await api('DELETE', `/v1/teams/${enc(equipe)}/members/${enc(member.subject)}`);
      onChanged();
      notify({ message: K.memberRemoved });
    } catch {
      setPending(false);
    }
  };
  return (
    <Button
      variant="ghost"
      size="sm"
      isPending={pending}
      aria-label={D.removeMemberLabel(member.name)}
      onPress={() => void remove()}
    >
      {D.removeMember}
    </Button>
  );
}

/** `POST /v1/teams` : création d'une équipe (admin, pmo). */
function CreateTeamDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreated: (name: string) => void;
}) {
  const t = useT();
  const D = t.capacity.equipes.dialogs.create;
  const [form, setForm] = useState({ key: '', name: '', description: '' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const submit = async () => {
    const body = teamBodyOf(form);
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api('POST', '/v1/teams', body);
      onOpenChange(false);
      setForm({ key: '', name: '', description: '' });
      onCreated(body.name);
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
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? D.saving : D.confirm}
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
          maxLength={100}
          onChange={(v) => setForm((f) => ({ ...f, name: v }))}
        />
        <TextField
          label={D.description}
          value={form.description}
          maxLength={500}
          onChange={(v) => setForm((f) => ({ ...f, description: v }))}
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

/** `PATCH /v1/teams/:key` : modification du nom et de la description (admin, pmo). */
function EditTeamDialog({
  open,
  onOpenChange,
  team,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  team: TeamDetail | null;
  onSaved: () => void;
}) {
  const t = useT();
  const D = t.capacity.equipes.dialogs.edit;
  const [form, setForm] = useState({ name: '', description: '' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    if (open && team !== null) setForm({ name: team.name, description: team.description });
  }, [open, team]);
  const submit = async () => {
    if (team === null) return;
    const body = teamBodyOf({ key: team.key, ...form });
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api('PATCH', `/v1/teams/${enc(team.key)}`, {
        name: body.name,
        description: body.description,
      });
      onOpenChange(false);
      onSaved();
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };
  return (
    <Modal
      isOpen={open && team !== null}
      onOpenChange={(next) => {
        if (!next) {
          onOpenChange(false);
          setFailure(null);
        }
      }}
      size="sm"
      title={team !== null ? D.title(team.name) : D.title('')}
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
          label={D.name}
          value={form.name}
          maxLength={100}
          onChange={(v) => setForm((f) => ({ ...f, name: v }))}
        />
        <TextField
          label={D.description}
          value={form.description}
          maxLength={500}
          onChange={(v) => setForm((f) => ({ ...f, description: v }))}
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

/** `DELETE /v1/teams/:key` : suppression avec confirmation (admin, pmo). */
function RemoveTeamDialog({
  open,
  onOpenChange,
  team,
  onRemoved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  team: TeamDetail | null;
  onRemoved: () => void;
}) {
  const t = useT();
  const D = t.capacity.equipes.dialogs.remove;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const submit = async () => {
    if (team === null) return;
    setPending(true);
    setFailure(null);
    try {
      await api('DELETE', `/v1/teams/${enc(team.key)}`);
      onOpenChange(false);
      onRemoved();
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };
  return (
    <Modal
      isOpen={open && team !== null}
      onOpenChange={(next) => {
        if (!next) {
          onOpenChange(false);
          setFailure(null);
        }
      }}
      role="alertdialog"
      size="sm"
      title={team !== null ? D.title(team.name) : D.title('')}
      {...(team !== null ? { description: D.body(team.name) } : {})}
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
      {failure !== null ? (
        <p className="ath-form__error" role="alert">
          {failure}
        </p>
      ) : null}
    </Modal>
  );
}

/** `PUT /v1/teams/:key/members/:subject` : ajout d'un membre (admin, pmo), compte choisi dans `GET /v1/users`. */
function AddMemberDialog({
  open,
  onOpenChange,
  equipe,
  users,
  inTeam,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  equipe: string;
  users: ReadonlyArray<{ subject: string; name: string }>;
  inTeam: readonly string[];
  onSaved: () => void;
}) {
  const t = useT();
  const D = t.capacity.equipes.dialogs.member;
  const [form, setForm] = useState({ subject: '', role: 'member' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const options: SelectOption[] = users
    .filter((u) => !inTeam.includes(u.subject))
    .map((u) => ({ id: u.subject, label: personLabel(u) }));
  const submit = async () => {
    const body = memberBodyOf(form.role);
    if (form.subject === '' || body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api('PUT', `/v1/teams/${enc(equipe)}/members/${enc(form.subject)}`, body);
      onOpenChange(false);
      setForm({ subject: '', role: 'member' });
      onSaved();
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
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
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
          options={[
            { id: 'member', label: D.roles.member },
            { id: 'manager', label: D.roles.manager },
          ]}
          value={form.role}
          onChange={(v) => setForm((f) => ({ ...f, role: v }))}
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
