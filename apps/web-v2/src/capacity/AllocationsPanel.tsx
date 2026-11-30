import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Button,
  DatePicker,
  ErrorState,
  Modal,
  Select,
  Skeleton,
  TextField,
  type SelectOption,
} from '@athena/ui-v2';
import { api } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { useProjectList } from '../shell/data';
import { bcp47, formatDay } from '../ticket/format';
import { notify } from '../shell/toasts';
import { fteOf, totalFteOf, type Allocation } from '../reports/charge-model';
import { readableOf, useAllocations } from './use-capacity';
import { allocationBodyOf, projetOf, withParam } from './capacity-model';
import './capacity.css';

/** Les rôles qui ajoutent ou retirent une allocation, comme l'API (`Allocation_add`/`Allocation_remove`). */
const ALLOC_WRITE_ROLES: readonly ('admin' | 'pm')[] = ['admin', 'pm'];

/**
 * Le panneau « Allocations en ETP » de l'onglet Capacité : le projet se choisit dans l'adresse (`?projet=`),
 * lu dans `GET /v1/projects` ; ses allocations (`GET /v1/projects/:p/allocations`, en ETP — personne ou
 * besoin générique équipe × rôle) ; ajout (`POST …/allocations`) et retrait (`DELETE …/allocations/:id`)
 * réservés à admin et pm, comme l'API.
 */
