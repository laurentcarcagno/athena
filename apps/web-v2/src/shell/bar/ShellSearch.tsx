import { useMemo, useState } from 'react';
import type { CommandItem, CommandOpenHow } from '@athena/ui-v2';
import { errorMessage } from '@athena/web-core';
import { useT } from '../../i18n';
import type { ProjectData } from '../rail-model';
import { hasAny, PROJECT_ROLES, type Role } from '../roles';
import { notify } from '../toasts';
import { runTransition, usePaletteProjects, useTicketSearch, useTransitions } from './palette-data';
import { buildGroups, pathOf, rankHits, WRITE_ROLES, type PaletteTexts } from './palette-model';
import { ShellPalette } from './ShellPalette';

/**
 * La palette de commandes branchée sur l'application : elle lit les tickets, les projets et les transitions, compose les groupes
 * (`palette-model.ts`) et fait ce que la ligne choisie dit : ouvrir une adresse du contrat, annoncer que la création arrive, passer un
 * ticket à son état suivant. Les écrans pas encore livrés ne sont pas filtrés ici : la recherche mène à l'adresse du contrat, dont le
 * squelette dit ce qui se passe et renvoie vers l'écran de l'interface actuelle (voir D-33).
 */
/**
 * La création contextuelle est branchée en L30. D'ici là la palette n'offre pas « Créer un ticket dans … » : une ligne qui répond « ça
 * arrive » n'est pas un résultat. À passer à vrai avec L30, en appelant alors la création.
 */
const CREATE_AVAILABLE = false;

export interface ShellSearchProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  roles: ReadonlySet<Role>;
  /** Les rôles de la session, préfixés (`athena-team-member`) : les conditions de transition les nomment ainsi. */
  rawRoles: readonly string[];
  /** Le projet de l'adresse, avec ses modules et trackers ; `null` hors d'un projet. */
  project: ProjectData | null;
  /** Le projet de l'adresse, même quand ses données ne sont pas encore là. */
  projectKey: string | undefined;
  protection: string;
  navigate: (to: string) => void;
  /** Ouvre un ticket dans le tiroir de détail, sur la page où l'on est (`Ctrl Entrée`). */
  openTicket: (key: string) => void;
}

export function ShellSearch({
  isOpen,
  onOpenChange,
  roles,
  rawRoles,
  project,
  projectKey,
  protection,
  navigate,
  openTicket,
}: ShellSearchProps) {
  const t = useT().shell.bar;
  const [query, setQuery] = useState('');
  const reads = hasAny(roles, PROJECT_ROLES);
  const writes = hasAny(roles, WRITE_ROLES);
  const search = useTicketSearch(isOpen, query, reads, rawRoles.join(' '));
  const projects = usePaletteProjects(isOpen, reads);
  const tickets = useMemo(
    () => rankHits(search.hits, query, projectKey),
    [search.hits, query, projectKey],
  );
  const top = tickets[0];
  // Les transitions se lisent quand la recherche a abouti : le ticket du dessus est alors celui de la saisie.
  const transitions = useTransitions(top, rawRoles, isOpen && writes && !search.busy);
  const texts: PaletteTexts = t.palette;
  const groups = useMemo(
    () =>
      buildGroups({
        texts,
        roles,
        project,
        projects,
        tickets,
        transitions,
        canCreate: CREATE_AVAILABLE,
      }),
    [texts, roles, project, projects, tickets, transitions],
  );

  const onSelect = (item: CommandItem, how: CommandOpenHow) => {
    const kind = item.id.split(':')[0];
    if (kind === 'transition' && top) {
      const name = transitions.find(
        (choice) => item.id === `transition:${top.project ?? ''}:${top.key}:${choice.name}`,
      );
      if (!name) return;
      runTransition(top, name.name).then(
        () => notify({ message: t.palette.moved(top.key, name.toStatus) }),
        (error: unknown) => notify({ message: errorMessage(error) }),
      );
      return;
    }
    // `Ctrl Entrée` sur un ticket l'ouvre dans le tiroir, sur la page où l'on est ; ailleurs, comme `Entrée`, la page de la ligne.
    if (kind === 'ticket' && how === 'drawer') {
      const key = item.id.split(':').slice(2).join(':');
      if (key) {
        openTicket(key);
        return;
      }
    }
    const path = pathOf(item.id);
    if (path) navigate(path);
  };

  return (
    <ShellPalette
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      query={query}
      onQueryChange={setQuery}
      groups={groups}
      busy={search.busy}
      {...(search.failed ? { notice: t.palette.searchFailed } : {})}
      protection={protection}
      onSelect={onSelect}
    />
  );
}
