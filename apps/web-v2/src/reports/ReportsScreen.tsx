import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { ButtonLink, SectionNav, type SectionNavGroup } from '@athena/ui-v2';
import { useT } from '../i18n';
import { BASENAME } from '../router';
import { REPORT_INFOS, reportOf } from './reports-model';
import { AvancementView } from './AvancementView';
import { TracabiliteView } from './TracabiliteView';
import { ConformiteView } from './ConformiteView';
import { RisquesView } from './RisquesView';
import { LivraisonView } from './LivraisonView';
import { ActiviteView } from './ActiviteView';
import { ChargeView } from './ChargeView';
import './reports.css';

const enc = encodeURIComponent;

/**
 * L'écran Rapports (`/p/:p/rapports/:r`, phase H, motif M-Analyse) : la navigation verticale des huit rapports du
 * contrat (`urls.md`, section « Rapports » ; le garde de route a déjà écarté un `:r` inconnu et vérifié le rôle et le
 * module du rapport) et le corps du rapport courant. Livré en L47 (Avancement : vélocité, flux cumulé, indicateurs,
 * qualité), L48 (Traçabilité : score, règles, matrice, suspects, export), L49 (Conformité : import de clauses,
 * tailoring, conformité + export, phases et gates), L50 (Risques : matrice 5 × 5 et registre ; Activité : flux
 * chronologique), L51 (Livraison : dépôts, pipelines, DORA, rétroportages) et L52 (Charge : allocations,
 * planifié contre consommé, finances selon les rôles) ; les autres rapports montrent la note de non-livraison,
 * comme les sections de l'Administration.
 */
export function ReportsScreen() {
  const { p = '', r = '' } = useParams();
  const t = useT();
  const report = reportOf(r);
  const base = `/p/${enc(p)}/rapports`;

  const groups = useMemo<SectionNavGroup[]>(
    () => [
      {
        id: 'rapports',
        label: t.reports.navLabel,
        items: REPORT_INFOS.map((info) => ({
          id: info.id,
          label: t.shell.bar.reports[info.id as keyof typeof t.shell.bar.reports] ?? info.id,
          href: `${base}/${info.id}`,
        })),
      },
    ],
    [t.reports.navLabel, t.shell.bar.reports, base],
  );

  return (
    <div className="ath-page ath-reports">
      <h1 className="ath-page__title">{t.shell.screens.reports}</h1>
      <p className="ath-page__lead">{t.reports.lead}</p>
      <div className="ath-reports__layout">
        <SectionNav
          label={t.reports.navLabel}
          groups={groups}
          {...(report ? { currentId: report.id } : {})}
        />
        <div className="ath-reports__body">
          {report === null ? null : report.delivered ? (
            report.id === 'tracabilite' ? (
              <TracabiliteView project={p} />
            ) : report.id === 'conformite' ? (
              <ConformiteView project={p} />
            ) : report.id === 'risques' ? (
              <RisquesView project={p} />
            ) : report.id === 'livraison' ? (
              <LivraisonView project={p} />
            ) : report.id === 'activite' ? (
              <ActiviteView project={p} />
            ) : report.id === 'charge' ? (
              <ChargeView project={p} />
            ) : (
              <AvancementView project={p} />
            )
          ) : (
            <NotDelivered project={p} report={report.id} />
          )}
        </div>
      </div>
    </div>
  );
}

/** Un rapport du contrat pas encore livré : la note de squelette, et le même rapport dans l'interface actuelle. */
function NotDelivered({ project, report }: { project: string; report: string }) {
  const t = useT();
  const label = t.shell.bar.reports[report as keyof typeof t.shell.bar.reports] ?? report;
  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-section-title">
      <h2 className="ath-reports__section-title" id="ath-reports-section-title">
        {label}
      </h2>
      <p className="ath-page__lead">{t.reports.notDelivered}</p>
      {BASENAME !== '/' ? (
        <div className="ath-page__actions">
          <ButtonLink
            href={
              new URL(
                `/p/${encodeURIComponent(project)}/rapports/${report}`,
                window.location.origin,
              ).href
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
