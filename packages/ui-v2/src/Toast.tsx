import {
  Button as AriaButton,
  Text,
  UNSTABLE_Toast as AriaToast,
  UNSTABLE_ToastContent as AriaToastContent,
  UNSTABLE_ToastList as AriaToastList,
  UNSTABLE_ToastQueue as AriaToastQueue,
  UNSTABLE_ToastRegion as AriaToastRegion,
} from 'react-aria-components';
import { DEFAULTS, resolved } from '@athena/tokens-v2';
import { Icon } from './icons/Icon';

/** Ce qu'un toast porte : un message, et une action facultative (« Annuler »). */
export interface ToastData {
  /** Ce qui vient de se passer, au passé, dans la langue de l'interface : « 3 tickets passés à « Validé » ». */
  message: string;
  /** Nom de l'action : le verbe seul (« Annuler »). Sans lui, le toast ne propose aucune action. */
  actionLabel?: string;
  /** Appelée à l'appui sur l'action, avant la fermeture du toast. */
  onAction?: () => void;
}

export type ToastQueue = AriaToastQueue<ToastData>;

/**
 * Millisecondes d'une durée de jeton (« 6000ms », « 6s »). Une valeur illisible lève une erreur : un délai nul ou absent ferait
 * disparaître le toast aussitôt, ou jamais.
 */
export function durationMs(value: string): number {
  const match = /^(\d+(?:\.\d+)?)(ms|s)$/.exec(value.trim());
  const amount = Number(match?.[1]);
  if (!match || !(amount > 0)) throw new Error(`Durée illisible ou nulle : « ${value} »`);
  return match[2] === 's' ? amount * 1000 : amount;
}

// Ces deux durées ne dépendent ni du thème, ni du mode, ni de la densité (un test le vérifie) : le contexte par défaut suffit.
const tokens = resolved[DEFAULTS.theme][DEFAULTS.mode][DEFAULTS.density];

/** Durée d'affichage d'un toast sans action, en millisecondes (jeton `toast.timeout`). */
export const TOAST_TIMEOUT = durationMs(tokens['--ath-toast-timeout']);
/** Durée d'un toast qui propose une action : plus longue, pour laisser le temps de lire puis d'annuler (`toast.timeout-action`). */
export const TOAST_ACTION_TIMEOUT = durationMs(tokens['--ath-toast-timeout-action']);
/** Nombre maximal de toasts affichés ensemble ; les suivants attendent la fermeture d'un autre. */
export const TOAST_MAX_VISIBLE = 3;

/** File de toasts : une seule par application, affichée par un `ToastRegion`. */
export function createToastQueue(): ToastQueue {
  return new AriaToastQueue<ToastData>({ maxVisibleToasts: TOAST_MAX_VISIBLE });
}

export interface ShowToastOptions {
  /** Durée d'affichage en millisecondes. Omise : `TOAST_TIMEOUT`, ou `TOAST_ACTION_TIMEOUT` quand il y a une action. */
  timeout?: number;
  /** Le toast reste jusqu'à ce qu'on le ferme : il porte alors un bouton de fermeture. */
  persistent?: boolean;
  /** Appelée à la fermeture, qu'elle vienne du délai, de l'action ou du bouton de fermeture. */
  onClose?: () => void;
}

/**
 * Affiche un toast et renvoie sa clé (pour le fermer avec `queue.close(clé)`). Le minuteur s'arrête quand le pointeur ou le focus
 * est dans la région, et repart ensuite : un toast ne disparaît jamais sous la main de la personne qui le lit.
 */
export function showToast(
  queue: ToastQueue,
  data: ToastData,
  options: ShowToastOptions = {},
): string {
  const timeout = options.persistent
    ? undefined
    : (options.timeout ?? (data.actionLabel ? TOAST_ACTION_TIMEOUT : TOAST_TIMEOUT));
  return queue.add(data, {
    ...(timeout !== undefined ? { timeout } : {}),
    ...(options.onClose ? { onClose: options.onClose } : {}),
  });
}

export interface ToastRegionProps {
  queue: ToastQueue;
  /** Nom de la région pour un lecteur d'écran (« Notifications »). */
  label: string;
  /** Nom du bouton de fermeture d'un toast persistant (« Fermer »). */
  closeLabel: string;
}

/**
 * Région des toasts : un repère de page nommé, où `F6` amène le focus. Chaque message est annoncé à son apparition (région vive
 * `role="alert"`), l'action qu'il propose est un vrai bouton atteignable au clavier. La région est posée hors du flux, au-dessus
 * de tout sauf des info-bulles, et n'existe pas quand aucun toast n'est visible.
 */
export function ToastRegion({ queue, label, closeLabel }: ToastRegionProps) {
  return (
    <AriaToastRegion queue={queue} aria-label={label} className="ath-toast-region">
      <AriaToastList<ToastData> className="ath-toast-list">
        {({ toast }) => (
          <AriaToast toast={toast} className="ath-toast">
            <AriaToastContent className="ath-toast__content">
              <Text slot="title" className="ath-toast__message">
                {toast.content.message}
              </Text>
            </AriaToastContent>
            {toast.content.actionLabel ? (
              <AriaButton
                className="ath-toast__action"
                onPress={() => {
                  toast.content.onAction?.();
                  queue.close(toast.key);
                }}
              >
                {toast.content.actionLabel}
              </AriaButton>
            ) : null}
            {toast.timeout === undefined ? (
              <AriaButton slot="close" className="ath-toast__close" aria-label={closeLabel}>
                <Icon name="close" size="sm" />
              </AriaButton>
            ) : null}
          </AriaToast>
        )}
      </AriaToastList>
    </AriaToastRegion>
  );
}
