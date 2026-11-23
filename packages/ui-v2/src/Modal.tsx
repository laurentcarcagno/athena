import { useId, type ReactNode } from 'react';
import { cx } from './cx';
import { IconButton } from './Button';
import { Layer, type LayerRole } from './Layer';

interface ModalBase {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** `md` : la largeur de la palette. `sm` : une confirmation ou une saisie courte. */
  size?: 'sm' | 'md';
  /** `center` (défaut) ou `top`, sous la barre haute, comme la palette de commandes. */
  placement?: 'center' | 'top';
  /**
   * `alertdialog` : une confirmation qui interrompt (« Supprimer ce ticket ? »). Le lecteur d'écran lit le texte avec le titre, et
   * l'appui à côté ne la ferme pas (une réponse est attendue).
   */
  role?: LayerRole;
  /** L'appui sur le voile ferme la modale. Par défaut oui, sauf pour une boîte d'alerte. */
  isDismissable?: boolean;
  className?: string;
}

/** Avec un titre : un en-tête (titre, texte d'aide, bouton Fermer), un corps qui défile et un pied d'actions. */
export interface TitledModalProps extends ModalBase {
  /** Titre visible, nom de la modale : le verbe de l'action (« Créer un ticket ») ou la question (« Supprimer ce ticket ? »). */
  title: string;
  /** Une phrase sous le titre, lue avec lui. */
  description?: string;
  /** Nom du bouton qui ferme (« Fermer ») : l'appelant le donne dans la langue de l'interface. */
  closeLabel: string;
  label?: undefined;
  children: ReactNode | ((close: () => void) => ReactNode);
  /** Les actions du pied, à droite : le bouton principal en dernier. Une fonction reçoit `close`. */
  footer?: ReactNode | ((close: () => void) => ReactNode);
}

/** Sans titre : le panneau n'a que son nom accessible, l'appelant en dessine tout l'intérieur (palette de commandes). */
export interface BareModalProps extends ModalBase {
  /** Nom de la modale (« Palette de commandes »). */
  label: string;
  title?: undefined;
  description?: undefined;
  closeLabel?: undefined;
  footer?: undefined;
  children: ReactNode | ((close: () => void) => ReactNode);
}

export type ModalProps = TitledModalProps | BareModalProps;

/**
 * Modale. À l'ouverture le focus entre dans le panneau et y reste (`Tab` et `Maj Tab` bouclent), à la fermeture il revient à
 * l'élément qui l'avait ; `Échap` ferme, l'appui sur le voile aussi. L'état est tenu par l'appelant (`isOpen`) : la modale ne
 * connaît pas son bouton.
 *
 * Elle n'est pas faite de `Modal` de React Aria Components (CSP, voir `Layer.tsx`). L'apparition est animée, la fermeture est
 * immédiate. Un menu ou une liste ouverts dans la modale se ferment d'abord à `Échap`.
 */
export function Modal(props: ModalProps) {
  const { isOpen, onOpenChange, size = 'md', placement = 'center', role, className } = props;
  const alert = role === 'alertdialog';
  const close = () => onOpenChange(false);
  const descriptionId = useId();
  const titled = props.title !== undefined;
  const render = (node: ReactNode | ((close: () => void) => ReactNode)) =>
    typeof node === 'function' ? node(close) : node;
  return (
    <Layer
      variant="modal"
      isOpen={isOpen}
      onClose={close}
      isDismissable={props.isDismissable ?? !alert}
      {...(role ? { role } : {})}
      {...(titled ? {} : { 'aria-label': props.label })}
      {...(titled && props.description ? { 'aria-describedby': descriptionId } : {})}
      className={cx(`ath-layer--${placement}`)}
      panelClassName={cx(
        'ath-modal',
        `ath-modal--${size}`,
        !titled && 'ath-modal--bare',
        className,
      )}
    >
      {({ titleProps, contentProps }) =>
        titled ? (
          <>
            <header className="ath-modal__header">
              <div className="ath-modal__heading">
                <h2 {...titleProps} className="ath-modal__title">
                  {props.title}
                </h2>
                {props.description ? (
                  <p id={descriptionId} className="ath-modal__description">
                    {props.description}
                  </p>
                ) : null}
              </div>
              <IconButton icon="close" label={props.closeLabel} onPress={close} tooltip={false} />
            </header>
            <div {...(alert && !props.description ? contentProps : {})} className="ath-modal__body">
              {render(props.children)}
            </div>
            {props.footer ? (
              <footer className="ath-modal__footer">{render(props.footer)}</footer>
            ) : null}
          </>
        ) : (
          render(props.children)
        )
      }
    </Layer>
  );
}
