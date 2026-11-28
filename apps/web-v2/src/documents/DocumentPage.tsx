import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Button,
  ErrorState,
  Icon,
  KeyChip,
  Skeleton,
  StatePill,
  StatusPill,
  TextField,
} from '@athena/ui-v2';
import { useT, useLocale } from '../i18n';
import { useShell } from '../shell/shell-context';
import { hasAny } from '../shell/roles';
import { useCitations, useDocSearch, useDocTree, useNodeDetail } from './use-documents';
import {
  anchorOf,
  categoryTone,
  docTreeRows,
  type DocNode,
  type DocTreeRow,
} from './documents-model';
import { SourceActions } from './SourceActions';

const enc = encodeURIComponent;

const dateOf = (iso: string, locale: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
};

const labelOf = (node: DocNode, untitled: string): string =>
  node.uid ?? (node.title !== '' ? node.title : untitled);

/**
 * La page d'un document (`/p/:p/documents/:doc`, motifs M-Liste et M-Fiche) : le plan du document en arbre à gauche
 * (dépliage, navigation clavier complète), le document en lecture à droite (sections, textes, exigences avec leurs
 * citations), et la fiche du nœud sélectionné par l'ancre `#UID` (parents, source). La recherche de la page est limitée
 * au document (`?doc=`). Lecture seule : la synchronisation, l'indexation et la réécriture passent par les actions
 * d'administration de la source.
 */
