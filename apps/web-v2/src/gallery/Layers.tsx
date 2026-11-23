import { useState } from 'react';
import {
  Breadcrumbs,
  Button,
  Drawer,
  IconButton,
  Modal,
  Select,
  StatusPill,
  TabPanel,
  TextField,
  ViewBar,
  type BreadcrumbItem,
  type ViewItem,
} from '@athena/ui-v2';
import type { GalleryMessages } from './messages';

/**
 * Fil d'Ariane, barre de vues, modale et tiroir de `@athena/ui-v2` (lot L12b). Les exemples reprennent les planches Tracker, Ticket
 * et Palette ; les textes sont ceux de la galerie, jamais ceux de l'application.
 */
type Messages = GalleryMessages['components'];

const HERE = '#gal-components-breadcrumbs';

export function BreadcrumbsDemo({ m }: { m: Messages }) {
  const t = m.breadcrumbs;
  const trackers = [
    { id: 'req', label: t.tracker, href: HERE },
    { id: 'risk', label: t.trackerRisk, href: HERE },
    { id: 'test', label: t.trackerTest, href: HERE },
  ];
  const listItems: BreadcrumbItem[] = [
    { id: 'portfolio', label: t.portfolio, href: HERE },
    { id: 'project', label: t.project, href: HERE },
    {
      id: 'req',
      label: t.tracker,
      href: HERE,
      siblings: trackers,
      siblingsLabel: t.trackersLabel,
    },
    {
      id: 'mine',
      label: t.view,
      siblings: [
        { id: 'mine', label: t.view, href: HERE },
        { id: 'all', label: t.viewAll, href: HERE },
        { id: 'tree', label: t.viewTree, href: HERE },
      ],
      siblingsLabel: t.viewsLabel,
    },
  ];
  const ticketItems: BreadcrumbItem[] = [
    { id: 'portfolio', label: t.portfolio, href: HERE },
    { id: 'project', label: t.project, href: HERE },
    { id: 'req', label: t.tracker, href: HERE },
    { id: 'ticket', label: t.ticket, mono: true },
  ];
  return (
    <div className="gal__stack">
      <Breadcrumbs label={t.label} items={listItems} />
      <Breadcrumbs label={t.ticketLabel} items={ticketItems} />
    </div>
  );
}

export function ViewBarDemo({ m }: { m: Messages }) {
  const t = m.viewBar;
  const v = m.tabs;
  const [added, setAdded] = useState(false);
  const views: readonly [string, string, string][] = [
    ['list', v.list, v.panelList],
    ['tree', v.tree, v.panelTree],
    ['document', v.document, v.panelDocument],
    ['matrix', v.matrix, v.panelMatrix],
    ['graph', v.graph, v.panelGraph],
  ];
  const items: ViewItem[] = views.map(([id, label]) =>
    id === 'matrix' ? { id, label, href: '#gal-components-view-bar' } : { id, label },
  );
  const withPlugin: ViewItem[] = [...items, { id: 'board', label: t.board, plugin: t.plugin }];
  return (
    <div className="gal__stack gal__stack--fill">
      <ViewBar
        label={t.label}
        views={items}
        defaultSelectedKey="list"
        addLabel={t.add}
        addName={t.addName}
        onAdd={() => setAdded(true)}
      >
        {views.map(([id, , text]) => (
          <TabPanel key={id} id={id} className="gal__tab-body">
            {text}
          </TabPanel>
        ))}
      </ViewBar>
      <ViewBar label={t.pluginLabel} views={withPlugin} defaultSelectedKey="tree">
        {[...views, ['board', t.board, v.panelEquipment] as const].map(([id, , text]) => (
          <TabPanel key={id} id={id} className="gal__tab-body">
            {text}
          </TabPanel>
        ))}
      </ViewBar>
      <p className="gal__note" aria-live="polite">
        {added ? t.added : ''}
      </p>
    </div>
  );
}

