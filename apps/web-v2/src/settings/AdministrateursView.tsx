import { useMemo, useState } from 'react';
import {
  Button,
  MenuButton,
  Modal,
  Select,
  Table,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { notify } from '../shell/toasts';
import { usePeopleNames } from '../shell/people-names';
import { readableOf, useUsers } from './use-settings';
import type { UserView } from './settings-model';
import { ImpactPreview } from './StatutsView';
import type { TrackerAdminView } from './tracker-fields-model';
import { useTrackerAdminWrites } from './use-tracker-settings';

/**
 * La section Administrateurs de `/p/:p/parametres/trackers/:tracker` (lot L64, phase J) : les administrateurs
 * délégués du tracker (`GET …/admins`) et leur date de nomination.
 *
 * La désignation (`PUT/DELETE …/admins/{subject}`) est réservée au responsable du projet et à l'administrateur
 * (`requireManager` côté serveur) : la section l'affiche en lecture seule sinon. Règle de la phase J : chaque
 * fenêtre affiche l'aperçu d'impact calculé côté client **avant** le bouton de validation (B-19).
 */
export function AdministrateursView({
  project,
  tracker,
  admins,
  adminsReload,
  canManage,
}: {
  project: string;
  tracker: string;
  admins: readonly TrackerAdminView[];
  adminsReload: () => void;
  /** Responsable du projet (admin ou `manager` désigné) : seul habilité à désigner/retirer. */
  canManage: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const A = t.settings.tracker.administrateurs;
  const writes = useTrackerAdminWrites(project, tracker, adminsReload);
  const users = useUsers(canManage);
  // une délégation sans nom rendu par l'API se nomme par l'annuaire lisible, jamais par l'identifiant de compte
  const people = usePeopleNames(project);

  const [addOpen, setAddOpen] = useState(false);
  const [revokeFor, setRevokeFor] = useState<TrackerAdminView | null>(null);

  const day = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
    } catch {
      return new Intl.DateTimeFormat('fr', { dateStyle: 'medium' });
    }
  }, [locale]);
  const dateOf = (iso: string | null): string => {
    if (iso === null) return '—';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : day.format(d);
  };

  const nameOf = (a: TrackerAdminView) => a.name ?? people.nameOf(a.subject);

  const columns = useMemo<TableColumn<TrackerAdminView>[]>(
    () => [
      {
        id: 'person',
        header: A.table.person,
        accessor: (row) => nameOf(row),
        cell: (row) => (
          <span className="ath-settings__person">
            <span>{nameOf(row)}</span>
          </span>
        ),
      },
      {
        id: 'grantedAt',
        header: A.table.grantedAt,
        accessor: (row) => row.grantedAt ?? '',
        cell: (row) => dateOf(row.grantedAt),
        width: 'sm',
      },
      ...(canManage
        ? [
            {
              id: 'actions',
              header: A.table.actions,
              accessor: (row: TrackerAdminView) => row.subject,
              width: 'xs' as const,
              sortable: false,
              cell: (row: TrackerAdminView) => (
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
                    label={A.actions.menu(nameOf(row))}
                    menuLabel={A.actions.menu(nameOf(row))}
                    items={[{ id: 'revoke', label: A.actions.revoke, tone: 'danger' as const }]}
                    onAction={(action) => {
                      if (action === 'revoke') setRevokeFor(row);
                    }}
                  />
                </span>
              ),
            },
          ]
        : []),
    ],
    [A, canManage, day, people.nameOf],
  );

  const messages: TableMessages = A.table.messages;

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-administrateurs-title">
      <div className="ath-settings__head">
        <h2 className="ath-settings__section-title" id="ath-settings-administrateurs-title">
          {A.title}
        </h2>
        {canManage ? (
          <Button variant="primary" onPress={() => setAddOpen(true)}>
            {A.add}
          </Button>
        ) : null}
      </div>
      <p className="ath-page__lead">{A.intro(tracker)}</p>
      {!canManage ? <p className="ath-settings__muted">{A.reserved}</p> : null}
      {admins.length === 0 ? (
        <p className="ath-settings__empty">{A.empty}</p>
      ) : (
        <Table
          label={A.table.tableLabel(tracker)}
          columns={columns}
          rows={admins as TrackerAdminView[]}
          getRowId={(row) => row.subject}
          getRowLabel={(row) => nameOf(row)}
          messages={messages}
        />
      )}
      {canManage ? (
        <>
          <AddAdminDialog
            open={addOpen}
            onOpenChange={setAddOpen}
            tracker={tracker}
            admins={admins}
            users={users.state.status === 'ready' ? users.state.value : []}
            writes={writes}
          />
          <RevokeAdminDialog
            admin={revokeFor}
            name={revokeFor !== null ? nameOf(revokeFor) : ''}
            onClose={() => setRevokeFor(null)}
            tracker={tracker}
            writes={writes}
          />
        </>
      ) : null}
    </section>
  );
}

/** `PUT …/admins/{subject}` : désigne un administrateur délégué, aperçu d'impact avant validation. */
function AddAdminDialog({
  open,
  onOpenChange,
  tracker,
  admins,
  users,
  writes,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  tracker: string;
  admins: readonly TrackerAdminView[];
  users: readonly UserView[];
  writes: ReturnType<typeof useTrackerAdminWrites>;
}) {
  const t = useT();
  const A = t.settings.tracker.administrateurs;
  const D = A.dialogs.add;
  const [subject, setSubject] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const options = useMemo(() => {
    const granted = new Set(admins.map((a) => a.subject));
    return users
      .filter((u) => !granted.has(u.subject))
      .map((u) => ({ id: u.subject, label: `${u.displayName} (${u.username})` }));
  }, [users, admins]);
  const chosen = users.find((u) => u.subject === subject) ?? null;
  const chosenLabel = chosen !== null ? `${chosen.displayName} (${chosen.username})` : subject;
  const valid = subject !== '';

  const submit = async () => {
    if (!valid) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.grant(subject);
      onOpenChange(false);
      setSubject('');
      notify({ message: A.notifications.granted(chosenLabel) });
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
            isDisabled={!valid}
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
          hint={D.personHint}
          options={options}
          value={subject}
          onChange={setSubject}
        />
        <ImpactPreview title={A.impact.title}>
          {valid ? (
            <>
              <p>{A.impact.grant(chosenLabel, tracker)}</p>
              <p className="ath-settings__impact-note">{A.impact.clientNote}</p>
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

/** `DELETE …/admins/{subject}` : retire un administrateur délégué, confirmation avec aperçu d'impact. */
function RevokeAdminDialog({
  admin,
  name,
  onClose,
  tracker,
  writes,
}: {
  admin: TrackerAdminView | null;
  name: string;
  onClose: () => void;
  tracker: string;
  writes: ReturnType<typeof useTrackerAdminWrites>;
}) {
  const t = useT();
  const A = t.settings.tracker.administrateurs;
  const D = A.dialogs.revoke;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const open = admin !== null;

  const submit = async () => {
    if (admin === null) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.revoke(admin.subject);
      onClose();
      notify({ message: A.notifications.revoked(name) });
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
      title={admin !== null ? D.title(name) : D.title('')}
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
      {admin !== null ? (
        <ImpactPreview title={A.impact.title}>
          <p>{A.impact.revoke(name, tracker)}</p>
          <p className="ath-settings__impact-note">{A.impact.clientNote}</p>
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
