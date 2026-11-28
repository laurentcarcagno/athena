import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, IconButton, KeyChip, Kbd, Modal, Select, TextField } from '@athena/ui-v2';
import { api, type TrackerDefinition } from '@athena/web-core';
import { useT } from '../i18n';
import { useShortcutAria, useShortcutLabel } from '../shell/keys/registry';
import { useTicketSearch } from '../shell/bar/palette-data';
import { notify } from '../shell/toasts';
import { useProjectPeople } from '../ticket/use-project-people';
import {
  applicableTransitionsOf,
  assigneeFieldOf,
  readLinkTypes,
  readSprints,
  type DefOf,
  type LinkTypeOption,
  type MassItem,
  type MassKind,
  type MassOutcome,
  type MassPlan,
  type SprintOption,
} from './mass-model';
import { runMass, transitionToNameOf, undoMass, type MassUndoEntry } from './mass-run';

const enc = encodeURIComponent;
/** Une clé de ticket entière : `PROJET-TRACKER-0042`. */
const FULL_KEY = /^[A-Za-z][A-Za-z0-9]{1,9}-[A-Za-z][A-Za-z0-9]{1,9}-\d+$/;

/**
 * La barre de masse (L30, planche Board) : posée en bas de la vue `tableau` quand des lignes sont sélectionnées (`X`, cases),
 * elle propose « Assigner » (A), « Transition » (T), « Lier » (L) et « Déplacer » vers un sprint, plus « Retirer la sélection ».
 * Chaque action ouvre une fenêtre d'aperçu (le choix et les tickets concernés) ; « Exécuter » lance l'action ticket par ticket,
 * la liste est rechargée, et un toast propose « Annuler » qui rejoue l'inverse de ce qui a réussi. La fenêtre d'aperçu est une
 * modale `role="dialog"` (pas `alertdialog` : elle ne détruit rien, elle demande un choix puis exécute — confirmé par les tests,
 * qui la trouvent par `role="dialog"`).
 */
export interface MassBarProps {
  project: string;
  /** La définition du tracker de la vue (libellés des transitions, champ responsable). */
  def: TrackerDefinition;
  /**
   * Les définitions par tracker, quand la sélection mêle plusieurs trackers (board multi-trackers, L31) :
   * chaque item porte son `tracker` et sa définition prime sur `def`.
   */
  defs?: ReadonlyMap<string, TrackerDefinition>;
  /** Les tickets sélectionnés (lignes de la liste, cartes du board). */
  items: readonly MassItem[];
  /** L'action en cours de choix, ou `null` : la fenêtre d'aperçu est fermée. */
  action: MassKind | null;
  onActionChange: (action: MassKind | null) => void;
  onClear: () => void;
  /** La liste a changé : l'écran la recharge. */
  onChanged: () => void;
}

