import { useRef, useState } from 'react';
import { Button, Modal } from '@athena/ui-v2';
import { errorMessage } from '@athena/web-core';
import { useT } from '../../i18n';
import { leaveTo } from '../../session/navigate';
import { LEGACY_HREF, turnOffV2 } from '../legacy';

/**
 * « Revenir à l'ancienne interface », pour l'administration quand `ui.v2` est actif : la bascule est celle de toute l'organisation, la
 * fenêtre le dit avant d'écrire. Elle écrit `ui.v2 = inactif`, puis ouvre l'ancienne interface (qui ne renvoie plus vers la v2). Un
 * échec laisse la fenêtre ouverte, avec ce que l'API répond : rien n'est changé, la personne peut réessayer ou rester.
 */
export interface LegacyDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Où ouvre l'ancienne interface une fois la clé rendue : le chemin équivalent de la page courante. */
  to?: string;
}

export function LegacyDialog({ isOpen, onOpenChange, to = LEGACY_HREF }: LegacyDialogProps) {
  const t = useT().shell.bar.legacy;
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // Un envoi à la fois : un second appui pendant l'envoi n'en lance pas un autre.
  const sending = useRef(false);

  const confirm = async () => {
    if (sending.current) return;
    sending.current = true;
    setPending(true);
    setFailure(null);
    try {
      await turnOffV2();
      leaveTo(to);
    } catch (error) {
      setFailure(`${t.failed} ${errorMessage(error)}`);
      sending.current = false;
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(open) => {
        // Pendant l'envoi la fenêtre reste : la clé est en train d'être écrite, fermer ferait croire qu'il n'y a rien eu.
        if (!open && sending.current) return;
        if (!open) setFailure(null);
        onOpenChange(open);
      }}
      size="sm"
      title={t.title}
      description={t.description}
      closeLabel={t.close}
      footer={(close) => (
        <>
          <Button variant="secondary" isDisabled={pending} onPress={close}>
            {t.stay}
          </Button>
          {/* `isPending` : le bouton garde le focus (il n'est pas désactivé) et ignore un second appui ; le texte dit ce qui se passe. */}
          <Button variant="primary" isPending={pending} onPress={() => void confirm()}>
            {pending ? t.pending : t.confirm}
          </Button>
        </>
      )}
    >
      <p>{t.hint}</p>
      {failure ? (
        <p role="alert" className="ath-form__error">
          {failure}
        </p>
      ) : null}
    </Modal>
  );
}