export function AllocationsPanel() {
  const t = useT();
  const locale = useLocale();
  const A = t.capacity.allocations;
  const { search, pathname } = useLocation();
  const navigate = useNavigate();
  const shell = useShell();
  const projects = useProjectList(true);
  const projet = projetOf(search);
  const allocations = useAllocations(projet);
  const canWrite = hasAny(shell.roles, ALLOC_WRITE_ROLES);

  const [dialog, setDialog] = useState(false);

  const projectOptions: SelectOption[] = (projects ?? []).map((p) => ({
    id: p.key,
    label: `${p.key} — ${p.name}`,
  }));

  const rows = allocations.state.status === 'ready' ? allocations.state.value : null;

  return (
    <section className="ath-capacity__section" aria-labelledby="ath-capacity-allocations">
      <div className="ath-capacity__head">
        <h2 className="ath-capacity__title" id="ath-capacity-allocations">
          {A.title}
        </h2>
        {projects !== null && projects.length > 0 ? (
          <Select
            label={A.project.label}
            className="ath-capacity__select"
            options={projectOptions}
            placeholder={A.project.placeholder}
            value={projet ?? ''}
            onChange={(v) =>
              navigate(`${pathname}${withParam(search, 'projet', v === '' ? null : v)}`)
            }
          />
        ) : null}
        {canWrite && projet !== null ? (
          <Button variant="secondary" size="sm" onPress={() => setDialog(true)}>
            {A.add}
          </Button>
        ) : null}
      </div>
      {projet === null ? (
        <p className="ath-capacity__empty">{A.emptyProject}</p>
      ) : allocations.state.status === 'loading' ? (
        <Skeleton label={A.loading} lines={3} />
      ) : allocations.state.status === 'error' ? (
        <ErrorState
          title={A.loadError.title}
          retry={{ label: A.loadError.retry, onPress: allocations.reload }}
          headingLevel={3}
        />
      ) : rows === null || rows.length === 0 ? (
        <p className="ath-capacity__empty">{A.empty}</p>
      ) : (
        <>
          <p className="ath-capacity__subtitle">
            {A.summary(rows.length, fteOf(totalFteOf(rows), locale))}
          </p>
          <div className="ath-capacity__table">
            <table>
              <caption>{A.caption(projet)}</caption>
              <thead>
                <tr>
                  <th scope="col">{A.columns.who}</th>
                  <th scope="col">{A.columns.from}</th>
                  <th scope="col">{A.columns.to}</th>
                  <th scope="col">{A.columns.fte}</th>
                  {canWrite ? <th scope="col">{A.columns.actions}</th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <AllocationRow
                    key={row.id}
                    row={row}
                    project={projet}
                    locale={locale}
                    canWrite={canWrite}
                    onRemoved={allocations.reload}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {!canWrite && projet !== null ? <p className="ath-capacity__hint">{A.reserved}</p> : null}
      <AllocationDialog
        open={dialog}
        onOpenChange={setDialog}
        project={projet ?? ''}
        onSaved={() => {
          allocations.reload();
          notify({ message: A.added });
        }}
      />
    </section>
  );
}

/** Une ligne d'allocation : personne (ou équipe × rôle), plage de dates et ETP. */
function AllocationRow({
  row,
  project,
  locale,
  canWrite,
  onRemoved,
}: {
  row: Allocation;
  project: string;
  locale: ReturnType<typeof useLocale>;
  canWrite: boolean;
  onRemoved: () => void;
}) {
  const t = useT();
  const A = t.capacity.allocations;
  const [pending, setPending] = useState(false);
  const who = row.subject ?? A.teamRole(row.team ?? '', row.roleLabel ?? '');
  const day = (iso: string | null) =>
    iso ? <time dateTime={iso}>{formatDay(iso, locale)}</time> : A.openEnded;
  const remove = async () => {
    setPending(true);
    try {
      await api(
        'DELETE',
        `/v1/projects/${encodeURIComponent(project)}/allocations/${encodeURIComponent(row.id)}`,
      );
      onRemoved();
      notify({ message: A.removed });
    } catch {
      setPending(false);
    }
  };
  return (
    <tr>
      <td className={row.subject ? 'ath-capacity__mono' : undefined}>{who}</td>
      <td>{day(row.from)}</td>
      <td>{day(row.to)}</td>
      <td className="ath-capacity__num">{A.fteOf(fteOf(row.fte, locale))}</td>
      {canWrite ? (
        <td>
          <Button
            variant="ghost"
            size="sm"
            isPending={pending}
            aria-label={A.removeLabel(who)}
            onPress={() => void remove()}
          >
            {A.remove}
          </Button>
        </td>
      ) : null}
    </tr>
  );
}

/** La modale « Ajouter une allocation » : `POST /v1/projects/:p/allocations` (admin, pm). */
function AllocationDialog({
  open,
  onOpenChange,
  project,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  project: string;
  onSaved: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const D = t.capacity.allocations.dialog;
  const [form, setForm] = useState({
    subject: '',
    team: '',
    roleLabel: '',
    from: '',
    to: '',
    fte: '50',
  });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    const body = allocationBodyOf({ project, ...form, ftePercent: form.fte });
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api(
        'POST',
        `/v1/projects/${encodeURIComponent(project.toUpperCase())}/allocations`,
        body,
      );
      onOpenChange(false);
      setForm({ subject: '', team: '', roleLabel: '', from: '', to: '', fte: '50' });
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
      description={D.project}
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
          label={D.person}
          hint={D.personPlaceholder}
          mono
          value={form.subject}
          onChange={(v) => setForm((f) => ({ ...f, subject: v }))}
        />
        {form.subject.trim() === '' ? (
          <>
            <TextField
              label={D.team}
              mono
              value={form.team}
              onChange={(v) => setForm((f) => ({ ...f, team: v }))}
            />
            <TextField
              label={D.roleLabel}
              value={form.roleLabel}
              onChange={(v) => setForm((f) => ({ ...f, roleLabel: v }))}
            />
          </>
        ) : null}
        <DatePicker
          label={D.from}
          value={form.from || null}
          locale={bcp47(locale)}
          messages={D.dates}
          onChange={(v) => setForm((f) => ({ ...f, from: v ?? '' }))}
        />
        <DatePicker
          label={D.to}
          hint={D.toHint}
          value={form.to || null}
          locale={bcp47(locale)}
          messages={D.dates}
          onChange={(v) => setForm((f) => ({ ...f, to: v ?? '' }))}
        />
        <TextField
          label={D.fte}
          hint={D.fteHint}
          type="number"
          value={form.fte}
          onChange={(v) => setForm((f) => ({ ...f, fte: v }))}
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
