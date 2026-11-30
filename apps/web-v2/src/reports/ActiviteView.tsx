import { type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, ErrorState, Select, Skeleton, type SelectOption } from '@athena/ui-v2';
import { useLocale, useT } from '../i18n';
import { formatDateTime } from '../ticket/format';
import { useTrackerOptions } from './use-tracabilite';
import { useActivity, type ActivityLoad } from './use-risques';
import { ACTIVITY_KINDS, filtersOf, withFilter, type ActivityItem } from './activite-model';

const enc = encodeURIComponent;

/**
 * Le rapport Activité (`/p/:p/rapports/activite`, L50, motif M-Analyse) : le flux chronologique du projet
 * (`GET /v1/projects/:p/activity`, comme l'onglet Activité de la v1 T-0101) — créations, modifications, transitions
 * et commentaires, du plus récent au plus ancien — filtrable par tracker, personne et type d'événement (filtres
 * dans l'adresse `?t=`, `?a=`, `?k=`), paginé par curseur (« Voir les événements plus anciens »). Rejoué sur SSE
 * (`ticket`, `resync`), comme le rapport Avancement (L47).
 */
export function ActiviteView({ project }: { project: string }) {
  const t = useT();
  const locale = useLocale();
  const A = t.reports.activite;
  const { search } = useLocation();
  const navigate = useNavigate();
  const filters = filtersOf(search);
  const feed = useActivity(project, filters);
  const trackers = useTrackerOptions(project);

  const setFilter = (name: 't' | 'a' | 'k', value: string) =>
    navigate({ search: withFilter(search, name, value || null) }, { replace: true });

  const trackerOptions: SelectOption[] = [
    { id: '', label: A.filters.all },
    ...(trackers.state.status === 'ready' ? trackers.state.value : []).map((tr) => ({
      id: tr.key,
      label: `${tr.name} (${tr.key})`,
    })),
  ];
  const people = feed.state.status === 'ready' ? feed.state.value.people : [];
  const personOptions: SelectOption[] = [
    { id: '', label: A.filters.all },
    ...people.map((p) => ({ id: p.subject, label: p.name })),
  ];
  const kindOptions: SelectOption[] = [
    { id: '', label: A.filters.all },
    ...ACTIVITY_KINDS.map((k) => ({ id: k, label: A.kinds[k] })),
  ];

  return (
    <section className="ath-reports__section" aria-labelledby="ath-reports-activite">
      <h2 className="ath-reports__section-title" id="ath-reports-activite">
        {A.title}
      </h2>
      <div className="ath-reports__act-filters" role="search" aria-label={A.filters.label}>
        <Select
          label={A.filters.tracker}
          className="ath-reports__select"
          options={trackerOptions}
          value={filters.tracker}
          onChange={(id) => setFilter('t', id)}
        />
        <Select
          label={A.filters.person}
          className="ath-reports__select"
          options={personOptions}
          value={filters.actor}
          onChange={(id) => setFilter('a', id)}
        />
        <Select
          label={A.filters.kind}
          className="ath-reports__select"
          options={kindOptions}
          value={filters.kind}
          onChange={(id) => setFilter('k', id)}
        />
      </div>
      <FeedBody
        project={project}
        locale={locale}
        state={feed.state}
        reload={feed.reload}
        more={feed.more}
      />
    </section>
  );
}

/** Le corps du flux : chargement, erreur avec réessai, vide dit, sinon le tableau et la pagination. */
function FeedBody({
  project,
  locale,
  state,
  reload,
  more,
}: {
  project: string;
  locale: ReturnType<typeof useLocale>;
  state: ActivityLoad;
  reload: () => void;
  more: () => void;
}) {
  const t = useT();
  const A = t.reports.activite;
  const L = A.loadError;
  if (state.status === 'loading') return <Skeleton label={A.loading} lines={6} />;
  if (state.status === 'error')
    return <ErrorState compact title={L.title} retry={{ label: L.retry, onPress: reload }} />;
  const { value } = state;
  return (
    <>
      {value.items.length === 0 ? (
        <p className="ath-reports__empty">
          {A.empty} {A.emptyHint}
        </p>
      ) : (
        <div className="ath-reports__table ath-reports__act-table">
          <table>
            <caption>{A.tableCaption(project)}</caption>
            <thead>
              <tr>
                <th scope="col">{A.columns.date}</th>
                <th scope="col">{A.columns.person}</th>
                <th scope="col">{A.columns.event}</th>
                <th scope="col">{A.columns.item}</th>
              </tr>
            </thead>
            <tbody>
              {value.items.map((item) => (
                <ActivityRow key={item.id} project={project} item={item} locale={locale} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {state.error ? (
        <p role="alert" className="ath-reports__hint">
          {A.moreError(state.error)}
        </p>
      ) : null}
      {value.next !== null ? (
        <div className="ath-page__actions">
          <Button variant="secondary" onPress={more} isDisabled={state.loadingMore}>
            {state.loadingMore ? A.loadingMore : A.older}
          </Button>
        </div>
      ) : null}
    </>
  );
}

/** Une ligne du flux : date, personne, phrase de l'événement (champs et états en mono), ticket en lien. */
function ActivityRow({
  project,
  item,
  locale,
}: {
  project: string;
  item: ActivityItem;
  locale: ReturnType<typeof useLocale>;
}) {
  const t = useT();
  const A = t.reports.activite;
  return (
    <tr>
      <td className="ath-reports__mono">{formatDateTime(item.at, locale)}</td>
      <td>{item.actorName}</td>
      <td>
        <Sentence item={item} />
      </td>
      <td>
        <Link
          className="ath-reports__mono"
          to={`/p/${enc(project)}/a/${enc(item.key)}`}
          aria-label={A.itemLabel(item.tracker, item.key)}
        >
          {item.key}
        </Link>
      </td>
    </tr>
  );
}

/** La phrase de l'événement ; les clés techniques (champs, états) restent en mono. */
function Sentence({ item }: { item: ActivityItem }): ReactNode {
  const A = useT().reports.activite;
  switch (item.kind) {
    case 'created':
      return <>{A.sentence.created}</>;
    case 'comment':
      return <>{A.sentence.commented}</>;
    case 'transition':
      return (
        <>
          {A.sentence.transitioned} <span className="ath-reports__mono">{item.from}</span>{' '}
          {A.sentence.to} <span className="ath-reports__mono">{item.to}</span>
        </>
      );
    default:
      return (
        <>
          {A.sentence.updated}
          {item.fields.length > 0 ? (
            <>
              {' '}
              {A.sentence.fieldsLabel}
              {item.fields.map((f, i) => (
                <span key={f}>
                  {i > 0 && ', '}
                  <span className="ath-reports__mono">{f}</span>
                </span>
              ))}
            </>
          ) : null}
        </>
      );
  }
}
