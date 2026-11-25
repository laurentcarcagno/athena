import {
  MenuButton,
  type BottomBarItem,
  type RailEntry,
  type RailLinkEntry,
  type RailSectionSpec,
} from '@athena/ui-v2';
import { useT } from '../i18n';

/**
 * La navigation des petits écrans (sous `breakpoint.narrow`), composée à partir du rail que la personne voit : une entrée n'existe ici
 * que si le rail l'a (rôle, module, écran livré : règle 7 du plan). La barre basse reprend Mon travail et Projets, y ajoute Chercher ;
 * « Menu », qui ouvre le rail complet, est ajouté par la coque. Le sélecteur de section du projet reprend les entrées du rail du projet.
 */

const isLink = (entry: RailEntry): entry is RailLinkEntry => entry.kind === 'link';

const linksOf = (sections: readonly RailSectionSpec[], id: string): RailLinkEntry[] =>
  (sections.find((section) => section.id === id)?.entries ?? []).filter(isLink);

/** Les sections du projet courant (le groupe « project » du rail) : vide hors projet, ou tant qu'aucun de ses écrans n'est livré. */
export const projectSections = (sections: readonly RailSectionSpec[]): RailLinkEntry[] =>
  linksOf(sections, 'project');

/** Les entrées de la barre basse, dans l'ordre : Mon travail, Projets (si le rail les a), Chercher (toujours : la palette est livrée). */
export function bottomItems(
  sections: readonly RailSectionSpec[],
  labels: { search: string },
  onSearch: () => void,
  searchOpen: boolean,
): BottomBarItem[] {
  const global = linksOf(sections, 'global');
  const items: BottomBarItem[] = [];
  for (const id of ['work', 'projects']) {
    const entry = global.find((candidate) => candidate.id === id);
    if (entry)
      items.push({
        id,
        label: entry.label,
        icon: entry.icon,
        href: entry.href,
        ...(entry.current ? { current: true } : {}),
      });
  }
  items.push({
    id: 'search',
    label: labels.search,
    icon: 'search',
    hasPopup: 'dialog',
    isExpanded: searchOpen,
    onPress: onSearch,
  });
  return items;
}

/**
 * Le sélecteur de section du projet : un bouton qui dit la section courante et ouvre la liste des sections du projet (Vue d'ensemble,
 * Backlog, Board…). Chaque choix est un lien. Rien sans projet dans l'adresse, ni sans entrée livrée dans le rail du projet.
 */
export function SectionPicker({
  sections,
  project,
}: {
  sections: readonly RailSectionSpec[];
  project: string | null;
}) {
  const t = useT().shell.mobile;
  const entries = projectSections(sections);
  if (!project || entries.length === 0) return null;
  const current = entries.find((entry) => entry.current);
  return (
    <MenuButton
      label={current?.label ?? t.section}
      {...(current ? { icon: current.icon } : {})}
      menuLabel={t.sectionOf(project)}
      placement="bottom start"
      selectedKey={current?.id ?? null}
      onSelectionChange={() => undefined}
      items={entries.map((entry) => ({
        id: entry.id,
        label: entry.label,
        icon: entry.icon,
        href: entry.href,
      }))}
    />
  );
}
