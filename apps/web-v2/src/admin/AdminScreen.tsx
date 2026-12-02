import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { ButtonLink, SectionNav, type SectionNavGroup } from '@athena/ui-v2';
import { useT } from '../i18n';
import { BASENAME } from '../router';
import { ADMIN_SECTIONS, sectionOf, type AdminGroupId } from './admin-model';
import { TemplatesSection } from './TemplatesSection';
import {
  ChampsPartagesOrgView,
  ReglesDeCouvertureView,
  TypesDeLienView,
  TypesDeTrackerView,
} from './L67ConfigSections';
import { GabaritsDeProjetView, GabaritsDeTrackerView } from './L67TemplateSections';
import {
  ApparenceView,
  CalendrierView,
  CycleDeVieView,
  ModulesView,
  ReglagesPpmView,
} from './L68Sections';
import { EtatView, PluginsView, RgpdView, WebhooksView } from './L69Sections';
import './admin.css';

/**
 * L'écran Administration (`/admin` et `/admin/:s`, réservé à `athena-admin`) : la navigation de section verticale
 * groupée (les 16 sections du contrat `urls.md`) et le corps de la section courante. Livrée en L40 avec sa première
 * section, Gabarits de tableau de bord, puis en L67 avec les six sections d'organisation (types et gabarits de
 * tracker, gabarits de projet versionnés, types de lien, règles de couverture, champs partagés), et en L68
 * avec modules, calendrier, apparence (thèmes et icône de marque), cycle de vie et réglages PPM, et en L69
 * avec plugins (et types de champ), webhooks (livraisons, rejeu), état de la plateforme et RGPD ; les autres
 * montrent la note de squelette, comme toute route non livrée (règle 7 : aucune entrée du rail ne mène à un
 * refus — la route elle-même est réservée à l'administrateur).
 *
 * `/admin` sans `:s` montre la section livrée sans marquer d'entrée courante : l'adresse reste `/admin`
 * (contrat d'URL : aucune redirection cachée).
 */
export function AdminScreen() {
  const t = useT();
  const { s = '' } = useParams();
  const section = s === '' ? null : sectionOf(s);
  const current = section?.segment;

  const groups = useMemo<SectionNavGroup[]>(
    () =>
      (['organisation', 'gabarits', 'configuration'] as const).map((group: AdminGroupId) => ({
        id: group,
        label: t.admin.groups[group],
        items: ADMIN_SECTIONS.filter((x) => x.group === group).map((x) => ({
          id: x.segment,
          label: t.admin.sections[x.segment] ?? x.segment,
          href: `/admin/${x.segment}`,
        })),
      })),
    [t.admin.groups, t.admin.sections],
  );

  return (
    <div className="ath-page ath-admin">
      <h1 className="ath-page__title">{t.shell.screens.admin}</h1>
      <p className="ath-page__lead">{t.admin.lead}</p>
      <div className="ath-admin__layout">
        <SectionNav
          label={t.admin.navLabel}
          groups={groups}
          {...(current !== undefined ? { currentId: current } : {})}
        />
        <div className="ath-admin__body">
          {section === null ? (
            <TemplatesSection />
          ) : section.segment === 'gabarits-de-tableau-de-bord' ? (
            <TemplatesSection />
          ) : section.segment === 'types-de-tracker' ? (
            <TypesDeTrackerView />
          ) : section.segment === 'gabarits-de-tracker' ? (
            <GabaritsDeTrackerView />
          ) : section.segment === 'gabarits-de-projet' ? (
            <GabaritsDeProjetView />
          ) : section.segment === 'champs-partages' ? (
            <ChampsPartagesOrgView />
          ) : section.segment === 'types-de-lien' ? (
            <TypesDeLienView />
          ) : section.segment === 'regles-de-couverture' ? (
            <ReglesDeCouvertureView />
          ) : section.segment === 'modules' ? (
            <ModulesView />
          ) : section.segment === 'calendrier' ? (
            <CalendrierView />
          ) : section.segment === 'apparence' ? (
            <ApparenceView />
          ) : section.segment === 'cycle-de-vie' ? (
            <CycleDeVieView />
          ) : section.segment === 'reglages-ppm' ? (
            <ReglagesPpmView />
          ) : section.segment === 'plugins' ? (
            <PluginsView />
          ) : section.segment === 'webhooks' ? (
            <WebhooksView />
          ) : section.segment === 'etat-de-la-plateforme' ? (
            <EtatView />
          ) : section.segment === 'rgpd' ? (
            <RgpdView />
          ) : section.delivered ? (
            <TemplatesSection />
          ) : (
            <NotDelivered segment={section.segment} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Une section du contrat pas encore livrée : la note de squelette, et la même section dans l'interface actuelle. */
function NotDelivered({ segment }: { segment: string }) {
  const t = useT();
  return (
    <section className="ath-admin__section" aria-labelledby="ath-admin-section-title">
      <h2 className="ath-admin__section-title" id="ath-admin-section-title">
        {t.admin.sections[segment] ?? segment}
      </h2>
      <p className="ath-page__lead">{t.admin.notDelivered}</p>
      {BASENAME !== '/' ? (
        <div className="ath-page__actions">
          <ButtonLink
            href={new URL(`/admin/${segment}`, window.location.origin).href}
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
