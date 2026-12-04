import { useEffect, useState } from 'react';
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
import { bcp47, formatDay } from '../ticket/format';
import { notify } from '../shell/toasts';
import { euroOf } from '../dashboard/widget-model';
import { useUsers } from '../capacity/use-capacity';
import { readableOf, useRates } from './use-finance';
import { rateBodyOf, type RateView } from './finance-model';
import './finance.css';
import { personLabel } from '../shell/people-names';

/**
 * L'onglet « Taux » de l'écran Finances (`/finances?onglet=taux`, lot L60) : les taux en vigueur
 * (`GET /v1/finance/rates` — par personne ou par profil, taux horaire, valide depuis) et la définition
 * d'un taux par `POST /v1/finance/rates` (une personne **ou** un profil, comme l'API ; sélecteur de
 * personne alimenté par `GET /v1/users`). Une 404 dit « module inactif ».
 */
export function TauxView() {
  const t = useT();
  const R = t.finances.taux;
  const locale = useLocale();
  const rates = useRates();
  const users = useUsers();
  const list = rates.state.status === 'ready' ? rates.state.value : null;
  const userList = users.state.status === 'ready' ? users.state.value : [];
  const people = t.people;

  const labelOf = (rate: RateView): string => {
    if (rate.subject !== null) {
      const user = userList.find((u) => u.subject === rate.subject);
      return user ? personLabel(user) : people.unknownAccount;
    }
    return rate.roleLabel ?? '';
  };

  return (
    <div className="ath-finance__block">
      <div className="ath-finance__head">
        <h2 className="ath-finance__title">{R.title}</h2>
        {rates.state.status === 'ready' ? (
          <AddRateButton users={userList} onChanged={rates.reload} />
        ) : null}
      </div>
      {rates.state.status === 'loading' ? (
        <Skeleton label={t.finances.loading} lines={4} />
      ) : rates.state.status === 'error' ? (
        <ErrorState
          title={t.finances.loadError.title}
          retry={{ label: t.finances.loadError.retry, onPress: rates.reload }}
          headingLevel={3}
        />
      ) : rates.state.status === 'off' ? (
        <p className="ath-finance__empty">{t.finances.moduleOff}</p>
      ) : rates.state.status === 'forbidden' ? (
        <p className="ath-finance__empty">{t.finances.reserved.body}</p>
      ) : list === null || list.length === 0 ? (
        <p className="ath-finance__empty">{R.empty}</p>
      ) : (
        <div className="ath-finance__table">
          <table>
            <caption>{R.table.caption}</caption>
            <thead>
              <tr>
                <th scope="col">{R.table.columns.target}</th>
                <th scope="col">{R.table.columns.kind}</th>
                <th scope="col">{R.table.columns.rate}</th>
                <th scope="col">{R.table.columns.validFrom}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r, i) => (
                <tr key={`${r.subject ?? r.roleLabel ?? ''}:${r.validFrom}:${i}`}>
                  <td className="ath-finance__mono">{labelOf(r)}</td>
                  <td>{r.subject !== null ? R.kinds.person : R.kinds.profile}</td>
                  <td className="ath-finance__mono">
                    {R.ratePerHour(euroOf(r.hourlyRate, locale))}
                  </td>
                  <td>
                    <time dateTime={r.validFrom}>{formatDay(r.validFrom, locale)}</time>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** `POST /v1/finance/rates` : définir un taux par personne ou par profil. */
function AddRateButton({
  users,
  onChanged,
}: {
  users: ReadonlyArray<{ subject: string; name: string }>;
  onChanged: () => void;
}) {
  const t = useT();
  const R = t.finances.taux;
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="primary" size="sm" onPress={() => setOpen(true)}>
        {R.add}
      </Button>
      <AddRateDialog
        open={open}
        onOpenChange={setOpen}
        users={users}
        onSaved={() => {
          onChanged();
          notify({ message: R.added });
        }}
      />
    </>
  );
}

/** La modale d'ajout d'un taux : une personne ou un profil, taux horaire et date de début. */
function AddRateDialog({
  open,
  onOpenChange,
  users,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  users: ReadonlyArray<{ subject: string; name: string }>;
  onSaved: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const D = t.finances.taux.dialogs.add;
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    kind: 'person',
    subject: '',
    roleLabel: '',
    rate: '',
    validFrom: '',
  });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    if (open) setForm({ kind: 'person', subject: '', roleLabel: '', rate: '', validFrom: today });
  }, [open, today]);
  const userOptions: SelectOption[] = users.map((u) => ({
    id: u.subject,
    label: personLabel(u),
  }));
  const submit = async () => {
    const body = rateBodyOf({
      subject: form.kind === 'person' ? form.subject : '',
      roleLabel: form.kind === 'profile' ? form.roleLabel : '',
      hourlyRate: form.rate,
      validFrom: form.validFrom,
    });
    if (body === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await api('POST', '/v1/finance/rates', body);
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
          label={D.kind.label}
          options={[
            { id: 'person', label: D.kind.person },
            { id: 'profile', label: D.kind.profile },
          ]}
          value={form.kind}
          onChange={(v) => setForm((f) => ({ ...f, kind: v }))}
        />
        {form.kind === 'person' ? (
          <Select
            label={D.person.label}
            placeholder={D.person.placeholder}
            options={userOptions}
            value={form.subject}
            onChange={(v) => setForm((f) => ({ ...f, subject: v }))}
          />
        ) : (
          <TextField
            label={D.roleLabel}
            hint={D.roleLabelHint}
            value={form.roleLabel}
            maxLength={100}
            onChange={(v) => setForm((f) => ({ ...f, roleLabel: v }))}
          />
        )}
        <TextField
          label={D.rate}
          hint={D.rateHint}
          type="number"
          value={form.rate}
          onChange={(v) => setForm((f) => ({ ...f, rate: v }))}
        />
        <DatePicker
          label={D.validFrom}
          value={form.validFrom || null}
          locale={bcp47(locale)}
          messages={D.dates}
          onChange={(v) => setForm((f) => ({ ...f, validFrom: v ?? '' }))}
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
