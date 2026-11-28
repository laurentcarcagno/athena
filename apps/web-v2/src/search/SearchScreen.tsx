import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  ErrorState,
  KeyChip,
  Kbd,
  Modal,
  Select,
  Skeleton,
  StatusPill,
  Table,
  TextField,
  type TableColumn,
  type TableMessages,
} from '@athena/ui-v2';
import { atqlValue, type Hit } from '@athena/web-core';
import { useLocale, useT } from '../i18n';
import { useSession } from '../session/session';
import { searchWith, ticketOf } from '../shell/drawer/ticket-param';
import { useTicketSequence } from '../shell/drawer/sequence';
import { notify } from '../shell/toasts';
import { relativeTime } from '../ticket/format';
import { toneOf } from '../ticket/model';
import { AtqlInput } from './AtqlInput';
import {
  composeQuery,
  fallbackQuery,
  FACET_BUILTIN_FIELDS,
  facetOf,
  freeTextQuery,
  modeOf,
  msOf,
  positionOfError,
  qOf,
  atqlParamOf,
  savedIdOf,
  searchWithAtql,
  searchWithFacet,
  searchWithQ,
  sortOfSearch,
  splitOrderOf,
  toggleFacetClause,
  whereOf,
  withSaved,
  withSort,
} from './search-model';
import {
  useFacets,
  useSavedSearches,
  useSavedSearchWrites,
  useSearch,
  useSearchScope,
} from './use-search';
import './search.css';

/**
 * L'écran Recherche (`/recherche`, toute l'organisation sous les droits, et `/p/:p/recherche`, préfiltrée par le projet),
 * motif M-Liste : un champ de recherche (texte libre ou ATQL avec auto-complétion), les recherches enregistrées, un panneau
 * de facettes, puis la liste dense des tickets. L'état est dans l'adresse (`urls.md`) : `?q=`, `?atql=`, `?filtre=`, `?tri=`,
 * `?facette=`. La liste se met à jour en direct (flux SSE) et une ligne s'ouvre dans le tiroir (`?ticket=`, `J`/`K` suivent).
 * Le temps de réponse est mesuré à chaque appel et le p95 est affiché en pied (critère du lot : p95 < 500 ms).
 */
export function SearchScreen() {
  const { p } = useParams();
  return <SearchPage key={p ?? 'org'} project={p ?? null} />;
}

/** Le titre d'un résultat : le champ titre lu par le serveur, sinon la clé. */
const titleOf = (hit: Hit): string => String(hit.title ?? hit.values['title'] ?? hit.key);

