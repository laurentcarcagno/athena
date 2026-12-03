import { useState } from 'react';
import { Button, Checkbox, ErrorState, Modal, Skeleton, TextField } from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { ImpactPreview } from './StatutsView';
import { readableOf } from './use-settings';
import { useCreateProjectLinkType, useProjectLinkTypes } from './use-project-links';
import {
  EMPTY_LINK_TYPE_DRAFT,
  LINK_LABEL_MAX,
  linkTypeBodyOf,
  linkTypeImpactOf,
  linkTypeProblems,
  normalizeLinkKey,
  type LinkTypeDraft,
  type ProjectLinkTypeView,
} from './project-links-model';
import './settings-table.css';

/**
 * La section Types de lien de `/p/:p/parametres/types-de-lien` (lot L76, phase L) : les types de lien que le projet
 * peut employer — les siens, puis ceux de l'organisation qu'aucun type du projet de même clé ne remplace
 * (`GET /v1/projects/:p/link-types`). L'administrateur et le chef de projet en créent un
 * (`POST …/link-types`), aperçu avant « Valider ». L'API n'offre ni modification ni suppression : la page le dit.
 */
export function LinkTypesSectionView({
  project,
  canWrite,
}: {
  project: string;
  canWrite: boolean;
}) {
  const t = useT();
  const L = t.settings.typesDeLien;
  const types = useProjectLinkTypes(project);
  const create = useCreateProjectLinkType(project, types.reload);
  const [open, setOpen] = useState(false);
  const list = types.state.status === 'ready' ? types.state.value : null;

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-link-types-title">
      <div className="ath-settings__head">
        <h2 className="ath-settings__section-title" id="ath-settings-link-types-title">
          {L.title}
        </h2>
        {canWrite && list !== null ? (
          <Button variant="primary" onPress={() => setOpen(true)}>
            {L.create.button}
          </Button>
        ) : null}
      </div>
      <p className="ath-page__lead">{L.intro(project)}</p>
      {types.state.status === 'loading' ? (
        <Skeleton label={L.loading} lines={4} />
      ) : types.state.status === 'error' ? (
        <ErrorState
          title={L.loadError.title}
          message={types.state.message}
          retry={{ label: L.loadError.retry, onPress: types.reload }}
          headingLevel={3}
        />
      ) : list === null || list.length === 0 ? (
        <p className="ath-settings__empty">{L.empty}</p>
      ) : (
        <>
          <div className="ath-settings-table">
            <table>
              <caption>{L.table.caption(project)}</caption>
              <thead>
                <tr>
                  <th scope="col">{L.table.key}</th>
                  <th scope="col">{L.table.outward}</th>
                  <th scope="col">{L.table.inward}</th>
                  <th scope="col">{L.table.hierarchical}</th>
                  <th scope="col">{L.table.scope}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((type) => (
                  <tr key={type.key}>
                    <th scope="row" className="ath-settings-table__mono">
                      {type.key}
                    </th>
                    <td>{type.outwardLabel}</td>
                    <td>{type.inwardLabel}</td>
                    <td>{type.hierarchical ? L.yes : L.no}</td>
                    <td>{L.scopes[type.scope]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="ath-settings__muted">{L.noEdit}</p>
        </>
      )}
      {open && list !== null ? (
        <CreateLinkTypeDialog
          project={project}
          types={list}
          onClose={() => setOpen(false)}
          create={create}
        />
      ) : null}
    </section>
  );
}

function CreateLinkTypeDialog({
  project,
  types,
  onClose,
  create,
}: {
  project: string;
  types: ProjectLinkTypeView[];
  onClose: () => void;
  create: ReturnType<typeof useCreateProjectLinkType>;
}) {
  const t = useT();
  const L = t.settings.typesDeLien;
  const D = L.create;
  const [draft, setDraft] = useState<LinkTypeDraft>(EMPTY_LINK_TYPE_DRAFT);
  const [touched, setTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const problems = linkTypeProblems(draft, types);
  const body = linkTypeBodyOf(draft, types);
  const impact = body === null ? null : linkTypeImpactOf(body, types);
  const keyError = problems.includes('keyTaken')
    ? D.keyTaken
    : touched && problems.includes('key')
      ? D.keyInvalid
      : undefined;

  const confirm = async () => {
    if (body === null) return;
    setPending(true);
    setFailure(null);
    try {
      await create(body);
      onClose();
      notify({ message: L.notifications.created(body.key, project) });
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen
      onOpenChange={(next) => {
        if (!next) onClose();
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
            isDisabled={body === null}
            onPress={() => void confirm()}
          >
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
          value={draft.key}
          maxLength={40}
          {...(keyError !== undefined ? { errorMessage: keyError } : {})}
          onChange={(key) => setDraft((d) => ({ ...d, key }))}
          onBlur={() => setTouched(true)}
        />
        <div className="ath-settings__row2">
          <TextField
            label={D.outward}
            hint={D.outwardHint}
            value={draft.outwardLabel}
            maxLength={LINK_LABEL_MAX}
            onChange={(outwardLabel) => setDraft((d) => ({ ...d, outwardLabel }))}
          />
          <TextField
            label={D.inward}
            hint={D.inwardHint}
            value={draft.inwardLabel}
            maxLength={LINK_LABEL_MAX}
            onChange={(inwardLabel) => setDraft((d) => ({ ...d, inwardLabel }))}
          />
        </div>
        <Checkbox
          isSelected={draft.hierarchical}
          onChange={(hierarchical) => setDraft((d) => ({ ...d, hierarchical }))}
        >
          {D.hierarchical}
        </Checkbox>
        <ImpactPreview title={D.impact.title}>
          {impact === null ? (
            <p className="ath-settings__impact-note">{D.impact.pending}</p>
          ) : (
            <>
              <p>
                {D.impact.create(
                  impact.body.key,
                  project,
                  impact.body.outwardLabel,
                  impact.body.inwardLabel,
                )}
              </p>
              {impact.body.hierarchical ? <p>{D.impact.hierarchical}</p> : null}
              {impact.replaces !== null ? (
                <p>{D.impact.replaces(impact.replaces.key, impact.replaces.outwardLabel)}</p>
              ) : null}
              <p className="ath-settings__impact-note">{D.impact.permanent}</p>
              <p className="ath-settings__impact-note">{D.impact.clientNote}</p>
            </>
          )}
        </ImpactPreview>
        {draft.key !== '' && normalizeLinkKey(draft.key) !== draft.key ? (
          <p className="ath-settings__muted">{D.keyNormalized(normalizeLinkKey(draft.key))}</p>
        ) : null}
        {failure !== null ? (
          <p className="ath-form__error" role="alert">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
