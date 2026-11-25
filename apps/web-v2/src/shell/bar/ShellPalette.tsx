import { useEffect } from 'react';
import { CommandPalette, type CommandGroup, type CommandItem } from '@athena/ui-v2';
import type { CommandOpenHow } from '@athena/ui-v2';
import { useT } from '../../i18n';

/**
 * La palette de commandes de la coque : la fenêtre, ses textes et son marquage. Elle s'ouvre par le champ de la barre ou par `Ctrl K`.
 * Qui la tient lui donne la saisie et les résultats (`ShellSearch` les lit sur le serveur ; la galerie en donne d'essai) ; elle rend
 * le focus à ce qui l'avait.
 */
export interface ShellPaletteProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Le texte saisi, tenu par l'appelant : il cherche d'après lui. */
  query: string;
  onQueryChange: (query: string) => void;
  /** Les résultats, groupe par groupe. */
  groups: readonly CommandGroup[];
  /** Des résultats du serveur sont attendus. */
  busy?: boolean;
  /** Un avis sous la liste (recherche échouée). */
  notice?: string;
  /** Niveau de protection de l'instance : rappelé en tête de la fenêtre. */
  protection?: string;
  onSelect?: (item: CommandItem, how: CommandOpenHow) => void;
}

export function ShellPalette({
  isOpen,
  onOpenChange,
  query,
  onQueryChange,
  groups,
  busy,
  notice,
  protection,
  onSelect,
}: ShellPaletteProps) {
  const t = useT();
  const text = t.shell.bar.palette;
  // La saisie ne survit pas à la fermeture : la palette s'ouvre toujours sur un champ vide.
  useEffect(() => {
    if (!isOpen) onQueryChange('');
    // `onQueryChange` change à chaque rendu de l'appelant : seule l'ouverture compte ici.
  }, [isOpen]);
  return (
    <CommandPalette
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      query={query}
      onQueryChange={onQueryChange}
      groups={groups}
      scope={text.scope}
      // `Ctrl Entrée` ouvre la page tant que le tiroir de détail n'existe pas (L20) : la légende ne l'annonce pas.
      drawerShortcut={false}
      {...(busy ? { busy } : {})}
      {...(notice ? { notice } : {})}
      {...(protection ? { marking: { text: protection, detail: t.shell.markingDetail } } : {})}
      messages={{
        label: text.label,
        inputLabel: text.inputLabel,
        placeholder: text.placeholder,
        listLabel: text.listLabel,
        commandsMode: text.commandsMode,
        empty: text.empty,
        searching: text.searching,
        results: text.results,
        open: text.open,
        run: text.run,
        shortcut: (keys) => text.shortcut(keys.join(' ')),
        footer: text.footer,
        keys: text.keys,
      }}
      onSelect={onSelect ?? (() => undefined)}
    />
  );
}
