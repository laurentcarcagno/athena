import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Button,
  Checkbox,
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
import { useSession } from '../session/session';
import { bcp47, formatDay } from '../ticket/format';
import { formatHM } from '../work/work-model';
import { notify } from '../shell/toasts';
import { readableOf, useAbsences, useAvailabilities } from './use-capacity';
import {
  ABSENCE_KINDS,
  absenceBodyOf,
  availabilityBodyOf,
  personneOf,
  withParam,
  type Absence,
  type Availability,
  type PersonCapacity,
} from './capacity-model';
import { usePeopleNames } from '../shell/people-names';
import './capacity.css';

/**
 * Les panneaux de la personne choisie (`?personne=`, soi par défaut) sur l'onglet Capacité : ses
 * disponibilités déclarées (`GET/POST/DELETE /v1/capacity/availability`) et ses absences
 * (`GET/POST/DELETE /v1/capacity/absences`). La personne se choisit dans l'adresse parmi les personnes
 * visibles de la vue de capacité.
 */
export function PersonPanels({ people }: { people: readonly PersonCapacity[] }) {
  const t = useT();
  const K = t.capacity;
  const { search, pathname } = useLocation();
  const navigate = useNavigate();
  const session = useSession();
  const me = session.state.status === 'ready' ? (session.state.session.user?.id ?? '') : '';
  const personne = personneOf(search) ?? me;

  const options: SelectOption[] = people.map((p) => ({ id: p.subject, label: p.name }));
  // la personne choisie se nomme (vue de capacité, sinon annuaire lisible) : jamais son identifiant de compte
  const names = usePeopleNames();
  const personName = people.find((p) => p.subject === personne)?.name ?? names.nameOf(personne);
  const avail = useAvailabilities(personne);
  const absences = useAbsences(personne);

  const [avDialog, setAvDialog] = useState(false);
  const [abDialog, setAbDialog] = useState(false);
  // Les lectures de la vue sont rechargées par le parent (SSE) ; après une écriture, on recharge les deux listes.
  const reloadBoth = () => {
    avail.reload();
    absences.reload();
  };

  return (
    <>
      <section className="ath-capacity__section" aria-label={K.person.label}>
        <div className="ath-capacity__head">
          {options.length > 0 ? (
            <Select
              label={K.person.label}
              className="ath-capacity__select"
              options={options}
              placeholder={K.person.placeholder}
              value={personne}
              onChange={(v) =>
                navigate(`${pathname}${withParam(search, 'personne', v === me ? null : v)}`)
              }
            />
          ) : null}
        </div>
        <AvailabilityPanel
          state={avail.state}
          reload={avail.reload}
          open={avDialog}
          onOpenChange={setAvDialog}
          subject={personne}
          personName={personName}
          onChanged={reloadBoth}
        />
        <AbsencePanel
          state={absences.state}
          reload={absences.reload}
          open={abDialog}
          onOpenChange={setAbDialog}
          subject={personne}
          personName={personName}
          onChanged={reloadBoth}
        />
      </section>
    </>
  );
}

// — Disponibilités ———————————————————————————————————————————————————————————————

