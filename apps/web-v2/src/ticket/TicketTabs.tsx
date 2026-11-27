import { TabPanel, Tabs, type GraphStatus, type TabItem } from '@athena/ui-v2';
import type { LockInfo } from '@athena/web-core';
import { useT } from '../i18n';
import { LinksTab } from './LinksTab';
import { testEntries } from './links-model';
import type { Acknowledge } from './SuspectBanner';
import { TestsTab } from './TestsTab';
import { tabOf, type TicketTab } from './tabs';
import type { TicketCitations, TicketLinks } from './use-ticket-links';

/**
 * Les onglets de la fiche (planche Ticket, sous le contenu) : Liens et Tests, avec leur nombre. Les autres onglets du contrat d'URL
 * viennent avec les lots L26 à L28 ; ils ne sont pas annoncés avant (aucune entrée ne mène à un écran vide).
 *
 * Le nombre de liens s'écrit dès que les liens sont lus ; celui des tests attend que tous les tickets reliés soient lus (il faut connaître
 * le type de leur tracker).
 */
export interface TicketTabsProps {
  project: string;
  ticket: { key: string; title: string; status: GraphStatus };
  mode: 'page' | 'drawer';
  tab: TicketTab;
  onTab: (tab: TicketTab) => void;
  links: TicketLinks;
  citations: TicketCitations;
  acknowledge: Acknowledge;
  canWrite: boolean;
  onLocked: (info: LockInfo) => void;
  onFocusTab: () => void;
}

export function TicketTabs({
  project,
  ticket,
  mode,
  tab,
  onTab,
  links,
  citations,
  acknowledge,
  canWrite,
  onLocked,
  onFocusTab,
}: TicketTabsProps) {
  const t = useT().ticket.tabs;
  const linkCount = links.load.status === 'ready' ? links.load.rows.length : undefined;
  const testCount = links.settled ? testEntries(links.entries).length : undefined;
  const items: TabItem[] = [
    {
      id: 'liens',
      label: t.links,
      ...(linkCount !== undefined ? { count: linkCount, countLabel: t.linksCount(linkCount) } : {}),
    },
    {
      id: 'tests',
      label: t.tests,
      ...(testCount !== undefined ? { count: testCount, countLabel: t.testsCount(testCount) } : {}),
    },
  ];
  return (
    <Tabs
      label={t.label}
      items={items}
      selectedKey={tab}
      size={mode === 'drawer' ? 'sm' : 'md'}
      onSelectionChange={(id) => onTab(tabOf(id))}
    >
      <TabPanel id="liens">
        <LinksTab
          project={project}
          ticket={ticket}
          links={links}
          citations={citations}
          acknowledge={acknowledge}
          canWrite={canWrite}
          onLocked={onLocked}
          onFocusTab={onFocusTab}
        />
      </TabPanel>
      <TabPanel id="tests">
        <TestsTab links={links} canWrite={canWrite} />
      </TabPanel>
    </Tabs>
  );
}
