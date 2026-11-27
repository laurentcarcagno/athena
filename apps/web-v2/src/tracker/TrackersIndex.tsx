import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ButtonLink, ErrorState, KeyChip, Skeleton } from '@athena/ui-v2';
import { ApiError, api, type TrackerOverview } from '@athena/web-core';

/** La vue d'ensemble du projet, telle que `GET /v1/projects/:p/overview` la rend (les compteurs des trackers). */
interface ProjectOverview {
  trackers: TrackerOverview[];
}
import { useT } from '../i18n';
import { TRACKER_CATEGORIES } from '../shell/rail-model';
import './tracker.css';

const enc = encodeURIComponent;

/**
 * L'index des trackers du projet (`/p/:p/trackers`) : les trackers du projet (`GET /v1/projects/:p/overview`, qui porte
 * aussi le nombre de tickets de chacun), regroupés par catégorie comme dans le rail. Chaque ligne mène à la vue du tracker
 * (`/p/:p/t/:clé/tableau`). Une panne de lecture dit « Réessayer » ; un projet sans tracker dit que le chef de projet peut
 * en créer un dans les paramètres.
 */
export function TrackersIndex() {
  const { p = '' } = useParams();
  const t = useT();
  const T = t.tracker;
  const rail = t.shell.rail;
  const [state, setState] = useState<
    { status: 'loading' } | { status: 'error' } | { status: 'ready'; trackers: TrackerOverview[] }
  >({ status: 'loading' });
  const [run, setRun] = useState(0);
  useEffect(() => {
    let live = true;
    setState({ status: 'loading' });
    api<ProjectOverview>('GET', `/v1/projects/${enc(p)}/overview`)
      .then((overview) => {
        if (live) setState({ status: 'ready', trackers: overview?.trackers ?? [] });
      })
      .catch((error: unknown) => {
        if (live && !(error instanceof ApiError && error.status === 404))
          setState({ status: 'error' });
        else if (live) setState({ status: 'ready', trackers: [] });
      });
    return () => {
      live = false;
    };
  }, [p, run]);

  const groups = useMemo(() => {
    if (state.status !== 'ready') return [] as { label: string; rows: TrackerOverview[] }[];
    const byCategory = new Map<string, TrackerOverview[]>();
    for (const row of state.trackers) {
      const category = (TRACKER_CATEGORIES as readonly string[]).includes(row.category ?? '')
        ? (row.category as string)
        : 'other';
      byCategory.set(category, [...(byCategory.get(category) ?? []), row]);
    }
    return [...TRACKER_CATEGORIES, 'other'].flatMap((key) => {
      const rows = byCategory.get(key);
      if (!rows || rows.length === 0) return [];
      return [
        {
          label:
            key === 'other'
              ? rail.otherTrackers
              : rail.categories[key as keyof typeof rail.categories],
          rows,
        },
      ];
    });
  }, [state, rail]);

  if (state.status === 'loading')
    return (
      <div className="ath-page">
        <h1 className="ath-page__title">{t.shell.screens.trackers}</h1>
        <Skeleton label={T.loading} lines={4} />
      </div>
    );
  if (state.status === 'error')
    return (
      <div className="ath-page">
        <h1 className="ath-page__title">{t.shell.screens.trackers}</h1>
        <ErrorState
          title={T.loadError.title}
          retry={{ label: T.loadError.retry, onPress: () => setRun((n) => n + 1) }}
          headingLevel={2}
        />
      </div>
    );

  return (
    <div className="ath-page">
      <h1 className="ath-page__title">{t.shell.screens.trackers}</h1>
      {state.trackers.length === 0 ? (
        <p className="ath-page__lead">{T.index.empty}</p>
      ) : (
        groups.map((group) => (
          <section key={group.label} className="ath-tracker-index__group" aria-label={group.label}>
            <h2 className="ath-tracker-index__heading">{group.label}</h2>
            <ul className="ath-tracker-index__list">
              {group.rows.map((row) => (
                <li key={row.key} className="ath-tracker-index__row">
                  <Link
                    className="ath-tracker-index__link"
                    to={`/p/${enc(p)}/t/${enc(row.key)}/tableau`}
                  >
                    <span className="ath-tracker-index__name">{row.name}</span>
                    <KeyChip variant="plain" quiet>{`${p}-${row.key}`}</KeyChip>
                    <span className="ath-tracker-index__count">{T.index.count(row.artifacts)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      <div className="ath-page__actions">
        <ButtonLink href={`/p/${enc(p)}/parametres/trackers`} variant="secondary">
          {T.index.settings}
        </ButtonLink>
      </div>
    </div>
  );
}
