import { useEffect, useRef, useState } from 'react';
import { Button, DatePicker, Modal, Select, TextField } from '@athena/ui-v2';
import { ApiError, api, errorMessage } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { bcp47, formatDay } from '../ticket/format';
import { euroOf } from '../dashboard/widget-model';
import { notify } from '../shell/toasts';
import { parseTeams, type TeamView } from '../capacity/capacity-model';
import {
  CHANGES_MAX,
  CHANGE_KINDS,
  SCENARIO_NAME_MAX,
  changeProblems,
  emptyChange,
  scenarioBodyOf,
  type ChangeBody,
  type ChangeDraft,
  type ChangeKind,
} from './scenario-create-model';
import { useProjectOptions } from './use-portfolio-admin';
import './portfolio-admin.css';

const enc = encodeURIComponent;

/**
 * « Créer un scénario » (L80, admin, pmo) : un nom et 1 à 30 changements — décaler un ticket, réallouer des ETP d'une
 * équipe sur un projet pour une période, ou un écart budgétaire sur un projet. La phrase d'aperçu résume chaque
 * changement avant « Valider » ; le scénario créé s'ouvre sur son évaluation (`?id=`). Rien n'est écrit dans le plan.
 */
export function ScenarioCreateDialog({
  isOpen,
  onOpenChange,
  portfolioKey,
  onCreated,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  portfolioKey: string;
  onCreated: (id: string) => void;
}) {
  const t = useT();
  const C = t.portfolio.scenarios.create;
  const locale = useLocale();
  const projects = useProjectOptions(isOpen);
  const [teams, setTeams] = useState<TeamView[] | null>(null);
  const [name, setName] = useState('');
  const [changes, setChanges] = useState<ChangeDraft[]>([emptyChange('c1')]);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const seq = useRef(1);
  const addButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    seq.current = 1;
    setName('');
    setChanges([emptyChange('c1')]);
    setFailure(null);
    setPending(false);
    let live = true;
    api<unknown>('GET', '/v1/teams').then(
      (raw) => live && setTeams(parseTeams(raw) ?? []),
      () => live && setTeams([]),
    );
    return () => {
      live = false;
    };
  }, [isOpen]);

  const body = scenarioBodyOf(name, changes);
  const update = (id: string, patch: Partial<ChangeDraft>) =>
    setChanges((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const add = () => {
    seq.current += 1;
    setChanges((list) => [...list, emptyChange(`c${seq.current}`)]);
  };
  const remove = (id: string) => {
    setChanges((list) => list.filter((c) => c.id !== id));
    requestAnimationFrame(() => addButton.current?.focus());
  };

  const projectOptions =
    projects.status === 'ready'
      ? projects.projects.map((p) => ({ id: p.key, label: `${p.key} · ${p.name}` }))
      : [];
  const teamOptions = (teams ?? []).map((team) => ({ id: team.key, label: team.name }));
  const describe = (change: ChangeBody) =>
    change.kind === 'shift_ticket'
      ? C.describe.shift(change.ticket, change.shiftDays)
      : change.kind === 'allocate'
        ? C.describe.allocate(
            teamOptions.find((o) => o.id === change.team)?.label ?? change.team,
            String(change.fte).replace('.', locale === 'fr' ? ',' : '.'),
            change.project,
            formatDay(change.from, locale),
            formatDay(change.to, locale),
          )
        : C.describe.budget(change.project, euroOf(change.amount, locale));

  const submit = async () => {
    if (pending || body === null) return;
    setPending(true);
    setFailure(null);
    try {
      const created = await api<{ id?: unknown }>(
        'POST',
        `/v1/portfolios/${enc(portfolioKey)}/scenarios`,
        body,
      );
      notify({ message: C.created(body.name) });
      onOpenChange(false);
      if (typeof created?.id === 'string') onCreated(created.id);
    } catch (error) {
      setFailure(C.failed(error instanceof ApiError ? error.readable : errorMessage(error)));
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      size="md"
      title={C.title}
      description={C.description}
      closeLabel={C.close}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {C.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={body === null}
            onPress={() => void submit()}
          >
            {C.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-portfolio-admin__form">
        <TextField label={C.name} value={name} maxLength={SCENARIO_NAME_MAX} onChange={setName} />
        <ol className="ath-scenario-create__changes">
          {changes.map((change, index) => (
            <li key={change.id}>
              <ChangeFields
                change={change}
                index={index}
                total={changes.length}
                projects={projectOptions}
                teams={teamOptions}
                onChange={(patch) => update(change.id, patch)}
                {...(changes.length > 1 ? { onRemove: () => remove(change.id) } : {})}
              />
            </li>
          ))}
        </ol>
        <Button
          ref={addButton}
          variant="secondary"
          size="sm"
          className="ath-portfolio-admin__add"
          isDisabled={changes.length >= CHANGES_MAX}
          onPress={add}
        >
          {C.add}
        </Button>
        {body ? (
          <div role="status" className="ath-portfolio-admin__preview">
            <p>{C.preview(body.name, body.changes.length)}</p>
            <ul className="ath-portfolio-admin__impact">
              {body.changes.map((change, i) => (
                <li key={i}>{describe(change)}</li>
              ))}
            </ul>
            <p>{C.noWrite}</p>
          </div>
        ) : null}
        {failure ? (
          <p role="alert" className="ath-portfolio-admin__error">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

function ChangeFields({
  change,
  index,
  total,
  projects,
  teams,
  onChange,
  onRemove,
}: {
  change: ChangeDraft;
  index: number;
  total: number;
  projects: { id: string; label: string }[];
  teams: { id: string; label: string }[];
  onChange: (patch: Partial<ChangeDraft>) => void;
  onRemove?: () => void;
}) {
  const t = useT();
  const C = t.portfolio.scenarios.create;
  const locale = useLocale();
  const problems = changeProblems(change);
  // un problème se dit sur un champ déjà rempli : un champ vide n'est pas une erreur avant d'avoir été saisi
  const error = (problem: (typeof problems)[number], filled: boolean, text: string) =>
    filled && problems.includes(problem) ? { errorMessage: text } : {};
  const dates = t.backlog.createDialog.dates;
  return (
    <fieldset className="ath-scenario-create__change">
      <legend>{C.changeLegend(index + 1, total)}</legend>
      <Select
        label={C.kind}
        options={CHANGE_KINDS.map((k) => ({ id: k, label: C.kinds[k] }))}
        value={change.kind}
        onChange={(kind) => onChange({ kind: kind as ChangeKind })}
      />
      {change.kind === 'shift_ticket' ? (
        <>
          <TextField
            label={C.ticket}
            value={change.ticket}
            mono
            onChange={(ticket) => onChange({ ticket })}
            {...error('ticket', change.ticket !== '', C.problems.ticket)}
          />
          <TextField
            label={C.shiftDays}
            hint={C.shiftHint}
            value={change.shiftDays}
            onChange={(shiftDays) => onChange({ shiftDays })}
            {...error('shift', change.shiftDays !== '', C.problems.shift)}
          />
        </>
      ) : (
        <>
          {change.kind === 'allocate' ? (
            <Select
              label={C.team}
              placeholder={C.chooseTeam}
              options={teams}
              value={change.team === '' ? null : change.team}
              onChange={(team) => onChange({ team })}
            />
          ) : null}
          <Select
            label={C.project}
            placeholder={C.chooseProject}
            options={projects}
            value={change.project === '' ? null : change.project}
            onChange={(project) => onChange({ project })}
          />
          {change.kind === 'allocate' ? (
            <>
              <DatePicker
                label={C.from}
                value={change.from}
                locale={bcp47(locale)}
                messages={dates}
                onChange={(from) => onChange({ from })}
              />
              <DatePicker
                label={C.to}
                value={change.to}
                locale={bcp47(locale)}
                messages={dates}
                onChange={(to) => onChange({ to })}
                {...error('order', true, C.problems.order)}
              />
              <TextField
                label={C.fte}
                hint={C.fteHint}
                value={change.fte}
                onChange={(fte) => onChange({ fte })}
                {...error('fte', change.fte !== '', C.problems.fte)}
              />
            </>
          ) : (
            <TextField
              label={C.amount}
              hint={C.amountHint}
              value={change.amount}
              onChange={(amount) => onChange({ amount })}
              {...error('amount', change.amount !== '', C.problems.amount)}
            />
          )}
        </>
      )}
      {onRemove ? (
        <Button variant="ghost" size="sm" aria-label={C.removeLabel(index + 1)} onPress={onRemove}>
          {C.remove}
        </Button>
      ) : null}
    </fieldset>
  );
}
