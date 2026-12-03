import { useState } from 'react';
import { Button, ErrorState, Modal, Select, Skeleton, TextField } from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { useShell } from '../shell/shell-context';
import { ImpactPreview } from './StatutsView';
import { readableOf } from './use-settings';
import {
  useOrgCoverageRules,
  useProjectLinkTypes,
  useProjectRuleWrites,
  useProjectRules,
} from './use-project-links';
import {
  COVERAGE_DIRECTIONS,
  coverageRuleBodyOf,
  coverageRuleDraftOf,
  coverageRuleImpactOf,
  emptyCoverageRuleDraft,
  type CoverageRuleDraft,
  type CoverageRuleView,
} from '../admin/l67-model';
import { orgRuleOf, projectRuleKeys, type ProjectRuleView } from './project-links-model';
import './settings-table.css';

/**
 * La section Règles de couverture de `/p/:p/parametres/regles-de-couverture` (lot L76, phase L, administrateur) :
 * les règles applicables au projet (`GET /v1/projects/:p/coverage`) — celles du projet, puis celles de
 * l'organisation qu'aucune règle du projet de même clé ne remplace. Créer (`POST …/coverage-rules`), modifier
 * (`PUT …/:key`) et supprimer (`DELETE …/:key`, confirmation) une règle du projet, aperçu avant « Valider ».
 */
