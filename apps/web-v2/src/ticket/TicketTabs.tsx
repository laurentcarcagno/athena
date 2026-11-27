import {
  TabPanel,
  Tabs,
  type GraphStatus,
  type Mentionable,
  type TabItem,
  type TicketSuggestion,
} from '@athena/ui-v2';
import type { LockInfo } from '@athena/web-core';
import { useT } from '../i18n';
import { CodeTab } from './CodeTab';
import { DiscussionTab } from './DiscussionTab';
import { LinksTab } from './LinksTab';
import { testEntries } from './links-model';
import type { Acknowledge } from './SuspectBanner';
import { TestsTab } from './TestsTab';
import { TimeTab, type FocusRequest } from './TimeTab';
import { tabOf, type TicketTab } from './tabs';
import type { TicketCode } from './use-ticket-code';
import type { TicketDiscussion } from './use-ticket-discussion';
import type { TicketCitations, TicketLinks } from './use-ticket-links';
import type { TicketTime } from './use-ticket-time';

/**
 * Les onglets de la fiche (planche Ticket, sous le contenu) : Liens, Tests, Code, Temps et Discussion, avec leur nombre quand il y en a
 * un. Les autres onglets du contrat d'URL viennent avec le lot L28 ; ils ne sont pas annoncés avant (aucune entrée ne mène à un écran vide).
 *
 * Le nombre de liens s'écrit dès que les liens sont lus ; celui des tests attend que tous les tickets reliés soient lus (il faut connaître
 * le type de leur tracker) ; celui du code compte les références GitLab (branches, merge requests, commits) ; celui de la discussion
 * compte les commentaires. Le temps n'a pas de nombre (planche Ticket).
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
  /** Le ticket s'écrit : rôle d'écriture, et personne d'autre ne tient le verrou d'édition. */
  canWrite: boolean;
  onLocked: (info: LockInfo) => void;
  onFocusTab: () => void;
  code: TicketCode;
  /** Rôle d'écriture du ticket, sans le verrou : le code et le temps ne sont pas des écritures du ticket. */
  canAct: boolean;
  isAdmin: boolean;
  onNewBranch: () => void;
  onNewMr: (branch: string) => void;
  onBackport: () => void;
  time: TicketTime;
  user: { id: string; username: string; roles: readonly string[] };
  onStartTimer: () => void;
  timeFocus: FocusRequest;
  discussion: TicketDiscussion;
  /** Personnes du projet, proposées après « @ » dans le composer de commentaire. */
  mentionables: readonly Mentionable[];
  /** Tickets du projet, proposés quand on tape une clé dans le composer. */
  ticketSuggestions: readonly TicketSuggestion[];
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
  code,
  canAct,
  isAdmin,
  onNewBranch,
  onNewMr,
  onBackport,
  time,
  user,
  onStartTimer,
  timeFocus,
  discussion,
  mentionables,
  ticketSuggestions,
}: TicketTabsProps) {
  const t = useT().ticket.tabs;
  const linkCount = links.load.status === 'ready' ? links.load.rows.length : undefined;
  const testCount = links.settled ? testEntries(links.entries).length : undefined;
  const codeCount = code.load.status === 'ready' ? code.load.refs.length : undefined;
  const commentCount =
    discussion.comments.status === 'ready' ? discussion.comments.rows.length : undefined;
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
    {
      id: 'code',
      label: t.code,
      ...(codeCount !== undefined ? { count: codeCount, countLabel: t.codeCount(codeCount) } : {}),
    },
    { id: 'temps', label: t.time },
    {
      id: 'discussion',
      label: t.discussion,
      ...(commentCount !== undefined
        ? { count: commentCount, countLabel: t.discussionCount(commentCount) }
        : {}),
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
      <TabPanel id="code">
        <CodeTab
          project={project}
          ticketKey={ticket.key}
          code={code}
          canWrite={canAct}
          canCancel={isAdmin}
          onNewBranch={onNewBranch}
          onNewMr={onNewMr}
          onBackport={onBackport}
        />
      </TabPanel>
      <TabPanel id="temps">
        <TimeTab
          project={project}
          ticketKey={ticket.key}
          time={time}
          canLog={canAct}
          user={user}
          onStartTimer={onStartTimer}
          focus={timeFocus}
        />
      </TabPanel>
      <TabPanel id="discussion">
        <DiscussionTab
          project={project}
          ticketKey={ticket.key}
          discussion={discussion}
          mentionables={mentionables}
          tickets={ticketSuggestions}
          canAct={canAct}
        />
      </TabPanel>
    </Tabs>
  );
}
