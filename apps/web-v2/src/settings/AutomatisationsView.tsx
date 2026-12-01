import { useMemo, useState } from 'react';
import {
  Button,
  ErrorState,
  MenuButton,
  Modal,
  Select,
  Skeleton,
  StatePill,
  Table,
  TextField,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { readableOf } from './use-settings';
import { useRuleRuns, useRules, useRuleWrites } from './use-l65-settings';
import {
  actionSummaryOf,
  emptyRuleDraft,
  ruleBodyOf,
  ruleImpactOf,
  RULE_PERIODS,
  RULE_TEMPLATE_IDS,
  RULE_TRIGGERS,
  templateDraftOf,
  toggleImpactOf,
  type RuleActionDraft,
  type RuleDraft,
  type RuleRunView,
  type RuleView,
} from './l65-model';
import { ImpactPreview } from './StatutsView';

/**
 * La section Automatisations de `/p/:p/parametres/automatisations` (lot L65, phase J) : la liste des règles
 * (`GET …/automations`) avec activation/désactivation (`POST /v1/automations/:id/:state`) et historique des
 * exécutions (`GET …/runs`), et la création « quand / si / alors » depuis l'un des 3 modèles ou à partir de zéro
 * (`POST …/automations`). Règle de la phase J : chaque fenêtre affiche l'aperçu d'impact calculé côté client
 * **avant** le bouton « Valider » (B-19, B-21).
 */
export function AutomatisationsView({ project, canWrite }: { project: string; canWrite: boolean }) {
  const t = useT();
  const A = t.settings.automatisations;
  const rules = useRules(project);
  const writes = useRuleWrites(project, rules.reload);
  const [draft, setDraft] = useState<{ key: string; value: RuleDraft } | null>(null);
  const [toggleFor, setToggleFor] = useState<RuleView | null>(null);
  const [runsFor, setRunsFor] = useState<RuleView | null>(null);

  const columns = useMemo<TableColumn<RuleView>[]>(
    () => [
      { id: 'name', header: A.table.name, accessor: (row) => row.name },
      {
        id: 'when',
        header: A.table.when,
        accessor: (row) => A.triggers[row.trigger] ?? row.trigger,
        cell: (row) => <span>{A.triggers[row.trigger] ?? row.trigger}</span>,
      },
      {
        id: 'if',
        header: A.table.if,
        accessor: (row) => row.condition || A.always,
        cell: (row) =>
          row.condition === '' ? (
            <span className="ath-settings__muted">{A.always}</span>
          ) : (
            <span className="ath-settings__mono">{row.condition}</span>
          ),
      },
      {
        id: 'then',
        header: A.table.then,
        accessor: (row) => row.actions.map((a) => actionSummaryOf(a, A.summary)).join(' ; '),
        cell: (row) => (
          <span>{row.actions.map((a) => actionSummaryOf(a, A.summary)).join(' ; ')}</span>
        ),
      },
      {
        id: 'state',
        header: A.table.state,
        accessor: (row) => (row.enabled ? A.state.enabled : A.state.disabled),
        width: 'xs',
        cell: (row) =>
          row.enabled ? (
            <StatePill state="validated" label={A.state.enabled} />
          ) : (
            <span className="ath-settings__muted">{A.state.disabled}</span>
          ),
      },
      ...(canWrite
        ? [
            {
              id: 'actions',
              header: A.table.actions,
              accessor: (row: RuleView) => row.id,
              width: 'xs' as const,
              sortable: false,
              cell: (row: RuleView) => (
                <span
                  onClick={(event) => event.stopPropagation()}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
                  }}
                >
                  <MenuButton
                    iconOnly
                    icon="more"
                    variant="ghost"
                    size="sm"
                    label={`${A.table.actions} — ${row.name}`}
                    menuLabel={`${A.table.actions} — ${row.name}`}
                    items={[
                      { id: 'toggle', label: row.enabled ? A.disable : A.enable },
                      { id: 'runs', label: A.runs },
                    ]}
                    onAction={(action) => {
                      if (action === 'toggle') setToggleFor(row);
                      if (action === 'runs') setRunsFor(row);
                    }}
                  />
                </span>
              ),
            },
          ]
        : []),
    ],
    [A, canWrite],
  );

  const messages: TableMessages = A.table.messages;
  const list = rules.state.status === 'ready' ? rules.state.value : null;

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-automatisations-title">
      <div className="ath-settings__head">
        <h2 className="ath-settings__section-title" id="ath-settings-automatisations-title">
          {A.title}
        </h2>
        {canWrite ? (
          <Button
            variant="primary"
            onPress={() => setDraft({ key: 'new', value: emptyRuleDraft() })}
          >
            {A.new}
          </Button>
        ) : null}
      </div>
      <p className="ath-page__lead">{A.intro}</p>
      {rules.state.status === 'loading' ? (
        <Skeleton label={A.loading} lines={4} />
      ) : rules.state.status === 'error' ? (
        <ErrorState
          title={A.loadError.title}
          message={rules.state.message}
          retry={{ label: A.loadError.retry, onPress: rules.reload }}
          headingLevel={3}
        />
      ) : list === null || list.length === 0 ? (
        <p className="ath-settings__empty">{A.empty}</p>
      ) : (
        <Table
          label={A.table.tableLabel(project)}
          columns={columns}
          rows={list}
          getRowId={(row) => row.id}
          getRowLabel={(row) => row.name}
          messages={messages}
        />
      )}
      {canWrite ? (
        <section aria-label={A.templates.more}>
          <h3 className="ath-settings__subsection">{A.templates.more}</h3>
          <ul className="ath-settings__templates">
            {RULE_TEMPLATE_IDS.map((id, i) => {
              const item = A.templates.items[i]!;
              return (
                <li key={id} className="ath-settings__template">
                  <span>
                    <strong>{item.name}</strong> · {item.summary}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={A.templates.useFor(item.name)}
                    onPress={() =>
                      setDraft({
                        key: id,
                        value: templateDraftOf(id, { name: item.name, body: item.body }),
                      })
                    }
                  >
                    {A.templates.use}
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {canWrite && draft !== null ? (
        <RuleFormDialog
          key={draft.key}
          initial={draft.value}
          onClose={() => setDraft(null)}
          writes={writes}
        />
      ) : null}
      {canWrite ? (
        <ToggleRuleDialog rule={toggleFor} onClose={() => setToggleFor(null)} writes={writes} />
      ) : null}
      <RunsDialog rule={runsFor} onClose={() => setRunsFor(null)} />
    </section>
  );
}

/** `POST …/automations` : création « quand / si / alors », aperçu d'impact avant validation. */
function RuleFormDialog({
  initial,
  onClose,
  writes,
}: {
  initial: RuleDraft;
  onClose: () => void;
  writes: ReturnType<typeof useRuleWrites>;
}) {
  const t = useT();
  const A = t.settings.automatisations;
  const F = A.form;
  const [d, setD] = useState<RuleDraft>(initial);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const body = ruleBodyOf(d);
  const impact = ruleImpactOf(d);

  const submit = async () => {
    if (body === null) {
      setFailure(F.invalid);
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      await writes.create(d);
      onClose();
      notify({ message: A.notifications.created(body.name) });
    } catch (error) {
      setFailure(F.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  const triggerOptions = RULE_TRIGGERS.map((k) => ({ id: k, label: A.triggers[k] ?? k }));
  const periodOptions = RULE_PERIODS.map((p) => ({
    id: String(p),
    label: A.periods[p] ?? String(p),
  }));
  const actionTypeOptions = [
    { id: 'comment', label: A.actionTypes['comment']! },
    { id: 'transition', label: A.actionTypes['transition']! },
    { id: 'update', label: A.actionTypes['update']! },
  ];

  const setAction = (index: number, action: RuleActionDraft) =>
    setD((f) => ({ ...f, actions: f.actions.map((x, j) => (j === index ? action : x)) }));

  return (
    <Modal
      isOpen
      onOpenChange={(next) => {
        if (!next) {
          onClose();
          setFailure(null);
        }
      }}
      size="md"
      title={F.title}
      closeLabel={F.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {F.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={body === null}
            onPress={() => void submit()}
          >
            {pending ? F.saving : F.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-form">
        <TextField
          label={F.name}
          value={d.name}
          maxLength={200}
          onChange={(name) => setD((f) => ({ ...f, name }))}
        />
        <div className="ath-settings__row2">
          <Select
            label={F.when}
            options={triggerOptions}
            value={d.trigger}
            onChange={(trigger) =>
              setD((f) => ({ ...f, trigger: trigger as RuleDraft['trigger'] }))
            }
          />
          {d.trigger === 'schedule' ? (
            <Select
              label={F.every}
              options={periodOptions}
              value={String(d.everyMinutes)}
              onChange={(value) => setD((f) => ({ ...f, everyMinutes: Number(value) }))}
            />
          ) : null}
        </div>
        <TextField
          label={d.trigger === 'schedule' ? F.ifRequired : F.if}
          hint={F.ifHint}
          mono
          value={d.condition}
          maxLength={1000}
          onChange={(condition) => setD((f) => ({ ...f, condition }))}
        />
        <fieldset className="ath-settings__actions">
          <legend>{F.then}</legend>
          {d.actions.map((action, i) => (
            <div
              key={i}
              className="ath-settings__action"
              role="group"
              aria-label={F.actionN(i + 1)}
            >
              <Select
                label={F.actionType}
                options={actionTypeOptions}
                value={action.type}
                onChange={(value) =>
                  setAction(
                    i,
                    value === 'comment'
                      ? { type: 'comment', body: '' }
                      : value === 'transition'
                        ? { type: 'transition', name: '' }
                        : { type: 'update', field: '', value: '' },
                  )
                }
              />
              {action.type === 'comment' ? (
                <TextField
                  label={F.commentBody}
                  value={action.body}
                  maxLength={2000}
                  onChange={(body_) => setAction(i, { ...action, body: body_ })}
                />
              ) : null}
              {action.type === 'transition' ? (
                <TextField
                  label={F.transitionName}
                  value={action.name}
                  maxLength={200}
                  onChange={(name) => setAction(i, { ...action, name })}
                />
              ) : null}
              {action.type === 'update' ? (
                <>
                  <TextField
                    label={F.field}
                    mono
                    value={action.field}
                    onChange={(field) => setAction(i, { ...action, field })}
                  />
                  <TextField
                    label={F.value}
                    value={action.value}
                    onChange={(value) => setAction(i, { ...action, value })}
                  />
                </>
              ) : null}
              {d.actions.length > 1 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onPress={() =>
                    setD((f) => ({ ...f, actions: f.actions.filter((_, j) => j !== i) }))
                  }
                >
                  {F.removeAction}
                </Button>
              ) : null}
            </div>
          ))}
          {d.actions.length < 10 ? (
            <div>
              <Button
                variant="ghost"
                size="sm"
                onPress={() =>
                  setD((f) => ({ ...f, actions: [...f.actions, { type: 'comment', body: '' }] }))
                }
              >
                {F.addAction}
              </Button>
            </div>
          ) : null}
        </fieldset>
        <ImpactPreview title={A.impact.title}>
          {impact !== null ? (
            <>
              <p>{A.impact.create(impact.name, impact.actionCount)}</p>
              <p className="ath-settings__impact-note">{A.impact.clientNote}</p>
            </>
          ) : (
            <p className="ath-settings__impact-note">{A.impact.pending}</p>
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

/** `POST /v1/automations/:id/:state` : active ou désactive une règle, aperçu d'impact avant validation. */
function ToggleRuleDialog({
  rule,
  onClose,
  writes,
}: {
  rule: RuleView | null;
  onClose: () => void;
  writes: ReturnType<typeof useRuleWrites>;
}) {
  const t = useT();
  const A = t.settings.automatisations;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const open = rule !== null;
  const enable = rule !== null && !rule.enabled;
  const impact = rule !== null ? toggleImpactOf(rule, enable) : null;

  const submit = async () => {
    if (rule === null) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.toggle(rule.id, enable);
      onClose();
      notify({
        message: enable ? A.notifications.enabled(rule.name) : A.notifications.disabled(rule.name),
      });
    } catch (error) {
      setFailure(A.notifications.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
          setFailure(null);
        }
      }}
      role="alertdialog"
      size="sm"
      title={rule !== null ? rule.name : ''}
      closeLabel={A.form.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {A.form.cancel}
          </Button>
          <Button variant="primary" isPending={pending} onPress={() => void submit()}>
            {pending ? A.form.saving : A.form.confirm}
          </Button>
        </>
      )}
    >
      {impact !== null ? (
        <ImpactPreview title={A.impact.title}>
          <p>
            {impact.enable
              ? A.impact.toggleEnable(impact.name)
              : A.impact.toggleDisable(impact.name)}
          </p>
          <p className="ath-settings__impact-note">{A.impact.clientNote}</p>
        </ImpactPreview>
      ) : null}
      {failure !== null ? (
        <p className="ath-form__error" role="alert">
          {failure}
        </p>
      ) : null}
    </Modal>
  );
}

/** `GET /v1/automations/:id/runs` : l'historique des exécutions d'une règle. */
function RunsDialog({ rule, onClose }: { rule: RuleView | null; onClose: () => void }) {
  const t = useT();
  const A = t.settings.automatisations;
  const D = A.runsDialog;
  const runs = useRuleRuns(rule !== null ? rule.id : null);

  const columns = useMemo<TableColumn<RuleRunView>[]>(
    () => [
      {
        id: 'artifact',
        header: D.table.artifact,
        accessor: (row) => row.artifactKey,
        cell: (row) => <span className="ath-settings__mono">{row.artifactKey}</span>,
      },
      { id: 'status', header: D.table.status, accessor: (row) => row.status },
      { id: 'detail', header: D.table.detail, accessor: (row) => row.detail },
      {
        id: 'at',
        header: D.table.at,
        accessor: (row) => row.at,
        cell: (row) => <span className="ath-settings__mono">{row.at}</span>,
      },
    ],
    [D],
  );

  return (
    <Modal
      isOpen={rule !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      size="md"
      title={rule !== null ? D.title(rule.name) : ''}
      closeLabel={D.close}
      footer={(close) => (
        <Button variant="secondary" onPress={close}>
          {D.close}
        </Button>
      )}
    >
      {runs.status === 'loading' ? (
        <Skeleton label={A.loading} lines={3} />
      ) : runs.status === 'error' ? (
        <ErrorState title={A.loadError.title} message={runs.message} headingLevel={3} />
      ) : runs.value.length === 0 ? (
        <p className="ath-settings__empty">{D.empty}</p>
      ) : (
        <Table
          label={D.table.label}
          columns={columns}
          rows={runs.value}
          getRowId={(row) => `${row.at}-${row.artifactKey}-${row.status}`}
          getRowLabel={(row) => row.artifactKey}
          messages={D.table.messages}
        />
      )}
    </Modal>
  );
}
