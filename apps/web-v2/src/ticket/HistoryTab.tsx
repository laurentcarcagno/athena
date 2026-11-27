import { useState } from 'react';
import { Button, Skeleton } from '@athena/ui-v2';
import type { TrackerDefinition } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { notify } from '../shell/toasts';
import { relativeTime } from './format';
import {
  baselineIncluding,
  compareDiff,
  fieldDiffsOf,
  namesBetween,
  readingOf,
  shortSha,
  transitionOf,
  type FieldDiff,
  type HistoryRevision,
} from './history-model';
import { useBaselines, type TicketHistory } from './use-ticket-history';

/**
 * L'onglet Historique d'un ticket (planche Ticket) : les révisions de la plus récente à la première, chacune avec son auteur, sa
 * date, son commit GitLab quand l'historique en a un, et la différence par champ (`−` / `+` sur les teintes d'état). La version
 * courante montre sa différence ; une version antérieure se compare à la version courante (« Comparer à v4 », différence composée
 * des révisions de l'intervalle) et se restaure (« Restaurer cette version » : le serveur crée une révision, jamais une
 * réécriture). Une version incluse dans une baseline le dit.
 *
 * La restauration n'est offerte que sur les **versions antérieures** (planche : la version courante ne se restaure pas dans
 * elle-même), et c'est une écriture du ticket : elle n'est offerte qu'à qui peut écrire (`canWrite`), et passe par le verrou
 * (`history.restore` prend le verrou, un `423` remonte à la fiche). Les lignes de diff portent un texte sr-only « retiré : » /
 * « ajouté : » : les glyphes − / + sont `aria-hidden`.
 */
export interface HistoryTabProps {
  project: string;
  ticketKey: string;
  tracker: TrackerDefinition | null;
  /** Version courante du ticket (celle de la fiche). */
  currentVersion: number;
  history: TicketHistory;
  canWrite: boolean;
}

