import { useMemo } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import {
  ButtonLink,
  ErrorState,
  KeyChip,
  SectionNav,
  Skeleton,
  type SectionNavGroup,
} from '@athena/ui-v2';
import { useProjectManager } from '@athena/web-core';
import { useT } from '../i18n';
import { BASENAME } from '../router';
import { useSession } from '../session/session';
import { useShell } from '../shell/shell-context';
import { NotFound } from '../shell/ScreenSkeleton';
import { ChampsView } from './ChampsView';
import {
  TRACKER_SECTIONS,
  canWriteTrackerOf,
  trackerSectionOf,
  type TrackerSectionId,
} from './tracker-fields-model';
import { useTrackerAdmins, useTrackerDef } from './use-tracker-settings';
import './settings.css';

const enc = encodeURIComponent;

/**
 * L'écran Paramètres du tracker (`/p/:p/parametres/trackers/:tracker`, lot L63, phase J) : la navigation de
 * section verticale (les 7 sections du contrat `urls.md`, l'onglet lu dans `?onglet=`) et le corps de la section
 * courante. Livré en L63 avec la section Champs (aperçu d'impact avant validation de toute modification) ; les
 * autres sections montrent la note de non-livraison avec le lien vers l'interface actuelle.
 *
 * L'écriture est réservée à l'administrateur du tracker (`urls.md`) : administrateur, responsable du projet ou
 * administrateur délégué — ce que le serveur vérifie (`requireTrackerAdmin`).
 *
 * Règle de la phase J : toute modification de champ affiche l'aperçu d'impact dans la fenêtre **avant** le bouton
 * « Valider » — celui de l'API (`Core_fieldImpact`) quand l'acteur est administrateur, calculé côté client depuis
 * les lectures sinon (B-19, D-58).
 */
export function TrackerSettingsScreen() {
  const t = useT();
  const { p = '', s = '', tracker = '' } = useParams();
  const { search } = useLocation();
  const shell = useShell();
  const session = useSession();
  const sess = session.state.status === 'ready' ? session.state.session : undefined;
  const mine = s === 'trackers';
  const sectionId = trackerSectionOf(search);
  const base = `/p/${enc(p)}/parametres/trackers/${enc(tracker)}`;

  const projectManager = useProjectManager(p, sess);
  const admins = useTrackerAdmins(p, tracker, mine);
  const def = useTrackerDef(p, tracker, mine);

  const groups = useMemo<SectionNavGroup[]>(
    () => [
      {
        id: 'sections',
        label: t.settings.tracker.navLabel,
        items: TRACKER_SECTIONS.map((section) => ({
          id: section.id,
          label: t.settings.tracker.sections[section.id] ?? section.id,
          href: `${base}?onglet=${section.id}`,
        })),
      },
    ],
    [t.settings.tracker.navLabel, t.settings.tracker.sections, base],
  );

  if (!mine) return <NotFound />;

  const canWrite = canWriteTrackerOf(
    projectManager,
    admins.state.status === 'ready' ? admins.state.value : [],
    sess?.user?.id ?? '',
  );
  const section = TRACKER_SECTIONS.find((x) => x.id === sectionId) ?? TRACKER_SECTIONS[1]!;

  return (
    <div className="ath-page ath-settings">
      <div className="ath-settings__head">
        <h1 className="ath-page__title">{t.shell.screens.trackerSettings}</h1>
        <KeyChip variant="boxed">{`${p}-${tracker}`}</KeyChip>
      </div>
      <p className="ath-page__lead">{t.settings.tracker.lead(tracker)}</p>
      <div className="ath-settings__layout">
        <SectionNav
          label={t.settings.tracker.navLabel}
          groups={groups}
          currentId={section.id as TrackerSectionId}
        />
        <div className="ath-settings__body">
          {def.state.status === 'loading' ? (
            <Skeleton label={t.settings.tracker.champs.loading} lines={4} />
          ) : def.state.status === 'error' ? (
            <ErrorState
              title={t.settings.tracker.loadError.title}
              retry={{ label: t.settings.tracker.loadError.retry, onPress: def.reload }}
              headingLevel={2}
            />
          ) : section.delivered ? (
            <ChampsView
              project={p}
              tracker={tracker}
              fields={def.state.value.fields}
              reload={def.reload}
              isAdmin={shell.roles.has('admin')}
              canWrite={canWrite}
            />
          ) : (
            <NotDelivered project={p} tracker={tracker} segment={section.id} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Une section du contrat pas encore livrée : la note de squelette, et la même section dans l'interface actuelle. */
function NotDelivered({
  project,
  tracker,
  segment,
}: {
  project: string;
  tracker: string;
  segment: string;
}) {
  const t = useT();
  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-section-title">
      <h2 className="ath-settings__section-title" id="ath-settings-section-title">
        {t.settings.tracker.sections[segment] ?? segment}
      </h2>
      <p className="ath-page__lead">{t.settings.tracker.notDelivered}</p>
      {BASENAME !== '/' ? (
        <div className="ath-page__actions">
          <ButtonLink
            href={
              new URL(`/p/${enc(project)}/trackers/${enc(tracker)}/config`, window.location.origin)
                .href
            }
            target="_top"
            variant="secondary"
          >
            {t.shell.skeleton.openCurrent}
          </ButtonLink>
        </div>
      ) : null}
    </section>
  );
}