function AvailabilityPanel({
  state,
  reload,
  open,
  onOpenChange,
  subject,
  personName,
  onChanged,
}: {
  state: ReturnType<typeof useAvailabilities>['state'];
  reload: () => void;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  subject: string;
  personName: string;
  onChanged: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const A = t.capacity.availability;
  const rows = state.status === 'ready' ? state.value : null;
  return (
    <div className="ath-capacity__block">
      <div className="ath-capacity__head">
        <h2 className="ath-capacity__title">{A.title}</h2>
        <Button variant="secondary" size="sm" onPress={() => onOpenChange(true)}>
          {A.add}
        </Button>
      </div>
      {state.status === 'loading' ? (
        <Skeleton label={A.loading} lines={2} />
      ) : state.status === 'error' ? (
        <ErrorState
          title={A.loadError.title}
          retry={{ label: A.loadError.retry, onPress: reload }}
          headingLevel={3}
        />
      ) : rows === null || rows.length === 0 ? (
        <p className="ath-capacity__empty">{A.empty}</p>
      ) : (
        <div className="ath-capacity__table">
          <table>
            <caption>{A.caption(personName)}</caption>
            <thead>
              <tr>
                <th scope="col">{A.columns.from}</th>
                <th scope="col">{A.columns.to}</th>
                <th scope="col">{A.columns.ratio}</th>
                <th scope="col">{A.columns.workday}</th>
                <th scope="col">{A.columns.actions}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <AvailabilityRow key={row.id} row={row} locale={locale} onRemoved={onChanged} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <AvailabilityDialog
        open={open}
        onOpenChange={onOpenChange}
        subject={subject}
        onSaved={() => {
          onChanged();
          notify({ message: A.added });
        }}
      />
    </div>
  );
}

function AvailabilityRow({
  row,
  locale,
  onRemoved,
}: {
  row: Availability;
  locale: ReturnType<typeof useLocale>;
  onRemoved: () => void;
}) {
  const t = useT();
  const A = t.capacity.availability;
  const [pending, setPending] = useState(false);
  const remove = async () => {
    setPending(true);
    try {
      await api('DELETE', `/v1/capacity/availability/${encodeURIComponent(row.id)}`);
      onRemoved();
      notify({ message: A.removed });
    } catch {
      setPending(false);
    }
  };
  const day = (iso: string | null) =>
    iso ? <time dateTime={iso}>{formatDay(iso, locale)}</time> : A.openEnded;
  return (
    <tr>
      <td>{day(row.from)}</td>
      <td>{day(row.to)}</td>
      <td className="ath-capacity__num">{A.ratioOf(Math.round(row.ratio * 100))}</td>
      <td className="ath-capacity__num">
        {row.workdayMinutes !== null ? formatHM(row.workdayMinutes) : '—'}
      </td>
      <td>
        <Button
          variant="ghost"
          size="sm"
          isPending={pending}
          aria-label={A.removeLabel(row.from)}
          onPress={() => void remove()}
        >
          {A.remove}
        </Button>
      </td>
    </tr>
  );
}

/** La modale « Ajouter une disponibilité » : `POST /v1/capacity/availability`. */
function AvailabilityDialog({
  open,
  onOpenChange,
  subject,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  subject: string;
  onSaved: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const D = t.capacity.availability.dialog;
  const [form, setForm] = useState({ from: '', to: '', ratio: '100', workday: '' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    const body = availabilityBodyOf({
      subject,
      from: form.from,
      to: form.to,
      ratioPercent: form.ratio,
      workday: form.workday,
    });
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api('POST', '/v1/capacity/availability', body);
      onOpenChange(false);
      setForm({ from: '', to: '', ratio: '100', workday: '' });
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
          label={D.ratio}
          type="number"
          value={form.ratio}
          onChange={(v) => setForm((f) => ({ ...f, ratio: v }))}
        />
        <TextField
          label={D.workday}
          hint={D.workdayHint}
          value={form.workday}
          onChange={(v) => setForm((f) => ({ ...f, workday: v }))}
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

// — Absences —————————————————————————————————————————————————————————————————————

function AbsencePanel({
  state,
  reload,
  open,
  onOpenChange,
  subject,
  personName,
  onChanged,
}: {
  state: ReturnType<typeof useAbsences>['state'];
  reload: () => void;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  subject: string;
  personName: string;
  onChanged: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const A = t.capacity.absences;
  const rows = state.status === 'ready' ? state.value : null;
  return (
    <div className="ath-capacity__block">
      <div className="ath-capacity__head">
        <h2 className="ath-capacity__title">{A.title}</h2>
        <Button variant="secondary" size="sm" onPress={() => onOpenChange(true)}>
          {A.add}
        </Button>
      </div>
      {state.status === 'loading' ? (
        <Skeleton label={A.loading} lines={2} />
      ) : state.status === 'error' ? (
        <ErrorState
          title={A.loadError.title}
          retry={{ label: A.loadError.retry, onPress: reload }}
          headingLevel={3}
        />
      ) : rows === null || rows.length === 0 ? (
        <p className="ath-capacity__empty">{A.empty}</p>
      ) : (
        <div className="ath-capacity__table">
          <table>
            <caption>{A.caption(personName)}</caption>
            <thead>
              <tr>
                <th scope="col">{A.columns.from}</th>
                <th scope="col">{A.columns.to}</th>
                <th scope="col">{A.columns.kind}</th>
                <th scope="col">{A.columns.halfDay}</th>
                <th scope="col">{A.columns.actions}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <AbsenceRow key={row.id} row={row} locale={locale} onRemoved={onChanged} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <AbsenceDialog
        open={open}
        onOpenChange={onOpenChange}
        subject={subject}
        onSaved={() => {
          onChanged();
          notify({ message: A.added });
        }}
      />
    </div>
  );
}

function AbsenceRow({
  row,
  locale,
  onRemoved,
}: {
  row: Absence;
  locale: ReturnType<typeof useLocale>;
  onRemoved: () => void;
}) {
  const t = useT();
  const A = t.capacity.absences;
  const [pending, setPending] = useState(false);
  const remove = async () => {
    setPending(true);
    try {
      await api('DELETE', `/v1/capacity/absences/${encodeURIComponent(row.id)}`);
      onRemoved();
      notify({ message: A.removed });
    } catch {
      setPending(false);
    }
  };
  const kind = A.kinds[row.kind as keyof typeof A.kinds] ?? A.kinds.null;
  return (
    <tr>
      <td>
        <time dateTime={row.from}>{formatDay(row.from, locale)}</time>
      </td>
      <td>
        <time dateTime={row.to}>{formatDay(row.to, locale)}</time>
      </td>
      <td>{kind}</td>
      <td>{row.halfDay ? A.yes : A.no}</td>
      <td>
        <Button
          variant="ghost"
          size="sm"
          isPending={pending}
          aria-label={A.removeLabel(row.from)}
          onPress={() => void remove()}
        >
          {A.remove}
        </Button>
      </td>
    </tr>
  );
}

/** La modale « Ajouter une absence » : `POST /v1/capacity/absences`. */
function AbsenceDialog({
  open,
  onOpenChange,
  subject,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  subject: string;
  onSaved: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const D = t.capacity.absences.dialog;
  const [form, setForm] = useState({ from: '', to: '', halfDay: false, kind: 'leave' });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    const body = absenceBodyOf({ subject, ...form });
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api('POST', '/v1/capacity/absences', body);
      onOpenChange(false);
      setForm({ from: '', to: '', halfDay: false, kind: 'leave' });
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
        <DatePicker
          label={D.from}
          value={form.from || null}
          locale={bcp47(locale)}
          messages={D.dates}
          onChange={(v) => setForm((f) => ({ ...f, from: v ?? '' }))}
        />
        <DatePicker
          label={D.to}
          isDisabled={form.halfDay}
          value={form.halfDay ? form.from || null : form.to || null}
          locale={bcp47(locale)}
          messages={D.dates}
          onChange={(v) => setForm((f) => ({ ...f, to: v ?? '' }))}
        />
        <Checkbox
          isSelected={form.halfDay}
          onChange={(v) => setForm((f) => ({ ...f, halfDay: v }))}
        >
          {D.halfDay}
        </Checkbox>
        <Select
          label={D.kind}
          options={ABSENCE_KINDS.map((k) => ({
            id: k,
            label: t.capacity.absences.kinds[k],
          }))}
          value={form.kind}
          onChange={(v) => setForm((f) => ({ ...f, kind: v }))}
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
