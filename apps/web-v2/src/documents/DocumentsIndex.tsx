import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  CoverageRing,
  ErrorState,
  Icon,
  KeyChip,
  Select,
  Skeleton,
  TextField,
} from '@athena/ui-v2';
import { useT, useLocale } from '../i18n';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { useCoverage, useDocuments, useDocSearch, useProjectTrackers } from './use-documents';
import { coveragePercent, groupBySource, type Coverage, type DocSummary } from './documents-model';
import { SourceActions } from './SourceActions';

const enc = encodeURIComponent;

const dateOf = (iso: string, locale: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
};

/**
 * L'index des documents du projet (`/p/:p/documents`, motif M-Liste) : recherche par UID ou texte dans tous les
 * documents, puis les documents groupés par source, avec la couverture de chaque source (exigences sans ticket,
 * tickets sans exigence) et, pour un administrateur, les actions de synchronisation et de réécriture (writeback)
 * de la source.
 */
export function DocumentsIndex({ project }: { project: string }) {
  const t = useT();
  const docs = t.docs;
  const locale = useLocale();
  const title = t.shell.screens.documents;
  const { state, reload } = useDocuments(project);
  const { hits, searching, searchError, search } = useDocSearch(project);
  const trackers = useProjectTrackers(project);
  const [query, setQuery] = useState('');
  const [tracker, setTracker] = useState('REQ');
  const canAdmin = hasAny(useShell().roles, ['admin']);

  const groups = useMemo(
    () => (state.status === 'ready' ? groupBySource(state.value) : []),
    [state],
  );
  const trackerOptions = useMemo(() => {
    const rows = trackers.status === 'ready' ? trackers.value : [];
    const keys = new Set(rows.map((row) => row.key));
    if (!keys.has('REQ')) keys.add('REQ');
    return [...keys].map((key) => ({
      id: key,
      label: rows.find((row) => row.key === key)?.name ?? key,
    }));
  }, [trackers]);

  const runSearch = (event: FormEvent) => {
    event.preventDefault();
    search(query);
  };

  return (
    <div className="ath-page">
      <h1 className="ath-page__title">{title}</h1>
      <form
        className="ath-docs__search"
        role="search"
        aria-label={docs.search.label}
        onSubmit={(e) => void runSearch(e)}
      >
        <TextField
          label={docs.search.inputLabel}
          placeholder={docs.search.placeholder}
          value={query}
          onChange={setQuery}
          type="search"
          maxLength={200}
        />
        <Button variant="secondary" type="submit" isDisabled={searching || query.trim() === ''}>
          {searching ? docs.search.running : docs.search.run}
        </Button>
        {hits !== null ? (
          <Button
            variant="ghost"
            onPress={() => {
              setQuery('');
              search('');
            }}
          >
            {docs.search.clear}
          </Button>
        ) : null}
      </form>

      {hits !== null ? (
        <section className="ath-docs__results" aria-label={docs.search.results(hits.length)}>
          {searchError ? (
            <p role="alert">{docs.search.failed}</p>
          ) : hits.length === 0 ? (
            <p role="status">{docs.search.noHit}</p>
          ) : (
            <>
              <h2 className="ath-docs__heading">{docs.search.results(hits.length)}</h2>
              <ul className="ath-docs__list">
                {hits.map((hit) => (
                  <li key={`${hit.docId}:${hit.uid}`} className="ath-docs__row">
                    <Link
                      className="ath-docs__link"
                      to={`/p/${enc(project)}/documents/${enc(hit.docId)}#${enc(hit.uid)}`}
                    >
                      <KeyChip variant="plain" quiet>
                        {hit.uid}
                      </KeyChip>
                      <span className="ath-docs__row-title">{hit.title}</span>
                    </Link>
                    <span className="ath-docs__row-meta">
                      {hit.document} · {docs.search.matches[hit.match]}
                      {hit.snippet !== '' ? ` · ${hit.snippet}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      ) : null}

      {state.status === 'loading' ? (
        <Skeleton label={docs.loading} lines={5} />
      ) : state.status === 'error' ? (
        <ErrorState
          title={docs.loadError.title}
          retry={{ label: docs.loadError.retry, onPress: reload }}
          headingLevel={2}
        />
      ) : state.value.length === 0 ? (
        <div className="ath-docs__empty">
          <p>{docs.empty}</p>
          <p className="ath-page__lead">{docs.emptyHint}</p>
        </div>
      ) : (
        <>
          {trackerOptions.length > 1 ? (
            <div className="ath-docs__coverage-bar">
              <Select
                label={docs.source.coverageTracker}
                options={trackerOptions}
                value={tracker}
                onChange={setTracker}
              />
            </div>
          ) : null}
          {groups.map((group) => (
            <SourceBlock
              key={group.source}
              project={project}
              source={group.source}
              docs={group.docs}
              tracker={tracker}
              locale={locale}
              canAdmin={canAdmin}
              onChanged={reload}
            />
          ))}
        </>
      )}
    </div>
  );
}

/** Un groupe de documents d'une source : couverture, actions d'administration, puis la liste des documents. */
function SourceBlock({
  project,
  source,
  docs,
  tracker,
  locale,
  canAdmin,
  onChanged,
}: {
  project: string;
  source: string;
  docs: DocSummary[];
  tracker: string;
  locale: string;
  canAdmin: boolean;
  onChanged: () => void;
}) {
  const t = useT().docs;
  const coverage = useCoverage(project, source, tracker);
  const [open, setOpen] = useState(false);
  return (
    <section className="ath-docs__source" aria-label={source}>
      <div className="ath-docs__source-head">
        <h2 className="ath-docs__heading">
          <KeyChip variant="plain" quiet>
            {source}
          </KeyChip>
        </h2>
        {coverage.status === 'ready' ? (
          <CoverageRing
            label={t.source.coverageOf(tracker)}
            value={coveragePercent(coverage.value) ?? 0}
            valueText={`${coveragePercent(coverage.value) ?? 0} %`}
          />
        ) : null}
        {coverage.status === 'ready' ? (
          <Button variant="ghost" size="sm" aria-expanded={open} onPress={() => setOpen((v) => !v)}>
            {t.source.coverage}
          </Button>
        ) : null}
        {canAdmin ? <SourceActions project={project} source={source} onDone={onChanged} /> : null}
      </div>
      {open && coverage.status === 'ready' ? (
        <CoverageDetail coverage={coverage.value} project={project} />
      ) : coverage.status === 'error' && open ? (
        <p role="alert">{t.source.coverageFailed}</p>
      ) : null}
      <ul className="ath-docs__list">
        {docs.map((doc) => (
          <li key={doc.id} className="ath-docs__row">
            <Link
              className="ath-docs__link"
              to={`/p/${enc(project)}/documents/${enc(doc.id)}`}
              aria-label={t.docRow.open(doc.title)}
            >
              <span className="ath-docs__row-title">{doc.title}</span>
            </Link>
            <span className="ath-docs__row-meta">
              <span className="ath-docs__mono">{doc.path}</span>
              {' · '}
              {t.docRow.nodes(doc.nodes)}
              {' · '}
              {t.docRow.requirements(doc.requirements)}
              {doc.gitSha !== null ? (
                <>
                  {' · '}
                  {t.source.sha} <span className="ath-docs__mono">{doc.gitSha.slice(0, 8)}</span>
                </>
              ) : null}
              {doc.indexedAt !== '' ? (
                <>
                  {' · '}
                  {t.source.indexedAt} {dateOf(doc.indexedAt, locale)}
                </>
              ) : null}
            </span>
            {doc.sourceUrl !== null ? (
              <a
                className="ath-docs__ext"
                href={doc.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="external-link" size="sm" aria-hidden />
                {t.docRow.openSource}
              </a>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Le détail de la couverture d'une source : exigences sans ticket, tickets sans exigence. */
function CoverageDetail({ coverage, project }: { coverage: Coverage; project: string }) {
  const t = useT().docs;
  return (
    <div className="ath-docs__coverage">
      <p className="ath-docs__coverage-value">
        {t.source.coverageValue(coverage.covered, coverage.total)}
      </p>
      <div className="ath-docs__coverage-cols">
        <section aria-label={t.source.uncovered}>
          <h3 className="ath-docs__subheading">{t.source.uncovered}</h3>
          {coverage.requirementsWithoutArtifact.length === 0 ? (
            <p>{t.source.none}</p>
          ) : (
            <ul className="ath-docs__mono-list">
              {coverage.requirementsWithoutArtifact.map((uid) => (
                <li key={uid}>
                  <KeyChip variant="plain" quiet>
                    {uid}
                  </KeyChip>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-label={t.source.orphans}>
          <h3 className="ath-docs__subheading">{t.source.orphans}</h3>
          {coverage.artifactsWithoutRequirement.length === 0 ? (
            <p>{t.source.none}</p>
          ) : (
            <ul className="ath-docs__mono-list">
              {coverage.artifactsWithoutRequirement.map((key) => (
                <li key={key}>
                  <Link className="ath-docs__link" to={`/p/${enc(project)}/a/${enc(key)}`}>
                    <KeyChip variant="plain" quiet>
                      {key}
                    </KeyChip>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
