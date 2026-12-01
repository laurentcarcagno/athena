import { useEffect, useState } from 'react';
import { Button, MenuButton, Modal } from '@athena/ui-v2';
import { useT } from '../i18n';
import { notify } from '../shell/toasts';
import { putMarking, readableOf, useExportControl } from '../settings/use-settings';
import { EXPORT_CONTROLS, type ExportControl } from '../settings/settings-model';
import '../settings/settings.css';

/**
 * Le marquage de contrôle export d'un ticket (lot L62) : dans l'en-tête de la fiche, un menu « Marquer »
 * (réservé à `athena-admin` et `athena-pm`, comme l'API `PUT …/artifacts/{key}/marking`) propose les trois
 * niveaux (`ITAR`, `EAR`, `dual_use`) et, quand le ticket est marqué, « Retirer le marquage ».
 *
 * Règle de la phase J : la fenêtre affiche l'aperçu d'impact **avant** validation — le changement (de → vers),
 * la version qui passe à +1, la conséquence de lecture (les ayants droit du contrôle export, lus par
 * `GET …/export-control`) et le caractère audité de l'écriture. L'API n'a pas d'opération d'aperçu pour le
 * marquage (B-19) : l'aperçu est calculé depuis les lectures (D-57).
 */
export function MarkingMenu({
  project,
  ticketKey,
  current,
  canMark,
  onMarked,
}: {
  project: string;
  ticketKey: string;
  /** Marquage courant du ticket (`none` quand il n'est pas marqué). */
  current: ExportControl | 'none';
  canMark: boolean;
  /** Appelé après un marquage accepté : met à jour l'affichage local de la fiche. */
  onMarked: (value: ExportControl | null, version: number) => void;
}) {
  const t = useT();
  const M = t.ticket.marking;
  const [target, setTarget] = useState<ExportControl | null | undefined>(undefined);

  if (!canMark) return null;

  const items = [
    ...EXPORT_CONTROLS.map((value) => ({
      id: value,
      label: t.ticket.protection[value],
      isDisabled: current === value,
    })),
    ...(current !== 'none' ? [{ id: 'none', label: M.unmark, tone: 'danger' as const }] : []),
  ];

  return (
    <>
      <MenuButton
        variant="ghost"
        size="sm"
        icon="shield"
        label={current === 'none' ? M.button : t.ticket.protection[current]}
        menuLabel={M.menu}
        items={items}
        onAction={(id) => setTarget(id === 'none' ? null : (id as ExportControl))}
      />
      <MarkingDialog
        project={project}
        ticketKey={ticketKey}
        current={current}
        target={target}
        onClose={() => setTarget(undefined)}
        onMarked={onMarked}
      />
    </>
  );
}

/** La fenêtre de confirmation du marquage, avec l'aperçu d'impact avant validation (règle de la phase J). */
function MarkingDialog({
  project,
  ticketKey,
  current,
  target,
  onClose,
  onMarked,
}: {
  project: string;
  ticketKey: string;
  current: ExportControl | 'none';
  /** `undefined` : fermée ; `null` : retirer le marquage ; sinon le niveau posé. */
  target: ExportControl | null | undefined;
  onClose: () => void;
  onMarked: (value: ExportControl | null, version: number) => void;
}) {
  const t = useT();
  const M = t.ticket.marking;
  const D = M.dialog;
  const open = target !== undefined;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // Les ayants droit du contrôle export du projet, lus pour l'aperçu d'impact (GET …/export-control).
  const exportCtl = useExportControl(project, open);
  const holders = exportCtl.state.status === 'ready' ? exportCtl.state.value.members.length : null;

  useEffect(() => {
    if (!open) setFailure(null);
  }, [open]);

  const fromLabel = current === 'none' ? t.ticket.protection.none : t.ticket.protection[current];
  const toLabel =
    target === null
      ? t.ticket.protection.none
      : target !== undefined
        ? t.ticket.protection[target]
        : '';

  const submit = async () => {
    if (target === undefined) return;
    setPending(true);
    setFailure(null);
    try {
      const result = await putMarking(project, ticketKey, target);
      onClose();
      onMarked(result.exportControl, result.version);
      notify({
        message: M.done(
          ticketKey,
          result.exportControl === null
            ? t.ticket.protection.none
            : t.ticket.protection[result.exportControl],
        ),
      });
    } catch (error) {
      setFailure(D.failed(readableOf(error)));
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      role="alertdialog"
      size="sm"
      title={D.title(ticketKey)}
      closeLabel={D.cancel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {D.cancel}
          </Button>
          <Button variant="danger" isPending={pending} onPress={() => void submit()}>
            {pending ? D.saving : D.confirm}
          </Button>
        </>
      )}
    >
      {target !== undefined ? (
        <div className="ath-settings__impact">
          <p className="ath-settings__impact-title">{M.impact.title}</p>
          <div className="ath-settings__impact-body">
            <p>{M.impact.change(fromLabel, toLabel)}</p>
            {target !== null && holders !== null ? <p>{M.impact.readers(holders)}</p> : null}
            {target === null ? <p>{M.impact.unmarkNote}</p> : null}
            <p className="ath-settings__impact-note">{M.impact.audit}</p>
          </div>
        </div>
      ) : null}
      {failure !== null ? (
        <p className="ath-form__error" role="alert">
          {failure}
        </p>
      ) : null}
    </Modal>
  );
}
