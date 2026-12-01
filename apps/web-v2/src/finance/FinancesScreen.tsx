import { useLocation, useNavigate } from 'react-router-dom';
import { ForbiddenState, TabPanel, Tabs } from '@athena/ui-v2';
import { coreMessages } from '@athena/web-core';
import { useT } from '../i18n';
import { useShell } from '../shell/shell-context';
import { hasAny, type Role } from '../shell/roles';
import { FINANCE_DEFAULT_ONGLET, ongletOf, withParam } from './finance-model';
import { CategoriesView } from './CategoriesView';
import { TauxView } from './TauxView';
import { ProjetView } from './ProjetView';
import './finance.css';

/**
 * Les rôles des sections de l'écran Finances (`urls.md` : admin, pmo, finance — la route garde ses rôles,
 * admin, pm, pmo, director, finance ; les autres voient le panneau « réservé » sans aucun appel).
 */
export const FINANCE_ROLES: readonly Role[] = ['admin', 'pmo', 'finance'];

/**
 * L'écran Finances (`/finances`, lot L60, phase I, motif M-Temps et R9 ; garde de route existante : module
 * `ppm.finance`, rôles admin, pm, pmo, director, finance — `RouteGate`) : trois onglets dans l'adresse
 * (`?onglet=`) — « Catégories » (défaut : `GET /v1/finance/categories`, `PUT` pour créer/modifier),
 * « Taux » (`GET /v1/finance/rates`, `POST` pour définir un taux par personne ou par profil) et
 * « Projet » (`?projet=` : `GET /v1/finance/projects/:p` rendu comme le rapport Charge L52, courbe en S
 * SVG maison, `POST …/budget` et `POST …/commitments`). Réservé à admin, pmo et finance comme l'API :
 * sinon aucun appel et un panneau dit qui peut agir. `useSearchParams` n'est pas importé (CSP, check-dist) :
 * lecture par `useLocation` + `URLSearchParams`, comme `CapacityScreen` (L59).
 */
export function FinancesScreen() {
  const t = useT();
  const F = t.finances;
  const shell = useShell();
  const { search, pathname } = useLocation();
  const navigate = useNavigate();
  const onglet = ongletOf(search);
  const canAccess = hasAny(shell.roles, FINANCE_ROLES);

  // L'onglet par défaut (catégories) n'est pas écrit dans l'adresse : `ongletOf` y retombe.
  const onSelect = (id: string) =>
    navigate(
      `${pathname}${withParam(search, 'onglet', id === FINANCE_DEFAULT_ONGLET ? null : id)}`,
    );

  return (
    <div className="ath-page ath-finances">
      <h1 className="ath-page__title">{t.shell.screens.finances}</h1>
      <p className="ath-page__lead">{F.lead}</p>
      {!canAccess ? (
        <ForbiddenState
          title={F.reserved.title}
          message={F.reserved.body}
          whoLabel={t.shell.refused.who}
          whoCanAct={
            FINANCE_ROLES.map((role) => coreMessages().roleNames[`athena-${role}`] as string) as [
              string,
              ...string[],
            ]
          }
          headingLevel={2}
        />
      ) : (
        <Tabs
          label={F.tabs.label}
          items={[
            { id: 'categories', label: F.tabs.categories },
            { id: 'taux', label: F.tabs.taux },
            { id: 'projet', label: F.tabs.projet },
          ]}
          selectedKey={onglet}
          onSelectionChange={onSelect}
        >
          <TabPanel id="categories">{onglet === 'categories' ? <CategoriesView /> : null}</TabPanel>
          <TabPanel id="taux">{onglet === 'taux' ? <TauxView /> : null}</TabPanel>
          <TabPanel id="projet">{onglet === 'projet' ? <ProjetView /> : null}</TabPanel>
        </Tabs>
      )}
    </div>
  );
}
