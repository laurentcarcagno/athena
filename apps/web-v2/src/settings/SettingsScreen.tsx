import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { ForbiddenState, SectionNav, type SectionNavGroup } from '@athena/ui-v2';
import { coreMessages } from '@athena/web-core';
import { useT } from '../i18n';
import { useShell } from '../shell/shell-context';
import { hasAny, type Role } from '../shell/roles';
import { NotFound } from '../shell/ScreenSkeleton';
import { SETTINGS_SECTIONS, sectionOf, type SettingsGroupId } from './settings-model';
import { MembresView } from './MembresView';
import { AccesView } from './AccesView';
import { ChampsPartagesView } from './ChampsPartagesView';
import { TrackersSectionView } from './TrackersSectionView';
import { ProjectGeneralView } from './ProjectGeneralView';
import { ProjectGabaritView } from './ProjectGabaritView';
import { LinkTypesSectionView } from './LinkTypesSectionView';
import { CoverageRulesSectionView } from './CoverageRulesSectionView';
import { BoardsView } from './BoardsView';
import { AutomatisationsView } from './AutomatisationsView';
import { BaselinesView } from './BaselinesView';
import { ApprobationsView } from './ApprobationsView';
import { IntegrationsView } from './IntegrationsView';
import { ImportView } from './ImportView';
import './settings.css';

const enc = encodeURIComponent;

/** Le nom d'un rôle dans la langue de l'interface (« Chef de projet »). */
const roleName = (role: Role): string => coreMessages().roleNames[`athena-${role}` as const];

/**
 * L'écran Paramètres du projet (`/p/:p/parametres/:s`, phase J, premier lot) : la navigation de section verticale
 * (les 15 sections du contrat `urls.md`, celles que le rôle de la personne ouvre) et le corps de la section
 * courante. Livré en L62 avec les sections Membres et Accès (listes d'ayants droit, contrôle export ; le marquage
 * d'un ticket est dans l'en-tête de la fiche), en L63 avec Trackers (liste et lien « Configurer ») et Champs
 * partagés du projet, en L65 avec Boards, Automatisations, Baselines et Approbations, en L66 avec Intégrations
 * (GitLab, dépôts, source d'historique, reconstruction depuis Git, migration des clés ; la source entrante est
 * ajoutée en L69) et en L69 avec Import (Jira/Tuleap avec rapport) ; les autres sections
 * montrent la note de non-livraison, comme les sections de l'Administration.
 *
 * Règle de la phase J : toute modification de configuration (membres, listes d'ayants droit, ayants droit du
 * contrôle export, marquage) affiche l'aperçu d'impact avant validation — calculé depuis les lectures de l'API,
 * celle-ci n'ayant pas d'opération d'aperçu pour ces ressources (B-19, D-57).
 */
export function ProjectSettingsScreen() {
  const t = useT();
  const { p = '', s = '' } = useParams();
  const shell = useShell();
  const section = sectionOf(s);
  const base = `/p/${enc(p)}/parametres`;

  const groups = useMemo<SectionNavGroup[]>(
    () =>
      (['projet', 'trackers', 'integrations'] as const).map((group: SettingsGroupId) => ({
        id: group,
        label: t.settings.groups[group],
        items: SETTINGS_SECTIONS.filter(
          (x) => x.group === group && hasAny(shell.roles, x.readRoles),
        ).map((x) => ({
          id: x.segment,
          label: t.settings.sections[x.segment] ?? x.segment,
          href: `${base}/${x.segment}`,
        })),
      })),
    [t.settings.groups, t.settings.sections, shell.roles, base],
  );

  if (section === null) return <NotFound />;
  const canRead = hasAny(shell.roles, section.readRoles);
  const canWrite = hasAny(shell.roles, section.writeRoles);

  return (
    <div className="ath-page ath-settings">
      <h1 className="ath-page__title">{t.shell.screens.projectSettings}</h1>
      <p className="ath-page__lead">{t.settings.lead}</p>
      <div className="ath-settings__layout">
        <SectionNav label={t.settings.navLabel} groups={groups} currentId={section.segment} />
        <div className="ath-settings__body">
          {!canRead ? (
            <ForbiddenState
              title={t.settings.reserved.title}
              message={t.settings.reserved.body(
                t.settings.sections[section.segment] ?? section.segment,
              )}
              whoLabel={t.shell.refused.who}
              whoCanAct={[roleName('admin'), roleName('pm')]}
              headingLevel={2}
            />
          ) : section.delivered ? (
            section.segment === 'general' ? (
              <ProjectGeneralView project={p} canWrite={canWrite} />
            ) : section.segment === 'gabarit' ? (
              <ProjectGabaritView project={p} canWrite={canWrite} />
            ) : section.segment === 'types-de-lien' ? (
              <LinkTypesSectionView project={p} canWrite={canWrite} />
            ) : section.segment === 'regles-de-couverture' ? (
              <CoverageRulesSectionView project={p} canWrite={canWrite} />
            ) : section.segment === 'membres' ? (
              <MembresView project={p} canWrite={canWrite} />
            ) : section.segment === 'acces' ? (
              <AccesView project={p} canWrite={canWrite} />
            ) : section.segment === 'champs-partages' ? (
              <ChampsPartagesView project={p} canWrite={canWrite} />
            ) : section.segment === 'boards' ? (
              <BoardsView project={p} canWrite={canWrite} />
            ) : section.segment === 'automatisations' ? (
              <AutomatisationsView project={p} canWrite={canWrite} />
            ) : section.segment === 'baselines' ? (
              <BaselinesView project={p} canWrite={canWrite} />
            ) : section.segment === 'approbations' ? (
              <ApprobationsView
                project={p}
                canWrite={canWrite}
                canDecide={hasAny(shell.roles, ['qa'])}
              />
            ) : section.segment === 'integrations' ? (
              <IntegrationsView project={p} canWrite={canWrite} />
            ) : section.segment === 'import' ? (
              <ImportView project={p} canWrite={canWrite} />
            ) : (
              <TrackersSectionView project={p} canWrite={canWrite} />
            )
          ) : (
            <NotDelivered project={p} segment={section.segment} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Une section du contrat pas encore livrée : la note de squelette. */
function NotDelivered({ project, segment }: { project: string; segment: string }) {
  const t = useT();
  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-section-title">
      <h2 className="ath-settings__section-title" id="ath-settings-section-title">
        {t.settings.sections[segment] ?? segment}
      </h2>
      <p className="ath-page__lead">{t.settings.notDelivered}</p>
    </section>
  );
}
