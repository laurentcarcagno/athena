import type { ReactNode } from 'react';
import { Button, ErrorState, Modal, Skeleton, type MenuEntry } from '@athena/ui-v2';
import { useT } from '../i18n';

/**
 * Les composants partagés des six sections d'organisation de l'Administration livrées en L67 : le bloc
 * « Aperçu d'impact » affiché dans chaque fenêtre **avant** le bouton « Valider » (règle de la phase J,
 * aperçu calculé côté client — B-19, B-23), l'enveloppe de section (chargement / erreur / vide) et la
 * fenêtre de suppression (confirmation avec aperçu).
 */

/** Le bloc « Aperçu d'impact » d'une fenêtre L67, avant le bouton « Valider » (règle de la phase J). */
export function ImpactPreview({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="ath-admin__impact">
      <p className="ath-admin__impact-title">{title}</p>
      <div className="ath-admin__impact-body">{children}</div>
    </div>
  );
}

/** L'enveloppe d'une section L67 : titre, intro, puis chargement / erreur / contenu. */
export function SectionShell({
  titleId,
  title,
  intro,
  state,
  reload,
  loadingLabel,
  errorTitle,
  retryLabel,
  children,
}: {
  titleId: string;
  title: string;
  intro: string;
  state: { status: string };
  reload: () => void;
  loadingLabel: string;
  errorTitle: string;
  retryLabel: string;
  children: ReactNode;
}) {
  return (
    <section className="ath-admin__section" aria-labelledby={titleId}>
      <h2 className="ath-admin__section-title" id={titleId}>
        {title}
      </h2>
      <p className="ath-page__lead">{intro}</p>
      {state.status === 'loading' ? (
        <Skeleton label={loadingLabel} lines={4} />
      ) : state.status === 'error' ? (
        <ErrorState
          title={errorTitle}
          retry={{ label: retryLabel, onPress: reload }}
          headingLevel={3}
        />
      ) : (
        children
      )}
    </section>
  );
}

/** La fenêtre de suppression (confirmation, `alertdialog`) avec son aperçu d'impact avant validation. */
export function RemoveDialog({
  open,
  title,
  impact,
  pending,
  failure,
  cancelLabel,
  confirmLabel,
  removingLabel,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  impact: ReactNode;
  pending: boolean;
  failure: string | null;
  cancelLabel: string;
  confirmLabel: string;
  removingLabel: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      role="alertdialog"
      size="sm"
      title={title}
      closeLabel={cancelLabel}
      footer={(close) => (
        <>
          <Button variant="secondary" onPress={close}>
            {cancelLabel}
          </Button>
          <Button variant="danger" isPending={pending} onPress={onConfirm}>
            {pending ? removingLabel : confirmLabel}
          </Button>
        </>
      )}
    >
      {impact}
      {failure !== null ? (
        <p className="ath-form__error" role="alert">
          {failure}
        </p>
      ) : null}
    </Modal>
  );
}

/** Le pied de fenêtre standard d'une écriture L67, rendu par `Modal` : « Annuler » (ferme) puis « Valider ». */
export function dialogFooter(
  close: () => void,
  pending: boolean,
  disabled: boolean,
  labels: { cancel: string; confirm: string; saving: string },
  onConfirm: () => void,
) {
  return (
    <>
      <Button variant="secondary" onPress={close}>
        {labels.cancel}
      </Button>
      <Button variant="primary" isPending={pending} isDisabled={disabled} onPress={onConfirm}>
        {pending ? labels.saving : labels.confirm}
      </Button>
    </>
  );
}

/** Les entrées de menu d'une ligne, traduites depuis le dictionnaire. */
export function menuEntriesOf(entries: Array<[string, string]>): MenuEntry[] {
  return entries.map(([id, label]) => ({ id, label }));
}

/** Le libellé d'état « Livré / Modifié / Organisation » d'une ligne. */
export function originLabelOf(
  builtin: boolean,
  modified: boolean,
  tags: { builtin: string; modified: string; own: string },
): string {
  if (builtin) return modified ? tags.modified : tags.builtin;
  return tags.own;
}

export function useL67Common() {
  const t = useT();
  return t.admin.l67.common;
}
