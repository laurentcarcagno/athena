import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Modal, Select, Skeleton, TextArea, TextField } from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { ImpactPreview } from './StatutsView';
import { readableOf } from './use-settings';
import {
  EMPTY_TRACKER_DRAFT,
  TRACKER_DESCRIPTION_MAX,
  TRACKER_NAME_MAX,
  normalizeTrackerKey,
  specOf,
  trackerBodyOf,
  trackerImpactOf,
  trackerProblems,
  type OriginCatalog,
  type TrackerDraft,
} from './tracker-create-model';
import {
  useCreateTracker,
  useTrackerTemplateChoices,
  useTrackerTypeChoices,
} from './use-tracker-create';

const enc = encodeURIComponent;

/**
 * « Créer un tracker » (`POST /v1/projects/:p/trackers`, lot L74) : départ d'un gabarit de tracker, d'un type de
 * tracker ou d'un tracker vierge, puis clé, nom et description ; l'aperçu d'impact (champs, statuts, transitions
 * repris du départ) précède « Valider ». Le tracker créé ouvre ses paramètres.
 */
export function CreateTrackerDialog({
  open,
  onOpenChange,
  project,
  existingKeys,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project: string;
  existingKeys: ReadonlySet<string>;
  /** Après la création : relire la liste des trackers et le rail. */
  onCreated: () => void;
}) {
  const t = useT();
  const TS = t.settings.trackersSection;
  const D = TS.create;
  const navigate = useNavigate();
  const templates = useTrackerTemplateChoices(open);
  const types = useTrackerTypeChoices(open);
  const create = useCreateTracker(project, onCreated);
  const [draft, setDraft] = useState<TrackerDraft>(EMPTY_TRACKER_DRAFT);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const catalog: OriginCatalog = useMemo(
    () => ({
      templates: templates.state.status === 'ready' ? templates.state.value : [],
      types: types.state.status === 'ready' ? types.state.value : [],
    }),
    [templates.state, types.state],
  );
  const names = D.defaults;
  const problems = trackerProblems(draft, existingKeys, catalog, names);
  const impact = trackerImpactOf(draft, existingKeys, catalog, names);
  const key = normalizeTrackerKey(draft.key);
  const loading = templates.state.status === 'loading' || types.state.status === 'loading';

  const set = (patch: Partial<TrackerDraft>) => setDraft((d) => ({ ...d, ...patch }));
  /** Un départ choisi propose sa description si le champ est encore vide. */
  const chooseOrigin = (origin: string) =>
    setDraft((d) => {
      const spec = specOf(origin, catalog, names);
      return {
        ...d,
        origin,
        description: d.description === '' && spec !== null ? spec.description : d.description,
      };
    });
  const close = () => {
    onOpenChange(false);
    setFailure(null);
  };

  const submit = async () => {
    const body = trackerBodyOf(draft, existingKeys, catalog, names);
    if (body === null) return;
    setPending(true);
    setFailure(null);
    try {
      const created = await create(body);
      setDraft(EMPTY_TRACKER_DRAFT);
      onOpenChange(false);
      notify({ message: TS.notifications.created(body.name, created) });
      navigate(`/p/${enc(project)}/parametres/trackers/${enc(created)}?onglet=general`);
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const keyError =
    draft.key.trim() === ''
      ? undefined
      : problems.includes('key')
        ? D.keyInvalid
        : problems.includes('keyTaken')
          ? D.keyTaken(key)
          : undefined;

  const originOptions = [
    { id: '', label: D.blank },
    ...catalog.templates.map((tpl) => ({
      id: `template:${tpl.key}`,
      label: D.templateOption(tpl.name),
    })),
    ...catalog.types.map((type) => ({ id: `type:${type.key}`, label: D.typeOption(type.name) })),
  ];

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      size="md"
      title={D.title}
      closeLabel={D.cancel}
      footer={(dismiss) => (
        <>
          <Button variant="secondary" onPress={dismiss}>
            {D.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={impact === null}
            onPress={() => void submit()}
          >
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        {loading ? (
          <Skeleton label={D.originsLoading} lines={1} />
        ) : (
          <Select
            label={D.origin}
            hint={D.originHint}
            value={draft.origin}
            options={originOptions}
            onChange={chooseOrigin}
          />
        )}
        {templates.state.status === 'error' || types.state.status === 'error' ? (
          <p className="ath-settings__muted">{D.originsPartial}</p>
        ) : null}
        <div className="ath-settings__row2">
          <TextField
            label={D.key}
            mono
            value={draft.key}
            hint={D.keyHint}
            maxLength={10}
            {...(keyError !== undefined ? { errorMessage: keyError } : {})}
            onChange={(value) => set({ key: value })}
          />
          <TextField
            label={D.name}
            value={draft.name}
            maxLength={TRACKER_NAME_MAX}
            onChange={(name) => set({ name })}
          />
        </div>
        <TextArea
          label={D.description}
          rows={3}
          value={draft.description}
          maxLength={TRACKER_DESCRIPTION_MAX}
          onChange={(description) => set({ description })}
        />
        <ImpactPreview title={TS.impact.title}>
          {impact !== null ? (
            <>
              <p>{TS.impact.create(impact.name, impact.key)}</p>
              {impact.typeKey !== null ? <p>{TS.impact.type(impact.typeKey)}</p> : null}
              <p>{TS.impact.fields(impact.fields.length, impact.fields.join(', '))}</p>
              <p>{TS.impact.statuses(impact.statuses.length)}</p>
              <ul className="ath-settings__impact-list">
                {impact.statuses.map((status) => (
                  <li key={status.name}>
                    {TS.impact.status(status.name, TS.impact.categories[status.category])}
                  </li>
                ))}
              </ul>
              <p>{TS.impact.transitions(impact.transitions)}</p>
              {impact.layout ? <p>{TS.impact.layout}</p> : null}
              <p className="ath-settings__impact-note">{TS.impact.after}</p>
              <p className="ath-settings__impact-note">{TS.impact.clientNote}</p>
            </>
          ) : (
            <p className="ath-settings__impact-note">{TS.impact.pending}</p>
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
