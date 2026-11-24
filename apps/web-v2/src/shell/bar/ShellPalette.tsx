import { useEffect, useState } from 'react';
import { CommandPalette, type CommandGroup } from '@athena/ui-v2';
import { useT } from '../../i18n';

/**
 * La palette de commandes de la coque : la fenêtre, ses textes et sa saisie. Elle s'ouvre par le champ de la barre ou par `Ctrl K`.
 * Les résultats (projets, trackers, vues, tickets, actions) arrivent avec la recherche ; d'ici là elle s'ouvre, reçoit la saisie,
 * dit qu'elle n'a rien à montrer, et rend le focus à ce qui l'avait.
 */
export interface ShellPaletteProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Les résultats, groupe par groupe. */
  groups?: readonly CommandGroup[];
}

const NO_GROUPS: readonly CommandGroup[] = [];

export function ShellPalette({ isOpen, onOpenChange, groups = NO_GROUPS }: ShellPaletteProps) {
  const t = useT().shell.bar.palette;
  const [query, setQuery] = useState('');
  // La saisie ne survit pas à la fermeture : la palette s'ouvre toujours sur un champ vide.
  useEffect(() => {
    if (!isOpen) setQuery('');
  }, [isOpen]);
  return (
    <CommandPalette
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      query={query}
      onQueryChange={setQuery}
      groups={groups}
      messages={{ ...t, shortcut: (keys) => t.shortcut(keys.join(' ')) }}
      onSelect={() => undefined}
    />
  );
}
