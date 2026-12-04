import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AddFilterChip,
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  FilterChip,
  Icon,
  KeyChip,
  Kbd,
  Modal,
  Popover,
  Select,
  Skeleton,
  StatusPill,
  Table,
  TabPanel,
  TextField,
  ViewBar,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import {
  emptyModel,
  isEmpty,
  type FilterModel,
  type TrackerDefinition,
  type TrackerOverview,
  type TrackerTypeEntry,
} from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { useSession } from '../session/session';
import { searchWith, ticketOf } from '../shell/drawer/ticket-param';
import { useTicketSequence } from '../shell/drawer/sequence';
import { useShortcut } from '../shell/keys/registry';
import { notify } from '../shell/toasts';
import { relativeTime } from '../ticket/format';
import { toneOf } from '../ticket/model';
import {
  atqlOf,
  atqlOfModel,
  columnSpecs,
  filterIdOf,
  groupKeyOf,
  NO_GROUP,
  groupOf,
  modelOf,
  queryOf,
  searchWithAtql,
  searchWithFilter,
  searchWithGroup,
  searchWithSort,
  selectedColumnIds,
  sortOf,
  splitOrder,
  statusNameOf,
  storedQueryOf,
  titleOf,
  fieldTextOf,
  viewsFor,
  withoutKey,
  FILTER_PARAM,
  VIEW_ALIAS_PARAM,
  type TrackerHit,
  type TrackerViewId,
} from './tracker-model';
import { useFilterWrites, useFilters, useTracker, useTrackerSearch } from './use-tracker-view';
import { BoardPage } from '../board/BoardPage';
import { MassBar } from './MassBar';
import { TreePage } from './TreePage';
import type { MassKind } from './mass-model';
import { FavoriteToggle } from '../shell/FavoriteToggle';
import { pinEntryOf } from '../shell/pins-model';
import { usePeopleNames } from '../shell/people-names';
import './tracker.css';

const enc = encodeURIComponent;

/**
 * L'écran des vues du tracker (`/p/:p/t/:tracker/:vue`, planche Tracker) : en-tête (nom, clé, bandeau de workflow avec les
 * compteurs par statut), barre de vues, barre de filtres (puces lues dans le fragment ATQL de l'adresse, filtres enregistrés,
 * regroupement, requête affichée) puis la liste dense. Vues livrées : `tableau` (liste dense, L29), `board` (L31) et
 * `arbre` (L32) ; les autres vues du type du tracker mènent à leur adresse et disent qu'elles arrivent. Une vue que le
 * type du tracker n'a pas retombe sur `tableau`, requête conservée (D-04).
 *
 * L'état de la vue est dans l'adresse (`urls.md`) : `?atql=` (fragment ATQL, lu en puces par `filter-query`), `?tri=`,
 * `?filtre=` (filtre enregistré ; l'alias v1 `?v=` est accepté puis remplacé par `filtre`), `?groupe=`. La liste se met à
 * jour en direct par le flux partagé (SSE) : `useTrackerSearch` rejoue la requête à chaque changement de ticket du projet.
 * Une ligne s'ouvre dans le tiroir (`?ticket=`, coque) et déclare son ordre à la séquence du tiroir (`J`/`K` y suivent la liste).
 */
export function TrackerScreen() {
  const { p = '', tracker = '', vue = 'tableau' } = useParams();
  const { state, reload } = useTracker(p, tracker);
  const dict = useT();
  const t = dict.tracker;

  if (state.status === 'loading')
    return (
      <div className="ath-page">
        <h1 className="ath-page__title">{dict.shell.screens.trackerViews}</h1>
        <Skeleton label={t.loading} lines={6} />
      </div>
    );
  if (state.status === 'notFound')
    return (
      <div className="ath-page">
        <h1 className="ath-page__title">{dict.shell.screens.trackerViews}</h1>
        <EmptyState
          icon="search"
          title={t.notFound.title}
          message={t.notFound.message(tracker, p)}
          action={{ label: t.notFound.back, href: `/p/${enc(p)}/trackers` }}
          headingLevel={2}
        />
      </div>
    );
  if (state.status === 'error')
    return (
      <div className="ath-page">
        <h1 className="ath-page__title">{dict.shell.screens.trackerViews}</h1>
        <ErrorState
          title={t.loadError.title}
          retry={{ label: t.loadError.retry, onPress: reload }}
          headingLevel={2}
        />
      </div>
    );
  return (
    <TrackerScreenReady
      key={`${p}/${tracker}`}
      project={p}
      trackerKey={tracker}
      vue={vue as TrackerViewId}
      def={state.def}
      counts={state.counts}
      types={state.types}
    />
  );
}

