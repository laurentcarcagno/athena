import { useLocation, useParams } from 'react-router-dom';
import { TabPanel, Tabs } from '@athena/ui-v2';
import { useT } from '../i18n';
import { PLANNING_VIEWS, vueOf, withVue } from './planning-model';
import { GanttView } from './GanttView';
import { PlanningBoardView } from './BoardView';
import { PlanningListeView } from './ListeView';
import { VersionsView } from './VersionsView';
import { PlanningFilters } from './PlanningFilters';
import './planning.css';

const enc = encodeURIComponent;

/**
 * Écran Planning (`/p/:p/planning`, motif M-Temps) : le titre, la rangée des quatre vues du contrat
 * (`?vue=gantt|board|liste|versions`, liens dans l'adresse) et le panneau de la vue. Les quatre vues sont livrées :
 * Gantt (L44-L45), Board, Liste (L46) et Versions (L43) — les trois premières partagent le même périmètre (les tâches
 * de `GET …/schedule`) et la même barre de filtres dans l'adresse (`?q=`, `?filtre=`, `?moi=1`), gardée en passant d'un
 * onglet à l'autre ; la vue Versions porte les livraisons du projet.
 */
export function PlanningScreen() {
  const { p = '' } = useParams();
  const t = useT();
  const P = t.planning;
  const { search } = useLocation();
  const vue = vueOf(search);
  const items = PLANNING_VIEWS.map((id) => ({
    id,
    label: P.tabs[id],
    href: `/p/${enc(p)}/planning${withVue(search, id)}`,
  }));
  return (
    <div className="ath-page ath-planning">
      <h1 className="ath-page__title">{t.shell.screens.planning}</h1>
      <Tabs label={P.tabs.label} items={items} selectedKey={vue}>
        {PLANNING_VIEWS.map((id) => (
          <TabPanel key={id} id={id}>
            {id === 'versions' ? (
              <VersionsView project={p} />
            ) : (
              <>
                <PlanningFilters project={p} />
                {id === 'gantt' ? (
                  <GanttView project={p} />
                ) : id === 'board' ? (
                  <PlanningBoardView project={p} />
                ) : (
                  <PlanningListeView project={p} />
                )}
              </>
            )}
          </TabPanel>
        ))}
      </Tabs>
    </div>
  );
}