export function DocumentPage({ project, docId }: { project: string; docId: string }) {
  const t = useT();
  const docs = t.docs;
  const locale = useLocale();
  const { state, reload } = useDocTree(project, docId);
  const { hits, searching, searchError, search } = useDocSearch(project);
  const [query, setQuery] = useState('');
  const location = useLocation();
  const navigate = useNavigate();
  const canAdmin = hasAny(useShell().roles, ['admin']);

  const selected = useMemo(() => {
    const hash = location.hash.replace(/^#/, '');
    return hash === '' ? null : decodeURIComponent(hash);
  }, [location.hash]);

  if (state.status === 'loading')
    return (
      <div className="ath-page">
        <h1 className="ath-page__title">{t.shell.screens.documents}</h1>
        <Skeleton label={docs.loading} lines={8} />
      </div>
    );
  if (state.status === 'error')
    return (
      <div className="ath-page">
        <h1 className="ath-page__title">{t.shell.screens.documents}</h1>
        <ErrorState
          title={docs.loadError.title}
          retry={{ label: docs.loadError.retry, onPress: reload }}
          headingLevel={2}
        />
      </div>
    );

  const tree = state.value;
  const source = tree.document.source;
  const select = (anchor: string) => navigate({ hash: enc(anchor) }, { replace: false });

  const runSearch = (event: React.FormEvent) => {
    event.preventDefault();
    search(query, docId);
  };

  return (
    <div className="ath-page">
      <Link className="ath-docs__back" to={`/p/${enc(project)}/documents`}>
        <Icon name="arrow-left" size="sm" aria-hidden />
        {docs.page.back}
      </Link>
      <div className="ath-docs__head">
        <h1 className="ath-page__title">{tree.document.title}</h1>
        <p className="ath-docs__meta">
          <KeyChip variant="plain" quiet>
            {source}
          </KeyChip>
          <span className="ath-docs__mono">{tree.document.path}</span>
          {tree.document.gitSha !== null ? (
            <span className="ath-docs__mono">{tree.document.gitSha.slice(0, 8)}</span>
          ) : null}
          {tree.document.indexedAt !== '' ? (
            <span>
              {docs.source.indexedAt} {dateOf(tree.document.indexedAt, locale)}
            </span>
          ) : null}
          {tree.document.sourceUrl !== null ? (
            <a
              className="ath-docs__ext"
              href={tree.document.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="external-link" size="sm" aria-hidden />
              {docs.page.openSource}
            </a>
          ) : null}
          {canAdmin ? <SourceActions project={project} source={source} onDone={reload} /> : null}
        </p>
        <p className="ath-docs__note" role="note">
          {docs.page.readOnly}
          {tree.truncated ? ` ${docs.page.truncated}` : ''}
        </p>
      </div>

      <form
        className="ath-docs__search"
        role="search"
        aria-label={docs.search.label}
        onSubmit={(e) => void runSearch(e)}
      >
        <TextField
          label={`${docs.search.inputLabel} — ${docs.search.inDocument}`}
          placeholder={docs.search.placeholder}
          value={query}
          onChange={setQuery}
          type="search"
          maxLength={200}
        />
        <Button variant="secondary" type="submit" isDisabled={searching || query.trim() === ''}>
          {searching ? docs.search.running : docs.search.run}
        </Button>
      </form>
      {hits !== null ? (
        <section className="ath-docs__results" aria-label={docs.search.results(hits.length)}>
          {searchError ? (
            <p role="alert">{docs.search.failed}</p>
          ) : hits.length === 0 ? (
            <p role="status">{docs.search.noHit}</p>
          ) : (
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
                    {docs.search.matches[hit.match]}
                    {hit.snippet !== '' ? ` · ${hit.snippet}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {tree.nodes.length === 0 ? (
        <p>{docs.page.empty}</p>
      ) : (
        <div className="ath-docs__layout">
          <Outline nodes={tree.nodes} selected={selected} onSelect={select} />
          <div className="ath-docs__content">
            {selected !== null ? (
              <NodeFiche
                project={project}
                uid={selected}
                source={source}
                docTitle={tree.document.title}
              />
            ) : null}
            {tree.nodes.map((node) => (
              <NodeView
                key={anchorOf(node)}
                project={project}
                node={node}
                source={source}
                selected={selected === anchorOf(node)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Le plan du document : arbre ARIA aplati, dépliage par section, navigation clavier (flèches, Début/Fin, Entrée). */
function Outline({
  nodes,
  selected,
  onSelect,
}: {
  nodes: DocNode[];
  selected: string | null;
  onSelect: (anchor: string) => void;
}) {
  const t = useT().docs.page;
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [focusId, setFocusId] = useState<string | null>(null);
  const refs = useRef(new Map<string, HTMLDivElement>());
  const pendingFocus = useRef<string | null>(null);

  const rows = useMemo(() => docTreeRows(nodes, collapsed), [nodes, collapsed]);

  useEffect(() => {
    if (pendingFocus.current) {
      refs.current.get(pendingFocus.current)?.focus();
      pendingFocus.current = null;
    }
  });

  const go = useCallback((id: string) => {
    pendingFocus.current = id;
    setFocusId(id);
  }, []);

  const toggle = useCallback((row: DocTreeRow, open: boolean) => {
    setCollapsed((set) => {
      const next = new Set(set);
      if (open) next.delete(row.id);
      else next.add(row.id);
      return next;
    });
  }, []);

  const onKeyDown = useCallback(
    (event: KeyboardEvent, row: DocTreeRow, index: number) => {
      const open = !collapsed.has(row.id);
      switch (event.key) {
        case 'ArrowDown':
          event.preventDefault();
          if (rows[index + 1]) go(rows[index + 1]!.id);
          break;
        case 'ArrowUp':
          event.preventDefault();
          if (rows[index - 1]) go(rows[index - 1]!.id);
          break;
        case 'Home':
          event.preventDefault();
          if (rows[0]) go(rows[0]!.id);
          break;
        case 'End':
          event.preventDefault();
          if (rows.length > 0) go(rows[rows.length - 1]!.id);
          break;
        case 'ArrowRight':
          event.preventDefault();
          if (row.hasChildren && !open) toggle(row, true);
          else if (open && rows[index + 1] && rows[index + 1]!.level > row.level)
            go(rows[index + 1]!.id);
          break;
        case 'ArrowLeft':
          event.preventDefault();
          if (row.hasChildren && open) toggle(row, false);
          else {
            const parent = [...rows.slice(0, index)].reverse().find((r) => r.level < row.level);
            if (parent) go(parent.id);
          }
          break;
        case 'Enter':
        case ' ':
          if (event.target === event.currentTarget) {
            event.preventDefault();
            onSelect(row.id);
          }
          break;
        default:
      }
    },
    [collapsed, rows, go, toggle, onSelect],
  );

  const tabbable =
    focusId !== null && rows.some((r) => r.id === focusId) ? focusId : (rows[0]?.id ?? null);

  return (
    <nav className="ath-docs__outline" aria-label={t.treeLabel}>
      <div role="tree" aria-label={t.treeLabel} className="ath-docs__tree">
        {rows.map((row, index) => {
          const label = labelOf(row.node, t.untitled);
          const isSel = selected === row.id;
          return (
            <div
              key={row.id}
              ref={(el) => {
                if (el) refs.current.set(row.id, el);
                else refs.current.delete(row.id);
              }}
              role="treeitem"
              aria-level={row.level}
              aria-posinset={row.posinset}
              aria-setsize={row.setsize}
              aria-expanded={row.hasChildren ? !collapsed.has(row.id) : undefined}
              aria-selected={isSel}
              tabIndex={tabbable === row.id ? 0 : -1}
              className="ath-docs__tree-row"
              style={{ '--docs-depth': String(row.level) } as React.CSSProperties}
              onFocus={() => setFocusId(row.id)}
              onKeyDown={(event) => onKeyDown(event, row, index)}
              onClick={() => onSelect(row.id)}
            >
              {row.hasChildren ? (
                <button
                  type="button"
                  className="ath-docs__tree-toggle"
                  aria-label={collapsed.has(row.id) ? t.toggleOpen(label) : t.toggleClose(label)}
                  aria-hidden
                  tabIndex={-1}
                  onClick={(event) => {
                    event.stopPropagation();
                    toggle(row, collapsed.has(row.id));
                  }}
                >
                  <Icon
                    name={collapsed.has(row.id) ? 'chevron-right' : 'chevron-down'}
                    size="sm"
                    aria-hidden
                  />
                </button>
              ) : (
                <span className="ath-docs__tree-toggle ath-docs__tree-toggle--leaf" aria-hidden />
              )}
              <span className="ath-docs__tree-label">
                {row.node.uid !== null ? (
                  <KeyChip variant="plain" quiet>
                    {row.node.uid}
                  </KeyChip>
                ) : null}{' '}
                {row.node.title !== '' ? row.node.title : t.untitled}
              </span>
              {row.node.citations > 0 ? (
                <span className="ath-docs__tree-citations">{t.citations(row.node.citations)}</span>
              ) : null}
            </div>
          );
        })}
      </div>
      <p className="ath-docs__keys">{t.keys}</p>
      <span className="ath-visually-hidden" role="status">
        {selected !== null ? t.selected(selected) : ''}
      </span>
    </nav>
  );
}

/** La fiche du nœud sélectionné (`#UID`) : type, statut, sections parentes, document et source. */
function NodeFiche({
  project,
  uid,
  source,
  docTitle,
}: {
  project: string;
  uid: string;
  source: string;
  docTitle: string;
}) {
  const t = useT().docs.page;
  const detail = useNodeDetail(project, uid, source);
  if (detail.status === 'idle' || detail.status === 'loading')
    return (
      <aside className="ath-docs__fiche" aria-label={uid}>
        <Skeleton label={uid} lines={2} />
      </aside>
    );
  if (detail.status === 'error') return null;
  const node = detail.value;
  return (
    <aside className="ath-docs__fiche" aria-label={uid}>
      <h2 className="ath-docs__fiche-title">
        <KeyChip variant="boxed">{node.uid ?? uid}</KeyChip>
      </h2>
      <dl className="ath-docs__fiche-meta">
        <div>
          <dt>{t.type}</dt>
          <dd>{node.type}</dd>
        </div>
        {node.status !== '' ? (
          <div>
            <dt>{t.status}</dt>
            <dd>{node.status}</dd>
          </div>
        ) : null}
        <div>
          <dt>{t.document}</dt>
          <dd>{node.document !== '' ? node.document : docTitle}</dd>
        </div>
        {node.parents.length > 0 ? (
          <div>
            <dt>{t.parents}</dt>
            <dd className="ath-docs__mono-list">
              {node.parents.map((parent) => (
                <KeyChip key={parent} variant="plain" quiet>
                  {parent}
                </KeyChip>
              ))}
            </dd>
          </div>
        ) : null}
      </dl>
      {node.sourceUrl !== null ? (
        <a
          className="ath-docs__ext"
          href={node.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon name="external-link" size="sm" aria-hidden />
          {t.openSource}
        </a>
      ) : null}
    </aside>
  );
}

/** Un nœud du document en lecture : section (titre), texte (paragraphe) ou exigence (article avec citations). */
function NodeView({
  project,
  node,
  source,
  selected,
}: {
  project: string;
  node: DocNode;
  source: string;
  selected: boolean;
}) {
  const t = useT().docs.page;
  const id = anchorOf(node);
  const [open, setOpen] = useState(false);
  const { citations, error } = useCitations(project, node.uid, source, open && node.uid !== null);
  const level = Math.min(2 + node.depth, 6);
  const Heading = `h${level}` as 'h2' | 'h3' | 'h4' | 'h5' | 'h6';

  // Le nœud sélectionné par l'ancre est défilé dans la vue.
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (selected && ref.current) ref.current.scrollIntoView?.({ block: 'start' });
  }, [selected]);

  if (node.type === 'SECTION')
    return (
      <section
        id={id}
        ref={ref as React.RefObject<HTMLElement>}
        className="ath-docs__section"
        aria-labelledby={`${id}-t`}
        aria-current={selected ? 'true' : undefined}
      >
        <Heading id={`${id}-t`} className="ath-docs__heading">
          {node.uid !== null ? (
            <KeyChip variant="plain" quiet>
              {node.uid}
            </KeyChip>
          ) : null}{' '}
          {node.title !== '' ? node.title : t.untitled}
        </Heading>
      </section>
    );
  if (node.type === 'TEXT')
    return (
      <p
        id={id}
        ref={ref as React.RefObject<HTMLParagraphElement>}
        className="ath-docs__text"
        aria-current={selected ? 'true' : undefined}
      >
        {node.statement}
      </p>
    );
  return (
    <article
      id={id}
      ref={ref as React.RefObject<HTMLElement>}
      className={`ath-docs__req${selected ? ' ath-docs__req--selected' : ''}`}
      aria-labelledby={`${id}-t`}
      aria-current={selected ? 'true' : undefined}
    >
      <Heading id={`${id}-t`} className="ath-docs__heading">
        {node.uid !== null ? (
          <KeyChip variant="plain" quiet>
            {node.uid}
          </KeyChip>
        ) : null}{' '}
        {node.title !== '' ? node.title : t.untitled}
      </Heading>
      {node.status !== '' ? <span className="ath-docs__tag">{node.status}</span> : null}
      {node.statement !== '' ? <p className="ath-docs__text">{node.statement}</p> : null}
      {node.uid !== null ? (
        <div className="ath-docs__citations">
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={open}
            aria-controls={`${id}-cit`}
            onPress={() => setOpen((v) => !v)}
          >
            {t.citations(node.citations)}
          </Button>
          {open ? (
            <div id={`${id}-cit`} role="region" aria-label={t.citationsOf(node.uid)}>
              {error ? (
                <p role="alert">{t.citationsFailed}</p>
              ) : citations === null ? (
                <p role="status">{t.citations(node.citations)}</p>
              ) : citations.length === 0 ? (
                <p>{t.noCitation}</p>
              ) : (
                <ul className="ath-docs__list">
                  {citations.map((citation) => (
                    <li key={citation.key} className="ath-docs__citation">
                      <Link
                        className="ath-docs__link"
                        to={`/p/${enc(project)}/a/${enc(citation.key)}`}
                        aria-label={t.openTicket(citation.key)}
                      >
                        <KeyChip variant="plain" quiet>
                          {citation.key}
                        </KeyChip>
                      </Link>
                      <span className="ath-docs__row-title">{citation.title}</span>
                      <StatusPill tone={categoryTone(citation.category)} label={citation.status} />
                      {citation.suspect ? <StatePill state="suspect" label={t.suspect} /> : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