function TrackerScreenReady({
  project,
  trackerKey,
  vue,
  def,
  counts,
  types,
}: {
  project: string;
  trackerKey: string;
  vue: TrackerViewId;
  def: TrackerDefinition;
  counts: TrackerOverview | null;
  types: readonly TrackerTypeEntry[];
}) {
  const t = useT().tracker;
  const pinSubjects = useT().pins.subjects;
  const locale = useLocale();
  const navigate = useNavigate();
  const { search } = useLocation();
  const session = useSession();
  const username =
    session.state.status === 'ready' ? (session.state.session.user?.username ?? '') : '';
  const roles = session.state.status === 'ready' ? (session.state.session.user?.roles ?? []) : [];
  const canManage = roles.includes('athena-admin') || roles.includes('athena-pm');

  const views = useMemo(() => viewsFor(def.typeKey, types), [def.typeKey, types]);
  // Les champs « personne » se lisent par le nom, jamais par l'identifiant de compte.
  const people = usePeopleNames(
    project,
    (def.fields ?? []).some((f) => f.type === 'user'),
  );
  const { filters, reload: reloadFilters } = useFilters(project, trackerKey);
  const writes = useFilterWrites(project, trackerKey);

  const filterId = filterIdOf(search);
  const activeFilter = useMemo(
    () => filters.find((f) => f.id === filterId) ?? null,
    [filters, filterId],
  );
  // Favoris (L81) : le tracker, et le filtre enregistré ouvert (une « vue » pour l'API, `ref` = `TRACKER:identifiant`).
  const trackerPin = useMemo(
    () => pinEntryOf('tracker', project, trackerKey, def.name),
    [project, trackerKey, def.name],
  );
  const filterPin = useMemo(
    () =>
      activeFilter
        ? pinEntryOf('view', project, `${trackerKey}:${activeFilter.id}`, activeFilter.name)
        : null,
    [project, trackerKey, activeFilter],
  );

  // Filtre enregistré appliqué sans `atql` (arrivée par un favori `?filtre=`) : sa requête enregistrée s'applique.
  const atqlParam = atqlOf(search);
  const sortParam = sortOf(search);
  const stored = useMemo(
    () => (activeFilter ? splitOrder(activeFilter.query) : null),
    [activeFilter],
  );
  const atql = atqlParam !== '' ? atqlParam : (stored?.where ?? '');
  const sort = atqlParam !== '' ? sortParam : (stored?.order ?? sortParam);

  // Alias v1 `?v=<id>` : accepté comme `filtre`, puis remplacé par la forme canonique — même quand `?filtre=` est déjà
  // présent (l'alias perd, il est retiré de l'adresse dans tous les cas).
  const alias = new URLSearchParams(search).get(VIEW_ALIAS_PARAM);
  useEffect(() => {
    if (alias === null) return;
    const canonical = new URLSearchParams(search).get(FILTER_PARAM) ?? alias;
    navigate({ search: searchWithFilter(search, canonical) }, { replace: true });
  }, [alias, search, navigate]);

  // Première visite sans filtre ni tri : la vue par défaut du tracker s'applique (une seule fois par tracker).
  const appliedDefault = useRef<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(search);
    if (
      appliedDefault.current === trackerKey ||
      params.has('atql') ||
      params.has('tri') ||
      params.has(FILTER_PARAM) ||
      params.has(VIEW_ALIAS_PARAM)
    )
      return;
    const defaultFilter = filters.find((f) => f.isDefault);
    if (!defaultFilter) return;
    appliedDefault.current = trackerKey;
    const parts = splitOrder(defaultFilter.query);
    navigate(
      {
        search: searchWithSort(
          searchWithAtql(searchWithFilter(search, defaultFilter.id), parts.where || null),
          parts.order,
        ),
      },
      { replace: true },
    );
  }, [search, filters, trackerKey, navigate]);

  const query = useMemo(() => queryOf(trackerKey, atql, sort), [trackerKey, atql, sort]);
  const listState = useTrackerSearch(project, query);
  const hits = listState.state.status === 'ready' ? listState.state.result.hits : [];
  // La séquence du tiroir (J/K) n'est déclarée que pour la vue tableau : la vue board déclare la sienne (BoardPage, L31).
  useTicketSequence(
    vue === 'tableau' && listState.state.status === 'ready' ? hits.map((h) => h.key) : null,
  );

  // Annonce polie (role="status") quand la liste change en direct (resync du flux SSE, événement ticket) : la première lecture
  // n'annonce rien.
  const [liveNote, setLiveNote] = useState('');
  const signature =
    listState.state.status === 'ready'
      ? hits.map((h) => `${h.key}:${h.version}:${h.status}`).join('|')
      : null;
  const prevSignature = useRef<string | null>(null);
  useEffect(() => {
    if (signature === null) return;
    if (prevSignature.current !== null && prevSignature.current !== signature)
      setLiveNote(t.liveUpdated);
    prevSignature.current = signature;
  }, [signature, t.liveUpdated]);

  const model = useMemo(() => modelOf(atql, username), [atql, username]);

  const go = (next: string) => navigate({ search: next });
  const setAtql = (nextModel: FilterModel) => {
    const text = isEmpty(nextModel) ? '' : atqlOfModel(nextModel, username);
    go(searchWithAtql(searchWithFilter(search, null), text || null));
  };
  const toggleStatus = (key: string) => {
    const base = model ?? emptyModel();
    setAtql(
      base.status === key
        ? withoutKey(base, 'status')
        : { ...base, fields: { ...base.fields }, status: key },
    );
  };
  const toggleFlag = (flag: 'mine' | 'suspect') => {
    const base = model ?? emptyModel();
    setAtql(
      base[flag] === true
        ? withoutKey(base, flag)
        : { ...base, fields: { ...base.fields }, [flag]: true },
    );
  };
  const setField = (field: string, value: string) => {
    const base = model ?? emptyModel();
    const fields = { ...base.fields };
    if (fields[field] === value) delete fields[field];
    else fields[field] = value;
    setAtql({ ...base, fields });
  };

  // — puces de filtre —
  const chips: { label: string; remove: () => void }[] = [];
  if (model?.status)
    chips.push({
      label: t.filters.chipStatus(statusNameOf(def, model.status)),
      remove: () => setAtql(withoutKey(model, 'status')),
    });
  if (model?.mine)
    chips.push({ label: t.filters.chipMine, remove: () => setAtql(withoutKey(model, 'mine')) });
  if (model?.suspect)
    chips.push({
      label: t.filters.chipSuspect,
      remove: () => setAtql(withoutKey(model, 'suspect')),
    });
  if (model?.text)
    chips.push({
      label: t.filters.chipText(model.text),
      remove: () => setAtql(withoutKey(model, 'text')),
    });
  for (const [field, value] of Object.entries(model?.fields ?? {})) {
    const label = def.fields.find((f) => f.key === field)?.label ?? field;
    chips.push({
      label: t.filters.chipField(label, value),
      remove: () => setAtql(withoutKey(model!, field)),
    });
  }

  // « + Filtre » : les valeurs possibles — statuts du tracker, « à moi », « suspects », options des champs de liste.
  const selectFields = useMemo(
    () =>
      (def.fields ?? []).filter(
        (f) =>
          (f.type === 'select' || f.type === 'multiselect') && Array.isArray(f.config['options']),
      ),
    [def.fields],
  );

  // — regroupement —
  const group = groupOf(search);
  const groupOptions = useMemo(
    () => [
      { id: '', label: t.group.none },
      { id: 'status', label: t.group.status },
      ...(def.fields ?? [])
        .filter((f) => f.type === 'select' || f.type === 'text')
        .map((f) => ({ id: f.key, label: f.label })),
    ],
    [def.fields, t.group],
  );

  // — filtres enregistrés —
  const filterOptions = useMemo(
    () => [
      { id: '', label: t.filters.savedNone },
      ...filters.map((f) => ({
        id: f.id,
        label: `${f.name}${f.shared ? ` · ${t.filters.sharedMark}` : ''}${f.isDefault ? ` · ${t.filters.defaultMark}` : ''}`,
      })),
    ],
    [filters, t.filters],
  );
  const applyFilter = (id: string) => {
    if (id === '') {
      go(searchWithSort(searchWithAtql(searchWithFilter(search, null), null), null));
      return;
    }
    const f = filters.find((x) => x.id === id);
    if (!f) return;
    const parts = splitOrder(f.query);
    go(
      searchWithSort(
        searchWithAtql(searchWithFilter(search, f.id), parts.where || null),
        parts.order,
      ),
    );
  };

  // — enregistrement / suppression d'une vue —
  const [saveOpen, setSaveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [defaultOpen, setDefaultOpen] = useState(false);
  const [name, setName] = useState('');
  const [shared, setShared] = useState(false);
  const [isDefault, setIsDefault] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const storedNow = storedQueryOf(atql, sort);
  const alreadySaved = filters.some((f) => f.query === storedNow);
  const canSave = (atql !== '' || sort !== null) && !alreadySaved;

  const submitSave = async () => {
    setPending(true);
    setFailure(null);
    try {
      const created = await writes.save({
        name: name.trim(),
        query: storedNow,
        shared,
        isDefault,
        view: vue,
      });
      setSaveOpen(false);
      setName('');
      setShared(false);
      setIsDefault(false);
      reloadFilters();
      notify({ message: t.filters.savedToast(created.name) });
      go(searchWithFilter(search, created.id));
    } catch (error) {
      setFailure(t.filters.saveFailed(error instanceof Error ? error.message : String(error)));
    } finally {
      setPending(false);
    }
  };
  // — vue par défaut du tracker (L85) : une vue partagée le devient, ou cesse de l'être ; l'ancienne vue par défaut perd ce rang.
  const previousDefault = filters.find((f) => f.isDefault && f.id !== activeFilter?.id) ?? null;
  const canSetDefault =
    canManage && activeFilter !== null && (activeFilter.isDefault === true || activeFilter.shared);
  const submitDefault = async () => {
    if (!activeFilter) return;
    const next = activeFilter.isDefault !== true;
    setPending(true);
    setFailure(null);
    try {
      await writes.setDefault(activeFilter.id, next);
      setDefaultOpen(false);
      reloadFilters();
      notify({
        message: next
          ? t.filters.defaultSetToast(activeFilter.name)
          : t.filters.defaultUnsetToast(activeFilter.name),
      });
    } catch (error) {
      setFailure(t.filters.defaultFailed(error instanceof Error ? error.message : String(error)));
    } finally {
      setPending(false);
    }
  };
  const submitDelete = async () => {
    if (!activeFilter) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.remove(activeFilter.id);
      setDeleteOpen(false);
      reloadFilters();
      notify({ message: t.filters.deletedToast(activeFilter.name) });
      go(searchWithFilter(search, null));
    } catch (error) {
      setFailure(t.filters.deleteFailed(error instanceof Error ? error.message : String(error)));
    } finally {
      setPending(false);
    }
  };

  // — colonnes et lignes du tableau —
  const specs = useMemo(() => columnSpecs(def), [def]);
  const wanted = selectedColumnIds(activeFilter?.columns, def);
  const visibleSpecs = wanted ? specs.filter((s) => wanted.includes(s.id)) : specs;
  const titleField = (def.fields ?? []).find(
    (f) => f.semanticRole === 'title' || f.key === 'title',
  );

  const columns = useMemo<TableColumn<TrackerHit>[]>(() => {
    const list: TableColumn<TrackerHit>[] = [];
    for (const spec of visibleSpecs) {
      if (spec.id === 'key')
        list.push({
          id: 'key',
          header: t.table.key,
          accessor: (h) => h.key,
          width: 'lg',
          kind: 'key',
        });
      else if (spec.id === 'title')
        list.push({
          id: 'title',
          header: t.table.title,
          accessor: titleOf,
          width: 'grow',
          fullText: titleOf,
          sortable: titleField !== undefined,
        });
      else if (spec.id === 'status')
        list.push({
          id: 'status',
          header: t.table.status,
          accessor: (h) => statusNameOf(def, h.status),
          width: 'md',
          cell: (h) => (
            <StatusPill
              tone={toneOf(h.statusColor)}
              label={h.statusName || statusNameOf(def, h.status)}
            />
          ),
        });
      else if (spec.id === 'updated')
        list.push({
          id: 'updated',
          header: t.table.updated,
          accessor: (h) => h.updatedAt,
          width: 'md',
          cell: (h) => (
            <span title={h.updatedAt}>{relativeTime(h.updatedAt, locale, Date.now(), '')}</span>
          ),
        });
      else {
        const field = def.fields.find((f) => `f:${f.key}` === spec.id);
        if (!field) continue;
        const text =
          field.type === 'user'
            ? (h: TrackerHit) => {
                const value = h.values[field.key];
                return typeof value === 'string' ? people.nameOf(value) : fieldTextOf(h, field.key);
              }
            : (h: TrackerHit) => fieldTextOf(h, field.key);
        list.push({
          id: spec.id,
          header: field.label,
          accessor: text,
          width: field.type === 'number' || field.type === 'date' ? 'sm' : 'md',
          kind: field.type === 'number' ? 'number' : 'text',
          fullText: text,
        });
      }
    }
    return list;
  }, [visibleSpecs, def, t, titleField, locale, people.nameOf]);

  const sortFieldOf = (columnId: string): string | null =>
    specs.find((s) => s.id === columnId)?.sortField ?? null;
  const columnIdOf = (field: string): string =>
    field === 'status'
      ? 'status'
      : field === 'key'
        ? 'key'
        : field === 'updated'
          ? 'updated'
          : `f:${field}`;

  const tableSort = useMemo(() => {
    if (!sort) return null;
    const id = columnIdOf(sort.field);
    return columns.some((c) => c.id === id) ? { id, direction: sort.dir } : null;
  }, [sort, columns]);

  const messages: TableMessages = t.table.messages;
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());

  // Barre de masse (L30) : A/T/L agissent sur la sélection quand la vue tableau en a une et que le tiroir est fermé (tiroir
  // ouvert, ce sont les raccourcis de la fiche qui priment — ils sont déclarés après, par la fiche).
  const [massAction, setMassAction] = useState<MassKind | null>(null);
  const openKey = ticketOf(search);
  const massEnabled = vue === 'tableau' && selectedIds.size > 0 && openKey === null;
  useShortcut('assign', () => setMassAction('assign'), massEnabled);
  useShortcut('transition', () => setMassAction('transition'), massEnabled);
  useShortcut('link', () => setMassAction('link'), massEnabled);
  const massItems = hits.filter((h) => selectedIds.has(h.key));

  const viewItems = views.map((v) => ({
    id: v,
    label: t.views[v],
    href: `/p/${enc(project)}/t/${enc(trackerKey)}/${v}${search}`,
  }));

  const result = listState.state.status === 'ready' ? listState.state.result : null;

  // Repli d'une vue que le type du tracker n'a pas : `tableau`, requête conservée (D-04).
  if (!(views as readonly string[]).includes(vue))
    return <Navigate to={`/p/${enc(project)}/t/${enc(trackerKey)}/tableau${search}`} replace />;

  return (
    <div className="ath-page ath-tracker">
      <span role="status" className="ath-visually-hidden">
        {liveNote}
      </span>
      <header className="ath-tracker__head">
        <div className="ath-tracker__title-row">
          <h1 className="ath-page__title">{def.name}</h1>
          <KeyChip variant="boxed">{`${project}-${trackerKey}`}</KeyChip>
          <FavoriteToggle entry={trackerPin} subject={pinSubjects.tracker(def.name)} />
          <div className="ath-tracker__workflow" role="group" aria-label={t.workflow.label}>
            {def.statuses.map((s, i) => {
              const n = counts?.statuses.find((c) => c.key === s.key)?.count ?? 0;
              return (
                <Fragment key={s.key}>
                  {i > 0 ? <Icon name="arrow-right" size="sm" aria-hidden="true" /> : null}
                  <button
                    type="button"
                    className="ath-tracker__status"
                    aria-pressed={model?.status === s.key}
                    aria-label={t.workflow.pick(s.name)}
                    onClick={() => toggleStatus(s.key)}
                  >
                    <StatusPill tone={toneOf(s.color)} label={s.name} />
                    <span className="ath-tracker__status-count">{n}</span>
                  </button>
                </Fragment>
              );
            })}
          </div>
        </div>
      </header>

      <ViewBar label={t.views.label} views={viewItems} selectedKey={vue}>
        {views.map((v) => (
          <TabPanel key={v} id={v}>
            {v !== vue ? null : vue === 'arbre' ? (
              // La vue Arbre du tracker (L32) : hiérarchie parent/enfant, rattachement par glisser-déposer et au clavier.
              <TreePage
                project={project}
                trackerKey={trackerKey}
                openKey={openKey}
                onOpen={(key) => go(searchWith(search, key))}
              />
            ) : vue === 'board' ? (
              // La vue board du tracker (L31) : le board virtuel `~<tracker>`, sous la barre de vues de la page.
              <BoardPage
                project={project}
                boardKey={`~${trackerKey}`}
                header={false}
                defs={new Map([[trackerKey, def]])}
              />
            ) : vue !== 'tableau' ? (
              <p className="ath-page__lead">{t.views.later(t.views[v])}</p>
            ) : (
              <div className="ath-tracker__body">
                <div className="ath-tracker__toolbar">
                  <div className="ath-tracker__chips">
                    {chips.map((chip) => (
                      <FilterChip
                        key={chip.label}
                        label={chip.label}
                        onRemove={chip.remove}
                        removeLabel={t.filters.remove(chip.label)}
                      />
                    ))}
                    {model !== null ? (
                      <Popover
                        label={t.filters.addLabel}
                        trigger={
                          <AddFilterChip aria-label={t.filters.addLabel}>
                            {t.filters.add}
                          </AddFilterChip>
                        }
                      >
                        <div className="ath-tracker__menu">
                          <p className="ath-tracker__menu-section">{t.filters.statusSection}</p>
                          {def.statuses.map((s) => (
                            <Button
                              key={s.key}
                              variant="ghost"
                              size="sm"
                              className="ath-tracker__menu-item"
                              onPress={() => toggleStatus(s.key)}
                            >
                              <StatusPill tone={toneOf(s.color)} label={s.name} />
                            </Button>
                          ))}
                          <p className="ath-tracker__menu-section">{t.filters.mineSection}</p>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="ath-tracker__menu-item"
                            onPress={() => toggleFlag('mine')}
                          >
                            {t.filters.mine}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="ath-tracker__menu-item"
                            onPress={() => toggleFlag('suspect')}
                          >
                            {t.filters.suspect}
                          </Button>
                          {selectFields.length > 0 ? (
                            <p className="ath-tracker__menu-section">{t.filters.fieldsSection}</p>
                          ) : null}
                          {selectFields.map((f) =>
                            (f.config['options'] as string[]).map((option) => (
                              <Button
                                key={`${f.key}:${option}`}
                                variant="ghost"
                                size="sm"
                                className="ath-tracker__menu-item"
                                onPress={() => setField(f.key, option)}
                              >
                                {t.filters.chipField(f.label, option)}
                              </Button>
                            )),
                          )}
                        </div>
                      </Popover>
                    ) : null}
                  </div>
                  <div className="ath-tracker__tools">
                    {atql !== '' ? (
                      <code className="ath-tracker__atql">
                        <span className="ath-visually-hidden">{t.filters.atqlLabel} : </span>
                        {atql}
                      </code>
                    ) : null}
                    <Select
                      label={t.group.label}
                      hideLabel
                      options={groupOptions}
                      value={group ?? ''}
                      onChange={(id) => go(searchWithGroup(search, id === '' ? null : id))}
                    />
                    <Select
                      label={t.filters.saved}
                      hideLabel
                      options={filterOptions}
                      value={activeFilter?.id ?? ''}
                      onChange={applyFilter}
                    />
                    {activeFilter ? (
                      <FavoriteToggle
                        entry={filterPin}
                        subject={pinSubjects.view(activeFilter.name)}
                      />
                    ) : null}
                    {canSetDefault ? (
                      <Button variant="ghost" size="sm" onPress={() => setDefaultOpen(true)}>
                        {activeFilter?.isDefault ? t.filters.unsetDefault : t.filters.makeDefault}
                      </Button>
                    ) : null}
                    {canSave ? (
                      <Button variant="secondary" size="sm" onPress={() => setSaveOpen(true)}>
                        {t.filters.save}
                      </Button>
                    ) : null}
                    {activeFilter ? (
                      <Button variant="ghost" size="sm" onPress={() => setDeleteOpen(true)}>
                        {t.filters.delete}
                      </Button>
                    ) : null}
                  </div>
                </div>

                {listState.state.status === 'loading' ? (
                  <Skeleton label={t.loading} lines={8} />
                ) : listState.state.status === 'invalid' ? (
                  <p role="alert" className="ath-tracker__invalid">
                    {t.table.invalid(listState.state.message)}
                  </p>
                ) : listState.state.status === 'error' ? (
                  <ErrorState
                    title={t.loadError.title}
                    retry={{ label: t.loadError.retry, onPress: listState.reload }}
                    headingLevel={2}
                  />
                ) : (
                  <div className="ath-tracker__table-frame">
                    <Table
                      label={def.name}
                      columns={columns}
                      rows={hits}
                      getRowId={(h) => h.key}
                      getRowLabel={(h) => h.key}
                      messages={messages}
                      selectable
                      selectedIds={selectedIds}
                      onSelectedIdsChange={setSelectedIds}
                      activeRowId={openKey}
                      onRowOpen={(h) => go(searchWith(search, h.key))}
                      {...(group
                        ? {
                            groupBy: {
                              id: group,
                              key: (h: TrackerHit) => groupKeyOf(h, group),
                              label: (k: string) =>
                                group === 'status'
                                  ? statusNameOf(def, k)
                                  : k !== NO_GROUP &&
                                      def.fields.some((f) => f.key === group && f.type === 'user')
                                    ? people.nameOf(k)
                                    : k,
                            },
                          }
                        : {})}
                      sort={tableSort}
                      onSortChange={(next) => {
                        const spec = next ? sortFieldOf(next.id) : null;
                        go(
                          searchWithSort(
                            search,
                            next && spec ? { field: spec, dir: next.direction } : null,
                          ),
                        );
                      }}
                      empty={
                        <p className="ath-tracker__empty">
                          {atql ? t.table.emptyFiltered : t.table.empty}
                          {atql ? (
                            <Button variant="ghost" size="sm" onPress={() => setAtql(emptyModel())}>
                              {t.table.reset}
                            </Button>
                          ) : null}
                        </p>
                      }
                      footer={
                        <div className="ath-tracker__footer">
                          <span>
                            {result
                              ? t.table.summary(
                                  result.hits.length,
                                  result.total,
                                  result.totalCapped === true,
                                )
                              : null}
                          </span>
                          <span className="ath-tracker__keys">
                            <Kbd>J</Kbd> <Kbd>K</Kbd> · <Kbd>X</Kbd> · <Kbd>{t.table.keyEnter}</Kbd>
                          </span>
                        </div>
                      }
                    />
                  </div>
                )}
              </div>
            )}
          </TabPanel>
        ))}
      </ViewBar>

      {vue === 'tableau' && selectedIds.size > 0 ? (
        <MassBar
          project={project}
          def={def}
          items={massItems}
          action={massAction}
          onActionChange={setMassAction}
          onClear={() => setSelectedIds(new Set())}
          onChanged={listState.reload}
        />
      ) : null}

      <Modal
        isOpen={saveOpen}
        onOpenChange={(open) => {
          setSaveOpen(open);
          if (!open) setFailure(null);
        }}
        size="sm"
        title={t.filters.dialog.title}
        description={t.filters.dialog.description}
        closeLabel={t.filters.dialog.cancel}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {t.filters.dialog.cancel}
            </Button>
            <Button
              variant="primary"
              isPending={pending}
              isDisabled={name.trim() === ''}
              onPress={() => void submitSave()}
            >
              {t.filters.dialog.save}
            </Button>
          </>
        )}
      >
        <div className="ath-tracker__form">
          <TextField label={t.filters.dialog.name} value={name} onChange={setName} />
          <Checkbox isSelected={shared} onChange={setShared}>
            {t.filters.dialog.shared}
          </Checkbox>
          {canManage ? (
            <Checkbox isSelected={isDefault} onChange={setIsDefault}>
              {t.filters.dialog.default}
            </Checkbox>
          ) : null}
          {failure ? (
            <p role="alert" className="ath-tracker__invalid">
              {failure}
            </p>
          ) : null}
        </div>
      </Modal>

      <Modal
        isOpen={defaultOpen}
        onOpenChange={(open) => {
          setDefaultOpen(open);
          if (!open) setFailure(null);
        }}
        size="sm"
        title={
          activeFilter
            ? activeFilter.isDefault
              ? t.filters.defaultDialog.unsetTitle(activeFilter.name)
              : t.filters.defaultDialog.setTitle(activeFilter.name)
            : ''
        }
        description={t.filters.defaultDialog.description}
        closeLabel={t.filters.dialog.cancel}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {t.filters.dialog.cancel}
            </Button>
            <Button variant="primary" isPending={pending} onPress={() => void submitDefault()}>
              {t.filters.defaultDialog.confirm}
            </Button>
          </>
        )}
      >
        <div className="ath-tracker__form">
          {activeFilter ? (
            <p role="status" className="ath-tracker__preview">
              {activeFilter.isDefault
                ? t.filters.defaultDialog.unsetPreview(trackerKey)
                : t.filters.defaultDialog.setPreview(
                    activeFilter.name,
                    trackerKey,
                    previousDefault?.name ?? null,
                  )}
            </p>
          ) : null}
          {failure ? (
            <p role="alert" className="ath-tracker__invalid">
              {failure}
            </p>
          ) : null}
        </div>
      </Modal>

      <Modal
        isOpen={deleteOpen}
        onOpenChange={(open) => {
          setDeleteOpen(open);
          if (!open) setFailure(null);
        }}
        role="alertdialog"
        size="sm"
        title={activeFilter ? t.filters.deleteTitle(activeFilter.name) : ''}
        description={t.filters.deleteBody}
        closeLabel={t.filters.dialog.cancel}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {t.filters.dialog.cancel}
            </Button>
            <Button variant="danger" isPending={pending} onPress={() => void submitDelete()}>
              {t.filters.delete}
            </Button>
          </>
        )}
      >
        {failure ? (
          <p role="alert" className="ath-tracker__invalid">
            {failure}
          </p>
        ) : null}
      </Modal>
    </div>
  );
}
