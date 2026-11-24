import { useMemo, useState } from 'react';
import {
  Button,
  LinkGraph,
  MarkdownEditor,
  MarkdownView,
  type GraphLink,
  type StatusTone,
} from '@athena/ui-v2';
import type { GalleryMessages } from './messages';

/**
 * Éditeur Markdown et mini-graphe de liens de `@athena/ui-v2` (lot L15a). Aucune planche ne dessine l'éditeur ni le graphe : les
 * contenus reprennent la planche Ticket (la description, avec « doit » et « 2 s » en gras) et la planche Tracker (l'onglet Liens de
 * SAT1-REQ-0042 : « raffine » un ticket suspect, « vérifiée par » deux tests, « implémentée par » une tâche). Les textes sont ceux de
 * la galerie, jamais ceux de l'application.
 */
type Messages = GalleryMessages['components'];

const HERE = '#gal-components-graph';
const ticketHref = (key: string) => `#${key}`;

/** Teinte du statut de chaque lien de la démonstration (le tracker choisit la teinte d'un statut, pas le composant). */
const TONES: Record<string, StatusTone> = {
  sys: 'green',
  tc18: 'green',
  tc19: 'red',
  tsk: 'blue',
};
const CENTER_TONE: StatusTone = 'orange';
/** Côté du flux : une exigence parente en amont, un test ou une tâche en aval. */
const SIDES: Record<string, GraphLink['side']> = {
  sys: 'upstream',
  tc18: 'downstream',
  tc19: 'downstream',
  tsk: 'downstream',
};
const MAX_PER_SIDE = 3;
const FIRST_ADDED = 120;

export function EditorDemo({ m }: { m: Messages }) {
  const t = m.editor;
  const [value, setValue] = useState(t.initial);
  return (
    <div className="gal__stack gal__stack--fill">
      <div className="gal__row gal__row--top gal__editor-row">
        <div className="gal__editor">
          <MarkdownEditor
            label={t.label}
            hint={t.hint}
            placeholder={t.placeholder}
            value={value}
            onChange={setValue}
            mentionables={t.people}
            tickets={t.tickets}
            ticketHref={ticketHref}
            messages={t.messages}
          />
        </div>
        <div className="gal__editor">
          <h3 className="gal__subtitle">{t.rendered}</h3>
          <MarkdownView source={value} mentionables={t.people} ticketHref={ticketHref} />
        </div>
      </div>
      <p className="gal__note">
        {t.status} : {t.length(value.length)}
      </p>
    </div>
  );
}

export function GraphDemo({ m }: { m: Messages }) {
  const t = m.graph;
  const [added, setAdded] = useState(0);
  const links = useMemo<GraphLink[]>(() => {
    const base = t.links.map<GraphLink>((link) => ({
      id: link.id,
      key: link.key,
      title: link.title,
      href: ticketHref(link.key),
      side: SIDES[link.id] ?? 'downstream',
      relation: link.relation,
      status: { label: link.status, tone: TONES[link.id] ?? 'gray' },
      ...(link.id === 'sys' ? { suspect: true } : {}),
    }));
    const tests = t.links.find((link) => link.id === 'tc18');
    const extra = Array.from({ length: added }, (_, index): GraphLink => {
      const key = `SAT1-TC-0${FIRST_ADDED + index}`;
      return {
        id: `added-${index}`,
        key,
        title: t.added(key),
        href: ticketHref(key),
        side: 'downstream',
        relation: tests?.relation ?? '',
      };
    });
    return [...base, ...extra];
  }, [t, added]);
  return (
    <div className="gal__stack gal__stack--fill">
      <LinkGraph
        center={{
          key: t.center.key,
          title: t.center.title,
          status: { label: t.center.status, tone: CENTER_TONE },
        }}
        links={links}
        messages={t.messages}
        maxPerSide={MAX_PER_SIDE}
        moreHref={HERE}
      />
      <div className="gal__row">
        <Button size="sm" onPress={() => setAdded((count) => count + 1)}>
          {t.add}
        </Button>
      </div>
    </div>
  );
}
