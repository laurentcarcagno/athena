import { useMemo, useState, type FormEvent } from 'react';
import { Button, IconButton, Modal, Select, TextField } from '@athena/ui-v2';
import { useT } from '../i18n';
import { lagOf, linkTargetsOf } from './gantt-edit-model';
import { readableOf } from './use-gantt-edit';
import type { GanttLink, GanttTask } from './gantt-model';

/**
 * « Lier à… » du Gantt (lot L45) : crée un lien « précède » de la tâche choisie vers une autre tâche du
 * planning, avec un décalage en jours ouvrés (`POST …/artifacts/:from/links` puis `POST …/schedule/apply`
 * : replanification en un commit). Les cibles qui créeraient un cycle ne sont pas proposées ; si le serveur
 * refuse quand même (422), son message — clair — est répété dans la fenêtre, qui reste ouverte. La fenêtre
 * liste aussi les liens de la tâche : décalage modifiable (`Planning_setLag`) et retrait (`DELETE …/links/:id`).
 */
export interface GanttLinkDialogProps {
  task: GanttTask;
  tasks: readonly GanttTask[];
  links: readonly GanttLink[];
  onClose: () => void;
  /** Crée le lien puis replanifie ; lève une erreur lisible si le serveur refuse (cycle 422, verrou 423). */
  onLink: (from: string, to: string, lagDays: number) => Promise<void>;
  /** Change le décalage d'un lien existant. */
  onLag: (id: string, lagDays: number) => Promise<void>;
  /** Retire un lien. */
  onUnlink: (id: string) => Promise<void>;
}

export function GanttLinkDialog({
  task,
  tasks,
  links,
  onClose,
  onLink,
  onLag,
  onUnlink,
}: GanttLinkDialogProps) {
  const t = useT();
  const L = t.planning.gantt.link;
  const targets = useMemo(() => linkTargetsOf(tasks, links, task.key), [tasks, links, task.key]);
  const [target, setTarget] = useState(targets[0]?.key ?? '');
  const [lag, setLag] = useState('0');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [lagFailure, setLagFailure] = useState<string | null>(null);
  const mine = useMemo(
    () => links.filter((l) => l.from === task.key || l.to === task.key),
    [links, task.key],
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const lagDays = lagOf(lag);
    if (pending || !target || lagDays === null) return;
    setPending(true);
    setFailure(null);
    try {
      await onLink(task.key, target, lagDays);
      onClose();
    } catch (error) {
      // 422 cycle de dépendances (ou autre refus) : le message du serveur est clair, la fenêtre reste ouverte.
      setFailure(L.failed(readableOf(error)));
      setPending(false);
    }
  };

  const commitLag = async (link: GanttLink, raw: string) => {
    const lagDays = lagOf(raw);
    if (lagDays === null || lagDays === link.lag) return;
    setLagFailure(null);
    try {
      await onLag(link.id, lagDays);
    } catch (error) {
      setLagFailure(L.failed(readableOf(error)));
    }
  };

  const remove = async (link: GanttLink) => {
    setLagFailure(null);
    try {
      await onUnlink(link.id);
    } catch (error) {
      setLagFailure(L.unlinkFailed(readableOf(error)));
    }
  };

  return (
    <Modal
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="sm"
      title={L.title(task.key)}
      description={L.description}
      closeLabel={L.close}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {L.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={targets.length === 0 || !target || lagOf(lag) === null}
            onPress={() => void submit({ preventDefault: () => undefined } as FormEvent)}
          >
            {pending ? L.linking : L.confirm}
          </Button>
        </>
      )}
    >
      <form className="ath-stack" onSubmit={(e) => void submit(e)} aria-label={L.title(task.key)}>
        {targets.length === 0 ? (
          <p className="ath-gantt__hint">{L.targetNone}</p>
        ) : (
          <>
            <Select
              label={L.target}
              options={targets.map((x) => ({
                id: x.key,
                label: `${x.key}${x.title === x.key ? '' : ` ${x.title}`}`,
              }))}
              value={target}
              onChange={setTarget}
            />
            <TextField
              label={L.lag}
              hint="0"
              mono
              value={lag}
              onChange={setLag}
              isInvalid={lagOf(lag) === null}
            />
          </>
        )}
        {failure ? (
          <p role="alert" className="ath-gantt__error">
            {failure}
          </p>
        ) : null}
      </form>
      <div className="ath-stack">
        <h3 className="ath-gantt__links-title">{L.existing}</h3>
        {mine.length === 0 ? (
          <p className="ath-gantt__hint">{L.none}</p>
        ) : (
          <ul className="ath-gantt__link-list" aria-label={L.existing}>
            {mine.map((link) => {
              const label = link.from === task.key ? L.precedes(link.to) : L.follows(link.from);
              return (
                <li key={link.id} className="ath-gantt__link-row">
                  <span className="ath-gantt__link-label">{label}</span>
                  <TextField
                    label={L.lagOf(label)}
                    hideLabel
                    mono
                    className="ath-gantt__link-lag"
                    defaultValue={String(link.lag)}
                    onBlur={(e) => void commitLag(link, e.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void commitLag(link, e.currentTarget.value);
                    }}
                  />
                  <IconButton
                    icon="trash"
                    label={L.unlink(label)}
                    tooltip={false}
                    variant="ghost"
                    size="sm"
                    onPress={() => void remove(link)}
                  />
                </li>
              );
            })}
          </ul>
        )}
        {lagFailure ? (
          <p role="alert" className="ath-gantt__error">
            {lagFailure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