/** Échappe une expression régulière. */
const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function SearchPage({ project }: { project: string | null }) {
  const dict = useT();
  const t = dict.search;
  const locale = useLocale();
  const navigate = useNavigate();
  const { search } = useLocation();
  const session = useSession();
  const username =
    session.state.status === 'ready' ? (session.state.session.user?.username ?? '') : '';

  const mode = modeOf(search);
  const q = qOf(search);
  const atql = atqlParamOf(search);
  const sort = sortOfSearch(search);
  const savedId = savedIdOf(search);
  const facetField = facetOf(search) ?? 'status';

  const { saved, reload: reloadSaved } = useSavedSearches();
  const writes = useSavedSearchWrites();
  const activeSaved = useMemo(() => saved.find((s) => s.id === savedId) ?? null, [saved, savedId]);
  const projectsParam = activeSaved?.projects.join(',') ?? '';

  // `?filtre=<id>` sans `q`/`atql` : la requête enregistrée s'applique, éclatée en `atql` + `tri` (forme canonique).
  useEffect(() => {
    if (savedId === null || activeSaved === null) return;
    const params = new URLSearchParams(search);
    if (params.has('q') || params.has('atql')) return;
    const parts = splitOrderOf(activeSaved.query);
    navigate(
      {
        search: withSort(
          withSaved(searchWithAtql(search, parts.where || null), activeSaved.id),
          parts.order,
        ),
      },
      { replace: true },
    );
  }, [savedId, activeSaved, search, navigate]);

  const query = useMemo(() => composeQuery(mode, q, atql, sort), [mode, q, atql, sort]);
  const fallback = useMemo(() => fallbackQuery(mode, q), [mode, q]);
  const run = useSearch(project, query, fallback, projectsParam);
  const { scope } = useSearchScope(project);
  const facets = useFacets(project, whereOf(query), facetField, projectsParam);

  const hits = run.state.status === 'ready' ? run.state.result.hits : [];
  const openKey = ticketOf(search);
  useTicketSequence(run.state.status === 'ready' ? hits.map((h) => h.key) : null);

  // Annonce polie (role="status") quand la liste change en direct ; la première lecture n'annonce rien.
  const [liveNote, setLiveNote] = useState('');
  const signature =
    run.state.status === 'ready'
      ? hits.map((h) => `${h.key}:${h.version}:${h.status}`).join('|')
      : null;
  const prevSignature = useRef<string | null>(null);
  useEffect(() => {
    if (signature === null) return;
    if (prevSignature.current !== null && prevSignature.current !== signature)
      setLiveNote(dict.tracker.liveUpdated);
    prevSignature.current = signature;
  }, [signature, dict.tracker.liveUpdated]);

  const go = (next: string) => navigate({ search: next });
  const submit = () => {
    if (mode === 'atql') go(searchWithAtql(search, draft.trim() === '' ? null : draft));
    else go(searchWithQ(search, draft.trim() === '' ? null : draft));
  };

  // — champ de saisie —
  const [draft, setDraft] = useState(mode === 'atql' ? atql : q);
  useEffect(() => setDraft(mode === 'atql' ? atql : q), [mode, atql, q]);
  const invalid = run.state.status === 'invalid' ? run.state.message : null;
  const invalidPosition = invalid === null ? null : positionOfError(invalid);

  const modeOptions = useMemo(
    () => [
      { id: 'text', label: t.input.modeText },
      { id: 'atql', label: t.input.modeAtql },
    ],
    [t.input.modeText, t.input.modeAtql],
  );
  const switchMode = (next: string) => {
    if (next === mode) return;
    // vers ATQL : la requête courante (texte libre composée) est montrée, modifiable ; vers texte libre : `q` seul.
    if (next === 'atql') go(searchWithAtql(search, whereOf(query) || null));
    else go(searchWithQ(search, q || null));
  };

  // — recherches enregistrées —
  const savedOptions = useMemo(
    () => [
      { id: '', label: t.saved.none },
      ...saved.map((s) => ({
        id: s.id,
        label: `${s.name}${s.projects.length > 0 ? ` · ${s.projects.join(',')}` : ''}`,
      })),
    ],
    [saved, t.saved.none],
  );
  const applySaved = (id: string) => go(withSaved(search, id === '' ? null : id));

  const [saveOpen, setSaveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [name, setName] = useState('');
  const [projectsText, setProjectsText] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const openSave = () => {
    setName(activeSaved?.name ?? '');
    setProjectsText(activeSaved?.projects.join(',') ?? project ?? '');
    setFailure(null);
    setSaveOpen(true);
  };
  const submitSave = async () => {
    setPending(true);
    setFailure(null);
    try {
      const projects = projectsText
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
      const created = await writes.create({
        name: name.trim(),
        query,
        ...(projects.length > 0 ? { projects } : {}),
      });
      setSaveOpen(false);
      reloadSaved();
      notify({ message: t.saved.savedToast(created.name) });
      go(withSaved(search, created.id));
    } catch (error) {
      setFailure(t.saved.saveFailed(error instanceof Error ? error.message : String(error)));
    } finally {
      setPending(false);
    }
  };
  const submitDelete = async () => {
    if (!activeSaved) return;
    setPending(true);
    setFailure(null);
    try {
      await writes.remove(activeSaved.id);
      setDeleteOpen(false);
      reloadSaved();
      notify({ message: t.saved.deletedToast(activeSaved.name) });
      go(withSaved(search, null));
    } catch (error) {
      setFailure(t.saved.deleteFailed(error instanceof Error ? error.message : String(error)));
    } finally {
      setPending(false);
    }
  };

  // — facettes —
  const facetFieldOptions = useMemo(
    () => [
      ...FACET_BUILTIN_FIELDS.map((f) => ({ id: f, label: t.facets.fields[f] ?? f })),
      ...(scope?.fields ?? []).map((f) => ({ id: f.key, label: f.label })),
    ],
    [scope, t.facets.fields],
  );
  const baseAtql = mode === 'atql' ? atql : freeTextQuery(q);
  const facetActive = (value: string): boolean =>
    new RegExp(`(^|\\sAND\\s)${facetField} = ${escapeRegExp(atqlValue(value))}(\\s|$)`, 'i').test(
      baseAtql,
    );
  const toggleFacet = (value: string) => {
    const next = toggleFacetClause(baseAtql, facetField, value, username);
    go(searchWithAtql(search, next || null));
  };

  // — colonnes et tri —
  const columns = useMemo<TableColumn<Hit>[]>(
    () => [
      { id: 'key', header: t.table.key, accessor: (h) => h.key, width: 'lg', kind: 'key' },
      { id: 'project', header: t.table.project, accessor: (h) => h.project ?? '', width: 'sm' },
      { id: 'tracker', header: t.table.tracker, accessor: (h) => h.tracker, width: 'sm' },
      { id: 'title', header: t.table.title, accessor: titleOf, width: 'grow', fullText: titleOf },
      {
        id: 'status',
        header: t.table.status,
        accessor: (h) => h.statusName || h.status,
        width: 'md',
        cell: (h) => <StatusPill tone={toneOf(h.statusColor)} label={h.statusName || h.status} />,
      },
      {
        id: 'updated',
        header: t.table.updated,
        accessor: (h) => h.updatedAt,
        width: 'md',
        cell: (h) => (
          <span title={h.updatedAt}>{relativeTime(h.updatedAt, locale, Date.now(), '')}</span>
        ),
      },
    ],
    [t.table, locale],
  );
  const SORT_FIELDS: Record<string, string> = {
    key: 'key',
    project: 'project',
    tracker: 'tracker',
    title: 'title',
    status: 'status',
    updated: 'updated',
  };
  const tableSort = useMemo(() => {
    if (!sort || !SORT_FIELDS[sort.field]) return null;
    return columns.some((c) => c.id === sort.field)
      ? { id: sort.field, direction: sort.dir }
      : null;
  }, [sort, columns]);

  const messages: TableMessages = t.table.messages;
  const result = run.state.status === 'ready' ? run.state.result : null;

  const title = project !== null ? dict.shell.screens.projectSearch : dict.shell.screens.search;

  return (
    <div className="ath-page ath-recherche">
      <span role="status" className="ath-visually-hidden">
        {liveNote}
      </span>
      <header className="ath-recherche__head">
        <div className="ath-recherche__title-row">
          <h1 className="ath-page__title">{title}</h1>
          {project !== null ? <KeyChip variant="boxed">{project}</KeyChip> : null}
          <span className="ath-recherche__scope">
            {project !== null ? t.scope.project(project) : t.scope.all}
          </span>
        </div>
      </header>

      <div className="ath-recherche__toolbar">
        <Select
          label={t.input.mode}
          hideLabel
          options={modeOptions}
          value={mode}
          onChange={switchMode}
        />
        {mode === 'atql' ? (
          <AtqlInput
            value={draft}
            onChange={setDraft}
            onSubmit={submit}
            scope={scope}
            t={t}
            invalid={invalid}
          />
        ) : (
          <TextField
            label={t.input.textLabel}
            hideLabel
            value={draft}
            placeholder={t.input.textPlaceholder}
            onChange={setDraft}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                submit();
              }
            }}
          />
        )}
        <Button variant="primary" onPress={submit}>
          {t.input.run}
        </Button>
        <Select
          label={t.saved.label}
          hideLabel
          options={savedOptions}
          value={activeSaved?.id ?? ''}
          onChange={applySaved}
        />
        <Button variant="secondary" size="sm" onPress={openSave}>
          {t.saved.save}
        </Button>
        {activeSaved ? (
          <Button variant="ghost" size="sm" onPress={() => setDeleteOpen(true)}>
            {t.saved.delete}
          </Button>
        ) : null}
      </div>

      <div className="ath-recherche__layout">
        <aside className="ath-recherche__facets" aria-label={t.facets.panelLabel}>
          <Select
            label={t.facets.field}
            options={facetFieldOptions}
            value={facetField}
            onChange={(id) => go(searchWithFacet(search, id || null))}
          />
          {facets.state.status === 'loading' ? (
            <Skeleton label={t.loading} lines={4} />
          ) : facets.state.status === 'error' ? (
            <p className="ath-recherche__facet-error">{t.facets.failed}</p>
          ) : facets.state.status === 'ready' &&
            facets.state.facets.buckets.length === 0 &&
            facets.state.facets.others === 0 ? (
            <p className="ath-recherche__facet-empty">{t.facets.empty}</p>
          ) : facets.state.status === 'ready' ? (
            <ul className="ath-recherche__facet-list">
              {facets.state.facets.buckets.map((bucket) => {
                const active = facetActive(bucket.value);
                return (
                  <li key={bucket.value}>
                    <button
                      type="button"
                      className="ath-recherche__facet"
                      aria-pressed={active}
                      aria-label={
                        active
                          ? t.facets.remove(bucket.label)
                          : t.facets.add(bucket.label, bucket.count)
                      }
                      onClick={() => toggleFacet(bucket.value)}
                    >
                      <span className="ath-recherche__facet-label">{bucket.label}</span>
                      <span className="ath-recherche__facet-count">{bucket.count}</span>
                    </button>
                  </li>
                );
              })}
              {facets.state.facets.others > 0 ? (
                <li className="ath-recherche__facet-others">
                  {t.facets.others(facets.state.facets.others)}
                </li>
              ) : null}
            </ul>
          ) : null}
        </aside>

        <div className="ath-recherche__results">
          {run.state.status === 'loading' ? (
            <Skeleton label={t.loading} lines={8} />
          ) : run.state.status === 'error' ? (
            <ErrorState
              title={t.loadError.title}
              retry={{ label: t.loadError.retry, onPress: run.reload }}
              headingLevel={2}
            />
          ) : run.state.status === 'invalid' ? (
            <p role="alert" className="ath-recherche__invalid">
              {t.input.invalid(run.state.message)}
              {invalidPosition !== null ? ` ${t.input.invalidAt(invalidPosition)}` : null}
            </p>
          ) : (
            <div className="ath-recherche__table-frame">
              <Table
                label={t.table.label}
                columns={columns}
                rows={hits}
                getRowId={(h) => h.key}
                getRowLabel={(h) => h.key}
                messages={messages}
                activeRowId={openKey}
                onRowOpen={(h) => go(searchWith(search, h.key))}
                sort={tableSort}
                onSortChange={(next) => {
                  const field = next ? SORT_FIELDS[next.id] : undefined;
                  go(withSort(search, next && field ? { field, dir: next.direction } : null));
                }}
                empty={
                  <p className="ath-recherche__empty">
                    {query.trim() ? t.table.emptyFiltered : t.table.empty}
                    {query.trim() ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onPress={() => go(searchWithQ(searchWithAtql(search, null), null))}
                      >
                        {t.table.reset}
                      </Button>
                    ) : null}
                  </p>
                }
                footer={
                  <div className="ath-recherche__footer">
                    <span>
                      {result
                        ? t.table.summary(
                            result.hits.length,
                            result.total,
                            result.totalCapped === true,
                          )
                        : null}
                    </span>
                    <span className="ath-recherche__perf" aria-label={t.perf.label}>
                      {t.perf.last(msOf(run.lastMs))} · {t.perf.p95(msOf(run.p95Ms))}
                    </span>
                    <span className="ath-recherche__keys">
                      <Kbd>J</Kbd> <Kbd>K</Kbd> · <Kbd>{t.table.keyEnter}</Kbd>
                    </span>
                  </div>
                }
              />
            </div>
          )}
        </div>
      </div>

      <Modal
        isOpen={saveOpen}
        onOpenChange={(open) => {
          setSaveOpen(open);
          if (!open) setFailure(null);
        }}
        size="sm"
        title={t.saved.dialog.title}
        description={t.saved.dialog.description}
        closeLabel={t.saved.dialog.cancel}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {t.saved.dialog.cancel}
            </Button>
            <Button
              variant="primary"
              isPending={pending}
              isDisabled={name.trim() === ''}
              onPress={() => void submitSave()}
            >
              {t.saved.dialog.save}
            </Button>
          </>
        )}
      >
        <div className="ath-recherche__form">
          <TextField label={t.saved.dialog.name} value={name} onChange={setName} />
          <TextField
            label={t.saved.dialog.projects}
            value={projectsText}
            onChange={setProjectsText}
            placeholder={t.saved.dialog.projectsPlaceholder}
          />
          {failure ? (
            <p role="alert" className="ath-recherche__invalid">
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
        title={activeSaved ? t.saved.deleteTitle(activeSaved.name) : ''}
        description={t.saved.deleteBody}
        closeLabel={t.saved.dialog.cancel}
        footer={(close) => (
          <>
            <Button variant="secondary" onPress={close}>
              {t.saved.dialog.cancel}
            </Button>
            <Button variant="danger" isPending={pending} onPress={() => void submitDelete()}>
              {t.saved.delete}
            </Button>
          </>
        )}
      >
        {failure ? (
          <p role="alert" className="ath-recherche__invalid">
            {failure}
          </p>
        ) : null}
      </Modal>
    </div>
  );
}
