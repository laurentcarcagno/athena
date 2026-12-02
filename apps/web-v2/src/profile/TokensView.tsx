import { useState } from 'react';
import {
  Button,
  ErrorState,
  KeyChip,
  Modal,
  Radio,
  RadioGroup,
  Select,
  Skeleton,
  TextField,
} from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { notify } from '../shell/toasts';
import { formatDay } from '../ticket/format';
import {
  PAT_EXPIRY_CHOICES,
  PAT_SCOPES,
  patBodyOf,
  type PatForm,
  type PatScope,
  type PatView,
} from './profile-model';
import { readableOf, usePats } from './use-profile';
import './profile.css';

/**
 * L'onglet « Jetons d'accès » de `/profil` (lot L70) : la liste de mes jetons (`GET /v1/me/tokens` — nom,
 * portée, préfixe, dates, état), la création (`POST /v1/me/tokens` : le jeton en clair n'est renvoyé qu'une
 * fois, affiché dans une fenêtre dédiée) et la révocation avec confirmation (`DELETE /v1/me/tokens/{id}`).
 * Un jeton ne peut pas en gérer un autre : l'API le refuse (403), dit tel quel.
 */
export function TokensView() {
  const t = useT();
  const J = t.profile.jetons;
  const pats = usePats(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [created, setCreated] = useState<{ token: string; view: PatView } | null>(null);
  const [revoking, setRevoking] = useState<PatView | null>(null);

  return (
    <div className="ath-profile__block">
      <div className="ath-profile__head">
        <h2 className="ath-profile__title">{J.title}</h2>
        {pats.state.status === 'ready' ? (
          <Button variant="primary" onPress={() => setCreateOpen(true)}>
            {J.create}
          </Button>
        ) : null}
      </div>
      <p className="ath-profile__muted">{J.hint}</p>
      {pats.state.status === 'loading' ? (
        <Skeleton label={J.title} lines={4} />
      ) : pats.state.status === 'unavailable' ? (
        <p className="ath-profile__muted">{t.profile.unavailable}</p>
      ) : pats.state.status === 'error' ? (
        <ErrorState
          title={pats.state.message}
          retry={{ label: t.profile.retry, onPress: pats.reload }}
          headingLevel={3}
        />
      ) : pats.state.value.length === 0 ? (
        <p className="ath-profile__muted">{J.empty}</p>
      ) : (
        <div className="ath-profile__table">
          <table>
            <caption>{J.table.caption}</caption>
            <thead>
              <tr>
                <th scope="col">{J.table.columns.name}</th>
                <th scope="col">{J.table.columns.scope}</th>
                <th scope="col">{J.table.columns.prefix}</th>
                <th scope="col">{J.table.columns.createdAt}</th>
                <th scope="col">{J.table.columns.expiresAt}</th>
                <th scope="col">{J.table.columns.lastUsedAt}</th>
                <th scope="col">{J.table.columns.state}</th>
                <th scope="col">{J.table.columns.actions}</th>
              </tr>
            </thead>
            <tbody>
              {pats.state.value.map((pat) => (
                <PatRow key={pat.id} pat={pat} onRevoke={() => setRevoking(pat)} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <CreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(created) => {
          setCreateOpen(false);
          setCreated(created);
          pats.reload();
          notify({ message: J.created });
        }}
      />
      {created !== null ? (
        <Modal
          isOpen
          onOpenChange={(next) => {
            if (!next) setCreated(null);
          }}
          size="sm"
          title={J.createdDialog.title}
          closeLabel={J.createdDialog.close}
          footer={(close) => (
            <Button variant="primary" onPress={close}>
              {J.createdDialog.close}
            </Button>
          )}
        >
          <div className="ath-form">
            <p className="ath-profile__muted">{J.createdDialog.hint}</p>
            <p className="ath-profile__token" aria-label={created.view.name}>
              {created.token}
            </p>
          </div>
        </Modal>
      ) : null}
      {revoking !== null ? (
        <RevokeDialog
          pat={revoking}
          onClose={() => setRevoking(null)}
          onRevoked={() => {
            setRevoking(null);
            pats.reload();
            notify({ message: J.revoked });
          }}
        />
      ) : null}
    </div>
  );
}

/** Une ligne de la table : état déduit (révoqué, expiré, actif), révocation avec confirmation. */
function PatRow({ pat, onRevoke }: { pat: PatView; onRevoke: () => void }) {
  const t = useT();
  const J = t.profile.jetons;
  const locale = useLocale();
  const state =
    pat.revokedAt !== null
      ? 'revoked'
      : new Date(pat.expiresAt) <= new Date()
        ? 'expired'
        : 'active';
  const day = (iso: string | null) =>
    iso === null ? J.table.never : formatDay(iso.slice(0, 10), locale);
  return (
    <tr>
      <td>{pat.name}</td>
      <td>{J.table.scopes[pat.scope]}</td>
      <td>
        <KeyChip variant="boxed" size="sm">
          {pat.prefix}
        </KeyChip>
      </td>
      <td>{day(pat.createdAt)}</td>
      <td>{day(pat.expiresAt)}</td>
      <td>{day(pat.lastUsedAt)}</td>
      <td>{J.table.states[state]}</td>
      <td>
        {state === 'active' ? (
          <Button variant="danger" size="sm" onPress={onRevoke}>
            {J.table.revoke}
          </Button>
        ) : null}
      </td>
    </tr>
  );
}

/** La fenêtre de création : nom, portée, expiration (miroir du `PatInput` de l'API). */
function CreateDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (created: { token: string; view: PatView }) => void;
}) {
  const t = useT();
  const D = t.profile.jetons.createDialog;
  const pats = usePats(false);
  const [form, setForm] = useState<PatForm>({ name: '', scope: 'read', expiresInDays: 90 });
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    if (pending) return;
    if (patBodyOf(form) === null) {
      setFailure(D.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      onCreated(await pats.create(form));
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
          <Button
            variant="secondary"
            onPress={() => {
              close();
              onOpenChange(false);
            }}
          >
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
          hint={D.nameHint}
          value={form.name}
          maxLength={100}
          onChange={(v) => setForm((f) => ({ ...f, name: v }))}
        />
        <RadioGroup
          label={D.scope}
          value={form.scope}
          onChange={(v) => setForm((f) => ({ ...f, scope: v as PatScope }))}
        >
          {PAT_SCOPES.map((s) => (
            <Radio key={s} value={s}>
              {D.scopes[s]}
            </Radio>
          ))}
        </RadioGroup>
        <Select
          label={D.expiresInDays}
          options={PAT_EXPIRY_CHOICES.map((d) => ({
            id: String(d),
            label: D.expiresInDaysLabel(d),
          }))}
          value={String(form.expiresInDays)}
          onChange={(v) => setForm((f) => ({ ...f, expiresInDays: Number(v) }))}
        />
        {failure !== null ? <p className="ath-form__error">{failure}</p> : null}
      </div>
    </Modal>
  );
}

/** La confirmation de révocation (`DELETE /v1/me/tokens/{id}`). */
function RevokeDialog({
  pat,
  onClose,
  onRevoked,
}: {
  pat: PatView;
  onClose: () => void;
  onRevoked: () => void;
}) {
  const t = useT();
  const D = t.profile.jetons.revokeDialog;
  const pats = usePats(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    setPending(true);
    setFailure(null);
    try {
      await pats.revoke(pat.id);
      onRevoked();
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="sm"
      title={D.title}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button variant="danger" isPending={pending} onPress={() => void submit()}>
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <p>{D.body(pat.name)}</p>
        {failure !== null ? <p className="ath-form__error">{failure}</p> : null}
      </div>
    </Modal>
  );
}
