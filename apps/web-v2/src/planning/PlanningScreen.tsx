import { useLocation, useParams } from 'react-router-dom';
import { TabPanel, Tabs } from '@athena/ui-v2';
import { useT } from '../i18n';
import { PLANNING_VIEWS, vueOf, withVue } from './planning-model';
import { VersionsView } from './VersionsView';
import './planning.css';

const enc = encodeURIComponent;

/**
 * Écran Planning (`/p/:p/planning`, lot L43 pour la vue Versions, motif M-Temps) : le titre, la rangée des quatre
 * vues du contrat (`?vue=gantt|board|liste|versions`, liens dans l'adresse) et le panneau de la vue. La vue Versions
 * est livrée (L43) : frise des versions et contenu d'une version ; les trois autres vues affichent leur
 * emplacement jusqu'à leurs lots (L44 à L46). Tant que le Gantt n'est pas livré, la vue par défaut est `versions`.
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
              <p className="ath-planning__not-yet">{P.view.notYet(P.tabs[id])}</p>
            )}
          </TabPanel>
        ))}
      </Tabs>
    </div>
  );
}
