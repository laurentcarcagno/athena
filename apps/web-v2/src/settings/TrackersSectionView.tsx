import { useMemo } from 'react';
import {
  ButtonLink,
  ErrorState,
  Skeleton,
  Table,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { useT } from '../i18n';
import { useTrackers, type TrackerRow } from './use-tracker-settings';

const enc = encodeURIComponent;

/**
 * La section Trackers de `/p/:p/parametres/trackers` (lot L63) : la liste des trackers du projet
 * (`GET /v1/projects/:p/trackers`, clé en police à chasse fixe), chacun avec son action « Configurer » vers
 * `/p/:p/parametres/trackers/:tracker?onglet=champs` — la section Champs des paramètres du tracker, livrée en L63.
 * La création d'un tracker (`POST …/trackers`) n'est pas livrée dans ce lot.
 */
export function TrackersSectionView({ project }: { project: string }) {
  const t = useT();
  const TS = t.settings.trackersSection;
  const trackers = useTrackers(project);

  const columns = useMemo<TableColumn<TrackerRow>[]>(
    () => [
      {
        id: 'key',
        header: TS.table.key,
        accessor: (row) => row.key,
        cell: (row) => <span className="ath-settings__mono">{row.key}</span>,
      },
      { id: 'name', header: TS.table.name, accessor: (row) => row.name },
      {
        id: 'type',
        header: TS.table.type,
        accessor: (row) => row.typeKey ?? '',
        cell: (row) =>
          row.typeKey !== null ? (
            <span className="ath-settings__mono">{row.typeKey}</span>
          ) : (
            <span className="ath-settings__muted">—</span>
          ),
      },
      {
        id: 'tickets',
        header: TS.table.tickets,
        accessor: (row) => row.artifacts,
        width: 'xs',
      },
      {
        id: 'actions',
        header: TS.table.actions,
        accessor: (row) => row.key,
        width: 'sm',
        sortable: false,
        cell: (row) => (
          <ButtonLink
            href={`/p/${enc(project)}/parametres/trackers/${enc(row.key)}?onglet=champs`}
            variant="secondary"
            size="sm"
          >
            {TS.configure}
          </ButtonLink>
        ),
      },
    ],
    [TS, project],
  );

  const messages: TableMessages = TS.table.messages;
  const list = trackers.state.status === 'ready' ? trackers.state.value : null;

  return (
    <section className="ath-settings__section" aria-labelledby="ath-settings-trackers-title">
      <h2 className="ath-settings__section-title" id="ath-settings-trackers-title">
        {TS.title}
      </h2>
      <p className="ath-page__lead">{TS.intro(project)}</p>
      {trackers.state.status === 'loading' ? (
        <Skeleton label={TS.loading} lines={4} />
      ) : trackers.state.status === 'error' ? (
        <ErrorState
          title={TS.loadError.title}
          retry={{ label: TS.loadError.retry, onPress: trackers.reload }}
          headingLevel={3}
        />
      ) : list === null || list.length === 0 ? (
        <p className="ath-settings__empty">{TS.empty}</p>
      ) : (
        <Table
          label={TS.table.tableLabel(project)}
          columns={columns}
          rows={list}
          getRowId={(row) => row.key}
          getRowLabel={(row) => row.name}
          messages={messages}
        />
      )}
      <p className="ath-settings__muted">{TS.createNotDelivered}</p>
    </section>
  );
}
