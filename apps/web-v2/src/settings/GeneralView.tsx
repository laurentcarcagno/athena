import { useEffect, useMemo, useState } from 'react';
import { Button, Radio, RadioGroup, Select } from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { readableOf } from './use-settings';
import { ImpactPreview } from './StatutsView';
import {
  HISTORY_MODES,
  setHistoryModeBodyOf,
  setTypeBodyOf,
  type HistoryMode,
  type TrackerTypeView,
} from './tracker-config-model';
import { useTrackerConfigWrites, useTrackerTypes } from './use-tracker-settings';

/**
 * La section Général de `/p/:p/parametres/trackers/:tracker` (lot L64, phase J) : le type du tracker
 * (`PATCH …/type`, choisi parmi `GET /v1/tracker-types` — types livrés et ceux de l'organisation) et le mode
 * d'historique de ses tickets (`PATCH …/history-mode` : `direct` ou `merge_request`).
 *
 * Règle de la phase J : l'aperçu d'impact calculé côté client (de → vers, B-19) est rendu **avant** le bouton
 * « Valider ».
 */
export function GeneralView({
  project,
  tracker,
  typeKey,
  historyMode,
  artifacts,
  reload,
  canWrite,
}: {
  project: string;
  tracker: string;
  typeKey: string | null;
  historyMode: HistoryMode;
  artifacts: number;
  reload: () => void;
  canWrite: boolean;
}) {
  const t = useT();
  const G = t.settings.tracker.general;
  const types = useTrackerTypes(true);
  const writes = useTrackerConfigWrites(project, tracker, reload);

  const [type, setType] = useState(typeKey ?? '');
  const [mode, setMode] = useState<HistoryMode>(historyMode);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  // Le formulaire suit la définition relue après chaque écriture.
  useEffect(() => setType(typeKey ?? ''), [typeKey]);
  useEffect(() => setMode(historyMode), [historyMode]);

  const typeList = types.state.status === 'ready' ? types.state.value : [];
  const nameOf = (key: string | null) =>
    key === null ? null : (typeList.find((x) => x.key === key)?.name ?? key);

  const typeOptions = useMemo(
    () => [
      { id: '', label: G.type.none },
      ...typeList.map((x: TrackerTypeView) => ({
        id: x.key,
        label: `${x.name} (${x.builtin ? G.type.builtin : G.type.custom}${x.modified ? `, ${G.type.modified}` : ''})`,
      })),
    ],
    [typeList, G],
  );

  const typeChanged = (typeKey ?? '') !== type;
  const modeChanged = historyMode !== mode;
  const typeBody = setTypeBodyOf(
    type === '' ? null : type,
    typeList.map((x) => x.key),
  );
  const modeBody = setHistoryModeBodyOf(mode);
  const canSubmit =
    canWrite &&
    (typeChanged || modeChanged) &&
    (typeChanged ? typeBody !== null : true) &&
    modeBody !== null;

  const submit = async () => {
    if (!canSubmit) return;
    setPending(true);
    setFailure(null);
    try {
      if (typeChanged && typeBody !== null) {
        await writes.setType(type === '' ? null : type);
        notify({
          message: G.notifications.type(
            nameOf(type === '' ? null : type) ?? (type === '' ? G.type.none : type),
          ),
        });
      }
      if (modeChanged && modeBody !== null) {
        await writes.setHistoryMode(mode);
        notify({
          message: G.notifications.historyMode(G.historyMode.short[mode] ?? mode),
        });
      }
    } catch (error) {
      setFailure(G.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-general-title">
      <h2 className="ath-settings__section-title" id="ath-settings-general-title">
        {G.title}
      </h2>
      <p className="ath-page__lead">{G.intro(tracker)}</p>
      <div className="ath-form">
        <Select
          label={G.type.label}
          hint={G.type.hint}
          options={typeOptions}
          value={type}
          isDisabled={!canWrite}
          onChange={setType}
        />
        {typeKey !== null ? (
          <p className="ath-settings__muted">{G.type.current(nameOf(typeKey) ?? typeKey)}</p>
        ) : null}
        <RadioGroup
          label={G.historyMode.label}
          value={mode}
          isDisabled={!canWrite}
          onChange={(v) => setMode(v as HistoryMode)}
        >
          {HISTORY_MODES.map((m) => (
            <Radio key={m} value={m}>
              {G.historyMode[m]}
            </Radio>
          ))}
        </RadioGroup>
        <ImpactPreview title={G.impact.title}>
          {typeChanged ? (
            <p>
              {G.impact.type(
                nameOf(typeKey) ?? G.impact.typeNone,
                type === '' ? G.impact.typeNone : (nameOf(type) ?? type),
              )}
            </p>
          ) : null}
          {modeChanged ? (
            <p>
              {G.impact.historyMode(
                G.historyMode.short[historyMode] ?? historyMode,
                G.historyMode.short[mode] ?? mode,
              )}
            </p>
          ) : null}
          {!typeChanged && !modeChanged ? (
            <p className="ath-settings__impact-note">{G.noChange}</p>
          ) : null}
          <p className="ath-settings__impact-note">{G.impact.artifacts(artifacts)}</p>
          <p className="ath-settings__impact-note">{G.impact.clientNote}</p>
        </ImpactPreview>
        {canWrite ? (
          <div className="ath-page__actions">
            <Button
              variant="primary"
              isPending={pending}
              isDisabled={!canSubmit}
              onPress={() => void submit()}
            >
              {pending ? G.saving : G.save}
            </Button>
          </div>
        ) : null}
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </section>
  );
}
