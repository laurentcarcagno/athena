import { useEffect, useMemo, useState } from 'react';
import { Button, DatePicker, ErrorState, Modal, Select, Skeleton, TextArea } from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { bcp47, formatDay } from '../ticket/format';
import { notify } from '../shell/toasts';
import { ImpactPreview } from './StatutsView';
import { readableOf, useUsers } from './use-settings';
import { useMeta, useMetaWrite } from './use-project-general';
import {
  META_DESCRIPTION_MAX,
  metaChangesOf,
  metaDraftOf,
  metaPatchOf,
  metaProblems,
  type Change,
  type MetaDraft,
  type MetaView,
} from './project-general-model';
import './project-general.css';

/**
 * La section Général de `/p/:p/parametres/general` (lot L75, phase L) : dates de référence (début et fin prévus),
 * sponsor, description et granularité de la capacité du projet (`GET/PATCH /v1/projects/:p/meta`). Qui ne peut pas
 * écrire lit les valeurs. « Enregistrer » ouvre l'aperçu des changements avant « Valider » (règle de la phase J).
 */
export function ProjectGeneralView({ project, canWrite }: { project: string; canWrite: boolean }) {
  const t = useT();
  const G = t.settings.general;
  const locale = useLocale();
  const meta = useMeta(project);
  const save = useMetaWrite(project, meta.reload);
  const users = useUsers(canWrite);
  const current = meta.state.status === 'ready' ? meta.state.value : null;
  const [draft, setDraft] = useState<MetaDraft | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  // le formulaire repart de la méta lue, à chaque relecture
  useEffect(() => {
    if (current !== null) setDraft(metaDraftOf(current));
  }, [current]);

  const problems = draft === null ? [] : metaProblems(draft);
  const patch = current !== null && draft !== null ? metaPatchOf(current, draft) : null;
  const changes = current !== null && patch !== null ? metaChangesOf(current, patch) : [];
  const userOptions = useMemo(
    () =>
      users.state.status === 'ready'
        ? users.state.value.map((u) => ({
            id: u.subject,
            label: `${u.displayName} (${u.username})`,
          }))
        : [],
    [users.state],
  );
  const set = (next: Partial<MetaDraft>) => setDraft((d) => (d === null ? d : { ...d, ...next }));
  const day = (value: string | null) => (value === null ? G.empty : formatDay(value, locale));

  const confirm = async () => {
    if (patch === null) return;
    setPending(true);
    setFailure(null);
    try {
      await save(patch);
      setConfirmOpen(false);
      notify({ message: G.saved });
    } catch (error) {
      setFailure(G.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  /** Une valeur lisible pour l'aperçu. */
  const shown = (change: Change, value: string | null): string => {
    if (value === null) return G.empty;
    if (change.field === 'plannedStart' || change.field === 'plannedEnd') return day(value);
    if (change.field === 'capacityGranularity')
      return G.granularity[value as 'week' | 'month'] ?? value;
    if (change.field === 'sponsorSubject') {
      const user =
        users.state.status === 'ready'
          ? users.state.value.find((u) => u.subject === value)
          : undefined;
      return (
        user?.displayName ??
        (current?.sponsorSubject === value ? (current.sponsorName ?? value) : value)
      );
    }
    return value;
  };

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-general-title">
      <h2 className="ath-settings__section-title" id="ath-settings-general-title">
        {G.title}
      </h2>
      <p className="ath-page__lead">{G.intro(project)}</p>
      {meta.state.status === 'loading' || (current !== null && draft === null) ? (
        <Skeleton label={G.loading} lines={4} />
      ) : meta.state.status === 'error' ? (
        <ErrorState
          title={G.loadError.title}
          message={meta.state.message}
          retry={{ label: G.loadError.retry, onPress: meta.reload }}
          headingLevel={3}
        />
      ) : current !== null && draft !== null && !canWrite ? (
        <ReadOnlyMeta meta={current} day={day} />
      ) : current !== null && draft !== null ? (
        <div className="ath-form">
          <div className="ath-settings__row2">
            <DatePicker
              label={G.fields.plannedStart}
              value={draft.plannedStart}
              locale={bcp47(locale)}
              messages={G.dates}
              onChange={(plannedStart) => set({ plannedStart })}
            />
            <DatePicker
              label={G.fields.plannedEnd}
              value={draft.plannedEnd}
              locale={bcp47(locale)}
              messages={G.dates}
              {...(problems.includes('order') ? { errorMessage: G.order } : {})}
              onChange={(plannedEnd) => set({ plannedEnd })}
            />
          </div>
          {users.state.status === 'error' ? (
            <p className="ath-settings__muted">
              {G.sponsorUnreadable(current.sponsorName ?? G.empty)}
            </p>
          ) : (
            <Select
              label={G.fields.sponsor}
              value={draft.sponsorSubject}
              options={[{ id: '', label: G.noSponsor }, ...userOptions]}
              onChange={(sponsorSubject) => set({ sponsorSubject })}
            />
          )}
          <TextArea
            label={G.fields.description}
            rows={4}
            value={draft.description}
            maxLength={META_DESCRIPTION_MAX}
            onChange={(description) => set({ description })}
          />
          <Select
            label={G.fields.granularity}
            hint={G.granularityHint}
            value={draft.capacityGranularity}
            options={[
              { id: '', label: G.granularity.none },
              { id: 'week', label: G.granularity.week },
              { id: 'month', label: G.granularity.month },
            ]}
            onChange={(id) => set({ capacityGranularity: id as MetaDraft['capacityGranularity'] })}
          />
          <div className="ath-settings__buttons">
            <Button
              variant="primary"
              isDisabled={patch === null}
              onPress={() => {
                setFailure(null);
                setConfirmOpen(true);
              }}
            >
              {G.save}
            </Button>
            <Button
              variant="secondary"
              isDisabled={patch === null}
              onPress={() => setDraft(metaDraftOf(current))}
            >
              {G.reset}
            </Button>
          </div>
        </div>
      ) : null}
      <Modal
        isOpen={confirmOpen}
        onOpenChange={(next) => {
          if (!next) setConfirmOpen(false);
        }}
        size="md"
        title={G.confirmTitle}
        closeLabel={G.cancel}
        footer={(dismiss) => (
          <>
            <Button variant="secondary" onPress={dismiss}>
              {G.cancel}
            </Button>
            <Button
              variant="primary"
              isPending={pending}
              isDisabled={patch === null}
              onPress={() => void confirm()}
            >
              {pending ? G.saving : G.confirm}
            </Button>
          </>
        )}
      >
        <ImpactPreview title={G.impact.title}>
          <ul className="ath-settings__impact-list">
            {changes.map((change) => (
              <li key={change.field}>
                {G.impact.change(
                  G.impact.fields[change.field],
                  shown(change, change.from),
                  shown(change, change.to),
                )}
              </li>
            ))}
          </ul>
          {changes.some((c) => c.field === 'capacityGranularity') ? (
            <p className="ath-settings__impact-note">{G.impact.granularityNote}</p>
          ) : null}
          <p className="ath-settings__impact-note">{G.impact.auditNote}</p>
          <p className="ath-settings__impact-note">{G.impact.clientNote}</p>
        </ImpactPreview>
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </Modal>
    </section>
  );
}

/** Les valeurs, en lecture seule. */
function ReadOnlyMeta({ meta, day }: { meta: MetaView; day: (value: string | null) => string }) {
  const t = useT();
  const G = t.settings.general;
  return (
    <dl className="ath-settings__facts">
      <dt>{G.fields.plannedStart}</dt>
      <dd>{day(meta.plannedStart)}</dd>
      <dt>{G.fields.plannedEnd}</dt>
      <dd>{day(meta.plannedEnd)}</dd>
      <dt>{G.fields.sponsor}</dt>
      <dd>{meta.sponsorName ?? meta.sponsorSubject ?? G.empty}</dd>
      <dt>{G.fields.description}</dt>
      <dd>{meta.description === '' ? G.empty : meta.description}</dd>
      <dt>{G.fields.granularity}</dt>
      <dd>{G.granularity[meta.capacityGranularity ?? 'none']}</dd>
    </dl>
  );
}
