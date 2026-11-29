import { useCallback, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { TabPanel, ViewBar } from '@athena/ui-v2';
import { useT } from '../i18n';
import { searchWithParam } from '../tracker/tracker-model';
import { CardShell } from './DashboardBoard';
import { WidgetBody } from './WidgetContent';
import {
  flowOrder,
  withBoxes,
  widgetTitleOf,
  type DashboardScope,
  type Placed,
  type Widget,
} from './dashboard-model';
import './dashboard.css';

/**
 * L'aperçu en lecture seule d'un gabarit résolu (administration L40, motif M-Bento) : les onglets résolus du gabarit
 * en barre de vues, et sur la grille de 12 colonnes les cartes telles que l'aperçu les a posées, avec leur contenu
 * réel (`WidgetBody`, droits de l'administrateur) et leur lien source. Aucune édition, aucun enregistrement : rien
 * n'est écrit. La portée (`scope`) et l'onglet courant viennent de l'appelant.
 */
export function PreviewBoard({
  tabs,
  scope,
  selectedTab,
  onSelectTab,
}: {
  /** Les onglets résolus (`POST /v1/dashboard-templates/:key/preview`). */
  tabs: ReadonlyArray<{ name: string; widgets: Widget[] }>;
  /** La portée résolue : Mon travail, un projet, l'avancement d'un projet, un portefeuille. */
  scope: DashboardScope;
  /** Nom de l'onglet affiché ; le premier sans lui. */
  selectedTab: string | null;
  onSelectTab: (name: string) => void;
}) {
  const t = useT();
  const D = t.dashboard;
  const { pathname, search } = useLocation();
  const labels = useMemo(() => ({ kinds: D.kinds, defaults: D.defaults }), [D.kinds, D.defaults]);

  const current = tabs.find((tab) => tab.name === selectedTab) ?? tabs[0];
  const shown = useMemo<Placed[]>(
    () => (current ? (withBoxes(current.widgets) as Placed[]) : []),
    [current],
  );

  // Le total d'une carte remonte dans son en-tête (« Mes tickets 9 »), comme dans le moteur.
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const countOf = useCallback(
    (id: string) => (n: number | null) => setCounts((c) => (c[id] === n ? c : { ...c, [id]: n })),
    [],
  );
  const linkFor = useCallback(
    (key: string) => `${pathname}${searchWithParam(search, 'ticket', key)}`,
    [pathname, search],
  );

  const views = useMemo(
    () => tabs.map((tab) => ({ id: tab.name, label: tab.name, href: '' })),
    [tabs],
  );

  return (
    <ViewBar
      label={D.tabs.label}
      views={views}
      selectedKey={current?.name ?? ''}
      onSelectionChange={(id) => onSelectTab(String(id))}
    >
      {views.map((view) => (
        <TabPanel key={view.id} id={view.id}>
          {view.id !== current?.name ? null : (
            <div className="ath-dashboard__grid">
              {flowOrder(shown).map((w) => (
                <CardShell
                  key={w.id}
                  widget={w}
                  labels={labels}
                  scope={scope}
                  body={
                    <WidgetBody
                      widget={w}
                      scope={scope}
                      linkFor={linkFor}
                      onCount={countOf(w.id)}
                    />
                  }
                  count={counts[w.id] ?? null}
                />
              ))}
            </div>
          )}
        </TabPanel>
      ))}
    </ViewBar>
  );
}
