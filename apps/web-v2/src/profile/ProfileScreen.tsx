import { useLocation, useNavigate } from 'react-router-dom';
import { TabPanel, Tabs } from '@athena/ui-v2';
import { useT } from '../i18n';
import { useShell } from '../shell/shell-context';
import { PROJECT_ROLES, hasAny } from '../shell/roles';
import { ongletOf, withOnglet, type ProfileOnglet } from './profile-model';
import { PreferencesView } from './PreferencesView';
import { NotificationsView } from './NotificationsView';
import { TokensView } from './TokensView';
import { DataView } from './DataView';
import './profile.css';

/**
 * L'écran Profil (`/profil`, lot L70, phase K) : quatre onglets dans l'adresse (`?onglet=`) — « Préférences »
 * (thème, mode, densité, accueil, langue, et l'ordre des favoris), « Notifications » (par événement, résumé
 * par courriel), « Jetons d’accès » (créer, révoquer) et « Mes données » (export). La route accepte tous les
 * rôles (`urls.md`) ; les deux premières sections sont réservées aux rôles de membre d'équipe (un compte
 * « finance » seul se les voit refuser, B-04) : pour lui, la section dit que le serveur la refuse, sans aucun
 * appel. Le directeur consulte en lecture seule (B-05) : les commandes d'enregistrement sont absentes.
 */
export function ProfileScreen() {
  const t = useT();
  const shell = useShell();
  const { search, pathname } = useLocation();
  const navigate = useNavigate();
  const onglet = ongletOf(search);
  const personal = hasAny(shell.roles, PROJECT_ROLES);

  const onSelect = (id: string) =>
    navigate(`${pathname}${withOnglet(search, id as ProfileOnglet)}`);

  return (
    <div className="ath-page ath-profile">
      <h1 className="ath-page__title">{t.shell.screens.profile}</h1>
      <p className="ath-page__lead">{t.profile.lead}</p>
      <Tabs
        label={t.profile.tabs.label}
        items={[
          { id: 'preferences', label: t.profile.tabs.preferences },
          { id: 'notifications', label: t.profile.tabs.notifications },
          { id: 'jetons', label: t.profile.tabs.jetons },
          { id: 'donnees', label: t.profile.tabs.donnees },
        ]}
        selectedKey={onglet}
        onSelectionChange={onSelect}
      >
        <TabPanel id="preferences">
          {onglet === 'preferences' ? <PreferencesView enabled={personal} /> : null}
        </TabPanel>
        <TabPanel id="notifications">
          {onglet === 'notifications' ? <NotificationsView enabled={personal} /> : null}
        </TabPanel>
        <TabPanel id="jetons">{onglet === 'jetons' ? <TokensView /> : null}</TabPanel>
        <TabPanel id="donnees">{onglet === 'donnees' ? <DataView /> : null}</TabPanel>
      </Tabs>
    </div>
  );
}
