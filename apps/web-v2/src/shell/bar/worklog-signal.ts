import { useEffect, useRef } from 'react';

/**
 * « Du temps vient d'être enregistré sur ce ticket » : le flux temps réel ne dit rien du temps passé (aucun événement d'API), mais une
 * saisie peut venir d'ailleurs que de l'onglet Temps (la fenêtre « Terminer le chronomètre » de la barre haute, qui n'appartient pas à
 * la fiche). Ce petit signal, dans la page, relie les deux : la fiche relit le temps passé et le dit partout où il s'affiche.
 */
export interface WorklogChange {
  project: string;
  ticket: string;
}

const listeners = new Set<(change: WorklogChange) => void>();

export function notifyWorklogChanged(change: WorklogChange): void {
  for (const listener of [...listeners]) listener(change);
}

/** Appelle `handler` à chaque saisie enregistrée sur ce ticket (de cet onglet ou d'ailleurs dans la page). */
export function useWorklogChanges(project: string, ticket: string, handler: () => void): void {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    const listener = (change: WorklogChange) => {
      if (change.project === project && change.ticket === ticket) latest.current();
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [project, ticket]);
}
