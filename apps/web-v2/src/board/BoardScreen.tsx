import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ButtonLink, ErrorState, KeyChip, Skeleton } from '@athena/ui-v2';
import { ApiError, api, type TrackerOverview } from '@athena/web-core';
import { useT } from '../i18n';
import { BoardPage } from './BoardPage';
import { useBoards } from './use-board';
import './board.css';

const enc = encodeURIComponent;

/** La vue d'ensemble du projet, telle que `GET /v1/projects/:p/overview` la rend (les trackers et leurs compteurs). */
interface ProjectOverview {
  trackers: TrackerOverview[];
}

/**
 * L'écran Board (`/p/:p/board[/:board]`, planche Board) : sans `:board`, l'index des boards du projet (ceux configurés
 * plus un board virtuel par tracker, clé `~<tracker>`) ; avec `:board`, le board lui-même (`BoardPage`).
 */
export function BoardScreen() {
  const { p = '', board } = useParams();
  if (!board) return <BoardIndex project={p} />;
  return <BoardPage project={p} boardKey={board} />;
}

/**
 * L'index `/p/:p/board` : les boards configurés du projet (`GET /v1/projects/:p/boards`), puis un board par tracker
 * (`GET /v1/projects/:p/overview` pour les noms et compteurs ; le board virtuel d'un tracker a la clé `~<tracker>`).
 */
function BoardIndex({ project }: { project: string }) {
  const t = useT();
  const B = t.board;
  const boards = useBoards(project);
  const [trackers, setTrackers] = useState<TrackerOverview[] | null>(null);
  const [trackersFailed, setTrackersFailed] = useState(false);
  useEffect(() => {
    let live = true;
    api<ProjectOverview>('GET', `/v1/projects/${enc(project)}/overview`).then(
      (overview) => {
        if (live) setTrackers(overview?.trackers ?? []);
      },
      (error: unknown) => {
        // un 404 dit que le projet n'existe pas : la garde de route l'a déjà annoncé ; ici, juste « aucun tracker »
        if (live) {
          if (!(error instanceof ApiError && error.status === 404)) setTrackersFailed(true);
          setTrackers([]);
        }
      },
    );
    return () => {
      live = false;
    };
  }, [project]);

  if (boards.state.status === 'loading')
    return (
      <div className="ath-page">
        <h1 className="ath-page__title">{t.shell.screens.board}</h1>
        <Skeleton label={B.loading} lines={4} />
      </div>
    );
  if (boards.state.status === 'error')
    return (
      <div className="ath-page">
        <h1 className="ath-page__title">{t.shell.screens.board}</h1>
        <ErrorState
          title={B.loadError.title}
          retry={{ label: B.loadError.retry, onPress: boards.reload }}
          headingLevel={2}
        />
      </div>
    );

  const configured = boards.state.boards;
  const rows = (key: string, name: string, kind: string, count?: number) => (
    <li key={key} className="ath-board-index__row">
      <Link
        className="ath-board-index__link"
        to={`/p/${enc(project)}/board/${enc(key)}`}
        aria-label={B.index.openNamed(name)}
      >
        <span className="ath-board-index__name">{name}</span>
        <KeyChip variant="plain" quiet>{`${project}-${key}`}</KeyChip>
        <span className="ath-board-index__kind">{kind}</span>
        {count !== undefined ? (
          <span className="ath-board-index__count">{B.index.tickets(count)}</span>
        ) : null}
      </Link>
    </li>
  );

  return (
    <div className="ath-page">
      <h1 className="ath-page__title">{t.shell.screens.board}</h1>
      <section aria-label={B.index.configured} className="ath-board-index__group">
        <h2 className="ath-board-index__heading">{B.index.configured}</h2>
        {configured.length === 0 ? (
          <p className="ath-page__lead">{B.index.noConfigured}</p>
        ) : (
          <ul className="ath-board-index__list">
            {configured.map((b) => rows(b.key, b.name, B.index.configuredBoard))}
          </ul>
        )}
      </section>
      <section aria-label={B.index.trackerBoards} className="ath-board-index__group">
        <h2 className="ath-board-index__heading">{B.index.trackerBoards}</h2>
        {trackersFailed ? (
          <ErrorState
            title={B.loadError.title}
            retry={{ label: B.loadError.retry, onPress: () => setTrackersFailed(false) }}
            headingLevel={3}
          />
        ) : trackers === null ? (
          <Skeleton label={B.loading} lines={2} />
        ) : trackers.length === 0 ? (
          <p className="ath-page__lead">{B.index.noTrackers}</p>
        ) : (
          <ul className="ath-board-index__list">
            {trackers.map((row) =>
              rows(`~${row.key}`, row.name, B.index.trackerBoard, row.artifacts),
            )}
          </ul>
        )}
      </section>
      <div className="ath-page__actions">
        <ButtonLink href={`/p/${enc(project)}/parametres/boards`} variant="secondary">
          {B.index.settings}
        </ButtonLink>
      </div>
    </div>
  );
}
