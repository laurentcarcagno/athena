import { useState } from 'react';
import {
  Button,
  Checkbox,
  MenuButton,
  Popover,
  SectionNav,
  TabPanel,
  Tabs,
  ToggleButton,
  type MenuEntry,
  type SectionNavGroup,
  type TabItem,
} from '@athena/ui-v2';
import type { GalleryMessages } from './messages';

/**
 * Menu, popover, onglets, bascules et navigation de section de `@athena/ui-v2` (lot L12a). Les exemples reprennent les planches
 * Tracker, Ticket et Planning ; les textes sont ceux de la galerie, jamais ceux de l'application.
 */
type Messages = GalleryMessages['components'];

export function Menus({ m }: { m: Messages }) {
  const t = m.menus;
  const [last, setLast] = useState<string | null>(null);
  const [baseline, setBaseline] = useState('cdr');
  const [scale, setScale] = useState('weeks');
  const states = [
    ['draft', m.pills.draft],
    ['review', m.pills.review],
    ['validated', m.pills.validated],
  ] as const;
  const [kept, setKept] = useState<readonly string[]>(['review']);
  const [applied, setApplied] = useState<number | null>(null);

  const actions: MenuEntry[] = [
    { id: 'open', label: t.open, shortcut: t.openShortcut },
    { id: 'copy', label: t.copy, description: t.copyHint },
    { id: 'link', label: t.link, shortcut: t.linkShortcut },
    { id: 'docs', label: t.documentation, href: '#gal-components-menus' },
    { type: 'separator' },
    {
      type: 'section',
      id: 'sensitive',
      label: t.sensitive,
      items: [
        { id: 'unassign', label: t.unassign, isDisabled: true },
        { id: 'remove', label: t.remove, tone: 'danger' },
      ],
    },
  ];
  const labelOf = (id: string) => {
    for (const entry of actions)
      if (entry.type === 'section') {
        const found = entry.items.find((item) => item.id === id);
        if (found) return found.label;
      } else if (entry.type !== 'separator' && entry.id === id) return entry.label;
    return id;
  };
  const baselines = [
    { id: 'cdr', label: t.baselineCdr },
    { id: 'pdr', label: t.baselinePdr },
    { id: 'none', label: t.baselineNone },
  ];
  const scales = [
    { id: 'weeks', label: t.scaleWeeks },
    { id: 'months', label: t.scaleMonths },
    { id: 'quarters', label: t.scaleQuarters },
  ];
  const nameIn = (list: { id: string; label: string }[], id: string) =>
    list.find((item) => item.id === id)?.label ?? id;

  return (
    <div className="gal__stack">
      <div className="gal__row">
        <MenuButton
          label={t.actions}
          menuLabel={t.actionsMenu}
          items={actions}
          onAction={(id) => setLast(t.last(labelOf(id)))}
        />
        <MenuButton
          iconOnly
          label={t.more}
          items={actions}
          onAction={(id) => setLast(t.last(labelOf(id)))}
        />
        <MenuButton
          label={t.baselineTrigger(nameIn(baselines, baseline))}
          menuLabel={t.baselineMenu}
          items={baselines}
          selectedKey={baseline}
          onSelectionChange={setBaseline}
        />
        <MenuButton
          label={nameIn(scales, scale)}
          menuLabel={t.scaleMenu}
          items={scales}
          selectedKey={scale}
          onSelectionChange={setScale}
          size="sm"
        />
        <Popover
          label={t.filterPanel}
          trigger={<Button>{t.filter}</Button>}
          placement="bottom start"
        >
          {(close) => (
            <div className="gal__stack" role="group" aria-label={t.filterStates}>
              {states.map(([id, label]) => (
                <Checkbox
                  key={id}
                  isSelected={kept.includes(id)}
                  onChange={(on) =>
                    setKept((list) => (on ? [...list, id] : list.filter((x) => x !== id)))
                  }
                >
                  {label}
                </Checkbox>
              ))}
              <Button
                variant="primary"
                onPress={() => {
                  setApplied(kept.length);
                  close();
                }}
              >
                {t.filterApply}
              </Button>
            </div>
          )}
        </Popover>
      </div>
      <p className="gal__note" aria-live="polite">
        {applied !== null ? t.filterApplied(applied) : (last ?? t.lastNone)}
      </p>
    </div>
  );
}

function ticketTabs(t: Messages['tabs']): TabItem[] {
  return [
    { id: 'links', label: t.links, count: 4, countLabel: t.linksCount(4) },
    { id: 'tests', label: t.tests, count: 2, countLabel: t.testsCount(2) },
    { id: 'code', label: t.code, count: 2, countLabel: t.codeCount(2) },
    { id: 'time', label: t.time },
    { id: 'discussion', label: t.discussion, count: 3, countLabel: t.discussionCount(3) },
    { id: 'history', label: t.history },
    { id: 'equipment', label: t.equipment, plugin: t.plugin },
  ];
}

