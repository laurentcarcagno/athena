import { createToastQueue, showToast, type ShowToastOptions, type ToastData } from '@athena/ui-v2';

/**
 * La file de toasts de l'application : une seule, montée par la coque (`Shell`). Les écrans annoncent un résultat par `notify`, au passé
 * et dans la langue de l'interface (« 3 tickets passés à « Validé » »). Les délais, la pause au survol et au focus, `F6` pour atteindre
 * la région viennent du composant (D-19).
 */
export const toastQueue = createToastQueue();

export const notify = (data: ToastData, options?: ShowToastOptions): string =>
  showToast(toastQueue, data, options);
