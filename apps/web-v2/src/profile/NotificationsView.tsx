import { useEffect, useState } from 'react';
import { Button, ErrorState, Select, Skeleton, Switch } from '@athena/ui-v2';
import { useT } from '../i18n';
import { useShell } from '../shell/shell-context';
import { notify } from '../shell/toasts';
import {
  DIGEST_HOURS,
  FALLBACK_TIMEZONES,
  NOTIFY_EVENTS,
  canWriteProfile,
  defaultTimezoneOf,
  timezoneChoicesOf,
  type DigestForm,
  type NotifyEvent,
} from './profile-model';
import { readableOf, useDigest, useNotifyPrefs } from './use-profile';
import './profile.css';

/**
 * L'onglet « Notifications » de `/profil` (lot L70) : une bascule par événement
 * (`PUT /v1/me/notification-prefs/{event}`) et le résumé quotidien par courriel
 * (`PUT /v1/me/notification-digest` : activé, heure, fuseau, langue). Sans droit d'écriture (B-04, B-05),
 * les commandes sont inactives. Un refus du rôle rend la section indisponible, pas en panne.
 */
export function NotificationsView({ enabled }: { enabled: boolean }) {
  const t = useT();
  const N = t.profile.notifications;
  const shell = useShell();
  const canWrite = canWriteProfile(shell.roles);
  const prefs = useNotifyPrefs(enabled);
  const digest = useDigest(enabled);
  const [values, setValues] = useState<Record<NotifyEvent, boolean> | null>(null);

  useEffect(() => {
    if (prefs.state.status === 'ready') setValues(prefs.state.value);
  }, [prefs.state]);

  if (!enabled) return <p className="ath-profile__muted">{t.profile.unavailable}</p>;

  const toggle = async (event: NotifyEvent, value: boolean) => {
    if (!values) return;
    setValues({ ...values, [event]: value });
    try {
      await prefs.setPref(event, value);
      notify({ message: N.saved });
    } catch (error) {
      setValues(values);
      notify({ message: t.profile.saveFailed(readableOf(error)) });
    }
  };

  return (
    <div className="ath-profile__block">
      <section className="ath-profile__section" aria-labelledby="ath-profile-events">
        <h2 className="ath-profile__title" id="ath-profile-events">
          {N.events.title}
        </h2>
        <p className="ath-profile__muted">{N.events.hint}</p>
        {prefs.state.status === 'loading' ? (
          <Skeleton label={N.events.title} lines={7} />
        ) : prefs.state.status === 'unavailable' ? (
          <p className="ath-profile__muted">{t.profile.unavailable}</p>
        ) : prefs.state.status === 'error' ? (
          <ErrorState
            title={prefs.state.message}
            retry={{ label: t.profile.retry, onPress: prefs.reload }}
            headingLevel={3}
          />
        ) : values === null ? null : (
          <ul className="ath-profile__events">
            {NOTIFY_EVENTS.map((event) => (
              <li className="ath-profile__event" key={event}>
                <Switch
                  isSelected={values[event]}
                  isDisabled={!canWrite}
                  aria-label={N.events.label(t.inbox.eventNames[event] ?? event)}
                  onChange={(next) => void toggle(event, next)}
                >
                  {t.inbox.eventNames[event] ?? event}
                </Switch>
              </li>
            ))}
          </ul>
        )}
      </section>
      <DigestBlock canWrite={canWrite} digest={digest} />
    </div>
  );
}

/** Le résumé quotidien par courriel (`GET/PUT /v1/me/notification-digest`). */
function DigestBlock({
  canWrite,
  digest,
}: {
  canWrite: boolean;
  digest: ReturnType<typeof useDigest>;
}) {
  const t = useT();
  const D = t.profile.notifications.digest;
  const [form, setForm] = useState<DigestForm | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (digest.state.status === 'ready') {
      const { enabled: on, hour, timezone, locale } = digest.state.value;
      setForm({ enabled: on, hour, timezone, locale });
    }
  }, [digest.state]);

  const timezones = timezoneChoicesOf(supportedTimezones());

  const submit = async () => {
    if (!form) return;
    setPending(true);
    setFailure(null);
    try {
      await digest.save(form);
      notify({ message: D.saved });
    } catch (error) {
      setFailure(t.profile.saveFailed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="ath-profile__section" aria-labelledby="ath-profile-digest">
      <h2 className="ath-profile__title" id="ath-profile-digest">
        {D.title}
      </h2>
      <p className="ath-profile__muted">{D.hint}</p>
      {digest.state.status === 'loading' ? (
        <Skeleton label={D.title} lines={4} />
      ) : digest.state.status === 'unavailable' ? (
        <p className="ath-profile__muted">{t.profile.unavailable}</p>
      ) : digest.state.status === 'error' ? (
        <ErrorState
          title={digest.state.message}
          retry={{ label: t.profile.retry, onPress: digest.reload }}
          headingLevel={3}
        />
      ) : form === null ? null : (
        <div className="ath-profile__fields">
          {digest.state.status === 'ready' && !digest.state.value.available ? (
            <p className="ath-profile__muted">{D.unavailableServer}</p>
          ) : null}
          <Switch
            isSelected={form.enabled}
            isDisabled={!canWrite}
            onChange={(next) => setForm((f) => (f ? { ...f, enabled: next } : f))}
          >
            {D.enabled}
          </Switch>
          <Select
            label={D.hour}
            options={DIGEST_HOURS.map((h) => ({ id: String(h), label: D.hourLabel(h) }))}
            value={String(form.hour)}
            isDisabled={!canWrite || !form.enabled}
            onChange={(v) => setForm((f) => (f ? { ...f, hour: Number(v) } : f))}
          />
          <Select
            label={D.timezone}
            options={timezones.map((z) => ({ id: z, label: z }))}
            value={timezones.includes(form.timezone) ? form.timezone : defaultTimezoneOf(timezones)}
            isDisabled={!canWrite || !form.enabled}
            onChange={(v) => setForm((f) => (f ? { ...f, timezone: v } : f))}
          />
          <Select
            label={D.locale}
            options={[
              { id: 'fr', label: t.appearance.languages.fr, lang: 'fr' },
              { id: 'en', label: t.appearance.languages.en, lang: 'en' },
            ]}
            value={form.locale}
            isDisabled={!canWrite || !form.enabled}
            onChange={(v) => setForm((f) => (f ? { ...f, locale: v as DigestForm['locale'] } : f))}
          />
          {canWrite ? (
            <div className="ath-profile__actions">
              <Button variant="primary" isPending={pending} onPress={() => void submit()}>
                {D.save}
              </Button>
            </div>
          ) : null}
          {failure !== null ? <p className="ath-form__error">{failure}</p> : null}
        </div>
      )}
    </section>
  );
}

/** `Intl.supportedValuesOf('timeZone')` quand le navigateur l'a, sinon `null` (liste de repli). */
function supportedTimezones(): readonly string[] | null {
  try {
    if (typeof Intl !== 'undefined' && 'supportedValuesOf' in Intl)
      return Intl.supportedValuesOf('timeZone' as never) as readonly string[];
  } catch {
    // repli
  }
  return FALLBACK_TIMEZONES as unknown as readonly string[] | null;
}