export function TabsDemo({ m }: { m: Messages }) {
  const t = m.tabs;
  const panels: readonly [string, string][] = [
    ['links', t.panelLinks],
    ['tests', t.panelTests],
    ['code', t.panelCode],
    ['time', t.panelTime],
    ['discussion', t.panelDiscussion],
    ['history', t.panelHistory],
    ['equipment', t.panelEquipment],
  ];
  const views: readonly [string, string, string][] = [
    ['list', t.list, t.panelList],
    ['tree', t.tree, t.panelTree],
    ['document', t.document, t.panelDocument],
    ['matrix', t.matrix, t.panelMatrix],
    ['graph', t.graph, t.panelGraph],
  ];
  const relations = ticketTabs(t).filter((item) => !item.plugin && item.id !== 'time');
  return (
    <div className="gal__stack gal__stack--fill">
      <Tabs label={t.ticket} items={ticketTabs(t)} defaultSelectedKey="history">
        {panels.map(([id, text]) => (
          <TabPanel key={id} id={id} className="gal__tab-body">
            {text}
          </TabPanel>
        ))}
      </Tabs>
      <Tabs
        label={t.views}
        items={views.map(([id, label]) => ({ id, label }))}
        defaultSelectedKey="list"
      >
        {views.map(([id, , text]) => (
          <TabPanel key={id} id={id} className="gal__tab-body">
            {text}
          </TabPanel>
        ))}
      </Tabs>
      <Tabs
        label={t.planning}
        items={[
          { id: 'gantt', label: t.gantt },
          { id: 'board', label: t.board, isDisabled: true },
          { id: 'list', label: t.list },
          { id: 'versions', label: t.versions },
        ]}
        defaultSelectedKey="gantt"
        keyboardActivation="manual"
      >
        <TabPanel id="gantt" className="gal__tab-body">
          {t.panelGantt}
        </TabPanel>
        <TabPanel id="list" className="gal__tab-body">
          {t.panelPlanningList}
        </TabPanel>
        <TabPanel id="versions" className="gal__tab-body">
          {t.panelVersions}
        </TabPanel>
      </Tabs>
      <Tabs label={t.relations} size="sm" items={relations} defaultSelectedKey="links">
        {relations.map(({ id }) => (
          <TabPanel key={id} id={id} className="gal__tab-body">
            {panels.find(([key]) => key === id)?.[1]}
          </TabPanel>
        ))}
      </Tabs>
    </div>
  );
}

export function Toggles({ m }: { m: Messages }) {
  const t = m.toggles;
  const [critical, setCritical] = useState(true);
  const [milestones, setMilestones] = useState(false);
  return (
    <div className="gal__stack">
      <div className="gal__row" role="group" aria-label={t.group}>
        <ToggleButton isSelected={critical} onChange={setCritical}>
          {t.criticalPath}
        </ToggleButton>
        <ToggleButton isSelected={milestones} onChange={setMilestones}>
          {t.milestones}
        </ToggleButton>
        <ToggleButton size="sm" defaultSelected>
          {t.small}
        </ToggleButton>
        <ToggleButton size="sm">{t.small}</ToggleButton>
        <ToggleButton isDisabled>{t.locked}</ToggleButton>
        <ToggleButton isDisabled defaultSelected>
          {t.locked}
        </ToggleButton>
      </div>
      <p className="gal__note" aria-live="polite">
        {t.state(t.criticalPath, critical ? t.on : t.off)}{' '}
        {t.state(t.milestones, milestones ? t.on : t.off)}
      </p>
    </div>
  );
}

export function SectionNavDemo({ m }: { m: Messages }) {
  const t = m.sectionNav;
  const groups: SectionNavGroup[] = [
    {
      id: 'general',
      label: t.general,
      items: [
        { id: 'summary', label: t.summary, href: '#gal-components-section-nav' },
        { id: 'members', label: t.members, href: '#gal-components-section-nav' },
        { id: 'access', label: t.access, href: '#gal-components-section-nav' },
      ],
    },
    {
      id: 'workflow',
      label: t.workflow,
      items: [
        { id: 'template', label: t.template, href: '#gal-components-section-nav' },
        {
          id: 'approvals',
          label: t.approvals,
          href: '#gal-components-section-nav',
          count: 3,
          countLabel: t.pending(3),
        },
        { id: 'automations', label: t.automations, href: '#gal-components-section-nav' },
      ],
    },
    {
      id: 'connections',
      label: t.connections,
      items: [
        { id: 'integrations', label: t.integrations, href: '#gal-components-section-nav' },
        { id: 'import', label: t.import, href: '#gal-components-section-nav' },
      ],
    },
  ];
  return (
    <div className="gal__sample gal__sample--nav">
      <SectionNav label={t.label} groups={groups} currentId="members" />
    </div>
  );
}
