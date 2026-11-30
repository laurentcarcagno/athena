import { useLocation, useNavigate } from 'react-router-dom';
import { TabPanel, Tabs } from '@athena/ui-v2';
import { useT } from '../i18n';
import { ongletOf, withParam } from './capacity-model';
import { CapacityHomeView } from './CapacityHomeView';
import { EquipesView } from './EquipesView';
import './capacity.css';

/**
 * L'écran Capacité (`/capacite`, lot L59, phase I, motif M-Temps ; garde de route existante : tous comptes
 * connectés, aucun module — `ppm.capacity` est toujours actif, D-07) : deux onglets dans l'adresse
 * (`?onglet=`) — « Capacité » (défaut : la vue de capacité `GET /v1/capacity`, disponibilités, absences et
 * allocations en ETP) et « Équipes » (`?onglet=equipes` : liste, fiche et membres des équipes, réservé au
 * pilotage quand le module `ppm.portfolios` est actif, écritures admin et pmo comme l'API).
 * `useSearchParams` n'est pas importé (chunk react-router à commentaire externe, check-dist) : lecture par
 * `useLocation` + `URLSearchParams`, comme `PortfoliosScreen` (L58).
 */
export function CapacityScreen() {
  const t = useT();
  const K = t.capacity;
  const { search, pathname } = useLocation();
  const navigate = useNavigate();
  const onglet = ongletOf(search);

  return (
    <div className="ath-page ath-capacity">
      <h1 className="ath-page__title">{t.shell.screens.capacity}</h1>
      <p className="ath-page__lead">{K.lead}</p>
      <Tabs
        label={K.tabs.label}
        items={[
          { id: 'capacite', label: K.tabs.capacite },
          { id: 'equipes', label: K.tabs.equipes },
        ]}
        selectedKey={onglet}
        onSelectionChange={(id) =>
          navigate(`${pathname}${withParam(search, 'onglet', id === 'equipes' ? 'equipes' : null)}`)
        }
      >
        <TabPanel id="capacite">{onglet === 'capacite' ? <CapacityHomeView /> : null}</TabPanel>
        <TabPanel id="equipes">{onglet === 'equipes' ? <EquipesView /> : null}</TabPanel>
      </Tabs>
    </div>
  );
}
