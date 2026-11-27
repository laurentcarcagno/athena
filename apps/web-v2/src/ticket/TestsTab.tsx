import { ButtonLink, KeyChip, Skeleton, StatePill, StatusPill } from '@athena/ui-v2';
import { useT } from '../i18n';
import { ticketPath } from '../shell/bar/palette-model';
import { projectOf } from '../shell/drawer/ticket-param';
import { testEntries, testSummary } from './links-model';
import type { TicketLinks } from './use-ticket-links';

/**
 * L'onglet Tests : les cas de test liés à ce ticket (les tickets reliés dont le tracker est de type test), avec leur résultat. L'API
 * n'a pas d'opération propre aux tests (`urls.md`) : l'onglet filtre les liens, et le résultat d'un test est son statut dans le workflow
 * de son tracker (sa catégorie dit s'il est à faire, en cours ou terminé). Le résumé compte les tests par catégorie.
 */
export function TestsTab({ links, canWrite }: { links: TicketLinks; canWrite: boolean }) {
  const t = useT().ticket;
  const L = t.testsTab;
  const { load, entries, settled } = links;
  if (load.status === 'loading' || (load.status === 'ready' && !settled))
    return <Skeleton label={L.loading} lines={3} />;
  if (load.status === 'error')
    return (
      <p role="alert" className="ath-ticket__hint">
        {t.linksTab.failed(load.message)}
      </p>
    );
  const tests = testEntries(entries);
  if (tests.length === 0)
    return <p className="ath-ticket__hint">{canWrite ? L.emptyWrite : L.empty}</p>;
  const summary = testSummary(tests);
  return (
    <div className="ath-links">
      <p className="ath-tests__summary" role="status">
        {L.summary(summary.total, summary.done, summary.inProgress, summary.todo)}
      </p>
      <ul className="ath-links__list" aria-label={L.listLabel}>
        {tests.map(({ row, neighbor }) => {
          const owner = projectOf(neighbor.key);
          return (
            <li key={row.id} className="ath-links__row" data-suspect={row.suspect ? '' : undefined}>
              <span className="ath-links__relation">{row.label}</span>
              {owner === null ? (
                <KeyChip>{neighbor.key}</KeyChip>
              ) : (
                <ButtonLink href={ticketPath(owner, neighbor.key)} variant="ghost" size="sm">
                  <KeyChip>{neighbor.key}</KeyChip>
                </ButtonLink>
              )}
              <span className="ath-links__title">{neighbor.title}</span>
              <StatusPill tone={neighbor.tone} label={neighbor.statusName} appearance="dot" />
              {row.suspect ? <StatePill state="suspect" label={t.linksTab.suspect} /> : null}
              <span className="ath-links__details">{neighbor.trackerName}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
