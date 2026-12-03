import { useEffect, useRef, useState } from 'react';
import { Button, ButtonLink, Modal, Select } from '@athena/ui-v2';
import { ApiError, errorMessage } from '@athena/web-core';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import {
  TO_BACKLOG,
  sprintMoveOf,
  sprintTargetsOf,
  type ItemSprint,
  type SprintRights,
} from './sprint-model';
import { applySprintMove, useOpenSprints, type ItemSprintLoad } from './use-ticket-sprint';

type Level = 'h2' | 'h3';
const enc = encodeURIComponent;

/**
 * Le bloc « Sprint » de la colonne des champs (L78) : le sprint en cours ou planifié du ticket, lien vers la page du sprint, et
 * « Ajouter à un sprint » ou « Changer de sprint » selon les droits (`sprintRightsOf`). Le déplacement passe par les opérations de
 * sprint déjà livrées (retrait, ajout) ; la fenêtre dit ce qui va se passer avant « Valider ». Une lecture en échec n'affiche rien :
 * la fiche reste lisible.
 */
export function SprintBlock({
  project,
  ticket,
  load,
  rights,
  titleLevel,
  onMoved,
}: {
  project: string;
  ticket: string;
  load: ItemSprintLoad;
  rights: SprintRights;
  titleLevel: Level;
  onMoved: () => void;
}) {
  const S = useT().ticket.sprintBlock;
  const Title = titleLevel;
  const [open, setOpen] = useState(false);
  if (load.status !== 'ready') return null;
  const current = load.sprint;
  if (current === null && !rights.add) return null;
  return (
    <section className="ath-ticket__block ath-sprint-block" aria-label={S.title}>
      <Title className="ath-ticket__section-title">{S.title}</Title>
      <p className="ath-sprint-block__line">
        {current ? (
          <>
            <ButtonLink
              href={`/p/${enc(project)}/sprints/${enc(current.id)}`}
              variant="ghost"
              size="sm"
              aria-label={S.openLabel(current.name)}
            >
              {current.name}
            </ButtonLink>
            <span className="ath-sprint-block__state">{S.state(current.state)}</span>
          </>
        ) : (
          <span className="ath-code__plain">{S.none}</span>
        )}
      </p>
      {rights.add || rights.move ? (
        <Button variant="secondary" size="sm" onPress={() => setOpen(true)}>
          {current ? S.move : S.add}
        </Button>
      ) : current ? (
        <p className="ath-ticket__hint">{S.managerOnly}</p>
      ) : null}
      <SprintDialog
        isOpen={open}
        onOpenChange={setOpen}
        project={project}
        ticket={ticket}
        current={current}
        canRemove={rights.move}
        onMoved={onMoved}
      />
    </section>
  );
}

function SprintDialog({
  isOpen,
  onOpenChange,
  project,
  ticket,
  current,
  canRemove,
  onMoved,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  project: string;
  ticket: string;
  current: ItemSprint | null;
  canRemove: boolean;
  onMoved: () => void;
}) {
  const S = useT().ticket.sprintBlock;
  const sprints = useOpenSprints(project, isOpen);
  const [target, setTarget] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const sending = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    setTarget('');
    setFailure(null);
    setPending(false);
    sending.current = false;
  }, [isOpen]);

  const targets = sprints.status === 'ready' ? sprintTargetsOf(sprints.sprints, current) : [];
  const options = [
    ...targets.map((s) => ({ id: s.id, label: S.option(s.name, S.state(s.state)) })),
    ...(current && canRemove ? [{ id: TO_BACKLOG, label: S.toBacklog }] : []),
  ];
  const move = sprintMoveOf(current, target);
  const chosen = targets.find((s) => s.id === target);
  const preview =
    move === null
      ? null
      : move.add === null
        ? S.previewBacklog(ticket, current?.name ?? '')
        : current
          ? S.previewMove(ticket, current.name, chosen?.name ?? '')
          : S.previewAdd(ticket, chosen?.name ?? '');

  const submit = async () => {
    if (sending.current || move === null) return;
    sending.current = true;
    setPending(true);
    setFailure(null);
    try {
      await applySprintMove(project, ticket, move);
      notify({
        message: move.add === null ? S.movedBacklog(ticket) : S.moved(ticket, chosen?.name ?? ''),
      });
      onMoved();
      onOpenChange(false);
    } catch (error) {
      const message = error instanceof ApiError ? error.readable : errorMessage(error);
      setFailure(S.failed(message));
      // un retrait passé suivi d'un ajout refusé laisse le ticket au backlog : la fiche le relit
      onMoved();
      sending.current = false;
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      size="sm"
      title={current ? S.moveTitle(ticket) : S.addTitle(ticket)}
      closeLabel={S.close}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {S.cancel}
          </Button>
          <Button
            variant="primary"
            isPending={pending}
            isDisabled={move === null}
            onPress={() => void submit()}
          >
            {S.confirm}
          </Button>
        </>
      )}
    >
      <div className="ath-ticket__link-form">
        {sprints.status === 'error' ? (
          <p role="alert" className="ath-ticket__field-error">
            {S.sprintsFailed}
          </p>
        ) : sprints.status === 'ready' && options.length === 0 ? (
          <p className="ath-ticket__hint">{S.noSprint}</p>
        ) : (
          <Select
            label={S.target}
            placeholder={S.choose}
            options={options}
            value={target === '' ? null : target}
            onChange={setTarget}
            isDisabled={sprints.status !== 'ready'}
          />
        )}
        {preview ? (
          <p className="ath-ticket__link-preview" role="status">
            {preview}
          </p>
        ) : null}
        {failure ? (
          <p role="alert" className="ath-ticket__field-error">
            {failure}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
