import { useMemo, useState } from 'react';
import {
  Button,
  CommandPalette,
  CommandPanel,
  type CommandGroup,
  type CommandOpenHow,
  type CommandPaletteMessages,
} from '@athena/ui-v2';
import type { GalleryMessages } from './messages';

/**
 * Palette de commandes de `@athena/ui-v2` (lot L14a). Les lignes reprennent la planche Palette (recherche « watchdog » dans SAT1) ;
 * les textes sont ceux de la galerie, jamais ceux de l'application. Le cadre en ligne montre la palette telle qu'elle s'ouvre, le
 * bouton l'ouvre dans sa modale.
 */
type Messages = GalleryMessages['components'];

function useGroups(m: Messages['command']): CommandGroup[] {
  return useMemo(
    () => [
      {
        id: 'tickets',
        heading: m.groups.tickets,
        items: [
          {
            id: 'SAT1-REQ-0042',
            label: m.items.requirement,
            ticketKey: 'SAT1-REQ-0042',
            type: { letter: 'R', label: m.types.requirement },
          },
          {
            id: 'SAT1-TC-0119',
            label: m.items.test,
            ticketKey: 'SAT1-TC-0119',
            type: { letter: 'T', label: m.types.test, tone: 'blue' as const },
            meta: m.items.failed,
            metaState: 'blocking' as const,
          },
          {
            id: 'SAT1-SPR-0049',
            label: m.items.anomaly,
            ticketKey: 'SAT1-SPR-0049',
            type: { letter: 'A', label: m.types.anomaly, tone: 'red' as const },
          },
        ],
      },
      {
        id: 'actions',
        heading: m.groups.actions,
        items: [
          {
            id: 'create-anomaly',
            label: m.items.createAnomaly,
            kind: 'run' as const,
            icon: 'plus' as const,
            chord: ['C', 'A'],
          },
          {
            id: 'transition',
            label: m.items.transition,
            kind: 'run' as const,
            icon: 'arrow-right' as const,
            chord: ['T'],
            alwaysShown: true,
          },
          {
            id: 'impact',
            label: m.items.impact,
            kind: 'run' as const,
            icon: 'link' as const,
            alwaysShown: true,
          },
        ],
      },
      {
        id: 'views',
        heading: m.groups.views,
        items: [
          {
            id: 'matrix',
            label: m.items.matrix,
            icon: 'layout-grid' as const,
            meta: m.items.matrixMeta,
            keywords: [m.keyword],
          },
          {
            id: 'document',
            label: m.items.document,
            icon: 'file' as const,
            meta: m.items.documentMeta,
            keywords: [m.keyword],
          },
        ],
      },
    ],
    [m],
  );
}

export function CommandDemo({ m }: { m: Messages }) {
  const t = m.command;
  const groups = useGroups(t);
  // Les touches d'un accord se lisent « C puis A » : le mot de liaison est un texte de la galerie, la palette reçoit une phrase.
  const messages: CommandPaletteMessages = {
    ...t.palette,
    shortcut: (keys) => t.palette.shortcut(keys.join(` ${t.chordThen} `)),
  };
  const [open, setOpen] = useState(false);
  const [modalQuery, setModalQuery] = useState('');
  const [frameQuery, setFrameQuery] = useState(t.keyword);
  const [last, setLast] = useState<string | null>(null);

  const labelOf = (id: string) => groups.flatMap((g) => g.items).find((i) => i.id === id)?.label;
  const choose = (id: string, how: CommandOpenHow) => {
    const label = labelOf(id) ?? id;
    setLast(how === 'drawer' ? t.pickedDrawer(label) : t.picked(label));
  };

  return (
    <div className="gal__stack gal__stack--fill">
      <div className="gal__row">
        <Button variant="primary" onPress={() => setOpen(true)} keyShortcuts="Control+K">
          {t.open}
        </Button>
      </div>
      <p className="gal__note" aria-live="polite">
        {t.status} : {last ?? t.none}
      </p>
      <div className="gal__command-frame">
        <CommandPanel
          query={frameQuery}
          onQueryChange={setFrameQuery}
          groups={groups}
          scope={t.scope}
          messages={messages}
          autoFocus={false}
          onSelect={(item, how) => choose(item.id, how)}
        />
      </div>
      <CommandPalette
        isOpen={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setModalQuery('');
        }}
        query={modalQuery}
        onQueryChange={setModalQuery}
        groups={groups}
        scope={t.scope}
        messages={messages}
        onSelect={(item, how) => choose(item.id, how)}
      />
    </div>
  );
}