export function CoverageRulesSectionView({
  project,
  canWrite,
}: {
  project: string;
  canWrite: boolean;
}) {
  const t = useT();
  const R = t.settings.reglesDeCouverture;
  const rules = useProjectRules(project);
  const writes = useProjectRuleWrites(project, rules.reload);
  const orgRules = useOrgCoverageRules(canWrite);
  const [editing, setEditing] = useState<ProjectRuleView | 'create' | null>(null);
  const [removing, setRemoving] = useState<ProjectRuleView | null>(null);
  const list = rules.state.status === 'ready' ? rules.state.value : null;
  const org = orgRules.state.status === 'ready' ? orgRules.state.value : [];

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-coverage-title">
      <div className="ath-settings__head">
        <h2 className="ath-settings__section-title" id="ath-settings-coverage-title">
          {R.title}
        </h2>
        {canWrite && list !== null ? (
          <Button variant="primary" onPress={() => setEditing('create')}>
            {R.create}
          </Button>
        ) : null}
      </div>
      <p className="ath-page__lead">{R.intro(project)}</p>
      {rules.state.status === 'loading' ? (
        <Skeleton label={R.loading} lines={4} />
      ) : rules.state.status === 'error' ? (
        <ErrorState
          title={R.loadError.title}
          message={rules.state.message}
          retry={{ label: R.loadError.retry, onPress: rules.reload }}
          headingLevel={3}
        />
      ) : list === null || list.length === 0 ? (
        <p className="ath-settings__empty">{R.empty}</p>
      ) : (
        <div className="ath-settings-table">
          <table>
            <caption>{R.table.caption(project)}</caption>
            <thead>
              <tr>
                <th scope="col">{R.table.key}</th>
                <th scope="col">{R.table.name}</th>
                <th scope="col">{R.table.fromTracker}</th>
                <th scope="col">{R.table.linkType}</th>
                <th scope="col">{R.table.direction}</th>
                <th scope="col">{R.table.minCount}</th>
                <th scope="col">{R.table.threshold}</th>
                <th scope="col">{R.table.scope}</th>
                {canWrite ? <th scope="col">{R.table.actions}</th> : null}
              </tr>
            </thead>
            <tbody>
              {list.map((rule) => (
                <tr key={`${rule.scope}:${rule.key}`}>
                  <th scope="row" className="ath-settings-table__mono">
                    {rule.key}
                  </th>
                  <td>{rule.name}</td>
                  <td className="ath-settings-table__mono">{rule.fromTracker}</td>
                  <td className="ath-settings-table__mono">{rule.linkType}</td>
                  <td>
                    {R.directions[rule.direction as keyof typeof R.directions] ?? rule.direction}
                  </td>
                  <td>{rule.minCount}</td>
                  <td>{R.threshold(rule.threshold.target, rule.threshold.warning)}</td>
                  <td>{R.scopes[rule.scope]}</td>
                  {canWrite ? (
                    <td>
                      {rule.scope === 'project' ? (
                        <span className="ath-settings-table__actions">
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={R.editOf(rule.key)}
                            onPress={() => setEditing(rule)}
                          >
                            {R.edit}
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={R.removeOf(rule.key)}
                            onPress={() => setRemoving(rule)}
                          >
                            {R.remove}
                          </Button>
                        </span>
                      ) : (
                        <span className="ath-settings-table__tag">{R.inherited}</span>
                      )}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing !== null && list !== null ? (
        <RuleDialog
          project={project}
          editing={editing === 'create' ? null : editing}
          rules={list}
          orgRules={org}
          onClose={() => setEditing(null)}
          writes={writes}
        />
      ) : null}
      {removing !== null ? (
        <RemoveRuleDialog
          project={project}
          rule={removing}
          orgRule={orgRuleOf(org, removing.key)}
          onClose={() => setRemoving(null)}
          remove={writes.remove}
        />
      ) : null}
    </section>
  );
}

/** Créer ou modifier une règle du projet, aperçu avant « Valider ». */
function RuleDialog({
  project,
  editing,
  rules,
  orgRules,
  onClose,
  writes,
}: {
  project: string;
  editing: ProjectRuleView | null;
  rules: ProjectRuleView[];
  orgRules: CoverageRuleView[];
  onClose: () => void;
  writes: ReturnType<typeof useProjectRuleWrites>;
}) {
  const t = useT();
  const R = t.settings.reglesDeCouverture;
  const D = R.dialog;
  const shell = useShell();
  const linkTypes = useProjectLinkTypes(project);
  const isCreate = editing === null;
  const [draft, setDraft] = useState<CoverageRuleDraft>(
    editing === null ? emptyCoverageRuleDraft() : coverageRuleDraftOf(editing),
  );
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const body = coverageRuleBodyOf(draft, isCreate, projectRuleKeys(rules));
  const impact = coverageRuleImpactOf(isCreate ? 'create' : 'update', draft);
  const replaced = isCreate && body !== null ? orgRuleOf(orgRules, draft.key) : null;
  const keyTaken = isCreate && projectRuleKeys(rules).includes(draft.key.trim());

  const trackers = shell.project?.status === 'ready' ? shell.project.value.trackers : [];
  const trackerOptions = [
    { id: '', label: D.trackerNone },
    ...trackers.map((tr) => ({ id: tr.key, label: `${tr.key} — ${tr.name}` })),
    ...(draft.fromTracker !== '' && !trackers.some((tr) => tr.key === draft.fromTracker)
      ? [{ id: draft.fromTracker, label: draft.fromTracker }]
      : []),
  ];
  const types = linkTypes.state.status === 'ready' ? linkTypes.state.value : [];
  const linkOptions = [
    { id: '', label: D.linkNone },
    ...types.map((x) => ({ id: x.key, label: `${x.outwardLabel} (${x.key})` })),
    ...(draft.linkType !== '' && !types.some((x) => x.key === draft.linkType)
      ? [{ id: draft.linkType, label: draft.linkType }]
      : []),
  ];
  const set = (next: Partial<CoverageRuleDraft>) => setDraft((d) => ({ ...d, ...next }));

  const confirm = async () => {
    if (body === null) return;
    setPending(true);
    setFailure(null);
    try {
      if (isCreate) await writes.create(body);
      else await writes.update(editing.key, body);
      onClose();
      notify({
        message: isCreate
          ? R.notifications.created(impact.key, project)
          : R.notifications.updated(impact.key),
      });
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
      title={isCreate ? D.createTitle : D.editTitle(editing.key)}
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
          {...(isCreate ? { hint: D.keyHint } : {})}
          mono
          value={draft.key}
          maxLength={40}
          isReadOnly={!isCreate}
          {...(keyTaken ? { errorMessage: D.keyTaken } : {})}
          onChange={(key) => set({ key })}
        />
        <TextField
          label={D.name}
          value={draft.name}
          maxLength={200}
          onChange={(name) => set({ name })}
        />
        <div className="ath-settings__row2">
          <Select
            label={D.fromTracker}
            value={draft.fromTracker}
            options={trackerOptions}
            onChange={(fromTracker) => set({ fromTracker })}
          />
          <Select
            label={D.linkType}
            value={draft.linkType}
            options={linkOptions}
            onChange={(linkType) => set({ linkType })}
          />
        </div>
        <div className="ath-settings__row2">
          <Select
            label={D.direction}
            value={draft.direction}
            options={COVERAGE_DIRECTIONS.map((x) => ({ id: x, label: R.directions[x] }))}
            onChange={(direction) => set({ direction })}
          />
          <TextField
            label={D.minCount}
            mono
            inputMode="numeric"
            value={draft.minCount}
            maxLength={3}
            onChange={(minCount) => set({ minCount })}
          />
        </div>
        <div className="ath-settings__row2 ath-settings__row2--top">
          <TextField
            label={D.target}
            mono
            inputMode="numeric"
            value={draft.target}
            maxLength={3}
            onChange={(target) => set({ target })}
          />
          <TextField
            label={D.warning}
            hint={D.warningHint}
            mono
            inputMode="numeric"
            value={draft.warning}
            maxLength={3}
            onChange={(warning) => set({ warning })}
          />
        </div>
        <TextField
          label={D.statuses}
          hint={D.statusesHint}
          mono
          value={draft.statuses}
          onChange={(statuses) => set({ statuses })}
        />
        <ImpactPreview title={D.impact.title}>
          {body === null ? (
            <p className="ath-settings__impact-note">{D.impact.pending}</p>
          ) : (
            <>
              <p>
                {(isCreate ? D.impact.create : D.impact.update)(
                  impact.key,
                  impact.fromTracker,
                  impact.linkType,
                  impact.minCount,
                  impact.target,
                )}
              </p>
              {replaced !== null ? <p>{D.impact.replaces(replaced.key, replaced.name)}</p> : null}
              <p className="ath-settings__impact-note">{D.impact.reports}</p>
              <p className="ath-settings__impact-note">{D.impact.clientNote}</p>
            </>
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

/** Supprimer une règle du projet : confirmation avec aperçu (la règle de l'organisation de même clé revient). */
function RemoveRuleDialog({
  project,
  rule,
  orgRule,
  onClose,
  remove,
}: {
  project: string;
  rule: ProjectRuleView;
  orgRule: CoverageRuleView | null;
  onClose: () => void;
  remove: (key: string) => Promise<void>;
}) {
  const t = useT();
  const R = t.settings.reglesDeCouverture;
  const D = R.removeDialog;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const confirm = async () => {
    setPending(true);
    setFailure(null);
    try {
      await remove(rule.key);
      onClose();
      notify({ message: R.notifications.removed(rule.key) });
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
      role="alertdialog"
      size="sm"
      title={D.title(rule.key)}
      closeLabel={D.cancel}
      footer={(dismiss) => (
        <>
          <Button variant="secondary" onPress={dismiss}>
            {D.cancel}
          </Button>
          <Button variant="danger" isPending={pending} onPress={() => void confirm()}>
            {pending ? D.removing : D.confirm}
          </Button>
        </>
      )}
    >
      <ImpactPreview title={D.impactTitle}>
        <p>{D.body(rule.key, project)}</p>
        <p>{orgRule === null ? D.noFallback : D.fallback(orgRule.key, orgRule.name)}</p>
      </ImpactPreview>
      {failure !== null ? (
        <p className="ath-form__error" role="alert">
          {failure}
        </p>
      ) : null}
    </Modal>
  );
}
