import { ErrorState, Skeleton } from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { euroOf } from '../dashboard/widget-model';
import { formatDay } from '../ticket/format';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { PILOTAGE_ROLES, useAlerts } from './use-portfolio';

/**
 * La section Alertes du portefeuille (`/portefeuilles/:clé/alertes`, L56, maquette « Portefeuille » — le
 * panneau « Alertes » de la section Santé en est l'extrait) : le **centre d'alertes** lu par
 * `GET /v1/portfolios/:clé/alerts` — les alertes calculées à la lecture (cinq sortes nommées : revue en
 * retard, santé critique persistante, budget dépassé, prévision au-delà du budget, équipe en surcharge),
 * de la plus ancienne cause à la plus récente ; il n'y a rien à acquitter, une alerte se résout seule quand
 * sa cause disparaît. Les libellés des s sont ceux du panneau de la section Santé (`sante.alerts`).
 * Lecture réservée aux rôles de pilotage.
 */
export function AlertesView({ clé }: { clé: string }) {
  const t = useT();
  const C = t.portfolio.alertes;
  const S = t.portfolio.sante.alerts;
  const locale = useLocale();
  const shell = useShell();
  const canRead = hasAny(shell.roles, PILOTAGE_ROLES);
  const alerts = useAlerts(clé, canRead);
  const list = alerts.state.status === 'ready' ? alerts.state.value : null;
  const day = (iso: string) => formatDay(iso, locale);

  return (
    <div className="ath-portfolio__alertes">
      {alerts.state.status === 'loading' ? (
        <Skeleton label={C.loading} lines={4} />
      ) : alerts.state.status === 'error' ? (
        <ErrorState
          title={C.loadError.title}
          retry={{ label: C.loadError.retry, onPress: alerts.reload }}
          headingLevel={3}
        />
      ) : !canRead || list === null ? (
        <p className="ath-portfolio__panel-note">{C.reserved}</p>
      ) : (
        <>
          <p className="ath-portfolio__subtitle">{C.subtitle(list.length)}</p>
          {list.length === 0 ? (
            <p className="ath-portfolio__panel-note">{C.empty}</p>
          ) : (
            <section className="ath-portfolio__panel" aria-labelledby="ath-portfolio-alertes">
              <h3 className="ath-portfolio__panel-title" id="ath-portfolio-alertes">
                {C.title}
              </h3>
              <ul className="ath-portfolio__alerts">
                {list.map((a, i) => (
                  <li
                    key={`${a.kind}:${a.project ?? a.team ?? ''}:${i}`}
                    className="ath-portfolio__alert"
                  >
                    <b className="ath-portfolio__alert-kind">{S.kind[a.kind]}</b>
                    <span>
                      {a.kind === 'review_late'
                        ? S.text.reviewLate(
                            a.project ?? '',
                            a.since !== null ? day(a.since) : '',
                            a.value,
                          )
                        : a.kind === 'critical_persistent'
                          ? S.text.criticalPersistent(a.project ?? '')
                          : a.kind === 'budget_exceeded'
                            ? S.text.budgetExceeded(a.project ?? '', euroOf(a.value, locale))
                            : a.kind === 'budget_overrun'
                              ? S.text.budgetOverrun(a.project ?? '', euroOf(a.value, locale))
                              : S.text.overload(a.team ?? '', `${a.value} %`)}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="ath-portfolio__panel-note">{C.note}</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