export function MassBar({
  project,
  def,
  defs,
  items,
  action,
  onActionChange,
  onClear,
  onChanged,
}: MassBarProps) {
  const t = useT().tracker.mass;
  const assignKey = useShortcutLabel('assign');
  const transitionKey = useShortcutLabel('transition');
  const linkKey = useShortcutLabel('link');
  const assignAria = useShortcutAria('assign');
  const transitionAria = useShortcutAria('transition');
  const linkAria = useShortcutAria('link');

  const [person, setPerson] = useState('');
  const [transitionName, setTransitionName] = useState('');
  const [linkType, setLinkType] = useState('');
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const [sprintId, setSprintId] = useState('');
  const [types, setTypes] = useState<LinkTypeOption[] | null>(null);
  const [sprints, setSprints] = useState<SprintOption[] | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const targetBox = useRef<HTMLDivElement | null>(null);

  const people = useProjectPeople(project, action === 'assign');
  const peopleReady = people.status === 'ready' ? people.people : [];
  // La définition de chaque ticket : celle de son tracker sur un board multi-trackers, sinon celle de la vue.
  const defOf = useMemo<DefOf>(
    () => (item) => (item.tracker ? defs?.get(item.tracker) : undefined) ?? def,
    [def, defs],
  );
  const transitions = useMemo(() => applicableTransitionsOf(defOf, items), [defOf, items]);
  const primaryDef = defOf(items[0] ?? { key: '', version: 1, status: '', values: {} }) ?? def;
  const hasAssignee = assigneeFieldOf(primaryDef) !== null;
  /** Le nom de l'état d'arrivée d'une transition, lu dans la définition du tracker qui la porte. */
  const toNameOfTransition = (tr: (typeof transitions)[number]): string => {
    for (const item of items) {
      const d = defOf(item);
      const found = d?.transitions.find((x) => x.name === tr.name);
      if (d && found)
        return d.statuses.find((s) => s.id === found.toStatusId)?.name ?? tr.toStatusId;
    }
    return primaryDef.statuses.find((s) => s.id === tr.toStatusId)?.name ?? tr.toStatusId;
  };

  // À l'ouverture de la fenêtre, le choix repart de zéro et les données de l'action se lisent.
  useEffect(() => {
    if (!action) return;
    setPerson('');
    setTransitionName(transitions[0]?.name ?? '');
    setLinkType('');
    setQuery('');
    setChosen(null);
    setSprintId('');
    setFailure(null);
    setPending(false);
    if (action === 'link') {
      let live = true;
      api<unknown>('GET', `/v1/projects/${enc(project)}/link-types`).then(
        (raw) => {
          if (!live) return;
          const list = readLinkTypes(raw);
          setTypes(list);
          setLinkType((current) =>
            list.some((k) => k.key === current) ? current : (list[0]?.key ?? ''),
          );
        },
        () => live && setTypes([]),
      );
      return () => {
        live = false;
      };
    }
    if (action === 'move') {
      let live = true;
      api<unknown>('GET', `/v1/projects/${enc(project)}/sprints`).then(
        (raw) => {
          if (!live) return;
          const list = readSprints(raw);
          setSprints(list);
          setSprintId((current) =>
            list.some((s) => s.id === current) ? current : (list[0]?.id ?? ''),
          );
        },
        () => live && setSprints([]),
      );
      return () => {
        live = false;
      };
    }
    return undefined;
  }, [action, project, transitions]);

  const search = useTicketSearch(action === 'link', query, chosen === null);
  const candidates = search.hits
    .filter((hit) => !items.some((i) => i.key === hit.key) && (hit.project ?? '') === project)
    .slice(0, 6);
  const typed = FULL_KEY.test(query.trim()) ? query.trim().toUpperCase() : null;
  const linkTarget = chosen ?? typed;

  const plan = useMemo<MassPlan | null>(() => {
    if (action === 'assign') {
      if (person === '' || !hasAssignee) return null;
      return {
        kind: 'assign',
        person,
        personName: peopleReady.find((p) => p.id === person)?.name ?? person,
      };
    }
    if (action === 'transition') {
      if (!transitionName) return null;
      return {
        kind: 'transition',
        transitionName,
        transitionToName: transitionToNameOf(primaryDef, transitionName),
      };
    }
    if (action === 'link') {
      if (!linkTarget || !linkType) return null;
      return {
        kind: 'link',
        linkTo: linkTarget,
        linkType,
        linkTypeLabel: types?.find((k) => k.key === linkType)?.outwardLabel ?? linkType,
      };
    }
    if (action === 'move') {
      if (!sprintId) return null;
      return {
        kind: 'move',
        sprintId,
        sprintName: sprints?.find((s) => s.id === sprintId)?.name ?? sprintId,
      };
    }
    return null;
  }, [
    action,
    person,
    hasAssignee,
    peopleReady,
    transitionName,
    primaryDef,
    linkTarget,
    linkType,
    types,
    sprintId,
    sprints,
  ]);

  const preview = useMemo(() => {
    if (!plan) return '';
    if (plan.kind === 'assign') return t.previewAssign(plan.personName ?? '');
    if (plan.kind === 'transition')
      return t.previewTransition(plan.transitionName ?? '', plan.transitionToName ?? '');
    if (plan.kind === 'link') return t.previewLink(plan.linkTypeLabel ?? '', plan.linkTo ?? '');
    return t.previewMove(plan.sprintName ?? '');
  }, [plan, t]);

  const title = action ? t.dialog[action](items.length) : '';

  /** Exécute le plan, annonce le résultat, propose « Annuler » quand des tickets ont de quoi être remis comme avant. */
  const execute = async () => {
    if (!plan || pending) return;
    setPending(true);
    setFailure(null);
    try {
      const outcomes = await runMass(project, defOf, plan, items, t.lockedBy);
      const applied = outcomes.filter(
        (o): o is MassOutcome & { undo: NonNullable<MassOutcome['undo']> } => o.ok && !!o.undo,
      );
      const okCount = outcomes.filter((o) => o.ok).length;
      const failed = outcomes.filter((o) => !o.ok);
      const done =
        plan.kind === 'assign'
          ? t.doneAssign(plan.personName ?? '', okCount)
          : plan.kind === 'transition'
            ? t.doneTransition(plan.transitionName ?? '', okCount)
            : plan.kind === 'link'
              ? t.doneLink(plan.linkTo ?? '', okCount)
              : t.doneMove(plan.sprintName ?? '', okCount);
      const message =
        failed.length > 0
          ? `${done} ${t.refusals(failed.length)} ${failed
              .slice(0, 3)
              .map((f) => t.refusalItem(f.key, f.message ?? t.notApplicable))
              .join(' ')}${failed.length > 3 ? ' …' : ''}`
          : done;
      onActionChange(null);
      onClear();
      onChanged();
      if (applied.length > 0) {
        const entries: MassUndoEntry[] = applied.map((o) => ({ key: o.key, undo: o.undo }));
        notify({
          message,
          actionLabel: t.undo,
          onAction: () => {
            void undoMass(project, entries, t.lockedBy).then((result) => {
              notify({
                message: `${t.undone(result.undone)}${
                  result.failures.length > 0
                    ? ` ${t.refusals(result.failures.length)} ${result.failures
                        .slice(0, 3)
                        .map((f) => t.refusalItem(f.key, f.message))
                        .join(' ')}`
                    : ''
                }`,
              });
              onChanged();
            });
          },
        });
      } else {
        notify({ message });
      }
    } catch (error) {
      setFailure(t.failed(error instanceof Error ? error.message : String(error)));
    } finally {
      setPending(false);
    }
  };

  const close = () => onActionChange(null);

  return (
    <>
      <div role="toolbar" aria-label={t.bar} className="ath-mass">
        {/* compteur annoncé à l'apparition de la barre (revue L30) : région polie, le texte visible suffit */}
        <span role="status">
          <b className="ath-mass__count">{t.count(items.length)}</b>
        </span>
        <Button
          variant="secondary"
          size="sm"
          className="ath-mass__action"
          isDisabled={!hasAssignee}
          {...(assignKey ? { shortcut: assignKey } : {})}
          {...(assignAria ? { keyShortcuts: assignAria } : {})}
          onPress={() => onActionChange('assign')}
        >
          {t.assign}
          {assignKey ? <Kbd>{assignKey}</Kbd> : null}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="ath-mass__action"
          isDisabled={transitions.length === 0}
          {...(transitionKey ? { shortcut: transitionKey } : {})}
          {...(transitionAria ? { keyShortcuts: transitionAria } : {})}
          onPress={() => onActionChange('transition')}
        >
          {t.transition}
          {transitionKey ? <Kbd>{transitionKey}</Kbd> : null}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="ath-mass__action"
          {...(linkKey ? { shortcut: linkKey } : {})}
          {...(linkAria ? { keyShortcuts: linkAria } : {})}
          onPress={() => onActionChange('link')}
        >
          {t.link}
          {linkKey ? <Kbd>{linkKey}</Kbd> : null}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="ath-mass__action"
          onPress={() => onActionChange('move')}
        >
          {t.move}
        </Button>
        <IconButton icon="close" label={t.clear} onPress={onClear} />
      </div>

      <Modal
        isOpen={action !== null}
        onOpenChange={(open) => {
          if (!open) close();
        }}
        role="dialog"
        size="sm"
        title={title}
        description={preview}
        closeLabel={t.cancel}
        footer={(closeModal) => (
          <>
            <Button variant="secondary" onPress={closeModal}>
              {t.cancel}
            </Button>
            <Button
              variant="primary"
              isPending={pending}
              isDisabled={!plan}
              onPress={() => void execute()}
            >
              {pending ? t.executing : t.execute}
            </Button>
          </>
        )}
      >
        <div className="ath-mass__form">
          {action === 'assign' ? (
            people.status === 'failed' ? (
              <p role="alert" className="ath-mass__failure">
                {t.peopleFailed}
              </p>
            ) : (
              <Select
                label={t.assignTo}
                options={peopleReady.map((p) => ({ id: p.id, label: p.name }))}
                value={person}
                placeholder={t.choose}
                onChange={setPerson}
              />
            )
          ) : null}
          {action === 'transition' ? (
            transitions.length === 0 ? (
              <p className="ath-mass__hint">{t.noTransitions}</p>
            ) : (
              <Select
                label={t.transitionChoice}
                options={transitions.map((tr) => ({
                  id: tr.name,
                  label: `${tr.name} → ${toNameOfTransition(tr)}`,
                }))}
                value={transitionName}
                onChange={setTransitionName}
              />
            )
          ) : null}
          {action === 'link' ? (
            <>
              <Select
                label={t.linkType}
                options={(types ?? []).map((k) => ({ id: k.key, label: k.outwardLabel }))}
                value={linkType}
                placeholder={t.choose}
                onChange={setLinkType}
              />
              <div ref={targetBox}>
                <TextField
                  label={t.linkTarget}
                  hint={t.linkHint}
                  value={chosen ?? query}
                  onChange={(next) => {
                    setChosen(null);
                    setQuery(next);
                  }}
                  mono
                />
              </div>
              {chosen === null && query.trim() !== '' ? (
                <ul className="ath-mass__candidates" aria-label={t.linkResults}>
                  {candidates.map((hit) => (
                    <li key={hit.key}>
                      <button
                        type="button"
                        className="ath-mass__candidate"
                        onClick={() => {
                          setChosen(hit.key);
                          requestAnimationFrame(() =>
                            targetBox.current?.querySelector('input')?.focus(),
                          );
                        }}
                      >
                        <span translate="no" className="ath-mass__candidate-key">
                          {hit.key}
                        </span>
                        <span>{hit.title ?? hit.statusName}</span>
                      </button>
                    </li>
                  ))}
                  {candidates.length === 0 && !search.busy ? (
                    <li className="ath-mass__hint">
                      {search.failed ? t.linkSearchFailed : t.linkNone}
                    </li>
                  ) : null}
                </ul>
              ) : null}
            </>
          ) : null}
          {action === 'move' ? (
            sprints !== null && sprints.length === 0 ? (
              <p className="ath-mass__hint">{t.noSprints}</p>
            ) : (
              <Select
                label={t.moveSprint}
                options={(sprints ?? []).map((s) => ({ id: s.id, label: s.name }))}
                value={sprintId}
                placeholder={t.choose}
                onChange={setSprintId}
              />
            )
          ) : null}
          <div className="ath-mass__keys">
            <span className="ath-mass__keys-label">{t.keysLabel}</span>
            {items.map((item) => (
              <KeyChip key={item.key} variant="boxed">
                {item.key}
              </KeyChip>
            ))}
          </div>
          {failure ? (
            <p role="alert" className="ath-mass__failure">
              {failure}
            </p>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