type Which = 'create' | 'delete' | 'bare' | null;

export function ModalDemo({ m }: { m: Messages }) {
  const t = m.modals;
  const [open, setOpen] = useState<Which>(null);
  const [last, setLast] = useState<string | null>(null);
  const trackers = [
    { id: 'req', label: m.breadcrumbs.tracker },
    { id: 'risk', label: m.breadcrumbs.trackerRisk },
    { id: 'test', label: m.breadcrumbs.trackerTest },
  ];
  const done = (message: string, close: () => void) => () => {
    setLast(message);
    close();
  };
  return (
    <div className="gal__stack">
      <div className="gal__row">
        <Button variant="primary" onPress={() => setOpen('create')}>
          {t.openCreate}
        </Button>
        <Button variant="danger" onPress={() => setOpen('delete')}>
          {t.openDelete}
        </Button>
        <Button onPress={() => setOpen('bare')}>{t.openBare}</Button>
      </div>
      <p className="gal__note" aria-live="polite">
        {t.status} : {last ?? t.none}
      </p>
      <Modal
        title={t.createTitle}
        description={t.createHelp}
        closeLabel={t.close}
        isOpen={open === 'create'}
        onOpenChange={(next) => setOpen(next ? 'create' : null)}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={done(t.cancelled, close)}>
              {t.cancel}
            </Button>
            <Button variant="primary" onPress={done(t.created, close)}>
              {t.create}
            </Button>
          </>
        )}
      >
        <div className="gal__stack">
          <TextField label={t.titleField} />
          <Select label={t.trackerField} options={trackers} defaultValue="req" />
        </div>
      </Modal>
      <Modal
        role="alertdialog"
        size="sm"
        title={t.deleteTitle}
        closeLabel={t.close}
        isOpen={open === 'delete'}
        onOpenChange={(next) => setOpen(next ? 'delete' : null)}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={done(t.kept, close)}>
              {t.keep}
            </Button>
            <Button variant="danger" onPress={done(t.deleted, close)}>
              {t.delete}
            </Button>
          </>
        )}
      >
        <p>{t.deleteText}</p>
      </Modal>
      <Modal
        label={t.bareLabel}
        placement="top"
        isOpen={open === 'bare'}
        onOpenChange={(next) => setOpen(next ? 'bare' : null)}
      >
        <div className="gal__bare">
          <TextField label={t.bareField} hideLabel placeholder={t.bareField} />
          <p className="gal__note">{t.bareHint}</p>
        </div>
      </Modal>
    </div>
  );
}

export function DrawerDemo({ m }: { m: Messages }) {
  const t = m.drawerDemo;
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState<number | undefined>(undefined);
  return (
    <div className="gal__stack">
      <div className="gal__row">
        <Button onPress={() => setOpen(true)}>{t.open}</Button>
      </div>
      <p className="gal__note" aria-live="polite">
        {width === undefined ? t.widthNone : t.width(Math.round(width))}
      </p>
      <Drawer
        isOpen={open}
        onOpenChange={setOpen}
        label={t.label}
        closeLabel={t.close}
        resizeLabel={t.resize}
        {...(width !== undefined ? { width } : {})}
        onWidthChange={setWidth}
        header={
          <>
            <span className="gal__key">{t.key}</span>
            <span className="gal__muted">{t.version}</span>
          </>
        }
        actions={
          <>
            <IconButton icon="arrow-up" label={t.previous} />
            <IconButton icon="arrow-down" label={t.next} />
            <IconButton icon="maximize" label={t.full} />
          </>
        }
      >
        <div className="gal__stack">
          <h3 className="gal__drawer-title">{t.title}</h3>
          <StatusPill tone="orange" label={m.pills.review} />
          <p>{t.text}</p>
          <p className="gal__muted">
            {t.owner} : {m.sample.person}
          </p>
        </div>
      </Drawer>
    </div>
  );
}
