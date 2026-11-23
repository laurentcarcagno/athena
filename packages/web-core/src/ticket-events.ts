import { useStreamEvent } from './stream-hooks';
import type { TicketChange } from './event-stream';

export type { TicketChange } from './event-stream';

/**
 * La page recharge ses données quand un ticket du projet change ; `project` absent : tous les projets. Les changements arrivent par le
 * flux partagé (`sharedEventStream`), qui n'ouvre qu'une connexion pour toute l'application.
 */
export function useTicketChanges(
  project: string | undefined,
  handler: (change: TicketChange) => void,
): void {
  useStreamEvent('ticket', (change) => {
    if (project === undefined || change.project === project) handler(change);
  });
}