export function HistoryTab({
  project,
  ticketKey,
  tracker,
  currentVersion,
  history,
  canWrite,
}: HistoryTabProps) {
  const t = useT().ticket;
  const L = t.historyTab;
  const locale = useLocale();
  const baselines = useBaselines(project);
  const [compareFrom, setCompareFrom] = useState<number | null>(null);
  const [restoring, setRestoring] = useState<number | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const fieldLabel = (key: string): string => {
    if (key === 'status') return L.statusField;
    return tracker?.fields.find((field) => field.key === key)?.label ?? key;
  };
  const statusName = (key: string): string =>
    tracker?.statuses.find((status) => status.key === key)?.name ?? key;
  const words = { yes: t.fields.yes, no: t.fields.no };

  const restore = async (version: number) => {
    if (restoring !== null) return;
    setRestoring(version);
    setRestoreError(null);
    const result = await history.restore(version);
    setRestoring(null);
    if (result.ok) {
      notify({ message: L.restored(version) });
      history.reload();
    } else if (result.message !== '') {
      setRestoreError(L.restoreFailed(result.message));
    }
  };

  const rows = history.load.status === 'ready' ? history.load.rows : [];
  const baselineRows = baselines.status === 'ready' ? baselines.rows : [];

  const diffBlock = (
    entries: Array<[string, FieldDiff]>,
    names: Record<string, string> | undefined,
    keyPrefix: string,
  ) =>
    entries.length === 0 ? (
      <p className="ath-ticket__hint">{L.noDiff}</p>
    ) : (
      <div className="ath-history__diff">
        {entries.map(([key, diff]) => (
          <div className="ath-history__field" key={`${keyPrefix}:${key}`}>
            <span className="ath-history__field-label">{fieldLabel(key)}</span>
            <div className="ath-history__lines">
              <p className="ath-history__line ath-history__line--out">
                <span aria-hidden="true">− </span>
                <span className="ath-visually-hidden">{L.removed}</span>
                {readingOf(diff.from, names, words)}
              </p>
              <p className="ath-history__line ath-history__line--in">
                <span aria-hidden="true">+ </span>
                <span className="ath-visually-hidden">{L.added}</span>
                {readingOf(diff.to, names, words)}
              </p>
            </div>
          </div>
        ))}
      </div>
    );

  return (
    <div className="ath-history">
      {history.load.status === 'loading' ? (
        <Skeleton label={L.loading} lines={4} />
      ) : history.load.status === 'error' ? (
        <div role="alert" className="ath-ticket__notice ath-ticket__notice--error">
          <p>{L.failed(history.load.message)}</p>
          <Button variant="secondary" size="sm" onPress={history.reload}>
            {L.retry}
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <p className="ath-ticket__hint">{L.empty}</p>
      ) : (
        <ol className="ath-history__list" aria-label={L.listLabel}>
          {rows.map((revision) => {
            const isCurrent = revision.version === currentVersion;
            const transition = transitionOf(revision);
            const fields = fieldDiffsOf(revision);
            const baseline = baselineIncluding(baselineRows, revision.at);
            const comparing = compareFrom === revision.version;
            const compareEntries = comparing
              ? Object.entries(compareDiff(rows, revision.version, currentVersion))
              : [];
            const compareNames = comparing
              ? namesBetween(rows, revision.version, currentVersion)
              : undefined;
            return (
              <li className="ath-history__item" key={revision.version}>
                <div className="ath-history__head">
                  {revision.gitSha !== null ? (
                    <span className="ath-history__sha" translate="no">
                      {shortSha(revision.gitSha)}
                    </span>
                  ) : null}
                  <strong className="ath-history__title">
                    {L.version(revision.version)} · {revision.actor}
                  </strong>
                  <span className="ath-history__meta">
                    {revision.at !== ''
                      ? relativeTime(revision.at, locale, Date.now(), t.meta.justNow)
                      : ''}
                    {revision.gitSha !== null ? ` · ${L.commitGit}` : ''}
                  </span>
                  {transition ? (
                    <span className="ath-history__note">
                      {L.transition(statusName(transition.from), statusName(transition.to))}
                    </span>
                  ) : null}
                  {baseline ? (
                    <span className="ath-history__note">{L.inBaseline(baseline.name)}</span>
                  ) : null}
                  {fields.length > 0 && !transition ? (
                    <span className="ath-history__note">{L.fieldsChanged(fields.length)}</span>
                  ) : null}
                  <span className="ath-history__actions">
                    {!isCurrent ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-expanded={comparing}
                        {...(comparing
                          ? {}
                          : { 'aria-label': L.compareLabel(revision.version, currentVersion) })}
                        onPress={() =>
                          setCompareFrom((current) =>
                            current === revision.version ? null : revision.version,
                          )
                        }
                      >
                        {comparing ? L.compareHide : L.compare(currentVersion)}
                      </Button>
                    ) : null}
                    {canWrite && !isCurrent ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        isPending={restoring === revision.version}
                        aria-label={L.restoreLabel(revision.version)}
                        onPress={() => void restore(revision.version)}
                      >
                        {L.restore}
                      </Button>
                    ) : null}
                  </span>
                </div>
                {isCurrent && !transition
                  ? diffBlock(fields, revision.names, `v${revision.version}`)
                  : null}
                {comparing
                  ? diffBlock(compareEntries, compareNames, `cmp${revision.version}`)
                  : null}
              </li>
            );
          })}
        </ol>
      )}
      {restoreError ? (
        <p role="alert" className="ath-ticket__field-error">
          {restoreError}
        </p>
      ) : null}
    </div>
  );
}

/** Révision factice pour les tests : une révision de version `version` avec la différence donnée. */
export const revisionForTest = (
  version: number,
  diff: Record<string, FieldDiff>,
  extra: Partial<HistoryRevision> = {},
): HistoryRevision => ({
  version,
  diff,
  gitSha: null,
  at: '2026-11-26T10:00:00.000Z',
  actor: 'Chloé R.',
  ...extra,
});
